import { visit } from 'unist-util-visit';
import { parser } from './markdown.ts';
import type { SourceInput } from './site.ts';
import type { SiteData } from './types.ts';

export interface SearchDoc {
  id: string;
  route: string;
  lang: string;
  source: string;
  title: string;
  text: string;
}

const MAX_TEXT = 20_000;

/** The readable words of a page, without code blocks or front matter, and without inline code when code is false. */
export function plainText(markdown: string, code = true): string {
  const parts: string[] = [];
  visit(parser.parse(markdown), (node) => {
    if (node.type === 'text' || (code && node.type === 'inlineCode')) parts.push(node.value);
  });
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}

export function searchDocs(site: SiteData, inputs: SourceInput[]): SearchDoc[] {
  const contents = new Map(inputs.flatMap((i) => i.files.map((f) => [`${i.source.slug}/${f.path}`, f.content])));
  const labels = new Map(site.sources.map((s) => [s.slug, s.label]));
  return Object.values(site.pages).flatMap((page) =>
    Object.entries(page.variants)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([lang, v]) => ({
        id: `${page.route}|${lang}`,
        route: page.route,
        lang,
        source: labels.get(page.source) ?? page.source,
        title: v.title,
        text: plainText(contents.get(`${page.source}/${v.file}`) ?? ''),
      })),
  );
}
