import test from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirBataille, ouvrirNavigateur } from './navigateur.mjs';

/** Ce qui, dans le décor, n'a plus rien sous lui ou barre une tranchée. */
const fautes = (p) =>
  p.evaluate(() => {
    const T = JEU.terrain,
      r = [];
    for (const q of JEU.scene.decor.pieces) {
      if (q.retire) continue;
      const P = (a, b) =>
        T.profondeur(q.x + (q.u ? q.u[0] * a + q.n[0] * b : a), q.y + (q.u ? q.u[1] * a + q.n[1] * b : b));
      if (/^parapet/.test(q.nom) && [-0.8, 0, 0.8].some((a) => P(a, 0) > 0.4)) r.push(q.nom + ' en l’air');
      if (/^coffrage/.test(q.nom) && [-0.7, 0, 0.7].some((a) => P(a, 0.95) > 0.65)) r.push(q.nom + ' en travers');
      if (/^(arbre|rocher|caisse|sac|roue|douilles)/.test(q.nom) && P(0, 0) > 0.3) r.push(q.nom + ' en l’air');
    }
    return r;
  });

test('les tranchées creusées pendant la partie', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'graine=5&soldats=60&vitesse=20');
  await t.test('au départ, rien ne flotte et rien ne barre le passage', async () => {
    assert.deepEqual(await fautes(p), []);
    const r = await p.evaluate(() => {
      const D = JEU.scene.decor.pieces.filter((q) => !q.retire);
      return ['parapet', 'coffrage', 'caillebotis', 'echelle'].map((k) => D.filter((q) => q.nom.startsWith(k)).length);
    });
    assert.ok(r[0] > 250 && r[1] > 400 && r[2] > 400 && r[3] > 10, `il reste de quoi habiller les tranchées : ${r}`);
  });
  await t.test('une perpendiculaire : sacs, planches, barbelés et flaque s’écartent', async () => {
    const pres = () =>
      p.evaluate(
        () =>
          JEU.scene.decor.pieces.filter(
            (q) =>
              !q.retire && /^(parapet|coffrage)/.test(q.nom) && Math.abs(q.x - 150) < 1.2 && Math.abs(q.y - 190) < 6,
          ).length,
      );
    assert.ok((await pres()) > 0, 'il y avait bien quelque chose à écarter');
    await p.evaluate(() => {
      JEU.choisir(JEU.etat.amis());
      JEU.envoyer('creuser', 150, 165, {
        trace: [
          [150, 194],
          [150, 165],
        ],
      });
    });
    await p.waitForFunction(
      () => [...JEU.terrain.tranchees.values()].some((q) => !q.depart && q.camp === 0 && q.prof.every((v) => v > 250)),
      { timeout: 15000 },
    );
    assert.deepEqual(await fautes(p), []);
    const r = await p.evaluate(() => {
      const T = JEU.terrain,
        f = T.barbeles.filter((b) => Math.abs(b.x - 150) < 1.8 && b.camp === 0);
      return {
        fils: f.length > 0 && f.every((b) => b.coupe),
        eau: JEU.scene.sol.flaques.filter(
          ([m, a]) => a.visible && Math.abs(m.x - 150) < m.r * 0.8 && m.y > 166 && m.y < 192,
        ).length,
        neufs: JEU.scene.decor.nv.caillebotis.n,
      };
    });
    assert.equal(r.fils, true);
    assert.equal(r.eau, 0);
    assert.ok(r.neufs > 5);
  });
  await t.test('une deuxième tranchée qui coupe la première', async () => {
    await p.evaluate(() => {
      JEU.choisir(JEU.etat.amis());
      JEU.envoyer('creuser', 162, 180, {
        trace: [
          [138, 180],
          [162, 180],
        ],
      });
    });
    await p.waitForFunction(
      () =>
        [...JEU.terrain.tranchees.values()].filter((q) => !q.depart && q.camp === 0 && q.prof.every((v) => v > 250))
          .length === 2,
      { timeout: 15000 },
    );
    assert.deepEqual(await fautes(p), []);
  });
  assert.deepEqual(p.erreurs, []);
});
