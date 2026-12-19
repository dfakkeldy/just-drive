// Pure Node rules + real Vehicle/StuntTracker/Damage/ScoreBook/RolloverFeedback checks for car rollover.
// Bundled and run by tools/rollover-rules-mutations.mjs, never directly without bundling.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CattleRustling } from '../web/src/cattle-rustling.ts';
import { Animals } from '../web/src/animals.ts';
import {
  LAND_MIN_VY, LAND_PITCH_REL, LAND_ROLL_REL, LAND_SIDEWAYS_SPEED, LAND_SLOPE_ROLL,
  ROLLOVER_BASE, ROLLOVER_COOLDOWN, ROLLOVER_KIND, ROLLOVER_ROOF_BONUS,
  Rollover, evaluateLandingRollover, rolloverActionHint, rolloverHeadline, rolloverLift, rolloverSize,
} from '../web/src/rollover-rules.ts';
import { RolloverFeedback } from '../web/src/rollover-feedback.ts';
import { Vehicle } from '../web/src/vehicle.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
import { SXS_SPEC } from '../web/src/sxs.ts';
import { HORSE_SPEC } from '../web/src/horse.ts';
import { BIKE_SPEC } from '../web/src/bike.ts';
import { BikeRide } from '../web/src/bike-ride.ts';
import { Damage, REPAIRS } from '../web/src/damage-rules.ts';
import { StuntTracker, isCleanLanding } from '../web/src/stunt-score-rules.ts';
import { ScoreStream } from '../web/src/score-events.ts';
import { ScoreBook, offenceLabel, scores } from '../web/src/score-rules.ts';
import { judgePost, replay, wireEvent } from '../web/src/board-rules.ts';
import { DAILY_LIMIT, dailyPlan, drawCard, supplyFor } from '../web/src/daily-rules.ts';
import { FLAG, LIMIT, checkState, encodeState } from '../web/src/mp/wire.ts';
import { Net } from '../web/src/mp/net.ts';
import { Meter, hello, judge, takeSeat } from '../server/src/room.ts';

let passed = 0;
const ok = (name, fn) => { fn(); passed++; };
const dt = 1 / 120;

function makeRig() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  return {
    root, body,
    wheels: { fl: new THREE.Group(), fr: new THREE.Group(), rl: new THREE.Group(), rr: new THREE.Group() },
    steer: { fl: new THREE.Group(), fr: new THREE.Group() },
    driverEye: new THREE.Object3D(),
    brakeLights: [],
    pose() {},
  };
}

function makeWorld({ heightAt = () => 20, surfaceAt, seaLevel = 0 } = {}) {
  const terrain = {
    heightAt,
    meshHeightAt: heightAt,
    withContactHeight: (_, fn) => fn(),
    surfaceAt: surfaceAt ?? ((x, z) => ({
      kind: 1, ground: heightAt(x, z), roadDist: 0, halfWidth: 20, canopy: 0, level: 8, washboard: false,
    })),
  };
  const road = { id: 1, kind: 1, halfWidth: 20, pts: [[0, 200], [0, -2000]] };
  const roads = { deckHeight: () => null, nearest: (x, z) => ({ x: 0, z, dist: Math.abs(x), heading: 0, seg: 0, t: 0, road }) };
  return { terrain, roads, seaLevel };
}

ok('clean landings, straight flat ramps and small bumps stay upright', () => {
  // Clean flat jump
  assert.equal(evaluateLandingRollover({
    roll: 0.05, pitch: 0.12, slopeR: 0, slopeF: 0, wheelDiff: 0.05, track: 1.57,
    touchdownVy: 4.5, forwardSpeed: 18, sidewaysSpeed: 0.5, hardLanded: false,
  }), null, 'clean jump never rolls');
  // Works-yard-style straight flat hard landing (SLIP_RAMP): hardLanded=true, shock damage, but flat and level
  assert.equal(evaluateLandingRollover({
    roll: 0.02, pitch: 0.18, slopeR: 0, slopeF: 0, wheelDiff: 0.04, track: 1.57,
    touchdownVy: 7.2, forwardSpeed: 22, sidewaysSpeed: 0.2, hardLanded: true,
  }), null, 'straight flat hard landing never rolls');
  // Washboard hop: tiny downward speed
  assert.equal(evaluateLandingRollover({
    roll: 0.5, pitch: 0.6, slopeR: 0, slopeF: 0, wheelDiff: 0.8, track: 1.57,
    touchdownVy: LAND_MIN_VY - 0.5, forwardSpeed: 16, sidewaysSpeed: 1, hardLanded: false,
  }), null, 'small hop never rolls');
});

