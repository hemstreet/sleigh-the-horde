// What things are made of. Every texture is drawn here once at the start: one shared sheet of eight materials (dough, wood, knit, icing,
// lacquer, metal, fur, paper), the room reflected in the brass and the glass, the painted sky at the back of the globe and the desk.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type G = THREE.BufferGeometry;
export const MATERIAL = {
  dough: 0,
  wood: 1,
  knit: 2,
  icing: 3,
  gloss: 4,
  metal: 5,
  fur: 6,
  paper: 7,
} as const;
const col = new THREE.Color();

/** One piece of a model: a shape, a colour, a material from the sheet, a place and a size. */
export function part(
  g: G,
  color: number,
  m: number,
  x = 0,
  y = 0,
  z = 0,
  sx = 1,
  sy = sx,
  sz = sx,
  rx = 0,
  rz = 0,
): G {
  const o = g.index ? g.toNonIndexed() : g;
  const uv = o.getAttribute('uv') as THREE.BufferAttribute;
  const u0 = (m % 4) / 4;
  const v0 = m < 4 ? 0.5 : 0;

  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      u0 + (0.02 + Math.min(1, Math.max(0, uv.getX(i))) * 0.96) / 4,
      v0 + (0.02 + Math.min(1, Math.max(0, uv.getY(i))) * 0.96) / 2,
    );
  }

  o.scale(sx, sy, sz);

  if (rx) {
    o.rotateX(rx);
  }

  if (rz) {
    o.rotateZ(rz);
  }

  o.translate(x, y, z);
  col.set(color);
  const n = o.getAttribute('position').count;
  const a = new Float32Array(n * 3);

  for (let i = 0; i < n; i++) {
    a[i * 3] = col.r;
    a[i * 3 + 1] = col.g;
    a[i * 3 + 2] = col.b;
  }

  o.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return o;
}

export const join = (l: G[]) => mergeGeometries(l);
export const ball = (n = 14) => new THREE.SphereGeometry(1, n, Math.max(6, Math.round(n * 0.65)));
export const dot = () => new THREE.SphereGeometry(1, 8, 6);
export const cyl = (a = 1, b = 1, n = 18) => new THREE.CylinderGeometry(a, b, 1, n);
export const rbox = (w: number, h: number, d: number, r = 0.08, seg = 2) =>
  new RoundedBoxGeometry(w, h, d, seg, r);
export const tube = (R: number, r: number, n = 22) => new THREE.TorusGeometry(R, r, 7, n);

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** The same picture every time, so before and after shots can be compared. */
function dice(seed: number) {
  let r = seed;
  return () => (r = (r * 48271) % 2147483647) / 2147483647;
}

const sheet = (c: HTMLCanvasElement, srgb: boolean) => {
  const t = new THREE.CanvasTexture(c);

  if (srgb) {
    t.colorSpace = THREE.SRGBColorSpace;
  }

  t.anisotropy = 4;
  return t;
};

