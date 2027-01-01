import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CivicHud, CivicIndex, civicStop, exactAddress, loadCivics, searchCivics } from '../web/src/civics.ts';
import { latLonToUtm20 } from '../web/src/start-here.ts';
import { cabNetwork, curbsNear, planRoute } from '../web/src/cab/route.ts';
import { sampleEdge } from '../web/src/tour-rules.ts';
import { CAB_SPEC } from '../web/src/cab/spec.ts';
import { addressResults, cabAddressSearch } from '../web/src/cab/addresses.ts';
import { CabDriver } from '../web/src/cab/driver.ts';
import { car, landDir, network, openLand, readMap } from './cab-world.mjs';

const pack = { area: 'test', village: [0, 0], groups: [
  ["O’Neil Street", 'East Cove', [[1, '41A', 1, 0, 10, 0, 0], [2, '43', 1, 30, 10, 30, 0],
    [3, '42', 1, 0, 90, 0, 0], [4, '44', 1, null, 0, 0, 0]]],
  ["O’Neil Street", 'West Cove', [[5, '41A', 3, 300, 4, 300, 0]]],
  ['River Road', 'East Cove', [[6, '9-2', 2, 5, 3, 5, 3]]],
] };
const index = new CivicIndex(pack), search = q => searchCivics([index], q);
const [p, other] = search("41-a O'Neil St.");
assert.equal(p.community, 'East Cove'); assert.notEqual(p.id, other.id);
assert.deepEqual(search("41 O'Neil Street"), [p, other]);
assert.equal(search('41 A oneil st, West')[0], other);
assert.deepEqual(search('#41a ONE EAST'), [p]);
assert.equal(search('9-2 River Rd')[0].number, '9-2');
assert.deepEqual(search('44 ONeil'), []);
assert.deepEqual(search('4 ONeil'), []);
assert.deepEqual(search('41B ONeil'), []);
const unavailable = addressResults("41-A O'Neil St, East Cove", [p], [other]);
assert.deepEqual(unavailable.matches, []);
assert.deepEqual(unavailable.unavailable, [p]);
assert.deepEqual(addressResults("41A O'Neil St", [p, other], [other]).unavailable, [p]);
assert.equal(addressResults("41A O'Neil St", [p], [], true).incomplete, true);
assert.deepEqual(addressResults("42A O'Neil St", [], []).unavailable, []);
assert.deepEqual(search("43 E O'Neil St"), [], 'community cannot stand in for a suffix');
assert.deepEqual(searchCivics([index], '41 A oneil', 'elsewhere'), []);
const rejected = new CivicIndex({ ...pack, area: 'closed' });
assert.deepEqual(searchCivics([rejected, index], '41A Oneil', undefined, p => p.area === 'test'), [p, other]);
assert.deepEqual(searchCivics([index, index], '41A Oneil'), [p, other]);
const loaders = { './civics/test.json': async () => pack, './civics/bad.json': async () => { throw Error('offline'); } };
assert.equal((await loadCivics(loaders)).length, 1);
assert.deepEqual(await loadCivics({ './civics/test.json': async () => ({ ...pack, updated: {} }) }), []);
assert.equal((await loadCivics({ './civics/test.json': async () => ({ ...pack, updated: {}, additional: [] }) })).length, 1);
assert.deepEqual(await loadCivics(loaders, 'bad'), []);
assert.deepEqual(await loadCivics(loaders, 'test', [1, 1]), []);
assert.deepEqual(await loadCivics({ './civics/old.json': async () => pack }), []);

