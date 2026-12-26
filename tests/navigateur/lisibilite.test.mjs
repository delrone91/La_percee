import test from 'node:test';
import assert from 'node:assert/strict';
import { attendre, ouvrirBataille, ouvrirNavigateur, pause } from './navigateur.mjs';

const cadrer = (p, x, y, d, incl = 0.85) =>
  p.evaluate(
    (a) => {
      const c = JEU.scene.camera;
      Object.assign(c, a);
      Object.assign(c.v, a);
      c.avancer(0.001);
    },
    { x, y, d, incl, tour: 0 },
  );
/** Lumière moyenne (0 à 255) d'un carré de l'écran, sans l'interface. */
const lumiere = (p, x, y, r = 40) =>
  p.evaluate(
    (a, b, c) => {
      APP.moteur.debut();
      JEU.scene.dessiner();
      const k = document.createElement('canvas'),
        n = 24;
      k.width = k.height = n;
      const g = k.getContext('2d', { willReadFrequently: true }),
        t = document.getElementById('terrain'),
        e = t.width / innerWidth;
      g.drawImage(t, (a - c) * e, (b - c) * e, 2 * c * e, 2 * c * e, 0, 0, n, n);
      const d = g.getImageData(0, 0, n, n).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
      return s / (n * n);
    },
    x,
    y,
    r,
  );

