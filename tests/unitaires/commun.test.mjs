import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRANCHEES } from '../../src/commun/carte.js';
import { creerAlea, bruit, relief, lisse, borner } from '../../src/commun/alea.js';
import {
  Terrain,
  LARGEUR,
  HAUTEUR,
  POSTES,
  POSITIONS,
  PROFONDEUR,
  echantillonner,
  procheSurLigne,
  trancheesDeDepart,
} from '../../src/commun/terrain.js';
import { dureeCreuser } from '../../src/commun/regles.js';
import * as Trace from '../../src/interface/trace.js';
import { nomDe, etiquetteSeul, etiquetteGroupe } from '../../src/interface/noms.js';

const T = new Terrain();

test('hasard : la même graine donne la même suite, entre 0 et 1', () => {
  const a = creerAlea(7),
    b = creerAlea(7),
    c = creerAlea(8),
    A = Array.from({ length: 200 }, a),
    B = Array.from({ length: 200 }, b);
  assert.deepEqual(A, B);
  assert.notEqual(A[0], c());
  assert.ok(A.every((v) => v >= 0 && v < 1));
  assert.ok(Math.abs(A.reduce((s, v) => s + v) / 200 - 0.5) < 0.08);
});
test('bruits et outils restent dans leurs bornes', () => {
  for (let i = 0; i < 300; i++)
    for (const v of [bruit(i * 0.37, i * 0.71, 2), relief(i * 0.13, i * 0.21, 4, 1)]) assert.ok(v >= 0 && v <= 1);
  assert.equal(borner(5, 0, 3), 3);
  assert.equal(lisse(0, 1, -1), 0);
  assert.equal(lisse(0, 1, 2), 1);
  assert.equal(lisse(0, 1, 0.5), 0.5);
});
test('terrain : deux constructions sont identiques (client et serveur voient le même sol)', () => {
  const U = new Terrain();
  assert.deepEqual(T.base, U.base);
  assert.deepEqual(T.creux, U.creux);
  assert.deepEqual(T.mares, U.mares);
  assert.ok(T.base.every(Number.isFinite));
});
test('terrain : la crête domine, le grand cratère est creusé, les tranchées sont profondes', () => {
  const [crete, cratere] = POSITIONS;
  assert.ok(T.hauteur(crete.x, crete.y) > 5);
  assert.ok(T.hauteur(cratere.x, cratere.y) < T.hauteur(cratere.x + 22, cratere.y) - 2);
  for (const t of T.tranchees.values()) {
    const [x, y] = t.ech[t.ech.length >> 1];
    assert.ok(T.profondeur(x, y) > PROFONDEUR * 0.8, `tranchée ${t.id}`);
    assert.ok(T.sol(x, y) < T.hauteur(x, y) - 1.4);
  }
});
test('terrain : les tranchées de départ forment un réseau relié jusqu’au poste, dans les deux camps', () => {
  for (const c of [0, 1]) {
    const l = trancheesDeDepart().filter((t) => t.camp === c),
      lignes = l.filter((t) => !t.nom.startsWith('boyau'));
    assert.equal(l.length, 5);
    for (const t of l.filter((q) => q.nom === 'boyau'))
      for (const bout of [t.points[0], t.points.at(-1)])
        assert.ok(Math.min(...lignes.map((q) => procheSurLigne(q.points, ...bout).d)) < 0.6);
    const p = l.find((t) => t.nom === 'boyau du poste');
    assert.ok(Math.min(...p.points.map(([x, y]) => Math.hypot(x - POSTES[c].x, y - POSTES[c].y))) < 4);
  }
});
test('terrain : les deux camps ont les mêmes chances', () => {
  const long = (c) =>
      trancheesDeDepart()
        .filter((t) => t.camp === c)
        .reduce((s, t) => s + echantillonner(t.points).length, 0),
    fils = (c) => T.barbeles.filter((b) => b.camp === c).length;
  assert.ok(Math.abs(long(0) - long(1)) < 30);
  assert.ok(Math.abs(fils(0) - fils(1)) <= 8);
  for (const p of POSITIONS) {
    const [a, b] = POSTES.map((q) => Math.hypot(p.x - q.x, p.y - q.y));
    assert.ok(Math.abs(a - b) < 45, p.nom);
  }
});
test('terrain : rien en dehors du secteur, même aux coins', () => {
  for (const [x, y] of [
    [-50, -50],
    [LARGEUR + 50, HAUTEUR + 50],
    [0, HAUTEUR],
    [LARGEUR, 0],
  ])
    assert.ok(Number.isFinite(T.sol(x, y)) && T.abri(x, y) >= 0);
});
test('terrain : l’abri va de 0 à découvert à 1 au fond d’une tranchée', () => {
  const [x, y] = T.tranchees.get(0).ech[100];
  assert.equal(T.abri(x, y), 1);
  assert.ok(Math.min(...[6, 8, 10, 12].map((d) => T.abri(x, y + d))) < 0.05);
  const m = T.murs[0];
  assert.ok(T.abri((m[0] + m[2]) / 2, m[1] + 1) >= 0.6);
});
test('terrain : creuser ne fait que descendre et signale la zone changée', () => {
  const U = new Terrain(),
    ech = echantillonner([
      [150, 160],
      [160, 150],
    ]),
    t = U.ajouterTranchee({ id: 50, camp: 0, large: 1.8, ech, prof: new Uint8Array(ech.length) }),
    [x, y] = ech[5];
  assert.equal(U.profondeur(x, y), 0);
  const r = U.creuser(50, new Uint8Array(ech.length).fill(128)),
    mi = U.profondeur(x, y);
  assert.ok(mi > 0.6 && mi < 1.2);
  assert.ok(r[0] < 150 && r[2] > 160 && r[1] < 150 && r[3] > 160);
  assert.equal(U.creuser(50, new Uint8Array(ech.length).fill(60)), null);
  assert.equal(U.profondeur(x, y), mi);
  U.creuser(50, new Uint8Array(ech.length).fill(255));
  assert.ok(U.profondeur(x, y) > 1.5);
  assert.equal(t.prof[5], 255);
});
test('terrain : couper un barbelé ouvre le passage sans toucher aux voisins', () => {
  const U = new Terrain(),
    b = U.barbeles[20];
  assert.equal(U.fil[U.case(b.x, b.y)], 1);
  U.couper(20);
  U.couper(20);
  assert.equal(U.fil[U.case(b.x, b.y)], 0);
  const v = U.barbeles[22];
  assert.equal(U.fil[U.case(v.x, v.y)], 1);
});
test('découpe des lignes : points réguliers, extrémités gardées', () => {
  const e = echantillonner([
    [0, 0],
    [10, 0],
    [10, 5.5],
  ]);
  assert.deepEqual(e[0], [0, 0]);
  assert.deepEqual(e.at(-1), [10, 5.5]);
  for (let i = 1; i < e.length - 1; i++) assert.ok(Math.hypot(e[i][0] - e[i - 1][0], e[i][1] - e[i - 1][1]) <= 1.001);
});

