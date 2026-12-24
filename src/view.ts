// Draws the simulation. Reads Sim, never changes it.
import * as THREE from 'three'
import { C, K } from './config.ts'
import { B, EV, PAID, P, S, SNOW, type Mover, type Sim } from './sim.ts'
import { ball, cyl, desk, dot, flat, join, M, part, rbox, room as office, sky, solid, tube, type G } from './look.ts'

const Q = () => new THREE.Quaternion(), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const UP = V(0, 1, 0), RIGHT = V(1, 0, 0), ONE = 1

class Pool {
  mesh: THREE.InstancedMesh; m: Float32Array; c: Float32Array; i = 0; max: number
  constructor(scene: THREE.Object3D, geo: G, mat: THREE.Material, max: number, order = 0) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max); this.max = max
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.castShadow = this.mesh.receiveShadow = mat instanceof THREE.MeshStandardMaterial; this.mesh.renderOrder = order
    this.m = this.mesh.instanceMatrix.array as Float32Array; this.c = this.mesh.instanceColor.array as Float32Array; scene.add(this.mesh)
  }
  put(x: number, y: number, z: number, q: THREE.Quaternion, sx: number, sy = sx, sz = sx, r = 1, g = 1, b = 1) {
    if (this.i >= this.max) return
    const o = this.i * 16, m = this.m, a = q.x, e = q.y, c = q.z, w = q.w, k = this.i++ * 3
    m[o] = (1 - 2 * (e * e + c * c)) * sx; m[o + 1] = 2 * (a * e + c * w) * sx; m[o + 2] = 2 * (a * c - e * w) * sx; m[o + 3] = 0
    m[o + 4] = 2 * (a * e - c * w) * sy; m[o + 5] = (1 - 2 * (a * a + c * c)) * sy; m[o + 6] = 2 * (e * c + a * w) * sy; m[o + 7] = 0
    m[o + 8] = 2 * (a * c + e * w) * sz; m[o + 9] = 2 * (e * c - a * w) * sz; m[o + 10] = (1 - 2 * (a * a + e * e)) * sz; m[o + 11] = 0
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1; this.c[k] = r; this.c[k + 1] = g; this.c[k + 2] = b
  }
  done() { this.mesh.count = this.i; this.i = 0; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true }
}

