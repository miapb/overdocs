// Reads the hub like a build does and fails when a repo cannot be read, a link leads nowhere, or, with
// publishReviewedOnly, an AI text is waiting for review. Meant for CI.
import { dirname, resolve } from 'node:path';
import {
  configFilePath,
  diagramNotesPath,
  loadHubConfig,
  pageSummariesPath,
  plainPagesPath,
  summariesPath,
  termSuggestionsPath,
} from '../build/config-file.ts';
import { loadContent } from '../build/vite-plugin.ts';

export async function checkCommand(args: string[]): Promise<void> {
  const strict = args.includes('--strict');
  const file = configFilePath();
  const config = await loadHubConfig(file);

  let content: Awaited<ReturnType<typeof loadContent>>;
  try {
    content = await loadContent(config, {
      configDir: dirname(file),
      cacheDir: resolve('node_modules/.cache/overdocs'),
      token: process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN,
      gitlabToken: process.env.GITLAB_TOKEN,
      azureToken: process.env.AZURE_DEVOPS_TOKEN ?? process.env.AZURE_DEVOPS_EXT_PAT,
      summaries: summariesPath(file),
      pageSummaries: pageSummariesPath(file),
      plainPages: plainPagesPath(file),
      termSuggestions: termSuggestionsPath(file),
      diagramNotes: diagramNotesPath(file),
      reviewedOnly: config.publishReviewedOnly === true,
    });
  } catch (e) {
    console.error(`✗ Could not read the hub: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }

  console.log(`${file}: ${content.site.sources.length} repos, ${Object.keys(content.site.pages).length} pages`);

  const broken = content.warnings.filter((w) => w.brokenLink);
  const other = content.warnings.filter((w) => !w.brokenLink);
  const unreviewed = config.publishReviewedOnly ? content.generated.filter((g) => !g.reviewed || g.stale) : [];

  const list = (title: string, lines: string[], fails: boolean) => {
    if (!lines.length) return;
    console.log(`${fails ? '✗' : '!'} ${title} (${lines.length})`);
    for (const line of lines) console.log(`  ${line}`);
  };
  list('Links that lead nowhere', broken.map((w) => `${w.source}/${w.file}: ${w.brokenLink}`), true);
  list('AI texts not reviewed, so left out of the site', unreviewed.map((g) => `${g.kind}: ${g.title}${g.stale ? ' (changed since review)' : ''}`), true);
  list('Other warnings', other.map((w) => `${w.source}/${w.file}: ${w.message}`), strict);

  const failed = broken.length + unreviewed.length + (strict ? other.length : 0);
  if (failed) {
    console.log(`✗ ${failed} problem${failed === 1 ? '' : 's'}.`);
    process.exit(1);
  }
  console.log('✓ All good.');
}
