// Les abris : une place par soldat, dans les tranchées, les trous d'obus et derrière les murs.

import { LARGEUR, HAUTEUR, quandSecteur } from '../commun/terrain.js';

const PAS = 8;
let GX, GY;
quandSecteur(() => {
  GX = Math.ceil(LARGEUR / PAS);
  GY = Math.ceil(HAUTEUR / PAS);
});

export class Places {
  constructor(terrain) {
    this.x = [];
    this.y = [];
    this.valeur = [];
    this.genre = [];
    this.par = [];
    this.de = []; // de : la tranchée où se trouve la place
    this.cases = Array.from({ length: GX * GY }, () => []);
    for (const c of terrain.crateres) {
      if (c.r < 1.5) continue;
      const n = Math.max(1, Math.round(c.r * (c.grand ? 1.6 : 1.1)));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + c.x;
        this.ajouter(c.x + Math.cos(a) * c.r * 0.55, c.y + Math.sin(a) * c.r * 0.55, 0.55, 'trou');
      }
    }
    for (const [ax, ay, bx, by] of terrain.murs) {
      const l = Math.hypot(bx - ax, by - ay),
        nx = -(by - ay) / l,
        ny = (bx - ax) / l;
      for (let s = 1; s < l - 0.4; s += 1.5)
        for (const c of [-1, 1])
          this.ajouter(ax + ((bx - ax) * s) / l + nx * c * 1.1, ay + ((by - ay) * s) / l + ny * c * 1.1, 0.65, 'mur');
    }
  }

  ajouter(x, y, valeur, genre, de = null) {
    if (x < 1 || y < 1 || x > LARGEUR - 1 || y > HAUTEUR - 1) return -1;
    const i = this.x.length;
    this.x.push(x);
    this.y.push(y);
    this.valeur.push(valeur);
    this.genre.push(genre);
    this.par.push(-1);
    this.de.push(de);
    this.cases[((y / PAS) | 0) * GX + ((x / PAS) | 0)].push(i);
    return i;
  }

  /** Une place par mètre de tranchée, en quinconce. */
  tranchee(t, i) {
    const a = t.ech[Math.max(0, i - 1)],
      b = t.ech[Math.min(t.ech.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      c = (i % 2 ? 1 : -1) * Math.min(0.5, t.large * 0.2);
    return this.ajouter(t.ech[i][0] - ((b[1] - a[1]) / l) * c, t.ech[i][1] + ((b[0] - a[0]) / l) * c, 1, 'tranchee', t);
  }

  /** Les places libres d'une tranchée, d'un bout à l'autre. */
  libresDans(t) {
    const l = [];
    for (let k = 0; k < this.de.length; k++) if (this.de[k] === t && this.par[k] === -1) l.push(k);
    const s = (k) =>
      t.ech.reduce(
        (m, [x, y], i) => {
          const d = (x - this.x[k]) ** 2 + (y - this.y[k]) ** 2;
          return d < m[1] ? [i, d] : m;
        },
        [0, Infinity],
      )[0];
    return l
      .map((k) => [s(k), k])
      .sort((a, b) => a[0] - b[0])
      .map((q) => q[1]);
  }

  /** Parcourt les places à moins de r mètres. */
  autour(x, y, r, f) {
    const i0 = Math.max(0, ((x - r) / PAS) | 0),
      i1 = Math.min(GX - 1, ((x + r) / PAS) | 0),
      j0 = Math.max(0, ((y - r) / PAS) | 0),
      j1 = Math.min(GY - 1, ((y + r) / PAS) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        for (const k of this.cases[j * GX + i]) {
          const d = Math.hypot(this.x[k] - x, this.y[k] - y);
          if (d <= r) f(k, d);
        }
  }

  /** La meilleure place libre autour d'un point, pour un soldat donné. Plus la note est basse, mieux c'est. */
  meilleure(x, y, r, noter) {
    let m = -1,
      note = Infinity;
    this.autour(x, y, r, (k, d) => {
      if (this.par[k] !== -1) return;
      const n = noter(k, d);
      if (n < note) {
        note = n;
        m = k;
      }
    });
    return m;
  }
}
