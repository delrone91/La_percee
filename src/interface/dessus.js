// Tout ce qui est écrit ou tracé par-dessus le terrain : les ordres en cours, les tranchées prévues, le
// dessin à la craie, les étiquettes. On lit l'état du jeu, on ne le change pas.

import { POSITIONS, POSTES, echantillonner } from '../commun/terrain.js';
import { borner } from '../commun/alea.js';
import { cadre } from './cadre.js';
import { etiquetteGroupe, etiquetteSeul } from './noms.js';
import { reseau } from './reseau.js';
import * as Trace from './trace.js';

const $ = (id) => document.getElementById(id);
const NOM_DE = {
  aller: 'Aller',
  attaquer: 'Attaquer',
  cacher: 'Se cacher',
  creuser: 'Creuser',
  pieger: 'Piéger',
  couper: 'Couper',
};
const LOIN = 48; // à cette distance de la caméra, les lieux portent leur nom
const TIRETS = ' stroke-dasharray="15 11"';
const n1 = (v) => v.toFixed(1),
  f = (p) => `${n1(p.x)} ${n1(p.y)}`;

export class Dessus {
  constructor(jeu, camp) {
    this.jeu = jeu;
    this.camp = camp;
    this.etiquettes = new Map(); // les étiquettes à l'écran, gardées d'une image à l'autre
    this.contours = {}; // les contours calculés, gardés tant que les tranchées ne changent pas
  }

  /** Où tombe un point du terrain à l'écran. */
  #P = (x, y, z = 0.15) => this.jeu.scene.camera.versEcran(x, y, z);

  dessiner() {
    this.traits = [];
    if (this.jeu.yeux.actif) {
      // On voit ce qu'il voit : ni noms, ni flèches. Seulement la cible de la roue.
      this.#roue();
      $('craie').innerHTML = this.traits.join('');
      return;
    }
    this.utiles = new Set();
    const buts = this.#ordresEnCours();
    this.#tranchees();
    this.#chantier();
    this.jeu.forme.afficher(!this.jeu.trace && this.jeu.chantier === null);
    this.#troupes();
    if (this.jeu.trace) this.#dessin();
    this.#roue();
    this.#cadre();
    this.#mines();
    $('craie').innerHTML = this.traits.join('');
    this.#selection(buts);
    this.#lieux();
    for (const [id, e] of this.etiquettes)
      if (!this.utiles.has(id)) {
        e.remove();
        this.etiquettes.delete(id);
      }
  }

  effacer() {
    $('etiquettes').innerHTML = '';
    $('craie').innerHTML = '';
  }

  // --- à la craie ---------------------------------------------------------------------------

