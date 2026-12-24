// Finds a good trailer: 20 s of a real bot run that starts with a fresh ball, saves presents from thieves, and ends on a big haul.
import { EVENT, Sim } from '../src/sim.ts';
import { Bot } from '../src/bot.ts';
const found: { score: number; line: string }[] = [];
const runs = Number(process.argv[2]) || 250;

for (const stage of [1, 4]) {
  for (let seed = 1; seed <= runs; seed++) {
    const s = new Sim(seed, stage);
    const b = new Bot('mixed', seed);
    const rel: number[] = [];
    const hauls: [number, number][] = [];
    const bad: number[] = [];
    const back: number[] = [];

    while (s.phase === 'play') {
      b.act(s);
      s.tick();

      for (let i = 0; i < s.eventCount; i++) {
        const t = s.eventType[i];

        if (t === EVENT.release) {
          rel.push(s.time);
        }

        if (t === EVENT.haul) {
          hauls.push([s.time, s.eventValue[i]]);
        }

        if (t === EVENT.bonk || t === EVENT.pop || t === EVENT.lost) {
          bad.push(s.time);
        }

        if (t === EVENT.back) {
          back.push(s.time);
        }
      }

      s.eventCount = 0;
    }

    for (const [end, big] of hauls) {
      for (const r of rel) {
        const from = r + 0.2;
        const at = end - from;

        if (at < 14 || at > 18.4 || from < 4 || s.time < from + 20.5) {
          continue;
        }

        const n = bad.filter((t) => t > from && t < from + 20).length;
        const more = hauls.filter((h) => h[0] > from && h[0] < end - 0.1).map((h) => h[1]);
        const saved = back.filter((t) => t > from && t < end).length;
        found.push({
          score: big * 1.5 + more.reduce((a, c) => a + c, 0) * 0.3 + saved * 3 - n * 5,
          line: `{ seed: ${seed}, stage: ${stage}, from: ${from.toFixed(2)}, secs: 20, haul: ${big} }  hauls before it ${more.join(' ')}, presents saved ${saved}, setbacks ${n}, big one at +${at.toFixed(1)} s`,
        });
      }
    }
  }
}

found.sort((a, b) => b.score - a.score);
console.log(found.length, 'candidates');

for (const f of found.slice(0, 6)) {
  console.log(f.line);
}
