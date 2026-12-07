import type { Heading, Paragraph, Root } from 'mdast';
import { toString as textOf } from 'mdast-util-to-string';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { parse as parseYaml } from 'yaml';
import { frontMatterOwners } from './owners.ts';

export interface MarkdownInfo {
  title?: string;
  order?: number;
  summary?: string;
  /** owner or owners from front matter. */
  owners?: string[];
  /** First paragraph with real text (badge rows are skipped), shortened. */
  intro?: string;
  /** Every link and image URL, from Markdown and raw HTML. */
  urls: string[];
}

export const parser = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter, ['yaml']);
const INTRO_MAX = 280;
const HTML_URL = /\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

export function readFrontmatter(tree: Root): Record<string, unknown> {
  const node = tree.children[0];
  if (node?.type !== 'yaml') return {};
  try {
    const data: unknown = parseYaml(node.value);
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function readMarkdown(content: string): MarkdownInfo {
  const tree = parser.parse(content);
  const fm = readFrontmatter(tree);

  let h1: string | undefined;
  let firstHeading: string | undefined;
  const urls: string[] = [];
  visit(tree, (node) => {
    switch (node.type) {
      case 'heading': {
        const text = textOf(node as Heading).trim();
        if (!text) break;
        firstHeading ??= text;
        if ((node as Heading).depth === 1) h1 ??= text;
        break;
      }
      case 'link':
      case 'image':
      case 'definition':
        urls.push(node.url);
        break;
      case 'html':
        for (const m of node.value.matchAll(HTML_URL)) urls.push(m[1] ?? m[2] ?? '');
        break;
    }
  });

  const intro = tree.children
    .filter((n): n is Paragraph => n.type === 'paragraph')
    .map((n) => textOf(n, { includeImageAlt: false }).replace(/\s+/g, ' ').trim())
    .find((t) => t.length >= 20);

  const fmTitle = typeof fm.title === 'string' && fm.title.trim() ? fm.title.trim() : undefined;
  const orderValue = fm.order ?? fm.sidebar_position;
  const summary = [fm.summary, fm.description].find((v): v is string => typeof v === 'string' && v.trim() !== '');
  return {
    title: fmTitle ?? h1 ?? firstHeading,
    order: typeof orderValue === 'number' ? orderValue : undefined,
    summary: summary?.trim(),
    owners: frontMatterOwners(fm),
    intro: intro && intro.length > INTRO_MAX ? `${intro.slice(0, INTRO_MAX - 1).trimEnd()}…` : intro,
    urls: urls.filter(Boolean),
  };
}
