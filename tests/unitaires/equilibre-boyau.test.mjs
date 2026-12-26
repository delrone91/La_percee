import test from 'node:test';
import assert from 'node:assert/strict';
import { serie } from '../../outils/equilibre.mjs';

test('creuser un boyau d’approche réduit les pertes', () => {
  const face = serie({ n: 50 }, 6),
    boyau = serie({ n: 50, boyau: true }, 6);
  assert.ok(boyau.pertes < face.pertes, `${boyau.pertes} contre ${face.pertes}`);
});