test('ce qu’on voit, ce qu’on ne voit pas', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'graine=5&soldats=60');
  await pause(1300);
  /** Couleur moyenne d'un carré de l'écran : rouge, vert, bleu. */
  const couleur = (x, y, r) =>
    p.evaluate(
      (a, b, c) => {
        APP.moteur.debut();
        JEU.scene.dessiner();
        const k = document.createElement('canvas'),
          n = 24;
        k.width = k.height = n;
        const g = k.getContext('2d', { willReadFrequently: true }),
          t = document.getElementById('terrain'),
          e = t.width / innerWidth;
        g.drawImage(t, (a - c) * e, (b - c) * e, 2 * c * e, 2 * c * e, 0, 0, n, n);
        const d = g.getImageData(0, 0, n, n).data,
          s = [0, 0, 0];
        for (let i = 0; i < d.length; i++) if (i % 4 < 3) s[i % 4] += d[i] / (n * n);
        return s;
      },
      x,
      y,
      r,
    );
  await t.test('la zone inconnue est sous une fumée grise, ni noire ni transparente', async () => {
    await cadrer(p, 160, 70, 60, 1.2);
    const f = await couleur(720, 420, 220);
    await cadrer(p, 160, 190, 60, 1.2);
    const s = await couleur(720, 420, 220),
      clair = (c) => (c[0] + c[1] + c[2]) / 3;
    assert.ok(clair(f) > 45 && clair(f) < 140, `fumée ${f}`);
    assert.ok(f[0] - f[2] < 14, `grise, pas couleur de terre : ${f}`);
    assert.ok(clair(s) > 60 && s[0] - s[2] > 18, `terre bien visible : ${s}`);
  });
  await t.test('la fumée est un volume qui dérive', async () => {
    const lire = async () => {
      const l = [];
      for (const x of [400, 600, 800, 1000]) for (const y of [300, 450, 600]) l.push(await lumiere(p, x, y, 30));
      return l;
    };
    for (const [nom, incl] of [
      ['d’en haut', 1.2],
      ['en vue rasante', 0.4],
    ]) {
      await cadrer(p, 160, 70, 60, incl);
      const a = await lire();
      assert.ok(Math.max(...a) - Math.min(...a) > 4, `${nom}, trop unie : ${a.map((v) => v.toFixed(0))}`);
      await p.evaluate(() => JEU.scene.sol.fumee.avancer(12));
      const b = await lire();
      assert.ok(
        a.some((v, i) => Math.abs(v - b[i]) > 2),
        `${nom}, elle ne bouge pas`,
      );
    }
    assert.equal(
      await p.evaluate(() => {
        const u = JEU.scene.sol.fumee.mesh.material.uniforms.uVolutes.value;
        return u.isData3DTexture;
      }),
      true,
    );
  });
  await t.test('un petit creux isolé reste dans la pénombre, sans fumée', async () => {
    const r = await p.evaluate(() => {
      const S = JEU.scene.sol,
        l = 159,
        h = 137,
        g = new Uint8Array(l * h).fill(1);
      for (const k of [50 * l + 50, 50 * l + 51, 51 * l + 50]) g[k] = 0;
      for (let j = 0; j < 40; j++) for (let i = 0; i < l; i++) g[j * l + i] = 0;
      S.vue({ l, h, grille: g });
      const d = S.vb.image.data;
      return [d[50 * l + 50], d[10 * l + 80], d[90 * l + 80]];
    });
    assert.ok(r[0] > 120 && r[0] < 255);
    assert.equal(r[1], 0);
    assert.equal(r[2], 255);
  });
  await t.test('le corps des soldats choisis s’éclaire, et seulement le leur', async () => {
    const lire = () =>
      p.evaluate(() =>
        JEU.scene.soldats.lods.map((l) =>
          l.reduce((s, m) => {
            const a = m.geometry.attributes.aAnim.array;
            for (let k = 0; k < m.count; k++) s.push(a[k * 4 + 3]);
            return s;
          }, []),
        ),
      );
    assert.ok((await lire()).flat().every((v) => v === 0));
    await p.evaluate(() => JEU.choisir(JEU.etat.amis().slice(0, 16)));
    await pause(80);
    let [bleus, rouges] = await lire();
    assert.equal(bleus.filter((v) => v === 1).length, 16);
    assert.ok(rouges.every((v) => v === 0));
    await p.keyboard.press('Escape');
    await pause(80);
    [bleus] = await lire();
    assert.ok(bleus.every((v) => v === 0));
    // Pendant qu'on trace le cadre, ceux qui sont dedans s'éclairent déjà un peu.
    await cadrer(p, 158, 182, 70);
    await pause(60);
    await p.mouse.move(150, 420);
    await p.mouse.down();
    await p.mouse.move(1300, 780, { steps: 3 });
    await pause(80);
    [bleus] = await lire();
    assert.ok(bleus.filter((v) => v === 0.5).length >= 5);
    await p.mouse.up();
  });
  await t.test('Maj accélère la caméra, puis elle reprend sa vitesse', async () => {
    const trajet = async (maj) => {
      await cadrer(p, 158, 200, 60);
      await p.evaluate(() => {
        JEU.boost = 1;
      });
      if (maj) await p.keyboard.down('Shift');
      await p.keyboard.down('z');
      await pause(90);
      const [y0, t0] = await p.evaluate(() => [JEU.scene.camera.y, performance.now()]);
      await pause(350);
      const [y1, t1] = await p.evaluate(() => [JEU.scene.camera.y, performance.now()]);
      await p.keyboard.up('z');
      if (maj) await p.keyboard.up('Shift');
      return (y0 - y1) / (t1 - t0);
    };
    const lent = await trajet(false),
      vite = await trajet(true),
      apres = await trajet(false);
    assert.ok(vite > lent * 1.9, `${vite} contre ${lent}`);
    assert.ok(apres < lent * 1.3);
    assert.equal(await p.evaluate(() => JEU.touches.size), 0);
    await attendre(p, () => JEU.boost < 1.05);
  });
  await t.test('un point au sol montre où chaque soldat va se poster', async () => {
    await cadrer(p, 158, 185, 60);
    await p.evaluate(() => {
      JEU.choisir(
        JEU.etat
          .amis()
          .sort((x, y) => Math.abs(JEU.etat.x[x] - 158) - Math.abs(JEU.etat.x[y] - 158))
          .slice(0, 10),
      );
    });
    const nb = () => p.evaluate(() => JEU.scene.reperes.net.count);
    assert.equal(await nb(), 0);
    const [x, y] = await p.evaluate(() => {
      const q = JEU.scene.camera.versEcran(158, 178);
      return [q.x, q.y];
    });
    await p.mouse.click(x, y, { button: 'right' });
    await attendre(p, () => JEU.scene.reperes.net.count === 10);
    const d = await p.evaluate(() => {
      const l = [],
        m = JEU.scene.reperes.net.instanceMatrix.array;
      for (let k = 0; k < 10; k++) l.push([m[k * 16 + 12], m[k * 16 + 14]]);
      return l;
    });
    assert.ok(
      d.every(([a, b]) => Math.hypot(a - 158, b - 178) < 13),
      `trop loin (rangs + 4 m d’abri) : ${JSON.stringify(d)}`,
    );
    assert.equal(new Set(d.map(String)).size, 10);
    await p.keyboard.press('Escape');
    await attendre(p, () => JEU.scene.reperes.net.count === 0);
  });
  assert.deepEqual(p.erreurs, []);
});

test('le bord de la carte : ni fossé, ni marche', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'graine=5&soldats=20');
  const r = await p.evaluate(() => {
    const S = JEU.scene.sol,
      g = S.autour.geometry,
      q = g.attributes.position,
      T = JEU.terrain,
      L = 316.8,
      H = 273.6;
    let ecart = 0,
      bord = 0,
      bas = 9,
      trous = 0;
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i),
        y = q.getZ(i),
        dedans = x > 0.01 && y > 0.01 && x < L - 0.01 && y < H - 0.01;
      if (dedans) trous++;
      if (Math.max(-x, x - L, -y, y - H) < 1e-3) {
        bord++;
        ecart = Math.max(ecart, Math.abs(q.getY(i) - T.sol(Math.min(L, Math.max(0, x)), Math.min(H, Math.max(0, y)))));
      }
      bas = Math.min(bas, q.getY(i));
    }
    return { ecart, bord, bas, trous };
  });
  assert.ok(r.bord > 2000, `${r.bord} points au bord`);
  assert.ok(r.ecart < 0.01, `${r.ecart} m`);
  assert.equal(r.trous, 0, 'rien sous la carte');
  assert.ok(r.bas > -12);
  assert.deepEqual(p.erreurs, []);
});
