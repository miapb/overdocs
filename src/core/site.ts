import type { ResolvedConfig, ResolvedSource } from './config.ts';
import { linkTarget, resolveLink } from './links.ts';
import { type MarkdownInfo, readMarkdown } from './markdown.ts';
import { detectVariants, isIndexBase, pageKeyOf, routeOf } from './paths.ts';
import type { BuildWarning, NavNode, PageEntry, SiteData, SiteSource, SourceFile } from './types.ts';

export interface SourceInput {
  source: ResolvedSource;
  files: SourceFile[];
  /** Paths from linkTargets that exist in the repo. */
  existing: string[];
}

const ASSET_EXT = /\.(png|jpe?g|gif|svg|webp|avif|bmp|ico|pdf)$/i;

/** Repo paths that pages link to, so the adapter can check which exist. */
export function linkTargets(files: SourceFile[], repoUrl?: string): string[] {
  const found = new Set<string>();
  for (const f of files) {
    for (const url of readMarkdown(f.content).urls) {
      const path = linkTarget(repoUrl, f.path, url)?.path;
      if (path) found.add(path);
    }
  }
  return [...found].sort();
}

function fileName(path: string): string {
  return path.split('/').pop()!.replace(/\.md$/i, '');
}

function compareNodes(lang: string, orders: Map<NavNode, number | undefined>) {
  const title = (n: NavNode) => (n.titles[lang] ?? n.titles['*'] ?? Object.values(n.titles)[0] ?? '').toLowerCase();
  return (a: NavNode, b: NavNode): number => {
    const oa = orders.get(a);
    const ob = orders.get(b);
    if (oa !== undefined || ob !== undefined) {
      if (oa === undefined) return 1;
      if (ob === undefined) return -1;
      if (oa !== ob) return oa - ob;
    }
    const fa = a.children.length > 0 ? 1 : 0;
    const fb = b.children.length > 0 ? 1 : 0;
    if (fa !== fb) return fa - fb;
    return title(a).localeCompare(title(b));
  };
}

function buildNav(source: ResolvedSource, pages: PageEntry[]): NavNode[] {
  const root: NavNode = { titles: {}, children: [] };
  // One node per key, so docs/foo.md and a docs/foo/ folder share an entry.
  const nodes = new Map<string, NavNode>([['', root]]);
  const orders = new Map<NavNode, number | undefined>();

  const nodeAt = (key: string): NavNode => {
    const existing = nodes.get(key);
    if (existing) return existing;
    const node: NavNode = { titles: { '*': key.split('/').pop()! }, children: [] };
    nodes.set(key, node);
    const parentKey = key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : '';
    nodeAt(parentKey).children.push(node);
    return node;
  };

  for (const page of pages) {
    if (page.key === '') continue;
    const node = nodeAt(page.key);
    node.titles = Object.fromEntries(Object.entries(page.variants).map(([lang, v]) => [lang, v.title]));
    node.route = page.route;
    orders.set(node, page.order);
  }

  const sort = (list: NavNode[]) => {
    list.sort(compareNodes(source.language, orders));
    for (const n of list) sort(n.children);
  };
  sort(root.children);

  const only = root.children[0];
  if (root.children.length === 1 && only && !only.route && only.children.length > 0) return only.children;
  return root.children;
}

function homeIntro(home: PageEntry | undefined, lang: string, parsed: Map<string, MarkdownInfo>): string | undefined {
  const variant = home && (home.variants[lang] ?? Object.values(home.variants)[0]);
  return variant && parsed.get(variant.file)?.intro;
}

