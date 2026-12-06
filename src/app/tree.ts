import type { Root } from 'hast';

// Kept apart from parse.ts so the main bundle does not pull in the parser.
export const SUMMARY_SLOT = 'data-overdocs-summary';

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
