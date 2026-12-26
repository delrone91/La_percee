// Les réglages, gardés d'une partie à l'autre dans le navigateur.

const CLE = 'la-percee-reglages',
  CLE_P = 'la-percee-preparation';
const DEFAUT = {
  musique: 6,
  bruits: 8,
  voix: 7,
  camera: 5,
  bords: 'Oui',
  clicEnnemi: 'Aller',
  sonMenu: 'Oui',
  qualite: 'Normale',
  plein: 'Non',
  taille: 'Normale',
  camps: 'Bleu et rouge',
};
const PREPARATION = { soldats: '100', ia: 'Équilibrée' };
const lire = (c, d) => {
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(c) || '{}') };
  } catch {
    return { ...d };
  }
};
const ecrire = (c, v) => {
  try {
    localStorage.setItem(c, JSON.stringify(v));
  } catch {
    /* stockage bloqué */
  }
};

export const reglages = lire(CLE, DEFAUT),
  preparation = lire(CLE_P, PREPARATION);
// Le plein écran n'est jamais retenu : il ne part que d'un clic sur « Oui », et le jeu s'ouvre toujours en fenêtre.
reglages.plein = 'Non';
const suivre = [];
export const quandRegle = (f) => {
  suivre.push(f);
};
export function appliquer() {
  const r = document.documentElement.dataset;
  r.texte = reglages.taille === 'Grande' ? 'grand' : 'normal';
  r.camps = reglages.camps === 'Bleu et jaune' ? 'jaune' : 'rouge';
}
export function regler(cle, valeur) {
  reglages[cle] = valeur;
  ecrire(CLE, reglages);
  appliquer();
  for (const f of suivre) f(cle, valeur);
}
export function preparer(cle, valeur) {
  preparation[cle] = valeur;
  ecrire(CLE_P, preparation);
}