// Public points remain searchable even without a usable stop. Only the
// backed entrance can target another street. No extra row can label the HUD.
const extended = new CivicIndex({ area: 'test', village: [0, 0], groups: [], additional: [
  ['Bay Lane', 'Cove', Array.from({ length: 13 }, (_, i) =>
    [100 + i, '20', 0, 100 + i, [1, 0, 0, p.street, 100, 'Bay Lane', 0, 100]])],
  ['Bay Lane', 'Cove', [[200, '21', 10, 10, null],
    [201, '22', 10, 20, [1, 0, 0, p.street]],
    [202, '23', 10, 20, [1, 0, 0, p.street, 4, 'Bay Lane', 0, 500]]]],
  [p.street, 'Cove', [[300, '24', 10, 200, [1, 10, 0, p.street]]]],
] });
const shared = searchCivics([extended, extended], '20 Bay Ln, Cove');
assert.equal(shared.length, 13);
for (const suffix of [', NS', ' N.S.', ', Nova Scotia', ',NS,Canada', ' n.s. Canada', ', Nova Scotia, Canada']) {
  assert.deepEqual(searchCivics([extended, extended], '20 Bay Ln, Cove' + suffix), shared);
  assert.deepEqual(search("41-A O'Neil St" + suffix), [p, other]);
  const query = "41-A O'Neil St, East Cove" + suffix;
  assert.deepEqual(search(query), [p]);
  assert.ok(exactAddress(query, p) && !exactAddress(query, other));
  assert.deepEqual(addressResults(query, [p], []).unavailable, [p]);
}
for (const suffix of [', North Cove, NS', ', East Cove, NB', ', East Cove, Ontario, Canada',
  ', East Cove, NS B1B 2B2', ', East Cove, Nova', ', East Cove, Canada', ', East CoveNS']) {
  const query = "41-A O'Neil St" + suffix;
  assert.deepEqual(search(query), []);
  assert.ok(!exactAddress(query, p));
}
assert.equal(searchCivics([extended], '20 Bay').length, 12);
assert.equal(extended.nearest(1, p.street, 10, 0), undefined);
const street = (id, name, pts) => ({ id, name, pts, kind: 2, halfWidth: 3.5, bridge: false });
const main = street(1, p.street, [[-200, 0], [200, 0]]);
const side = street(2, 'River Road', [[5, -200], [5, 200]]);
const twin = street(3, p.street, [[-200, -8], [200, -8]]);
const net = cabNetwork([main, side, twin]), want = civicStop(p);
const curbs = curbsNear(net, want, 1);
for (const q of ['21', '22', '23']) {
  const [invalid] = searchCivics([extended], q + ' Bay Ln');
  assert.equal(invalid.access, null);
  assert.deepEqual(curbsNear(net, { ...civicStop(invalid), reach: 27 }, 1), []);
}
const [long] = searchCivics([extended], '24');
for (const point of [long, shared[0]]) {
  const options = curbsNear(net, civicStop(point), 1);
  assert.ok(options.length && options.every(c => c.street === p.street && net.graph.edges[c.edge].roadId === 1));
}
const short = street(1, p.street, [[-5, 0], [5, 0]]);
const joined = cabNetwork([short, street(10, p.street, [[5, 0], [200, 0]])]);
assert.ok(curbsNear(joined, want, 1).length, 'a short frontage keeps its ID when joined');
const separate = cabNetwork([main, street(3, p.street, [[240, 0], [450, 0]])]);
const west = cabAddressSearch(index, separate, { x: 260, z: 1, heading: Math.PI / 2 }, 1);
assert.deepEqual(west('41A oneil'), [other], 'same name on a disconnected road');
assert.deepEqual(cabAddressSearch(index, separate, { x: 250, z: 100, heading: 0 }, 1)('41A oneil'), []);
assert.ok(curbs.length && curbs.every(c => net.graph.edges[c.edge].roadId === main.id && c.distance <= 27));
assert.equal(planRoute(cabNetwork([side, twin]), { x: 5, z: -50, heading: Math.PI }, want, 1), 'no-street');
let hit = { road: main, heading: Math.PI / 2, dist: 2 }, deck = false;
const hud = new CivicHud(index, { nearest: () => hit, bridgeDeck: () => deck });
const v = { roadName: p.street, x: 0, z: 2, heading: hit.heading, airborne: false };
assert.equal(hud.label(v), p.label);
for (const x of [14.9, 15.4, 14.6, 15.6]) assert.equal(hud.label({ ...v, x }), p.label);
assert.equal(hud.label({ ...v, x: 20 }), search('43')[0].label);
assert.equal(hud.label({ ...v, x: 90 }), undefined);
assert.equal(hud.label({ ...v, airborne: true }), undefined);
deck = true; assert.equal(hud.label(v), undefined); deck = false;
hit = { road: side, heading: 0, dist: 1 };
assert.equal(hud.label(v), undefined);
assert.equal(hud.label({ ...v, roadName: side.name }), undefined);
assert.equal(hud.label({ ...v, roadName: side.name, heading: 0 }), '9-2 River Road');
hit = { road: main, heading: Math.PI / 2, dist: 2 };
const fast = Array.from({ length: 25 }, (_, i) => hud.label({ ...v, x: i * (200 / 3.6) / 10 }));
assert.equal(fast[0], p.label); assert.equal(fast[6], '43 O’Neil Street'); assert.equal(fast.at(-1), undefined);

const root = 'web/src/civics/';
const packs = readdirSync(root).sort().map(file => JSON.parse(readFileSync(root + file)));
const all = packs.map(data => new CivicIndex(data)), ids = new Set();
assert.equal(all.length, 7);
for (const tail of ['Port Hood, NS', 'Port Hawkesbury, ON', 'Port Hawkesbury, NB, Canada'])
  assert.deepEqual(searchCivics(all, '105 Prince St, ' + tail), []);
