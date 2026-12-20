// Pure Node checks (+ in-memory mutations) for seamless area crossings:
// data integrity, railway exclusion, gate matching, swept outward crossing triggers,
// mail/fleet/room-event prompts, URL/settings/vehicle/multiplayer preservation,
// one-shot session + window.name handoff, Edge open/closed gates, sign canvas text and triangle budget.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../web/node_modules/esbuild/lib/main.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, 'web/src');

function makeCanvasDoc() {
  const drawn = [];
  const gradient = { addColorStop() {} };
  const doc = {
    getElementById: () => null,
    createElement: () => {
      const canvas = { width: 0, height: 0, text: [] };
      const ctx = new Proxy({
        canvas,
        fillText(s) { const t = String(s); canvas.text.push(t); drawn.push(t); },
        strokeText(s) { const t = String(s); canvas.text.push(t); drawn.push(t); },
        measureText: (s) => ({ width: String(s).length * 24 }),
        createLinearGradient: () => gradient,
        createRadialGradient: () => gradient,
      }, { get: (o, k) => (k in o ? o[k] : () => {}) });
      canvas.getContext = () => ctx;
      return canvas;
    },
  };
  return { doc, drawn };
}

function makeStorage(blocked = false) {
  const map = new Map();
  return {
    getItem(k) { if (blocked) throw Error('blocked'); return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { if (blocked) throw Error('blocked'); map.set(k, String(v)); },
    removeItem(k) { if (blocked) throw Error('blocked'); map.delete(k); },
  };
}

async function bundleModules(overrides = {}) {
  const entry = [
    "export * from './area-crossings-rules';",
    "export { resolveMultiplayerArrival } from './mp/choice';",
    "export { Edge } from './edge';",
    "export { CrossingSignFactory, createCrossingSignTexture } from './area-crossing-sign';",
    "export * as THREE from 'three';",
  ].join('\n');
  const result = await build({
    stdin: { contents: entry, resolveDir: SRC, loader: 'ts' },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    plugins: [{
      name: 'override-src',
      setup(b) {
        b.onLoad({ filter: /web\/src\/(?:mp\/)?(choice|area-crossings-rules|area-crossing-sign|edge)\.ts$/ }, (args) => {
          const name = args.path.split('/').pop();
          if (name && name in overrides) return { contents: overrides[name], loader: 'ts' };
          return undefined;
        });
      },
    }],
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
}

function verifySuite(mod) {
  const {
    AREA_CROSSINGS,
    AREA_SIGN_LABELS,
    CROSSING_HANDOFF_KEY,
    areaSignLabel,
    crossingsForArea,
    matchGateCrossing,
    evaluateCrossing,
    hasActiveRoomEvent,
    matchesArrivalPose,
    resolveCrossingMultiplayer,
    resolveMultiplayerArrival,
    reconcileCrossingMultiplayerUrl,
    buildCrossingUrl,
    writeCrossingHandoff,
    readCrossingHandoff,
    Edge,
    CrossingSignFactory,
    THREE,
  } = mod;

  // 1. Committed data table integrity, railway exclusion and public place-name checks.
  assert.ok(AREA_CROSSINGS.length >= 40, `expected >=40 crossings, got ${AREA_CROSSINGS.length}`);
  const mailWords = /\b(mail|post|route|shift|carrier|delivery)\b/i;
  for (const [id, label] of Object.entries(AREA_SIGN_LABELS)) {
    assert.ok(label.displayName.length > 0, `${id} displayName`);
    assert.ok(label.signLines.length >= 1 && label.signLines.length <= 2, `${id} signLines count`);
    for (const line of label.signLines) {
      assert.doesNotMatch(line, mailWords, `${id} sign label must be plain public place name`);
    }
  }
  for (const c of AREA_CROSSINGS) {
    assert.ok(c.from in AREA_SIGN_LABELS && c.to in AREA_SIGN_LABELS && c.from !== c.to, `valid pair ${c.from}->${c.to}`);
    assert.ok(c.road.length > 0, `road name present on ${c.from}->${c.to}`);
    assert.doesNotMatch(c.road, /\b(railroad|railway)\b/i, `no railway crossings in table: ${c.from}->${c.to} ${c.road}`);
    for (const n of [c.halfWidth, c.gateE, c.gateN, c.gateHeading, c.signE, c.signN, c.signHeading, c.arriveE, c.arriveN, c.arriveHeading]) {
      assert.ok(Number.isFinite(n), `finite numeric fields on ${c.from}->${c.to}`);
    }
  }
  const judiqueToPortHood = crossingsForArea('judique').find((c) => c.to === 'porthood' && c.road === 'Highway 19');
  assert.ok(judiqueToPortHood, 'Judique -> Port Hood Highway 19 crossing exists');
  const mabouToPortHood = crossingsForArea('mabou').find((c) => c.to === 'porthood' && c.road === 'Highway 19');
  assert.ok(mabouToPortHood, 'Mabou -> Port Hood Highway 19 crossing exists');

  // 2. Gate matching independent of vehicle nose.
  const judiqueVillage = [617134.985, 5081420.851];
  const wx = judiqueToPortHood.gateE - judiqueVillage[0];
  const wz = judiqueVillage[1] - judiqueToPortHood.gateN;
  const hRad = judiqueToPortHood.gateHeading * Math.PI / 180;
  assert.equal(matchGateCrossing(wx, wz, hRad, judiqueVillage, crossingsForArea('judique')), judiqueToPortHood, 'matches exact wall gate');
  assert.equal(matchGateCrossing(wx, wz, hRad + Math.PI, judiqueVillage, crossingsForArea('judique')), null, 'rejects opposite heading');
  assert.equal(matchGateCrossing(wx + 20, wz, hRad, judiqueVillage, crossingsForArea('judique')), null, 'rejects distant gate');

  // 3. Swept outward crossing triggers & prompt policies.
  const ux = Math.sin(hRad), uz = -Math.cos(hRad);
  const rx = Math.cos(hRad), rz = Math.sin(hRad);

  // Outward drive crossing the -2.5 m trigger plane on the road corridor.
  const justCross = evaluateCrossing(
    {
      prevX: wx - ux * 2.8, prevZ: wz - uz * 2.8,
      x: wx - ux * 2.2, z: wz - uz * 2.2,
      vx: ux * 18, vz: uz * 18,
      heading: hRad, speed: 18,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
  );
  assert.equal(justCross?.kind, 'cross', 'Just Drive triggers crossing when crossing trigger plane outward');
  assert.equal(justCross?.crossing, judiqueToPortHood);

  // Pre-clamp substep crossing the exact 0.0 m border wall outward.
  const wallCross = evaluateCrossing(
    {
      prevX: wx - ux * 0.1, prevZ: wz - uz * 0.1,
      x: wx + ux * 0.15, z: wz + uz * 0.15,
      vx: ux * 25, vz: uz * 25,
      heading: hRad, speed: 25,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
  );
  assert.equal(wallCross?.kind, 'cross', 'Pre-clamp substep crossing wall plane triggers cleanly');

  // Direct-plane curved-road off-road rejection: onRoadCorridor returning false rejects off-road direct-plane hits too.
  const directCurvedOffRoad = evaluateCrossing(
    {
      prevX: wx - ux * 2.9, prevZ: wz - uz * 2.9,
      x: wx - ux * 2.1, z: wz - uz * 2.1,
      vx: ux * 20, vz: uz * 20,
      heading: hRad, speed: 20,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
    null,
    null,
    () => false,
  );
  assert.equal(directCurvedOffRoad, null, 'off-road direct-plane hit rejected by actual road corridor check');

  // Shallow-angle right-lane crossing (synthetic 273.4 deg road on north wall):
  // A bike 1.3 m to the right hits the north playable bounds wall ~21.9 m before the perpendicular gate plane.
  const shallowGate = {
    from: 'porthood', to: 'mabou', road: 'Shallow Test Road', kind: 'overlap', halfWidth: 2.6,
    gateE: 617424.65, gateN: 5103212, gateHeading: 273.4,
    signE: 617439.6, signN: 5103210.74, signHeading: 275.3,
    arriveE: 617418.28, arriveN: 5103212.28, arriveHeading: 272,
  };
  const phVil = [615500, 5094000];
  const lmwX = shallowGate.gateE - phVil[0];
  const lmwZ = phVil[1] - shallowGate.gateN;
  const lmwBounds = [-5000, lmwZ, 10000, 10000]; // north wall exactly at lmwZ
  const lmwH = shallowGate.gateHeading * Math.PI / 180;
  const lmwUx = Math.sin(lmwH), lmwUz = -Math.cos(lmwH);
  const lmwRx = Math.cos(lmwH), lmwRz = Math.sin(lmwH);
  // 1.3 m right of centreline where the lane hits the north wall (21.9 m before the perpendicular plane).
  const rightHitAlong = -1.3 * (lmwRz / lmwUz);
  const rightHitX = lmwX + lmwUx * rightHitAlong + lmwRx * 1.3;
  const rightHitZ = lmwZ + lmwUz * rightHitAlong + lmwRz * 1.3;
  const shallowRightLane = evaluateCrossing(
    {
      prevX: rightHitX - lmwUx * 0.15, prevZ: rightHitZ - lmwUz * 0.15,
      x: rightHitX + lmwUx * 0.15, z: rightHitZ + lmwUz * 0.15,
      vx: lmwUx * 16, vz: lmwUz * 16,
      heading: lmwH, speed: 16,
    },
    phVil,
    [shallowGate],
    'auto',
    lmwBounds,
    null,
    () => true,
  );
  assert.equal(shallowRightLane?.kind, 'cross', 'shallow-angle right-lane vehicle crosses at the playable bounds wall');
  assert.equal(shallowRightLane?.crossing, shallowGate);

  // Curved-road off-road rejection: even if on the straight gate tangent, onRoadCorridor returning false rejects off-road hits.
  const curvedOffRoad = evaluateCrossing(
    {
      prevX: rightHitX - lmwUx * 0.15, prevZ: rightHitZ - lmwUz * 0.15,
      x: rightHitX + lmwUx * 0.15, z: rightHitZ + lmwUz * 0.15,
      vx: lmwUx * 16, vz: lmwUz * 16,
      heading: lmwH, speed: 16,
    },
    phVil,
    [shallowGate],
    'auto',
    lmwBounds,
    null,
    () => false,
  );
  assert.equal(curvedOffRoad, null, 'off-road curved wall hit rejected by actual road corridor check');

  // Off-road 7 m right of the shallow road hitting the same north wall must still be rejected.
  const offHitAlong = -7.0 * (lmwRz / lmwUz);
  const offHitX = lmwX + lmwUx * offHitAlong + lmwRx * 7.0;
  const offHitZ = lmwZ + lmwUz * offHitAlong + lmwRz * 7.0;
  const shallowOffRoad = evaluateCrossing(
    {
      prevX: offHitX - lmwUx * 0.15, prevZ: offHitZ - lmwUz * 0.15,
      x: offHitX + lmwUx * 0.15, z: offHitZ + lmwUz * 0.15,
      vx: lmwUx * 16, vz: lmwUz * 16,
      heading: lmwH, speed: 16,
    },
    phVil,
    [shallowGate],
    'auto',
    lmwBounds,
  );
  assert.equal(shallowOffRoad, null, 'off-road shallow-angle wall hit is rejected');

  // Stopped 1 m before gate must NOT trigger.
  const stopped = evaluateCrossing(
    {
      prevX: wx - ux * 1.0, prevZ: wz - uz * 1.0,
      x: wx - ux * 1.0, z: wz - uz * 1.0,
      vx: 0, vz: 0,
      heading: hRad, speed: 0,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
  );
  assert.equal(stopped, null, 'stopped car 1 m before gate does not cross');

  // Barely creeping across -2.5 m (below 0.5 m/s outward threshold) must NOT trigger.
  const creeping = evaluateCrossing(
    {
      prevX: wx - ux * 2.52, prevZ: wz - uz * 2.52,
      x: wx - ux * 2.48, z: wz - uz * 2.48,
      vx: ux * 0.2, vz: uz * 0.2,
      heading: hRad, speed: 0.2,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
  );
  assert.equal(creeping, null, 'creeping below 0.5 m/s does not cross');

  // Reversing from 1 m before gate must NOT trigger.
  const reversing = evaluateCrossing(
    {
      prevX: wx - ux * 1.0, prevZ: wz - uz * 1.0,
      x: wx - ux * 1.4, z: wz - uz * 1.4,
      vx: -ux * 6, vz: -uz * 6,
      heading: hRad, speed: -6,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
  );
  assert.equal(reversing, null, 'reversing car does not cross');

  // 7 m off Highway 19 centreline must NOT trigger.
  const offRoad7m = evaluateCrossing(
    {
      prevX: wx - ux * 2.8 + rx * 7.0, prevZ: wz - uz * 2.8 + rz * 7.0,
      x: wx - ux * 2.2 + rx * 7.0, z: wz - uz * 2.2 + rz * 7.0,
      vx: ux * 18, vz: uz * 18,
      heading: hRad, speed: 18,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
  );
  assert.equal(offRoad7m, null, 'driving 7 m off Highway 19 centreline does not cross');

  // 20 m early does not trigger.
  const tooFar = evaluateCrossing(
    {
      prevX: wx - ux * 21, prevZ: wz - uz * 21,
      x: wx - ux * 20, z: wz - uz * 20,
      vx: ux * 20, vz: uz * 20,
      heading: hRad, speed: 20,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
  );
  assert.equal(tooFar, null, 'does not trigger 20 m early');

  // Facing back into the area does not trigger.
  const wrongWay = evaluateCrossing(
    {
      prevX: wx - ux * 2.8, prevZ: wz - uz * 2.8,
      x: wx - ux * 2.2, z: wz - uz * 2.2,
      vx: ux * 12, vz: uz * 12,
      heading: hRad + Math.PI, speed: 12,
    },
    judiqueVillage,
    crossingsForArea('judique'),
    'auto',
  );
  assert.equal(wrongWay, null, 'does not trigger when facing back into the area');

  // Mail, Fleet and active room-event policies offer confirmation prompts and never auto-cross.
  const mabouVillage = [624271, 5103301];
  const mwx = mabouToPortHood.gateE - mabouVillage[0];
  const mwz = mabouVillage[1] - mabouToPortHood.gateN;
  const mh = mabouToPortHood.gateHeading * Math.PI / 180;
  const mux = Math.sin(mh), muz = -Math.cos(mh);
  for (const reason of ['mail', 'fleet', 'room-event']) {
    const ev = evaluateCrossing(
      {
        prevX: mwx - mux * 3.0, prevZ: mwz - muz * 3.0,
        x: mwx - mux * 2.0, z: mwz - muz * 2.0,
        vx: mux * 12, vz: muz * 12,
        heading: mh, speed: 12,
      },
      mabouVillage,
      crossingsForArea('mabou'),
      reason,
    );
    assert.equal(ev?.kind, 'prompt', `${reason} policy offers prompt instead of auto-crossing`);
    assert.equal(ev?.reason, reason);
    assert.equal(ev?.crossing, mabouToPortHood);
  }

  // Active room event helper and arrival pose matcher.
  assert.equal(hasActiveRoomEvent(null), false);
  assert.equal(hasActiveRoomEvent({ race: { startAt: 1000, racers: [{ out: false, time: null }] }, game: null }), true);
  assert.equal(hasActiveRoomEvent({ race: { startAt: 1000, racers: [{ out: false, time: 12.3 }] }, game: null }), false);
  assert.equal(hasActiveRoomEvent({ race: null, game: { kind: 1, phase: 2 } }), true);
  assert.equal(hasActiveRoomEvent({ race: null, game: { kind: 1, phase: 3 } }), false);

  const phVillage = [615500, 5094000];
  const arriveX = judiqueToPortHood.arriveE - phVillage[0];
  const arriveZ = phVillage[1] - judiqueToPortHood.arriveN;
  const arriveHRad = judiqueToPortHood.arriveHeading * Math.PI / 180;
  assert.equal(matchesArrivalPose({ x: arriveX, z: arriveZ, heading: arriveHRad }, phVillage, judiqueToPortHood), true);
  assert.equal(matchesArrivalPose({ x: arriveX + 50, z: arriveZ, heading: arriveHRad }, phVillage, judiqueToPortHood), false);
  assert.equal(matchesArrivalPose({ x: arriveX, z: arriveZ, heading: arriveHRad + Math.PI }, phVillage, judiqueToPortHood), false);

  // Multiplayer arrival restoration precedence: explicit Off (?mp=0) must never be turned back On by saved storage.
  assert.equal(resolveCrossingMultiplayer({ on: false, room: 'abcd' }, { on: true, room: 'abcd' }), null, 'explicit Off handoff is never overridden by saved On');
  assert.deepEqual(resolveCrossingMultiplayer({ on: true, room: 'abcd' }, { on: false, room: 'abcd' }), { on: false, room: 'abcd' }, 'stored Off during navigation overrides On handoff');
  assert.deepEqual(resolveCrossingMultiplayer({ on: true, room: 'abcd' }, null), { on: true, room: 'abcd' }, 'consented On handoff restores when storage is unavailable');
  assert.deepEqual(resolveCrossingMultiplayer({ on: true, room: 'abcd' }, { on: true, room: 'efgh' }), { on: true, room: 'efgh' }, 'fresh stored room choice wins when both On');
  assert.deepEqual(resolveCrossingMultiplayer({ on: true, room: 'abcd' }, { on: true, room: null }), { on: true, room: 'abcd' }, 'without departure snapshot, private room never falls back to public Open road');
  assert.deepEqual(
    resolveCrossingMultiplayer(
      { on: true, room: 'abcd' },
      { on: true, room: null },
      { choice: { on: true, room: null }, at: '100' },
      { choice: { on: true, room: null }, at: '100' },
    ),
    { on: true, room: 'abcd' },
    'unchanged older saved Open road never overrides private room handoff',
  );
  assert.deepEqual(
    resolveCrossingMultiplayer(
      { on: true, room: 'abcd' },
      { on: false, room: null },
      { choice: { on: true, room: null }, at: '100' },
      { choice: { on: false, room: null }, at: '200' },
    ),
    { on: false, room: null },
    'newer Off saved during crossing overrides private room handoff',
  );
  assert.deepEqual(
    resolveCrossingMultiplayer(
      { on: true, room: 'abcd' },
      { on: false, room: null },
      { choice: { on: false, room: null }, at: '100' },
      { choice: { on: false, room: null }, at: '200' },
    ),
    { on: false, room: null },
    'newer Off save with bumped stamp overrides private room handoff',
  );
  // Stored Off on arrival always wins over carried On (public or private), even when departed === arrived.
  const snapOff = { choice: { on: false, room: null }, at: '200' };
  assert.deepEqual(
    resolveCrossingMultiplayer({ on: true, room: null }, snapOff.choice, snapOff, snapOff),
    { on: false, room: null },
    'stored Off saved before departure beats carried public Open road',
  );
  assert.deepEqual(
    resolveCrossingMultiplayer({ on: true, room: 'abcd' }, snapOff.choice, snapOff, snapOff),
    { on: false, room: null },
    'stored Off saved before departure beats carried private room',
  );
  // Stored private room saved before departure beats carried public Open road.
  const snapPriv = { choice: { on: true, room: 'wxyz' }, at: '200' };
  assert.deepEqual(
    resolveCrossingMultiplayer({ on: true, room: null }, snapPriv.choice, snapPriv, snapPriv),
    { on: true, room: 'wxyz' },
    'stored private room saved before departure beats carried public Open road',
  );
  // Exhaustive Cartesian product over resolveCrossingMultiplayer asserting every table row and public-only invariant.
  {
    const baseChoices = [
      { on: false, room: null },
      { on: true, room: null },
      { on: true, room: 'abcd' },
      { on: true, room: 'wxyz' },
    ];
    const carriedList = [...baseChoices, { on: false, room: 'abcd' }];
    const arrivedList = [
      null,
      { choice: null, at: null },
      ...baseChoices.flatMap((c) => ['1', '2'].map((at) => ({ choice: c, at }))),
    ];
    const departedList = [undefined, ...arrivedList];
    const sameC = (a, b) => a === b || (!!a && !!b && a.on === b.on && a.room === b.room);
    const sameS = (a, b) => !!a && !!b && sameC(a.choice, b.choice) && a.at === b.at;
    for (const carried of carriedList) {
      for (const departed of departedList) {
        for (const arrived of arrivedList) {
          const publicAllowed = carried.on && !carried.room && (
            !!(arrived?.choice?.on && !arrived.choice.room)
            || (departed === null && arrived === null)
            || (!!departed && departed.choice === null && !!arrived && arrived.choice === null && departed.at === arrived.at)
          );
          const res = resolveCrossingMultiplayer(carried, arrived?.choice ?? null, departed, arrived);
          assert.equal(!!(res && res.on && !res.room), publicAllowed, `crossing public invariant failed for ${JSON.stringify({ carried, departed, arrived, res })}`);
          if (!carried.on) {
            assert.equal(res, null);
          } else if (!arrived) {
            assert.deepEqual(res, departed === null || carried.room ? carried : { on: false, room: null });
          } else if (!arrived.choice) {
            const keepEmpty = departed && departed.choice === null && departed.at === arrived.at;
            assert.deepEqual(res, keepEmpty ? carried : (!carried.room || departed?.choice ? { on: false, room: null } : carried));
          } else if (!arrived.choice.on) {
            assert.deepEqual(res, arrived.choice);
          } else if (carried.room && !arrived.choice.room) {
            assert.deepEqual(res, carried);
          } else if (!carried.room && arrived.choice.room) {
            assert.deepEqual(res, arrived.choice);
          } else if (carried.room && arrived.choice.room) {
            const unchanged = !!departed && sameS(departed, arrived);
            assert.deepEqual(res, unchanged ? carried : arrived.choice);
          } else {
            assert.deepEqual(res, carried);
          }
          for (const unstarted of [false, true]) {
            const shared = resolveMultiplayerArrival(carried, arrived, departed, unstarted);
            assert.equal(!!(shared && shared.on && !shared.room), publicAllowed, `shared public invariant failed for ${JSON.stringify({ carried, departed, arrived, unstarted, shared })}`);
            if (!carried.on) assert.deepEqual(shared, carried);
          }
        }
      }
    }
  }
  assert.deepEqual(resolveCrossingMultiplayer({ on: true, room: null }, null), { on: false, room: null }, 'unavailable arrival storage fails public handoff to Off');
  assert.deepEqual(
    resolveCrossingMultiplayer({ on: true, room: null }, null, { choice: { on: true, room: null }, at: '100' }, null),
    { on: false, room: null },
    'newly unreadable arrival storage fails public handoff to Off',
  );
  assert.deepEqual(
    resolveCrossingMultiplayer({ on: true, room: null }, null, { choice: { on: true, room: null }, at: '100' }, { choice: null, at: null }),
    { on: false, room: null },
    'cleared arrival storage fails public handoff to Off',
  );
  assert.deepEqual(
    resolveCrossingMultiplayer({ on: true, room: null }, null, null, null),
    { on: true, room: null },
    'consistently blocked storage preserves Open road crossing',
  );
  assert.equal(
    reconcileCrossingMultiplayerUrl('https://justdrive.fakkeldy.ca/porthood?driveAt=1,2,3&room=abcd', { on: false, room: null }),
    '/porthood?driveAt=1%2C2%2C3&mp=0',
    'reconciled Off strips stale ?room= and sets ?mp=0 for reload',
  );
  assert.equal(
    reconcileCrossingMultiplayerUrl('https://justdrive.fakkeldy.ca/porthood?driveAt=1,2,3&room=abcd', { on: true, room: 'efgh' }),
    '/porthood?driveAt=1%2C2%2C3&room=efgh',
    'reconciled private room updates URL for reload',
  );

  // 4. URL building preserves live vehicle (including 'car'), Daily weather (even over stale ?weather=), trailer policy, multiplayer choice and settings.
  const srcQuery = new URLSearchParams('area=judique&vehicle=sxs&weather=rain&rain=steady&playerDate=2026-10-12&playerTime=18:15&exag=2&q=low&touch=1&radio=103.5&at=1,2,3&start=highway-19&demo=5&title=1&room=abcd&xmas=gallery&house=123&future=1&interchange=future');
  const justHref = buildCrossingUrl(
    { brand: 'just', area: 'judique' },
    judiqueToPortHood,
    '/judique',
    srcQuery,
    { vehicleId: 'sxs', view: 'seat', trailerAttached: false, multiplayer: { on: true, room: 'efgh' } },
  );
  const justUrl = new URL(justHref, 'https://justdrive.fakkeldy.ca');
  assert.equal(justUrl.pathname, '/porthood', 'Just Drive navigates to clean /porthood path');
  assert.equal(justUrl.searchParams.get('area'), null, 'Just Drive omits ?area=');
  assert.equal(justUrl.searchParams.get('driveAt'), `${judiqueToPortHood.arriveE},${judiqueToPortHood.arriveN},${judiqueToPortHood.arriveHeading}`);
  assert.equal(justUrl.searchParams.get('vehicle'), 'sxs');
  assert.equal(justUrl.searchParams.get('weather'), 'rain');
  assert.equal(justUrl.searchParams.get('playerDate'), '2026-10-12');
  assert.equal(justUrl.searchParams.get('playerTime'), '18:15');
  assert.equal(justUrl.searchParams.get('exag'), '2');
  assert.equal(justUrl.searchParams.get('q'), 'low');
  assert.equal(justUrl.searchParams.get('touch'), '1');
  assert.equal(justUrl.searchParams.get('radio'), '103.5');
  assert.equal(justUrl.searchParams.get('view'), 'seat');
  assert.equal(justUrl.searchParams.get('room'), 'efgh', 'live room replaces stale query room');
  assert.equal(justUrl.searchParams.get('mp'), null);
  assert.equal(justUrl.searchParams.get('xmas'), '1', 'xmas=gallery normalizes to xmas=1 on crossing');
  for (const stripped of ['at', 'start', 'demo', 'title', 'house', 'future', 'interchange']) {
    assert.equal(justUrl.searchParams.get(stripped), null, `strips ${stripped}`);
  }

  // Leaving ?xmas=gallery disables gallery framing, drops ?house=, and preserves the effective winter night clock.
  const galleryHref = buildCrossingUrl(
    { brand: 'mail', area: null },
    mabouToPortHood,
    '/',
    new URLSearchParams('area=mabou&mode=explore&xmas=gallery&house=104'),
    { vehicleId: 'car', effectivePlayerDate: '2026-12-20', effectivePlayerTime: '20:30' },
  );
  const galleryUrl = new URL(galleryHref, 'https://mmm.fakkeldy.ca');
  assert.equal(galleryUrl.searchParams.get('xmas'), '1', 'xmas=gallery normalizes to xmas=1');
  assert.equal(galleryUrl.searchParams.get('house'), null, 'gallery crossing drops ?house=');
  assert.equal(galleryUrl.searchParams.get('playerDate'), '2026-12-20', 'gallery crossing preserves effective winter date');
  assert.equal(galleryUrl.searchParams.get('playerTime'), '20:30', 'gallery crossing preserves effective winter time');

  // Mail exit with ordinary Mail car (no ?vehicle= in URL) + Daily in-memory weather (overriding stale ?weather=rain) must serialize vehicle=car and snow.
  const mailExitHref = buildCrossingUrl(
    { brand: 'mail', area: null },
    mabouToPortHood,
    '/',
    new URLSearchParams('mode=mail&daily=1&weather=rain&car=car&room=abcd'),
    { vehicleId: 'car', effectiveWeather: 'snow', multiplayer: { on: false, room: 'abcd' } },
  );
  const mailExitUrl = new URL(mailExitHref, 'https://mmm.fakkeldy.ca');
  assert.equal(mailExitUrl.searchParams.get('vehicle'), 'car', 'Mail exit always serializes vehicle=car so saved sxs/drone cannot hijack');
  assert.equal(mailExitUrl.searchParams.get('car'), null, 'strips legacy car param');
  assert.equal(mailExitUrl.searchParams.get('weather'), 'snow', 'preserves Daily effective weather');
  assert.equal(mailExitUrl.searchParams.get('daily'), null, 'strips daily');
  assert.equal(mailExitUrl.searchParams.get('room'), null, 'Off choice strips stale ?room=');
  assert.equal(mailExitUrl.searchParams.get('mp'), '0', 'Off choice sets mp=0');

  // Mail pickup with loaded trailer=1 must downgrade to trailer=empty in Explore (never acquire an unexpected Fleet).
  const mailTrailerHref = buildCrossingUrl(
    { brand: 'mail', area: null },
    mabouToPortHood,
    '/',
    new URLSearchParams('mode=mail&vehicle=truck&trailer=1'),
    { vehicleId: 'truck', trailerAttached: true, trailerPolicy: 'empty' },
  );
  const mailTrailerUrl = new URL(mailTrailerHref, 'https://mmm.fakkeldy.ca');
  assert.equal(mailTrailerUrl.searchParams.get('mode'), 'explore');
  assert.equal(mailTrailerUrl.searchParams.get('trailer'), 'empty', 'Mail loaded trailer downgrades to empty in Explore');

  // Fleet exit ('drop') strips trailer cleanly and keeps currently driven member.
  const fleetExitHref = buildCrossingUrl(
    { brand: 'mail', area: null },
    judiqueToPortHood,
    '/',
    new URLSearchParams('area=judique&mode=explore&vehicle=truck&trailer=1'),
    { vehicleId: 'sxs', trailerAttached: true, trailerPolicy: 'drop' },
  );
  const fleetExitUrl = new URL(fleetExitHref, 'https://mmm.fakkeldy.ca');
  assert.equal(fleetExitUrl.searchParams.get('vehicle'), 'sxs');
  assert.equal(fleetExitUrl.searchParams.get('trailer'), null, 'Fleet continue-alone drops trailer');

  // Mail host entering Mabou from Port Hood keeps mode=explore and solo empty trailer.
  const portHoodToMabou = crossingsForArea('porthood').find((c) => c.to === 'mabou' && c.road === 'Highway 19');
  assert.ok(portHoodToMabou);
  const mailHostHref = buildCrossingUrl(
    { brand: 'mail', area: null },
    portHoodToMabou,
    '/',
    new URLSearchParams('area=porthood&weather=fog&trailer=empty'),
    { vehicleId: 'truck', trailerAttached: true, trailerPolicy: 'keep', view: 'chase' },
  );
  const mailHostUrl = new URL(mailHostHref, 'https://mmm.fakkeldy.ca');
  assert.equal(mailHostUrl.pathname, '/');
  assert.equal(mailHostUrl.searchParams.get('area'), 'mabou');
  assert.equal(mailHostUrl.searchParams.get('mode'), 'explore');
  assert.equal(mailHostUrl.searchParams.get('vehicle'), 'truck');
  assert.equal(mailHostUrl.searchParams.get('trailer'), 'empty');
  assert.equal(mailHostUrl.searchParams.get('weather'), 'fog');
  assert.equal(mailHostUrl.searchParams.get('view'), null);

  // 5. One-shot session handoff + heading check + TTL + window.name fallback when storage is blocked.
  const store = makeStorage();
  const win = { name: '' };
  const t0 = 1_700_000_000_000;
  writeCrossingHandoff(judiqueToPortHood, 21.5, '92.5', store, t0, { on: true, room: 'abcd' }, win, { choice: { on: true, room: null }, at: '100' });
  const arrivalParams = new URLSearchParams(`driveAt=${judiqueToPortHood.arriveE},${judiqueToPortHood.arriveN},${judiqueToPortHood.arriveHeading}`);
  const got = readCrossingHandoff('porthood', arrivalParams, store, t0 + 60_000, win);
  assert.ok(got, 'reads fresh matching handoff even after a 60 s slow boot');
  assert.equal(got.speed, 21.5);
  assert.equal(got.radioDial, '92.5');
  assert.deepEqual(got.multiplayerStored, { choice: { on: true, room: null }, at: '100' }, 'handoff preserves departure stored snapshot');
  assert.deepEqual(got.multiplayer, { on: true, room: 'abcd' });
  assert.equal(readCrossingHandoff('porthood', arrivalParams, store, t0 + 61_000, win), null, 'handoff is one-shot (consumed on read)');

  writeCrossingHandoff(judiqueToPortHood, 18, null, store, t0, null, win);
  assert.equal(readCrossingHandoff('porthood', arrivalParams, store, t0 + 130_000, win), null, 'expired handoff (>120 s) rejected');

  writeCrossingHandoff(judiqueToPortHood, 18, null, store, t0, null, win);
  assert.equal(readCrossingHandoff('mabou', arrivalParams, store, t0 + 500, win), null, 'wrong area rejected');

  writeCrossingHandoff(judiqueToPortHood, 18, null, store, t0, null, win);
  assert.equal(readCrossingHandoff('porthood', new URLSearchParams('driveAt=614000,5096000,0'), store, t0 + 500, win), null, 'mismatched driveAt position rejected');

  writeCrossingHandoff(judiqueToPortHood, 18, null, store, t0, null, win);
  const rotatedHeading = (judiqueToPortHood.arriveHeading + 180) % 360;
  assert.equal(
    readCrossingHandoff('porthood', new URLSearchParams(`driveAt=${judiqueToPortHood.arriveE},${judiqueToPortHood.arriveN},${rotatedHeading}`), store, t0 + 500, win),
    null,
    'mismatched driveAt heading rejected',
  );

  // Blocked storage falls back to one-shot window.name carrier.
  const blocked = makeStorage(true);
  const winFallback = { name: '' };
  writeCrossingHandoff(judiqueToPortHood, 18, '92.5', blocked, t0, { on: true, room: 'wxyz' }, winFallback);
  assert.ok(winFallback.name.length > 0, 'window.name carrier populated when storage is blocked');
  const fromWin = readCrossingHandoff('porthood', arrivalParams, blocked, t0 + 500, winFallback);
  assert.ok(fromWin, 'reads handoff from window.name fallback');
  assert.equal(fromWin.radioDial, '92.5');
  assert.deepEqual(fromWin.multiplayer, { on: true, room: 'wxyz' });
  assert.equal(winFallback.name, '', 'window.name fallback cleared after one-shot read');
  assert.equal(readCrossingHandoff('porthood', arrivalParams, blocked, t0 + 600, winFallback), null, 'window.name fallback is one-shot');

  // Stale sessionStorage entry must not mask a fresh window.name fallback when storage rejects the new write.
  const staleStore = makeStorage();
  writeCrossingHandoff(mabouToPortHood, 12, '98.9', staleStore, t0 - 300_000, null, winFallback);
  const readOnlyStaleStore = {
    getItem: (k) => staleStore.getItem(k),
    setItem: () => { throw new Error('quota exceeded'); },
    removeItem: (k) => staleStore.removeItem(k),
  };
  writeCrossingHandoff(judiqueToPortHood, 19.5, '103.5', readOnlyStaleStore, t0, { on: true, room: 'ijkl' }, winFallback);
  const recovered = readCrossingHandoff('porthood', arrivalParams, readOnlyStaleStore, t0 + 500, winFallback);
  assert.ok(recovered, 'fresh window.name handoff is not masked by stale sessionStorage record');
  assert.equal(recovered.speed, 19.5);
  assert.equal(recovered.radioDial, '103.5');
  assert.equal(staleStore.getItem(CROSSING_HANDOFF_KEY), null, 'stale sessionStorage record cleaned up');
  assert.equal(winFallback.name, '', 'window.name carrier cleaned up');
  assert.equal(typeof CROSSING_HANDOFF_KEY, 'string');

  // 6. Edge + CrossingSignFactory: open gate in Just Drive, railway exclusion, Fleet closed barricade, Mail mode, 1884 untouched, lean triangle budget.
  const prevDocument = globalThis.document;
  try {
    const { doc, drawn } = makeCanvasDoc();
    globalThis.document = doc;
    const village = [617134.985, 5081420.851];
    const bounds = [-2987, -5407, 15205, 10737];
    const gateZ = bounds[1];
    const gateX = judiqueToPortHood.gateE - village[0];
    const roadH = judiqueToPortHood.gateHeading * Math.PI / 180;
    const dx = Math.sin(roadH) * 80, dz = -Math.cos(roadH) * 80;
    const roads = {
      roads: [
        { kind: 1, name: 'Highway 19', halfWidth: 3.6, pts: [[gateX - dx, gateZ - dz], [gateX + dx, gateZ + dz]] },
        { kind: 3, name: 'Railroad', halfWidth: 2.2, pts: [[gateX - dx, gateZ - dz], [gateX + dx, gateZ + dz]] },
        { kind: 3, name: 'Unbaked Lane', halfWidth: 2.6, pts: [[bounds[2] - 50, 0], [bounds[2] + 50, 0]] },
      ],
    };
    const terrain = { heightAt: () => 25, meshHeightAt: () => 25 };

    // Just Drive: crossing gate opens (no barricade), railway gate stays closed, no mail/route words.
    const justEdge = new Edge(roads, terrain, bounds, false, 3.2, false, null);
    drawn.length = 0;
    const attached = justEdge.attachCrossings(crossingsForArea('judique'), village, false);
    assert.equal(attached, 1, 'exactly one non-railway crossing gate matched (Railroad excluded)');
    assert.equal(justEdge.gateCount, 3);
    assert.equal(justEdge.crossingCount, 1);
    assert.equal(justEdge.openGateCount, 1);
    justEdge.update(new THREE.Vector3(gateX, 25, gateZ));
    const summary = justEdge.gateSummary();
    const crossingGate = summary.find((g) => g.to === 'porthood');
    assert.ok(crossingGate && crossingGate.open && crossingGate.signBuilt && !crossingGate.barricadeBuilt, 'crossing gate open with sign built and no barricade');
    assert.ok(drawn.some((t) => t === 'PORT HOOD'), `Just Drive sign draws PORT HOOD: ${JSON.stringify(drawn)}`);
    assert.ok(drawn.some((t) => t === 'Drive on to continue'), `Just Drive sign draws Drive on to continue: ${JSON.stringify(drawn)}`);
    for (const line of drawn) assert.doesNotMatch(line, mailWords, `Just Drive sign must contain no mail/route words: ${line}`);

    // Unbaked gate stays closed with barricade when camera approaches it.
    justEdge.update(new THREE.Vector3(bounds[2], 25, 0));
    const closedGate = justEdge.gateSummary().find((g) => g.to === null && Math.abs(g.wallX - bounds[2]) < 1);
    assert.ok(closedGate && !closedGate.open && !closedGate.signBuilt && closedGate.barricadeBuilt, 'unbaked gate keeps barricade');

    // Fleet mode (keepBarricades=true, mailMode=false): green guide sign with no mail words, barricade stays closed.
    const fleetEdge = new Edge(roads, terrain, bounds, false, 3.2, false, null);
    drawn.length = 0;
    assert.equal(fleetEdge.attachCrossings(crossingsForArea('judique'), village, false, true), 1);
    assert.equal(fleetEdge.openGateCount, 0, 'Fleet keeps crossing barricade closed');
    fleetEdge.update(new THREE.Vector3(gateX, 25, gateZ));
    const fleetGate = fleetEdge.gateSummary().find((g) => g.to === 'porthood');
    assert.ok(fleetGate && !fleetGate.open && fleetGate.signBuilt && fleetGate.barricadeBuilt, 'Fleet keeps barricade behind guide sign');
    for (const line of drawn) assert.doesNotMatch(line, mailWords, `Fleet sign must contain no mail/route words: ${line}`);

    // Sign geometry draw/triangle budget check.
    const factory = new CrossingSignFactory();
    const signGroup = factory.build('porthood', 3.6, false);
    let meshes = 0, triangles = 0;
    signGroup.traverse((o) => {
      if (o.isMesh) {
        meshes++;
        const idx = o.geometry.index;
        triangles += idx ? idx.count / 3 : o.geometry.attributes.position.count / 3;
      }
    });
    assert.equal(meshes, 2, 'overhead guide sign uses 2 meshes (1 gantry frame + 1 sign face)');
    assert.ok(triangles <= 80, `overhead guide sign triangle count ${triangles} <= 80`);

    // Mail mode: sign draws ROUTE ENDS HERE + PORT HOOD + Continue in Just Drive, and barricade stays closed.
    const mailEdge = new Edge(roads, terrain, bounds, true, 3.2, false, null);
    drawn.length = 0;
    assert.equal(mailEdge.attachCrossings(crossingsForArea('judique'), village, true), 1);
    assert.equal(mailEdge.openGateCount, 0, 'Mail mode keeps crossing gate closed');
    mailEdge.update(new THREE.Vector3(gateX, 25, gateZ));
    const mailGate = mailEdge.gateSummary().find((g) => g.to === 'porthood');
    assert.ok(mailGate && !mailGate.open && mailGate.signBuilt && mailGate.barricadeBuilt, 'Mail mode shows both guide sign and route-end barricade');
    assert.ok(drawn.includes('ROUTE ENDS HERE'), 'Mail sign draws ROUTE ENDS HERE');
    assert.ok(drawn.includes('Continue in Just Drive'), 'Mail sign draws Continue in Just Drive');

    // 1884 plainTimber keeps zero crossings.
    const eraEdge = new Edge(roads, terrain, bounds, false, 3.2, true, null);
    assert.equal(eraEdge.attachCrossings(crossingsForArea('judique'), village, false), 0, '1884 plainTimber attaches no modern crossings');
  } finally {
    globalThis.document = prevDocument;
  }

  assert.equal(areaSignLabel('pointtupper').signLines.length, 2);

  // Dual-revision Shore Road crossings: Port Hood switches cleanly on loaded mid[1] <= 5082852,
  // and Judique -> Port Hood upgrades to overlap arrival when Port Hood serves the extended mid.
  const phBefore = crossingsForArea('porthood', [607884, 5086948, 620172, 5103332]);
  assert.ok(phBefore.some((c) => c.to === 'judique' && c.road === 'Shore Road' && c.kind === 'seam'), 'before-land Port Hood keeps Shore Road seam');
  const phAfter = crossingsForArea('porthood', [607884, 5082852, 620172, 5103332]);
  assert.equal(phAfter.some((c) => c.road === 'Shore Road'), false, 'after-land Port Hood has no Shore Road gate (continuous end to end)');
  assert.ok(phAfter.some((c) => c.to === 'judique' && c.road === 'Highway 19' && c.kind === 'overlap' && c.gateN === 5082972), 'after-land Port Hood crosses Highway 19 at N=5082972');
  assert.ok(phAfter.some((c) => c.to === 'judique' && c.road === 'Hillsdale Road' && c.kind === 'overlap'), 'after-land Port Hood crosses Hillsdale Road');
  assert.ok(phAfter.some((c) => c.to === 'judique' && c.road === 'MacEachern Road' && c.kind === 'overlap'), 'after-land Port Hood crosses MacEachern Road');
  const jqH19Before = crossingsForArea('judique').find((c) => c.to === 'porthood' && c.road === 'Highway 19');
  assert.equal(mod.shoreAfterCrossingFor(jqH19Before, [607884, 5086948, 620172, 5103332]).kind, 'seam');
  const jqH19After = mod.shoreAfterCrossingFor(jqH19Before, [607884, 5082852, 620172, 5103332]);
  assert.equal(jqH19After.kind, 'overlap');
  assert.ok(Math.abs(jqH19After.arriveN - 5086834.09) < 0.1, 'Judique -> Port Hood overlap arrival sits 6 m past gate');
}

const baseMod = await bundleModules();
verifySuite(baseMod);
console.log('PASS area-crossings-rules: data, railway exclusion, swept triggers, prompts, vehicle/weather/multiplayer URL, handoff + fallback, Edge gates and sign budget');

if (process.argv.includes('--mutations')) {
  const rulesSrc = readFileSync(resolve(SRC, 'area-crossings-rules.ts'), 'utf8');
  const choiceSrc = readFileSync(resolve(SRC, 'mp/choice.ts'), 'utf8');
  const edgeSrc = readFileSync(resolve(SRC, 'edge.ts'), 'utf8');
  const signSrc = readFileSync(resolve(SRC, 'area-crossing-sign.ts'), 'utf8');

  const mutants = [
    ['prompt-policy-auto-cross', 'area-crossings-rules.ts', "best = { kind: 'prompt', reason: policy, crossing: c };", "best = { kind: 'cross', crossing: c };"],
    ['stopped-vehicle-crosses', 'area-crossings-rules.ts', 'if (outwardVel <= 0.5 || vehicle.speed <= 0.5) continue;', 'if (false && outwardVel <= 0.5) continue;'],
    ['offroad-corridor-wide', 'area-crossings-rules.ts', 'if (hitLat > c.halfWidth + 1.2) continue;', 'if (hitLat > c.halfWidth + 8.0) continue;'],
    ['wrong-way-trigger', 'area-crossings-rules.ts', 'if (headingCos <= 0.35) continue;', 'if (false && headingCos <= 0.35) continue;'],
    ['omit-car-vehicle-param', 'area-crossings-rules.ts', "if (runtime.vehicleId && runtime.vehicleId !== 'drone') {", "if (runtime.vehicleId && runtime.vehicleId !== 'car' && runtime.vehicleId !== 'drone') {"],
    ['stale-weather-beats-daily', 'area-crossings-rules.ts', 'if (runtime.effectiveWeather) {', "if (runtime.effectiveWeather && !query.has('weather')) {"],
    ['shallow-wall-ignored', 'area-crossings-rules.ts', '} else if (crossedWall) {', '} else if (false && crossedWall) {'],
    ['curved-corridor-ignored', 'area-crossings-rules.ts', 'if (onRoadCorridor && !onRoadCorridor(hitX, hitZ, c)) continue;', ''],
    ['gallery-clock-dropped', 'area-crossings-rules.ts', "query.set('playerDate', runtime.effectivePlayerDate);", ''],
    ['mp-off-re-enabled', 'area-crossings-rules.ts', 'if (!handoff || !handoff.on) return null;', 'if (!handoff) return null;'],
    ['mp-off-becomes-on', 'choice.ts', 'if (!carried.on) return carried;', 'if (!carried.on && !arrived?.choice?.on) return carried;'],
    ['mp-private-becomes-public', 'choice.ts', 'if (carried.room && !saved.room) return carried;', 'if (carried.room && !saved.room) return saved;'],
    ['mp-stored-off-beaten-by-unchanged-on', 'choice.ts', 'if (!saved.on) {', 'if (false && !saved.on) {'],
    ['mp-stored-private-beaten-by-public', 'choice.ts', 'if (!carried.room && saved.room) return saved;', ''],
    ['mp-older-private-beats-carried', 'choice.ts', 'if (carried.room && saved.room) return unchanged ? carried : saved;', 'if (carried.room && saved.room) return saved;'],
    ['mp-unreadable-arrival-public', 'choice.ts', 'if (!carried.room) return { on: false, room: null };', ''],
    ['mp-reconcile-url-keeps-room', 'area-crossings-rules.ts', "url.searchParams.delete('room');\n  url.searchParams.delete('mp');", ''],
    ['fleet-keeps-trailer', 'area-crossings-rules.ts', "if (runtime.trailerPolicy === 'drop') {", "if (false && runtime.trailerPolicy === 'drop') {"],
    ['stale-room-survives-off', 'area-crossings-rules.ts', "query.delete('room');", ''],
    ['drop-mail-host-explore', 'area-crossings-rules.ts', "query.set('mode', 'explore');", ''],
    ['keep-stale-at', 'area-crossings-rules.ts', "'at', 'road',", "'road',"],
    ['replay-handoff', 'area-crossings-rules.ts', 'if (sessionRaw !== null) store.removeItem(CROSSING_HANDOFF_KEY);', ''],
    ['stale-session-masks-window-name', 'area-crossings-rules.ts', 'const winRaw = readWindowNameCarrier(win);', 'const winRaw = sessionRaw ? null : readWindowNameCarrier(win);'],
    ['ignore-handoff-heading', 'area-crossings-rules.ts', 'if (angleDiffDeg(driveAt[2], parsed.arriveHeading) > 5) return null;', ''],
    ['ignore-handoff-ttl', 'area-crossings-rules.ts', 'if (now < parsed.ts - 5000 || now - parsed.ts > HANDOFF_TTL_MS) return null;', ''],
    ['drop-window-name-fallback', 'area-crossings-rules.ts', 'else writeWindowNameCarrier(serialized, win);', ''],
    ['railway-gate-attaches', 'edge.ts', 'if (gate.railway) continue;', ''],
    ['barricade-stays-closed', 'edge.ts', 'gate.open = !keepBarricades;', 'gate.open = false;'],
    ['era-1884-modern-sign', 'edge.ts', 'if (this.plainTimber || !crossings.length) return 0;', 'if (!crossings.length) return 0;'],
    ['just-sign-mail-words', 'area-crossing-sign.ts', "const subtitle = mailMode ? 'Continue in Just Drive' : 'Drive on to continue';", "const subtitle = 'Route continues ahead';"],
  ];

  for (const [name, file, from, to] of mutants) {
    const original = file === 'area-crossings-rules.ts' ? rulesSrc : file === 'choice.ts' ? choiceSrc : file === 'edge.ts' ? edgeSrc : signSrc;
    assert.ok(original.includes(from), `mutant ${name} anchor missing in ${file}`);
    const mutated = original.replace(from, to);
    assert.notEqual(mutated, original, `mutant ${name} is a no-op`);
    const mod = await bundleModules({ [file]: mutated });
    let threw = false;
    try { verifySuite(mod); } catch { threw = true; }
    assert.ok(threw, `mutant ${name} survived`);
    console.log(`KILLED ${name}`);
  }
  console.log(`PASS area-crossings-rules mutations: ${mutants.length}/${mutants.length} killed`);
}
