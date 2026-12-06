import type { Element, Root } from 'hast';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { SUMMARY_SLOT } from './tree.ts';

// Leaves an empty slot after the first h1, where the page summary goes.
function rehypeSummarySlot() {
  return (tree: Root) => {
    const slot: Element = { type: 'element', tagName: 'div', properties: { [SUMMARY_SLOT]: '' }, children: [] };
    const h1 = tree.children.findIndex((n) => n.type === 'element' && n.tagName === 'h1');
    tree.children.splice(h1 + 1, 0, slot);
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSanitize)
  .use(rehypeSlug)
  .use(rehypeSummarySlot)
  .freeze();

export function markdownToHast(markdown: string): Root {
  return processor.runSync(processor.parse(markdown), markdown) as Root;
}

const FENCE = /^ {0,3}(```|~~~)/;
const HEADING = /^ {0,3}#{1,6}\s/;
const DEFINITION = /^ {0,3}\[[^\]]+\]:\s*\S/;

// The start of a long page, cut before a heading outside code, with the page's link definitions
// added so reference links in it still work. Undefined when the page is short.
export function previewSource(markdown: string, size: number): string | undefined {
  if (markdown.length < size * 2) return undefined;
  const lines = markdown.split('\n');
  let length = 0;
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (FENCE.test(line)) inFence = !inFence;
    else if (!inFence && length >= size && HEADING.test(line)) {
      const definitions = lines.slice(i).filter((l) => DEFINITION.test(l));
      return [...lines.slice(0, i), '', ...definitions].join('\n');
    }
    length += line.length + 1;
  }
  return undefined;
}
