// La réception des ordres : tout ce que demande un joueur, ou l'IA, passe par ici et y est vérifié.

import { HAUTEUR, LARGEUR, echantillonner } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';
import { FORMES } from '../commun/formation.js';
import { ETAT, ORDRES, SOLDAT_FURTIF } from '../commun/regles.js';
import { ajouterEtape, commencer, creerMission, quitterMission, terminerEtape, versTranchee } from './missions.js';
import { repartirPiocheurs } from './placement.js';

const nombre = (v) => typeof v === 'number' && Number.isFinite(v);

/** Vérifie et applique un message : { type: 'ordre', ordre, soldats, x, y, suite }, où `suite` ajoute une étape à la fin.
    « creuser » demande en plus `trace`, `traces` pour plusieurs tranchées d'un coup, ou `rejoindre` pour aider à une
    tranchée déjà prévue. { type: 'annuler', tranchee } l'abandonne. Rejoindre et annuler valent pour tout le chantier :
    toutes les tranchées données par le même ordre.
    « aller » et « attaquer » acceptent `forme`, et { type: 'former', soldats, forme } en change en route.
    Renvoie { ok, tranchee, tranchees } ou { erreur }. */
export function recevoirOrdre(b, camp, msg) {
  if (msg && msg.type === 'former') return former(b, camp, msg);
  if (msg && msg.type === 'annuler') return annulerChantier(b, camp, msg.tranchee);
  if (!msg || msg.type !== 'ordre' || !ORDRES.includes(msg.ordre)) return { erreur: 'Ordre inconnu.' };
  if (!Array.isArray(msg.soldats) || !nombre(msg.x) || !nombre(msg.y)) return { erreur: 'Ordre incomplet.' };
  const soldats = disponibles(b, camp, msg.soldats);
  if (!soldats.length) return { erreur: 'Aucun soldat disponible.' };
  if (msg.ordre === 'creuser')
    return msg.rejoindre === undefined ? creuser(b, camp, soldats, msg) : rejoindre(b, camp, soldats, msg);
  donner(
    b,
    camp,
    soldats,
    {
      type: msg.ordre,
      x: borner(msg.x, 1, LARGEUR - 1),
      y: borner(msg.y, 1, HAUTEUR - 1),
      forme: lireForme(msg.forme),
    },
    msg.suite,
  );
  return { ok: true, tranchee: undefined };
}

/** Une forme reçue : { genre, angle, large }, ou null. Sans angle ni largeur, la bataille choisit. */
function lireForme(f) {
  if (!f || !FORMES.includes(f.genre)) return null;
  return {
    genre: f.genre,
    angle: nombre(f.angle) ? f.angle : null,
    large: nombre(f.large) ? borner(f.large, 0, LARGEUR) : null,
  };
}

/** Change la forme des groupes de ces soldats, sans changer où ils vont ni la suite de leurs ordres. */
function former(b, camp, msg) {
  const forme = lireForme(msg.forme);
  if (!forme || !Array.isArray(msg.soldats)) return { erreur: 'Forme inconnue.' };
  const groupes = new Set(disponibles(b, camp, msg.soldats).map((i) => b.mission[i]));
  let n = 0;
  for (const m of groupes) {
    if (!m || !m.disposition) continue;
    m.etapes[m.courant] = { ...m.etapes[m.courant], forme: { ...forme, angle: forme.angle ?? m.disposition.angle } };
    commencer(b, m);
    n++;
  }
  return n ? { ok: true } : { erreur: 'Cette troupe est déjà en place.' };
}

/** Parmi les soldats demandés, ceux du camp qui peuvent obéir : ni morts, ni en fuite. */
function disponibles(b, camp, soldats) {
  const d = b.debut(camp),
    libre = (i) => b.etat[i] !== ETAT.mort && b.etat[i] !== ETAT.fuite;
  return [...new Set(soldats)].filter((i) => Number.isInteger(i) && i >= d && i < d + b.parCamp && libre(i));
}

function donner(b, camp, soldats, etape, suite) {
  if (suite) ajouterEtape(b, camp, soldats, etape);
  else commencer(b, creerMission(b, camp, soldats, [etape]));
}

