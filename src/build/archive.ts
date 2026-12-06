import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { entries } from 'tar';
import { MAX_CODE_FILE_BYTES, type ResolvedSource, TS_SOURCES } from '../core/config.ts';
import { fileMatcher } from '../core/select.ts';
import type { LoadedSource } from './source.ts';

const ASSET_EXT = /\.(png|jpe?g|gif|svg|webp|avif|bmp|ico|pdf)$/i;
const MAX_ASSET_BYTES = 20 * 1024 * 1024;

export type ArchiveFormat = 'tar.gz' | 'zip';

/** The archive of one commit in `dir`, downloaded unless it is there already; older ones in `dir` are removed. */
export async function cachedArchive(
  dir: string,
  sha: string,
  download: () => Promise<Response>,
  format: ArchiveFormat = 'tar.gz',
): Promise<string> {
  const name = `${sha}.${format}`;
  const file = join(dir, name);
  if (existsSync(file)) return file;
  const res = await download();
  await mkdir(dir, { recursive: true });
  // Written under another name first, so an interrupted download is never mistaken for a cached one.
  const partial = `${file}.${process.pid}.part`;
  await writeFile(partial, new Uint8Array(await res.arrayBuffer()));
  await rename(partial, file);
  for (const old of await readdir(dir)) {
    if (old.endsWith(`.${format}`) && old !== name) await rm(join(dir, old), { force: true });
  }
  return file;
}

/**
 * The source's files from a repo archive. A tar.gz has its entries under one top folder, as GitHub and GitLab make
 * them; a zip has them at the root, as Azure DevOps makes it.
 */
export async function readArchive(
  source: ResolvedSource,
  archive: string,
  repo: string,
  format: ArchiveFormat = 'tar.gz',
): Promise<Omit<LoadedSource, 'history'>> {
  const picker = fileMatcher(source.include, source.exclude);
  const known = new Set<string>();
  const isCode = fileMatcher(source.codeFiles, source.exclude);
  const isTs = source.tsExports ? fileMatcher(TS_SOURCES, source.exclude) : () => false;
  const ts = new Map<string, string>();
  const markdown = new Map<string, string>();
  const code = new Map<string, string>();
  const assets = new Map<string, Uint8Array>();

  const note = (path: string) => {
    known.add(path);
    // Parent folders count too, in case the archive has no entry of its own for them.
    for (let i = path.indexOf('/'); i > 0; i = path.indexOf('/', i + 1)) known.add(path.slice(0, i));
  };
  const kindOf = (path: string, size: number) =>
    picker(path)
      ? markdown
      : isCode(path) && size <= MAX_CODE_FILE_BYTES
        ? code
        : isTs(path) && size <= MAX_CODE_FILE_BYTES
          ? ts
          : ASSET_EXT.test(path) && size <= MAX_ASSET_BYTES
            ? assets
            : undefined;
  const keep = (path: string, kind: Map<string, string> | Map<string, Uint8Array>, bytes: Uint8Array) => {
    if (kind === assets) assets.set(path, bytes);
    else (kind as Map<string, string>).set(path, new TextDecoder().decode(bytes));
  };

  if (format === 'zip') {
    const kinds = new Map<string, NonNullable<ReturnType<typeof kindOf>>>();
    const files = unzipSync(new Uint8Array(await readFile(archive)), {
      filter: ({ name, originalSize }) => {
        const path = name.replace(/^\/+|\/+$/g, '');
        if (!path) return false;
        note(path);
        const kind = name.endsWith('/') ? undefined : kindOf(path, originalSize);
        if (kind) kinds.set(name, kind);
        return kind !== undefined;
      },
    });
    for (const [name, bytes] of Object.entries(files)) keep(name.replace(/^\/+/, ''), kinds.get(name)!, bytes);
  } else {
    for await (const entry of entries(createReadStream(archive))) {
      const path = entry.path.slice(entry.path.indexOf('/') + 1).replace(/\/$/, '');
      if (!path) continue;
      note(path);
      if (entry.type !== 'File') continue;
      const kind = kindOf(path, entry.size);
      if (kind) keep(path, kind, await entry.bytes());
    }
  }

  // Exports are only read under a package.json; other TypeScript would stay in memory as long as the content does.
  const packageDirs = [...code.keys()].filter((p) => /(^|\/)package\.json$/i.test(p)).map((p) => p.slice(0, p.lastIndexOf('/') + 1));
  for (const path of ts.keys()) if (!packageDirs.some((dir) => path.startsWith(dir))) ts.delete(path);

  return {
    files: [...markdown.keys()].sort().map((path) => ({ path, content: markdown.get(path)! })),
    codeFiles: [...code.keys()].sort().map((path) => ({ path, content: code.get(path)! })),
    // Assets that were too big to read are left out, so the build does not try to copy them.
    existing: (list) => list.filter((p) => known.has(p) && (!ASSET_EXT.test(p) || assets.has(p))),
    read: async (path) => {
      const bytes = assets.get(path) ?? (markdown.has(path) ? new TextEncoder().encode(markdown.get(path)) : undefined);
      if (!bytes) throw new Error(`Not read from ${repo}: ${path}`);
      return bytes;
    },
    readCode: async (path) => ts.get(path),
  };
}
