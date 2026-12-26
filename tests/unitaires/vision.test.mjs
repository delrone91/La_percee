import test from 'node:test';
import assert from 'node:assert/strict';
import { arene, avancer, ordre, placer } from '../aide.mjs';
import { POSITIONS } from '../../src/commun/terrain.js';

test('à découvert on est vu à 45 m, pas à 90 m', () => {
  const { b, R } = arene(
    [[150, 172]],
    [
      [150, 130],
      [150, 82],
    ],
  );
  avancer(b, 1);
  assert.equal(b.vu[R[0]], 1);
  assert.equal(b.vu[R[1]], 0);
});
test('au fond d’une tranchée on n’est vu que de près', () => {
  const { b, B, R } = arene([[150, 172]], [[150, 172]]),
    [x, y] = b.terrain.tranchees.get(5).ech[165];
  placer(b, R[0], x, y);
  placer(b, B[0], x, y + 40);
  b.vuJusqua.fill(0);
  b.recharge.fill(99);
  avancer(b, 1);
  assert.equal(b.vu[R[0]], 0);
  placer(b, B[0], x, y + 12);
  avancer(b, 1);
  assert.equal(b.vu[R[0]], 1);
});
test('la lueur du coup de feu trahit le tireur, un moment', () => {
  const { b, R } = arene([[150, 172]], [[150, 172]]),
    [x, y] = b.terrain.tranchees.get(5).ech[165];
  placer(b, R[0], x, y);
  placer(b, 0, x, y + 45);
  b.recharge.fill(999);
  b.vuJusqua[R[0]] = b.tick + 20;
  avancer(b, 1);
  assert.equal(b.vu[R[0]], 1);
  avancer(b, 3);
  assert.equal(b.vu[R[0]], 0);
});
test('derrière la crête on ne voit rien', () => {
  const { b, R } = arene([[63, 172]], [[63, 116]]);
  avancer(b, 1);
  assert.equal(b.vu[R[0]], 0);
});
test('un éclaireur immobile et caché échappe aux regards lointains', () => {
  const { b, B, R } = arene([[150, 165]], [[150, 120]]);
  b.recharge.fill(999);
  ordre(b, 0, 'cacher', B, 150, 165);
  avancer(b, 20);
  const c = b.camp(R[0]);
  assert.equal(c, 1);
  assert.equal(b.vu[B[0]], 0);
});
test('tenir une position montre la ligne adverse jusqu’au fond des tranchées', () => {
  for (const k of [0, 1, 2]) {
    const p = POSITIONS[k],
      { b, R } = arene([[20, 250]], [[150, 60]]),
      t = b.terrain.tranchees.get(5).ech,
      i = t.reduce((m, q, n) => (Math.abs(q[0] - p.x) < Math.abs(t[m][0] - p.x) ? n : m), 0);
    placer(b, R[0], ...t[i]);
    b.recharge.fill(999);
    avancer(b, 1);
    assert.equal(b.vu[R[0]], 0, p.nom);
    b.positions[k].tenu = 0;
    b.positions[k].progres = 1;
    b.voisins(p.x, p.y, 1, () => {});
    b.avancer();
    for (let n = 0; n < 12; n++) {
      b.positions[k].tenu = 0;
      b.positions[k].progres = 1;
      b.avancer();
    }
    assert.equal(b.vu[R[0]], 1, p.nom);
  }
});
test('la vue est la même pour les deux camps', () => {
  const { b, B, R } = arene([[150, 160]], [[150, 125]]);
  b.recharge.fill(999);
  avancer(b, 1);
  assert.equal(b.vu[B[0]], b.vu[R[0]]);
});
test('la vue d’un observatoire n’a pas de trous', () => {
  const { b } = arene([[20, 250]]),
    v = b.vision[0],
    p = POSITIONS[0];
  v.commencer();
  v.guetteur(p.x, p.y, 60, 115, 115);
  let trous = 0,
    n = 0;
  for (let y = 30; y < 240; y += 2)
    for (let x = 5; x < 170; x += 2)
      if (Math.hypot(x - p.x, y - p.y) < 108) {
        n++;
        if (!v.voit(x, y)) trous++;
      }
  assert.ok(n > 3000);
  assert.equal(trous, 0);
});