// --- creuser ---------------------------------------------------------------------------------

function creuser(b, camp, soldats, msg) {
  const liste = (Array.isArray(msg.traces) ? msg.traces : [msg.trace]).map(lireTrace).filter((l) => l.length > 1);
  if (!liste.length) return { erreur: 'La tranchée est trop courte.' };
  if (liste.length > 1) return creuserPlusieurs(b, camp, soldats, liste, !!msg.suite);
  const t = b.ajouterTranchee(camp, liste[0], largeur(soldats.length));
  donner(b, camp, soldats, versTranchee(t), msg.suite);
  return { ok: true, tranchee: t.id };
}

/** Ce qui reste à creuser dans le même chantier, c'est-à-dire donné par le même ordre que la tranchée id. */
function restantes(b, camp, id) {
  const t = b.terrain.tranchees.get(id);
  if (!t || t.camp !== camp) return [];
  return [...b.terrain.tranchees.values()].filter((q) => q.prevue && q.camp === camp && q.chantier === t.chantier);
}

/** Des renforts pour tout un chantier. Ceux qui y sont déjà continuent ; les autres vont d'abord là où il reste le plus
    à faire par homme, deux au moins par tranchée. */
function rejoindre(b, camp, soldats, msg) {
  const T = restantes(b, camp, msg.rejoindre);
  if (!T.length) return { erreur: 'Cette tranchée n’est plus à creuser.' };
  const fait = { ok: true, tranchee: msg.rejoindre };
  if (msg.suite) {
    for (const t of T) ajouterEtape(b, camp, soldats, versTranchee(t));
    return fait;
  }
  const surPlace = (i) => b.mission[i] && b.mission[i].tranchee && b.mission[i].tranchee.chantier === T[0].chantier,
    renforts = soldats.filter((i) => !surPlace(i));
  if (!renforts.length) return fait;
  const hommes = new Map(T.map((t) => [t, 1]));
  for (const m of b.missions.values())
    if (hommes.has(m.tranchee)) hommes.set(m.tranchee, hommes.get(m.tranchee) + m.membres.size);
  const choix = T.map((t) => ({ t, length: t.travail.filter((v) => v < 1).length }))
      .sort((p, q) => q.length / hommes.get(q.t) - p.length / hommes.get(p.t))
      .slice(0, Math.max(1, renforts.length >> 1)),
    vers = choix.map((c) => c.t),
    equipes = vers.length > 1 ? formerEquipes(b, renforts, vers, partager(renforts.length, choix)) : [renforts];
  equipes.forEach((l, k) => renforcer(b, l, vers[k]) || lancerEquipe(b, camp, l, vers[k], T));
  return fait;
}

/** Une équipe commence par sa tranchée, passe aux autres du même chantier, puis revient se poster dans la sienne. */
function lancerEquipe(b, camp, soldats, sienne, ensemble) {
  const m = creerMission(b, camp, soldats, [versTranchee(sienne)]);
  m.sienne = sienne;
  m.ensemble = ensemble;
  commencer(b, m);
}

/** Largeur d'une tranchée selon le nombre d'hommes qui la creusent. */
const largeur = (n) => (n === 1 ? 1.5 : n >= 40 ? 2.2 : 1.8);

/** Un tracé reçu : vérifié, ramené dans le secteur, découpé tous les mètres. */
function lireTrace(trace) {
  const l = (Array.isArray(trace) ? trace : [])
    .filter((p) => Array.isArray(p) && nombre(p[0]) && nombre(p[1]))
    .map(([x, y]) => [borner(x, 2, LARGEUR - 2), borner(y, 2, HAUTEUR - 2)]);
  return l.length >= 2 ? echantillonner(l) : [];
}

/** Combien d'hommes sur chacune des tranchées, selon leur longueur : deux au moins, et personne d'oublié. */
function partager(n, liste) {
  const total = liste.reduce((s, l) => s + l.length, 0),
    parts = liste.map((l) => Math.max(2, Math.floor((n * l.length) / total)));
  let reste = n - parts.reduce((s, v) => s + v, 0);
  for (let q = 0; reste; q = (q + 1) % parts.length) {
    if (reste > 0) {
      parts[q]++;
      reste--;
    } else if (parts[q] > 2) {
      parts[q]--;
      reste++;
    }
  }
  return parts;
}

