import { C, GEAR, K, STAGES } from './config.ts'
import { B, EV, PAID, POWER, Sim } from './sim.ts'
import { Bot, DEMO } from './bot.ts'
import { View } from './view.ts'
import { flush, kept, onNewer, open, setRun, total, where, write } from './save.ts'
import { duck, hush, music, mute, play, Rig, rumble, step, unlock } from './audio.ts'

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!
const args = new URLSearchParams(location.search)
const stress = args.has('stress'), demoAsked = args.has('demo'), speed = Math.min(8, Number(args.get('speed')) || 1)
const game = $('#game'), plate = $('#plate'), hud = $('#hud'), pauseBtn = $('#pause'), giftsEl = $('#gifts'), totalEl = $('#total'), screenEl = $('#screen'), stick = $('#stick'), knob = $('#stick i'), cry = $('#cry'), hint = $('#hint'), stats = $('#stats'), shakeBtn = $('#shake'), muteBtn = $('#mute'), haulEl = $('#haul')
const marks = [...document.querySelectorAll<HTMLElement>('.mark')]
const tags = [...document.querySelectorAll<HTMLElement>('.tag')]
const view = new View($<HTMLCanvasElement>('#view'))
view.renderer.domElement.addEventListener('webglcontextlost', () => location.reload())

/** title: a bot rolls behind the name until you touch it. */
type State = 'title' | 'run' | 'over'
let auto = args.has('autoplay'), demo = false, state: State = 'title', paused = false, menu = false, shownAt = 0, overDue = 0, sim!: Sim, bot = new Bot('mixed'), slow = 0, slowK = 1, savedAt = 0
let stage = Math.max(0, Math.min(STAGES.length - 1, (Number(args.get('stage')) || open(kept) + 1) - 1))
/** Where the title starts you: the next unplayed stage, or the one in the address. */
const first = () => args.has('stage') ? Math.max(0, Math.min(STAGES.length - 1, Number(args.get('stage')) - 1 || 0)) : open(kept)
const seedOf = () => Number(args.get('seed')) || Math.floor(Math.random() * 1e9)
const newSim = (n = stage, gear = kept.gear) => { sim = new Sim(seedOf(), n, gear, stress); view.reset() }
const starRow = (n: number) => [0, 1, 2].map(i => `<i class="star${i < n ? ' on' : ''}"></i>`).join('')

