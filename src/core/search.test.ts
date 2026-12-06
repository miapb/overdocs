import { describe, expect, it } from 'vitest';
import { resolveConfig } from './config.ts';
import { plainText, searchDocs } from './search.ts';
import { buildSite } from './site.ts';

describe('plainText', () => {
  it('keeps the words and drops markup, front matter, code and diagrams', () => {
    const md = '---\ntitle: T\n---\n# Head\n\nSome **bold** [link](x.md) text.\n\n```mermaid\ngraph LR\n```\n\n| a | b |\n|---|---|\n| c | d |';
    expect(plainText(md)).toBe('Head Some bold link text. a b c d');
    expect(plainText('Run `SELECT` now.', false)).toBe('Run now.');
  });
});

describe('searchDocs', () => {
  it('makes one entry per page and language', () => {
    const config = resolveConfig({ sources: [{ slug: 'ns', label: 'NS', local: '.', language: 'nb' }] });
    const inputs = [
      {
        source: config.sources[0]!,
        files: [
          { path: 'status.md', content: '# Status\n\nRapport' },
          { path: 'status.en.md', content: '# Status report\n\nReport' },
        ],
        existing: [],
      },
    ];
    const { site } = buildSite(config, inputs);
    expect(searchDocs(site, inputs)).toEqual([
      { id: '/ns/status|en', route: '/ns/status', lang: 'en', source: 'NS', title: 'Status report', text: 'Status report Report' },
      { id: '/ns/status|nb', route: '/ns/status', lang: 'nb', source: 'NS', title: 'Status', text: 'Status Rapport' },
    ]);
  });
});
