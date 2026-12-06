import type { Commit } from '../core/changes.ts';
import type { ResolvedSource } from '../core/config.ts';
import type { SourceFile } from '../core/types.ts';
import { readAzureSource } from './azure-adapter.ts';
import { readGitHubSource } from './github-adapter.ts';
import { readGitLabSource } from './gitlab-adapter.ts';
import { readLocalSource, readLocalVersion } from './local-adapter.ts';

export interface LoadedSource {
  /** The Markdown files the include and exclude patterns picked. */
  files: SourceFile[];
  /** The files the codeFiles patterns picked, for code facts. */
  codeFiles: SourceFile[];
  /** The given repo paths that exist, files or folders. */
  existing: (paths: string[]) => string[];
  read: (path: string) => Promise<Uint8Array>;
  /** A TypeScript source, for what packages export; undefined when there is none or code facts are off. */
  readCode: (path: string) => Promise<string | undefined>;
  /** Path on disk, for sources that can be watched while editing. */
  diskPath?: (path: string) => string | null;
  /** Commits since an ISO date, newest first. */
  history?: (since: string) => Promise<Commit[]>;
  /** Date of the last commit that changed each Markdown file, however long ago. */
  lastChanged?: () => Promise<Record<string, string>>;
}

export interface LoadOptions {
  configDir: string;
  cacheDir: string;
  token?: string;
  gitlabToken?: string;
  azureToken?: string;
}

/** A source as it was at a release: a git tag or branch, read without history. */
export function loadVersion(source: ResolvedSource, ref: string, options: LoadOptions): Promise<Omit<LoadedSource, 'history'>> {
  const { location } = source;
  if (location.kind === 'local') return readLocalVersion(source, location.path, options.configDir, ref, options.cacheDir);
  return loadSource({ ...source, branch: ref }, options);
}

export function loadSource(source: ResolvedSource, options: LoadOptions): Promise<LoadedSource> {
  const { location } = source;
  switch (location.kind) {
    case 'local':
      return readLocalSource(source, location.path, options.configDir);
    case 'github':
      return readGitHubSource(source, location.repo, { cacheDir: options.cacheDir, token: options.token });
    case 'gitlab':
      return readGitLabSource(source, location.project, location.host, { cacheDir: options.cacheDir, token: options.gitlabToken });
    case 'azure':
      return readAzureSource(source, location, { cacheDir: options.cacheDir, token: options.azureToken });
  }
}