/** Real play on screen: not a title, not the card at the end of the trailer. */
const live = () => state === 'run' && !(demo && screenEl.className)
function show(html: string, end = false) { game.classList.toggle('menu', end); cry.className = ''; for (const m of marks) m.className = 'mark'; screenEl.innerHTML = html; screenEl.className = end ? 'on end' : 'on'; shownAt = performance.now(); say('') }
function title() {
  state = 'title'; paused = menu = false; hud.hidden = true; pauseBtn.hidden = true; shakeBtn.hidden = true
  const n = first(), begun = total(kept) > 0 || n > 0
  show(`<h3>Sleigh the Horde</h3><h1>Snowball<br>of Doom</h1><div class="gap"></div>${begun ? `<div class="row"><div class="go" data-play="${n}">Play ${n + 1}: ${STAGES[n].name}</div></div><div class="alt" data-list>All shifts</div>` : '<div class="go">Tap to play</div>'}`)
}
/** Every stage, its stars, and the one thing you may take with you. */
function list() {
  const top = open(kept), all = total(kept); menu = true; paused = false; state = 'title'; hud.hidden = pauseBtn.hidden = shakeBtn.hidden = true
  show(`${kept.run ? '<div class="alt" data-back>Back to work</div>' : '<h1>Shifts</h1>'}<div id="stages">${STAGES.map((s, i) => `<button class="stage" data-play="${i}"${i > top ? ' disabled' : ''}><b>${i + 1}</b><span>${s.name}<small>${i > top ? 'Finish the one before' : kept.stars[i] ? `Best haul ${kept.haul[i]}, best time ${clockText(kept.time[i])}` : s.memo}</small></span>${starRow(kept.stars[i])}</button>`).join('')}</div>
<p class="quiet">Take one with you. ${all} of ${STAGES.length * 3} stars</p><div id="gear">${GEAR.map((g, i) => `<button class="gear${kept.gear === i ? ' on' : ''}" data-gear="${i}"${all < g.stars ? ' disabled' : ''}>${g.name}<small>${all < g.stars ? `At ${g.stars} stars` : g.what}</small></button>`).join('')}</div>`, true)
}
const clockText = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const KEPT = { account: 'Saved to your account.', browser: 'Saved in this browser.', nowhere: 'Saving is blocked here: this run ends when you close the page.' }
/** Back to work or start over: shown when paused, and when an unfinished run is found. */
function choice(head: string) {
  show(`<h1>${head}</h1><p>${sim.stage + 1}: ${sim.st.name}. ${sim.recalled} recalled, ${sim.gone} lost.</p><div class="go">Back to work</div><div class="alt" data-again>Start over</div><div class="alt" data-list>All shifts</div><p class="quiet">${KEPT[where()]}</p>`, true)
  paused = true; state = 'run'; stage = sim.stage; hud.hidden = false; pauseBtn.hidden = true; shakeBtn.hidden = true; hudKey = -1; updateHud()
}
/** Offers the unfinished run if there is a sound one. */
function offerSaved(): boolean {
  const d = kept.run; if (!d) return false
  const s = Sim.load(d.sim); if (!s) { setRun(null); return false }
  sim = s; view.restore(s, d.riders); acc = slow = overDue = 0; choice('Unfinished<br>business'); return true
}
const saving = () => state === 'run' && !auto && !demo && !stress && sim.phase === 'play'
function save() { if (saving()) { setRun({ sim: sim.save(), riders: view.riders() }); savedAt = performance.now() } }
function pause() {
  if (paused || !saving()) return
  letGo(false); keys.clear(); sim.hold = false; rumble(0, 0, 0, 0); hush(); save(); flush(); choice('Paused')
}
function start(n = stage) {
  stage = n; if (!auto && !stress) setRun(null); newSim(n); state = 'run'; paused = menu = false; mashed = false; overDue = slow = acc = 0; screenEl.className = ''; game.classList.remove('menu'); hud.hidden = false; pauseBtn.hidden = false; cry.className = ''; hudKey = -1
  shakeBtn.hidden = GEAR[sim.gear].id !== 'shake'; taught.clear(); view.shakeUp(); play('shake'); if (n || kept.stars[0]) say(sim.st.memo, 3.5); else say('Drag to roll.', 60); crySo = 0; level = .2
}
/** Trailer: the real game played by a bot, then the title over it. A tap at any point starts your own run. */
function startDemo() {
  state = 'run'; hud.hidden = false; demo = auto = true; bot = new Bot('mixed', DEMO.seed); view.reset(); sim = new Sim(DEMO.seed, DEMO.stage); view.shakeUp()
  while (sim.t < DEMO.from) { bot.act(sim); sim.tick(); sim.evn = 0 }
}
const LOST = ['Cause of failure: trampled by dessert.', 'The presents have been reallocated to people who came and took them.', 'Santa is aware of the situation and has left the country.', 'Your shift has been covered. So have you, with snow.', 'Head Office thanks you for your interest in security.', 'We have recalled the products. They have declined.', 'An investigation found that it was you.', 'Your exit interview was this.', 'The globe will be shaken again in the morning. So will you.', 'Snow is not a recognised form of safety equipment.', 'Loss was within budget. You were not.', 'A plaque will be made. It will not mention you.', 'The gingerbread men have left a five-star review.', 'Christmas will proceed without gifts, joy or you.']
const WON = ['Refunded: 0.', 'Your bonus is a snowball.', 'Management takes full credit.', 'This has been logged as a hobby.', 'Expect more work.', 'He has been promoted. Sideways, in pieces.']
let lostAt = Math.floor(Math.random() * LOST.length)
let ended = { best: 0, rec: false, got: undefined as (typeof GEAR)[number] | undefined }
/** The moment it ends, so closing the page before the result shows still keeps it. */
function record() {
  const i = sim.stage, won = sim.phase === 'won', n = sim.stars(), before = total(kept), best = Math.max(sim.best, sim.chain), rec = best > kept.haul[i] // losing cuts a haul short, but it still happened
  if (!auto && !stress) {
    if (won && (!kept.time[i] || sim.t < kept.time[i])) kept.time[i] = Math.ceil(sim.t)
    kept.haul[i] = Math.max(kept.haul[i], best); kept.stars[i] = Math.max(kept.stars[i], n); kept.run = null; write(); flush()
  }
  const now = total(kept); ended = { best, rec, got: GEAR.find(g => g.stars > before && g.stars <= now) }
}
function over() {
  state = 'over'; hud.hidden = pauseBtn.hidden = shakeBtn.hidden = true
  const i = sim.stage, won = sim.phase === 'won', st = sim.st, last = i === STAGES.length - 1, { best, rec, got } = ended
  if (won) show(`<h1>${last ? 'He has been<br>let go' : 'Shift<br>complete'}</h1><ul class="goals"><li><i class="star on"></i>Finished in ${clockText(sim.t)}</li><li><i class="star${sim.gone <= st.keep ? ' on' : ''}"></i>Lose ${st.keep} presents or fewer (lost ${sim.gone})</li><li><i class="star${best >= st.haul ? ' on' : ''}"></i>One haul of ${st.haul} (best ${best}${rec ? ', a record' : ''})</li></ul><p>${got ? `New: ${got.name}. ${got.what}.` : WON[i]}</p>
<div class="go" data-play="${last ? i : i + 1}">${last ? 'Again' : `Next: ${STAGES[i + 1].name}`}</div><div class="row">${last ? '' : '<div class="alt" data-again>Again</div>'}<div class="alt" data-list>All shifts</div></div>`, true)
  else show(`<h1>They got<br>the presents</h1><div class="big">${sim.recalled}<small>${st.boss ? '' : ` of ${st.quota}`} recalled</small></div><p>${LOST[lostAt++ % LOST.length]}</p>${best ? `<p class="quiet">Best haul ${best}${rec ? ', a record' : `, record ${kept.haul[i]}`}</p>` : ''}<div class="go">Again</div><div class="alt" data-list>All shifts</div>`, true)
}
let hudKey = -1, giftN = 0
function updateHud() {
  const boss = sim.st.boss ? sim.ek.indexOf(K.boss) : -1, hp = boss >= 0 && boss < sim.n ? sim.ehp[boss] : 0, out = sim.st.gifts - sim.gifts - sim.gone, key = ((((sim.recalled * 16 + sim.gifts) * 16 + sim.gone) * 16 + hp) * 2 + sim.shakes % 2) * 8 + sim.stage
  if (key === hudKey) return
  hudKey = key; totalEl.innerHTML = sim.st.boss ? `<small>Manager</small><span class="hp">${Array.from({ length: C.boss.hits }, (_, i) => `<i${i < hp ? '' : ' class="off"'}></i>`).join('')}</span>` : `${sim.recalled}<small> of ${sim.st.quota}<span class="what"> recalled</span></small>`
  if (giftN !== sim.st.gifts) { giftN = sim.st.gifts; giftsEl.innerHTML = '<i></i>'.repeat(giftN) }
  for (let i = 0; i < giftN; i++) giftsEl.children[i].className = i < sim.gifts ? '' : i < sim.gifts + out ? 'out' : 'gone'
  giftsEl.className = sim.st.gifts - sim.gone <= 2 ? 'low' : ''; shakeBtn.classList.toggle('used', !sim.shakes)
}
// ---------- one short line at a time, when it matters
const taught = new Set<string>(), URGENT = ['lift', 'thief', 'boss', 'review', 'k1', 'goal']; let sayFor = 0, saidAt = 0
function say(s: string, secs = 3) { if (s && performance.now() < crySo) return; sayFor = s ? secs : 0; if (s) hint.textContent = s; hint.className = s ? 'on' : '' }
function teach(id: string, s: string, secs = 3) { if (taught.has(id) || demo || state !== 'run' || sim.stage === 0 && !sim.throws && id !== 'lift') return; // rolling and lifting come first
  if (sayFor > 0 && !URGENT.includes(id) || performance.now() - saidAt < 6000 && !URGENT.includes(id)) return // one thing at a time: it will come up again
  if (performance.now() < crySo) return
  taught.add(id); saidAt = performance.now(); say(s, secs) }

