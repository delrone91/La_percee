// La roue des outils : les ordres apparaissent autour de la souris, là où on fait un clic droit.
// Clic droit court : aller, ou l'outil que choisit `duClic` (attaquer sur un ennemi). Clic droit maintenu : les outils. Les touches A, C, T, P et F donnent
// l'ordre là où se trouve la souris. Les outils sont dessinés en 3D par le tableau.
//
// Événements envoyés sur document :
//   'roue'   avant l'ouverture ; detail = { x, y, outils, depart, annuler }, modifiable
//   'ordre'  à chaque ordre ; detail = { outil, x, y, maj } dans le cadre de l'interface

import { cadre, versCadre } from './cadre.js';
import { borner } from '../commun/alea.js';

const OBJET_DE = {
  Aller: 'boussole',
  Attaquer: 'baionnette',
  'Se cacher': 'casque',
  Creuser: 'pelle',
  Rejoindre: 'pelle',
  Piéger: 'barbeles',
  Couper: 'cisaille',
};
const TOUCHES = { a: 'Attaquer', c: 'Se cacher', t: 'Creuser', p: 'Piéger', f: 'Couper' },
  BASE = ['Aller', 'Attaquer', 'Se cacher', 'Creuser', 'Piéger'];
const RAYON = 124,
  MAINTIEN = 200,
  SEUIL = 42;

export class Roue {
  /** surSurvol(outil) : pour le bruit. duClic(x, y) : l'outil d'un clic droit court. signal : arrête tout quand la bataille se termine. */
  constructor(el, zone, { surSurvol = () => {}, duClic = () => 'Aller', signal }) {
    this.el = el;
    this.surSurvol = surSurvol;
    this.ouverte = false;
    this.outils = [];
    this.choix = null;
    this.souris = { x: 720, y: 405 };
    this.appui = null;
    const o = { signal };
    zone.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    zone.addEventListener(
      'pointerdown',
      (e) => {
        const p = versCadre(e);
        if (e.button === 2) {
          if (e.target.closest('a, #interface button')) return;
          e.preventDefault();
          if (this.ouverte) this.fermer();
          const moi = (this.appui = { ...p, maj: e.shiftKey, ouvert: false });
          moi.minuterie = setTimeout(() => {
            if (this.appui === moi) {
              if (this.ouvrir(moi.x, moi.y, moi.maj)) moi.ouvert = true;
              else this.appui = null;
            }
          }, MAINTIEN);
        } else if (e.button === 0 && this.ouverte && !e.target.closest('.outil')) {
          e.stopPropagation();
          this.fermer();
        } // clic à côté : on referme, sans toucher à la sélection
      },
      { capture: true, signal },
    );
    addEventListener(
      'pointermove',
      (e) => {
        this.souris = versCadre(e);
        if (this.appui && this.appui.ouvert) this.#direction(this.souris);
      },
      o,
    );
    addEventListener(
      'pointerup',
      (e) => {
        if (e.button !== 2 || !this.appui) return;
        const a = this.appui;
        clearTimeout(a.minuterie);
        this.appui = null;
        if (!a.ouvert) this.#donner(duClic(a.x, a.y), a.x, a.y, a.maj);
        else if (this.choix) this.choisir(this.choix);
      },
      o,
    );
    addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && this.ouverte) {
          e.stopImmediatePropagation();
          this.fermer();
          return;
        }
        if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
        const t = TOUCHES[e.key.toLowerCase()];
        if (!t) return;
        if (this.ouverte) this.fermer();
        this.#donner(t, this.souris.x, this.souris.y, e.shiftKey);
      },
      o,
    );
  }

  ouvrir(x, y, maj) {
    const avant = { x, y, outils: [...BASE], depart: null, annuler: false };
    document.dispatchEvent(new CustomEvent('roue', { detail: avant }));
    if (avant.annuler) return false;
    this.ouverte = true;
    this.choix = null;
    this.cible = { x, y, maj };
    this.depart = avant.depart;
    const cx = borner(x, 190, cadre.l - 190),
      cy = borner(y, 200, cadre.h - 183);
    this.el.innerHTML = '';
    this.outils = avant.outils.map((nom, i) => {
      // ils restent dans la fenêtre, même près du bord
      const a = ((-90 + (360 / avant.outils.length) * i) * Math.PI) / 180,
        b = document.createElement('button'),
        px = Math.round(cx + RAYON * Math.cos(a)),
        py = Math.round(cy + RAYON * 0.94 * Math.sin(a));
      b.type = 'button';
      b.className = 'outil';
      b.dataset.outil = nom;
      b.setAttribute('aria-pressed', 'false');
      b.style.left = px - 62 + 'px';
      b.style.top = py - 58 + 'px';
      b.innerHTML = `<span>${nom}</span>`;
      b.addEventListener('pointerenter', () => {
        if (!this.appui) this.viser(nom);
      });
      b.addEventListener('focus', () => this.viser(nom));
      b.addEventListener('click', () => this.choisir(nom));
      this.el.append(b);
      return { nom, objet: OBJET_DE[nom], x: px, y: py - 8, choisi: false };
    });
    return true;
  }
  viser(nom) {
    if (nom === this.choix) return;
    this.choix = nom;
    for (const o of this.outils) o.choisi = o.nom === nom;
    this.el.querySelectorAll('.outil').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.outil === nom)));
    if (nom) this.surSurvol(OBJET_DE[nom]);
  }
  fermer() {
    this.ouverte = false;
    this.choix = null;
    this.appui = null;
    this.outils = [];
    this.el.innerHTML = '';
  }
  choisir(nom) {
    const { x, y, maj } = this.cible;
    this.fermer();
    this.#donner(nom, x, y, maj);
  }
  #donner(outil, x, y, maj) {
    document.dispatchEvent(
      new CustomEvent('ordre', { detail: { outil, x: Math.round(x), y: Math.round(y), maj: !!maj } }),
    );
  }
  #direction(p) {
    const dx = p.x - this.appui.x,
      dy = p.y - this.appui.y;
    if (Math.hypot(dx, dy) < SEUIL) return this.viser(null);
    const n = this.outils.length,
      i = Math.round((Math.atan2(dy, dx) + Math.PI / 2) / ((Math.PI * 2) / n));
    this.viser(this.outils[(i + n) % n].nom);
  }
}
