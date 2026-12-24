// Nobody can listen here, so this renders the real rig offline and measures it: every effect alone, the music at each level, and a pile-up.
// npm run test:sound (needs a build). Peak must stay under 1, music must sit under the effects, and the pile-up must not crush everything.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
const dist = new URL('../dist', import.meta.url).pathname;
const server = createServer((q, r) => {
  try {
    const p = new URL(q.url!, 'http://x').pathname;
    r.writeHead(200, {
      'content-type':
        ({ '.js': 'text/javascript', '.css': 'text/css' } as any)[extname(p)] ?? 'text/html',
    }).end(readFileSync(join(dist, p === '/' ? 'index.html' : p)));
  } catch {
    r.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((d) => server.once('listening', d));
const b = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--mute-audio', '--use-angle=metal'],
});
const p = await b.newPage();
await p.goto(`http://127.0.0.1:${(server.address() as any).port}/`);
await p.waitForFunction('window.__game');
const out = (await p.evaluate(`(async()=>{
  const Rig=__game.Rig, db=x=>+(20*Math.log10(Math.max(1e-6,x))).toFixed(1)
  const render=async(secs,f)=>{const c=new OfflineAudioContext(1,Math.ceil(secs*44100),44100),r=new Rig(c);f(r);const d=(await c.startRendering()).getChannelData(0);let pk=0,sum=0,loud=0;const W=4410;for(let i=0;i<d.length;i++){const a=Math.abs(d[i]);if(a>pk)pk=a;sum+=d[i]*d[i]}for(let i=0;i+W<=d.length;i+=W){let s=0;for(let k=i;k<i+W;k++)s+=d[k]*d[k];loud=Math.max(loud,Math.sqrt(s/W))}let nan=d.some(x=>x!==x);return{peak:+pk.toFixed(3),rms:db(Math.sqrt(sum/d.length)),loud:db(loud),nan}}
  const o={fx:{},music:{}}
  for(const n of ['press','gulp','throw','bigthrow','pin','bank','splat','caught','burst','boom','clank','bonk','strike','score','full','grab','lost','back','tick','jingle','tilt','hurt','shake','heart','click','win','lose']) o.fx[n]=await render(1.8,r=>r.play(n,1,1,.05))
  for(const [k,l,e] of [['title',.1,0],['quiet',.25,0],['busy',.5,0],['full',1,0],['full, thief',1,1]]) o.music[k]=await render(17,r=>r.music(l,!!e,0,16.5))
  o.pile=await render(4,r=>{r.music(1,true,0,4);r.held.set(6,1.8,.5,0);r.loose.set(15,1.8,.8,0);for(let i=0;i<60;i++)r.play('pin',1+i%7*.12,.7,.5+i*.03);for(let i=0;i<5;i++){r.play('boom',.62+i*.1,1,.8+i*.3);r.play('burst',1,.7,.85+i*.3);r.play('bank',1+i*.2,1,.9+i*.3)}r.play('strike',1,1,1.2);r.play('bigthrow',1,1,.5)})
  o.typical=await render(8,r=>{r.music(.5,false,0,8);r.held.set(5.5,1,.5,0);for(let i=0;i<5;i++)r.play('gulp',1+i*.1,.8,.4+i*.3);r.play('bigthrow',1,.9,2.4);r.play('bank',1,.8,2.9);for(let i=0;i<9;i++)r.play('pin',1,.7,3+i*.05);r.play('burst',1,.6,3.6)})
  return o})()`)) as any;
let bad = 0;

const ok = (n: string, v: boolean) => {
  console.log(`${v ? 'PASS' : 'FAIL'}  ${n}`);

  if (!v) {
    bad++;
  }
};

const line = (n: string, r: any) =>
  console.log(
    `  ${n.padEnd(12)} peak ${r.peak.toFixed(3)}  loudest tenth of a second ${String(r.loud).padStart(6)} dB  average ${String(r.rms).padStart(6)} dB`,
  );
console.log('effects, at full gain');

for (const [n, r] of Object.entries(out.fx)) {
  line(n, r);
}

console.log('music');

for (const [n, r] of Object.entries(out.music)) {
  line(n, r);
}

console.log('together');
line('typical', out.typical);
line('pile-up', out.pile);
const all = [...Object.values(out.fx), ...Object.values(out.music), out.pile, out.typical] as any[];
const key = [
  'gulp',
  'bigthrow',
  'pin',
  'bank',
  'burst',
  'boom',
  'strike',
  'caught',
  'grab',
  'lost',
];
ok(
  `nothing clips (highest peak ${Math.max(...all.map((r) => r.peak)).toFixed(3)})`,
  all.every((r) => r.peak < 0.97 && !r.nan),
);
ok(
  'nothing is silent',
  all.every((r) => r.peak > 0.03),
);
const quiet = Math.min(...key.map((k) => out.fx[k].loud));
ok(
  `the everyday music sits under every key effect (${out.music.busy.loud} against ${quiet} dB)`,
  out.music.busy.loud < quiet,
);
ok(
  'the music grows with the level',
  out.music.title.rms < out.music.busy.rms && out.music.busy.rms < out.music.full.rms,
);
await b.close();
server.close();
process.exit(bad ? 1 : 0);
