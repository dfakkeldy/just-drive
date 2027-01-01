// Modern Judique. A widening can cross a narrow approach between the corners
// of a road texture. Exercise the same byte writer and sampler used by the car.
import assert from 'node:assert/strict';
import { Terrain, paintSiteSurface } from '../web/src/terrain.ts';

const edge = { dist: 5.8, half: 3.3, kind: 2, curb: false, replaceRoad: true };
function write(before, options) {
  const bytes = new Uint8ClampedArray([...before, 255]);
  paintSiteSurface(bytes, 0, { ...edge, ...options }, 128, .1, .05);
  return [...bytes.subarray(0, 3)];
}
for (const halfDiagonal of [.72, 1.42]) {
  const opts = { trackShoulder: halfDiagonal };
  for (const [kind, width] of [[4, 30], [3, 52]]) {
    const last = Math.floor(width / 2 + 4 + halfDiagonal * 20);
    for (const sign of [-1, 1]) {
      const near = [128 + sign * last, width, kind];
      assert.deepEqual(write(near, opts), near, 'keep the last side-road sample');
      const outside = [near[0] + sign, width, kind];
      assert.notDeepEqual(write(outside, opts), outside, 'do not extend the shoulder further');
      assert.notDeepEqual(write(near, {}), near, 'other fields keep their old reach');
      assert.equal(write(near, { ...opts, dist: 1 })[2], 2, 'the paved lane still wins');
    }
  }
  const bridge = [135, 52, 3 | 16];
  assert.deepEqual(write(bridge, { ...opts, dist: 1 }), bridge);
}

// Four neighbouring texels at real junctions. The points use the fractional
// row and column within a cell. No land files or browser are needed.
const S = 257, heights = new Float32Array(S*S);
function probe(cell, u, v, enabled = true, level = 8, x = 14000, z = 5100, paint) {
  const step = 2 ** (8 - level);
  const road = new Uint8ClampedArray(S*S*4);
  [0, 4, S*4, S*4+4].forEach((k,j) => road.set([...cell[j], 255], k));
  paint?.(road);
  const tile = { x0: x-u*step, z0: z-v*step, size: 256*step, level, road, ground: heights, canopy: heights };
  const surface = Object.assign(Object.create(Terrain.prototype), {
    judiqueRoads: enabled, manifest: { roads: { encoding: { distance: .1, halfWidth: .05, signed: true, zero: 128 } } },
    surveying: true, sites: [], find: () => tile,
    groundClassAt: () => 0, withDeck: (_x,_z,h) => h,
  }).surfaceAt(x,z);
  return [surface.kind, surface.roadSigned, surface.roadDist - surface.halfWidth];
}

const mountain = [[113,52,3], [77,126,2], [73,126,2], [82,126,2]];
const track = [[106,30,4], [126,30,4], [105,30,4], [63,153,2]];
for (const [cells,u,v,level,kind] of [[mountain,.466,.371,8,3], [track,.499,.823,7,4]]) {
  const initial = probe(cells,u,v,false,level);
  const now = probe(cells,u,v,true,level);
  assert.ok(initial[2] > .4, 'the mixed cell reproduced the gap');
  assert.equal(now[0], kind);
  assert.ok(now[1] < 0 && now[2] <= .4, 'keep both the driving surface and the side');
  assert.deepEqual(probe(cells,u,v,true,level,9300), initial, 'outside the highway corridor');
  assert.deepEqual(probe(cells,u,v,true,6), probe(cells,u,v,false,6), 'coarse ground');
  for (const other of [cells.map(([d,w]) => [d,w,2]), cells.map(([d,w,k]) => [d,w,k|16]),
    cells.map(([d,w,k]) => [d,Math.min(60,w),k])]) {
    assert.deepEqual(probe(other,u,v,true,level), probe(other,u,v,false,level));
  }
}

// A shoulder more than two metres beyond the highway cannot connect
// to it. Even with a nearby wide texel these positions are in the grass.
for (const [spur, beyond] of [[[150,30,4],[160,30,4]], [[160,52,3],[170,52,3]]]) {
  const raw = [spur, beyond, spur, beyond];
  const painted = raw.map((bytes, i) => write(bytes, {
    half: 6.3, dist: [9.4,8.4,10.4,9.4][i], trackShoulder: .72,
  }));
  for (const cell of [raw, painted, [spur, [212,126,2], spur, [222,126,2]]]) {
    const ordinary = probe(cell,.49,.25,false);
    assert.ok(ordinary[2] > .4);
    assert.deepEqual(probe(cell,.49,.25), ordinary, 'a dry shoulder cannot extend the spur');
  }
}

// A corner just inside the pavement must not pull a tyre in from the
// grass. Exercise the packed values and the write to the live tile.
for (const [level,u,v,a,b] of [[7,.1,.42,[176,52,3],[156,52,3]], [8,.035,.25,[150,30,4],[140,30,4]]]) {
  const raw = [a,b,a,b], step = 2 ** (8-level);
  const opts = i => ({ ...edge, half: 6.3, dist: i < 2 ? 6.2 + step : 6.2, trackShoulder: step === 1 ? .72 : 1.42 });
  const painted = raw.map((bytes,i) => write(bytes,opts(i)));
  assert.ok(probe(raw,u,v,false,level)[2] > .4);
  assert.ok(probe(painted,u,v,true,level)[2] > .4, 'a shallow overlap must not count as the centre');
  const inGame = probe(raw,u,v,true,level,14000,5100,road => {
    [0,4,S*4,S*4+4].forEach((k,i) => paintSiteSurface(road,k,opts(i),128,.1,.05));
  });
  assert.ok(inGame[2] > .4, 'a genuine off-road wheel stays outside');
}

// The original cross slope is available even when one corner belongs
// to a wider overlay. The three remaining corners still measure the track.
const end = [[106,30,4],[126,30,4],[105,30,4],[125,30,4]];
const base = probe(end,.1734,.4633,false,7);
const actual = probe(end,.1734,.4633,true,7,14000,5100,road => {
  paintSiteSurface(road, S*4+4, { ...edge, kind:2, half:7.65, dist:6.5, signedDist:-6.5, trackShoulder:1.42 }, 128,.1,.05);
  assert.equal(road[S*4+6],2);
});
assert.ok(Math.abs(actual[1] - base[1]) < 1e-6, 'use the measured distance within the side road');
assert.ok(base[2] <= .4 && actual[2] <= .4, 'no missing track just before the wider lane');

console.log('PASS Judique side roads, paved corners, bridges, other fields and coarse tiles');
