// Headless checks of the built game from a sub-path: screenshots by autoplay, then real touch input.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { STAGES } from '../src/config.ts';
import { DEMO } from '../src/bot.ts';

const root = new URL('..', import.meta.url).pathname;
const shots = join(root, 'shots');
mkdirSync(shots, { recursive: true });
const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
};
const server = createServer((q, r) => {
  const p = new URL(q.url!, 'http://x').pathname;

  if (!p.startsWith('/some/sub/path/')) {
    r.writeHead(404).end();
    return;
  }

  try {
    const f = p.slice(15) || 'index.html';
    const d = readFileSync(join(root, 'dist', f));
    r.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(d);
  } catch {
    r.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((d) => server.once('listening', d));
const url = `http://127.0.0.1:${(server.address() as any).port}/some/sub/path/`;
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'],
});
let bad = 0;

const ok = (n: string, v: boolean) => {
  console.log(`${v ? 'PASS' : 'FAIL'}  ${n}`);

  if (!v) {
    bad++;
  }
};

const errors: string[] = [];

async function open(q: string, w = 390, h = 844) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: w < 500,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
    }
  });
  await page.goto(url + q);
  return page;
}

const wait = (p: Page, js: string, timeout = 60000) =>
  p.waitForFunction(js, null, { timeout, polling: 30 });
const snap = (p: Page, n: string) => p.screenshot({ path: join(shots, n + '.png') });

const get = (p: Page, e: string) => p.evaluate(e) as Promise<any>;

async function touch(w: number, h: number) {
  const n = `${w}x${h}`;
  const p = await open('?seed=3', w, h);
  const cdp = await p.context().newCDPSession(p);
  const y0 = h * 0.84;
  const t = (type: string, x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as any,
      touchPoints: x === undefined ? [] : [{ x, y: y!, id: 1 }],
    });
  const ballAt = () =>
    get(
      p,
      `(()=>{const o={x:0,y:0},s=__game.sim;__game.view.project(s.ballX[s.heldBall],s.ballRadius[s.heldBall],s.ballZ[s.heldBall],o);return o})()`,
    );
  await p.waitForTimeout(500);
  await snap(p, `title-${h}`);
  await t('touchStart', w / 2, y0);
  await p.waitForTimeout(60);
  ok(`${n}: first touch starts and rolls`, await get(p, `__game.state==='run'&&__game.sim.hold`));
  const x0 = await get(p, `__game.sim.ballX[__game.sim.heldBall]`);
  await t('touchMove', w / 2 + 50, y0);
  await p.waitForTimeout(450);
  ok(
    `${n}: drag right steers right`,
    await get(p, `__game.sim.dirX>.9&&__game.sim.ballX[__game.sim.heldBall]>${x0}+.8`),
  );
  await t('touchMove', w / 2 - 60, y0);
  await p.waitForTimeout(500);
  ok(`${n}: drag left turns it round`, await get(p, `__game.sim.dirX<-.9`));
  await t('touchMove', w / 2 - 60, y0 - 110);
  await p.waitForTimeout(250);
  const h0 = await get(p, `__game.sim.heldBall`);
  await t('touchEnd');
  await p.waitForTimeout(50);
  ok(
    `${n}: lifting throws, and a new ball is ready at once`,
    await get(
      p,
      `__game.sim.throws===1&&__game.sim.heldBall!==${h0}&&__game.sim.ballState[${h0}]>=2&&__game.sim.ballState[__game.sim.heldBall]===1&&!__game.sim.hold`,
    ),
  );
  await t('touchStart', w / 2, y0);
  await t('touchMove', w / 2, y0 - 40);
  await p.waitForTimeout(150);
  await t('touchCancel');
  await p.waitForTimeout(80);
  ok(
    `${n}: a cancelled touch does not throw`,
    await get(p, `__game.sim.throws===1&&!__game.sim.hold`),
  );

  for (const [x, y] of [
    [w / 2, h * 0.45],
    [w / 2, h * 0.62],
    [w * 0.3, h * 0.3],
  ]) {
    const spot = () =>
      get(p, `(()=>{const o={x:0,y:0};__game.view.project(0,0,0,o);return [o.x,o.y]})()`);
    const was = await spot();
    const b = await ballAt();
    let moved = 0;
    await t('touchStart', b.x, b.y);
    await t('touchMove', x, y);

    for (let k = 0; k < 10; k++) {
      await p.waitForTimeout(50);
      const q = await spot();
      moved = Math.max(moved, Math.hypot(q[0] - was[0], q[1] - was[1]));
    }

    ok(
      `${n}: touching at ${Math.round(x)},${Math.round(y)} leaves the picture where it is (${moved.toFixed(1)} px)`,
      moved < 5,
    );
    await t('touchCancel');
  }

  await t('touchStart', w / 2, y0);
  await get(p, `(()=>{const s=__game.sim;s.gifts=0;s.gone=s.rules.gifts})()`);
  await wait(p, `__game.state==='over'`);
  const th = await get(p, `__game.sim.throws`);
  await t('touchEnd');
  await p.waitForTimeout(80);
  ok(
    `${n}: lifting after the end does nothing`,
    await get(p, `__game.state==='over'&&__game.sim.throws===${th}`),
  );
  await p.waitForTimeout(250);
  await snap(p, `lose-${h}`);
  await t('touchStart', w / 2, y0);
  await p.waitForTimeout(60);
  ok(
    `${n}: one tap restarts`,
    await get(
      p,
      `__game.state==='run'&&__game.sim.time<.5&&__game.sim.gone===0&&__game.sim.gifts===8`,
    ),
  );
  await t('touchCancel');
  await get(p, `__game.sim.recalled=__game.sim.rules.quota`);
  await wait(p, `__game.state==='over'`);
  await p.waitForTimeout(300);
  ok(`${n}: filling the quota wins`, await get(p, `__game.sim.phase==='won'`));
  await snap(p, `win-${h}`);
  await t('touchStart', 20, h * 0.1);
  await p.waitForTimeout(60);
  await t('touchEnd');
  ok(`${n}: a stray tap does not skip the result`, await get(p, `__game.state==='over'`));
  await p.locator('#screen .go').tap();
  await p.waitForTimeout(120);
  ok(
    `${n}: the next stage is one tap away`,
    await get(p, `__game.state==='run'&&__game.sim.stage===1`),
  );
  await p.close();
}

