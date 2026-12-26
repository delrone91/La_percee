// Le moteur de rendu, unique pour tout le jeu : mur des menus, champ de bataille et interface.

import * as THREE from 'three';
import { chargerTextures } from './ressources.js';

export const SOLEIL = new THREE.Vector3(-0.62, 0.66, 0.42).normalize();

const CIEL = `varying vec3 d; uniform vec3 s; float b(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+vec2(1,1),vec2(127.1,311.7))))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }
void main(){ vec3 n=normalize(d); float h=max(n.y,0.); vec2 p=n.xz/(h+.22); float c=b(p*1.6)*.5+b(p*3.7)*.3+b(p*8.)*.2; vec3 k=mix(vec3(.50,.45,.375),vec3(.33,.39,.47),smoothstep(0.,.55,h)); k=mix(k,vec3(.62,.59,.54),smoothstep(.42,.75,c)*.75*smoothstep(.02,.2,h)); float a=max(dot(n,s),0.); k+=vec3(1.,.78,.5)*(pow(a,6.)*.45+pow(a,60.)*1.6); if(n.y<0.) k=mix(vec3(.50,.45,.375),vec3(.16,.13,.095),smoothstep(0.,-.25,n.y)); gl_FragColor=vec4(k,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export const creerCiel = () => {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { s: { value: SOLEIL } },
      vertexShader:
        'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: CIEL,
    }),
  );
  m.frustumCulled = false;
  return m;
};

export class Moteur {
  static async creer(toile, qualite) {
    const T = await chargerTextures(window.TEXTURES, qualite === 'Légère' ? 2 : 8);
    return new Moteur(toile, T, window.MODELES, qualite);
  }

  constructor(toile, T, M, qualite) {
    this.T = T;
    this.M = M;
    this.qualite = qualite;
    this.toile = toile;
    this.l = 1440;
    this.h = 810;
    this.fin = 1;
    const r = (this.rendu = new THREE.WebGLRenderer({
      canvas: toile,
      antialias: true,
      powerPreference: 'high-performance',
    }));
    r.autoClear = false;
    r.info.autoReset = false;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    const s = new THREE.Scene();
    s.add(creerCiel());
    const p = new THREE.PMREMGenerator(r);
    this.environnement = p.fromScene(s, 0.02, 0.5, 900).texture;
    p.dispose();
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
  }

  /** l, h : taille de la fenêtre, en points d'écran. La finesse dépend de la qualité et de la machine. */
  taille(l, h) {
    const k =
      this.fin *
      ({ Légère: 0.75, Belle: Math.min(1.75, Math.max(1, devicePixelRatio)) }[this.qualite] ||
        Math.min(1.25, devicePixelRatio));
    this.l = l;
    this.h = h;
    this.rendu.setPixelRatio(1);
    this.rendu.setSize(Math.max(2, Math.round(l * k)), Math.max(2, Math.round(h * k)), false);
    this.px = Math.round(h * k);
  }
  /** Compile les matières d'avance, en parallèle : sinon la première image se fait attendre. */
  preparer(...l) {
    return Promise.all(l.map(([scene, camera]) => this.rendu.compileAsync(scene, camera)));
  }
  debut() {
    this.rendu.info.reset();
    this.rendu.setScissorTest(false);
    this.rendu.clear();
  }
  dessiner(scene, camera, profondeur = true) {
    if (profondeur) this.rendu.clearDepth();
    this.rendu.render(scene, camera);
  }
  /** Limite le dessin à un rectangle de la fenêtre (en fractions, origine en haut à gauche). */
  limiter(z) {
    const r = this.rendu;
    if (!z) return r.setScissorTest(false);
    const c = r.domElement;
    r.setScissorTest(true);
    r.setScissor(
      Math.floor(z.x * c.width),
      Math.floor((1 - z.y - z.h) * c.height),
      Math.ceil(z.l * c.width),
      Math.ceil(z.h * c.height),
    );
  }
}
