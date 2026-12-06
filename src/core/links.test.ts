import { describe, expect, it } from 'vitest';
import { editUrl, repoLink, resolveLink } from './links.ts';
import type { SiteSource } from './types.ts';

const source: SiteSource = {
  slug: 'ns',
  label: 'Network statement',
  language: 'nb',
  repoUrl: 'https://github.com/org/ns',
  branch: 'main',
  home: '/ns',
  files: {
    'README.md': '/ns',
    'requirements/ns-requirements.md': '/ns/requirements/ns-requirements',
    'requirements/ns-requirements.en.md': '/ns/requirements/ns-requirements',
    'analysis/gaps/README.md': '/ns/analysis/gaps',
    'analysis/gaps/track.md': '/ns/analysis/gaps/track',
    'docs/My Page.md': '/ns/docs/My Page',
  },
  assets: ['analysis/gaps/img/map.png'],
  repoFiles: ['src/main.ts', 'CONTRIBUTING.md'],
  nav: [],
};

const from = 'analysis/gaps/track.md';

describe('resolveLink', () => {
  it('rewrites a relative Markdown link and keeps the anchor', () => {
    expect(resolveLink(source, from, '../../requirements/ns-requirements.md#231-track-typologies')).toEqual({
      kind: 'page',
      href: '/ns/requirements/ns-requirements#231-track-typologies',
      file: 'requirements/ns-requirements.md',
    });
  });

  it('maps a language variant file to its page and names the file', () => {
    expect(resolveLink(source, from, '../../requirements/ns-requirements.en.md')).toEqual({
      kind: 'page',
      href: '/ns/requirements/ns-requirements',
      file: 'requirements/ns-requirements.en.md',
    });
  });

  it('resolves folders to their README', () => {
    expect(resolveLink(source, 'README.md', 'analysis/gaps/').href).toBe('/ns/analysis/gaps');
    expect(resolveLink(source, 'README.md', './analysis/gaps').href).toBe('/ns/analysis/gaps');
  });

  it('resolves links without the .md extension', () => {
    expect(resolveLink(source, from, 'track').href).toBe('/ns/analysis/gaps/track');
  });

  it('treats a leading slash as the repo root', () => {
    expect(resolveLink(source, from, '/README.md').href).toBe('/ns');
  });

  it('decodes encoded file names', () => {
    expect(resolveLink(source, 'README.md', 'docs/My%20Page.md').href).toBe('/ns/docs/My Page');
  });

  it('leaves same-page anchors alone', () => {
    expect(resolveLink(source, from, '#intro')).toEqual({ kind: 'anchor', href: '#intro' });
  });

  it('leaves external links alone', () => {
    expect(resolveLink(source, from, 'https://example.com/x.md')).toEqual({
      kind: 'external',
      href: 'https://example.com/x.md',
    });
    expect(resolveLink(source, from, 'mailto:a@b.c').kind).toBe('external');
  });

  it('maps GitHub links into the same repo to hub pages', () => {
    expect(resolveLink(source, from, 'https://github.com/org/ns/blob/main/analysis/gaps/track.md#x').href).toBe(
      '/ns/analysis/gaps/track#x',
    );
  });

  it('points copied images to the content folder', () => {
    expect(resolveLink(source, from, 'img/map.png')).toEqual({
      kind: 'asset',
      href: '/_content/files/ns/analysis/gaps/img/map.png',
    });
  });

  it('points other repo files to the repo on the web', () => {
    expect(resolveLink(source, from, '../../src/main.ts')).toEqual({
      kind: 'repo',
      href: 'https://github.com/org/ns/blob/main/src/main.ts',
    });
  });

  it('points Markdown files left out of the hub to the repo', () => {
    expect(resolveLink(source, 'README.md', 'CONTRIBUTING.md').href).toBe(
      'https://github.com/org/ns/blob/main/CONTRIBUTING.md',
    );
  });

  it('sends root links that are not in the repo to the website when siteUrl is set', () => {
    const withSite = { ...source, siteUrl: 'https://data.example.com' };
    expect(resolveLink(withSite, from, '/datasets?x=1#top')).toEqual({
      kind: 'external',
      href: 'https://data.example.com/datasets?x=1#top',
    });
    expect(resolveLink(withSite, from, '/README.md').href).toBe('/ns');
    expect(resolveLink(withSite, from, '/old.md').kind).toBe('missing');
    expect(resolveLink(source, from, '/datasets').kind).toBe('missing');
  });

  it('opens linked SVG files on the repo site rather than from the hub', () => {
    const withSvg = { ...source, assets: [...source.assets, 'analysis/gaps/img/plan.svg'] };
    expect(resolveLink(withSvg, from, 'img/plan.svg').href).toBe(
      'https://github.com/org/ns/blob/main/analysis/gaps/img/plan.svg',
    );
    expect(resolveLink(withSvg, from, 'img/plan.svg', { image: true }).href).toBe(
      '/_content/files/ns/analysis/gaps/img/plan.svg',
    );
  });

  it('reports links that cannot be resolved', () => {
    const noRepo = { ...source, repoUrl: undefined };
    expect(resolveLink(noRepo, from, '../../src/main.ts')).toEqual({ kind: 'missing', href: '../../src/main.ts' });
    expect(resolveLink(source, from, '../../../outside.md').kind).toBe('missing');
    expect(resolveLink(source, from, 'gone.md').kind).toBe('missing');
    expect(resolveLink(source, from, '../../src/deleted.ts').kind).toBe('missing');
  });
});

