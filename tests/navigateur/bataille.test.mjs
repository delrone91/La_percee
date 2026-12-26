import test from 'node:test';
import assert from 'node:assert/strict';
import { attendre, ouvrirBataille, ouvrirNavigateur, pause } from './navigateur.mjs';

const camera = (p, x, y, d, incl = 0.85, tour = 0) =>
  p.evaluate(
    (a) => {
      const c = JEU.scene.camera;
      Object.assign(c, a);
      Object.assign(c.v, a);
      c.avancer(0.001);
    },
    { x, y, d, incl, tour },
  );
const ecran = (p, x, y, z = 0) =>
  p.evaluate(
    (a, b, c) => {
      const q = JEU.scene.camera.versEcran(a, b, c);
      return [q.x, q.y];
    },
    x,
    y,
    z,
  );
const choisis = (p) => p.evaluate(() => [...JEU.choisis]);
const etiquettes = (p) =>
  p.$$eval('#etiquettes > *', (l) => l.filter((e) => e.style.display !== 'none').map((e) => e.textContent));

test('en bataille', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n),
    m = p.mouse;
  await camera(p, 158, 182, 70);
  await pause(150);
  await t.test('le jeu démarre, affiche ses soldats et le temps qui passe', async () => {
    assert.equal(await p.$eval('#chargement', (e) => e.hidden), true);
    assert.equal(await p.evaluate(() => JEU.etat.amis().length), 60);
    await attendre(p, () => /00:0[1-9]/.test(JEU.tableau.a.texte) && /"60"/.test(JEU.tableau.b.texte));
    assert.match(await p.$eval('#resume', (e) => e.textContent), /60 soldats debout/);
    assert.ok((await p.evaluate(() => APP.moteur.rendu.info.render.triangles)) > 1e5);
  });
  await t.test('l’image n’est ni vide ni unie', async () => {
    const c = await p.evaluate(() => {
      APP.moteur.debut();
      JEU.image(0.001);
      const k = document.createElement('canvas');
      k.width = 64;
      k.height = 36;
      const g = k.getContext('2d');
      g.drawImage(document.getElementById('terrain'), 0, 0, 64, 36);
      return new Set(Array.from(new Uint32Array(g.getImageData(0, 0, 64, 36).data.buffer))).size;
    });
    assert.ok(c > 200, `${c} couleurs`);
  });
  await t.test('clic : un soldat, avec son nom ; clic dans le vide : plus personne', async () => {
    const [x, y] = await p.evaluate(() => {
        const i = JEU.etat.amis().find((k) => Math.abs(JEU.etat.x[k] - 158) < 9 && JEU.etat.y[k] < 205);
        return [JEU.etat.x[i], JEU.etat.y[i]];
      }),
      s = await ecran(p, x, y, 1.1);
    await m.click(...s);
    assert.equal((await choisis(p)).length, 1);
    await pause(80);
    assert.ok((await etiquettes(p)).some((e) => /^[A-ZÉ].*, soldat$/.test(e)));
    await m.click(720, 260);
    assert.equal((await choisis(p)).length, 0);
  });
  await t.test('cadre à la souris, puis Maj + clic pour en retirer un', async () => {
    await m.move(150, 420);
    await m.down();
    await m.move(700, 600);
    await m.move(1300, 780);
    await m.up();
    const l = await choisis(p);
    assert.ok(l.length >= 5, `${l.length}`);
    await attendre(
      p,
      (n) => [...document.querySelectorAll('#etiquettes > *')].some((e) => e.textContent === `${n} soldats`),
      l.length,
    );
    const s = await p.evaluate((i) => {
      const q = JEU.scene.camera.versEcran(JEU.etat.x[i], JEU.etat.y[i], 1.1);
      return [q.x, q.y];
    }, l[2]);
    await p.keyboard.down('Shift');
    await m.click(...s);
    await p.keyboard.up('Shift');
    assert.equal((await choisis(p)).length, l.length - 1);
  });
  await t.test('Maj + chiffre enregistre un groupe, le chiffre le rappelle (clavier français compris)', async () => {
    const avant = await choisis(p);
    await p.keyboard.down('Shift');
    await p.keyboard.press('Digit2');
    await p.keyboard.up('Shift');
    assert.equal(await p.$eval('#groupes', (e) => e.textContent), '2');
    await p.keyboard.press('Escape');
    assert.equal((await choisis(p)).length, 0);
    await p.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2', key: 'é' })));
    assert.deepEqual((await choisis(p)).sort(), avant.sort());
    await p.keyboard.press('Escape');
    await p.click('#groupes button');
    assert.equal((await choisis(p)).length, avant.length);
  });
  await t.test('clic droit court : la troupe s’y rend et le tracé bleu s’affiche', async () => {
    const s = await ecran(p, 150, 172);
    await m.click(...s, { button: 'right' });
    await attendre(p, () => JEU.etat.missions.size === 1);
    assert.equal(await p.evaluate(() => [...JEU.etat.missions.values()][0].etapes[0].type), 'aller');
    await pause(60);
    assert.ok((await etiquettes(p)).includes('Aller'));
    assert.ok((await p.$$('#craie path')).length >= 4);
    await attendre(p, () => [...JEU.choisis].some((i) => JEU.etat.vitesse[i] > 1));
  });
  await t.test('Maj + clic droit ajoute une étape', async () => {
    await p.keyboard.down('Shift');
    await m.click(...(await ecran(p, 165, 176)), { button: 'right' });
    await p.keyboard.up('Shift');
    await attendre(p, () => [...JEU.etat.missions.values()].some((q) => q.etapes.length === 2));
  });
  await t.test('la roue s’ouvre autour de la souris, avec la cisaille près des barbelés seulement', async () => {
    const [x, y] = await p.evaluate(() => {
      const b = JEU.terrain.barbeles.find((q) => q.camp === 0 && q.x > 150 && !q.coupe);
      return [b.x, b.y];
    });
    for (const [a, b, oui] of [
      [x, y, true],
      [158, 192, false],
    ]) {
      await m.move(...(await ecran(p, a, b)));
      await m.down({ button: 'right' });
      await p.waitForSelector('.outil');
      assert.equal(await p.$$eval('.outil', (l) => l.some((q) => q.dataset.outil === 'Couper')), oui);
      await m.up({ button: 'right' });
      await p.keyboard.press('Escape');
    }
  });
  const texte = (id) => p.$eval(id, (e) => (e.offsetParent ? e.textContent : null)),
    trace = () => p.evaluate(() => JEU.trace && (JEU.trace.liste.at(-1)?.points || []).map((q) => [...q])),
    nombre = () => p.evaluate(() => JEU.trace.liste.length),
    tranchees = () => p.evaluate(() => JEU.terrain.tranchees.size),
    glisser = async (...l) => {
      await m.move(...(await ecran(p, ...l[0])));
      await m.down();
      for (const q of l.slice(1)) await m.move(...(await ecran(p, ...q)), { steps: 4 });
      await m.up();
    };
  await t.test('creuser : rien n’est proposé, on dessine soi-même, n’importe où', async () => {
    await camera(p, 158, 172, 60);
    await m.move(...(await ecran(p, 158, 172)));
    await p.keyboard.press('t');
    await pause(80);
    assert.deepEqual(await trace(), []);
    assert.match(await texte('#mesure'), /^Dessine une ou plusieurs tranchées/);
    assert.equal(await texte('#effacer-trace'), null);
    assert.equal(await texte('#oui-creuser'), null);
    assert.ok(await texte('#non-creuser'));
    await p.keyboard.press('Enter');
    assert.match(await p.$eval('#alerte', (e) => e.textContent), /Dessine d’abord/);
    await glisser([140, 172], [152, 170], [164, 173]);
    let q = await trace();
    assert.ok(
      Math.hypot(q[0][0] - 140, q[0][1] - 172) < 1.5 && Math.hypot(q.at(-1)[0] - 164, q.at(-1)[1] - 173) < 1.5,
      JSON.stringify(q),
    );
    await pause(60);
    assert.match(await texte('#mesure'), /^\d+ m, (\d+ min( \d\d)?|\d+ s)$/);
    await glisser([164, 173], [170, 166]);
    q = await trace();
    assert.ok(Math.abs(q[0][0] - 140) < 1.5 && Math.abs(q.at(-1)[0] - 170) < 1.5, 'reparti du bout, le trait continue');
    await glisser([146, 164], [158, 164]);
    q = await trace();
    assert.ok(Math.abs(q[0][0] - 146) < 1.5);
    assert.equal(await nombre(), 2, 'reparti d’ailleurs : une deuxième tranchée');
    await pause(60);
    assert.match(await texte('#mesure'), /^2 tranchées, \d+ m, /);
    await p.click('#effacer-trace');
    assert.equal(await nombre(), 1);
    assert.equal(await p.evaluate(() => !!JEU.trace), true);
  });
  await t.test('creuser point par point : chaque clic ajoute une ligne droite', async () => {
    await p.keyboard.press('Escape');
    await p.keyboard.press('t');
    for (const c of [
      [145, 168],
      [155, 168],
      [155, 160],
    ])
      await m.click(...(await ecran(p, ...c)));
    const q = await trace();
    assert.ok(Math.hypot(q[0][0] - 145, q[0][1] - 168) < 1 && Math.hypot(q.at(-1)[0] - 155, q.at(-1)[1] - 160) < 1);
    await p.keyboard.press('Escape');
    assert.equal(await trace(), null);
  });
  await t.test('points d’attache : le tracé part pile d’une tranchée existante', async () => {
    await camera(p, 158, 185, 50);
    await p.keyboard.press('t');
    await attendre(p, () => JEU.attaches.length > 8);
    assert.equal((await p.$$('#craie .attache')).length, 1);
    const a = await p.evaluate(
      () =>
        JEU.attaches
          .filter((q) => q.py > 250 && q.py < 620 && JEU.terrain.profondeur(q.x, q.y - 8) < 0.2)
          .sort((x, y) => Math.abs(x.px - 720) - Math.abs(y.px - 720))[0],
    );
    await m.move(a.px + 14, a.py + 9);
    await attendre(p, () => document.querySelectorAll('#craie .attache-vive').length === 1);
    await m.down();
    await m.move(...(await ecran(p, a.x + 1, a.y - 6)), { steps: 5 });
    await m.move(...(await ecran(p, a.x, a.y - 12)), { steps: 5 });
    await m.up();
    const q = await trace();
    assert.deepEqual(q[0], [a.x, a.y], 'accroché exactement au point');
    assert.ok(Math.hypot(q.at(-1)[0] - a.x, q.at(-1)[1] - a.y + 12) < 1.5);
    await p.click('#oui-creuser');
    assert.equal(await texte('#mesure'), null);
    await attendre(p, () => [...JEU.terrain.tranchees.values()].some((x) => x.id >= 100 && x.prevue));
    await attendre(p, () => [...JEU.choisis].some((i) => JEU.etat.pose[i] === 7));
    await pause(60);
    assert.equal((await p.$$('#craie .attache')).length, 0);
  });
  await t.test('cliquer sur une tranchée prévue permet de l’annuler', async () => {
    const t0 = await p.evaluate(() => {
        const q = [...JEU.terrain.tranchees.values()].find((x) => x.id >= 100 && x.prevue);
        return { id: q.id, bout: q.ech.at(-2) };
      }),
      sel = (await choisis(p)).length,
      s = await ecran(p, ...t0.bout);
    await m.move(...s);
    await attendre(p, () => document.getElementById('terrain').style.cursor === 'pointer');
    await m.click(...s);
    await attendre(p, () => !document.getElementById('chantier').hidden);
    assert.match(await texte('#avancement'), /^Tranchée de 1\d m, /);
    assert.equal(await texte('#rejoindre'), null, 'ils y sont déjà tous');
    assert.equal((await choisis(p)).length, sel, 'la sélection reste');
    await p.keyboard.press('Escape');
    await attendre(p, () => document.getElementById('chantier').hidden);
    assert.equal((await choisis(p)).length, sel);
    // Un clic sur un piocheur choisit le soldat et montre aussi sa tranchée.
    const avant = await choisis(p),
      d = await p.evaluate(() => {
        const i = [...JEU.choisis].find((k) => JEU.etat.pose[k] === 7 && JEU.etat.missionDe.get(k)),
          q = JEU.scene.camera.versEcran(JEU.etat.x[i], JEU.etat.y[i], 1.1);
        return [q.x, q.y];
      });
    await m.click(...d);
    await attendre(p, () => !document.getElementById('chantier').hidden);
    assert.equal((await choisis(p)).length, 1);
    await p.evaluate((l) => JEU.choisir(l), avant);
    await m.click(...s);
    await p.waitForSelector('#annuler-tranchee', { visible: true }); // Des renforts : le bouton les compte, et ils rejoignent le chantier.
    const autres = await p.evaluate(() => {
      const l = JEU.etat
        .amis()
        .filter((i) => !JEU.choisis.has(i))
        .slice(0, 5);
      JEU.choisir(l);
      return l;
    });
    await m.click(...s);
    await p.waitForSelector('#rejoindre', { visible: true });
    assert.equal(await texte('#rejoindre'), 'Envoyer 5 soldats');
    assert.match(await texte('#avancement'), /, \d+ soldats?$/);
    await p.click('#rejoindre');
    await attendre(
      p,
      (l, id) =>
        l.every((i) => {
          const q = JEU.etat.missionDe.get(i);
          return q && q.etapes[q.courant].tranchee === id;
        }),
      autres,
      t0.id,
    );
    await m.move(...s);
    await m.down({ button: 'right' });
    await p.waitForSelector('.outil');
    assert.ok(
      await p.$$eval(
        '.outil',
        (l) => l.some((q) => q.dataset.outil === 'Rejoindre') && !l.some((q) => q.dataset.outil === 'Creuser'),
      ),
    );
    await m.up({ button: 'right' });
    await p.keyboard.press('Escape');
    await p.evaluate((l) => JEU.choisir(l), avant);
    await m.click(...s);
    await p.waitForSelector('#annuler-tranchee', { visible: true });
    await p.click('#annuler-tranchee');
    await attendre(p, (id) => !JEU.terrain.tranchees.get(id).prevue, t0.id);
    await attendre(
      p,
      () => document.getElementById('chantier').hidden && [...JEU.choisis].every((i) => JEU.etat.pose[i] !== 7),
    );
  });
  await t.test('plusieurs tranchées d’un seul ordre, et on repart d’une tranchée pas encore creusée', async () => {
    await p.evaluate(() =>
      JEU.choisir(
        JEU.etat
          .amis()
          .sort(
            (a, b) =>
              Math.hypot(JEU.etat.x[a] - 150, JEU.etat.y[a] - 175) -
              Math.hypot(JEU.etat.x[b] - 150, JEU.etat.y[b] - 175),
          )
          .slice(0, 16),
      ),
    );
    await camera(p, 158, 166, 55);
    await p.keyboard.press('t');
    await pause(80);
    const libres = await p.evaluate(
      () => JEU.attaches.filter((q) => Math.abs(q.y - 170) < 1.5 && q.x > 140 && q.x < 176).length,
    );
    await glisser([142, 170], [156, 170], [172, 170]);
    await attendre(
      p,
      (n) => JEU.attaches.filter((q) => Math.abs(q.y - 170) < 1.5 && q.x > 140 && q.x < 176).length >= n + 5,
      libres,
    );
    // Un point du premier tracé, encore à la craie, sert de départ au deuxième.
    const a = await p.evaluate(
      () =>
        JEU.attaches
          .filter((q) => Math.abs(q.y - 170) < 1.5)
          .sort((x, y) => Math.abs(x.x - 156) - Math.abs(y.x - 156))[0],
    );
    await m.move(a.px + 5, a.py - 4);
    await m.down();
    await m.move(...(await ecran(p, a.x, a.y - 7)), { steps: 4 });
    await m.move(...(await ecran(p, a.x + 1, a.y - 13)), { steps: 4 });
    await m.up();
    assert.equal(await nombre(), 2);
    assert.deepEqual((await trace())[0], [a.x, a.y]);
    // Puis un troisième, point par point ; un clic sur son bout le termine, le clic suivant en commence un autre.
    for (const c of [
      [146, 158],
      [150, 158],
      [150, 154],
    ])
      await m.click(...(await ecran(p, ...c)));
    await m.click(...(await ecran(p, 150, 154)));
    assert.equal(await nombre(), 3);
    await m.click(...(await ecran(p, 168, 160)));
    assert.equal(await nombre(), 4);
    await p.keyboard.press('Backspace');
    assert.equal(await nombre(), 3);
    await pause(60);
    assert.match(await texte('#mesure'), /^3 tranchées, /);
    const avant = await p.evaluate(() => [...JEU.terrain.tranchees.keys()]);
    await p.click('#oui-creuser');
    await attendre(
      p,
      (l) =>
        [...JEU.terrain.tranchees.values()].filter((q) => !l.includes(q.id) && q.camp === 0 && q.prevue).length === 3,
      avant,
    );
    await attendre(p, () => [...JEU.choisis].filter((i) => JEU.etat.missionDe.get(i)).length >= 14);
    // Une fois l'ordre donné, les tranchées prévues gardent leurs points de départ.
    await p.keyboard.press('t');
    await attendre(
      p,
      (n) => JEU.attaches.filter((q) => Math.abs(q.y - 170) < 1.5 && q.x > 140 && q.x < 176).length >= n + 5,
      libres,
    );
    await p.keyboard.press('Escape');
    // Un seul ordre, un seul chantier : un clic sur n'importe laquelle les prend toutes les trois.
    const milieu = await p.evaluate((l) => {
      const t = [...JEU.terrain.tranchees.values()].filter((q) => !l.includes(q.id) && q.camp === 0).at(-1),
        q = JEU.scene.camera.versEcran(...t.ech[t.ech.length >> 1]);
      return [q.x, q.y];
    }, avant);
    const troupe = await choisis(p);
    await p.evaluate(() => JEU.choisir([]));
    await m.click(...milieu);
    await p.waitForSelector('#annuler-tranchee', { visible: true });
    assert.equal(await texte('#annuler-tranchee'), 'Annuler les 3 tranchées');
    assert.match(await texte('#avancement'), /^3 tranchées, \d+ m, .*, \d+ soldats$/);
    await p.evaluate((l) => JEU.choisir(l), troupe);
    await pause(80);
    assert.equal(
      await p.evaluate(
        () => [...document.querySelectorAll('#etiquettes > *')].filter((e) => e.textContent === 'Creuser').length,
      ),
      1,
      'une étiquette pour tout le chantier',
    );
    await m.click(...milieu);
    await p.waitForSelector('#annuler-tranchee', { visible: true });
    await p.click('#annuler-tranchee');
    await attendre(p, (l) => [...JEU.terrain.tranchees.values()].every((q) => l.includes(q.id) || !q.prevue), avant);
  });
  await t.test('autant de tranchées qu’on veut avec un seul ordre', async () => {
    await p.evaluate(() =>
      JEU.choisir(
        JEU.etat
          .amis()
          .sort(
            (a, b) =>
              Math.hypot(JEU.etat.x[a] - 150, JEU.etat.y[a] - 175) -
              Math.hypot(JEU.etat.x[b] - 150, JEU.etat.y[b] - 175),
          )
          .slice(0, 30),
      ),
    );
    await camera(p, 158, 166, 60);
    await p.keyboard.press('t');
    for (let k = 0; k < 12; k++) {
      const x = 141 + (k % 6) * 6,
        y = k < 6 ? 164 : 157;
      await glisser([x, y], [x + 3, y]);
    }
    assert.equal(await nombre(), 12);
    await pause(60);
    assert.match(await texte('#mesure'), /^12 tranchées, /);
    const avant = await p.evaluate(() => [...JEU.terrain.tranchees.keys()]);
    await p.keyboard.press('Enter');
    await attendre(
      p,
      (l) =>
        [...JEU.terrain.tranchees.values()].filter((q) => !l.includes(q.id) && q.camp === 0 && q.prevue).length === 12,
      avant,
    );
    await p.evaluate((l) => {
      const t = [...JEU.terrain.tranchees.values()].find((q) => !l.includes(q.id) && q.camp === 0);
      JEU.monde.envoyer({ type: 'annuler', tranchee: t.id });
    }, avant);
    await attendre(p, (l) => [...JEU.terrain.tranchees.values()].every((q) => l.includes(q.id) || !q.prevue), avant);
  });
  await t.test('changer la forme d’une troupe : par la barre, puis en tirant une poignée', async () => {
    const troupe = await p.evaluate(() => {
      const l = JEU.etat
        .amis()
        .sort((a, b) => Math.abs(JEU.etat.x[a] - 150) - Math.abs(JEU.etat.x[b] - 150))
        .slice(0, 24);
      JEU.choisir(l);
      return l;
    });
    assert.equal(await p.$eval('#formes', (e) => e.hidden), true, 'rien à ranger tant que personne ne marche');
    await camera(p, 150, 160, 80);
    const forme = () =>
      p.evaluate(() => {
        const d = JEU.forme.troupes()[0]?.disposition;
        return d && { ...d };
      });
    await m.click(...(await ecran(p, 150, 150)), { button: 'right' });
    await p.waitForSelector('#formes', { visible: true });
    assert.equal((await forme()).genre, 'rectangle');
    assert.equal(await p.$eval('[data-forme="rectangle"]', (e) => e.getAttribute('aria-pressed')), 'true');
    await p.click('[data-forme="ligne"]');
    await attendre(p, () => JEU.forme.troupes()[0]?.disposition.genre === 'ligne');
    const ligne = await forme();
    assert.ok(ligne.large > 40 && ligne.profond < 3, JSON.stringify(ligne));
    await pause(80);
    assert.equal(await p.$eval('[data-forme="ligne"]', (e) => e.classList.contains('principal')), true);
    // La poignée de droite, tirée vers le milieu et vers le bas : plus étroite, et tournée.
    const q = await p.evaluate(() => {
      const g = JEU.forme.poignees()[1],
        e = JEU.scene.camera.versEcran(g.x, g.y);
      return [e.x, e.y];
    });
    await m.move(...q);
    await pause(60);
    assert.equal(await p.$eval('#terrain', (e) => e.style.cursor), 'grab');
    const but = await ecran(p, ligne.x + 12, ligne.y + 12);
    await m.down();
    await m.move(...but, { steps: 6 });
    await pause(60);
    assert.equal(await p.evaluate(() => JEU.forme.apercu().length), troupe.length, 'l’aperçu montre chaque place');
    assert.equal(await p.evaluate(() => JEU.scene.reperes.net.count), troupe.length);
    await m.up();
    await attendre(p, () => JEU.forme.troupes()[0]?.disposition.genre === 'rectangle');
    const d = await forme();
    assert.ok(d.large < 34, `${d.large} m`);
    assert.ok(Math.abs(d.angle - ligne.angle) > 0.4, 'tournée');
    assert.deepEqual(await p.evaluate(() => [...JEU.choisis].length), troupe.length, 'la sélection est gardée');
    // La forme choisie sert aussi à l'ordre suivant.
    await p.click('[data-forme="colonne"]');
    await m.click(...(await ecran(p, 146, 158)), { button: 'right' });
    await attendre(p, () => {
      const v = JEU.forme.troupes()[0]?.disposition;
      return v && v.genre === 'colonne' && Math.abs(v.x - 146) < 2;
    });
    await p.click('[data-forme="rectangle"]');
  });
  await t.test('annuler un tracé ne creuse rien', async () => {
    const a = await tranchees();
    await p.keyboard.press('t');
    await glisser([150, 172], [160, 172]);
    await p.click('#non-creuser');
    assert.equal(await trace(), null);
    await p.keyboard.press('t');
    await p.keyboard.press('Escape');
    await pause(250);
    assert.equal(await tranchees(), a);
    assert.ok((await choisis(p)).length > 0);
  });
  await t.test('sans soldat choisi, un message l’explique', async () => {
    await p.keyboard.press('Escape');
    await p.keyboard.press('Escape');
    await m.click(700, 400, { button: 'right' });
    assert.match(await p.$eval('#alerte', (e) => (e.hidden ? '' : e.textContent)), /Choisis d’abord/);
  });
  await t.test('caméra : Z Q S D, molette et clic molette', async () => {
    const v = () =>
      p.evaluate(() => {
        const c = JEU.scene.camera;
        return { x: c.x, y: c.y, d: c.d, tour: c.tour, incl: c.incl };
      });
    await camera(p, 158, 160, 70);
    for (const [k, a, s] of [
      ['z', 'y', -1],
      ['s', 'y', 1],
      ['q', 'x', -1],
      ['d', 'x', 1],
    ]) {
      const o = await v();
      await p.keyboard.down(k);
      await pause(220);
      await p.keyboard.up(k);
      assert.ok((await v())[a] * s > o[a] * s + 1, k);
    }
    const o = await v();
    await m.move(720, 405);
    await m.wheel({ deltaY: -400 });
    await pause(60);
    assert.ok((await v()).d < o.d);
    await m.down({ button: 'middle' });
    await m.move(820, 465);
    await m.up({ button: 'middle' });
    const f = await v();
    assert.ok(f.tour !== o.tour && f.incl > o.incl);
    for (let k = 0; k < 40; k++) await m.wheel({ deltaY: -500 });
    assert.ok((await v()).d >= 13);
  });
  await t.test('Espace : la caméra va à la dernière alerte', async () => {
    await p.evaluate(() => {
      JEU.alerte = { x: 60, y: 60 };
    });
    await p.keyboard.press('Space');
    assert.deepEqual(await p.evaluate(() => [JEU.scene.camera.x, JEU.scene.camera.y]), [60, 60]);
  });
  await t.test('écran vers terrain et retour : on clique bien où on croit', async () => {
    for (const [x, y, d, i, a] of [
      [158, 160, 70, 0.85, 0],
      [70, 140, 40, 0.5, 1],
      [225, 140, 120, 1.2, -2],
    ]) {
      await camera(p, x, y, d, i, a);
      const e = await p.evaluate(() => {
        let pire = 0;
        for (const [a, b] of [
          [720, 405],
          [500, 500],
          [950, 520],
          [720, 640],
        ]) {
          const s = JEU.scene.camera.versSol(a, b);
          if (!s) continue;
          const q = JEU.scene.camera.versEcran(s.x, s.y);
          pire = Math.max(pire, Math.hypot(q.x - a, q.y - b));
        }
        return pire;
      });
      assert.ok(e < 6, `${e} px d’écart`);
    }
  });
  await t.test('le brouillard de guerre suit la vue', async () => {
    const r = await p.evaluate(() => {
      const g = JEU.scene.sol.vb.image.data;
      let v = 0;
      for (const o of g) if (o > 127) v++;
      return v / g.length;
    });
    assert.ok(r > 0.2 && r < 0.85, `${r}`);
  });
  assert.deepEqual(p.erreurs, []);
});

