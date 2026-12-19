// Cattle rustling rules, ScoreStream / ScoreBook / Feedback / board-rules integration, and in-memory mutants.
// Run via: node tools/run-node-check.mjs tools/cattle-rustling-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import {
  CATTLE, CATTLE_BASE, CATTLE_KIND, CATTLE_MARKS, CATTLE_MAX_SIZE, CATTLE_MIN_DISTANCE, CATTLE_ROOF, CATTLE_TRAILER,
  canCarryBullOnRoof, cattleFiredTag, cattleModeCode, cattleModeFromCode, cattlePoints, cattleReadout, cattleSize,
  createCattleSlot, evaluateOffer, findClearStep, findDropSpot, isCattleAboard, isCattleControlled, resetAllCattle,
  stepCattle, straightLineDistance, taintCattle, trailerRearPoint, triggerCattleAction,
} from '../web/src/cattle-rules.ts';
import { CattleFeedback } from '../web/src/cattle-feedback.ts';
import { ScoreStream } from '../web/src/score-events.ts';
import { POINTS, ScoreBook, eventSize, offenceLabel, scores } from '../web/src/score-rules.ts';
import { sendsEvent, wireEvent } from '../web/src/board-rules.ts';

const root = process.env.MMM_ROOT ?? resolve(import.meta.dirname, '..');

const clearHazards = {
  clearAt: () => true,
  groundAt: () => 12,
};

function makeVehicle(over = {}) {
  return {
    x: 0, y: 12, z: 0, heading: 0, speed: 0, roll: 0, sunk: false,
    rideKind: 'car', trailerAttached: false, trailerFull: false,
    trailerX: 0, trailerY: 12, trailerZ: 8.8, trailerHeading: 0,
    ...over,
  };
}