describe('editUrl', () => {
  it('points to the edit page of the file on GitHub', () => {
    expect(editUrl(source, 'docs/My Page.md')).toBe('https://github.com/org/ns/edit/main/docs/My%20Page.md');
  });
  it('is undefined without repoUrl', () => {
    expect(editUrl({ ...source, repoUrl: undefined }, 'README.md')).toBeUndefined();
  });
});

describe('GitLab links', () => {
  const gitlab: SiteSource = { ...source, repoUrl: 'https://gitlab.com/group/ns', repoHost: 'gitlab' };
  it('puts -/ before blob, edit and commit', () => {
    expect(editUrl(gitlab, 'README.md')).toBe('https://gitlab.com/group/ns/-/edit/main/README.md');
    expect(repoLink(gitlab, 'blob', 'src/main.ts#L3')).toBe('https://gitlab.com/group/ns/-/blob/main/src/main.ts#L3');
    expect(repoLink(gitlab, 'commit', 'abc')).toBe('https://gitlab.com/group/ns/-/commit/abc');
    expect(resolveLink(gitlab, from, '../../src/main.ts')).toEqual({ kind: 'repo', href: 'https://gitlab.com/group/ns/-/blob/main/src/main.ts' });
  });
  it('reads a full GitLab link to a page in the same repo', () => {
    expect(resolveLink(gitlab, from, 'https://gitlab.com/group/ns/-/blob/main/analysis/gaps/README.md').href).toBe('/ns/analysis/gaps');
  });
});

describe('Azure DevOps links', () => {
  const azure: SiteSource = { ...source, repoUrl: 'https://dev.azure.com/org/team/_git/ns', repoHost: 'azure' };
  const file = 'https://dev.azure.com/org/team/_git/ns?path=/src/main.ts&version=GBmain';
  it('names the file and branch in the query', () => {
    expect(repoLink(azure, 'blob', 'src/main.ts')).toBe(`${file}&_a=contents`);
    expect(editUrl(azure, 'src/main.ts')).toBe(`${file}&_a=contents`);
    expect(repoLink(azure, 'blob', 'src/main.ts#L3')).toBe(`${file}&line=3&lineEnd=3&lineStartColumn=1&lineEndColumn=1&lineStyle=plain&_a=contents`);
    expect(repoLink(azure, 'commit', 'abc')).toBe('https://dev.azure.com/org/team/_git/ns/commit/abc');
  });
  it('reads a full Azure DevOps link to a page in the same repo', () => {
    expect(resolveLink(azure, from, 'https://dev.azure.com/org/team/_git/ns?path=/analysis/gaps/README.md&version=GBmain').href).toBe('/ns/analysis/gaps');
  });
});
