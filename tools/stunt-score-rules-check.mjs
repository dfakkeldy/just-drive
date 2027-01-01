// Stunt score rules: pure tracker, real 120 Hz Vehicle on washboard and ramp launches,
// clean vs crash landings, near-miss geometry/contact/cooldowns, animals/people/protected places,
// ScoreBook sizing and StuntScore/StuntFeedback wiring. Bundled and run by tools/stunt-score-rules-mutations.mjs.
import assert from 'node:assert/strict';
import { LotProps } from '../web/src/lot-props.ts';
import { ParkedVehicles } from '../web/src/parked.ts';
import { ParkedImpact } from '../web/src/gameplay/parked-impact.ts';
import { Object3D, Scene } from '../web/node_modules/three/build/three.module.js';
import {
  StuntTracker, envelopeGap, evaluateWheelContacts, isCleanLanding,
  formatAirLive, formatJumpResult, formatNearMiss,
  JUMP_MIN_SECONDS, JUMP_MIN_LENGTH, JUMP_MIN_PEAK, JUMP_SHOW_SECONDS, JUMP_SHOW_PEAK,
  LAND_SETTLE, WHEEL_GAP, CLEAN_MAX_PITCH, CLEAN_MAX_ROLL, CLEAN_MAX_SIDEWAYS, CRASH_LAND_VY,
  NEAR_MISS_MIN_SPEED, NEAR_MISS_EXIT_SPEED, NEAR_MISS_MIN_RELATIVE, NEAR_MISS_MIN_TRAVEL,
  NEAR_MISS_MAX_GAP, NEAR_MISS_CONTACT_GAP,
  NEAR_MISS_CLEAR_GAP, NEAR_MISS_MAX_AIR, NEAR_MISS_TARGET_COOLDOWN, NEAR_MISS_GLOBAL_COOLDOWN,
} from '../web/src/stunt-score-rules.ts';
import { StuntScore, StuntFeedback, createStuntScore } from '../web/src/stunt-feedback.ts';
import { ScoreStream } from '../web/src/score-events.ts';
import { POINTS, JUMP_MARKS, NEAR_MISS_MARKS, ScoreBook, eventSize, offenceLabel, scores } from '../web/src/score-rules.ts';
import { judgePost, wireEvent } from '../web/src/board-rules.ts';
import { dailyPlan, drawCard, supplyFor } from '../web/src/daily-rules.ts';
import { Vehicle } from '../web/src/vehicle.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';

let passed = 0;
const ok = (name, fn) => { fn(); passed++; };
const STEP = 1 / 120;
const ENV = CAR_SPEC.envelope;
const baseSample = (over = {}) => ({
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: -18, heading: 0, pitch: 0, roll: 0, speed: 18,
  airborne: false, groundY: 0, wheelsDown: true, slopePitch: 0, slopeRoll: 0,
  sunk: false, atEdge: false, crashed: false, placement: 0, eligible: true,
  place: 'route', subject: undefined, ...over,
});

function flyJump(tracker, {
  t0 = 1, airSeconds = 0.8, speed = 18, peakY = 0.95,
  landPitch = 0, landRoll = 0, slopePitch = 0, slopeRoll = 0,
  wheelsDown = true, landSideways = 0, landVy = -4.2,
  impactDuringFlight = false, impactDuringSettle = false,
  crashed = false, sunk = false, atEdge = false,
  place = 'route', subject = undefined, settleSteps = Math.ceil((LAND_SETTLE + 0.05) / STEP),
} = {}) {
  let t = t0;
  const steps = Math.round(airSeconds / STEP);
  // Grounded lead-in step
  tracker.step(STEP, t, baseSample({ x: 0, z: 0, vx: 0, vz: -speed, speed, place, subject }), ENV, []);
  for (let i = 1; i <= steps; i++) {
    t += STEP;
    const f = i / steps;
    const z = -speed * (i * STEP);
    const y = 4 * peakY * f * (1 - f);
    const vy = f < 0.5 ? 6 : landVy;
    if (impactDuringFlight && i === Math.floor(steps / 2)) tracker.noteImpact(5);
    tracker.step(STEP, t, baseSample({
      x: 0, y, z, vx: 0, vy, vz: -speed, speed, airborne: true, groundY: 0,
      pitch: landPitch, roll: landRoll, place, subject,
    }), ENV, []);
  }
  // Touchdown + settle
  const endZ = -speed * airSeconds;
  for (let i = 0; i < settleSteps; i++) {
    t += STEP;
    if (impactDuringSettle && i === 5) tracker.noteImpact(4);
    tracker.step(STEP, t, baseSample({
      x: 0, y: 0, z: endZ - speed * (i * STEP),
      vx: landSideways, vy: 0, vz: -speed, speed, airborne: false, groundY: 0,
      wheelsDown, pitch: landPitch, roll: landRoll, slopePitch, slopeRoll,
      crashed, sunk, atEdge, place, subject,
    }), ENV, []);
  }
  return { t, events: tracker.takeEvents() };
}

ok('jump vs bump: washboard micro-hops, short flights and low hops never score or flicker live AIR', () => {
  // Short airtime (0.35 s < 0.45 s) even at high speed (22 m/s -> 7.7 m length)
  const short = new StuntTracker();
  const rShort = flyJump(short, { airSeconds: 0.35, speed: 22, peakY: 0.8 });
  assert.equal(rShort.events.length, 0, 'too short in air');

  // Short horizontal distance (4.5 m < 6.0 m) even with 0.7 s airtime
  const near = new StuntTracker();
  const rNear = flyJump(near, { airSeconds: 0.7, speed: 4.5 / 0.7, peakY: 0.9 });
  assert.equal(rNear.events.length, 0, 'too short horizontally (kerb drop)');

  // Low clearance (0.20 m < 0.30 m) even with 0.7 s and 14 m
  const low = new StuntTracker();
  const rLow = flyJump(low, { airSeconds: 0.7, speed: 20, peakY: 0.20 });
  assert.equal(rLow.events.length, 0, 'too low above ground');

  // Live AIR never flickers during a 0.15 s / 0.25 m bump (< JUMP_SHOW_SECONDS 0.25 s)
  const bump = new StuntTracker();
  bump.step(STEP, 1, baseSample(), ENV, []);
  for (let i = 1; i <= 18; i++) {
    bump.step(STEP, 1 + i * STEP, baseSample({ airborne: true, y: 0.25, groundY: 0, z: -i * 0.15 }), ENV, []);
    assert.equal(bump.liveAir.active, false, 'bump must not show AIR pill');
  }
});

