// Chaque soldat a un nom, et un métier qui dépend de ce qu'il fait.

const NOMS =
  'Morel Garnier Lefèvre Roux Fontaine Mercier Blanc Guérin Boyer Chevalier Gauthier Perrin Robin Clément Morin Nicolas Henry Roussel Mathieu Gautier Masson Marchand Duval Denis Dumont Marie Lemaire Noël Meyer Dufour Meunier Brun Blanchard Giraud Joly Rivière Lucas Brunet Gaillard Barbier Arnaud Martinet Gérard Roche Renard Schmitt Roy Leroux Colin Vidal Caron Picard Roger Fabre Aubert Lemoine Renaud Dumas Lacroix Olivier Philippe Bourgeois Pierre Benoît Rey Leclerc Payet Rolland Leclercq Guillaume Lecomte Lopez Jean Dupuy Guillot Hubert Berger Carpentier Sanchez Dupuis Moulin Louis Deschamps Huet Vasseur Perez Boucher Fleury Royer Klein Jacquet Adam Paris Poirier Marty Aubry Guyot Carré Charles Renault Charpentier Ménard Maillard'.split(
    ' ',
  );
const METIERS = {
  aller: 'éclaireur',
  attaquer: 'tireur',
  cacher: 'guetteur',
  creuser: 'sapeur',
  pieger: 'mineur',
  couper: 'sapeur',
};

export const nomDe = (i) =>
  NOMS[(i * 37) % NOMS.length] + (i >= NOMS.length ? ' ' + 'ABCDEFGHIJ'[Math.floor(i / NOMS.length) % 10] + '.' : '');
export const etiquetteSeul = (i, ordre) => `${nomDe(i)}, ${METIERS[ordre] || 'soldat'}`;
export const etiquetteGroupe = (n) => `${n} soldats`;