async function pauseTest() {
  const p = await open('?seed=3');
  await p.waitForTimeout(400);
  await p.touchscreen.tap(200, 700);
  const set = (v: boolean) =>
    get(
      p,
      `Object.defineProperty(document,'hidden',{value:${v},configurable:true});document.dispatchEvent(new Event('visibilitychange'))`,
    );
  const n = await get(p, '__game.sim.throws');
  await set(true);
  const a = await get(p, '__game.sim.time');
  await p.waitForTimeout(250);
  ok('hiding the page pauses', a === (await get(p, '__game.sim.time')));
  await set(false);
  await p.touchscreen.tap(200, 700);
  await p.waitForTimeout(200);
  ok('tapping beside the buttons does not resume', a === (await get(p, '__game.sim.time')));
  await p.locator('#screen .go').tap();
  await p.waitForTimeout(200);
  ok(
    'Back to work resumes without throwing the ball',
    await get(p, `__game.sim.time>${a}&&__game.sim.throws===${n}`),
  );
  await p.close();
}

async function saveTest(w: number, h: number) {
  const n = `save ${h}`;
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });

  const page = async (q = '') => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url + q);
    await p.waitForTimeout(400);
    return p;
  };

  const run = (p: Page) =>
    get(
      p,
      `(()=>{const d=JSON.parse(localStorage.getItem('sth.snow.save')||'null');return d&&d.data&&d.data.run?JSON.stringify(d.data.run):null})()`,
    );
  const S = `(()=>{const s=__game.sim;return JSON.stringify([s.time,s.recalled,s.gone,s.foeCount,s.throws,s.ballRadius[s.heldBall],s.ballPassengers[s.heldBall],s.ballX[s.heldBall]].map(v=>+v.toFixed(2)))})()`;
  let p = await page();
  await p.touchscreen.tap(w / 2, h * 0.84);
  await p.waitForTimeout(100);
  await get(
    p,
    `(()=>{const s=__game.sim;s.time=30;s.recalled=63;s.gone=3;s.gifts=5;for(let i=0;i<3;i++)s.addFoe(0,s.ballX[s.heldBall]+s.dirX*1.2+i*.2-.2,s.ballZ[s.heldBall]+s.dirZ*1.2);s.ballRadius[s.heldBall]=1.1;s.hold=true})()`,
  );
  await p.waitForTimeout(500);
  const box = async (q: string) => (await p.locator(q).boundingBox())!;
  const a = await box('#hud');
  const b = await box('#pause');
  const c = await box('#mute');
  ok(
    `${n}: pause button clear of the score and sound buttons`,
    b.x + b.width <= a.x && a.x + a.width <= c.x && b.width >= 44,
  );
  await p.locator('#pause').tap();
  await p.waitForTimeout(100);
  const was = await get(p, S);
  await snap(p, `pause-${h}`);
  ok(`${n}: pausing saves, with passengers aboard`, !!(await run(p)) && JSON.parse(was)[6] >= 1);
  await p.close();
  p = await page();
  await snap(p, `reopen-${h}`);
  ok(
    `${n}: reopening offers the same run ${was}`,
    was === (await get(p, S)) && (await p.locator('#screen .go').textContent()) === 'Back to work',
  );
  await p.locator('#screen .go').tap();
  await p.waitForTimeout(150);
  const t = JSON.parse(await get(p, S));
  ok(
    `${n}: Back to work carries on and keeps the ball`,
    t[0] > 30 && t[4] === JSON.parse(was)[4] && t[5] >= 1.1,
  );
  await p.waitForTimeout(2300);
  const t1 = JSON.parse(await run(p)).sim.t;
  ok(`${n}: saves by itself every couple of seconds`, t1 > JSON.parse(was)[0] + 1.5);
  const live = await get(p, '__game.sim.time');
  await p.close({ runBeforeUnload: false });
  p = await page(); // closed mid-run without pausing
  ok(
    `${n}: closing mid-run loses under 2.5 s`,
    Math.abs((await get(p, '__game.sim.time')) - live) < 2.5 &&
      (await p.locator('#screen [data-again]').count()) === 1,
  );
  await p.close();
  p = await page('?demo');
  const kept = await run(p);
  await p.waitForTimeout(2300);
  const same = kept !== null && kept === (await run(p));
  await p.touchscreen.tap(w / 2, h * 0.84);
  await p.waitForTimeout(150);
  ok(
    `${n}: the trailer leaves the save alone and offers it`,
    same &&
      (await get(p, '__game.sim.recalled')) === JSON.parse(kept!).sim.recalled &&
      (await p.locator('#screen .go').textContent()) === 'Back to work',
  );
  await p.locator('#screen [data-again]').tap();
  await p.waitForTimeout(100);
  ok(
    `${n}: Start over is a new run`,
    await get(p, `__game.sim.time<1&&__game.sim.recalled===0&&!__game.paused`),
  );
  await p.locator('#pause').tap();
  await p.waitForTimeout(60);
  await p.locator('#screen .go').tap();
  await get(p, `(()=>{const s=__game.sim;s.recalled=70;s.best=33;s.gifts=0;s.gone=8})()`);
  await wait(p, `__game.state==='over'`);
  ok(
    `${n}: ending a run clears it and keeps the best scores`,
    (await run(p)) === null &&
      (await get(p, `JSON.parse(localStorage.getItem('sth.snow.save')).data.haul[0]`)) === 33,
  );
  await p.close();
  p = await page();
  ok(
    `${n}: nothing to resume after that`,
    (await p.locator('#screen .go').textContent()) === 'Tap to play',
  );
  await p.touchscreen.tap(w / 2, h * 0.84);
  await p.waitForTimeout(2300);
  const good = JSON.parse(await run(p));
  await p.close();
  const bad: Record<string, unknown> = {
    'cut short': JSON.stringify(good).slice(0, 900),
    'not a save': '42',
    'wrong stage': { ...good, sim: { ...good.sim, stage: 42 } },
    'wrong version': JSON.stringify({ at: 9e12, data: { v: 9, stars: [3, 3, 3], run: good } }),
    'presents that do not add up': { ...good, sim: { ...good.sim, gone: 5 } },
    'missing part': { ...good, sim: { ...good.sim, ex: null } },
    'impossible count': { ...good, sim: { ...good.sim, n: 9999 } },
    'no ball in hand': { ...good, sim: { ...good.sim, bs: good.sim.bs.map(() => 0) } },
    'finished run': { ...good, sim: { ...good.sim, recalled: 999 } },
  };
  const wrap = (r: unknown) =>
    JSON.stringify({
      at: 9e12,
      data: { v: 1, stars: [0], haul: 'x', time: null, gear: 77, run: r },
    });
  let all = true;

  for (const [k, v] of Object.entries(bad)) {
    p = await page();
    await get(
      p,
      `localStorage.setItem('sth.snow.save',${JSON.stringify(typeof v === 'string' ? v : wrap(v))})`,
    );
    await p.goto(url);
    await p.waitForTimeout(250);

    if ((await p.locator('#screen .go').textContent()) !== 'Tap to play') {
      all = false;
      console.log('  accepted a bad save:', k);
    }

    await p.close();
  }

  ok(`${n}: ${Object.keys(bad).length} kinds of damaged save are ignored`, all);
  p = await page();
  await get(
    p,
    `localStorage.setItem('sth.snow.save',${JSON.stringify(wrap({ ...good, riders: 'junk' }))})`,
  );
  await p.goto(url);
  await p.waitForTimeout(250);
  ok(
    `${n}: a run with damaged passengers still loads`,
    (await p.locator('#screen .go').textContent()) === 'Back to work',
  );
  await ctx.close();
}

