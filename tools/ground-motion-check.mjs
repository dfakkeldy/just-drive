// Drive the production fixed-step controllers on known profiles without baked land.
import assert from 'node:assert/strict';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { BikeRide } from '../web/src/bike-ride.ts';
import { Vehicle } from '../web/src/vehicle.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { SXS_SPEC } from '../web/src/sxs.ts';
import { SXS_UTILITY_SPEC, SXS_CREW_SPEC, SXS_CABIN_SPEC } from '../web/src/sxs-variants.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
import { Towing } from '../web/src/towing.ts';
import { crestVelocity } from '../web/src/ground-motion.ts';

const dt = 1 / 120;
const coast = { throttle: 0, steer: 0, handbrake: false };
const roads = { nearest: () => null, deckHeight: () => null, roads: [] };
const profiles = {
  flat: () => 0,
  rising: x => x * .2,
  seam: x => x >= 0 ? .41 : 0,
  raisedSeam: x => x >= 0 ? .1 : 0,
  loweredSeam: x => x < 0 ? .12 : 0,
  lip: x => x >= 0 && x < .4 ? .9 : 0,
  crest: x => Math.min(x * .2, 0),
  steep: x => Math.min(x * .32, 0),
  lowDrop: x => x < 0 ? .9 : 0,
  highDrop: x => x < 0 ? 1.8 : 0,
  downhillDrop: x => -.051 * x + (x < 0 ? 2.4 : 0),
  largeCrest: x => Math.min(x * .5, 0),
};

function drive(name, spec, height, speed, { refine = false, push = false } = {}) {
  let offset = 0;
  const ground = (x, z) => height(x, z) + offset;
  const terrain = {
    seaLevel: -100, heightAt: ground, withContactHeight: (_, read) => read(),
    withGroundContact: (_, read) => read(),
    surfaceAt: (x, z) => ({
      ground: ground(x, z), kind: 2, roadDist: 0, halfWidth: 50,
      canopy: 0, level: 8, bridge: false, washboard: false,
    }),
  };
  const node = () => new THREE.Object3D();
  const root = new THREE.Group();
  const v = name === 'bike'
    ? new BikeRide({ root, pose() {}, driverEye: node() }, terrain, roads, -100)
    : new Vehicle({ root, body: node(), brakeLights: [], steer: { fl: node(), fr: node() },
      wheels: { fl: node(), fr: node(), rl: node(), rr: node() } }, terrain, roads, -100, spec);
  assert.ok(v.place(-8, 0, Math.PI / 2));
  const tow = name === 'pickup + trailer' ? new Towing(v, terrain, roads) : null;
  if (tow) assert.ok(tow.attached);
  v.assist = 0;
  v.vx = v.speed = speed;
  const hits = [];
  v.damageActive = true;
  v.damage = { hit: (kind, speed) => hits.push({ kind, speed }), drive() {} };

  let moved = false, takeoff = null, landing = null, trailerAir = false, trailerRise = 0;
  for (let i = 0; i < 750; i++) {
    if (refine && i === 20) offset = 3;
    v.update(dt, coast, () => {
      tow?.step(dt);
      if (tow) { trailerAir ||= tow.airborne; trailerRise = Math.max(trailerRise, tow.vy); }
      if (push && !moved && v.x > 0) { v.z += 1.5; moved = true; }
    });
    if (v.airborne && !takeoff) {
      takeoff = { x: v.x, vx: v.vx, vy: v.vy };
      if (tow) {
        const peak = v.flightPeak;
        const restore = v.checkpointGround();
        v.flightPeak = null;
        restore();
        assert.equal(v.flightPeak, peak, 'trailer rollback preserves the flight peak');
      }
    }
    if (takeoff && !v.airborne) { landing = v.x; break; }
  }
  if (tow) assert.ok(tow.attached);
  return { takeoff, distance: landing === null ? null : landing - takeoff.x, hits, trailerAir, trailerRise };
}

