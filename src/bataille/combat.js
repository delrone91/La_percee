// Ce que fait chaque soldat : ses réflexes et son tir. Sous le feu, on se baisse et on vise moins bien
// (`stress`), mais on obéit toujours. Seuls des isolés, à découvert, courent se mettre à l'abri.

import { quitterMission } from './missions.js';
import { franchir } from './franchir.js';
import { tirer, viser } from './tir.js';
import { A_COUVERT, DT, ETAT, MELEE, PEUR, POSE, STRESS, TIR, VITESSE } from '../commun/regles.js';

export function penser(b, i) {
  const c = b.camp(i),
    abri = b.terrain.abri(b.x[i], b.y[i]);
  b.stress[i] = Math.max(0, b.stress[i] - STRESS.baisse * DT * (abri > A_COUVERT ? STRESS.repos : 1));
  b.calme[i] += DT;
  b.recharge[i] -= DT;
  if (b.elan[i] > 0) b.elan[i] -= DT;

  if ((b.tick + i) % 5 === 3 && isole(b, i, c, abri)) fuir(b, i, c);
  if ((b.tick + i) % 5 === 0) viser(b, i, c);
  if (corpsACorps(b, i, c)) return;

  switch (b.etat[i]) {
    case ETAT.repos:
      return auRepos(b, i, abri);
    case ETAT.marche:
      return enMarche(b, i);
    case ETAT.assaut:
      return aLAssaut(b, i);
    case ETAT.cache:
      return seCache(b, i);
    case ETAT.creuse:
      return creuse(b, i);
    case ETAT.genie:
      return genie(b, i);
    case ETAT.fuite:
      return enFuite(b, i);
  }
}

// --- la peur des isolés ---------------------------------------------------------------------

/** Trois hommes ou moins, à découvert, sous un feu nourri. */
function isole(b, i, c, abri) {
  if (b.etat[i] === ETAT.fuite || b.stress[i] < STRESS.plie || abri > A_COUVERT) return false;
  let n = 0;
  b.voisins(b.x[i], b.y[i], PEUR.rayon, (k) => {
    if (b.camp(k) === c) n++;
  });
  return n <= PEUR.groupe;
}
/** Il court vers l'abri le plus proche, plutôt en arrière et plutôt une tranchée. */
function fuir(b, i, c) {
  quitterMission(b, i);
  b.liberer(i);
  b.etat[i] = ETAT.fuite;
  b.cible[i] = -1;
  const a = b.avant(c),
    x = b.x[i],
    y = b.y[i],
    P = b.places,
    k = P.meilleure(x, y, 80, (p, d) => d + (P.genre[p] === 'tranchee' ? 0 : 14) + Math.max(0, (P.y[p] - y) * a) * 3);
  if (k >= 0) {
    b.occuper(i, k);
    b.versPoint(i, P.x[k], P.y[k]);
  } else b.versPoint(i, x, y - a * 40);
  b.alerter(c, 'isoles', 'Des hommes isolés se replient', x, y);
}
/** Arrivé et calmé, il attend de nouveaux ordres. */
function enFuite(b, i) {
  if (!b.arrive[i]) {
    b.marcher(i, VITESSE.fuite);
    b.pose[i] = POSE.course;
    return;
  }
  b.pose[i] = POSE.accroupi;
  if (b.stress[i] < PEUR.calme) b.etat[i] = ETAT.repos;
}

// --- réflexes et ordres ------------------------------------------------------------------

function auRepos(b, i, abri) {
  const inquiet = b.stress[i] > STRESS.inquiet;
  if (!b.arrive[i]) {
    b.marcher(i, VITESSE.abri * (inquiet ? 0.7 : 1));
    b.pose[i] = inquiet ? POSE.furtif : POSE.marche;
    return;
  }
  if (inquiet && abri < A_COUVERT && b.place[i] < 0 && (b.tick + i) % 10 === 0 && b.prendrePlace(i, 9, true)) return;
  tenir(b, i, b.stress[i] > STRESS.plie || (abri < A_COUVERT && (inquiet || b.cible[i] >= 0)));
}

/** Sur place : on tire si on voit quelqu'un. */
function tenir(b, i, bas, precision = 1) {
  const c = b.cible[i];
  if (c < 0) {
    b.pose[i] = bas ? POSE.accroupi : POSE.debout;
    return;
  }
  b.pose[i] = bas ? POSE.viseBas : POSE.vise;
  b.tourner(i, b.x[c], b.y[c]);
  if (b.recharge[i] <= 0) tirer(b, i, c, precision);
}

