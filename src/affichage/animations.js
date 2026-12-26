// Les gestes des soldats. Chaque geste est une fonction du temps qui place les pieds, le bassin et le
// fusil ; bras et jambes suivent (cinématique inverse). Tout est calculé une fois au chargement et
// rangé dans une texture : la carte graphique anime ensuite 1000 soldats sans effort.

import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z),
  OS = 14;
const [BASSIN, TORSE, TETE, BG, AG, BD, AD, CG, JG, PG, CD, JD, PD, FUSIL] = Array(OS).keys();
// Articulations au repos (Y vers le haut, regard vers +Z).
const A = { bassin: V(0, 0.95, 0), torse: V(0, 1.06, 0), tete: V(0, 1.5, -0.012), fusil: V(0.75, 1, 0) };
const COTE = [1, -1].map((s) => ({
  epaule: V(s * 0.178, 1.405, -0.008),
  coude: V(s * 0.262, 1.145, -0.02),
  main: V(s * 0.311, 0.851, 0.026),
  hanche: V(s * 0.092, 0.945, -0.004),
  genou: V(s * 0.105, 0.5, 0.008),
  cheville: V(s * 0.112, 0.1, -0.014),
}));
const POIGNEE = V(0, -0.045, -0.075),
  GARDE = V(0, -0.015, 0.33);

