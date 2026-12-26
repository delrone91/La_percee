// La roche du mur : son relief, lu dans les photos, et sa couleur, calculée par la carte graphique.

import { lisse, relief } from '../commun/alea.js';

const TUILE = 10.5, // taille d'une photo de falaise sur le mur ; TUILE2, de la seconde roche
  TUILE2 = 7.7;

/** Relief de la roche, lu dans les photos. Continu sur tout le mur. */
export class Roche {
  constructor(T) {
    this.a = this.#lire(T.falaise_h.image);
    this.b = this.#lire(T.roc_h.image);
  }
  #lire(im) {
    const n = 512,
      c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data,
      v = new Float32Array(n * n);
    let s = 0;
    for (let i = 0; i < v.length; i++) s += v[i] = d[i * 4] / 255;
    s /= v.length;
    for (let i = 0; i < v.length; i++) v[i] -= s;
    return v;
  }
  #en(t, u, v) {
    const n = 512;
    u = (u - Math.floor(u)) * n;
    v = (1 - (v - Math.floor(v))) * n;
    const i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      I = i % n,
      J = j % n,
      I1 = (i + 1) % n,
      J1 = (j + 1) % n;
    return (t[J * n + I] * (1 - a) + t[J * n + I1] * a) * (1 - b) + (t[J1 * n + I] * (1 - a) + t[J1 * n + I1] * a) * b;
  }
  mele(x, y) {
    return lisse(0.5, 0.62, relief(x / 6 + 40, y / 6 + 40, 3, 5));
  }
  hauteur(x, y) {
    const m = this.mele(x, y);
    return (
      this.#en(this.a, x / TUILE, y / TUILE) * 1.15 * (1 - m) +
      this.#en(this.b, x / TUILE2 + 0.37, y / TUILE2) * 0.75 * m +
      (relief(x / 7 + 9, y / 7 + 9, 3, 7) - 0.5) * 0.75
    );
  }
}

/** À déclarer au début du programme de la carte graphique. */
export const PARS = /* glsl */ `
varying vec3 vRepos; varying float vMele; varying float vCassure;
uniform sampler2D uFal,uFalN,uRoc,uRocN,uTai,uTaiN,uGrav,uMasque; uniform vec4 uCadre; uniform vec2 uTexel; uniform float uAllume;
float bm(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+vec2(1,1),vec2(127.1,311.7))))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }
vec3 gN;`;
/** Remplace la couleur de base : roche, plaques taillées, gravures et cassures fraîches. */
export const COULEUR = /* glsl */ `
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
