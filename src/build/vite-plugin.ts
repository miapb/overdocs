import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, extname, relative, resolve } from 'node:path';
import { normalizePath, type Plugin, type ViteDevServer } from 'vite';
import { CHANGES_DAYS, type Changes, type Commit, changesFrom } from '../core/changes.ts';
import { type OverdocsConfig, type ResolvedConfig, type ResolvedProject, resolveConfig, versionSlug } from '../core/config.ts';
import { type RepoLink, crossRepoLinks } from '../core/cross-repo.ts';
import { addPackageExports } from '../core/exports.ts';
import { type RepoFacts, readFacts } from '../core/facts.ts';
import { projectFlows } from '../core/flows.ts';
import { gapsFrom, type RepoGaps } from '../core/gaps.ts';
import { type GlossaryTerm, glossaryFrom, type SuggestedTerm, termCandidates } from '../core/glossary.ts';
import { CONTENT_BASE } from '../core/links.ts';
import { llmsFull, llmsIndex } from '../core/llms.ts';
import { addCodeOwners } from '../core/owners.ts';
import { projectDiagrams } from '../core/project-diagrams.ts';
import { plainText, type SearchDoc, searchDocs } from '../core/search.ts';
import { applySettings, checkSettings, settingsOf } from '../core/settings.ts';
import { buildSite, linkTargets } from '../core/site.ts';
import type { BuildWarning, DiagramKind, GeneratedKind, GeneratedText, PageVariant, SiteData } from '../core/types.ts';
import { readSettings } from './config-file.ts';
import { licensesText } from './licenses.ts';
import { type LoadedSource, type LoadOptions, loadSource, loadVersion } from './source.ts';
import {
  DIAGRAM_SYSTEM,
  diagramPrompt,
  PAGE_SYSTEM,
  PLAIN_MIN_CHARS,
  PLAIN_SYSTEM,
  type ProjectInput,
  pagePrompt,
  promptHash,
  reviewEntry,
  type Summary,
  summaryPrompt,
  TERM_SYSTEM,
  type TermSummary,
  termPrompt,
  UNKNOWN,
} from './summarize.ts';

interface Content {
  site: SiteData;
  warnings: BuildWarning[];
  search: SearchDoc[];
  llmsFull: string;
  facts: { repos: Record<string, RepoFacts>; links: RepoLink[] };
  changes: Changes;
  glossary: GlossaryTerm[];
  gaps: RepoGaps[];
  /** Every text from `npm run summarize` that matches the content, shown or not, for the Review page. */
  generated: GeneratedText[];
  /** Markdown of each page file, by served path (slug/file). */
  markdown: Map<string, string>;
  /** Plain-language version of a page file, by served path; served as plain/<slug>/<file>. */
  plain: Map<string, string>;
  /** Served path under /_content/files/ to the source that can read it. */
  files: Map<string, { source: Pick<LoadedSource, 'read'>; path: string }>;
  /** Pages of each release's copy of a source, by its slug; served as versions/<slug>.json. */
  versions: Record<string, SiteData['pages']>;
  /** Files on disk that the content was read from, for the dev server to watch. */
  watch: string[];
}

/** Files that `npm run summarize` writes, next to the config. */
export interface GeneratedFiles {
  summaries?: string;
  pageSummaries?: string;
  plainPages?: string;
  termSuggestions?: string;
  diagramNotes?: string;
}

const FILE_OF: Record<GeneratedKind, keyof GeneratedFiles> = {
  summaries: 'summaries',
  pages: 'pageSummaries',
  plain: 'plainPages',
  glossary: 'termSuggestions',
  diagrams: 'diagramNotes',
};

const MIME: Record<string, string> = {
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
};

/** What the summary prompt is built from for one project: its repos' root READMEs, facts and flows. */
export async function projectInput(content: Content, project: ResolvedProject): Promise<ProjectInput> {
  const hub = content.site.sources.map((s) => ({ slug: s.slug, label: s.label, facts: content.facts.repos[s.slug] }));
  const repos = await Promise.all(
    project.sources.map(async (slug) => {
      const source = content.site.sources.find((s) => s.slug === slug)!;
      const home = source.home ? content.site.pages[source.home] : undefined;
      const variant = home && (home.variants[source.language] ?? Object.values(home.variants)[0]);
      const served = variant && content.files.get(`${slug}/${variant.file}`);
      const readme = served && new TextDecoder().decode(await served.source.read(served.path));
      return { slug, label: source.label, readme, facts: content.facts.repos[slug] };
    }),
  );
  return { project, repos, flows: projectFlows(repos, content.facts.links, hub) };
}

