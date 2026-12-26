// Le son. Les bruits sont de vrais enregistrements libres (docs/CREDITS.md), embarqués dans
// jeu/moteur/sons.js. Le sifflet est fabriqué sur place. Les voix utilisent la synthèse vocale du
// système, si une voix française est installée.

import { octets } from '../commun/base64.js';

const SON = 340; // vitesse du son, en m/s
const hasard = (a, b) => a + Math.random() * (b - a);
const un = (l) => l[Math.floor(Math.random() * l.length)];
const VOLUME = (v) => (v / 10) ** 1.6;

const PHRASES = {
  aller: ['On y va.', 'En avant.', 'On bouge.'],
  attaquer: ['À l’assaut !', 'Baïonnette au canon !', 'En avant !'],
  cacher: ['À couvert !', 'Tous à l’abri.'],
  creuser: ['On creuse.', 'Aux pelles !'],
  pieger: ['On pose les pièges.'],
  couper: ['On coupe les fils.'],
  choisir: ['Présent.', 'À vos ordres.'],
};

export class Son {
  constructor(reglages, source = globalThis.window && window.SONS) {
    this.r = reglages;
    this.source = source || {};
    this.s = {};
    this.dernier = {};
    this.pret = false;
    this.joues = {};
  }

  /** À appeler au premier geste du joueur : les navigateurs l'exigent. */
  demarrer() {
    if (this.c) {
      if (this.c.state === 'suspended') this.c.resume();
      return this.charge;
    }
    const C = window.AudioContext;
    if (!C) return null;
    const c = (this.c = new C()),
      sortie = c.createDynamicsCompressor();
    sortie.threshold.value = -14;
    sortie.ratio.value = 5;
    this.general = c.createGain();
    sortie.connect(this.general).connect(c.destination);
    this.bus = {};
    for (const k of ['musique', 'bruits']) {
      this.bus[k] = c.createGain();
      this.bus[k].connect(sortie);
    }
    this.volumes();
    this.echo = c.createConvolver();
    this.echo.buffer = this.#plaine();
    const g = c.createGain();
    g.gain.value = 0.55;
    this.echo.connect(g).connect(this.bus.bruits);
    return (this.charge = this.#decoder());
  }

  /** Dans les menus, « Son du menu : Non » coupe tout. En bataille, ce réglage ne compte pas. */
  get coupe() {
    return !this.enBataille && this.r.sonMenu === 'Non';
  }
  volumes() {
    if (!this.c) return;
    this.general.gain.setTargetAtTime(this.coupe ? 0 : 1, this.c.currentTime, 0.06);
    this.bus.musique.gain.value = VOLUME(this.r.musique) * 0.42;
    this.bus.bruits.gain.value = VOLUME(this.r.bruits);
  }

  async #decoder() {
    await Promise.all(
      Object.entries(this.source).map(async ([nom, b64]) => {
        try {
          this.s[nom] = await this.c.decodeAudioData(octets(b64));
        } catch {
          /* format refusé par ce navigateur : on s'en passe */
        }
      }),
    );
    this.pret = true;
    if (this.s.vent) this.#boucle('vent', 0.5);
    this.#canonnade();
    if (this.enBataille) this.#phonographe();
  }

