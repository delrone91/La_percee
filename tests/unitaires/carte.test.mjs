import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RACINE, carte, charger, partie, trajet } from '../../outils/carte/enregistrer.mjs';
import { Releves } from '../../outils/carte/releves.mjs';
import { lireOptions, produire } from '../../outils/carte/carte.mjs';

const M = await charger(),
  positions = (q) => new Uint16Array(Uint8Array.from(Buffer.from(q.xy, 'base64')).buffer),
  etats = (q) => Buffer.from(q.etats, 'base64');

test('la carte 2D : même terrain que le jeu', () => {
  const c = carte(M);
  assert.equal(Buffer.from(c.relief, 'base64').length, c.rl * c.rh * 2);
  assert.equal(c.tranchees.length, 10);
  assert.ok(c.murs.length >= 7 && c.fils.length > 60);
  assert.equal(c.postes.length, 2);
});
test('une partie enregistrée : chaque soldat, chaque seconde, et la même issue que la vraie bataille', () => {
  const o = { graine: 3, ia: 'agressive', soldats: 60, duree: 6 },
    q = partie(M, o),
    X = positions(q),
    E = etats(q),
    s = new M.Serveur({ ...o });
  while (!s.b.fin) s.avancer();
  assert.equal(q.bilan.gagnant, s.b.fin.gagnant);
  assert.deepEqual(
    q.bilan.camps.map((c) => c.pertes),
    [...s.b.pertes],
    'noter ne change rien à la bataille',
  );
  assert.equal(X.length, q.images * q.n * 2);
  assert.equal(E.length, q.images * q.n);
  assert.ok(Math.abs(q.images - s.b.temps) <= 2);
  assert.equal(q.morts.length, s.b.pertes[0] + s.b.pertes[1]);
  for (const m of q.morts)
    assert.ok(m[2] >= 0 && m[2] <= 3168 && m[3] <= 2736 && ['balle', 'mine', 'corps à corps'].includes(m[4]));
  const k = (q.images - 1) * q.n;
  for (let i = 0; i < q.n; i += 7)
    assert.ok(Math.hypot(X[(k + i) * 2] / 100 - s.b.x[i], X[(k + i) * 2 + 1] / 100 - s.b.y[i]) < 4);
  assert.ok(q.ordres.length > 5 && q.chemins.length > 50 && q.tranchees.length >= 1);
});
test('un trajet seul : départ, but, distance et part en tranchée', () => {
  const q = trajet(M, { de: [190, 194], vers: [110, 195], soldats: 8 });
  assert.ok(q.arrivee > 20 && q.arrivee < 90, `${q.arrivee} s`);
  assert.ok(q.bilan.camps[0].abri > 90);
  assert.ok(q.bilan.camps[0].metres >= q.vol * 0.9);
  assert.equal(q.bilan.camps[0].pertes, 0);
  const d = trajet(M, { de: [150, 172], vers: [160, 150], soldats: 4, ordre: 'attaquer', ennemis: 3 });
  assert.ok(d.arrivee <= 240);
});
test('les anomalies : un soldat planté est signalé, un aller-retour ne l’est pas', () => {
  const faire = (bouger) => {
    const b = new M.Bataille({ soldats: 5, graine: 1 }),
      r = new Releves(b, M),
      a = b.avancer;
    b.avancer = () => a();
    for (let t = 0; t < 200; t++) {
      b.x[0] = 150 + bouger(t / 10);
      b.y[0] = 172;
      b.butX[0] = 250;
      b.butY[0] = 172;
      b.arrive[0] = 0;
      b.etat[0] = M.ETAT.marche;
      b.lent[0] = 0;
      b.chemin[0] = null;
      b.avancer();
    }
    return r.anomalies.filter((q) => q[1] === 'coincé' && q[2] === 0).length;
  };
  assert.ok(faire(() => 0) > 0, 'planté');
  assert.equal(
    faire((s) => 4 * Math.sin((s * Math.PI) / 4)),
    0,
    'aller-retour',
  );
});
test('le bilan de plusieurs parties, et les options', async () => {
  const d = await produire({ mode: 'bilan', parties: '3', soldats: '30', duree: '2' }),
    v = d.versions[0];
  assert.deepEqual(
    v.parties.map((q) => q.graine),
    [1, 2, 3],
  );
  assert.equal(v.passages[0].length, v.cl * v.ch);
  assert.equal(
    v.morts.flat().reduce((a, q) => a + q, 0),
    v.parties.reduce((a, q) => a + q.camps[0].pertes + q.camps[1].pertes, 0),
  );
  assert.deepEqual(lireOptions(['trajet', 'de=1,2']), { mode: 'trajet', de: '1,2' });
  assert.equal(lireOptions([]).mode, 'partie');
  assert.throws(() => lireOptions(['dessin']), /Mode inconnu/);
});
test('la page a tout ce qu’il lui faut, et ses sorties restent hors de git', () => {
  const p = fs.readFileSync(path.join(RACINE, 'outils/carte/page.html'), 'utf8');
  assert.equal(p.split(/\/\*DONNEES\*\/\s*null/).length, 2);
  for (const f of p.matchAll(/url\('\.\.\/\.\.\/\.\.\/([^']+)'\)/g))
    assert.ok(fs.existsSync(path.join(RACINE, f[1])), f[1]);
  assert.match(fs.readFileSync(path.join(RACINE, '.gitignore'), 'utf8'), /outils\/carte\/sorties/);
});
test('le bilan compte les morts chez soi à partir du milieu de la carte jouée, petite ou grande', () => {
  for (const [soldats, milieu] of [
    [100, 136.8],
    [1000, 190.8],
  ]) {
    const r = new Releves(new M.Bataille({ soldats }), M),
      mort = (i, y) => r.morts.push([0, i, 0, Math.round(y * 10), 'balle', 0, 0, 0]);
    mort(0, milieu + 5); // un bleu, au sud du milieu : chez lui
    mort(1, milieu - 5);
    mort(soldats, milieu - 5); // un rouge, au nord : chez lui
    assert.deepEqual(
      r.bilan().camps.map((c) => c.mortsChezLui),
      [1, 1],
    );
  }
});
