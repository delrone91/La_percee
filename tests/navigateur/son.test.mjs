import test from 'node:test';
import assert from 'node:assert/strict';
import { attendre, ouvrir, ouvrirBataille, ouvrirNavigateur, pause } from './navigateur.mjs';

test('les sons', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'graine=6&soldats=80&ia=agressive&vitesse=6', { bruits: 8, musique: 6 });
  await t.test('tous les enregistrements se décodent, sans silence ni saturation', async () => {
    await p.evaluate(() => JEU.son.demarrer());
    const r = await p.evaluate(() =>
      Object.entries(JEU.son.s).map(([k, b]) => {
        const d = b.getChannelData(0);
        let m = 0,
          z = 0;
        for (let i = 0; i < d.length; i += 3) {
          const v = Math.abs(d[i]);
          m = Math.max(m, v);
          if (v > 0.999) z++;
        }
        return [k, b.duration, m, z];
      }),
    );
    assert.equal(r.length, await p.evaluate(() => Object.keys(window.SONS).length));
    assert.ok(r.length >= 20);
    for (const [k, duree, max, sature] of r) {
      assert.ok(duree > 0.08, `${k} : ${duree} s`);
      assert.ok(max > 0.4 && max <= 1.15, `${k} : ${max}`);
      assert.ok(sature < 20, `${k} sature`);
    }
  });
  await t.test('un tir part à l’attaque du son, sans blanc au début', async () => {
    const l = await p.evaluate(() =>
      [1, 2, 3, 4, 5, 6].map((k) => {
        const b = JEU.son.s['tir' + k],
          d = b.getChannelData(0);
        let i = 0;
        while (i < d.length && Math.abs(d[i]) < 0.25) i++;
        return i / b.sampleRate;
      }),
    );
    for (const s of l) assert.ok(s < 0.06, `${l}`);
  });
  await t.test('en plein assaut on entend les tirs, l’acier et la clameur', async () => {
    await p.evaluate(() => {
      JEU.choisir(JEU.etat.amis());
      JEU.scene.camera.allerA(160, 100, 70);
      JEU.envoyer('attaquer', 160, 80);
      JEU.son.assaut(80);
    });
    await attendre(p, () => {
      const j = JEU.son.joues,
        a = (d) => Object.keys(j).filter((k) => k.startsWith(d)).length;
      return a('tir') >= 4 && a('acier') >= 1 && j.foule && j.marche === 1;
    });
  });
  await t.test('les curseurs de volume agissent tout de suite', async () => {
    const v = await p.evaluate(() => {
      const g = () => [JEU.son.bus.musique.gain.value, JEU.son.bus.bruits.gain.value],
        a = g();
      APP.regler('musique', 0);
      APP.regler('bruits', 10);
      return [a, g()];
    });
    assert.ok(v[0][0] > 0 && v[1][0] === 0);
    assert.ok(v[1][1] > v[0][1]);
  });
  assert.deepEqual(p.erreurs, []);
});

test('couper le son du menu ne coupe que le menu', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrir(n, '#accueil', { reglages: { bruits: 8 } }),
    general = () => p.evaluate(() => APP.son.general.gain.value),
    niveau = (v) => attendre(p, (q) => Math.abs(APP.son.general.gain.value - q) < 0.02, v),
    cliquer = async () => p.click('[data-zone="son-menu"]');
  await attendre(p, () => APP.menu.nom === 'accueil' && document.querySelector('[data-zone="son-menu"]'));
  await pause(300);
  await cliquer();
  await attendre(p, () => APP.son.pret);
  assert.equal(await p.evaluate(() => APP.menu.valeur('sonMenu')), 'Non');
  await niveau(0);
  assert.equal(await p.evaluate(() => APP.menu.nom), 'accueil', 'on reste sur l’accueil');
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage.getItem('la-percee-reglages')).sonMenu),
    'Non',
    'le choix est retenu',
  );
  await p.evaluate(() => APP.jouer({ soldats: 10, duree: 20, ia: 'prudente' }));
  await attendre(p, () => window.JEU && JEU.commence);
  await niveau(1);
  await p.evaluate(() => APP.revenir('accueil'));
  await attendre(p, () => APP.menu.actif && document.querySelector('[data-zone="son-menu"]'));
  await niveau(0);
  await attendre(p, () => !APP.retour);
  await pause(400);
  await cliquer();
  await niveau(1);
  assert.ok((await general()) > 0.9);
  assert.deepEqual(p.erreurs, []);
});
