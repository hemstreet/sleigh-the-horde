import { CONFIG, GEAR, KIND, STAGES } from './config.ts';
import { BALL, EVENT, PAID, POWER, Sim } from './sim.ts';
import { Bot, DEMO } from './bot.ts';
import { View } from './view.ts';
import { flush, kept, onNewer, open, setRun, total, where, write } from './save.ts';
import { duck, hush, music, mute, play, Rig, rumble, setVolume, step, unlock } from './audio.ts';

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const args = new URLSearchParams(location.search);
const stress = args.has('stress');
const demoAsked = args.has('demo');
const speed = Math.min(8, Number(args.get('speed')) || 1);
const game = $('#game');
const plate = $('#plate');
const hud = $('#hud');
const pauseBtn = $('#pause');
const giftsEl = $('#gifts');
const totalEl = $('#total');
const screenEl = $('#screen');
const stick = $('#stick');
const knob = $('#stick i');
const cry = $('#cry');
const hint = $('#hint');
const stats = $('#stats');
const shakeBtn = $('#shake');
const muteBtn = $('#mute');
const haulEl = $('#haul');
const marks = [...document.querySelectorAll<HTMLElement>('.mark')];
const tags = [...document.querySelectorAll<HTMLElement>('.tag')];
const view = new View($<HTMLCanvasElement>('#view'));
view.renderer.domElement.addEventListener('webglcontextlost', () => location.reload());

/** title: a bot rolls behind the name until you touch it. */
type State = 'title' | 'run' | 'over';
let auto = args.has('autoplay');
let demo = false;
let state: State = 'title';
let paused = false;
let menu = false;
let shownAt = 0;
let overDue = 0;
let sim!: Sim;
let bot = new Bot('mixed');
let slowTime = 0;
let slowFactor = 1;
let savedAt = 0;
let stage = Math.max(
  0,
  Math.min(STAGES.length - 1, (Number(args.get('stage')) || open(kept) + 1) - 1),
);
/** Where the title starts you: the next unplayed stage, or the one in the address. */
const first = () =>
  args.has('stage')
    ? Math.max(0, Math.min(STAGES.length - 1, Number(args.get('stage')) - 1 || 0))
    : open(kept);
const seedOf = () => Number(args.get('seed')) || Math.floor(Math.random() * 1e9);

const newSim = (n = stage, gear = kept.gear) => {
  sim = new Sim(seedOf(), n, gear, stress);
  view.reset();
};

const starRow = (n: number) =>
  [0, 1, 2].map((i) => `<i class="star${i < n ? ' on' : ''}"></i>`).join('');

/** Real play on screen: not a title, not the card at the end of the trailer. */
const live = () => state === 'run' && !(demo && screenEl.className);

function show(html: string, end = false) {
  game.classList.toggle('menu', end);
  cry.className = '';

  for (const m of marks) {
    m.className = 'mark';
  }

  screenEl.innerHTML = html;
  screenEl.className = end ? 'on end' : 'on';
  shownAt = performance.now();
  say('');
}

function title() {
  state = 'title';
  paused = menu = false;
  hud.hidden = true;
  pauseBtn.hidden = true;
  shakeBtn.hidden = true;
  const n = first();
  const begun = total(kept) > 0 || n > 0;
  show(
    `<h3>Sleigh the Horde</h3><h1>Snowball<br>of Doom</h1><div class="gap"></div>${begun ? `<div class="row"><div class="go" data-play="${n}">Play ${n + 1}: ${STAGES[n].name}</div></div><div class="alt" data-list>All shifts</div>` : '<div class="go">Tap to play</div>'}`,
  );
}

/** Every stage, its stars, and the one thing you may take with you. */
function list() {
  const top = open(kept);
  const all = total(kept);
  menu = true;
  paused = false;
  state = 'title';
  hud.hidden = pauseBtn.hidden = shakeBtn.hidden = true;
  show(
    `${kept.run ? '<div class="alt" data-back>Back to work</div>' : '<h1>Shifts</h1>'}<div id="stages">${STAGES.map((s, i) => `<button class="stage" data-play="${i}"${i > top ? ' disabled' : ''}><b>${i + 1}</b><span>${s.name}<small>${i > top ? 'Finish the one before' : kept.stars[i] ? `Best haul ${kept.haul[i]}, best time ${clockText(kept.time[i])}` : s.memo}</small></span>${starRow(kept.stars[i])}</button>`).join('')}</div>
<p class="quiet">Take one with you. ${all} of ${STAGES.length * 3} stars</p><div id="gear">${GEAR.map((g, i) => `<button class="gear${kept.gear === i ? ' on' : ''}" data-gear="${i}"${all < g.stars ? ' disabled' : ''}>${g.name}<small>${all < g.stars ? `At ${g.stars} stars` : g.what}</small></button>`).join('')}</div>`,
    true,
  );
}

