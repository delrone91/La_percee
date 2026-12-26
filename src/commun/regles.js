// Toutes les valeurs à ajuster pendant les tests sont ici.

export const TICKS = 10; // calculs par seconde, et envois à chaque joueur
export const DT = 1 / TICKS;

export const VITESSE = { aller: 2.6, attaquer: 3.5, furtif: 1.8, fuite: 3.7, abri: 3.0 }; // m/s
export const FREIN_BARBELES = 0.16; // vitesse dans les barbelés
export const FREIN_PAROI = 0.5; // vitesse pour descendre ou grimper une paroi
export const SOLDAT_FURTIF = 3; // jusqu'à ce nombre, un groupe se faufile

/** À partir de quelle part d'abri on est à couvert. */
export const A_COUVERT = 0.5;
/** Profondeur, en mètres, à partir de laquelle une tranchée cache un homme : il n'en dépasse plus que la tête, puis plus rien de loin. */
export const PROFOND = { tete: 0.7, cache: 0.9 };

export const VUE = { loin: 60, pres: 22, tireur: 90 }; // mètres
export const TIR = {
  portee: 75,
  cadence: [2.6, 3.8], // secondes entre deux coups
  base: 0.46,
  chute: 29,
  plancher: 0.014, // chance de toucher = base * exp(-distance / chute) + plancher
  enMarche: 0.45,
  isole: 1.7, // en courant ; tireur seul et immobile
  porteeIsole: 66,
  porteeEnMarche: 45,
  embuscade: 18, // un homme caché attend que l'ennemi soit tout près
  couvert: 14, // à choisir, une cible à découvert plutôt qu'une en tranchée jusqu'à 14 m plus loin
  degats: [38, 112],
};
// Au fond d'une tranchée, on est très dur à toucher de loin. La protection fond quand l'ennemi approche : à
// `de` mètres ou moins elle ne vaut plus rien, et c'est du 50/50. À partir de `a` mètres, elle est entière.
export const ABRI = { protege: 0.92, de: 8, a: 40, cache: 0.35, accroupi: 0.65, enMouvement: 0.9 };
export const MELEE = {
  portee: 1.7,
  cadence: 0.8,
  base: 0.3, // au corps à corps, chacun a sa chance
  piocheur: 1.4, // sauf celui qui creuse, surpris la pelle à la main
  degats: [60, 120],
};
export const CHARGE = { flair: 13, arrive: 24 }; // en assaut, on court sur un ennemi à moins de 13 m ; une fois au but, 24 m
// Sous le feu, on se baisse et on vise moins bien : le stress monte à chaque balle proche, et redescend tout seul.
export const STRESS = {
  coup: 15,
  voisin: 0.6, // la part du coup ressentie par ceux d'à côté, jusqu'à 3 m
  rayon: 3,
  blesse: 22,
  mine: 45,
  max: 100,
  baisse: 9, // par seconde
  repos: 1.4, // et plus vite à l'abri
  rampe: 20, // à partir de 20 on se faufile, à 25 on s'inquiète, à 40 on se baisse même en assaut, à 55 on plie
  inquiet: 25,
  baisseEnAssaut: 40,
  plie: 55,
  gene: 170, // plus ce nombre est grand, moins le stress gêne le tir
};
// La peur ne prend que les isolés : à 3 ou moins, à découvert et sous un feu nourri, on court à l'abri.
export const PEUR = { groupe: 3, rayon: 15, calme: 15 };

export const CREUSER = 0.031; // mètres de tranchée par soldat et par seconde
export const PIEGER = {
  duree: 7,
  stock: 2,
  max: 12,
  ecart: 3.2,
  rayon: 3.8,
  declenche: 1.1,
  detecte: 6,
  degats: 135,
  peur: 9, // jusqu'où l'explosion fait peur
};
export const SOLDATS_MAX = 1000; // par camp
export const ESTIMATION = 20; // durée habituelle d'une bataille, en minutes : l'IA s'en sert pour choisir ses moments
export const COUPER = { duree: 5, rayon: 6.5, front: 14, groupe: 25 }; // jusqu'à 25 soldats, une seule brèche ; au-delà, une tous les 2 x 14 m au plus

export const POSITION = { prise: 8, abandon: 25, minimum: 3, vue: [115, 85, 110] };
export const POSTE = { rayon: 8, prise: 10, equipe: 8 };

export const ORDRES = ['aller', 'attaquer', 'cacher', 'creuser', 'pieger', 'couper'];

/** Ce que fait un soldat. Trois bits dans les messages : huit valeurs au plus. */
export const ETAT = { repos: 0, marche: 1, assaut: 2, cache: 3, creuse: 4, fuite: 5, mort: 6, genie: 7 };

/** Comment il se tient : c'est ce que l'affichage anime. */
export const POSE = {
  debout: 0,
  marche: 1,
  course: 2,
  accroupi: 3,
  furtif: 4,
  vise: 5,
  viseBas: 6,
  creuse: 7,
  melee: 8,
  mort: 9,
  genou: 10,
};

/** Temps, en secondes, pour que n soldats creusent une tranchée de cette longueur. */
export const dureeCreuser = (metres, n) => metres / (CREUSER * Math.max(1, n));
