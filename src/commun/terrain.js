// Le terrain, partagé par le calcul de la bataille et par l'affichage. Il se reconstruit à
// l'identique à partir de la carte : seules les tranchées creusées circulent dans les messages.

import { ECHELLE } from './carte.js';
import { SECTEURS, secteurPour } from './secteurs.js';
import { creerAlea, relief, bruit, borner, lisse } from './alea.js';

export const PROFONDEUR = 1.9; // profondeur d'une tranchée finie, en mètres
const PAS_FIN = 0.5; // finesse de la grille des tranchées
const E = ECHELLE;

// Le secteur en cours. Ces valeurs changent quand on en choisit un autre : ne pas les recopier dans une
// constante au chargement, mais dans une fonction donnée à quandSecteur.
export let LARGEUR,
  HAUTEUR,
  POSTES,
  POSITIONS,
  FERMES,
  AIRE,
  secteur = null;
let C = null;
const suivre = [];
/** f est appelée tout de suite, puis à chaque changement de secteur. */
export function quandSecteur(f) {
  suivre.push(f);
  f();
}
export { secteurPour };
export function choisirSecteur(nom = 'ferme') {
  if (nom === secteur) return;
  secteur = nom;
  C = SECTEURS[nom];
  LARGEUR = C.l * E;
  HAUTEUR = C.h * E;
  AIRE = (C.l * C.h) / (880 * 760);
  POSTES = C.POSTES.map(([x, y]) => ({ x: x * E, y: y * E }));
  POSITIONS = C.POSITIONS.map((p) => ({ ...p, x: p.x * E, y: p.y * E, rayon: p.rayon * E }));
  FERMES = C.FERMES.map((f) => ({ ...f, x: f.x * E, y: f.y * E, l: f.l * E, h: f.h * E }));
  for (const f of suivre) f();
}
choisirSecteur('ferme');

/** Point d'une ligne brisée le plus proche de (x, y). */
export function procheSurLigne(pts, x, y) {
  let mieux = { d: Infinity, x: 0, y: 0 };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i],
      [bx, by] = pts[i + 1],
      dx = bx - ax,
      dy = by - ay;
    const t = borner(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const px = ax + dx * t,
      py = ay + dy * t,
      d = Math.hypot(x - px, y - py);
    if (d < mieux.d) mieux = { d, x: px, y: py };
  }
  return mieux;
}

/** Découpe une ligne brisée en points espacés de `pas` mètres. */
export function echantillonner(pts, pas = 1) {
  const ech = [[...pts[0]]];
  let reste = pas;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i],
      [bx, by] = pts[i + 1],
      l = Math.hypot(bx - ax, by - ay);
    let s = reste;
    while (s <= l) {
      ech.push([ax + ((bx - ax) * s) / l, ay + ((by - ay) * s) / l]);
      s += pas;
    }
    reste = s - l;
  }
  const f = pts[pts.length - 1],
    d = ech[ech.length - 1];
  if (Math.hypot(f[0] - d[0], f[1] - d[1]) > pas * 0.3) ech.push([...f]);
  return ech;
}

const enMetres = (pts) => pts.map(([x, y]) => [x * E, y * E]);

/** Les tranchées de départ, boyaux raccordés aux lignes. */
export function trancheesDeDepart() {
  const lignes = C.TRANCHEES.map((t) => ({ ...t, points: enMetres(t.points) }));
  return lignes.map((t) => {
    if (!t.nom.startsWith('boyau')) return t;
    const pts = [...t.points];
    for (const bout of [0, 1]) {
      const p = bout ? pts[pts.length - 1] : pts[0];
      const autres = lignes
        .filter((l) => l.camp === t.camp && !l.nom.startsWith('boyau'))
        .map((l) => procheSurLigne(l.points, p[0], p[1]));
      const q = autres.sort((a, b) => a.d - b.d)[0];
      if (q.d > 0.5 && q.d < 14 && !(bout && t.nom.endsWith('poste')))
        bout ? pts.push([q.x, q.y]) : pts.unshift([q.x, q.y]);
    }
    return { ...t, points: pts };
  });
}

const modeles = new Map();

