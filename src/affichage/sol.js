// Le sol : boue, herbe morte, terre retournée, eau croupie, et le noir là où on ne voit rien.

import * as THREE from 'three';
import { LARGEUR, HAUTEUR } from '../commun/terrain.js';
import { relief, bruit, lisse, borner } from '../commun/alea.js';
import { VOILE, GLSL_VOILE, noircir, voiler } from './ressources.js';
import { Fumee } from './fumee.js';

const BLOC = 24, MX = Math.ceil(LARGEUR), MY = Math.ceil(HAUTEUR), MARGE = 170;

export class Sol {
  constructor(terrain, T, qualite) {
    this.terrain = terrain; this.groupe = new THREE.Group(); this.blocs = []; this.fin = qualite === 'Légère' ? 0.75 : 0.5;
    // Vue : une petite image par camp, adoucie dans le temps.
    this.masque = new Uint8Array(MX * MY * 4); this.carte = new THREE.DataTexture(this.masque, MX, MY, THREE.RGBAFormat);
    this.carte.magFilter = this.carte.minFilter = THREE.LinearFilter; this.#peindre(0, 0, MX - 1, MY - 1);
    VOILE.uTaille.value.set(LARGEUR, HAUTEUR); VOILE.uTout.value = 0;
    this.matiere = this.#matiere(T);
    for (let j = 0; j * BLOC < HAUTEUR; j++) for (let i = 0; i * BLOC < LARGEUR; i++) this.#bloc(i, j);
    this.#lointain(T); this.#eau(T); this.fumee = new Fumee(terrain, qualite); this.groupe.add(this.fumee.mesh);
  }

  vue(v) {
    if (!this.va) {
      const f = () => { const t = new THREE.DataTexture(new Uint8Array(v.l * v.h), v.l, v.h, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; return t; };
      this.va = f(); this.vb = f(); VOILE.uVueAvant.value = this.va; VOILE.uVue.value = this.vb;
    }
    // L'ancienne vue devient le départ du fondu.
    const m = VOILE.uVueMele.value, a = this.va.image.data, b = this.vb.image.data, neuf = !this.vueRecue;
    for (let i = 0; i < a.length; i++) a[i] = a[i] + (b[i] - a[i]) * m;
    const vu = this.#poches(v);
    for (let j = 0; j < v.h; j++) for (let i = 0; i < v.l; i++) {        // léger flou : des bords doux
      let s = 0, n = 0;
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const x = i + p, y = j + q; if (x < 0 || y < 0 || x >= v.l || y >= v.h) continue; const w = p || q ? 1 : 2; s += vu[y * v.l + x] * w; n += w; }
      b[j * v.l + i] = s / n;
    }
    if (neuf) a.set(b);
    this.vl = v.l; this.vueRecue = true; this.va.needsUpdate = this.vb.needsUpdate = true; VOILE.uVueMele.value = 0;
  }

  /** Ce point est-il en vue en ce moment ? */
  voit(x, y) { return !!this.vueRecue && this.vb.image.data[Math.floor(y / 2) * this.vl + Math.floor(x / 2)] > 127; }

