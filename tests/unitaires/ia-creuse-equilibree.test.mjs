import test from 'node:test';
import assert from 'node:assert/strict';
import { partie } from '../aide.mjs';

test('l’IA equilibree creuse son réseau, sans jamais traverser un mur', () => {
  let m = 0,
    n = 0;
  for (const graine of [2, 5]) {
    const { s, b } = partie({ soldats: 100, duree: 0, graine, ia: 'equilibree' }, [false, false]);
    while (!b.fin && b.temps < 600) s.avancer();
    m += (b.creuse[0] + b.creuse[1]) / 4;
    const l = [...b.terrain.tranchees.values()].filter((t) => !t.depart);
    n += l.length / 4;
    for (const t of l)
      for (const [x, y] of t.ech)
        assert.equal(b.terrain.mur[b.terrain.case(x, y)], 0, `mur en ${x.toFixed(0)}, ${y.toFixed(0)}`);
  }
  assert.ok(m > 110, `${m.toFixed(0)} m par camp`);
  assert.ok(n >= 2, `${n.toFixed(1)} tranchées par camp`);
});
