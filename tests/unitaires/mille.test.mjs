import test from 'node:test';
import assert from 'node:assert/strict';
import { ordre, partie, suite } from '../aide.mjs';
import { Bataille } from '../../src/bataille/bataille.js';
import { SOLDATS_MAX } from '../../src/commun/regles.js';
import { HAUTEUR, LARGEUR, POSTES, procheSurLigne, trancheesDeDepart } from '../../src/commun/terrain.js';
import { SECTEURS } from '../../src/commun/secteurs.js';
import { readFileSync } from 'node:fs';

test('de 5 à 1000 soldats par camp : chacun a sa place au départ, dans son camp', () => {
  assert.equal(SOLDATS_MAX, 1000);
  for (const soldats of [5, 100, 500, 1000]) {
    const b = new Bataille({ soldats, graine: 2 }),
      cases = new Map();
    for (let i = 0; i < b.n; i++) {
      const x = b.x[i],
        y = b.y[i];
      assert.ok(x > 2 && y > 2 && x < LARGEUR - 2 && y < HAUTEUR - 2, `${soldats} : ${i} hors du secteur`);
      assert.ok(b.camp(i) ? y < HAUTEUR * 0.4 : y > HAUTEUR * 0.6, `${soldats} : ${i} chez l’ennemi`);
      assert.equal(b.terrain.mur[b.terrain.case(x, y)], 0);
      const k = `${Math.round(x * 2)},${Math.round(y * 2)}`;
      cases.set(k, (cases.get(k) || 0) + 1);
    }
    const doubles = [...cases.values()].filter((v) => v > 1).length;
    assert.ok(doubles <= soldats * 0.01, `${soldats} : ${doubles} hommes l’un sur l’autre`);
  }
});
test('1000 contre 1000 : la bataille se calcule largement à temps', () => {
  const { s, b, recus } = partie({ soldats: 1000, duree: 0, graine: 5, ia: 'agressive' }),
    t = [];
  ordre(b, 0, 'aller', suite(1000), 300, 255);
  for (let k = 0; k < 1300; k++) {
    if (k === 300) ordre(b, 0, 'attaquer', suite(1000), 317, 125);
    const a = performance.now();
    s.avancer();
    t.push(performance.now() - a);
    recus[0].length = 0;
  }
  t.sort((x, y) => x - y);
  const moyen = t.reduce((x, y) => x + y, 0) / t.length,
    haut = t[Math.floor(t.length * 0.99)];
  assert.ok(moyen < 35, `${moyen.toFixed(1)} ms en moyenne`);
  assert.ok(haut < 95, `${haut.toFixed(0)} ms dans les pires moments, pour 100 ms disponibles`);
  assert.ok(b.pertes[0] + b.pertes[1] > 50, 'on se bat');
});
test('à 1000, l’IA garde ses réserves derrière au lieu de les entasser devant une ligne pleine', () => {
  const { s, b } = partie({ soldats: 1000, duree: 0, graine: 5, ia: 'equilibree' }, [true, false]);
  for (let k = 0; k < 250; k++) s.avancer();
  let dehors = 0;
  for (let i = 1000; i < 2000; i++)
    if (b.vivant(i) && b.terrain.profondeur(b.x[i], b.y[i]) < 0.5 && b.y[i] > 100) dehors++;
  assert.ok(dehors < 330, `${dehors} hommes à découvert devant la seconde ligne`);
});
test('le secteur grandit avec les troupes : plus de terrain, de tranchées, de barbelés et de positions', () => {
  const lire = (soldats) => {
    const b = new Bataille({ soldats, graine: 1 }),
      l = [...b.terrain.tranchees.values()];
    return {
      l: LARGEUR,
      h: HAUTEUR,
      metres: l.filter((t) => t.camp === 0).reduce((s, t) => s + t.ech.length, 0),
      fils: b.terrain.barbeles.length,
      positions: b.positions.length,
      murs: b.terrain.murs.length,
      dedans: [...Array(b.n).keys()].filter((i) => b.terrain.profondeur(b.x[i], b.y[i]) > 1).length / b.n,
    };
  };
  const petit = lire(500),
    grand = lire(1000),
    encore = lire(100);
  assert.ok(grand.l > petit.l * 1.9 && grand.h > petit.h * 1.3);
  assert.ok(grand.metres > petit.metres * 2.3, `${grand.metres} m contre ${petit.metres}`);
  assert.ok(grand.fils > petit.fils * 2.2);
  assert.equal(grand.positions, 6);
  assert.equal(grand.murs, 14);
  assert.ok(grand.dedans > 0.98, `${(grand.dedans * 100).toFixed(0)} % des hommes en tranchée au départ`);
  assert.deepEqual(
    [encore.l, encore.h, encore.metres, encore.positions],
    [petit.l, petit.h, petit.metres, 3],
    'on revient au secteur de la ferme',
  );
});
test('grand secteur : chaque poste est joignable depuis chaque ligne, et les boyaux touchent leurs lignes', () => {
  const b = new Bataille({ soldats: 1000, graine: 1 }),
    T = trancheesDeDepart();
  for (const c of [0, 1]) {
    const L = T.filter((t) => t.camp === c),
      lignes = L.filter((t) => t.nom.endsWith('ligne'));
    assert.equal(lignes.length, 3);
    assert.equal(L.filter((t) => t.nom === 'boyau').length, 10);
    for (const t of L.filter((q) => q.nom === 'boyau'))
      for (const [x, y] of [t.points[0], t.points.at(-1)])
        assert.ok(
          Math.min(...lignes.map((q) => procheSurLigne(q.points, x, y).d)) < 0.2,
          `boyau en l’air en ${x}, ${y}`,
        );
    for (const t of lignes)
      for (const q of [t.points[0], t.points.at(-1)])
        assert.ok(
          b.chemins.chercher(...q, POSTES[1 - c].x, POSTES[1 - c].y + (c ? -4 : 4), { couvert: true })?.length > 4,
        );
  }
});
test('la carte gravée du grand secteur correspond au terrain', () => {
  const svg = readFileSync(new URL('../../jeu/images/carte-grand.svg', import.meta.url), 'utf8');
  for (const t of SECTEURS.grand.TRANCHEES)
    assert.equal(
      svg.split(`d="M${t.points.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}"`).length - 1,
      3,
      `${t.nom}, camp ${t.camp} : relancer outils/carte-gravee.mjs`,
    );
});
