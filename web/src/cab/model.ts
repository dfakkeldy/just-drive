import * as THREE from 'three';
import { Mesher, type RGB } from '../yard-kit';
import type { Rig } from '../vehicle-spec';
import { artTag } from '../art-tags';
import { reflectSky } from '../vehicle-reflections';
import type { EngineProfile } from '../engine-sound-rules';
import { CAB_SPEC } from './spec';
export { CAB_SPEC } from './spec';

/**
 * The self-driving cab: one tall rounded room on wheels, with glass from hip to roof. Front and back have the same
 * shape. A light line runs round its middle, and a small lighthouse lantern stands on the roof. Both show who drives:
 * sea green for the cab, amber for the player, white at a stop. An invented car: no badge and no maker.
 */
export type CabLight = 'self' | 'player' | 'rest';
export interface CabRig extends Rig {
  setLight(light: CabLight): void;
  /** The wide door on the right, 0 shut to 1 open. It slides back along the cab. */
  setDoor(open: number): void;
  /** Where a passenger sits: the front seat on the right, a point on the cushion. */
  readonly seat: readonly [number, number, number];
  /** True: the view from inside is from the middle of the bench, past the front seats, for a ride without driving. */
  sitBack(back: boolean): void;
  /** The light in the cabin after dark, 0 off to 1. */
  readonly cabin: THREE.IUniform<number>;
  /** The screen on the shelf, drawn by the trip (screen.ts). */
  readonly screen: THREE.CanvasTexture;
}

/** Light from the cabin: the colours of a material also shine by themselves, by `amount`. No lamp of its own, so no shader is built again. */
export function cabinLight(material: THREE.Material, amount: THREE.IUniform<number>): void {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer); shader.uniforms.cabinLight = amount;
    shader.fragmentShader = 'uniform float cabinLight;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * vec3(1.0, .86, .66) * cabinLight;');
  };
  material.customProgramCacheKey = () => key + '|cabin';
}

/** An electric motor: one gear, a soft whine that rises with speed, and mostly tyres. */
export const CAB_ENGINE: EngineProfile = {
  idle: 90, redline: 5200, pulses: 4, gears: [40], wave: 'sine', level: .07, bright: 1.5, upper: .12, ceiling: 900, rasp: 3, tyres: .9, flare: .3,
};

const LIGHTS: Record<CabLight, number> = { self: 0x2fe0c0, player: 0xffa53a, rest: 0xf4f1e4 };
const oak: RGB = [.36, .22, .12], cloth: RGB = [.075, .17, .19], seam: RGB = [.72, .66, .52], dark: RGB = [.022, .026, .03], steel: RGB = [.34, .36, .37], rubber: RGB = [.02, .021, .023];
const { wheelbase, track, wheelRadius: R, halfWidth: W, halfLength: L } = CAB_SPEC;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Height of the roof line and half width of the body at a place along the car. */
const roof = (z: number) => .6 + 1.2 * (1 - Math.abs(z / (L + .015)) ** 3.1) ** .46;
const plan = (z: number) => W * (1 - Math.abs(z / (L + .05)) ** 5.5) ** .36;
const BELT = .9, ROWS = 17;
/** The door on the right: half its length, and its rows from the sill to the shoulder. */
const DOOR = .66, DOOR_ROWS = 11;
/** One side of a cross section, from the sill up and over to the middle of the roof. */
function section(z: number): [number, number][] {
  const w = plan(z), top = roof(z), belt = Math.min(BELT, .34 + (top - .34) * .62);
  const arch = Math.abs(Math.abs(z) - wheelbase / 2), open = .45, lip = arch < open ? R + Math.sqrt(open * open - arch * arch) : 0, sill = Math.max(.2, lip);
  const row: [number, number][] = [[w * .93, sill], [w * .985, Math.max(.33, sill + .004)], [w, Math.max(.55, sill + .008)], [w * .995, Math.max(belt - .07, sill + .012)], [w * .98, Math.max(belt, sill + .016)]];
  for (let i = 1; i <= ROWS - 5; i++) {
    const a = i / (ROWS - 5) * Math.PI / 2;
    // A rounded square: upright glass, then a quick turn into the roof.
    row.push([w * .98 * Math.cos(a) ** .58, belt + (top - belt) * Math.sin(a) ** .8]);
  }
  row[row.length - 1][0] = 0;
  return row;
}

