import test from 'node:test';
import assert from 'node:assert/strict';
import { arrive, attendre, ouvrir, ouvrirNavigateur, pause } from './navigateur.mjs';

const FORMES = [
  [1918, 914],
  [1280, 1024],
  [2560, 1080],
];

test('aucune bande : tout remplit la fenêtre, grandes fenêtres', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n);
  for (const [l, h] of FORMES)
    await t.test(`${l} x ${h}`, async () => {
      await p.setViewport({ width: l, height: h });
      await attendre(
        p,
        (a, b) => {
          const c = document.getElementById('terrain').getBoundingClientRect();
          return innerWidth === a && innerHeight === b && c.width === a && c.height === b && APP.moteur.l === a;
        },
        l,
        h,
      );
      for (const e of ['accueil', 'preparation']) {
        await p.evaluate((q) => APP.menu.aller(q), e);
        await arrive(p, e);
        await pause(120);
        const d = await p.$$eval('.zone', (z) =>
          z
            .map((x) => [x.getAttribute('aria-label'), x.getBoundingClientRect()])
            .filter(([, q]) => q.left < -3 || q.top < -3 || q.right > innerWidth + 3 || q.bottom > innerHeight + 3)
            .map(([a]) => a),
        );
        assert.deepEqual(d, []);
        assert.equal(await p.evaluate(() => APP.menu.mur.sections.get(APP.menu.nom).L.large), l / h >= 1.02);
      }
      // Aux quatre coins, il y a de la pierre éclairée, pas du vide.
      const coins = await p.evaluate(() => {
        APP.menu.image(0.001);
        const g = document.createElement('canvas');
        g.width = g.height = 40;
        const c = g.getContext('2d');
        APP.moteur.debut();
        APP.menu.image(0.001);
        c.drawImage(document.getElementById('terrain'), 0, 0, 40, 40);
        return [
          [1, 1],
          [38, 1],
          [1, 38],
          [38, 38],
        ].map(([x, y]) => {
          const d = c.getImageData(x, y, 1, 1).data;
          return d[0] + d[1] + d[2];
        });
      });
      for (const v of coins) assert.ok(v > 45, `coin vide : ${coins}`);
    });
  assert.deepEqual(p.erreurs, []);
});