type Listed = Pick<GeneratedText, 'kind' | 'key' | 'title' | 'at'>;

// Text from `npm run summarize` whose prompt no longer matches is marked stale, not dropped. Undefined when the
// build publishes reviewed text only and no person has approved this one.
function shown(content: Content, listed: Listed, s: Summary, stale: boolean, reviewedOnly?: boolean) {
  const text = { text: s.text, model: s.model, ...(stale && { stale }), ...(s.reviewed && { reviewed: true as const }) };
  content.generated.push({ ...listed, ...text });
  return reviewedOnly && !s.reviewed ? undefined : text;
}

async function addSummaries(content: Content, config: ResolvedConfig, summaries: Record<string, Summary>, reviewedOnly?: boolean): Promise<void> {
  for (const project of config.projects) {
    const s = summaries[project.slug];
    const site = content.site.projects.find((p) => p.slug === project.slug);
    if (!s || !site) continue;
    const stale = promptHash(s.model, summaryPrompt(await projectInput(content, project))) !== s.hash;
    const text = shown(content, { kind: 'summaries', key: project.slug, title: project.label, at: project.slug }, s, stale, reviewedOnly);
    if (text) site.summary = { ...text, generatedAt: s.generatedAt };
  }
}

/** Pages the model can summarise: those without a summary of their own, with the prompt for each. */
export function pageInputs(content: Content): { key: string; prompt: string; variant: PageVariant; route: string; repo: string }[] {
  return Object.values(content.site.pages).flatMap((page) => {
    const source = content.site.sources.find((s) => s.slug === page.source)!;
    return Object.values(page.variants).flatMap((variant) => {
      const key = `${page.source}/${variant.file}`;
      const markdown = content.markdown.get(key);
      if (variant.summary || !markdown) return [];
      return [{ key, prompt: pagePrompt({ repo: source.label, title: variant.title, markdown }), variant, route: page.route, repo: source.label }];
    });
  });
}

/** Pages long enough to rewrite in plain language, summarised or not, with the prompt for each. */
export function plainInputs(content: Content): { key: string; prompt: string; variant: PageVariant; route: string; repo: string }[] {
  return Object.values(content.site.pages).flatMap((page) => {
    const source = content.site.sources.find((s) => s.slug === page.source)!;
    return Object.values(page.variants).flatMap((variant) => {
      const key = `${page.source}/${variant.file}`;
      const markdown = content.markdown.get(key);
      if (!markdown || markdown.length < PLAIN_MIN_CHARS) return [];
      return [{ key, prompt: pagePrompt({ repo: source.label, title: variant.title, markdown }), variant, route: page.route, repo: source.label }];
    });
  });
}

function addPlainPages(content: Content, saved: Record<string, Summary>, reviewedOnly?: boolean): void {
  for (const { key, prompt, variant, route, repo } of plainInputs(content)) {
    const s = saved[key];
    if (!s) continue;
    const stale = promptHash(s.model, prompt, PLAIN_SYSTEM) !== s.hash;
    const shownText = shown(content, { kind: 'plain', key, title: `${repo} · ${variant.title}`, at: route }, s, stale, reviewedOnly);
    if (!shownText) continue;
    const { text, ...about } = shownText;
    variant.plain = about;
    content.plain.set(key, text);
  }
}

async function readSummaryFile(content: Content, file: string): Promise<Record<string, Summary> | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8').catch(() => '{}')) as Record<string, Summary>;
  } catch (e) {
    content.warnings.push({ source: 'overdocs', file: basename(file), message: `Summaries left out: ${e instanceof Error ? e.message : String(e)}` });
    return undefined;
  }
}

