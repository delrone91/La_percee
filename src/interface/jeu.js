// La bataille côté joueur : il affiche ce que le serveur envoie et lui transmet les ordres.

import { POSTES, POSITIONS, LARGEUR, HAUTEUR, echantillonner, procheSurLigne } from '../commun/terrain.js';
import { ORDRES } from '../commun/regles.js';
import { borner } from '../commun/alea.js';
import { reglages } from './reglages.js';
import { cadre, versCadre } from './cadre.js';
import { Monde } from './monde.js';
import { Roue } from './roue.js';
import { Tableau } from './tableau.js';
import { etiquetteSeul, etiquetteGroupe } from './noms.js';
import * as Trace from './trace.js';

const $ = (id) => document.getElementById(id), CAMP = 0;
const ORDRE_DE = { Aller: 'aller', Attaquer: 'attaquer', 'Se cacher': 'cacher', Creuser: 'creuser', 'Piéger': 'pieger', Couper: 'couper', Rejoindre: 'creuser' }, NOM_DE = Object.fromEntries(Object.entries(ORDRE_DE).filter(([a]) => a !== 'Rejoindre').map(([a, b]) => [b, a]));
const ENNEMI = { jaune: [0xe9b21a, 0x7a5200, '#6b4a00'], rouge: [0xd8261a, 0x7a0f08, '#6d0f07'] };