test('tracé : 26 m à 12 soldats s’affiche « 26 m, 1 min 10 », comme sur la maquette', () => {
  assert.equal(
    Trace.resume(
      [
        [0, 0],
        [26, 0],
      ],
      12,
    ),
    '26 m, 1 min 10',
  );
  assert.equal(
    Trace.resume(
      [
        [0, 0],
        [10, 0],
      ],
      40,
    ),
    '10 m, 10 s',
  );
  assert.equal(
    Trace.resume(
      [
        [0, 0],
        [37.2, 0],
      ],
      10,
    ),
    '37 m, 2 min',
  );
  assert.ok(dureeCreuser(10, 1) > dureeCreuser(10, 10) * 9.9);
});
test('points d’attache : réguliers, bouts compris, sans doublon, et seulement là où c’est creusé', () => {
  const T = (pts, prof = 255) => {
      const ech = echantillonner(pts);
      return { ech, camp: 0, prof: new Uint8Array(ech.length).fill(prof) };
    },
    a = T([
      [100, 200],
      [140, 200],
    ]),
    l = Trace.attaches([a], 4);
  assert.equal(l.length, 11);
  assert.deepEqual([l[0].x, l.at(-1).x], [100, 140]);
  assert.equal(Trace.attaches([a], 8).length, 6);
  const croix = Trace.attaches(
    [
      a,
      T([
        [120, 180],
        [120, 220],
      ]),
    ],
    4,
  );
  for (const p of croix)
    for (const q of croix) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 2, 'deux points se touchent');
  assert.equal(
    Trace.attaches(
      [
        T(
          [
            [0, 0],
            [20, 0],
          ],
          90,
        ),
      ],
      4,
    ).length,
    0,
  );
  const prevue = {
    ...T(
      [
        [0, 0],
        [20, 0],
      ],
      0,
    ),
    prevue: true,
  };
  assert.equal(Trace.attaches([prevue], 4, 0).length, 6, 'une tranchée prévue par son camp a déjà ses points');
  assert.equal(Trace.attaches([prevue], 4, 1).length, 0, 'pas celle d’en face');
  const moitie = T([
    [0, 0],
    [20, 0],
  ]);
  moitie.prof.fill(0, 11);
  assert.ok(Trace.attaches([moitie], 2).every((q) => q.x <= 10));
});
test('prolonger un tracé : point par point, aussi long qu’on veut', () => {
  let p = Trace.prolonger([], [10, 10]);
  assert.deepEqual(p, [[10, 10]]);
  p = Trace.prolonger(p, [40, 10]);
  assert.equal(Trace.longueur(p), 30);
  assert.equal(Trace.prolonger(p, [40.1, 10]), p, 'un clic au même endroit ne change rien');
  p = Trace.prolonger(p, [400, 10]);
  assert.equal(Trace.longueur(p), 390);
  assert.ok(Trace.longueur(Trace.prolonger(p, [0, 0])) > 780);
  assert.equal(
    Trace.resumer(
      [
        [
          [0, 0],
          [26, 0],
        ],
      ],
      12,
    ),
    '26 m, 1 min 10',
  );
  assert.match(
    Trace.resumer(
      [
        [
          [0, 0],
          [26, 0],
        ],
        [
          [0, 9],
          [14, 9],
        ],
      ],
      12,
    ),
    /^2 tranchées, 40 m, /,
  );
});
test('noms : chacun le sien, avec un métier selon l’ordre', () => {
  assert.equal(new Set(suite1000().map(nomDe)).size, 1000);
  assert.match(etiquetteSeul(3, 'aller'), /, éclaireur$/);
  assert.match(etiquetteSeul(3, 'attaquer'), /, tireur$/);
  assert.match(etiquetteSeul(3), /, soldat$/);
  assert.equal(etiquetteGroupe(40), '40 soldats');
});
const suite1000 = () => [...Array(1000).keys()];
test('autour du secteur, le relief part exactement du bord, sans marche', () => {
  const U = new Terrain();
  let pire = 0,
    pente = 0;
  for (let k = 0; k < 1; k += 0.004)
    for (const [x, y, nx, ny] of [
      [k * LARGEUR, 0, 0, -1],
      [k * LARGEUR, HAUTEUR, 0, 1],
      [0, k * HAUTEUR, -1, 0],
      [LARGEUR, k * HAUTEUR, 1, 0],
    ]) {
      const h = U.sol(x, y);
      assert.equal(U.alentour(x, y), h);
      pire = Math.max(pire, Math.abs(U.alentour(x + nx * 0.05, y + ny * 0.05) - h));
      let a = h;
      for (let d = 1; d <= 60; d++) {
        const b = U.alentour(x + nx * d, y + ny * d);
        pente = Math.max(pente, Math.abs(b - a));
        a = b;
      }
    }
  assert.ok(pire < 0.06, `marche de ${pire.toFixed(2)} m au bord`);
  assert.ok(pente < 1, `pente de ${pente.toFixed(2)}`);
});
test('les boyaux s’arrêtent pile sur les lignes, sur la carte gravée comme sur le terrain', () => {
  const svg = readFileSync(new URL('../../jeu/images/carte.svg', import.meta.url), 'utf8'),
    croise = ([a, b], [c, d], [e, f], [g, h]) => {
      const x = (c - a) * (h - f) - (d - b) * (g - e);
      if (!x) return false;
      const t = ((e - a) * (h - f) - (f - b) * (g - e)) / x,
        u = ((e - a) * (d - b) - (f - b) * (c - a)) / x;
      return t > 0.03 && t < 0.97 && u > 0 && u < 1;
    };
  for (const [nom, l, tol] of [
    ['dessin', TRANCHEES, 0.3],
    ['terrain', trancheesDeDepart(), 0.12],
  ])
    for (const t of l.filter((q) => q.nom.startsWith('boyau'))) {
      const lignes = l.filter((q) => q.camp === t.camp && !q.nom.startsWith('boyau')),
        bouts = t.nom === 'boyau' ? [t.points[0], t.points.at(-1)] : [t.points[0]];
      for (const [x, y] of bouts)
        assert.ok(
          Math.min(...lignes.map((q) => procheSurLigne(q.points, x, y).d)) < tol,
          `${nom}, camp ${t.camp}, ${t.nom} : bout en ${x}, ${y} dans le vide`,
        );
      for (let i = 0; i < t.points.length - 1; i++)
        for (const q of lignes)
          for (let k = 0; k < q.points.length - 1; k++)
            assert.equal(
              croise(t.points[i], t.points[i + 1], q.points[k], q.points[k + 1]),
              false,
              `${nom}, camp ${t.camp}, ${t.nom} : dépasse de la ${q.nom}`,
            );
    }
  for (const t of TRANCHEES)
    assert.equal(
      svg.split(`d="M${t.points.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}"`).length - 1,
      3,
      `la carte gravée suit le terrain : ${t.nom}, camp ${t.camp}`,
    );
});
