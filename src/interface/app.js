// L'entrée du jeu. Une seule page, un seul moteur 3D : les menus et la bataille s'y succèdent.

import { Moteur } from '../affichage/moteur.js';
import { Menu } from '../menu/menu.js';
import { ECRANS } from '../menu/ecrans.js';
import { Son } from '../son/son.js';
import { Jeu } from './jeu.js';
import { ajuster, quandCadre } from './cadre.js';
import { appliquer, quandRegle, regler, reglages } from './reglages.js';
import { borner } from '../commun/alea.js';
import { SOLDATS_MAX } from '../commun/regles.js';

const $ = (id) => document.getElementById(id),
  attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Une bataille directe par l'adresse : ?bataille&soldats=100&ia=agressive&graine=5&vitesse=4 (duree=20 : limite en minutes) */
function parametres(recherche) {
  const q = new URLSearchParams(recherche),
    n = Number(q.get('soldats')),
    d = Number(q.get('duree'));
  return {
    direct: q.has('bataille'),
    sansIntro: q.has('sansintro'),
    soldats: n >= 5 && n <= SOLDATS_MAX ? Math.round(n) : 100,
    duree: d > 0 && d <= 60 ? d : 0,
    ia: ['prudente', 'equilibree', 'agressive'].includes(q.get('ia')) ? q.get('ia') : 'equilibree',
    graine: Number(q.get('graine')) || 0,
    vitesse: borner(Number(q.get('vitesse')) || 1, 0.1, 20),
  };
}

class App {
  async demarrer() {
    appliquer();
    ajuster();
    const q = (this.q = parametres(location.search));
    await Promise.all(
      ['400 40px "Goudy Bookletter 1911"', '600 17px "Libre Franklin"', '700 17px "Libre Franklin"'].map((f) =>
        document.fonts.load(f),
      ),
    );
    this.moteur = await Moteur.creer($('terrain'), reglages.qualite);
    this.son = new Son(reglages);
    this.taille();
    quandCadre(() => this.taille());
    addEventListener('resize', ajuster);
    quandRegle((k) => {
      this.son.volumes();
      if (k === 'plein') this.#pleinEcran();
      if (k === 'qualite') {
        this.moteur.qualite = reglages.qualite;
        this.taille();
      }
    });
    // Les navigateurs attendent un premier geste pour le son.
    for (const t of ['pointerdown', 'keydown'])
      addEventListener(
        t,
        (e) => {
          if (e.isTrusted === false) return;
          this.son.demarrer();
        },
        { capture: true },
      );
    $('quitter').addEventListener('click', () => this.revenir('accueil'));
    $('interface').addEventListener('click', (e) => {
      if (e.target.closest('button')) this.son.clic();
    });
    // Quitter le plein écran autrement que par le menu met aussi le réglage à jour.
    document.addEventListener('fullscreenchange', () => {
      reglages.plein = document.fullscreenElement ? 'Oui' : 'Non';
      this.menu?.actualiser();
    });
    addEventListener('popstate', () => {
      if (this.menu?.actif) this.menu.aller(location.hash.slice(1) || 'accueil');
    });
    if (q.direct) await this.jouer(q);
    else {
      this.#menu();
      let deja = q.sansIntro;
      try {
        deja ||= !!sessionStorage.getItem('la-percee-perce');
      } catch {
        /* stockage bloqué */
      }
      const h = location.hash.slice(1),
        e = ECRANS[h] && h !== 'fin' ? h : 'accueil';
      this.menu.fenetre.muet = !deja && e === 'accueil';
      this.menu.ouvrir(e, { intro: !deja });
      $('invite').hidden = deja || e !== 'accueil';
      const F = this.menu.fenetre;
      await Promise.all([
        F.monde.pret,
        this.moteur.preparer([this.menu.mur.scene, this.menu.mur.c], [F.monde.scene.scene, F.c]),
      ]);
    }
    this.dernier = performance.now();
    this.#image();
    $('chargement').hidden = true;
    this.pret = true;
    this.#boucle();
  }

  #menu() {
    this.menu = new Menu(this.moteur, this.son, { surLancer: (p) => this.jouer(p) });
  }

  regler(cle, valeur) {
    regler(cle, valeur);
  }
  taille() {
    this.moteur.taille(innerWidth, innerHeight);
    this.menu?.taille();
    this.jeu?.taille();
  }

  /** Passe du mur au champ de bataille. */
  async jouer(p) {
    this.menu?.fermer();
    this.menu?.fenetre.arreter();
    this.jeu?.arreter();
    await attendre(20);
    this.jeu = new Jeu(
      this.moteur,
      this.son,
      { vitesse: 1, ...p, graine: p.graine || 1 + Math.floor(Math.random() * 1e6) },
      { surFin: (f) => this.revenir('fin', f), surSurvol: (o) => this.son.survol(o) },
    );
    await this.jeu.pret;
    this.jeu.commence = true;
    this.son.bataille();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    this.#lever();
  }

  async revenir(ecran, fin) {
    if (this.retour) return;
    this.retour = true;
    const v = $('voile');
    v.style.transition = 'opacity .45s';
    v.style.opacity = 1;
    await attendre(480);
    this.jeu?.arreter();
    this.jeu = null;
    if (!this.menu) this.#menu();
    else this.menu.fenetre.commencer();
    if (fin) this.menu.fin = fin;
    this.menu.fenetre.muet = false;
    if (this.menu.mur.sections.has('fin')) this.menu.mur.enlever('fin');
    this.menu.ouvrir(ecran);
    this.son.menu();
    history.replaceState(null, '', location.pathname + '#' + ecran);
    this.moteur.taille(innerWidth, innerHeight);
    await this.menu.fenetre.monde.pret;
    this.#lever();
    this.retour = false;
  }

  #lever() {
    const v = $('voile');
    v.style.transition = 'opacity .7s';
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        v.style.opacity = 0;
      }),
    );
  }
  /** Seulement quand le joueur change le réglage « Plein écran ». */
  #pleinEcran() {
    if (reglages.plein === 'Non') {
      if (document.fullscreenElement) document.exitFullscreen();
      return;
    }
    const refus = () => {
        reglages.plein = 'Non';
        this.menu?.actualiser();
      },
      d = document.documentElement.requestFullscreen?.();
    if (d) d.then(() => navigator.keyboard?.lock?.(['Escape'])?.catch(() => {}), refus);
    else refus();
  }

  #boucle() {
    const d = performance.now();
    this.#image();
    this.cout = performance.now() - d;
    requestAnimationFrame(() => this.#boucle());
  }
  #image() {
    const t = performance.now(),
      dt = borner((t - this.dernier) / 1000, 0.001, 0.1),
      m = this.moteur;
    this.dernier = t;
    this.ips = (this.ips || 60) * 0.95 + 0.05 / dt;
    // Machine à la peine : on réduit un peu la finesse de l'image plutôt que la fluidité.
    this.lent = this.ips < 26 ? (this.lent || 0) + dt : 0;
    if (this.lent > 3 && m.fin > 0.55) {
      m.fin *= 0.82;
      this.lent = 0;
      this.taille();
    }
    m.debut();
    if (this.jeu && this.jeu.commence) this.jeu.image(dt);
    else if (this.menu?.actif) this.menu.image(dt);
  }
}

const app = (window.APP = new App());
app.demarrer().catch((e) => {
  console.error(e);
  const c = $('chargement');
  c.hidden = false;
  c.querySelector('.nom').textContent =
    'Le jeu n’a pas pu démarrer. Il lui faut un navigateur récent avec la 3D (WebGL 2) activée.';
});
