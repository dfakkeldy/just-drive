// Cattle rustling rules, ScoreStream / ScoreBook / Feedback / board-rules integration, and control-verified mutants.
// Run via: node tools/run-node-check.mjs tools/cattle-rustling-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import {
  CATTLE, CATTLE_ALIGHT_PHASES, CATTLE_BASE, CATTLE_BOARD_PHASES, CATTLE_BULL_SLOT, CATTLE_KIND, CATTLE_MAX_SIZE,
  CATTLE_MIN_DISTANCE, CATTLE_MIN_GAP_SECONDS, CATTLE_ROOF, CATTLE_TRAILER,
  canCarryBullOnRoof, cattleFiredTag, cattleModeCode, cattleModeFromCode, cattlePoints, cattleReadout, cattleSize,
  clearOfVehicle, createCattleSlot, evaluateOffer, isCattleAboard, isTrailerOccupiedByCattle, offerRangeFor,
  parkControlledCattle, resetAllCattle, segmentClear, stepCattle, taintCattle, trailerAlightRampPose, trailerBoardRampPose, triggerCattleAction,
} from '../web/src/cattle-rules.ts';
import { BULL_PAINT } from '../web/src/bull-paint-rules.ts';
import { findPlace, placesFor } from '../web/src/places.ts';
import { CattleFeedback } from '../web/src/cattle-feedback.ts';
import { ScoreStream } from '../web/src/score-events.ts';
import { POINTS, ScoreBook, eventSize, offenceLabel, scores } from '../web/src/score-rules.ts';
import { BOARD_VERSION, judgePost, newDevice, sendsEvent, wireEvent } from '../web/src/board-rules.ts';
import { dailyPlan, drawCard, supplyFor } from '../web/src/daily-rules.ts';

const root = process.env.MMM_ROOT ?? resolve(import.meta.dirname, '..');

const clearHazards = {
  clearAt: () => true,
  groundAt: () => 12,
};

function makeVehicle(over = {}) {
  return {
    x: 0, y: 12, z: 0, heading: 0, speed: 0, roll: 0, sunk: false,
    rideKind: 'car', trailerAttached: false, trailerFull: false, fleetBusy: false,
    trailerX: 0, trailerY: 12, trailerZ: 8.8, trailerHeading: 0, trailerRoll: 0,
    ...over,
  };
}

