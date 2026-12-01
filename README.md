# Mangrove Tide — Survive the Drowned Forest

[![Best Survival Game](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![Rank](https://make.fun/badge/best-survival-game-20261130-2200/SARIP-afk/best-survival-game-mangrove-tide/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![Reward](https://make.fun/badge/best-survival-game-20261130-2200/SARIP-afk/best-survival-game-mangrove-tide/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

A complete, original 2D survival game for the [best survival game bounty](https://make.fun/bounty/best-survival-game-20261130-2200) on make.fun. You are a warden stranded on a drowned mangrove island. Gather driftwood, stone, fruit and fibre by day, build a campfire before dusk, and hold the light against the gloom eels that hunt at night. Survive to the dawn of Day 4.

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static HTTP server). No network request, no build step, no libraries — pure canvas and WebAudio.

- **WASD / arrows** — move
- **Mouse + click** — aim, chop trees, mine rock, pick bushes, fight
- **Q** — eat (fruit, then cooked meat, then raw meat in a pinch)
- **1–5** — craft: Torch, Campfire, Palisade stake, Bandage, Cook crab meat (needs a lit campfire)
- **F** — stoke a nearby campfire with wood
- **P / Esc** — pause · **M** — mute

## The loop

- **Day (90 s):** gather. Trees give wood, rocks give stone, bushes give fruit and fibre, reeds give fibre. Mud crabs wander the shore.
- **Dusk:** build. A campfire cooks meat, heals you nearby and holds the eels back; palisades are walls the night must chew through; torches are light that walks with you.
- **Night (60 s):** survive. Gloom eels spawn at the tree line and will not cross a campfire's light. Rain squalls dim the world and drink your fires.
- **Hunger** drains always; starving drains health. Eating, cooking and the campfire's warmth are the three ways back.

## Layout

- `game/index.html` — the page; `game/src/main.js` — boot and the fixed-step loop
- `game/src/config.js` — every tuning number and recipe in one place
- `game/src/world.js` — the island, the player, day/night, weather, hunger
- `game/src/creatures.js` — crab and gloom-eel behaviour
- `game/src/crafting.js` — the five recipes
- `game/src/render.js` — the island, the night lighting and the HUD
- `game/src/input.js` — keyboard and mouse · `game/src/audio.js` — synthesised sound
- `game/src/shots.js` — the deterministic screenshot scenes (`?shot=day|gather|night|dawn&seed=N`)
- `main.ts` — the make.fun entrypoint: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`
- `screenshots/` — four real renders of the game's own code

## Screenshots

`1-day.jpg` title screen at dawn · `2-gather.jpg` gathering and building in daylight · `3-night.jpg` the campfire holding back the eels at night · `4-dawn.jpg` the camp held at dawn on Day 3.