  /** Un fond de trou qu'on ne voit pas, au milieu d'un terrain bien vu, reste dans la pénombre : pas de
      puits noir isolé. Seules les grandes zones inconnues sont noires. */
  #poches({ l, h, grille }) {
    const r = new Uint8Array(l * h), fait = new Uint8Array(l * h), pile = [];
    for (let d = 0; d < l * h; d++) {
      if (grille[d]) { r[d] = 255; continue; } if (fait[d]) continue; const zone = [d]; fait[d] = 1; pile.push(d); let bord = false;
      while (pile.length) { const k = pile.pop(), i = k % l, j = (k / l) | 0; if (!i || !j || i === l - 1 || j === h - 1) bord = true; for (const q of [k - 1, k + 1, k - l, k + l]) { if (q < 0 || q >= l * h || Math.abs((q % l) - i) > 1 || fait[q] || grille[q]) continue; fait[q] = 1; zone.push(q); pile.push(q); } }
      if (!bord && zone.length < 60) for (const k of zone) r[k] = 138;
    }
    return r;
  }

  avancer(dt) { VOILE.uVueMele.value = Math.min(1, VOILE.uVueMele.value + dt * 1.6); this.fumee.avancer(dt); }
  /** Pour un spectateur : ni noir, ni fumée. */
  toutVoir() { VOILE.uTout.value = 1; this.fumee.mesh.visible = false; }

  /** Une zone a été creusée : on refait les blocs touchés. */
  refaire([x0, y0, x1, y1]) {
    this.#peindre(Math.max(0, Math.floor(x0) - 3), Math.max(0, Math.floor(y0) - 3), Math.min(MX - 1, Math.ceil(x1) + 3), Math.min(MY - 1, Math.ceil(y1) + 3));
    for (const b of this.blocs) if (b.x < x1 + 1 && b.x + BLOC > x0 - 1 && b.y < y1 + 1 && b.y + BLOC > y0 - 1) b.sale = true;
    // Une tranchée qui traverse une flaque la vide.
    for (const [m, a] of this.flaques) if (a.visible && m.x > x0 - m.r && m.x < x1 + m.r && m.y > y0 - m.r && m.y < y1 + m.r) for (let k = 0; k < 40; k++) { const q = Math.sqrt(k / 40) * m.r, g = k * 2.4; if (this.terrain.profondeur(m.x + Math.cos(g) * q, m.y + Math.sin(g) * q) > 0.4) { a.visible = false; break; } }
  }
  rafraichir(max = 2) { for (const b of this.blocs) if (b.sale && max-- > 0) { b.sale = false; this.#mailler(b); } }

  // --- maillage ---------------------------------------------------------------------------------

  #bloc(i, j) {
    const b = { x: i * BLOC, y: j * BLOC, mesh: new THREE.Mesh(new THREE.BufferGeometry(), this.matiere) };
    b.mesh.receiveShadow = true; b.mesh.castShadow = true; this.#mailler(b); this.groupe.add(b.mesh); this.blocs.push(b);
  }

  #mailler(b) {
    const t = this.terrain; let fin = false;
    for (let y = b.y; y <= b.y + BLOC && !fin; y += 1) for (let x = b.x; x <= b.x + BLOC; x += 1) if (t.profondeur(Math.min(x, LARGEUR), Math.min(y, HAUTEUR)) > 0.02) { fin = true; break; }
    const pas = fin ? this.fin : 1, n = Math.round(BLOC / pas), m = n + 3, pos = new Float32Array(m * m * 3), nor = new Int8Array(m * m * 3);   // un rang de plus tout autour : la jupe
    const h = (x, y) => t.sol(borner(x, 0, LARGEUR), borner(y, 0, HAUTEUR)); let k = 0;
    for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++, k++) {
      const jupe = i < 0 || j < 0 || i > n || j > n, x = borner(b.x + borner(i, 0, n) * pas, 0, LARGEUR), y = borner(b.y + borner(j, 0, n) * pas, 0, HAUTEUR);
      pos[k * 3] = x; pos[k * 3 + 1] = h(x, y) - (jupe ? 1.2 : 0); pos[k * 3 + 2] = y;
      const e = 0.4, dx = (h(x + e, y) - h(x - e, y)) / (2 * e), dy = (h(x, y + e) - h(x, y - e)) / (2 * e), l = 127 / Math.hypot(dx, 1, dy);
      nor[k * 3] = -dx * l; nor[k * 3 + 1] = l; nor[k * 3 + 2] = -dy * l;
    }
    const idx = new Uint16Array((m - 1) * (m - 1) * 6); let o = 0;
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; idx[o++] = a; idx[o++] = a + m; idx[o++] = a + 1; idx[o++] = a + 1; idx[o++] = a + m; idx[o++] = a + m + 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    b.mesh.geometry.dispose(); b.mesh.geometry = g;
  }

  /** R : herbe, G : humidité, B : creux (ombre), A : terre retournée. */
  #peindre(x0, y0, x1, y1) {
    const t = this.terrain, m = this.masque;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = (y * MX + x) * 4, h = t.sol(x, y); let s = 0;
      for (let a = 0; a < 6; a++) s += t.sol(borner(x + Math.cos(a * 1.047) * 2.2, 0, LARGEUR), borner(y + Math.sin(a * 1.047) * 2.2, 0, HAUTEUR));
      const creux = s / 6 - h, prof = t.profondeur(x, y), milieu = Math.abs(y - HAUTEUR / 2) / (HAUTEUR / 2);
      const herbe = lisse(0.54, 0.74, relief(x / 21, y / 21, 3, 61) + (milieu - 0.45) * 0.16 + lisse(3, 8, h) * 0.10) * (1 - lisse(0.05, 0.4, Math.abs(creux))) * (1 - lisse(0.02, 0.2, prof));
      m[k] = herbe * 255; m[k + 1] = borner(lisse(0.35, 1.3, creux) * 0.9 + lisse(0.45, 0.8, bruit(x / 6, y / 6, 9)) * 0.35, 0, 1) * 255;
      m[k + 2] = borner(1 - creux * 0.30, 0.42, 1.12) / 1.12 * 255;
      let bord = 0; for (const [a, b] of [[1.7, 0], [-1.7, 0], [0, 1.7], [0, -1.7]]) bord = Math.max(bord, t.profondeur(borner(x + a, 0, LARGEUR), borner(y + b, 0, HAUTEUR)));
      m[k + 3] = borner(Math.max(lisse(0.1, 1.2, bord) * 0.85, lisse(0.2, 0.9, creux) * 0.5), 0, 1) * 255;
    }
    this.carte.needsUpdate = true;
  }

  // --- matière -------------------------------------------------------------------------------------

  #matiere(T) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, VOILE, { uCarte: { value: this.carte }, uBoue: { value: T.boue }, uBoueN: { value: T.boue_n }, uTerre: { value: T.terre }, uTerreN: { value: T.terre_n } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde; varying vec3 vNormaleMonde;').replace('#include <project_vertex>', '#include <project_vertex>\nvMonde = (modelMatrix * vec4(transformed,1.)).xyz; vNormaleMonde = normalize(mat3(modelMatrix) * objectNormal);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vMonde; varying vec3 vNormaleMonde; uniform sampler2D uCarte,uBoue,uBoueN,uTerre,uTerreN; ${GLSL_VOILE}
        vec3 mN; float mRug; float mVu;
        // Chaque zone pioche un autre morceau de la photo : la répétition ne se voit pas.
        vec3 varie(sampler2D t, vec2 p, float e){ float l=bruitV(p*.21+3.)*8.; float i=floor(l), f=fract(l); vec2 a=sin(vec2(3.,7.)*(i+1.)), b=sin(vec2(3.,7.)*(i+2.)); vec2 u=p/e, dx=dFdx(u), dy=dFdy(u); vec3 A=textureGrad(t,u+a,dx,dy).rgb, B=textureGrad(t,u+b,dx,dy).rgb; return mix(A,B,smoothstep(.25,.75,f-.12*dot(A-B,vec3(1.)))); }
      `).replace('#include <map_fragment>', `
        vec2 p = vMonde.xz; vec4 c = texture2D(uCarte, (p+.5)/uTaille); float pente = 1. - vNormaleMonde.y;
        float grand = bruitV(p*.045)*.6+bruitV(p*.16)*.4, paroi = smoothstep(.34,.58,pente), retournee = c.a;
        vec2 mur = abs(vNormaleMonde.x) > abs(vNormaleMonde.z) ? vMonde.zy : vMonde.xy;
        vec3 boue = varie(uBoue,p,5.0), terre = varie(uTerre,p,3.6), nb = varie(uBoueN,p,5.0), nt = varie(uTerreN,p,3.6);
        vec3 sol = mix(boue*vec3(.60,.555,.50), terre*vec3(.80,.70,.575), retournee); mN = mix(nb,nt,retournee);
        sol = mix(sol, texture2D(uBoue,mur/2.6).rgb*vec3(.66,.57,.46), paroi); mN = mix(mN, texture2D(uBoueN,mur/2.6).rgb, paroi);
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
      `).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mRug;')
        .replace('#include <normal_fragment_maps>', `vec3 dn = mN*2.-1.; vec3 nm = normalize(vNormaleMonde + vec3(dn.x,0.,-dn.y)*.80); normal = normalize((viewMatrix*vec4(nm,0.)).xyz);`);
    };
    const poser = m.onBeforeCompile; m.onBeforeCompile = (s) => { poser(s); s.fragmentShader = noircir(s.fragmentShader, 'mVu'); };
    m.customProgramCacheKey = () => 'sol'; return m;
  }

  /** La campagne autour du secteur : on ne voit pas le bord du monde. */
  #lointain() {
    const n = 90, g = new THREE.PlaneGeometry(LARGEUR + 2 * MARGE, HAUTEUR + 2 * MARGE, n, n); g.rotateX(-Math.PI / 2); g.translate(LARGEUR / 2, 0, HAUTEUR / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getZ(i), d = Math.max(-x, x - LARGEUR, -y, y - HAUTEUR, 0), b = this.terrain.hauteur(borner(x, 0, LARGEUR), borner(y, 0, HAUTEUR));
      p.setY(i, d <= 0 ? -9 : b * Math.exp(-d / 30) + (relief(x / 60 + 9, y / 60 + 9, 3, 4) - 0.4) * 24 * lisse(6, 150, d) - 0.12);
    }
    g.computeVertexNormals(); const a = new THREE.Mesh(g, this.matiere); a.receiveShadow = true; this.groupe.add(a);
  }

  #eau(T) {
    this.eau = new THREE.MeshPhysicalMaterial({ color: 0x4d4838, roughness: 0.10, metalness: 0, ior: 1.7, specularIntensity: 1, envMapIntensity: 2.4, transparent: true, opacity: 0.86, normalMap: T.terre_n, normalScale: new THREE.Vector2(0.09, 0.09) }); this.eau.userData.cle = 'eau'; voiler(this.eau);
    this.flaques = []; for (const m of this.terrain.mares) { const a = new THREE.Mesh(new THREE.CircleGeometry(m.r, 28), this.eau); a.rotation.x = -Math.PI / 2; a.position.set(m.x, m.z, m.y); a.receiveShadow = true; this.groupe.add(a); this.flaques.push([m, a]); }
  }
}