const fleet = [
  ['car', CAR_SPEC], ['bike'], ['side-by-side', SXS_SPEC], ['utility side-by-side', SXS_UTILITY_SPEC],
  ['crew side-by-side', SXS_CREW_SPEC], ['cabin side-by-side', SXS_CABIN_SPEC],
  ['pickup', TRUCK_SPEC], ['pickup + trailer', TRUCK_SPEC],
];
for (const [name, spec] of fleet) {
  for (const profile of ['flat', 'rising', 'seam', 'raisedSeam', 'loweredSeam', 'lip']) {
    const run = drive(name, spec, profiles[profile], 25);
    assert.equal(run.takeoff, null, `${name}: ${profile} must stay grounded`);
    assert.ok(!run.trailerAir && run.trailerRise === 0, `${profile}: trailer stays down with no upward impulse`);
  }
  assert.equal(drive(name, spec, profiles.flat, 25, { refine: true }).takeoff, null, `${name}: a tile rebase stays grounded`);
  const pushRun = drive(name, spec, (_x, z) => z > .75 ? 1.4 : 0, 25, { push: true });
  assert.equal(pushRun.takeoff, null, `${name}: side push stays grounded`);
  assert.ok(!pushRun.trailerAir && pushRun.trailerRise === 0, `${name}: side push keeps trailer grounded`);

  const slow = drive(name, spec, profiles.crest, 16);
  const fast = drive(name, spec, profiles.crest, 25);
  const steep = drive(name, spec, profiles.steep, 25);
  for (const [profile, grade, run] of [['slow', .2, slow], ['fast', .2, fast], ['steep', .32, steep]]) {
    assert.ok(run.takeoff && run.distance > .5, `${name}: ${profile} ramp must launch and land: ${JSON.stringify(run)}`);
    // A fixed step can cross the lip before the last approach sample.
    assert.ok(Math.abs(run.takeoff.vy + 9.81 * dt - run.takeoff.vx * grade) < .6, `${name}: ${profile} follows the incoming grade ${JSON.stringify(run.takeoff)}`);
  }
  assert.ok(fast.distance > slow.distance && steep.distance > fast.distance, `${name}: speed and grade increase range`);
  assert.deepEqual(drive(name, spec, profiles.lowDrop, 20).hits, [], `${name}: small drop costs no landing damage`);
  assert.equal(drive(name, spec, profiles.highDrop, 20).hits.filter(hit => hit.kind === 'landing').length, 1, `${name}: large drop reports one landing`);
  assert.ok(drive(name, spec, profiles.downhillDrop, 20).distance > 3, `${name}: a real downhill ledge releases the ride`);
  const slowDrop = drive(name, spec, profiles.highDrop, 2.8);
  assert.ok(slowDrop.takeoff && slowDrop.distance > .3 && slowDrop.takeoff.vy <= 0, `${name}: rolling off a ledge starts a fall`);
  console.log('PASS', name, 'ranges in metres', [slow.distance, fast.distance, steep.distance].map(m => m.toFixed(2)));
}
const largeCrest = drive('car', CAR_SPEC, profiles.largeCrest, 32);
assert.ok(largeCrest.takeoff && largeCrest.takeoff.vy <= Math.sqrt(2 * 9.81 * 3), 'large crest keeps the takeoff limit');

const approach = x => .25 + .025 * x;
const crestX = -.05;
const gentleLip = x => x < 0 ? approach(x) : 0;
const notch = x => x < 0 ? approach(x) : x < .2 ? 0 : .21;
const grooves = x => x < 0 ? approach(x) : x < .2 || (x >= 1.4 && x < 1.6) ? 0 : .25;
const notchOnDescent = x => x < 0 ? approach(x) : x < .2 ? .05 : .25 - .14 * (x - .2);
const probe = (height, speed) => crestVelocity(height, crestX, 0, speed, 0, dt, height(crestX), height(crestX));
assert.ok(Math.abs(probe(gentleLip, 10) - .25) < 1e-9, 'a sustained 25 cm lip releases the ride at 36 km/h');
assert.equal(probe(notch, 15), null, 'a narrow notch with support beyond it does not release the ride');
assert.equal(probe(grooves, 10), null, 'two grooves with support between them do not release the ride');
assert.equal(probe(notchOnDescent, 10), null, 'a groove before a separate descent does not release the ride');

