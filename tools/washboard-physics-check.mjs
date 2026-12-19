#!/usr/bin/env node
// Pure Node physics check (no data/ needed; runs in CI) for Mabou Mines Road washboard drivability at 120 km/h.
// Pass --mutations to prove the old washboard rules and numbers each make this check fail.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { mutationSources } from './mutation-source.mjs';

const root = resolve(new URL('..', import.meta.url).pathname);
const scratch = mkdtempSync(tmpdir() + '/mmm-washboard-physics-');
let bundleId = 0;

const MUTATIONS = [
  ['old washboard surface', 'vehicle.ts',
    "washboard: { mu: 0.66, roll: 0.042, rough: 0.03, name: 'washboard' },",
    "washboard: { mu: 0.6, roll: 0.06, rough: 0.09, name: 'washboard' },"],
  ['old washboard skip grip cut', 'vehicle.ts',
    'const skip = surf === SURFACES.washboard ? THREE.MathUtils.clamp(1 - (Math.abs(vf) - 6) / 40, 0.85, 1) : 1;',
    'const skip = surf === SURFACES.washboard ? THREE.MathUtils.clamp(1 - (Math.abs(vf) - 5) / 15, 0.28, 1) : 1;', true],
  ['old washboard cornering cut', 'vehicle.ts',
    'const corner = surf === SURFACES.washboard ? this.spec.cornering * 0.9 : this.spec.cornering;',
    'const corner = surf === SURFACES.washboard ? 1 : this.spec.cornering;', true],
  ['old washboard skip grip cut in driftStep', 'vehicle.ts',
    '    const skip = surf === SURFACES.washboard ? THREE.MathUtils.clamp(1 - (Math.abs(vf) - 6) / 40, 0.85, 1) : 1;\n    const g = this.driftGround;',
    '    const skip = surf === SURFACES.washboard ? THREE.MathUtils.clamp(1 - (Math.abs(vf) - 5) / 15, 0.28, 1) : 1;\n    const g = this.driftGround;'],
  ['old washboard cornering cut in driftStep', 'vehicle.ts',
    '    const corner = surf === SURFACES.washboard ? this.spec.cornering * 0.9 : this.spec.cornering;\n    const lock = Math.min(this.spec.maxSteer',
    '    const corner = surf === SURFACES.washboard ? 1 : this.spec.cornering;\n    const lock = Math.min(this.spec.maxSteer'],
  ['old washboard yaw wander', 'vehicle.ts',
    'this.heading += (this.random() - 0.5) * this.spec.washboardYaw * chatter * (1.2 - skip) * dt * 1.15;',
    'this.heading += (this.random() - 0.5) * this.spec.washboardYaw * Math.abs(vf) * (1.2 - skip) * dt * 6;'],
  ['old washboard 50 km/h phone touch cap', 'vehicle.ts',
    's.washboard ? 125 / 3.6 :',
    's.washboard ? 50 / 3.6 :'],
  ['old washboard wear above 8 m/s', 'damage-rules.ts',
    "const fast = !airborne && ['dirt track', 'grass', 'brush'].includes(surface) && speed > 12;",
    "const fast = !airborne && (surface === 'washboard' ? speed > 8 : ['dirt track', 'grass', 'brush'].includes(surface) && speed > 12);"],
  ['old bike 78 km/h washboard cap', 'bike-ride.ts',
    "washboard: { top: 147.26 / 3.6, accel: 5.9, grip: .95, rough: .035, name: 'washboard' },",
    "washboard: { top: 78 / 3.6, accel: 4.9, grip: .7, rough: .095, name: 'washboard' },"],
  ['bike washboard leaks onto grass shoulder', 'bike-ride.ts',
    'const onWashboard = surf === SURFACES.washboard;',
    'const onWashboard = s.washboard;'],
  ['old horse 7.5 m/s washboard cap', 'horse-motion.ts',
    "surface === 'washboard' ? 11",
    "surface === 'washboard' ? 7.5"],
  ['reduced motion ignored in car body shake', 'vehicle.ts',
    'const shake = this.reducedMotion ? 0 : this.shake;',
    'const shake = this.shake;'],
  ['reduced motion ignored in bike suspension', 'bike-ride.ts',
    'const front = this.reducedMotion ? 0 : this.frontTravel;',
    'const front = this.frontTravel;'],
];

