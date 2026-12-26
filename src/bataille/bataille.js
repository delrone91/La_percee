// La bataille calculée. Aucun affichage ici : le même code peut tourner dans la page, dans un
// processus à part ou sur un serveur. Tout entre par recevoir(), tout sort par les événements.

import {
  Terrain,
  LARGEUR,
  HAUTEUR,
  POSITIONS,
  choisirSecteur,
  quandSecteur,
  secteur,
  secteurPour,
} from '../commun/terrain.js';
import { creerAlea, borner } from '../commun/alea.js';
import * as R from '../commun/regles.js';
import { Vision } from './vision.js';
import { Chemins } from './chemins.js';
import { Places } from './places.js';
import { suivreMissions, quitterMission } from './missions.js';
import { recevoirOrdre } from './ordres.js';
import { penser } from './combat.js';
import { deployer } from './deploiement.js';
import { creuser, surveillerMines } from './genie.js';
import { disputerPositions, disputerPostes, finDuTemps, terrainTenu } from './objectifs.js';
import { regarder } from './regards.js';

const { ETAT } = R;
const PAS_H = 4;
let HX, HY;
quandSecteur(() => {
  HX = Math.ceil(LARGEUR / PAS_H);
  HY = Math.ceil(HAUTEUR / PAS_H);
});

export class Bataille {
  /** duree : limite en minutes. Sans elle, on se bat jusqu'à la prise d'un poste ou au dernier homme. */
  constructor({ soldats = 100, duree = 0, graine = 1 } = {}) {
    choisirSecteur(secteurPour(soldats));
    this.secteur = secteur; // la carte est commune à tout le programme : voir avancer()
    this.parCamp = soldats;
    this.n = soldats * 2;
    this.duree = duree > 0 ? duree * 60 : Infinity;
    this.prevue = (duree > 0 ? duree : R.ESTIMATION) * 60;
    this.alea = creerAlea(graine * 7919 + 17);
    this.terrain = new Terrain();
    this.vision = [new Vision(this.terrain), new Vision(this.terrain)];
    this.chemins = new Chemins(this.terrain);
    this.places = new Places(this.terrain);
    this.tick = 0;
    this.temps = 0;
    this.fin = null;
    this.evenements = [];
    this.missions = new Map();
    this.prochaineMission = 1;
    this.prochaineTranchee = 100;
    this.mines = [];
    this.prochaineMine = 1;
    this.attente = [];
    this.creuse = [0, 0];
    this.pertes = [0, 0];
    this.positions = POSITIONS.map((p) => ({ ...p, tenu: -1, progres: 0 }));
    this.prise = [0, 0]; // prise[c] : avancée de l'ennemi sur le poste du camp c
    this.alertes = new Map();

    const n = this.n,
      f = () => new Float32Array(n);
    this.x = f();
    this.y = f();
    this.cap = f();
    this.vie = f().fill(100);
    this.stress = f();
    this.recharge = f();
    this.butX = f();
    this.butY = f();
    this.discret = new Uint8Array(this.n);
    this.vers = new Array(this.n).fill(null);
    this.calme = f().fill(20);
    this.minuterie = f();
    this.lent = f();
    this.elan = f();
    this.etat = new Uint8Array(n);
    this.pose = new Uint8Array(n);
    this.arrive = new Uint8Array(n).fill(1);
    this.fini = new Uint8Array(n);
    this.vu = new Uint8Array(n);
    this.stock = new Uint8Array(n).fill(R.PIEGER.stock);
    this.bouge = new Uint8Array(n);
    this.cible = new Int32Array(n).fill(-1);
    this.place = new Int32Array(n).fill(-1);
    this.vuJusqua = new Int32Array(n);
    this.aTire = new Int32Array(n).fill(-99);
    this.mission = new Array(n).fill(null);
    this.chemin = new Array(n).fill(null);
    this.etape = new Int32Array(n);
    this.tete = new Int32Array(HX * HY);
    this.suivant = new Int32Array(n);

    for (const t of this.terrain.tranchees.values()) {
      t.travail = new Float32Array(t.ech.length).fill(1);
      t.connu = [t.prof.slice(), t.prof.slice()];
      t.aPlace = new Uint8Array(t.ech.length).fill(1);
      for (let i = 0; i < t.ech.length; i++) this.places.tranchee(t, i);
    }
    deployer(this);
    this.#indexer();
    for (const c of [0, 1]) regarder(this, c);
  }

