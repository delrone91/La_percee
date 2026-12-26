// Le tir : choisir une cible, juger ses chances, faire feu.

import { ABRI, A_COUVERT, CHARGE, ETAT, POSE, PROFOND, STRESS, TIR, VUE } from '../commun/regles.js';
import { ligneDeTir } from './vision.js';

/** Choisit une cible visible, à portée, que rien ne masque. */
export function viser(b, i, c) {
  const x = b.x[i],
    y = b.y[i],
    d0 = b.debut(1 - c),
    fin = d0 + b.parCamp,
    assaut = b.etat[i] === ETAT.assaut && !(b.mission[i] && b.mission[i].seul);
  if (b.etat[i] !== ETAT.genie) b.minuterie[i] = 0;
  b.cible[i] = -1;
  if (b.etat[i] === ETAT.creuse || b.etat[i] === ETAT.fuite || b.etat[i] === ETAT.genie) return;
  let a1 = -1,
    a2 = -1,
    a3 = -1,
    n1 = Infinity,
    n2 = Infinity,
    n3 = Infinity,
    proie = -1,
    derriere = -1,
    dp = assaut && b.arrive[i] ? CHARGE.arrive : CHARGE.flair;
  const p = b.mission[i] && b.mission[i].seul ? b.mission[i].point : null;
  for (let k = d0; k < fin; k++) {
    if (!b.vu[k]) continue;
    const dx = b.x[k] - x,
      dy = b.y[k] - y;
    if (dx > TIR.portee || dx < -TIR.portee || dy > TIR.portee || dy < -TIR.portee) continue;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > TIR.portee) continue;
    if (d < dp) {
      if (assaut && b.chemins.mure(x, y, b.x[k], b.y[k])) {
        if (derriere < 0) derriere = k;
      } else {
        dp = d;
        proie = k;
      }
    }
    const note = p
      ? Math.hypot(b.x[k] - p.x, b.y[k] - p.y) + d * 0.1
      : d + (b.terrain.profondeur(b.x[k], b.y[k]) > PROFOND.tete ? TIR.couvert : 0) + ((k * 7 + i * 13) % 11);
    if (note < n1) {
      n3 = n2;
      a3 = a2;
      n2 = n1;
      a2 = a1;
      n1 = note;
      a1 = k;
    } else if (note < n2) {
      n3 = n2;
      a3 = a2;
      n2 = note;
      a2 = k;
    } else if (note < n3) {
      n3 = note;
      a3 = k;
    }
  }
  if (assaut && proie >= 0) b.minuterie[i] = proie + 1;
  else if (assaut && derriere >= 0 && b.arrive[i]) b.versPoint(i, b.x[derriere], b.y[derriere]); // il est derrière un mur : on fait le tour
  if (a1 < 0) return;
  const z = b.haut(i);
  for (const k of [a1, a2, a3])
    if (k >= 0 && ligneDeTir(b.terrain, x, y, z, b.x[k], b.y[k], b.haut(k))) {
      b.cible[i] = k;
      return;
    }
}

/** La chance qu'une balle de i touche k. L'abri protège de loin, et plus du tout de près. */
export function chanceDeToucher(b, i, k, precision = 1) {
  const d = Math.hypot(b.x[k] - b.x[i], b.y[k] - b.y[i]),
    abri = b.terrain.abri(b.x[k], b.y[k]);
  const dessus = b.terrain.hauteur(b.x[i], b.y[i]) - b.terrain.hauteur(b.x[k], b.y[k]) > 3 ? 0.75 : 1;
  const loin = Math.min(1, Math.max(0, (d - ABRI.de) / (ABRI.a - ABRI.de))),
    garde = (v) => 1 - (1 - v) * loin; // de près, ni l'abri ni la course ne protègent
  let p = (TIR.base * Math.exp(-d / TIR.chute) + TIR.plancher) * precision * (1 - abri * ABRI.protege * dessus * loin);
  if (b.etat[k] === ETAT.cache && b.arrive[k]) p *= garde(ABRI.cache);
  else if (abri < A_COUVERT && [POSE.accroupi, POSE.viseBas, POSE.furtif, POSE.genou].includes(b.pose[k]))
    p *= ABRI.accroupi;
  if (b.bouge[k]) p *= garde(ABRI.enMouvement);
  return p * (1 - b.stress[i] / STRESS.gene);
}

export function tirer(b, i, k, precision) {
  const c = b.camp(i),
    touche = b.alea() < chanceDeToucher(b, i, k, precision);
  b.recharge[i] = TIR.cadence[0] + b.alea() * (TIR.cadence[1] - TIR.cadence[0]);
  b.aTire[i] = b.tick;
  const ecart = touche ? 0 : 1 + b.alea() * 2,
    a = b.alea() * 6.28,
    x1 = b.x[k] + Math.cos(a) * ecart,
    y1 = b.y[k] + Math.sin(a) * ecart;
  b.evenements.push({ e: 'tir', i, k, x0: b.x[i], y0: b.y[i], x1, y1, touche });
  if (Math.hypot(b.x[k] - b.x[i], b.y[k] - b.y[i]) < VUE.tireur) b.vuJusqua[i] = b.tick + 20; // la lueur trahit le tireur
  b.voisins(b.x[k], b.y[k], STRESS.rayon, (v) => {
    if (b.camp(v) !== c) {
      b.stress[v] = Math.min(STRESS.max, b.stress[v] + STRESS.coup * (v === k ? 1 : STRESS.voisin));
      b.calme[v] = 0;
    }
  });
  if (touche) b.blesser(k, TIR.degats[0] + b.alea() * (TIR.degats[1] - TIR.degats[0]));
  if (!touche || b.vivant(k))
    b.alerter(1 - c, 'feu' + ((b.x[k] / 60) | 0), 'Tes soldats sont sous le feu', b.x[k], b.y[k]);
}