export class Terrain {
  constructor() {
    this.nx = Math.ceil(LARGEUR) + 1;
    this.ny = Math.ceil(HAUTEUR) + 1;
    this.fx = Math.ceil(LARGEUR / PAS_FIN) + 1;
    this.fy = Math.ceil(HAUTEUR / PAS_FIN) + 1;
    this.base = new Float32Array(this.nx * this.ny); // sol sans tranchées, tous les mètres
    this.creux = new Float32Array(this.fx * this.fy); // profondeur creusée
    this.talus = new Float32Array(this.fx * this.fy); // terre rejetée sur les bords
    this.fil = new Uint8Array(this.nx * this.ny); // barbelés
    this.mur = new Uint8Array(this.nx * this.ny); // murs de la ferme
    this.couvert = new Float32Array(this.nx * this.ny); // abri des cratères et des murs, 0 à 1
    this.tranchees = new Map();
    this.mares = [];

    if (modeles.has(secteur)) return this.#copier(modeles.get(secteur));
    this.#modeler();
    this.#fermes();
    this.barbeles = C.BARBELES.flatMap((l, camp) =>
      l.map(([x, y], i) => {
        const v = l[i + 1] && Math.abs(l[i + 1][0] - x) < 20 ? l[i + 1] : l[i - 1] || l[i];
        let a = Math.atan2(v[1] - y, v[0] - x);
        if (v === l[i - 1]) a += Math.PI;
        return { x: x * E, y: y * E, angle: a, camp, coupe: false };
      }),
    );
    this.barbeles.forEach((b) => this.#marquerFil(b, 1));
    this.#couverts();
    trancheesDeDepart().forEach((t, i) =>
      this.ajouterTranchee({
        id: i,
        camp: t.camp,
        large: t.large,
        ech: echantillonner(t.points),
        prof: null,
        depart: true,
      }),
    );
    modeles.set(secteur, this);
    return new Terrain(); // l'original reste intact
  }

  /** Un secteur est toujours le même : on le calcule une fois, puis on le recopie. */
  #copier(m) {
    for (const k of ['base', 'creux', 'talus', 'fil', 'mur', 'couvert']) this[k] = m[k].slice();
    this.crateres = m.crateres;
    this.mares = m.mares;
    this.murs = m.murs;
    this.barbeles = m.barbeles.map((b) => ({ ...b }));
    for (const [id, t] of m.tranchees)
      this.tranchees.set(id, {
        id,
        camp: t.camp,
        large: t.large,
        depart: t.depart,
        ech: t.ech.map((p) => [...p]),
        prof: t.prof.slice(),
      });
  }

  // --- construction ------------------------------------------------------------

