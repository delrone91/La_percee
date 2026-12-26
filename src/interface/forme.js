// Changer la forme d'une troupe en marche : une barre pour choisir la forme, et deux poignées sur ses côtés, à
// tirer pour l'élargir, la resserrer ou la tourner. L'aperçu utilise le même calcul que la bataille.

import { cadrer, disposer } from '../commun/formation.js';

const $ = (id) => document.getElementById(id);
const NOMS = { ligne: 'Ligne', rectangle: 'Rectangle', carre: 'Carré', colonne: 'Colonne', rond: 'Rond' };
/** Le dessin de chaque bouton : combien de points par rang. */
const DESSINS = { ligne: [7], rectangle: [6, 6, 6], carre: [4, 4, 4, 4], colonne: [2, 2, 2, 2, 2], rond: [2, 4, 4, 2] };
const MARGE = 2.5, // mètres entre le bord de la troupe et sa poignée
  PRISE = 24, // en points d'écran : à cette distance, on attrape la poignée
  ATTENTE = 600; // millisecondes : le temps que la bataille réponde, on garde l'aperçu

const dessin = (rangs) =>
  `<svg viewBox="-15 -11 30 22" aria-hidden="true">${rangs
    .flatMap((n, r) =>
      Array.from(
        { length: n },
        (_, k) => `<circle cx="${(k - (n - 1) / 2) * 4.2}" cy="${(r - (rangs.length - 1) / 2) * 4.2}" r="1.5"/>`,
      ),
    )
    .join('')}</svg>`;

export class Forme {
  constructor(jeu) {
    this.jeu = jeu;
    this.genre = 'rectangle'; // la dernière forme choisie sert aussi aux ordres suivants
    this.prise = null; // la poignée tenue : { mission, cote, d }, d étant la disposition voulue
    $('formes').innerHTML = Object.entries(NOMS)
      .map(
        ([k, nom]) =>
          `<button type="button" class="etiquette bouton" data-forme="${k}">${dessin(DESSINS[k])}${nom}</button>`,
      )
      .join('');
  }

  /** Ce qu'il faut ajouter à un ordre pour que la troupe arrive dans la forme choisie. */
  pourOrdre(ordre) {
    const seRange = ordre === 'aller' || ordre === 'attaquer';
    return seRange && this.genre !== 'rectangle' ? { forme: { genre: this.genre } } : {};
  }

  /** Les groupes choisis qui sont en route vers une place en terrain libre. */
  troupes() {
    const { etat, choisis } = this.jeu,
      l = new Set();
    for (const i of choisis) {
      const m = etat.missionDe.get(i);
      if (m && m.disposition) l.add(m);
    }
    return [...l];
  }

  /** Un bouton de la barre : tous les groupes choisis prennent cette forme, sans changer de direction. */
  choisir(genre) {
    this.genre = genre;
    this.#envoyer([...this.jeu.choisis], { genre });
  }

  #envoyer(soldats, forme) {
    this.jeu.monde.envoyer({ type: 'former', soldats, forme });
    this.jeu.son.craie();
  }

  // --- poignées -----------------------------------------------------------------------------

  /** La disposition à montrer pour un groupe : celle qu'on est en train de tirer, sinon la sienne. */
  disposition(m) {
    return this.prise && this.prise.mission === m ? this.prise.d : m.disposition;
  }

  /** Les poignées de chaque groupe, au sol. cote : -1 à gauche, 1 à droite de la troupe. */
  poignees() {
    return this.troupes().flatMap((m) => {
      const { x, y, angle, large } = this.disposition(m),
        r = large / 2 + MARGE;
      return [-1, 1].map((cote) => ({
        mission: m,
        cote,
        x: x - Math.sin(angle) * r * cote,
        y: y + Math.cos(angle) * r * cote,
      }));
    });
  }

  /** La poignée sous la souris, ou null. */
  sous(p) {
    let m = null,
      dm = PRISE;
    for (const q of this.poignees()) {
      const e = this.jeu.scene.camera.versEcran(q.x, q.y),
        d = Math.hypot(e.x - p.x, e.y - p.y);
      if (e.devant && d < dm) {
        dm = d;
        m = q;
      }
    }
    return m;
  }

  /** Attrape la poignée sous la souris. Faux s'il n'y en a pas. */
  saisir(p) {
    const q = this.sous(p);
    if (!q) return false;
    this.prise = { mission: q.mission, cote: q.cote, d: q.mission.disposition, tiree: false, lachee: 0 };
    return true;
  }

  tirer(p) {
    const s = this.jeu.scene.camera.versSol(p.x, p.y),
      { mission, cote } = this.prise,
      { genre, n, ecart, x, y } = mission.disposition;
    if (!s) return;
    // De la troupe vers la souris : c'est à la fois sa direction et la moitié de sa largeur.
    const vx = (s.x - x) * cote,
      vy = (s.y - y) * cote,
      l = Math.hypot(vx, vy);
    if (l < 1) return;
    const forme = { genre: genre === 'rond' ? 'rond' : 'rectangle', large: Math.max(0, l - MARGE) * 2 },
      dx = vy / l,
      dy = -vx / l,
      rangs = disposer(n, ecart, forme),
      c = cadrer(rangs, x, y, dx, dy);
    this.prise.tiree = true;
    this.prise.forme = { ...forme, angle: Math.atan2(dy, dx) };
    this.prise.d = { ...mission.disposition, ...c, angle: this.prise.forme.angle };
    this.prise.places = rangs.flat().map(([u, v], k) => [k, c.x + dx * u - dy * v, c.y + dy * u + dx * v]);
  }

  lacher() {
    const { tiree, forme, mission } = this.prise;
    if (!tiree) return this.abandonner();
    this.prise.lachee = performance.now();
    this.#envoyer([...mission.membres], forme);
  }

  abandonner() {
    this.prise = null;
  }

  /** On tient encore la poignée, bouton enfoncé. */
  get tenue() {
    return !!this.prise && !this.prise.lachee;
  }

  /** Les places de l'aperçu, ou null quand il n'y en a pas. */
  apercu() {
    const p = this.prise;
    if (!p) return null;
    const { missions } = this.jeu.etat,
      repondu = p.lachee && (missions.get(p.mission.id) !== p.mission || performance.now() - p.lachee > ATTENTE);
    if (repondu || !missions.has(p.mission.id)) this.abandonner();
    // La mission a pu être renvoyée entre-temps, par exemple parce qu'un homme est tombé : on suit la nouvelle.
    else if (this.tenue) p.mission = missions.get(p.mission.id);
    return this.prise && this.prise.places ? this.prise.places : null;
  }

  /** La barre du bas : visible quand une troupe choisie est en route. */
  afficher(libre) {
    const l = libre ? this.troupes() : [];
    $('formes').hidden = !l.length;
    if (!l.length) return;
    const genre = this.disposition(l[0]).genre;
    for (const b of $('formes').children) {
      const choisie = b.dataset.forme === genre;
      if (b.classList.contains('principal') === choisie) continue;
      b.classList.toggle('principal', choisie);
      b.setAttribute('aria-pressed', choisie);
    }
  }
}
