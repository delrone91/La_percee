// Les ordres. Un ordre est donné à n'importe quel nombre de soldats, de 1 à tous, et se répartit
// tout seul : chacun reçoit sa place. Maj ajoute une étape à la suite.

import { ETAT } from './bataille.js';
import { LARGEUR, HAUTEUR, echantillonner, procheSurLigne } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';
import * as R from '../commun/regles.js';

const nombre = (v) => typeof v === 'number' && Number.isFinite(v);

// --- réception ------------------------------------------------------------------------------

/** Vérifie et applique un message d'ordre : { type: 'ordre', ordre, soldats, x, y, suite, trace },
    `traces` pour creuser plusieurs tranchées d'un coup, `rejoindre` à la place de `trace` pour aider à creuser une tranchée déjà prévue, ou { type: 'annuler', tranchee } pour abandonner une tranchée prévue. */
export function recevoirOrdre(b, camp, msg) {
  if (msg && msg.type === 'annuler') return annulerTranchee(b, camp, msg.tranchee);
  if (!msg || msg.type !== 'ordre' || !R.ORDRES.includes(msg.ordre)) return { erreur: 'Ordre inconnu.' };
  if (!Array.isArray(msg.soldats) || !nombre(msg.x) || !nombre(msg.y)) return { erreur: 'Ordre incomplet.' };
  const d = b.debut(camp), soldats = [...new Set(msg.soldats)].filter((i) => Number.isInteger(i) && i >= d && i < d + b.parCamp && b.etat[i] !== ETAT.mort && b.etat[i] !== ETAT.fuite);
  if (!soldats.length) return { erreur: 'Aucun soldat disponible.' };
  const etape = { type: msg.ordre, x: borner(msg.x, 1, LARGEUR - 1), y: borner(msg.y, 1, HAUTEUR - 1) };
  if (msg.ordre === 'creuser' && msg.rejoindre !== undefined) {
    const t = b.terrain.tranchees.get(msg.rejoindre); if (!t || t.camp !== camp || !t.prevue) return { erreur: 'Cette tranchée n’est plus à creuser.' };
    etape.tranchee = t; [etape.x, etape.y] = t.ech[t.ech.length - 1]; if (!msg.suite && renforcer(b, soldats, t)) return { ok: true, tranchee: t.id };
  } else if (msg.ordre === 'creuser') {
    const liste = (Array.isArray(msg.traces) ? msg.traces : [msg.trace]).map(lireTrace).filter((l) => l.length > 1);
    if (!liste.length) return { erreur: 'La tranchée est trop courte.' };
    if (liste.length > 1) return creuserPlusieurs(b, camp, soldats, liste, !!msg.suite);
    const [ech] = liste; etape.tranchee = b.ajouterTranchee(camp, ech, largeur(soldats.length));
    [etape.x, etape.y] = ech[ech.length - 1];
  }
  if (msg.suite) ajouterEtape(b, camp, soldats, etape);
  else commencer(b, creerMission(b, camp, soldats, [etape]));
  return { ok: true, tranchee: etape.tranchee ? etape.tranchee.id : undefined };
}

const largeur = (n) => (n === 1 ? 1.5 : n >= 40 ? 2.2 : 1.8);
/** Un tracé reçu : vérifié, ramené dans le secteur, découpé tous les mètres. */
function lireTrace(trace) {
  const l = (Array.isArray(trace) ? trace : []).filter((p) => Array.isArray(p) && nombre(p[0]) && nombre(p[1])).map(([x, y]) => [borner(x, 2, LARGEUR - 2), borner(y, 2, HAUTEUR - 2)]); return l.length >= 2 ? echantillonner(l) : [];
}

const versTranchee = (t) => ({ type: 'creuser', x: t.ech[t.ech.length - 1][0], y: t.ech[t.ech.length - 1][1], tranchee: t });
/** Plusieurs tranchées d'un seul ordre, autant qu'on veut. La troupe se partage en équipes d'au moins deux, selon la
    longueur, chacun vers la plus proche. Une équipe qui a fini passe à une tranchée où personne n'est encore, sinon va
    aider les autres, puis revient se poster dans la sienne. Trop peu d'hommes, ou un ordre « ensuite » : l'une après l'autre. */