ok('real jump: emits airtime event with seconds, length, peak and clean landing after settle', () => {
  const tr = new StuntTracker();
  const { events } = flyJump(tr, { airSeconds: 0.9, speed: 18, peakY: 1.05 });
  assert.equal(events.length, 1);
  const e = events[0];
  assert.equal(e.kind, 'airtime');
  assert.equal(e.place, 'route');
  assert.equal(e.subject, undefined);
  assert.ok(e.jump.seconds >= 0.88 && e.jump.seconds <= 0.92);
  assert.ok(e.jump.length >= 15.8 && e.jump.length <= 16.6);
  assert.ok(e.jump.peak >= 1.0);
  assert.equal(e.jump.clean, true);
  assert.equal(e.jump.wheelsDown, true);
  assert.match(formatAirLive(0.84, 14.3), /^0\.8 s · 14 m$/);
  assert.match(formatJumpResult(e.jump), /^0\.9 s · 16 m · CLEAN$/);
  assert.match(formatJumpResult({ ...e.jump, clean: false }), /^0\.9 s · 16 m$/);
});

ok('clean vs crash landing: wheels down (symmetric), hard landing drop, roll/pitch, sloped ramp, impacts, crash, water and edge', () => {
  // All 4 wheels down vs 1 wheel hanging off a ledge vs ground far ABOVE wheel plane (buried/sunk)
  const flat = evaluateWheelContacts(10, 0, 0, 2.7, 1.55, 1.55, [10, 10, 10, 10]);
  assert.equal(flat.wheelsDown, true);
  const ledge = evaluateWheelContacts(10, 0, 0, 2.7, 1.55, 1.55, [10, 10, 10, 10 - WHEEL_GAP - 0.1]);
  assert.equal(ledge.wheelsDown, false, 'one wheel hanging below WHEEL_GAP is not all wheels down');
  const buried = evaluateWheelContacts(10, 0, 0, 2.7, 1.55, 1.55, [11, 11, 11, 11]);
  assert.equal(buried.wheelsDown, false, 'ground 1 m above wheel plane is not wheels down');
  const oneBuried = evaluateWheelContacts(10, 0, 0, 2.7, 1.55, 1.55, [11, 10, 10, 10]);
  assert.equal(oneBuried.wheelsDown, false, 'one wheel 1 m below ground is not wheels down');
  const missing = evaluateWheelContacts(10, 0, 0, 2.7, 1.55, 1.55, [10, null, 10, 10]);
  assert.equal(missing.wheelsDown, false, 'unloaded ground under a wheel is not all wheels down');
  const bikeFlat = evaluateWheelContacts(5, 0, 0, 1.45, 0.2, undefined, [5, 5]);
  assert.equal(bikeFlat.wheelsDown, true);
  const bikeBuried = evaluateWheelContacts(5, 0, 0, 1.45, 0.2, undefined, [6, 6]);
  assert.equal(bikeBuried.wheelsDown, false, 'bike ground 1 m above wheel plane is not wheels down');

  // Clean landing on a 12 deg sloped ramp (parallel to ground)
  const slope = 0.21;
  assert.equal(flyJump(new StuntTracker(), { landPitch: -slope, slopePitch: -slope }).events[0].jump.clean, true, 'parallel to landing ramp is clean');

  // Failing cases: each one still records the jump (airtime/length) but marks clean: false
  const badCases = [
    ['wheel hanging', { wheelsDown: false }],
    ['hard landing drop (> 1.25 m)', { peakY: 1.5, landVy: -5.4 }],
    ['steep pitch', { landPitch: CLEAN_MAX_PITCH + 0.08 }],
    ['steep roll', { landRoll: CLEAN_MAX_ROLL + 0.08 }],
    ['high sideways slip', { landSideways: CLEAN_MAX_SIDEWAYS + 1.0 }],
    ['cliff slam vy', { landVy: -(CRASH_LAND_VY + 2) }],
    ['flight impact', { impactDuringFlight: true }],
    ['settle impact', { impactDuringSettle: true }],
    ['bike crash', { crashed: true }],
    ['water landing', { sunk: true }],
    ['map wall', { atEdge: true }],
  ];
  for (const [name, opts] of badCases) {
    const evs = flyJump(new StuntTracker(), opts).events;
    assert.equal(evs.length, 1, `${name}: jump recorded`);
    assert.equal(evs[0].jump.clean, false, `${name}: not clean`);
  }

  // Takeoff-tick collision (noteImpact fires right before the first airborne step in resolveYardSolids) -> not clean
  const takeoffHit = new StuntTracker();
  let tht = 1;
  takeoffHit.step(STEP, tht, baseSample(), ENV, []);
  takeoffHit.noteImpact(5);
  for (let i = 1; i <= 70; i++) {
    tht += STEP;
    const f = i / 70;
    takeoffHit.step(STEP, tht, baseSample({
      airborne: true, y: 4 * 0.85 * f * (1 - f), z: -18 * (i * STEP), vy: f < 0.5 ? 5 : -4,
    }), ENV, []);
  }
  const thEndZ = -18 * (70 * STEP);
  for (let i = 0; i < 45; i++) {
    tht += STEP;
    takeoffHit.step(STEP, tht, baseSample({ airborne: false, y: 0, z: thEndZ - 18 * (i * STEP) }), ENV, []);
  }
  const thEvs = takeoffHit.takeEvents();
  assert.equal(thEvs.length, 1, 'takeoff-tick impact still records jump');
  assert.equal(thEvs[0].jump.clean, false, 'collision on takeoff tick disqualifies CLEAN');

  // Steep touchdown attitude when ride snaps pitch to slope on touchdown (matches BikeRide.ts) -> clean: false & reported pitch preserved
  const bikeSnap = new StuntTracker();
  let bt = 1;
  bikeSnap.step(STEP, bt, baseSample(), ENV, []);
  for (let i = 1; i <= 80; i++) {
    bt += STEP;
    const f = i / 80;
    bikeSnap.step(STEP, bt, baseSample({
      airborne: true, y: 4 * 0.9 * f * (1 - f), z: -18 * (i * STEP), vy: f < 0.5 ? 5 : -4,
      pitch: 0.47, roll: 0,
    }), ENV, []);
  }
  const bEndZ = -18 * (80 * STEP);
  for (let i = 0; i < 45; i++) {
    bt += STEP;
    // Touchdown step snaps pitch straight to 0 (ground slope), as BikeRide does before resolveYardSolids
    bikeSnap.step(STEP, bt, baseSample({
      airborne: false, y: 0, z: bEndZ - 18 * (i * STEP), pitch: 0, roll: 0,
    }), ENV, []);
  }
  const bikeSnapEvs = bikeSnap.takeEvents();
  assert.equal(bikeSnapEvs.length, 1, 'steep snapped touchdown still records jump');
  assert.equal(bikeSnapEvs[0].jump.clean, false, 'steep 0.47 rad touchdown snapped to 0 never earns CLEAN');
  assert.ok(bikeSnapEvs[0].jump.pitch > 25, `reported pitch captures pre-snap attitude: ${bikeSnapEvs[0].jump.pitch}`);

  // Teleport / placement change mid-flight cancels silently (even after settle steps)
  const tp = new StuntTracker();
  tp.step(STEP, 1, baseSample(), ENV, []);
  for (let i = 1; i <= 70; i++) tp.step(STEP, 1 + i * STEP, baseSample({ airborne: true, y: 1.5, z: -i * 0.2 }), ENV, []);
  for (let i = 0; i < 45; i++) tp.step(STEP, 2 + i * STEP, baseSample({ airborne: false, placement: 1, z: -20 - i * 0.15 }), ENV, []);
  assert.equal(tp.takeEvents().length, 0, 'placement change cancels jump');
});

