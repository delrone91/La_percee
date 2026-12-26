// Un tas binaire : on y range des cases avec leur coût, on en ressort toujours la moins chère.
// À coût égal, l'ordre ne dépend que de l'ordre d'arrivée : la même bataille donne toujours les mêmes chemins.

export class Tas {
  /** Precision : le type des coûts, Float32Array ou Float64Array. Au-delà de la capacité, on ignore. */
  constructor(capacite, Precision) {
    this.cases = new Int32Array(capacite);
    this.couts = new Precision(capacite);
    this.n = 0;
  }

  vider() {
    this.n = 0;
  }

  pousser(k, cout) {
    const { cases, couts } = this;
    if (this.n >= cases.length - 1) return;
    let i = this.n++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (couts[parent] <= cout) break;
      cases[i] = cases[parent];
      couts[i] = couts[parent];
      i = parent;
    }
    cases[i] = k;
    couts[i] = cout;
  }

  /** La case la moins chère. Le tas ne doit pas être vide. */
  tirer() {
    const { cases, couts } = this,
      premiere = cases[0],
      n = --this.n;
    if (n > 0) {
      const k = cases[n],
        cout = couts[n];
      let i = 0;
      for (;;) {
        let enfant = 2 * i + 1;
        if (enfant >= n) break;
        if (enfant + 1 < n && couts[enfant + 1] < couts[enfant]) enfant++;
        if (couts[enfant] >= cout) break;
        cases[i] = cases[enfant];
        couts[i] = couts[enfant];
        i = enfant;
      }
      cases[i] = k;
      couts[i] = cout;
    }
    return premiere;
  }
}
