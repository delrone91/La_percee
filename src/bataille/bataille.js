// La bataille calculée. Aucun affichage ici : le même code peut tourner dans la page, dans un
// processus à part ou sur un serveur. Tout entre par recevoir(), tout sort par les événements.

import { Terrain, LARGEUR, HAUTEUR, POSTES, POSITIONS, choisirSecteur, quandSecteur, secteurPour, trancheesDeDepart } from '../commun/terrain.js';
import { creerAlea, borner } from '../commun/alea.js';
import * as R from '../commun/regles.js';
import { Vision } from './vision.js';
import { Chemins } from './chemins.js';
import { Places } from './places.js';
import { recevoirOrdre, suivreMissions, quitterMission } from './missions.js';
import { penser } from './combat.js';

export const ETAT = { repos: 0, marche: 1, assaut: 2, cache: 3, creuse: 4, fuite: 5, mort: 6, genie: 7 };

const PAS_H = 4; let HX, HY; quandSecteur(() => { HX = Math.ceil(LARGEUR / PAS_H); HY = Math.ceil(HAUTEUR / PAS_H); });

export class Bataille {
  /** duree : limite en minutes. Sans elle, on se bat jusqu'à la prise d'un poste ou au dernier homme. */
  constructor({ soldats = 100, duree = 0, graine = 1 } = {}) {
    choisirSecteur(secteurPour(soldats)); this.parCamp = soldats; this.n = soldats * 2; this.duree = duree > 0 ? duree * 60 : Infinity; this.prevue = (duree > 0 ? duree : R.ESTIMATION) * 60;
    this.alea = creerAlea(graine * 7919 + 17);
    this.terrain = new Terrain();
    this.vision = [new Vision(this.terrain), new Vision(this.terrain)];
    this.chemins = new Chemins(this.terrain);
    this.places = new Places(this.terrain);
    this.tick = 0; this.temps = 0; this.fin = null;
    this.evenements = []; this.missions = new Map(); this.prochaineMission = 1; this.prochaineTranchee = 100;
    this.mines = []; this.prochaineMine = 1; this.attente = [];
    this.creuse = [0, 0]; this.pertes = [0, 0];
    this.positions = POSITIONS.map((p) => ({ ...p, tenu: -1, progres: 0 }));
    this.prise = [0, 0];                       // prise[c] : avancée de l'ennemi sur le poste du camp c
    this.alertes = new Map();

    const n = this.n, f = () => new Float32Array(n);
    this.x = f(); this.y = f(); this.cap = f(); this.vie = f().fill(100); this.stress = f();
    this.recharge = f(); this.butX = f(); this.butY = f(); this.discret = new Uint8Array(this.n); this.vers = new Array(this.n).fill(null); this.calme = f().fill(20); this.minuterie = f(); this.lent = f(); this.elan = f();
    this.etat = new Uint8Array(n); this.pose = new Uint8Array(n); this.arrive = new Uint8Array(n).fill(1); this.fini = new Uint8Array(n);
    this.vu = new Uint8Array(n); this.stock = new Uint8Array(n).fill(R.PIEGER.stock); this.bouge = new Uint8Array(n);
    this.cible = new Int32Array(n).fill(-1); this.place = new Int32Array(n).fill(-1); this.vuJusqua = new Int32Array(n); this.aTire = new Int32Array(n).fill(-99);
    this.mission = new Array(n).fill(null); this.chemin = new Array(n).fill(null); this.etape = new Int32Array(n);
    this.tete = new Int32Array(HX * HY); this.suivant = new Int32Array(n);

    for (const t of this.terrain.tranchees.values()) {
      t.travail = new Float32Array(t.ech.length).fill(1); t.connu = [t.prof.slice(), t.prof.slice()]; t.aPlace = new Uint8Array(t.ech.length).fill(1);
      for (let i = 0; i < t.ech.length; i++) this.places.tranchee(t, i);
    }
    this.#deployer();
    this.#indexer();
    for (const c of [0, 1]) this.#regarder(c);
  }

  camp(i) { return i < this.parCamp ? 0 : 1; }
  vivant(i) { return this.etat[i] !== ETAT.mort; }
  debut(c) { return c * this.parCamp; }
  /** Vers l'ennemi : -1 (nord) pour le camp 0, +1 pour le camp 1. */
  avant(c) { return c === 0 ? -1 : 1; }

  // --- mise en place ---------------------------------------------------------------