ok('real 120 Hz Vehicle: washboard road never scores; smooth ramp is clean with zero damage; tall drop knocks shock and is not clean', () => {
  const node = () => new Object3D();
  const rig = () => ({ root: node(), body: node(), steer: { fl: node(), fr: node() }, wheels: { fl: node(), fr: node(), rl: node(), rr: node() }, brakeLights: [], driverEye: node() });

  // 1. Washboard road (Mabou Mines Road) with rolling road undulations at full throttle for 8 seconds -> 0 jumps!
  const wbH = (_x, z) => 40 + 0.18 * Math.sin(z * 0.18) + 0.04 * Math.sin(z * 1.1);
  const wbTerrain = {
    heightAt: wbH,
    withContactHeight: (_, r) => r(),
    surfaceAt: (x, z) => ({ ground: wbH(x, z), canopy: 0, kind: 3, washboard: true, roadDist: 0, halfWidth: 4, level: 8, mineral: false }),
  };
  const wbRoad = { id: 1, kind: 3, halfWidth: 4, pts: [[0, 0], [0, -1000]] };
  const wbRoads = { roads: [wbRoad], deckHeight: () => null, nearest: () => ({ x: 0, z: 0, dist: 0, heading: 0, seg: 0, t: 0, road: wbRoad }) };
  const wbCar = new Vehicle(rig(), wbTerrain, wbRoads, 0, CAR_SPEC);
  wbCar.assist = 0; wbCar.place(0, 0, 0); wbCar.vz = -16; wbCar.speed = 16;
  const wbScore = new StuntScore({
    groundAt: (x, z) => wbTerrain.heightAt(x, z), placeAt: () => 'route', subjectAt: () => undefined, collectTargets: () => {},
  }, false);
  for (let i = 0; i < 8 * 120; i++) {
    wbCar.update(STEP, { throttle: 1, steer: 0, handbrake: false }, () => {
      wbScore.step(STEP, wbCar, true, 0);
    });
    wbScore.flush();
  }
  assert.equal(wbScore.score.recent.filter(e => e.kind === 'airtime').length, 0, 'washboard road never triggers a jump');

  // 2. Smooth low ramp (slip-small: 8 m long, 0.72 m rise at 22 m/s) -> clean jump with ZERO landing damage!
  const smallRampH = (_x, z) => {
    const along = -z;
    return 40 + (along > 20 && along < 28 ? (along - 20) * (0.72 / 8) : 0);
  };
  const sTerrain = {
    heightAt: smallRampH,
    withContactHeight: (_, r) => r(),
    surfaceAt: (x, z) => ({ ground: smallRampH(x, z), canopy: 0, kind: 1, washboard: false, roadDist: 0, halfWidth: 8, level: 8, mineral: false }),
  };
  const rRoads = { roads: [], deckHeight: () => null, nearest: () => null };
  const sCar = new Vehicle(rig(), sTerrain, rRoads, 0, CAR_SPEC);
  let smallDamageHits = 0;
  sCar.damageActive = true;
  sCar.damage = { pulls: false, drive() {}, hit(kind) { if (kind === 'landing') smallDamageHits++; } };
  sCar.assist = 0; sCar.place(0, 0, 0); sCar.vz = -22; sCar.speed = 22;
  const sStream = new ScoreStream();
  const sScore = new StuntScore({
    score: sStream, groundAt: (x, z) => sTerrain.heightAt(x, z), placeAt: () => 'route', subjectAt: () => undefined, collectTargets: () => {},
  }, false);
  for (let i = 0; i < 4 * 120; i++) {
    sScore.withImpactWatch(sCar, () => {
      sCar.update(STEP, { throttle: 1, steer: 0, handbrake: false }, () => {
        sScore.step(STEP, sCar, true, 0);
      });
    });
    sScore.flush();
  }
  const sJumps = sStream.recent.filter(e => e.kind === 'airtime');
  assert.equal(sJumps.length, 1, `smooth ramp emits 1 jump, got ${sJumps.length}`);
  assert.equal(smallDamageHits, 0, 'smooth ramp causes zero landing damage');
  assert.equal(sJumps[0].jump.clean, true, 'smooth ramp landing with zero damage is clean');

  // 3. Tall 12 m ramp rising 2.4 m onto flat ground -> triggers solver landing damage AND marks clean: false!
  const tallRampH = (_x, z) => {
    const along = -z;
    return 40 + (along > 20 && along < 32 ? (along - 20) * 0.2 : 0);
  };
  const tTerrain = {
    heightAt: tallRampH,
    withContactHeight: (_, r) => r(),
    surfaceAt: (x, z) => ({ ground: tallRampH(x, z), canopy: 0, kind: 1, washboard: false, roadDist: 0, halfWidth: 8, level: 8, mineral: false }),
  };
  const tCar = new Vehicle(rig(), tTerrain, rRoads, 0, CAR_SPEC);
  let tallDamageHits = 0;
  tCar.damageActive = true;
  tCar.damage = { pulls: false, drive() {}, hit(kind) { if (kind === 'landing') tallDamageHits++; } };
  tCar.assist = 0; tCar.place(0, 0, 0); tCar.vz = -20; tCar.speed = 20;
  const tStream = new ScoreStream();
  const tScore = new StuntScore({
    score: tStream, groundAt: (x, z) => tTerrain.heightAt(x, z), placeAt: () => 'route', subjectAt: () => undefined, collectTargets: () => {},
  }, false);
  for (let i = 0; i < 5 * 120; i++) {
    tScore.withImpactWatch(tCar, () => {
      tCar.update(STEP, { throttle: 1, steer: 0, handbrake: false }, () => {
        tScore.step(STEP, tCar, true, 0);
      });
    });
    tScore.flush();
  }
  const tJumps = tStream.recent.filter(e => e.kind === 'airtime');
  assert.equal(tJumps.length, 1, `tall ramp emits 1 jump, got ${tJumps.length}`);
  assert.ok(tallDamageHits >= 1, 'tall ramp triggers solver landing damage');
  assert.equal(tJumps[0].jump.clean, false, 'damaging landing never earns CLEAN');
});

