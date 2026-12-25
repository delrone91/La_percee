// Ce que le joueur sait de la bataille, reconstruit à partir des messages. Les positions arrivent
// dix fois par seconde ; entre deux envois, on lisse le mouvement.

import { decoder } from '../commun/protocole.js';
import { POSE } from '../commun/regles.js';

export class Etat {
  constructor(parCamp, camp) {
    const n = this.n = parCamp * 2, f = () => new Float32Array(n); this.parCamp = parCamp; this.camp = camp;
    this.x = f(); this.y = f(); this.cap = f(); this.vitesse = f(); this.ax = f(); this.ay = f(); this.ac = f(); this.bx = f(); this.by = f(); this.bc = f();
    this.pose = new Uint8Array(n); this.vie = new Uint8Array(n); this.etat = new Uint8Array(n); this.visible = new Uint8Array(n); this.mort = new Uint8Array(n); this.vu = new Int32Array(n).fill(-1);
    this.tick = 0; this.temps = 0; this.recu = 0; this.ecart = 0.1; this.debout = parCamp; this.reperes = 0; this.missions = new Map(); this.missionDe = new Map(); this.tranchees = new Map(); this.mines = []; this.positions = []; this.prise = [0, 0]; this.mur = f();
  }

  recevoir(m, maintenant) {
    const dt = this.recu ? Math.min(0.3, Math.max(0.03, maintenant - this.recu)) : 0.1; this.ecart += (dt - this.ecart) * 0.15; this.recu = maintenant;
    this.tick = m.tick; this.temps = m.temps; this.debout = m.debout; this.reperes = m.reperes; this.positions = m.positions; this.prise = m.prise; const tirs = [];
    decoder(m.soldats, (i, x, y, cap, pose, vie, tir, etat) => {
      const nouveau = this.vu[i] < 0 || this.vu[i] < m.tick - 3;
      this.ax[i] = nouveau ? x : this.x[i]; this.ay[i] = nouveau ? y : this.y[i]; this.ac[i] = nouveau ? cap : this.cap[i]; this.bx[i] = x; this.by[i] = y; this.bc[i] = cap;
      if (nouveau) { this.x[i] = x; this.y[i] = y; this.cap[i] = cap; }
      const v = Math.hypot(x - this.ax[i], y - this.ay[i]) / 0.1; this.vitesse[i] += (Math.min(6, v) - this.vitesse[i]) * 0.3; this.pose[i] = pose; this.vie[i] = vie; this.etat[i] = etat; this.vu[i] = m.tick; if (tir) tirs.push(i);
    });
    for (let i = 0; i < this.n; i++) if (!this.mort[i]) this.visible[i] = this.vu[i] === m.tick ? 1 : 0;
    for (const e of m.evenements) if (e.e === 'mort') { this.mort[e.i] = 1; this.visible[e.i] = 1; this.pose[e.i] = POSE.mort; if (this.vu[e.i] < 0) this.cap[e.i] = this.bc[e.i] = e.x % 6; this.ax[e.i] = this.bx[e.i] = this.x[e.i] = e.x; this.ay[e.i] = this.by[e.i] = this.y[e.i] = e.y; this.#oublier(e.i); }
    if (m.missions) {
      for (const id of m.missions.finies) this.missions.delete(id);
      // La place de chacun n'est envoyée qu'au début d'une étape ; ensuite on garde celle qu'on connaît.
      for (const q of m.missions.nouvelles) { const a = this.missions.get(q.id); q.places = q.places ? new Map(q.places.map(([i, x, y]) => [i, [x, y]])) : a && a.courant === q.courant ? a.places : null; this.missions.set(q.id, q); }
      this.missionDe.clear(); for (const q of this.missions.values()) for (const i of q.membres) this.missionDe.set(i, q);
    }
    if (m.mines) this.mines = m.mines;
    return tirs;
  }
  #oublier(i) { this.missionDe.delete(i); }

  /** La bataille est finie : plus rien n'arrivera. Chacun s'arrête où il est, sans courir sur place, et n'a plus d'ordre. */
  calmer() {
    const bas = [POSE.accroupi, POSE.genou, POSE.viseBas]; this.missions.clear(); this.missionDe.clear();
    for (let i = 0; i < this.n; i++) { this.ax[i] = this.bx[i] = this.x[i]; this.ay[i] = this.by[i] = this.y[i]; this.ac[i] = this.bc[i] = this.cap[i]; this.vitesse[i] = 0; if (!this.mort[i]) this.pose[i] = bas.includes(this.pose[i]) ? POSE.accroupi : POSE.debout; }
  }

  lisser(maintenant) {
    const u = Math.min(1.25, (maintenant - this.recu) / Math.max(0.05, this.ecart));
    for (let i = 0; i < this.n; i++) {
      if (!this.visible[i] || this.mort[i]) continue;
      this.x[i] = this.ax[i] + (this.bx[i] - this.ax[i]) * u; this.y[i] = this.ay[i] + (this.by[i] - this.ay[i]) * u;
      let d = this.bc[i] - this.ac[i]; d = Math.atan2(Math.sin(d), Math.cos(d)); this.cap[i] = this.ac[i] + d * Math.min(1, u);
    }
  }
  /** Où vont se poster ces soldats : [soldat, x, y], sauf ceux qui y sont déjà. */
  places(soldats) { const l = []; for (const i of soldats) { const m = this.missionDe.get(i), p = m && m.places && m.places.get(i); if (p && !this.mort[i] && Math.hypot(this.x[i] - p[0], this.y[i] - p[1]) > 0.8) l.push([i, ...p]); } return l; }
  /** Les ennemis que l'on voit en ce moment. */
  ennemis() { const l = [], d = (1 - this.camp) * this.parCamp; for (let i = d; i < d + this.parCamp; i++) if (this.visible[i] && !this.mort[i]) l.push(i); return l; }
  amis() { const l = [], d = this.camp * this.parCamp; for (let i = d; i < d + this.parCamp; i++) if (this.visible[i] && !this.mort[i]) l.push(i); return l; }
}