function runBase() {
  let passed = 0;
  const ok = (name, fn) => { fn(); passed++; };

  ok('treat offer: offered when near and slow/stopped, hidden when too fast, too far, or fleet busy', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, -6, 0, 12);
    const slow = evaluateOffer([cow], makeVehicle({ speed: 1.2 }), false);
    assert.equal(slow?.kind, 'treat');
    assert.match(slow.label, /^X · /);
    const touchOffer = evaluateOffer([cow], makeVehicle({ speed: 0 }), true);
    assert.equal(touchOffer?.kind, 'treat');
    assert.doesNotMatch(touchOffer.label, /^X · /);
    assert.equal(evaluateOffer([cow], makeVehicle({ speed: CATTLE.offerMaxSpeed + 0.5 }), false), null, 'too fast hides treat');
    assert.equal(evaluateOffer([cow], makeVehicle({ z: CATTLE.offerRange + 10 }), false), null, 'too far hides treat');
    assert.equal(evaluateOffer([cow], makeVehicle({ fleetBusy: true }), false), null, 'fleet busy hides treat');
  });

  ok('follow: frame-rate independent cow pace at 60 Hz and 120 Hz, and routes around a vehicle ahead', () => {
    for (const hz of [60, 120]) {
      const dt = 1 / hz;
      const cow = createCattleSlot('cow:road', 'cow', 0, -8, 0, 12);
      triggerCattleAction([cow], makeVehicle({ x: 0, z: 0, speed: 0 }), clearHazards, 'day:1', 1, () => 'route');
      const vDrive = makeVehicle({ x: 0, z: -26, speed: 2.5 });
      const beforeZ = cow.z;
      for (let i = 0; i < 4 * hz; i++) {
        stepCattle([cow], vDrive, clearHazards, dt, 'day:1', 2 + i * dt, () => 'route');
      }
      const moved = Math.hypot(cow.x, cow.z - beforeZ);
      assert.ok(moved > 5.0 && moved <= CATTLE.cowWalkSpeed * 4 + 0.15, `${hz} Hz moved ${moved} m (expected <= ${CATTLE.cowWalkSpeed * 4})`);
    }
    // Cow offered a treat 8 m directly ahead of a stationary car walks around without entering its body.
    const frontCow = createCattleSlot('cow:road', 'cow', 0, -8, 0, 12);
    const parked = makeVehicle({ x: 0, z: 0, heading: 0, speed: 0 });
    triggerCattleAction([frontCow], parked, clearHazards, 'day:1', 1, () => 'route');
    for (let i = 0; i < 360; i++) {
      stepCattle([frontCow], parked, clearHazards, 1 / 60, 'day:1', 2 + i / 60, () => 'route');
      assert.equal(clearOfVehicle(frontCow.x, frontCow.z, parked), true, `cow never entered car footprint at step ${i}`);
    }
  });

  ok('too fast: cow stops when vehicle exceeds maxFollowSpeed and gives up calmly after giveUpSeconds', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow], makeVehicle({ z: -5 }), clearHazards, 'day:1', 1, () => 'route');
    const fast = makeVehicle({ z: -12, speed: CATTLE.maxFollowSpeed + 2 });
    const startZ = cow.z;
    let gaveUpNotice = false;
    for (let i = 0; i < Math.ceil((CATTLE.giveUpSeconds + 1) / 0.2); i++) {
      const s = stepCattle([cow], fast, clearHazards, 0.2, 'day:1', 2 + i * 0.2, () => 'route');
      if (i === 1) {
        assert.equal(cow.stopReason, 'tooFast');
        assert.equal(cow.moving, false);
        assert.equal(cow.z, startZ, 'cow stayed put when vehicle was too fast');
      }
      if (s.notices.some(n => /lost interest/i.test(n.text))) gaveUpNotice = true;
      assert.equal(s.events.length, 0, 'giving up calmly scores nothing');
    }
    assert.ok(cow.state === 'returning' || cow.state === 'idle', `gave up calmly: ${cow.state}`);
    assert.equal(gaveUpNotice, true);
  });

  ok('too far: cow stops when vehicle pulls past maxFollowDist and gives up calmly', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow], makeVehicle({ z: -4 }), clearHazards, 'day:1', 1, () => 'route');
    cow.z = -10;
    const far = makeVehicle({ z: -(CATTLE.maxFollowDist + 20), speed: 1 });
    for (let i = 0; i < Math.ceil((CATTLE.giveUpSeconds + 1) / 0.2); i++) {
      stepCattle([cow], far, clearHazards, 0.2, 'day:1', 2 + i * 0.2, () => 'route');
      if (i === 1) {
        assert.equal(cow.stopReason, 'tooFar');
        assert.equal(cow.z, -10, 'cow did not chase past maxFollowDist');
      }
    }
    assert.equal(cow.state, 'returning');
  });

  ok('hazards: cow stays out of houses, water and guardrails during follow, boarding and unloading', () => {
    const blockedWall = {
      clearAt: (x, z, r) => !(z <= -4 + r && z >= -6 - r && Math.abs(x) <= 2.5 + r),
      groundAt: () => 12,
    };
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow], makeVehicle({ z: -3 }), blockedWall, 'day:1', 1, () => 'route');
    const ahead = makeVehicle({ z: -15, speed: 1 });
    for (let i = 0; i < 60; i++) {
      stepCattle([cow], ahead, blockedWall, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
      assert.equal(blockedWall.clearAt(cow.x, cow.z, CATTLE.cowRadius), true, 'cow never entered blocked zone');
    }
    // Completely blocked terrain cannot board a trailer or unload onto blocked ground.
    const trapped = { clearAt: () => false, groundAt: () => 12 };
    const cowBlocked = createCattleSlot('cow:road', 'cow', 0, 13.5, 0, 12);
    const truck = makeVehicle({
      rideKind: 'truck', x: 0, z: 0, speed: 0,
      trailerAttached: true, trailerFull: false, trailerX: 0, trailerZ: 9, trailerHeading: 0,
    });
    triggerCattleAction([cowBlocked], truck, trapped, 'day:1', 1, () => 'route');
    for (let i = 0; i < 40; i++) stepCattle([cowBlocked], truck, trapped, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
    assert.notEqual(cowBlocked.state, 'onTrailer', 'boarding blocked when approach crosses obstacles');
    assert.notEqual(cowBlocked.state, 'boarding');
    assert.equal(segmentClear(0, 0, 0, -8, blockedWall), false, 'segmentClear catches wall between endpoints');

    // Boxed-in cow never moves and gives up calmly.
    const cow2 = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow2], makeVehicle({ z: -3 }), clearHazards, 'day:1', 1, () => 'route');
    for (let i = 0; i < 70; i++) stepCattle([cow2], makeVehicle({ z: -14, speed: 1 }), trapped, 0.2, 'day:1', 2 + i * 0.2, () => 'route');
    assert.equal(cow2.x, 0); assert.equal(cow2.z, 0);
    assert.ok(cow2.state === 'returning' || cow2.state === 'idle');
  });

  ok('trailer loading: cow walks up ramp, reserves deck against Fleet, rides far, handles drive-off during unload and scores', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, 14, 0, 12);
    const truck = makeVehicle({
      rideKind: 'truck', x: 0, z: 0, speed: 0,
      trailerAttached: true, trailerFull: false, trailerX: 0, trailerZ: 9, trailerHeading: 0,
    });
    const offer = triggerCattleAction([cow], truck, clearHazards, 'day:1', 1, () => 'route');
    assert.equal(offer.handled, true);
    assert.equal(cow.state, 'following');

    let sawRampDown = false;
    for (let i = 0; i < 85; i++) {
      const s = stepCattle([cow], truck, clearHazards, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
      if (s.rampFraction !== null && s.rampFraction > 0.5) sawRampDown = true;
    }
    assert.equal(sawRampDown, true, 'trailer ramps lowered for boarding');
    assert.equal(cow.state, 'onTrailer', 'cow stands aboard trailer');
    assert.equal(isCattleAboard(cow.state), true);
    assert.equal(isTrailerOccupiedByCattle([cow]), true, 'deck reserved against Fleet loading');

    // Drive 180 m at highway speed (must NOT startle while aboard!).
    const driving = { ...truck, z: -180, trailerZ: -171, speed: 22 };
    stepCattle([cow], driving, clearHazards, 0.1, 'day:1', 20, () => 'route');
    assert.equal(cow.state, 'onTrailer');
    assert.equal(cow.tainted, false, 'driving fast with cow aboard does not startle');

    // Start unloading, then creep or accelerate away mid-ramp -> cow stays safely aboard and folds ramps!
    const stopped = { ...driving, speed: 0 };
    triggerCattleAction([cow], stopped, clearHazards, 'day:1', 24, () => 'route');
    assert.equal(cow.state, 'alighting');
    const abortStep = stepCattle([cow], { ...stopped, speed: 1.2 }, clearHazards, 0.2, 'day:1', 24.5, () => 'route');
    assert.equal(cow.state, 'onTrailer', 'creeping mid-unload keeps cow safely aboard');
    assert.equal(abortStep.rampFraction, 0, 'ramps fold back up on abort');

    // Now stop and set cow down cleanly.
    const dropOffer = evaluateOffer([cow], stopped, false);
    assert.equal(dropOffer?.kind, 'drop');
    assert.match(dropOffer.label, /Let cow down/);
    triggerCattleAction([cow], stopped, clearHazards, 'day:1', 25, () => 'route');
    assert.equal(cow.state, 'alighting');
    const scored = [];
    for (let i = 0; i < 75; i++) {
      const s = stepCattle([cow], stopped, clearHazards, 0.1, 'day:1', 26 + i * 0.1, () => 'route');
      scored.push(...s.events);
    }
    assert.equal(cow.state, 'returning');
    assert.equal(isTrailerOccupiedByCattle([cow]), false);
    assert.equal(scored.length, 1);
    assert.equal(scored[0].kind, CATTLE_KIND);
    assert.equal(scored[0].cattle.animal, 'cow');
    assert.equal(scored[0].cattle.carrier, 'trailer');
    assert.equal(scored[0].cattle.slot, 0);
    assert.ok(scored[0].cattle.distance > 170);
    assert.ok(cattlePoints(scored[0].cattle) > 70);
  });

  ok('boarding abort never drops cow through deck; unloading detaches cleanly on ground and keeps cow pace', () => {
    const truck = makeVehicle({
      rideKind: 'truck', x: 0, z: 0, speed: 0,
      trailerAttached: true, trailerFull: false, trailerX: 0, trailerZ: 9, trailerHeading: 0,
    });
    // 1) Accelerating while cow is already on the deck (p = 0.70) keeps her aboard instead of dropping under the trailer.
    const cowDeck = createCattleSlot('cow:road', 'cow', 0, 14, 0, 12);
    triggerCattleAction([cowDeck], truck, clearHazards, 'day:1', 1, () => 'route');
    for (let i = 0; i < 52; i++) stepCattle([cowDeck], truck, clearHazards, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
    assert.equal(cowDeck.state, 'boarding');
    assert.ok(cowDeck.boardProgress >= CATTLE_BOARD_PHASES.rampUpEnd && cowDeck.boardProgress < 0.85);
    stepCattle([cowDeck], { ...truck, speed: 4 }, clearHazards, 0.1, 'day:1', 8, () => 'route');
    assert.equal(cowDeck.state, 'onTrailer', 'aborting while on deck keeps cow safely aboard');

    // 2) Accelerating while cow is climbing the ramp (p = 0.48) exits clear behind the ramp foot (never left floating on the ramp).
    const cowRamp = createCattleSlot('cow:road', 'cow', 0, 14, 0, 12);
    triggerCattleAction([cowRamp], truck, clearHazards, 'day:1', 1, () => 'route');
    for (let i = 0; i < 36; i++) stepCattle([cowRamp], truck, clearHazards, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
    assert.equal(cowRamp.state, 'boarding');
    assert.ok(cowRamp.boardProgress >= CATTLE_BOARD_PHASES.approachEnd && cowRamp.boardProgress < CATTLE_BOARD_PHASES.rampUpEnd);
    stepCattle([cowRamp], { ...truck, speed: 4 }, clearHazards, 0.1, 'day:1', 8, () => 'route');
    assert.equal(cowRamp.state, 'following');
    assert.equal(clearOfVehicle(cowRamp.x, cowRamp.z, truck), true, 'ramp abort places cow clear of trailer footprint');
    assert.ok(cowRamp.z >= truck.trailerZ + CATTLE_TRAILER.rampFootZ, `ramp abort puts cow on flat ground behind ramp foot (${cowRamp.z})`);

    // 2b) Fleet interrupting a cow already on the deck (p = 0.70) exits clear of the trailer deck footprint.
    const cowBusy = createCattleSlot('cow:road', 'cow', 0, 14, 0, 12);
    triggerCattleAction([cowBusy], truck, clearHazards, 'day:1', 1, () => 'route');
    for (let i = 0; i < 52; i++) stepCattle([cowBusy], truck, clearHazards, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
    assert.equal(clearOfVehicle(cowBusy.x, cowBusy.z, truck), false, 'cow is inside deck footprint before abort');
    stepCattle([cowBusy], { ...truck, fleetBusy: true }, clearHazards, 0.1, 'day:1', 8, () => 'route');
    assert.equal(cowBusy.state, 'returning');
    assert.equal(clearOfVehicle(cowBusy.x, cowBusy.z, truck), true, 'fleet-busy deck abort exits clear of trailer footprint');

    // 3) Unloading past p = 0.66 detaches onto frozen ground foot; driving away folds ramp without dragging cow.
    const cowUnload = createCattleSlot('cow:road', 'cow', 0, 100, 0, 12);
    cowUnload.state = 'onTrailer'; cowUnload.x = 0; cowUnload.z = 8.2;
    triggerCattleAction([cowUnload], truck, clearHazards, 'day:1', 20, () => 'route');
    for (let i = 0; i < 46; i++) stepCattle([cowUnload], truck, clearHazards, 0.1, 'day:1', 20.1 + i * 0.1, () => 'route');
    assert.equal(cowUnload.state, 'alighting');
    assert.ok(cowUnload.boardProgress >= CATTLE_ALIGHT_PHASES.rampDownWalkEnd);
    const savedFootZ = cowUnload.footZ;
    const savedToZ = cowUnload.toZ;
    // Truck accelerates 30 m forward while cow is already on ground: ramp folds and cow stays strictly between frozen foot and drop spot.
    const movedTruck = { ...truck, z: -30, trailerZ: -21, speed: 8 };
    const detachedStep = stepCattle([cowUnload], movedTruck, clearHazards, 0.1, 'day:1', 25, () => 'route');
    assert.equal(detachedStep.rampFraction, 0, 'ramp folds when trailer moves after cow is on ground');
    assert.ok(cowUnload.z >= Math.min(savedFootZ, savedToZ) - 0.01 && cowUnload.z <= Math.max(savedFootZ, savedToZ) + 0.01,
      `cow stays on frozen ground exit path (${cowUnload.z} between ${savedFootZ} and ${savedToZ})`);

    // 4) Reversing trailer onto cow's ground exit path taints her (zero score) and relocates clear of vehicle.
    const cowRev = createCattleSlot('cow:road', 'cow', 0, 100, 0, 12);
    cowRev.state = 'onTrailer'; cowRev.x = 0; cowRev.z = 8.2;
    triggerCattleAction([cowRev], truck, clearHazards, 'day:1', 40, () => 'route');
    for (let i = 0; i < 45; i++) stepCattle([cowRev], truck, clearHazards, 0.1, 'day:1', 40.1 + i * 0.1, () => 'route');
    const reversingTruck = { ...truck, z: 5, trailerZ: 14, speed: -3 };
    const revStep = stepCattle([cowRev], reversingTruck, clearHazards, 0.1, 'day:1', 45, () => 'route');
    assert.equal(cowRev.state, 'returning', 'encroaching trailer settles cow cleanly');
    assert.equal(cowRev.tainted, true, 'reversing trailer contact during ground exit taints cow');
    assert.equal(revStep.events.length, 0, 'bumped cow during unloading ground exit scores 0');
    assert.equal(clearOfVehicle(cowRev.x, cowRev.z, reversingTruck), true, 'settled cow stays clear of reversing trailer');

    // 5) Boarding and unloading ramp choreography stay at or under CATTLE.cowWalkSpeed on every segment.
    const approachTime = (CATTLE_BOARD_PHASES.approachEnd - CATTLE_BOARD_PHASES.rampDownEnd) * CATTLE.boardDuration;
    assert.ok(CATTLE.trailerBoardDist / approachTime <= CATTLE.cowWalkSpeed + 1e-6, 'boarding ground approach within cow pace');
    for (let i = 0; i < 100; i++) {
      const p0 = CATTLE_BOARD_PHASES.approachEnd + (CATTLE_BOARD_PHASES.deckEnd - CATTLE_BOARD_PHASES.approachEnd) * (i / 100);
      const p1 = CATTLE_BOARD_PHASES.approachEnd + (CATTLE_BOARD_PHASES.deckEnd - CATTLE_BOARD_PHASES.approachEnd) * ((i + 1) / 100);
      const a = trailerBoardRampPose(p0), b = trailerBoardRampPose(p1);
      const spd = Math.hypot(b.lz - a.lz, b.ly - a.ly) / ((p1 - p0) * CATTLE.boardDuration);
      assert.ok(spd <= CATTLE.cowWalkSpeed + 1e-6, `boarding ramp/deck speed ${spd.toFixed(2)} <= ${CATTLE.cowWalkSpeed}`);
    }
    for (let i = 0; i < 100; i++) {
      const p0 = CATTLE_ALIGHT_PHASES.rampDownEnd + (CATTLE_ALIGHT_PHASES.rampDownWalkEnd - CATTLE_ALIGHT_PHASES.rampDownEnd) * (i / 100);
      const p1 = CATTLE_ALIGHT_PHASES.rampDownEnd + (CATTLE_ALIGHT_PHASES.rampDownWalkEnd - CATTLE_ALIGHT_PHASES.rampDownEnd) * ((i + 1) / 100);
      const a = trailerAlightRampPose(p0), b = trailerAlightRampPose(p1);
      const spd = Math.hypot(b.lz - a.lz, b.ly - a.ly) / ((p1 - p0) * CATTLE.alightDuration);
      assert.ok(spd <= CATTLE.cowWalkSpeed + 1e-6, `alighting deck/ramp speed ${spd.toFixed(2)} <= ${CATTLE.cowWalkSpeed}`);
    }
  });

  ok('client and Today\'s board align on 5 s inter-animal cooldown (judgePost accepts valid drops)', () => {
    const cow0 = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    const cow1 = createCattleSlot('cow:herd:0', 'cow', 2, 0, 0, 12);
    // Both cows already 35 m from home in returning state (two nearby unscored cows).
    cow0.state = 'returning'; cow0.x = 0; cow0.z = -35;
    cow1.state = 'returning'; cow1.x = 2; cow1.z = -35;
    const slots = [cow0, cow1];
    const parked = makeVehicle({ x: 0, z: -38, speed: 0 });

    // Treat + leave cow 0 at t = 10.1 -> scores.
    triggerCattleAction(slots, parked, clearHazards, 'day:1', 10.0, () => 'route');
    const drop0 = triggerCattleAction(slots, parked, clearHazards, 'day:1', 10.1, () => 'route');
    assert.ok(drop0.event !== null, 'first cow scores at t=10.1');

    // Treat + try to leave cow 1 only 1 s later (t = 11.1) -> client holds off so Today's board never rejects the run!
    triggerCattleAction(slots, { ...parked, x: 2 }, clearHazards, 'day:1', 11.0, () => 'route');
    const tooSoon = triggerCattleAction(slots, { ...parked, x: 2 }, clearHazards, 'day:1', 11.1, () => 'route');
    assert.equal(tooSoon.event, null, 'second cow held off within CATTLE_MIN_GAP_SECONDS');
    assert.equal(cow1.state, 'following', 'second cow stays ready instead of burning its score');

    // After CATTLE_MIN_GAP_SECONDS (t = 15.2) -> second cow scores cleanly.
    const drop1 = triggerCattleAction(slots, { ...parked, x: 2 }, clearHazards, 'day:1', 15.2, () => 'route');
    assert.ok(drop1.event !== null, 'second cow scores after cooldown');

    // Feed both emitted events straight into Today's board judgePost -> must be accepted!
    const date = '2026-12-19', area = 'mabou';
    const plan = dailyPlan(date, area);
    const supply = { boxes: true, lawns: true, relief: true, painter: true, fish: true };
    const squares = drawCard(plan.seed, supplyFor(plan, supply));
    assert.equal(squares.length, 9);
    const wire = [wireEvent(drop0.event), wireEvent(drop1.event)];
    const book = new ScoreBook();
    book.add(drop0.event); book.add(drop1.event);
    const dev = newDevice(Uint8Array.from({ length: 16 }, (_, i) => i + 1));
    const verdict = judgePost({
      v: BOARD_VERSION, area, date, seed: plan.seed, device: dev, handle: 'Frost Heave',
      played: 20, supply, events: wire,
      claim: { points: Math.round(book.total), step: book.step, time: 20, squares: 0 },
    }, area, date, Date.UTC(2026, 11, 19, 15, 0, 0));
    assert.equal(verdict.ok, true, `judgePost accepted client-emitted cattle events: ${JSON.stringify(verdict)}`);
  });

  ok('trailer rollover and emergency dismount with no dry ground send animal straight home unhurt', () => {
    const cow = createCattleSlot('cow:road', 'cow', 10, 20, 0, 12);
    cow.state = 'onTrailer'; cow.x = 10; cow.z = -150;
    const rolledTrailer = makeVehicle({
      rideKind: 'truck', x: 10, z: -159, speed: 0,
      trailerAttached: true, trailerFull: false, trailerX: 10, trailerZ: -150, trailerHeading: 0,
      trailerRoll: Math.PI,
    });
    const r1 = stepCattle([cow], rolledTrailer, clearHazards, 0.1, 'day:1', 20, () => 'route');
    assert.equal(cow.state, 'returning', 'trailer rollover dismounts cow safely');
    assert.equal(r1.events.length, 0);

    // Emergency dismount over water / no clear ground -> sends straight home (never stranded underwater!).
    const bull = createCattleSlot('bull:highland', 'bull', 50, 80, 0.3, 12);
    bull.state = 'onRoof'; bull.x = 50; bull.z = -200;
    const wetHazards = { clearAt: () => false, groundAt: () => -5 };
    const sunkCar = makeVehicle({ x: 50, z: -200, sunk: true });
    stepCattle([bull], sunkCar, wetHazards, 0.1, 'day:1', 30, () => 'route');
    assert.equal(bull.state, 'idle', 'no dry bank sends animal straight home');
    assert.equal(bull.x, 50); assert.equal(bull.z, 80);
    assert.equal(bull.needsRestoreHome, true);
  });

  ok('trailer full: refuses boarding when SXS/bike strapped/moving, Fleet busy, or another cow already aboard', () => {
    const cow1 = createCattleSlot('cow:road', 'cow', 0, 13.5, 0, 12);
    const fullTruck = makeVehicle({
      rideKind: 'truck', x: 0, z: 0, speed: 0,
      trailerAttached: true, trailerFull: true, trailerX: 0, trailerZ: 9, trailerHeading: 0,
    });
    triggerCattleAction([cow1], fullTruck, clearHazards, 'day:1', 1, () => 'route');
    const step = stepCattle([cow1], fullTruck, clearHazards, 0.1, 'day:1', 2, () => 'route');
    assert.equal(step.trailerFull, true);
    assert.equal(cow1.state, 'following', 'cow does not board a full trailer');
    assert.ok(step.notices.some(n => /trailer full/i.test(n.text)), 'says trailer full');

    // Second cow cannot board when first cow is already aboard.
    const cowA = createCattleSlot('cow:road', 'cow', 0, 13.5, 0, 12);
    const cowB = createCattleSlot('cow:herd:0', 'cow', 1, 13.5, 0, 12);
    cowA.state = 'onTrailer';
    cowB.state = 'following';
    const emptyTruck = { ...fullTruck, trailerFull: false };
    const step2 = stepCattle([cowA, cowB], emptyTruck, clearHazards, 0.1, 'day:1', 10, () => 'route');
    assert.equal(step2.trailerFull, true);
    assert.equal(cowB.state, 'following', 'only one cow at a time');

    // Fleet busy prevents boarding even on an empty trailer.
    const cowC = createCattleSlot('cow:road', 'cow', 0, 13.5, 0, 12);
    cowC.state = 'following';
    stepCattle([cowC], { ...emptyTruck, fleetBusy: true }, clearHazards, 0.1, 'day:1', 12, () => 'route');
    assert.equal(cowC.state, 'following', 'Fleet busy blocks cattle boarding');
  });

  ok('Highland bull: too proud for the trailer, jumps on car or pickup roof, refuses bike/horse, scores roof bonus', () => {
    const bull = createCattleSlot('bull:highland', 'bull', 3, -4, 0, 12);
    const bike = makeVehicle({ rideKind: 'bike', speed: 0 });
    assert.equal(canCarryBullOnRoof('bike'), false);
    assert.equal(canCarryBullOnRoof('sxs'), false);
    assert.equal(canCarryBullOnRoof('horse'), false);
    assert.equal(canCarryBullOnRoof('car'), true);
    assert.equal(canCarryBullOnRoof('gt'), true);
    assert.equal(canCarryBullOnRoof('ev'), true);
    assert.equal(canCarryBullOnRoof('truck'), true);
    const blocked = evaluateOffer([bull], bike, false);
    assert.equal(blocked?.kind, 'blocked');
    assert.equal(blocked?.reason, 'noRoof');

    const pickupWithTrailer = makeVehicle({
      rideKind: 'truck', x: 0, z: 0, speed: 0,
      trailerAttached: true, trailerFull: false, trailerX: 0, trailerZ: 9, trailerHeading: 0,
    });
    const res = triggerCattleAction([bull], pickupWithTrailer, clearHazards, 'day:1', 1, () => 'route');
    assert.equal(res.handled, true);
    assert.equal(bull.state, 'jumpingOn');
    assert.match(res.notice.text, /too proud for the trailer/i);

    for (let i = 0; i < 10; i++) stepCattle([bull], pickupWithTrailer, clearHazards, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
    assert.equal(bull.state, 'onRoof');
    assert.ok(Math.abs(bull.y - (12 + CATTLE_ROOF.truck.y)) < 0.01);

    const far = { ...pickupWithTrailer, z: -200, trailerZ: -191, speed: 0 };
    stepCattle([bull], far, clearHazards, 0.1, 'day:1', 20, () => 'route');
    triggerCattleAction([bull], far, clearHazards, 'day:1', 21, () => 'route');
    const evs = [];
    for (let i = 0; i < 10; i++) evs.push(...stepCattle([bull], far, clearHazards, 0.1, 'day:1', 22 + i * 0.1, () => 'route').events);
    assert.equal(evs.length, 1);
    assert.equal(evs[0].cattle.animal, 'bull');
    assert.equal(evs[0].cattle.carrier, 'roof');
    assert.equal(evs[0].cattle.slot, CATTLE_BULL_SLOT);
    const roofPts = cattlePoints(evs[0].cattle);
    const trailerPts = cattlePoints({ distance: evs[0].cattle.distance, animal: 'cow', carrier: 'trailer' });
    const walkPts = cattlePoints({ distance: evs[0].cattle.distance, animal: 'cow', carrier: 'walk' });
    assert.ok(roofPts > trailerPts && trailerPts > walkPts, `${roofPts} > ${trailerPts} > ${walkPts}`);

    const bull2 = createCattleSlot('bull:highland', 'bull', 3, -4, 0, 12);
    const car = makeVehicle({ rideKind: 'car', speed: 0 });
    triggerCattleAction([bull2], car, clearHazards, 'day:2', 1, () => 'route');
    for (let i = 0; i < 10; i++) stepCattle([bull2], car, clearHazards, 0.1, 'day:2', 2 + i * 0.1, () => 'route');
    assert.equal(bull2.state, 'onRoof');
    assert.ok(Math.abs(bull2.y - (12 + CATTLE_ROOF.car.y)) < 0.01);
    const rolled = stepCattle([bull2], { ...car, z: -100, roll: 2.8 }, clearHazards, 0.1, 'day:2', 15, () => 'route');
    assert.equal(bull2.state, 'returning', 'bull hops off safely on rollover');
    assert.equal(rolled.events.length, 0);
  });

  ok('Highland bull Places stop and paint-bull trip are within bull offer range while cow reach stays 14 m', () => {
    const place = findPlace(placesFor([0, 0]), 'highland-bull');
    assert.ok(place, 'highland-bull Places stop exists');
    const stopE = place.spawn?.e ?? place.e;
    const stopN = place.spawn?.n ?? place.n;
    const placeDist = Math.hypot(stopE - BULL_PAINT.bullEast, stopN - BULL_PAINT.bullNorth);
    const tripDist = Math.hypot(BULL_PAINT.placeSpawn.e - BULL_PAINT.bullEast, BULL_PAINT.placeSpawn.n - BULL_PAINT.bullNorth);
    assert.ok(placeDist < offerRangeFor('bull'), `Places stop (${placeDist.toFixed(2)} m) must be < bull offer range (${offerRangeFor('bull')} m)`);
    assert.ok(tripDist < offerRangeFor('bull'), `paint-bull trip (${tripDist.toFixed(2)} m) must be < bull offer range (${offerRangeFor('bull')} m)`);

    // Evaluate real world offset at the Places stop for car, pickup, bike, side-by-side, and multiplayer.
    const bull = createCattleSlot('bull:highland', 'bull', 0, 0, 0, 12);
    const dx = stopE - BULL_PAINT.bullEast;
    const dz = BULL_PAINT.bullNorth - stopN;
    for (const rideKind of ['car', 'truck']) {
      const offer = evaluateOffer([bull], makeVehicle({ x: dx, z: dz, rideKind, speed: 0 }), false);
      assert.equal(offer?.kind, 'treat', `${rideKind} gets treat at Places stop (${placeDist.toFixed(2)} m)`);
      assert.match(offer.label, /Offer bull a treat/);
    }
    for (const rideKind of ['bike', 'sxs', 'sxs-utility', 'horse']) {
      const blocked = evaluateOffer([bull], makeVehicle({ x: dx, z: dz, rideKind, speed: 0 }), false);
      assert.equal(blocked?.kind, 'blocked', `${rideKind} blocked at Places stop`);
      assert.equal(blocked?.reason, 'noRoof');
      assert.match(blocked.label, /roof/i);
    }
    // Multiplayer shows a clear blocked reason when stopped near the bull and never starts rustling.
    const mpVehicle = makeVehicle({ x: dx, z: dz, rideKind: 'car', speed: 0, multiplayer: true });
    const mpOffer = evaluateOffer([bull], mpVehicle, false);
    assert.equal(mpOffer?.kind, 'blocked');
    assert.equal(mpOffer?.reason, 'multiplayer');
    assert.match(mpOffer.label, /multiplayer/i);
    const mpAct = triggerCattleAction([bull], mpVehicle, clearHazards, 'day:1', 1, () => 'route');
    assert.equal(mpAct.handled, true);
    assert.match(mpAct.notice?.text ?? '', /multiplayer/i);
    assert.equal(bull.state, 'idle', 'multiplayer keeps rustling off');

    // Cow reach remains 14 m (not widened to 20 m).
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    assert.equal(offerRangeFor('cow'), CATTLE.offerRange);
    assert.equal(evaluateOffer([cow], makeVehicle({ x: 0, z: 15.5, speed: 0 }), false), null, 'cow out of reach beyond 14 m');
    assert.equal(evaluateOffer([bull], makeVehicle({ x: 0, z: 19.5, speed: 0 }), false)?.kind, 'treat', 'bull reachable along rail at 19.5 m');
    assert.equal(evaluateOffer([bull], makeVehicle({ x: 0, z: -19.5, speed: 0 }), false)?.kind, 'treat', 'bull reachable in opposite direction at 19.5 m');
    assert.equal(evaluateOffer([bull], makeVehicle({ x: 0, z: 21, speed: 0 }), false), null, 'bull out of reach past 20 m');
  });

  ok('Highland bull hops cleanly over guardrail (never through it) from 14.1 m Places stop and from 5.3 m', () => {
    const railTopY = 12.8;
    const railHazards = {
      clearAt: (x, _z, r) => !(x > 1.0 - r && x < 2.2 + r),
      groundAt: () => 12,
      railCrossing: (x0, z0, x1, z1) => {
        if ((x0 < 1.5 && x1 > 1.5) || (x0 > 1.5 && x1 < 1.5)) {
          const tA = (1.1 - x0) / (x1 - x0);
          const tB = (1.9 - x0) / (x1 - x0);
          const crossT = Math.sin(Math.min(1, Math.max(0, tA)) * Math.PI) <= Math.sin(Math.min(1, Math.max(0, tB)) * Math.PI) ? tA : tB;
          const landX = 4.5;
          const hopT = (1.1 - x0) / (landX - x0);
          return { topY: railTopY, crossT, hopT, landX, landY: 12, landZ: z0 + Math.sign(z1 - z0 || 1) * 1.5 };
        }
        return null;
      },
    };
    // 1. Places stop distance (~14.1 m south along road, bull behind guardrail at x=0, rail at x=1.5, car at x=5.3, z=13.1).
    const bullFar = createCattleSlot('bull:highland', 'bull', 0, 0, 0, 12);
    const carFar = makeVehicle({ x: 5.3, y: 12, z: 13.1, rideKind: 'car', speed: 0 });
    const resFar = triggerCattleAction([bullFar], carFar, railHazards, 'day:1', 1, () => 'route');
    assert.equal(resFar.handled, true);
    assert.equal(bullFar.state, 'jumpingOn');
    assert.equal(bullFar.jumpPhase, 'hopRail', 'long distance across rail hops rail first');
    let sawRailClear = false;
    let sawApproach = false;
    for (let i = 0; i < 120 && bullFar.state !== 'onRoof'; i++) {
      stepCattle([bullFar], carFar, railHazards, 0.05, 'day:1', 2 + i * 0.05, () => 'route');
      if (bullFar.jumpPhase === 'approach') sawApproach = true;
      if (bullFar.x >= 1.1 && bullFar.x <= 1.9) {
        sawRailClear = true;
        assert.ok(bullFar.y >= railTopY + 0.5, `bull must clear rail top (${railTopY}) at x=${bullFar.x.toFixed(2)}, got y=${bullFar.y.toFixed(2)}`);
      }
    }
    assert.equal(sawRailClear, true, 'sampled bull crossing over rail line');
    assert.equal(sawApproach, true, 'bull trotted along road side after clearing rail');
    assert.equal(bullFar.state, 'onRoof', 'bull finished on car roof');

    // 2. Direct jump from 5.3 m across guardrail: single high arc still clears rail top.
    const bullNear = createCattleSlot('bull:highland', 'bull', 0, 0, 0, 12);
    const carNear = makeVehicle({ x: 5.3, y: 12, z: 0, rideKind: 'truck', speed: 0 });
    triggerCattleAction([bullNear], carNear, railHazards, 'day:1', 10, () => 'route');
    assert.equal(bullNear.jumpPhase, 'toRoof');
    let sawNearClear = false;
    for (let i = 0; i < 40 && bullNear.state !== 'onRoof'; i++) {
      stepCattle([bullNear], carNear, railHazards, 0.025, 'day:1', 11 + i * 0.025, () => 'route');
      if (bullNear.x >= 1.1 && bullNear.x <= 2.1) {
        sawNearClear = true;
        assert.ok(bullNear.y >= railTopY + 0.5, `direct hop clears rail top (${railTopY}), got y=${bullNear.y.toFixed(2)}`);
      }
    }
    assert.equal(sawNearClear, true, 'sampled direct hop crossing rail line');
    assert.equal(bullNear.state, 'onRoof');

    // 3. Late-crossing guardrail hop (rail near end of hop segment, e.g. x=11.6 of landX=13): actual hopT lift still clears rail.
    const lateRail = {
      clearAt: (x, _z, r) => Math.abs(x - 11.6) > r,
      groundAt: () => 0,
      railCrossing: () => ({ topY: 0.74, crossT: 11.6 / 17, hopT: 11.6 / 13, landX: 13, landY: 0, landZ: 0 }),
    };
    const bullLate = createCattleSlot('bull:highland', 'bull', 0, 0, 0, 0);
    const carLate = makeVehicle({ x: 17, y: 0, z: 0, rideKind: 'car', speed: 0 });
    triggerCattleAction([bullLate], carLate, lateRail, 'day:1', 20, () => 'route');
    stepCattle([bullLate], carLate, lateRail, CATTLE.bullRailHopDuration * (11.6 / 13), 'day:1', 21, () => 'route');
    assert.ok(Math.abs(bullLate.x - 11.6) < 0.05);
    assert.ok(bullLate.y >= 0.74 + 0.5, `late-crossing rail hop clears 0.74 m rail, got y=${bullLate.y.toFixed(2)}`);

    // 4. Drop the bull without moving the car from the Places stop: return path hops back over the guardrail to idle at home.
    triggerCattleAction([bullFar], carFar, railHazards, 'day:1', 30, () => 'route');
    let sawReturnHop = false;
    for (let i = 0; i < 600 && bullFar.state !== 'idle'; i++) {
      stepCattle([bullFar], carFar, railHazards, 0.05, 'day:1', 31 + i * 0.05, () => 'route');
      if (bullFar.state === 'returning' && bullFar.jumpPhase === 'hopReturn') {
        sawReturnHop = true;
        if (bullFar.x >= 1.1 && bullFar.x <= 1.9) {
          assert.ok(bullFar.y >= railTopY + 0.5, `return hop clears rail top (${railTopY}) at x=${bullFar.x.toFixed(2)}, got y=${bullFar.y.toFixed(2)}`);
        }
      }
    }
    assert.equal(sawReturnHop, true, 'bull hopped back over guardrail on return');
    assert.equal(bullFar.state, 'idle', 'bull returned cleanly to idle home instead of stalling behind guardrail');
    assert.ok(Math.hypot(bullFar.x - bullFar.homeX, bullFar.z - bullFar.homeZ) < 0.01, 'bull landed on exact home coordinates');

    // 5. Emergency dismount mid-outbound hopRail must clear jumpPhase so next returning frame does not replay stale outbound hop.
    const bullAbort = createCattleSlot('bull:highland', 'bull', 0, 0, 0, 12);
    triggerCattleAction([bullAbort], carFar, railHazards, 'day:1', 80, () => 'route');
    assert.equal(bullAbort.jumpPhase, 'hopRail');
    stepCattle([bullAbort], { ...carFar, roll: 2.5 }, railHazards, 0.05, 'day:1', 81, () => 'route');
    assert.equal(bullAbort.state, 'returning');
    assert.equal(bullAbort.jumpPhase, 'toRoof', 'emergency dismount clears outbound hopRail phase');
    const dropX = bullAbort.x, dropZ = bullAbort.z;
    stepCattle([bullAbort], carFar, railHazards, 0.05, 'day:1', 81.05, () => 'route');
    assert.ok(Math.hypot(bullAbort.x - dropX, bullAbort.z - dropZ) < 0.5, 'next frame stays near drop point without snapping to stale hop arc');
  });

  ok('parkControlledCattle preserves per-shift scoring limits and taint across multiplayer toggles', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    cow.state = 'returning';
    cow.x = 120;
    cow.scoredShiftKey = 'day:1:run:1';
    cow.scoredAt = 42;
    const bull = createCattleSlot('bull:highland', 'bull', 10, 0, 0, 12);
    bull.state = 'following';
    bull.x = 25;
    taintCattle(bull, 'hit');
    parkControlledCattle([cow, bull], clearHazards);
    assert.equal(cow.state, 'idle');
    assert.equal(cow.x, 0);
    assert.equal(cow.scoredShiftKey, 'day:1:run:1', 'scoredShiftKey preserved on multiplayer toggle');
    assert.equal(cow.scoredAt, 42, 'scoredAt preserved on multiplayer toggle');
    assert.equal(bull.state, 'idle');
    assert.equal(bull.tainted, true, 'taint preserved on multiplayer toggle');
  });

  ok('no farming: circle back home, short hop, and same animal twice on same shift day all score 0', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow], makeVehicle({ z: -5 }), clearHazards, 'day:1', 1, () => 'route');
    cow.z = -(CATTLE_MIN_DISTANCE - 5);
    const shortDrop = triggerCattleAction([cow], makeVehicle({ z: cow.z - 4, speed: 0 }), clearHazards, 'day:1', 10, () => 'route');
    assert.equal(shortDrop.event, null, 'a few metres gives no points');

    const cowCircle = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cowCircle], makeVehicle({ z: -5 }), clearHazards, 'day:1', 1, () => 'route');
    cowCircle.x = 200; cowCircle.z = -200;
    cowCircle.x = 4; cowCircle.z = -4;
    const circleDrop = triggerCattleAction([cowCircle], makeVehicle({ x: 4, z: -8, speed: 0 }), clearHazards, 'day:1', 20, () => 'route');
    assert.equal(circleDrop.event, null, 'a circle gives no points');

    const cowRepeat = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cowRepeat], makeVehicle({ z: -5 }), clearHazards, 'day:1', 1, () => 'route');
    cowRepeat.z = -120;
    const first = triggerCattleAction([cowRepeat], makeVehicle({ z: -124, speed: 0 }), clearHazards, 'day:1', 30, () => 'route');
    assert.ok(first.event !== null && cattlePoints(first.event.cattle) > 0, 'first move scores');
    assert.equal(first.notice, null, 'route score uses ScoreStream feedback directly without overwriting Get Fired award');
    triggerCattleAction([cowRepeat], makeVehicle({ z: -124, speed: 0 }), clearHazards, 'day:1', 35, () => 'route');
    cowRepeat.z = -260;
    const second = triggerCattleAction([cowRepeat], makeVehicle({ z: -264, speed: 0 }), clearHazards, 'day:1', 60, () => 'route');
    assert.equal(second.event, null, 'same animal cannot score twice on same shift day');
    triggerCattleAction([cowRepeat], makeVehicle({ z: -264, speed: 0 }), clearHazards, 'day:2', 5, () => 'route');
    cowRepeat.z = -150;
    const nextDay = triggerCattleAction([cowRepeat], makeVehicle({ z: -154, speed: 0 }), clearHazards, 'day:2', 30, () => 'route');
    assert.ok(nextDay.event !== null, 'next shift day scores again');
  });

  ok('hit or startled animal never scores and calmly heads home', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    stepCattle([cow], makeVehicle({ x: 4, z: 0, speed: CATTLE.startleSpeed + 4 }), clearHazards, 0.1, 'day:1', 1, () => 'route');
    assert.equal(cow.tainted, true);
    assert.equal(cow.taintReason, 'startled');
    assert.equal(evaluateOffer([cow], makeVehicle({ x: 4, z: 0, speed: 0 }), false)?.kind, 'blocked');

    const cow2 = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow2], makeVehicle({ z: -5, speed: 0 }), clearHazards, 'day:1', 1, () => 'route');
    cow2.z = -100;
    const hitStep = stepCattle([cow2], makeVehicle({ z: -101, speed: 4 }), clearHazards, 0.1, 'day:1', 10, () => 'route');
    assert.equal(cow2.tainted, true);
    assert.equal(cow2.taintReason, 'hit');
    assert.equal(cow2.state, 'returning');
    assert.equal(hitStep.events.length, 0);

    const cow3 = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    cow3.state = 'following'; cow3.z = -150;
    cow3.tainted = true; cow3.taintReason = 'hit';
    const drop = triggerCattleAction([cow3], makeVehicle({ z: -154, speed: 0 }), clearHazards, 'day:1', 20, () => 'route');
    assert.equal(drop.event, null, 'tainted animal gives nothing');
  });

  ok('goes home: leaving the area or resetting the shift puts every animal back at its home pose', () => {
    const cow = createCattleSlot('cow:road', 'cow', 10, 20, 0.4, 12);
    const bull = createCattleSlot('bull:highland', 'bull', 50, 80, -0.3, 12);
    cow.state = 'returning'; cow.x = 10; cow.z = -140;
    stepCattle([cow, bull], makeVehicle({ x: 10, z: -500 }), clearHazards, 0.1, 'day:1', 30, () => 'route');
    assert.equal(cow.state, 'idle');
    assert.equal(cow.x, 10); assert.equal(cow.z, 20);
    assert.equal(cow.needsRestoreHome, true);

    bull.state = 'onRoof'; bull.x = 400; bull.z = -300; bull.tainted = true; bull.scoredShiftKey = 'day:1';
    resetAllCattle([cow, bull]);
    assert.equal(bull.state, 'idle');
    assert.equal(bull.x, 50); assert.equal(bull.z, 80); assert.equal(bull.heading, -0.3);
    assert.equal(bull.tainted, false); assert.equal(bull.scoredShiftKey, null);
    assert.equal(bull.needsRestoreHome, true);
  });

  ok('score-rules, ScoreStream, Get Fired award parity in CattleFeedback, and board-rules 5-tuple wire integration', () => {
    assert.equal(POINTS[CATTLE_KIND], CATTLE_BASE);
    assert.equal(offenceLabel(CATTLE_KIND), 'Cattle rustling');
    assert.equal(cattleModeFromCode(cattleModeCode({ animal: 'cow', carrier: 'walk' })).carrier, 'walk');
    assert.equal(cattleModeFromCode(cattleModeCode({ animal: 'cow', carrier: 'trailer' })).carrier, 'trailer');
    assert.equal(cattleModeFromCode(cattleModeCode({ animal: 'bull', carrier: 'roof' })).animal, 'bull');
    assert.match(cattleFiredTag({ distance: 120, animal: 'bull', carrier: 'roof' }), /bull on roof/);

    const goodEv = { kind: CATTLE_KIND, place: 'route', speed: 0, time: 12, cattle: { distance: 160, animal: 'bull', carrier: 'roof', slot: 5 } };
    const shortEv = { kind: CATTLE_KIND, place: 'route', speed: 0, time: 12, cattle: { distance: 10, animal: 'cow', carrier: 'walk', slot: 0 } };
    assert.equal(scores(goodEv), true);
    assert.equal(scores(shortEv), false, 'short move never scores in ScoreBook');
    assert.equal(scores({ ...goodEv, subject: 'animal' }), false, 'animal-hit subject never scores');
    for (const place of ['cemetery', 'church', 'busStop']) {
      assert.equal(scores({ ...goodEv, place }), false, `protected place ${place} never scores`);
      assert.equal(new ScoreBook().add({ ...goodEv, place }).points, 0);
    }
    assert.equal(eventSize(goodEv), cattleSize(goodEv.cattle));
    assert.ok(eventSize(goodEv) <= CATTLE_MAX_SIZE + 1e-12);
    assert.equal(sendsEvent(goodEv), true);
    assert.equal(sendsEvent(shortEv), false);
    assert.deepEqual(wireEvent(goodEv), [CATTLE_KIND, 12, 160, 2, 5]);

    // Get Fired novelty x2 award parity: 120 m walk base is 45, first-of-kind in ScoreBook is 90; feedback shows +90.
    const stream = new ScoreStream();
    const book = new ScoreBook();
    let lastAward = 0;
    stream.listen(e => { lastAward = book.add(e).points; });
    const fb = new CattleFeedback(stream, false, undefined, () => lastAward);
    const walkEv = { kind: CATTLE_KIND, place: 'route', speed: 0, time: 12, cattle: { distance: 120, animal: 'cow', carrier: 'walk', slot: 0 } };
    stream.report(walkEv);
    assert.equal(lastAward, 90, 'novelty x2 in ScoreBook');
    assert.equal(fb.moves, 1);
    assert.equal(fb.total, 90);
    assert.match(fb.last.text, /^\+90 · 120 m · COW \(LED\)$/);
    fb.update(0.1, null, null, true);
    assert.equal(fb.visible, true);
    stream.clear();
    fb.update(0.1, null, null, true);
    assert.equal(fb.moves, 0);
    assert.equal(fb.visible, false);
    fb.dispose();
  });

  ok('dry small-town voice stays free of real names, civic addresses and postal marks', () => {
    const src = readFileSync(join(root, 'web/src/cattle-rules.ts'), 'utf8');
    assert.doesNotMatch(src, /Canada Post|CUPW|USPS|Royal Mail/i);
    assert.doesNotMatch(src, /\b\d{2,4}\s+Mabou\b/i);
  });

  return passed;
}