ok('near miss: distance, speed, polite lane exclusion, contact rejection and anti-farming cooldowns', () => {
  // Exact OBB-vs-envelope geometry: car halfWidth ~0.9 (radius 0.9), target halfWidth 0.9 -> centre offset 2.5 m = 0.7 m gap
  const targetAt = (x, z, id = 'parked:1', kind = 'parked', speed = 0) => ({ id, kind, x, z, heading: 0, half: 2.25, halfWidth: 0.9, speed });
  const g07 = envelopeGap(0, 0, 0, ENV, targetAt(ENV.radius + 0.9 + 0.7, 0));
  assert.ok(Math.abs(g07 - 0.7) < 0.01, `expected 0.7 m gap, got ${g07}`);
  const gTouch = envelopeGap(0, 0, 0, ENV, targetAt(ENV.radius + 0.9 - 0.05, 0));
  assert.ok(gTouch <= 0, `expected overlap <= 0, got ${gTouch}`);

  function drivePast(tr, {
    t0 = 1, gap = 0.6, speed = 18, endSpeed = speed, targetSpeed = 0, kind = 'parked', id = 't1',
    hitAtPass = false, airY = 0, place = 'route', subject = undefined,
  }) {
    const tx = ENV.radius + 0.9 + gap;
    const tgt = targetAt(tx, -20, id, kind, targetSpeed);
    let t = t0, z = 0;
    const steps = Math.ceil(40 / Math.max(Math.min(speed, Math.max(endSpeed, 1)), 1) / STEP);
    for (let i = 0; i < steps && z > -35; i++) {
      t += STEP;
      const v = z < -22 ? endSpeed : speed;
      z -= v * STEP;
      if (hitAtPass && Math.abs(z - (-20)) < 1) tr.noteImpact(3);
      tr.step(STEP, t, baseSample({ x: 0, y: airY, z, vz: -v, speed: v, airborne: airY > 0, groundY: 0, place, subject }), ENV, [tgt]);
    }
    return { t, events: tr.takeEvents() };
  }

  // 1. Valid close pass at speed -> scores nearMiss
  const tr = new StuntTracker();
  const hit = drivePast(tr, { gap: 0.6, speed: 18, kind: 'traffic', targetSpeed: 12, id: 'traffic:0' });
  assert.equal(hit.events.length, 1);
  assert.equal(hit.events[0].kind, 'nearMiss');
  assert.equal(hit.events[0].nearMiss.target, 'traffic');
  assert.ok(Math.abs(hit.events[0].nearMiss.clearance - 0.6) < 0.05);
  assert.match(formatNearMiss(hit.events[0].nearMiss), /^0\.6 m · 65 km\/h$/);

  // 2. Polite opposite-lane pass (1.5 m > 1.15 m) -> never scores
  assert.equal(drivePast(new StuntTracker(), { gap: 1.5, speed: 22 }).events.length, 0, 'polite lane pass ignored');

  // 3. Too slow (8.5 m/s ≈ 31 km/h < 11 m/s) -> never scores
  assert.equal(drivePast(new StuntTracker(), { gap: 0.5, speed: 8.5 }).events.length, 0, 'slow pass ignored');

  // 4. Braking to a stop beside the car (exit speed 2 m/s < 6 m/s) -> never scores
  assert.equal(drivePast(new StuntTracker(), { gap: 0.5, speed: 15, endSpeed: 2 }).events.length, 0, 'stop beside car ignored');

  // 5. Contact (overlap <= 0.02 m or noteImpact) -> never scores
  assert.equal(drivePast(new StuntTracker(), { gap: 0.01, speed: 18 }).events.length, 0, 'scrape contact rejected');
  assert.equal(drivePast(new StuntTracker(), { gap: 0.5, speed: 18, hitAtPass: true }).events.length, 0, 'solid impact rejected');

  // 6. High flight (3.5 m > 2.5 m) -> no horizontal near miss
  assert.equal(drivePast(new StuntTracker(), { gap: 0.5, speed: 20, airY: 3.5 }).events.length, 0, 'high flight over roof ignored');

  // 7. Per-target cooldown stops farming the same car
  const farm = new StuntTracker();
  const p1 = drivePast(farm, { t0: 1, gap: 0.5, speed: 18, id: 'lot:7' });
  assert.equal(p1.events.length, 1);
  const p2 = drivePast(farm, { t0: p1.t + 2, gap: 0.5, speed: 18, id: 'lot:7' });
  assert.equal(p2.events.length, 0, 'same target inside cooldown ignored');
  const p3 = drivePast(farm, { t0: p1.t + 13, gap: 0.5, speed: 18, id: 'lot:7' });
  assert.equal(p3.events.length, 1, 'same target allowed after cooldown');

  // 8. Global cooldown stops parking-lot row spam
  const row = new StuntTracker();
  const rowTargets = [
    targetAt(ENV.radius + 0.9 + 0.5, -15, 'lot:1'),
    targetAt(ENV.radius + 0.9 + 0.5, -24, 'lot:2'),
    targetAt(ENV.radius + 0.9 + 0.5, -33, 'lot:3'),
  ];
  for (let i = 0; i < 300; i++) {
    const t = 1 + i * STEP, z = -18 * (i * STEP);
    row.step(STEP, t, baseSample({ z, vz: -18, speed: 18 }), ENV, rowTargets);
  }
  assert.equal(row.takeEvents().length, 1, `row of 3 cars inside ${NEAR_MISS_GLOBAL_COOLDOWN} s scores only once`);

  // 9. Target disappearing from scan list while still alongside never scores
  const vanish = new StuntTracker();
  const vt = targetAt(ENV.radius + 0.9 + 0.5, -10, 'lot:99');
  vanish.step(STEP, 1, baseSample({ z: -10, vz: -20, speed: 20 }), ENV, [vt]);
  vanish.step(STEP, 1 + STEP, baseSample({ z: -10 - 20 * STEP, vz: -20, speed: 20 }), ENV, []);
  assert.equal(vanish.takeEvents().length, 0, 'vanished target without observed exit never scores');

  // 10. Cruising alongside matching traffic at 18 m/s then pulling sideways never scores
  const cruise = new StuntTracker();
  for (let i = 0; i < 120; i++) {
    const t = 1 + i * STEP, z = -18 * (i * STEP);
    const sideOffset = i < 60 ? 0 : (i - 60) * 0.04; // pulls sideways 2.4 m at 4.8 m/s while staying side-by-side
    const vx = i < 60 ? 0 : -4.8;
    const tgt = targetAt(ENV.radius + 0.9 + 0.5, z, 'traffic:match', 'traffic', 18);
    cruise.step(STEP, t, baseSample({ x: -sideOffset, z, vx, vz: -18, speed: Math.hypot(vx, 18) }), ENV, [tgt]);
  }
  assert.equal(cruise.takeEvents().length, 0, 'cruising alongside traffic then pulling sideways never scores');

  // 10b. Creeping past same-direction traffic at small relative speed (18 m/s vs 15 m/s = 3 m/s < 6 m/s) never scores
  const creep = new StuntTracker();
  for (let i = 0; i < 600; i++) {
    const t = 1 + i * STEP, pz = -18 * (i * STEP), tz = -8 - 15 * (i * STEP);
    const tgt = targetAt(ENV.radius + 0.9 + 0.5, tz, 'traffic:creep', 'traffic', 15);
    creep.step(STEP, t, baseSample({ x: 0, z: pz, vx: 0, vz: -18, speed: 18 }), ENV, [tgt]);
  }
  assert.equal(creep.takeEvents().length, 0, 'slow relative pass (3 m/s) past traffic never scores');

  // 11. Swerving sideways across target centre with < 4 m along-pass travel (entryProj <= 0, exitProj > 0, alongTravel < 4) never scores
  const swerve = new StuntTracker();
  for (let i = 0; i < 40; i++) {
    const t = 1 + i * STEP, pz = 0.5 - 20 * (i * STEP), tz = -18 * (i * STEP);
    const sideOffset = i < 10 ? 0 : (i - 10) * 0.08;
    const vx = i < 10 ? 0 : -9.6;
    const tgt = targetAt(ENV.radius + 0.9 + 0.5, tz, 'traffic:swerve', 'traffic', 18);
    swerve.step(STEP, t, baseSample({ x: -sideOffset, z: pz, vx, vz: -20, speed: Math.hypot(vx, 20) }), ENV, [tgt]);
  }
  assert.equal(swerve.takeEvents().length, 0, 'sideways swerve with < 4 m along-pass travel never scores');

  // 11b. Early turn-away before passing the target's centre (approaches at 14 m/s with 0.5 m gap, pulls sideways while still 0.65 m behind centre) never scores
  const turnAway = new StuntTracker();
  const taTgt = targetAt(ENV.radius + 0.9 + 0.5, -20, 'parked:early');
  for (let i = 0; i < 90; i++) {
    const t = 1 + i * STEP;
    if (i < 40) {
      // Approach along -z from z=-14 to z=-18.67 (0.5 m gap once beside rear corner)
      const z = -14 - 14 * (i * STEP);
      turnAway.step(STEP, t, baseSample({ x: 0, z, vx: 0, vz: -14, speed: 14 }), ENV, [taTgt]);
    } else {
      // Pull sideways to -x while staying behind target centre (z stays >= -19.35, i.e. 0.65 m behind -20)
      const k = i - 40;
      const x = -0.08 * k, z = Math.max(-19.35, -18.67 - 0.02 * k);
      turnAway.step(STEP, t, baseSample({ x, z, vx: -9.6, vz: -2.4, speed: Math.hypot(9.6, 2.4) }), ENV, [taTgt]);
    }
  }
  assert.equal(turnAway.takeEvents().length, 0, 'pulling away before passing target centre never scores');

  // 11b2. Starting already past target centre (+0.5 m ahead) and only moving away never scores
  const moveAway = new StuntTracker();
  const maTgt = targetAt(ENV.radius + 0.9 + 0.5, -20, 'parked:away');
  for (let i = 0; i < 120; i++) {
    const t = 1 + i * STEP, z = -20.5 - 15 * (i * STEP);
    moveAway.step(STEP, t, baseSample({ x: 0, z, vx: 0, vz: -15, speed: 15 }), ENV, [maTgt]);
  }
  assert.equal(moveAway.takeEvents().length, 0, 'starting past target centre and only moving away never scores');

  // 11b3. Different vertical level (e.g. grounded overpass 7 m above target) never scores
  const bridge = createStuntScore({
    groundAt: (_x, _z, refY) => (refY > 4 ? 7 : 0),
    placeAt: () => 'route',
    ambientTraffic: {
      cars: [{ active: true, mesh: { visible: true, position: { y: 0.03 } }, solid: { x: ENV.radius + 0.9 + 0.45, z: -20, heading: 0, half: 2.25, halfWidth: 0.9 }, speed: 0 }],
    },
  }, false);
  const bridgeRide = {
    x: 0, y: 7, z: 0, vx: 0, vy: 0, vz: -18, heading: 0, pitch: 0, roll: 0, speed: 18, airborne: false, spec: CAR_SPEC,
  };
  for (let i = 0; i < 240; i++) {
    bridgeRide.z = -18 * (i * STEP);
    bridge.step(STEP, bridgeRide, true, 0);
  }
  bridge.update(STEP, true);
  assert.equal(bridge.score.recent.filter(e => e.kind === 'nearMiss').length, 0, 'overpass pass 7 m above traffic never scores');
  // Same-level control at y = 0 scores normally
  bridge.reset();
  bridgeRide.y = 0;
  for (let i = 0; i < 240; i++) {
    bridgeRide.z = -18 * (i * STEP);
    bridge.step(STEP, bridgeRide, true, 0);
  }
  bridge.update(STEP, true);
  assert.equal(bridge.score.recent.filter(e => e.kind === 'nearMiss').length, 1, 'same-level pass scores normally');

  // A parked car displaced by a real hit must stop scoring at its old spot.
  // Keep a second car in the same array to catch accidental ID changes.
  for (const id of ['home', 'yard', 'brookVillage', 'portHoodGas', 'lot']) {
    const cars = [0, 20].map(offset => ({
      x: ENV.radius + 1.35 + offset, z: -20, heading: 0, type: 0, colour: 0xffffff,
    }));
    const lot = id === 'lot' ? new LotProps(cars.map(car => ({
      ...car, kind: 'car', tone: 0, half: 2.25, halfWidth: .91,
    })), {}, true, -1) : new ParkedVehicles(cars, () => 0);
    const procedural = lot instanceof LotProps;
    if (!procedural) assert.ok(lot.seat());
    const parked = procedural ? lot.items[0].solid : lot.solids[0];
    const impacts = new ParkedImpact(new Scene(), () => 0, () => {});
    const passLot = () => {
      const score = createStuntScore({
        groundAt: () => 0, placeAt: () => 'home',
        ...(procedural ? { lotProps: lot } : { parkedSets: [{ id, solids: () => lot.solids }] }),
      }, false);
      const ride = { ...bridgeRide, z: 0 };
      for (let i = 0; i < 240; i++) {
        ride.z = -18 * i * STEP;
        score.step(STEP, ride, true, 0);
      }
      score.update(STEP, true);
      const ids = [];
      score.host.collectTargets(0, -20, { push: id => ids.push(id) });
      return { ids, misses: score.score.recent.filter(e => e.kind === 'nearMiss').length };
    };
    const standing = passLot();
    assert.equal(standing.misses, 1);
    assert.equal(standing.ids.length, 2);
    const approach = { ...bridgeRide, x: parked.x,
      z: parked.z + parked.half + Math.max(...ENV.circles) + ENV.radius - .06, onSolidImpact() {} };
    assert.ok(impacts.displace(approach, parked));
    if (!procedural) assert.ok(lot.seat());
    const gone = passLot();
    assert.equal(gone.misses, 0, `empty ${id} parking spot cannot award a near miss`);
    assert.deepEqual(gone.ids, standing.ids.slice(1));
    impacts.reset();
    assert.deepEqual(passLot(), standing);
  }

  // 11c. Contact-threshold rounding parity with Today's board: 0.023 m rounds to 0.02 (rejected live); 0.026 m rounds to 0.03 (scored live AND accepted by board)
  assert.equal(drivePast(new StuntTracker(), { gap: 0.023, speed: 18 }).events.length, 0, '0.023 m rounds to contact threshold 0.02 and never scores');
  const razor = drivePast(new StuntTracker(), { t0: 2, gap: 0.026, speed: 18 }).events;
  assert.equal(razor.length, 1, '0.026 m rounds to 0.03 and scores');
  assert.equal(razor[0].nearMiss.clearance, 0.03);
  const date = '2026-11-17', now = Date.parse('2026-11-17T16:00:00Z');
  const plan = dailyPlan(date, 'mabou');
  const supply = { boxes: true, lawns: true, relief: true, painter: true, fish: true };
  const wire = wireEvent(razor[0]);
  const liveBook = new ScoreBook();
  liveBook.add(razor[0]);
  const post = {
    v: 1, area: 'mabou', date, seed: plan.seed, supply,
    events: [wire], played: 30,
    claim: { points: Math.round(liveBook.total), step: liveBook.step, time: 30, squares: 0 },
    handle: 'Fog Bank', device: 'AAAAAAAAAAAAAAAAAAAAAA',
  };
  const verdict = judgePost(post, 'mabou', date, now);
  assert.equal(verdict.ok, true, `0.026 m live near miss must pass Today's board: ${JSON.stringify(verdict)}`);
  assert.equal(verdict.row.points, Math.round(liveBook.total));

  // 12. Cooldown map prunes expired targets so memory stays bounded across long Just Drive sessions
  const longDrive = new StuntTracker();
  let lt = 1;
  for (let n = 0; n < 45; n++) {
    const res = drivePast(longDrive, { t0: lt, gap: 0.5, speed: 18, id: `lot:long:${n}` });
    assert.equal(res.events.length, 1);
    lt = res.t + NEAR_MISS_TARGET_COOLDOWN + 2;
  }
  assert.ok(longDrive.cooldownCount <= 32, `expired target cooldowns pruned: ${longDrive.cooldownCount}`);
});

