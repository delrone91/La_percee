import test from 'node:test'; import assert from 'node:assert/strict';
import { arene, avancer, ETAT, grille, ordre, placer, suite } from '../aide.mjs';
import { POSTES, POSITIONS } from '../../src/commun/terrain.js';
import { Bataille } from '../../src/bataille/bataille.js';

const auPoste = (c, n) => grille(POSTES[c].x - 2, POSTES[c].y - 1, n, 4, 1.3);

test('prendre le poste ennemi donne la victoire', () => { const { b } = arene(auPoste(1, 8), [[300, 20]]); avancer(b, 12); assert.equal(b.fin.gagnant, 0); assert.equal(b.fin.raison, 'poste'); assert.ok(b.evenements.some((e) => e.e === 'fin')); });
test('et l’ennemi peut prendre le mien, avec les mêmes règles', () => { const { b } = arene([[300, 250]], auPoste(0, 8)); avancer(b, 12); assert.equal(b.fin.gagnant, 1); assert.equal(b.fin.raison, 'poste'); });
test('un homme seul met bien plus longtemps à prendre le poste', () => { const { b } = arene(auPoste(1, 1), [[300, 20]]); avancer(b, 15); assert.equal(b.fin, null); assert.ok(b.prise[1] > 1 && b.prise[1] < 3); });
test('un poste défendu ne tombe pas, et se reprend', () => { const { b, B, R } = arene(auPoste(1, 6), auPoste(1, 6)); for (const i of [...B, ...R]) b.vie[i] = 1e6; b.prise[1] = 5; avancer(b, 6); assert.equal(b.fin, null); assert.ok(b.prise[1] < 1); });
test('des fuyards ne prennent rien', () => { const { b, B } = arene(auPoste(1, 8), [[300, 20]]); for (const i of B) { b.etat[i] = ETAT.fuite; b.moral[i] = 0; } const p = b.prise[1]; for (let k = 0; k < 5; k++) b.avancer(); assert.ok(b.prise[1] <= p); });
test('plus personne en face : la bataille est finie', () => { const { b, R } = arene([[150, 200]], [[150, 60]]); b.pertes[1] = 99; b.mourir(R[0]); assert.deepEqual([b.fin.gagnant, b.fin.raison], [0, 'aneanti']); });
test('à la fin du temps, celui qui tient le plus de terrain gagne', () => { const { b } = arene(grille(150, 110, 4), [[150, 30]], { duree: 1 }); b.recharge.fill(1e9); avancer(b, 61); assert.equal(b.fin.raison, 'temps'); assert.equal(b.fin.gagnant, 0); assert.ok(b.fin.terrain[0] > 60); assert.ok(Math.abs(b.fin.terrain[0] + b.fin.terrain[1] - 100) < 1e-9); assert.ok(b.fin.temps >= 60 && b.fin.temps < 60.2); });
test('au départ, chacun tient la moitié du terrain', () => { const t = new Bataille({ soldats: 100 }).terrainTenu(); assert.ok(Math.abs(t[0] - 50) < 5, `${t}`); });
test('après la fin, plus rien ne bouge et les ordres sont refusés', () => { const { b, B } = arene(auPoste(1, 8), [[300, 20]]); avancer(b, 12); const t = b.tick; b.avancer(); assert.equal(b.tick, t); assert.ok(ordre(b, 0, 'aller', B, 10, 10).erreur); });
test('positions : trois hommes la prennent, un seul la garde, vide elle redevient neutre', () => {
  const p = POSITIONS[2], { b, B } = arene(grille(p.x - 2, p.y, 3), [[300, 20]]); avancer(b, 10); assert.equal(b.positions[2].tenu, 0); assert.ok(b.evenements.some((e) => e.e === 'alerte' && /Ferme/.test(e.texte))); placer(b, B[0], 20, 250); placer(b, B[1], 22, 250); avancer(b, 10); assert.equal(b.positions[2].tenu, 0); placer(b, B[2], 24, 250); avancer(b, 30); assert.equal(b.positions[2].tenu, -1);
});
test('positions : l’ennemi plus nombreux la reprend', () => { const p = POSITIONS[1], { b, R } = arene([[300, 250]], grille(p.x - 3, p.y - 9, 6)); b.positions[1].tenu = 0; b.positions[1].progres = 1; for (const i of R) b.vie[i] = 1e6; avancer(b, 20); assert.equal(b.positions[1].tenu, 1); });
test('bilan de fin : soldats debout, mètres creusés, durée', () => { const { b, B } = arene([...auPoste(1, 8), ...grille(150, 172, 8)], [[300, 20]]); b.pertes[0] = 84; ordre(b, 0, 'creuser', B.slice(8), 0, 0, { trace: [[148, 170], [156, 170]] }); avancer(b, 30); assert.equal(b.fin.debout[0], 16); assert.ok(b.fin.creuse[0] >= 1); assert.equal(b.fin.total, 100); });
test('déploiement : tout le monde est vivant, dans son camp, à toutes les tailles', () => { for (const n of [5, 50, 100, 200, 500]) { const b = new Bataille({ soldats: n }); assert.ok(suite(n * 2).every((i) => b.vivant(i) && Number.isFinite(b.x[i]))); assert.ok(suite(n).every((i) => b.y[i] > 175), `${n} bleus`); assert.ok(suite(n, n).every((i) => b.y[i] < 95), `${n} rouges`); } });
test('sans limite de temps, la bataille continue bien au-delà de 20 minutes', () => { const { b } = arene(grille(150, 200, 4), [[150, 30]], { duree: 0 }); assert.equal(b.duree, Infinity); assert.equal(b.prevue, 1200); b.recharge.fill(1e9); b.tick = 13000; avancer(b, 5); assert.ok(b.temps > 1290); assert.equal(b.fin, null); });
