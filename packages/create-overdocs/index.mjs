#!/usr/bin/env node
// Makes a hub repo: a config that lists the repos, a package.json with Overdocs, and a workflow that publishes it.
// Usage: npm create overdocs@latest [folder] [-- --yes]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'));
const args = process.argv.slice(2);
const yes = args.includes('--yes') || args.includes('-y');
const named = args.find((a) => !a.startsWith('-'));
// Git Bash's mintty is no TTY for Node, so say why nothing is asked.
if (!yes && !process.stdin.isTTY) console.log('No terminal to ask in, so using the defaults.');

const DEPLOYS = {
  pages: 'GitHub Pages',
  azure: 'Azure Static Web Apps',
  docker: 'Docker image (nginx)',
  none: 'Nothing yet',
};

const rl = yes || !process.stdin.isTTY ? undefined : createInterface({ input: process.stdin, output: process.stdout });
const ask = async (question, fallback) => {
  if (!rl) return fallback;
  const answer = (await rl.question(`${question} (${fallback}): `)).trim();
  return answer || fallback;
};

const folder = resolve(named ?? (await ask('Folder for the hub', 'our-docs')));
if (existsSync(folder) && readdirSync(folder).length) {
  console.error(`${folder} is not empty.`);
  process.exit(1);
}
const title = await ask('Title of the site', 'Our docs');
if (rl) console.log('Repos: owner/name for GitHub, gitlab:group/name, azure:org/project/repo, or a folder such as ../api.');
const repoList = await ask('Repos, comma-separated', '.');
const deployKeys = Object.keys(DEPLOYS);
if (rl) for (const [i, k] of deployKeys.entries()) console.log(`  ${i + 1}. ${DEPLOYS[k]}`);
const deployAnswer = (await ask('Publish with', '1')).toLowerCase();
const deploy = deployKeys[Number(deployAnswer) - 1] ?? (deployKeys.includes(deployAnswer) ? deployAnswer : 'pages');
rl?.close();

const slugify = (name) => name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');

function sourceOf(spec) {
  const [kind, path] = spec.includes(':') && !/^[A-Za-z]:[\\/]/.test(spec) ? spec.split(/:(.*)/s) : ['', spec];
  const name = path === '.' ? basename(folder) : basename(path.replace(/[\\/]+$/, ''));
  const slug = slugify(name) || 'docs';
  if (kind === 'gitlab') return { slug, gitlab: path };
  if (kind === 'azure') return { slug, azure: path };
  if (kind) {
    console.error(`Unknown kind "${kind}" in ${spec}: use owner/name, gitlab:, azure: or a folder.`);
    process.exit(1);
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(path) && !path.startsWith('.')) return { slug, github: path };
  return { slug, local: path.replaceAll('\\', '/') };
}

const sources = [];
for (const spec of repoList.split(',').map((s) => s.trim()).filter(Boolean)) {
  const source = sourceOf(spec);
  const base = source.slug;
  // Two repos with the same name still need their own address.
  for (let n = 2; sources.some((s) => s.slug === source.slug); n++) source.slug = `${base}-${n}`;
  sources.push(source);
}

const literal = (value) => `'${String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const sourceLines = sources.map((s) => `    { ${Object.entries(s).map(([k, v]) => `${k}: ${literal(v)}`).join(', ')} },`);
const config = `import { defineConfig } from 'overdocs';

export default defineConfig({
  title: ${literal(title)},
  sources: [
${sourceLines.join('\n')}
  ],
});
`;

const DEPLOY_TEXT = {
  pages:
    '`.github/workflows/docs.yml` checks and builds the site on every push and every night, and publishes it to\n' +
    'GitHub Pages. Turn on Pages for this repo with "GitHub Actions" as the source.',
  azure:
    '`.github/workflows/azure-static-web-apps.yml` builds the site and deploys it to Azure Static Web Apps. Create the\n' +
    'Static Web App with "Other" as the deployment source and add its deployment token as the\n' +
    '`AZURE_STATIC_WEB_APPS_API_TOKEN` repository secret. `staticwebapp.config.json` sets the routing and headers.',
  docker:
    '`docker build -t docs .` builds the site and an nginx image that serves it on port 80, with a Content Security\n' +
    'Policy in `nginx.conf`. Rebuild the image to pick up changes in the repos.',
  none: 'Run `npm run build` and serve `dist/` with any web server that sends unknown paths to `index.html`.',
};

mkdirSync(folder, { recursive: true });
cpSync(join(here, 'template'), folder, { recursive: true });
renameSync(join(folder, 'gitignore'), join(folder, '.gitignore'));
const drop = {
  pages: ['.github/workflows/azure-static-web-apps.yml', 'staticwebapp.config.json', 'Dockerfile', '.dockerignore', 'nginx.conf'],
  azure: ['.github/workflows/docs.yml', 'Dockerfile', '.dockerignore', 'nginx.conf'],
  docker: ['.github', 'staticwebapp.config.json'],
  none: ['.github', 'staticwebapp.config.json', 'Dockerfile', '.dockerignore', 'nginx.conf'],
}[deploy];
for (const file of drop) rmSync(join(folder, file), { recursive: true, force: true });

const readme = join(folder, 'README.md');
writeFileSync(readme, readFileSync(readme, 'utf8').replace('{{title}}', () => title).replace('{{deploy}}', DEPLOY_TEXT[deploy]));
writeFileSync(join(folder, 'overdocs.config.ts'), config);
const pkg = {
  name: slugify(basename(folder)) || 'docs',
  private: true,
  type: 'module',
  scripts: { dev: 'overdocs dev', build: 'overdocs build', preview: 'overdocs preview', check: 'overdocs check', summarize: 'overdocs summarize' },
  dependencies: { overdocs: `^${version}` },
};
writeFileSync(join(folder, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);

console.log(`\nMade ${folder} with ${sources.length} repo${sources.length === 1 ? '' : 's'}, published with ${DEPLOYS[deploy]}.`);
console.log(`Next:\n  cd ${named ?? basename(folder)}\n  npm install\n  npm run dev`);
