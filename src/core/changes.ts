import { repoLink } from './links.ts';
import type { SiteData } from './types.ts';

/** One commit as a source adapter reads it. files is missing when the host does not list them cheaply. */
export interface Commit {
  hash: string;
  /** ISO date the commit was made. */
  date: string;
  subject: string;
  files?: string[];
}

export interface Change {
  source: string;
  hash: string;
  date: string;
  subject: string;
  /** Link to the commit on the repo's web page. */
  url?: string;
  /** Routes of the hub pages the commit changed. */
  pages: string[];
  /** Whether the commit's files were known; when they were, commits that touch no page are left out. */
  filesKnown: boolean;
}

export interface Changes {
  /** Start of the window, ISO date. */
  since: string;
  changes: Change[];
  /** Last change per page route within the window. */
  updated: Record<string, string>;
  /** Last change per page route however long ago, where the source's full history is known. */
  lastChanged: Record<string, string>;
}

export const CHANGES_DAYS = 60;

/** Commits within the window, newest first. Where files are known, only commits that touch a hub page count. */
export function changesFrom(
  site: SiteData,
  history: Record<string, Commit[]>,
  since: string,
  fileDates: Record<string, Record<string, string>> = {},
): Changes {
  const changes: Change[] = [];
  const updated: Record<string, string> = {};
  const lastChanged: Record<string, string> = {};
  for (const source of site.sources) {
    // A page in several languages changed when any of its files did.
    for (const [file, date] of Object.entries(fileDates[source.slug] ?? {})) {
      const route = source.files[file];
      if (route && (!lastChanged[route] || lastChanged[route] < date)) lastChanged[route] = date;
    }
    for (const commit of history[source.slug] ?? []) {
      if (commit.date < since) continue;
      const pages = [...new Set((commit.files ?? []).flatMap((f) => source.files[f] ?? []))];
      if (commit.files && pages.length === 0) continue;
      for (const route of pages) if (!updated[route] || updated[route] < commit.date) updated[route] = commit.date;
      changes.push({
        source: source.slug,
        hash: commit.hash,
        date: commit.date,
        subject: commit.subject,
        ...(source.repoUrl && { url: repoLink(source, 'commit', commit.hash) }),
        pages,
        filesKnown: commit.files !== undefined,
      });
    }
  }
  changes.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { since, changes, updated, lastChanged };
}

/**
 * Parses `git log --format=%x1e%H%x1f%P%x1f%cI%x1f%s --name-only`: records split by RS, fields by US, then file lines.
 * With shallow, a commit without parents is the clone's cut-off, which shows every file as added, so it is left out.
 */
export function parseGitLog(text: string, shallow = false): Commit[] {
  return text
    .split('\x1e')
    .filter((r) => r.trim())
    .flatMap((record) => {
      const [head = '', ...rest] = record.split('\n');
      const [hash = '', parents = '', date = '', subject = ''] = head.split('\x1f');
      if (!/^[0-9a-f]{40}$/.test(hash) || (shallow && !parents.trim())) return [];
      return [{ hash, date: new Date(date).toISOString(), subject, files: rest.map((l) => l.trim()).filter(Boolean) }];
    });
}
