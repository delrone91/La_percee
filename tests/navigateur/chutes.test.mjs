import test from 'node:test';
import assert from 'node:assert/strict';
import { attendre, ouvrirBataille, ouvrirNavigateur, pause } from './navigateur.mjs';

test('les morts tombent comme des pantins', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'graine=5&soldats=60');
  await pause(500);
  // On rejoue un message du serveur, avec ses événements ; même instant, pour que chacun reste visible.
  const tuer = (l, plus = []) =>
    p.evaluate(
      (ids, ev) => {
        const E = JEU.etat,
          M = JEU.monde,
          m = {
            type: 'etat',
            tick: E.tick,
            temps: E.temps,
            soldats: new ArrayBuffer(0),
            debout: E.debout,
            reperes: E.reperes,
            positions: E.positions,
            prise: E.prise,
            evenements: [
              ...ev.map((e) => (e.sur === undefined ? e : { ...e, x: E.x[e.sur] - 1, y: E.y[e.sur] })),
              ...ids.map((i) => ({ e: 'mort', i, x: E.x[i], y: E.y[i] })),
            ],
          };
        M.serveur.onmessage({ data: m });
        return JEU.scene.soldats.pantins.size;
      },
      l,
      plus,
    );
  const vus = await p.evaluate(() => JEU.etat.amis());
  assert.ok(vus.length > 20);
  await t.test('un tué devient un pantin, puis se fige et reste là', async () => {
    assert.equal(await tuer([vus[0], vus[1]]), 2);
    const lire = () =>
        p.evaluate((i) => {
          const S = JEU.scene.soldats,
            T = S.anim.texture.image,
            o = (S.anim.libre + i) * T.width * 4;
          return [...T.data.slice(o, o + T.width * 4)];
        }, vus[0]),
      a = await lire();
    assert.ok(a.some((v) => v !== 0));
    await pause(400);
    assert.notDeepEqual(await lire(), a, 'il bouge');
    await attendre(p, () => JEU.scene.soldats.pantins.size === 0);
    const b = await lire();
    await pause(200);
    assert.deepEqual(await lire(), b);
    assert.ok(await p.evaluate((i) => JEU.etat.mort[i] && !!JEU.scene.soldats.tombes[i], vus[0]));
  });
  await t.test('le corps dessiné utilise sa propre pose', async () => {
    const r = await p.evaluate((i) => {
      const S = JEU.scene.soldats,
        l = S.anim.libre + i;
      return S.lods[0].some((m) => {
        const a = m.geometry.attributes.aAnim.array;
        for (let k = 0; k < m.count; k++) if (a[k * 4] === l) return true;
        return false;
      });
    }, vus[0]);
    assert.equal(r, true);
  });
  await t.test('une explosion projette, une balle pousse', async () => {
    const forces = () =>
      p.evaluate((i) => {
        const q = JEU.scene.soldats.pantins.get(i);
        return [Math.max(...q.p.map((v, k) => (v - q.o[k]) * 60)), q.age];
      }, vus[2]);
    await tuer([vus[2]], [{ e: 'mine', x: 0, y: 0, sur: vus[2] }]);
    const [f] = await forces();
    assert.ok(f > 2.5, `${f} m/s`);
    await tuer([vus[3]], [{ e: 'tir', i: 70, k: vus[3], x0: 100, y0: 50, x1: 100, y1: 90, touche: true }]);
    assert.ok(await p.evaluate((i) => JEU.scene.soldats.pantins.has(i), vus[3]));
  });
  await t.test('trop de morts d’un coup : le surplus prend la chute toute faite, sans erreur', async () => {
    const k = await tuer(vus.slice(4, 50)),
      max = await p.evaluate(() => JEU.scene.soldats.maxPantins);
    assert.ok(k <= max && k >= Math.min(20, max), `${k} pour ${max}`);
    await pause(500);
  });
  assert.deepEqual(p.erreurs, []);
});