async function noStorage() {
  // private modes and sandboxed frames refuse storage outright
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(
    `Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}})`,
  );
  await p.goto(url);
  await p.waitForTimeout(300);
  await p.touchscreen.tap(195, 700);
  await p.waitForTimeout(2300);
  await p.locator('#pause').tap();
  await p.waitForTimeout(60);
  await p.locator('#screen .go').tap();
  await p.waitForTimeout(100);
  ok(
    'plays and pauses normally when storage is blocked',
    await get(p, `__game.state==='run'&&!__game.paused&&__game.sim.time>2`),
  );
  await p.locator('#pause').tap();
  await p.waitForTimeout(80);
  ok('and says so', (await p.locator('#screen').textContent())!.includes('Saving is blocked'));
  await ctx.close();
}

async function keyboard() {
  const p = await open('?seed=3', 1280, 800);
  await p.waitForTimeout(500);
  await p.keyboard.down('ArrowRight');
  await p.waitForTimeout(500);
  ok('Mac: holding an arrow rolls', await get(p, `__game.sim.dirX>.9`));
  await p.keyboard.up('ArrowRight');
  await p.waitForTimeout(60);
  ok('Mac: letting go throws', await get(p, `__game.sim.throws===1`));
  await snap(p, 'mac');
  await p.close();
}