// ---------- sound, slow motion, shouting
const SHOUT: [number, string][] = [[110, 'FULL<br>RECALL'], [75, 'MASS<br>LAYOFF'], [50, 'TURKEY'], [30, 'STRIKE']]
const POWER_SAYS = ['', `${POWER[1]}: fast and far.`, `${POWER[2]}: it splits as it leaves.`, `${POWER[3]}: a far bigger bang.`]
const TELL: Partial<Record<number, string>> = { [K.toy]: 'It is ticking. Throw it!', [K.sled]: 'A sled aboard: this one is a rocket.', [K.snowman]: 'Snowman aboard: an instant big ball.', [K.bauble]: 'Baubles go bang on the glass.', [K.brute]: 'You have rolled up a manager.' }
function react() {
  const quiet = !live()
  for (let i = 0; i < sim.evn; i++) {
    const v = sim.evV[i], r = sim.br[sim.h]
    if (quiet) continue
    switch (sim.evT[i]) {
      case EV.gulp: play('gulp', step(Math.min(8, sim.bcargo[sim.h] * .6)) * Math.max(.55, 1.05 - r * .2), v === K.brute || v === K.snowman ? 1.6 : .8); if (TELL[v]) teach('k' + v, TELL[v]!); if (sim.stage === 0 && sim.bcargo[sim.h] >= 4) teach('lift', 'Lift to let go!', 99); break
      case EV.release: play(v > .95 ? 'bigthrow' : 'throw', Math.max(.7, 1.35 - v * .35), .4 + v * .5); if (hint.textContent === 'Lift to let go!' || hint.textContent === 'Drag to roll.') say(''); taught.add('lift'); break
      case EV.knock: play('pin', step(sim.chain / 6) * (.97 + Math.random() * .06), .7); if (sim.evI[i] & PAID) mark(sim.evX[i], sim.evZ[i], 1.6, C.bank.pay); break
      case EV.land: if (v > 1.3 && slow <= 0) { slow = .07; slowK = .12 } break // a big one lands: the world holds its breath
      case EV.boom: play('boom', 1 + Math.random() * .3, .7); break
      case EV.jingle: play('jingle', .95 + Math.random() * .15, .9); break
      case EV.burst: play('burst', Math.max(.6, 1.5 - v * .22), .3 + v * .2); break
      case EV.bonk: play('bonk'); slow = .09; slowK = .1; teach('bonk', 'Too big for that snowball.'); break
      case EV.clank: play('clank', 1, .8); if (sim.st.boss && !v) teach('boss', 'Snow does nothing. Light a pudding!', 4); break
      case EV.hurt: play('hurt'); slow = .3; slowK = .15; shout(v ? 'OW' : 'TIMBER', v > 5 ? 'He felt that' : v > 3 ? 'The hat is off' : v > 1 ? 'One arm is off' : v ? 'Both arms are off' : 'He is down'); break
      case EV.grab: play('grab'); teach('thief', 'He has a present. Get him!'); break
      case EV.pud: { const again = performance.now() - boomAt < 700; booms = again ? booms + 1 : 0; boomAt = performance.now(); play('boom', .62 * step(booms), 1); duck(); if (booms > 1) { slow = .07; slowK = .15 } teach('pud', 'Puddings are flammable. Legal knows.'); break }
      case EV.lit: play('tick', 1.6, .9); break
      case EV.nudge: play('bonk', 1.5, .3); teach('nudge', 'Too small to light it. It rolls, though.', 3); break
      case EV.crate: play('clank', .8, .7); teach('crate', 'Roll over it for a better throw.'); break
      case EV.power: play('strike', 1.3, .7); if (!taught.has('p' + v)) { taught.add('p' + v); say(POWER_SAYS[v], 2.5) } break
      case EV.singe: play('bonk', .7); slow = .08; slowK = .1; teach('singe', 'Too close to the pudding.'); break
      case EV.miss: play('lost', 1.3, .5); teach('miss', 'Hit nobody. They all got out.'); break
      case EV.crowded: play('gulp', .6, .3); teach('room', 'No room left. Lift to let go!'); break
      case EV.lost: play('lost'); if (sim.gone >= sim.st.gifts) { shout('LAST ONE', sim.evI[i] ? 'He ate it' : 'They got every present'); break } teach('lost', sim.evI[i] ? 'He ate it.' : 'One gone. Haul 40 to win it back.'); break
      case EV.back: play('back'); if (!sim.evX[i] && !sim.evZ[i]) teach('refund', 'Haul of 40: a present came back.'); break
      case EV.wriggle: play('full'); teach('grip', 'They are climbing out. Throw!'); break
      case EV.tick: play('tick', 1 + v * .8, .5 + v * .5); break
      case EV.pop: play('burst', .8, 1); play('boom', .8); slow = .12; slowK = .1; teach('pop', 'You held the box too long.'); break
      case EV.tilt: play('tilt'); break
      case EV.review: play('full', .6); teach('review', 'Performance review. Leave the red!'); break
      case EV.stomp: play('boom', .6, 1); duck(); break
      case EV.shake: play('shake'); break
      case EV.bank: { const n = sim.evI[i]; if (n < 0) { play('bonk', 1.3, .25); break } if (!n) { play('bank', .5, .16); break }
        play('bank', step(n * 2 - 2), .45 + v * .3); if (sim.stage < 2) teach('bounce', 'After a bounce, the gold-marked ones pay extra.', 3.5); break }
      case EV.splat: play('splat', 1, .8); teach('splat', 'Too small to bounce. Roll it bigger.', 3); break
      case EV.caught: play('caught'); say('Caught it! Gold-marked ones pay extra.', 2.5); break
      case EV.score: play('score', 1, .6); totalEl.className = ''; void totalEl.offsetWidth; totalEl.className = 'hit'; if (sim.stage === 0) teach('goal', `Recall ${sim.st.quota} before the presents go.`, 4); break // the plate jumps as it counts
      case EV.strike: play('strike', step(Math.min(4, v / 30 - 1)), 1); duck(); view.punch(.25); if (v >= sim.st.haul && v - sim.st.haul < 30) { slow = .1; slowK = .2 } break // only the haul the stage asks for slows time
      case EV.haul: { const s = SHOUT.find(x => v >= x[0]); if (s) shout(s[1], `${v} in one haul`) } break
      case EV.end: play(v ? 'win' : 'lose'); slow = .6; slowK = .25; break
    }
  }
}
let crySo = 0, boomAt = 0, booms = 0, level = .1, beat = 0 // crySo: until when the big words are up
function shout(big: string, small: string) { say(''); crySo = performance.now() + 1300; cry.innerHTML = `${big}<small>${small}</small>`; cry.className = ''; void cry.offsetWidth; cry.className = 'go' }
const pt = { x: 0, y: 0 }
/** What a called shot pays, over the ones it hit. Hits close together add up in one number. */
let markI = 0; const markAt = marks.map(el => ({ el, x: 0, y: 0, t: 0, k: 0 }))
function mark(x: number, z: number, y: number, n: number) {
  const now = performance.now(); view.project(x, y, z, pt); const px = Math.max(36, Math.min(view.w - 36, pt.x)); let py = Math.max(108, pt.y)
  let m = markAt.find(m => now - m.t < 450 && Math.abs(m.x - px) < 90 && Math.abs(m.y - py) < 70)
  if (m) m.k += n
  else {
    for (let q = 0; q < tags.length; q++) if (tagN[q] > 0 && Math.abs(tagX[q] - px) < 64 && py > tagY[q] - 62 && py < tagY[q] + 26) py = tagY[q] + 26 // under the count, not on it
    m = markAt[markI++ % marks.length]; m.x = px; m.y = py; m.k = n; m.el.style.left = `${px}px`; m.el.style.top = `${py}px`
  }
  m.t = now; m.el.textContent = `+${m.k}`; m.el.className = 'mark'; void m.el.offsetWidth; m.el.className = `mark go${m.k >= 15 ? ' hot' : ''}`
}
const tagN = new Int32Array(tags.length).fill(-1), tagX = new Float32Array(tags.length), tagY = new Float32Array(tags.length); let chainWas = 0
/** The haul so far, on its own small plate, next to what the third star asks for. */
function drawHaul() {
  const n = live() && sim.chain >= 8 ? sim.chain : 0; if (n === chainWas) return
  if (n) { haulEl.innerHTML = `Haul ${n}<small> of ${sim.st.haul}<i class="star"></i></small>`; if (n > chainWas) { haulEl.className = ''; void haulEl.offsetWidth } haulEl.className = n >= sim.st.haul ? 'on gold' : 'on' } else haulEl.className = ''
  chainWas = n
}
function drawTags() { // a running count above every loose ball
  let k = 0; const now = performance.now()
  for (let b = 0; b < C.max.balls && k < tags.length; b++) {
    if (sim.bs[b] < B.thrown || sim.bcount[b] < 2 || !live()) continue
    const el = tags[k], c = sim.bcount[b] + sim.bplus[b], rich = sim.bplus[b] > 0; view.project(sim.bx[b], sim.br[b] * 2 + .8, sim.bz[b], pt)
    el.style.visibility = 'visible'; if (tagN[k] !== c) { tagN[k] = c; el.textContent = String(c); el.classList.toggle('rich', rich) } tagX[k] = Math.max(30, Math.min(view.w - 30, pt.x)); tagY[k] = Math.max(84, pt.y); for (const m of markAt) if (now - m.t < 700 && Math.abs(m.x - tagX[k]) < 64 && tagY[k] > m.y - 24 && tagY[k] < m.y + 70) tagY[k] = m.y - 24 // the count steps up over a fresh bonus
    el.style.transform = `translate(${tagX[k]}px,${tagY[k++]}px) translate(-50%,-100%) scale(${Math.min(1.7, .8 + c * .018)})`
  }
  for (; k < tags.length; k++) { tags[k].style.visibility = 'hidden'; tagN[k] = -1 }
}

