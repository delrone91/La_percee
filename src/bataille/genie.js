// Le travail du sol : les tranchées qui avancent, les mines qui sautent.

import { CREUSER, DT, ETAT, PIEGER, STRESS } from '../commun/regles.js';

// --- creuser ---------------------------------------------------------------------------------

/** Chaque piocheur à son poste fait avancer sa tranchée ; deux fois par seconde, le terrain change pour de bon. */
export function creuser(b) {
  for (const m of b.missions.values()) {
    const t = m.tranchee;
    if (!t || !t.prevue) continue;
    let force = 0;
    for (const i of m.membres)
      if (b.etat[i] === ETAT.creuse && m.poste && m.poste.has(i)) {
        const k = m.poste.get(i),
          [x, y] = t.ech[k];
        if (Math.hypot(b.x[i] - x, b.y[i] - y) < 2.2) (piocher(b, t, k, CREUSER * DT), force++);
      }
    m.force = force;
  }
  if (b.tick % 5 !== 3) return;
  for (const t of b.terrain.tranchees.values()) {
    if (!t.sale) continue;
    t.sale = false;
    const prof = Uint8Array.from(t.travail, (v) => Math.round(v * 255)),
      r = b.terrain.creuser(t.id, prof);
    if (r) {
      for (const n of b.terrain.filsDeterres(r)) b.terrain.couper(n);
      b.chemins.actualiser(r[0] - 4, r[1] - 4, r[2] + 4, r[3] + 4);
    } // creuser sous des barbelés les emporte
    t.connu[t.camp] = t.prof;
    t.change = true;
    t.travail.forEach((v, i) => {
      if (v >= 0.6 && !t.aPlace[i]) {
        t.aPlace[i] = 1;
        b.places.tranchee(t, i);
      }
    });
  }
}

/** Le travail d'un homme au point k ; le surplus va aux points voisins. */
function piocher(b, t, k, travail) {
  for (let e = 0; e < t.ech.length && travail > 1e-6; e++) {
    // le surplus va au point voisin
    for (const j of e ? [k + e, k - e] : [k]) {
      if (j < 0 || j >= t.ech.length || t.travail[j] >= 1) continue;
      const f = Math.min(travail, 1 - t.travail[j]);
      t.travail[j] += f;
      travail -= f;
      t.sale = true;
      b.creuse[t.camp] += f;
      if (travail <= 1e-6) return;
    }
  }
}

// --- mines -----------------------------------------------------------------------------------

export function poserMine(b, camp, x, y) {
  b.mines.push({ id: b.prochaineMine++, camp, x, y, reperee: false });
  b.minesChangent = true;
}

/** Une mine saute dès qu'un ennemi marche dessus. Elle blesse tout le monde autour, sans distinction. */
export function surveillerMines(b) {
  if (!b.mines.length) return;
  b.mines = b.mines.filter((m) => {
    let boum = false;
    b.voisins(m.x, m.y, PIEGER.declenche, (i) => {
      if (b.camp(i) !== m.camp) boum = true;
    });
    if (!boum) return true;
    b.minesChangent = true;
    b.evenements.push({ e: 'mine', x: m.x, y: m.y });
    const touches = [];
    b.voisins(m.x, m.y, PIEGER.rayon, (i, d) => touches.push([i, d]));
    for (const [i, d] of touches) b.blesser(i, PIEGER.degats * (1 - d / (PIEGER.rayon * 1.25)));
    b.voisins(m.x, m.y, PIEGER.peur, (i) => {
      b.stress[i] = Math.min(STRESS.max, b.stress[i] + STRESS.mine);
    });
    b.alerter(m.camp, 'mine', 'Une mine a sauté', m.x, m.y);
    return false;
  });
}