const rot = (x, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const autour = (q, c, t = V(0, 0, 0)) =>
  new THREE.Matrix4().compose(c.clone().add(t).sub(c.clone().applyQuaternion(q)), q, V(1, 1, 1));

/** Place un membre à deux segments. a : attache, b : cible, pole : côté où plie l'articulation. */
function membre(M1, M2, r0, r1, r2, a, b, pole, parent) {
  const l1 = r0.distanceTo(r1),
    l2 = r1.distanceTo(r2),
    d = b.clone().sub(a),
    l = Math.min(d.length(), (l1 + l2) * 0.999);
  d.normalize();
  const c = (l1 * l1 + l * l - l2 * l2) / (2 * l1 * l),
    h = Math.sqrt(Math.max(0, 1 - c * c)) * l1,
    p = pole
      .clone()
      .sub(d.clone().multiplyScalar(pole.dot(d)))
      .normalize();
  const g = a
      .clone()
      .add(d.clone().multiplyScalar(c * l1))
      .add(p.multiplyScalar(h)),
    f = a.clone().add(d.multiplyScalar(l));
  const q0 = new THREE.Quaternion().setFromRotationMatrix(parent),
    vers = (u, v) => {
      const u1 = u.clone().normalize().applyQuaternion(q0);
      return new THREE.Quaternion().setFromUnitVectors(u1, v.clone().normalize()).multiply(q0);
    };
  const q1 = vers(r1.clone().sub(r0), g.clone().sub(a)),
    q2 = vers(r2.clone().sub(r1), f.clone().sub(g));
  M1.copy(autour(q1, r0, a.clone().sub(r0)));
  M2.copy(autour(q2, r1, g.clone().sub(r1)));
  return { bout: f, q: q2 };
}

/** Une image : p décrit la pose. Renvoie les 14 matrices. */
export function poser(p) {
  const M = Array.from({ length: OS }, () => new THREE.Matrix4()),
    corps = p.corps || new THREE.Matrix4();
  M[BASSIN].copy(autour(rot(...(p.bassinRot || [0])), A.bassin, V(...(p.bassin || [0, 0, 0]))));
  M[TORSE].multiplyMatrices(M[BASSIN], autour(rot(...(p.torse || [0])), A.torse));
  M[TETE].multiplyMatrices(M[TORSE], autour(rot(...(p.tete || [0])), A.tete));
  const repere = p.fusilMonde ? new THREE.Matrix4() : M[TORSE];
  M[FUSIL].multiplyMatrices(
    repere,
    new THREE.Matrix4()
      .compose(V(...p.fusil), rot(...p.fusilRot), V(1, 1, 1))
      .multiply(new THREE.Matrix4().makeTranslation(-A.fusil.x, -A.fusil.y, -A.fusil.z)),
  );
  const surFusil = (v) => A.fusil.clone().add(v).applyMatrix4(M[FUSIL]);
  COTE.forEach((c, k) => {
    const cible =
        p.mains && p.mains[k]
          ? V(...p.mains[k]).applyMatrix4(p.mainsMonde ? new THREE.Matrix4() : M[TORSE])
          : surFusil(k === 0 ? GARDE : POIGNEE),
      s = k ? -1 : 1;
    membre(
      M[k ? BD : BG],
      M[k ? AD : AG],
      c.epaule,
      c.coude,
      c.main,
      c.epaule.clone().applyMatrix4(M[TORSE]),
      cible,
      V(...((p.coudes && p.coudes[k]) || [s * 0.7, -1, -0.35])).transformDirection(M[TORSE]),
      M[TORSE],
    );
    const f = p.pieds[k],
      j = membre(
        M[k ? CD : CG],
        M[k ? JD : JG],
        c.hanche,
        c.genou,
        c.cheville,
        c.hanche.clone().applyMatrix4(M[BASSIN]),
        V(f[0], f[1] + 0.1, f[2]),
        V(...((p.genoux && p.genoux[k]) || [s * 0.18, 0.1, 1])),
        new THREE.Matrix4(),
      );
    M[k ? PD : PG].copy(autour(rot(f[3] || 0, s * 0.14), c.cheville, j.bout.sub(c.cheville)));
  });
  if (p.corps) for (const m of M) m.premultiply(corps);
  return M;
}

const { sin, cos, PI, max, min } = Math,
  T2 = PI * 2,
  doux = (a, b, x) => {
    const t = min(1, max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, t) => a + (b - a) * t;
const pas = (t, long, haut, x, z0 = 0) => {
  const u = ((t % 1) + 1) % 1;
  return u < 0.55
    ? [x, 0, z0 + long * (0.5 - u / 0.55), u < 0.12 ? -0.25 * (1 - u / 0.12) : u > 0.42 ? (u - 0.42) * 3.2 : 0]
    : [
        x,
        haut * sin(((u - 0.55) / 0.45) * PI),
        z0 + long * (-0.5 + (u - 0.55) / 0.45),
        mix(0.5, -0.3, (u - 0.55) / 0.45),
      ];
};
const porte = { fusil: [-0.02, 1.12, 0.235], fusilRot: [-0.75, 1.05, 0] }; // l'arme en travers de la poitrine
const visee = { fusil: [-0.085, 1.475, 0.2], fusilRot: [0, 0.02, 0] };

const bascule = (t, avant) => {
  // tomber, en avant ou à la renverse
  const c = doux(0.05, 0.75, t),
    a = (((avant ? 1 : -1) * c * PI) / 2) * 0.96,
    m = new THREE.Matrix4().makeRotationX(a);
  m.premultiply(new THREE.Matrix4().makeTranslation(0, 0.16 * c, avant ? -0.5 * c : 0.4 * c));
  return m;
};

const GESTES = {
  debout: [
    3.4,
    (t) => ({
      ...porte,
      bassin: [0, -0.02 + 0.004 * sin(t * T2), 0],
      torse: [0.05 + 0.012 * sin(t * T2)],
      tete: [0.02, 0.22 * sin(t * T2), 0],
      pieds: [
        [0.13, 0, 0.06],
        [-0.13, 0, -0.05],
      ],
    }),
  ],
  marche: [
    1.06,
    (t) => ({
      ...porte,
      bassin: [0.02 * cos(t * T2), -0.045 + 0.022 * cos(t * 2 * T2), 0],
      bassinRot: [0.03, 0.1 * sin(t * T2), 0],
      torse: [0.1, -0.16 * sin(t * T2), 0],
      tete: [-0.06, 0.08 * sin(t * T2), 0],
      pieds: [pas(t, 0.72, 0.14, 0.09), pas(t + 0.5, 0.72, 0.14, -0.09)],
    }),
  ],
  course: [
    0.68,
    (t) => ({
      fusil: [-0.13, 1.06 + 0.02 * cos(t * 2 * T2), 0.2],
      fusilRot: [-0.1, 0.12, 0.1],
      bassin: [0, -0.09 + 0.045 * cos(t * 2 * T2 + 0.6), 0.04],
      bassinRot: [0.16, 0.14 * sin(t * T2), 0],
      torse: [0.3, -0.22 * sin(t * T2), 0],
      tete: [-0.34, 0.06 * sin(t * T2), 0],
      pieds: [pas(t, 1.22, 0.36, 0.08), pas(t + 0.5, 1.22, 0.36, -0.08)],
    }),
  ],
  accroupi: [
    3.8,
    (t) => ({
      fusil: [-0.05, 1.12, 0.26],
      fusilRot: [-0.95, 0.75, 0],
      bassin: [0, -0.52 + 0.004 * sin(t * T2), -0.06],
      bassinRot: [0.12],
      torse: [0.36 + 0.012 * sin(t * T2)],
      tete: [-0.26, 0.18 * sin(t * T2), 0],
      pieds: [
        [0.15, 0, 0.26],
        [-0.13, 0.05, -0.22, 0.75],
      ],
      genoux: [
        [0.3, 0.2, 1],
        [-0.25, -0.5, 1],
      ],
    }),
  ],
  furtif: [
    1.12,
    (t) => ({
      fusil: [-0.08, 1.08, 0.24],
      fusilRot: [-0.22, 0.42, 0],
      bassin: [0, -0.3 + 0.018 * cos(t * 2 * T2), 0],
      bassinRot: [0.24, 0.08 * sin(t * T2), 0],
      torse: [0.5, -0.12 * sin(t * T2), 0],
      tete: [-0.58, 0.05 * sin(t * T2), 0],
      pieds: [pas(t, 0.66, 0.13, 0.11), pas(t + 0.5, 0.66, 0.13, -0.11)],
    }),
  ],
  vise: [
    3,
    (t) => ({
      ...visee,
      bassin: [0, -0.05, 0],
      bassinRot: [0, -0.32, 0],
      torse: [0.1 + 0.006 * sin(t * T2), 0.22, 0],
      tete: [0.02, 0.1, -0.14],
      pieds: [
        [0.12, 0, 0.24],
        [-0.17, 0, -0.2],
      ],
      coudes: [
        [0.35, -1, 0.1],
        [-1, -0.25, -0.2],
      ],
    }),
  ],
  viseBas: [
    3,
    (t) => ({
      ...visee,
      bassin: [0, -0.46, -0.05],
      bassinRot: [0, -0.32, 0],
      torse: [0.12 + 0.006 * sin(t * T2), 0.22, 0],
      tete: [0.02, 0.1, -0.14],
      pieds: [
        [0.14, 0, 0.3],
        [-0.17, 0.06, -0.34, 0.9],
      ],
      genoux: [
        [0.25, 0.2, 1],
        [-0.35, -0.9, 0.8],
      ],
      coudes: [
        [0.35, -1, 0.3],
        [-1, -0.25, -0.2],
      ],
    }),
  ],
  creuse: [
    1.7,
    (t) => {
      const o = outil(t);
      return {
        fusil: [0.02, 1.24, -0.3],
        fusilRot: [-1.05, 0.0, 0.5],
        bassin: [0, -0.2 - 0.07 * o.bas, -0.04],
        bassinRot: [0.22 + 0.1 * o.bas, o.tour * 0.3, 0],
        torse: [0.42 + 0.26 * o.bas, o.tour, 0],
        tete: [-0.1, -o.tour * 0.4, 0],
        pieds: [
          [0.2, 0, 0.2],
          [-0.18, 0, -0.16],
        ],
        mainsMonde: true,
        mains: [o.mainG, o.mainD],
      };
    },
  ],
  melee: [
    0.82,
    (t) => {
      const c = doux(0.18, 0.36, t) - doux(0.52, 0.95, t);
      return {
        fusil: [-0.14, 1.12 + 0.12 * c, 0.02 + 0.52 * c],
        fusilRot: [-0.1 - 0.05 * c, 0.1, 0],
        bassin: [0, -0.14 - 0.05 * c, 0.02 + 0.22 * c],
        bassinRot: [0.1, -0.25 + 0.25 * c, 0],
        torse: [0.18 + 0.14 * c, -0.2 + 0.45 * c, 0],
        tete: [-0.12, 0.1, 0],
        pieds: [
          [0.12, 0, 0.26 + 0.24 * c],
          [-0.16, 0, -0.26, 0.25 * c],
        ],
      };
    },
  ],
  mort: [
    1.1,
    (t) => {
      const c = doux(0, 0.8, t);
      return {
        corps: bascule(t, false),
        fusil: [0.42 * c - 0.05, 1.1, 0.24 - 0.3 * c],
        fusilRot: [-0.75 - 0.7 * c, 0.9 - 0.7 * c, 0],
        bassin: [0, -0.04 - 0.05 * sin(c * PI), 0],
        torse: [-0.1 * c, 0.12 * c, 0],
        tete: [-0.25 * c, 0.5 * c, 0],
        pieds: [
          [0.14 + 0.06 * c, 0.05 * c, 0.02],
          [-0.13 - 0.08 * c, 0.2 * c, 0.12 * c, -0.3],
        ],
        mains: [
          [mix(0.2, 0.62, c), mix(1.15, 1.35, c), mix(0.3, -0.02, c)],
          [mix(-0.15, -0.55, c), mix(1.05, 1.02, c), mix(0.2, 0.0, c)],
        ],
      };
    },
    true,
  ],
  genou: [
    1.5,
    (t) => ({
      fusil: [0.02, 1.24, -0.3],
      fusilRot: [-1.05, 0, 0.5],
      bassin: [0, -0.52, -0.04],
      bassinRot: [0.25],
      torse: [0.62 + 0.03 * sin(t * T2)],
      tete: [-0.1],
      pieds: [
        [0.15, 0, 0.26],
        [-0.14, 0.06, -0.3, 0.9],
      ],
      genoux: [
        [0.35, 0.2, 1],
        [-0.3, -0.9, 0.8],
      ],
      mainsMonde: true,
      mains: [
        [0.1 + 0.05 * sin(t * T2 * 2), 0.2, 0.52],
        [-0.1 + 0.05 * cos(t * T2 * 2), 0.18 + 0.05 * sin(t * T2 * 2), 0.5],
      ],
    }),
  ],
  mort2: [
    1.0,
    (t) => {
      const c = doux(0, 0.8, t);
      return {
        corps: bascule(t, true),
        fusil: [0.3 * c - 0.02, 1.15 + 0.25 * c, 0.24],
        fusilRot: [-0.75 - 0.6 * c, 1.05 - 0.6 * c, 0],
        bassin: [0, -0.05 - 0.12 * sin(c * PI), 0],
        torse: [0.05, -0.15 * c, 0],
        tete: [0.05, -0.7 * c, 0],
        pieds: [
          [0.13, 0.02, -0.04],
          [-0.12, 0.16 * c, -0.1 * c, 0.4 * c],
        ],
        mains: [
          [mix(0.2, 0.45, c), mix(1.15, 1.75, c), mix(0.3, 0.12, c)],
          [mix(-0.15, -0.38, c), mix(1.05, 1.55, c), mix(0.2, 0.1, c)],
        ],
      };
    },
    true,
  ],
  tir: [
    0.42,
    (t) => {
      const r = doux(0, 0.1, t) - doux(0.12, 0.9, t),
        b = GESTES.vise[1](0);
      return {
        ...b,
        fusil: [b.fusil[0], b.fusil[1] + 0.035 * r, b.fusil[2] - 0.085 * r],
        fusilRot: [-0.1 * r, 0.02, 0],
        torse: [0.1 - 0.08 * r, 0.22 - 0.06 * r, 0],
        tete: [0.02 - 0.05 * r, 0.1, -0.14],
      };
    },
    true,
  ],
  tirBas: [
    0.42,
    (t) => {
      const r = doux(0, 0.1, t) - doux(0.12, 0.9, t),
        b = GESTES.viseBas[1](0);
      return {
        ...b,
        fusil: [b.fusil[0], b.fusil[1] + 0.035 * r, b.fusil[2] - 0.085 * r],
        fusilRot: [-0.1 * r, 0.02, 0],
        torse: [0.12 - 0.08 * r, 0.22 - 0.06 * r, 0],
      };
    },
    true,
  ],
};

/** La pelle : position des mains et de l'outil pendant le geste de creuser. */
export function outil(t) {
  const plante = doux(0.0, 0.18, t) - doux(0.32, 0.52, t),
    leve = doux(0.34, 0.55, t) - doux(0.72, 0.95, t),
    tour = -0.75 * leve;
  const bas = max(plante, 1 - doux(0.3, 0.55, t) - doux(0, 0.05, t) * 0) * (1 - leve),
    y = 0.98 - 0.2 * bas + 0.12 * leve,
    z = 0.3 + 0.06 * bas,
    x = -0.05 + tour * 0.25;
  const incl = mix(0.75, 1.32, leve) - 0.28 * bas,
    d = V(-sin(tour) * 0.9 - 0.05, -cos(incl), sin(incl) * cos(tour * 0.8)).normalize(),
    h = V(x, y, z - 0.12);
  return {
    bas,
    tour,
    haut: h,
    dir: d,
    mainD: h.toArray(),
    mainG: h.clone().add(d.clone().multiplyScalar(0.48)).toArray(),
  };
}

/** Range un os dans la texture d'animation, à partir de la case o : trois points de quatre nombres. */
export function ecrireOs(d, o, matrice) {
  const e = matrice.elements;
  for (let l = 0; l < 3; l++) {
    d[o++] = e[l];
    d[o++] = e[l + 4];
    d[o++] = e[l + 8];
    d[o++] = e[l + 12];
  }
}

const IMAGES = 32;
/** Texture : une ligne par image, trois points par os. `libres` lignes de plus, à la fin, pour les poses calculées en direct. */
export function cuireAnimations(libres = 0) {
  const noms = Object.keys(GESTES),
    d = new Float32Array(OS * 3 * 4 * (IMAGES * noms.length + libres)),
    clips = {};
  let o = 0;
  noms.forEach((nom, n) => {
    const [duree, f, unique] = GESTES[nom];
    clips[nom] = { debut: n * IMAGES, duree, unique: !!unique };
    for (let k = 0; k < IMAGES; k++)
      for (const m of poser(f(unique ? k / (IMAGES - 1) : k / IMAGES))) {
        ecrireOs(d, o, m);
        o += 12;
      }
  });
  const t = new THREE.DataTexture(d, OS * 3, IMAGES * noms.length + libres, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  /** Ligne de la texture pour un geste et un temps donnés. */
  const ligne = (nom, s) => {
    const c = clips[nom],
      u = c.unique ? min(0.9999, max(0, s / c.duree)) : (((s / c.duree) % 1) + 1) % 1;
    return c.debut + Math.floor(u * IMAGES);
  };
  // Seules les lignes modifiées repartent vers la carte graphique, une fois la texture envoyée en entier.
  let envoyee = false;
  t.onUpdate = () => {
    envoyee = true;
  };
  const modifier = (l) => {
    if (envoyee) t.addUpdateRange(l * OS * 12, OS * 12);
    t.needsUpdate = true;
  };
  return { texture: t, clips, ligne, modifier, libre: IMAGES * noms.length };
}
export { GESTES, A as ARTICULATIONS, COTE as COTES, OS as NB_OS, TETE as OS_TETE };
