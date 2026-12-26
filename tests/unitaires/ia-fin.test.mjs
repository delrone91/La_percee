import test from 'node:test';
import assert from 'node:assert/strict';
import { partie } from '../aide.mjs';

for (const [ia, graine] of [
  ['equilibree', 5],
  ['agressive', 4],
])
  test(`sans limite de temps, l’IA ${ia} finit par conclure`, () => {
    const { s, b } = partie({ soldats: 100, duree: 0, graine, ia }, [false, false]);
    while (!b.fin && b.temps < 3000) s.avancer();
    assert.ok(b.fin, 'toujours pas finie après 50 minutes');
    assert.notEqual(b.fin.raison, 'temps');
  });