const clockText = (t: number) =>
  `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const KEPT = {
  account: 'Saved to your account.',
  browser: 'Saved in this browser.',
  nowhere: 'Saving is blocked here: this run ends when you close the page.',
};

const onPhone = matchMedia('(pointer: coarse)').matches;
const slider = (id: 'music' | 'effects', name: string) =>
  `<label class="volume" data-volume="${id}"><span>${name}</span><input type="range" min="0" max="100" step="5" value="${kept[id]}" style="--fill:${kept[id]}%" aria-label="${name} volume"></label>`;

/** Back to work or start over: shown when paused, and when an unfinished run is found. */
function choice(head: string) {
  show(
    `<h1>${head}</h1><p>${sim.stage + 1}: ${sim.rules.name}. ${sim.recalled} recalled, ${sim.gone} lost.</p><div class="go">Back to work</div><div class="alt" data-again>Start over</div><div class="alt" data-list>All shifts</div><div id="volumes">${slider('music', 'Music')}${slider('effects', 'Effects')}</div><p class="quiet">${onPhone ? 'No sound? Check silent mode.<br>' : ''}${KEPT[where()]}</p>`,
    true,
  );
  paused = true;
  state = 'run';
  stage = sim.stage;
  hud.hidden = false;
  pauseBtn.hidden = true;
  shakeBtn.hidden = true;
  hudKey = -1;
  updateHud();
}

/** Offers the unfinished run if there is a sound one. */
function offerSaved(): boolean {
  const d = kept.run;

  if (!d) {
    return false;
  }

  const s = Sim.load(d.sim);

  if (!s) {
    setRun(null);
    return false;
  }

  sim = s;
  view.restore(s, d.riders);
  unspentTime = slowTime = overDue = 0;
  choice('Unfinished<br>business');
  return true;
}

const saving = () => state === 'run' && !auto && !demo && !stress && sim.phase === 'play';

function save() {
  if (saving()) {
    setRun({ sim: sim.save(), riders: view.riders() });
    savedAt = performance.now();
  }
}

function pause() {
  if (paused || !saving()) {
    return;
  }

  letGo(false);
  keys.clear();
  sim.hold = false;
  rumble(0, 0, 0, 0);
  hush();
  save();
  flush();
  choice('Paused');
}

function start(n = stage) {
  stage = n;

  if (!auto && !stress) {
    setRun(null);
  }

  newSim(n);
  state = 'run';
  paused = menu = false;
  mashed = false;
  overDue = slowTime = unspentTime = 0;
  screenEl.className = '';
  game.classList.remove('menu');
  hud.hidden = false;
  pauseBtn.hidden = false;
  cry.className = '';
  hudKey = -1;
  shakeBtn.hidden = GEAR[sim.gear].id !== 'shake';
  taught.clear();
  view.shakeUp();
  play('shake');

  if (n || kept.stars[0]) {
    say(sim.rules.memo, 3.5);
  } else {
    say('Drag to roll.', 60);
  }

  shoutUntil = 0;
  level = 0.2;
}

/** Trailer: the real game played by a bot, then the title over it. A tap at any point starts your own run. */
function startDemo() {
  state = 'run';
  hud.hidden = false;
  demo = auto = true;
  bot = new Bot('mixed', DEMO.seed);
  view.reset();
  sim = new Sim(DEMO.seed, DEMO.stage);
  view.shakeUp();

  while (sim.time < DEMO.from) {
    bot.act(sim);
    sim.tick();
    sim.eventCount = 0;
  }
}

const LOST = [
  'Cause of failure: trampled by dessert.',
  'The presents have been reallocated to people who came and took them.',
  'Santa is aware of the situation and has left the country.',
  'Your shift has been covered. So have you, with snow.',
  'Head Office thanks you for your interest in security.',
  'We have recalled the products. They have declined.',
  'An investigation found that it was you.',
  'Your exit interview was this.',
  'The globe will be shaken again in the morning. So will you.',
  'Snow is not a recognised form of safety equipment.',
  'Loss was within budget. You were not.',
  'A plaque will be made. It will not mention you.',
  'The gingerbread men have left a five-star review.',
  'Christmas will proceed without gifts, joy or you.',
];
const WON = [
  'Refunded: 0.',
  'Your bonus is a snowball.',
  'Management takes full credit.',
  'This has been logged as a hobby.',
  'Expect more work.',
  'He has been promoted. Sideways, in pieces.',
];
let lostAt = Math.floor(Math.random() * LOST.length);
let ended = { best: 0, rec: false, got: undefined as (typeof GEAR)[number] | undefined };

/** The moment it ends, so closing the page before the result shows still keeps it. */
function record() {
  const i = sim.stage;
  const won = sim.phase === 'won';
  const n = sim.stars();
  const before = total(kept);
  const best = Math.max(sim.best, sim.chain);
  const rec = best > kept.haul[i]; // losing cuts a haul short, but it still happened

  if (!auto && !stress) {
    if (won && (!kept.time[i] || sim.time < kept.time[i])) {
      kept.time[i] = Math.ceil(sim.time);
    }

    kept.haul[i] = Math.max(kept.haul[i], best);
    kept.stars[i] = Math.max(kept.stars[i], n);
    kept.run = null;
    write();
    flush();
  }

  const now = total(kept);
  ended = { best, rec, got: GEAR.find((g) => g.stars > before && g.stars <= now) };
}

function over() {
  state = 'over';
  hud.hidden = pauseBtn.hidden = shakeBtn.hidden = true;
  const i = sim.stage;
  const won = sim.phase === 'won';
  const st = sim.rules;
  const last = i === STAGES.length - 1;
  const { best, rec, got } = ended;

  if (won) {
    show(
      `<h1>${last ? 'He has been<br>let go' : 'Shift<br>complete'}</h1><ul class="goals"><li><i class="star on"></i>Finished in ${clockText(sim.time)}</li><li><i class="star${sim.gone <= st.keep ? ' on' : ''}"></i>Lose ${st.keep} presents or fewer (lost ${sim.gone})</li><li><i class="star${best >= st.haul ? ' on' : ''}"></i>One haul of ${st.haul} (best ${best}${rec ? ', a record' : ''})</li></ul><p>${got ? `New: ${got.name}. ${got.what}.` : WON[i]}</p>