/** Forme une équipe par tranchée : chacun va vers la plus proche où il reste de la place. */
function formerEquipes(b, soldats, T, parts) {
  // Chaque couple soldat-tranchée tient dans un seul nombre, la distance d'abord : le tri reste rapide même à 1000 soldats.
  const n = soldats.length,
    k = parts.length,
    equipes = parts.map(() => []),
    pris = new Uint8Array(n),
    couples = new Float64Array(n * k);
  for (let i = 0; i < n; i++)
    for (let q = 0; q < k; q++) {
      const [x, y] = T[q].ech[0];
      couples[i * k + q] = Math.round(Math.hypot(b.x[soldats[i]] - x, b.y[soldats[i]] - y) * 10) * n * k + i * k + q;
    }
  for (const c of couples.sort()) {
    const r = c % (n * k),
      q = r % k,
      i = (r - q) / k;
    if (pris[i] || equipes[q].length >= parts[q]) continue;
    pris[i] = 1;
    equipes[q].push(soldats[i]);
  }
  return equipes;
}

/** Plusieurs tranchées d'un seul ordre, autant qu'on veut. La troupe se partage en équipes d'au moins deux, selon la
    longueur, chacun vers la plus proche. Une équipe qui a fini passe à une tranchée où personne n'est encore, sinon va
    aider les autres, puis revient se poster dans la sienne. Trop peu d'hommes, ou un ordre « ensuite » : l'une après l'autre. */
function creuserPlusieurs(b, camp, soldats, liste, suite) {
  const n = soldats.length,
    k = suite ? 1 : Math.min(liste.length, Math.floor(n / 2)),
    parts = k > 1 ? partager(n, liste.slice(0, k)) : null,
    T = liste.map((ech, q) => b.ajouterTranchee(camp, ech, largeur(parts ? parts[q] || 2 : n)));
  for (const t of T) t.chantier = T[0].id;
  if (suite) for (const t of T) ajouterEtape(b, camp, soldats, versTranchee(t));
  else if (!parts) commencer(b, creerMission(b, camp, soldats, T.map(versTranchee)));
  else formerEquipes(b, soldats, T, parts).forEach((l, q) => lancerEquipe(b, camp, l, T[q], T));
  return { ok: true, tranchee: T[0].id, tranchees: T.map((t) => t.id) };
}

/** Ajoute des soldats au groupe qui creuse déjà : ils se partagent le même chantier. Faux si personne n'y est,
    ou si ce groupe a d'autres ordres ensuite : les renforts auront alors leur propre mission. */
function renforcer(b, soldats, t) {
  const m = [...b.missions.values()].find((q) => q.tranchee === t && q.courant === q.etapes.length - 1);
  if (!m) return false;
  for (const i of soldats)
    if (b.mission[i] !== m) {
      quitterMission(b, i);
      m.membres.add(i);
      b.mission[i] = m;
      b.fini[i] = 0;
      b.liberer(i);
      b.minuterie[i] = 0;
      b.etat[i] = ETAT.creuse;
      b.arrive[i] = 1;
    }
  m.furtif = m.membres.size <= SOLDAT_FURTIF;
  m.seul = m.membres.size <= 2;
  m.change = true;
  repartirPiocheurs(b, m);
  return true;
}

/** Abandonne tout un chantier : ce qui est déjà creusé reste, les piocheurs passent à la suite de leurs ordres. */
function annulerChantier(b, camp, id) {
  const T = new Set(restantes(b, camp, id));
  if (!T.size) return { erreur: 'Cette tranchée n’est plus à creuser.' };
  for (const t of T) {
    t.prevue = false;
    t.change = true;
  }
  for (const m of [...b.missions.values()]) {
    for (let k = m.etapes.length - 1; k > m.courant; k--)
      if (T.has(m.etapes[k].tranchee)) {
        m.etapes.splice(k, 1);
        m.change = true;
      }
    if (T.has(m.etapes[m.courant].tranchee)) terminerEtape(b, m);
  }
  return { ok: true };
}
