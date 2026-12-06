import type { AskConfig } from './config.ts';

export interface PageVariant {
  /** Repo-relative path of the Markdown file. */
  file: string;
  title: string;
  /** Plain-language summary from front matter. */
  summary?: string;
  /** Written by `npm run summarize -- --pages` when the page has no summary of its own. */
  aiSummary?: { text: string; model: string; stale?: boolean; reviewed?: true };
  /** A plain-language version from `npm run summarize -- --plain`, served apart as plain/<slug>/<file>. */
  plain?: { model: string; stale?: boolean; reviewed?: true };
}

export interface PageEntry {
  route: string;
  source: string;
  /** Path without extension or language suffix; "" is the repo home. */
  key: string;
  variants: Record<string, PageVariant>;
  order?: number;
  /** From front matter, else from the repo's CODEOWNERS. */
  owners?: string[];
}

export interface NavNode {
  /** Title per language; folders without a README have one title under "*". */
  titles: Record<string, string>;
  route?: string;
  children: NavNode[];
}

export interface SiteSource {
  slug: string;
  label: string;
  language: string;
  repoUrl?: string;
  /** Set when links into repoUrl follow GitLab's or Azure DevOps' layout rather than GitHub's. */
  repoHost?: 'gitlab' | 'azure';
  branch: string;
  siteUrl?: string;
  /** false when the repo's pages are kept out of Ask the docs. */
  ask?: false;
  /** Image in place of the initials: an https URL, or a repo path that is among the assets. */
  icon?: string;
  /** Route of the repo's home page, when it has a root README. */
  home?: string;
  /** Opening paragraph of the root README. */
  intro?: string;
  /** Repo-relative Markdown path to page route, for link fixing. */
  files: Record<string, string>;
  /** Repo-relative paths of images and other files copied into the site. */
  assets: string[];
  /** Other repo files and folders that pages link to; they point to repoUrl. */
  repoFiles: string[];
  nav: NavNode[];
  /** On a release's copy: the slug of the current source and the git ref it was read from. */
  versionOf?: string;
  version?: string;
}

export interface SiteData {
  title: string;
  /** Languages found in the content, default first. */
  languages: string[];
  defaultLanguage: string;
  sources: SiteSource[];
  projects: SiteProject[];
  pages: Record<string, PageEntry>;
  /** Earlier releases of the sources, newest first per source. Their pages are in versions/<slug>.json. */
  versions?: SiteSource[];
  /** Defaults for Ask the docs; missing when it is off. */
  ask?: AskConfig;
  /** Pages not changed for this many days are marked as old. */
  staleAfterDays: number;
  /** Terms on the glossary page; it is left out of the sidebar when there are none. */
  glossaryTerms?: number;
  /** Repos with at least one doc gap. */
  gapRepos?: number;
  /** Texts from `npm run summarize`, for the dev server's Review link. */
  generated?: { total: number; toReview: number };
}

export interface SiteProject {
  slug: string;
  label: string;
  description?: string;
  /** Slugs of the repos in the project, in config order. */
  sources: string[];
  /** Written by an LLM with `npm run summarize`; stale when the READMEs or facts changed since. */
  summary?: { text: string; model: string; generatedAt: string; stale?: boolean; reviewed?: true };
  /** Walkthroughs of the page's diagrams, written with `npm run summarize -- --diagrams`. */
  diagramNotes?: Partial<Record<DiagramKind, DiagramNote>>;
}

export type DiagramKind = 'architecture' | 'flows';

export interface DiagramNote {
  text: string;
  model: string;
  /** The diagram has changed since the note was written. */
  stale?: boolean;
  reviewed?: true;
}

export type GeneratedKind = 'summaries' | 'pages' | 'plain' | 'glossary' | 'diagrams';

/** One text from `npm run summarize`, as the dev server's Review page lists it. */
export interface GeneratedText {
  kind: GeneratedKind;
  /** Key in the kind's file. */
  key: string;
  title: string;
  /** Where it shows: a page route, a project slug or a glossary anchor. */
  at: string;
  text: string;
  model: string;
  stale?: boolean;
  reviewed?: true;
}

export interface SourceFile {
  path: string;
  content: string;
}

export interface BuildWarning {
  source: string;
  file: string;
  message: string;
  /** The link, when the warning is a link that leads nowhere. */
  brokenLink?: string;
}
