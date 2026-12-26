// Le format des envois : 8 octets par soldat, pour tenir dans 0,6 Mbit/s avec 1000 soldats.
//   0-1  numéro       2-3  x       4-5  y       6-7  cap (6 bits), pose (4), vie (2), tir (1), état (3)
// La hauteur n'est pas envoyée : le terrain la donne.

import { LARGEUR, HAUTEUR } from './terrain.js';

export const OCTETS = 8;
const TOUR = Math.PI * 2;

/** `liste` : numéros des soldats que ce camp a le droit de voir. */
export function encoder(b, liste) {
  const t = new ArrayBuffer(liste.length * OCTETS),
    v = new DataView(t);
  let o = 0;
  for (const i of liste) {
    const cap = Math.round(((((b.cap[i] % TOUR) + TOUR) % TOUR) / TOUR) * 64) & 63,
      vie = b.vie[i] <= 0 ? 0 : b.vie[i] < 40 ? 1 : b.vie[i] < 80 ? 2 : 3;
    v.setUint16(o, i, true);
    v.setUint16(o + 2, Math.round((b.x[i] / LARGEUR) * 65535), true);
    v.setUint16(o + 4, Math.round((b.y[i] / HAUTEUR) * 65535), true);
    v.setUint16(
      o + 6,
      cap | ((b.pose[i] & 15) << 6) | (vie << 10) | ((b.aTire[i] === b.tick ? 1 : 0) << 12) | ((b.etat[i] & 7) << 13),
      true,
    );
    o += OCTETS;
  }
  return t;
}

/** Appelle f(numéro, x, y, cap, pose, vie, tir, état) pour chaque soldat. */
export function decoder(tampon, f) {
  const v = new DataView(tampon);
  for (let o = 0; o + OCTETS <= tampon.byteLength; o += OCTETS) {
    const e = v.getUint16(o + 6, true);
    f(
      v.getUint16(o, true),
      (v.getUint16(o + 2, true) / 65535) * LARGEUR,
      (v.getUint16(o + 4, true) / 65535) * HAUTEUR,
      ((e & 63) / 64) * TOUR,
      (e >> 6) & 15,
      (e >> 10) & 3,
      (e >> 12) & 1,
      (e >> 13) & 7,
    );
  }
}
