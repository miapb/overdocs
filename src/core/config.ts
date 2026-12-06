import { CODEOWNERS_FILES } from './owners.ts';

export interface SourceConfig {
  /** URL segment for this repo, e.g. "api". */
  slug: string;
  /** Sidebar group name. Defaults to the slug. */
  label?: string;
  /** Folder on disk, relative to the config file or absolute. */
  local?: string;
  /** GitHub repo as owner/name, read through the API. Set GITHUB_TOKEN for private repos. */
  github?: string;
  /** GitLab project path, e.g. group/subgroup/name, read through the API. Set GITLAB_TOKEN for private projects. */
  gitlab?: string;
  /** Web address of a self-hosted GitLab. Defaults to https://gitlab.com. */
  gitlabUrl?: string;
  /** Azure DevOps repo as organization/project/repo, read through the API. Set AZURE_DEVOPS_TOKEN for private repos. */
  azure?: string;
  /** Address of an Azure DevOps Server, up to the collection's parent, e.g. https://server/tfs. Defaults to https://dev.azure.com. */
  azureUrl?: string;
  /** How links into repoUrl are made, for a local folder whose repoUrl's address does not tell. */
  repoHost?: RepoHost;
  /** Replaces the default include patterns. */
  include?: string[];
  /** Added to the default exclude patterns. */
  exclude?: string[];
  /** Replaces the files the hub's facts readers pick (package.json and the like); false reads none. */
  codeFiles?: string[] | false;
  /** Language of files without a language suffix. Defaults to the site's defaultLanguage. */
  language?: string;
  /** Web URL of the repo, e.g. https://github.com/org/repo. Links to code files point there. */
  repoUrl?: string;
  /** Branch read from GitHub or GitLab and used for links into repoUrl. */
  branch?: string;
  /** Website the docs are also published on; root links like /datasets that are not repo files go there. */
  siteUrl?: string;
  /** false keeps this repo's pages out of Ask the docs, so they are never sent to a reader's model. */
  ask?: boolean;
  /** Image shown in place of the coloured initials: a repo-relative path such as docs/logo.svg, or an https URL. */
  icon?: string;
  /** Git tags (or branches) of earlier releases whose docs stay readable next to the current ones, newest first. */
  versions?: string[];
}

export interface ProjectConfig {
  /** URL segment, e.g. "orders". */
  slug: string;
  label?: string;
  /** One or two sentences on what the project is for. */
  description?: string;
  /** Slugs of the sources that make up the project. A source can be in more than one. */
  sources: string[];
}

export type SourceLocation =
  | { kind: 'local'; path: string }
  | { kind: 'github'; repo: string }
  | { kind: 'gitlab'; project: string; host: string }
  | { kind: 'azure'; organization: string; project: string; repo: string; host: string };

/** Which site's URL layout links into repoUrl follow. */
export type RepoHost = 'github' | 'gitlab' | 'azure';

export interface OverdocsConfig {
  title?: string;
  /** "auto" finds `name.<lang>.md` siblings; a list only accepts those codes. */
  languages?: 'auto' | string[];
  defaultLanguage?: string;
  /** Replaces the default include patterns for every source. */
  include?: string[];
  /** Added to the default exclude patterns for every source. */
  exclude?: string[];
  sources: SourceConfig[];
  /** A page not changed for this many days is marked as old and listed under Doc gaps. Defaults to 365. */
  staleAfterDays?: number;
  /** Code facts to read. Defaults to packages, openapi, compose and workflows; add airflow or ts-exports. */
  facts?: FactReader[];
  /** Groups of sources that together make up one system. */
  projects?: ProjectConfig[];
  /** Model for `npm run summarize`, which writes a summary per project or page. Never used by the build itself. */
  llm?: LlmConfig;
  /** The built site shows only the summaries and notes a person approved on the Review page; `npm run dev` shows all. */
  publishReviewedOnly?: boolean;
  /** Turns on Ask the docs: readers ask questions with their own model and key. An object sets the defaults they see. */
  ask?: boolean | AskConfig;
}

export interface AskConfig {
  provider?: AskProvider;
  /** For openai: the API's base URL, e.g. http://localhost:11434/v1 for Ollama. */
  baseUrl?: string;
  model?: string;
  /** For openai: sent as reasoning_effort, e.g. "none" so a local thinking model answers at once. */
  reasoningEffort?: string;
}

/** openai covers every OpenAI-compatible API; anthropic is Claude's own API. */
export type AskProvider = 'openai' | 'anthropic';

export interface LlmConfig {
  /** Base URL of an OpenAI-compatible API, e.g. http://localhost:11434/v1 for Ollama. */
  baseUrl: string;
  model: string;
  /** Environment variable that holds the API key, if the endpoint needs one. */
  apiKeyEnv?: string;
  /** Sent as reasoning_effort, e.g. "none" so a thinking model answers without thinking first. */
  reasoningEffort?: string;
}

export interface ResolvedProject {
  slug: string;
  label: string;
  description?: string;
  sources: string[];
}

