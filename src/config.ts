// Every number that matters. Metres, seconds. Ball volume is simply radius squared.
export const KIND = {
  ginger: 0,
  toy: 1,
  sled: 2,
  brute: 3,
  snowman: 4,
  bauble: 5,
  boss: 6,
} as const;
export const CONFIG = {
  step: 1 / 60,
  R: 6.3, // the glass
  tree: { r: 0.95, reach: 1.6 }, // solid part, and how close a thief must get
  max: { enemies: 420, balls: 12, stuck: 48, events: 1024, props: 12 },

  ball: {
    start: 0.44,
    maxR: 1.85,
    speed: 6.6,
    slowPerR: 1.15, // rolling speed = speed - slowPerR * r
    turn: 11,
    turnHeavy: 1.35, // turn rate = turn / (0.4 + turnHeavy * r)
    snow: 0.075, // volume per square metre of fresh snow
    gulpBrake: 0.06,
    brakeBack: 1.8,
    grip: 4.6,
    shedEvery: 0.42,
    shedFast: 0.14,
    shedLoss: 0.1, // passengers hold on this long, then climb out faster and faster
    seats: [2, 3], // how many can ride: this many, plus this many per unit of volume. More snow, more seats
    chunk: 0.62, // volume left after hitting something too big
  },
  snowBack: 0.055, // bare tracks refill this much per second
  throw: {
    speed: 12.5,
    perR: 2,
    power: 8,
    steep: 2,
    weak: 1,
    life: 0.8,
    lifePerR: 0.55,
    sled: 4,
    sledMax: 10,
    drag: 0.35,
    glass: 0.85,
    tree: 0.8,
  },
  bank: { min: 1, splat: 4, hard: 3, pay: 3, wait: 0.45 }, // smaller balls go splat on the glass; harder than this is a bounce, and a toy the gold line promised pays this much extra after one
  burst: { r: -0.35, perR: 1.75, toy: 0.5, toyMax: 4 },
  toyBoom: 1.5,
  fuse: 0.13,
  // Christmas puddings: a rolling ball nudges them, a thrown one of any size worth throwing lights them, and one blast lights the next
  pud: { r: 0.52, light: 0.75, fuse: 0.42, blast: 2.3, dmg: 14, back: 8, drag: 1.7, spill: 5 },
  crate: { r: 0.55, smash: 1, back: 11, stay: 12 }, // a throw or a blast opens one, or a rolling ball this big. What's inside changes the next throw
  power: { rocket: 8, life: 1.25, fan: 0.34, fanR: 0.85, fanE: 0.6, bang: 1.35 },
  tick: 4.2, // a wound-up toy in your ball goes off after this
  jingle: [0, 1.6], // radius of the bang when a ball with a bauble inside hits the glass, plus this much per metre of ball

  //        size  speed volume weight presents carried
  kinds: [
    [0.36, 0.6, 0.075, 1, 1],
    [0.42, 0.6, 0.09, 1, 1],
    [0.66, 2.1, 0.3, 3, 1],
    [1.12, 0.6, 0.9, 16, 2],
    [0.62, 0.55, 1.05, 3, 1],
    [0.4, 0.9, 0.08, 1, 1],
    [1.7, 0.5, 9, 4, 1],
  ] as [number, number, number, number, number][],
  fits: 1.14, // the ball must be this much bigger than a thing to swallow it
  run: 2.5, // thieves leave this much faster than they came
  rise: 0.9, // climbing out of the drift at the rim: can't touch or be touched
  hurry: 0.35, // walking gets this much faster over 90 s
  pin: { soft: 0, perR: 0.62, up: 5, carry: 0.5, spread: 0.6, hitR: 0.7 },
  chain: 0.6, // seconds you have to add another throw to the same haul
  chainMax: 5, // but no haul lasts longer than this
  strike: 30,
  shove: 5,
  refund: 40, // every 30 in a haul shoves everyone back; every 40 brings a lost present home
  ice: { speed: 1.2, turn: 0.65, life: 0.675 },
  tilt: { g: 7, roll: 0.3, walk: 0.35, every: 8, ease: 1.4 },
  boss: { hits: 16, orbit: 3.1, grab: 14, review: 7, warn: 1.5, zone: 2.1 },
};
export interface Stage {
  name: string;
  memo: string;
  quota: number;
  gifts: number;
  keep: number;
  haul: number; // second star: lose at most `keep`; third: one haul this big
  pack: [every: number, late: number, rows: number, rowsLate: number];
  toy?: number;
  bauble?: number;
  sled?: [number, number];
  brute?: [number, number];
  snowman?: [number, number];
  queue: number; // seconds between presents: only one thief at a time fits under the tree
  puds: [number, number][];
  crates: [number, number][]; // angle and distance from the tree: a place you can learn
  ice?: number;
  tilt?: boolean;
  boss?: boolean;
}
export const STAGES: Stage[] = [
  {
    name: 'First Day',
    memo: 'Welcome to Returns. Return them.',
    quota: 340,
    gifts: 8,
    queue: 2.9,
    keep: 3,
    haul: 55,
    pack: [4.2, 3.2, 3, 4],
    puds: [
      [0.75, 3.4],
      [3.5, 3.6],
    ],
    crates: [[5.2, 4]],
  },
  {
    name: 'Handle With Care',
    memo: 'Boxes tick once they are in your ball.',
    quota: 600,
    gifts: 7,
    queue: 0.54,
    keep: 3,
    haul: 85,
    pack: [3.6, 2.6, 4, 5],
    toy: 0.22,
    puds: [
      [1.1, 3.9],
      [1.66, 3.9],
      [2.22, 3.9],
    ],
    crates: [
      [4.1, 3.8],
      [5.5, 3.8],
    ],
  },
  {
    name: 'Slippery When Sued',
    memo: 'Icy rim: throws go round and round.',
    quota: 500,
    gifts: 8,
    queue: 1.6,
    keep: 4,
    haul: 75,
    pack: [4.5, 3.4, 4, 5],
    bauble: 0.08,
    sled: [18, 20],
    ice: 5.5,
    puds: [
      [0, 3.7],
      [2.1, 3.7],
      [4.2, 3.7],
    ],
    crates: [
      [1.05, 3],
      [3.15, 3],
      [5.25, 3],
    ],
  },
  {
    name: 'Middle Management',
    memo: 'Managers dent small snowballs.',
    quota: 490,
    gifts: 9,
    queue: 0.8,
    keep: 4,
    haul: 70,
    pack: [3.8, 2.8, 4, 4],
    toy: 0.1,
    brute: [13, 17],
    snowman: [4, 9],
    puds: [
      [0.7, 3.2],
      [3.9, 3.2],
    ],
    crates: [
      [2.1, 3.1],
      [2.45, 3.9],
      [5.2, 3.1],
      [5.55, 3.9],
    ],
  },
  {
    name: 'Restructuring',
    memo: 'Someone is tilting the globe.',
    quota: 540,
    gifts: 8,
    queue: 1.05,
    keep: 4,
    haul: 85,
    pack: [3.6, 2.6, 4, 5],
    toy: 0.08,
    bauble: 0.08,
    sled: [12, 13],
    tilt: true,
    puds: [
      [0.4, 3.4],
      [2, 3.4],
      [3.6, 3.4],
      [5.2, 3.4],
    ],
    crates: [
      [2.8, 4],
      [5.9, 4],
    ],
  },
  {
    name: 'The Regional Manager',
    memo: 'Snow does nothing. Explosions do.',
    quota: 0,
    gifts: 8,
    queue: 0.9,
    keep: 4,
    haul: 36,
    pack: [4.2, 3.2, 3, 4],
    toy: 0.32,
    snowman: [15, 16],
    boss: true,
    puds: [
      [0.8, 4.2],
      [2.36, 4.2],
      [3.93, 4.2],
      [5.5, 4.2],
    ],
    crates: [
      [0, 3.6],
      [3.14, 3.6],
    ],
  },
];
export const GEAR = [
  { id: 'none', name: 'Nothing', stars: 0, what: 'As per budget' },
  { id: 'gloves', name: 'Sticky mitts', stars: 3, what: 'Passengers hold on longer' },
  { id: 'split', name: 'Split shift', stars: 6, what: 'Throws split in two at the glass' },
  { id: 'shake', name: 'The Shake', stars: 10, what: 'A button that throws everyone back' },
] as const;
