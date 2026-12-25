// Fait tourner la bataille sans l'afficher et note tout ce qui s'y passe, pour la carte 2D.
// `source` permet de charger une autre copie du code et de comparer avant et après une modification.

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PAS = 10;                                     // un relevé par seconde
const b64 = (t) => Buffer.from(t.buffer, t.byteOffset, t.byteLength).toString('base64'), dixieme = (v) => Math.round(v * 10);

export async function charger(source = RACINE) {
  const l = (f) => import(pathToFileURL(path.join(source, 'src', f)).href), [s, b, t, r] = await Promise.all([l('bataille/serveur.js'), l('bataille/bataille.js'), l('commun/terrain.js'), l('commun/regles.js')]);
  return { Serveur: s.Serveur, Bataille: b.Bataille, ETAT: b.ETAT, T: t, R: r };
}

/** Le terrain, tel que la page le dessine. */
export function carte({ T }, soldats = 100) {
  T.choisirSecteur?.(T.secteurPour(soldats));
  const t = new T.Terrain(), l = Math.floor(T.LARGEUR), h = Math.floor(T.HAUTEUR), relief = new Int16Array(l * h); for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) relief[y * l + x] = Math.round(t.hauteur(x, y) * 100);
  const p2 = (v) => +v.toFixed(2); return {
    l: T.LARGEUR, h: T.HAUTEUR, rl: l, rh: h, relief: b64(relief), murs: t.murs.map((m) => m.map(p2)), mares: t.mares.map((m) => [p2(m.x), p2(m.y), p2(m.r)]), fils: t.barbeles.map((f) => [p2(f.x), p2(f.y), +f.angle.toFixed(3), f.camp]),
    tranchees: T.trancheesDeDepart().map((q) => ({ camp: q.camp, large: q.large, points: q.points.map((o) => o.map(p2)) })), postes: T.POSTES.map((p) => [p.x, p.y]), positions: T.POSITIONS.map((p) => [p.nom, p.x, p.y, p.rayon]),
  };
}

