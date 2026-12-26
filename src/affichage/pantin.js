// Un soldat touché ne joue pas une chute toute faite : son corps devient un pantin articulé, qui part de
// sa pose du moment, encaisse le coup, tombe selon le terrain, puis se fige. C'est seulement visuel :
// la bataille n'en sait rien. Tout est calculé dans le repère du modèle (Y vers le haut, regard vers +Z).

import * as THREE from 'three';
import { ARTICULATIONS as A, COTES as COTE, NB_OS, ecrireOs } from './animations.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z),
  PAS = 1 / 60,
  TOURS = 9,
  GRAVITE = 9.81,
  VMAX = 9;
const [BASSIN, TORSE, TETE, BG, AG, BD, AD, CG, JG, PG, CD, JD, PD, FUSIL] = Array(NB_OS).keys();
// Points du pantin : [position au repos, os qui le porte, rayon].
const [hG, hD, eG, eD, te, dos, ven, cG, cD, mG, mD, gG, gD, pG, pD, tG, tD, f0, f1] = Array(19).keys(),
  N = 19;
const [L, R] = COTE,
  POINTS = [
    [L.hanche, BASSIN, 0.11],
    [R.hanche, BASSIN, 0.11],
    [L.epaule, TORSE, 0.09],
    [R.epaule, TORSE, 0.09],
    [V(0, 1.65, 0.01), TETE, 0.12],
    [V(0, 1.22, -0.22), TORSE, 0.09],
    [V(0, 1.22, 0.12), TORSE, 0.05],
    [L.coude, BG, 0.05],
    [R.coude, BD, 0.05],
    [L.main, AG, 0.045],
    [R.main, AD, 0.045],
    [L.genou, CG, 0.07],
    [R.genou, CD, 0.07],
    [L.cheville, JG, 0.06],
    [R.cheville, JD, 0.06],
    [V(L.cheville.x, 0.035, 0.15), PG, 0.035],
    [V(R.cheville.x, 0.035, 0.15), PD, 0.035],
    [A.fusil.clone().add(V(0, -0.075, -0.36)), FUSIL, 0.03],
    [A.fusil.clone().add(V(0, 0, 1.25)), FUSIL, 0.025],
  ],
  REPOS = POINTS.map((p) => p[0]);

// Liens : [a, b, distance mini, distance maxi, mini une fois au sol] : le corps se détend au lieu de rester recroquevillé.
const LIENS = [],
  lien = (a, b, m = 1, M = m) => {
    const d = REPOS[a].distanceTo(REPOS[b]);
    LIENS.push([a, b, d * m, d * M, d * m]);
  },
  ecart = (a, b, m, M = 9, fin = m) => LIENS.push([a, b, m, M, fin]);
lien(hG, hD);
for (const [a, b] of [
  [eG, eD],
  [eG, dos],
  [eD, dos],
  [eG, ven],
  [eD, ven],
  [dos, ven],
])
  lien(a, b);
for (const h of [hG, hD]) {
  lien(h, eG, 0.8, 1.03);
  lien(h, eD, 0.8, 1.03);
  lien(h, ven, 0.62, 1.06);
  lien(h, dos, 0.9, 1.12);
} // la taille plie, surtout vers l'avant
lien(te, eG, 0.96, 1.04);
lien(te, eD, 0.96, 1.04);
lien(te, dos, 0.84, 1.1);
lien(te, ven, 0.74, 1.1);
for (const [e, c, m, h, g, p, t] of [
  [eG, cG, mG, hG, gG, pG, tG],
  [eD, cD, mD, hD, gD, pD, tD],
]) {
  lien(e, c);
  lien(c, m);
  lien(h, g);
  lien(g, p);
  lien(p, t);
  lien(g, t, 0.84, 1.12);
  ecart(e, m, 0.24, 0.995 * (REPOS[e].distanceTo(REPOS[c]) + REPOS[c].distanceTo(REPOS[m])));
  ecart(h, p, 0.4, 0.995 * (REPOS[h].distanceTo(REPOS[g]) + REPOS[g].distanceTo(REPOS[p])), 0.66);
  for (const q of [ven, dos]) {
    ecart(c, q, 0.21);
    ecart(m, q, 0.18);
  }
  ecart(m, te, 0.17);
  ecart(m, h, 0.12);
  ecart(g, e, 0.44, 9, 0.74);
  ecart(g, dos, 0.64);
  ecart(p, te, 0.5);
}
ecart(gG, gD, 0.14, 0.8);
ecart(pG, pD, 0.13, 1.25);
ecart(mG, mD, 0.09);
ecart(cG, cD, 0.26);
lien(f0, f1);
const MASSE = Float64Array.from(REPOS, (_, i) => (i <= ven && i !== te ? 0.45 : i >= f0 ? 1.4 : 1)); // inverse de la masse : le tronc est lourd

