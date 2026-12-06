import { describe, expect, it } from 'vitest';
import type { OverdocsConfig } from './config.ts';
import { applySettings, checkSettings, settingsOf } from './settings.ts';

const config: OverdocsConfig = {
  title: 'Hub',
  sources: [
    { slug: 'api', local: '../api', include: ['docs/**/*.md'] },
    { slug: 'web', local: '../web' },
  ],
  projects: [{ slug: 'shop', sources: ['api', 'web'] }],
  llm: { baseUrl: 'http://localhost:11434/v1', model: 'm' },
};

describe('applySettings', () => {
  it('replaces only the lists the settings hold', () => {
    const merged = applySettings(config, { projects: [] });
    expect(merged.sources).toBe(config.sources);
    expect(merged.projects).toEqual([]);
    expect(merged.llm).toBe(config.llm);
    expect(merged.title).toBe('Hub');
  });

  it('removes the model with null', () => {
    expect(applySettings(config, { llm: null }).llm).toBeUndefined();
    expect(applySettings(config, undefined)).toBe(config);
  });
});

describe('checkSettings', () => {
  const valid = { ...settingsOf(config), sources: [...config.sources].reverse() };

  it('saves only the fields the page edits and keeps the other options from the config', () => {
    const { settings, config: merged } = checkSettings(config, valid);
    expect(settings.sources).toEqual([
      { slug: 'web', local: '../web' },
      { slug: 'api', local: '../api' },
    ]);
    expect(merged.sources[1]?.include).toEqual(['docs/**/*.md']);
  });

  it('lets a repo move from a folder to GitHub', () => {
    const merged = applySettings(config, { sources: [{ slug: 'api', github: 'org/api' }] });
    expect(merged.sources).toEqual([{ slug: 'api', github: 'org/api', include: ['docs/**/*.md'] }]);
  });

  it('lets the page clear a label or branch the config sets, and ignores other options in the settings', () => {
    const labelled = { ...config, sources: [{ slug: 'api', local: '../api', label: 'API', branch: 'dev', include: ['a.md'] }] };
    const merged = applySettings(labelled, { sources: [{ slug: 'api', local: '../api', include: ['old.md'] }] });
    expect(merged.sources).toEqual([{ slug: 'api', local: '../api', include: ['a.md'] }]);
  });

  it('refuses malformed bodies and configs that do not resolve', () => {
    expect(() => checkSettings(config, [])).toThrow(/object/);
    expect(() => checkSettings(config, { ...valid, sources: [{ local: '../x' }] })).toThrow(/slug/);
    expect(() => checkSettings(config, { ...valid, projects: [{ slug: 'p', sources: 'api' }] })).toThrow(/list of repos/);
    expect(() => checkSettings(config, { ...valid, llm: { model: 'm' } })).toThrow(/base URL/);
    expect(() => checkSettings(config, { ...valid, projects: [{ slug: 'p', sources: ['nope'] }] })).toThrow(/unknown sources: nope/);
    expect(() => checkSettings(config, { ...valid, sources: [{ slug: 'a' }] })).toThrow(/exactly one of local, github, gitlab or azure/);
  });
});