/** Branche les relevés sur une bataille. Appeler `fin()` à la fin pour tout récupérer. */
export function suivre(b, { ETAT, R }) {
  const n = b.n, xy = [], etats = [], morts = [], ordres = [], chemins = [], anomalies = [], creuse = new Map(), fils = [], tenus = [], coups = [], passes = [], signale = new Map(), vusFils = new Set(), P = R.POSE, avant = new Array(n).fill(null), m = { metres: new Float64Array(n), tranchee: new Float64Array(n) }, px = Float32Array.from(b.x), py = Float32Array.from(b.y);
  let tenu = '', silence = 0; const noter = (genre, i, x, y, texte) => { const k = genre + i; if (b.temps - (signale.get(k) ?? -99) < 20) return; signale.set(k, b.temps); anomalies.push([Math.round(b.temps), genre, i, dixieme(x), dixieme(y), texte]); };
  const releve = () => { const a = new Uint16Array(n * 2), e = new Uint8Array(n); for (let i = 0; i < n; i++) { a[i * 2] = Math.round(b.x[i] * 100); a[i * 2 + 1] = Math.round(b.y[i] * 100); e[i] = b.etat[i] | (b.arrive[i] ? 0 : 16); } xy.push(a); etats.push(e); };
  const recevoir = b.recevoir.bind(b); b.recevoir = (camp, o) => { const q = recevoir(camp, o); silence = b.temps; if (o && o.type === 'ordre') { ordres.push([dixieme(b.temps), camp, o.ordre, (o.soldats || []).length, dixieme(o.x || 0), dixieme(o.y || 0), o.suite ? 1 : 0, q.erreur || 0, (o.soldats || []).slice(0, 200)]); if (q.erreur) noter('refus', camp, o.x || 0, o.y || 0, q.erreur); } return q; };
  const pas = () => {
    const t = dixieme(b.temps), marche = (i) => b.pose[i] === P.marche || b.pose[i] === P.course || b.pose[i] === P.furtif, tueur = new Map();
    for (const e of b.evenements) {
      if (e.e === 'tir' && e.touche) tueur.set(e.k, ['balle', dixieme(b.x[e.i]), dixieme(b.y[e.i])]); else if (e.e === 'melee') coups.push([t, dixieme(e.x), dixieme(e.y)]); else if (e.e === 'mine') for (let i = 0; i < n; i++) if (Math.hypot(b.x[i] - e.x, b.y[i] - e.y) < 5) tueur.set(i, ['mine', dixieme(e.x), dixieme(e.y)]);
      if (e.e === 'mort') { const [c, x, y] = tueur.get(e.i) || ['corps à corps', 0, 0]; morts.push([t, e.i, dixieme(e.x), dixieme(e.y), c, x, y, b.terrain.profondeur(e.x, e.y) > 0.8 ? 1 : 0]); }
    }
    for (let i = 0; i < n; i++) {
      if (b.etat[i] === ETAT.mort) continue; const d = Math.hypot(b.x[i] - px[i], b.y[i] - py[i]); m.metres[i] += d; if (b.terrain.profondeur(b.x[i], b.y[i]) > 0.8) m.tranchee[i] += d; px[i] = b.x[i]; py[i] = b.y[i];
      if (b.chemin[i] && b.chemin[i] !== avant[i]) chemins.push([t, i, ...b.chemin[i].map(dixieme)]); avant[i] = b.chemin[i];
    }
    if (b.tick % PAS) return; releve(); const k = xy.length - 1;
    for (let i = 0; i < n; i++) {
      if (b.etat[i] === ETAT.mort) continue; if (b.terrain.mur[b.terrain.case(b.x[i], b.y[i])]) noter('mur', i, b.x[i], b.y[i], 'dans un mur');
      passes[i] = marche(i) && !b.arrive[i] ? (passes[i] || 0) + 1 : 0; if (passes[i] >= 8) { if (xy.slice(k - 8).every((a) => Math.hypot(a[i * 2] / 100 - b.x[i], a[i * 2 + 1] / 100 - b.y[i]) < 0.8)) noter('coincé', i, b.x[i], b.y[i], 'marche sans avancer depuis 8 s'); }
    }
    for (const q of b.terrain.tranchees.values()) if (!q.depart) { let c = creuse.get(q.id); if (!c) creuse.set(q.id, c = { camp: q.camp, large: q.large, t: Math.round(b.temps), points: q.ech.map((o) => o.map(dixieme)), quand: new Array(q.ech.length).fill(-1) }); q.prof.forEach((v, i) => { if (v >= 200 && c.quand[i] < 0) c.quand[i] = Math.round(b.temps); }); }
    b.terrain.barbeles.forEach((f, i) => { if (f.coupe && !vusFils.has(i)) { vusFils.add(i); fils.push([Math.round(b.temps), i]); } });
    const s = b.positions.map((q) => q.tenu).join() + '|' + b.prise.map((v) => Math.round(v / R.POSTE.prise * 20)).join(); if (s !== tenu) { tenu = s; tenus.push([Math.round(b.temps), b.positions.map((q) => q.tenu), b.prise.map((v) => +(v / R.POSTE.prise).toFixed(2))]); }
    if (ordres.length && b.temps - silence > 240) { noter('silence', 0, 0, 0, 'aucun ordre depuis 4 minutes'); silence = b.temps; }
  };
  const avancer = b.avancer.bind(b); b.avancer = () => { avancer(); pas(); }; releve();
  return { m, morts, ordres, anomalies, fin: () => { const X = new Uint16Array(xy.length * n * 2), E = new Uint8Array(xy.length * n); xy.forEach((a, k) => { X.set(a, k * n * 2); E.set(etats[k], k * n); }); return { n, parCamp: b.parCamp, images: xy.length, xy: b64(X), etats: b64(E), morts, ordres, chemins, anomalies, tranchees: [...creuse.values()], fils, tenus, coups, bilan: bilan(b, m, morts, ordres, anomalies) }; } };
}

