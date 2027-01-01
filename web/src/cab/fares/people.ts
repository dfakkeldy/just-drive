/**
 * A passenger: a small figure without a face, like the other people of the game. One mesh and one draw. The joints turn
 * on the processor and only while somebody moves, so every world shader works on it without a change.
 * The figure stands on y = 0 and looks along -z, as the cars do.
 */
import * as THREE from 'three';
import { Mesher, type RGB } from '../../yard-kit';
import type { Bag, Passenger } from './calls';

const rgb = (hex: number): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const COATS = [0xd8a02c, 0x2c7f86, 0xb5402f, 0x3f5d8c, 0x6f8f4a, 0xd9d2c0, 0x8a4f7d, 0xe0703a].map(rgb);
const LEGS = [0x2b3442, 0x4a4038, 0x23272b, 0x5b6470].map(rgb), SKIN = [0xe3b594, 0xc98f6b, 0x8d5a3c, 0xf0c9ae].map(rgb), HAIR = [0x3a2a1e, 0x8a5a2b, 0xb9b4aa, 0x1b1a1c, 0xa33f22].map(rgb);
const SHOE = rgb(0x1d1f22), PAPER = rgb(0xc2a071), GREEN = rgb(0x4f8a3c), CASE = rgb(0x26211f), BOX = rgb(0xb07f4c), TAPE = rgb(0xe3cf9f);

/** The joints. Each part turns about its own pivot, and a shin follows its thigh. */
const PIVOTS = { body: [0, .86, 0], head: [0, 1.47, 0], armL: [-.205, 1.37, 0], armR: [.205, 1.37, 0], legL: [-.088, .86, 0], legR: [.088, .86, 0], shinL: [-.088, .46, 0], shinR: [.088, .46, 0] } as const;
type Joint = keyof typeof PIVOTS;
const JOINTS = Object.keys(PIVOTS) as Joint[], PARENT: Partial<Record<Joint, Joint>> = { head: 'body', armL: 'body', armR: 'body', shinL: 'legL', shinR: 'legR' };

/** A round body from a list of [height, width, depth, across, along], bottom to top. */
function turned(m: Mesher, rings: readonly (readonly [number, number, number, number?, number?])[], k: RGB, seg: number, lid = true): void {
  const at = (i: number, a: number) => { const [y, w, d, x = 0, z = 0] = rings[i]; return [x + Math.cos(a) * w, y, z + Math.sin(a) * d]; };
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) {
    const a = j / seg * Math.PI * 2, b = (j + 1) / seg * Math.PI * 2;
    m.quad([at(i, b), at(i, a), at(i + 1, a), at(i + 1, b)], k);
  }
  if (lid) { const t = rings.length - 1, [y, , , x = 0, z = 0] = rings[t]; for (let j = 0; j < seg; j++) { const a = at(t, j / seg * Math.PI * 2), b = at(t, (j + 1) / seg * Math.PI * 2); m.tri(x, y, z, b[0], b[1], b[2], a[0], a[1], a[2], k); } }
}

