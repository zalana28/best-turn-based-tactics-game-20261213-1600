// Lanternfall Vale — static design data: board geometry, terrain rules,
// unit classes, abilities and the two battle maps. No logic lives here;
// state.js turns these tables into a live battle.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const COLS = 12;
export const ROWS = 9;
export const TILE = 66;
export const BOARD_X = 20;
export const BOARD_Y = 92;
export const PANEL_X = 828;
export const PANEL_W = 432;

// Terrain keyed by the character used in the map rows below.
// cost: movement points to enter (Infinity = impassable).
// cover: hit-chance penalty for anyone attacking a unit standing here.
// def: flat damage reduction for the unit standing here.
// rangeBonus: extra max range for ranged units standing here (high ground).
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, cover: 0, def: 0, rangeBonus: 0, note: 'Open ground.' },
  'F': { name: 'Pinewood', cost: 2, cover: 20, def: 2, rangeBonus: 0, note: 'Cover: attackers −20% hit, +2 DEF. Costs 2 to enter.' },
  'H': { name: 'Terrace Hill', cost: 2, cover: 0, def: 1, rangeBonus: 1, note: 'High ground: +1 range, +10% hit, +1 DEF. Costs 2 to enter.' },
  'W': { name: 'River', cost: Infinity, cover: 0, def: 0, rangeBonus: 0, note: 'Impassable water.' },
  'B': { name: 'Stone Bridge', cost: 1, cover: 0, def: 0, rangeBonus: 0, note: 'The only dry crossing — a natural chokepoint.' },
  'R': { name: 'Crag Rock', cost: Infinity, cover: 0, def: 0, rangeBonus: 0, note: 'Impassable rock.' },
  'S': { name: 'Lantern Shrine', cost: 1, cover: 10, def: 1, rangeBonus: 0, note: 'Sacred light: +10% cover, +1 DEF, heals 4 HP each round.' },
};

// Abilities: every class owns one. cooldown is counted in that unit's own
// activations. kind decides how combat.js resolves it:
//   sweep  — hits every adjacent enemy
//   pierce — single target, ignores cover and half of DEF
//   nova   — area blast on a chosen tile (radius 1), enemies only
//   mend   — heal an ally and cleanse poison
//   mark   — no damage; marked foes take +4 damage and +25% to be hit
export const ABILITIES = {
  sweep:  { name: 'Lantern Sweep', key: 'Q', cooldown: 3, kind: 'sweep',  minRange: 1, maxRange: 1, text: 'Strike ALL adjacent enemies for 75% damage.' },
  pierce: { name: 'Piercing Shot', key: 'Q', cooldown: 2, kind: 'pierce', minRange: 2, maxRange: 3, text: 'Ignores cover, halves DEF, +4 damage.' },
  nova:   { name: 'Ember Nova',    key: 'Q', cooldown: 3, kind: 'nova',   minRange: 1, maxRange: 2, text: 'Blast a tile: 9 damage to enemies within radius 1.' },
  mend:   { name: 'Mend Light',    key: 'Q', cooldown: 2, kind: 'mend',   minRange: 0, maxRange: 2, text: 'Heal an ally for 15 HP and cleanse poison.' },
  mark:   { name: 'Kindle Mark',   key: 'Q', cooldown: 2, kind: 'mark',   minRange: 1, maxRange: 3, text: 'Mark a foe 2 rounds: +4 damage taken, +25% to be hit.' },
};

