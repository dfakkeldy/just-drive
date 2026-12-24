// Browser check for ordinary Mabou building collisions (web/src/building-solids.ts):
//   1. desktop (1280x720) and phone LOW (844x390): real car drives off Highway 19 straight into
//      Mabou village house 1644, stops cleanly outside the wall with no launch/spin/penetration,
//      saves a picture of the stopped car, and reverses cleanly away.
//   2. Gone building 1137 on Highway 19 is not solid; ?looks=0 still stops the car at house 1644.
//   3. With smashing off, ordinary buildings in Judique still allow passage.
//   4. Measures per-frame contact CPU time in the phone LOW browser.
//   5. Optional BUILDING_SOLIDS_BEFORE=1 mode (used with MMM_MUTATION removing the buildings
//      contact row) captures matched "before" pictures showing the car driving into the house
//      and proves the fix is what stops the car.
//
// RUN=building-solids-browser.mjs VIEWS="desktop|at=624605.1,5103449.1,327 phone|q=low&touch=1&at=624605.1,5103449.1,327 looks0|looks=0&at=624605.1,5103449.1,327 judique|area=judique&x=1" tools/yard-shots.sh 1280 720
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { open, sleep } from './cdp.mjs';

const [out, ...urls] = process.argv.slice(2);
const BEFORE = process.env.BUILDING_SOLIDS_BEFORE === '1';

// Mabou village house 1644 on Highway 19 (blue-grey house with front porch, dormer and chimney).
const HOUSE_1644 = { e: 624597.1, n: 5103467.8, length: 21.7, width: 12.4, axisDeg: 57 };
// Gone building 1137 on Highway 19 (140 m east of 1644).
const GONE_1137 = { e: 624716.7, n: 5103456.4 };

const results = {};

