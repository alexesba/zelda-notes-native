# Zelda Notes Native

All of [Zelda Notes](https://github.com/Diefrttt/zelda-notes) on Ocarina of Time's own map: collectibles, chests,
grottos, shops and secrets on the pause map and the minimap, in the game's style. A
[Longshot](https://longshot.magicbean.dev) mod.

![Hyrule Castle Town with the mod's icons](media/castle-town.jpg)

**No game files are included. The map, icons, item pictures, names, font and Navi's voice all come from your own copy
of the game.** The mod only adds its own drawings: icons for things the game has none for (grottos, scrubs, cows,
gossip stones, Big Poes, warp pads, silver rupees, gift givers), Navi by your pins, the info panel pictures, the pin
arrows and the mouse prompt.

## Features

- Every collectible and place, ticked the moment it's done.
- Separate maps for young and adult Link, and per dungeon floor.
- Turn each kind on or off, or pick a preset: Vanilla, Collectibles, Everything or 100% helper.
- Point at an icon to see what it holds, what you need to get it, and a tip.
- Pin up to five icons: a list shows the way, and Navi calls out when you're close.
- Skulltula and heart totals from the start.
- English and Russian.

| | |
|:-:|:-:|
| ![Info panel](media/info-panel.jpg) | ![Dungeon floors](media/dungeon-floors.jpg) |
| ![Pins while playing](media/pins-in-play.jpg) | ![The mod's page](media/mod-page.png) |

## Controls

- **F7**: icons on or off. **F6**: pin list on or off.
- Paused map: point with the right stick or the mouse, pin with A (E on the keyboard) or a click, change floors with
  the wheel.
- Settings: Longshot's Mods tab, Zelda Notes Native.
- Turning the mod off in the Mods tab takes effect at the next start, as its code patches are built into the game. To
  hide its icons right away, press F7.

## Requirements

Longshot and the game at version **1.1.1 (v131072)**.

## Versions

There are two versions, one for each kind of Longshot build:

- **Zelda Notes Native** (`nicuvam/zelda-notes-native`, branch [stable](https://github.com/nicuvam/zelda-notes-native/tree/stable)):
  for Longshot's **Stable** releases. It comes with the map data it needs.
- **Zelda Notes Native Nightly** (`nicuvam/zelda-notes-native-nightly`, branch
  [nightly](https://github.com/nicuvam/zelda-notes-native/tree/nightly)): for Longshot's **Nightly** builds
  (choose Nightly when you add a version in the launcher). It reads the map data from your copy of the game, so it
  brings none of its own.

Get either one from the mods list in the launcher, or download its `.lsmod` file from the
[releases page](https://github.com/nicuvam/zelda-notes-native/releases) and use **Add mods**, then **Add a file**. Only one of the two can be on at a time.

## First start

After you turn the mod on and allow it, restart the game once. That way all its pictures load properly: until then,
its own icons show without them.

On the Nightly version, the first time, the mod reads the map data from your copy of the game: a line at the bottom left shows how far it is,
and the icons come when it is done (a map page already open shows the mod's places once you turn to another page). It
keeps what it read, so later starts use it at once. If another mod changes a map, the game's flags or the names of
items and people, the mod notices at the next start, reads it again in the background and uses it from the start after.

## Permissions

| Permission | Used for |
|---|---|
| Game state, items | Ticks, ages and pin guidance |
| Controller and keyboard | Pointing, pinning, F6 and F7 |
| Press buttons | Changing floors with the mouse wheel |
| Content, game names | The mod's icons, the game's names and where things are on its maps |
| Game files (Nightly only) | Reading the map data from your copy of the game |
| Screen, windows, world, settings page | The panel, pins, notices, mouse pointing and its settings page |
| Storage | Your settings, your pins and the map data read from your game |
| Code patches, hooks, memory | The map's icons and ticks, and Navi's voice |

No internet access.

## Feedback

Still early, so expect rough edges. Found a misplaced icon, a missing tick or a wrong hint? Please
[open an issue](https://github.com/nicuvam/zelda-notes-native/issues), ideally with a screenshot.

## Credits

- **Zelda Notes** by Diefrttt: notes, tips, the list of what there is to find and the Fairy Thought icon.
- **Hyrule Tracker**, **Clawshot** and **OoT Randomizer**: what each check needs.
- **Zelda Maps** (zeldamaps.com): the map markers Zelda Notes is based on.
- **Longshot** (GPL-3.0-or-later): the mouse prompt's look.

MIT licensed (LICENSE). Third-party licences: THIRD_PARTY_NOTICES.txt in each version. AI was used heavily in making this mod.