export class Jeu {
  /** surFin(resultat) : la bataille est finie et le joueur veut voir le bilan. surSurvol(objet) : pour les bruits de l'interface. */
  constructor(moteur, son, partie, { surFin, surSurvol }) {
    this.moteur = moteur; this.son = son; this.partie = partie; this.surFin = surFin; this.fil = new AbortController(); this.couleur = ENNEMI[reglages.camps === 'Bleu et jaune' ? 'jaune' : 'rouge'];
    this.monde = new Monde(moteur, { partie, camp: CAMP, ennemi: this.couleur[0], ennemiSombre: this.couleur[1], surMessage: (m) => this.#message(m), surBruit: (g, x, y, e) => this.#bruit(g, x, y, e) }); this.etat = this.monde.etat; this.scene = this.monde.scene; this.terrain = this.monde.terrain;
    this.tableau = new Tableau(moteur); this.roue = new Roue($('roue'), $('jeu'), { surSurvol, duClic: (x, y) => (reglages.clicEnnemi === 'Attaquer' && this.#sous(x, y, this.etat.ennemis()) >= 0 ? 'Attaquer' : 'Aller'), signal: this.fil.signal });
    this.choisis = new Set(); this.groupes = new Map(); this.trace = null; this.cadre = null; this.touches = new Set(); this.souris = { x: 720, y: 405, dedans: false }; this.alerte = null; this.attaches = []; this.chantier = null; this.etiquettes = new Map();
    this.taille(); this.#commandes(); $('interface').hidden = false; $('finie').hidden = true; this.annulerTrace(); $('chantier').hidden = true; $('alerte').hidden = true; this.#puces(); this.pret = this.monde.pret;
  }

  /** Range tout : plus d'écouteurs, plus de calcul, mémoire rendue. */
  arreter() { this.fil.abort(); clearTimeout(this.minuteur); this.roue.fermer(); this.monde.arreter(); this.tableau.liberer(); $('interface').hidden = true; $('etiquettes').innerHTML = ''; $('craie').innerHTML = ''; $('groupes').innerHTML = ''; }

  // --- serveur -----------------------------------------------------------------------------------

  envoyer(ordre, x, y, plus = {}) { const soldats = [...this.choisis]; if (soldats.length) this.monde.envoyer({ type: 'ordre', ordre, soldats, x, y, ...plus }); return soldats.length; }

  #message(m) {
    if (m.type === 'refus') return this.avertir(m.erreur);
    if (m.type !== 'etat') return;
    for (const i of [...this.choisis]) if (this.etat.mort[i]) this.choisis.delete(i);
    for (const [k, g] of this.groupes) { for (const i of g) if (this.etat.mort[i]) g.delete(i); if (!g.size) { this.groupes.delete(k); this.#puces(); } }
    for (const e of m.evenements) if (e.e === 'alerte') { this.alerte = { x: e.x, y: e.y, texte: e.texte }; this.avertir(e.texte, true); }
    this.tableau.afficher({ temps: m.temps, debout: m.debout, reperes: m.reperes, ennemi: this.couleur[2], etroit: cadre.etroit });
    // La même chose en texte, pour les lecteurs d'écran.
    if (m.tick % 50 === 0 || !this.dit) { this.dit = true; $('resume').textContent = `${Math.floor(m.temps / 60)} minutes. ${m.debout} soldats debout, ${m.reperes} ennemis repérés.`; }
    if (m.fin && !this.fini) this.#finir(m.fin);
  }

  /** La bataille est finie : le joueur reste sur le terrain et va voir le bilan quand il veut. */
  #finir(fin) {
    this.fini = fin; this.annulerTrace(); this.chantier = null; this.roue.fermer(); this.etat.calmer(); for (const t of this.terrain.tranchees.values()) t.prevue = false;
    const r = fin.victoire ? 'Victoire' : 'Défaite'; this.avertir(r); $('resultat').textContent = r; $('finie').hidden = false;
  }

  /** Où l'on entend un bruit : distance à l'oreille du joueur, et côté. */
  #lieu(x, y) { const v = this.scene.camera.v, e = this.scene.camera.versEcran(borner(x, 0, LARGEUR), borner(y, 0, HAUTEUR)); return [Math.hypot(x - v.x, y - v.y, v.d * 0.62), borner((e.x / cadre.l - 0.5) * 1.8, -0.9, 0.9)]; }
  #bruit(g, x, y, e) { const [d, p] = this.#lieu(x, y); if (g === 'tir') this.son.tir(e.x0 === undefined ? d + 60 : d, p); else this.son[g](d, p); }

  avertir(texte, lieu = false) { const a = $('alerte'); a.textContent = texte + (lieu ? ' · Espace' : ''); a.hidden = false; clearTimeout(this.minuteur); this.minuteur = setTimeout(() => { a.hidden = true; }, 5000); }

  // --- sélection ------------------------------------------------------------------------------------

  choisir(l, ajouter = false) { this.chantier = null; if (!ajouter) this.choisis.clear(); for (const i of l) this.choisis.add(i); if (this.trace) this.annulerTrace(); this.#puces(); }
  /** Le soldat sous la souris, ou -1. */
  #sous(x, y, liste = this.etat.amis()) { let m = -1, dm = 26; const z = this.scene.camera.v.d < 40 ? 1.8 : 1; for (const i of liste) { const p = this.scene.camera.versEcran(this.etat.x[i], this.etat.y[i], 1.1); if (!p.devant) continue; const d = Math.hypot(p.x - x, (p.y - y) * 0.8) / z; if (d < dm) { dm = d; m = i; } } return m; }
  #dansCadre(c) { const x0 = Math.min(c.x0, c.x1), x1 = Math.max(c.x0, c.x1), y0 = Math.min(c.y0, c.y1), y1 = Math.max(c.y0, c.y1); return this.etat.amis().filter((i) => { const p = this.scene.camera.versEcran(this.etat.x[i], this.etat.y[i], 0.8); return p.devant && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; }); }
  #centre(l) { let x = 0, y = 0; for (const i of l) { x += this.etat.x[i]; y += this.etat.y[i]; } return [x / l.length, y / l.length]; }

  enregistrerGroupe(k) { if (!this.choisis.size) return; for (const g of this.groupes.values()) for (const i of this.choisis) g.delete(i); this.groupes.set(k, new Set(this.choisis)); for (const [n, g] of this.groupes) if (!g.size) this.groupes.delete(n); this.#puces(); }
  rappelerGroupe(k) { const g = this.groupes.get(k); if (!g) return; const deja = this.#actif() === k; this.choisir(g); if (deja) this.scene.camera.allerA(...this.#centre([...g])); }
  #actif() { for (const [k, g] of this.groupes) if (g.size && g.size === this.choisis.size && [...g].every((i) => this.choisis.has(i))) return k; return null; }
  #puces() { const a = this.#actif(); $('groupes').innerHTML = [...this.groupes.keys()].sort().map((k) => `<button type="button" class="numero${k === a ? ' choisi' : ''}" data-groupe="${k}" aria-label="Groupe ${k}">${k}</button>`).join(''); }

  // --- ordres -------------------------------------------------------------------------------------------

  #ordre({ outil, x, y, maj }) {
    const ordre = ORDRE_DE[outil]; let p = this.scene.camera.versSol(x, y); if (ordre === 'attaquer') { const k = this.#sous(x, y, this.etat.ennemis()); if (k >= 0) p = { x: this.etat.x[k], y: this.etat.y[k] }; }      // droit sur l'homme visé, pas sur le sol derrière lui
    if (!p || !ORDRES.includes(ordre)) return;
    if (this.fini) return this.avertir('La bataille est finie');
    if (!this.choisis.size) return this.avertir('Choisis d’abord tes soldats');
    if (outil === 'Rejoindre') { const t = this.#fosseSous(x, y); return t ? this.rejoindre(t.id, maj) : this.avertir('Cette tranchée est déjà finie'); }
    if (ordre === 'creuser') return this.trace ? this.validerTrace() : this.tracer(maj);
    if (this.trace) this.annulerTrace();
    if (ordre === 'couper' && !this.#aCouper(p.x, p.y)) return this.avertir('Pas de barbelés ici');
    this.envoyer(ordre, p.x, p.y, { suite: maj }); this.son.dire(ordre); if (ordre === 'attaquer' && this.choisis.size >= 15) this.son.assaut(this.choisis.size); else this.son.craie();
  }
  #aCouper(x, y) { return this.terrain.barbeles.some((b) => !b.coupe && Math.hypot(b.x - x, b.y - y) < 6.5) || this.etat.mines.some((m) => !m.amie && Math.hypot(m.x - x, m.y - y) < 8); }

  /** Passe en dessin de tranchées. Rien n'est proposé. liste : les tranchées dessinées, chacune avec ses points posés
      (brut), sa ligne adoucie (points) et `ouverte` tant qu'on la prolonge clic après clic. geste : le trait en cours. */
  tracer(suite = false) { this.chantier = null; this.trace = { liste: [], suite, geste: null, bout: null, version: 0 }; $('creuser').hidden = false; this.son.craie(); }

  /** Le point d'attache sous la souris, s'il y en a un. */
  #attache(p, sauf = null) { let m = null, dm = 30; for (const a of this.attaches) { if (sauf && Math.hypot(a.x - sauf[0], a.y - sauf[1]) < 3) continue; const d = Math.hypot(a.px - p.x, a.py - p.y); if (d < dm) { dm = d; m = a; } } return m; }

  /** La tranchée dessinée dont le bout est sous la souris. */
  #boutSous(p) { let m = null, dm = 34; for (const o of this.trace.liste) { const q = this.scene.camera.versEcran(...o.brut[o.brut.length - 1]), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < dm) { dm = d; m = o; } } return m && { o: m, d: dm }; }
  #ouvrir(depart) {
    const t = this.trace; t.liste = t.liste.filter((o) => o.brut.length > 1);
    for (const o of t.liste) o.ouverte = false; const o = { brut: [depart], points: [depart], ouverte: false }; t.liste.push(o); return o;
  }

  #appuyer(p) {
    const a = this.#attache(p), s = a || this.scene.camera.versSol(p.x, p.y); if (!s) return; const f = this.#boutSous(p), suit = f && (!a || f.d <= Math.hypot(a.px - p.x, a.py - p.y) + 2) ? f.o : null;
    this.trace.geste = { ...p, depart: [s.x, s.y], accroche: !!a, suit, bouge: false };      // reparti d'un bout : on continue cette tranchée ; d'ailleurs : c'en est une autre
  }
  #glisser(p) {
    const t = this.trace, g = t.geste; if (!g.bouge) { if (Math.hypot(p.x - g.x, p.y - g.y) < 7) return; g.bouge = true; g.o = g.suit || this.#ouvrir(g.depart); t.version++; } const o = g.o; if (!o) return;
    const a = this.#attache(p, o.brut[0]), s = a || this.scene.camera.versSol(p.x, p.y); if (!s) return; const f = o.brut[o.brut.length - 1];
    if (!a && Math.hypot(s.x - f[0], s.y - f[1]) > 2.2) { const n = o.brut.length; o.brut = Trace.prolonger(o.brut, [s.x, s.y]); if (o.brut.length > n) this.son.craie(); }
    t.bout = [s.x, s.y]; o.points = Trace.arrondir(Trace.prolonger(o.brut, t.bout));
  }
  /** Un trait se termine. Un simple clic pose un point, relié au précédent ; un clic sur le bout, ou sur un point d'attache, termine la tranchée. */
  #relacher() {
    const t = this.trace, g = t.geste, bout = t.bout; t.geste = t.bout = null; t.version++; let o = g.o;
    if (g.bouge) { if (!o) return; if (bout) o.brut = Trace.prolonger(o.brut, bout); o.ouverte = false; }
    else if (g.suit) { o = g.suit; const seule = o.brut.length === 1; o.ouverte = seule || !o.ouverte; }
    else { o = t.liste.find((q) => q.ouverte); if (o) { o.brut = Trace.prolonger(o.brut, g.depart); if (g.accroche) o.ouverte = false; } else { o = this.#ouvrir(g.depart); if (!o) return; o.ouverte = true; } this.son.craie(); }
    o.points = Trace.arrondir(o.brut);
  }
  /** Les tranchées dessinées assez longues pour être creusées. */
  #dessinees() { return this.trace.liste.map((o) => o.points).filter((l) => Trace.longueur(l) >= 1.5); }
  effacerTrace() { const t = this.trace; if (!t || !t.liste.length) return; t.liste.pop(); t.version++; this.son.craie(); }

  annulerTrace() { this.trace = null; $('creuser').hidden = true; }
  validerTrace() {
    const t = this.trace; if (!t) return; const l = this.#dessinees(); if (!l.length) return this.avertir(t.liste.length ? 'Trace une ligne plus longue' : 'Dessine d’abord ta tranchée'); const f = l[l.length - 1], [x, y] = f[f.length - 1];
    this.envoyer('creuser', x, y, { traces: l, suite: t.suite }); this.son.dire('creuser'); this.annulerTrace();
  }

  /** La tranchée prévue sous la souris, ou null. */
  #fosseSous(x, y) {
    const l = [...this.terrain.tranchees.values()].filter((t) => t.prevue && t.camp === CAMP && t.ech.length > 1); if (!l.length) return null; const s = this.scene.camera.versSol(x, y); if (!s) return null; let m = null, dm = 0.8 + this.scene.camera.v.d * 0.012;
    for (const t of l) { const d = procheSurLigne(t.ech, s.x, s.y).d - t.large / 2; if (d < dm) { dm = d; m = t; } } return m;
  }
  /** Envoie les soldats choisis aider à creuser une tranchée prévue. */
  rejoindre(id, suite = false) { const t = this.terrain.tranchees.get(id); if (!t || !this.choisis.size) return; const [x, y] = t.ech[t.ech.length - 1]; if (this.trace) this.annulerTrace(); this.envoyer('creuser', x, y, { rejoindre: id, suite }); this.son.dire('creuser'); this.chantier = null; }
  /** Les soldats choisis qui ne creusent pas encore cette tranchée. */
  #renforts(id) { return [...this.choisis].filter((i) => { const m = this.etat.missionDe.get(i), e = m && m.etapes[m.courant]; return !this.etat.mort[i] && !(e && e.type === 'creuser' && e.tranchee === id); }); }
  annulerChantier() { if (this.chantier === null) return; this.monde.envoyer({ type: 'annuler', tranchee: this.chantier }); this.chantier = null; }

  // --- souris et clavier -----------------------------------------------------------------------------------

  #commandes() {
    const toile = $('terrain'), pos = versCadre, o = { signal: this.fil.signal }, sur = (q, t, f, p = {}) => q.addEventListener(t, f, { ...o, ...p });
    sur(document, 'roue', (e) => {
      const d = e.detail, p = this.scene.camera.versSol(d.x, d.y); if (!this.choisis.size || !p || this.fini) { d.annuler = true; if (this.fini) this.avertir('La bataille est finie'); else if (!this.choisis.size) this.avertir('Choisis d’abord tes soldats'); return; }
      if (this.#aCouper(p.x, p.y)) d.outils.push('Couper'); if (this.#fosseSous(d.x, d.y)) d.outils[d.outils.indexOf('Creuser')] = 'Rejoindre'; const c = this.scene.camera.versEcran(...this.#centre([...this.choisis]), 0.5); if (c.devant) d.depart = [Math.round(c.x), Math.round(c.y)];
    });
    sur(document, 'ordre', (e) => this.#ordre(e.detail)); sur($('groupes'), 'click', (e) => { const k = e.target.dataset.groupe; if (k) this.rappelerGroupe(Number(k)); }); sur($('oui-creuser'), 'click', () => this.validerTrace()); sur($('non-creuser'), 'click', () => this.annulerTrace()); sur($('effacer-trace'), 'click', () => this.effacerTrace()); sur($('annuler-tranchee'), 'click', () => this.annulerChantier()); sur($('rejoindre'), 'click', () => this.rejoindre(this.chantier)); sur($('voir-fin'), 'click', () => this.surFin(this.fini));

    sur(toile, 'pointerdown', (e) => {
      const p = pos(e); toile.setPointerCapture(e.pointerId);
      if (e.button === 1) { e.preventDefault(); this.pivot = p; }
      else if (e.button === 0 && this.trace) this.#appuyer(p);
      else if (e.button === 0) this.cadre = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, maj: e.shiftKey };
    });
    sur(window, 'pointermove', (e) => {
      const p = pos(e); this.souris = { ...p, dedans: true, sur: e.target };
      if (this.pivot) { this.scene.camera.tourner((p.x - this.pivot.x) * 0.0052, (p.y - this.pivot.y) * 0.0045); this.pivot = p; }
      else if (this.trace && this.trace.geste) this.#glisser(p);
      else if (this.cadre) { this.cadre.x1 = p.x; this.cadre.y1 = p.y; }
    });
    sur(window, 'pointerup', (e) => {
      if (e.button === 1) this.pivot = null;
      if (e.button !== 0) return;
      if (this.trace && this.trace.geste) return this.#relacher();
      const c = this.cadre; this.cadre = null; if (!c) return;
      if (Math.hypot(c.x1 - c.x0, c.y1 - c.y0) < 6) { const i = this.#sous(c.x1, c.y1), q = i < 0 && !c.maj ? this.#fosseSous(c.x1, c.y1) : null; if (q) { this.chantier = q.id; this.son.craie(); return; } if (c.maj) { if (i >= 0) { this.choisis.has(i) ? this.choisis.delete(i) : this.choisis.add(i); this.#puces(); } } else this.choisir(i >= 0 ? [i] : []); if (i >= 0) this.son.dire('choisir');
        const m = i >= 0 && !c.maj && this.etat.missionDe.get(i), e = m && m.etapes[m.courant]; if (e && e.type === 'creuser' && e.tranchee) this.chantier = e.tranchee; }      // un piocheur mène à sa tranchée
      else this.choisir(this.#dansCadre(c), c.maj);
    });
    sur(document, 'pointerleave', () => { this.souris.dedans = false; });
    sur($('jeu'), 'wheel', (e) => { e.preventDefault(); const p = pos(e); this.scene.camera.zoomer(Math.exp(borner(e.deltaY, -240, 240) * 0.0013), this.scene.camera.versSol(p.x, p.y)); }, { passive: false }); sur(toile, 'mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
    sur(window, 'keydown', (e) => {
      const ch = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (ch && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); const k = Number(ch[1]); return e.shiftKey ? this.enregistrerGroupe(k) : this.rappelerGroupe(k); }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ') { e.preventDefault(); if (this.alerte) this.scene.camera.allerA(this.alerte.x, this.alerte.y, Math.min(this.scene.camera.d, 60)); return; }
      if (e.key === 'Escape') { if (this.trace) this.annulerTrace(); else if (this.chantier !== null) this.chantier = null; else if (this.cadre) this.cadre = null; else this.choisir([]); return; }
      if ((e.key === 'Backspace' || e.key === 'Delete') && this.trace) { e.preventDefault(); return this.effacerTrace(); }
      if (e.key === 'Enter' && this.trace) { e.preventDefault(); return this.validerTrace(); }
      this.touches.add(e.key.toLowerCase());
    });
    sur(window, 'keyup', (e) => this.touches.delete(e.key.toLowerCase())); sur(window, 'blur', () => { this.touches.clear(); this.pivot = null; this.souris.dedans = false; });
  }

  /** La souris devient un viseur pour dessiner une tranchée ou attaquer l'ennemi survolé, une main sur une tranchée prévue. */
  #viseur() {
    const s = this.souris, libre = s.dedans && s.sur === $('terrain') && !this.cadre && !this.pivot && !this.roue.ouverte;
    const v = this.trace ? 'crosshair' : !libre ? '' : reglages.clicEnnemi === 'Attaquer' && this.choisis.size && this.#sous(s.x, s.y, this.etat.ennemis()) >= 0 ? 'crosshair' : this.#sous(s.x, s.y) < 0 && this.#fosseSous(s.x, s.y) ? 'pointer' : '';
    if (v !== this.vise) { this.vise = v; $('terrain').style.cursor = v; }
  }

  #bouger(dt) {
    const t = this.touches, c = this.scene.camera, a = (...k) => k.some((q) => t.has(q)); let x = (a('d', 'arrowright') ? 1 : 0) - (a('q', 'arrowleft') ? 1 : 0), y = (a('s', 'arrowdown') ? 1 : 0) - (a('z', 'arrowup') ? 1 : 0); const s = this.souris;
    if (reglages.bords === 'Oui' && s.dedans && !x && !y && !this.pivot && !this.cadre && !this.roue.ouverte && s.sur === $('terrain')) { if (s.x < 10) x = -1; else if (s.x > cadre.l - 10) x = 1; if (s.y < 10) y = -1; else if (s.y > cadre.h - 10) y = 1; }
    // Maj donne un coup d'accélérateur, qui monte et redescend en douceur.
    this.boost = (this.boost || 1) + ((t.has('shift') ? 2.8 : 1) - (this.boost || 1)) * (1 - Math.exp(-dt * 12));
    if (!x && !y) return; const v = this.boost * (0.25 + reglages.camera * 0.17) * c.d * 0.62 * dt / Math.hypot(x, y); c.glisser(x * v, y * v);
  }

  // --- image --------------------------------------------------------------------------------------------------

  taille() { this.scene.taille(cadre.l, cadre.h); $('craie').setAttribute('viewBox', `0 0 ${cadre.l} ${cadre.h}`); }

  image(dt) {
    this.#bouger(dt); const E = this.etat, S = this.scene;
    for (let i = 0; i < E.n; i++) { S.soldats.choisi[i] = this.choisis.has(i) ? 1 : 0; S.soldats.surligne[i] = 0; }
    if (this.cadre && Math.abs(this.cadre.x1 - this.cadre.x0) > 6) for (const i of this.#dansCadre(this.cadre)) S.soldats.surligne[i] = 1;
    this.#viseur(); S.reperes.afficher(E.places(this.choisis), dt); this.monde.animer(dt); S.dessiner(); this.tableau.animer(dt, cadre.l, cadre.h, this.roue.outils); this.tableau.dessiner(); this.#dessus();
  }

  /** Tout ce qui est écrit ou tracé par-dessus le terrain. */
  #dessus() {
    const c = this.scene.camera, E = this.etat, traits = [], poses = [], l = [...this.choisis], P = (x, y, z = 0.15) => c.versEcran(x, y, z), f = (p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`; this.utiles = new Set();
    const double = (d, w, tiret = '') => traits.push(`<path class="ombre" d="${d}" stroke-width="${w * 1.7}"/><path d="${d}" stroke-width="${w}"${tiret}/>`);
    const rond = (p) => double(`M${(p.x + 30).toFixed(1)} ${(p.y - 4).toFixed(1)} a30 19 0 1 1 -9 -11 M${(p.x - 9).toFixed(1)} ${p.y.toFixed(1)} h18 M${p.x.toFixed(1)} ${(p.y - 7).toFixed(1)} v14`, 4.5);
    // Les ordres en cours de la sélection.
    const vues = new Map(); for (const i of l) { const m = E.missionDe.get(i); if (m) { if (!vues.has(m.id)) vues.set(m.id, [m, []]); vues.get(m.id)[1].push(i); } }
    for (const [m, membres] of vues.values()) {
      let a = this.#centre(membres); m.etapes.slice(m.courant).forEach((e, k) => {
        const p = P(...a), q = P(e.x, e.y); if (p.devant && q.devant) { const creuse = e.type === 'creuser' && !k; if (!creuse && Math.hypot(p.x - q.x, p.y - q.y) > 34) { const mx = (p.x + q.x) / 2 + (q.y - p.y) * 0.12, my = (p.y + q.y) / 2 - (q.x - p.x) * 0.12; double(`M${f(p)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${f(q)}`, 5, ' stroke-dasharray="15 11"'); } if (!creuse) rond(q); poses.push(q); this.#etiquette(`m${m.id}-${m.courant + k}`, NOM_DE[e.type], q.x + 38, q.y - 20, 'choisie'); }
        a = [e.x, e.y];
      });
    }
    for (const t of this.terrain.tranchees.values()) if (t.prevue && t.camp === CAMP) this.#fosse(t.ech, t.large, t.id === this.chantier ? (d, w, q) => double(d, w * 1.8, q) : double, P, t.prof);
    this.#montrerChantier();
    if (this.trace) this.#montrerTrace(double, P, traits);
    if (this.roue.ouverte) { const { x, y } = this.roue.cible, d = this.roue.depart; if (d) { const mx = (d[0] + x) / 2 + (y - d[1]) * 0.12, my = (d[1] + y) / 2 - (x - d[0]) * 0.12; double(`M${d[0]} ${d[1]} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`, 5, ' stroke-dasharray="15 11"'); } rond({ x, y }); }
    if (this.cadre) { const k = this.cadre, x = Math.min(k.x0, k.x1), y = Math.min(k.y0, k.y1), w = Math.abs(k.x1 - k.x0), h = Math.abs(k.y1 - k.y0); if (w + h > 6) double(`M${x} ${y} h${w} v${h} h${-w} Z`, 3); }
    for (const m of E.mines) { const p = P(m.x, m.y); if (p.devant && c.v.d < 130) traits.push(`<path d="M${p.x - 7} ${p.y - 5} l14 10 M${p.x + 7} ${p.y - 5} l-14 10" stroke="${m.amie ? '#9ccaff' : 'var(--ennemi)'}" stroke-width="4"/>`); }
    $('craie').innerHTML = traits.join('');
    // Étiquettes : la sélection, les groupes, les positions, les postes attaqués.
    const actif = this.#actif();
    if (l.length) { const e = l.length === 1 ? { ...P(E.x[l[0]], E.y[l[0]], 2.6) } : this.#coin(l); for (let k = 0; k < 12 && poses.some((q) => Math.abs(q.x - e.x) < 200 && Math.abs(q.y - 20 - (e.y - 34)) < 34); k++) e.y -= 10;      // deux étiquettes ne se recouvrent pas
      const m = l.length === 1 && E.missionDe.get(l[0]); this.#etiquette('choix', l.length === 1 ? etiquetteSeul(l[0], m && m.etapes[m.courant].type) : etiquetteGroupe(l.length), e.x + (l.length === 1 ? 26 : 38), e.y - 34, 'choisie'); if (actif) this.#etiquette('n' + actif, String(actif), e.x + (l.length === 1 ? -12 : 0), e.y - 34, 'numero choisi'); }
    for (const [k, g] of this.groupes) if (k !== actif) { const e = this.#coin([...g]); this.#etiquette('n' + k, String(k), e.x, e.y - 34, 'numero'); }
    POSITIONS.forEach((p, k) => { const t = E.positions[k], e = P(p.x, p.y, 9.5); if (t && e.devant && c.v.d > 48) this.#etiquette('p' + k, p.nom, e.x, e.y, 'lieu ' + (t[0] === CAMP ? 'choisie' : t[0] >= 0 ? 'adverse' : '')); });
    POSTES.forEach((p, k) => { const v = E.prise[k === CAMP ? 0 : 1], e = P(p.x, p.y, 9); if (e.devant && (v > 0.01 || c.v.d > 48)) this.#etiquette('c' + k, (k === CAMP ? 'Ton poste' : 'Poste ennemi') + (v > 0.01 ? ` : pris à ${Math.round(v * 100)} %` : ''), e.x, e.y, 'lieu ' + (k === CAMP ? 'choisie' : 'adverse')); });
    for (const [id, e] of this.etiquettes) if (!this.utiles.has(id)) { e.remove(); this.etiquettes.delete(id); }
  }

  #coin(l) { let x = Infinity, y = Infinity, X = -Infinity, sx = 0, sy = 0; for (const i of l) { const p = this.scene.camera.versEcran(this.etat.x[i], this.etat.y[i], 2.4); x = Math.min(x, p.x); X = Math.max(X, p.x); y = Math.min(y, p.y); sx += p.x; sy += p.y; } return X - x > 620 ? { x: sx / l.length - 40, y: sy / l.length - 30 } : { x, y }; }

  #etiquette(id, texte, x, y, genre) {
    this.utiles.add(id); let e = this.etiquettes.get(id); if (!e) { e = document.createElement('div'); this.etiquettes.set(id, e); $('etiquettes').append(e); }
    const c = genre.startsWith('numero') ? genre : 'etiquette ' + genre; if (e.className !== c) e.className = c; if (e.textContent !== texte) e.textContent = texte;
    const libre = genre.startsWith('lieu') ? '-50%' : '0'; const v = !(x > -60 && x < cadre.l + 60 && y > -40 && y < cadre.h + 40); e.style.display = v ? 'none' : ''; e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateX(${libre})`;
  }

  /** Une tranchée prévue : deux bords et un axe en pointillés, à la craie. */
  #fosse(pts, large, double, P, prof) {
    const g = [], d = [], m = [], fin = pts.length - 1; let vide = true;
    pts.forEach((p, i) => { if (prof && prof[i] > 240) { vide = true; return; } const a = pts[Math.max(0, i - 1)], b = pts[Math.min(fin, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * large / 2, ny = (b[0] - a[0]) / l * large / 2, q = [P(p[0] + nx, p[1] + ny), P(p[0] - nx, p[1] - ny), P(p[0], p[1])]; if (q.some((o) => !o.devant)) { vide = true; return; } const t = vide ? 'M' : 'L'; vide = false; [g, d, m].forEach((s, k) => s.push(`${t}${q[k].x.toFixed(1)} ${q[k].y.toFixed(1)}`)); });
    if (!g.length) return; double(g.join(''), 4.5); double(d.join(''), 4.5); double(m.join(''), 3.5, ' stroke-dasharray="14 16"');
  }

  /** La tranchée prévue sur laquelle on a cliqué : où elle en est, et de quoi l'abandonner. */
  #montrerChantier() {
    const t = this.chantier === null ? null : this.terrain.tranchees.get(this.chantier); if (!t || !t.prevue) this.chantier = null; $('chantier').hidden = this.chantier === null; if (this.chantier === null) return;
    const fait = Math.round(t.prof.reduce((a, v) => a + v, 0) / t.prof.length / 255 * 100), n = this.etat.amis().filter((i) => { const m = this.etat.missionDe.get(i), e = m && m.etapes[m.courant]; return e && e.type === 'creuser' && e.tranchee === t.id; }).length, k = this.#renforts(t.id).length;
    $('avancement').textContent = `Tranchée de ${Math.round(Trace.longueur(t.ech))} m, ${fait ? `creusée à ${fait} %` : 'pas commencée'}, ${n} soldat${n > 1 ? 's' : ''}`; $('rejoindre').hidden = !k; $('rejoindre').textContent = k > 1 ? `Envoyer ${k} soldats` : 'Envoyer 1 soldat';
  }

  /** Les points d'attache à l'écran : plus on s'éloigne, plus ils s'espacent. */
  #placerAttaches(P) {
    const c = this.scene.camera, a = P(c.v.x, c.v.y), b = P(Math.min(LARGEUR, c.v.x + 1), c.v.y), k = Math.hypot(a.x - b.x, a.y - b.y) || 1, pas = [2, 4, 8].find((v) => v * k >= 46) || 16, t = this.trace, enCours = t.geste && t.geste.bouge ? t.geste.o : null, cle = `${pas}:${this.etat.tick >> 2}:${t.version}`;
    if (cle !== this.cleAttaches) { this.cleAttaches = cle; const dessinees = t.liste.filter((o) => o !== enCours && !o.ouverte && o.points.length > 1).map((o) => ({ camp: CAMP, prevue: true, ech: echantillonner(o.points), prof: [] })); this.posables = Trace.attaches([...this.terrain.tranchees.values(), ...dessinees], pas, CAMP).filter((q) => q.camp === CAMP || this.scene.sol.voit(q.x, q.y)); }
    this.attaches = []; for (const q of this.posables) { const p = P(q.x, q.y); if (p.devant && p.x > -20 && p.y > -20 && p.x < cadre.l + 20 && p.y < cadre.h + 20) this.attaches.push({ ...q, px: p.x, py: p.y }); }
  }

  #montrerTrace(double, P, traits) {
    const t = this.trace, n = this.choisis.size, g = t.geste; if (!n) return this.annulerTrace(); this.#placerAttaches(P); const l = this.#dessinees(), total = l.reduce((a, q) => a + Trace.longueur(q), 0) || 1;
    const d = this.attaches.map((a) => `M${a.px.toFixed(1)} ${a.py.toFixed(1)}h.01`).join(''); if (d) traits.push(`<path class="attache-bord" d="${d}"/><path class="attache" d="${d}"/>`);
    const k = borner(60 / this.scene.camera.v.d, 0.45, 1.6), rx = 38 * k, ry = 26 * k, vifs = this.souris.dedans && (!g || g.bouge) ? [this.#attache(this.souris, g && g.o ? g.o.brut[0] : null)] : [];
    for (const o of t.liste) {
      const part = n * Trace.longueur(o.points) / total; if (o.points.length > 1) this.#fosse(o.points, n === 1 ? 1.5 : part >= 40 ? 2.2 : 1.8, double, P);
      const q = P(...o.points[o.points.length - 1]), z = o === t.liste[t.liste.length - 1] ? 1 : 0.6; double(`M${(q.x + rx * z).toFixed(1)} ${q.y.toFixed(1)} a${rx * z} ${ry * z} 0 1 1 -1 -6`, 4.5 * (0.5 + z / 2)); vifs.push(this.attaches.find((a) => Math.hypot(a.x - o.brut[0][0], a.y - o.brut[0][1]) < 0.1));
    }
    // Le point auquel on va s'accrocher, et ceux dont on est parti, s'allument.
    for (const a of vifs) if (a) traits.push(`<path class="attache-vive" d="M${a.px.toFixed(1)} ${a.py.toFixed(1)}h.01"/>`), double(`M${(a.px + 19).toFixed(1)} ${a.py.toFixed(1)} a19 19 0 1 1 -1 -5`, 4);
    $('mesure').textContent = l.length ? Trace.resumer(l, n) : 'Dessine une ou plusieurs tranchées, ou clique point par point'; $('oui-creuser').hidden = !l.length; $('effacer-trace').hidden = !t.liste.length;
  }
}