function addPageSummaries(content: Content, summaries: Record<string, Summary>, reviewedOnly?: boolean): void {
  for (const { key, prompt, variant, route, repo } of pageInputs(content)) {
    const s = summaries[key];
    if (!s) continue;
    const stale = promptHash(s.model, prompt, PAGE_SYSTEM) !== s.hash;
    const text = shown(content, { kind: 'pages', key, title: `${repo} · ${variant.title}`, at: route }, s, stale, reviewedOnly);
    if (text) variant.aiSummary = text;
  }
}

/** The diagrams on each project page, with the prompt for a walkthrough of each, keyed project/kind. */
export function diagramInputs(content: Content): { key: string; prompt: string; project: string; kind: DiagramKind }[] {
  return content.site.projects.flatMap((project) => {
    const diagrams = projectDiagrams(project, content.site.sources, content.facts);
    const charts: [DiagramKind, string | undefined][] = [
      ['architecture', diagrams.architecture],
      ['flows', diagrams.flowChart],
    ];
    return charts.flatMap(([kind, mermaid]) =>
      mermaid ? [{ key: `${project.slug}/${kind}`, prompt: diagramPrompt({ project: project.label, kind, mermaid }), project: project.slug, kind }] : [],
    );
  });
}

function addDiagramNotes(content: Content, notes: Record<string, Summary>, reviewedOnly?: boolean): void {
  for (const { key, prompt, project, kind } of diagramInputs(content)) {
    const s = notes[key];
    const site = content.site.projects.find((p) => p.slug === project);
    if (!s || !site) continue;
    const stale = promptHash(s.model, prompt, DIAGRAM_SYSTEM) !== s.hash;
    const title = `${site.label} · ${kind === 'architecture' ? 'architecture' : 'data flow'} diagram`;
    const text = shown(content, { kind: 'diagrams', key, title, at: project }, s, stale, reviewedOnly);
    if (text) site.diagramNotes = { ...site.diagramNotes, [kind]: text };
  }
}

const prose = new WeakMap<Content, { route: string; text: string }[]>();

// Without inline code, where names such as SELECT or GET would pass for domain terms.
function proseOf(content: Content): { route: string; text: string }[] {
  let docs = prose.get(content);
  if (!docs) {
    docs = Object.values(content.site.pages).flatMap((page) =>
      Object.values(page.variants).map((v) => ({ route: page.route, text: plainText(content.markdown.get(`${page.source}/${v.file}`) ?? '', false) })),
    );
    prose.set(content, docs);
  }
  return docs;
}

/** Abbreviations no glossary defines that the model can explain, for these repos or all, with the prompt for each. */
export function termInputs(content: Content, repos?: string[]): { key: string; prompt: string }[] {
  const defined = content.glossary.filter((t) => t.definitions.some((d) => d.source));
  return termCandidates(content.site, proseOf(content), defined, repos?.length ? new Set(repos) : undefined).map((c) => ({
    key: c.term,
    prompt: termPrompt(c),
  }));
}

// A saved explanation is shown while its term is still a candidate in the repos it was written for.
function suggestedTerms(content: Content, saved: Record<string, TermSummary>, reviewedOnly?: boolean): SuggestedTerm[] {
  const prompts = new Map<string, Map<string, string>>();
  return Object.entries(saved).flatMap(([term, s]) => {
    if (s.text.trim().replace(/\.$/, '') === UNKNOWN) return [];
    const scope = (s.repos ?? []).join(',');
    if (!prompts.has(scope)) prompts.set(scope, new Map(termInputs(content, s.repos).map((t) => [t.key, t.prompt])));
    const prompt = prompts.get(scope)!.get(term);
    if (!prompt) return [];
    const stale = promptHash(s.model, prompt, TERM_SYSTEM) !== s.hash;
    // The anchor is set once the glossary has its ids.
    const text = shown(content, { kind: 'glossary', key: term, title: term, at: '' }, s, stale, reviewedOnly);
    return text ? [{ term, ...text }] : [];
  });
}