for (const map of all) {
  const points = [...map.matches('', [])];
  assert.ok(points.length);
  for (const pt of points) {
    ids.add(pt.id);
    const results = searchCivics(all, pt.label + ', ' + pt.community, pt.area);
    assert.ok(results.includes(pt), pt.id + ' missing from ' + pt.area);
    const query = pt.label + ', ' + pt.community;
    const matches = searchCivics(all, query);
    assert.ok(matches.some(q => q.id === pt.id));
    assert.deepEqual(searchCivics(all, query + ', NS'), matches);
  }
  console.log(map.area, points.length);
  if (!process.argv.includes('--real') || !landDir(map.area)) continue;
  const land = readMap(map.area, landDir(map.area)), world = openLand(land);
  const [e, n] = land.manifest.village, ext = land.manifest.playableExtension;
  const bounds = ext ? [ext[0] - e, n - ext[3], ext[2] - e, n - ext[1]] : null;
  const net = cabNetwork(world.roads.roads, land.bounds, bounds, [], (x, z) => world.roads.deckHeight(x, z) !== null);
  // Use the middle of the edge closest to the village. Verify every offered result with the route planner.
  const middle = edge => sampleEdge(edge, edge.length / 2, 1, { x: 0, z: 0, heading: 0 });
  const distance = p => Math.hypot(p.x, p.z);
  const at = net.graph.edges.map(middle).sort((a, b) => distance(a) - distance(b))[0];
  const local = cabAddressSearch(map, net, at, CAB_SPEC.halfWidth);
  let offered = 0, withCurb = 0;
  for (const pt of points) {
    const stop = civicStop(pt), curbs = curbsNear(net, stop, CAB_SPEC.halfWidth);
    if (curbs.length) withCurb++;
    if (!local(pt.label + ', ' + pt.community).includes(pt)) continue;
    const route = planRoute(net, at, stop, CAB_SPEC.halfWidth);
    assert.equal(typeof route, 'object', pt.id + ' refused: ' + route);
    assert.equal(route.curb.street, pt.access?.street ?? pt.street);
    assert.ok(route.curb.distance <= stop.reach);
    offered++;
  }
  assert.ok(offered > 0 && offered <= withCurb);
  console.log('  curb', withCurb, 'routed from village', offered);
}
assert.equal(searchCivics(all, 'road').length, 12);
for (const [abbr, full] of [['Dale Ave', 'Dale Avenue'], ['Aspen Crt', 'Aspen Court'], ['Oak Cres', 'Oak Crescent']]) {
  const matches = searchCivics(all, full);
  assert.ok(matches.length); assert.deepEqual(matches, searchCivics(all, abbr));
}
assert.equal(ids.size, 6488);
assert.equal(all.flatMap(i => [...i.matches('', [])]).length, 7457);
console.log(ids.size, 'distinct public stops');
for (const [area, pid, lat, lon, east, north, degrees] of [
  ['pointtupper', 35300464, 45.61776161625339, -61.358254579082974, 628086.7, 5052826.7, 324],
  ['mabou', 27600105, 46.07251507575442, -61.39115878648686, 624265.7, 5103226.6, 48],
]) {
  const local = all.find(i => i.area === area), point = [...local.matches('', [])].find(p => p.id.startsWith('ns:' + pid + ':'));
  const xy = latLonToUtm20(lat, lon);
  // The in-game GPS approximation omits the WGS84 to CSRS datum shift (about 1.1 m here).
  assert.ok(Math.hypot(point.east - xy.e, point.north - xy.n) < 1.2);
  if (!process.argv.includes('--real')) continue;
  const map = readMap(area, landDir(area)), world = openLand(map), net = network(world.roads, map.bounds);
  const { x, z } = map.at(east, north); await world.load(x, z);
  const vehicle = car(world, CAB_SPEC, x, z, degrees * Math.PI / 180);
  const driver = new CabDriver(net, CAB_SPEC), label = new CivicHud(local, world.roads), labels = new Set();
  assert.ok(cabAddressSearch(local, net, vehicle, CAB_SPEC.halfWidth)(point.label).includes(point));
  const answer = driver.request(vehicle, civicStop(point), point.label);
  assert.ok(answer.ok && answer.metres > 70, JSON.stringify(answer));
  const around = { bodies: [], signal: Infinity, held: false, signalled: () => false };
  for (let i = 0; i < 60 * 90 && driver.state === 'driving'; i++) {
    if (!(i % 60)) await world.load(vehicle.x, vehicle.z);
    vehicle.update(1 / 60, driver.drive(1 / 60, vehicle, around));
    const current = label.label(vehicle);
    if (current) { assert.ok(current.endsWith(vehicle.roadName)); labels.add(current); }
  }
  assert.equal(driver.state, 'arrived');
  assert.equal(driver.result.street, point.street);
  assert.equal(driver.result.distance, Math.hypot(driver.result.x - point.x, driver.result.z - point.z));
  assert.ok(driver.result.curbError < 1 && labels.size >= 2);
  assert.ok(Math.hypot(vehicle.x - point.frontX, vehicle.z - point.frontZ) <= 22);
  console.log(area, Math.round(driver.result.metres), 'm,', labels.size, 'numbers, curb error', driver.result.curbError);
}