  camp(i) {
    return i < this.parCamp ? 0 : 1;
  }
  vivant(i) {
    return this.etat[i] !== ETAT.mort;
  }
  debut(c) {
    return c * this.parCamp;
  }
  /** Vers l'ennemi : -1 (nord) pour le camp 0, +1 pour le camp 1. */
  avant(c) {
    return c === 0 ? -1 : 1;
  }

  // --- entrée : chaque ordre est un message --------------------------------------------

  /** Traite le message d'un camp. Renvoie { ok } ou { erreur }. */
  recevoir(camp, message) {
    return recevoirOrdre(this, camp, message);
  }

  // --- un pas de calcul -------------------------------------------------------------------

  avancer() {
    if (this.secteur !== secteur)
      throw new Error('Une autre bataille a changé de carte : une seule taille de carte à la fois.');
    this.tick++;
    this.temps = this.tick * R.DT;
    this.#indexer();
    const phase = this.tick % 5;
    if (this.tick % 10 === 0) regarder(this, 0);
    if (this.tick % 10 === 5) regarder(this, 1);
    if (phase === 1) suivreMissions(this);
    if (phase === 2) disputerPositions(this);
    this.#tracer();
    for (let i = 0; i < this.n; i++)
      if (this.etat[i] !== ETAT.mort) {
        this.bouge[i] = 0;
        penser(this, i);
      }
    creuser(this);
    surveillerMines(this);
    disputerPostes(this);
    if (this.temps >= this.duree && !this.fin) finDuTemps(this);
  }

