// The same drives for every car, with the real Vehicle at its own 120 Hz step: pulling away, slowing down, turning, and one
// winding road. The pedals and the driver are the same each time, and nothing is random, so two runs give the same numbers.
import { Vehicle } from '../web/src/vehicle.ts';
import { Object3D } from '../web/node_modules/three/build/three.module.js';

export const DT = 1 / 120, KMH = 3.6, TURN = Math.PI * 2;
const node = () => new Object3D();
export const rig = () => ({ root: node(), body: node(), steer: { fl: node(), fr: node() }, wheels: { fl: node(), fr: node(), rl: node(), rr: node() }, brakeLights: [], driverEye: node() });
export const KIND = { pavement: 2, gravel: 3, track: 4, grass: 0 };
/** Level land (or a steady slope, rising to the north) with one surface everywhere. */
export function plain(surface = 'pavement', grade = 0) {
  const kind = KIND[surface], height = (x, z) => -z * grade;
  const at = (x, z) => ({ ground: height(x, z), canopy: 0, kind, washboard: false, roadDist: kind ? 0 : 900, halfWidth: kind ? 400 : 3, level: 8, mineral: false });
  return { terrain: { heightAt: height, withContactHeight: (_, run) => run(), surfaceAt: at }, roads: { roads: [], nearest: () => null, deckHeight: () => null } };
}
export function car(spec, world = plain(), speed = 0) {
  const v = new Vehicle(rig(), world.terrain, world.roads, -1000, spec);
  v.assist = 0; v.place(0, 0, 0);
  v.vz = -speed; v.speed = speed;
  return v;
}
export const pedal = (throttle, steer = 0, handbrake = false) => ({ throttle, steer, handbrake });
/** Runs until `stop` is true. Gives the seconds and metres it took, or null when it never happened. */
export function until(v, input, stop, limit = 90) {
  let metres = 0;
  for (let i = 1; i <= limit / DT; i++) {
    v.update(DT, typeof input === 'function' ? input(i * DT, v) : input);
    metres += Math.hypot(v.vx, v.vz) * DT;
    if (stop(v, metres)) return { seconds: i * DT, metres };
  }
  return null;
}
const slip = v => Math.hypot(v.vx, v.vz) < 1 ? 0 : Math.abs(Math.asin(Math.max(-1, Math.min(1, (v.vx * Math.cos(v.heading) + v.vz * Math.sin(v.heading)) / Math.hypot(v.vx, v.vz)))));

/** The level tests. Speeds in km/h, seconds, metres, degrees. */
export function bench(spec, surface = 'pavement') {
  const world = plain(surface), from = kmh => car(spec, world, kmh / KMH), reach = kmh => v => v.speed * KMH >= kmh, go = pedal(1), lift = pedal(0);
  const out = {};
  out.to50 = until(from(0), go, reach(50))?.seconds; out.to100 = until(from(0), go, reach(100))?.seconds;
  out.pass = until(from(80), go, reach(120))?.seconds;
  out.fast = until(from(160), go, reach(200))?.seconds ?? null;
  const top = from(0); until(top, go, () => false, 70); out.top = top.speed * KMH;
  const first = from(0); until(first, go, () => false, .1); out.tap = first.speed * KMH;
  const coast = from(80); until(coast, lift, () => false, 3); out.lift = 80 - coast.speed * KMH;
  const rest = from(50); out.rest = until(rest, lift, v => v.speed === 0, 60)?.metres ?? null;
  out.brake = until(from(100), pedal(-1), v => v.speed <= .2)?.metres;
  // The wheel hard over at a steady 90 km/h, one second: how far the path turns, and how fast the car still goes.
  const bend = from(90); until(bend, pedal(.3, 1), () => false, 1);
  out.turn = Math.atan2(bend.vx, -bend.vz) * 360 / TURN; out.kept = bend.speed * KMH;
  // Power on in the middle of a hard bend: does the tail come round?
  const power = from(60); let wide = 0, slid = false; until(power, go, () => false, .25); until(power, pedal(0, 1), () => false, .25);
  until(power, pedal(1, 1), v => { wide = Math.max(wide, slip(v)); slid ||= v.drift.active; return false; }, .6);
  out.slide = wide * 360 / TURN; out.slid = slid;
  // A full circle at walking pace.
  const park = from(0); let west = 0, east = 0;
  until(park, (_, v) => pedal(Math.max(0, Math.min(.5, (2 - v.speed) * .4)), 1), v => { west = Math.min(west, v.x); east = Math.max(east, v.x); return v.heading > TURN; }, 60);
  out.circle = east - west;
  return out;
}

/** A winding shore road, made from straights and bends: [metres, radius, side]. Radii and lengths as on the west shore. */
const SHORE = [[120, 0], [70, 90, 1], [40, 0], [85, 70, -1], [60, 0], [95, 140, 1], [55, 60, -1], [50, 45, 1], [140, 0], [110, 180, -1], [60, 75, 1], [30, 0], [60, 55, -1], [45, 40, 1],
  [90, 0], [120, 110, 1], [80, 85, -1], [70, 50, 1], [200, 0], [75, 65, -1], [65, 65, 1], [75, 65, -1], [60, 0], [130, 160, 1], [55, 38, -1], [160, 0]];
