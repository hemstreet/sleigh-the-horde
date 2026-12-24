// Draws the simulation. Reads Sim, never changes it.
import * as THREE from 'three';
import { CONFIG, KIND } from './config.ts';
import { BALL, EVENT, PAID, PROP, FOE, SNOW, type Mover, type Sim } from './sim.ts';
import {
  ball,
  cyl,
  desk,
  dot,
  flat,
  join,
  MATERIAL,
  part,
  rbox,
  room as office,
  sky,
  solid,
  tube,
  type G,
} from './look.ts';

const newTurn = () => new THREE.Quaternion();
const newVector = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = newVector(0, 1, 0);
const RIGHT = newVector(1, 0, 0);
const ONE = 1;

class Pool {
  mesh: THREE.InstancedMesh;
  m: Float32Array;
  c: Float32Array;
  i = 0;
  max: number;

  constructor(scene: THREE.Object3D, geo: G, mat: THREE.Material, max: number, order = 0) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.max = max;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(max * 3).fill(1),
      3,
    ).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.castShadow = this.mesh.receiveShadow = mat instanceof THREE.MeshStandardMaterial;
    this.mesh.renderOrder = order;
    this.m = this.mesh.instanceMatrix.array as Float32Array;
    this.c = this.mesh.instanceColor.array as Float32Array;
    scene.add(this.mesh);
  }

  put(
    x: number,
    y: number,
    z: number,
    q: THREE.Quaternion,
    sx: number,
    sy = sx,
    sz = sx,
    r = 1,
    g = 1,
    b = 1,
  ) {
    if (this.i >= this.max) {
      return;
    }

    const o = this.i * 16;
    const m = this.m;
    const a = q.x;
    const e = q.y;
    const c = q.z;
    const w = q.w;
    const k = this.i++ * 3;
    m[o] = (1 - 2 * (e * e + c * c)) * sx;
    m[o + 1] = 2 * (a * e + c * w) * sx;
    m[o + 2] = 2 * (a * c - e * w) * sx;
    m[o + 3] = 0;
    m[o + 4] = 2 * (a * e - c * w) * sy;
    m[o + 5] = (1 - 2 * (a * a + c * c)) * sy;
    m[o + 6] = 2 * (e * c + a * w) * sy;
    m[o + 7] = 0;
    m[o + 8] = 2 * (a * c + e * w) * sz;
    m[o + 9] = 2 * (e * c - a * w) * sz;
    m[o + 10] = (1 - 2 * (a * a + e * e)) * sz;
    m[o + 11] = 0;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
    this.c[k] = r;
    this.c[k + 1] = g;
    this.c[k + 2] = b;
  }

  done() {
    this.mesh.count = this.i;
    this.i = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

const CAKE = 0xe08a3c;
const ICING = 0xfff6e6;
const INK = 0x1c0d08;
const RED = 0xc81a30;
const GOLD = 0xe2a63c;
const COAL = 0x1a1c26;
const HITS = 5;
const MAX_BALLS = CONFIG.max.balls;
const MAX_RIDERS = CONFIG.max.stuck;
const MAX_BITS = 700;
const MAX_STAINS = 60;
const FLAKES = 260;
const HEADS = 8;
const GIFTS = 10;
const GIFT: [number, number, number][] = [
  [0.9, 0.1, 0.2],
  [0.95, 0.72, 0.12],
  [0.55, 0.2, 0.75],
  [0.95, 0.35, 0.1],
];
/** By what's in the ball: plain, rocket, three for one, brandy. */
const SKIN = [
  [1, 1, 1],
  [1.5, 0.62, 0.2],
  [1.5, 0.5, 1.05],
  [0.75, 0.45, 1.9],
];
const GLOW = [
  [1, 1, 1],
  [1, 0.35, 0.05],
  [1, 0.2, 0.6],
  [0.35, 0.15, 1],
];
export class View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(28, 0.5, 1, 220);
  globe = new THREE.Group();
  width = 1;
  height = 1;
  plate = 0;
  top = 0;
  private distance = 40;
  private kick = 0;
  private kickTo = 0;
  private nudgeX = 0;
  private nudgeY = 0;
  private nudgeVelX = 0;
  private nudgeVelY = 0;
  private nudgeAt = 0;
  private shake = 0;
  private time = 0;
  private jolt = 0;
  private ratio = 2;
  private slowFrames = 0;
  private canvas: HTMLCanvasElement;
  private pools: Pool[];
  private ginger: Pool;
  private legs: Pool;
  private toy: Pool;
  private sled: Pool;
  private brute: Pool;
  private hat: Pool;
  private arm: Pool;
  private snowman: Pool;
  private head: Pool;
  private bauble: Pool;
  private elf: Pool;
  private bits: Pool;
  private shadow: Pool;
  private splat: Pool;
  private arrow: Pool;
  private boom: Pool;
  private gift: Pool;
  private mound: Pool;
  private dot: Pool;
  private flake: Pool;
  private slope: Pool;
  private pudding: Pool;
  private crate: Pool;
  private item: Pool[];
  private ringMark: Pool;
  private snowTex: THREE.DataTexture;
  private snowPx = new Uint8Array(SNOW.w * SNOW.h);
  private ground = { ice: { value: 99 }, time: { value: 0 } };
  private sun: THREE.DirectionalLight;
  private lights!: THREE.MeshBasicMaterial;
  private glass = {
    hit: { value: Array.from({ length: HITS }, () => new THREE.Vector4()) },
    tint: { value: Array.from({ length: HITS }, () => new THREE.Color(1, 1, 1)) },
    glow: { value: 0 },
  };
  private nextFlash = 0;
  private level = 0;
  private squash = new Float32Array(MAX_BALLS);
  private squashAge = new Float32Array(MAX_BALLS);
  private squashX = new Float32Array(MAX_BALLS);
  private squashZ = new Float32Array(MAX_BALLS);
  private leanX = 0;
  private leanZ = 0;
  private leanVelX = 0;
  private leanVelZ = 0;
  private matrixA = new THREE.Matrix4();
  private matrixB = new THREE.Matrix4();
  private axis = new THREE.Vector3();
  private zero = newVector();
  private review: THREE.Mesh;
  private zone: THREE.Mesh;
  private tree: THREE.Object3D;
  private balls: THREE.Mesh[] = [];
  private mats: THREE.MeshStandardMaterial[] = [];
  private ballTurn = Array.from({ length: MAX_BALLS }, newTurn);
  private ballStateBefore = new Uint8Array(MAX_BALLS);
  private ballPop = new Float32Array(MAX_BALLS);
  private shownRadius = new Float32Array(MAX_BALLS);
  private ballLastX = new Float32Array(MAX_BALLS);
  private ballLastZ = new Float32Array(MAX_BALLS);
  private riderCount = new Int32Array(MAX_BALLS);
  private riderPlace = Array.from({ length: MAX_BALLS }, () => new Float32Array(MAX_RIDERS * 4));
  private riderKind = Array.from({ length: MAX_BALLS }, () => new Uint8Array(MAX_RIDERS));
  private p = Array.from({ length: 12 }, () => new Float32Array(MAX_BITS));
  private bitCount = 0;
  private stain = Array.from({ length: 3 }, () => new Float32Array(MAX_STAINS));
  private nextStain = 0;
  private blastRing = Array.from({ length: 5 }, () => new Float32Array(20));
  private nextBlastRing = 0;
  private snowflake = Array.from({ length: 4 }, () => new Float32Array(FLAKES));
  private rollingHead = Array.from({ length: 5 }, () => new Float32Array(HEADS));
  private nextHead = 0;
  private elfX = 0;
  private elfZ = 5;
  private dive = 9;
  private lift = 0;
  private treePop = 0;
  private fell = 0;
  private turnA = newTurn();
  private turnB = newTurn();
  private turnC = newTurn();
  private noTurn = newTurn();
  private pointA = newVector();
  private pointB = newVector();
  private mover: Mover = { x: 0, z: 0, vx: 0, vz: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const room = this.scene;
    const s = this.globe;
    room.add(s);
    room.background = new THREE.Color(0x120c10);
    room.environment = office(this.renderer);
    room.environmentIntensity = 0.5;
    // a warm lamp to the left, moonlight from everywhere else
    room.add(new THREE.HemisphereLight(0xb9e4ff, 0x2a7088, 1.35));
    const sun = (this.sun = new THREE.DirectionalLight(0xffe0b4, 2.5));
    sun.position.set(-9, 12, 3.5);
    room.add(sun);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.radius = 3.5;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -7.4;
    sc.right = sc.top = 7.4;
    sc.near = 3;
    sc.far = 30;
    // the snowfield: the rules' coarse grid, drawn as deep snow with a crisp trodden edge, polished ice under it and black ice at the rim
    this.snowTex = new THREE.DataTexture(this.snowPx, SNOW.w, SNOW.h, THREE.RedFormat);
    this.snowTex.magFilter = this.snowTex.minFilter = THREE.LinearFilter;
    this.snowTex.unpackAlignment = 1;
    const gm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    const u = { fresh: { value: this.snowTex }, ice: this.ground.ice, time: this.ground.time };

    gm.onBeforeCompile = (h) => {
      Object.assign(h.uniforms, u);
      h.vertexShader = h.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 gp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ngp=position.xz;');
      h.fragmentShader = h.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 gp; uniform sampler2D fresh; uniform float ice,time; float gsnow,gice;
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fr(vec2 p){vec2 z=vec2(${SNOW.w}.,${SNOW.h}.),q=(p+7.25)/${SNOW.cell}-.5,i=floor(q),f=q-i,g=1.-f; // smooth curves through the grid, never its squares
vec2 a=g*g*g/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,d=f*f*f/6.,c=1.-a-b-d,s0=a+b,s1=c+d,o0=(i-.5+b/s0)/z,o1=(i+1.5+d/s1)/z;
return s0.y*(s0.x*texture2D(fresh,o0).r+s1.x*texture2D(fresh,vec2(o1.x,o0.y)).r)+s1.y*(s0.x*texture2D(fresh,vec2(o0.x,o1.y)).r+s1.x*texture2D(fresh,o1).r);}
float sn(vec2 p){vec2 q=mat2(.8,.6,-.6,.8)*p;return smoothstep(.3,.62,fr(p)+(ns(q*4.3)-.5)*.11+(ns(q*9.7)-.5)*.04+(ns(p*2.1)-.5)*.12);}`,
        )
        .replace(
          '#include <color_fragment>',
          `float n1=ns(gp*2.1),n2=ns(gp*9.),n3=ns(gp*31.);
gsnow=sn(gp); gice=smoothstep(-.12,.06,length(gp)-ice);
float scr=smoothstep(.93,1.,ns(vec2(atan(gp.x,gp.y)*5.,length(gp)*17.)));
vec3 bare=mix(vec3(.17,.45,.57),vec3(.27,.58,.69),n1*.7+n3*.3), black=mix(vec3(.03,.30,.40),vec3(.07,.44,.54),n1)+scr*.3;
vec3 white=mix(vec3(.80,.89,.97),vec3(.95,.98,1.),n1*.6+n3*.4);
diffuseColor.rgb=mix(mix(bare,black,gice),white,gsnow);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=mix(mix(.55,.13,gice),.95,gsnow);',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `vec2 dg=vec2(sn(gp+vec2(.05,0.))-gsnow,sn(gp+vec2(0.,.05))-gsnow)*2.6+vec2(ns(gp*2.1+vec2(.2,0.))-n1,ns(gp*2.1+vec2(0.,.2))-n1)*.55*gsnow+vec2(ns(gp*16.+vec2(.4,0.))-ns(gp*16.),ns(gp*16.+vec2(0.,.4))-ns(gp*16.))*.35*gsnow;
normal=normalize((viewMatrix*vec4(normalize(vec3(-dg.x,1.,-dg.y)),0.)).xyz);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `float gl=hs(floor(gp*26.)); totalEmissiveRadiance+=vec3(1.,.97,.9)*gsnow*step(.985,gl)*pow(.5+.5*sin(time*1.3+gl*900.),8.)*.9;`,
        );
    };

    const field = new THREE.Mesh(
      new THREE.CircleGeometry(CONFIG.R + 0.15, 96).rotateX(-Math.PI / 2),
      gm,
    );
    field.receiveShadow = true;
    s.add(field);
    this.tree = this.scenery();

    const disc = () => new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
    this.splat = new Pool(s, disc(), flat(0.42), MAX_STAINS, 1);
    this.shadow = new Pool(s, disc(), flat(0.15), CONFIG.max.enemies + 30, 2);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [-0.5, 0, 0.15, 0, 0, -0.45, 0, 0, -0.1, 0, 0, -0.45, 0.5, 0, 0.15, 0, 0, -0.1].flatMap(
          (n, i) => (i % 3 === 2 ? [-n] : [n]),
        ),
        3,
      ),
    );
    tri.setIndex([0, 1, 2, 3, 4, 5]);
    this.arrow = new Pool(
      s,
      tri,
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      40,
      3,
    );
    this.slope = new Pool(
      s,
      tri,
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      40,
      1,
    );
    this.dot = new Pool(
      s,
      disc(),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false }),
      60,
      4,
    );
    const eyes = (x: number, y: number, z: number, r = 0.07) => [
      part(dot(), INK, MATERIAL.gloss, -x, y, z, r, r * 1.25, r),
      part(dot(), INK, MATERIAL.gloss, x, y, z, r, r * 1.25, r),
      part(dot(), 0xffffff, MATERIAL.icing, -x + 0.025, y + 0.04, z + r * 0.8, 0.024),
      part(dot(), 0xffffff, MATERIAL.icing, x + 0.025, y + 0.04, z + r * 0.8, 0.024),
    ];
    // baked, piped and cross about it
    this.ginger = new Pool(
      s,
      join([
        part(ball(16), CAKE, MATERIAL.dough, 0, 0.58, 0, 0.33, 0.35, 0.2),
        part(ball(16), CAKE, MATERIAL.dough, 0, 1.13, 0, 0.39, 0.37, 0.24),
        part(ball(10), CAKE, MATERIAL.dough, -0.4, 0.72, 0, 0.22, 0.125, 0.13),
        part(ball(10), CAKE, MATERIAL.dough, 0.4, 0.72, 0, 0.22, 0.125, 0.13),
        part(tube(0.31, 0.028, 26), ICING, MATERIAL.icing, 0, 1.13, 0.1, 1, 0.94, 0.8),
        part(tube(0.115, 0.026, 10), ICING, MATERIAL.icing, -0.49, 0.72, 0.03, 0.9, 1, 1),
        part(tube(0.115, 0.026, 10), ICING, MATERIAL.icing, 0.49, 0.72, 0.03, 0.9, 1, 1),
        ...eyes(0.145, 1.18, 0.21),
        part(
          rbox(0.13, 0.035, 0.05, 0.015, 1),
          ICING,
          MATERIAL.icing,
          -0.15,
          1.31,
          0.2,
          1,
          1,
          1,
          0,
          -0.4,
        ),
        part(
          rbox(0.13, 0.035, 0.05, 0.015, 1),
          ICING,
          MATERIAL.icing,
          0.15,
          1.31,
          0.2,
          1,
          1,
          1,
          0,
          0.4,
        ),
        part(dot(), 0x5a1220, MATERIAL.icing, 0, 0.99, 0.215, 0.1, 0.055, 0.04),
        part(dot(), RED, MATERIAL.gloss, 0, 0.72, 0.19, 0.055),
        part(dot(), 0x2f9e58, MATERIAL.gloss, 0, 0.54, 0.19, 0.055),
      ]),
      solid(0.3),
      1000,
    );
    this.legs = new Pool(
      s,
      join([
        part(ball(10), 0xffffff, MATERIAL.dough, 0, -0.17, 0, 0.14, 0.25, 0.14),
        part(tube(0.115, 0.025, 10), 0xffffff, MATERIAL.icing, 0, -0.27, 0.02, 1, 0.9, 1),
      ]),
      solid(0.3),
      2200,
    );
    this.toy = new Pool(
      s,
      join([
        part(rbox(0.78, 0.72, 0.72, 0.09), 0xd8203a, MATERIAL.gloss, 0, 0.6, 0),
        part(rbox(0.81, 0.14, 0.75, 0.04, 1), 0xffc93a, MATERIAL.gloss, 0, 0.6, 0),
        part(rbox(0.14, 0.75, 0.75, 0.04, 1), 0xffc93a, MATERIAL.gloss, 0, 0.6, 0),
        part(ball(12), 0xffe2bd, MATERIAL.wood, 0, 1.18, 0, 0.3),
        ...eyes(0.11, 1.24, 0.25, 0.065),
        part(cyl(0, 1, 14), 0x6d28c4, MATERIAL.knit, 0, 1.55, 0, 0.26, 0.48, 0.26),
        part(tube(0.24, 0.055, 14), 0xffffff, MATERIAL.fur, 0, 1.34, 0, 1, 1, 1, Math.PI / 2),
        part(dot(), 0xffd94a, MATERIAL.fur, 0, 1.82, 0, 0.12),
      ]),
      solid(0.25),
      420,
    );
    this.sled = new Pool(
      s,
      join([
        part(rbox(1.1, 0.3, 1.6, 0.1), 0x1c6ea6, MATERIAL.wood, 0, 0.52, 0),
        part(rbox(1.1, 0.62, 0.2, 0.09), 0x1c6ea6, MATERIAL.wood, 0, 0.85, -0.66),
        part(rbox(0.14, 0.12, 2.1, 0.05), GOLD, MATERIAL.metal, 0.46, 0.12, 0.1),
        part(rbox(0.14, 0.12, 2.1, 0.05), GOLD, MATERIAL.metal, -0.46, 0.12, 0.1),
        part(cyl(0.75, 1), 0x3a4560, MATERIAL.metal, 0, 0.8, -1, 0.32, 0.7, 0.32, Math.PI / 2),
        part(tube(0.33, 0.06), RED, MATERIAL.gloss, 0, 0.8, -1.3),
        part(cyl(0, 1), 0xff7a1c, MATERIAL.gloss, 0, 0.8, -1.62, 0.24, 0.7, 0.24, -Math.PI / 2),
      ]),
      solid(),
      90,
    );
    this.brute = new Pool(
      s,
      join([
        part(cyl(0.92, 1, 22), 0x8c1230, MATERIAL.wood, 0, 1.45, 0, 0.85, 1.5, 0.7),
        part(tube(0.82, 0.1, 24), GOLD, MATERIAL.metal, 0, 0.95, 0, 1, 0.84, 1, Math.PI / 2),
        part(tube(0.8, 0.07, 24), GOLD, MATERIAL.metal, 0, 2.12, 0, 1, 0.84, 1, Math.PI / 2),
        ...[1.25, 1.5, 1.75].map((y) => part(dot(), GOLD, MATERIAL.metal, 0, y, 0.69, 0.085)),
        part(rbox(1.02, 0.92, 0.88, 0.2, 3), 0xf0bf92, MATERIAL.wood, 0, 2.7, 0),
        part(rbox(0.84, 0.34, 0.22, 0.08), 0xffffff, MATERIAL.gloss, 0, 2.42, 0.4),
        ...[-0.24, -0.08, 0.08, 0.24].map((x) =>
          part(rbox(0.02, 0.3, 0.04, 0.008, 1), INK, MATERIAL.icing, x, 2.42, 0.51),
        ),
        part(rbox(0.78, 0.055, 0.06, 0.02, 1), INK, MATERIAL.icing, 0, 2.43, 0.515),
        ...eyes(0.24, 2.9, 0.45, 0.1),
        part(
          rbox(0.3, 0.08, 0.1, 0.03, 1),
          INK,
          MATERIAL.fur,
          -0.25,
          3.06,
          0.44,
          1,
          1,
          1,
          0,
          -0.35,
        ),
        part(rbox(0.3, 0.08, 0.1, 0.03, 1), INK, MATERIAL.fur, 0.25, 3.06, 0.44, 1, 1, 1, 0, 0.35),
        part(ball(14), 0xffffff, MATERIAL.fur, 0, 3.12, 0, 0.53, 0.17, 0.46),
        part(rbox(0.5, 0.62, 0.06, 0.03, 1), 0xf6efdc, MATERIAL.paper, 0.52, 1.45, 0.66),
      ]),
      solid(),
      40,
    );
    this.hat = new Pool(
      s,
      join([
        part(cyl(1.06, 1, 22), COAL, MATERIAL.fur, 0, 3.6, 0, 0.56, 0.95, 0.56),
        part(tube(0.57, 0.07, 22), GOLD, MATERIAL.metal, 0, 3.18, 0, 1, 1, 1, Math.PI / 2),
        part(dot(), GOLD, MATERIAL.metal, 0, 3.6, 0.57, 0.13),
      ]),
      solid(),
      40,
    );
    this.arm = new Pool(
      s,
      join([
        part(rbox(0.52, 0.18, 0.72, 0.07), GOLD, MATERIAL.metal, 0.85, 2.1, 0),
        part(rbox(0.34, 1.15, 0.42, 0.13, 3), 0x8c1230, MATERIAL.wood, 1, 1.5, 0.1),
        part(ball(10), 0xf0bf92, MATERIAL.wood, 1, 0.88, 0.1, 0.2),
      ]),
      solid(),
      80,
    );
    this.snowman = new Pool(
      s,
      join([
        part(ball(18), 0xf4faff, MATERIAL.fur, 0, 0.5, 0, 0.64, 0.58, 0.62),
        part(ball(16), 0xf4faff, MATERIAL.fur, 0, 1.15, 0, 0.47, 0.43, 0.45),
        part(dot(), COAL, MATERIAL.gloss, 0, 1.25, 0.43, 0.06),
        part(dot(), COAL, MATERIAL.gloss, 0, 1.05, 0.44, 0.06),
        part(tube(0.33, 0.1, 18), 0xc22742, MATERIAL.knit, 0, 1.47, 0, 1, 1, 1, Math.PI / 2),
        part(rbox(0.17, 0.5, 0.09, 0.04), 0xc22742, MATERIAL.knit, 0.2, 1.18, 0.42),
      ]),
      solid(0.35),
      60,
    );
    this.head = new Pool(
      s,
      join([
        part(ball(16), 0xf4faff, MATERIAL.fur, 0, 0, 0, 0.36),
        part(cyl(0, 1, 10), 0xff7a1c, MATERIAL.wood, 0, 0, 0.52, 0.085, 0.52, 0.085, Math.PI / 2),
        ...eyes(0.13, 0.11, 0.3, 0.055),
        part(cyl(1.04, 1), COAL, MATERIAL.fur, 0, 0.5, 0, 0.25, 0.42, 0.25),
        part(tube(0.255, 0.04, 16), RED, MATERIAL.knit, 0, 0.37, 0, 1, 1, 1, Math.PI / 2),
        part(cyl(), COAL, MATERIAL.fur, 0, 0.3, 0, 0.42, 0.05, 0.42),
      ]),
      solid(0.35),
      60,
    );
    this.bauble = new Pool(
      s,
      join([
        part(ball(20), 0xffdc3c, MATERIAL.gloss, 0, 0.72, 0, 0.47),
        part(tube(0.46, 0.05, 24), 0xc2371a, MATERIAL.gloss, 0, 0.72, 0, 1, 1, 1.6, Math.PI / 2),
        part(cyl(), 0xfff0c0, MATERIAL.metal, 0, 1.24, 0, 0.13, 0.16, 0.13),
        part(tube(0.08, 0.02, 10), 0xfff0c0, MATERIAL.metal, 0, 1.36, 0),
        ...eyes(0.15, 0.9, 0.4, 0.075),
      ]),
      solid(0.35),
      300,
    );
    this.elf = new Pool(
      s,
      join([
        part(cyl(0.6, 1), 0x1f8f49, MATERIAL.knit, 0, 0.62, 0, 0.33, 0.62, 0.29),
        part(tube(0.27, 0.05, 18), INK, MATERIAL.gloss, 0, 0.56, 0, 1, 0.9, 1, Math.PI / 2),
        part(rbox(0.12, 0.1, 0.05, 0.02, 1), GOLD, MATERIAL.metal, 0, 0.56, 0.27),
        part(ball(16), 0xf0c39c, MATERIAL.icing, 0, 1.1, 0, 0.29),
        part(
          cyl(0, 1, 10),
          0xf0c39c,
          MATERIAL.icing,
          -0.34,
          1.12,
          0,
          0.07,
          0.26,
          0.05,
          0,
          Math.PI / 2,
        ),
        part(
          cyl(0, 1, 10),
          0xf0c39c,
          MATERIAL.icing,
          0.34,
          1.12,
          0,
          0.07,
          0.26,
          0.05,
          0,
          -Math.PI / 2,
        ),
        part(cyl(0.1, 1), 0xd42a3f, MATERIAL.knit, 0, 1.5, -0.05, 0.29, 0.62, 0.29),
        part(ball(10), 0xffffff, MATERIAL.fur, 0, 1.85, -0.07, 0.13),
        part(tube(0.27, 0.075, 18), 0xffffff, MATERIAL.fur, 0, 1.25, 0, 1, 1, 1, Math.PI / 2),
        ...[-0.27, 0.27].flatMap((x) => [
          part(rbox(0.14, 0.14, 0.5, 0.06), 0x1f8f49, MATERIAL.knit, x, 0.82, 0.24),
          part(ball(10), 0xd42a3f, MATERIAL.knit, x, 0.82, 0.53, 0.1),
        ]),
      ]),
      solid(0.35),
      1,
    );
    this.gift = new Pool(
      s,
      join([
        part(rbox(1, 0.96, 1, 0.06), 0xffffff, MATERIAL.paper, 0, 0.49, 0),
        part(rbox(0.2, 1, 1.03, 0.03, 1), 0xffe9a8, MATERIAL.gloss, 0, 0.5, 0),
        part(rbox(1.03, 1, 0.2, 0.03, 1), 0xffe9a8, MATERIAL.gloss, 0, 0.5, 0),
        part(tube(0.13, 0.05, 12), 0xffe9a8, MATERIAL.gloss, -0.15, 1.1, 0, 1.2, 0.8, 1.2, 0, 0.3),
        part(tube(0.13, 0.05, 12), 0xffe9a8, MATERIAL.gloss, 0.15, 1.1, 0, 1.2, 0.8, 1.2, 0, -0.3),
      ]),
      solid(0.25),
      60,
    );
    const white = () => new THREE.MeshStandardMaterial({ color: 0xf2faff, roughness: 0.95 });
    this.mound = new Pool(s, ball(16), white(), 200);
    this.flake = new Pool(
      s,
      new THREE.SphereGeometry(1, 5, 4),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 }),
      FLAKES,
      6,
    );
    this.bits = new Pool(
      s,
      new THREE.IcosahedronGeometry(0.62, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      MAX_BITS,
    );
    this.bits.mesh.castShadow = false;
    this.boom = new Pool(s, new THREE.SphereGeometry(1, 20, 12), flat(0.5), 20, 5);
    // the arena's own furniture: a Christmas pudding is a round bomb that comes ready lit
    this.pudding = new Pool(
      s,
      join([
        part(ball(24), 0x43190d, MATERIAL.dough, 0, 0.52, 0, 0.56, 0.52, 0.56),
        ...[0, 1.1, 2.2, 3.4, 4.5, 5.5].map((a, i) =>
          part(
            dot(),
            i % 2 ? 0x1c0a06 : 0xd09030,
            MATERIAL.gloss,
            Math.sin(a) * 0.54,
            0.38 + (i % 3) * 0.06,
            Math.cos(a) * 0.54,
            0.05,
          ),
        ),
        part(
          new THREE.SphereGeometry(1, 24, 9, 0, 6.2832, 0, 1.15),
          0xfff8ea,
          MATERIAL.icing,
          0,
          0.55,
          0,
          0.59,
          0.54,
          0.59,
        ),
        ...[
          [0.36, 0.34],
          [-0.42, 0.2],
          [-0.05, 0.52],
          [0.4, -0.3],
          [-0.3, -0.42],
        ].map(([x, z], i) =>
          part(ball(10), 0xfff8ea, MATERIAL.icing, x, 0.66 - (i % 2) * 0.05, z, 0.13, 0.2, 0.12),
        ),
        part(ball(10), 0xe0162c, MATERIAL.gloss, 0, 1.13, 0.02, 0.13),
        part(ball(10), 0xe0162c, MATERIAL.gloss, 0.15, 1.08, 0.1, 0.11),
        part(ball(10), 0x1c8f3c, MATERIAL.gloss, -0.22, 1.07, 0, 0.22, 0.045, 0.11),
        part(ball(10), 0x1c8f3c, MATERIAL.gloss, 0.18, 1.07, -0.15, 0.18, 0.045, 0.13),
      ]),
      solid(0.25),
      14,
    );
    this.crate = new Pool(
      s,
      join([
        part(rbox(0.92, 0.92, 0.92, 0.04), 0x1b4e9e, MATERIAL.wood, 0, 0.5, 0),
        ...[-0.4, 0.4].flatMap((a) => [
          part(rbox(0.12, 0.98, 0.98, 0.03), 0xb07c3a, MATERIAL.wood, a, 0.5, 0),
          part(rbox(0.98, 0.98, 0.12, 0.03), 0xb07c3a, MATERIAL.wood, 0, 0.5, a),
        ]),
        ...[
          [-0.4, -0.4],
          [0.4, -0.4],
          [-0.4, 0.4],
          [0.4, 0.4],
        ].map(([x, z]) => part(dot(), GOLD, MATERIAL.metal, x, 1, z, 0.05)),
        part(rbox(0.64, 0.06, 0.64, 0.03), 0x2866c4, MATERIAL.wood, 0, 0.97, 0),
        part(rbox(0.42, 0.06, 0.13, 0.02, 1), 0xffffff, MATERIAL.paper, 0, 1, 0),
        part(rbox(0.13, 0.06, 0.42, 0.02, 1), 0xffffff, MATERIAL.paper, 0, 1, 0),
      ]),
      solid(0.2),
      14,
    );
    this.item = [
      join([
        part(cyl(0.75, 0.75, 16), 0xf04a18, MATERIAL.paper, 0, 0.5, 0, 0.24, 0.8, 0.24),
        part(cyl(0, 1, 16), 0xffc93a, MATERIAL.gloss, 0, 1.08, 0, 0.28, 0.42, 0.28),
        part(rbox(0.75, 0.28, 0.07, 0.03), 0xffc93a, MATERIAL.gloss, 0, 0.2, 0),
        part(rbox(0.07, 0.28, 0.75, 0.03), 0xffc93a, MATERIAL.gloss, 0, 0.2, 0),
        part(tube(0.2, 0.04, 14), 0xffffff, MATERIAL.icing, 0, 0.62, 0, 1, 1, 1, Math.PI / 2),
      ]),
      join(
        [0, 2.1, 4.2].map((a) =>
          part(ball(14), 0xff3fa8, MATERIAL.gloss, Math.sin(a) * 0.3, 0.4, Math.cos(a) * 0.3, 0.27),
        ),
      ),
      join([
        part(cyl(1, 1, 18), 0x4a22c0, MATERIAL.gloss, 0, 0.42, 0, 0.3, 0.75, 0.3),
        part(cyl(0.35, 1, 18), 0x4a22c0, MATERIAL.gloss, 0, 0.92, 0, 0.3, 0.26, 0.3),
        part(cyl(), 0x4a22c0, MATERIAL.gloss, 0, 1.14, 0, 0.1, 0.24, 0.1),
        part(cyl(), 0xffc93a, MATERIAL.metal, 0, 1.3, 0, 0.13, 0.1, 0.13),
        part(cyl(1, 1, 18), 0xfff4d0, MATERIAL.paper, 0, 0.42, 0, 0.31, 0.34, 0.31),
      ]),
    ].map((g) => new Pool(s, g, solid(0.3), 28));
    this.ringMark = new Pool(
      s,
      new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false }),
      60,
      3,
    );
    this.goldMark = new Pool(
      s,
      new THREE.OctahedronGeometry(1),
      new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }),
      60,
      9,
    );
    this.pools = [
      this.goldMark,
      this.pudding,
      this.crate,
      ...this.item,
      this.ringMark,
      this.ginger,
      this.legs,
      this.toy,
      this.sled,
      this.brute,
      this.hat,
      this.arm,
      this.snowman,
      this.head,
      this.bauble,
      this.elf,
      this.bits,
      this.shadow,
      this.splat,
      this.arrow,
      this.slope,
      this.dot,
      this.boom,
      this.gift,
      this.mound,
      this.flake,
    ];
    const red = (o: number) =>
      new THREE.MeshBasicMaterial({
        color: 0xff2038,
        transparent: true,
        opacity: o,
        depthWrite: false,
      });
    this.zone = new THREE.Mesh(
      new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2),
      red(0.95),
    );
    this.review = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), red(0.55));

    for (const m of [this.zone, this.review]) {
      m.renderOrder = 3;
      m.position.y = 0.05;
      m.visible = false;
      s.add(m);
    }

    for (let i = 0; i < FLAKES; i++) {
      this.sprinkle(i);
    }

    // one lumpy snowball: patches of shade so you can see it roll
    const g = new THREE.SphereGeometry(1, 48, 34);
    const pos = g.getAttribute('position');
    const cs = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = Math.sin(x * 5 + 1) * Math.sin(y * 4.3 + 2) * Math.sin(z * 4.7);
      const m = Math.sin(x * 11 + z * 7) * Math.sin(y * 12) * 0.3;
      const k = 1 + n * 0.085 + m * 0.07;
      pos.setXYZ(i, x * k, y * k, z * k);
      const c = Math.min(1, 0.8 + n * 0.5 + m * 0.35);
      cs[i * 3] = c * 0.8;
      cs[i * 3 + 1] = c * 0.92;
      cs[i * 3 + 2] = Math.min(1, c * 1.06);
    }

    g.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    g.computeVertexNormals();
    const packed = solid(0.3);
    packed.onBeforeCompile = () => {};
    packed.customProgramCacheKey = () => 'ball';
    packed.map = null;
    packed.roughnessMap = packed.metalnessMap = null;
    packed.metalness = 0;
    packed.roughness = 0.9;
    packed.bumpMap = null;

    for (let i = 0; i < MAX_BALLS; i++) {
      const mt = packed.clone();
      const m = new THREE.Mesh(g, mt);
      m.visible = false;
      m.matrixAutoUpdate = false;
      m.castShadow = m.receiveShadow = true;
      s.add(m);
      this.balls.push(m);
      this.mats.push(mt);
    }

    this.reset();
  }

  /** The globe itself: brass base, drift round the rim, painted sky at the back, glass that answers when it's hit, and one tree. The desk is outside. */
  private scenery(): THREE.Object3D {
    const s = this.globe;
    const R = CONFIG.R;
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 46).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: desk(), color: 0xb0a4a4 }),
    );
    table.position.set(0, -7.2, -3.5);
    this.scene.add(table);
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader:
          'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec2 u;void main(){float d=length(u);float k=smoothstep(1.,.56,d);gl_FragColor=mix(vec4(.02,.35,.42,k*k*.35),vec4(0.,0.,0.,.75),smoothstep(.66,.52,d));}',
      }),
    );
    pool.position.set(0.6, -7.15, 0.5);
    pool.scale.setScalar(15);
    pool.renderOrder = -6;
    this.scene.add(pool); // its shadow on the desk, and the blue it gives off
    const metal = solid(0);
    metal.vertexColors = false;
    metal.color.set(0xc08a34);
    metal.bumpScale = 0.6;
    metal.envMapIntensity = 2.1;
    const base = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [7.2, -0.1],
          [7.42, 0.02],
          [7.56, 0.1],
          [7.72, 0.04],
          [7.78, -0.12],
          [7.7, -0.3],
          [7.44, -0.42],
          [7.34, -0.52],
          [7.46, -0.62],
          [7.5, -0.8],
          [7.62, -2.4],
          [7.8, -3.9],
          [7.98, -4.04],
          [8.2, -4.1],
          [8.28, -4.32],
          [8.2, -4.56],
          [8, -4.66],
          [7.96, -4.85],
          [8.1, -5.3],
          [8.4, -6],
          [8.75, -6.3],
          [8.84, -6.6],
          [8.8, -7.2],
        ]
          .map((p) => new THREE.Vector2((p[0] * R) / 7, p[1]))
          .reverse(),
        128,
      ),
      metal,
    );

    {
      const uv = base.geometry.getAttribute('uv');

      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, 0.27 + uv.getX(i) * 0.2, 0.02 + uv.getY(i) * 0.46);
      }
    }

    base.receiveShadow = true;
    s.add(base);
    const drift = new THREE.TorusGeometry(R + 0.16, 0.36, 12, 140).rotateX(Math.PI / 2);
    const dp = drift.getAttribute('position');

    for (let i = 0; i < dp.count; i++) {
      const a = Math.atan2(dp.getX(i), dp.getZ(i));
      const y = dp.getY(i);
      dp.setY(
        i,
        Math.max(-0.05, y) * (1.05 + 0.22 * Math.sin(a * 9) + 0.15 * Math.sin(a * 23 + 1)),
      );
    }

    drift.computeVertexNormals();
    const dm = new THREE.Mesh(
      drift,
      new THREE.MeshStandardMaterial({ color: 0xe9f5ff, roughness: 0.95 }),
    );
    dm.receiveShadow = true;
    s.add(dm);
    // both halves of the glass flash where a ball lands: a hot spot, then a ring that runs outwards
    const flash = `uniform vec4 hit[${HITS}];uniform vec3 tint[${HITS}];uniform float glow;vec4 flash(vec3 p){vec4 o=vec4(0.);for(int i=0;i<${HITS};i++){float w=hit[i].w;if(w<=0.)continue;float d=distance(p,hit[i].xyz),r=(1.-w)*1.1;float k=smoothstep(.09,0.,abs(d-r))*w+exp(-d*d*26.)*w*w*1.3+smoothstep(.05,0.,abs(d-r*.55))*w*.5;o.rgb+=tint[i]*k;o.a+=k;}return o;}`;

    const dome = (side: THREE.Side, frag: string, order: number, more = {}) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(1, 64, 36, 0, Math.PI * 2, 0, 1.75),
        new THREE.ShaderMaterial({
          side,
          transparent: true,
          depthWrite: false,
          uniforms: { ...this.glass, ...more },
          vertexShader:
            'varying vec3 n,e,p;void main(){vec4 w=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);e=normalize(-w.xyz);p=position;gl_Position=projectionMatrix*w;}',
          fragmentShader: 'varying vec3 n,e,p;' + flash + frag,
        }),
      );
      m.scale.set(R + 0.42, 6.3, R + 0.42);
      m.position.y = 0.9;
      m.renderOrder = order;
      s.add(m);
    };

    dome(
      THREE.BackSide,
      'uniform sampler2D sky;void main(){vec4 f=flash(p);float a=atan(p.x,-p.z)/6.2832+.5;vec3 c=texture2D(sky,vec2(a,clamp(p.y*1.02+.13,0.,1.))).rgb;c=mix(c,vec3(.87,.97,1.),smoothstep(.12,-.08,p.y)*.8);gl_FragColor=vec4(c*(.86+glow*.25)+f.rgb*.8,1.);\n#include <colorspace_fragment>\n}',
      -4,
      { sky: { value: sky() } },
    );
    dome(
      THREE.FrontSide,
      'void main(){vec4 q=flash(p);float f=1.-abs(dot(n,e));float rim=pow(f,3.4);vec3 h=normalize(vec3(-.62,.62,.62));float s=pow(max(0.,dot(n,h)),70.);float c=smoothstep(.86,.9,dot(n,normalize(vec3(-.75,.45,.45))))*smoothstep(.985,.93,dot(n,normalize(vec3(-.68,.42,.55))));vec2 w=vec2(dot(n,normalize(vec3(.72,.1,.3))),n.y);float pane=smoothstep(.93,.96,w.x)*(1.-smoothstep(.0,.02,abs(w.y-.42)-.17))*step(.012,abs(w.y-.42));vec3 col=mix(vec3(.80,.97,1.),vec3(1.,.86,.62),clamp(s+c,0.,1.));float a=min(.85,rim*.85+s*.6+c*.17+pane*.16);gl_FragColor=vec4(mix(col,q.rgb/max(.001,q.a),clamp(q.a,0.,1.)),min(1.,a+q.a*.9));}',
      9,
    );

    // the tree: heavy boughs with snow on them, and lights that come up when a haul is running
    const bough = (y: number, r: number, h: number, c: number) => {
      const g = new THREE.LatheGeometry(
        [
          [0.02, 1],
          [0.2, 0.72],
          [0.52, 0.4],
          [0.86, 0.12],
          [1, 0],
          [0.92, -0.07],
          [0.5, 0.06],
          [0, 0.1],
        ]
          .map((p) => new THREE.Vector2(p[0], p[1]))
          .reverse(),
        30,
      );
      const q = g.getAttribute('position');

      for (let i = 0; i < q.count; i++) {
        const x = q.getX(i);
        const z = q.getZ(i);
        const m = Math.hypot(x, z);
        const a = Math.atan2(x, z);
        const k = 1 + Math.sin(a * 9 + y * 5) * 0.09 * m;
        q.setXYZ(i, x * k, q.getY(i) - Math.abs(Math.sin(a * 4.5 + y * 3)) * 0.1 * m, z * k);
      }

      g.computeVertexNormals();
      return part(g, c, MATERIAL.fur, 0, y, 0, r, h, r);
    };

    const spots = Array.from({ length: 22 }, (_, i) => {
      const a = i * 2.4;
      const y = 0.5 + i * 0.087;
      const r = 1.02 - (y - 0.4) * 0.43;
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    });
    const star = new THREE.ExtrudeGeometry(
      new THREE.Shape(
        Array.from(
          { length: 10 },
          (_, i) =>
            new THREE.Vector2(
              Math.sin(i * 0.6283) * (i % 2 ? 0.13 : 0.3),
              Math.cos(i * 0.6283) * (i % 2 ? 0.13 : 0.3),
            ),
        ),
      ),
      { depth: 0.06, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 2 },
    );
    const tree = new THREE.Group();
    const body = new THREE.Mesh(
      join([
        part(cyl(0.8, 1, 14), 0x6b4326, MATERIAL.wood, 0, 0.22, 0, 0.22, 0.5, 0.22),
        bough(0.42, 1.06, 1.05, 0x0f6f58),
        bough(1.02, 0.86, 0.95, 0x148066),
        bough(1.6, 0.62, 0.9, 0x1b9276),
        ...[
          [0.5, 1.0],
          [1.1, 0.8],
          [1.68, 0.56],
        ].map(([y, r]) => {
          const g = tube(1, 0.06, 34);
          const q = g.getAttribute('position');

          for (let i = 0; i < q.count; i++) {
            const a = Math.atan2(q.getX(i), q.getY(i));
            q.setZ(i, q.getZ(i) * 1.4 + Math.abs(Math.sin(a * 4.5 + y * 3)) * 0.1);
          }

          return part(g, 0xf4fbff, MATERIAL.fur, 0, y, 0, r, r, 1, Math.PI / 2);
        }),
        part(star, 0xffc93a, MATERIAL.gloss, 0, 2.72, -0.05, 1, 1, 1, -0.5),
      ]),
      solid(0.25),
    );
    body.castShadow = body.receiveShadow = true;
    this.lights = new THREE.MeshBasicMaterial({ vertexColors: true });
    const bulbs = new THREE.Mesh(
      join(
        spots.map(([x, y, z], i) =>
          part(
            dot(),
            [0xff4a50, 0xffc540, 0xffffff, 0x59dcff][i % 4],
            MATERIAL.gloss,
            x,
            y,
            z,
            0.085,
          ),
        ),
      ),
      this.lights,
    );
    tree.add(body, bulbs);
    s.add(tree);
    return tree;
  }

  private sprinkle(i: number) {
    const a = Math.random() * 6.283;
    const r = Math.sqrt(Math.random()) * (CONFIG.R - 0.8);
    this.snowflake[0][i] = Math.sin(a) * r;
    this.snowflake[1][i] = Math.random() * 5;
    this.snowflake[2][i] = Math.cos(a) * r;
    this.snowflake[3][i] = 0.5 + Math.random();
  }

  reset() {
    this.bitCount = 0;
    this.stain[2].fill(0);
    this.blastRing[3].fill(0);
    this.rollingHead[4].fill(0);
    this.ballStateBefore.fill(0);
    this.shake =
      this.kick =
      this.kickTo =
      this.nudgeX =
      this.nudgeY =
      this.nudgeVelX =
      this.nudgeVelY =
        0;
    this.squash.fill(0);

    for (const h of this.glass.hit.value) {
      h.w = 0;
    }

    this.dive = 9;
    this.elfX = -3;
    this.elfZ = 3.7;
  }

  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Someone picks the globe up and shakes it. */
  shakeUp() {
    this.jolt = this.calm ? 0.25 : 1;

    for (let i = 0; i < FLAKES; i++) {
      this.sprinkle(i);
    }
  }

  /** Who is stuck where, for the save. */
  riders(): object {
    const r = (a: ArrayLike<number>, n: number) =>
      Array.from({ length: n }, (_, i) => Math.round(a[i] * 100) / 100);
    return this.riderCount.length
      ? Array.from(this.riderCount, (n, b) => ({
          d: r(this.riderPlace[b], n * 4),
          k: r(this.riderKind[b], n),
          q: this.ballTurn[b].toArray().map((x) => Math.round(x * 1000) / 1000),
        }))
      : [];
  }

  restore(s: Sim, riders: any) {
    this.reset();

    for (let b = 0; b < MAX_BALLS; b++) {
      this.ballStateBefore[b] = s.ballState[b];
      this.ballLastX[b] = s.ballX[b];
      this.ballLastZ[b] = s.ballZ[b];
      this.shownRadius[b] = s.ballRadius[b];
      this.ballPop[b] = 0;
      this.ballTurn[b].identity();
      const o = Array.isArray(riders) ? riders[b] : null;
      const n = Math.min(MAX_RIDERS, s.ballPassengers[b]);
      const ok = (a: any, len: number) =>
        Array.isArray(a) &&
        a.length >= len &&
        a.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 7);
      const kept =
        o &&
        ok(o.k, 0) &&
        o.k.length <= MAX_RIDERS &&
        o.k.every((k: number) => Number.isInteger(k) && k >= 0 && k < KIND.boss) &&
        ok(o.d, o.k.length * 4)
          ? Math.min(n, o.k.length)
          : 0;

      if (o && ok(o.q, 4) && Math.abs(Math.hypot(o.q[0], o.q[1], o.q[2], o.q[3]) - 1) < 0.02) {
        this.ballTurn[b].set(o.q[0], o.q[1], o.q[2], o.q[3]).normalize();
      }

      for (let k = 0; k < n; k++) {
        // anyone whose seat was lost gets a new one
        const a = this.riderPlace[b];

        if (k < kept) {
          for (let j = 0; j < 4; j++) {
            a[k * 4 + j] = o.d[k * 4 + j];
          }

          this.riderKind[b][k] = o.k[k];
          continue;
        }

        const y = 1 - (2 * (k + 0.5)) / n;
        const w = Math.sqrt(1 - y * y);
        a[k * 4] = Math.sin(k * 2.4) * w;
        a[k * 4 + 1] = y;
        a[k * 4 + 2] = Math.cos(k * 2.4) * w;
        a[k * 4 + 3] = k;
        this.riderKind[b][k] = KIND.ginger;
      }

      this.riderCount[b] = n;
    }

    const back = s.ballRadius[s.heldBall] + 0.42;
    this.elfX = s.ballX[s.heldBall] - s.dirX * back;
    this.elfZ = s.ballZ[s.heldBall] - s.dirZ * back;
  }

  resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.width = Math.max(1, r.width);
    this.height = Math.max(1, r.height);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.ratio));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    // back off until the whole globe fits between the sides, and leaves the bottom third for the brass and the thumb
    this.camera.clearViewOffset();
    let lo = 15;
    let hi = 160;

    for (let k = 0; k < 22; k++) {
      const d = (lo + hi) / 2;
      this.place(d);
      const side = this.pointA.set(CONFIG.R + 0.5, 0.6, 0).project(this.camera).x;
      const low = this.pointA.set(0, 0, CONFIG.R + 0.3).project(this.camera).y;
      const top = this.pointB.set(0, 6, -4.2).project(this.camera).y;

      if (side > 0.985 || (top - low) / 2 > 0.62) {
        lo = d;
      } else {
        hi = d;
      }
    }

    this.distance = hi;
    this.place(hi);
    const low = (1 - this.pointA.set(0, 0, CONFIG.R + 0.5).project(this.camera).y) / 2;
    const top = (1 - this.pointB.set(0, 6, -4.2).project(this.camera).y) / 2;
    const want = Math.max(low - top + 14 / this.height, Math.min(0.64, low - top + 0.165));
    this.lift = (want - low) * this.height;
    this.plate = want * this.height;
    this.top = top * this.height + this.lift; // where the engraved plate goes
  }

  /** Picture quality, stepped down for good if frames keep running slow: 0 everything, 1 fewer pixels, 2 round shadows and half the snow, 3 fewer pixels and sparks, 4 the least. */
  quality = 0;
  private flakes = FLAKES;
  private sparks = 1;

  pace(ms: number) {
    if (ms > 250) {
      return;
    }

    this.slowFrames = Math.max(0, this.slowFrames + (ms > 22 ? 1 : -1));

    if (this.slowFrames > 75 && this.quality < 4) {
      this.setQuality(this.quality + 1);
      this.slowFrames = 0;
    }
  }

  setQuality(q: number) {
    this.quality = q;
    this.ratio = [2, 1.6, 1.6, 1.25, 1][q];
    this.sun.castShadow = q < 2;
    (this.shadow.mesh.material as THREE.MeshBasicMaterial).opacity = q < 2 ? 0.15 : 0.3;
    this.flakes = q < 2 ? FLAKES : FLAKES >> 1;
    this.sparks = q < 3 ? 1 : 0.5;
    this.resize();
  }

  private place(d: number) {
    this.camera.position.set(0, d * 0.86, d * 0.51);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
  }

  project(x: number, y: number, z: number, out: { x: number; y: number }) {
    this.pointB.set(x, y, z).applyMatrix4(this.globe.matrixWorld).project(this.camera);
    out.x = ((this.pointB.x + 1) / 2) * this.width;
    out.y = ((1 - this.pointB.y) / 2) * this.height;
  }

  /** A hit you feel: one soft push of a few pixels that settles, never a rattle. Hits close together don't add up; only a clearly bigger one is felt on top. */
  punch(k: number) {
    if (this.calm) {
      return;
    }

    const now = performance.now();

    if (now - this.nudgeAt < 450 && k < this.shake + 0.3) {
      return;
    }

    this.nudgeAt = now;
    this.shake = Math.min(1, k);
    const v = 14 + 46 * this.shake;
    const a = Math.random() * 6.283;
    this.nudgeVelX = Math.cos(a) * v * 0.5;
    this.nudgeVelY = v;
  }

  private addBit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    r: number,
    g: number,
    b: number,
  ) {
    const i = this.bitCount < MAX_BITS ? this.bitCount++ : Math.floor(Math.random() * MAX_BITS);
    const p = this.p;
    p[0][i] = x;
    p[1][i] = y;
    p[2][i] = z;
    p[3][i] = vx;
    p[4][i] = vy;
    p[5][i] = vz;
    p[6][i] = p[7][i] = life;
    p[8][i] = size;
    p[9][i] = r;
    p[10][i] = g;
    p[11][i] = b;
  }

  private spray(
    x: number,
    y: number,
    z: number,
    n: number,
    sp: number,
    size: number,
    r: number,
    g: number,
    b: number,
    up = 1,
  ) {
    n = Math.ceil(n * this.sparks);

    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      const v = sp * (0.3 + Math.random() * 0.7);
      this.addBit(
        x,
        y,
        z,
        Math.sin(a) * v,
        (2 + Math.random() * sp) * up,
        Math.cos(a) * v,
        0.4 + Math.random() * 0.5,
        size * (0.5 + Math.random()),
        r,
        g,
        b,
      );
    }
  }

  private ring(x: number, z: number, r: number, hot: number) {
    const i = this.nextBlastRing++ % 20;
    this.blastRing[0][i] = x;
    this.blastRing[1][i] = z;
    this.blastRing[2][i] = r;
    this.blastRing[3][i] = 0.3;
    this.blastRing[4][i] = hot;
  }

  /** Something meets the glass at x, z: a flash that says how many bounces this ball has made, and the whole globe rocks with it. */
  private strikeGlass(x: number, z: number, r: number, count: number) {
    const i = this.nextFlash++ % HITS;
    const d = Math.hypot(x, z) || 1;
    const y = Math.min(0.5, (r - 0.75) / 6.3);
    const h = Math.sqrt(1 - y * y);
    const w = count ? 1 : 0.42;
    this.glass.hit.value[i].set((x / d) * h, y, (z / d) * h, w);
    const t = this.glass.tint.value[i];

    if (count > 1) {
      t.setRGB(1, 0.42, 0.22);
    } else if (count) {
      t.setRGB(1, 0.8, 0.28);
    } else {
      t.setRGB(0.92, 1, 1);
    }

    if (this.calm) {
      return;
    }

    const k = Math.min(0.24, r * (count ? 0.16 : 0.05));
    this.leanVelX = Math.max(-0.24, Math.min(0.24, this.leanVelX + (z / d) * k));
    this.leanVelZ = Math.max(-0.24, Math.min(0.24, this.leanVelZ - (x / d) * k));
  }

  /** Stretch (above 0) or squash a ball along a line, then let it wobble back. */
  private bend(b: number, x: number, z: number, k: number) {
    const d = Math.hypot(x, z) || 1;
    this.squashX[b] = x / d;
    this.squashZ[b] = z / d;
    this.squash[b] = k;
    this.squashAge[b] = 0;
  }

  /** The thumb comes down: the elf digs in and the ball gives a little, in the same frame. */
  press(s: Sim) {
    this.bend(s.heldBall, s.dirX, s.dirZ, -0.16);
    this.spray(this.elfX, 0.1, this.elfZ, 4, 2, 0.09, 0.95, 0.98, 1.1);
  }

  events(s: Sim) {
    for (let e = 0; e < s.eventCount; e++) {
      const x = s.eventX[e];
      const z = s.eventZ[e];
      const v = s.eventValue[e];
      const i = s.eventIndex[e];

      switch (s.eventType[e]) {
        case EVENT.gulp: {
          this.ballPop[i] = 1.3;
          this.spray(x, 0.5, z, 5, 3, 0.12, 0.95, 0.98, 1.1);

          if (this.riderCount[i] < MAX_RIDERS) {
            // remember where on the ball it stuck, in the ball's own frame
            const d = this.pointA
              .set(x - s.ballX[i], (Math.random() - 0.35) * s.ballRadius[i], z - s.ballZ[i])
              .normalize()
              .applyQuaternion(this.turnA.copy(this.ballTurn[i]).invert());
            const k = this.riderCount[i]++;
            const a = this.riderPlace[i];
            a[k * 4] = d.x;
            a[k * 4 + 1] = d.y;
            a[k * 4 + 2] = d.z;
            a[k * 4 + 3] = Math.random() * 6;
            this.riderKind[i][k] = v;
          }

          break;
        }

        case EVENT.release:
          this.dive = 0;
          this.kickTo = this.calm ? 0 : Math.min(1, v * 0.5);
          this.bend(i, s.ballVelX[i], s.ballVelZ[i], 0.22 + v * 0.1);
          this.ring(x, z, v * 0.8, 0);
          this.spray(
            x,
            0.2,
            z,
            Math.round(8 + v * 14),
            4 + v * 2,
            0.14 + v * 0.05,
            0.95,
            0.98,
            1.1,
          );
          break;

        case EVENT.knock: {
          const i = s.eventIndex[e] & ~PAID;
          this.spray(
            x,
            0.8,
            z,
            3,
            4,
            0.12,
            i === KIND.ginger ? 0.7 : 0.9,
            i === KIND.ginger ? 0.03 : 0.3,
            0.06,
          );

          if (i === KIND.snowman) {
            const q = this.nextHead++ % HEADS;
            const a = Math.random() * 6.283;
            this.rollingHead[0][q] = x;
            this.rollingHead[1][q] = z;
            this.rollingHead[2][q] = Math.sin(a) * 3.4;
            this.rollingHead[3][q] = Math.cos(a) * 3.4;
            this.rollingHead[4][q] = 3;
          } // the head carries on without him

          const q = this.nextStain++ % MAX_STAINS;
          this.stain[0][q] = x;
          this.stain[1][q] = z;
          this.stain[2][q] = 0.14 + Math.random() * 0.17;
          break;
        }

        case EVENT.lit:
          this.spray(x, 1.1, z, 6, 4, 0.1, 1, 0.6, 0.1);
          break;
        case EVENT.pud:
          this.ring(x, z, v, 1);
          this.punch(0.5);
          this.spray(x, 0.7, z, 26, 11, 0.17, 0.3, 0.1, 0.05);
          this.spray(x, 0.9, z, 22, 9, 0.19, 1, 0.55, 0.1);
          this.spray(x, 0.9, z, 8, 7, 0.16, 1, 0.95, 0.85);
          break;
        case EVENT.crate:
          this.spray(x, 0.6, z, 18, 7, 0.2, 0.08, 0.22, 0.5);
          this.spray(x, 0.6, z, 8, 6, 0.14, 1, 0.7, 0.2);
          this.punch(0.15);
          break;
        case EVENT.power:
          this.ballPop[s.heldBall] = 1.6;
          this.ring(x, z, 1.1, 0);
          this.spray(x, 0.8, z, 16, 6, 0.15, 1, 0.8, 0.3);
          break;
        case EVENT.singe:
          this.punch(0.6);
          this.spray(x, 1, z, 26, 8, 0.22, 0.95, 0.98, 1.1);
          this.ballPop[s.heldBall] = -1;
          break;
        case EVENT.miss:
          this.spray(x, 0.5, z, 8, 3, 0.13, 0.95, 0.98, 1.1);
          break;
        case EVENT.wriggle:
          this.ballPop[s.heldBall] = 1;
          break;
        case EVENT.jingle:
          this.ring(x, z, v, 1);
          this.punch(0.2);
          this.spray(x, 0.8, z, 16, 8, 0.14, 1, 0.8, 0.15);
          break;
        case EVENT.grab:
          this.treePop = 1;
          this.spray(x, 1, z, 6, 4, 0.12, 1, 0.8, 0.2);
          break;
        case EVENT.lost:
          this.spray(x, 1, z, 14, 5, 0.18, 1, 0.2, 0.25);
          this.punch(0.25);
          break;
        case EVENT.back:
          this.ring(x, z, 0.8, 1);
          this.spray(x, 1, z, 12, 6, 0.14, 1, 0.85, 0.3);
          this.treePop = 1;
          break;
        case EVENT.pop:
          this.ring(x, z, 2, 1);
          this.punch(0.7);
          this.spray(x, 1, z, 34, 9, 0.22, 1, 0.5, 0.12);
          this.riderCount[s.heldBall] = 0;
          break;
        case EVENT.hurt:
          this.ring(x, z, 3, 1);
          this.punch(1);
          this.spray(x, 2.5, z, 60, 12, 0.3, 1, 0.7, 0.2);
          this.spray(x, 2, z, 20, 9, 0.3, 0.6, 0.05, 0.12);
          break;
        case EVENT.stomp:
          this.ring(x, z, v, 1);
          this.punch(0.7);
          this.spray(x, 0.3, z, 40, 10, 0.22, 0.95, 0.98, 1.1);
          break;
        case EVENT.shake:
          this.shakeUp();
          this.punch(0.6);
          break;
        case EVENT.split:
          this.spray(x, 1, z, 18, 8, 0.2, 0.95, 0.98, 1.1);

          if (i >= 0) {
            const q = v;
            this.riderCount[q] = Math.min(this.riderCount[i], s.ballPassengers[q]);
            this.riderPlace[q].set(this.riderPlace[i]);
            this.riderKind[q].set(this.riderKind[i]);
            this.ballTurn[q].copy(this.ballTurn[i]);
            this.shownRadius[q] = s.ballRadius[q];
            this.ballLastX[q] = x;
            this.ballLastZ[q] = z;
            this.ballStateBefore[q] = BALL.thrown;
          }

          break;
        case EVENT.boom:
          this.ring(x, z, v, 1);
          this.punch(0.25);
          this.spray(x, 0.6, z, 14, 8, 0.17, 1, 0.5, 0.1);
          break;
        case EVENT.burst:
          this.ring(x, z, v, 0);
          this.punch(0.15 + v * 0.14);
          this.spray(
            x,
            0.8,
            z,
            Math.round(14 + v * 22),
            5 + v * 2.2,
            0.16 + v * 0.06,
            0.95,
            0.98,
            1.12,
          );
          this.spill(s, i);
          break;
        case EVENT.bonk:
          this.punch(0.45);
          this.spray(x, 1, z, 26, 6, 0.25, 0.95, 0.98, 1.1);
          this.ballPop[s.heldBall] = -1;
          break;
        case EVENT.clank:
          this.punch(0.35);
          this.spray(x, 1.6, z, 12, 7, 0.15, 1, 0.75, 0.2);
          break;

        case EVENT.bank: {
          if (i < 0) {
            this.treePop = Math.max(this.treePop, 0.6 + v * 0.4);
            this.spray(x, 1, z, 10, 5, 0.14, 0.95, 0.98, 1.1);
            break;
          }

          this.strikeGlass(x, z, v, i);
          this.punch(i ? 0.1 * v : 0.02 * v);
          this.spray(x * 0.97, v * 0.8, z * 0.97, i ? 12 : 4, 5, 0.14, 0.95, 0.98, 1.1);

          if (i) {
            this.spray(x * 0.96, v, z * 0.96, 5 + i * 5, 6, 0.11, 1, 0.8, 0.2);
          }

          let q = -1;
          let m = 4;

          for (let b = 0; b < MAX_BALLS; b++) {
            if (s.ballState[b] === BALL.thrown) {
              const d = Math.hypot(s.ballX[b] - x, s.ballZ[b] - z);

              if (d < m) {
                m = d;
                q = b;
              }
            }
          }

          if (q >= 0 && i) {
            this.bend(q, x, z, -0.3);
          }

          break;
        }

        case EVENT.splat:
          this.strikeGlass(x, z, v, 0);
          this.spray(x * 0.95, 0.6, z * 0.95, 22, 5, 0.17, 0.95, 0.98, 1.1);
          break;
        case EVENT.caught:
          this.ballPop[s.heldBall] = 2;
          this.ring(x, z, v + 0.5, 0);
          this.shownRadius[s.heldBall] = v * 0.9;
          this.spray(x, 1, z, 14, 5, 0.13, 1, 0.85, 0.3);
          this.riderCount[s.heldBall] = Math.min(
            MAX_RIDERS,
            s.ballPassengers[s.heldBall],
            this.riderCount[i],
          );
          this.riderPlace[s.heldBall].set(this.riderPlace[i]);
          this.riderKind[s.heldBall].set(this.riderKind[i]);
          this.ballTurn[s.heldBall].copy(this.ballTurn[i]);
          break;
        case EVENT.leak:
          this.spray(x, 0.5, z, 6, 3, 0.13, 0.95, 0.98, 1.1);
          break;
      }
    }
  }

  /** Everything inside comes out. */
  private spill(s: Sim, b: number) {
    for (let k = 0; k < Math.min(24, this.riderCount[b]); k++) {
      this.spray(s.ballX[b], 1, s.ballZ[b], 1, 11, 0.17, 0.55, 0.25, 0.08, 1.2);
    }
  }

  private person(
    pool: Pool,
    x: number,
    y: number,
    z: number,
    q: THREE.Quaternion,
    k: number,
    swing: number,
    legR: number,
    legG: number,
    legB: number,
    fl = 1,
    hot = 0,
  ) {
    if (hot) {
      pool.put(x, y, z, q, k, k, k, 2, 0.75, 0.7);
    } else {
      pool.put(x, y, z, q, k, k, k, fl, fl, fl);
    }

    for (let s = -1; s <= 1; s += 2) {
      const o = this.pointA.set(s * 0.16 * k, 0.36 * k, 0).applyQuaternion(q);
      this.legs.put(
        x + o.x,
        y + o.y,
        z + o.z,
        this.turnC.setFromAxisAngle(RIGHT, swing * s).premultiply(q),
        k,
        k,
        k,
        legR * fl,
        legG * fl,
        legB * fl,
      );
    }
  }

  /** Puddings, crates and what was in them. A lit pudding draws the circle it is about to clear. */
  private things(s: Sim) {
    const T = this.time;

    for (let i = 0; i < s.propCount; i++) {
      const st = s.propState[i];

      if (st === PROP.gone) {
        continue;
      }

      const x = s.propX[i];
      const z = s.propZ[i];
      const rise = Math.max(0, s.propRise[i]);
      const y = -rise * 1.3;
      const lit = st === PROP.lit;

      if (rise > 0) {
        this.mound.put(x, 0, z, this.noTurn, 0.8, 0.45, 0.8);
      }

      if (st === PROP.item) {
        const k = s.propTimer[i] < 3 && Math.sin(T * 14) > 0.3 ? 0.8 : 1.15;
        const w = s.propPower[i] - 1;
        const c = GLOW[w + 1];
        this.item[w].put(
          x,
          0.15 + Math.abs(Math.sin(T * 4 + i)) * 0.25,
          z,
          this.turnA.setFromAxisAngle(UP, T * 2.5),
          k,
        );
        const p = 0.8 + Math.sin(T * 6) * 0.07;
        this.ringMark.put(x, 0.04, z, this.noTurn, p, 1, p, c[0], c[1], c[2]);
        continue;
      }

      if (s.propKind[i]) {
        this.crate.put(x, y, z, this.turnA.setFromAxisAngle(UP, 0.4 + i), 1.05);
        this.shadow.put(x, 0.02, z, this.noTurn, 0.8, 1, 0.7, 0.1, 0.15, 0.35);
        continue;
      }

      const v = Math.hypot(s.propVelX[i], s.propVelZ[i]);
      const q = this.turnA;

      if (v > 0.15) {
        q.setFromAxisAngle(
          this.pointA.set(s.propVelZ[i] / v, 0, -s.propVelX[i] / v),
          Math.sin(T * 13) * Math.min(0.5, v * 0.16),
        );
      } else {
        q.identity();
      }

      const k = lit ? 1.1 + Math.sin(T * 60) * 0.12 : 1.08;
      const f = lit ? 1.6 + Math.sin(T * 40) * 0.8 : 1;
      this.pudding.put(x, y, z, q, k, k, k, f, f, f);
      this.shadow.put(x, 0.02, z, this.noTurn, 0.72, 1, 0.62, 0.1, 0.15, 0.35);

      if (rise <= 0 && Math.random() < (lit ? 0.9 : 0.16)) {
        this.addBit(
          x + (Math.random() - 0.5) * 0.2,
          1.25,
          z,
          (Math.random() - 0.5) * (lit ? 3 : 0.5),
          lit ? 4 : 2.6,
          0,
          0.35,
          lit ? 0.26 : 0.13,
          lit ? 1 : 0.25,
          lit ? 0.6 : 0.55,
          lit ? 0.1 : 1.3,
        );
      }

      const near = lit || (this.warn >> i) & 1;

      if (near) {
        const R = CONFIG.pud.blast * (lit ? 1 : 0.98 + Math.sin(T * 9) * 0.02);
        this.ringMark.put(x, 0.045, z, this.noTurn, R, 1, R, 1, lit ? 0.15 : 0.45, 0.05);
      }
    }
  }

  private warn = 0; // puddings the next throw would set off, as bits

  /** Presents, tree, falling snow, slope marks, loose heads, the red circle. */
  private scenes(s: Sim, dt: number) {
    const T = this.time;
    const p = (this.treePop *= Math.exp(-dt * 7));
    this.tree.scale.set(1 + p * 0.08, 1 - p * 0.06, 1 + p * 0.08);

    for (let i = 0; i < Math.min(GIFTS, s.gifts); i++) {
      const a = (i / s.rules.gifts) * 6.2832 + 0.5;
      const r = 1.18 + (i % 2) * 0.18;
      const k = 0.5 + (i % 3) * 0.07;
      const c = GIFT[i % 4];
      this.gift.put(
        Math.sin(a) * r,
        0,
        Math.cos(a) * r,
        this.turnA.setFromAxisAngle(UP, a + i),
        k,
        k,
        k,
        c[0],
        c[1],
        c[2],
      );
    }

    const f = this.snowflake;
    const j = this.jolt;
    const w = 0.25 + j * 5;

    for (let i = 0; i < this.flakes; i++) {
      const x = f[0][i];
      const z = f[2][i];
      f[0][i] += (z * 0.12 * w + Math.sin(T + i) * 0.15 + s.tiltX * 0.6) * dt;
      f[2][i] += (-x * 0.12 * w + Math.cos(T * 0.8 + i) * 0.15 + s.tiltZ * 0.6) * dt;
      f[1][i] += (-f[3][i] * 0.8 + j * 6 * Math.sin(i)) * dt;

      if (f[1][i] < 0 || f[1][i] > 6 || f[0][i] ** 2 + f[2][i] ** 2 > CONFIG.R * CONFIG.R - 7) {
        this.sprinkle(i);

        if (j < 0.1) {
          f[1][i] = 4 + Math.random();
        }
      }

      const k = 0.035 + f[3][i] * 0.022;
      this.flake.put(f[0][i], f[1][i], f[2][i], this.noTurn, k);
    }

    const tl = Math.hypot(s.tiltX, s.tiltZ);
    const la = Math.atan2(s.tiltX, s.tiltZ);

    if (s.rules.tilt && tl > 0.2) {
      for (let i = 0; i < 25; i++) {
        const x = ((i % 5) - 2) * 2.4 + s.tiltX * (((T * 1.4) % 2.4) - 1.2);
        const z = (Math.floor(i / 5) - 2) * 2.4 + s.tiltZ * (((T * 1.4) % 2.4) - 1.2);

        if (x * x + z * z < (CONFIG.R - 0.8) ** 2) {
          this.slope.put(
            x,
            0.02,
            z,
            this.turnA.setFromAxisAngle(UP, la),
            0.9 * tl,
            1,
            0.9 * tl,
            0.05,
            0.45,
            0.6,
          );
        }
      }
    }

    const d = this.rollingHead;

    for (let i = 0; i < HEADS; i++) {
      if (d[4][i] > 0) {
        d[4][i] -= dt;
        d[0][i] += d[2][i] * dt;
        d[1][i] += d[3][i] * dt;
        const m = Math.hypot(d[0][i], d[1][i]);

        if (m > CONFIG.R - 0.5) {
          d[2][i] *= -1;
          d[3][i] *= -1;
          d[0][i] *= (CONFIG.R - 0.6) / m;
          d[1][i] *= (CONFIG.R - 0.6) / m;
        }

        const k = Math.min(1, d[4][i] * 3);
        this.head.put(
          d[0][i],
          0.34,
          d[1][i],
          this.turnA.setFromAxisAngle(this.pointA.set(d[3][i], 0, -d[2][i]).normalize(), T * 9),
          k,
        );
      }
    }

    const on = s.reviewTimer > 0;
    this.zone.visible = this.review.visible = on;

    if (on) {
      const k = CONFIG.boss.zone;
      this.zone.position.set(s.reviewX, 0.05, s.reviewZ);
      this.review.position.set(s.reviewX, 0.045, s.reviewZ);
      this.zone.scale.setScalar(k);
      this.review.scale.setScalar(Math.max(0.01, k * (1 - s.reviewTimer / CONFIG.boss.warn)));
    }
  }

  private goldMark!: Pool;
  private promisedNow = new Set<number>();

  draw(s: Sim, a: number, dt: number, aim: boolean) {
    this.time += dt;
    const T = this.time;
    const L = (p: number, q: number) => p + (q - p) * a;

    // snow
    {
      const f = s.snow;
      const w = SNOW.w;
      const px = this.snowPx;

      for (let i = w + 1; i < f.length - w - 1; i++) {
        px[i] =
          (f[i] * 4 +
            (f[i - 1] + f[i + 1] + f[i - w] + f[i + w]) * 2 +
            f[i - w - 1] +
            f[i - w + 1] +
            f[i + w - 1] +
            f[i + w + 1]) *
          15.9;
      }
    }

    this.ground.ice.value = s.rules.ice ?? 99;
    this.ground.time.value = T;
    const busy = Math.min(1, s.chain / 60);
    this.level += (busy - this.level) * Math.min(1, dt * (busy > this.level ? 9 : 2));
    this.glass.glow.value = this.level;

    {
      const g =
        0.8 +
        this.level * 1.6 +
        (this.level > 0.1 ? Math.sin(T * 14) * 0.35 : Math.sin(T * 2) * 0.12);
      this.lights.color.setRGB(g, g, g);
    }

    for (let i = 0; i < HITS; i++) {
      const h = this.glass.hit.value[i];
      h.w = Math.max(0, h.w - dt * 1.9);
    }

    this.snowTex.needsUpdate = true;
    this.scenes(s, dt);
    this.things(s);

    // horde
    for (let i = 0; i < s.foeCount; i++) {
      const x = L(s.foePrevX[i], s.foeX[i]);
      const rise = Math.max(0, s.foeRise[i]);
      const y =
        L(s.foePrevY[i], s.foeY[i]) -
        Math.min(2.4, rise * 2) * (s.foeKind[i] > KIND.sled ? 1.5 : 1);
      const z = L(s.foePrevZ[i], s.foeZ[i]);
      const k = s.foeKind[i];
      const id = s.foeId[i];
      const fly = s.foeState[i] === FOE.fly;
      const q = this.turnA;
      let hot = 0;

      if (fly) {
        q.setFromAxisAngle(
          this.pointB.set(s.foeVelZ[i], 0.3, -s.foeVelX[i]).normalize(),
          s.foeTimer[i] * 13 * (s.foeTimer[i] < 0.8 ? 1 : 0.8 / s.foeTimer[i]),
        );
      } else {
        const out = s.foeGift[i] ? 1 : -1;
        const m = Math.hypot(x, z) || 1;
        q.setFromAxisAngle(
          UP,
          (k === KIND.boss
            ? 0
            : k === KIND.sled
              ? Math.atan2(x * out, z * out)
              : ((x * out) / m) * 0.75) +
            Math.sin(T * 5 + id) * 0.14,
        );

        if (rise <= 0) {
          q.premultiply(this.turnC.setFromAxisAngle(RIGHT, -0.26));
        }
      } // everyone leans back and only half turns, so the camera always sees a face

      if (rise > 0) {
        const m = s.foeSize(k) * (1 + Math.sin(T * 30 + id) * 0.08) * 1.3;
        this.mound.put(x, 0, z, this.noTurn, m, m * 0.5, m);
      }

      if (s.foeGift[i]) {
        const c = GIFT[id % 4];
        const gy = k === KIND.brute ? 3.6 : k === KIND.sled ? 1.1 : 1.45;
        const gs = 0.72;
        this.gift.put(
          x,
          y + gy + Math.abs(Math.sin(T * 12 + id)) * 0.12,
          z,
          q,
          gs,
          gs,
          gs,
          c[0],
          c[1],
          c[2],
        );
        const pu = 1 + Math.sin(T * 14) * 0.12;
        this.dot.put(x, 0.03, z, this.noTurn, 0.62, 1, 0.62, 1, 0.1, 0.06);
        this.ringMark.put(x, 0.05, z, this.noTurn, 1.02 * pu, 1, 1.02 * pu, 1, 0.12, 0.06);
        hot = 1;
      }

      const fade = fly && s.foeTimer[i] > 1.05 ? Math.max(0.01, (1.25 - s.foeTimer[i]) * 5) : 1;
      const stun = s.foeStun[i] > 0;
      const sw = fly ? Math.sin(T * 40 + id) * 1.1 : stun ? 0 : Math.sin(T * 10 + id) * 0.65;
      const hop = fly || stun ? 0 : Math.abs(Math.sin(T * 10 + id)) * 0.07;

      if (k === KIND.ginger) {
        this.person(
          this.ginger,
          x,
          y + hop,
          z,
          q,
          fade * (hot ? 1.12 : 1),
          sw,
          0.66,
          0.25,
          0.06,
          1,
          hot,
        );
      } else if (k === KIND.toy) {
        const f = s.foeState[i] === FOE.fuse ? 3 : 1 + Math.max(0, Math.sin(T * 9 + id)) * 0.5;
        this.person(this.toy, x, y + hop, z, q, fade, sw, 0.1, 0.1, 0.2, f);
      } else if (k === KIND.sled) {
        if (!fly && !stun) {
          this.addBit(x, 0.7, z - 1.4, 0, 0.5, -3, 0.25, 0.2, 1, 0.45, 0.1);
        }

        this.sled.put(x, y, z, q, fade);
      } else if (k === KIND.bauble) {
        this.person(this.bauble, x, y + hop, z, q, fade, sw, 0.5, 0.25, 0.05);
      } else if (k === KIND.snowman) {
        this.snowman.put(x, y + hop * 0.6, z, q, fade);

        if (!fly) {
          const o = this.pointA.set(0, 1.78, 0).applyQuaternion(q);
          this.head.put(x + o.x, y + o.y + hop, z + o.z, q, fade);
        }
      } else {
        // a manager, and the regional one: he loses his hat, then each arm
        const big = k === KIND.boss ? 1.45 : 0.82;
        const hp = k === KIND.boss ? s.foeHealth[i] : 9;
        const st = stun ? Math.sin(T * 40) * 0.08 : Math.sin(T * 4 + id) * 0.05;
        const f = stun ? 1.6 : 1;
        q.multiply(this.turnB.setFromAxisAngle(this.pointB.set(0, 0, 1), st));
        const yy =
          y +
          Math.abs(st) +
          (k === KIND.boss && s.reviewTimer > 0 ? (1 - s.reviewTimer / CONFIG.boss.warn) * 1.6 : 0);

        if (hp <= 0) {
          q.multiply(this.turnB.setFromAxisAngle(RIGHT, Math.min(1.5, (this.fell += dt * 4))));
        } else if (k === KIND.boss) {
          this.fell = 0;
        } // timber

        this.person(this.brute, x, yy, z, q, fade * big, sw * 0.6, 0.03 * f, 0.03 * f, 0.05 * f, f);

        if (hp > 5) {
          this.hat.put(x, yy, z, q, fade * big, fade * big, fade * big, f, f, f);
        }

        if (hp > 1) {
          this.arm.put(x, yy, z, q, fade * big, fade * big, fade * big, f, f, f);
        }

        if (hp > 3) {
          this.turnB.setFromAxisAngle(UP, Math.PI).premultiply(q);
          this.arm.put(x, yy, z, this.turnB, fade * big, fade * big, fade * big, f, f, f);
        }
      }

      if (rise > 0.3) {
        continue;
      }

      const sh = s.foeSize(k) * 1.1 * fade;
      this.shadow.put(x, 0.02, z, this.noTurn, sh, 1, sh * 0.8, 0.1, 0.15, 0.35);
    }

    // balls and everyone stuck to them
    for (let b = 0; b < MAX_BALLS; b++) {
      const st = s.ballState[b];
      const m = this.balls[b];
      const on = st === BALL.held || st === BALL.thrown;

      if (st === BALL.held && this.ballStateBefore[b] !== BALL.held) {
        this.ballTurn[b].identity();
        this.riderCount[b] = 0;
        this.shownRadius[b] = 0.05;
        this.ballPop[b] = 0;
        this.squash[b] = 0;
        this.ballLastX[b] = s.ballX[b];
        this.ballLastZ[b] = s.ballZ[b];
      }

      this.ballStateBefore[b] = st;
      m.visible = on;

      if (!on) {
        continue;
      }

      const x = L(s.ballPrevX[b], s.ballX[b]);
      const z = L(s.ballPrevZ[b], s.ballZ[b]);
      const dx = x - this.ballLastX[b];
      const dz = z - this.ballLastZ[b];
      const d = Math.hypot(dx, dz);
      const R0 = s.ballRadius[b];
      this.ballLastX[b] = x;
      this.ballLastZ[b] = z;
      this.shownRadius[b] += (R0 - this.shownRadius[b]) * Math.min(1, dt * 16);
      this.ballPop[b] *= Math.exp(-dt * 11);
      const held = st === BALL.held;
      const ripe = held ? s.gripUsed() : 0;
      const tick = held && s.ballBoxes[b] ? s.boxTimer / s.tickMax() : 0;
      const full = held && (ripe > 1 || s.isFull());
      const R =
        this.shownRadius[b] * (1 + this.ballPop[b] * 0.09) + (full ? Math.sin(T * 34) * 0.045 : 0);

      if (d > 1e-5) {
        this.ballTurn[b].premultiply(
          this.turnA.setFromAxisAngle(this.pointA.set(dz / d, 0, -dx / d), Math.min(1.2, d / R0)),
        );
      }

      const v = Math.hypot(s.ballVelX[b], s.ballVelZ[b]);
      const y =
        R * 0.94 +
        (st === BALL.thrown
          ? Math.abs(Math.sin(s.ballAge[b] * 9)) * 0.18
          : Math.abs(Math.sin(T * 7)) * 0.05 * (v > 1 ? R0 : 0));

      {
        // rolled, then squashed along the line it was thrown or hit
        const t = (this.squashAge[b] += dt);
        const w = this.squash[b] * Math.exp(-t * 8) * Math.cos(t * 21);
        const k = 1 + w;
        const j = 1 / Math.sqrt(k);
        const ax = this.squashX[b];
        const az = this.squashZ[b];
        const e = this.matrixA.elements;
        e[0] = j + (k - j) * ax * ax;
        e[1] = 0;
        e[2] = (k - j) * ax * az;
        e[3] = 0;
        e[4] = 0;
        e[5] = j;
        e[6] = 0;
        e[7] = 0;
        e[8] = e[2];
        e[9] = 0;
        e[10] = j + (k - j) * az * az;
        e[11] = 0;
        e[12] = x;
        e[13] = y;
        e[14] = z;
        e[15] = 1;
        m.matrix
          .copy(this.matrixA)
          .multiply(this.matrixB.compose(this.zero, this.ballTurn[b], this.axis.setScalar(R)));
        m.matrixWorldNeedsUpdate = true;
      }

      {
        const f = tick
          ? Math.max(0, Math.sin(T * (6 + tick * 26))) * (0.15 + tick * 0.6)
          : full
            ? 0.2 + Math.sin(T * 12) * 0.1
            : 0;
        this.mats[b].emissive.setRGB(f, f * 0.12, 0);
        const g = SKIN[s.ballPower[b]];
        this.mats[b].color.setRGB(g[0], g[1], g[2]);
      }

      if (s.ballPower[b]) {
        for (let k = 0; k < 3; k++) {
          const a = T * 3 + k * 2.094;
          const o = R + 0.35;
          const w = s.ballPower[b] - 1;
          this.item[w].put(
            x + Math.sin(a) * o,
            y + 0.1,
            z + Math.cos(a) * o,
            this.turnC.setFromAxisAngle(UP, a),
            0.5,
          );
        }
      } // what's in it goes round it

      if (held && s.ballPassengers[b] && s.phase === 'play') {
        for (let k = 0, n = 14; k < n; k++) {
          // how long they'll hold on: a ring that fills, then turns red
          const a = (k / n) * 6.2832;
          const on2 = k / n < Math.max(ripe, tick);
          const hot = Math.max(ripe, tick) > 0.8;
          const o = R0 + 0.42;
          const ds = on2 ? 0.13 : 0.07;
          this.dot.put(
            x + Math.sin(a) * o,
            0.05,
            z - Math.cos(a) * o,
            this.noTurn,
            ds,
            1,
            ds,
            on2 ? 1 : 0.1,
            on2 ? (hot ? 0.12 : 0.62) : 0.55,
            on2 ? 0.05 : 0.65,
          );
        }
      }

      this.shadow.put(x, 0.021, z, this.noTurn, R * 1.05, 1, R * 0.85, 0.1, 0.15, 0.35);
      this.riderCount[b] = Math.min(this.riderCount[b], s.ballPassengers[b]);

      for (let k = 0; k < this.riderCount[b]; k++) {
        const o = this.riderPlace[b];
        const n = this.pointB
          .set(o[k * 4], o[k * 4 + 1], o[k * 4 + 2])
          .applyQuaternion(this.ballTurn[b]);
        const nx = n.x;
        const ny = n.y;
        const nz = n.z;
        const kind = this.riderKind[b][k];
        const heads = k % 3 === 0;
        const out = R + (heads ? -0.4 : 0.52);
        const X = x + nx * out;
        const Y = y + ny * out;
        const Z = z + nz * out;
        // two in three went in head first: only the legs are left to complain
        const q = this.turnB
          .setFromUnitVectors(UP, heads ? n : n.negate())
          .multiply(this.turnA.setFromAxisAngle(UP, o[k * 4 + 3]));
        const sw = Math.sin(T * 24 + k * 2) * 0.95;

        if (kind === KIND.ginger) {
          this.person(this.ginger, X, Y, Z, q, ONE, sw, 0.66, 0.25, 0.06);
        } else if (kind === KIND.toy) {
          this.person(
            this.toy,
            X,
            Y,
            Z,
            q,
            ONE,
            sw,
            0.1,
            0.1,
            0.2,
            1 + Math.max(0, Math.sin(T * 14 + k)) * 1.2,
          );
        } else if (kind === KIND.sled) {
          this.sled.put(X, Y, Z, q, 1);
        } else if (kind === KIND.bauble) {
          this.person(this.bauble, X, Y, Z, q, ONE, sw, 0.5, 0.25, 0.05);
        } else if (kind === KIND.snowman) {
          this.head.put(x + nx * (R + 0.2), y + ny * (R + 0.2), z + nz * (R + 0.2), q, 1);
        } else {
          this.person(this.brute, X, Y, Z, q, 0.6, sw, 0.03, 0.03, 0.05);
          this.hat.put(X, Y, Z, q, 0.6);
        }
      }

      // snow thrown up behind, flames if there's a sled aboard
      if (v > 2 && Math.random() < dt * (12 + v * R0 * 5)) {
        this.addBit(
          x - (s.ballVelX[b] / v) * R0 * 0.8 + (Math.random() - 0.5) * R0 * 1.4,
          0.2,
          z - (s.ballVelZ[b] / v) * R0 * 0.8,
          -s.ballVelX[b] * 0.15 + (Math.random() - 0.5) * 2,
          1.5 + Math.random() * 3 * R0,
          -s.ballVelZ[b] * 0.15,
          0.5,
          0.1 + R0 * 0.09,
          0.95,
          0.98,
          1.1,
        );
      }

      if (st === BALL.thrown && (s.ballSleds[b] || s.ballPower[b] === 1)) {
        for (let k = 0; k < 2; k++) {
          this.addBit(
            x - (s.ballVelX[b] / v) * R0,
            y,
            z - (s.ballVelZ[b] / v) * R0,
            (Math.random() - 0.5) * 4,
            2,
            (Math.random() - 0.5) * 4,
            0.4,
            0.4,
            1,
            0.4,
            0.06,
          );
        }
      }
    }

    // where it will go, curves and bounces included: the same rule the throw itself follows
    const h = s.heldBall;
    const r = s.ballRadius[h];
    this.warn = 0;

    if (aim && s.phase === 'play') {
      // orange up to the glass; gold after the first bounce, where everyone marked pays extra. A ball too small to bounce shows where it goes splat. The arrows end at the second bounce, but puddings are looked for all the way.
      const fan = s.ballPower[h] === 2 ? 1 : 0;
      const R = fan ? Math.max(CONFIG.ball.start, r * CONFIG.power.fanR) : r;
      const small = R < CONFIG.bank.min;
      const sp = s.launchSpeed(h);
      const life = s.rollTime(h, R);
      const caught = s.ballBounces[h] > 0;
      this.promisedNow.clear();

      for (let way = -fan; way <= fan; way++) {
        const o = this.mover;
        const gap = way ? 1.5 : 1.05;
        const wa = Math.atan2(s.wantX, s.wantZ) - way * CONFIG.power.fan;
        o.x = L(s.ballPrevX[h], s.ballX[h]);
        o.z = L(s.ballPrevZ[h], s.ballZ[h]);
        o.vx = Math.sin(wa) * sp;
        o.vz = Math.cos(wa) * sp;
        let run = -(r + 0.35) + gap - ((T * 3) % gap);
        let px = o.x;
        let pz = o.z;
        let k = 0;
        s.path(o, R, life, caught, this.promisedNow, (used, hit, hard, seen) => {
          run += Math.hypot(o.x - px, o.z - pz);
          px = o.x;
          pz = o.z;

          if (hit === 3) {
            if (seen < 2) {
              this.ringMark.put(o.x, 0.06, o.z, this.noTurn, 0.5, 1, 0.5, 1, 1, 1);
            }

            return;
          }

          if (hard) {
            if (seen > 1) {
              return;
            }

            const p = 0.5 + r * 0.2 + Math.sin(T * 8) * 0.05;
            this.ringMark.put(o.x, 0.06, o.z, this.noTurn, p, 1, p, 1, 0.78, 0.1);
          }

          if (R >= CONFIG.pud.light) {
            for (let i = 0; i < s.propCount; i++) {
              if (
                !s.propKind[i] &&
                s.propState[i] === PROP.there &&
                Math.hypot(s.propX[i] - o.x, s.propZ[i] - o.z) < R + 0.5
              ) {
                this.warn |= 1 << i;
              }
            }
          }

          if (run >= gap) {
            run -= gap;

            if (seen > 1 || k++ >= 26) {
              return;
            }

            const gold = seen || caught;
            const z =
              (small ? 0.6 : Math.min(1.1, 0.62 + r * 0.34)) *
              (1 - (used / life) * 0.35) *
              (way ? 0.7 : 1) *
              (gold ? 1.15 : 1);
            this.arrow.put(
              o.x,
              0.07,
              o.z,
              this.turnA.setFromAxisAngle(UP, Math.atan2(o.vx, o.vz)),
              z,
              1,
              z,
              1,
              gold ? 0.66 : 0.26,
              gold ? 0.04 : 0.02,
            );
          }
        });
      }

      for (let i = 0; i < s.foeCount; i++) {
        if (this.promisedNow.has(s.foeId[i])) {
          this.goldMark.put(
            L(s.foePrevX[i], s.foeX[i]),
            s.foeSize(s.foeKind[i]) * 1.5 + 1.35 + Math.sin(T * 8) * 0.06,
            L(s.foePrevZ[i], s.foeZ[i]),
            this.noTurn,
            0.2,
            0.2,
            0.2,
            1,
            0.62,
            0.03,
          );
        }
      }

      for (let again = 0; again < 4; again++) {
        for (let i = 0; i < s.propCount; i++) {
          if ((this.warn >> i) & 1) {
            for (let j = 0; j < s.propCount; j++) {
              if (
                !s.propKind[j] &&
                s.propState[j] === PROP.there &&
                Math.hypot(s.propX[i] - s.propX[j], s.propZ[i] - s.propZ[j]) <
                  CONFIG.pud.blast + 0.35
              ) {
                this.warn |= 1 << j;
              }
            }
          }
        }
      } // and the ones those would set off
    }

    // the elf
    this.dive += dt;
    const back = r + 0.42;
    const wx = L(s.ballPrevX[h], s.ballX[h]) - s.dirX * back;
    const wz = L(s.ballPrevZ[h], s.ballZ[h]) - s.dirZ * back;
    const f = 1 - Math.exp(-dt * 26);
    this.elfX += (wx - this.elfX) * f;
    this.elfZ += (wz - this.elfZ) * f;
    const run = s.hold && s.phase === 'play';
    const fall = this.dive < 0.32 ? Math.sin((this.dive / 0.32) * 3.14) : 0;
    const lost = s.phase === 'lost';
    const eq = this.turnB
      .setFromAxisAngle(UP, Math.atan2(s.dirX, s.dirZ))
      .multiply(
        this.turnA.setFromAxisAngle(RIGHT, lost ? 1.5 : fall * 1.3 + (run ? 0.22 + r * 0.12 : 0)),
      );
    this.person(
      this.elf,
      this.elfX,
      Math.abs(Math.sin(T * 15)) * (run ? 0.1 : 0) + fall * 0.25 + (lost ? 0.2 : 0),
      this.elfZ,
      eq,
      1.05,
      run ? Math.sin(T * (15 + r * 5)) * 1.1 : fall,
      0.5,
      0.02,
      0.04,
    );
    this.shadow.put(this.elfX, 0.02, this.elfZ, this.noTurn, 0.42, 1, 0.34, 0.1, 0.15, 0.35);

    for (let i = 0; i < MAX_STAINS; i++) {
      const k = this.stain[2][i];

      if (k > 0.02) {
        this.stain[2][i] -= dt * 0.035;
        this.splat.put(
          this.stain[0][i],
          0.012 + i * 0.0001,
          this.stain[1][i],
          this.noTurn,
          k * 1.2,
          1,
          k,
          0.62,
          0.05,
          0.1,
        );
      }
    }

    for (let i = 0; i < 20; i++) {
      const t = this.blastRing[3][i];

      if (t <= 0) {
        continue;
      }

      this.blastRing[3][i] -= dt;
      const k = 1 - t / 0.3;
      const R = this.blastRing[2][i] * (0.45 + 0.6 * k);
      const hot = this.blastRing[4][i];
      this.boom.put(
        this.blastRing[0][i],
        0.2,
        this.blastRing[1][i],
        this.noTurn,
        R,
        R * 0.55 * (1.1 - k),
        R,
        1,
        hot ? 0.3 + 0.5 * (1 - k) : 0.97,
        hot ? 0.05 : 1,
      );
    }

    const p = this.p;

    for (let i = this.bitCount - 1; i >= 0; i--) {
      p[6][i] -= dt;

      if (p[6][i] <= 0) {
        const l = --this.bitCount;

        for (let k = 0; k < 12; k++) {
          p[k][i] = p[k][l];
        }

        continue;
      }

      p[4][i] -= 15 * dt;
      p[0][i] += p[3][i] * dt;
      p[1][i] = Math.max(0.06, p[1][i] + p[4][i] * dt);
      p[2][i] += p[5][i] * dt;
      const k = p[8][i] * Math.min(1, (p[6][i] / p[7][i]) * 1.7);
      this.bits.put(
        p[0][i],
        p[1][i],
        p[2][i],
        this.turnA.setFromAxisAngle(RIGHT, T * 7 + i),
        k,
        k,
        k,
        p[9][i],
        p[10][i],
        p[11][i],
      );
    }

    for (let i = 0; i < this.pools.length; i++) {
      this.pools[i].done();
    }

    // camera: leans in while you roll something heavy, kicks back when you let go
    this.kickTo *= Math.exp(-dt * 5);
    this.kick += (this.kickTo - this.kick) * (1 - Math.exp(-dt * 14));
    this.shake = Math.max(0, this.shake - dt * 2);

    {
      const st = Math.min(0.03, dt);
      this.nudgeVelX += (-this.nudgeX * 190 - this.nudgeVelX * 17) * st;
      this.nudgeVelY += (-this.nudgeY * 190 - this.nudgeVelY * 17) * st;
      this.nudgeX += this.nudgeVelX * st;
      this.nudgeY += this.nudgeVelY * st;
    }

    // the slope, and the opening shake
    this.jolt = Math.max(0, this.jolt - dt * 1.1);

    {
      const st = Math.min(0.03, dt);
      this.leanVelX += (-this.leanX * 260 - this.leanVelX * 9) * st;
      this.leanVelZ += (-this.leanZ * 260 - this.leanVelZ * 9) * st;
      this.leanX += this.leanVelX * st;
      this.leanZ += this.leanVelZ * st;
    }

    const j = this.jolt * this.jolt;
    const tl = Math.hypot(s.tiltX, s.tiltZ);
    this.globe.quaternion
      .setFromAxisAngle(
        this.pointA.set(s.tiltZ, 0, -s.tiltX).normalize(),
        tl > 0.01 ? tl * 0.13 : 0,
      )
      .multiply(
        this.turnA.setFromAxisAngle(
          this.pointB.set(0.3, 0, 1).normalize(),
          Math.sin(T * 13) * j * 0.05,
        ),
      );
    this.globe.quaternion
      .multiply(this.turnA.setFromAxisAngle(this.pointB.set(1, 0, 0), this.leanX))
      .multiply(this.turnA.setFromAxisAngle(this.pointB.set(0, 0, 1), this.leanZ));
    this.globe.position.set(Math.sin(T * 11) * j * 0.12, 0, 0);
    this.place(this.distance * (1 + this.kick * 0.018));
    this.camera.setViewOffset(
      this.width,
      this.height,
      this.nudgeX,
      -this.lift + this.nudgeY,
      this.width,
      this.height,
    );
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
  }
}
