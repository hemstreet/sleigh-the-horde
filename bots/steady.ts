// A second, independent player, written by a reviewer who distrusted the first. It steers all the time with a wobble, like a thumb does,
// but sees where things were 0.35 to 0.7 s ago, needs as long again before it does anything about a new target or a new cue, keeps one
// target in mind and never works out a bounce or a blast in advance. The mindless plans use the same hands.
import { CONFIG, KIND } from '../src/config.ts';
import { BALL, PROP, FOE, type Sim } from '../src/sim.ts';
/** human aims at one thing at a time. vacuum rolls at whatever is nearest and lets go when the ring is full, aiming at nothing. guard
 *  circles the tree and does the same. guardaim circles, then aims. tiny, full: one size, aimed. catch: throws at the glass in front of it, chases its own ball, catches it and throws again, never aiming at anybody. random: wanders and lets go now and then. */
export type Plan = 'human' | 'catch' | 'vacuum' | 'guard' | 'guardaim' | 'tiny' | 'full' | 'random';
interface Seen {
  id: number;
  x: number;
  z: number;
  k: number;
  g: number;
  up: boolean;
}
export class Steady {
  plan: Plan;
  private r: number;
  private hist: { t: number; l: Seen[] }[] = [];
  private wob = 0;
  private tgt = -1;
  private until = 0;
  private think = 0;
  private lift = -1;
  private lag = 0.5;
  private x = 0;
  private z = -1;
  private ra = 0;
  private rh = 2;
  private since = 0;
  private slow: number;

  constructor(plan: Plan, seed: number, slow = 1) {
    this.plan = plan;
    this.r = seed * 6007 + 17;
    this.slow = slow;
  }

  private rand() {
    this.r = (this.r * 48271) % 2147483647;
    return this.r / 2147483647;
  }

