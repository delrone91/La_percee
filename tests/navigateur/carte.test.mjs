import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ecrire, produire } from '../../outils/carte/carte.mjs';
import { attendre, ouvrirNavigateur } from './navigateur.mjs';

test('la carte 2D dans le navigateur', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const fichiers = [];
  t.after(() => {
    for (const f of fichiers) fs.unlinkSync(f);
  });
  const ouvrir = async (o, suite = '', taille = [1300, 850]) => {
    const f = ecrire(await produire(o), `essai-${process.pid}-${fichiers.length}`);
    fichiers.push(f);
    const p = await n.newPage();
    p.erreurs = [];
    p.on('pageerror', (e) => p.erreurs.push(e.message));
    p.on('requestfailed', (r) => p.erreurs.push(r.url()));
    await p.setViewport({ width: taille[0], height: taille[1] });
    await p.goto(pathToFileURL(f).href + '#' + suite);
    await attendre(p, () => window.CARTE && CARTE.prete);
    return p;
  };
  /** L'image réduite à 60 x 40, et l'écart le plus fort entre deux images : le dessin varie un peu selon la carte graphique. */
  const image = (p) =>
      p.evaluate(() => {
        const k = document.createElement('canvas');
        k.width = 60;
        k.height = 40;
        const g = k.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(document.getElementById('carte'), 0, 0, 60, 40);
        return [...g.getImageData(0, 0, 60, 40).data];
      }),
    ecart = (a, b) => a.reduce((m, v, k) => Math.max(m, Math.abs(v - b[k])), 0);
  await t.test('une partie : le temps, les calques, un soldat', async () => {
    const p = await ouvrir({ mode: 'partie', graine: '3', soldats: '40', duree: '4', ia: 'agressive' });
    assert.match(await p.$eval('#titre', (e) => e.textContent), /^Partie 3/);
    const a = await image(p);
    await p.evaluate(() => CARTE.aller(90));
    const b = await image(p);
    assert.ok(ecart(a, b) > 12);
    assert.equal(await p.$eval('#heure', (e) => e.textContent), '01:30');
    await p.click('[data-calque="soldats"]');
    assert.ok(ecart(await image(p), b) > 12, 'sans les soldats');
    await p.click('[data-calque="soldats"]');
    assert.ok(ecart(await image(p), b) < 8, 'avec, comme avant');
    const [x, y, i] = await p.evaluate(() => {
      const v = D.versions[0],
        i = v.mort.findIndex((m) => m > 200),
        q = pos(v, i, 90),
        r = document.getElementById('carte').getBoundingClientRect();
      return [r.x + q[0] * CARTE.E.vue.k + CARTE.E.vue.x, r.y + q[1] * CARTE.E.vue.k + CARTE.E.vue.y, i];
    });
    await p.mouse.click(x, y);
    assert.ok(await p.evaluate(() => CARTE.E.soldat !== null), `soldat ${i}`);
    assert.match(await p.$eval('#fiche h2', (e) => e.textContent), /^Soldat \d+, camp (bleu|rouge)$/);
    await p.click('#jouer');
    await attendre(p, () => CARTE.E.t > 95);
    await p.click('#jouer');
    const s = await p.evaluate(() => CARTE.E.t);
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(await p.evaluate(() => CARTE.E.t), s);
    const k = await p.evaluate(() => CARTE.E.vue.k);
    await p.mouse.move(400, 300);
    await p.mouse.wheel({ deltaY: -400 });
    await attendre(p, (q) => CARTE.E.vue.k > q, k);
    await p.click('#journal button');
    assert.deepEqual(p.erreurs, []);
  });
  await t.test('avant et après, côte à côte', async () => {
    const p = await ouvrir({ mode: 'trajet', soldats: '6', avant: '.' });
    assert.deepEqual(await p.$$eval('#versions button', (l) => l.map((b) => b.textContent)), ['Avant', 'Après']);
    await p.click('#versions button');
    assert.equal(await p.evaluate(() => CARTE.E.v), 0);
    assert.deepEqual(p.erreurs, []);
  });
  await t.test('le bilan, dans une fenêtre étroite', async () => {
    const p = await ouvrir({ mode: 'bilan', parties: '2', soldats: '30', duree: '2' }, '', [420, 800]);
    assert.equal(await p.$eval('#temps', (e) => e.hidden), true);
    assert.equal((await p.$$('#journal button')).length, 2);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rien ne dépasse');
    assert.deepEqual(p.erreurs, []);
  });
});
