// Les soldats à l'écran : modèles animés par la carte graphique, socles à la craie, épingles rouges.

import * as THREE from 'three';
import { geometrie } from './ressources.js';
import { ARTICULATIONS, NB_OS, OS_TETE, cuireAnimations, outil } from './animations.js';
import { Pantin, lirePose } from './pantin.js';
import { LARGEUR, HAUTEUR } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';
import { POSE } from '../commun/regles.js';

export const TAILLE = 1.34; // un peu plus grands que nature : on les lit de loin
// La vitesse, en m/s, à laquelle chaque marche a été animée : les pieds ne glissent pas.
const ALLURE = { marche: 1.75, course: 3.6, furtif: 1.55 };
const BLEU = new THREE.Color(0x2f7bea),
  CRAIE = new THREE.Color(0xe9e2d0),
  CLAIR = new THREE.Color(0x9ccaff);
const GESTE = {
  [POSE.debout]: 'debout',
  [POSE.marche]: 'marche',
  [POSE.course]: 'course',
  [POSE.accroupi]: 'accroupi',
  [POSE.furtif]: 'furtif',
  [POSE.vise]: 'vise',
  [POSE.viseBas]: 'viseBas',
  [POSE.creuse]: 'creuse',
  [POSE.melee]: 'melee',
  [POSE.genou]: 'genou',
};
const FONDU = 0.22;
const OEIL = new THREE.Vector3(0, 1.64, 0.085), // les yeux, au repos
  DEMI_TOUR = new THREE.Quaternion(0, 1, 0, 0), // un modèle regarde vers +Z, une caméra vers -Z
  SANS_TETE = 2, // dans aAnim.w, à la place du choix
  SANS_ARME = 3; // et l'arme qu'il porte dans le dos, qui pendrait devant ses yeux

const ENTETE = /* glsl */ `
attribute vec2 os; attribute vec2 poids; attribute vec4 aAnim; uniform highp sampler2D uOs; vec4 l0,l1,l2;
void ligneOs(float o, float r, float w){ int x=int(o+.5)*3, y=int(r+.5); l0+=texelFetch(uOs,ivec2(x,y),0)*w; l1+=texelFetch(uOs,ivec2(x+1,y),0)*w; l2+=texelFetch(uOs,ivec2(x+2,y),0)*w; }
void calculerOs(){ l0=l1=l2=vec4(0.); float a=aAnim.z, b=1.-a; ligneOs(os.x,aAnim.x,poids.x*b); ligneOs(os.y,aAnim.x,poids.y*b); if(a>.001){ ligneOs(os.x,aAnim.y,poids.x*a); ligneOs(os.y,aAnim.y,poids.y*a); } }
`;

// Celui dont on a les yeux perd sa tête : elle se replie dans le col. Son ombre la garde.
const AU_DOS = new Set(['creuse', 'genou']); // les gestes où les mains sont prises
const COU = ARTICULATIONS.tete.toArray().map((v) => v.toFixed(3)),
  REPLIER = `if (aAnim.w > 1.5 && abs(os.x - ${OS_TETE.toFixed(1)}) < .5 || aAnim.w > 2.5 && os.x > ${(NB_OS - 1.5).toFixed(1)}) p4 = vec4(${COU}, 1.);`;

function animer(m, uOs, cle, replier = '') {
  m.onBeforeCompile = (s) => {
    s.uniforms.uOs = uOs;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vChoix;\n' + ENTETE)
      .replace('void main() {', 'void main() {\n calculerOs();')
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\n objectNormal = vec3(dot(l0.xyz,objectNormal),dot(l1.xyz,objectNormal),dot(l2.xyz,objectNormal));',
      )
      .replace(
        '#include <begin_vertex>',
        `vChoix = aAnim.w > 1.5 ? 0. : aAnim.w; vec4 p4 = vec4(position,1.); ${replier} vec3 transformed = vec3(dot(l0,p4),dot(l1,p4),dot(l2,p4));`,
      );
    // Un soldat choisi s'éclaire en bleu, surtout sur ses contours : on le repère même dans une tranchée.
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vChoix;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\nif (vChoix > .01) { float contour = 1. - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += vec3(.035, .20, .85) * vChoix * (.05 + .75 * contour * contour * contour); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .34, .80), vChoix * .12); }',
      );
  };
  m.customProgramCacheKey = () => cle;
  return m;
}

