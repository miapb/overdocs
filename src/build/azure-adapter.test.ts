import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveConfig } from '../core/config.ts';
import { readAzureSource } from './azure-adapter.ts';

const SHA = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
const API = 'https://dev.azure.com/org/Shop%20Team/_apis/git/repositories/web';
const files: Record<string, string> = {
  'README.md': '# Web',
  'docs/guide.md': '# Guide',
  'docs/logo.png': 'PNGDATA',
  'src/main.ts': 'export {}',
};

let work: string;
let zip: Uint8Array<ArrayBuffer>;

beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'overdocs-az-'));
  zip = new Uint8Array(zipSync({ 'docs/': {}, ...Object.fromEntries(Object.entries(files).map(([p, c]) => [p, strToU8(c)])) }));
});

function fakeFetch(calls: string[]) {
  return async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push(`${u} ${new Headers(init?.headers).get('authorization') ?? ''}`.trim());
    if (u.startsWith(`${API}/refs?filter=heads%2Fmain&`)) {
      return Response.json({ value: [{ name: 'refs/heads/main-old', objectId: 'f'.repeat(40) }, { name: 'refs/heads/main', objectId: SHA }] });
    }
    if (u.startsWith(`${API}/refs?filter=heads%2Fv1&`)) return Response.json({ value: [] });
    if (u.startsWith(`${API}/refs?filter=tags%2Fv1&`)) {
      return Response.json({ value: [{ name: 'refs/tags/v1', objectId: 'e'.repeat(40), peeledObjectId: SHA }] });
    }
    if (u.startsWith(`${API}/items?`) && u.includes(`versionDescriptor.version=${SHA}`) && u.includes('$format=zip')) return new Response(zip);
    if (u.startsWith(`${API}/commits?searchCriteria.itemVersion.version=${SHA}&`)) {
      return Response.json({
        value: [{ commitId: SHA, comment: 'Docs\n\nBody', committer: { date: '2026-12-03T11:00:00+01:00' } }],
      });
    }
    // A private repo read without a token is sent to the sign-in page.
    return new Response(null, { status: 302, headers: { location: 'https://login.example.com' } });
  };
}

const source = resolveConfig({ sources: [{ slug: 'w', azure: 'org/Shop Team/web' }] }).sources[0]!;
const at = source.location as Extract<typeof source.location, { kind: 'azure' }>;

describe('readAzureSource', () => {
  it('reads the Markdown files and assets from the repo zip with the token', async () => {
    const calls: string[] = [];
    const loaded = await readAzureSource(source, at, { cacheDir: join(work, 'cache-a'), token: 'secret', fetch: fakeFetch(calls) });
    expect(loaded.files.map((f) => f.path)).toEqual(['README.md', 'docs/guide.md']);
    expect(loaded.existing(['docs/logo.png', 'docs', 'src/main.ts', 'gone.md'])).toEqual(['docs/logo.png', 'docs', 'src/main.ts']);
    expect(new TextDecoder().decode(await loaded.read('docs/logo.png'))).toBe('PNGDATA');
    expect(calls.every((c) => c.endsWith(`Basic ${btoa(':secret')}`))).toBe(true);
  });

  it('downloads the zip once per commit', async () => {
    const calls: string[] = [];
    const cacheDir = join(work, 'cache-b');
    await readAzureSource(source, at, { cacheDir, fetch: fakeFetch(calls) });
    await readAzureSource(source, at, { cacheDir, fetch: fakeFetch(calls) });
    expect(calls.filter((c) => c.includes('/items?'))).toHaveLength(1);
    expect(readdirSync(join(cacheDir, 'azure', 'dev.azure.com', 'org__Shop Team__web', 'main'))).toEqual([`${SHA}.zip`]);
  });

  it('lists commits with their first line', async () => {
    const loaded = await readAzureSource(source, at, { cacheDir: join(work, 'cache-c'), fetch: fakeFetch([]) });
    expect(await loaded.history!('2026-11-01T00:00:00.000Z')).toEqual([{ hash: SHA, date: '2026-12-03T10:00:00.000Z', subject: 'Docs' }]);
  });

  it('reads a release from an annotated tag', async () => {
    const loaded = await readAzureSource({ ...source, branch: 'v1' }, at, { cacheDir: join(work, 'cache-e'), fetch: fakeFetch([]) });
    expect(loaded.files).toHaveLength(2);
  });

  it('explains a missing or private repo', async () => {
    const other = resolveConfig({ sources: [{ slug: 'p', azure: 'org/team/private' }] }).sources[0]!;
    await expect(
      readAzureSource(other, other.location as typeof at, { cacheDir: join(work, 'cache-d'), fetch: fakeFetch([]) }),
    ).rejects.toThrow(/not found.*AZURE_DEVOPS_TOKEN/i);
  });
});