  #deployer() {
    for (const c of [0, 1]) {
      const N = this.parCamp, d = this.debut(c), noms = trancheesDeDepart().filter((t) => t.camp === c).map((t) => t.nom), lignes = [...this.terrain.tranchees.values()].filter((t) => t.camp === c).filter((_, i) => noms[i].endsWith('ligne')); let k = 0;
      const parts = lignes.length > 2 ? [0.5, 0.32] : [0.74];      // la dernière ligne prend le reste
      const poser = (t, nb, marge) => {
        nb = Math.min(nb, t.ech.length - 2 * marge);
        for (let i = 0; i < nb; i++, k++) {
          const [x, y] = t.ech[marge + Math.floor((i + 0.5) * (t.ech.length - 2 * marge) / nb)], j = d + k;
          this.x[j] = x + (this.alea() - 0.5) * 0.6; this.y[j] = y + (this.alea() - 0.5) * 0.6; this.prendrePlace(j, 3);
        }
      };
      lignes.forEach((t, i) => poser(t, i < parts.length ? Math.round(N * parts[i]) : N - k, i ? 4 : 6));
      // S'il en reste, ils attendent en rangs autour du poste, derrière la seconde ligne : jamais deux hommes au même endroit.
      const p = POSTES[c], a = this.avant(c), large = Math.max(40, Math.ceil((N - k) / 11)), t = this.terrain;
      for (let r = 0, q = 0; k < N; q++) {
        if (q >= large) { q = 0; r++; }
        const x = borner(p.x, large * 1.2 + 4, LARGEUR - large * 1.2 - 4) + (q - (large - 1) / 2) * 2.4, y = p.y - a * (19 - r * 2.2); if (r > 40) throw new Error('Trop de soldats pour ce secteur');
        if (y < 3 || y > HAUTEUR - 3 || Math.hypot(x - p.x, y - p.y) < 8 || t.profondeur(x, y) > 0.1 || t.fil[t.case(x, y)] || t.mur[t.case(x, y)]) continue;
        this.x[d + k] = x; this.y[d + k] = y; k++;
      }
      for (let j = d; j < d + N; j++) { this.cap[j] = c === 0 ? -Math.PI / 2 : Math.PI / 2; this.butX[j] = this.x[j]; this.butY[j] = this.y[j]; this.recharge[j] = this.alea() * 3; }
    }
  }

  // --- entrée : chaque ordre est un message --------------------------------------------

  /** Traite le message d'un camp. Renvoie { ok } ou { erreur }. */
  recevoir(camp, message) {
    if (this.fin) return { erreur: 'La bataille est finie.' };
    return recevoirOrdre(this, camp, message);
  }

  // --- un pas de calcul -------------------------------------------------------------------

  avancer() {
    if (this.fin) return;
    this.tick++; this.temps = this.tick * R.DT;
    this.#indexer();
    const phase = this.tick % 5;
    if (this.tick % 10 === 0) this.#regarder(0);
    if (this.tick % 10 === 5) this.#regarder(1);
    if (phase === 1) suivreMissions(this);
    if (phase === 2) this.#positions();
    this.#tracer();
    for (let i = 0; i < this.n; i++) if (this.etat[i] !== ETAT.mort) { this.bouge[i] = 0; penser(this, i); }
    this.#creuser();
    this.#mines();
    this.#postes();
    if (this.temps >= this.duree && !this.fin) this.#finDuTemps();
  }

  #indexer() {
    this.tete.fill(-1);
    for (let i = 0; i < this.n; i++) {
      if (this.etat[i] === ETAT.mort) continue;
      const k = ((this.y[i] / PAS_H) | 0) * HX + ((this.x[i] / PAS_H) | 0); this.suivant[i] = this.tete[k]; this.tete[k] = i;
    }
  }

  /** Les soldats vivants à moins de r mètres. */
  voisins(x, y, r, f) {
    const i0 = Math.max(0, ((x - r) / PAS_H) | 0), i1 = Math.min(HX - 1, ((x + r) / PAS_H) | 0), j0 = Math.max(0, ((y - r) / PAS_H) | 0), j1 = Math.min(HY - 1, ((y + r) / PAS_H) | 0), r2 = r * r;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let k = this.tete[j * HX + i]; k !== -1; k = this.suivant[k]) {
      const dx = this.x[k] - x, dy = this.y[k] - y, d2 = dx * dx + dy * dy;
      if (d2 <= r2 && this.etat[k] !== ETAT.mort) f(k, Math.sqrt(d2));
    }
  }

  // --- voir -------------------------------------------------------------------------------

  /** Hauteur des yeux, ou de ce qui dépasse d'un soldat. */
  haut(i) {
    const x = this.x[i], y = this.y[i], h = this.terrain.hauteur(x, y), p = this.terrain.profondeur(x, y);
    if (p > 0.7) return h + (this.etat[i] === ETAT.cache ? 0.05 : 0.5);
    const bas = this.pose[i] === R.POSE.accroupi || this.pose[i] === R.POSE.viseBas || this.pose[i] === R.POSE.furtif || this.pose[i] === R.POSE.genou;
    return h - p + (bas ? 1.0 : 1.6);
  }

  /** g : 0 masqué, 1 vu de loin, 2 vu de près ou d'un observatoire. */
  estVu(i, g) {
    if (g !== 1) return g === 2;
    if (this.terrain.profondeur(this.x[i], this.y[i]) > 0.9) return false;         // au fond d'une tranchée
    const discret = this.etat[i] === ETAT.cache || (this.mission[i] && this.mission[i].furtif);
    return !(discret && (!this.bouge[i] || this.terrain.abri(this.x[i], this.y[i]) > 0.35));
  }

  #regarder(c) {
    const v = this.vision[c], a = this.debut(c), b = this.debut(1 - c); v.commencer();
    for (let i = a; i < a + this.parCamp; i++) if (this.etat[i] !== ETAT.mort) v.guetteur(this.x[i], this.y[i], this.haut(i) + 0.15);
    this.positions.forEach((p) => { if (p.tenu === c) v.guetteur(p.x, p.y, this.terrain.hauteur(p.x, p.y) + (p.type === 1 ? 7 : 11), R.POSITION.vue[p.type], R.POSITION.vue[p.type]); });
    for (let i = b; i < b + this.parCamp; i++) {
      if (this.etat[i] === ETAT.mort) { this.vu[i] = 0; continue; }
      this.vu[i] = this.vuJusqua[i] > this.tick || this.estVu(i, v.voit(this.x[i], this.y[i])) ? 1 : 0;
    }
    for (const t of this.terrain.tranchees.values()) {
      if (t.camp === c || t.depart) continue;
      t.ech.forEach(([x, y], i) => { if (t.prof[i] > t.connu[c][i] && v.voit(x, y)) { t.connu[c][i] = t.prof[i]; t.change = true; } });
    }
    for (const m of this.mines) if (m.camp !== c && !m.reperee) for (let i = a; i < a + this.parCamp; i++) {
      if (this.etat[i] === ETAT.mort || Math.abs(this.x[i] - m.x) > R.PIEGER.detecte || Math.hypot(this.x[i] - m.x, this.y[i] - m.y) > R.PIEGER.detecte) continue;
      if ((this.mission[i] && this.mission[i].furtif) || !this.bouge[i]) { m.reperee = true; break; }
    }
  }

  // --- se déplacer ---------------------------------------------------------------------------

  liberer(i) { if (this.place[i] >= 0) { this.places.par[this.place[i]] = -1; this.place[i] = -1; } }
  occuper(i, k) { this.liberer(i); this.places.par[k] = i; this.place[i] = k; }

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
    this.discret[i] = couvert ? 1 : 0; this.vers[i] = vers; [x, y] = this.chemins.degager(x, y);
    this.butX[i] = borner(x, 1, LARGEUR - 1); this.butY[i] = borner(y, 1, HAUTEUR - 1); this.arrive[i] = 0; this.chemin[i] = null; this.etape[i] = 0; this.lent[i] = 0;
    const d = Math.hypot(this.butX[i] - this.x[i], this.butY[i] - this.y[i]);
    if (d <= 3 ? this.chemins.mure(this.x[i], this.y[i], this.butX[i], this.butY[i]) : (couvert || !this.chemins.libre(this.x[i], this.y[i], this.butX[i], this.butY[i]))) this.attente.push([i, couvert, this.butX[i], this.butY[i], breche, vers]);
  }

  /** Même but, nouveau chemin : une brèche vient de s'ouvrir. */
  parLaBreche(i) { this.versPoint(i, this.butX[i], this.butY[i], !!this.discret[i], true, this.vers[i]); }

  #tracer() {                                  // les chemins se calculent petit à petit
    this.chemins.explore = 0; let k = 0;
    for (; k < this.attente.length && this.chemins.explore < 26000; k++) {
      const [i, couvert, x, y, breche, vers] = this.attente[k];
      if (this.etat[i] === ETAT.mort || this.butX[i] !== x || this.butY[i] !== y) continue;
      this.chemin[i] = this.chemins.chercher(this.x[i], this.y[i], x, y, { couvert, breche, vers, file: i % 2 ? 1 : -1 }); this.etape[i] = 0;
    }
    if (k) this.attente.splice(0, k);
  }

  /** Le prochain point à atteindre : une étape du chemin, ou le but. */
  prochain(i) {
    const c = this.chemin[i]; if (!c) return [this.butX[i], this.butY[i]];
    for (let e = this.etape[i]; e < c.length - 2; this.etape[i] = e += 2) {      // on coupe le virage, sauf s'il fait passer dans les fils
      const dx = this.x[i] - c[e], dy = this.y[i] - c[e + 1], d = Math.hypot(dx, dy);
      if (this.discret[i]) { if (d < 0.6 || (d < 2.2 && dx * (c[e + 2] - c[e]) + dy * (c[e + 3] - c[e + 1]) > 0 && !this.chemins.mure(this.x[i], this.y[i], c[e + 2], c[e + 3]))) continue; break; }      // en tranchée : au point, ou dépassé, sans sauter une porte
      if (d > 1.4 || (d > 0.5 && !this.chemins.libre(this.x[i], this.y[i], c[e + 2], c[e + 3]))) break;
    }
    return [c[this.etape[i]], c[this.etape[i] + 1]];
  }

  /** Coupe un barbelé et rouvre le passage. */
  ouvrir(n) { const f = this.terrain.barbeles[n]; this.terrain.couper(n); this.chemins.actualiser(f.x - 3, f.y - 3, f.x + 3, f.y + 3); }

  /** Avance d'un pas vers le but, ou vers (tx, ty). */
  marcher(i, vitesse, tx, ty) {
    let but = tx === undefined, x = this.x[i], y = this.y[i]; const c = this.chemin[i], t = this.terrain;
    if (but) {
      if (this.arrive[i]) return;
      [tx, ty] = this.prochain(i); but = !c || this.etape[i] >= c.length - 2;
    }
    let dx = tx - x, dy = ty - y; const d = Math.hypot(dx, dy);
    if (but && d < 0.35) { this.arrive[i] = 1; return; }
    if (d < 1e-3) return;
    dx /= d; dy /= d;
    let ex = 0, ey = 0;                        // on ne se marche pas dessus
    this.voisins(x, y, 1.15, (k, dk) => { if (k !== i) { const f = (1.15 - dk) / 1.15, m = dk || 1e-3; ex += (x - this.x[k] + (dk ? 0 : (i - k) * 1e-3)) / m * f; ey += (y - this.y[k]) / m * f; } });
    let v = vitesse; const ici = t.case(x, y);
    if (t.fil[ici]) v *= R.FREIN_BARBELES;
    const h0 = t.hauteur(x, y), p0 = t.profondeur(x, y), a = x + dx * 0.6, b = y + dy * 0.6, p1 = t.profondeur(a, b);
    if (Math.abs(p1 - p0) > 0.5) v *= R.FREIN_PAROI;
    v *= borner(1 - (t.hauteur(a, b) - h0) * 0.7, 0.45, 1.1);
    const pas = Math.min(v * R.DT, d), px = dx * pas + ex * 0.10, py = dy * pas + ey * 0.10;
    let nx = borner(x + px, 1, LARGEUR - 1), ny = borner(y + py, 1, HAUTEUR - 1);
    if (t.mur[t.case(nx, ny)] && !t.mur[ici]) { if (!t.mur[t.case(nx, y)]) ny = y; else if (!t.mur[t.case(x, ny)]) nx = x; else { nx = x; ny = y; } }
    const fait = Math.hypot(nx - x, ny - y);
    this.x[i] = nx; this.y[i] = ny; this.bouge[i] = 1;
    let e = Math.atan2(dy, dx) - this.cap[i]; e = Math.atan2(Math.sin(e), Math.cos(e)); this.cap[i] += e * 0.4;
    // Coincé : on cherche un autre chemin, puis on se contente de l'endroit.
    this.lent[i] = fait < vitesse * R.DT * 0.08 ? this.lent[i] + R.DT : Math.max(0, this.lent[i] - R.DT);
    if (this.lent[i] > 3 && tx === (c ? tx : this.butX[i])) { this.lent[i] = 0; if (d < 3) this.arrive[i] = 1; else this.attente.push([i, false, this.butX[i], this.butY[i]]); }
  }

  tourner(i, x, y) { let e = Math.atan2(y - this.y[i], x - this.x[i]) - this.cap[i]; e = Math.atan2(Math.sin(e), Math.cos(e)); this.cap[i] += e * 0.35; }

  // --- blessures ---------------------------------------------------------------------------------

  blesser(i, degats) {
    this.vie[i] -= degats; this.stress[i] = Math.min(100, this.stress[i] + R.STRESS.blesse); this.calme[i] = 0;
    if (this.vie[i] <= 0) this.mourir(i);
  }

  mourir(i) {
    if (this.etat[i] === ETAT.mort) return;
    const c = this.camp(i); quitterMission(this, i); this.liberer(i);
    this.etat[i] = ETAT.mort; this.pose[i] = R.POSE.mort; this.vie[i] = 0; this.cible[i] = -1; this.pertes[c]++;
    this.evenements.push({ e: 'mort', i, x: this.x[i], y: this.y[i] });
    if (this.pertes[c] >= this.parCamp) this.terminer(1 - c, 'aneanti');
  }

  // --- creuser ---------------------------------------------------------------------------------------

  ajouterTranchee(camp, points, large) {
    const id = this.prochaineTranchee++, n = points.length, t = this.terrain.ajouterTranchee({ id, camp, large, ech: points, prof: new Uint8Array(n) });
    t.travail = new Float32Array(n); t.connu = [new Uint8Array(n), new Uint8Array(n)]; t.aPlace = new Uint8Array(n); t.prevue = true; t.change = true;
    return t;
  }

  #creuser() {
    for (const m of this.missions.values()) {
      const t = m.tranchee;
      if (!t || !t.prevue) continue;
      let force = 0;
      for (const i of m.membres) if (this.etat[i] === ETAT.creuse && m.poste && m.poste.has(i)) {
        const k = m.poste.get(i), [x, y] = t.ech[k];
        if (Math.hypot(this.x[i] - x, this.y[i] - y) < 2.2) this.#piocher(t, k, R.CREUSER * R.DT, m), force++;
      }
      m.force = force;
    }
    if (this.tick % 5 !== 3) return;
    for (const t of this.terrain.tranchees.values()) {
      if (!t.sale) continue;
      t.sale = false; const prof = Uint8Array.from(t.travail, (v) => Math.round(v * 255)), r = this.terrain.creuser(t.id, prof);
      if (r) { for (const n of this.terrain.filsDeterres(r)) this.terrain.couper(n); this.chemins.actualiser(r[0] - 4, r[1] - 4, r[2] + 4, r[3] + 4); }      // creuser sous des barbelés les emporte
      t.connu[t.camp] = t.prof; t.change = true;
      t.travail.forEach((v, i) => { if (v >= 0.6 && !t.aPlace[i]) { t.aPlace[i] = 1; this.places.tranchee(t, i); } });
    }
  }

  #piocher(t, k, travail, m) {
    for (let e = 0; e < t.ech.length && travail > 1e-6; e++) {     // le surplus va au point voisin
      for (const j of e ? [k + e, k - e] : [k]) {
        if (j < 0 || j >= t.ech.length || t.travail[j] >= 1) continue;
        const f = Math.min(travail, 1 - t.travail[j]); t.travail[j] += f; travail -= f; t.sale = true; this.creuse[t.camp] += f;
        if (travail <= 1e-6) return;
      }
    }
  }

  // --- mines ---------------------------------------------------------------------------------------------

  poserMine(camp, x, y) { this.mines.push({ id: this.prochaineMine++, camp, x, y, reperee: false }); this.minesChangent = true; }

  #mines() {
    if (!this.mines.length) return;
    this.mines = this.mines.filter((m) => {
      let boum = false;
      this.voisins(m.x, m.y, R.PIEGER.declenche, (i) => { if (this.camp(i) !== m.camp) boum = true; });
      if (!boum) return true;
      this.minesChangent = true; this.evenements.push({ e: 'mine', x: m.x, y: m.y });
      const touches = []; this.voisins(m.x, m.y, R.PIEGER.rayon, (i, d) => touches.push([i, d]));
      for (const [i, d] of touches) this.blesser(i, 135 * (1 - d / (R.PIEGER.rayon * 1.25)));
      this.voisins(m.x, m.y, 9, (i) => { this.stress[i] = Math.min(100, this.stress[i] + 45); });
      this.alerter(m.camp, 'mine', 'Une mine a sauté', m.x, m.y);
      return false;
    });
  }

  // --- positions, postes, fin --------------------------------------------------------------------------------

  #compter(x, y, r) { const n = [0, 0]; this.voisins(x, y, r, (i) => { if (this.etat[i] !== ETAT.fuite) n[this.camp(i)]++; }); return n; }

  #positions() {
    this.positions.forEach((p) => {
      const n = this.#compter(p.x, p.y, p.rayon), fort = n[0] >= n[1] ? 0 : 1, avant = p.tenu; p.presents = n;
      if (n[fort] >= R.POSITION.minimum && n[fort] >= n[1 - fort] * 1.5) p.progres = borner(p.progres + (fort === 0 ? 1 : -1) * 0.5 / R.POSITION.prise, -1, 1);
      else if (n[0] + n[1] === 0) p.progres -= Math.sign(p.progres) * Math.min(Math.abs(p.progres), 0.5 / R.POSITION.abandon);
      if (p.progres >= 1) p.tenu = 0; else if (p.progres <= -1) p.tenu = 1; else if ((p.tenu === 0 && p.progres <= 0) || (p.tenu === 1 && p.progres >= 0)) p.tenu = -1;
      if (p.tenu === avant) return;
      if (p.tenu >= 0) this.alerter(p.tenu, 'prise' + p.nom, `${p.nom} : la position est à toi`, p.x, p.y);
      if (avant >= 0) this.alerter(avant, 'perte' + p.nom, `${p.nom} : la position est perdue`, p.x, p.y);
    });
    for (const c of [0, 1]) {
      const p = POSTES[c], pres = this.#compter(p.x, p.y, 26);
      if (pres[1 - c] > 0) this.alerter(c, 'poste', 'Ton poste est menacé', p.x, p.y);
    }
  }

  #postes() {
    for (const c of [0, 1]) {
      const p = POSTES[c], n = this.#compter(p.x, p.y, R.POSTE.rayon), a = n[1 - c], d = n[c];
      if (a > 0 && a > d * 1.5) this.prise[c] += R.DT * Math.min(a, R.POSTE.equipe) / R.POSTE.equipe;
      else if (this.prise[c] > 0) this.prise[c] = Math.max(0, this.prise[c] - R.DT * (d > 0 ? 1 : 0.4));
      if (this.prise[c] >= R.POSTE.prise) return this.terminer(1 - c, 'poste');
    }
  }

  /** Part du terrain tenue par chaque camp, en pour cent : chaque carré revient au soldat le plus proche. */
  terrainTenu() {
    let a = 0, total = 0; const v = []; for (let i = 0; i < this.n; i++) if (this.vivant(i)) v.push(i);
    for (let y = 5; y < HAUTEUR; y += 9) for (let x = 5; x < LARGEUR; x += 9) {
      let m = Infinity, c = 0; for (const i of v) { const dx = this.x[i] - x, dy = this.y[i] - y, d = dx * dx + dy * dy; if (d < m) { m = d; c = this.camp(i); } }
      total++; if (c === 0) a++;
    }
    return [a / total * 100, 100 - a / total * 100];
  }

  debout() { return [this.parCamp - this.pertes[0], this.parCamp - this.pertes[1]]; }

  #finDuTemps() {
    const t = this.terrainTenu(), d = this.debout();
    this.terminer(Math.abs(t[0] - t[1]) > 0.5 ? (t[0] > t[1] ? 0 : 1) : d[0] >= d[1] ? 0 : 1, 'temps');
  }

  terminer(gagnant, raison) {
    if (this.fin) return;
    this.fin = { gagnant, raison, temps: this.temps, debout: this.debout(), total: this.parCamp, creuse: this.creuse.map(Math.round), terrain: this.terrainTenu() };
    this.evenements.push({ e: 'fin', ...this.fin });
  }

  /** Une alerte par sujet toutes les 15 secondes au plus. */
  alerter(camp, sujet, texte, x, y) {
    const cle = camp + sujet, avant = this.alertes.get(cle) ?? -999;
    if (this.temps - avant < 15) return;
    this.alertes.set(cle, this.temps); this.evenements.push({ e: 'alerte', camp, texte, x, y });
  }
}
