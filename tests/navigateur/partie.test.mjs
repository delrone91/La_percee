import test from 'node:test'; import assert from 'node:assert/strict';
import { arrive, attendre, ouvrir, ouvrirNavigateur, zone } from './navigateur.mjs';

test('une partie entière : du menu à l’écran de fin, puis on rejoue, sans fuite de mémoire', async (t) => {
  const n = await ouvrirNavigateur(t); if (!n) return; const p = await ouvrir(n), memoire = () => p.evaluate(() => ({ ...APP.moteur.rendu.info.memory })); await p.mouse.click(...await zone(p, 'nouvelle')); await arrive(p, 'preparation'); await p.mouse.click(...await zone(p, 'soldats:50')); let avant = null;
  for (let k = 0; k < 2; k++) {
    // Une vraie partie, mais courte et accélérée.
    await p.evaluate(() => { const f = APP.menu.surLancer; APP.menu.surLancer = (q) => { APP.menu.surLancer = f; return f({ ...q, duree: 2, vitesse: 20, graine: 8 }); }; }); await p.mouse.click(...await zone(p, 'lancer')); await attendre(p, () => window.JEU && JEU.commence); await p.evaluate(() => { JEU.choisir(JEU.etat.amis()); JEU.envoyer('attaquer', 187, 80); JEU.envoyer('attaquer', 187.2, 33, { suite: true }); });
    await p.waitForFunction(() => APP.menu.actif && APP.menu.nom === 'fin' && !APP.jeu && !APP.retour, { timeout: 19000 }); const f = await p.evaluate(() => APP.menu.fin); assert.equal(typeof f.victoire, 'boolean'); assert.ok(f.temps <= 121 && f.total === 50 && f.debout <= 50); assert.equal(await p.$eval('#interface', (e) => e.hidden), true); assert.ok(await zone(p, 'rejouer'));
    if (k) { const m = await memoire(); assert.ok(m.textures <= avant.textures + 3 && m.geometries <= avant.geometries + 30, `${JSON.stringify(avant)} puis ${JSON.stringify(m)}`); } avant = await memoire(); await p.mouse.click(...await zone(p, 'rejouer')); await arrive(p, 'preparation'); assert.equal(await p.$eval('[data-zone="soldats:50"]', (e) => e.getAttribute('aria-pressed')), 'true');
  }
  assert.deepEqual(p.erreurs, []);
});
