// Hasard reproductible : la même graine donne toujours la même bataille.

export function creerAlea(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hachage(x, y, g) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(g, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Bruit lisse entre 0 et 1. */
export function bruit(x, y, g = 0) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi;
  const u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const a = hachage(xi, yi, g),
    b = hachage(xi + 1, yi, g),
    c = hachage(xi, yi + 1, g),
    d = hachage(xi + 1, yi + 1, g);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Somme de plusieurs bruits de plus en plus fins, entre 0 et 1. */
export function relief(x, y, octaves = 4, g = 0) {
  let s = 0,
    a = 0.5,
    t = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * bruit(x, y, g + i);
    t += a;
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return s / t;
}

export const borner = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lisse = (a, b, x) => {
  const t = borner((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