<div class="go" data-play="${last ? i : i + 1}">${last ? 'Again' : `Next: ${STAGES[i + 1].name}`}</div><div class="row">${last ? '' : '<div class="alt" data-again>Again</div>'}<div class="alt" data-list>All shifts</div></div>`,
      true,
    );
  } else {
    show(
      `<h1>They got<br>the presents</h1><div class="big">${sim.recalled}<small>${st.boss ? '' : ` of ${st.quota}`} recalled</small></div><p>${LOST[lostAt++ % LOST.length]}</p>${best ? `<p class="quiet">Best haul ${best}${rec ? ', a record' : `, record ${kept.haul[i]}`}</p>` : ''}<div class="go">Again</div><div class="alt" data-list>All shifts</div>`,
      true,
    );
  }
}

let hudKey = -1;
let giftN = 0;

function updateHud() {
  const boss = sim.rules.boss ? sim.foeKind.indexOf(KIND.boss) : -1;
  const hp = boss >= 0 && boss < sim.foeCount ? sim.foeHealth[boss] : 0;
  const out = sim.rules.gifts - sim.gifts - sim.gone;
  const key =
    ((((sim.recalled * 16 + sim.gifts) * 16 + sim.gone) * 16 + hp) * 2 + (sim.shakes % 2)) * 8 +
    sim.stage;

  if (key === hudKey) {
    return;
  }

  hudKey = key;
  totalEl.innerHTML = sim.rules.boss
    ? `<small>Manager</small><span class="hp">${Array.from({ length: CONFIG.boss.hits }, (_, i) => `<i${i < hp ? '' : ' class="off"'}></i>`).join('')}</span>`
    : `${sim.recalled}<small> of ${sim.rules.quota}<span class="what"> recalled</span></small>`;

  if (giftN !== sim.rules.gifts) {
    giftN = sim.rules.gifts;
    giftsEl.innerHTML = '<i></i>'.repeat(giftN);
  }

  for (let i = 0; i < giftN; i++) {
    giftsEl.children[i].className = i < sim.gifts ? '' : i < sim.gifts + out ? 'out' : 'gone';
  }

  giftsEl.className = sim.rules.gifts - sim.gone <= 2 ? 'low' : '';
  shakeBtn.classList.toggle('used', !sim.shakes);
}

// ---------- one short line at a time, when it matters
const taught = new Set<string>();
const URGENT = ['lift', 'thief', 'boss', 'review', 'k1', 'goal'];
let sayFor = 0;
let saidAt = 0;

function say(s: string, secs = 3) {
  if (s && performance.now() < shoutUntil) {
    return;
  }

  sayFor = s ? secs : 0;

  if (s) {
    hint.textContent = s;
  }

  hint.className = s ? 'on' : '';
}

function teach(id: string, s: string, secs = 3) {
  if (
    taught.has(id) ||
    demo ||
    state !== 'run' ||
    (sim.stage === 0 && !sim.throws && id !== 'lift')
  ) {
    return;
  } // rolling and lifting come first

  if (
    (sayFor > 0 && !URGENT.includes(id)) ||
    (performance.now() - saidAt < 6000 && !URGENT.includes(id))
  ) {
    return;
  } // one thing at a time: it will come up again

  if (performance.now() < shoutUntil) {
    return;
  }

  taught.add(id);
  saidAt = performance.now();
  say(s, secs);
}

// ---------- sound, slow motion, shouting
const SHOUT: [number, string][] = [
  [110, 'FULL<br>RECALL'],
  [75, 'MASS<br>LAYOFF'],
  [50, 'TURKEY'],
  [30, 'STRIKE'],
];
const POWER_SAYS = [
  '',
  `${POWER[1]}: fast and far.`,
  `${POWER[2]}: it splits as it leaves.`,
  `${POWER[3]}: a far bigger bang.`,
];
const TELL: Partial<Record<number, string>> = {
  [KIND.toy]: 'It is ticking. Throw it!',
  [KIND.sled]: 'A sled aboard: this one is a rocket.',
  [KIND.snowman]: 'Snowman aboard: an instant big ball.',
  [KIND.bauble]: 'Baubles go bang on the glass.',
  [KIND.brute]: 'You have rolled up a manager.',
};

function react() {
  const quiet = !live();

  for (let i = 0; i < sim.eventCount; i++) {
    const v = sim.eventValue[i];
    const r = sim.ballRadius[sim.heldBall];

    if (quiet) {
      continue;
    }

    switch (sim.eventType[i]) {
      case EVENT.gulp:
        play(
          'gulp',
          step(Math.min(8, sim.ballPassengers[sim.heldBall] * 0.6)) *
            Math.max(0.55, 1.05 - r * 0.2),
          v === KIND.brute || v === KIND.snowman ? 1.6 : 0.8,
        );

        if (TELL[v]) {
          teach('k' + v, TELL[v]!);
        }

        if (sim.stage === 0 && sim.ballPassengers[sim.heldBall] >= 4) {
          teach('lift', 'Lift to let go!', 99);
        }

        break;
      case EVENT.release:
        play(v > 0.95 ? 'bigthrow' : 'throw', Math.max(0.7, 1.35 - v * 0.35), 0.4 + v * 0.5);

        if (hint.textContent === 'Lift to let go!' || hint.textContent === 'Drag to roll.') {
          say('');
        }

        taught.add('lift');
        break;
      case EVENT.knock:
        play('pin', step(sim.chain / 6) * (0.97 + Math.random() * 0.06), 0.7);

        if (sim.eventIndex[i] & PAID) {
          mark(sim.eventX[i], sim.eventZ[i], 1.6, CONFIG.bank.pay);
        }

        break;
      case EVENT.land:
        if (v > 1.3 && slowTime <= 0) {
          slowTime = 0.07;
          slowFactor = 0.12;
        }

        break; // a big one lands: the world holds its breath
      case EVENT.boom:
        play('boom', 1 + Math.random() * 0.3, 0.7);
        break;
      case EVENT.jingle:
        play('jingle', 0.95 + Math.random() * 0.15, 0.9);
        break;
      case EVENT.burst:
        play('burst', Math.max(0.6, 1.5 - v * 0.22), 0.3 + v * 0.2);
        break;
      case EVENT.bonk:
        play('bonk');
        slowTime = 0.09;
        slowFactor = 0.1;
        teach('bonk', 'Too big for that snowball.');
        break;
      case EVENT.clank:
        play('clank', 1, 0.8);

        if (sim.rules.boss && !v) {
          teach('boss', 'Snow does nothing. Light a pudding!', 4);
        }

        break;
      case EVENT.hurt:
        play('hurt');
        slowTime = 0.3;
        slowFactor = 0.15;
        shout(
          v ? 'OW' : 'TIMBER',
          v > 5
            ? 'He felt that'
            : v > 3
              ? 'The hat is off'
              : v > 1
                ? 'One arm is off'
                : v
                  ? 'Both arms are off'
                  : 'He is down',
        );
        break;
      case EVENT.grab:
        play('grab');
        teach('thief', 'He has a present. Get him!');
        break;

      case EVENT.pud: {
        const again = performance.now() - boomAt < 700;
        booms = again ? booms + 1 : 0;
        boomAt = performance.now();
        play('boom', 0.62 * step(booms), 1);
        duck();

        if (booms > 1) {
          slowTime = 0.07;
          slowFactor = 0.15;
        }

        teach('pud', 'Puddings are flammable. Legal knows.');
        break;
      }

      case EVENT.lit:
        play('tick', 1.6, 0.9);
        break;
      case EVENT.nudge:
        play('bonk', 1.5, 0.3);
        teach('nudge', 'Too small to light it. It rolls, though.', 3);
        break;
      case EVENT.crate:
        play('clank', 0.8, 0.7);
        teach('crate', 'Roll over it for a better throw.');
        break;
      case EVENT.power:
        play('strike', 1.3, 0.7);

        if (!taught.has('p' + v)) {
          taught.add('p' + v);
          say(POWER_SAYS[v], 2.5);
        }

        break;
      case EVENT.singe:
        play('bonk', 0.7);
        slowTime = 0.08;
        slowFactor = 0.1;
        teach('singe', 'Too close to the pudding.');
        break;
      case EVENT.miss:
        play('lost', 1.3, 0.5);
        teach('miss', 'Hit nobody. They all got out.');
        break;
      case EVENT.crowded:
        play('gulp', 0.6, 0.3);
        teach('room', 'No room left. Lift to let go!');
        break;
      case EVENT.lost:
        play('lost');

        if (sim.gone >= sim.rules.gifts) {
          shout('LAST ONE', sim.eventIndex[i] ? 'He ate it' : 'They got every present');
          break;
        }

        teach('lost', sim.eventIndex[i] ? 'He ate it.' : 'One gone. Haul 40 to win it back.');
        break;
      case EVENT.back:
        play('back');

        if (!sim.eventX[i] && !sim.eventZ[i]) {
          teach('refund', 'Haul of 40: a present came back.');
        }

        break;
      case EVENT.wriggle:
        play('full');
        teach('grip', 'They are climbing out. Throw!');
        break;
      case EVENT.tick:
        play('tick', 1 + v * 0.8, 0.5 + v * 0.5);
        break;
      case EVENT.pop:
        play('burst', 0.8, 1);
        play('boom', 0.8);
        slowTime = 0.12;
        slowFactor = 0.1;
        teach('pop', 'You held the box too long.');
        break;
      case EVENT.tilt:
        play('tilt');
        break;
      case EVENT.review:
        play('full', 0.6);
        teach('review', 'Performance review. Leave the red!');
        break;
      case EVENT.stomp:
        play('boom', 0.6, 1);
        duck();
        break;
      case EVENT.shake:
        play('shake');
        break;

      case EVENT.bank: {
        const n = sim.eventIndex[i];

        if (n < 0) {
          play('bonk', 1.3, 0.25);
          break;
        }

        if (!n) {
          play('bank', 0.5, 0.16);
          break;
        }

        play('bank', step(n * 2 - 2), 0.45 + v * 0.3);

        if (sim.stage < 2) {
          teach('bounce', 'After a bounce, the gold-marked ones pay extra.', 3.5);
        }

        break;
      }

      case EVENT.splat:
        play('splat', 1, 0.8);
        teach('splat', 'Too small to bounce. Roll it bigger.', 3);
        break;
      case EVENT.caught:
        play('caught');
        say('Caught it! Gold-marked ones pay extra.', 2.5);
        break;
      case EVENT.score:
        play('score', 1, 0.6);
        totalEl.className = '';
        void totalEl.offsetWidth;
        totalEl.className = 'hit';

        if (sim.stage === 0) {
          teach('goal', `Recall ${sim.rules.quota} before the presents go.`, 4);
        }

        break; // the plate jumps as it counts
      case EVENT.strike:
        play('strike', step(Math.min(4, v / 30 - 1)), 1);
        duck();
        view.punch(0.25);

        if (v >= sim.rules.haul && v - sim.rules.haul < 30) {
          slowTime = 0.1;
          slowFactor = 0.2;
        }

        break; // only the haul the stage asks for slows time
      case EVENT.haul:
        {
          const s = SHOUT.find((x) => v >= x[0]);

          if (s) {
            shout(s[1], `${v} in one haul`);
          }
        }

        break;
      case EVENT.end:
        play(v ? 'win' : 'lose');
        slowTime = 0.6;
        slowFactor = 0.25;
        break;
    }
  }
}

let shoutUntil = 0;
let boomAt = 0;
let booms = 0;
let level = 0.1;
let beat = 0; // crySo: until when the big words are up

function shout(big: string, small: string) {
  say('');
  shoutUntil = performance.now() + 1300;
  cry.innerHTML = `${big}<small>${small}</small>`;
  cry.className = '';
  void cry.offsetWidth;
  cry.className = 'go';
}

const screenPoint = { x: 0, y: 0 };
/** What a called shot pays, over the ones it hit. Hits close together add up in one number. */
let nextMark = 0;
const marksShown = marks.map((el) => ({ el, x: 0, y: 0, t: 0, k: 0 }));

function mark(x: number, z: number, y: number, n: number) {
  const now = performance.now();
  view.project(x, y, z, screenPoint);
  const px = Math.max(36, Math.min(view.width - 36, screenPoint.x));
  let py = Math.max(108, screenPoint.y);
  let m = marksShown.find(
    (m) => now - m.t < 450 && Math.abs(m.x - px) < 90 && Math.abs(m.y - py) < 70,
  );

  if (m) {
    m.k += n;
  } else {
    for (let q = 0; q < tags.length; q++) {
      if (
        tagCount[q] > 0 &&
        Math.abs(tagX[q] - px) < 64 &&
        py > tagY[q] - 62 &&
        py < tagY[q] + 26
      ) {
        py = tagY[q] + 26;
      }
    } // under the count, not on it

    m = marksShown[nextMark++ % marks.length];
    m.x = px;
    m.y = py;
    m.k = n;
    m.el.style.left = `${px}px`;
    m.el.style.top = `${py}px`;
  }

  m.t = now;
  m.el.textContent = `+${m.k}`;
  m.el.className = 'mark';
  void m.el.offsetWidth;
  m.el.className = `mark go${m.k >= 15 ? ' hot' : ''}`;
}

const tagCount = new Int32Array(tags.length).fill(-1);
const tagX = new Float32Array(tags.length);
const tagY = new Float32Array(tags.length);
let chainWas = 0;

/** The haul so far, on its own small plate, next to what the third star asks for. */
function drawHaul() {
  const n = live() && sim.chain >= 8 ? sim.chain : 0;

  if (n === chainWas) {
    return;
  }

  if (n) {
    haulEl.innerHTML = `Haul ${n}<small> of ${sim.rules.haul}<i class="star"></i></small>`;

    if (n > chainWas) {
      haulEl.className = '';
      void haulEl.offsetWidth;
    }

    haulEl.className = n >= sim.rules.haul ? 'on gold' : 'on';
  } else {
    haulEl.className = '';
  }

  chainWas = n;
}

function drawTags() {
  // a running count above every loose ball
  let k = 0;
  const now = performance.now();

  for (let b = 0; b < CONFIG.max.balls && k < tags.length; b++) {
    if (sim.ballState[b] < BALL.thrown || sim.ballHits[b] < 2 || !live()) {
      continue;
    }

    const el = tags[k];
    const c = sim.ballHits[b] + sim.ballBonus[b];
    const rich = sim.ballBonus[b] > 0;
    view.project(sim.ballX[b], sim.ballRadius[b] * 2 + 0.8, sim.ballZ[b], screenPoint);
    el.style.visibility = 'visible';

    if (tagCount[k] !== c) {
      tagCount[k] = c;
      el.textContent = String(c);
      el.classList.toggle('rich', rich);
    }

    tagX[k] = Math.max(30, Math.min(view.width - 30, screenPoint.x));
    tagY[k] = Math.max(84, screenPoint.y);

    for (const m of marksShown) {
      if (
        now - m.t < 700 &&
        Math.abs(m.x - tagX[k]) < 64 &&
        tagY[k] > m.y - 24 &&
        tagY[k] < m.y + 70
      ) {
        tagY[k] = m.y - 24;
      }
    } // the count steps up over a fresh bonus

    el.style.transform = `translate(${tagX[k]}px,${tagY[k++]}px) translate(-50%,-100%) scale(${Math.min(1.7, 0.8 + c * 0.018)})`;
  }

  for (; k < tags.length; k++) {
    tags[k].style.visibility = 'hidden';
    tagCount[k] = -1;
  }
}

// ---------- one thumb, anywhere. Only a real lift throws.
let resumeTap = false;
let mashed = false;
let thumbId = -1;
let stickX = 0;
let stickY = 0;
let thumbX = 0;
let thumbY = 0;
const REACH = 46;
const DEAD = 6;
const keys = new Set<string>();

function local(e: PointerEvent) {
  const r = game.getBoundingClientRect();
  thumbX = e.clientX - r.left;
  thumbY = e.clientY - r.top;
}

function steer() {
  let dx = thumbX - stickX;
  let dy = thumbY - stickY;
  const d = Math.hypot(dx, dy);

  if (d > REACH) {
    stickX += (dx / d) * (d - REACH);
    stickY += (dy / d) * (d - REACH);
    dx *= REACH / d;
    dy *= REACH / d;
  } // the base follows, so turning back is instant

  if (d > DEAD) {
    resumeTap = false;
    sim.wantX = dx / d;
    sim.wantZ = dy / d;
    const m = Math.hypot(sim.wantX, sim.wantZ);
    sim.wantX /= m;
    sim.wantZ /= m;
  }

  trail.push([performance.now(), thumbX, thumbY, sim.wantX, sim.wantZ]);

  if (trail.length > 40) {
    trail.shift();
  }

  const bx = Math.max(76, Math.min(view.width - 76, stickX));
  const by = Math.max(76, Math.min(view.height - 86, stickY));
  stick.style.transform = `translate(${bx}px,${by}px)`;
  knob.style.transform = `translate(${dx}px,${dy}px)`;
}

const trail: [number, number, number, number, number][] = [];

/** The way the thumb pointed: a twitch or a slide in the last moments of lifting doesn't count, a real turn does. */
function meant(): [number, number] {
  const now = performance.now();
  let k = trail.length - 1;

  while (k > 0 && trail[k][0] > now - 60) {
    k--;
  }

  const o = trail[k];

  if (!o) {
    return [sim.wantX, sim.wantZ];
  }

  return Math.hypot(thumbX - o[1], thumbY - o[2]) <= 16 && o[3] * sim.wantX + o[4] * sim.wantZ > 0.5
    ? [o[3], o[4]]
    : [sim.wantX, sim.wantZ];
}

function letGo(throwIt: boolean) {
  if (thumbId === -1) {
    return;
  }

  thumbId = -1;
  stick.style.visibility = 'hidden';

  if (throwIt && !resumeTap) {
    sim.release(...meant());
  } else {
    sim.hold = false;
  }
}

function resume() {
  paused = false;
  screenEl.className = '';
  game.classList.remove('menu');
  pauseBtn.hidden = false;
  lastFrameAt = 0;
  savedAt = performance.now();
}

game.addEventListener('pointerdown', (e) => {
  unlock();
  const el = e.target as HTMLElement;
  const on = (q: string) => !!el.closest(q);

  if (on('#mute, #pause, #shake, .alt, #stages, #gear, #volumes') || thumbId !== -1) {
    return;
  } // those answer to a click

  resumeTap = false;

  if (demo) {
    demo = auto = false;

    if (offerSaved()) {
      return;
    }

    start(open(kept));
    resumeTap = true;
  } else if (paused) {
    if (!on('.go')) {
      return;
    }

    resume();
    resumeTap = true;
  } // this same touch can steer, but a plain tap must not throw the ball
  else if (state !== 'run') {
    if (menu || performance.now() - shownAt < (mashed ? 900 : 250)) {
      return;
    }

    const won = state === 'over' && sim.phase === 'won';

    if (won && !on('.go')) {
      return;
    }

    const to = el.closest<HTMLElement>('[data-play]');
    start(to ? Number(to.dataset.play) : state === 'title' ? first() : stage);
    resumeTap = true;
  } // the tap that starts a stage never throws

  if (sim.phase !== 'play') {
    mashed = true;
  } // still tapping as it ended: give them longer to see the result

  if (sim.phase !== 'play' || auto) {
    return;
  }

  local(e);
  thumbId = e.pointerId;
  stickX = thumbX;
  stickY = thumbY;

  try {
    game.setPointerCapture(thumbId);
  } catch {
    /* already gone */
  }

  sim.hold = true;
  sim.wantX = sim.dirX;
  sim.wantZ = sim.dirZ;
  trail.length = 0;
  view.press(sim);
  play('press', 1, 0.5);
  stick.style.visibility = 'visible';
  steer();
});
game.addEventListener('pointermove', (e) => {
  if (e.pointerId === thumbId) {
    local(e);
    steer();
  }
});
addEventListener('pointerup', (e) => {
  unlock();

  if (e.pointerId === thumbId) {
    letGo(true);
  }
});
addEventListener('pointercancel', (e) => {
  if (e.pointerId === thumbId) {
    letGo(false);
  }
});
game.addEventListener('lostpointercapture', (e) => {
  const id = e.pointerId;
  setTimeout(() => {
    if (id === thumbId) {
      letGo(false);
    }
  });
}); // after a normal lift this finds nothing to do
addEventListener('touchend', unlock);

for (const n of ['contextmenu', 'gesturestart', 'selectstart']) {
  addEventListener(n, (e) => e.preventDefault());
}

pauseBtn.addEventListener('click', () => {
  play('click');
  pause();
});
shakeBtn.addEventListener('click', () => {
  if (state === 'run' && !paused && !sim.shake() && sim.phase === 'play') {
    say('Used up. A haul of 40 refills it.', 2.5);
  }
});
screenEl.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const on = (q: string) => el.closest<HTMLElement>(q);

  if (on('button, .go, .alt')) {
    play('click');
  }

  if (on('[data-back]')) {
    if (!offerSaved()) {
      list();
    }
  } else if (on('[data-list]')) {
    list();
  } else if (on('[data-again]')) {
    start();
  } else if (menu && on('.stage')) {
    start(Number(on('.stage')!.dataset.play));
  } else if (menu && on('.gear')) {
    kept.gear = Number(on('.gear')!.dataset.gear);
    write();
    list();
  }
});

const showMute = () => {
  setVolume(kept.music / 100, kept.effects / 100);
  mute(kept.muted);
  muteBtn.className = kept.muted ? 'off' : '';
};

muteBtn.addEventListener('click', () => {
  kept.muted = !kept.muted;
  write();
  showMute();
  play('click');
});

// ---------- the volume sliders on the pause screen
let musicPreviewUntil = 0;
let slidingId = -1;

/** Moves one slider, and lets you hear what you just chose. */
function changeVolume(input: HTMLInputElement, value: number) {
  const id = input.closest<HTMLElement>('.volume')!.dataset.volume as 'music' | 'effects';
  input.value = String(value);
  const chosen = Number(input.value); // the slider rounds it to a step

  if (chosen === kept[id] && !kept.muted) {
    return;
  }

  kept[id] = chosen;
  kept.muted = false; // reaching for the volume means you want to hear something
  input.style.setProperty('--fill', `${chosen}%`);
  write();
  showMute();

  if (id === 'music') {
    musicPreviewUntil = performance.now() + 2500;
  } else {
    play('bank', 1, 0.8);
  }
}

/** The whole row answers to a finger, so nobody has to hit the small knob. */
function slideTo(e: PointerEvent, row: HTMLElement) {
  const input = row.querySelector('input')!;
  const box = input.getBoundingClientRect();
  changeVolume(input, ((e.clientX - box.left) / box.width) * 100);
}

screenEl.addEventListener('pointerdown', (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('.volume');

  if (row && slidingId === -1) {
    slidingId = e.pointerId;
    row.setPointerCapture(e.pointerId);
    slideTo(e, row);
  }
});
screenEl.addEventListener('pointermove', (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('.volume');

  if (row && e.pointerId === slidingId) {
    slideTo(e, row);
  }
});

for (const n of ['pointerup', 'pointercancel'] as const) {
  addEventListener(n, (e) => {
    if (e.pointerId === slidingId) {
      slidingId = -1;
    }
  });
}

screenEl.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  changeVolume(input, Number(input.value));
}); // the keyboard

// Mac keyboard: arrows or WASD roll, letting go of them (or space) throws
function keySteer() {
  const k = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0);
  const x = k('d', 'arrowright') - k('a', 'arrowleft');
  const z = k('s', 'arrowdown') - k('w', 'arrowup');

  if (x || z) {
    const m = Math.hypot(x, z);
    sim.hold = true;
    sim.wantX = x / m;
    sim.wantZ = z / m;
  }
}

addEventListener('keydown', (e) => {
  unlock();
  const k = e.key.toLowerCase();

  if (paused && k.startsWith('arrow') && (e.target as HTMLElement).closest?.('.volume')) {
    return;
  } // those move the slider

  if (k.startsWith('arrow') || k === ' ') {
    e.preventDefault();
  }

  if (e.repeat) {
    return;
  }

  if (k === 'm') {
    muteBtn.click();
  }

  if (k === 'e') {
    shakeBtn.click();
  }

  if (demo) {
    demo = auto = false;

    if (offerSaved()) {
      return;
    }

    start(open(kept));
  }

  if (paused) {
    if (k === ' ' || k === 'enter' || k === 'p' || k === 'escape') {
      resume();
    }

    return;
  }

  if (state === 'run' && (k === 'p' || k === 'escape')) {
    pause();
    return;
  }

  if (state !== 'run') {
    if (menu) {
      return;
    }

    if (
      performance.now() - shownAt > 250 &&
      (k === ' ' || k === 'enter' || k.startsWith('arrow') || 'wasd'.includes(k))
    ) {
      start(
        state === 'over' && sim.phase === 'won'
          ? Math.min(STAGES.length - 1, stage + 1)
          : state === 'title'
            ? first()
            : stage,
      );
    } else {
      return;
    }
  }

  if (k === ' ') {
    sim.release(sim.wantX, sim.wantZ);
    keys.clear();
  } else {
    keys.add(k);
  }

  keySteer();
});
let lastDiagonal: [number, number, number] = [0, 0, 0];
addEventListener('keyup', (e) => {
  const had = keys.size;
  const now = performance.now();

  if (had === 2) {
    lastDiagonal = [now, sim.wantX, sim.wantZ];
  }

  keys.delete(e.key.toLowerCase());

  if (had && !keys.size && thumbId === -1 && !auto) {
    if (now - lastDiagonal[0] < 90) {
      sim.release(lastDiagonal[1], lastDiagonal[2]);
    } else {
      sim.release(sim.wantX, sim.wantZ);
    }
  } else {
    keySteer();
  }
});
addEventListener('blur', () => {
  keys.clear();
  letGo(false);

  if (!auto) {
    sim.hold = false;
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    unlock();
    lastFrameAt = 0;
    return;
  }

  rumble(0, 0, 0, 0);
  hush();
  pause();
  flush();
});
addEventListener('pagehide', () => {
  if (!paused) {
    save();
  }

  flush();
});

// ---------- loop
let unspentTime = 0;
let lastFrameAt = 0;
let simMs = 0;
let drawMs = 0;
let frames = 0;
let ticks = 0;
let statsSince = 0;
let worst = 0;

function frame(now: number) {
  requestAnimationFrame(frame);
  const raw = lastFrameAt ? (now - lastFrameAt) / 1000 : 1 / 60;
  const real = Math.min(0.1, raw);
  lastFrameAt = now;

  if (slowTime > 0) {
    slowTime -= real;
  }

  const dt = paused ? 0 : real * (slowTime > 0 ? slowFactor : 1) * (state !== 'over' ? speed : 1);

  if (musicPreviewUntil) {
    if (paused && now < musicPreviewUntil) {
      music(0.4, false);
    } else {
      musicPreviewUntil = 0;

      if (paused) {
        hush();
      }
    }
  }

  if (sayFor > 0 && !paused && (sayFor -= real) <= 0) {
    say('');
  }

  if (state !== 'over' && !paused) {
    unspentTime += dt;
    const t0 = performance.now();

    while (unspentTime >= CONFIG.step) {
      unspentTime -= CONFIG.step;

      if ((auto || state === 'title') && sim.phase === 'play') {
        bot.act(sim);
      }

      sim.tick();
      ticks++;
    }

    simMs += performance.now() - t0;

    if (demo && sim.phase !== 'play') {
      sim.eventCount = 0;
    } // the trailer rests on the title

    if (state === 'title' && sim.phase !== 'play') {
      sim.eventCount = 0;
      bot = new Bot('mixed', seedOf());
      newSim(stage, 0);
    } // the globe behind the title never stops

    react();
    view.events(sim);
    sim.eventCount = 0;

    if (state === 'run') {
      updateHud();
    }

    if (now - savedAt > 2000) {
      save();
    }

    let lv = 0;
    let lr = 0;

    for (let b = 0; b < CONFIG.max.balls; b++) {
      if (sim.ballState[b] === BALL.thrown && sim.ballRadius[b] > lr) {
        lr = sim.ballRadius[b];
        lv = Math.hypot(sim.ballVelX[b], sim.ballVelZ[b]);
      }
    }

    if (live()) {
      // the band: grows with the haul and the quota, nervous when somebody's running with a present
      let thief = false;

      for (let i = 0; i < sim.foeCount; i++) {
        if (sim.foeGift[i]) {
          thief = true;
          break;
        }
      }

      const want =
        sim.phase !== 'play'
          ? 0
          : Math.min(
              1,
              0.2 +
                Math.min(0.5, sim.chain / 90) +
                (sim.rules.quota ? (sim.recalled / sim.rules.quota) * 0.3 : 0.3) +
                (sim.hold ? sim.ballRadius[sim.heldBall] * 0.08 : 0),
            );
      level += (want - level) * Math.min(1, dt * (want > level ? 5 : 0.8));

      if (sim.phase === 'play') {
        music(level, thief);

        if (sim.rules.gifts - sim.gone <= 2 && !stress && (beat -= dt) <= 0) {
          beat = 0.95;
          play('heart', 1, 0.7);
        }
      } else {
        hush();
      }
    } else if (state === 'title') {
      music(0.1, false);
    }

    if (live()) {
      rumble(
        sim.hold && sim.phase === 'play'
          ? Math.hypot(sim.ballVelX[sim.heldBall], sim.ballVelZ[sim.heldBall])
          : 0,
        sim.ballRadius[sim.heldBall],
        sim.phase === 'play' ? lv : 0,
        lr,
      );
    }

    if (demo && sim.time >= DEMO.from + DEMO.secs && screenEl.className === '') {
      title();
      state = 'run';
      hush();
    }

    if (!demo && state === 'run' && sim.phase !== 'play') {
      if (!overDue) {
        overDue = now + 900;
        pauseBtn.hidden = true;
        record();
        letGo(false);
      } else if (now >= overDue) {
        over();
      }
    }
  }

  const t1 = performance.now();
  view.draw(
    sim,
    sim.phase === 'play' ? Math.min(1, unspentTime / CONFIG.step) : 1,
    dt,
    state !== 'over' && sim.hold,
  );
  drawTags();
  drawHaul();

  if (!stress && !document.hidden) {
    view.pace(raw * 1000);
  }

  drawMs += performance.now() - t1;
  frames++;
  worst = Math.max(worst, raw * 1000);

  if (stress && now - statsSince > 1000) {
    let stuck = 0;

    for (let b = 0; b < CONFIG.max.balls; b++) {
      if (sim.ballState[b] === BALL.thrown || sim.ballState[b] === BALL.held) {
        stuck += sim.ballPassengers[b];
      }
    }

    stats.textContent = `${((frames * 1000) / (now - statsSince)).toFixed(0)} fps, worst frame ${worst.toFixed(0)} ms\n${sim.foeCount} walking or flying, ${stuck} stuck\nrules ${(simMs / Math.max(1, ticks)).toFixed(2)} ms/tick, draw ${(drawMs / frames).toFixed(2)} ms`;
    statsSince = now;
    frames = ticks = 0;
    simMs = drawMs = worst = 0;
  }
}

function place() {
  view.resize();
  plate.style.top = `${view.plate}px`;
  hint.style.top = `${Math.max(10, view.top - 44)}px`;
  shakeBtn.style.top = `${view.plate + 92}px`;
  haulEl.style.top = `${view.plate + 55}px`;
}

new ResizeObserver(place).observe(game);
place();
newSim();
showMute();
onNewer(
  () => {
    showMute();

    if (!offerSaved()) {
      title();
    }
  },
  () => state === 'title' && !menu,
);

if (demoAsked) {
  startDemo();
} else if (stress || auto) {
  start();
} else if (!offerSaved()) {
  title();
}

if (stress) {
  stats.hidden = false;
}

(window as any).__game = {
  get sim() {
    return sim;
  },
  get state() {
    return state;
  },
  get paused() {
    return paused;
  },
  view,
  Rig,
};
requestAnimationFrame(frame);