export async function loadContent(
  userConfig: OverdocsConfig,
  options: LoadOptions & GeneratedFiles & { reviewedOnly?: boolean },
): Promise<Content> {
  const config = resolveConfig(userConfig);
  const loaded = new Map<string, LoadedSource>();
  const inputs = await Promise.all(
    config.sources.map(async (source) => {
      const src = await loadSource(source, options);
      loaded.set(source.slug, src);
      const targets = linkTargets(src.files, source.repoUrl);
      if (source.icon && !/^https:/.test(source.icon)) targets.push(source.icon);
      return { source, files: src.files, existing: src.existing(targets) };
    }),
  );
  const { site, warnings } = buildSite(config, inputs);
  const repos: Record<string, RepoFacts> = {};
  for (const { slug } of config.sources) {
    const read = readFacts(slug, loaded.get(slug)!.codeFiles);
    repos[slug] = read.facts;
    warnings.push(...read.warnings);
  }
  await Promise.all(
    config.sources.map(({ slug }) => addPackageExports(repos[slug]!.packages, loaded.get(slug)!.codeFiles, loaded.get(slug)!.readCode)),
  );
  const since = new Date(Date.now() - CHANGES_DAYS * 86_400_000).toISOString();
  const history: Record<string, Commit[]> = {};
  await Promise.all(
    config.sources.map(async ({ slug }) => {
      try {
        history[slug] = (await loaded.get(slug)!.history?.(since)) ?? [];
      } catch (e) {
        warnings.push({ source: slug, file: '', message: `Recent changes left out: ${e instanceof Error ? e.message : String(e)}` });
      }
    }),
  );
  const fileDates: Record<string, Record<string, string>> = {};
  await Promise.all(config.sources.map(async ({ slug }) => (fileDates[slug] = (await loaded.get(slug)!.lastChanged?.()) ?? {})));
  addCodeOwners(site, Object.fromEntries([...loaded].map(([slug, l]) => [slug, l.codeFiles])));
  const files = new Map<string, { source: LoadedSource; path: string }>();
  const watch: string[] = [];
  for (const s of site.sources) {
    const source = loaded.get(s.slug)!;
    const docs = [...Object.keys(s.files), ...s.assets];
    for (const path of docs) files.set(`${s.slug}/${path}`, { source, path });
    const exported = repos[s.slug]!.packages.flatMap((p) => p.exports ?? []).flatMap((e) => [e.file, ...e.names.flatMap((n) => n.file ?? [])]);
    for (const path of new Set([...docs, ...source.codeFiles.map((f) => f.path), ...exported])) {
      const disk = source.diskPath?.(path);
      if (disk) watch.push(normalizePath(disk));
    }
  }
  const search = searchDocs(site, inputs);
  const glossary = glossaryFrom(site, inputs, search);
  site.glossaryTerms = glossary.length;
  const changes = changesFrom(site, history, since, fileDates);
  const gaps = gapsFrom(site, repos, search, warnings, changes.lastChanged);
  site.gapRepos = gaps.length;
  const content: Content = {
    site,
    warnings,
    files,
    watch,
    search,
    glossary,
    gaps,
    generated: [],
    llmsFull: llmsFull(site, inputs),
    facts: { repos, links: crossRepoLinks(repos) },
    changes,
    versions: {},
    markdown: new Map(inputs.flatMap(({ source, files: list }) => list.map((f) => [`${source.slug}/${f.path}`, f.content] as const))),
    plain: new Map(),
  };
  const { reviewedOnly } = options;
  if (options.summaries) {
    const summaries = await readSummaryFile(content, options.summaries);
    if (summaries) await addSummaries(content, config, summaries, reviewedOnly);
    watch.push(normalizePath(options.summaries));
  }
  if (options.pageSummaries) {
    const summaries = await readSummaryFile(content, options.pageSummaries);
    if (summaries) addPageSummaries(content, summaries, reviewedOnly);
    watch.push(normalizePath(options.pageSummaries));
  }
  if (options.plainPages) {
    const saved = await readSummaryFile(content, options.plainPages);
    if (saved) addPlainPages(content, saved, reviewedOnly);
    watch.push(normalizePath(options.plainPages));
  }
  if (options.diagramNotes) {
    const notes = await readSummaryFile(content, options.diagramNotes);
    if (notes) addDiagramNotes(content, notes, reviewedOnly);
    watch.push(normalizePath(options.diagramNotes));
  }
  if (options.termSuggestions) {
    const saved = await readSummaryFile(content, options.termSuggestions);
    if (saved) {
      content.glossary = glossaryFrom(site, inputs, search, suggestedTerms(content, saved as Record<string, TermSummary>, reviewedOnly));
      site.glossaryTerms = content.glossary.length;
      const ids = new Map(content.glossary.map((t) => [t.term.toLowerCase(), t.id]));
      for (const g of content.generated) if (g.kind === 'glossary') g.at = ids.get(g.key.toLowerCase()) ?? '';
    }
    watch.push(normalizePath(options.termSuggestions));
  }
  if (content.generated.length) {
    site.generated = { total: content.generated.length, toReview: content.generated.filter((g) => !g.reviewed || g.stale).length };
  }
  await addVersions(content, config, options);
  return content;
}

