import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveConfig } from '../core/config.ts';
import { readLocalVersion } from './local-adapter.ts';

let work: string;
let repo: string;

const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args]);

beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'overdocs-local-'));
  repo = join(work, 'repo');
  mkdirSync(join(repo, 'docs'), { recursive: true });
  git('init', '-q');
  writeFileSync(join(repo, 'README.md'), '# One');
  writeFileSync(join(repo, 'docs', 'old.md'), '# Old');
  git('add', '-A');
  git('commit', '-qm', 'one');
  git('tag', '-a', 'v1.0.0', '-m', 'first release');
  writeFileSync(join(repo, 'README.md'), '# Two');
  rmSync(join(repo, 'docs', 'old.md'));
  git('add', '-A');
  git('commit', '-qm', 'two');
});

const source = () => resolveConfig({ sources: [{ slug: 'r', local: repo }] }).sources[0]!;

describe('readLocalVersion', () => {
  it('reads the folder as it was at an annotated tag, from a cached archive', async () => {
    const cacheDir = join(work, 'cache');
    const loaded = await readLocalVersion(source(), repo, work, 'v1.0.0', cacheDir);
    expect(loaded.files).toEqual([
      { path: 'README.md', content: '# One' },
      { path: 'docs/old.md', content: '# Old' },
    ]);
    expect(readdirSync(join(cacheDir, 'local', 'r', 'v1.0.0'))).toHaveLength(1);
  });

  it('names a tag that does not exist', async () => {
    await expect(readLocalVersion(source(), repo, work, 'v9', join(work, 'cache'))).rejects.toThrow(/no git tag or branch v9/);
  });
});
