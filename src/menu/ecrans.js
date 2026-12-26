// Les écrans gravés dans le mur. Chacun existe en deux mises en page : large et étroite.
// Positions en points du cadre : 1440 x 810, ou 720 x 1280.

import CARTE from '../../jeu/images/carte.svg';
import CARTE_GRAND from '../../jeu/images/carte-grand.svg';
import { SECTEURS, secteurPour } from '../commun/secteurs.js';

export const LARGE = { large: true, l: 1440, h: 810 },
  ETROIT = { large: false, l: 720, h: 1280 };
export const SECTIONS = {
  accueil: [0, 0],
  commandes: [-30, 0],
  preparation: [30, 0],
  reglages: [0, -20],
  fin: [60, 0],
};
export const JEU = 'La Percée';

const TROU = [
  [1046, 271],
  [1090, 282],
  [1125, 281],
  [1156, 268],
  [1168, 281],
  [1195, 273],
  [1211, 278],
  [1232, 281],
  [1236, 297],
  [1272, 316],
  [1267, 336],
  [1332, 365],
  [1347, 386],
  [1398, 409],
  [1428, 428],
  [1398, 474],
  [1375, 491],
  [1373, 535],
  [1364, 560],
  [1330, 580],
  [1313, 608],
  [1295, 609],
  [1254, 602],
  [1223, 629],
  [1180, 630],
  [1162, 652],
  [1107, 659],
  [1085, 683],
  [1040, 691],
  [1003, 689],
  [945, 682],
  [911, 673],
  [880, 674],
  [862, 645],
  [868, 600],
  [890, 548],
  [893, 500],
  [915, 462],
  [925, 415],
  [962, 384],
  [986, 379],
  [1035, 338],
];
const TROU_FIN = [
  [940, 144],
  [976, 153],
  [1007, 160],
  [1020, 154],
  [1054, 151],
  [1084, 136],
  [1101, 157],
  [1140, 151],
  [1155, 158],
  [1186, 152],
  [1189, 176],
  [1245, 205],
  [1236, 228],
  [1322, 266],
  [1345, 295],
  [1412, 338],
  [1402, 380],
  [1380, 444],
  [1378, 500],
  [1365, 523],
  [1316, 552],
  [1292, 585],
  [1217, 582],
  [1179, 619],
  [1120, 620],
  [1090, 650],
  [1022, 658],
  [995, 686],
  [940, 692],
  [900, 700],
  [835, 696],
  [770, 680],
  [728, 640],
  [722, 590],
  [706, 545],
  [712, 505],
  [710, 455],
  [710, 380],
  [727, 366],
  [775, 325],
  [795, 294],
  [857, 285],
  [923, 232],
];
const placer = (p, cx, cy, e, x, y) => p.map(([a, b]) => [x + (a - cx) * e, y + (b - cy) * e]);
const NOMS_OBJETS = {
  boussole: 'laiton',
  baionnette: 'lame',
  casque: 'tole',
  pelle: 'fer',
  barbeles: 'fil',
  sacoche: 'cuir',
  sifflet: 'laiton',
  cisaille: 'fer',
};

