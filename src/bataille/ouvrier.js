// Le serveur dans un processus à part de la page. Remplacer ce fichier par une connexion réseau
// suffit pour jouer en ligne : les messages sont les mêmes.

import { Serveur } from './serveur.js';
import { DT } from '../commun/regles.js';

let serveur = null, horloge = null;
self.onmessage = ({ data: m }) => {
  if (m.type === 'commencer') {
    const sortie = (e) => self.postMessage(e, e.soldats instanceof ArrayBuffer ? [e.soldats] : []);
    serveur = m.spectacle ? new Serveur(m.partie, [null, null], sortie) : new Serveur(m.partie, [sortie, null]);
    for (let t = 0; t < (m.avance || 0) / DT && !serveur.b.fin; t++) serveur.avancer();
    let prochain = performance.now(); const pas = DT * 1000 / (m.partie.vitesse || 1);
    horloge = setInterval(() => {
      const t = performance.now(); let n = 0;
      while (prochain <= t && n++ < 5) { serveur.avancer(); prochain += pas; }
      if (t - prochain > 1000) prochain = t;            // la machine a dormi : on ne rattrape pas
      if (serveur.b.fin) clearInterval(horloge);
    }, Math.min(16, pas / 2));
  } else if (serveur) serveur.recevoir(0, m);
};
