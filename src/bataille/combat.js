// Ce que fait chaque soldat : ses réflexes et son tir. Sous le feu, on se baisse et on vise moins bien
// (`stress`), mais on obéit toujours. Seuls des isolés, à découvert, courent se mettre à l'abri.

import { ETAT } from './bataille.js';
import { ligneDeTir } from './vision.js';
import { quitterMission } from './missions.js';
import { franchir } from './franchir.js';
import * as R from '../commun/regles.js';

const { POSE, STRESS, PEUR, TIR, ABRI, MELEE, VITESSE, DT } = R;

export function penser(b, i) {
  const c = b.camp(i), abri = b.terrain.abri(b.x[i], b.y[i]);
  b.stress[i] = Math.max(0, b.stress[i] - STRESS.baisse * DT * (abri > 0.5 ? 1.4 : 1));
  b.calme[i] += DT; b.recharge[i] -= DT;
  if (b.elan[i] > 0) b.elan[i] -= DT;

  if ((b.tick + i) % 5 === 3 && isole(b, i, c, abri)) fuir(b, i, c);
  if ((b.tick + i) % 5 === 0) viser(b, i, c);
  if (corpsACorps(b, i, c)) return;

  switch (b.etat[i]) {
    case ETAT.repos: return auRepos(b, i, abri);
    case ETAT.marche: return enMarche(b, i, abri);
    case ETAT.assaut: return aLAssaut(b, i, abri);
    case ETAT.cache: return seCache(b, i);
    case ETAT.creuse: return creuse(b, i);
    case ETAT.genie: return genie(b, i);
    case ETAT.fuite: return enFuite(b, i);
  }
}

// --- la peur des isolés ---------------------------------------------------------------------

/** Trois hommes ou moins, à découvert, sous un feu nourri. */
function isole(b, i, c, abri) {
  if (b.etat[i] === ETAT.fuite || b.stress[i] < STRESS.plie || abri > 0.5) return false;
  let n = 0; b.voisins(b.x[i], b.y[i], PEUR.rayon, (k) => { if (b.camp(k) === c) n++; }); return n <= PEUR.groupe;
}
/** Il court vers l'abri le plus proche, plutôt en arrière et plutôt une tranchée. */
function fuir(b, i, c) {
  quitterMission(b, i); b.liberer(i); b.etat[i] = ETAT.fuite; b.cible[i] = -1; const a = b.avant(c), x = b.x[i], y = b.y[i], P = b.places, k = P.meilleure(x, y, 80, (p, d) => d + (P.genre[p] === 'tranchee' ? 0 : 14) + Math.max(0, (P.y[p] - y) * a) * 3);
  if (k >= 0) { b.occuper(i, k); b.versPoint(i, P.x[k], P.y[k]); } else b.versPoint(i, x, y - a * 40); b.alerter(c, 'isoles', 'Des hommes isolés se replient', x, y);
}
/** Arrivé et calmé, il attend de nouveaux ordres. */
function enFuite(b, i) {
  if (!b.arrive[i]) { b.marcher(i, VITESSE.fuite); b.pose[i] = POSE.course; return; }
  b.pose[i] = POSE.accroupi; if (b.stress[i] < PEUR.calme) b.etat[i] = ETAT.repos;
}

// --- réflexes et ordres ------------------------------------------------------------------

function auRepos(b, i, abri) {
  const inquiet = b.stress[i] > 25;
  if (!b.arrive[i]) { b.marcher(i, VITESSE.abri * (inquiet ? 0.7 : 1)); b.pose[i] = inquiet ? POSE.furtif : POSE.marche; return; }
  if (inquiet && abri < 0.5 && b.place[i] < 0 && (b.tick + i) % 10 === 0 && b.prendrePlace(i, 9, true)) return;
  tenir(b, i, b.stress[i] > STRESS.plie || (abri < 0.5 && (inquiet || b.cible[i] >= 0)));
}

/** Sur place : on tire si on voit quelqu'un. */
function tenir(b, i, bas, precision = 1) {
  const c = b.cible[i];
  if (c < 0) { b.pose[i] = bas ? POSE.accroupi : POSE.debout; return; }
  b.pose[i] = bas ? POSE.viseBas : POSE.vise; b.tourner(i, b.x[c], b.y[c]);
  if (b.recharge[i] <= 0) tirer(b, i, c, precision);
}

function enMarche(b, i) {
  const m = b.mission[i], furtif = m && m.furtif;
  if (b.arrive[i]) { b.fini[i] = 1; tenir(b, i, furtif || b.stress[i] > 25); return; }
  if (franchir(b, i)) return;
  b.marcher(i, furtif ? VITESSE.furtif : VITESSE.aller);
  b.pose[i] = furtif ? POSE.furtif : POSE.marche;
}