// ---------- one thumb, anywhere. Only a real lift throws.
let resumeTap = false, mashed = false, pid = -1, ox = 0, oy = 0, tx = 0, ty = 0
const REACH = 46, DEAD = 6, keys = new Set<string>()
function local(e: PointerEvent) { const r = game.getBoundingClientRect(); tx = e.clientX - r.left; ty = e.clientY - r.top }
function steer() {
  let dx = tx - ox, dy = ty - oy; const d = Math.hypot(dx, dy)
  if (d > REACH) { ox += dx / d * (d - REACH); oy += dy / d * (d - REACH); dx *= REACH / d; dy *= REACH / d } // the base follows, so turning back is instant
  if (d > DEAD) { resumeTap = false; sim.wantX = dx / d; sim.wantZ = dy / d; const m = Math.hypot(sim.wantX, sim.wantZ); sim.wantX /= m; sim.wantZ /= m }
  trail.push([performance.now(), tx, ty, sim.wantX, sim.wantZ]); if (trail.length > 40) trail.shift()
  const bx = Math.max(76, Math.min(view.w - 76, ox)), by = Math.max(76, Math.min(view.h - 86, oy))
  stick.style.transform = `translate(${bx}px,${by}px)`; knob.style.transform = `translate(${dx}px,${dy}px)`
}
const trail: [number, number, number, number, number][] = []
/** The way the thumb pointed: a twitch or a slide in the last moments of lifting doesn't count, a real turn does. */
function meant(): [number, number] { const now = performance.now(); let k = trail.length - 1; while (k > 0 && trail[k][0] > now - 60) k--; const o = trail[k]; if (!o) return [sim.wantX, sim.wantZ]
  return Math.hypot(tx - o[1], ty - o[2]) <= 16 && o[3] * sim.wantX + o[4] * sim.wantZ > .5 ? [o[3], o[4]] : [sim.wantX, sim.wantZ] }
