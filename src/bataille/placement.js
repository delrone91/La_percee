// Où va chacun : une troupe reçoit un point, et chaque homme en tire sa propre place.

import { HAUTEUR, LARGEUR, procheSurLigne } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';
import { cadrer, disposer, ecartEntre } from '../commun/formation.js';

/** À partir de huit, la troupe partage un même plan de marche. */
export const commun = (l, e) => (l.length >= 8 ? { x: e.x, y: e.y } : null);

export const parDistance = (b, l, e) =>
  [...l].sort((a, c) => Math.hypot(b.x[a] - e.x, b.y[a] - e.y) - Math.hypot(b.x[c] - e.x, b.y[c] - e.y));

export function presTranchee(b, e) {
  for (const t of b.terrain.tranchees.values()) {
    if (t.ech.length > 1 && t.prof.some((p) => p > 120) && procheSurLigne(t.ech, e.x, e.y).d < t.large / 2 + 0.8)
      return true;
  }
  return false;
}

/** Remplit la tranchée autour du point ; renvoie ceux qui n'ont pas trouvé de place. */
export function occuperTranchee(b, l, e) {
  const P = b.places,
    reste = [];
  for (const i of parDistance(b, l, e)) {
    const k = P.meilleure(e.x, e.y, 14 + l.length * 0.75, (p, d) => (P.genre[p] === 'tranchee' ? 0 : 1e3) + d);
    if (k >= 0 && P.genre[k] === 'tranchee') {
      b.occuper(i, k);
      b.versPoint(i, P.x[k], P.y[k], true, false, commun(l, e));
    } else reste.push(i);
  }
  return reste;
}

/** Points serrés autour d'un centre, espacés d'au moins `ecart`. */
export function grappe(e, n, ecart) {
  const r = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2.399963,
      d = ecart * 0.82 * Math.sqrt(k);
    r.push([borner(e.x + Math.cos(a) * d, 2, LARGEUR - 2), borner(e.y + Math.sin(a) * d, 2, HAUTEUR - 2)]);
  }
  return r;
}

/** Range une troupe autour d'un point, face à la direction de marche ou dans la forme demandée (e.forme). Ceux de devant
    vont devant, ceux de gauche à gauche : personne ne se croise. Renvoie la disposition, ou null pour un homme seul. */
export function formation(b, l, e, ordre, poser) {
  if (!l.length) return null;
  if (l.length === 1) {
    poser(l[0], e.x, e.y);
    return null;
  }
  const n = l.length,
    ecart = ecartEntre(ordre, n),
    { cx, cy, dx, dy } = direction(b, l, e),
    rangs = disposer(n, ecart, e.forme || undefined),
    c = cadrer(rangs, e.x, e.y, dx, dy),
    [mx, my] = e.forme ? [c.x, c.y] : [e.x, e.y],
    long = (i) => (b.x[i] - cx) * dx + (b.y[i] - cy) * dy,
    lat = (i) => -(b.x[i] - cx) * dy + (b.y[i] - cy) * dx,
    tri = [...l].sort((a, q) => long(q) - long(a));
  let k = 0;
  for (const rang of rangs) {
    const hommes = tri.slice(k, (k += rang.length)).sort((a, q) => lat(a) - lat(q));
    hommes.forEach((i, r) => {
      const v = rang[r][1] + (b.alea() - 0.5) * ecart * 0.35,
        u = rang[r][0] + (b.alea() - 0.5) * ecart * 0.35;
      let x = mx + dx * u - dy * v,
        y = my + dy * u + dx * v;
      if (b.terrain.mur[b.terrain.case(x, y)]) {
        x += dx * -1.6;
        y += dy * -1.6;
      }
      poser(i, x, y);
    });
  }
  const genre = e.forme ? e.forme.genre : 'rectangle';
  return { genre, x: mx, y: my, angle: Math.atan2(dy, dx), large: c.large, profond: c.profond, n, ecart };
}

