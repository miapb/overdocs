# Security

## Reporting a problem

Please don't open a public issue for a security problem. Report it privately through
**Security → Report a vulnerability** on the GitHub repository, with the steps to reproduce it. You should get an
answer within a week.

## What Overdocs does to keep a site safe

- **Markdown from the source repos is untrusted.** Raw HTML in it goes through `rehype-sanitize` with GitHub's
  rules, and Mermaid runs with `securityLevel: 'strict'`. Answers and summaries a language model writes are shown
  as text; plain-language pages it writes go through the same sanitising as other Markdown.
- **The built site holds no token.** Tokens for private repos are read from the environment while building and
  are only sent to the repo hosts the config names.
- **Ask the docs runs in the reader's browser** with the reader's own key. The key stays in that browser: for the
  tab only, unless the reader ticks to keep it. Hubs that share one origin, such as several sites under
  `<user>.github.io`, share that storage, so readers should not keep a key there.
- **Headers.** The Docker and Azure Static Web Apps recipes send a Content Security Policy. GitHub Pages cannot,
  so there the sanitising above is the only protection. See [Deploy a hub](docs/deploy.md) and
  [Protect your site](docs/protect-your-site.md).

Only the latest release gets security fixes.
