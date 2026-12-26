// Dessine la carte gravée du grand secteur, celle de l'écran « Préparer la bataille », d'après le vrai
// terrain : mêmes courbes de niveau, mêmes tranchées. À relancer après un changement dans secteurs.js.
// Usage : node outils/carte-gravee.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ECHELLE as E } from '../src/commun/carte.js';
import { SECTEURS } from '../src/commun/secteurs.js';
import { Terrain, choisirSecteur } from '../src/commun/terrain.js';

const PAS = 3; // finesse des courbes, en mètres
const n1 = (v) => (Math.round(v * 10) / 10).toString(),
  n2 = (v) => v.toFixed(1),
  ligne = (l, f = n1) => 'M' + l.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');

/** Le relief sans les petits trous d'obus : on le floute avant d'en tirer les courbes. */
function relief(T) {
  let a = Float64Array.from(T.base);
  const { nx, ny } = T,
    R = 5;
  for (let passe = 0; passe < 2; passe++)
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ]) {
      const b = new Float64Array(a.length);
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          let s = 0;
          for (let k = -R; k <= R; k++)
            s += a[Math.min(ny - 1, Math.max(0, y + dy * k)) * nx + Math.min(nx - 1, Math.max(0, x + dx * k))];
          b[y * nx + x] = s / (2 * R + 1);
        }
      a = b;
    }
  return (x, y) => a[Math.min(ny - 1, y) * nx + Math.min(nx - 1, x)];
}
/** Une courbe de niveau : les morceaux de chaque case, puis mis bout à bout. */
function courbes(h, l, c, niveau) {
  const bouts = new Map(),
    cle = (p) => p.map((v) => v.toFixed(2)).join(),
    lier = (a, b) => {
      for (const [p, q] of [
        [a, b],
        [b, a],
      ]) {
        const k = cle(p);
        if (!bouts.has(k)) bouts.set(k, []);
        bouts.get(k).push(q);
      }
    };
  for (let y = 0; y < c - PAS; y += PAS)
    for (let x = 0; x < l - PAS; x += PAS) {
      const s = [
          [x, y],
          [x + PAS, y],
          [x + PAS, y + PAS],
          [x, y + PAS],
        ],
        v = s.map(([a, b]) => h(a, b) - niveau),
        p = [];
      for (let k = 0; k < 4; k++) {
        const m = (k + 1) % 4;
        if (v[k] > 0 !== v[m] > 0) {
          const t = v[k] / (v[k] - v[m]);
          p.push([s[k][0] + (s[m][0] - s[k][0]) * t, s[k][1] + (s[m][1] - s[k][1]) * t]);
        }
      }
      for (let k = 0; k + 1 < p.length; k += 2) lier(p[k], p[k + 1]);
    }
  const r = [];
  while (bouts.size) {
    let k = [...bouts].find(([, v]) => v.length === 1)?.[0] ?? bouts.keys().next().value;
    const p = [k.split(',').map(Number)];
    for (;;) {
      const v = bouts.get(k);
      if (!v || !v.length) {
        bouts.delete(k);
        break;
      }
      const q = v.pop(),
        m = cle(q),
        w = bouts.get(m);
      if (!v.length) bouts.delete(k);
      if (w) {
        const i = w.findIndex((o) => cle(o) === k);
        if (i >= 0) w.splice(i, 1);
      }
      p.push(q);
      k = m;
    }
    if (p.length > 7) r.push(p.map(([a, b]) => [a / E, b / E]));
  }
  return r;
}

