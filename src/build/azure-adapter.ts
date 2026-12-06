import { join } from 'node:path';
import type { Commit } from '../core/changes.ts';
import type { ResolvedSource, SourceLocation } from '../core/config.ts';
import { cachedArchive, readArchive } from './archive.ts';
import type { LoadedSource } from './source.ts';

type AzureLocation = Extract<SourceLocation, { kind: 'azure' }>;

export interface AzureOptions {
  cacheDir: string;
  token?: string;
  fetch?: typeof globalThis.fetch;
}

const VERSION = 'api-version=7.1';

const nameOf = (at: AzureLocation) => `${at.organization}/${at.project}/${at.repo}`;

const apiOf = (at: AzureLocation) =>
  `${at.host}/${encodeURIComponent(at.organization)}/${encodeURIComponent(at.project)}/_apis/git/repositories/${encodeURIComponent(at.repo)}`;

async function request(options: AzureOptions, url: string, at: AzureLocation): Promise<Response> {
  const headers: Record<string, string> = { 'User-Agent': 'overdocs' };
  if (options.token) headers.Authorization = `Basic ${btoa(`:${options.token}`)}`;
  // Without access Azure DevOps answers 401, 203 or a redirect to its sign-in page rather than 404.
  const res = await (options.fetch ?? fetch)(url, { headers, redirect: 'manual' });
  if ([203, 401, 403, 404].includes(res.status) || (res.status >= 300 && res.status < 400)) {
    await res.body?.cancel();
    throw new Error(
      `Azure DevOps repo ${nameOf(at)} or its branch was not found. For a private repo, set AZURE_DEVOPS_TOKEN to a personal access token with Code (Read).`,
    );
  }
  if (!res.ok) throw new Error(`Azure DevOps ${nameOf(at)}: ${res.status} ${res.statusText} for ${url}`);
  return res;
}

/** The commit a branch, or else a tag, points at. */
async function headOf(at: AzureLocation, ref: string, options: AzureOptions): Promise<string> {
  for (const kind of ['heads', 'tags']) {
    // The filter matches names that start with it, so main also finds main-old. An annotated tag peels to its commit.
    const url = `${apiOf(at)}/refs?filter=${encodeURIComponent(`${kind}/${ref}`)}&peelTags=true&${VERSION}`;
    const refs = (await (await request(options, url, at)).json()) as { value?: { name: string; objectId: string; peeledObjectId?: string }[] };
    const found = refs.value?.find((r) => r.name === `refs/${kind}/${ref}`);
    const sha = found?.peeledObjectId ?? found?.objectId ?? '';
    if (/^[0-9a-f]{40}$/.test(sha)) return sha;
  }
  throw new Error(`Azure DevOps repo ${nameOf(at)} has no branch or tag ${ref}. Set branch in the config.`);
}

const commitLists = new Map<string, Commit[]>();

async function commitsSince(at: AzureLocation, sha: string, since: string, options: AzureOptions): Promise<Commit[]> {
  const key = `${apiOf(at)}@${sha}`;
  const cached = commitLists.get(key);
  if (cached) return cached;
  const search = [
    `searchCriteria.itemVersion.version=${sha}`,
    'searchCriteria.itemVersion.versionType=commit',
    `searchCriteria.fromDate=${encodeURIComponent(since)}`,
    'searchCriteria.$top=100',
  ].join('&');
  const list = (await (await request(options, `${apiOf(at)}/commits?${search}&${VERSION}`, at)).json()) as {
    value?: { commitId: string; comment?: string; committer?: { date?: string }; parents?: string[] }[];
  };
  // The list leaves out parents unless asked, so only merges it names are skipped.
  const commits = (list.value ?? []).flatMap((c) =>
    c.committer?.date && (c.parents?.length ?? 0) <= 1
      ? [{ hash: c.commitId, date: new Date(c.committer.date).toISOString(), subject: (c.comment ?? '').split('\n')[0]! }]
      : [],
  );
  commitLists.set(key, commits);
  return commits;
}

export async function readAzureSource(source: ResolvedSource, at: AzureLocation, options: AzureOptions): Promise<LoadedSource> {
  const sha = await headOf(at, source.branch, options);
  const dir = join(options.cacheDir, 'azure', new URL(at.host).host, nameOf(at).replaceAll('/', '__'), encodeURIComponent(source.branch));
  const zip = [
    'path=/',
    `versionDescriptor.version=${sha}`,
    'versionDescriptor.versionType=commit',
    '$format=zip',
    'download=true',
  ].join('&');
  const file = await cachedArchive(dir, sha, () => request(options, `${apiOf(at)}/items?${zip}&${VERSION}`, at), 'zip');
  return { ...(await readArchive(source, file, nameOf(at), 'zip')), history: (since) => commitsSince(at, sha, since, options) };
}
