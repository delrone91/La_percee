// La caméra : en hauteur, inclinable, qui zoome jusqu'à un seul soldat.

import * as THREE from 'three';
import { LARGEUR, HAUTEUR, trancheesDeDepart } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';

export class Camera {
  constructor(terrain, camp = 0) {
    this.terrain = terrain;
    this.c = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 900);
    this.l = 1440;
    this.h = 810;
    const l = trancheesDeDepart().find((t) => t.camp === (camp ? 1 : 0) && t.nom === 'premiere ligne').points;
    this.loin = 185 * Math.sqrt(LARGEUR / 316.8); // un grand secteur se regarde d'un peu plus haut
    this.x = LARGEUR / 2;
    this.y = l[0][1] + (camp ? 4 : -5);
    this.d = 92;
    this.incl = 0.86;
    this.tour = camp ? Math.PI : 0;
    this.v = { x: this.x, y: this.y, d: this.d, incl: this.incl, tour: this.tour, h: terrain.hauteur(this.x, this.y) };
    this.foyer = this.v; // ce que l'on regarde : c'est aussi de là qu'on entend
    this.rayon = new THREE.Raycaster();
    this.avancer(1);
  }
  /** Taille du cadre de l'interface. Une fenêtre étroite élargit le champ pour garder la même vue. */
  taille(l, h) {
    this.l = l;
    this.h = h;
    this.c.aspect = l / h;
    this.fov = this.c.fov = Math.min(62, 34 * Math.max(1, (1.25 / this.c.aspect) ** 0.8));
    this.c.updateProjectionMatrix();
  }
  /** Déplacement relatif à l'écran : dx vers la droite, dy vers le bas. */
  glisser(dx, dy) {
    const c = Math.cos(this.tour),
      s = Math.sin(this.tour);
    this.x = borner(this.x + dx * c + dy * s, 6, LARGEUR - 6);
    this.y = borner(this.y - dx * s + dy * c, 6, HAUTEUR - 2);
  }
  zoomer(f, vers) {
    const avant = this.d;
    this.d = borner(this.d * f, 13, this.loin);
    if (vers && f < 1) {
      const k = 1 - this.d / avant;
      this.x += (vers.x - this.x) * k;
      this.y += (vers.y - this.y) * k;
      this.x = borner(this.x, 6, LARGEUR - 6);
      this.y = borner(this.y, 6, HAUTEUR - 2);
    }
  }
  tourner(dx, dy) {
    this.tour -= dx;
    this.incl = borner(this.incl + dy, 0.3, 1.45);
  }
  allerA(x, y, d) {
    this.x = borner(x, 6, LARGEUR - 6);
    this.y = borner(y, 6, HAUTEUR - 2);
    if (d) this.d = d;
  }
  avancer(dt) {
    const v = this.v,
      k = 1 - Math.exp(-dt * 9);
    for (const a of ['x', 'y', 'd', 'incl', 'tour']) v[a] += (this[a] - v[a]) * k;
    v.h += (this.terrain.hauteur(v.x, v.y) - v.h) * k;
    const r = Math.cos(v.incl) * v.d,
      px = v.x + Math.sin(v.tour) * r,
      pz = v.y + Math.cos(v.tour) * r,
      sol = this.terrain.hauteur(borner(px, 0, LARGEUR), borner(pz, 0, HAUTEUR));
    this.c.position.set(px, Math.max(v.h + Math.sin(v.incl) * v.d, sol + 2.2), pz);
    this.c.lookAt(v.x, v.h + 0.8, v.y);
    this.c.updateMatrixWorld();
  }
  /** Écran (dans le cadre de l'interface) vers terrain. */
  versSol(ex, ey) {
    this.rayon.setFromCamera({ x: (ex / this.l) * 2 - 1, y: 1 - (ey / this.h) * 2 }, this.c);
    const { origin: o, direction: d } = this.rayon.ray;
    let t = 0,
      avant = 0;
    for (let i = 0; i < 400; i++) {
      const x = o.x + d.x * t,
        y = o.z + d.z * t,
        z = o.y + d.y * t,
        dedans = x >= 0 && y >= 0 && x <= LARGEUR && y <= HAUTEUR,
        h = dedans ? this.terrain.sol(x, y) : 0;
      if (z <= h) {
        let a = avant,
          b = t;
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2;
          if (o.y + d.y * m <= this.terrain.sol(borner(o.x + d.x * m, 0, LARGEUR), borner(o.z + d.z * m, 0, HAUTEUR)))
            b = m;
          else a = m;
        }
        return { x: borner(o.x + d.x * b, 0, LARGEUR), y: borner(o.z + d.z * b, 0, HAUTEUR) };
      }
      avant = t;
      t += Math.max(0.4, (z - h) * 0.4);
      if (t > 800) break;
    }
    return null;
  }
  /** Terrain vers écran. z : hauteur au-dessus du sol. */
  versEcran(x, y, z = 0) {
    const p = new THREE.Vector3(x, this.terrain.sol(borner(x, 0, LARGEUR), borner(y, 0, HAUTEUR)) + z, y).project(
      this.c,
    );
    return { x: ((p.x + 1) * this.l) / 2, y: ((1 - p.y) * this.h) / 2, devant: p.z < 1 };
  }
}
