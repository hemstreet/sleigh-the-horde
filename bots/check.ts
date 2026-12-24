// npm run bots: every gate, on every stage. The plans run in four processes side by side. node bots/check.ts [runs] [stage 1-6]
import { spawn } from 'node:child_process';
import { CONFIG, KIND, STAGES } from '../src/config.ts';
import { BALL, EVENT, Sim } from '../src/sim.ts';
import { Bot, type Style } from '../src/bot.ts';
import { Steady, type Plan } from './steady.ts';
interface Row {
  stage: number;
  style: string;
  win: number;
  t: number;
  rec: number;
  best: number;
  gone: number;
  good: number;
  hit: number;
  throws: number;
  per: number;
  bounce: number;
  stars: number[];
}
/** One trick each: the same hands and aim as the mixed player, one fixed rule for letting go. */
const TRICKS: Style[] = [
  'tiny',
  'full',
  'size0.7',
  'size0.9',
  'size1.1',
  'size1.3',
  'timer2',
  'timer3',
  'timer4',
  'timer5',
  'orbit',
];
const STYLES: Style[] = ['mixed', ...TRICKS, 'hoard', 'idle'];
/** The same question put to a second player with steadier hands and a simpler head: does aiming beat not thinking? */
const MINDLESS: Plan[] = ['vacuum', 'guard', 'guardaim', 'catch', 'tiny', 'full', 'random'];
const STEADY = ['human', ...MINDLESS].map((p) => `steady ${p}`);
const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];

function measure(stage: number, style: string, runs: number): Row {
  let hit = 0;
  let bounced = 0;
  const aboard = new Int32Array(CONFIG.max.balls);
  let win = 0;
  let good = 0;
  let throws = 0;
  let mins = 0;
  let tot = 0;
  const t: number[] = [];
  const rec: number[] = [];
  const best: number[] = [];
  const gone: number[] = [];
  const stars = [0, 0, 0, 0];

  for (let seed = 1; seed <= runs; seed++) {
    const s = new Sim(seed, stage);
    const b = style.startsWith('steady ')
      ? new Steady(style.slice(7) as Plan, seed)
      : new Bot(style as Style, seed);

    while (s.phase === 'play' && s.time < 300) {
      b.act(s);
      s.tick();

      for (let e = 0; e < s.eventCount; e++) {
        const i = s.eventIndex[e];

        if (s.eventType[e] === EVENT.release) {
          aboard[i] = s.ballPassengers[i];
        } else if (s.eventType[e] === EVENT.score) {
          if (s.eventValue[e] - aboard[i] >= 6) {
            hit++;
          }

          if (s.eventValue[e] >= 6 && s.ballBonus[i]) {
            bounced++;
          }
        }
      }

      s.eventCount = 0;
    }

    if (s.phase === 'won') {
      win++;
    }

    stars[s.stars()]++;
    good += s.good;
    throws += s.throws;
    mins += s.time / 60;
    tot += s.recalled;
    t.push(s.time);
    rec.push(s.recalled);
    best.push(s.best);
    gone.push(s.gone);
  }

  return {
    stage,
    style,
    win: win / runs,
    t: med(t),
    rec: med(rec),
    best: med(best),
    gone: med(gone),
    good: good / mins,
    hit: hit / mins,
    throws: throws / mins,
    per: throws ? tot / throws : 0,
    bounce: good ? bounced / good : 0,
    stars,
  };
}

if (process.argv[2] === 'part') {
  const [, , , runs, ...jobs] = process.argv;

  for (const j of jobs) {
    const [stage, style] = j.split(':');
    console.log(JSON.stringify(measure(Number(stage), style, Number(runs))));
  }

  process.exit(0);
}

