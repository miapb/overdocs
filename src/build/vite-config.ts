import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import type { InlineConfig } from 'vite';
import {
  diagramNotesPath,
  loadConfigFile,
  pageSummariesPath,
  plainPagesPath,
  settingsPath,
  summariesPath,
  termSuggestionsPath,
} from './config-file.ts';
import { overdocs } from './vite-plugin.ts';

export interface HubViteOptions {
  /** Folder with index.html and src/app: this repo, or the installed package. */
  appRoot: string;
  /** The hub's config file; the files that summarize writes sit next to it. */
  configFile: string;
  /** Where the static site goes. Defaults to dist/ in the working folder. */
  outDir?: string;
}

const APP_DEPENDENCIES = [
  'hast-util-to-jsx-runtime',
  'mermaid',
  'minisearch',
  'react',
  'react-dom/client',
  'react-router',
  'react/jsx-dev-runtime',
  'react/jsx-runtime',
  'rehype-raw',
  'rehype-sanitize',
  'rehype-slug',
  'remark-frontmatter',
  'remark-gfm',
  'remark-parse',
  'remark-rehype',
  'unified',
];

export async function hubViteConfig({ appRoot, configFile, outDir = resolve('dist') }: HubViteOptions): Promise<InlineConfig> {
  const hubConfig = await loadConfigFile(configFile);
  return {
    root: appRoot,
    base: process.env.OVERDOCS_BASE ?? '/',
    resolve: {
      // Markdown is parsed in a web worker, which has no DOM; the browser build of this decoder needs one.
      alias: [
        {
          find: /^decode-named-character-reference$/,
          replacement: createRequire(resolve(appRoot, 'package.json')).resolve('decode-named-character-reference'),
        },
      ],
    },
    build: { outDir, emptyOutDir: true },
    // Vite only scans and pre-bundles imports from outside node_modules, and an installed app sits inside it;
    // without this the dev server sends CommonJS dependencies raw and the Markdown worker fails.
    optimizeDeps: { include: APP_DEPENDENCIES },
    cacheDir: resolve('node_modules/.vite'),
    plugins: [
      react(),
      overdocs({
        config: hubConfig,
        configDir: dirname(configFile),
        cacheDir: resolve('node_modules/.cache/overdocs'),
        summaries: summariesPath(configFile),
        pageSummaries: pageSummariesPath(configFile),
        plainPages: plainPagesPath(configFile),
        termSuggestions: termSuggestionsPath(configFile),
        diagramNotes: diagramNotesPath(configFile),
        settings: settingsPath(configFile),
        configFile,
      }),
    ],
  };
}
