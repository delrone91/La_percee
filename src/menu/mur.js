// Le mur de calcaire : relief réel, plaques taillées et gravées, ouverture brisée, objets accrochés.
// Unité : 100 points du cadre de l'écran. Le mur est dans le plan z = 0 et regarde vers +z.

import * as THREE from 'three';
import { geometrie } from '../affichage/ressources.js';
import { Nuee } from '../affichage/effets.js';
import { creerAlea, relief, bruit, lisse, borner } from '../commun/alea.js';
import { Gravure, TITRE } from './gravure.js';

export const U = 100, CHAMP = 30, LARGE = 30, HAUT = 20;
const TUILE = 10.5, TUILE2 = 7.7, PAS = 0.075;

/** Relief de la roche, lu dans les photos. Continu sur tout le mur. */
class Roche {
  constructor(T) { this.a = this.#lire(T.falaise_h.image); this.b = this.#lire(T.roc_h.image); }
  #lire(im) { const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, v = new Float32Array(n * n); let s = 0; for (let i = 0; i < v.length; i++) s += v[i] = d[i * 4] / 255; s /= v.length; for (let i = 0; i < v.length; i++) v[i] -= s; return v; }
  #en(t, u, v) { const n = 512; u = (u - Math.floor(u)) * n; v = (1 - (v - Math.floor(v))) * n; const i = u | 0, j = v | 0, a = u - i, b = v - j, I = i % n, J = j % n, I1 = (i + 1) % n, J1 = (j + 1) % n; return (t[J * n + I] * (1 - a) + t[J * n + I1] * a) * (1 - b) + (t[J1 * n + I] * (1 - a) + t[J1 * n + I1] * a) * b; }
  mele(x, y) { return lisse(0.50, 0.62, relief(x / 6 + 40, y / 6 + 40, 3, 5)); }
  hauteur(x, y) { const m = this.mele(x, y); return this.#en(this.a, x / TUILE, y / TUILE) * 1.15 * (1 - m) + this.#en(this.b, x / TUILE2 + 0.37, y / TUILE2) * 0.75 * m + (relief(x / 7 + 9, y / 7 + 9, 3, 7) - 0.5) * 0.75; }
}

const PARS = /* glsl */`
varying vec3 vRepos; varying float vMele; varying float vCassure;
uniform sampler2D uFal,uFalN,uRoc,uRocN,uTai,uTaiN,uGrav,uMasque; uniform vec4 uCadre; uniform vec2 uTexel; uniform float uAllume;
float bm(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+vec2(1,1),vec2(127.1,311.7))))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }
vec3 gN;`;
const COULEUR = /* glsl */`
vec2 p=vRepos.xy; vec2 uc=(p-uCadre.xy)/uCadre.zw; bool dans=all(greaterThan(uc,vec2(0.)))&&all(lessThan(uc,vec2(1.)));
float me=smoothstep(.35,.65,vMele+(bm(p*3.)-.5)*.5);
vec3 a=texture2D(uFal,p/${TUILE.toFixed(1)}).rgb, b=texture2D(uRoc,p/${TUILE2.toFixed(1)}+vec2(.37,0.)).rgb; vec3 na=texture2D(uFalN,p/${TUILE.toFixed(1)}).rgb*2.-1., nb=texture2D(uRocN,p/${TUILE2.toFixed(1)}+vec2(.37,0.)).rgb*2.-1.;
vec3 roc=mix(a,b,me); float lr=dot(roc,vec3(.3,.59,.11)); roc=mix(vec3(lr),roc,.58); roc=mix(roc,vec3(.36,.33,.285),.20); roc*=vec3(1.,.965,.90)*mix(.62,1.06,bm(p*.33)*.6+bm(p*.9)*.4)*.80; vec3 n=mix(na,nb,me);
// La cassure fraîche est plus claire.
vec3 geo=normalize(cross(dFdx(vRepos),dFdy(vRepos))+1e-6), po=pow(abs(geo),vec3(4.)); po/=po.x+po.y+po.z; vec3 fr=(texture2D(uTai,vRepos.zy/2.6).rgb*po.x+texture2D(uTai,vRepos.xz/2.6).rgb*po.y+texture2D(uTai,p/2.6).rgb*po.z)*vec3(.92,.86,.75), fr2=texture2D(uRoc,vRepos.zy/3.1).rgb*po.x+texture2D(uRoc,vRepos.xz/3.1).rgb*po.y+texture2D(uRoc,p/3.1).rgb*po.z;
fr=mix(fr,fr2*.72,.5)*mix(.60,1.08,bm(p*1.9+vRepos.z*2.)); roc=mix(roc,fr,vCassure*.92); n=mix(n,vec3(0.,0.,1.),vCassure*.8);
float taille=0., creux=0.; vec4 g=vec4(0.);
if(dans){
  float d=texture2D(uMasque,uc).r+(bm(p*7.)-.5)*.10+(bm(p*19.)-.5)*.06; taille=smoothstep(.47,.53,d);
  vec3 ta=texture2D(uTai,p/5.2).rgb*.55+texture2D(uTai,p.yx/3.1+.3).rgb*.45; ta=mix(vec3(dot(ta,vec3(.3,.59,.11))),ta,.62)*vec3(1.36,1.32,1.20)*mix(.86,1.08,bm(p*.7+3.)); vec3 nt=(texture2D(uTaiN,p/5.2).rgb*2.-1.)*vec3(.75,.75,1.);
  // Coups de ciseau en biais, comme sur une vraie pierre dressée.
  float cis=bm(vec2(dot(p,vec2(.86,.5))*9.,dot(p,vec2(-.5,.86))*52.)); nt.xy+=(cis-.5)*vec2(-.09,.16); ta*=.975+.05*cis;
  roc=mix(roc,ta,taille); n=mix(n,nt,taille); roc*=1.-.55*smoothstep(.26,.47,d)*(1.-taille);
  g=texture2D(uGrav,uc); vec4 gl=texture2D(uGrav,uc-vec2(uTexel.x,0.)),gr=texture2D(uGrav,uc+vec2(uTexel.x,0.)),gb=texture2D(uGrav,uc-vec2(0.,uTexel.y)),gh=texture2D(uGrav,uc+vec2(0.,uTexel.y));
  creux=g.r; n.xy+=vec2(gr.r-gl.r,gh.r-gb.r)*1.5; float grain=mix(.62+.62*bm(p*46.)*bm(p*21.+5.),1.25,smoothstep(.1,.5,g.r));
  roc=mix(roc,roc*vec3(.075,.055,.036),clamp(g.r*1.25,0.,.98));
  float cb=clamp(g.g*grain*1.25,0.,1.), cr=clamp(g.b*grain*1.25,0.,1.); roc=mix(roc,mix(vec3(.030,.110,.400),vec3(.007,.036,.160),clamp(g.r*1.4,0.,1.)),cb); roc=mix(roc,mix(vec3(.34,.030,.018),vec3(.120,.008,.004),clamp(g.r*1.4,0.,1.)),cr);
}
diffuseColor.rgb=roc; gN=n; float mrug=mix(.93,.86,taille);`;

export class Mur {
  constructor(moteur) {
    this.moteur = moteur; const { T } = moteur; this.scene = new THREE.Scene(); this.scene.environment = moteur.environnement; this.scene.environmentIntensity = 0.42; this.roche = new Roche(T); this.sections = new Map(); this.temps = 0; this.objets = [];
    this.c = new THREE.PerspectiveCamera(CHAMP, 16 / 9, 0.3, 120); this.vise = { x: 0, y: 0 }; this.v = { x: 0, y: 0, dx: 0, dy: 0, d: 15, sec: 0 }; this.avance = 0;
    const s = this.soleil = new THREE.DirectionalLight(0xffe3b8, 4.3), o = s.shadow; s.castShadow = true; const t = moteur.qualite === 'Légère' ? 1024 : moteur.qualite === 'Belle' ? 4096 : 2048; o.mapSize.set(t, t); o.bias = -0.0004; o.normalBias = 0.022; o.radius = 3; o.camera.near = 1; o.camera.far = 60;
    this.scene.add(s, s.target, new THREE.HemisphereLight(0xc4d2e6, 0x57462f, 0.75)); this.lueur = new THREE.PointLight(0xdfe8f2, 6, 9, 1.7); this.scene.add(this.lueur);
    this.poussiere = new Nuee(260, false); this.poussiere.points.renderOrder = 9; this.scene.add(this.poussiere.points); this.repos = new Map();
  }

  // --- matière ------------------------------------------------------------------------------------

  #matiere(grav, masque, cadre) {
    const { T } = this.moteur, m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    const u = m.userData.u = { uFal: { value: T.falaise }, uFalN: { value: T.falaise_n }, uRoc: { value: T.roc }, uRocN: { value: T.roc_n }, uTai: { value: T.taille }, uTaiN: { value: T.taille_n }, uGrav: { value: grav }, uMasque: { value: masque }, uCadre: { value: cadre }, uTexel: { value: new THREE.Vector2(1 / grav.image.width, 1 / grav.image.height) }, uAllume: { value: 0 } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float mele; attribute float cassure; varying vec3 vRepos; varying float vMele; varying float vCassure;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRepos=position; vMele=mele; vCassure=cassure;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <map_fragment>', COULEUR).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mrug;')
        .replace('#include <normal_fragment_maps>', 'vec3 tx=normalize(dFdx(-vViewPosition)*dFdy(vRepos.y)-dFdy(-vViewPosition)*dFdx(vRepos.y)); vec3 X=normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz), Y=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); normal=normalize(normal+(X*gN.x+Y*gN.y)*.95);').replace('vec3 tx=normalize(dFdx(-vViewPosition)*dFdy(vRepos.y)-dFdy(-vViewPosition)*dFdx(vRepos.y)); ', '');
    };
    m.customProgramCacheKey = () => 'mur'; return m;
  }

