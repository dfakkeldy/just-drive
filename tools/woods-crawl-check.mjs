// Roadside woods (canopy > 1.6) slow motor vehicles to ~5 km/h instead of stopping them dead.
// Players can crawl forward or reverse back out on real roadside bank slopes up to 150% without resetting;
// partial throttle never rolls back, handbrake stops and holds, solid obstacles still block, and horse and dirt bike stay unchanged.
import assert from 'node:assert/strict';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { BRUSH_CRAWL_MAX_GRADE, BRUSH_CRAWL_SPEED, Vehicle } from '../web/src/vehicle.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { SXS_SPEC } from '../web/src/sxs.ts';
import { SXS_UTILITY_SPEC, SXS_CREW_SPEC, SXS_CABIN_SPEC } from '../web/src/sxs-variants.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
import { HORSE_SPEC } from '../web/src/horse.ts';
import { horseSpeedLimit } from '../web/src/horse-motion.ts';
import { BikeRide } from '../web/src/bike-ride.ts';
import { Towing } from '../web/src/towing.ts';
import { Damage } from '../web/src/damage-rules.ts';
import { Ruts } from '../web/src/ruts.ts';
import { pushOut } from '../web/src/parked.ts';

const dt = 1 / 120;
const KMH = 3.6;
const emptyRoads = { nearest: () => null, deckHeight: () => null, roads: [] };
const node = () => new THREE.Object3D();

function makeTerrain({ canopy = () => 8, height = () => 0, roadDist = () => 20, kind = () => 0 } = {}) {
  const terrain = {
    seaLevel: -100,
    heightFn: height,
    heightAt: (x, z) => terrain.heightFn(x, z),
    meshHeightAt: (x, z) => terrain.heightFn(x, z),
    withContactHeight: (_, read) => read(),
    withGroundContact: (_, read) => read(),
    surfaceAt: (x, z) => ({
      ground: terrain.heightFn(x, z),
      kind: kind(x, z),
      roadDist: roadDist(x, z),
      halfWidth: 3.5,
      canopy: canopy(x, z),
      level: 8,
      bridge: false,
      washboard: false,
    }),
  };
  return terrain;
}

function makeVehicle(spec, terrain, { x = 0, z = 0, heading = Math.PI / 2, trailer = false, roads = emptyRoads } = {}) {
  const root = new THREE.Group();
  const rig = {
    root,
    body: node(),
    driverEye: node(),
    brakeLights: [],
    steer: { fl: node(), fr: node() },
    wheels: { fl: node(), fr: node(), rl: node(), rr: node() },
  };
  const v = new Vehicle(rig, terrain, roads, -100, spec);
  const savedHeight = terrain.heightFn;
  if (trailer && savedHeight) terrain.heightFn = () => 0;
  assert.ok(v.place(x, z, heading), 'vehicle placement must succeed');
  const tow = trailer ? new Towing(v, terrain, roads) : null;
  if (tow) assert.ok(tow.attached, 'trailer must attach');
  if (trailer && savedHeight) {
    terrain.heightFn = savedHeight;
    // Settle onto the bank with zero speed (as after driving an already-attached rig onto a roadside bank).
    v.y = savedHeight(v.x, v.z);
    v.update(dt, { throttle: 0, steer: 0, handbrake: false }, () => tow?.step(dt));
    v.vx = v.vz = v.vy = v.speed = 0;
  }
  v.assist = 0;
  return { v, tow };
}

function step(v, tow, seconds, input, after) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    v.update(dt, input, () => {
      tow?.step(dt);
      after?.(i);
    });
  }
}

assert.ok(Math.abs(BRUSH_CRAWL_SPEED * KMH - 5) < 1e-9, 'BRUSH_CRAWL_SPEED must be 5 km/h');
assert.ok(Math.abs(BRUSH_CRAWL_MAX_GRADE - 1.5) < 1e-9, 'BRUSH_CRAWL_MAX_GRADE must be 150%');