ok('animals, people and protected places never score, including on intermediate samples of an active pass', () => {
  const fb = new StuntFeedback(false);
  for (const subject of ['animal', 'person']) {
    const jEvs = flyJump(new StuntTracker(), { subject }).events;
    assert.equal(jEvs.length, 1);
    assert.equal(jEvs[0].subject, subject);
    assert.equal(scores(jEvs[0]), false);
    assert.equal(new ScoreBook().add(jEvs[0]).points, 0, `jump with ${subject} scores 0`);
    fb.showEvent(jEvs[0]);
  }
  for (const place of ['church', 'cemetery', 'busStop']) {
    const jEvs = flyJump(new StuntTracker(), { place }).events;
    assert.equal(jEvs.length, 1);
    assert.equal(jEvs[0].place, place);
    assert.equal(scores(jEvs[0]), false);
    assert.equal(new ScoreBook().add(jEvs[0]).points, 0, `jump at ${place} scores 0`);
  }
  // Intermediate-sample exclusion during a near miss: person appears ONLY while gap is between 1.15 m and 2.2 m (or while highAir)
  for (const [label, midPatch] of [
    ['person between 1.15 m and 2.2 m', { subject: 'person' }],
    ['church between 1.15 m and 2.2 m', { place: 'church' }],
    ['person during highAir mid-pass', { subject: 'person', y: 3.5, airborne: true }],
  ]) {
    const tr = new StuntTracker();
    const tgt = { id: 'lot:mid', kind: 'parked', x: ENV.radius + 0.9 + 0.5, z: -20, heading: 0, half: 2.25, halfWidth: 0.9, speed: 0 };
    let t = 1, sawMid = false;
    for (let i = 0; i < 300; i++) {
      t += STEP;
      const z = -18 * (i * STEP);
      const gap = envelopeGap(0, z, 0, ENV, tgt);
      const inMid = !sawMid && gap > NEAR_MISS_MAX_GAP && gap < NEAR_MISS_CLEAR_GAP && z < -20;
      const useHighAir = midPatch.y && !sawMid && gap <= NEAR_MISS_MAX_GAP && z < -20;
      const apply = inMid || useHighAir;
      if (apply) sawMid = true;
      tr.step(STEP, t, baseSample({ z, vz: -18, speed: 18, ...(apply ? midPatch : {}) }), ENV, [tgt]);
    }
    assert.equal(sawMid, true, `${label}: triggered intermediate sample`);
    const evs = tr.takeEvents();
    assert.equal(evs.length, 1, `${label}: emitted event`);
    assert.equal(scores(evs[0]), false, `${label}: never scores`);
    assert.equal(new ScoreBook().add(evs[0]).points, 0, `${label}: 0 points`);
  }
  // Yard dog exclusion uses the dog's live world(rules.along, rules.across) position (14 m off road anchor), not site anchor alone
  const yardDog = {
    site: { x: 0, z: -20, world: (along, across) => ({ x: across, z: -20 - along }) },
    rules: { along: 0, across: 14 },
  };
  const dogScore = createStuntScore({
    groundAt: () => 0,
    placeAt: () => 'route',
    yardDog: () => yardDog,
  }, false);
  const dogRide = {
    x: 14, y: 0, z: -12, vx: 0, vy: 0, vz: -16, heading: 0, pitch: 0, roll: 0, speed: 16, airborne: false, spec: CAR_SPEC,
  };
  dogScore.step(STEP, dogRide, true, 0);
  for (let i = 1; i <= 70; i++) {
    const f = i / 70;
    dogRide.z = -12 - 16 * (i * STEP);
    dogRide.y = 4 * 0.85 * f * (1 - f);
    dogRide.vy = f < 0.5 ? 5 : -4;
    dogRide.airborne = true;
    dogScore.step(STEP, dogRide, true, 0);
  }
  dogRide.y = 0; dogRide.vy = 0; dogRide.airborne = false;
  for (let i = 0; i < 45; i++) {
    dogRide.z -= 16 * STEP;
    dogScore.step(STEP, dogRide, true, 0);
  }
  dogScore.update(STEP, true);
  const dogJumps = dogScore.score.recent.filter(e => e.kind === 'airtime');
  assert.equal(dogJumps.length, 1, 'jump past yard dog recorded');
  assert.equal(dogJumps[0].subject, 'animal', 'yard dog live position marks jump as animal');
  assert.equal(scores(dogJumps[0]), false, 'jump past yard dog never scores');
});

