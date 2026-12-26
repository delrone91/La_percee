// Le mur de calcaire : relief réel, plaques taillées et gravées, ouverture brisée, objets accrochés.
// Unité : 100 points du cadre de l'écran. Le mur est dans le plan z = 0 et regarde vers +z.

import * as THREE from 'three';
import { geometrie, matiereObjet } from '../affichage/ressources.js';
import { Nuee } from '../affichage/effets.js';
import { relief, bruit, lisse, borner } from '../commun/alea.js';
import { Gravure, TITRE } from '../affichage/gravure.js';
import { contour, dedans, ecart } from './contour.js';
import { geometrieBords, taillerBouchon } from './eclats.js';
import { COULEUR, PARS, Roche } from './roche.js';

export const U = 100,
  CHAMP = 30,
  LARGE = 30,
  HAUT = 20;
const PAS = 0.075;

export class Mur {
  constructor(moteur) {
    this.moteur = moteur;
    const { T } = moteur;
    this.scene = new THREE.Scene();
    this.scene.environment = moteur.environnement;
    this.scene.environmentIntensity = 0.42;
    this.roche = new Roche(T);
    this.sections = new Map();
    this.temps = 0;
    this.objets = [];
    this.c = new THREE.PerspectiveCamera(CHAMP, 16 / 9, 0.3, 120);
    this.vise = { x: 0, y: 0 };
    this.v = { x: 0, y: 0, dx: 0, dy: 0, d: 15, sec: 0 };
    this.avance = 0;
    const s = (this.soleil = new THREE.DirectionalLight(0xffe3b8, 4.3)),
      o = s.shadow;
    s.castShadow = true;
    const t = moteur.qualite === 'Légère' ? 1024 : moteur.qualite === 'Belle' ? 4096 : 2048;
    o.mapSize.set(t, t);
    o.bias = -0.0004;
    o.normalBias = 0.022;
    o.radius = 3;
    o.camera.near = 1;
    o.camera.far = 60;
    this.scene.add(s, s.target, new THREE.HemisphereLight(0xc4d2e6, 0x57462f, 0.75));
    this.lueur = new THREE.PointLight(0xdfe8f2, 6, 9, 1.7);
    this.scene.add(this.lueur);
    this.poussiere = new Nuee(260, false);
    this.poussiere.points.renderOrder = 9;
    this.scene.add(this.poussiere.points);
    this.repos = new Map();
  }

  // --- matière ------------------------------------------------------------------------------------

