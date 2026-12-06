import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { OverdocsConfig } from '../core/config.ts';
import { type HubSettings, applySettings } from '../core/settings.ts';

/** OVERDOCS_CONFIG, else the git-ignored local config, else the sample. */
export function configFilePath(): string {
  return resolve(
    process.env.OVERDOCS_CONFIG ?? (existsSync('overdocs.config.local.ts') ? 'overdocs.config.local.ts' : 'overdocs.config.ts'),
  );
}

export async function loadConfigFile(file: string): Promise<OverdocsConfig> {
  // Node caches imports; the query makes a restarted dev server read the edited config (not files it imports).
  const url = `${pathToFileURL(file).href}?mtime=${(await stat(file)).mtimeMs}`;
  return ((await import(url)) as { default: OverdocsConfig }).default;
}

const besideConfig = (configFile: string, suffix: string) => configFile.replace(/\.[cm]?[jt]s$/, '') + suffix;

/** Summaries live next to their config: overdocs.config.local.ts → overdocs.config.local.summaries.json. */
export const summariesPath = (configFile: string) => besideConfig(configFile, '.summaries.json');

/** Page summaries, kept apart because there are many more of them. */
export const pageSummariesPath = (configFile: string) => besideConfig(configFile, '.page-summaries.json');

/** Plain-language versions of pages, for the Overview mode. */
export const plainPagesPath = (configFile: string) => besideConfig(configFile, '.plain-pages.json');

/** Explanations of glossary terms no repo defines. */
export const termSuggestionsPath = (configFile: string) => besideConfig(configFile, '.glossary.json');

/** Walkthroughs of the project diagrams. */
export const diagramNotesPath = (configFile: string) => besideConfig(configFile, '.diagram-notes.json');

/** What the Edit hub page saves: overdocs.config.local.ts → overdocs.config.local.settings.json. */
export const settingsPath = (configFile: string) => besideConfig(configFile, '.settings.json');

export async function readSettings(file: string): Promise<HubSettings | undefined> {
  const text = await readFile(file, 'utf8').catch(() => undefined);
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as HubSettings;
  } catch (e) {
    throw new Error(`${file} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The config file with the Edit hub page's settings applied. */
export async function loadHubConfig(configFile: string): Promise<OverdocsConfig> {
  return applySettings(await loadConfigFile(configFile), await readSettings(settingsPath(configFile)));
}
