// Le commandant adverse. Il voit seulement ce que ses soldats voient et donne des ordres comme un
// joueur, une fois par seconde. Son caractère change le moment et la force de ses attaques.

import { creerAlea, borner } from '../commun/alea.js';
import { LARGEUR, POSTES, trancheesDeDepart, procheSurLigne } from '../commun/terrain.js';

// Les moments sont des fractions de la durée de la partie.
const CARACTERES = {
  prudente: { percee: 0.62, installe: 0.10, force: 0.50, repos: 150, raid: 0, positions: 1, sape: 2, reserve: 0.26, mines: 8 },
  equilibree: { percee: 0.50, installe: 0.07, force: 0.58, repos: 105, raid: 150, positions: 2, sape: 1, reserve: 0.20, mines: 4 },
  agressive: { percee: 0.27, installe: 0.02, force: 0.70, repos: 65, raid: 80, positions: 3, sape: 1, reserve: 0.12, mines: 0 },
};
const SECTEURS = 6, L = LARGEUR / SECTEURS;

export class Commandant {
  constructor(camp, caractere = 'equilibree', graine = 1) {
    this.camp = camp; this.c = CARACTERES[caractere] || CARACTERES.equilibree; this.alea = creerAlea(graine + 99);
    const l = trancheesDeDepart(); this.ligne = l.find((t) => t.camp === camp && t.nom === 'premiere ligne').points; this.seconde = l.find((t) => t.camp === camp && t.nom === 'seconde ligne').points;
    this.ligneAdverse = l.find((t) => t.camp !== camp && t.nom === 'premiere ligne').points; this.secondeAdverse = l.find((t) => t.camp !== camp && t.nom === 'seconde ligne').points;
    this.poste = POSTES[camp]; this.posteAdverse = POSTES[1 - camp];
    this.vus = new Map(); this.role = new Map(); this.assaut = null; this.prochainAssaut = null; this.prochainRaid = null; this.sapes = []; this.derniereDefense = -99; this.derniers = {}; this.essais = 0; this.sansPositions = 0;
  }

  /** Renvoie la liste des ordres à donner. */
  penser(v) {
    this.v = v; this.ordres = []; this.vivants = new Map(v.moi.map((s) => [s.i, s])); this.libres = v.moi.filter((s) => s.etat !== 5);
    for (const e of v.ennemis) this.vus.set(e.i, { x: e.x, y: e.y, t: v.temps });
    for (const [i, e] of this.vus) if (v.temps - e.t > 75) this.vus.delete(i);
    this.pris = new Set();
    this.#defendre(); this.#percer(); this.#tenirPositions();
    if (this.#chaque('sape', 12)) this.#saper();
    if (this.#chaque('raid', 5)) this.#raids();
    if (this.#chaque('ligne', 14)) this.#regarnir();
    return this.ordres;
  }

  #chaque(nom, s) { if (this.v.temps - (this.derniers[nom] ?? -999) < s) return false; this.derniers[nom] = this.v.temps; return true; }

  #ordonner(ordre, hommes, x, y, plus = {}) {
    if (!hommes.length) return;
    for (const s of hommes) this.pris.add(s.i);
    this.ordres.push({ type: 'ordre', ordre, soldats: hommes.map((s) => s.i), x, y, ...plus });
  }

  /** Les n hommes disponibles les plus proches d'un point. */
  #hommes(n, x, y, roles = [undefined, 'reserve']) {
    return this.libres.filter((s) => !this.pris.has(s.i) && roles.includes(this.role.get(s.i))).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, Math.max(0, Math.round(n)));
  }
  #equipe(role) { return this.libres.filter((s) => this.role.get(s.i) === role); }
  #affecter(hommes, role) { for (const s of hommes) this.role.set(s.i, role); return hommes; }
  #liberer(role) { for (const [i, r] of this.role) if (r === role) this.role.delete(i); }

  /** Combien d'ennemis ont été vus récemment près de ce point. */
  #menace(x, y, r) { let n = 0; for (const e of this.vus.values()) if (Math.hypot(e.x - x, e.y - y) < r) n++; return n; }

