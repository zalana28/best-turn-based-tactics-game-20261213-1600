# Lanternfall Vale

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/zalana28/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/zalana28/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based tactics game that runs offline in a desktop
browser from static files — no build step, no network, no assets. Every
sprite is drawn with canvas shapes and every sound is synthesized with
WebAudio.

Dusk raiders are crossing the river to snuff out the vale's lanterns. You
command five lantern keepers — **Wren** the blade, **Sable** the archer,
**Ivo** the embermage, **Mira** the healer and **Pip** the scout — against
raiders, slingers, a poison hexer and a shoving brute, first at the river
bridge and then, if you win, at the hill shrine against Captain Varg.

## How it plays

- **Initiative turn order.** Every round, all units act once in speed order,
  both sides interleaved. The bar at the top shows the full order with HP,
  who is acting now (▶) and who is done (✓).
- **Move, then strike.** Blue tiles are reachable (Dijkstra with terrain
  costs; hover shows the path, `U` undoes). Red-ringed raiders are in weapon
  range. Clicking one opens a **damage forecast** — hit %, damage, crit
  chance, counter-attack, and the terrain/status reasons behind the numbers —
  click again or press Enter to confirm.
- **Terrain matters.** Pinewood gives cover (−20% to be hit, +2 DEF), terrace
  hills give high ground (+10% hit, +1 DEF, +1 range), the lantern shrine
  heals 4 HP a round, and the stone bridge is the only dry river crossing.
- **Abilities that combine** (Q, with cooldowns): Pip's Kindle Mark makes a
  foe take +4 damage and +25% to be hit — mark first, then strike. Wren
  sweeps every adjacent raider, Sable pierces cover, Ivo novas an area,
  Mira mends 15 HP and cleanses poison.
- **Status and riders.** Hexers poison (3 HP at the victim's activation),
  brutes and the captain shove their target a tile. Misses tell you why
  ("MISS — cover!").
- **Enemy AI** scores every destination/target pair by expected damage, kill
  security, healer-hunting and counter risk, prefers cover and high ground,
  and keeps slingers out of melee.
- **Two maps that end.** Defeat every raider to win; lose all keepers and the
  lanterns go out. Victory unlocks map 2. Battle log, round banners,
  floating damage, particles and generated sound throughout.

## Controls

| Input | Action |
|---|---|
| Click blue tile | Move the acting keeper |
| Click ringed raider | Preview forecast; click again to strike |
| `Q` / ability button | Use the keeper's ability |
| `A` | Attack targeting |
| `Space` | Wait (end activation) |
| Arrows / `W` `S` `D` + `Enter` | Keyboard cursor + confirm |
| `Tab` | Inspect next keeper |
| `U` | Undo move |
| `Esc` | Cancel targeting/forecast |
| `H` | Help overlay |
| `M` | Mute |
| `R` | Restart map |

## Run it

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Or open `game/index.html` through any static file server. Add `?seed=N` for
a reproducible battle; `?shot=cover|forecast|enemy|victory` renders the
staged screenshot scenes.

## Entry layout

- `main.ts` — Node 22 program that copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `game/` — the playable game: `index.html` plus one-job ES modules under
  `game/src/` (`config`, `state`, `pathfinding`, `combat`, `enemy-ai`,
  `render`, `input`, `audio`, `shots`, `main`, `random`).
- `screenshots/` — four 1280×720 renders of staged in-game scenes.
- `tools/` — Playwright screenshot shooter and headless auto-play playtest.
- `serve.ts`, `shots.json`, `NOTES.md`, `LICENSE` (MIT).

Verify the dossier locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