function creuserPlusieurs(b, camp, soldats, liste, suite) {
  const n = soldats.length, k = suite ? 1 : Math.min(liste.length, Math.floor(n / 2)), total = liste.slice(0, k).reduce((s, l) => s + l.length, 0), parts = k > 1 ? liste.slice(0, k).map((l) => Math.max(2, Math.floor(n * l.length / total))) : [];
  if (k > 1) { let reste = n - parts.reduce((s, v) => s + v, 0); for (let q = 0; reste; q = (q + 1) % k) { if (reste > 0) { parts[q]++; reste--; } else if (parts[q] > 2) { parts[q]--; reste++; } } }
  const T = liste.map((ech, q) => b.ajouterTranchee(camp, ech, largeur(k > 1 ? parts[q] || 2 : n)));
  if (suite) for (const t of T) ajouterEtape(b, camp, soldats, versTranchee(t));
  else if (k < 2) commencer(b, creerMission(b, camp, soldats, T.map(versTranchee)));
  else {
    // Chaque couple soldat-tranchée tient dans un seul nombre, la distance d'abord : le tri reste rapide même à 1000 soldats.
    const equipe = parts.map(() => []), pris = new Uint8Array(n), couples = new Float64Array(n * k); for (let i = 0; i < n; i++) for (let q = 0; q < k; q++) couples[i * k + q] = Math.round(Math.hypot(b.x[soldats[i]] - T[q].ech[0][0], b.y[soldats[i]] - T[q].ech[0][1]) * 10) * n * k + i * k + q;
    for (const c of couples.sort()) { const r = c % (n * k), q = r % k, i = (r - q) / k; if (!pris[i] && equipe[q].length < parts[q]) { pris[i] = 1; equipe[q].push(soldats[i]); } }
    equipe.forEach((l, q) => { const m = creerMission(b, camp, l, [versTranchee(T[q])]); m.sienne = T[q]; m.ensemble = T; commencer(b, m); });
  }
  return { ok: true, tranchee: T[0].id, tranchees: T.map((t) => t.id) };
}

/** La prochaine tranchée du même ordre pour une équipe qui a fini : d'abord celles où personne n'est, puis la plus proche. */
function resteACreuser(b, m, finie) {
  const i = [...m.membres][0]; if (i === undefined) return null; const prises = new Set([...b.missions.values()].filter((o) => o !== m).map((o) => o.tranchee)); let r = null, dr = Infinity;
  for (const t of m.ensemble) if (t !== finie && t.prevue) { const d = Math.hypot(b.x[i] - t.ech[0][0], b.y[i] - t.ech[0][1]) + (prises.has(t) ? 1e6 : 0); if (d < dr) { dr = d; r = t; } }
  return r;
}

/** Ajoute des soldats au groupe qui creuse déjà : ils se partagent le même chantier. Faux si personne n'y est,
    ou si ce groupe a d'autres ordres ensuite : les renforts auront alors leur propre mission. */
function renforcer(b, soldats, t) {
  const m = [...b.missions.values()].find((q) => q.tranchee === t && q.courant === q.etapes.length - 1); if (!m) return false;
  for (const i of soldats) if (b.mission[i] !== m) { quitterMission(b, i); m.membres.add(i); b.mission[i] = m; b.fini[i] = 0; b.liberer(i); b.minuterie[i] = 0; b.etat[i] = ETAT.creuse; b.arrive[i] = 1; }
  m.furtif = m.membres.size <= R.SOLDAT_FURTIF; m.seul = m.membres.size <= 2; m.change = true; repartirPiocheurs(b, m); return true;
}

/** Abandonne une tranchée prévue : ce qui est déjà creusé reste, les piocheurs passent à la suite. */
function annulerTranchee(b, camp, id) {
  const t = b.terrain.tranchees.get(id); if (!t || t.camp !== camp || !t.prevue) return { erreur: 'Cette tranchée n’est plus à creuser.' };
  for (const m of [...b.missions.values()]) {
    for (let k = m.etapes.length - 1; k > m.courant; k--) if (m.etapes[k].tranchee === t) { m.etapes.splice(k, 1); m.change = true; }
    if (m.etapes[m.courant].tranchee === t) terminerEtape(b, m);
  }
  t.prevue = false; t.change = true; return { ok: true };
}

