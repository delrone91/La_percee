// Le sol : boue, herbe morte, terre retournée, eau croupie, et le noir là où on ne voit rien.

import * as THREE from 'three';
import { LARGEUR, HAUTEUR, quandSecteur } from '../commun/terrain.js';
import { relief, bruit, lisse, borner } from '../commun/alea.js';
import { VOILE, GLSL_VOILE, noircir, voiler } from './ressources.js';
import { Fumee } from './fumee.js';

const BLOC = 24;
let MX, MY;
quandSecteur(() => {
  MX = Math.ceil(LARGEUR);
  MY = Math.ceil(HAUTEUR);
});

export class Sol {
  constructor(terrain, T, qualite) {
    this.terrain = terrain;
    this.groupe = new THREE.Group();
    this.blocs = [];
    this.fin = qualite === 'Légère' ? 0.75 : 0.5;
    // Vue : une petite image par camp, adoucie dans le temps.
    this.masque = new Uint8Array(MX * MY * 4);
    this.carte = new THREE.DataTexture(this.masque, MX, MY, THREE.RGBAFormat);
    this.carte.magFilter = this.carte.minFilter = THREE.LinearFilter;
    this.#peindre(0, 0, MX - 1, MY - 1);
    VOILE.uTaille.value.set(LARGEUR, HAUTEUR);
    VOILE.uTout.value = 0;
    this.matiere = this.#matiere(T);
    for (let j = 0; j * BLOC < HAUTEUR; j++) for (let i = 0; i * BLOC < LARGEUR; i++) this.#bloc(i, j);
    this.#lointain(T);
    this.#eau(T);
    this.fumee = new Fumee(terrain, qualite);
    this.groupe.add(this.fumee.mesh);
  }

  vue(v) {
    if (!this.va) {
      const f = () => {
        const t = new THREE.DataTexture(new Uint8Array(v.l * v.h), v.l, v.h, THREE.RedFormat);
        t.magFilter = t.minFilter = THREE.LinearFilter;
        t.unpackAlignment = 1;
        return t;
      };
      this.va = f();
      this.vb = f();
      VOILE.uVueAvant.value = this.va;
      VOILE.uVue.value = this.vb;
    }
    // L'ancienne vue devient le départ du fondu.
    const m = VOILE.uVueMele.value,
      a = this.va.image.data,
      b = this.vb.image.data,
      neuf = !this.vueRecue;
    for (let i = 0; i < a.length; i++) a[i] = a[i] + (b[i] - a[i]) * m;
    const vu = this.#poches(v);
    for (let j = 0; j < v.h; j++)
      for (let i = 0; i < v.l; i++) {
        // léger flou : des bords doux
        let s = 0,
          n = 0;
        for (let q = -1; q <= 1; q++)
          for (let p = -1; p <= 1; p++) {
            const x = i + p,
              y = j + q;
            if (x < 0 || y < 0 || x >= v.l || y >= v.h) continue;
            const w = p || q ? 1 : 2;
            s += vu[y * v.l + x] * w;
            n += w;
          }
        b[j * v.l + i] = s / n;
      }
    if (neuf) a.set(b);
    this.vl = v.l;
    this.vueRecue = true;
    this.va.needsUpdate = this.vb.needsUpdate = true;
    VOILE.uVueMele.value = 0;
  }

  /** Ce point est-il en vue en ce moment ? */
  voit(x, y) {
    return !!this.vueRecue && this.vb.image.data[Math.floor(y / 2) * this.vl + Math.floor(x / 2)] > 127;
  }

