import test from 'node:test'; import assert from 'node:assert/strict';
import { attendre, ouvrirBataille, ouvrirNavigateur, pause } from './navigateur.mjs';

test('le combat à l’écran', async (t) => {
  const n = await ouvrirNavigateur(t); if (!n) return; const p = await ouvrirBataille(n, 'graine=6&soldats=80&ia=agressive&vitesse=8'); await p.evaluate(() => { JEU.choisir(JEU.etat.amis()); JEU.envoyer('attaquer', 160, 80); JEU.scene.camera.allerA(160, 110, 80); });
  await attendre(p, () => JEU.etat.reperes > 5 && JEU.etat.debout < 80); await attendre(p, () => [...JEU.etat.mort].filter(Boolean).length > 3); assert.ok(await p.evaluate(() => JSON.parse(JEU.tableau.b.texte).length === 4)); await attendre(p, () => !document.getElementById('alerte').hidden); assert.match(await p.$eval('#alerte', (e) => e.textContent), /Espace$/); assert.ok(await p.evaluate(() => [...JEU.choisis].every((i) => !JEU.etat.mort[i])), 'les morts quittent la sélection'); assert.deepEqual(p.erreurs, []);
});

for (const qualite of ['Légère', 'Belle']) test(`qualité ${qualite} et couleurs bleu et jaune`, async (t) => { const n = await ouvrirNavigateur(t); if (!n) return; const p = await ouvrirBataille(n, 'graine=5&soldats=30', { qualite, camps: 'Bleu et jaune', taille: 'Grande' }); await pause(400); assert.equal(await p.evaluate(() => JEU.scene.soldats.boules.material.color.getHexString()), 'e9b21a'); assert.deepEqual(p.erreurs, []); });
