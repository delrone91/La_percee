import test from 'node:test';
import assert from 'node:assert/strict';
import { arene, avancer, distance, ETAT, grille, ordre, suite } from '../aide.mjs';
import { Bataille } from '../../src/bataille/bataille.js';
import { VITESSE } from '../../src/commun/regles.js';

test('messages invalides : refusés sans rien casser', () => {
  const { b, B } = arene(grille(150, 170, 5)),
    bon = { type: 'ordre', ordre: 'aller', soldats: B, x: 150, y: 150 };
  for (const m of [
    null,
    undefined,
    {},
    'aller',
    { ...bon, type: 'triche' },
    { ...bon, ordre: 'voler' },
    { ...bon, soldats: 'tous' },
    { ...bon, soldats: [] },
    { ...bon, x: NaN },
    { ...bon, y: Infinity },
    { ...bon, x: '12' },
    { ...bon, soldats: [-1, 1e9, 1.5, null] },
    { ...bon, ordre: 'creuser' },
    { ...bon, ordre: 'creuser', trace: [[1, 1]] },
    { ...bon, ordre: 'creuser', trace: 'x' },
    {
      ...bon,
      ordre: 'creuser',
      trace: [
        [NaN, 1],
        [2, 2],
      ],
    },
  ])
    assert.ok(b.recevoir(0, m).erreur, JSON.stringify(m));
  assert.equal(b.missions.size, 0);
  assert.ok(b.recevoir(0, bon).ok);
});
test('on ne commande que ses propres soldats, vivants', () => {
  const { b, B, R } = arene(grille(150, 170, 3), grille(150, 60, 2));
  assert.ok(ordre(b, 0, 'aller', R, 150, 100).erreur);
  assert.ok(ordre(b, 0, 'aller', [50], 150, 100).erreur);
  b.mourir(B[0]);
  assert.ok(ordre(b, 0, 'aller', [...B, ...R], 150, 140).ok);
  assert.deepEqual([...b.missions.values()][0].membres, new Set(B.slice(1)));
});
for (const n of [1, 10, 100])
  test(`aller : ${n} soldat${n > 1 ? 's' : ''}, même ordre, tous arrivent`, () => {
    const { b, B } = arene(grille(140, 165, n, 10));
    ordre(b, 0, 'aller', B, 110, 160);
    avancer(b, 60);
    const r = Math.max(5, Math.sqrt(n) * 3.2);
    assert.ok(B.filter((i) => distance(b, i, 110, 160) < r).length >= n * 0.97);
    assert.equal(b.missions.size, 0);
    assert.ok(B.every((i) => b.etat[i] === ETAT.repos));
  });
