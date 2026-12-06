import { normalizePath } from './paths.ts';
import type { SiteSource } from './types.ts';

export type LinkKind = 'page' | 'anchor' | 'asset' | 'repo' | 'external' | 'missing';

export interface ResolvedLink {
  kind: LinkKind;
  href: string;
  /** For pages: the Markdown file the link named, which tells its language. */
  file?: string;
}

export const CONTENT_BASE = '/_content';

const SCHEME = /^[a-z][a-z0-9+.-]*:|^\/\//i;

export function assetUrl(slug: string, path: string): string {
  return `${CONTENT_BASE}/files/${slug}/${path}`;
}

function splitHash(href: string): [string, string] {
  const i = href.indexOf('#');
  return i < 0 ? [href, ''] : [href.slice(0, i), href.slice(i)];
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function repoPathOf(repoUrl: string | undefined, url: string): string | null {
  if (repoUrl && url.startsWith(repoUrl + '?')) {
    const [query, hash] = splitHash(url.slice(repoUrl.length + 1));
    const path = new URLSearchParams(query).get('path');
    return path ? '/' + path.replace(/^\/+/, '') + hash : null;
  }
  if (!repoUrl || !url.startsWith(repoUrl + '/')) return null;
  // GitLab puts "-/" before blob and tree.
  const m = /^(?:-\/)?(?:blob|tree)\/[^/]+\/(.*)$/.exec(url.slice(repoUrl.length + 1));
  return m ? '/' + m[1] : null;
}

/** Repo path (null when it leaves the repo) and anchor of a relative or same-repo link; undefined for anything else. */
export function linkTarget(
  repoUrl: string | undefined,
  fromFile: string,
  href: string,
): { path: string | null; hash: string } | undefined {
  let pathAndQuery = href.trim();
  if (pathAndQuery === '' || pathAndQuery.startsWith('#')) return undefined;
  if (SCHEME.test(pathAndQuery)) {
    const inRepo = repoPathOf(repoUrl, pathAndQuery);
    if (inRepo === null) return undefined;
    pathAndQuery = inRepo;
  }
  const [beforeHash, hash] = splitHash(pathAndQuery);
  const pathPart = safeDecode(beforeHash.split('?')[0]!);
  const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : '';
  return { path: normalizePath(pathPart.startsWith('/') ? pathPart : `${dir}/${pathPart}`), hash };
}

function findPage(source: SiteSource, target: string): { route: string; file: string } | undefined {
  const t = target.replace(/\/+$/, '');
  const candidates = [t, `${t}.md`, `${t}/README.md`, `${t}/readme.md`, `${t}/index.md`];
  if (t === '') candidates.push('README.md', 'readme.md', 'index.md');
  for (const c of candidates) {
    const route = source.files[c];
    if (route) return { route, file: c };
  }
  return undefined;
}

export function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

// Azure DevOps names the file in the query and has no address for its editor, so edit opens the file.
// A release is taken to be a tag (GT), the current docs a branch (GB).
function azureLink(repoUrl: string, ref: string, isTag: boolean, kind: 'blob' | 'edit' | 'commit', target: string): string {
  if (kind === 'commit') return `${repoUrl}/commit/${target}`;
  const [path, hash] = splitHash(target);
  const line = /^#L(\d+)$/.exec(hash)?.[1];
  const at = line ? `&line=${line}&lineEnd=${line}&lineStartColumn=1&lineEndColumn=1&lineStyle=plain` : '';
  return `${repoUrl}?path=/${path}&version=${isTag ? 'GT' : 'GB'}${encodeURIComponent(ref)}${at}&_a=contents`;
}

/** A file, its editor or a commit on the repo's website; `ref` is a repo path (with any #anchor) or a commit id. */
export function repoLink(
  source: Pick<SiteSource, 'repoUrl' | 'repoHost' | 'branch' | 'version'>,
  kind: 'blob' | 'edit' | 'commit',
  ref: string,
): string | undefined {
  if (!source.repoUrl) return undefined;
  if (source.repoHost === 'azure') return azureLink(source.repoUrl, source.branch, Boolean(source.version), kind, ref);
  const base = source.repoHost === 'gitlab' ? `${source.repoUrl}/-` : source.repoUrl;
  return kind === 'commit' ? `${base}/commit/${ref}` : `${base}/${kind}/${source.branch}/${ref}`;
}

export function editUrl(source: SiteSource, file: string): string | undefined {
  return repoLink(source, 'edit', encodePath(file));
}

/** Maps a link written in a source file to where it should point in the hub. */
export function resolveLink(
  source: SiteSource,
  fromFile: string,
  href: string,
  options: { image?: boolean } = {},
): ResolvedLink {
  const raw = href.trim();
  if (raw === '' || raw.startsWith('#')) return { kind: 'anchor', href: raw };

  const linked = linkTarget(source.repoUrl, fromFile, raw);
  if (!linked) return { kind: 'external', href: raw };
  const { path: target, hash } = linked;
  if (target === null) return { kind: 'missing', href: raw };

  const page = findPage(source, target);
  if (page) return { kind: 'page', href: page.route + hash, file: page.file };
  const repoHref = repoLink(source, 'blob', `${target}${hash}`);
  if (source.assets.includes(target)) {
    // An SVG opened as a page could run scripts on the hub's origin; images are safe.
    if (!options.image && repoHref && /\.svg$/i.test(target)) return { kind: 'repo', href: repoHref };
    return { kind: 'asset', href: assetUrl(source.slug, target) + hash };
  }
  if (repoHref && source.repoFiles.includes(target)) return { kind: 'repo', href: repoHref };
  // A root link to a missing .md file is a broken doc link, not a website page.
  if (source.siteUrl && raw.startsWith('/') && !/\.md$/i.test(target)) return { kind: 'external', href: source.siteUrl + raw };
  return { kind: 'missing', href: raw };
}
