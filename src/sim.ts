// Rules only: no DOM, no Three.js, no Math.random. A round field inside a snow globe: they climb out at the rim, walk to the tree
// in the middle, take a present and run for the rim again.
import { CONFIG, GEAR, KIND, STAGES, type Stage } from './config.ts';
import { readShortNames, writeShortNames } from './save-names.ts';

export const EVENT = {
  gulp: 0,
  release: 1,
  knock: 2,
  boom: 3,
  burst: 4,
  bonk: 5,
  score: 6,
  grab: 7,
  clank: 8,
  end: 9,
  bank: 10,
  full: 11,
  leak: 12,
  lost: 13,
  back: 14,
  strike: 15,
  haul: 16,
  pop: 17,
  tilt: 18,
  review: 19,
  stomp: 20,
  hurt: 21,
  shake: 22,
  wriggle: 23,
  tick: 24,
  split: 25,
  jingle: 26,
  lit: 27,
  pud: 28,
  crate: 29,
  power: 30,
  singe: 31,
  nudge: 32,
  miss: 33,
  crowded: 34,
  splat: 35,
  caught: 36,
  land: 37,
} as const;
/** Added to the kind in a knock event when it was a called shot and paid extra. */
export const PAID = 16;
export const BALL = { free: 0, held: 1, thrown: 2, settling: 3 } as const;
/** Things that stand about: gone, standing, lit, or (for a crate) opened with something left on the snow. */
export const PROP = { gone: 0, there: 1, lit: 2, item: 3 } as const;
export const POWER = ['', 'Rocket', 'Three for one', 'Brandy'] as const;
export const FOE = { walk: 0, fly: 1, fuse: 2 } as const;
const floats = (n: number) => new Float32Array(n);
const MAX_FOES = CONFIG.max.enemies;
const MAX_BALLS = CONFIG.max.balls;
const MAX_PROPS = CONFIG.max.props;
export const SNOW = { cell: 0.25, w: 58, h: 58, x0: -7.25, z0: -7.25 };
export interface Mover {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

export class Sim {
  phase: 'play' | 'won' | 'lost' = 'play';
  stage: number;
  rules: Stage;
  gear: number;
  stress: boolean;
  seed: number;
  time = 0;
  recalled = 0;
  best = 0;
  throws = 0;
  good = 0; // good: throws that recalled 6 or more
  gifts: number;
  gone = 0; // presents under the tree, and lost for good (the rest are being carried)
  chain = 0;
  chainTimer = 0;
  chainAge = 0;
  shakes = 1;
  queue = 0; // queue: seconds until the next present can be taken
  // input: a wanted direction while the thumb is down
  hold = false;
  wantX = 0;
  wantZ = -1;
  // the held ball
  heldBall = 0;
  dirX = 0;
  dirZ = -1;
  brake = 1;
  heldTime = 0;
  boxTimer = 0;
  private bonkPause = 0;
  private wasFull = false;
  private nextEscapeIn = 0;
  private crowdedPause = 0;
  // balls
  ballState = new Uint8Array(MAX_BALLS);
  ballX = floats(MAX_BALLS);
  ballZ = floats(MAX_BALLS);
  ballPrevX = floats(MAX_BALLS);
  ballPrevZ = floats(MAX_BALLS);
  ballVelX = floats(MAX_BALLS);
  ballVelZ = floats(MAX_BALLS);
  ballRadius = floats(MAX_BALLS);
  ballEnergy = floats(MAX_BALLS);
  ballAge = floats(MAX_BALLS);
  ballBounceCooldown = floats(MAX_BALLS);
  ballPassengers = new Int32Array(MAX_BALLS);
  ballBoxes = new Int32Array(MAX_BALLS);
  ballSleds = new Int32Array(MAX_BALLS);
  ballBaubles = new Int32Array(MAX_BALLS);
  ballHits = new Int32Array(MAX_BALLS);
  ballHasSplit = new Uint8Array(MAX_BALLS);
  ballPower = new Uint8Array(MAX_BALLS);
  ballHasLanded = new Uint8Array(MAX_BALLS);
  ballBounces = new Uint8Array(MAX_BALLS);
  ballBonus = new Int32Array(MAX_BALLS); // ballBounces: clean bounces off the glass so far; ballBonus: what they were worth
  // puddings (kind 0) and crates (kind 1)
  propCount = 0;
  propKind = new Uint8Array(MAX_PROPS);
  propState = new Uint8Array(MAX_PROPS);
  propX = floats(MAX_PROPS);
  propZ = floats(MAX_PROPS);
  propVelX = floats(MAX_PROPS);
  propVelZ = floats(MAX_PROPS);
  propTimer = floats(MAX_PROPS);
  propPower = new Uint8Array(MAX_PROPS);
  propLitBy = new Int8Array(MAX_PROPS);
  propRise = floats(MAX_PROPS);
  // enemies
  foeCount = 0;
  foeX = floats(MAX_FOES);
  foeZ = floats(MAX_FOES);
  foeY = floats(MAX_FOES);
  foePrevX = floats(MAX_FOES);
  foePrevZ = floats(MAX_FOES);
  foePrevY = floats(MAX_FOES);
  foeVelX = floats(MAX_FOES);
  foeVelY = floats(MAX_FOES);
  foeVelZ = floats(MAX_FOES);
  foeTimer = floats(MAX_FOES);
  foeStun = floats(MAX_FOES);
  foeHealth = floats(MAX_FOES);
  foeShove = floats(MAX_FOES);
  foeSpeed = floats(MAX_FOES);
  foeRise = floats(MAX_FOES);
  foeKind = new Uint8Array(MAX_FOES);
  foeState = new Uint8Array(MAX_FOES);
  foeHitBy = new Int8Array(MAX_FOES);
  foeId = new Int32Array(MAX_FOES);
  foeGift = new Uint8Array(MAX_FOES);
  private foeLists = [
    this.foeX,
    this.foeZ,
    this.foeY,
    this.foePrevX,
    this.foePrevZ,
    this.foePrevY,
    this.foeVelX,
    this.foeVelY,
    this.foeVelZ,
    this.foeTimer,
    this.foeStun,
    this.foeHealth,
    this.foeShove,
    this.foeSpeed,
    this.foeRise,
    this.foeKind,
    this.foeState,
    this.foeHitBy,
    this.foeId,
    this.foeGift,
  ];
  // the slope, and the boss's red circle
  tiltX = 0;
  tiltZ = 0;
  tiltTargetX = 0;
  tiltTargetZ = 0;
  private nextTiltIn = 5;
  reviewX = 0;
  reviewZ = 0;
  reviewTimer = 0;
  private nextReviewIn = CONFIG.boss.review;
  private nextGrabIn = CONFIG.boss.grab;
  // fresh snow, 0 to 1. Ice and everything past the glass has none.
  snow = floats(SNOW.w * SNOW.h);
  private mask = new Uint8Array(SNOW.w * SNOW.h);
  private snowCursor = 0;
  eventCount = 0;
  eventType = new Uint8Array(CONFIG.max.events);
  eventX = floats(CONFIG.max.events);
  eventZ = floats(CONFIG.max.events);
  eventValue = floats(CONFIG.max.events);
  eventIndex = new Int32Array(CONFIG.max.events);
  private randomState: number;
  private nextId = 1;
  private nextPackIn = 2.4;
  private packAngle = 0;
  private nextSledIn = 0;
  private nextManagerIn = 0;
  private nextSnowmanIn = 0;

  constructor(seed = 1, stage = 0, gear = 0, stress = false) {
    this.seed = seed;
    this.randomState = (seed * 2654435761) >>> 0 || 1;
    this.stress = stress;
    this.stage = stage;
    this.gear = gear;
    const st = (this.rules = STAGES[stage]);
    this.gifts = st.gifts;
    this.nextSledIn = st.sled?.[0] ?? 1e6;
    this.nextManagerIn = st.brute?.[0] ?? 1e6;
    this.nextSnowmanIn = st.snowman?.[0] ?? 1e6;

    for (let j = 0; j < SNOW.h; j++) {
      for (let i = 0; i < SNOW.w; i++) {
        const d = Math.hypot(SNOW.x0 + (i + 0.5) * SNOW.cell, SNOW.z0 + (j + 0.5) * SNOW.cell);

        if (d < (st.ice ?? CONFIG.R + 0.1)) {
          this.snow[j * SNOW.w + i] = this.mask[j * SNOW.w + i] = 1;
        }
      }
    }

    this.ballState[0] = BALL.held;
    this.ballRadius[0] = CONFIG.ball.start;
    this.ballX[0] = this.ballPrevX[0] = -2.6;
    this.ballZ[0] = this.ballPrevZ[0] = 3;
    this.queue = stage ? 2 : 5;

    if (!stress) {
      for (const [k, list] of [st.puds, st.crates].entries()) {
        for (const [a, d] of list) {
          const i = this.propCount++;
          this.propKind[i] = k;
          this.propState[i] = PROP.there;
          this.propX[i] = Math.sin(a) * d;
          this.propZ[i] = Math.cos(a) * d;
          this.propPower[i] = 1 + ((i + stage) % 3);
          this.propLitBy[i] = -1;
        }
      }
    }

    this.dirX = this.wantX = 0.96;
    this.dirZ = this.wantZ = -0.28;

    // breakfast in the way, a full rack behind it
    for (const [x, z] of [
      [-0.9, 2.5],
      [0.2, 2.2],
      [1.3, 1.9],
    ]) {
      this.foeRise[this.addFoe(KIND.ginger, x, z)] = 0;
    }

    this.addRack(0.75, 3);
    this.addRack(3.6, 3);
    this.packAngle = 3.6;

    if (st.boss) {
      this.boss();
    }
  }

  rand() {
    let r = (this.randomState = (this.randomState + 0x6d2b79f5) >>> 0);
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  }

  private emit(t: number, x: number, z: number, v = 0, i = 0) {
    if (this.eventCount < CONFIG.max.events) {
      const e = this.eventCount++;
      this.eventType[e] = t;
      this.eventX[e] = x;
      this.eventZ[e] = z;
      this.eventValue[e] = v;
      this.eventIndex[e] = i;
    }
  }

  foeSize(k: number) {
    return CONFIG.kinds[k][0];
  }

