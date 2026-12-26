// Le champ de bataille : lumière, ciel, sol, décor, soldats, effets.

import * as THREE from 'three';
import { creerCiel, SOLEIL } from './moteur.js';
import { Sol } from './sol.js';
import { Soldats } from './soldats.js';
import { Decor } from './decor.js';
import { Effets } from './effets.js';
import { Reperes } from './reperes.js';
import { Camera } from './camera.js';
import { Regard } from './regard.js';

const BRUME = 0xa8a59c;
const demi = (fov) => Math.tan((fov * Math.PI) / 360);

export class Scene {
  constructor(moteur, terrain, { parCamp, camp = 0 }) {
    const { T, M, qualite } = moteur;
    this.moteur = moteur;
    this.terrain = terrain;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(BRUME, 0.00245);
    this.scene.environment = moteur.environnement;
    this.scene.environmentIntensity = 0.75;
    this.dome = creerCiel();
    this.scene.add(this.dome);
    this.soleil = new THREE.DirectionalLight(0xffe8cc, 4.4);
    const o = this.soleil.shadow,
      t = { Légère: 1024, Normale: 2048, Belle: 4096 }[qualite] || 2048;
    this.soleil.castShadow = true;
    o.mapSize.set(t, t);
    o.bias = -0.0006;
    o.normalBias = 0.05;
    o.radius = 2;
    o.intensity = 0.9;
    this.scene.add(this.soleil, this.soleil.target, new THREE.HemisphereLight(0xb9c8de, 0x4a4032, 0.85));
    this.camera = new Camera(terrain, camp);
    this.sol = new Sol(terrain, T, qualite);
    this.decor = new Decor(terrain, T, M, qualite);
    this.soldats = new Soldats(parCamp, T, M, qualite);
    this.effets = new Effets(terrain, qualite);
    this.reperes = new Reperes(terrain, parCamp);
    this.regard = new Regard(this.camera, this.soldats, terrain);
    this.scene.add(this.sol.groupe, this.decor.groupe, this.soldats.groupe, this.reperes.groupe, this.effets.groupe);
    this.temps = 0;
  }

  /** l, h : cadre de l'interface, dans lequel la caméra donne ses positions. */
  taille(l, h) {
    this.camera.taille(l, h);
  }

  animer(etat, dt, moi) {
    this.temps += dt;
    this.sol.avancer(dt);
    this.sol.rafraichir(this.temps < 1 ? 99 : 3);
    this.soldats.avancer(etat, this.terrain, this.camera.c, dt, moi);
    this.camera.avancer(dt);
    this.regard.avancer(dt);
    this.sol.fumee.ras.value = this.regard.part;
    this.effets.hauteur(this.moteur.px * 1.6 * (demi(this.camera.fov) / demi(this.camera.c.fov)));
    this.decor.avancer(this.temps, dt);
    this.effets.avancer(dt);
  }

  /** Ce que la caméra regarde ; dans les yeux d'un soldat, ce qu'il a devant lui. */
  #ombre() {
    const v = this.camera.v,
      f = {
        x: v.x - Math.sin(v.tour) * v.d * 0.12,
        y: v.y - Math.cos(v.tour) * v.d * 0.12,
        h: v.h,
        r: Math.min(150, 16 + v.d * 0.88),
      };
    if (!this.regard.actif) return f;
    const o = this.regard.ombre(),
      k = this.regard.part;
    for (const a in f) f[a] += (o[a] - f[a]) * k;
    return f;
  }

  /** L'ombre suit la caméra et se resserre quand on zoome. foyer : { x, y, h, r } pour un cadrage libre. */
  dessiner(foyer) {
    const f = foyer || this.#ombre(),
      s = this.soleil,
      c = s.shadow.camera,
      r = f.r,
      pas = ((r * 2) / s.shadow.mapSize.x) * 4;
    s.target.position.set(Math.round(f.x / pas) * pas, f.h, Math.round(f.y / pas) * pas);
    s.position.copy(s.target.position).addScaledVector(SOLEIL, 170);
    if (Math.abs(c.right - r) > r * 0.04) {
      c.left = c.bottom = -r;
      c.right = c.top = r;
      c.near = 20;
      c.far = 340;
      c.updateProjectionMatrix();
    }
    this.dome.position.copy(this.camera.c.position);
    this.moteur.dessiner(this.scene, this.camera.c);
  }

  /** Rend la mémoire de la carte graphique (les textures sont partagées, on les garde). */
  liberer() {
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
      for (const m of [o.material].flat()) if (m) m.dispose();
    });
    this.soleil.shadow.map?.dispose();
    this.soleil.dispose();
    for (const t of [
      this.sol.carte,
      this.sol.fumee.relief,
      this.sol.fumee.loin,
      this.sol.va,
      this.sol.vb,
      this.soldats.anim.texture,
      this.soldats.socles.material.map,
      this.reperes.image,
    ])
      t?.dispose();
    this.scene.clear();
  }
}