function buildSource(config: ResolvedConfig, input: SourceInput, warnings: BuildWarning[]) {
  const { source } = input;
  const variants = detectVariants(
    input.files.map((f) => f.path),
    config.languages,
    source.language,
  );
  // README wins over index, and folder pages win over same-named files.
  const rank = (p: string) => {
    const base = variants.get(p)!.base;
    return isIndexBase(base) ? (/readme$/i.test(base) ? 0 : 1) : 2;
  };
  const files = [...input.files].sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path));

  const parsed = new Map<string, MarkdownInfo>(input.files.map((f) => [f.path, readMarkdown(f.content)]));
  const pages = new Map<string, PageEntry>();
  const fileRoutes: Record<string, string> = {};
  for (const file of files) {
    const info = variants.get(file.path)!;
    const key = pageKeyOf(info.base);
    const route = routeOf(source.slug, key);
    const md = parsed.get(file.path)!;
    const page = pages.get(route) ?? { route, source: source.slug, key, variants: {} };
    const clash = page.variants[info.lang];
    if (clash) {
      warnings.push({ source: source.slug, file: file.path, message: `Skipped: same page as ${clash.file}` });
      continue;
    }
    const fallback = key === '' ? source.label : isIndexBase(info.base) ? key.split('/').pop()! : fileName(info.base);
    page.variants[info.lang] = { file: file.path, title: md.title ?? fallback, ...(md.summary && { summary: md.summary }) };
    page.order ??= md.order;
    page.owners ??= md.owners;
    pages.set(route, page);
    fileRoutes[file.path] = route;
  }

  const siteSource: SiteSource = {
    slug: source.slug,
    label: source.label,
    language: source.language,
    repoUrl: source.repoUrl,
    ...(source.repoHost !== 'github' && { repoHost: source.repoHost }),
    branch: source.branch,
    siteUrl: source.siteUrl,
    ...(!source.ask && { ask: false as const }),
    home: pages.has(routeOf(source.slug, '')) ? routeOf(source.slug, '') : undefined,
    intro: homeIntro(pages.get(routeOf(source.slug, '')), source.language, parsed),
    files: fileRoutes,
    assets: input.existing.filter((p) => ASSET_EXT.test(p)).sort(),
    repoFiles: input.existing.filter((p) => !ASSET_EXT.test(p) && !fileRoutes[p]).sort(),
    nav: [],
  };
  if (source.icon) {
    if (/^https:/.test(source.icon) || siteSource.assets.includes(source.icon)) siteSource.icon = source.icon;
    else warnings.push({ source: source.slug, file: source.icon, message: 'Icon not found, or not an image: the initials are shown' });
  }
  const pageList = [...pages.values()].sort((a, b) => a.key.localeCompare(b.key));
  siteSource.nav = buildNav(source, pageList);

  for (const file of input.files) {
    if (!fileRoutes[file.path]) continue;
    for (const url of parsed.get(file.path)!.urls) {
      if (resolveLink(siteSource, file.path, url).kind !== 'missing') continue;
      const target = linkTarget(source.repoUrl, file.path, url)?.path;
      const inRepo = target && siteSource.repoFiles.includes(target);
      const message = inRepo ? `Not in the hub, and no repoUrl to link to: ${url}` : `Broken link: ${url}`;
      warnings.push({ source: source.slug, file: file.path, message, ...(!inRepo && { brokenLink: url }) });
    }
  }
  return { siteSource, pages: pageList };
}

export function buildSite(config: ResolvedConfig, inputs: SourceInput[]): { site: SiteData; warnings: BuildWarning[] } {
  const warnings: BuildWarning[] = [];
  const site: SiteData = {
    title: config.title,
    languages: [],
    defaultLanguage: config.defaultLanguage,
    sources: [],
    projects: config.projects,
    pages: {},
    ...(config.ask && { ask: config.ask }),
    staleAfterDays: config.staleAfterDays,
  };
  const langs = new Set<string>();
  for (const input of inputs) {
    const { siteSource, pages } = buildSource(config, input, warnings);
    site.sources.push(siteSource);
    for (const p of pages) {
      site.pages[p.route] = p;
      for (const l of Object.keys(p.variants)) langs.add(l);
    }
  }
  langs.delete(config.defaultLanguage);
  site.languages = [config.defaultLanguage, ...[...langs].sort()];
  return { site, warnings };
}