export class Soldats {
  constructor(parCamp, T, M, qualite) {
    const n = (this.n = parCamp * 2);
    this.parCamp = parCamp;
    this.groupe = new THREE.Group();
    this.anim = cuireAnimations(n);
    this.pantins = new Map();
    this.tombes = new Array(n).fill(null);
    this.maxPantins = { Légère: 12, Normale: 32, Belle: 60 }[qualite] || 32;
    const uOs = { value: this.anim.texture };
    this.lods = [];
    const loin = { Légère: [14, 48], Normale: [30, 95], Belle: [52, 150] }[qualite] || [30, 95];
    this.seuils = loin;
    ['poilu', 'allemand'].forEach((nom, c) => {
      const mat = animer(
        new THREE.MeshStandardMaterial({
          map: T[nom],
          normalMap: T[nom + '_n'],
          roughnessMap: T[nom + '_arm'],
          aoMap: null,
          roughness: 1,
          metalness: 0,
          color: c ? new THREE.Color(1.35, 1.36, 1.22) : new THREE.Color(0.9, 0.98, 1.1),
        }),
        uOs,
        'soldat',
        REPLIER,
      );
      const ombre = animer(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uOs, 'soldatOmbre');
      this.lods.push(
        M[nom].niveaux.map((d) => {
          const g = geometrie(d);
          g.clearGroups();
          const a = new THREE.InstancedBufferAttribute(new Float32Array(parCamp * 4), 4);
          a.setUsage(THREE.DynamicDrawUsage);
          g.setAttribute('aAnim', a);
          const m = new THREE.InstancedMesh(g, mat, parCamp);
          m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          m.customDepthMaterial = ombre;
          m.castShadow = m.receiveShadow = true;
          m.frustumCulled = false;
          m.count = 0;
          this.groupe.add(m);
          return m;
        }),
      );
    });
    // État affiché de chaque soldat.
    const f = () => new Float32Array(n);
    this.x = f();
    this.y = f();
    this.h = f();
    this.cap = f();
    this.vx = f();
    this.temps = f();
    this.mele = f().fill(1);
    this.recul = f().fill(9);
    this.chute = f().fill(-1);
    this.geste = new Array(n).fill('debout');
    this.avant = new Float32Array(n);
    this.visible = new Uint8Array(n);
    this.choisi = new Uint8Array(n);
    this.surligne = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.temps[i] = (i * 0.7391) % 4;
    this.sansReperes = false; // ni socles, ni épingles, ni halo
    this.sansTete = -1; // celui dont on a les yeux
    this.#socles();
    this.#epingles(T);
    this.#pelles(T, M);
    this.q = new THREE.Quaternion();
    this.m = new THREE.Matrix4();
    this.p = new THREE.Vector3();
    this.e = new THREE.Vector3();
    this.haut = new THREE.Vector3(0, 1, 0);
    this.ici = new THREE.Vector3();
  }