  #modeler() {
    const { nx, ny, base } = this,
      lignes = trancheesDeDepart();
    const cretes = C.CRETES.map((c) => ({ x: c.x * E, y: c.y * E, r: c.rayon * E, h: c.hauteur })),
      grands = C.GRANDS.map((c) => ({ x: c.x * E, y: c.y * E, r: c.r * E, p: 3.6 }));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        let h = ondulations(i, j);
        for (const c of cretes) {
          const d = Math.hypot((i - c.x) / 1.12, j - c.y) / c.r;
          if (d < 4) h += c.h * Math.exp(-d * d * 1.15) * (0.92 + 0.16 * relief(i / 9, j / 9, 2, 41));
        }
        base[j * nx + i] = h;
      }
    // La ferme et les postes sont sur un sol aplani.
    for (const [px, py, r] of [...FERMES.map((f) => [f.x, f.y, 13]), ...POSTES.map((p) => [p.x, p.y, 9])]) {
      const h0 = this.hauteur(px, py);
      this.#autour(px, py, r * 1.5, (k, d) => {
        base[k] += (h0 - base[k]) * (1 - lisse(r * 0.7, r * 1.5, d));
      });
    }
    const alea = creerAlea(1916),
      trous = C.CRATERES.map(([x, y, r]) => ({ x: x * E, y: y * E, r: r * E * 0.92 }));
    for (let n = 0; n < Math.round(230 * AIRE); n++) {
      // petits trous d'obus, surtout entre les lignes
      const y = HAUTEUR * (0.5 + (alea() + alea() + alea() - 1.5) * 0.42);
      trous.push({ x: alea() * LARGEUR, y, r: 0.9 + alea() * alea() * 2.4 });
    }
    this.crateres = [];
    for (const c of [...grands.map((g) => ({ ...g, grand: true })), ...trous]) {
      const libre =
        c.grand ||
        (lignes.every((t) => procheSurLigne(t.points, c.x, c.y).d > c.r + 2.4) &&
          POSTES.every((p) => Math.hypot(p.x - c.x, p.y - c.y) > c.r + 9) &&
          FERMES.every((f) => Math.hypot(f.x - c.x, (f.y - c.y) * 1.3) > c.r + 11) &&
          grands.every((g) => Math.hypot(g.x - c.x, g.y - c.y) > g.r + c.r * 0.4));
      if (!libre) continue;
      const p = c.p || Math.min(2.4, 0.32 + c.r * 0.3);
      this.crateres.push({ ...c, p });
      this.#autour(c.x, c.y, c.r * 1.7, (k, d) => {
        const q = d / c.r;
        base[k] +=
          q < 1
            ? -p * (1 - q * q) * (1 - 0.25 * q * q) + 0.17 * p * q * q
            : 0.17 * p * Math.exp(-(((q - 1) / 0.32) ** 2));
      });
    }
    // De l'eau croupie au fond des plus gros trous.
    for (const c of this.crateres) {
      if (c.r < 3.2 || (!c.grand && bruit(c.x, c.y, 77) < 0.42)) continue;
      const fond = this.hauteur(c.x, c.y),
        z = fond + Math.min(0.75, c.p * 0.27);
      this.mares.push({ x: c.x, y: c.y, z, r: c.r * 0.72 });
    }
  }

  #autour(x, y, r, f) {
    const { nx, ny } = this;
    for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(ny - 1, Math.ceil(y + r)); j++)
      for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(nx - 1, Math.ceil(x + r)); i++) {
        const d = Math.hypot(i - x, j - y);
        if (d <= r) f(j * nx + i, d);
      }
  }

  #fermes() {
    // Comme sur la carte, plus une brèche au nord : les deux camps peuvent entrer. Une ferme « retournée » a fait un demi-tour.
    this.murs = FERMES.flatMap((f) => {
      const x0 = f.x - f.l / 2,
        x1 = f.x + f.l / 2,
        y0 = f.y - f.h / 2,
        y1 = f.y + f.h / 2,
        u = E;
      const m = [
        [x0, y0, x0 + 17 * u, y0],
        [x0 + 28 * u, y0, x1, y0],
        [x1, y0, x1, y1],
        [x1, y1, x1 - 20 * u, y1],
        [x0 + 18 * u, y1, x0, y1],
        [x0, y1, x0, y0],
        [x0 + 30 * u, y0, x0 + 30 * u, y0 + 13 * u],
      ];
      return f.retournee ? m.map(([a, b, c, d]) => [2 * f.x - a, 2 * f.y - b, 2 * f.x - c, 2 * f.y - d]) : m;
    });
    for (const [ax, ay, bx, by] of this.murs) {
      const l = Math.hypot(bx - ax, by - ay),
        n = Math.ceil(l * 2);
      for (let i = 0; i <= n; i++) this.mur[this.case(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n)] = 1;
    }
  }

  #marquerFil(b, v) {
    const c = Math.cos(b.angle),
      s = Math.sin(b.angle);
    for (let t = -2.4; t <= 2.4; t += 0.6)
      for (const n of [-0.5, 0.5]) {
        const x = b.x + c * t - s * n,
          y = b.y + s * t + c * n;
        if (!v || this.profondeur(x, y) < 0.8) this.fil[this.case(x, y)] = v;
      }
  }

  /** Les barbelés dont un piquet vient de perdre pied, dans une zone creusée. */
  filsDeterres([x0, y0, x1, y1]) {
    const r = [];
    this.barbeles.forEach((b, i) => {
      if (
        !b.coupe &&
        b.x > x0 - 3 &&
        b.x < x1 + 3 &&
        b.y > y0 - 3 &&
        b.y < y1 + 3 &&
        [-1.9, 0, 1.9].some((t) => this.profondeur(b.x + Math.cos(b.angle) * t, b.y + Math.sin(b.angle) * t) > 0.5)
      )
        r.push(i);
    });
    return r;
  }

  couper(i) {
    const b = this.barbeles[i];
    if (b.coupe) return;
    b.coupe = true;
    this.#marquerFil(b, 0);
    this.barbeles.forEach((v, j) => {
      if (!v.coupe && j !== i && Math.hypot(v.x - b.x, v.y - b.y) < 7) this.#marquerFil(v, 1);
    });
  }

  #couverts() {
    const { nx, ny, base, couvert, mur } = this;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        let s = 0;
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          s += this.hauteur(i + Math.cos(a) * 3.2, j + Math.sin(a) * 3.2);
        }
        couvert[j * nx + i] = lisse(0.3, 1.15, s / 8 - base[j * nx + i]) * 0.55;
      }
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++)
        if (mur[j * nx + i])
          for (let b = -1; b <= 1; b++)
            for (let a = -1; a <= 1; a++) couvert[(j + b) * nx + i + a] = Math.max(couvert[(j + b) * nx + i + a], 0.65);
  }

  // --- tranchées -----------------------------------------------------------------

  /** prof : tableau de 0 (rien) à 255 (finie), un par point ; null = déjà creusée. */
  ajouterTranchee({ id, camp, large, ech, prof, depart = false }) {
    const t = { id, camp, large, ech, depart, prof: new Uint8Array(ech.length) };
    this.tranchees.set(id, t);
    this.creuser(id, prof || new Uint8Array(ech.length).fill(255));
    return t;
  }

  /** Met à jour la profondeur d'une tranchée. Renvoie le rectangle modifié, ou null. */
  creuser(id, prof) {
    const t = this.tranchees.get(id);
    let r = null;
    for (let i = 0; i < t.ech.length; i++) {
      if (prof[i] <= t.prof[i]) continue;
      t.prof[i] = prof[i];
      for (const j of [i - 1, i]) {
        if (j < 0 || j >= t.ech.length - 1) continue;
        const p = Math.max(t.prof[i], Math.min(t.prof[j], t.prof[j + 1]));
        const a = j === i ? t.ech[i] : milieu(t.ech[j], t.ech[i]),
          b = j === i ? milieu(t.ech[i], t.ech[i + 1]) : t.ech[i];
        r = union(r, this.#tailler(a, b, t.large, (p / 255) * PROFONDEUR));
      }
      if (t.ech.length === 1) r = union(r, this.#tailler(t.ech[0], t.ech[0], t.large, (prof[i] / 255) * PROFONDEUR));
    }
    return r;
  }

  #tailler([ax, ay], [bx, by], large, prof) {
    const { fx, fy, creux, talus } = this,
      m = large / 2 + 2.2,
      dx = bx - ax,
      dy = by - ay,
      l2 = dx * dx + dy * dy || 1;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - m) / PAS_FIN)),
      i1 = Math.min(fx - 1, Math.ceil((Math.max(ax, bx) + m) / PAS_FIN));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - m) / PAS_FIN)),
      j1 = Math.min(fy - 1, Math.ceil((Math.max(ay, by) + m) / PAS_FIN));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = i * PAS_FIN,
          y = j * PAS_FIN,
          t = borner(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
        const d = Math.hypot(x - ax - dx * t, y - ay - dy * t),
          k = j * fx + i;
        const c = prof * (1 - lisse(large / 2 - 0.3, large / 2 + 0.3, d));
        if (c > creux[k]) creux[k] = c;
        const h =
          0.42 *
          (prof / PROFONDEUR) *
          Math.exp(-(((d - large / 2 - 0.95) / 0.62) ** 2)) *
          (0.7 + 0.6 * bruit(x * 0.9, y * 0.9, 3));
        if (h > talus[k]) talus[k] = h;
      }
    return [i0 * PAS_FIN, j0 * PAS_FIN, i1 * PAS_FIN, j1 * PAS_FIN];
  }

  // --- lecture ---------------------------------------------------------------------

  case(x, y) {
    return borner(Math.round(y), 0, this.ny - 1) * this.nx + borner(Math.round(x), 0, this.nx - 1);
  }

  #lire(g, n, m, x, y) {
    x = borner(x, 0, n - 1.001);
    y = borner(y, 0, m - 1.001);
    const i = x | 0,
      j = y | 0,
      u = x - i,
      v = y - j,
      k = j * n + i;
    return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + n] * (1 - u) + g[k + n + 1] * u) * v;
  }

  /** Hauteur du sol sans les tranchées. */
  hauteur(x, y) {
    return this.#lire(this.base, this.nx, this.ny, x, y);
  }
  /** Profondeur de tranchée à cet endroit, en mètres. */
  profondeur(x, y) {
    return this.#lire(this.creux, this.fx, this.fy, x / PAS_FIN, y / PAS_FIN);
  }
  /** Hauteur réelle : là où on pose les pieds. */
  sol(x, y) {
    const c = this.profondeur(x, y),
      t = this.#lire(this.talus, this.fx, this.fy, x / PAS_FIN, y / PAS_FIN);
    return this.hauteur(x, y) - c + t * (1 - Math.min(1, c * 2));
  }
  /** Le paysage autour du secteur : il part exactement du bord, puis s'élève en collines. Seulement pour l'affichage. */
  alentour(x, y) {
    const a = borner(x, 0, LARGEUR),
      b = borner(y, 0, HAUTEUR),
      d = Math.hypot(x - a, y - b);
    if (d <= 0) return this.sol(a, b);
    return (
      ondulations(x, y) +
      (this.sol(a, b) - ondulations(a, b)) * Math.exp(-d / 20) +
      (relief(x / 60 + 9, y / 60 + 9, 3, 4) - 0.4) * 24 * lisse(8, 170, d)
    );
  }
  /** Protection, de 0 (à découvert) à 1 (au fond d'une tranchée). */
  abri(x, y) {
    return Math.max(Math.min(1, this.profondeur(x, y) / 1.4), this.couvert[this.case(x, y)]);
  }
}

/** Les ondulations du sol, partout les mêmes : dans le secteur et autour. */
const ondulations = (x, y) =>
  (relief(x / 62, y / 62, 3, 11) - 0.5) * 4.6 +
  (relief(x / 14, y / 14, 3, 23) - 0.5) * 0.9 +
  (bruit(x / 3.1, y / 3.1, 5) - 0.5) * 0.16;
const milieu = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const union = (a, b) =>
  a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b;
