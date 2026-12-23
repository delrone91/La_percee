// Rassemble les modèles cuits par Blender dans jeu/moteur/modeles.js.
// Usage : node modeles/assembler.mjs <dossier des modèles cuits>
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const OBJETS = ['pioche', 'pelle', 'sifflet', 'cordon', 'sacoche', 'boussole', 'montre', 'baionnette', 'casque', 'barbeles', 'cisaille', 'plaque', 'eclat0', 'eclat1', 'eclat2', 'eclat3', 'eclat4', 'eclat5'];
const lire = (n) => JSON.parse(fs.readFileSync(path.join(process.argv[2], n + '.json'), 'utf8')), sortie = path.join(path.dirname(fileURLToPath(import.meta.url)), '../jeu/moteur/modeles.js');
fs.writeFileSync(sortie, '// Généré par modeles/assembler.mjs depuis Blender.\nwindow.MODELES = ' + JSON.stringify({ poilu: lire('poilu'), allemand: lire('allemand'), decor: lire('decor'), accessoires: Object.fromEntries(OBJETS.map((n) => [n, lire(n)])) }) + ';\n');
console.log((fs.statSync(sortie).size / 1e6).toFixed(1) + ' Mo');
