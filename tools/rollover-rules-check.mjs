// Pure Node rules + real Vehicle/StuntTracker/Damage/ScoreBook/RolloverFeedback checks for car rollover.
// Bundled and run by tools/rollover-rules-mutations.mjs, never directly without bundling.
import assert from 'node:assert/strict';
import * as THREE from 'three';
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

ok('rolloverLift keeps every hull point above ground on side and roof, and zero when upright', () => {
  assert.equal(rolloverLift(0, 0), 0, 'upright level needs zero lift');
  const sideLift = rolloverLift(Math.PI / 2, 0);
  const roofLift = rolloverLift(Math.PI, 0);
  assert.ok(sideLift >= 0.88 && sideLift <= 1.0, `side lift ${sideLift}`);
  assert.ok(roofLift >= 1.60 && roofLift <= 1.72, `roof lift ${roofLift}`);
  assert.equal(rolloverLift(-Math.PI / 2, 0), sideLift, 'symmetric left/right side lift');
  assert.equal(rolloverLift(-Math.PI, 0), roofLift, 'symmetric left/right roof lift');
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

console.log(`rollover rules: ${passed} groups passed`);
