import { CONTENT_BASE, encodePath, repoLink } from './links.ts';
import type { SourceInput } from './site.ts';
import type { NavNode, PageEntry, PageVariant, SiteData, SiteSource } from './types.ts';

// Text files for LLMs, following the llms.txt convention: an index of pages that link to their
// Markdown, and one file with every page.

const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

function routesOf(nodes: NavNode[]): string[] {
  return nodes.flatMap((n) => [...(n.route ? [n.route] : []), ...routesOf(n.children)]);
}

/** Pages per source, in sidebar order, with the variant in the source's own language first. */
function pagesInOrder(site: SiteData): { source: SiteSource; pages: { page: PageEntry; variants: [string, PageVariant][] }[] }[] {
  return site.sources.map((source) => {
    const routes = [...new Set([...(source.home ? [source.home] : []), ...routesOf(source.nav)])];
    const pages = routes.flatMap((route) => {
      const page = site.pages[route];
      if (!page) return [];
      const variants = Object.entries(page.variants).sort(([a], [b]) =>
        a === source.language ? -1 : b === source.language ? 1 : a.localeCompare(b),
      );
      return [{ page, variants }];
    });
    return { source, pages };
  });
}

function rawUrl(base: string, source: SiteSource, file: string): string {
  return `${base}${CONTENT_BASE}/files/${source.slug}/${encodePath(file)}`;
}

export function llmsIndex(site: SiteData, base = ''): string {
  const groups = pagesInOrder(site);
  const pageCount = groups.reduce((n, g) => n + g.pages.length, 0);
  const lines = [
    `# ${site.title}`,
    '',
    `> Documentation from ${site.sources.length} ${site.sources.length === 1 ? 'repository' : 'repositories'}, ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}. Each link is the page's Markdown source. ${base}/llms-full.txt has every page in one file.`,
  ];
  for (const { source, pages } of groups) {
    lines.push('', `## ${source.label}`, '');
    for (const { variants } of pages) {
      const [first, ...others] = variants;
      const main = first![1];
      let line = `- [${main.title}](${rawUrl(base, source, main.file)})`;
      if (main.summary) line += `: ${main.summary}`;
      if (others.length > 0) line += ` (also in ${others.map(([lang, v]) => `[${lang}](${rawUrl(base, source, v.file)})`).join(', ')})`;
      lines.push(line);
    }
  }
  return lines.join('\n') + '\n';
}

export function llmsFull(site: SiteData, inputs: SourceInput[]): string {
  const contents = new Map(inputs.flatMap((i) => i.files.map((f) => [`${i.source.slug}/${f.path}`, f.content])));
  const parts = [`# ${site.title}`];
  for (const { source, pages } of pagesInOrder(site)) {
    for (const { variants } of pages) {
      const [, main] = variants[0]!;
      const markdown = (contents.get(`${source.slug}/${main.file}`) ?? '').replace(FRONT_MATTER, '').trim();
      const where = repoLink(source, 'blob', encodePath(main.file)) ?? main.file;
      parts.push(`Source: ${source.label}, ${where}\n\n${markdown}`);
    }
  }
  return parts.join('\n\n---\n\n') + '\n';
}
