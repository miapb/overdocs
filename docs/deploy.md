# Deploy a hub

A hub builds to static files in `dist/`, so any web server can serve it. Two things matter wherever it runs:

- **Unknown paths load the app.** The site routes in the browser, so `/api/docs/setup` must return `index.html`.
- **Repos are read while building.** Private repos need a read-only token in the build: `GITHUB_TOKEN`,
  `GITLAB_TOKEN` or `AZURE_DEVOPS_TOKEN`. The built site holds no token.

`npm create overdocs` writes the files for one of the recipes below. Each runs `overdocs check` before it builds,
so a dead link or a repo that cannot be read stops the deploy.

## GitHub Pages

`.github/workflows/docs.yml` builds on every push, every night and when a source repo asks for it, then
publishes with `actions/deploy-pages`. It:

- sets `OVERDOCS_BASE` to `/<repo>/`, because Pages serves a project site under the repo's name (leave it out for a
  custom domain or a `<owner>.github.io` repo);
- copies `index.html` to `404.html`, which Pages returns for every unknown path;
- reads private source repos with the `OVERDOCS_TOKEN` (GitHub), `OVERDOCS_GITLAB_TOKEN` and
  `OVERDOCS_AZURE_DEVOPS_TOKEN` secrets; the hub's README lists the scope each needs.

Pages cannot send a Content Security Policy, so on Pages the site relies on its own HTML sanitising alone. Use
Docker or Azure Static Web Apps when the docs come from repos you don't fully trust.

Turn on Pages in the repo settings with "GitHub Actions" as the source. Pages on a private repo needs a paid plan,
and the site is then public unless the organisation uses GitHub Enterprise Cloud's private Pages.

## Docker

`Dockerfile` builds the hub in a Node image and copies `dist/` into nginx. `nginx.conf` sends unknown paths to
`index.html`, caches the hashed files in `/assets/` for a year, and sets a Content Security Policy:

```sh
docker build --secret id=github_token,env=GITHUB_TOKEN -t our-docs .
docker run -p 8080:80 our-docs
```

The image holds the docs as they were when it was built; rebuild it on a schedule to pick up changes. The policy
allows the theme script in `index.html` by its hash; if you change that script, update the hash (a test in this
repo checks that they match).

## Azure Static Web Apps

`.github/workflows/azure-static-web-apps.yml` builds the hub and uploads `dist/` with
`Azure/static-web-apps-deploy`. Create the Static Web App with "Other" as the deployment source and add its
deployment token as the `AZURE_STATIC_WEB_APPS_API_TOKEN` secret. `staticwebapp.config.json` is copied into
`dist/`: it sends unknown paths to `index.html` and sets the same headers as the nginx recipe.

## Any other web server

Run `overdocs build` and serve `dist/`. Send unknown paths to `index.html`, and serve the site at the root or set
`OVERDOCS_BASE` to the sub-path (for example `/docs/`) when building.
