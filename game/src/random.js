// Seeded PRNG (mulberry32) so battles and screenshot scenes are
// reproducible: the same ?seed= always rolls the same hit dice.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return {
    next() {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    // Integer in [0, n).
    int(n) { return Math.floor(this.next() * n); },
    // A d100 roll: true when it lands under `chance` percent.
    roll(chance) { return this.next() * 100 < chance; },
  };
}

// Stable per-tile hash for decorative scatter (grass tufts, pebbles).
// Pure function of coordinates — no state, identical every frame.
export function tileHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
