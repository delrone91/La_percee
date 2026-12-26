// Être dans les yeux d'un soldat : on y entre, on en sort, on passe au voisin. La souris tourne la tête et les ordres
// partent du centre de l'écran. Le soldat, lui, continue d'obéir et de se battre : on ne fait que regarder par ses yeux.
// La caméra elle-même est dans affichage/regard.js.

import { borner } from '../commun/alea.js';
import { cadre, pointeur } from './cadre.js';
import { nomDe } from './noms.js';
import { reglages } from './reglages.js';

const $ = (id) => document.getElementById(id);
const TOURNER = 0.0021, // radians par point de souris, à la vitesse de caméra moyenne
  BOND = 220, // au-delà, c'est un hoquet du navigateur, pas un geste
  ROUE = 150, // jusqu'où la souris s'éloigne du centre quand la roue est ouverte
  ENCORE = 1400, // après Échap, le navigateur refuse un moment de reprendre la souris
  ADIEU = 3.2; // secondes passées au sol avant de remonter

export class Yeux {
  constructor(jeu) {
    this.jeu = jeu;
    this.regard = jeu.scene.regard;
    this.tenu = false; // bouton gauche enfoncé : la souris libre tourne aussi la tête
    this.mort = 0; // depuis quand il est tombé, en secondes
    this.#montrer();
  }

  get actif() {
    return this.regard.actif;
  }

  basculer() {
    if (this.actif) this.sortir();
    else this.entrer();
  }

  /** Dans les yeux d'un des soldats choisis, le plus au centre ; à défaut, de celui qui est sous la souris. */
  entrer() {
    const { jeu } = this;
    if (jeu.trace) return jeu.avertir('Termine d’abord ta tranchée');
    if (!jeu.choisis.size) {
      const i = jeu.sous(jeu.souris.x, jeu.souris.y);
      if (i < 0) return jeu.avertir('Choisis d’abord un soldat');
      jeu.choisir([i]);
    }
    jeu.roue.fermer();
    jeu.touches.clear();
    jeu.chantier = jeu.cadre = jeu.pivot = null;
    document.activeElement?.blur(); // sinon Espace rappuierait sur le bouton
    this.#voir(this.#duMilieu());
    this.#prendre();
  }

  sortir() {
    if (!this.actif) return;
    this.regard.sortir();
    this.tenu = pointeur.pris = false;
    this.jeu.roue.fermer();
    this.jeu.touches.clear();
    if (document.pointerLockElement) document.exitPointerLock();
    this.#montrer();
  }

  /** Passe au soldat d'à côté, à gauche (-1) ou à droite (1) : parmi les choisis s'ils sont plusieurs, sinon dans toute la troupe. */
  voisin(sens) {
    const { choisis, etat } = this.jeu,
      ici = this.regard.i,
      groupe = choisis.size > 1,
      rang = (i) => (etat.x[i] - etat.x[ici] || i - ici) * sens,
      l = (groupe ? [...choisis] : etat.amis()).filter((i) => i !== ici).sort((a, b) => rang(a) - rang(b)),
      i = l.find((k) => rang(k) > 0) ?? l[0];
    if (i === undefined) return;
    if (!groupe) this.jeu.choisir([i]);
    this.#voir(i);
  }

  #voir(i) {
    this.regard.entrer(i);
    this.mort = 0;
    this.#montrer();
  }

  #duMilieu() {
    const { etat, choisis } = this.jeu,
      [x, y] = this.jeu.centre([...choisis]),
      loin = (i) => Math.hypot(etat.x[i] - x, etat.y[i] - y);
    return [...choisis].reduce((a, i) => (loin(i) < loin(a) ? i : a));
  }

  // --- la souris ----------------------------------------------------------------------------

  /** Demande la souris au navigateur : elle disparaît et ne bute plus sur les bords. S'il refuse, on tourne en tenant le clic gauche. */
  #prendre(encore = true) {
    const r = $('terrain').requestPointerLock?.();
    r?.catch?.(() => {
      if (encore) setTimeout(() => this.actif && !pointeur.pris && this.#prendre(false), ENCORE);
    });
  }

  /** Le navigateur a donné ou repris la souris. Repris par Échap, on sort ; repris parce qu'on a changé de fenêtre, on reste. */
  prise() {
    const avant = pointeur.pris;
    pointeur.pris = document.pointerLockElement === $('terrain') && this.actif;
    if (document.pointerLockElement && !this.actif) document.exitPointerLock();
    if (avant && !pointeur.pris && document.hasFocus()) this.sortir();
    this.#montrer();
  }

  appuyer() {
    if (!pointeur.pris) this.#prendre(false);
    this.tenu = true;
  }
  lacher() {
    this.tenu = false;
  }

  bouger(e) {
    const dx = borner(e.movementX, -BOND, BOND),
      dy = borner(e.movementY, -BOND, BOND);
    if (pointeur.pris && this.jeu.roue.ouverte) {
      pointeur.x = borner(pointeur.x + dx / cadre.k, cadre.l / 2 - ROUE, cadre.l / 2 + ROUE);
      pointeur.y = borner(pointeur.y + dy / cadre.k, cadre.h / 2 - ROUE, cadre.h / 2 + ROUE);
    } else if (pointeur.pris || this.tenu) {
      const v = TOURNER * (0.5 + reglages.camera * 0.1);
      this.regard.tourner(dx * v, dy * v);
    }
  }

  // --- à chaque image ------------------------------------------------------------------------

  avancer(dt) {
    const { jeu, regard } = this,
      n = jeu.choisis.size;
    $('regarder').hidden = this.actif || !n || !!jeu.trace;
    $('regarder').textContent = `Voir par ${n > 1 ? 'leurs' : 'ses'} yeux · V`;
    if (!this.actif) return;
    regard.fige = jeu.roue.ouverte;
    if (pointeur.pris && !jeu.roue.ouverte) {
      // Les ordres et les touches visent ce qu'on regarde.
      pointeur.x = cadre.l / 2;
      pointeur.y = cadre.h / 2;
      jeu.roue.souris = { x: pointeur.x, y: pointeur.y };
    }
    if (jeu.etat.mort[regard.i]) {
      this.mort += dt;
      $('paupieres').style.opacity = borner((this.mort - 0.5) / 1.8, 0, 0.9);
      if (this.mort < ADIEU) return;
      const nom = nomDe(regard.i);
      this.sortir();
      jeu.avertir(`${nom} est tombé`);
    } else if (n && !jeu.choisis.has(regard.i)) this.#voir(this.#duMilieu()); // on a rappelé un autre groupe
  }

  #montrer() {
    const { classList } = $('cadre');
    classList.toggle('dans-les-yeux', this.actif);
    classList.toggle('vise', this.actif && pointeur.pris);
    $('yeux').hidden = !this.actif;
    $('paupieres').style.opacity = 0;
    if (this.actif) $('yeux-nom').textContent = nomDe(this.regard.i);
  }

  fermer() {
    if (this.actif) this.sortir();
  }
}