  act(s: Sim) {
    const b = s.heldBall;
    const X = s.ballX[b];
    const Z = s.ballZ[b];
    const r = s.ballRadius[b];
    const m = Math.hypot(X, Z) || 1;

    if (!this.hist.length || s.time - this.hist[this.hist.length - 1].t > 0.095) {
      const l: Seen[] = [];

      for (let i = 0; i < s.foeCount; i++) {
        if (s.foeState[i] === FOE.walk) {
          l.push({
            id: s.foeId[i],
            x: s.foeX[i],
            z: s.foeZ[i],
            k: s.foeKind[i],
            g: s.foeGift[i],
            up: s.foeRise[i] <= 0.3,
          });
        }
      }

      this.hist.push({ t: s.time, l });

      if (this.hist.length > 12) {
        this.hist.shift();
      }
    }

    const wait = () => (0.35 + this.rand() * 0.35) * this.slow;
    const near = (a: Seen[], f: (o: Seen) => number) =>
      a.reduce<Seen | null>((p, o) => (!p || f(o) < f(p) ? o : p), null);

    if (this.lift >= 0 && s.time >= this.lift) {
      this.lift = -1;
      s.release(s.wantX, s.wantZ);
      this.since = s.time + 0.1 + this.rand() * 0.15;
      this.tgt = -1;
      this.think = s.time + wait();
      return;
    }

    if (!s.hold) {
      if (s.time < this.since) {
        return;
      }

      s.hold = true;
      this.since = s.time;
      this.ra = this.rand() * 6.28;
      this.rh = 0.7 + this.rand() * 3.5;
    }

    this.wob += (-this.wob * 2.5) / 60 + (this.rand() - 0.5) * 0.13 * this.slow; // about 10 degrees
    let see = this.hist[0];

    for (const h of this.hist) {
      if (h.t <= s.time - this.lag) {
        see = h;
      }
    }

    const L = see.l;
    const ripe = s.gripUsed();
    const hot = s.ballBoxes[b] > 0 && s.boxTimer > s.tickMax() - 1.6;

    const go = (d = 0.12 + this.rand() * 0.13) => {
      if (this.lift < 0) {
        this.lift = s.time + d;
      }
    };

    const steer = (dx: number, dz: number) => {
      const was = Math.atan2(this.x, this.z);
      const d = Math.atan2(dx, dz) + this.wob - was;
      const n = was + Math.atan2(Math.sin(d), Math.cos(d)) * 0.16;
      s.wantX = this.x = Math.sin(n);
      s.wantZ = this.z = Math.cos(n);
    };

    const orbit = (q: number) => {
      const k = (q - m) * 0.6;
      steer(Z / m + (X / m) * k, -X / m + (Z / m) * k);
    };

    const p = this.plan;

    if (p === 'random') {
      this.ra += 0.02;
      steer(Math.sin(this.ra), Math.cos(this.ra));

      if (s.time - this.since > this.rh) {
        go();
      }

      return;
    }

    if (p === 'catch') {
      let q = -1;

      for (let i = 0; i < CONFIG.max.balls; i++) {
        if (
          s.ballState[i] === BALL.thrown &&
          i !== b &&
          (q < 0 || s.ballRadius[i] > s.ballRadius[q])
        ) {
          q = i;
        }
      }

      if (s.ballBounces[b]) {
        steer(X / m, Z / m);
        go(wait());
        return;
      } // got it: back at the glass it goes

      if (q >= 0) {
        steer(s.ballX[q] - X, s.ballZ[q] - Z);
        return;
      }

      if (r > 1.05) {
        steer(X / m, Z / m);

        if ((s.dirX * X + s.dirZ * Z) / m > 0.8) {
          go(wait());
        }

        return;
      }

      orbit(4);
      return;
    }

    if (p === 'guard') {
      orbit(2.5);

      if (ripe > 0.8 || hot) {
        go(wait());
      }

      return;
    }

    const dist = (o: Seen) => Math.hypot(o.x - X, o.z - Z);
    const can = (o: Seen) => o.k !== KIND.boss && r > s.foeSize(o.k) * CONFIG.fits;
    const crowd = (x: number, z: number) =>
      L.filter((q) => q.k !== KIND.brute && Math.hypot(q.x - x, q.z - z) < 1.5).length;
    const boss = s.rules.boss ? (L.find((q) => q.k === KIND.boss) ?? null) : null;
    const thief = L.some((q) => q.g > 0);
    const ready =
      p === 'tiny'
        ? r > 0.5
        : p === 'full'
          ? r >= CONFIG.ball.maxR - 0.01
          : p === 'guardaim'
            ? ripe > 0.5
            : r > 1.45 || ripe > 0.75 || hot;
    const armed = !!boss && s.ballBoxes[b] > 0;
    let o = L.find((q) => q.id === this.tgt) ?? null;

    if (s.time > this.until) {
      o = null;
    }

    let aim = false;

    const pick = (q: Seen | null, secs: number) => {
      if (q && q.id !== this.tgt) {
        this.tgt = q.id;
        this.until = s.time + secs;
        this.think = s.time + wait();
        this.lag = wait();
      } else if (q) {
        this.until = s.time + secs;
      }

      return q;
    };

    if (p === 'vacuum') {
      o ??= pick(
        near(
          L.filter((q) => q.up && can(q)),
          dist,
        ),
        1.4,
      );

      if (ripe > 0.8 || hot) {
        go(wait());
      }
    } else if (p === 'human' && armed && s.boxTimer > 0.8) {
      o = this.tgt === boss!.id ? boss : pick(boss, 9);
      aim = true;
    } else if (p === 'human' && thief && r > 1 && !armed) {
      if (!o?.g) {
        o = pick(
          near(
            L.filter((q) => q.g > 0),
            dist,
          ),
          1.6,
        );
      }

      aim = true;
    } else if (ready) {
      if (!o || o === boss) {
        o = pick(
          near(
            L.filter((q) => q.up && q.k !== KIND.boss),
            (q) => dist(q) - crowd(q.x, q.z) * 1.2,
          ),
          1.4,
        );
      }

      aim = true;
    } else if (p === 'guardaim') {
      orbit(2.5);
      return;
    } else {
      o ??= pick(
        near(
          L.filter((q) => q.up && can(q)),
          (q) => dist(q) - (boss && q.k === KIND.toy ? 4 : 0) - (q.k === KIND.snowman ? 2 : 0),
        ),
        1.4,
      );
    }

    // a pudding with a crowd round it, far enough away, is a better thing to aim at. Something left out of a crate is worth a detour.
    let tx = o ? o.x : 0;
    let tz = o ? o.z : 0;

    if (p === 'human') {
      for (let i = 0; i < s.propCount; i++) {
        const d = Math.hypot(s.propX[i] - X, s.propZ[i] - Z);

        if (
          aim &&
          !thief &&
          !armed &&
          r > CONFIG.pud.light + 0.05 &&
          s.propState[i] === PROP.there &&
          !s.propKind[i] &&
          d > 3 &&
          crowd(s.propX[i], s.propZ[i]) >= 4
        ) {
          tx = s.propX[i];
          tz = s.propZ[i];
          o ??= L[0] ?? null;
        }

        if (!aim && s.propState[i] === PROP.item && d < 3 && !s.ballPower[b]) {
          tx = s.propX[i];
          tz = s.propZ[i];
          o ??= L[0] ?? null;
        }
      }
    }

    if (!o) {
      orbit(4);
      return;
    }

    if (s.time < this.think) {
      steer(s.dirX, s.dirZ);
      return;
    } // still making up its mind

    let dx = tx - X;
    let dz = tz - Z;
    const D = Math.hypot(dx, dz) || 1;
    const along = (dx * -X + dz * -Z) / D;
    const px = X + (dx / D) * along;
    const pz = Z + (dz / D) * along;

    if (along > 0 && along < D && Math.hypot(px, pz) < 1.4) {
      const k = dx * Z - dz * X > 0 ? 1 : -1;
      dx = (Z / m) * k - (X / m) * 0.2;
      dz = (-X / m) * k - (Z / m) * 0.2;
      aim = false;
    } // round the tree

    if (!aim) {
      for (const q of L) {
        if (!can(q) && dist(q) < r + s.foeSize(q.k) + 1.1) {
          const ax = X - q.x;
          const az = Z - q.z;
          dx = ax * 0.4 + az;
          dz = az * 0.4 - ax;
        }
      }
    }

    steer(dx, dz);

    if (
      (aim &&
        Math.acos(Math.min(1, ((tx - X) * s.dirX + (tz - Z) * s.dirZ) / D)) <
          Math.max(0.13, Math.min(0.5, (r + 0.3) / D))) ||
      (p !== 'vacuum' && (ripe > 1.1 || (hot && s.boxTimer > s.tickMax() - 0.7)))
    ) {
      go();
    }
  }
}