// Built-deck ramps (SLIP_RAMP and quarry/stunt decks) enforce Terrain.withDeck's 0.25 m underside gate:
// a trailer that waits until its centre reaches the lip drops below that gate when a leading tyre leaves first.
function driveBuiltDeck({ kind, deckDriving = false, roadDeck = false, speed, profile, yawDeg = 0, reverse = false }) {
  const deckAt = (x, z) => {
    if (profile) return null;
    if (x < 0 || x > 17.2 || Math.abs(z) > 4) return null;
    return x < 1.2 ? .12 * x / 1.2 : .12 + 1.78 * (x - 1.2) / 16;
  };
  const ground = (x, z, referenceY) => {
    const base = profile ? profile(x, z) : 0;
    const deck = deckAt(x, z);
    return deck !== null && referenceY !== undefined && Number.isFinite(referenceY) && deck <= referenceY + .25
      ? Math.max(base, deck) : base;
  };
  const terrain = {
    seaLevel: -100, heightAt: ground, withContactHeight: (_, read) => read(),
    withGroundContact: (_, read) => read(),
    surfaceAt: (x, z, referenceY) => {
      const deck = deckAt(x, z);
      const onDeck = deck !== null && referenceY !== undefined && Number.isFinite(referenceY) && deck <= referenceY + .25;
      return {
        ground: ground(x, z, referenceY), kind: onDeck && deckDriving ? 9 : kind,
        roadDist: 0, halfWidth: 10, canopy: 0, level: 8, bridge: roadDeck, washboard: false,
        deck: (onDeck && deckDriving) || roadDeck, roadDeck,
      };
    },
  };
  const node = () => new THREE.Object3D();
  const root = new THREE.Group();
  const v = new Vehicle({ root, body: node(), brakeLights: [], steer: { fl: node(), fr: node() },
    wheels: { fl: node(), fr: node(), rl: node(), rr: node() } }, terrain, roads, -100, TRUCK_SPEC);
  const yaw = yawDeg * Math.PI / 180;
  const heading = (reverse ? -Math.PI / 2 : Math.PI / 2) + yaw;
  const startX = reverse ? -12 : -14;
  const startZ = -(17.2 - startX) * Math.tan(yaw);
  assert.ok(v.place(startX, startZ, heading));
  const tow = new Towing(v, terrain, roads);
  assert.ok(tow.attached);
  v.assist = 0;
  const target = reverse ? -speed : speed;
  let air = 0, landed = false, launchVy = null, launchSpeed = 0, maxRise = 0;
  for (let i = 0; i < 120 * 24; i++) {
    const throttle = Math.max(-1, Math.min(1, (target - v.speed) * 2));
    v.update(dt, { throttle, steer: 0, handbrake: false }, () => {
      tow.step(dt);
      if (tow.airborne) {
        if (air === 0) { launchVy = tow.vy; launchSpeed = Math.hypot(v.vx, v.vz); }
        air++;
      } else if (air > 0) landed = true;
      maxRise = Math.max(maxRise, tow.vy);
    });
    if (landed || (!profile && tow.x > 30)) break;
  }
  return { air, landed, launchVy, launchSpeed, maxRise };
}

