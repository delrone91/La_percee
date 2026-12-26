// Les petits morceaux sans état, testés seuls : le tas, les tracés de l'IA, les contours, le message au spectateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerAlea } from '../../src/commun/alea.js';
import { octets } from '../../src/commun/base64.js';
import { LARGEUR, Terrain, choisirSecteur } from '../../src/commun/terrain.js';
import { Serveur } from '../../src/bataille/serveur.js';
import { Tas } from '../../src/bataille/tas.js';
import { longueur, tracerLibre, trancheeProche, zigzag } from '../../src/bataille/traces.js';
import { reseau } from '../../src/interface/reseau.js';
import { contour, dedans, ecart, elargir, moitie } from '../../src/menu/contour.js';

const CARRE = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];

test('le tas rend toujours la case la moins chère, et se vide', () => {
  const alea = creerAlea(5),
    couts = Array.from({ length: 500 }, () => Math.floor(alea() * 100)),
    t = new Tas(600, Float64Array);
  for (let tour = 0; tour < 2; tour++) {
    t.vider();
    couts.forEach((c, k) => t.pousser(k, c));
    const sortis = [];
    while (t.n) sortis.push(couts[t.tirer()]);
    assert.deepEqual(
      sortis,
      [...couts].sort((a, b) => a - b),
    );
  }
});
test('un tas plein ignore le surplus au lieu de déborder', () => {
  const t = new Tas(5, Float32Array);
  for (let k = 0; k < 20; k++) t.pousser(k, 20 - k);
  assert.equal(t.n, 4);
  assert.equal(t.tirer(), 3);
});

test('un boyau en zigzag relie ses deux bouts et n’est jamais droit', () => {
  const z = zigzag({ x: 10, y: 10 }, { x: 10, y: 55 }, 4);
  assert.deepEqual(
    [z[0], z.at(-1)],
    [
      [10, 10],
      [10, 55],
    ],
  );
  assert.ok(longueur(z) > 45);
  assert.ok(z.slice(1, -1).every(([x]) => Math.abs(Math.abs(x - 10) - 4) < 1e-9));
});
test('un tracé s’arrête avant un mur et avant le bord', () => {
  choisirSecteur('ferme');
  const t = new Terrain(),
    [ax, ay, bx] = t.murs.find((m) => m[1] === m[3]),
    x = (ax + bx) / 2;
  assert.equal(tracerLibre(t, [[x, ay - 20], [x, ay + 20]]).length, 1); // prettier-ignore
  assert.equal(tracerLibre(t, [[50, 200], [60, 200], [LARGEUR + 50, 200]]).length, 2); // prettier-ignore
  const p = trancheeProche(t, 0, 150, 190);
  assert.ok(p.d < 15 && p.y > 136, 'une tranchée de son camp');
});

test('les contours : dedans, distance, élargir, couper en deux', () => {
  assert.ok(dedans(CARRE, 5, 5) && !dedans(CARRE, 15, 5));
  assert.equal(ecart(CARRE, 13, 14), 5);
  const c = contour([[0, 0], [1, 0], [1, 1], [0, 1]]); // prettier-ignore
  assert.ok(c.length > 12);
  const grand = elargir(c, 0.5, 2);
  assert.ok(
    c.every(([x, y]) => dedans(grand, x, y)),
    'l’ancien contour tient dans le nouveau',
  );
  const g = moitie(CARRE, [2, 5], [8, 5]);
  assert.ok(g.every(([x]) => x <= 5) && g.some(([x]) => x === 5));
});

test('base64 : les octets reviennent tels quels', () => {
  const o = Uint8Array.from({ length: 256 }, (_, i) => i);
  assert.deepEqual(new Uint8Array(octets(Buffer.from(o).toString('base64'))), o);
});

test('le spectateur voit les deux camps, sans leurs alertes', () => {
  const recus = [],
    s = new Serveur({ soldats: 20, graine: 3 }, [null, null], (m) => recus.push(m));
  for (let t = 0; t < 50; t++) s.avancer();
  const m = recus.at(-1);
  assert.equal(m.type, 'etat');
  assert.equal(m.soldats.byteLength, 40 * 8);
  assert.ok(recus.every((q) => q.evenements.every((e) => e.e !== 'alerte')));
});

const droite = (ax, ay, bx, by, n = 20) =>
  Array.from({ length: n + 1 }, (_, i) => [ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);
test('un réseau de tranchées : les bords s’ouvrent au carrefour, pas ailleurs', () => {
  const A = { pts: droite(0, 0, 20, 0), large: 2 },
    B = { pts: droite(10, 0, 10, 20), large: 2 }, // part du milieu de A
    loin = { pts: droite(0, 50, 20, 50), large: 2 },
    [a, b, c] = reseau([A, B, loin]);
  assert.equal(c.bords.length, 2, 'seule : deux bords entiers');
  assert.equal(a.bords.length, 3, 'le bord du côté de B est coupé en deux');
  const [g, d] = a.bords.filter((m) => m[0][1] > 0);
  assert.ok(Math.abs(g.at(-1)[0] - 9) < 0.15 && Math.abs(d[0][0] - 11) < 0.15, 'ouvert juste de la largeur de B');
  assert.ok(
    b.bords.every((m) => m[0][1] > 0.8 && m[0][1] < 1.05),
    'B commence au bord de A',
  );
  assert.equal(b.axe[0].length, 21, 'l’axe, lui, va jusqu’au bout');
});
test('un réseau rejoint une tranchée déjà creusée : rien ne se dessine dedans', () => {
  const [a] = reseau([{ pts: droite(5, 0, 5, 20), large: 2 }], [{ pts: droite(-10, 0, 20, 0), large: 3 }]);
  assert.ok([...a.bords, ...a.axe].every((m) => m.every(([, y]) => y > 1.3)));
});
