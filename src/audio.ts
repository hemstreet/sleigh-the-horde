// Generated sound only: effects, and a music-box waltz that adds players as a haul grows. Weight lives at 150-600 Hz, because phone
// speakers lose anything deeper. The same rig runs live and in tests/sound.ts, which measures it offline, since nobody here can listen.
const SFX = [
  'gulp',
  'throw',
  'bigthrow',
  'pin',
  'boom',
  'burst',
  'bonk',
  'clank',
  'strike',
  'score',
  'full',
  'win',
  'lose',
  'bank',
  'jingle',
  'grab',
  'lost',
  'back',
  'tick',
  'tilt',
  'hurt',
  'shake',
  'splat',
  'caught',
  'press',
  'click',
  'heart',
] as const;
export type Name = (typeof SFX)[number];
const sin = (f: number, t: number) => Math.sin(6.2832 * f * t);
const noise = () => Math.random() * 2 - 1;
const RATE = 32000;
/** Steps of a minor scale with no wrong notes in it, so bounces, swallows and long chains climb in tune with the music. */
const LADDER = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
export const step = (n: number) =>
  2 ** (LADDER[Math.max(0, Math.min(LADDER.length - 1, Math.floor(n)))] / 12);
const GAP: Partial<Record<Name, number>> = {
  pin: 0.028,
  gulp: 0.05,
  boom: 0.06,
  clank: 0.1,
  bank: 0.05,
  burst: 0.05,
  lost: 0.1,
};

// the tune: sixteen bars of three, in quavers. Chords are root, third, fifth.
const o = 0;
const TUNE = [
  [74, o, 77, o, 81, o],
  [80, o, 81, o, 77, o],
  [79, o, 82, o, 79, o],
  [77, o, o, o, 74, o],
  [82, o, 81, o, 79, o],
  [79, o, 77, o, 76, o],
  [73, o, 76, o, 79, o],
  [81, o, o, o, o, o],
  [74, o, 77, o, 81, o],
  [84, o, 81, o, 77, o],
  [82, o, 79, o, 74, o],
  [81, o, 77, o, 74, o],
  [82, o, 81, 82, 81, 79],
  [76, o, 79, o, 73, o],
  [74, o, o, 69, 73, 76],
  [74, o, o, o, o, o],
];
const Dm = [50, 53, 57];
const Gm = [43, 58, 62];
const Bb = [46, 53, 58];
const A7 = [45, 55, 61];
const F = [41, 57, 60];
const CHORDS = [Dm, Dm, Gm, Dm, Bb, Gm, A7, A7, Dm, F, Gm, Dm, Bb, A7, Dm, A7];
const QUAVER = 0.172;
const MUSIC = 0.16;
const LOUD = 0.75;

export class Rig {
  ctx: BaseAudioContext;
  private out: GainNode;
  private tune: GainNode; // fades and ducks the music
  private musicVolume: GainNode; // the player's own setting
  private buf = {} as Record<string, AudioBuffer>;
  private last = {} as Record<Name, number>;
  held: Rumble;
  loose: Rumble;
  private at = 0;
  private n = 0;
  private on = false;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.tune = ctx.createGain();
    this.musicVolume = ctx.createGain();
    this.tune.gain.value = 0;
    const lim = ctx.createDynamicsCompressor();
    const round = ctx.createWaveShaper();
    const curve = new Float32Array(1025);
    lim.threshold.value = -14;
    lim.ratio.value = 12;
    lim.attack.value = 0.002;
    lim.release.value = 0.16;

