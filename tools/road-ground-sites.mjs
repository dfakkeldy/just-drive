// Read site reservations in EPSG:2961 without loading land or reference media.
import { readFileSync } from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { AirportSite } from '../web/src/airport-site.ts';
import { Canal } from '../web/src/canal.ts';
import { CANAL_ROUTE } from '../web/src/canal-route.ts';
import { HarbourLights } from '../web/src/harbour-lights.ts';
import { LIGHTS } from '../web/src/harbour-lights-data.ts';
import { MaryvilleStoreSite } from '../web/src/maryville-store-site.ts';
import { NovemberBuildings } from '../web/src/november-buildings.ts';
import { groupPoints } from '../web/src/port-hawkesbury.ts';
import { PH_GROUPS, PortHawkesburySite } from '../web/src/port-hawkesbury-site.ts';
import { COAL_MOUNDS } from '../web/src/pt-industry-data.ts';
import { planPointTupperIndustry } from '../web/src/pt-industry.ts';
import { infrastructureParts } from '../web/src/pt-infrastructure.ts';
import { PT_FEATURES } from '../web/src/pt-infrastructure-source.ts';
import { Roads } from '../web/src/roads.ts';
import { TrafficSignals } from '../web/src/traffic-signals.ts';
import { PublicWharves } from '../web/src/wharves.ts';

const origin = [0, 0];
const areas = ['pointtupper', 'porthood', 'cansocauseway'];
const sites = [];
const fromWorld = ([x0, z0, x1, z1]) => [x0, -z1, x1, -z0];
const add = (area, name, box) => sites.push({ area, name, box });
function bounds(points, pad = 0) {
  const e = points.map(p => p[0]), n = points.map(p => p[1]);
  return [Math.min(...e) - pad, Math.min(...n) - pad, Math.max(...e) + pad, Math.max(...n) + pad];
}
function union(boxes) {
  return bounds(boxes.flatMap(([e0, n0, e1, n1]) => [[e0, n0], [e1, n1]]));
}

for (const name of Object.keys(PH_GROUPS)) {
  add('pointtupper', 'Port Hawkesbury ' + name, bounds(groupPoints(name), 3));
}
for (const [i, box] of new PortHawkesburySite(origin).clear.entries()) {
  add('pointtupper', 'Port Hawkesbury clearing ' + (i + 1), fromWorld(box));
}
add('pointtupper', 'airport', fromWorld(new AirportSite(origin).box));
const princeSource = readFileSync(new URL('../web/src/prince-site.ts', import.meta.url), 'utf8');
const princeRef = princeSource.match(/STREET_REF\s*:\s*P\s*=\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/);
const princeReach = princeSource.match(/STREET_REACH\s*=\s*([\d.]+)/);
if (!princeRef || !princeReach) throw new Error('prince-site.ts: STREET_REF/STREET_REACH not found');
add('pointtupper', 'Prince Street house site', bounds([[+princeRef[1], +princeRef[2]]], +princeReach[1]));
add('porthood', 'Maryville tractor dealership', fromWorld(new MaryvilleStoreSite(origin).box));
add('porthood', 'Dunmore shop', union(new NovemberBuildings('porthood', [], origin, 1, 0, true).clear.map(fromWorld)));

// Use the full snap range of the real signal code. A baked road can be up to
// 3.6 m wide on either side of its centre. Cover both the stops and the heads.
const signalBoxes = new Map();
const cover = (junction, box) => signalBoxes.set(junction.id, [...signalBoxes.get(junction.id) ?? [], box]);
const signalsOn = road => {
  const ranges = [];
  return { ranges, ...new TrafficSignals('pointtupper', origin, { nearest(x, z, range) { ranges.push(range); return { x, z, road }; } }, {}, false) };
};
const usual = signalsOn({ halfWidth: 3.6 });
usual.stops.forEach((stop, i) => cover(stop.junction, bounds([[stop.x, -stop.z]], usual.ranges[i] + stop.halfWidth + 1)));
// A guessed head moves with the road it stands beside.
for (const head of usual.heads) cover(head.junction, bounds([[head.x, -head.z]], Math.max(...usual.ranges) + 0.5));
// The real heads stand at surveyed places. The boxes above reach 16.6 m from each stop, so they already hold the edges of
// that wider street: its middle is at most 3.5 m from a stop, and its edge 7.55 m further.
for (const head of signalsOn({ halfWidth: 7.55, correction: 'width:Reeves Street' }).heads) cover(head.junction, bounds([[head.x, -head.z]], 0.5));
for (const [name, boxes] of signalBoxes) add('pointtupper', 'signals ' + name, union(boxes));

