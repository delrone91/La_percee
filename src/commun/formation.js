// La forme d'une troupe à l'arrivée. Le même calcul sert à la bataille et à l'aperçu que voit le joueur.

import { HAUTEUR, LARGEUR } from './terrain.js';
import { borner } from './alea.js';

/** Les formes au choix. « rectangle » est celle que prend une troupe quand on ne demande rien. */
export const FORMES = ['ligne', 'rectangle', 'carre', 'colonne', 'rond'];
const ENTRE_RANGS = 1.15, // l'écart entre deux rangs, par rapport à celui entre deux hommes
  BORD = 2; // mètres laissés libres au bord du secteur

/** Mètres entre deux hommes : serrés à l'assaut, plus à l'aise en marche, et plus encore en petit groupe. */
export const ecartEntre = (ordre, n) => (ordre === 'attaquer' ? 1.9 : n >= 16 ? 2.1 : 2.7);

/** Combien d'hommes de front, pour n hommes. */
function deFront(genre, n) {
  if (genre === 'ligne') return Math.ceil(n / (n <= 40 ? 1 : n <= 200 ? 2 : 3));
  if (genre === 'carre') return Math.ceil(Math.sqrt(n * ENTRE_RANGS));
  if (genre === 'colonne') return Math.max(Math.min(n, 2), Math.ceil(Math.sqrt(n / 5)));
  return n < 16 ? Math.ceil(Math.sqrt(n * 1.8)) : Math.min(n, Math.ceil(Math.sqrt(n * 4.2)));
}

/** Des points à égale distance dans un disque, rangés de l'avant vers l'arrière. */
function rond(n, ecart, large) {
  const pas = large ? Math.max(0.55, large / 2 / Math.sqrt(n) / ecart) * ecart : ecart * 0.6,
    points = Array.from({ length: n }, (_, k) => {
      const a = k * 2.399963,
        d = pas * Math.sqrt(k + 0.5);
      return [Math.cos(a) * d, Math.sin(a) * d];
    }).sort((p, q) => q[0] - p[0]),
    parRang = Math.ceil(Math.sqrt(n)),
    rangs = [];
  for (let k = 0; k < n; k += parRang) rangs.push(points.slice(k, k + parRang).sort((p, q) => p[1] - q[1]));
  return rangs;
}

/** Les places de n hommes, rang par rang depuis l'avant, chaque rang de gauche à droite. Une place : [vers l'avant,
    vers la droite], en mètres depuis le milieu. large : la largeur voulue, sinon celle de la forme. */
export function disposer(n, ecart, { genre = 'rectangle', large = null } = {}) {
  if (genre === 'rond') return rond(n, ecart, large);
  const maxi = Math.floor((LARGEUR * 0.9) / ecart) + 1, // une ligne de mille hommes ne sort pas du secteur
    cols =
      large === null ? Math.min(maxi, deFront(genre, n)) : borner(Math.round(large / ecart) + 1, 1, Math.min(n, maxi)),
    nb = Math.ceil(n / cols),
    rangs = [];
  for (let r = 0; r < nb; r++) {
    const l = Math.min(cols, n - r * cols);
    rangs.push(
      Array.from({ length: l }, (_, k) => [
        ((nb - 1) / 2 - r) * ecart * ENTRE_RANGS,
        (k - (l - 1) / 2) * ecart + (r % 2) * ecart * 0.5,
      ]),
    );
  }
  return rangs;
}

/** Ce que prend une disposition au sol, et son milieu déplacé s'il le faut pour qu'elle tienne dans le secteur.
    (dx, dy) : la direction vers laquelle elle regarde. */
export function cadrer(rangs, x, y, dx, dy) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    large = 0,
    profond = 0;
  for (const rang of rangs)
    for (const [u, v] of rang) {
      const px = dx * u - dy * v,
        py = dy * u + dx * v;
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
      large = Math.max(large, Math.abs(v) * 2);
      profond = Math.max(profond, Math.abs(u) * 2);
    }
  const tenir = (v, bas, haut, taille) =>
    haut - bas > taille - 2 * BORD ? taille / 2 : borner(v, BORD - bas, taille - BORD - haut);
  return { x: tenir(x, x0, x1, LARGEUR), y: tenir(y, y0, y1, HAUTEUR), large, profond };
}
