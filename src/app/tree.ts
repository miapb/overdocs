import type { Element, ElementContent, Root, RootContent } from 'hast';

// Kept apart from parse.ts so the main bundle does not pull in the parser.
export const SUMMARY_SLOT = 'data-overdocs-summary';

export const FOLD_SUMMARY = 'data-overdocs-fold';

const FOLD_MIN_WORDS = 80;
const SUMMARY_MAX = 220;

function text(node: RootContent | ElementContent): string {
  if (node.type === 'text') return node.value;
  if (node.type !== 'element') return '';
  if (node.tagName === 'pre') return '';
  return node.children.map(text).join('');
}

function hasDiagram(node: RootContent | ElementContent): boolean {
  if (node.type !== 'element') return false;
  const cls = node.properties.className;
  if (node.tagName === 'code' && Array.isArray(cls) && cls.includes('language-mermaid')) return true;
  return node.children.some(hasDiagram);
}

function firstSentence(nodes: RootContent[]): string | undefined {
  const paragraph = nodes.find((n): n is Element => n.type === 'element' && n.tagName === 'p');
  const words = paragraph && text(paragraph).replace(/\s+/g, ' ').trim();
  if (!words) return undefined;
  // A lowercase word after the stop means an abbreviation such as "e.g.", not the end of the sentence.
  const sentence = /^.+?[.!?](?=\s+\P{Ll}|$)/u.exec(words)?.[0] ?? words;
  return sentence.length > SUMMARY_MAX ? `${sentence.slice(0, SUMMARY_MAX).replace(/\s+\S*$/, '')}…` : sentence;
}

/**
 * Wraps each long level-2 section in a <section> that Overview folds behind its first sentence.
 * Sections with a diagram stay open: a diagram is overview material, and Mermaid cannot lay out a hidden one.
 */
export function foldSections(tree: Root): Root {
  const out: RootContent[] = [];
  let i = 0;
  const isH2 = (n: RootContent | undefined) => n?.type === 'element' && n.tagName === 'h2';
  while (i < tree.children.length) {
    const node = tree.children[i]!;
    if (!isH2(node)) {
      out.push(node);
      i++;
      continue;
    }
    let end = i + 1;
    while (end < tree.children.length && !isH2(tree.children[end])) end++;
    const body = tree.children.slice(i + 1, end);
    const words = body.map(text).join(' ').split(/\s+/).filter(Boolean).length;
    const summary = firstSentence(body);
    if (words < FOLD_MIN_WORDS || !summary || body.some(hasDiagram)) {
      out.push(...tree.children.slice(i, end));
    } else {
      const last = tree.children[end - 1]!;
      out.push({
        type: 'element',
        tagName: 'section',
        properties: { [FOLD_SUMMARY]: summary },
        children: tree.children.slice(i, end) as ElementContent[],
        position: node.position && last.position && { start: node.position.start, end: last.position.end },
      });
    }
    i = end;
  }
  return { ...tree, children: out };
}

// Splits the top level into pieces of roughly `size` source characters, the first one smaller,
// so the start of a long page can show before the rest is rendered.
export function splitTree(tree: Root, first: number, size: number): Root[] {
  const chunks: Root[] = [];
  let current: Root['children'] = [];
  let start = 0;
  for (const node of tree.children) {
    current.push(node);
    const end = node.position?.end.offset;
    if (end !== undefined && end - start >= (chunks.length === 0 ? first : size)) {
      chunks.push({ type: 'root', children: current });
      current = [];
      start = end;
    }
  }
  if (current.length > 0 || chunks.length === 0) chunks.push({ type: 'root', children: current });
  return chunks;
}
