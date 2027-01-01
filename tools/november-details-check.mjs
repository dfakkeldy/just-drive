import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Buildings, buildingSites } from '../web/src/buildings.ts';
import { baxtersCoveBuildingArt, littleMabouBuildingArt, NovemberBuildings, novemberFootprints, TRAILHEAD_FENCE } from '../web/src/november-buildings.ts';
import { BAXTERS_COVE_LOT, FARM_DRIVE, littleMabouMarshRail, NovemberRoadDetails } from '../web/src/november-road-details.ts';
import { finlayWharfSites, WHARF_EDGE, WHARF_LAMPS } from '../web/src/finlay-wharf.ts';
import { littleMabouPonyTruss, mabouRoadOverrides, PONY_TRUSS, ponyTrussHeight, registerRailContacts } from '../web/src/november-bridges.ts';
import { AreaContacts } from '../web/src/world-contacts.ts';
import { pushOut } from '../web/src/parked.ts';
import { touchesPlayer } from '../web/src/road-scene-rules.ts';
import { Vehicle } from '../web/src/vehicle.ts';
import { Towing } from '../web/src/towing.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { SXS_CABIN_SPEC, SXS_CREW_SPEC, SXS_UTILITY_SPEC } from '../web/src/sxs-variants.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
import { WHARF_SOURCES } from '../web/src/wharf-source.ts';
import { areaPlaces, nearestPlacement, placesFor } from '../web/src/places.ts';
import { planRails, RAIL, railPoint } from '../web/src/guardrail-rules.ts';
import { railLand } from './guardrail-land.mjs';
import { Roads } from '../web/src/roads.ts';
import { drawnRoadBytes, paintSiteSurface } from '../web/src/terrain.ts';

const read = (dir, file) => JSON.parse(readFileSync(`data/baked/${dir}/${file}.json`, 'utf8'));
const byte = (sample, flags) => {
  const bytes = new Uint8ClampedArray([128, 52, flags, 0]);
  paintSiteSurface(bytes, 0, sample, 128, .1, .05);
  return bytes;
};

// The bridge paint mask and pavement flags must be independent on the same tile.
const deckRoad = new Uint8Array([128, 52, 68, 0, 128, 52, 65, 0, 128, 52, 33, 0]);
const paintMask = new Uint8Array([0, 0, 1]);
assert.deepEqual([...drawnRoadBytes(deckRoad, paintMask)], [128, 52, 3, 0, 128, 52, 65, 0, 128, 52, 32, 0]);
assert.deepEqual([...deckRoad], [128, 52, 68, 0, 128, 52, 65, 0, 128, 52, 33, 0], 'CPU road flags stay intact');

// Boot-time driveways must keep the surveyed span inventory from the installed network.
const launch = readFileSync('web/src/main.ts', 'utf8').match(/^const roads = new Roads\((.*), manifest\.village, terrain(?:, bridgeDecks)?\);$/m);
assert.ok(launch, 'road network startup expression');
const supplied = { roads: [{ id: 1 }], bridgeSpans: [{ id: 2 }] };
const driveways = { added: [{ id: 3 }] };
// roadLines is main.ts's road list after the Little Mabou marsh rail mapping (#96); here it is the supplied roads.
const combined = new Function('roadData', 'novemberRoads', 'roadLines', 'return (' + launch[1] + ')')(supplied, driveways, supplied.roads);
assert.equal(combined.bridgeSpans, supplied.bridgeSpans, 'surveyed spans survive the driveway additions');
assert.deepEqual(combined.roads.map(road => road.id), [1, 3]);

for (const area of ['mabou', 'porthood']) {
  const dir = area === 'mabou' ? 'terrain' : 'areas/porthood';
  const { village, mid } = read(dir, 'manifest'), data = read(dir, 'roads');
  const [east, north] = village, world = ([e,n]) => [e-east,north-n];
  const details = new NovemberRoadDetails(data.roads, area, village, -.2, 1.5);
  const roads = new Roads(data, village, {});
  assert.equal(details.bars.length, 2, `${area} displays both Highway 19 stop lines`);
  for (const [i, name] of ['Hunters Road', 'New Rocky Ridge Road'].entries()) {
    const road = data.roads.find(r => r.name === name && r.kind === 3 && details.sites.some(s => s.surface(...world(r.pts[1]))?.paveGravel));
    assert.ok(road, name);
    const site = details.sites.find(s => s.surface(...world(road.pts[1]))?.paveGravel);
    const apron = site.surface(...world(road.pts[1]));
    assert.deepEqual([...byte(apron, 3)], [128,52,2,0], 'only surface kind changes');
    assert.deepEqual([...byte(apron, 1)], [128,52,1,0], 'highway paint remains');
    assert.deepEqual([...byte(apron, 35)], [128,52,35,0], 'washboard stays washboard');
    assert.equal(site.surface(...world(road.pts[5])), null, 'no asphalt 20 m from the junction');
    for (const [x,z] of details.bars[i].points) {
      assert.ok(site.surface(x,z)?.paveGravel, 'stop line on its own apron');
      const hit = roads.nearest(x,z,4,r => r.id === road.id);
      assert.ok(hit && (x-hit.x)*Math.cos(hit.heading)+(z-hit.z)*Math.sin(hit.heading) < 0, 'bar is on the incoming lane');
    }
  }

  if (area === 'mabou') {
    const [drive] = details.added, [site] = details.sites;
    assert.ok(!data.roads.some(r => r.id === drive.id), 'driveway id is free');
    assert.deepEqual([drive.name, drive.kind, drive.bridge], [null, 4, false]);
    const entry = roads.nearest(...world(drive.pts[0]), 2, r => r.name === 'Mabou Harbour Road');
    assert.ok(entry && entry.dist < .5, 'drive connects to Harbour Road');
    for (const p of drive.pts) {
      const sample = site.surface(...world(p));
      assert.equal(byte(sample, 0)[2], 68, 'the wheels read gravel on the drive');
      assert.equal(drawnRoadBytes(byte(sample, 0))[2], 3, 'the same field draws the gravel road material');
      assert.ok(details.excludesTree(...p), 'the bench and garage approach stay clear');
    }
    assert.equal(byte(site.surface(...world(drive.pts[0])), 2)[2], 2, 'the drive cannot paint over the public road');
    for (const p of [620298.22, 620456.84]) {
      assert.ok(data.roads.some(r => r.kind === 4 && r.pavement === 'gravel' && r.pts.some(q => q[0] === p)), 'the existing hillside drive and pad use graded gravel');
    }
  }

  const mapped = read(dir, 'buildings').buildings;
  for (const model of novemberFootprints[area]) {
    assert.ok(model.x > mid[0] && model.x < mid[2] && model.y > mid[1] && model.y < mid[3]);
    assert.ok(mapped.every(b => Math.hypot(b.x - model.x, b.y - model.y) >= 5), 'no duplicate of an existing building');
  }
  for (const low of [true, false]) {
    const models = new NovemberBuildings(area, mapped, village, 1.5, 0, low);
    assert.ok(models.drawing.pos.every(Number.isFinite));
    // Mabou: 20 village, valley and park solids, 2 for the farm house and the rest at the Finlay Point wharf.
    assert.equal(models.solids.length, area === 'mabou' ? 58 : 1);
    const batch = new Buildings([], village, 1.5, 0, {}, models.drawing);
    assert.equal(batch.triangles, models.drawing.triangles, 'built details use the existing building mesh');
    // The farm house (about 600) and the wharf with its breakwater stones (about 2,300) raised Mabou's envelope from 3,500.
    assert.ok(batch.triangles < (area === 'mabou' ? low ? 2800 : 5600 : 3500), `added details stay within a small triangle envelope: ${batch.triangles}`);
    for (const solid of models.solids) {
      const radius = Math.hypot(solid.half,solid.halfWidth);
      const hit = roads.nearest(solid.x,solid.z,radius+8,r => r.kind <= 3);
      assert.ok(!hit || hit.dist > radius+hit.road.halfWidth, 'new solids stay clear of through roads');
    }
  }

  if (area === 'mabou') {
    const exag = 2.5, house = mapped.find(b => b.id === 900007);
    const [cx, cz] = world([house.x, house.y]), axis = house.axisDeg * Math.PI / 180;
    const drawing = new NovemberBuildings(area, mapped, village, exag, 0, false).drawing;
    let foundationBottom = Infinity, porchBottom = Infinity;
    for (let i = 0; i < drawing.pos.length; i += 3) {
      const x = drawing.pos[i] - cx, y = drawing.pos[i+1], z = drawing.pos[i+2] - cz;
      const along = x*Math.sin(axis)-z*Math.cos(axis), across = x*Math.cos(axis)+z*Math.sin(axis);
      if (Math.abs(across-4.5) < .01 && Math.abs(along) < 6.51) foundationBottom = Math.min(foundationBottom,y);
      if (Math.abs(across+6.62) < .01 && Math.abs(along) < 2.61) porchBottom = Math.min(porchBottom,y);
    }
    // DTM at the harbour-side wall and the uphill bench, in unexaggerated metres.
    assert.ok(foundationBottom <= 62.73*exag, 'foundation reaches the downhill ground at maximum hill height');
    assert.ok(porchBottom <= 64.44*exag, 'porch apron reaches the uphill bench at maximum hill height');

    // The farm house at the top of the lane off Rankinville Road. Its north end stands over a 1.7 m dip (66.29 m).
    const farm = novemberFootprints.mabou.find(b => b.id === 900024), spin = farm.axisDeg * Math.PI / 180;
    const [fx, fz] = world([farm.x, farm.y]);
    assert.ok(!mapped.some(b => b.id === farm.id), 'the farm house id is free');
    for (const hill of [1, 1.5, 3]) for (const low of [true, false]) {
      const { pos } = new NovemberBuildings(area, mapped, village, hill, 0, low).drawing;
      let north = Infinity, south = Infinity, ridge = -Infinity, garage = Infinity;
      for (let i = 0; i < pos.length; i += 3) {
        const dx = pos[i] - fx, dz = pos[i+2] - fz, u = dx*Math.sin(spin)-dz*Math.cos(spin), v = dx*Math.cos(spin)+dz*Math.sin(spin);
        if (Math.abs(u) > 9 || Math.abs(v) > 12) continue;
        ridge = Math.max(ridge, pos[i+1]);
        if (Math.abs(u - 7.3) < .01) north = Math.min(north, pos[i+1]);
        if (Math.abs(u + 7.3) < .01) south = Math.min(south, pos[i+1]);
        if (Math.abs(v + 10.5) < .01) garage = Math.min(garage, pos[i+1]);
      }
      for (const bottom of [north, south, garage]) assert.ok(bottom < 66.29*hill, `no gap under the farm house at hill height ${hill}`);
      assert.ok(Math.abs(ridge - farm.ground*hill - 7.5) < .01, 'the measured ridge height does not stretch with the hills');
    }

    // Farm gravel: the drive is a gravel track, the yard is yard gravel, and the lane keeps its own wheel tracks.
    const farmSites = details.sites.slice(3), lane = data.roads.find(r => Math.hypot(r.pts[0][0] - 626722.81, r.pts[0][1] - 5102889.13) < .5);
    assert.deepEqual([details.sites.length >= 6, lane?.kind], [true, 4], 'the farm lane is in the land');
    const [yard, farmDrive, bed] = farmSites;
    for (const p of FARM_DRIVE.slice(1)) assert.equal(byte(farmDrive.surface(...world(p)), 0)[2], 68, 'the wheels read gravel up to the garage');
    assert.equal(yard.surface(...world([626730, 5102757]))?.kind, 8, 'gravel between the barns');
    for (const p of lane.pts.filter(p => p[1] > 5102510 && p[1] < 5102880)) {
      const overlay = bed.surface(...world(p));
      assert.equal(overlay?.kind, 11, 'a continuous gravel bed');
      assert.deepEqual([...byte(overlay, 4)].slice(0, 3), [128, 52, 4], 'the bed is paint only');
    }
    assert.equal(bed.surface(...world(lane.pts[0])), null, 'no gravel over the public road');
    for (const p of [[626751, 5102860], [626727, 5102740], [626690, 5102666], [626684, 5102653], [626682, 5102649], [626680, 5102628], [626678, 5102601]]) assert.ok(details.excludesTree(...p), 'no trees along the service wires');
    for (const p of [[626670, 5102693], [626676, 5102682], [626640, 5102600]]) assert.ok(!details.excludesTree(...p), 'the real clump beside the lane stays');
    assert.equal(new NovemberRoadDetails(data.roads.filter(r => r !== lane), area, village, -.2, 1.5).sites.length, details.sites.length - 3, 'no farm gravel without the lane');

    const surveyed = railLand(), survey = (e, n) => surveyed.ground(...world([e, n]), true);
    // Finlay Point wharf: a level slab, open water in the basin, and a mapped road that keeps its surface.
    for (const hill of [1, 1.5, 3]) {
      const [base, lot] = finlayWharfSites(village, -.2, hill), slab = -.2 + 1.82*hill + .06;
      // Fine tiles draw a height every 2 m. Interpolate on that grid, as the mesh does.
      const vertex = (x, z) => { const h = base.height(x, z, survey(x + east, north - z)); return h > -.2 ? -.2 + (h + .2)*hill : h; };
      const meshHeight = (x, z) => {
        const a = Math.floor(x/2)*2, b = Math.floor(z/2)*2, u = (x-a)/2, v = (z-b)/2;
        return (1-v)*((1-u)*vertex(a, b) + u*vertex(a+2, b)) + v*((1-u)*vertex(a, b+2) + u*vertex(a+2, b+2));
      };
      for (let i = 1; i < WHARF_EDGE.length; i++) {
        const [a, b] = [WHARF_EDGE[i-1], WHARF_EDGE[i]], length = Math.hypot(b[0]-a[0], b[1]-a[1]), ux = (b[0]-a[0])/length, un = (b[1]-a[1])/length;
        const at = (along, right) => world([a[0]+ux*along+un*right, a[1]+un*along-ux*right]);
        for (let m = 1; m < length; m += 4) {
          for (const right of [-4, -2, 0, .5]) {
            const p = at(m, right);
            assert.ok(Math.abs(base.groundHeight(...p) - slab) < 1e-9, 'the wheels ride on the visible slab');
            assert.ok(-.2 + (base.height(...p, 1.62) + .2)*hill < slab, 'the land stays under the slab');
          }
          // Behind the slab, take the land as its drawn 2 m mesh, with the gravel strip on top of it.
          for (const right of [-4.3, -5, -5.7, -6.3]) {
            const p = at(m, right), top = Math.max(meshHeight(...p), base.groundHeight(...p) ?? -9);
            assert.ok(top > slab - .5*hill && top < slab + .3*hill, `no hole and no step behind the slab, ${right} m at ${m} m: ${(top-slab).toFixed(2)}`);
          }
          if (m > 4 && m < length - 4) assert.ok(meshHeight(...at(m, .65)) < slab - .5, 'no land through the timber face');
          assert.equal(base.groundHeight(...at(m, 1)), null, 'no floor beyond the face');
          assert.ok(Math.abs(base.height(...at(m, 1.2), 1.4) + .9) < 1e-9, 'the water starts at the face');
        }
      }
      for (const [e, n] of WHARF_LAMPS) assert.ok(Math.abs(base.groundHeight(...world([e, n])) - slab) < 1e-9, 'each lamp stands on the slab');
      // The ground past both end walls keeps its surveyed height.
      for (const p of [[618743.5, 5110074.5], [618858.5, 5110128]]) assert.ok(base.height(...world(p), 1.5) > 1.4, 'no notch past the end of the slab');
      assert.equal(base.height(...world([618770, 5110165]), 1.7), 1.7, 'the lot keeps its surveyed height');
      assert.equal(lot.surface(...world([618800, 5110146]))?.kind, 8);
      assert.equal(byte(lot.surface(...world([618872, 5110135])), 3)[2], 3, 'the road paint stays');
    }
    assert.ok(details.excludesTree(618845, 5110146) && !details.excludesTree(618780, 5110215), 'no trees under the wharf wires; the cliff top keeps its trees');
  }

  const want = area === 'mabou' ? [['coal-mines-valley', 55, 270], ['harbour-wharf-view', 922, 199]] : [['marble-hill-view', 56, 225]];
  const list = area === 'mabou' ? placesFor(village) : areaPlaces(area);
  for (const [id, roadId, bearing] of want) {
    const place = list.find(p => p.id === id);
    assert.ok(place?.spawn && place.kind === 'view', id);
    const hit = nearestPlacement(roads, place, village);
    assert.equal(hit?.road.id, roadId, `${id} jumps to its road`);
    assert.ok(hit.dist < .03 && Math.abs(hit.heading * 180 / Math.PI - bearing) < 1e-6);
  }
}
const portHoodBuildings = read('areas/porthood', 'buildings').buildings;
const art = littleMabouBuildingArt(portHoodBuildings);
const at = (list, x, y) => list.find(b => Math.hypot(b.x - x, b.y - y) < 2);
for (const [x, y] of [[615817.26, 5102552.32], [616081.34, 5102382.38]]) {
  const before = at(portHoodBuildings, x, y), after = at(art.buildings, x, y);
  assert.deepEqual(after, { ...before, kind: 'house' }, 'keep the surveyed envelope');
  assert.equal(art.styles[after.buildingId ?? after.id].wall, '#f4f1e9');
}
const shed = at(art.buildings, 615779, 5102552);
assert.equal(shed.kind, 'shed');
assert.equal(art.styles[shed.id].wall, '#a13832');
const mobile = at(art.buildings, 616081.34, 5102382.38), wing = at(art.buildings, 616086.6, 5102381.7);
assert.equal(art.styles[mobile.id].skirting, true);
assert.equal(wing.buildingId, mobile.id);
assert.ok(wing.ridge + wing.ground < mobile.ridge + mobile.ground);
assert.ok(!buildingSites(art.buildings).includes(wing), 'the addition is part of the same property');