// 1. Every motor vehicle pushed into woods at 50 km/h slows down and keeps moving at ~5 km/h (never stops dead),
//    climbs/reverses real roadside bank slopes up to 150% grade without rollback on partial throttle, and stops on handbrake.
const motors = [
  ['car', CAR_SPEC, false],
  ['side-by-side', SXS_SPEC, false],
  ['utility side-by-side', SXS_UTILITY_SPEC, false],
  ['crew side-by-side', SXS_CREW_SPEC, false],
  ['cabin side-by-side', SXS_CABIN_SPEC, false],
  ['pickup', TRUCK_SPEC, false],
  ['pickup + trailer', TRUCK_SPEC, true],
];

for (const [name, spec, trailer] of motors) {
  // High-speed entry (50 km/h) with throttle held.
  const entry = makeVehicle(spec, makeTerrain(), { trailer });
  entry.v.vx = entry.v.speed = 50 / KMH;
  let minSpeedAfterEntry = Infinity;
  step(entry.v, entry.tow, 4, { throttle: 1, steer: 0, handbrake: false }, () => {
    minSpeedAfterEntry = Math.min(minSpeedAfterEntry, entry.v.speed);
  });
  const entryKmh = entry.v.speed * KMH;
  assert.equal(entry.v.surfaceName, 'brush', `${name}: woods must resolve to brush`);
  assert.ok(minSpeedAfterEntry * KMH >= 4.5, `${name}: must not stop dead after fast entry (min ${(minSpeedAfterEntry * KMH).toFixed(2)} km/h)`);
  assert.ok(entryKmh >= 4.8 && entryKmh <= 5.1, `${name}: steady woods crawl must be ~5 km/h (got ${entryKmh.toFixed(3)} km/h)`);

  // From rest in woods: forward throttle, reverse throttle, and clean stop when released.
  const rest = makeVehicle(spec, makeTerrain(), { trailer });
  const x0 = rest.v.x;
  step(rest.v, rest.tow, 3, { throttle: 1, steer: 0, handbrake: false });
  const fwdKmh = rest.v.speed * KMH;
  assert.ok(fwdKmh >= 4.8 && fwdKmh <= 5.1, `${name}: forward from rest must crawl at ~5 km/h (got ${fwdKmh.toFixed(3)} km/h)`);
  assert.ok(rest.v.x - x0 > 3.2, `${name}: forward crawl must cover ground (${(rest.v.x - x0).toFixed(2)} m)`);

  const xPeak = rest.v.x;
  step(rest.v, rest.tow, 3, { throttle: -1, steer: 0, handbrake: false });
  const revKmh = rest.v.speed * KMH;
  assert.ok(revKmh <= -4.8 && revKmh >= -5.1, `${name}: reverse from woods must crawl at ~-5 km/h (got ${revKmh.toFixed(3)} km/h)`);
  assert.ok(xPeak - rest.v.x > 2.0, `${name}: reverse crawl must back out (${(xPeak - rest.v.x).toFixed(2)} m)`);

  step(rest.v, rest.tow, 2, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(rest.v.speed, 0, `${name}: releasing throttle in woods must come to a clean stop`);

  // Handbrake held overrides throttle in brush: holds at 0 from rest and stops cleanly from 5 km/h (flat and 75% bank).
  for (const grade of [0, 0.75]) {
    const pct = Math.round(grade * 100);
    const hbRest = makeVehicle(spec, makeTerrain({ height: x => -x * grade }), { trailer });
    const hx0 = hbRest.v.x;
    step(hbRest.v, hbRest.tow, 3, { throttle: 1, steer: 0, handbrake: true });
    assert.equal(hbRest.v.speed, 0, `${name}: handbrake from rest on ${pct}% brush must hold 0 (got ${(hbRest.v.speed * KMH).toFixed(2)} km/h)`);
    assert.ok(Math.abs(hbRest.v.x - hx0) < 0.01, `${name}: handbrake from rest on ${pct}% brush must not creep (${(hbRest.v.x - hx0).toFixed(3)} m)`);

    const hbCrawl = makeVehicle(spec, makeTerrain({ height: x => -x * grade }), { trailer });
    step(hbCrawl.v, hbCrawl.tow, 2, { throttle: 1, steer: 0, handbrake: false });
    assert.ok(hbCrawl.v.speed * KMH >= 4.8, `${name}: setup must reach 5 km/h before handbrake`);
    step(hbCrawl.v, hbCrawl.tow, 2, { throttle: 1, steer: 0, handbrake: true });
    assert.equal(hbCrawl.v.speed, 0, `${name}: handbrake from 5 km/h on ${pct}% brush must stop cleanly at 0 (got ${(hbCrawl.v.speed * KMH).toFixed(2)} km/h)`);
  }

  // Roadside uphill banks (10%, 35%, 75%, 100%, 150%): forward and reverse both crawl uphill without stalling.
  let up150 = 0, revUp150 = 0;
  for (const grade of [0.1, 0.35, 0.75, 1.0, 1.5]) {
    const pct = Math.round(grade * 100);
    const uphill = makeVehicle(spec, makeTerrain({ height: x => x * grade }), { trailer });
    const ux0 = uphill.v.x;
    step(uphill.v, uphill.tow, 3, { throttle: 1, steer: 0, handbrake: false });
    const upKmh = uphill.v.speed * KMH;
    assert.ok(upKmh >= 4.75 && upKmh <= 5.1, `${name}: ${pct}% uphill crawl must hold ~5 km/h (got ${upKmh.toFixed(3)} km/h)`);
    assert.ok(uphill.v.x - ux0 > 3.0, `${name}: ${pct}% uphill crawl must climb (${(uphill.v.x - ux0).toFixed(2)} m)`);

    const revUphill = makeVehicle(spec, makeTerrain({ height: x => -x * grade }), { trailer });
    const rx0 = revUphill.v.x;
    step(revUphill.v, revUphill.tow, 3, { throttle: -1, steer: 0, handbrake: false });
    const revUpKmh = revUphill.v.speed * KMH;
    assert.ok(revUpKmh <= -4.75 && revUpKmh >= -5.1, `${name}: ${pct}% uphill reverse must hold ~-5 km/h (got ${revUpKmh.toFixed(3)} km/h)`);
    assert.ok(rx0 - revUphill.v.x > 3.0, `${name}: ${pct}% uphill reverse must climb (${(rx0 - revUphill.v.x).toFixed(2)} m)`);
    if (grade === 1.5) { up150 = upKmh; revUp150 = revUpKmh; }
  }

  // Partial uphill throttle (10% and 50%) on 10%, 75%, and 150% banks must never roll downhill in forward or reverse.
  for (const grade of [0.1, 0.75, 1.5]) {
    for (const pedal of [0.1, 0.5]) {
      const pct = Math.round(grade * 100);
      const pf = makeVehicle(spec, makeTerrain({ height: x => x * grade }), { trailer });
      const px0 = pf.v.x;
      let minFwd = Infinity;
      step(pf.v, pf.tow, 2, { throttle: pedal, steer: 0, handbrake: false }, () => { minFwd = Math.min(minFwd, pf.v.speed); });
      assert.ok(minFwd >= -1e-9 && pf.v.x > px0 + 0.1, `${name}: ${Math.round(pedal * 100)}% fwd throttle on ${pct}% bank must climb without rollback (min=${(minFwd * KMH).toFixed(2)} km/h, dx=${(pf.v.x - px0).toFixed(2)} m)`);

      const pr = makeVehicle(spec, makeTerrain({ height: x => -x * grade }), { trailer });
      const prx0 = pr.v.x;
      let maxRev = -Infinity;
      step(pr.v, pr.tow, 2, { throttle: -pedal, steer: 0, handbrake: false }, () => { maxRev = Math.max(maxRev, pr.v.speed); });
      assert.ok(maxRev <= 1e-9 && prx0 - pr.v.x > 0.1, `${name}: ${Math.round(pedal * 100)}% rev throttle on ${pct}% bank must climb without rollback (max=${(maxRev * KMH).toFixed(2)} km/h, dx=${(prx0 - pr.v.x).toFixed(2)} m)`);
    }
  }

  // Steep downhill banks (20%, 60%, 100%): throttle holds ~5 km/h even from fast 50 km/h entry,
  // opposite pedal brakes to zero and reverses back uphill, and releasing throttle stops cleanly at 0.
  let down100 = 0;
  for (const grade of [0.2, 0.6, 1.0]) {
    const pct = Math.round(grade * 100);
    const downhill = makeVehicle(spec, makeTerrain({ height: x => -x * grade }), { trailer });
    downhill.v.vx = downhill.v.speed = 50 / KMH;
    step(downhill.v, downhill.tow, 4, { throttle: 1, steer: 0, handbrake: false });
    const downKmh = downhill.v.speed * KMH;
    assert.ok(downKmh >= 4.8 && downKmh <= 5.15, `${name}: ${pct}% downhill fast-entry crawl must hold ~5 km/h (got ${downKmh.toFixed(3)} km/h)`);
    if (grade === 1.0) down100 = downKmh;

    // From +5 km/h downhill crawl, pressing reverse/brake must stop and climb back uphill at ~-5 km/h.
    const xDown = downhill.v.x;
    step(downhill.v, downhill.tow, 4, { throttle: -1, steer: 0, handbrake: false });
    const backUpKmh = downhill.v.speed * KMH;
    assert.ok(backUpKmh <= -4.75 && backUpKmh >= -5.1, `${name}: ${pct}% downhill must brake and reverse uphill at ~-5 km/h (got ${backUpKmh.toFixed(3)} km/h)`);
    assert.ok(xDown - downhill.v.x > 3.0, `${name}: ${pct}% downhill reverse must climb back up (${(xDown - downhill.v.x).toFixed(2)} m)`);

    step(downhill.v, downhill.tow, 2, { throttle: 0, steer: 0, handbrake: false });
    assert.equal(downhill.v.speed, 0, `${name}: releasing throttle on a ${pct}% bank in woods must stop cleanly at 0`);
  }

  // Sheer cliff (250% grade, ~68 deg) still refuses crawl ascent.
  const cliff = makeVehicle(spec, makeTerrain({ height: x => x * 2.5 }), { trailer });
  const cx0 = cliff.v.x;
  step(cliff.v, cliff.tow, 2, { throttle: 1, steer: 0, handbrake: false });
  assert.ok(cliff.v.x - cx0 < 0.1 && cliff.v.speed * KMH <= 0.1, `${name}: 250% sheer cliff must not be climbed (dx=${(cliff.v.x - cx0).toFixed(2)} m, v=${(cliff.v.speed * KMH).toFixed(2)} km/h)`);

  console.log('PASS', name, `entry=${entryKmh.toFixed(2)} fwd=${fwdKmh.toFixed(2)} rev=${revKmh.toFixed(2)} up150=${up150.toFixed(2)} revUp150=${revUp150.toFixed(2)} down100=${down100.toFixed(2)} km/h`);
}

// 2. Input-only exits from roadside woods (no pose/speed edits): continuous steering forward, touch mode off a real paved road onto a 60% bank, and 10 s distance.
{
  const strip = makeTerrain({ canopy: x => (x > 2 ? 8 : 0) });

  // 2a. Continuous steering forward exit (input-only).
  const steerOut = makeVehicle(CAR_SPEC, strip, { x: 0, z: 0, heading: Math.PI / 2 });
  steerOut.v.vx = steerOut.v.speed = 40 / KMH;
  step(steerOut.v, null, 3, { throttle: 1, steer: 0, handbrake: false });
  assert.ok(steerOut.v.x > 4 && steerOut.v.surfaceName === 'brush', `car must enter woods (x=${steerOut.v.x.toFixed(2)}, surf=${steerOut.v.surfaceName})`);
  assert.ok(steerOut.v.speed * KMH >= 4.8 && steerOut.v.speed * KMH <= 5.1, `car must crawl in woods (${(steerOut.v.speed * KMH).toFixed(2)} km/h)`);

  let steeredOut = false;
  for (let halfSec = 0; halfSec < 120; halfSec++) {
    const faceWest = Math.sin(steerOut.v.heading) < -0.95;
    step(steerOut.v, null, 0.5, { throttle: 1, steer: faceWest ? 0 : -1, handbrake: false });
    if (steerOut.v.x < 1.5 && steerOut.v.surfaceName === 'grass') { steeredOut = true; break; }
  }
  assert.ok(steeredOut, `car must turn and drive forward out of woods using input only (ended at x=${steerOut.v.x.toFixed(2)}, surf=${steerOut.v.surfaceName})`);
  step(steerOut.v, null, 3, { throttle: 1, steer: 0, handbrake: false });
  assert.ok(steerOut.v.speed * KMH > 20, `car must regain normal speed after steering out (got ${(steerOut.v.speed * KMH).toFixed(1)} km/h)`);

  // 2b. Touch controls (active strongHelp + touchSpeedLimit + road tangent) leaving a real paved road onto a 60% wooded bank, then reversing back onto pavement.
  const pavedRoad = { id: 1, kind: 2, bridge: false, halfWidth: 3.5, pts: [[0, -200], [0, 200]] };
  const pavedRoads = {
    nearest: (x, z, radius, filter) => {
      if (filter && !filter(pavedRoad)) return null;
      const dist = Math.abs(x);
      if (dist > radius) return null;
      return { x: 0, z, dist, heading: 0, road: pavedRoad, seg: 0, t: (z + 200) / 400 };
    },
    deckHeight: () => null,
    roads: [pavedRoad],
  };
  const bankStrip = makeTerrain({
    kind: x => (Math.abs(x) <= 3.9 ? 2 : 0),
    roadDist: x => Math.abs(x),
    canopy: x => (x > 5 ? 8 : 0),
    height: x => (x > 5 ? -(x - 5) * 0.6 : 0),
  });
  const touchOut = makeVehicle(CAR_SPEC, bankStrip, { x: 1.5, z: 0, heading: 0.45, roads: pavedRoads });
  touchOut.v.assist = 0.9;
  touchOut.v.strongHelp = true;
  touchOut.v.touchSpeedLimit = true;
  touchOut.v.vx = Math.sin(touchOut.v.heading) * (40 / KMH);
  touchOut.v.vz = -Math.cos(touchOut.v.heading) * (40 / KMH);
  touchOut.v.speed = 40 / KMH;
  let sawActiveHelp = false;
  step(touchOut.v, null, 4, { throttle: 1, steer: 0.4, handbrake: false, touch: true }, () => {
    if (Math.abs(touchOut.v.helpYaw) > 1e-4 || Math.abs(touchOut.v.lightHelpYaw) > 1e-4) sawActiveHelp = true;
  });
  assert.ok(sawActiveHelp, 'touch road fixture must exercise active steering help before leaving pavement');
  assert.ok(touchOut.v.x > 7 && touchOut.v.surfaceName === 'brush', `touch car must enter sloped roadside woods (x=${touchOut.v.x.toFixed(2)}, surf=${touchOut.v.surfaceName})`);
  assert.ok(touchOut.v.speed * KMH >= 4.8 && touchOut.v.speed * KMH <= 5.15, `touch woods crawl on 60% bank must hold ~5 km/h (got ${(touchOut.v.speed * KMH).toFixed(2)} km/h)`);
  assert.equal(touchOut.v.activeTouchSpeedLimit, 0, 'touch speed limiter must not trigger during brush crawl');
  let reversedOut = false;
  for (let sec = 0; sec < 30; sec++) {
    step(touchOut.v, null, 1, { throttle: -1, steer: 0, handbrake: false, touch: true });
    if (touchOut.v.x < 3.5 && touchOut.v.surfaceName === 'pavement') { reversedOut = true; break; }
  }
  assert.ok(reversedOut, `touch car must reverse up 60% roadside bank back onto pavement without reset (ended at x=${touchOut.v.x.toFixed(2)}, surf=${touchOut.v.surfaceName})`);

  // 2c. 10-second steady woods crawl distance (5 km/h => ~13.9 m per 10 s).
  const distCar = makeVehicle(CAR_SPEC, makeTerrain(), { x: 0, z: 0, heading: Math.PI / 2 });
  step(distCar.v, null, 2, { throttle: 1, steer: 0, handbrake: false });
  const d0 = distCar.v.x;
  step(distCar.v, null, 10, { throttle: 1, steer: 0, handbrake: false });
  const dist10s = distCar.v.x - d0;
  assert.ok(dist10s >= 13.7 && dist10s <= 14.1, `10 s steady woods crawl must cover ~13.89 m (got ${dist10s.toFixed(2)} m)`);

  console.log('PASS exit-woods', `steeredOut x=${steerOut.v.x.toFixed(2)} speed=${(steerOut.v.speed * KMH).toFixed(1)} km/h, touchBankRevOut x=${touchOut.v.x.toFixed(2)} help=${sawActiveHelp}, dist10s=${dist10s.toFixed(2)}m`);
}

// 2d. Braking during high-speed woods entry (with or without handbrake, flat & 75% downhill) brakes harder than throttle,
//     and drifting into woods (flat & 60% downhill) settles to ~5 km/h.
{
  for (const [label, grade] of [['flat', 0], ['75% downhill', 0.75]]) {
    const t = makeTerrain({ height: x => -x * grade });
    const coastCar = makeVehicle(CAR_SPEC, t);
    const brakeCar = makeVehicle(CAR_SPEC, t);
    const bothCar = makeVehicle(CAR_SPEC, t);
    coastCar.v.vx = coastCar.v.speed = 50 / KMH;
    brakeCar.v.vx = brakeCar.v.speed = 50 / KMH;
    bothCar.v.vx = bothCar.v.speed = 50 / KMH;
    step(coastCar.v, null, 0.5, { throttle: 1, steer: 0, handbrake: false });
    step(brakeCar.v, null, 0.5, { throttle: -1, steer: 0, handbrake: false });
    step(bothCar.v, null, 0.5, { throttle: -1, steer: 0, handbrake: true });
    assert.ok(brakeCar.v.speed < coastCar.v.speed - 1, `${label}: braking at high speed in woods must decelerate faster than throttle (${brakeCar.v.speed.toFixed(2)} vs ${coastCar.v.speed.toFixed(2)} m/s)`);
    assert.ok(bothCar.v.speed < brakeCar.v.speed - 0.5, `${label}: adding handbrake must strengthen fast-entry braking (${(bothCar.v.speed * KMH).toFixed(2)} vs ${(brakeCar.v.speed * KMH).toFixed(2)} km/h)`);
  }

  for (const [label, bankGrade] of [['flat', 0], ['60% downhill', 0.6]]) {
    const gravelToWoods = makeTerrain({
      canopy: x => (x > 12 ? 8 : 0),
      roadDist: x => (x > 12 ? 20 : 0),
      height: x => (x > 12 ? -(x - 12) * bankGrade : 0),
    });
    gravelToWoods.surfaceAt = (x, _z) => ({
      ground: x > 12 ? -(x - 12) * bankGrade : 0,
      kind: x > 12 ? 0 : 3,
      roadDist: x > 12 ? 20 : 0,
      halfWidth: 5,
      canopy: x > 12 ? 8 : 0,
      level: 8,
      bridge: false,
      washboard: false,
      gravel: x <= 12,
    });
    const { v: drifter } = makeVehicle(CAR_SPEC, gravelToWoods, { x: 0, z: 0, heading: Math.PI / 2 });
    drifter.vx = drifter.speed = 45 / KMH;
    step(drifter, null, 0.35, { throttle: 1, steer: 1, handbrake: true, touch: true });
    assert.ok(drifter.drift.active, `${label}: setup must enter a real gravel drift before hitting woods`);
    let minDriftExitKmh = Infinity;
    step(drifter, null, 5, { throttle: 1, steer: 0, handbrake: false, touch: true }, () => {
      if (drifter.surfaceName === 'brush') minDriftExitKmh = Math.min(minDriftExitKmh, drifter.speed * KMH);
    });
    assert.equal(drifter.surfaceName, 'brush', `${label}: drifter must reach woods`);
    assert.ok(!drifter.drift.active, `${label}: woods must end the drift`);
    assert.ok(minDriftExitKmh >= 4.5, `${label}: drifting into woods must not stop dead (min ${minDriftExitKmh.toFixed(2)} km/h)`);
    assert.ok(drifter.speed * KMH >= 4.8 && drifter.speed * KMH <= 5.15, `${label}: post-drift woods crawl must hold ~5 km/h (got ${(drifter.speed * KMH).toFixed(2)} km/h)`);
  }
  console.log('PASS brake-and-drift', 'flat + 75% downhill brake/handbrake + gravel-to-woods drift');
}

// 3. Solid obstacles (tree trunk and wider building wall) inside woods stay solid,
//    with measured <5 m/s crawl hits costing $0 and >=5 m/s fast hits costing $22 bumper clips.
{
  for (const [label, solid, faceX] of [
    ['trunk', { x: 5, z: 0, half: 0.25, halfWidth: 0.25, heading: Math.PI / 2 }, 4.75],
    ['building-wall', { x: 5, z: 0, half: 0.5, halfWidth: 3, heading: Math.PI / 2 }, 4.5],
  ]) {
    const { v } = makeVehicle(CAR_SPEC, makeTerrain(), { x: 0, z: 0, heading: Math.PI / 2 });
    const crawlDmg = new Damage();
    v.damageActive = true;
    v.damage = crawlDmg;
    let impacts = 0, peakCrawlHit = 0;
    const origImpact = v.onSolidImpact.bind(v);
    v.onSolidImpact = (spd) => { impacts++; peakCrawlHit = Math.max(peakCrawlHit, spd); origImpact(spd); };
    step(v, null, 8, { throttle: 1, steer: 0, handbrake: false }, () => {
      pushOut(v, [solid]);
    });
    const noseX = v.x + Math.max(...CAR_SPEC.envelope.circles) + CAR_SPEC.envelope.radius;
    assert.ok(noseX <= faceX + 0.05, `${label}: must stop 5 km/h crawl in woods (nose x=${noseX.toFixed(2)} vs face x=${faceX})`);
    assert.ok(impacts > 0 && peakCrawlHit >= 1.2 && peakCrawlHit <= 1.5, `${label}: crawl hit speed must match ~5 km/h (got ${peakCrawlHit.toFixed(2)} m/s, impacts=${impacts})`);
    assert.equal(crawlDmg.total, 0, `${label}: 5 km/h crawl hit (<5 m/s) must cost $0 per damage rules (got $${crawlDmg.total})`);

    const { v: fast } = makeVehicle(CAR_SPEC, makeTerrain(), { x: 0, z: 0, heading: Math.PI / 2 });
    const fastDmg = new Damage();
    fast.damageActive = true;
    fast.damage = fastDmg;
    let peakFastHit = 0;
    const origFast = fast.onSolidImpact.bind(fast);
    fast.onSolidImpact = (spd) => { peakFastHit = Math.max(peakFastHit, spd); origFast(spd); };
    fast.vx = fast.speed = 35 / KMH;
    step(fast, null, 1, { throttle: 1, steer: 0, handbrake: false }, () => {
      pushOut(fast, [solid]);
    });
    const fastNose = fast.x + Math.max(...CAR_SPEC.envelope.circles) + CAR_SPEC.envelope.radius;
    assert.ok(fastNose <= faceX + 0.05, `${label}: must stop fast woods entry (nose x=${fastNose.toFixed(2)})`);
    assert.ok(peakFastHit >= 5, `${label}: fast entry impact must exceed 5 m/s threshold (got ${peakFastHit.toFixed(2)} m/s)`);
    assert.equal(fastDmg.total, 22, `${label}: fast hit (>=5 m/s) must trigger $22 bumper clip repair (got $${fastDmg.total})`);
    console.log('PASS solid-in-woods', label, `crawlHit=${peakCrawlHit.toFixed(2)}m/s($${crawlDmg.total}) fastHit=${peakFastHit.toFixed(2)}m/s($${fastDmg.total})`);
  }
}

// 4. Driving off pavement down into a deep 1.2 m wooded roadside ditch beside a house, crawling along it, and backing out:
//    causes zero repair damage and zero lawn ruts/complaints.
{
  const ditchTerrain = makeTerrain({
    kind: x => (Math.abs(x) <= 3.5 ? 2 : 0),
    height: (x, _z) => (x <= 3.5 ? 0 : Math.max(-1.2, -(x - 3.5) * 0.6)),
    canopy: (x, _z) => (x <= 3.5 ? 0 : 8),
    roadDist: (x, _z) => Math.max(0, Math.abs(x)),
  });
  const ditchRoads = {
    nearest: (_x, z, _r, filter) => {
      const road = { id: 1, kind: 2, bridge: false, halfWidth: 3.5, pts: [[0, -200], [0, 200]] };
      if (filter && !filter(road)) return null;
      return { x: 0, z, dist: Math.abs(_x), heading: 0, road, seg: 0, t: (z + 200) / 400 };
    },
    deckHeight: () => null,
    roads: [],
  };
  const { v } = makeVehicle(CAR_SPEC, ditchTerrain, { x: 3.4, z: 0, heading: Math.PI / 2, roads: ditchRoads });
  const dmg = new Damage();
  v.damageActive = true;
  v.damage = dmg;
  let lawnCalls = 0;
  const ruts = new Ruts(ditchTerrain, [{ id: 1, kind: 'house', x: 10, y: 0 }], [0, 0], false, () => { lawnCalls++; });
  // Start on pavement, crawl off onto the 60% wooded bank into the 1.2 m deep ditch, then reverse back onto pavement.
  step(v, null, dt, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(v.surfaceName, 'pavement', 'ditch fixture must start on pavement');
  step(v, null, 5, { throttle: 1, steer: 0, handbrake: false }, i => {
    if (i % 2 === 0) ruts.update(v, i * dt);
  });
  assert.equal(v.surfaceName, 'brush', 'ditch descent must stay in brush');
  assert.ok(v.y <= -1.15, `car must reach 1.2 m ditch bottom (y=${v.y.toFixed(2)})`);
  step(v, null, 6, { throttle: -1, steer: 0, handbrake: false }, i => {
    if (i % 2 === 0) ruts.update(v, (600 + i) * dt);
  });
  assert.ok(v.x < 3.5 && v.surfaceName === 'pavement', `car must back out of 1.2 m wooded ditch onto pavement (x=${v.x.toFixed(2)}, surf=${v.surfaceName})`);
  assert.equal(dmg.total, 0, `5 km/h wooded ditch descent and exit must incur $0 repair damage (got $${dmg.total})`);
  assert.equal(ruts.count, 0, `woods ditch crawl must leave 0 lawn ruts (got ${ruts.count})`);
  assert.equal(lawnCalls, 0, `woods ditch crawl must trigger 0 lawn complaints (got ${lawnCalls})`);
  console.log('PASS woods-scoring', 'ditchDepth=1.2m descent+exit speed=5km/h damage=$0 ruts=0 complaints=0');
}

// 5. Horse (pace + steep-slope park threshold) and dirt bike keep their own brush behavior untouched.
{
  const t = makeTerrain();
  const { v: horse } = makeVehicle(HORSE_SPEC, t, { x: 0, z: 0, heading: Math.PI / 2 });
  step(horse, null, 8, { throttle: 1, steer: 0, handbrake: false });
  const expectedHorse = horseSpeedLimit('brush', 0);
  assert.ok(Math.abs(horse.speed - expectedHorse) < 0.05, `horse must keep its brush pace ${expectedHorse.toFixed(2)} m/s (got ${horse.speed.toFixed(2)})`);

  // Preserved surf.roll = 0.5 keeps the horse parked on a 30% brush slope when throttle is 0.
  const { v: parkedHorse } = makeVehicle(HORSE_SPEC, makeTerrain({ height: x => -x * 0.3 }), { x: 0, z: 0, heading: Math.PI / 2 });
  step(parkedHorse, null, 2, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(parkedHorse.speed, 0, `horse must stay parked on 30% brush slope with throttle 0 (got ${parkedHorse.speed})`);

  const bike = new BikeRide({ root: new THREE.Group(), pose() {}, driverEye: node() }, t, emptyRoads, -100);
  assert.ok(bike.place(0, 0, Math.PI / 2));
  step(bike, null, 8, { throttle: 1, steer: 0, handbrake: false });
  assert.ok(bike.speed * KMH > 30, `dirt bike must keep its Sugar Camp brush pace (got ${(bike.speed * KMH).toFixed(1)} km/h)`);
  console.log('PASS horse-and-bike', `horse=${(horse.speed * KMH).toFixed(1)} km/h parked=0 bike=${(bike.speed * KMH).toFixed(1)} km/h`);
}