/** Le milieu de la troupe, et vers où elle regardera : l'angle demandé, sinon sa direction de marche. */
function direction(b, l, e) {
  let cx = 0,
    cy = 0;
  for (const i of l) {
    cx += b.x[i];
    cy += b.y[i];
  }
  cx /= l.length;
  cy /= l.length;
  const x = e.x - cx,
    y = e.y - cy,
    d = Math.hypot(x, y),
    angle = e.forme ? e.forme.angle : null;
  if (angle !== null) return { cx, cy, dx: Math.cos(angle), dy: Math.sin(angle) };
  if (d < 2) return { cx, cy, dx: 0, dy: b.avant(b.camp(l[0])) };
  return { cx, cy, dx: x / d, dy: y / d };
}

/** Ceux qui ont creusé se postent dans leur tranchée, répartis d'un bout à l'autre. S'il n'y a pas de place
    pour tous, les autres vont dans la tranchée amie la plus proche. */
export function garnir(b, l, t, camp) {
  const P = b.places,
    libres = P.libresDans(t),
    aller = (i, k) => {
      b.occuper(i, k);
      b.versPoint(i, P.x[k], P.y[k], true);
    },
    rang = (i) => {
      let m = 0,
        dm = Infinity;
      t.ech.forEach(([x, y], n) => {
        const d = (x - b.x[i]) ** 2 + (y - b.y[i]) ** 2;
        if (d < dm) {
          dm = d;
          m = n;
        }
      });
      return m;
    };
  const tri = l
      .map((i) => [i, Math.hypot(b.x[i] - t.ech[rang(i)][0], b.y[i] - t.ech[rang(i)][1])])
      .sort((a, c) => a[1] - c[1])
      .map((q) => q[0]),
    dedans = tri
      .slice(0, libres.length)
      .map((i) => [rang(i), i])
      .sort((a, c) => a[0] - c[0]);
  dedans.forEach(([, i], n) => aller(i, libres[Math.floor(((n + 0.5) * libres.length) / dedans.length)]));
  for (const i of tri.slice(libres.length))
    for (const r of [30, 90, 400]) {
      const k = P.meilleure(b.x[i], b.y[i], r, (p, d) => (P.de[p] && P.de[p].camp === camp ? d : Infinity));
      if (k >= 0) {
        aller(i, k);
        break;
      }
    }
}

/** Place les piocheurs le long du front de taille. Renvoie true quand tout est creusé. */
export function repartirPiocheurs(b, m) {
  const t = m.tranchee,
    l = [...m.membres];
  let premier = 0;
  while (premier < t.ech.length && t.travail[premier] >= 1) premier++;
  if (premier >= t.ech.length) {
    t.prevue = false;
    t.change = true;
    return true;
  }
  const a = [];
  for (let k = premier; k < t.ech.length && a.length < Math.max(2, Math.ceil(l.length * 0.75)); k++)
    if (t.travail[k] < 1) a.push(k);
  // On garde l'ordre des places pour que les hommes ne se croisent pas.
  const s = (i) => {
    let q = 0,
      dm = Infinity;
    for (let k = 0; k < t.ech.length; k += 2) {
      const d = (t.ech[k][0] - b.x[i]) ** 2 + (t.ech[k][1] - b.y[i]) ** 2;
      if (d < dm) {
        dm = d;
        q = k;
      }
    }
    return q;
  };
  const rang = new Map(l.map((i) => [i, s(i)]));
  l.sort((p, q) => rang.get(p) - rang.get(q));
  m.poste ||= new Map();
  l.forEach((i, n) => {
    const k = a[Math.floor((n * a.length) / l.length)];
    m.poste.set(i, k);
    const p = t.ech[Math.max(0, k - 1)],
      q = t.ech[Math.min(t.ech.length - 1, k + 1)],
      h = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
      c = ((n % 3) - 1) * 0.75;
    const x = t.ech[k][0] - ((q[1] - p[1]) / h) * c,
      y = t.ech[k][1] + ((q[0] - p[0]) / h) * c;
    if (Math.hypot(b.butX[i] - x, b.butY[i] - y) > 0.9 || Math.hypot(b.x[i] - x, b.y[i] - y) > 2) {
      if (b.arrive[i] || Math.hypot(b.butX[i] - x, b.butY[i] - y) > 2)
        b.versPoint(i, x, y, Math.hypot(b.x[i] - x, b.y[i] - y) > 12);
    }
  });
  return false;
}
