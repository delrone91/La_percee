import test from 'node:test';
import assert from 'node:assert/strict';
import { arene, avancer, distance, grille, ordre, placer } from '../aide.mjs';
import { PIEGER, POSE } from '../../src/commun/regles.js';
import { poserMine } from '../../src/bataille/genie.js';
import { grappe } from '../../src/bataille/placement.js';

test('piéger : un homme pose une mine, dix font une zone minée', () => {
  for (const n of [1, 10]) {
    const { b, B } = arene(grille(150, 172, n));
    ordre(b, 0, 'pieger', B, 150, 158);
    avancer(b, 60);
    assert.equal(b.mines.length, n);
    for (const m of b.mines) {
      assert.equal(m.camp, 0);
      assert.ok(Math.hypot(m.x - 150, m.y - 158) < 12);
    }
    assert.equal(b.missions.size, 0);
  }
});
test('piéger à cent est peu utile, et chacun n’a que deux mines', () => {
  const { b, B } = arene(grille(140, 172, 40, 10));
  ordre(b, 0, 'pieger', B, 150, 158);
  avancer(b, 45);
  assert.equal(b.mines.length, PIEGER.max);
  const p = arene([[150, 170]]);
  for (let k = 0; k < 4; k++) {
    ordre(p.b, 0, 'pieger', p.B, 140 + k * 6, 160);
    avancer(p.b, 30);
  }
  assert.equal(p.b.mines.length, PIEGER.stock);
});
test('les mines d’une zone ne sont pas les unes sur les autres', () => {
  const g = grappe({ x: 100, y: 100 }, 12, PIEGER.ecart);
  for (const a of g) for (const c of g) if (a !== c) assert.ok(Math.hypot(a[0] - c[0], a[1] - c[1]) > 2);
});
test('une mine saute sous l’ennemi, pas sous les siens', () => {
  const { b, B, R } = arene([[150, 160]], [[160, 60]]);
  poserMine(b, 0, 150, 150);
  placer(b, B[0], 150, 150);
  avancer(b, 1);
  assert.equal(b.mines.length, 1);
  placer(b, B[0], 120, 200);
  placer(b, R[0], 150, 150);
  b.evenements = [];
  b.avancer();
  assert.equal(b.mines.length, 0);
  assert.ok(b.evenements.some((e) => e.e === 'mine'));
  assert.ok(!b.vivant(R[0]));
});
test('les mines restent cachées, sauf pour un éclaireur prudent', () => {
  const troupe = arene([[190, 60]], grille(150, 110, 10));
  poserMine(troupe.b, 0, 150, 122);
  troupe.b.recharge.fill(999);
  ordre(troupe.b, 1, 'aller', troupe.R, 90, 116);
  avancer(troupe.b, 3);
  assert.equal(troupe.b.mines[0].reperee, false);
  const un = arene([[190, 200]], [[150, 112]]);
  poserMine(un.b, 0, 150, 122);
  un.b.recharge.fill(999);
  ordre(un.b, 1, 'aller', un.R, 150, 118);
  avancer(un.b, 6);
  assert.equal(un.b.mines[0].reperee, true);
});
test('déminer : la cisaille désamorce une mine repérée', () => {
  const { b, R } = arene([[20, 250]], [[150, 112]]);
  poserMine(b, 0, 150, 120);
  b.mines[0].reperee = true;
  ordre(b, 1, 'couper', R, 150, 120);
  avancer(b, 25);
  assert.equal(b.mines.length, 0);
  assert.ok(b.vivant(R[0]));
});
test('couper : le passage s’ouvre dans les barbelés', () => {
  const { b, B } = arene(grille(160, 186, 4)),
    f = b.terrain.barbeles.findIndex((q) => q.camp === 0 && Math.abs(q.x - 158) < 3),
    { x, y } = b.terrain.barbeles[f];
  ordre(b, 0, 'couper', B, x, y);
  avancer(b, 40);
  assert.ok(b.terrain.barbeles[f].coupe);
  assert.equal(b.terrain.fil[b.terrain.case(x, y)], 0);
  assert.equal(b.chemins.libre(x, y + 6, x, y - 6), true);
});
test('couper là où il n’y a rien : l’ordre se termine tout de suite', () => {
  const { b, B } = arene(grille(150, 220, 3));
  ordre(b, 0, 'couper', B, 150, 225);
  avancer(b, 3);
  assert.equal(b.missions.size, 0);
});
test('les barbelés ralentissent : on contourne si le passage est proche', () => {
  const { b, B } = arene([[150, 184]]),
    f = b.terrain.barbeles.find((q) => q.camp === 0 && q.x > 150),
    i = B[0];
  placer(b, i, f.x, f.y);
  b.butX[i] = f.x;
  b.butY[i] = f.y - 6;
  b.arrive[i] = 0;
  const y = b.y[i];
  for (let k = 0; k < 10; k++) b.marcher(i, 2.6);
  assert.ok(y - b.y[i] < 1.0, `${y - b.y[i]}`);
  const c = arene([[100, 188]]);
  ordre(c.b, 0, 'aller', c.B, 100, 164);
  let dedans = 0;
  avancer(c.b, 40, (q) => {
    if (q.terrain.fil[q.terrain.case(q.x[0], q.y[0])]) dedans++;
  });
  assert.ok(distance(c.b, 0, 100, 164) < 3);
  assert.ok(dedans < 100);
});
test('creuser à travers des barbelés les emporte et ouvre le passage', () => {
  const { b, B } = arene(grille(155, 190, 10)),
    n = b.terrain.barbeles.findIndex((q) => q.camp === 0 && q.x > 156),
    f = b.terrain.barbeles[n],
    loin = b.terrain.barbeles.findIndex((q) => q.camp === 0 && q.x > f.x + 14);
  assert.equal(b.chemins.libre(f.x, f.y + 5, f.x, f.y - 5), false);
  ordre(b, 0, 'creuser', B, 0, 0, {
    trace: [
      [f.x, f.y + 7],
      [f.x, f.y - 7],
    ],
  });
  avancer(b, 75);
  assert.equal(f.coupe, true);
  assert.equal(b.terrain.barbeles[loin].coupe, false);
  assert.equal(b.chemins.libre(f.x, f.y + 5, f.x, f.y - 5), true);
  for (let y = f.y - 5; y <= f.y + 5; y++)
    assert.equal(b.terrain.fil[b.terrain.case(f.x, y)], 0, 'plus rien ne ralentit au fond');
});
const traversee = (n, type = 'aller') => {
  const { b, B } = arene(grille(150, 186, n, 5, 2.2)),
    f = b.terrain.barbeles.filter((q) => q.camp === 0 && Math.abs(q.x - 154) < 12),
    y = Math.min(...f.map((q) => q.y)) - 14;
  ordre(b, 0, type, B, 154, y);
  return { b, B, y, coupes: () => b.terrain.barbeles.filter((q) => q.coupe).length };
};
test('un groupe qui traverse des barbelés : un seul coupe, les autres passent en même temps sans l’attendre', () => {
  for (const type of ['aller', 'attaquer']) {
    const { b, B, y, coupes } = traversee(12, type),
      dans = (i) => b.terrain.fil[b.terrain.case(b.x[i], b.y[i])],
      engages = new Set();
    let genoux = 0,
      arrets = 0,
      apres = 0,
      ouverte = 0;
    avancer(b, 60, () => {
      const k = B.filter((i) => b.pose[i] === POSE.genou);
      genoux = Math.max(genoux, k.length);
      if (coupes()) {
        ouverte ||= b.temps;
        if (b.temps > ouverte + 6) apres += B.filter(dans).length;
      } else if (k.length)
        for (const i of B)
          if (i !== k[0]) {
            if (dans(i)) engages.add(i);
            if (!b.bouge[i] && !b.arrive[i]) arrets++;
          }
    });
    assert.equal(genoux, 1, `${type} : un seul coupeur`);
    assert.equal(coupes(), 1);
    assert.ok(engages.size >= 4, `${type} : ${engages.size} s’engagent dans les fils pendant la coupe`);
    assert.equal(arrets, 0, `${type} : personne n’attend`);
    assert.ok(apres <= 20, `${type} : la brèche ouverte, on ne traîne plus dans les fils (${apres / 10} s)`);
    assert.ok(
      B.every((i) => b.y[i] < y + 9),
      `${type} : tous de l’autre côté`,
    );
  }
});
test('le coupeur tombe : un autre prend sa place', () => {
  const { b, B, y, coupes } = traversee(8);
  let mort = -1;
  avancer(b, 80, () => {
    if (mort < 0) {
      mort = B.find((i) => b.pose[i] === POSE.genou) ?? -1;
      if (mort >= 0) b.mourir(mort);
    }
  });
  assert.ok(mort >= 0);
  assert.equal(coupes(), 1);
  assert.ok(B.every((i) => i === mort || b.y[i] < y + 9));
});
test('un soldat seul se faufile dans les barbelés sans les couper', () => {
  const { b, B, y, coupes } = traversee(1);
  avancer(b, 60);
  assert.equal(coupes(), 0);
  assert.ok(b.y[B[0]] < y + 3);
});
test('une grande troupe ouvre plusieurs brèches et finit de passer', () => {
  const { b, B, y, coupes } = traversee(60);
  avancer(b, 110);
  assert.ok(coupes() >= 1 && coupes() <= 5, `${coupes()} brèches`);
  assert.ok(B.filter((i) => b.y[i] < y + 12).length >= 57, `${B.filter((i) => b.y[i] < y + 12).length} passés`);
});
