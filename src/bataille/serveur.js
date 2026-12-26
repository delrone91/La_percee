// Le serveur de la partie. Il calcule la bataille, fait jouer l'IA et envoie à chaque joueur ce
// qu'il a le droit de voir, dix fois par seconde. En solo il tourne sur la même machine, mais il ne
// connaît que des messages : il pourra passer tel quel sur un vrai serveur.

import { Bataille } from './bataille.js';
import { VX, VY } from './vision.js';
import { Commandant } from './ia.js';
import { encoder } from '../commun/protocole.js';
import * as R from '../commun/regles.js';

/** Ce qu'un camp sait de la bataille. L'IA joue avec ça, comme un joueur : elle ne triche pas. */
export function vuePour(b, camp) {
  const d = b.debut(camp),
    e = b.debut(1 - camp),
    moi = [],
    ennemis = [];
  for (let i = d; i < d + b.parCamp; i++)
    if (b.vivant(i)) moi.push({ i, x: b.x[i], y: b.y[i], etat: b.etat[i], libre: !b.mission[i] });
  for (let i = e; i < e + b.parCamp; i++) if (b.vivant(i) && b.vu[i]) ennemis.push({ i, x: b.x[i], y: b.y[i] });
  return {
    camp,
    temps: b.temps,
    duree: b.prevue,
    parCamp: b.parCamp,
    avant: b.avant(camp),
    moi,
    ennemis,
    terrain: b.terrain,
    positions: b.positions.map((p) => ({ nom: p.nom, x: p.x, y: p.y, rayon: p.rayon, tenu: p.tenu })),
    prise: { moi: b.prise[camp], ennemi: b.prise[1 - camp] },
    voit: (x, y) => b.vision[camp].voit(x, y),
  };
}

export class Serveur {
  /** joueurs : [camp 0, camp 1], chacun une fonction qui reçoit les messages, ou null pour une IA. */
  constructor(
    { soldats = 100, duree = 0, graine = 1, ia = 'equilibree' } = {},
    joueurs = [null, null],
    spectateur = null,
  ) {
    this.b = new Bataille({ soldats, duree, graine });
    this.joueurs = joueurs;
    this.spectateur = spectateur;
    this.coupes = [new Set(), new Set(), new Set()];
    this.commandants = joueurs.map((j, c) =>
      j ? null : new Commandant(c, Array.isArray(ia) ? ia[c] : ia, graine * 31 + c),
    );
    joueurs.forEach((j, c) => j && j({ type: 'debut', camp: c, soldats, duree, graine }));
    this.#envoyer();
  }

  recevoir(camp, message) {
    const r = this.b.recevoir(camp, message);
    if (r.erreur && this.joueurs[camp]) this.joueurs[camp]({ type: 'refus', erreur: r.erreur });
    return r;
  }

  avancer() {
    const b = this.b;
    this.commandants.forEach((ia, c) => {
      if (ia && b.tick % R.TICKS === 7 + c) for (const o of ia.penser(vuePour(b, c))) b.recevoir(c, o);
    });
    b.avancer();
    this.#envoyer();
  }

  #envoyer() {
    const b = this.b;
    this.joueurs.forEach((j, c) => {
      if (j) j(this.#etat(c));
    });
    if (this.spectateur) this.spectateur(this.#tout());
    for (const t of b.terrain.tranchees.values()) t.change = false;
    for (const m of b.missions.values()) m.change = m.placer = false;
    b.evenements = [];
    b.missionsFinies = null;
    b.minesChangent = false;
  }

  /** Les barbelés coupés que ce camp découvre : tout de suite s'il les voit, sinon quand il repasse par là. */
  #coupes(c, voit) {
    const l = [];
    this.b.terrain.barbeles.forEach((f, n) => {
      if (f.coupe && !this.coupes[c].has(n) && voit(f.x, f.y)) {
        this.coupes[c].add(n);
        l.push(n);
      }
    });
    return l.length ? l : undefined;
  }