ok('bad landings (large roll, large pitch, one side hitting first, sideways touchdown) roll onto side or roof', () => {
  // Large roll mismatch at high speed -> roof
  const roof = evaluateLandingRollover({
    roll: -0.62, pitch: 0.05, slopeR: 0, slopeF: 0, wheelDiff: 0.1, track: 1.57,
    touchdownVy: 5.0, forwardSpeed: 17, sidewaysSpeed: 0, hardLanded: true,
  });
  assert.ok(roof && roof.pose === 'roof' && roof.dir === -1 && roof.cause === 'landing', JSON.stringify(roof));

  // Moderate roll mismatch at lower speed -> side
  const side = evaluateLandingRollover({
    roll: LAND_ROLL_REL + 0.03, pitch: 0, slopeR: 0, slopeF: 0, wheelDiff: 0.1, track: 1.57,
    touchdownVy: LAND_MIN_VY + 0.2, forwardSpeed: 7.5, sidewaysSpeed: 0, hardLanded: false,
  });
  assert.ok(side && side.pose === 'side' && side.dir === 1, JSON.stringify(side));

  // One side hitting a steep bank first (left side high -> slopeR < 0 -> rolls right dir = -1)
  const bank = evaluateLandingRollover({
    roll: 0, pitch: 0, slopeR: -(LAND_SLOPE_ROLL + 0.06), slopeF: 0, wheelDiff: 0.95, track: 1.57,
    touchdownVy: 4.0, forwardSpeed: 14, sidewaysSpeed: 0, hardLanded: false,
  });
  assert.ok(bank && bank.dir === -1, JSON.stringify(bank));

  // Steep nose pitch against ground
  const pitch = evaluateLandingRollover({
    roll: 0, pitch: -(LAND_PITCH_REL + 0.08), slopeR: 0, slopeF: 0, wheelDiff: 0, track: 1.57,
    touchdownVy: 4.5, forwardSpeed: 15, sidewaysSpeed: 0, hardLanded: false,
  });
  assert.ok(pitch && pitch.cause === 'landing', JSON.stringify(pitch));

  // Hard sideways touchdown at speed
  const sideways = evaluateLandingRollover({
    roll: 0, pitch: 0, slopeR: 0.28, slopeF: 0, wheelDiff: 0.2, track: 1.57,
    touchdownVy: 4.0, forwardSpeed: 8, sidewaysSpeed: LAND_SIDEWAYS_SPEED + 1.5, hardLanded: false,
  });
  assert.ok(sideways && sideways.dir === -1, JSON.stringify(sideways));
});

ok('hard sideways trip at speed rolls off-road; normal drift, kerbs, low-speed ditches and washboard never roll', () => {
  // Fast sideways slide into a steep off-road ditch bank trips after hold
  const r = new Rollover();
  let tripped = false;
  for (let i = 0; i < 12 && !tripped; i++) {
    tripped = r.checkTrip({ dt, forwardSpeed: 10, sidewaysSpeed: 10.5, slopeR: 0.46, onRoad: false, drifting: false, surface: 'grass' }, 0.1, 0, 10, 20);
  }
  assert.equal(tripped, true, 'fast sideways slide into steep off-road bank trips');
  assert.equal(r.active, true);
  assert.equal(r.rollDir, -1, 'sliding right trips roof to the right (-1)');

  // Washboard on road: never trips even with extreme synthetic inputs
  const wash = new Rollover();
  for (let i = 0; i < 60; i++) {
    assert.equal(wash.checkTrip({ dt, forwardSpeed: 16, sidewaysSpeed: 11, slopeR: 0.65, onRoad: true, drifting: false, surface: 'washboard' }, 0, 0, 0, 0), false);
  }
  assert.equal(wash.active, false, 'washboard road never trips');

  // Active drift on road: never trips
  const driftRoad = new Rollover();
  for (let i = 0; i < 60; i++) {
    assert.equal(driftRoad.checkTrip({ dt, forwardSpeed: 18, sidewaysSpeed: 12, slopeR: 0.65, onRoad: true, drifting: true, surface: 'gravel' }, 0, 0, 0, 0), false);
  }
  assert.equal(driftRoad.active, false, 'active road drift never trips');

  // Kerb (~0.15 m across 1.57 m -> 0.095 rad) at high speed: never trips
  const kerb = new Rollover();
  for (let i = 0; i < 60; i++) {
    assert.equal(kerb.checkTrip({ dt, forwardSpeed: 18, sidewaysSpeed: 11, slopeR: 0.12, onRoad: false, drifting: false, surface: 'pavement' }, 0, 0, 0, 0), false);
  }
  assert.equal(kerb.active, false, 'kerb never trips');

  // Steep ditch at low speed: never trips
  const slowDitch = new Rollover();
  for (let i = 0; i < 60; i++) {
    assert.equal(slowDitch.checkTrip({ dt, forwardSpeed: 6, sidewaysSpeed: 5, slopeR: 0.60, onRoad: false, drifting: false, surface: 'grass' }, 0, 0, 0, 0), false);
  }
  assert.equal(slowDitch.active, false, 'low-speed ditch never trips');
});

ok('real Vehicle ordinary turns, real handbrake drift and real Mabou Mines washboard never roll', () => {
  // 1. Washboard road at speed with weaving
  const washWorld = makeWorld({
    heightAt: () => 25,
    surfaceAt: (_x, _z) => ({ kind: 3, ground: 25, roadDist: 0, halfWidth: 6, canopy: 0, level: 8, washboard: true, gravel: true }),
  });
  const carWash = new Vehicle(makeRig(), washWorld.terrain, washWorld.roads, 0, CAR_SPEC);
  carWash.assist = 0;
  carWash.place(0, 0, 0);
  carWash.vz = -18; carWash.speed = 18;
  for (let i = 0; i < 600; i++) {
    carWash.update(dt, { throttle: 1, steer: Math.sin(i * 0.05) * 0.8, handbrake: false });
    assert.equal(carWash.flipped, false, `washboard step ${i} stayed upright`);
  }

  // 2. Real handbrake drift on gravel at speed
  const gravelWorld = makeWorld({
    heightAt: () => 25,
    surfaceAt: (_x, _z) => ({ kind: 3, ground: 25, roadDist: 0, halfWidth: 20, canopy: 0, level: 8, washboard: false, gravel: true }),
  });
  const carDrift = new Vehicle(makeRig(), gravelWorld.terrain, gravelWorld.roads, 0, CAR_SPEC);
  carDrift.assist = 0;
  carDrift.place(0, 0, 0);
  carDrift.vz = -20; carDrift.speed = 20;
  let sawDrift = false;
  for (let i = 0; i < 360; i++) {
    const handbrake = i < 40;
    const steer = i < 40 ? 1 : -0.6;
    carDrift.update(dt, { throttle: 1, steer, handbrake });
    if (carDrift.drift.active) sawDrift = true;
    assert.equal(carDrift.flipped, false, `drift step ${i} stayed upright`);
  }
  assert.equal(sawDrift, true, 'real drift actually happened during test');

  // 3. Normal hard turns on pavement
  const pavedWorld = makeWorld();
  const carTurn = new Vehicle(makeRig(), pavedWorld.terrain, pavedWorld.roads, 0, CAR_SPEC);
  carTurn.assist = 0;
  carTurn.place(0, 0, 0);
  carTurn.vz = -22; carTurn.speed = 22;
  for (let i = 0; i < 400; i++) {
    carTurn.update(dt, { throttle: 1, steer: i < 200 ? 1 : -1, handbrake: false });
    assert.equal(carTurn.flipped, false, `turn step ${i} stayed upright`);
  }
});