test('aller : une destination hors du secteur est ramenée au bord', () => {
  const { b, B } = arene([[20, 160]]);
  ordre(b, 0, 'aller', B, -500, 160);
  avancer(b, 25);
  assert.ok(b.x[B[0]] >= 0.9 && b.x[B[0]] < 3);
});
test('aller : un éclaireur se faufile, une troupe marche', () => {
  const v = (n) => {
    const { b, B } = arene(grille(100, 172, n, 10));
    ordre(b, 0, 'aller', B, 160, 168);
    avancer(b, 3);
    const x = b.x[B[0]];
    avancer(b, 2);
    return (b.x[B[0]] - x) / 2;
  };
  const un = v(1),
    vingt = v(20);
  assert.ok(un < vingt, `${un} < ${vingt}`);
  assert.ok(un <= VITESSE.furtif * 1.15 && vingt <= VITESSE.aller * 1.15);
});
test('aller : une troupe avance en ligne, un petit groupe s’espace', () => {
  const { b, B } = arene(grille(140, 172, 60, 12));
  ordre(b, 0, 'aller', B, 160, 152);
  avancer(b, 40);
  const X = B.map((i) => b.x[i]),
    Y = B.map((i) => b.y[i]);
  assert.ok(Math.max(...X) - Math.min(...X) > (Math.max(...Y) - Math.min(...Y)) * 1.5);
  const p = arene(grille(140, 172, 8, 4));
  ordre(p.b, 0, 'aller', p.B, 160, 156);
  avancer(p.b, 30);
  for (const i of p.B) for (const j of p.B) if (i < j) assert.ok(distance(p.b, i, p.b.x[j], p.b.y[j]) > 0.9);
});
test('aller dans une tranchée : chacun prend une place au fond', () => {
  const { b, B } = arene(grille(150, 170, 12, 6)),
    [x, y] = b.terrain.tranchees.get(0).ech[170];
  ordre(b, 0, 'aller', B, x, y);
  avancer(b, 40);
  assert.ok(B.filter((i) => b.terrain.profondeur(b.x[i], b.y[i]) > 1).length >= 11);
});
test('se cacher : 100 hommes, 100 abris différents', () => {
  const b = new Bataille({ soldats: 100 });
  for (let i = 0; i < 100; i++) {
    b.liberer(i);
    b.x[i] = 130 + (i % 10) * 3;
    b.y[i] = 205 + Math.floor(i / 10) * 1.5;
  }
  ordre(b, 0, 'cacher', suite(100), 150, 196);
  avancer(b, 45);
  const p = suite(100)
    .map((i) => b.place[i])
    .filter((k) => k >= 0);
  assert.equal(new Set(p).size, p.length);
  assert.ok(p.length >= 95);
  assert.ok(suite(100).filter((i) => b.terrain.abri(b.x[i], b.y[i]) > 0.35).length >= 88);
  assert.ok(suite(100).every((i) => b.etat[i] === ETAT.cache));
});
test('enchaîner avec Maj : va là, creuse, puis tiens', () => {
  const { b, B } = arene(grille(150, 172, 10));
  ordre(b, 0, 'aller', B, 150, 160);
  ordre(b, 0, 'creuser', B, 0, 0, {
    suite: true,
    trace: [
      [145, 156],
      [155, 156],
    ],
  });
  ordre(b, 0, 'aller', B, 150, 156, { suite: true });
  assert.equal(b.missions.size, 1);
  const m = [...b.missions.values()][0];
  assert.deepEqual(
    m.etapes.map((e) => e.type),
    ['aller', 'creuser', 'aller'],
  );
  avancer(b, 15);
  assert.equal(m.courant, 1);
  avancer(b, 60);
  assert.equal(b.missions.size, 0);
  assert.ok(b.creuse[0] > 9.9);
  assert.ok(B.filter((i) => distance(b, i, 150, 156) < 9).length === 10);
});
test('enchaîner sur une sélection mélangée : chacun finit d’abord ce qu’il fait', () => {
  const { b, B } = arene([...grille(120, 170, 4), ...grille(180, 170, 4)]),
    a = B.slice(0, 4),
    c = B.slice(4);
  ordre(b, 0, 'aller', a, 120, 150);
  ordre(b, 0, 'aller', c, 180, 150);
  ordre(b, 0, 'aller', [a[0], ...c], 150, 150, { suite: true });
  assert.equal(b.missions.size, 3);
  assert.equal(b.mission[a[1]].etapes.length, 1);
  assert.equal(b.mission[a[0]].etapes.length, 2);
  assert.equal(b.mission[c[0]].etapes.length, 2);
});
test('un nouvel ordre remplace l’ancien', () => {
  const { b, B } = arene(grille(150, 170, 6));
  ordre(b, 0, 'aller', B, 60, 170);
  avancer(b, 3);
  ordre(b, 0, 'aller', B.slice(0, 3), 200, 170);
  assert.equal(b.missions.size, 2);
  assert.equal([...b.missions.values()][0].membres.size, 3);
  avancer(b, 60);
  assert.ok(distance(b, B[0], 200, 170) < 6 && distance(b, B[5], 60, 170) < 6);
});
test('autant d’étapes qu’on veut à la suite', () => {
  const { b, B } = arene([[150, 170]]);
  ordre(b, 0, 'aller', B, 60, 170);
  for (let k = 0; k < 50; k++) ordre(b, 0, 'aller', B, 100, 170, { suite: true });
  assert.equal([...b.missions.values()][0].etapes.length, 51);
});
test('personne ne traverse les murs de la ferme, mais on peut y entrer', () => {
  const m = arene(grille(218, 160, 6, 3));
  ordre(m.b, 0, 'aller', m.B, 222, 140);
  let dans = 0;
  avancer(m.b, 40, (b) => {
    for (const i of m.B) if (b.terrain.mur[b.terrain.case(b.x[i], b.y[i])]) dans++;
  });
  assert.ok(dans < 12, `${dans}`);
  assert.ok(m.B.filter((i) => distance(m.b, i, 222, 140) < 7).length >= 5);
});
test('200 soldats dans le même trou : ils s’écartent, aucune position invalide', () => {
  const b = new Bataille({ soldats: 200 });
  for (let i = 0; i < 200; i++) {
    b.liberer(i);
    b.x[i] = 150;
    b.y[i] = 170;
  }
  avancer(b, 8);
  ordre(b, 0, 'aller', suite(200), 150, 172);
  avancer(b, 20);
  assert.ok([...b.x, ...b.y, ...b.cap].every(Number.isFinite));
  assert.ok(new Set(suite(200).map((i) => b.x[i].toFixed(1) + b.y[i].toFixed(1))).size > 150);
});