  /** Pour un simple spectateur : il voit les deux camps, mais ne commande personne. */
  #tout() {
    const b = this.b,
      liste = [];
    for (let i = 0; i < b.n; i++) if (b.vivant(i)) liste.push(i);
    const tr = [];
    for (const t of b.terrain.tranchees.values())
      if (!t.depart && t.change)
        tr.push({ id: t.id, camp: t.camp, large: t.large, ech: t.ech, prof: t.prof.slice(), prevue: false });
    return {
      type: 'etat',
      tick: b.tick,
      temps: b.temps,
      soldats: encoder(b, liste),
      debout: 0,
      reperes: 0,
      positions: b.positions.map((p) => [p.tenu, +p.progres.toFixed(2)]),
      prise: [0, 1].map((c) => b.prise[c] / R.POSTE.prise),
      evenements: b.evenements.filter((e) => e.e !== 'alerte'),
      tranchees: tr.length ? tr : undefined,
      coupes: this.#coupes(2, () => true),
      fin: b.fin || undefined,
    };
  }

  /** Ce qu'un joueur reçoit : ses hommes, ce qu'il voit de l'ennemi, et rien d'autre. */
  #etat(c) {
    const b = this.b,
      moi = b.debut(c),
      eux = b.debut(1 - c),
      liste = [];
    let reperes = 0;
    for (let i = moi; i < moi + b.parCamp; i++) if (b.vivant(i)) liste.push(i);
    for (let i = eux; i < eux + b.parCamp; i++)
      if (b.vivant(i) && b.vu[i]) {
        liste.push(i);
        reperes++;
      }
    const etat = {
      type: 'etat',
      tick: b.tick,
      temps: b.temps,
      soldats: encoder(b, liste),
      debout: b.parCamp - b.pertes[c],
      reperes,
      positions: b.positions.map((p) => [p.tenu, +p.progres.toFixed(2)]),
      prise: [b.prise[c], b.prise[1 - c]].map((p) => +(p / R.POSTE.prise).toFixed(3)),
      evenements: this.#evenements(c),
    };
    // Le reste ne part que s'il y a du nouveau.
    if (b.tick % R.TICKS === (c ? 5 : 0)) etat.vision = { l: VX, h: VY, grille: b.vision[c].grille.slice() };
    const tranchees = this.#tranchees(c);
    if (tranchees.length) etat.tranchees = tranchees;
    const coupes = this.#coupes(c, (x, y) => b.vision[c].voit(x, y) > 0);
    if (coupes) etat.coupes = coupes;
    const missions = this.#missions(c);
    if (missions) etat.missions = missions;
    if (b.minesChangent || b.tick % 10 === 0)
      etat.mines = b.mines
        .filter((q) => q.camp === c || q.reperee)
        .map((q) => ({ id: q.id, x: q.x, y: q.y, amie: q.camp === c }));
    if (b.fin)
      etat.fin = {
        ...b.fin,
        victoire: b.fin.gagnant === c,
        debout: b.fin.debout[c],
        creuse: b.fin.creuse[c],
        terrain: Math.round(b.fin.terrain[c]),
      };
    return etat;
  }

  /** Les événements que ce camp peut voir ou entendre. Un tireur caché reste inconnu. */
  #evenements(c) {
    const b = this.b,
      voit = (x, y) => b.vision[c].voit(x, y) > 0,
      connu = (i) => b.camp(i) === c || b.vu[i] || voit(b.x[i], b.y[i]),
      pourLui = (o) => {
        if (o.e === 'alerte') return o.camp === c;
        if (o.e === 'fin') return true;
        if (o.e === 'mort' || o.e === 'melee') return connu(o.i);
        if (o.e === 'tir') return connu(o.i) || connu(o.k);
        return voit(o.x, o.y);
      };
    return b.evenements
      .filter(pourLui)
      .map((o) => (o.e === 'tir' && !connu(o.i) ? { ...o, i: -1, x0: undefined, y0: undefined } : o));
  }

  /** Les tranchées qui ont changé : les siennes en entier, celles d'en face seulement là où il les a vues. */
  #tranchees(c) {
    const l = [];
    for (const t of this.b.terrain.tranchees.values()) {
      if (t.depart || !t.change) continue;
      if (t.camp === c)
        l.push({
          id: t.id,
          camp: c,
          large: t.large,
          ech: t.ech,
          prof: t.prof.slice(),
          prevue: !!t.prevue,
          chantier: t.chantier,
        });
      else if (t.connu[c].some((p) => p > 0))
        l.push({
          id: t.id,
          camp: 1 - c,
          large: t.large,
          ech: t.ech.map((p, i) => (t.connu[c][i] ? p : null)),
          prof: t.connu[c].slice(),
          prevue: false,
        });
    }
    return l;
  }

  /** Ses missions qui ont changé ou qui viennent de finir. La place de chacun ne part qu'au début d'une étape. */
  #missions(c) {
    const b = this.b,
      nouvelles = [...b.missions.values()].filter((q) => q.camp === c && q.change),
      finies = (b.missionsFinies || []).filter((q) => q.camp === c),
      place = (i) => [i, +b.butX[i].toFixed(1), +b.butY[i].toFixed(1)];
    if (!nouvelles.length && !finies.length) return null;
    return {
      nouvelles: nouvelles.map((q) => ({
        id: q.id,
        courant: q.courant,
        membres: [...q.membres],
        etapes: q.etapes.map((s) => ({ type: s.type, x: s.x, y: s.y, tranchee: s.tranchee && s.tranchee.id })),
        places: q.placer && !q.tranchee ? [...q.membres].map(place) : undefined,
        disposition: q.disposition || undefined,
      })),
      finies: finies.map((q) => q.id),
    };
  }
}
