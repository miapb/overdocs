import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { create } from 'tar';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveConfig } from '../core/config.ts';
import { readGitLabSource } from './gitlab-adapter.ts';

const SHA = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
const MERGE = 'f'.repeat(40);
const API = 'https://git.example.com/api/v4/projects/team%2Fsub%2Fapp/repository';
const files: Record<string, string> = {
  'README.md': '# App',
  'docs/guide.md': '# Guide',
};

let work: string;
let tarball: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  work = mkdtempSync(join(tmpdir(), 'overdocs-gl-'));
  const top = `app-${SHA}-${SHA}`;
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
    calls.push(`${u} ${new Headers(init?.headers).get('private-token') ?? ''}`.trim());
    if (u === `${API}/commits/dev`) return Response.json({ id: SHA });
    if (u === `${API}/archive.tar.gz?sha=${SHA}`) return new Response(tarball);
    if (u.startsWith(`${API}/commits?ref_name=${SHA}&`)) {
      return Response.json([
        { id: MERGE, title: 'Merge branch', committed_date: '2026-12-03T12:00:00+01:00', parent_ids: [SHA, SHA] },
        { id: SHA, title: 'Docs', committed_date: '2026-12-03T11:00:00+01:00', parent_ids: [MERGE] },
      ]);
    }
    return new Response('Not Found', { status: 404 });
  };
}

const source = resolveConfig({ sources: [{ slug: 'a', gitlab: 'team/sub/app', gitlabUrl: 'https://git.example.com', branch: 'dev' }] })
  .sources[0]!;
const read = (cacheDir: string, calls: string[] = [], token?: string) =>
  readGitLabSource(source, 'team/sub/app', 'https://git.example.com', { cacheDir: join(work, cacheDir), token, fetch: fakeFetch(calls) });

describe('readGitLabSource', () => {
  it('reads the Markdown files from the project archive with the token', async () => {
    const calls: string[] = [];
    const loaded = await read('cache-a', calls, 'secret');
    expect(loaded.files.map((f) => f.path)).toEqual(['README.md', 'docs/guide.md']);
    expect(loaded.files[0]!.content).toBe(files['README.md']);
    expect(calls.every((c) => c.endsWith(' secret'))).toBe(true);
  });

  it('downloads the archive once per commit', async () => {
    const calls: string[] = [];
    await read('cache-b', calls);
    await read('cache-b', calls);
    expect(calls.filter((c) => c.includes('/archive.tar.gz'))).toHaveLength(1);
    expect(readdirSync(join(work, 'cache-b', 'gitlab', 'git.example.com', 'team__sub__app', 'dev'))).toEqual([`${SHA}.tar.gz`]);
  });

  it('lists commits without merges', async () => {
    const loaded = await read('cache-c');
    expect(await loaded.history!('2026-11-01T00:00:00.000Z')).toEqual([{ hash: SHA, date: '2026-12-03T10:00:00.000Z', subject: 'Docs' }]);
  });

  it('asks again when GitLab answers 406', async () => {
    const fetch = fakeFetch([]);
    let refused = false;
    const flaky = async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes('/archive.tar.gz') && !refused) {
        refused = true;
        return new Response('Not Acceptable', { status: 406 });
      }
      return fetch(url, init);
    };
    const loaded = await readGitLabSource(source, 'team/sub/app', 'https://git.example.com', { cacheDir: join(work, 'cache-e'), fetch: flaky });
    expect(refused).toBe(true);
    expect(loaded.files).toHaveLength(2);
  });

  it('explains a missing or private project', async () => {
    const missing = resolveConfig({ sources: [{ slug: 'm', gitlab: 'team/gone' }] }).sources[0]!;
    await expect(
      readGitLabSource(missing, 'team/gone', 'https://git.example.com', { cacheDir: join(work, 'cache-d'), fetch: fakeFetch([]) }),
    ).rejects.toThrow(/not found.*GITLAB_TOKEN/i);
  });
});