export interface ResolvedSource {
  slug: string;
  label: string;
  location: SourceLocation;
  include: string[];
  exclude: string[];
  codeFiles: string[];
  /** Read package exports from TypeScript sources. */
  tsExports: boolean;
  language: string;
  repoUrl?: string;
  repoHost: RepoHost;
  branch: string;
  siteUrl?: string;
  ask: boolean;
  icon?: string;
  versions: string[];
}

/** Slug of a release's copy of a source: its pages live under /<slug>@<version>/. */
export const versionSlug = (slug: string, version: string) => `${slug}@${version.replace(/[^\w.-]/g, '-')}`;

const GIT_REF = /^(?!.*\.\.)(?![-/])[\w./-]+(?<![./])$/;

function versionsOf(s: SourceConfig): string[] {
  const versions = s.versions ?? [];
  for (const v of versions) {
    if (!GIT_REF.test(v)) throw new Error(`Source "${s.slug}": version "${v}" is not a git tag or branch name.`);
  }
  const slugs = versions.map((v) => versionSlug(s.slug, v));
  const twice = slugs.find((v, i) => slugs.indexOf(v) !== i);
  if (twice) throw new Error(`Source "${s.slug}": two versions both make the address ${twice}.`);
  return versions;
}

export interface ResolvedConfig {
  title: string;
  languages: 'auto' | string[];
  defaultLanguage: string;
  sources: ResolvedSource[];
  projects: ResolvedProject[];
  llm?: LlmConfig;
  /** Missing when Ask the docs is off. */
  ask?: AskConfig;
  staleAfterDays: number;
}

export const DEFAULT_INCLUDE = ['README*.md', '**/README*.md', 'docs/**/*.md', 'CHANGELOG*.md'];

export const MAX_CODE_FILE_BYTES = 1024 * 1024;

/** TypeScript sources that package exports are read from, when the ts-exports reader is on. */
export const TS_SOURCES = ['**/*.{ts,tsx,mts}'];

/** Kinds of code facts a hub reads. */
export type FactReader = 'packages' | 'openapi' | 'compose' | 'workflows' | 'airflow' | 'ts-exports';

// Airflow DAGs and TypeScript exports fit few hubs, and the exports read every .ts file, so they are opt-in.
export const DEFAULT_FACTS: FactReader[] = ['packages', 'openapi', 'compose', 'workflows'];

const FACT_FILES: Record<Exclude<FactReader, 'ts-exports'>, string[]> = {
  packages: ['**/package.json', '**/pyproject.toml', '**/requirements*.txt'],
  openapi: ['**/{openapi,swagger}*.{json,yaml,yml}', '**/*.{openapi,swagger}.{json,yaml,yml}'],
  compose: ['**/{docker-compose,compose}*.{yml,yaml}'],
  workflows: ['.github/workflows/*.{yml,yaml}'],
  // Airflow's dags folder, and DAG files elsewhere by their usual name.
  airflow: ['**/dags/**/*.py', '**/*_dag.py'],
};

/** The files read for the given readers; a repo's own overdocs.yml and its CODEOWNERS are always read. */
export function codeFilesFor(readers: FactReader[]): string[] {
  return ['overdocs.{yml,yaml}', ...CODEOWNERS_FILES, ...readers.flatMap((r) => (r === 'ts-exports' ? [] : FACT_FILES[r]))];
}

// Dot folders are skipped by the file walker already; these are the usual non-doc folders and agent files.
export const DEFAULT_EXCLUDE = [
  '**/node_modules/**',
  '**/.venv/**',
  '**/venv/**',
  '**/site-packages/**',
  '**/dist/**',
  '**/build/**',
  '**/target/**',
  '**/coverage/**',
  '**/out/**',
  '**/storybook-static/**',
  '**/test-results/**',
  '**/playwright-report/**',
  '**/__pycache__/**',
  '**/vendor/**',
  '**/CLAUDE.md',
  '**/CLAUDE.local.md',
  '**/AGENTS.md',
  '**/SKILL.md',
];

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const GITHUB_REPO = /^[\w.-]+\/[\w.-]+$/;
const GITLAB_PROJECT = /^[\w.-]+(\/[\w.-]+)+$/;

