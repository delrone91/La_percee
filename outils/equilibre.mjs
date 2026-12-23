// Mesure l'équilibre entre attaque et défense. Usage : node outils/equilibre.mjs [nombre de graines]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { echantillonner } from '../src/commun/terrain.js';
import { Bataille, ETAT } from '../src/bataille/bataille.js';

const GRAINES = Number(process.argv[2] || 10);

/** n soldats attaquent (x, 80) depuis y0 ; les défenseurs sont répartis, ou regroupés à cet endroit. */
export function assaut({ n, y0 = 188, x = 158, renfort = 0, graine = 1, soldats = 100, boyau = false }) {
  const b = new Bataille({ soldats, graine }), l = [...Array(n).keys()];
  l.forEach((i, k) => { b.liberer(i); b.x[i] = x + ((k % 20) - 9.5) * 2; b.y[i] = y0 + Math.floor(k / 20) * 2.2; b.arrive[i] = 1; });
  if (boyau) {                                  // un boyau d'approche et sa parallèle de départ, déjà creusés
    for (const ech of [[[x, 190], [x + 6, 172], [x - 5, 154], [x + 3, 138], [x, 124]], [[x - 26, 124], [x + 26, 124]]]) {
      const t = b.ajouterTranchee(0, echantillonner(ech), 2.2); t.travail.fill(1); t.sale = true;
    }
    for (let t = 0; t < 6; t++) b.avancer();
    b.recevoir(0, { type: 'ordre', ordre: 'aller', soldats: l, x, y: 124 }); l.forEach((i) => { b.y[i] = 124; b.x[i] = x + ((i % 26) - 12.5) * 2; });
    for (let t = 0; t < 60; t++) b.avancer();
  }
  const d = [...Array(soldats).keys()].map((i) => i + soldats).sort((p, q) => Math.abs(b.x[p] - x) - Math.abs(b.x[q] - x));
  if (renfort) { b.recevoir(1, { type: 'ordre', ordre: 'cacher', soldats: d.slice(0, renfort), x, y: 80 }); for (let t = 0; t < 300; t++) b.avancer(); b.recevoir(1, { type: 'ordre', ordre: 'aller', soldats: d.slice(0, renfort), x, y: 80 }); for (let t = 0; t < 100; t++) b.avancer(); }
  b.recevoir(0, { type: 'ordre', ordre: 'attaquer', soldats: l, x, y: 81 });
  // Percée : assez d'assaillants dans la ligne, et deux fois plus nombreux que les défenseurs autour.
  for (let t = 0; t < 1200 && !b.fin; t++) {
    b.avancer();
    if (t % 5) continue;
    let nous = 0, eux = 0; b.voisins(x, 81, 16, (i) => { if (b.etat[i] !== ETAT.fuite) b.camp(i) ? eux++ : nous++; });
    if (nous >= Math.max(6, n * 0.15) && nous >= eux * 2) return { perce: true, temps: t / 10, pertes: b.pertes[0], tues: b.pertes[1] };
    if (!l.some((i) => b.etat[i] === ETAT.assaut)) break;
  }
  return { perce: false, temps: 120, pertes: b.pertes[0], tues: b.pertes[1] };
}

export function serie(cas, graines) {
  const r = Array.from({ length: graines }, (_, g) => assaut({ ...cas, graine: g + 1 })), m = (k) => r.reduce((a, q) => a + q[k], 0) / graines;
  return { reussite: r.filter((q) => q.perce).length / graines, pertes: m('pertes') / cas.n, tues: m('tues') };
}

const CAS = {
  '60 de face, ligne étalée': { n: 60 }, '60 depuis un boyau à 40 m': { n: 60, boyau: true }, '40 de face, ligne étalée': { n: 40 }, '20 de face': { n: 20 },
  '40 depuis un boyau à 40 m': { n: 40, boyau: true }, '60 contre 60 regroupés': { n: 60, renfort: 60 }, '80 contre 40 regroupés': { n: 80, renfort: 40 }, '100 de face': { n: 100 },
};

if (!isMainThread && workerData?.equilibre) {
  for (const [nom, cas] of workerData.equilibre) parentPort.postMessage([nom, serie(cas, workerData.graines)]);
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cas = Object.entries(CAS), fils = Math.min(cas.length, Math.max(1, os.cpus().length >> 1)), res = new Map();
  await Promise.all(Array.from({ length: fils }, (_, f) => new Promise((ok, ko) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { equilibre: cas.filter((_, i) => i % fils === f), graines: GRAINES } });
    w.on('message', ([n, r]) => res.set(n, r)); w.on('exit', ok); w.on('error', ko);
  })));
  for (const [nom] of cas) { const r = res.get(nom); console.log(nom.padEnd(30), `réussite ${(r.reussite * 100).toFixed(0).padStart(3)} %   pertes ${(r.pertes * 100).toFixed(0).padStart(3)} %   tués ${r.tues.toFixed(1)}`); }
}
