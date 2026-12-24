// Players for the checks, the title and the trailer. Every one goes through the same human limits: it looks, and what it decided
// happens 0.35 to 0.7 s later, with imprecise aim. Between decisions the thumb stays where it was.
import { CONFIG, KIND } from './config.ts';
import { PROP, FOE, Sim, type Mover } from './sim.ts';

/** The trailer: a real run, joined part-way through. Seed and moments were picked by tools/find-demo.ts. */
export const DEMO = { seed: 4, stage: 4, from: 54.27, secs: 20, haul: 124 };
/** mixed plays properly. The rest are one-trick plans: same hands, one fixed rule for letting go. */
export type Style =
  'mixed' | 'tiny' | 'full' | 'hoard' | 'idle' | 'orbit' | `size${number}` | `timer${number}`;
const AIMS = 24;
export class Bot {
  style: Style;
  private due = -1;
  private plan = { x: 0, z: -1, go: false };
  private rng: number;
  private num: number;
  private kind: string;
  private o: Mover = { x: 0, z: 0, vx: 0, vz: 0 };
  private heldFor = 0;
  private sharp: number;

  constructor(style: Style, seed = 1, sharp = 1) {
    this.style = style;
    this.rng = seed * 7919 + 13;
    this.kind = style.replace(/[\d.]+$/, '');
    this.num = Number(style.match(/[\d.]+$/)?.[0] ?? 0);
    this.sharp = sharp;
  }

  private rand() {
    this.rng = (this.rng * 48271) % 2147483647;
    return this.rng / 2147483647;
  }

  private gauss() {
    return (this.rand() + this.rand() + this.rand() - 1.5) * 1.15;
  } // spread of about 0.57

  act(s: Sim) {
    if (this.kind === 'idle') {
      return;
    }

    this.heldFor = s.hold ? this.heldFor + CONFIG.step : 0;

    if (this.due >= 0 && s.time < this.due) {
      return;
    }

    if (this.due >= 0) {
      const p = this.plan;

      if (p.go && s.hold) {
        s.release(s.wantX, s.wantZ);
      } else {
        s.hold = true;
        const a = Math.atan2(p.x, p.z) + this.gauss() * 0.3 * this.sharp;
        s.wantX = Math.sin(a);
        s.wantZ = Math.cos(a);
      }
    }

    const wait = (0.35 + this.rand() * 0.35) * this.sharp;
    this.due = s.time + wait;
    this.look(s, wait);
  }

  /** What a throw from here would do: knocked over (as far as its strength lasts), whether it frees a present, whether it reaches the boss. */
  private guess(s: Sim, x: number, z: number, dx: number, dz: number, late: number) {
    const b = s.heldBall;
    const r = s.ballRadius[b];
    const o = this.o;
    const v = s.launchSpeed(b);
    o.x = x;
    o.z = z;
    o.vx = dx * v;
    o.vz = dz * v;
    let hits = 0;
    let thief = 0;
    let boss = 0;
    let e = s.throwEnergy(b);
    let brute = 0;
    let bang = 0;
    let lit = 0;
    const seen = this.seen;
    seen.length = 0;

    for (let t = 0; t < s.rollTime(b) && e > 0; t += 0.06) {
      if (s.roll(o, r, 0.06) === 3) {
        break;
      } // too small to bounce

      if (r >= CONFIG.pud.light) {
        for (let i = 0; i < s.propCount; i++) {
          if (
            !((lit >> i) & 1) &&
            s.propState[i] === PROP.there &&
            Math.hypot(s.propX[i] - o.x, s.propZ[i] - o.z) < r + 0.4
          ) {
            // what goes off with it
            lit |= 1 << i;
            e -= 1.5;

            if (s.propKind[i]) {
              continue;
            }

            for (let j = 0; j < s.foeCount; j++) {
              if (
                s.foeState[j] === FOE.walk &&
                Math.hypot(s.foeX[j] - s.propX[i], s.foeZ[j] - s.propZ[i]) < CONFIG.pud.blast
              ) {
                bang += 0.8;

                if (s.foeKind[j] === KIND.boss) {
                  boss = 1;
                }

                if (s.foeGift[j]) {
                  thief++;
                }
              }
            }

            if (Math.hypot(x - s.propX[i], z - s.propZ[i]) < CONFIG.pud.blast + 0.4) {
              bang -= 4;
            }
          }
        }
      }

      for (let i = 0; i < s.foeCount && e > 0; i++) {
        if (s.foeState[i] === FOE.fly || s.foeRise[i] > late + t) {
          continue;
        }

        const out = s.foeGift[i] ? 1 : 0;
        const d = Math.hypot(s.foeX[i], s.foeZ[i]) || 1;
        const k = s.foeKind[i];
        const walk =
          k > 2 && k !== KIND.bauble
            ? 0
            : (s.foeSpeed[i] * (out ? CONFIG.run : -1) * (late + t)) / d;

        if (
          Math.hypot(s.foeX[i] * (1 + walk) - o.x, s.foeZ[i] * (1 + walk) - o.z) >
            r + s.foeSize(k) * 0.6 ||
          seen.includes(i)
        ) {
          continue;
        }

        seen.push(i);

        if (k === KIND.boss) {
          boss = 1;
          e = 0;
          break;
        }

        if (k === KIND.brute) {
          brute = Math.min(1, e / CONFIG.kinds[k][3]) * 5;
          e -= s.foeHealth[i];
        } else {
          e -= CONFIG.kinds[k][3];
          hits++;
        }

        if (out) {
          thief++;
        }
      }
    }

    return { hits: hits + brute + Math.max(0, bang), thief, boss };
  }