async function frames() {
  // slow motion, so stills show the motion: swallowing, letting go, impact
  const p = await open('?seed=4&autoplay&stage=2&speed=0.35');
  await wait(p, `__game.sim.ballPassengers[__game.sim.heldBall]>2`);

  for (let i = 0; i < 4; i++) {
    await snap(p, `swallow-${i}`);
    await p.waitForTimeout(60);
  }

  await wait(p, `__game.sim.ballRadius[__game.sim.heldBall]>1.1`);
  await snap(p, 'big');
  await wait(p, `__game.sim.ballState.some((v,b)=>v===2&&__game.sim.ballRadius[b]>1.1)`);

  for (let i = 0; i < 9; i++) {
    await snap(p, `throw-${i}`);
    await p.waitForTimeout(90);
  }

  await p.close();
}

async function autoRun() {
  const p = await open('?seed=2&autoplay&speed=4');
  await wait(p, `__game.state==='over'`);
  ok('a whole run plays through by itself', await get(p, `__game.sim.recalled>20`));
  await snap(p, 'end');
  await p.close();
}

async function demo() {
  const p = await open('?demo');
  const at = (t: number) => wait(p, `__game.sim.time>=${DEMO.from}+${t}`);

  for (const t of [1, 5, 9.4, 13.8, 14.75, 15.1, 15.6, 16.2, 17, 18, 18.8]) {
    await at(t);
    await snap(p, `demo-${String(t).padStart(4, '0')}`);
  }

  await wait(p, `document.querySelector('#screen').className==='on'`);
  await p.waitForTimeout(150);
  await snap(p, 'demo-title');
  ok(
    'trailer ends on the title with the big haul scored',
    await get(
      p,
      `__game.sim.best>=${DEMO.haul}&&document.querySelector('#screen .go').textContent==='Tap to play'`,
    ),
  );
  await p.waitForTimeout(500);
  ok(
    'nothing is drawn over the title',
    await get(
      p,
      `document.querySelector('#haul').className===''&&!document.querySelector('.mark.go')&&!document.querySelector('#cry').className&&[...document.querySelectorAll('.tag')].every(t=>t.style.visibility!=='visible')`,
    ),
  );
  await p.waitForTimeout(4000);
  ok(
    'trailer stays on the title',
    await get(p, `document.querySelector('#screen').className==='on'&&__game.state==='run'`),
  );
  await p.touchscreen.tap(195, 700);
  await p.waitForTimeout(80);
  ok(
    'a tap on the trailer title starts a real run',
    await get(p, `__game.state==='run'&&__game.sim.time<.5`),
  );
  await p.close();
  const q = await open('?demo');
  await q.waitForTimeout(1500);
  await q.touchscreen.tap(195, 700);
  await q.waitForTimeout(80);
  ok(
    'a tap mid-trailer starts a real run',
    await get(q, `__game.sim.time<.5&&__game.sim.throws<=1`),
  );
  await q.close();
}

const progress = (stars: number[], gear = 0) =>
  `localStorage.setItem('sth.snow.save',${JSON.stringify(JSON.stringify({ at: 1, data: { v: 1, stars, haul: stars.map(() => 21), time: stars.map(() => 65), gear, muted: false, run: null } }))})`;

