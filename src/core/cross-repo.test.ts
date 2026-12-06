import { describe, expect, it } from 'vitest';
import { crossRepoLinks } from './cross-repo.ts';
import type { PackageFact, RepoFacts } from './facts.ts';

const pkg = (ecosystem: PackageFact['ecosystem'], name: string, file: string, dependencies: string[] = []): PackageFact => ({
  ecosystem,
  name,
  file,
  scripts: [],
  dependencies,
});
const repo = (...packages: PackageFact[]): RepoFacts => ({ packages, apis: [], services: [], workflows: [], flows: [], pipelines: [] });

describe('crossRepoLinks', () => {
  it('links a repo to the repo that publishes a package it depends on', () => {
    const links = crossRepoLinks({
      ui: repo(pkg('npm', '@shop/ui', 'packages/ui/package.json'), pkg('npm', 'storybook', 'apps/sb/package.json', ['@shop/ui'])),
      web: repo(pkg('npm', 'web', 'package.json', ['@shop/ui', 'react'])),
      etl: repo(pkg('python', 'shop_client', 'pyproject.toml')),
      jobs: repo(pkg('python', 'jobs', 'pyproject.toml', ['Shop-Client'])),
    });
    expect(links).toEqual([
      { from: 'web', to: 'ui', name: '@shop/ui', file: 'package.json' },
      { from: 'jobs', to: 'etl', name: 'Shop-Client', file: 'pyproject.toml' },
    ]);
  });

  it('skips private packages and names that more than one repo uses', () => {
    const app = pkg('npm', 'web', 'package.json', ['@shop/ui']);
    const links = crossRepoLinks({
      a: repo(app, { ...pkg('npm', '@shop/ui', 'ui/package.json'), private: true }),
      b: repo(pkg('npm', 'web', 'package.json')),
      c: repo(pkg('npm', 'tool', 'package.json', ['web', '@shop/ui'])),
    });
    expect(links).toEqual([]);
  });

  it('does not match names across ecosystems', () => {
    expect(crossRepoLinks({ a: repo(pkg('npm', 'client', 'package.json')), b: repo(pkg('python', 'b', 'pyproject.toml', ['client'])) })).toEqual(
      [],
    );
  });
});
