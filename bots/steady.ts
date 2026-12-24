// A second, independent player, written by a reviewer who distrusted the first. It steers all the time with a wobble, like a thumb does,
// but sees where things were 0.35 to 0.7 s ago, needs as long again before it does anything about a new target or a new cue, keeps one
// target in mind and never works out a bounce or a blast in advance. The mindless plans use the same hands.
import { C, K } from '../src/config.ts'
import { B, P, S, type Sim } from '../src/sim.ts'
/** human aims at one thing at a time. vacuum rolls at whatever is nearest and lets go when the ring is full, aiming at nothing. guard
 *  circles the tree and does the same. guardaim circles, then aims. tiny, full: one size, aimed. catch: throws at the glass in front of it, chases its own ball, catches it and throws again, never aiming at anybody. random: wanders and lets go now and then. */
export type Plan = 'human' | 'catch' | 'vacuum' | 'guard' | 'guardaim' | 'tiny' | 'full' | 'random'
interface Seen { id: number; x: number; z: number; k: number; g: number; up: boolean }
export class Steady {
  plan: Plan; private r: number; private hist: { t: number; l: Seen[] }[] = []; private wob = 0; private tgt = -1; private until = 0; private think = 0; private lift = -1; private lag = .5
  private x = 0; private z = -1; private ra = 0; private rh = 2; private since = 0; private slow: number
  constructor(plan: Plan, seed: number, slow = 1) { this.plan = plan; this.r = seed * 6007 + 17; this.slow = slow }
  private rand() { this.r = (this.r * 48271) % 2147483647; return this.r / 2147483647 }
  act(s: Sim) {
    const b = s.h, X = s.bx[b], Z = s.bz[b], r = s.br[b], m = Math.hypot(X, Z) || 1
    if (!this.hist.length || s.t - this.hist[this.hist.length - 1].t > .095) { const l: Seen[] = []; for (let i = 0; i < s.n; i++) if (s.es[i] === S.walk) l.push({ id: s.eid[i], x: s.ex[i], z: s.ez[i], k: s.ek[i], g: s.egift[i], up: s.erise[i] <= .3 }); this.hist.push({ t: s.t, l }); if (this.hist.length > 12) this.hist.shift() }
    const wait = () => (.35 + this.rand() * .35) * this.slow, near = (a: Seen[], f: (o: Seen) => number) => a.reduce<Seen | null>((p, o) => !p || f(o) < f(p) ? o : p, null)
    if (this.lift >= 0 && s.t >= this.lift) { this.lift = -1; s.release(s.wantX, s.wantZ); this.since = s.t + .1 + this.rand() * .15; this.tgt = -1; this.think = s.t + wait(); return }
    if (!s.hold) { if (s.t < this.since) return; s.hold = true; this.since = s.t; this.ra = this.rand() * 6.28; this.rh = .7 + this.rand() * 3.5 }
    this.wob += -this.wob * 2.5 / 60 + (this.rand() - .5) * .13 * this.slow // about 10 degrees
    let see = this.hist[0]; for (const h of this.hist) if (h.t <= s.t - this.lag) see = h
    const L = see.l, ripe = s.ripe(), hot = s.btoys[b] > 0 && s.tickT > s.tickMax() - 1.6, go = (d = .12 + this.rand() * .13) => { if (this.lift < 0) this.lift = s.t + d }
    const steer = (dx: number, dz: number) => { const was = Math.atan2(this.x, this.z), d = Math.atan2(dx, dz) + this.wob - was, n = was + Math.atan2(Math.sin(d), Math.cos(d)) * .16; s.wantX = this.x = Math.sin(n); s.wantZ = this.z = Math.cos(n) }
    const orbit = (q: number) => { const k = (q - m) * .6; steer(Z / m + X / m * k, -X / m + Z / m * k) }, p = this.plan
    if (p === 'random') { this.ra += .02; steer(Math.sin(this.ra), Math.cos(this.ra)); if (s.t - this.since > this.rh) go(); return }
    if (p === 'catch') {
      let q = -1; for (let i = 0; i < C.max.balls; i++) if (s.bs[i] === B.thrown && i !== b && (q < 0 || s.br[i] > s.br[q])) q = i
      if (s.bbank[b]) { steer(X / m, Z / m); go(wait()); return } // got it: back at the glass it goes
      if (q >= 0) { steer(s.bx[q] - X, s.bz[q] - Z); return }
      if (r > 1.05) { steer(X / m, Z / m); if ((s.dirX * X + s.dirZ * Z) / m > .8) go(wait()); return }
      orbit(4); return
    }
    if (p === 'guard') { orbit(2.5); if (ripe > .8 || hot) go(wait()); return }
    const dist = (o: Seen) => Math.hypot(o.x - X, o.z - Z), can = (o: Seen) => o.k !== K.boss && r > s.size(o.k) * C.fits, crowd = (x: number, z: number) => L.filter(q => q.k !== K.brute && Math.hypot(q.x - x, q.z - z) < 1.5).length
    const boss = s.st.boss ? L.find(q => q.k === K.boss) ?? null : null, thief = L.some(q => q.g > 0), ready = p === 'tiny' ? r > .5 : p === 'full' ? r >= C.ball.maxR - .01 : p === 'guardaim' ? ripe > .5 : r > 1.45 || ripe > .75 || hot, armed = !!boss && s.btoys[b] > 0
    let o = L.find(q => q.id === this.tgt) ?? null; if (s.t > this.until) o = null
    let aim = false
    const pick = (q: Seen | null, secs: number) => { if (q && q.id !== this.tgt) { this.tgt = q.id; this.until = s.t + secs; this.think = s.t + wait(); this.lag = wait() } else if (q) this.until = s.t + secs; return q }
    if (p === 'vacuum') { o ??= pick(near(L.filter(q => q.up && can(q)), dist), 1.4); if (ripe > .8 || hot) go(wait()) }
    else if (p === 'human' && armed && s.tickT > .8) { o = this.tgt === boss!.id ? boss : pick(boss, 9); aim = true }
    else if (p === 'human' && thief && r > 1 && !armed) { if (!o?.g) o = pick(near(L.filter(q => q.g > 0), dist), 1.6); aim = true }
    else if (ready) { if (!o || o === boss) o = pick(near(L.filter(q => q.up && q.k !== K.boss), q => dist(q) - crowd(q.x, q.z) * 1.2), 1.4); aim = true }
    else if (p === 'guardaim') { orbit(2.5); return }
    else o ??= pick(near(L.filter(q => q.up && can(q)), q => dist(q) - (boss && q.k === K.toy ? 4 : 0) - (q.k === K.snowman ? 2 : 0)), 1.4)
    // a pudding with a crowd round it, far enough away, is a better thing to aim at. Something left out of a crate is worth a detour.
    let tx = o ? o.x : 0, tz = o ? o.z : 0
    if (p === 'human') for (let i = 0; i < s.pn; i++) {
      const d = Math.hypot(s.px[i] - X, s.pz[i] - Z)
      if (aim && !thief && !armed && r > C.pud.light + .05 && s.ps[i] === P.there && !s.pk[i] && d > 3 && crowd(s.px[i], s.pz[i]) >= 4) { tx = s.px[i]; tz = s.pz[i]; o ??= L[0] ?? null }
      if (!aim && s.ps[i] === P.item && d < 3 && !s.bpow[b]) { tx = s.px[i]; tz = s.pz[i]; o ??= L[0] ?? null }
    }
    if (!o) { orbit(4); return }
    if (s.t < this.think) { steer(s.dirX, s.dirZ); return } // still making up its mind
    let dx = tx - X, dz = tz - Z; const D = Math.hypot(dx, dz) || 1, along = (dx * -X + dz * -Z) / D, px = X + dx / D * along, pz = Z + dz / D * along
    if (along > 0 && along < D && Math.hypot(px, pz) < 1.4) { const k = dx * Z - dz * X > 0 ? 1 : -1; dx = Z / m * k - X / m * .2; dz = -X / m * k - Z / m * .2; aim = false } // round the tree
    if (!aim) for (const q of L) if (!can(q) && dist(q) < r + s.size(q.k) + 1.1) { const ax = X - q.x, az = Z - q.z; dx = ax * .4 + az; dz = az * .4 - ax }
    steer(dx, dz)
    if (aim && Math.acos(Math.min(1, ((tx - X) * s.dirX + (tz - Z) * s.dirZ) / D)) < Math.max(.13, Math.min(.5, (r + .3) / D)) || p !== 'vacuum' && (ripe > 1.1 || hot && s.tickT > s.tickMax() - .7)) go()
  }
}