test('la bataille remplit la fenêtre, et l’interface suit', async (t) => {
  const n = await ouvrirNavigateur(t);
  if (!n) return;
  const p = await ouvrirBataille(n, 'graine=5&soldats=30');
  for (const [l, h] of [
    [1918, 914],
    [2560, 1080],
    [1024, 768],
    [620, 1000],
  ]) {
    await p.setViewport({ width: l, height: h });
    await attendre(p, (a) => APP.moteur.l === a, l);
    await pause(120);
    const r = await p.evaluate(() => {
      const c = document.getElementById('terrain').getBoundingClientRect(),
        q = document.getElementById('quitter').getBoundingClientRect(),
        T = JEU.tableau,
        k = innerWidth / JEU.scene.camera.l,
        d = 1.8 * T.b.g.scale.x;
      return {
        plein: c.width === innerWidth && c.height === innerHeight,
        coin: innerWidth - q.right < 40 && innerHeight - q.bottom < 40,
        plaques: T.a.g.position.x + d <= T.b.g.position.x - d + 1,
        droite: Math.abs((T.b.g.position.x + d) * k - innerWidth) < 40,
        taille: parseFloat(getComputedStyle(document.getElementById('quitter')).fontSize) * k,
      };
    });
    assert.deepEqual([r.plein, r.coin, r.plaques, r.droite], [true, true, true, true], `${l} x ${h}`);
    assert.ok(r.taille >= 13, `texte trop petit : ${r.taille}`);
  }
  assert.deepEqual(p.erreurs, []);
});