function creerMission(b, camp, soldats, etapes) {
  for (const i of soldats) quitterMission(b, i);
  const m = { id: b.prochaineMission++, camp, etapes, courant: 0, membres: new Set(soldats), depuis: b.temps, change: true };
  for (const i of soldats) b.mission[i] = m;
  b.missions.set(m.id, m);
  return m;
}

function ajouterEtape(b, camp, soldats, etape) {
  const par = new Map();
  for (const i of soldats) { const m = b.mission[i]; if (!par.has(m)) par.set(m, []); par.get(m).push(i); }
  if (par.size === 1) {
    const m = b.mission[soldats[0]];
    if (m && m.membres.size === soldats.length) { m.etapes.push(etape); m.change = true; return; }
  }
  // La sélection mélange plusieurs groupes : chacun finit ce qu'il fait, puis suit la nouvelle étape.
  for (const [m, l] of par) {
    if (!m) { commencer(b, creerMission(b, camp, l, [etape])); continue; }
    if (m.membres.size === l.length) { m.etapes.push(etape); m.change = true; continue; }
    const n = { ...m, id: b.prochaineMission++, etapes: [...m.etapes, etape], membres: new Set(l), breches: [], change: true, placer: true };
    for (const i of l) { m.membres.delete(i); b.mission[i] = n; }
    m.change = true; b.missions.set(n.id, n);
  }
}

export function quitterMission(b, i) {
  const m = b.mission[i];
  if (!m) return;
  m.membres.delete(i); m.change = true; b.mission[i] = null; b.fini[i] = 0;
  if (!m.membres.size) dissoudre(b, m);
}

function dissoudre(b, m) {
  b.missions.delete(m.id); (b.missionsFinies ||= []).push(m);
  const autres = [...b.missions.values()];
  for (const t of new Set([...m.etapes.map((e) => e.tranchee), ...(m.ensemble || [])])) if (t && t.prevue && !autres.some((a) => (a.ensemble && a.ensemble.includes(t)) || a.etapes.some((o) => o.tranchee === t))) { t.prevue = false; t.change = true; }
}

// --- déroulement --------------------------------------------------------------------------------

function commencer(b, m) {
  const e = m.etapes[m.courant], l = [...m.membres]; m.depuis = b.temps; m.change = m.placer = true; m.tranchee = null; m.taches = null; m.poste = null;
  m.furtif = l.length <= R.SOLDAT_FURTIF; m.seul = l.length <= 2; m.point = { x: e.x, y: e.y };
  for (const i of l) { b.fini[i] = 0; b.liberer(i); b.minuterie[i] = 0; }
  COMMENCER[e.type](b, m, e, l);
}

/** À partir de huit, la troupe partage un même plan de marche. */
const commun = (l, e) => (l.length >= 8 ? { x: e.x, y: e.y } : null);

