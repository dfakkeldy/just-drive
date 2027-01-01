import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CivicIndex, civicStop, searchCivics } from '../web/src/civics.ts';
import { addressPicker, connectedCivics } from '../web/src/cab/addresses.ts';
import { findTrip } from '../web/src/cab/trip.ts';
import { curbsNear, planRoute } from '../web/src/cab/route.ts';

export async function checkCivicTrips(maps, starts, half) {
  const load = async id => maps.get(id);
  const dir = 'web/src/civics/';
  const all = readdirSync(dir).sort().map(f => new CivicIndex(JSON.parse(readFileSync(dir + f))));
  const points = all.flatMap(i => [...i.matches('', [])]);
  const ids = new Set(points.map(p => p.id)), query = p => p.label + ', ' + p.community;
  const routes = new Set(), local = new Set(), labels = new Map();
  let relaxed = 0;
  for (const p of points) {
    const { net } = maps.get(p.area), target = civicStop(p);
    const curbs = curbsNear(net, target, half);
    assert.ok(curbs.length && curbs.every(c => c.street === p.street && net.graph.edges[c.edge].roadId === (net.joinedIds.get(p.roadId) ?? p.roadId)), p.id);
    if (!curbsNear(net, { ...target, reach: 22 }, half).length) {
      assert.ok(curbs[0].sameSide && curbs[0].distance < 26);
      relaxed++;
    }
    if (typeof planRoute(net, starts.get(p.area), target, half) === 'object') local.add(p.id);
    const group = labels.get(query(p)) ?? new Set();
    group.add(p.id); labels.set(query(p), group);
  }
  console.log('Raw', points.length, 'distinct', ids.size, 'ambiguous', [...labels.values()].filter(g => g.size > 1).length, 'relaxed', relaxed, 'local', local.size);
  let first;
  for (const [area, start] of maps) {
    const at = starts.get(area), can = await connectedCivics(start, at, half, load);
    const expected = new Set(points.filter(can).map(p => p.id));
    const pick = addressPicker(start, at, half, load, async () => all);
    if (area === 'mabou') {
      const index = all.find(i => i.area === area);
      const overlap = points.find(p => p.area === area && p.id.startsWith('ns:28100038:'));
      const missing = addressPicker(start, at, half, load, async () => all.filter(i => i.area !== 'porthood'));
      const absent = await missing(index)(query(overlap));
      assert.ok(absent.incomplete && !absent.matches.length && absent.unavailable.includes(overlap));
      assert.equal((await pick(index)(query(overlap))).matches[0].area, 'porthood');
    }
    const found = new Set(), bypass = new Set(), reverse = new Set();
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
        if (p.area !== result.area) {
          (p.area < result.area ? bypass : reverse).add(p.id);
          assert.ok(!can(p));
        }
        if (p.area === area && !local.has(p.id) && !routes.has(p.id)) {
          const path = await findTrip(start, at, civicStop(result), half, load);
          assert.ok(path.gates?.length && path.curb.street === p.street, p.id);
          routes.add(p.id);
        }
      }
    }
    console.log(area, 'found', found.size, 'isolated', ids.size - found.size, 'fallback', bypass.size, reverse.size);
    assert.deepEqual(found, expected);
    // The 22 remaining IDs must not be lost to the filter or to map ordering.
    if (!first) for (const p of points) if (!can(p)) {
      const path = await findTrip(maps.get(p.area), starts.get(p.area), civicStop(p), half, load);
      assert.equal(path, 'not-connected', p.id + ' filtered despite a route');
    }
    assert.equal(found.size, 5191);
    assert.equal(bypass.size, 68);
    assert.equal(reverse.size, 1);
    first ??= expected;
    assert.deepEqual(found, first);
    for (const [text, group] of labels) if (group.size > 1) {
      const entries = searchCivics(all, text, undefined, can);
      assert.deepEqual(new Set(entries.map(p => p.id)), new Set([...group].filter(id => expected.has(id))));
    }
  }
  console.log('Return trips', routes.size);
  assert.equal([...labels.values()].filter(g => g.size > 1).length, 6);
  assert.equal(relaxed, 1);
  assert.equal(routes.size, 24);
}
