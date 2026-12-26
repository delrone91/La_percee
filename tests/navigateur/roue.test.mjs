import test from 'node:test';
import assert from 'node:assert/strict';
import { attendre, ouvrirBataille, ouvrirNavigateur, pause } from './navigateur.mjs';

test('la roue des outils', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'graine=5&soldats=30'),
    m = p.mouse;
  await p.evaluate(() => {
    window.recu = [];
    document.addEventListener('ordre', (e) => window.recu.push(e.detail));
    JEU.choisir(JEU.etat.amis().slice(0, 5));
    APP.son.demarrer();
  });
  const recu = () => p.evaluate(() => window.recu.splice(0)),
    boutons = () => p.$$eval('.outil', (l) => l.map((b) => b.dataset.outil)),
    tenir = async (x, y) => {
      await m.move(x, y);
      await m.down({ button: 'right' });
      await p.waitForSelector('.outil');
    };
  await t.test('clic droit court : aller', async () => {
    await m.click(600, 500, { button: 'right' });
    assert.deepEqual(await recu(), [{ outil: 'Aller', x: 600, y: 500, maj: false }]);
  });
  await t.test('maintenu : cinq outils en 3D, qui grossissent et tintent au survol', async () => {
    await tenir(700, 450);
    assert.deepEqual((await boutons()).slice(0, 5), ['Aller', 'Attaquer', 'Se cacher', 'Creuser', 'Piéger']);
    await attendre(p, () => JEU.tableau.outils.size >= 5);
    for (const [dx, dy, nom, bruit] of [
      [90, -30, 'Attaquer', 'lame'],
      [60, 80, 'Se cacher', 'tole'],
      [-60, 80, 'Creuser', 'fer'],
    ]) {
      await m.move(700 + dx, 450 + dy);
      await attendre(p, (o) => JEU.tableau.outils.get(o)?.a > 0.6, nom);
      assert.equal(await p.evaluate(() => APP.son.dernierSurvol), bruit);
    }
    await m.up({ button: 'right' });
    assert.equal((await recu())[0].outil, 'Creuser');
    await attendre(p, () => JEU.tableau.outils.size === 0);
    await p.keyboard.press('Escape');
  });
  await t.test('glisser vers chaque outil', async () => {
    for (const [dx, dy, nom] of [
      [0, -90, 'Aller'],
      [90, -30, 'Attaquer'],
      [60, 80, 'Se cacher'],
      [-90, -30, 'Piéger'],
    ]) {
      await tenir(700, 450);
      if ((await boutons()).length !== 5) {
        await m.up({ button: 'right' });
        await p.keyboard.press('Escape');
        continue;
      }
      await m.move(700 + dx, 450 + dy);
      await m.up({ button: 'right' });
      assert.equal((await recu())[0].outil, nom);
    }
  });
  await t.test('relâché au centre, elle reste ouverte ; Échap ou un clic à côté la ferme', async () => {
    for (const fermer of [() => p.keyboard.press('Escape'), () => m.click(200, 700)]) {
      await tenir(700, 450);
      await m.up({ button: 'right' });
      assert.ok((await boutons()).length >= 5);
      await fermer();
      assert.equal((await boutons()).length, 0);
      assert.deepEqual(await recu(), []);
      assert.equal(await p.evaluate(() => JEU.choisis.size), 5, 'la sélection ne change pas');
    }
  });
  await t.test('près des bords, tous les outils restent visibles et la cible ne bouge pas', async () => {
    for (const [x, y] of [
      [20, 400],
      [1430, 400],
      [700, 790],
      [15, 795],
    ]) {
      await tenir(x, y);
      await m.up({ button: 'right' });
      const d = await p.$$eval(
        '.outil',
        (l) =>
          l
            .map((b) => b.getBoundingClientRect())
            .filter((q) => q.left < 0 || q.top < 0 || q.right > innerWidth || q.bottom > innerHeight + 4).length,
      );
      assert.equal(d, 0, `${x},${y}`);
      await p.click('.outil[data-outil="Aller"]');
      const o = (await recu())[0];
      assert.deepEqual([o.x, o.y], [x, y]);
    }
  });
  await t.test('les touches donnent l’ordre là où est la souris, Maj ajoute une étape', async () => {
    await m.move(400, 600);
    for (const [k, nom] of [
      ['a', 'Attaquer'],
      ['c', 'Se cacher'],
      ['p', 'Piéger'],
      ['f', 'Couper'],
    ]) {
      await p.keyboard.press(k);
      assert.deepEqual(await recu(), [{ outil: nom, x: 400, y: 600, maj: false }]);
    }
    await p.keyboard.down('Shift');
    await m.click(410, 610, { button: 'right' });
    await p.keyboard.up('Shift');
    assert.equal((await recu())[0].maj, true);
  });
  await t.test('dans une fenêtre plus petite, on vise toujours juste', async () => {
    await p.setViewport({ width: 1080, height: 608 });
    await attendre(p, () => /scale\(0\.75/.test(document.getElementById('cadre').style.transform));
    const e = await p.evaluate(() => {
      const c = JEU.scene.camera,
        s = c.versSol(700, 400),
        q = c.versEcran(s.x, s.y);
      return Math.hypot(q.x - 700, q.y - 400);
    });
    assert.ok(e < 6);
    await m.click(525, 375, { button: 'right' });
    const o = (await recu())[0];
    assert.ok(Math.abs(o.x - 700) < 2 && Math.abs(o.y - 500) < 2, JSON.stringify(o));
  });
  await t.test('clic droit sur un ennemi visible : aller, ou attaquer si on l’a réglé ainsi', async () => {
    await p.setViewport({ width: 1440, height: 810 });
    await attendre(
      p,
      () =>
        /scale\(1[,)]/.test(document.getElementById('cadre').style.transform) ||
        document.getElementById('cadre').style.transform === '',
    );
    await pause(150);
    // Un ennemi posé là, sous nos yeux ; on note l'ordre qui part vraiment.
    const [x, y] = await p.evaluate(() => {
      const J = JEU,
        E = J.etat,
        s = J.scene.camera.versSol(760, 430);
      E.ennemis = () => [31];
      E.x[31] = s.x;
      E.y[31] = s.y;
      window.partis = [];
      const f = J.envoyer.bind(J);
      J.envoyer = (o, a, b, q) => {
        window.partis.push([o, Math.hypot(a - s.x, b - s.y)]);
        return f(o, a, b, q);
      };
      const q = J.scene.camera.versEcran(s.x, s.y, 1.1);
      return [q.x, q.y];
    });
    await m.move(x, y);
    await pause(80);
    assert.equal(await p.evaluate(() => document.getElementById('terrain').style.cursor), '');
    await recu();
    await m.click(x, y, { button: 'right' });
    assert.equal((await recu())[0].outil, 'Aller', 'par défaut : aller');
    await p.evaluate(() => {
      window.partis.length = 0;
      APP.regler('clicEnnemi', 'Attaquer');
    });
    const curseur = () => p.evaluate(() => document.getElementById('terrain').style.cursor),
      partis = () => p.evaluate(() => window.partis.splice(0));
    await recu();
    await m.move(x, y);
    await attendre(p, () => document.getElementById('terrain').style.cursor === 'crosshair');
    await m.click(x, y, { button: 'right' });
    assert.equal((await recu())[0].outil, 'Attaquer');
    const [[o, e]] = await partis();
    assert.equal(o, 'attaquer');
    assert.ok(e < 0.01, `vise l’homme lui-même : ${e} m`);
    await m.move(x + 160, y + 40);
    await attendre(p, () => document.getElementById('terrain').style.cursor === '');
    await m.click(x + 160, y + 40, { button: 'right' });
    assert.equal((await recu())[0].outil, 'Aller', 'à côté : aller');
    await m.move(x, y);
    await m.down({ button: 'right' });
    await p.waitForSelector('.outil');
    await m.move(x, y - 90);
    await m.up({ button: 'right' });
    assert.equal((await recu())[0].outil, 'Aller', '« Aller » choisi dans la roue reste « aller »');
    await p.evaluate(() => APP.regler('clicEnnemi', 'Aller'));
    await m.move(x, y);
    await pause(80);
    assert.equal(await curseur(), '');
    await m.click(x, y, { button: 'right' });
    assert.equal((await recu())[0].outil, 'Aller');
    await p.evaluate(() => APP.regler('clicEnnemi', 'Attaquer'));
    await p.evaluate(() => JEU.choisir([]));
    await pause(80);
    assert.equal(await curseur(), '', 'sans soldat choisi, pas de viseur');
  });
  assert.deepEqual(p.erreurs, []);
});

test('la montre en 3D : un tour de cadran vaut 20 minutes', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'graine=5&soldats=10'),
    a = (m) =>
      p.evaluate((q) => {
        const T = JEU.tableau;
        T.afficher({ temps: q * 60, duree: 30, debout: 10, reperes: 1, ennemi: '#600', etroit: false });
        return [-T.aiguille.rotation.z / Math.PI / 2, T.plein.visible, T.a.texte];
      }, m);
  assert.deepEqual((await a(0)).slice(0, 2).map(Number), [0, 0]);
  assert.ok(Math.abs((await a(5))[0] - 0.25) < 1e-6);
  assert.ok(Math.abs((await a(10))[0] - 0.5) < 1e-6);
  const v = await a(25);
  assert.ok(Math.abs(v[0] - 0.25) < 1e-6 && v[1]);
  assert.match(v[2], /25:00/);
});
