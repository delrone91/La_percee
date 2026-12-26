// Ce qu'on voit par le trou du mur : une vraie bataille, que deux IA se livrent en direct.

import * as THREE from 'three';
import { Monde } from '../interface/monde.js';
import { CHAMP } from './mur.js';
import { LARGEUR, HAUTEUR } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';

export class Fenetre {
  constructor(moteur, son) {
    this.moteur = moteur;
    this.son = son;
    this.commencer();
  }

  commencer() {
    this.monde?.arreter();
    const graine = 1 + Math.floor(Math.random() * 1e5),
      ia = [
        ['agressive', 'equilibree'],
        ['equilibree', 'agressive'],
        ['agressive', 'agressive'],
      ][graine % 3];
    this.monde = new Monde(this.moteur, {
      partie: { soldats: 100, duree: 12, graine, ia },
      camp: -1,
      spectacle: true,
      avance: 75,
      surMessage: (m) => {
        if (m.fin && !this.fin) {
          this.fin = true;
          setTimeout(() => {
            if (this.monde) {
              this.fin = false;
              this.commencer();
            }
          }, 6000);
        }
      },
      surBruit: (g, x, y) => this.#bruit(g, x, y),
    });
    const S = this.monde.scene;
    S.scene.fog.density = 0.0052;
    S.scene.fog.color.set(0xc3b9a6);
    this.c = S.camera.c;
    S.camera.avancer = () => {};
    // Juste derrière nos barbelés, face à la ferme : c'est là qu'on se bat.
    const T = this.monde.terrain;
    this.p = new THREE.Vector3(204, T.hauteur(204, 184) + 3.3, 184);
    this.cible = new THREE.Vector3(222, T.hauteur(222, 142) + 1.4, 142);
    return this.monde.pret;
  }

  #bruit(g, x, y) {
    if (this.muet) return;
    const d = Math.hypot(x - this.p.x, y - this.p.z) + 34,
      pan = borner((x - this.p.x) / 60 + 0.4, -0.7, 0.9);
    if (g === 'tir') this.son.tir(d, pan);
    else if (g === 'explosion') this.son.explosion(d, pan);
    else if (g === 'acier') this.son.acier(d + 20, pan);
  }

  /** Oriente la caméra pour que le champ de bataille soit cadré dans le trou. (hx, hy) : centre du trou, de -1 à 1. */
  animer(dt, l, h, hx, hy, v, proche = 0) {
    const c = this.c;
    c.fov = CHAMP;
    c.aspect = l / h;
    c.updateProjectionMatrix();
    const t = Math.tan((CHAMP * Math.PI) / 360),
      cible = new THREE.Vector3();
    c.position.copy(this.p).add(cible.set(v.dx * 1.5, v.dy * 1.1, -proche * 9));
    c.position.y = Math.max(
      c.position.y - proche * 1.5,
      this.monde.terrain.hauteur(borner(c.position.x, 0, LARGEUR), borner(c.position.z, 0, HAUTEUR)) + 2.6,
    );
    c.lookAt(this.cible);
    for (let k = 0; k < 4; k++) {
      c.updateMatrixWorld();
      cible.copy(this.cible).project(c);
      c.rotateY((hx - cible.x) * t * c.aspect * 0.9);
      const q = c.quaternion,
        e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      e.x -= (hy - cible.y) * t * 0.9;
      e.z = 0;
      q.setFromEuler(e);
    }
    c.updateMatrixWorld();
    this.monde.animer(dt);
  }
  dessiner() {
    this.monde.scene.dessiner({ x: this.p.x + 9, y: this.p.z - 26, h: this.p.y - 3, r: 48 });
  }
  arreter() {
    this.monde?.arreter();
    this.monde = null;
  }
}