const borne = (v, a, b) => (v < a ? a : v > b ? b : v);
const a1 = V(),
  a2 = V(),
  a3 = V(),
  a4 = V(),
  qa = new THREE.Quaternion(),
  qb = new THREE.Quaternion(),
  qc = new THREE.Quaternion(),
  ma = new THREE.Matrix4();
// Chaînes de membres : os, os parent, point de départ, point d'arrivée.
const CHAINES = [
  [BG, TORSE, eG, cG],
  [AG, BG, cG, mG],
  [BD, TORSE, eD, cD],
  [AD, BD, cD, mD],
  [CG, BASSIN, hG, gG],
  [JG, CG, gG, pG],
  [PG, JG, pG, tG],
  [CD, BASSIN, hD, gD],
  [JD, CD, gD, pD],
  [PD, JD, pD, tD],
];

export class Pantin {
  /** os : les 14 matrices de la pose du moment. sol(x, z) : hauteur du terrain dans le repère du modèle.
      elan : vitesse du soldat. coup : { x, y, z, souffle } en m/s, dans le même repère. alea : 0 à 1. */
  constructor(os, sol, { elan = [0, 0, 0], coup = null, alea = Math.random } = {}) {
    this.sol = sol;
    this.p = new Float64Array(N * 3);
    this.o = new Float64Array(N * 3);
    this.age = 0;
    this.calme = 0;
    this.fini = false;
    this.reste = 0;
    this.q = Array.from({ length: NB_OS }, () => new THREE.Quaternion());
    this.rel = Array.from({ length: NB_OS }, () => new THREE.Quaternion());
    this.t = Array.from({ length: NB_OS }, () => V());
    for (let i = 0; i < N; i++) {
      a1.copy(REPOS[i]).applyMatrix4(os[POINTS[i][1]]);
      this.p.set([a1.x, a1.y, a1.z], i * 3);
    }
    os.forEach((m, k) => this.q[k].setFromRotationMatrix(m));
    for (const [k, pere] of CHAINES) this.rel[k].copy(this.q[pere]).invert().multiply(this.q[k]);
    this.rel[TETE].copy(this.q[TORSE]).invert().multiply(this.q[TETE]);
    const c = coup || { x: (alea() - 0.5) * 1.2, y: 0, z: -0.8 },
      vrille = (alea() - 0.5) * (c.souffle ? 5 : 1.6);
    for (let i = 0; i < N; i++) {
      // Une balle pousse le haut du corps ; un souffle emporte tout, avec une vrille.
      const y = this.p[i * 3 + 1],
        haut = c.souffle
          ? 0.75 + 0.35 * y
          : i === te
            ? 1.15
            : i === eG || i === eD || i === dos || i === ven
              ? 1
              : i >= f0
                ? 0.35
                : borne((y - 0.3) * 0.75, 0, 0.8),
        h = c.souffle ? 0.8 : 0.25;
      const v = [
        elan[0] + c.x * haut + vrille * this.p[i * 3 + 2] + (alea() - 0.5) * h,
        elan[1] + (c.y || 0) * (c.souffle ? 0.8 + 0.3 * alea() : 1),
        elan[2] + c.z * haut - vrille * this.p[i * 3] + (alea() - 0.5) * h,
      ];
      for (let k = 0; k < 3; k++) this.o[i * 3 + k] = this.p[i * 3 + k] - borne(v[k], -VMAX, VMAX) * PAS;
    }
    this.#os();
  }

  /** Fait passer dt secondes. Renvoie true si la pose a changé. */
  avancer(dt) {
    if (this.fini) return false;
    this.reste = Math.min(this.reste + dt, PAS * 4);
    let fait = false;
    while (this.reste >= PAS && !this.fini) {
      this.reste -= PAS;
      this.#pas();
      fait = true;
    }
    if (fait) this.#os();
    return fait;
  }

