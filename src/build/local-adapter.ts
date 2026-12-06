import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { glob } from 'tinyglobby';
import { type Commit, parseGitLog } from '../core/changes.ts';
import { MAX_CODE_FILE_BYTES, type ResolvedSource, TS_SOURCES } from '../core/config.ts';
import { fileMatcher } from '../core/select.ts';
import { cachedArchive, readArchive } from './archive.ts';
import type { LoadedSource } from './source.ts';

/** Absolute path of a repo file, or null if it would fall outside the repo folder. */
export function fileInRoot(root: string, path: string): string | null {
  const abs = resolve(root, path);
  const rel = relative(root, abs);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;
  return abs;
}

/** The folder's git history, paths relative to the folder; none when it is not in a git repo or git is missing. */
async function gitHistory(root: string, since: string): Promise<Commit[]> {
  const git = (args: string[]) => promisify(execFile)('git', ['-c', 'core.quotepath=false', '-C', root, ...args], { maxBuffer: 32 * 1024 * 1024 });
  try {
    const [log, shallow] = await Promise.all([
      git(['log', `--since=${since}`, '--no-merges', '-n', '500', '--format=%x1e%H%x1f%P%x1f%cI%x1f%s', '--name-only', '--relative']),
      git(['rev-parse', '--is-shallow-repository']).catch(() => ({ stdout: '' })),
    ]);
    return parseGitLog(log.stdout, shallow.stdout.trim() === 'true');
  } catch {
    return [];
  }
}

async function gitLastChanged(root: string): Promise<Record<string, string>> {
  const git = (args: string[]) => promisify(execFile)('git', ['-c', 'core.quotepath=false', '-C', root, ...args], { maxBuffer: 256 * 1024 * 1024 });
  const dates: Record<string, string> = {};
  try {
    // A shallow clone would date every file to its one commit.
    if ((await git(['rev-parse', '--is-shallow-repository'])).stdout.trim() === 'true') return dates;
    // Newest first, so the first date seen for a path is its last change.
    const { stdout } = await git(['log', '--no-merges', '--format=%x1e%cI', '--name-only', '--relative', '--', '*.md']);
    for (const entry of stdout.split('\x1e')) {
      const [date, ...paths] = entry.split('\n').map((l) => l.trim());
      if (!date) continue;
      const iso = new Date(date).toISOString();
      for (const path of paths) if (path) dates[path] ??= iso;
    }
  } catch {
    // Not a git repo, or git is missing: no dates.
  }
  return dates;
}

/** The folder as it was at a git tag or branch, read from `git archive` and cached by commit. */
export async function readLocalVersion(source: ResolvedSource, folder: string, configDir: string, ref: string, cacheDir: string) {
  const root = isAbsolute(folder) ? folder : resolve(configDir, folder);
  const git = (args: string[]) =>
    promisify(execFile)('git', ['-C', root, ...args], { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024 });
  const sha = (await git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).catch(() => undefined))?.stdout.toString().trim();
  if (!sha) throw new Error(`Source "${source.slug}": no git tag or branch ${ref} in ${folder}.`);
  const dir = join(cacheDir, 'local', source.slug, encodeURIComponent(ref));
  // Run inside the folder, git archive packs only that folder, even when it is part of a larger repo.
  const file = await cachedArchive(dir, sha, async () => new Response((await git(['archive', '--format=tar.gz', '--prefix=repo/', sha])).stdout));
  return readArchive(source, file, source.slug);
}

export async function readLocalSource(source: ResolvedSource, folder: string, configDir: string): Promise<LoadedSource> {
  const root = isAbsolute(folder) ? folder : resolve(configDir, folder);
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    // The folder as the config names it: the message can end up in the built site's warnings.
    throw new Error(`Source "${source.slug}": folder not found: ${folder}`);
  }
  const isTs = source.tsExports ? fileMatcher(TS_SOURCES, source.exclude) : () => false;
  const read = async (patterns: string[], maxBytes = Infinity) => {
    if (patterns.length === 0) return [];
    const paths = await glob(patterns, { cwd: root, ignore: source.exclude, dot: false, onlyFiles: true, caseSensitiveMatch: false });
    const files = await Promise.all(
      paths.sort().map(async (path) => {
        const abs = resolve(root, path);
        if ((await stat(abs)).size > maxBytes) return [];
        return [{ path: path.split(sep).join('/'), content: await readFile(abs, 'utf8') }];
      }),
    );
    return files.flat();
  };
  return {
    files: await read(source.include),
    codeFiles: await read(source.codeFiles, MAX_CODE_FILE_BYTES),
    existing: (list) =>
      list.filter((p) => {
        const abs = fileInRoot(root, p);
        return abs !== null && existsSync(abs);
      }),
    read: (path) => {
      const abs = fileInRoot(root, path);
      if (!abs) return Promise.reject(new Error(`Outside the repo: ${path}`));
      return readFile(abs);
    },
    readCode: async (path) => {
      const abs = isTs(path) ? fileInRoot(root, path) : null;
      if (!abs) return undefined;
      const info = await stat(abs).catch(() => undefined);
      return info?.isFile() && info.size <= MAX_CODE_FILE_BYTES ? readFile(abs, 'utf8') : undefined;
    },
    diskPath: (path) => fileInRoot(root, path),
    history: (since) => gitHistory(root, since),
    lastChanged: () => gitLastChanged(root),
  };
}
