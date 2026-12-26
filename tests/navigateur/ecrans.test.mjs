import test from 'node:test';
import assert from 'node:assert/strict';
import { arrive, attendre, ouvrir, ouvrirNavigateur, pause, zone } from './navigateur.mjs';

const ECRANS = ['accueil', 'commandes', 'reglages', 'preparation', 'fin'];

test('les menus en 3D', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n);
  await t.test('le mur est une vraie scène 3D, et la bataille derrière le trou est en cours', async () => {
    const r = await p.evaluate(() => {
      const m = APP.menu;
      return {
        tri: APP.moteur.rendu.info.render.triangles,
        tick: m.fenetre.monde.etat.tick,
        vivants: [...m.fenetre.monde.etat.visible].filter(Boolean).length,
        objets: [...m.mur.sections.get('accueil').objets.keys()],
        images: document.images.length,
      };
    });
    assert.ok(r.tri > 5e5);
    assert.equal(r.images, 0, 'aucune image posée dans la page');
    assert.ok(r.vivants > 100);
    assert.deepEqual(r.objets, ['pioche', 'pelle', 'cordon', 'sifflet', 'sacoche']);
    await attendre(p, (k) => APP.menu.fenetre.monde.etat.tick > k, r.tick);
  });
  for (const e of ECRANS.slice(1))
    await t.test(`${e} : la caméra s’y rend, chaque zone est dans la fenêtre et a un nom`, async () => {
      await p.evaluate((q) => APP.menu.aller(q), e);
      await arrive(p, e);
      await pause(80);
      const r = await p.$$eval('.zone', (l) =>
        l.map((z) => {
          const q = z.getBoundingClientRect();
          return [
            z.getAttribute('aria-label'),
            q.left >= -2 && q.top >= -2 && q.right <= innerWidth + 2 && q.bottom <= innerHeight + 2,
            q.width > 10 && q.height > 10,
          ];
        }),
      );
      assert.ok(r.length >= 2);
      for (const [nom, dedans, taille] of r) {
        assert.ok(nom);
        assert.ok(dedans, `${nom} sort de la fenêtre`);
        assert.ok(taille, nom);
      }
      assert.equal(await p.evaluate(() => location.hash), '#' + e);
    });
  await t.test('survoler un objet le décolle du mur et fait un bruit', async () => {
    await p.evaluate(() => {
      APP.menu.aller('accueil');
      APP.son.demarrer();
    });
    await arrive(p, 'accueil');
    for (const [id, objet, bruit] of [
      ['reglages', 'sacoche', 'cuir'],
      ['commandes', 'sifflet', 'laiton'],
      ['nouvelle', 'pelle', 'fer'],
    ]) {
      await p.mouse.move(...(await zone(p, id)), { steps: 3 });
      await attendre(
        p,
        (o) => {
          const q = APP.menu.mur.sections.get('accueil').objets.get(o);
          return q.a > 0.6 && q.g.position.z > q.base.z + 0.15;
        },
        objet,
      );
      assert.equal(await p.evaluate(() => APP.son.dernierSurvol), bruit);
    }
    await p.mouse.move(5, 5);
    await attendre(p, () => [...APP.menu.mur.sections.get('accueil').objets.values()].every((q) => q.a < 0.2));
  });
  await t.test('le survol entoure le choix à la craie', async () => {
    const lire = () =>
      p.evaluate(() => {
        const g = APP.menu.mur.sections.get('accueil').gravure,
          d = g.g.getImageData(596 * g.k, 634 * g.k, 170 * g.k, 60 * g.k).data;
        let s = 0;
        for (let i = 1; i < d.length; i += 4) s += d[i];
        return s;
      });
    await p.mouse.move(5, 5);
    await pause(150);
    const a = await lire();
    await p.mouse.move(...(await zone(p, 'reglages')));
    await pause(150);
    assert.ok((await lire()) > a * 1.5 + 1000);
  });
  await t.test('au clavier : chiffres, Tab, Entrée et Échap', async () => {
    await p.keyboard.press('Digit2');
    await arrive(p, 'commandes');
    await p.keyboard.press('Escape');
    await arrive(p, 'accueil');
    await p.focus('[data-zone=reglages]');
    await p.keyboard.press('Enter');
    await arrive(p, 'reglages');
  });
  await t.test('retour arrière du navigateur', async () => {
    await p.goBack();
    await arrive(p, 'accueil');
  });
  assert.deepEqual(p.erreurs, []);
});
