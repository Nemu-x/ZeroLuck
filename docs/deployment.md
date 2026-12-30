# Deployment

The site is static and lives on GitHub Pages at https://zeroluck.nemux.dev.

## How a change goes live

1. A pull request runs [`ci.yml`](../.github/workflows/ci.yml): Rust, TypeScript, build and browser tests.
2. Merging to `main` starts [`pages.yml`](../.github/workflows/pages.yml). It runs the same checks again on the merged code.
3. Only if they pass, the site built in that run is deployed. A failing `main` leaves the previous site online.

To go back to an older version, revert the commit in a pull request.

## Repository settings

- **Settings → Pages → Source:** GitHub Actions
- **Custom domain:** `zeroluck.nemux.dev`, with **Enforce HTTPS** on

## DNS

One record in the zone `nemux.dev`:

| Type | Name | Value |
| --- | --- | --- |
| CNAME | `zeroluck` | `nemu-x.github.io` |

The value is the account's Pages address without the repository name. Other records of the domain are not involved. GitHub issues the certificate after the record is visible, which can take up to a day.

## Hosting a fork

The build uses relative paths and hash routes, so it works in any folder of any static host:

```bash
pnpm install && pnpm wasm && pnpm build   # the site is in apps/web/dist
```

Set another `appId` for `TrysteroTransport` if your fork changes the rules, so that its players do not meet players of this site.
