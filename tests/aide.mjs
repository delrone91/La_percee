// Petites batailles sur mesure pour les tests.
import { Bataille } from '../src/bataille/bataille.js';
import { ETAT } from '../src/commun/regles.js';
import { Serveur } from '../src/bataille/serveur.js';

export { ETAT };
export const suite = (n, d = 0) => [...Array(n).keys()].map((i) => i + d);

/** Une bataille où ne restent que `bleus` et `rouges` soldats, posés où on veut. */
export function arene(bleus = [], rouges = [], options = {}) {
  const b = new Bataille({ soldats: 100, graine: 3, ...options }),
    N = b.parCamp,
    garde = new Set();
  const poser = (d, l) =>
    l.map(([x, y], k) => {
      const i = d + k;
      garde.add(i);
      placer(b, i, x, y);
      return i;
    });
  const B = poser(0, bleus),
    R = poser(N, rouges);
  for (let i = 0; i < b.n; i++)
    if (!garde.has(i)) {
      b.liberer(i);
      b.etat[i] = ETAT.mort;
      b.vie[i] = 0;
    }
  avancer(b, 0.1);
  return { b, B, R };
}
export function placer(b, i, x, y) {
  b.liberer(i);
  b.x[i] = b.butX[i] = x;
  b.y[i] = b.butY[i] = y;
  b.arrive[i] = 1;
}
export function avancer(b, secondes, chaque) {
  for (let t = 0; t < Math.round(secondes * 10) && !b.fin; t++) {
    b.avancer();
    if (chaque) chaque(b);
  }
  return b;
}
export const ordre = (b, camp, type, soldats, x, y, plus = {}) =>
  b.recevoir(camp, { type: 'ordre', ordre: type, soldats, x, y, ...plus });
export const distance = (b, i, x, y) => Math.hypot(b.x[i] - x, b.y[i] - y);
export const grille = (x, y, n, cols = 5, pas = 2) =>
  suite(n).map((k) => [x + (k % cols) * pas, y + Math.floor(k / cols) * pas]);
/** Un serveur dont on garde tous les messages. */
export function partie(options = {}, camps = [true, false]) {
  const recus = [[], []];
  const s = new Serveur(
    { soldats: 40, duree: 20, graine: 4, ...options },
    camps.map((c, k) => (c ? (m) => recus[k].push(m) : null)),
  );
  return { s, b: s.b, recus };
}

/** Fait jouer l’IA contre elle-même jusqu’au bout, en notant ce qui se passe. */
export function partieIA(o) {
  const s = new Serveur({ duree: 20, soldats: 100, graine: 2, ...o }),
    b = s.b,
    r = { refus: 0, ordres: 0, premiere: [null, null] },
    f = b.recevoir.bind(b);
  b.recevoir = (c, m) => {
    const q = f(c, m);
    r.ordres++;
    if (q.erreur) r.refus++;
    if (m.ordre === 'attaquer' && m.soldats.length > b.parCamp * 0.3) r.premiere[c] ??= b.temps;
    return q;
  };
  while (!b.fin) s.avancer();
  return { ...r, b };
}
