// Le commandant adverse. Il voit seulement ce que ses soldats voient et donne des ordres comme un
// joueur, une fois par seconde. Son caractère change le moment et la force de ses attaques.

import { creerAlea, borner } from '../commun/alea.js';
import { LARGEUR, HAUTEUR, POSTES, trancheesDeDepart, procheSurLigne, quandSecteur } from '../commun/terrain.js';

// Les moments sont des fractions de la durée prévue. sape : boyaux d'approche ; chantiers : tranchées creusées
// en même temps ; tranchees : combien elle en creuse en tout.
const CARACTERES = {
  prudente: { percee: 0.62, installe: 0.10, force: 0.50, repos: 150, raid: 0, positions: 1, sape: 2, chantiers: 3, tranchees: 11, reserve: 0.26, mines: 8 },
  equilibree: { percee: 0.50, installe: 0.07, force: 0.58, repos: 105, raid: 150, positions: 2, sape: 2, chantiers: 2, tranchees: 8, reserve: 0.20, mines: 4 },
  agressive: { percee: 0.27, installe: 0.02, force: 0.70, repos: 65, raid: 80, positions: 3, sape: 1, chantiers: 2, tranchees: 6, reserve: 0.12, mines: 0 },
};
const long = (l) => l.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0);
/** Un boyau en zigzag : un tir dans l'axe ne le prend pas en enfilade. */
function zigzag(a, b, large) { const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.round(d / 9)), ux = (b.x - a.x) / (d || 1), uy = (b.y - a.y) / (d || 1), r = [[a.x, a.y]]; for (let k = 1; k < n; k++) { const c = k % 2 ? large : -large; r.push([a.x + ux * d * k / n - uy * c, a.y + uy * d * k / n + ux * c]); } r.push([b.x, b.y]); return r; }
// Elle découpe le front en tranches d'une cinquantaine de mètres.
let SECTEURS, L; quandSecteur(() => { SECTEURS = Math.round(LARGEUR / 52.8); L = LARGEUR / SECTEURS; });

export class Commandant {
  constructor(camp, caractere = 'equilibree', graine = 1) {
    const g = CARACTERES[caractere] || CARACTERES.equilibree, k = LARGEUR / 316.8; this.camp = camp; this.ampleur = k; this.c = { ...g, positions: Math.round(g.positions * k), sape: Math.round(g.sape * k), chantiers: Math.round(g.chantiers * k), tranchees: Math.round(g.tranchees * k) }; this.alea = creerAlea(graine + 99);
    const l = trancheesDeDepart(); this.ligne = l.find((t) => t.camp === camp && t.nom === 'premiere ligne').points; this.seconde = l.find((t) => t.camp === camp && t.nom === 'seconde ligne').points;
    this.ligneAdverse = l.find((t) => t.camp !== camp && t.nom === 'premiere ligne').points; this.secondeAdverse = l.find((t) => t.camp !== camp && t.nom === 'seconde ligne').points;
    this.poste = POSTES[camp]; this.posteAdverse = POSTES[1 - camp];
    this.vus = new Map(); this.role = new Map(); this.assaut = null; this.prochainAssaut = null; this.prochainRaid = null; this.sapes = []; this.chantiers = []; this.relies = new Set(); this.fortifies = new Set(); this.derniereDefense = -99; this.derniers = {}; this.essais = 0; this.sansPositions = 0; this.avant = new Map(); this.tombes = [];
  }

