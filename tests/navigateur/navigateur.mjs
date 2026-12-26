// Ouvre les pages dans un vrai navigateur, par double-clic simulé (file://), et relève toute erreur.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const JEU = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../jeu');
const CHROME =
  process.env.CHROME ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((f) => fs.existsSync(f));
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export async function ouvrirNavigateur(t) {
  if (!CHROME) {
    t.skip('Aucun navigateur trouvé (variable CHROME)');
    return null;
  }
  const n = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    protocolTimeout: 20000,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  });
  t.after(() => n.close());
  return n;
}
/** Une fausse capture de la souris. La vraie, même dans un navigateur invisible, enferme la souris de la personne qui
    travaille sur la machine : aucun test ne doit la demander. */
export const FAUSSE_CAPTURE = () => {
  let prise = null;
  const changer = (e) => {
    if (prise === e) return;
    prise = e;
    setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')));
  };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => prise });
  Document.prototype.exitPointerLock = () => changer(null);
  Element.prototype.requestPointerLock = async function () {
    if (window.CAPTURE_REFUSEE) throw new DOMException('refus', 'NotAllowedError');
    changer(this);
  };
};
/** Le jeu ouvert à une adresse donnée ; la liste `erreurs` doit rester vide. */
export async function ouvrir(n, suite = '', { reglages = {}, taille = [1440, 810], intro = false } = {}) {
  const c = await n.createBrowserContext(),
    p = await c.newPage();
  p.erreurs = [];
  await p.setViewport({ width: taille[0], height: taille[1] });
  p.on('pageerror', (e) => p.erreurs.push(e.message));
  p.on(
    'console',
    (m) =>
      ['error', 'warn'].includes(m.type()) &&
      !/willReadFrequently/.test(m.text()) &&
      p.erreurs.push(m.text().slice(0, 300)),
  );
  p.on('requestfailed', (r) => p.erreurs.push('introuvable : ' + r.url()));
  await p.evaluateOnNewDocument(FAUSSE_CAPTURE);
  await p.evaluateOnNewDocument(
    (r, i) => {
      Object.defineProperty(window, 'JEU', { get: () => window.APP && window.APP.jeu });
      if (!localStorage.getItem('la-percee-reglages')) localStorage.setItem('la-percee-reglages', JSON.stringify(r));
      if (!i) sessionStorage.setItem('la-percee-perce', '1');
    },
    { ...MUET, ...reglages },
    intro,
  );
  await p.goto(pathToFileURL(path.join(JEU, 'index.html')).href + suite);
  await p.waitForFunction(
    () => (window.APP && window.APP.pret) || /pas pu/.test(document.querySelector('#chargement .nom').textContent),
    { timeout: 19000, polling: 80 },
  );
  return p;
}
export const MUET = { bords: 'Non', musique: 0, bruits: 0, voix: 0 };
export const ouvrirBataille = (n, options = 'graine=5&soldats=60', reglages = {}, o = {}) =>
  ouvrir(n, '?bataille&' + options, { reglages, ...o });
export const attendre = (p, f, ...a) => p.waitForFunction(f, { timeout: 12000, polling: 60 }, ...a);
/** Centre, en pixels, d'une zone sensible du menu. */
export const zone = (p, id) =>
  p.$eval(`[data-zone="${id}"]`, (e) => {
    const r = e.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  });
export const arrive = (p, e) =>
  attendre(
    p,
    (n) => {
      const m = window.APP.menu,
        s = m && m.mur.sections.get(n);
      return m && m.actif && m.nom === n && s && Math.hypot(m.mur.v.x - s.ox, m.mur.v.y - s.oy) < 0.05;
    },
    e,
  );
