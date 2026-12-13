# maze-src

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/ZyanMicky/maze-src/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/ZyanMicky/maze-src/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

# Lantern Depths — 3 Maze Depths, Brass Keys & Gates, Wraith Hunters, Fog Map, Timed S-Rank Escape

Descend three seeded mazes by lantern light: find each brass key, unlock the
glowing gate, and escape while wraiths hunt you through the dark. The map
fills in as you explore, golden breadcrumbs mark every tile you have walked,
and every run is timed, stepped and scored.

Built for the make.fun "Make the best maze game" bounty:
https://make.fun/bounty/best-maze-game-20261212-1200

## Play

Serve the `game/` folder with any static HTTP server and open `index.html`
in desktop Chrome. No build step, no network requests, no dependencies.

```
node serve.ts
# then open http://localhost:8080
```

## Features

- Three procedural braided mazes (31×21 Verdant Ruins, 35×23 Ember Vault,
  39×25 Frost Observatory), seeded per run
- Lantern fog-of-war, a live minimap that fills as you go, full-map overlay,
  and a golden breadcrumb trail on every tile walked (world + minimap)
- Brass key + locked glowing EXIT gate with a light beacon on every depth,
  objective arrow and corridor-distance readout
- High-contrast readability: pale warm corridors against dark saturated
  walls, a large outlined hero with a YOU marker
- Pathfinding wraiths that patrol and chase, spike traps, gems, hearts and
  lantern-oil pickups, sprint with stamina
- WASD/arrows, Shift sprint, click-a-corridor pathfinding, pause/help/mute
- Three difficulties, WebAudio-synthesised music and effects (no audio files)
- Timed + step-counted runs, score, S/A/B/C escape grade, best time saved

## Layout

- `game/index.html` — page shell
- `game/src/main.js` — game state, update, rendering, HUD, screens, input
- `game/src/maze-generator.js` — seeded maze generation, BFS, pathfinding
- `game/src/themes.js` — the three depth palettes and difficulties
- `game/src/audio-synth.js` — original WebAudio music and effects
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to the
  output folder and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — four real renders of the game (first is the cover)

## Run it

```sh
node serve.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3p4skphc&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