    for (let i = 0; i < 1025; i++) {
      const x = i / 512 - 1;
      curve[i] =
        Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.34 * Math.tanh((Math.abs(x) - 0.6) / 0.34));
    }

    round.curve = curve; // never past 0.94, however many go off together
    this.out.connect(lim);
    this.tune.connect(this.musicVolume).connect(lim);
    lim.connect(round).connect(ctx.destination);
    this.out.gain.value = LOUD;
    this.voices();
    const nb = ctx.createBuffer(1, RATE * 2, RATE);
    const d = nb.getChannelData(0);
    let w = 0;

    for (let i = 0; i < d.length; i++) {
      w = w * 0.86 + noise() * 0.5;
      d[i] = w * (0.6 + 0.4 * Math.sin((i / d.length) * 6.2832 * 14));
    } // crunchy, one lump per turn

    this.held = new Rumble(ctx, nb, this.out);
    this.loose = new Rumble(ctx, nb, this.out);
  }

  private make(name: string, dur: number, f: (t: number, k: number) => number) {
    const b = this.ctx.createBuffer(1, Math.ceil(dur * RATE), RATE);
    const d = b.getChannelData(0);

    for (let i = 0; i < d.length; i++) {
      const t = i / RATE;
      const k = t / dur;
      d[i] = f(t, k) * Math.min(1, t * 500) * (1 - k);
    }

    this.buf[name] = b;
  }

  private voices() {
    const m = this.make.bind(this);
    const e = Math.exp;
    let w = 0;
    const soft = (k: number) => (w += (noise() - w) * k); // noise with the hiss taken off
    m(
      'gulp',
      0.17,
      (t, k) =>
        sin(260 + 380 * k * k, t) * 0.55 * (k < 0.12 ? k * 8 : 1) + soft(0.3) * 0.35 * (1 - k),
    );
    m('press', 0.07, (t, k) => soft(0.35) * 0.5 + sin(190 - 60 * k, t) * 0.2);
    m(
      'throw',
      0.28,
      (t, k) => soft(0.25 + 0.3 * k) * 0.9 * Math.sin(3.14 * k) + sin(420 - 230 * k, t) * 0.28,
    );
    m(
      'bigthrow',
      0.6,
      (t, k) =>
        soft(0.35 - 0.2 * k) * 1.1 * Math.sin(3.14 * Math.min(1, k * 1.6)) +
        (sin(210 - 110 * k, t) + sin(420 - 220 * k, t) * 0.5) * 0.5 * e(-t * 3),
    );
    m(
      'pin',
      0.13,
      (t, k) =>
        (sin(622, t) + sin(1310, t) * 0.5) * 0.32 * (1 - k) +
        noise() * 0.35 * (k < 0.07 ? 1 : 0) +
        soft(0.5) * 0.25 * (1 - k),
    ); // a biscuit snapping
    m(
      'boom',
      0.5,
      (t, k) => soft(0.5 - 0.4 * k) * 1.3 * e(-t * 5) + sin(190 - 120 * k, t) * 0.6 * e(-t * 4),
    );
    m(
      'burst',
      0.6,
      (t, k) => soft(0.6 - 0.4 * k) * 1.2 * (1 - k) ** 2 + sin(240 - 170 * k, t) * 0.5 * e(-t * 4),
    );
    m(
      'bonk',
      0.35,
      (t, k) => Math.sign(sin(165 - 60 * k, t)) * 0.22 + sin(330 - 120 * k, t) * 0.45,
    );
    m(
      'clank',
      0.45,
      (t, k) =>
        (sin(530, t) + sin(797, t) + sin(1190, t) * 0.8) * 0.22 * e(-t * 7) +
        noise() * 0.3 * (k < 0.05 ? 1 : 0),
    );
    m('score', 0.24, (t, k) => sin(k < 0.4 ? 587 : 880, t) * 0.3 * e(-t * 4));
    m('strike', 0.95, (t) => {
      const f = [294, 349, 440, 587, 698, 880][Math.min(5, Math.floor(t * 12))];
      return (sin(f, t) + sin(f * 2, t) * 0.5 + sin(f * 3, t) * 0.2) * 0.34;
    });
    m('full', 0.32, (t) => (sin(9, t) > 0 ? sin(880, t) : sin(698, t)) * 0.3);
    // the star of the show: a thick glass bowl struck by a snowball. The ladder raises it a step per bounce.
    m(
      'bank',
      0.75,
      (t, k) =>
        (sin(587, t) +
          sin(587 * 2.32, t) * 0.5 * e(-t * 6) +
          sin(587 * 4.25, t) * 0.22 * e(-t * 12)) *
          0.55 *
          e(-t * 5) +
        sin(170 - 60 * k, t) * 0.6 * e(-t * 22) +
        noise() * 0.3 * e(-t * 90),
    );
    m(
      'splat',
      0.3,
      (t, k) => soft(0.22) * 1.6 * e(-t * 12) + sin(230 - 130 * k, t) * 0.3 * e(-t * 14),
    );
    m(
      'caught',
      0.4,
      (t) =>
        (sin(t < 0.11 ? 440 : 587, t) + sin(t < 0.11 ? 880 : 1175, t) * 0.3) * 0.36 * e(-t * 4) +
        sin(150, t) * 0.4 * e(-t * 20),
    );
    m(
      'jingle',
      0.55,
      (t, k) =>
        (sin(1568, t) + sin(2349, t) * 0.6 + sin(3136, t) * 0.3) * 0.25 * e(-t * 5) +
        noise() * 0.4 * (k < 0.12 ? 1 : 0),
    );
    m(
      'grab',
      0.26,
      (t, k) => (sin(k < 0.45 ? 698 : 494, t) + sin(k < 0.45 ? 1397 : 988, t) * 0.3) * 0.34,
    );
    m('lost', 0.6, (t, k) => (sin(440 - 220 * k, t) + sin(446 - 226 * k, t) * 0.6) * 0.3);
    m('back', 0.4, (t) => {
      const f = [587, 698, 880][Math.min(2, Math.floor(t * 9))];
      return (sin(f, t) + sin(f * 2, t) * 0.3) * 0.32;
    });
    m('tick', 0.05, (t, k) => (sin(1900, t) + noise() * 0.3) * 0.35 * (1 - k));
    m('click', 0.06, (t, k) => (sin(520, t) + sin(1240, t) * 0.4) * 0.4 * (1 - k));
    m(
      'heart',
      0.36,
      (t) => sin(150, t) * 0.8 * (e(-t * 30) + (t > 0.15 ? e(-(t - 0.15) * 26) * 0.7 : 0)),
    );
    m('tilt', 0.9, (t, k) => sin(180 + 90 * Math.sin(3.14 * k), t) * 0.4 + soft(0.2) * 0.4);
    m(
      'hurt',
      0.9,
      (t, k) =>
        soft(0.5) * 0.8 * (1 - k) ** 3 + Math.sign(sin(220 - 150 * k, t)) * 0.2 + sin(130, t) * 0.3,
    );
    m(
      'shake',
      0.9,
      (t, k) =>
        soft(0.6) * 0.5 * Math.abs(Math.sin(t * 22)) +
        sin(1318 + 200 * Math.sin(t * 40), t) * 0.08 * (1 - k),
    );
    m('win', 1.6, (t) => {
      const f = [294, 440, 587, 440, 587, 740, 880][Math.min(6, Math.floor(t * 7))];
      return (sin(f, t) + sin(f * 2, t) * 0.4 + sin(f * 1.26, t) * (t > 0.86 ? 0.4 : 0)) * 0.28;
    });
    m('lose', 1.5, (t) => {
      const f = [294, 277, 262, 220][Math.min(3, Math.floor(t * 3.6))];
      return (sin(f, t) + sin(f * 1.005, t) + sin(f * 2, t) * 0.4) * 0.22;
    });
    // the players
    m(
      'box',
      1.1,
      (t) =>
        (sin(440, t) * e(-t * 4) +
          sin(440 * 3.98, t) * 0.3 * e(-t * 11) +
          sin(440 * 7.1, t) * 0.1 * e(-t * 25)) *
        0.8,
    );
    m(
      'pluck',
      0.5,
      (t) =>
        (sin(220, t) +
          sin(440, t) * 0.55 * e(-t * 6) +
          sin(660, t) * 0.35 * e(-t * 10) +
          sin(880, t) * 0.2 * e(-t * 14)) *
        0.6 *
        e(-t * 7),
    );
    m(
      'bells',
      0.13,
      (t) => (sin(4100, t) + sin(5230, t) + sin(6410, t) * 0.8 + noise() * 0.6) * 0.22 * e(-t * 24),
    );
    m('brush', 0.16, (t) => noise() * 0.5 * e(-t * 20));
    m(
      'drum',
      0.45,
      (t, k) => (sin(150 - 35 * k, t) + sin(300 - 60 * k, t) * 0.4) * 0.8 * e(-t * 8),
    );
    m('horn', 0.62, (t, k) => {
      let v = 0;

      for (let h = 1; h < 7; h++) {
        v += (sin(220 * h, t) / h) * e(-(h - 1) * (0.25 + k));
      }

      return v * 0.4 * Math.min(1, t * 16);
    });
  }

  play(name: Name, rate = 1, gain = 1, at = this.ctx.currentTime) {
    if (at - (this.last[name] ?? -1) < (GAP[name] ?? 0)) {
      return;
    }

    this.last[name] = at;
    this.voice(name, rate, gain, at, this.out);
  }

  private voice(name: string, rate: number, gain: number, at: number, to: AudioNode) {
    const s = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    s.buffer = this.buf[name];
    s.playbackRate.value = rate;
    g.gain.value = gain;
    s.connect(g).connect(to);
    s.start(at);
  }

  /** Books the next moment of music. level 0 is the music box alone, 1 is everybody. edge: somebody is running off with a present, or the boss is in. */
  music(level: number, edge: boolean, now = this.ctx.currentTime, ahead = 0.14) {
    if (!this.on) {
      this.on = true;
      this.tune.gain.setTargetAtTime(MUSIC, now, 0.25);
    }

    if (this.at < now - 0.05) {
      this.at = now + 0.04;
    }

    while (this.at < now + ahead) {
      const bar = Math.floor(this.n / 6) % 16;
      const q = this.n % 6;
      const c = CHORDS[bar];
      const t = this.at;
      const v = (n: string, midi: number, base: number, g: number) =>
        this.voice(n, 2 ** ((midi - base) / 12), g, t, this.tune);
      const note = TUNE[bar][q];

      if (note) {
        v('box', note, 69, 0.5);

        if (level > 0.62) {
          v('box', note + 12, 69, 0.22);
        }
      }

      if (level > 0.18) {
        if (q === 0) {
          v('pluck', c[0], 57, 0.75);
        } else if (q % 2 === 0) {
          v('pluck', c[1], 57, 0.32);
          v('pluck', c[2], 57, 0.32);
        }
      }

      if (level > 0.36) {
        if (q % 2 === 0) {
          this.voice('bells', 1, q ? 0.28 : 0.5, t, this.tune);
        }

        if (q > 0) {
          this.voice('brush', 1, q === 2 || q === 4 ? 0.3 : 0.1, t, this.tune);
        }
      }

      if (level > 0.55) {
        if (q === 0) {
          this.voice('drum', 1, 0.7, t, this.tune);
        }

        if (q === 5 && bar % 2) {
          this.voice('drum', 1.3, 0.4, t, this.tune);
        }
      }

      if (level > 0.74 && q === 0) {
        v('horn', c[1], 57, 0.5);
        v('horn', c[2], 57, 0.42);
      }

      if (edge) {
        v('pluck', q % 2 ? 68 : 69, 57, 0.2);
      } // two notes that shouldn't be neighbours

      this.n++;
      this.at += QUAVER * (edge ? 0.94 : 1);
    }
  }

  hush() {
    if (this.on) {
      this.on = false;
      this.tune.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    }
  }

  /** The music steps back for a big moment, then returns. */
  duck(at = this.ctx.currentTime) {
    if (!this.on) {
      return;
    }

    const g = this.tune.gain;
    g.cancelScheduledValues(at);
    g.setTargetAtTime(MUSIC * 0.35, at, 0.02);
    g.setTargetAtTime(MUSIC, at + 0.45, 0.3);
  }

  /** Both from 0 to 1. Squared, because that is how evenly spaced steps sound to an ear. */
  volume(music: number, effects: number) {
    const now = this.ctx.currentTime;
    this.musicVolume.gain.setTargetAtTime(music ** 2, now, 0.015);
    this.out.gain.setTargetAtTime(LOUD * effects ** 2, now, 0.015);
  }
}

