// Players for the checks, the title and the trailer. Every one goes through the same human limits: it looks, and what it decided
// happens 0.35 to 0.7 s later, with imprecise aim. Between decisions the thumb stays where it was.
import { C, K } from './config.ts'
import { P, S, Sim, type Mover } from './sim.ts'

/** The trailer: a real run, joined part-way through. Seed and moments were picked by tools/find-demo.ts. */
export const DEMO = { seed: 4, stage: 4, from: 54.27, secs: 20, haul: 124 }
/** mixed plays properly. The rest are one-trick plans: same hands, one fixed rule for letting go. */
export type Style = 'mixed' | 'tiny' | 'full' | 'hoard' | 'idle' | 'orbit' | `size${number}` | `timer${number}`
const AIMS = 24
export class Bot {
  style: Style; private due = -1; private plan = { x: 0, z: -1, go: false }; private rng: number; private num: number; private kind: string
  private o: Mover = { x: 0, z: 0, vx: 0, vz: 0 }; private heldFor = 0; private sharp: number
  constructor(style: Style, seed = 1, sharp = 1) { this.style = style; this.rng = seed * 7919 + 13; this.kind = style.replace(/[\d.]+$/, ''); this.num = Number(style.match(/[\d.]+$/)?.[0] ?? 0); this.sharp = sharp }
  private rand() { this.rng = (this.rng * 48271) % 2147483647; return this.rng / 2147483647 }
  private gauss() { return (this.rand() + this.rand() + this.rand() - 1.5) * 1.15 } // spread of about 0.57
  act(s: Sim) {
    if (this.kind === 'idle') return
    this.heldFor = s.hold ? this.heldFor + C.step : 0
    if (this.due >= 0 && s.t < this.due) return
    if (this.due >= 0) {
      const p = this.plan
      if (p.go && s.hold) s.release(s.wantX, s.wantZ)
      else { s.hold = true; const a = Math.atan2(p.x, p.z) + this.gauss() * .3 * this.sharp; s.wantX = Math.sin(a); s.wantZ = Math.cos(a) }
    }
    const wait = (.35 + this.rand() * .35) * this.sharp; this.due = s.t + wait
    this.look(s, wait)
  }
  /** What a throw from here would do: knocked over (as far as its strength lasts), whether it frees a present, whether it reaches the boss. */
  private guess(s: Sim, x: number, z: number, dx: number, dz: number, late: number) {
    const b = s.h, r = s.br[b], o = this.o, v = s.launch(b); o.x = x; o.z = z; o.vx = dx * v; o.vz = dz * v
    let hits = 0, thief = 0, boss = 0, e = s.energy(b), brute = 0, bang = 0, lit = 0; const seen = this.seen; seen.length = 0
    for (let t = 0; t < s.life(b) && e > 0; t += .06) {
      if (s.roll(o, r, .06) === 3) break // too small to bounce
      if (r >= C.pud.light) for (let i = 0; i < s.pn; i++) if (!(lit >> i & 1) && s.ps[i] === P.there && Math.hypot(s.px[i] - o.x, s.pz[i] - o.z) < r + .4) { // what goes off with it
        lit |= 1 << i; e -= 1.5; if (s.pk[i]) continue
        for (let j = 0; j < s.n; j++) if (s.es[j] === S.walk && Math.hypot(s.ex[j] - s.px[i], s.ez[j] - s.pz[i]) < C.pud.blast) { bang += .8; if (s.ek[j] === K.boss) boss = 1; if (s.egift[j]) thief++ }
        if (Math.hypot(x - s.px[i], z - s.pz[i]) < C.pud.blast + .4) bang -= 4
      }
      for (let i = 0; i < s.n && e > 0; i++) {
        if (s.es[i] === S.fly || s.erise[i] > late + t) continue
        const out = s.egift[i] ? 1 : 0, d = Math.hypot(s.ex[i], s.ez[i]) || 1, k = s.ek[i], walk = k > 2 && k !== K.bauble ? 0 : s.espd[i] * (out ? C.run : -1) * (late + t) / d
        if (Math.hypot(s.ex[i] * (1 + walk) - o.x, s.ez[i] * (1 + walk) - o.z) > r + s.size(k) * .6 || seen.includes(i)) continue
        seen.push(i)
        if (k === K.boss) { boss = 1; e = 0; break }
        if (k === K.brute) { brute = Math.min(1, e / C.kinds[k][3]) * 5; e -= s.ehp[i] } else { e -= C.kinds[k][3]; hits++ }
        if (out) thief++
      }
    }
    return { hits: hits + brute + Math.max(0, bang), thief, boss }
  }
  private w = [1, 13, 5, .9, .65, 1.2, 1.5] // throw at a thief above this size (1 m is what it takes to bounce); for this many; with this many in the way; or when this ripe. Aim from this ripe, or this size
  private seen: number[] = []
  private look(s: Sim, late: number) {
    const b = s.h, p = this.plan, r = s.br[b], x = s.bx[b] + s.bvx[b] * late * .9, z = s.bz[b] + s.bvz[b] * late * .9, cargo = s.bcargo[b], armed = s.st.boss && s.btoys[b] > 0
    p.go = false
    if (!s.hold) { this.seek(s, x, z, r); return }
    const now = this.guess(s, x, z, s.wantX, s.wantZ, late), ripe = s.ripe(), hot = s.btoys[b] > 0 && s.tickT > s.tickMax() - 1.5, kind = this.kind
    let aim = false
    if (kind === 'mixed') {
      p.go = !!(armed ? now.boss && (s.btoys[b] > 1 || s.tickT > this.w[6]) || hot : hot && cargo > 0
        || now.thief && r > this.w[0]
        || cargo + now.hits >= this.w[1] && now.hits >= this.w[2]
        || ripe > this.w[3] && now.hits >= 2 || ripe > 1.15)
      aim = armed && (s.btoys[b] > 1 || s.tickT > this.w[6] - .6) || ripe > this.w[4] || r > this.w[5]
    } else if (kind === 'tiny') p.go = r > .5 && now.hits + now.thief > 0
    else if (kind === 'full') { p.go = r >= C.ball.maxR - .01; aim = r > 1.6 }
    else if (kind === 'size') { p.go = r >= this.num; aim = r > this.num - .15 }
    else if (kind === 'timer') { p.go = this.heldFor >= this.num - .3; aim = this.heldFor > this.num - 1.2 }
    else if (kind === 'orbit') { p.go = this.heldFor > 3.2; const d = Math.hypot(x, z) || 1, k = (3.1 - d) * .5; p.x = z / d + x / d * k; p.z = -x / d + z / d * k; return }
    if (p.go) return
    // a runner in reach is worth turning for
    let best = 0
    if (kind !== 'hoard') for (let a = 0; a < AIMS; a++) {
      const q = a / AIMS * 6.2832, dx = Math.sin(q), dz = Math.cos(q), turn = 1 - (dx * s.dirX + dz * s.dirZ), g = this.guess(s, x, z, dx, dz, late + .3)
      const v = (armed ? g.boss * 20 : 0) + g.thief * 5 + (aim ? g.hits : 0) - turn * 1.2
      if ((g.thief || aim) && v > best) { best = v; p.x = dx; p.z = dz }
    }
    if (best <= 0) this.seek(s, x, z, r)
  }
  /** Rolling: towards the nearest thing it can swallow, past what it can't, over fresh snow. */
  private seek(s: Sim, x: number, z: number, r: number) {
    let best = -1e9, bx = 0, bz = 0
    for (let a = 0; a < AIMS; a++) {
      const q = a / AIMS * 6.2832, dx = Math.sin(q), dz = Math.cos(q); let v = (dx * s.dirX + dz * s.dirZ) * 1.1
      for (let d = .8; d <= 3.2; d += .8) {
        const X = x + dx * d, Z = z + dz * d, h = Math.hypot(X, Z); if (h > C.R - r * .7 || h < C.tree.r + r * .7) { v -= 1.6; continue }
        v += s.fresh(X, Z) * (r < 1 ? .5 : .2)
        for (let i = 0; i < s.pn; i++) { const e = Math.hypot(s.px[i] - X, s.pz[i] - Z), k = s.ps[i]; if (k === P.item && e < r + .7) v += 2 / (.6 + d * .5); else if (k === P.lit && e < 2.6) v -= 3; else if (k === P.there && s.pk[i] && r < C.crate.smash && e < r + .6) v -= 1 }
        for (let i = 0; i < s.n; i++) {
          if (s.es[i] === S.fly) continue
          const e = Math.hypot(s.ex[i] - X, s.ez[i] - Z), k = s.ek[i], eat = s.eats(s.h, k); if (e > r + s.size(k) + .5) continue
          v += !eat ? -3 / d : s.erise[i] > .4 ? 0 : (k === K.snowman ? 3 : s.egift[i] ? 3 : k === K.toy && s.st.boss ? 5 : .55) / (.6 + d * .5)
        }
      }
      if (v > best) { best = v; bx = dx; bz = dz }
    }
    this.plan.x = bx; this.plan.z = bz
  }
}