function letGo(throwIt: boolean) { if (pid === -1) return; pid = -1; stick.style.visibility = 'hidden'; if (throwIt && !resumeTap) sim.release(...meant()); else sim.hold = false }
function resume() { paused = false; screenEl.className = ''; game.classList.remove('menu'); pauseBtn.hidden = false; lastT = 0; savedAt = performance.now() }
game.addEventListener('pointerdown', e => {
  unlock()
  const el = e.target as HTMLElement, on = (q: string) => !!el.closest(q)
  if (on('#mute, #pause, #shake, .alt, #stages, #gear') || pid !== -1) return // those answer to a click
  resumeTap = false
  if (demo) { demo = auto = false; if (offerSaved()) return; start(open(kept)); resumeTap = true }
  else if (paused) { if (!on('.go')) return; resume(); resumeTap = true } // this same touch can steer, but a plain tap must not throw the ball
  else if (state !== 'run') { if (menu || performance.now() - shownAt < (mashed ? 900 : 250)) return; const won = state === 'over' && sim.phase === 'won'; if (won && !on('.go')) return; const to = el.closest<HTMLElement>('[data-play]'); start(to ? Number(to.dataset.play) : state === 'title' ? first() : stage); resumeTap = true } // the tap that starts a stage never throws
  if (sim.phase !== 'play') mashed = true // still tapping as it ended: give them longer to see the result
  if (sim.phase !== 'play' || auto) return
  local(e); pid = e.pointerId; ox = tx; oy = ty
  try { game.setPointerCapture(pid) } catch { /* already gone */ }
  sim.hold = true; sim.wantX = sim.dirX; sim.wantZ = sim.dirZ; trail.length = 0; view.press(sim); play('press', 1, .5); stick.style.visibility = 'visible'; steer()
})
game.addEventListener('pointermove', e => { if (e.pointerId === pid) { local(e); steer() } })
addEventListener('pointerup', e => { unlock(); if (e.pointerId === pid) letGo(true) })
addEventListener('pointercancel', e => { if (e.pointerId === pid) letGo(false) })
game.addEventListener('lostpointercapture', e => { const id = e.pointerId; setTimeout(() => { if (id === pid) letGo(false) }) }) // after a normal lift this finds nothing to do
addEventListener('touchend', unlock)
for (const n of ['contextmenu', 'gesturestart', 'selectstart']) addEventListener(n, e => e.preventDefault())
pauseBtn.addEventListener('click', () => { play('click'); pause() })
shakeBtn.addEventListener('click', () => { if (state === 'run' && !paused && !sim.shake() && sim.phase === 'play') say('Used up. A haul of 40 refills it.', 2.5) })
screenEl.addEventListener('click', e => {
  const el = (e.target as HTMLElement), on = (q: string) => el.closest<HTMLElement>(q); if (on('button, .go, .alt')) play('click')
  if (on('[data-back]')) { if (!offerSaved()) list() }
  else if (on('[data-list]')) list()
  else if (on('[data-again]')) start()
  else if (menu && on('.stage')) start(Number(on('.stage')!.dataset.play))
  else if (menu && on('.gear')) { kept.gear = Number(on('.gear')!.dataset.gear); write(); list() }
})
const showMute = () => { mute(kept.muted); muteBtn.className = kept.muted ? 'off' : '' }
muteBtn.addEventListener('click', () => { kept.muted = !kept.muted; write(); showMute(); play('click') })
// Mac keyboard: arrows or WASD roll, letting go of them (or space) throws
function keySteer() {
  const k = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0), x = k('d', 'arrowright') - k('a', 'arrowleft'), z = k('s', 'arrowdown') - k('w', 'arrowup')
  if (x || z) { const m = Math.hypot(x, z); sim.hold = true; sim.wantX = x / m; sim.wantZ = z / m }
}
addEventListener('keydown', e => {
  unlock(); const k = e.key.toLowerCase(); if (k.startsWith('arrow') || k === ' ') e.preventDefault()
  if (e.repeat) return
  if (k === 'm') muteBtn.click()
  if (k === 'e') shakeBtn.click()
  if (demo) { demo = auto = false; if (offerSaved()) return; start(open(kept)) }
  if (paused) { if (k === ' ' || k === 'enter' || k === 'p' || k === 'escape') resume(); return }
  if (state === 'run' && (k === 'p' || k === 'escape')) { pause(); return }
  if (state !== 'run') { if (menu) return; if (performance.now() - shownAt > 250 && (k === ' ' || k === 'enter' || k.startsWith('arrow') || 'wasd'.includes(k))) start(state === 'over' && sim.phase === 'won' ? Math.min(STAGES.length - 1, stage + 1) : state === 'title' ? first() : stage); else return }
  if (k === ' ') { sim.release(sim.wantX, sim.wantZ); keys.clear() } else keys.add(k); keySteer()
})
let both: [number, number, number] = [0, 0, 0]
addEventListener('keyup', e => { const had = keys.size, now = performance.now(); if (had === 2) both = [now, sim.wantX, sim.wantZ]; keys.delete(e.key.toLowerCase()); if (had && !keys.size && pid === -1 && !auto) { if (now - both[0] < 90) sim.release(both[1], both[2]); else sim.release(sim.wantX, sim.wantZ) } else keySteer() })
addEventListener('blur', () => { keys.clear(); letGo(false); if (!auto) sim.hold = false })
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { unlock(); lastT = 0; return }
  rumble(0, 0, 0, 0); hush(); pause(); flush()
})
addEventListener('pagehide', () => { if (!paused) save(); flush() })