/** Colour sheet (multiplies each part's own colour) and surface sheet: red is height, green roughness, blue metal. */
function sheets() {
  const s = 256;
  const [c, x] = canvas(s * 4, s * 2);
  const [d, y] = canvas(s * 4, s * 2);
  const rnd = dice(7);
  const at = (m: number) => [(m % 4) * s, m < 4 ? 0 : s];
  const rough = [215, 150, 235, 130, 60, 75, 250, 215];
  const tone = [236, 230, 225, 250, 250, 240, 246, 248];

  const both = (m: number, f: (g: CanvasRenderingContext2D, surface: boolean) => void) => {
    const [X, Y] = at(m);

    for (const [g, surface] of [
      [x, false],
      [y, true],
    ] as [CanvasRenderingContext2D, boolean][]) {
      g.save();
      g.beginPath();
      g.rect(X, Y, s, s);
      g.clip();
      g.translate(X, Y);
      f(g, surface);
      g.restore();
    }
  };

  for (let m = 0; m < 8; m++) {
    const [X, Y] = at(m);
    x.fillStyle = `rgb(${tone[m]},${tone[m]},${tone[m]})`;
    x.fillRect(X, Y, s, s);
    y.fillStyle = `rgb(128,${rough[m]},${m === MATERIAL.metal ? 255 : 0})`;
    y.fillRect(X, Y, s, s);
  }

  const spots = (m: number, n: number, lo: number, hi: number, r: number, dent: number) => {
    const list = Array.from({ length: n }, () => [rnd() * s, rnd() * s, rnd() * r + 0.6, rnd()]);
    both(m, (g, surf) => {
      for (const [a, b, q, k] of list) {
        const v = Math.round(lo + (hi - lo) * k);
        g.globalAlpha = 0.55;
        g.fillStyle = surf
          ? `rgb(${128 + dent * (k > 0.5 ? 1 : -1)},${rough[m]},0)`
          : `rgb(${v},${Math.round(v * 0.97)},${Math.round(v * 0.92)})`;
        g.beginPath();
        g.arc(a, b, q, 0, 7);
        g.fill();
      }
    });
  };

  spots(MATERIAL.dough, 260, 150, 255, 5, 45);
  spots(MATERIAL.dough, 420, 105, 190, 1.6, 60);
  both(MATERIAL.dough, (g, surf) => {
    if (surf) {
      return;
    }

    const e = g.createLinearGradient(0, 0, 0, s);
    e.addColorStop(0, '#5a2a10aa');
    e.addColorStop(0.22, '#5a2a1000');
    e.addColorStop(0.75, '#5a2a1000');
    e.addColorStop(1, '#4a2008cc');
    g.fillStyle = e;
    g.fillRect(0, 0, s, s);
  }); // a browner bake at top and bottom
  const grain = Array.from({ length: 70 }, () => [rnd() * s, rnd() * 3 + 0.5, rnd() * 9, rnd()]);
  both(MATERIAL.wood, (g, surf) => {
    for (const [a, w, amp, k] of grain) {
      g.globalAlpha = 0.4;
      g.strokeStyle = surf
        ? `rgb(${k > 0.5 ? 175 : 80},160,0)`
        : `rgb(${120 + k * 90},${100 + k * 85},${80 + k * 80})`;
      g.lineWidth = w;
      g.beginPath();

      for (let q = 0; q <= s; q += 16) {
        g.lineTo(a + Math.sin(q * 0.02 + a) * amp, q);
      }

      g.stroke();
    }
  });
  both(MATERIAL.knit, (g, surf) => {
    for (let j = 0; j < 17; j++) {
      for (let i = 0; i < 16; i++) {
        for (const e of [-1, 1]) {
          g.save();
          g.translate(i * 16 + 8 + e * 3.6, j * 16 + 6);
          g.rotate(e * -0.5);
          g.fillStyle = surf ? 'rgb(215,235,0)' : '#fff';
          g.strokeStyle = surf ? 'rgb(50,245,0)' : '#8c8c8c';
          g.lineWidth = 2;
          g.beginPath();
          g.ellipse(0, 0, 4, 9, 0, 0, 7);
          g.fill();
          g.stroke();
          g.restore();
        }
      }
    }
  });
  spots(MATERIAL.icing, 60, 225, 255, 14, 18);
  spots(MATERIAL.fur, 900, 200, 255, 3.5, 70);
  spots(MATERIAL.paper, 200, 220, 255, 3, 12);
  both(MATERIAL.metal, (g, surf) => {
    for (let i = 0; i < 90; i++) {
      g.globalAlpha = 0.3;
      g.fillStyle = surf
        ? `rgb(${i % 2 ? 150 : 105},${60 + (i % 5) * 14},255)`
        : i % 2
          ? '#fff'
          : '#b8b0a0';
      g.fillRect(0, (i * 53) % s, s, 1 + (i % 3));
    }
  });
  return [sheet(c, true), sheet(d, false)];
}

let made: THREE.Texture[] | null = null;

