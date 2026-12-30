# Security policy

## Reporting a problem

Please do not open a public issue. Use [**Report a vulnerability**](https://github.com/Nemu-x/ZeroLuck/security/advisories/new) in the repository's Security tab. Only you and the maintainer can read the report.

Tell us what an attacker can do and how to reproduce it. This is a hobby project, so there is no guaranteed response time and no bounty.

## Supported versions

Only the version on https://zeroluck.nemux.dev, built from `main`, gets fixes.

## What counts

Examples of security problems:

- running code or injecting markup through an invite link, an imported game or an opponent's messages
- taking a player's seat without the invite or the player's secret
- making the opponent's browser accept an illegal move, or hang
- a weakness in the build or release workflow

These are known limits of a site without a server, not vulnerabilities:

- an opponent can use an engine, stall or leave
- an opponent in a direct connection can see your IP address
- someone who has the invite link can take the free seat

[Multiplayer limitations](docs/multiplayer-limitations.md) explains them. [Security of the site](docs/security.md) lists what is protected and what cannot be.