ok('ScoreBook sizing, clean bonus, novelty fade and monotonic timestamps', () => {
  assert.ok(POINTS.airtime > 0 && POINTS.nearMiss > 0);
  assert.notEqual(offenceLabel('airtime'), 'airtime');
  assert.notEqual(offenceLabel('nearMiss'), 'nearMiss');

  const baseJump = (over = {}) => ({
    kind: 'airtime', place: 'route', speed: 18, time: 1,
    jump: { seconds: JUMP_MARKS.seconds, length: JUMP_MARKS.length, peak: 1.2, speed: 18, clean: false, wheelsDown: true, roll: 2, pitch: 2, x0: 0, z0: 0, x1: 0, z1: -14, ...over },
  });
  assert.equal(eventSize(baseJump()), 1);
  assert.equal(eventSize(baseJump({ clean: true })), JUMP_MARKS.clean);
  assert.ok(eventSize(baseJump({ seconds: 1.5, length: 24 })) > eventSize(baseJump()));
  assert.equal(eventSize(baseJump({ seconds: 99, length: 999, clean: true })), JUMP_MARKS.most * JUMP_MARKS.clean, 'jump size bounded');
  assert.equal(eventSize({ kind: 'airtime', place: 'route', speed: 18, time: 1 }), 1, 'bare airtime event defaults to size 1');

  const baseNear = (over = {}) => ({
    kind: 'nearMiss', place: 'route', speed: NEAR_MISS_MARKS.speed, time: 1,
    nearMiss: { clearance: 0.75, speed: NEAR_MISS_MARKS.speed, closing: NEAR_MISS_MARKS.speed, target: 'parked', x: 0, z: 0, ...over },
  });
  assert.ok(eventSize(baseNear({ clearance: 0.35 })) > eventSize(baseNear({ clearance: 1.1 })), 'closer pass pays more');
  assert.ok(eventSize(baseNear({ speed: 26 })) > eventSize(baseNear({ speed: 12 })), 'faster pass pays more');
  assert.ok(eventSize(baseNear({ target: 'traffic' })) > eventSize(baseNear({ target: 'parked' })), 'moving traffic pays more');
  assert.equal(eventSize(baseNear({ clearance: 0.05, speed: 100, target: 'traffic' })), NEAR_MISS_MARKS.most, 'nearMiss size bounded');

  // Novelty fades repeats
  const book = new ScoreBook();
  const first = book.add(baseJump({ clean: true })).points;
  for (let i = 1; i < 20; i++) book.add({ ...baseJump({ clean: true }), time: 1 + i * 10 });
  const twentieth = book.add({ ...baseJump({ clean: true }), time: 250 }).points;
  assert.ok(first > 100 && twentieth < POINTS.airtime * 0.1, `first ${first} vs 20th ${twentieth}`);

  // Monotonic timestamps when a near miss completes during a jump's settle window
  const mono = new StuntTracker();
  let t = 1;
  mono.step(STEP, t, baseSample(), ENV, []);
  for (let i = 1; i <= 80; i++) {
    t += STEP;
    mono.step(STEP, t, baseSample({ airborne: true, y: 1.0, z: -18 * (i * STEP) }), ENV, []);
  }
  const landZ = -18 * (80 * STEP);
  const tgt = { id: 'lot:m', kind: 'parked', x: ENV.radius + 0.9 + 0.5, z: landZ - 1, heading: 0, half: 2.25, halfWidth: 0.9, speed: 0 };
  for (let i = 0; i < 60; i++) {
    t += STEP;
    mono.step(STEP, t, baseSample({ airborne: false, z: landZ - 18 * (i * STEP) }), ENV, [tgt]);
  }
  const evs = mono.takeEvents();
  assert.equal(evs.length, 2, 'both near miss and settled jump emitted');
  assert.ok(evs[1].time >= evs[0].time, `events must be monotonic: ${evs[0].time} <= ${evs[1].time}`);
});