  // --- défendre ---------------------------------------------------------------------------

  #defendre() {
    const { v } = this, a = v.avant;
    if (v.temps < 1.5) this.#affecter(this.#hommes(v.moi.length * this.c.reserve, this.poste.x, this.poste.y, [undefined]), 'reserve');
    if (!this.#chaque('defense', 2)) return;
    // Des ennemis dans nos lignes, ou tout près ?
    const intrus = v.ennemis.filter((e) => (e.y - procheSurLigne(this.ligne, e.x, e.y).y) * a < 16);
    if (intrus.length < 2) return;
    const auPoste = intrus.filter((e) => Math.hypot(e.x - this.poste.x, e.y - this.poste.y) < 45), l = auPoste.length ? auPoste : intrus;
    const x = l.reduce((s, e) => s + e.x, 0) / l.length, y = l.reduce((s, e) => s + e.y, 0) / l.length;
    const deja = v.moi.filter((s) => this.role.get(s.i) === 'defense').length, besoin = Math.ceil(l.length * 1.6) + 4 - deja;
    if (v.temps - this.derniereDefense > 18) { this.#ordonner('attaquer', this.#equipe('defense'), x, y); this.derniereDefense = v.temps; }
    const h = this.#hommes(besoin, x, y, auPoste.length ? [undefined, 'reserve', 'sape', 'ligne', 'assaut'] : [undefined, 'reserve']).filter((s) => Math.hypot(s.x - x, s.y - y) < (auPoste.length ? 200 : 110));
    if (h.length >= 3) this.#ordonner('attaquer', this.#affecter(h, 'defense'), x, y);
  }

  // --- percer --------------------------------------------------------------------------------

  /** Le secteur où l'on a vu le moins de monde. Un secteur jamais observé compte pour la moyenne. */
  #secteurFaible() {
    const { v } = this; let m = null;
    for (let k = 0; k < SECTEURS; k++) {
      const x = (k + 0.5) * L, p = procheSurLigne(this.ligneAdverse, x, this.ligneAdverse[0][1]);
      let observe = 0; for (let d = -20; d <= 20; d += 10) if (v.voit(p.x + d, p.y)) observe++;
      const n = observe >= 3 ? this.#menace(p.x, p.y, 34) : Math.max(this.#menace(p.x, p.y, 34), v.parCamp / SECTEURS * 0.9);
      const note = n + Math.abs(p.x - this.posteAdverse.x) * 0.035 + this.alea() * 3 - (this.sapes.some((s) => Math.abs(s.x - p.x) < 40) ? 6 : 0);
      if (!m || note < m.note) m = { note, x: p.x, y: p.y };
    }
    return m;
  }

