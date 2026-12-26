// Le cadre de l'interface de bataille : il couvre toute la fenêtre, quelle que soit sa forme. Sa taille
// en points s'adapte ; il fait au moins 1440 x 810 sur un écran normal.

export const cadre = { l: 1440, h: 810, k: 1, etroit: false };
const suivre = [];
export const quandCadre = (f) => {
  suivre.push(f);
};

export function ajuster() {
  const w = Math.max(1, innerWidth),
    h = Math.max(1, innerHeight),
    k = Math.max(Math.min(w / 1440, h / 810), Math.min(w / 560, h / 420, 0.7));
  Object.assign(cadre, { k, l: w / k, h: h / k, etroit: w / k < 860 });
  const e = document.getElementById('cadre');
  if (e) {
    e.style.width = cadre.l + 'px';
    e.style.height = cadre.h + 'px';
    e.style.transform = `scale(${k})`;
    e.classList.toggle('etroit', cadre.etroit);
  }
  for (const f of suivre) f(cadre);
}
/** Quand la souris est prise (dans les yeux d'un soldat), elle n'a plus de place à l'écran : on lui en donne une. */
export const pointeur = { pris: false, x: 0, y: 0 };
export const versCadre = (e) =>
  pointeur.pris ? { x: pointeur.x, y: pointeur.y } : { x: e.clientX / cadre.k, y: e.clientY / cadre.k };
