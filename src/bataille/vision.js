// Ce que chaque camp voit : une grille de 2 m. 0 : caché, 1 : vu de loin, 2 : vu de près (ou d'un
// observatoire), jusqu'au fond des tranchées.

import { LARGEUR, HAUTEUR, quandSecteur } from '../commun/terrain.js';
import { VUE } from '../commun/regles.js';

const PAS_VUE = 2;
export let VX, VY;
quandSecteur(() => {
  VX = Math.ceil(LARGEUR / PAS_VUE);
  VY = Math.ceil(HAUTEUR / PAS_VUE);
});

// Assez de rayons pour qu'il n'y ait pas de trou entre deux. Un observatoire voit loin et souvent
// seul : il lui en faut davantage.
const eventails = new Map();
function eventail(loin) {
  let e = eventails.get(loin);
  if (!e) {
    const n = Math.ceil((Math.PI * 2 * loin) / (PAS_VUE * (loin > VUE.loin ? 0.45 : 0.75)));
    e = {
      n,
      cos: Float32Array.from({ length: n }, (_, i) => Math.cos((i / n) * Math.PI * 2)),
      sin: Float32Array.from({ length: n }, (_, i) => Math.sin((i / n) * Math.PI * 2)),
    };
    eventails.set(loin, e);
  }
  return e;
}

export class Vision {
  constructor(terrain) {
    this.terrain = terrain;
    this.sol = new Float32Array(VX * VY);
    for (let j = 0; j < VY; j++)
      for (let i = 0; i < VX; i++) {
        const x = (i + 0.5) * PAS_VUE,
          y = (j + 0.5) * PAS_VUE;
        let h = terrain.hauteur(x, y);
        for (const [a, b] of [
          [-0.5, -0.5],
          [0.5, -0.5],
          [-0.5, 0.5],
          [0.5, 0.5],
        ])
          if (terrain.mur[terrain.case(x + a, y + b)]) {
            h += 2.2;
            break;
          }
        this.sol[j * VX + i] = h;
      }
    this.grille = new Uint8Array(VX * VY);
    this.deja = new Set();
  }

  commencer() {
    this.grille.fill(0);
    this.deja.clear();
  }

  /** Ajoute un guetteur. Ceux qui sont côte à côte ne comptent qu'une fois. */
  guetteur(x, y, oeil, loin = VUE.loin, pres = VUE.pres) {
    const cle = ((y / 4) | 0) * 1000 + ((x / 4) | 0);
    if (loin === VUE.loin) {
      if (this.deja.has(cle)) return;
      this.deja.add(cle);
    }
    const { sol, grille } = this,
      z = oeil,
      n = Math.floor(loin / PAS_VUE),
      np = pres / PAS_VUE;
    const cx = x / PAS_VUE,
      cy = y / PAS_VUE,
      rayons = eventail(loin);
    grille[Math.min(VY - 1, cy | 0) * VX + Math.min(VX - 1, cx | 0)] = 2;
    for (let r = 0; r < rayons.n; r++) {
      const c = rayons.cos[r],
        s = rayons.sin[r];
      let max = -Infinity;
      for (let k = 1; k <= n; k++) {
        const i = (cx + c * k) | 0,
          j = (cy + s * k) | 0;
        if (i < 0 || j < 0 || i >= VX || j >= VY || cx + c * k < 0 || cy + s * k < 0) break;
        const q = j * VX + i,
          d = k * PAS_VUE,
          pente = (sol[q] - z) / d;
        if ((sol[q] + 1.2 - z) / d >= max) {
          const v = k <= np ? 2 : 1;
          if (v > grille[q]) grille[q] = v;
        }
        if (pente > max) max = pente;
      }
    }
  }

  voit(x, y) {
    return this.grille[
      Math.min(VY - 1, Math.max(0, (y / PAS_VUE) | 0)) * VX + Math.min(VX - 1, Math.max(0, (x / PAS_VUE) | 0))
    ];
  }
}

/** Le tir passe-t-il ? za et zb : hauteurs de l'arme et de la cible. */
export function ligneDeTir(t, ax, ay, za, bx, by, zb) {
  const d = Math.hypot(bx - ax, by - ay),
    n = Math.ceil(d / 1.5);
  for (let i = 1; i < n; i++) {
    const u = i / n,
      x = ax + (bx - ax) * u,
      y = ay + (by - ay) * u,
      z = za + (zb - za) * u;
    if (t.hauteur(x, y) > z + 0.05) return false;
    if (i > 1 && i < n - 1 && t.mur[t.case(x, y)] && t.hauteur(x, y) + 1.5 > z) return false;
  }
  return true;
}