ok('StuntScore deferred flush (late-frame impact), Fleet rollback and hot-path context deferral', () => {
  let called = 0;
  const orig = () => { called++; };
  const ride = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: -18, heading: 0, pitch: 0, roll: 0, speed: 18, airborne: false,
    spec: CAR_SPEC, onSolidImpact: orig,
  };
  let placeCalls = 0, subjectCalls = 0;
  let targetList = [];
  const sc = new StuntScore({
    groundAt: () => 0,
    placeAt: () => { placeCalls++; return 'route'; },
    subjectAt: () => { subjectCalls++; return undefined; },
    collectTargets: (_x, _z, sink) => {
      for (const t of targetList) sink.push(t.id, t.kind, t.x, t.y ?? 0, t.z, t.heading, t.half, t.halfWidth, t.speed);
    },
  }, false);

  // 1. withImpactWatch restores original onSolidImpact cleanly (own and inherited)
  sc.withImpactWatch(ride, () => { ride.onSolidImpact(8); });
  assert.equal(called, 1);
  assert.equal(ride.onSolidImpact, orig);
  const proto = { onSolidImpact() { called++; } };
  const child = Object.assign(Object.create(proto), {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, roll: 0, speed: 0, airborne: false, spec: CAR_SPEC,
  });
  sc.withImpactWatch(child, () => { child.onSolidImpact(8); });
  assert.equal(called, 2);
  assert.equal(Object.prototype.hasOwnProperty.call(child, 'onSolidImpact'), false);

  // 2. Ordinary driving with no targets and wheels on ground does NOT scan placeAt or subjectAt
  sc.reset();
  placeCalls = 0; subjectCalls = 0;
  for (let i = 0; i < 120; i++) {
    ride.z = -18 * (i * STEP);
    sc.step(STEP, ride, true, 0);
  }
  assert.equal(placeCalls, 0, 'ordinary ground driving skips placeAt');
  assert.equal(subjectCalls, 0, 'ordinary ground driving skips subjectAt');

  // 3. Late-frame mailbox impact (after final step, before update/flush) cancels nearMiss without burning global cooldown, and downgrades clean jump
  sc.reset();
  targetList = [{ id: 'lot:late', kind: 'parked', x: ENV.radius + 0.9 + 0.5, z: -10, heading: 0, half: 2.25, halfWidth: 0.9, speed: 0 }];
  for (let i = 0; i < 140; i++) {
    ride.z = -18 * (i * STEP);
    sc.step(STEP, ride, true, 0);
  }
  assert.equal(sc.score.recent.length, 0, 'events stay buffered until update/flush');
  sc.noteImpact(6); // late-frame mailbox knock in main.ts after driveVehicle
  sc.update(STEP, true);
  assert.equal(sc.score.recent.filter(e => e.kind === 'nearMiss').length, 0, 'late-frame impact cancels buffered nearMiss');
  // Next valid pass 0.5 s later (< 1.5 s global cooldown) must NOT be suppressed by the cancelled pass
  targetList = [{ id: 'lot:afterLate', kind: 'parked', x: ENV.radius + 0.9 + 0.5, z: ride.z - 16, heading: 0, half: 2.25, halfWidth: 0.9, speed: 0 }];
  for (let i = 0; i < 180; i++) {
    ride.z -= 18 * STEP;
    sc.step(STEP, ride, true, 0);
  }
  sc.update(STEP, true);
  assert.equal(sc.score.recent.filter(e => e.kind === 'nearMiss').length, 1, 'cancelled nearMiss does not burn global cooldown');

  // 3b. Protected-place near miss (church -> 0 points) must NOT suppress a valid route near miss 0.5 s later
  const disq = new StuntTracker();
  const churchCar = { id: 'lot:church', kind: 'parked', x: ENV.radius + 0.9 + 0.5, z: -15, heading: 0, half: 2.25, halfWidth: 0.9, speed: 0 };
  const routeCar = { id: 'lot:route', kind: 'parked', x: ENV.radius + 0.9 + 0.5, z: -30, heading: 0, half: 2.25, halfWidth: 0.9, speed: 0 };
  const disqOut = [];
  for (let i = 0; i < 320; i++) {
    const t = 1 + i * STEP, z = -18 * (i * STEP);
    const place = z > -22 ? 'church' : 'route';
    disq.step(STEP, t, baseSample({ z, vz: -18, speed: 18, place }), ENV, [churchCar, routeCar]);
    disq.drain(e => disqOut.push(e));
  }
  assert.equal(disqOut.filter(e => e.kind === 'nearMiss' && scores(e)).length, 1, 'protected-place pass never suppresses the next valid near miss');

  sc.reset();
  targetList = [];
  ride.z = 0; ride.y = 0; ride.airborne = false;
  sc.step(STEP, ride, true, 0);
  for (let i = 1; i <= 80; i++) {
    const f = i / 80;
    ride.z = -18 * (i * STEP);
    ride.y = 4 * 0.9 * f * (1 - f);
    ride.vy = f < 0.5 ? 5 : -4;
    ride.airborne = true;
    sc.step(STEP, ride, true, 0);
  }
  ride.y = 0; ride.vy = 0; ride.airborne = false;
  for (let i = 0; i < 45; i++) {
    ride.z -= 18 * STEP;
    sc.step(STEP, ride, true, 0);
  }
  sc.noteImpact(5); // late-frame mailbox knock on landing settle frame
  sc.update(STEP, true);
  const lateJumps = sc.score.recent.filter(e => e.kind === 'airtime');
  assert.equal(lateJumps.length, 1, 'jump still recorded after late-frame impact');
  assert.equal(lateJumps[0].jump.clean, false, 'late-frame impact downgrades clean landing to false');

  // 4. Fleet rollback restores tracker state, cooldowns and buffered events completely
  sc.reset();
  targetList = [{ id: 'lot:rb', kind: 'parked', x: ENV.radius + 0.9 + 0.5, z: -10, heading: 0, half: 2.25, halfWidth: 0.9, speed: 0 }];
  let rolledBack = true;
  sc.withImpactWatch(ride, () => {
    for (let i = 0; i < 140; i++) {
      ride.z = -18 * (i * STEP);
      sc.step(STEP, ride, true, 0);
    }
  }, () => rolledBack);
  sc.update(STEP, true);
  assert.equal(sc.score.recent.length, 0, 'rolled-back Fleet move publishes nothing');
  assert.equal(sc.tracker.cooldownCount, 0, 'rolled-back Fleet move leaves no cooldowns');
  // Re-running the same pass with commit succeeds immediately (proving no leaked cooldown)
  rolledBack = false;
  sc.withImpactWatch(ride, () => {
    for (let i = 0; i < 140; i++) {
      ride.z = -18 * (i * STEP);
      sc.step(STEP, ride, true, 0);
    }
  }, () => rolledBack);
  sc.update(STEP, true);
  assert.equal(sc.score.recent.filter(e => e.kind === 'nearMiss').length, 1, 'committed Fleet move scores normally');
});

console.log(`stunt score rules: ${passed} groups passed`);