const COMMENCER = {
  aller(b, m, e, l) {
    for (const i of l) b.etat[i] = ETAT.marche;
    const reste = b.terrain.profondeur(e.x, e.y) > 0.6 || presTranchee(b, e) ? occuperTranchee(b, l, e, 'aller') : l;
    // Un abri libre tout près de sa place ? Il est réservé dès maintenant : le joueur voit ainsi où chacun finira.
    const P = b.places, vers = commun(l, e);
    formation(b, reste, e, reste.length >= 16 ? 2.1 : 2.7, (i, x, y) => {
      const k = P.meilleure(x, y, 4, (p, d) => d - P.valeur[p] * 2); if (k >= 0) { b.occuper(i, k); x = P.x[k]; y = P.y[k]; }
      b.versPoint(i, x, y, true, false, vers);
    });
  },
  attaquer(b, m, e, l) {
    for (const i of l) b.etat[i] = ETAT.assaut;
    if (m.seul) for (const i of l) b.versPoint(i, e.x + (b.alea() - 0.5) * 3, e.y + (b.alea() - 0.5) * 3, true);
    else formation(b, l, e, 1.9, (i, x, y) => b.versPoint(i, x, y));
  },
  cacher(b, m, e, l) {                        // chacun trouve son propre abri
    const P = b.places, rayon = Math.max(28, 12 + Math.sqrt(l.length) * 7);
    for (const i of parDistance(b, l, e)) {
      b.etat[i] = ETAT.cache;
      const k = P.meilleure(e.x, e.y, rayon, (p, d) => d + Math.hypot(P.x[p] - b.x[i], P.y[p] - b.y[i]) * 0.5 - P.valeur[p] * 14);
      if (k >= 0) { b.occuper(i, k); b.versPoint(i, P.x[k], P.y[k], true, false, commun(l, e)); } else b.versPoint(i, e.x + (b.alea() - 0.5) * rayon, e.y + (b.alea() - 0.5) * rayon * 0.6, true, false, commun(l, e));
    }
  },
  creuser(b, m, e, l) { m.tranchee = e.tranchee; for (const i of l) { b.etat[i] = ETAT.creuse; b.arrive[i] = 1; } repartirPiocheurs(b, m); },
  pieger(b, m, e, l) {
    const points = grappe(e, Math.min(R.PIEGER.max, l.length), R.PIEGER.ecart).filter(([x, y]) => !b.mines.some((q) => q.camp === m.camp && Math.hypot(q.x - x, q.y - y) < 1.5));
    m.taches = points.map(([x, y]) => ({ genre: 'mine', x, y })); distribuer(b, m, l);
  },
  couper(b, m, e, l) {
    m.taches = b.terrain.barbeles.map((f, n) => ({ genre: 'fil', n, x: f.x, y: f.y, coupe: f.coupe })).filter((f) => !f.coupe && Math.hypot(f.x - e.x, f.y - e.y) < R.COUPER.rayon);
    for (const q of b.mines) if (q.camp !== m.camp && q.reperee && Math.hypot(q.x - e.x, q.y - e.y) < R.COUPER.rayon + 2) m.taches.push({ genre: 'deminer', id: q.id, x: q.x, y: q.y });
    distribuer(b, m, l);
  },
};

/** Ceux qui ont creusé se postent dans leur tranchée, répartis d'un bout à l'autre. S'il n'y a pas de place
    pour tous, les autres vont dans la tranchée amie la plus proche. */
function garnir(b, l, t, camp) {
  const P = b.places, libres = P.libresDans(t), aller = (i, k) => { b.occuper(i, k); b.versPoint(i, P.x[k], P.y[k], true); }, rang = (i) => { let m = 0, dm = Infinity; t.ech.forEach(([x, y], n) => { const d = (x - b.x[i]) ** 2 + (y - b.y[i]) ** 2; if (d < dm) { dm = d; m = n; } }); return m; };
  const tri = l.map((i) => [i, Math.hypot(b.x[i] - t.ech[rang(i)][0], b.y[i] - t.ech[rang(i)][1])]).sort((a, c) => a[1] - c[1]).map((q) => q[0]), dedans = tri.slice(0, libres.length).map((i) => [rang(i), i]).sort((a, c) => a[0] - c[0]);
  dedans.forEach(([, i], n) => aller(i, libres[Math.floor((n + 0.5) * libres.length / dedans.length)]));
  for (const i of tri.slice(libres.length)) for (const r of [30, 90, 400]) { const k = P.meilleure(b.x[i], b.y[i], r, (p, d) => (P.de[p] && P.de[p].camp === camp ? d : Infinity)); if (k >= 0) { aller(i, k); break; } }
}

/** Passe à l'étape suivante, ou rend leur liberté aux soldats, qui s'abritent tout près. */
function terminerEtape(b, m) {
  const e = m.etapes[m.courant]; m.courant++;
  const suivante = m.ensemble && m.ensemble.includes(e.tranchee) && resteACreuser(b, m, e.tranchee); if (suivante) m.etapes.splice(m.courant, 0, versTranchee(suivante));
  if (m.courant < m.etapes.length) { return commencer(b, m); }
  const l = [...m.membres]; if (e.type === 'creuser') garnir(b, l, m.sienne || e.tranchee, m.camp);
  for (const i of l) {
    b.mission[i] = null; b.fini[i] = 0;
    if (b.etat[i] === ETAT.cache) continue;
    const assaut = b.etat[i] === ETAT.assaut; b.etat[i] = ETAT.repos; b.minuterie[i] = 0;
    if (b.place[i] < 0 && e.type !== 'aller') b.prendrePlace(i, assaut || e.type === 'creuser' ? 11 : 4, true);
  }
  m.membres.clear(); dissoudre(b, m);
}

