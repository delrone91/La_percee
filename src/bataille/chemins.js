// Recherche de chemin (A*) sur une grille de 2 m. Les barbelés coûtent cher : on contourne si le
// passage est proche. En mode « couvert », on passe par les tranchées tant que le détour reste
// raisonnable (environ quatre fois la ligne droite), en suivant leur axe. Une grande troupe partage un
// même plan, calculé une seule fois depuis le but.

import { LARGEUR, HAUTEUR, quandSecteur } from '../commun/terrain.js';
import { Tas } from './tas.js';

const PAS = 2;
let CX, CY, N;
quandSecteur(() => {
  CX = Math.ceil(LARGEUR / PAS);
  CY = Math.ceil(HAUTEUR / PAS);
  N = CX * CY;
});
const EN_TRANCHEE = 0.42,
  A_DECOUVERT = 1.7,
  PLANS = 8;
const VOISINS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

export class Chemins {
  constructor(terrain) {
    this.terrain = terrain;
    this.direct = new Float32Array(N);
    this.couvert = new Float32Array(N);
    this.fils = new Uint8Array(N);
    this.g = new Float32Array(N);
    this.vu = new Int32Array(N);
    this.ferme = new Int32Array(N);
    this.pere = new Int32Array(N);
    this.tas = new Tas(N * 4, Float32Array);
    this.tasDuPlan = null; // seulement si une grande troupe marche
    this.axeX = new Float32Array(N);
    this.axeY = new Float32Array(N);
    this.axeR = new Float32Array(N); // le point d'axe de tranchée de chaque case, et sa demi-largeur utile (0 : pas de tranchée)
    this.passe = 0;
    this.explore = 0;
    this.version = 0;
    this.plans = new Map();
    // Les murs ne bougent pas : on note une fois pour toutes les passages qu'ils ferment entre deux cases voisines.
    this.clos = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const [x, y] = this.#centre(k);
      VOISINS.forEach(([di, dj], n) => {
        if (this.mure(x, y, x + di * PAS, y + dj * PAS)) this.clos[k] |= 1 << n;
      });
    }
    this.actualiser(0, 0, LARGEUR, HAUTEUR);
  }

  /** Y a-t-il un mur entre ces deux points ? */
  mure(ax, ay, bx, by) {
    const t = this.terrain,
      n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.4);
    for (let i = 0; i <= n; i++)
      if (t.mur[t.case(ax + ((bx - ax) * i) / (n || 1), ay + ((by - ay) * i) / (n || 1))]) return true;
    return false;
  }

  /** Un but tombé dans l'épaisseur d'un mur est ramené juste à côté. */
  degager(x, y) {
    const t = this.terrain;
    if (!t.mur[t.case(x, y)]) return [x, y];
    for (let r = 1; r < 4; r += 0.5)
      for (let a = 0; a < 8; a++) {
        const u = x + Math.cos(a * 0.785) * r,
          v = y + Math.sin(a * 0.785) * r;
        if (!t.mur[t.case(u, v)]) return [u, v];
      }
    return [x, y];
  }

  /** La case d'où partir ou à atteindre : celle du point, ou sa voisine si un mur l'en sépare. */
  #case(x, y) {
    const i = Math.min(CX - 1, Math.max(0, (x / PAS) | 0)),
      j = Math.min(CY - 1, Math.max(0, (y / PAS) | 0));
    let m = j * CX + i,
      dm = Infinity;
    if (!this.mure(x, y, ...this.#centre(m))) return m;
    for (const [di, dj] of VOISINS) {
      const a = i + di,
        b = j + dj;
      if (a < 0 || b < 0 || a >= CX || b >= CY) continue;
      const k = b * CX + a,
        [cx, cy] = this.#centre(k),
        d = Math.hypot(cx - x, cy - y);
      if (d < dm && !this.mure(x, y, cx, cy)) {
        dm = d;
        m = k;
      }
    }
    return m;
  }

  /** Recalcule les coûts d'une zone : tranchée creusée, barbelés coupés. */
  actualiser(x0, y0, x1, y1) {
    const t = this.terrain;
    this.version++;
    this.plans.clear();
    this.#axes(x0, y0, x1, y1);
    for (let j = Math.max(0, ((y0 / PAS) | 0) - 1); j <= Math.min(CY - 1, ((y1 / PAS) | 0) + 1); j++)
      for (let i = Math.max(0, ((x0 / PAS) | 0) - 1); i <= Math.min(CX - 1, ((x1 / PAS) | 0) + 1); i++) {
        const x = (i + 0.5) * PAS,
          y = (j + 0.5) * PAS;
        let fil = 0,
          abri = 0;
        const mur = t.mur[t.case(x, y)];
        for (const a of [-0.6, 0.6])
          for (const b of [-0.6, 0.6]) {
            const c = t.case(x + a, y + b);
            fil |= t.fil[c];
            abri = Math.max(abri, t.abri(x + a, y + b));
          }
        const k = j * CX + i;
        this.fils[k] = fil;
        if (mur) {
          this.direct[k] = this.couvert[k] = Infinity;
          continue;
        }
        this.direct[k] = 1 + (fil ? 9 : 0) - 0.1 * abri;
        this.couvert[k] = (this.axeR[k] ? EN_TRANCHEE : A_DECOUVERT - 0.45 * abri) + (fil ? 10 : 0);
      }
  }

  /** Dans quelle case passe l'axe de chaque tranchée déjà creusée. */
  #axes(x0, y0, x1, y1) {
    const i0 = Math.max(0, ((x0 / PAS) | 0) - 1),
      i1 = Math.min(CX - 1, ((x1 / PAS) | 0) + 1),
      j0 = Math.max(0, ((y0 / PAS) | 0) - 1),
      j1 = Math.min(CY - 1, ((y1 / PAS) | 0) + 1);
    for (let j = j0; j <= j1; j++) this.axeR.fill(0, j * CX + i0, j * CX + i1 + 1);
    for (const t of this.terrain.tranchees.values())
      t.ech.forEach(([x, y], n) => {
        const i = (x / PAS) | 0,
          j = (y / PAS) | 0;
        if (t.prof[n] < 150 || i < i0 || i > i1 || j < j0 || j > j1) return;
        const k = j * CX + i,
          d = (a, b) => Math.hypot(a - (i + 0.5) * PAS, b - (j + 0.5) * PAS);
        if (!this.axeR[k] || d(x, y) < d(this.axeX[k], this.axeY[k])) {
          this.axeX[k] = x;
          this.axeY[k] = y;
          this.axeR[k] = Math.max(0.05, t.large / 2 - 0.72);
        }
      });
  }

  /** Peut-on aller tout droit ? On garde un peu de marge avec les barbelés et les murs, sinon on s'y accroche. */
  libre(ax, ay, bx, by) {
    const t = this.terrain,
      d = Math.hypot(bx - ax, by - ay),
      n = Math.ceil(d),
      px = (-(by - ay) / (d || 1)) * 0.5,
      py = ((bx - ax) / (d || 1)) * 0.5;
    for (let i = 1; i < n; i++) {
      const x = ax + ((bx - ax) * i) / n,
        y = ay + ((by - ay) * i) / n,
        c = t.case(x, y);
      if (
        t.fil[c] ||
        t.mur[c] ||
        t.fil[t.case(x + px, y + py)] ||
        t.fil[t.case(x - px, y - py)] ||
        t.mur[t.case(x + px * 0.7, y + py * 0.7)] ||
        t.mur[t.case(x - px * 0.7, y - py * 0.7)]
      )
        return false;
    }
    return true;
  }

  /** Renvoie une liste [x, y, x, y, ...] jusqu'au but, ou null si c'est tout droit ou impossible.
      breche : une brèche est ouverte dans le coin, on fait un détour plutôt que de rentrer dans les fils.
      vers : le but commun de la troupe, pour partager le plan. file : de quel côté de la tranchée marcher, de -1 à 1. */
  chercher(ax, ay, bx, by, { couvert = false, breche = false, vers = null, file = 0 } = {}) {
    if (couvert && vers) return this.#suivrePlan(ax, ay, bx, by, breche, vers, file);
    if (!couvert && this.libre(ax, ay, bx, by)) return null;
    const cout = couvert ? this.couvert : this.direct,
      mini = couvert ? EN_TRANCHEE : 0.9;
    const depart = this.#case(ax, ay),
      but = this.#case(bx, by),
      si = depart % CX,
      sj = (depart / CX) | 0,
      bi = but % CX,
      bj = (but / CX) | 0;
    if (depart === but) return null;
    const { g, vu, ferme, pere, tas } = this,
      p = ++this.passe;
    let trouve = false;
    tas.vider();
    const h = (i, j) => {
      const dx = Math.abs(i - bi),
        dy = Math.abs(j - bj);
      return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * mini;
    };
    g[depart] = 0;
    vu[depart] = p;
    pere[depart] = -1;
    tas.pousser(depart, h(si, sj));
    while (tas.n > 0) {
      const k = tas.tirer();
      if (ferme[k] === p) continue;
      ferme[k] = p;
      this.explore++;
      if (k === but) {
        trouve = true;
        break;
      }
      const i = k % CX,
        j = (k / CX) | 0;
      for (let v8 = 0; v8 < 8; v8++) {
        const [di, dj, l] = VOISINS[v8],
          a = i + di,
          b = j + dj;
        if (a < 0 || b < 0 || a >= CX || b >= CY || (this.clos[k] >> v8) & 1) continue;
        const q = b * CX + a;
        if (ferme[q] === p) continue;
        const c = q === but && cout[q] === Infinity ? 3 : breche && this.fils[q] ? cout[q] + 60 : cout[q];
        if (c === Infinity || (di && dj && (cout[j * CX + a] === Infinity || cout[b * CX + i] === Infinity))) continue;
        const v = g[k] + c * l;
        if (vu[q] !== p || v < g[q]) {
          g[q] = v;
          vu[q] = p;
          pere[q] = k;
          tas.pousser(q, v + h(a, b));
        }
      }
    }
    if (!trouve) return null;
    const cases = [];
    for (let k = pere[but]; k > 0 && k !== depart; k = pere[k]) cases.push(k);
    cases.reverse();
    if (couvert) return this.#enFile(cases, bx, by, file);
    const pts = cases.map((k) => this.#centre(k));
    pts.push([bx, by]);
    const r = [];
    let x = ax,
      y = ay; // on tend le chemin : lignes droites entre les obstacles
    for (let i = 0; i < pts.length;) {
      let j = i;
      for (let k = Math.min(pts.length - 1, i + 24); k > i; k--)
        if (this.libre(x, y, pts[k][0], pts[k][1])) {
          j = k;
          break;
        }
      [x, y] = pts[j];
      r.push(x, y);
      i = j + 1;
    }
    return r;
  }

  #centre(k) {
    return [((k % CX) + 0.5) * PAS, (((k / CX) | 0) + 0.5) * PAS];
  }

  /** Des cases vers des points : dans une tranchée, on suit son axe, décalé pour marcher à deux de front. */
  #enFile(cases, bx, by, file) {
    const pts = cases.map((k) => (this.axeR[k] ? [this.axeX[k], this.axeY[k], this.axeR[k]] : [...this.#centre(k), 0])),
      r = [];
    pts.forEach(([x, y, l], i) => {
      if (!l) {
        const avant = i && pts[i - 1][2],
          apres = pts[i + 1] && pts[i + 1][2];
        const n = r.length,
          suivant = pts[i + 1] || [bx, by];
        if (i % 2 || avant || apres || !n || this.mure(r[n - 2], r[n - 1], suivant[0], suivant[1])) r.push(x, y);
        return;
      }
      const a = pts[i - 1] || pts[i],
        b = pts[i + 1] || pts[i],
        d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      r.push(x - ((b[1] - a[1]) / d) * l * file, y + ((b[0] - a[0]) / d) * l * file);
    });
    r.push(bx, by);
    return r;
  }

  /** Le plan de marche vers un but : pour chaque case, la suivante. */
  #plan(x, y, breche) {
    const but = this.#case(x, y),
      cle = but * 2 + (breche ? 1 : 0);
    let s = this.plans.get(cle);
    if (s) return s;
    if (this.plans.size >= PLANS) this.plans.delete(this.plans.keys().next().value);
    s = new Int32Array(N).fill(-1);
    this.plans.set(cle, s);
    // En double précision, et chaque case une seule fois : un arrondi ferait repasser sans fin par les mêmes cases.
    const g = new Float64Array(N).fill(Infinity),
      faite = new Uint8Array(N),
      c = this.couvert,
      tas = (this.tasDuPlan ||= new Tas(N * 8 + 2, Float64Array)); // chaque case y entre huit fois au plus
    tas.vider();
    tas.pousser(but, 0);
    g[but] = 0;
    s[but] = but;
    this.explore += N;
    while (tas.n > 0) {
      const k = tas.tirer();
      if (faite[k]) continue;
      faite[k] = 1;
      const v = g[k];
      const i = k % CX,
        j = (k / CX) | 0,
        ici = k === but && c[k] === Infinity ? 3 : c[k] + (breche && this.fils[k] ? 60 : 0);
      for (let v8 = 0; v8 < 8; v8++) {
        const [di, dj, l] = VOISINS[v8],
          a = i + di,
          b = j + dj,
          q = b * CX + a;
        if (
          (this.clos[k] >> v8) & 1 ||
          a < 0 ||
          b < 0 ||
          a >= CX ||
          b >= CY ||
          c[q] === Infinity ||
          (di && dj && (c[j * CX + a] === Infinity || c[b * CX + i] === Infinity))
        )
          continue;
        const w = v + ici * l;
        if (w < g[q]) {
          g[q] = w;
          s[q] = k;
          tas.pousser(q, w);
        }
      }
    }
    return s;
  }

  /** Suit le plan commun, puis rejoint sa propre place dès que possible. */
  #suivrePlan(ax, ay, bx, by, breche, vers, file) {
    const s = this.#plan(vers.x, vers.y, breche),
      cases = [];
    let k = this.#case(ax, ay);
    if (s[k] < 0) return this.chercher(ax, ay, bx, by, { couvert: true, breche, file });
    for (let n = 0; n < N && s[k] !== k; n++) {
      k = s[k];
      const [x, y] = this.axeR[k] ? [this.axeX[k], this.axeY[k]] : this.#centre(k);
      cases.push(k);
      if (Math.hypot(x - bx, y - by) < 1.8 && !this.mure(x, y, bx, by)) return this.#enFile(cases, bx, by, file);
    }
    // Sorti de la dernière tranchée, chacun file droit vers sa place.
    let d = cases.length;
    while (d && !this.axeR[cases[d - 1]]) d--;
    const [x, y] = d ? [this.axeX[cases[d - 1]], this.axeY[cases[d - 1]]] : [ax, ay],
      bout = d < cases.length || !cases.length;
    if (bout && this.libre(x, y, bx, by)) return this.#enFile(cases.slice(0, d), bx, by, file);
    const [ex, ey] = cases.length ? (this.axeR[k] ? [this.axeX[k], this.axeY[k]] : this.#centre(k)) : [ax, ay],
      fin = this.chercher(ex, ey, bx, by, { couvert: true, breche, file }) || [bx, by];
    const debut = this.#enFile(cases, ex, ey, file);
    return [...debut, ...fin];
  }
}