/** Three skins with one set of points, so the light runs smoothly from paint to glass. */
function skins(low: boolean) {
  const cuts = new Set<number>([-L, L]);
  const n = low ? 26 : 44;
  for (let i = 1; i < n; i++) cuts.add(-L * Math.cos(Math.PI * i / n));
  for (const s of [-1, 1]) for (const d of [-.45, -.43, -.36, -.24, -.12, 0, .12, .24, .36, .43, .45]) cuts.add(s * wheelbase / 2 + d);
  for (const z of [-.06, .06]) cuts.add(z);
  for (const z of cuts) if (Math.abs(Math.abs(z) - DOOR) < .013) cuts.delete(z);
  cuts.add(-DOOR); cuts.add(DOOR);
  const zs = [...cuts].sort((a, b) => a - b).filter((z, i, all) => !i || z - all[i - 1] > .012), pos: number[] = [], around = ROWS * 2 - 1;
  for (const z of zs) {
    const half = section(z);
    for (let j = 0; j < around; j++) { const right = j < ROWS, [x, y] = half[right ? j : around - 1 - j]; pos.push(right ? x : -x, y, z); }
  }
  const paint: number[] = [], glass: number[] = [], skirt: number[] = [], doors = new Map<number[], number[]>([[paint, []], [glass, []], [skirt, []]]);
  for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j + 1 < around; j++) {
    const a = i * around + j, b = a + around, row = j < ROWS - 1 ? j : around - 2 - j, mid = (zs[i] + zs[i + 1]) / 2;
    // Glass from the belt to the shoulder, over the whole front and back, and a slot in the roof over each seat row.
    const pillar = Math.abs(mid) < .06, over = row >= 11, sky = over && (Math.abs(mid) > .92 || Math.abs(Math.abs(mid) - .48) < .3 && row >= 13);
    const skin = row >= 4 && !pillar && (!over || sky) && Math.abs(mid) < L - .05 ? glass : row < 2 ? skirt : paint;
    (j < ROWS - 1 && Math.abs(mid) < DOOR && row < DOOR_ROWS ? doors.get(skin)! : skin).push(a, b, b + 1, a, b + 1, a + 1);
  }
  // Close the flat ends of the nose and the tail.
  for (const i of [0, zs.length - 1]) {
    const a = i * around, hub = pos.length / 3;
    pos.push(0, .6, zs[i] + Math.sign(zs[i]) * .035);
    for (let j = 0; j < around; j++) { const q = a + j, n = a + (j + 1) % around, low = j < 2 || j > around - 4; (low ? skirt : paint).push(...(i ? [hub, n, q] : [hub, q, n])); }
  }
  // The door comes last in each skin, so an open door only draws a shorter part of it.
  const geometry = (skin: number[]) => { const g = new THREE.BufferGeometry(), door = doors.get(skin)!; g.setAttribute('position', position); g.setAttribute('normal', normal); g.setIndex([...skin, ...door]); g.computeBoundingSphere(); g.userData.door = door.length; return g; };
  const whole = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(pos, 3);
  whole.setAttribute('position', position); whole.setIndex([...paint, ...glass, ...skirt, ...[...doors.values()].flat()]); whole.computeVertexNormals();
  const normal = whole.getAttribute('normal');
  return { paint: geometry(paint), glass: geometry(glass), skirt: geometry(skirt) };
}