// Releases are read like the current source, but only for their pages: search, facts, the glossary and the rest
// stay with the current docs.
async function addVersions(content: Content, config: ResolvedConfig, options: LoadOptions): Promise<void> {
  const releases = config.sources.flatMap((source) => source.versions.map((version) => ({ source, version })));
  if (!releases.length) return;
  const read = await Promise.all(
    releases.map(async ({ source, version }) => {
      const copy = { ...source, slug: versionSlug(source.slug, version), branch: version };
      try {
        const loaded = await loadVersion(source, version, options);
        const targets = linkTargets(loaded.files, copy.repoUrl);
        const input = { source: copy, files: loaded.files, existing: loaded.existing(targets) };
        const { site } = buildSite({ ...config, sources: [copy], projects: [] }, [input]);
        addCodeOwners(site, { [copy.slug]: loaded.codeFiles });
        return [{ site, loaded, slug: copy.slug, of: source.slug, version }];
      } catch (e) {
        content.warnings.push({ source: source.slug, file: '', message: `Version ${version} left out: ${e instanceof Error ? e.message : String(e)}` });
        return [];
      }
    }),
  );
  content.site.versions = read.flat().map(({ site, loaded, slug, of, version }) => {
    content.versions[slug] = site.pages;
    const [copy] = site.sources;
    for (const path of [...Object.keys(copy!.files), ...copy!.assets]) content.files.set(`${slug}/${path}`, { source: loaded, path });
    // The sidebar shows the current docs, so a release needs no nav of its own.
    return { ...copy!, nav: [], versionOf: of, version };
  });
}

function report(content: Content, log: (msg: string) => void): void {
  const pages = Object.keys(content.site.pages).length;
  log(`overdocs: ${content.site.sources.length} sources, ${pages} pages, ${content.warnings.length} warnings`);
  for (const w of content.warnings.slice(0, 20)) log(`  ${w.source}/${w.file}: ${w.message}`);
  if (content.warnings.length > 20) log(`  … ${content.warnings.length - 20} more in ${CONTENT_BASE}/warnings.json`);
}

const SETTINGS_URL = '/_hub/settings';
const REVIEW_URL = '/_hub/review';

async function readBody(req: IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error('Too large.');
  }
  return JSON.parse(body);
}

const LOOPBACK_ADDRESS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

// Saved settings name folders the server then reads, so only the hub's own pages on this PC may use them:
// the socket shuts out the network (--host), Host shuts out DNS rebinding, Origin shuts out other sites.
const fromHubPage = (req: IncomingMessage) => {
  const { origin, host = '' } = req.headers;
  if (!LOOPBACK_ADDRESS.has(req.socket.remoteAddress ?? '') || !LOOPBACK_HOST.test(host)) return false;
  return origin === undefined ? req.method === 'GET' : origin === `http://${host}` || origin === `https://${host}`;
};

export interface OverdocsOptions extends GeneratedFiles {
  config: OverdocsConfig;
  configDir: string;
  cacheDir: string;
  /** File the dev server's Edit hub page saves to; its lists replace the config's. */
  settings?: string;
  /** Shown on the Edit hub page. */
  configFile?: string;
}

