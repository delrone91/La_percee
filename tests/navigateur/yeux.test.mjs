// La vue par les yeux d'un soldat. La capture de la souris est simulée : voir FAUSSE_CAPTURE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attendre, ouvrirBataille, ouvrirNavigateur, pause } from './navigateur.mjs';

const vue = (p) =>
  p.evaluate(() => {
    const { scene, etat, yeux, choisis } = JEU,
      { regard: R, camera: C, soldats: S } = scene,
      i = R.i;
    return {
      i,
      actif: yeux.actif,
      prise: document.pointerLockElement?.id ?? null,
      choisis: [...choisis],
      cote: R.cote,
      haut: R.haut,
      hauteur: C.c.position.y - scene.terrain.sol(C.c.position.x, C.c.position.z),
      ecart: i < 0 ? null : Math.hypot(C.c.position.x - etat.x[i], C.c.position.z - etat.y[i]),
      pres: C.c.near,
      champ: C.c.fov - C.fov,
      sansTete: S.sansTete,
      sansReperes: S.sansReperes,
      ciel: [C.x, C.y],
    };
  });
const arrive = (p) => attendre(p, () => JEU.yeux.actif && JEU.scene.regard.passage === 1);
const revenu = (p) => attendre(p, () => !JEU.yeux.actif && JEU.scene.regard.passage === 1);
const choisir = (p, l) => p.evaluate((a) => JEU.choisir(a), l);
const alerte = (p) => p.$eval('#alerte', (e) => (e.hidden ? '' : e.textContent));
const cache = (p, s) => p.$eval(s, (e) => getComputedStyle(e).display === 'none');
/** Tourne la tête vers le sol, à quelques mètres devant. */
const regarderLeSol = (p) => p.evaluate(() => Object.assign(JEU.scene.regard, { cote: Math.PI / 2, haut: -0.5 }));

