// Vérifie qu'une modification du code ne change pas le jeu : les mêmes batailles, jouées par deux versions
// du code, doivent être identiques au bit près, messages envoyés au joueur compris.
//
// Usage : node outils/empreinte.mjs <dossier d'une autre copie du dépôt>
//   git worktree add ../avant HEAD   puis   node outils/empreinte.mjs ../avant
// Sans dossier, affiche seulement les empreintes de la version actuelle.

import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lance, repartir, traiter } from './fils.mjs';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Chaque bataille : ses réglages, sa durée en secondes, et qui joue le camp bleu (l'IA, ou les ordres de `script`). */
const BATAILLES = [
  { nom: 'IA agressive', soldats: 100, graine: 1, ia: 'agressive', secondes: 420 },
  { nom: 'IA équilibrée', soldats: 100, graine: 2, ia: 'equilibree', secondes: 420 },
  { nom: 'IA prudente', soldats: 100, graine: 3, ia: 'prudente', secondes: 420 },
  { nom: 'Petite troupe', soldats: 30, graine: 4, ia: 'agressive', secondes: 600 },
  { nom: 'Tous les ordres', soldats: 80, graine: 5, ia: 'equilibree', secondes: 300, script: true },
  { nom: 'Tous les ordres, IA agressive', soldats: 100, graine: 6, ia: 'agressive', secondes: 300, script: true },
  { nom: 'Grand secteur', soldats: 1000, graine: 7, ia: 'agressive', secondes: 75 },
];

/** Un joueur qui se sert de tout : chaque ordre, les étapes, les tranchées multiples, rejoindre, annuler. */
function script(seconde, b) {
  const vivants = [...Array(b.parCamp).keys()].filter((i) => b.vivant(i));
  const part = (k) => vivants.filter((_, n) => n % 8 === k);
  const donner = (ordre, soldats, x, y, plus = {}) => b.recevoir(0, { type: 'ordre', ordre, soldats, x, y, ...plus });
  const prevues = [...b.terrain.tranchees.values()].filter((t) => t.camp === 0 && t.prevue);
  const etapes = {
    2: () =>
      donner('creuser', part(0), 0, 0, {
        trace: [
          [140, 188],
          [142, 170],
          [138, 158],
        ],
      }),
    3: () =>
      donner('creuser', [...part(1), ...part(2)], 0, 0, {
        traces: [
          [
            [170, 188],
            [172, 172],
          ],
          [
            [180, 176],
            [200, 174],
          ],
          [
            [210, 180],
            [216, 172],
          ],
        ],
      }),
    4: () => donner('pieger', part(3), 158, 165),
    5: () => donner('aller', part(4), 120, 160),
    6: () => donner('couper', part(4), 120, 150, { suite: true }),
    12: () => prevues[0] && donner('creuser', part(5), 0, 0, { rejoindre: prevues[0].id }),
    20: () => donner('cacher', part(6), 158, 150),
    30: () => prevues.length && b.recevoir(0, { type: 'annuler', tranchee: prevues[prevues.length - 1].id }),
    45: () => donner('attaquer', part(7).slice(0, 2), 158, 100),
    60: () =>
      donner('creuser', [...part(0), ...part(5)], 0, 0, {
        traces: [
          [
            [100, 180],
            [104, 166],
          ],
          [
            [110, 176],
            [122, 176],
          ],
        ],
        suite: true,
      }),
    90: () =>
      donner(
        'attaquer',
        vivants.filter((_, n) => n % 2),
        158,
        80,
      ),
    100: () =>
      donner(
        'attaquer',
        vivants.filter((_, n) => n % 2),
        158,
        40,
        { suite: true },
      ),
    150: () => donner('aller', vivants, 150, 190),
    200: () => donner('attaquer', vivants, 187, 33),
  };
  etapes[seconde]?.();
}

/** Ajoute n'importe quelle valeur au condensé, tableaux typés compris. */
function ajouter(condense, v) {
  if (v instanceof ArrayBuffer) condense.update(new Uint8Array(v));
  else if (ArrayBuffer.isView(v)) condense.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
  else if (Array.isArray(v)) {
    condense.update('[');
    for (const q of v) ajouter(condense, q);
  } else if (v && typeof v === 'object') {
    condense.update('{');
    for (const [k, q] of Object.entries(v)) {
      condense.update(k);
      ajouter(condense, q);
    }
  } else condense.update(String(v) + ';');
}

/** Joue une bataille et renvoie une empreinte par seconde de jeu. */
async function jouer(source, { soldats, graine, ia, secondes, script: avecScript }) {
  const { Serveur } = await import(pathToFileURL(path.join(source, 'src/bataille/serveur.js')).href);
  let condense = createHash('sha1');
  const noter = (m) => ajouter(condense, m),
    empreintes = [];
  const s = new Serveur({ soldats, graine, ia, duree: 12 }, [avecScript ? noter : null, null], noter),
    b = s.b;
  for (let seconde = 1; seconde <= secondes && !b.fin; seconde++) {
    if (avecScript) script(seconde, b);
    for (let t = 0; t < 10 && !b.fin; t++) s.avancer();
    for (const champ of [
      b.x,
      b.y,
      b.cap,
      b.vie,
      b.stress,
      b.recharge,
      b.butX,
      b.butY,
      b.etat,
      b.pose,
      b.cible,
      b.place,
      b.pertes,
      b.creuse,
    ])
      ajouter(condense, champ);
    empreintes.push(condense.digest('hex').slice(0, 12));
    condense = createHash('sha1');
  }
  return empreintes;
}

traiter('empreinte', ({ source, k }) => jouer(source, BATAILLES[k]));
if (lance(import.meta.url)) {
  const sources = [RACINE, ...process.argv.slice(2, 3).map((d) => path.resolve(d))],
    taches = sources.flatMap((source) => BATAILLES.map((_, k) => ({ source, k })));
  taches.sort((a, b) => BATAILLES[b.k].soldats - BATAILLES[a.k].soldats); // les plus longues d'abord, pour que tout finisse ensemble
  const res = await repartir('empreinte', import.meta.url, taches),
    resultats = new Map(taches.map(({ source, k }, i) => [source + k, res[i]]));
  let differences = 0;
  BATAILLES.forEach(({ nom }, k) => {
    const [ici, autre] = sources.map((s) => resultats.get(s + k)),
      fin = `${ici.length} s, ${ici.at(-1)}`;
    if (!autre) return console.log(nom.padEnd(32), fin);
    const n = ici.findIndex((e, i) => e !== autre[i]),
      pareil = n < 0 && ici.length === autre.length;
    if (!pareil) differences++;
    console.log(
      nom.padEnd(32),
      pareil ? `identique (${fin})` : `DIFFÉRENTE à partir de ${n < 0 ? Math.min(ici.length, autre.length) : n + 1} s`,
    );
  });
  if (sources.length > 1)
    console.log(differences ? `\n${differences} bataille(s) ont changé.` : '\nLe jeu n’a pas changé.');
  process.exitCode = differences ? 1 : 0;
}