/** A thin ribbon just outside the body: the light line all the way round, or the lamps at one end of it. */
function ribbon(y: number, tall: number, low: boolean, off = .014, part: (x: number, z: number) => boolean = () => true): THREE.BufferGeometry {
  const ring: [number, number][] = [], n = low ? 40 : 72;
  for (let i = 0; i < n; i++) { const a = Math.PI * 2 * i / n, z = -(L + .012) * Math.cos(a) * .999; ring.push([Math.sign(Math.sin(a)) * (plan(clamp(z, -L, L)) * .997 + off), z + Math.sign(z) * (Math.abs(z) > L - .02 ? off : 0)]); }
  // A point right at each end of the door, so the light line can open with it.
  for (const z of [-DOOR, DOOR]) { let k = 0; ring.forEach((q, i) => { if (q[0] > 0 && Math.abs(q[1] - z) < Math.abs(ring[k][1] - z) || ring[k][0] <= 0) k = i; }); ring[k] = [plan(z) * .997 + off, z]; }
  const pos: number[] = [], index: number[] = [], door: number[] = [];
  ring.forEach(([x, z]) => pos.push(x, y, z, x, y + tall, z));
  for (let i = 0; i < n; i++) { const a = i * 2, b = (i + 1) % n * 2, [x, z] = ring[i], [u, v] = ring[(i + 1) % n]; if (part((x + u) / 2, (z + v) / 2)) (x > 0 && Math.abs((z + v) / 2) < DOOR ? door : index).push(a, b, b + 1, a, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex([...index, ...door]); g.userData.door = door.length; g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

export function buildCab(low: boolean): CabRig {
  const root = new THREE.Group(), body = new THREE.Group(), driverEye = new THREE.Object3D();
  root.name = 'Lantern cab'; root.rotation.order = 'YXZ'; root.add(body);
  // High and well forward: the shelf and the nose stay out of the view of the road.
  driverEye.position.set(-.3, 1.36, -.5); body.add(driverEye);
  const shell = skins(low);
  const paint = new THREE.MeshStandardMaterial({ color: 0xf3efe2, metalness: .05, roughness: .36, side: THREE.DoubleSide });
  artTag(paint, 'car');
  const lower = new THREE.MeshStandardMaterial({ color: 0x0f4a50, metalness: .15, roughness: .42, side: THREE.DoubleSide });
  const glazing = new THREE.MeshStandardMaterial({ color: 0x9fc4c8, metalness: .1, roughness: .08, transparent: true, opacity: .13, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  reflectSky(paint, lower, glazing);
  const glass = new THREE.Mesh(shell.glass, glazing);
  glass.name = 'Cab glass'; glass.renderOrder = 2;
  const coat = new THREE.Mesh(shell.paint, paint), sill = new THREE.Mesh(shell.skirt, lower);
  body.add(coat, sill, glass);

  const inside = new Mesher(), glow = new Mesher();
  // Floor, and a low oak shelf that follows the nose.
  inside.box(0, .3, 0, 1.5, .05, 3.3, dark, false);
  for (const end of [-1, 1]) inside.box(0, .52, end * (L - .32), 1.05, .34, .18, dark, false);
  inside.box(0, .735, -1.62, 1.28, .035, .36, oak); inside.box(0, .7, -1.47, 1.3, .07, .05, seam, false);
  // Two lounge seats in front and a wide bench behind, all facing the road, with a clear floor to step in.
  const seat = (x: number, z: number, wide: number) => {
    inside.at(x, 0, z); inside.box(0, .5, 0, wide, .15, .5, cloth); inside.box(0, .41, .02, wide * .8, .1, .36, dark, false);
    inside.at(x, .84, z + .29, 0, .16); inside.box(0, 0, 0, wide, .62, .12, cloth); inside.box(0, .2, -.065, wide * .8, .02, .01, seam, false);
    inside.at(x, 1.24, z + .36, 0, .1); inside.box(0, 0, 0, Math.min(.3, wide * .5), .17, .09, cloth);
    inside.at(0, 0, 0);
  };
  /** What moves with a door: the arm rest of the front seat, the grab rail and the handle. */
  const onDoor = (s: number) => {
    inside.box(s * .8, .68, -.1, .07, .05, .7, oak);
    inside.box(s * (W - .035), .72, .2, .03, .03, .5, steel, false);
    inside.box(s * (W + .008), .68, .5, .012, .03, .16, steel);
  };
  onDoor(-1);
  for (const s of [-1, 1]) {
    seat(s * .39, -.2, .54);
    inside.box(s * .8, .68, 1, .07, .05, .6, oak);            // arm rests
    // A tall step light and a door seam, so a side reads as one wide door.
    for (const z of [-.66, .66]) inside.box(s * (W + .002), .6, z, .008, .58, .014, dark, false);
    // A dark liner round each wheel, open to the road.
    for (const end of [-1, 1]) for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 8, b = a + Math.PI / 8, q = (t: number, x: number) => [s * x, R + .455 * Math.sin(t), end * wheelbase / 2 - .455 * Math.cos(t)];
      inside.quad([q(a, W - .03), q(b, W - .03), q(b, .56), q(a, .56)], dark);
      inside.tri(s * .56, R - .1, end * wheelbase / 2, ...q(a, .56) as [number, number, number], ...q(b, .56) as [number, number, number], dark);
    }
  }
  seat(0, .98, 1.34);
  inside.box(0, .66, .3, .2, .03, .34, oak); inside.box(0, .5, .3, .05, .3, .05, steel, false);   // a small table
  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .08, roughness: .7, side: THREE.DoubleSide }), cabin = { value: 0 }, covers = trim.clone();
  cabinLight(trim, cabin);   // the wheel covers are outside, so they keep the plain one
  // Slim head lamps under the light line at the front corners, and one red bar across the back.
  const lens = ribbon(.655, .06, false, .012, (x, z) => z < -L + .3 && Math.abs(x) > .3), tail = ribbon(.655, .06, false, .012, (x, z) => z > L - .22);
  const white = new THREE.MeshStandardMaterial({ color: 0xe6e8e2, metalness: .1, roughness: .25, side: THREE.DoubleSide });
  white.name = 'Head lamp';   // night.ts aims the beams from these and lights them after dark
  const red = new THREE.Mesh(tail, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0xb40c08, emissive: 0xff1a08, emissiveIntensity: .5 }));
  body.add(new THREE.Mesh(lens, white), red);

  // The roof lantern, like a harbour light: a gallery, a lit room and a red cap.
  const crown = roof(0);
  inside.cyl(0, crown + .012, .0, .2, .03, [.5, .48, .42], 'y', low ? 12 : 20);
  inside.cyl(0, crown + .158, .0, .135, .03, [.52, .05, .035], 'y', low ? 12 : 20); inside.cyl(0, crown + .186, .0, .06, .03, [.52, .05, .035], 'y', 10);
  for (let i = 0; i < 6; i++) inside.box(.112 * Math.cos(i * Math.PI / 3), crown + .085, .112 * Math.sin(i * Math.PI / 3), .012, .12, .012, dark, false);
  glow.cyl(0, crown + .085, 0, .1, .115, [1, 1, 1], 'y', low ? 12 : 20);
  const light = new THREE.MeshStandardMaterial({ color: 0x20302e, emissive: LIGHTS.player, emissiveIntensity: 1.5, side: THREE.DoubleSide });
  light.name = 'Cab light';
  const fixed = inside.pos.length / 3;
  onDoor(1);
  const fittings = inside.geometry(); fittings.userData.door = inside.pos.length / 3 - fixed;
  const room = new THREE.Mesh(fittings, trim), line = new THREE.Mesh(ribbon(.755, .03, low), light);
  body.add(room, line, new THREE.Mesh(glow.geometry(), light));

  // The open door: the last part of each skin, drawn by itself. Its meshes exist only after the first stop.
  const split = [coat, sill, glass, room, line], size = (g: THREE.BufferGeometry) => g.index?.count ?? g.getAttribute('position').count;
  let door: THREE.Group | null = null, wide = 0;
  const setDoor = (open: number) => {
    if (open === wide && (!door || door.visible === open > 0)) return;   // a replay puts the visible parts back by itself
    wide = open;
    if (!door && open > 0) {
      door = new THREE.Group(); door.name = 'Cab door'; body.add(door);
      for (const mesh of split) {
        const g = new THREE.BufferGeometry(), n = mesh.geometry.userData.door as number;
        for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) g.setAttribute(name, attribute);
        g.setIndex(mesh.geometry.index); g.setDrawRange(size(mesh.geometry) - n, n); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(W, 1, 0), 1.2);
        const part = new THREE.Mesh(g, mesh.material); part.renderOrder = mesh.renderOrder; part.castShadow = mesh.castShadow; door.add(part);
      }
    }
    if (!door) return;
    door.visible = open > 0;
    for (const mesh of split) mesh.geometry.setDrawRange(0, open > 0 ? size(mesh.geometry) - (mesh.geometry.userData.door as number) : Infinity);
    const t = open * open * (3 - 2 * open);
    door.position.set(Math.min(1, open * 5) * .075, 0, t * 1.24);
  };

  // The screen stands at the back of the shelf, below the view of the road.
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 160;
  const screen = new THREE.CanvasTexture(canvas); screen.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(.72, .225), new THREE.MeshBasicMaterial({ map: screen, toneMapped: false }));
  face.name = 'Cab screen'; face.position.set(-.06, .875, -1.5); face.rotation.x = -.42; body.add(face);

  // A small yoke for a player who drives. It folds down into the shelf when the cab takes over.
  const grips = new Mesher();
  grips.cyl(0, -.12, .05, .022, .26, steel, 'y', 8); grips.box(0, .02, .02, .3, .035, .035, dark);
  for (const s of [-1, 1]) grips.box(s * .15, .05, .02, .035, .13, .04, cloth);
  const yoke = new THREE.Group(); yoke.name = 'Cab yoke'; yoke.position.set(-.3, .86, -1.24);
  yoke.add(new THREE.Mesh(grips.geometry(), trim)); body.add(yoke);

  // Closed wheel covers with one slot, so a turning wheel shows.
  const rim = new Mesher(), n = low ? 16 : 28;
  rim.cyl(0, 0, 0, R, .215, rubber, 'x', n);
  for (const s of [-1, 1]) { rim.cyl(s * .105, 0, 0, R * .78, .014, [.66, .64, .57], 'x', n); rim.cyl(s * .113, 0, 0, .05, .012, dark, 'x', 12); rim.box(s * .114, R * .42, 0, .008, R * .44, .05, dark, false); }
  const wheelGeometry = rim.geometry();
  const axle = (s: number, z: number) => {
    const pivot = new THREE.Group(), wheel = new THREE.Mesh(wheelGeometry, covers);
    pivot.position.set(s * track / 2, R, z * wheelbase / 2); pivot.add(wheel); root.add(pivot);
    return { pivot, wheel };
  };
  const fl = axle(-1, -1), fr = axle(1, -1), rl = axle(-1, 1), rr = axle(1, 1);
  let out = 1, want = 1;
  return {
    root, body, driverEye, screen, cabin, setDoor, seat: [.39, .58, -.24],
    sitBack(back) { if (back) driverEye.position.set(-.02, 1.34, .74); else driverEye.position.set(-.3, 1.36, -.5); },
    wheels: { fl: fl.wheel, fr: fr.wheel, rl: rl.wheel, rr: rr.wheel }, steer: { fl: fl.pivot, fr: fr.pivot }, brakeLights: [red],
    setLight(next) { light.emissive.setHex(LIGHTS[next]); want = next === 'player' ? 1 : 0; },
    animate(dt) {
      // Both axles steer. The vehicle turns the front pair by the whole angle: give the back pair its share.
      const turn = fl.pivot.rotation.y;
      fl.pivot.rotation.y = fr.pivot.rotation.y = turn * .6; rl.pivot.rotation.y = rr.pivot.rotation.y = -turn * .4;
      out += clamp(want - out, -dt * 1.6, dt * 1.6);
      yoke.rotation.x = (1 - out) * -1.35; yoke.position.y = .86 - (1 - out) * .17; yoke.visible = out > .02;
      yoke.rotation.z = turn * 1.3;
    },
  };
}
