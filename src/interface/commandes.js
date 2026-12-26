// La souris et le clavier pendant une bataille. Ici, on traduit seulement des gestes en appels à Jeu.

import { borner } from '../commun/alea.js';
import { pointeur, versCadre } from './cadre.js';

const $ = (id) => document.getElementById(id);
/** Dans les yeux d'un soldat, les touches de côté passent à son voisin. */
const VOISIN = { q: -1, arrowleft: -1, d: 1, arrowright: 1 };

/** Branche toutes les commandes. Elles se débranchent d'elles-mêmes quand jeu.fil est interrompu. */
export function brancher(jeu) {
  const sur = (cible, type, f, options = {}) => cible.addEventListener(type, f, { signal: jeu.fil.signal, ...options });
  boutons(jeu, sur);
  roue(jeu, sur);
  souris(jeu, sur);
  regard(jeu, sur);
  clavier(jeu, sur);
}

function boutons(jeu, sur) {
  const clics = {
    'oui-creuser': () => jeu.validerTrace(),
    'non-creuser': () => jeu.annulerTrace(),
    'effacer-trace': () => jeu.effacerTrace(),
    'annuler-tranchee': () => jeu.annulerChantier(),
    rejoindre: () => jeu.rejoindre(jeu.chantier),
    'voir-fin': () => jeu.surFin(jeu.fini),
    regarder: () => jeu.yeux.entrer(),
    'yeux-gauche': () => jeu.yeux.voisin(-1),
    'yeux-droite': () => jeu.yeux.voisin(1),
    'yeux-sortir': () => jeu.yeux.sortir(),
    formes: (e) => {
      const b = e.target.closest('[data-forme]');
      if (b) jeu.forme.choisir(b.dataset.forme);
    },
    groupes: (e) => e.target.dataset.groupe && jeu.rappelerGroupe(Number(e.target.dataset.groupe)),
  };
  for (const [id, f] of Object.entries(clics)) sur($(id), 'click', f);
}

function roue(jeu, sur) {
  // Avant de s'ouvrir, la roue demande quels ordres montrer à cet endroit.
  sur(document, 'roue', ({ detail: d }) => {
    const p = jeu.scene.camera.versSol(d.x, d.y);
    if (!jeu.choisis.size || !p) {
      d.annuler = true;
      if (!jeu.choisis.size) jeu.avertir('Choisis d’abord tes soldats');
      else if (jeu.yeux.actif) jeu.avertir('Vise le sol');
      return;
    }
    if (jeu.aCouper(p.x, p.y)) d.outils.push('Couper');
    if (jeu.fosseSous(d.x, d.y)) d.outils[d.outils.indexOf('Creuser')] = 'Rejoindre';
    const c = jeu.scene.camera.versEcran(...jeu.centre([...jeu.choisis]), 0.5);
    if (c.devant && !jeu.yeux.actif) d.depart = [Math.round(c.x), Math.round(c.y)];
  });
  sur(document, 'ordre', (e) => jeu.ordonner(e.detail));
}

