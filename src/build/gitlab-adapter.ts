import { join } from 'node:path';
import type { Commit } from '../core/changes.ts';
import type { ResolvedSource } from '../core/config.ts';
import { cachedArchive, readArchive } from './archive.ts';
import type { LoadedSource } from './source.ts';

export interface GitLabOptions {
  cacheDir: string;
  token?: string;
  fetch?: typeof globalThis.fetch;
}

const RETRY = new Set([406, 429, 502, 503]);

async function request(options: GitLabOptions, url: string, project: string): Promise<Response> {
  const headers: Record<string, string> = { 'User-Agent': 'overdocs' };
  if (options.token) headers['PRIVATE-TOKEN'] = options.token;
  let res = await (options.fetch ?? fetch)(url, { headers });
  // gitlab.com sometimes answers 406 to an archive download that works when asked again.
  for (let wait = 1000; RETRY.has(res.status) && wait <= 4000; wait *= 2) {
    await res.body?.cancel();
    await new Promise((r) => setTimeout(r, wait));
    res = await (options.fetch ?? fetch)(url, { headers });
  }
  // GitLab answers 404 for a private project read without a token.
  if (res.status === 404) {
    throw new Error(
      `GitLab project ${project} or its branch was not found. For a private project, set GITLAB_TOKEN to a token with read_api.`,
    );
  }
  if (!res.ok) throw new Error(`GitLab ${project}: ${res.status} ${res.statusText} for ${url}`);
  return res;
}

const apiOf = (host: string, project: string) => `${host}/api/v4/projects/${encodeURIComponent(project)}/repository`;

async function archiveOf(host: string, project: string, branch: string, options: GitLabOptions): Promise<{ file: string; sha: string }> {
  const api = apiOf(host, project);
  const head = (await (await request(options, `${api}/commits/${encodeURIComponent(branch)}`, project)).json()) as { id?: string };
  const sha = head.id ?? '';
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`GitLab ${project}: unexpected commit id for ${branch}`);
  const dir = join(options.cacheDir, 'gitlab', new URL(host).host, project.replaceAll('/', '__'), encodeURIComponent(branch));
  const file = await cachedArchive(dir, sha, () => request(options, `${api}/archive.tar.gz?sha=${sha}`, project));
  return { file, sha };
}

const commitLists = new Map<string, Commit[]>();

async function commitsSince(host: string, project: string, sha: string, since: string, options: GitLabOptions): Promise<Commit[]> {
  const key = `${host}/${project}@${sha}`;
  const cached = commitLists.get(key);
  if (cached) return cached;
  const url = `${apiOf(host, project)}/commits?ref_name=${sha}&since=${encodeURIComponent(since)}&per_page=100`;
  const list = (await (await request(options, url, project)).json()) as {
    id: string;
    title: string;
    committed_date?: string;
    parent_ids?: string[];
  }[];
  const commits = list.flatMap((c) =>
    c.committed_date && (c.parent_ids?.length ?? 0) <= 1 ? [{ hash: c.id, date: new Date(c.committed_date).toISOString(), subject: c.title }] : [],
  );
  commitLists.set(key, commits);
  return commits;
}

export async function readGitLabSource(source: ResolvedSource, project: string, host: string, options: GitLabOptions): Promise<LoadedSource> {
  const { file, sha } = await archiveOf(host, project, source.branch, options);
  return { ...(await readArchive(source, file, project)), history: (since) => commitsSince(host, project, sha, since, options) };
}