const runs = Number(process.argv[2]) || 100;
const only = Number(process.argv[3]) || 0;
const stages = STAGES.map((_, i) => i).filter((i) => !only || i === only - 1);
const jobs = stages.flatMap((st) => [...STYLES, ...STEADY].map((s) => `${st}:${s}`));
const rows: Row[] = [];
await Promise.all(
  [0, 1, 2, 3].map(
    (k) =>
      new Promise<void>((done, fail) => {
        const p = spawn(
          process.execPath,
          [
            '--no-warnings',
            import.meta.filename,
            'part',
            String(runs),
            ...jobs.filter((_, i) => i % 4 === k),
          ],
          { stdio: ['ignore', 'pipe', 'inherit'] },
        );
        let out = '';
        p.stdout.on('data', (d) => {
          out += d;
        });
        p.on('close', (c) => {
          if (c) {
            fail(new Error('part failed'));
          } else {
            rows.push(
              ...out
                .trim()
                .split('\n')
                .filter(Boolean)
                .map((l) => JSON.parse(l)),
            );
            done();
          }
        });
      }),
  ),
);
const at = (st: number, s: string) => rows.find((r) => r.stage === st && r.style === s)!;
const pc = (x: number) => `${(x * 100).toFixed(0)}%`;

for (const st of stages) {
  console.log(`\n${st + 1}. ${STAGES[st].name}`);

  for (const s of [...STYLES, ...STEADY]) {
    const r = at(st, s);
    console.log(
      `  ${s.padEnd(15)} wins ${pc(r.win).padStart(4)}  ${r.t.toFixed(0).padStart(3)} s  recalled ${String(r.rec).padStart(3)}  lost ${r.gone}  haul ${String(r.best).padStart(2)}  a minute: ${r.good.toFixed(1)} satisfying (${r.hit.toFixed(1)} on hits alone) of ${r.throws.toFixed(1)} throws, ${r.per.toFixed(1)} each  ${pc(r.bounce)} of the satisfying ones hit after a bounce  stars 0-3: ${r.stars.join('/')}`,
    );
  }
}

// direct cases: one throw at a rack with a manager behind it
function bowl(r: number) {
  const s = new Sim(1);
  s.foeCount = s.propCount = 0;

  for (let k = 0; k < 4; k++) {
    for (let c = 0; c <= k; c++) {
      s.addFoe(KIND.ginger, -4 + (c - k / 2) * 0.86, 1.6 - k * 0.75);
    }
  }

  s.addFoe(KIND.brute, -4, -3.2);
  s.ballRadius[s.heldBall] = r;
  s.ballX[s.heldBall] = -4;
  s.ballZ[s.heldBall] = 4.2;
  s.dirX = s.wantX = 0;
  s.dirZ = s.wantZ = -1;
  s.hold = true;
  s.release();
  let c = 0;

  for (let i = 0; i < 160; i++) {
    s.tick();

    for (let e = 0; e < s.eventCount; e++) {
      if (s.eventType[e] === EVENT.score) {
        c = Math.max(c, s.eventValue[e]);
      }
    }

    s.eventCount = 0;
  }

  return { c, brute: ![...s.foeKind.slice(0, s.foeCount)].includes(KIND.brute) };
}

/** Seconds until a thief 3 m away, behind you and nearly at the rim, is gone. */
function save(r: number) {
  const s = new Sim(1);
  s.foeCount = s.propCount = 0;
  const i = s.addFoe(KIND.ginger, 2.4, 3.2);
  const id = s.foeId[i];
  s.foeGift[i] = 1;
  s.gifts--;
  s.ballRadius[s.heldBall] = r;
  s.ballX[s.heldBall] = -0.5;
  s.ballZ[s.heldBall] = 3.4;
  s.dirX = -0.7;
  s.dirZ = -0.7;
  s.hold = true;

  for (let k = 0; k < 200; k++) {
    const b = s.heldBall;
    const j = [...s.foeId.slice(0, s.foeCount)].indexOf(id);

    if (j < 0 || s.foeState[j] !== 0) {
      return s.gone ? 99 : s.time;
    }

    const dx = s.foeX[j] - s.ballX[b];
    const dz = s.foeZ[j] - s.ballZ[b];
    const d = Math.hypot(dx, dz);
    s.wantX = dx / d;
    s.wantZ = dz / d;

    if (s.hold && s.ballState[b] === BALL.held && (s.dirX * dx) / d + (s.dirZ * dz) / d > 0.99) {
      s.release();
    }

    s.tick();
  }

  return 99;
}

