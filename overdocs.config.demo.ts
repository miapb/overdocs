import { defineConfig } from './src/core/config.ts';

// The public demo: Overdocs' own docs next to the sample shop. Built by .github/workflows/demo.yml.
export default defineConfig({
  title: 'Overdocs demo',
  ask: true,
  defaultLanguage: 'en',
  facts: ['packages', 'openapi', 'compose', 'workflows', 'ts-exports'],
  sources: [
    {
      slug: 'overdocs',
      label: 'Overdocs',
      local: '.',
      repoUrl: 'https://github.com/miapb/overdocs',
      include: ['README.md', 'SECURITY.md', 'docs/**/*.md'],
      codeFiles: false,
    },
    { slug: 'shop-api', label: 'Shop API', local: './examples/shop-api' },
    { slug: 'shop-web', label: 'Web shop', local: './examples/shop-web', icon: 'docs/icon.svg' },
  ],
  projects: [
    {
      slug: 'docs',
      label: 'Overdocs',
      description: 'How to set up, run and deploy a hub, in Overdocs itself.',
      sources: ['overdocs'],
    },
    {
      slug: 'shop',
      label: 'Sample shop',
      description: 'A made-up web shop: the storefront and the order service behind it.',
      sources: ['shop-api', 'shop-web'],
    },
  ],
});
