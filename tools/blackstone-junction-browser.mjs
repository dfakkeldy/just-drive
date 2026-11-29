// Drive over the former Blackstone boundary on staged Mabou land.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';

const [, , out, url] = process.argv;
const page = await open(url);
try {
  if (!await page.read('Boolean(window.mmm.terrain.manifest.playableExtension)')) {
    assert.equal(await page.read('window.mmm.vehicle.boundsExtension'), null);
    console.log('PASS pre-install Mabou land uses the original bounds');
  } else {
    const ready = 'Boolean(window.mmm?.vehicle && !window.mmm.vehicle.stuck && window.mmm?.terrain && window.mmm.vehicle.boundsExtension)';
    for (let tries = 0; tries < 100 && !await page.read(ready); tries++) await sleep(250);
    assert.ok(await page.read(ready), JSON.stringify(await page.read(`({
      url: location.href, keys: Object.keys(window.mmm ?? {}), stuck: window.mmm?.vehicle?.stuck,
      extension: window.mmm?.vehicle?.boundsExtension, pending: window.mmm?.terrain?.pending
    })`)));
    const seam = await page.read(`(() => {
      const {vehicle, roads, driveVehicle, terrain} = window.mmm;
      const road = roads.roads.find(road => road.id === 7);
      function driveAcross(boundary) {
        const index = road.pts.findIndex(([, z]) => z <= boundary);
        const [ax, az] = road.pts[index - 1], [bx, bz] = road.pts[index];
        const heading = Math.atan2(bx - ax, az - bz);
        const dx = Math.sin(heading), dz = -Math.cos(heading);
        if (!vehicle.place(ax - 9 * dx, az - 9 * dz, heading)) return {placed: false};
        vehicle.vx = dx * 7; vehicle.vz = dz * 7; vehicle.speed = 7;
        let hitEdge = false;
        for (let step = 0; step < 300; step++) {
          driveVehicle(1 / 120, {throttle: 0.4, steer: 0, handbrake: false});
          hitEdge ||= vehicle.atEdge;
        }
        return {placed: true, hitEdge, crossed: boundary - vehicle.z,
          ground: terrain.surfaceAt(vehicle.x, vehicle.z, vehicle.y)?.ground ?? null};
      }
      return [vehicle.bounds[1], vehicle.boundsExtension[3]].map(driveAcross);
    })()`);
    for (const result of seam) {
      assert.ok(result.placed && !result.hitEdge && result.crossed > 2 && result.ground > 0, JSON.stringify(result));
    }
    console.log('PASS Blackstone drives across both joins on loaded ground');
    const limit = await page.read(`(() => {
      const {edge, terrain, vehicle} = window.mmm;
      const [ve, vn] = terrain.manifest.village;
      const [west, north, east, south] = vehicle.boundsExtension;
      const route = window.mmm.roads.roads.filter(road => road.name === 'Blackstone Road');
      const corridorGates = edge.gates.filter(gate =>
        route.some(road => road.pts.some(([x, z]) => Math.hypot(x - gate.x, z - gate.z) < 7)));
      const gates = edge.gates.filter(gate => Math.hypot(gate.x + ve - 633170, vn - gate.z - 5112980) < 140);
      const clamp = (x, z) => {
        vehicle.x = x; vehicle.z = z;
        vehicle.clampBounds();
        return [vehicle.x, vehicle.z];
      };
      const northStop = clamp((west + east) / 2, north - 10)[1] === north;
      const [x, z] = clamp(east - 10, south + 60);
      const cornerClosed = x <= vehicle.bounds[2] || z <= south;
      return { gates: gates.length, northStop, cornerClosed, corridorGates: corridorGates.length };
    })()`);
    assert.deepEqual(limit, { gates: 2, northStop: true, cornerClosed: true, corridorGates: 0 });
    console.log('PASS two junction exits have gates, and collision bounds close the northern edge and missing corner');
    await page.shot(`${out}/blackstone-crossing.png`);
  }
} finally {
  await page.close();
}
