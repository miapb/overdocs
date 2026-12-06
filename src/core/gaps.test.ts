import { describe, expect, it } from 'vitest';
import { resolveConfig } from './config.ts';
import type { RepoFacts } from './facts.ts';
import { gapsFrom } from './gaps.ts';
import { searchDocs } from './search.ts';
import { buildSite } from './site.ts';

const facts = (over: Partial<RepoFacts>): RepoFacts => ({ packages: [], apis: [], services: [], workflows: [], flows: [], pipelines: [], ...over });
const pipeline = (name: string) => ({ name, file: `dags/${name}.py`, consumes: [], produces: [] });
const pkg = (name: string, isPrivate = false) => ({ ecosystem: 'npm' as const, name, file: `packages/${name}/package.json`, scripts: [], dependencies: [], private: isPrivate });

describe('gapsFrom', () => {
  const config = resolveConfig({ sources: [{ slug: 'etl', label: 'ETL', local: '.' }, { slug: 'ui', label: 'UI', local: '.' }] });
  const inputs = [
    {
      source: config.sources[0]!,
      files: [{ path: 'README.md', content: '# ETL\n\n`load_orders` runs nightly. See [old](gone.md) and [again](gone.md).' }],
      existing: [],
    },
    { source: config.sources[1]!, files: [{ path: 'README.md', content: '# UI\n\nThe tokens package.' }], existing: [] },
  ];
  const { site, warnings } = buildSite(config, inputs);
  const gaps = gapsFrom(
    site,
    {
      etl: facts({ pipelines: [pipeline('load_orders'), pipeline('load_orders_v2'), pipeline('export')] }),
      ui: facts({ packages: [pkg('@org/tokens'), pkg('@org/react'), pkg('@org/storybook', true)], services: [{ name: 'web', file: 'compose.yml', ports: [], dependsOn: [] }] }),
    },
    searchDocs(site, inputs),
    warnings,
  );

  it('lists what no page of the repo names, matching whole names only', () => {
    expect(gaps.find((g) => g.source === 'etl')!.undocumented.map((u) => u.name)).toEqual(['load_orders_v2', 'export']);
  });

  it('counts a scoped package named without its scope', () => {
    expect(gaps.find((g) => g.source === 'ui')!.undocumented.map((u) => `${u.kind} ${u.name}`)).toEqual(['service web', 'package @org/react']);
  });

  it('lists links that lead nowhere', () => {
    expect(gaps.find((g) => g.source === 'etl')!.deadLinks).toEqual([{ route: '/etl', url: 'gone.md', count: 2 }]);
  });

  it('lists old pages, and pages without owners only where the repo names owners', () => {
    const docs = [
      { path: 'README.md', content: '---\nowner: Team A\n---\n# Docs' },
      { path: 'docs/a.md', content: '# A' },
      { path: 'docs/b.md', content: '# B' },
    ];
    const one = resolveConfig({ staleAfterDays: 30, sources: [{ slug: 'd', local: '.' }, { slug: 'e', local: '.' }] });
    const input = [
      { source: one.sources[0]!, files: docs, existing: [] },
      { source: one.sources[1]!, files: [{ path: 'README.md', content: '# E' }], existing: [] },
    ];
    const built = buildSite(one, input).site;
    const lastChanged = { '/d': '2026-12-01T00:00:00.000Z', '/d/docs/a': '2026-01-01T00:00:00.000Z', '/d/docs/b': '2025-01-01T00:00:00.000Z', '/e': '2020-01-01T00:00:00.000Z' };
    const result = gapsFrom(built, {}, searchDocs(built, input), [], lastChanged, Date.parse('2026-12-06'));
    expect(result.find((g) => g.source === 'd')).toMatchObject({
      stale: [{ route: '/d/docs/b' }, { route: '/d/docs/a' }],
      unowned: ['/d/docs/a', '/d/docs/b'],
    });
    expect(result.find((g) => g.source === 'e')!.unowned).toEqual([]);
  });
});