/** The two sliders on the pause screen: a finger moves them, they are kept, and they never throw the ball. */
async function volumes(w: number, h: number) {
  const n = `volume ${h}`;
  const p = await open('', w, h);
  await p.touchscreen.tap(w / 2, h - 60);
  await p.waitForTimeout(500);
  await p.locator('#pause').tap();
  await p.waitForTimeout(200);
  await snap(p, `volume-${h}`);
  ok(
    `${n}: the pause screen still fits, with rows big enough for a thumb`,
    await get(
      p,
      `[...document.querySelectorAll('#screen > *, .volume')].every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})&&[...document.querySelectorAll('.volume')].every(b=>b.getBoundingClientRect().height>=44)`,
    ),
  );
  const save = `JSON.parse(localStorage.getItem('sth.snow.save')).data`;
  const throws = await get(p, `__game.sim.throws`);
  const row = (await p.locator('[data-volume=music] input').boundingBox())!;
  const c = await p.context().newCDPSession(p);
  const touch = (type: string, x?: number) =>
    c.send('Input.dispatchTouchEvent', {
      type: type as any,
      touchPoints: x === undefined ? [] : [{ x, y: row.y + 5, id: 1 }],
    });
  await touch('touchStart', row.x + row.width * 0.9);
  await touch('touchMove', row.x + row.width * 0.6);
  await touch('touchMove', row.x + row.width * 0.3);
  await touch('touchEnd');
  await p.waitForTimeout(600);
  ok(
    `${n}: dragging sets the music and leaves the effects alone`,
    await get(p, `${save}.music===30&&${save}.effects===100`),
  );
  await p.locator('#mute').tap();
  const effects = (await p.locator('[data-volume=effects] input').boundingBox())!;
  await p.touchscreen.tap(effects.x + effects.width / 2, effects.y + 5);
  await p.waitForTimeout(600);
  ok(
    `${n}: a tap sets the effects and switches the sound back on`,
    await get(
      p,
      `${save}.effects===50&&!${save}.muted&&!document.querySelector('#mute').className`,
    ),
  );
  ok(
    `${n}: still paused, and nothing was thrown`,
    await get(p, `__game.paused&&__game.sim.throws===${throws}`),
  );
  await p.reload();
  await p.waitForTimeout(500);
  ok(
    `${n}: kept after closing the page`,
    await get(
      p,
      `[...document.querySelectorAll('.volume input')].map(i=>i.value).join()==='30,50'`,
    ),
  );
  await p.locator('[data-volume=effects] input').focus();
  await p.keyboard.press('ArrowRight');
  ok(`${n}: arrow keys move it too`, await get(p, `document.activeElement.value==='55'`));
  await p.close();
}

async function menus(w: number, h: number) {
  const n = `menus ${h}`;
  const p = await open('', w, h);
  await p.waitForTimeout(300);
  await get(p, progress([3, 2, 1, 0, 0, 0]));
  await p.reload();
  await p.waitForTimeout(400);
  await snap(p, `title-back-${h}`);
  ok(
    `${n}: coming back offers the next stage`,
    (await p.locator('#screen .go').textContent())!.includes('4: ' + STAGES[3].name),
  );
  await p.locator('#screen [data-list]').tap();
  await p.waitForTimeout(100);
  await snap(p, `list-${h}`);
  const fit = await get(
    p,
    `[...document.querySelectorAll('#screen button')].every(b=>{const r=b.getBoundingClientRect();return r.left>=20&&r.right<=innerWidth-20&&r.top>=0&&r.bottom<=innerHeight-20&&r.height>=44&&b.scrollWidth<=b.clientWidth+1})`,
  );
  ok(`${n}: the whole list fits, with big enough buttons`, fit);
  ok(
    `${n}: 4 stages open, 2 locked`,
    (await p.locator('.stage:not([disabled])').count()) === 4 &&
      (await p.locator('.stage[disabled]').count()) === 2,
  );
  ok(
    `${n}: 6 stars open two helpers, not the third`,
    (await p.locator('.gear:not([disabled])').count()) === 3,
  );
  await p.locator('.gear').nth(2).tap();
  await p.waitForTimeout(80);
  ok(
    `${n}: a helper can be picked, and is kept`,
    await get(
      p,
      `document.querySelectorAll('.gear')[2].className.includes('on')&&JSON.parse(localStorage.getItem('sth.snow.save')).data.gear===2`,
    ),
  );
  await p.locator('.stage').nth(1).tap();
  await p.waitForTimeout(150);
  ok(
    `${n}: picking a stage starts it with the helper`,
    await get(p, `__game.state==='run'&&__game.sim.stage===1&&__game.sim.gear===2`),
  );
  await p.locator('#mute').tap();
  await p.waitForTimeout(80);
  ok(
    `${n}: mute works and is kept`,
    await get(
      p,
      `document.querySelector('#mute').className==='off'&&JSON.parse(localStorage.getItem('sth.snow.save')).data.muted===true&&__game.sim.throws===0`,
    ),
  );
  await get(p, progress([3, 3, 3, 3, 0, 0], 3));
  await p.goto('about:blank');
  await p.goto(url);
  await p.waitForTimeout(300);
  await p.close();
  const q = await open('?stage=1', w, h);
  await q.waitForTimeout(200);
  await get(q, progress([3, 3, 3, 3, 0, 0], 3));
  await q.reload();
  await q.waitForTimeout(300);
  await q.locator('#screen [data-list]').tap();
  await q.locator('.stage').nth(0).tap();
  await q.waitForTimeout(4000);
  await get(q, `(()=>{const s=__game.sim;s.gifts--;s.foeGift[0]=1;s.foeStun[0]=9})()`);
  await snap(q, `shake-${h}`);
  await q.locator('#shake').tap();
  await q.waitForTimeout(350);
  ok(
    `${n}: the Shake drops presents and throws everyone back`,
    await get(q, `__game.sim.shakes===0&&__game.sim.gifts+__game.sim.gone===8&&__game.sim.gone<3`),
  );
  await q.close();
}

