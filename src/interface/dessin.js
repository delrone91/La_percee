// Le dessin des tranchées, à la craie, avant de donner l'ordre de creuser. Rien n'est proposé : le joueur
// trace d'un geste, ou point par point, autant de tranchées qu'il veut.

import { LARGEUR, echantillonner } from '../commun/terrain.js';
import { cadre } from './cadre.js';
import * as Trace from './trace.js';

const ACCROCHE = 30, // en points d'écran : à cette distance d'un point d'attache, on s'y accroche
  BOUT = 34, // à cette distance du bout d'une tranchée dessinée, on la prolonge
  GESTE = 7, // en deçà, c'est un clic et non un trait
  MINI = 1.5; // mètres : plus court, ce n'est pas une tranchée

export class Dessin {
  /** jeu donne la scène, le terrain, l'état et le son. suite : l'ordre s'ajoutera aux précédents. */
  constructor(jeu, camp, suite) {
    this.jeu = jeu;
    this.camp = camp;
    this.suite = suite;
    /** Chaque tranchée dessinée : ses points posés (brut), sa ligne adoucie (points), et `ouverte` tant qu'on la prolonge clic après clic. */
    this.liste = [];
    this.geste = null; // le trait en cours
    this.bout = null; // là où il en est
    this.version = 0; // change quand il faut recalculer les points d'attache
    this.attaches = []; // les points d'attache visibles, avec leur place à l'écran
  }

  // --- gestes de la souris -------------------------------------------------------------------

  appuyer(p) {
    const a = this.attache(p),
      s = a || this.jeu.scene.camera.versSol(p.x, p.y);
    if (!s) return;
    const f = this.#boutSous(p),
      suit = f && (!a || f.d <= Math.hypot(a.px - p.x, a.py - p.y) + 2) ? f.o : null;
    // Reparti d'un bout, on continue cette tranchée ; d'ailleurs, c'en est une autre.
    this.geste = { ...p, depart: [s.x, s.y], accroche: !!a, suit, bouge: false };
  }

  glisser(p) {
    const g = this.geste;
    if (!g.bouge) {
      if (Math.hypot(p.x - g.x, p.y - g.y) < GESTE) return;
      g.bouge = true;
      g.o = g.suit || this.#ouvrir(g.depart);
      this.version++;
    }
    const o = g.o,
      a = this.attache(p, o.brut[0]),
      s = a || this.jeu.scene.camera.versSol(p.x, p.y);
    if (!s) return;
    const f = o.brut[o.brut.length - 1];
    if (!a && Math.hypot(s.x - f[0], s.y - f[1]) > 2.2) {
      const n = o.brut.length;
      o.brut = Trace.prolonger(o.brut, [s.x, s.y]);
      if (o.brut.length > n) this.jeu.son.craie();
    }
    this.bout = [s.x, s.y];
    o.points = Trace.arrondir(Trace.prolonger(o.brut, this.bout));
  }

  relacher() {
    const g = this.geste,
      bout = this.bout;
    this.geste = this.bout = null;
    this.version++;
    const o = g.bouge ? this.#finirTrait(g, bout) : g.suit ? this.#cliquerBout(g.suit) : this.#poserPoint(g);
    o.points = Trace.arrondir(o.brut);
  }

  #finirTrait({ o }, bout) {
    if (bout) o.brut = Trace.prolonger(o.brut, bout);
    o.ouverte = false;
    return o;
  }

  /** Un clic sur le bout d'une tranchée la termine, ou la rouvre. */
  #cliquerBout(o) {
    o.ouverte = o.brut.length === 1 || !o.ouverte;
    return o;
  }

  /** Un simple clic pose un point, relié au précédent ; sur un point d'attache, il termine la tranchée. */
  #poserPoint(g) {
    let o = this.liste.find((q) => q.ouverte);
    if (o) {
      o.brut = Trace.prolonger(o.brut, g.depart);
      if (g.accroche) o.ouverte = false;
    } else {
      o = this.#ouvrir(g.depart);
      o.ouverte = true;
    }
    this.jeu.son.craie();
    return o;
  }

  #ouvrir(depart) {
    this.liste = this.liste.filter((o) => o.brut.length > 1);
    for (const o of this.liste) o.ouverte = false;
    const o = { brut: [depart], points: [depart], ouverte: false };
    this.liste.push(o);
    return o;
  }

  /** Efface la dernière tranchée dessinée. */
  effacer() {
    if (!this.liste.length) return;
    this.liste.pop();
    this.version++;
    this.jeu.son.craie();
  }

  /** Les tranchées dessinées assez longues pour être creusées. */
  pretes() {
    return this.liste.map((o) => o.points).filter((l) => Trace.longueur(l) >= MINI);
  }

  // --- points d'attache ---------------------------------------------------------------------

  /** Le point d'attache sous la souris, ou null. sauf : on ne s'accroche pas à son propre départ. */
  attache(p, sauf = null) {
    let m = null,
      dm = ACCROCHE;
    for (const a of this.attaches) {
      if (sauf && Math.hypot(a.x - sauf[0], a.y - sauf[1]) < 3) continue;
      const d = Math.hypot(a.px - p.x, a.py - p.y);
      if (d < dm) {
        dm = d;
        m = a;
      }
    }
    return m;
  }

  /** La tranchée dessinée dont le bout est sous la souris. */
  #boutSous(p) {
    let m = null,
      dm = BOUT;
    for (const o of this.liste) {
      const q = this.jeu.scene.camera.versEcran(...o.brut[o.brut.length - 1]),
        d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < dm) {
        dm = d;
        m = o;
      }
    }
    return m && { o: m, d: dm };
  }

  /** Place à l'écran les points d'attache : plus on s'éloigne, plus ils s'espacent. */
  placerAttaches(P) {
    const { scene, terrain, etat } = this.jeu,
      v = scene.camera.v,
      a = P(v.x, v.y),
      b = P(Math.min(LARGEUR, v.x + 1), v.y),
      k = Math.hypot(a.x - b.x, a.y - b.y) || 1,
      pas = [2, 4, 8].find((q) => q * k >= 46) || 16,
      cle = `${pas}:${etat.tick >> 2}:${this.version}`;
    if (cle !== this.cle) {
      this.cle = cle;
      const enCours = this.geste && this.geste.bouge ? this.geste.o : null,
        dessinees = this.liste
          .filter((o) => o !== enCours && !o.ouverte && o.points.length > 1)
          .map((o) => ({ camp: this.camp, prevue: true, ech: echantillonner(o.points), prof: [] }));
      this.possibles = Trace.attaches([...terrain.tranchees.values(), ...dessinees], pas, this.camp).filter(
        (q) => q.camp === this.camp || scene.sol.voit(q.x, q.y),
      );
    }
    this.attaches = [];
    for (const q of this.possibles) {
      const p = P(q.x, q.y);
      if (p.devant && p.x > -20 && p.y > -20 && p.x < cadre.l + 20 && p.y < cadre.h + 20)
        this.attaches.push({ ...q, px: p.x, py: p.y });
    }
  }
}
