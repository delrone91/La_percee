import test from 'node:test'; import assert from 'node:assert/strict';
import { Serveur, vuePour } from '../../src/bataille/serveur.js';
import { Commandant } from '../../src/bataille/ia.js';
import { partie } from '../aide.mjs';

test('l’IA ne triche pas : elle ne reçoit que les ennemis visibles', () => { const s = new Serveur({ soldats: 50 }); for (let t = 0; t < 50; t++) s.avancer(); const v = vuePour(s.b, 1); assert.equal(v.ennemis.length, [...s.b.vu].slice(0, 50).filter(Boolean).length); assert.equal(v.moi.length, 50); assert.ok(!('b' in v)); });
test('l’IA donne ses ordres sous forme de messages, comme un joueur', () => { const s = new Serveur({ soldats: 100 }), ia = new Commandant(1, 'equilibree', 5); for (let t = 0; t < 20; t++) s.b.avancer(); for (const o of ia.penser(vuePour(s.b, 1))) { assert.equal(o.type, 'ordre'); assert.ok(o.soldats.every((i) => i >= 100)); structuredClone(o); } });
test('un caractère inconnu retombe sur l’équilibrée', () => { assert.deepEqual(new Commandant(0, 'folle').c, new Commandant(0, 'equilibree').c); });
test('l’IA n’abandonne pas : même réduite à quelques hommes, elle finit par retenter quelque chose', () => { for (const graine of [4, 6]) { const { s, b } = partie({ soldats: 100, duree: 20, graine, ia: 'agressive' }, [false, false]); let dernier = 0, vide = 0; const f = b.recevoir.bind(b); b.recevoir = (c, m) => { dernier = b.temps; return f(c, m); }; while (!b.fin && b.temps < 1190) { s.avancer(); if (Math.min(100 - b.pertes[0], 100 - b.pertes[1]) >= 10) vide = Math.max(vide, b.temps - dernier); } assert.ok(vide < 260, `graine ${graine} : ${vide.toFixed(0)} s sans un seul ordre`); } });
