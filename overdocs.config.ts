import { defineConfig } from './src/core/config.ts';

// Sample config that reads the two example repos in this folder.
// Copy it to overdocs.config.local.ts (git-ignored) and point `local` at your own repos.
export default defineConfig({
  title: 'Sample shop docs',
  // Readers bring their own model and key; see Ask the docs in docs/guide.md.
  ask: true,
  defaultLanguage: 'en',
  // The default readers, plus the exports of the TypeScript client.
  facts: ['packages', 'openapi', 'compose', 'workflows', 'ts-exports'],
  sources: [
    {
      slug: 'shop-api',
      label: 'Shop API',
      local: './examples/shop-api',
      repoUrl: 'https://github.com/example/shop-api',
    },
    { slug: 'shop-web', label: 'Web shop', local: './examples/shop-web', icon: 'docs/icon.svg' },
  ],
  projects: [
    {
      slug: 'shop',
      label: 'Shop',
      description: 'The sample web shop: the storefront and the order service behind it.',
      sources: ['shop-api', 'shop-web'],
    },
  ],
});
