// STEEL DECK — Carrier Ops. Seeded randomness: the same seed always builds the
// same sea, the same ring course and the same cloud layout, so a screenshot and a
// headless sim of one seed always agree with each other.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function range(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

// Smooth 1-D value noise: a few octaves of interpolated random knots. Used for the
// swell height field and for the lateral meander of the ring course.
export function makeNoise1D(seed, knots = 24) {
  const rng = makeRng(seed * 7919 + 13);
  const values = [];
  for (let i = 0; i < knots; i += 1) values.push(rng() * 2 - 1);
  function smooth(t) {
    return t * t * (3 - 2 * t);
  }
  return function noise(x) {
    const scaled = x * (knots - 1);
    const i = Math.floor(scaled);
    const f = scaled - i;
    const a = values[Math.max(0, Math.min(knots - 1, i))];
    const b = values[Math.max(0, Math.min(knots - 1, i + 1))];
    return a + (b - a) * smooth(f);
  };
}

// Cheap 2-D value noise for the sea surface grain and the cloud placement.
export function makeNoise2D(seed) {
  const rng = makeRng(seed * 104729 + 7);
  const grid = [];
  const N = 32;
  for (let i = 0; i < N * N; i += 1) grid.push(rng() * 2 - 1);
  function fade(t) {
    return t * t * (3 - 2 * t);
  }
  return function noise(x, y) {
    const gx = ((x % N) + N) % N;
    const gy = ((y % N) + N) % N;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = (x0 + 1) % N;
    const y1 = (y0 + 1) % N;
    const fx = fade(gx - x0);
    const fy = fade(gy - y0);
    const v00 = grid[y0 * N + x0];
    const v10 = grid[y0 * N + x1];
    const v01 = grid[y1 * N + x0];
    const v11 = grid[y1 * N + x1];
    return v00 + (v10 - v00) * fx + (v01 - v00) * fy + (v11 - v10 - v01 + v00) * fx * fy;
  };
}
