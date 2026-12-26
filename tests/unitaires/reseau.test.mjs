import test from 'node:test';
import assert from 'node:assert/strict';
import { poserMine } from '../../src/bataille/genie.js';
import { avancer, ordre, partie, placer, suite } from '../aide.mjs';
import { decoder, encoder, OCTETS } from '../../src/commun/protocole.js';
import { Bataille } from '../../src/bataille/bataille.js';
import { Etat } from '../../src/interface/etat.js';

test('8 octets par soldat, et rien ne se perd', () => {
  const b = new Bataille({ soldats: 500 }),
    l = suite(1000),
    t = encoder(b, l);
  assert.equal(t.byteLength, 1000 * OCTETS);
  assert.equal(OCTETS, 8);
  b.pose[3] = 7;
  b.vie[3] = 30;
  b.etat[3] = 4;
  b.aTire[3] = b.tick;
  let n = 0;
  decoder(encoder(b, l), (i, x, y, cap, pose, vie, tir, etat) => {
    n++;
    assert.ok(Math.abs(x - b.x[i]) < 0.01 && Math.abs(y - b.y[i]) < 0.01);
    const d = Math.abs(Math.atan2(Math.sin(cap - b.cap[i]), Math.cos(cap - b.cap[i])));
    assert.ok(d < 0.06);
    if (i === 3) assert.deepEqual([pose, vie, tir, etat], [7, 1, 1, 4]);
  });
  assert.equal(n, 1000);
});
test('débit : moins de 0,65 Mbit/s pour 1000 soldats', () => {
  const b = new Bataille({ soldats: 500 });
  assert.ok((encoder(b, suite(1000)).byteLength * 8 * 10) / 1e6 < 0.65);
});
test('le serveur n’envoie jamais un ennemi invisible', () => {
  const { s, b, recus } = partie({ soldats: 60, ia: 'agressive', duree: 6 }, [true, false]);
  let vus = 0;
  for (let t = 0; t < 3000 && !b.fin; t++) {
    if (t % 400 === 50) ordre(b, 0, 'attaquer', suite(60), 60 + t / 20, 90);
    s.avancer();
    const m = recus[0].at(-1);
    if (m.type !== 'etat') continue;
    decoder(m.soldats, (i) => {
      if (i >= 60) {
        vus++;
        assert.ok(b.vu[i], `soldat ${i} envoyé alors qu’il est caché`);
      }
    });
    for (const e of m.evenements) if (e.e === 'tir' && e.i === -1) assert.equal(e.x0, undefined);
    recus[0].length = 1;
  }
  assert.ok(vus > 100);
});
test('tranchées adverses : inconnues tant qu’on ne les a pas vues', () => {
  const { s, b, recus } = partie({ soldats: 20 }, [true, true]),
    l = suite(20, 20);
  ordre(b, 1, 'creuser', l.slice(0, 10), 0, 0, {
    trace: [
      [60, 60],
      [80, 60],
    ],
  });
  for (let t = 0; t < 900; t++) s.avancer();
  assert.ok(b.creuse[1] > 15);
  assert.ok(!recus[0].some((m) => m.tranchees));
  assert.ok(recus[1].some((m) => m.tranchees && m.tranchees[0].prevue));
  for (let k = 0; k < 4; k++) placer(b, k, 66 + k * 2, 70);
  b.recharge.fill(999);
  for (let t = 0; t < 25; t++) s.avancer();
  const r = recus[0].filter((m) => m.tranchees).at(-1).tranchees[0];
  assert.equal(r.camp, 1);
  assert.equal(r.prevue, false);
  assert.ok(r.prof.some((p) => p > 200));
});
test('mines adverses : absentes des messages tant qu’elles ne sont pas repérées', () => {
  const { s, b, recus } = partie({ soldats: 10 }, [true, true]);
  poserMine(b, 1, 150, 120);
  poserMine(b, 0, 150, 160);
  for (let t = 0; t < 12; t++) s.avancer();
  const m = recus[0].filter((q) => q.mines).at(-1).mines;
  assert.equal(m.length, 1);
  assert.equal(m[0].amie, true);
});
test('alertes : chacun reçoit seulement les siennes', () => {
  const { s, b, recus } = partie({ soldats: 10 }, [true, true]);
  b.alerter(1, 'x', 'Secret', 1, 1);
  b.alerter(1, 'x', 'Secret', 1, 1);
  s.avancer();
  assert.ok(!recus[0].flatMap((m) => m.evenements || []).some((e) => e.texte === 'Secret'));
  assert.equal(recus[1].flatMap((m) => m.evenements || []).filter((e) => e.texte === 'Secret').length, 1);
});
test('un ordre refusé est expliqué au joueur', () => {
  const { s, recus } = partie({ soldats: 10 });
  s.recevoir(0, { type: 'ordre', ordre: 'danser', soldats: [1], x: 1, y: 1 });
  assert.ok(recus[0].some((m) => m.type === 'refus' && m.erreur));
});
test('tous les messages passent par le réseau (copiables, sans fonction)', () => {
  const { s, b, recus } = partie({ soldats: 30, ia: 'agressive' });
  ordre(b, 0, 'creuser', suite(8), 0, 0, {
    trace: [
      [100, 180],
      [110, 170],
    ],
  });
  ordre(b, 0, 'pieger', suite(4, 10), 120, 170);
  for (let t = 0; t < 200; t++) s.avancer();
  for (const m of recus[0]) {
    structuredClone(m);
    JSON.stringify({ ...m, soldats: null });
  }
});
test('même graine, mêmes ordres : exactement la même bataille', () => {
  const jouer = () => {
    const { s, b } = partie({ soldats: 40, graine: 9, ia: 'agressive' });
    for (let t = 0; t < 1500 && !b.fin; t++) {
      if (t === 100) ordre(b, 0, 'attaquer', suite(30), 150, 90);
      s.avancer();
    }
    return [b.pertes, [...b.x], [...b.stress]];
  };
  assert.deepEqual(jouer(), jouer());
});
test('fin de partie : chacun reçoit son résultat', () => {
  const { s, b, recus } = partie({ soldats: 10 }, [true, true]);
  b.terminer(0, 'poste');
  b.tick--;
  s.b.fin = b.fin;
  const f = b.fin;
  b.fin = null;
  b.terminer(0, 'poste');
  assert.equal(f.gagnant, 0);
  const g = partie({ soldats: 10, duree: 0.05 }, [true, true]);
  while (!g.b.fin) g.s.avancer();
  const a = g.recus[0].at(-1).fin,
    c = g.recus[1].at(-1).fin;
  assert.notEqual(a.victoire, c.victoire);
  assert.equal(a.debout, 10);
  void recus;
});
test('côté joueur : l’état se reconstruit et le mouvement est lissé', () => {
  const { s, b, recus } = partie({ soldats: 20 }),
    e = new Etat(20, 0);
  ordre(b, 0, 'aller', suite(5), 200, 215);
  let t = 0;
  for (let k = 0; k < 40; k++) {
    s.avancer();
    t += 0.1;
    e.recevoir(recus[0].at(-1), t);
    e.lisser(t);
  }
  const a = e.x[0];
  e.lisser(t + 0.05);
  const m = e.x[0];
  e.lisser(t + 0.1);
  const c = e.x[0];
  assert.ok((a <= m && m <= c) || (a >= m && m >= c));
  assert.ok(Math.abs(c - b.x[0]) < 0.05);
  assert.equal(e.amis().length, 20);
  assert.equal(e.missionDe.get(0).etapes[0].type, 'aller');
  b.mourir(0);
  s.avancer();
  e.recevoir(recus[0].at(-1), t + 0.1);
  assert.equal(e.mort[0], 1);
  assert.equal(e.amis().length, 19);
  assert.equal(e.debout, 19);
  void avancer;
});
test('barbelés coupés hors de vue : le joueur les découvre en repassant par là', () => {
  const { s, b, recus } = partie({ soldats: 10 }, [true, true]),
    n = b.terrain.barbeles.findIndex((q) => q.camp === 1 && Math.abs(q.x - 150) < 3),
    f = b.terrain.barbeles[n],
    vus = () => recus[0].flatMap((m) => m.coupes || []);
  b.recharge.fill(1e9);
  b.terrain.couper(n);
  for (let t = 0; t < 25; t++) s.avancer();
  assert.deepEqual(vus(), []);
  placer(b, 0, f.x, f.y + 12);
  for (let t = 0; t < 25; t++) s.avancer();
  assert.deepEqual(vus(), [n], 'annoncé une seule fois');
});
test('chaque soldat envoyé quelque part a sa place annoncée, et c’est bien là qu’il va', () => {
  const { s, b, recus } = partie({ soldats: 30 }),
    e = new Etat(30, 0);
  let t = 0;
  const avance = (n) => {
    for (let k = 0; k < n; k++) {
      s.avancer();
      t += 0.1;
      e.recevoir(recus[0].at(-1), t);
      e.lisser(t + 0.1);
    }
  };
  b.recharge.fill(1e9);
  avance(2);
  assert.deepEqual(e.places(suite(30)), []);
  ordre(b, 0, 'aller', suite(12), 150, 172);
  avance(1);
  const p = e.places(suite(12));
  assert.equal(p.length, 12);
  assert.equal(new Set(p.map(([, x, y]) => `${x},${y}`)).size, 12, 'jamais deux au même endroit');
  for (const [i, x, y] of p)
    assert.ok(Math.abs(x - b.butX[i]) < 0.06 && Math.abs(y - b.butY[i]) < 0.06 && Math.hypot(x - 150, y - 172) < 9);
  avance(3);
  assert.ok(
    recus[0].slice(-3).every((m) => !m.missions),
    'les places ne sont pas renvoyées en boucle',
  );
  b.mourir(3);
  avance(1);
  assert.equal(e.places(suite(12)).length, 11, 'un mort perd sa place, les autres la gardent');
  avance(300);
  const la = suite(12).filter((i) => i !== 3 && Math.hypot(b.x[i] - b.butX[i], b.y[i] - b.butY[i]) < 0.5),
    reste = e.places(suite(12)).map(([i]) => i);
  assert.ok(la.length > 0 && reste.length > 0, `${la.length} arrivés, ${reste.length} en route`);
  assert.ok(
    la.every((i) => !reste.includes(i)),
    'chaque point s’efface dès que son soldat arrive',
  );
  avance(500);
  assert.deepEqual(e.places(suite(12)), [], 'une fois arrivés, plus de point');
  for (const [i, x, y] of p)
    if (i !== 3)
      assert.ok(
        Math.hypot(b.x[i] - x, b.y[i] - y) < 1,
        `soldat ${i} : à ${Math.hypot(b.x[i] - x, b.y[i] - y).toFixed(1)} m de son point`,
      );
});
test('dès le premier message, chacun est à sa vraie place', () => {
  const { s, b, recus } = partie({ soldats: 20 }),
    e = new Etat(20, 0);
  s.avancer();
  e.recevoir(recus[0].at(-1), 0.1);
  for (const u of [0.1, 0.15, 0.2]) {
    e.lisser(u);
    for (const i of suite(20))
      assert.ok(Math.hypot(e.x[i] - b.x[i], e.y[i] - b.y[i]) < 0.05, `soldat ${i} : ${e.x[i]}, ${e.y[i]}`);
  }
});