ok('rolloverLift keeps every hull point flush on flat and sloped banks (side and roof, zero sink, zero float)', () => {
  assert.equal(rolloverLift(0, 0), 0, 'upright level needs zero lift');
  const sideLift = rolloverLift(Math.PI / 2, 0);
  const roofLift = rolloverLift(Math.PI, 0);
  assert.ok(sideLift >= 0.88 && sideLift <= 1.0, `side lift ${sideLift}`);
  assert.ok(roofLift >= 1.60 && roofLift <= 1.72, `roof lift ${roofLift}`);
  assert.equal(rolloverLift(-Math.PI / 2, 0), sideLift, 'symmetric left/right side lift');
  assert.equal(rolloverLift(-Math.PI, 0), roofLift, 'symmetric left/right roof lift');

  // Verify exact clearance on a 0.6 rad bank for both roof and side rollovers (zero underground sink, zero float).
  const hull = [
    [-0.88, 0.0, -1.31], [0.88, 0.0, -1.31], [-0.88, 0.0, 1.31], [0.88, 0.0, 1.31],
    [-0.91, 0.55, -1.60], [0.91, 0.55, -1.60], [-0.91, 0.55, 1.60], [0.91, 0.55, 1.60],
    [-0.91, 1.08, -1.20], [0.91, 1.08, -1.20], [-0.91, 1.08, 1.20], [0.91, 1.08, 1.20],
    [-0.75, 1.64, -0.50], [0.75, 1.64, -0.50], [-0.75, 1.64, 1.80], [0.75, 1.64, 1.80],
    [-0.80, 0.95, -2.20], [0.80, 0.95, -2.20], [-0.80, 1.05, 2.15], [0.80, 1.05, 2.15],
  ];
  const minHullClearance = (roll, pitch, slopeF, slopeR) => {
    const lift = rolloverLift(roll, pitch, slopeF, slopeR);
    const sr = Math.sin(roll), cr = Math.cos(roll), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const tanF = Math.tan(slopeF), tanR = Math.tan(slopeR);
    let best = Infinity;
    for (const [lx, ly, lz] of hull) {
      const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr;
      const yh = lift + y1 * cp - lz * sp, zh = y1 * sp + lz * cp;
      const clear = yh - (x1 * tanR - zh * tanF);
      if (clear < best) best = clear;
    }
    return best;
  };
  for (const slopeR of [0.6, -0.6]) {
    const roofClear = minHullClearance(slopeR + Math.PI, 0, 0, slopeR);
    const sideClear = minHullClearance(slopeR + Math.PI / 2, 0, 0, slopeR);
    assert.ok(Math.abs(roofClear) < 1e-6, `roof on ${slopeR} rad bank sits flush (minClear=${roofClear})`);
    assert.ok(Math.abs(sideClear) < 1e-6, `side on ${slopeR} rad bank sits flush (minClear=${sideClear})`);
  }

  // Real Vehicle settled on a 0.6 rad bank keeps root.position.y lifted above the sloped plane
  const bankSlope = 0.6, tanBank = Math.tan(bankSlope);
  const bankWorld = makeWorld({
    heightAt: (x) => 30 + x * tanBank,
    surfaceAt: (x) => ({ kind: 0, ground: 30 + x * tanBank, roadDist: 20, halfWidth: 5, canopy: 0, level: 8, washboard: false }),
  });
  const bankRig = makeRig();
  const bankCar = new Vehicle(bankRig, bankWorld.terrain, bankWorld.roads, 0, CAR_SPEC);
  bankCar.place(0, 0, 0);
  bankCar.airborne = true; bankCar.y = 30.4; bankCar.vy = -5.5; bankCar.vz = -16; bankCar.speed = 16; bankCar.roll = -0.5;
  for (let i = 0; i < 180; i++) bankCar.update(dt, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(bankCar.flipped, true, 'rolled on 0.6 rad bank');
  // Measure actual world-space clearance of every hull point of bankRig.root against heightAt(wx, wz).
  bankRig.root.updateMatrixWorld(true);
  const worldPt = new THREE.Vector3();
  let minWorldClear = Infinity;
  for (const [lx, ly, lz] of hull) {
    worldPt.set(lx, ly, lz).applyMatrix4(bankRig.root.matrixWorld);
    const clear = worldPt.y - (30 + worldPt.x * tanBank);
    if (clear < minWorldClear) minWorldClear = clear;
  }
  assert.ok(minWorldClear >= -0.02, `no hull point sinks below 0.6 rad bank (minWorldClear=${minWorldClear})`);
  assert.ok(minWorldClear <= 0.08, `rolled car rests flush on 0.6 rad bank without floating (minWorldClear=${minWorldClear})`);
});

ok('real Vehicle car rolls from a bad landing, engine does nothing, stays over with no forced reset, one event only, and flipUpright restores driving', () => {
  const { terrain, roads, seaLevel } = makeWorld({ heightAt: () => 20 });
  const rig = makeRig();
  const v = new Vehicle(rig, terrain, roads, seaLevel, CAR_SPEC);
  const damage = new Damage();
  v.damage = damage;
  v.damageActive = true;
  v.assist = 0;
  v.place(0, 0, 0);

  // Set up an airborne tilted landing at speed onto flat ground
  v.airborne = true;
  v.y = 20.4;
  v.vy = -5.5;
  v.vz = -16;
  v.vx = 0;
  v.speed = 16;
  v.roll = -0.65;
  v.pitch = 0.08;

  // Step through touchdown and 12 seconds of lying on the roof with full throttle held
  const events = [];
  for (let i = 0; i < 12 * 120; i++) {
    v.update(dt, { throttle: 1, steer: 1, handbrake: false });
    const ev = v.takeRollover();
    if (ev) events.push(ev);
    assert.ok(v.y >= 19.85, `car never falls through ground (y=${v.y})`);
  }

  assert.equal(v.flipped, true, 'car stays flipped after 12 seconds (no forced reset)');
  assert.equal(v.rollover.settled, true, 'car settled on its roof');
  assert.equal(v.rollover.targetPose, 'roof');
  assert.ok(v.rollover.overSeconds > 11.5, 'overSeconds keeps counting without auto-reset');
  assert.equal(Math.hypot(v.vx, v.vz), 0, 'engine does nothing: car slid to a full stop despite full throttle');
  assert.ok(Math.abs(Math.abs(v.roll) - Math.PI) < 0.08, `resting upside down (roll=${v.roll})`);
  assert.ok(rig.root.position.y >= 20 + 1.55, `visual root lifted above ground (root.y=${rig.root.position.y})`);
  assert.equal(events.length, 1, 'one rollover gives at most one score event');
  assert.equal(events[0].pose, 'roof');
  assert.equal(events[0].cause, 'landing');

  // Damage uses only existing damage-rules.ts repair IDs
  assert.ok(damage.items.length > 0, 'rollover applies existing damage');
  for (const item of damage.items) assert.ok(Object.hasOwn(REPAIRS, item.id), `known repair ${item.id}`);

  // Flip upright on the same spot
  const xBefore = v.x, zBefore = v.z, hBefore = v.heading;
  assert.equal(v.flipUpright(), true, 'flipUpright succeeds on dry ground');
  assert.equal(v.flipped, false, 'car is upright again');
  assert.ok(Math.hypot(v.x - xBefore, v.z - zBefore) < 1e-6, 'car flipped upright on the same spot');
  assert.equal(v.heading, hBefore);
  assert.ok(Math.abs(v.roll) < 0.01 && Math.abs(v.pitch) < 0.01, 'level on flat ground');
  assert.ok(Math.abs(rig.root.position.y - 20) < 0.01, 'root back at wheel ground height');

  // Car drives normally again after flip
  for (let i = 0; i < 120; i++) v.update(dt, { throttle: 1, steer: 0, handbrake: false });
  assert.ok(v.speed > 3.5, `car accelerates normally after flip (speed=${v.speed})`);
  assert.equal(v.flipped, false);
});

ok('hard landing uses incoming sideways speed (not damped by landingSideways) and flipUpright honours placementGuard and wheel support', () => {
  const { terrain, roads, seaLevel } = makeWorld({ heightAt: () => 20 });
  const v = new Vehicle(makeRig(), terrain, roads, seaLevel, CAR_SPEC);
  v.assist = 0;
  v.place(0, 0, 0);
  // Flat touchdown from a hard drop (peak 22 -> ground 20 > LANDING_DROP 1.25) with sideways speed 7.5 m/s and vy = -6 m/s:
  // If landingSideways (0.6) damped vl before rollover evaluation, vl would drop to 4.5 m/s (< LAND_SIDEWAYS_SPEED) and miss the rollover.
  v.airborne = true;
  v.y = 22.0; v.vy = -6.0; v.vx = 7.5; v.vz = -4.0; v.speed = 4.0; v.roll = 0; v.pitch = 0;
  for (let i = 0; i < 60 && !v.flipped; i++) v.update(dt, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(v.flipped, true, 'hard sideways landing rolls using incoming touchdown velocity');

  // placementGuard rejection must make flipUpright() refuse so caller falls back to respawn().
  let guardCalls = 0;
  v.placementGuard = () => { guardCalls++; return false; };
  assert.equal(v.flipUpright(), false, 'placementGuard rejection blocks flipUpright');
  assert.equal(guardCalls, 1, 'placementGuard was consulted');
  assert.equal(v.flipped, true, 'car remains flipped until fallback rescue');

  // Missing wheel support must also make flipUpright() refuse (no silent centre-height substitution).
  v.placementGuard = null;
  const origHeight = terrain.heightAt;
  terrain.heightAt = (x, z) => (x > v.x + 0.5 ? null : origHeight(x, z));
  assert.equal(v.flipUpright(), false, 'unsupported right wheels refuse flipUpright');
  terrain.heightAt = origHeight;
  assert.equal(v.flipUpright(), true, 'once supported and allowed, flipUpright succeeds');
});

ok('multiplayer relays car rollover pose to peers and stays backward-compatible with older rooms', () => {
  // 1. Modern server advertising hello.rollover: true relays FLAG.rolled + encoded rollOffset to peers.
  const seatA = takeSeat([]), seatB = takeSeat([seatA]);
  const meterA = new Meter();
  let clock = 1000;
  const makeFakeSocket = () => {
    const sent = [];
    return {
      binaryType: 'arraybuffer', readyState: 1, sent,
      send(data) { sent.push(data); },
      close() { this.readyState = 3; },
      onopen: null, onmessage: null, onclose: null, onerror: null,
    };
  };
  const sockA = makeFakeSocket(), sockB = makeFakeSocket();
  const netA = new Net({ urls: ['ws://test'], now: () => clock, socket: () => sockA });
  const netB = new Net({ urls: ['ws://test'], now: () => clock, socket: () => sockB });
  const localA = { x: 10, z: -20, heading: 0, vx: 0, vz: 0, air: 0, steer: -LIMIT.steer, flags: FLAG.rolled };
  netA.report(localA, clock, false);
  netB.report({ x: 0, z: 0, heading: 0, vx: 0, vz: 0, air: 0, steer: 0, flags: 0 }, clock, false);
  sockA.onmessage({ data: hello(seatA, 'world', [seatB]) });
  sockB.onmessage({ data: hello(seatB, 'world', [seatA]) });
  clock += 300;
  netA.report(localA, clock, false);
  const binA = sockA.sent.filter(m => m instanceof ArrayBuffer);
  assert.equal(binA.length, 1, 'client A sent rolled state');
  const verdict = judge(seatA, meterA, binA[0], clock, 40000);
  assert.ok('relay' in verdict, 'room accepts and relays FLAG.rolled');
  sockB.onmessage({ data: verdict.relay });
  clock += 400;
  const views = netB.views(clock);
  assert.equal(views.length, 1);
  assert.ok((views[0].flags & FLAG.rolled) !== 0, 'peer B sees FLAG.rolled');
  assert.ok(Math.abs(views[0].steer - (-LIMIT.steer)) < 0.02, `peer B receives encoded roll angle (${views[0].steer})`);

  // When client A flips upright, peer B receives cleared FLAG.rolled.
  clock += 300;
  netA.report({ ...localA, flags: 0, steer: 0 }, clock, false);
  const upBin = sockA.sent.filter(m => m instanceof ArrayBuffer).at(-1);
  const upVerdict = judge(seatA, meterA, upBin, clock, 40000);
  assert.ok('relay' in upVerdict);
  sockB.onmessage({ data: upVerdict.relay });
  clock += 400;
  const viewsUp = netB.views(clock);
  assert.equal((viewsUp[0].flags & FLAG.rolled), 0, 'peer B sees car upright again');

  // 2. Older server without hello.rollover: client strips FLAG.rolled and zeroes rolled steer so legacy checkState accepts it.
  const sockOld = makeFakeSocket();
  const netOld = new Net({ urls: ['ws://legacy'], now: () => clock, socket: () => sockOld });
  netOld.report(localA, clock, false);
  sockOld.onmessage({ data: JSON.stringify({ t: 'hello', v: 1, id: 9, name: 'Old 1', hue: 0, room: 'world', cap: 24, peers: [] }) });
  clock += 300;
  netOld.report(localA, clock, false);
  const oldBin = sockOld.sent.filter(m => m instanceof ArrayBuffer).at(-1);
  assert.ok(oldBin, 'legacy client sent state');
  const oldView = new DataView(oldBin);
  assert.equal(oldView.getUint8(2) & FLAG.rolled, 0, 'FLAG.rolled stripped for older server');
  assert.equal(oldView.getInt8(3), 0, 'encoded roll steer zeroed for older server');
  // Unknown bit 128 is still rejected by checkState.
  const bad = encodeState({ flags: 0, steer: 0, heading: 0, t: 10, x: 0, z: 0, vx: 0, vz: 0, air: 0 });
  new DataView(bad).setUint8(2, 128);
  assert.equal(checkState(bad, 40000), null, 'bit 128 remains unknown and rejected');
});

ok('car only: truck, trailer-towing truck, SxS, horse, bike and AI/Boss car never roll over', () => {
  const { terrain, roads, seaLevel } = makeWorld({ heightAt: () => 20 });
  for (const [name, spec, setup] of [
    ['truck', TRUCK_SPEC, () => {}],
    ['towing truck', TRUCK_SPEC, v => { v.towLoad = { mass: 2300, brakeShare: 0.25, dragShare: 0.25, driveMassShare: 0.7 }; }],
    ['sxs', SXS_SPEC, () => {}],
    ['horse', HORSE_SPEC, () => {}],
    ['AI/Boss car', CAR_SPEC, v => { v.canDrift = false; }],
    ['disabled car', CAR_SPEC, v => { v.canRollover = false; }],
  ]) {
    const v = new Vehicle(makeRig(), terrain, roads, seaLevel, spec);
    setup(v);
    v.place(0, 0, 0);
    v.airborne = true; v.y = 20.4; v.vy = -6; v.vz = -18; v.speed = 18; v.roll = -0.8;
    for (let i = 0; i < 60; i++) v.update(dt, { throttle: 0, steer: 0, handbrake: false });
    assert.equal(v.flipped, false, `${name} must not roll over`);
  }
  const bike = new BikeRide(makeRig(), terrain, roads, seaLevel, BIKE_SPEC);
  assert.equal(bike.flipped, false);
  assert.equal(bike.canRollover, false);
  assert.equal(bike.flipUpright(), false);
  assert.equal(bike.takeRollover(), null);
});

ok('rolled car in water gets usual rescue, and wet flipUpright falls back cleanly', () => {
  // Dry road at z >= 0 (y = 10), deep sea at z < -5 (y = -4, seaLevel = 0)
  const heightAt = (_x, z) => z < -5 ? -4 : 10;
  const surfaceAt = (x, z) => ({
    kind: z < -5 ? 0 : 1, ground: heightAt(x, z), roadDist: 0, halfWidth: 10, canopy: 0, level: 8, washboard: false, water: z < -5 ? 1 : 0,
  });
  const road = { id: 1, kind: 1, halfWidth: 10, pts: [[0, 100], [0, 0]] };
  const roads = { deckHeight: () => null, nearest: (x, z) => ({ x: 0, z: Math.max(0, z), dist: Math.hypot(x, Math.min(0, z)), heading: 0, seg: 0, t: 0, road }) };
  const terrain = { heightAt, withContactHeight: (_, fn) => fn(), surfaceAt };
  const v = new Vehicle(makeRig(), terrain, roads, 0, CAR_SPEC);
  v.place(0, 20, 0);
  // Move into water and roll on touchdown
  v.x = 0; v.z = -10; v.y = -3.96; v.airborne = true; v.vy = -5.5; v.vz = -12; v.speed = 12; v.roll = -0.7;
  for (let i = 0; i < 10 && !v.flipped; i++) v.update(dt, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(v.flipped, true, 'rolled in water');
  // flipUpright must refuse wet spot so caller falls back to respawn()
  assert.equal(v.flipUpright(), false, 'wet flipUpright refuses so respawn rescues to dry road');
  // Waiting out water sink timer triggers usual respawn to dry ground
  for (let i = 0; i < 400 && v.flipped; i++) v.update(dt, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(v.flipped, false, 'water rescue cleared rollover');
  assert.ok(v.z >= -1 && v.y >= 9.5, `rescued onto dry road (z=${v.z}, y=${v.y})`);
});

ok('rollover is never a clean landing in stunt-score-rules.ts', () => {
  assert.equal(isCleanLanding({
    wheelsDown: true, pitchRel: 0, absPitch: 0, rollRel: 0, absRoll: 0,
    sideways: 0, touchdownVy: 2, hardLanded: false, impacted: false,
    sunk: false, crashed: false, rolled: false, atEdge: false,
  }), true, 'baseline clean landing');
  assert.equal(isCleanLanding({
    wheelsDown: true, pitchRel: 0, absPitch: 0, rollRel: 0, absRoll: 0,
    sideways: 0, touchdownVy: 2, hardLanded: false, impacted: false,
    sunk: false, crashed: false, rolled: true, atEdge: false,
  }), false, 'rolled landing is never clean');

  // Full StuntTracker flight that lands and rolls during settle window -> clean: false
  const tracker = new StuntTracker();
  const env = CAR_SPEC.envelope;
  let t = 0, x = 0;
  for (let i = 0; i < 80; i++) {
    t += dt; x += 20 * dt;
    const air = i < 65;
    const rolled = i >= 68;
    tracker.step(dt, t, {
      x, y: air ? 22 : 20, z: 0, vx: 20, vy: air ? -2 : 0, vz: 0,
      heading: Math.PI / 2, pitch: 0, roll: 0, speed: 20, airborne: air,
      groundY: 20, wheelsDown: true, slopePitch: 0, slopeRoll: 0,
      sunk: false, atEdge: false, crashed: false, rolled, placement: 0,
      eligible: true, place: 'route',
    }, env, []);
  }
  const evs = tracker.takeEvents();
  assert.equal(evs.length, 1, 'jump emitted');
  assert.equal(evs[0].kind, 'airtime');
  assert.equal(evs[0].jump.clean, false, 'rollover during settle cancels clean landing');
});

ok('rollover score event: single report, cooldown, protected places, Boss witness, ScoreBook & board-rules parity', () => {
  const stream = new ScoreStream();
  let clock = 5, place = 'route', subject = undefined, witnessed = false;
  const fb = new RolloverFeedback({
    score: stream,
    placeAt: () => place,
    subjectAt: () => subject,
    witness: () => witnessed,
    time: () => clock,
  }, () => {}, false);

  let pending = { pose: 'roof', cause: 'landing', speed: 16, x: 10, z: -20 };
  const fakeVehicle = {
    flipped: true,
    rollover: { targetPose: 'roof' },
    takeRollover() { const p = pending; pending = null; return p; },
  };
  fb.update(fakeVehicle, true, true, 'keyboard');
  fb.update(fakeVehicle, true, true, 'keyboard');
  assert.equal(stream.reported, 1, 'single rollover reports once');
  assert.equal(stream.recent[0].kind, ROLLOVER_KIND);
  assert.equal(stream.recent[0].rollover.pose, 'roof');

  // Inside cooldown: ignored
  clock += ROLLOVER_COOLDOWN * 0.5;
  pending = { pose: 'side', cause: 'trip', speed: 14, x: 12, z: -22 };
  fb.update(fakeVehicle, true, true, 'keyboard');
  assert.equal(stream.reported, 1, 'cooldown blocks rapid second rollover');

  // After cooldown, witnessed by Boss
  clock += ROLLOVER_COOLDOWN;
  witnessed = true;
  pending = { pose: 'side', cause: 'trip', speed: 14, x: 12, z: -22 };
  fb.update(fakeVehicle, true, true, 'keyboard');
  assert.equal(stream.reported, 2);
  assert.equal(stream.recent[1].witnessed, true);

  // ScoreBook points: roof > side, protected places & animals score 0
  const roofBook = new ScoreBook(), sideBook = new ScoreBook();
  const roofPts = roofBook.add({ kind: ROLLOVER_KIND, place: 'route', speed: 16, time: 5, rollover: { pose: 'roof', cause: 'landing', speed: 16, x: 0, z: 0 } }).points;
  const sidePts = sideBook.add({ kind: ROLLOVER_KIND, place: 'route', speed: 14, time: 5, rollover: { pose: 'side', cause: 'trip', speed: 14, x: 0, z: 0 } }).points;
  assert.equal(sidePts, ROLLOVER_BASE * 2);
  assert.equal(roofPts, Math.round(ROLLOVER_BASE * ROLLOVER_ROOF_BONUS * 2));
  assert.ok(roofPts > sidePts && rolloverSize('roof') === ROLLOVER_ROOF_BONUS && rolloverSize('side') === 1);
  assert.notEqual(offenceLabel(ROLLOVER_KIND), ROLLOVER_KIND);
  assert.equal(scores({ kind: ROLLOVER_KIND, place: 'church', speed: 16, time: 5 }), false);
  assert.equal(scores({ kind: ROLLOVER_KIND, place: 'route', speed: 16, time: 5, subject: 'animal' }), false);

  // Board wire format round-trip
  const wire = wireEvent(stream.recent[0]);
  assert.deepEqual(wire, ['rollover', 5, 1]);
  const date = '2026-11-17', now = Date.parse('2026-11-17T16:00:00Z');
  const plan = dailyPlan(date, 'mabou'), all = { boxes: true, lawns: true, relief: true, painter: true, fish: true };
  const squares = drawCard(plan.seed, supplyFor(plan, all));
  const r = replay(squares, [wire]);
  const v = judgePost({
    v: 1, area: 'mabou', date, seed: plan.seed, supply: all, events: [wire], played: DAILY_LIMIT,
    claim: { points: r.total, step: r.step, time: r.firedAt ?? DAILY_LIMIT, squares: r.filled },
    handle: 'Roof Down', device: 'AAAAAAAAAAAAAAAAAAAAAA',
  }, 'mabou', date, now);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.row.points, r.total);

  // Headlines & hints are concise for 390 px phones
  assert.equal(rolloverHeadline('roof'), 'On its roof.');
  assert.equal(rolloverHeadline('side'), 'On its side.');
  assert.match(rolloverActionHint('roof', 'touch'), /FLIP ME/);
  assert.match(rolloverActionHint('side', 'keyboard'), /Press R/);
  assert.match(rolloverActionHint('roof', 'gamepad'), /Press Back/);
});

ok('roof-mounted Highland bull dismounts safely during rollover and cattle prompts/actions stay off while overturned', () => {
  const { terrain, roads, seaLevel } = makeWorld({ heightAt: () => 20 });
  terrain.clear = [];
  const rig = makeRig();
  const v = new Vehicle(rig, terrain, roads, seaLevel, CAR_SPEC);
  v.assist = 0;
  v.place(0, 0, 0);

  const bullRoot = new THREE.Group();
  bullRoot.position.set(0, 20, 0);
  const bullHandle = {
    id: 'bull:highland', kind: 'bull', homeX: 0, homeZ: 0, homeHeading: 0,
    controlled: false, aboard: false,
    restoreHome() { bullRoot.position.set(0, 20, 0); bullRoot.rotation.set(0, 0, 0); },
    rig: { root: bullRoot, head: new THREE.Group(), tail: new THREE.Group(), legs: [], shoulder: 1 },
  };
  const cowRoot = new THREE.Group();
  cowRoot.position.set(2.5, 20, 0);
  const cowHandle = {
    id: 'cow:0', kind: 'cow', homeX: 2.5, homeZ: 0, homeHeading: 0,
    controlled: false, aboard: false,
    restoreHome() { cowRoot.position.set(2.5, 20, 0); cowRoot.rotation.set(0, 0, 0); },
    rig: { root: cowRoot, head: new THREE.Group(), tail: new THREE.Group(), legs: [], shoulder: 1 },
  };
  const score = new ScoreStream();
  const cattle = new CattleRustling({
    animals: { rustleAnimals: () => [bullHandle, cowHandle] },
    terrain, roads, score, seaLevel,
    placeAt: () => 'route',
    rideKind: () => 'car',
    vehicle: () => v,
    rig: () => rig,
    towing: () => null,
    fleet: () => null,
    touch: false,
  }, false);

  // Mount the Highland bull on the upright car's roof and move away from home.
  cattle.update(1 / 60, true);
  const bullSlot = cattle.slots.find(s => s.id === 'bull:highland');
  assert.ok(bullSlot);
  bullSlot.state = 'onRoof';
  bullSlot.pickupX = 0; bullSlot.pickupZ = 0;

  // Roll the car over from a bad tilted landing while stepping cattleRustling.update(dt, true) just as main.ts does.
  v.airborne = true;
  v.y = 20.5; v.vy = -5.5; v.vz = -16; v.vx = 0; v.speed = 16; v.roll = -0.65; v.pitch = 0.08;
  for (let i = 0; i < 4 * 120; i++) {
    v.update(dt, { throttle: 0, steer: 0, handbrake: false });
    cattle.update(dt, true);
  }
  assert.equal(v.flipped, true, 'car rolled over');
  assert.equal(bullSlot.state, 'returning', 'roof-mounted Highland bull emergency-dismounted during rollover');
  assert.equal(score.recent.filter(e => e.kind === 'cattleRustle').length, 0, 'rollover dismount scores no cattle points');

  // While overturned next to an idle cow, cattle offers and X actions stay suppressed so they never fight FLIP ME.
  const cowSlot = cattle.slots.find(s => s.id === 'cow:0');
  cowSlot.x = v.x + 2.5; cowSlot.z = v.z; cowHandle.rig.root.position.set(v.x + 2.5, 20, v.z);
  cattle.update(1 / 60, true);
  assert.equal(cattle.offer, null, 'no cattle prompt offered while car is overturned');
  assert.equal(cattle.triggerAction(), false, 'cattle action refused while car is overturned');
  assert.equal(cowSlot.state, 'idle', 'cow stays idle while car is overturned');

  // Flip upright on the same spot: bull stays returning (did not bypass dismount), and prompts work again upright.
  assert.equal(v.flipUpright(), true);
  cattle.update(1 / 60, true);
  assert.equal(bullSlot.state, 'returning', 'bull remains returning after car flips upright');
  assert.notEqual(cattle.offer, null, 'cattle prompt available again once upright');

  // Regression guard on main.ts wiring: cattleRustling.update must not be gated off by !vehicle.flipped.
  const mainSrc = readFileSync('src/main.ts', 'utf8');
  const cattleLine = mainSrc.split('\n').find(l => l.includes('cattleRustling?.update('));
  assert.ok(cattleLine && !cattleLine.includes('!vehicle.flipped'), `cattleRustling.update must stay active while overturned: ${cattleLine}`);
});

ok('overturned car stays flipped across retryPlace and animal protectPoint nudges, while respawn/place uprights cleanly', () => {
  const { terrain, roads, seaLevel } = makeWorld({ heightAt: () => 20 });
  const rig = makeRig();
  const v = new Vehicle(rig, terrain, roads, seaLevel, CAR_SPEC);
  v.assist = 0;
  v.place(0, 0, 0);

  // Roll the car onto its roof and let it settle.
  v.airborne = true;
  v.y = 20.5; v.vy = -5.5; v.vz = -16; v.vx = 0; v.speed = 16; v.roll = -0.65; v.pitch = 0.08;
  for (let i = 0; i < 6 * 120; i++) v.update(dt, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(v.flipped, true, 'car rolled onto its roof');
  assert.ok(Math.abs(v.roll) > 2.8, `car settled upside down (roll=${v.roll})`);
  const liftBefore = rig.root.position.y - 20;
  assert.ok(liftBefore > 1.4, `overturned roof lifted above ground (lift=${liftBefore})`);

  // 1. retryPlace() (e.g. terrain reload) preserves rollover state and roof lift instead of burying the car.
  assert.equal(v.retryPlace(), true, 'retryPlace succeeds while flipped');
  assert.equal(v.flipped, true, 'retryPlace preserves flipped state');
  assert.ok(Math.abs(v.roll) > 2.8, 'retryPlace keeps roof orientation');
  assert.ok(rig.root.position.y - 20 > 1.4, `retryPlace keeps roof lift (${rig.root.position.y - 20})`);

  // 2. Animals.protectPoint() nudging the car clear of a nearby cow preserves rollover state and roof lift.
  const animals = Object.create(Animals.prototype);
  Object.assign(animals, { lastVehicle: { x: v.x, z: v.z }, haveLastVehicle: true });
  const touched = animals.protectPoint(v, { x: v.x + 1.0, z: v.z }, 1.2);
  assert.equal(touched, true, 'protectPoint nudged the overturned car clear of the animal');
  assert.equal(v.flipped, true, 'animal nudge preserves flipped state');
  assert.ok(Math.abs(v.roll) > 2.8, 'animal nudge keeps roof orientation');
  assert.ok(rig.root.position.y - 20 > 1.4, `animal nudge keeps roof lift (${rig.root.position.y - 20})`);
  assert.equal(v.flipUpright(), true, 'flipUpright still works after retryPlace and animal nudge');
  assert.equal(v.flipped, false);

  // 3. Intentional place() (as used by respawn/restart/placeAt) clears rollover AND uprights roll/pitch immediately.
  for (let i = 0; i < 3 * 120; i++) v.update(dt, { throttle: 0, steer: 0, handbrake: false });
  v.airborne = true;
  v.y = 20.5; v.vy = -5.5; v.vz = -16; v.vx = 0; v.speed = 16; v.roll = -0.65; v.pitch = 0.08;
  for (let i = 0; i < 6 * 120; i++) v.update(dt, { throttle: 0, steer: 0, handbrake: false });
  assert.equal(v.flipped, true, 'car rolls over again after cooldown');
  assert.equal(v.place(0, -10, 0), true, 'intentional place succeeds');
  assert.equal(v.flipped, false, 'intentional place clears flipped');
  assert.equal(v.roll, 0, 'intentional place resets roll to upright');
  assert.equal(v.pitch, 0, 'intentional place resets pitch to level');
  assert.ok(Math.abs(rig.root.position.y - 20) < 0.01, 'upright car stands on its wheels');

  // 4. Regression guard on main.ts wiring: animal-refusal retryPlace branch must not run while overturned.
  const mainSrc = readFileSync('src/main.ts', 'utf8');
  const refusalHoldLine = mainSrc.split('\n').find(l => l.includes('refusal > 0') && l.includes('vehicle.retryPlace()'));
  assert.ok(refusalHoldLine && refusalHoldLine.includes('!vehicle.flipped'), `animal-hold retryPlace must skip overturned car: ${refusalHoldLine}`);
});

console.log(`rollover rules: ${passed} groups passed`);
