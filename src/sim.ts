// Rules only: no DOM, no Three.js, no Math.random. A round field inside a snow globe: they climb out at the rim, walk to the tree
// in the middle, take a present and run for the rim again.
import { C, GEAR, K, STAGES, type Stage } from './config.ts'

export const EV = { gulp: 0, release: 1, knock: 2, boom: 3, burst: 4, bonk: 5, score: 6, grab: 7, clank: 8, end: 9, bank: 10, full: 11, leak: 12, lost: 13, back: 14, strike: 15, haul: 16, pop: 17, tilt: 18, review: 19, stomp: 20, hurt: 21, shake: 22, wriggle: 23, tick: 24, split: 25, jingle: 26, lit: 27, pud: 28, crate: 29, power: 30, singe: 31, nudge: 32, miss: 33, crowded: 34, splat: 35, caught: 36, land: 37 } as const
/** Added to the kind in a knock event when it was a called shot and paid extra. */
export const PAID = 16
export const B = { free: 0, held: 1, thrown: 2, settling: 3 } as const
/** Things that stand about: gone, standing, lit, or (for a crate) opened with something left on the snow. */
export const P = { gone: 0, there: 1, lit: 2, item: 3 } as const
export const POWER = ['', 'Rocket', 'Three for one', 'Brandy'] as const
export const S = { walk: 0, fly: 1, fuse: 2 } as const
const f32 = (n: number) => new Float32Array(n)
const E = C.max.enemies, N = C.max.balls, M = C.max.props
export const SNOW = { cell: 0.25, w: 58, h: 58, x0: -7.25, z0: -7.25 }
export interface Mover { x: number; z: number; vx: number; vz: number }

export class Sim {
  phase: 'play' | 'won' | 'lost' = 'play'
  stage: number; st: Stage; gear: number; stress: boolean; seed: number
  t = 0; recalled = 0; best = 0; throws = 0; good = 0 // good: throws that recalled 6 or more
  gifts: number; gone = 0 // presents under the tree, and lost for good (the rest are being carried)
  chain = 0; chainT = 0; chainAge = 0; shakes = 1; queue = 0 // queue: seconds until the next present can be taken
  // input: a wanted direction while the thumb is down
  hold = false; wantX = 0; wantZ = -1
  // the held ball
  h = 0; dirX = 0; dirZ = -1; brake = 1; heldT = 0; tickT = 0; private bonkT = 0; private wasFull = false; private leakT = 0; private roomT = 0
  // balls
  bs = new Uint8Array(N); bx = f32(N); bz = f32(N); bpx = f32(N); bpz = f32(N); bvx = f32(N); bvz = f32(N); br = f32(N); bE = f32(N); bt = f32(N); bcool = f32(N)
  bcargo = new Int32Array(N); btoys = new Int32Array(N); bsleds = new Int32Array(N); bbaub = new Int32Array(N); bcount = new Int32Array(N); bsplit = new Uint8Array(N); bpow = new Uint8Array(N); bhit = new Uint8Array(N); bbank = new Uint8Array(N); bplus = new Int32Array(N) // bbank: clean bounces off the glass so far; bplus: what they were worth
  // puddings (kind 0) and crates (kind 1)
  pn = 0; pk = new Uint8Array(M); ps = new Uint8Array(M); px = f32(M); pz = f32(M); pvx = f32(M); pvz = f32(M); pt = f32(M); pw = new Uint8Array(M); psrc = new Int8Array(M); prise = f32(M)
  // enemies
  n = 0
  ex = f32(E); ez = f32(E); ey = f32(E); epx = f32(E); epz = f32(E); epy = f32(E); evx = f32(E); evy = f32(E); evz = f32(E); et = f32(E); estun = f32(E); ehp = f32(E); ekick = f32(E); espd = f32(E); erise = f32(E)
  ek = new Uint8Array(E); es = new Uint8Array(E); esrc = new Int8Array(E); eid = new Int32Array(E); egift = new Uint8Array(E)
  private arrs = [this.ex, this.ez, this.ey, this.epx, this.epz, this.epy, this.evx, this.evy, this.evz, this.et, this.estun, this.ehp, this.ekick, this.espd, this.erise, this.ek, this.es, this.esrc, this.eid, this.egift]
  // the slope, and the boss's red circle
  tx = 0; tz = 0; wx = 0; wz = 0; private tiltT = 5
  rx = 0; rz = 0; reviewT = 0; private reviewIn = C.boss.review; private grabT = C.boss.grab
  // fresh snow, 0 to 1. Ice and everything past the glass has none.
  snow = f32(SNOW.w * SNOW.h); private mask = new Uint8Array(SNOW.w * SNOW.h); private si = 0
  evn = 0; evT = new Uint8Array(C.max.events); evX = f32(C.max.events); evZ = f32(C.max.events); evV = f32(C.max.events); evI = new Int32Array(C.max.events)
  private rng: number; private id = 1; private packT = 2.4; private packA = 0; private sledT = 0; private bruteT = 0; private manT = 0