  canSwallow(b: number, k: number) {
    return k !== KIND.boss && this.ballRadius[b] > this.foeSize(k) * CONFIG.fits;
  }

  isFull() {
    return (
      this.ballRadius[this.heldBall] >= CONFIG.ball.maxR - 0.01 ||
      this.ballPassengers[this.heldBall] >= this.seats()
    );
  }

  /** Snow is what they stick to. */
  seats() {
    return Math.floor(
      CONFIG.ball.seats[0] + CONFIG.ball.seats[1] * this.ballRadius[this.heldBall] ** 2,
    );
  }

  grip() {
    return CONFIG.ball.grip + (GEAR[this.gear].id === 'gloves' ? 2.5 : 0);
  }

  tickMax() {
    return CONFIG.tick + (GEAR[this.gear].id === 'gloves' ? 1.5 : 0);
  }

  /** 0 to 1 while everyone holds on, above 1 once they're climbing out. */
  gripUsed() {
    return this.heldTime / this.grip();
  }

  launchSpeed(b: number) {
    return (
      CONFIG.throw.speed +
      CONFIG.throw.perR * this.ballRadius[b] +
      Math.min(
        CONFIG.throw.sledMax,
        CONFIG.throw.sled * this.ballSleds[b] + (this.ballPower[b] === 1 ? CONFIG.power.rocket : 0),
      )
    );
  }

  rollTime(b: number, r = this.ballRadius[b]) {
    return (
      (CONFIG.throw.life + CONFIG.throw.lifePerR * r) *
      (this.ballPower[b] === 1 ? CONFIG.power.life : 1)
    );
  }

  throwEnergy(b: number) {
    return (
      CONFIG.throw.power * this.ballRadius[b] ** CONFIG.throw.steep -
      CONFIG.throw.weak +
      (this.ballSleds[b] + (this.ballPower[b] === 1 ? 1 : 0)) * 4
    );
  }

  /** Fresh snow at a spot, 0 to 1. */
  fresh(x: number, z: number) {
    const i = Math.floor((x - SNOW.x0) / SNOW.cell);
    const j = Math.floor((z - SNOW.z0) / SNOW.cell);
    return i < 0 || j < 0 || i >= SNOW.w || j >= SNOW.h ? 0 : this.snow[j * SNOW.w + i];
  }

  icy(x: number, z: number) {
    return !!this.rules.ice && x * x + z * z > this.rules.ice * this.rules.ice;
  }

  /** Moves a loose ball, shared by the rules, the arrows and the bots. 0 rolled, 1 hit the glass, 2 hit the tree, 3 hit the glass hard enough to go splat: only a packed ball bounces. */
  roll(o: Mover, r: number, dt: number): 0 | 1 | 2 | 3 {
    const ice = this.ballOnIce(o.x, o.z, r);

    if (!ice) {
      const k = 1 - CONFIG.throw.drag * dt;
      o.vx *= k;
      o.vz *= k;
    }

    o.vx += this.tiltX * CONFIG.tilt.g * dt;
    o.vz += this.tiltZ * CONFIG.tilt.g * dt;
    o.x += o.vx * dt;
    o.z += o.vz * dt;
    const d = Math.hypot(o.x, o.z) || 1;
    const nx = o.x / d;
    const nz = o.z / d;
    const out = CONFIG.R - r * 0.85;
    const inn = CONFIG.tree.r + r * 0.7;
    const vn = o.vx * nx + o.vz * nz;

    if (d > out) {
      // only the part of the speed that points at the glass is lost, so a shallow throw runs round the rim
      o.x = nx * out;
      o.z = nz * out;

      if (vn > 0) {
        const k = vn * (1 + CONFIG.throw.glass);
        o.vx -= nx * k;
        o.vz -= nz * k;
        return r < CONFIG.bank.min && vn > CONFIG.bank.splat ? 3 : 1;
      }
    } else if (d < inn) {
      o.x = nx * inn;
      o.z = nz * inn;

      if (vn < 0) {
        const k = vn * (1 + CONFIG.throw.tree);
        o.vx -= nx * k;
        o.vz -= nz * k;
        return 2;
      }
    }

    return 0;
  }

  addFoe(k: number, x: number, z: number): number {
    if (this.foeCount >= MAX_FOES) {
      return MAX_FOES - 1;
    }

    const i = this.foeCount++;
    this.foeX[i] = this.foePrevX[i] = x;
    this.foeZ[i] = this.foePrevZ[i] = z;
    this.foeY[i] = this.foePrevY[i] = 0;
    this.foeVelX[i] = this.foeVelY[i] = this.foeVelZ[i] = 0;
    this.foeTimer[i] = 0;
    this.foeStun[i] = 0;
    this.foeHealth[i] = k === KIND.boss ? CONFIG.boss.hits : CONFIG.kinds[k][3];
    this.foeShove[i] = 0;
    this.foeSpeed[i] = CONFIG.kinds[k][1] * (0.94 + this.rand() * 0.12);
    this.foeKind[i] = k;
    this.foeState[i] = FOE.walk;
    this.foeHitBy[i] = -1;
    this.foeId[i] = this.nextId++;
    this.foeGift[i] = 0;
    this.foeRise[i] = 0;
    return i;
  }