async function firstTap() {
  // a plain tap starts a stage without throwing, and the lesson about lifting still comes
  const p = await open('?seed=3');
  const cdp = await p.context().newCDPSession(p);
  await p.waitForTimeout(400);
  await p.touchscreen.tap(195, 700);
  await p.waitForTimeout(120);
  ok(
    'the tap that starts the game does not throw the ball',
    await get(p, `__game.state==='run'&&__game.sim.throws===0`),
  );
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 195, y: 700, id: 1 }],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: 245, y: 700, id: 1 }],
  });
  await get(
    p,
    `(()=>{const s=__game.sim;s.ballRadius[s.heldBall]=.8;for(let i=0;i<4;i++)s.addFoe(0,s.ballX[s.heldBall]+1,s.ballZ[s.heldBall]+i*.1)})()`,
  );
  await p.waitForTimeout(400);
  ok(
    'and "Lift to let go!" is taught',
    await get(p, `document.querySelector('#hint.on')?.textContent==='Lift to let go!'`),
  );
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await p.close();
}

async function bounces() {
  // a big ball answers the glass with a flash and a number, a small one goes splat, and your own rebound can be caught
  const p = await open('?seed=3');
  await p.waitForTimeout(400);
  await p.touchscreen.tap(195, 700);
  await p.waitForTimeout(150);
  const shoot = (r: number) =>
    get(
      p,
      `(()=>{const s=__game.sim,b=s.heldBall;s.foeCount=s.propCount=0;s.ballRadius[b]=${r};s.ballX[b]=3.4;s.ballZ[b]=2;s.dirX=s.wantX=1;s.dirZ=s.wantZ=0;s.hold=true;s.release();window.__b=b;window.__hot=0;(function f(){if(__game.view.glass.hit.value.some(h=>h.w>.7))window.__hot=1;requestAnimationFrame(f)})();return b})()`,
    );
  await shoot(0.6);
  await p.waitForTimeout(500);
  ok(
    'a small ball goes splat on the glass: no bounce, no number',
    await get(p, `__game.sim.ballState[__b]!==2&&!document.querySelector('.mark.go')`),
  );
  await shoot(1.3);
  await p.waitForTimeout(350);
  ok(
    'a big one bounces: a flash on the glass, and no number when nobody was marked',
    await get(p, `__hot===1&&!document.querySelector('.mark.go')&&__game.sim.ballBounces[__b]>=1`),
  );
  // one toy the gold line promises, one a lucky blast would have to find
  const paid = await get(
    p,
    `(()=>{const s=__game.sim,b=s.heldBall;for(let q=0;q<s.ballState.length;q++)if(q!==b)s.ballState[q]=0;s.foeCount=s.propCount=0;s.ballRadius[b]=1.3;s.ballX[b]=3.4;s.ballZ[b]=2;s.wantX=1;s.wantZ=0;const who=new Set();
    const spots=[];const o={x:3.4,z:2,vx:s.launchSpeed(b),vz:0};let n=0;s.path(o,1.3,s.rollTime(b),false,who,(u,h,hard,seen)=>{if(seen===1&&++n===45)spots.push([o.x,o.z])});
    const i=s.addFoe(0,...spots[0]);s.foeRise[i]=0;s.foeShove[i]=0;s.hold=true;s.release(1,0);window.__b=b;return s.promised[b].size})()`,
  );
  await p.waitForTimeout(850);
  ok(
    'a toy on the gold line is marked and pays +3',
    paid === 1 && (await get(p, `document.querySelector('.mark.go')?.textContent==='+3'`)),
  );
  await get(
    p,
    `(()=>{const s=__game.sim,b=s.heldBall,q=__b;s.ballState[q]=2;s.ballEnergy[q]=9;s.ballAge[q]=.6;s.ballBounces[q]=1;s.ballRadius[q]=1.3;s.ballX[b]=-3;s.ballZ[b]=0;s.ballX[q]=-2;s.ballZ[q]=0;s.ballVelX[q]=-3;s.ballVelZ[q]=0;s.hold=true})()`,
  );
  await p.waitForTimeout(150);
  ok(
    'your own rebound can be caught, and starts with a bounce',
    await get(
      p,
      `__game.sim.ballRadius[__game.sim.heldBall]>=1.25&&__game.sim.ballBounces[__game.sim.heldBall]===1`,
    ),
  );
  await p.close();
}

