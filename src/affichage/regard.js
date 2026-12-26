// La vue par les yeux d'un soldat. La caméra est accrochée à l'os de sa tête : elle marche, s'accroupit et tombe avec
// lui. Le joueur tourne seulement le regard. Pour y entrer et en sortir, la caméra vole d'un point à l'autre.

import * as THREE from 'three';
import { LARGEUR, HAUTEUR } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';

const CHAMP = 60, // un œil voit large, la vue d'en haut est un téléobjectif
  LOUPE = 0.3, // le plus près où la molette amène
  PRES = 0.05, // on voit son propre fusil, à quelques centimètres
  LOIN = 0.5,
  NUQUE = 1.35, // jusqu'où on lève ou baisse la tête
  GARDE = 0.22, // les yeux restent au moins à cette hauteur du sol
  VOL = 0.75, // durée du vol entre la vue d'en haut et le soldat, en secondes
  SAUT = 0.4, // et d'un soldat à l'autre
  OMBRE = { devant: 22, rayon: 42 }; // la zone où les ombres sont nettes

/** Les gestes où l'on regarde ses mains : de combien la tête se baisse. */
const PENCHE = { creuse: -0.95, genou: -0.9 };

const ecartAngle = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)),
  lisse = (t) => t * t * (3 - 2 * t),
  suivre = (dt, v) => 1 - Math.exp(-dt * v);