  constructor(seed = 1, stage = 0, gear = 0, stress = false) {
    this.seed = seed; this.rng = (seed * 2654435761) >>> 0 || 1; this.stress = stress; this.stage = stage; this.gear = gear; const st = this.st = STAGES[stage]
    this.gifts = st.gifts; this.sledT = st.sled?.[0] ?? 1e6; this.bruteT = st.brute?.[0] ?? 1e6; this.manT = st.snowman?.[0] ?? 1e6
    for (let j = 0; j < SNOW.h; j++) for (let i = 0; i < SNOW.w; i++) {
      const d = Math.hypot(SNOW.x0 + (i + .5) * SNOW.cell, SNOW.z0 + (j + .5) * SNOW.cell)
      if (d < (st.ice ?? C.R + .1)) this.snow[j * SNOW.w + i] = this.mask[j * SNOW.w + i] = 1
    }
    this.bs[0] = B.held; this.br[0] = C.ball.start; this.bx[0] = this.bpx[0] = -2.6; this.bz[0] = this.bpz[0] = 3
    this.queue = stage ? 2 : 5
    if (!stress) for (const [k, list] of [st.puds, st.crates].entries()) for (const [a, d] of list) { const i = this.pn++; this.pk[i] = k; this.ps[i] = P.there; this.px[i] = Math.sin(a) * d; this.pz[i] = Math.cos(a) * d; this.pw[i] = 1 + (i + stage) % 3; this.psrc[i] = -1 }
    this.dirX = this.wantX = .96; this.dirZ = this.wantZ = -.28
    // breakfast in the way, a full rack behind it
    for (const [x, z] of [[-.9, 2.5], [.2, 2.2], [1.3, 1.9]]) this.erise[this.add(K.ginger, x, z)] = 0
    this.rack(.75, 3); this.rack(3.6, 3); this.packA = 3.6
    if (st.boss) this.boss()
  }
  rand() {
    let r = (this.rng = (this.rng + 0x6d2b79f5) >>> 0)
    r = Math.imul(r ^ (r >>> 15), r | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
  private ev(t: number, x: number, z: number, v = 0, i = 0) { if (this.evn < C.max.events) { const e = this.evn++; this.evT[e] = t; this.evX[e] = x; this.evZ[e] = z; this.evV[e] = v; this.evI[e] = i } }

  size(k: number) { return C.kinds[k][0] }
  eats(b: number, k: number) { return k !== K.boss && this.br[b] > this.size(k) * C.fits }
  full() { return this.br[this.h] >= C.ball.maxR - .01 || this.bcargo[this.h] >= this.seats() }
  /** Snow is what they stick to. */
  seats() { return Math.floor(C.ball.seats[0] + C.ball.seats[1] * this.br[this.h] ** 2) }
  grip() { return C.ball.grip + (GEAR[this.gear].id === 'gloves' ? 2.5 : 0) }
  tickMax() { return C.tick + (GEAR[this.gear].id === 'gloves' ? 1.5 : 0) }
  /** 0 to 1 while everyone holds on, above 1 once they're climbing out. */
  ripe() { return this.heldT / this.grip() }
  launch(b: number) { return C.throw.speed + C.throw.perR * this.br[b] + Math.min(C.throw.sledMax, C.throw.sled * this.bsleds[b] + (this.bpow[b] === 1 ? C.power.rocket : 0)) }
  life(b: number, r = this.br[b]) { return (C.throw.life + C.throw.lifePerR * r) * (this.bpow[b] === 1 ? C.power.life : 1) }
  energy(b: number) { return C.throw.power * this.br[b] ** C.throw.steep - C.throw.weak + (this.bsleds[b] + (this.bpow[b] === 1 ? 1 : 0)) * 4 }
  /** Fresh snow at a spot, 0 to 1. */
  fresh(x: number, z: number) { const i = Math.floor((x - SNOW.x0) / SNOW.cell), j = Math.floor((z - SNOW.z0) / SNOW.cell); return i < 0 || j < 0 || i >= SNOW.w || j >= SNOW.h ? 0 : this.snow[j * SNOW.w + i] }
  icy(x: number, z: number) { return !!this.st.ice && x * x + z * z > this.st.ice * this.st.ice }
  /** Moves a loose ball, shared by the rules, the arrows and the bots. 0 rolled, 1 hit the glass, 2 hit the tree, 3 hit the glass hard enough to go splat: only a packed ball bounces. */
  roll(o: Mover, r: number, dt: number): 0 | 1 | 2 | 3 {
    const ice = this.iced(o.x, o.z, r)
    if (!ice) { const k = 1 - C.throw.drag * dt; o.vx *= k; o.vz *= k }
    o.vx += this.tx * C.tilt.g * dt; o.vz += this.tz * C.tilt.g * dt
    o.x += o.vx * dt; o.z += o.vz * dt
    const d = Math.hypot(o.x, o.z) || 1, nx = o.x / d, nz = o.z / d, out = C.R - r * .85, inn = C.tree.r + r * .7, vn = o.vx * nx + o.vz * nz
    if (d > out) { // only the part of the speed that points at the glass is lost, so a shallow throw runs round the rim
      o.x = nx * out; o.z = nz * out
      if (vn > 0) { const k = vn * (1 + C.throw.glass); o.vx -= nx * k; o.vz -= nz * k; return r < C.bank.min && vn > C.bank.splat ? 3 : 1 }
    } else if (d < inn) {
      o.x = nx * inn; o.z = nz * inn
      if (vn < 0) { const k = vn * (1 + C.throw.tree); o.vx -= nx * k; o.vz -= nz * k; return 2 }
    }
    return 0
  }

  add(k: number, x: number, z: number): number {
    if (this.n >= E) return E - 1
    const i = this.n++
    this.ex[i] = this.epx[i] = x; this.ez[i] = this.epz[i] = z; this.ey[i] = this.epy[i] = 0; this.evx[i] = this.evy[i] = this.evz[i] = 0
    this.et[i] = 0; this.estun[i] = 0; this.ehp[i] = k === K.boss ? C.boss.hits : C.kinds[k][3]; this.ekick[i] = 0; this.espd[i] = C.kinds[k][1] * (.94 + this.rand() * .12)
    this.ek[i] = k; this.es[i] = S.walk; this.esrc[i] = -1; this.eid[i] = this.id++; this.egift[i] = 0; this.erise[i] = 0
    return i
  }
  /** Bowling pins out of the drift at the rim: a triangle with its point towards the tree. */
  private rack(a: number, rows: number) {
    const st = this.st, ux = Math.sin(a), uz = Math.cos(a), g = .86
    for (let r = 0; r < rows; r++) for (let c = 0; c <= r; c++) {
      const out = C.R - .55 - (rows - 1 - r) * .75, side = (c - r / 2) * g, x = ux * out + uz * side, z = uz * out - ux * side, d = Math.hypot(x, z), k = Math.min(1, (C.R - .45) / d), roll = this.rand()
      const kind = roll < (st.toy ?? 0) ? K.toy : roll < (st.toy ?? 0) + (st.bauble ?? 0) ? K.bauble : K.ginger
      this.erise[this.add(kind, x * k, z * k)] = C.rise + (rows - r) * .12
    }
  }
  private lone(k: number) { const a = this.away(); this.erise[this.add(k, Math.sin(a) * (C.R - .9), Math.cos(a) * (C.R - .9))] = C.rise }
  private away() { return (this.packA += 1.3 + this.rand() * 3.6) % 6.2832 }
  private boss() { this.erise[this.add(K.boss, 0, -(C.R - 1.6))] = C.rise }
  private spawn(dt: number) {
    const k = Math.min(1, this.t / 75), st = this.st
    if (this.stress) {
      if (this.t < .1 && this.evn < 200) for (let b = 1; b < N; b++) if (this.bs[b] === B.free) { // nine loose balls, about 200 passengers
        const a = this.rand() * 6.283; this.bs[b] = B.thrown; this.br[b] = .8 + this.rand() * .7; this.bvx[b] = Math.sin(a) * 12; this.bvz[b] = Math.cos(a) * 12; this.bx[b] = this.bpx[b] = Math.cos(a) * 4; this.bz[b] = this.bpz[b] = Math.sin(a) * 4
        for (let k = 0; k < 22; k++) { this.bcargo[b]++; this.ev(EV.gulp, this.bx[b] + this.rand() - .5, this.bz[b] + this.rand() - .5, K.ginger, b) }
      }
      while (this.n < 300) { const a = this.rand() * 6.283, d = 2 + this.rand() * 4.6; this.add(this.rand() < .1 ? K.toy : K.ginger, Math.sin(a) * d, Math.cos(a) * d) }
      return
    }
    if ((this.packT -= dt) <= 0) { this.packT = st.pack[0] + (st.pack[1] - st.pack[0]) * k; this.rack(this.away(), Math.round(st.pack[2] + (st.pack[3] - st.pack[2]) * k + this.rand() * .6 - .3)) }
    if ((this.sledT -= dt) <= 0) { this.sledT = st.sled![1]; this.lone(K.sled) }
    if ((this.bruteT -= dt) <= 0) { this.bruteT = st.brute![1]; this.lone(K.brute) }
    if ((this.manT -= dt) <= 0) { this.manT = st.snowman![1]; this.lone(K.snowman) }
  }

  tick() {
    if (this.phase !== 'play') return
    const dt = C.step
    this.t += dt
    this.spawn(dt)
    if (this.st.tilt) this.slope(dt)
    this.rollHeld(dt)
    let loose = this.props(dt)
    for (let b = 0; b < N; b++) { if (this.bs[b] === B.thrown) { this.rollThrown(b, dt); loose = true } else if (this.bs[b] === B.settling) { loose = true; if ((this.bt[b] -= dt) <= 0) this.score(b) } }
    if (this.chain > 0) { this.chainAge += dt; if (!loose && (this.chainT -= dt) <= 0 || this.chainAge > C.chainMax) this.endChain() }
    this.queue -= dt; this.moveEnemies(dt)
    for (let k = 0; k < 58; k++) { const c = this.si = (this.si + 1) % this.snow.length; if (this.mask[c] && this.snow[c] < 1) this.snow[c] = Math.min(1, this.snow[c] + C.snowBack * dt * this.snow.length / 58) }
    if (this.stress) { this.gone = 0; return }
    if (this.gone >= this.st.gifts) { this.phase = 'lost'; this.ev(EV.end, 0, 0, 0) }
    else if (this.st.boss ? this.bossDead : this.recalled >= this.st.quota) this.win()
  }
  private bossDead = false
  private win() {
    for (let b = 0; b < N; b++) if (this.bs[b] === B.thrown || this.bs[b] === B.settling) this.score(b)
    if (this.chain > 0) this.endChain()
    for (let i = 0; i < this.n; i++) if (this.egift[i]) this.give(i) // anything still being carried comes back
    this.phase = 'won'; this.ev(EV.end, 0, 0, 1)
  }
  /** Won; few presents lost; a haul as big as the stage asks for. */
  stars(): number { return this.phase !== 'won' ? 0 : 1 + (this.gone <= this.st.keep ? 1 : 0) + (this.best >= this.st.haul ? 1 : 0) }

  private slope(dt: number) {
    if ((this.tiltT -= dt) <= 0) {
      this.tiltT = C.tilt.every; const a = Math.atan2(this.wx, this.wz) + 1.7 + this.rand() * 2.9
      this.wx = Math.sin(a); this.wz = Math.cos(a); this.ev(EV.tilt, this.wx, this.wz)
    }
    const k = Math.min(1, dt * 2 / C.tilt.ease); this.tx += (this.wx - this.tx) * k; this.tz += (this.wz - this.tz) * k
  }

  // ---------- the held ball
  private eat(x: number, z: number, r: number): number {
    const c = SNOW.cell, R = r * .85, x0 = Math.max(0, Math.floor((x - R - SNOW.x0) / c)), x1 = Math.min(SNOW.w - 1, Math.floor((x + R - SNOW.x0) / c)), z0 = Math.max(0, Math.floor((z - R - SNOW.z0) / c)), z1 = Math.min(SNOW.h - 1, Math.floor((z + R - SNOW.z0) / c))
    let got = 0
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const dx = SNOW.x0 + (i + .5) * c - x, dz = SNOW.z0 + (j + .5) * c - z
      if (dx * dx + dz * dz > R * R) continue
      const k = j * SNOW.w + i; got += this.snow[k]; this.snow[k] = 0
    }
    return got * c * c
  }
  private grow(b: number, v: number) { this.br[b] = Math.min(C.ball.maxR, Math.max(C.ball.start, Math.sqrt(Math.max(0, this.br[b] * this.br[b] + v)))) }
  private rollHeld(dt: number) {
    const b = this.h
    this.bpx[b] = this.bx[b]; this.bpz[b] = this.bz[b]
    this.bonkT -= dt; this.roomT -= dt; this.brake = Math.min(1, this.brake + C.ball.brakeBack * dt)
    const r = this.br[b]
    if (this.hold) {
      const ice = this.icy(this.bx[b], this.bz[b]), now = Math.atan2(this.dirX, this.dirZ), want = Math.atan2(this.wantX, this.wantZ), max = C.ball.turn / (.4 + C.ball.turnHeavy * r) * dt * (ice ? C.ice.turn : 1)
      let d = want - now; d = Math.atan2(Math.sin(d), Math.cos(d))
      const a = now + Math.max(-max, Math.min(max, d))
      this.dirX = Math.sin(a); this.dirZ = Math.cos(a)
      const v = (C.ball.speed - C.ball.slowPerR * r) * this.brake * (ice ? C.ice.speed : 1) * (1 + C.tilt.roll * (this.dirX * this.tx + this.dirZ * this.tz))
      this.bvx[b] = this.dirX * v; this.bvz[b] = this.dirZ * v
      this.bx[b] += this.bvx[b] * dt; this.bz[b] += this.bvz[b] * dt
      const x1 = this.bx[b], z1 = this.bz[b], x0 = this.bpx[b], z0 = this.bpz[b]; this.keepIn(b)
      if (this.bx[b] !== x1 || this.bz[b] !== z1) { // along the glass or round the tree, not stuck to it
        const m = Math.hypot(x1, z1) || 1, tx = z1 / m, tz = -x1 / m, side = this.dirX * tx + this.dirZ * tz, gone = Math.hypot(this.bx[b] - x0, this.bz[b] - z0), more = Math.max(0, v * dt - gone) * Math.min(1, Math.abs(side) / .3) * Math.sign(side)
        this.bx[b] += tx * more; this.bz[b] += tz * more; this.keepIn(b); this.bvx[b] = (this.bx[b] - x0) / dt; this.bvz[b] = (this.bz[b] - z0) / dt
      }
      this.grow(b, this.eat(this.bx[b], this.bz[b], r) * C.ball.snow)
    } else { this.bvx[b] *= .8; this.bvz[b] *= .8 }
    // swallow, or bump
    for (let i = this.n - 1; i >= 0; i--) {
      if (this.es[i] === S.fly || this.erise[i] > 0) continue
      const k = this.ek[i], s = this.size(k), dx = this.ex[i] - this.bx[b], dz = this.ez[i] - this.bz[b], d = Math.hypot(dx, dz)
      if (d > this.br[b] + s * .7) continue
      if (this.eats(b, k) && this.bcargo[b] < this.seats()) {
        this.bcargo[b]++; if (k === K.toy) this.btoys[b]++; if (k === K.sled) this.bsleds[b]++; if (k === K.bauble) this.bbaub[b]++
        this.ev(EV.gulp, this.ex[i], this.ez[i], k, b); this.give(i)
        this.grow(b, C.kinds[k][2]); this.brake = Math.max(.4, this.brake - C.ball.gulpBrake * (k === K.brute ? 5 : 1))
        this.remove(i)
      } else if (this.eats(b, k)) { // no seats left: they get shouldered aside and walk on
        if (this.roomT <= 0) { this.roomT = .6; this.ev(EV.crowded, this.ex[i], this.ez[i], this.br[b]) }
        this.ex[i] += dx / (d || 1) * 5 * dt; this.ez[i] += dz / (d || 1) * 5 * dt
      } else if (this.bonkT <= 0) this.bonk(b, i, dx / (d || 1), dz / (d || 1))
      else { this.bx[b] -= dx / (d || 1) * 6 * dt; this.bz[b] -= dz / (d || 1) * 6 * dt; this.keepIn(b) }
    }
    if (this.full() && !this.wasFull) this.ev(EV.full, this.bx[b], this.bz[b])
    this.wasFull = this.full()
    if (this.stress) return
    this.meetProps(b); if (this.hold) this.grab(b)
    // nobody stays in a snowball for ever
    if (this.bcargo[b] > 0) {
      const was = this.ripe(); this.heldT += dt; const now = this.ripe()
      if (was < 1 && now >= 1) this.ev(EV.wriggle, this.bx[b], this.bz[b])
      if (now >= 1 && (this.leakT -= dt) <= 0) {
        this.leakT = Math.max(C.ball.shedFast, C.ball.shedEvery - (now - 1) * .5)
        this.fewer(b, 1); this.grow(b, -C.ball.shedLoss)
        const j = this.drop(this.bx[b] - this.dirX * (this.br[b] + .6), this.bz[b] - this.dirZ * (this.br[b] + .6), .5)
        this.ev(EV.leak, this.ex[j], this.ez[j])
      }
    } else { this.heldT = 0; this.leakT = 0 }
    if (this.btoys[b] > 0) {
      const was = Math.floor(this.tickT * 2); this.tickT += dt
      if (Math.floor(this.tickT * 2) !== was) this.ev(EV.tick, this.bx[b], this.bz[b], this.tickT / this.tickMax())
      if (this.tickT >= this.tickMax()) this.goesOff(b)
    } else this.tickT = 0
  }
  /** Your own ball, back off the glass: roll into it and it's yours again, with everything in it that hasn't hit anybody yet. */
  private grab(b: number) {
    for (let q = 0; q < N; q++) {
      if (this.bs[q] !== B.thrown || !this.bbank[q] || this.bt[q] < C.bank.wait || this.br[q] <= this.br[b] || this.br[q] < C.bank.min || Math.hypot(this.bx[q] - this.bx[b], this.bz[q] - this.bz[b]) > (this.br[q] + this.br[b]) * .85) continue
      this.br[b] = Math.min(C.ball.maxR, Math.sqrt(this.br[q] ** 2 + (this.br[b] ** 2 - C.ball.start ** 2)))
      if (!this.bhit[q]) { this.bcargo[b] += this.bcargo[q]; this.btoys[b] += this.btoys[q]; this.bsleds[b] += this.bsleds[q]; this.bbaub[b] += this.bbaub[q] }
      this.bpow[b] ||= this.bpow[q]; this.bbank[b] = 1; this.heldT = 0; this.keepIn(b) // the next throw starts as if it had bounced once
      this.ev(EV.caught, this.bx[b], this.bz[b], this.br[b], q); this.bs[q] = B.settling; this.bt[q] = .05; this.bE[q] = 0; return
    }
  }
  private fewer(b: number, n: number) { const c = this.bcargo[b] = Math.max(0, this.bcargo[b] - n); this.btoys[b] = Math.min(this.btoys[b], c); this.bsleds[b] = Math.min(this.bsleds[b], c); this.bbaub[b] = Math.min(this.bbaub[b], c) }
  /** Someone gets out of the ball and stands there for a moment. */
  private drop(x: number, z: number, stun: number): number { const d = Math.hypot(x, z), k = d > C.R - .5 ? (C.R - .5) / d : d < 1.9 ? 1.9 / (d || 1) : 1, j = this.add(K.ginger, x * k, z * k); this.estun[j] = stun; return j }
  private spillHeld(b: number, n: number) { n = Math.min(n, this.bcargo[b]); for (let k = 0; k < n; k++) { const a = this.rand() * 6.283, d = this.br[b] + .7; this.drop(this.bx[b] + Math.sin(a) * d, this.bz[b] + Math.cos(a) * d, 1) } return n }
  /** The boxes went off in your hands: everyone's out and you start again. */
  private goesOff(b: number) {
    this.ev(EV.pop, this.bx[b], this.bz[b], this.bcargo[b]); this.spillHeld(b, 8)
    this.fewer(b, 999); this.br[b] = C.ball.start; this.bbank[b] = 0; this.tickT = this.heldT = 0; this.brake = .1; this.bonkT = .7
  }
  private bonk(b: number, i: number, nx: number, nz: number) {
    this.bonkT = .7; this.brake = .1; if (this.ek[i] !== K.boss) this.estun[i] = .9
    this.br[b] = Math.max(C.ball.start, Math.sqrt(this.br[b] * this.br[b] * C.ball.chunk))
    const lost = this.spillHeld(b, 3); this.fewer(b, lost)
    this.bx[b] -= nx * .5; this.bz[b] -= nz * .5; this.keepIn(b)
    this.ev(EV.bonk, this.bx[b] + nx * this.br[b], this.bz[b] + nz * this.br[b], this.br[b], lost)
  }
  private keepIn(b: number) {
    const r = this.br[b], d = Math.hypot(this.bx[b], this.bz[b]) || 1, k = d > C.R - r * .85 ? (C.R - r * .85) / d : d < C.tree.r + r * .7 ? (C.tree.r + r * .7) / d : 1
    this.bx[b] *= k; this.bz[b] *= k
  }
  private free() { for (let k = 0; k < N; k++) if (this.bs[k] === B.free) return k; return -1 }
  /** Lift the thumb: it goes where the thumb points, however heavy the ball. Rolling keeps its weight; throwing obeys. */
  release(ax = this.dirX, az = this.dirZ): boolean {
    if (this.phase !== 'play' || !this.hold) return false
    this.hold = false
    const b = this.h, next = this.free()
    if (next < 0) return false
    this.dirX = ax; this.dirZ = az
    const dx = this.dirX, dz = this.dirZ, v = this.launch(b)
    this.bs[b] = B.thrown; this.bE[b] = this.energy(b); this.bvx[b] = dx * v; this.bvz[b] = dz * v; this.bcount[b] = this.bplus[b] = 0; this.bhit[b] = 0; this.bt[b] = 0; this.bcool[b] = 0; this.bsplit[b] = 0
    this.throws++; if (this.bpow[b] !== 2) this.call(b)
    this.ev(EV.release, this.bx[b], this.bz[b], this.br[b], b)
    // the elf already has another one
    const back = this.br[b] + .5 - .85
    this.bs[next] = B.held; this.br[next] = C.ball.start; this.bcargo[next] = this.btoys[next] = this.bsleds[next] = this.bbaub[next] = this.bcount[next] = this.bplus[next] = this.bbank[next] = this.bpow[next] = this.bhit[next] = 0
    this.bx[next] = this.bx[b] - dx * back; this.bz[next] = this.bz[b] - dz * back; this.bvx[next] = this.bvz[next] = 0
    this.h = next; this.brake = .6; this.heldT = this.tickT = 0; this.keepIn(next); this.bpx[next] = this.bx[next]; this.bpz[next] = this.bz[next]
    if (this.bpow[b] === 2) this.fan(b)
    return true
  }
  /** The Shake: everyone back to the rim, presents dropped, fresh snow everywhere. */
  shake(): boolean {
    if (GEAR[this.gear].id !== 'shake' || this.shakes < 1 || this.phase !== 'play') return false
    this.shakes--; this.ev(EV.shake, 0, 0)
    for (let i = 0; i < this.n; i++) if (this.es[i] === S.walk && this.ek[i] !== K.boss) { this.give(i); this.ekick[i] = 9; this.estun[i] = 0 }
    for (let c = 0; c < this.snow.length; c++) this.snow[c] = this.mask[c]
    return true
  }

  // ---------- one haul: every throw that lands before the last one has settled counts together
  private link(n: number) {
    if (!n) return
    const a = Math.floor(this.chain / C.strike), r = Math.floor(this.chain / C.refund); this.chain += n; this.chainT = C.chain
    if (Math.floor(this.chain / C.strike) > a) { this.ev(EV.strike, 0, 0, this.chain); for (let i = 0; i < this.n; i++) if (this.es[i] === S.walk && !this.egift[i]) this.ekick[i] = C.shove * (this.ek[i] === K.brute || this.ek[i] === K.boss ? .4 : 1) }
    if (Math.floor(this.chain / C.refund) > r) { if (this.gone > 0) { this.gone--; this.gifts++; this.ev(EV.back, 0, 0, 1) } this.shakes = Math.max(1, this.shakes) }
  }
  private endChain() { this.best = Math.max(this.best, this.chain); this.ev(EV.haul, 0, 0, this.chain); this.chain = this.chainAge = 0 }

  // ---------- thrown balls
  private mv: Mover = { x: 0, z: 0, vx: 0, vz: 0 }
  private rollThrown(b: number, dt: number) {
    const o = this.mv; this.bpx[b] = o.x = this.bx[b]; this.bpz[b] = o.z = this.bz[b]; o.vx = this.bvx[b]; o.vz = this.bvz[b]
    this.bt[b] += dt * (this.iced(o.x, o.z, this.br[b]) ? C.ice.life : 1); this.bcool[b] -= dt
    const r = this.br[b], vx = o.vx, vz = o.vz, got = this.stress ? 0 : this.roll(o, r, dt), hitting = this.stress ? this.roll(o, r, dt) && 1 : got === 3 ? 1 : got, hard = Math.hypot(vx - o.vx, vz - o.vz) / (1 + C.throw.glass)
    this.bx[b] = o.x; this.bz[b] = o.z; this.bvx[b] = o.vx; this.bvz[b] = o.vz
    if (hitting && this.bcool[b] <= 0) {
      this.bcool[b] = .22; const d = Math.hypot(o.x, o.z), gx = o.x / d * (hitting === 1 ? C.R : C.tree.r), gz = o.z / d * (hitting === 1 ? C.R : C.tree.r)
      if (got === 3) { this.ev(EV.splat, gx, gz, r, b); this.bE[b] = 0; this.burst(b); return }
      if (hitting === 1 && hard > C.bank.hard && this.bbank[b] < 9) this.bbank[b]++ // running along the rim is not a bounce
      this.ev(EV.bank, gx, gz, r, hitting === 2 ? -1 : hard > C.bank.hard ? this.bbank[b] : 0)
      if (hitting === 1 && this.bbaub[b]) { const J = C.jingle[0] + C.jingle[1] * r; this.ev(EV.jingle, gx, gz, J, b); this.blast(gx, gz, J, b, 7) }
      if (hitting === 1 && GEAR[this.gear].id === 'split' && !this.bsplit[b] && r > .6) this.halve(b)
    }
    this.eat(this.bx[b], this.bz[b], r)
    if (this.stress) this.bE[b] = 20
    else if (this.bt[b] > this.life(b)) this.bE[b] = 0
    const v = Math.hypot(this.bvx[b], this.bvz[b]) || 1, nx = this.bvx[b] / v, nz = this.bvz[b] / v
    for (let i = 0; i < this.n && this.bE[b] > 0; i++) {
      if (this.es[i] === S.fly || this.erise[i] > 0) continue
      const k = this.ek[i], dx = this.ex[i] - this.bx[b], dz = this.ez[i] - this.bz[b]
      if (Math.hypot(dx, dz) > r + this.size(k) * .8) continue
      if (k === K.boss) { this.bE[b] = 0; this.landed(b); if (this.btoys[b]) this.hurt(i, Math.min(2, this.btoys[b]), b); else this.ev(EV.clank, this.ex[i], this.ez[i], 0, b); break }
      if (k === K.brute) {
        if (this.estun[i] > .85) continue // one hit per pass
        const hit = Math.min(this.ehp[i], this.bE[b]); this.ehp[i] -= hit; this.bE[b] -= hit; this.estun[i] = 1
        this.ev(EV.clank, this.ex[i], this.ez[i], hit, b)
        if (this.ehp[i] <= .01) this.knock(i, nx * v * .8, nz * v * .8, b)
        continue
      }
      this.bE[b] -= C.kinds[k][3]
      const side = (dx * nz - dz * nx) / (r + .3), p = v * Math.min(1, C.pin.soft + C.pin.perR * r) // a light ball barely moves them
      this.knock(i, (nx + nz * side * .9) * p * .85, (nz - nx * side * .9) * p * .85, b)
    }
    this.throwAtProps(b)
    if (this.bE[b] <= 0) this.burst(b)
  }
  /** Who each thrown ball was promised to hit after a bounce. */
  called: Set<number>[] = Array.from({ length: N }, () => new Set())
  iced(x: number, z: number, r: number) { const e = (this.st.ice ?? 0) - r * .85; return !!this.st.ice && x * x + z * z > e * e } // the ball's edge touches the ice before its middle does
  /** The way a ball will go. The arrows, the gold markers and the extra pay all come from this one routine, so gold always means pay. Collects everyone it will hit between its first bounce and its second. */
  path(o: Mover, r: number, life: number, gold: boolean, who: Set<number>, see?: (used: number, hit: number, hard: boolean, seen: number) => void) {
    let seen = 0, used = 0; const first = new Set<number>() // whoever stands in the way before the bounce gets hit then, for the plain price
    for (let t = 0; used < life; t += C.step) {
      const ux = o.vx, uz = o.vz; used += C.step * (this.iced(o.x, o.z, r) ? C.ice.life : 1)
      const hit = this.roll(o, r, C.step), hard = hit === 1 && Math.hypot(ux - o.vx, uz - o.vz) / (1 + C.throw.glass) > C.bank.hard; if (hard) seen++
      see?.(used, hit, hard, seen); if (hit === 3) break
      if (seen < 2) for (let i = 0; i < this.n; i++) if (this.es[i] !== S.fly && this.ek[i] !== K.boss && this.erise[i] < t && Math.hypot(this.ex[i] - o.x, this.ez[i] - o.z) < r + .32) { const id = this.eid[i]; if (!seen && !gold) first.add(id); else if (!first.has(id)) who.add(id) }
    }
  }
  private call(b: number) { this.called[b].clear(); this.path({ x: this.bx[b], z: this.bz[b], vx: this.bvx[b], vz: this.bvz[b] }, this.br[b], this.life(b), this.bbank[b] > 0, this.called[b]) }
  private halve(b: number) {
    const q = this.free(); this.bsplit[b] = 1; if (q < 0) return
    this.br[b] = Math.max(.45, this.br[b] * .8); this.bE[b] *= .65
    for (const a of [this.bx, this.bz, this.bpx, this.bpz, this.br, this.bE, this.bt]) a[q] = a[b]
    this.bs[q] = B.thrown; this.bcool[q] = .3; this.bsplit[q] = 1; this.bcount[q] = this.bplus[q] = 0; this.called[q] = new Set(this.called[b]); this.bbank[q] = this.bbank[b]; this.bhit[q] = this.bhit[b]; this.bpow[q] = this.bpow[b]
    for (const a of [this.bcargo, this.btoys, this.bsleds, this.bbaub]) { a[q] = a[b] >> 1; a[b] -= a[q] }
    const x = this.bvx[b], z = this.bvz[b], c = Math.cos(.42), s = Math.sin(.42)
    this.bvx[b] = x * c - z * s; this.bvz[b] = x * s + z * c; this.bvx[q] = x * c + z * s; this.bvz[q] = -x * s + z * c
    this.ev(EV.split, this.bx[b], this.bz[b], q, b)
  }
  private burst(b: number) {
    const r = this.br[b], toys = Math.min(C.burst.toyMax, this.btoys[b]), R = C.burst.r + C.burst.perR * r + C.burst.toy * toys + (this.bpow[b] === 3 ? C.power.bang : 0)
    this.bs[b] = B.settling; this.bt[b] = .7
    this.ev(EV.burst, this.bx[b], this.bz[b], R, b); if (toys || this.bpow[b] === 3) this.ev(EV.boom, this.bx[b], this.bz[b], R, b)
    this.blast(this.bx[b], this.bz[b], R, b, 4 + r * 4 + toys * 5 + (this.bpow[b] === 3 ? 10 : 0))
    if (!this.bhit[b] && this.bcargo[b]) { this.bhit[b] = 1; this.ev(EV.miss, this.bx[b], this.bz[b], this.bcargo[b], b); for (let k = 0; k < Math.min(12, this.bcargo[b]); k++) { const a = this.rand() * 6.283, d = .4 + this.rand() * r; this.drop(this.bx[b] + Math.sin(a) * d, this.bz[b] + Math.cos(a) * d, 1) } } // hit nobody: they all just get out
  }
  private blast(x: number, z: number, R: number, src: number, dmg: number) {
    if (dmg >= 4 + C.pud.light * 4) for (let i = 0; i < this.pn; i++) if (this.ps[i] === P.there && this.prise[i] <= 0 && Math.hypot(this.px[i] - x, this.pz[i] - z) < R + .35) { if (this.pk[i]) this.open(i); else this.light(i, src) }
    for (let i = 0; i < this.n; i++) {
      if (this.es[i] === S.fly || this.erise[i] > 0 || this.ek[i] === K.boss) continue
      const dx = this.ex[i] - x, dz = this.ez[i] - z, d = Math.hypot(dx, dz)
      if (d > R + this.size(this.ek[i]) * .5) continue
      if (this.ek[i] === K.brute) { this.ehp[i] -= dmg; this.estun[i] = 1; this.ev(EV.clank, this.ex[i], this.ez[i], dmg, src); if (this.ehp[i] > 0) continue }
      const v = 5 + 6 * (1 - d / (R + 1))
      this.knock(i, dx / (d || 1) * v, dz / (d || 1) * v, src)
    }
  }
  private hurt(i: number, hits: number, b: number) {
    if (this.bossDead) return
    this.ehp[i] = Math.max(0, this.ehp[i] - hits); this.estun[i] = 2.4; this.reviewT = 0; this.reviewIn = C.boss.review; this.grabT = C.boss.grab; this.ev(EV.hurt, this.ex[i], this.ez[i], this.ehp[i], b)
    for (let j = 0; j < this.n; j++) if (this.es[j] === S.walk && j !== i && !this.egift[j]) this.ekick[j] = C.shove * 1.3 // he bellows: everyone backs off
    if (this.ehp[i] <= 0) { this.bossDead = true; this.link(1); if (b >= 0) this.bcount[b]++ }
  }
  private give(i: number) { const g = this.egift[i]; if (!g) return; this.gifts += g; this.egift[i] = 0; this.ev(EV.back, this.ex[i], this.ez[i], g) }
  private knock(i: number, vx: number, vz: number, src: number) {
    this.give(i)
    if (this.ek[i] === K.toy && this.es[i] === S.walk) { this.es[i] = S.fuse; this.et[i] = C.fuse; this.esrc[i] = src; this.evx[i] = vx; this.evz[i] = vz; return }
    this.es[i] = S.fly; this.et[i] = 0; this.esrc[i] = src
    this.evx[i] = vx; this.evz[i] = vz; this.evy[i] = C.pin.up * (.7 + this.rand() * .7)
    let paid = 0
    if (src >= 0 && this.bs[src] >= B.thrown) { this.landed(src); this.bcount[src]++; const more = this.bbank[src] && this.called[src].has(this.eid[i]) ? C.bank.pay : 0; this.bplus[src] += more; paid = more ? PAID : 0; this.link(1 + more) } else { this.recalled++; this.link(1) }
    this.ev(EV.knock, this.ex[i], this.ez[i], src >= 0 ? this.bcount[src] : 0, this.ek[i] | paid)
  }
  /** The first thing a throw hits: now everyone aboard counts too. */
  private landed(b: number) { if (this.bhit[b]) return; this.bhit[b] = 1; this.ev(EV.land, this.bx[b], this.bz[b], this.br[b], b); if (this.bcargo[b]) { this.bcount[b] += this.bcargo[b]; this.link(this.bcargo[b]) } }

  // ---------- puddings and crates
  private light(i: number, src: number) { this.ps[i] = P.lit; this.pt[i] = C.pud.fuse; this.psrc[i] = src; if (src >= 0 && this.bs[src] >= B.thrown) this.landed(src); this.ev(EV.lit, this.px[i], this.pz[i], 0, i); if (src >= 0 && this.bs[src] === B.settling) this.bt[src] = Math.max(this.bt[src], C.pud.fuse + .6) }
  private open(i: number) { this.ps[i] = P.item; this.pt[i] = C.crate.stay; this.ev(EV.crate, this.px[i], this.pz[i], this.pw[i], i) }
  private explode(i: number) {
    const x = this.px[i], z = this.pz[i], src = this.psrc[i], R = C.pud.blast, b = this.h
    this.ps[i] = P.gone; this.pt[i] = C.pud.back; this.ev(EV.pud, x, z, R, i); this.blast(x, z, R, src, C.pud.dmg)
    const j = this.ek.subarray(0, this.n).indexOf(K.boss); if (j >= 0 && this.erise[j] <= 0 && Math.hypot(this.ex[j] - x, this.ez[j] - z) < R + .8) this.hurt(j, 1, src >= 0 && this.bs[src] >= B.thrown ? src : -1)
    if (Math.hypot(this.bx[b] - x, this.bz[b] - z) < R + this.br[b] * .3) { // you were standing next to it
      const n = this.spillHeld(b, C.pud.spill); this.fewer(b, n); this.br[b] = Math.max(C.ball.start, this.br[b] * .65); this.brake = .1; this.ev(EV.singe, this.bx[b], this.bz[b], this.br[b], n)
    }
  }
  /** Fuses, rolling puddings, and things coming back to where they stood. True while anything is about to go off. */
  private props(dt: number): boolean {
    let lit = false
    for (let i = 0; i < this.pn; i++) {
      const s = this.ps[i], pud = this.pk[i] === 0
      if (this.prise[i] > 0) this.prise[i] -= dt
      if (s === P.gone || s === P.item) {
        if ((this.pt[i] -= dt) > 0) continue
        if (s === P.item) { this.ps[i] = P.gone; this.pt[i] = C.crate.back; continue }
        const [a, d] = (pud ? this.st.puds : this.st.crates)[pud ? i : i - this.st.puds.length], x = Math.sin(a) * d, z = Math.cos(a) * d
        if (Math.hypot(this.bx[this.h] - x, this.bz[this.h] - z) < this.br[this.h] + 1) continue // not under your feet
        this.ps[i] = P.there; this.prise[i] = 1; this.px[i] = x; this.pz[i] = z; this.pvx[i] = this.pvz[i] = 0; this.pw[i] = 1 + this.pw[i] % 3; continue
      }
      if (!pud) continue
      const ice = this.icy(this.px[i], this.pz[i]), k = Math.exp(-C.pud.drag * (ice ? .25 : 1) * dt)
      this.pvx[i] = this.pvx[i] * k + this.tx * C.tilt.g * .5 * dt; this.pvz[i] = this.pvz[i] * k + this.tz * C.tilt.g * .5 * dt
      let x = this.px[i] + this.pvx[i] * dt, z = this.pz[i] + this.pvz[i] * dt; const d = Math.hypot(x, z) || 1, nx = x / d, nz = z / d, out = C.R - .6, inn = C.tree.r + .75, vn = this.pvx[i] * nx + this.pvz[i] * nz
      if (d > out && vn > 0 || d < inn && vn < 0) { this.pvx[i] -= nx * vn * 1.5; this.pvz[i] -= nz * vn * 1.5 }
      const q = d > out ? out / d : d < inn ? inn / d : 1; x *= q; z *= q
      for (let j = 0; j < this.pn; j++) if (j !== i && (this.ps[j] === P.there || this.ps[j] === P.lit)) { const dx = x - this.px[j], dz = z - this.pz[j], e = Math.hypot(dx, dz) || .01; if (e < 1.04) { x = this.px[j] + dx / e * 1.04; z = this.pz[j] + dz / e * 1.04 } }
      this.px[i] = x; this.pz[i] = z
      if (s === P.lit) { lit = true; if ((this.pt[i] -= dt) <= 0) this.explode(i) }
    }
    return lit
  }
  /** Rolling into things: puddings roll on ahead, crates are in the way until you're big enough, and what was in them sticks to the ball. */
  private meetProps(b: number) {
    for (let i = 0; i < this.pn; i++) {
      const s = this.ps[i]; if (s === P.gone || this.prise[i] > 0) continue
      const dx = this.px[i] - this.bx[b], dz = this.pz[i] - this.bz[b], d = Math.hypot(dx, dz) || .01, r = this.br[b], nx = dx / d, nz = dz / d
      if (s === P.item) { if (d < r + .55) { this.bpow[b] = this.pw[i]; this.ps[i] = P.gone; this.pt[i] = C.crate.back; this.ev(EV.power, this.px[i], this.pz[i], this.pw[i], b) } continue }
      const gap = r * .9 + (this.pk[i] ? C.crate.r : C.pud.r); if (d > gap) continue
      if (this.pk[i] === 0) { const v = Math.max(0, this.bvx[b] * nx + this.bvz[b] * nz) * 1.12; if (this.pvx[i] * nx + this.pvz[i] * nz < v) { if (v > 2 && Math.hypot(this.pvx[i], this.pvz[i]) < .5) this.ev(EV.nudge, this.px[i], this.pz[i]); this.pvx[i] = nx * v; this.pvz[i] = nz * v } this.px[i] = this.bx[b] + nx * gap; this.pz[i] = this.bz[b] + nz * gap }
      else if (r >= C.crate.smash) { this.open(i); this.brake = Math.min(this.brake, .55) }
      else { this.bx[b] = this.px[i] - nx * gap; this.bz[b] = this.pz[i] - nz * gap; this.keepIn(b) }
    }
  }
  private throwAtProps(b: number) {
    for (let i = 0; i < this.pn && this.bE[b] > 0; i++) {
      if (this.ps[i] !== P.there || this.prise[i] > 0) continue
      const dx = this.px[i] - this.bx[b], dz = this.pz[i] - this.bz[b], d = Math.hypot(dx, dz) || .01, r = this.br[b]; if (d > r + .5) continue
      if (this.pk[i]) { this.open(i); this.bE[b] -= 1.5 }
      else if (r >= C.pud.light) { this.light(i, b); this.bE[b] -= 1.5; this.pvx[i] = this.bvx[b] * .25; this.pvz[i] = this.bvz[b] * .25 }
      else { const v = Math.hypot(this.bvx[b], this.bvz[b]) * .55; this.pvx[i] = dx / d * v; this.pvz[i] = dz / d * v; this.bE[b] = 0; this.ev(EV.nudge, this.px[i], this.pz[i]) } // too light to set it off, but it rolls
    }
  }
  /** Three for one: the throw leaves as a fan. */
  private fan(b: number) {
    const x = this.bvx[b], z = this.bvz[b]; this.br[b] = Math.max(C.ball.start, this.br[b] * C.power.fanR); this.bE[b] = Math.max(1, this.bE[b] * C.power.fanE)
    let kin = 3
    for (const a of [-C.power.fan, C.power.fan]) {
      const q = this.free(); kin--; if (q < 0) continue
      for (const l of [this.bx, this.bz, this.bpx, this.bpz, this.br, this.bE]) l[q] = l[b]
      this.bs[q] = B.thrown; this.bt[q] = this.bcool[q] = 0; this.bcount[q] = this.bplus[q] = 0; this.bbank[q] = this.bbank[b]; this.bhit[q] = 0; this.bsplit[q] = this.bsplit[b]; this.bpow[q] = 2
      for (const l of [this.bcargo, this.btoys, this.bsleds, this.bbaub]) { l[q] = Math.floor(l[b] / (kin + 1)); l[b] -= l[q] }
      const c = Math.cos(a), s = Math.sin(a); this.bvx[q] = x * c - z * s; this.bvz[q] = x * s + z * c; this.ev(EV.split, this.bx[b], this.bz[b], q, b); this.call(q)
    }
    this.call(b)
  }
  private score(b: number) {
    this.bs[b] = B.free
    const c = this.bcount[b]
    if (!c) return
    this.recalled += c + this.bplus[b]; if (c >= 6) this.good++
    this.ev(EV.score, this.bx[b], this.bz[b], c, b)
  }

  // ---------- the horde
  private moveEnemies(dt: number) {
    const hurry = 1 + C.hurry * Math.min(1, this.t / 90), h = this.h
    for (let i = this.n - 1; i >= 0; i--) {
      this.epx[i] = this.ex[i]; this.epz[i] = this.ez[i]; this.epy[i] = this.ey[i]
      if (this.erise[i] > 0) { this.erise[i] -= dt; continue }
      if (this.es[i] === S.fuse) {
        if ((this.et[i] -= dt) > 0) continue
        const src = this.esrc[i], x = this.ex[i], z = this.ez[i]
        this.knock(i, this.evx[i], this.evz[i], src) // flies, then takes the neighbours with it
        this.ev(EV.boom, x, z, C.toyBoom, src); this.blast(x, z, C.toyBoom, src, 8)
        continue
      }
      const d0 = Math.hypot(this.ex[i], this.ez[i]) || .01, ux = this.ex[i] / d0, uz = this.ez[i] / d0 // outwards
      if (this.es[i] === S.fly) {
        this.et[i] += dt; this.evy[i] -= 17 * dt
        this.ex[i] += this.evx[i] * dt; this.ez[i] += this.evz[i] * dt; this.ey[i] += this.evy[i] * dt
        if (this.ey[i] < 0) { this.ey[i] = 0; this.evy[i] *= -.45; this.evx[i] *= .6; this.evz[i] *= .6 }
        const vn = this.evx[i] * ux + this.evz[i] * uz; if (d0 > C.R - .3 && vn > 0) { this.evx[i] -= ux * vn * 1.6; this.evz[i] -= uz * vn * 1.6 } // off the glass
        if (this.et[i] > 1.25) { this.remove(i); continue }
        const v = Math.hypot(this.evx[i], this.evz[i])
        if (v > 4.5 && this.ey[i] < 1.3) for (let j = 0; j < this.n; j++) { // pins knock pins
          if (this.es[j] !== S.walk || this.ek[j] === K.brute || this.ek[j] === K.boss || this.erise[j] > 0) continue
          const dx = this.ex[j] - this.ex[i], dz = this.ez[j] - this.ez[i]
          if (dx * dx + dz * dz > C.pin.hitR * C.pin.hitR) continue
          const c = C.pin.carry, q = (this.rand() - .5) * 2 * C.pin.spread
          this.knock(j, (this.evx[i] - this.evz[i] * q) * c, (this.evz[i] + this.evx[i] * q) * c, this.esrc[i])
          this.evx[i] *= .6; this.evz[i] *= .6
          break
        }
        continue
      }
      this.ekick[i] = Math.max(0, this.ekick[i] - 9 * dt)
      if (this.estun[i] > 0) { this.estun[i] -= dt; continue }
      const k = this.ek[i]
      if (k === K.boss) { this.bossMove(i, d0, ux, uz, dt); continue }
      const out = this.egift[i] > 0, wait = !out && d0 < C.tree.reach - .1
      let v = wait ? 0 : this.espd[i] * hurry * (out ? -C.run * (k === K.sled ? .6 : 1) : 1) // towards the tree
      v -= this.ekick[i]
      let vx = -ux * v, vz = -uz * v
      if (this.st.tilt) { vx += this.tx * C.tilt.walk; vz += this.tz * C.tilt.walk }
      if (this.hold && k !== K.brute && k !== K.sled && this.br[h] > .8) { // they can see what happened to the others
        const dx = this.ex[i] - this.bx[h], dz = this.ez[i] - this.bz[h], d = Math.hypot(dx, dz)
        if (d < this.br[h] + 1.4) { vx += dx / (d || 1) * .9; vz += dz / (d || 1) * .9 }
      }
      let x = this.ex[i] + vx * dt, z = this.ez[i] + vz * dt; const d = Math.hypot(x, z) || .01
      if (out && d > C.R - .4) { this.gone += this.egift[i]; this.ev(EV.lost, x, z, this.egift[i]); this.egift[i] = 0; this.remove(i); continue }
      if (wait) { const a = (this.eid[i] & 1 ? .5 : -.5) * dt, c = Math.cos(a), s = Math.sin(a), o = x; x = x * c - z * s; z = o * s + z * c } // no room: they shuffle round the tree
      for (let p = 0; p < this.pn; p++) if (this.ps[p] === P.there || this.ps[p] === P.lit) { const dx = x - this.px[p], dz = z - this.pz[p], e = Math.hypot(dx, dz) || .01; if (e < .8) { const t = (this.eid[i] & 1 ? 1 : -1) * .02; x = this.px[p] + dx / e * .8 + dz / e * t; z = this.pz[p] + dz / e * .8 - dx / e * t } }
      const q = d > C.R - .4 ? (C.R - .4) / d : d < C.tree.r + .35 ? (C.tree.r + .35) / d : 1; x *= q; z *= q
      this.ex[i] = x; this.ez[i] = z
      if (!out && d < C.tree.reach && this.gifts > 0 && this.queue <= 0 && !this.stress) { this.queue = this.st.queue; const g = this.egift[i] = Math.min(this.gifts, C.kinds[k][4]); this.gifts -= g; this.estun[i] = .35; this.ev(EV.grab, x, z, g, i) }
    }
  }
  /** Circles the tree, eats a present now and then, and gives anyone nearby a performance review. */
  private bossMove(i: number, d0: number, ux: number, uz: number, dt: number) {
    const v = this.espd[i], want = C.boss.orbit
    const inn = Math.max(-1, Math.min(1, d0 - want)), sx = -ux * inn + uz * (1 - Math.abs(inn)), sz = -uz * inn - ux * (1 - Math.abs(inn)), m = Math.hypot(sx, sz) || 1
    if (this.reviewT <= 0) { this.ex[i] += sx / m * v * dt; this.ez[i] += sz / m * v * dt }
    if (this.reviewT > 0) {
      if ((this.reviewT -= dt) <= 0) {
        this.ev(EV.stomp, this.rx, this.rz, C.boss.zone); const b = this.h
        if (Math.hypot(this.bx[b] - this.rx, this.bz[b] - this.rz) < C.boss.zone + this.br[b] * .4) { const n = this.spillHeld(b, 6); this.fewer(b, 999); this.br[b] = Math.max(C.ball.start, this.br[b] * .6); this.brake = .1; this.heldT = this.tickT = 0; this.ev(EV.bonk, this.bx[b], this.bz[b], this.br[b], n) }
      }
    } else if ((this.reviewIn -= dt) <= 0) { this.reviewIn = C.boss.review; this.reviewT = C.boss.warn; this.rx = this.bx[this.h]; this.rz = this.bz[this.h]; this.ev(EV.review, this.rx, this.rz, C.boss.zone) }
    if (d0 < want + .4 && (this.grabT -= dt) <= 0) { this.grabT = C.boss.grab; if (this.gifts > 0) { this.gifts--; this.gone++; this.ev(EV.lost, this.ex[i], this.ez[i], 1, 1) } }
  }
  // ---------- saving
  private static NUMS = ['stage', 'gear', 't', 'gifts', 'gone', 'recalled', 'best', 'throws', 'good', 'chain', 'chainT', 'chainAge', 'shakes', 'queue', 'h', 'dirX', 'dirZ', 'brake', 'heldT', 'tickT', 'bonkT', 'leakT', 'n', 'rng', 'id', 'si', 'packT', 'packA', 'sledT', 'bruteT', 'manT', 'tx', 'tz', 'wx', 'wz', 'tiltT', 'rx', 'rz', 'reviewT', 'reviewIn', 'grabT', 'pn'] as const
  private static BALLS = ['bs', 'bx', 'bz', 'bvx', 'bvz', 'br', 'bE', 'bt', 'bcool', 'bcargo', 'btoys', 'bsleds', 'bbaub', 'bcount', 'bsplit', 'bpow', 'bhit', 'bbank', 'bplus'] as const
  private static PROPS = ['pk', 'ps', 'px', 'pz', 'pvx', 'pvz', 'pt', 'pw', 'psrc', 'prise'] as const
  private static FOES = ['ex', 'ez', 'ey', 'evx', 'evy', 'evz', 'et', 'estun', 'ehp', 'ekick', 'espd', 'erise', 'ek', 'es', 'esrc', 'eid', 'egift'] as const
  save(): object {
    const me = this as any, r = (a: ArrayLike<number>, n: number) => Array.from({ length: n }, (_, i) => Math.round(a[i] * 1e5) / 1e5), o: any = { snow: '', called: this.called.map(c => [...c]) }
    for (const k of Sim.NUMS) o[k] = me[k]
    for (const k of Sim.BALLS) o[k] = r(me[k], N)
    for (const k of Sim.FOES) o[k] = r(me[k], this.n)
    for (const k of Sim.PROPS) o[k] = r(me[k], M)
    for (let i = 0; i < this.snow.length; i++) o.snow += Math.floor(this.snow[i] * 9.99)
    return o
  }
  /** Rebuilds a saved run, or returns null if anything about it looks wrong. */
  static load(o: any): Sim | null {
    try {
      const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x), whole = (x: number, lo: number, hi: number) => Number.isInteger(x) && x >= lo && x <= hi
      if (!Sim.NUMS.every(k => num(o[k])) || !whole(o.stage, 0, STAGES.length - 1) || !whole(o.gear, 0, GEAR.length - 1)) return null
      const s = new Sim(1, o.stage, o.gear), me = s as any
      if (!whole(o.n, 0, E) || !whole(o.h, 0, N - 1) || !whole(o.si, 0, s.snow.length - 1) || !whole(o.gifts, 0, s.st.gifts) || !whole(o.gone, 0, s.st.gifts - 1)) return null
      if (!Array.isArray(o.called) && !s.st.boss && o.recalled >= s.st.quota) o.recalled = s.st.quota - 1 // saved before called shots, when this stage asked for more: one more throw wins it
      if (o.t < 0 || o.t > 3600 || o.recalled < 0 || !s.st.boss && o.recalled >= s.st.quota || o.best < 0 || Math.abs(Math.hypot(o.dirX, o.dirZ) - 1) > .01 || Math.hypot(o.tx, o.tz) > 1.1 || Math.hypot(o.wx, o.wz) > 1.1) return null
      const good = (a: any, n: number) => Array.isArray(a) && a.length === n && a.every(x => num(x) && Math.abs(x) < 1e7)
      if (!Sim.BALLS.every(k => good(o[k], N)) || !Sim.FOES.every(k => good(o[k], o.n)) || !Sim.PROPS.every(k => good(o[k], M)) || o.pn !== s.pn) return null
      for (let i = 0; i < M; i++) if (o.pk[i] !== s.pk[i] || !whole(o.ps[i], 0, 3) || !whole(o.pw[i], 0, 3) || !whole(o.psrc[i], -1, N - 1) || Math.abs(o.px[i]) > 9 || Math.abs(o.pz[i]) > 9) return null
      if (typeof o.snow !== 'string' || o.snow.length !== s.snow.length || /[^0-9]/.test(o.snow)) return null
      for (let b = 0; b < N; b++) if (!whole(o.bs[b], 0, 3) || (o.bs[b] === B.held) !== (b === o.h) || o.bs[b] && !(o.br[b] > 0 && o.br[b] <= C.ball.maxR + .01) || !whole(o.bcargo[b], 0, 999) || !whole(o.bpow[b], 0, 3) || !whole(o.bbank[b], 0, 9) || !whole(o.bplus[b], 0, 9999)) return null
      let out = 0
      for (let i = 0; i < o.n; i++) { out += o.egift[i]; if (!whole(o.ek[i], 0, K.boss) || !whole(o.es[i], 0, 2) || !whole(o.esrc[i], -1, N - 1) || !whole(o.egift[i], 0, 2) || Math.abs(o.ex[i]) > 30 || Math.abs(o.ez[i]) > 30) return null }
      if (out + o.gifts + o.gone !== s.st.gifts || s.st.boss && !o.ek.includes(K.boss)) return null // every present is somewhere
      for (const k of Sim.NUMS) me[k] = o[k]
      for (const k of [...Sim.BALLS, ...Sim.FOES, ...Sim.PROPS]) me[k].set(o[k])
      s.bpx.set(s.bx); s.bpz.set(s.bz); s.epx.set(s.ex); s.epz.set(s.ez); s.epy.set(s.ey)
      for (let i = 0; i < s.snow.length; i++) s.snow[i] = s.mask[i] * Number(o.snow[i]) / 9
      if (Array.isArray(o.called)) for (let b = 0; b < N; b++) if (Array.isArray(o.called[b])) s.called[b] = new Set(o.called[b].filter(num).slice(0, E))
      s.wasFull = s.full(); s.wantX = s.dirX; s.wantZ = s.dirZ
      return s
    } catch { return null }
  }
  private remove(i: number) { const l = --this.n; if (i !== l) for (let a = 0; a < this.arrs.length; a++) this.arrs[a][i] = this.arrs[a][l] }
}