export function suivreMissions(b) {
  for (const m of [...b.missions.values()]) {
    const e = m.etapes[m.courant]; let prets = 0, fini;
    if (m.taches) avancerTaches(b, m);
    if (m.tranchee) { fini = repartirPiocheurs(b, m); }
    else { for (const i of m.membres) if (b.fini[i]) prets++; const p = prets / m.membres.size, t = b.temps - m.depuis, suite = m.courant < m.etapes.length - 1; fini = p === 1 || t > 240 || (suite && ((p >= 0.8 && t > 4) || (p >= 0.5 && t > 90))); }
    if (!fini) continue;
    if (e.type === 'creuser') b.alerter(m.camp, 'creuse' + e.tranchee.id, 'La tranchée est finie', e.x, e.y);
    terminerEtape(b, m);
  }
}

// --- répartition ----------------------------------------------------------------------------------

const parDistance = (b, l, e) => [...l].sort((a, c) => Math.hypot(b.x[a] - e.x, b.y[a] - e.y) - Math.hypot(b.x[c] - e.x, b.y[c] - e.y));

function presTranchee(b, e) {
  for (const t of b.terrain.tranchees.values()) { if (t.ech.length > 1 && t.prof.some((p) => p > 120) && procheSurLigne(t.ech, e.x, e.y).d < t.large / 2 + 0.8) return true; }
  return false;
}

/** Remplit la tranchée autour du point ; renvoie ceux qui n'ont pas trouvé de place. */
function occuperTranchee(b, l, e) {
  const P = b.places, reste = [];
  for (const i of parDistance(b, l, e)) {
    const k = P.meilleure(e.x, e.y, 14 + l.length * 0.75, (p, d) => (P.genre[p] === 'tranchee' ? 0 : 1e3) + d);
    if (k >= 0 && P.genre[k] === 'tranchee') { b.occuper(i, k); b.versPoint(i, P.x[k], P.y[k], true, false, commun(l, e)); } else reste.push(i);
  }
  return reste;
}

/** Points serrés autour d'un centre, espacés d'au moins `ecart`. */
export function grappe(e, n, ecart) {
  const r = [];
  for (let k = 0; k < n; k++) { const a = k * 2.399963, d = ecart * 0.82 * Math.sqrt(k); r.push([borner(e.x + Math.cos(a) * d, 2, LARGEUR - 2), borner(e.y + Math.sin(a) * d, 2, HAUTEUR - 2)]); }
  return r;
}

/** Petit groupe : espacé. Grande troupe : des lignes, face à la direction de marche. */
function formation(b, l, e, ecart, poser) {
  if (!l.length) return;
  if (l.length === 1) return poser(l[0], e.x, e.y);
  let cx = 0, cy = 0; for (const i of l) { cx += b.x[i]; cy += b.y[i]; } cx /= l.length; cy /= l.length;
  let dx = e.x - cx, dy = e.y - cy; const d = Math.hypot(dx, dy); if (d < 2) { dx = 0; dy = b.avant(b.camp(l[0])); } else { dx /= d; dy /= d; }
  const cols = l.length < 16 ? Math.ceil(Math.sqrt(l.length * 1.8)) : Math.min(l.length, Math.ceil(Math.sqrt(l.length * 4.2)));
  const long = (i) => (b.x[i] - cx) * dx + (b.y[i] - cy) * dy, lat = (i) => -(b.x[i] - cx) * dy + (b.y[i] - cy) * dx;
  const tri = [...l].sort((a, c) => long(c) - long(a)), rangs = Math.ceil(l.length / cols);
  for (let r = 0; r < rangs; r++) {
    const rang = tri.slice(r * cols, (r + 1) * cols).sort((a, c) => lat(a) - lat(c));
    rang.forEach((i, k) => {
      const v = (k - (rang.length - 1) / 2) * ecart + (r % 2) * ecart * 0.5 + (b.alea() - 0.5) * ecart * 0.35, u = ((rangs - 1) / 2 - r) * ecart * 1.15 + (b.alea() - 0.5) * ecart * 0.35;
      let x = e.x + dx * u - dy * v, y = e.y + dy * u + dx * v;
      if (b.terrain.mur[b.terrain.case(x, y)]) { x += dx * -1.6; y += dy * -1.6; }
      poser(i, x, y);
    });
  }
}

