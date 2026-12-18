// Stunt score rules: pure tracker, real 120 Hz Vehicle on washboard and ramp launches,
// clean vs crash landings, near-miss geometry/contact/cooldowns, animals/people/protected places,
// ScoreBook sizing and StuntScore/StuntFeedback wiring. Bundled and run by tools/stunt-score-rules-mutations.mjs.
import assert from 'node:assert/strict';
import { Object3D } from '../web/node_modules/three/build/three.module.js';
import {
  StuntTracker, envelopeGap, evaluateWheelContacts, isCleanLanding,
  formatAirLive, formatJumpResult, formatNearMiss,
  JUMP_MIN_SECONDS, JUMP_MIN_LENGTH, JUMP_MIN_PEAK, JUMP_SHOW_SECONDS, JUMP_SHOW_PEAK,
  LAND_SETTLE, WHEEL_GAP, CLEAN_MAX_PITCH, CLEAN_MAX_ROLL, CLEAN_MAX_SIDEWAYS, CRASH_LAND_VY,
  NEAR_MISS_MIN_SPEED, NEAR_MISS_EXIT_SPEED, NEAR_MISS_MAX_GAP, NEAR_MISS_CONTACT_GAP,
  NEAR_MISS_CLEAR_GAP, NEAR_MISS_MAX_AIR, NEAR_MISS_TARGET_COOLDOWN, NEAR_MISS_GLOBAL_COOLDOWN,
} from '../web/src/stunt-score-rules.ts';
import { StuntScore, StuntFeedback } from '../web/src/stunt-feedback.ts';
import { ScoreStream } from '../web/src/score-events.ts';
import { POINTS, JUMP_MARKS, NEAR_MISS_MARKS, ScoreBook, eventSize, offenceLabel, scores } from '../web/src/score-rules.ts';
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
  t0 = 1, airSeconds = 0.8, speed = 18, peakY = 1.4,
  landPitch = 0, landRoll = 0, slopePitch = 0, slopeRoll = 0,
  wheelsDown = true, landSideways = 0, landVy = -6,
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
  const { events } = flyJump(tr, { airSeconds: 0.9, speed: 18, peakY: 1.5 });
  assert.equal(events.length, 1);
  const e = events[0];
  assert.equal(e.kind, 'airtime');
  assert.equal(e.place, 'route');
  assert.equal(e.subject, undefined);
  assert.ok(e.jump.seconds >= 0.88 && e.jump.seconds <= 0.92);
  assert.ok(e.jump.length >= 15.8 && e.jump.length <= 16.6);
  assert.ok(e.jump.peak >= 1.45);
  assert.equal(e.jump.clean, true);
  assert.equal(e.jump.wheelsDown, true);
  assert.match(formatAirLive(0.84, 14.3), /^0\.8 s · 14 m$/);
  assert.match(formatJumpResult(e.jump), /^0\.9 s · 16 m · CLEAN$/);
  assert.match(formatJumpResult({ ...e.jump, clean: false }), /^0\.9 s · 16 m$/);
});

