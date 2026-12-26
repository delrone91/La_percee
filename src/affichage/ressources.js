// Modèles et textures, embarqués dans jeu/moteur : le jeu s'ouvre d'un double-clic, sans serveur.

import * as THREE from 'three';
import { octets } from '../commun/base64.js';

/** La matière complète d'un objet : couleur, relief, rugosité et métal, tirés de ses trois textures. */
export const matiereObjet = (T, nom, plus = {}) =>
  new THREE.MeshStandardMaterial({
    map: T[nom],
    normalMap: T[nom + '_n'],
    roughnessMap: T[nom + '_arm'],
    metalnessMap: T[nom + '_arm'],
    roughness: 1,
    metalness: 1,
    ...plus,
  });

export function geometrie(d) {
  const g = new THREE.BufferGeometry(),
    p = new Int16Array(octets(d.pos)),
    pos = new Float32Array(p.length),
    k = d.ech / 32767;
  for (let i = 0; i < p.length; i++) pos[i] = p[i] * k;
  const u = new Uint16Array(octets(d.uv)),
    uv = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) uv[i] = (u[i] / 65535) * d.uv1 + d.uv0;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(octets(d.nor)), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (d.cou) g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(octets(d.cou)), 3, true));
  if (d.os) {
    g.setAttribute('os', new THREE.BufferAttribute(new Uint8Array(octets(d.os)), 2));
    g.setAttribute('poids', new THREE.BufferAttribute(new Uint8Array(octets(d.poids)), 2, true));
  }
  g.setIndex(new THREE.BufferAttribute(d.idx32 ? new Uint32Array(octets(d.idx)) : new Uint16Array(octets(d.idx)), 1));
  (d.groupes || []).forEach((q, i) => g.addGroup(q.debut, q.nb, i));
  g.userData.matieres = (d.groupes || []).map((q) => q.mat);
  return g;
}

export async function chargerTextures(source, anisotropie = 4) {
  const T = {};
  await Promise.all(
    Object.entries(source).map(async ([nom, url]) => {
      const im = new Image();
      im.src = url;
      await im.decode();
      const t = new THREE.Texture(im),
        tuile = /^(boue|terre|brique|planche|bois|ecorce|toile|rouille|roche|falaise|roc|taille|manche)(_[nh])?$/.test(
          nom,
        );
      if (tuile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = /_(n|h|arm)$/.test(nom) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      t.anisotropy = anisotropie;
      t.needsUpdate = true;
      T[nom] = t;
    }),
  );
  return T;
}

// --- le brouillard de guerre, commun au sol, au décor et à la fumée : ce qu'on ne voit pas est sombre, sous la fumée ---

export const VOILE = {
  uVue: { value: null },
  uVueAvant: { value: null },
  uVueMele: { value: 1 },
  uTaille: { value: new THREE.Vector2(1, 1) },
  uTout: { value: 0 },
};
export const GLSL_VOILE = /* glsl */ `
uniform sampler2D uVue, uVueAvant; uniform float uVueMele, uTout; uniform vec2 uTaille;
float bruitV(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+vec2(1,1),vec2(127.1,311.7))))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }
// Hors du secteur, la vue s'éteint en une trentaine de mètres.
float vueBrute(vec2 p){ vec2 u=p/uTaille, h=max(max(-p,p-uTaille),0.); return max(uTout,mix(texture2D(uVueAvant,u).r,texture2D(uVue,u).r,uVueMele)*(1.-smoothstep(2.,32.,length(h)))); }
// De 0 (caché) à 1 (bien vu), avec un bord irrégulier.
float vuEn(vec2 p){ return max(uTout,smoothstep(.34,.70,vueBrute(p)+(bruitV(p*.30)-.5)*.30+(bruitV(p*1.1)-.5)*.12)); }
`;
/** À la toute fin de la lumière : rien ne brille sous la fumée, et la brume lointaine y prend la teinte de la fumée. */
export const noircir = (s, vu) =>
  s
    .replace(
      '#include <opaque_fragment>',
      `outgoingLight = mix(vec3(.018,.0175,.017) + outgoingLight * .10, outgoingLight, ${vu});\n#include <opaque_fragment>`,
    )
    .replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG\n float brumeV = 1. - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth); gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(.46, 1., ${vu}), brumeV);\n#endif`,
    );

/** Fait disparaître une matière du décor là où on ne voit pas. */
export function voiler(m) {
  const avant = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    if (avant) avant.call(m, s, r);
    Object.assign(s.uniforms, VOILE);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSolXZ;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 mondeV = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mondeV = instanceMatrix * mondeV;
      #endif
      vSolXZ = (modelMatrix * mondeV).xz;`,
    );
    s.fragmentShader = noircir(
      s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSolXZ;\n' + GLSL_VOILE)
        .replace('#include <map_fragment>', 'float vuD = vuEn(vSolXZ);\n#include <map_fragment>'),
      'vuD',
    );
  };
  m.customProgramCacheKey = () => 'voile' + (m.userData.cle || '');
  return m;
}
