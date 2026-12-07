# Overdocs

Your docs already exist, spread over a dozen repos. Overdocs turns them into one site without moving a file,
rewriting them in another format or running a portal. Developers read the docs as written; everyone else gets an
Overview with short summaries, a glossary and diagrams of how the systems connect. No server, no account, no AI
required.

> **Early version (0.x).** It works, but expect rough edges and changes between versions. Issues and ideas are
> welcome.

![A page in Overdocs: the sidebar lists two repos, and the page shows its owner, when it last changed and a Mermaid diagram](docs/images/page.png)

## Try it

**[Open the demo](https://miapb.github.io/overdocs/)**: these docs, next to two small repos of a made-up web shop
from `examples/`.

## Start your own hub

Needs Node 22.18 or newer.

```sh
npm create overdocs@latest my-docs
cd my-docs
npm install
npm run dev
```

It asks for a title, your repos (GitHub, GitLab, Azure DevOps or local folders) and where to publish (GitHub Pages,
Azure Static Web Apps or Docker), and makes a small hub repo: the config and a workflow or Dockerfile that builds the
site. The README it writes lists the last steps for your host. See [Set up and run a hub](docs/guide.md) for the
config.

The repos are listed in `overdocs.config.ts`. While `npm run dev` runs, **Edit hub** at the bottom of the sidebar
adds, groups and orders them for you and saves them next to the config; commit that file and the published site
follows.

![The Edit hub page: the hub's repos, each with a name, URL name, folder and branch](docs/images/edit-hub.png)

To run the sample hub from this repo instead, clone it and run `npm install` and `npm run dev`.

## What you get

- **One site for many repos.** Each repo keeps its own Markdown; Overdocs reads it at build time, gives each repo a
  sidebar group, fixes links between its files and renders Mermaid diagrams. Search covers every repo.
- **Two ways to read.** Developer shows the page as written. Overview folds code and long sections away and lists
  the glossary words each page uses, for managers, testers and new starters.
- **Projects from the code.** Group repos into a project and get a page with an architecture diagram drawn from
  their package, OpenAPI and compose files, and Airflow DAGs if you turn them on.
- **Knowing what is out of date.** Each page shows its owner (from CODEOWNERS) and when it last changed. What
  changed lists recent edits, and Doc gaps lists services nobody wrote about, dead links and old pages.
- **AI only if you want it.** Summaries, plain-language pages and Ask the docs work with OpenAI-compatible APIs or
  a local model, and Ask also with Claude. AI text is labelled, can wait for review before it is published, and
  stays yours.
- **A static site.** The output is plain files: host it anywhere, behind your own sign-in if the docs are private.

![The project page in Overview: two repos with their summaries and what their code declares](docs/images/project.png)

## How it compares

| | Many repos in one site | Writes in | Runs as |
|---|---|---|---|
| **Overdocs** | Built in: GitHub, GitLab, Azure DevOps, local folders | Markdown | Static files |
| Docusaurus, VitePress, Starlight | One repo per site, unless a plugin pulls in more | Markdown, with MDX or Vue components | Static files |
| Antora | Built in | AsciiDoc only | Static files |
| Backstage TechDocs | Docs from many repos, shown per catalog entry | Markdown (MkDocs) | A Backstage portal you run |
| Mintlify, GitBook | Depends on the plan | Markdown or MDX | Hosted service |

Pick one of the others when you have one repo, need MDX components or already run Backstage.

## Documentation

- [Set up and run a hub](docs/guide.md): config, private repos, code facts, glossary, summaries, Ask, commands
- [Deploy a hub](docs/deploy.md) and [Protect your site](docs/protect-your-site.md)
- [Working on Overdocs](docs/contributing.md)

## Licence

Apache-2.0, see [LICENSE](LICENSE). Third-party notices, such as for Mermaid, elkjs and the fonts, are in
[NOTICE](NOTICE). Text that an LLM writes for your hub belongs to you; Overdocs claims nothing over it.
