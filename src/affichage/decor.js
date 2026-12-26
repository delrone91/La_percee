// Le décor : tout ce qui habille les tranchées et le no man's land. Placé au hasard, mais toujours pareil.

import * as THREE from 'three';
import {
  AIRE,
  FERMES,
  LARGEUR,
  HAUTEUR,
  POSTES,
  POSITIONS,
  procheSurLigne,
  trancheesDeDepart,
} from '../commun/terrain.js';
import { creerAlea, relief } from '../commun/alea.js';
import { geometrie, voiler } from './ressources.js';

const CAPACITE = 2600; // pièces de chaque sorte pour les tranchées creusées en cours de partie

export class Decor {
  constructor(terrain, T, M, qualite) {
    this.terrain = terrain;
    this.M = M;
    this.groupe = new THREE.Group();
    this.alea = creerAlea(1917);
    this.leger = qualite === 'Légère';
    this.geo = {};
    const mat = (nom, plus = {}) =>
      voiler(
        new THREE.MeshStandardMaterial({
          map: T[nom],
          normalMap: T[nom + '_n'] || null,
          vertexColors: true,
          roughness: 0.92,
          metalness: 0,
          ...plus,
        }),
      );
    this.mat = {
      toile: mat('toile', { color: 0xd9ceb4 }),
      planche: mat('planche', { color: 0xf0e4d2 }),
      bois: mat('bois', { color: 0xe6d9c4 }),
      brique: mat('brique'),
      ecorce: mat('ecorce', { color: 0xcfc6ba }),
      rouille: mat('rouille', { roughness: 0.6, metalness: 0.35, color: 0xb8a898 }),
      terre: mat('terre', { color: 0xe8d6bd }),
      roche: mat('roche'),
    };
    const lignes = trancheesDeDepart(),
      listes = {};
    this.pieces = [];
    // sens : { u, n } pour ce qui longe une tranchée. u : le long, n : vers la paroi.
    this.mettre = (nom, x, h, y, cap = 0, e = 1, incl = 0, sens = null) => {
      const l = (listes[nom] ||= []);
      this.pieces.push({ nom, i: l.length, x, y, ...sens });
      l.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, h, y),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(incl, cap, 0, 'YXZ')),
          new THREE.Vector3(e, e, e),
        ),
      );
    };
    for (const t of lignes) this.#habiller(t);
    this.#champ(lignes);
    this.#batiments();
    for (const [nom, l] of Object.entries(listes)) {
      const m = this.#instancier(nom, l, l.length);
      for (const p of this.pieces) if (p.nom === nom) p.m = m;
    }
    this.#barbeles();
    this.#nouvelles();
    this.#drapeaux();
    this.reviser([0, 0, LARGEUR, HAUTEUR]);
  }

  #geometrie(nom) {
    return (this.geo[nom] ||= geometrie(this.M.decor[nom]));
  }

  #instancier(nom, l, capacite, ombre = true) {
    const g = this.#geometrie(nom),
      m = new THREE.InstancedMesh(
        g,
        g.userData.matieres.map((k) => this.mat[k]),
        capacite,
      );
    l.forEach((q, i) => m.setMatrixAt(i, q));
    m.count = l.length;
    m.castShadow = ombre && !/caillebotis|rocher/.test(nom) && !(this.leger && /coffrage|parapet|barbele/.test(nom));
    m.receiveShadow = true;
    if (l.length) m.computeBoundingSphere();
    else m.frustumCulled = false;
    this.groupe.add(m);
    return m;
  }

  // --- tranchées de départ -------------------------------------------------------------------

  #habiller(t) {
    const { terrain: T, alea: A } = this,
      av = t.camp === 0 ? -1 : 1,
      premiere = t.nom === 'premiere ligne',
      boyau = t.nom.startsWith('boyau'),
      P = t.points;
    let echelle = 12;
    for (let s = 0; s < P.length - 1; s++) {
      const [ax, ay] = P[s],
        [bx, by] = P[s + 1],
        L = Math.hypot(bx - ax, by - ay),
        ux = (bx - ax) / L,
        uy = (by - ay) / L,
        cap = -Math.atan2(uy, ux),
        n = Math.max(1, Math.round(L / 2)),
        pas = L / n;
      for (let k = 0; k < n; k++) {
        const d = (k + 0.5) * pas,
          x = ax + ux * d,
          y = ay + uy * d,
          f = T.sol(x, y);
        this.mettre('caillebotis', x, f - 0.03, y, cap + (A() - 0.5) * 0.06, 1);
        for (const c of [1, -1]) {
          const nx = -uy * c,
            ny = ux * c,
            r = t.large / 2 - 0.27;
          if (!boyau || A() < 0.45)
            if (T.profondeur(x + nx * (r + 0.85), y + ny * (r + 0.85)) < 0.5)
              this.mettre(
                'coffrage' + (A() < 0.5 ? 0 : 1),
                x + nx * r,
                f - 0.1,
                y + ny * r,
                c > 0 ? cap : cap + Math.PI,
                1,
                -0.06,
                { u: [ux, uy], n: [nx, ny] },
              );
          const devant = ny * av > 0.25 || (Math.abs(ny) < 0.25 && A() < 0.5),
            chance = boyau ? 0.1 : premiere ? (devant ? 0.97 : 0.34) : devant ? 0.62 : 0.14,
            q = t.large / 2 + 0.78;
          if (A() < chance && T.profondeur(x + nx * q, y + ny * q) < 0.35)
            this.mettre(
              'parapet' + Math.floor(A() * 3),
              x + nx * q,
              T.sol(x + nx * q, y + ny * q) - 0.1,
              y + ny * q,
              cap + (A() - 0.5) * 0.1 + (c > 0 ? 0 : Math.PI),
              1,
              0,
              { u: [ux, uy], n: [nx, ny] },
            );
        }
        echelle -= pas;
        if (premiere && echelle < 0 && Math.abs(uy) < 0.3) {
          echelle = 17 + A() * 14;
          const c = uy * 0 + (ux * av > 0 ? 1 : -1),
            nx = -uy * c,
            ny = ux * c;
          this.mettre(
            'echelle',
            x + nx * (t.large / 2 - 0.62),
            f,
            y + ny * (t.large / 2 - 0.62),
            cap + (c > 0 ? 0 : Math.PI),
            1,
            0.24,
            { u: [ux, uy], n: [nx, ny] },
          );
        }
      }
    }
    if (premiere)
      for (let k = 0; k < 16; k++) {
        const s = Math.floor(A() * (P.length - 1)),
          [ax, ay] = P[s],
          c = A() < 0.5 ? 1 : -1,
          x = ax + 2 + A() * 5,
          y = ay - av * (t.large / 2 + 1.6 + A() * 2) * 1;
        if (T.profondeur(x, y) < 0.05)
          this.mettre(A() < 0.6 ? 'caisse' : 'douilles', x, T.sol(x, y), y, A() * 6.3, 1.15 + c * 0.05);
      }
  }

  #champ(lignes) {
    const { terrain: T, alea: A } = this,
      libre = (x, y, m) =>
        lignes.every((t) => procheSurLigne(t.points, x, y).d > m) &&
        POSTES.every((p) => Math.hypot(p.x - x, p.y - y) > 12) &&
        FERMES.every((f) => Math.hypot(x - f.x, y - f.y) > 13);
    let n = 0;
    for (let e = 0; e < 900 * AIRE && n < 74 * AIRE; e++) {
      const x = 4 + A() * (LARGEUR - 8),
        y = 4 + A() * (HAUTEUR - 8),
        centre = Math.abs(y / HAUTEUR - 0.5);
      if (!libre(x, y, 4.5) || relief(x / 40, y / 40, 2, 8) < 0.42 || (centre < 0.24 && A() < 0.55)) continue;
      n++;
      this.mettre(
        'arbre' + (centre < 0.24 ? [1, 3, 3, 4, 0][Math.floor(A() * 5)] : Math.floor(A() * 5)),
        x,
        T.sol(x, y) - 0.05,
        y,
        A() * 6.3,
        0.85 + A() * 0.6,
        (A() - 0.5) * 0.18,
      );
    }
    for (let e = 0; e < 300 * AIRE; e++) {
      const x = A() * LARGEUR,
        y = A() * HAUTEUR;
      if (libre(x, y, 2.6))
        this.mettre('rocher' + (e % 3), x, T.sol(x, y) - 0.06, y, A() * 6.3, 0.35 + A() * A() * 1.7);
    }
    for (let e = 0; e < 26 * AIRE; e++) {
      const x = 20 + A() * (LARGEUR - 40),
        y = HAUTEUR * (0.32 + A() * 0.36);
      if (libre(x, y, 5))
        this.mettre(
          ['caisse', 'roue', 'douilles', 'sac', 'echelle'][e % 5],
          x,
          T.sol(x, y) + (e % 5 === 4 ? 0.12 : 0.02),
          y,
          A() * 6.3,
          1.1,
          e % 5 === 4 ? 1.45 : (A() - 0.5) * 0.3,
        );
    }
  }

  #batiments() {
    const T = this.terrain;
    for (const f of FERMES) this.mettre('ferme', f.x, T.hauteur(f.x, f.y), f.y, f.retournee ? Math.PI : 0);
    POSTES.forEach((p, c) => {
      const s = c === 0 ? 1 : -1,
        y2 = p.y + s * 4.6;
      this.mettre('poste', p.x, T.hauteur(p.x, y2) - 0.1, y2, c === 0 ? Math.PI : 0, 1.12);
      this.mettre('mat', p.x + 4.6, T.sol(p.x + 4.6, p.y + s * 1.5), p.y + s * 1.5, 0, 1.25);
    });
    POSITIONS.forEach((p) => {
      const q = this.#pied(p);
      this.mettre('mat', q.x, T.sol(q.x, q.y), q.y, 0, 1.15);
    });
  }

  /** Le mât d'une position : au centre, sauf pour le cratère (au bord) et la ferme (dans la cour). */
  #pied(p) {
    const s = p.retourne ? -1 : 1;
    return p.type === 1
      ? { x: p.x, y: p.y + p.rayon * 0.895 }
      : p.type === 2
        ? { x: p.x - 2.4 * s, y: p.y + 1.2 * s }
        : { x: p.x, y: p.y };
  }

  // --- ce qui change ----------------------------------------------------------------------------

  #barbeles() {
    const b = this.terrain.barbeles;
    this.fils = [0, 1].map((v) =>
      this.#instancier(
        'barbele' + v,
        b.filter((_, i) => i % 2 === v).map((f) => this.#filEn(f)),
        Math.ceil(b.length / 2),
      ),
    );
  }
  #filEn(f) {
    const T = this.terrain,
      c = Math.cos(f.angle),
      s = Math.sin(f.angle),
      p = Math.atan2(T.sol(f.x + c * 2, f.y + s * 2) - T.sol(f.x - c * 2, f.y - s * 2), 4);
    return new THREE.Matrix4().compose(
      new THREE.Vector3(f.x, T.sol(f.x, f.y) - 0.04, f.y),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -f.angle, p, 'YXZ')),
      new THREE.Vector3(1, 1.05, 1),
    );
  }
  couper(i) {
    const m = this.fils[i % 2];
    m.setMatrixAt(i >> 1, new THREE.Matrix4().makeScale(0, 0, 0));
    m.instanceMatrix.needsUpdate = true;
  }

  /** Un élément a-t-il encore de la terre là où il s'appuie ? */
  #tient({ nom, x, y, u, n }) {
    const P = (a, b) => this.terrain.profondeur(x + (u ? u[0] * a + n[0] * b : a), y + (u ? u[1] * a + n[1] * b : b));
    if (nom.startsWith('parapet')) return [-0.85, -0.4, 0, 0.4, 0.85].every((a) => P(a, 0) < 0.35);
    if (nom.startsWith('coffrage')) return [-0.8, -0.4, 0, 0.4, 0.8].every((a) => P(a, 0.95) < 0.6); // une paroi derrière les planches
    if (nom === 'echelle' && n) return [-0.3, 0.3].every((a) => P(a, 1.55) < 0.6);
    if (nom === 'caillebotis') return !u || Math.min(P(0, 1.7), P(0, -1.7)) < 0.6; // pas en travers d'une autre tranchée
    if (nom.startsWith('arbre'))
      return [
        [0, 0],
        [0.5, 0],
        [-0.5, 0],
        [0, 0.5],
        [0, -0.5],
      ].every(([a, b]) => P(a, b) < 0.25);
    return /^(rocher|caisse|douilles|roue|sac|echelle)/.test(nom) ? P(0, 0) < 0.2 : true;
  }

  /** Une zone vient d'être creusée : on retire ce qui flotterait en l'air ou barrerait le passage. */
  reviser([x0, y0, x1, y1]) {
    const RIEN = new THREE.Matrix4().makeScale(0, 0, 0),
      bouts = [];
    for (const p of this.pieces) {
      if (p.retire || p.x < x0 - 3 || p.x > x1 + 3 || p.y < y0 - 3 || p.y > y1 + 3 || this.#tient(p)) continue;
      p.retire = true;
      p.m.setMatrixAt(p.i, RIEN);
      p.m.instanceMatrix.needsUpdate = true;
      if (p.nom.startsWith('parapet')) bouts.push(p);
    }
    // De chaque côté de l'ouverture, un sac ou deux ferment le parapet.
    for (const p of bouts)
      for (const a of [-0.72, 0.72]) {
        const x = p.x + p.u[0] * a,
          y = p.y + p.u[1] * a;
        if ([-0.3, 0, 0.3].every((d) => this.terrain.profondeur(x + p.u[0] * d, y + p.u[1] * d) < 0.12))
          this.#poser('sac', x, this.terrain.sol(x, y) - 0.05, y, -Math.atan2(p.u[1], p.u[0]) + a * 0.3, 0);
      }
  }

  /** Les tranchées creusées pendant la partie s'équipent au fur et à mesure. */
  #nouvelles() {
    this.nv = {};
    for (const k of ['caillebotis', 'coffrage0', 'parapet0', 'parapet1', 'sac'])
      this.nv[k] = { m: this.#instancier(k, [], CAPACITE), n: 0 };
    this.equipe = new Map();
  }

  #poser(k, x, h, y, cap, incl, sens = null) {
    const q = this.nv[k],
      p = { nom: k, x, y, ...sens, m: q.m, i: q.n };
    if (q.n >= CAPACITE || !this.#tient(p)) return;
    q.m.setMatrixAt(
      q.n++,
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, h, y),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(incl, cap, 0, 'YXZ')),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    q.m.count = q.n;
    q.m.instanceMatrix.needsUpdate = true;
    this.pieces.push(p);
  }

  equiper(t) {
    const fait = this.equipe.get(t.id) || new Set();
    this.equipe.set(t.id, fait);
    const av = t.camp === 0 ? -1 : 1,
      T = this.terrain;
    for (let i = 1; i < t.ech.length - 1; i += 2) {
      if (fait.has(i) || t.prof[i] < 250 || !t.ech[i - 1] || !t.ech[i + 1]) continue;
      fait.add(i);
      const [x, y] = t.ech[i],
        a = Math.atan2(t.ech[i + 1][1] - t.ech[i - 1][1], t.ech[i + 1][0] - t.ech[i - 1][0]),
        h = ((i * 7919) % 100) / 100,
        u = [Math.cos(a), Math.sin(a)];
      this.#poser('caillebotis', x, T.sol(x, y) - 0.03, y, -a, 0, { u, n: [-u[1], u[0]] });
      for (const c of [1, -1]) {
        const n = [-u[1] * c, u[0] * c],
          r = t.large / 2 - 0.27,
          q = r + 1.07,
          cap = c > 0 ? -a : -a + Math.PI;
        if (h < 0.4) this.#poser('coffrage0', x + n[0] * r, T.sol(x, y) - 0.1, y + n[1] * r, cap, -0.06, { u, n });
        if (n[1] * av > 0.3 && h < 0.75)
          this.#poser(
            h < 0.4 ? 'parapet0' : 'parapet1',
            x + n[0] * q,
            T.sol(x + n[0] * q, y + n[1] * q) - 0.1,
            y + n[1] * q,
            cap,
            0,
            { u, n },
          );
      }
    }
  }

  #drapeaux() {
    const T = this.terrain;
    this.drapeaux = [
      ...POSITIONS.map((p) => ({ ...this.#pied(p), h: 1.15 * 5.0, l: 2.1 })),
      ...POSTES.map((p, c) => ({ x: p.x + 4.6, y: p.y + (c ? -1.5 : 1.5), h: 1.25 * 5.0, l: 2.6 })),
    ].map((p) => {
      const g = new THREE.PlaneGeometry(p.l, p.l * 0.62, 14, 6);
      g.translate(p.l / 2, -p.l * 0.31, 0);
      const m = new THREE.Mesh(
        g,
        voiler(new THREE.MeshStandardMaterial({ color: 0xd8cfb8, side: THREE.DoubleSide, roughness: 0.9 })),
      );
      m.position.set(p.x + 0.05, T.sol(p.x, p.y) + p.h, p.y);
      m.castShadow = true;
      m.userData = { base: g.attributes.position.array.slice(), l: p.l, haut: m.position.y, course: p.h - 2.2 };
      this.groupe.add(m);
      return m;
    });
  }
  /** couleur : drapeaux des positions puis des postes ; leve : de 0 (en bas) à 1 (en haut). */
  drapeau(k, couleur, leve = 1) {
    const d = this.drapeaux[k];
    d.material.color.set(couleur);
    d.userData.leve = leve;
  }

  avancer(t, dt) {
    for (const [k, d] of this.drapeaux.entries()) {
      const b = d.userData.base,
        p = d.geometry.attributes.position,
        l = d.userData.l;
      for (let i = 0; i < p.count; i++) {
        const x = b[i * 3],
          u = x / l;
        p.array[i * 3 + 2] =
          Math.sin(u * 7 - t * 5.2 + k) * 0.2 * u + Math.sin(u * 3 - t * 2.3 + k * 2 + b[i * 3 + 1]) * 0.16 * u;
        p.array[i * 3 + 1] = b[i * 3 + 1] - u * u * 0.22;
      }
      p.needsUpdate = true;
      d.geometry.computeVertexNormals();
      d.rotation.y = -0.45 + Math.sin(t * 0.4 + k) * 0.18;
      const v = d.userData.haut - (1 - (d.userData.leve ?? 1)) * d.userData.course;
      d.position.y += (v - d.position.y) * Math.min(1, dt * 2.5);
    }
  }
}