export type Pose = 'stand' | 'walk' | 'sit';
export class Figure {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh;
  private readonly rest: Float32Array; private readonly normals: Float32Array;
  private readonly parts: { joint: Joint; from: number; to: number }[] = [];
  private readonly turn: Record<Joint, THREE.Matrix4> = Object.fromEntries(JOINTS.map(j => [j, new THREE.Matrix4()])) as Record<Joint, THREE.Matrix4>;
  private readonly tall: number;
  private shown = '';
  constructor(who: Passenger, low: boolean, cloth: THREE.Material) {
    const n = who.look, pick = <T>(list: readonly T[], by: number): T => list[Math.floor(n / by) % list.length], seg = low ? 7 : 11;
    const coat = pick(COATS, 1), legs = pick(LEGS, 3), skin = pick(SKIN, 7), hair = pick(HAIR, 11), hat = Math.floor(n / 13) % 3, long = Math.floor(n / 17) % 2 === 0, scarf = pick(COATS, 19);
    this.tall = .93 + n % 10 * .014;
    const m = new Mesher(), part = (joint: Joint, build: () => void) => { const from = m.pos.length / 3; build(); this.parts.push({ joint, from, to: m.pos.length / 3 }); };
    part('body', () => {
      turned(m, [[long ? .66 : .8, .175, .135], [.9, .168, .128], [1.04, .155, .112], [1.24, .186, .124], [1.37, .19, .115], [1.43, .12, .085]], coat, seg);
      turned(m, [[1.4, .085, .08], [1.47, .078, .075]], scarf, seg);
      m.box(0, 1.1, -.121, .014, .5, .012, [coat[0] * .5, coat[1] * .5, coat[2] * .5]);   // a zip
      this.bag(m, who.bag);
    });
    part('head', () => {
      turned(m, [[1.45, .046, .046], [1.5, .05, .05]], skin, seg, false);
      turned(m, [[1.49, .05, .055], [1.52, .077, .084], [1.58, .088, .1], [1.645, .084, .097], [1.69, .055, .066], [1.705, .012, .014]], skin, seg);
      turned(m, [[1.535, .07, .05, 0, .058], [1.6, .096, .09, 0, .026], [1.665, .093, .101, 0, .012], [1.71, .06, .07, 0, .01], [1.727, .012, .014, 0, .01]], hair, seg);
      if (hat === 0) { turned(m, [[1.632, .104, .116], [1.67, .104, .116], [1.73, .08, .09], [1.762, .02, .022]], scarf, seg); turned(m, [[1.755, .024, .024], [1.785, .03, .03], [1.81, .012, .012]], [.9, .88, .82], 6); }
      else if (hat === 1) { turned(m, [[1.652, .1, .113], [1.71, .085, .095], [1.738, .03, .034]], legs, seg); m.box(0, 1.657, -.135, .15, .012, .1, legs, false); }
    });
    for (const s of [-1, 1] as const) {
      part(s < 0 ? 'armL' : 'armR', () => { turned(m, [[.92, .038, .038, s * .225, 0], [1.1, .043, .043, s * .222, 0], [1.3, .054, .054, s * .212, 0], [1.395, .042, .046, s * .196, 0]], coat, Math.max(6, seg - 3)); turned(m, [[.83, .02, .03, s * .226, 0], [.88, .034, .038, s * .226, 0], [.925, .03, .032, s * .225, 0]], skin, 6); });
      part(s < 0 ? 'legL' : 'legR', () => turned(m, [[.44, .056, .06, s * .088, 0], [.68, .07, .076, s * .088, 0], [.87, .084, .1, s * .086, 0]], legs, Math.max(6, seg - 3)));
      part(s < 0 ? 'shinL' : 'shinR', () => { turned(m, [[.06, .045, .05, s * .088, .004], [.28, .054, .06, s * .088, .004], [.47, .057, .061, s * .088, 0]], legs, Math.max(6, seg - 3)); m.box(s * .088, .04, -.035, .088, .08, .235, SHOE, false); });
    }
    const geometry = m.geometry();
    this.rest = Float32Array.from(geometry.getAttribute('position').array); this.normals = Float32Array.from(geometry.getAttribute('normal').array);
    this.mesh = new THREE.Mesh(geometry, cloth);
    this.mesh.name = 'Passenger'; this.mesh.castShadow = !low; this.root.add(this.mesh); this.root.scale.setScalar(this.tall);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.3);
    this.pose('stand', 0);
  }
  private bag(m: Mesher, bag: Bag): void {
    if (bag === 'backpack') { turned(m, [[1.0, .12, .06, 0, .16], [1.1, .135, .075, 0, .17], [1.32, .125, .07, 0, .165], [1.38, .07, .04, 0, .15]], [.16, .22, .34], 8); m.box(0, 1.15, .247, .13, .12, .02, [.72, .5, .15]); }
    else if (bag === 'guitar') { m.at(0, 1.02, .175, 0, 0, .2); turned(m, [[-.34, .05, .05], [-.3, .15, .055], [-.12, .165, .058], [.02, .115, .055], [.14, .13, .055], [.24, .06, .05], [.62, .042, .042], [.74, .05, .045]], CASE, 8); m.at(0, 0, 0); }
    else if (bag === 'groceries') { m.at(.0, 1.04, -.235, .1); m.box(0, 0, 0, .25, .32, .17, PAPER, false); turned(m, [[.14, .05, .05, -.05, 0], [.24, .075, .06, -.05, 0], [.3, .03, .03, -.05, 0]], GREEN, 6); m.cyl(.07, .2, 0, .022, .2, [.8, .6, .34], 'y', 6); m.at(0, 0, 0); }
    else if (bag === 'parcel') { m.box(0, 1.02, -.24, .32, .22, .22, BOX, false); m.box(0, 1.02, -.24, .05, .225, .225, TAPE, false); }
    this.carries = bag === 'groceries' || bag === 'parcel';
  }
  private carries = false;

  private set(j: Joint, x: number, y = 0, z = 0): void {
    const [a, b, c] = PIVOTS[j], own = this.turn[j].makeRotationFromEuler(E.set(x, y, z));
    own.premultiply(M.makeTranslation(a, b, c)).multiply(M.makeTranslation(-a, -b, -c));
    const up = PARENT[j]; if (up) own.premultiply(this.turn[up]);
  }
  /** `t`: seconds for standing, metres for walking. `wave` 0 to 1 lifts the right arm. */
  pose(pose: Pose, t: number, wave = 0): void {
    const key = `${pose}${Math.round(t * 40)}|${Math.round(wave * 20)}`;
    if (key === this.shown) return;
    this.shown = key;
    const s = Math.sin(t * 4.4), step = pose === 'walk' ? .52 : 0, hold = this.carries ? 1 : 0;
    if (pose === 'sit') {
      this.set('body', -.1); this.set('head', .1, Math.sin(t * .35) * .5);
      for (const j of ['legL', 'legR'] as const) this.set(j, 1.5); for (const j of ['shinL', 'shinR'] as const) this.set(j, -1.35);
      this.set('armL', .75, 0, .12); this.set('armR', .75, 0, -.12);
    } else {
      this.set('body', pose === 'walk' ? -.05 : 0, pose === 'walk' ? s * .05 : 0, pose === 'stand' ? Math.sin(t * .7) * .018 : 0);
      this.set('head', 0, pose === 'stand' ? Math.sin(t * .45) * .45 * (1 - wave) : 0);
      this.set('legL', s * step); this.set('legR', -s * step); this.set('shinL', -Math.max(0, -Math.cos(t * 4.4)) * step * 1.3); this.set('shinR', -Math.max(0, Math.cos(t * 4.4)) * step * 1.3);
      this.set('armL', hold ? 1 : -s * step * .8, 0, hold ? .18 : -.05);
      const up = hold ? 0 : wave;
      this.set('armR', hold ? 1 : s * step * .8 * (1 - up) + up * 2.75, 0, hold ? -.18 : .05 + up * (.18 + Math.sin(t * 9) * .22));
    }
    const g = this.mesh.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute, nor = g.getAttribute('normal') as THREE.BufferAttribute, P = pos.array, N = nor.array, { rest, normals } = this;
    for (const { joint, from, to } of this.parts) {
      const e = this.turn[joint].elements;
      for (let i = from * 3; i < to * 3; i += 3) {
        const x = rest[i], y = rest[i + 1], z = rest[i + 2], u = normals[i], v = normals[i + 1], w = normals[i + 2];
        P[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        N[i] = e[0] * u + e[4] * v + e[8] * w; N[i + 1] = e[1] * u + e[5] * v + e[9] * w; N[i + 2] = e[2] * u + e[6] * v + e[10] * w;
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
  /** The hips over the seat: this far below the figure's own hip height, metres. */
  get hip(): number { return .86 * this.tall; }
  dispose(): void { this.root.removeFromParent(); this.mesh.geometry.dispose(); }
}
const M = new THREE.Matrix4(), E = new THREE.Euler();