for (const url of urls) {
  const page = await open(url+'&smash=0');
  try {
    const params = new URL(url).searchParams;
    const name = params.get('name') ?? 'view';
    const area = params.get('area') ?? 'mabou';
    await page.send('Page.bringToFront');

    if (area !== 'mabou') {
      const pass=await page.read(`(()=>{
        const g=mmm.buildingSolids;
        if(!g)return true;
        const {x,z}=g.solids[0];
        const probe={x,z,heading:0,vx:0,vz:-25,speed:25};
        g.resolveSolids(probe);
        return !mmm.vehicle.crashDrive && probe.x===x && probe.z===z && probe.vz===-25;
      })()`);
      assert.ok(pass, 'Judique keeps pass-through when smashing is off');
      results[name] = { area, pass };
      console.log(`PASS ${name}: no ordinary building solids outside Mabou`);
      assert.deepEqual(page.errors, [], `${name}: page threw nothing`);
      continue;
    }

    if (name === 'phone') {
      await page.send('Emulation.setDeviceMetricsOverride', {
        width: 844, height: 390, deviceScaleFactor: 2, mobile: true,
      });
      await sleep(300);
    }

    // Wait for fine terrain under the start pose.
    for (let i = 0; i < 120; i++) {
      const ready = await page.read(`(() => {
        const m = window.mmm;
        if (!m?.vehicle || !m.terrain) return false;
        return m.terrain.levelAt(m.vehicle.x, m.vehicle.z) >= 8;
      })()`);
      if (ready) break;
      await sleep(250);
    }

    const driveResult = await page.read(`(() => {
      const m = window.mmm, v = m.vehicle, village = m.terrain.manifest.village;
      const H = ${JSON.stringify(HOUSE_1644)};
      const G = ${JSON.stringify(GONE_1137)};
      const before = ${JSON.stringify(BEFORE)};
      const looks0 = ${JSON.stringify(params.get('looks') === '0')};
      const hx = H.e - village[0], hz = village[1] - H.n;
      const a = H.axisDeg * Math.PI / 180;
      const ax = Math.sin(a), az = -Math.cos(a);
      const vx = Math.cos(a), vz = Math.sin(a);
      const half = H.length / 2, halfW = H.width / 2;

      const obbDist = (px, pz) => {
        const dx = px - hx, dz = pz - hz;
        const u = dx * ax + dz * az, w = dx * vx + dz * vz;
        const qu = Math.max(-half, Math.min(half, u)), qw = Math.max(-halfW, Math.min(halfW, w));
        return Math.hypot(u - qu, w - qw);
      };
      const obbDepth = (px, pz) => {
        const dx = px - hx, dz = pz - hz;
        const u = dx * ax + dz * az, w = dx * vx + dz * vz;
        const du = half - Math.abs(u), dw = halfW - Math.abs(w);
        return du > 0 && dw > 0 ? Math.min(du, dw) : -Math.hypot(Math.max(0, -du), Math.max(0, -dw));
      };

      // Place car on the Highway 19 side (+v), shifted +3.5 m along the front wall clear of the porch, aimed straight into the wall (-v).
      const wallU = 3.5;
      const aimX = hx + ax * wallU, aimZ = hz + az * wallU;
      const startX = aimX + vx * (halfW + 12), startZ = aimZ + vz * (halfW + 12);
      const heading = Math.atan2(-vx, vz);
      v.placeAt(startX, startZ, heading);
      for (let i = 0; i < 6; i++) m.driveVehicle(1 / 60, { throttle: 0, steer: 0, handbrake: true });

      let maxDepth = -Infinity, maxYawErr = 0, launched = false, maxSpeed = 0;
      const frames = 220;
      for (let i = 0; i < frames; i++) {
        m.driveVehicle(1 / 60, { throttle: 1, steer: 0, handbrake: false });
        maxSpeed = Math.max(maxSpeed, Math.hypot(v.vx, v.vz));
        if (v.airborne) launched = true;
        const yawErr = Math.abs(Math.atan2(Math.sin(v.heading - heading), Math.cos(v.heading - heading)));
        if (yawErr > maxYawErr) maxYawErr = yawErr;
        const depth = obbDepth(v.x, v.z);
        if (depth > maxDepth) maxDepth = depth;
        if (before && depth > 0.25) break;
      }
      const hitX = v.x, hitZ = v.z, hitSpeed = Math.abs(v.speed);
      const wallDist = obbDist(hitX, hitZ);
      const hitDepth = obbDepth(hitX, hitZ);

      // Fixed 3/4 side-rear camera anchored to the house wall so before/after frames share the exact same viewpoint.
      const camX = aimX + vx * (halfW + 9.2) + ax * 5.2;
      const camZ = aimZ + vz * (halfW + 9.2) + az * 5.2;
      m.camera.position.set(camX, v.y + 3.0, camZ);
      m.camera.lookAt(aimX - ax * 1.2, v.y + 1.5, aimZ - az * 1.2);
      m.renderer.render(m.scene, m.camera);
      // Pause animation-loop chase overwrite for the screenshot frame.
      if (m.chase) { m.chase.pos?.set?.(camX, v.y + 3.0, camZ); }

      // Measure per-frame contact time in the real browser (only when buildingSolids is present).
      let contactUsPerFrame = null;
      if (m.buildingSolids) {
        const probe = { x: startX, z: startZ, y: v.y, heading, vx: 10, vz: 0, speed: 10, spec: v.spec };
        for (let i = 0; i < 2000; i++) m.buildingSolids.resolveSolids(probe);
        const STEPS = 50000;
        const t0 = performance.now();
        for (let i = 0; i < STEPS; i++) {
          probe.x = startX + (i & 31) * 0.5;
          probe.z = startZ - ((i >> 5) & 31) * 0.5;
          m.buildingSolids.resolveSolids(probe);
        }
        contactUsPerFrame = ((performance.now() - t0) * 1000 / STEPS) * 2;
      }

      return {
        solidsCount: m.buildingSolids ? m.buildingSolids.solids.length : 0,
        low: m.low,
        looks0,
        maxSpeed,
        hitSpeed,
        wallDist,
        hitDepth,
        maxDepth,
        maxYawErr,
        launched,
        hitX,
        hitZ,
        heading,
        contactUsPerFrame,
        goneCoord: [G.e - village[0], village[1] - G.n],
      };
    })()`);

    await sleep(150);
    await page.shot(`${out}/${name}${BEFORE ? '-before' : ''}.png`);

    if (BEFORE) {
      assert.ok(driveResult.maxDepth > 0, `${name} before-fix: car must penetrate house 1644 without the fix (maxDepth=${driveResult.maxDepth.toFixed(2)})`);
      results[name] = { mode: 'before', ...driveResult };
      console.log(`PASS ${name} [BEFORE]: car entered house 1644 (maxDepth=${driveResult.maxDepth.toFixed(2)} m)`);
    } else {
      assert.ok(driveResult.solidsCount > 900, `${name}: Mabou ordinary building solids active (${driveResult.solidsCount})`);
      assert.ok(driveResult.maxSpeed > 4, `${name}: car accelerated toward house 1644 (maxSpeed=${driveResult.maxSpeed.toFixed(2)} m/s)`);
      assert.ok(driveResult.maxDepth < 0, `${name}: car never entered house 1644 (maxDepth=${driveResult.maxDepth.toFixed(3)})`);
      assert.ok(driveResult.wallDist >= 1.5 && driveResult.wallDist <= 4.0, `${name}: car stopped outside wall (wallDist=${driveResult.wallDist.toFixed(2)} m)`);
      assert.ok(driveResult.hitSpeed < 1.2, `${name}: car stopped against house (hitSpeed=${driveResult.hitSpeed.toFixed(2)} m/s)`);
      assert.equal(driveResult.launched, false, `${name}: no launch on house hit`);
      assert.ok(driveResult.maxYawErr < 0.35, `${name}: no spin on house hit (maxYawErr=${driveResult.maxYawErr.toFixed(3)} rad)`);

      // Reverse away from house 1644 and verify reverse frees the car; verify gone building 1137 is NOT solid (even with ?looks=0).
      const rev = await page.read(`(() => {
        const m = window.mmm, v = m.vehicle;
        const x0 = v.x, z0 = v.z;
        for (let i = 0; i < 200; i++) m.driveVehicle(1 / 60, { throttle: -1, steer: 0, handbrake: false });
        const backed = Math.hypot(v.x - x0, v.z - z0);
        const gx = ${driveResult.goneCoord[0]}, gz = ${driveResult.goneCoord[1]};
        v.placeAt(gx, gz, 0);
        const px = v.x, pz = v.z;
        m.driveVehicle(1 / 60, { throttle: 0, steer: 0, handbrake: true });
        const goneMoved = Math.hypot(v.x - px, v.z - pz);
        return { backed, goneMoved };
      })()`);

      assert.ok(rev.backed > 4.0, `${name}: reverse freed car from house 1644 (backed=${rev.backed.toFixed(2)} m)`);
      assert.ok(rev.goneMoved < 0.05, `${name}: gone building 1137 is not solid (moved=${rev.goneMoved.toFixed(3)} m)`);
      if (name === 'looks0' && results.desktop) {
        assert.equal(driveResult.solidsCount, results.desktop.solidsCount,
          `?looks=0 keeps exact same solid count as normal (${driveResult.solidsCount} === ${results.desktop.solidsCount})`);
      }
      results[name] = { mode: 'after', ...driveResult, ...rev };
      console.log(`PASS ${name}: solids=${driveResult.solidsCount}, stopped at ${driveResult.wallDist.toFixed(2)} m, backed ${rev.backed.toFixed(2)} m, contact=${driveResult.contactUsPerFrame?.toFixed(3)} us/frame`);
    }

    assert.deepEqual(page.errors, [], `${name}: page threw nothing`);
  } finally {
    await page.close();
  }
}

writeFileSync(`${out}/building-solids-report.json`, JSON.stringify(results, null, 2));
console.log(`PASS building-solids-browser (${BEFORE ? 'before' : 'after'})`);
