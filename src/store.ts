// Shared save module. Saves in the browser at once and, inside a Claude
// artifact, also in the player's private storage, so progress can follow them between devices. Works with neither.
//   const store = openStore('sth.queue');
//   store.get()            newest save known right now, or null (sync, safe at boot)
//   store.set(data)        plain JSON; call as often as you like. Returns false if nothing can be stored right now
//   store.clear()          forget everything
//   store.flush()          push to the player's storage now: call on pause and when the page hides
//   store.onNewer = d => {}  a newer save arrived from another device: use it on the title screen, never mid-run
//   store.where()          'account' | 'browser' | 'nowhere': say this plainly on the pause screen
export type Where = 'account' | 'browser' | 'nowhere';
interface Box {
  at: number;
  data: unknown;
}
interface Doc {
  get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  set(v: Record<string, unknown>): Promise<unknown>;
}
export interface Store<T> {
  get(): T | null;
  set(d: T): boolean;
  clear(): void;
  flush(): void;
  where(): Where;
  onNewer: ((d: T | null) => void) | null;
}
const MAX = 200_000;
const EVERY = 6000;
const good = (b: unknown): b is Box =>
  !!b && typeof b === 'object' && Number.isFinite((b as Box).at) && 'data' in (b as Box);

export function openStore<T = unknown>(name: string): Store<T> {
  let box: Box | null = null;
  let local = false;
  let doc: Doc | null = null;
  let timer = 0;
  let busy = false;
  let sent = 0;
  let checked = false;
  const key = name + '.save';

  try {
    localStorage.setItem(key + '.test', '1');
    localStorage.removeItem(key + '.test');
    local = true;
  } catch {
    /* blocked */
  }

  try {
    const b: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');

    if (good(b)) {
      box = b;
    }
  } catch {
    /* damaged or blocked */
  }

  const keep = () => {
    if (local) {
      try {
        localStorage.setItem(key, JSON.stringify(box));
      } catch {
        local = false;
      }
    }
  };

  const push = async () => {
    clearTimeout(timer);
    timer = 0;

    if (!doc || !checked || busy || !box || box.at <= sent) {
      return;
    }

    const b = box;
    const text = JSON.stringify(b.data ?? null);

    if (text.length > MAX) {
      return;
    }

    busy = true;

    try {
      await doc.set({ at: b.at, json: text });
      sent = b.at;
    } catch {
      /* try again on the next change */
    }

    busy = false;

    if (box.at > sent) {
      later();
    }
  };

  const later = () => {
    if (!timer) {
      timer = setTimeout(push, EVERY) as unknown as number;
    }
  };

  const store: Store<T> = {
    onNewer: null,
    get: () => (box ? (box.data as T | null) : null),
    set(d) {
      box = { at: Math.max(Date.now(), (box?.at ?? 0) + 1), data: JSON.parse(JSON.stringify(d)) };
      keep();
      later();
      return local || !!doc;
    },
    clear() {
      box = { at: Math.max(Date.now(), (box?.at ?? 0) + 1), data: null };
      keep();
      later();
    },
    flush() {
      void push();
    },
    where: () => (doc && checked ? 'account' : local ? 'browser' : 'nowhere'),
  };

  void (async () => {
    try {
      const claude = (globalThis as unknown as { claude?: { use(n: string): Promise<unknown> } })
        .claude;

      if (!claude?.use) {
        return;
      }

      const [db, user] = (await Promise.all([claude.use('db'), claude.use('user')])) as [
        { doc(p: string): Doc } | null,
        { id(): Promise<string | null> } | null,
      ];
      const id = db && user ? await user.id() : null;

      if (!db || !id) {
        return;
      }

      doc = db.doc(`data/users/${id}/${name.replace(/\W/g, '-')}`);
      const snap = await doc.get();
      const v = snap.exists ? snap.data() : undefined;
      checked = true;

      if (v && typeof v.json === 'string' && Number.isFinite(v.at)) {
        sent = v.at as number;

        if (!box || sent > box.at) {
          box = { at: sent, data: JSON.parse(v.json) };
          keep();
          store.onNewer?.(box.data as T | null);
        }
      }

      if (box && box.at > sent) {
        later();
      }
    } catch {
      /* stays with the browser save */
    }
  })();

  return store;
}
