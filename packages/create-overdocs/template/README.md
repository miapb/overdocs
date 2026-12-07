# {{title}}

An Overdocs hub: one docs site built from the Markdown in several repos.
The repos are listed in `overdocs.config.ts`.

```sh
npm install
npm run dev      # the site with live reload, and the Edit hub page to add repos
npm run check    # what CI checks: every repo can be read and no link leads nowhere
npm run build    # the static site in dist/
```

Edit hub saves to `overdocs.config.settings.json`. Commit it, and `package-lock.json` too: the build reads the
first and runs `npm ci`, which needs the second.

## Private repos

The build reads repos through their host's API. For private ones, set a read-only token before building:
`GITHUB_TOKEN`, `GITLAB_TOKEN` or `AZURE_DEVOPS_TOKEN`. In GitHub Actions, add it as a repository secret:

| Repos on | Secret | Token |
|---|---|---|
| GitHub | `OVERDOCS_TOKEN` | Fine-grained, read access to Contents of the source repos |
| GitLab | `OVERDOCS_GITLAB_TOKEN` | `read_api` scope |
| Azure DevOps | `OVERDOCS_AZURE_DEVOPS_TOKEN` | Code (Read) |

## Publishing

{{deploy}}

The site has no login of its own. If the docs are not public, put the site behind your host's access control; see
"Protect your site" in the Overdocs documentation.

## Rebuild when a source repo changes

The workflow rebuilds every night. To rebuild right after a source repo changes its docs, add this step to a
workflow in that repo, with a token that may run workflows here as the `OVERDOCS_DISPATCH_TOKEN` secret:

```yaml
- run: gh api repos/OWNER/THIS-HUB/dispatches -f event_type=docs-changed
  env:
    GH_TOKEN: ${{ secrets.OVERDOCS_DISPATCH_TOKEN }}
```
