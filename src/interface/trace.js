// Le tracé d'une tranchée : c'est le joueur qui le dessine, d'un trait ou point par point. Il part d'où
// il veut ; près d'une tranchée existante, il s'accroche à ses points d'attache.

import { dureeCreuser } from '../commun/regles.js';

export const longueur = (p) =>
  p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

/** « 26 m, 1 min 10 » */
export function resume(trace, n) {
  const l = Math.round(longueur(trace)),
    s = Math.round(dureeCreuser(longueur(trace), n) / 5) * 5 || 5,
    m = Math.floor(s / 60),
    r = s % 60;
  return `${l} m, ${m ? `${m} min${r ? ' ' + String(r).padStart(2, '0') : ''}` : `${r} s`}`;
}

/** Ajoute un point au bout du tracé. Un point presque au même endroit ne change rien. */
export function prolonger(p, q) {
  const f = p[p.length - 1];
  return f && Math.hypot(q[0] - f[0], q[1] - f[1]) < 0.3 ? p : [...p, [...q]];
}

/** « 3 tranchées, 58 m, 1 min 20 » : toutes creusées en même temps par n soldats. */
export function resumer(liste, n) {
  const l = liste.reduce((s, t) => s + longueur(t), 0),
    r = resume(
      [
        [0, 0],
        [l, 0],
      ],
      n,
    );
  return liste.length > 1 ? `${liste.length} tranchées, ${r}` : r;
}

/** Les points d'attache : tous les `pas` mètres, bouts compris, le long de ce qui est creusé et de ce que `camp` a prévu. */
export function attaches(tranchees, pas, camp = null) {
  const r = [],
    pris = new Map(),
    c = pas * 0.6,
    cle = (i, j) => i * 1e4 + j;
  const libre = (x, y) => {
    const i = Math.floor(x / c),
      j = Math.floor(y / c);
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++)
        for (const q of pris.get(cle(i + a, j + b)) || []) if (Math.hypot(q[0] - x, q[1] - y) < c) return false;
    const k = cle(i, j);
    if (!pris.has(k)) pris.set(k, []);
    pris.get(k).push([x, y]);
    return true;
  };
  for (const t of tranchees) {
    const fin = t.ech.length - 1,
      n = Math.max(1, Math.round(fin / pas));
    if (fin < 1) continue;
    for (let k = 0; k <= n; k++) {
      const i = Math.round((k * fin) / n),
        [x, y] = t.ech[i];
      if ((t.prof[i] >= 200 || (t.prevue && t.camp === camp)) && libre(x, y)) r.push({ x, y, camp: t.camp });
    }
  }
  return r;
}

/** Adoucit les angles d'un tracé (Chaikin). */
export function arrondir(p, fois = 2) {
  for (let f = 0; f < fois && p.length > 2; f++) {
    const r = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i],
        [bx, by] = p[i + 1];
      if (i) r.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
      if (i < p.length - 2) r.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    r.push(p[p.length - 1]);
    p = r;
  }
  return p;
}
