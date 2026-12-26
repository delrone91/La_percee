// Partage un gros calcul entre plusieurs processeurs. Le même fichier sert de chef et d'ouvrier :
//   traiter('parties', (p) => partie(p));                       // côté ouvrier, au chargement du fichier
//   const r = await repartir('parties', import.meta.url, l);     // côté chef : un résultat par tâche, dans l'ordre

import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

/** Dans un ouvrier de ce genre, traite chaque tâche reçue. Ailleurs, ne fait rien. */
export function traiter(genre, f) {
  if (isMainThread || workerData?.genre !== genre) return;
  parentPort.on('message', async ({ k, tache }) => parentPort.postMessage({ k, resultat: await f(tache) }));
}

/** Fait traiter les tâches par la moitié des processeurs, chacun prenant la suivante dès qu'il a fini. */
export async function repartir(genre, fichier, taches) {
  const resultats = new Array(taches.length),
    fils = Math.min(taches.length, Math.max(1, os.cpus().length >> 1));
  let prochaine = 0;
  const ouvrier = () =>
    new Promise((ok, ko) => {
      const w = new Worker(fileURLToPath(fichier), { workerData: { genre } }),
        suite = () => {
          if (prochaine >= taches.length) return w.terminate();
          w.postMessage({ k: prochaine, tache: taches[prochaine++] });
        };
      w.on('message', ({ k, resultat }) => {
        resultats[k] = resultat;
        suite();
      });
      w.on('error', ko);
      w.on('exit', ok);
      suite();
    });
  await Promise.all(Array.from({ length: fils }, ouvrier));
  return resultats;
}

/** Vrai si ce fichier est celui que l'on a lancé, et non un import. */
export const lance = (fichier) => isMainThread && process.argv[1] === fileURLToPath(fichier);
