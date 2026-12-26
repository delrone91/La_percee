// Une bataille affichée : le terrain, l'état reçu du serveur et la scène, tenus à jour par les messages.

import { POSITIONS, Terrain, choisirSecteur, secteurPour } from '../commun/terrain.js';
import { POSE, PIEGER } from '../commun/regles.js';
import { Scene } from '../affichage/scene.js';
import { Etat } from './etat.js';
import OUVRIER from 'ouvrier';

export class Monde {
  /** surMessage(m) est appelé après chaque mise à jour, surBruit(genre, x, y, e) à chaque événement sonore. */
  constructor(
    moteur,
    {
      partie,
      camp = 0,
      spectacle = false,
      avance = 0,
      ennemi = 0xd8261a,
      ennemiSombre = 0x7a0f08,
      surMessage = () => {},
      surBruit = () => {},
    },
  ) {
    choisirSecteur(secteurPour(partie.soldats));
    this.camp = camp;
    this.terrain = new Terrain();
    this.etat = new Etat(partie.soldats, camp);
    this.scene = new Scene(moteur, this.terrain, { parCamp: partie.soldats, camp });
    this.ennemi = ennemi;
    this.scene.soldats.couleurs(ennemi, ennemiSombre);
    this.surMessage = surMessage;
    this.surBruit = surBruit;
    this.secousse = 0;
    if (spectacle) {
      this.scene.soldats.sansReperes = true;
      this.scene.sol.toutVoir();
    }
    const w = (this.serveur = new Worker(
      (this.url = URL.createObjectURL(new Blob([OUVRIER], { type: 'text/javascript' }))),
    ));
    w.onmessage = ({ data }) => this.#message(data);
    w.onerror = (e) => console.error('serveur', e.message);
    w.postMessage({ type: 'commencer', partie, spectacle, avance });
    this.pret = new Promise((r) => {
      this.premier = r;
    });
  }

  envoyer(m) {
    this.serveur.postMessage(m);
  }

  #message(m) {
    if (m.type !== 'etat') return this.surMessage(m);
    const S = this.scene;
    for (const i of this.etat.recevoir(m, performance.now() / 1000)) S.soldats.tirer(i);
    if (m.vision) S.sol.vue(m.vision);
    for (const q of m.tranchees || []) this.#tranchee(q);
    for (const n of m.coupes || []) {
      const f = this.terrain.barbeles[n];
      if (f.coupe) continue;
      this.terrain.couper(n);
      S.decor.couper(n);
      this.surBruit('acier', f.x, f.y, {});
    }
    this.coups = new Map();
    this.souffles = [];
    for (const e of m.evenements) this.#evenement(e);
    const c = Math.max(0, this.camp),
      bleu = 0x2467c4;
    m.positions.forEach(([tenu, p], k) =>
      S.decor.drapeau(
        k,
        tenu === c ? bleu : tenu >= 0 ? this.ennemi : 0xd8cfb8,
        tenu >= 0 ? 1 : 0.35 + 0.65 * Math.abs(p),
      ),
    );
    S.decor.drapeau(POSITIONS.length + c, bleu, 1 - m.prise[0]);
    S.decor.drapeau(POSITIONS.length + 1 - c, this.ennemi, 1 - m.prise[1]);
    this.surMessage(m);
    if (this.premier) {
      this.premier();
      this.premier = null;
    }
  }

  #tranchee(q) {
    const T = this.terrain;
    let t = T.tranchees.get(q.id);
    if (!t)
      t = T.ajouterTranchee({
        id: q.id,
        camp: q.camp,
        large: q.large,
        ech: q.ech.map((p) => p || [-50, -50]),
        prof: new Uint8Array(q.ech.length),
      });
    q.ech.forEach((p, i) => {
      if (p) t.ech[i] = p;
    });
    t.prevue = q.prevue;
    t.chantier = q.chantier ?? q.id;
    const visible = q.prof.map((v, i) => (q.ech[i] ? v : 0));
    // Un point encore inconnu ne doit pas tirer un trait vers nulle part.
    t.ech.forEach((p, i) => {
      if (p[0] < 0) {
        const v =
          t.ech
            .slice(0, i)
            .reverse()
            .find((o) => o[0] >= 0) || t.ech.find((o) => o[0] >= 0);
        if (v) t.ech[i] = [...v];
      }
    });
    const r = T.creuser(q.id, visible);
    if (r) {
      this.scene.sol.refaire(r);
      this.scene.decor.reviser(r);
      this.scene.decor.equiper(t);
    }
  }

  #evenement(e) {
    const F = this.scene.effets;
    // On retient d'où vient chaque coup : le corps tombera dans ce sens. Un tireur invisible ne trahit pas sa direction.
    if (e.e === 'tir' && e.touche && e.x0 !== undefined) this.coups.set(e.k, [e.x1 - e.x0, e.y1 - e.y0]);
    if (e.e === 'tir') {
      const bas = [POSE.viseBas, POSE.accroupi].includes(this.etat.pose[e.i]);
      F.tir(e.x0, e.y0, e.x1, e.y1, e.touche, bas ? 1.15 : 1.95, e.i === this.scene.regard.i ? 0.3 : 1);
      this.surBruit('tir', e.x0 ?? e.x1, e.y0 ?? e.y1, e);
    } else if (e.e === 'mine') {
      this.souffles.push(e);
      F.explosion(e.x, e.y);
      this.surBruit('explosion', e.x, e.y, e);
    } else if (e.e === 'melee') {
      this.melee = e;
      this.surBruit('acier', e.x, e.y, e);
    } else if (e.e === 'mort') this.#chute(e);
  }

  /** Un mort s'effondre dans le sens de la balle, de la baïonnette ou du souffle qui l'a tué. */
  #chute({ i, x, y }) {
    const pres = (o, r) => o && o.i !== i && Math.hypot(x - o.x, y - o.y) < r,
      b = this.souffles.find((o) => pres(o, PIEGER.rayon + 0.5)),
      d = b ? Math.hypot(x - b.x, y - b.y) : 0,
      dir = b
        ? [x - b.x || 0.01, y - b.y]
        : this.coups.get(i) || (pres(this.melee, 2.6) ? [x - this.melee.x, y - this.melee.y] : null);
    this.scene.soldats.tomber(i, this.terrain, dir, b ? 1 - (0.7 * d) / (PIEGER.rayon + 0.5) : 0, this.etat.vitesse[i]);
  }

  animer(dt) {
    const E = this.etat,
      S = this.scene;
    E.lisser(performance.now() / 1000);
    for (let i = 0; i < E.n; i++) {
      if (!E.visible[i] || E.mort[i]) continue;
      if (E.pose[i] === POSE.creuse && Math.random() < dt * 0.55) {
        S.effets.pelletee(E.x[i], E.y[i]);
        this.surBruit('pelle', E.x[i], E.y[i]);
      } else if (E.pose[i] === POSE.course && Math.random() < dt * 1.2) S.effets.poussiere(E.x[i], E.y[i]);
    }
    S.animer(E, dt, Math.max(0, this.camp));
  }

  arreter() {
    this.serveur.terminate();
    URL.revokeObjectURL(this.url);
    this.scene.liberer();
  }
}
