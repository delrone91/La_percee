import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const lire = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8'),
  credits = lire('docs/CREDITS.md');

test('chaque son emprunté est cité, avec sa source', () => {
  const l = [...lire('outils/sons.py').matchAll(/'([\w.]+\.(?:wav|ogg|mp3|zip))': (?:OGA|ARMES|')/g)].map((m) => m[1]);
  assert.ok(l.length >= 19);
  for (const f of l) assert.ok(credits.includes('`' + f + '`'), `${f} manque dans CREDITS.md`);
});
test('chaque texture empruntée est citée, avec sa source', () => {
  const s = lire('modeles/textures.py'),
    l = new Set(
      [...s.matchAll(/: \('([a-z_0-9]+)', \d+/g), ...s.matchAll(/'([a-z_0-9]+)': '[dhn]+'/g)].map((m) => m[1]),
    );
  assert.equal(l.size, 16, [...l].join(', '));
  for (const f of l) assert.ok(credits.includes(`polyhaven.com/a/${f})`), `${f} manque dans CREDITS.md`);
});
test('les licences sont livrées avec le jeu', () => {
  assert.equal(lire('jeu/CREDITS.md'), credits, 'relancer « npm run construire »');
  assert.match(lire('jeu/moteur/LICENCE-three.txt'), /Permission is hereby granted/);
  assert.match(lire('jeu/polices/LICENCES-OFL.txt'), /SIL OPEN FONT LICENSE/);
});
