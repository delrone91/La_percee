// Les menus : on se déplace le long du mur, on survole, on choisit. Chaque zone sensible est aussi un
// vrai bouton de la page, invisible, pour le clavier et les lecteurs d'écran.

import * as THREE from 'three';
import { Mur } from './mur.js';
import { ECRANS, ETROIT, IA, LARGE, SECTIONS, TITRES, carte, carteGrand } from './ecrans.js';
import { Gravure } from '../affichage/gravure.js';
import { Fenetre } from './fenetre.js';
import { reglages, regler, preparation, preparer } from '../interface/reglages.js';
import { borner } from '../commun/alea.js';

const $ = (id) => document.getElementById(id),
  PREPA = ['soldats', 'ia'];
const adouci = (t) => 1 - (1 - t) ** 3;

export class Menu {
  constructor(moteur, son, { surLancer }) {
    this.moteur = moteur;
    this.son = son;
    this.surLancer = surLancer;
    this.mur = new Mur(moteur);
    this.fenetre = new Fenetre(moteur, son);
    this.souris = { x: 0, y: 0 };
    this.nom = 'accueil';
    this.survol = null;
    this.fin = { victoire: true, raison: 'poste', temps: 1044, debout: 61, total: 100, creuse: 84, terrain: 54 };
    this.mesure = new Gravure(8, 8, 1);
    this.animations = [];
    addEventListener('pointermove', (e) => {
      this.souris = { x: (e.clientX / innerWidth) * 2 - 1, y: 1 - (e.clientY / innerHeight) * 2 };
    });
    addEventListener('keydown', (e) => {
      if (!this.actif || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Escape' && !['accueil', 'intro'].includes(this.nom)) return this.aller('accueil');
      const n = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
      if (n && this.nom === 'accueil' && !this.intro) this.aller(['preparation', 'commandes', 'reglages'][n[1] - 1]);
    });
    Promise.all([carte.decode(), carteGrand.decode()])
      .then(() => {
        if (this.mur.sections.has('preparation')) this.graver('preparation');
      })
      .catch(() => {});
  }

  get L() {
    return innerWidth / innerHeight < 1.02 ? ETROIT : LARGE;
  }
  valeur(k) {
    return PREPA.includes(k) ? preparation[k] : reglages[k];
  }

  // --- construire et graver ----------------------------------------------------------------------------

  #section(nom) {
    const L = this.L,
      dejaLa = this.mur.sections.get(nom);
    if (dejaLa && dejaLa.L === L) return dejaLa;
    const m = (s, t) => this.mesure.mesurer(s, t),
      page = ECRANS[nom](L, m, {
        aller: (n) => this.aller(n),
        lancer: () => this.lancer(),
        sonMenu: () => {
          regler('sonMenu', reglages.sonMenu === 'Non' ? 'Oui' : 'Non');
          this.actualiser();
        },
      }),
      [ox, oy] = SECTIONS[nom],
      s = this.mur.section(nom, page, ox, oy);
    s.L = L;
    s.page = page;
    for (const o of page.objets) {
      const e = this.mur.accrocher(nom, o);
      if (o.curseur) e.curseur = o;
    }
    this.graver(nom);
    return s;
  }

  graver(nom = this.nom) {
    const s = this.mur.sections.get(nom);
    if (!s) return;
    const g = s.gravure;
    g.plus = reglages.taille === 'Grande' ? 3 : 0;
    g.effacer();
    const e = { survol: nom === this.nom ? this.survol : null, valeur: (k) => this.valeur(k), fin: this.fin };
    for (const f of s.page.dessins) f(g, e);
    if (this.intro && nom === 'accueil') {
      const [x, y] = this.impact(s, true);
      for (const r of [128, 84]) g.ovale(x - r, y - r * 0.92, r * 2, r * 1.84, { e: 7, force: 1.1 });
      for (const d of [0, 1.2])
        g.texte('Frappe\nici', x + d, y - 48, 50, { encre: 'craie', align: 'center', interligne: 0.95 });
    }
    g.fini();
    for (const o of s.objets.values())
      if (o.curseur) {
        const v = Number(this.valeur(o.curseur.curseur)) / 10;
        o.base.x = s.X(o.curseur.x0 + (o.curseur.x1 - o.curseur.x0) * v);
      }
  }