const MUTANTS = [
  ['fast offer accepted', 'web/src/cattle-rules.ts',
    'if (Math.abs(v.speed) > CATTLE.offerMaxSpeed) return null;',
    'if (false) return null;'],
  ['fleet busy still offers treat', 'web/src/cattle-rules.ts',
    'if (v.fleetBusy) return null;',
    'if (false) return null;'],
  ['too fast keeps walking', 'web/src/cattle-rules.ts',
    'if (absSpeed > CATTLE.maxFollowSpeed) {',
    'if (false) {'],
  ['too far keeps chasing', 'web/src/cattle-rules.ts',
    '} else if (distRef > CATTLE.maxFollowDist) {',
    '} else if (false) {'],
  ['never gives up', 'web/src/cattle-rules.ts',
    'if (s.patienceTimer >= CATTLE.giveUpSeconds || s.followTimer >= CATTLE.maxFollowSeconds) {',
    'if (false) {'],
  ['ignores houses and water', 'web/src/cattle-rules.ts',
    'if (!hazards.clearAt(nx, nz, CATTLE.cowRadius)) continue;',
    'if (false) continue;'],
  ['walks into vehicle body', 'web/src/cattle-rules.ts',
    'if (avoidVehicle && !clearOfVehicle(nx, nz, avoidVehicle)) continue;',
    'if (false) continue;'],
  ['boarding ignores obstacle path', 'web/src/cattle-rules.ts',
    '} else if (hazards.clearAt(foot.x, foot.z, CATTLE.cowRadius) && segmentClear(s.x, s.z, foot.x, foot.z, hazards)) {',
    '} else if (true) {'],
  ['step minimum breaks 120 Hz pace', 'web/src/cattle-rules.ts',
    'const step = Math.min(Math.max(0, distWay - 0.1), CATTLE.cowWalkSpeed * dt);',
    'const step = Math.max(0.05, Math.min(Math.max(0, distWay - 0.1), CATTLE.cowWalkSpeed * dt));'],
  ['boards full trailer', 'web/src/cattle-rules.ts',
    'if (v.trailerFull || trailerHasCow(slots, s)) {',
    'if (false) {'],
  ['two cows on one trailer', 'web/src/cattle-rules.ts',
    'if (v.trailerFull || trailerHasCow(slots, s)) {',
    'if (v.trailerFull) {'],
  ['trailer rollover ignored', 'web/src/cattle-rules.ts',
    'if (!v.trailerAttached || v.sunk || Math.abs(v.roll) > CATTLE.maxRoll || trailerRoll > CATTLE.maxRoll) {',
    'if (!v.trailerAttached || v.sunk) {'],
  ['emergency dismount strands underwater', 'web/src/cattle-rules.ts',
    "    sendStraightHome(s, hazards);\n    notices.push({ text: 'No dry bank nearby — headed straight home unhurt.', tone: 'info' });",
    "    s.state = 'returning';\n    notices.push({ text: 'No dry bank nearby — headed straight home unhurt.', tone: 'info' });"],
  ['boarding deck abort drops through deck', 'web/src/cattle-rules.ts',
    'if (!v.fleetBusy && !v.trailerFull && s.boardProgress >= CATTLE_BOARD_PHASES.rampUpEnd) {',
    'if (false) {'],
  ['ramp abort ignores trailer footprint', 'web/src/cattle-rules.ts',
    'if (wasOnGround && hazards.clearAt(s.x, s.z, CATTLE.cowRadius) && clearOfVehicle(s.x, s.z, v)) {',
    'if (true) {'],
  ['drive-off during unload not aborted', 'web/src/cattle-rules.ts',
    '          if (absSpeed > CATTLE.trailerBoardSpeed || drifted) {\n            // Driver moved before the cow reached the ground: stay safely aboard and fold the ramps.',
    '          if (false) {\n            // Driver moved before the cow reached the ground: stay safely aboard and fold the ramps.'],
  ['unload ground path ignores encroaching trailer', 'web/src/cattle-rules.ts',
    'if (!hazards.clearAt(nx, nz, CATTLE.cowRadius) || !clearOfVehicle(nx, nz, v)) {',
    'if (false) {'],
  ['unload ground bump still scores', 'web/src/cattle-rules.ts',
    'if (isCattleAboard(slot.state) && !isAlightingOnGround(slot)) return false;',
    'if (isCattleAboard(slot.state)) return false;'],
  ['client skips board cooldown', 'web/src/cattle-rules.ts',
    'if (wouldScoreDrop(active, shiftKey, active.x, active.z) && cattleScoreCooldownLeft(slots, shiftKey, time) > 0) {',
    'if (false) {'],
  ['boarding duration faster than cow pace', 'web/src/cattle-rules.ts',
    'boardDuration: 7.2,',
    'boardDuration: 3.0,'],
  ['bull rides on bike', 'web/src/cattle-rules.ts',
    "return rideKind === 'car' || rideKind === 'gt' || rideKind === 'ev' || rideKind === 'truck';",
    'return true;'],
  ['short hop scores', 'web/src/cattle-rules.ts',
    'if (dist < CATTLE_MIN_DISTANCE) {',
    'if (false) {'],
  ['same cow farms points on same shift', 'web/src/cattle-rules.ts',
    'if (slot.scoredShiftKey === shiftKey) {',
    'if (false) {'],
  ['hit animal still scores', 'web/src/cattle-rules.ts',
    'if (slot.tainted) {',
    'if (false) {'],
  ['fast pass does not startle', 'web/src/cattle-rules.ts',
    '} else if (nearestBody < CATTLE.startleRange && absSpeed > CATTLE.startleSpeed) {',
    '} else if (false) {'],
  ['roof bonus lost', 'web/src/cattle-rules.ts',
    "const carrierFactor = f.carrier === 'roof' ? m.roof : f.carrier === 'trailer' ? m.trailer : m.walk;",
    'const carrierFactor = m.walk;'],
  ['leaving area does not send home', 'web/src/cattle-rules.ts',
    'if (distToCar > CATTLE.leaveAreaDistance && carToHome > CATTLE.leaveAreaDistance) {',
    'if (false) {'],
  ['bull offer range stays 14 m', 'web/src/cattle-rules.ts',
    'bullOfferRange: 20,',
    'bullOfferRange: 14,'],
  ['cow borrows bull offer range', 'web/src/cattle-rules.ts',
    "return kind === 'bull' ? CATTLE.bullOfferRange : CATTLE.offerRange;",
    'return CATTLE.bullOfferRange;'],
  ['multiplayer allows bull treat', 'web/src/cattle-rules.ts',
    "  if (v.multiplayer) {\n    return { kind: 'blocked', slot: nearest, reason: 'multiplayer', label: 'Treats off in multiplayer' };",
    "  if (false) {\n    return { kind: 'blocked', slot: nearest, reason: 'multiplayer', label: 'Treats off in multiplayer' };"],
  ['bull jump ignores guardrail clearance', 'web/src/cattle-rules.ts',
    'const rail = hazards.railCrossing?.(slot.x, slot.z, v.x, v.z) ?? null;',
    'const rail = null;'],
  ['bull hop ignores actual hopT fraction', 'web/src/cattle-rules.ts',
    'const ht = clamp(rail.hopT ?? 0.33, 0.10, 0.90);',
    'const ht = 0.33;'],
  ['score-rules ignores short cattle guard', 'web/src/score-rules.ts',
    'if (e.kind === CATTLE_KIND && (!e.cattle || cattleSize(e.cattle) <= 0)) return false;',
    'if (false) return false;'],
];

