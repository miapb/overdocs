import type { List, PhrasingContent, RootContent, Table } from 'mdast';
import { toString as textOf } from 'mdast-util-to-string';
import { parser, readFrontmatter } from './markdown.ts';
import type { SearchDoc } from './search.ts';
import type { SourceInput } from './site.ts';
import type { SiteData } from './types.ts';

export interface GlossaryDefinition {
  text: string;
  /** Text after the bold term in its cell or line, such as "(Graph portal)". */
  aside?: string;
  /** Repo and page the definition is on; a model's definition has neither. */
  source?: string;
  route?: string;
  lang?: string;
  /** Written by `npm run summarize -- --glossary`; stale when the passages it read have changed. */
  model?: string;
  stale?: boolean;
  reviewed?: true;
}

/** A model's definition of a term no repo defines. */
export interface SuggestedTerm {
  term: string;
  text: string;
  model: string;
  stale?: boolean;
  reviewed?: true;
}

export interface GlossaryTerm {
  term: string;
  /** Anchor on the glossary page. */
  id: string;
  /** One per place the term is defined; several when repos define it differently. */
  definitions: GlossaryDefinition[];
  /** Routes of pages that use the term, glossary pages left out, at most USED_MAX. */
  usedOn: string[];
  usedCount: number;
}

const USED_MAX = 50;
const GLOSSARY_FILE = /(^|[-_.])(glossary|ordliste|begreper|terminology)([-_.]|$)/i;
const TERM_HEADER = /^(term|terms|begrep|begreper|ord|word|name|navn|abbreviation|acronym|forkortelse)\b/i;
const DEFINITION_HEADER = /^(definition|definisjon|meaning|betydning|description|beskrivelse|explanation|forklaring)\b/i;

const baseName = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '');

/** Whether a page is read for terms: a file named like a glossary, or front matter `glossary: true`. */
export function isGlossaryPage(path: string, content: string): boolean {
  if (GLOSSARY_FILE.test(baseName(path))) return true;
  // Parsing every page only to read its front matter is slow on large hubs.
  return content.trimStart().startsWith('---') && readFrontmatter(parser.parse(content)).glossary === true;
}

