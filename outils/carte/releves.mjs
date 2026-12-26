// Note tout ce qui se passe dans une bataille, sans la changer : positions, morts, ordres, tranchées, anomalies.
// Les positions sont en centimètres, les autres longueurs et les temps en dixièmes : la page reste légère.

const PAS = 10, // calculs entre deux relevés : un par seconde
  EN_TRANCHEE = 0.8, // mètres de profondeur
  BLOQUE = 8, // secondes à marcher sans avancer avant de le signaler
  SILENCE = 240; // secondes sans aucun ordre
const b64 = (t) => Buffer.from(t.buffer, t.byteOffset, t.byteLength).toString('base64'),
  dixieme = (v) => Math.round(v * 10);

export class Releves {
  /** S'accroche à la bataille b : chaque ordre reçu et chaque pas de calcul sont notés. M : le code chargé. */
  constructor(b, M) {
    this.b = b;
    this.M = M;
    this.xy = []; // un tableau par seconde : x et y de chacun
    this.etats = []; // ce que chacun fait ; 16 en plus s'il est en route
    this.morts = [];
    this.ordres = [];
    this.chemins = [];
    this.anomalies = [];
    this.coups = []; // les corps à corps
    this.fils = []; // les barbelés coupés
    this.tenus = []; // qui tient les positions et les postes
    this.creuse = new Map();
    this.metres = new Float64Array(b.n);
    this.enTranchee = new Float64Array(b.n);

    this.signale = new Map();
    this.filsVus = new Set();
    this.chemin = new Array(b.n).fill(null);
    this.marche = new Array(b.n).fill(0); // secondes de marche d'affilée
    this.x = Float32Array.from(b.x);
    this.y = Float32Array.from(b.y);
    this.tenu = '';
    this.dernierOrdre = 0;

    const recevoir = b.recevoir.bind(b),
      avancer = b.avancer.bind(b);
    b.recevoir = (camp, ordre) => {
      const reponse = recevoir(camp, ordre);
      this.#ordre(camp, ordre, reponse);
      return reponse;
    };
    b.avancer = () => {
      avancer();
      this.#evenements();
      this.#deplacements();
      if (b.tick % PAS === 0) this.#chaqueSeconde();
    };
    this.#positions();
  }

