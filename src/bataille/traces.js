// Dessiner une tranchée, pour l'IA : des tracés, sans rien décider.

import { HAUTEUR, LARGEUR } from '../commun/terrain.js';

/** La longueur d'un tracé, en mètres. */
export const longueur = (l) =>
  l.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0);

/** Un boyau en zigzag : un tir dans l'axe ne le prend pas en enfilade. */
export function zigzag(a, b, large) {
  const d = Math.hypot(b.x - a.x, b.y - a.y),
    n = Math.max(1, Math.round(d / 9)),
    ux = (b.x - a.x) / (d || 1),
    uy = (b.y - a.y) / (d || 1),
    r = [[a.x, a.y]];
  for (let k = 1; k < n; k++) {
    const c = k % 2 ? large : -large;
    r.push([a.x + (ux * d * k) / n - uy * c, a.y + (uy * d * k) / n + ux * c]);
  }
  r.push([b.x, b.y]);
  return r;
}

/** Le point le plus proche des tranchées déjà creusées d'un camp, ou null. */
export function trancheeProche(terrain, camp, x, y) {
  let m = null;
  for (const t of terrain.tranchees.values())
    if (t.camp === camp)
      t.ech.forEach(([p, q], i) => {
        const d = Math.hypot(p - x, q - y);
        if (t.prof[i] > 200 && (!m || d < m.d)) m = { x: p, y: q, d };
      });
  return m;
}

/** Un tracé s'arrête avant un mur ou le bord du secteur. */
export function tracerLibre(terrain, trace) {
  const pres = [
      [0, 0],
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ],
    r = [trace[0]];
  for (const [x, y] of trace.slice(1)) {
    const [px, py] = r[r.length - 1],
      n = Math.ceil(Math.hypot(x - px, y - py));
    for (let k = 1; k <= n; k++) {
      const a = px + ((x - px) * k) / n,
        b = py + ((y - py) * k) / n;
      if (
        a < 4 ||
        b < 4 ||
        a > LARGEUR - 4 ||
        b > HAUTEUR - 4 ||
        pres.some(([u, w]) => terrain.mur[terrain.case(a + u, b + w)])
      )
        return r;
    }
    r.push([x, y]);
  }
  return r;
}
