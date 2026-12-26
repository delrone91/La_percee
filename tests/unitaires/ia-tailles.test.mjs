import test from 'node:test';
import assert from 'node:assert/strict';
import { partieIA } from '../aide.mjs';

for (const soldats of [5, 50, 300])
  test(`l’IA joue avec ${soldats} soldats`, () => {
    assert.ok(partieIA({ soldats, duree: 3 }).b.fin);
  });
