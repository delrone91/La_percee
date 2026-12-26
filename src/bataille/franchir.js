// Franchir des barbelés en groupe : le premier arrivé s'agenouille et coupe. Les autres ne l'attendent
// pas, ils se faufilent dans les fils, lentement ; dès que la brèche est ouverte, ceux qui ne sont pas
// encore passés la prennent. Un soldat seul se faufile, sans couper.

import * as R from '../commun/regles.js';

const { POSE, COUPER, DT } = R,
  DEMI = 2.4,
  DETOUR = 30;

/** Le barbelé encore en place le plus proche d'un point. */
function filPres(b, x, y) {
  let m = -1,
    dm = 4;
  b.terrain.barbeles.forEach((f, n) => {
    if (f.coupe || Math.abs(f.x - x) > 6 || Math.abs(f.y - y) > 6) return;
    const c = Math.cos(f.angle),
      s = Math.sin(f.angle),
      u = Math.max(-DEMI, Math.min(DEMI, (x - f.x) * c + (y - f.y) * s)),
      d = Math.hypot(f.x + c * u - x, f.y + s * u - y);
    if (d < dm) {
      dm = d;
      m = n;
    }
  });
  return m;
}

/** Les fils sont-ils juste devant ce soldat, sur son chemin ? */
function devant(b, i) {
  const t = b.terrain,
    x = b.x[i],
    y = b.y[i];
  if (t.fil[t.case(x, y)]) return null; // déjà dedans : il finit de passer
  const [tx, ty] = b.prochain(i),
    d = Math.hypot(tx - x, ty - y);
  if (d < 0.3) return null;
  for (const p of [0.5, 1]) {
    const q = Math.min(p, d) / d,
      a = x + (tx - x) * q,
      c = y + (ty - y) * q;
    if (t.fil[t.case(a, c)]) return [a, c];
  }
  return null;
}

/** Appelée avant chaque pas. Renvoie true si le soldat reste sur place pour couper. */
export function franchir(b, i) {
  const m = b.mission[i];
  if (!m || m.membres.size < 2 || b.arrive[i]) return false;
  const l = (m.breches ||= []),
    mienne = l.find((q) => q.par === i && !q.faite),
    loin = (q, k) => Math.hypot(q.x - b.x[k], q.y - b.y[k]);
  if (mienne) {
    b.pose[i] = POSE.genou;
    b.tourner(i, mienne.x, mienne.y);
    mienne.reste -= DT;
    if (mienne.reste > 0) return true;
    mienne.faite = true;
    b.ouvrir(mienne.n);
    // Tout le groupe passe par là, sauf ceux qui sont trop loin ou qui coupent ailleurs.
    for (const k of m.membres)
      if (!b.arrive[k] && loin(mienne, k) < DETOUR && !l.some((q) => q.par === k && !q.faite)) {
        mienne.passes.add(k);
        b.parLaBreche(k);
      }
    return true;
  }
  const p = devant(b, i);
  if (!p) return false;
  const chantier = l.find((q) => !q.faite && loin(q, i) < (m.membres.size > COUPER.groupe ? COUPER.front : DETOUR));
  if (chantier) {
    if (b.mission[chantier.par] === m && b.vivant(chantier.par)) return false;
    chantier.par = i;
    return true;
  } // quelqu'un coupe déjà : on passe. S'il est tombé, un autre prend sa place
  const ouverte = l.find((q) => q.faite && loin(q, i) < DETOUR);
  if (ouverte) {
    if (!ouverte.passes.has(i)) {
      ouverte.passes.add(i);
      b.parLaBreche(i);
    }
    return false;
  }
  const n = filPres(b, ...p);
  if (n < 0) return false;
  l.push({ n, x: p[0], y: p[1], par: i, reste: COUPER.duree, passes: new Set(), faite: false });
  return true;
}