const CAKE = 0xe08a3c, ICING = 0xfff6e6, INK = 0x1c0d08, RED = 0xc81a30, GOLD = 0xe2a63c, COAL = 0x1a1c26, HITS = 5, N = C.max.balls, MS = C.max.stuck, PMAX = 700, SPL = 60, FLAKES = 260, HEADS = 8, GIFTS = 10
const GIFT: [number, number, number][] = [[.9, .1, .2], [.95, .72, .12], [.55, .2, .75], [.95, .35, .1]]
/** By what's in the ball: plain, rocket, three for one, brandy. */
const SKIN = [[1, 1, 1], [1.5, .62, .2], [1.5, .5, 1.05], [.75, .45, 1.9]], GLOW = [[1, 1, 1], [1, .35, .05], [1, .2, .6], [.35, .15, 1]]
export class View {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(28, .5, 1, 220); globe = new THREE.Group()
  w = 1; h = 1; plate = 0; top = 0; private dist = 40; private kick = 0; private kickTo = 0; private nx = 0; private ny = 0; private nvx = 0; private nvy = 0; private nudgeAt = 0; private shake = 0; private T = 0; private jolt = 0; private ratio = 2; private slowFrames = 0
  private canvas: HTMLCanvasElement; private pools: Pool[]
  private ginger: Pool; private legs: Pool; private toy: Pool; private sled: Pool; private brute: Pool; private hat: Pool; private arm: Pool; private man: Pool; private head: Pool; private bauble: Pool; private elf: Pool; private bits: Pool; private shadow: Pool; private splat: Pool; private arrow: Pool; private boom: Pool; private gift: Pool; private mound: Pool; private dot: Pool; private flake: Pool; private slope: Pool; private pud: Pool; private crate: Pool; private item: Pool[]; private bow: Pool
  private snowTex: THREE.DataTexture; private snowPx = new Uint8Array(SNOW.w * SNOW.h); private ground = { ice: { value: 99 }, time: { value: 0 } }; private sun: THREE.DirectionalLight; private lights!: THREE.MeshBasicMaterial; private glass = { hit: { value: Array.from({ length: HITS }, () => new THREE.Vector4()) }, tint: { value: Array.from({ length: HITS }, () => new THREE.Color(1, 1, 1)) }, glow: { value: 0 } }; private gi = 0; private level = 0
  private sq = new Float32Array(N); private sqT = new Float32Array(N); private sqX = new Float32Array(N); private sqZ = new Float32Array(N); private rx = 0; private rz = 0; private rvx = 0; private rvz = 0; private m4 = new THREE.Matrix4(); private m5 = new THREE.Matrix4(); private axis = new THREE.Vector3(); private zero = V(); private review: THREE.Mesh; private zone: THREE.Mesh; private tree: THREE.Object3D
  private balls: THREE.Mesh[] = []; private mats: THREE.MeshStandardMaterial[] = []; private bq = Array.from({ length: N }, Q); private was = new Uint8Array(N); private pop = new Float32Array(N); private shownR = new Float32Array(N); private lastX = new Float32Array(N); private lastZ = new Float32Array(N)
  private sn = new Int32Array(N); private sd = Array.from({ length: N }, () => new Float32Array(MS * 4)); private sk = Array.from({ length: N }, () => new Uint8Array(MS))
  private p = Array.from({ length: 12 }, () => new Float32Array(PMAX)); private pn = 0
  private spl = Array.from({ length: 3 }, () => new Float32Array(SPL)); private si = 0
  private bo = Array.from({ length: 5 }, () => new Float32Array(20)); private bi = 0
  private fl = Array.from({ length: 4 }, () => new Float32Array(FLAKES)); private hd = Array.from({ length: 5 }, () => new Float32Array(HEADS)); private hi = 0
  private ex = 0; private ez = 5; private dive = 9; private lift = 0; private treePop = 0; private fell = 0
  private q = Q(); private q2 = Q(); private q3 = Q(); private id = Q(); private v = V(); private v2 = V(); private mv: Mover = { x: 0, z: 0, vx: 0, vz: 0 }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap
    const room = this.scene, s = this.globe; room.add(s)
    room.background = new THREE.Color(0x120c10); room.environment = office(this.renderer); room.environmentIntensity = .5
    // a warm lamp to the left, moonlight from everywhere else
    room.add(new THREE.HemisphereLight(0xb9e4ff, 0x2a7088, 1.35)); const sun = this.sun = new THREE.DirectionalLight(0xffe0b4, 2.5); sun.position.set(-9, 12, 3.5); room.add(sun)
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.radius = 3.5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; const sc = sun.shadow.camera; sc.left = sc.bottom = -7.4; sc.right = sc.top = 7.4; sc.near = 3; sc.far = 30
    // the snowfield: the rules' coarse grid, drawn as deep snow with a crisp trodden edge, polished ice under it and black ice at the rim
    this.snowTex = new THREE.DataTexture(this.snowPx, SNOW.w, SNOW.h, THREE.RedFormat); this.snowTex.magFilter = this.snowTex.minFilter = THREE.LinearFilter; this.snowTex.unpackAlignment = 1
    const gm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), u = { fresh: { value: this.snowTex }, ice: this.ground.ice, time: this.ground.time }
    gm.onBeforeCompile = h => {
      Object.assign(h.uniforms, u)
      h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 gp;').replace('#include <begin_vertex>', '#include <begin_vertex>\ngp=position.xz;')
      h.fragmentShader = h.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 gp; uniform sampler2D fresh; uniform float ice,time; float gsnow,gice;
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fr(vec2 p){vec2 z=vec2(${SNOW.w}.,${SNOW.h}.),q=(p+7.25)/${SNOW.cell}-.5,i=floor(q),f=q-i,g=1.-f; // smooth curves through the grid, never its squares
vec2 a=g*g*g/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,d=f*f*f/6.,c=1.-a-b-d,s0=a+b,s1=c+d,o0=(i-.5+b/s0)/z,o1=(i+1.5+d/s1)/z;
return s0.y*(s0.x*texture2D(fresh,o0).r+s1.x*texture2D(fresh,vec2(o1.x,o0.y)).r)+s1.y*(s0.x*texture2D(fresh,vec2(o0.x,o1.y)).r+s1.x*texture2D(fresh,o1).r);}
float sn(vec2 p){vec2 q=mat2(.8,.6,-.6,.8)*p;return smoothstep(.3,.62,fr(p)+(ns(q*4.3)-.5)*.11+(ns(q*9.7)-.5)*.04+(ns(p*2.1)-.5)*.12);}`)
        .replace('#include <color_fragment>', `float n1=ns(gp*2.1),n2=ns(gp*9.),n3=ns(gp*31.);
gsnow=sn(gp); gice=smoothstep(-.12,.06,length(gp)-ice);
float scr=smoothstep(.93,1.,ns(vec2(atan(gp.x,gp.y)*5.,length(gp)*17.)));
vec3 bare=mix(vec3(.17,.45,.57),vec3(.27,.58,.69),n1*.7+n3*.3), black=mix(vec3(.03,.30,.40),vec3(.07,.44,.54),n1)+scr*.3;
vec3 white=mix(vec3(.80,.89,.97),vec3(.95,.98,1.),n1*.6+n3*.4);
diffuseColor.rgb=mix(mix(bare,black,gice),white,gsnow);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.55,.13,gice),.95,gsnow);')
        .replace('#include <normal_fragment_maps>', `vec2 dg=vec2(sn(gp+vec2(.05,0.))-gsnow,sn(gp+vec2(0.,.05))-gsnow)*2.6+vec2(ns(gp*2.1+vec2(.2,0.))-n1,ns(gp*2.1+vec2(0.,.2))-n1)*.55*gsnow+vec2(ns(gp*16.+vec2(.4,0.))-ns(gp*16.),ns(gp*16.+vec2(0.,.4))-ns(gp*16.))*.35*gsnow;
normal=normalize((viewMatrix*vec4(normalize(vec3(-dg.x,1.,-dg.y)),0.)).xyz);`)
        .replace('#include <emissivemap_fragment>', `float gl=hs(floor(gp*26.)); totalEmissiveRadiance+=vec3(1.,.97,.9)*gsnow*step(.985,gl)*pow(.5+.5*sin(time*1.3+gl*900.),8.)*.9;`)
    }
    const field = new THREE.Mesh(new THREE.CircleGeometry(C.R + .15, 96).rotateX(-Math.PI / 2), gm); field.receiveShadow = true; s.add(field)
    this.tree = this.scenery()

    const disc = () => new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2)
    this.splat = new Pool(s, disc(), flat(.42), SPL, 1); this.shadow = new Pool(s, disc(), flat(.15), C.max.enemies + 30, 2)
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, .15, 0, 0, -.45, 0, 0, -.1, 0, 0, -.45, .5, 0, .15, 0, 0, -.1].flatMap((n, i) => i % 3 === 2 ? [-n] : [n]), 3)); tri.setIndex([0, 1, 2, 3, 4, 5])
    this.arrow = new Pool(s, tri, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), 40, 3)
    this.slope = new Pool(s, tri, new THREE.MeshBasicMaterial({ transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide }), 40, 1)
    this.dot = new Pool(s, disc(), new THREE.MeshBasicMaterial({ transparent: true, opacity: .95, depthWrite: false }), 60, 4)
    const eyes = (x: number, y: number, z: number, r = .07) => [part(dot(), INK, M.gloss, -x, y, z, r, r * 1.25, r), part(dot(), INK, M.gloss, x, y, z, r, r * 1.25, r), part(dot(), 0xffffff, M.icing, -x + .025, y + .04, z + r * .8, .024), part(dot(), 0xffffff, M.icing, x + .025, y + .04, z + r * .8, .024)]
    // baked, piped and cross about it
    this.ginger = new Pool(s, join([part(ball(16), CAKE, M.dough, 0, .58, 0, .33, .35, .2), part(ball(16), CAKE, M.dough, 0, 1.13, 0, .39, .37, .24), part(ball(10), CAKE, M.dough, -.4, .72, 0, .22, .125, .13), part(ball(10), CAKE, M.dough, .4, .72, 0, .22, .125, .13),
      part(tube(.31, .028, 26), ICING, M.icing, 0, 1.13, .1, 1, .94, .8), part(tube(.115, .026, 10), ICING, M.icing, -.49, .72, .03, .9, 1, 1), part(tube(.115, .026, 10), ICING, M.icing, .49, .72, .03, .9, 1, 1), ...eyes(.145, 1.18, .21), part(rbox(.13, .035, .05, .015, 1), ICING, M.icing, -.15, 1.31, .2, 1, 1, 1, 0, -.4), part(rbox(.13, .035, .05, .015, 1), ICING, M.icing, .15, 1.31, .2, 1, 1, 1, 0, .4),
      part(dot(), 0x5a1220, M.icing, 0, .99, .215, .1, .055, .04), part(dot(), RED, M.gloss, 0, .72, .19, .055), part(dot(), 0x2f9e58, M.gloss, 0, .54, .19, .055)]), solid(.3), 1000)
    this.legs = new Pool(s, join([part(ball(10), 0xffffff, M.dough, 0, -.17, 0, .14, .25, .14), part(tube(.115, .025, 10), 0xffffff, M.icing, 0, -.27, .02, 1, .9, 1)]), solid(.3), 2200)
    this.toy = new Pool(s, join([part(rbox(.78, .72, .72, .09), 0xd8203a, M.gloss, 0, .6, 0), part(rbox(.81, .14, .75, .04, 1), 0xffc93a, M.gloss, 0, .6, 0), part(rbox(.14, .75, .75, .04, 1), 0xffc93a, M.gloss, 0, .6, 0), part(ball(12), 0xffe2bd, M.wood, 0, 1.18, 0, .3), ...eyes(.11, 1.24, .25, .065), part(cyl(0, 1, 14), 0x6d28c4, M.knit, 0, 1.55, 0, .26, .48, .26), part(tube(.24, .055, 14), 0xffffff, M.fur, 0, 1.34, 0, 1, 1, 1, Math.PI / 2), part(dot(), 0xffd94a, M.fur, 0, 1.82, 0, .12)]), solid(.25), 420)
    this.sled = new Pool(s, join([part(rbox(1.1, .3, 1.6, .1), 0x1c6ea6, M.wood, 0, .52, 0), part(rbox(1.1, .62, .2, .09), 0x1c6ea6, M.wood, 0, .85, -.66), part(rbox(.14, .12, 2.1, .05), GOLD, M.metal, .46, .12, .1), part(rbox(.14, .12, 2.1, .05), GOLD, M.metal, -.46, .12, .1), part(cyl(.75, 1), 0x3a4560, M.metal, 0, .8, -1, .32, .7, .32, Math.PI / 2), part(tube(.33, .06), RED, M.gloss, 0, .8, -1.3), part(cyl(0, 1), 0xff7a1c, M.gloss, 0, .8, -1.62, .24, .7, .24, -Math.PI / 2)]), solid(), 90)
    this.brute = new Pool(s, join([part(cyl(.92, 1, 22), 0x8c1230, M.wood, 0, 1.45, 0, .85, 1.5, .7), part(tube(.82, .1, 24), GOLD, M.metal, 0, .95, 0, 1, .84, 1, Math.PI / 2), part(tube(.8, .07, 24), GOLD, M.metal, 0, 2.12, 0, 1, .84, 1, Math.PI / 2), ...[1.25, 1.5, 1.75].map(y => part(dot(), GOLD, M.metal, 0, y, .69, .085)), part(rbox(1.02, .92, .88, .2, 3), 0xf0bf92, M.wood, 0, 2.7, 0), part(rbox(.84, .34, .22, .08), 0xffffff, M.gloss, 0, 2.42, .4), ...[-.24, -.08, .08, .24].map(x => part(rbox(.02, .3, .04, .008, 1), INK, M.icing, x, 2.42, .51)), part(rbox(.78, .055, .06, .02, 1), INK, M.icing, 0, 2.43, .515), ...eyes(.24, 2.9, .45, .1),
      part(rbox(.3, .08, .1, .03, 1), INK, M.fur, -.25, 3.06, .44, 1, 1, 1, 0, -.35), part(rbox(.3, .08, .1, .03, 1), INK, M.fur, .25, 3.06, .44, 1, 1, 1, 0, .35), part(ball(14), 0xffffff, M.fur, 0, 3.12, 0, .53, .17, .46), part(rbox(.5, .62, .06, .03, 1), 0xf6efdc, M.paper, .52, 1.45, .66)]), solid(), 40)
    this.hat = new Pool(s, join([part(cyl(1.06, 1, 22), COAL, M.fur, 0, 3.6, 0, .56, .95, .56), part(tube(.57, .07, 22), GOLD, M.metal, 0, 3.18, 0, 1, 1, 1, Math.PI / 2), part(dot(), GOLD, M.metal, 0, 3.6, .57, .13)]), solid(), 40)
    this.arm = new Pool(s, join([part(rbox(.52, .18, .72, .07), GOLD, M.metal, .85, 2.1, 0), part(rbox(.34, 1.15, .42, .13, 3), 0x8c1230, M.wood, 1, 1.5, .1), part(ball(10), 0xf0bf92, M.wood, 1, .88, .1, .2)]), solid(), 80)
    this.man = new Pool(s, join([part(ball(18), 0xf4faff, M.fur, 0, .5, 0, .64, .58, .62), part(ball(16), 0xf4faff, M.fur, 0, 1.15, 0, .47, .43, .45), part(dot(), COAL, M.gloss, 0, 1.25, .43, .06), part(dot(), COAL, M.gloss, 0, 1.05, .44, .06), part(tube(.33, .1, 18), 0xc22742, M.knit, 0, 1.47, 0, 1, 1, 1, Math.PI / 2), part(rbox(.17, .5, .09, .04), 0xc22742, M.knit, .2, 1.18, .42)]), solid(.35), 60)
    this.head = new Pool(s, join([part(ball(16), 0xf4faff, M.fur, 0, 0, 0, .36), part(cyl(0, 1, 10), 0xff7a1c, M.wood, 0, 0, .52, .085, .52, .085, Math.PI / 2), ...eyes(.13, .11, .3, .055), part(cyl(1.04, 1), COAL, M.fur, 0, .5, 0, .25, .42, .25), part(tube(.255, .04, 16), RED, M.knit, 0, .37, 0, 1, 1, 1, Math.PI / 2), part(cyl(), COAL, M.fur, 0, .3, 0, .42, .05, .42)]), solid(.35), 60)
    this.bauble = new Pool(s, join([part(ball(20), 0xffdc3c, M.gloss, 0, .72, 0, .47), part(tube(.46, .05, 24), 0xc2371a, M.gloss, 0, .72, 0, 1, 1, 1.6, Math.PI / 2), part(cyl(), 0xfff0c0, M.metal, 0, 1.24, 0, .13, .16, .13), part(tube(.08, .02, 10), 0xfff0c0, M.metal, 0, 1.36, 0), ...eyes(.15, .9, .4, .075)]), solid(.35), 300)
    this.elf = new Pool(s, join([part(cyl(.6, 1), 0x1f8f49, M.knit, 0, .62, 0, .33, .62, .29), part(tube(.27, .05, 18), INK, M.gloss, 0, .56, 0, 1, .9, 1, Math.PI / 2), part(rbox(.12, .1, .05, .02, 1), GOLD, M.metal, 0, .56, .27), part(ball(16), 0xf0c39c, M.icing, 0, 1.1, 0, .29), part(cyl(0, 1, 10), 0xf0c39c, M.icing, -.34, 1.12, 0, .07, .26, .05, 0, Math.PI / 2), part(cyl(0, 1, 10), 0xf0c39c, M.icing, .34, 1.12, 0, .07, .26, .05, 0, -Math.PI / 2), part(cyl(.1, 1), 0xd42a3f, M.knit, 0, 1.5, -.05, .29, .62, .29), part(ball(10), 0xffffff, M.fur, 0, 1.85, -.07, .13), part(tube(.27, .075, 18), 0xffffff, M.fur, 0, 1.25, 0, 1, 1, 1, Math.PI / 2), ...[-.27, .27].flatMap(x => [part(rbox(.14, .14, .5, .06), 0x1f8f49, M.knit, x, .82, .24), part(ball(10), 0xd42a3f, M.knit, x, .82, .53, .1)])]), solid(.35), 1)
    this.gift = new Pool(s, join([part(rbox(1, .96, 1, .06), 0xffffff, M.paper, 0, .49, 0), part(rbox(.2, 1, 1.03, .03, 1), 0xffe9a8, M.gloss, 0, .5, 0), part(rbox(1.03, 1, .2, .03, 1), 0xffe9a8, M.gloss, 0, .5, 0), part(tube(.13, .05, 12), 0xffe9a8, M.gloss, -.15, 1.1, 0, 1.2, .8, 1.2, 0, .3), part(tube(.13, .05, 12), 0xffe9a8, M.gloss, .15, 1.1, 0, 1.2, .8, 1.2, 0, -.3)]), solid(.25), 60)
    const white = () => new THREE.MeshStandardMaterial({ color: 0xf2faff, roughness: .95 })
    this.mound = new Pool(s, ball(16), white(), 200); this.flake = new Pool(s, new THREE.SphereGeometry(1, 5, 4), new THREE.MeshBasicMaterial({ transparent: true, opacity: .8 }), FLAKES, 6)
    this.bits = new Pool(s, new THREE.IcosahedronGeometry(.62, 1), new THREE.MeshStandardMaterial({ roughness: .9 }), PMAX); this.bits.mesh.castShadow = false; this.boom = new Pool(s, new THREE.SphereGeometry(1, 20, 12), flat(.5), 20, 5)
    // the arena's own furniture: a Christmas pudding is a round bomb that comes ready lit
    this.pud = new Pool(s, join([part(ball(24), 0x43190d, M.dough, 0, .52, 0, .56, .52, .56), ...[0, 1.1, 2.2, 3.4, 4.5, 5.5].map((a, i) => part(dot(), i % 2 ? 0x1c0a06 : 0xd09030, M.gloss, Math.sin(a) * .54, .38 + i % 3 * .06, Math.cos(a) * .54, .05)), part(new THREE.SphereGeometry(1, 24, 9, 0, 6.2832, 0, 1.15), 0xfff8ea, M.icing, 0, .55, 0, .59, .54, .59), ...[[.36, .34], [-.42, .2], [-.05, .52], [.4, -.3], [-.3, -.42]].map(([x, z], i) => part(ball(10), 0xfff8ea, M.icing, x, .66 - i % 2 * .05, z, .13, .2, .12)),
      part(ball(10), 0xe0162c, M.gloss, 0, 1.13, .02, .13), part(ball(10), 0xe0162c, M.gloss, .15, 1.08, .1, .11), part(ball(10), 0x1c8f3c, M.gloss, -.22, 1.07, 0, .22, .045, .11), part(ball(10), 0x1c8f3c, M.gloss, .18, 1.07, -.15, .18, .045, .13)]), solid(.25), 14)
    this.crate = new Pool(s, join([part(rbox(.92, .92, .92, .04), 0x1b4e9e, M.wood, 0, .5, 0), ...[-.4, .4].flatMap(a => [part(rbox(.12, .98, .98, .03), 0xb07c3a, M.wood, a, .5, 0), part(rbox(.98, .98, .12, .03), 0xb07c3a, M.wood, 0, .5, a)]), ...[[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]].map(([x, z]) => part(dot(), GOLD, M.metal, x, 1, z, .05)), part(rbox(.64, .06, .64, .03), 0x2866c4, M.wood, 0, .97, 0), part(rbox(.42, .06, .13, .02, 1), 0xffffff, M.paper, 0, 1, 0), part(rbox(.13, .06, .42, .02, 1), 0xffffff, M.paper, 0, 1, 0)]), solid(.2), 14)
    this.item = [join([part(cyl(.75, .75, 16), 0xf04a18, M.paper, 0, .5, 0, .24, .8, .24), part(cyl(0, 1, 16), 0xffc93a, M.gloss, 0, 1.08, 0, .28, .42, .28), part(rbox(.75, .28, .07, .03), 0xffc93a, M.gloss, 0, .2, 0), part(rbox(.07, .28, .75, .03), 0xffc93a, M.gloss, 0, .2, 0), part(tube(.2, .04, 14), 0xffffff, M.icing, 0, .62, 0, 1, 1, 1, Math.PI / 2)]), join([0, 2.1, 4.2].map(a => part(ball(14), 0xff3fa8, M.gloss, Math.sin(a) * .3, .4, Math.cos(a) * .3, .27))), join([part(cyl(1, 1, 18), 0x4a22c0, M.gloss, 0, .42, 0, .3, .75, .3), part(cyl(.35, 1, 18), 0x4a22c0, M.gloss, 0, .92, 0, .3, .26, .3), part(cyl(), 0x4a22c0, M.gloss, 0, 1.14, 0, .1, .24, .1), part(cyl(), 0xffc93a, M.metal, 0, 1.3, 0, .13, .1, .13), part(cyl(1, 1, 18), 0xfff4d0, M.paper, 0, .42, 0, .31, .34, .31)])].map(g => new Pool(s, g, solid(.3), 28))
    this.bow = new Pool(s, new THREE.RingGeometry(.88, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .8, depthWrite: false }), 60, 3)
    this.mk = new Pool(s, new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }), 60, 9)
    this.pools = [this.mk, this.pud, this.crate, ...this.item, this.bow, this.ginger, this.legs, this.toy, this.sled, this.brute, this.hat, this.arm, this.man, this.head, this.bauble, this.elf, this.bits, this.shadow, this.splat, this.arrow, this.slope, this.dot, this.boom, this.gift, this.mound, this.flake]
    const red = (o: number) => new THREE.MeshBasicMaterial({ color: 0xff2038, transparent: true, opacity: o, depthWrite: false })
    this.zone = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 48).rotateX(-Math.PI / 2), red(.95)); this.review = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), red(.55)); for (const m of [this.zone, this.review]) { m.renderOrder = 3; m.position.y = .05; m.visible = false; s.add(m) }
    for (let i = 0; i < FLAKES; i++) this.sprinkle(i)

    // one lumpy snowball: patches of shade so you can see it roll
    const g = new THREE.SphereGeometry(1, 48, 34), pos = g.getAttribute('position'), cs = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), n = Math.sin(x * 5 + 1) * Math.sin(y * 4.3 + 2) * Math.sin(z * 4.7), m = Math.sin(x * 11 + z * 7) * Math.sin(y * 12) * .3, k = 1 + n * .085 + m * .07
      pos.setXYZ(i, x * k, y * k, z * k); const c = Math.min(1, .8 + n * .5 + m * .35); cs[i * 3] = c * .8; cs[i * 3 + 1] = c * .92; cs[i * 3 + 2] = Math.min(1, c * 1.06)
    }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); g.computeVertexNormals()
    const packed = solid(.3); packed.onBeforeCompile = () => {}; packed.customProgramCacheKey = () => 'ball'; packed.map = null; packed.roughnessMap = packed.metalnessMap = null; packed.metalness = 0; packed.roughness = .9; packed.bumpMap = null
    for (let i = 0; i < N; i++) { const mt = packed.clone(), m = new THREE.Mesh(g, mt); m.visible = false; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; s.add(m); this.balls.push(m); this.mats.push(mt) }
    this.reset()
  }
  /** The globe itself: brass base, drift round the rim, painted sky at the back, glass that answers when it's hit, and one tree. The desk is outside. */
  private scenery(): THREE.Object3D {
    const s = this.globe, R = C.R, table = new THREE.Mesh(new THREE.PlaneGeometry(46, 46).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: desk(), color: 0xb0a4a4 })); table.position.set(0, -7.2, -3.5); this.scene.add(table)
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){float d=length(u);float k=smoothstep(1.,.56,d);gl_FragColor=mix(vec4(.02,.35,.42,k*k*.35),vec4(0.,0.,0.,.75),smoothstep(.66,.52,d));}' })); pool.position.set(.6, -7.15, .5); pool.scale.setScalar(15); pool.renderOrder = -6; this.scene.add(pool) // its shadow on the desk, and the blue it gives off
    const metal = solid(0); metal.vertexColors = false; metal.color.set(0xc08a34); metal.bumpScale = .6; metal.envMapIntensity = 2.1
    const base = new THREE.Mesh(new THREE.LatheGeometry([[7.2, -.1], [7.42, .02], [7.56, .1], [7.72, .04], [7.78, -.12], [7.7, -.3], [7.44, -.42], [7.34, -.52], [7.46, -.62], [7.5, -.8], [7.62, -2.4], [7.8, -3.9], [7.98, -4.04], [8.2, -4.1], [8.28, -4.32], [8.2, -4.56], [8, -4.66], [7.96, -4.85], [8.1, -5.3], [8.4, -6], [8.75, -6.3], [8.84, -6.6], [8.8, -7.2]].map(p => new THREE.Vector2(p[0] * R / 7, p[1])).reverse(), 128), metal)
    { const uv = base.geometry.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, .27 + uv.getX(i) * .2, .02 + uv.getY(i) * .46) } base.receiveShadow = true; s.add(base)
    const drift = new THREE.TorusGeometry(R + .16, .36, 12, 140).rotateX(Math.PI / 2), dp = drift.getAttribute('position'); for (let i = 0; i < dp.count; i++) { const a = Math.atan2(dp.getX(i), dp.getZ(i)), y = dp.getY(i); dp.setY(i, Math.max(-.05, y) * (1.05 + .22 * Math.sin(a * 9) + .15 * Math.sin(a * 23 + 1))) }
    drift.computeVertexNormals(); const dm = new THREE.Mesh(drift, new THREE.MeshStandardMaterial({ color: 0xe9f5ff, roughness: .95 })); dm.receiveShadow = true; s.add(dm)
    // both halves of the glass flash where a ball lands: a hot spot, then a ring that runs outwards
    const flash = `uniform vec4 hit[${HITS}];uniform vec3 tint[${HITS}];uniform float glow;vec4 flash(vec3 p){vec4 o=vec4(0.);for(int i=0;i<${HITS};i++){float w=hit[i].w;if(w<=0.)continue;float d=distance(p,hit[i].xyz),r=(1.-w)*1.1;float k=smoothstep(.09,0.,abs(d-r))*w+exp(-d*d*26.)*w*w*1.3+smoothstep(.05,0.,abs(d-r*.55))*w*.5;o.rgb+=tint[i]*k;o.a+=k;}return o;}`
    const dome = (side: THREE.Side, frag: string, order: number, more = {}) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 36, 0, Math.PI * 2, 0, 1.75), new THREE.ShaderMaterial({ side, transparent: true, depthWrite: false, uniforms: { ...this.glass, ...more }, vertexShader: 'varying vec3 n,e,p;void main(){vec4 w=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);e=normalize(-w.xyz);p=position;gl_Position=projectionMatrix*w;}', fragmentShader: 'varying vec3 n,e,p;' + flash + frag })); m.scale.set(R + .42, 6.3, R + .42); m.position.y = .9; m.renderOrder = order; s.add(m) }
    dome(THREE.BackSide, 'uniform sampler2D sky;void main(){vec4 f=flash(p);float a=atan(p.x,-p.z)/6.2832+.5;vec3 c=texture2D(sky,vec2(a,clamp(p.y*1.02+.13,0.,1.))).rgb;c=mix(c,vec3(.87,.97,1.),smoothstep(.12,-.08,p.y)*.8);gl_FragColor=vec4(c*(.86+glow*.25)+f.rgb*.8,1.);\n#include <colorspace_fragment>\n}', -4, { sky: { value: sky() } })
    dome(THREE.FrontSide, 'void main(){vec4 q=flash(p);float f=1.-abs(dot(n,e));float rim=pow(f,3.4);vec3 h=normalize(vec3(-.62,.62,.62));float s=pow(max(0.,dot(n,h)),70.);float c=smoothstep(.86,.9,dot(n,normalize(vec3(-.75,.45,.45))))*smoothstep(.985,.93,dot(n,normalize(vec3(-.68,.42,.55))));vec2 w=vec2(dot(n,normalize(vec3(.72,.1,.3))),n.y);float pane=smoothstep(.93,.96,w.x)*(1.-smoothstep(.0,.02,abs(w.y-.42)-.17))*step(.012,abs(w.y-.42));vec3 col=mix(vec3(.80,.97,1.),vec3(1.,.86,.62),clamp(s+c,0.,1.));float a=min(.85,rim*.85+s*.6+c*.17+pane*.16);gl_FragColor=vec4(mix(col,q.rgb/max(.001,q.a),clamp(q.a,0.,1.)),min(1.,a+q.a*.9));}', 9)
    // the tree: heavy boughs with snow on them, and lights that come up when a haul is running
    const bough = (y: number, r: number, h: number, c: number) => { const g = new THREE.LatheGeometry([[.02, 1], [.2, .72], [.52, .4], [.86, .12], [1, 0], [.92, -.07], [.5, .06], [0, .1]].map(p => new THREE.Vector2(p[0], p[1])).reverse(), 30), q = g.getAttribute('position'); for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i), m = Math.hypot(x, z), a = Math.atan2(x, z), k = 1 + Math.sin(a * 9 + y * 5) * .09 * m; q.setXYZ(i, x * k, q.getY(i) - Math.abs(Math.sin(a * 4.5 + y * 3)) * .1 * m, z * k) } g.computeVertexNormals(); return part(g, c, M.fur, 0, y, 0, r, h, r) }
    const spots = Array.from({ length: 22 }, (_, i) => { const a = i * 2.4, y = .5 + i * .087, r = 1.02 - (y - .4) * .43; return [Math.sin(a) * r, y, Math.cos(a) * r] })
    const star = new THREE.ExtrudeGeometry(new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin(i * .6283) * (i % 2 ? .13 : .3), Math.cos(i * .6283) * (i % 2 ? .13 : .3)))), { depth: .06, bevelSize: .03, bevelThickness: .04, bevelSegments: 2 })
    const tree = new THREE.Group(), body = new THREE.Mesh(join([part(cyl(.8, 1, 14), 0x6b4326, M.wood, 0, .22, 0, .22, .5, .22), bough(.42, 1.06, 1.05, 0x0f6f58), bough(1.02, .86, .95, 0x148066), bough(1.6, .62, .9, 0x1b9276), ...[[.5, 1.0], [1.1, .8], [1.68, .56]].map(([y, r]) => { const g = tube(1, .06, 34), q = g.getAttribute('position'); for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getX(i), q.getY(i)); q.setZ(i, q.getZ(i) * 1.4 + Math.abs(Math.sin(a * 4.5 + y * 3)) * .1) } return part(g, 0xf4fbff, M.fur, 0, y, 0, r, r, 1, Math.PI / 2) }), part(star, 0xffc93a, M.gloss, 0, 2.72, -.05, 1, 1, 1, -.5)]), solid(.25))
    body.castShadow = body.receiveShadow = true; this.lights = new THREE.MeshBasicMaterial({ vertexColors: true }); const bulbs = new THREE.Mesh(join(spots.map(([x, y, z], i) => part(dot(), [0xff4a50, 0xffc540, 0xffffff, 0x59dcff][i % 4], M.gloss, x, y, z, .085))), this.lights)
    tree.add(body, bulbs); s.add(tree); return tree
  }
  private sprinkle(i: number) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * (C.R - .8); this.fl[0][i] = Math.sin(a) * r; this.fl[1][i] = Math.random() * 5; this.fl[2][i] = Math.cos(a) * r; this.fl[3][i] = .5 + Math.random() }

  reset() { this.pn = 0; this.spl[2].fill(0); this.bo[3].fill(0); this.hd[4].fill(0); this.was.fill(0); this.shake = this.kick = this.kickTo = this.nx = this.ny = this.nvx = this.nvy = 0; this.sq.fill(0); for (const h of this.glass.hit.value) h.w = 0; this.dive = 9; this.ex = -3; this.ez = 3.7 }
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  /** Someone picks the globe up and shakes it. */
  shakeUp() { this.jolt = this.calm ? .25 : 1; for (let i = 0; i < FLAKES; i++) this.sprinkle(i) }
  /** Who is stuck where, for the save. */
  riders(): object { const r = (a: ArrayLike<number>, n: number) => Array.from({ length: n }, (_, i) => Math.round(a[i] * 100) / 100); return this.sn.length ? Array.from(this.sn, (n, b) => ({ d: r(this.sd[b], n * 4), k: r(this.sk[b], n), q: this.bq[b].toArray().map(x => Math.round(x * 1000) / 1000) })) : [] }
  restore(s: Sim, riders: any) {
    this.reset()
    for (let b = 0; b < N; b++) {
      this.was[b] = s.bs[b]; this.lastX[b] = s.bx[b]; this.lastZ[b] = s.bz[b]; this.shownR[b] = s.br[b]; this.pop[b] = 0; this.bq[b].identity()
      const o = Array.isArray(riders) ? riders[b] : null, n = Math.min(MS, s.bcargo[b]), ok = (a: any, len: number) => Array.isArray(a) && a.length >= len && a.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 7)
      const kept = o && ok(o.k, 0) && o.k.length <= MS && o.k.every((k: number) => Number.isInteger(k) && k >= 0 && k < K.boss) && ok(o.d, o.k.length * 4) ? Math.min(n, o.k.length) : 0
      if (o && ok(o.q, 4) && Math.abs(Math.hypot(o.q[0], o.q[1], o.q[2], o.q[3]) - 1) < .02) this.bq[b].set(o.q[0], o.q[1], o.q[2], o.q[3]).normalize()
      for (let k = 0; k < n; k++) { // anyone whose seat was lost gets a new one
        const a = this.sd[b]
        if (k < kept) { for (let j = 0; j < 4; j++) a[k * 4 + j] = o.d[k * 4 + j]; this.sk[b][k] = o.k[k]; continue }
        const y = 1 - 2 * (k + .5) / n, w = Math.sqrt(1 - y * y); a[k * 4] = Math.sin(k * 2.4) * w; a[k * 4 + 1] = y; a[k * 4 + 2] = Math.cos(k * 2.4) * w; a[k * 4 + 3] = k; this.sk[b][k] = K.ginger
      }
      this.sn[b] = n
    }
    const back = s.br[s.h] + .42; this.ex = s.bx[s.h] - s.dirX * back; this.ez = s.bz[s.h] - s.dirZ * back
  }
  resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect(); this.w = Math.max(1, r.width); this.h = Math.max(1, r.height)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.ratio)); this.renderer.setSize(this.w, this.h, false); this.cam.aspect = this.w / this.h
    // back off until the whole globe fits between the sides, and leaves the bottom third for the brass and the thumb
    this.cam.clearViewOffset(); let lo = 15, hi = 160
    for (let k = 0; k < 22; k++) {
      const d = (lo + hi) / 2; this.place(d); const side = this.v.set(C.R + .5, .6, 0).project(this.cam).x, low = this.v.set(0, 0, C.R + .3).project(this.cam).y, top = this.v2.set(0, 6, -4.2).project(this.cam).y
      if (side > .985 || (top - low) / 2 > .62) lo = d; else hi = d
    }
    this.dist = hi; this.place(hi); const low = (1 - this.v.set(0, 0, C.R + .5).project(this.cam).y) / 2, top = (1 - this.v2.set(0, 6, -4.2).project(this.cam).y) / 2
    const want = Math.max(low - top + 14 / this.h, Math.min(.64, low - top + .165)); this.lift = (want - low) * this.h; this.plate = want * this.h; this.top = top * this.h + this.lift // where the engraved plate goes
  }
  /** Picture quality, stepped down for good if frames keep running slow: 0 everything, 1 fewer pixels, 2 round shadows and half the snow, 3 fewer pixels and sparks, 4 the least. */
  quality = 0; private flakes = FLAKES; private sparks = 1
  pace(ms: number) { if (ms > 250) return; this.slowFrames = Math.max(0, this.slowFrames + (ms > 22 ? 1 : -1)); if (this.slowFrames > 75 && this.quality < 4) { this.setQuality(this.quality + 1); this.slowFrames = 0 } }
  setQuality(q: number) {
    this.quality = q; this.ratio = [2, 1.6, 1.6, 1.25, 1][q]; this.sun.castShadow = q < 2; (this.shadow.mesh.material as THREE.MeshBasicMaterial).opacity = q < 2 ? .15 : .3; this.flakes = q < 2 ? FLAKES : FLAKES >> 1; this.sparks = q < 3 ? 1 : .5; this.resize()
  }
  private place(d: number) { this.cam.position.set(0, d * .86, d * .51); this.cam.lookAt(0, 0, 0); this.cam.updateMatrixWorld(); this.cam.updateProjectionMatrix() }
  project(x: number, y: number, z: number, out: { x: number; y: number }) { this.v2.set(x, y, z).applyMatrix4(this.globe.matrixWorld).project(this.cam); out.x = (this.v2.x + 1) / 2 * this.w; out.y = (1 - this.v2.y) / 2 * this.h }
  /** A hit you feel: one soft push of a few pixels that settles, never a rattle. Hits close together don't add up; only a clearly bigger one is felt on top. */
  punch(k: number) {
    if (this.calm) return; const now = performance.now(); if (now - this.nudgeAt < 450 && k < this.shake + .3) return
    this.nudgeAt = now; this.shake = Math.min(1, k); const v = 14 + 46 * this.shake, a = Math.random() * 6.283; this.nvx = Math.cos(a) * v * .5; this.nvy = v
  }

  private bit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number) {
    const i = this.pn < PMAX ? this.pn++ : Math.floor(Math.random() * PMAX), p = this.p
    p[0][i] = x; p[1][i] = y; p[2][i] = z; p[3][i] = vx; p[4][i] = vy; p[5][i] = vz; p[6][i] = p[7][i] = life; p[8][i] = size; p[9][i] = r; p[10][i] = g; p[11][i] = b
  }
  private spray(x: number, y: number, z: number, n: number, sp: number, size: number, r: number, g: number, b: number, up = 1) {
    n = Math.ceil(n * this.sparks); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = sp * (.3 + Math.random() * .7); this.bit(x, y, z, Math.sin(a) * v, (2 + Math.random() * sp) * up, Math.cos(a) * v, .4 + Math.random() * .5, size * (.5 + Math.random()), r, g, b) }
  }
  private ring(x: number, z: number, r: number, hot: number) { const i = this.bi++ % 20; this.bo[0][i] = x; this.bo[1][i] = z; this.bo[2][i] = r; this.bo[3][i] = .3; this.bo[4][i] = hot }
  /** Something meets the glass at x, z: a flash that says how many bounces this ball has made, and the whole globe rocks with it. */
  private strikeGlass(x: number, z: number, r: number, count: number) {
    const i = this.gi++ % HITS, d = Math.hypot(x, z) || 1, y = Math.min(.5, (r - .75) / 6.3), h = Math.sqrt(1 - y * y), w = count ? 1 : .42
    this.glass.hit.value[i].set(x / d * h, y, z / d * h, w)
    const t = this.glass.tint.value[i]; if (count > 1) t.setRGB(1, .42, .22); else if (count) t.setRGB(1, .8, .28); else t.setRGB(.92, 1, 1)
    if (this.calm) return
    const k = Math.min(.24, r * (count ? .16 : .05)); this.rvx = Math.max(-.24, Math.min(.24, this.rvx + z / d * k)); this.rvz = Math.max(-.24, Math.min(.24, this.rvz - x / d * k))
  }
  /** Stretch (above 0) or squash a ball along a line, then let it wobble back. */
  private bend(b: number, x: number, z: number, k: number) { const d = Math.hypot(x, z) || 1; this.sqX[b] = x / d; this.sqZ[b] = z / d; this.sq[b] = k; this.sqT[b] = 0 }
  /** The thumb comes down: the elf digs in and the ball gives a little, in the same frame. */
  press(s: Sim) { this.bend(s.h, s.dirX, s.dirZ, -.16); this.spray(this.ex, .1, this.ez, 4, 2, .09, .95, .98, 1.1) }
  events(s: Sim) {
    for (let e = 0; e < s.evn; e++) {
      const x = s.evX[e], z = s.evZ[e], v = s.evV[e], i = s.evI[e]
      switch (s.evT[e]) {
        case EV.gulp: {
          this.pop[i] = 1.3; this.spray(x, .5, z, 5, 3, .12, .95, .98, 1.1)
          if (this.sn[i] < MS) { // remember where on the ball it stuck, in the ball's own frame
            const d = this.v.set(x - s.bx[i], (Math.random() - .35) * s.br[i], z - s.bz[i]).normalize().applyQuaternion(this.q.copy(this.bq[i]).invert()), k = this.sn[i]++, a = this.sd[i]
            a[k * 4] = d.x; a[k * 4 + 1] = d.y; a[k * 4 + 2] = d.z; a[k * 4 + 3] = Math.random() * 6; this.sk[i][k] = v
          }
          break
        }
        case EV.release: this.dive = 0; this.kickTo = this.calm ? 0 : Math.min(1, v * .5); this.bend(i, s.bvx[i], s.bvz[i], .22 + v * .1); this.ring(x, z, v * .8, 0); this.spray(x, .2, z, Math.round(8 + v * 14), 4 + v * 2, .14 + v * .05, .95, .98, 1.1); break
        case EV.knock: {
          const i = s.evI[e] & ~PAID
          this.spray(x, .8, z, 3, 4, .12, i === K.ginger ? .7 : .9, i === K.ginger ? .03 : .3, .06)
          if (i === K.snowman) { const q = this.hi++ % HEADS, a = Math.random() * 6.283; this.hd[0][q] = x; this.hd[1][q] = z; this.hd[2][q] = Math.sin(a) * 3.4; this.hd[3][q] = Math.cos(a) * 3.4; this.hd[4][q] = 3 } // the head carries on without him
          const q = this.si++ % SPL; this.spl[0][q] = x; this.spl[1][q] = z; this.spl[2][q] = .14 + Math.random() * .17; break
        }
        case EV.lit: this.spray(x, 1.1, z, 6, 4, .1, 1, .6, .1); break
        case EV.pud: this.ring(x, z, v, 1); this.punch(.5); this.spray(x, .7, z, 26, 11, .17, .3, .1, .05); this.spray(x, .9, z, 22, 9, .19, 1, .55, .1); this.spray(x, .9, z, 8, 7, .16, 1, .95, .85); break
        case EV.crate: this.spray(x, .6, z, 18, 7, .2, .08, .22, .5); this.spray(x, .6, z, 8, 6, .14, 1, .7, .2); this.punch(.15); break
        case EV.power: this.pop[s.h] = 1.6; this.ring(x, z, 1.1, 0); this.spray(x, .8, z, 16, 6, .15, 1, .8, .3); break
        case EV.singe: this.punch(.6); this.spray(x, 1, z, 26, 8, .22, .95, .98, 1.1); this.pop[s.h] = -1; break
        case EV.miss: this.spray(x, .5, z, 8, 3, .13, .95, .98, 1.1); break
        case EV.wriggle: this.pop[s.h] = 1; break
        case EV.jingle: this.ring(x, z, v, 1); this.punch(.2); this.spray(x, .8, z, 16, 8, .14, 1, .8, .15); break
        case EV.grab: this.treePop = 1; this.spray(x, 1, z, 6, 4, .12, 1, .8, .2); break
        case EV.lost: this.spray(x, 1, z, 14, 5, .18, 1, .2, .25); this.punch(.25); break
        case EV.back: this.ring(x, z, .8, 1); this.spray(x, 1, z, 12, 6, .14, 1, .85, .3); this.treePop = 1; break
        case EV.pop: this.ring(x, z, 2, 1); this.punch(.7); this.spray(x, 1, z, 34, 9, .22, 1, .5, .12); this.sn[s.h] = 0; break
        case EV.hurt: this.ring(x, z, 3, 1); this.punch(1); this.spray(x, 2.5, z, 60, 12, .3, 1, .7, .2); this.spray(x, 2, z, 20, 9, .3, .6, .05, .12); break
        case EV.stomp: this.ring(x, z, v, 1); this.punch(.7); this.spray(x, .3, z, 40, 10, .22, .95, .98, 1.1); break
        case EV.shake: this.shakeUp(); this.punch(.6); break
        case EV.split: this.spray(x, 1, z, 18, 8, .2, .95, .98, 1.1); if (i >= 0) { const q = v; this.sn[q] = Math.min(this.sn[i], s.bcargo[q]); this.sd[q].set(this.sd[i]); this.sk[q].set(this.sk[i]); this.bq[q].copy(this.bq[i]); this.shownR[q] = s.br[q]; this.lastX[q] = x; this.lastZ[q] = z; this.was[q] = B.thrown } break
        case EV.boom: this.ring(x, z, v, 1); this.punch(.25); this.spray(x, .6, z, 14, 8, .17, 1, .5, .1); break
        case EV.burst: this.ring(x, z, v, 0); this.punch(.15 + v * .14); this.spray(x, .8, z, Math.round(14 + v * 22), 5 + v * 2.2, .16 + v * .06, .95, .98, 1.12); this.spill(s, i); break
        case EV.bonk: this.punch(.45); this.spray(x, 1, z, 26, 6, .25, .95, .98, 1.1); this.pop[s.h] = -1; break
        case EV.clank: this.punch(.35); this.spray(x, 1.6, z, 12, 7, .15, 1, .75, .2); break
        case EV.bank: {
          if (i < 0) { this.treePop = Math.max(this.treePop, .6 + v * .4); this.spray(x, 1, z, 10, 5, .14, .95, .98, 1.1); break }
          this.strikeGlass(x, z, v, i); this.punch(i ? .1 * v : .02 * v); this.spray(x * .97, v * .8, z * .97, i ? 12 : 4, 5, .14, .95, .98, 1.1); if (i) this.spray(x * .96, v, z * .96, 5 + i * 5, 6, .11, 1, .8, .2)
          let q = -1, m = 4; for (let b = 0; b < N; b++) if (s.bs[b] === B.thrown) { const d = Math.hypot(s.bx[b] - x, s.bz[b] - z); if (d < m) { m = d; q = b } }
          if (q >= 0 && i) this.bend(q, x, z, -.3); break
        }
        case EV.splat: this.strikeGlass(x, z, v, 0); this.spray(x * .95, .6, z * .95, 22, 5, .17, .95, .98, 1.1); break
        case EV.caught: this.pop[s.h] = 2; this.ring(x, z, v + .5, 0); this.shownR[s.h] = v * .9; this.spray(x, 1, z, 14, 5, .13, 1, .85, .3); this.sn[s.h] = Math.min(MS, s.bcargo[s.h], this.sn[i]); this.sd[s.h].set(this.sd[i]); this.sk[s.h].set(this.sk[i]); this.bq[s.h].copy(this.bq[i]); break
        case EV.leak: this.spray(x, .5, z, 6, 3, .13, .95, .98, 1.1); break
      }
    }
  }
  /** Everything inside comes out. */
  private spill(s: Sim, b: number) { for (let k = 0; k < Math.min(24, this.sn[b]); k++) this.spray(s.bx[b], 1, s.bz[b], 1, 11, .17, .55, .25, .08, 1.2) }

  private person(pool: Pool, x: number, y: number, z: number, q: THREE.Quaternion, k: number, swing: number, legR: number, legG: number, legB: number, fl = 1, hot = 0) {
    if (hot) pool.put(x, y, z, q, k, k, k, 2, .75, .7); else pool.put(x, y, z, q, k, k, k, fl, fl, fl)
    for (let s = -1; s <= 1; s += 2) {
      const o = this.v.set(s * .16 * k, .36 * k, 0).applyQuaternion(q)
      this.legs.put(x + o.x, y + o.y, z + o.z, this.q3.setFromAxisAngle(RIGHT, swing * s).premultiply(q), k, k, k, legR * fl, legG * fl, legB * fl)
    }
  }
  /** Puddings, crates and what was in them. A lit pudding draws the circle it is about to clear. */
  private things(s: Sim) {
    const T = this.T
    for (let i = 0; i < s.pn; i++) {
      const st = s.ps[i]; if (st === P.gone) continue
      const x = s.px[i], z = s.pz[i], rise = Math.max(0, s.prise[i]), y = -rise * 1.3, lit = st === P.lit
      if (rise > 0) this.mound.put(x, 0, z, this.id, .8, .45, .8)
      if (st === P.item) { const k = s.pt[i] < 3 && Math.sin(T * 14) > .3 ? .8 : 1.15, w = s.pw[i] - 1, c = GLOW[w + 1]; this.item[w].put(x, .15 + Math.abs(Math.sin(T * 4 + i)) * .25, z, this.q.setFromAxisAngle(UP, T * 2.5), k); const p = .8 + Math.sin(T * 6) * .07; this.bow.put(x, .04, z, this.id, p, 1, p, c[0], c[1], c[2]); continue }
      if (s.pk[i]) { this.crate.put(x, y, z, this.q.setFromAxisAngle(UP, .4 + i), 1.05); this.shadow.put(x, .02, z, this.id, .8, 1, .7, .1, .15, .35); continue }
      const v = Math.hypot(s.pvx[i], s.pvz[i]), q = this.q; if (v > .15) q.setFromAxisAngle(this.v.set(s.pvz[i] / v, 0, -s.pvx[i] / v), Math.sin(T * 13) * Math.min(.5, v * .16)); else q.identity()
      const k = lit ? 1.1 + Math.sin(T * 60) * .12 : 1.08, f = lit ? 1.6 + Math.sin(T * 40) * .8 : 1; this.pud.put(x, y, z, q, k, k, k, f, f, f); this.shadow.put(x, .02, z, this.id, .72, 1, .62, .1, .15, .35)
      if (rise <= 0 && Math.random() < (lit ? .9 : .16)) this.bit(x + (Math.random() - .5) * .2, 1.25, z, (Math.random() - .5) * (lit ? 3 : .5), lit ? 4 : 2.6, 0, .35, lit ? .26 : .13, lit ? 1 : .25, lit ? .6 : .55, lit ? .1 : 1.3)
      const near = lit || this.warn >> i & 1; if (near) { const R = C.pud.blast * (lit ? 1 : .98 + Math.sin(T * 9) * .02); this.bow.put(x, .045, z, this.id, R, 1, R, 1, lit ? .15 : .45, .05) }
    }
  }
  private warn = 0 // puddings the next throw would set off, as bits
  /** Presents, tree, falling snow, slope marks, loose heads, the red circle. */
  private scenes(s: Sim, dt: number) {
    const T = this.T, p = this.treePop *= Math.exp(-dt * 7); this.tree.scale.set(1 + p * .08, 1 - p * .06, 1 + p * .08)
    for (let i = 0; i < Math.min(GIFTS, s.gifts); i++) { const a = i / s.st.gifts * 6.2832 + .5, r = 1.18 + (i % 2) * .18, k = .5 + (i % 3) * .07, c = GIFT[i % 4]; this.gift.put(Math.sin(a) * r, 0, Math.cos(a) * r, this.q.setFromAxisAngle(UP, a + i), k, k, k, c[0], c[1], c[2]) }
    const f = this.fl, j = this.jolt, w = .25 + j * 5
    for (let i = 0; i < this.flakes; i++) {
      const x = f[0][i], z = f[2][i]; f[0][i] += (z * .12 * w + Math.sin(T + i) * .15 + s.tx * .6) * dt; f[2][i] += (-x * .12 * w + Math.cos(T * .8 + i) * .15 + s.tz * .6) * dt; f[1][i] += (-f[3][i] * .8 + j * 6 * Math.sin(i)) * dt
      if (f[1][i] < 0 || f[1][i] > 6 || f[0][i] ** 2 + f[2][i] ** 2 > C.R * C.R - 7) { this.sprinkle(i); if (j < .1) f[1][i] = 4 + Math.random() }
      const k = .035 + f[3][i] * .022; this.flake.put(f[0][i], f[1][i], f[2][i], this.id, k)
    }
    const tl = Math.hypot(s.tx, s.tz), la = Math.atan2(s.tx, s.tz); if (s.st.tilt && tl > .2) for (let i = 0; i < 25; i++) { const x = (i % 5 - 2) * 2.4 + s.tx * ((T * 1.4) % 2.4 - 1.2), z = (Math.floor(i / 5) - 2) * 2.4 + s.tz * ((T * 1.4) % 2.4 - 1.2); if (x * x + z * z < (C.R - .8) ** 2) this.slope.put(x, .02, z, this.q.setFromAxisAngle(UP, la), .9 * tl, 1, .9 * tl, .05, .45, .6) }
    const d = this.hd; for (let i = 0; i < HEADS; i++) if (d[4][i] > 0) { d[4][i] -= dt; d[0][i] += d[2][i] * dt; d[1][i] += d[3][i] * dt; const m = Math.hypot(d[0][i], d[1][i]); if (m > C.R - .5) { d[2][i] *= -1; d[3][i] *= -1; d[0][i] *= (C.R - .6) / m; d[1][i] *= (C.R - .6) / m } const k = Math.min(1, d[4][i] * 3); this.head.put(d[0][i], .34, d[1][i], this.q.setFromAxisAngle(this.v.set(d[3][i], 0, -d[2][i]).normalize(), T * 9), k) }
    const on = s.reviewT > 0; this.zone.visible = this.review.visible = on; if (on) { const k = C.boss.zone; this.zone.position.set(s.rx, .05, s.rz); this.review.position.set(s.rx, .045, s.rz); this.zone.scale.setScalar(k); this.review.scale.setScalar(Math.max(.01, k * (1 - s.reviewT / C.boss.warn))) }
  }
  private mk!: Pool; private cs = new Set<number>()
  draw(s: Sim, a: number, dt: number, aim: boolean) {
    this.T += dt
    const T = this.T, L = (p: number, q: number) => p + (q - p) * a
    // snow
    { const f = s.snow, w = SNOW.w, px = this.snowPx; for (let i = w + 1; i < f.length - w - 1; i++) px[i] = (f[i] * 4 + (f[i - 1] + f[i + 1] + f[i - w] + f[i + w]) * 2 + f[i - w - 1] + f[i - w + 1] + f[i + w - 1] + f[i + w + 1]) * 15.9 }
    this.ground.ice.value = s.st.ice ?? 99; this.ground.time.value = T
    const busy = Math.min(1, s.chain / 60); this.level += (busy - this.level) * Math.min(1, dt * (busy > this.level ? 9 : 2)); this.glass.glow.value = this.level; { const g = .8 + this.level * 1.6 + (this.level > .1 ? Math.sin(T * 14) * .35 : Math.sin(T * 2) * .12); this.lights.color.setRGB(g, g, g) }
    for (let i = 0; i < HITS; i++) { const h = this.glass.hit.value[i]; h.w = Math.max(0, h.w - dt * 1.9) }
    this.snowTex.needsUpdate = true
    this.scenes(s, dt); this.things(s)
    // horde
    for (let i = 0; i < s.n; i++) {
      const x = L(s.epx[i], s.ex[i]), rise = Math.max(0, s.erise[i]), y = L(s.epy[i], s.ey[i]) - Math.min(2.4, rise * 2) * (s.ek[i] > K.sled ? 1.5 : 1), z = L(s.epz[i], s.ez[i]), k = s.ek[i], id = s.eid[i], fly = s.es[i] === S.fly, q = this.q; let hot = 0
      if (fly) q.setFromAxisAngle(this.v2.set(s.evz[i], .3, -s.evx[i]).normalize(), s.et[i] * 13 * (s.et[i] < .8 ? 1 : .8 / s.et[i]))
      else { const out = s.egift[i] ? 1 : -1; const m = Math.hypot(x, z) || 1; q.setFromAxisAngle(UP, (k === K.boss ? 0 : k === K.sled ? Math.atan2(x * out, z * out) : x * out / m * .75) + Math.sin(T * 5 + id) * .14); if (rise <= 0) q.premultiply(this.q3.setFromAxisAngle(RIGHT, -.26)) } // everyone leans back and only half turns, so the camera always sees a face
      if (rise > 0) { const m = s.size(k) * (1 + Math.sin(T * 30 + id) * .08) * 1.3; this.mound.put(x, 0, z, this.id, m, m * .5, m) }
      if (s.egift[i]) { const c = GIFT[id % 4], gy = k === K.brute ? 3.6 : k === K.sled ? 1.1 : 1.45, gs = .72; this.gift.put(x, y + gy + Math.abs(Math.sin(T * 12 + id)) * .12, z, q, gs, gs, gs, c[0], c[1], c[2]); const pu = 1 + Math.sin(T * 14) * .12; this.dot.put(x, .03, z, this.id, .62, 1, .62, 1, .1, .06); this.bow.put(x, .05, z, this.id, 1.02 * pu, 1, 1.02 * pu, 1, .12, .06); hot = 1 }
      const fade = fly && s.et[i] > 1.05 ? Math.max(.01, (1.25 - s.et[i]) * 5) : 1, stun = s.estun[i] > 0, sw = fly ? Math.sin(T * 40 + id) * 1.1 : stun ? 0 : Math.sin(T * 10 + id) * .65, hop = fly || stun ? 0 : Math.abs(Math.sin(T * 10 + id)) * .07
      if (k === K.ginger) this.person(this.ginger, x, y + hop, z, q, fade * (hot ? 1.12 : 1), sw, .66, .25, .06, 1, hot)
      else if (k === K.toy) { const f = s.es[i] === S.fuse ? 3 : 1 + Math.max(0, Math.sin(T * 9 + id)) * .5; this.person(this.toy, x, y + hop, z, q, fade, sw, .1, .1, .2, f) }
      else if (k === K.sled) { if (!fly && !stun) this.bit(x, .7, z - 1.4, 0, .5, -3, .25, .2, 1, .45, .1); this.sled.put(x, y, z, q, fade) }
      else if (k === K.bauble) this.person(this.bauble, x, y + hop, z, q, fade, sw, .5, .25, .05)
      else if (k === K.snowman) { this.man.put(x, y + hop * .6, z, q, fade); if (!fly) { const o = this.v.set(0, 1.78, 0).applyQuaternion(q); this.head.put(x + o.x, y + o.y + hop, z + o.z, q, fade) } }
      else { // a manager, and the regional one: he loses his hat, then each arm
        const big = k === K.boss ? 1.45 : .82, hp = k === K.boss ? s.ehp[i] : 9, st = stun ? Math.sin(T * 40) * .08 : Math.sin(T * 4 + id) * .05, f = stun ? 1.6 : 1; q.multiply(this.q2.setFromAxisAngle(this.v2.set(0, 0, 1), st)); const yy = y + Math.abs(st) + (k === K.boss && s.reviewT > 0 ? (1 - s.reviewT / C.boss.warn) * 1.6 : 0)
        if (hp <= 0) q.multiply(this.q2.setFromAxisAngle(RIGHT, Math.min(1.5, this.fell += dt * 4))); else if (k === K.boss) this.fell = 0 // timber
        this.person(this.brute, x, yy, z, q, fade * big, sw * .6, .03 * f, .03 * f, .05 * f, f)
        if (hp > 5) this.hat.put(x, yy, z, q, fade * big, fade * big, fade * big, f, f, f)
        if (hp > 1) this.arm.put(x, yy, z, q, fade * big, fade * big, fade * big, f, f, f)
        if (hp > 3) { this.q2.setFromAxisAngle(UP, Math.PI).premultiply(q); this.arm.put(x, yy, z, this.q2, fade * big, fade * big, fade * big, f, f, f) }
      }
      if (rise > .3) continue
      const sh = s.size(k) * 1.1 * fade; this.shadow.put(x, .02, z, this.id, sh, 1, sh * .8, .1, .15, .35)
    }
    // balls and everyone stuck to them
    for (let b = 0; b < N; b++) {
      const st = s.bs[b], m = this.balls[b], on = st === B.held || st === B.thrown
      if (st === B.held && this.was[b] !== B.held) { this.bq[b].identity(); this.sn[b] = 0; this.shownR[b] = .05; this.pop[b] = 0; this.sq[b] = 0; this.lastX[b] = s.bx[b]; this.lastZ[b] = s.bz[b] }
      this.was[b] = st; m.visible = on
      if (!on) continue
      const x = L(s.bpx[b], s.bx[b]), z = L(s.bpz[b], s.bz[b]), dx = x - this.lastX[b], dz = z - this.lastZ[b], d = Math.hypot(dx, dz), R0 = s.br[b]
      this.lastX[b] = x; this.lastZ[b] = z
      this.shownR[b] += (R0 - this.shownR[b]) * Math.min(1, dt * 16); this.pop[b] *= Math.exp(-dt * 11)
      const held = st === B.held, ripe = held ? s.ripe() : 0, tick = held && s.btoys[b] ? s.tickT / s.tickMax() : 0, full = held && (ripe > 1 || s.full()), R = this.shownR[b] * (1 + this.pop[b] * .09) + (full ? Math.sin(T * 34) * .045 : 0)
      if (d > 1e-5) this.bq[b].premultiply(this.q.setFromAxisAngle(this.v.set(dz / d, 0, -dx / d), Math.min(1.2, d / R0)))
      const v = Math.hypot(s.bvx[b], s.bvz[b]), y = R * .94 + (st === B.thrown ? Math.abs(Math.sin(s.bt[b] * 9)) * .18 : Math.abs(Math.sin(T * 7)) * .05 * (v > 1 ? R0 : 0))
      { // rolled, then squashed along the line it was thrown or hit
        const t = this.sqT[b] += dt, w = this.sq[b] * Math.exp(-t * 8) * Math.cos(t * 21), k = 1 + w, j = 1 / Math.sqrt(k), ax = this.sqX[b], az = this.sqZ[b], e = this.m4.elements
        e[0] = j + (k - j) * ax * ax; e[1] = 0; e[2] = (k - j) * ax * az; e[3] = 0; e[4] = 0; e[5] = j; e[6] = 0; e[7] = 0; e[8] = e[2]; e[9] = 0; e[10] = j + (k - j) * az * az; e[11] = 0; e[12] = x; e[13] = y; e[14] = z; e[15] = 1
        m.matrix.copy(this.m4).multiply(this.m5.compose(this.zero, this.bq[b], this.axis.setScalar(R))); m.matrixWorldNeedsUpdate = true
      }
      { const f = tick ? Math.max(0, Math.sin(T * (6 + tick * 26))) * (.15 + tick * .6) : full ? .2 + Math.sin(T * 12) * .1 : 0; this.mats[b].emissive.setRGB(f, f * .12, 0); const g = SKIN[s.bpow[b]]; this.mats[b].color.setRGB(g[0], g[1], g[2]) }
      if (s.bpow[b]) for (let k = 0; k < 3; k++) { const a = T * 3 + k * 2.094, o = R + .35, w = s.bpow[b] - 1; this.item[w].put(x + Math.sin(a) * o, y + .1, z + Math.cos(a) * o, this.q3.setFromAxisAngle(UP, a), .5) } // what's in it goes round it
      if (held && s.bcargo[b] && s.phase === 'play') for (let k = 0, n = 14; k < n; k++) { // how long they'll hold on: a ring that fills, then turns red
        const a = k / n * 6.2832, on2 = k / n < Math.max(ripe, tick), hot = Math.max(ripe, tick) > .8, o = R0 + .42, ds = on2 ? .13 : .07; this.dot.put(x + Math.sin(a) * o, .05, z - Math.cos(a) * o, this.id, ds, 1, ds, on2 ? 1 : .1, on2 ? hot ? .12 : .62 : .55, on2 ? .05 : .65)
      }
      this.shadow.put(x, .021, z, this.id, R * 1.05, 1, R * .85, .1, .15, .35)
      this.sn[b] = Math.min(this.sn[b], s.bcargo[b])
      for (let k = 0; k < this.sn[b]; k++) {
        const o = this.sd[b], n = this.v2.set(o[k * 4], o[k * 4 + 1], o[k * 4 + 2]).applyQuaternion(this.bq[b]), nx = n.x, ny = n.y, nz = n.z, kind = this.sk[b][k], heads = k % 3 === 0, out = R + (heads ? -.4 : .52), X = x + nx * out, Y = y + ny * out, Z = z + nz * out
        // two in three went in head first: only the legs are left to complain
        const q = this.q2.setFromUnitVectors(UP, heads ? n : n.negate()).multiply(this.q.setFromAxisAngle(UP, o[k * 4 + 3])), sw = Math.sin(T * 24 + k * 2) * .95
        if (kind === K.ginger) this.person(this.ginger, X, Y, Z, q, ONE, sw, .66, .25, .06)
        else if (kind === K.toy) this.person(this.toy, X, Y, Z, q, ONE, sw, .1, .1, .2, 1 + Math.max(0, Math.sin(T * 14 + k)) * 1.2)
        else if (kind === K.sled) this.sled.put(X, Y, Z, q, 1)
        else if (kind === K.bauble) this.person(this.bauble, X, Y, Z, q, ONE, sw, .5, .25, .05)
        else if (kind === K.snowman) this.head.put(x + nx * (R + .2), y + ny * (R + .2), z + nz * (R + .2), q, 1)
        else { this.person(this.brute, X, Y, Z, q, .6, sw, .03, .03, .05); this.hat.put(X, Y, Z, q, .6) }
      }
      // snow thrown up behind, flames if there's a sled aboard
      if (v > 2 && Math.random() < dt * (12 + v * R0 * 5)) this.bit(x - s.bvx[b] / v * R0 * .8 + (Math.random() - .5) * R0 * 1.4, .2, z - s.bvz[b] / v * R0 * .8, -s.bvx[b] * .15 + (Math.random() - .5) * 2, 1.5 + Math.random() * 3 * R0, -s.bvz[b] * .15, .5, .1 + R0 * .09, .95, .98, 1.1)
      if (st === B.thrown && (s.bsleds[b] || s.bpow[b] === 1)) for (let k = 0; k < 2; k++) this.bit(x - s.bvx[b] / v * R0, y, z - s.bvz[b] / v * R0, (Math.random() - .5) * 4, 2, (Math.random() - .5) * 4, .4, .4, 1, .4, .06)
    }
    // where it will go, curves and bounces included: the same rule the throw itself follows
    const h = s.h, r = s.br[h]; this.warn = 0
    if (aim && s.phase === 'play') {
      // orange up to the glass; gold after the first bounce, where everyone marked pays extra. A ball too small to bounce shows where it goes splat. The arrows end at the second bounce, but puddings are looked for all the way.
      const fan = s.bpow[h] === 2 ? 1 : 0, R = fan ? Math.max(C.ball.start, r * C.power.fanR) : r, small = R < C.bank.min, sp = s.launch(h), life = s.life(h, R), caught = s.bbank[h] > 0; this.cs.clear()
      for (let way = -fan; way <= fan; way++) {
        const o = this.mv, gap = way ? 1.5 : 1.05, wa = Math.atan2(s.wantX, s.wantZ) - way * C.power.fan; o.x = L(s.bpx[h], s.bx[h]); o.z = L(s.bpz[h], s.bz[h]); o.vx = Math.sin(wa) * sp; o.vz = Math.cos(wa) * sp
        let run = -(r + .35) + gap - (T * 3) % gap, px = o.x, pz = o.z, k = 0
        s.path(o, R, life, caught, this.cs, (used, hit, hard, seen) => {
          run += Math.hypot(o.x - px, o.z - pz); px = o.x; pz = o.z
          if (hit === 3) { if (seen < 2) this.bow.put(o.x, .06, o.z, this.id, .5, 1, .5, 1, 1, 1); return }
          if (hard) { if (seen > 1) return; const p = .5 + r * .2 + Math.sin(T * 8) * .05; this.bow.put(o.x, .06, o.z, this.id, p, 1, p, 1, .78, .1) }
          if (R >= C.pud.light) for (let i = 0; i < s.pn; i++) if (!s.pk[i] && s.ps[i] === P.there && Math.hypot(s.px[i] - o.x, s.pz[i] - o.z) < R + .5) this.warn |= 1 << i
          if (run >= gap) { run -= gap; if (seen > 1 || k++ >= 26) return; const gold = seen || caught, z = (small ? .6 : Math.min(1.1, .62 + r * .34)) * (1 - used / life * .35) * (way ? .7 : 1) * (gold ? 1.15 : 1); this.arrow.put(o.x, .07, o.z, this.q.setFromAxisAngle(UP, Math.atan2(o.vx, o.vz)), z, 1, z, 1, gold ? .66 : .26, gold ? .04 : .02) }
        })
      }
      for (let i = 0; i < s.n; i++) if (this.cs.has(s.eid[i])) this.mk.put(L(s.epx[i], s.ex[i]), s.size(s.ek[i]) * 1.5 + 1.35 + Math.sin(T * 8) * .06, L(s.epz[i], s.ez[i]), this.id, .2, .2, .2, 1, .62, .03)
      for (let again = 0; again < 4; again++) for (let i = 0; i < s.pn; i++) if (this.warn >> i & 1) for (let j = 0; j < s.pn; j++) if (!s.pk[j] && s.ps[j] === P.there && Math.hypot(s.px[i] - s.px[j], s.pz[i] - s.pz[j]) < C.pud.blast + .35) this.warn |= 1 << j // and the ones those would set off
    }
    // the elf
    this.dive += dt
    const back = r + .42, wx = L(s.bpx[h], s.bx[h]) - s.dirX * back, wz = L(s.bpz[h], s.bz[h]) - s.dirZ * back, f = 1 - Math.exp(-dt * 26)
    this.ex += (wx - this.ex) * f; this.ez += (wz - this.ez) * f
    const run = s.hold && s.phase === 'play', fall = this.dive < .32 ? Math.sin(this.dive / .32 * 3.14) : 0, lost = s.phase === 'lost'
    const eq = this.q2.setFromAxisAngle(UP, Math.atan2(s.dirX, s.dirZ)).multiply(this.q.setFromAxisAngle(RIGHT, lost ? 1.5 : fall * 1.3 + (run ? .22 + r * .12 : 0)))
    this.person(this.elf, this.ex, Math.abs(Math.sin(T * 15)) * (run ? .1 : 0) + fall * .25 + (lost ? .2 : 0), this.ez, eq, 1.05, run ? Math.sin(T * (15 + r * 5)) * 1.1 : fall, .5, .02, .04)
    this.shadow.put(this.ex, .02, this.ez, this.id, .42, 1, .34, .1, .15, .35)
    for (let i = 0; i < SPL; i++) { const k = this.spl[2][i]; if (k > .02) { this.spl[2][i] -= dt * .035; this.splat.put(this.spl[0][i], .012 + i * .0001, this.spl[1][i], this.id, k * 1.2, 1, k, .62, .05, .1) } }
    for (let i = 0; i < 20; i++) { const t = this.bo[3][i]; if (t <= 0) continue; this.bo[3][i] -= dt; const k = 1 - t / .3, R = this.bo[2][i] * (.45 + .6 * k), hot = this.bo[4][i]; this.boom.put(this.bo[0][i], .2, this.bo[1][i], this.id, R, R * .55 * (1.1 - k), R, 1, hot ? .3 + .5 * (1 - k) : .97, hot ? .05 : 1) }
    const p = this.p
    for (let i = this.pn - 1; i >= 0; i--) {
      p[6][i] -= dt
      if (p[6][i] <= 0) { const l = --this.pn; for (let k = 0; k < 12; k++) p[k][i] = p[k][l]; continue }
      p[4][i] -= 15 * dt; p[0][i] += p[3][i] * dt; p[1][i] = Math.max(.06, p[1][i] + p[4][i] * dt); p[2][i] += p[5][i] * dt
      const k = p[8][i] * Math.min(1, p[6][i] / p[7][i] * 1.7); this.bits.put(p[0][i], p[1][i], p[2][i], this.q.setFromAxisAngle(RIGHT, T * 7 + i), k, k, k, p[9][i], p[10][i], p[11][i])
    }
    for (let i = 0; i < this.pools.length; i++) this.pools[i].done()
    // camera: leans in while you roll something heavy, kicks back when you let go
    this.kickTo *= Math.exp(-dt * 5); this.kick += (this.kickTo - this.kick) * (1 - Math.exp(-dt * 14)); this.shake = Math.max(0, this.shake - dt * 2);
    { const st = Math.min(.03, dt); this.nvx += (-this.nx * 190 - this.nvx * 17) * st; this.nvy += (-this.ny * 190 - this.nvy * 17) * st; this.nx += this.nvx * st; this.ny += this.nvy * st }
    // the slope, and the opening shake
    this.jolt = Math.max(0, this.jolt - dt * 1.1); { const st = Math.min(.03, dt); this.rvx += (-this.rx * 260 - this.rvx * 9) * st; this.rvz += (-this.rz * 260 - this.rvz * 9) * st; this.rx += this.rvx * st; this.rz += this.rvz * st } const j = this.jolt * this.jolt, tl = Math.hypot(s.tx, s.tz); this.globe.quaternion.setFromAxisAngle(this.v.set(s.tz, 0, -s.tx).normalize(), tl > .01 ? tl * .13 : 0).multiply(this.q.setFromAxisAngle(this.v2.set(.3, 0, 1).normalize(), Math.sin(T * 13) * j * .05)); this.globe.quaternion.multiply(this.q.setFromAxisAngle(this.v2.set(1, 0, 0), this.rx)).multiply(this.q.setFromAxisAngle(this.v2.set(0, 0, 1), this.rz)); this.globe.position.set(Math.sin(T * 11) * j * .12, 0, 0)
    this.place(this.dist * (1 + this.kick * .018))
    this.cam.setViewOffset(this.w, this.h, this.nx, -this.lift + this.ny, this.w, this.h)
    this.cam.updateMatrixWorld(); this.renderer.render(this.scene, this.cam)
  }
}
