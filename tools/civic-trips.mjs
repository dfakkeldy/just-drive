import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CivicIndex, civicStop, searchCivics } from '../web/src/civics.ts';
import { addressPicker, connectedCivics } from '../web/src/cab/addresses.ts';
import { sampleEdge } from '../web/src/tour-rules.ts';
import { findTrip } from '../web/src/cab/trip.ts';
import { curbsNear, planRoute } from '../web/src/cab/route.ts';

export async function checkCivicTrips(maps, starts, half) {
  const load = async id => maps.get(id);
  const dir = 'web/src/civics/';
  const all = readdirSync(dir).sort().map(f => new CivicIndex(JSON.parse(readFileSync(dir + f))));
  const points = all.flatMap(i => [...i.matches('', [])]);
  const ids = new Set(points.map(p => p.id)), query = p => p.label + ', ' + p.community;
  const routes = new Set(), local = new Set(), labels = new Map();
  const original = new Set(points.filter(p => p.access === undefined).map(p => p.id));
  const originalRoutes = new Set();
  const curbName = p => p.access?.street ?? p.street;
  let relaxed = 0;
  assert.equal(ids.size, 6488);
  assert.equal(original.size, 5213);
  for (const p of points) {
    const { net } = maps.get(p.area), target = civicStop(p);
    const group = labels.get(query(p)) ?? new Set();
    group.add(p.id); labels.set(query(p), group);
    const curbs = curbsNear(net, target, half);
    if (p.access === null) {
      assert.deepEqual(curbs, []);
      assert.equal(await findTrip(maps.get(p.area), starts.get(p.area), target, half, load), 'no-street');
      continue;
    }
    assert.ok(curbs.length && curbs.every(c => c.street === curbName(p) && net.graph.edges[c.edge].roadId === (net.joinedIds.get(p.roadId) ?? p.roadId)), p.id);
    assert.ok(curbs.every(c => c.distance <= 27));
    if (!p.access && !curbsNear(net, { ...target, reach: 22 }, half).length) {
      assert.ok(curbs[0].sameSide && curbs[0].distance < 26);
      relaxed++;
    }
    if (typeof planRoute(net, starts.get(p.area), target, half) === 'object') local.add(p.id);
  }
  console.log('Raw', points.length, 'distinct', ids.size, 'ambiguous', [...labels.values()].filter(g => g.size > 1).length, 'relaxed', relaxed, 'local', local.size);
  // Already parked beside a lane. The preview must use the driver's
  // current position even if a second curb has a shorter planned route.
  const parked = { x: -5886.715246767856, z: -1898.2421812383384, heading: 2.7215903222700883, speed: 0 };
  const point = points.find(p => p.area === 'pointtupper' && p.id.startsWith('ns:111100035:'));
  const here = await findTrip(maps.get(point.area), parked, civicStop(point), half, load);
  assert.equal(here.metres, 0);
  assert.equal(here.stop.distance, Math.hypot(parked.x - point.x, parked.z - point.z));
  // A takeover on the unnamed part of the Walkerville approach
  // must still show destinations beyond the named part and Whiteside.
  const town = maps.get('pointtupper'), {edges} = town.net.graph;
  const lane = edges.find(e=>e.kind===4 && !e.roadName &&
    town.net.links[e.id].some(l=>edges[l.to].roadName==='RI0522 - Walkerville Road'));
  const midway = sampleEdge(lane,lane.length/2,0,{});
  const fromLane = await connectedCivics(town,midway,half,load);
  for (const street of ['Whiteside Road','Reeves Street']) {
    const target = points.find(p=>p.area==='pointtupper' && p.street===street && !p.access);
    assert.ok(target && fromLane(target),street);
    assert.equal(typeof planRoute(town.net,midway,civicStop(target),half),'object');
  }
  let first;
  for (const [area, start] of maps) {
    const at = starts.get(area), can = await connectedCivics(start, at, half, load);
    const expected = new Set(points.filter(can).map(p => p.id));
    const pick = addressPicker(start, at, half, load, async () => all);
    if (area === 'cansocauseway') {
      const index = all.find(i => i.area === area);
      const p = points.find(p => p.area === area && p.id.startsWith('ns:400217948:'));
      assert.equal(p.access, null);
      const partial = await pick(index)(p.number + ' ' + p.street.slice(0, 4));
      assert.equal(partial.matches.find(q => q.id === p.id)?.area, 'pointtupper');
    }
    if (area === 'mabou') {
      const index = all.find(i => i.area === area);
      const overlap = points.find(p => p.area === area && p.id.startsWith('ns:28100038:'));
      const missing = addressPicker(start, at, half, load, async () => all.filter(i => i.area !== 'porthood'));
      const absent = await missing(index)(query(overlap));
      assert.ok(absent.incomplete && !absent.matches.length && absent.unavailable.includes(overlap));
      assert.equal((await pick(index)(query(overlap))).matches[0].area, 'porthood');
    }
    const found = new Set(), bypass = new Set(), reverse = new Set(), oldBypass = new Set(), oldReverse = new Set();
    // The exhaustive planner pass takes several minutes on real land.
    // Run cab-trips.mjs --civics --round-trips to include both directions.
    const checked = new Set();
    for (const index of all) {
      const search = pick(index);
      for (const p of index.matches('', [])) {
        const { matches, unavailable } = await search(query(p));
        const result = matches.find(q => q.id === p.id);
        assert.equal(unavailable.some(q => q.id === p.id), !expected.has(p.id));
        assert.equal(!!result, expected.has(p.id), area + ' ' + p.id);
        if (!result) continue;
        assert.ok(can(result));
        if (can(p)) assert.equal(result.area, p.area);
        found.add(p.id);
        if (process.argv.includes('--round-trips') && !checked.has(p.id)) {
          const path = await findTrip(start, at, civicStop(result), half, load);
          assert.equal(typeof path, 'object', area + ' outbound ' + p.id);
          assert.equal(path.stop.street, curbName(result));
          assert.ok(Math.abs(path.stop.distance - Math.hypot(path.stop.east - p.east, path.stop.north - p.north)) < .0001);
          const back = await findTrip(maps.get(result.area), path.end ?? path.curb, at, half, load);
          assert.equal(typeof back, 'object', area + ' return ' + p.id);
          checked.add(p.id);
        }
        if (p.area !== result.area) {
          (p.area < result.area ? bypass : reverse).add(p.id);
          if (p.access === undefined) (p.area < result.area ? oldBypass : oldReverse).add(p.id);
          assert.ok(!can(p));
        }
        if (p.area === area && !local.has(p.id) && !routes.has(p.id)) {
          const path = await findTrip(start, at, civicStop(result), half, load);
          assert.ok(path.gates?.length && path.curb.street === curbName(result), p.id);
          routes.add(p.id);
          if (original.has(p.id)) originalRoutes.add(p.id);
        }
      }
    }
    console.log(area, 'found', found.size, 'isolated', ids.size - found.size, 'fallback', bypass.size, reverse.size);
    assert.deepEqual(found, expected);
    if (process.argv.includes('--round-trips')) {
      assert.deepEqual(checked, expected);
      console.log(area, checked.size, 'round trips');
    }
    // Check every refusal on the actual graph, including the two remaining original IDs.
    if (!first) for (const p of points) if (!can(p) && p.access !== null) {
      const path = await findTrip(maps.get(p.area), starts.get(p.area), civicStop(p), half, load);
      assert.equal(path, 'not-connected', p.id + ' filtered despite a route');
    }
    assert.equal([...original].filter(id => found.has(id)).length, 5211);
    assert.equal(found.size, 6436);
    assert.equal(bypass.size, 91);
    assert.equal(reverse.size, 5);
    assert.equal(oldBypass.size, 68);
    assert.equal(oldReverse.size, 1);
    first ??= expected;
    assert.deepEqual(found, first);
    for (const [text, group] of labels) if (group.size > 1) {
      const entries = searchCivics(all, text, undefined, can);
      assert.deepEqual(new Set(entries.map(p => p.id)), new Set([...group].filter(id => expected.has(id))));
    }
  }
  console.log('Return trips', routes.size);
  assert.equal([...labels.values()].filter(g => g.size > 1).length, 10);
  assert.equal([...labels.values()].filter(g => [...g].filter(id => original.has(id)).length > 1).length, 6);
  assert.equal(relaxed, 1);
  assert.equal(routes.size, 32);
  assert.equal(originalRoutes.size, 24);
}
