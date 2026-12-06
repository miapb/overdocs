import { type LlmConfig, type OverdocsConfig, type ProjectConfig, type SourceConfig, resolveConfig } from './config.ts';

/** What the Edit hub page changes. Saved next to the config; each list it holds replaces the config's. */
export interface HubSettings {
  sources?: SourceConfig[];
  projects?: ProjectConfig[];
  /** null removes the config's model. */
  llm?: LlmConfig | null;
}

/** The repo fields the page edits; the rest (include, repoUrl, …) stay in the config, matched by slug. */
const EDITABLE = ['slug', 'label', 'local', 'github', 'gitlab', 'azure', 'branch'] as const;

const editable = (s: SourceConfig): SourceConfig =>
  Object.fromEntries(EDITABLE.flatMap((k) => (s[k] === undefined ? [] : [[k, s[k]]]))) as unknown as SourceConfig;

const options = (s: SourceConfig | undefined) =>
  Object.fromEntries(Object.entries(s ?? {}).filter(([k]) => !(EDITABLE as readonly string[]).includes(k)));

export function applySettings(config: OverdocsConfig, settings: HubSettings | undefined): OverdocsConfig {
  if (!settings) return config;
  const { llm, ...rest } = config;
  const model = settings.llm === undefined ? llm : (settings.llm ?? undefined);
  // editable(s) also drops the full repo objects that settings files from the first version hold.
  const sources = settings.sources?.map((s) => ({ ...options(config.sources.find((c) => c.slug === s.slug)), ...editable(s) }));
  return {
    ...rest,
    sources: sources ?? config.sources,
    projects: settings.projects ?? config.projects,
    ...(model && { llm: model }),
  };
}

/** The editable part of a config, for the page to start from. */
export function settingsOf(config: OverdocsConfig): Required<HubSettings> {
  return { sources: config.sources, projects: config.projects ?? [], llm: config.llm ?? null };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Checks a body sent by the page and returns the config it would make; throws with a message for people. */
export function checkSettings(config: OverdocsConfig, body: unknown): { settings: HubSettings; config: OverdocsConfig } {
  if (!isObject(body)) throw new Error('Settings must be an object.');
  const { sources, projects, llm } = body;
  const strings = (o: Record<string, unknown>, keys: string[]) => keys.every((k) => o[k] === undefined || typeof o[k] === 'string');
  if (!Array.isArray(sources) || !sources.every((s) => isObject(s) && typeof s.slug === 'string' && strings(s, ['label', 'local', 'github', 'gitlab', 'azure', 'branch']))) {
    throw new Error('sources must be a list of repos, each with a slug.');
  }
  const slugList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
  if (!Array.isArray(projects) || !projects.every((p) => isObject(p) && typeof p.slug === 'string' && strings(p, ['label', 'description']) && slugList(p.sources))) {
    throw new Error('projects must be a list of groups, each with a slug and a list of repos.');
  }
  if (llm !== null && !(isObject(llm) && typeof llm.baseUrl === 'string' && typeof llm.model === 'string' && strings(llm, ['apiKeyEnv', 'reasoningEffort']))) {
    throw new Error('The model needs a base URL and a name, or none at all.');
  }
  const settings = { sources: (sources as unknown as SourceConfig[]).map(editable), projects, llm } as unknown as HubSettings;
  const merged = applySettings(config, settings);
  resolveConfig(merged);
  return { settings, config: merged };
}
