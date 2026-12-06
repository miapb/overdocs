// Writes LLM text that the site then shows: one summary per project into <config>.summaries.json, with --pages
// one per page without a summary of its own into <config>.page-summaries.json, and with --glossary an explanation
// of each abbreviation no glossary defines into <config>.glossary.json, and with --diagrams a walkthrough of each
// project diagram into <config>.diagram-notes.json, and with --plain a plain-language version of each page into
// <config>.plain-pages.json.
// --force asks again for unchanged text, except text a person approved on the Review page.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { configFilePath, diagramNotesPath, loadHubConfig, pageSummariesPath, plainPagesPath, summariesPath, termSuggestionsPath } from '../build/config-file.ts';
import { DIAGRAM_SYSTEM, PAGE_SYSTEM, PLAIN_SYSTEM, promptHash, summarize, summaryPrompt, TERM_SYSTEM, type TermSummary } from '../build/summarize.ts';
import { diagramInputs, loadContent, pageInputs, plainInputs, projectInput, termInputs } from '../build/vite-plugin.ts';
import { resolveConfig } from '../core/config.ts';

export async function summarizeCommand(args: string[]): Promise<void> {
  const force = args.includes('--force');
  const glossary = args.includes('--glossary');
  const diagrams = args.includes('--diagrams');
  const plain = args.includes('--plain');
  const pages = args.includes('--pages') || glossary || plain;
  const only = args.filter((a) => !a.startsWith('--'));

  const file = configFilePath();
  const userConfig = await loadHubConfig(file);
  const config = resolveConfig(userConfig);
  const llm = config.llm;
  if (!llm) {
    console.error(`Add llm: { baseUrl, model } to ${file} to write summaries.`);
    process.exit(1);
  }
  if (!pages && config.projects.length === 0) {
    console.error(`There are no projects in ${file}; add projects: [{ slug, sources }] first.`);
    process.exit(1);
  }
  const known = (slug: string) => config.projects.some((p) => p.slug === slug) || (pages && config.sources.some((s) => s.slug === slug));
  const unknown = only.filter((slug) => !known(slug));
  if (unknown.length) {
    console.error(`No ${pages ? 'project or repo' : 'project'} called ${unknown.join(', ')}.`);
    process.exit(1);
  }

  const out = diagrams ? diagramNotesPath(file) : glossary ? termSuggestionsPath(file) : plain ? plainPagesPath(file) : pages ? pageSummariesPath(file) : summariesPath(file);
  const summaries = JSON.parse(await readFile(out, 'utf8').catch(() => '{}')) as Record<string, TermSummary>;
  const content = await loadContent(userConfig, {
    configDir: dirname(file),
    cacheDir: resolve('node_modules/.cache/overdocs'),
    token: process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN,
    gitlabToken: process.env.GITLAB_TOKEN,
    azureToken: process.env.AZURE_DEVOPS_TOKEN ?? process.env.AZURE_DEVOPS_EXT_PAT,
  });

  const repos = [...new Set(only.flatMap((slug) => config.projects.find((p) => p.slug === slug)?.sources ?? [slug]))];
  const jobs = diagrams
    ? diagramInputs(content)
        .filter(({ project }) => !only.length || only.includes(project))
        .map(({ key, prompt }) => ({ key, prompt, system: DIAGRAM_SYSTEM }))
    : glossary
    ? // Only the named repos' pages go into the prompts, and the saved repos let the site rebuild the same prompts.
      termInputs(content, repos).map(({ key, prompt }) => ({ key, prompt, system: TERM_SYSTEM }))
    : pages
    ? (plain ? plainInputs : pageInputs)(content)
        .filter(({ key }) => !repos.length || repos.includes(key.slice(0, key.indexOf('/'))))
        .map(({ key, prompt }) => ({ key, prompt, system: plain ? PLAIN_SYSTEM : PAGE_SYSTEM }))
    : await Promise.all(
        config.projects
          .filter((p) => !only.length || only.includes(p.slug))
          .map(async (p) => ({ key: p.slug, prompt: summaryPrompt(await projectInput(content, p)), system: undefined })),
      );

  let done = 0;
  for (const { key, prompt, system } of jobs) {
    const hash = promptHash(llm.model, prompt, system);
    const saved = summaries[key];
    if (saved?.hash === hash && (!force || saved.reviewed)) {
      console.log(`${key}: ${saved.reviewed ? 'reviewed, kept' : 'unchanged'}`);
      continue;
    }
    console.log(`${key}: asking ${llm.model} (${Math.round(prompt.length / 1000)}k characters)…`);
    const started = Date.now();
    const text = await summarize(llm, prompt, fetch, system);
    summaries[key] = { hash, model: llm.model, text, generatedAt: new Date().toISOString(), ...(glossary && repos.length && { repos }) };
    // Written after each one, so a long run that stops keeps what it did.
    await writeFile(out, `${JSON.stringify(summaries, null, 2)}\n`);
    console.log(`${key}: done in ${Math.round((Date.now() - started) / 1000)} s (${++done} written)`);
  }
}
