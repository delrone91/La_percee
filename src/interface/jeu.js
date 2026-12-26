// La bataille côté joueur : il affiche ce que le serveur envoie et lui transmet les ordres.

import { LARGEUR, HAUTEUR, procheSurLigne } from '../commun/terrain.js';
import { ORDRES } from '../commun/regles.js';
import { borner } from '../commun/alea.js';
import { reglages } from './reglages.js';
import { cadre } from './cadre.js';
import { brancher } from './commandes.js';
import { Dessin } from './dessin.js';
import { Dessus } from './dessus.js';
import { Forme } from './forme.js';
import { Monde } from './monde.js';
import { Roue } from './roue.js';
import { Tableau } from './tableau.js';
import { Yeux } from './yeux.js';

const $ = (id) => document.getElementById(id),
  CAMP = 0;
/** L'ordre donné par chaque outil de la roue. */
const ORDRE_DE = {
  Aller: 'aller',
  Attaquer: 'attaquer',
  'Se cacher': 'cacher',
  Creuser: 'creuser',
  Piéger: 'pieger',
  Couper: 'couper',
  Rejoindre: 'creuser',
};
const ENNEMI = { jaune: [0xe9b21a, 0x7a5200, '#6b4a00'], rouge: [0xd8261a, 0x7a0f08, '#6d0f07'] };

export class Jeu {
  /** surFin(resultat) : la bataille est finie et le joueur veut voir le bilan. surSurvol(objet) : pour les bruits de l'interface. */
  constructor(moteur, son, partie, { surFin, surSurvol }) {
    this.moteur = moteur;
    this.son = son;
    this.partie = partie;
    this.surFin = surFin;
    this.fil = new AbortController();
    this.couleur = ENNEMI[reglages.camps === 'Bleu et jaune' ? 'jaune' : 'rouge'];
    this.monde = new Monde(moteur, {
      partie,
      camp: CAMP,
      ennemi: this.couleur[0],
      ennemiSombre: this.couleur[1],
      surMessage: (m) => this.#message(m),
      surBruit: (g, x, y, e) => this.#bruit(g, x, y, e),
    });
    this.etat = this.monde.etat;
    this.scene = this.monde.scene;
    this.terrain = this.monde.terrain;
    this.tableau = new Tableau(moteur);
    this.roue = new Roue($('roue'), $('jeu'), {
      surSurvol,
      duClic: (x, y) =>
        reglages.clicEnnemi === 'Attaquer' && this.sous(x, y, this.etat.ennemis()) >= 0 ? 'Attaquer' : 'Aller',
      signal: this.fil.signal,
    });
    this.choisis = new Set();
    this.groupes = new Map();
    this.trace = null; // le dessin de tranchées en cours, ou null
    this.cadre = null; // le cadre de sélection
    this.touches = new Set();
    this.souris = { x: 720, y: 405, dedans: false };
    this.alerte = null;
    this.chantier = null; // le chantier sur lequel on a cliqué : toutes les tranchées d'un même ordre
    this.fini = null; // le résultat, une fois la bataille finie
    this.forme = new Forme(this); // la forme des troupes en marche
    this.dessus = new Dessus(this, CAMP);
    this.yeux = new Yeux(this); // la vue par les yeux d'un soldat
    this.taille();
    brancher(this);
    $('interface').hidden = false;
    $('finie').hidden = true;
    this.annulerTrace();
    $('chantier').hidden = true;
    $('alerte').hidden = true;
    this.#puces();
    this.pret = this.monde.pret;
  }

  /** Range tout : plus d'écouteurs, plus de calcul, mémoire rendue. */
  arreter() {
    this.yeux.fermer();
    this.fil.abort();
    clearTimeout(this.minuteur);
    this.roue.fermer();
    this.monde.arreter();
    this.tableau.liberer();
    $('interface').hidden = true;
    this.dessus.effacer();
    $('groupes').innerHTML = '';
  }

  // --- serveur -----------------------------------------------------------------------------------