  #matiere(grav, masque, cadre) {
    const { T } = this.moteur,
      m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    const u = (m.userData.u = {
      uFal: { value: T.falaise },
      uFalN: { value: T.falaise_n },
      uRoc: { value: T.roc },
      uRocN: { value: T.roc_n },
      uTai: { value: T.taille },
      uTaiN: { value: T.taille_n },
      uGrav: { value: grav },
      uMasque: { value: masque },
      uCadre: { value: cadre },
      uTexel: { value: new THREE.Vector2(1 / grav.image.width, 1 / grav.image.height) },
      uAllume: { value: 0 },
    });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float mele; attribute float cassure; varying vec3 vRepos; varying float vMele; varying float vCassure;',
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRepos=position; vMele=mele; vCassure=cassure;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PARS)
        .replace('#include <map_fragment>', COULEUR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mrug;')
        .replace(
          '#include <normal_fragment_maps>',
          'vec3 tx=normalize(dFdx(-vViewPosition)*dFdy(vRepos.y)-dFdy(-vViewPosition)*dFdx(vRepos.y)); vec3 X=normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz), Y=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); normal=normalize(normal+(X*gN.x+Y*gN.y)*.95);',
        )
        .replace('vec3 tx=normalize(dFdx(-vViewPosition)*dFdy(vRepos.y)-dFdy(-vViewPosition)*dFdx(vRepos.y)); ', '');
    };
    m.customProgramCacheKey = () => 'mur';
    return m;
  }

  // --- une section du mur : un écran -----------------------------------------------------------------

  /** d : { l, h, plaques, trou, fissures } en points du cadre ; ox, oy : place du centre sur le mur. */
  section(nom, d, ox, oy) {
    this.enlever(nom);
    const { l, h } = d,
      s = { nom, d, ox, oy, groupe: new THREE.Group(), objets: new Map() };
    this.sections.set(nom, s);
    this.scene.add(s.groupe);
    const X = (px) => ox + (px - l / 2) / U,
      Y = (py) => oy + (h / 2 - py) / U;
    s.X = X;
    s.Y = Y;
    s.gravure = new Gravure(l, h, this.moteur.qualite === 'Légère' ? 1.5 : 2);
    const P = (s.plaques = (d.plaques || []).map(([x, y, w, k]) => ({
        x0: X(x),
        y0: Y(y + k),
        x1: X(x + w),
        y1: Y(y),
        z: 0,
      }))),
      dist = (p, x, y) => Math.min(x - p.x0, p.x1 - x, y - p.y0, p.y1 - y);
    for (const p of P) {
      let z = 0,
        n = 0;
      for (let y = p.y0; y < p.y1; y += 0.3) for (let x = p.x0; x < p.x1; x += 0.3, n++) z += this.roche.hauteur(x, y);
      p.z = z / n - 0.1;
    }
    const bord = (x, y) => (relief(x * 1.5, y * 1.5, 3, 31) - 0.5) * 0.42,
      H = (s.hauteur = (x, y) => {
        let z = this.roche.hauteur(x, y);
        for (const p of P) {
          const q = dist(p, x, y);
          if (q < -0.6) continue;
          z += (p.z - z) * lisse(-0.06, 0.1, q + bord(x, y));
        }
        return z;
      });
    // Distance au bord des plaques, pour une déchirure nette dans le dessin.
    const ml = Math.round(l / 1.5),
      mh = Math.round(h / 1.5),
      md = new Uint8Array(ml * mh);
    for (const p of P)
      for (let j = 0; j < mh; j++) {
        const y = oy - h / 2 / U + (((j + 0.5) / mh) * h) / U;
        if (y < p.y0 - 0.7 || y > p.y1 + 0.7) continue;
        for (let i = 0; i < ml; i++) {
          const x = ox - l / 2 / U + (((i + 0.5) / ml) * l) / U;
          if (x < p.x0 - 0.7 || x > p.x1 + 0.7) continue;
          const v = borner(0.5 + (dist(p, x, y) + bord(x, y)) * 1.3, 0, 1) * 255;
          if (v > md[j * ml + i]) md[j * ml + i] = v;
        }
      }
    const masque = new THREE.DataTexture(md, ml, mh, THREE.RedFormat);
    masque.magFilter = masque.minFilter = THREE.LinearFilter;
    masque.unpackAlignment = 1;
    masque.needsUpdate = true;
    s.masque = masque;
    s.matiere = this.#matiere(
      s.gravure.texture,
      masque,
      new THREE.Vector4(ox - l / 2 / U, oy - h / 2 / U, l / U, h / U),
    );
    s.trou = d.trou ? contour(d.trou.map(([x, y]) => [X(x), Y(y)])) : null;
    this.#maillage(s, H);
    if (s.trou) this.#cassure(s, H);
    return s;
  }

  enlever(nom) {
    const s = this.sections.get(nom);
    if (!s) return;
    this.scene.remove(s.groupe);
    s.groupe.traverse((o) => {
      if (o.geometry && !o.geometry.userData.partage) o.geometry.dispose();
    });
    s.matiere.dispose();
    s.masque.dispose();
    s.gravure.texture.dispose();
    this.objets = this.objets.filter((o) => o.section !== s);
    this.sections.delete(nom);
  }

  #maillage(s, H) {
    const { ox, oy } = s,
      pas = this.moteur.qualite === 'Légère' ? PAS * 1.6 : PAS,
      nx = Math.round(LARGE / pas),
      ny = Math.round(HAUT / pas),
      n = (nx + 1) * (ny + 1),
      z = new Float32Array(n),
      pos = new Float32Array(n * 3),
      nor = new Float32Array(n * 3),
      me = new Float32Array(n);
    let k = 0;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++, k++) {
        const x = ox - LARGE / 2 + (i / nx) * LARGE,
          y = oy - HAUT / 2 + (j / ny) * HAUT;
        z[k] = H(x, y);
        pos[k * 3] = x;
        pos[k * 3 + 1] = y;
        pos[k * 3 + 2] = z[k];
        me[k] = this.roche.mele(x, y);
      }
    k = 0;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++, k++) {
        const dx = (z[k + (i < nx ? 1 : 0)] - z[k - (i ? 1 : 0)]) / (pas * (i && i < nx ? 2 : 1)),
          dy = (z[k + (j < ny ? nx + 1 : 0)] - z[k - (j ? nx + 1 : 0)]) / (pas * (j && j < ny ? 2 : 1)),
          l = Math.hypot(dx, dy, 1);
        nor[k * 3] = -dx / l;
        nor[k * 3 + 1] = -dy / l;
        nor[k * 3 + 2] = 1 / l;
      }
    const idx = new Uint32Array(nx * ny * 6),
      t = s.trou;
    let o = 0,
      b = null;
    if (t) {
      b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of t) {
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      }
    }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        if (t) {
          const x = pos[a * 3] + pas / 2,
            y = pos[a * 3 + 1] + pas / 2;
          if (
            x > b[0] - 0.8 &&
            x < b[2] + 0.8 &&
            y > b[1] - 0.8 &&
            y < b[3] + 0.8 &&
            (dedans(t, x, y) || ecart(t, x, y) < 0.66)
          )
            continue;
        }
        idx[o++] = a;
        idx[o++] = a + 1;
        idx[o++] = a + nx + 1;
        idx[o++] = a + 1;
        idx[o++] = a + nx + 2;
        idx[o++] = a + nx + 1;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('mele', new THREE.BufferAttribute(me, 1));
    g.setAttribute('cassure', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setIndex(new THREE.BufferAttribute(idx.slice(0, o), 1));
    const m = (s.mesh = new THREE.Mesh(g, s.matiere));
    m.receiveShadow = true;
    m.castShadow = true;
    m.frustumCulled = false;
    s.groupe.add(m);
  }

  /** Les bords du trou, et des blocs restés pris dedans. */
  #cassure(s, H) {
    const p = s.trou,
      n = p.length,
      { geometrie: g, alea: A } = geometrieBords(p, H);
    const m = new THREE.Mesh(g, s.matiere.clone());
    m.material.onBeforeCompile = s.matiere.onBeforeCompile;
    m.material.customProgramCacheKey = () => 'murcasse';
    m.material.side = THREE.DoubleSide;
    m.receiveShadow = true;
    const br = (s.breche = new THREE.Group());
    s.groupe.add(br);
    br.add(m);
    // Des blocs restés pris dans la brèche.
    for (let k = 0; k < 17; k++) {
      const i = Math.floor(((k + A() * 0.7) / 17) * n) % n,
        a = p[(i + n - 2) % n],
        b = p[(i + 2) % n],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        e = 0.42 + A() * 0.55,
        x = p[i][0] + ((b[1] - a[1]) / l) * e,
        y = p[i][1] - ((b[0] - a[0]) / l) * e,
        o = this.piece('eclat' + (k % 6));
      if (s.plaques.some((q) => x > q.x0 - 0.3 && x < q.x1 + 0.3 && y > q.y0 - 0.3 && y < q.y1 + 0.3)) continue;
      o.position.set(x, y, H(x, y) - 0.05 - A() * 0.1);
      o.rotation.set(A() * 6, A() * 6, A() * 6);
      o.scale.setScalar(0.3 + A() * A() * 0.75);
      br.add(o);
    }
  }

  // --- le bouchon : le mur encore intact, prêt à voler en éclats ------------------------------------------

  /** Ferme la brèche d'un bouchon de blocs, prêt à voler en éclats. */
  boucher(nom, impact) {
    const s = this.sections.get(nom),
      H = s.hauteur;
    s.breche.visible = false;
    s.bouchon = new THREE.Group();
    s.groupe.add(s.bouchon);
    s.eclats = taillerBouchon(s.trou, impact, H, (x, y) => this.roche.mele(x, y)).map(
      ({ geometrie: g, centre: c, epaisseur }) => {
        const m = new THREE.Mesh(g, s.matiere);
        m.matrixAutoUpdate = false;
        m.castShadow = m.receiveShadow = true;
        s.bouchon.add(m);
        return {
          m,
          c: new THREE.Vector3(c[0], c[1], H(...c) - epaisseur / 2),
          p: new THREE.Vector3(),
          q: new THREE.Quaternion(),
          v: new THREE.Vector3(),
          w: new THREE.Vector3(),
          l: Math.hypot(c[0] - impact[0], c[1] - impact[1]),
          t: -1,
        };
      },
    );
  }

  percer(nom, x, y) {
    const s = this.sections.get(nom);
    if (!s || !s.eclats) return;
    s.breche.visible = true;
    for (const e of s.eclats) {
      const d = new THREE.Vector3(e.c.x - x, e.c.y - y, 0),
        l = Math.max(0.3, d.length()),
        f = 1 / (0.6 + l * 0.35);
      e.t = -l * 0.035;
      e.v.set(
        (d.x / l) * 3.2 * f + (Math.random() - 0.5) * 2,
        (d.y / l) * 3.0 * f + 1.5 + Math.random() * 2,
        (Math.random() < 0.72 ? -1 : 0.75) * (5 + Math.random() * 6) * f,
      );
      e.w.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7);
    }
    this.secousse = 1;
    for (let i = 0; i < 90; i++)
      this.#poudre(x + (Math.random() - 0.5) * 3.4, y + (Math.random() - 0.5) * 2.8, 1 + Math.random() * 1.6);
  }
  #poudre(x, y, k = 1) {
    const R = Math.random;
    this.poussiere.ajouter({
      x,
      y,
      z: 0.4 + R() * 0.6,
      vx: (R() - 0.5) * 4 * k,
      vy: (R() - 0.35) * 3 * k,
      vz: R() * 3 * k,
      g: 0.8,
      frein: 2.2,
      v: 1.2 + R() * 2.6,
      s0: 0.5,
      s1: 2.2 + R() * 2.4,
      c: [0.6, 0.54, 0.44],
      a: 0.32,
    });
  }

  // --- objets --------------------------------------------------------------------------------------------------

  piece(nom) {
    const { T, M } = this.moteur;
    let r = this.repos.get(nom);
    if (!r && nom === 'bille') {
      const g = new THREE.SphereGeometry(0.155, 32, 24);
      g.userData.partage = true;
      r = {
        g,
        m: new THREE.MeshStandardMaterial({
          color: 0xd9a94e,
          metalness: 1,
          roughness: 0.24,
          roughnessMap: T.sifflet_arm,
          envMapIntensity: 3,
        }),
      };
      this.repos.set(nom, r);
    } // curseurs de laiton
    if (!r) {
      const g = geometrie(M.accessoires[nom]);
      g.clearGroups();
      g.userData.partage = true;
      const eclat = nom.startsWith('eclat');
      r = {
        g,
        m: matiereObjet(T, nom, { envMapIntensity: eclat ? 1 : 3.2, color: eclat ? 0x8d857a : 0xffffff }),
      };
      this.repos.set(nom, r);
    }
    const m = new THREE.Mesh(r.g, r.m);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  /** o : { nom, x, y, rot, ech, z, zone } en points du cadre, rot en degrés. */
  accrocher(nomSection, o) {
    const s = this.sections.get(nomSection),
      g = new THREE.Group(),
      m = o.nom === 'pioche' ? this.#pioche(o.titre) : this.piece(o.nom);
    g.add(m);
    const x = s.X(o.x),
      y = s.Y(o.y);
    let z = -Infinity;
    for (let a = 0; a < 9; a++)
      z = Math.max(z, s.hauteur(x + ((a % 3) - 1) * 0.4 * o.ech, y + (((a / 3) | 0) - 1) * 0.4 * o.ech));
    g.position.set(x, y, z + (o.z ?? 0.12));
    g.rotation.set(o.rx || 0, o.ry || 0, ((o.rot || 0) * Math.PI) / 180);
    g.scale.setScalar(o.ech || 1);
    s.groupe.add(g);
    const e = {
      ...o,
      section: s,
      g,
      m,
      base: g.position.clone(),
      rz: g.rotation.z,
      a: 0,
      but: 0,
      elan: 0,
      phase: x * 1.7,
    };
    s.objets.set(o.cle || o.nom, e);
    this.objets.push(e);
    return e;
  }

  /** La pioche : le fer vient de Blender, le manche se fait ici pour que le titre reste modifiable. */
  #pioche(titre) {
    const { T } = this.moteur,
      g = new THREE.Group(),
      fer = this.piece('pioche');
    g.add(fer);
    const A = 44,
      L = 150,
      x0 = -17,
      x1 = 0.55,
      pos = [],
      nor = [],
      uv = [],
      idx = [];
    for (let i = 0; i <= L; i++)
      for (let k = 0; k <= A; k++) {
        const t = i / L,
          x = x0 + (x1 - x0) * t,
          a = (k / A) * Math.PI * 2,
          r = 0.5 + 0.035 * lisse(0.8, 1, t) - 0.02 * Math.sin(t * 9) + (bruit(x * 0.8, 3, 1) - 0.5) * 0.02,
          w = (Math.abs(Math.cos(a)) ** 2.5 + Math.abs(Math.sin(a)) ** 2.5) ** (-1 / 2.5),
          y = Math.sin(a) * r * w,
          z = Math.cos(a) * 0.37 * w;
        pos.push(x, y, z);
        nor.push(0, Math.sin(a) / 0.5, Math.cos(a) / 0.37);
        uv.push((a / 6.283) * 1.1, x / 2.6);
        if (i < L && k < A) {
          const q = i * (A + 1) + k;
          idx.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2);
        }
      }
    const h = new THREE.BufferGeometry();
    h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    h.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    h.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    h.setIndex(idx);
    h.normalizeNormals();
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 300;
    const q = c.getContext('2d');
    q.fillStyle = '#000';
    q.fillRect(0, 0, 2048, 300);
    q.fillStyle = '#fff';
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    let t = 246;
    q.letterSpacing = '40px';
    do {
      q.font = `400 ${t}px ${TITRE}`;
      t -= 4;
    } while (q.measureText(titre).width > 1960);
    q.fillText(titre, 1040, 166);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.NoColorSpace;
    tx.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({
      map: T.manche,
      normalMap: T.manche_n,
      roughness: 0.55,
      metalness: 0,
      color: 0xf0c890,
      normalScale: new THREE.Vector2(0.7, 0.7),
    });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTitre = { value: tx };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vM;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vM; uniform sampler2D uTitre; vec2 gT;')
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\nvec2 ut=vec2((vM.x+7.95)/6.9,(vM.y+.505)/1.01); float gt=0.; gT=vec2(0.); if(vM.z>0.&&ut.x>0.&&ut.x<1.&&ut.y>0.&&ut.y<1.){ vec2 e=vec2(1./2048.,1./300.)*1.6; gt=texture2D(uTitre,ut).r; gT=vec2(texture2D(uTitre,ut+vec2(e.x,0.)).r-texture2D(uTitre,ut-vec2(e.x,0.)).r,texture2D(uTitre,ut+vec2(0.,e.y)).r-texture2D(uTitre,ut-vec2(0.,e.y)).r); } diffuseColor.rgb*=mix(vec3(1.),vec3(.10,.055,.030),gt*.93); float crasse=fract(sin(floor(vM.x*3.)*91.)*47.); diffuseColor.rgb*=.90+.12*sin(vM.x*1.3+vM.y*2.)*crasse;',
        )
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\nnormal=normalize(normal+(normalize((viewMatrix*modelMatrixF*vec4(1.,0.,0.,0.)).xyz)*gT.x+normalize((viewMatrix*modelMatrixF*vec4(0.,1.,0.,0.)).xyz)*gT.y)*1.3);',
        )
        .replace('varying vec3 vM; uniform', 'uniform mat4 modelMatrixF; varying vec3 vM; uniform');
      s.uniforms.modelMatrixF = { value: b.matrixWorld };
    };
    m.customProgramCacheKey = () => 'manche';
    const b = new THREE.Mesh(h, m);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
    return g;
  }

  // --- image par image --------------------------------------------------------------------------------------------

  /** Cadre la section : tout le cadre reste visible, le reste de la fenêtre montre la suite du mur. */
  cadrer(l, h, d) {
    const a = l / h,
      H = Math.max(d.h, d.l / a) / U;
    this.c.aspect = a;
    this.c.updateProjectionMatrix();
    this.v.d = H / 2 / Math.tan((CHAMP * Math.PI) / 360);
    this.H = H;
  }

  animer(dt, souris) {
    this.temps += dt;
    const v = this.v,
      k = 1 - Math.exp(-dt * 3.4);
    v.x += (this.vise.x - v.x) * k;
    v.y += (this.vise.y - v.y) * k;
    v.dx += (souris.x * 0.62 - v.dx) * (1 - Math.exp(-dt * 2.6));
    v.dy += (souris.y * 0.4 - v.dy) * (1 - Math.exp(-dt * 2.6));
    this.secousse = (this.secousse || 0) * Math.exp(-dt * 4.2);
    const t = this.temps,
      q = this.secousse * 0.3,
      sx = Math.sin(t * 61) * q,
      sy = Math.sin(t * 47 + 1) * q,
      z = v.d * (1 - this.avance),
      mx = Math.sin(t * 0.31) * 0.05,
      my = Math.sin(t * 0.23 + 1) * 0.04,
      ax = this.avanceX || 0,
      ay = this.avanceY || 0,
      e = this.avance;
    this.c.position.set(v.x + v.dx + mx + sx + ax * e, v.y + v.dy + my + sy + ay * e, z);
    this.c.lookAt(v.x + sx + ax * e, v.y + sy + ay * e, z - v.d);
    this.c.updateMatrixWorld();
    const s = this.soleil,
      r = Math.min(13, Math.max(this.H * this.c.aspect, this.H) / 2 + 1.5),
      o = s.shadow.camera;
    s.target.position.set(v.x, v.y, 0);
    s.position.set(v.x - 9.5, v.y + 10.5, 10.5);
    if (Math.abs(o.right - r) > 0.3) {
      o.left = o.bottom = -r;
      o.right = o.top = r;
      o.updateProjectionMatrix();
    }
    for (const x of this.sections.values())
      x.groupe.visible =
        Math.abs(x.ox - v.x) < LARGE / 2 + (this.H * this.c.aspect) / 2 && Math.abs(x.oy - v.y) < HAUT / 2 + this.H / 2;
    // Les objets se décollent du mur quand on les survole.
    for (const x of this.objets) {
      x.a += (x.but - x.a) * (1 - Math.exp(-dt * 11));
      x.elan *= Math.exp(-dt * 3.2);
      if (x.fige) continue;
      x.g.position.set(x.base.x, x.base.y + x.a * 0.05, x.base.z + x.a * 0.34);
      x.g.rotation.z = x.rz + Math.sin(t * 13 + x.phase) * x.elan * 0.1 + x.a * 0.035;
      x.g.rotation.y = (x.ry || 0) + x.a * v.dx * 0.22;
    }
    for (const x of this.sections.values())
      if (x.eclats && x.eclats[0] && x.eclats.some((c) => c.t !== -1)) {
        let vif = false;
        for (const c of x.eclats) {
          c.t += dt;
          if (c.t < 0) {
            vif = true;
            continue;
          }
          if (c.t > 2.6) {
            c.m.visible = false;
            continue;
          }
          vif = true;
          c.v.y -= 11 * dt;
          c.p.addScaledVector(c.v, dt);
          c.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(c.w.x * dt, c.w.y * dt, c.w.z * dt)));
          c.m.matrix
            .compose(c.c.clone().add(c.p), c.q, new THREE.Vector3(1, 1, 1))
            .multiply(new THREE.Matrix4().makeTranslation(-c.c.x, -c.c.y, -c.c.z));
          if (Math.random() < dt * 1.5) this.#poudre(c.c.x + c.p.x, c.c.y + c.p.y, 0.4);
        }
        if (!vif) {
          x.groupe.remove(x.bouchon);
          x.bouchon.traverse((m) => m.geometry?.dispose());
          x.bouchon = null;
          x.eclats = null;
        }
      }
    this.poussiere.avancer(dt);
  }

  dessiner(profondeur) {
    this.poussiere.points.material.uniforms.e.value = this.moteur.px * 1.9;
    this.moteur.dessiner(this.scene, this.c, profondeur);
  }
  /** Position d'un point du cadre dans la fenêtre, en fractions. */
  projeter(s, px, py, z = 0.1) {
    const p = new THREE.Vector3(s.X(px), s.Y(py), z).project(this.c);
    return [(p.x + 1) / 2, (1 - p.y) / 2];
  }
}
