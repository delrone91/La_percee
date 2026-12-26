// Fumée, lueurs, balles, terre projetée.

import * as THREE from 'three';

const NUAGE = (() => {
  let t;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 42; i++) {
      const a = i * 2.4,
        r = Math.sqrt(i / 42) * 34,
        x = 64 + Math.cos(a) * r,
        y = 64 + Math.sin(a) * r,
        q = 14 + ((i * 7) % 13),
        d = g.createRadialGradient(x, y, 0, x, y, q);
      d.addColorStop(0, 'rgba(255,255,255,.17)');
      d.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = d;
      g.fillRect(0, 0, 128, 128);
    }
    return (t = new THREE.CanvasTexture(c));
  };
})();

export class Nuee {
  constructor(n, lumineux) {
    this.n = n;
    this.k = 0;
    this.p = Array.from({ length: n }, () => ({ v: 0 }));
    const g = (this.g = new THREE.BufferGeometry());
    for (const [a, t] of [
      ['position', 3],
      ['couleur', 4],
      ['taille', 1],
    ])
      g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(n * t), t).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: lumineux ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { t: { value: NUAGE() }, e: { value: 600 } },
        vertexShader:
          'attribute vec4 couleur; attribute float taille; uniform float e; varying vec4 c; void main(){ c=couleur; vec4 m=modelViewMatrix*vec4(position,1.); gl_PointSize=min(700.,taille*e/-m.z); gl_Position=projectionMatrix*m; }',
        fragmentShader: `uniform sampler2D t; varying vec4 c; void main(){ float a=texture2D(t,gl_PointCoord).a${lumineux ? '*1.6' : ''}; gl_FragColor=vec4(c.rgb,c.a*a);\n #include <colorspace_fragment>\n }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = lumineux ? 6 : 5;
  }
  ajouter(o) {
    this.p[this.k] = { t: 0, vx: 0, vy: 0, vz: 0, g: 0, frein: 1, ...o };
    this.k = (this.k + 1) % this.n;
  }
  avancer(dt) {
    const p = this.g.attributes.position.array,
      c = this.g.attributes.couleur.array,
      s = this.g.attributes.taille.array;
    this.p.forEach((q, i) => {
      if (!(q.v > 0) || q.t >= q.v) {
        s[i] = 0;
        c[i * 4 + 3] = 0;
        return;
      }
      q.t += dt;
      const u = q.t / q.v,
        f = Math.exp(-dt * q.frein);
      q.vx *= f;
      q.vz *= f;
      q.vy = q.vy * f - q.g * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      p[i * 3] = q.x;
      p[i * 3 + 1] = q.y;
      p[i * 3 + 2] = q.z;
      s[i] = q.s0 + (q.s1 - q.s0) * Math.sqrt(u);
      c[i * 4] = q.c[0];
      c[i * 4 + 1] = q.c[1];
      c[i * 4 + 2] = q.c[2];
      c[i * 4 + 3] = q.a * Math.min(1, u * 12) * (1 - u) ** (q.fin || 1);
    });
    for (const a of Object.values(this.g.attributes)) a.needsUpdate = true;
  }
}

export class Effets {
  constructor(terrain, qualite) {
    this.terrain = terrain;
    this.groupe = new THREE.Group();
    const k = qualite === 'Légère' ? 0.4 : 1;
    this.k = k;
    this.fumee = new Nuee(Math.round(900 * k), false);
    this.feu = new Nuee(260, true);
    this.groupe.add(this.fumee.points, this.feu.points);
    const n = (this.nb = 160),
      g = (this.lignes = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 8), 4));
    const l = new THREE.LineSegments(
      g,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    l.frustumCulled = false;
    this.groupe.add(l);
    this.balles = [];
    this.eclair = new THREE.PointLight(0xffb066, 0, 60, 1.6);
    this.groupe.add(this.eclair);
    // Des fumées lointaines qui montent toujours du champ de bataille.
    this.foyers = [
      [58, 120],
      [262, 96],
      [120, 30],
      [286, 214],
      [196, 150],
      [30, 226],
    ].map(([x, y], i) => ({ x, y, t: i * 0.4 }));
    this.r = Math.random;
  }
  hauteur(h) {
    this.fumee.points.material.uniforms.e.value = this.feu.points.material.uniforms.e.value = h;
  }

  /** eclat : taille de la flamme, réduite pour celui qui tire quand on a ses yeux. */
  tir(x0, y0, x1, y1, touche, dessus = 1.5, eclat = 1) {
    const T = this.terrain,
      R = this.r,
      z1 = T.sol(x1, y1) + (touche ? 1.2 : 0.1);
    if (x0 !== undefined) {
      const d = Math.hypot(x1 - x0, y1 - y0) || 1,
        ux = (x1 - x0) / d,
        uy = (y1 - y0) / d,
        x = x0 + ux * 1.7,
        y = y0 + uy * 1.7,
        z = T.sol(x0, y0) + dessus;
      this.feu.ajouter({ x, y: z, z: y, v: 0.09, s0: 1.7 * eclat, s1: 2.6 * eclat, c: [1, 0.72, 0.36], a: 1 });
      this.feu.ajouter({ x, y: z, z: y, v: 0.06, s0: 0.7 * eclat, s1: 0.9 * eclat, c: [1, 0.95, 0.8], a: 1 });
      for (let i = 0; i < 2; i++)
        this.fumee.ajouter({
          x: x + ux * i * 0.5,
          y: z,
          z: y + uy * i * 0.5,
          vx: ux * 2.2,
          vy: 0.5,
          vz: uy * 2.2,
          frein: 2.6,
          v: 1.3 + R(),
          s0: 0.5,
          s1: 2.6,
          c: [0.8, 0.79, 0.76],
          a: 0.3,
        });
      if (this.balles.length < this.nb)
        this.balles.push({ x, y: z, z: y, x1, y1: z1, z1: y1, t: 0, v: Math.min(0.16, d / 420) + 0.03 });
    }
    if (!touche) {
      for (let i = 0; i < 4; i++)
        this.fumee.ajouter({
          x: x1,
          y: z1,
          z: y1,
          vx: (R() - 0.5) * 1.6,
          vy: 1.6 + R() * 2,
          vz: (R() - 0.5) * 1.6,
          g: 5,
          frein: 1.2,
          v: 0.5 + R() * 0.4,
          s0: 0.25,
          s1: 1.1,
          c: [0.2, 0.155, 0.105],
          a: 0.75,
        });
    } else this.fumee.ajouter({ x: x1, y: z1, z: y1, vy: 0.3, v: 0.5, s0: 0.3, s1: 1.0, c: [0.3, 0.25, 0.2], a: 0.5 });
  }

  explosion(x, y) {
    const z = this.terrain.sol(x, y),
      R = this.r;
    this.eclair.position.set(x, z + 3, y);
    this.eclair.intensity = 900;
    for (let i = 0; i < 5; i++)
      this.feu.ajouter({
        x,
        y: z + 0.6,
        z: y,
        vx: (R() - 0.5) * 6,
        vy: R() * 5,
        vz: (R() - 0.5) * 6,
        frein: 4,
        v: 0.25 + R() * 0.15,
        s0: 2.5,
        s1: 6,
        c: [1, 0.6, 0.25],
        a: 1,
      });
    for (let i = 0; i < 70 * this.k; i++) {
      const a = R() * 6.28,
        f = R();
      this.fumee.ajouter({
        x,
        y: z + 0.2,
        z: y,
        vx: Math.cos(a) * f * 5,
        vy: 7 + R() * 12,
        vz: Math.sin(a) * f * 5,
        g: 14,
        frein: 0.5,
        v: 0.9 + R() * 0.9,
        s0: 0.35,
        s1: 0.9 + R(),
        c: [0.13, 0.1, 0.07],
        a: 1,
      });
    }
    for (let i = 0; i < 26 * this.k; i++) {
      const a = R() * 6.28;
      this.fumee.ajouter({
        x: x + Math.cos(a),
        y: z + 0.6,
        z: y + Math.sin(a),
        vx: Math.cos(a) * R() * 3 + 0.6,
        vy: 1.4 + R() * 3,
        vz: Math.sin(a) * R() * 3,
        frein: 1.1,
        v: 3 + R() * 4,
        s0: 2,
        s1: 9,
        c: [0.3, 0.27, 0.235],
        a: 0.55,
      });
    }
  }

  pelletee(x, y) {
    const z = this.terrain.sol(x, y) + 0.7,
      R = this.r,
      a = R() * 6.28;
    for (let i = 0; i < 4; i++)
      this.fumee.ajouter({
        x,
        y: z,
        z: y,
        vx: Math.cos(a) * 1.8 + R() - 0.5,
        vy: 2.4 + R() * 1.4,
        vz: Math.sin(a) * 1.8 + R() - 0.5,
        g: 9,
        frein: 0.4,
        v: 0.6 + R() * 0.3,
        s0: 0.22,
        s1: 0.55,
        c: [0.17, 0.125, 0.08],
        a: 0.95,
      });
  }
  poussiere(x, y) {
    this.fumee.ajouter({
      x,
      y: this.terrain.sol(x, y) + 0.15,
      z: y,
      vy: 0.3,
      v: 0.9,
      s0: 0.4,
      s1: 1.5,
      c: [0.33, 0.28, 0.215],
      a: 0.22,
    });
  }

  avancer(dt) {
    const R = this.r;
    for (const f of this.foyers) {
      f.t -= dt;
      if (f.t < 0) {
        f.t = 0.32 / this.k;
        const x = f.x + (R() - 0.5) * 2;
        this.fumee.ajouter({
          x,
          y: this.terrain.sol(Math.min(f.x, 316), Math.min(f.y, 273)) + 0.4,
          z: f.y + (R() - 0.5) * 2,
          vx: 0.75 + R() * 0.4,
          vy: 1.5 + R() * 0.8,
          vz: -0.25,
          frein: 0.03,
          v: 13 + R() * 6,
          s0: 1.4,
          s1: 15,
          c: [0.3, 0.285, 0.265],
          a: 0.2,
        });
      }
    }
    this.fumee.avancer(dt);
    this.feu.avancer(dt);
    this.eclair.intensity *= Math.exp(-dt * 12);
    const p = this.lignes.attributes.position.array,
      c = this.lignes.attributes.color.array;
    p.fill(0);
    c.fill(0);
    this.balles = this.balles.filter((b) => (b.t += dt) < b.v);
    this.balles.forEach((b, i) => {
      const u = b.t / b.v,
        w = Math.max(0, u - 0.28),
        L = (k, a, e) => a + (e - a) * k;
      p.set(
        [L(w, b.x, b.x1), L(w, b.y, b.y1), L(w, b.z, b.z1), L(u, b.x, b.x1), L(u, b.y, b.y1), L(u, b.z, b.z1)],
        i * 6,
      );
      c.set([1, 0.8, 0.5, 0, 1, 0.9, 0.7, 0.75], i * 8);
    });
    this.lignes.attributes.position.needsUpdate = this.lignes.attributes.color.needsUpdate = true;
    this.lignes.setDrawRange(0, this.balles.length * 2);
  }
}
