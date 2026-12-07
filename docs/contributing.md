# Working on Overdocs

## Getting started

Needs Node 22.18 or newer.

```sh
npm install
npm run dev
```

This serves the sample hub built from the two example repos in `examples/`. The hub commands in
[Set up and run a hub](guide.md#commands) work here too; these are for working on Overdocs itself:

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | Biome |
| `npm run lint:package` | Checks what the two npm packages ship |
| `npm run smoke -- <url>` | Clicks through the sample site in a browser (start `npm run dev` with the sample config first) |
| `npm run screenshots -- <url> <out dir> <route[@lang]>...` | Screenshots of pages |
| `npm run build:lib` | Compiles the CLI and build code to `lib/` for the npm package (`npm pack` runs it) |

The browser scripts use Playwright's Chromium, or the installed Chrome when that is not downloaded. Before a pull
request, run the checks that CI runs too:

```sh
npm run typecheck
npm run lint
npm test
npm run smoke -- http://localhost:5173
```

`npm run lint` is [Biome](https://biomejs.dev/) with its recommended rules, minus a few that clash with how the
code is written (see `biome.json`). CI also runs `npm run lint:package`, which checks what the two npm packages
ship, and actionlint on the workflows.

A change that people running a hub can see also updates the guide (`docs/`) and adds a line under Unreleased in
`CHANGELOG.md`.

The smoke test clicks through the sample hub, so it needs `npm run dev` running with the sample config
(`OVERDOCS_CONFIG=overdocs.config.ts` when you also have an `overdocs.config.local.ts`). It needs a git clone, not
a downloaded ZIP, because it checks the page dates that come from git history, and it uses Chrome or Playwright's
Chromium (`npx playwright install chromium`).

`npm run check` fails on the sample hub on purpose: `examples/shop-web/docs/faq.md` links to a page that is not
there, so the dead-link warning can be seen.

## Layout

- `src/core/`: pure TypeScript, no file system: config, paths and language variants, Markdown reading, link
  fixing, site building, search entries. Keep adapters and UI out of it.
- `src/build/`: the local-folder, GitHub, GitLab and Azure DevOps adapters, and the Vite plugin that serves and
  emits the content.
- `src/cli/`: the `overdocs` command.
- `src/app/`: the React app.
- `packages/create-overdocs/`: the starter that makes a hub repo.
- `examples/`: the two sample repos the smoke test reads.

## Publishing this repo

Overdocs is meant to go public from a fresh repo, so no earlier commit has to be checked.

| Command | What it does |
|---|---|
| `node scripts/export-public.mjs <folder> [ref]` | Copies the committed tree into an empty folder outside this repo, without `.claude/`, `test-results/`, `screenshots/`, `dist/`, local configs and their generated JSON, then scans the copy |
| `node scripts/scan.mjs [folder]` | Looks for tokens and keys, personal home paths, internal host names and private terms |
| `node scripts/licenses.mjs [--all]` | Licence of every package used at run time; fails on one not on the allowed list |

Private terms, such as an employer's or a customer's name, never go in the repo: put them in `.scan-terms.local`
(one per line, git-ignored) or `OVERDOCS_SCAN_TERMS` (comma-separated). CI reads them from the `SCAN_TERMS`
repository secret, and also scans the whole history with gitleaks. Third-party notices are in `NOTICE`.

## Releasing to npm

Both packages share one version, and the starter installs `overdocs` at its own version.

1. On `dev`, raise `version` in `package.json` and `packages/create-overdocs/package.json`, and in
   `CHANGELOG.md` rename Unreleased to the version with today's date and start an empty Unreleased.
2. Move `main` to that commit and wait for CI to pass.
3. Tag it and push the tag: `git tag v0.2.0 main` and `git push origin v0.2.0`.
4. The Release workflow checks that the tag, both versions and the changelog agree, runs the tests, and stages
   both packages on npm through trusted publishing, so no npm token is stored anywhere. It also makes a GitHub
   release with the changelog section as notes.
5. Approve both staged packages on npmjs.com (Staged Packages) or with `npm stage approve <id>`. Only then are they
   installable.

Trusted publishing is set up once per package on npmjs.com, under Settings → Trusted publishing: GitHub Actions,
repository `miapb/overdocs`, workflow `release.yml`.