async function aim() {
  // it leaves where the thumb points, at every size, however quick the swipe
  const p = await open('?seed=3');
  const cdp = await p.context().newCDPSession(p);
  await p.waitForTimeout(400);
  await p.touchscreen.tap(195, 700);
  await p.waitForTimeout(150);
  await get(
    p,
    `(()=>{const s=__game.sim,r=s.release.bind(s);s.release=(...a)=>{const v=r(...a);window.__dir=[s.dirX,s.dirZ];return v}})()`,
  );
  const touch = (type: string, x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchMove',
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });
  const off = (a: number) =>
    get(
      p,
      `Math.abs(Math.atan2(Math.sin(Math.atan2(__dir[1],__dir[0])-${a}),Math.cos(Math.atan2(__dir[1],__dir[0])-${a})))*57.3`,
    ) as Promise<number>;

  const flick = async (r: number, dx: number, dy: number, steps: number) => {
    await get(
      p,
      `(()=>{const s=__game.sim,b=s.heldBall;s.foeCount=s.propCount=0;s.ballX[b]=0;s.ballZ[b]=3.4;s.ballRadius[b]=${r}})()`,
    );
    await touch('touchStart', 195, 650);

    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', 195 + i * 8, 650);
      await p.waitForTimeout(16);
    }

    await p.waitForTimeout(150);
    await get(p, `__game.sim.ballRadius[__game.sim.heldBall]=${r}`);

    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', 259 + (dx * i) / steps, 650 + (dy * i) / steps);
      await p.waitForTimeout(16);
    }

    await touch('touchEnd');
    await p.waitForTimeout(60);
  };

  for (const r of [0.5, 1, 1.5]) {
    await flick(r, -140, 0, 6);
    const back = await off(Math.PI);
    await flick(r, 0, 120, 6);
    const side = await off(Math.PI / 2);
    await flick(r, 0, 15, 1);
    const twitch = await off(0);
    ok(
      `a ${r} m ball: swiped back ${back.toFixed(0)}, a quarter turn ${side.toFixed(0)}, a twitch ${twitch.toFixed(0)} degrees off`,
      back <= 5 && side <= 25 && twitch <= 13,
    );
  }

  await p.close();
}

async function account() {
  // Claude's own storage answers late: an impatient first tap must not wipe it
  for (const start of [true, false]) {
    const p = await (
      await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      })
    ).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(
      `window.__doc={at:5,json:JSON.stringify({v:1,stars:[3,2,1,0,0,0],haul:[30],time:[50],gear:1,muted:false,run:null})};window.claude={use:async n=>n==='user'?{id:async()=>'me'}:{doc:()=>({get:()=>new Promise(d=>setTimeout(()=>d({exists:true,data:()=>window.__doc}),1200)),set:async v=>{window.__doc=v}})}}`,
    );
    await p.goto(url);
    await p.waitForTimeout(300);

    if (start) {
      await p.touchscreen.tap(195, 700);
    }

    await p.waitForTimeout(start ? 11000 : 1800);
    ok(
      `account stars survive ${start ? 'starting before they arrive' : 'and show on the title'}`,
      (await get(
        p,
        `JSON.parse(window.__doc.json).stars.join()==='3,2,1,0,0,0'&&JSON.parse(localStorage.getItem('sth.snow.save')).data.stars[0]===3`,
      )) &&
        (start
          ? await get(p, `JSON.parse(window.__doc.json).run!==null`)
          : (await p.locator('#screen .go').textContent())!.startsWith('Play 4')),
    );
    await p.close();
  }
}

async function rough() {
  // the ways a real thumb breaks things
  const over = (p: Page) => wait(p, `__game.state==='over'`);
  const lose = (p: Page) => get(p, `(()=>{const s=__game.sim;s.gifts=0;s.gone=8})()`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });

  const page = async (q = '') => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url + q);
    await p.waitForTimeout(400);
    return p;
  };

  let p = await page();
  await p.touchscreen.tap(195, 650);
  await p.waitForTimeout(150);
  await get(p, `__game.sim.recalled=440`);
  await p.waitForTimeout(120);
  const early = await get(p, `__game.state==='run'`);
  await p.close();
  p = await page();
  ok(
    'closing the page right after winning keeps the win',
    early && (await p.locator('#screen .go').textContent())!.startsWith('Play 2'),
  );
  await p.close();
  p = await page('?stage=1');
  await p.locator('#screen .go').tap();
  await p.waitForTimeout(150);
  await lose(p);
  let seen = 0;

  for (let i = 0; i < 14; i++) {
    await p.touchscreen.tap(195, 300);
    await p.waitForTimeout(90);

    if (await get(p, `__game.state==='over'`)) {
      seen++;
    }
  }

  ok('tapping wildly through a loss still shows the result', seen >= 3);
  await p.close();
  p = await page('?stage=1');
  await p.locator('#screen .go').tap();
  await p.waitForTimeout(150);
  await get(p, `(()=>{const s=__game.sim;s.chain=30;s.chainTimer=9})()`);
  await lose(p);
  await over(p);
  await p.waitForTimeout(400);
  await p.locator('#mute').tap();
  await p.waitForTimeout(80);
  ok(
    'the sound button works on the result and does not restart',
    await get(p, `__game.state==='over'&&document.querySelector('#mute').className==='off'`),
  );
  ok(
    'a haul cut short by losing still counts',
    (await p.locator('#screen').textContent())!.includes('Best haul 30'),
  );

  for (let i = 0; i < 10; i++) {
    await p.locator('#screen .go').tap();
    await p.waitForTimeout(60);
    await lose(p);
    await over(p);
    await p.waitForTimeout(280);
  }

  await p.locator('#screen .go').tap();
  await p.waitForTimeout(200);
  ok(
    '10 losses and restarts in a row',
    await get(p, `__game.state==='run'&&__game.sim.time<1&&__game.sim.gone===0`),
  );
  const cdp = await ctx.newCDPSession(p);
  const t = (type: string, ...a: number[][]) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as any,
      touchPoints: a.map(([x, y, id]) => ({ x, y, id })),
    });
  const n = await get(p, '__game.sim.throws');
  await t('touchStart', [150, 650, 1]);
  await t('touchMove', [200, 650, 1]);
  await t('touchStart', [200, 650, 1], [300, 700, 2]);
  await t('touchMove', [200, 650, 1], [300, 600, 2]);
  await p.waitForTimeout(100);
  ok(
    'a second finger neither steers nor throws',
    await get(p, `__game.sim.hold&&__game.sim.wantX>.9&&__game.sim.throws===${n}`),
  );
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForTimeout(200);
  const at = await get(
    p,
    `(()=>{const r=q=>document.querySelector(q).getBoundingClientRect(),g=r('#game');return [r('#pause').left>=g.left,r('#mute').right<=g.right,__game.sim.time]})()`,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(200);
  ok(
    'turning the phone mid-drag keeps the run, and both buttons stay on screen',
    at[0] &&
      at[1] &&
      (await get(
        p,
        `__game.state==='run'&&__game.sim.time>${at[2]}&&Math.abs(__game.view.width-390)<1`,
      )),
  );
  await ctx.close();
}