/** The regional manager against one throw with this many boxes in it. */
function boss(boxes: number) {
  const s = new Sim(1, 5);
  const b = s.heldBall;
  s.foeCount = s.propCount = 0;
  s.addFoe(KIND.boss, 0, -3.5);
  s.ballRadius[b] = 1.5;
  s.ballPassengers[b] = 6;
  s.ballBoxes[b] = boxes;
  s.ballX[b] = 4.5;
  s.ballZ[b] = -3.5;
  s.dirX = -1;
  s.dirZ = 0;
  s.hold = true;
  s.release();

  for (let i = 0; i < 60; i++) {
    s.tick();
  }

  return CONFIG.boss.hits - s.foeHealth[0];
}

/** Trick shots: five toys somewhere on the far side of the tree from a straight throw. Somebody who can see the arrows picks a line that comes off the glass first, then aims
 *  about 10 degrees off. Against the same throw in any old direction. A hit counts only after the bounce, and only with three or more. */
function trick(aimed: boolean, r: number, tries = 400) {
  const rng = new Sim(aimed ? 77 : 78, 0);
  let won = 0;

  const shot = (x: number, z: number, gx: number, gz: number, a: number) => {
    const s = new Sim(1);
    s.foeCount = s.propCount = 0;

    for (const [i, j] of [
      [0, 0],
      [0.6, 0.3],
      [-0.6, 0.3],
      [0.3, -0.6],
      [-0.3, -0.6],
    ]) {
      const e = s.addFoe(KIND.ginger, gx + i, gz + j);
      s.foeStun[e] = 9;
    }

    const b = s.heldBall;
    s.ballRadius[b] = r;
    s.ballX[b] = x;
    s.ballZ[b] = z;
    s.dirX = s.wantX = Math.sin(a);
    s.dirZ = s.wantZ = Math.cos(a);
    s.hold = true;
    s.release();

    for (let k = 0; k < 170; k++) {
      s.tick();
    }

    return s.ballBonus[b] >= 3;
  };

  for (let t = 0; t < tries; t++) {
    const p = rng.rand() * 6.283;
    const q = p + 1.6 + rng.rand() * 3;
    const x = Math.sin(p) * 3.4;
    const z = Math.cos(p) * 3.4;
    const gx = Math.sin(q) * 3.6;
    const gz = Math.cos(q) * 3.6;
    let a = rng.rand() * 6.283;

    if (aimed) {
      // the middle of the widest run of lines that work
      const ok = Array.from({ length: 72 }, (_, i) => shot(x, z, gx, gz, (i / 72) * 6.283));
      let top = 0;

      for (let i = 0; i < 72; i++) {
        let n = 0;

        while (n < 72 && ok[(i + n) % 72]) {
          n++;
        }

        if (n > top) {
          top = n;
          a = ((i + (n - 1) / 2) / 72) * 6.283;
        }
      }

      a += (rng.rand() + rng.rand() + rng.rand() - 1.5) * 1.15 * 0.3;
    }

    if (shot(x, z, gx, gz, a)) {
      won++;
    }
  }

  return won / tries;
}

