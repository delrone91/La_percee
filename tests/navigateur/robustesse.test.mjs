import test from 'node:test';
import assert from 'node:assert/strict';
import { attendre, ouvrir, ouvrirBataille, ouvrirNavigateur, pause } from './navigateur.mjs';

test('paramètres farfelus dans l’adresse : le jeu démarre quand même', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'soldats=-4&duree=abc&ia=<script>&graine=x&vitesse=1e9');
  assert.deepEqual(await p.evaluate(() => [JEU.partie.soldats, JEU.partie.duree, JEU.partie.ia, JEU.partie.vitesse]), [
    100,
    0,
    'equilibree',
    20,
  ]);
  assert.deepEqual(p.erreurs, []);
});

for (const camp of [500, 1000])
  test(`${camp} soldats par camp : l’affichage reste fluide`, async (t) => {
    const n = await ouvrirNavigateur(t);
    if (!n) return;
    const p = await ouvrirBataille(n, `graine=5&soldats=${camp}`);
    await p.evaluate(() => {
      JEU.choisir(JEU.etat.amis());
      JEU.envoyer('attaquer', 160, 80);
      JEU.scene.camera.allerA(160, 170, 110);
    });
    await attendre(p, () => JEU.etat.temps > 6);
    // On mesure le travail de la page par image : ça ne dépend pas de ce que fait le reste de la machine.
    const c = await p.evaluate(
      () =>
        new Promise((ok) => {
          const l = [];
          const f = () => {
            l.push(APP.cout);
            l.length < 60 ? requestAnimationFrame(f) : ok(l.sort((a, b) => a - b)[30]);
          };
          requestAnimationFrame(f);
        }),
    );
    assert.ok(c < 16, `${c.toFixed(1)} ms par image`);
    assert.equal(await p.evaluate(() => JEU.etat.debout), camp);
    assert.deepEqual(p.erreurs, []);
  });

test('quitter une bataille ramène au mur', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n, '?bataille&soldats=20');
  await p.click('#quitter');
  await attendre(p, () => APP.menu && APP.menu.actif && !APP.jeu && !APP.retour);
  assert.equal(await p.evaluate(() => APP.menu.nom), 'accueil');
  assert.deepEqual(p.erreurs, []);
});

test('le grand secteur : la carte change avec le nombre de soldats, puis on revient au petit sans rien casser', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n, '#preparation');
  await attendre(p, () => document.querySelector('[data-zone="soldats:1000"]'));
  // La gravure de la carte, en petit : elle doit changer quand on choisit 1000.
  const gravure = () =>
      p.evaluate(() => {
        const c = APP.menu.mur.sections.get('preparation').gravure.c,
          k = document.createElement('canvas');
        k.width = 48;
        k.height = 48;
        const g = k.getContext('2d');
        g.drawImage(c, 0, 0, c.width * 0.6, c.height, 0, 0, 48, 48);
        return [...g.getImageData(0, 0, 48, 48).data];
      }),
    ecart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
  const petit = await gravure();
  await p.click('[data-zone="soldats:1000"]');
  const grand = await gravure();
  assert.ok(ecart(petit, grand) > 1, `${ecart(petit, grand)}`);
  await p.click('[data-zone="soldats:100"]');
  assert.ok(ecart(petit, await gravure()) < 0.3);
  const lire = () =>
    p.evaluate(() => {
      const T = JEU.terrain,
        S = JEU.scene;
      return {
        nx: T.nx,
        lignes: [...T.tranchees.values()].filter((q) => q.camp === 0).length,
        drapeaux: S.decor.drapeaux.length,
        fermes: S.decor.pieces.filter((q) => q.nom === 'ferme').length,
        positions: JEU.etat.positions.length,
      };
    });
  await p.evaluate(() => APP.jouer({ soldats: 1000, ia: 'equilibree', graine: 5 }));
  await attendre(p, () => window.JEU && JEU.commence && JEU.etat.temps > 1);
  assert.deepEqual(await lire(), { nx: 635, lignes: 14, drapeaux: 8, fermes: 2, positions: 6 });
  assert.equal(await p.evaluate(() => JEU.etat.amis().length), 1000);
  const s = await p.evaluate(() => {
    const c = JEU.scene.camera;
    c.allerA(620, 370);
    Object.assign(c.v, { x: c.x, y: c.y });
    c.avancer(0.01);
    const q = c.versSol(720, 405);
    return [c.x, q && q.x];
  });
  assert.ok(s[0] > 600 && s[1] > 560, `la caméra va jusqu’au bout du grand secteur : ${s}`);
  await p.evaluate(() => APP.revenir('accueil'));
  await attendre(p, () => APP.menu.actif && !APP.jeu && !APP.retour);
  await pause(400);
  assert.equal(await p.evaluate(() => APP.menu.fenetre.monde.terrain.nx), 318, 'le menu retrouve son petit secteur');
  await p.evaluate(() => APP.jouer({ soldats: 50, ia: 'equilibree', graine: 5 }));
  await attendre(p, () => window.JEU && JEU.commence && JEU.etat.temps > 1);
  assert.deepEqual(await lire(), { nx: 318, lignes: 5, drapeaux: 5, fermes: 1, positions: 3 });
  assert.deepEqual(p.erreurs, []);
});