function aLAssaut(b, i, abri) {
  const m = b.mission[i], seul = m && m.seul, c = b.cible[i];
  if (seul) {                                             // un tireur vise une cible, il ne charge pas
    if (c >= 0 && Math.hypot(b.x[c] - b.x[i], b.y[c] - b.y[i]) < 66) { b.fini[i] = 1; return tenir(b, i, true, TIR.isole); }
    if (b.arrive[i]) { b.fini[i] = 1; return tenir(b, i, true, TIR.isole); }
    b.marcher(i, VITESSE.furtif * 1.15); b.pose[i] = POSE.furtif; return;
  }
  const proie = b.minuterie[i] | 0;                       // l'ennemi le plus proche, choisi dans viser()
  if (proie > 0 && b.vivant(proie - 1)) {
    const k = proie - 1; b.marcher(i, VITESSE.attaquer * 1.08, b.x[k], b.y[k]); b.pose[i] = POSE.course; b.elan[i] = 1.5; return;
  }
  if (b.arrive[i]) { b.fini[i] = 1; return tenir(b, i, b.stress[i] > 40); }
  if (franchir(b, i)) return;
  b.marcher(i, VITESSE.attaquer); b.elan[i] = 1.5; b.pose[i] = POSE.course;
  if (c >= 0 && b.recharge[i] <= 0 && Math.hypot(b.x[c] - b.x[i], b.y[c] - b.y[i]) < 45) tirer(b, i, c, TIR.enMarche);
}

function seCache(b, i) {
  if (franchir(b, i)) return;
  if (!b.arrive[i]) { b.marcher(i, VITESSE.abri); b.pose[i] = b.stress[i] > 20 ? POSE.furtif : POSE.marche; return; }
  b.fini[i] = 1; const c = b.cible[i];
  if (c >= 0 && Math.hypot(b.x[c] - b.x[i], b.y[c] - b.y[i]) < 18) return tenir(b, i, false);      // embuscade
  b.pose[i] = POSE.accroupi;
}

function creuse(b, i) {                                   // ceux qui creusent ne tirent pas
  if (!b.arrive[i]) { b.marcher(i, VITESSE.aller); b.pose[i] = POSE.marche; return; }
  b.pose[i] = POSE.creuse;
}

function genie(b, i) {
  if (!b.arrive[i]) { const f = b.mission[i] && b.mission[i].furtif; b.marcher(i, f ? VITESSE.furtif : VITESSE.aller); b.pose[i] = f ? POSE.furtif : POSE.marche; return; }
  b.pose[i] = POSE.genou;
  b.minuterie[i] -= DT;
}

// --- tir -------------------------------------------------------------------------------------

/** Choisit une cible visible, à portée, que rien ne masque. */
function viser(b, i, c) {
  const x = b.x[i], y = b.y[i], d0 = b.debut(1 - c), fin = d0 + b.parCamp, assaut = b.etat[i] === ETAT.assaut && !(b.mission[i] && b.mission[i].seul);
  if (b.etat[i] !== ETAT.genie) b.minuterie[i] = 0;
  b.cible[i] = -1;
  if (b.etat[i] === ETAT.creuse || b.etat[i] === ETAT.fuite || b.etat[i] === ETAT.genie) return;
  let a1 = -1, a2 = -1, a3 = -1, n1 = Infinity, n2 = Infinity, n3 = Infinity, proie = -1, derriere = -1, dp = assaut && b.arrive[i] ? 24 : 13;
  const p = b.mission[i] && b.mission[i].seul ? b.mission[i].point : null;
  for (let k = d0; k < fin; k++) {
    if (!b.vu[k]) continue;
    const dx = b.x[k] - x, dy = b.y[k] - y;
    if (dx > TIR.portee || dx < -TIR.portee || dy > TIR.portee || dy < -TIR.portee) continue;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > TIR.portee) continue;
    if (d < dp) { if (assaut && b.chemins.mure(x, y, b.x[k], b.y[k])) { if (derriere < 0) derriere = k; } else { dp = d; proie = k; } }
    const note = p ? Math.hypot(b.x[k] - p.x, b.y[k] - p.y) + d * 0.1 : d + (b.terrain.profondeur(b.x[k], b.y[k]) > 0.7 ? 14 : 0) + ((k * 7 + i * 13) % 11);
    if (note < n1) { n3 = n2; a3 = a2; n2 = n1; a2 = a1; n1 = note; a1 = k; } else if (note < n2) { n3 = n2; a3 = a2; n2 = note; a2 = k; } else if (note < n3) { n3 = note; a3 = k; }
  }
  if (assaut && proie >= 0) b.minuterie[i] = proie + 1;
  else if (assaut && derriere >= 0 && b.arrive[i]) b.versPoint(i, b.x[derriere], b.y[derriere]);      // il est derrière un mur : on fait le tour
  if (a1 < 0) return;
  const z = b.haut(i);
  for (const k of [a1, a2, a3]) if (k >= 0 && ligneDeTir(b.terrain, x, y, z, b.x[k], b.y[k], b.haut(k))) { b.cible[i] = k; return; }
}

