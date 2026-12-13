# Cinder Banner

[![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![make.fun rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/suchonamehzabin8-maker/best-turn-based-tactics-game-20261213-1600/rank.svg?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![make.fun reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/suchonamehzabin8-maker/best-turn-based-tactics-game-20261213-1600/reward.svg?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

![Cinder Banner — mid-battle at the Ashwater Ford](screenshots/1-cover.jpg)

A complete turn-based tactics game in the browser: five heroes, three chapters,
one banner. Units activate one at a time in speed order (watch the turn-order
strip), move over terrain that genuinely changes your plan, and every attack is
previewed with a full damage forecast — hit %, damage range, crit chance,
counterattack, and *why* the numbers are what they are ("Cinderwood Forest
cover -20% hit"). Misses explain themselves too.

## How to play

1. Pick a chapter on the title screen and press **TO BATTLE**.
2. On a hero's activation, blue tiles show her move range (hover for the path
   and its cost); red outlines show weapon range. Click a tile to move, or
   attack straight away without moving.
3. Then **Attack**, unleash her **★ ability**, or **Wait**. Hover any enemy
   first to see the damage forecast before committing.
4. Enemies answer with real tactics: they focus the wounded, hunt your cleric,
   hold cover, avoid ember vents, and decline suicidal counterattacks.
5. Win the chapter objective; lose if the squad is wiped. Victory and defeat
   screens show rounds, kills, damage and your MVP, with next-chapter flow.

## The five heroes

| Hero | Class | Role |
| --- | --- | --- |
| Ser Branna | Knight | Shield wall. Adjacent allies take −2 damage (Guard Aura). ★ Guard Stance: +4 DEF. |
| Wren | Archer | Range 2–4, cannot shoot adjacent. Hills extend her reach. ★ Deadeye: range 5, ignores cover. |
| Cindrel | Mage | Fragile artillery. ★ Fireball: cross-shaped blast that burns allies too. |
| Brother Ansel | Cleric | Smites at range 1–2. ★ Mend: heal an ally for 15 HP. |
| Pip | Rogue | Fastest blade; +5 damage backstabbing a flanked foe. ★ Shadow Dash: +3 tiles, still attacks. |

Enemies: brutes, skirmishers, hexers (Wither strips defense), marauders, and
**Vex the Ashen**, a warlord whose War Roar scorches everyone beside him.

## Terrain

- **Cinderwood Forest** — cover: −20% to be hit, +1 DEF, slow to cross.
- **Banner Hill** — +2 ATK, +1 range for ranged units, +1 DEF.
- **Watch Fort** — +3 DEF, −15% to be hit.
- **Ashwater River** — impassable; cross by the stone bridge or the shallow
  ford (exposed: +10% to be hit).
- **Ruined Wall** — blocks movement and shapes every flank.
- **Ember Vent** — +1 ATK, but burns for 4 HP if you end your activation there.
- **Cinder Banner** — the seize objective in Chapter III.

## Chapters

1. **The Ashwater Ford** — rout the raiders across the river.
2. **The Warlord's Yard** — defeat Vex; his guard need not fall.
3. **Hold the Banner** — seize the gold banner tile and end a turn on it.

## Controls

Mouse click · WASD / arrow keys move the cursor · Enter/Space confirm ·
Esc cancel · Tab cycle targets · 1/2/3 attack/ability/wait · H help · M mute.
Procedural WebAudio sound effects and a plucked music loop; no audio files,
no images, no network — all art is drawn in canvas code.

## Run it

```sh
node serve.ts            # serves game/ at http://127.0.0.1:8080/
node serve.ts --port 8791
```

Hand-in build (copies `game/` + `screenshots/` and writes `dossier.json`):

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

Staged screenshot scenes (seeded, same game code): `?shot=cover`,
`?shot=title`, `?shot=ability`, `?shot=victory` — see `shots.json`.

## Source layout

- `game/src/main.js` — boot, state machine, turn flow, input, staged scenes
- `game/src/board.js` — maps, terrain rules, movement ranges, pathfinding
- `game/src/units.js` — class definitions, roster, combat math and forecasts
- `game/src/ai.js` — enemy decision-making (one honest scoring pass)
- `game/src/render.js` — all drawing: tiles, sprites, HUD, overlays, screens
- `game/src/audio.js` — procedural WebAudio SFX and music

## License

MIT — see [LICENSE](LICENSE).