function runBase() {
  let passed = 0;
  const ok = (name, fn) => { fn(); passed++; };

  ok('treat offer: offered when near and slow/stopped, hidden when too fast or too far, desktop vs touch copy', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, -6, 0, 12);
    const slow = evaluateOffer([cow], makeVehicle({ speed: 1.2 }), false);
    assert.equal(slow?.kind, 'treat');
    assert.match(slow.label, /^X · /);
    const touchOffer = evaluateOffer([cow], makeVehicle({ speed: 0 }), true);
    assert.equal(touchOffer?.kind, 'treat');
    assert.doesNotMatch(touchOffer.label, /^X · /);
    assert.equal(evaluateOffer([cow], makeVehicle({ speed: CATTLE.offerMaxSpeed + 0.5 }), false), null, 'too fast hides treat');
    assert.equal(evaluateOffer([cow], makeVehicle({ z: CATTLE.offerRange + 10 }), false), null, 'too far hides treat');
  });

  ok('follow: cow takes treat, walks behind vehicle at a cow pace, and stops comfortably behind it', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, -8, 0, 12);
    const v0 = makeVehicle({ x: 0, z: 0, speed: 0 });
    const res = triggerCattleAction([cow], v0, clearHazards, 'day:1', 1, () => 'route');
    assert.equal(res.handled, true);
    assert.equal(cow.state, 'following');
    // Pull forward slowly to z = -26 (heading 0 is -Z; target is -19.7, cow stops near -17.1).
    const vDrive = makeVehicle({ x: 0, z: -26, speed: 2.5 });
    const beforeZ = cow.z;
    for (let i = 0; i < 60; i++) stepCattle([cow], vDrive, clearHazards, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
    assert.ok(cow.z < beforeZ - 5, `cow walked forward: ${beforeZ} -> ${cow.z}`);
    // Verify cow speed never exceeds CATTLE.cowWalkSpeed.
    const moved = Math.hypot(cow.x - 0, cow.z - beforeZ);
    assert.ok(moved <= CATTLE.cowWalkSpeed * 6 + 0.25, `cow pace stayed bounded: ${moved}`);
    // Once close behind target, cow settles and stops walking.
    const vStop = makeVehicle({ x: 0, z: -26, speed: 0 });
    for (let i = 0; i < 100; i++) stepCattle([cow], vStop, clearHazards, 0.1, 'day:1', 10 + i * 0.1, () => 'route');
    assert.equal(cow.moving, false);
    assert.equal(cow.state, 'following');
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
    cow.z = -10; // walked 10 m from home first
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

  ok('hazards: cow stays out of houses, water and guardrails, steers around or stops calmly', () => {
    // House / water / guardrail wall across z = -5, x in [-2.5, 2.5].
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
    // Completely boxed in: cow never moves into obstacle and gives up calmly.
    const trapped = { clearAt: () => false, groundAt: () => 12 };
    const cow2 = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow2], makeVehicle({ z: -3 }), clearHazards, 'day:1', 1, () => 'route');
    for (let i = 0; i < 70; i++) stepCattle([cow2], makeVehicle({ z: -14, speed: 1 }), trapped, 0.2, 'day:1', 2 + i * 0.2, () => 'route');
    assert.equal(cow2.x, 0); assert.equal(cow2.z, 0);
    assert.ok(cow2.state === 'returning' || cow2.state === 'idle');
  });

  ok('trailer loading: cow walks up ramp onto empty trailer, rides far, and scores on set-down', () => {
    const cow = createCattleSlot('cow:road', 'cow', 0, 14, 0, 12);
    const truck = makeVehicle({
      rideKind: 'truck', x: 0, z: 0, speed: 0,
      trailerAttached: true, trailerFull: false, trailerX: 0, trailerZ: 9, trailerHeading: 0,
    });
    // Offer treat (cow is 14 m from truck, 5 m from trailer, near ramp foot at z = 13.35).
    const offer = triggerCattleAction([cow], truck, clearHazards, 'day:1', 1, () => 'route');
    assert.equal(offer.handled, true);
    assert.equal(cow.state, 'following');

    let sawRampDown = false;
    for (let i = 0; i < 40; i++) {
      const s = stepCattle([cow], truck, clearHazards, 0.1, 'day:1', 2 + i * 0.1, () => 'route');
      if (s.rampFraction !== null && s.rampFraction > 0.5) sawRampDown = true;
    }
    assert.equal(sawRampDown, true, 'trailer ramps lowered for boarding');
    assert.equal(cow.state, 'onTrailer', 'cow stands aboard trailer');
    assert.equal(isCattleAboard(cow.state), true);

    // Drive 180 m down the road at highway speed (must NOT startle while aboard!).
    const driving = { ...truck, z: -180, trailerZ: -171, speed: 22 };
    stepCattle([cow], driving, clearHazards, 0.1, 'day:1', 20, () => 'route');
    assert.equal(cow.state, 'onTrailer');
    assert.equal(cow.tainted, false, 'driving fast with cow aboard does not startle');
    assert.ok(Math.abs(cow.z - (-171 + CATTLE_TRAILER.standZ)) < 0.01);

    // Slow down and set cow down.
    const stopped = { ...driving, speed: 0 };
    const dropOffer = evaluateOffer([cow], stopped, false);
    assert.equal(dropOffer?.kind, 'drop');
    assert.match(dropOffer.label, /Let cow down/);
    const dropStart = triggerCattleAction([cow], stopped, clearHazards, 'day:1', 25, () => 'route');
    assert.equal(dropStart.handled, true);
    assert.equal(cow.state, 'alighting');

    const scored = [];
    for (let i = 0; i < 30; i++) {
      const s = stepCattle([cow], stopped, clearHazards, 0.1, 'day:1', 26 + i * 0.1, () => 'route');
      scored.push(...s.events);
    }
    assert.equal(cow.state, 'returning');
    assert.equal(scored.length, 1);
    assert.equal(scored[0].kind, CATTLE_KIND);
    assert.equal(scored[0].cattle.animal, 'cow');
    assert.equal(scored[0].cattle.carrier, 'trailer');
    assert.ok(scored[0].cattle.distance > 170);
    assert.ok(cattlePoints(scored[0].cattle) > 70);
  });

  ok('trailer full: refuses boarding when SXS/bike are strapped on deck or another cow is already aboard', () => {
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
  });

  ok('Highland bull: too proud for the trailer, jumps on car or pickup roof, refuses bike/horse, scores roof bonus', () => {
    const bull = createCattleSlot('bull:highland', 'bull', 3, -4, 0, 12);
    // Bike cannot carry bull on roof.
    const bike = makeVehicle({ rideKind: 'bike', speed: 0 });
    assert.equal(canCarryBullOnRoof('bike'), false);
    assert.equal(canCarryBullOnRoof('sxs'), false);
    assert.equal(canCarryBullOnRoof('horse'), false);
    assert.equal(canCarryBullOnRoof('car'), true);
    assert.equal(canCarryBullOnRoof('truck'), true);
    const blocked = evaluateOffer([bull], bike, false);
    assert.equal(blocked?.kind, 'blocked');
    assert.equal(blocked?.reason, 'noRoof');

    // Pickup WITH empty trailer: bull still ignores trailer and jumps straight on the cab roof.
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

    // Drive 200 m away and set down -> roof bonus beats trailer & walk at same distance.
    const far = { ...pickupWithTrailer, z: -200, trailerZ: -191, speed: 0 };
    stepCattle([bull], far, clearHazards, 0.1, 'day:1', 20, () => 'route');
    triggerCattleAction([bull], far, clearHazards, 'day:1', 21, () => 'route');
    const evs = [];
    for (let i = 0; i < 10; i++) evs.push(...stepCattle([bull], far, clearHazards, 0.1, 'day:1', 22 + i * 0.1, () => 'route').events);
    assert.equal(evs.length, 1);
    assert.equal(evs[0].cattle.animal, 'bull');
    assert.equal(evs[0].cattle.carrier, 'roof');
    const roofPts = cattlePoints(evs[0].cattle);
    const trailerPts = cattlePoints({ distance: evs[0].cattle.distance, animal: 'cow', carrier: 'trailer' });
    const walkPts = cattlePoints({ distance: evs[0].cattle.distance, animal: 'cow', carrier: 'walk' });
    assert.ok(roofPts > trailerPts && trailerPts > walkPts, `${roofPts} > ${trailerPts} > ${walkPts}`);

    // Car also carries the bull on its roof; rollover hops him down safely with zero points.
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

  ok('no farming: circle back home, short hop, and same animal twice on same shift day all score 0', () => {
    // 1. Short hop (< CATTLE_MIN_DISTANCE).
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow], makeVehicle({ z: -5 }), clearHazards, 'day:1', 1, () => 'route');
    cow.z = -(CATTLE_MIN_DISTANCE - 5);
    const shortDrop = triggerCattleAction([cow], makeVehicle({ z: cow.z - 4, speed: 0 }), clearHazards, 'day:1', 10, () => 'route');
    assert.equal(shortDrop.event, null, 'a few metres gives no points');

    // 2. Big circle returning near home (straight-line distance ~ 6 m).
    const cowCircle = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cowCircle], makeVehicle({ z: -5 }), clearHazards, 'day:1', 1, () => 'route');
    cowCircle.x = 200; cowCircle.z = -200; // travelled far out...
    cowCircle.x = 4; cowCircle.z = -4;     // ...then looped back near home!
    const circleDrop = triggerCattleAction([cowCircle], makeVehicle({ x: 4, z: -8, speed: 0 }), clearHazards, 'day:1', 20, () => 'route');
    assert.equal(circleDrop.event, null, 'a circle gives no points');

    // 3. Same animal moved twice on the same shift day scores only once, then scores again on next shift day.
    const cowRepeat = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cowRepeat], makeVehicle({ z: -5 }), clearHazards, 'day:1', 1, () => 'route');
    cowRepeat.z = -120;
    const first = triggerCattleAction([cowRepeat], makeVehicle({ z: -124, speed: 0 }), clearHazards, 'day:1', 30, () => 'route');
    assert.ok(first.event !== null && cattlePoints(first.event.cattle) > 0, 'first move scores');
    // Re-treat same cow on same shift day and move further.
    triggerCattleAction([cowRepeat], makeVehicle({ z: -124, speed: 0 }), clearHazards, 'day:1', 35, () => 'route');
    cowRepeat.z = -260;
    const second = triggerCattleAction([cowRepeat], makeVehicle({ z: -264, speed: 0 }), clearHazards, 'day:1', 60, () => 'route');
    assert.equal(second.event, null, 'same animal cannot score twice on same shift day');
    // Next shift day: scores again.
    triggerCattleAction([cowRepeat], makeVehicle({ z: -264, speed: 0 }), clearHazards, 'day:2', 5, () => 'route');
    cowRepeat.z = -150;
    const nextDay = triggerCattleAction([cowRepeat], makeVehicle({ z: -154, speed: 0 }), clearHazards, 'day:2', 30, () => 'route');
    assert.ok(nextDay.event !== null, 'next shift day scores again');
  });

  ok('hit or startled animal never scores and calmly heads home', () => {
    // Startled by fast pass.
    const cow = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    stepCattle([cow], makeVehicle({ x: 4, z: 0, speed: CATTLE.startleSpeed + 4 }), clearHazards, 0.1, 'day:1', 1, () => 'route');
    assert.equal(cow.tainted, true);
    assert.equal(cow.taintReason, 'startled');
    assert.equal(evaluateOffer([cow], makeVehicle({ x: 4, z: 0, speed: 0 }), false)?.kind, 'blocked');

    // Hit while following -> stops following, returns home, 0 points.
    const cow2 = createCattleSlot('cow:road', 'cow', 0, 0, 0, 12);
    triggerCattleAction([cow2], makeVehicle({ z: -5, speed: 0 }), clearHazards, 'day:1', 1, () => 'route');
    cow2.z = -100;
    const hitStep = stepCattle([cow2], makeVehicle({ z: -101, speed: 4 }), clearHazards, 0.1, 'day:1', 10, () => 'route');
    assert.equal(cow2.tainted, true);
    assert.equal(cow2.taintReason, 'hit');
    assert.equal(cow2.state, 'returning');
    assert.equal(hitStep.events.length, 0);

    // Even if taintCattle is triggered directly, a drop produces 0 points.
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

    // Shift reset restores even an animal currently on the roof and clears taint / shift day lock.
    bull.state = 'onRoof'; bull.x = 400; bull.z = -300; bull.tainted = true; bull.scoredShiftKey = 'day:1';
    resetAllCattle([cow, bull]);
    assert.equal(bull.state, 'idle');
    assert.equal(bull.x, 50); assert.equal(bull.z, 80); assert.equal(bull.heading, -0.3);
    assert.equal(bull.tainted, false); assert.equal(bull.scoredShiftKey, null);
    assert.equal(bull.needsRestoreHome, true);
  });

  ok('score-rules, ScoreStream, CattleFeedback and board-rules wire integration', () => {
    assert.equal(POINTS[CATTLE_KIND], CATTLE_BASE);
    assert.equal(offenceLabel(CATTLE_KIND), 'Cattle rustling');
    assert.equal(cattleModeFromCode(cattleModeCode({ animal: 'cow', carrier: 'walk' })).carrier, 'walk');
    assert.equal(cattleModeFromCode(cattleModeCode({ animal: 'cow', carrier: 'trailer' })).carrier, 'trailer');
    assert.equal(cattleModeFromCode(cattleModeCode({ animal: 'bull', carrier: 'roof' })).animal, 'bull');
    assert.match(cattleFiredTag({ distance: 120, animal: 'bull', carrier: 'roof' }), /bull on roof/);

    const goodEv = { kind: CATTLE_KIND, place: 'route', speed: 0, time: 12, cattle: { distance: 160, animal: 'bull', carrier: 'roof' } };
    const shortEv = { kind: CATTLE_KIND, place: 'route', speed: 0, time: 12, cattle: { distance: 10, animal: 'cow', carrier: 'walk' } };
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
    assert.deepEqual(wireEvent(goodEv), [CATTLE_KIND, 12, 160, 2]);

    // Feedback tracks ScoreStream events and resets on new run.
    const stream = new ScoreStream();
    const fb = new CattleFeedback(stream, false);
    stream.report(goodEv);
    assert.equal(fb.moves, 1);
    assert.equal(fb.total, cattlePoints(goodEv.cattle));
    assert.match(fb.last.text, /\+\d+ · 160 m · BULL \(ROOF\)/);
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
    'if (hazards.clearAt(nx, nz, CATTLE.cowRadius)) return { x: nx, z: nz, heading };',
    'return { x: nx, z: nz, heading };'],
  ['boards full trailer', 'web/src/cattle-rules.ts',
    'if (v.trailerFull || trailerHasCow(slots, s)) {',
    'if (false) {'],
  ['two cows on one trailer', 'web/src/cattle-rules.ts',
    'if (v.trailerFull || trailerHasCow(slots, s)) {',
    'if (v.trailerFull) {'],
  ['bull rides on bike', 'web/src/cattle-rules.ts',
    "return rideKind === 'car' || rideKind === 'truck';",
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
  ['rollover keeps bull on roof', 'web/src/cattle-rules.ts',
    'if (!canCarryBullOnRoof(v.rideKind) || v.sunk || Math.abs(v.roll) > CATTLE.maxRoll) {',
    'if (!canCarryBullOnRoof(v.rideKind) || v.sunk) {'],
  ['score-rules ignores short cattle guard', 'web/src/score-rules.ts',
    'if (e.kind === CATTLE_KIND && (!e.cattle || cattleSize(e.cattle) <= 0)) return false;',
    'if (false) return false;'],
];

async function runMutations() {
  for (const [name, rel, from, to] of MUTANTS) {
    const abs = join(root, rel);
    const original = readFileSync(abs, 'utf8');
    const hits = original.split(from).length - 1;
    assert.equal(hits, 1, `mutant anchor "${name}" in ${rel} matched ${hits} times`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'mmm-cattle-mut-'));
  try {
    for (const [name, rel, from, to] of MUTANTS) {
      const targetAbs = join(root, rel);
      const original = readFileSync(targetAbs, 'utf8');
      const mutated = original.replace(from, to);
      const out = join(dir, 'mut.mjs');
      await build({
        entryPoints: [join(root, 'tools/cattle-rustling-check.mjs')],
        outfile: out,
        bundle: true,
        platform: 'node',
        format: 'esm',
        external: ['../web/node_modules/esbuild/lib/main.js'],
        plugins: [{
          name: 'mutate',
          setup(b) {
            b.onResolve({ filter: /.*/ }, args => {
              if (args.path.includes('esbuild')) return { path: args.path, external: true };
              return null;
            });
            b.onLoad({ filter: /\.ts$/ }, args => {
              if (resolve(args.path) === resolve(targetAbs)) {
                return { contents: mutated, loader: 'ts', resolveDir: dirname(targetAbs) };
              }
              return null;
            });
          },
        }],
      });
      const res = spawnSync(process.execPath, [out], {
        env: { ...process.env, MMM_ROOT: root },
        encoding: 'utf8',
      });
      if (res.status === 0) {
        throw new Error(`Mutant survived: ${name}`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return MUTANTS.length;
}

const passed = runBase();
if (process.argv.includes('--mutations')) {
  const killed = await runMutations();
  console.log(`PASS cattle rustling rules (${passed} groups) and ${killed}/${MUTANTS.length} mutants rejected`);
} else {
  console.log(`PASS cattle rustling rules (${passed} groups)`);
}