export function shoreRoad() {
  const pts = [[0, 0]]; let h = 0, x = 0, z = 0;
  for (const [length, radius, side = 1] of SHORE) for (let s = 0; s < length; s += 1) {
    // Each bend opens and closes over a quarter of its length, as a real road does.
    const ease = Math.min(1, Math.min(s, length - s) / (length * .25) + .05);
    if (radius) h += side * ease / radius;
    x += Math.sin(h); z -= Math.cos(h); pts.push([x, z]);
  }
  return pts;
}
/**
 * One driver on one line, the same for every car. It knows each bend, goes round it at `corner` m/s², and keeps to `limit`
 * km/h between bends. Above the speed it wants it first lifts; only past `patience` m/s too fast does it use the brake.
 */
export function drive(spec, line, { world = plain(), limit = 90, corner = 5.5, slow = 4, patience = .8 } = {}) {
  const n = line.length, along = [0]; for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const at = (i, d) => { let j = i; while (j < n - 1 && along[j] - along[i] < d) j++; return j; };
  const want = line.map((p, i) => {
    const a = line[Math.max(0, i - 6)], b = line[Math.min(n - 1, i + 6)], h1 = Math.atan2(p[0] - a[0], -(p[1] - a[1])), h2 = Math.atan2(b[0] - p[0], -(b[1] - p[1]));
    const bend = i < 6 || i > n - 7 ? 0 : Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) / ((Math.hypot(b[0] - a[0], b[1] - a[1])) / 2);
    return Math.min(limit / KMH, Math.sqrt(corner / Math.max(bend, 1e-5)));
  });
  for (let i = n - 2; i >= 0; i--) want[i] = Math.min(want[i], Math.sqrt(want[i + 1] ** 2 + 2 * slow * (along[i + 1] - along[i])));
  const v = new Vehicle(rig(), world.terrain, world.roads, -1000, spec); v.assist = spec.drift?.rearDrive ? 0 : .9;   // as main.ts sets it
  v.place(line[0][0], line[0][1], Math.atan2(line[3][0] - line[0][0], -(line[3][1] - line[0][1])));
  let near = 0, seconds = 0, braking = 0, presses = 0, was = false, off = 0, sum = 0, samples = 0, side = 0, slid = false; const trace = [];
  while (near < n - 8 && seconds < 900) {
    while (near < n - 1 && Math.hypot(line[near + 1][0] - v.x, line[near + 1][1] - v.z) < Math.hypot(line[near][0] - v.x, line[near][1] - v.z)) near++;
    const aim = line[at(near, 5 + v.speed * .45)], dx = aim[0] - v.x, dz = aim[1] - v.z, d = Math.hypot(dx, dz);
    const err = Math.atan2(dx, -dz) - v.heading, arc = 2 * Math.sin(Math.atan2(Math.sin(err), Math.cos(err))) / d;
    const full = Math.min(spec.maxSteer, Math.atan(spec.wheelbase * spec.gripLock * spec.cornering * 9.81 / Math.max(v.speed ** 2, 4)));
    const steer = Math.max(-1, Math.min(1, Math.atan(spec.wheelbase * arc) / full));
    const over = v.speed - want[at(near, v.speed * .15)], throttle = over < 0 ? Math.min(1, -over * .7) : over > patience ? -Math.min(1, (over - patience) * .4 + .15) : 0;
    v.update(DT, pedal(throttle, steer)); seconds += DT; slid ||= v.drift.active;
    if (throttle < 0) { braking += DT; if (!was) presses++; } was = throttle < 0;
    const miss = Math.hypot(line[near][0] - v.x, line[near][1] - v.z); off = Math.max(off, miss); sum += miss; samples++;
    side = Math.max(side, v.speed * v.speed * Math.abs(arc) / 9.81);
    if (samples % 30 === 0) trace.push([+along[near].toFixed(1), +(v.speed * KMH).toFixed(1)]);
  }
  return { finished: near >= n - 8, seconds, metres: along[n - 1], braking, presses, off, mean: sum / samples, side, slid, trace, vehicle: v };
}
/** A road as even one-metre steps with its corners rounded, from `from` metres to `to`. */
export function evenLine(pts, from = 0, to = Infinity) {
  let line = []; let carry = 0, along = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, d = Math.hypot(dx, dz);
    for (; carry < d; carry += 1) { if (along + carry >= from && along + carry <= to) line.push([ax + dx * carry / d, az + dz * carry / d]); }
    carry -= d; along += d;
  }
  for (let pass = 0; pass < 4; pass++) line = line.map((p, i) => i < 4 || i > line.length - 5 ? p : [0, 1].map(k => (line[i - 4][k] + line[i - 2][k] + line[i][k] + line[i + 2][k] + line[i + 4][k]) / 5));
  return line;
}
