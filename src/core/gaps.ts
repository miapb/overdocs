import type { RepoFacts } from './facts.ts';
import type { SearchDoc } from './search.ts';
import type { BuildWarning, SiteData } from './types.ts';

export interface Undocumented {
  kind: 'Airflow DAG' | 'API' | 'service' | 'package';
  name: string;
  /** File the code declares it in. */
  file: string;
}

export interface DeadLink {
  /** Route of the page with the link. */
  route: string;
  url: string;
  /** Times the page links to it. */
  count: number;
}

export interface RepoGaps {
  source: string;
  undocumented: Undocumented[];
  deadLinks: DeadLink[];
  /** Pages not changed for staleAfterDays, oldest first. */
  stale: { route: string; date: string }[];
  /** Pages without owners, in a repo where other pages have them. */
  unowned: string[];
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Names such as etl-01_load or @org/ui: a match may not run on into more of a name.
const mentioned = (name: string, texts: string[]) => {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_./@-])${escapeRegExp(name)}(?![\\p{L}\\p{N}_/-])`, 'iu');
  return texts.some((t) => pattern.test(t));
};

/** What the code declares that no page of the same repo names. Published packages count only in repos with several. */
function undocumented(facts: RepoFacts | undefined, texts: string[]): Undocumented[] {
  if (!facts) return [];
  const all: Undocumented[] = [
    ...facts.pipelines.map((p) => ({ kind: 'Airflow DAG' as const, name: p.name, file: p.file })),
    ...facts.apis.map((a) => ({ kind: 'API' as const, name: a.title, file: a.file })),
    ...facts.services.map((s) => ({ kind: 'service' as const, name: s.name, file: s.file })),
    ...(facts.packages.length > 1
      ? facts.packages.filter((p) => !p.private).map((p) => ({ kind: 'package' as const, name: p.name, file: p.file }))
      : []),
  ];
  // A scoped package is often written without its scope.
  return all.filter((u) => !mentioned(u.name, texts) && !(u.kind === 'package' && mentioned(u.name.split('/').pop()!, texts)));
}

/** Per repo: code the docs never name, links to files that are not in the repo, old pages and pages without owners. */
export function gapsFrom(
  site: SiteData,
  repos: Record<string, RepoFacts>,
  search: SearchDoc[],
  warnings: BuildWarning[],
  lastChanged: Record<string, string> = {},
  now = Date.now(),
): RepoGaps[] {
  const staleBefore = new Date(now - site.staleAfterDays * 86_400_000).toISOString();
  return site.sources
    .map((source) => {
      const pages = Object.values(site.pages).filter((p) => p.source === source.slug);
      const stale = pages
        .flatMap((p) => (lastChanged[p.route] && lastChanged[p.route]! < staleBefore ? [{ route: p.route, date: lastChanged[p.route]! }] : []))
        .sort((a, b) => a.date.localeCompare(b.date));
      // A repo that names no owners at all is a choice, not a gap on every page.
      const unowned = pages.some((p) => p.owners) ? pages.filter((p) => !p.owners).map((p) => p.route) : [];
      const texts = search.filter((d) => site.pages[d.route]?.source === source.slug).map((d) => d.text);
      const byKey = new Map<string, DeadLink>();
      for (const w of warnings) {
        const route = w.source === source.slug ? source.files[w.file] : undefined;
        if (!route || w.brokenLink === undefined) continue;
        const key = `${route}\x1f${w.brokenLink}`;
        const seen = byKey.get(key);
        if (seen) seen.count++;
        else byKey.set(key, { route, url: w.brokenLink, count: 1 });
      }
      return { source: source.slug, undocumented: undocumented(repos[source.slug], texts), deadLinks: [...byKey.values()], stale, unowned };
    })
    .filter((g) => g.undocumented.length || g.deadLinks.length || g.stale.length || g.unowned.length);
}