/** The film-set material every model shares. A little light round the edges keeps a dark cookie readable on dark ice. */
export function solid(rim = 0.2): THREE.MeshStandardMaterial {
  const [map, surf] = (made ??= sheets());
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map,
    roughnessMap: surf,
    metalnessMap: surf,
    bumpMap: surf,
    bumpScale: 1.2,
    roughness: 1,
    metalness: 1,
  });

  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n{ float e = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition))); totalEmissiveRadiance += (diffuseColor.rgb * .8 + .2) * e * e * e * ${rim.toFixed(2)}; }`,
    );
  };

  m.customProgramCacheKey = () => 'set' + rim;
  return m;
}

export const flat = (o: number) =>
  new THREE.MeshBasicMaterial({ transparent: true, opacity: o, depthWrite: false });

/** What the brass and the glass reflect: a dark office at night with one warm lamp and a tall window full of moonlight. */
export function room(r: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();

  const box = (
    c: number,
    k: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(c).multiplyScalar(k),
        side: THREE.DoubleSide,
      }),
    );
    m.position.set(x, y, z);
    s.add(m);
  };

  box(0x33232a, 1, 0, 0, 0, 30, 16, 30);
  box(0xa8622c, 1.1, 0, -7, 0, 30, 1, 30);
  box(0xffb060, 1.6, 0, -1, 13, 16, 3, 0.3);
  box(0xffc078, 13, -9, 6.4, 3, 6, 0.3, 5);
  box(0xffa050, 3, -12, 2, 5, 0.3, 5, 4); // the lamp and the wall it lights

  for (const x of [3.5, 8]) {
    box(0x9fd4ff, 2.2, x, 3, -14.4, 3.6, 7, 0.2);
  } // the window

  box(0xbfeaff, 1.5, 0, 7.6, 0, 9, 0.1, 9);
  const p = new THREE.PMREMGenerator(r);
  const t = p.fromScene(s, 0.035).texture;
  p.dispose();
  s.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return t;
}

/** The sky painted on the inside of the globe: moon, hills, firs, and Head Office with the lights on. It wraps all the way round. */
export function sky(): THREE.Texture {
  const [c, g] = canvas(2048, 512);
  const rnd = dice(41);
  const a = g.createLinearGradient(0, 0, 0, 512);
  a.addColorStop(0, '#0d5367');
  a.addColorStop(0.5, '#2f9fb2');
  a.addColorStop(0.86, '#a4e6ee');
  a.addColorStop(1, '#def8fb');
  g.fillStyle = a;
  g.fillRect(0, 0, 2048, 512);
  const m = g.createRadialGradient(1290, 195, 20, 1290, 195, 150);
  m.addColorStop(0, '#fffbe6');
  m.addColorStop(0.2, '#fff6d8');
  m.addColorStop(0.23, '#fff6d855');
  m.addColorStop(1, '#fff6d800');
  g.fillStyle = m;
  g.fillRect(1100, 0, 400, 400);

  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.5})`;
    g.fillRect(rnd() * 2048, rnd() * 230, 2.5, 2.5);
  }

  for (const [y, h, k] of [
    [400, 46, '#7fcbd8'],
    [440, 34, '#5fb3c4'],
  ] as [number, number, string][]) {
    g.fillStyle = k;
    g.beginPath();
    g.moveTo(0, 512);

    for (let x = 0; x <= 2048; x += 16) {
      g.lineTo(
        x,
        y +
          Math.sin((x / 2048) * 6.2832 * 5 + h) * h * 0.5 +
          Math.sin((x / 2048) * 6.2832 * 11) * h * 0.25,
      );
    }

    g.lineTo(2048, 512);
    g.fill();
  }

  g.fillStyle = '#23697c';
  g.fillRect(780, 318, 128, 140);
  g.fillRect(822, 268, 44, 60);
  g.fillRect(872, 240, 15, 90);

  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = rnd() < 0.7 ? '#ffd27a' : '#1b5566';
      g.fillRect(790 + i * 19.5, 330 + j * 22, 11, 12);
    }
  }

  for (let i = 0; i < 70; i++) {
    const x = rnd() * 2048;
    const h = 45 + rnd() * 70;
    const y = 478 + rnd() * 14;

    if (x > 750 && x < 940) {
      continue;
    }

    g.fillStyle = rnd() < 0.5 ? '#2f7d8c' : '#3f93a2';
    g.beginPath();

    for (let k = 0; k < 3; k++) {
      const w = h * (0.17 + k * 0.09);
      const t = y - h + k * h * 0.24;
      g.moveTo(x, t);
      g.lineTo(x + w, t + h * 0.5);
      g.lineTo(x - w, t + h * 0.5);
    }

    g.fill();
  }

  const t = sheet(c, true);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** The desk the globe stands on: walnut under one lamp, and the paperwork, all a little out of focus. */