function enMarche(b, i) {
  const m = b.mission[i],
    furtif = m && m.furtif;
  if (b.arrive[i]) {
    b.fini[i] = 1;
    tenir(b, i, furtif || b.stress[i] > STRESS.inquiet);
    return;
  }
  if (franchir(b, i)) return;
  b.marcher(i, furtif ? VITESSE.furtif : VITESSE.aller);
  b.pose[i] = furtif ? POSE.furtif : POSE.marche;
}

function aLAssaut(b, i) {
  const m = b.mission[i],
    seul = m && m.seul,
    c = b.cible[i];
  if (seul) {
    // un tireur vise une cible, il ne charge pas
    if (c >= 0 && Math.hypot(b.x[c] - b.x[i], b.y[c] - b.y[i]) < TIR.porteeIsole) {
      b.fini[i] = 1;
      return tenir(b, i, true, TIR.isole);
    }
    if (b.arrive[i]) {
      b.fini[i] = 1;
      return tenir(b, i, true, TIR.isole);
    }
    b.marcher(i, VITESSE.furtif * 1.15);
    b.pose[i] = POSE.furtif;
    return;
  }
  const proie = b.minuterie[i] | 0; // l'ennemi le plus proche, choisi dans viser()
  if (proie > 0 && b.vivant(proie - 1)) {
    const k = proie - 1;
    b.marcher(i, VITESSE.attaquer * 1.08, b.x[k], b.y[k]);
    b.pose[i] = POSE.course;
    b.elan[i] = 1.5;
    return;
  }
  if (b.arrive[i]) {
    b.fini[i] = 1;
    return tenir(b, i, b.stress[i] > STRESS.baisseEnAssaut);
  }
  if (franchir(b, i)) return;
  b.marcher(i, VITESSE.attaquer);
  b.elan[i] = 1.5;
  b.pose[i] = POSE.course;
  if (c >= 0 && b.recharge[i] <= 0 && Math.hypot(b.x[c] - b.x[i], b.y[c] - b.y[i]) < TIR.porteeEnMarche)
    tirer(b, i, c, TIR.enMarche);
}

function seCache(b, i) {
  if (franchir(b, i)) return;
  if (!b.arrive[i]) {
    b.marcher(i, VITESSE.abri);
    b.pose[i] = b.stress[i] > STRESS.rampe ? POSE.furtif : POSE.marche;
    return;
  }
  b.fini[i] = 1;
  const c = b.cible[i];
  if (c >= 0 && Math.hypot(b.x[c] - b.x[i], b.y[c] - b.y[i]) < TIR.embuscade) return tenir(b, i, false); // embuscade
  b.pose[i] = POSE.accroupi;
}

function creuse(b, i) {
  // ceux qui creusent ne tirent pas
  if (!b.arrive[i]) {
    b.marcher(i, VITESSE.aller);
    b.pose[i] = POSE.marche;
    return;
  }
  b.pose[i] = POSE.creuse;
}

function genie(b, i) {
  if (!b.arrive[i]) {
    const f = b.mission[i] && b.mission[i].furtif;
    b.marcher(i, f ? VITESSE.furtif : VITESSE.aller);
    b.pose[i] = f ? POSE.furtif : POSE.marche;
    return;
  }
  b.pose[i] = POSE.genou;
  b.minuterie[i] -= DT;
}

// --- corps à corps ------------------------------------------------------------------------------

function corpsACorps(b, i, c) {
  if (b.etat[i] === ETAT.fuite) return false;
  let k = -1,
    m = MELEE.portee;
  b.voisins(b.x[i], b.y[i], MELEE.portee, (j, d) => {
    if (b.camp(j) !== c && d < m && !b.chemins.mure(b.x[i], b.y[i], b.x[j], b.y[j])) {
      m = d;
      k = j;
    }
  });
  if (k < 0) return false;
  b.pose[i] = POSE.melee;
  b.tourner(i, b.x[k], b.y[k]);
  if (b.recharge[i] > MELEE.cadence) b.recharge[i] = MELEE.cadence * b.alea();
  if (b.recharge[i] > 0) return true;
  b.recharge[i] = MELEE.cadence * (0.8 + b.alea() * 0.4);
  const p = MELEE.base * (b.etat[k] === ETAT.creuse ? MELEE.piocheur : 1);
  b.evenements.push({ e: 'melee', i, x: b.x[i], y: b.y[i] });
  b.vuJusqua[i] = b.vuJusqua[k] = b.tick + 15;
  b.vu[k] = 1;
  if (b.alea() < p) b.blesser(k, MELEE.degats[0] + b.alea() * (MELEE.degats[1] - MELEE.degats[0]));
  b.alerter(1 - c, 'melee' + ((b.x[k] / 60) | 0), 'Corps à corps dans tes rangs', b.x[k], b.y[k]);
  return true;
}