  /** L'écho d'une plaine : un souffle qui s'éteint en deux secondes et demie. */
  #plaine() {
    const c = this.c,
      n = c.sampleRate * 2.5,
      b = c.createBuffer(2, n, c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const d = b.getChannelData(k);
      let v = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        v += (Math.random() * 2 - 1 - v) * (0.5 - 0.42 * t);
        d[i] = v * (1 - t) ** 3.2 * Math.min(1, i / 900);
      }
    }
    return b;
  }

  #limite(nom, s) {
    const t = this.c.currentTime;
    if (t - (this.dernier[nom] ?? -99) < s) return false;
    this.dernier[nom] = t;
    return true;
  }

  /** Joue un son à une distance donnée (en mètres) : plus faible, plus sourd, en retard, avec plus d'écho. */
  #jouer(
    noms,
    { volume = 1, distance = 0, pan = 0, ecart = 0.06, echo = 0.25, bus = 'bruits', attente = 0, duree } = {},
  ) {
    if (!this.pret) return null;
    const nom = un([noms].flat()),
      b = this.s[nom];
    if (!b) return null;
    const c = this.c,
      t = c.currentTime + Math.min(0.7, distance / SON) + attente,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain(),
      p = c.createStereoPanner();
    s.buffer = b;
    s.playbackRate.value = hasard(1 - ecart, 1 + ecart);
    f.type = 'lowpass';
    f.frequency.value = 16000 * Math.exp(-distance / 62) + 380;
    g.gain.value = volume / (1 + (distance / 26) ** 1.35);
    p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
    s.connect(f).connect(g).connect(p).connect(this.bus[bus]);
    if (echo && bus === 'bruits') {
      const e = c.createGain();
      e.gain.value = echo * (0.5 + Math.min(1.5, distance / 60));
      g.connect(e).connect(this.echo);
    }
    s.start(t, 0, duree);
    this.joues[nom] = (this.joues[nom] || 0) + 1;
    return { s, g, t };
  }

  tir(distance, pan) {
    if (this.pret && this.#limite('tir', 0.028))
      this.#jouer(['tir1', 'tir2', 'tir3', 'tir4', 'tir5', 'tir6'], { volume: 0.85, distance, pan });
  }
  explosion(distance, pan) {
    this.#jouer('explosion', { volume: 1.5, distance: distance * 0.6, pan, echo: 0.6, ecart: 0.12 });
    this.#jouer('souffle', { volume: 0.9, distance, pan, attente: 0.04 });
  }
  pelle(distance, pan) {
    if (this.pret && distance < 75 && this.#limite('pelle', 0.13))
      this.#jouer(['pelle1', 'pelle2', 'pelle3'], { volume: 0.34, distance, pan, echo: 0.05, ecart: 0.14 });
  }
  acier(distance, pan) {
    if (this.pret && distance < 110 && this.#limite('acier', 0.1))
      this.#jouer(['acier1', 'acier2', 'acier3', 'acier4', 'acier5'], {
        volume: 0.62,
        distance,
        pan,
        echo: 0.12,
        ecart: 0.12,
      });
  }
  craie() {
    if (this.pret && this.#limite('craie', 0.16))
      this.#jouer(['craie1', 'craie2'], { volume: 0.22, echo: 0, ecart: 0.1 });
  }

  /** Le coup de sifflet de l'officier, puis la clameur de ceux qui montent à l'assaut. */
  assaut(hommes) {
    if (!this.pret || !this.#limite('assaut', 7)) return;
    const c = this.c,
      t = c.currentTime,
      o = c.createOscillator(),
      l = c.createOscillator(),
      lg = c.createGain(),
      g = c.createGain();
    o.type = 'triangle';
    o.frequency.value = 2350;
    l.frequency.value = 38;
    lg.gain.value = 130;
    l.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.04);
    g.gain.setValueAtTime(0.1, t + 0.85);
    g.gain.linearRampToValueAtTime(0, t + 1);
    o.connect(g).connect(this.bus.bruits);
    g.connect(this.echo);
    for (const x of [o, l]) {
      x.start(t);
      x.stop(t + 1.05);
    }
    const v = Math.min(0.55, 0.16 + hommes / 260),
      j = this.#jouer('foule', { volume: v, distance: 14, attente: 0.9, ecart: 0.08, duree: 9 });
    if (j) {
      j.g.gain.setValueAtTime(0.0001, j.t);
      j.g.gain.linearRampToValueAtTime(v * 0.7, j.t + 0.8);
      j.g.gain.setValueAtTime(v * 0.7, j.t + 4.5);
      j.g.gain.linearRampToValueAtTime(0.0001, j.t + 8.6);
    }
  }

  /** Boucle sans raccord : la fin se fond dans le début. */
  #boucle(nom, volume) {
    const c = this.c,
      a = this.s[nom],
      n = a.length,
      k = Math.min(n >> 2, c.sampleRate * 3),
      b = c.createBuffer(1, n - k, a.sampleRate),
      x = a.getChannelData(0),
      y = b.getChannelData(0);
    for (let i = 0; i < n - k; i++) {
      const u = i / k;
      y[i] = i < k ? x[i] * Math.sin((u * Math.PI) / 2) + x[n - k + i] * Math.cos((u * Math.PI) / 2) : x[i];
    }
    const s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = b;
    s.loop = true;
    g.gain.value = volume;
    s.connect(g).connect(this.bus.bruits);
    s.start();
  }

  /** Le front gronde toujours quelque part. */
  #canonnade() {
    const f = () => {
      if (this.c.state === 'running')
        for (let k = 0, n = Math.random() < 0.35 ? 3 : 1; k < n; k++)
          this.#jouer('lointain', {
            volume: hasard(0.35, 0.8),
            distance: hasard(20, 60),
            pan: hasard(-0.9, 0.9),
            attente: k * hasard(0.5, 1.1),
            ecart: 0.25,
            echo: 0.5,
          });
      this.t1 = setTimeout(f, hasard(4000, 13000));
    };
    f();
  }

  /** Un phonographe tourne pendant l'installation. Le disque fini, on n'entend plus que le front. */
  #phonographe() {
    clearTimeout(this.t2);
    if (this.disque) return;
    const f = () => {
      this.disque = this.#jouer('marche', { bus: 'musique', ecart: 0.004, echo: 0 });
      if (this.disque) this.t2 = setTimeout(f, (this.s.marche.duration + 260) * 1000);
    };
    f();
  }
  bataille() {
    this.enBataille = true;
    this.volumes();
    if (this.pret) this.#phonographe();
  }
  /** Retour aux menus : on lève l'aiguille du disque. */
  menu() {
    this.enBataille = false;
    this.volumes();
    clearTimeout(this.t2);
    const d = this.disque;
    this.disque = null;
    if (d) {
      const t = this.c.currentTime;
      d.g.gain.setTargetAtTime(0, t, 0.25);
      d.s.stop(t + 1.2);
    }
  }

  // --- l'interface -------------------------------------------------------------------------------------

  /** Le bruit d'un objet qu'on survole : cuir, laiton, lame, tôle, fil ou fer. Les textes, eux, restent muets. */
  survol(objet) {
    const M = {
        boussole: 'laiton',
        baionnette: 'lame',
        casque: 'tole',
        pelle: 'fer',
        barbeles: 'fil',
        cisaille: 'fer',
      },
      m = M[objet] || objet,
      L = {
        cuir: ['cuir1', 'cuir2'],
        fer: ['fer1'],
        laiton: ['laiton1'],
        lame: ['lame1', 'lame2'],
        tole: ['tole1', 'tole2'],
        fil: ['fil1', 'fil2'],
      }[m];
    this.dernierSurvol = m;
    if (L && this.pret && this.#limite('survol', 0.045)) this.#jouer(L, { volume: 0.48, echo: 0.05, ecart: 0.09 });
  }
  clic() {
    if (this.pret) this.#jouer(['pierre1', 'pierre2'], { volume: 0.75, echo: 0.1 });
  }
  cran(id) {
    if (!this.pret || !this.#limite('cran', 0.05)) return;
    if (id === 'voix') return this.dire('choisir');
    this.#jouer('fer1', { volume: 0.5, echo: 0, bus: id === 'musique' ? 'musique' : 'bruits' });
  }
  glisser() {
    if (this.pret) this.#jouer(['toile1', 'toile2'], { volume: 0.6, echo: 0.15 });
  }
  poser() {
    if (this.pret) {
      this.#jouer('laiton1', { volume: 0.6, echo: 0.15 });
      this.#jouer('pierre1', { volume: 0.8, echo: 0.15 });
    }
  }
  /** Le coup de pioche qui ouvre le mur. Si le son se charge encore, il part dès qu'il est prêt. */
  percee() {
    const f = () => {
      this.#jouer('acier3', { volume: 1.0, echo: 0.3, ecart: 0.02 });
      this.#jouer('explosion', { volume: 0.85, echo: 0.4 });
      this.#jouer('eboulement', { volume: 1.3, attente: 0.03, echo: 0.25 });
    };
    if (this.pret) f();
    else this.charge?.then(f);
  }
  lancer() {
    if (this.pret) {
      this.#jouer(['lame1'], { volume: 0.8, echo: 0.2 });
      this.assaut(60);
    }
  }

  dire(genre) {
    const s = window.speechSynthesis;
    if (!s || !this.r.voix || this.coupe || !this.pret || s.speaking || !this.#limite('voix', 3.5) || !PHRASES[genre])
      return;
    const v = s.getVoices().find((q) => q.lang.startsWith('fr'));
    if (!v) return;
    const u = new SpeechSynthesisUtterance(un(PHRASES[genre]));
    u.voice = v;
    u.lang = v.lang;
    u.volume = (this.r.voix / 10) * 0.8;
    u.pitch = hasard(0.55, 1.05);
    u.rate = 1.15;
    s.speak(u);
  }
}