const land = railLand(), road = land.roads.roads.find(r => r.id === 44);
const roadData = read('terrain', 'roads').roads;
const source = roadData.find(r => r.id === road.id), observed = littleMabouMarshRail(source);
assert.notEqual(source, observed, 'apply the observation without editing the input');
assert.equal(littleMabouMarshRail(observed), observed, 'keep an existing observed run');
for (const other of roadData.filter(r => r !== source)) assert.equal(littleMabouMarshRail(other), other);
const plan = () => planRails(road, land.ground, land.access, undefined, undefined, land.context);
const key = span => `${span.side}/${span.a.along}`;
const before = new Set(plan().map(key));
road.guardrailRuns = observed.guardrailRuns;
const added = plan().filter(span => !before.has(key(span)));
assert.ok(added.length > 60, 'the existing planner seats at least 114 m of new rail');
for (const {a, b, side} of added) {
  assert.equal(side, 1, 'the run stays on the south shoulder');
  assert.ok(!land.access(road, a));
  for (const p of [a, b]) assert.ok(land.ground(p.x, p.z) > 0);
  assert.ok(railPoint(road, a.along).x + land.village[0] >= 622263, 'the rail starts clear of the bridge');
  assert.ok(railPoint(road, b.along).x + land.village[0] <= 622400, 'the rail stays in the observed stretch');
}
// Baxters Cove Road (Judique pack, 21 Nov dash cam).
{
  const dir = 'areas/judique', { village } = read(dir, 'manifest'), data = read(dir, 'roads');
  const [east, north] = village, world = ([e, n]) => [e - east, north - n];
  const details = new NovemberRoadDetails(data.roads, 'judique', village, -.2, 1.5);
  assert.deepEqual([details.bars.length, details.added.length, details.sites.length], [1, 0, 8], 'harbour, lane, basin, two inland turns and both pull-offs');
  const [lot, lane, gravel, basin, triangle, mouth, turn, parking] = details.sites;
  const flyer = data.roads.find(r => r.id === 998), northRoad = data.roads.find(r => r.id === 39);
  // The two arms straddle the edge. The straight line used for paint follows
  // the installed road to within a hand's breadth for the entire pull-off.
  let spans = 0;
  for (const pt of northRoad.pts) {
    const [x,z] = world(pt);
    if (z <= -2353 || z >= -2267 || Math.abs(x - 431) > 30) continue;
    assert.ok(Math.abs((431.44 - x - .3476 * (z + 2310)) * .9445) < .1);
    spans++;
  }
  assert.ok(spans > 20);
  for (const [x,z] of [[418.5, -2282.8], [438.4, -2339.5]]) {
    const edge = parking.surface(x,z);
    assert.ok(edge?.kind === 1 && edge.plainPaint && edge.signedDist < 0 && edge.dist < edge.half);
  }
  for (const p of [[552,3705], [539,3718], [543,3741], [549,3755], [557,3761], [569,3761]]) {
    const [x,z]=world([617000+p[0],5080000+p[1]]), s=parking.surface(x,z);
    assert.ok(s?.gravelDrive && s.dist < s.half && s.replaceRoad, 'gravel under the turn at '+p);
    assert.equal(parking.height(x,z,3.1),3.1);
  }
  for (const p of [[555,3731], [565,3732], [533.34,3748.33], [522.38,3729.83], [537.1,3693.15]]) {
    assert.equal(parking.surface(...world([617000+p[0],5080000+p[1]])), null, 'keep island and trail clear at '+p);
  }
  for(const p of [...northRoad.pts,...flyer.pts]) {
    if(Math.hypot(p[0]-617566,p[1]-5083732)<100) assert.equal(parking.surface(...world(p)),null);
  }
  for(const change of [{name:null},{id:997},{kind:3},{pts:flyer.pts.slice(1)}]){
    const stale=new NovemberRoadDetails([northRoad,{...flyer,...change}],'judique',village, -.2, 1.5);
    assert.equal(stale.sites.length,2,'do not extend the pull-off over a changed trail');
  }
  const shift={...northRoad,pts:northRoad.pts.map(([x,y])=>[x+2,y])};
  assert.equal(new NovemberRoadDetails([shift,flyer],'judique',village, -.2, 1.5).sites.length,2);
  const chisholm = data.roads.find(r => r.id === 14), mill = data.roads.find(r => r.id === 197);
  const trunk = data.roads.find(r => r.id === 40);
  for (const [site, main, spur, extra, outside] of [
    [triangle, trunk, chisholm, [[618090,5074139],[618102,5074149]], [[618071.3,5074125.4],[618110.8,5074154.8],[618106.7,5074153.8]]],
    [mouth, chisholm, mill, [[618522,5074223],[618534,5074233]], [[618512,5074225],[618545,5074244]]],
  ]) {
    assert.ok(site.roadPaint && site.roadField === false);
    for (const pt of extra) {
      const sample = site.surface(...world(pt));
      assert.ok(sample?.replaceRoad && sample.dist < sample.half, 'surface reaches the surveyed entrance');
      assert.deepEqual([sample.kind, sample.half], [spur.kind, spur.halfWidth]);
      assert.equal(site.height(...world(pt), 17.25), 17.25);
    }
    for (const pt of outside) {
      const sample = site.surface(...world(pt));
      assert.ok(!sample || sample.dist > sample.half, 'keep the verges outside the apron');
    }
    for (const pt of main.pts) assert.equal(site.surface(...world(pt)), null, 'do not narrow the through lane');
    for (const change of [{name: null}, {id: 800}, {bridge: true}, {pts: spur.pts.slice(1)}]) {
      const stale = new NovemberRoadDetails([main, {...spur, ...change}], 'judique', village, -.2, 1.5);
      assert.deepEqual([stale.sites.length, stale.bars.length], [2,0]);
    }
    const shifted = main.pts.map(([e,n]) => [e + 150, n + 100]);
    assert.equal(new NovemberRoadDetails([{...main,pts:shifted},spur], 'judique', village, -.2, 1.5).sites.length, 2);
  }
  for (const p of [[618106,5074148], [618095,5074140], [618090,5074135]]) {
    assert.ok(details.excludesTree(...p), 'no trunk or crown in the exit triangle');
    assert.ok(!new NovemberRoadDetails([trunk], 'judique', village, -.2, 1.5).excludesTree(...p), 'leave trees on a changed survey');
  }
  for (const p of [[618086,5074132], [618115,5074155], [618526,5074235]]) {
    assert.ok(!details.excludesTree(...p), 'keep the trees beyond the corner');
  }
  const bar = details.bars[0].points;
  assert.equal(bar.length, 22);
  for (const pt of bar) {
    const sample = triangle.surface(...pt);
    assert.ok(sample && sample.dist < sample.half, 'bar stays on the flared pavement');
  }
  assert.ok(Math.abs(Math.hypot(bar[20][0]-bar[0][0], bar[20][1]-bar[0][1])-12.3) < .05);
  const loop = data.roads.find(r => r.id === 814), entrance = data.roads.find(r => r.id === 815);
  assert.ok(turn.roadPaint && turn.roadField === false);
  for (const p of [...loop.pts, [618066, 5071666], [618098, 5071655], [618070, 5071675]]) {
    const [x, z] = world(p), sample = turn.surface(x, z);
    assert.equal(turn.height(x, z, 26.5), 26.5);
    assert.ok(sample?.gravelDrive && sample.dist < sample.half, 'packed gravel through both arms and across the apron');
  }
  for (const p of [[618078, 5071660], [618070.4, 5071638.5], [618052, 5071665], entrance.pts[0]]) {
    assert.equal(turn.surface(...world(p)), null, 'grass island, shelter, boundary and highway remain clear');
  }
  const highway = data.roads.find(r => r.id === 40);
  const shoulder = turn.surface(...world([618112.09, 5071658.28]));
  assert.ok(shoulder?.replaceRoad && shoulder.gravelDrive && shoulder.dist < shoulder.half);
  for (const [x, y] of highway.pts) {
    for (const offset of [-3.55, -1.75, 0, 1.75, 3.55]) {
      assert.equal(turn.surface(...world([x + offset * .92, y + offset * .39])), null, 'leave both through lanes clear');
    }
  }
  for (const pair of [[loop], [entrance], [loop, {...entrance, bridge: true}], [{...loop, pts: loop.pts.slice(2)}, entrance]]) {
    assert.equal(new NovemberRoadDetails([...pair, highway], 'judique', village, -.2, 1.5).sites.length, 2);
  }
  const drive = data.roads.find(r => r.name === "D.R.'s Lane");
  assert.ok(gravel.visualGravel && gravel.roadPaint && gravel.roadField === false);
  for (const p of drive.pts.slice(2, -2)) {
    const [x, z] = world(p);
    assert.equal(gravel.height(x, z, 17.25), 17.25);
    const sample = gravel.surface(x, z);
    assert.equal(sample?.kind, 11);
    const painted = new Uint8ClampedArray([119, 30, 4, 0]);
    paintSiteSurface(painted, 0, sample, 128, .1, .05);
    assert.deepEqual([...painted.slice(0, 3)], [119, 30, 4], 'track width, distance and handling stay intact');
    assert.ok(painted[3] >= 190, 'gravel covers the centre between the ruts');
  }
  for (const p of [drive.pts[0], [617696, 5081420], [617765.5, 5081389.08]]) {
    assert.equal(gravel.surface(...world(p)), null, 'no spill onto River Denys Road, the field or the yard');
  }
  for (const change of [{name: null}, {bridge: true}, {kind: 3}, {pts: drive.pts.slice().reverse()}]) {
    const other = new NovemberRoadDetails([{...drive, ...change}], 'judique', village, -.2, 1.5);
    assert.equal(other.sites.length, 2, 'skip a changed survey');
  }
  for (const p of [[616250, 5079340], [616245, 5079390], [616222, 5079422], [616260, 5079325]]) {
    assert.equal(lot.surface(...world(p))?.kind, 8, `yard gravel at ${p}`);
  }
  assert.equal(lot.surface(...world([616237, 5079352])), null, 'the slipway keeps its own surface');
  assert.equal(basin.maxTexel, undefined, 'the basin has the same height at every level');
  assert.ok(basin.preserveRoads && basin.roadField === false);
  for (const p of [[616212,5079380], [616190,5079367], [616233,5079358], [616206,5079332]]) {
    const [x,z] = world(p);
    assert.ok(basin.height(x,z,0.8) < -0.2, 'water reaches the slipway and both sides of the pier');
    assert.equal(basin.height(x,z,-2), -2, 'leave deeper soundings intact');
    assert.equal(basin.surface(x,z), null);
  }
  const cove = data.roads.find(r => r.name === 'Baxters Cove Road');
  for (const r of [cove, data.roads.find(r => r.id === 136)]) {
    for (const p of r.pts) assert.equal(basin.height(...world(p), 0.55), 0.55, 'keep road and track heights');
  }
  assert.equal(new NovemberRoadDetails([{...cove, pts:cove.pts.slice().reverse()}], 'judique', village, -.2, 1.5).sites.length, 2);
  for (const source of WHARF_SOURCES.filter(s => s.area === 'judique')) {
    for (const [i, [ae, an]] of source.outline.entries()) {
      const [be, bn] = source.outline[(i + 1) % source.outline.length], steps = Math.max(1, Math.ceil(Math.hypot(be - ae, bn - an) / .5));
      for (let j = 0; j <= steps; j++) {
        const p = [ae + (be - ae) * j / steps, an + (bn - an) * j / steps];
        assert.equal(lot.surface(...world(p)), null, `the lot stays off the wharf edge at ${p}`);
        // Every fine mesh vertex supporting the deck must keep its surveyed height.
        for (const dx of [-2, 0, 2]) for (const dz of [-2, 0, 2])
          assert.equal(basin.height(...world([p[0]+dx,p[1]+dz]),1.4),1.4,'wharf edge and supports stay dry');
      }
    }
  }
  const mapped = read(dir, 'buildings').buildings, copy = structuredClone(mapped);
  const art = baxtersCoveBuildingArt(mapped);
  assert.deepEqual(mapped, copy, 'the survey list is not edited');
  const at = (x, y) => art.buildings.find(b => Math.hypot(b.x - x, b.y - y) < 2);
  const long = at(616254.85, 5079386.99), gambrel = at(616282, 5079339), house = at(617083, 5079233.8);
  assert.deepEqual([long.kind, art.styles[long.id].wall, art.styles[long.id].barnDoors], ['barn', '#9a8559', 5]);
  assert.equal(art.styles[at(616233.9, 5079329.5).id].wall, '#e9e7df');
  assert.equal(art.styles[at(617039, 5079229.5).id].wall, '#8a7b68');
  assert.deepEqual([house.kind, house.eave, house.ridge], ['house', 5.3, 7.81]);
  assert.equal(art.styles[gambrel.id].roofShape, 'gambrel');
  assert.ok(mapped.every(b => Math.hypot(b.x - gambrel.x, b.y - gambrel.y) >= 5), 'the gambrel shed is new');
  for (const p of gambrel.footprint) assert.equal(lot.surface(...world(p)), null, 'grass round the gambrel shed');
  assert.equal(baxtersCoveBuildingArt(art.buildings).buildings.filter(b => b.id === gambrel.id).length, 1, 'added once');
  assert.ok(lane.surface(...world([616433, 5079150]))?.gravelDrive, 'the trailhead lane is gravel');
  const roads = new Roads(data, village, {});
  for (const run of TRAILHEAD_FENCE) for (const [e, n] of run) {
    assert.ok(!roads.nearest(...world([e, n]), 4, r => r.kind <= 3), 'fence posts stand off Baxters Cove Road');
    const trail = roads.nearest(...world([e, n]), 4, r => r.name === 'Judique Flyer Trail');
    assert.ok(!trail || trail.dist > trail.road.halfWidth + 1, 'fence posts stand off the trail');
  }
  for (const low of [true, false]) {
    const models = new NovemberBuildings('judique', mapped, village, 1.5, 0, low);
    assert.ok(models.drawing.pos.every(Number.isFinite));
    assert.equal(models.solids.length, 31 + 6 + 16 + 1, 'trailhead, six boats, pasture and storage container');
    const bin = models.solids.find(s => s.half === 6.1 && s.halfWidth === 1.23);
    assert.ok(bin && Math.hypot(bin.x + east - 617142.6, north - bin.z - 5081147.9) < .1);
    const truck = { x:bin.x, z:bin.z, heading:bin.heading, speed:0, vx:0, vz:0 };
    models.resolveSolids(truck);
    assert.ok(Math.hypot(truck.x - bin.x, truck.z - bin.z) > .1, 'storage container stops the truck');
    assert.ok(models.drawing.triangles < 1500, `Judique roadside triangles: ${models.drawing.triangles}`);
    const boats = models.solids.filter(s => s.half === 5.8 && s.halfWidth === 2.06);
    assert.equal(boats.filter(b=>b.x+east<616300).length, 5, 'five boats at the wharves');
    assert.equal(boats.length, 6);
    const stored=boats.find(b=>b.x+east>618500);
    assert.ok(stored && Math.abs(stored.heading-316*Math.PI/180)<.01);
    const barn=at(618496.5,5081331);
    // The workshop and boat do not overlap, even at the stern. Test separation along a hull axis.
    const normal=[Math.cos(stored.heading),-Math.sin(stored.heading)];
    const side=([e,n])=>(e-east-stored.x)*normal[0]+(n-north+stored.z)*normal[1];
    assert.ok(Math.max(...barn.footprint.map(side)) < -stored.halfWidth-.5, 'leave room beside the barn');
    for (const { x, z, heading, half, halfWidth } of boats) {
      const body = { x, z, heading, speed:0, vx:0, vz:0 };
      models.resolveSolids(body);
      assert.ok(Math.hypot(body.x-x,body.z-z) > .1, 'each hull stops a vehicle');
      for (const i of [-half, 0, half]) for (const j of [-halfWidth, 0, halfWidth]) {
        const u=x+i*Math.sin(heading)+j*Math.cos(heading), v=z-i*Math.cos(heading)+j*Math.sin(heading);
        const wet=basin.height(u,v,.8)<-.2;
        assert.equal(wet, x+east<616215, 'boat sits wholly inside the basin or wholly on shore');
        const close=roads.nearest(u,v,6);
        assert.ok(!close||close.dist>close.road.halfWidth+1, 'both ends clear every road and track');
      }
    }
    for (const solid of models.solids) {
      const radius = Math.hypot(solid.half, solid.halfWidth);
      const hit = roads.nearest(solid.x, solid.z, radius + 8, r => r.kind <= 3);
      assert.ok(!hit || hit.dist > radius + hit.road.halfWidth, 'Baxters Cove solids stay clear of the road');
    }
  }
  console.log('PASS Baxters Cove water, boats, harbour lot, sheds, trailhead, fences and gravel lane');
}
// Little Mabou Road grey steel pony-truss bridges (Mabou pack, ids 45 and 46).
{
  const mabouManifest = read('terrain', 'manifest'), mabouRoads = read('terrain', 'roads');
  // Verify the production modern-Mabou gate in mabouRoadOverrides and main.ts.
  const mainSource = readFileSync('web/src/main.ts', 'utf8');
  assert.match(mainSource, /const roadLines = mabouRoadOverrides\(roadData\.roads, ERA\.modern, AREA\.id\);/, 'main.ts uses mabouRoadOverrides production gate');
  const tagged = mabouRoadOverrides(mabouRoads.roads, true, 'mabou');
  assert.ok(tagged.find(r => r.id === 44)?.guardrailRuns?.some(run => run.side === 1), 'modern Mabou override retains Little Mabou marsh south-shoulder rail');
  assert.notEqual(tagged.find(r => r.id === 44)?.guardrailRuns, mabouRoads.roads.find(r => r.id === 44)?.guardrailRuns, 'modern Mabou override applies marsh rail onto road 44');
  assert.deepEqual(mabouRoadOverrides(mabouRoads.roads, false, 'mabou').filter(r => r.ponyTruss), [], '1884 Mabou gets no pony-truss override');
  assert.equal(mabouRoadOverrides(mabouRoads.roads, false, 'mabou').find(r => r.id === 44)?.guardrailRuns, mabouRoads.roads.find(r => r.id === 44)?.guardrailRuns, '1884 Mabou gets no marsh rail override');
  assert.deepEqual(mabouRoadOverrides(mabouRoads.roads, true, 'judique').filter(r => r.ponyTruss), [], 'non-Mabou area gets no pony-truss override');
  assert.equal(mabouRoadOverrides(mabouRoads.roads, true, 'judique').find(r => r.id === 44)?.guardrailRuns, mabouRoads.roads.find(r => r.id === 44)?.guardrailRuns, 'non-Mabou area gets no marsh rail override');
  const matched = tagged.filter(r => r.ponyTruss);
  assert.deepEqual(matched.map(r => r.id).sort((a, b) => a - b), [45, 46], 'only Little Mabou Road bridges 45 and 46 match');
  for (const r of matched) {
    const raw = mabouRoads.roads.find(x => x.id === r.id);
    assert.notEqual(r, raw, `bridge ${r.id} tagged without mutating source`);
    assert.equal(littleMabouPonyTruss(r), r, `bridge ${r.id} tag is idempotent`);
    assert.ok(littleMabouPonyTruss({ ...raw, pts: [...raw.pts].reverse() }).ponyTruss, `reversed span ${r.id} still matches`);
  }
  for (const other of mabouRoads.roads.filter(r => r.id !== 45 && r.id !== 46)) {
    assert.equal(littleMabouPonyTruss(other), other, `road ${other.id} stays unchanged`);
  }
  const makeRealTerrain = (exag, level = 8) => ({
    level, manifest: mabouManifest, dataRevision: 1, exag, seaLevel: -0.2, low: false,
    heightAt: (x, z) => { const h = land.ground(x, z, true); return h === null ? null : h > -0.2 ? -0.2 + (h + 0.2) * exag : h; },
    surfaceAt(x, z) { const s = land.sample(x, z, true); if (!s) return null; const g = s.height > -0.2 ? -0.2 + (s.height + 0.2) * exag : s.height; return { ground: g, level: Math.min(level, s.level), kind: 2, halfWidth: 3, roadDist: 0, canopy: s.canopy, washboard: false }; },
    withContactHeight: (_, read) => read(),
    withGroundContact: (_, read) => read(),
  });
  // Exact baseline deck-physics preservation: Roads.deckHeight() matches untagged ModernBridges byte-for-byte at 1.5x and 3.0x
  // across the full span and smooth approaches.
  for (const exag of [1.5, 3.0]) {
    const t = makeRealTerrain(exag, 8);
    const baselineNet = new Roads(mabouRoads, mabouManifest.village, t);
    const ponyNet = new Roads({ ...mabouRoads, roads: tagged }, mabouManifest.village, t);
    for (const id of [45, 46]) {
      const r = ponyNet.roads.find(x => x.id === id);
      const [ax, az] = r.pts[0], [bx, bz] = r.pts[r.pts.length - 1];
      const dx = bx - ax, dz = bz - az, span = Math.hypot(dx, dz), ux = dx / span, uz = dz / span;
      for (const s of [-16, -6, -3, -1, 0, span * 0.25, span * 0.5, span * 0.75, span, span + 1, span + 3, span + 6, span + 16]) {
        for (const offset of [-4.5, -3.4, -2.0, 0, 2.0, 3.4, 4.5]) {
          const x = ax + ux * s - uz * offset, z = az + uz * s + ux * offset;
          const got = ponyNet.deckHeight(x, z);
          const base = baselineNet.deckHeight(x, z);
          assert.ok(Object.is(got, base), `bridge ${id} exag=${exag} deckHeight preserves ModernBridges baseline at s=${s.toFixed(1)}, off=${offset} (${got} vs ${base})`);
        }
      }
    }
    for (const child of [...baselineNet.group.children]) child.geometry?.dispose();
    for (const child of [...ponyNet.group.children]) child.geometry?.dispose();
  }
  const realTerrain = makeRealTerrain(1.5, 8);
  const baselineNet = new Roads(mabouRoads, mabouManifest.village, realTerrain);
  const net = new Roads({ ...mabouRoads, roads: tagged }, mabouManifest.village, realTerrain);
  const rails = net.guardrails;
  assert.ok(rails, 'modern Mabou roads construct guardrails with pony-truss rail solids');
  assert.match(mainSource, /if \(roads\.guardrails\) registerRailContacts\(fleetContacts, soloContacts, roads\.guardrails,/, 'main.ts uses shared registerRailContacts');
  const rig = () => { const n = () => new THREE.Object3D(); return { root: n(), body: n(), steer: { fl: n(), fr: n() }, wheels: { fl: n(), fr: n(), rl: n(), rr: n() }, brakeLights: [] }; };
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  for (const id of [45, 46]) {
    const r = net.roads.find(x => x.id === id);
    const [ax, az] = r.pts[0], [bx, bz] = r.pts[r.pts.length - 1];
    const dx = bx - ax, dz = bz - az, span = Math.hypot(dx, dz), ux = dx / span, uz = dz / span;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, heading = Math.atan2(dx, -dz);
    const midY = net.deckHeight(mx, mz);
    assert.ok(Number.isFinite(midY), `bridge ${id} keeps finite deckHeight`);
    assert.ok(Number.isFinite(baselineNet.deckHeight(mx, mz)), `bridge ${id} baseline builds`);
    net.update(new THREE.Vector3(mx, 0, mz));
    const spanObj = net.modern.spans.find(s => s.members.has(id));
    const baseSpanObj = baselineNet.modern.spans.find(s => s.members.has(id));
    assert.ok(spanObj?.geometry, `bridge ${id} builds pony-truss geometry inside ModernBridges`);
    assert.ok(net.group.children.some(c => c.name === 'Modern bridge decks'), `bridge ${id} merges into single Modern bridge decks mesh`);
    const mesh = new THREE.Mesh(spanObj.geometry);
    mesh.updateMatrixWorld(true);
    const pos = spanObj.geometry.getAttribute('position'), col = spanObj.geometry.getAttribute('color');
    assert.ok(pos && col && pos.array.every(Number.isFinite), `bridge ${id} has finite vertex-coloured geometry`);
    assert.ok(pos.count <= baseSpanObj.geometry.getAttribute('position').count, `bridge ${id} pony truss uses no more triangles than generic ModernBridges span (${pos.count / 3} vs ${baseSpanObj.geometry.getAttribute('position').count / 3})`);
    let maxAboveDeck = -Infinity, maxHalf = 0, maxTrussHalf = 0;
    const y0 = net.bridgeElevation(id, 0), y1 = net.bridgeElevation(id, 1);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const along = (px - ax) * ux + (pz - az) * uz;
      const across = Math.abs(-(px - ax) * uz + (pz - az) * ux);
      if (along < -0.02 || along > span + 0.02) continue;
      const deckAt = y0 + (y1 - y0) * Math.max(0, Math.min(1, along / span));
      maxAboveDeck = Math.max(maxAboveDeck, py - deckAt);
      maxHalf = Math.max(maxHalf, across);
      if (py - deckAt > 0.05) maxTrussHalf = Math.max(maxTrussHalf, across);
    }
    assert.ok(maxAboveDeck >= 2.0 && maxAboveDeck <= 2.6, `bridge ${id} truss height matches pony-truss proportions (${maxAboveDeck.toFixed(2)} m)`);
    assert.ok(maxTrussHalf < r.halfWidth && maxTrussHalf >= PONY_TRUSS.half, `bridge ${id} steel pony truss stays narrow one-lane with no outer generic rails (${(maxTrussHalf * 2).toFixed(2)} m wide)`);
    assert.ok(maxHalf >= spanObj.width - 1e-3, `bridge ${id} deck covers full ModernBridges support width (${(maxHalf * 2).toFixed(2)} m)`);
    // Rendered deck (asphalt inside trusses + concrete outer shoulders) matches Roads.deckHeight() across the full ModernBridges width.
    const deckLimit = spanObj.width - 0.01;
    for (const s of [0.05, span * 0.25, span * 0.5, span * 0.75, span - 0.05]) {
      for (const offset of [-deckLimit, -3.0, -(PONY_TRUSS.clearHalf - 0.01), -1.0, 0, 1.0, PONY_TRUSS.clearHalf - 0.01, 3.0, deckLimit]) {
        const x = ax + ux * s - uz * offset, z = az + uz * s + ux * offset;
        const y = net.deckHeight(x, z);
        assert.ok(y !== null, `bridge ${id} supports deck at s=${s.toFixed(2)}, offset=${offset}`);
        ray.set(new THREE.Vector3(x, y + 0.5, z), down);
        const hits = ray.intersectObject(mesh);
        assert.ok(hits.some(h => Math.abs(h.point.y - y) < 0.005), `bridge ${id} deck mesh matches deckHeight at s=${s.toFixed(2)}, offset=${offset}`);
      }
    }
    for (let seg = 0; seg < r.pts.length - 1; seg++) {
      const [pa0, pa1] = r.pts[seg], [pb0, pb1] = r.pts[seg + 1];
      const sdx = pb0 - pa0, sdz = pb1 - pa1, slen = Math.hypot(sdx, sdz) || 1;
      const sux = sdx / slen, suz = sdz / slen;
      const sampleTs = seg === 0 ? [0.01, 0.5] : seg === r.pts.length - 2 ? [0.5, 0.99] : [0.5];
      for (const st of sampleTs) {
        const px = pa0 + sdx * st, pz = pa1 + sdz * st;
        for (const offset of [-deckLimit, -2.2, -2.085, 2.085, 2.2, deckLimit]) {
          const x = px - suz * offset, z = pz + sux * offset;
          const y = net.deckHeight(x, z);
          assert.ok(y !== null, `bridge ${id} seg ${seg} t=${st} supports polyline edge offset=${offset}`);
          ray.set(new THREE.Vector3(x, y + 0.5, z), down);
          const hits = ray.intersectObject(mesh);
          assert.ok(hits.some(h => Math.abs(h.point.y - y) < 0.005), `bridge ${id} seg ${seg} t=${st} polyline offset=${offset} hits continuous visible deck`);
        }
      }
    }
    // Verify inner steel rails are tied to every interior upright post AND both inclined end posts (no floating rail).
    const panels = Math.max(4, Math.round(span / PONY_TRUSS.targetPanel / 2) * 2);
    const panelLen = span / panels;
    const trussH = ponyTrussHeight(span);
    const endRailS = panelLen * ((PONY_TRUSS.railHeight - PONY_TRUSS.chordSize / 2) / (trussH - PONY_TRUSS.chordSize / 2));
    const gapMid = (PONY_TRUSS.railInner + 0.07 + PONY_TRUSS.half - PONY_TRUSS.postSize / 2) / 2;
    const endGapMid = (PONY_TRUSS.railInner + 0.07 + PONY_TRUSS.half - PONY_TRUSS.endPostSize / 2) / 2;
    for (const side of [-1, 1]) {
      for (let i = 1; i < panels; i++) {
        const s = i * panelLen, yRail = y0 + (y1 - y0) * (s / span) + PONY_TRUSS.railHeight;
        const bx = ax + ux * s - uz * side * gapMid, bz = az + uz * s + ux * side * gapMid;
        ray.set(new THREE.Vector3(bx, yRail + 0.25, bz), down);
        const hits = ray.intersectObject(mesh).filter(h => h.point.y >= yRail - 0.12 && h.point.y <= yRail + 0.12);
        assert.ok(hits.length > 0, `bridge ${id} side=${side} post ${i} has steel bracket tying inner rail to upright`);
      }
      for (const s of [endRailS, span - endRailS]) {
        const yRail = y0 + (y1 - y0) * (s / span) + PONY_TRUSS.railHeight;
        const bx = ax + ux * s - uz * side * endGapMid, bz = az + uz * s + ux * side * endGapMid;
        ray.set(new THREE.Vector3(bx, yRail + 0.25, bz), down);
        const hits = ray.intersectObject(mesh).filter(h => h.point.y >= yRail - 0.12 && h.point.y <= yRail + 0.12);
        assert.ok(hits.length > 0, `bridge ${id} side=${side} inclined end post at s=${s.toFixed(2)} has steel bracket tying inner rail`);
      }
    }
    // Drive a real car across each bridge on real baked terrain in BOTH directions with lateral offset ±0.35 m:
    // clear passes stay inside the 4.01 m narrow lane, reach the far bank, and match untagged baseline deck physics step-for-step.
    for (const dir of [1, -1]) {
      for (const lat of [0, -0.35, 0.35]) {
        const car = new Vehicle(rig(), realTerrain, net, -0.2, CAR_SPEC);
        const baseCar = new Vehicle(rig(), realTerrain, baselineNet, -0.2, CAR_SPEC);
        const startS = dir > 0 ? -6 : span + 6, endS = dir > 0 ? span + 5 : -5;
        const hdg = dir > 0 ? heading : heading + Math.PI;
        for (const v of [car, baseCar]) {
          v.place(ax + ux * startS - uz * lat, az + uz * startS + ux * lat, hdg);
          v.vx = ux * dir * 5; v.vz = uz * dir * 5; v.speed = 5;
        }
        let reachedFar = false;
        for (let step = 0; step < 1200; step++) {
          car.update(1 / 120, { throttle: 0.25, steer: 0, handbrake: false, touch: false });
          baseCar.update(1 / 120, { throttle: 0.25, steer: 0, handbrake: false, touch: false });
          assert.equal(car.x, baseCar.x, `bridge ${id} dir=${dir} lat=${lat} step=${step} x matches baseline`);
          assert.equal(car.y, baseCar.y, `bridge ${id} dir=${dir} lat=${lat} step=${step} y matches baseline`);
          assert.equal(car.z, baseCar.z, `bridge ${id} dir=${dir} lat=${lat} step=${step} z matches baseline`);
          assert.equal(car.airborne, baseCar.airborne, `bridge ${id} dir=${dir} lat=${lat} step=${step} airborne matches baseline`);
          const at = (car.x - ax) * ux + (car.z - az) * uz;
          if (dir > 0 ? at >= endS : at <= endS) { reachedFar = true; break; }
        }
        assert.equal(reachedFar, true, `bridge ${id} dir=${dir} lat=${lat} car reaches far bank`);
      }
    }
    // Off-height rail checks: probes below the span on terrain, with car top 2 cm below deckY on both slopes,
    // outside the inclined portals at 0.60 m above deck (clear of inner rail outer face 2.075 m and inclined truss),
    // 5 m above the deck, and 0.6 m before either inclined portal at 1.8 m above deck must not hit truss rail walls.
    const underGround = realTerrain.heightAt(mx, mz);
    const highEndS = y1 >= y0 ? span - 3.0 : 3.0;
    const highEndDeckY = y0 + (y1 - y0) * (highEndS / span);
    const footprintDrop = (Math.max(...CAR_SPEC.envelope.circles) + CAR_SPEC.envelope.radius) * Math.abs(y1 - y0) / span;
    const railOuter = PONY_TRUSS.railInner + 0.07;
    const railOuterClear = railOuter + CAR_SPEC.envelope.radius + 0.02;
    const railOuterHit = railOuter + CAR_SPEC.envelope.radius - 0.03;
    const trussInnerClear = PONY_TRUSS.clearHalf - CAR_SPEC.envelope.radius - 0.02;
    const trussInnerHit = PONY_TRUSS.clearHalf - CAR_SPEC.envelope.radius + 0.04;
    for (const [label, px, pz, probeY] of [
      ['below span', mx - uz * 1.4, mz + ux * 1.4, Math.min(underGround, midY - CAR_SPEC.height - 0.5)],
      ['top 1.5 cm below sloped deck footprint at midspan', mx - uz * 1.6, mz + ux * 1.6, midY - footprintDrop - CAR_SPEC.height - 0.015],
      ['top 1.5 cm below sloped deck footprint near higher end', ax + ux * highEndS - uz * 1.6, az + uz * highEndS + ux * 1.6, highEndDeckY - footprintDrop - CAR_SPEC.height - 0.015],
      ['outside start rail outer face (2 cm clear) at 0.60 m', ax - ux * 1.5 - uz * railOuterClear, az - uz * 1.5 + ux * railOuterClear, y0 + 0.60],
      ['outside end rail outer face (2 cm clear) at 0.60 m', bx + ux * 1.5 - uz * railOuterClear, bz + uz * 1.5 + ux * railOuterClear, y1 + 0.60],
      ['inside mid-span upper truss (2 cm clear) at 1.8 m', mx - uz * trussInnerClear, mz + ux * trussInnerClear, midY + 1.8],
      ['above truss', mx - uz * 1.4, mz + ux * 1.4, midY + 5],
      ['above start inclined portal', ax - ux * 0.6 - uz * 1.6, az - uz * 0.6 + ux * 1.6, y0 + 1.8],
      ['above end inclined portal', bx + ux * 0.6 - uz * 1.6, bz + uz * 0.6 + ux * 1.6, y1 + 1.8],
    ]) {
      const probe = {
        x: px, z: pz, y: probeY, heading,
        vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC,
      };
      const sx = probe.x, sz = probe.z, svx = probe.vx, svz = probe.vz;
      rails.block(probe, 1 / 120);
      rails.blockBridge(probe, 1 / 120);
      assert.equal(probe.x, sx, `bridge ${id} ${label} probe x is not pushed by truss rail`);
      assert.equal(probe.z, sz, `bridge ${id} ${label} probe z is not pushed by truss rail`);
      assert.equal(probe.vx, svx, `bridge ${id} ${label} probe vx is not cancelled by truss rail`);
      assert.equal(probe.vz, svz, `bridge ${id} ${label} probe vz is not cancelled by truss rail`);
    }
    // Paired positive probes on the colliding side of every vertical and lateral boundary.
    for (const [label, px, pz, probeY, minPush] of [
      ['top 2.5 cm above sloped deck footprint at midspan', mx - uz * 1.6, mz + ux * 1.6, midY - footprintDrop - CAR_SPEC.height + 0.025, 0.1],
      ['top 2.5 cm above sloped deck footprint near higher end', ax + ux * highEndS - uz * 1.6, az + uz * highEndS + ux * 1.6, highEndDeckY - footprintDrop - CAR_SPEC.height + 0.025, 0.1],
      ['start rail outer face (3 cm overlap) at 0.60 m', ax - ux * 1.5 - uz * railOuterHit, az - uz * 1.5 + ux * railOuterHit, y0 + 0.60, 0.01],
      ['end rail outer face (3 cm overlap) at 0.60 m', bx + ux * 1.5 - uz * railOuterHit, bz + uz * 1.5 + ux * railOuterHit, y1 + 0.60, 0.01],
      ['mid-span upper truss inner face (4 cm overlap) at 1.8 m', mx - uz * trussInnerHit, mz + ux * trussInnerHit, midY + 1.8, 0.02],
    ]) {
      const hitProbe = {
        x: px, z: pz, y: probeY, heading,
        vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC,
      };
      const sx = hitProbe.x, sz = hitProbe.z;
      rails.blockBridge(hitProbe, 1 / 120);
      const moved = Math.hypot(hitProbe.x - sx, hitProbe.z - sz);
      assert.ok(moved > minPush, `bridge ${id} ${label} collides with visible steel (${moved.toFixed(4)} m)`);
    }
    // Shared production registerRailContacts: test Towing.allowsPose, zero extra yaw on active vehicle, and live coupled trailer rail contact.
    for (const mode of ['solo', 'fleet']) {
      let active = null;
      const soloContacts = new AreaContacts(), fleetContacts = new AreaContacts();
      registerRailContacts(fleetContacts, soloContacts, rails, body => body === active, TRUCK_SPEC);
      const contacts = mode === 'solo' ? soloContacts : fleetContacts;
      const lowIsStart = y0 <= y1;
      const slopeS = lowIsStart ? 3.5 : span - 3.5;
      const slopeDeckY = y0 + (y1 - y0) * (slopeS / span);
      // At slopeDeckY + 0.78 (above inner rail at the lower end, still below inner rail at the higher end),
      // a car clear of the 2.08 m truss face (across = 2.08 - radius - 0.02) must NOT be pushed by the high end's inner rail.
      const slopeAcross = PONY_TRUSS.clearHalf - CAR_SPEC.envelope.radius - 0.02;
      for (const [label, px, pz, py] of [
        ['start portal 1.8 m', ax - ux * 0.6 - uz * 1.6, az - uz * 0.6 + ux * 1.6, y0 + 1.8],
        ['end portal 1.8 m', bx + ux * 0.6 - uz * 1.6, bz + uz * 0.6 + ux * 1.6, y1 + 1.8],
        ['low-end slope clear of upper truss', ax + ux * slopeS - uz * slopeAcross, az + uz * slopeS + ux * slopeAcross, slopeDeckY + 0.78],
      ]) {
        assert.equal(contacts.allows({ x: px, z: pz, y: py, heading, spec: CAR_SPEC }), true, `bridge ${id} ${mode} contacts allow ${label}`);
      }
      const truck = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
      active = truck;
      const glanceYaw = heading + 0.12;
      truck.placeAt(mx - uz * 0.78, mz + ux * 0.78, glanceYaw);
      truck.vx = Math.sin(glanceYaw) * 4; truck.vz = -Math.cos(glanceYaw) * 4; truck.speed = 4;
      truck.update(1 / 120, { throttle: 0, steer: 0, handbrake: false, touch: false });
      truck.x -= uz * 0.03; truck.z += ux * 0.03;
      const preX = truck.x, preZ = truck.z, preHeading = truck.heading;
      contacts.resolve(truck);
      const resolvedMove = Math.hypot(truck.x - preX, truck.z - preZ);
      const extraYaw = Math.abs(Math.atan2(Math.sin(truck.heading - preHeading), Math.cos(truck.heading - preHeading)));
      assert.ok(resolvedMove > 0.01, `bridge ${id} ${mode} active vehicle gets position correction from bridge rail (${resolvedMove.toFixed(4)} m)`);
      assert.equal(extraYaw, 0, `bridge ${id} ${mode} active vehicle gets zero extra rail steering after Vehicle.step()`);
      truck.placeAt(mx, mz, heading);
      const towing = new Towing(truck, realTerrain, net, true, false, { contacts }, true, true);
      assert.equal(towing.allowsPose({ x: mx, z: mz, heading, y: midY }), true, `bridge ${id} ${mode} Towing accepts centred truck+trailer`);
      for (const offset of [-0.72, 0.72, -1.1, 1.1]) {
        const off = { x: mx - uz * offset, z: mz + ux * offset, heading, y: midY };
        assert.equal(towing.allowsPose(off), false, `bridge ${id} ${mode} Towing rejects ${offset} m off-centre truck+trailer`);
      }
      // Live coupled trailer rail contact: place the whole rig inside [0, span] near the rail, then angle the trailer into the rail side.
      const rigS = span - 3.5;
      const rigX = ax + ux * rigS, rigZ = az + uz * rigS;
      truck.placeAt(rigX - uz * 0.55, rigZ + ux * 0.55, heading);
      assert.equal(towing.place(), true, `bridge ${id} ${mode} towing.place succeeds at clear 0.55 m offset`);
      const startTruckAlong = (truck.x - ax) * ux + (truck.z - az) * uz;
      const startTrailerAlong = (towing.x - ax) * ux + (towing.z - az) * uz;
      assert.ok(startTrailerAlong > 2 && startTruckAlong < span - 1, `bridge ${id} ${mode} whole rig sits inside [0, span]`);
      const preTruckLat = -(truck.x - ax) * uz + (truck.z - az) * ux;
      towing.heading = heading - 0.05;
      truck.vx = (ux * Math.cos(0.08) - uz * Math.sin(0.08)) * 4;
      truck.vz = (uz * Math.cos(0.08) + ux * Math.sin(0.08)) * 4;
      truck.speed = 4;
      const preImpactCount = towing.impacts;
      towing.step(1 / 120);
      const postTruckLat = -(truck.x - ax) * uz + (truck.z - az) * ux;
      assert.ok(towing.impacts > preImpactCount, `bridge ${id} ${mode} live trailer rail contact registers an impact`);
      assert.ok(postTruckLat < preTruckLat - 0.05, `bridge ${id} ${mode} live trailer rail contact pushes the coupled rig inward (${(preTruckLat - postTruckLat).toFixed(3)} m)`);
      for (const body of towing.bodies()) {
        const lat = Math.abs(-(body.x - ax) * uz + (body.z - az) * ux);
        assert.ok(lat + body.spec.envelope.radius <= PONY_TRUSS.railInner + 0.02, `bridge ${id} ${mode} contact step keeps body inside rail (${(lat + body.spec.envelope.radius).toFixed(3)})`);
      }
      for (let step = 0; step < 90; step++) {
        truck.update(1 / 120, { throttle: 0.4, steer: -0.15, handbrake: false, touch: false });
        towing.step(1 / 120);
        for (const body of towing.bodies()) {
          const lat = Math.abs(-(body.x - ax) * uz + (body.z - az) * ux);
          assert.ok(lat + body.spec.envelope.radius <= PONY_TRUSS.railInner + 0.02, `bridge ${id} ${mode} follow-up step ${step} keeps body inside rail`);
        }
      }
      const endTruckAlong = (truck.x - ax) * ux + (truck.z - az) * uz;
      const endTrailerAlong = (towing.x - ax) * ux + (towing.z - az) * uz;
      assert.ok(endTruckAlong > startTruckAlong + 0.3, `bridge ${id} ${mode} truck continues forward after rail contact (${(endTruckAlong - startTruckAlong).toFixed(3)} m)`);
      assert.ok(endTrailerAlong > startTrailerAlong + 0.3, `bridge ${id} ${mode} trailer continues forward after rail contact (${(endTrailerAlong - startTrailerAlong).toFixed(3)} m)`);
      // Full loaded-rig crossing from 6 m before Bridge 45 at both -0.55 m and +0.55 m offsets (65% throttle, 0 steer):
      // shallow rail scrapes preserve tangential forward speed and cross cleanly instead of stalling.
      if (id === 45 && mode === 'solo') {
        for (const latOff of [-0.55, 0.55]) {
          const rigTruck = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
          active = rigTruck;
          const rigTow = new Towing(rigTruck, realTerrain, net, true, false, { contacts }, true, true);
          rigTruck.place(ax - ux * 6 - uz * latOff, az - uz * 6 + ux * latOff, heading);
          assert.equal(rigTow.place(), true, `bridge 45 loaded rig places at 6 m approach lat=${latOff}`);
          let crossed = false;
          for (let step = 0; step < 120 * 16; step++) {
            rigTruck.update(1 / 120, { throttle: 0.65, steer: 0, handbrake: false, touch: false }, () => rigTow.step(1 / 120));
            const alongNow = (rigTruck.x - ax) * ux + (rigTruck.z - az) * uz;
            if (alongNow > span + 2) { crossed = true; break; }
          }
          const finalAlong = (rigTruck.x - ax) * ux + (rigTruck.z - az) * uz;
          assert.equal(crossed, true, `bridge 45 loaded rig crosses cleanly from lat=${latOff} without stalling (reached ${finalAlong.toFixed(2)} m)`);
        }
        active = truck;
      }
      // Ordinary non-bridge solids (and non-bridge contact providers even right beside a pony-truss bridge)
      // keep origin/main dead-stop behavior on shallow trailer hits.
      if (id === 45 && mode === 'solo') {
        const solidTruck = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
        const wall = { x: 1e6, z: 1e6, half: 30, halfWidth: 0.3, heading };
        const solidTow = new Towing(solidTruck, realTerrain, net, true, false, { solids: [wall] }, true, true);
        solidTruck.place(ax - ux * 40, az - uz * 40, heading);
        assert.equal(solidTow.place(), true, 'ordinary solid test places cleanly on Little Mabou Road');
        const tr = solidTow.bodies()[1];
        const bodyHalf = tr.spec.envelope.radius + Math.max(0, ...(tr.spec.envelope.circleSides ?? []));
        // Place the wall 2 cm overlapping the trailer's right edge, with shallow 8 m/s forward + 0.5 m/s into-wall graze velocity.
        const off = bodyHalf + wall.halfWidth - 0.02;
        wall.x = tr.x - uz * off; wall.z = tr.z + ux * off; wall.heading = tr.heading;
        solidTruck.vx = ux * 8 - uz * 0.5; solidTruck.vz = uz * 8 + ux * 0.5; solidTruck.speed = 8;
        solidTruck.x += solidTruck.vx / 120; solidTruck.z += solidTruck.vz / 120;
        solidTow.step(1 / 120);
        assert.ok(solidTow.impacts > 0, 'ordinary solid shallow trailer overlap registers an impact');
        assert.equal(solidTruck.speed, 0, 'ordinary solid shallow trailer overlap still stops the rig as on main');
        // Same shallow graze against a non-bridge contact provider right beside Bridge 45 still stops the rig dead.
        const nearTruck = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
        const nearWall = { x: 1e6, z: 1e6, half: 10, halfWidth: 0.3, heading };
        const nearContacts = new AreaContacts();
        nearContacts.add({ resolve: body => pushOut(body, [nearWall], true), allows: body => !touchesPlayer(nearWall, body, -1e-7, body.spec) });
        const nearSolo = new AreaContacts();
        registerRailContacts(nearContacts, nearSolo, rails, body => body === nearTruck, TRUCK_SPEC);
        const nearTow = new Towing(nearTruck, realTerrain, net, true, false, { contacts: nearContacts }, true, true);
        nearTruck.place(ax - ux * 2, az - uz * 2, heading);
        assert.equal(nearTow.place(), true, 'near-bridge non-bridge contact test places cleanly');
        const ntr = nearTow.bodies()[1];
        nearWall.x = ntr.x - uz * off; nearWall.z = ntr.z + ux * off; nearWall.heading = ntr.heading;
        nearTruck.vx = ux * 8 - uz * 0.5; nearTruck.vz = uz * 8 + ux * 0.5; nearTruck.speed = 8;
        nearTruck.x += nearTruck.vx / 120; nearTruck.z += nearTruck.vz / 120;
        nearTow.step(1 / 120);
        assert.ok(nearTow.impacts > 0, 'near-bridge non-bridge contact registers an impact');
        assert.equal(nearTruck.speed, 0, 'near-bridge non-bridge contact still stops the rig as on main');
        // Mixed pony-truss + cancelling yard/solid corrections (zero solid onSolidImpact: into > 0) must NOT receive the pony-truss slide.
        const mixTruck = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
        const mixContacts = new AreaContacts(), mixSolo = new AreaContacts();
        let yardNudge = 0, yardFired = false, yardDeltaX = 0, yardDeltaZ = 0, bridgeDx = 0, bridgeDz = 0, exactWallX = NaN, exactWallZ = NaN, afterBridgeX0 = 0, afterBridgeZ0 = 0, liveOldX = 0, liveOldZ = 0, oldCaptured = false;
        mixContacts.add({ resolve: b => { if (yardNudge && !oldCaptured) { oldCaptured = true; liveOldX = b.x; liveOldZ = b.z; } }, allows: () => true });
        registerRailContacts(mixContacts, mixSolo, rails, body => body === mixTruck, TRUCK_SPEC);
        const mixWall = { x: 1e6, z: 1e6, half: 30, halfWidth: 0.3, heading: 0 };
        const mixYard = {
          resolveTowBody: b => {
            if (!yardNudge || yardFired) return;
            yardFired = true;
            const bx0 = b.x, bz0 = b.z;
            afterBridgeX0 = bx0; afterBridgeZ0 = bz0;
            bridgeDx = bx0 - liveOldX; bridgeDz = bz0 - liveOldZ;
            const env = b.spec.envelope, sinB = Math.sin(b.heading), cosB = Math.cos(b.heading);
            let minX = Infinity;
            for (let ci = 0; ci < env.circles.length; ci++) {
              minX = Math.min(minX, sinB * env.circles[ci] + cosB * (env.circleSides?.[ci] ?? 0) - env.radius);
            }
            // Place wall flush on -x of post-bridge pose (moving in +x so pushOut normal is +x, into > 0, zero onSolidImpact):
            // yard shifts -0.0625 on X, then pushOut(solids) pushes +0.0625 back to bit-exact (bx0, bz0).
            mixWall.x = bx0 + minX - mixWall.halfWidth; mixWall.z = bz0;
            b.x -= yardNudge;
            yardDeltaX = b.x - bx0; yardDeltaZ = b.z - bz0;
            for (let iter = 0; iter < 4; iter++) {
              const probe = { x: b.x, z: b.z, heading: b.heading, vx: b.vx, vz: b.vz, speed: b.speed, spec: b.spec };
              pushOut(probe, [mixWall], true);
              exactWallX = probe.x; exactWallZ = probe.z;
              if (probe.x === bx0 && probe.z === bz0) break;
              mixWall.x += bx0 - probe.x;
            }
          },
          resolveSolids: () => {},
          allowsBody: () => true,
        };
        const mixTow = new Towing(mixTruck, realTerrain, net, true, false, { contacts: mixContacts, yard: mixYard, solids: [mixWall] }, true, true);
        mixTruck.placeAt(ax + ux * (span * 0.5), az + uz * (span * 0.5), heading);
        assert.equal(mixTow.place(), true, 'mixed cancelling contact rig places on Bridge 45');
        mixTruck.x = ax + ux * (span * 0.5) - uz * 0.55; mixTruck.z = az + uz * (span * 0.5) + ux * 0.55;
        const mhMix = mixTow.hitch(); mixTow.hx = mhMix.x; mixTow.hz = mhMix.z; mixTow.hitchY = mhMix.y;
        mixTow.heading = heading - 0.05;
        mixTow.solveCoupler(); mixTow.attitude(false, 1 / 120);
        mixTruck.vx = ux * 8 - uz * 0.4; mixTruck.vz = uz * 8 + ux * 0.4; mixTruck.speed = 8;
        assert.ok(mixTruck.vx > 1, 'mixed cancelling rig moves in +x so -x wall emits zero onSolidImpact');
        const preMixTruckX = mixTruck.x, preMixTruckZ = mixTruck.z;
        yardNudge = 0.0625;
        mixTow.step(1 / 120);
        assert.equal(yardFired, true, 'mixed cancelling test ran yard correction');
        assert.equal(yardDeltaX, -0.0625, 'yard moved live trailer by -0.0625 m on X');
        assert.equal(yardDeltaZ, 0, 'yard moved live trailer by 0 m on Z');
        assert.equal(exactWallX, afterBridgeX0, 'solid push cancels yard X move to bit-exact post-bridge X');
        assert.equal(exactWallZ, afterBridgeZ0, 'solid push keeps bit-exact post-bridge Z');
        assert.ok(Math.hypot(bridgeDx, bridgeDz) > 1e-4, 'mixed cancelling test hit pony-truss rail');
        assert.equal(mixTruck.x, preMixTruckX + bridgeDx, 'live rig net X equals exact bridge-only displacement');
        assert.equal(mixTruck.z, preMixTruckZ + bridgeDz, 'live rig net Z equals exact bridge-only displacement');
        assert.equal(mixTruck.speed, 0, 'mixed pony-truss + cancelling yard/solid corrections still stop the rig as on main');
        // Mixed pony-truss + callback-only AreaContacts site (smaller impact, zero position/velocity change) still stops the rig.
        {
          const cbTruck = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
          const cbContacts = new AreaContacts(), cbSolo = new AreaContacts();
          let cbActive = false;
          registerRailContacts(cbContacts, cbSolo, rails, body => body === cbTruck, TRUCK_SPEC);
          cbContacts.add({ resolve: b => { if (cbActive) b.onSolidImpact?.(0.05); }, allows: () => true });
          const cbTow = new Towing(cbTruck, realTerrain, net, true, false, { contacts: cbContacts }, true, true);
          cbTruck.placeAt(ax + ux * (span * 0.5), az + uz * (span * 0.5), heading);
          assert.equal(cbTow.place(), true, 'callback-only AreaContacts site rig places on Bridge 45');
          cbTruck.x = ax + ux * (span * 0.5) - uz * 0.55; cbTruck.z = az + uz * (span * 0.5) + ux * 0.55;
          const mhCb = cbTow.hitch(); cbTow.hx = mhCb.x; cbTow.hz = mhCb.z; cbTow.hitchY = mhCb.y;
          cbTow.heading = heading - 0.05; cbTow.solveCoupler(); cbTow.attitude(false, 1 / 120);
          cbTruck.vx = ux * 8 - uz * 0.4; cbTruck.vz = uz * 8 + ux * 0.4; cbTruck.speed = 8;
          cbActive = true;
          cbTow.step(1 / 120);
          assert.equal(cbTruck.speed, 0, 'mixed pony-truss + callback-only AreaContacts site impact still stops the rig');
        }
        // Mixed pony-truss + prop knockdown (props.hitCar factor < 1) still stops the rig as on main.
        {
          const propTruck = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
          const propContacts = new AreaContacts(), propSolo = new AreaContacts();
          registerRailContacts(propContacts, propSolo, rails, body => body === propTruck, TRUCK_SPEC);
          let propFactor = 1;
          const propTow = new Towing(propTruck, realTerrain, net, true, false, { contacts: propContacts, props: { hitCar: () => propFactor } }, true, true);
          propTruck.placeAt(ax + ux * (span * 0.5), az + uz * (span * 0.5), heading);
          assert.equal(propTow.place(), true, 'prop knockdown mixed rig places on Bridge 45');
          propTruck.x = ax + ux * (span * 0.5) - uz * 0.55; propTruck.z = az + uz * (span * 0.5) + ux * 0.55;
          const mhProp = propTow.hitch(); propTow.hx = mhProp.x; propTow.hz = mhProp.z; propTow.hitchY = mhProp.y;
          propTow.heading = heading - 0.05; propTow.solveCoupler(); propTow.attitude(false, 1 / 120);
          propTruck.vx = ux * 8 - uz * 0.4; propTruck.vz = uz * 8 + ux * 0.4; propTruck.speed = 8;
          propFactor = 0.91;
          propTow.step(1 / 120);
          assert.equal(propTruck.speed, 0, 'mixed pony-truss + prop knockdown (0.91 factor) still stops the rig as on main');
        }
        // Mixed pony-truss + 1 mm-margin ordinary road-rail hit (zero displacement, onSolidImpact > 0) still stops the rig.
        {
          const marginNet = new Roads({ roads: tagged }, mabouManifest.village, realTerrain);
          const marginRails = marginNet.guardrails;
          const marginTruck = new Vehicle(rig(), realTerrain, marginNet, -0.2, TRUCK_SPEC);
          const marginContacts = new AreaContacts(), marginSolo = new AreaContacts();
          registerRailContacts(marginContacts, marginSolo, marginRails, body => body === marginTruck, TRUCK_SPEC);
          const marginTow = new Towing(marginTruck, realTerrain, marginNet, true, false, { contacts: marginContacts }, true, true);
          marginTruck.placeAt(ax + ux * (span * 0.5), az + uz * (span * 0.5), heading);
          assert.equal(marginTow.place(), true, '1 mm margin mixed-rail test rig places on Bridge 45');
          marginTruck.x = ax + ux * (span * 0.5) - uz * 0.55; marginTruck.z = az + uz * (span * 0.5) + ux * 0.55;
          const hNow = marginTow.hitch(); marginTow.hx = hNow.x; marginTow.hz = hNow.z; marginTow.hitchY = hNow.y;
          marginTow.heading = heading - 0.05;
          marginTow.solveCoupler(); marginTow.attitude(false, 1 / 120);
          marginTruck.vx = ux * 8 - uz * 0.4; marginTruck.vz = uz * 8 + ux * 0.4; marginTruck.speed = 8;
          const mtr0 = marginTow.bodies()[1];
          // Place a synthetic road-rail solid exactly 0.5 mm outside the trailer's rear circle on the right side
          // (inside pushOut's 1 mm rail margin: 0 displacement, nonzero impact, well clear of the truck).
          const env0 = mtr0.spec.envelope, fSin = Math.sin(mtr0.heading), fCos = Math.cos(mtr0.heading);
          const rearOff = Math.min(...env0.circles);
          const rcx = mtr0.x + fSin * rearOff, rcz = mtr0.z - fCos * rearOff;
          const marginSolid = { x: rcx - uz * (env0.radius + 0.1 + 0.0005), z: rcz + ux * (env0.radius + 0.1 + 0.0005), half: 0.2, halfWidth: 0.1, heading };
          // Verify this solid triggers impact with ZERO displacement under pushOut(body, [marginSolid], false, 0).
          const checkMargin = { x: mtr0.x, z: mtr0.z, heading: mtr0.heading, vx: marginTruck.vx, vz: marginTruck.vz, speed: 8, spec: mtr0.spec };
          const marginHit = pushOut(checkMargin, [marginSolid], false, 0);
          assert.ok(marginHit > 0.2, `1 mm-margin synthetic road rail produces nonzero impact (${marginHit.toFixed(3)} m/s)`);
          assert.equal(checkMargin.x, mtr0.x, '1 mm-margin road rail produces zero X displacement');
          assert.equal(checkMargin.z, mtr0.z, '1 mm-margin road rail produces zero Z displacement');
          const cellX = Math.floor(mtr0.x / RAIL.chunk), cellZ = Math.floor(mtr0.z / RAIL.chunk);
          const cellKeyNum = (cellX + 16384) * 32768 + cellZ + 16384;
          const cellList = marginRails.cells.get(cellKeyNum) ?? [];
          cellList.push({ solids: [marginSolid] });
          marginRails.cells.set(cellKeyNum, cellList);
          marginTow.step(1 / 120);
          assert.equal(marginTruck.speed, 0, 'mixed pony-truss + 1 mm-margin zero-displacement road-rail hit still stops the rig');
          for (const child of [...marginNet.group.children]) child.geometry?.dispose();
        }
        // Mixed pony-truss + smaller-than-max later onSolidImpact (zero displacement) still stops the rig.
        {
          const smallTruck = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
          const smallContacts = new AreaContacts(), smallSolo = new AreaContacts();
          registerRailContacts(smallContacts, smallSolo, rails, body => body === smallTruck, TRUCK_SPEC);
          let smallImpact = false;
          const smallYard = { resolveTowBody: b => { if (smallImpact) b.onSolidImpact?.(0.05); }, resolveSolids: () => {}, allowsBody: () => true };
          const smallTow = new Towing(smallTruck, realTerrain, net, true, false, { contacts: smallContacts, yard: smallYard }, true, true);
          smallTruck.placeAt(ax + ux * (span * 0.5), az + uz * (span * 0.5), heading);
          assert.equal(smallTow.place(), true, 'smaller-than-max impact test rig places on Bridge 45');
          smallTruck.x = ax + ux * (span * 0.5) - uz * 0.55; smallTruck.z = az + uz * (span * 0.5) + ux * 0.55;
          smallTow.x = smallTruck.x - ux * 5.2; smallTow.z = smallTruck.z - uz * 5.2; smallTow.heading = heading - 0.05;
          smallTruck.vx = ux * 8 - uz * 0.4; smallTruck.vz = uz * 8 + ux * 0.4; smallTruck.speed = 8;
          smallImpact = true;
          smallTow.step(1 / 120);
          assert.equal(smallTruck.speed, 0, 'mixed pony-truss + smaller-than-max later onSolidImpact still stops the rig');
        }
        // Mixed pony-truss + cancelling extra AreaContacts providers must also stop the rig.
        const mixTruck2 = new Vehicle(rig(), realTerrain, net, -0.2, TRUCK_SPEC);
        const mixContacts2 = new AreaContacts(), mixSolo2 = new AreaContacts();
        let siteNudge = 0;
        mixContacts2.add({ resolve: b => { b.x += siteNudge; }, allows: () => true });
        mixContacts2.add({ resolve: b => { b.x -= siteNudge; }, allows: () => true });
        registerRailContacts(mixContacts2, mixSolo2, rails, body => body === mixTruck2, TRUCK_SPEC);
        const mixTow2 = new Towing(mixTruck2, realTerrain, net, true, false, { contacts: mixContacts2 }, true, true);
        mixTruck2.placeAt(ax + ux * (span * 0.5), az + uz * (span * 0.5), heading);
        assert.equal(mixTow2.place(), true, 'mixed AreaContacts rig places on Bridge 45');
        mixTruck2.x = ax + ux * (span * 0.5) - uz * 0.55; mixTruck2.z = az + uz * (span * 0.5) + ux * 0.55;
        mixTow2.x = mixTruck2.x - ux * 5.2; mixTow2.z = mixTruck2.z - uz * 5.2; mixTow2.heading = heading - 0.05;
        mixTruck2.vx = ux * 8 - uz * 0.4; mixTruck2.vz = uz * 8 + ux * 0.4; mixTruck2.speed = 8;
        siteNudge = 0.05;
        mixTow2.step(1 / 120);
        assert.equal(mixTruck2.speed, 0, 'mixed pony-truss + cancelling AreaContacts providers still stop the rig as on main');
        // Bounds-only corner clamp with exact orthogonal velocity (vx*dx + vz*dz === 0 while vx*(dx/n) + vz*(dz/n) < 0)
        // preserves velocity and registers zero impact, matching origin/main.
        {
          const flatTerrain = {
            manifest: mabouManifest, dataRevision: 1, exag: 1.5, seaLevel: -0.2, low: false,
            heightAt: () => 5,
            surfaceAt: () => ({ ground: 5, level: 8, roadDist: 0, halfWidth: 4, kind: 2, washboard: false }),
            withContactHeight: (_, read) => read(), withGroundContact: (_, read) => read(),
          };
          const flatRoads = new Roads({ roads: [] }, mabouManifest.village, flatTerrain);
          const bndTruck = new Vehicle(rig(), flatTerrain, flatRoads, -0.2, TRUCK_SPEC);
          const bndTow = new Towing(bndTruck, flatTerrain, flatRoads, true, false, {}, true, true);
          bndTruck.place(0, 0, 0);
          assert.equal(bndTow.place(), true, 'flat bounds corner test rig places cleanly');
          const btr = bndTow.bodies()[1];
          const bEx = btr.spec.halfWidth, bEz = btr.spec.halfLength;
          // Clamp only the trailer corner by exact dx = +0.0625, dz = -0.3125 (truck stays well inside bounds).
          const bMinX = btr.x - bEx + 0.0625, bMaxZ = btr.z + bEz - 0.3125;
          bndTruck.bounds = [bMinX, btr.z - 200, btr.x + 200, bMaxZ];
          const cdx = (bMinX + bEx) - btr.x, cdz = (bMaxZ - bEz) - btr.z, cn = Math.hypot(cdx, cdz);
          const bvx = -5, bvz = -1;
          assert.equal(bvx * cdx + bvz * cdz, 0, 'orthogonal corner velocity has exact zero dot product');
          assert.ok(bvx * (cdx / cn) + bvz * (cdz / cn) < 0, 'pre-divided normal would round negative on this corner');
          bndTruck.vx = bvx; bndTruck.vz = bvz; bndTruck.speed = Math.hypot(bvx, bvz);
          bndTow.step(1 / 120);
          assert.equal(bndTow.impacts, 0, 'bounds corner clamp with exact zero dot product registers zero impact');
          assert.equal(bndTruck.vx, bvx, 'bounds corner clamp preserves exact vx as on main');
          assert.equal(bndTruck.vz, bvz, 'bounds corner clamp preserves exact vz as on main');
        }
      }
    }
  }
  // Level 6 -> 7 -> 8 streaming upgrades: each finer bank level replaces and disposes the previous geometry and updates deckHeight.
  {
    let curLevel = 6, bias = 0;
    const streamTerrain = {
      manifest: mabouManifest, dataRevision: 1, exag: 1.5, seaLevel: -0.2, low: false,
      heightAt: (x, z) => { const g = realTerrain.heightAt(x, z); return g === null ? null : g + bias; },
      surfaceAt: (x, z) => { const s = realTerrain.surfaceAt(x, z); return s ? { ...s, ground: s.ground + bias, level: curLevel } : null; },
      withContactHeight: (_, read) => read(), withGroundContact: (_, read) => read(),
    };
    const streamNet = new Roads({ ...mabouRoads, roads: tagged }, mabouManifest.village, streamTerrain);
    for (const id of [45, 46]) {
      const r = streamNet.roads.find(x => x.id === id);
      const [ax, az] = r.pts[0], [bx, bz] = r.pts[r.pts.length - 1];
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      let prevGeo = null, prevH = -Infinity;
      for (const [lvl, bOff] of [[6, 0.0], [7, 0.25], [8, 0.5]]) {
        curLevel = lvl; bias = bOff; streamTerrain.dataRevision++;
        let disposed = false;
        if (prevGeo) { const orig = prevGeo.dispose.bind(prevGeo); prevGeo.dispose = () => { disposed = true; orig(); }; }
        const h = streamNet.deckHeight(mx, mz);
        assert.ok(h !== null && h > prevH + 0.15, `bridge ${id} level ${lvl} deckHeight updates upward with bank elevation`);
        const spanObj = streamNet.modern.spans.find(s => s.members.has(id));
        assert.ok(spanObj?.geometry, `bridge ${id} level ${lvl} has built span geometry`);
        if (prevGeo) {
          assert.notEqual(spanObj.geometry, prevGeo, `bridge ${id} level ${lvl} replaces coarser geometry`);
          assert.equal(disposed, true, `bridge ${id} level ${lvl} disposes replaced geometry`);
        }
        prevGeo = spanObj.geometry; prevH = h;
      }
    }
    for (const child of [...streamNet.group.children]) child.geometry?.dispose();
  }
  // Contact-first level 6 -> 8 terrain upgrade: each direct contact entry point (solo.allows, fleet.allows, blockBridge)
  // refreshes a stale level-6 deck on its own fresh fixture BEFORE any revision read or deckHeight() call.
  const makeUpgradeFixture = () => {
    let curLevel = 6, bias = 0;
    const upTerrain = {
      manifest: mabouManifest, dataRevision: 1, exag: 1.5, seaLevel: -0.2, low: false,
      heightAt: (x, z) => { const g = realTerrain.heightAt(x, z); return g === null ? null : g + bias; },
      surfaceAt: (x, z) => { const s = realTerrain.surfaceAt(x, z); return s ? { ...s, ground: s.ground + bias, level: curLevel } : null; },
      withContactHeight: (_, read) => read(), withGroundContact: (_, read) => read(),
    };
    const upNet = new Roads({ ...mabouRoads, roads: tagged }, mabouManifest.village, upTerrain);
    const soloUp = new AreaContacts(), fleetUp = new AreaContacts();
    registerRailContacts(fleetUp, soloUp, upNet.guardrails, () => false, CAR_SPEC);
    return {
      upTerrain, upNet, soloUp, fleetUp,
      upgrade(extraBias = 1.5) { curLevel = 8; bias = extraBias; upTerrain.dataRevision++; },
      dispose() { for (const child of [...upNet.group.children]) child.geometry?.dispose(); },
    };
  };
  for (const id of [45, 46]) {
    for (const entry of ['solo', 'fleet', 'blockBridge']) {
      const f = makeUpgradeFixture();
      const r = f.upNet.roads.find(x => x.id === id);
      const [ax, az] = r.pts[0], [bx, bz] = r.pts[r.pts.length - 1];
      const dx = bx - ax, dz = bz - az, span = Math.hypot(dx, dz), ux = dx / span, uz = dz / span, hdg = Math.atan2(dx, -dz);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const y6 = f.upNet.deckHeight(mx, mz);
      assert.ok(y6 !== null, `bridge ${id} ${entry} seeds level-6 deck`);
      f.upgrade(1.5);
      // Do NOT read revision or call deckHeight() before invoking the direct contact entry point.
      const pose = { x: mx - uz * 1.6, z: mz + ux * 1.6, y: y6 + 1.5 - CAR_SPEC.height - 0.5, heading: hdg, spec: CAR_SPEC };
      if (entry === 'solo') assert.equal(f.soloUp.allows(pose), true, `bridge ${id} direct soloContacts.allows refreshes stale level-6 deck`);
      else if (entry === 'fleet') assert.equal(f.fleetUp.allows(pose), true, `bridge ${id} direct fleetContacts.allows refreshes stale level-6 deck`);
      else {
        const probe = { ...pose, vx: -uz * 4, vz: ux * 4, speed: 0 };
        f.upNet.guardrails.blockBridge(probe, 1 / 120);
        assert.equal(probe.x, pose.x, `bridge ${id} direct blockBridge refreshes stale level-6 deck`);
        assert.equal(probe.z, pose.z, `bridge ${id} direct blockBridge refreshes stale level-6 deck`);
      }
      f.dispose();
    }
  }
  // Revision tracking: unrelated terrain revisions keep contact revisions steady; a deck-only upgrade with fixed planner counts
  // advances fleetContacts.revision; and opposing planner-count / bridge-version deltas NEVER cancel out.
  {
    const f = makeUpgradeFixture();
    const r45 = f.upNet.roads.find(x => x.id === 45), r46 = f.upNet.roads.find(x => x.id === 46);
    const m45x = (r45.pts[0][0] + r45.pts[r45.pts.length - 1][0]) / 2, m45z = (r45.pts[0][1] + r45.pts[r45.pts.length - 1][1]) / 2;
    const m46x = (r46.pts[0][0] + r46.pts[r46.pts.length - 1][0]) / 2, m46z = (r46.pts[0][1] + r46.pts[r46.pts.length - 1][1]) / 2;
    assert.ok(f.upNet.deckHeight(m45x, m45z) !== null, 'bridge 45 seeded at level 6');
    assert.ok(f.upNet.deckHeight(m46x, m46z) !== null, 'bridge 46 seeded at level 6');
    f.upNet.guardrails.audit.samples = 48;
    const rev0Fleet = f.fleetUp.revision, rev0Solo = f.soloUp.revision;
    f.upTerrain.dataRevision++;
    assert.equal(f.fleetUp.revision, rev0Fleet, 'unrelated terrain revision keeps fleetContacts.revision steady');
    assert.equal(f.soloUp.revision, rev0Solo, 'unrelated terrain revision keeps soloContacts.revision steady');
    // 1. Deck-only upgrade with planner counts held fixed at 48 (fails if independent bridge provider is removed).
    f.upgrade(1.0);
    const rev1Fleet = f.fleetUp.revision, rev1Solo = f.soloUp.revision;
    assert.notEqual(rev1Fleet, rev0Fleet, 'deck-only upgrade with fixed planner counts advances fleetContacts.revision');
    assert.notEqual(rev1Solo, rev0Solo, 'deck-only upgrade advances soloContacts.revision');
    f.dispose();
  }
  {
    const f = makeUpgradeFixture();
    for (const id of [45, 46]) {
      const r = f.upNet.roads.find(x => x.id === id);
      const mx = (r.pts[0][0] + r.pts[r.pts.length - 1][0]) / 2, mz = (r.pts[0][1] + r.pts[r.pts.length - 1][1]) / 2;
      assert.ok(f.upNet.deckHeight(mx, mz) !== null, `bridge ${id} seeded at level 6`);
    }
    f.upNet.guardrails.audit.samples = 48;
    const revBeforeFleet = f.fleetUp.revision, revBeforeSolo = f.soloUp.revision;
    // 2. Simultaneous opposing change (samples 48 -> 46 while both decks upgrade +2): independent providers never cancel.
    f.upNet.guardrails.audit.samples = 46;
    f.upgrade(1.0);
    assert.notEqual(f.fleetUp.revision, revBeforeFleet, 'fleetContacts.revision advances even when planner counts fall by the exact deck-version increase');
    assert.notEqual(f.soloUp.revision, revBeforeSolo, 'soloContacts.revision advances on level-8 upgrade');
    f.dispose();
  }
  // Pure read-only allowsBridge check + fixed-revision before/after deck-build clearance parity on Bridge 46:
  // preflight bank endpoints and built mesh/collision endpoints match identically with zero shift when the deck builds.
  {
    const freshNet = new Roads({ ...mabouRoads, roads: tagged }, mabouManifest.village, realTerrain);
    const childrenBefore = freshNet.group.children.length;
    const verBefore = freshNet.bridgeDeckVersion;
    const r45 = freshNet.roads.find(x => x.id === 45);
    const [ax, az] = r45.pts[0], [bx, bz] = r45.pts[r45.pts.length - 1];
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, hdg = Math.atan2(bx - ax, -(bz - az));
    assert.equal(freshNet.guardrails.allowsBridge({ x: mx, z: mz, y: 3.6, heading: hdg, spec: CAR_SPEC }), true, 'fresh allowsBridge accepts centred pose');
    assert.equal(freshNet.group.children.length, childrenBefore, 'allowsBridge does not build or add scene meshes');
    assert.equal(freshNet.bridgeDeckVersion, verBefore, 'allowsBridge does not advance bridgeDeckVersion');
    const r46 = freshNet.roads.find(x => x.id === 46);
    const [a6x, a6z] = r46.pts[0], [b6x, b6z] = r46.pts[r46.pts.length - 1];
    const d6x = b6x - a6x, d6z = b6z - a6z, span46 = Math.hypot(d6x, d6z), u6x = d6x / span46, u6z = d6z / span46, hdg46 = Math.atan2(d6x, -d6z);
    const endsBefore = [0, 0];
    assert.ok(freshNet.bridgeBankElevations(46, endsBefore) >= 6, 'bridge 46 read-only bank elevations available before build');
    const px46 = a6x + u6x * 0.5 - u6z * 1.6, pz46 = a6z + u6z * 0.5 + u6x * 1.6;
    const yAtStart46 = endsBefore[0] + (endsBefore[1] - endsBefore[0]) * (0.5 / span46);
    const hitPose46 = { x: px46, z: pz46, y: yAtStart46 - CAR_SPEC.height + 0.005, heading: hdg46, spec: CAR_SPEC };
    const clearPose46 = { x: px46, z: pz46, y: yAtStart46 - CAR_SPEC.height - 0.015, heading: hdg46, spec: CAR_SPEC };
    assert.equal(freshNet.guardrails.allowsBridge(hitPose46), false, 'bridge 46 pre-build rejects pose 5 mm into bottom chord');
    assert.equal(freshNet.guardrails.allowsBridge(clearPose46), true, 'bridge 46 pre-build accepts pose 15 mm below bottom chord');
    const revBefore46 = freshNet.guardrails.bridgeRevision;
    assert.ok(freshNet.deckHeight((a6x + b6x) / 2, (a6z + b6z) / 2) !== null, 'bridge 46 builds deck at fixed terrain revision');
    const endsAfter = [0, 0];
    assert.ok(freshNet.bridgeBankElevations(46, endsAfter) >= 6, 'bridge 46 bank elevations available after build');
    assert.equal(endsAfter[0], endsBefore[0], 'bridge 46 y0 is bit-identical before and after deck build');
    assert.equal(endsAfter[1], endsBefore[1], 'bridge 46 y1 is bit-identical before and after deck build');
    assert.equal(freshNet.bridgeElevation(46, 0), endsBefore[0], 'bridge 46 built elevation y0 matches preflight');
    assert.equal(freshNet.bridgeElevation(46, 1), endsBefore[1], 'bridge 46 built elevation y1 matches preflight');
    assert.equal(freshNet.guardrails.bridgeRevision, revBefore46, 'building bridge 46 at a fixed terrain revision does not shift rail clearance revision');
    assert.equal(freshNet.guardrails.allowsBridge(hitPose46), false, 'bridge 46 post-build still rejects the exact same pose 5 mm into bottom chord');
    assert.equal(freshNet.guardrails.allowsBridge(clearPose46), true, 'bridge 46 post-build still accepts the exact same pose 15 mm below bottom chord');
    for (const child of [...freshNet.group.children]) child.geometry?.dispose();
  }
  // Built level-6 deck + cached level-8 contact sample: 120 allowsBridge preflights in one revision do not keep re-sampling banks.
  {
    let curLevel = 6, surfaceCalls = 0;
    const preTerrain = {
      manifest: mabouManifest, dataRevision: 1, exag: 1.5, seaLevel: -0.2, low: false,
      heightAt: (x, z) => realTerrain.heightAt(x, z),
      surfaceAt: (x, z) => { surfaceCalls++; const s = realTerrain.surfaceAt(x, z); return s ? { ...s, level: curLevel } : null; },
      withContactHeight: (_, read) => read(), withGroundContact: (_, read) => read(),
    };
    const preNet = new Roads({ roads: tagged }, mabouManifest.village, preTerrain);
    const r45 = preNet.roads.find(x => x.id === 45);
    const [ax, az] = r45.pts[0], [bx, bz] = r45.pts[r45.pts.length - 1];
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, hdg = Math.atan2(bx - ax, -(bz - az));
    assert.ok(preNet.deckHeight(mx, mz) !== null, 'seed built deck at level 6');
    curLevel = 8; preTerrain.dataRevision = 2; surfaceCalls = 0;
    for (let i = 0; i < 120; i++) preNet.guardrails.allowsBridge({ x: mx, z: mz, y: 3.6, heading: hdg, spec: CAR_SPEC });
    assert.ok(surfaceCalls <= 2, `read-only preflights with built level-6 deck sample banks at most once per revision (got ${surfaceCalls})`);
    for (const child of [...preNet.group.children]) child.geometry?.dispose();
  }
  // Streaming eviction (7 -> 6 before deck build) and single-bank upgrade (6,6 -> 8,6 before deck build):
  // contacts stay in sync with the exact elevations Roads.deck() will build, and bridgeRevision advances in both orders.
  {
    let lvlStart = 7, lvlEnd = 7, biasStart = 1.5, biasEnd = 1.5;
    let m5x = 0, m6x = 0;
    const evTerrain = {
      manifest: mabouManifest, dataRevision: 1, exag: 1.5, seaLevel: -0.2, low: false,
      heightAt: (x, z) => {
        const g = realTerrain.heightAt(x, z);
        if (g === null) return null;
        const isStart = Math.abs(x - m5x) < 100 ? x < m5x : x < m6x;
        return g + (isStart ? biasStart : biasEnd);
      },
      surfaceAt: (x, z) => {
        const s = realTerrain.surfaceAt(x, z);
        if (!s) return null;
        const isStart = Math.abs(x - m5x) < 100 ? x < m5x : x < m6x;
        return { ...s, ground: s.ground + (isStart ? biasStart : biasEnd), level: isStart ? lvlStart : lvlEnd };
      },
      withContactHeight: (_, read) => read(), withGroundContact: (_, read) => read(),
    };
    const evNet = new Roads({ roads: tagged }, mabouManifest.village, evTerrain);
    const r45 = evNet.roads.find(x => x.id === 45), r46 = evNet.roads.find(x => x.id === 46);
    const [a5x, a5z] = r45.pts[0], [b5x, b5z] = r45.pts[r45.pts.length - 1];
    m5x = (a5x + b5x) / 2; const m5z = (a5z + b5z) / 2, h5 = Math.atan2(b5x - a5x, -(b5z - a5z));
    const [a6x, a6z] = r46.pts[0], [b6x, b6z] = r46.pts[r46.pts.length - 1];
    m6x = (a6x + b6x) / 2; const m6z = (a6z + b6z) / 2, h6 = Math.atan2(b6x - a6x, -(b6z - a6z));
    const u5x = (b5x - a5x) / Math.hypot(b5x - a5x, b5z - a5z), u5z = (b5z - a5z) / Math.hypot(b5x - a5x, b5z - a5z);
    // Order 1: Cache level 7 (+1.5 m) before deck build, then evict fine tile back to level 6 (+0.0 m) before deck build.
    const rev1 = evNet.guardrails.bridgeRevision;
    lvlStart = 6; lvlEnd = 6; biasStart = 0; biasEnd = 0; evTerrain.dataRevision++;
    const rev2 = evNet.guardrails.bridgeRevision;
    assert.notEqual(rev2, rev1, 'fine-tile eviction before deck construction advances bridgeRevision');
    const y45Built = evNet.deckHeight(m5x, m5z);
    // A pose sitting at the evicted level-6 deck height (overlapping the real level-6 steel!) must be rejected.
    assert.equal(evNet.guardrails.allowsBridge({ x: m5x - u5z * 1.6, z: m5z + u5x * 1.6, y: y45Built, heading: h5, spec: CAR_SPEC }), false, 'evicted level-6 deck rejects overlapping pose');
    // Order 2: On bridge 46 (unbuilt), upgrade ONLY the start bank (6,6 -> 8,6; minLevel stays 6 while start elevation rises +1.5 m).
    const u6x = (b6x - a6x) / Math.hypot(b6x - a6x, b6z - a6z), u6z = (b6z - a6z) / Math.hypot(b6x - a6x, b6z - a6z);
    lvlStart = 8; biasStart = 1.5; evTerrain.dataRevision++;
    const rev3 = evNet.guardrails.bridgeRevision;
    assert.notEqual(rev3, rev2, 'single-bank upgrade before deck construction advances bridgeRevision');
    const y46Built = evNet.deckHeight(m6x, m6z);
    assert.equal(evNet.guardrails.allowsBridge({ x: m6x - u6z * 1.6, z: m6z + u6x * 1.6, y: y46Built - CAR_SPEC.height - 0.15, heading: h6, spec: CAR_SPEC }), true, 'single-bank upgrade accepts pose clear below raised deck');
    for (const child of [...evNet.group.children]) child.geometry?.dispose();
  }
  // Independent circle-vs-rail overlap calculator (does not call allowsBridge or pushOut).
  const independentInnerRailOverlap = (pose, ax, az, ux, uz, span) => {
    const env = pose.spec.envelope, sinH = Math.sin(pose.heading), cosH = Math.cos(pose.heading);
    let maxPen = 0;
    for (let i = 0; i < env.circles.length; i++) {
      const off = env.circles[i], side = env.circleSides?.[i] ?? 0;
      const cx = pose.x + sinH * off + cosH * side - ax, cz = pose.z - cosH * off + sinH * side - az;
      const s = cx * ux + cz * uz, across = Math.abs(-cx * uz + cz * ux);
      const ds = s < 0.005 ? 0.005 - s : s > span - 0.005 ? s - (span - 0.005) : 0;
      const da = across < PONY_TRUSS.railInner ? PONY_TRUSS.railInner - across : across > PONY_TRUSS.outerHalf ? across - PONY_TRUSS.outerHalf : 0;
      maxPen = Math.max(maxPen, env.radius - Math.hypot(ds, da));
    }
    return maxPen;
  };
  // High-speed angled portal hits and 75-step full-steer wedge prevention on both bridges:
  // after every step, independent circle-vs-rail overlap is <= 0 AND allowsBridge is true.
  for (const id of [45, 46]) {
    const r = net.roads.find(x => x.id === id);
    const [ax, az] = r.pts[0], [bx, bz] = r.pts[r.pts.length - 1];
    const dx = bx - ax, dz = bz - az, span = Math.hypot(dx, dz), ux = dx / span, uz = dz / span, hdg = Math.atan2(dx, -dz);
    const soloAng = new AreaContacts(), fleetAng = new AreaContacts();
    const car = new Vehicle(rig(), realTerrain, net, -0.2, CAR_SPEC);
    registerRailContacts(fleetAng, soloAng, rails, body => body === car, CAR_SPEC);
    // Case A: Sol's 38-deg, 32 m/s, 75-step half-throttle full-left-steer opposing-rail wedge scenario.
    const angle38 = hdg + (38 * Math.PI) / 180;
    const f38x = Math.sin(angle38), f38z = -Math.cos(angle38);
    car.place(ax - ux * 1.0 + uz * 0.30, az - uz * 1.0 - ux * 0.30, angle38);
    assert.equal(soloAng.allows({ x: car.x, z: car.z, y: car.y, heading: car.heading, spec: CAR_SPEC }), true, `bridge ${id} 38-deg start pose is clear`);
    car.vx = f38x * 32; car.vz = f38z * 32; car.speed = 32;
    for (let step = 0; step < 75; step++) {
      car.update(1 / 120, { throttle: 0.5, steer: -1, handbrake: false, touch: false });
      soloAng.resolve(car);
      const pen = independentInnerRailOverlap({ x: car.x, z: car.z, heading: car.heading, spec: CAR_SPEC }, ax, az, ux, uz, span);
      assert.ok(pen <= 1e-4, `bridge ${id} 38-deg 32 m/s step ${step} has zero independent rail overlap (${pen.toFixed(5)} m)`);
      assert.equal(soloAng.allows({ x: car.x, z: car.z, y: car.y, heading: car.heading, spec: CAR_SPEC }), true, `bridge ${id} 38-deg 32 m/s step ${step} resolves clear of both rails`);
    }
    // Case B: Sol's exact 9.2 m, 0.6 m off-centre, 65-deg opposing-rail wedge where left/right pushes cancel in a single pass.
    const wS = Math.min(9.2, span * 0.53), wY = net.deckHeight(ax + ux * wS, az + uz * wS);
    const wedged = { x: ax + ux * wS - uz * 0.6, z: az + uz * wS + ux * 0.6, y: wY, heading: hdg + (65 * Math.PI) / 180, vx: ux * 8, vz: uz * 8, speed: 0, spec: CAR_SPEC };
    assert.ok(independentInnerRailOverlap(wedged, ax, az, ux, uz, span) > 0.05, `bridge ${id} 65-deg test pose starts deeply wedged`);
    assert.equal(rails.allowsBridge(wedged), false, `bridge ${id} allowsBridge rejects 65-deg wedged pose`);
    rails.blockBridge(wedged, 1 / 120);
    const penAfter = independentInnerRailOverlap(wedged, ax, az, ux, uz, span);
    assert.ok(penAfter <= 1e-4, `bridge ${id} blockBridge resolves 65-deg wedged pose to zero independent overlap (${penAfter.toFixed(5)} m)`);
    assert.equal(rails.allowsBridge(wedged), true, `bridge ${id} allowsBridge accepts resolved pose`);
    // Position-only pass (dt = 0) with a seeded clear pose 1e-8 rad away must NOT change heading even by 1e-8 rad.
    const wedgedZeroDt = { x: ax + ux * wS - uz * 0.6, z: az + uz * wS + ux * 0.6, y: wY, heading: hdg + (65 * Math.PI) / 180, vx: ux * 8, vz: uz * 8, speed: 0, spec: CAR_SPEC };
    const startHdg0 = wedgedZeroDt.heading;
    rails.blockBridge(wedgedZeroDt, 0);
    assert.ok(Object.is(wedgedZeroDt.heading, startHdg0), `bridge ${id} dt=0 position-only bridge correction preserves exact heading`);
    assert.ok(independentInnerRailOverlap(wedgedZeroDt, ax, az, ux, uz, span) <= 1e-4, `bridge ${id} dt=0 position-only bridge correction clears overlap`);
    assert.equal(rails.allowsBridge(wedgedZeroDt), true, `bridge ${id} dt=0 resolved pose clears allowsBridge`);
    // Seed a real saved clear pose outside the portal at 65 deg, then wedge into opposing rails within 2 m at dt = 0
    // with heading shifted by 1e-8 rad: proves the saved-pose restore runs AND keeps exact shifted heading.
    const yPortal = net.deckHeight(ax, az);
    const seedAngle = hdg + Math.PI / 2;
    const seededDt0 = { x: ax - ux * 0.60, z: az - uz * 0.60, y: yPortal, heading: seedAngle, vx: 0, vz: 0, speed: 0, spec: CAR_SPEC };
    assert.equal(rails.allowsBridge(seededDt0), false, `bridge ${id} saved-pose seed touches portal tip`);
    rails.blockBridge(seededDt0, 1 / 120);
    const savedX = seededDt0.x, savedZ = seededDt0.z;
    assert.equal(rails.allowsBridge(seededDt0), true, `bridge ${id} saved-pose seed resolves clear`);
    const shiftedHdg = seededDt0.heading + 1e-8;
    seededDt0.heading = shiftedHdg;
    seededDt0.x = savedX + ux * 1.4; seededDt0.z = savedZ + uz * 1.4;
    assert.equal(rails.allowsBridge(seededDt0), false, `bridge ${id} dt=0 shifted pose starts wedged between rails`);
    rails.blockBridge(seededDt0, 0);
    assert.equal(seededDt0.x, savedX, `bridge ${id} dt=0 wedged pose restores saved clear X`);
    assert.equal(seededDt0.z, savedZ, `bridge ${id} dt=0 wedged pose restores saved clear Z`);
    assert.ok(Object.is(seededDt0.heading, shiftedHdg), `bridge ${id} dt=0 saved-pose restore preserves exact heading without 1e-8 drift`);
    assert.equal(rails.allowsBridge(seededDt0), true, `bridge ${id} dt=0 restored pose clears allowsBridge`);
    // Exact -0 heading preservation on dt = 0 rail correction.
    const negZeroDt0 = { x: ax + ux * wS - uz * 1.6, z: az + uz * wS + ux * 1.6, y: wY, heading: -0, vx: 0, vz: 0, speed: 0, spec: CAR_SPEC };
    rails.blockBridge(negZeroDt0, 0);
    assert.ok(Object.is(negZeroDt0.heading, -0), `bridge ${id} dt=0 rail correction preserves -0 heading`);
    assert.equal(rails.allowsBridge(negZeroDt0), true, `bridge ${id} dt=0 -0 heading resolves clear`);
    // Case C: Multi-circle side-by-side variants straddling the start portal rail at 170/175 deg must clear on the first blockBridge call.
    const yStart = net.deckHeight(ax, az);
    for (const [label, spec, sOff, deg] of [
      ['sxs-utility', SXS_UTILITY_SPEC, -0.9, 170],
      ['sxs-crew', SXS_CREW_SPEC, -1.45, 170],
      ['sxs-cabin', SXS_CABIN_SPEC, -1.45, 175],
    ]) {
      const p = {
        x: ax + ux * sOff + uz * 1.5, z: az + uz * sOff - ux * 1.5,
        y: yStart, heading: hdg + (deg * Math.PI) / 180,
        vx: ux * 10, vz: uz * 10, speed: 10, spec,
      };
      rails.blockBridge(p, 1 / 120);
      const sxsPen = independentInnerRailOverlap(p, ax, az, ux, uz, span);
      assert.ok(sxsPen <= 1e-4, `bridge ${id} ${label} portal straddle resolves to zero independent overlap (${sxsPen.toFixed(5)} m)`);
      assert.equal(rails.allowsBridge(p), true, `bridge ${id} ${label} portal straddle clears allowsBridge on first call`);
    }
  }
  // Exact finite rotated bottom-chord underside and high-portal inner-rail tests at 3.0x: measure the rendered steel directly
  // and verify paired clear/contact probes right below/above it (catches flat or untrimmed cutoffs).
  {
    const t3 = makeRealTerrain(3.0, 8);
    const net3 = new Roads({ roads: tagged }, mabouManifest.village, t3);
    const r45 = net3.roads.find(x => x.id === 45);
    const [ax, az] = r45.pts[0], [bx, bz] = r45.pts[r45.pts.length - 1];
    const dx = bx - ax, dz = bz - az, span = Math.hypot(dx, dz), ux = dx / span, uz = dz / span, hdg = Math.atan2(dx, -dz);
    assert.ok(net3.deckHeight(ax, az) !== null && net3.deckHeight(bx, bz) !== null, 'bridge 45 builds at 3x');
    const y0 = net3.bridgeElevation(45, 0), y1 = net3.bridgeElevation(45, 1);
    assert.ok(y0 !== null && y1 !== null && y1 > y0, 'bridge 45 rises from start to end at 3x');
    const span3 = net3.modern.spans.find(s => s.members.has(45));
    const pos3 = span3.geometry.getAttribute('position'), col3 = span3.geometry.getAttribute('color');
    let minSteelY = Infinity, maxHighRailY = -Infinity;
    for (let i = 0; i < pos3.count; i++) {
      const rCol = col3.getX(i);
      const px = pos3.getX(i), py = pos3.getY(i), pz = pos3.getZ(i);
      const along = (px - ax) * ux + (pz - az) * uz;
      const across = Math.abs(-(px - ax) * uz + (pz - az) * ux);
      if (rCol >= 0.30 && rCol <= 0.35 && along >= -0.05 && along <= 1.0 && across >= PONY_TRUSS.clearHalf - 0.01 && across <= PONY_TRUSS.outerHalf + 0.01) {
        minSteelY = Math.min(minSteelY, py);
      }
      if (rCol >= 0.36 && along >= span - 1.0 && along <= span + 0.05 && across >= PONY_TRUSS.railInner - 0.01 && across <= PONY_TRUSS.railInner + 0.08) {
        maxHighRailY = Math.max(maxHighRailY, py);
      }
    }
    assert.ok(Number.isFinite(minSteelY) && minSteelY > y0, `bridge 45 3x trimmed rotated bottom chord starts slightly above y0 (${(minSteelY - y0).toFixed(6)} m)`);
    assert.ok(Number.isFinite(maxHighRailY) && maxHighRailY < y1 + PONY_TRUSS.railHeight + 0.11, `bridge 45 3x trimmed rotated high inner rail tops slightly below unclipped band`);
    const probeX = ax + ux * 0.2 - uz * 1.6, probeZ = az + uz * 0.2 + ux * 1.6;
    const clearLow = { x: probeX, z: probeZ, y: minSteelY - CAR_SPEC.height - 0.0005, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
    const sx = clearLow.x, sz = clearLow.z;
    net3.guardrails.blockBridge(clearLow, 1 / 120);
    assert.equal(clearLow.x, sx, 'bridge 45 3x low-portal probe 0.5 mm below trimmed rotated bottom chord is not pushed');
    assert.equal(clearLow.z, sz, 'bridge 45 3x low-portal probe 0.5 mm below trimmed rotated bottom chord is not pushed');
    const hitLow = { x: probeX, z: probeZ, y: minSteelY - CAR_SPEC.height + 0.001, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
    net3.guardrails.blockBridge(hitLow, 1 / 120);
    assert.ok(Math.hypot(hitLow.x - sx, hitLow.z - sz) > 0.01, 'bridge 45 3x low-portal probe 1 mm above trimmed rotated bottom chord collides');
    // Paired high-portal inner-rail probes: 1 mm above trimmed rotated inner rail (clear of inclined end post) vs 3 mm below it.
    const hiX = bx + ux * 1.5 - uz * (PONY_TRUSS.railInner - CAR_SPEC.envelope.radius + 0.04);
    const hiZ = bz + uz * 1.5 + ux * (PONY_TRUSS.railInner - CAR_SPEC.envelope.radius + 0.04);
    const clearHi = { x: hiX, z: hiZ, y: maxHighRailY + 0.001, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
    net3.guardrails.blockBridge(clearHi, 1 / 120);
    assert.equal(clearHi.x, hiX, 'bridge 45 3x high-portal probe 1 mm above trimmed rotated inner rail is not pushed');
    assert.equal(clearHi.z, hiZ, 'bridge 45 3x high-portal probe 1 mm above trimmed rotated inner rail is not pushed');
    const hitHi = { x: hiX, z: hiZ, y: maxHighRailY - 0.003, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
    net3.guardrails.blockBridge(hitHi, 1 / 120);
    assert.ok(Math.hypot(hitHi.x - hiX, hitHi.z - hiZ) > 0.005, 'bridge 45 3x high-portal probe 3 mm below trimmed rotated inner rail collides');
    // High-portal bottom-chord top clearance at 3x (carY just above the trimmed rotated bottom chord top, clearing inclined end post).
    let maxHighChordY = -Infinity;
    for (let i = 0; i < pos3.count; i++) {
      const rCol = col3.getX(i);
      if (rCol < 0.30 || rCol > 0.35) continue;
      const px = pos3.getX(i), py = pos3.getY(i), pz = pos3.getZ(i);
      const along = (px - ax) * ux + (pz - az) * uz;
      const across = Math.abs(-(px - ax) * uz + (pz - az) * ux);
      if (along >= span - 0.05 && along <= span + 0.05 && across >= PONY_TRUSS.clearHalf - 0.01 && across <= PONY_TRUSS.outerHalf + 0.01) {
        maxHighChordY = Math.max(maxHighChordY, py);
      }
    }
    const hiChordX = bx + ux * 1.58 - uz * (PONY_TRUSS.outerHalf + CAR_SPEC.envelope.radius - 0.04);
    const hiChordZ = bz + uz * 1.58 + ux * (PONY_TRUSS.outerHalf + CAR_SPEC.envelope.radius - 0.04);
    const clearHiChord = { x: hiChordX, z: hiChordZ, y: maxHighChordY + 0.001, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
    net3.guardrails.blockBridge(clearHiChord, 1 / 120);
    assert.equal(clearHiChord.x, hiChordX, 'bridge 45 3x high-portal probe 1 mm above trimmed rotated bottom chord is not pushed');
    assert.equal(clearHiChord.z, hiChordZ, 'bridge 45 3x high-portal probe 1 mm above trimmed rotated bottom chord is not pushed');
    const hitHiChord = { x: hiChordX, z: hiChordZ, y: maxHighChordY - 0.01, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
    net3.guardrails.blockBridge(hitHiChord, 1 / 120);
    assert.ok(Math.hypot(hitHiChord.x - hiChordX, hitHiChord.z - hiChordZ) > 0.005, 'bridge 45 3x high-portal probe 1 cm below trimmed rotated bottom chord collides');
    // Isolated member probes on Bridge 45 at 3x: top chord, start inclined end post, finish inclined end post (each paired clear + contact).
    const panels45 = Math.max(4, Math.round(span / PONY_TRUSS.targetPanel / 2) * 2), panel45 = span / panels45;
    const h45 = ponyTrussHeight(span), midY45 = (y0 + y1) / 2;
    const endOutClear = PONY_TRUSS.half + PONY_TRUSS.endPostSize / 2 + CAR_SPEC.envelope.radius + 0.02;
    const endOutHit = PONY_TRUSS.half + PONY_TRUSS.endPostSize / 2 + CAR_SPEC.envelope.radius - 0.04;
    const topInClear = PONY_TRUSS.clearHalf - CAR_SPEC.envelope.radius - 0.02;
    const topInHit = PONY_TRUSS.clearHalf - CAR_SPEC.envelope.radius + 0.04;
    // Top chord alone (carY sits at midY45 + h45 + 0.05, above all posts/diagonals/rails, touching only the top chord top half).
    for (const [label, across, expectHit] of [
      ['top chord clear', topInClear, false],
      ['top chord contact', topInHit, true],
    ]) {
      const p = { x: (ax + bx) / 2 - uz * across, z: (az + bz) / 2 + ux * across, y: midY45 + h45 + 0.05, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
      const sx0 = p.x, sz0 = p.z;
      net3.guardrails.blockBridge(p, 1 / 120);
      const d = Math.hypot(p.x - sx0, p.z - sz0);
      if (expectHit) assert.ok(d > 0.01, `bridge 45 ${label} collides (${d.toFixed(4)} m)`);
      else assert.equal(d, 0, `bridge 45 ${label} clears (${d.toFixed(4)} m)`);
    }
    // Start inclined end post alone (s = panel45 * 0.5, carY above inner rail + bottom chord, well outside top chord).
    const startPostS = panel45 * 0.5, startPostY = y0 + (y1 - y0) * (startPostS / span) + 1.1;
    for (const [label, sOff, across, expectHit] of [
      ['start inclined end post clear (outside 0.22 m face)', startPostS - 1.35, endOutClear, false],
      ['start inclined end post contact', startPostS - 1.35, endOutHit, true],
    ]) {
      const p = { x: ax + ux * sOff - uz * across, z: az + uz * sOff + ux * across, y: startPostY, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
      const sx0 = p.x, sz0 = p.z;
      net3.guardrails.blockBridge(p, 1 / 120);
      const d = Math.hypot(p.x - sx0, p.z - sz0);
      if (expectHit) assert.ok(d > 0.01, `bridge 45 ${label} collides (${d.toFixed(4)} m)`);
      else assert.equal(d, 0, `bridge 45 ${label} clears (${d.toFixed(4)} m)`);
    }
    // Finish inclined end post alone (s = span - panel45 * 0.5, carY above inner rail + bottom chord, well outside top chord).
    const endPostS = span - panel45 * 0.5, endPostY = y0 + (y1 - y0) * (endPostS / span) + 1.1;
    for (const [label, sOff, across, expectHit] of [
      ['finish inclined end post clear (outside 0.22 m face)', endPostS + 1.35, endOutClear, false],
      ['finish inclined end post contact', endPostS + 1.35, endOutHit, true],
    ]) {
      const p = { x: ax + ux * sOff - uz * across, z: az + uz * sOff + ux * across, y: endPostY, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
      const sx0 = p.x, sz0 = p.z;
      net3.guardrails.blockBridge(p, 1 / 120);
      const d = Math.hypot(p.x - sx0, p.z - sz0);
      if (expectHit) assert.ok(d > 0.01, `bridge 45 ${label} collides (${d.toFixed(4)} m)`);
      else assert.equal(d, 0, `bridge 45 ${label} clears (${d.toFixed(4)} m)`);
    }
    // Isolated interior Warren diagonal, interior vertical post, interior standoff bracket, end-post standoff bracket,
    // and open truss-window gap probes (paired hit + clearance at exact rendered member edges).
    const smallSpec = { ...CAR_SPEC, height: 0.06, envelope: { ...CAR_SPEC.envelope, circles: [0], radius: 0.08, reach: 0.2 } };
    const tinySpec = { ...CAR_SPEC, height: 0.04, envelope: { ...CAR_SPEC.envelope, circles: [0], radius: 0.005, reach: 0.05 } };
    const deck45At = s => y0 + (y1 - y0) * (s / span);
    const yBase45 = PONY_TRUSS.chordSize * 0.5;
    const diagMidS = panel45 * 1.5, diagMidY = deck45At(diagMidS) + (yBase45 + h45) * 0.5;
    const diagOutClear = PONY_TRUSS.half + PONY_TRUSS.diagSize * 0.5 + smallSpec.envelope.radius + 0.02;
    const diagOutHit = PONY_TRUSS.half + PONY_TRUSS.diagSize * 0.5 + smallSpec.envelope.radius - 0.04;
    const postOutClear = PONY_TRUSS.half + PONY_TRUSS.postSize * 0.5 + smallSpec.envelope.radius + 0.02;
    const postOutHit = PONY_TRUSS.half + PONY_TRUSS.postSize * 0.5 + smallSpec.envelope.radius - 0.04;
    for (const [label, sPos, across, py, spec, expectHit] of [
      ['interior diagonal clear (2 cm outside 0.16 m face)', diagMidS, diagOutClear, diagMidY, smallSpec, false],
      ['interior diagonal contact', diagMidS, diagOutHit, diagMidY, smallSpec, true],
      ['open truss window gap between post 1 and diagonal 1', panel45 * 1.25, diagOutHit, deck45At(panel45 * 1.25) + yBase45 + 0.35, smallSpec, false],
      ['interior vertical post clear (2 cm outside 0.16 m face)', panel45, postOutClear, deck45At(panel45) + (yBase45 + h45) * 0.5, smallSpec, false],
      ['interior vertical post contact', panel45, postOutHit, deck45At(panel45) + (yBase45 + h45) * 0.5, smallSpec, true],
      ['interior standoff bracket contact (isolated between rail and post)', panel45, 2.0825, deck45At(panel45) + PONY_TRUSS.railHeight, tinySpec, true],
      ['gap beside interior standoff bracket', panel45 + 0.25, 2.0825, deck45At(panel45 + 0.25) + PONY_TRUSS.railHeight, tinySpec, false],
      ['start end-post standoff bracket contact', panel45 * ((PONY_TRUSS.railHeight - yBase45) / (h45 - yBase45)), 2.0825, deck45At(panel45 * ((PONY_TRUSS.railHeight - yBase45) / (h45 - yBase45))) + PONY_TRUSS.railHeight, tinySpec, true],
      ['finish end-post standoff bracket contact', span - panel45 * ((PONY_TRUSS.railHeight - yBase45) / (h45 - yBase45)), 2.0825, deck45At(span - panel45 * ((PONY_TRUSS.railHeight - yBase45) / (h45 - yBase45))) + PONY_TRUSS.railHeight, tinySpec, true],
      ['gap beside start end-post standoff bracket', panel45 * ((PONY_TRUSS.railHeight - yBase45) / (h45 - yBase45)) + 0.25, 2.0825, deck45At(panel45 * ((PONY_TRUSS.railHeight - yBase45) / (h45 - yBase45)) + 0.25) + PONY_TRUSS.railHeight, tinySpec, false],
    ]) {
      const p = { x: ax + ux * sPos - uz * across, z: az + uz * sPos + ux * across, y: py, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec };
      const sx0 = p.x, sz0 = p.z;
      net3.guardrails.blockBridge(p, 1 / 120);
      const d = Math.hypot(p.x - sx0, p.z - sz0);
      if (expectHit) assert.ok(d > 0.002, `bridge 45 ${label} collides (${d.toFixed(5)} m)`);
      else assert.equal(d, 0, `bridge 45 ${label} clears (${d.toFixed(5)} m)`);
    }
    // Gap between clipped members on Bridge 46 at 3x: at high top-chord elevation on a sloped span,
    // a car in the clear gap between the clipped top chord and the lower end does NOT hit invisible merged steel.
    {
      const r46 = net3.roads.find(x => x.id === 46);
      const [a6x, a6z] = r46.pts[0], [b6x, b6z] = r46.pts[r46.pts.length - 1];
      const d6x = b6x - a6x, d6z = b6z - a6z, span46 = Math.hypot(d6x, d6z), u6x = d6x / span46, u6z = d6z / span46, hdg46 = Math.atan2(d6x, -d6z);
      assert.ok(net3.deckHeight(a6x, a6z) !== null && net3.deckHeight(b6x, b6z) !== null, 'bridge 46 builds at 3x');
      const y60 = net3.bridgeElevation(46, 0), y61 = net3.bridgeElevation(46, 1);
      const h46 = ponyTrussHeight(span46);
      const gapS = 24.16, gapDeckY = y60 + (y61 - y60) * (gapS / span46);
      const gapY = gapDeckY + h46 + PONY_TRUSS.chordSize * 0.5 + 0.04;
      const gapAcross = PONY_TRUSS.clearHalf - CAR_SPEC.envelope.radius + 0.04;
      const gapProbe = { x: a6x + u6x * gapS - u6z * gapAcross, z: a6z + u6z * gapS + u6x * gapAcross, y: gapY, heading: hdg46, vx: -u6z * 4, vz: u6x * 4, speed: 0, spec: CAR_SPEC };
      const gx0 = gapProbe.x, gz0 = gapProbe.z, gvx0 = gapProbe.vx, gvz0 = gapProbe.vz;
      net3.guardrails.blockBridge(gapProbe, 1 / 120);
      assert.equal(gapProbe.x, gx0, 'bridge 46 3x probe in gap above sloped top chord is not pushed');
      assert.equal(gapProbe.z, gz0, 'bridge 46 3x probe in gap above sloped top chord is not pushed');
      assert.equal(gapProbe.vx, gvx0, 'bridge 46 3x probe in gap keeps exact vx');
      assert.equal(gapProbe.vz, gvz0, 'bridge 46 3x probe in gap keeps exact vz');
    }
    for (const child of [...net3.group.children]) child.geometry?.dispose();
  }
  // Unloaded banks: repeated collision calls during the same terrain revision do not keep re-sampling bank endpoints,
  // and advancing to a loaded revision retries once, builds the deck, and blocks an overlapping vehicle.
  {
    let surfaceCalls = 0;
    const coarseTerrain = {
      level: 5, manifest: mabouManifest, dataRevision: 1, exag: 1.5, seaLevel: -0.2, low: false,
      heightAt: (x, z) => realTerrain.heightAt(x, z),
      surfaceAt: (x, z) => { surfaceCalls++; const s = realTerrain.surfaceAt(x, z); return s ? { ...s, level: coarseTerrain.level } : null; },
      withContactHeight: (_, read) => read(), withGroundContact: (_, read) => read(),
    };
    const coarseNet = new Roads({ roads: tagged }, mabouManifest.village, coarseTerrain);
    const r45 = coarseNet.roads.find(x => x.id === 45);
    const [ax, az] = r45.pts[0], [bx, bz] = r45.pts[r45.pts.length - 1];
    const dx = bx - ax, dz = bz - az, span = Math.hypot(dx, dz), ux = dx / span, uz = dz / span;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, hdg = Math.atan2(dx, -dz);
    const probe = { x: mx - uz * 1.6, z: mz + ux * 1.6, y: 3.55, heading: hdg, vx: -uz * 4, vz: ux * 4, speed: 0, spec: CAR_SPEC };
    const startX = probe.x, startZ = probe.z;
    for (let i = 0; i < 120; i++) coarseNet.guardrails.block(probe, 1 / 120);
    assert.ok(surfaceCalls <= 2, `unloaded bridge banks sample at most once per revision (got ${surfaceCalls})`);
    assert.equal(probe.x, startX, 'unloaded bank does not push before deck exists');
    assert.equal(probe.z, startZ, 'unloaded bank does not push before deck exists');
    coarseTerrain.level = 8;
    coarseTerrain.dataRevision = 2;
    coarseNet.guardrails.block(probe, 1 / 120);
    assert.ok(Math.hypot(probe.x - startX, probe.z - startZ) > 0.1, 'loaded revision retries deck lookup and blocks overlapping vehicle');
    for (const child of [...coarseNet.group.children]) child.geometry?.dispose();
  }
  // Other Mabou bridges keep the generic modern deck.
  const otherBridge = net.roads.find(r => r.id === 50);
  assert.ok(otherBridge && !otherBridge.ponyTruss, 'Mabou Harbour Road bridge stays generic');
  assert.ok(net.deckHeight(otherBridge.pts[0][0], otherBridge.pts[0][1]) !== null);
  assert.ok(baselineNet.deckHeight(otherBridge.pts[0][0], otherBridge.pts[0][1]) !== null);
  const otherSpan = net.modern.spans.find(s => s.members.has(50));
  const otherBaseSpan = baselineNet.modern.spans.find(s => s.members.has(50));
  assert.equal(otherSpan.geometry.getAttribute('position').count, otherBaseSpan.geometry.getAttribute('position').count, 'Mabou Harbour Road bridge keeps exact generic ModernBridges geometry');
  for (const child of [...baselineNet.group.children]) child.geometry?.dispose();
  for (const child of [...net.group.children]) child.geometry?.dispose();
  // No bridge in any other installed area pack matches (including Highway 19 ids 45/46 in Judique and Canso Causeway).
  for (const dir of ['areas/judique', 'areas/porthood', 'areas/pointtupper', 'areas/westbay', 'areas/cansocauseway']) {
    if (!existsSync(`data/baked/${dir}/roads.json`)) continue;
    const d = read(dir, 'roads');
    assert.deepEqual(d.roads.map(littleMabouPonyTruss).filter(r => r.ponyTruss), [], `${dir} has no Little Mabou pony truss`);
  }
  console.log('PASS Little Mabou Road steel pony-truss bridges (ids 45 and 46; exact baseline deck physics, vertical rail bounds, solo+fleet Towing)');
}
console.log('PASS Little Mabou homes, shed and marsh rail; access and bridge exclusions');
console.log('PASS two Highway 19 aprons both land packs, gravel driveway, hillside gravel, building batches and three view starts');