  #indexer() {
    this.tete.fill(-1);
    for (let i = 0; i < this.n; i++) {
      if (this.etat[i] === ETAT.mort) continue;
      const k = ((this.y[i] / PAS_H) | 0) * HX + ((this.x[i] / PAS_H) | 0);
      this.suivant[i] = this.tete[k];
      this.tete[k] = i;
    }
  }

  /** Les soldats vivants à moins de r mètres. */
  voisins(x, y, r, f) {
    const i0 = Math.max(0, ((x - r) / PAS_H) | 0),
      i1 = Math.min(HX - 1, ((x + r) / PAS_H) | 0),
      j0 = Math.max(0, ((y - r) / PAS_H) | 0),
      j1 = Math.min(HY - 1, ((y + r) / PAS_H) | 0),
      r2 = r * r;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        for (let k = this.tete[j * HX + i]; k !== -1; k = this.suivant[k]) {
          const dx = this.x[k] - x,
            dy = this.y[k] - y,
            d2 = dx * dx + dy * dy;
          if (d2 <= r2 && this.etat[k] !== ETAT.mort) f(k, Math.sqrt(d2));
        }
  }

  // --- voir -------------------------------------------------------------------------------

  /** Hauteur des yeux, ou de ce qui dépasse d'un soldat. */
  haut(i) {
    const x = this.x[i],
      y = this.y[i],
      h = this.terrain.hauteur(x, y),
      p = this.terrain.profondeur(x, y);
    if (p > R.PROFOND.tete) return h + (this.etat[i] === ETAT.cache ? 0.05 : 0.5);
    const bas =
      this.pose[i] === R.POSE.accroupi ||
      this.pose[i] === R.POSE.viseBas ||
      this.pose[i] === R.POSE.furtif ||
      this.pose[i] === R.POSE.genou;
    return h - p + (bas ? 1.0 : 1.6);
  }

  /** g : 0 masqué, 1 vu de loin, 2 vu de près ou d'un observatoire. */
  estVu(i, g) {
    if (g !== 1) return g === 2;
    if (this.terrain.profondeur(this.x[i], this.y[i]) > R.PROFOND.cache) return false; // au fond d'une tranchée
    const discret = this.etat[i] === ETAT.cache || (this.mission[i] && this.mission[i].furtif);
    return !(discret && (!this.bouge[i] || this.terrain.abri(this.x[i], this.y[i]) > 0.35));
  }

  // --- se déplacer ---------------------------------------------------------------------------

  liberer(i) {
    if (this.place[i] >= 0) {
      this.places.par[this.place[i]] = -1;
      this.place[i] = -1;
    }
  }
  occuper(i, k) {
    this.liberer(i);
    this.places.par[k] = i;
    this.place[i] = k;
  }

  /** Prend l'abri libre le plus proche, s'il y en a un à moins de r mètres. */
  prendrePlace(i, r, bouger = false) {
    const k = this.places.meilleure(this.x[i], this.y[i], r, (p, d) => d - this.places.valeur[p] * r * 0.5);
    if (k < 0) return false;
    this.occuper(i, k);
    if (bouger) this.versPoint(i, this.places.x[k], this.places.y[k]);
    return true;
  }

  /** couvert : passer par les tranchées. vers : le but commun de la troupe, pour partager le calcul du chemin. */
  versPoint(i, x, y, couvert = false, breche = false, vers = null) {
    this.discret[i] = couvert ? 1 : 0;
    this.vers[i] = vers;
    [x, y] = this.chemins.degager(x, y);
    this.butX[i] = borner(x, 1, LARGEUR - 1);
    this.butY[i] = borner(y, 1, HAUTEUR - 1);
    this.arrive[i] = 0;
    this.chemin[i] = null;
    this.etape[i] = 0;
    this.lent[i] = 0;
    const d = Math.hypot(this.butX[i] - this.x[i], this.butY[i] - this.y[i]);
    if (
      d <= 3
        ? this.chemins.mure(this.x[i], this.y[i], this.butX[i], this.butY[i])
        : couvert || !this.chemins.libre(this.x[i], this.y[i], this.butX[i], this.butY[i])
    )
      this.attente.push([i, couvert, this.butX[i], this.butY[i], breche, vers]);
  }

  /** Même but, nouveau chemin : une brèche vient de s'ouvrir. */
  parLaBreche(i) {
    this.versPoint(i, this.butX[i], this.butY[i], !!this.discret[i], true, this.vers[i]);
  }

  #tracer() {
    // les chemins se calculent petit à petit
    this.chemins.explore = 0;
    let k = 0;
    for (; k < this.attente.length && this.chemins.explore < 26000; k++) {
      const [i, couvert, x, y, breche, vers] = this.attente[k];
      if (this.etat[i] === ETAT.mort || this.butX[i] !== x || this.butY[i] !== y) continue;
      this.chemin[i] = this.chemins.chercher(this.x[i], this.y[i], x, y, {
        couvert,
        breche,
        vers,
        file: i % 2 ? 1 : -1,
      });
      this.etape[i] = 0;
    }
    if (k) this.attente.splice(0, k);
  }

  /** Le prochain point à atteindre : une étape du chemin, ou le but. */
  prochain(i) {
    const c = this.chemin[i];
    if (!c) return [this.butX[i], this.butY[i]];
    for (let e = this.etape[i]; e < c.length - 2; this.etape[i] = e += 2) {
      // on coupe le virage, sauf s'il fait passer dans les fils
      const dx = this.x[i] - c[e],
        dy = this.y[i] - c[e + 1],
        d = Math.hypot(dx, dy);
      if (this.discret[i]) {
        if (
          d < 0.6 ||
          (d < 2.2 &&
            dx * (c[e + 2] - c[e]) + dy * (c[e + 3] - c[e + 1]) > 0 &&
            !this.chemins.mure(this.x[i], this.y[i], c[e + 2], c[e + 3]))
        )
          continue;
        break;
      } // en tranchée : au point, ou dépassé, sans sauter une porte
      if (d > 1.4 || (d > 0.5 && !this.chemins.libre(this.x[i], this.y[i], c[e + 2], c[e + 3]))) break;
    }
    return [c[this.etape[i]], c[this.etape[i] + 1]];
  }

  /** Coupe un barbelé et rouvre le passage. */
  ouvrir(n) {
    const f = this.terrain.barbeles[n];
    this.terrain.couper(n);
    this.chemins.actualiser(f.x - 3, f.y - 3, f.x + 3, f.y + 3);
  }

  /** Avance d'un pas vers le but, ou vers (tx, ty). */
  marcher(i, vitesse, tx, ty) {
    let but = tx === undefined,
      x = this.x[i],
      y = this.y[i];
    const c = this.chemin[i],
      t = this.terrain;
    if (but) {
      if (this.arrive[i]) return;
      [tx, ty] = this.prochain(i);
      but = !c || this.etape[i] >= c.length - 2;
    }
    let dx = tx - x,
      dy = ty - y;
    const d = Math.hypot(dx, dy);
    if (but && d < 0.35) {
      this.arrive[i] = 1;
      return;
    }
    if (d < 1e-3) return;
    dx /= d;
    dy /= d;
    let ex = 0,
      ey = 0; // on ne se marche pas dessus
    this.voisins(x, y, 1.15, (k, dk) => {
      if (k !== i) {
        const f = (1.15 - dk) / 1.15,
          m = dk || 1e-3;
        ex += ((x - this.x[k] + (dk ? 0 : (i - k) * 1e-3)) / m) * f;
        ey += ((y - this.y[k]) / m) * f;
      }
    });
    let v = vitesse;
    const ici = t.case(x, y);
    if (t.fil[ici]) v *= R.FREIN_BARBELES;
    const h0 = t.hauteur(x, y),
      p0 = t.profondeur(x, y),
      a = x + dx * 0.6,
      b = y + dy * 0.6,
      p1 = t.profondeur(a, b);
    if (Math.abs(p1 - p0) > 0.5) v *= R.FREIN_PAROI;
    v *= borner(1 - (t.hauteur(a, b) - h0) * 0.7, 0.45, 1.1);
    const pas = Math.min(v * R.DT, d),
      px = dx * pas + ex * 0.1,
      py = dy * pas + ey * 0.1;
    let nx = borner(x + px, 1, LARGEUR - 1),
      ny = borner(y + py, 1, HAUTEUR - 1);
    if (t.mur[t.case(nx, ny)] && !t.mur[ici]) {
      if (!t.mur[t.case(nx, y)]) ny = y;
      else if (!t.mur[t.case(x, ny)]) nx = x;
      else {
        nx = x;
        ny = y;
      }
    }
    const fait = Math.hypot(nx - x, ny - y);
    this.x[i] = nx;
    this.y[i] = ny;
    this.bouge[i] = 1;
    let e = Math.atan2(dy, dx) - this.cap[i];
    e = Math.atan2(Math.sin(e), Math.cos(e));
    this.cap[i] += e * 0.4;
    // Coincé : on cherche un autre chemin, puis on se contente de l'endroit.
    this.lent[i] = fait < vitesse * R.DT * 0.08 ? this.lent[i] + R.DT : Math.max(0, this.lent[i] - R.DT);
    if (this.lent[i] > 3 && tx === (c ? tx : this.butX[i])) {
      this.lent[i] = 0;
      if (d < 3) this.arrive[i] = 1;
      else this.attente.push([i, false, this.butX[i], this.butY[i]]);
    }
  }

  tourner(i, x, y) {
    let e = Math.atan2(y - this.y[i], x - this.x[i]) - this.cap[i];
    e = Math.atan2(Math.sin(e), Math.cos(e));
    this.cap[i] += e * 0.35;
  }

  // --- blessures ---------------------------------------------------------------------------------

  blesser(i, degats) {
    this.vie[i] -= degats;
    this.stress[i] = Math.min(R.STRESS.max, this.stress[i] + R.STRESS.blesse);
    this.calme[i] = 0;
    if (this.vie[i] <= 0) this.mourir(i);
  }

  mourir(i) {
    if (this.etat[i] === ETAT.mort) return;
    const c = this.camp(i);
    quitterMission(this, i);
    this.liberer(i);
    this.etat[i] = ETAT.mort;
    this.pose[i] = R.POSE.mort;
    this.vie[i] = 0;
    this.cible[i] = -1;
    this.pertes[c]++;
    this.evenements.push({ e: 'mort', i, x: this.x[i], y: this.y[i] });
    if (this.pertes[c] >= this.parCamp) this.terminer(1 - c, 'aneanti');
  }

  ajouterTranchee(camp, points, large) {
    const id = this.prochaineTranchee++,
      n = points.length,
      t = this.terrain.ajouterTranchee({ id, camp, large, ech: points, prof: new Uint8Array(n) });
    t.travail = new Float32Array(n);
    t.connu = [new Uint8Array(n), new Uint8Array(n)];
    t.aPlace = new Uint8Array(n);
    t.prevue = true;
    t.chantier = id; // les tranchées d'un même ordre partagent ce numéro
    t.change = true;
    return t;
  }

  debout() {
    return [this.parCamp - this.pertes[0], this.parCamp - this.pertes[1]];
  }

  /** Arrête le résultat, une fois pour toutes. La bataille, elle, continue tant qu'on veut la regarder ou la jouer. */
  terminer(gagnant, raison) {
    if (this.fin) return;
    this.fin = {
      gagnant,
      raison,
      temps: this.temps,
      debout: this.debout(),
      total: this.parCamp,
      creuse: this.creuse.map(Math.round),
      terrain: terrainTenu(this),
    };
    this.evenements.push({ e: 'fin', ...this.fin });
  }

  /** Une alerte par sujet toutes les 15 secondes au plus. */
  alerter(camp, sujet, texte, x, y) {
    const cle = camp + sujet,
      avant = this.alertes.get(cle) ?? -999;
    if (this.temps - avant < 15) return;
    this.alertes.set(cle, this.temps);
    this.evenements.push({ e: 'alerte', camp, texte, x, y });
  }
}