  envoyer(ordre, x, y, plus = {}) {
    const soldats = [...this.choisis];
    if (soldats.length) this.monde.envoyer({ type: 'ordre', ordre, soldats, x, y, ...plus });
    return soldats.length;
  }

  #message(m) {
    if (m.type === 'refus') return this.avertir(m.erreur);
    if (m.type !== 'etat') return;
    for (const i of [...this.choisis]) if (this.etat.mort[i]) this.choisis.delete(i);
    for (const [k, g] of this.groupes) {
      for (const i of g) if (this.etat.mort[i]) g.delete(i);
      if (!g.size) {
        this.groupes.delete(k);
        this.#puces();
      }
    }
    for (const e of m.evenements)
      if (e.e === 'alerte') {
        this.alerte = { x: e.x, y: e.y, texte: e.texte };
        this.avertir(e.texte, true);
      }
    this.tableau.afficher({
      temps: m.temps,
      debout: m.debout,
      reperes: m.reperes,
      ennemi: this.couleur[2],
      etroit: cadre.etroit,
    });
    // La même chose en texte, pour les lecteurs d'écran.
    if (m.tick % 50 === 0 || !this.dit) {
      this.dit = true;
      $('resume').textContent =
        `${Math.floor(m.temps / 60)} minutes. ${m.debout} soldats debout, ${m.reperes} ennemis repérés.`;
    }
    if (m.fin && !this.fini) this.#finir(m.fin);
  }

  /** La bataille est finie : le résultat est connu, mais le joueur garde ses hommes et va voir le bilan quand il veut. */
  #finir(fin) {
    this.fini = fin;
    const r = fin.victoire ? 'Victoire' : 'Défaite';
    this.avertir(r);
    $('resultat').textContent = r;
    $('finie').hidden = false;
  }

  /** Où l'on entend un bruit : distance à l'oreille du joueur, et côté. */
  #lieu(x, y) {
    const v = this.scene.camera.foyer,
      dx = x - v.x,
      dy = y - v.y,
      d = Math.hypot(dx, dy, v.d * 0.62);
    // Dans les yeux d'un soldat, on entend aussi ce qui se passe derrière lui.
    if (this.yeux.actif) return [d, (0.9 * (dx * Math.cos(v.tour) - dy * Math.sin(v.tour))) / d];
    const e = this.scene.camera.versEcran(borner(x, 0, LARGEUR), borner(y, 0, HAUTEUR));
    return [d, borner((e.x / cadre.l - 0.5) * 1.8, -0.9, 0.9)];
  }
  #bruit(g, x, y, e) {
    const [d, p] = this.#lieu(x, y);
    if (g === 'tir') this.son.tir(e.x0 === undefined ? d + 60 : d, p);
    else this.son[g](d, p);
  }

  avertir(texte, lieu = false) {
    const a = $('alerte');
    a.textContent = texte + (lieu ? ' · Espace' : '');
    a.hidden = false;
    clearTimeout(this.minuteur);
    this.minuteur = setTimeout(() => {
      a.hidden = true;
    }, 5000);
  }

  // --- sélection ------------------------------------------------------------------------------------

  choisir(l, ajouter = false) {
    this.chantier = null;
    if (!ajouter) this.choisis.clear();
    for (const i of l) this.choisis.add(i);
    if (this.trace) this.annulerTrace();
    this.#puces();
  }
  /** Le soldat sous la souris, ou -1. */
  sous(x, y, liste = this.etat.amis()) {
    let m = -1,
      dm = 26;
    const z = this.scene.camera.foyer.d < 40 ? 1.8 : 1;
    for (const i of liste) {
      if (i === this.scene.regard.i) continue; // on a ses yeux : on ne le montre pas du doigt
      const p = this.scene.camera.versEcran(this.etat.x[i], this.etat.y[i], 1.1);
      if (!p.devant) continue;
      const d = Math.hypot(p.x - x, (p.y - y) * 0.8) / z;
      if (d < dm) {
        dm = d;
        m = i;
      }
    }
    return m;
  }
  dansCadre(c) {
    const x0 = Math.min(c.x0, c.x1),
      x1 = Math.max(c.x0, c.x1),
      y0 = Math.min(c.y0, c.y1),
      y1 = Math.max(c.y0, c.y1);
    return this.etat.amis().filter((i) => {
      const p = this.scene.camera.versEcran(this.etat.x[i], this.etat.y[i], 0.8);
      return p.devant && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
    });
  }
  /** Le milieu d'un groupe. */
  centre(l) {
    let x = 0,
      y = 0;
    for (const i of l) {
      x += this.etat.x[i];
      y += this.etat.y[i];
    }
    return [x / l.length, y / l.length];
  }

  /** Un clic : sur un soldat, on le choisit ; sur une tranchée prévue, on l'ouvre ; ailleurs, on ne choisit plus personne. */
  cliquer(x, y, maj) {
    const i = this.sous(x, y),
      fosse = i < 0 && !maj ? this.fosseSous(x, y) : null;
    if (fosse) {
      this.chantier = fosse.chantier;
      return this.son.craie();
    }
    if (!maj) this.choisir(i >= 0 ? [i] : []);
    else if (i >= 0) {
      this.choisis.has(i) ? this.choisis.delete(i) : this.choisis.add(i);
      this.#puces();
    }
    if (i < 0) return;
    this.son.dire('choisir');
    // Un piocheur mène à son chantier.
    const m = !maj && this.etat.missionDe.get(i),
      e = m && m.etapes[m.courant];
    if (e && e.type === 'creuser') this.chantier = this.terrain.tranchees.get(e.tranchee)?.chantier ?? null;
  }
  /** Échap : on renonce à la dernière chose commencée. */
  renoncer() {
    if (this.yeux.actif) this.yeux.sortir();
    else if (this.forme.tenue) this.forme.abandonner();
    else if (this.trace) this.annulerTrace();
    else if (this.chantier !== null) this.chantier = null;
    else if (this.cadre) this.cadre = null;
    else this.choisir([]);
  }

  enregistrerGroupe(k) {
    if (!this.choisis.size) return;
    for (const g of this.groupes.values()) for (const i of this.choisis) g.delete(i);
    this.groupes.set(k, new Set(this.choisis));
    for (const [n, g] of this.groupes) if (!g.size) this.groupes.delete(n);
    this.#puces();
  }
  rappelerGroupe(k) {
    const g = this.groupes.get(k);
    if (!g) return;
    const deja = this.groupeActif() === k;
    this.choisir(g);
    if (deja) this.scene.camera.allerA(...this.centre([...g]));
  }
  /** Le numéro du groupe choisi en ce moment, ou null. */
  groupeActif() {
    for (const [k, g] of this.groupes)
      if (g.size && g.size === this.choisis.size && [...g].every((i) => this.choisis.has(i))) return k;
    return null;
  }
  #puces() {
    const a = this.groupeActif();
    $('groupes').innerHTML = [...this.groupes.keys()]
      .sort()
      .map(
        (k) =>
          `<button type="button" class="numero${k === a ? ' choisi' : ''}" data-groupe="${k}" aria-label="Groupe ${k}">${k}</button>`,
      )
      .join('');
  }

  // --- ordres -------------------------------------------------------------------------------------------

  /** Un outil de la roue, ou sa touche, a été choisi à cet endroit de l'écran. */
  ordonner({ outil, x, y, maj }) {
    const ordre = ORDRE_DE[outil];
    let p = this.scene.camera.versSol(x, y);
    if (ordre === 'attaquer') {
      const k = this.sous(x, y, this.etat.ennemis());
      if (k >= 0) p = { x: this.etat.x[k], y: this.etat.y[k] };
    } // droit sur l'homme visé, pas sur le sol derrière lui
    if (!p && this.yeux.actif) return this.avertir('Vise le sol');
    if (!p || !ORDRES.includes(ordre)) return;
    if (!this.choisis.size) return this.avertir('Choisis d’abord tes soldats');
    if (outil === 'Rejoindre') {
      const t = this.fosseSous(x, y);
      return t ? this.rejoindre(t.chantier, maj) : this.avertir('Cette tranchée est déjà finie');
    }
    if (ordre === 'creuser') this.yeux.sortir(); // une tranchée se dessine vue d'en haut
    if (ordre === 'creuser') return this.trace ? this.validerTrace() : this.tracer(maj);
    if (this.trace) this.annulerTrace();
    if (ordre === 'couper' && !this.aCouper(p.x, p.y)) return this.avertir('Pas de barbelés ici');
    this.envoyer(ordre, p.x, p.y, { suite: maj, ...this.forme.pourOrdre(ordre) });
    this.son.dire(ordre);
    if (ordre === 'attaquer' && this.choisis.size >= 15) this.son.assaut(this.choisis.size);
    else this.son.craie();
  }
  /** Y a-t-il des barbelés ou une mine à enlever ici ? */
  aCouper(x, y) {
    return (
      this.terrain.barbeles.some((b) => !b.coupe && Math.hypot(b.x - x, b.y - y) < 6.5) ||
      this.etat.mines.some((m) => !m.amie && Math.hypot(m.x - x, m.y - y) < 8)
    );
  }

  // --- tranchées ------------------------------------------------------------------------------

  /** Commence à dessiner. suite : creuser après les ordres en cours. */
  tracer(suite = false) {
    this.chantier = null;
    this.trace = new Dessin(this, CAMP, suite);
    $('creuser').hidden = false;
    this.son.craie();
  }
  /** Les points d'attache visibles pendant le dessin. */
  get attaches() {
    return this.trace ? this.trace.attaches : [];
  }
  effacerTrace() {
    this.trace?.effacer();
  }
  annulerTrace() {
    this.trace = null;
    $('creuser').hidden = true;
  }
  validerTrace() {
    const t = this.trace;
    if (!t) return;
    const l = t.pretes();
    if (!l.length) return this.avertir(t.liste.length ? 'Trace une ligne plus longue' : 'Dessine d’abord ta tranchée');
    const f = l[l.length - 1],
      [x, y] = f[f.length - 1];
    this.envoyer('creuser', x, y, { traces: l, suite: t.suite });
    this.son.dire('creuser');
    this.annulerTrace();
  }

  /** La tranchée prévue sous la souris, ou null. */
  fosseSous(x, y) {
    const l = [...this.terrain.tranchees.values()].filter((t) => t.prevue && t.camp === CAMP && t.ech.length > 1);
    if (!l.length) return null;
    const s = this.scene.camera.versSol(x, y);
    if (!s) return null;
    let m = null,
      dm = 0.8 + this.scene.camera.foyer.d * 0.012;
    for (const t of l) {
      const d = procheSurLigne(t.ech, s.x, s.y).d - t.large / 2;
      if (d < dm) {
        dm = d;
        m = t;
      }
    }
    return m;
  }
  /** Envoie les soldats choisis aider sur un chantier. */
  rejoindre(chantier, suite = false) {
    const [t] = this.tranchees(chantier).filter((q) => q.prevue);
    if (!t || !this.choisis.size) return;
    const [x, y] = t.ech[t.ech.length - 1];
    if (this.trace) this.annulerTrace();
    this.envoyer('creuser', x, y, { rejoindre: t.id, suite });
    this.son.dire('creuser');
    this.chantier = null;
  }
  /** Les tranchées du joueur données par un même ordre, finies ou non. */
  tranchees(chantier) {
    return [...this.terrain.tranchees.values()].filter((t) => t.camp === CAMP && t.chantier === chantier);
  }
  /** Ce soldat travaille-t-il à ce chantier en ce moment ? */
  creuse(i, chantier) {
    const m = this.etat.missionDe.get(i),
      e = m && m.etapes[m.courant];
    return !!e && e.type === 'creuser' && this.terrain.tranchees.get(e.tranchee)?.chantier === chantier;
  }
  /** Les tranchées du chantier choisi, tant qu'il en reste à creuser ; sinon null. */
  chantierChoisi() {
    const l = this.chantier === null ? [] : this.tranchees(this.chantier);
    if (l.some((t) => t.prevue)) return l;
    this.chantier = null;
    return null;
  }
  annulerChantier() {
    const l = this.chantierChoisi();
    if (l) this.monde.envoyer({ type: 'annuler', tranchee: l[0].id });
    this.chantier = null;
  }

  // --- caméra et pointeur ---------------------------------------------------------------------

  /** La souris devient un viseur pour dessiner une tranchée ou attaquer l'ennemi survolé, une main sur une tranchée prévue. */
  #viseur() {
    const s = this.souris,
      libre = s.dedans && s.sur === $('terrain') && !this.cadre && !this.pivot && !this.roue.ouverte;
    const v = this.forme.tenue
      ? 'grabbing'
      : this.trace
        ? 'crosshair'
        : !libre
          ? ''
          : this.forme.sous(s)
            ? 'grab'
            : reglages.clicEnnemi === 'Attaquer' && this.choisis.size && this.sous(s.x, s.y, this.etat.ennemis()) >= 0
              ? 'crosshair'
              : this.sous(s.x, s.y) < 0 && this.fosseSous(s.x, s.y)
                ? 'pointer'
                : '';
    if (v !== this.vise) {
      this.vise = v;
      $('terrain').style.cursor = v;
    }
  }

  #bouger(dt) {
    const t = this.touches,
      c = this.scene.camera,
      a = (...k) => k.some((q) => t.has(q));
    let x = (a('d', 'arrowright') ? 1 : 0) - (a('q', 'arrowleft') ? 1 : 0),
      y = (a('s', 'arrowdown') ? 1 : 0) - (a('z', 'arrowup') ? 1 : 0);
    const s = this.souris;
    if (
      reglages.bords === 'Oui' &&
      s.dedans &&
      !x &&
      !y &&
      !this.pivot &&
      !this.cadre &&
      !this.roue.ouverte &&
      s.sur === $('terrain')
    ) {
      if (s.x < 10) x = -1;
      else if (s.x > cadre.l - 10) x = 1;
      if (s.y < 10) y = -1;
      else if (s.y > cadre.h - 10) y = 1;
    }
    // Maj donne un coup d'accélérateur, qui monte et redescend en douceur.
    this.boost = (this.boost || 1) + ((t.has('shift') ? 2.8 : 1) - (this.boost || 1)) * (1 - Math.exp(-dt * 12));
    if (!x && !y) return;
    const v = (this.boost * (0.25 + reglages.camera * 0.17) * c.d * 0.62 * dt) / Math.hypot(x, y);
    c.glisser(x * v, y * v);
  }

  // --- image --------------------------------------------------------------------------------------------------

  taille() {
    this.scene.taille(cadre.l, cadre.h);
    $('craie').setAttribute('viewBox', `0 0 ${cadre.l} ${cadre.h}`);
  }

  image(dt) {
    this.yeux.avancer(dt);
    if (!this.yeux.actif) this.#bouger(dt);
    const E = this.etat,
      S = this.scene;
    for (let i = 0; i < E.n; i++) {
      S.soldats.choisi[i] = this.choisis.has(i) ? 1 : 0;
      S.soldats.surligne[i] = 0;
    }
    if (this.cadre && Math.abs(this.cadre.x1 - this.cadre.x0) > 6)
      for (const i of this.dansCadre(this.cadre)) S.soldats.surligne[i] = 1;
    if (!this.yeux.actif) this.#viseur();
    const apercu = this.forme.apercu();
    S.reperes.afficher(apercu || E.places(this.yeux.actif ? [this.scene.regard.i] : this.choisis), dt, !!apercu);
    this.monde.animer(dt);
    S.dessiner();
    this.tableau.animer(dt, cadre.l, cadre.h, this.roue.outils);
    this.tableau.dessiner();
    this.dessus.dessiner();
  }
}
