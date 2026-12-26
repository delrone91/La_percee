// Le contour des tranchées prévues. Celles d'un même ordre forment un seul réseau : leurs bords s'ouvrent
// aux carrefours, et là où elles rejoignent une tranchée déjà creusée.

import { procheSurLigne } from '../commun/terrain.js';

const MORDRE = 0.08; // mètres : un bord entre un peu dans la tranchée voisine, pour ne pas laisser de trou

const boite = ({ pts, large }) => {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const m = large / 2;
  return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
};
const secoupent = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Le bord d'une tranchée, à d mètres de son axe (négatif : de l'autre côté). i : le rang du point d'origine. */
function bord({ pts }, d) {
  return pts.map(([x, y], i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - ((b[1] - a[1]) / l) * d, y + ((b[0] - a[0]) / l) * d, i];
  });
}

/** Coupe une ligne partout où elle passe dans une des tranchées `autres`. Renvoie les morceaux visibles. */
function decouper(ligne, autres) {
  const cache = ([x, y]) => autres.some((o) => procheSurLigne(o.pts, x, y).d < o.large / 2 - MORDRE),
    morceaux = [];
  // Le point où l'on passe du visible au caché, à quelques centimètres près.
  const limite = (vu, masque) => {
    let [a, b] = [vu, masque];
    for (let n = 0; n < 5; n++) {
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, vu[2]];
      if (cache(m)) b = m;
      else a = m;
    }
    return a;
  };
  let morceau = null,
    avant = null;
  for (const p of ligne) {
    const masque = cache(p);
    if (!masque) {
      if (!morceau) morceaux.push((morceau = avant ? [limite(p, avant)] : []));
      morceau.push(p);
    } else if (morceau) {
      morceau.push(limite(avant, p));
      morceau = null;
    }
    avant = p;
  }
  return morceaux.filter((m) => m.length > 1);
}

/** tranchees : [{ pts, large }] d'un même ordre, un point par mètre ; creusees : celles qui existent déjà.
    Renvoie pour chacune ses deux bords et son axe, en morceaux de points [x, y, rang]. */
export function reseau(tranchees, creusees = []) {
  const B = tranchees.map(boite),
    C = creusees.map(boite);
  return tranchees.map((t, k) => {
    const dessus = creusees.filter((_, i) => secoupent(B[k], C[i])),
      autres = [...dessus, ...tranchees.filter((_, i) => i !== k && secoupent(B[k], B[i]))];
    return {
      bords: [t.large / 2, -t.large / 2].flatMap((d) => decouper(bord(t, d), autres)),
      axe: decouper(bord(t, 0), dessus),
    };
  });
}
