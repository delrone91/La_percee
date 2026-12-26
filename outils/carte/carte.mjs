// La bataille vue de dessus, en 2D : une page à ouvrir d'un double-clic, pour comprendre les choix de
// chemin, les pertes et les blocages. Les pages sont rangées dans outils/carte/sorties/ (hors de git).
//
//   node outils/carte/carte.mjs partie  graine=5 ia=agressive soldats=100 duree=20
//   node outils/carte/carte.mjs trajet  de=190,194 vers=110,195 soldats=12 ordre=aller ennemis=0
//   node outils/carte/carte.mjs bilan   parties=20 ia=equilibree
//
// Partout : avant=<dossier> compare avec une autre copie du projet, nom=<fichier>, ouvrir=oui,
// image=oui (ou image=t=300&calques=trajets,morts) enregistre aussi une capture.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lance, repartir, traiter } from '../fils.mjs';
import { RACINE, carte, charger, partie, trajet } from './enregistrer.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)),
  SORTIES = path.join(ICI, 'sorties'),
  MODES = ['partie', 'trajet', 'bilan'];
const point = (v) => v.split(',').map(Number),
  nombre = (v, d) => (v === undefined ? d : Number(v));

export function lireOptions(l) {
  const o = {};
  for (const a of l) {
    const k = a.indexOf('=');
    if (k > 0) o[a.slice(0, k)] = a.slice(k + 1);
    else o.mode = a;
  }
  if (!MODES.includes((o.mode ??= 'partie'))) throw new Error(`Mode inconnu : ${o.mode}. Choix : ${MODES.join(', ')}.`);
  return o;
}

const reglagesTrajet = (o) => ({
  de: point(o.de || '190,194'),
  vers: point(o.vers || '110,195'),
  soldats: nombre(o.soldats, 12),
  ordre: o.ordre || 'aller',
  ennemis: nombre(o.ennemis, 0),
  chez: o.chez ? point(o.chez) : null,
  trace: o.trace ? o.trace.split(';').map(point) : null,
});
const reglagesPartie = (o) => ({
  graine: nombre(o.graine, 1),
  ia: o.ia || 'equilibree',
  soldats: nombre(o.soldats, 100),
  duree: nombre(o.duree, 20),
});

/** Beaucoup de parties : on ne garde que les morts, les passages et les chiffres de chacune. */
async function plusieurs(source, o) {
  const depart = nombre(o.graine, 1),
    r = await repartir(
      'carte',
      import.meta.url,
      Array.from({ length: nombre(o.parties, 20) }, (_, k) => ({ source, o, graine: depart + k })),
    );
  const l = r[0].cl,
    h = r[0].ch,
    somme = (k) => {
      const s = new Float64Array(l * h);
      for (const q of r) for (let i = 0; i < s.length; i++) s[i] += q[k][i];
      return [...s];
    };
  return {
    cl: l,
    ch: h,
    parties: r.map(({ graine, bilan }) => ({ graine, ...bilan })),
    passages: [somme('p0'), somme('p1')],
    morts: [somme('m0'), somme('m1')],
  };
}

/** Une partie, réduite à deux quadrillages par camp : les passages (p0, p1) et les morts (m0, m1). */
async function resumer({ source, o, graine }) {
  const M = await charger(source),
    p = { ...reglagesPartie(o), graine };
  M.T.choisirSecteur?.(M.T.secteurPour(p.soldats));
  const C = 4,
    cl = Math.ceil(M.T.LARGEUR / C),
    ch = Math.ceil(M.T.HAUTEUR / C),
    q = partie(M, p),
    g = [0, 1, 2, 3].map(() => new Array(cl * ch).fill(0)),
    X = new Uint16Array(Uint8Array.from(Buffer.from(q.xy, 'base64')).buffer),
    E = Buffer.from(q.etats, 'base64');
  for (let k = 1; k < q.images; k++)
    for (let i = 0; i < q.n; i++) {
      if ((E[k * q.n + i] & 15) === M.ETAT.mort) continue;
      const a = (k * q.n + i) * 2,
        x = X[a] / 100,
        y = X[a + 1] / 100;
      if (Math.hypot(x - X[a - q.n * 2] / 100, y - X[a + 1 - q.n * 2] / 100) > 0.5)
        g[i < q.parCamp ? 0 : 1][((y / C) | 0) * cl + ((x / C) | 0)]++;
    }
  for (const m of q.morts) g[m[1] < q.parCamp ? 2 : 3][((m[3] / 10 / C) | 0) * cl + ((m[2] / 10 / C) | 0)]++;
  return { graine, bilan: q.bilan, cl, ch, p0: g[0], p1: g[1], m0: g[2], m1: g[3] };
}
traiter('carte', resumer);