for (const [label, opts] of [
  ['yard slip ramp', { kind: 10, deckDriving: false }],
  ['stunt deck ramp', { kind: 0, deckDriving: true }],
  ['angled 2.3 deg yard slip ramp', { kind: 10, deckDriving: false, yawDeg: 2.3 }],
  ['reverse yard slip ramp', { kind: 10, deckDriving: false, reverse: true }],
  ['reverse 2.3 deg yard slip ramp', { kind: 10, deckDriving: false, yawDeg: 2.3, reverse: true }],
]) {
  const speeds = opts.reverse ? [2.44, 5] : [2.44, 10, 18];
  for (const speed of speeds) {
    const run = driveBuiltDeck({ ...opts, speed });
    assert.ok(run.air > 20 && run.landed, `${label} at ${speed} m/s: trailer must launch and land: ${JSON.stringify(run)}`);
    if (run.launchSpeed <= 3) {
      assert.ok(Math.abs(run.launchVy + 9.81 * dt) < 1e-9 && run.maxRise <= 0,
        `${label} at ${speed} m/s: slow roll-off must have zero upward impulse: ${JSON.stringify(run)}`);
    } else {
      const expected = run.launchSpeed * (1.78 / 16);
      assert.ok(Math.abs(run.launchVy + 9.81 * dt - expected) < .35,
        `${label} at ${speed} m/s: launch vy matches ramp grade: ${JSON.stringify(run)}`);
    }
  }
  console.log('PASS built-deck trailer launch', label);
}
for (const profile of ['flat', 'rising', 'seam', 'raisedSeam', 'loweredSeam', 'lip']) {
  const run = driveBuiltDeck({ kind: 10, deckDriving: false, speed: 20, profile: profiles[profile] });
  assert.ok(run.air === 0 && run.maxRise === 0, `yard ${profile}: trailer must stay grounded: ${JSON.stringify(run)}`);
}
// A narrow dip (29 cm or 51 cm deep, 16 cm wide) on a 10% incline must stay grounded on yard, bridge, and road surfaces.
for (const depth of [.29, .51]) {
  const narrowInclineDip = x => .1 * x - (x >= 0 && x < .16 ? depth : 0);
  for (const [label, opts] of [
    [`yard surface ${Math.round(depth * 100)} cm narrow dip`, { kind: 10, deckDriving: false, roadDeck: false }],
    [`modern road bridge ${Math.round(depth * 100)} cm narrow dip`, { kind: 9, deckDriving: false, roadDeck: true }],
    [`normal road ${Math.round(depth * 100)} cm narrow dip`, { kind: 2, deckDriving: false, roadDeck: false }],
  ]) {
    const run = driveBuiltDeck({ ...opts, speed: 10, profile: narrowInclineDip });
    assert.ok(run.air === 0 && run.maxRise === 0, `${label}: trailer must stay grounded: ${JSON.stringify(run)}`);
  }
}
// A narrow 51 cm deep, 16 cm long dip under one tyre track on a 33% descent must stay grounded.
{
  const downhillTrackDip = (x, z) => -.33 * x - (x >= 0 && x < .16 && z > 0 ? .51 : 0);
  const run = driveBuiltDeck({ kind: 2, deckDriving: false, roadDeck: false, speed: 10.25, profile: downhillTrackDip });
  assert.ok(run.air === 0 && run.maxRise === 0, `downhill single-track narrow dip: trailer must stay grounded: ${JSON.stringify(run)}`);
}
// A 40 cm sideways position correction across a shoulder drop must not launch a slow coupled trailer.
{
  const shoulder = (_x, z) => z > 1.2 ? -1 : .1 * z;
  const terrain = {
    seaLevel: -100, heightAt: shoulder, withContactHeight: (_, read) => read(),
    withGroundContact: (_, read) => read(),
    surfaceAt: (x, z) => ({
      ground: shoulder(x, z), kind: 2, roadDist: 0, halfWidth: 10,
      canopy: 0, level: 8, bridge: false, washboard: false,
    }),
  };
  const node = () => new THREE.Object3D();
  const root = new THREE.Group();
  const v = new Vehicle({ root, body: node(), brakeLights: [], steer: { fl: node(), fr: node() },
    wheels: { fl: node(), fr: node(), rl: node(), rr: node() } }, terrain, roads, -100, TRUCK_SPEC);
  assert.ok(v.place(0, 0, Math.PI / 2));
  const tow = new Towing(v, terrain, roads);
  assert.ok(tow.attached);
  v.assist = 0; v.vx = v.speed = 2; v.vz = 0;
  let air = 0, maxRise = 0;
  for (let i = 0; i < 120; i++) {
    v.update(dt, { throttle: Math.max(-1, Math.min(1, (2 - v.speed) * 2)), steer: 0, handbrake: false }, () => {
      if (i === 20) v.z += .4;
      tow.step(dt);
      if (tow.airborne) air++;
      maxRise = Math.max(maxRise, tow.vy);
    });
  }
  assert.ok(air === 0 && maxRise === 0, `slow sideways push across shoulder must keep trailer grounded: ${JSON.stringify({ air, maxRise })}`);
}