  #socles() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.translate(64, 64);
    // Disque de craie : plein au bord, plus léger au centre, un peu irrégulier.
    const d = g.createRadialGradient(0, 0, 20, 0, 0, 58);
    d.addColorStop(0, 'rgba(255,255,255,.50)');
    d.addColorStop(0.7, 'rgba(255,255,255,.66)');
    d.addColorStop(0.8, 'rgba(255,255,255,1)');
    d.addColorStop(0.94, 'rgba(255,255,255,.95)');
    d.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = d;
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 2,
        r = 58 + Math.sin(a * 5) * 1.6 + Math.sin(a * 11 + 1) * 1.1;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 900; i++) {
      const a = i * 2.4,
        r = Math.sqrt((i * 0.618) % 1) * 60;
      g.fillStyle = `rgba(0,0,0,${0.1 + (i % 7) * 0.05})`;
      g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.6, 1.6);
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    const geo = new THREE.CircleGeometry(0.98, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: t,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
      toneMapped: false,
    });
    this.socles = new THREE.InstancedMesh(geo, mat, this.n);
    this.socles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.socles.frustumCulled = false;
    this.socles.renderOrder = 2;
    this.socles.setColorAt(0, new THREE.Color());
    this.groupe.add(this.socles);
  }

  #epingles() {
    const tige = new THREE.CylinderGeometry(0.045, 0.03, 2.6, 6);
    tige.translate(0, 1.3, 0);
    const boule = new THREE.SphereGeometry(0.42, 16, 12);
    boule.translate(0, 2.85, 0);
    this.boules = new THREE.InstancedMesh(
      boule,
      new THREE.MeshStandardMaterial({ color: 0xd8261a, roughness: 0.28, emissive: 0x7a0f08, emissiveIntensity: 0.55 }),
      this.parCamp,
    );
    this.tiges = new THREE.InstancedMesh(
      tige,
      new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.5 }),
      this.parCamp,
    );
    for (const m of [this.boules, this.tiges]) {
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      this.groupe.add(m);
    }
  }

  #pelles(T, M) {
    const g = geometrie(M.decor.pelle || M.decor.sac);
    g.deleteAttribute('color');
    this.pelles = new THREE.InstancedMesh(
      g,
      g.userData.matieres.map((k) => new THREE.MeshStandardMaterial({ map: T[k], roughness: 0.7 })),
      this.parCamp,
    );
    this.pelles.frustumCulled = false;
    this.pelles.castShadow = true;
    this.pelles.count = 0;
    this.groupe.add(this.pelles);
  }

  couleurs(ennemi, ennemiSombre) {
    this.cEnnemi = new THREE.Color(ennemi);
    this.boules.material.color.set(ennemi);
    this.boules.material.emissive.set(ennemiSombre);
  }

  tirer(i) {
    this.recul[i] = 0;
  }

  #changer(i, geste) {
    if (this.geste[i] === geste) return;
    this.avant[i] = this.anim.ligne(this.geste[i], this.temps[i]);
    this.geste[i] = geste;
    this.mele[i] = 0;
    if (this.anim.clips[geste].unique) this.temps[i] = 0;
  }

  /** Un soldat affiché vient de mourir : son corps devient un pantin. dir : sens du coup sur le terrain (ou null),
      souffle : force d'une explosion, 0 pour une balle. Trop de chutes à la fois : la chute toute faite suffit. */
  tomber(i, terrain, dir = null, souffle = 0, vitesse = 0) {
    if (!this.visible[i] || this.tombes[i] || this.pantins.size >= this.maxPantins) return false;
    const e = this.#taille(i),
      cap = this.cap[i],
      r = { x: this.x[i], y: this.y[i], h: this.h[i], cap, sol: 0 },
      a = Math.PI / 2 - cap,
      co = Math.cos(a),
      si = Math.sin(a);
    r.sol = terrain.sol(r.x, r.y);
    const sol = (x, z) =>
      (terrain.sol(borner(r.x + e * (co * x + si * z), 0, LARGEUR), borner(r.y + e * (co * z - si * x), 0, HAUTEUR)) -
        r.h) /
      e;
    let coup = null;
    if (dir) {
      const l = Math.hypot(...dir) || 1,
        f = souffle ? 2.2 + 3.4 * souffle : 1.7 + Math.random() * 1.3,
        x = (dir[0] / l) * f,
        z = (dir[1] / l) * f;
      coup = { x: co * x - si * z, z: si * x + co * z, y: souffle ? 1.8 + 3.4 * souffle : 0.2, souffle: souffle > 0 };
    }
    const pose = lirePose(this.anim.texture.image.data, this.anim.ligne(this.geste[i], this.temps[i]));
    this.#changer(i, 'mort');
    this.tombes[i] = r;
    this.pantins.set(i, new Pantin(pose, sol, { elan: [0, 0, Math.min(4.5, vitesse) / e], coup }));
    this.#ranger(i);
    return true;
  }
  #ranger(i) {
    const l = this.anim.libre + i;
    this.pantins.get(i).ecrire(this.anim.texture.image.data, l * this.anim.texture.image.width * 4);
    this.anim.modifier(l);
  }
  #taille(i) {
    return TAILLE * (0.97 + ((i * 37) % 7) * 0.01);
  }

  /** Prépare une image. s : positions lissées et poses ; terrain : pour poser les pieds ; moi : le camp du joueur. */
  avancer(s, terrain, camera, dt, moi) {
    for (const [i, p] of this.pantins) {
      if (p.avancer(dt)) this.#ranger(i);
      if (p.fini) this.pantins.delete(i);
    }
    const nb = { corps: this.lods.map(() => [0, 0, 0]), socles: 0, reperes: 0, pelles: 0 };
    for (let i = 0; i < this.n; i++) {
      this.visible[i] = s.visible[i];
      if (!s.visible[i]) continue;
      const camp = i < this.parCamp ? 0 : 1,
        mort = s.mort[i],
        tombe = mort ? this.tombes[i] : null,
        geste = this.#animer(i, s, tombe, dt),
        d = this.#placer(i, s, terrain, camera.position, tombe, dt);
      this.#corps(i, camp, d, mort, camp === moi, nb);
      if (mort) continue;
      if (geste === 'creuse') this.#pelle(i, nb);
      if (!this.sansReperes) this.#reperer(i, terrain, d, camp === moi, nb);
    }
    this.#envoyer(nb);
  }

  /** Le geste du moment, et où il en est. Renvoie son nom. */
  #animer(i, s, tombe, dt) {
    this.recul[i] += dt;
    this.mele[i] = Math.min(1, this.mele[i] + dt / FONDU);
    let g = GESTE[s.pose[i]] || 'debout';
    if (s.mort[i]) g = tombe || i % 2 ? 'mort' : 'mort2';
    else if (this.recul[i] < 0.42 && (g === 'vise' || g === 'viseBas')) {
      g = g === 'vise' ? 'tir' : 'tirBas';
      if (this.geste[i] === g && this.recul[i] < dt * 1.5) this.temps[i] = 0;
    }
    this.#changer(i, g);
    const allure = ALLURE[g];
    this.temps[i] += dt * Math.max(0.25, Math.min(1.8, allure ? s.vitesse[i] / allure : 1));
    return g;
  }

  /** Où il est : ses pieds suivent le sol en douceur. Renvoie sa distance à la caméra. */
  #placer(i, s, terrain, cam, tombe, dt) {
    const { x, y } = tombe || { x: s.x[i], y: s.y[i] },
      h = tombe ? tombe.h + terrain.sol(x, y) - tombe.sol : terrain.sol(x, y),
      saut = Math.abs(h - this.h[i]);
    this.h[i] = saut > 6 ? h : this.h[i] + (h - this.h[i]) * Math.min(1, dt * 14);
    this.x[i] = x;
    this.y[i] = y;
    this.cap[i] = tombe ? tombe.cap : s.cap[i];
    return Math.hypot(cam.x - x, cam.y - h, cam.z - y);
  }

  /** La place de son corps, dans this.m. */
  #poser(i) {
    this.q.setFromAxisAngle(this.haut, Math.PI / 2 - this.cap[i]);
    this.p.set(this.x[i], this.h[i], this.y[i]);
    this.e.setScalar(this.#taille(i));
    this.m.compose(this.p, this.q, this.e);
  }
  /** Sa pose du moment, dans la texture d'animation : la sienne s'il est tombé, sinon celle de son geste. */
  #ligne(i) {
    return this.tombes[i] ? this.anim.libre + i : this.anim.ligne(this.geste[i], this.temps[i]);
  }
  /** Ce qu'il reste du geste d'avant, de 1 à 0. */
  #fondu(i) {
    const f = this.mele[i] < 1 ? 1 - this.mele[i] : 0;
    return f * f * (3 - 2 * f);
  }

  /** Où sont ses yeux, et comment sa tête est tournée, même quand il tombe. */
  oeil(i, place, sens) {
    const d = this.anim.texture.image.data,
      f = this.#fondu(i),
      tete = lirePose(d, this.#ligne(i))[OS_TETE];
    place.copy(OEIL).applyMatrix4(tete);
    if (f > 0.001) place.lerp(this.ici.copy(OEIL).applyMatrix4(lirePose(d, this.avant[i])[OS_TETE]), f);
    this.#poser(i);
    place.applyMatrix4(this.m);
    sens.setFromRotationMatrix(tete).premultiply(this.q).multiply(DEMI_TOUR);
  }

  /** Son corps, plus ou moins détaillé selon la distance. */
  #corps(i, camp, d, mort, ami, nb) {
    const [d0, d1] = this.seuils,
      detail = d < d0 ? 0 : d < d1 ? 1 : 2,
      m = this.lods[camp][detail],
      k = nb.corps[camp][detail]++;
    this.#poser(i);
    m.setMatrixAt(k, this.m);
    const a = m.geometry.attributes.aAnim.array;
    a[k * 4] = this.#ligne(i);
    a[k * 4 + 1] = this.avant[i];
    a[k * 4 + 2] = this.#fondu(i);
    if (i === this.sansTete) a[k * 4 + 3] = AU_DOS.has(this.geste[i]) ? SANS_ARME : SANS_TETE;
    else a[k * 4 + 3] = mort || !ami || this.sansReperes ? 0 : this.choisi[i] ? 1 : this.surligne[i] ? 0.5 : 0;
  }

  /** La pelle suit les mains de celui qui creuse ; this.m est encore la place de son corps. */
  #pelle(i, nb) {
    if (nb.pelles >= this.parCamp) return;
    const o = outil((this.temps[i] / 1.7) % 1),
      sens = new THREE.Quaternion().setFromUnitVectors(this.haut, this.ici.copy(o.dir).negate()),
      place = new THREE.Matrix4().compose(o.haut, sens, new THREE.Vector3(0.82, 0.82, 0.82));
    this.pelles.setMatrixAt(nb.pelles++, new THREE.Matrix4().multiplyMatrices(this.m, place));
  }

  /** Son socle de couleur, couché sur la pente ; un ennemi porte aussi une boule quand on le regarde de loin. */
  #reperer(i, terrain, d, ami, nb) {
    const x = this.x[i],
      y = this.y[i],
      e = 0.7,
      nx = (terrain.sol(x - e, y) - terrain.sol(x + e, y)) / (2 * e),
      nz = (terrain.sol(x, y - e) - terrain.sol(x, y + e)) / (2 * e),
      choisi = ami && this.choisi[i];
    this.ici.set(Math.max(-0.6, Math.min(0.6, nx)), 1, Math.max(-0.6, Math.min(0.6, nz))).normalize();
    this.q.setFromUnitVectors(this.haut, this.ici);
    this.p.set(x, this.h[i] + 0.09, y);
    this.e.setScalar(choisi ? 1.12 : ami ? 0.74 : 0.95);
    this.m.compose(this.p, this.q, this.e);
    this.socles.setMatrixAt(nb.socles, this.m);
    this.socles.setColorAt(nb.socles++, !ami ? this.cEnnemi : choisi ? BLEU : this.surligne[i] ? CLAIR : CRAIE);
    const t = Math.max(0, Math.min(1, (d - 34) / 26));
    if (ami || t <= 0.02 || nb.reperes >= this.parCamp) return;
    this.q.identity();
    this.p.y = this.h[i] + 1.9;
    this.e.setScalar(t * Math.min(2.1, 0.75 + d / 130));
    this.m.compose(this.p, this.q, this.e);
    this.boules.setMatrixAt(nb.reperes, this.m);
    this.tiges.setMatrixAt(nb.reperes++, this.m);
  }

  /** Dit à la carte graphique combien dessiner de chaque chose. */
  #envoyer(nb) {
    this.lods.forEach((l, c) =>
      l.forEach((m, k) => {
        m.count = nb.corps[c][k];
        if (!m.count) return;
        m.instanceMatrix.needsUpdate = true;
        m.geometry.attributes.aAnim.needsUpdate = true;
      }),
    );
    for (const [m, n] of [
      [this.socles, nb.socles],
      [this.boules, nb.reperes],
      [this.tiges, nb.reperes],
      [this.pelles, nb.pelles],
    ]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
    this.socles.instanceColor.needsUpdate = true;
  }
}
