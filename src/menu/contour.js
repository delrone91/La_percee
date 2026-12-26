// Les contours fermés taillés dans le mur : des listes de points [x, y].

/** Des points réguliers le long d'un contour, toujours dans le même sens. */
export function contour(p) {
  const r = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length],
      d = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.round(d / 0.27));
    for (let k = 0; k < n; k++) r.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  let aire = 0;
  r.forEach(([x, y], i) => {
    const [u, v] = r[(i + 1) % r.length];
    aire += x * v - u * y;
  });
  if (aire < 0) r.reverse();
  return r;
}

/** Le point (x, y) est-il à l'intérieur ? */
export function dedans(p, x, y) {
  let d = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[i],
      [c, e] = p[j];
    if (b > y !== e > y && x < ((c - a) * (y - b)) / (e - b) + a) d = !d;
  }
  return d;
}

/** Distance de (x, y) au point le plus proche du contour. */
export function ecart(p, x, y) {
  let m = Infinity;
  for (const [a, b] of p) {
    const d = (a - x) ** 2 + (b - y) ** 2;
    if (d < m) m = d;
  }
  return Math.sqrt(m);
}

/** Le contour, élargi de d. n : combien de points on regarde de chaque côté pour trouver la direction du bord. */
export function elargir(p, d, n) {
  return p.map((q, i) => {
    const a = p[(i + p.length - n) % p.length],
      b = p[(i + n) % p.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [q[0] + ((b[1] - a[1]) / l) * d, q[1] - ((b[0] - a[0]) / l) * d];
  });
}

/** La part du contour plus proche de c que de e. */
export function moitie(p, c, e) {
  const mx = (c[0] + e[0]) / 2,
    my = (c[1] + e[1]) / 2,
    nx = e[0] - c[0],
    ny = e[1] - c[1],
    cote = (v) => (v[0] - mx) * nx + (v[1] - my) * ny,
    r = [];
  p.forEach((v, k) => {
    const w = p[(k + 1) % p.length],
      a = cote(v),
      d = cote(w);
    if (a <= 0) r.push(v);
    if ((a < 0 && d > 0) || (a > 0 && d < 0)) {
      const t = a / (a - d);
      r.push([v[0] + (w[0] - v[0]) * t, v[1] + (w[1] - v[1]) * t]);
    }
  });
  return r;
}
