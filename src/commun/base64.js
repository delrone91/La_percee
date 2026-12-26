// Les modèles, les textures et les sons sont embarqués en base64 : le jeu s'ouvre d'un double-clic, sans serveur.

/** Les octets d'un texte en base64, dans un ArrayBuffer. */
export function octets(b64) {
  const s = atob(b64),
    t = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) t[i] = s.charCodeAt(i);
  return t.buffer;
}
