// Une mission : un groupe et ses étapes. Chaque étape s'applique à n'importe quel nombre de soldats, de 1 à tous.

import { COUPER, ETAT, PIEGER, SOLDAT_FURTIF } from '../commun/regles.js';
import {
  commun,
  formation,
  garnir,
  grappe,
  occuperTranchee,
  parDistance,
  presTranchee,
  repartirPiocheurs,
} from './placement.js';
import { avancerTaches, distribuer } from './taches.js';

export const versTranchee = (t) => ({
  type: 'creuser',
  x: t.ech[t.ech.length - 1][0],
  y: t.ech[t.ech.length - 1][1],
  tranchee: t,
});

/** La prochaine tranchée du même ordre pour une équipe qui a fini : d'abord celles où personne n'est, puis la plus proche. */
function resteACreuser(b, m, finie) {
  const i = [...m.membres][0];
  if (i === undefined) return null;
  const prises = new Set([...b.missions.values()].filter((o) => o !== m).map((o) => o.tranchee));
  let r = null,
    dr = Infinity;
  for (const t of m.ensemble)
    if (t !== finie && t.prevue) {
      const d = Math.hypot(b.x[i] - t.ech[0][0], b.y[i] - t.ech[0][1]) + (prises.has(t) ? 1e6 : 0);
      if (d < dr) {
        dr = d;
        r = t;
      }
    }
  return r;
}

export function creerMission(b, camp, soldats, etapes) {
  for (const i of soldats) quitterMission(b, i);
  const m = {
    id: b.prochaineMission++,
    camp,
    etapes,
    courant: 0,
    membres: new Set(soldats),
    depuis: b.temps,
    change: true,
  };
  for (const i of soldats) b.mission[i] = m;
  b.missions.set(m.id, m);
  return m;
}

export function ajouterEtape(b, camp, soldats, etape) {
  const par = new Map();
  for (const i of soldats) {
    const m = b.mission[i];
    if (!par.has(m)) par.set(m, []);
    par.get(m).push(i);
  }
  if (par.size === 1) {
    const m = b.mission[soldats[0]];
    if (m && m.membres.size === soldats.length) {
      m.etapes.push(etape);
      m.change = true;
      return;
    }
  }
  // La sélection mélange plusieurs groupes : chacun finit ce qu'il fait, puis suit la nouvelle étape.
  for (const [m, l] of par) {
    if (!m) {
      commencer(b, creerMission(b, camp, l, [etape]));
      continue;
    }
    if (m.membres.size === l.length) {
      m.etapes.push(etape);
      m.change = true;
      continue;
    }
    const n = {
      ...m,
      id: b.prochaineMission++,
      etapes: [...m.etapes, etape],
      membres: new Set(l),
      breches: [],
      change: true,
      placer: true,
    };
    for (const i of l) {
      m.membres.delete(i);
      b.mission[i] = n;
    }
    m.change = true;
    b.missions.set(n.id, n);
  }
}

export function quitterMission(b, i) {
  const m = b.mission[i];
  if (!m) return;
  m.membres.delete(i);
  m.change = true;
  b.mission[i] = null;
  b.fini[i] = 0;
  if (!m.membres.size) dissoudre(b, m);
}

function dissoudre(b, m) {
  b.missions.delete(m.id);
  (b.missionsFinies ||= []).push(m);
  const autres = [...b.missions.values()];
  for (const t of new Set([...m.etapes.map((e) => e.tranchee), ...(m.ensemble || [])]))
    if (
      t &&
      t.prevue &&
      !autres.some((a) => (a.ensemble && a.ensemble.includes(t)) || a.etapes.some((o) => o.tranchee === t))
    ) {
      t.prevue = false;
      t.change = true;
    }
}

// --- déroulement --------------------------------------------------------------------------------

export function commencer(b, m) {
  const e = m.etapes[m.courant],
    l = [...m.membres];
  m.depuis = b.temps;
  m.change = m.placer = true;
  m.tranchee = null;
  m.taches = null;
  m.poste = null;
  m.disposition = null; // la forme de la troupe à l'arrivée, si elle va en terrain libre
  m.furtif = l.length <= SOLDAT_FURTIF;
  m.seul = l.length <= 2;
  m.point = { x: e.x, y: e.y };
  for (const i of l) {
    b.fini[i] = 0;
    b.liberer(i);
    b.minuterie[i] = 0;
  }
  COMMENCER[e.type](b, m, e, l);
}

