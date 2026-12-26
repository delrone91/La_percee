import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Pantin, lirePose, MESURES } from '../../src/affichage/pantin.js';
import { cuireAnimations, GESTES, NB_OS } from '../../src/affichage/animations.js';
import { creerAlea } from '../../src/commun/alea.js';
import { Terrain } from '../../src/commun/terrain.js';

const anim = cuireAnimations(2),
  d = anim.texture.image.data,
  { LIENS, NOMS: K } = MESURES,
  plat = () => 0;
const pose = (geste, t = 0.4) => lirePose(d, anim.ligne(geste, t)),
  tomber = (p, s = 7) => {
    let k = 0;
    while (!p.fini && k < s * 60) {
      p.avancer(1 / 60);
      k++;
    }
    return k / 60;
  },
  milieu = (q) => [0, 1, 2].map((k) => (q[K.hG][k] + q[K.hD][k] + q[K.eG][k] + q[K.eD][k]) / 4);
const etirement = (q) =>
  Math.max(...LIENS.map(([a, b, , M]) => Math.hypot(...[0, 1, 2].map((k) => q[a][k] - q[b][k])) / M));

test('au premier instant, le corps garde exactement sa pose', () => {
  for (const g of Object.keys(GESTES)) {
    const os = pose(g),
      p = new Pantin(os, plat, { alea: creerAlea(1) }),
      l = anim.libre;
    p.ecrire(d, l * NB_OS * 12);
    const neuf = lirePose(d, l),
      v = new THREE.Vector3(),
      w = new THREE.Vector3();
    for (const [k, x, y, z] of [
      [1, 0, 1.3, 0],
      [2, 0, 1.65, 0.05],
      [8, 0.1, 0.3, 0],
      [11, -0.1, 0.3, 0],
      [4, 0.29, 0.95, 0],
      [13, 0.75, 1, 0.5],
    ]) {
      v.set(x, y, z).applyMatrix4(os[k]);
      w.set(x, y, z).applyMatrix4(neuf[k]);
      assert.ok(v.distanceTo(w) < 0.08, `${g}, os ${k} : ${v.distanceTo(w).toFixed(3)} m d’écart`);
    }
  }
});
test('tous les gestes, tous les coups : le corps finit couché, entier et immobile', () => {
  let recroqueville = 0,
    n = 0;
  for (const g of Object.keys(GESTES))
    for (let s = 0; s < 10; s++) {
      const A = creerAlea(s * 31 + 7),
        a = A() * 6.28,
        boum = s % 4 === 3,
        f = boum ? 4.5 : 2.2,
        p = new Pantin(pose(g, A() * 2), plat, {
          alea: A,
          elan: [0, 0, A() * 3],
          coup: s % 5 ? { x: Math.cos(a) * f, y: boum ? 4 : 0.2, z: Math.sin(a) * f, souffle: boum } : null,
        }),
        t = tomber(p),
        q = p.points();
      n++;
      assert.ok(p.fini && t <= 6.1, `${g} ${s} : ${t} s`);
      assert.ok(q.flat().every(Number.isFinite));
      assert.ok(etirement(q) < 1.12, `${g} ${s} : membre étiré ${etirement(q).toFixed(2)}`);
      assert.ok(
        q.every(([, y]) => y > -0.06),
        `${g} ${s} : sous le sol`,
      );
      assert.ok(
        q[K.te][1] < 0.75 && milieu(q)[1] < 0.6,
        `${g} ${s} : encore debout, tête à ${q[K.te][1].toFixed(2)} m`,
      );
      if (Math.hypot(...[0, 1, 2].map((k) => q[K.te][k] - (q[K.pG][k] + q[K.pD][k]) / 2)) < 0.8) recroqueville++;
      const avant = q.flat();
      assert.equal(p.avancer(1), false);
      assert.deepEqual(p.points().flat(), avant, 'une fois figé, plus rien ne bouge');
    }
  assert.ok(recroqueville < n * 0.12, `${recroqueville} sur ${n} recroquevillés`);
});
test('on tombe dans le sens de la balle, et une explosion projette bien plus loin', () => {
  const loin = (coup) => {
    let x = 0;
    for (let s = 0; s < 8; s++) {
      const p = new Pantin(pose('debout'), plat, { alea: creerAlea(s + 3), coup });
      tomber(p);
      x += milieu(p.points())[0] / 8;
    }
    return x;
  };
  const g = loin({ x: 2.3, y: 0.2, z: 0 }),
    r = loin({ x: -2.3, y: 0.2, z: 0 }),
    b = loin({ x: 5, y: 4.5, z: 0, souffle: true });
  assert.ok(g > 0.25 && r < -0.25, `${g} et ${r}`);
  assert.ok(b > g * 2.2, `${b} contre ${g}`);
});
test('dans une vraie tranchée, le corps reste au fond, contre la paroi', () => {
  const T = new Terrain(),
    t = [...T.tranchees.values()].find((q) => q.depart && q.camp === 0),
    i = t.ech.findIndex(([x]) => x > 150 && x < 190),
    [x0, y0] = t.ech[i],
    h = T.sol(x0, y0),
    e = 1.34,
    sol = (x, z) => (T.sol(x0 + x * e, y0 + z * e) - h) / e;
  let dedans = 0;
  for (let s = 0; s < 16; s++) {
    const a = (s / 16) * 6.28,
      p = new Pantin(pose('vise'), sol, {
        alea: creerAlea(s + 1),
        coup: { x: Math.cos(a) * 2.6, y: 0.2, z: Math.sin(a) * 2.6 },
      });
    tomber(p);
    const q = p.points(),
      m = milieu(q);
    if (T.profondeur(x0 + m[0] * e, y0 + m[2] * e) > 1.2) dedans++;
    assert.ok(
      q.every(([x, y, z]) => y > sol(x, z) - 0.25),
      `${s} : dans la paroi`,
    );
    assert.ok(etirement(q) < 1.15);
  }
  assert.ok(dedans >= 14, `${dedans} sur 16 restés au fond`);
});
test('trente corps à la fois coûtent moins de 3 ms par image', () => {
  const l = Array.from(
    { length: 30 },
    (_, s) => new Pantin(pose('course', s / 20), plat, { alea: creerAlea(s + 1), coup: { x: 2, y: 0.2, z: 1 } }),
  );
  for (const p of l) p.avancer(1 / 60);
  const t = performance.now();
  for (let k = 0; k < 60; k++) for (const p of l) p.avancer(1 / 60);
  const ms = (performance.now() - t) / 60;
  assert.ok(ms < 3, `${ms.toFixed(2)} ms`);
});
