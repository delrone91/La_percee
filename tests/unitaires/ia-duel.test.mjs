import test from 'node:test';
import assert from 'node:assert/strict';
import { partieIA } from '../aide.mjs';

test('l’agressive attaque plus tôt que la prudente', () => {
  const a = partieIA({ ia: ['agressive', 'prudente'], graine: 3 });
  assert.ok(a.premiere[0] < 9 * 60, `${a.premiere[0]}`);
  assert.ok(a.premiere[1] === null || a.premiere[1] > a.premiere[0]);
});
