// Fait jouer l'IA contre elle-même pour juger le rythme des parties.
// Usage : node outils/parties.mjs [parties par affiche] [durée en minutes] [soldats]
import { lance, repartir, traiter } from './fils.mjs';
import { Serveur } from '../src/bataille/serveur.js';

export function partie({ ia, graine, duree = 20, soldats = 100 }) {
  const s = new Serveur({ ia, graine, duree, soldats }),
    b = s.b;
  let premierMort = null;
  while (!b.fin) {
    s.avancer();
    if (premierMort === null && b.pertes[0] + b.pertes[1] > 0) premierMort = b.temps;
  }
  return { ...b.fin, premierMort };
}

const AFFICHES = [
  ['equilibree', 'equilibree'],
  ['prudente', 'equilibree'],
  ['agressive', 'equilibree'],
  ['prudente', 'agressive'],
];
traiter('parties', partie);
if (lance(import.meta.url)) {
  const [n = 4, duree = 20, soldats = 100] = process.argv.slice(2).map(Number),
    parties = AFFICHES.flatMap((ia, k) =>
      Array.from({ length: n }, (_, g) => ({ k, ia, graine: g + 1, duree, soldats })),
    ),
    r = await repartir('parties', import.meta.url, parties),
    res = AFFICHES.map((_, k) => r.filter((_, i) => parties[i].k === k));
  AFFICHES.forEach((ia, k) => {
    console.log(`\n${ia[0]} (bleu) contre ${ia[1]} (rouge)`);
    for (const r of res[k])
      console.log(
        `  gagnant ${r.gagnant ? 'rouge' : 'bleu '} par ${r.raison.padEnd(7)} à ${(r.temps / 60).toFixed(1).padStart(4)} min   debout ${String(r.debout[0]).padStart(3)} / ${String(r.debout[1]).padStart(3)}   creusé ${r.creuse.join(' / ')} m   terrain ${r.terrain[0].toFixed(0)} %   premier mort ${(r.premierMort / 60).toFixed(1)} min`,
      );
  });
}