class Rumble {
  // a looping crunch whose pitch and loudness follow a ball
  private g: GainNode;
  private f: BiquadFilterNode;
  private s: AudioBufferSourceNode;
  private ctx: BaseAudioContext;

  constructor(ctx: BaseAudioContext, b: AudioBuffer, out: AudioNode) {
    this.ctx = ctx;
    this.s = ctx.createBufferSource();
    this.s.buffer = b;
    this.s.loop = true;
    this.f = ctx.createBiquadFilter();
    this.f.type = 'bandpass';
    this.f.Q.value = 1.1;
    this.g = ctx.createGain();
    this.g.gain.value = 0;
    this.s.connect(this.f).connect(this.g).connect(out);
    this.s.start();
  }

  set(speed: number, r: number, k: number, t = this.ctx.currentTime) {
    this.g.gain.setTargetAtTime(speed < 0.5 ? 0 : Math.min(1.4, 0.1 + r * 0.55) * k, t, 0.05);
    this.f.frequency.setTargetAtTime(750 - r * 235 + speed * 6, t, 0.06);
    this.s.playbackRate.setTargetAtTime(Math.max(0.35, speed / (4 + r * 5)), t, 0.06);
  }
}

// ---------- the live one
let ctx: AudioContext | null = null;
let rig: Rig | null = null;
let muted = false;
let musicLevel = 1;
let effectsLevel = 1;
const live = () => !!rig && !muted && ctx!.state === 'running';

const applyVolume = () => rig?.volume(muted ? 0 : musicLevel, muted ? 0 : effectsLevel);

/** The player's two sliders, each from 0 to 1. */
export function setVolume(music: number, effects: number) {
  musicLevel = music;
  effectsLevel = effects;
  applyVolume();
}

export function mute(on: boolean) {
  muted = on;
  applyVolume();

  if (on) {
    rig?.hush();
  }
}

export function unlock() {
  if (!ctx) {
    try {
      ctx = new AudioContext();
      rig = new Rig(ctx);
      applyVolume();
    } catch {
      return;
    }
  }

  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
  }
}

export function rumble(speed: number, r: number, looseSpeed: number, looseR: number) {
  if (rig) {
    rig.held.set(speed, r, 0.5);
    rig.loose.set(looseSpeed, looseR, 0.8);
  }
}

export function play(name: Name, rate = 1, gain = 1) {
  if (live()) {
    rig!.play(name, rate, gain);
  }
}

export function music(level: number, edge: boolean) {
  if (live()) {
    rig!.music(level, edge);
  }
}

export const hush = () => rig?.hush();

export const duck = () => {
  if (live()) {
    rig!.duck();
  }
};
