# Privacy

ZeroLuck has no accounts, no analytics, no ads and no cookies. The project runs no server that could collect anything about you.

## What stays in your browser

Settings, saved games, statistics and the session of an online match are kept in this browser's local storage and IndexedDB. The files of the site itself are kept too, so that it works without internet. Nothing is uploaded. The session holds the secret that lets you return to your match. Clearing the site data in the browser deletes everything.

The battery saver can read the charge level in browsers that offer it. The value is used on the spot and neither stored nor sent.

## Who sees something

| When | Who | What |
| --- | --- | --- |
| You open the site, or it looks for a new version | GitHub Pages, which hosts it | Your IP address and the requested files. See [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) |
| You open or join an online room | Public Nostr relays | Your IP address, the time, a hash of the room's name, encrypted connection offers and signs of life |
| You open or join an online room | STUN servers of Google and Cloudflare | Your IP address and the time |
| You play online and a network blocks the direct connection | The same relays | Also your encrypted moves: their size and time, not their content |
| You play online | Your opponent | Your moves and, unless the match goes through relays, usually your IP address |

Games against the computer and on one device contact none of these after the site has loaded. The AI runs in your browser.

The site sends no referrer, so links to other sites do not tell them where you were.

Invite links keep the room and its key after the `#`, a part that browsers do not send to the web server. Anyone you give the link to can use it, and so can the messenger you send it with.

More about online play: [multiplayer limitations](multiplayer-limitations.md).
