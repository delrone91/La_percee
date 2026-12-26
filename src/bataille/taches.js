// Mines et barbelés : une tâche par homme, et la suivante dès qu'il a fini.

import { COUPER, ETAT, PIEGER } from '../commun/regles.js';
import { poserMine } from './genie.js';

export function distribuer(b, m, l) {
  for (const i of l) {
    b.etat[i] = ETAT.genie;
    b.arrive[i] = 1;
    b.minuterie[i] = 0;
    prendreTache(b, m, i);
  }
}

function prendreTache(b, m, i) {
  let q = null,
    dm = Infinity;
  for (const t of m.taches)
    if (t.par === undefined && !t.faite && !(t.genre === 'mine' && !b.stock[i])) {
      const d = Math.hypot(t.x - b.x[i], t.y - b.y[i]);
      if (d < dm) {
        dm = d;
        q = t;
      }
    }
  if (!q) {
    b.fini[i] = 1;
    b.etat[i] = ETAT.marche;
    if (b.arrive[i]) b.versPoint(i, b.x[i], b.y[i]);
    return;
  }
  q.par = i;
  b.minuterie[i] = q.genre === 'mine' ? PIEGER.duree : COUPER.duree;
  const d = Math.hypot(b.x[i] - q.x, b.y[i] - q.y) || 1,
    recul = q.genre === 'deminer' ? Math.min(1, (PIEGER.declenche + 0.7) / d) : 0; // on ne marche pas sur la mine
  b.versPoint(i, q.x + (b.x[i] - q.x) * recul, q.y + (b.y[i] - q.y) * recul, m.furtif);
}

export function avancerTaches(b, m) {
  for (const t of m.taches) if (t.par !== undefined && !m.membres.has(t.par)) t.par = undefined; // l'homme est tombé
  for (const i of m.membres) {
    if (b.fini[i]) {
      if (m.taches.some((t) => !t.faite && t.par === undefined && (t.genre !== 'mine' || b.stock[i]))) {
        b.fini[i] = 0;
        b.etat[i] = ETAT.genie;
        prendreTache(b, m, i);
      }
      continue;
    }
    const t = m.taches.find((q) => q.par === i);
    if (!t) {
      prendreTache(b, m, i);
      continue;
    }
    if (!b.arrive[i] || b.minuterie[i] > 0) continue;
    t.faite = true;
    t.par = undefined;
    if (t.genre === 'mine') {
      b.stock[i]--;
      poserMine(b, m.camp, t.x, t.y);
    } else if (t.genre === 'fil') b.ouvrir(t.n);
    else {
      b.mines = b.mines.filter((q) => q.id !== t.id);
      b.minesChangent = true;
      b.evenements.push({ e: 'demine', x: t.x, y: t.y });
    }
    prendreTache(b, m, i);
  }
}
