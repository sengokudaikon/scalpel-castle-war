# Castle War for Scalpel

A [Scalpel](https://github.com/scalpelpoe/scalpel) plugin for the Path of Exile 2 castle war in Conquerors of Wraeclast. Needs Scalpel 1.1.0 or newer.

- **Map** of every castle in Trade, Hardcore, SSF and HC SSF, turned the same way as the Atlas. Brighter castles are stronger. Dashed lines are fronts, a dashed ring is an attack and a star is a siege weapon.
- **Map window** you can move, stretch and pin over the game, like Scalpel's other windows. Use "Pop out" on the tab or the castle menu.
- **Castle menu:** one hotkey opens a radial menu to find a castle, show or hide the window, open a list or change settings.
- **Find this castle:** hover a castle on the Atlas and pick it in the menu. The window opens with that castle circled.
- **In reach:** castles where your army is big enough to start a siege, now or within three days if nothing changes hands. Winning takes more Power than starting.
- **My castles:** strength, hourly change, and how many more commanders would stop a decline.
- **Alerts** that open the window for 20 seconds with the castle circled. All of them are off until you turn them on.

## Install

Download `plugin.js` and `manifest.json` from the [latest release](https://github.com/sengokudaikon/scalpel-castle-war/releases/latest) into one folder. In Scalpel, open Settings, Developer and pick that folder with "Load unpacked plugin...".

## Setup

Open Settings in the Castle War tab or the map window, and enter your account name or faction and your army's Power. Alerts and "Find this castle" follow the league set in Scalpel, so pick yours under League if Scalpel doesn't offer it, such as SSF. Bind "Castle war menu" in Scalpel's Macros settings.

The castle menu needs a Scalpel version with `ctx.openRadialMenu`. On older ones there are two hotkeys instead: "Find castle on map" and "Show or hide castle map".

## What it reads

- Castle data comes from GGG's public feed, which runs a few minutes behind the game. If that can't be reached, it uses a copy from this repository's `data` branch.
- "Find this castle" takes one picture of the game each time you use it, reads the text on your computer and discards the picture. Nothing is captured at any other time. The text reader, [tesseract.js](https://github.com/naptha/tesseract.js), downloads its files from jsDelivr on first use.
- Your settings stay in Scalpel's plugin storage.

## How the numbers work

| Number | Rule | Confidence |
|---|---|---|
| Strength change an hour | +0.5 points, −1 per enemy neighbour, +0.05 per commander above the total in those neighbours | Matches 2,261 recorded three-hour windows, median error 0.01 |
| Power needed to siege | Two thirds of the castle's Power | Matches three readings from the game |
| Power | Full Power for the number of castles the faction holds, times 10% plus 90% of strength | One reading matched to 0.01% at 34 castles. Other counts are less certain |

"Find this castle" also saves the exact Power when the feed is as recent as the tooltip, and uses it to correct the estimates.

The feed has no castle names. Trade names are built in. Other leagues show numbers. "Find this castle" fills in a name when it reads one it knows, almost letter for letter.

## Development

```sh
npm install
npm run lint
npm test
npm run build
```

Load `dist` with Scalpel's Settings, Developer, "Load unpacked plugin...".

Under Scalpel's own `npm run dev`, GGG's feed is blocked by the browser, so castle data comes only from this repository's `data` branch. That copy can be hours old. For live data, run the built app with `npx electron-vite preview`.

To release, set the new version in `manifest.json` and `package.json`, then push a matching tag such as `v0.1.0`. The release workflow checks, builds and publishes it. Scalpel's plugin registry needs the `plugin.js` checksum that the workflow prints.

Castle data comes from the [Path of Exile developer API](https://www.pathofexile.com/developer/docs).

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

[License](LICENSE)
