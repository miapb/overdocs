# Working on Overdocs

## Getting started

Needs Node 22.18 or newer.

```sh
npm install
npm run dev
```

This serves the sample hub built from the two example repos in `examples/`. Before a pull request, run the checks
that CI runs too:

```sh
npm run typecheck
npm run lint
npm test
npm run smoke -- http://localhost:5173
```

`npm run lint` is [Biome](https://biomejs.dev/) with its recommended rules, minus a few that clash with how the
code is written (see `biome.json`). CI also runs `npm run lint:package`, which checks what the two npm packages
ship, and actionlint on the workflows.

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

Both packages share one version. Raise `version` in `package.json` and `packages/create-overdocs/package.json`
together (the starter installs `overdocs` at its own version), commit, then from a clean checkout of `main`:

```sh
npm ci
npm publish
cd packages/create-overdocs && npm publish
```

`npm publish` builds `lib/` first (`prepack`). Check the contents beforehand with `npm pack --dry-run`.
