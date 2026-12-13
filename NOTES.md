# Lanternfall Vale — design & verification notes

## Design

Original theme: five lantern keepers defend a terraced valley at dusk
against raiders crossing a river bridge (map 1), then retake a hill shrine
from their captain (map 2). All names, art (canvas-drawn tokens/terrain)
and sounds (WebAudio synth) are original to this entry.

Systems, mapped to the judging criteria:

- **Complete tactics shown**: 12×9 grid with terrain art, units with MOV /
  RNG / ATK / DEF / SPD / HIT on the unit card, initiative turn-order bar
  (both sides interleaved by speed, current/done/dead marked), enemy force
  of 7 on each map, win and defeat screens with battle stats.
- **Depth**: terrain (pinewood cover, hill high ground +range, shrine heal,
  river + bridge chokepoint, impassable rock), five distinct keeper classes
  with cooldown abilities designed to combine (mark → strike, mend +
  cleanse, area nova, sweep, cover-piercing shot), poison and mark status
  effects, knockback riders, counter-attacks, archer minimum range.
- **Polish**: movement-range highlight with path preview and undo, attack
  ring + target rings, damage forecast panel (hit %, damage, crit, counter,
  lethal flag, named reasons), miss feedback with cause, floating damage,
  particles, lunge/flash animation, round banners, battle log, title and
  help overlays, generated sound with mute, full keyboard play.

Enemy AI (`game/src/enemy-ai.js`) evaluates every reachable destination ×
target by expected damage, kill bonus, wounded/healer focus, counter risk
and ground value; ranged raiders avoid ending next to melee keepers; if no
attack is reachable it advances to the best defensive tile.

## Source layout (one job per file)

- `game/src/config.js` — board geometry, terrain rules, classes, abilities, maps
- `game/src/random.js` — seeded PRNG + per-tile decorative hash
- `game/src/state.js` — battle construction, initiative queue, log, win/lose
- `game/src/pathfinding.js` — Dijkstra movement, path reconstruction, attack rings
- `game/src/combat.js` — forecasts, strike/counter resolution, abilities, status
- `game/src/enemy-ai.js` — raider activation planning
- `game/src/render.js` — all canvas drawing + button layout shared with input
- `game/src/input.js` — mouse/keyboard wiring, canvas fitting
- `game/src/audio.js` — WebAudio bleeps
- `game/src/shots.js` — staged screenshot scenes using live highlight code
- `game/src/main.js` — activation state machine, animation, debug hook

## Verification

- Screenshots: `tools/shots.mjs` renders the four `?shot=` scenes at
  1280×720 via Playwright headless Chromium; shot mode paints a few frames
  then stops the rAF loop so captures are deterministic. 0 console errors.
- Playtest: `tools/playtest.mjs` loads the title screen, starts map 1 and
  auto-plays keeper activations (greedy policy in the `__lanternfall`
  debug hook) while enemy AI runs, until the battle ends. Seed 7 result:
  victory in round 6, 22 keeper activations, 3 keepers standing,
  0 console errors.
- Dossier: `main.ts` run twice into separate output dirs; `dossier.json`
  sha256 compared byte-identical.
- Balance: `tools/simulate.mjs` plays both sides in pure Node (enemy AI vs
  a greedy keeper policy with no mark/nova/sweep/pierce and no terrain
  play). Over 30 seeds: map 1 greedy keepers win 25/30 (avg 6.0 rounds,
  2.2 keepers standing), map 2 win 10/30 (avg 6.8 rounds) — a human using
  abilities and cover should do strictly better on both.
