# Protect your site

Overdocs has no login and will not get one: a static site behind your own access control is safer and easier to
run than a login written for one tool. Pick what your docs already live next to.

| Where it runs | How to protect it |
| --- | --- |
| Azure Static Web Apps | A route that needs a signed-in user, with Microsoft Entra ID as the provider (see below) |
| Cloudflare (Pages or a proxied server) | Cloudflare Access in front of the hostname, with your identity provider |
| Your own server or Kubernetes | oauth2-proxy (or your ingress's auth) in front of the nginx image |
| GitHub Pages | Private Pages, which needs GitHub Enterprise Cloud; otherwise use one of the above |
| An internal network | Serve it only inside the network or VPN, like other internal sites |

For Azure Static Web Apps, add this to `staticwebapp.config.json`, so a reader who is not signed in is sent to
the Entra ID login. Static Web Apps uses the first route that matches, so the files route the hub already has
needs the role too:

```json
{
  "routes": [
    { "route": "/_content/files/*", "headers": { "Content-Security-Policy": "sandbox" }, "allowedRoles": ["authenticated"] },
    { "route": "/*", "allowedRoles": ["authenticated"] }
  ],
  "responseOverrides": { "401": { "redirect": "/.auth/login/aad", "statusCode": 302 } }
}
```

With the built-in Entra ID login, `authenticated` lets in anyone with a Microsoft account, not only your
organisation. To limit it, invite readers to a custom role and use that role instead, or register your own Entra ID
app as a custom provider (Standard plan).

## What the site gives away

- **Everything in it is readable by anyone who can open it**, including `/_content/` (search index, code facts)
  and `/llms-full.txt` (every page as one text). Protect the whole site, not some pages.
- **No token is in the site.** Tokens are only used while building; keep them as CI secrets with read access.
- **Ask the docs** sends a question and the pages it picked to the model the reader chose, with the reader's own
  key, straight from their browser. Turn it off with `ask: false` (the default) or keep a repo out of it with
  `ask: false` on that source if its pages must never leave your network.
- **AI texts** are written before the build and stored next to the config. With `publishReviewedOnly: true` the
  site only shows texts a person approved on the Review page.