export async function produire(o) {
  const versions = [];
  for (const [nom, source] of [
    ...(o.avant ? [['Avant', path.resolve(o.avant)]] : []),
    [o.avant ? 'Après' : 'Version actuelle', RACINE],
  ]) {
    const M = await charger(source);
    versions.push({
      nom,
      ...(o.mode === 'bilan'
        ? await plusieurs(source, o)
        : o.mode === 'trajet'
          ? trajet(M, reglagesTrajet(o))
          : partie(M, reglagesPartie(o))),
    });
  }
  const p = reglagesPartie(o),
    t = reglagesTrajet(o),
    titre =
      o.mode === 'bilan'
        ? `${versions[0].parties.length} parties, IA ${p.ia}`
        : o.mode === 'trajet'
          ? `${t.soldats} soldat${t.soldats > 1 ? 's' : ''}, ordre « ${t.ordre} »`
          : `Partie ${p.graine}, IA ${p.ia}, ${p.soldats} par camp`;
  return {
    mode: o.mode,
    titre,
    carte: carte(await charger(), o.mode === 'trajet' ? t.soldats : p.soldats),
    versions,
    ...(o.mode === 'trajet' ? { trajet: { de: t.de, vers: t.vers } } : {}),
  };
}

/** Là où page.html attend ses données. */
const PLACE = /\/\*DONNEES\*\/\s*null/;
export function ecrire(donnees, nom) {
  fs.mkdirSync(SORTIES, { recursive: true });
  const f = path.join(SORTIES, `${nom}.html`),
    page = fs.readFileSync(path.join(ICI, 'page.html'), 'utf8');
  if (!PLACE.test(page)) throw new Error('page.html : la place des données a disparu');
  fs.writeFileSync(
    f,
    page.replace(PLACE, () => JSON.stringify(donnees).replaceAll('<', '\\u003c')),
  );
  return f;
}

/** Une capture de la page. `suite` règle la vue : t=300&calques=trajets,morts&soldat=12&version=0 */
export async function photographier(f, suite = '', taille = [1500, 960]) {
  const { default: puppeteer } = await import('puppeteer-core'),
    chrome =
      process.env.CHROME ||
      [
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      ].find((q) => fs.existsSync(q));
  if (!chrome) throw new Error('Aucun navigateur trouvé (variable CHROME).');
  const n = await puppeteer.launch({ executablePath: chrome, headless: true, protocolTimeout: 20000 });
  try {
    const p = await n.newPage(),
      erreurs = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.setViewport({ width: taille[0], height: taille[1] });
    await p.goto(pathToFileURL(f).href + '#' + suite);
    await p.waitForFunction(() => window.CARTE && window.CARTE.prete, { timeout: 15000 });
    if (erreurs.length) throw new Error(erreurs.join('\n'));
    const s = f.replace(/\.html$/, '.png');
    await p.screenshot({ path: s });
    return s;
  } finally {
    await n.close();
  }
}

if (lance(import.meta.url)) {
  try {
    const o = lireOptions(process.argv.slice(2)),
      d = await produire(o),
      nom = (
        o.nom ||
        `${o.mode}-${o.mode === 'trajet' ? `${o.ordre || 'aller'}-${o.soldats || 12}` : `${o.ia || 'equilibree'}-${o.graine || 1}`}`
      ).replace(/[^\w.-]+/g, '_'),
      f = ecrire(d, nom);
    console.log(f);
    for (const v of d.versions)
      if (d.mode === 'bilan') {
        const g = [0, 1].map((c) => v.parties.filter((q) => q.gagnant === c).length);
        console.log(
          `${v.nom} : bleu ${g[0]} victoires, rouge ${g[1]}, ${v.parties.reduce((s, q) => s + q.anomalies, 0)} anomalies`,
        );
      } else {
        const q = v.bilan;
        console.log(
          `${v.nom} : ${d.mode === 'trajet' ? `${v.arrivee.toFixed(0)} s, ${q.camps[0].metres} m par soldat (${v.vol.toFixed(0)} à vol d’oiseau), ${q.camps[0].abri} % en tranchée` : `${q.gagnant ? 'rouge' : 'bleu'} gagne (${q.raison}) à ${(q.temps / 60).toFixed(1)} min`}, ${q.anomalies} anomalies`,
        );
      }
    if (o.image) console.log(await photographier(f, o.image === 'oui' ? '' : o.image));
    if (o.ouvrir) {
      const [c, a] =
        process.platform === 'win32'
          ? ['explorer.exe', [f]]
          : process.platform === 'darwin'
            ? ['open', [f]]
            : ['xdg-open', [f]];
      spawn(c, a, { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
