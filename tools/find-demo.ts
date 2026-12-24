// Finds a good trailer: 20 s of a real bot run that starts with a fresh ball, saves presents from thieves, and ends on a big haul.
import { EV, Sim } from '../src/sim.ts'
import { Bot } from '../src/bot.ts'
const found: { score: number; line: string }[] = [], runs = Number(process.argv[2]) || 250
for (const stage of [1, 4]) for (let seed = 1; seed <= runs; seed++) {
  const s = new Sim(seed, stage), b = new Bot('mixed', seed), rel: number[] = [], hauls: [number, number][] = [], bad: number[] = [], back: number[] = []
  while (s.phase === 'play') {
    b.act(s); s.tick()
    for (let i = 0; i < s.evn; i++) { const t = s.evT[i]; if (t === EV.release) rel.push(s.t); if (t === EV.haul) hauls.push([s.t, s.evV[i]]); if (t === EV.bonk || t === EV.pop || t === EV.lost) bad.push(s.t); if (t === EV.back) back.push(s.t) }
    s.evn = 0
  }
  for (const [end, big] of hauls) for (const r of rel) {
    const from = r + .2, at = end - from; if (at < 14 || at > 18.4 || from < 4 || s.t < from + 20.5) continue
    const n = bad.filter(t => t > from && t < from + 20).length, more = hauls.filter(h => h[0] > from && h[0] < end - .1).map(h => h[1]), saved = back.filter(t => t > from && t < end).length
    found.push({ score: big * 1.5 + more.reduce((a, c) => a + c, 0) * .3 + saved * 3 - n * 5, line: `{ seed: ${seed}, stage: ${stage}, from: ${from.toFixed(2)}, secs: 20, haul: ${big} }  hauls before it ${more.join(' ')}, presents saved ${saved}, setbacks ${n}, big one at +${at.toFixed(1)} s` })
  }
}
found.sort((a, b) => b.score - a.score); console.log(found.length, 'candidates'); for (const f of found.slice(0, 6)) console.log(f.line)
