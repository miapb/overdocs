import { describe, expect, it } from 'vitest';
import { readMarkdown } from './markdown.ts';

describe('readMarkdown', () => {
  it('takes the title from the first h1', () => {
    const md = '# Network statement\n\nSome text\n\n# Second';
    expect(readMarkdown(md).title).toBe('Network statement');
  });

  it('prefers front matter title', () => {
    const md = '---\ntitle: From front matter\norder: 3\n---\n\n# Heading';
    const r = readMarkdown(md);
    expect(r.title).toBe('From front matter');
    expect(r.order).toBe(3);
  });

  it('reads sidebar_position as order', () => {
    expect(readMarkdown('---\nsidebar_position: 2\n---\n# A').order).toBe(2);
  });

  it('reads summary, then description, from front matter', () => {
    expect(readMarkdown('---\nsummary: Short\ndescription: Long\n---\n# A').summary).toBe('Short');
    expect(readMarkdown('---\ndescription: Long\n---\n# A').summary).toBe('Long');
    expect(readMarkdown('# A').summary).toBeUndefined();
  });

  it('falls back to the first heading of any level', () => {
    expect(readMarkdown('Intro\n\n## Only h2').title).toBe('Only h2');
  });

  it('ignores # lines inside code blocks', () => {
    expect(readMarkdown('```sh\n# not a title\n```\n\n# Real').title).toBe('Real');
  });

  it('keeps inline code text in titles', () => {
    expect(readMarkdown('# The `config` file').title).toBe('The config file');
  });

  it('returns undefined title when there is no heading', () => {
    expect(readMarkdown('just text').title).toBeUndefined();
  });

  it('survives broken front matter', () => {
    expect(readMarkdown('---\ntitle: [unclosed\n---\n# H').title).toBe('H');
  });

  it('collects link and image urls, including reference definitions and raw html', () => {
    const md = [
      '[a](./a.md#top) ![img](img/x.png "t") [ref][r]',
      '',
      '<img src="diagram.svg"> <a href="../b.md">b</a>',
      '',
      '[r]: other.md',
    ].join('\n');
    expect(readMarkdown(md).urls.sort()).toEqual(['../b.md', './a.md#top', 'diagram.svg', 'img/x.png', 'other.md']);
  });

  it('takes the first real paragraph as intro, skipping badges', () => {
    const md = '# Shop\n\n[![build](b.svg)](ci) ![cov](c.svg)\n\nThe *order* service for the shop,\nwith payments.\n\nMore.';
    expect(readMarkdown(md).intro).toBe('The order service for the shop, with payments.');
    expect(readMarkdown(`# T\n\n${'word '.repeat(80)}`).intro).toMatch(/^word .{200,}…$/);
  });
});
