// Graver la pierre : on dessine dans une image, le mur la lit comme une profondeur.
// Rouge : creusé à l'encre sombre. Vert : craie bleue. Bleu : craie rouge.

import * as THREE from 'three';

const ENCRE = {
  noir: '#ff0000',
  bleu: '#00ff00',
  rouge: '#0000ff',
  craie: '#00ff00',
  bleuFonce: '#b4b400',
  rougeFonce: '#a800b8',
};
export const TITRE = '"Goudy Bookletter 1911", "Goudy Old Style", serif',
  TEXTE = '"Libre Franklin", sans-serif';

export class Gravure {
  constructor(l, h, k = 2) {
    this.l = l;
    this.h = h;
    this.k = k;
    const c = (this.c = document.createElement('canvas'));
    c.width = l * k;
    c.height = h * k;
    this.g = c.getContext('2d');
    this.plus = 0;
    const t = (this.texture = new THREE.CanvasTexture(c));
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    this.effacer();
  }
  effacer() {
    const g = this.g;
    g.setTransform(this.k, 0, 0, this.k, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#000';
    g.fillRect(0, 0, this.l, this.h);
    g.globalCompositeOperation = 'lighter';
  }
  fini() {
    this.texture.needsUpdate = true;
  }

  /** y : haut de la ligne. Renvoie la largeur écrite. max : largeur à ne pas dépasser, le texte passe à la ligne. */
  texte(
    s,
    x,
    y,
    t,
    { encre = 'noir', align = 'left', police = TITRE, gras = 400, force = 1, max = 0, interligne = 1.15 } = {},
  ) {
    const g = this.g;
    if (police === TEXTE) t += this.plus;
    g.font = `${gras} ${t}px ${police}`;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillStyle = ENCRE[encre];
    g.globalAlpha = force;
    let l = 0;
    const lignes = [];
    for (const p of String(s).split('\n')) {
      if (!max) {
        lignes.push(p);
        continue;
      }
      let a = '';
      for (const m of p.split(' ')) {
        const e = a ? a + ' ' + m : m;
        if (g.measureText(e).width > max && a) {
          lignes.push(a);
          a = m;
        } else a = e;
      }
      lignes.push(a);
    }
    lignes.forEach((q, i) => {
      g.fillText(q, x, y + t * (0.83 + i * interligne));
      l = Math.max(l, g.measureText(q).width);
    });
    g.globalAlpha = 1;
    return { l, h: lignes.length * t * interligne };
  }
  petit(s, x, y, o = {}) {
    return this.texte(s, x, y, o.t || 17, { police: TEXTE, gras: 600, ...o });
  }
  mesurer(s, t, police = TITRE, gras = 400) {
    this.g.font = `${gras} ${t + (police === TEXTE ? this.plus : 0)}px ${police}`;
    return this.g.measureText(s).width;
  }

  /** Un trait de craie : plusieurs passages légèrement décalés, avec du grain. */
  trait(pts, e = 4, { encre = 'craie', force = 0.85, ferme = false } = {}) {
    const g = this.g;
    g.strokeStyle = ENCRE[encre];
    g.lineCap = g.lineJoin = 'round';
    for (const [d, w, a] of [
      [0, 1, 0.75],
      [1.2, 0.45, 0.5],
      [-1.4, 0.35, 0.35],
    ]) {
      g.lineWidth = e * w;
      g.globalAlpha = a * force;
      g.beginPath();
      pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x + d, y - d * 0.7));
      if (ferme) g.closePath();
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  /** Ovale tracé à main levée autour d'un choix. */
  ovale(x, y, l, h, { e = 4, force = 0.9, encre = 'craie', tour = 1.06 } = {}) {
    const p = [];
    for (let i = 0; i <= 60 * tour; i++) {
      const a = -2.1 + (i / 60) * Math.PI * 2,
        d = 1 + 0.035 * Math.sin(a * 2 + x) - 0.02 * (i / 60);
      p.push([x + l / 2 + ((Math.cos(a) * l) / 2) * d, y + h / 2 + ((Math.sin(a) * h) / 2) * d]);
    }
    this.trait(p, e, { force, encre });
  }
  /** Une fissure qui part d'un point et se ramifie. */
  fissure(x, y, a, l, e, alea) {
    const g = this.g;
    g.strokeStyle = ENCRE.noir;
    g.lineCap = 'round';
    let r = l;
    while (r > 0) {
      const s = 8 + alea() * 22,
        x1 = x + Math.cos(a) * s,
        y1 = y + Math.sin(a) * s;
      g.lineWidth = Math.max(0.7, (e * r) / l);
      g.globalAlpha = 0.95;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x1, y1);
      g.stroke();
      if (alea() < 0.1 && l > 60)
        this.fissure(x1, y1, a + (alea() < 0.5 ? 1 : -1) * (0.5 + alea() * 0.6), r * 0.45, e * 0.6, alea);
      x = x1;
      y = y1;
      a += (alea() - 0.5) * 1.1;
      r -= s;
    }
    g.globalAlpha = 1;
  }
  image(im, x, y, l, h, force = 1) {
    this.g.globalAlpha = force;
    this.g.drawImage(im, x, y, l, h);
    this.g.globalAlpha = 1;
  }
}