// Include each surveyed footprint and the actual parts (for example, a point
// gate has posts either side of its surveyed point). Existing culverts are not
// drawn by this layer.
const partBoxes = new Map();
for (const part of infrastructureParts(PT_FEATURES)) {
  const boxes = partBoxes.get(part.id) ?? [];
  boxes.push(bounds([part.a, part.b], part.width / 2));
  partBoxes.set(part.id, boxes);
}
for (const feature of PT_FEATURES.filter(f => !f.existing)) {
  add('pointtupper', 'infrastructure ' + feature.kind + ' ' + feature.id,
    union([bounds(feature.outline), ...partBoxes.get(feature.id)]));
}

// Point Tupper industrial sites (full rendered footprints from planPointTupperIndustry plus all coal mound cells).
function moundBounds(m) {
  let e0 = Infinity, n0 = Infinity, e1 = -Infinity, n1 = -Infinity;
  for (const sp of m.spans) {
    const r = sp[0], c0 = sp[1], c1 = c0 + sp.length - 3;
    e0 = Math.min(e0, m.e0 + c0 * m.step);
    e1 = Math.max(e1, m.e0 + c1 * m.step);
    n0 = Math.min(n0, m.n0 + r * m.step);
    n1 = Math.max(n1, m.n0 + r * m.step);
  }
  return [e0, n0, e1, n1];
}
const industryBoxes = new Map();
for (const piece of planPointTupperIndustry(origin, 1, -0.2, false, false).pieces) {
  let e0 = Infinity, n0 = Infinity, e1 = -Infinity, n1 = -Infinity;
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
    const v = new THREE.Vector3(x, y, z).applyMatrix4(piece.matrix);
    e0 = Math.min(e0, v.x); n0 = Math.min(n0, -v.z);
    e1 = Math.max(e1, v.x); n1 = Math.max(n1, -v.z);
  }
  const box = [e0, n0, e1, n1];
  let group = piece.site;
  if (piece.site === 'coal') {
    group = box[3] > 5049330 ? (box[0] < 629010 ? 'coal-boiler-feed' : 'coal-north-conv') : 'coal-yard';
  } else if (piece.site === 'oil-pier') {
    group = box[2] > 629340 ? 'oil-onshore' : 'oil-offshore';
  }
  const list = industryBoxes.get(group) ?? [];
  list.push(box);
  industryBoxes.set(group, list);
}
for (const [group, boxes] of industryBoxes) {
  add('pointtupper', 'industry ' + group, union(boxes));
}
for (const m of COAL_MOUNDS) {
  add('pointtupper', 'industry coal mound ' + m.id, moundBounds(m));
}

// Both packs use the same surveyed movable span. The endpoints are from step
// 23. tools/bridge-source-check.py checks only that one Highway 104 span of
// 85 to 100 m exists; it does not check these ends. The 10 m margin of the
// box takes up a small move; a new snap of the span needs these ends again.
// Run the production snap and use the 35 m approaches used by causeway-browser.
const span = { id: 1, pts: [[623624.81, 5056078.34], [623711.31, 5056108.04]],
  name: 'Highway 104', bridge: true, kind: 1, halfWidth: 3.6 };
const terrain = { surfaceAt: () => null, heightAt: () => 0 };
const canal = new Canal(new Roads({ roads: [span] }, origin, terrain), terrain, origin, -0.2);
const crossing = [];
for (const side of [-1, 1]) {
  for (const across of [-6, 6]) {
    const p = canal.point(side * (canal.halfLength + 35), across);
    crossing.push([p.x, -p.y]);
  }
}
const boatPath = [];
const route = CANAL_ROUTE;
// Allow for the entire largest boat, as in tools/canal-check.mjs.
for (const t of [-route.halfLength - 12, route.halfLength + 12]) {
  for (const w of [-4, 4]) {
    boatPath.push([route.east + route.eastward * t - route.northward * w,
      route.north + route.northward * t + route.eastward * w]);
  }
}
for (const area of ['pointtupper', 'cansocauseway']) {
  add(area, 'Canso Causeway span and approaches', bounds(crossing));
  add(area, 'Canso Canal boat corridor', bounds(boatPath));
}

for (const area of areas) {
  const wharves = new PublicWharves(area, {}, origin, -0.2);
  for (const { source, box } of wharves.state) add(area, 'wharf ' + source.name + ' ' + source.id, fromWorld(box));
  const lights = new HarbourLights(area, origin, 1, false, -0.2);
  for (const light of lights.sites) {
    const record = LIGHTS.find(r => r.number === light.number);
    const radius = record.kind === 'wood' || record.kind === 'octagon' ? record.height * 0.2 : 1.25;
    add(area, 'harbour light ' + light.number, bounds([[light.x, -light.z]], radius));
  }
}

console.log(JSON.stringify(sites));
