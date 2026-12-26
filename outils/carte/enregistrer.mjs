// Fait tourner la bataille sans l'afficher et note tout ce qui s'y passe, pour la carte 2D.
// `source` permet de charger une autre copie du code et de comparer avant et après une modification.

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Releves } from './releves.mjs';

export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// un relevé par seconde
const b64 = (t) => Buffer.from(t.buffer, t.byteOffset, t.byteLength).toString('base64');

export async function charger(source = RACINE) {
  const l = (f) => import(pathToFileURL(path.join(source, 'src', f)).href),
    [s, b, t, r] = await Promise.all([
      l('bataille/serveur.js'),
      l('bataille/bataille.js'),
      l('commun/terrain.js'),
      l('commun/regles.js'),
    ]);
  return { Serveur: s.Serveur, Bataille: b.Bataille, ETAT: r.ETAT || b.ETAT, T: t, R: r };
}

/** Le terrain, tel que la page le dessine. */
export function carte({ T }, soldats = 100) {
  T.choisirSecteur?.(T.secteurPour(soldats));
  const t = new T.Terrain(),
    l = Math.floor(T.LARGEUR),
    h = Math.floor(T.HAUTEUR),
    relief = new Int16Array(l * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) relief[y * l + x] = Math.round(t.hauteur(x, y) * 100);
  const p2 = (v) => +v.toFixed(2);
  return {
    l: T.LARGEUR,
    h: T.HAUTEUR,
    rl: l,
    rh: h,
    relief: b64(relief),
    murs: t.murs.map((m) => m.map(p2)),
    mares: t.mares.map((m) => [p2(m.x), p2(m.y), p2(m.r)]),
    fils: t.barbeles.map((f) => [p2(f.x), p2(f.y), +f.angle.toFixed(3), f.camp]),
    tranchees: T.trancheesDeDepart().map((q) => ({
      camp: q.camp,
      large: q.large,
      points: q.points.map((o) => o.map(p2)),
    })),
    postes: T.POSTES.map((p) => [p.x, p.y]),
    positions: T.POSITIONS.map((p) => [p.nom, p.x, p.y, p.rayon]),
  };
}

/** Une bataille entière, l'IA contre elle-même. */
export function partie(M, { graine = 1, ia = 'equilibree', soldats = 100, duree = 20 } = {}) {
  const s = new M.Serveur({ graine, soldats, duree, ia: String(ia).includes(',') ? ia.split(',') : ia }),
    r = new Releves(s.b, M);
  while (!s.b.fin) s.avancer();
  return r.fin();
}

/** Un seul ordre, sur un terrain vidé : pour juger un choix de chemin. */
export function trajet(
  M,
  {
    de = [190, 194],
    vers = [110, 195],
    soldats = 12,
    ordre = 'aller',
    ennemis = 0,
    chez = null,
    trace = null,
    limite = 240,
  } = {},
) {
  const { Bataille, ETAT, T } = M,
    N = Math.max(soldats, ennemis, 5),
    b = new Bataille({ soldats: N, graine: 3, duree: 60 }),
    garde = new Set(),
    poser = (d, n, [x, y]) => {
      let l = null;
      for (const t of b.terrain.tranchees.values()) if (T.procheSurLigne(t.ech, x, y).d < 1.6) l = t.ech;
      const k0 = l
          ? l.reduce((m, q, i) => (Math.hypot(q[0] - x, q[1] - y) < Math.hypot(l[m][0] - x, l[m][1] - y) ? i : m), 0)
          : 0,
        col = Math.ceil(Math.sqrt(n * 1.6));
      for (let k = 0; k < n; k++) {
        const i = d + k,
          p = l
            ? l[Math.max(0, Math.min(l.length - 1, k0 + (k >> 1) - (n >> 2)))].map((v) => v + (k % 2 ? 0.4 : -0.4))
            : [x + ((k % col) - (col - 1) / 2) * 1.6, y + Math.floor(k / col) * 1.6];
        garde.add(i);
        b.liberer(i);
        b.x[i] = b.butX[i] = p[0];
        b.y[i] = b.butY[i] = p[1];
        b.arrive[i] = 1;
      }
    };
  poser(0, soldats, de);
  if (ennemis) poser(N, ennemis, chez || vers);
  for (let i = 0; i < b.n; i++)
    if (!garde.has(i)) {
      b.liberer(i);
      b.etat[i] = ETAT.mort;
      b.vie[i] = 0;
      b.x[i] = b.y[i] = 0;
    }
  const r = new Releves(b, M);
  for (let t = 0; t < 10; t++) b.avancer();
  b.recevoir(0, {
    type: 'ordre',
    ordre,
    soldats: [...Array(soldats).keys()],
    x: vers[0],
    y: vers[1],
    ...(trace ? { trace } : {}),
  });
  let calme = 0;
  while (b.temps < limite && calme < 50 && !b.fin) {
    b.avancer();
    calme = b.missions.size ? 0 : calme + 1;
  }
  const q = r.fin();
  q.arrivee = b.temps - 5;
  q.vol = Math.hypot(de[0] - vers[0], de[1] - vers[1]);
  return q;
}
