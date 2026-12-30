# Troubleshooting

Before trying anything that deletes data, open **Settings → Saved games → Export**. The file brings your games back.

## The board is flat, not 3D

- Look at **Settings → Board**. "Flat" switches 3D off.
- 3D needs WebGL 2. Turn on hardware acceleration in the browser's settings and update the browser.
- If it stutters or disappears, choose "3D, light". After a graphics failure the flat board takes over, and reloading the page brings 3D back.
- Without internet, 3D works for boards that are already on the device. **Settings → Without internet → Download everything** loads the rest.

## Online play fails

- Both of you need the page open at the same time, and the whole link.
- **"Your versions differ":** both open the start page, press Update if it is offered, and open the link again.
- **"Your networks block a direct connection":** the way through public relays did not work either. Reload the page on both devices, so that both have the newest version. Then try another network, for example mobile data instead of office Wi-Fi, or turn a VPN off or on.
- **"Through public servers"** below the name of the game: not an error. Your network blocks direct connections, so the encrypted moves take another way. [Why](multiplayer-limitations.md#connections-that-fail)
- **"No connection service answers":** the public relays are away or blocked. Try later or from another network.

## The site does not update

A new version waits while ZeroLuck is open, so that it never changes under a running game.

1. Close all tabs and windows with ZeroLuck, also the installed app, and open it again.
2. If the old version stays, press **Settings → Without internet → Download again**. Your games are kept.

The version is at the end of the settings.

## The site does not start

1. Close all its tabs and open it again with a connection.
2. Try a private window. If it works there, something in the browser stands in the way, for example an extension.
3. Still broken? [Report it](https://github.com/Nemu-x/ZeroLuck/issues/new/choose) with your browser and its version.

As a last resort, delete the data of the site as described below. This also deletes your games.

## Deleting data

- **Only the games:** Settings → Saved games → Delete all.
- **Everything:** delete the data of `zeroluck.nemux.dev` in the browser. In Chrome and Edge, use the icon beside the address, then the site settings. In Firefox, use the padlock, then "Clear cookies and site data". In Safari, use Settings → Privacy → Manage Website Data, or on iPhone Settings → Apps → Safari → Advanced → Website Data.

Uninstalling the app may leave the data in the browser.

## Games are gone

- A private window forgets everything when it closes.
- Every browser and device has its own games. Move them with Export and Import.
- Safari on iPhone and iPad may delete the data of sites you have not used for a while. Exporting now and then helps.