  /** Bowling pins out of the drift at the rim: a triangle with its point towards the tree. */
  private addRack(a: number, rows: number) {
    const st = this.rules;
    const ux = Math.sin(a);
    const uz = Math.cos(a);
    const g = 0.86;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= r; c++) {
        const out = CONFIG.R - 0.55 - (rows - 1 - r) * 0.75;
        const side = (c - r / 2) * g;
        const x = ux * out + uz * side;
        const z = uz * out - ux * side;
        const d = Math.hypot(x, z);
        const k = Math.min(1, (CONFIG.R - 0.45) / d);
        const roll = this.rand();
        const kind =
          roll < (st.toy ?? 0)
            ? KIND.toy
            : roll < (st.toy ?? 0) + (st.bauble ?? 0)
              ? KIND.bauble
              : KIND.ginger;
        this.foeRise[this.addFoe(kind, x * k, z * k)] = CONFIG.rise + (rows - r) * 0.12;
      }
    }
  }

  private addLoner(k: number) {
    const a = this.away();
    this.foeRise[this.addFoe(k, Math.sin(a) * (CONFIG.R - 0.9), Math.cos(a) * (CONFIG.R - 0.9))] =
      CONFIG.rise;
  }

  private away() {
    return (this.packAngle += 1.3 + this.rand() * 3.6) % 6.2832;
  }

  private boss() {
    this.foeRise[this.addFoe(KIND.boss, 0, -(CONFIG.R - 1.6))] = CONFIG.rise;
  }

  private spawn(dt: number) {
    const k = Math.min(1, this.time / 75);
    const st = this.rules;

    if (this.stress) {
      if (this.time < 0.1 && this.eventCount < 200) {
        for (let b = 1; b < MAX_BALLS; b++) {
          if (this.ballState[b] === BALL.free) {
            // nine loose balls, about 200 passengers
            const a = this.rand() * 6.283;
            this.ballState[b] = BALL.thrown;
            this.ballRadius[b] = 0.8 + this.rand() * 0.7;
            this.ballVelX[b] = Math.sin(a) * 12;
            this.ballVelZ[b] = Math.cos(a) * 12;
            this.ballX[b] = this.ballPrevX[b] = Math.cos(a) * 4;
            this.ballZ[b] = this.ballPrevZ[b] = Math.sin(a) * 4;

            for (let k = 0; k < 22; k++) {
              this.ballPassengers[b]++;
              this.emit(
                EVENT.gulp,
                this.ballX[b] + this.rand() - 0.5,
                this.ballZ[b] + this.rand() - 0.5,
                KIND.ginger,
                b,
              );
            }
          }
        }
      }

      while (this.foeCount < 300) {
        const a = this.rand() * 6.283;
        const d = 2 + this.rand() * 4.6;
        this.addFoe(this.rand() < 0.1 ? KIND.toy : KIND.ginger, Math.sin(a) * d, Math.cos(a) * d);
      }

      return;
    }

    if ((this.nextPackIn -= dt) <= 0) {
      this.nextPackIn = st.pack[0] + (st.pack[1] - st.pack[0]) * k;
      this.addRack(
        this.away(),
        Math.round(st.pack[2] + (st.pack[3] - st.pack[2]) * k + this.rand() * 0.6 - 0.3),
      );
    }

    if ((this.nextSledIn -= dt) <= 0) {
      this.nextSledIn = st.sled![1];
      this.addLoner(KIND.sled);
    }

    if ((this.nextManagerIn -= dt) <= 0) {
      this.nextManagerIn = st.brute![1];
      this.addLoner(KIND.brute);
    }

    if ((this.nextSnowmanIn -= dt) <= 0) {
      this.nextSnowmanIn = st.snowman![1];
      this.addLoner(KIND.snowman);
    }
  }

  tick() {
    if (this.phase !== 'play') {
      return;
    }

    const dt = CONFIG.step;
    this.time += dt;
    this.spawn(dt);

    if (this.rules.tilt) {
      this.slope(dt);
    }

    this.rollHeld(dt);
    let loose = this.moveProps(dt);

    for (let b = 0; b < MAX_BALLS; b++) {
      if (this.ballState[b] === BALL.thrown) {
        this.rollThrown(b, dt);
        loose = true;
      } else if (this.ballState[b] === BALL.settling) {
        loose = true;

        if ((this.ballAge[b] -= dt) <= 0) {
          this.score(b);
        }
      }
    }

    if (this.chain > 0) {
      this.chainAge += dt;

      if ((!loose && (this.chainTimer -= dt) <= 0) || this.chainAge > CONFIG.chainMax) {
        this.endChain();
      }
    }

    this.queue -= dt;
    this.moveEnemies(dt);

    for (let k = 0; k < 58; k++) {
      const c = (this.snowCursor = (this.snowCursor + 1) % this.snow.length);

      if (this.mask[c] && this.snow[c] < 1) {
        this.snow[c] = Math.min(1, this.snow[c] + (CONFIG.snowBack * dt * this.snow.length) / 58);
      }
    }

    if (this.stress) {
      this.gone = 0;
      return;
    }

    if (this.gone >= this.rules.gifts) {
      this.phase = 'lost';
      this.emit(EVENT.end, 0, 0, 0);
    } else if (this.rules.boss ? this.bossDead : this.recalled >= this.rules.quota) {
      this.win();
    }
  }

  private bossDead = false;

  private win() {
    for (let b = 0; b < MAX_BALLS; b++) {
      if (this.ballState[b] === BALL.thrown || this.ballState[b] === BALL.settling) {
        this.score(b);
      }
    }

    if (this.chain > 0) {
      this.endChain();
    }

    for (let i = 0; i < this.foeCount; i++) {
      if (this.foeGift[i]) {
        this.giveBack(i);
      }
    } // anything still being carried comes back

    this.phase = 'won';
    this.emit(EVENT.end, 0, 0, 1);
  }

  /** Won; few presents lost; a haul as big as the stage asks for. */
  stars(): number {
    return this.phase !== 'won'
      ? 0
      : 1 + (this.gone <= this.rules.keep ? 1 : 0) + (this.best >= this.rules.haul ? 1 : 0);
  }

  private slope(dt: number) {
    if ((this.nextTiltIn -= dt) <= 0) {
      this.nextTiltIn = CONFIG.tilt.every;
      const a = Math.atan2(this.tiltTargetX, this.tiltTargetZ) + 1.7 + this.rand() * 2.9;
      this.tiltTargetX = Math.sin(a);
      this.tiltTargetZ = Math.cos(a);
      this.emit(EVENT.tilt, this.tiltTargetX, this.tiltTargetZ);
    }

    const k = Math.min(1, (dt * 2) / CONFIG.tilt.ease);
    this.tiltX += (this.tiltTargetX - this.tiltX) * k;
    this.tiltZ += (this.tiltTargetZ - this.tiltZ) * k;
  }

  // ---------- the held ball
  private clearSnow(x: number, z: number, r: number): number {
    const c = SNOW.cell;
    const R = r * 0.85;
    const x0 = Math.max(0, Math.floor((x - R - SNOW.x0) / c));
    const x1 = Math.min(SNOW.w - 1, Math.floor((x + R - SNOW.x0) / c));
    const z0 = Math.max(0, Math.floor((z - R - SNOW.z0) / c));
    const z1 = Math.min(SNOW.h - 1, Math.floor((z + R - SNOW.z0) / c));
    let got = 0;

    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const dx = SNOW.x0 + (i + 0.5) * c - x;
        const dz = SNOW.z0 + (j + 0.5) * c - z;

        if (dx * dx + dz * dz > R * R) {
          continue;
        }

        const k = j * SNOW.w + i;
        got += this.snow[k];
        this.snow[k] = 0;
      }
    }

    return got * c * c;
  }

  private growBall(b: number, v: number) {
    this.ballRadius[b] = Math.min(
      CONFIG.ball.maxR,
      Math.max(
        CONFIG.ball.start,
        Math.sqrt(Math.max(0, this.ballRadius[b] * this.ballRadius[b] + v)),
      ),
    );
  }

  private rollHeld(dt: number) {
    const b = this.heldBall;
    this.ballPrevX[b] = this.ballX[b];
    this.ballPrevZ[b] = this.ballZ[b];
    this.bonkPause -= dt;
    this.crowdedPause -= dt;
    this.brake = Math.min(1, this.brake + CONFIG.ball.brakeBack * dt);
    const r = this.ballRadius[b];

    if (this.hold) {
      const ice = this.icy(this.ballX[b], this.ballZ[b]);
      const now = Math.atan2(this.dirX, this.dirZ);
      const want = Math.atan2(this.wantX, this.wantZ);
      const max =
        (CONFIG.ball.turn / (0.4 + CONFIG.ball.turnHeavy * r)) * dt * (ice ? CONFIG.ice.turn : 1);
      let d = want - now;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const a = now + Math.max(-max, Math.min(max, d));
      this.dirX = Math.sin(a);
      this.dirZ = Math.cos(a);
      const v =
        (CONFIG.ball.speed - CONFIG.ball.slowPerR * r) *
        this.brake *
        (ice ? CONFIG.ice.speed : 1) *
        (1 + CONFIG.tilt.roll * (this.dirX * this.tiltX + this.dirZ * this.tiltZ));
      this.ballVelX[b] = this.dirX * v;
      this.ballVelZ[b] = this.dirZ * v;
      this.ballX[b] += this.ballVelX[b] * dt;
      this.ballZ[b] += this.ballVelZ[b] * dt;
      const x1 = this.ballX[b];
      const z1 = this.ballZ[b];
      const x0 = this.ballPrevX[b];
      const z0 = this.ballPrevZ[b];
      this.keepIn(b);

      if (this.ballX[b] !== x1 || this.ballZ[b] !== z1) {
        // along the glass or round the tree, not stuck to it
        const m = Math.hypot(x1, z1) || 1;
        const tx = z1 / m;
        const tz = -x1 / m;
        const side = this.dirX * tx + this.dirZ * tz;
        const gone = Math.hypot(this.ballX[b] - x0, this.ballZ[b] - z0);
        const more =
          Math.max(0, v * dt - gone) * Math.min(1, Math.abs(side) / 0.3) * Math.sign(side);
        this.ballX[b] += tx * more;
        this.ballZ[b] += tz * more;
        this.keepIn(b);
        this.ballVelX[b] = (this.ballX[b] - x0) / dt;
        this.ballVelZ[b] = (this.ballZ[b] - z0) / dt;
      }

      this.growBall(b, this.clearSnow(this.ballX[b], this.ballZ[b], r) * CONFIG.ball.snow);
    } else {
      this.ballVelX[b] *= 0.8;
      this.ballVelZ[b] *= 0.8;
    }

    // swallow, or bump
    for (let i = this.foeCount - 1; i >= 0; i--) {
      if (this.foeState[i] === FOE.fly || this.foeRise[i] > 0) {
        continue;
      }

      const k = this.foeKind[i];
      const s = this.foeSize(k);
      const dx = this.foeX[i] - this.ballX[b];
      const dz = this.foeZ[i] - this.ballZ[b];
      const d = Math.hypot(dx, dz);

      if (d > this.ballRadius[b] + s * 0.7) {
        continue;
      }

      if (this.canSwallow(b, k) && this.ballPassengers[b] < this.seats()) {
        this.ballPassengers[b]++;

        if (k === KIND.toy) {
          this.ballBoxes[b]++;
        }

        if (k === KIND.sled) {
          this.ballSleds[b]++;
        }

        if (k === KIND.bauble) {
          this.ballBaubles[b]++;
        }

        this.emit(EVENT.gulp, this.foeX[i], this.foeZ[i], k, b);
        this.giveBack(i);
        this.growBall(b, CONFIG.kinds[k][2]);
        this.brake = Math.max(0.4, this.brake - CONFIG.ball.gulpBrake * (k === KIND.brute ? 5 : 1));
        this.removeFoe(i);
      } else if (this.canSwallow(b, k)) {
        // no seats left: they get shouldered aside and walk on
        if (this.crowdedPause <= 0) {
          this.crowdedPause = 0.6;
          this.emit(EVENT.crowded, this.foeX[i], this.foeZ[i], this.ballRadius[b]);
        }

        this.foeX[i] += (dx / (d || 1)) * 5 * dt;
        this.foeZ[i] += (dz / (d || 1)) * 5 * dt;
      } else if (this.bonkPause <= 0) {
        this.bonk(b, i, dx / (d || 1), dz / (d || 1));
      } else {
        this.ballX[b] -= (dx / (d || 1)) * 6 * dt;
        this.ballZ[b] -= (dz / (d || 1)) * 6 * dt;
        this.keepIn(b);
      }
    }

    if (this.isFull() && !this.wasFull) {
      this.emit(EVENT.full, this.ballX[b], this.ballZ[b]);
    }

    this.wasFull = this.isFull();

    if (this.stress) {
      return;
    }

    this.meetProps(b);

    if (this.hold) {
      this.catchRebound(b);
    }

    // nobody stays in a snowball for ever
    if (this.ballPassengers[b] > 0) {
      const was = this.gripUsed();
      this.heldTime += dt;
      const now = this.gripUsed();

      if (was < 1 && now >= 1) {
        this.emit(EVENT.wriggle, this.ballX[b], this.ballZ[b]);
      }

      if (now >= 1 && (this.nextEscapeIn -= dt) <= 0) {
        this.nextEscapeIn = Math.max(CONFIG.ball.shedFast, CONFIG.ball.shedEvery - (now - 1) * 0.5);
        this.dropPassengers(b, 1);
        this.growBall(b, -CONFIG.ball.shedLoss);
        const j = this.drop(
          this.ballX[b] - this.dirX * (this.ballRadius[b] + 0.6),
          this.ballZ[b] - this.dirZ * (this.ballRadius[b] + 0.6),
          0.5,
        );
        this.emit(EVENT.leak, this.foeX[j], this.foeZ[j]);
      }
    } else {
      this.heldTime = 0;
      this.nextEscapeIn = 0;
    }

    if (this.ballBoxes[b] > 0) {
      const was = Math.floor(this.boxTimer * 2);
      this.boxTimer += dt;

      if (Math.floor(this.boxTimer * 2) !== was) {
        this.emit(EVENT.tick, this.ballX[b], this.ballZ[b], this.boxTimer / this.tickMax());
      }

      if (this.boxTimer >= this.tickMax()) {
        this.goesOff(b);
      }
    } else {
      this.boxTimer = 0;
    }
  }

  /** Your own ball, back off the glass: roll into it and it's yours again, with everything in it that hasn't hit anybody yet. */
  private catchRebound(b: number) {
    for (let q = 0; q < MAX_BALLS; q++) {
      if (
        this.ballState[q] !== BALL.thrown ||
        !this.ballBounces[q] ||
        this.ballAge[q] < CONFIG.bank.wait ||
        this.ballRadius[q] <= this.ballRadius[b] ||
        this.ballRadius[q] < CONFIG.bank.min ||
        Math.hypot(this.ballX[q] - this.ballX[b], this.ballZ[q] - this.ballZ[b]) >
          (this.ballRadius[q] + this.ballRadius[b]) * 0.85
      ) {
        continue;
      }

      this.ballRadius[b] = Math.min(
        CONFIG.ball.maxR,
        Math.sqrt(this.ballRadius[q] ** 2 + (this.ballRadius[b] ** 2 - CONFIG.ball.start ** 2)),
      );

      if (!this.ballHasLanded[q]) {
        this.ballPassengers[b] += this.ballPassengers[q];
        this.ballBoxes[b] += this.ballBoxes[q];
        this.ballSleds[b] += this.ballSleds[q];
        this.ballBaubles[b] += this.ballBaubles[q];
      }

      this.ballPower[b] ||= this.ballPower[q];
      this.ballBounces[b] = 1;
      this.heldTime = 0;
      this.keepIn(b); // the next throw starts as if it had bounced once
      this.emit(EVENT.caught, this.ballX[b], this.ballZ[b], this.ballRadius[b], q);
      this.ballState[q] = BALL.settling;
      this.ballAge[q] = 0.05;
      this.ballEnergy[q] = 0;
      return;
    }
  }

  private dropPassengers(b: number, n: number) {
    const c = (this.ballPassengers[b] = Math.max(0, this.ballPassengers[b] - n));
    this.ballBoxes[b] = Math.min(this.ballBoxes[b], c);
    this.ballSleds[b] = Math.min(this.ballSleds[b], c);
    this.ballBaubles[b] = Math.min(this.ballBaubles[b], c);
  }

  /** Someone gets out of the ball and stands there for a moment. */
  private drop(x: number, z: number, stun: number): number {
    const d = Math.hypot(x, z);
    const k = d > CONFIG.R - 0.5 ? (CONFIG.R - 0.5) / d : d < 1.9 ? 1.9 / (d || 1) : 1;
    const j = this.addFoe(KIND.ginger, x * k, z * k);
    this.foeStun[j] = stun;
    return j;
  }

  private spillHeld(b: number, n: number) {
    n = Math.min(n, this.ballPassengers[b]);

    for (let k = 0; k < n; k++) {
      const a = this.rand() * 6.283;
      const d = this.ballRadius[b] + 0.7;
      this.drop(this.ballX[b] + Math.sin(a) * d, this.ballZ[b] + Math.cos(a) * d, 1);
    }

    return n;
  }

  /** The boxes went off in your hands: everyone's out and you start again. */
  private goesOff(b: number) {
    this.emit(EVENT.pop, this.ballX[b], this.ballZ[b], this.ballPassengers[b]);
    this.spillHeld(b, 8);
    this.dropPassengers(b, 999);
    this.ballRadius[b] = CONFIG.ball.start;
    this.ballBounces[b] = 0;
    this.boxTimer = this.heldTime = 0;
    this.brake = 0.1;
    this.bonkPause = 0.7;
  }

  private bonk(b: number, i: number, nx: number, nz: number) {
    this.bonkPause = 0.7;
    this.brake = 0.1;

    if (this.foeKind[i] !== KIND.boss) {
      this.foeStun[i] = 0.9;
    }

    this.ballRadius[b] = Math.max(
      CONFIG.ball.start,
      Math.sqrt(this.ballRadius[b] * this.ballRadius[b] * CONFIG.ball.chunk),
    );
    const lost = this.spillHeld(b, 3);
    this.dropPassengers(b, lost);
    this.ballX[b] -= nx * 0.5;
    this.ballZ[b] -= nz * 0.5;
    this.keepIn(b);
    this.emit(
      EVENT.bonk,
      this.ballX[b] + nx * this.ballRadius[b],
      this.ballZ[b] + nz * this.ballRadius[b],
      this.ballRadius[b],
      lost,
    );
  }

  private keepIn(b: number) {
    const r = this.ballRadius[b];
    const d = Math.hypot(this.ballX[b], this.ballZ[b]) || 1;
    const k =
      d > CONFIG.R - r * 0.85
        ? (CONFIG.R - r * 0.85) / d
        : d < CONFIG.tree.r + r * 0.7
          ? (CONFIG.tree.r + r * 0.7) / d
          : 1;
    this.ballX[b] *= k;
    this.ballZ[b] *= k;
  }

  private freeBall() {
    for (let k = 0; k < MAX_BALLS; k++) {
      if (this.ballState[k] === BALL.free) {
        return k;
      }
    }

    return -1;
  }

  /** Lift the thumb: it goes where the thumb points, however heavy the ball. Rolling keeps its weight; throwing obeys. */
  release(ax = this.dirX, az = this.dirZ): boolean {
    if (this.phase !== 'play' || !this.hold) {
      return false;
    }

    this.hold = false;
    const b = this.heldBall;
    const next = this.freeBall();

    if (next < 0) {
      return false;
    }

    this.dirX = ax;
    this.dirZ = az;
    const dx = this.dirX;
    const dz = this.dirZ;
    const v = this.launchSpeed(b);
    this.ballState[b] = BALL.thrown;
    this.ballEnergy[b] = this.throwEnergy(b);
    this.ballVelX[b] = dx * v;
    this.ballVelZ[b] = dz * v;
    this.ballHits[b] = this.ballBonus[b] = 0;
    this.ballHasLanded[b] = 0;
    this.ballAge[b] = 0;
    this.ballBounceCooldown[b] = 0;
    this.ballHasSplit[b] = 0;
    this.throws++;

    if (this.ballPower[b] !== 2) {
      this.markPromised(b);
    }

    this.emit(EVENT.release, this.ballX[b], this.ballZ[b], this.ballRadius[b], b);
    // the elf already has another one
    const back = this.ballRadius[b] + 0.5 - 0.85;
    this.ballState[next] = BALL.held;
    this.ballRadius[next] = CONFIG.ball.start;
    this.ballPassengers[next] =
      this.ballBoxes[next] =
      this.ballSleds[next] =
      this.ballBaubles[next] =
      this.ballHits[next] =
      this.ballBonus[next] =
      this.ballBounces[next] =
      this.ballPower[next] =
      this.ballHasLanded[next] =
        0;
    this.ballX[next] = this.ballX[b] - dx * back;
    this.ballZ[next] = this.ballZ[b] - dz * back;
    this.ballVelX[next] = this.ballVelZ[next] = 0;
    this.heldBall = next;
    this.brake = 0.6;
    this.heldTime = this.boxTimer = 0;
    this.keepIn(next);
    this.ballPrevX[next] = this.ballX[next];
    this.ballPrevZ[next] = this.ballZ[next];

    if (this.ballPower[b] === 2) {
      this.fanOut(b);
    }

    return true;
  }

  /** The Shake: everyone back to the rim, presents dropped, fresh snow everywhere. */
  shake(): boolean {
    if (GEAR[this.gear].id !== 'shake' || this.shakes < 1 || this.phase !== 'play') {
      return false;
    }

    this.shakes--;
    this.emit(EVENT.shake, 0, 0);

    for (let i = 0; i < this.foeCount; i++) {
      if (this.foeState[i] === FOE.walk && this.foeKind[i] !== KIND.boss) {
        this.giveBack(i);
        this.foeShove[i] = 9;
        this.foeStun[i] = 0;
      }
    }

    for (let c = 0; c < this.snow.length; c++) {
      this.snow[c] = this.mask[c];
    }

    return true;
  }

  // ---------- one haul: every throw that lands before the last one has settled counts together
  private addToChain(n: number) {
    if (!n) {
      return;
    }

    const a = Math.floor(this.chain / CONFIG.strike);
    const r = Math.floor(this.chain / CONFIG.refund);
    this.chain += n;
    this.chainTimer = CONFIG.chain;

    if (Math.floor(this.chain / CONFIG.strike) > a) {
      this.emit(EVENT.strike, 0, 0, this.chain);

      for (let i = 0; i < this.foeCount; i++) {
        if (this.foeState[i] === FOE.walk && !this.foeGift[i]) {
          this.foeShove[i] =
            CONFIG.shove *
            (this.foeKind[i] === KIND.brute || this.foeKind[i] === KIND.boss ? 0.4 : 1);
        }
      }
    }

    if (Math.floor(this.chain / CONFIG.refund) > r) {
      if (this.gone > 0) {
        this.gone--;
        this.gifts++;
        this.emit(EVENT.back, 0, 0, 1);
      }

      this.shakes = Math.max(1, this.shakes);
    }
  }

  private endChain() {
    this.best = Math.max(this.best, this.chain);
    this.emit(EVENT.haul, 0, 0, this.chain);
    this.chain = this.chainAge = 0;
  }

  // ---------- thrown balls
  private mover: Mover = { x: 0, z: 0, vx: 0, vz: 0 };

  private rollThrown(b: number, dt: number) {
    const o = this.mover;
    this.ballPrevX[b] = o.x = this.ballX[b];
    this.ballPrevZ[b] = o.z = this.ballZ[b];
    o.vx = this.ballVelX[b];
    o.vz = this.ballVelZ[b];
    this.ballAge[b] += dt * (this.ballOnIce(o.x, o.z, this.ballRadius[b]) ? CONFIG.ice.life : 1);
    this.ballBounceCooldown[b] -= dt;
    const r = this.ballRadius[b];
    const vx = o.vx;
    const vz = o.vz;
    const got = this.stress ? 0 : this.roll(o, r, dt);
    const hitting = this.stress ? this.roll(o, r, dt) && 1 : got === 3 ? 1 : got;
    const hard = Math.hypot(vx - o.vx, vz - o.vz) / (1 + CONFIG.throw.glass);
    this.ballX[b] = o.x;
    this.ballZ[b] = o.z;
    this.ballVelX[b] = o.vx;
    this.ballVelZ[b] = o.vz;

    if (hitting && this.ballBounceCooldown[b] <= 0) {
      this.ballBounceCooldown[b] = 0.22;
      const d = Math.hypot(o.x, o.z);
      const gx = (o.x / d) * (hitting === 1 ? CONFIG.R : CONFIG.tree.r);
      const gz = (o.z / d) * (hitting === 1 ? CONFIG.R : CONFIG.tree.r);

      if (got === 3) {
        this.emit(EVENT.splat, gx, gz, r, b);
        this.ballEnergy[b] = 0;
        this.burst(b);
        return;
      }

      if (hitting === 1 && hard > CONFIG.bank.hard && this.ballBounces[b] < 9) {
        this.ballBounces[b]++;
      } // running along the rim is not a bounce

      this.emit(
        EVENT.bank,
        gx,
        gz,
        r,
        hitting === 2 ? -1 : hard > CONFIG.bank.hard ? this.ballBounces[b] : 0,
      );

      if (hitting === 1 && this.ballBaubles[b]) {
        const J = CONFIG.jingle[0] + CONFIG.jingle[1] * r;
        this.emit(EVENT.jingle, gx, gz, J, b);
        this.blast(gx, gz, J, b, 7);
      }

      if (hitting === 1 && GEAR[this.gear].id === 'split' && !this.ballHasSplit[b] && r > 0.6) {
        this.splitBall(b);
      }
    }

    this.clearSnow(this.ballX[b], this.ballZ[b], r);

    if (this.stress) {
      this.ballEnergy[b] = 20;
    } else if (this.ballAge[b] > this.rollTime(b)) {
      this.ballEnergy[b] = 0;
    }

    const v = Math.hypot(this.ballVelX[b], this.ballVelZ[b]) || 1;
    const nx = this.ballVelX[b] / v;
    const nz = this.ballVelZ[b] / v;

    for (let i = 0; i < this.foeCount && this.ballEnergy[b] > 0; i++) {
      if (this.foeState[i] === FOE.fly || this.foeRise[i] > 0) {
        continue;
      }

      const k = this.foeKind[i];
      const dx = this.foeX[i] - this.ballX[b];
      const dz = this.foeZ[i] - this.ballZ[b];

      if (Math.hypot(dx, dz) > r + this.foeSize(k) * 0.8) {
        continue;
      }

      if (k === KIND.boss) {
        this.ballEnergy[b] = 0;
        this.landed(b);

        if (this.ballBoxes[b]) {
          this.hurt(i, Math.min(2, this.ballBoxes[b]), b);
        } else {
          this.emit(EVENT.clank, this.foeX[i], this.foeZ[i], 0, b);
        }

        break;
      }

      if (k === KIND.brute) {
        if (this.foeStun[i] > 0.85) {
          continue;
        } // one hit per pass

        const hit = Math.min(this.foeHealth[i], this.ballEnergy[b]);
        this.foeHealth[i] -= hit;
        this.ballEnergy[b] -= hit;
        this.foeStun[i] = 1;
        this.emit(EVENT.clank, this.foeX[i], this.foeZ[i], hit, b);

        if (this.foeHealth[i] <= 0.01) {
          this.knock(i, nx * v * 0.8, nz * v * 0.8, b);
        }

        continue;
      }

      this.ballEnergy[b] -= CONFIG.kinds[k][3];
      const side = (dx * nz - dz * nx) / (r + 0.3);
      const p = v * Math.min(1, CONFIG.pin.soft + CONFIG.pin.perR * r); // a light ball barely moves them
      this.knock(i, (nx + nz * side * 0.9) * p * 0.85, (nz - nx * side * 0.9) * p * 0.85, b);
    }

    this.throwAtProps(b);

    if (this.ballEnergy[b] <= 0) {
      this.burst(b);
    }
  }

  /** Who each thrown ball was promised to hit after a bounce. */
  promised: Set<number>[] = Array.from({ length: MAX_BALLS }, () => new Set());

  ballOnIce(x: number, z: number, r: number) {
    const e = (this.rules.ice ?? 0) - r * 0.85;
    return !!this.rules.ice && x * x + z * z > e * e;
  } // the ball's edge touches the ice before its middle does

  /** The way a ball will go. The arrows, the gold markers and the extra pay all come from this one routine, so gold always means pay. Collects everyone it will hit between its first bounce and its second. */
  path(
    o: Mover,
    r: number,
    life: number,
    gold: boolean,
    who: Set<number>,
    see?: (used: number, hit: number, hard: boolean, seen: number) => void,
  ) {
    let seen = 0;
    let used = 0;
    const first = new Set<number>(); // whoever stands in the way before the bounce gets hit then, for the plain price

    for (let t = 0; used < life; t += CONFIG.step) {
      const ux = o.vx;
      const uz = o.vz;
      used += CONFIG.step * (this.ballOnIce(o.x, o.z, r) ? CONFIG.ice.life : 1);
      const hit = this.roll(o, r, CONFIG.step);
      const hard =
        hit === 1 && Math.hypot(ux - o.vx, uz - o.vz) / (1 + CONFIG.throw.glass) > CONFIG.bank.hard;

      if (hard) {
        seen++;
      }

      see?.(used, hit, hard, seen);

      if (hit === 3) {
        break;
      }

      if (seen < 2) {
        for (let i = 0; i < this.foeCount; i++) {
          if (
            this.foeState[i] !== FOE.fly &&
            this.foeKind[i] !== KIND.boss &&
            this.foeRise[i] < t &&
            Math.hypot(this.foeX[i] - o.x, this.foeZ[i] - o.z) < r + 0.32
          ) {
            const id = this.foeId[i];

            if (!seen && !gold) {
              first.add(id);
            } else if (!first.has(id)) {
              who.add(id);
            }
          }
        }
      }
    }
  }

  private markPromised(b: number) {
    this.promised[b].clear();
    this.path(
      { x: this.ballX[b], z: this.ballZ[b], vx: this.ballVelX[b], vz: this.ballVelZ[b] },
      this.ballRadius[b],
      this.rollTime(b),
      this.ballBounces[b] > 0,
      this.promised[b],
    );
  }

  private splitBall(b: number) {
    const q = this.freeBall();
    this.ballHasSplit[b] = 1;

    if (q < 0) {
      return;
    }

    this.ballRadius[b] = Math.max(0.45, this.ballRadius[b] * 0.8);
    this.ballEnergy[b] *= 0.65;

    for (const a of [
      this.ballX,
      this.ballZ,
      this.ballPrevX,
      this.ballPrevZ,
      this.ballRadius,
      this.ballEnergy,
      this.ballAge,
    ]) {
      a[q] = a[b];
    }

    this.ballState[q] = BALL.thrown;
    this.ballBounceCooldown[q] = 0.3;
    this.ballHasSplit[q] = 1;
    this.ballHits[q] = this.ballBonus[q] = 0;
    this.promised[q] = new Set(this.promised[b]);
    this.ballBounces[q] = this.ballBounces[b];
    this.ballHasLanded[q] = this.ballHasLanded[b];
    this.ballPower[q] = this.ballPower[b];

    for (const a of [this.ballPassengers, this.ballBoxes, this.ballSleds, this.ballBaubles]) {
      a[q] = a[b] >> 1;
      a[b] -= a[q];
    }

    const x = this.ballVelX[b];
    const z = this.ballVelZ[b];
    const c = Math.cos(0.42);
    const s = Math.sin(0.42);
    this.ballVelX[b] = x * c - z * s;
    this.ballVelZ[b] = x * s + z * c;
    this.ballVelX[q] = x * c + z * s;
    this.ballVelZ[q] = -x * s + z * c;
    this.emit(EVENT.split, this.ballX[b], this.ballZ[b], q, b);
  }

  private burst(b: number) {
    const r = this.ballRadius[b];
    const toys = Math.min(CONFIG.burst.toyMax, this.ballBoxes[b]);
    const R =
      CONFIG.burst.r +
      CONFIG.burst.perR * r +
      CONFIG.burst.toy * toys +
      (this.ballPower[b] === 3 ? CONFIG.power.bang : 0);
    this.ballState[b] = BALL.settling;
    this.ballAge[b] = 0.7;
    this.emit(EVENT.burst, this.ballX[b], this.ballZ[b], R, b);

    if (toys || this.ballPower[b] === 3) {
      this.emit(EVENT.boom, this.ballX[b], this.ballZ[b], R, b);
    }

    this.blast(
      this.ballX[b],
      this.ballZ[b],
      R,
      b,
      4 + r * 4 + toys * 5 + (this.ballPower[b] === 3 ? 10 : 0),
    );

    if (!this.ballHasLanded[b] && this.ballPassengers[b]) {
      this.ballHasLanded[b] = 1;
      this.emit(EVENT.miss, this.ballX[b], this.ballZ[b], this.ballPassengers[b], b);

      for (let k = 0; k < Math.min(12, this.ballPassengers[b]); k++) {
        const a = this.rand() * 6.283;
        const d = 0.4 + this.rand() * r;
        this.drop(this.ballX[b] + Math.sin(a) * d, this.ballZ[b] + Math.cos(a) * d, 1);
      }
    } // hit nobody: they all just get out
  }

  private blast(x: number, z: number, R: number, src: number, dmg: number) {
    if (dmg >= 4 + CONFIG.pud.light * 4) {
      for (let i = 0; i < this.propCount; i++) {
        if (
          this.propState[i] === PROP.there &&
          this.propRise[i] <= 0 &&
          Math.hypot(this.propX[i] - x, this.propZ[i] - z) < R + 0.35
        ) {
          if (this.propKind[i]) {
            this.openCrate(i);
          } else {
            this.lightPudding(i, src);
          }
        }
      }
    }

    for (let i = 0; i < this.foeCount; i++) {
      if (this.foeState[i] === FOE.fly || this.foeRise[i] > 0 || this.foeKind[i] === KIND.boss) {
        continue;
      }

      const dx = this.foeX[i] - x;
      const dz = this.foeZ[i] - z;
      const d = Math.hypot(dx, dz);

      if (d > R + this.foeSize(this.foeKind[i]) * 0.5) {
        continue;
      }

      if (this.foeKind[i] === KIND.brute) {
        this.foeHealth[i] -= dmg;
        this.foeStun[i] = 1;
        this.emit(EVENT.clank, this.foeX[i], this.foeZ[i], dmg, src);

        if (this.foeHealth[i] > 0) {
          continue;
        }
      }

      const v = 5 + 6 * (1 - d / (R + 1));
      this.knock(i, (dx / (d || 1)) * v, (dz / (d || 1)) * v, src);
    }
  }

  private hurt(i: number, hits: number, b: number) {
    if (this.bossDead) {
      return;
    }

    this.foeHealth[i] = Math.max(0, this.foeHealth[i] - hits);
    this.foeStun[i] = 2.4;
    this.reviewTimer = 0;
    this.nextReviewIn = CONFIG.boss.review;
    this.nextGrabIn = CONFIG.boss.grab;
    this.emit(EVENT.hurt, this.foeX[i], this.foeZ[i], this.foeHealth[i], b);

    for (let j = 0; j < this.foeCount; j++) {
      if (this.foeState[j] === FOE.walk && j !== i && !this.foeGift[j]) {
        this.foeShove[j] = CONFIG.shove * 1.3;
      }
    } // he bellows: everyone backs off

    if (this.foeHealth[i] <= 0) {
      this.bossDead = true;
      this.addToChain(1);

      if (b >= 0) {
        this.ballHits[b]++;
      }
    }
  }

  private giveBack(i: number) {
    const g = this.foeGift[i];

    if (!g) {
      return;
    }

    this.gifts += g;
    this.foeGift[i] = 0;
    this.emit(EVENT.back, this.foeX[i], this.foeZ[i], g);
  }

  private knock(i: number, vx: number, vz: number, src: number) {
    this.giveBack(i);

    if (this.foeKind[i] === KIND.toy && this.foeState[i] === FOE.walk) {
      this.foeState[i] = FOE.fuse;
      this.foeTimer[i] = CONFIG.fuse;
      this.foeHitBy[i] = src;
      this.foeVelX[i] = vx;
      this.foeVelZ[i] = vz;
      return;
    }

    this.foeState[i] = FOE.fly;
    this.foeTimer[i] = 0;
    this.foeHitBy[i] = src;
    this.foeVelX[i] = vx;
    this.foeVelZ[i] = vz;
    this.foeVelY[i] = CONFIG.pin.up * (0.7 + this.rand() * 0.7);
    let paid = 0;

    if (src >= 0 && this.ballState[src] >= BALL.thrown) {
      this.landed(src);
      this.ballHits[src]++;
      const more =
        this.ballBounces[src] && this.promised[src].has(this.foeId[i]) ? CONFIG.bank.pay : 0;
      this.ballBonus[src] += more;
      paid = more ? PAID : 0;
      this.addToChain(1 + more);
    } else {
      this.recalled++;
      this.addToChain(1);
    }

    this.emit(
      EVENT.knock,
      this.foeX[i],
      this.foeZ[i],
      src >= 0 ? this.ballHits[src] : 0,
      this.foeKind[i] | paid,
    );
  }

  /** The first thing a throw hits: now everyone aboard counts too. */
  private landed(b: number) {
    if (this.ballHasLanded[b]) {
      return;
    }

    this.ballHasLanded[b] = 1;
    this.emit(EVENT.land, this.ballX[b], this.ballZ[b], this.ballRadius[b], b);

    if (this.ballPassengers[b]) {
      this.ballHits[b] += this.ballPassengers[b];
      this.addToChain(this.ballPassengers[b]);
    }
  }

  // ---------- puddings and crates
  private lightPudding(i: number, src: number) {
    this.propState[i] = PROP.lit;
    this.propTimer[i] = CONFIG.pud.fuse;
    this.propLitBy[i] = src;

    if (src >= 0 && this.ballState[src] >= BALL.thrown) {
      this.landed(src);
    }

    this.emit(EVENT.lit, this.propX[i], this.propZ[i], 0, i);

    if (src >= 0 && this.ballState[src] === BALL.settling) {
      this.ballAge[src] = Math.max(this.ballAge[src], CONFIG.pud.fuse + 0.6);
    }
  }

  private openCrate(i: number) {
    this.propState[i] = PROP.item;
    this.propTimer[i] = CONFIG.crate.stay;
    this.emit(EVENT.crate, this.propX[i], this.propZ[i], this.propPower[i], i);
  }

  private explode(i: number) {
    const x = this.propX[i];
    const z = this.propZ[i];
    const src = this.propLitBy[i];
    const R = CONFIG.pud.blast;
    const b = this.heldBall;
    this.propState[i] = PROP.gone;
    this.propTimer[i] = CONFIG.pud.back;
    this.emit(EVENT.pud, x, z, R, i);
    this.blast(x, z, R, src, CONFIG.pud.dmg);
    const j = this.foeKind.subarray(0, this.foeCount).indexOf(KIND.boss);

    if (
      j >= 0 &&
      this.foeRise[j] <= 0 &&
      Math.hypot(this.foeX[j] - x, this.foeZ[j] - z) < R + 0.8
    ) {
      this.hurt(j, 1, src >= 0 && this.ballState[src] >= BALL.thrown ? src : -1);
    }

    if (Math.hypot(this.ballX[b] - x, this.ballZ[b] - z) < R + this.ballRadius[b] * 0.3) {
      // you were standing next to it
      const n = this.spillHeld(b, CONFIG.pud.spill);
      this.dropPassengers(b, n);
      this.ballRadius[b] = Math.max(CONFIG.ball.start, this.ballRadius[b] * 0.65);
      this.brake = 0.1;
      this.emit(EVENT.singe, this.ballX[b], this.ballZ[b], this.ballRadius[b], n);
    }
  }

  /** Fuses, rolling puddings, and things coming back to where they stood. True while anything is about to go off. */
  private moveProps(dt: number): boolean {
    let lit = false;

    for (let i = 0; i < this.propCount; i++) {
      const s = this.propState[i];
      const pud = this.propKind[i] === 0;

      if (this.propRise[i] > 0) {
        this.propRise[i] -= dt;
      }

      if (s === PROP.gone || s === PROP.item) {
        if ((this.propTimer[i] -= dt) > 0) {
          continue;
        }

        if (s === PROP.item) {
          this.propState[i] = PROP.gone;
          this.propTimer[i] = CONFIG.crate.back;
          continue;
        }

        const [a, d] = (pud ? this.rules.puds : this.rules.crates)[
          pud ? i : i - this.rules.puds.length
        ];
        const x = Math.sin(a) * d;
        const z = Math.cos(a) * d;

        if (
          Math.hypot(this.ballX[this.heldBall] - x, this.ballZ[this.heldBall] - z) <
          this.ballRadius[this.heldBall] + 1
        ) {
          continue;
        } // not under your feet

        this.propState[i] = PROP.there;
        this.propRise[i] = 1;
        this.propX[i] = x;
        this.propZ[i] = z;
        this.propVelX[i] = this.propVelZ[i] = 0;
        this.propPower[i] = 1 + (this.propPower[i] % 3);
        continue;
      }

      if (!pud) {
        continue;
      }

      const ice = this.icy(this.propX[i], this.propZ[i]);
      const k = Math.exp(-CONFIG.pud.drag * (ice ? 0.25 : 1) * dt);
      this.propVelX[i] = this.propVelX[i] * k + this.tiltX * CONFIG.tilt.g * 0.5 * dt;
      this.propVelZ[i] = this.propVelZ[i] * k + this.tiltZ * CONFIG.tilt.g * 0.5 * dt;
      let x = this.propX[i] + this.propVelX[i] * dt;
      let z = this.propZ[i] + this.propVelZ[i] * dt;
      const d = Math.hypot(x, z) || 1;
      const nx = x / d;
      const nz = z / d;
      const out = CONFIG.R - 0.6;
      const inn = CONFIG.tree.r + 0.75;
      const vn = this.propVelX[i] * nx + this.propVelZ[i] * nz;

      if ((d > out && vn > 0) || (d < inn && vn < 0)) {
        this.propVelX[i] -= nx * vn * 1.5;
        this.propVelZ[i] -= nz * vn * 1.5;
      }

      const q = d > out ? out / d : d < inn ? inn / d : 1;
      x *= q;
      z *= q;

      for (let j = 0; j < this.propCount; j++) {
        if (j !== i && (this.propState[j] === PROP.there || this.propState[j] === PROP.lit)) {
          const dx = x - this.propX[j];
          const dz = z - this.propZ[j];
          const e = Math.hypot(dx, dz) || 0.01;

          if (e < 1.04) {
            x = this.propX[j] + (dx / e) * 1.04;
            z = this.propZ[j] + (dz / e) * 1.04;
          }
        }
      }

      this.propX[i] = x;
      this.propZ[i] = z;

      if (s === PROP.lit) {
        lit = true;

        if ((this.propTimer[i] -= dt) <= 0) {
          this.explode(i);
        }
      }
    }

    return lit;
  }

  /** Rolling into things: puddings roll on ahead, crates are in the way until you're big enough, and what was in them sticks to the ball. */
  private meetProps(b: number) {
    for (let i = 0; i < this.propCount; i++) {
      const s = this.propState[i];

      if (s === PROP.gone || this.propRise[i] > 0) {
        continue;
      }

      const dx = this.propX[i] - this.ballX[b];
      const dz = this.propZ[i] - this.ballZ[b];
      const d = Math.hypot(dx, dz) || 0.01;
      const r = this.ballRadius[b];
      const nx = dx / d;
      const nz = dz / d;

      if (s === PROP.item) {
        if (d < r + 0.55) {
          this.ballPower[b] = this.propPower[i];
          this.propState[i] = PROP.gone;
          this.propTimer[i] = CONFIG.crate.back;
          this.emit(EVENT.power, this.propX[i], this.propZ[i], this.propPower[i], b);
        }

        continue;
      }

      const gap = r * 0.9 + (this.propKind[i] ? CONFIG.crate.r : CONFIG.pud.r);

      if (d > gap) {
        continue;
      }

      if (this.propKind[i] === 0) {
        const v = Math.max(0, this.ballVelX[b] * nx + this.ballVelZ[b] * nz) * 1.12;

        if (this.propVelX[i] * nx + this.propVelZ[i] * nz < v) {
          if (v > 2 && Math.hypot(this.propVelX[i], this.propVelZ[i]) < 0.5) {
            this.emit(EVENT.nudge, this.propX[i], this.propZ[i]);
          }

          this.propVelX[i] = nx * v;
          this.propVelZ[i] = nz * v;
        }

        this.propX[i] = this.ballX[b] + nx * gap;
        this.propZ[i] = this.ballZ[b] + nz * gap;
      } else if (r >= CONFIG.crate.smash) {
        this.openCrate(i);
        this.brake = Math.min(this.brake, 0.55);
      } else {
        this.ballX[b] = this.propX[i] - nx * gap;
        this.ballZ[b] = this.propZ[i] - nz * gap;
        this.keepIn(b);
      }
    }
  }

  private throwAtProps(b: number) {
    for (let i = 0; i < this.propCount && this.ballEnergy[b] > 0; i++) {
      if (this.propState[i] !== PROP.there || this.propRise[i] > 0) {
        continue;
      }

      const dx = this.propX[i] - this.ballX[b];
      const dz = this.propZ[i] - this.ballZ[b];
      const d = Math.hypot(dx, dz) || 0.01;
      const r = this.ballRadius[b];

      if (d > r + 0.5) {
        continue;
      }

      if (this.propKind[i]) {
        this.openCrate(i);
        this.ballEnergy[b] -= 1.5;
      } else if (r >= CONFIG.pud.light) {
        this.lightPudding(i, b);
        this.ballEnergy[b] -= 1.5;
        this.propVelX[i] = this.ballVelX[b] * 0.25;
        this.propVelZ[i] = this.ballVelZ[b] * 0.25;
      } else {
        const v = Math.hypot(this.ballVelX[b], this.ballVelZ[b]) * 0.55;
        this.propVelX[i] = (dx / d) * v;
        this.propVelZ[i] = (dz / d) * v;
        this.ballEnergy[b] = 0;
        this.emit(EVENT.nudge, this.propX[i], this.propZ[i]);
      } // too light to set it off, but it rolls
    }
  }

  /** Three for one: the throw leaves as a fan. */
  private fanOut(b: number) {
    const x = this.ballVelX[b];
    const z = this.ballVelZ[b];
    this.ballRadius[b] = Math.max(CONFIG.ball.start, this.ballRadius[b] * CONFIG.power.fanR);
    this.ballEnergy[b] = Math.max(1, this.ballEnergy[b] * CONFIG.power.fanE);
    let kin = 3;

    for (const a of [-CONFIG.power.fan, CONFIG.power.fan]) {
      const q = this.freeBall();
      kin--;

      if (q < 0) {
        continue;
      }

      for (const l of [
        this.ballX,
        this.ballZ,
        this.ballPrevX,
        this.ballPrevZ,
        this.ballRadius,
        this.ballEnergy,
      ]) {
        l[q] = l[b];
      }

      this.ballState[q] = BALL.thrown;
      this.ballAge[q] = this.ballBounceCooldown[q] = 0;
      this.ballHits[q] = this.ballBonus[q] = 0;
      this.ballBounces[q] = this.ballBounces[b];
      this.ballHasLanded[q] = 0;
      this.ballHasSplit[q] = this.ballHasSplit[b];
      this.ballPower[q] = 2;

      for (const l of [this.ballPassengers, this.ballBoxes, this.ballSleds, this.ballBaubles]) {
        l[q] = Math.floor(l[b] / (kin + 1));
        l[b] -= l[q];
      }

      const c = Math.cos(a);
      const s = Math.sin(a);
      this.ballVelX[q] = x * c - z * s;
      this.ballVelZ[q] = x * s + z * c;
      this.emit(EVENT.split, this.ballX[b], this.ballZ[b], q, b);
      this.markPromised(q);
    }

    this.markPromised(b);
  }

  private score(b: number) {
    this.ballState[b] = BALL.free;
    const c = this.ballHits[b];

    if (!c) {
      return;
    }

    this.recalled += c + this.ballBonus[b];

    if (c >= 6) {
      this.good++;
    }

    this.emit(EVENT.score, this.ballX[b], this.ballZ[b], c, b);
  }

  // ---------- the horde
  private moveEnemies(dt: number) {
    const hurry = 1 + CONFIG.hurry * Math.min(1, this.time / 90);
    const h = this.heldBall;

    for (let i = this.foeCount - 1; i >= 0; i--) {
      this.foePrevX[i] = this.foeX[i];
      this.foePrevZ[i] = this.foeZ[i];
      this.foePrevY[i] = this.foeY[i];

      if (this.foeRise[i] > 0) {
        this.foeRise[i] -= dt;
        continue;
      }

      if (this.foeState[i] === FOE.fuse) {
        if ((this.foeTimer[i] -= dt) > 0) {
          continue;
        }

        const src = this.foeHitBy[i];
        const x = this.foeX[i];
        const z = this.foeZ[i];
        this.knock(i, this.foeVelX[i], this.foeVelZ[i], src); // flies, then takes the neighbours with it
        this.emit(EVENT.boom, x, z, CONFIG.toyBoom, src);
        this.blast(x, z, CONFIG.toyBoom, src, 8);
        continue;
      }

      const d0 = Math.hypot(this.foeX[i], this.foeZ[i]) || 0.01;
      const ux = this.foeX[i] / d0;
      const uz = this.foeZ[i] / d0; // outwards

      if (this.foeState[i] === FOE.fly) {
        this.foeTimer[i] += dt;
        this.foeVelY[i] -= 17 * dt;
        this.foeX[i] += this.foeVelX[i] * dt;
        this.foeZ[i] += this.foeVelZ[i] * dt;
        this.foeY[i] += this.foeVelY[i] * dt;

        if (this.foeY[i] < 0) {
          this.foeY[i] = 0;
          this.foeVelY[i] *= -0.45;
          this.foeVelX[i] *= 0.6;
          this.foeVelZ[i] *= 0.6;
        }

        const vn = this.foeVelX[i] * ux + this.foeVelZ[i] * uz;

        if (d0 > CONFIG.R - 0.3 && vn > 0) {
          this.foeVelX[i] -= ux * vn * 1.6;
          this.foeVelZ[i] -= uz * vn * 1.6;
        } // off the glass

        if (this.foeTimer[i] > 1.25) {
          this.removeFoe(i);
          continue;
        }

        const v = Math.hypot(this.foeVelX[i], this.foeVelZ[i]);

        if (v > 4.5 && this.foeY[i] < 1.3) {
          for (let j = 0; j < this.foeCount; j++) {
            // pins knock pins
            if (
              this.foeState[j] !== FOE.walk ||
              this.foeKind[j] === KIND.brute ||
              this.foeKind[j] === KIND.boss ||
              this.foeRise[j] > 0
            ) {
              continue;
            }

            const dx = this.foeX[j] - this.foeX[i];
            const dz = this.foeZ[j] - this.foeZ[i];

            if (dx * dx + dz * dz > CONFIG.pin.hitR * CONFIG.pin.hitR) {
              continue;
            }

            const c = CONFIG.pin.carry;
            const q = (this.rand() - 0.5) * 2 * CONFIG.pin.spread;
            this.knock(
              j,
              (this.foeVelX[i] - this.foeVelZ[i] * q) * c,
              (this.foeVelZ[i] + this.foeVelX[i] * q) * c,
              this.foeHitBy[i],
            );
            this.foeVelX[i] *= 0.6;
            this.foeVelZ[i] *= 0.6;
            break;
          }
        }

        continue;
      }

      this.foeShove[i] = Math.max(0, this.foeShove[i] - 9 * dt);

      if (this.foeStun[i] > 0) {
        this.foeStun[i] -= dt;
        continue;
      }

      const k = this.foeKind[i];

      if (k === KIND.boss) {
        this.bossMove(i, d0, ux, uz, dt);
        continue;
      }

      const out = this.foeGift[i] > 0;
      const wait = !out && d0 < CONFIG.tree.reach - 0.1;
      let v = wait
        ? 0
        : this.foeSpeed[i] * hurry * (out ? -CONFIG.run * (k === KIND.sled ? 0.6 : 1) : 1); // towards the tree
      v -= this.foeShove[i];
      let vx = -ux * v;
      let vz = -uz * v;

      if (this.rules.tilt) {
        vx += this.tiltX * CONFIG.tilt.walk;
        vz += this.tiltZ * CONFIG.tilt.walk;
      }

      if (this.hold && k !== KIND.brute && k !== KIND.sled && this.ballRadius[h] > 0.8) {
        // they can see what happened to the others
        const dx = this.foeX[i] - this.ballX[h];
        const dz = this.foeZ[i] - this.ballZ[h];
        const d = Math.hypot(dx, dz);

        if (d < this.ballRadius[h] + 1.4) {
          vx += (dx / (d || 1)) * 0.9;
          vz += (dz / (d || 1)) * 0.9;
        }
      }

      let x = this.foeX[i] + vx * dt;
      let z = this.foeZ[i] + vz * dt;
      const d = Math.hypot(x, z) || 0.01;

      if (out && d > CONFIG.R - 0.4) {
        this.gone += this.foeGift[i];
        this.emit(EVENT.lost, x, z, this.foeGift[i]);
        this.foeGift[i] = 0;
        this.removeFoe(i);
        continue;
      }

      if (wait) {
        const a = (this.foeId[i] & 1 ? 0.5 : -0.5) * dt;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const o = x;
        x = x * c - z * s;
        z = o * s + z * c;
      } // no room: they shuffle round the tree

      for (let p = 0; p < this.propCount; p++) {
        if (this.propState[p] === PROP.there || this.propState[p] === PROP.lit) {
          const dx = x - this.propX[p];
          const dz = z - this.propZ[p];
          const e = Math.hypot(dx, dz) || 0.01;

          if (e < 0.8) {
            const t = (this.foeId[i] & 1 ? 1 : -1) * 0.02;
            x = this.propX[p] + (dx / e) * 0.8 + (dz / e) * t;
            z = this.propZ[p] + (dz / e) * 0.8 - (dx / e) * t;
          }
        }
      }

      const q =
        d > CONFIG.R - 0.4
          ? (CONFIG.R - 0.4) / d
          : d < CONFIG.tree.r + 0.35
            ? (CONFIG.tree.r + 0.35) / d
            : 1;
      x *= q;
      z *= q;
      this.foeX[i] = x;
      this.foeZ[i] = z;

      if (!out && d < CONFIG.tree.reach && this.gifts > 0 && this.queue <= 0 && !this.stress) {
        this.queue = this.rules.queue;
        const g = (this.foeGift[i] = Math.min(this.gifts, CONFIG.kinds[k][4]));
        this.gifts -= g;
        this.foeStun[i] = 0.35;
        this.emit(EVENT.grab, x, z, g, i);
      }
    }
  }

  /** Circles the tree, eats a present now and then, and gives anyone nearby a performance review. */
  private bossMove(i: number, d0: number, ux: number, uz: number, dt: number) {
    const v = this.foeSpeed[i];
    const want = CONFIG.boss.orbit;
    const inn = Math.max(-1, Math.min(1, d0 - want));
    const sx = -ux * inn + uz * (1 - Math.abs(inn));
    const sz = -uz * inn - ux * (1 - Math.abs(inn));
    const m = Math.hypot(sx, sz) || 1;

    if (this.reviewTimer <= 0) {
      this.foeX[i] += (sx / m) * v * dt;
      this.foeZ[i] += (sz / m) * v * dt;
    }

    if (this.reviewTimer > 0) {
      if ((this.reviewTimer -= dt) <= 0) {
        this.emit(EVENT.stomp, this.reviewX, this.reviewZ, CONFIG.boss.zone);
        const b = this.heldBall;

        if (
          Math.hypot(this.ballX[b] - this.reviewX, this.ballZ[b] - this.reviewZ) <
          CONFIG.boss.zone + this.ballRadius[b] * 0.4
        ) {
          const n = this.spillHeld(b, 6);
          this.dropPassengers(b, 999);
          this.ballRadius[b] = Math.max(CONFIG.ball.start, this.ballRadius[b] * 0.6);
          this.brake = 0.1;
          this.heldTime = this.boxTimer = 0;
          this.emit(EVENT.bonk, this.ballX[b], this.ballZ[b], this.ballRadius[b], n);
        }
      }
    } else if ((this.nextReviewIn -= dt) <= 0) {
      this.nextReviewIn = CONFIG.boss.review;
      this.reviewTimer = CONFIG.boss.warn;
      this.reviewX = this.ballX[this.heldBall];
      this.reviewZ = this.ballZ[this.heldBall];
      this.emit(EVENT.review, this.reviewX, this.reviewZ, CONFIG.boss.zone);
    }

    if (d0 < want + 0.4 && (this.nextGrabIn -= dt) <= 0) {
      this.nextGrabIn = CONFIG.boss.grab;

      if (this.gifts > 0) {
        this.gifts--;
        this.gone++;
        this.emit(EVENT.lost, this.foeX[i], this.foeZ[i], 1, 1);
      }
    }
  }

  // ---------- saving
  private static NUMS = [
    'stage',
    'gear',
    'time',
    'gifts',
    'gone',
    'recalled',
    'best',
    'throws',
    'good',
    'chain',
    'chainTimer',
    'chainAge',
    'shakes',
    'queue',
    'heldBall',
    'dirX',
    'dirZ',
    'brake',
    'heldTime',
    'boxTimer',
    'bonkPause',
    'nextEscapeIn',
    'foeCount',
    'randomState',
    'nextId',
    'snowCursor',
    'nextPackIn',
    'packAngle',
    'nextSledIn',
    'nextManagerIn',
    'nextSnowmanIn',
    'tiltX',
    'tiltZ',
    'tiltTargetX',
    'tiltTargetZ',
    'nextTiltIn',
    'reviewX',
    'reviewZ',
    'reviewTimer',
    'nextReviewIn',
    'nextGrabIn',
    'propCount',
  ] as const;
  private static BALLS = [
    'ballState',
    'ballX',
    'ballZ',
    'ballVelX',
    'ballVelZ',
    'ballRadius',
    'ballEnergy',
    'ballAge',
    'ballBounceCooldown',
    'ballPassengers',
    'ballBoxes',
    'ballSleds',
    'ballBaubles',
    'ballHits',
    'ballHasSplit',
    'ballPower',
    'ballHasLanded',
    'ballBounces',
    'ballBonus',
  ] as const;
  private static PROPS = [
    'propKind',
    'propState',
    'propX',
    'propZ',
    'propVelX',
    'propVelZ',
    'propTimer',
    'propPower',
    'propLitBy',
    'propRise',
  ] as const;
  private static FOES = [
    'foeX',
    'foeZ',
    'foeY',
    'foeVelX',
    'foeVelY',
    'foeVelZ',
    'foeTimer',
    'foeStun',
    'foeHealth',
    'foeShove',
    'foeSpeed',
    'foeRise',
    'foeKind',
    'foeState',
    'foeHitBy',
    'foeId',
    'foeGift',
  ] as const;

  save(): object {
    const me = this as any;
    const r = (a: ArrayLike<number>, n: number) =>
      Array.from({ length: n }, (_, i) => Math.round(a[i] * 1e5) / 1e5);
    const o: any = { snow: '', promised: this.promised.map((c) => [...c]) };

    for (const k of Sim.NUMS) {
      o[k] = me[k];
    }

    for (const k of Sim.BALLS) {
      o[k] = r(me[k], MAX_BALLS);
    }

    for (const k of Sim.FOES) {
      o[k] = r(me[k], this.foeCount);
    }

    for (const k of Sim.PROPS) {
      o[k] = r(me[k], MAX_PROPS);
    }

    for (let i = 0; i < this.snow.length; i++) {
      o.snow += Math.floor(this.snow[i] * 9.99);
    }

    return writeShortNames(o);
  }

  /** Rebuilds a saved run, or returns null if anything about it looks wrong. */
  static load(o: any): Sim | null {
    try {
      o = readShortNames(o);
      const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
      const whole = (x: number, lo: number, hi: number) =>
        Number.isInteger(x) && x >= lo && x <= hi;

      if (
        !Sim.NUMS.every((k) => num(o[k])) ||
        !whole(o.stage, 0, STAGES.length - 1) ||
        !whole(o.gear, 0, GEAR.length - 1)
      ) {
        return null;
      }

      const s = new Sim(1, o.stage, o.gear);
      const me = s as any;

      if (
        !whole(o.foeCount, 0, MAX_FOES) ||
        !whole(o.heldBall, 0, MAX_BALLS - 1) ||
        !whole(o.snowCursor, 0, s.snow.length - 1) ||
        !whole(o.gifts, 0, s.rules.gifts) ||
        !whole(o.gone, 0, s.rules.gifts - 1)
      ) {
        return null;
      }

      if (!Array.isArray(o.promised) && !s.rules.boss && o.recalled >= s.rules.quota) {
        o.recalled = s.rules.quota - 1;
      } // saved before called shots, when this stage asked for more: one more throw wins it

      if (
        o.time < 0 ||
        o.time > 3600 ||
        o.recalled < 0 ||
        (!s.rules.boss && o.recalled >= s.rules.quota) ||
        o.best < 0 ||
        Math.abs(Math.hypot(o.dirX, o.dirZ) - 1) > 0.01 ||
        Math.hypot(o.tiltX, o.tiltZ) > 1.1 ||
        Math.hypot(o.tiltTargetX, o.tiltTargetZ) > 1.1
      ) {
        return null;
      }

      const good = (a: any, n: number) =>
        Array.isArray(a) && a.length === n && a.every((x) => num(x) && Math.abs(x) < 1e7);

      if (
        !Sim.BALLS.every((k) => good(o[k], MAX_BALLS)) ||
        !Sim.FOES.every((k) => good(o[k], o.foeCount)) ||
        !Sim.PROPS.every((k) => good(o[k], MAX_PROPS)) ||
        o.propCount !== s.propCount
      ) {
        return null;
      }

      for (let i = 0; i < MAX_PROPS; i++) {
        if (
          o.propKind[i] !== s.propKind[i] ||
          !whole(o.propState[i], 0, 3) ||
          !whole(o.propPower[i], 0, 3) ||
          !whole(o.propLitBy[i], -1, MAX_BALLS - 1) ||
          Math.abs(o.propX[i]) > 9 ||
          Math.abs(o.propZ[i]) > 9
        ) {
          return null;
        }
      }

      if (typeof o.snow !== 'string' || o.snow.length !== s.snow.length || /[^0-9]/.test(o.snow)) {
        return null;
      }

      for (let b = 0; b < MAX_BALLS; b++) {
        if (
          !whole(o.ballState[b], 0, 3) ||
          (o.ballState[b] === BALL.held) !== (b === o.heldBall) ||
          (o.ballState[b] &&
            !(o.ballRadius[b] > 0 && o.ballRadius[b] <= CONFIG.ball.maxR + 0.01)) ||
          !whole(o.ballPassengers[b], 0, 999) ||
          !whole(o.ballPower[b], 0, 3) ||
          !whole(o.ballBounces[b], 0, 9) ||
          !whole(o.ballBonus[b], 0, 9999)
        ) {
          return null;
        }
      }

      let out = 0;

      for (let i = 0; i < o.foeCount; i++) {
        out += o.foeGift[i];

        if (
          !whole(o.foeKind[i], 0, KIND.boss) ||
          !whole(o.foeState[i], 0, 2) ||
          !whole(o.foeHitBy[i], -1, MAX_BALLS - 1) ||
          !whole(o.foeGift[i], 0, 2) ||
          Math.abs(o.foeX[i]) > 30 ||
          Math.abs(o.foeZ[i]) > 30
        ) {
          return null;
        }
      }

      if (
        out + o.gifts + o.gone !== s.rules.gifts ||
        (s.rules.boss && !o.foeKind.includes(KIND.boss))
      ) {
        return null;
      } // every present is somewhere

      for (const k of Sim.NUMS) {
        me[k] = o[k];
      }

      for (const k of [...Sim.BALLS, ...Sim.FOES, ...Sim.PROPS]) {
        me[k].set(o[k]);
      }

      s.ballPrevX.set(s.ballX);
      s.ballPrevZ.set(s.ballZ);
      s.foePrevX.set(s.foeX);
      s.foePrevZ.set(s.foeZ);
      s.foePrevY.set(s.foeY);

      for (let i = 0; i < s.snow.length; i++) {
        s.snow[i] = (s.mask[i] * Number(o.snow[i])) / 9;
      }

      if (Array.isArray(o.promised)) {
        for (let b = 0; b < MAX_BALLS; b++) {
          if (Array.isArray(o.promised[b])) {
            s.promised[b] = new Set(o.promised[b].filter(num).slice(0, MAX_FOES));
          }
        }
      }

      s.wasFull = s.isFull();
      s.wantX = s.dirX;
      s.wantZ = s.dirZ;
      return s;
    } catch {
      return null;
    }
  }

  private removeFoe(i: number) {
    const l = --this.foeCount;

    if (i !== l) {
      for (let a = 0; a < this.foeLists.length; a++) {
        this.foeLists[a][i] = this.foeLists[a][l];
      }
    }
  }
}