export function desk(): THREE.Texture {
  const [c, g] = canvas(1024, 1024);
  const rnd = dice(19);
  g.fillStyle = '#3a2013';
  g.fillRect(0, 0, 1024, 1024);

  for (let p = 0; p < 7; p++) {
    g.fillStyle = ['#3f2415', '#37200f', '#452817', '#331b0e'][p % 4];
    g.fillRect(p * 150, 0, 147, 1024);
  }

  for (let i = 0; i < 420; i++) {
    const x = rnd() * 1024;
    const k = rnd();
    g.strokeStyle = k > 0.5 ? '#5a351d33' : '#1a0c0644';
    g.lineWidth = 1 + rnd() * 3;
    g.beginPath();

    for (let y = 0; y <= 1024; y += 64) {
      g.lineTo(x + Math.sin(y * 0.006 + x) * 7, y);
    }

    g.stroke();
  }

  g.filter = 'blur(1.6px)';

  const sheetAt = (x: number, y: number, w: number, h: number, a: number, f: () => void) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.shadowColor = '#000a';
    g.shadowBlur = 22;
    g.shadowOffsetY = 9;
    g.fillStyle = '#d9cfb4';
    g.fillRect(-w / 2, -h / 2, w, h);
    g.shadowColor = '#0000';
    f();
    g.restore();
  };

  const lines = (w: number, h: number, from: number) => {
    g.fillStyle = '#6d6250aa';

    for (let y = from; y < h / 2 - 16; y += 15) {
      g.fillRect(-w / 2 + 16, y, (w - 32) * (0.6 + rnd() * 0.4), 4);
    }
  };

  sheetAt(436, 838, 190, 240, -0.12, () => {
    lines(190, 240, -62);
    g.fillStyle = '#4a3d2c';
    g.font = '700 27px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('MEMO', 0, -84);
  });
  sheetAt(640, 846, 226, 176, 0.13, () => {
    lines(226, 176, 8);
    g.strokeStyle = '#a3122acc';
    g.lineWidth = 6;
    g.rotate(-0.12);
    g.strokeRect(-88, -62, 176, 52);
    g.fillStyle = '#a3122acc';
    g.font = '700 32px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('RECALLED', 0, -25);
  });
  sheetAt(700, 170, 190, 170, -0.1, () => lines(190, 170, -60));
  g.save();
  g.shadowColor = '#000a';
  g.shadowBlur = 20;
  g.shadowOffsetY = 10;

  for (const [r, k] of [
    [62, '#b9b2a4'],
    [50, '#8f897d'],
    [47, '#3b1c0f'],
  ] as [number, string][]) {
    g.fillStyle = k;
    g.beginPath();
    g.arc(372, 176, r, 0, 7);
    g.fill();
    g.shadowColor = '#0000';
  }

  g.fillStyle = '#e9dcc4';

  for (const [x, y] of [
    [-14, -8],
    [12, 4],
    [-4, 18],
  ]) {
    g.beginPath();
    g.roundRect(372 + x - 9, 176 + y - 8, 18, 16, 5);
    g.fill();
  }

  g.restore(); // cocoa
  g.save();
  g.translate(512, 905);
  g.rotate(1.35);
  g.fillStyle = '#b8862e';
  g.fillRect(-6, -90, 12, 170);
  g.fillStyle = '#b05a5a';
  g.fillRect(-6, -104, 12, 16);
  g.restore();
  g.filter = 'none';
  g.globalCompositeOperation = 'multiply'; // one lamp, off to the left; the rest of the office has gone home
  const l = g.createRadialGradient(330, 400, 40, 420, 500, 560);
  l.addColorStop(0, '#ffd9a0');
  l.addColorStop(0.45, '#a8764e');
  l.addColorStop(0.8, '#4a3340');
  l.addColorStop(1, '#231a2a');
  g.fillStyle = l;
  g.fillRect(0, 0, 1024, 1024);
  return sheet(c, true);
}

export { mergeGeometries };