export class Regard {
  constructor(camera, soldats, terrain) {
    this.camera = camera;
    this.soldats = soldats;
    this.terrain = terrain;
    this.i = -1; // le soldat dont on a les yeux, ou -1
    this.avant = -1; // celui qu'on vient de quitter
    this.passage = 1; // où en est le vol : 0 au départ, 1 arrivé
    this.duree = VOL;
    this.part = 0; // 0 : vue d'en haut, 1 : dans ses yeux
    this.fige = false; // le regard ne suit plus le corps (pendant qu'on choisit un outil)
    this.depart = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 0 };
    this.p = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.oeil = new THREE.Vector3();
    this.tete = new THREE.Quaternion();
    this.pas = new THREE.Vector3(); // le balancement de la tête, adouci
    this.angles = new THREE.Euler(0, 0, 0, 'YXZ');
    this.#devant();
  }

  get actif() {
    return this.i >= 0;
  }

  /** On regarde droit devant, sans loupe. */
  #devant() {
    this.cote = 0;
    this.haut = -0.04;
    this.loupe = 1;
    this.penche = 0;
    this.chute = 0;
    this.bascule = null; // l'orientation de sa tête pendant qu'il tombe, adoucie
    this.neuf = true;
  }

  #partir(duree) {
    const { c } = this.camera;
    this.depart.p.copy(c.position);
    this.depart.q.copy(c.quaternion);
    this.depart.fov = c.fov;
    this.passage = 0;
    this.duree = duree;
    this.avant = this.i;
  }

  entrer(i) {
    this.#partir(this.actif ? SAUT : VOL);
    this.i = i;
    this.#devant();
    this.soldats.sansReperes = true;
  }

  /** Retour à la vue d'en haut, au-dessus du soldat. */
  sortir() {
    if (!this.actif) return;
    this.#partir(VOL);
    const { camera, soldats, i } = this;
    camera.allerA(soldats.x[i], soldats.y[i]);
    camera.v.x = camera.x;
    camera.v.y = camera.y;
    camera.v.h = this.terrain.hauteur(camera.x, camera.y);
    camera.foyer = camera.v;
    this.i = -1;
    soldats.sansReperes = false;
  }

  /** dx vers la droite, dy vers le bas, en radians. */
  tourner(dx, dy) {
    this.cote -= dx * this.loupe;
    this.haut = borner(this.haut - dy * this.loupe, -NUQUE, NUQUE);
  }
  zoomer(f) {
    this.loupe = borner(this.loupe * f, LOUPE, 1);
  }

  /** À appeler une fois les soldats et la caméra d'en haut placés : elle prend la place des yeux. */
  avancer(dt) {
    if (!this.actif && this.passage >= 1) return;
    const { c } = this.camera,
      { depart } = this;
    this.passage = Math.min(1, this.passage + dt / this.duree);
    const k = lisse(this.passage),
      fini = !this.actif && this.passage >= 1;
    let fov = this.camera.fov;
    if (this.actif) fov = this.#voir(dt);
    else {
      this.p.copy(c.position);
      this.q.copy(c.quaternion);
    }
    this.part = this.actif ? (this.avant < 0 ? k : 1) : 1 - k;
    c.position.lerpVectors(depart.p, this.p, k);
    if (this.passage < 1) c.position.y = Math.max(c.position.y, this.#sol(c.position.x, c.position.z) + GARDE);
    c.quaternion.slerpQuaternions(depart.q, this.q, k);
    c.fov = depart.fov + (fov - depart.fov) * k;
    c.near = fini ? LOIN : PRES;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // Sa tête disparaît seulement quand la caméra est dedans.
    const proche = this.passage < 0.5 ? this.avant : this.i;
    this.soldats.sansTete = -1;
    if (proche >= 0) {
      this.soldats.oeil(proche, this.oeil, this.tete);
      if (this.oeil.distanceTo(c.position) < 0.7) this.soldats.sansTete = proche;
    }
  }

  #sol(x, y) {
    return this.terrain.sol(borner(x, 0, LARGEUR), borner(y, 0, HAUTEUR));
  }

  /** Place this.p et this.q dans ses yeux. Renvoie l'ouverture du champ. */
  #voir(dt) {
    const { soldats: s, i, camera } = this;
    s.oeil(i, this.oeil, this.tete);
    const mort = !!s.tombes[i] || s.geste[i].startsWith('mort');
    this.p.set(s.x[i], s.h[i], s.y[i]);
    this.oeil.sub(this.p);
    if (this.neuf) {
      this.pas.copy(this.oeil);
      this.corps = s.cap[i];
    } else this.pas.lerp(this.oeil, suivre(dt, mort ? 30 : 13));
    if (!mort && !this.fige) this.corps += ecartAngle(s.cap[i], this.corps) * suivre(dt, 5);
    // Collé à une paroi, on recule vers l'axe du corps au lieu de passer la tête dans la terre.
    let u = 1;
    while (u > 0 && this.p.y + this.pas.y < this.#sol(this.p.x + this.pas.x * u, this.p.z + this.pas.z * u) + GARDE)
      u -= 0.25;
    this.p.set(this.p.x + this.pas.x * u, this.p.y + this.pas.y, this.p.z + this.pas.z * u);
    this.p.y = Math.max(this.p.y, this.#sol(this.p.x, this.p.z) + GARDE);
    const tour = -this.corps - Math.PI / 2 + this.cote;
    this.penche += ((PENCHE[s.geste[i]] || 0) - this.penche) * suivre(dt, 3.5);
    this.q.setFromEuler(this.angles.set(borner(this.haut + this.penche, -NUQUE, NUQUE), tour, 0));
    // Touché, il ne regarde plus où il veut : la vue bascule avec sa tête.
    this.chute = mort ? Math.min(1, this.chute + dt / 0.5) : 0;
    if (mort) {
      this.bascule = this.bascule ? this.bascule.slerp(this.tete, suivre(dt, 9)) : this.tete.clone();
      this.q.slerp(this.bascule, lisse(this.chute) * 0.92);
    }
    this.neuf = false;
    camera.foyer = { x: this.p.x, y: this.p.z, h: this.p.y, d: 3, tour };
    // Une fenêtre étroite élargit le champ, comme pour la vue d'en haut.
    return Math.min(78, CHAMP * Math.max(1, (1.25 / camera.c.aspect) ** 0.5)) * this.loupe;
  }

  /** La zone où les ombres doivent être nettes : devant ses yeux. */
  ombre() {
    const { x, y, h, tour } = this.camera.foyer;
    return { x: x - Math.sin(tour) * OMBRE.devant, y: y - Math.cos(tour) * OMBRE.devant, h, r: OMBRE.rayon };
  }
}
