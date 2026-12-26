// L'interface de bataille en 3D, dessinée par-dessus le terrain : plaques de pierre gravées, montre
// dont l'aiguille tourne, outils de la roue. Unité : le point du cadre.

import * as THREE from 'three';
import { geometrie, matiereObjet } from '../affichage/ressources.js';
import { TITRE, TEXTE } from '../affichage/gravure.js';

const TOUR = 20; // un tour de cadran vaut 20 minutes
const POSE = {
  boussole: [38, 0, 0],
  baionnette: [25, -40, 10],
  casque: [34, 8, -2],
  pelle: [21, -40, 9],
  barbeles: [38, 0, 0],
  cisaille: [20, 14, -6],
};

export class Tableau {
  constructor(moteur) {
    this.moteur = moteur;
    this.scene = new THREE.Scene();
    this.scene.environment = moteur.environnement;
    this.scene.environmentIntensity = 0.8;
    this.c = new THREE.OrthographicCamera(0, 1, 0, -1, -900, 900);
    this.g = new Map();
    this.outils = new Map();
    this.temps = 0;
    const s = new THREE.DirectionalLight(0xffe6c2, 3.6);
    s.position.set(-0.7, 0.9, 1);
    this.scene.add(s, new THREE.HemisphereLight(0xcfdaea, 0x6a563c, 0.7));
    this.a = this.#plaque();
    this.b = this.#plaque();
    const m = (this.montre = new THREE.Group());
    m.add(this.#objet('montre'));
    this.scene.add(m);
    const bleu = new THREE.MeshBasicMaterial({
        color: 0x1f5fb4,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
      noir = new THREE.MeshStandardMaterial({ color: 0x17120c, roughness: 0.35, metalness: 0.4 });
    this.secteur = new THREE.Mesh(new THREE.CircleGeometry(0.38, 60, 0, 0.001), bleu);
    this.secteur.position.z = 0.075;
    this.plein = new THREE.Mesh(new THREE.CircleGeometry(0.38, 60), bleu.clone());
    this.plein.material.opacity = 0.35;
    this.plein.position.z = 0.07;
    this.plein.visible = false;
    const f = new THREE.Shape();
    f.moveTo(-0.03, -0.14);
    f.lineTo(0.03, -0.14);
    f.lineTo(0.018, 0.5);
    f.lineTo(0, 0.68);
    f.lineTo(-0.018, 0.5);
    this.aiguille = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: 0.015, bevelEnabled: false }), noir);
    this.aiguille.position.z = 0.085;
    const axe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), noir);
    axe.position.z = 0.09;
    axe.scale.z = 0.5;
    m.add(this.secteur, this.plein, this.aiguille, axe);
    // Un voile sombre derrière chaque outil : il se lit sur n'importe quel terrain.
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const q = c.getContext('2d'),
      d = q.createRadialGradient(64, 64, 12, 64, 64, 64);
    d.addColorStop(0, 'rgba(14,9,4,.72)');
    d.addColorStop(0.45, 'rgba(14,9,4,.46)');
    d.addColorStop(1, 'rgba(14,9,4,0)');
    q.fillStyle = d;
    q.fillRect(0, 0, 128, 128);
    this.ombre = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    for (const p of [this.a, this.b]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 2.0), this.ombre);
      f.position.set(0.1, -0.14, -0.4);
      f.renderOrder = -2;
      p.g.add(f);
    }
  }

  #objet(nom) {
    const { T, M } = this.moteur;
    if (!this.g.has(nom)) {
      const g = geometrie(M.accessoires[nom]);
      g.clearGroups();
      this.g.set(nom, [g, matiereObjet(T, nom, { envMapIntensity: 1.6 })]);
    }
    return new THREE.Mesh(...this.g.get(nom));
  }

  #plaque() {
    const g = new THREE.Group(),
      p = this.#objet('plaque'),
      c = document.createElement('canvas');
    c.width = 1120;
    c.height = 368;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(3.5, 1.15),
      new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    );
    m.position.z = 0.26;
    m.renderOrder = 3;
    g.add(p, m);
    this.scene.add(g);
    return { g, c, t, texte: '' };
  }

  /** l : [texte, x, taille, genre] ; grave en sombre, avec un reflet clair dessous. */
  #graver(p, l) {
    const cle = JSON.stringify(l);
    if (p.texte === cle) return;
    p.texte = cle;
    const g = p.c.getContext('2d');
    g.clearRect(0, 0, 1120, 368);
    g.textBaseline = 'alphabetic';
    let x = 0;
    for (const [s, px, y, t, coul, titre] of l) {
      g.font = titre ? `400 ${t * 3.2}px ${TITRE}` : `600 ${t * 3.2}px ${TEXTE}`;
      if (px !== null) x = px * 3.2;
      const w = g.measureText(s).width;
      g.fillStyle = 'rgba(255,246,220,.62)';
      g.fillText(s, x + 1, y * 3.2 + 3.6);
      g.fillStyle = coul;
      g.fillText(s, x, y * 3.2);
      x += w + (titre ? 24 : 62);
    }
    p.t.needsUpdate = true;
  }

  afficher({ temps, debout, reperes, ennemi, etroit }) {
    const h = `${String(Math.floor(temps / 60)).padStart(2, '0')}:${String(Math.floor(temps) % 60).padStart(2, '0')}`,
      N = '#1b150d',
      D = '#2d251a';
    this.etroit = etroit;
    this.#graver(this.a, etroit ? [[h, 138, 74, 50, N, 1]] : [[h, 146, 74, 52, N, 1]]);
    this.#graver(this.b, [
      [String(debout), 32, 72, 46, '#0a2b63', 1],
      [debout > 1 ? 'soldats' : 'soldat', null, 70, 16, D, 0],
      [String(reperes), null, 72, 46, ennemi, 1],
      [reperes > 1 ? 'repérés' : 'repéré', null, 70, 16, D, 0],
    ]);
    const m = temps / 60,
      a = ((m % TOUR) / TOUR) * Math.PI * 2;
    this.aiguille.rotation.z = -a;
    this.plein.visible = m >= TOUR;
    const s = Math.round(a * 60);
    if (s !== this.s) {
      this.s = s;
      this.secteur.geometry.dispose();
      this.secteur.geometry = new THREE.CircleGeometry(0.38, 60, Math.PI / 2 - a, Math.max(0.001, a));
    }
  }

  animer(dt, l, h, outils) {
    this.temps += dt;
    this.c.left = 0;
    this.c.right = l;
    this.c.top = 0;
    this.c.bottom = -h;
    this.c.updateProjectionMatrix();
    const e = this.etroit ? 0.7 : 1,
      t = this.temps;
    this.a.g.position.set(206 * e, -74 * e, 0);
    this.b.g.position.set(l - 206 * e, -74 * e, 0);
    for (const p of [this.a, this.b]) {
      p.g.scale.setScalar(107 * e);
      p.g.rotation.set(Math.sin(t * 0.5) * 0.015, Math.sin(t * 0.37) * 0.02, 0);
    }
    this.montre.position.set(86 * e, -80 * e, 90);
    this.montre.scale.setScalar(57 * e);
    this.montre.rotation.set(-0.05, 0.1 + Math.sin(t * 0.6) * 0.05, Math.sin(t * 0.8) * 0.025);
    const vus = new Set();
    for (const o of outils) {
      vus.add(o.nom);
      let q = this.outils.get(o.nom);
      if (!q) {
        const g = new THREE.Group(),
          m = this.#objet(o.objet),
          f = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.ombre);
        f.renderOrder = -1;
        g.add(m);
        this.scene.add(g, f);
        q = { g, m, f, a: 0, n: 0 };
        this.outils.set(o.nom, q);
      }
      const [k, r, dx] = POSE[o.objet];
      q.n = Math.min(1, q.n + dt * 7);
      q.a += ((o.choisi ? 1 : 0) - q.a) * (1 - Math.exp(-dt * 14));
      const n = 1 - (1 - q.n) ** 3;
      q.g.position.set(o.x + dx, -o.y, 260 + q.a * 60);
      q.g.scale.setScalar(k * (0.55 + 0.45 * n) * (1 + 0.32 * q.a));
      q.g.rotation.set(
        -0.16 - 0.1 * q.a,
        -0.22 + Math.sin(t * 2.2 + o.x) * 0.06 + q.a * Math.sin(t * 4.5) * 0.34,
        (r * Math.PI) / 180,
      );
      q.f.position.set(o.x, -o.y - 8, 100);
      q.f.scale.setScalar(150 * n);
    }
    for (const [n, q] of this.outils)
      if (!vus.has(n)) {
        this.scene.remove(q.g, q.f);
        q.f.geometry.dispose();
        this.outils.delete(n);
      }
  }
  dessiner() {
    this.moteur.dessiner(this.scene, this.c);
  }
  liberer() {
    for (const p of [this.a, this.b]) p.t.dispose();
    this.ombre.map.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
    for (const [g, m] of this.g.values()) {
      g.dispose();
      m.dispose();
    }
    this.scene.clear();
  }
}
