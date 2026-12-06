import { describe, expect, it } from 'vitest';
import { resolveConfig } from './config.ts';
import { llmsFull, llmsIndex } from './llms.ts';
import { buildSite } from './site.ts';

const config = resolveConfig({
  title: 'Hub',
  sources: [{ slug: 'ns', label: 'NS', local: '.', language: 'nb', repoUrl: 'https://github.com/x/ns' }],
});
const inputs = [
  {
    source: config.sources[0]!,
    files: [
      { path: 'README.md', content: '# NS\n\nStart' },
      { path: 'docs/status.md', content: '---\nsummary: Ukentlig status\n---\n# Status\n\nRapport' },
      { path: 'docs/status.en.md', content: '# Status report\n\nReport' },
      { path: 'docs/Før og #1.md', content: '# Før\n\nTekst' },
    ],
    existing: [],
  },
];
const { site } = buildSite(config, inputs);

describe('llmsIndex', () => {
  it('lists pages in sidebar order with summaries and other languages', () => {
    const text = llmsIndex(site, '/hub');
    expect(text).toContain('# Hub');
    expect(text).toContain('## NS');
    expect(text).toContain('- [NS](/hub/_content/files/ns/README.md)');
    expect(text).toContain(
      '- [Status](/hub/_content/files/ns/docs/status.md): Ukentlig status (also in [en](/hub/_content/files/ns/docs/status.en.md))',
    );
    expect(text.indexOf('[NS]')).toBeLessThan(text.indexOf('[Status]'));
    expect(text).toContain('- [Før](/hub/_content/files/ns/docs/F%C3%B8r%20og%20%231.md)');
  });
});

describe('llmsFull', () => {
  it('joins every page once, in its own language, without front matter', () => {
    const text = llmsFull(site, inputs);
    expect(text).toContain('Source: NS, https://github.com/x/ns/blob/main/docs/status.md\n\n# Status\n\nRapport');
    expect(text).not.toContain('summary:');
    expect(text).not.toContain('Status report');
  });
});
