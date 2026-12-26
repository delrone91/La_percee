// La forme d'une troupe : choisie avec l'ordre, ou changée en route.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arene, avancer, ETAT, grille, ordre } from '../aide.mjs';
import { cadrer, disposer, FORMES } from '../../src/commun/formation.js';
import { HAUTEUR, LARGEUR, choisirSecteur } from '../../src/commun/terrain.js';

const taille = (n, forme) => cadrer(disposer(n, 2, forme), 158, 136, 0, -1);
const former = (b, soldats, forme) => b.recevoir(0, { type: 'former', soldats, forme });

test('chaque forme place tout le monde, sans jamais superposer deux hommes', () => {
  choisirSecteur('ferme');
  for (const genre of FORMES)
    for (const n of [2, 3, 7, 16, 60, 400]) {
      const l = disposer(n, 2, { genre }).flat();
      assert.equal(l.length, n, `${genre}, ${n}`);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < i; j++) {
          const d = Math.hypot(l[i][0] - l[j][0], l[i][1] - l[j][1]);
          assert.ok(d > 0.9, `${genre}, ${n} : ${d.toFixed(2)} m entre deux hommes`);
        }
    }
});
test('chaque forme a bien sa silhouette', () => {
  const t = Object.fromEntries(FORMES.map((genre) => [genre, taille(100, { genre })])),
    rapport = (g) => t[g].large / t[g].profond;
  assert.ok(rapport('ligne') > 20);
  assert.ok(rapport('rectangle') > 2.5 && rapport('rectangle') < 6);
  assert.ok(Math.abs(rapport('carre') - 1) < 0.25 && Math.abs(rapport('rond') - 1) < 0.15);
  assert.ok(rapport('colonne') < 0.3);
  assert.equal(taille(30, { genre: 'ligne' }).profond, 0, 'une petite ligne n’a qu’un rang');
});
test('la largeur demandée est respectée, et une ligne de mille hommes tient dans le secteur', () => {
  for (const [genre, large] of [
    ['rectangle', 6],
    ['rectangle', 50],
    ['rond', 30],
    ['rond', 50],
  ])
    assert.ok(Math.abs(taille(100, { genre, large }).large - large) < 4, `${genre} de ${large} m`);
  assert.ok(taille(100, { genre: 'rond', large: 3 }).large > 15, 'trop serré : on garde de quoi se tenir debout');
  const rangs = disposer(1000, 2, { genre: 'ligne' }),
    c = cadrer(rangs, 5, 5, 0, -1);
  for (const [u, v] of rangs.flat()) {
    const x = c.x + v,
      y = c.y - u;
    assert.ok(x >= 1.9 && x <= LARGEUR - 1.9 && y >= 1.9 && y <= HAUTEUR - 1.9);
  }
});

test('un ordre avec une forme : la troupe s’y range à l’arrivée', () => {
  const { b, B } = arene(grille(150, 170, 24, 8));
  assert.ok(ordre(b, 0, 'aller', B, 158, 158, { forme: { genre: 'ligne', angle: -Math.PI / 2 } }).ok);
  assert.equal(b.mission[B[0]].disposition.genre, 'ligne');
  avancer(b, 40);
  const X = B.map((i) => b.x[i]),
    Y = B.map((i) => b.y[i]),
    l = Math.max(...X) - Math.min(...X),
    p = Math.max(...Y) - Math.min(...Y);
  assert.ok(l > 40 && l > p * 4, `${l.toFixed(0)} x ${p.toFixed(0)} m`);
});
test('changer de forme en route : même but, même direction, et la suite des ordres est gardée', () => {
  const { b, B } = arene(grille(150, 172, 24, 8));
  ordre(b, 0, 'aller', B, 158, 156);
  ordre(b, 0, 'aller', B, 120, 160, { suite: true });
  avancer(b, 2);
  const avant = { ...b.mission[B[0]].disposition };
  assert.ok(former(b, B.slice(0, 1), { genre: 'colonne' }).ok, 'un seul homme choisi suffit : c’est tout son groupe');
  const m = b.mission[B[5]],
    d = m.disposition;
  assert.equal(d.genre, 'colonne');
  assert.equal(d.angle, avant.angle);
  assert.deepEqual([d.x, d.y].map(Math.round), [158, 156]);
  assert.equal(m.etapes.length, 2);
  assert.equal(m.courant, 0);
  assert.ok(former(b, B, { genre: 'rectangle', angle: 0, large: 8 }).ok);
  assert.ok(Math.abs(b.mission[B[0]].disposition.large - 8) < 4);
  assert.equal(b.mission[B[0]].disposition.angle, 0);
});
test('l’assaut aussi prend une forme', () => {
  const { b, B } = arene(grille(150, 172, 30, 10), [[150, 40]]);
  ordre(b, 0, 'attaquer', B, 150, 120, { forme: { genre: 'colonne' } });
  assert.equal(b.mission[B[0]].disposition.genre, 'colonne');
  assert.ok(B.every((i) => b.etat[i] === ETAT.assaut));
});
test('formes refusées : inconnue, ou troupe qui ne marche pas ; et chacun ne forme que ses hommes', () => {
  const { b, B } = arene(grille(150, 172, 10));
  assert.ok(former(b, B, { genre: 'ligne' }).erreur, 'personne n’est en route');
  ordre(b, 0, 'aller', B, 158, 156);
  for (const f of [null, {}, { genre: 'étoile' }]) assert.ok(former(b, B, f).erreur);
  assert.ok(b.recevoir(0, { type: 'former', forme: { genre: 'ligne' } }).erreur);
  assert.ok(b.recevoir(1, { type: 'former', soldats: B, forme: { genre: 'ligne' } }).erreur);
  assert.equal(b.mission[B[0]].disposition.genre, 'rectangle');
});
