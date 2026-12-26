import test from 'node:test';
import assert from 'node:assert/strict';
import { serie } from '../../outils/equilibre.mjs';

// Le risque numéro un de CONCEPT.md : si défendre est plus facile qu'attaquer, il ne se passe rien.
test('une attaque concentrée perce une ligne étalée', () => {
  const r = serie({ n: 60 }, 5);
  assert.ok(r.reussite >= 0.8, JSON.stringify(r));
});
test('mais un petit groupe échoue', () => {
  const r = serie({ n: 15 }, 5);
  assert.ok(r.reussite <= 0.4, JSON.stringify(r));
});