export function chanceDeToucher(b, i, k, precision = 1) {
  const d = Math.hypot(b.x[k] - b.x[i], b.y[k] - b.y[i]), abri = b.terrain.abri(b.x[k], b.y[k]);
  const dessus = b.terrain.hauteur(b.x[i], b.y[i]) - b.terrain.hauteur(b.x[k], b.y[k]) > 3 ? 0.75 : 1;
  const loin = Math.min(1, Math.max(0, (d - ABRI.de) / (ABRI.a - ABRI.de))), garde = (v) => 1 - (1 - v) * loin;      // de près, ni l'abri ni la course ne protègent
  let p = (TIR.base * Math.exp(-d / TIR.chute) + TIR.plancher) * precision * (1 - abri * ABRI.protege * dessus * loin);
  if (b.etat[k] === ETAT.cache && b.arrive[k]) p *= garde(ABRI.cache);
  else if (abri < 0.5 && [POSE.accroupi, POSE.viseBas, POSE.furtif, POSE.genou].includes(b.pose[k])) p *= ABRI.accroupi;
  if (b.bouge[k]) p *= garde(ABRI.enMouvement);
  return p * (1 - b.stress[i] / 170);
}

function tirer(b, i, k, precision) {
  const c = b.camp(i), touche = b.alea() < chanceDeToucher(b, i, k, precision);
  b.recharge[i] = TIR.cadence[0] + b.alea() * (TIR.cadence[1] - TIR.cadence[0]); b.aTire[i] = b.tick;
  const ecart = touche ? 0 : 1 + b.alea() * 2, a = b.alea() * 6.28, x1 = b.x[k] + Math.cos(a) * ecart, y1 = b.y[k] + Math.sin(a) * ecart;
  b.evenements.push({ e: 'tir', i, k, x0: b.x[i], y0: b.y[i], x1, y1, touche });
  if (Math.hypot(b.x[k] - b.x[i], b.y[k] - b.y[i]) < R.VUE.tireur) b.vuJusqua[i] = b.tick + 20;      // la lueur trahit le tireur
  b.voisins(b.x[k], b.y[k], 3, (v) => { if (b.camp(v) !== c) { b.stress[v] = Math.min(100, b.stress[v] + STRESS.coup * (v === k ? 1 : 0.6)); b.calme[v] = 0; } });
  if (touche) b.blesser(k, TIR.degats[0] + b.alea() * (TIR.degats[1] - TIR.degats[0]));
  if (!touche || b.vivant(k)) b.alerter(1 - c, 'feu' + ((b.x[k] / 60) | 0), 'Tes soldats sont sous le feu', b.x[k], b.y[k]);
}

// --- corps à corps ------------------------------------------------------------------------------

function corpsACorps(b, i, c) {
  if (b.etat[i] === ETAT.fuite) return false;
  let k = -1, m = MELEE.portee;
  b.voisins(b.x[i], b.y[i], MELEE.portee, (j, d) => { if (b.camp(j) !== c && d < m && !b.chemins.mure(b.x[i], b.y[i], b.x[j], b.y[j])) { m = d; k = j; } });
  if (k < 0) return false;
  b.pose[i] = POSE.melee; b.tourner(i, b.x[k], b.y[k]);
  if (b.recharge[i] > MELEE.cadence) b.recharge[i] = MELEE.cadence * b.alea();
  if (b.recharge[i] > 0) return true;
  b.recharge[i] = MELEE.cadence * (0.8 + b.alea() * 0.4);
  const p = MELEE.base * (b.etat[k] === ETAT.creuse ? 1.4 : 1);
  b.evenements.push({ e: 'melee', i, x: b.x[i], y: b.y[i] }); b.vuJusqua[i] = b.vuJusqua[k] = b.tick + 15; b.vu[k] = 1;
  if (b.alea() < p) b.blesser(k, 60 + b.alea() * 60);
  b.alerter(1 - c, 'melee' + ((b.x[k] / 60) | 0), 'Corps à corps dans tes rangs', b.x[k], b.y[k]);
  return true;
}
