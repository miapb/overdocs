import type { Element, Root, RootContent } from 'hast';
import { describe, expect, it } from 'vitest';
import { FOLD_SUMMARY, foldSections } from './tree.ts';

const el = (tagName: string, children: RootContent[] = [], properties: Element['properties'] = {}): Element =>
  ({ type: 'element', tagName, properties, children }) as Element;
const p = (value: string) => el('p', [{ type: 'text', value }]);
const words = (n: number) => Array.from({ length: n }, (_, i) => `Word${i}`).join(' ');
const mermaid = el('pre', [el('code', [{ type: 'text', value: 'graph LR' }], { className: ['language-mermaid'] })]);

const sections = (tree: Root) => tree.children.filter((n): n is Element => n.type === 'element' && n.tagName === 'section');

describe('foldSections', () => {
  it('wraps a long level-2 section with its first sentence as summary', () => {
    const tree: Root = { type: 'root', children: [el('h1'), p('Intro.'), el('h2'), p(`The order is saved. ${words(100)}`), el('h2'), p('Short.')] };
    const out = foldSections(tree);
    const [fold] = sections(out);
    expect(sections(out)).toHaveLength(1);
    expect(fold!.properties[FOLD_SUMMARY]).toBe('The order is saved.');
    expect(fold!.children).toHaveLength(2);
    expect(out.children).toHaveLength(6 - 2 + 1);
  });

  it('leaves short sections, sections without a paragraph and sections with a diagram open', () => {
    const long = p(`First. ${words(100)}`);
    const tree: Root = { type: 'root', children: [el('h2'), p('Only a few words.'), el('h2'), el('ul', [el('li', [{ type: 'text', value: words(100) }])]), el('h2'), long, mermaid] };
    expect(sections(foldSections(tree))).toHaveLength(0);
  });

  it('does not end the summary at an abbreviation', () => {
    const tree: Root = { type: 'root', children: [el('h2'), p(`Use a tool, e.g. the CLI, to run it. ${words(100)}`)] };
    expect(sections(foldSections(tree))[0]!.properties[FOLD_SUMMARY]).toBe('Use a tool, e.g. the CLI, to run it.');
  });

  it('does not count code towards the length and shortens a long first sentence', () => {
    const code = el('pre', [el('code', [{ type: 'text', value: words(200) }])]);
    expect(sections(foldSections({ type: 'root', children: [el('h2'), p('Run it.'), code] }))).toHaveLength(0);

    const [fold] = sections(foldSections({ type: 'root', children: [el('h2'), p(words(100))] }));
    const summary = fold!.properties[FOLD_SUMMARY] as string;
    expect(summary.endsWith('…')).toBe(true);
    expect(summary.length).toBeLessThanOrEqual(221);
  });
});