  /** Une anomalie, au plus une fois toutes les 20 secondes pour le même soldat. */
  #signaler(genre, i, x, y, texte) {
    const cle = genre + i,
      t = this.b.temps;
    if (t - (this.signale.get(cle) ?? -99) < 20) return;
    this.signale.set(cle, t);
    this.anomalies.push([Math.round(t), genre, i, dixieme(x), dixieme(y), texte]);
  }

  #ordre(camp, o, reponse) {
    this.dernierOrdre = this.b.temps;
    if (!o || o.type !== 'ordre') return;
    const soldats = o.soldats || [],
      x = o.x || 0,
      y = o.y || 0,
      erreur = reponse.erreur || 0,
      suite = o.suite ? 1 : 0;
    this.ordres.push([
      dixieme(this.b.temps),
      camp,
      o.ordre,
      soldats.length,
      dixieme(x),
      dixieme(y),
      suite,
      erreur,
      soldats.slice(0, 200),
    ]);
    if (erreur) this.#signaler('refus', camp, x, y, erreur);
  }

  /** Les corps à corps et les morts, avec ce qui les a tués. */
  #evenements() {
    const { b } = this,
      t = dixieme(b.temps),
      tueur = new Map();
    for (const e of b.evenements) {
      if (e.e === 'tir' && e.touche) tueur.set(e.k, ['balle', dixieme(b.x[e.i]), dixieme(b.y[e.i])]);
      else if (e.e === 'melee') this.coups.push([t, dixieme(e.x), dixieme(e.y)]);
      else if (e.e === 'mine') {
        for (let i = 0; i < b.n; i++)
          if (Math.hypot(b.x[i] - e.x, b.y[i] - e.y) < 5) tueur.set(i, ['mine', dixieme(e.x), dixieme(e.y)]);
      } else if (e.e === 'mort') {
        const [cause, x, y] = tueur.get(e.i) || ['corps à corps', 0, 0],
          abrite = b.terrain.profondeur(e.x, e.y) > EN_TRANCHEE ? 1 : 0;
        this.morts.push([t, e.i, dixieme(e.x), dixieme(e.y), cause, x, y, abrite]);
      }
    }
  }

  /** Les mètres parcourus par chacun, dont ceux en tranchée, et chaque nouveau chemin calculé. */
  #deplacements() {
    const { b } = this,
      t = dixieme(b.temps);
    for (let i = 0; i < b.n; i++) {
      if (!this.#vivant(i)) continue;
      const d = Math.hypot(b.x[i] - this.x[i], b.y[i] - this.y[i]);
      this.metres[i] += d;
      if (b.terrain.profondeur(b.x[i], b.y[i]) > EN_TRANCHEE) this.enTranchee[i] += d;
      this.x[i] = b.x[i];
      this.y[i] = b.y[i];
      if (b.chemin[i] && b.chemin[i] !== this.chemin[i]) this.chemins.push([t, i, ...b.chemin[i].map(dixieme)]);
      this.chemin[i] = b.chemin[i];
    }
  }

  #vivant(i) {
    return this.b.etat[i] !== this.M.ETAT.mort;
  }

  #chaqueSeconde() {
    this.#positions();
    this.#coinces();
    this.#tranchees();
    this.#barbeles();
    this.#objectifs();
    if (this.ordres.length && this.b.temps - this.dernierOrdre > SILENCE) {
      this.#signaler('silence', 0, 0, 0, `aucun ordre depuis ${SILENCE / 60} minutes`);
      this.dernierOrdre = this.b.temps;
    }
  }

  #positions() {
    const { b } = this,
      xy = new Uint16Array(b.n * 2),
      etats = new Uint8Array(b.n);
    for (let i = 0; i < b.n; i++) {
      xy[i * 2] = Math.round(b.x[i] * 100);
      xy[i * 2 + 1] = Math.round(b.y[i] * 100);
      etats[i] = b.etat[i] | (b.arrive[i] ? 0 : 16);
    }
    this.xy.push(xy);
    this.etats.push(etats);
  }

  /** Ceux qui sont dans un mur, et ceux qui marchent sans avancer. */
  #coinces() {
    const { b } = this,
      { marche, course, furtif } = this.M.R.POSE,
      recents = this.xy.slice(-1 - BLOQUE, -1);
    for (let i = 0; i < b.n; i++) {
      if (!this.#vivant(i)) continue;
      const x = b.x[i],
        y = b.y[i];
      if (b.terrain.mur[b.terrain.case(x, y)]) this.#signaler('mur', i, x, y, 'dans un mur');
      const enRoute = [marche, course, furtif].includes(b.pose[i]) && !b.arrive[i];
      this.marche[i] = enRoute ? this.marche[i] + 1 : 0;
      if (this.marche[i] < BLOQUE) continue;
      if (recents.every((a) => Math.hypot(a[i * 2] / 100 - x, a[i * 2 + 1] / 100 - y) < 0.8))
        this.#signaler('coincé', i, x, y, `marche sans avancer depuis ${BLOQUE} s`);
    }
  }

  /** Quand chaque mètre de tranchée a été creusé. */
  #tranchees() {
    const t = Math.round(this.b.temps);
    for (const q of this.b.terrain.tranchees.values()) {
      if (q.depart) continue;
      let c = this.creuse.get(q.id);
      if (!c) {
        c = {
          camp: q.camp,
          large: q.large,
          t,
          points: q.ech.map((o) => o.map(dixieme)),
          quand: new Array(q.ech.length).fill(-1),
        };
        this.creuse.set(q.id, c);
      }
      q.prof.forEach((v, i) => {
        if (v >= 200 && c.quand[i] < 0) c.quand[i] = t;
      });
    }
  }

  #barbeles() {
    this.b.terrain.barbeles.forEach((f, i) => {
      if (!f.coupe || this.filsVus.has(i)) return;
      this.filsVus.add(i);
      this.fils.push([Math.round(this.b.temps), i]);
    });
  }

  /** Qui tient chaque position et où en est la prise des postes, seulement quand ça change. */
  #objectifs() {
    const { b } = this,
      part = b.prise.map((v) => v / this.M.R.POSTE.prise),
      tenus = b.positions.map((q) => q.tenu),
      cle = tenus.join() + '|' + part.map((v) => Math.round(v * 20)).join();
    if (cle === this.tenu) return;
    this.tenu = cle;
    this.tenus.push([Math.round(b.temps), tenus, part.map((v) => +v.toFixed(2))]);
  }

  /** Tout ce qui a été noté, prêt pour la page. */
  fin() {
    const { b, xy, etats } = this,
      X = new Uint16Array(xy.length * b.n * 2),
      E = new Uint8Array(xy.length * b.n);
    xy.forEach((a, k) => {
      X.set(a, k * b.n * 2);
      E.set(etats[k], k * b.n);
    });
    return {
      n: b.n,
      parCamp: b.parCamp,
      images: xy.length,
      xy: b64(X),
      etats: b64(E),
      morts: this.morts,
      ordres: this.ordres,
      chemins: this.chemins,
      anomalies: this.anomalies,
      tranchees: [...this.creuse.values()],
      fils: this.fils,
      tenus: this.tenus,
      coups: this.coups,
      bilan: this.bilan(),
    };
  }

  /** Les chiffres de la bataille, camp par camp. */
  bilan() {
    const { b } = this;
    return {
      temps: Math.round(b.temps),
      gagnant: b.fin ? b.fin.gagnant : null,
      raison: b.fin ? b.fin.raison : null,
      camps: [this.#camp(0), this.#camp(1)],
      anomalies: this.anomalies.length,
    };
  }

  #camp(c) {
    const { b } = this,
      somme = (t) => t.slice(c * b.parCamp, (c + 1) * b.parCamp).reduce((a, v) => a + v, 0),
      metres = somme(this.metres),
      siens = this.morts.filter(([, i]) => (i < b.parCamp ? 0 : 1) === c),
      milieu = this.M.T.HAUTEUR / 2,
      chezLui = ([, , , y]) => (c ? y / 10 < milieu : y / 10 > milieu); // le camp 1 est au nord
    return {
      pertes: b.pertes[c],
      creuse: Math.round(b.creuse[c]),
      metres: Math.round(metres / b.parCamp),
      abri: Math.round((somme(this.enTranchee) / (metres || 1)) * 100),
      mortsAbri: siens.filter((q) => q[7]).length,
      mortsChezLui: siens.filter(chezLui).length,
      ordres: this.ordres.filter((o) => o[1] === c).length,
    };
  }
}
