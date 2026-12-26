import test from 'node:test';
import assert from 'node:assert/strict';
import { serie } from '../../outils/equilibre.mjs';

test('à forces égales et regroupées, la défense tient', () => {
  const r = serie({ n: 60, renfort: 60 }, 5);
  assert.ok(r.reussite <= 0.4, JSON.stringify(r));
});
