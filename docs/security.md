# Security of the site

ZeroLuck is a set of static files. There is no server of its own, no account and no database, so there is nothing central to break into. What is left to protect is your browser, your saved games and your online matches. To report a problem, see [SECURITY.md](../SECURITY.md).

## What is protected, and how

| Threat | Protection |
| --- | --- |
| Code hidden in an invite link, an imported file or an opponent's message | All of them are parsed strictly and size-limited, moves are checked by the rules engine, and text is never used as markup |
| Injected code runs anyway | The content security policy below |
| Someone reads the invite on the way | Room and secret stand after the `#`, which browsers do not send to servers. No referrer is sent either |
| A stranger takes a seat or listens in | The secret of the invite, then a secret for each player, see the [protocol](multiplayer-protocol.md) |
| Damaged or foreign files kept for offline use, for example a hotel's login page | The service worker keeps a file only if its SHA-256 is the one from the build |
| A manipulated dependency or build step | Lock files, actions pinned to commits, dependency review, CodeQL, and few rights for each workflow. Building the same commit with the same tools gives the same files |

## Content security policy

The build writes it into `index.html` ([`site.ts`](../apps/web/build/site.ts)). Everything not listed is forbidden.

| Rule | Why |
| --- | --- |
| `default-src 'none'` | The start: nothing |
| `script-src 'self' 'wasm-unsafe-eval'` and one hash | Own files, the WebAssembly engine, and the short inline script that sets the theme. No `unsafe-inline`, no `unsafe-eval` |
| `style-src`, `img-src`, `worker-src`, `manifest-src 'self'` | Own files |
| `connect-src 'self' wss:` | The engine file, and the WebSocket relays of online play. The relays are a changing public list, so any `wss:` address is allowed. WebRTC is not covered by this rule |
| `base-uri 'none'`, `form-action 'none'` | Not used |

All browser tests fail if the policy blocks anything, and `policy.e2e.ts` checks that injected scripts are blocked. If a change needs a new source, add it to `policyFor` and to this table.

## What is not protected

- **The site can be shown inside a frame of another site.** `frame-ancestors` and `X-Frame-Options` work only as HTTP headers, and GitHub Pages cannot set any. The site has no logins or payments to trick you into, but a match could be resigned by a misled click.
- **Other headers are missing** for the same reason. Also, the policy of the page does not reach into workers. They run only files of the site.
- **An injected script could still send data out**, through a relay or WebRTC. The policy makes injection hard, it does not lock the exit.
- **You trust whoever delivers the files:** GitHub, the owner of the domain and the maintainer. A bad version could read what this browser has saved for the site.
- **Everything saved is readable** to anyone who can use your browser profile, and to browser extensions with access to the site.
- **Other sites on the same address share the storage.** The custom domain holds only ZeroLuck. A fork at `name.github.io/repository` shares its storage with all other pages of that name.
- Cheating, stalling and visible IP addresses: see [multiplayer limitations](multiplayer-limitations.md).
