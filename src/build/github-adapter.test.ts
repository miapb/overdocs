import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { create } from 'tar';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveConfig } from '../core/config.ts';
import { readGitHubSource } from './github-adapter.ts';

const SHA = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
const files: Record<string, string> = {
  'README.md': '# Repo\n\n![logo](docs/logo.png)',
  'docs/guide.md': '# Guide',
  'docs/logo.png': 'PNGDATA',
  'src/main.ts': 'export {}',
  'packages/ui/package.json': '{"name":"ui"}',
  'packages/ui/src/index.ts': 'export const a = 1;',
  'packages/uikit/index.ts': 'export {}',
  'node_modules/x/README.md': '# no',
  // Longer than the 100-character tar name field, so the archive needs a prefix or pax header.
  [`docs/${'very-long-folder-name/'.repeat(5)}deep.md`]: '# Deep',
};

let work: string;
let tarball: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  work = mkdtempSync(join(tmpdir(), 'overdocs-gh-'));
  const top = `org-repo-${SHA.slice(0, 7)}`;
  for (const [path, content] of Object.entries(files)) {
    const abs = join(work, 'src', top, path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  const file = join(work, 'repo.tar.gz');
  await create({ gzip: true, cwd: join(work, 'src'), file, portable: true }, [top]);
  tarball = new Uint8Array(readFileSync(file));
});

function fakeFetch(calls: string[]) {
  return async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push(`${u} ${new Headers(init?.headers).get('authorization') ?? ''}`.trim());
    if (u.includes('/missing/')) return new Response('Not Found', { status: 404 });
    if (u.endsWith('/commits/main')) return new Response(SHA);
    if (u.endsWith(`/tarball/${SHA}`)) return new Response(tarball);
    if (u.includes(`/commits?sha=${SHA}&`)) {
      return Response.json([{ sha: SHA, commit: { message: 'Docs\n\nBody', committer: { date: '2026-12-03T11:00:00+01:00' } } }]);
    }
    return new Response('unexpected', { status: 500 });
  };
}

const source = resolveConfig({ sources: [{ slug: 'r', github: 'org/repo' }] }).sources[0]!;

describe('readGitHubSource', () => {
  it('reads the picked Markdown files from the repo archive', async () => {
    const calls: string[] = [];
    const loaded = await readGitHubSource(source, 'org/repo', {
      cacheDir: join(work, 'cache-a'),
      token: 'secret',
      fetch: fakeFetch(calls),
    });
    expect(loaded.files.map((f) => f.path)).toEqual([
      'README.md',
      'docs/guide.md',
      `docs/${'very-long-folder-name/'.repeat(5)}deep.md`,
    ]);
    expect(loaded.files[0]!.content).toBe(files['README.md']);
    expect(calls.every((c) => c.endsWith('Bearer secret'))).toBe(true);
  });

  it('knows which linked paths exist and reads assets', async () => {
    const loaded = await readGitHubSource(source, 'org/repo', { cacheDir: join(work, 'cache-b'), fetch: fakeFetch([]) });
    expect(loaded.existing(['docs/logo.png', 'src/main.ts', 'src', 'docs/gone.png'])).toEqual([
      'docs/logo.png',
      'src/main.ts',
      'src',
    ]);
    expect(new TextDecoder().decode(await loaded.read('docs/logo.png'))).toBe('PNGDATA');
  });

  it('keeps TypeScript only under a package.json', async () => {
    const withExports = resolveConfig({ facts: ['packages', 'ts-exports'], sources: [{ slug: 'r', github: 'org/repo' }] }).sources[0]!;
    const loaded = await readGitHubSource(withExports, 'org/repo', { cacheDir: join(work, 'cache-f'), fetch: fakeFetch([]) });
    expect(await loaded.readCode('packages/ui/src/index.ts')).toBe(files['packages/ui/src/index.ts']);
    expect(await loaded.readCode('packages/uikit/index.ts')).toBeUndefined();
    expect(await loaded.readCode('src/main.ts')).toBeUndefined();
  });

  it('downloads the archive once per commit', async () => {
    const calls: string[] = [];
    const cacheDir = join(work, 'cache-c');
    await readGitHubSource(source, 'org/repo', { cacheDir, fetch: fakeFetch(calls) });
    await readGitHubSource(source, 'org/repo', { cacheDir, fetch: fakeFetch(calls) });
    expect(calls.filter((c) => c.includes('/tarball/'))).toHaveLength(1);
    expect(readdirSync(join(cacheDir, 'org__repo', 'main'))).toEqual([`${SHA}.tar.gz`]);
  });

  it('lists commits at the read commit once per head', async () => {
    const calls: string[] = [];
    const cacheDir = join(work, 'cache-e');
    for (const since of ['2026-11-01T00:00:00.000Z', '2026-11-02T00:00:00.000Z']) {
      const loaded = await readGitHubSource(source, 'org/repo', { cacheDir, fetch: fakeFetch(calls) });
      expect(await loaded.history!(since)).toEqual([{ hash: SHA, date: '2026-12-03T10:00:00.000Z', subject: 'Docs' }]);
    }
    expect(calls.filter((c) => c.includes('/commits?'))).toHaveLength(1);
  });

  it('explains a missing or private repo', async () => {
    const missing = resolveConfig({ sources: [{ slug: 'm', github: 'org/missing' }] }).sources[0]!;
    await expect(
      readGitHubSource(missing, 'org/missing', { cacheDir: join(work, 'cache-d'), fetch: fakeFetch([]) }),
    ).rejects.toThrow(/not found.*GITHUB_TOKEN/i);
  });
});