  /** Un trait clair doublé d'une ombre : il se lit sur la boue comme sur l'herbe. */
  #trait = (d, large, tirets = '') => {
    this.traits.push(
      `<path class="ombre" d="${d}" stroke-width="${large * 1.7}"/><path d="${d}" stroke-width="${large}"${tirets}/>`,
    );
  };

  /** Une flèche courbe d'un point à l'autre de l'écran. */
  #fleche(p, q) {
    const mx = (p.x + q.x) / 2 + (q.y - p.y) * 0.12,
      my = (p.y + q.y) / 2 - (q.x - p.x) * 0.12;
    this.#trait(`M${f(p)} Q${n1(mx)} ${n1(my)} ${f(q)}`, 5, TIRETS);
  }

  /** Le rond barré d'une croix, là où l'on va. */
  #but({ x, y }) {
    this.#trait(
      `M${n1(x + 30)} ${n1(y - 4)} a30 19 0 1 1 -9 -11 M${n1(x - 9)} ${n1(y)} h18 M${n1(x)} ${n1(y - 7)} v14`,
      4.5,
    );
  }

  /** Les étapes de chaque groupe choisi. Renvoie les buts affichés, pour que les étiquettes les évitent. */
  #ordresEnCours() {
    const { etat, choisis } = this.jeu,
      buts = [],
      groupes = new Map(),
      chantiers = new Set();
    for (const i of choisis) {
      const m = etat.missionDe.get(i);
      if (!m) continue;
      if (!groupes.has(m.id)) groupes.set(m.id, [m, []]);
      groupes.get(m.id)[1].push(i);
    }
    for (const [m, membres] of groupes.values()) {
      let depart = this.jeu.centre(membres);
      m.etapes.slice(m.courant).forEach((e, k) => {
        const p = this.#P(...depart),
          q = this.#P(e.x, e.y),
          surPlace = e.type === 'creuser' && !k, // la tranchée en chantier est déjà tracée
          chantier = e.type === 'creuser' ? this.jeu.terrain.tranchees.get(e.tranchee)?.chantier : undefined;
        depart = [e.x, e.y];
        if (chantiers.has(chantier)) return; // une seule étiquette par chantier, même creusé par dix équipes
        if (!p.devant || !q.devant) return;
        if (!surPlace && Math.hypot(p.x - q.x, p.y - q.y) > 34) this.#fleche(p, q);
        if (!surPlace) this.#but(q);
        buts.push(q);
        if (chantier !== undefined) chantiers.add(chantier);
        this.#etiquette(`m${m.id}-${m.courant + k}`, NOM_DE[e.type], q.x + 38, q.y - 20, 'choisie');
      });
    }
    return buts;
  }

  /** L'avant de chaque troupe en marche, et les deux poignées qui changent sa largeur et sa direction. */
  #troupes() {
    const { forme, souris, trace } = this.jeu;
    if (trace) return;
    for (const m of forme.troupes()) {
      const { x, y, angle, large, profond } = forme.disposition(m),
        dx = Math.cos(angle),
        dy = Math.sin(angle),
        point = (u, v) => this.#P(x + dx * u - dy * v, y + dy * u + dx * v),
        devant = profond / 2 + 2.2,
        pointe = Math.min(3, 1 + large * 0.1),
        ligne = [
          point(devant, -large / 2 - 1),
          point(devant, -pointe),
          point(devant + pointe * 0.8, 0),
          point(devant, pointe),
          point(devant, large / 2 + 1),
        ];
      if (ligne.every((p) => p.devant)) this.#trait('M' + ligne.map(f).join('L'), 4);
    }
    const vive = forme.tenue ? null : forme.sous(souris);
    for (const q of forme.poignees()) {
      const p = this.#P(q.x, q.y);
      if (!p.devant) continue;
      const active = vive
        ? vive.mission === q.mission && vive.cote === q.cote
        : forme.tenue && forme.prise.cote === q.cote && forme.prise.mission === q.mission;
      this.traits.push(
        `<path class="poignee-bord" d="M${f(p)}h.01"/><path class="poignee${active ? ' vive' : ''}" d="M${f(p)}h.01"/>`,
      );
    }
  }

  /** Les tranchées prévues du joueur, un réseau par chantier ; celui sur lequel il a cliqué est plus épais. */
  #tranchees() {
    const miennes = [...this.jeu.terrain.tranchees.values()].filter((t) => t.camp === this.camp),
      prevues = miennes.filter((t) => t.prevue),
      chantiers = new Map();
    this.creusees = miennes.filter((t) => !t.prevue).map((t) => ({ pts: t.ech, large: t.large }));
    for (const t of prevues) chantiers.set(t.chantier, [...(chantiers.get(t.chantier) || []), t]);
    const contours = this.#garder('prevues', [this.creusees.length, ...prevues], () =>
      [...chantiers.values()].flatMap((l) => {
        const r = reseau(
          l.map((t) => ({ pts: t.ech, large: t.large })),
          this.creusees,
        );
        return l.map((t, k) => ({ t, ...r[k] }));
      }),
    );
    for (const { t, bords, axe } of contours)
      this.#fosse(bords, axe, t.prof, t.chantier === this.jeu.chantier ? 1.8 : 1);
  }

  /** Refait un calcul seulement si une des valeurs dont il dépend a changé. */
  #garder(nom, valeurs, calcul) {
    const c = this.contours[nom];
    if (c && c.valeurs.length === valeurs.length && c.valeurs.every((v, i) => v === valeurs[i])) return c.resultat;
    const resultat = calcul();
    this.contours[nom] = { valeurs, resultat };
    return resultat;
  }

  /** Une tranchée prévue : ses bords et son axe en pointillés. Ce qui est déjà creusé ne se dessine plus. */
  #fosse(bords, axe, prof = null, epais = 1) {
    const chemin = (morceaux) => {
      let d = '';
      for (const m of morceaux) {
        let vide = true;
        for (const [x, y, i] of m) {
          const q = prof && prof[i] > 240 ? null : this.#P(x, y);
          if (q && q.devant) d += (vide ? 'M' : 'L') + f(q);
          vide = !q || !q.devant;
        }
      }
      return d;
    };
    const b = chemin(bords),
      a = chemin(axe);
    if (b) this.#trait(b, 4.5 * epais);
    if (a) this.#trait(a, 3.5 * epais, ' stroke-dasharray="14 16"');
  }

  /** Les tranchées en train d'être dessinées, et les points où s'accrocher. */
  #dessin() {
    const { jeu } = this,
      t = jeu.trace,
      n = jeu.choisis.size;
    if (!n) return jeu.annulerTrace();
    t.placerAttaches(this.#P);
    const pretes = t.pretes(),
      total = pretes.reduce((a, q) => a + Trace.longueur(q), 0) || 1,
      points = t.attaches.map((a) => `M${n1(a.px)} ${n1(a.py)}h.01`).join('');
    if (points) this.traits.push(`<path class="attache-bord" d="${points}"/><path class="attache" d="${points}"/>`);
    const k = borner(60 / jeu.scene.camera.v.d, 0.45, 1.6),
      libre = !t.geste || t.geste.bouge,
      vifs = jeu.souris.dedans && libre ? [t.attache(jeu.souris, t.geste ? t.geste.o.brut[0] : null)] : [];
    const larges = t.liste.map((o) => {
        const part = (n * Trace.longueur(o.points)) / total;
        return n === 1 ? 1.5 : part >= 40 ? 2.2 : 1.8;
      }),
      contours = this.#garder('dessin', [this.creusees.length, ...larges, ...t.liste.map((o) => o.points)], () =>
        reseau(
          t.liste.map((o, k) => ({ pts: o.points.length > 1 ? echantillonner(o.points) : o.points, large: larges[k] })),
          this.creusees,
        ),
      );
    for (const { bords, axe } of contours) this.#fosse(bords, axe);
    for (const o of t.liste) {
      const q = this.#P(...o.points[o.points.length - 1]),
        z = o === t.liste[t.liste.length - 1] ? 1 : 0.6,
        rx = 38 * k * z,
        ry = 26 * k * z;
      this.#trait(`M${n1(q.x + rx)} ${n1(q.y)} a${rx} ${ry} 0 1 1 -1 -6`, 4.5 * (0.5 + z / 2));
      vifs.push(t.attaches.find((a) => Math.hypot(a.x - o.brut[0][0], a.y - o.brut[0][1]) < 0.1));
    }
    // Le point auquel on va s'accrocher, et ceux dont on est parti, s'allument.
    for (const a of vifs) {
      if (!a) continue;
      this.traits.push(`<path class="attache-vive" d="M${n1(a.px)} ${n1(a.py)}h.01"/>`);
      this.#trait(`M${n1(a.px + 19)} ${n1(a.py)} a19 19 0 1 1 -1 -5`, 4);
    }
    $('mesure').textContent = pretes.length
      ? Trace.resumer(pretes, n)
      : 'Dessine une ou plusieurs tranchées, ou clique point par point';
    $('oui-creuser').hidden = !pretes.length;
    $('effacer-trace').hidden = !t.liste.length;
  }

  /** Pendant que la roue est ouverte : d'où l'on part, et où l'on ira. */
  #roue() {
    const { roue } = this.jeu;
    if (!roue.ouverte) return;
    if (roue.depart) this.#fleche({ x: roue.depart[0], y: roue.depart[1] }, roue.cible);
    this.#but(roue.cible);
  }

  #cadre() {
    const c = this.jeu.cadre;
    if (!c) return;
    const l = Math.abs(c.x1 - c.x0),
      h = Math.abs(c.y1 - c.y0);
    if (l + h > 6) this.#trait(`M${Math.min(c.x0, c.x1)} ${Math.min(c.y0, c.y1)} h${l} v${h} h${-l} Z`, 3);
  }

  #mines() {
    if (this.jeu.scene.camera.v.d >= 130) return;
    for (const m of this.jeu.etat.mines) {
      const { x, y, devant } = this.#P(m.x, m.y);
      if (devant)
        this.traits.push(
          `<path d="M${x - 7} ${y - 5} l14 10 M${x + 7} ${y - 5} l-14 10" stroke="${m.amie ? '#9ccaff' : 'var(--ennemi)'}" stroke-width="4"/>`,
        );
    }
  }

  // --- étiquettes ---------------------------------------------------------------------------

  /** Le nom ou le nombre des soldats choisis, et le numéro de chaque groupe. */
  #selection(buts) {
    const { etat, choisis, groupes } = this.jeu,
      l = [...choisis],
      seul = l.length === 1,
      actif = this.jeu.groupeActif();
    if (l.length) {
      const e = seul ? { ...this.#P(etat.x[l[0]], etat.y[l[0]], 2.6) } : this.#coin(l),
        recouvre = (q) => Math.abs(q.x - e.x) < 200 && Math.abs(q.y - 20 - (e.y - 34)) < 34;
      for (let k = 0; k < 12 && buts.some(recouvre); k++) e.y -= 10;
      const m = seul && etat.missionDe.get(l[0]),
        texte = seul ? etiquetteSeul(l[0], m && m.etapes[m.courant].type) : etiquetteGroupe(l.length);
      this.#etiquette('choix', texte, e.x + (seul ? 26 : 38), e.y - 34, 'choisie');
      if (actif) this.#etiquette('n' + actif, String(actif), e.x + (seul ? -12 : 0), e.y - 34, 'numero choisi');
    }
    for (const [k, g] of groupes) {
      if (k === actif) continue;
      const e = this.#coin([...g]);
      this.#etiquette('n' + k, String(k), e.x, e.y - 34, 'numero');
    }
  }

  /** Les positions et les postes : leur nom, et à qui ils sont. */
  #lieux() {
    const { etat, scene } = this.jeu,
      loin = scene.camera.v.d > LOIN,
      genre = (camp) => 'lieu ' + (camp === this.camp ? 'choisie' : camp >= 0 ? 'adverse' : '');
    POSITIONS.forEach((p, k) => {
      const t = etat.positions[k],
        e = this.#P(p.x, p.y, 9.5);
      if (t && e.devant && loin) this.#etiquette('p' + k, p.nom, e.x, e.y, genre(t[0]));
    });
    POSTES.forEach((p, k) => {
      const v = etat.prise[k === this.camp ? 0 : 1],
        e = this.#P(p.x, p.y, 9),
        nom = k === this.camp ? 'Ton poste' : 'Poste ennemi';
      if (e.devant && (v > 0.01 || loin))
        this.#etiquette('c' + k, v > 0.01 ? `${nom} : pris à ${Math.round(v * 100)} %` : nom, e.x, e.y, genre(k));
    });
  }

  /** Le coin en haut à gauche d'un groupe ; s'il est très étalé, plutôt son milieu. */
  #coin(l) {
    const { etat } = this.jeu;
    let x = Infinity,
      y = Infinity,
      X = -Infinity,
      sx = 0,
      sy = 0;
    for (const i of l) {
      const p = this.#P(etat.x[i], etat.y[i], 2.4);
      x = Math.min(x, p.x);
      X = Math.max(X, p.x);
      y = Math.min(y, p.y);
      sx += p.x;
      sy += p.y;
    }
    return X - x > 620 ? { x: sx / l.length - 40, y: sy / l.length - 30 } : { x, y };
  }

  #etiquette(id, texte, x, y, genre) {
    this.utiles.add(id);
    let e = this.etiquettes.get(id);
    if (!e) {
      e = document.createElement('div');
      this.etiquettes.set(id, e);
      $('etiquettes').append(e);
    }
    const c = genre.startsWith('numero') ? genre : 'etiquette ' + genre,
      dedans = x > -60 && x < cadre.l + 60 && y > -40 && y < cadre.h + 40;
    if (e.className !== c) e.className = c;
    if (e.textContent !== texte) e.textContent = texte;
    e.style.display = dedans ? '' : 'none';
    e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateX(${genre.startsWith('lieu') ? '-50%' : '0'})`;
  }

  // --- barre du bas -------------------------------------------------------------------------

  /** Le chantier sur lequel on a cliqué : où il en est, et de quoi l'aider ou l'abandonner. */
  #chantier() {
    const { jeu } = this,
      l = jeu.chantierChoisi();
    $('chantier').hidden = !l;
    if (!l) return;
    const id = jeu.chantier,
      plusieurs = l.length > 1,
      points = l.flatMap((t) => [...t.prof]),
      fait = Math.round((points.reduce((a, v) => a + v, 0) / points.length / 255) * 100),
      metres = Math.round(l.reduce((a, t) => a + Trace.longueur(t.ech), 0)),
      n = jeu.etat.amis().filter((i) => jeu.creuse(i, id)).length,
      renforts = [...jeu.choisis].filter((i) => !jeu.etat.mort[i] && !jeu.creuse(i, id)).length,
      s = plusieurs ? 's' : '',
      nom = plusieurs ? `${l.length} tranchées, ${metres} m` : `Tranchée de ${metres} m`;
    $('avancement').textContent =
      `${nom}, ${fait ? `creusée${s} à ${fait} %` : `pas commencée${s}`}, ${n} soldat${n > 1 ? 's' : ''}`;
    $('rejoindre').hidden = !renforts;
    $('rejoindre').textContent = renforts > 1 ? `Envoyer ${renforts} soldats` : 'Envoyer 1 soldat';
    $('annuler-tranchee').textContent = plusieurs ? `Annuler les ${l.length} tranchées` : 'Annuler la tranchée';
  }
}
