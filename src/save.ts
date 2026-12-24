// What this game keeps, through the shared store: stars, records, settings and the run in progress. Anything damaged is replaced
// piece by piece, so one bad number never costs the rest.
import { GEAR, STAGES } from './config.ts';
import { openStore, type Where } from './store.ts';
export interface Kept {
  v: 1;
  stars: number[];
  haul: number[];
  time: number[];
  gear: number;
  muted: boolean;
  music: number; // volume, 0 to 100
  effects: number;
  run: { sim: any; riders: any } | null;
}
const store = openStore<Kept>('sth.snow');
const N = STAGES.length;
const count = (x: unknown, max = 1e6) =>
  typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(max, Math.floor(x)) : 0;

const volume = (x: unknown) => (typeof x === 'number' && x >= 0 && x <= 100 ? Math.round(x) : 100);

function clean(d: any): Kept {
  const list = (a: any, max?: number) =>
    Array.from({ length: N }, (_, i) => count(Array.isArray(a) ? a[i] : 0, max));
  const ok = d && typeof d === 'object' && d.v === 1 ? d : {};
  const k: Kept = {
    v: 1,
    stars: list(ok.stars, 3),
    haul: list(ok.haul),
    time: list(ok.time),
    gear: count(ok.gear, GEAR.length - 1),
    muted: ok.muted === true,
    music: volume(ok.music),
    effects: volume(ok.effects),
    run:
      ok.run && typeof ok.run === 'object' && ok.run.sim
        ? { sim: ok.run.sim, riders: ok.run.riders }
        : null,
  };

  if (GEAR[k.gear].stars > total(k)) {
    k.gear = 0;
  }

  return k;
}

export const total = (k: Kept) => k.stars.reduce((a, b) => a + b, 0);

/** Stages open one after another. */
export const open = (k: Kept) => {
  let n = 0;

  while (n < N - 1 && k.stars[n] > 0) {
    n++;
  }

  return n;
};

export let kept = clean(store.get());
/** Inside Claude the account copy arrives a moment after the page. Saving before that would look newer and wipe it, so hold back. */
const born = Date.now();
const PATIENCE = 15000;
let later = 0;
const early = () =>
  !!(globalThis as any).claude?.use && store.where() !== 'account' && Date.now() - born < PATIENCE;

export function write(): boolean {
  if (!early()) {
    return store.set(kept);
  }

  if (!later) {
    later = setTimeout(() => {
      later = 0;
      write();
    }, 1000) as unknown as number;
  }

  return true;
}

export const flush = () => store.flush();
export const where = (): Where => store.where();

/** A newer save from the account: the best of both is kept at any time, but the run and the screen only change when it's safe. */
export const onNewer = (f: () => void, safe: () => boolean) => {
  store.onNewer = (d) => {
    const n = clean(d);
    const best = (a: number[], b: number[]) => a.map((x, i) => Math.max(x, b[i]));
    const time = n.time.map((x, i) =>
      x && kept.time[i] ? Math.min(x, kept.time[i]) : x || kept.time[i],
    );
    kept = safe()
      ? { ...n, stars: best(n.stars, kept.stars), haul: best(n.haul, kept.haul), time }
      : { ...kept, stars: best(n.stars, kept.stars), haul: best(n.haul, kept.haul), time };

    if (safe()) {
      f();
    }
  };
};

export const setRun = (run: Kept['run']) => {
  if (!run && !kept.run) {
    return true;
  }

  kept.run = run;
  return write();
};
