// Ce qu'on se dispute : les positions entre les lignes, les postes de commandement et le terrain.

import { HAUTEUR, LARGEUR, POSTES } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';
import { DT, ETAT, POSITION, POSTE } from '../commun/regles.js';

/** Combien d'hommes de chaque camp près d'un point, sans ceux qui fuient. */
function compter(b, x, y, r) {
  const n = [0, 0];
  b.voisins(x, y, r, (i) => {
    if (b.etat[i] !== ETAT.fuite) n[b.camp(i)]++;
  });
  return n;
}

/** Une position se prend et se perd peu à peu, selon qui est le plus fort dedans. */
export function disputerPositions(b) {
  b.positions.forEach((p) => {
    const n = compter(b, p.x, p.y, p.rayon),
      fort = n[0] >= n[1] ? 0 : 1,
      avant = p.tenu;
    p.presents = n;
    if (n[fort] >= POSITION.minimum && n[fort] >= n[1 - fort] * 1.5)
      p.progres = borner(p.progres + ((fort === 0 ? 1 : -1) * 0.5) / POSITION.prise, -1, 1);
    else if (n[0] + n[1] === 0)
      p.progres -= Math.sign(p.progres) * Math.min(Math.abs(p.progres), 0.5 / POSITION.abandon);
    if (p.progres >= 1) p.tenu = 0;
    else if (p.progres <= -1) p.tenu = 1;
    else if ((p.tenu === 0 && p.progres <= 0) || (p.tenu === 1 && p.progres >= 0)) p.tenu = -1;
    if (p.tenu === avant) return;
    if (p.tenu >= 0) b.alerter(p.tenu, 'prise' + p.nom, `${p.nom} : la position est à toi`, p.x, p.y);
    if (avant >= 0) b.alerter(avant, 'perte' + p.nom, `${p.nom} : la position est perdue`, p.x, p.y);
  });
  for (const c of [0, 1]) {
    const p = POSTES[c],
      pres = compter(b, p.x, p.y, 26);
    if (pres[1 - c] > 0) b.alerter(c, 'poste', 'Ton poste est menacé', p.x, p.y);
  }
}

/** Tenir le poste ennemi assez longtemps donne la victoire. */
export function disputerPostes(b) {
  for (const c of [0, 1]) {
    const p = POSTES[c],
      n = compter(b, p.x, p.y, POSTE.rayon),
      a = n[1 - c],
      d = n[c];
    if (a > 0 && a > d * 1.5) b.prise[c] += (DT * Math.min(a, POSTE.equipe)) / POSTE.equipe;
    else if (b.prise[c] > 0) b.prise[c] = Math.max(0, b.prise[c] - DT * (d > 0 ? 1 : 0.4));
    if (b.prise[c] < POSTE.prise) continue;
    b.prise[c] = POSTE.prise;
    if (!b.fin) return b.terminer(1 - c, 'poste');
  }
}

/** Part du terrain tenue par chaque camp, en pour cent : chaque carré revient au soldat le plus proche. */
export function terrainTenu(b) {
  let a = 0,
    total = 0;
  const v = [];
  for (let i = 0; i < b.n; i++) if (b.vivant(i)) v.push(i);
  for (let y = 5; y < HAUTEUR; y += 9)
    for (let x = 5; x < LARGEUR; x += 9) {
      let m = Infinity,
        c = 0;
      for (const i of v) {
        const dx = b.x[i] - x,
          dy = b.y[i] - y,
          d = dx * dx + dy * dy;
        if (d < m) {
          m = d;
          c = b.camp(i);
        }
      }
      total++;
      if (c === 0) a++;
    }
  return [(a / total) * 100, 100 - (a / total) * 100];
}

/** Quand une durée est fixée : celui qui tient le plus de terrain gagne, sinon celui à qui il reste le plus de monde. */
export function finDuTemps(b) {
  const t = terrainTenu(b),
    d = b.debout();
  b.terminer(Math.abs(t[0] - t[1]) > 0.5 ? (t[0] > t[1] ? 0 : 1) : d[0] >= d[1] ? 0 : 1, 'temps');
}
