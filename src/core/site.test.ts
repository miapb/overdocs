import { describe, expect, it } from 'vitest';
import { resolveConfig } from './config.ts';
import { buildSite, linkTargets } from './site.ts';
import type { SourceFile } from './types.ts';

const config = resolveConfig({
  defaultLanguage: 'en',
  sources: [
    { slug: 'api', label: 'API', local: '../api' },
    { slug: 'ns', label: 'Network statement', local: '../ns', language: 'nb' },
  ],
});

const apiFiles: SourceFile[] = [
  { path: 'README.md', content: '# API service\n\nSee [setup](docs/setup.md) and ![x](docs/img/arch.png).' },
  { path: 'docs/setup.md', content: '# Setup\n\n[Back](../README.md) [nowhere](missing.md)' },
  { path: 'docs/zeta.md', content: '# Zeta' },
  { path: 'docs/alpha.md', content: '---\norder: 1\n---\n# Omega first' },
  { path: 'docs/guides/README.md', content: '# Guides' },
  { path: 'docs/guides/deploy.md', content: 'No heading here' },
];

const nsFiles: SourceFile[] = [
  { path: 'README.md', content: '# Nettverksutredning' },
  { path: 'status.md', content: '# Rapport' },
  { path: 'status.en.md', content: '# Status report' },
  { path: 'status.nn.md', content: '# Rapport (nynorsk)' },
];

describe('linkTargets', () => {
  it('lists repo paths that pages link to', () => {
    expect(linkTargets(apiFiles)).toEqual(['README.md', 'docs/img/arch.png', 'docs/missing.md', 'docs/setup.md']);
  });

  it('includes files linked by full URL into the same repo', () => {
    const files = [{ path: 'README.md', content: '![x](https://github.com/org/api/blob/main/docs/a.png) [y](https://example.com/b.png)' }];
    expect(linkTargets(files, 'https://github.com/org/api')).toEqual(['docs/a.png']);
  });
});

describe('buildSite', () => {
  const { site, warnings } = buildSite(
    config,
    [
      { source: config.sources[0]!, files: apiFiles, existing: ['docs/img/arch.png', 'src/app.ts'] },
      { source: config.sources[1]!, files: nsFiles, existing: [] },
    ],
  );

  it('makes one page per file, with the root README as the repo home', () => {
    const api = site.sources[0]!;
    expect(api.home).toBe('/api');
    expect(site.pages['/api']!.variants.en!.title).toBe('API service');
    expect(site.pages['/api/docs/guides']!.variants.en!.title).toBe('Guides');
  });

  it('uses the file name when a page has no heading', () => {
    expect(site.pages['/api/docs/guides/deploy']!.variants.en!.title).toBe('deploy');
  });

  it('groups language variants into one page', () => {
    const page = site.pages['/ns/status']!;
    expect(Object.keys(page.variants).sort()).toEqual(['en', 'nb', 'nn']);
    expect(page.variants.nb!.file).toBe('status.md');
    expect(page.variants.en!.title).toBe('Status report');
  });

  it('lists languages found, default first', () => {
    expect(site.languages).toEqual(['en', 'nb', 'nn']);
  });

  it('builds a nested sidebar per repo with ordered pages before folders', () => {
    const api = site.sources[0]!;
    // A lone top-level folder is lifted so the sidebar starts at its contents.
    const titles = api.nav.map((n) => n.titles.en ?? n.titles['*']);
    expect(titles).toEqual(['Omega first', 'Setup', 'Zeta', 'Guides']);
    const guides = api.nav[3]!;
    expect(guides.route).toBe('/api/docs/guides');
    expect(guides.children.map((n) => n.titles.en)).toEqual(['deploy']);
  });

  it('keeps folders without a README as plain groups', () => {
    const { site: s } = buildSite(config, [
      {
        source: config.sources[0]!,
        files: [
          { path: 'README.md', content: '# R' },
          { path: 'adr/one.md', content: '# One' },
          { path: 'guide.md', content: '# Guide' },
        ],
        existing: [],
      },
    ]);
    const adr = s.sources[0]!.nav.find((n) => n.titles['*'] === 'adr')!;
    expect(adr.route).toBeUndefined();
    expect(adr.children[0]!.route).toBe('/api/adr/one');
  });

  it('gives a page and a same-named folder one sidebar entry', () => {
    const { site: s } = buildSite(config, [
      {
        source: config.sources[0]!,
        files: [
          { path: 'guide.md', content: '# Guide' },
          { path: 'guide/step.md', content: '# Step' },
          { path: 'other.md', content: '# Other' },
        ],
        existing: [],
      },
    ]);
    const guide = s.sources[0]!.nav.filter((n) => n.route === '/api/guide');
    expect(guide).toHaveLength(1);
    expect(guide[0]!.children[0]!.route).toBe('/api/guide/step');
  });

  it('keeps an icon that is among the assets and warns about one that is not', () => {
    const withIcon = (icon: string) => resolveConfig({ sources: [{ slug: 'api', local: '.', icon }] }).sources[0]!;
    const found = buildSite(config, [{ source: withIcon('docs/logo.svg'), files: [], existing: ['docs/logo.svg'] }]);
    expect(found.site.sources[0]!.icon).toBe('docs/logo.svg');
    const missing = buildSite(config, [{ source: withIcon('docs/logo.svg'), files: [], existing: [] }]);
    expect(missing.site.sources[0]!.icon).toBeUndefined();
    expect(missing.warnings[0]!.message).toMatch(/^Icon not found/);
  });

  it('says when a linked file exists but has nowhere to point', () => {
    const { warnings: w } = buildSite(config, [
      {
        source: config.sources[0]!,
        files: [{ path: 'README.md', content: '[code](src/app.ts)' }],
        existing: ['src/app.ts'],
      },
    ]);
    expect(w[0]!.message).toBe('Not in the hub, and no repoUrl to link to: src/app.ts');
  });

  it('warns about broken links and route clashes', () => {
    expect(warnings).toContainEqual({ source: 'api', file: 'docs/setup.md', message: 'Broken link: missing.md', brokenLink: 'missing.md' });
    const clash = buildSite(config, [
      {
        source: config.sources[0]!,
        files: [
          { path: 'docs/README.md', content: '# A' },
          { path: 'docs/index.md', content: '# B' },
        ],
        existing: [],
      },
    ]);
    expect(clash.site.pages['/api/docs']!.variants.en!.file).toBe('docs/README.md');
    expect(clash.warnings[0]!.message).toMatch(/same page as docs\/README\.md/);
  });

  it('splits linked files into copied assets and repo links', () => {
    expect(site.sources[0]!.assets).toEqual(['docs/img/arch.png']);
    expect(site.sources[0]!.repoFiles).toEqual(['src/app.ts']);
  });

  it('records the file to route map used for link fixing', () => {
    expect(site.sources[1]!.files['status.en.md']).toBe('/ns/status');
  });
});