  private w = [1, 13, 5, 0.9, 0.65, 1.2, 1.5]; // throw at a thief above this size (1 m is what it takes to bounce); for this many; with this many in the way; or when this ripe. Aim from this ripe, or this size
  private seen: number[] = [];

  private look(s: Sim, late: number) {
    const b = s.heldBall;
    const p = this.plan;
    const r = s.ballRadius[b];
    const x = s.ballX[b] + s.ballVelX[b] * late * 0.9;
    const z = s.ballZ[b] + s.ballVelZ[b] * late * 0.9;
    const cargo = s.ballPassengers[b];
    const armed = s.rules.boss && s.ballBoxes[b] > 0;
    p.go = false;

    if (!s.hold) {
      this.seek(s, x, z, r);
      return;
    }

    const now = this.guess(s, x, z, s.wantX, s.wantZ, late);
    const ripe = s.gripUsed();
    const hot = s.ballBoxes[b] > 0 && s.boxTimer > s.tickMax() - 1.5;
    const kind = this.kind;
    let aim = false;

    if (kind === 'mixed') {
      p.go = !!(armed
        ? (now.boss && (s.ballBoxes[b] > 1 || s.boxTimer > this.w[6])) || hot
        : (hot && cargo > 0) ||
          (now.thief && r > this.w[0]) ||
          (cargo + now.hits >= this.w[1] && now.hits >= this.w[2]) ||
          (ripe > this.w[3] && now.hits >= 2) ||
          ripe > 1.15);
      aim =
        (armed && (s.ballBoxes[b] > 1 || s.boxTimer > this.w[6] - 0.6)) ||
        ripe > this.w[4] ||
        r > this.w[5];
    } else if (kind === 'tiny') {
      p.go = r > 0.5 && now.hits + now.thief > 0;
    } else if (kind === 'full') {
      p.go = r >= CONFIG.ball.maxR - 0.01;
      aim = r > 1.6;
    } else if (kind === 'size') {
      p.go = r >= this.num;
      aim = r > this.num - 0.15;
    } else if (kind === 'timer') {
      p.go = this.heldFor >= this.num - 0.3;
      aim = this.heldFor > this.num - 1.2;
    } else if (kind === 'orbit') {
      p.go = this.heldFor > 3.2;
      const d = Math.hypot(x, z) || 1;
      const k = (3.1 - d) * 0.5;
      p.x = z / d + (x / d) * k;
      p.z = -x / d + (z / d) * k;
      return;
    }

    if (p.go) {
      return;
    }

    // a runner in reach is worth turning for
    let best = 0;

    if (kind !== 'hoard') {
      for (let a = 0; a < AIMS; a++) {
        const q = (a / AIMS) * 6.2832;
        const dx = Math.sin(q);
        const dz = Math.cos(q);
        const turn = 1 - (dx * s.dirX + dz * s.dirZ);
        const g = this.guess(s, x, z, dx, dz, late + 0.3);
        const v = (armed ? g.boss * 20 : 0) + g.thief * 5 + (aim ? g.hits : 0) - turn * 1.2;

        if ((g.thief || aim) && v > best) {
          best = v;
          p.x = dx;
          p.z = dz;
        }
      }
    }

    if (best <= 0) {
      this.seek(s, x, z, r);
    }
  }

  /** Rolling: towards the nearest thing it can swallow, past what it can't, over fresh snow. */
  private seek(s: Sim, x: number, z: number, r: number) {
    let best = -1e9;
    let bx = 0;
    let bz = 0;

    for (let a = 0; a < AIMS; a++) {
      const q = (a / AIMS) * 6.2832;
      const dx = Math.sin(q);
      const dz = Math.cos(q);
      let v = (dx * s.dirX + dz * s.dirZ) * 1.1;

      for (let d = 0.8; d <= 3.2; d += 0.8) {
        const X = x + dx * d;
        const Z = z + dz * d;
        const h = Math.hypot(X, Z);

        if (h > CONFIG.R - r * 0.7 || h < CONFIG.tree.r + r * 0.7) {
          v -= 1.6;
          continue;
        }

        v += s.fresh(X, Z) * (r < 1 ? 0.5 : 0.2);

        for (let i = 0; i < s.propCount; i++) {
          const e = Math.hypot(s.propX[i] - X, s.propZ[i] - Z);
          const k = s.propState[i];

          if (k === PROP.item && e < r + 0.7) {
            v += 2 / (0.6 + d * 0.5);
          } else if (k === PROP.lit && e < 2.6) {
            v -= 3;
          } else if (k === PROP.there && s.propKind[i] && r < CONFIG.crate.smash && e < r + 0.6) {
            v -= 1;
          }
        }

        for (let i = 0; i < s.foeCount; i++) {
          if (s.foeState[i] === FOE.fly) {
            continue;
          }

          const e = Math.hypot(s.foeX[i] - X, s.foeZ[i] - Z);
          const k = s.foeKind[i];
          const eat = s.canSwallow(s.heldBall, k);

          if (e > r + s.foeSize(k) + 0.5) {
            continue;
          }

          v += !eat
            ? -3 / d
            : s.foeRise[i] > 0.4
              ? 0
              : (k === KIND.snowman
                  ? 3
                  : s.foeGift[i]
                    ? 3
                    : k === KIND.toy && s.rules.boss
                      ? 5
                      : 0.55) /
                (0.6 + d * 0.5);
        }
      }

      if (v > best) {
        best = v;
        bx = dx;
        bz = dz;
      }
    }

    this.plan.x = bx;
    this.plan.z = bz;
  }
}