  #percer() {
    const { v } = this, a = v.avant, t = v.temps;
    this.prochainAssaut ??= v.duree * (this.c.percee + (this.alea() - 0.5) * 0.08);
    const s = this.assaut;
    if (!s) {
      const urgence = t > v.duree * 0.80 && !this.dernierEffort;
      if ((t < this.prochainAssaut && !urgence) || v.moi.length < 8) return;
      const c = this.#secteurFaible(), sape = this.sapes.filter((q) => q.finie).sort((p, q) => Math.abs(p.x - c.x) - Math.abs(q.x - c.x))[0];
      const base = sape && Math.abs(sape.x - c.x) < 55 ? { x: sape.x, y: sape.y } : procheSurLigne(this.ligne, c.x, this.ligne[0][1]);
      const force = Math.min(0.85, this.c.force + (urgence ? 0.2 : 0)), h = this.#hommes(v.moi.length * force, base.x, base.y, [undefined, 'reserve', 'raid', 'defense']);
      if (h.length < Math.max(6, v.moi.length * 0.25)) {
        // Trop de monde tient des positions ? Après trois essais, on les abandonne pour rassembler un vrai groupe.
        this.prochainAssaut = t + 20; if (++this.essais >= 3) { this.essais = 0; this.sansPositions = t + 150; for (const [i, r] of this.role) if (r.startsWith('position')) this.role.delete(i); } return;
      }
      this.essais = 0;
      if (urgence) this.dernierEffort = true;
      this.#ordonner('aller', this.#affecter(h, 'assaut'), base.x, base.y);
      this.assaut = { phase: 'rassembler', depuis: t, base, cible: c, taille: h.length }; return;
    }
    const e = this.#equipe('assaut');
    if (s.phase === 'rassembler') {
      const prets = e.filter((q) => Math.hypot(q.x - s.base.x, q.y - s.base.y) < 16 + s.taille * 0.6).length;
      if (prets < e.length * 0.85 && t - s.depuis < 80) return;
      const p2 = procheSurLigne(this.secondeAdverse, s.cible.x, this.secondeAdverse[0][1]);
      this.#ordonner('attaquer', e, s.cible.x, s.cible.y); this.#ordonner('attaquer', e, (p2.x + this.posteAdverse.x) / 2, p2.y, { suite: true }); this.#ordonner('attaquer', e, this.posteAdverse.x, this.posteAdverse.y, { suite: true });
      // Diversion : quelques hommes attirent l'attention plus loin.
      const d = this.#hommes(v.moi.length * 0.06, s.cible.x > LARGEUR / 2 ? 40 : LARGEUR - 40, s.base.y, [undefined]);
      if (d.length >= 3) this.#ordonner('attaquer', this.#affecter(d, 'raid'), borner(d[0].x, 10, LARGEUR - 10), s.cible.y - a * 26);
      s.phase = 'attaquer'; s.depuis = t; return;
    }
    // On insiste tant qu'il reste assez de monde ; sinon les survivants rentrent.
    if (e.length < Math.max(4, s.taille * 0.28) || t - s.depuis > 170) {
      const p = procheSurLigne(this.ligne, s.cible.x, this.ligne[0][1]), loin = e.filter((q) => Math.hypot(q.x - this.posteAdverse.x, q.y - this.posteAdverse.y) > 45);
      this.#ordonner('aller', loin, p.x, p.y); this.#ordonner('attaquer', e.filter((q) => !loin.includes(q)), this.posteAdverse.x, this.posteAdverse.y);
      this.#liberer('assaut'); this.assaut = null; this.prochainAssaut = t + this.c.repos * (0.8 + this.alea() * 0.5); return;
    }
    if (this.#chaque('relance', 9)) {
      const immobiles = e.filter((q) => q.libre && Math.hypot(q.x - this.posteAdverse.x, q.y - this.posteAdverse.y) > 5);
      this.#ordonner('attaquer', immobiles, this.posteAdverse.x, this.posteAdverse.y);
    }
  }

  // --- positions entre les lignes -----------------------------------------------------------------

  #tenirPositions() {
    const { v } = this;
    if (v.temps < v.duree * this.c.installe || v.temps < this.sansPositions || !this.#chaque('positions', 8)) return;
    const l = v.positions.map((p, k) => ({ ...p, k, d: Math.hypot(p.x - this.poste.x, p.y - this.poste.y) - (p.tenu === this.camp ? 60 : 0) })).sort((a, b) => a.d - b.d);
    l.slice(0, this.c.positions).forEach((p) => {
      const role = 'position' + p.k, e = this.#equipe(role), voulu = Math.max(4, Math.round(v.parCamp * 0.08)), danger = this.#menace(p.x, p.y, p.rayon + 12);
      if (danger > voulu * 2.2 && e.length < danger * 0.5) { if (e.length) { const q = procheSurLigne(this.ligne, p.x, p.y); this.#ordonner('aller', e, q.x, q.y); this.#liberer(role); } return; }
      if (e.length < voulu * 0.6 && !(this.assaut && this.assaut.phase === 'attaquer')) {
        const h = this.#hommes(Math.max(voulu, danger * 1.3) - e.length, p.x, p.y, [undefined]);
        if (h.length >= 3) this.#ordonner(p.tenu === 1 - this.camp || danger > 2 ? 'attaquer' : 'aller', this.#affecter(h, role), p.x, p.y + (this.alea() - 0.5) * 4);
      } else if (p.tenu === this.camp && !e.some((s) => s.etat === 3)) this.#ordonner('cacher', e.filter((s) => s.libre), p.x, p.y);
      else if (p.tenu !== this.camp) this.#ordonner('attaquer', e.filter((s) => s.libre || s.etat === 3), p.x, p.y);
    });
  }

  // --- creuser vers l'avant, miner -------------------------------------------------------------------

  #saper() {
    const { v } = this, a = v.avant;
    for (const s of this.sapes) if (!s.finie && v.temps - s.depuis > 12) { const e = this.#equipe('sape'); if (!e.length || e.every((q) => q.libre)) { s.finie = true; this.#liberer('sape'); } }
    if (this.c.mines && !this.minee && v.temps > 8) {
      const h = this.#hommes(this.c.mines, this.poste.x, this.poste.y, [undefined]), x = borner(LARGEUR / 2 + (this.alea() - 0.5) * 120, 40, LARGEUR - 40), p = procheSurLigne(this.ligne, x, this.ligne[0][1]);
      this.minee = true; this.#ordonner('pieger', h, p.x, p.y + a * 24); this.#ordonner('aller', h, p.x, p.y, { suite: true });
    }
    if (this.sapes.length >= this.c.sape || this.sapes.some((s) => !s.finie) || v.temps < 20 || v.temps > v.duree * 0.7 || this.assaut) return;
    const c = this.#secteurFaible(), p = procheSurLigne(this.ligne, c.x, this.ligne[0][1]), l = borner(Math.abs(c.y - p.y) - 44, 18, 62), trace = [[p.x, p.y]];
    for (let d = 9, k = 1; d < l; d += 9, k++) trace.push([p.x + (k % 2 ? 4 : -4), p.y + a * d]);
    trace.push([p.x, p.y + a * l], [p.x + (p.x > LARGEUR / 2 ? -12 : 12), p.y + a * (l + 1)]);
    const h = this.#hommes(Math.max(6, v.parCamp * 0.12), p.x, p.y, [undefined]);
    if (h.length < 4) return;
    this.#ordonner('creuser', this.#affecter(h, 'sape'), p.x, p.y, { trace }); this.sapes.push({ x: p.x, y: p.y + a * l, depuis: v.temps, finie: false });
  }

  #raids() {
    const { v } = this;
    if (!this.c.raid || this.assaut) return;
    this.prochainRaid ??= 70 + this.alea() * this.c.raid;
    if (v.temps < this.prochainRaid) return;
    this.prochainRaid = v.temps + this.c.raid * (0.7 + this.alea() * 0.6); this.#liberer('raid');
    const cibles = [...this.vus.values()].filter((e) => v.temps - e.t < 30), seules = cibles.filter((e) => this.#menace(e.x, e.y, 18) <= 6), e = seules[Math.floor(this.alea() * seules.length)];
    if (!e) return;
    const h = this.#hommes(v.parCamp * 0.1, e.x, e.y, [undefined]);
    if (h.length < 4) return;
    const p = procheSurLigne(this.ligne, e.x, e.y); this.#ordonner('attaquer', this.#affecter(h, 'raid'), e.x, e.y); this.#ordonner('aller', h, p.x, p.y, { suite: true });
  }

  /** Les hommes sans mission reviennent boucher les trous de la première ligne. */
  #regarnir() {
    const { v } = this; this.#liberer('defense');
    const isoles = this.libres.filter((s) => s.libre && !this.pris.has(s.i) && !this.role.has(s.i) && procheSurLigne(this.ligne, s.x, s.y).d > 12 && procheSurLigne(this.seconde, s.x, s.y).d > 12);
    const groupes = new Map(); for (const s of isoles) { const k = Math.floor(s.x / L); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(s); }
    for (const [k, h] of groupes) { const p = procheSurLigne(this.ligne, (k + 0.5) * L, this.ligne[0][1]); this.#ordonner('aller', h, p.x, p.y); }
  }
}
export const CARACTERES_IA = Object.keys(CARACTERES);
