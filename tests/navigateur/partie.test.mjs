import test from 'node:test'; import assert from 'node:assert/strict';
import { arrive, attendre, ouvrir, ouvrirNavigateur, zone } from './navigateur.mjs';
const pause = (t) => new Promise((r) => setTimeout(r, t));

test('une partie entière : du menu à l’écran de fin, puis on rejoue, sans fuite de mémoire', async (t) => {
  const n = await ouvrirNavigateur(t); if (!n) return; const p = await ouvrir(n), memoire = () => p.evaluate(() => ({ ...APP.moteur.rendu.info.memory })); await p.mouse.click(...await zone(p, 'nouvelle')); await arrive(p, 'preparation'); await p.mouse.click(...await zone(p, 'soldats:50')); let avant = null;
  for (let k = 0; k < 2; k++) {
    // Une vraie partie, mais courte et accélérée.
    await p.evaluate(() => { const f = APP.menu.surLancer; APP.menu.surLancer = (q) => { APP.menu.surLancer = f; return f({ ...q, duree: 2, vitesse: 20, graine: 8 }); }; }); await p.mouse.click(...await zone(p, 'lancer')); await attendre(p, () => window.JEU && JEU.commence); await p.evaluate(() => { JEU.choisir(JEU.etat.amis()); JEU.envoyer('attaquer', 187, 80); JEU.envoyer('attaquer', 187.2, 33, { suite: true }); });
    // La bataille finie, on reste sur le terrain tant qu'on veut ; seul le bouton mène au bilan.
    await p.waitForFunction(() => JEU.fini && document.getElementById('voir-fin').offsetParent, { timeout: 19000 });
    if (!k) {
      const avant = await p.evaluate(() => [JEU.scene.camera.x, JEU.etat.x.join()]); await p.keyboard.down('d'); await pause(500); await p.keyboard.up('d'); await pause(3600); const r = await p.evaluate(() => ({ la: !!APP.jeu && !APP.retour && !APP.menu.actif, x: JEU.scene.camera.x, places: JEU.etat.x.join(), poses: [...new Set([...JEU.etat.pose].filter((_, i) => !JEU.etat.mort[i]))], ordres: JEU.etat.missions.size, texte: document.getElementById('resultat').textContent, victoire: JEU.fini.victoire }));
      assert.ok(r.la, 'toujours sur le terrain'); assert.ok(r.x > avant[0] + 1, 'la caméra bouge encore'); assert.equal(r.places, avant[1], 'plus personne ne bouge'); assert.ok(r.poses.every((q) => q === 0 || q === 3), `personne ne court sur place : ${r.poses}`); assert.equal(r.ordres, 0); assert.equal(r.texte, r.victoire ? 'Victoire' : 'Défaite');
      await p.keyboard.press('t'); await pause(80); assert.equal(await p.evaluate(() => JEU.trace), null); assert.equal(await p.$eval('#alerte', (e) => e.textContent), 'La bataille est finie');
    }
    await p.click('#voir-fin'); await p.waitForFunction(() => APP.menu.actif && APP.menu.nom === 'fin' && !APP.jeu && !APP.retour, { timeout: 9000 }); const f = await p.evaluate(() => APP.menu.fin); assert.equal(typeof f.victoire, 'boolean'); assert.ok(f.temps <= 121 && f.total === 50 && f.debout <= 50); assert.equal(await p.$eval('#interface', (e) => e.hidden), true); assert.ok(await zone(p, 'rejouer'));
    if (k) { const m = await memoire(); assert.ok(m.textures <= avant.textures + 3 && m.geometries <= avant.geometries + 30, `${JSON.stringify(avant)} puis ${JSON.stringify(m)}`); } avant = await memoire(); await p.mouse.click(...await zone(p, 'rejouer')); await arrive(p, 'preparation'); assert.equal(await p.$eval('[data-zone="soldats:50"]', (e) => e.getAttribute('aria-pressed')), 'true');
  }
  assert.deepEqual(p.erreurs, []);
});
