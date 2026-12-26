// Qui voit quoi : chaque camp regarde une fois par seconde, et n'apprend que ce que ses hommes voient.

import { ETAT, PIEGER, POSITION } from '../commun/regles.js';

export function regarder(b, c) {
  const v = b.vision[c],
    a = b.debut(c),
    eux = b.debut(1 - c);
  v.commencer();
  for (let i = a; i < a + b.parCamp; i++) if (b.etat[i] !== ETAT.mort) v.guetteur(b.x[i], b.y[i], b.haut(i) + 0.15);
  b.positions.forEach((p) => {
    if (p.tenu === c)
      v.guetteur(
        p.x,
        p.y,
        b.terrain.hauteur(p.x, p.y) + (p.type === 1 ? 7 : 11),
        POSITION.vue[p.type],
        POSITION.vue[p.type],
      );
  });
  for (let i = eux; i < eux + b.parCamp; i++) {
    if (b.etat[i] === ETAT.mort) {
      b.vu[i] = 0;
      continue;
    }
    b.vu[i] = b.vuJusqua[i] > b.tick || b.estVu(i, v.voit(b.x[i], b.y[i])) ? 1 : 0;
  }
  for (const t of b.terrain.tranchees.values()) {
    if (t.camp === c || t.depart) continue;
    t.ech.forEach(([x, y], i) => {
      if (t.prof[i] > t.connu[c][i] && v.voit(x, y)) {
        t.connu[c][i] = t.prof[i];
        t.change = true;
      }
    });
  }
  for (const m of b.mines)
    if (m.camp !== c && !m.reperee)
      for (let i = a; i < a + b.parCamp; i++) {
        if (
          b.etat[i] === ETAT.mort ||
          Math.abs(b.x[i] - m.x) > PIEGER.detecte ||
          Math.hypot(b.x[i] - m.x, b.y[i] - m.y) > PIEGER.detecte
        )
          continue;
        if ((b.mission[i] && b.mission[i].furtif) || !b.bouge[i]) {
          m.reperee = true;
          break;
        }
      }
}
