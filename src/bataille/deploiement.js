// La mise en place : où chacun se tient au début de la bataille.

import { HAUTEUR, LARGEUR, POSTES, trancheesDeDepart } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';

/** Remplit les lignes de tranchées de chaque camp ; s'il reste du monde, il attend en rangs autour du poste. */
export function deployer(b) {
  for (const c of [0, 1]) {
    const N = b.parCamp,
      d = b.debut(c),
      noms = trancheesDeDepart()
        .filter((t) => t.camp === c)
        .map((t) => t.nom),
      lignes = [...b.terrain.tranchees.values()]
        .filter((t) => t.camp === c)
        .filter((_, i) => noms[i].endsWith('ligne'));
    let k = 0;
    const parts = lignes.length > 2 ? [0.5, 0.32] : [0.74]; // la dernière ligne prend le reste
    const poser = (t, nb, marge) => {
      nb = Math.min(nb, t.ech.length - 2 * marge);
      for (let i = 0; i < nb; i++, k++) {
        const [x, y] = t.ech[marge + Math.floor(((i + 0.5) * (t.ech.length - 2 * marge)) / nb)],
          j = d + k;
        b.x[j] = x + (b.alea() - 0.5) * 0.6;
        b.y[j] = y + (b.alea() - 0.5) * 0.6;
        b.prendrePlace(j, 3);
      }
    };
    lignes.forEach((t, i) => poser(t, i < parts.length ? Math.round(N * parts[i]) : N - k, i ? 4 : 6));
    // S'il en reste, ils attendent en rangs autour du poste, derrière la seconde ligne : jamais deux hommes au même endroit.
    const p = POSTES[c],
      a = b.avant(c),
      large = Math.max(40, Math.ceil((N - k) / 11)),
      t = b.terrain;
    for (let r = 0, q = 0; k < N; q++) {
      if (q >= large) {
        q = 0;
        r++;
      }
      const x = borner(p.x, large * 1.2 + 4, LARGEUR - large * 1.2 - 4) + (q - (large - 1) / 2) * 2.4,
        y = p.y - a * (19 - r * 2.2);
      if (r > 40) throw new Error('Trop de soldats pour ce secteur');
      if (
        y < 3 ||
        y > HAUTEUR - 3 ||
        Math.hypot(x - p.x, y - p.y) < 8 ||
        t.profondeur(x, y) > 0.1 ||
        t.fil[t.case(x, y)] ||
        t.mur[t.case(x, y)]
      )
        continue;
      b.x[d + k] = x;
      b.y[d + k] = y;
      k++;
    }
    for (let j = d; j < d + N; j++) {
      b.cap[j] = c === 0 ? -Math.PI / 2 : Math.PI / 2;
      b.butX[j] = b.x[j];
      b.butY[j] = b.y[j];
      b.recharge[j] = b.alea() * 3;
    }
  }
}
