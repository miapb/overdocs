import { join } from 'node:path';
import type { Commit } from '../core/changes.ts';
import type { ResolvedSource } from '../core/config.ts';
import { cachedArchive, readArchive } from './archive.ts';
import type { LoadedSource } from './source.ts';

const API = 'https://api.github.com';

export interface GitHubOptions {
  cacheDir: string;
  token?: string;
  fetch?: typeof globalThis.fetch;
}

async function request(options: GitHubOptions, url: string, accept: string, repo: string): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': 'overdocs',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await (options.fetch ?? fetch)(url, { headers });
  if (res.status === 404) {
    throw new Error(
      `GitHub repo ${repo} or its branch was not found. For a private repo, set GITHUB_TOKEN to a token that can read it.`,
    );
  }
  if (!res.ok) throw new Error(`GitHub ${repo}: ${res.status} ${res.statusText} for ${url}`);
  return res;
}

/** Downloads the repo archive for the branch's current commit, unless it is already cached. */
async function archiveOf(repo: string, branch: string, options: GitHubOptions): Promise<{ file: string; sha: string }> {
  const sha = (
    await (await request(options, `${API}/repos/${repo}/commits/${encodeURIComponent(branch)}`, 'application/vnd.github.sha', repo)).text()
  ).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`GitHub ${repo}: unexpected commit id for ${branch}`);
  // One folder per branch, so two sources on different branches do not delete each other's archive.
  const dir = join(options.cacheDir, repo.replace('/', '__'), encodeURIComponent(branch));
  const file = await cachedArchive(dir, sha, () => request(options, `${API}/repos/${repo}/tarball/${sha}`, 'application/vnd.github+json', repo));
  return { file, sha };
}

// By head commit, as the list only changes with a new one; changesFrom trims it to the window.
const commitLists = new Map<string, Commit[]>();

// The commit list does not say which files changed; asking per commit would cost one request each.
async function commitsSince(repo: string, sha: string, since: string, options: GitHubOptions): Promise<Commit[]> {
  const cached = commitLists.get(`${repo}@${sha}`);
  if (cached) return cached;
  const url = `${API}/repos/${repo}/commits?sha=${sha}&since=${encodeURIComponent(since)}&per_page=100`;
  const list = (await (await request(options, url, 'application/vnd.github+json', repo)).json()) as {
    sha: string;
    parents?: unknown[];
    commit: { message: string; committer?: { date?: string } };
  }[];
  // Merges are left out, as they are for local folders.
  const commits = list.flatMap((c) =>
    c.commit.committer?.date && (c.parents?.length ?? 0) <= 1 ? [{ hash: c.sha, date: new Date(c.commit.committer.date).toISOString(), subject: c.commit.message.split('\n')[0]! }] : [],
  );
  commitLists.set(`${repo}@${sha}`, commits);
  return commits;
}

export async function readGitHubSource(source: ResolvedSource, repo: string, options: GitHubOptions): Promise<LoadedSource> {
  const { file, sha } = await archiveOf(repo, source.branch, options);
  return { ...(await readArchive(source, file, repo)), history: (since) => commitsSince(repo, sha, since, options) };
}
