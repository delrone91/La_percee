// Le brouillard de guerre : ce qu'on ne voit pas disparaît sous une fumée grise qui dérive. C'est un vrai
// volume : pour chaque pixel, on avance dans une couche de fumée posée sur le relief, on additionne sa
// densité (un bruit en 3D, cotonneux) et la lumière du soleil qui la traverse.

import * as THREE from 'three';
import { LARGEUR, HAUTEUR } from '../commun/terrain.js';
import { borner, creerAlea } from '../commun/alea.js';
import { VOILE } from './ressources.js';
import { SOLEIL } from './moteur.js';

const MARGE = 420, EPAISSEUR = 11, PAS = { 'Légère': 16, Normale: 30, Belle: 44 };

/** Des volutes en 3D qui se répètent sans raccord : des boules de coton à plusieurs échelles. */
let volutes = null;
function creerVolutes() {
  if (volutes) return volutes; const n = 48, d = new Uint8Array(n * n * n * 2), A = creerAlea(41);
  const boules = (f) => {                                          // distance au point le plus proche, un point par case
    const p = Float32Array.from({ length: f * f * f * 3 }, A), v = new Float32Array(n * n * n); let o = 0;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o++) {
      const X = x / n * f, Y = y / n * f, Z = z / n * f, i = X | 0, j = Y | 0, k = Z | 0; let m = 9;
      for (let c = k - 1; c <= k + 1; c++) for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) { const q = (((c + f) % f * f + (b + f) % f) * f + (a + f) % f) * 3, u = a + p[q] - X, w = b + p[q + 1] - Y, t = c + p[q + 2] - Z, e = u * u + w * w + t * t; if (e < m) m = e; }
      v[o] = 1 - Math.min(1, Math.sqrt(m));
    } return v;
  };
  const a = boules(4), b = boules(8), c = boules(15); for (let i = 0; i < a.length; i++) { d[i * 2] = borner((a[i] * 0.60 + b[i] * 0.28 + c[i] * 0.12 - 0.16) * 1.55, 0, 1) * 255; d[i * 2 + 1] = borner((b[i] * 0.55 + c[i] * 0.45 - 0.14) * 1.5, 0, 1) * 255; }
  const t = volutes = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

