import type { Element } from 'hast';
import { describe, expect, it } from 'vitest';
import { markdownToHast, previewSource } from './parse.ts';
import { SUMMARY_SLOT, splitTree } from './tree.ts';

const elements = (md: string) => markdownToHast(md).children.filter((n): n is Element => n.type === 'element');

describe('markdownToHast', () => {
  it('puts the summary slot after the first h1 and gives headings ids', () => {
    const [h1, slot, h2] = elements('# Title\n\n## Part one');
    expect(h1?.tagName).toBe('h1');
    expect(slot?.properties[SUMMARY_SLOT]).toBe('');
    expect(h2?.properties.id).toBe('part-one');
  });

  it('keeps safe raw html and drops scripts', () => {
    const html = JSON.stringify(markdownToHast('<details><summary>More</summary>x</details>\n\n<script>alert(1)</script>'));
    expect(html).toContain('"details"');
    expect(html).not.toContain('script');
  });

  it('skips front matter and reads tables', () => {
    const tags = elements('---\ntitle: T\n---\n\n| a |\n| - |\n| 1 |').map((e) => e.tagName);
    expect(tags).toContain('table');
    expect(tags).not.toContain('hr');
  });
});

describe('splitTree', () => {
  const md = Array.from({ length: 20 }, (_, i) => `## Heading ${i}\n\n${'text '.repeat(40)}`).join('\n\n');

  it('keeps every node, in order', () => {
    const tree = markdownToHast(md);
    const chunks = splitTree(tree, 300, 1000);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.flatMap((c) => c.children)).toEqual(tree.children);
  });

  it('makes the first piece smaller than the rest', () => {
    const [first, second] = splitTree(markdownToHast(md), 300, 1000);
    expect(first!.children.length).toBeLessThan(second!.children.length);
  });

  it('returns one piece for an empty page', () => {
    expect(splitTree(markdownToHast(''), 10, 10)).toHaveLength(1);
  });
});

describe('previewSource', () => {
  const filler = 'x'.repeat(50);

  it('leaves short pages alone', () => {
    expect(previewSource('# A\n\nshort', 100)).toBeUndefined();
  });

  it('cuts before a heading after the size, not inside code', () => {
    const md = [filler, '```', '# not a heading', '```', '## Second', filler, '## Third', filler, filler].join('\n');
    const preview = previewSource(md, 40)!;
    expect(preview).toContain('# not a heading');
    expect(preview).not.toContain('Second');
  });

  it('keeps the link definitions from the rest of the page', () => {
    const md = ['## [1.0.0]', filler, '## [0.9.0]', filler, filler, '[1.0.0]: https://example.com/1.0.0'].join('\n');
    const preview = previewSource(md, 40)!;
    expect(preview).not.toContain('0.9.0');
    expect(preview).toContain('[1.0.0]: https://example.com/1.0.0');
  });
});