export function dessiner(nom = 'grand') {
  choisirSecteur(nom);
  const S = SECTEURS[nom],
    T = new Terrain(),
    h = relief(T),
    l = Math.floor(S.l * E),
    c = Math.floor(S.h * E);
  let bas = Infinity,
    haut = -Infinity;
  for (let y = 0; y < c; y += PAS)
    for (let x = 0; x < l; x += PAS) {
      bas = Math.min(bas, h(x, y));
      haut = Math.max(haut, h(x, y));
    }
  const niveaux = [];
  for (let z = Math.ceil(bas / 0.9); z * 0.9 < haut; z++)
    niveaux.push(
      `<path d="${courbes(h, l, c, z * 0.9 + 1e-4)
        .map((q) => ligne(q))
        .join('')}" stroke-width="${z % 4 ? 0.9 : 1.9}"></path>`,
    );
  const trous = S.CRATERES.map(
      ([x, y, r]) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" stroke-dasharray="2.4 2.6"></circle>`,
    ).join(''),
    fond = (coul, op, dy) =>
      `<g transform="translate(0 ${dy})" opacity="${op}"><g fill="none" stroke="${coul}">${niveaux.join('')}</g><g fill="none" stroke="${coul}" stroke-width="1.2">${trous}</g></g>`;
  const camp = (k) => {
    const L = S.TRANCHEES.filter((t) => t.camp === k),
      couche = (coul, op, dy, a, b) =>
        `<g fill="none" stroke="${coul}" stroke-linejoin="round" stroke-linecap="round" opacity="${op}" transform="translate(0 ${dy})">${L.map((t) => `<path d="${ligne(t.points, n2)}" stroke-width="${t.nom === 'premiere ligne' ? a : b}"></path>`).join('')}</g>`;
    return (
      couche('#fff3d6', 0.35, 1.6, 10, 7.4) +
      couche('#241a0e', 0.75, 0, 10, 7.4) +
      couche(k ? '#8c1a10' : '#154a9e', 1, 0, 6.6, 4.8)
    );
  };
  const croix = (k) =>
    `<path d="${S.BARBELES[k].map(([x, y]) => `M${n1(x - 3.6)} ${n1(y - 3.6)}l7.2 7.2M${n1(x + 3.6)} ${n1(y - 3.6)}l-7.2 7.2`).join('')}" stroke="${k ? '#8c1a10' : '#154a9e'}" stroke-width="1.7" fill="none"></path>`;
  const ferme = (f) => {
    const d = `M${f.x - 24} ${f.y - 16}h48v32h-20M${f.x - 6} ${f.y + 16}h-18v-32`,
      tour = f.retournee ? ` transform="rotate(180 ${f.x} ${f.y})"` : '';
    return `<g${tour}><path d="${d}" fill="none" stroke="#1f1810" stroke-width="6.5"></path><path d="M${f.x - 24} ${f.y - 16}l22 14M${f.x + 24} ${f.y - 16}l-20 16" stroke="#1f1810" stroke-width="2.4"></path></g>`;
  };
  const anneau = ({ x, y, r }) =>
    [
      [r, 5],
      [r * 0.55, 2.4],
    ]
      .map(
        ([q, e]) =>
          `<circle cx="${x}" cy="${y}" r="${n1(q)}" fill="none" stroke="#1f1810" stroke-width="${e}"></circle>`,
      )
      .join('');
  const poste = ([x, y], k) => {
    const coul = k ? '#8c1a10' : '#154a9e';
    return `<rect x="${x - 17}" y="${y - 12}" width="34" height="24" fill="${coul}"></rect><path d="M${x + 16} ${y - 10}v-42" stroke="${coul}" stroke-width="4"></path><path d="M${x + 16} ${y - 52}h36l-10 11 10 11h-36z" fill="${coul}"></path>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S.l} ${S.h}" width="${S.l}" height="${S.h}">${fond('#fff3d6', 0.38, 1.1)}${fond('#2a2013', 0.5, 0)}${camp(0)}${camp(1)}${croix(0)}${croix(1)}${S.FERMES.map(ferme).join('')}${S.GRANDS.map(anneau).join('')}${S.POSTES.map(poste).join('')}</svg>\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const f = path.join(path.dirname(fileURLToPath(import.meta.url)), '../jeu/images/carte-grand.svg'),
    s = dessiner();
  fs.writeFileSync(f, s);
  console.log(path.relative(process.cwd(), f), (s.length / 1024).toFixed(0), 'Ko');
}