/** Les chiffres d'une bataille, camp par camp. */
export function bilan(b, m, morts, ordres, anomalies) {
  const camp = (c) => { const l = [...Array(b.parCamp).keys()].map((i) => i + c * b.parCamp), s = (t) => l.reduce((a, i) => a + t[i], 0), siens = morts.filter((q) => (q[1] < b.parCamp ? 0 : 1) === c), av = c ? 1 : -1; return { pertes: b.pertes[c], creuse: Math.round(b.creuse[c]), metres: Math.round(s(m.metres) / b.parCamp), abri: Math.round(s(m.tranchee) / (s(m.metres) || 1) * 100), mortsAbri: siens.filter((q) => q[7]).length, mortsChezLui: siens.filter((q) => (q[3] / 10 - 136.8) * av < 0).length, ordres: ordres.filter((o) => o[1] === c).length }; };
  return { temps: Math.round(b.temps), gagnant: b.fin ? b.fin.gagnant : null, raison: b.fin ? b.fin.raison : null, camps: [camp(0), camp(1)], anomalies: anomalies.length };
}

/** Une bataille entière, l'IA contre elle-même. */
export function partie(M, { graine = 1, ia = 'equilibree', soldats = 100, duree = 20 } = {}) {
  const s = new M.Serveur({ graine, soldats, duree, ia: String(ia).includes(',') ? ia.split(',') : ia }), r = suivre(s.b, M); while (!s.b.fin) s.avancer(); return r.fin();
}

/** Un seul ordre, sur un terrain vidé : pour juger un choix de chemin. */
export function trajet(M, { de = [190, 194], vers = [110, 195], soldats = 12, ordre = 'aller', ennemis = 0, chez = null, trace = null, limite = 240 } = {}) {
  const { Bataille, ETAT, T } = M, N = Math.max(soldats, ennemis, 5), b = new Bataille({ soldats: N, graine: 3, duree: 60 }), garde = new Set(), poser = (d, n, [x, y]) => {
    let l = null; for (const t of b.terrain.tranchees.values()) if (T.procheSurLigne(t.ech, x, y).d < 1.6) l = t.ech; const k0 = l ? l.reduce((m, q, i) => (Math.hypot(q[0] - x, q[1] - y) < Math.hypot(l[m][0] - x, l[m][1] - y) ? i : m), 0) : 0, col = Math.ceil(Math.sqrt(n * 1.6));
    for (let k = 0; k < n; k++) { const i = d + k, p = l ? l[Math.max(0, Math.min(l.length - 1, k0 + (k >> 1) - (n >> 2)))].map((v) => v + (k % 2 ? 0.4 : -0.4)) : [x + (k % col - (col - 1) / 2) * 1.6, y + Math.floor(k / col) * 1.6]; garde.add(i); b.liberer(i); b.x[i] = b.butX[i] = p[0]; b.y[i] = b.butY[i] = p[1]; b.arrive[i] = 1; }
  };
  poser(0, soldats, de); if (ennemis) poser(N, ennemis, chez || vers); for (let i = 0; i < b.n; i++) if (!garde.has(i)) { b.liberer(i); b.etat[i] = ETAT.mort; b.vie[i] = 0; b.x[i] = b.y[i] = 0; }
  const r = suivre(b, M); for (let t = 0; t < 10; t++) b.avancer(); b.recevoir(0, { type: 'ordre', ordre, soldats: [...Array(soldats).keys()], x: vers[0], y: vers[1], ...(trace ? { trace } : {}) }); let calme = 0;
  while (b.temps < limite && calme < 50 && !b.fin) { b.avancer(); calme = b.missions.size ? 0 : calme + 1; } const q = r.fin(); q.arrivee = b.temps - 5; q.vol = Math.hypot(de[0] - vers[0], de[1] - vers[1]); return q;
}
