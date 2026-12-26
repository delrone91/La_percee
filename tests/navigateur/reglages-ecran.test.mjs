import test from 'node:test';
import assert from 'node:assert/strict';
import { arrive, attendre, ouvrir, ouvrirNavigateur, pause, zone } from './navigateur.mjs';

test('réglages et préparation', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n, '#reglages');
  await t.test('on arrive directement sur l’écran demandé par l’adresse', async () => {
    await arrive(p, 'reglages');
  });
  await t.test('un curseur déplace sa bille de laiton et garde sa valeur', async () => {
    const x = () => p.evaluate(() => APP.menu.mur.sections.get('reglages').objets.get('bille-musique').base.x),
      a = await x();
    await p.$eval('[data-zone=musique]', (e) => {
      e.value = 9;
      e.dispatchEvent(new Event('input'));
    });
    assert.ok((await x()) > a + 2);
    const [cx, cy] = await zone(p, 'bruits');
    await p.mouse.click(cx, cy);
    assert.ok(Math.abs(Number(await p.$eval('[data-zone=bruits]', (e) => e.value)) - 5) <= 1);
  });
  await t.test('les choix s’appliquent et survivent au rechargement', async () => {
    for (const z of ['taille:Grande', 'camps:Bleu et jaune']) {
      await p.mouse.click(...(await zone(p, z)));
      assert.equal(await p.$eval(`[data-zone="${z}"]`, (e) => e.getAttribute('aria-pressed')), 'true');
    }
    assert.deepEqual(
      await p.evaluate(() => [document.documentElement.dataset.texte, document.documentElement.dataset.camps]),
      ['grand', 'jaune'],
    );
    await p.reload();
    await attendre(p, () => window.APP && APP.pret);
    assert.equal(await p.$eval('[data-zone=musique]', (e) => e.value), '9');
    assert.equal(await p.$eval('[data-zone="taille:Grande"]', (e) => e.getAttribute('aria-pressed')), 'true');
  });
  await t.test('la préparation passe ses choix à la bataille', async () => {
    await p.evaluate(() => APP.menu.aller('preparation'));
    await arrive(p, 'preparation');
    for (const z of ['soldats:50', 'ia:Agressive']) await p.mouse.click(...(await zone(p, z)));
    await p.mouse.click(...(await zone(p, 'lancer')));
    await attendre(p, () => window.JEU && JEU.commence);
    assert.deepEqual(await p.evaluate(() => [JEU.partie.soldats, JEU.partie.ia, JEU.partie.duree || 0]), [
      50,
      'agressive',
      0,
    ]);
  });
  assert.deepEqual(p.erreurs, []);
});

test('le plein écran ne se déclenche jamais tout seul', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const plein = (q) => q.evaluate(() => !!document.fullscreenElement),
    choisi = (q) => q.$eval('[data-zone^="plein:"][aria-pressed=true]', (e) => e.dataset.zone);
  // Même avec un ancien « Oui » enregistré par une version précédente du jeu.
  const p = await ouvrir(n, '', { intro: true, reglages: { plein: 'Oui' } });
  await t.test('ni au premier clic, ni au clavier', async () => {
    await p.mouse.click(900, 500);
    await attendre(p, () => !APP.menu.intro);
    await p.keyboard.press('Digit3');
    await arrive(p, 'reglages');
    await pause(300);
    assert.equal(await plein(p), false);
    assert.equal(await choisi(p), 'plein:Non');
  });
  await t.test('seulement en choisissant « Oui », et « Non » en sort', async () => {
    await p.mouse.click(...(await zone(p, 'plein:Oui')));
    await attendre(p, () => !!document.fullscreenElement);
    await pause(300);
    assert.equal(await choisi(p), 'plein:Oui');
    await p.evaluate(() => document.exitFullscreen());
    await attendre(p, () => document.querySelector('[data-zone="plein:Non"]').getAttribute('aria-pressed') === 'true');
    await pause(300);
    await p.mouse.click(...(await zone(p, 'plein:Oui')));
    await attendre(p, () => !!document.fullscreenElement);
    await pause(300);
    await p.mouse.click(...(await zone(p, 'plein:Non')));
    await attendre(p, () => !document.fullscreenElement);
  });
  await t.test('il n’est pas retenu à la prochaine ouverture', async () => {
    await p.mouse.click(...(await zone(p, 'plein:Oui')));
    await attendre(p, () => !!document.fullscreenElement);
    await p.reload();
    await attendre(p, () => window.APP && APP.pret);
    await p.mouse.click(5, 5);
    await pause(300);
    assert.equal(await plein(p), false);
    assert.equal(await choisi(p), 'plein:Non');
  });
  assert.deepEqual(p.erreurs, []);
});