async function stageShots(i: number) {
  // one still of each stage in full swing, and the last one's end
  const p = await open(`?stage=${i + 1}&seed=11&autoplay&speed=2`);
  await wait(p, `__game.sim.time>13`);
  await snap(p, `stage-${i + 1}`);
  ok(`stage ${i + 1} runs`, await get(p, `__game.sim.stage===${i}`));
  await p.close();
}

async function ending() {
  // beating the last stage
  const p = await open('');
  await p.waitForTimeout(200);
  await get(p, progress([1, 1, 1, 1, 1, 0]));
  await p.reload();
  await p.waitForTimeout(300);
  await p.locator('#screen .go').tap();
  await p.waitForTimeout(1200);
  await get(
    p,
    `(()=>{const s=__game.sim,i=[...s.foeKind].indexOf(6);s.foeHealth[i]=1;s.foeRise[i]=0;const b=s.heldBall;s.ballBoxes[b]=1;s.ballPassengers[b]=3;s.ballRadius[b]=1.2;s.foeX[i]=0;s.foeZ[i]=-4;s.ballX[b]=3.4;s.ballZ[b]=-4;s.dirX=-1;s.dirZ=0;s.hold=true;s.release()})()`,
  );
  await wait(p, `__game.state==='over'`);
  await p.waitForTimeout(250);
  ok(
    'the last stage ends when the manager does',
    await get(
      p,
      `__game.sim.phase==='won'&&document.querySelector('#screen').textContent.includes('He has been')`,
    ),
  );
  await snap(p, 'ending');
  await p.close();
}

async function stress() {
  const p = await open('?stress');
  await p.waitForTimeout(5500);
  console.log('stress (this Mac, headless):\n' + (await p.locator('#stats').textContent()));
  ok('stress holds 300', await get(p, `__game.sim.foeCount>=285`));
  await snap(p, 'stress');
  await p.close();
}

const run = async (n: string, f: () => Promise<void>) => {
  try {
    await f();
  } catch (e) {
    ok(n + ' crashed: ' + (e as Error).message.split('\n')[0], false);
  }
};

const parts: Record<string, (() => Promise<void>)[]> = {
  touch: [
    () => touch(390, 844),
    () => touch(390, 664),
    () => touch(375, 553),
    keyboard,
    pauseTest,
    firstTap,
    bounces,
    aim,
  ],
  save: [
    () => saveTest(390, 844),
    () => saveTest(375, 553),
    noStorage,
    account,
    () => volumes(390, 844),
    () => volumes(375, 553),
    () => menus(390, 844),
    () => menus(375, 553),
    ending,
  ],
  rough: [rough],
  show: [frames, autoRun, demo, ...STAGES.map((_, i) => () => stageShots(i))],
};
const part = process.argv[2]; // touch, save, rough, show or stress; everything if left out

for (const [k, fs] of Object.entries(parts)) {
  if (!part || part === k) {
    await Promise.all(fs.map((f, i) => run(`${k} ${i + 1}`, f)));
  }
}

if (!part || part === 'stress') {
  await run('stress', stress);
} // alone, so its timing means something

ok('no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''), !errors.length);
await browser.close();
server.close();
process.exit(bad ? 1 : 0);
