# maze-src

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/ZyanMicky/maze-src/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/ZyanMicky/maze-src/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

# Sunspire Maze — 3 Sky Gardens, 3 Brass Keys & Gates, 3–5 Guardian Hunters, Fog Minimap, Timed S-Rank Escape

Race through three seeded sky-garden hedge mazes in bright daylight: find
each brass key, unlock the exit gate, and escape while stone guardians hunt
you. The fog minimap fills in as you explore, a red trail marks every tile
you have walked, and every run is timed, stepped and scored.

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

- Three procedural braided hedge mazes (31×21 Sunspire Gardens, 35×23 Coral
  Terrace, 39×25 Azure Sky Court), seeded per run
- Bright sky-garden art: hedge walls with flowers/fruit, sand paths, gold
  and red accents, light sky mist instead of dark fog
- A big expressive hero (face, red cap, compass) with a YOU marker, and
  stone guardians with angry faces and INTENT labels — `GUARDIAN · PATROL`
  vs `⚠ HUNTING YOU!` — so the threat reads in words
- Labelled brass key and locked/open exit gate on every garden, objective
  arrow and corridor-distance readout
- Fog minimap that fills as you go, full-map overlay, red walked trail
  (world + minimap), big-text HUD: time, score, garden, keys x/3, health,
  objective checklist
- Pathfinding guardians that patrol and chase (3/4/5 per garden), thorn
  traps, 36 gems, hearts and sun-tonic pickups, sprint with stamina
- WASD/arrows, Shift sprint, click-a-path pathfinding, pause/help/mute
- Three difficulties, WebAudio-synthesised music and effects (no audio files)
- Timed + step-counted runs, score, S/A/B/C escape grade, best time saved

## Layout

- `game/index.html` — page shell
- `game/src/main.js` — game state, update, rendering, HUD, screens, input
- `game/src/maze-generator.js` — seeded maze generation, BFS, pathfinding
- `game/src/themes.js` — the three garden palettes and difficulties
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
