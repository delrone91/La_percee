import test from 'node:test';
import assert from 'node:assert/strict';
import { Bataille } from '../../src/bataille/bataille.js';
import { ordre, suite } from '../aide.mjs';

// On compte le temps de processeur, pas l'heure : le résultat ne dépend pas du reste de la machine.
test('fluidité : 1000 soldats se calculent bien plus vite que le temps réel', () => {
  const b = new Bataille({ soldats: 500 });
  ordre(b, 0, 'attaquer', suite(500), 160, 80);
  ordre(b, 1, 'attaquer', suite(500, 500), 160, 190);
  const t = process.cpuUsage();
  let n = 0;
  for (; n < 300 && !b.fin; n++) b.avancer();
  const c = process.cpuUsage(t),
    ms = (c.user + c.system) / 1000 / n;
  assert.ok(ms < 30, `${ms.toFixed(1)} ms par calcul, pour 100 ms disponibles`);
});