  // --- une section du mur : un écran -----------------------------------------------------------------

  /** d : { l, h, plaques, trou, fissures } en points du cadre ; ox, oy : place du centre sur le mur. */
  section(nom, d, ox, oy) {
    this.enlever(nom); const { l, h } = d, s = { nom, d, ox, oy, groupe: new THREE.Group(), objets: new Map() }; this.sections.set(nom, s); this.scene.add(s.groupe);
    const X = (px) => ox + (px - l / 2) / U, Y = (py) => oy + (h / 2 - py) / U; s.X = X; s.Y = Y; s.gravure = new Gravure(l, h, this.moteur.qualite === 'Légère' ? 1.5 : 2);
    const P = s.plaques = (d.plaques || []).map(([x, y, w, k]) => ({ x0: X(x), y0: Y(y + k), x1: X(x + w), y1: Y(y), z: 0 })), dist = (p, x, y) => Math.min(x - p.x0, p.x1 - x, y - p.y0, p.y1 - y);
    for (const p of P) { let z = 0, n = 0; for (let y = p.y0; y < p.y1; y += 0.3) for (let x = p.x0; x < p.x1; x += 0.3, n++) z += this.roche.hauteur(x, y); p.z = z / n - 0.10; }
    const bord = (x, y) => (relief(x * 1.5, y * 1.5, 3, 31) - 0.5) * 0.42, H = s.hauteur = (x, y) => { let z = this.roche.hauteur(x, y); for (const p of P) { const q = dist(p, x, y); if (q < -0.6) continue; z += (p.z - z) * lisse(-0.06, 0.10, q + bord(x, y)); } return z; };
    // Distance au bord des plaques, pour une déchirure nette dans le dessin.
    const ml = Math.round(l / 1.5), mh = Math.round(h / 1.5), md = new Uint8Array(ml * mh); for (const p of P) for (let j = 0; j < mh; j++) { const y = oy - h / 2 / U + (j + 0.5) / mh * h / U; if (y < p.y0 - 0.7 || y > p.y1 + 0.7) continue; for (let i = 0; i < ml; i++) { const x = ox - l / 2 / U + (i + 0.5) / ml * l / U; if (x < p.x0 - 0.7 || x > p.x1 + 0.7) continue; const v = borner(0.5 + (dist(p, x, y) + bord(x, y)) * 1.3, 0, 1) * 255; if (v > md[j * ml + i]) md[j * ml + i] = v; } }
    const masque = new THREE.DataTexture(md, ml, mh, THREE.RedFormat); masque.magFilter = masque.minFilter = THREE.LinearFilter; masque.unpackAlignment = 1; masque.needsUpdate = true; s.masque = masque;
    s.matiere = this.#matiere(s.gravure.texture, masque, new THREE.Vector4(ox - l / 2 / U, oy - h / 2 / U, l / U, h / U));
    s.trou = d.trou ? this.#contour(d.trou.map(([x, y]) => [X(x), Y(y)])) : null; this.#maillage(s, H); if (s.trou) this.#cassure(s, H); return s;
  }

