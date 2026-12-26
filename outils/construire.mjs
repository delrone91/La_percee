// Assemble src/ en un seul fichier : jeu/moteur/jeu.js. Le jeu s'ouvre ensuite d'un double-clic.
// Usage : npm run construire
import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Les crédits et les licences accompagnent toujours le jeu, même si on ne copie que jeu/. */
function crediter() {
  fs.copyFileSync(path.join(racine, 'docs/CREDITS.md'), path.join(racine, 'jeu/CREDITS.md'));
  fs.copyFileSync(path.join(racine, 'node_modules/three/LICENSE'), path.join(racine, 'jeu/moteur/LICENCE-three.txt'));
}

export async function construire(sortie = path.join(racine, 'jeu/moteur/jeu.js')) {
  const commun = { bundle: true, minify: true, target: 'es2022', legalComments: 'none', charset: 'utf8' };
  const ouvrier = await esbuild.build({
    ...commun,
    entryPoints: [path.join(racine, 'src/bataille/ouvrier.js')],
    write: false,
    format: 'iife',
  });
  await esbuild.build({
    ...commun,
    entryPoints: [path.join(racine, 'src/interface/app.js')],
    loader: { '.svg': 'text' },
    outfile: sortie,
    format: 'iife',
    banner: { js: '// Généré par « npm run construire » depuis src/. Contient three.js (licence MIT, threejs.org).' },
    plugins: [
      {
        name: 'ouvrier',
        setup(b) {
          b.onResolve({ filter: /^ouvrier$/ }, () => ({ path: 'ouvrier', namespace: 'o' }));
          b.onLoad({ filter: /.*/, namespace: 'o' }, () => ({ contents: ouvrier.outputFiles[0].text, loader: 'text' }));
        },
      },
    ],
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = performance.now();
  await construire();
  crediter();
  console.log(`jeu/moteur/jeu.js construit en ${Math.round(performance.now() - t)} ms`);
}
