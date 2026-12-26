// Les places : un point de craie au sol, là où chaque soldat choisi va se poster.

import * as THREE from 'three';

const TAILLE = 0.52,
  POP = 0.28;

function dessinerPoint() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 32);
  g.fillStyle = 'rgba(8, 20, 42, .55)';
  g.beginPath();
  g.arc(0, 0, 31, 0, 7);
  g.fill();
  g.fillStyle = '#9ccaff';
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * 6.283,
      r = 22 + Math.sin(a * 5) * 1.1 + Math.sin(a * 9 + 1) * 0.8;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.fill();
  g.fillStyle = '#eaf4ff';
  g.beginPath();
  g.arc(0, 0, 8.5, 0, 7);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

export class Reperes {
  constructor(terrain, max) {
    this.terrain = terrain;
    this.max = max;
    this.vus = new Map();
    this.temps = 0;
    this.groupe = new THREE.Group();
    const g = new THREE.CircleGeometry(TAILLE, 20);
    g.rotateX(-Math.PI / 2);
    this.image = dessinerPoint();
    const faire = (plus, ordre) => {
      const m = new THREE.InstancedMesh(
        g,
        new THREE.MeshBasicMaterial({
          map: this.image,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -6,
          polygonOffsetUnits: -12,
          ...plus,
        }),
        max,
      );
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.renderOrder = ordre;
      m.count = 0;
      this.groupe.add(m);
      return m;
    };
    // Deux dessins : le point lui-même, et son fantôme, visible à travers la paroi d'une tranchée.
    this.net = faire({}, 3);
    this.fantome = faire({ depthTest: false, opacity: 0.38 }, 2.9);
    this.o = [
      new THREE.Matrix4(),
      new THREE.Vector3(),
      new THREE.Quaternion(),
      new THREE.Vector3(),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
    ];
  }

  /** places : liste de [soldat, x, y]. Un nouveau point apparaît d'un petit bond, sauf s'ils sont `fixes`. */
  afficher(places, dt, fixes = false) {
    this.temps += dt;
    const [m, p, q, e, haut, n] = this.o,
      T = this.terrain,
      garde = new Set();
    let k = 0;
    for (const [i, x, y] of places) {
      if (k >= this.max) break;
      const cle = `${i}:${x}:${y}`;
      garde.add(cle);
      const t = (this.vus.get(cle) ?? 0) + dt;
      this.vus.set(cle, t);
      const u = Math.min(1, t / POP),
        s = fixes ? 1 : u < 1 ? 1.35 * u * (2 - u) - 0.35 * u * u : 1 + Math.sin(this.temps * 3.2 + i) * 0.05,
        d = 0.5,
        cl = (v) => Math.max(-0.5, Math.min(0.5, v));
      n.set(cl(T.sol(x - d, y) - T.sol(x + d, y)), 1, cl(T.sol(x, y - d) - T.sol(x, y + d))).normalize();
      q.setFromUnitVectors(haut, n);
      p.set(x, T.sol(x, y) + 0.12, y);
      m.compose(p, q, e.setScalar(Math.max(0.01, s)));
      this.net.setMatrixAt(k, m);
      this.fantome.setMatrixAt(k++, m);
    }
    for (const c of this.vus.keys()) if (!garde.has(c)) this.vus.delete(c);
    for (const r of [this.net, this.fantome]) {
      r.count = k;
      if (k) r.instanceMatrix.needsUpdate = true;
    }
  }
}