async function load(mutation) {
  const sources = mutation
    ? mutationSources(root, { name: mutation[0], edits: [{ file: 'web/src/' + mutation[1], from: mutation[2], to: mutation[3], all: !!mutation[4] }] })
    : new Map();
  const { outputFiles } = await build({
    stdin: {
      contents: `
        export { Vehicle } from './web/src/vehicle.ts';
        export { CAR_SPEC } from './web/src/vehicle-spec.ts';
        export { TRUCK_SPEC } from './web/src/truck.ts';
        export { SXS_SPEC } from './web/src/sxs.ts';
        export { SXS_UTILITY_SPEC, SXS_CREW_SPEC, SXS_CABIN_SPEC } from './web/src/sxs-variants.ts';
        export { BikeRide, BIKE_STEP } from './web/src/bike-ride.ts';
        export { BikeCamera } from './web/src/bike-camera.ts';
        export { horseSpeedLimit } from './web/src/horse-motion.ts';
        export { Damage } from './web/src/damage-rules.ts';
        export { pushOut } from './web/src/parked.ts';
        export { WASHBOARD_WAVE, WASHBOARD_DEPTH, washboard } from './web/src/defects.ts';
        export { tyreState } from './web/src/engine-sound-rules.ts';
        export { CATTLE } from './web/src/cattle-rules.ts';
        export * as THREE from 'three';
      `,
      resolveDir: root,
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
    nodePaths: [`${root}/web/node_modules`],
    plugins: [{
      name: 'fault',
      setup(b) {
        b.onLoad({ filter: /\.ts$/ }, args => sources.has(args.path) ? { contents: sources.get(args.path), loader: 'ts' } : undefined);
      },
    }],
  });
  const file = `${scratch}/${bundleId++}.mjs`;
  writeFileSync(file, outputFiles[0].text);
  return import(pathToFileURL(file).href);
}

const rng = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

function makeRig(THREE) {
  const rootG = new THREE.Group(), body = new THREE.Group();
  rootG.add(body);
  return {
    root: rootG, body,
    wheels: Object.fromEntries(['fl', 'fr', 'rl', 'rr'].map(k => [k, new THREE.Group()])),
    steer: { fl: new THREE.Group(), fr: new THREE.Group() },
    driverEye: new THREE.Object3D(),
    brakeLights: [],
  };
}

function straightWorld(kind, washboard, roadDist = 0, extra = {}) {
  const road = { id: 1, kind, halfWidth: 2.6, washboard, pts: [[0, 0], [0, -10000]] };
  const terrain = {
    heightAt: () => 100,
    withContactHeight: (_, r) => r(),
    surfaceAt: () => ({ ground: 100, canopy: 0, kind, washboard, roadDist, halfWidth: kind ? 2.6 : 0, level: 8, ...extra }),
  };
  const roads = {
    roads: [road],
    nearest: (x, z) => ({ x: 0, z, heading: 0, dist: Math.abs(x), seg: 0, t: 0, road }),
    deckHeight: () => null,
  };
  return { terrain, roads };
}

function runStraight(m, spec, { kind = 3, washboard = true, touch = false, seconds = 35, seed = 0x57415348, reducedMotion = false } = {}) {
  const { Vehicle, Damage, THREE } = m;
  const { terrain, roads } = straightWorld(kind, washboard);
  const v = new Vehicle(makeRig(THREE), terrain, roads, 0, spec);
  v.damage = new Damage();
  v.damageActive = true;
  v.assist = 0;
  v.strongHelp = touch;
  v.touchSpeedLimit = touch;
  v.reducedMotion = reducedMotion;
  v.random = rng(seed);
  v.place(0, 0, 0);
  let t120 = null, peak = 0, steady = 0, maxRoll = 0, heave = 0, holdSteps = 0;
  const steadyStart = 120 * (seconds - 5);
  for (let i = 0; i < 120 * seconds; i++) {
    const steer = Math.max(-1, Math.min(1, -2 * Math.atan2(Math.sin(v.heading), Math.cos(v.heading)) - 0.05 * v.x));
    v.update(1 / 120, { throttle: 1, steer, handbrake: false, touch });
    const kmh = v.speed * 3.6;
    if (t120 === null && kmh >= 120) t120 = (i + 1) / 120;
    if (kmh > peak) peak = kmh;
    if (Math.abs(v.roll) > maxRoll) maxRoll = Math.abs(v.roll);
    if (i >= steadyStart) {
      steady += kmh / (120 * 5);
      heave += Math.abs(v.car.body.position.y) / (120 * 5);
      if (kmh >= 120) holdSteps++;
    }
  }
  return {
    peak: +peak.toFixed(2),
    steady: +steady.toFixed(2),
    t120: t120 === null ? null : +t120.toFixed(2),
    holdFrac: +(holdSteps / (120 * 5)).toFixed(3),
    bill: v.damage.total,
    maxRoll: +maxRoll.toFixed(4),
    heave: +heave.toFixed(6),
    surface: v.surfaceName,
    cap: +(v.activeTouchSpeedLimit * 3.6).toFixed(1),
    end: [v.x, v.y, v.z, v.heading, v.speed],
  };
}

function verify(m, report = false) {
  const { CAR_SPEC, TRUCK_SPEC, SXS_SPEC, SXS_UTILITY_SPEC, SXS_CREW_SPEC, SXS_CABIN_SPEC, BikeRide, BikeCamera, BIKE_STEP, horseSpeedLimit, Damage, pushOut, WASHBOARD_WAVE, WASHBOARD_DEPTH, washboard, tyreState, CATTLE, Vehicle, THREE } = m;

  // 1. Default car and pickup reach and hold >= 120 km/h with margin, close to plain gravel's run-up, with $0 wear.
  const carGravel = runStraight(m, CAR_SPEC, { washboard: false });
  const carWash = runStraight(m, CAR_SPEC, { washboard: true });
  const truckGravel = runStraight(m, TRUCK_SPEC, { washboard: false });
  const truckWash = runStraight(m, TRUCK_SPEC, { washboard: true });
  assert.equal(carWash.surface, 'washboard');
  assert.ok(carWash.t120 !== null && carWash.t120 <= carGravel.t120 + 5, `car reaches 120 close to gravel (wash ${carWash.t120}s vs gravel ${carGravel.t120}s)`);
  assert.ok(carWash.steady >= 125 && carWash.steady <= carGravel.steady - 3, `car holds 125+ with margin and stays looser than gravel (wash ${carWash.steady} vs gravel ${carGravel.steady})`);
  assert.equal(carWash.holdFrac, 1, 'car holds >= 120 km/h across the steady window');
  assert.equal(carWash.bill, 0, 'normal driving at 120+ km/h on washboard costs $0');
  assert.ok(truckWash.t120 !== null && truckWash.t120 <= truckGravel.t120 + 3, `pickup reaches 120 close to gravel (wash ${truckWash.t120}s vs gravel ${truckGravel.t120}s)`);
  assert.ok(truckWash.steady >= 130 && truckWash.steady <= truckGravel.steady - 2, `pickup holds 120+ with margin and stays slower than gravel (wash ${truckWash.steady} vs gravel ${truckGravel.steady})`);
  assert.equal(truckWash.holdFrac, 1, 'pickup holds >= 120 km/h across the steady window');
  assert.equal(truckWash.bill, 0, 'pickup on washboard at 120+ km/h costs $0');

  // 2. Phone touch speed limit on washboard allows 120 km/h; other surfaces keep their limits.
  const carTouch = runStraight(m, CAR_SPEC, { washboard: true, touch: true });
  const truckTouch = runStraight(m, TRUCK_SPEC, { washboard: true, touch: true });
  assert.ok(carTouch.steady >= 120 && carTouch.peak <= 126 && carTouch.cap === 125, `car phone touch holds >= 120 under 125 cap: ${JSON.stringify(carTouch)}`);
  assert.ok(truckTouch.steady >= 120 && truckTouch.peak <= 126 && truckTouch.cap === 125, `pickup phone touch holds >= 120 under 125 cap: ${JSON.stringify(truckTouch)}`);
  for (const [kind, wash, dist, kmh] of [[1, false, 0, 100], [2, false, 0, 90], [3, false, 0, 75], [5, false, 0, 55], [4, false, 0, 50], [0, false, 99, 50], [3, true, 0, 125]]) {
    const { terrain, roads } = straightWorld(kind, wash, dist);
    const v = new Vehicle(makeRig(THREE), terrain, roads, 0, CAR_SPEC);
    v.strongHelp = true; v.touchSpeedLimit = true; v.place(0, 0, 0);
    v.speed = kmh / 3.6; v.vz = -kmh / 3.6;
    v.update(1 / 60, { throttle: 1, steer: 0, handbrake: false, touch: true });
    assert.equal(v.activeTouchSpeedLimit, kmh / 3.6, `touch cap kind=${kind} wash=${wash} dist=${dist}`);
  }

  // 3. Controllable at 120: hands off on a straight stays within a lane-wide band (<= 1.3 m each side) for 5 s across 100 seeds for both car and pickup.
  const worstHandsOff = {};
  for (const [label, spec] of [['car', CAR_SPEC], ['truck', TRUCK_SPEC]]) {
    let worst = 0;
    for (let s = 1; s <= 100; s++) {
      const { terrain, roads } = straightWorld(3, true);
      const v = new Vehicle(makeRig(THREE), terrain, roads, 0, spec);
      v.assist = 0; v.random = rng(0x57415348 + s * 7919);
      v.place(0, 0, 0); v.vz = -120 / 3.6; v.speed = 120 / 3.6;
      for (let i = 0; i < 120 * 5; i++) {
        v.update(1 / 120, { throttle: 1, steer: 0, handbrake: false });
        worst = Math.max(worst, Math.abs(v.x));
      }
    }
    worstHandsOff[label] = +worst.toFixed(3);
    assert.ok(worst <= 1.3, `${label} hands-off 120 km/h for 5 s stays in lane-wide band across 100 seeds (worst ${worst.toFixed(3)} m)`);
  }

  // 4. Gentle bend (R = 110 m) at 100 km/h on washboard can be held cleanly, and driftStep runs cleanly on washboard.
  {
    const R = 110, pts = [];
    for (let a = 0; a <= Math.PI / 2; a += 0.02) pts.push([R * (1 - Math.cos(a)), -R * Math.sin(a)]);
    const road = { id: 1, kind: 3, halfWidth: 2.6, washboard: true, pts };
    const nearest = (x, z) => {
      const ang = Math.atan2(-z, R - x);
      const cx = R * (1 - Math.cos(ang)), cz = -R * Math.sin(ang);
      return { x: cx, z: cz, heading: ang, dist: Math.hypot(x - cx, z - cz), seg: 0, t: 0, road };
    };
    const terrain = { heightAt: () => 100, withContactHeight: (_, r) => r(), surfaceAt: (x, z) => ({ ground: 100, canopy: 0, kind: 3, washboard: true, roadDist: nearest(x, z).dist, halfWidth: 2.6, level: 8 }) };
    const roads = { roads: [road], nearest, deckHeight: () => null };
    const v = new Vehicle(makeRig(THREE), terrain, roads, 0, CAR_SPEC);
    v.assist = 0; v.random = rng(0x42454e44);
    v.place(0, 0, 0); v.vz = -100 / 3.6; v.speed = 100 / 3.6;
    let maxDist = 0, minKmh = Infinity;
    for (let i = 0; i < 120 * 5; i++) {
      const h = nearest(v.x, v.z), lookAng = h.heading + 12 / R;
      const lx = R * (1 - Math.cos(lookAng)), lz = -R * Math.sin(lookAng);
      const dx = lx - v.x, dz = lz - v.z;
      const alpha = Math.atan2(Math.sin(Math.atan2(dx, -dz) - v.heading), Math.cos(Math.atan2(dx, -dz) - v.heading));
      const want = Math.atan2(2 * CAR_SPEC.wheelbase * Math.sin(alpha), Math.max(1, Math.hypot(dx, dz)));
      const maxSteer = Math.min(CAR_SPEC.maxSteer, Math.atan(CAR_SPEC.wheelbase * CAR_SPEC.gripLock * CAR_SPEC.cornering * 0.9 * 0.66 * 0.85 * 9.81 / Math.max(v.speed * v.speed, 4)));
      const steer = Math.max(-1, Math.min(1, want / maxSteer));
      v.update(1 / 120, { throttle: v.speed < 100 / 3.6 ? 1 : 0, steer, handbrake: false });
      maxDist = Math.max(maxDist, nearest(v.x, v.z).dist);
      minKmh = Math.min(minKmh, v.speed * 3.6);
    }
    assert.ok(maxDist < 1.2 && minKmh >= 95, `gentle 110 m bend at 100 km/h held cleanly (maxDist ${maxDist.toFixed(2)} m, min ${minKmh.toFixed(1)} km/h)`);
  }
  {
    const { terrain, roads } = straightWorld(3, true);
    const v = new Vehicle(makeRig(THREE), terrain, roads, 0, CAR_SPEC);
    v.canDrift = true; v.assist = 0; v.random = rng(0x44524946);
    v.place(0, 0, 0); v.vz = -25; v.speed = 25;
    let drifted = 0, maxLock = 0, peakSpeed = 0;
    for (let i = 0; i < 180; i++) {
      v.update(1 / 120, { throttle: 1, steer: i < 40 ? 1 : 0.6, handbrake: i < 18 });
      if (v.drift.active) {
        drifted++;
        maxLock = Math.max(maxLock, Math.abs(v.steerAngle));
        peakSpeed = Math.max(peakSpeed, v.speed * 3.6);
      }
    }
    assert.ok(drifted >= 20 && Number.isFinite(v.x) && peakSpeed >= 88 && v.speed * 3.6 >= 72 && maxLock >= 0.035,
      `washboard driftStep keeps speed and steering authority (steps=${drifted}, peak=${peakSpeed.toFixed(1)}, end=${(v.speed * 3.6).toFixed(1)}, lock=${maxLock.toFixed(3)})`);
  }

  // 5. Still reads as washboard (ripples, rattle sound, light shake) and respects reduced motion on car and bike.
  assert.ok(WASHBOARD_DEPTH >= 0.015 && washboard(WASHBOARD_WAVE / 2) === WASHBOARD_DEPTH, 'washboard ridges remain present');
  const soundWash = tyreState('washboard', 33.3, false), soundGravel = tyreState('gravel', 33.3, false);
  assert.ok(soundWash.gain > soundGravel.gain && soundWash.depth > 0.7 && Math.abs(soundWash.rate - Math.min(60, 33.3 / WASHBOARD_WAVE)) < 1e-9, 'washboard keeps its rattle sound');
  assert.ok(carWash.heave > carGravel.heave * 1.4 && carWash.heave < 0.014, `light comfortable washboard shake (wash ${(carWash.heave * 1000).toFixed(2)} mm vs gravel ${(carGravel.heave * 1000).toFixed(2)} mm)`);
  const carReduced = runStraight(m, CAR_SPEC, { washboard: true, reducedMotion: true });
  assert.equal(carReduced.heave, 0, 'reducedMotion zeroes car visual body shake');
  assert.deepEqual(carReduced.end, carWash.end, 'reducedMotion leaves car physics bit-identical');

  // 6. Real Vehicle crashes, hard landings and fast rough off-road still hurt while washboard stays free.
  {
    const { terrain, roads } = straightWorld(3, true);
    const hitCar = new Vehicle(makeRig(THREE), terrain, roads, 0, CAR_SPEC);
    hitCar.damage = new Damage(); hitCar.damageActive = true; hitCar.assist = 0;
    hitCar.place(1, 0, 0); hitCar.vx = -8;
    pushOut(hitCar, [{ x: 0, z: 0, heading: 0, half: 4, halfWidth: 1 }]);
    assert.ok(hitCar.damage.total > 0, 'real collision on washboard still hurts');

    const landCar = new Vehicle(makeRig(THREE), terrain, roads, 0, CAR_SPEC);
    landCar.damage = new Damage(); landCar.damageActive = true; landCar.assist = 0;
    landCar.place(0, 0, 0); landCar.y += 2; landCar.vy = -6; landCar.airborne = true;
    for (let i = 0; i < 120; i++) landCar.update(1 / 120, { throttle: 0, steer: 0, handbrake: false });
    assert.ok(landCar.damage.total > 0, 'real hard landing on washboard still hurts');

    const roughWorld = straightWorld(3, false, 0, { rough: true });
    const roughCar = new Vehicle(makeRig(THREE), roughWorld.terrain, roughWorld.roads, 0, CAR_SPEC);
    roughCar.damage = new Damage(); roughCar.damageActive = true; roughCar.assist = 0;
    roughCar.place(0, 0, 0);
    for (let i = 0; i < 8 * 120; i++) { roughCar.vz = -15; roughCar.update(1 / 120, { throttle: 1, steer: 0, handbrake: false }); }
    assert.equal(roughCar.surfaceName, 'dirt track');
    assert.ok(roughCar.damage.total > 0, 'real Vehicle on fast rough stretch still wears');
  }

  // 7. Other rides (bike, SXS variants, horse): eased toward gravel without raising overall top speed, grass shoulder isolated, bike reduced motion works.
  for (const [label, spec] of [['sxs', SXS_SPEC], ['sxs-utility', SXS_UTILITY_SPEC], ['sxs-crew', SXS_CREW_SPEC], ['sxs-cabin', SXS_CABIN_SPEC]]) {
    const g = runStraight(m, spec, { washboard: false, seconds: 25 });
    const w = runStraight(m, spec, { washboard: true, seconds: 25 });
    assert.ok(w.steady >= g.steady * 0.92 && w.steady <= g.steady + 0.5, `${label} washboard (${w.steady}) tracks gravel (${g.steady}) without exceeding it`);
  }
  {
    const runBike = (kind, wash, dist = 0, reducedMotion = false, seconds = 35) => {
      const { terrain, roads } = straightWorld(kind, wash, dist);
      let posedFront = 0, posedRear = 0;
      const rootG = new THREE.Group(), driverEye = new THREE.Object3D();
      rootG.add(driverEye);
      const b = new BikeRide({ root: rootG, pose(p) { posedFront = Math.max(posedFront, Math.abs(p.front)); posedRear = Math.max(posedRear, Math.abs(p.rear)); }, driverEye }, terrain, roads, 0);
      b.reducedMotion = reducedMotion;
      b.place(0, 0, 0);
      for (let i = 0; i < 120 * seconds; i++) b.update(BIKE_STEP, { throttle: 1, steer: 0, handbrake: false });
      const kmh = b.speed * 3.6, end = [b.x, b.y, b.z, b.heading, b.speed], surface = b.surfaceName;
      const cam = new THREE.PerspectiveCamera();
      const seat = new BikeCamera(b, terrain);
      Object.assign(b, { airborne: true, y: 100.01, vy: -2, pitch: 2 * Math.PI, pitchRate: 0, airPitch: 2 * Math.PI, flightPeak: 101, jump: { airTime: 1.5, peakHeight: 1, distance: 20, pitchRotations: 1 } });
      seat.update(cam, 1 / 120, 'seat', false);
      const beforeLand = cam.quaternion.clone();
      b.update(BIKE_STEP, { throttle: 0, steer: 0, handbrake: false });
      seat.update(cam, 1 / 120, 'seat', false);
      assert.ok(!b.airborne && b.lastJump?.clean === true, 'the flip probe really lands, and lands clean');
      const flipJumpDeg = beforeLand.angleTo(cam.quaternion) * 180 / Math.PI;
      return { kmh, end, posedFront, posedRear, flipJumpDeg, surface };
    };
    const bPaved = runBike(1, false), bGravel = runBike(3, false), bWash = runBike(3, true);
    assert.ok(bWash.kmh >= 120 && bWash.kmh <= bGravel.kmh + 0.1 && bGravel.kmh < bPaved.kmh, `bike washboard ${bWash.kmh.toFixed(1)} <= gravel ${bGravel.kmh.toFixed(1)} < paved ${bPaved.kmh.toFixed(1)}`);
    const bWashReduced = runBike(3, true, 0, true);
    assert.ok(bWash.posedFront > 0.01 && bWashReduced.posedFront === 0 && bWashReduced.posedRear === 0, 'bike reducedMotion mutes visual suspension bounce');
    assert.ok(bWashReduced.flipJumpDeg < 1, `bike reducedMotion does not snap camera on clean flip landing (${bWashReduced.flipJumpDeg.toFixed(1)} deg)`);
    assert.deepEqual(bWashReduced.end, bWash.end, 'bike reducedMotion leaves physics bit-identical');
    const bGrassPlain = runBike(3, false, 4, false, 6), bGrassNearWash = runBike(3, true, 4, false, 6);
    assert.equal(bGrassNearWash.surface, 'grass');
    assert.deepEqual(bGrassNearWash.end, bGrassPlain.end, 'bike grass beside a washboard road does not inherit washboard forces');
  }
  assert.equal(horseSpeedLimit('washboard', 0), horseSpeedLimit('gravel', 0), 'horse washboard matches gravel cap');
  assert.ok(horseSpeedLimit('washboard', 0) < horseSpeedLimit('pavement', 0), 'horse overall top speed unchanged');

  // 8. Washboard roll stays far below CATTLE.maxRoll (roof-carry threshold).
  assert.ok(carWash.maxRoll < 0.15 && truckWash.maxRoll < 0.15 && CATTLE.maxRoll > 1.0, `washboard roll stays well under CATTLE.maxRoll (${carWash.maxRoll}, ${truckWash.maxRoll} << ${CATTLE.maxRoll})`);

  if (report) {
    console.log('PASS washboard physics:', JSON.stringify({
      carGravel: { steady: carGravel.steady, t120: carGravel.t120 },
      carWash: { steady: carWash.steady, t120: carWash.t120, bill: carWash.bill, heaveMm: +(carWash.heave * 1000).toFixed(2) },
      carTouch: { steady: carTouch.steady, peak: carTouch.peak, cap: carTouch.cap },
      truckGravel: { steady: truckGravel.steady, t120: truckGravel.t120 },
      truckWash: { steady: truckWash.steady, t120: truckWash.t120, bill: truckWash.bill },
      worstHandsOff,
    }));
  }
}

try {
  verify(await load(), true);
  if (process.argv.includes('--mutations')) {
    for (const mutation of MUTATIONS) {
      const m = await load(mutation);
      assert.throws(() => verify(m), { name: 'AssertionError' }, `${mutation[0]} must fail an assertion`);
      console.log('KILLED ' + mutation[0]);
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
