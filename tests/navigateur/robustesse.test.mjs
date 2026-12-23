import test from 'node:test'; import assert from 'node:assert/strict';
import { attendre, ouvrir, ouvrirBataille, ouvrirNavigateur } from './navigateur.mjs';

test('paramètres farfelus dans l’adresse : le jeu démarre quand même', async (t) => { const n = await ouvrirNavigateur(t); if (!n) return; const p = await ouvrirBataille(n, 'soldats=-4&duree=abc&ia=<script>&graine=x&vitesse=1e9'); assert.deepEqual(await p.evaluate(() => [JEU.partie.soldats, JEU.partie.duree, JEU.partie.ia, JEU.partie.vitesse]), [100, 20, 'equilibree', 20]); assert.deepEqual(p.erreurs, []); });

test('1000 soldats : l’affichage reste fluide', async (t) => {
  const n = await ouvrirNavigateur(t); if (!n) return; const p = await ouvrirBataille(n, 'graine=5&soldats=500'); await p.evaluate(() => { JEU.choisir(JEU.etat.amis()); JEU.envoyer('attaquer', 160, 80); JEU.scene.camera.allerA(160, 170, 110); }); await attendre(p, () => JEU.etat.temps > 6);
  // On mesure le travail de la page par image : ça ne dépend pas de ce que fait le reste de la machine.
  const c = await p.evaluate(() => new Promise((ok) => { const l = []; const f = () => { l.push(APP.cout); l.length < 60 ? requestAnimationFrame(f) : ok(l.sort((a, b) => a - b)[30]); }; requestAnimationFrame(f); })); assert.ok(c < 16, `${c.toFixed(1)} ms par image`); assert.equal(await p.evaluate(() => JEU.etat.debout), 500); assert.deepEqual(p.erreurs, []);
});

test('quitter une bataille ramène au mur', async (t) => { const n = await ouvrirNavigateur(t); if (!n) return; const p = await ouvrir(n, '?bataille&soldats=20'); await p.click('#quitter'); await attendre(p, () => APP.menu && APP.menu.actif && !APP.jeu && !APP.retour); assert.equal(await p.evaluate(() => APP.menu.nom), 'accueil'); assert.deepEqual(p.erreurs, []); });