const COMMENCER = {
  aller(b, m, e, l) {
    for (const i of l) b.etat[i] = ETAT.marche;
    const reste = b.terrain.profondeur(e.x, e.y) > 0.6 || presTranchee(b, e) ? occuperTranchee(b, l, e, 'aller') : l;
    // Un abri libre tout près de sa place ? Il est réservé dès maintenant : le joueur voit ainsi où chacun finira.
    const P = b.places,
      vers = commun(l, e);
    m.disposition = formation(b, reste, e, 'aller', (i, x, y) => {
      const k = P.meilleure(x, y, 4, (p, d) => d - P.valeur[p] * 2);
      if (k >= 0) {
        b.occuper(i, k);
        x = P.x[k];
        y = P.y[k];
      }
      b.versPoint(i, x, y, true, false, vers);
    });
  },
  attaquer(b, m, e, l) {
    for (const i of l) b.etat[i] = ETAT.assaut;
    if (m.seul) for (const i of l) b.versPoint(i, e.x + (b.alea() - 0.5) * 3, e.y + (b.alea() - 0.5) * 3, true);
    else m.disposition = formation(b, l, e, 'attaquer', (i, x, y) => b.versPoint(i, x, y));
  },
  cacher(b, m, e, l) {
    // chacun trouve son propre abri
    const P = b.places,
      rayon = Math.max(28, 12 + Math.sqrt(l.length) * 7);
    for (const i of parDistance(b, l, e)) {
      b.etat[i] = ETAT.cache;
      const k = P.meilleure(
        e.x,
        e.y,
        rayon,
        (p, d) => d + Math.hypot(P.x[p] - b.x[i], P.y[p] - b.y[i]) * 0.5 - P.valeur[p] * 14,
      );
      if (k >= 0) {
        b.occuper(i, k);
        b.versPoint(i, P.x[k], P.y[k], true, false, commun(l, e));
      } else
        b.versPoint(i, e.x + (b.alea() - 0.5) * rayon, e.y + (b.alea() - 0.5) * rayon * 0.6, true, false, commun(l, e));
    }
  },
  creuser(b, m, e, l) {
    m.tranchee = e.tranchee;
    for (const i of l) {
      b.etat[i] = ETAT.creuse;
      b.arrive[i] = 1;
    }
    repartirPiocheurs(b, m);
  },
  pieger(b, m, e, l) {
    const points = grappe(e, Math.min(PIEGER.max, l.length), PIEGER.ecart).filter(
      ([x, y]) => !b.mines.some((q) => q.camp === m.camp && Math.hypot(q.x - x, q.y - y) < 1.5),
    );
    m.taches = points.map(([x, y]) => ({ genre: 'mine', x, y }));
    distribuer(b, m, l);
  },
  couper(b, m, e, l) {
    m.taches = b.terrain.barbeles
      .map((f, n) => ({ genre: 'fil', n, x: f.x, y: f.y, coupe: f.coupe }))
      .filter((f) => !f.coupe && Math.hypot(f.x - e.x, f.y - e.y) < COUPER.rayon);
    for (const q of b.mines)
      if (q.camp !== m.camp && q.reperee && Math.hypot(q.x - e.x, q.y - e.y) < COUPER.rayon + 2)
        m.taches.push({ genre: 'deminer', id: q.id, x: q.x, y: q.y });
    distribuer(b, m, l);
  },
};

/** Passe à l'étape suivante, ou rend leur liberté aux soldats, qui s'abritent tout près. */
export function terminerEtape(b, m) {
  const e = m.etapes[m.courant];
  m.courant++;
  const suivante = m.ensemble && m.ensemble.includes(e.tranchee) && resteACreuser(b, m, e.tranchee);
  if (suivante) m.etapes.splice(m.courant, 0, versTranchee(suivante));
  if (m.courant < m.etapes.length) {
    return commencer(b, m);
  }
  const l = [...m.membres];
  if (e.type === 'creuser') garnir(b, l, m.sienne || e.tranchee, m.camp);
  for (const i of l) {
    b.mission[i] = null;
    b.fini[i] = 0;
    if (b.etat[i] === ETAT.cache) continue;
    const assaut = b.etat[i] === ETAT.assaut;
    b.etat[i] = ETAT.repos;
    b.minuterie[i] = 0;
    if (b.place[i] < 0 && e.type !== 'aller') b.prendrePlace(i, assaut || e.type === 'creuser' ? 11 : 4, true);
  }
  m.membres.clear();
  dissoudre(b, m);
}

/** Une seule alerte par chantier, quand sa dernière tranchée est finie. */
function annoncerChantier(b, camp, { tranchee, x, y }) {
  const l = [...b.terrain.tranchees.values()].filter((t) => t.chantier === tranchee.chantier);
  if (l.some((t) => t.prevue)) return;
  b.alerter(
    camp,
    'creuse' + tranchee.chantier,
    l.length > 1 ? 'Les tranchées sont finies' : 'La tranchée est finie',
    x,
    y,
  );
}

export function suivreMissions(b) {
  for (const m of [...b.missions.values()]) {
    const e = m.etapes[m.courant];
    let prets = 0,
      fini;
    if (m.taches) avancerTaches(b, m);
    if (m.tranchee) {
      fini = repartirPiocheurs(b, m);
    } else {
      for (const i of m.membres) if (b.fini[i]) prets++;
      const p = prets / m.membres.size,
        t = b.temps - m.depuis,
        suite = m.courant < m.etapes.length - 1;
      fini = p === 1 || t > 240 || (suite && ((p >= 0.8 && t > 4) || (p >= 0.5 && t > 90)));
    }
    if (!fini) continue;
    if (e.type === 'creuser') annoncerChantier(b, m.camp, e);
    terminerEtape(b, m);
  }
}