const aimed = trick(true, 1.2, 150);
const luck = trick(false, 1.2);
const big = bowl(1.5);
const small = bowl(0.5);
const fast = save(0.5);
const slow = save(1.5);
console.log(
  `\none throw at a rack of 10 and a manager: big ${big.c}${big.brute ? ' and the manager' : ''}, small ${small.c}\nthief behind you: small ${fast.toFixed(2)} s, big ${slow === 99 ? 'too late' : slow.toFixed(2) + ' s'}`,
);
const checks: [string, boolean][] = [
  [
    'a big throw clears a rack and flattens the manager, a small one does not',
    big.c >= 10 && big.brute && small.c < 7 && !small.brute,
  ],
  ['a small ball stops a thief clearly sooner than a big one', fast + 0.3 < slow],
  [
    `a bounce can be aimed: ${pc(aimed)} into a chosen group, ${pc(luck)} by luck`,
    aimed > luck * 1.5,
  ],
  ['the regional manager only feels boxes', boss(0) === 0 && boss(1) === 1 && boss(3) === 2],
];

for (const st of stages) {
  const m = at(st, 'mixed');
  const n = `stage ${st + 1}`;
  const top = TRICKS.map((s) => at(st, s)).sort((a, b) => b.win - a.win)[0];
  checks.push(
    st
      ? [`${n}: winnable but not given away, 25-60% (${pc(m.win)})`, m.win >= 0.25 && m.win <= 0.6]
      : [`${n}: usually won first try, 70%+ (${pc(m.win)})`, m.win >= 0.7],
  );
  checks.push([
    `${n}: doing nothing, and never letting go, always lose`,
    at(st, 'idle').win === 0 && at(st, 'hoard').win === 0,
  ]);
  checks.push([
    `${n}: mixed throws beat always waiting for a full ball (${pc(m.win)} to ${pc(at(st, 'full').win)})`,
    m.win > at(st, 'full').win,
  ]);
  checks.push([
    `${n}: tiny throws alone usually lose, under 35% (${pc(at(st, 'tiny').win)})`,
    at(st, 'tiny').win < 0.35,
  ]);

  if (st) {
    checks.push([
      `${n}: no one-trick plan beats varied play (best is ${top.style}, ${pc(top.win)}, against ${pc(m.win)})`,
      top.win < m.win,
    ]);
  }

  checks.push([`${n}: bounces matter in most good throws (${pc(m.bounce)})`, m.bounce > 0.5]);
  checks.push([`${n}: 4+ satisfying throws a minute (${m.good.toFixed(1)})`, m.good >= 4]);
  const w = at(st, 'steady human');
  const dull = MINDLESS.map((p) => at(st, `steady ${p}`)).sort((a, b) => b.win - a.win)[0];
  checks.push([
    `${n}: flailing at random loses, under 5% (${pc(at(st, 'steady random').win)})`,
    at(st, 'steady random').win < 0.05,
  ]);

  if (st) {
    checks.push([
      `${n}: with steadier hands, aiming (${pc(w.win)}) beats every plan that doesn't (best is ${dull.style.slice(7)}, ${pc(dull.win)})`,
      dull.win < w.win,
    ]);
  }
}

// kept from the toy
const f = at(stages[0], 'full');
const y = at(stages[0], 'tiny');
const m0 = at(stages[0], 'mixed');

if (!only) {
  checks.push(
    [
      'small quick throws are not the best plan',
      STAGES.every((_, i) => at(i, 'tiny').win < at(i, 'mixed').win),
    ],
    ['mixed play can be won and lost', m0.win > 0.15 && m0.win < 0.95],
    [
      `tiny throws alone usually lose (${pc(stages.reduce((a, i) => a + at(i, 'tiny').win, 0) / stages.length)} over all stages; stage 1 alone ${pc(y.win)})`,
      stages.reduce((a, i) => a + at(i, 'tiny').win, 0) / stages.length < 0.35,
    ],
    [
      `later stages are harder than the first (full ball on stage 1: ${pc(f.win)})`,
      stages.slice(1).every((i) => at(i, 'mixed').win < m0.win),
    ],
  );
}

console.log('');

for (const [n, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`);
}

process.exit(checks.every((c) => c[1]) ? 0 : 1);
