import test from 'node:test';
import assert from 'node:assert/strict';
import { suite, arene, avancer, distance, ETAT, grille, ordre, placer } from '../aide.mjs';
import { chanceDeToucher } from '../../src/bataille/tir.js';
import { ligneDeTir } from '../../src/bataille/vision.js';
import { POSE, TIR } from '../../src/commun/regles.js';

const tirs = (b, s, f = () => true) => {
  let n = 0;
  avancer(b, s, () => {
    n += b.evenements.filter((e) => e.e === 'tir' && f(e)).length;
    b.evenements = [];
  });
  return n;
};

test('réflexe : sans ordre, on tire sur un ennemi visible', () => {
  const { b, B, R } = arene([[150, 172]], [[150, 172]]);
  b.vie[R[0]] = b.vie[B[0]] = 1e6;
  let n = 0;
  for (let k = 0; k < 40; k++) {
    placer(b, R[0], 154, 150);
    placer(b, B[0], 150, 172);
    b.stress.fill(0);
    n += tirs(b, 0.5, (e) => e.i === B[0]);
  }
  assert.ok(n >= 4, `${n} tirs`);
});
test('cadence : jamais plus vite que le fusil', () => {
  const { b, B, R } = arene([[150, 160]], [[150, 130]]);
  b.vie[R[0]] = b.vie[B[0]] = 1e6;
  assert.ok(tirs(b, 30, (e) => e.i === B[0]) <= Math.ceil(30 / TIR.cadence[0]) + 1);
});
test('hors de portée, personne ne tire', () => {
  const { b } = arene([[150, 190]], [[150, 78]]);
  assert.equal(tirs(b, 15), 0);
});
test('la chance de toucher baisse avec la distance, l’abri et la peur', () => {
  const { b, B, R } = arene([[150, 160]], [[150, 150]]),
    p = (d) => {
      placer(b, R[0], 150, 160 - d);
      b.pose[R[0]] = POSE.debout;
      b.bouge[R[0]] = 0;
      return chanceDeToucher(b, B[0], R[0]);
    };
  assert.ok(p(5) > p(20) && p(20) > p(50));
  assert.ok(p(5) < 0.6);
  const nu = p(30);
  b.etat[R[0]] = ETAT.cache;
  b.arrive[R[0]] = 1;
  assert.ok(chanceDeToucher(b, B[0], R[0]) < nu * 0.6);
  b.etat[R[0]] = ETAT.repos;
  b.stress[B[0]] = 90;
  assert.ok(chanceDeToucher(b, B[0], R[0]) < nu * 0.6);
  const [x, y] = b.terrain.tranchees.get(5).ech[150];
  b.stress[B[0]] = 0;
  placer(b, R[0], x, y);
  placer(b, B[0], x, y + 30);
  assert.ok(chanceDeToucher(b, B[0], R[0]) < nu * 0.45);
});
test('la crête arrête les balles, le terrain plat non', () => {
  const { b } = arene([[63, 180]]),
    T = b.terrain,
    h = (x, y) => T.hauteur(x, y) + 1.5;
  assert.equal(ligneDeTir(T, 63, 175, h(63, 175), 63, 100, h(63, 100)), false);
  assert.equal(ligneDeTir(T, 30, 172, h(30, 172), 34, 171, h(34, 171)), true);
});
test('sous le feu, on se baisse et on cherche un trou', () => {
  const { b, B } = arene(grille(150, 172, 5));
  for (const i of B) b.stress[i] = 60;
  avancer(b, 0.5);
  assert.ok([POSE.accroupi, POSE.furtif, POSE.viseBas].includes(b.pose[B[0]]));
});
test('en groupe, personne ne fuit : on finit ses ordres sous le feu, même en voyant tomber les autres', () => {
  const { b, B } = arene(grille(150, 165, 12, 4));
  ordre(b, 0, 'aller', B, 150, 150);
  avancer(b, 1);
  for (const i of B.slice(0, 8)) b.mourir(i);
  assert.equal(b.pertes[0], 8);
  b.mourir(B[0]);
  assert.equal(b.pertes[0], 8, 'on ne meurt qu’une fois');
  avancer(b, 20, () => {
    for (const i of B.slice(8)) b.stress[i] = 100;
  });
  for (const i of B.slice(8))
    assert.ok(Math.hypot(b.x[i] - 150, b.y[i] - 150) < 7, `soldat ${i} en ${b.x[i].toFixed(0)}, ${b.y[i].toFixed(0)}`);
});
test('corps à corps : à bout portant, on se bat à la baïonnette', () => {
  const { b } = arene(grille(150, 150, 6, 3, 1.2), grille(150.6, 150.6, 6, 3, 1.2));
  let m = 0;
  avancer(b, 12, () => {
    m += b.evenements.filter((e) => e.e === 'melee').length;
    b.evenements = [];
  });
  assert.ok(m > 5);
  assert.ok(b.pertes[0] + b.pertes[1] >= 3);
});
test('un assaut à trois contre un enlève la tranchée', () => {
  let ok = 0;
  for (let g = 1; g <= 5; g++) {
    const [x, y] = [150, 80],
      { b, B, R } = arene(grille(136, 128, 30, 15), grille(143, 79, 10, 10, 1.8), { graine: g });
    ordre(b, 0, 'attaquer', B, x, y);
    avancer(b, 60);
    if (
      B.filter((i) => b.vivant(i)).length > 8 &&
      R.filter((i) => b.vivant(i) && distance(b, i, x, y) < 15).length === 0
    )
      ok++;
  }
  assert.ok(ok >= 4, `${ok}/5`);
});
test('un tireur seul s’arrête à portée et ne charge pas', () => {
  const { b, B, R } = arene([[150, 175]], [[150, 90]]);
  b.vie[R[0]] = b.vie[B[0]] = 1e6;
  ordre(b, 0, 'attaquer', B, 150, 90);
  let mini = 999;
  avancer(b, 90, () => {
    mini = Math.min(mini, distance(b, B[0], 150, 90));
  });
  assert.ok(mini > 25 && mini < 68, `${mini}`);
});
test('embuscade : un homme caché ne tire que de près', () => {
  const [x, y] = [150, 165],
    { b, B, R } = arene([[x, y]], [[x, y - 45]]);
  b.vie[R[0]] = b.vie[B[0]] = 1e6;
  ordre(b, 0, 'cacher', B, x, y);
  avancer(b, 20);
  b.evenements = [];
  assert.equal(
    tirs(b, 10, (e) => e.i === B[0]),
    0,
  );
  placer(b, R[0], b.x[B[0]] + 3, b.y[B[0]] - 9);
  assert.ok(tirs(b, 12, (e) => e.i === B[0]) > 0);
});
test('à l’assaut, un mur est un obstacle : on en fait le tour au lieu de pousser dessus', () => {
  const T = arene([]).b.terrain,
    mure = (b, i, k) => b.chemins.mure(b.x[i], b.y[i], b.x[k], b.y[k]);
  let n = 0,
    coinces = 0;
  for (const [ax, ay, bx, by] of T.murs)
    for (const c of [1, -1]) {
      const l = Math.hypot(bx - ax, by - ay),
        ux = (bx - ax) / l,
        uy = (by - ay) / l,
        mx = (ax + bx) / 2,
        my = (ay + by) / 2,
        file = (d, q) =>
          [...Array(q).keys()].map((k) => [
            mx - uy * c * d + ux * (k - (q - 1) / 2) * 0.9,
            my + ux * c * d + uy * (k - (q - 1) / 2) * 0.9,
          ]);
      const { b, B, R } = arene(file(5, 6), file(-3, 2));
      for (const i of [...B, ...R]) b.vie[i] = 1e6;
      ordre(b, 0, 'attaquer', B, mx + uy * c * 3, my - ux * c * 3);
      let coups = 0;
      avancer(b, 30, () => {
        b.stress.fill(0);
        for (const e of b.evenements) if (e.e === 'melee') coups++;
        if (b.tick > 25)
          for (const i of B) assert.equal(b.terrain.mur[b.terrain.case(b.x[i], b.y[i])], 0, 'personne dans un mur');
        b.evenements = [];
      });
      for (const i of B) {
        n++;
        if (R.every((k) => mure(b, i, k))) coinces++;
      }
      assert.ok(coups > 0, 'ils finissent au contact');
    }
  assert.ok(coinces <= n * 0.05, `${coinces} sur ${n} encore derrière un mur`);
});
test('pas de corps à corps à travers un mur', () => {
  const { b } = arene([]),
    [ax, ay, bx] = b.terrain.murs.find((m) => m[1] === m[3]),
    x = (ax + bx) / 2,
    a = arene([[x, ay - 0.8]], [[x, ay + 0.8]]);
  let coups = 0;
  avancer(a.b, 6, () => {
    coups += a.b.evenements.filter((e) => e.e === 'melee').length;
    a.b.evenements = [];
  });
  assert.equal(coups, 0);
});
test('les portes de la ferme laissent passer', () => {
  const { b } = arene([]),
    X = b.terrain.murs.flatMap((m) => [m[0], m[2]]),
    Y = b.terrain.murs.flatMap((m) => [m[1], m[3]]),
    cx = (Math.min(...X) + Math.max(...X)) / 2 - 3,
    cy = (Math.min(...Y) + Math.max(...Y)) / 2;
  for (const [x, y] of [
    [cx, Math.min(...Y) - 12],
    [cx, Math.max(...Y) + 12],
    [Math.min(...X) - 12, cy],
    [Math.max(...X) + 12, cy],
  ])
    for (const couvert of [false, true]) {
      const c = b.chemins.chercher(x, y, cx, cy, { couvert });
      assert.ok(c, 'un chemin existe');
      let px = x,
        py = y;
      for (let k = 0; k < c.length; k += 2) {
        assert.equal(
          b.chemins.mure(px, py, c[k], c[k + 1]),
          false,
          `le chemin traverse un mur vers ${c[k]}, ${c[k + 1]}`,
        );
        px = c[k];
        py = c[k + 1];
      }
    }
});
test('trois isolés à découvert, sous le feu, courent à l’abri ; quatre, ou sans feu, ou en tranchée, tiennent', () => {
  const essai = (n, stress, [x, y] = [150, 160]) => {
    const { b, B } = arene(suite(n).map((k) => [x + k * 2, y]));
    ordre(b, 0, 'aller', B, 150, 140);
    let fui = 0;
    avancer(b, 2, () => {
      for (const i of B) b.stress[i] = stress;
      fui = Math.max(fui, B.filter((i) => b.etat[i] === ETAT.fuite).length);
    });
    return { b, B, fui };
  };
  for (const n of [1, 2, 3]) assert.equal(essai(n, 90).fui, n, `${n} isolés`);
  assert.equal(essai(4, 90).fui, 0, 'à quatre, on tient');
  assert.equal(essai(3, 20).fui, 0, 'quelques balles ne suffisent pas');
  const [x, y] = arene([]).b.terrain.tranchees.get(0).ech[150],
    { b: t, B: T } = arene([[x, y]]);
  avancer(t, 2, () => {
    t.stress[T[0]] = 90;
  });
  assert.equal(t.etat[T[0]], ETAT.repos, 'en tranchée, on reste');
  const { b, B } = essai(3, 90);
  assert.ok(ordre(b, 0, 'aller', B, 150, 140).erreur, 'on ne les rappelle pas en pleine course');
  avancer(b, 40);
  assert.ok(
    B.every((i) => b.etat[i] === ETAT.repos && b.place[i] >= 0 && b.arrive[i]),
    'chacun dans un abri, calmé',
  );
  assert.ok(ordre(b, 0, 'aller', B, 150, 150).ok, 'ils obéissent de nouveau');
});
test('la tranchée protège de loin ; de près, c’est du 50/50, au tir comme au corps à corps', () => {
  const T = arene([]).b.terrain,
    [x, y] = T.tranchees.get(5).ech[150],
    essai = (d) => {
      const { b, B, R } = arene([[x, y + d]], [[x, y]]);
      b.bouge.fill(0);
      return [chanceDeToucher(b, B[0], R[0]), chanceDeToucher(b, R[0], B[0])];
    };
  const [a60, d60] = essai(60),
    [a25, d25] = essai(25),
    [a6, d6] = essai(6);
  assert.ok(a60 < d60 * 0.2, `à 60 m : ${a60.toFixed(3)} contre ${d60.toFixed(3)}`);
  assert.ok(a25 < d25 * 0.7 && a25 / d25 > a60 / d60, 'l’avantage fond en approchant');
  assert.ok(Math.abs(a6 - d6) < 0.01, `à 6 m : ${a6.toFixed(2)} contre ${d6.toFixed(2)}`);
  let bleus = 0,
    n = 0;
  for (let g = 1; g <= 60; g++) {
    const { b, B, R } = arene([[x + 0.4, y]], [[x - 0.6, y]], { graine: g });
    avancer(b, 20);
    if (b.vivant(B[0]) !== b.vivant(R[0])) {
      n++;
      if (b.vivant(B[0])) bleus++;
    }
  }
  assert.ok(n > 40 && bleus / n > 0.33 && bleus / n < 0.67, `corps à corps : ${bleus} sur ${n}`);
});