export function overdocs(options: OverdocsOptions): Plugin {
  let content: Content | undefined;
  let config = options.config;
  let base = '';
  let building = false;
  // The Review page keeps its own state, so its saves reload the content without reloading the page.
  let quietWrite: string | undefined;
  let savingSettings: { file: string; done: Promise<Content> } | undefined;
  const loadOptions = {
    summaries: options.summaries,
    pageSummaries: options.pageSummaries,
    plainPages: options.plainPages,
    termSuggestions: options.termSuggestions,
    diagramNotes: options.diagramNotes,
    configDir: options.configDir,
    cacheDir: options.cacheDir,
    token: process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN,
    gitlabToken: process.env.GITLAB_TOKEN,
    azureToken: process.env.AZURE_DEVOPS_TOKEN ?? process.env.AZURE_DEVOPS_EXT_PAT,
  };
  const load = async () => {
    config = applySettings(options.config, options.settings ? await readSettings(options.settings) : undefined);
    content = await loadContent(config, { ...loadOptions, reviewedOnly: building && config.publishReviewedOnly === true });
    return content;
  };
  const json: Record<string, (c: Content) => unknown> = {
    'site.json': (c) => c.site,
    'warnings.json': (c) => c.warnings,
    'search.json': (c) => c.search,
    'facts.json': (c) => c.facts,
    'changes.json': (c) => c.changes,
    'glossary.json': (c) => c.glossary,
    'gaps.json': (c) => c.gaps,
  };

  // Served at the site root, where tools look for them.
  const text: Record<string, (c: Content) => string> = {
    'llms.txt': (c) => llmsIndex(c.site, base),
    'llms-full.txt': (c) => c.llmsFull,
  };

  const sendJson = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };

  const settingsApi = (server: ViteDevServer) => {
    server.middlewares.use(base + SETTINGS_URL, async (req, res) => {
      const file = options.settings;
      if (!file || !fromHubPage(req)) return sendJson(res, 403, { error: 'Not allowed.' });
      try {
        if (req.method === 'GET') {
          if (!content) await load();
          const shown = (f: string) => relative(process.cwd(), f) || f;
          return sendJson(res, 200, { settings: settingsOf(config), file: shown(file), saved: existsSync(file), configFile: options.configFile && shown(options.configFile) });
        }
        if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Use GET or PUT.' });
        const { settings, config: next } = checkSettings(options.config, await readBody(req));
        const missing = next.sources.filter((s) => s.local !== undefined && !existsSync(resolve(options.configDir, s.local)));
        if (missing.length) throw new Error(`No folder at ${missing.map((s) => `${s.local} (${s.slug})`).join(', ')}.`);
        await writeFile(`${file}.tmp`, `${JSON.stringify(settings, null, 2)}\n`);
        await rename(`${file}.tmp`, file);
        // Set before any fs event can run, so the watcher waits for this load instead of doubling the host API calls.
        const done = load();
        savingSettings = { file: normalizePath(file), done };
        // Otherwise a repo that can't be read only shows up in the terminal, and the site looks unchanged.
        try {
          await done;
        } catch (e) {
          return sendJson(res, 200, { ok: true, warning: e instanceof Error ? e.message : String(e) });
        } finally {
          if (savingSettings?.done === done) savingSettings = undefined;
        }
        sendJson(res, 200, { ok: true });
      } catch (e) {
        sendJson(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    });
  };

  // Approving writes to the summarize files, which the watcher then reloads.
  const reviewApi = (server: ViteDevServer) => {
    server.middlewares.use(base + REVIEW_URL, async (req, res) => {
      if (!fromHubPage(req)) return sendJson(res, 403, { error: 'Not allowed.' });
      try {
        if (req.method === 'GET') return sendJson(res, 200, (content ?? (await load())).generated);
        if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Use GET or PUT.' });
        const body = (await readBody(req)) as { kind?: unknown; key?: unknown; text?: unknown; reviewed?: unknown };
        const kind = typeof body.kind === 'string' && Object.hasOwn(FILE_OF, body.kind) ? (body.kind as GeneratedKind) : undefined;
        const file = kind && options[FILE_OF[kind]];
        if (!file || typeof body.key !== 'string') throw new Error('Unknown text.');
        const saved = JSON.parse(await readFile(file, 'utf8')) as Record<string, Summary>;
        const text = typeof body.text === 'string' ? body.text : undefined;
        const next = reviewEntry(saved, body.key, { reviewed: body.reviewed === true, text });
        quietWrite = normalizePath(file);
        await writeFile(`${file}.tmp`, `${JSON.stringify(next, null, 2)}\n`);
        await rename(`${file}.tmp`, file);
        sendJson(res, 200, { ok: true });
      } catch (e) {
        sendJson(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    });
  };

  const serve = (server: ViteDevServer) => {
    settingsApi(server);
    reviewApi(server);
    server.middlewares.use(async (req, res, next) => {
      const prefix = base + CONTENT_BASE + '/';
      const rawUrl = (req.url ?? '').split('?')[0]!;
      const name = rawUrl.startsWith(base + '/') ? rawUrl.slice(base.length + 1) : '';
      const isText = Object.hasOwn(text, name);
      if (!isText && !rawUrl.startsWith(prefix)) return next();
      try {
        if (isText) {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(text[name]!(content ?? (await load())));
          return;
        }
        const path = decodeURIComponent(rawUrl.slice(prefix.length));
        const c = content ?? (await load());
        const version = /^versions\/(.+)\.json$/.exec(path)?.[1];
        const data = json[path] ?? (version && Object.hasOwn(c.versions, version) ? () => c.versions[version] : undefined);
        if (data) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(data(c)));
          return;
        }
        const plain = path.startsWith('plain/') ? c.plain.get(path.slice('plain/'.length)) : undefined;
        if (plain !== undefined) {
          res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
          res.end(plain);
          return;
        }
        // Only files the build picked are served, never anything else on disk.
        const file = path.startsWith('files/') ? c.files.get(path.slice('files/'.length)) : undefined;
        if (!file) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        res.setHeader('Content-Type', MIME[extname(file.path).toLowerCase()] ?? 'application/octet-stream');
        // An SVG opened as a page could run scripts on the hub's origin.
        res.setHeader('Content-Security-Policy', 'sandbox');
        res.end(await file.source.read(file.path));
      } catch (e) {
        next(e);
      }
    });
  };

  return {
    name: 'overdocs-content',
    configResolved(config) {
      base = config.base.replace(/\/$/, '');
      building = config.command === 'build';
    },
    async buildStart() {
      if (!content) await load();
      report(content!, (m) => this.info(m));
    },
    async configureServer(server) {
      serve(server);
      let watched = new Set<string>();
      // Saved settings can add repos, whose files then need watching too.
      const watch = (c: Content) => {
        watched = new Set(options.settings ? [...c.watch, normalizePath(options.settings)] : c.watch);
        server.watcher.add([...watched]);
      };
      watch(content ?? (await load()));
      // The summaries and settings files may appear after the server started, and deleting settings undoes them.
      server.watcher.on('all', async (event, file) => {
        if (!['change', 'add', 'unlink'].includes(event) || !watched.has(normalizePath(file))) return;
        const saved = savingSettings?.file === normalizePath(file) ? savingSettings : undefined;
        if (saved) savingSettings = undefined;
        try {
          await (saved?.done ?? load());
        } catch (e) {
          server.config.logger.error(`overdocs: ${e instanceof Error ? e.message : String(e)}`);
          return;
        }
        watch(content!);
        report(content!, (m) => server.config.logger.info(m));
        if (quietWrite === normalizePath(file)) quietWrite = undefined;
        else server.ws.send({ type: 'full-reload' });
      });
    },
    async generateBundle() {
      const c = content ?? (await load());
      const emit = (fileName: string, source: string | Uint8Array) =>
        this.emitFile({ type: 'asset', fileName: fileName.replace(/^\//, ''), source });
      for (const [name, data] of Object.entries(json)) {
        // warnings.json is read by people, so it stays readable.
        emit(`${CONTENT_BASE}/${name}`, JSON.stringify(data(c), null, name === 'warnings.json' ? 2 : undefined));
      }
      for (const [slug, pages] of Object.entries(c.versions)) emit(`${CONTENT_BASE}/versions/${slug}.json`, JSON.stringify(pages));
      for (const [name, data] of Object.entries(text)) emit(name, data(c));
      for (const [served, plain] of c.plain) emit(`${CONTENT_BASE}/plain/${served}`, plain);
      for (const [served, { source, path }] of c.files) emit(`${CONTENT_BASE}/files/${served}`, await source.read(path));
      emit('licenses.txt', await licensesText());
    },
  };
}
