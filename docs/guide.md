# Set up and run a hub

How to point Overdocs at your repos, what it builds from them, and the commands. For a first look, see the
[README](../README.md).

## Start a hub

A hub is a small repo of your own: a config that lists your repos, and Overdocs installed from npm. You don't
clone or fork Overdocs. Needs Node 22.18 or newer.

1. In any folder, run `npm create overdocs@latest our-docs`. It asks for a title, your repos (`owner/name` for
   GitHub, `gitlab:group/name`, `azure:org/project/repo` or a folder) and where to publish (GitHub Pages, Azure
   Static Web Apps, Docker or nothing yet). It writes the folder `our-docs` with `overdocs.config.ts`,
   `package.json`, a README and the files for that host.
2. In `our-docs`, run `npm install` and `npm run dev`, and open the address it prints.
3. Add, group and order repos on the [Edit hub page](#edit-hub-page), or in `overdocs.config.ts`.
4. Push `our-docs` to a new GitHub repo, and follow the last steps in its README. See [Deploy a hub](deploy.md)
   and [Protect your site](protect-your-site.md).
5. To upgrade, run `npm install overdocs@latest` in the hub. [CHANGELOG.md](../CHANGELOG.md) says what changed.

## Your repos

The hub's `overdocs.config.ts` lists the repos:

```ts
import { defineConfig } from 'overdocs';

export default defineConfig({
  title: 'Our project',
  defaultLanguage: 'en',
  sources: [
    { slug: 'api', label: 'API', github: 'org/api' },
    { slug: 'web', label: 'Web app', gitlab: 'org/web', include: ['*.md', 'docs/**/*.md'] },
    { slug: 'infra', label: 'Infrastructure', github: 'org/infra', branch: 'dev' },
    { slug: 'notes', label: 'Notes', local: '../notes', repoUrl: 'https://github.com/org/notes' },
  ],
});
```

`slug` is the repo's name in the site's addresses and `label` the name readers see. A repo comes from GitHub,
GitLab, Azure DevOps (see below) or, with `local`, a folder relative to the config file. A local folder is read as
it is on disk, so it suits trying things out; the published site reads repos from their host.

### Edit hub page

With `npm run dev`, **Edit hub** at the bottom of the sidebar opens a page where you add a folder, a GitHub
repo, a GitLab project or an Azure DevOps repo, put repos into groups, drag them into order and set the model
for summaries. It saves to `overdocs.config.settings.json` next to the config, and the site reloads. Commit that
file: the build reads it too, so the published site gets the same repos.

The repos, groups and model in that file replace the ones in the config. Other options on a repo, such as
`include` or `repoUrl`, stay in the config and are matched by the repo's URL name, so renaming it there or on the
page drops them. Delete the file to go back to the config alone. The page only answers the dev server's own pages
opened on localhost and is not part of a built site.

### GitHub repos

A source with `github: 'owner/name'` is read from the branch in `branch` (default `main`). The hub downloads one
archive per repo and keeps it in `node_modules/.cache/overdocs`, so a rebuild only downloads repos whose branch
has a new commit.

For private repos, set `GITHUB_TOKEN` (or `GH_TOKEN`) to a fine-grained token with read-only access to
**Contents** on those repos. Without a token, public repos work up to GitHub's limit of 60 requests an hour.

### GitLab projects

A source with `gitlab: 'group/name'` (subgroups allowed, such as `group/team/name`) is read the same way, from
gitlab.com. For a self-hosted GitLab, add `gitlabUrl: 'https://git.example.com'`. For private projects, set
`GITLAB_TOKEN` to a token with the `read_api` scope. The token is sent to every GitLab the config names, so don't
mix projects from gitlab.com and a self-hosted GitLab while it is set. The Edit hub page adds projects from
gitlab.com; set `gitlabUrl` in the config for a self-hosted one.

Links to files, edits and commits use GitLab's layout (`/-/blob/…`). For a local folder whose `repoUrl` is on a
GitLab without "gitlab" in its address, set `repoHost: 'gitlab'`.

### Azure DevOps repos

A source with `azure: 'organization/project/repo'` is read from dev.azure.com; project and repo names may have
spaces. For Azure DevOps Server, add `azureUrl` with the address up to the collection, such as
`https://devops.example.com/tfs`, and give the collection as the organization. For private repos, set
`AZURE_DEVOPS_TOKEN` (or `AZURE_DEVOPS_EXT_PAT`, which the Azure CLI uses) to a personal access token with
**Code (Read)**.

Azure DevOps has no web address for its editor, so "Edit this page" opens the file, where its Edit button is.
A local folder whose `repoUrl` has `/_git/` in it gets Azure DevOps links.

### Earlier releases

List git tags (or branches) in `versions`, newest first, to keep the docs of earlier releases readable:

```ts
{ slug: 'api', local: '../api', versions: ['v2.0.0', 'v1.4.0'] }
```

Each page then gets a version picker, and a release's pages live under `/api@v1.4.0/…` with a note that links back
to the current docs. A local folder is read with `git archive`, so the tags must be in that clone; GitHub, GitLab
and Azure DevOps repos are read at the tag like a branch. A release only shows its pages: search, What changed,
the glossary, code facts and Ask the docs stay with the current docs. A tag that cannot be read is left out with a
warning.

| Option | Where | What it does |
| --- | --- | --- |
| `include` | site or source | Glob patterns of files to read. Default: `README*.md`, `**/README*.md`, `docs/**/*.md`, `CHANGELOG*.md` |
| `exclude` | site or source | Added to the default exclude list (`node_modules`, build output, virtual envs, agent files such as `CLAUDE.md`). Dot folders are always skipped |
| `languages` | site | `'auto'` (default) treats `name.nb.md` as a translation when `name.md` or another translation exists. A list such as `['en', 'nb', 'nn']` accepts only those codes |
| `defaultLanguage` / `language` | site / source | Language of files without a language suffix |
| `repoUrl`, `branch` | source | Links to code files and to Markdown that is not in the hub go to the repo on the web, and each page gets an "Edit this page" link. Set automatically for GitHub, GitLab and Azure DevOps sources |
| `siteUrl` | source | Website the docs are also published on. Root links such as `/datasets` that are not repo files go there |
| `icon` | source | Image shown in place of the coloured initials: a path in the repo such as `docs/logo.svg`, or an `https://` URL. A path that is not found leaves the initials and a warning |
| `staleAfterDays` | site | A page not changed for this many days is marked as old (see What changed). Default 365 |
| `facts` | site | Code facts to read (see below). Default: `['packages', 'openapi', 'compose', 'workflows']`; add `'airflow'` and `'ts-exports'` |
| `codeFiles` | source | Glob patterns that replace the files the `facts` readers pick. `false` reads none |
| `versions` | source | Git tags or branches of earlier releases whose docs stay readable, newest first (see Earlier releases) |
| `projects` | site | Groups of sources that make up one system: `{ slug, label, description, sources: ['api', 'web'] }`. A source can be in more than one |

## How pages are made

- A page's title is the front matter `title`, else the first `#` heading, else the file name.
- `README.md` and `index.md` become the page for their folder; the root README is the repo's home page.
- Front matter `order` or `sidebar_position` puts a page first in its folder.
- Front matter `summary` (or `description`) is shown as an "In short" box under the page title.
- Relative links, links without `.md`, folder links and GitHub links into the same repo all point to hub
  pages, and keep their `#anchor`. Images are copied into the site. A link (not an image) to an SVG file opens
  it in the repo instead, because an SVG opened from the hub's own address could run scripts.
- A link that leads nowhere is listed when the site is built (`/_content/warnings.json`) and shown with a
  wavy underline.

## Code facts and projects

Besides Markdown, the hub reads the files most repos use to declare what they are, without running anything:
`package.json`, `pyproject.toml`, `requirements*.txt`, OpenAPI or Swagger files, compose files and GitHub
workflows. With `facts` in the config you choose these readers: `packages`, `openapi`, `compose`, `workflows`, and
two that are off by default, `airflow` for Airflow DAGs (Python files under `dags/` or named `*_dag.py`, read as
text) and `ts-exports` for what TypeScript packages export. Files over 1 MB are skipped.
Each repo gets an **About this repo** page with its packages, API endpoints, services, pipelines and
workflows, each linked to the file it came from, and the repos it uses or is used by. A repo uses another when
it depends on a package the other one publishes; private packages and names that several repos publish are
left out. The data is also at `/_content/facts.json`.

With `ts-exports`, for npm packages written in TypeScript, the page also lists what each entry point exports. The
entry points come from `exports`, `types`, `module` or `main` in `package.json`; a path in `dist/`, `lib/` or `build/`
is read from the same path under `src/` as `.ts` or `.tsx`. The hub follows `export … from` and `export *` through the
package's own files (at most 150 per entry point) and keeps each name's kind and the first sentence of its doc
comment. It reads the sources as text, without the TypeScript compiler, so a name whose declaration it can't find
shows without a kind or comment. Python docstrings are not read.

With `projects` in the config, the sidebar groups repos by project and each project gets a page with its repos,
their README intros, totals, an architecture diagram and how the repos connect. The diagram is drawn from the facts:
one box per repo with its APIs, compose services (databases and queues as cylinders) and Airflow DAGs, arrows for
the packages one repo uses from another, and dashed arrows from a DAG to the DAGs that wait for the datasets it
updates.

### Data flow

With the `airflow` reader on, Airflow datasets (assets) already say where data goes: a DAG that updates one feeds
every DAG that waits for it, also in another repo, and datasets with no producer or consumer in the hub show as inputs
and outputs. For anything else, a repo declares its data flows in an `overdocs.yml` at its root:

```yaml
reads:
  - from: Payment provider   # a repo slug or label in the hub, or any other system
    data: payment status
    how: webhook
writes:
  - to: Orders DB
    data: orders and payments
    how: SQL
```

A project page draws these flows, together with one kind it infers: a repo that uses another repo's client
package (a name with the word `client`, `sdk` or `api`) and that repo has an OpenAPI file is taken to call that API.
Inferred flows are dashed and marked, and a declared flow between the same two repos replaces them.

### LLM summaries (optional)

`npm run summarize` asks a language model for a short summary of each project and saves it next to the config
(`overdocs.config.summaries.json` for `overdocs.config.ts`); the project page shows it. The model gets the repos'
root READMEs (first 6,000 characters each), the code facts and the data flows, never source code. The build never
calls a model, and a summary whose input has changed since is marked as out of date. Any OpenAI-compatible API
works, for example a local model through [Ollama](https://ollama.com):

```ts
llm: { baseUrl: 'http://localhost:11434/v1', model: 'qwen3.5:4b', reasoningEffort: 'none' },
// a hosted API: { baseUrl: 'https://…/v1', model: '…', apiKeyEnv: 'MY_API_KEY' }
```

On a laptop without a graphics card a 4B model writes a summary in under a minute for a small project and a few
minutes for a large one. Two settings matter there: `reasoningEffort: 'none'` stops a thinking model from
spending minutes thinking first, and Ollama's context length (in its settings, or `OLLAMA_CONTEXT_LENGTH`) must
be at least 16k, or a project with several READMEs is refused as too long.

Run `npm run summarize -- <project>` for one project, and add `--force` to write it again when nothing changed.
Summaries of a git-ignored local config are git-ignored too.

`npm run summarize -- --diagrams [project]` writes a short "How to read it" walkthrough under each project's
architecture and data flow diagrams, into `overdocs.config.diagram-notes.json`. The model does not get the Mermaid
source but a list of the diagram's parts and arrows by name, because small models read Mermaid ids poorly and then
describe arrows that are not there. A note is marked as out of date when its diagram changes.

`npm run summarize -- --pages` writes an "In short" summary for each page that has no `summary` in its front
matter, into `overdocs.config.page-summaries.json`. The model gets the repo name, the page title and the page's
Markdown (first 8,000 characters), nothing else. Add project or repo slugs to do only those. A page shows the
model's name under the summary, and a note when the page has changed since. It is one request per page, so on a
laptop a large hub takes hours; the file is written after each page, and a second run skips the pages that are done.

`npm run summarize -- --plain` rewrites each page of 400 characters or more for readers who do not read code, into
`overdocs.config.plain-pages.json`. The model gets the same input as for a page summary. In **Overview** mode the
page then shows this version, with the model's name and a link to the full page. Add project or repo slugs to do
only those; it is one request per page, like `--pages`.

#### Reviewing what the model wrote

**Check AI-written texts** on the Edit hub page of `npm run dev` lists every text that summarize wrote and the site
uses, the ones not yet approved first; the Edit hub link in the sidebar shows how many are open. Correct a text in place and approve it; this saves the text with
`reviewed: true` in its file. Commit those files in the hub's repo, so corrections show up in the pull request like
any other change. Approved text is labelled "checked by a person" on the site, and `--force` does not write it again.
When its input changes, the text is marked as out of date and counts as open again; the next run of summarize
writes it anew and drops the approval. With `publishReviewedOnly: true` in the config, `npm run build` leaves out
text no one has approved, while `npm run dev` still shows it all.

## What changed

**What changed** in the sidebar lists the commits of the last 60 days that changed a page in the hub, newest
first, with links to the pages and the commits; it can show one project or repo. The home page shows the latest
five, and each page an "Updated" date. Local folders are read with `git log` (no git, no list). For GitHub repos
the hub gets the commit list from the API, which does not say which files changed, so every commit is listed. The
data is at `/_content/changes.json`.

For local folders the "Updated" date is the page's last commit however long ago (a shallow clone gives none);
for GitHub, GitLab and Azure DevOps repos it only shows for pages changed in the last 60 days. A page not changed
for `staleAfterDays` (default 365) gets an amber date and is listed under Doc gaps.

## Owners

Each page shows its owners: `owner:` or `owners:` in its front matter, else the repo's `CODEOWNERS` (in
`.github/`, the root, `docs/` or `.gitlab/`, read like GitHub does: the last matching line wins). In a repo where
some pages have owners, Doc gaps lists the pages without one.

## Glossary

**Glossary** in the sidebar lists the terms that the repos define, A to Z, each with the page it is defined on and
the pages that use it. Terms are read from pages whose file name holds `glossary`, `ordliste`, `begreper` or
`terminology`, or whose front matter has `glossary: true`, in two forms:

```md
| Term | Definition |
| --- | --- |
| **Order** (sales order) | What a customer buys in one checkout. |

- **Checkout**: the steps from the cart to a paid order.
```

A table counts when it has a term column (Term, Name, Abbreviation …) and a definition column (Definition,
Meaning, Description …), so translation tables and other tables are skipped. A term defined in more than one
repo shows each definition. A term with a capital letter after the first one, such as `API` or `OrderLine`,
matches only as written; other terms match in any case. The link is hidden when no repo has a glossary. The data
is at `/_content/glossary.json`.

For repos without a glossary, `npm run summarize -- --glossary [project or repo]` asks the model (see
[LLM summaries](#llm-summaries-optional)) to explain abbreviations such as `PSP` that two or more pages use and no
glossary defines, into `overdocs.config.glossary.json`. It reads only words in running text, not code, and skips
abbreviations every developer knows (`API`, `URL`, `JSON` …). The model gets the term and a few passages around it
from the pages of the named repos, and leaves out a term the passages don't explain. The site marks these
definitions with the model's name, and a repo's own definition of the same term replaces it.

## Doc gaps

**Doc gaps** in the sidebar lists, per repo, the Airflow DAGs, APIs, Compose services and packages that the
repo's [code facts](#code-facts-and-projects) declare but none of its pages names, links in its pages to files
that are not in the repo, old pages, and pages without an owner (see [Owners](#owners)). Packages count only in repos
with more than one, and private ones are skipped; a scoped package such as `@org/tokens` also counts as named when a
page writes `tokens`. The check matches whole names, so a page that writes a name differently (`load orders` for
`load_orders`) still shows as a gap. The link is hidden when no repo has gaps. Old and unowned pages show the first 20
per repo. The data is at `/_content/gaps.json`.

## Ask the docs (optional)

With `ask: true` in the config, **Ask** in the page toolbar opens a chat beside the page that answers questions from
the hub's pages, from the current page's project or all repos. The hub's
search picks the five pages that best match the question, and a language model the reader chooses answers from
them, linking each claim to its page. There is no server: the reader's browser calls the model with the reader's
own key, which stays in that browser (for the tab only, unless they tick to keep it). The question and those
pages go to the model's provider. Set `ask: false` on a repo to keep its pages out.

```ts
ask: { provider: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'qwen3.5:9b', reasoningEffort: 'none' },
```

The object only sets what readers see first; they can change it. In the chat's model settings, or on **Settings**
at the bottom of the sidebar, readers pick a service: Ollama on their own PC, OpenRouter's free models, Gemini's
free tier, Claude, or any other OpenAI-compatible API. Two kinds of provider work in the config:

- `anthropic`: Claude's API.
- `openai`: any OpenAI-compatible API, such as OpenAI, Gemini (`https://generativelanguage.googleapis.com/v1beta/openai`)
  or Mistral (`https://api.mistral.ai/v1`), and local ones such as Ollama and LM Studio. Ollama accepts pages on
  localhost; its `OLLAMA_ORIGINS` setting lists other sites it accepts.

The API has to accept calls from a browser. Those named here did when this was written; Azure OpenAI wants its key
in another header and is not supported.

## Reading the site

- The sidebar lists each repo with its own colour. The repo you are reading opens its page tree. Drag the edge of the
  sidebar, the outline or the Ask chat to resize it; double-click the edge to reset it. A folded sidebar keeps its
  links as icons.
- **Developer** shows the page as written. **Overview** is for readers who don't need the code: code blocks
  fold behind a "Show code" button, long sections (80 words or more under a level-2 heading, without a diagram)
  fold behind their first sentence, the file path and Copy as Markdown are hidden, and the glossary words the page
  uses are listed at its end. All of that works without an LLM. A page with a plain-language version (see `--plain`
  under [LLM summaries](#llm-summaries-optional)) shows that instead. Both choices, and the light, dark or auto theme,
  are remembered in the browser.

## For LLMs

- `/llms.txt` lists every page with its summary and a link to its Markdown source, following the
  [llms.txt](https://llmstxt.org) convention. `/llms-full.txt` holds every page in one file.
- **Copy as Markdown** on each page copies its source, ready to paste into a chat.

## Commands

Run these in the hub. `npm create overdocs` sets them up as npm scripts for the `overdocs` command.

| Command | What it does |
| --- | --- |
| `npm run dev` | Site with live reload when a local source file changes (new files need a restart), and the Edit hub page |
| `npm run build` | Static site in `dist/` |
| `npm run preview` | Serves the built site |
| `npm run check [-- --strict]` | Fails when a repo cannot be read, a link leads nowhere, or, with `publishReviewedOnly`, an AI text waits for review; `--strict` fails on every warning. For CI |
| `npm run summarize -- [project] [--force]` | LLM summary per project, see [LLM summaries](#llm-summaries-optional) |
| `npm run summarize -- --diagrams [project] [--force]` | LLM walkthrough of each project diagram |
| `npm run summarize -- --pages [project or repo] [--force]` | LLM summary per page without one |
| `npm run summarize -- --plain [project or repo] [--force]` | LLM plain-language version of each page, for Overview mode |
| `npm run summarize -- --glossary [project or repo] [--force]` | LLM explanation of abbreviations no glossary defines |

After `--`, add `--port n` to `dev` and `preview`, `--host` to `dev`, and `--out dir` to `build`, as in
`npm run dev -- --port 3000`.

## Try it from a clone

To look around without making a hub, clone this repo and run `npm install` and `npm run dev`: that serves the
sample hub built from the two example repos in `examples/`. To point the clone at your own repos, copy
`overdocs.config.ts` to `overdocs.config.local.ts` (git-ignored, used when it exists) and list them as under
[Your repos](#your-repos), but keep its import from `'./src/core/config.ts'`. Edit hub then saves to
`overdocs.config.local.settings.json`, which is git-ignored too. To pick another config file, set
`OVERDOCS_CONFIG`.