/** Le relief, pour que la fumée épouse les bosses et s'arrête au sol. */
function creerRelief(terrain) {
  const { nx, ny, base } = terrain, d = new Uint16Array(nx * ny); let bas = Infinity, haut = -Infinity; for (let i = 0; i < d.length; i++) { d[i] = THREE.DataUtils.toHalfFloat(base[i]); bas = Math.min(bas, base[i]); haut = Math.max(haut, base[i]); }
  const t = new THREE.DataTexture(d, nx, ny, THREE.RedFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 2; t.needsUpdate = true; return { t, bas, haut, taille: new THREE.Vector2(nx, ny) };
}

export class Fumee {
  constructor(terrain, qualite) {
    const r = creerRelief(terrain), y0 = r.bas - 2, y1 = r.haut + EPAISSEUR, g = new THREE.BoxGeometry(LARGEUR + 2 * MARGE, y1 - y0, HAUTEUR + 2 * MARGE); g.translate(LARGEUR / 2, (y0 + y1) / 2, HAUTEUR / 2); this.relief = r.t; this.temps = { value: 0 };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, defines: { PAS: PAS[qualite] || PAS.Normale, ...(qualite === 'Légère' ? {} : { OMBRES: 1 }) },
      uniforms: { ...VOILE, uVolutes: { value: creerVolutes() }, uRelief: { value: r.t }, uReliefT: { value: r.taille }, uTemps: this.temps, uSoleil: { value: SOLEIL }, uBornes: { value: new THREE.Vector2(y0, y1) } },
      vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: /* glsl */`
        varying vec3 vP; uniform highp sampler3D uVolutes; uniform sampler2D uVue, uVueAvant, uRelief; uniform vec2 uTaille, uReliefT, uBornes; uniform vec3 uSoleil; uniform float uVueMele, uTemps; uniform mat4 projectionMatrix;
        const float E = ${EPAISSEUR.toFixed(1)};
        float sol(vec2 p){ return textureLod(uRelief,(clamp(p,vec2(0.),uReliefT-1.)+.5)/uReliefT,0.).r; }
        // Ce qui est caché : 0 là où on voit, 1 dans l'inconnu et hors du secteur.
        float cache(vec2 p){ vec2 u=p/uTaille, h=max(max(-p,p-uTaille),0.); return 1.-mix(textureLod(uVueAvant,u,0.).r,textureLod(uVue,u,0.).r,uVueMele)*(1.-smoothstep(2.,32.,length(h))); }
        // Densité à une hauteur donnée (0 au sol, 1 au sommet) : pleine en bas, déchirée en haut.
        float densite(vec3 p, float hr, float c){
          vec3 v=vec3(uTemps*.95,-uTemps*.10,uTemps*.30); float gros=textureLod(uVolutes,(p+v*.7).zxy*vec3(.0061,.0061,.010),0.).r, a=textureLod(uVolutes,(p+v)*vec3(.0205,.036,.0205),0.).r, b=textureLod(uVolutes,(p+v*1.6).xzy*vec3(.071,.071,.095)+a*.10,0.).g;
          float d=a*.62+b*.26+gros*.30, bord=smoothstep(.06,.56,c+(a-.5)*.30); return smoothstep(0.,.34,d-mix(.10,.92,pow(hr,.85))-(1.-bord)*.75)*bord;
        }
        void main(){
          vec3 o=cameraPosition, r=normalize(vP-o); float loin=length(vP-o), t=0.; if(o.y>uBornes.y) t=(uBornes.y-o.y)/min(r.y,-1e-4); if(t>=loin) discard;
          float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), a=0., tz=-1., mince=E/float(PAS)*2.1; vec3 somme=vec3(0.); bool premier=true;
          for(int i=0;i<PAS*2;i++){
            vec3 p=o+r*t; float h=p.y-sol(p.xz); if(h<0.||t>loin||a>.985) break;
            if(h>E){ t+=max(mince,(h-E)*.72/max(.25,-r.y+.35)); continue; }                       // au-dessus de la couche : on descend vite
            float pas=mince*clamp(1./max(.16,abs(r.y)),1.,3.4)*(1.+t*.0035); if(premier){ premier=false; t+=pas*grain; continue; }
            float c=cache(p.xz); if(c<.05){ t+=pas*1.5; continue; }
            float hr=h/E, d=densite(p,hr,c);
            if(d>.01){
              #ifdef OMBRES
                vec3 q=p+uSoleil*3.2; float ombre=exp(-2.1*densite(q,clamp((q.y-sol(q.xz))/E,0.,1.),c));
              #else
                float ombre=.35+.65*hr;
              #endif
              // Lumière du ciel par le haut, soleil doré à travers les volutes, liseré vers le soleil.
              float dos=pow(max(dot(r,uSoleil),0.),5.); vec3 k=mix(vec3(.036,.035,.035),vec3(.088,.086,.085),hr)+vec3(.205,.182,.152)*ombre*(.42+.58*hr)*(1.+dos*1.4);
              k=mix(k,vec3(.135,.130,.123),1.-exp(-t*.0022));                                       // au loin, elle se fond dans la brume
              float al=1.-exp(-d*pas*.62); somme+=(1.-a)*al*k; a+=(1.-a)*al; if(tz<0.&&a>.35) tz=t;
            }
            t+=pas;
          }
          if(a<.004) discard; vec3 z=o+r*(tz<0.?t-.6:tz); vec4 e=projectionMatrix*viewMatrix*vec4(z,1.); gl_FragDepth=clamp(e.z/e.w*.5+.5,0.,1.);      // ce qui est devant la fumée reste devant
          gl_FragColor=vec4(somme/a,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }

  avancer(dt) { this.temps.value += dt; }
}