const HTTP_URL = /^https?:\/\/[^/]+(\/[^?#]*)?$/;

function hostOf(s: SourceConfig, key: 'gitlabUrl' | 'azureUrl', fallback: string): string {
  const host = trimSlash(s[key]) ?? fallback;
  if (!HTTP_URL.test(host)) throw new Error(`Source "${s.slug}": ${key} must be an http(s) address.`);
  return host;
}

function locationOf(s: SourceConfig): SourceLocation {
  if ([s.local, s.github, s.gitlab, s.azure].filter((v) => v !== undefined).length !== 1) {
    throw new Error(`Source "${s.slug}" needs exactly one of local, github, gitlab or azure.`);
  }
  if (s.local !== undefined) return { kind: 'local', path: s.local };
  if (s.gitlab !== undefined) {
    if (!GITLAB_PROJECT.test(s.gitlab)) throw new Error(`Source "${s.slug}": gitlab must be group/name, with any subgroups between.`);
    return { kind: 'gitlab', project: s.gitlab, host: hostOf(s, 'gitlabUrl', 'https://gitlab.com') };
  }
  if (s.azure !== undefined) {
    // Project and repo names may have spaces.
    const m = /^([\w.-]+)\/([^/]+)\/([^/]+)$/.exec(s.azure);
    if (!m) throw new Error(`Source "${s.slug}": azure must be organization/project/repo.`);
    return { kind: 'azure', organization: m[1]!, project: m[2]!, repo: m[3]!, host: hostOf(s, 'azureUrl', 'https://dev.azure.com') };
  }
  if (!GITHUB_REPO.test(s.github!)) throw new Error(`Source "${s.slug}": github must be owner/name.`);
  return { kind: 'github', repo: s.github! };
}

const trimSlash = (url: string | undefined) => url?.replace(/\/+$/, '');

function defaultRepoUrl(location: SourceLocation): string | undefined {
  if (location.kind === 'github') return `https://github.com/${location.repo}`;
  if (location.kind === 'gitlab') return `${location.host}/${location.project}`;
  if (location.kind === 'azure') {
    const { host, organization, project, repo } = location;
    return `${host}/${encodeURIComponent(organization)}/${encodeURIComponent(project)}/_git/${encodeURIComponent(repo)}`;
  }
  return undefined;
}

function repoHostOf(s: SourceConfig, location: SourceLocation, repoUrl: string | undefined): RepoHost {
  if (s.repoHost) return s.repoHost;
  if (location.kind !== 'local') return location.kind;
  if (repoUrl && /\/_git\//.test(repoUrl)) return 'azure';
  return repoUrl && /^https?:\/\/[^/]*gitlab/i.test(repoUrl) ? 'gitlab' : 'github';
}

function iconOf(s: SourceConfig): string {
  const icon = s.icon!.trim();
  if (/^https:\/\//.test(icon)) return icon;
  const path = icon.replace(/^\.\//, '');
  if (/^[a-z][a-z0-9+.-]*:|^[/\\]/i.test(path) || path.split(/[/\\]/).includes('..')) {
    throw new Error(`Source "${s.slug}": icon must be a path inside the repo or an https URL.`);
  }
  return path;
}

export function defineConfig(config: OverdocsConfig): OverdocsConfig {
  return config;
}

export function resolveConfig(config: OverdocsConfig): ResolvedConfig {
  const defaultLanguage = config.defaultLanguage ?? 'en';
  const facts = config.facts ?? DEFAULT_FACTS;
  const badReader = facts.find((r) => r !== 'ts-exports' && !Object.hasOwn(FACT_FILES, r));
  if (badReader) throw new Error(`Unknown facts reader "${badReader}"; use ${[...Object.keys(FACT_FILES), 'ts-exports'].join(', ')}.`);
  const seen = new Set<string>();
  const sources = config.sources.map((s): ResolvedSource => {
    if (!SLUG.test(s.slug)) throw new Error(`Source slug "${s.slug}" must be lowercase letters, digits and dashes.`);
    if (seen.has(s.slug)) throw new Error(`Source slug "${s.slug}" is used twice.`);
    seen.add(s.slug);
    const location = locationOf(s);
    const repoUrl = trimSlash(s.repoUrl) ?? defaultRepoUrl(location);
    return {
      slug: s.slug,
      label: s.label ?? s.slug,
      location,
      include: s.include ?? config.include ?? DEFAULT_INCLUDE,
      exclude: [...DEFAULT_EXCLUDE, ...(config.exclude ?? []), ...(s.exclude ?? [])],
      codeFiles: s.codeFiles === false ? [] : (s.codeFiles ?? codeFilesFor(facts)),
      tsExports: s.codeFiles !== false && facts.includes('ts-exports'),
      language: s.language ?? defaultLanguage,
      repoUrl,
      repoHost: repoHostOf(s, location, repoUrl),
      branch: s.branch ?? 'main',
      siteUrl: trimSlash(s.siteUrl),
      ask: s.ask !== false,
      ...(s.icon && { icon: iconOf(s) }),
      versions: versionsOf(s),
    };
  });
  const projectSlugs = new Set<string>();
  const projects = (config.projects ?? []).map((p): ResolvedProject => {
    if (!SLUG.test(p.slug)) throw new Error(`Project slug "${p.slug}" must be lowercase letters, digits and dashes.`);
    if (projectSlugs.has(p.slug)) throw new Error(`Project slug "${p.slug}" is used twice.`);
    projectSlugs.add(p.slug);
    const unknown = p.sources.filter((s) => !seen.has(s));
    if (unknown.length) throw new Error(`Project "${p.slug}" lists unknown sources: ${unknown.join(', ')}.`);
    return { slug: p.slug, label: p.label ?? p.slug, description: p.description?.trim() || undefined, sources: [...new Set(p.sources)] };
  });
  return {
    title: config.title ?? 'Overdocs',
    languages: config.languages ?? 'auto',
    defaultLanguage,
    sources,
    projects,
    llm: config.llm,
    ...(config.ask && { ask: config.ask === true ? {} : config.ask }),
    staleAfterDays: config.staleAfterDays ?? 365,
  };
}
