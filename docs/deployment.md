# Deployment

The site is static and lives on GitHub Pages at https://zeroluck.nemux.dev.

## How a change goes live

1. A pull request runs [`ci.yml`](../.github/workflows/ci.yml): Rust, TypeScript, build and browser tests.
2. Merging to `main` starts [`pages.yml`](../.github/workflows/pages.yml). It runs the same checks again on the merged code.
3. Only if they pass, the site built in that run is deployed. A failing `main` leaves the previous site online.

To go back to an older version, revert the commit in a pull request.

## How a version reaches players

The site keeps itself on the device with a service worker, [`sw.js`](../apps/web/src/pwa/sw.ts), so the next visit starts with the version from the last one.

- The build lists every file with its hash in `sw.js`. Each version has a cache of its own, and only files with the right hash get in. If a deployment is only half visible, nothing changes and the browser tries again later.
- About 310 KB (compressed) are loaded at once: all pages, the engine and every game on its flat board. The other 380 KB, 3D boards and online play, follow in the background. With a data saver, on mobile data or on a very slow connection (as far as the browser tells) they are loaded when used or on request in the settings.
- A new version is downloaded beside the old one and waits. It starts when the player agrees, at the next start of the site if no other tab is open, or once all tabs are closed. It never replaces a running game or match: the old page keeps its complete old files, even though GitHub Pages has deleted them. Only a page that had not finished downloading can miss a file. It then offers to reload, and that brings the new version.
- For online play this means that two players may have different versions for a while. After a change of the protocol or of the rules they are told to update.

## Switching offline mode off

If the service worker itself is broken:

1. Set `OFFLINE` in [`vite.config.ts`](../apps/web/vite.config.ts) to `false` and merge it.
2. The site is now built without offline mode, and `sw.js` is a small worker that removes itself. Browsers fetch `sw.js` anew when the site is opened, past the broken worker, so it reaches every visitor. The next page deletes the stored files. Saved games are not touched.
3. Leave it like this for as long as old visitors may return. **Do not delete `sw.js`**, because some browsers would then keep the broken one.

Setting it back to `true` turns offline mode on again. `OFFLINE=off pnpm build` does the same for one build.

## Repository settings

- **Settings → Pages → Source:** GitHub Actions
- **Custom domain:** `zeroluck.nemux.dev`, with **Enforce HTTPS** on

## DNS

One record in the zone `nemux.dev`:

| Type | Name | Value |
| --- | --- | --- |
| CNAME | `zeroluck` | `nemu-x.github.io` |

The value is the account's Pages address without the repository name. Other records of the domain are not involved. GitHub issues the certificate after the record is visible, which can take up to a day.

## Icons and the preview picture

`pnpm build && pnpm pictures` draws them again from `icon.svg` and a 3D board of the site. The results in `apps/web/public` are committed.

## Hosting a fork

The build uses relative paths and hash routes, so it works in any folder of any static host:

```bash
pnpm install && pnpm wasm && pnpm build   # the site is in apps/web/dist
```

Link previews need a full address, so change `og:image` in `apps/web/index.html`. The hashes in `sw.js` and in the security policy fit only the files as they were built: switch off anything at your host that rewrites HTML or scripts.

Set another `appId` for `TrysteroTransport` if your fork changes the rules, so that its players do not meet players of this site.

## Releases

The website always shows the newest `main`. A release is a named state of it, with the finished site as a ZIP file for your own hosting.

1. Set the version in `package.json`, `apps/web/package.json` and `Cargo.toml`, and turn "Unreleased" in `CHANGELOG.md` into a section with that version and the date.
2. Merge this, then tag the commit on `main`: `git tag v0.1.0 && git push origin v0.1.0`.
3. `release.yml` runs all tests again and publishes the release with the notes from the changelog. It stops if the tag is not on `main` or does not match `package.json`.

The files in the ZIP work from any folder of a web server. Open them over HTTPS, because browsers allow offline mode and online play only there.
