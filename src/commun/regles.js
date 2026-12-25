// Toutes les valeurs à ajuster pendant les tests sont ici.

export const TICKS = 10;                 // calculs par seconde, et envois à chaque joueur
export const DT = 1 / TICKS;

export const VITESSE = { aller: 2.6, attaquer: 3.5, furtif: 1.8, fuite: 3.7, abri: 3.0 };   // m/s
export const FREIN_BARBELES = 0.16;      // vitesse dans les barbelés
export const FREIN_PAROI = 0.5;          // vitesse pour descendre ou grimper une paroi
export const SOLDAT_FURTIF = 3;          // jusqu'à ce nombre, un groupe se faufile

export const VUE = { loin: 60, pres: 22, tireur: 90 };   // mètres
export const TIR = {
  portee: 75, cadence: [2.6, 3.8],       // secondes entre deux coups
  base: 0.46, chute: 29, plancher: 0.014, // chance de toucher = base * exp(-distance / chute) + plancher
  enMarche: 0.45, isole: 1.7,            // en courant ; tireur seul et immobile
  degats: [38, 112],
};
// Au fond d'une tranchée, on est très dur à toucher de loin. La protection fond quand l'ennemi approche : à
// `de` mètres ou moins elle ne vaut plus rien, et c'est du 50/50. À partir de `a` mètres, elle est entière.
export const ABRI = { protege: 0.92, de: 8, a: 40, cache: 0.35, accroupi: 0.65, enMouvement: 0.90 };
export const MELEE = { portee: 1.7, cadence: 0.8, base: 0.30 };                  // au corps à corps, chacun a sa chance
export const STRESS = { coup: 15, blesse: 22, baisse: 9, plie: 55 };      // sous le feu, on se baisse et on vise moins bien
// La peur ne prend que les isolés : à 3 ou moins, à découvert et sous un feu nourri, on court à l'abri.
export const PEUR = { groupe: 3, rayon: 15, calme: 15 };

export const CREUSER = 0.031;            // mètres de tranchée par soldat et par seconde
export const PIEGER = { duree: 7, stock: 2, max: 12, ecart: 3.2, rayon: 3.8, declenche: 1.1, detecte: 6 };
export const SOLDATS_MAX = 1000;             // par camp
export const ESTIMATION = 20;                // durée habituelle d'une bataille, en minutes : l'IA s'en sert pour choisir ses moments
export const COUPER = { duree: 5, rayon: 6.5, front: 14, groupe: 25 };   // jusqu'à 25 soldats, une seule brèche ; au-delà, une tous les 2 x 14 m au plus

export const POSITION = { prise: 8, abandon: 25, minimum: 3, vue: [115, 85, 110] };
export const POSTE = { rayon: 8, prise: 10, equipe: 8 };

export const ORDRES = ['aller', 'attaquer', 'cacher', 'creuser', 'pieger', 'couper'];

export const POSE = { debout: 0, marche: 1, course: 2, accroupi: 3, furtif: 4, vise: 5, viseBas: 6, creuse: 7, melee: 8, mort: 9, genou: 10 };

/** Temps, en secondes, pour que n soldats creusent une tranchée de cette longueur. */
export const dureeCreuser = (metres, n) => metres / (CREUSER * Math.max(1, n));
