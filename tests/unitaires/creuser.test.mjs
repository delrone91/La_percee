import test from 'node:test';
import assert from 'node:assert/strict';
import { arene, avancer, ETAT, grille, ordre } from '../aide.mjs';
import { dureeCreuser } from '../../src/commun/regles.js';
import { HAUTEUR, LARGEUR } from '../../src/commun/terrain.js';

const chrono = (n, m) => {
  const { b, B } = arene(grille(150, 160, n, 6, 1.5));
  const r = ordre(b, 0, 'creuser', B, 0, 0, {
      trace: [
        [150, 158],
        [150 + m, 158],
      ],
    }),
    t = b.terrain.tranchees.get(r.tranchee);
  let s = 0;
  while (t.prevue && s < 400) {
    avancer(b, 0.5);
    s += 0.5;
  }
  return { s, b, B, t };
};

const rangees = (n) =>
  Array.from({ length: n }, (_, k) => {
    const x = 60 + (k % 10) * 18,
      y = 150 + Math.floor(k / 10) * 5;
    return [
      [x, y],
      [x + 5, y],
    ];
  });
test('26 m à 12 soldats prennent environ 1 min 10', () => {
  const { s, b } = chrono(12, 26);
  assert.ok(s > 66 && s < 92, `${s} s`);
  assert.ok(Math.abs(b.creuse[0] - 27) < 1.5);
});
test('plus on est nombreux, plus ça va vite', () => {
  const a = chrono(4, 10).s,
    c = chrono(16, 10).s;
  assert.ok(a > c * 2.4, `${a} s contre ${c} s`);
  assert.ok(a < dureeCreuser(11, 4) * 1.35);
});
test('un soldat seul creuse son trou, lentement, puis s’y met à l’abri', () => {
  const { s, b, B } = chrono(1, 2.2);
  assert.ok(s > 50);
  avancer(b, 8);
  assert.ok(b.terrain.abri(b.x[B[0]], b.y[B[0]]) > 0.8);
});
test('la tranchée avance du départ vers le bout, et devient un vrai abri', () => {
  const { b, B } = arene(grille(150, 160, 6)),
    t = b.terrain.tranchees.get(
      ordre(b, 0, 'creuser', B, 0, 0, {
        trace: [
          [150, 158],
          [170, 158],
        ],
      }).tranchee,
    );
  avancer(b, 40);
  assert.ok(t.travail[0] === 1 && t.travail.at(-1) === 0);
  assert.ok(b.terrain.abri(150.5, 158) > 0.9);
  assert.ok(b.places.x.some((x, k) => Math.abs(x - 151) < 1 && Math.abs(b.places.y[k] - 158) < 1));
});
test('ceux qui creusent ne tirent pas', () => {
  const { b, B } = arene(grille(150, 158, 6), [[150, 118]]);
  ordre(b, 0, 'creuser', B, 0, 0, {
    trace: [
      [146, 158],
      [160, 158],
    ],
  });
  let tirs = 0;
  b.vie[100] = 1e6;
  avancer(b, 15, () => {
    tirs += b.evenements.filter((e) => e.e === 'tir' && e.i < 100).length;
    b.evenements = [];
  });
  assert.equal(tirs, 0);
});
test('un chantier abandonné garde ce qui est creusé, sans tracé fantôme', () => {
  const { b, B } = arene(grille(150, 160, 6)),
    t = b.terrain.tranchees.get(
      ordre(b, 0, 'creuser', B, 0, 0, {
        trace: [
          [150, 158],
          [175, 158],
        ],
      }).tranchee,
    );
  avancer(b, 25);
  const avant = b.creuse[0];
  ordre(b, 0, 'aller', B, 120, 170);
  assert.equal(t.prevue, false);
  avancer(b, 20);
  assert.equal(b.creuse[0], avant);
  assert.ok(avant > 2 && avant < 20);
});
test('des piocheurs sous le feu continuent de creuser', () => {
  const mesurer = (feu) => {
    const { b, B } = arene(grille(150, 160, 6));
    ordre(b, 0, 'creuser', B, 0, 0, {
      trace: [
        [148, 158],
        [160, 158],
      ],
    });
    avancer(b, 15, () => {
      if (feu) for (const i of B) b.stress[i] = 100;
    });
    return b.creuse[0];
  };
  const a = mesurer(false),
    c = mesurer(true);
  assert.ok(a > 1.5 && Math.abs(a - c) < 0.01, `${c} m contre ${a} m`);
});
test('une tranchée peut traverser tout le secteur ; un tracé absurde est ramené dedans', () => {
  const { b, B } = arene(grille(150, 170, 5)),
    r = ordre(b, 0, 'creuser', B, 0, 0, {
      trace: [
        [-900, -900],
        [9000, 9000],
      ],
    }),
    t = b.terrain.tranchees.get(r.tranchee);
  assert.ok(t.ech.length > 400, `${t.ech.length} m`);
  assert.ok(t.ech.every(([x, y]) => x >= 2 && y >= 2 && x <= LARGEUR - 2 && y <= HAUTEUR - 2));
  avancer(b, 2);
  assert.ok(B.every((i) => b.etat[i] === ETAT.creuse));
});
test('une tranchée part de rien, loin de toute autre, ou d’une tranchée existante', () => {
  const { b, B } = arene(grille(150, 172, 8)),
    seule = b.terrain.tranchees.get(
      ordre(b, 0, 'creuser', B, 0, 0, {
        trace: [
          [150, 165],
          [162, 165],
        ],
      }).tranchee,
    );
  avancer(b, 90);
  assert.equal(seule.prevue, false);
  assert.ok(seule.prof.every((v) => v === 255));
  assert.ok(b.terrain.profondeur(156, 165) > 1.5);
  const d = [...b.terrain.tranchees.values()].find(
      (t) => t.depart && t.camp === 0 && t.ech.some(([x]) => Math.abs(x - 150) < 1),
    ),
    [x, y] = d.ech.reduce((m, q) => (Math.abs(q[0] - 150) < Math.abs(m[0] - 150) ? q : m));
  ordre(b, 0, 'creuser', B, 0, 0, {
    trace: [
      [x, y],
      [x, y - 14],
    ],
  });
  avancer(b, 130);
  for (let k = 0; k <= 13; k++) assert.ok(b.terrain.profondeur(x, y - k) > 1.4, `passage bouché à ${k} m`);
});
test('annuler une tranchée : le chantier s’arrête, ce qui est creusé reste, les soldats sont libres', () => {
  const { b, B } = arene(grille(150, 160, 6)),
    t = b.terrain.tranchees.get(
      ordre(b, 0, 'creuser', B, 0, 0, {
        trace: [
          [150, 158],
          [175, 158],
        ],
      }).tranchee,
    );
  avancer(b, 25);
  const avant = b.creuse[0];
  assert.ok(avant > 2);
  b.evenements = [];
  assert.deepEqual(b.recevoir(0, { type: 'annuler', tranchee: t.id }), { ok: true });
  assert.equal(t.prevue, false);
  assert.equal(t.change, true);
  assert.ok(B.every((i) => !b.mission[i] && b.etat[i] !== ETAT.creuse));
  assert.ok(!b.evenements.some((e) => e.texte === 'La tranchée est finie'));
  avancer(b, 20);
  assert.equal(b.creuse[0], avant);
  assert.ok(b.recevoir(0, { type: 'annuler', tranchee: t.id }).erreur, 'deux fois : refusé');
});
test('annuler une tranchée : le reste des ordres continue, et l’adversaire ne peut rien annuler', () => {
  const { b, B, R } = arene(grille(150, 160, 6), [[150, 20]]),
    id = (r) => r.tranchee,
    a = id(
      ordre(b, 0, 'creuser', B, 0, 0, {
        trace: [
          [150, 158],
          [175, 158],
        ],
      }),
    ),
    c = id(
      ordre(b, 0, 'creuser', B, 0, 0, {
        trace: [
          [150, 150],
          [160, 150],
        ],
        suite: true,
      }),
    );
  ordre(b, 0, 'aller', B, 130, 170, { suite: true });
  avancer(b, 3);
  for (const m of [{ tranchee: a }, { tranchee: 9999 }, {}]) assert.ok(b.recevoir(1, { type: 'annuler', ...m }).erreur);
  const T = b.terrain.tranchees;
  assert.equal(T.get(a).prevue, true);
  assert.ok(R.length);
  b.recevoir(0, { type: 'annuler', tranchee: c });
  const m = b.mission[B[0]];
  assert.deepEqual(
    m.etapes.map((e) => e.type),
    ['creuser', 'aller'],
    'l’étape à venir disparaît',
  );
  assert.equal(T.get(c).prevue, false);
  b.recevoir(0, { type: 'annuler', tranchee: a });
  assert.equal(m.etapes[m.courant].type, 'aller', 'on passe à la suite');
  avancer(b, 40);
  assert.ok(B.every((i) => Math.hypot(b.x[i] - 130, b.y[i] - 170) < 12));
});
test('rejoindre un chantier : les renforts creusent la même tranchée, et ça va plus vite', () => {
  const chantier = (renfort) => {
    const { b, B } = arene([...grille(150, 160, 4), ...grille(150, 164, 8)]),
      eux = B.slice(4),
      t = b.terrain.tranchees.get(
        ordre(b, 0, 'creuser', B.slice(0, 4), 0, 0, {
          trace: [
            [150, 158],
            [166, 158],
          ],
        }).tranchee,
      );
    avancer(b, 10);
    if (renfort) {
      const n = b.terrain.tranchees.size,
        r = ordre(b, 0, 'creuser', eux, 0, 0, { rejoindre: t.id });
      assert.deepEqual(r, { ok: true, tranchee: t.id });
      assert.equal(b.terrain.tranchees.size, n, 'pas de nouvelle tranchée');
      assert.equal(b.missions.size, 1, 'un seul groupe');
      assert.ok(eux.every((i) => b.etat[i] === ETAT.creuse));
    }
    let s = 10;
    while (t.prevue && s < 400) {
      avancer(b, 0.5);
      s += 0.5;
    }
    return s;
  };
  const seuls = chantier(false),
    aides = chantier(true);
  assert.ok(aides < seuls * 0.65, `${aides} s contre ${seuls} s`);
});
test('rejoindre : ni une tranchée finie, ni celle d’en face ; et en étape suivante, on y va après', () => {
  const { b, B } = arene(grille(150, 162, 8)),
    t = b.terrain.tranchees.get(
      ordre(b, 0, 'creuser', B.slice(0, 4), 0, 0, {
        trace: [
          [150, 158],
          [172, 158],
        ],
      }).tranchee,
    ),
    eux = B.slice(4);
  assert.ok(b.recevoir(1, { type: 'ordre', ordre: 'creuser', soldats: [100], x: 1, y: 1, rejoindre: t.id }).erreur);
  assert.ok(ordre(b, 0, 'creuser', eux, 0, 0, { rejoindre: 9999 }).erreur);
  ordre(b, 0, 'aller', eux, 156, 168);
  ordre(b, 0, 'creuser', eux, 0, 0, { rejoindre: t.id, suite: true });
  avancer(b, 1);
  assert.ok(eux.every((i) => b.etat[i] === ETAT.marche));
  avancer(b, 25);
  assert.ok(
    eux.every((i) => b.etat[i] === ETAT.creuse),
    'ils ont rejoint le chantier',
  );
  avancer(b, 90);
  assert.equal(t.prevue, false);
  assert.ok(B.every((i) => !b.mission[i]));
  assert.ok(ordre(b, 0, 'creuser', eux, 0, 0, { rejoindre: t.id }).erreur, 'finie : refusé');
});
test('tranchée finie : ceux qui l’ont creusée se postent dedans, répartis d’un bout à l’autre', () => {
  const { b, B } = arene(grille(150, 170, 8)),
    t = b.terrain.tranchees.get(
      ordre(b, 0, 'creuser', B, 0, 0, {
        trace: [
          [142, 165],
          [160, 165],
        ],
      }).tranchee,
    );
  for (let s = 0; t.prevue && s < 200; s++) avancer(b, 1);
  avancer(b, 15);
  assert.ok(
    B.every((i) => b.terrain.profondeur(b.x[i], b.y[i]) > 1.1 && b.arrive[i]),
    'tous au fond',
  );
  assert.ok(B.every((i) => b.places.de[b.place[i]] === t));
  const x = B.map((i) => b.x[i]);
  assert.ok(Math.max(...x) - Math.min(...x) > 12, 'bien répartis');
});
test('trop nombreux pour la tranchée : le surplus va dans la tranchée amie la plus proche', () => {
  const { b, B } = arene(grille(150, 178, 14)),
    t = b.terrain.tranchees.get(
      ordre(b, 0, 'creuser', B, 0, 0, {
        trace: [
          [150, 174],
          [155, 174],
        ],
      }).tranchee,
    );
  for (let s = 0; t.prevue && s < 200; s++) avancer(b, 1);
  avancer(b, 45);
  const ici = B.filter((i) => b.places.de[b.place[i]] === t),
    la = B.filter((i) => b.places.de[b.place[i]] && b.places.de[b.place[i]] !== t);
  assert.ok(ici.length >= 4 && ici.length <= 7, `${ici.length} dedans`);
  assert.equal(ici.length + la.length, 14, 'personne ne reste dehors');
  assert.ok(
    la.every((i) => b.places.de[b.place[i]].camp === 0 && b.places.de[b.place[i]].id === 0),
    'la première ligne, juste derrière',
  );
  assert.ok(B.every((i) => b.terrain.profondeur(b.x[i], b.y[i]) > 1));
});
test('plusieurs tranchées d’un seul ordre : la troupe se partage, s’entraide, puis se poste dans chacune', () => {
  const { b, B } = arene(grille(140, 172, 24, 12)),
    r = ordre(b, 0, 'creuser', B, 0, 0, {
      traces: [
        [
          [140, 168],
          [140, 154],
        ],
        [
          [150, 168],
          [178, 168],
        ],
        [
          [150, 158],
          [156, 158],
        ],
      ],
    }),
    T = r.tranchees.map((i) => b.terrain.tranchees.get(i));
  assert.equal(T.length, 3);
  assert.equal(b.missions.size, 3);
  assert.ok(
    B.every((i) => b.mission[i] && b.etat[i] === ETAT.creuse),
    'tout le monde s’y met',
  );
  const n = T.map((t) => [...b.missions.values()].find((m) => m.sienne === t).membres.size);
  assert.equal(
    n.reduce((a, v) => a + v, 0),
    24,
  );
  assert.ok(n[1] > n[0] && n[0] > n[2] && n[2] >= 2, `plus d’hommes sur la plus longue : ${n}`);
  let aide = 0,
    s = 0;
  while (T.some((t) => t.prevue) && s < 300) {
    avancer(b, 1);
    s++;
    aide = Math.max(aide, [...b.missions.values()].filter((m) => m.tranchee && m.tranchee !== m.sienne).length);
  }
  avancer(b, 1);
  assert.ok(
    T.every((t) => !t.prevue && t.prof.every((v) => v === 255)),
    'toutes finies',
  );
  assert.ok(aide >= 1, 'ceux qui ont fini vont aider les autres');
  assert.ok(s < 160, `${s} s`);
  avancer(b, 40);
  assert.ok(B.every((i) => !b.mission[i]));
  for (const t of T) assert.ok(B.filter((i) => b.places.de[b.place[i]] === t).length >= 2, 'chacune est tenue');
});
test('plusieurs tranchées avec trop peu d’hommes, ou en étape suivante : l’une après l’autre', () => {
  const { b, B } = arene(grille(150, 172, 3)),
    r = ordre(b, 0, 'creuser', B, 0, 0, {
      traces: [
        [
          [150, 168],
          [154, 168],
        ],
        [
          [158, 168],
          [162, 168],
        ],
      ],
    });
  assert.equal(b.missions.size, 1);
  assert.deepEqual(
    [...b.missions.values()][0].etapes.map((e) => e.tranchee.id),
    r.tranchees,
  );
  for (let s = 0; r.tranchees.some((i) => b.terrain.tranchees.get(i).prevue) && s < 300; s++) avancer(b, 1);
  avancer(b, 1);
  assert.ok(r.tranchees.every((i) => b.terrain.tranchees.get(i).prof.every((v) => v === 255)));
  const c = arene(grille(150, 172, 8));
  ordre(c.b, 0, 'aller', c.B, 150, 165);
  const q = ordre(c.b, 0, 'creuser', c.B, 0, 0, {
    traces: [
      [
        [150, 160],
        [156, 160],
      ],
      [
        [160, 160],
        [166, 160],
      ],
    ],
    suite: true,
  });
  assert.deepEqual(
    c.b.mission[c.B[0]].etapes.map((e) => e.type),
    ['aller', 'creuser', 'creuser'],
  );
  assert.equal(q.tranchees.length, 2);
  assert.ok(ordre(c.b, 0, 'creuser', c.B, 0, 0, { traces: [[[1, 1]], 'x', null] }).erreur);
});
test('un ordre, un chantier : annuler une de ses tranchées les annule toutes, sans toucher à un autre ordre', () => {
  const { b, B } = arene(grille(150, 172, 24)),
    T = (r) => r.tranchees.map((i) => b.terrain.tranchees.get(i)),
    A = T(ordre(b, 0, 'creuser', B.slice(0, 12), 0, 0, { traces: rangees(3) })),
    C = T(ordre(b, 0, 'creuser', B.slice(12), 0, 0, { traces: rangees(8).slice(6) }));
  assert.equal(new Set(A.map((t) => t.chantier)).size, 1);
  assert.notEqual(A[0].chantier, C[0].chantier);
  avancer(b, 3);
  assert.ok(b.recevoir(0, { type: 'annuler', tranchee: A[1].id }).ok);
  assert.ok(A.every((t) => !t.prevue));
  assert.ok(C.every((t) => t.prevue));
  assert.ok(B.slice(0, 12).every((i) => !b.mission[i]));
  assert.ok(B.slice(12).every((i) => b.mission[i]));
  assert.ok(b.recevoir(0, { type: 'annuler', tranchee: A[0].id }).erreur, 'deux fois : refusé');
});
test('trente tranchées d’un seul ordre : toutes prévues, toutes creusées, sans tracé fantôme', () => {
  const { b, B } = arene(grille(140, 172, 40, 20)),
    r = ordre(b, 0, 'creuser', B, 0, 0, { traces: rangees(30) }),
    T = r.tranchees.map((i) => b.terrain.tranchees.get(i));
  assert.equal(T.length, 30);
  assert.equal(b.missions.size, 20, 'des équipes de deux');
  assert.ok(T.every((t) => t.prevue));
  assert.ok(B.every((i) => b.mission[i]));
  for (let s = 0; T.some((t) => t.prevue) && s < 400; s++) avancer(b, 1);
  avancer(b, 1);
  assert.ok(
    T.every((t) => !t.prevue && t.prof.every((v) => v === 255)),
    `${T.filter((t) => !t.prof.every((v) => v === 255)).length} pas finies`,
  );
  avancer(b, 60);
  assert.ok(B.every((i) => !b.mission[i]));
});
test('beaucoup de tranchées en étapes suivantes : aucune n’est oubliée', () => {
  const { b, B } = arene(grille(150, 172, 6));
  ordre(b, 0, 'aller', B, 150, 165);
  const r = ordre(b, 0, 'creuser', B, 0, 0, { traces: rangees(20), suite: true });
  assert.equal(r.tranchees.length, 20);
  assert.equal(b.mission[B[0]].etapes.length, 21);
});
test('si toute la troupe reçoit un autre ordre, les tranchées jamais commencées ne restent pas dessinées', () => {
  const { b, B } = arene(grille(150, 172, 8)),
    T = ordre(b, 0, 'creuser', B, 0, 0, { traces: rangees(10) }).tranchees.map((i) => b.terrain.tranchees.get(i));
  avancer(b, 2);
  ordre(b, 0, 'aller', B, 150, 178);
  assert.ok(T.every((t) => !t.prevue));
});
test('annuler un chantier en étapes suivantes : le groupe garde ses autres ordres', () => {
  const { b, B } = arene(grille(150, 172, 6));
  ordre(b, 0, 'aller', B, 150, 165);
  const r = ordre(b, 0, 'creuser', B, 0, 0, { traces: rangees(4), suite: true });
  ordre(b, 0, 'aller', B, 160, 178, { suite: true });
  assert.ok(b.recevoir(0, { type: 'annuler', tranchee: r.tranchees[2] }).ok);
  assert.deepEqual(
    b.mission[B[0]].etapes.map((e) => e.type),
    ['aller', 'aller'],
  );
});
test('des renforts pour un chantier : répartis sur ses tranchées, sans déranger ceux qui y travaillent', () => {
  const { b, B } = arene(grille(140, 172, 26, 13)),
    premiers = B.slice(0, 6),
    renforts = B.slice(6),
    ligne = (x0, x1, y) => [
      [x0, y],
      [x1, y],
    ],
    traces = [ligne(130, 150, 160), ligne(130, 150, 152), ligne(160, 172, 160)],
    r = ordre(b, 0, 'creuser', premiers, 0, 0, { traces }),
    T = r.tranchees.map((i) => b.terrain.tranchees.get(i));
  avancer(b, 2);
  const avant = premiers.map((i) => b.mission[i]);
  // Tout le monde est choisi, comme quand on prend une troupe entière au cadre.
  assert.ok(ordre(b, 0, 'creuser', B, 0, 0, { rejoindre: T[2].id }).ok);
  assert.ok(
    premiers.every((i, k) => b.mission[i] === avant[k]),
    'les premiers restent où ils sont',
  );
  assert.ok(renforts.every((i) => b.mission[i] && T.includes(b.mission[i].tranchee)));
  const n = T.map((t) => renforts.filter((i) => b.mission[i].tranchee === t).length);
  assert.ok(Math.min(...n) >= 2, `sur chacune : ${n}`);
  let s = 0;
  for (; T.some((t) => t.prevue) && s < 200; s++) avancer(b, 1);
  assert.ok(s < 120, `${s} s`);
});
test('un homme seul peut aider un chantier de plusieurs tranchées', () => {
  const { b, B } = arene(grille(140, 172, 5)),
    r = ordre(b, 0, 'creuser', B.slice(0, 4), 0, 0, { traces: rangees(2) });
  assert.ok(ordre(b, 0, 'creuser', [B[4]], 0, 0, { rejoindre: r.tranchees[0] }).ok);
  assert.ok(b.mission[B[4]]);
});
test('une seule alerte pour tout un chantier, quand sa dernière tranchée est finie', () => {
  const { b, B } = arene(grille(140, 172, 24, 12)),
    T = ordre(b, 0, 'creuser', B, 0, 0, { traces: rangees(4) }).tranchees.map((i) => b.terrain.tranchees.get(i)),
    alertes = [];
  for (let t = 0; t < 2500 && b.missions.size; t++) {
    b.avancer();
    for (const e of b.evenements)
      if (e.e === 'alerte' && /finie/.test(e.texte)) alertes.push([e.texte, T.filter((q) => q.prevue).length]);
    b.evenements = [];
  }
  assert.deepEqual(alertes, [['Les tranchées sont finies', 0]]);
});