// Unit classes. spd drives the initiative (turn) order — fastest acts first,
// both sides interleaved. range is [min, max] in Manhattan tiles.
export const CLASSES = {
  blade:  { title: 'Blade',        glyph: 'sword',  hp: 36, atk: 14, def: 5, move: 5, spd: 7,  hit: 88, range: [1, 1], ability: 'sweep',  color: '#f2b04a' },
  archer: { title: 'Archer',       glyph: 'bow',    hp: 26, atk: 12, def: 3, move: 4, spd: 8,  hit: 86, range: [2, 3], ability: 'pierce', color: '#7fd08a' },
  mage:   { title: 'Embermage',    glyph: 'flame',  hp: 24, atk: 15, def: 2, move: 4, spd: 5,  hit: 82, range: [1, 2], ability: 'nova',   color: '#ff7a59' },
  keeper: { title: 'Lanternkeeper', glyph: 'lantern', hp: 29, atk: 9, def: 3, move: 4, spd: 6, hit: 85, range: [1, 1], ability: 'mend',  color: '#ffe08a' },
  scout:  { title: 'Scout',        glyph: 'eye',    hp: 28, atk: 11, def: 3, move: 7, spd: 11, hit: 90, range: [1, 1], ability: 'mark',   color: '#6fd3e7' },
  raider: { title: 'Dusk Raider',  glyph: 'axe',    hp: 24, atk: 9, def: 2, move: 5, spd: 7,  hit: 84, range: [1, 1], ability: null,     color: '#c65b6e' },
  slinger:{ title: 'Slinger',      glyph: 'sling',  hp: 18, atk: 8, def: 1, move: 4, spd: 9,  hit: 84, range: [2, 3], ability: null,     color: '#b07fd0' },
  brute:  { title: 'Brute',        glyph: 'club',   hp: 36, atk: 13, def: 3, move: 4, spd: 4,  hit: 80, range: [1, 1], ability: null,     color: '#9c4a3c', knockback: true },
  hexer:  { title: 'Hexer',        glyph: 'hex',    hp: 19, atk: 8,  def: 1, move: 4, spd: 6,  hit: 86, range: [1, 2], ability: null,     color: '#8a6fe8', poison: true },
  captain:{ title: 'Raider Captain', glyph: 'banner', hp: 36, atk: 13, def: 4, move: 5, spd: 8, hit: 88, range: [1, 1], ability: null,   color: '#e04a5a', knockback: true },
};

// The keeper squad — same five heroes on both maps.
export const SQUAD = [
  { cls: 'scout',  name: 'Pip' },
  { cls: 'archer', name: 'Sable' },
  { cls: 'blade',  name: 'Wren' },
  { cls: 'keeper', name: 'Mira' },
  { cls: 'mage',   name: 'Ivo' },
];

// Two maps. rows are terrain strings, 12 wide x 9 tall. spawns are [x, y].
export const MAPS = [
  {
    name: 'Map 1 — The Bridge at Dusk',
    story: 'Dusk raiders are crossing the river to snuff the vale lanterns. Hold the bridge, use the pinewood, and drive them off.',
    rows: [
      '..FF....W.F.',
      '.F..HH..W..F',
      '....HH..W...',
      '.FF.....B.F.',
      '...S....B...',
      '.F......B.H.',
      '....RR..W.HH',
      '..F.RR..W...',
      '.....F..W.FF',
    ],
    playerSpawns: [[2, 4], [1, 3], [3, 4], [2, 5], [1, 5]],
    enemies: [
      { cls: 'raider', name: 'Ghor', at: [9, 3] },
      { cls: 'raider', name: 'Vex', at: [10, 4] },
      { cls: 'slinger', name: 'Nix', at: [10, 2] },
      { cls: 'hexer', name: 'Moth', at: [11, 5] },
      { cls: 'raider', name: 'Rusk', at: [9, 5] },
      { cls: 'brute', name: 'Ogrun', at: [10, 6] },
      { cls: 'slinger', name: 'Pell', at: [11, 3] },
    ],
  },
  {
    name: 'Map 2 — Shrine of the Last Light',
    story: 'The raiders regrouped at the hill shrine with their captain. Retake the terraces before the last lantern goes out.',
    rows: [
      '.FF..HH..FF.',
      'F...HHHH...F',
      '....HSS H...'.replace(' ', '.'),
      '.FF..HH..FF.',
      '.....BB.....',
      '..R..WW..R..',
      '.F...WW...F.',
      '....RWW R...'.replace(' ', '.'),
      '..F..WW..F..',
    ],
    playerSpawns: [[2, 7], [1, 6], [3, 7], [2, 8], [4, 8]],
    enemies: [
      { cls: 'captain', name: 'Captain Varg', at: [6, 2] },
      { cls: 'raider', name: 'Ghor', at: [4, 3] },
      { cls: 'raider', name: 'Vex', at: [8, 3] },
      { cls: 'hexer', name: 'Moth', at: [5, 1] },
      { cls: 'slinger', name: 'Nix', at: [8, 1] },
      { cls: 'brute', name: 'Ogrun', at: [6, 4] },
      { cls: 'raider', name: 'Rusk', at: [9, 4] },
    ],
  },
];

export const CRIT_CHANCE = 10;      // percent, damage x1.5
export const POISON_DAMAGE = 3;     // at the start of the victim's activation
export const SHRINE_HEAL = 4;       // at the start of each round