  impact(s, cadre) {
    let x = 0,
      y = 0;
    for (const [a, b] of s.page.trou) {
      x += a;
      y += b;
    }
    x /= s.page.trou.length;
    y /= s.page.trou.length;
    return cadre ? [x, y] : [s.X(x), s.Y(y)];
  }

  #zones() {
    const s = this.mur.sections.get(this.nom),
      z = $('zones');
    z.innerHTML = '';
    this.zones = [];
    if (!s) return;
    if (this.intro) return this.#zoneIntro(z);
    for (const o of s.page.zones) {
      let e;
      if (o.type === 'curseur') {
        e = document.createElement('input');
        e.type = 'range';
        e.min = 0;
        e.max = 10;
        e.value = this.valeur(o.id);
        e.addEventListener('input', () => {
          regler(o.id, Number(e.value));
          this.graver();
          this.son.volumes();
          this.son.cran(o.id);
        });
        this.#bille(e, o);
      } else if (o.type === 'objet') e = document.createElement('div');
      else {
        e = document.createElement('button');
        e.type = 'button';
      }
      e.className = 'zone z-' + o.type;
      e.dataset.zone = o.id;
      e.setAttribute('aria-label', o.nom);
      if (o.type === 'objet') e.setAttribute('role', 'img');
      if (o.type === 'choix') e.setAttribute('aria-pressed', String(this.valeur(o.groupe) === o.valeur));
      const entrer = () => this.#survoler(o),
        sortir = () => this.#survoler(null, o);
      e.addEventListener('pointerenter', entrer);
      e.addEventListener('focus', entrer);
      e.addEventListener('pointerleave', sortir);
      e.addEventListener('blur', sortir);
      e.addEventListener('click', () => {
        if (o.type === 'curseur') return;
        for (const n of o.objets || []) {
          const q = s.objets.get(n);
          if (q) q.elan = 1;
        }
        if (o.type === 'choix') {
          PREPA.includes(o.groupe) ? preparer(o.groupe, o.valeur) : regler(o.groupe, o.valeur);
          this.son.clic();
          this.actualiser();
        } else if (o.action) {
          this.son.clic();
          o.action();
        }
      });
      z.append(e);
      this.zones.push([o, e]);
    }
    const h = document.createElement('h1');
    h.className = 'cache-visuel';
    h.textContent = TITRES[this.nom];
    z.prepend(h);
    this.#caler();
  }

  /** La bille de laiton d'un curseur tinte quand la souris la touche. La barre, elle, reste muette. */
  #bille(e, o) {
    let dessus = false;
    const touche = (q) => {
      const r = e.getBoundingClientRect(),
        k = r.width / o.l,
        x = r.left + (15 + ((o.l - 30) * Number(e.value)) / 10) * k;
      return Math.hypot(q.clientX - x, q.clientY - (r.top + r.height / 2)) < 19 * k;
    };
    e.addEventListener('pointermove', (q) => {
      const t = touche(q);
      if (t && !dessus && !q.buttons) this.son.survol('laiton');
      dessus = t || q.buttons > 0;
    });
    e.addEventListener('input', () => {
      dessus = true;
    });
    e.addEventListener('pointerleave', () => {
      dessus = false;
    }); // la bille vient sous la souris : son cran suffit
  }

  /** Un réglage a changé : on regrave et on met les boutons à jour. */
  actualiser() {
    if (!this.actif) return;
    for (const b of $('zones').querySelectorAll('.z-choix')) {
      const [g, v] = b.dataset.zone.split(':');
      b.setAttribute('aria-pressed', String(this.valeur(g) === v));
    }
    this.graver();
  }

  /** Pose chaque bouton invisible exactement sur ce qu'il représente. */
  #caler() {
    const s = this.mur.sections.get(this.nom);
    if (!s || !this.zones) return;
    for (const [o, e] of this.zones) {
      const [x0, y0] = this.mur.projeter(s, o.x, o.y),
        [x1, y1] = this.mur.projeter(s, o.x + o.l, o.y + o.h);
      e.style.transform = `translate(${(x0 * innerWidth).toFixed(1)}px, ${(y0 * innerHeight).toFixed(1)}px)`;
      e.style.width = Math.max(8, (x1 - x0) * innerWidth).toFixed(1) + 'px';
      e.style.height = Math.max(8, (y1 - y0) * innerHeight).toFixed(1) + 'px';
    }
  }

  #survoler(o, quitte) {
    const s = this.mur.sections.get(this.nom),
      id = o ? o.id : null;
    if (!o && quitte && quitte.id !== this.survol) return;
    if (id === this.survol) return;
    this.survol = id;
    for (const q of s.objets.values()) q.but = 0;
    if (o) {
      for (const n of o.objets || []) {
        const q = s.objets.get(n);
        if (q) {
          q.but = 1;
          q.elan = Math.max(q.elan, 0.7);
        }
      }
      if (o.son) this.son.survol(o.son);
    }
    if (!o || o.type !== 'objet') this.graver();
  }

  // --- se déplacer ------------------------------------------------------------------------------------------

  ouvrir(nom = 'accueil', { intro = false } = {}) {
    this.actif = true;
    this.intro = intro && nom === 'accueil';
    this.nom = nom;
    this.survol = null;
    const s = this.#section(nom);
    this.cadrer();
    Object.assign(this.mur.vise, { x: s.ox, y: s.oy });
    Object.assign(this.mur.v, { x: s.ox, y: s.oy });
    if (this.intro) this.#preparerIntro(s);
    this.#zones();
    document.title = nom === 'accueil' ? TITRES.accueil : `${TITRES.accueil} : ${TITRES[nom]}`;
    $('zones').hidden = false;
    $('foyer-voile').hidden = false;
  }
  fermer() {
    this.actif = false;
    $('zones').innerHTML = '';
    $('zones').hidden = true;
    $('foyer-voile').hidden = true;
    this.zones = null;
  }

  aller(nom) {
    if (!ECRANS[nom] || nom === this.nom || this.enVol) return;
    this.survol = null;
    this.graver();
    this.nom = nom;
    const s = this.#section(nom);
    this.cadrer();
    Object.assign(this.mur.vise, { x: s.ox, y: s.oy });
    this.son.glisser();
    this.#zones();
    document.title = nom === 'accueil' ? TITRES.accueil : `${TITRES.accueil} : ${TITRES[nom]}`;
    if (location.hash.slice(1) !== nom) history.pushState(null, '', '#' + nom);
    this.graver();
  }

  cadrer() {
    const s = this.mur.sections.get(this.nom);
    if (s) this.mur.cadrer(innerWidth, innerHeight, s.page);
  }
  /** La fenêtre a changé de taille ou de forme. */
  taille() {
    if (!this.actif) return;
    const s = this.mur.sections.get(this.nom);
    if (s && s.L !== this.L) {
      for (const n of [...this.mur.sections.keys()]) if (n !== this.nom) this.mur.enlever(n);
      const n = this.#section(this.nom);
      if (this.intro) this.#preparerIntro(n);
      this.#zones();
    }
    this.cadrer();
    this.#caler();
  }

  // --- l'ouverture : un coup de pioche ---------------------------------------------------------------------

  #preparerIntro(s) {
    const i = this.impact(s);
    this.mur.boucher('accueil', i);
    const p = s.objets.get('pioche');
    p.fige = true;
    p.g.visible = false;
    this.graver('accueil');
  }
  #zoneIntro(z) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'zone z-intro';
    b.setAttribute('aria-label', 'Percer le mur');
    b.addEventListener('click', () => this.percer());
    z.append(b);
    b.focus({ preventScroll: true });
    this.zones = [];
  }

  percer() {
    if (this.frappe) return;
    this.frappe = true;
    this.son.demarrer();
    const s = this.mur.sections.get('accueil'),
      p = s.objets.get('pioche'),
      [x, y] = this.impact(s),
      a = new THREE.Vector3(x + 4.5, y + 5, 9),
      b = new THREE.Vector3(x - 0.1, y + 0.3, 0.9),
      c = p.base;
    p.g.visible = true;
    p.g.position.copy(a);
    $('invite').hidden = true;
    this.#animer(0.36, (t) => {
      const u = t * t * t;
      p.g.position.lerpVectors(a, b, u);
      p.g.rotation.set(-0.9 + 0.35 * u, -0.5 + 0.35 * u, -1.5 + 1.65 * u);
    })
      .then(() => {
        this.mur.percer('accueil', x, y);
        this.son.percee();
        this.fenetre.muet = false;
        this.intro = false;
        this.graver('accueil');
        this.#zones();
        try {
          sessionStorage.setItem('la-percee-perce', '1');
        } catch {
          /* stockage bloqué */
        }
        return this.#animer(0.3, (t) => {
          p.g.position.z = 0.9 + t * 0.25;
        });
      })
      .then(() => {
        const d = p.g.position.clone(),
          r = p.g.rotation.clone();
        return this.#animer(0.95, (t) => {
          const u = adouci(t);
          p.g.position.lerpVectors(d, c, u);
          p.g.position.z += Math.sin(t * Math.PI) * 1.5;
          p.g.rotation.set(r.x * (1 - u), r.y * (1 - u), r.z + (p.rz - r.z) * u);
        });
      })
      .then(() => {
        p.fige = false;
        p.elan = 0.5;
        this.frappe = false;
        this.son.poser();
      });
  }

  #animer(duree, f) {
    return new Promise((ok) => this.animations.push({ t: 0, duree, f, ok }));
  }

  /** On traverse le trou pour rejoindre la bataille. */
  lancer() {
    if (this.enVol) return;
    this.enVol = true;
    $('zones').innerHTML = '';
    this.zones = [];
    this.son.lancer();
    const s = this.#section('accueil'),
      [x, y] = this.impact(s),
      M = this.mur;
    this.nom = 'accueil';
    this.cadrer();
    Object.assign(M.vise, { x: s.ox, y: s.oy });
    M.avanceX = x - s.ox;
    M.avanceY = y - s.oy;
    this.graver('accueil');
    this.#animer(0.75, () => {})
      .then(() =>
        this.#animer(1.35, (t) => {
          const u = t * t * (3 - 2 * t);
          M.avance = u * 1.02;
          this.proche = u;
          $('voile').style.opacity = borner((t - 0.62) / 0.34, 0, 1);
        }),
      )
      .then(() => {
        const p = { soldats: Number(preparation.soldats), ia: IA[preparation.ia][0] };
        return this.surLancer(p);
      })
      .then(() => {
        M.avance = 0;
        M.avanceX = M.avanceY = 0;
        this.proche = 0;
        this.enVol = false;
      });
  }

  // --- image par image ----------------------------------------------------------------------------------------

  image(dt) {
    for (const a of [...this.animations]) {
      a.t += dt;
      a.f(Math.min(1, a.t / a.duree));
      if (a.t >= a.duree) {
        this.animations.splice(this.animations.indexOf(a), 1);
        a.ok();
      }
    }
    const M = this.mur,
      m = this.moteur,
      calme = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    M.animer(dt, { x: this.souris.x * calme, y: this.souris.y * calme });
    let vue = null;
    for (const s of M.sections.values())
      if (s.trou && s.groupe.visible) {
        let x0 = 1,
          y0 = 1,
          x1 = 0,
          y1 = 0;
        for (const [a, b] of s.page.trou)
          for (const z of [0.3, -0.4]) {
            const [u, v] = M.projeter(s, a, b, z);
            x0 = Math.min(x0, u);
            x1 = Math.max(x1, u);
            y0 = Math.min(y0, v);
            y1 = Math.max(y1, v);
          }
        x0 = borner(x0 - 0.03, 0, 1);
        y0 = borner(y0 - 0.03, 0, 1);
        x1 = borner(x1 + 0.03, 0, 1);
        y1 = borner(y1 + 0.03, 0, 1);
        if (M.avance > 0) {
          x0 = y0 = 0;
          x1 = y1 = 1;
        }
        if (x1 - x0 > 0.01 && y1 - y0 > 0.01) {
          const [cx, cy] = this.impact(s, true),
            c = M.projeter(s, cx, cy, 0);
          vue = { x: x0, y: y0, l: x1 - x0, h: y1 - y0, hx: c[0] * 2 - 1, hy: 1 - c[1] * 2 };
          M.lueur.position.set(s.X(cx), s.Y(cy), -0.9);
        }
      }
    if (vue && this.fenetre.monde) {
      const f = this.fenetre;
      f.animer(
        dt,
        innerWidth,
        innerHeight,
        borner(vue.hx, -0.9, 0.9),
        borner(vue.hy, -0.9, 0.9),
        M.v,
        this.proche || 0,
      );
      m.limiter(vue);
      f.dessiner();
      m.limiter(null);
    }
    M.dessiner(true);
    if (this.zones && this.zones.length) this.#caler();
  }
}