  /** Renvoie la liste des ordres à donner. */
  penser(v) {
    this.v = v; this.ordres = []; this.vivants = new Map(v.moi.map((s) => [s.i, s])); this.libres = v.moi.filter((s) => s.etat !== 5);
    for (const e of v.ennemis) this.vus.set(e.i, { x: e.x, y: e.y, t: v.temps });
    for (const [i, e] of this.vus) if (v.temps - e.t > 75) this.vus.delete(i);
    this.#compterPertes(); this.pris = new Set();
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
    const bon = (r) => roles.includes(r) || (r !== undefined && r.startsWith('sape') && roles.includes('sape'));
    return this.libres.filter((s) => !this.pris.has(s.i) && bon(this.role.get(s.i))).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, Math.max(0, Math.round(n)));
  }
  #equipe(role) { return this.libres.filter((s) => this.role.get(s.i) === role); }
  #affecter(hommes, role) { for (const s of hommes) this.role.set(s.i, role); return hommes; }
  #liberer(role) { for (const [i, r] of this.role) if (r === role) this.role.delete(i); }

  /** Où ses hommes sont tombés : ceux qui manquent à l'appel depuis la dernière fois. */
  #compterPertes() {
    const t = this.v.temps; for (const [i, p] of this.avant) if (!this.vivants.has(i)) this.tombes.push({ ...p, t }); if (this.tombes.length && t - this.tombes[0].t > 300) this.tombes = this.tombes.filter((o) => t - o.t <= 300);
    this.avant = new Map(this.v.moi.map((s) => [s.i, { x: s.x, y: s.y }]));
  }
  /** Ce qu'un endroit lui a coûté, en part de son armée (0,1 : un homme sur dix). Elle oublie en quelques minutes. */
  #saignee(x, y, r) { let n = 0; for (const o of this.tombes) if (Math.hypot(o.x - x, o.y - y) < r) n += Math.exp(-(this.v.temps - o.t) / 140); return n / this.v.parCamp; }
  /** De 1 (rien perdu) à presque 0 (hécatombe) : la part des hommes qu'elle accepte encore d'y mettre. */
  #envie(x, y, r, seuil = 0.08) { return 1 / (1 + (this.#saignee(x, y, r) / seuil) ** 1.4); }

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
      const note = n + Math.abs(p.x - this.posteAdverse.x) * 0.035 + this.alea() * 3 - (this.sapes.some((s) => Math.abs(s.x - p.x) < 40) ? 6 : 0) + this.#saignee(p.x, p.y - v.avant * 25, 60) * 90;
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
      if (t < this.prochainAssaut && !urgence) return;
      // Plus assez d'hommes pour un assaut en règle : les derniers tentent le poste ennemi, plutôt que d'attendre sans fin.
      if (v.moi.length < 12) { if (this.#chaque('derniers', 40)) { this.role.clear(); this.#ordonner('attaquer', this.libres, this.posteAdverse.x, this.posteAdverse.y); } return; }
      const c = this.#secteurFaible(), sape = this.sapes.filter((q) => q.finie).sort((p, q) => Math.abs(p.x - c.x) - Math.abs(q.x - c.x))[0];
      const base = sape && Math.abs(sape.x - c.x) < 55 ? { x: sape.x, y: sape.y } : procheSurLigne(this.ligne, c.x, this.ligne[0][1]);
      const force = Math.min(0.85, this.c.force + (urgence ? 0.2 : 0)) * (urgence ? 1 : 0.45 + 0.55 * this.#envie(c.x, c.y - v.avant * 25, 60, 0.12)), h = this.#hommes(v.moi.length * force, base.x, base.y, [undefined, 'reserve', 'raid', 'defense']);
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
      if (prets < e.length * 0.85 && t - s.depuis < 80 * this.ampleur) return;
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
    if (v.temps < v.duree * this.c.installe || v.temps < this.sansPositions || (v.moi.length < 12 && v.temps > this.prochainAssaut) || !this.#chaque('positions', 8)) return;
    const l = v.positions.map((p, k) => ({ ...p, k, d: Math.hypot(p.x - this.poste.x, p.y - this.poste.y) - (p.tenu === this.camp ? 60 : 0) })).sort((a, b) => a.d - b.d);
    l.slice(0, this.c.positions).forEach((p) => {
      const role = 'position' + p.k, e = this.#equipe(role), plein = Math.max(4, Math.round(v.parCamp * 0.08)), envie = this.#envie(p.x, p.y, p.rayon + 14), voulu = Math.round(plein * envie), danger = this.#menace(p.x, p.y, p.rayon + 12);
      if (envie < 0.3 && !e.length) return;                      // trop cher : elle laisse cette position, le temps d'oublier
      if (danger > voulu * 2.2 && e.length < danger * 0.5) { if (e.length) { const q = procheSurLigne(this.ligne, p.x, p.y); this.#ordonner('aller', e, q.x, q.y); this.#liberer(role); } return; }
      if (e.length < voulu * 0.6 && !(this.assaut && this.assaut.phase === 'attaquer')) {
        const h = this.#hommes(Math.max(voulu, danger * 1.3 * envie) - e.length, p.x, p.y, [undefined]);
        if (h.length >= 3) this.#ordonner(p.tenu === 1 - this.camp || danger > 2 ? 'attaquer' : 'aller', this.#affecter(h, role), p.x, p.y + (this.alea() - 0.5) * 4);
      } else if (p.tenu === this.camp && !e.some((s) => s.etat === 3)) this.#ordonner('cacher', e.filter((s) => s.libre), p.x, p.y);
      else if (p.tenu !== this.camp) this.#ordonner('attaquer', e.filter((s) => s.libre || s.etat === 3), p.x, p.y);
    });
  }

  // --- creuser vers l'avant, miner -------------------------------------------------------------------

  #saper() {
    const { v } = this, a = v.avant, t = v.temps;
    for (const c of this.chantiers) if (!c.finie && t - c.depuis > 12) { const e = this.#equipe(c.role); if (!e.length || e.every((q) => q.libre)) { c.finie = true; this.#liberer(c.role); } }
    if (this.c.mines && !this.minee && t > 8) {
      const h = this.#hommes(this.c.mines, this.poste.x, this.poste.y, [undefined]), x = borner(LARGEUR / 2 + (this.alea() - 0.5) * 120, 40, LARGEUR - 40), p = procheSurLigne(this.ligne, x, this.ligne[0][1]);
      this.minee = true; this.#ordonner('pieger', h, p.x, p.y + a * 24); this.#ordonner('aller', h, p.x, p.y, { suite: true });
    }
    if (t < 20 || this.chantiers.length >= this.c.tranchees || this.chantiers.filter((c) => !c.finie).length >= this.c.chantiers) return;
    const c = this.#prochainChantier(); if (!c) return; const h = this.#hommes(Math.max(5, v.parCamp * (c.sape ? 0.12 : 0.08)), ...c.trace[0], [undefined]); if (h.length < 4) return;
    c.fait(); const [x, y] = c.trace[c.trace.length - 1], q = { role: 'sape' + this.chantiers.length, depuis: t, finie: false, trace: c.trace, x: c.sape ? c.sape.x : x, y: c.sape ? c.sape.y : y }; this.chantiers.push(q); if (c.sape) this.sapes.push(q);
    this.#ordonner('creuser', this.#affecter(h, q.role), x, y, { trace: c.trace });
  }

  /** Ce qui vaut le plus la peine d'être creusé : approcher l'ennemi, relier une position tenue, la fortifier,
      élargir une approche, relier ses deux lignes. */
  #prochainChantier() {
    const { v } = this, a = v.avant;
    if (this.sapes.length < this.c.sape && !this.assaut && v.temps < v.duree * 0.7 && this.sapes.every((s) => s.finie)) {
      const c = this.#secteurFaible(), p = procheSurLigne(this.ligne, c.x, this.ligne[0][1]), l = borner(Math.abs(c.y - p.y) - 44, 18, 62 * Math.max(1, HAUTEUR / 273.6)), brut = zigzag(p, { x: p.x, y: p.y + a * l }, 4), trace = this.#libre([...brut, [p.x + (p.x > LARGEUR / 2 ? -12 : 12), p.y + a * (l + 1)]]), [x, y] = trace[Math.min(trace.length, brut.length) - 1];
      if (long(trace) > 14) return { trace, sape: { x, y }, fait: () => {} };
    }
    const calme = (x, y) => this.#menace(x, y, 30) < 3 && this.#envie(x, y, 30) > 0.45, siennes = v.positions.map((p, k) => ({ ...p, k })).filter((p) => p.tenu === this.camp && calme(p.x, p.y));
    for (const p of siennes) if (!this.relies.has(p.k)) {
      const o = this.#tranchee(p.x, p.y), d = o ? Math.hypot(p.x - o.x, p.y - o.y) : 0, fait = () => this.relies.add(p.k); if (!o || d < p.rayon + 8 || d > 110) { fait(); continue; }
      const u = 1 - p.rayon * 0.6 / d, trace = this.#libre(zigzag(o, { x: o.x + (p.x - o.x) * u, y: o.y + (p.y - o.y) * u }, 3.4)); if (long(trace) < 12) { fait(); continue; } return { trace, fait };
    }
    for (const p of siennes) if (!this.fortifies.has(p.k)) { const y = p.y + a * p.rayon * 0.55, fait = () => this.fortifies.add(p.k), trace = this.#libre([[p.x - 14, y - a * 3], [p.x - 7, y], [p.x + 1, y - a * 2.4], [p.x + 8, y], [p.x + 14, y - a * 3]]); if (long(trace) < 14) { fait(); continue; } return { trace, fait }; }
    for (const s of this.sapes) if (s.finie && !s.elargie && calme(s.x, s.y)) { const c = s.x > LARGEUR / 2 ? 1 : -1, fait = () => { s.elargie = true; }, trace = this.#libre([[s.x, s.y], [s.x + c * 9, s.y + a * 2.4], [s.x + c * 18, s.y - a * 0.6], [s.x + c * 27, s.y + a * 1.6]]); if (long(trace) < 10) { fait(); continue; } return { trace, fait }; }
    // Enfin, des boyaux entre ses deux lignes, là où il n'y en a pas encore : les renforts passent à l'abri.
    for (const x of [0.5, 0.3, 0.7, 0.2, 0.8].map((k) => k * LARGEUR)) {
      const p = procheSurLigne(this.ligne, x, this.ligne[0][1]), q = procheSurLigne(this.seconde, x, this.seconde[0][1]); if (Math.abs(q.x - x) > 6 || !calme(p.x, p.y)) continue;
      const m = this.#tranchee((p.x + q.x) / 2, (p.y + q.y) / 2); if (m && m.d < 9) continue; const trace = this.#libre(zigzag(q, p, 3));
      if (long(trace) > 14 && !this.chantiers.some((c) => Math.abs(c.trace[0][0] - trace[0][0]) < 16 && Math.abs(c.trace[0][1] - trace[0][1]) < 6)) return { trace, fait: () => {} };
    }
    return null;
  }

  /** Le point le plus proche de ses propres tranchées, déjà creusées. */
  #tranchee(x, y) { let m = null; for (const t of this.v.terrain.tranchees.values()) if (t.camp === this.camp) t.ech.forEach(([p, q], i) => { const d = Math.hypot(p - x, q - y); if (t.prof[i] > 200 && (!m || d < m.d)) m = { x: p, y: q, d }; }); return m; }

  /** Un tracé s'arrête avant un mur ou le bord du secteur. */
  #libre(trace) { const T = this.v.terrain, r = [trace[0]]; for (const [x, y] of trace.slice(1)) { const [px, py] = r[r.length - 1], n = Math.ceil(Math.hypot(x - px, y - py)); for (let k = 1; k <= n; k++) { const a = px + (x - px) * k / n, b = py + (y - py) * k / n; if (a < 4 || b < 4 || a > LARGEUR - 4 || b > HAUTEUR - 4 || [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([u, w]) => T.mur[T.case(a + u, b + w)])) return r; } r.push([x, y]); } return r; }

  #raids() {
    const { v } = this;
    if (!this.c.raid || this.assaut) return;
    this.prochainRaid ??= 70 + this.alea() * this.c.raid;
    if (v.temps < this.prochainRaid) return;
    this.prochainRaid = v.temps + this.c.raid * (0.7 + this.alea() * 0.6); this.#liberer('raid');
    const cibles = [...this.vus.values()].filter((e) => v.temps - e.t < 30), seules = cibles.filter((e) => this.#menace(e.x, e.y, 18) <= 6 && this.#envie(e.x, e.y, 35) > 0.5), e = seules[Math.floor(this.alea() * seules.length)];
    if (!e) return;
    const h = this.#hommes(v.parCamp * 0.1, e.x, e.y, [undefined]);
    if (h.length < 4) return;
    const p = procheSurLigne(this.ligne, e.x, e.y); this.#ordonner('attaquer', this.#affecter(h, 'raid'), e.x, e.y); this.#ordonner('aller', h, p.x, p.y, { suite: true });
  }

  /** Les hommes sans mission reviennent boucher les trous de la première ligne. */
  #regarnir() {
    const { v } = this; this.#liberer('defense');
    // Derrière la seconde ligne, on est à l'abri : c'est la réserve, elle attend qu'on ait besoin d'elle.
    const enReserve = (s) => (s.y - procheSurLigne(this.seconde, s.x, s.y).y) * v.avant < 0;
    const isoles = this.libres.filter((s) => s.libre && !enReserve(s) && !this.pris.has(s.i) && !this.role.has(s.i) && procheSurLigne(this.ligne, s.x, s.y).d > 12 && procheSurLigne(this.seconde, s.x, s.y).d > 12 && !this.chantiers.some((c) => c.finie && procheSurLigne(c.trace, s.x, s.y).d < 3));      // on garde aussi les tranchées qu'on a creusées
    const groupes = new Map(); for (const s of isoles) { const k = Math.floor(s.x / L); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(s); }
    for (const [k, h] of groupes) { const p = procheSurLigne(this.ligne, (k + 0.5) * L, this.ligne[0][1]); this.#ordonner('aller', h, p.x, p.y); }
  }
}
export const CARACTERES_IA = Object.keys(CARACTERES);
