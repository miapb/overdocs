import { describe, expect, it } from 'vitest';
import { resolveConfig, versionSlug } from './config.ts';

describe('resolveConfig', () => {
  it('fills defaults for a local source', () => {
    const c = resolveConfig({ sources: [{ slug: 'a', local: '../a' }] });
    expect(c.sources[0]).toMatchObject({ slug: 'a', label: 'a', language: 'en', branch: 'main' });
    expect(c.sources[0]!.location).toEqual({ kind: 'local', path: '../a' });
  });

  it('reads Airflow DAGs and TypeScript exports only when asked', () => {
    const [plain] = resolveConfig({ sources: [{ slug: 'a', local: '.' }] }).sources;
    expect(plain!.codeFiles).toContain('**/package.json');
    expect(plain!.codeFiles).not.toContain('**/*_dag.py');
    expect(plain!.tsExports).toBe(false);
    const [all] = resolveConfig({ facts: ['packages', 'airflow', 'ts-exports'], sources: [{ slug: 'a', local: '.' }] }).sources;
    expect(all!.codeFiles).toContain('**/*_dag.py');
    expect(all!.codeFiles).not.toContain('.github/workflows/*.{yml,yaml}');
    expect(all!.tsExports).toBe(true);
    expect(() => resolveConfig({ facts: ['dags' as never], sources: [] })).toThrow(/Unknown facts reader "dags"/);
  });

  it('derives repoUrl from a GitHub source', () => {
    const c = resolveConfig({ sources: [{ slug: 'b', github: 'org/repo', branch: 'dev' }] });
    expect(c.sources[0]!.location).toEqual({ kind: 'github', repo: 'org/repo' });
    expect(c.sources[0]!.repoUrl).toBe('https://github.com/org/repo');
    expect(c.sources[0]!.branch).toBe('dev');
  });

  it('needs exactly one of local, github, gitlab and azure', () => {
    expect(() => resolveConfig({ sources: [{ slug: 'c' }] })).toThrow(/local, github, gitlab or azure/);
    expect(() => resolveConfig({ sources: [{ slug: 'c', local: '.', github: 'o/r' }] })).toThrow(/local, github, gitlab or azure/);
    expect(() => resolveConfig({ sources: [{ slug: 'c', github: 'o/r', gitlab: 'g/r' }] })).toThrow(/local, github, gitlab or azure/);
    expect(() => resolveConfig({ sources: [{ slug: 'c', github: 'not-a-repo' }] })).toThrow(/owner\/name/);
    expect(() => resolveConfig({ sources: [{ slug: 'c', gitlab: 'not-a-project' }] })).toThrow(/group\/name/);
    expect(() => resolveConfig({ sources: [{ slug: 'c', azure: 'org/repo' }] })).toThrow(/organization\/project\/repo/);
  });

  it('keeps release versions and gives each its own address', () => {
    const [s] = resolveConfig({ sources: [{ slug: 'a', local: '.', versions: ['v2.0.0', 'release/1.4'] }] }).sources;
    expect(s!.versions).toEqual(['v2.0.0', 'release/1.4']);
    expect(versionSlug('a', 'release/1.4')).toBe('a@release-1.4');
    expect(resolveConfig({ sources: [{ slug: 'b', local: '.' }] }).sources[0]!.versions).toEqual([]);
    expect(() => resolveConfig({ sources: [{ slug: 'c', local: '.', versions: ['v1 beta'] }] })).toThrow(/not a git tag/);
    expect(() => resolveConfig({ sources: [{ slug: 'c', local: '.', versions: ['../x'] }] })).toThrow(/not a git tag/);
    expect(() => resolveConfig({ sources: [{ slug: 'c', local: '.', versions: ['-x'] }] })).toThrow(/not a git tag/);
    expect(() => resolveConfig({ sources: [{ slug: 'c', local: '.', versions: ['r/1', 'r-1'] }] })).toThrow(/both make the address c@r-1/);
  });

  it('reads an Azure DevOps repo, with spaces in the project name', () => {
    const [cloud, server] = resolveConfig({
      sources: [
        { slug: 'a', azure: 'org/Shop Team/web' },
        { slug: 'b', azure: 'Default/team/app', azureUrl: 'https://devops.example.com/tfs/' },
      ],
    }).sources;
    expect(cloud!.location).toEqual({ kind: 'azure', organization: 'org', project: 'Shop Team', repo: 'web', host: 'https://dev.azure.com' });
    expect(cloud).toMatchObject({ repoUrl: 'https://dev.azure.com/org/Shop%20Team/_git/web', repoHost: 'azure' });
    expect(server).toMatchObject({ repoUrl: 'https://devops.example.com/tfs/Default/team/_git/app', repoHost: 'azure' });
  });

  it('reads a GitLab project from gitlab.com or a self-hosted GitLab', () => {
    const [cloud, own] = resolveConfig({
      sources: [
        { slug: 'a', gitlab: 'group/sub/name' },
        { slug: 'b', gitlab: 'team/app', gitlabUrl: 'https://git.example.com/' },
      ],
    }).sources;
    expect(cloud!.location).toEqual({ kind: 'gitlab', project: 'group/sub/name', host: 'https://gitlab.com' });
    expect(cloud).toMatchObject({ repoUrl: 'https://gitlab.com/group/sub/name', repoHost: 'gitlab' });
    expect(own).toMatchObject({ repoUrl: 'https://git.example.com/team/app', repoHost: 'gitlab' });
    expect(() => resolveConfig({ sources: [{ slug: 'c', gitlab: 'g/r', gitlabUrl: 'git.example.com' }] })).toThrow(/http/);
  });

  it('tells GitLab links from GitHub links for a local folder', () => {
    const host = (s: object) => resolveConfig({ sources: [{ slug: 'a', local: '.', ...s }] }).sources[0]!.repoHost;
    expect(host({ repoUrl: 'https://github.com/o/r' })).toBe('github');
    expect(host({ repoUrl: 'https://gitlab.example.com/g/r' })).toBe('gitlab');
    expect(host({ repoUrl: 'https://git.example.com/g/r', repoHost: 'gitlab' })).toBe('gitlab');
    expect(host({ repoUrl: 'https://dev.azure.com/org/team/_git/app' })).toBe('azure');
  });

  it('trims a trailing slash from siteUrl', () => {
    const c = resolveConfig({ sources: [{ slug: 'd', local: '.', siteUrl: 'https://example.com/' }] });
    expect(c.sources[0]!.siteUrl).toBe('https://example.com');
  });

  it('takes an icon inside the repo or at an https URL', () => {
    const icon = (value: string) => resolveConfig({ sources: [{ slug: 'd', local: '.', icon: value }] }).sources[0]!.icon;
    expect(icon('./docs/logo.svg')).toBe('docs/logo.svg');
    expect(icon('https://example.com/logo.png')).toBe('https://example.com/logo.png');
    for (const bad of ['../logo.svg', '/etc/logo.svg', 'http://example.com/logo.png', 'javascript:alert(1)']) {
      expect(() => icon(bad)).toThrow(/icon must be/);
    }
  });

  it('resolves projects and checks their sources', () => {
    const sources = [{ slug: 'a', local: '.' }, { slug: 'b', local: '.' }];
    const c = resolveConfig({ sources, projects: [{ slug: 'shop', sources: ['a', 'b', 'a'], description: '  ' }] });
    expect(c.projects).toEqual([{ slug: 'shop', label: 'shop', description: undefined, sources: ['a', 'b'] }]);
    expect(resolveConfig({ sources }).projects).toEqual([]);
    expect(() => resolveConfig({ sources, projects: [{ slug: 'x', sources: ['a', 'zz'] }] })).toThrow(/unknown sources: zz/);
    expect(() => resolveConfig({ sources, projects: [{ slug: 'x', sources: [] }, { slug: 'x', sources: [] }] })).toThrow(/twice/);
  });
});