test('un texte gravé est muet au survol et ne fait du bruit qu’au clic', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n, '#preparation', { reglages: { bruits: 8 } }),
    bruits = () =>
      p.evaluate(() =>
        Object.entries(APP.son.joues)
          .filter(([k]) => !/^(tir|acier|explosion|souffle|lointain|pelle)/.test(k))
          .reduce((s, [, v]) => s + v, 0),
      );
  await p.evaluate(() => APP.son.demarrer());
  await attendre(p, () => APP.son.pret);
  for (const [ecran, zones, clics] of [
    ['preparation', ['soldats:50', 'soldats:500', 'ia:Prudente', 'lancer', 'retour'], ['soldats:200', 'ia:Agressive']],
    [
      'reglages',
      ['musique', 'bruits', 'qualite:Belle', 'plein:Oui', 'camps:Bleu et jaune', 'retour'],
      ['bords:Oui', 'clicEnnemi:Attaquer'],
    ],
  ])
    await t.test(ecran, async () => {
      await p.evaluate((e) => APP.menu.aller(e), ecran);
      await arrive(p, ecran);
      await p.mouse.move(3, 3);
      const a = await bruits();
      for (const z of zones) {
        await p.mouse.move(...(await zone(p, z)), { steps: 2 });
        await attendre(p, (q) => APP.menu.survol === q, z);
        await pause(60);
      }
      assert.equal(await bruits(), a, 'aucun bruit au survol');
      let k = a;
      for (const z of clics) {
        await p.mouse.click(...(await zone(p, z)));
        await pause(60);
        assert.equal(await bruits(), ++k, `un seul bruit au clic sur ${z}`);
      }
    });
  await t.test('la bille d’un curseur tinte quand on la touche, pas sa barre', async () => {
    await p.evaluate(() => APP.menu.aller('reglages'));
    await arrive(p, 'reglages');
    await pause(200);
    const lire = () => p.evaluate(() => APP.son.joues.laiton1 || 0),
      place = (id, v) =>
        p.$eval(
          `[data-zone="${id}"]`,
          (e, q) => {
            const r = e.getBoundingClientRect();
            return [r.x + (r.width * (15 + (300 * (q ?? Number(e.value))) / 10)) / 330, r.y + r.height / 2];
          },
          v,
        );
    await p.mouse.move(3, 3);
    let n0 = await lire();
    for (const id of ['musique', 'bruits', 'voix', 'camera']) {
      const [x, y] = await place(id),
        v = await p.$eval(`[data-zone="${id}"]`, (e) => Number(e.value)),
        loin = await place(id, v > 5 ? 1 : 9);
      await p.mouse.move(...loin, { steps: 2 });
      await pause(80);
      assert.equal(await lire(), n0, `${id} : la barre est muette`);
      await p.mouse.move(x, y, { steps: 6 });
      await pause(80);
      assert.equal(await lire(), ++n0, `${id} : la bille tinte une fois`);
      await p.mouse.move(x + 3, y + 2, { steps: 3 });
      await pause(80);
      assert.equal(await lire(), n0, `${id} : pas en boucle`);
      await p.mouse.move(...loin, { steps: 4 });
      await p.mouse.move(x, y, { steps: 4 });
      await pause(80);
      assert.equal(await lire(), ++n0, `${id} : elle tinte à nouveau au retour`);
    }
    assert.equal(await p.evaluate(() => APP.son.dernierSurvol), 'laiton');
    const [x, y] = await place('camera'),
      [x2] = await place('camera', 9);
    await p.mouse.move(x, y);
    await pause(80);
    n0 = await lire();
    await p.mouse.down();
    await p.mouse.move(x2, y, { steps: 8 });
    await p.mouse.up();
    await p.mouse.move(x2 + 2, y);
    await pause(80);
    assert.equal(await lire(), n0, 'en la faisant glisser, seuls les crans s’entendent');
    await p.$eval('[data-zone=camera]', (e) => {
      e.value = 5;
      e.dispatchEvent(new Event('input'));
    });
  });
  await t.test('en bataille, les boutons aussi', async () => {
    await p.evaluate(() => APP.jouer({ soldats: 10, duree: 20, ia: 'prudente' }));
    await attendre(p, () => window.JEU && JEU.commence);
    await pause(300);
    await p.mouse.move(700, 300);
    const lire = () => p.evaluate(() => (APP.son.joues.pierre1 || 0) + (APP.son.joues.pierre2 || 0)),
      d = await p.evaluate(() => APP.son.dernierSurvol),
      a = await lire();
    await p.hover('#quitter');
    await pause(120);
    assert.equal(await lire(), a);
    assert.equal(await p.evaluate(() => APP.son.dernierSurvol), d);
    await p.click('#quitter');
    await pause(60);
    assert.equal(await lire(), a + 1);
  });
  assert.deepEqual(p.erreurs, []);
});

test('« Clic droit sur un ennemi » : aller par défaut, même avec un ancien réglage, et le choix est retenu', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n, '#reglages', { reglages: { droit: 'Attaquer' } }),
    lire = () =>
      p.evaluate(() => [
        APP.menu.valeur('clicEnnemi'),
        JSON.parse(localStorage.getItem('la-percee-reglages') || '{}').clicEnnemi,
      ]);
  await arrive(p, 'reglages');
  assert.equal((await lire())[0], 'Aller');
  for (const v of ['Attaquer', 'Aller']) {
    await p.mouse.click(...(await zone(p, 'clicEnnemi:' + v)));
    await attendre(p, (q) => APP.menu.valeur('clicEnnemi') === q, v);
    assert.deepEqual(await lire(), [v, v]);
  }
  assert.deepEqual(p.erreurs, []);
});