// ---------- loop
let acc = 0, lastT = 0, simMs = 0, drawMs = 0, frames = 0, ticks = 0, fpsT = 0, worst = 0
function frame(now: number) {
  requestAnimationFrame(frame)
  const raw = lastT ? (now - lastT) / 1000 : 1 / 60, real = Math.min(.1, raw); lastT = now
  if (slow > 0) slow -= real
  const dt = paused ? 0 : real * (slow > 0 ? slowK : 1) * (state !== 'over' ? speed : 1)
  if (sayFor > 0 && !paused && (sayFor -= real) <= 0) say('')
  if (state !== 'over' && !paused) {
    acc += dt; const t0 = performance.now()
    while (acc >= C.step) { acc -= C.step; if ((auto || state === 'title') && sim.phase === 'play') bot.act(sim); sim.tick(); ticks++ }
    simMs += performance.now() - t0
    if (demo && sim.phase !== 'play') sim.evn = 0 // the trailer rests on the title
    if (state === 'title' && sim.phase !== 'play') { sim.evn = 0; bot = new Bot('mixed', seedOf()); newSim(stage, 0) } // the globe behind the title never stops
    react(); view.events(sim); sim.evn = 0; if (state === 'run') updateHud()
    if (now - savedAt > 2000) save()
    let lv = 0, lr = 0; for (let b = 0; b < C.max.balls; b++) if (sim.bs[b] === B.thrown && sim.br[b] > lr) { lr = sim.br[b]; lv = Math.hypot(sim.bvx[b], sim.bvz[b]) }
    if (live()) { // the band: grows with the haul and the quota, nervous when somebody's running with a present
      let thief = false; for (let i = 0; i < sim.n; i++) if (sim.egift[i]) { thief = true; break }
      const want = sim.phase !== 'play' ? 0 : Math.min(1, .2 + Math.min(.5, sim.chain / 90) + (sim.st.quota ? sim.recalled / sim.st.quota * .3 : .3) + (sim.hold ? sim.br[sim.h] * .08 : 0)); level += (want - level) * Math.min(1, dt * (want > level ? 5 : .8))
      if (sim.phase === 'play') { music(level, thief); if (sim.st.gifts - sim.gone <= 2 && !stress && (beat -= dt) <= 0) { beat = .95; play('heart', 1, .7) } } else hush()
    } else if (state === 'title') music(.1, false)
    if (live()) rumble(sim.hold && sim.phase === 'play' ? Math.hypot(sim.bvx[sim.h], sim.bvz[sim.h]) : 0, sim.br[sim.h], sim.phase === 'play' ? lv : 0, lr)
    if (demo && sim.t >= DEMO.from + DEMO.secs && screenEl.className === '') { title(); state = 'run'; hush() }
    if (!demo && state === 'run' && sim.phase !== 'play') { if (!overDue) { overDue = now + 900; pauseBtn.hidden = true; record(); letGo(false) } else if (now >= overDue) over() }
  }
  const t1 = performance.now()
  view.draw(sim, sim.phase === 'play' ? Math.min(1, acc / C.step) : 1, dt, state !== 'over' && sim.hold); drawTags(); drawHaul()
  if (!stress && !document.hidden) view.pace(raw * 1000)
  drawMs += performance.now() - t1; frames++; worst = Math.max(worst, raw * 1000)
  if (stress && now - fpsT > 1000) {
    let stuck = 0; for (let b = 0; b < C.max.balls; b++) if (sim.bs[b] === B.thrown || sim.bs[b] === B.held) stuck += sim.bcargo[b]
    stats.textContent = `${(frames * 1000 / (now - fpsT)).toFixed(0)} fps, worst frame ${worst.toFixed(0)} ms\n${sim.n} walking or flying, ${stuck} stuck\nrules ${(simMs / Math.max(1, ticks)).toFixed(2)} ms/tick, draw ${(drawMs / frames).toFixed(2)} ms`
    fpsT = now; frames = ticks = 0; simMs = drawMs = worst = 0
  }
}
function place() { view.resize(); plate.style.top = `${view.plate}px`; hint.style.top = `${Math.max(10, view.top - 44)}px`; shakeBtn.style.top = `${view.plate + 92}px`; haulEl.style.top = `${view.plate + 55}px` }
new ResizeObserver(place).observe(game)
place(); newSim(); showMute()
onNewer(() => { showMute(); if (!offerSaved()) title() }, () => state === 'title' && !menu)
if (demoAsked) startDemo(); else if (stress || auto) start(); else if (!offerSaved()) title()
if (stress) stats.hidden = false
;(window as any).__game = { get sim() { return sim }, get state() { return state }, get paused() { return paused }, view, Rig }
requestAnimationFrame(frame)
