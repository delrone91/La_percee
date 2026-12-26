// L'ordre des dossiers : les règles du jeu ne savent pas qu'on les affiche.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bataille } from '../../src/bataille/bataille.js';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src');
/** Ce que chaque dossier a le droit d'importer, en plus de lui-même. */
const PERMIS = {
  commun: [],
  bataille: ['commun'],
  son: ['commun'],
  affichage: ['commun', 'three'],
  menu: ['commun', 'affichage', 'interface', 'three', 'images'],
  interface: ['commun', 'affichage', 'menu', 'son', 'three', 'ouvrier'],
};

const imports = new Map();
for (const dossier of fs.readdirSync(SRC))
  for (const f of fs.readdirSync(path.join(SRC, dossier))) {
    const nom = `${dossier}/${f}`,
      texte = fs.readFileSync(path.join(SRC, nom), 'utf8'),
      cibles = [...texte.matchAll(/^(?:import|export)\b[^;]*?from '([^']+)';/gm)].map((m) => m[1]);
    imports.set(
      nom,
      cibles.map((c) => (c.startsWith('.') ? path.posix.join(dossier, c) : c)),
    );
  }

test('chaque dossier n’importe que ce qu’il a le droit de connaître', () => {
  for (const [nom, cibles] of imports) {
    const dossier = nom.split('/')[0];
    assert.ok(PERMIS[dossier], `dossier inconnu : ${dossier}`);
    for (const c of cibles) {
      const vers = c.includes('/images/') ? 'images' : c.split('/')[0];
      assert.ok(vers === dossier || PERMIS[dossier].includes(vers), `${nom} importe ${c}`);
    }
  }
});

test('aucun fichier ne dépend de lui-même en faisant le tour', () => {
  const vus = new Map(); // 1 : en cours, 2 : sûr
  const suivre = (nom, chemin) => {
    if (vus.get(nom) === 2 || !imports.has(nom)) return;
    assert.notEqual(vus.get(nom), 1, `boucle : ${[...chemin, nom].join(' → ')}`);
    vus.set(nom, 1);
    for (const c of imports.get(nom)) suivre(c, [...chemin, nom]);
    vus.set(nom, 2);
  };
  for (const nom of imports.keys()) suivre(nom, []);
  assert.equal(vus.size, imports.size);
});

test('deux batailles de tailles différentes en même temps : une erreur claire, pas une bataille faussée', () => {
  const petite = new Bataille({ soldats: 50 });
  petite.avancer();
  const grande = new Bataille({ soldats: 1000 });
  grande.avancer();
  assert.throws(() => petite.avancer(), /une seule taille de carte/);
  const autre = new Bataille({ soldats: 100 });
  autre.avancer();
  petite.avancer(); // la même carte est revenue
});
