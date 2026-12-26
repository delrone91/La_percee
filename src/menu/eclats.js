// Casser la pierre : les bords d'un trou, et le bouchon de blocs qui le ferme avant qu'on frappe.
// Tout est tiré d'un hasard semé : le mur est le même à chaque visite.

import * as THREE from 'three';
import { creerAlea } from '../commun/alea.js';
import { dedans, elargir, moitie } from './contour.js';

const BLOCS = 46, // dans le bouchon
  FACETTE = 0.15; // au-delà, une face est coupée en deux pour suivre le relief

/** La tranche du mur autour d'un trou, taillée à grands éclats. H : le relief du mur.
    Renvoie aussi son hasard, pour que les blocs pris dans la brèche en soient la suite. */
export function geometrieBords(trou, H) {
  const p = trou,
    n = p.length,
    A = creerAlea(Math.round(p[0][0] * 100) + 5),
    nv = [
      [0.92, 0],
      [0.62, 0],
      [0.34, -0.2],
      [0.1, -0.52],
      [-0.02, -0.95],
      [0.12, -1.7],
    ],
    R = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 2) % n],
      b = p[(i + 2) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      ux = (b[1] - a[1]) / l,
      uy = -(b[0] - a[0]) / l;
    R.push(
      nv.map(([e, z], k) => {
        const q = e + (A() - 0.5) * [0.1, 0.1, 0.15, 0.15, 0.12, 0.3][k],
          x = p[i][0] + ux * q,
          y = p[i][1] + uy * q;
        return [
          x,
          y,
          k < 2
            ? H(x, y) + (k ? 0.035 : 0.012)
            : z + (k === 2 ? H(p[i][0] + ux * 0.6, p[i][1] + uy * 0.6) * 0.8 : 0) + (A() - 0.5) * 0.22,
        ];
      }),
    );
  }
  const pos = [],
    ca = [],
    tri = (a, b, c, k) => {
      pos.push(...a, ...b, ...c);
      ca.push(...k);
    };
  for (let i = 0; i < n; i++) {
    const a = R[i],
      b = R[(i + 1) % n];
    for (let k = 0; k < nv.length - 1; k++) {
      const u = k > 1 ? 1 : k ? 0.35 : 0,
        v = k ? 1 : 0.35;
      if ((i + k) % 2) {
        tri(a[k], a[k + 1], b[k], [u, v, u]);
        tri(b[k], a[k + 1], b[k + 1], [u, v, v]);
      } else {
        tri(a[k], a[k + 1], b[k + 1], [u, v, v]);
        tri(a[k], b[k + 1], b[k], [u, v, u]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('mele', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
  g.setAttribute('cassure', new THREE.Float32BufferAttribute(ca, 1));
  g.computeVertexNormals();
  return { geometrie: g, alea: A };
}

/** Le bouchon : des blocs jointifs, plus petits près du point d'impact. Renvoie { geometrie, centre, epaisseur } pour chacun.
    mele(x, y) : le mélange des deux roches à cet endroit. */
export function taillerBouchon(trou, impact, H, mele) {
  const A = creerAlea(77),
    // Un peu plus grand que la brèche : tant qu'on n'a pas frappé, le mur paraît intact.
    bord = elargir(trou, 0.8, 6),
    germes = semer(bord, impact, A),
    blocs = [];
  for (const c of germes) {
    let q = bord.map((v) => [...v]);
    for (const e of germes) if (e !== c && q.length >= 3) q = moitie(q, c, e);
    const plan = q.map((v) => new THREE.Vector2(...v));
    if (q.length < 3 || Math.abs(THREE.ShapeUtils.area(plan)) < 0.03) continue;
    const epaisseur = 0.35 + A() * 0.35;
    blocs.push({ geometrie: geometrieBloc(q, plan, c, epaisseur, H, mele), centre: c, epaisseur });
  }
  return blocs;
}

/** Le milieu de chaque bloc, au hasard dans le contour, plus serrés autour de l'impact. */
function semer(bord, impact, A) {
  const X = bord.map((q) => q[0]),
    Y = bord.map((q) => q[1]),
    x0 = Math.min(...X),
    y0 = Math.min(...Y),
    l = Math.max(...X) - x0,
    h = Math.max(...Y) - y0,
    germes = [];
  while (germes.length < BLOCS) {
    const x = x0 + A() * l,
      y = y0 + A() * h,
      pres = Math.hypot(x - impact[0], y - impact[1]);
    if (dedans(bord, x, y) && A() < 1.1 - pres * 0.16) germes.push([x, y]);
  }
  return germes;
}

/** Un bloc : la face garde le relief et la couleur du mur, le dos et les côtés sont de la pierre fraîche. */
function geometrieBloc(q, plan, c, epaisseur, H, mele) {
  const pos = [],
    nor = [],
    fraiche = [], // 0 : face du mur, 1 : cassure
    devant = (v) => [v[0], v[1], H(...v)],
    derriere = (v) => [c[0] + (v[0] - c[0]) * 0.86, c[1] + (v[1] - c[1]) * 0.86, H(...v) - epaisseur];

  const normale = (v) => {
    const e = 0.06,
      x = (H(v[0] + e, v[1]) - H(v[0] - e, v[1])) / (2 * e),
      y = (H(v[0], v[1] + e) - H(v[0], v[1] - e)) / (2 * e),
      l = Math.hypot(x, y, 1);
    return [-x / l, -y / l, 1 / l];
  };
  // Une face qui suit le relief : on coupe son plus long côté en deux jusqu'à ce qu'elle soit assez petite.
  const face = (a, d, e) => {
    const l = [
        Math.hypot(a[0] - d[0], a[1] - d[1]),
        Math.hypot(d[0] - e[0], d[1] - e[1]),
        Math.hypot(e[0] - a[0], e[1] - a[1]),
      ],
      k = l.indexOf(Math.max(...l));
    if (l[k] > FACETTE) {
      const [u, v, w] = [
          [a, d, e],
          [d, e, a],
          [e, a, d],
        ][k],
        m = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
      face(u, m, w);
      face(m, v, w);
      return;
    }
    for (const v of [a, d, e]) {
      pos.push(...devant(v));
      nor.push(...normale(v));
      fraiche.push(0);
    }
  };
  const cassure = (a, d, e) => {
    const A = new THREE.Vector3(...a),
      n = new THREE.Vector3().crossVectors(new THREE.Vector3(...d).sub(A), new THREE.Vector3(...e).sub(A)).normalize();
    pos.push(...a, ...d, ...e);
    for (let k = 0; k < 3; k++) {
      nor.push(n.x, n.y, n.z);
      fraiche.push(1);
    }
  };

  for (const [a, d, e] of THREE.ShapeUtils.triangulateShape(plan, [])) {
    face(q[a], q[d], q[e]);
    cassure(derriere(q[a]), derriere(q[e]), derriere(q[d]));
  }
  q.forEach((v, k) => {
    const w = q[(k + 1) % q.length];
    cassure(devant(v), derriere(v), devant(w));
    cassure(devant(w), derriere(v), derriere(w));
  });

  const g = new THREE.BufferGeometry(),
    roches = [];
  for (let k = 0; k < pos.length; k += 3) roches.push(mele(pos[k], pos[k + 1]));
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('mele', new THREE.Float32BufferAttribute(roches, 1));
  g.setAttribute('cassure', new THREE.Float32BufferAttribute(fraiche, 1));
  return g;
}
