import test from 'node:test';
import assert from 'node:assert/strict';
import { Serveur, vuePour } from '../../src/bataille/serveur.js';
import { Commandant } from '../../src/bataille/ia.js';
import { partie } from '../aide.mjs';

test('l’IA ne triche pas : elle ne reçoit que les ennemis visibles', () => {
  const s = new Serveur({ soldats: 50 });
  for (let t = 0; t < 50; t++) s.avancer();
  const v = vuePour(s.b, 1);
  assert.equal(v.ennemis.length, [...s.b.vu].slice(0, 50).filter(Boolean).length);
  assert.equal(v.moi.length, 50);
  assert.ok(!('b' in v));
});
test('l’IA donne ses ordres sous forme de messages, comme un joueur', () => {
  const s = new Serveur({ soldats: 100 }),
    ia = new Commandant(1, 'equilibree', 5);
  for (let t = 0; t < 20; t++) s.b.avancer();
  for (const o of ia.penser(vuePour(s.b, 1))) {
    assert.equal(o.type, 'ordre');
    assert.ok(o.soldats.every((i) => i >= 100));
    structuredClone(o);
  }
});
test('un caractère inconnu retombe sur l’équilibrée', () => {
  assert.deepEqual(new Commandant(0, 'folle').c, new Commandant(0, 'equilibree').c);
});
test('l’IA n’abandonne pas : même réduite à quelques hommes, elle finit par retenter quelque chose', () => {
  for (const graine of [4, 6]) {
    const { s, b } = partie({ soldats: 100, duree: 20, graine, ia: 'agressive' }, [false, false]);
    let dernier = 0,
      vide = 0;
    const f = b.recevoir.bind(b);
    b.recevoir = (c, m) => {
      dernier = b.temps;
      return f(c, m);
    };
    while (!b.fin && b.temps < 1190) {
      s.avancer();
      if (Math.min(100 - b.pertes[0], 100 - b.pertes[1]) >= 10) vide = Math.max(vide, b.temps - dernier);
    }
    assert.ok(vide < 260, `graine ${graine} : ${vide.toFixed(0)} s sans un seul ordre`);
  }
});
test('l’IA apprend de ses pertes : elle envoie moins de monde là où elle s’est fait tailler, puis elle oublie', () => {
  const { s, b } = partie({ soldats: 200, duree: 0, graine: 7, ia: 'equilibree' }, [true, false]),
    P = b.positions,
    envois = P.map(() => []),
    f = b.recevoir.bind(b);
  b.recevoir = (c, m) => {
    if (c === 1 && ['aller', 'attaquer'].includes(m.ordre) && !m.suite)
      P.forEach((p, k) => {
        if (Math.hypot(m.x - p.x, m.y - p.y) < 8) envois[k].push([b.temps, m.soldats.length]);
      });
    return f(c, m);
  };
  while (b.temps < 100) s.avancer();
  const k = envois.findIndex((l) => l.length);
  assert.ok(k >= 0, 'elle tient au moins une position');
  const premier = envois[k][0][1],
    p = P[k];
  assert.ok(premier >= 10, `${premier}`);
  // On fauche tous ceux qui s'approchent de cette position pendant deux minutes.
  while (b.temps < 230) {
    s.avancer();
    for (let i = 200; i < 400; i++) if (b.vivant(i) && Math.hypot(b.x[i] - p.x, b.y[i] - p.y) < 22) b.mourir(i);
  }
  const pendant = envois[k].filter(([t]) => t > 100 && t < 230),
    total = pendant.reduce((a, q) => a + q[1], 0);
  assert.ok(
    pendant.every(([, n]) => n <= premier),
    'jamais plus qu’au début',
  );
  assert.ok(total < premier * 3, `${total} hommes sacrifiés en tout, au lieu d’un flot continu`);
  const fin = envois[k].filter(([t]) => t > 190 && t < 230);
  assert.ok(
    fin.every(([, n]) => n <= premier * 0.6),
    `à la fin : ${fin.map((q) => q[1])} contre ${premier} au départ`,
  );
});