  #pas() {
    const { p, o } = this,
      frein = this.age > 2.2 ? 0.9 : 0.992,
      g = GRAVITE * PAS * PAS;
    this.age += PAS;
    for (let i = 0; i < N * 3; i++) {
      const v = borne((p[i] - o[i]) * frein, -VMAX * PAS, VMAX * PAS);
      o[i] = p[i];
      p[i] += v - (i % 3 === 1 ? g : 0);
    }
    for (let t = 0; t < TOURS; t++) {
      this.#lier();
      if (t % 3 === 2) this.#toucher(t === TOURS - 1);
    }
    let m = 0;
    for (let i = 0; i < N * 3; i++) m = Math.max(m, Math.abs(p[i] - o[i]));
    this.calme = m < 0.0022 ? this.calme + 1 : 0;
    if ((this.calme > 14 && this.age > 0.8) || this.age > 6) this.fini = true;
  }

  #lier() {
    const { p } = this,
      repos = borne((this.age - 0.5) / 1.1, 0, 1);
    for (const [a, b, m0, M, fin] of LIENS) {
      const m = m0 + (fin - m0) * repos;
      const i = a * 3,
        j = b * 3,
        x = p[j] - p[i],
        y = p[j + 1] - p[i + 1],
        z = p[j + 2] - p[i + 2],
        d = Math.sqrt(x * x + y * y + z * z) || 1e-6,
        but = d < m ? m : d > M ? M : d;
      if (but === d) continue;
      const f = (d - but) / d / (MASSE[a] + MASSE[b]),
        u = f * MASSE[a],
        w = f * MASSE[b];
      p[i] += x * u;
      p[i + 1] += y * u;
      p[i + 2] += z * u;
      p[j] -= x * w;
      p[j + 1] -= y * w;
      p[j + 2] -= z * w;
    }
    // Un genou ne plie que vers l'avant du corps, un coude que vers l'arrière.
    this.#lire(hG, a1).sub(this.#lire(hD, a2));
    this.#lire(eG, a2).add(this.#lire(eD, a3)).sub(this.#lire(hG, a3)).sub(this.#lire(hD, a4));
    a3.crossVectors(a1, a2).normalize();
    for (const [h, g, c, s, seuil] of [
      [hG, gG, pG, 1, 0.01],
      [hD, gD, pD, 1, 0.01],
      [eG, cG, mG, -1, -0.03],
      [eD, cD, mD, -1, -0.03],
    ]) {
      let d = 0;
      for (let k = 0; k < 3; k++) d += (p[g * 3 + k] - (p[h * 3 + k] + p[c * 3 + k]) / 2) * a3.getComponent(k);
      d = seuil - d * s;
      if (d <= 0) continue;
      d *= s * (s > 0 ? 0.3 : 0.1);
      for (let k = 0; k < 3; k++) {
        const f = a3.getComponent(k) * d;
        p[g * 3 + k] += f;
        p[h * 3 + k] -= f * 0.5;
        p[c * 3 + k] -= f * 0.5;
      }
    }
  }

  /** Le sol pousse selon sa pente : une paroi de tranchée arrête le corps au lieu de le faire remonter. */
  #toucher(frotter) {
    const { p, o, sol } = this,
      e = 0.16;
    for (let i = 0; i < N; i++) {
      const k = i * 3,
        r = POINTS[i][2],
        x = p[k],
        z = p[k + 2],
        h = sol(x, z);
      if (p[k + 1] - r >= h) continue;
      let nx = (sol(x - e, z) - sol(x + e, z)) / (2 * e),
        nz = (sol(x, z - e) - sol(x, z + e)) / (2 * e);
      const l = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
      nx *= l;
      nz *= l;
      const pen = Math.min(0.2, (h + r - p[k + 1]) * l);
      p[k] += nx * pen;
      p[k + 1] += l * pen;
      p[k + 2] += nz * pen;
      const vx = p[k] - o[k],
        vy = p[k + 1] - o[k + 1],
        vz = p[k + 2] - o[k + 2],
        vn = vx * nx + vy * l + vz * nz;
      if (vn > 0) {
        o[k] += nx * vn;
        o[k + 1] += l * vn;
        o[k + 2] += nz * vn;
      } // il ne rebondit pas
      if (frotter) {
        const f = 0.42;
        o[k] += (vx - nx * vn) * f;
        o[k + 1] += (vy - l * vn) * f;
        o[k + 2] += (vz - nz * vn) * f;
      }
    }
  }

  #lire(i, v) {
    return v.set(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]);
  }

  /** Des points vers les os. Chaque membre tourne le moins possible par rapport à son parent. */
  #os() {
    const { q, t, rel } = this,
      axes = (k, x, y, z) => {
        ma.makeBasis(x, y, z);
        q[k].setFromRotationMatrix(ma);
      };
    this.#lire(eG, a1).sub(this.#lire(eD, a4)).normalize();
    this.#lire(ven, a3).sub(this.#lire(dos, a4));
    a2.crossVectors(a3, a1).normalize();
    a3.crossVectors(a1, a2);
    axes(TORSE, a1, a2, a3);
    t[TORSE].copy(this.#lire(eG, a1))
      .add(this.#lire(eD, a2))
      .multiplyScalar(0.5)
      .sub(a3.copy(L.epaule).add(R.epaule).multiplyScalar(0.5).applyQuaternion(q[TORSE]));
    const taille = V(0, 1.22, L.hanche.z).applyQuaternion(q[TORSE]).add(t[TORSE]);
    a4.copy(this.#lire(hG, a1)).add(this.#lire(hD, a2)).multiplyScalar(0.5);
    a1.sub(a2).normalize();
    a2.copy(taille).sub(a4);
    a2.addScaledVector(a1, -a2.dot(a1)).normalize();
    a3.crossVectors(a1, a2);
    axes(BASSIN, a1, a2, a3);
    t[BASSIN].copy(a4).sub(a3.copy(L.hanche).add(R.hanche).multiplyScalar(0.5).applyQuaternion(q[BASSIN]));
    const suivre = (k, pere, repos, dir) => {
      qa.copy(q[pere]).invert();
      a4.copy(dir).applyQuaternion(qa).normalize();
      a3.copy(repos).normalize().applyQuaternion(rel[k]);
      rel[k].premultiply(qb.setFromUnitVectors(a3, a4)).normalize();
      q[k].copy(q[pere]).multiply(rel[k]);
    };
    for (const [k, pere, a, b] of CHAINES) {
      this.#lire(a, a1);
      suivre(k, pere, a2.copy(REPOS[b]).sub(REPOS[a]), this.#lire(b, taille).sub(a1));
      t[k].copy(this.#lire(a, a1)).sub(a2.copy(REPOS[a]).applyQuaternion(q[k]));
    }
    const cou = a1.copy(A.tete).applyQuaternion(q[TORSE]).add(t[TORSE]).clone();
    suivre(TETE, TORSE, a2.copy(REPOS[te]).sub(A.tete), this.#lire(te, taille).sub(cou));
    t[TETE].copy(cou).sub(a2.copy(A.tete).applyQuaternion(q[TETE]));
    this.#lire(f1, a1).sub(this.#lire(f0, a2)).normalize();
    a3.copy(REPOS[f1]).sub(REPOS[f0]).normalize().applyQuaternion(q[FUSIL]);
    q[FUSIL].premultiply(qc.setFromUnitVectors(a3, a1)).normalize();
    t[FUSIL].copy(this.#lire(f0, a2)).sub(a3.copy(REPOS[f0]).applyQuaternion(q[FUSIL]));
  }

  /** Range tous les os dans la texture d'animation. */
  ecrire(d, o) {
    for (let k = 0; k < NB_OS; k++)
      ecrireOs(d, o + k * 12, ma.makeRotationFromQuaternion(this.q[k]).setPosition(this.t[k]));
  }

  /** Pour les tests : positions des points et liens. */
  points() {
    return Array.from({ length: N }, (_, i) => [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]);
  }
}
export const MESURES = {
  LIENS,
  REPOS,
  NOMS: { hG, hD, eG, eD, te, dos, ven, cG, cD, mG, mD, gG, gD, pG, pD, tG, tD, f0, f1 },
};

/** Relit une pose déjà cuite. */
export function lirePose(d, ligne) {
  let o = ligne * NB_OS * 12;
  return Array.from({ length: NB_OS }, () => {
    const e = d.subarray(o, (o += 12));
    return new THREE.Matrix4().set(
      e[0],
      e[1],
      e[2],
      e[3],
      e[4],
      e[5],
      e[6],
      e[7],
      e[8],
      e[9],
      e[10],
      e[11],
      0,
      0,
      0,
      1,
    );
  });
}