test('dans les yeux d’un soldat', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n),
    m = p.mouse,
    centre = [720, 405];
  await m.move(...centre);

  await t.test('sans soldat choisi : pas de bouton, et V l’explique', async () => {
    await m.move(720, 60);
    assert.equal(await cache(p, '#regarder'), true);
    await p.keyboard.press('v');
    assert.match(await alerte(p), /Choisis d’abord un soldat/);
    assert.equal((await vue(p)).actif, false);
    await m.move(...centre);
  });

  await t.test('V : la caméra est dans sa tête, qui disparaît, et la souris est prise', async () => {
    await choisir(p, [20]);
    await attendre(p, () => !document.getElementById('regarder').hidden);
    await p.keyboard.press('v');
    await arrive(p);
    await attendre(p, () => JEU.scene.soldats.sansTete === 20);
    const v = await vue(p);
    assert.equal(v.i, 20);
    assert.equal(v.prise, 'terrain');
    assert.ok(v.ecart < 0.7, `${v.ecart} m du soldat`);
    assert.ok(v.hauteur > 0.8 && v.hauteur < 2.6, `${v.hauteur} m du sol`);
    assert.ok(v.pres < 0.1 && v.sansReperes);
    assert.equal(await cache(p, '#etiquettes'), true);
    assert.equal(await cache(p, '#yeux'), false);
    assert.equal(await cache(p, '#regarder'), true);
  });

  await t.test('la souris tourne la tête, sans jamais la retourner', async () => {
    const a = await vue(p);
    await m.move(900, 405, { steps: 4 });
    const b = await vue(p);
    assert.ok(b.cote < a.cote - 0.2, `${a.cote} puis ${b.cote}`);
    for (let k = 0; k < 6; k++) {
      await m.move(900, 790, { steps: 3 });
      await p.evaluate(() => JEU.yeux.bouger({ movementX: 0, movementY: 200 }));
    }
    const c = await vue(p);
    assert.ok(c.haut < -1 && c.haut > -1.5, String(c.haut));
    assert.deepEqual(c.ciel, a.ciel);
  });

  await t.test('la molette rapproche, puis redonne la vue normale', async () => {
    const champ = () => p.evaluate(() => JEU.scene.camera.c.fov),
      a = await champ();
    await m.wheel({ deltaY: -400 });
    await pause(120);
    assert.ok((await champ()) < a * 0.8);
    for (let k = 0; k < 4; k++) await m.wheel({ deltaY: 400 });
    await pause(120);
    assert.ok(Math.abs((await champ()) - a) < 0.5);
  });

  await t.test('clic droit : il va là où l’on regarde ; vers le ciel, le jeu le dit', async () => {
    await p.evaluate(() => Object.assign(JEU.scene.regard, { cote: 0, haut: 1.2 }));
    await pause(120);
    await m.click(...centre, { button: 'right' });
    assert.match(await alerte(p), /Vise le sol/);
    await regarderLeSol(p);
    await pause(120);
    const but = await p.evaluate(() => JEU.scene.camera.versSol(720, 405));
    await m.click(300, 200, { button: 'right' }); // la vraie place de la souris ne compte pas
    await attendre(p, () => JEU.etat.missionDe.get(20));
    const e = await p.evaluate(() => JEU.etat.missionDe.get(20).etapes[0]);
    assert.equal(e.type, 'aller');
    assert.ok(Math.hypot(e.x - but.x, e.y - but.y) < 2.5, JSON.stringify([e, but]));
  });

  await t.test('clic droit maintenu : la roue s’ouvre au centre et un geste choisit l’outil', async () => {
    await regarderLeSol(p);
    await pause(150);
    await m.move(...centre);
    await m.down({ button: 'right' });
    await attendre(p, () => JEU.roue.ouverte);
    const cote = (await vue(p)).cote;
    await m.move(820, 375, { steps: 4 });
    assert.equal(await p.evaluate(() => JEU.roue.choix), 'Attaquer');
    assert.equal((await vue(p)).cote, cote, 'la tête ne tourne pas pendant le choix');
    await m.up({ button: 'right' });
    await attendre(p, () => JEU.etat.missionDe.get(20)?.etapes[0].type === 'attaquer');
    // Relâcher sans choisir referme la roue : souris prise, on ne pourrait plus cliquer dessus.
    await pause(60);
    await regarderLeSol(p);
    await pause(100);
    await m.down({ button: 'right' });
    await attendre(p, () => JEU.roue.ouverte);
    await m.up({ button: 'right' });
    assert.equal(await p.evaluate(() => JEU.roue.ouverte), false);
  });

  await t.test('Q et D : le voisin de gauche, le voisin de droite', async () => {
    const x = (i) => p.evaluate((k) => JEU.etat.x[k], i),
      a = await vue(p);
    await p.keyboard.press('d');
    const b = await vue(p);
    assert.notEqual(b.i, a.i);
    assert.deepEqual(b.choisis, [b.i]);
    assert.ok((await x(b.i)) >= (await x(a.i)) - 0.5);
    await arrive(p);
    await p.keyboard.press('q');
    await arrive(p);
    assert.ok((await x((await vue(p)).i)) <= (await x(b.i)) + 0.5);
  });

  await t.test('Échap : retour au-dessus du soldat, tout redevient comme avant', async () => {
    const { i } = await vue(p);
    await p.keyboard.press('Escape');
    await revenu(p);
    const v = await vue(p),
      [x, y] = await p.evaluate((k) => [JEU.etat.x[k], JEU.etat.y[k]], i);
    assert.equal(v.prise, null);
    assert.ok(Math.hypot(v.ciel[0] - x, v.ciel[1] - y) < 6);
    assert.deepEqual([v.pres, v.champ, v.sansTete, v.sansReperes], [0.5, 0, -1, false]);
    assert.equal(await cache(p, '#yeux'), true);
    assert.equal(await cache(p, '#etiquettes'), false);
  });

  await t.test('un groupe : on garde ses ordres, et D reste dans le groupe', async () => {
    const l = await p.evaluate(() => JEU.etat.amis().slice(4, 9));
    await choisir(p, l);
    assert.match(await p.$eval('#regarder', (e) => e.textContent), /yeux/);
    await pause(60);
    await p.click('#regarder');
    await arrive(p);
    const vus = new Set();
    for (let k = 0; k < l.length; k++) {
      vus.add((await vue(p)).i);
      await p.keyboard.press('d');
    }
    assert.deepEqual(
      [...vus].sort((a, b) => a - b),
      l,
    );
    assert.equal((await vue(p)).choisis.length, l.length);
  });

  await t.test('le navigateur reprend la souris : on sort', async () => {
    await arrive(p);
    await p.evaluate(() => document.exitPointerLock());
    await revenu(p);
  });

  await t.test('T : une tranchée se dessine vue d’en haut', async () => {
    await p.keyboard.press('v');
    await arrive(p);
    await regarderLeSol(p);
    await pause(120);
    await p.keyboard.press('t');
    await revenu(p);
    assert.equal(await p.evaluate(() => !!JEU.trace), true);
    await p.keyboard.press('v'); // un dessin commencé ne se perd pas
    assert.match(await alerte(p), /Termine d’abord/);
    assert.equal(await p.evaluate(() => !!JEU.trace && !JEU.yeux.actif), true);
    await p.keyboard.press('Escape');
  });

  await t.test('souris refusée : on reste, et on tourne la tête en tenant le clic gauche', async () => {
    await p.evaluate(() => (window.CAPTURE_REFUSEE = true));
    await p.keyboard.press('v');
    await arrive(p);
    await m.move(600, 300);
    const a = await vue(p);
    assert.equal(a.prise, null);
    await m.move(700, 300, { steps: 3 });
    assert.equal((await vue(p)).cote, a.cote);
    await m.down();
    await m.move(800, 300, { steps: 3 });
    await m.up();
    assert.ok((await vue(p)).cote < a.cote - 0.1);
    await p.click('#yeux-sortir');
    await revenu(p);
    await p.evaluate(() => (window.CAPTURE_REFUSEE = false));
  });

  await t.test('il meurt : on tombe avec lui, puis on remonte', async () => {
    const i = (await p.evaluate(() => JEU.etat.amis()))[0];
    await choisir(p, [i]);
    await p.keyboard.press('v');
    await arrive(p);
    const debout = (await vue(p)).hauteur;
    // On glisse sa mort dans le prochain message du serveur.
    await p.evaluate((k) => {
      const w = JEU.monde.serveur,
        suite = w.onmessage;
      w.onmessage = (e) => {
        if (e.data.type === 'etat') {
          w.onmessage = suite;
          e.data.evenements.push({ e: 'mort', i: k, x: JEU.etat.x[k], y: JEU.etat.y[k] });
        }
        suite.call(w, e);
      };
    }, i);
    await attendre(p, (h) => JEU.yeux.mort > 1.2 && JEU.scene.camera.c.position.y < h, 1e9);
    const v = await vue(p);
    assert.ok(v.hauteur < debout * 0.65, `${debout} puis ${v.hauteur} m`);
    assert.ok(Number(await p.$eval('#paupieres', (e) => e.style.opacity)) > 0.1);
    await revenu(p);
    assert.match(await alerte(p), /est tombé/);
    assert.equal(await p.$eval('#paupieres', (e) => e.style.opacity), '0');
  });

  await t.test('quitter la bataille depuis ses yeux rend la souris', async () => {
    await choisir(p, [(await p.evaluate(() => JEU.etat.amis()))[3]]);
    await p.keyboard.press('v');
    await arrive(p);
    await p.evaluate(() => document.getElementById('quitter').click());
    await attendre(p, () => !window.APP.jeu && window.APP.menu?.actif);
    assert.equal(await p.evaluate(() => document.pointerLockElement), null);
  });

  await t.test('aucune erreur', () => assert.deepEqual(p.erreurs, []));
});