async function buildAndRunVariant(dir, label, targetAbs, mutatedContents) {
  const out = join(dir, `${label}.mjs`);
  await build({
    entryPoints: [join(root, 'tools/cattle-rustling-check.mjs')],
    outfile: out,
    bundle: true,
    platform: 'node',
    format: 'esm',
    plugins: [{
      name: 'mutate-and-stub-esbuild',
      setup(b) {
        // Child variants run base assertions only (never --mutations), so stub esbuild cleanly with no broken relative import.
        b.onResolve({ filter: /esbuild/ }, () => ({ path: 'esbuild-stub', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export function build() { throw new Error("stub"); }', loader: 'js' }));
        if (targetAbs && mutatedContents !== null) {
          b.onLoad({ filter: /\.ts$/ }, args => {
            if (resolve(args.path) === resolve(targetAbs)) {
              return { contents: mutatedContents, loader: 'ts', resolveDir: dirname(targetAbs) };
            }
            return null;
          });
        }
      },
    }],
  });
  return spawnSync(process.execPath, [out], {
    env: { ...process.env, MMM_ROOT: root },
    encoding: 'utf8',
  });
}

async function runMutations() {
  for (const [name, rel, from] of MUTANTS) {
    const abs = join(root, rel);
    const original = readFileSync(abs, 'utf8');
    const hits = original.split(from).length - 1;
    assert.equal(hits, 1, `mutant anchor "${name}" in ${rel} matched ${hits} times`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'mmm-cattle-mut-'));
  try {
    // Control run: unmutated bundle in the exact same temp folder MUST pass (proves harness has no false kills).
    const control = await buildAndRunVariant(dir, 'control', null, null);
    assert.equal(control.status, 0, `Unmutated control bundle failed (${control.status}): ${control.stderr}`);

    for (let i = 0; i < MUTANTS.length; i++) {
      const [name, rel, from, to] = MUTANTS[i];
      const targetAbs = join(root, rel);
      const original = readFileSync(targetAbs, 'utf8');
      const mutated = original.replace(from, to);
      const res = await buildAndRunVariant(dir, `mut-${i}`, targetAbs, mutated);
      if (res.status === 0) {
        throw new Error(`Mutant survived: ${name}`);
      }
      assert.match(res.stderr, /AssertionError/, `Mutant "${name}" must fail by assertion, not import/runtime error: ${res.stderr}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return MUTANTS.length;
}

const passed = runBase();
if (process.argv.includes('--mutations')) {
  const killed = await runMutations();
  console.log(`PASS cattle rustling rules (${passed} groups) and ${killed}/${MUTANTS.length} control-verified mutants rejected`);
} else {
  console.log(`PASS cattle rustling rules (${passed} groups)`);
}
