// Seeded random numbers (mulberry32) so every sector is procedural but
// reproducible from its seed — the same seed always grows the same sector.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick one item from an array with a seeded rng.
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

// A float in [min, max) from a seeded rng.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

// Random point on a ring around a centre, between radius min and max.
export function ringPoint(rng, cx, cy, minR, maxR) {
  const a = rng() * Math.PI * 2;
  const r = range(rng, minR, maxR);
  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
}
