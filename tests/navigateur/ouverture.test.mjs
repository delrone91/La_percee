import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { attendre, JEU, ouvrir, ouvrirNavigateur, zone } from './navigateur.mjs';

test('l’ouverture : un coup de pioche perce le mur', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n, '', { intro: true });
  const e = () =>
    p.evaluate(() => {
      const s = APP.menu.mur.sections.get('accueil');
      return [!!s.bouchon, s.objets.get('pioche').g.visible, APP.menu.intro];
    });
  assert.deepEqual(await e(), [true, false, true]);
  assert.match(await p.$eval('#invite', (x) => x.textContent), /percer/);
  await p.mouse.click(900, 500);
  await attendre(p, () => !APP.menu.intro);
  await attendre(p, () => !APP.menu.mur.sections.get('accueil').bouchon);
  assert.deepEqual(await e(), [false, true, false]);
  assert.equal(await p.$eval('#invite', (x) => x.hidden), true);
  assert.ok(await zone(p, 'nouvelle'));
  assert.deepEqual(p.erreurs, []);
});

test('la page de lancement ouvre le jeu', () => {
  const h = fs.readFileSync(path.join(JEU, '../index.html'), 'utf8'),
    l = /url=([^"]+)"/.exec(h)[1];
  assert.ok(fs.existsSync(path.join(JEU, '..', l)));
});