ok('clean vs crash landing: wheels down, roll/pitch, sloped ramp, impacts, crash, water and edge', () => {
  // All 4 wheels down vs 1 wheel hanging off a ledge
  const flat = evaluateWheelContacts(10, 0, 0, 2.7, 1.55, 1.55, [10, 10, 10, 10]);
  assert.equal(flat.wheelsDown, true);
  const ledge = evaluateWheelContacts(10, 0, 0, 2.7, 1.55, 1.55, [10, 10, 10, 10 - WHEEL_GAP - 0.1]);
  assert.equal(ledge.wheelsDown, false, 'one wheel hanging below WHEEL_GAP is not all wheels down');
  const missing = evaluateWheelContacts(10, 0, 0, 2.7, 1.55, 1.55, [10, null, 10, 10]);
  assert.equal(missing.wheelsDown, false, 'unloaded ground under a wheel is not all wheels down');
  const bikeFlat = evaluateWheelContacts(5, 0, 0, 1.45, 0.2, undefined, [5, 5]);
  assert.equal(bikeFlat.wheelsDown, true);

  // Clean landing on a 12 deg sloped ramp (parallel to ground)
  const slope = 0.21;
  assert.equal(flyJump(new StuntTracker(), { landPitch: -slope, slopePitch: -slope }).events[0].jump.clean, true, 'parallel to landing ramp is clean');

  // Failing cases: each one still records the jump (airtime/length) but marks clean: false
  const badCases = [
    ['wheel hanging', { wheelsDown: false }],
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

  // Teleport / placement change mid-flight cancels silently (even after settle steps)
  const tp = new StuntTracker();
  tp.step(STEP, 1, baseSample(), ENV, []);
  for (let i = 1; i <= 70; i++) tp.step(STEP, 1 + i * STEP, baseSample({ airborne: true, y: 1.5, z: -i * 0.2 }), ENV, []);
  for (let i = 0; i < 45; i++) tp.step(STEP, 2 + i * STEP, baseSample({ airborne: false, placement: 1, z: -20 - i * 0.15 }), ENV, []);
  assert.equal(tp.takeEvents().length, 0, 'placement change cancels jump');
});

ok('real 120 Hz Vehicle: washboard road never scores a jump; real ramp launch does', () => {
  const node = () => new Object3D();
  const rig = () => ({ root: node(), body: node(), steer: { fl: node(), fr: node() }, wheels: { fl: node(), fr: node(), rl: node(), rr: node() }, brakeLights: [], driverEye: node() });

  // 1. Washboard road (Mabou Mines Road) at full throttle for 8 seconds -> 0 jumps!
  const wbTerrain = {
    heightAt: () => 40,
    withContactHeight: (_, r) => r(),
    surfaceAt: () => ({ ground: 40, canopy: 0, kind: 3, washboard: true, roadDist: 0, halfWidth: 4, level: 8, mineral: false }),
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
  }
  assert.equal(wbScore.score.recent.filter(e => e.kind === 'airtime').length, 0, 'washboard road never triggers a jump');

  // 2. Physical 12 m ramp rising 2.4 m (same ramp geometry as vehicle-nits-check.mjs) -> clean jump!
  const rampH = (_x, z) => {
    const along = -z;
    return 40 + (along > 20 && along < 32 ? (along - 20) * 0.2 : 0);
  };
  const rTerrain = {
    heightAt: rampH,
    withContactHeight: (_, r) => r(),
    surfaceAt: (x, z) => ({ ground: rampH(x, z), canopy: 0, kind: 1, washboard: false, roadDist: 0, halfWidth: 8, level: 8, mineral: false }),
  };
  const rRoads = { roads: [], deckHeight: () => null, nearest: () => null };
  const rCar = new Vehicle(rig(), rTerrain, rRoads, 0, CAR_SPEC);
  rCar.assist = 0; rCar.place(0, 0, 0); rCar.vz = -20; rCar.speed = 20;
  const shared = new ScoreStream();
  const rScore = new StuntScore({
    score: shared, groundAt: (x, z) => rTerrain.heightAt(x, z), placeAt: () => 'route', subjectAt: () => undefined, collectTargets: () => {},
  }, false);
  for (let i = 0; i < 5 * 120; i++) {
    rScore.withImpactWatch(rCar, () => {
      rCar.update(STEP, { throttle: 1, steer: 0, handbrake: false }, () => {
        rScore.step(STEP, rCar, true, 0);
      });
    });
  }
  const jumps = shared.recent.filter(e => e.kind === 'airtime');
  assert.equal(jumps.length, 1, `real ramp launch emits 1 jump, got ${jumps.length}`);
  assert.ok(jumps[0].jump.seconds >= JUMP_MIN_SECONDS, `airtime ${jumps[0].jump.seconds}`);
  assert.ok(jumps[0].jump.length >= JUMP_MIN_LENGTH, `length ${jumps[0].jump.length}`);
  assert.equal(jumps[0].jump.clean, true, 'real ramp landing on flat ground is clean');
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

  // 9. Target disappearing from scan list after clean close pass still scores
  const vanish = new StuntTracker();
  const vt = targetAt(ENV.radius + 0.9 + 0.5, -10, 'lot:99');
  vanish.step(STEP, 1, baseSample({ z: -10, vz: -20, speed: 20 }), ENV, [vt]);
  vanish.step(STEP, 1 + STEP, baseSample({ z: -10 - 20 * STEP, vz: -20, speed: 20 }), ENV, []);
  assert.equal(vanish.takeEvents().length, 1, 'exiting scan radius finishes pass');
});

ok('animals, people and protected places never score and never show on-screen feedback', () => {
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
    mono.step(STEP, t, baseSample({ airborne: true, y: 1.5, z: -18 * (i * STEP) }), ENV, []);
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

ok('StuntScore withImpactWatch restores original onSolidImpact cleanly', () => {
  let called = 0;
  const orig = () => { called++; };
  const ride = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, roll: 0, speed: 0, airborne: false,
    spec: CAR_SPEC, onSolidImpact: orig,
  };
  const sc = new StuntScore({ groundAt: () => 0, placeAt: () => 'route', subjectAt: () => undefined, collectTargets: () => {} }, false);
  sc.withImpactWatch(ride, () => { ride.onSolidImpact(8); });
  assert.equal(called, 1);
  assert.equal(ride.onSolidImpact, orig);
  // Prototype-inherited onSolidImpact leaves no own property after restore
  const proto = { onSolidImpact() { called++; } };
  const child = Object.assign(Object.create(proto), {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, roll: 0, speed: 0, airborne: false, spec: CAR_SPEC,
  });
  sc.withImpactWatch(child, () => { child.onSolidImpact(8); });
  assert.equal(called, 2);
  assert.equal(Object.prototype.hasOwnProperty.call(child, 'onSolidImpact'), false);
});

console.log(`stunt score rules: ${passed} groups passed`);