  /** Un fond de trou qu'on ne voit pas, au milieu d'un terrain bien vu, reste dans la pénombre : pas de
      puits noir isolé. Seules les grandes zones inconnues sont noires. */
  #poches({ l, h, grille }) {
    const r = new Uint8Array(l * h),
      fait = new Uint8Array(l * h),
      pile = [];
    for (let d = 0; d < l * h; d++) {
      if (grille[d]) {
        r[d] = 255;
        continue;
      }
      if (fait[d]) continue;
      const zone = [d];
      fait[d] = 1;
      pile.push(d);
      let bord = false;
      while (pile.length) {
        const k = pile.pop(),
          i = k % l,
          j = (k / l) | 0;
        if (!i || !j || i === l - 1 || j === h - 1) bord = true;
        for (const q of [k - 1, k + 1, k - l, k + l]) {
          if (q < 0 || q >= l * h || Math.abs((q % l) - i) > 1 || fait[q] || grille[q]) continue;
          fait[q] = 1;
          zone.push(q);
          pile.push(q);
        }
      }
      if (!bord && zone.length < 60) for (const k of zone) r[k] = 138;
    }
    return r;
  }

  avancer(dt) {
    VOILE.uVueMele.value = Math.min(1, VOILE.uVueMele.value + dt * 1.6);
    this.fumee.avancer(dt);
  }
  /** Pour un spectateur : ni noir, ni fumée. */
  toutVoir() {
    VOILE.uTout.value = 1;
    this.fumee.mesh.visible = false;
  }

  /** Une zone a été creusée : on refait les blocs touchés. */
  refaire([x0, y0, x1, y1]) {
    this.#peindre(
      Math.max(0, Math.floor(x0) - 3),
      Math.max(0, Math.floor(y0) - 3),
      Math.min(MX - 1, Math.ceil(x1) + 3),
      Math.min(MY - 1, Math.ceil(y1) + 3),
    );
    for (const b of this.blocs)
      if (b.x < x1 + 1 && b.x + BLOC > x0 - 1 && b.y < y1 + 1 && b.y + BLOC > y0 - 1) b.sale = true;
    // Une tranchée qui traverse une flaque la vide.
    for (const [m, a] of this.flaques)
      if (a.visible && m.x > x0 - m.r && m.x < x1 + m.r && m.y > y0 - m.r && m.y < y1 + m.r)
        for (let k = 0; k < 40; k++) {
          const q = Math.sqrt(k / 40) * m.r,
            g = k * 2.4;
          if (this.terrain.profondeur(m.x + Math.cos(g) * q, m.y + Math.sin(g) * q) > 0.4) {
            a.visible = false;
            break;
          }
        }
  }
  rafraichir(max = 2) {
    for (const b of this.blocs)
      if (b.sale && max-- > 0) {
        b.sale = false;
        this.#mailler(b);
      }
  }

  // --- maillage ---------------------------------------------------------------------------------

  #bloc(i, j) {
    const b = { x: i * BLOC, y: j * BLOC, mesh: new THREE.Mesh(new THREE.BufferGeometry(), this.matiere) };
    b.mesh.receiveShadow = true;
    b.mesh.castShadow = true;
    this.#mailler(b);
    this.groupe.add(b.mesh);
    this.blocs.push(b);
  }

  #mailler(b) {
    const t = this.terrain;
    let fin = false;
    for (let y = b.y; y <= b.y + BLOC && !fin; y += 1)
      for (let x = b.x; x <= b.x + BLOC; x += 1)
        if (t.profondeur(Math.min(x, LARGEUR), Math.min(y, HAUTEUR)) > 0.02) {
          fin = true;
          break;
        }
    const pas = fin ? this.fin : 1,
      n = Math.round(BLOC / pas),
      m = n + 3,
      pos = new Float32Array(m * m * 3),
      nor = new Int8Array(m * m * 3); // un rang de plus tout autour : la jupe
    const h = (x, y) => t.sol(borner(x, 0, LARGEUR), borner(y, 0, HAUTEUR));
    let k = 0;
    for (let j = -1; j <= n + 1; j++)
      for (let i = -1; i <= n + 1; i++, k++) {
        const jupe = i < 0 || j < 0 || i > n || j > n,
          x = borner(b.x + borner(i, 0, n) * pas, 0, LARGEUR),
          y = borner(b.y + borner(j, 0, n) * pas, 0, HAUTEUR);
        pos[k * 3] = x;
        pos[k * 3 + 1] = h(x, y) - (jupe ? 1.2 : 0);
        pos[k * 3 + 2] = y;
        const e = 0.4,
          dx = (h(x + e, y) - h(x - e, y)) / (2 * e),
          dy = (h(x, y + e) - h(x, y - e)) / (2 * e),
          l = 127 / Math.hypot(dx, 1, dy);
        nor[k * 3] = -dx * l;
        nor[k * 3 + 1] = l;
        nor[k * 3 + 2] = -dy * l;
      }
    const idx = new Uint16Array((m - 1) * (m - 1) * 6);
    let o = 0;
    for (let j = 0; j < m - 1; j++)
      for (let i = 0; i < m - 1; i++) {
        const a = j * m + i;
        idx[o++] = a;
        idx[o++] = a + m;
        idx[o++] = a + 1;
        idx[o++] = a + 1;
        idx[o++] = a + m;
        idx[o++] = a + m + 1;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    b.mesh.geometry.dispose();
    b.mesh.geometry = g;
  }

  /** R : herbe, G : humidité, B : creux (ombre), A : terre retournée. */
  #peindre(x0, y0, x1, y1) {
    const t = this.terrain,
      m = this.masque;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = (y * MX + x) * 4,
          h = t.sol(x, y);
        let s = 0;
        for (let a = 0; a < 6; a++)
          s += t.sol(
            borner(x + Math.cos(a * 1.047) * 2.2, 0, LARGEUR),
            borner(y + Math.sin(a * 1.047) * 2.2, 0, HAUTEUR),
          );
        const creux = s / 6 - h,
          prof = t.profondeur(x, y),
          milieu = Math.abs(y - HAUTEUR / 2) / (HAUTEUR / 2);
        const herbe =
          lisse(0.54, 0.74, relief(x / 21, y / 21, 3, 61) + (milieu - 0.45) * 0.16 + lisse(3, 8, h) * 0.1) *
          (1 - lisse(0.05, 0.4, Math.abs(creux))) *
          (1 - lisse(0.02, 0.2, prof));
        m[k] = herbe * 255;
        m[k + 1] = borner(lisse(0.35, 1.3, creux) * 0.9 + lisse(0.45, 0.8, bruit(x / 6, y / 6, 9)) * 0.35, 0, 1) * 255;
        m[k + 2] = (borner(1 - creux * 0.3, 0.42, 1.12) / 1.12) * 255;
        let bord = 0;
        for (const [a, b] of [
          [1.7, 0],
          [-1.7, 0],
          [0, 1.7],
          [0, -1.7],
        ])
          bord = Math.max(bord, t.profondeur(borner(x + a, 0, LARGEUR), borner(y + b, 0, HAUTEUR)));
        m[k + 3] = borner(Math.max(lisse(0.1, 1.2, bord) * 0.85, lisse(0.2, 0.9, creux) * 0.5), 0, 1) * 255;
      }
    this.carte.needsUpdate = true;
  }

  // --- matière -------------------------------------------------------------------------------------

  #matiere(T) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, VOILE, {
        uCarte: { value: this.carte },
        uBoue: { value: T.boue },
        uBoueN: { value: T.boue_n },
        uTerre: { value: T.terre },
        uTerreN: { value: T.terre_n },
      });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMonde; varying vec3 vNormaleMonde;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvMonde = (modelMatrix * vec4(transformed,1.)).xyz; vNormaleMonde = normalize(mat3(modelMatrix) * objectNormal);',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
        varying vec3 vMonde; varying vec3 vNormaleMonde; uniform sampler2D uCarte,uBoue,uBoueN,uTerre,uTerreN; ${GLSL_VOILE}
        vec3 mN; float mRug; float mVu;
        // Chaque zone pioche un autre morceau de la photo : la répétition ne se voit pas.
        vec3 varie(sampler2D t, vec2 p, float e){ float l=bruitV(p*.21+3.)*8.; float i=floor(l), f=fract(l); vec2 a=sin(vec2(3.,7.)*(i+1.)), b=sin(vec2(3.,7.)*(i+2.)); vec2 u=p/e, dx=dFdx(u), dy=dFdy(u); vec3 A=textureGrad(t,u+a,dx,dy).rgb, B=textureGrad(t,u+b,dx,dy).rgb; return mix(A,B,smoothstep(.25,.75,f-.12*dot(A-B,vec3(1.)))); }
      `,
        )
        .replace(
          '#include <map_fragment>',
          `
        vec2 p = vMonde.xz; vec4 c = texture2D(uCarte, (p+.5)/uTaille);
        // Hors du secteur, la carte ne dit plus rien : l'herbe pousse au hasard au lieu de s'étirer en bandes.
        c = mix(c, vec4(smoothstep(.46,.70,bruitV(p*.047+31.)*.7+bruitV(p*.13+9.)*.3), smoothstep(.62,.9,bruitV(p*.17+5.))*.35, .89, 0.), smoothstep(0.,9.,length(max(max(-p,p-uTaille),0.)))); float pente = 1. - vNormaleMonde.y;
        float grand = bruitV(p*.045)*.6+bruitV(p*.16)*.4, paroi = smoothstep(.34,.58,pente), retournee = c.a;
        // Sur une paroi, la photo se projette de face, selon la vraie direction du triangle : la normale adoucie se trompe dans les angles, et la boue s'étire.
        vec3 face = abs(cross(dFdx(vMonde),dFdy(vMonde))); vec2 murX = vMonde.zy/2.6, murZ = vMonde.xy/2.6; float cote = smoothstep(.35,.65,face.x/(face.x+face.z+1e-9));
        vec3 boue = varie(uBoue,p,5.0), terre = varie(uTerre,p,3.6), nb = varie(uBoueN,p,5.0), nt = varie(uTerreN,p,3.6);
        vec3 sol = mix(boue*vec3(.60,.555,.50), terre*vec3(.80,.70,.575), retournee); mN = mix(nb,nt,retournee);
        sol = mix(sol, mix(texture2D(uBoue,murZ).rgb,texture2D(uBoue,murX).rgb,cote)*vec3(.66,.57,.46), paroi); mN = mix(mN, mix(texture2D(uBoueN,murZ).rgb,texture2D(uBoueN,murX).rgb,cote), paroi);
        sol *= mix(.72,1.26,grand); sol = mix(sol, sol*vec3(1.12,1.0,.82), bruitV(p*.09+7.)*.8);
        // Herbe morte, par touffes.
        float touffe = smoothstep(.34,.70,c.r*.92+(bruitV(p*1.3)-.5)*.62+(bruitV(p*6.)-.5)*.42);
        vec3 herbe = mix(vec3(.050,.056,.026),vec3(.135,.120,.062),bruitV(p*11.)*.55+bruitV(p*.7+4.)*.45)*(.45+2.2*dot(boue,vec3(.33)));
        sol = mix(sol, herbe, touffe*.78);
        sol = mix(vec3(dot(sol,vec3(.3,.59,.11))), sol, .58)*vec3(1.0,.985,.95);
        // Mouillé : plus sombre et brillant.
        float eau = smoothstep(.25,.85,c.g+(bruitV(p*.8)-.5)*.35)*(1.-touffe); sol *= mix(1.,.60,eau); mRug = mix(.94,.34,eau*eau);
        sol *= mix(.62,1.05,smoothstep(.40,.98,c.b*1.12));
        mVu = vuEn(p);
        diffuseColor.rgb = sol;
      `,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mRug;')
        .replace(
          '#include <normal_fragment_maps>',
          `vec3 dn = mN*2.-1.; vec3 nm = normalize(vNormaleMonde + vec3(dn.x,0.,-dn.y)*.80); normal = normalize((viewMatrix*vec4(nm,0.)).xyz);`,
        );
    };
    const poser = m.onBeforeCompile;
    m.onBeforeCompile = (s) => {
      poser(s);
      s.fragmentShader = noircir(s.fragmentShader, 'mVu');
    };
    m.customProgramCacheKey = () => 'sol';
    return m;
  }

  /** La campagne autour du secteur : on ne voit pas le bord du monde. */
  /** Le paysage autour : une couronne dont le premier rang est exactement le bord du secteur. Plus loin que la
      vue ne porte, il s'enfonce un peu : ses grandes facettes ne percent pas la fumée. */
  #lointain() {
    const t = this.terrain,
      tour = [],
      rangs = [0, 0.7, 1.6, 3, 5, 8, 12, 17, 24, 33, 45, 60, 80, 105, 135, 170, 215, 270, 340, 420],
      cote = (x0, y0, dx, dy, l, nx, ny) => {
        for (let k = 0; k < l; k += 0.5) tour.push([x0 + dx * k, y0 + dy * k, nx, ny]);
      };
    const coin = (x, y, a) => {
      for (let k = 0; k <= 10; k++) {
        const q = ((a + (k / 10) * 90) * Math.PI) / 180;
        tour.push([x, y, Math.cos(q), Math.sin(q)]);
      }
    };
    cote(0, 0, 1, 0, LARGEUR, 0, -1);
    coin(LARGEUR, 0, -90);
    cote(LARGEUR, 0, 0, 1, HAUTEUR, 1, 0);
    coin(LARGEUR, HAUTEUR, 0);
    cote(LARGEUR, HAUTEUR, -1, 0, LARGEUR, 0, 1);
    coin(0, HAUTEUR, 90);
    cote(0, HAUTEUR, 0, -1, HAUTEUR, -1, 0);
    coin(0, 0, 180);
    const n = tour.length,
      m = rangs.length,
      pos = new Float32Array(n * m * 3),
      nor = new Int8Array(n * m * 3),
      idx = [];
    let k = 0;
    for (const r of rangs)
      for (const [x0, y0, nx, ny] of tour) {
        const x = x0 + nx * r,
          y = y0 + ny * r,
          e = Math.max(0.4, r * 0.06),
          dx = (t.alentour(x + e, y) - t.alentour(x - e, y)) / (2 * e),
          dy = (t.alentour(x, y + e) - t.alentour(x, y - e)) / (2 * e),
          l = 127 / Math.hypot(dx, 1, dy);
        pos[k] = x;
        pos[k + 1] = t.alentour(x, y) - 4 * lisse(34, 110, r);
        pos[k + 2] = y;
        nor[k] = -dx * l;
        nor[k + 1] = l;
        nor[k + 2] = -dy * l;
        k += 3;
      }
    for (let r = 0; r < m - 1; r++)
      for (let q = 0; q < n; q++) {
        const a = r * n + q,
          b = r * n + ((q + 1) % n);
        idx.push(a, b, a + n, b, b + n, a + n);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const a = (this.autour = new THREE.Mesh(g, this.matiere));
    a.receiveShadow = true;
    this.groupe.add(a);
  }

  #eau(T) {
    this.eau = new THREE.MeshPhysicalMaterial({
      color: 0x4d4838,
      roughness: 0.1,
      metalness: 0,
      ior: 1.7,
      specularIntensity: 1,
      envMapIntensity: 2.4,
      transparent: true,
      opacity: 0.86,
      normalMap: T.terre_n,
      normalScale: new THREE.Vector2(0.09, 0.09),
    });
    this.eau.userData.cle = 'eau';
    voiler(this.eau);
    this.flaques = [];
    for (const m of this.terrain.mares) {
      if (m.x < m.r || m.y < m.r || m.x > LARGEUR - m.r || m.y > HAUTEUR - m.r) continue;
      const a = new THREE.Mesh(new THREE.CircleGeometry(m.r, 28), this.eau);
      a.rotation.x = -Math.PI / 2;
      a.position.set(m.x, m.z, m.y);
      a.receiveShadow = true;
      this.groupe.add(a);
      this.flaques.push([m, a]);
    }
  }
}
