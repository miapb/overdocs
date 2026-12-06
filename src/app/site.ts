import { createContext, useContext, useEffect, useState } from 'react';
import type { Changes } from '../core/changes.ts';
import type { RepoLink } from '../core/cross-repo.ts';
import type { RepoFacts } from '../core/facts.ts';
import type { RepoGaps } from '../core/gaps.ts';
import type { GlossaryTerm } from '../core/glossary.ts';
import { CONTENT_BASE } from '../core/links.ts';
import type { NavNode, PageEntry, PageVariant, SiteData, SiteSource } from '../core/types.ts';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export function withBase(href: string): string {
  return href.startsWith('/') ? BASE + href : href;
}

export function routeFromPath(pathname: string): string {
  let path = pathname;
  try {
    path = decodeURI(pathname);
  } catch {
    // malformed escapes: match the raw path
  }
  return path.replace(/\/+$/, '') || '/';
}

export async function fetchSite(): Promise<SiteData> {
  const res = await fetch(withBase(`${CONTENT_BASE}/site.json`));
  if (!res.ok) throw new Error(`Could not load site.json (${res.status})`);
  return (await res.json()) as SiteData;
}

export async function fetchMarkdown(slug: string, file: string, plain = false): Promise<string> {
  const path = file.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(withBase(`${CONTENT_BASE}/${plain ? 'plain' : 'files'}/${slug}/${path}`));
  if (!res.ok) throw new Error(`Could not load ${file} (${res.status})`);
  return res.text();
}

export interface FactsData {
  repos: Record<string, RepoFacts>;
  links: RepoLink[];
}

const requests = new Map<string, Promise<unknown>>();

// One request per file for the whole app; a failed one is tried again next time.
function fetchContent<T>(name: string): Promise<T> {
  let request = requests.get(name);
  if (!request) {
    request = fetch(withBase(`${CONTENT_BASE}/${name}`))
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
        return res.json();
      })
      .catch((e: unknown) => {
        requests.delete(name);
        throw e;
      });
    requests.set(name, request);
  }
  return request as Promise<T>;
}

function useContent<T>(name: string | undefined): { data?: T; failed: boolean } {
  const [state, setState] = useState<{ name?: string; data?: T; failed: boolean }>({ failed: false });
  useEffect(() => {
    if (!name) return;
    let cancelled = false;
    fetchContent<T>(name).then(
      (data) => !cancelled && setState({ name, data, failed: false }),
      () => !cancelled && setState({ name, failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [name]);
  // Keyed by name, so the first render after a change never shows the previous file's data.
  return state.name === name ? state : { failed: false };
}

/** Code facts for the hub; facts stays undefined while loading or when they could not be read. */
export function useFacts(): { facts?: FactsData; failed: boolean } {
  const { data, failed } = useContent<FactsData>('facts.json');
  return { facts: data, failed };
}

/** Recent commits that changed pages, and when each page last changed. */
export function useChanges(): { changes?: Changes; failed: boolean } {
  const { data, failed } = useContent<Changes>('changes.json');
  return { changes: data, failed };
}

/** Terms from the hub's glossary pages, A to Z. */
export function useGlossary(): { terms?: GlossaryTerm[]; failed: boolean } {
  const { data, failed } = useContent<GlossaryTerm[]>('glossary.json');
  return { terms: data, failed };
}

/** Per repo, code the docs never name and links that lead nowhere. */
export function useGaps(): { gaps?: RepoGaps[]; failed: boolean } {
  const { data, failed } = useContent<RepoGaps[]>('gaps.json');
  return { gaps: data, failed };
}

/** The release a route is under, when it is a page of an earlier version. */
export function releaseOfRoute(site: SiteData, route: string): SiteSource | undefined {
  return site.versions?.find((v) => route === `/${v.slug}` || route.startsWith(`/${v.slug}/`));
}

/** Pages of a release; undefined for none, and while loading. */
export function useReleasePages(release: SiteSource | undefined): { pages?: Record<string, PageEntry>; failed: boolean } {
  const { data, failed } = useContent<Record<string, PageEntry>>(release && `versions/${encodeURIComponent(release.slug)}.json`);
  return { pages: data, failed };
}

export function hasFacts(facts: RepoFacts | undefined): boolean {
  return Boolean(facts && (facts.packages.length || facts.apis.length || facts.services.length || facts.workflows.length || facts.pipelines.length));
}

export const aboutRoute = (slug: string) => `/${slug}/_about`;
export const projectRoute = (slug: string) => `/_projects/${slug}`;
export const CHANGES_ROUTE = '/_changes';
export const GLOSSARY_ROUTE = '/_glossary';
export const GAPS_ROUTE = '/_gaps';
export const REVIEW_ROUTE = '/_review';
export const PREFERENCES_ROUTE = '/_preferences';

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The repo a route belongs to: a page's repo, or the repo of an about page. */
export function sourceOfRoute(site: SiteData, route: string): string | undefined {
  return site.pages[route]?.source ?? site.sources.find((s) => route === aboutRoute(s.slug))?.slug ?? releaseOfRoute(site, route)?.versionOf;
}

export type ReadingMode = 'developer' | 'overview';
export type Theme = 'light' | 'dark' | 'auto';

export interface SiteState {
  site: SiteData;
  lang: string;
  setLang: (lang: string) => void;
  mode: ReadingMode;
  setMode: (mode: ReadingMode) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  /** The theme actually shown, with auto resolved. */
  dark: boolean;
  askOpen: boolean;
  setAskOpen: (open: boolean) => void;
}

export const SiteContext = createContext<SiteState | null>(null);

export function useSite(): SiteState {
  const ctx = useContext(SiteContext);
  if (!ctx) throw new Error('useSite needs a SiteContext provider');
  return ctx;
}

/** The variant to show: the chosen language, else the repo's language, else any. */
export function pickVariant(page: PageEntry, lang: string, sourceLang: string): [string, PageVariant] {
  for (const l of [lang, sourceLang]) {
    const v = page.variants[l];
    if (v) return [l, v];
  }
  const [first] = Object.entries(page.variants);
  return first!;
}

export function navTitle(node: NavNode, lang: string, sourceLang: string): string {
  const t = node.titles;
  return t[lang] ?? t[sourceLang] ?? t['*'] ?? Object.values(t)[0] ?? '';
}

export function languageName(code: string, inLang: string): string {
  try {
    const name = new Intl.DisplayNames([inLang, 'en'], { type: 'language' }).of(code);
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : code;
  } catch {
    return code;
  }
}

export function countPages(site: SiteData, slug: string): number {
  return Object.values(site.pages).filter((p) => p.source === slug).length;
}

const REPO_COLORS = ['#6d5ae6', '#ec5463', '#1a8fc0', '#e46fb0', '#12a594', '#d07a06', '#3b5bdb', '#8a5a44'];

export function repoColor(site: SiteData, slug: string): string {
  const i = site.sources.findIndex((s) => s.slug === slug);
  return REPO_COLORS[Math.max(0, i) % REPO_COLORS.length]!;
}

export function initials(label: string): string {
  const words = label.split(/[\s_-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words[1]![0]! : label.slice(0, 2);
  return letters.toUpperCase();
}

// Ctrl/Cmd K, also with Caps Lock or Shift held, or / outside a text field.
export function isSearchShortcut(e: KeyboardEvent): boolean {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')) return true;
  const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]');
  return e.key === '/' && !typing;
}