/** Place les piocheurs le long du front de taille. Renvoie true quand tout est creusé. */
function repartirPiocheurs(b, m) {
  const t = m.tranchee, l = [...m.membres]; let premier = 0;
  while (premier < t.ech.length && t.travail[premier] >= 1) premier++;
  if (premier >= t.ech.length) { t.prevue = false; t.change = true; return true; }
  const a = []; for (let k = premier; k < t.ech.length && a.length < Math.max(2, Math.ceil(l.length * 0.75)); k++) if (t.travail[k] < 1) a.push(k);
  // On garde l'ordre des places pour que les hommes ne se croisent pas.
  const s = (i) => { let q = 0, dm = Infinity; for (let k = 0; k < t.ech.length; k += 2) { const d = (t.ech[k][0] - b.x[i]) ** 2 + (t.ech[k][1] - b.y[i]) ** 2; if (d < dm) { dm = d; q = k; } } return q; };
  const rang = new Map(l.map((i) => [i, s(i)])); l.sort((p, q) => rang.get(p) - rang.get(q)); m.poste ||= new Map();
  l.forEach((i, n) => {
    const k = a[Math.floor(n * a.length / l.length)]; m.poste.set(i, k);
    const p = t.ech[Math.max(0, k - 1)], q = t.ech[Math.min(t.ech.length - 1, k + 1)], h = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, c = ((n % 3) - 1) * 0.75;
    const x = t.ech[k][0] - (q[1] - p[1]) / h * c, y = t.ech[k][1] + (q[0] - p[0]) / h * c;
    if (Math.hypot(b.butX[i] - x, b.butY[i] - y) > 0.9 || Math.hypot(b.x[i] - x, b.y[i] - y) > 2) { if (b.arrive[i] || Math.hypot(b.butX[i] - x, b.butY[i] - y) > 2) b.versPoint(i, x, y, Math.hypot(b.x[i] - x, b.y[i] - y) > 12); }
  });
  return false;
}

// --- mines et barbelés : une tâche par homme --------------------------------------------------------

function distribuer(b, m, l) {
  for (const i of l) { b.etat[i] = ETAT.genie; b.arrive[i] = 1; b.minuterie[i] = 0; prendreTache(b, m, i); }
}

function prendreTache(b, m, i) {
  let q = null, dm = Infinity;
  for (const t of m.taches) if (t.par === undefined && !t.faite && !(t.genre === 'mine' && !b.stock[i])) { const d = Math.hypot(t.x - b.x[i], t.y - b.y[i]); if (d < dm) { dm = d; q = t; } }
  if (!q) { b.fini[i] = 1; b.etat[i] = ETAT.marche; if (b.arrive[i]) b.versPoint(i, b.x[i], b.y[i]); return; }
  q.par = i; b.minuterie[i] = q.genre === 'mine' ? R.PIEGER.duree : R.COUPER.duree; const d = Math.hypot(b.x[i] - q.x, b.y[i] - q.y) || 1, recul = q.genre === 'deminer' ? Math.min(1, (R.PIEGER.declenche + 0.7) / d) : 0;   // on ne marche pas sur la mine
  b.versPoint(i, q.x + (b.x[i] - q.x) * recul, q.y + (b.y[i] - q.y) * recul, m.furtif);
}

function avancerTaches(b, m) {
  for (const t of m.taches) if (t.par !== undefined && !m.membres.has(t.par)) t.par = undefined;       // l'homme est tombé
  for (const i of m.membres) {
    if (b.fini[i]) { if (m.taches.some((t) => !t.faite && t.par === undefined && (t.genre !== 'mine' || b.stock[i]))) { b.fini[i] = 0; b.etat[i] = ETAT.genie; prendreTache(b, m, i); } continue; }
    const t = m.taches.find((q) => q.par === i);
    if (!t) { prendreTache(b, m, i); continue; }
    if (!b.arrive[i] || b.minuterie[i] > 0) continue;
    t.faite = true; t.par = undefined;
    if (t.genre === 'mine') { b.stock[i]--; b.poserMine(m.camp, t.x, t.y); }
    else if (t.genre === 'fil') b.ouvrir(t.n);
    else { b.mines = b.mines.filter((q) => q.id !== t.id); b.minesChangent = true; b.evenements.push({ e: 'demine', x: t.x, y: t.y }); }
    prendreTache(b, m, i);
  }
}
