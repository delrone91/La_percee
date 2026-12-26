import test from 'node:test';
import assert from 'node:assert/strict';
import { arrive, attendre, ouvrir, ouvrirNavigateur, zone } from './navigateur.mjs';
const pause = (t) => new Promise((r) => setTimeout(r, t));

test('une partie entière : du menu à l’écran de fin, puis on rejoue, sans fuite de mémoire', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n),
    memoire = () => p.evaluate(() => ({ ...APP.moteur.rendu.info.memory }));
  await p.mouse.click(...(await zone(p, 'nouvelle')));
  await arrive(p, 'preparation');
  await p.mouse.click(...(await zone(p, 'soldats:50')));
  let avant = null;
  for (let k = 0; k < 2; k++) {
    // Une vraie partie, mais courte et accélérée.
    await p.evaluate(() => {
      const f = APP.menu.surLancer;
      APP.menu.surLancer = (q) => {
        APP.menu.surLancer = f;
        return f({ ...q, duree: 2, vitesse: 20, graine: 8 });
      };
    });
    await p.mouse.click(...(await zone(p, 'lancer')));
    await attendre(p, () => window.JEU && JEU.commence);
    await p.evaluate(() => {
      JEU.choisir(JEU.etat.amis());
      JEU.envoyer('attaquer', 187, 80);
      JEU.envoyer('attaquer', 187.2, 33, { suite: true });
    });
    // La bataille finie, on reste sur le terrain tant qu'on veut ; seul le bouton mène au bilan.
    await p.waitForFunction(() => JEU.fini && document.getElementById('voir-fin').offsetParent, { timeout: 19000 });
    if (!k) {
      // Le résultat est connu, mais les hommes obéissent toujours.
      const avant = await p.evaluate(() => {
        const l = JEU.etat.amis();
        JEU.choisir(l);
        return { l, x: l.map((i) => JEU.etat.x[i]), y: l.map((i) => JEU.etat.y[i]), t: JEU.etat.temps };
      });
      await p.evaluate(() => {
        const [x, y] = JEU.centre([...JEU.choisis]);
        JEU.scene.camera.allerA(x, y, 60);
      });
      await pause(900);
      await p.mouse.move(700, 500);
      await p.mouse.click(700, 500, { button: 'right' });
      await attendre(p, () => [...JEU.choisis].some((i) => JEU.etat.missionDe.get(i)));
      await pause(1500);
      const r = await p.evaluate(
        ({ l, x, y }) => ({
          la: !!APP.jeu && !APP.retour && !APP.menu.actif,
          bouge: l.filter((i, k) => Math.hypot(JEU.etat.x[i] - x[k], JEU.etat.y[i] - y[k]) > 1).length,
          t: JEU.etat.temps,
          texte: document.getElementById('resultat').textContent,
          bilan: !!document.getElementById('voir-fin').offsetParent,
          fini: JEU.fini,
        }),
        avant,
      );
      assert.ok(r.la && r.bilan, 'toujours sur le terrain, et le bouton attend');
      assert.ok(r.bouge > avant.l.length / 3, `${r.bouge} hommes sur ${avant.l.length} ont bougé`);
      assert.ok(r.t > avant.t + 5, 'le temps continue');
      assert.ok(r.fini.temps <= 121, 'le bilan, lui, est arrêté');
      assert.equal(r.texte, r.fini.victoire ? 'Victoire' : 'Défaite');
      await p.keyboard.press('t');
      await pause(80);
      assert.ok(await p.evaluate(() => !!JEU.trace), 'on peut encore dessiner une tranchée');
      assert.ok(await p.evaluate(() => !!document.getElementById('voir-fin').offsetParent));
      await p.keyboard.press('Escape');
    }
    await p.click('#voir-fin');
    await p.waitForFunction(() => APP.menu.actif && APP.menu.nom === 'fin' && !APP.jeu && !APP.retour, {
      timeout: 9000,
    });
    const f = await p.evaluate(() => APP.menu.fin);
    assert.equal(typeof f.victoire, 'boolean');
    assert.ok(f.temps <= 121 && f.total === 50 && f.debout <= 50);
    assert.equal(await p.$eval('#interface', (e) => e.hidden), true);
    assert.ok(await zone(p, 'rejouer'));
    if (k) {
      const m = await memoire();
      assert.ok(
        m.textures <= avant.textures + 3 && m.geometries <= avant.geometries + 30,
        `${JSON.stringify(avant)} puis ${JSON.stringify(m)}`,
      );
    }
    avant = await memoire();
    await p.mouse.click(...(await zone(p, 'rejouer')));
    await arrive(p, 'preparation');
    assert.equal(await p.$eval('[data-zone="soldats:50"]', (e) => e.getAttribute('aria-pressed')), 'true');
  }
  assert.deepEqual(p.erreurs, []);
});
