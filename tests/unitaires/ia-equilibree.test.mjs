import test from 'node:test';
import assert from 'node:assert/strict';
import { partieIA } from '../aide.mjs';

test('IA equilibree : joue une partie entière contre elle-même', () => {
  const r = partieIA({ ia: 'equilibree' });
  assert.ok(r.b.fin);
  assert.ok(r.ordres > (r.b.temps / 60) * 2, `${r.ordres} ordres en ${(r.b.temps / 60).toFixed(1)} min`);
  assert.ok(r.refus < r.ordres * 0.05, `${r.refus}/${r.ordres} ordres refusés`);
  assert.ok(r.b.creuse[0] + r.b.creuse[1] > 20);
  assert.ok(r.b.pertes[0] + r.b.pertes[1] > 20, 'il se passe quelque chose');
});