const image = (svg) => {
  const i = new Image();
  i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return i;
};
// La carte est relue comme une gravure : bleu, rouge, et le reste creusé.
const graver = (svg) =>
  image(
    svg
      .replaceAll('#154a9e', '#00ff00')
      .replaceAll('#8c1a10', '#0000ff')
      .replaceAll('#fff3d6', '#000000')
      .replace(/#(2a2013|241a0e|1f1810)/g, '#ff0000'),
  );
export const carte = graver(CARTE),
  carteGrand = graver(CARTE_GRAND);

/** Petit constructeur : on empile ce qui se dessine et ce qui se survole. Seuls les objets accrochés au
    mur ont un bruit de survol (`son`) ; un texte gravé ne fait du bruit qu'au clic.
    Les billes des curseurs tintent aussi, quand on les touche (menu.js). */
class Page {
  constructor(L, mesurer) {
    Object.assign(this, { l: L.l, h: L.h, plaques: [], objets: [], zones: [], dessins: [], trou: null });
    this.mesurer = mesurer;
  }
  texte(s, x, y, t, o) {
    this.dessins.push((g, e) => g.texte(typeof s === 'function' ? s(e) : s, x, y, t, o));
    return this;
  }
  petit(s, x, y, o) {
    this.dessins.push((g, e) => g.petit(typeof s === 'function' ? s(e) : s, x, y, o));
    return this;
  }
  lien(id, nom, s, x, y, t, action, o = {}) {
    const l = this.mesurer(s, t),
      x0 = o.align === 'right' ? x - l : o.align === 'center' ? x - l / 2 : x;
    this.dessins.push((g, e) => {
      g.texte(s, x, y, t, { encre: o.encre || 'noir', align: o.align });
      if (e.survol === id || (o.entoure && !e.survol))
        g.ovale(x0 - t * 0.42, y - t * 0.24, l + t * 0.84, t * 1.62, { e: Math.max(3.2, t * 0.1) });
    });
    this.zones.push({ id, type: 'bouton', nom, x: x0 - 16, y: y - 10, l: l + 32, h: t + 26, action });
    return this;
  }
  choix(id, nom, valeurs, x, y, { max = 420 } = {}) {
    this.petit(nom, x, y, { encre: 'noir' });
    let a = x + 2,
      b = y + 27;
    const t = 27;
    for (const v of valeurs) {
      const l = this.mesurer(v, t);
      if (a + l > x + max) {
        a = x + 2;
        b += 46;
      }
      const X = a,
        Y = b,
        z = `${id}:${v}`;
      this.dessins.push((g, e) => {
        const on = e.valeur(id) === v;
        g.texte(v, X, Y, t, { encre: on ? 'bleuFonce' : 'noir' });
        if (on) g.ovale(X - 13, Y - 6, l + 26, t + 17, { e: 3.6 });
        else if (e.survol === z)
          g.trait(
            [
              [X, Y + t + 4],
              [X + l * 0.5, Y + t + 6],
              [X + l, Y + t + 3],
            ],
            3,
            { force: 0.6 },
          );
      });
      this.zones.push({
        id: z,
        type: 'choix',
        groupe: id,
        valeur: v,
        nom: `${nom} : ${v}`,
        x: X - 11,
        y: Y - 9,
        l: l + 22,
        h: 46,
      });
      a += l + 30;
    }
    return b + 46;
  }
  curseur(id, nom, x, y, l = 330) {
    this.petit(nom, x, y, { gras: 500 });
    this.dessins.push((g, e) => {
      g.trait(
        [
          [x + 6, y + 42],
          [x + l - 6, y + 42],
        ],
        11,
        { encre: 'noir', force: 1.4 },
      );
      g.texte(String(e.valeur(id)), x + l + 18, y + 24, 32);
    });
    this.objets.push({
      nom: 'bille',
      cle: 'bille-' + id,
      x: x + l / 2,
      y: y + 42,
      ech: 1,
      z: 0.04,
      curseur: id,
      x0: x + 15,
      x1: x + l - 15,
    });
    this.zones.push({ id, type: 'curseur', nom, x, y: y + 22, l, h: 40, objets: ['bille-' + id] });
    return this;
  }
  objet(nom, x, y, ech, rot = 0, o = {}) {
    this.objets.push({ nom, x, y, ech, rot, ...o });
    return this;
  }
  lignes(l, x, x2, y, pas = 37) {
    l.forEach(([a, b], i) => {
      this.petit(a, x, y + i * pas, { encre: 'bleuFonce', gras: 700 });
      this.petit(b, x2, y + i * pas);
    });
    return y + l.length * pas;
  }
}

const accueil = (L, m, a) => {
  const p = new Page(L, m),
    items = L.large
      ? [
          ['nouvelle', '1', 'Nouvelle\nbataille', 212, 500, 40, 43, [40, 340, 350, 440], 'preparation', ['pelle']],
          ['commandes', '2', 'Commandes', 422, 618, 28, 35, [396, 340, 192, 380], 'commandes', ['sifflet', 'cordon']],
          ['reglages', '3', 'Réglages', 618, 618, 28, 35, [590, 392, 190, 326], 'reglages', ['sacoche']],
        ]
      : [
          ['nouvelle', '1', 'Nouvelle bataille', 262, 862, 34, 50, [40, 836, 640, 122], 'preparation', ['pelle']],
          ['commandes', '2', 'Commandes', 262, 1000, 28, 44, [40, 966, 640, 122], 'commandes', ['sifflet']],
          ['reglages', '3', 'Réglages', 262, 1134, 28, 44, [40, 1096, 640, 128], 'reglages', ['sacoche']],
        ];
  if (L.large) {
    p.plaques = [
      [192, 486, 200, 222],
      [400, 606, 384, 108],
    ];
    p.trou = TROU;
    p.objet('pioche', 938, 212, 1, -2.26, { titre: JEU.toUpperCase(), z: 0.16 })
      .objet('pelle', 116, 428, 1.02, 1.5)
      .objet('cordon', 424, 520, 0.88, 4, { z: 0.04 })
      .objet('sifflet', 458, 424, 0.92, -20, { z: 0.1 })
      .objet('sacoche', 686, 490, 1.0, 1.8);
  } else {
    p.plaques = [
      [236, 842, 424, 112],
      [236, 976, 424, 104],
      [236, 1106, 424, 104],
    ];
    p.trou = placer(TROU, 1145, 480, 1.06, 362, 540);
    p.objet('pioche', 610, 170, 0.7, -2.26, { titre: JEU.toUpperCase(), z: 0.16 })
      .objet('pelle', 88, 868, 0.52, 62)
      .objet('sifflet', 142, 1030, 0.72, -62)
      .objet('sacoche', 146, 1162, 0.58, -3);
  }
  for (const [id, n, s, x, y, tn, t, z, vers, objets] of items) {
    const deux = s.includes('\n'),
      l = Math.max(...s.split('\n').map((q) => m(q, t))),
      yt = y + tn * (deux ? 1.13 : 0.98);
    p.dessins.push((g, e) => {
      const on = e.survol ? e.survol === id : id === 'nouvelle';
      g.texte(n, x, y, tn, { encre: on ? 'bleuFonce' : 'noir' });
      g.texte(s, x, yt, t, { encre: on ? 'bleuFonce' : 'noir', interligne: 1.02 });
      if (on) g.ovale(x - 20, yt - 10, l + 40, t * (deux ? 2.05 : 1) + 24, { e: 4.6 });
    });
    p.zones.push({
      id,
      type: 'bouton',
      nom: s.replace('\n', ' '),
      x: z[0],
      y: z[1],
      l: z[2],
      h: z[3],
      action: () => a.aller(vers),
      objets,
      son: NOMS_OBJETS[objets[0]],
    });
  }
  // Couper le son des menus, sans quitter l'accueil. La bataille garde le sien.
  const [x, y] = L.large ? [212, 662] : [462, 1156],
    muet = (e) => e.valeur('sonMenu') === 'Non',
    texte = 'Son du menu : Oui',
    l = m(texte, 21);
  p.dessins.push((g, e) => {
    g.texte(`Son du menu : ${muet(e) ? 'Non' : 'Oui'}`, x, y, 21, {
      encre: muet(e) || e.survol === 'son-menu' ? 'bleuFonce' : 'noir',
    });
    if (e.survol === 'son-menu')
      g.trait(
        [
          [x, y + 27],
          [x + l * 0.5, y + 29],
          [x + l, y + 26],
        ],
        3,
        { force: 0.6 },
      );
  });
  p.zones.push({
    id: 'son-menu',
    type: 'bouton',
    nom: 'Son du menu',
    x: x - 8,
    y: y - 7,
    l: l + 16,
    h: 38,
    action: () => a.sonMenu(),
  });
  return p;
};

const commandes = (L, m, a) => {
  const p = new Page(L, m),
    O = [
      ['boussole', '1  Aller', 'Clic droit'],
      ['baionnette', '2  Attaquer', 'Touche A', 'Ou clic droit sur un ennemi'],
      ['casque', '3  Se cacher', 'Touche C'],
      ['pelle', '4  Creuser', 'Touche T'],
      ['barbeles', '5  Piéger', 'Touche P'],
    ],
    POSE = {
      boussole: [0.66, 0, 0, 14],
      baionnette: [0.52, -45, -36, 36],
      casque: [0.72, 6, 0, -4],
      pelle: [0.42, -42, 22, -22],
      barbeles: [0.76, 0, 0, 2],
    };
  const S = [
    [
      'Choisir ses soldats',
      [
        ['Clic', 'Un soldat'],
        ['Cadre à la souris', 'Tous ceux du cadre'],
        ['Maj + clic', 'En ajouter, en retirer'],
        ['Maj + chiffre', 'Enregistrer un groupe'],
        ['Chiffre', 'Rappeler ce groupe'],
      ],
    ],
    [
      'Bouger la caméra',
      [
        ['Z Q S D', 'Se déplacer'],
        ['Maj + Z Q S D', 'Se déplacer vite'],
        ['Molette', 'Zoomer sur un soldat'],
        ['Clic molette', 'Tourner et incliner'],
        ['Touche V', 'Voir par ses yeux'],
      ],
    ],
    [
      'Enchaîner',
      [
        ['Maj + clic droit', 'Ajouter une étape'],
        ['Touche F', 'Couper les barbelés'],
        ['Clic sur un tracé', 'Y aider ou l’annuler'],
        ['Échap', 'Annuler'],
        ['Espace', 'Voir la dernière alerte'],
      ],
    ],
  ];
  const outil = (i, x, y, e = 1) => {
    const [n, s, t, aussi] = O[i],
      [k, r, dx, dy] = POSE[n];
    p.objet(n, x + 86 * e + dx * e, y + 86 * e + dy * e, k * e, r, { cle: n })
      .texte(s, x + 18 * e, y + 176 * e, 31)
      .petit(t, x + 20 * e, y + 176 * e + 38, { encre: 'bleuFonce', gras: 700 });
    if (aussi)
      p.petit((v) => (v.valeur('clicEnnemi') === 'Attaquer' ? aussi : ''), x + 20 * e, y + 176 * e + 61, { t: 15 });
    p.zones.push({
      id: n,
      type: 'objet',
      nom: `${s} : ${t}`,
      x,
      y,
      l: 180 * e,
      h: 176 * e + 60,
      objets: [n],
      son: NOMS_OBJETS[n],
    });
  };
  const T = 'Garde le clic droit sur le terrain : les outils viennent autour de la souris.';
  if (L.large) {
    p.plaques = [[62, 58, 1316, 696]];
    p.texte('Commandes', 110, 88, 72)
      .texte(T, 500, 112, 22)
      .lien('retour', 'Retour', 'Retour', 1328, 102, 34, () => a.aller('accueil'), { align: 'right' });
    for (let i = 0; i < 5; i++) outil(i, 100 + 250 * i, 166);
    [
      [112, 280],
      [540, 700],
      [956, 1124],
    ].forEach(([x, x2], i) => {
      p.texte(S[i][0], x, 472, 32);
      p.lignes(S[i][1], x, x2, 520);
    });
  } else {
    p.plaques = [[28, 28, 664, 1224]];
    p.texte('Commandes', 66, 62, 60)
      .lien('retour', 'Retour', 'Retour', 652, 76, 32, () => a.aller('accueil'), { align: 'right' })
      .texte(T, 68, 138, 21, { max: 580 });
    [
      [66, 196],
      [266, 196],
      [466, 196],
      [166, 396],
      [366, 396],
    ].forEach(([x, y], i) => outil(i, x, y, 0.72));
    let y = 606;
    for (const [t, l] of S) {
      p.texte(t, 68, y, 30);
      y = p.lignes(l, 68, 300, y + 43, 30) + 15;
    }
  }
  return p;
};

const pageReglages = (L, m, a) => {
  const p = new Page(L, m),
    son = (x, y) => {
      p.texte('Son', x, y, 38);
      [
        ['musique', 'Musique'],
        ['bruits', 'Bruits de bataille'],
        ['voix', 'Voix des soldats'],
      ].forEach(([i, n], k) => p.curseur(i, n, x, y + 58 + 78 * k));
    },
    cam = (x, y) => {
      p.texte('Caméra', x, y, 38).curseur('camera', 'Vitesse', x, y + 58);
      p.choix('bords', 'Bouger en touchant les bords de l’écran', ['Oui', 'Non'], x, y + 146);
    },
    img = (x, y) => {
      p.texte('Image', x, y, 38);
      p.choix('qualite', 'Qualité', ['Légère', 'Normale', 'Belle'], x, y + 58);
      p.choix('plein', 'Plein écran', ['Oui', 'Non'], x, y + 150);
    },
    ord = (x, y) => {
      p.texte('Ordres', x, y, 38);
      p.choix('clicEnnemi', 'Clic droit sur un ennemi', ['Aller', 'Attaquer'], x, y + 58);
    },
    lec = (x, y) => {
      p.texte('Lecture', x, y, 38);
      p.choix('taille', 'Taille du texte', ['Normale', 'Grande'], x, y + 58);
      p.choix('camps', 'Couleurs des camps', ['Bleu et rouge', 'Bleu et jaune'], x, y + 150);
    };
  if (L.large) {
    p.plaques = [[62, 58, 1316, 696]];
    p.texte('Réglages', 110, 88, 72)
      .objet('sacoche', 262, 306, 1.18, -1.5)
      .lien('retour', 'Retour', 'Retour', 112, 652, 34, () => a.aller('accueil'));
    p.zones.push({
      id: 'sacoche',
      type: 'objet',
      nom: 'Sacoche',
      x: 143,
      y: 207,
      l: 238,
      h: 198,
      objets: ['sacoche'],
      son: 'cuir',
    });
    son(540, 100);
    cam(540, 420);
    img(1000, 100);
    lec(1000, 420);
    ord(112, 450);
  } else {
    p.plaques = [[28, 28, 664, 1224]];
    p.texte('Réglages', 66, 62, 60).lien('retour', 'Retour', 'Retour', 652, 76, 32, () => a.aller('accueil'), {
      align: 'right',
    });
    son(68, 150);
    cam(68, 460);
    img(68, 716);
    ord(400, 716);
    lec(68, 966);
  }
  return p;
};

export const IA = {
  Prudente: ['prudente', 'Elle creuse, tient sa ligne et attend ton erreur.'],
  Équilibrée: ['equilibree', 'Elle défend sa ligne et perce quand elle trouve une faille.'],
  Agressive: ['agressive', 'Elle attaque tôt et souvent, quitte à dégarnir sa ligne.'],
};
const preparation = (L, m, a) => {
  const p = new Page(L, m),
    G = L.large,
    [cx, cy, e] = G ? [100, 72, 774 / 880] : [60, 60, 600 / 880],
    X = (v) => cx + ((v - 100) * e) / (774 / 880),
    Y = (v) => cy + ((v - 72) * e) / (774 / 880),
    t = G ? 24 : 22;
  const grand = (q) => secteurPour(Number(q.valeur('soldats'))) === 'grand',
    noms = [];
  p.dessins.push((g, q) => {
    if (grand(q)) {
      // Le grand secteur, d'après ses vraies données : les noms suivent les positions.
      const S = SECTEURS.grand,
        k = (880 * e) / S.l,
        x0 = cx,
        y0 = cy + (760 * e - S.h * k) / 2,
        u = (v) => x0 + v * k,
        w = (v) => y0 + v * k,
        t2 = t * 0.84,
        nom = (s, x, y, encre, align = 'center') => g.texte(s, u(x), w(y), t2, { encre, align });
      g.image(carteGrand, x0, y0, S.l * k, S.h * k, 0.95);
      for (const o of S.POSITIONS) nom(G ? o.nom : o.nom.replace('Grand cratère', 'Cratère'), o.x, o.y + o.rayon + 12);
      nom(G ? 'Poste ennemi' : 'Ennemi', S.POSTES[1][0] + 66, S.POSTES[1][1] - 52, 'rougeFonce', 'left');
      nom(G ? 'Ton poste de commandement' : 'Ton poste', S.POSTES[0][0] + 66, S.POSTES[0][1] - 46, 'bleuFonce', 'left');
      nom('Lignes ennemies', 60, 176, 'rougeFonce', 'left');
      nom('Tes lignes', 60, 846, 'bleuFonce', 'left');
      return;
    }
    g.image(carte, cx, cy, 880 * e, 760 * e, 0.95);
    const x = X(487),
      y = Y(405),
      r = (29 * e) / 0.88,
      c = (q2) => {
        const l = [];
        for (let i = 0; i <= 40; i++) {
          const k = (i / 40) * 6.283;
          l.push([x + Math.cos(k) * q2, y + Math.sin(k) * q2]);
        }
        return l;
      };
    g.trait(c(r), 4, { encre: 'noir' });
    g.trait(c(r * 0.55), 2, { encre: 'noir', force: 0.6 });
    for (const [s, a, b, encre] of noms) g.texte(s, X(a), Y(b), t, { encre });
  });
  noms.push(
    ['Poste ennemi', 604, 122, 'rougeFonce'],
    ['Ligne ennemie', 112, 218, 'rougeFonce'],
    [G ? 'Ferme en ruine' : 'Ferme', 684, 400],
    ['Crête', 236, 392],
    ['Grand cratère', 424, 334],
    ['Ta ligne', 112, 570, 'bleuFonce'],
    [G ? 'Ton poste de commandement' : 'Ton poste', 490, 652, 'bleuFonce'],
  );
  const choix = (x, y, w, s) => {
    p.texte((q) => (grand(q) ? (G ? 'Grand\nsecteur' : 'Grand secteur') : 'Secteur de la ferme'), x, y, s, {
      max: w,
      interligne: 1.0,
    });
    const h = y + s * (G ? 2.1 : 1.15);
    p.petit('Prends le poste ennemi avant qu’il ne prenne le tien.', x + 2, h + 6, { t: 16, max: w, interligne: 1.35 });
    let b = p.choix('soldats', 'Soldats par camp', ['50', '100', '200', '500', '1000'], x + 2, h + (G ? 68 : 38), {
      max: w + 30,
    });
    b = p.choix('ia', 'Caractère de l’IA', Object.keys(IA), x + 2, b + (G ? 14 : 6), { max: w + 30 });
    p.petit((q) => IA[q.valeur('ia')][1], x + 2, b + 2, { t: 16, max: w, interligne: 1.35 });
    p.petit('Une bataille dure environ 20 minutes.', x + 2, b + (G ? 74 : 56), { t: 16, max: w });
    return b + (G ? 110 : 92);
  };
  if (G) {
    p.plaques = [
      [62, 58, 856, 694],
      [950, 58, 432, 694],
    ];
    choix(988, 80, 356, 54);
    p.lien('lancer', 'Lancer la bataille', 'Lancer la bataille', 1166, 604, 46, () => a.lancer(), {
      encre: 'bleuFonce',
      align: 'center',
      entoure: true,
    }).lien('retour', 'Retour', 'Retour', 990, 692, 26, () => a.aller('accueil'));
  } else {
    p.plaques = [
      [28, 28, 664, 560],
      [28, 624, 664, 628],
    ];
    const b = choix(66, 652, 580, 46);
    p.lien('lancer', 'Lancer la bataille', 'Lancer la bataille', 360, Math.min(b + 18, 1110), 46, () => a.lancer(), {
      encre: 'bleuFonce',
      align: 'center',
      entoure: true,
    }).lien('retour', 'Retour', 'Retour', 66, 1192, 28, () => a.aller('accueil'));
  }
  return p;
};

const RAISONS = {
  poste: (v) => (v ? 'Le poste de commandement\nennemi est à toi.' : 'Ton poste de commandement\nest tombé.'),
  aneanti: (v) => (v ? 'Il n’y a plus personne\nen face.' : 'Il ne te reste\nplus un soldat.'),
  temps: (v, t) => `Le temps est écoulé. ${v ? 'Tu tiens' : 'L’ennemi tient'}\n${v ? t : 100 - t} % du terrain.`,
};
export const minutes = (s) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fin = (L, m, a) => {
  const p = new Page(L, m),
    f = (g) => (e) => g(e.fin),
    [x, y, pl] = L.large ? [110, 96, [[80, 72, 512, 690]]] : [70, 700, [[28, 640, 664, 612]]];
  p.plaques = pl;
  p.trou = L.large ? TROU_FIN : placer(TROU_FIN, 1060, 420, 0.86, 360, 330);
  p.texte(
    f((r) => (r.victoire ? 'Victoire' : 'Défaite')),
    x - 4,
    y,
    L.large ? 132 : 108,
    {},
  ).texte(
    f((r) => (RAISONS[r.raison] || RAISONS.poste)(r.victoire, r.terrain)),
    x + 2,
    y + (L.large ? 142 : 118),
    27,
  );
  const q = [
    [(r) => minutes(r.temps), 'durée de la bataille'],
    [(r) => `${r.debout} sur ${r.total}`, 'de tes soldats sont debout'],
    [(r) => `${r.creuse} m`, 'de tranchées creusées'],
  ];
  q.forEach(([v, n], i) => {
    const X = L.large ? x : x + (i % 2) * 300,
      Y = L.large ? y + 240 + i * 92 : y + 208 + (i >> 1) * 92;
    p.texte(f(v), X, Y, 48).petit(n, X + 2, Y + 54, { t: 16 });
  });
  const Y = L.large ? 654 : 1130;
  p.lien('rejouer', 'Rejouer', 'Rejouer', x + 14, Y, 44, () => a.aller('preparation'), {
    encre: 'bleuFonce',
    entoure: true,
  }).lien('accueil', 'Accueil', 'Accueil', x + 214, Y + 8, 34, () => a.aller('accueil'));
  p.objet('casque', L.large ? 690 : 600, L.large ? 700 : 640, L.large ? 1.0 : 0.8, -24, {
    z: 0.35,
    ry: 0.35,
    rx: 0.35,
  });
  p.zones.push({
    id: 'casque',
    type: 'objet',
    nom: 'Casque',
    x: L.large ? 590 : 510,
    y: L.large ? 590 : 550,
    l: 200,
    h: 200,
    objets: ['casque'],
    son: 'tole',
  });
  return p;
};

export const ECRANS = { accueil, commandes, reglages: pageReglages, preparation, fin };
export const TITRES = {
  accueil: JEU,
  commandes: 'Commandes',
  reglages: 'Réglages',
  preparation: 'Préparer la bataille',
  fin: 'Fin de bataille',
};
