// Les secteurs : le champ de bataille grandit avec les troupes. Jusqu'à 500 soldats par camp on se bat
// dans le secteur de la ferme ; au-delà, dans le grand secteur : presque trois fois plus de terrain, trois
// lignes de tranchées par camp et six positions à prendre. Unités : celles du dessin (ECHELLE les met en mètres).

import * as F from './carte.js';
import { creerAlea } from './alea.js';

const arrondi = (l) => l.map((p) => p.map((v) => Math.round(v * 10) / 10)),
  L = 1760,
  H = 1060;

/** Une ligne à redans : des bouts droits, décalés, pour qu'un tir dans l'axe ne la prenne pas en enfilade. */
function redans(x0, x1, y, graine, amp = 13) {
  const A = creerAlea(graine),
    p = [[x0, y]];
  let x = x0,
    creux = false,
    h = y;
  while (x1 - x > 52) {
    x += 30 + A() * 10;
    p.push([x, h]);
    creux = !creux;
    h = y + Math.sin(x / 170 + graine) * 7 + (creux ? amp * (0.8 + A() * 0.4) : 0);
    x += 4.8;
    p.push([x, h]);
  }
  p.push([x1, h]);
  return arrondi(p);
}
/** La hauteur d'une ligne à cet endroit. */
const hauteur = (l, x) => {
  for (let i = 1; i < l.length; i++)
    if (x <= l[i][0]) {
      const [ax, ay] = l[i - 1],
        [bx, by] = l[i];
      return ay + ((by - ay) * (x - ax)) / (bx - ax || 1);
    }
  return l[l.length - 1][1];
};
/** Un boyau en zigzag, d'une ligne à l'autre : il s'arrête pile sur chacune. */
function boyau(a, b, x, graine) {
  const A = creerAlea(graine),
    x1 = x + (A() - 0.5) * 22,
    y0 = hauteur(a, x),
    y1 = hauteur(b, x1),
    p = [[x, y0]];
  for (let k = 1; k < 5; k++)
    p.push([x + ((x1 - x) * k) / 5 + (k % 2 ? 9 : -9), y0 + ((y1 - y0) * k) / 5 + (A() - 0.5) * 5]);
  p.push([x1, y1]);
  return arrondi(p);
}

function reseau(camp, [y1, y2, y3], poste, liaisons, arriere, graine) {
  const a = redans(56, 1704, y1, graine),
    b = redans(170, 1590, y2, graine + 1, 11),
    c = redans(400, 1370, y3, graine + 2, 10),
    sens = camp ? -1 : 1,
    bout = [poste[0], poste[1] - sens * 4],
    depart = [poste[0] + 16, hauteur(c, poste[0] + 16)],
    d = (k) => depart[1] + (bout[1] - depart[1]) * k;
  return [
    { camp, nom: 'premiere ligne', large: 2.6, points: a },
    { camp, nom: 'seconde ligne', large: 2.2, points: b },
    { camp, nom: 'troisieme ligne', large: 2.2, points: c },
    ...liaisons.map((x, k) => ({ camp, nom: 'boyau', large: 1.8, points: boyau(a, b, x, graine + 10 + k) })),
    ...arriere.map((x, k) => ({ camp, nom: 'boyau', large: 1.8, points: boyau(b, c, x, graine + 30 + k) })),
    {
      camp,
      nom: 'boyau du poste',
      large: 1.8,
      points: arrondi([depart, [poste[0] + 6, d(0.35)], [poste[0] + 9, d(0.68)], bout]),
    },
  ];
}

/** Une ceinture de barbelés, avec ses passages. */
function barbeles(y, bouts, graine) {
  const p = [];
  for (const [x0, x1] of bouts) for (let x = x0; x <= x1; x += 13.6) p.push([x, y + Math.sin(x / 115 + graine) * 8]);
  return arrondi(p);
}

function grandSecteur() {
  const postes = [
      [820, 964],
      [940, 96],
    ],
    A = creerAlea(77),
    crateres = Array.from(
      { length: 190 },
      () => arrondi([[A() * L, H * (0.5 + (A() + A() + A() - 1.5) * 0.36), 7 + A() * A() * 15]])[0],
    );
  return {
    nom: 'Grand secteur',
    l: L,
    h: H,
    POSTES: postes,
    CRATERES: crateres,
    TRANCHEES: [
      ...reseau(0, [706, 794, 880], postes[0], [180, 420, 690, 960, 1240, 1520], [500, 730, 1090, 1310], 11),
      ...reseau(1, [342, 254, 168], postes[1], [230, 470, 740, 1010, 1290, 1560], [540, 800, 1060, 1290], 61),
    ],
    BARBELES: [
      [
        ...barbeles(
          660,
          [
            [72, 330],
            [372, 800],
            [850, 1180],
            [1224, 1450],
            [1486, 1690],
          ],
          1,
        ),
        ...barbeles(
          636,
          [
            [430, 760],
            [900, 1140],
            [1270, 1410],
          ],
          1,
        ),
      ],
      [
        ...barbeles(
          402,
          [
            [72, 290],
            [330, 690],
            [742, 1100],
            [1150, 1500],
            [1540, 1690],
          ],
          4,
        ),
        ...barbeles(
          426,
          [
            [380, 650],
            [790, 1060],
            [1200, 1450],
          ],
          4,
        ),
      ],
    ],
    CRETES: [
      { x: 330, y: 530, rayon: 62, hauteur: 10 },
      { x: 1510, y: 536, rayon: 52, hauteur: 7 },
    ],
    GRANDS: [
      { x: 880, y: 528, r: 36 },
      { x: 1300, y: 512, r: 29 },
    ],
    FERMES: [
      { ...F.FERME, x: 600, y: 538 },
      { ...F.FERME, x: 1110, y: 540, retournee: true },
    ],
    POSITIONS: [
      { nom: 'Crête', type: 0, x: 330, y: 530, rayon: 42 },
      { nom: 'Ferme', type: 2, x: 600, y: 538, rayon: 38 },
      { nom: 'Grand cratère', type: 1, x: 880, y: 528, rayon: 38 },
      { nom: 'Hameau', type: 2, x: 1110, y: 540, rayon: 38, retourne: true },
      { nom: 'Carrière', type: 1, x: 1300, y: 512, rayon: 34 },
      { nom: 'Butte', type: 0, x: 1510, y: 536, rayon: 38 },
    ],
  };
}

export const SECTEURS = {
  ferme: {
    nom: 'Secteur de la ferme',
    l: 880,
    h: 760,
    TRANCHEES: F.TRANCHEES,
    BARBELES: F.BARBELES,
    CRATERES: F.CRATERES,
    POSTES: F.POSTES,
    POSITIONS: F.POSITIONS.map((p, type) => ({ ...p, type })),
    FERMES: [F.FERME],
    CRETES: [F.CRETE],
    GRANDS: [F.GRAND_CRATERE],
  },
  grand: grandSecteur(),
};
/** Le secteur qui convient à ce nombre de soldats par camp. */
export const secteurPour = (soldats) => (soldats > 500 ? 'grand' : 'ferme');
