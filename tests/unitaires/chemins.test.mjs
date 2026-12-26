import test from 'node:test';
import assert from 'node:assert/strict';
import { arene, ordre, suite } from '../aide.mjs';
import { Terrain } from '../../src/commun/terrain.js';

const T = new Terrain(),
  LIGNES = [...T.tranchees.values()].filter((t) => t.camp === 0).sort((a, b) => b.ech.length - a.ech.length),
  en = (t, x) => t.ech.reduce((m, q, i) => (Math.abs(q[0] - x) < Math.abs(t.ech[m][0] - x) ? i : m), 0);
/** Fait marcher n soldats, postés dans la première ligne, et mesure la part du trajet faite en tranchée. */
function trajet(n, type, [x, y], depart = 190) {
  const l = LIGNES[0],
    d = en(l, depart),
    { b, B } = arene(suite(n).map((k) => l.ech[d + (k >> 1)].map((v) => v + (k % 2 ? 0.4 : -0.4))));
  ordre(b, 0, type, B, x, y);
  const px = [...b.x],
    py = [...b.y];
  let dans = 0,
    tout = 0,
    t = 0;
  for (; t < 1500 && b.missions.size; t++) {
    b.avancer();
    for (const i of B) {
      const m = Math.hypot(b.x[i] - px[i], b.y[i] - py[i]);
      tout += m;
      if (b.terrain.profondeur(b.x[i], b.y[i]) > 0.8) dans += m;
      px[i] = b.x[i];
      py[i] = b.y[i];
    }
  }
  return { part: dans / tout, m: tout / n, t: t / 10, b, B };
}

test('« aller » passe par les tranchées, à 1, 12 ou 60 soldats', () => {
  for (const n of [1, 12, 60]) {
    const a = trajet(n, 'aller', LIGNES[0].ech[en(LIGNES[0], 110)]);
    assert.ok(a.part > 0.93, `${n} le long de la ligne : ${(a.part * 100).toFixed(0)} %`);
    assert.ok(a.t < 90, `${n} : ${a.t} s`);
    const b = trajet(n, 'aller', LIGNES[1].ech[en(LIGNES[1], 130)]);
    assert.ok(b.part > 0.93, `${n} vers la deuxième ligne : ${(b.part * 100).toFixed(0)} %`);
    assert.ok(b.t < 90, `${n} : ${b.t} s`);
  }
});
test('vers le terrain nu, on reste en tranchée le plus longtemps possible, puis on sort', () => {
  const r = trajet(12, 'aller', [120, 170]);
  assert.ok(r.part > 0.65, `${(r.part * 100).toFixed(0)} %`);
  assert.ok(r.B.every((i) => Math.hypot(r.b.x[i] - 120, r.b.y[i] - 170) < 13));
});
test('pas de détour absurde : un but tout près en terrain nu se rejoint tout droit', () => {
  const l = LIGNES[0].ech,
    [x, y] = l[en(LIGNES[0], 190)],
    r = trajet(6, 'aller', [x, y - 12]);
  assert.ok(r.m < 24, `${r.m.toFixed(0)} m`);
});
test('un assaut va tout droit', () => {
  const r = trajet(12, 'attaquer', [120, 170]);
  assert.ok(r.part < 0.75 && r.m < 100, `${r.part}, ${r.m} m`);
});
test('une troupe de 500 a ses chemins en moins de deux secondes, sans bloquer', () => {
  const l = LIGNES[0].ech,
    { b, B } = arene(
      suite(500).map((k) => [l[40 + (k >> 1)][0], l[40 + (k >> 1)][1]]),
      [],
      { soldats: 500 },
    );
  ordre(b, 0, 'aller', B, ...LIGNES[1].ech[60]);
  let pire = 0;
  for (let t = 0; t < 20; t++) {
    const a = performance.now();
    b.avancer();
    pire = Math.max(pire, performance.now() - a);
  }
  assert.equal(b.attente.length, 0);
  assert.ok(pire < 150, `${pire.toFixed(0)} ms`);
}); // environ 60 ms au calme ; la marge couvre les tests lancés en parallèle
test('le plan partagé se calcule partout, avec ou sans brèche, en un temps borné', () => {
  const { b } = arene([]),
    C = b.chemins;
  let pire = 0,
    n = 0;
  for (let y = 6; y < 270; y += 24)
    for (let x = 6; x < 312; x += 34)
      for (const breche of [false, true]) {
        const t = performance.now(),
          c = C.chercher(150, 192, x, y, { couvert: true, breche, vers: { x, y } });
        pire = Math.max(pire, performance.now() - t);
        n++;
        assert.ok(c && c.every(Number.isFinite), `${x}, ${y}`);
        assert.deepEqual(c.slice(-2), [x, y]);
      }
  assert.ok(n > 150 && pire < 250, `${pire.toFixed(0)} ms au pire`);
  const c = C.chercher(211.54, 93.9, 212.65, 79.2, { couvert: true, breche: true, vers: { x: 211.9, y: 78.52 } });
  assert.ok(c.length >= 2, 'le cas qui figeait la bataille');
});