function souris(jeu, sur) {
  const toile = $('terrain'),
    camera = jeu.scene.camera;
  sur(toile, 'pointerdown', (e) => {
    if (jeu.yeux.actif) return;
    const p = versCadre(e);
    toile.setPointerCapture(e.pointerId);
    if (e.button === 1) {
      e.preventDefault();
      jeu.pivot = p;
    } else if (e.button === 0 && jeu.trace) jeu.trace.appuyer(p);
    else if (e.button === 0 && !jeu.forme.saisir(p))
      jeu.cadre = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, maj: e.shiftKey };
  });
  sur(window, 'pointermove', (e) => {
    const p = versCadre(e);
    jeu.souris = { ...p, dedans: true, sur: e.target };
    if (jeu.yeux.actif) return;
    if (jeu.pivot) {
      camera.tourner((p.x - jeu.pivot.x) * 0.0052, (p.y - jeu.pivot.y) * 0.0045);
      jeu.pivot = p;
    } else if (jeu.forme.tenue) jeu.forme.tirer(p);
    else if (jeu.trace && jeu.trace.geste) jeu.trace.glisser(p);
    else if (jeu.cadre) {
      jeu.cadre.x1 = p.x;
      jeu.cadre.y1 = p.y;
    }
  });
  sur(window, 'pointerup', (e) => {
    if (e.button === 1) jeu.pivot = null;
    if (e.button !== 0) return;
    if (jeu.forme.tenue) return jeu.forme.lacher();
    if (jeu.trace && jeu.trace.geste) return jeu.trace.relacher();
    const c = jeu.cadre;
    jeu.cadre = null;
    if (!c) return;
    if (Math.hypot(c.x1 - c.x0, c.y1 - c.y0) < 6) jeu.cliquer(c.x1, c.y1, c.maj);
    else jeu.choisir(jeu.dansCadre(c), c.maj);
  });
  sur(document, 'pointerleave', () => {
    jeu.souris.dedans = false;
  });
  const zoomer = (e) => {
    e.preventDefault();
    const p = versCadre(e),
      f = Math.exp(borner(e.deltaY, -240, 240) * 0.0013);
    if (jeu.yeux.actif) jeu.scene.regard.zoomer(f);
    else camera.zoomer(f, camera.versSol(p.x, p.y));
  };
  sur($('jeu'), 'wheel', zoomer, { passive: false });
  sur(toile, 'mousedown', (e) => {
    if (e.button === 1) e.preventDefault();
  });
}

/** Dans les yeux d'un soldat, la souris tourne la tête. */
function regard(jeu, sur) {
  const { yeux } = jeu;
  sur($('terrain'), 'pointerdown', (e) => {
    if (!yeux.actif || e.button === 2) return;
    e.preventDefault();
    if (e.button === 0) yeux.appuyer();
  });
  // Avant tout le monde : la roue doit lire la souris déjà déplacée.
  sur(window, 'pointermove', (e) => yeux.actif && yeux.bouger(e), { capture: true });
  sur(window, 'pointerup', (e) => {
    if (e.button === 0) yeux.lacher();
    // Souris prise, on ne peut pas cliquer sur un outil : relâcher sans choisir referme la roue.
    if (e.button === 2 && pointeur.pris && jeu.roue.ouverte) jeu.roue.fermer();
  });
  sur(document, 'pointerlockchange', () => yeux.prise());
}

function clavier(jeu, sur) {
  // Renvoie vrai si la touche a servi ; sinon elle déplace peut-être la caméra.
  const touche = (e) => {
    if (e.key === ' ') {
      const a = jeu.alerte,
        camera = jeu.scene.camera;
      if (a) {
        jeu.yeux.sortir();
        camera.allerA(a.x, a.y, Math.min(camera.d, 60));
      }
    } else if ((e.key === 'Backspace' || e.key === 'Delete') && jeu.trace) jeu.effacerTrace();
    else if (e.key === 'Enter' && jeu.trace) jeu.validerTrace();
    else return false;
    e.preventDefault();
    return true;
  };
  sur(window, 'keydown', (e) => {
    const chiffre = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (chiffre && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      const k = Number(chiffre[1]);
      return e.shiftKey ? jeu.enregistrerGroupe(k) : jeu.rappelerGroupe(k);
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (e.key === 'Escape') jeu.renoncer();
    else if (k === 'v') e.repeat || jeu.yeux.basculer();
    else if (touche(e)) return;
    else if (!jeu.yeux.actif) jeu.touches.add(k);
    else if (!e.repeat && VOISIN[k]) jeu.yeux.voisin(VOISIN[k]);
  });
  sur(window, 'keyup', (e) => jeu.touches.delete(e.key.toLowerCase()));
  sur(window, 'blur', () => {
    jeu.touches.clear();
    jeu.pivot = null;
    jeu.souris.dedans = false;
    if (jeu.forme.tenue) jeu.forme.abandonner();
  });
}
