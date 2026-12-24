// Prints figures only: node bots/sweep.ts <stage 0-5> <runs> <style> [style ...] [gear=1]
import { EVENT, Sim } from '../src/sim.ts';
import { Bot, type Style } from '../src/bot.ts';
const [stage, runs, ...rest] = process.argv.slice(2);
const gear = Number(rest.find((a) => a.startsWith('gear='))?.slice(5) ?? 0);
const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];

for (const style of rest.filter((a) => !a.startsWith('gear=')) as Style[]) {
  let win = 0;
  let good = 0;
  let mins = 0;
  let throws = 0;
  let two = 0;
  let haul = 0;
  let pops = 0;
  let shed = 0;
  let tot = 0;
  const t: number[] = [];
  const best: number[] = [];
  const gone: number[] = [];
  const rec: number[] = [];
  const stars = [0, 0, 0, 0];

  for (let seed = 1; seed <= Number(runs); seed++) {
    const s = new Sim(seed, Number(stage), gear);
    const b = new Bot(style, seed);

    while (s.phase === 'play' && s.time < 300) {
      b.act(s);

      if (gear === 3 && s.rules.gifts - s.gone < 4 && s.shakes) {
        s.shake();
      }

      s.tick();

      for (let i = 0; i < s.eventCount; i++) {
        if (s.eventType[i] === EVENT.pop) {
          pops++;
        }

        if (s.eventType[i] === EVENT.leak) {
          shed++;
        }
      }

      s.eventCount = 0;
    }

    if (s.phase === 'won') {
      win++;

      if (s.gone <= s.rules.keep) {
        two++;
      }

      if (s.best >= s.rules.haul) {
        haul++;
      }
    }

    stars[s.stars()]++;
    good += s.good;
    mins += s.time / 60;
    throws += s.throws;
    tot += s.recalled;
    t.push(s.time);
    best.push(s.best);
    gone.push(s.gone);
    rec.push(s.recalled);
  }

  const n = Number(runs);
  const pc = (x: number) => ((x / n) * 100).toFixed(0).padStart(3) + '%';
  console.log(
    `${stage} ${style.padEnd(8)} win ${pc(win)} t ${med(t).toFixed(0).padStart(3)}s rec ${String(med(rec)).padStart(3)} gone ${med(gone)} haul ${med(best)} | /min good ${(good / mins).toFixed(1)} throws ${(throws / mins).toFixed(1)} per throw ${(tot / throws).toFixed(1)} | star2 ${pc(two)} star3 ${pc(haul)} 3stars ${pc(stars[3])} pops ${(pops / n).toFixed(1)} shed ${(shed / n).toFixed(1)}`,
  );
}