  enlever(nom) { const s = this.sections.get(nom); if (!s) return; this.scene.remove(s.groupe); s.groupe.traverse((o) => { if (o.geometry && !o.geometry.userData.partage) o.geometry.dispose(); }); s.matiere.dispose(); s.masque.dispose(); s.gravure.texture.dispose(); this.objets = this.objets.filter((o) => o.section !== s); this.sections.delete(nom); }

  #contour(p) { const r = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d / 0.27)); for (let k = 0; k < n; k++) r.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }); let aire = 0; r.forEach(([x, y], i) => { const [u, v] = r[(i + 1) % r.length]; aire += x * v - u * y; }); if (aire < 0) r.reverse(); return r; }
  static dedans(p, x, y) { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, e] = p[j]; if ((b > y) !== (e > y) && x < (c - a) * (y - b) / (e - b) + a) d = !d; } return d; }
  static ecart(p, x, y) { let m = Infinity; for (const [a, b] of p) { const d = (a - x) ** 2 + (b - y) ** 2; if (d < m) m = d; } return Math.sqrt(m); }

  #maillage(s, H) {
    const { ox, oy } = s, pas = this.moteur.qualite === 'Légère' ? PAS * 1.6 : PAS, nx = Math.round(LARGE / pas), ny = Math.round(HAUT / pas), n = (nx + 1) * (ny + 1), z = new Float32Array(n), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), me = new Float32Array(n); let k = 0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, k++) { const x = ox - LARGE / 2 + i / nx * LARGE, y = oy - HAUT / 2 + j / ny * HAUT; z[k] = H(x, y); pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z[k]; me[k] = this.roche.mele(x, y); }
    k = 0; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, k++) { const dx = (z[k + (i < nx ? 1 : 0)] - z[k - (i ? 1 : 0)]) / (pas * (i && i < nx ? 2 : 1)), dy = (z[k + (j < ny ? nx + 1 : 0)] - z[k - (j ? nx + 1 : 0)]) / (pas * (j && j < ny ? 2 : 1)), l = Math.hypot(dx, dy, 1); nor[k * 3] = -dx / l; nor[k * 3 + 1] = -dy / l; nor[k * 3 + 2] = 1 / l; }
    const idx = new Uint32Array(nx * ny * 6), t = s.trou; let o = 0, b = null; if (t) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of t) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; if (t) { const x = pos[a * 3] + pas / 2, y = pos[a * 3 + 1] + pas / 2; if (x > b[0] - 0.8 && x < b[2] + 0.8 && y > b[1] - 0.8 && y < b[3] + 0.8 && (Mur.dedans(t, x, y) || Mur.ecart(t, x, y) < 0.66)) continue; } idx[o++] = a; idx[o++] = a + 1; idx[o++] = a + nx + 1; idx[o++] = a + 1; idx[o++] = a + nx + 2; idx[o++] = a + nx + 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('mele', new THREE.BufferAttribute(me, 1)); g.setAttribute('cassure', new THREE.BufferAttribute(new Float32Array(n), 1)); g.setIndex(new THREE.BufferAttribute(idx.slice(0, o), 1));
    const m = s.mesh = new THREE.Mesh(g, s.matiere); m.receiveShadow = true; m.castShadow = true; m.frustumCulled = false; s.groupe.add(m);
  }

  /** Les bords du trou : la tranche du mur, taillée à grands éclats. */
  #cassure(s, H) {
    const p = s.trou, n = p.length, A = creerAlea(Math.round(p[0][0] * 100) + 5), nv = [[0.92, 0], [0.62, 0], [0.34, -0.20], [0.10, -0.52], [-0.02, -0.95], [0.12, -1.7]], R = [];
    for (let i = 0; i < n; i++) { const a = p[(i + n - 2) % n], b = p[(i + 2) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[1] - a[1]) / l, uy = -(b[0] - a[0]) / l; R.push(nv.map(([e, z], k) => { const q = e + (A() - 0.5) * [0.10, 0.10, 0.15, 0.15, 0.12, 0.3][k], x = p[i][0] + ux * q, y = p[i][1] + uy * q; return [x, y, k < 2 ? H(x, y) + (k ? 0.035 : 0.012) : z + (k === 2 ? H(p[i][0] + ux * 0.6, p[i][1] + uy * 0.6) * 0.8 : 0) + (A() - 0.5) * 0.22]; })); }
    const pos = [], ca = [], tri = (a, b, c, k) => { pos.push(...a, ...b, ...c); ca.push(...k); }; for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n]; for (let k = 0; k < nv.length - 1; k++) { const u = k > 1 ? 1 : k ? 0.35 : 0, v = k ? 1 : 0.35; if ((i + k) % 2) { tri(a[k], a[k + 1], b[k], [u, v, u]); tri(b[k], a[k + 1], b[k + 1], [u, v, v]); } else { tri(a[k], a[k + 1], b[k + 1], [u, v, v]); tri(a[k], b[k + 1], b[k], [u, v, u]); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('mele', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1)); g.setAttribute('cassure', new THREE.Float32BufferAttribute(ca, 1)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, s.matiere.clone()); m.material.onBeforeCompile = s.matiere.onBeforeCompile; m.material.customProgramCacheKey = () => 'murcasse'; m.material.side = THREE.DoubleSide; m.receiveShadow = true; const br = s.breche = new THREE.Group(); s.groupe.add(br); br.add(m);
    // Des blocs restés pris dans la brèche.
    for (let k = 0; k < 17; k++) { const i = Math.floor((k + A() * 0.7) / 17 * n) % n, a = p[(i + n - 2) % n], b = p[(i + 2) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = 0.42 + A() * 0.55, x = p[i][0] + (b[1] - a[1]) / l * e, y = p[i][1] - (b[0] - a[0]) / l * e, o = this.piece('eclat' + (k % 6)); if (s.plaques.some((q) => x > q.x0 - 0.3 && x < q.x1 + 0.3 && y > q.y0 - 0.3 && y < q.y1 + 0.3)) continue; o.position.set(x, y, H(x, y) - 0.05 - A() * 0.10); o.rotation.set(A() * 6, A() * 6, A() * 6); o.scale.setScalar(0.30 + A() * A() * 0.75); br.add(o); }
  }

  // --- le bouchon : le mur encore intact, prêt à voler en éclats ------------------------------------------

  boucher(nom, impact) {
    const s = this.sections.get(nom), A = creerAlea(77), H = s.hauteur, G = [], n0 = s.trou.length; s.breche.visible = false;
    // Un peu plus grand que la brèche : tant qu'on n'a pas frappé, le mur paraît intact.
    const p = s.trou.map((q, i) => { const a = s.trou[(i + n0 - 6) % n0], b = s.trou[(i + 6) % n0], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] + (b[1] - a[1]) / l * 0.80, q[1] - (b[0] - a[0]) / l * 0.80]; }); let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of p) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
    while (G.length < 46) { const x = b[0] + A() * (b[2] - b[0]), y = b[1] + A() * (b[3] - b[1]), pres = Math.hypot(x - impact[0], y - impact[1]); if (Mur.dedans(p, x, y) && A() < 1.1 - pres * 0.16) G.push([x, y]); }
    s.bouchon = new THREE.Group(); s.eclats = []; s.groupe.add(s.bouchon);
    G.forEach((c, i) => {
      let q = p.map((v) => [...v]); G.forEach((e, j) => { if (j === i || q.length < 3) return; const mx = (c[0] + e[0]) / 2, my = (c[1] + e[1]) / 2, nx = e[0] - c[0], ny = e[1] - c[1], r = [], f = (v) => (v[0] - mx) * nx + (v[1] - my) * ny; q.forEach((v, k) => { const w = q[(k + 1) % q.length], a = f(v), d = f(w); if (a <= 0) r.push(v); if ((a < 0 && d > 0) || (a > 0 && d < 0)) { const t = a / (a - d); r.push([v[0] + (w[0] - v[0]) * t, v[1] + (w[1] - v[1]) * t]); } }); q = r; });
      if (q.length < 3 || Math.abs(THREE.ShapeUtils.area(q.map((v) => new THREE.Vector2(...v)))) < 0.03) return; const h2 = q.map((v) => new THREE.Vector2(...v)), tr = THREE.ShapeUtils.triangulateShape(h2, []), pos = [], ca = [], ep = 0.35 + A() * 0.35, F = (v) => [v[0], v[1], H(...v)], D = (v) => [c[0] + (v[0] - c[0]) * 0.86, c[1] + (v[1] - c[1]) * 0.86, H(...v) - ep];
      const nor = [], N = (v) => { const e = 0.06, x = (H(v[0] + e, v[1]) - H(v[0] - e, v[1])) / (2 * e), y = (H(v[0], v[1] + e) - H(v[0], v[1] - e)) / (2 * e), l = Math.hypot(x, y, 1); return [-x / l, -y / l, 1 / l]; };
      const face = (a, d, e) => { const l = [Math.hypot(a[0] - d[0], a[1] - d[1]), Math.hypot(d[0] - e[0], d[1] - e[1]), Math.hypot(e[0] - a[0], e[1] - a[1])], k = l.indexOf(Math.max(...l)); if (l[k] > 0.15) { const [u, v, w] = [[a, d, e], [d, e, a], [e, a, d]][k], m = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]; face(u, m, w); face(m, v, w); return; } for (const v of [a, d, e]) { pos.push(...F(v)); nor.push(...N(v)); ca.push(0); } };
      const add = (a, d, e) => { const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...d).sub(new THREE.Vector3(...a)), new THREE.Vector3(...e).sub(new THREE.Vector3(...a))).normalize(); pos.push(...a, ...d, ...e); for (let k = 0; k < 3; k++) { nor.push(n.x, n.y, n.z); ca.push(1); } };
      for (const [a, d, e] of tr) { face(q[a], q[d], q[e]); add(D(q[a]), D(q[e]), D(q[d])); } q.forEach((v, k) => { const w = q[(k + 1) % q.length]; add(F(v), D(v), F(w)); add(F(w), D(v), D(w)); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('mele', new THREE.Float32BufferAttribute(pos.filter((_, k) => k % 3 === 0).map((x, k) => this.roche.mele(x, pos[k * 3 + 1])), 1)); g.setAttribute('cassure', new THREE.Float32BufferAttribute(ca, 1));
      const m = new THREE.Mesh(g, s.matiere); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; s.bouchon.add(m); s.eclats.push({ m, c: new THREE.Vector3(c[0], c[1], H(...c) - ep / 2), p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(), l: Math.hypot(c[0] - impact[0], c[1] - impact[1]), t: -1 });
    });
  }

  percer(nom, x, y) { const s = this.sections.get(nom); if (!s || !s.eclats) return; s.breche.visible = true; for (const e of s.eclats) { const d = new THREE.Vector3(e.c.x - x, e.c.y - y, 0), l = Math.max(0.3, d.length()), f = 1 / (0.6 + l * 0.35); e.t = -l * 0.035; e.v.set(d.x / l * 3.2 * f + (Math.random() - 0.5) * 2, d.y / l * 3.0 * f + 1.5 + Math.random() * 2, (Math.random() < 0.72 ? -1 : 0.75) * (5 + Math.random() * 6) * f); e.w.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7); } this.secousse = 1; for (let i = 0; i < 90; i++) this.#poudre(x + (Math.random() - 0.5) * 3.4, y + (Math.random() - 0.5) * 2.8, 1 + Math.random() * 1.6); }
  #poudre(x, y, k = 1) { const R = Math.random; this.poussiere.ajouter({ x, y, z: 0.4 + R() * 0.6, vx: (R() - 0.5) * 4 * k, vy: (R() - 0.35) * 3 * k, vz: R() * 3 * k, g: 0.8, frein: 2.2, v: 1.2 + R() * 2.6, s0: 0.5, s1: 2.2 + R() * 2.4, c: [0.60, 0.54, 0.44], a: 0.32 }); }

  // --- objets --------------------------------------------------------------------------------------------------

  piece(nom) {
    const { T, M } = this.moteur; let r = this.repos.get(nom);
    if (!r && nom === 'bille') { const g = new THREE.SphereGeometry(0.155, 32, 24); g.userData.partage = true; r = { g, m: new THREE.MeshStandardMaterial({ color: 0xd9a94e, metalness: 1, roughness: 0.24, roughnessMap: T.sifflet_arm, envMapIntensity: 3 }) }; this.repos.set(nom, r); }       // curseurs de laiton
    if (!r) { const g = geometrie(M.accessoires[nom]); g.clearGroups(); g.userData.partage = true; const eclat = nom.startsWith('eclat'); r = { g, m: new THREE.MeshStandardMaterial({ map: T[nom], normalMap: T[nom + '_n'], roughnessMap: T[nom + '_arm'], metalnessMap: T[nom + '_arm'], roughness: 1, metalness: 1, envMapIntensity: eclat ? 1 : 3.2, color: eclat ? 0x8d857a : 0xffffff }) }; this.repos.set(nom, r); }
    const m = new THREE.Mesh(r.g, r.m); m.castShadow = m.receiveShadow = true; return m;
  }

  /** o : { nom, x, y, rot, ech, z, zone } en points du cadre, rot en degrés. */
  accrocher(nomSection, o) {
    const s = this.sections.get(nomSection), g = new THREE.Group(), m = o.nom === 'pioche' ? this.#pioche(o.titre) : this.piece(o.nom); g.add(m); const x = s.X(o.x), y = s.Y(o.y); let z = -Infinity; for (let a = 0; a < 9; a++) z = Math.max(z, s.hauteur(x + (a % 3 - 1) * 0.4 * o.ech, y + ((a / 3 | 0) - 1) * 0.4 * o.ech));
    g.position.set(x, y, z + (o.z ?? 0.12)); g.rotation.set(o.rx || 0, o.ry || 0, (o.rot || 0) * Math.PI / 180); g.scale.setScalar(o.ech || 1); s.groupe.add(g); const e = { ...o, section: s, g, m, base: g.position.clone(), rz: g.rotation.z, a: 0, but: 0, elan: 0, phase: x * 1.7 }; s.objets.set(o.cle || o.nom, e); this.objets.push(e); return e;
  }

  /** La pioche : le fer vient de Blender, le manche se fait ici pour que le titre reste modifiable. */
  #pioche(titre) {
    const { T } = this.moteur, g = new THREE.Group(), fer = this.piece('pioche'); g.add(fer); const A = 44, L = 150, x0 = -17, x1 = 0.55, pos = [], nor = [], uv = [], idx = [];
    for (let i = 0; i <= L; i++) for (let k = 0; k <= A; k++) { const t = i / L, x = x0 + (x1 - x0) * t, a = k / A * Math.PI * 2, r = 0.50 + 0.035 * lisse(0.8, 1, t) - 0.02 * Math.sin(t * 9) + (bruit(x * 0.8, 3, 1) - 0.5) * 0.02, w = (Math.abs(Math.cos(a)) ** 2.5 + Math.abs(Math.sin(a)) ** 2.5) ** (-1 / 2.5), y = Math.sin(a) * r * w, z = Math.cos(a) * 0.37 * w; pos.push(x, y, z); nor.push(0, Math.sin(a) / 0.5, Math.cos(a) / 0.37); uv.push(a / 6.283 * 1.1, x / 2.6); if (i < L && k < A) { const q = i * (A + 1) + k; idx.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2); } }
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); h.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); h.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); h.setIndex(idx); h.normalizeNormals();
    const c = document.createElement('canvas'); c.width = 2048; c.height = 300; const q = c.getContext('2d'); q.fillStyle = '#000'; q.fillRect(0, 0, 2048, 300); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; let t = 246; q.letterSpacing = '40px'; do { q.font = `400 ${t}px ${TITRE}`; t -= 4; } while (q.measureText(titre).width > 1960); q.fillText(titre, 1040, 166); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.NoColorSpace; tx.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map: T.manche, normalMap: T.manche_n, roughness: 0.55, metalness: 0, color: 0xf0c890, normalScale: new THREE.Vector2(0.7, 0.7) });
    m.onBeforeCompile = (s) => { s.uniforms.uTitre = { value: tx }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM; uniform sampler2D uTitre; vec2 gT;').replace('#include <map_fragment>', '#include <map_fragment>\nvec2 ut=vec2((vM.x+7.95)/6.9,(vM.y+.505)/1.01); float gt=0.; gT=vec2(0.); if(vM.z>0.&&ut.x>0.&&ut.x<1.&&ut.y>0.&&ut.y<1.){ vec2 e=vec2(1./2048.,1./300.)*1.6; gt=texture2D(uTitre,ut).r; gT=vec2(texture2D(uTitre,ut+vec2(e.x,0.)).r-texture2D(uTitre,ut-vec2(e.x,0.)).r,texture2D(uTitre,ut+vec2(0.,e.y)).r-texture2D(uTitre,ut-vec2(0.,e.y)).r); } diffuseColor.rgb*=mix(vec3(1.),vec3(.10,.055,.030),gt*.93); float crasse=fract(sin(floor(vM.x*3.)*91.)*47.); diffuseColor.rgb*=.90+.12*sin(vM.x*1.3+vM.y*2.)*crasse;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(normalize((viewMatrix*modelMatrixF*vec4(1.,0.,0.,0.)).xyz)*gT.x+normalize((viewMatrix*modelMatrixF*vec4(0.,1.,0.,0.)).xyz)*gT.y)*1.3);').replace('varying vec3 vM; uniform', 'uniform mat4 modelMatrixF; varying vec3 vM; uniform'); s.uniforms.modelMatrixF = { value: b.matrixWorld }; };
    m.customProgramCacheKey = () => 'manche'; const b = new THREE.Mesh(h, m); b.castShadow = b.receiveShadow = true; g.add(b); return g;
  }

  // --- image par image --------------------------------------------------------------------------------------------

  /** Cadre la section : tout le cadre reste visible, le reste de la fenêtre montre la suite du mur. */
  cadrer(l, h, d) { const a = l / h, H = Math.max(d.h, d.l / a) / U; this.c.aspect = a; this.c.updateProjectionMatrix(); this.v.d = H / 2 / Math.tan(CHAMP * Math.PI / 360); this.H = H; }

  animer(dt, souris) {
    this.temps += dt; const v = this.v, k = 1 - Math.exp(-dt * 3.4); v.x += (this.vise.x - v.x) * k; v.y += (this.vise.y - v.y) * k; v.dx += (souris.x * 0.62 - v.dx) * (1 - Math.exp(-dt * 2.6)); v.dy += (souris.y * 0.40 - v.dy) * (1 - Math.exp(-dt * 2.6)); this.secousse = (this.secousse || 0) * Math.exp(-dt * 4.2); const t = this.temps, q = this.secousse * 0.30, sx = Math.sin(t * 61) * q, sy = Math.sin(t * 47 + 1) * q, z = v.d * (1 - this.avance), mx = Math.sin(t * 0.31) * 0.05, my = Math.sin(t * 0.23 + 1) * 0.04, ax = this.avanceX || 0, ay = this.avanceY || 0, e = this.avance;
    this.c.position.set(v.x + v.dx + mx + sx + ax * e, v.y + v.dy + my + sy + ay * e, z); this.c.lookAt(v.x + sx + ax * e, v.y + sy + ay * e, z - v.d); this.c.updateMatrixWorld();
    const s = this.soleil, r = Math.min(13, Math.max(this.H * this.c.aspect, this.H) / 2 + 1.5), o = s.shadow.camera; s.target.position.set(v.x, v.y, 0); s.position.set(v.x - 9.5, v.y + 10.5, 10.5); if (Math.abs(o.right - r) > 0.3) { o.left = o.bottom = -r; o.right = o.top = r; o.updateProjectionMatrix(); }
    for (const x of this.sections.values()) x.groupe.visible = Math.abs(x.ox - v.x) < LARGE / 2 + this.H * this.c.aspect / 2 && Math.abs(x.oy - v.y) < HAUT / 2 + this.H / 2;
    // Les objets se décollent du mur quand on les survole.
    for (const x of this.objets) { x.a += (x.but - x.a) * (1 - Math.exp(-dt * 11)); x.elan *= Math.exp(-dt * 3.2); if (x.fige) continue; x.g.position.set(x.base.x, x.base.y + x.a * 0.05, x.base.z + x.a * 0.34); x.g.rotation.z = x.rz + Math.sin(t * 13 + x.phase) * x.elan * 0.10 + x.a * 0.035; x.g.rotation.y = (x.ry || 0) + x.a * v.dx * 0.22; }
    for (const x of this.sections.values()) if (x.eclats && x.eclats[0] && x.eclats.some((c) => c.t !== -1)) { let vif = false; for (const c of x.eclats) { c.t += dt; if (c.t < 0) { vif = true; continue; } if (c.t > 2.6) { c.m.visible = false; continue; } vif = true; c.v.y -= 11 * dt; c.p.addScaledVector(c.v, dt); c.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(c.w.x * dt, c.w.y * dt, c.w.z * dt))); c.m.matrix.compose(c.c.clone().add(c.p), c.q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-c.c.x, -c.c.y, -c.c.z)); if (Math.random() < dt * 1.5) this.#poudre(c.c.x + c.p.x, c.c.y + c.p.y, 0.4); } if (!vif) { x.groupe.remove(x.bouchon); x.bouchon.traverse((m) => m.geometry?.dispose()); x.bouchon = null; x.eclats = null; } }
    this.poussiere.avancer(dt);
  }

  dessiner(profondeur) { this.poussiere.points.material.uniforms.e.value = this.moteur.px * 1.9; this.moteur.dessiner(this.scene, this.c, profondeur); }
  /** Position d'un point du cadre dans la fenêtre, en fractions. */
  projeter(s, px, py, z = 0.1) { const p = new THREE.Vector3(s.X(px), s.Y(py), z).project(this.c); return [(p.x + 1) / 2, (1 - p.y) / 2]; }
}