// Inline code keeps its backticks, so the page can show it as code.
function inlineText(nodes: PhrasingContent[]): string {
  return nodes
    .map((n) => (n.type === 'inlineCode' ? `\`${n.value}\`` : 'children' in n ? inlineText(n.children as PhrasingContent[]) : 'value' in n ? n.value : ''))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A bold start is the term and the rest an aside; otherwise the whole text is the term. */
function splitTerm(nodes: PhrasingContent[]): { term: string; aside?: string } {
  const first = nodes.find((n) => n.type !== 'text' || n.value.trim());
  if (first?.type !== 'strong') return { term: textOf({ type: 'paragraph', children: nodes }).trim() };
  const aside = inlineText(nodes.slice(nodes.indexOf(first) + 1));
  return { term: textOf(first).trim(), ...(aside && { aside }) };
}

function fromTable(table: Table): { term: string; aside?: string; text: string }[] {
  const [head, ...rows] = table.children;
  const headers = head?.children.map((c) => textOf(c).trim()) ?? [];
  const t = headers.findIndex((h) => TERM_HEADER.test(h));
  const d = headers.findIndex((h) => DEFINITION_HEADER.test(h));
  if (t < 0 || d < 0) return [];
  return rows.flatMap((row) => {
    const term = row.children[t];
    const def = row.children[d];
    if (!term || !def) return [];
    const text = inlineText(def.children);
    return text ? [{ ...splitTerm(term.children), text }] : [];
  });
}

// "- **Term**: meaning", "- **Term:** meaning" or "- **Term** – meaning".
function fromList(list: List): { term: string; text: string }[] {
  return list.children.flatMap((item) => {
    const para = item.children[0];
    if (para?.type !== 'paragraph') return [];
    const [strong, ...rest] = para.children;
    if (strong?.type !== 'strong') return [];
    const bold = textOf(strong).trim();
    const after = inlineText(rest);
    const text = bold.endsWith(':') ? after : /^[:–—-]\s/.test(after) || after.startsWith(':') ? after.replace(/^[:–—-]\s*/, '') : '';
    return text ? [{ term: bold.replace(/:$/, '').trim(), text }] : [];
  });
}

/** Terms defined on one glossary page, from tables with a term and a definition column and from bold-term lists. */
export function readTerms(markdown: string): { term: string; aside?: string; text: string }[] {
  const tree = parser.parse(markdown);
  const out: { term: string; aside?: string; text: string }[] = [];
  const walk = (nodes: RootContent[]) => {
    for (const node of nodes) {
      if (node.type === 'table') out.push(...fromTable(node));
      else if (node.type === 'list') out.push(...fromList(node));
      else if (node.type === 'blockquote') walk(node.children);
    }
  };
  walk(tree.children);
  return out.filter((t) => t.term.length > 1 && t.term.length <= 80);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "API" or "LinearLocation" match only as written; "track" also matches "Track".
function termPattern(term: string): RegExp {
  const caseSensitive = /\p{Lu}/u.test(term.slice(1));
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(term)}(?![\\p{L}\\p{N}_])`, caseSensitive ? 'u' : 'iu');
}

const idOf = (term: string) =>
  term
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'term';

export function glossaryFrom(site: SiteData, inputs: SourceInput[], search: SearchDoc[], suggested: SuggestedTerm[] = []): GlossaryTerm[] {
  const byKey = new Map<string, GlossaryTerm>();
  const glossaryRoutes = new Set<string>();
  for (const { source, files } of inputs) {
    const routes = site.sources.find((s) => s.slug === source.slug)?.files ?? {};
    for (const file of files) {
      const route = routes[file.path];
      if (!route) continue;
      if (!isGlossaryPage(file.path, file.content)) continue;
      glossaryRoutes.add(route);
      const lang = Object.entries(site.pages[route]?.variants ?? {}).find(([, v]) => v.file === file.path)?.[0] ?? source.language;
      for (const { term, aside, text } of readTerms(file.content)) {
        const key = term.toLowerCase();
        const entry = byKey.get(key) ?? { term, id: '', definitions: [], usedOn: [], usedCount: 0 };
        entry.definitions.push({ text, ...(aside && { aside }), source: source.slug, route, lang });
        byKey.set(key, entry);
      }
    }
  }
  // A repo's own definition wins over the model's.
  for (const { term, ...definition } of suggested) {
    if (byKey.has(term.toLowerCase())) continue;
    byKey.set(term.toLowerCase(), { term, id: '', definitions: [definition], usedOn: [], usedCount: 0 });
  }
  const ids = new Set<string>();
  const terms = [...byKey.values()].sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' }));
  for (const entry of terms) {
    let id = idOf(entry.term);
    for (let n = 2; ids.has(id); n++) id = `${idOf(entry.term)}-${n}`;
    ids.add(id);
    entry.id = id;
    const pattern = termPattern(entry.term);
    const used = new Set<string>();
    for (const doc of search) if (!glossaryRoutes.has(doc.route) && pattern.test(doc.text)) used.add(doc.route);
    entry.usedCount = used.size;
    entry.usedOn = [...used].slice(0, USED_MAX);
  }
  return terms;
}

// Abbreviations every developer knows; a glossary of them would bury the domain terms.
const COMMON = new Set(
  (
    'AI API CAUTION CD CHANGELOG CI CLI CPU CSS CSV DB DELETE DLL DNS EN EXE FAQ GB GET GPL GPU HTML HTTP HTTPS ID IDE IP ISO JS ' +
    'JSON JWT KB LICENSE LLM MB MIT MSI NB NN NOTE OK OS PATCH PC PDF PNG POST PR PUT RAM README REST SDK SHA SQL SSH SSL SVG ' +
    'TB TIP TLS TODO TS UI URI URL UTC UX VM WARNING XML YAML'
  ).split(' '),
);
const ABBREVIATION = /(?<![\p{L}\p{N}_])\p{Lu}[\p{Lu}\p{N}]{1,6}(?![\p{L}\p{N}_])/gu;
const SNIPPET_CHARS = 300;
const SNIPPETS = 4;

export interface TermCandidate {
  term: string;
  /** Passages around the term from different pages, for the model to explain it from. */
  snippets: string[];
}

/**
 * Abbreviations that pages in the given repos use but no glossary defines, used on at least two pages, most used first.
 * Only abbreviations: an ordinary word can't be told from a domain term without a model, and a model per word is too slow.
 */
export function termCandidates(site: SiteData, docs: { route: string; text: string }[], defined: GlossaryTerm[], repos?: Set<string>, max = 60): TermCandidate[] {
  const known = new Set(defined.map((t) => t.term.toLowerCase()));
  const pages = new Map<string, Map<string, string>>();
  for (const doc of docs) {
    const source = site.pages[doc.route]?.source;
    if (!source || (repos && !repos.has(source))) continue;
    for (const m of doc.text.matchAll(ABBREVIATION)) {
      const term = m[0];
      if (!/\p{Lu}.*\p{Lu}/u.test(term) || COMMON.has(term) || known.has(term.toLowerCase())) continue;
      const found = pages.get(term) ?? new Map<string, string>();
      if (!found.has(doc.route)) {
        const start = Math.max(0, m.index - SNIPPET_CHARS / 2);
        found.set(doc.route, doc.text.slice(start, start + SNIPPET_CHARS).trim());
      }
      pages.set(term, found);
    }
  }
  return [...pages]
    .filter(([, found]) => found.size >= 2)
    .sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b))
    .slice(0, max)
    .map(([term, found]) => ({ term, snippets: [...found.keys()].sort().slice(0, SNIPPETS).map((r) => found.get(r)!) }));
}
