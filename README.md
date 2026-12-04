[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/mist260314/space-exploration-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/mist260314/space-exploration-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

# STELLAR DRIFT

A 2.5D top-down space exploration game for [make.fun's "Make the best space exploration game" bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200).

Pilot a survey ship across four hand-tuned star systems: a ringed gas giant, a black hole's accretion disk, a shattered ringworld, and twin suns. Slingshot around planets, fire scan pulses at anomalies, decode what you find, and jump to the next system.

## How to play

Open `game/index.html` in a browser (or the single-file build). The attract mode is already flying from the first frame — the ship autopilots around the gas giant and scans on its own. Press any key or click to take the helm, then a 3-2-1-GO countdown.

- **W / S** (or ↑ / ↓) — main engine / retro brake
- **A / D** (or ← / →) — steer; or hold the mouse button and the ship turns toward the cursor
- **Space** — fire a scan pulse (anomalies caught in the ring get scanned)
- **Shift** — boost (burns fuel faster)
- **M** — star chart of the four-system route
- **P** — pause · **R** — restart · **N** — mute

Scan all five anomalies in a system to open the jump gate, then fly into the ring. Watch your fuel (scanning recharges cells) and your hull (asteroids and planetfalls hurt). Gravity is your friend: a fast close pass around a planet pays a slingshot bonus.

## Shots

`shots.json` lists the four deterministic screenshot scenes (`?shot=…&seed=1`):

1. `1-start` — Aurelia's ringed gas giant, autopilot scanning a relic
2. `2-play` — skimming Vantablade's black hole accretion disk
3. `3-map` — the star chart over Thalea's shattered ringworld
4. `4-end` — mission complete over Heliodor's twin suns
