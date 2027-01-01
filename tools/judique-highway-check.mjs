// Check the Judique profiles against the installed roads, including the two West Bay joins.
import assert from 'node:assert/strict';
import { png } from './quarry-height-read.mjs';
import { readFileSync } from 'node:fs';
import { RoadPaint } from '../web/src/road-paint.ts';
import { Roads } from '../web/src/roads.ts';
import { JudiqueVillageSite } from '../web/src/judique-village-site.ts';
import { judiqueTurns } from '../web/src/judique-turns.ts';
import { judiqueHighway, judiqueGuardrails, highway19Signs, shoreSigns, inlandSigns, judiqueVerges, paintLocalBridges, shoreArmour } from '../web/src/judique-highway.ts';
import { OBSERVED_ROAD_SIGNS, resolveObservedSigns } from '../web/src/road-signs.ts';
import { Matrix4, Texture, TextureLoader, Vector3 } from '../web/node_modules/three/build/three.module.js';
import { Streams } from '../web/src/streams.ts';
import { Terrain, paintSiteSurface, drawnRoadBytes } from '../web/src/terrain.ts';
import { nearestPoint } from '../web/src/cemetery-rules.ts';
import { railOffset, railPoint, roadLength } from '../web/src/guardrail-rules.ts';
import { laneAt } from '../web/src/through-lanes.ts';
import { applyObservedGuardrails } from '../web/src/observed-guardrails.ts';
import { buildTourGraph } from '../web/src/tour-rules.ts';
import { VILLAGE_ITEMS } from '../web/src/judique-village-site.ts';

const read = file => JSON.parse(readFileSync('data/baked/areas/judique/' + file + '.json'));
const { roads } = read('roads'), { village } = read('manifest'), props = read('props');
const road = id => roads.find(r => r.id === id);
const original = structuredClone({ roads, props });
const local = ([e, n]) => [e - village[0], village[1] - n];
const world = roads.map(r => ({ ...r, pts: r.pts.map(local) }));
const all = OBSERVED_ROAD_SIGNS.concat(highway19Signs);
const before = resolveObservedSigns(world, village, true);
const after = resolveObservedSigns(world, village, true, all);
assert.deepEqual(after.slice(0, before.length), before, 'keep each existing approach');
assert.equal(after.length - before.length, 26);
assert.equal(resolveObservedSigns(world, village, false, all).length, 0);
const [lookoff, ...guides] = after.slice(before.length);
assert.equal(lookoff.roadId, 815);
assert.equal(lookoff.entry.text, "Christy's Look-Off\nCeilidh Coastal Trail");
assert.ok(lookoff.twoPost && Math.hypot(lookoff.x - lookoff.cx, lookoff.z - lookoff.cz) > 5.5);
assert.equal(guides.length, 25);
const trail = guides.filter(s => s.roadId === 39 && s.entry.text.includes('Coastal Trail'));
assert.equal(trail.length, 1);
assert.deepEqual(trail[0].entry.at, [617537.1, 5083693.15]);
assert.equal(trail[0].entry.bearing, 221);
for (const sign of guides) {
  assert.equal(road(sign.roadId).name, 'Highway 19');
  const dx = sign.x - sign.cx, dz = sign.z - sign.cz;
  assert.ok(dx * Math.cos(sign.yaw) - dz * Math.sin(sign.yaw) > road(sign.roadId).halfWidth + 2);
  assert.equal(sign.twoPost, sign.width > 1.35);
  const [musicX, musicZ] = local(VILLAGE_ITEMS.musicSign);
  assert.ok(Math.hypot(musicX - sign.x, musicZ - sign.z) > sign.width / 2 + 2.5, 'clear the music centre sign');
  for (const obj of [...props.poles, ...props.mailboxes]) {
    const [x, z] = local([obj.x, obj.y]);
    assert.ok(Math.hypot(x - sign.x, z - sign.z) > sign.width / 2 + .6, 'clear both sign posts');
  }
}
for (const name of ['Keltic Dr', 'Hillsdale Rd', 'Baxters Cove', 'Shore Rd', 'Campbell Rd', 'Rear Intervale Rd']) {
  const pair = guides.filter(s => s.entry.text.includes(name));
  assert.equal(pair.length, 2, name);
  assert.ok(Math.cos(pair[0].yaw - pair[1].yaw) < -.85, name + ' faces both approaches');
}
assert.ok(guides.some(s => s.entry.text === 'Judique' && s.roadId === 42 && s.twoPost));
assert.ok(guides.some(s => s.entry.text === 'Port Hood 17\nMabou 28\nInverness 52'));

const signed = resolveObservedSigns(world, village, true, all.concat(shoreSigns));
assert.deepEqual(signed.slice(0,after.length), after);
const shorePanels = signed.slice(after.length);
assert.equal(shorePanels.length, 11);
assert.equal(shorePanels.filter(p => p.entry.symbol === 'trail-crossing').length, 2);
assert.equal(shorePanels.filter(p => p.entry.kind.startsWith('hazard')).length, 4);
assert.equal(shorePanels.filter(p => p.entry.text?.includes('tonnes')).length, 2);
assert.ok(shorePanels.some(p => p.entry.text === 'Welcome to Judique' && p.twoPost));
assert.ok(shorePanels.some(p => p.entry.kind === 'stop' && p.roadId === 105));
for (const sign of shorePanels) {
  assert.ok([104,105].includes(sign.roadId));
  for (const r of world) for (let j=1; j<r.pts.length; j++) {
    const [x,z] = nearestPoint([sign.x,sign.z], r.pts[j-1], r.pts[j]);
    assert.ok(Math.hypot(x-sign.x,z-sign.z) > r.halfWidth + .45, 'clear every road and trail');
  }
  for (const p of props.poles.concat(props.mailboxes)) {
    const [x,z] = local([p.x,p.y]);
    assert.ok(Math.hypot(x-sign.x,z-sign.z) > sign.width/2 + .5, 'keep poles and boxes accessible');
  }
}

const inland = resolveObservedSigns(world, village, true, all.concat(shoreSigns, inlandSigns));
assert.deepEqual(inland.slice(0, signed.length), signed);
const panels = inland.slice(signed.length);
assert.equal(panels.length, inlandSigns.length);
const eastGuide = shorePanels.find(s => s.entry.kind === 'highway-guide');
const westGuide = panels.find(s => s.roadId === 49 && s.entry.kind === 'highway-guide');
assert.ok(westGuide.entry.text.startsWith('19 SOUTH\n← Judique') && westGuide.entry.text.endsWith('Margaree Forks →'));
assert.ok(eastGuide.entry.text.startsWith('19 NORTH\n← Port Hood') && eastGuide.entry.text.includes('← Mabou'));
assert.ok(Math.cos(westGuide.yaw - eastGuide.yaw) < -.95 && westGuide.twoPost && eastGuide.twoPost);
assert.ok(!resolveObservedSigns(world.filter(r => r.id !== 49), village, true, [westGuide.entry]).length);
const intervalGuide = panels.find(s => s.roadId === 91 && s.entry.kind === 'highway-guide');
assert.ok(intervalGuide.twoPost && intervalGuide.entry.text === westGuide.entry.text);
assert.ok(Math.cos(intervalGuide.yaw - westGuide.yaw) > .82);
assert.ok(!resolveObservedSigns(world.filter(r => r.id !== 91), village, true, [intervalGuide.entry]).length);
const gravelGuide=panels.find(s=>s.roadId===91 && s.entry.kind==='guide');
assert.ok(gravelGuide && !gravelGuide.twoPost && gravelGuide.entry.text==='← Gussieville Rd');
assert.ok(Math.abs(gravelGuide.yaw + 222*Math.PI/180)<.001,'face the bend from the eastern approach');
const lastBend=panels.filter(s=>s.roadId===91 && s.entry.kind==='warning');
assert.equal(lastBend.length,1);
const [curve]=lastBend;
assert.ok(curve.entry.symbol==='curve-left' && !curve.entry.plaque && !curve.twoPost);
assert.equal(curve.yaw,-63*Math.PI/180);
const [curveX,curveZ]=local(at(91,1794.72,3.73));
assert.ok(Math.hypot(curve.x-curveX,curve.z-curveZ)<.05,
  'left curve warning on the right shoulder before the last bend');
assert.equal(resolveObservedSigns(world.filter(r=>r.id!==91),village,true,[curve.entry]).length,0);
const mountainPanels = panels.filter(s=>s.entry.road==='Glendale Mountain Road');
assert.equal(mountainPanels.length,1,'no duplicate freestanding panels at the brook');
assert.ok(mountainPanels.some(s=>s.roadId===25 && s.entry.symbol==='uneven-road' && s.entry.colour==='orange'));
const highwayBoards = panels.filter(s => s.entry.road === 'Highway 105');
assert.equal(highwayBoards.length, 17);
assert.equal(highwayBoards.filter(s => s.entry.reverseChevron).length, 3);
assert.equal(highwayBoards.filter(s => s.entry.kind === 'chevron-right').length, 5);
assert.ok(highwayBoards.some(s => s.entry.symbol === 'right-lane-ends'));
assert.deepEqual(new Set(highwayBoards.map(s => s.roadId)), new Set([33,34]));
for (const text of ['EXIT 2','Riverside Rd.', 'Glendale Mtn.', 'Cameron Mtn.', 'MacInnis Rd.']) {
  const pair = highwayBoards.filter(sign => sign.entry.text?.includes(text));
  assert.equal(pair.length, 2);
  assert.ok(Math.cos(pair[0].yaw - pair[1].yaw) < -.55, 'opposite approaches for ' + text);
}
assert.equal(resolveObservedSigns(world, village, false, inlandSigns).length, 0);
const stops = panels.filter(s => s.entry.kind === 'stop');
const stopBearings=[[14,318],[30,317],[51,276],[77,232],[85,350],[102,258]];
assert.deepEqual(stops.map(s => s.roadId).sort((a,b)=>a-b), stopBearings.map(([id])=>id));
for (const [id,bearing] of stopBearings) {
  assert.equal(stops.find(s=>s.roadId===id).yaw, -bearing * Math.PI / 180, 'face the stop on '+id);
  assert.deepEqual(resolveObservedSigns(world.filter(r=>r.id!==id),village,true,inlandSigns)
    .filter(s=>s.entry.kind==='stop').map(s=>s.roadId).sort((a,b)=>a-b),
    stopBearings.map(([k])=>k).filter(k=>k!==id), 'no stray stop on another arm');
}
const flyerPanels=panels.filter(p=>p.entry.road==='Judique Flyer Trail');
assert.deepEqual(flyerPanels.map(p=>p.roadId),[998,998,998,998,1000,1000,1000]);
assert.ok(flyerPanels[0].entry.text==="CAMERON'S\nPOND" && !flyerPanels[0].twoPost);
assert.equal(flyerPanels.filter(p=>p.entry.symbol==='narrow-bridge').length,2);
const riversidePanels=panels.filter(p=>p.roadId===102);
assert.equal(riversidePanels.length,6);
const blades=riversidePanels.filter(s=>s.entry.singlePost);
assert.deepEqual(blades.map(s=>s.entry.text),['← Maple Brook Rd','Maple Brook Rd →','Moidart Rd']);
assert.ok(Math.cos(blades[1].yaw-blades[0].yaw)<-.95,'face the two approaches to Maple Brook');
for (const sign of blades.slice(0,2)) {
  assert.ok(!sign.twoPost && sign.entry.side===1);
  for (const p of props.poles.concat(props.mailboxes)) {
    const [x,z]=local([p.x,p.y]);
    assert.ok(Math.hypot(sign.x-x,sign.z-z)>1.35,'leave the Maple Brook guides clear of poles and boxes');
  }
}
assert.ok(riversidePanels.some(p=>p.entry.symbol==='stop-ahead'));
const across105=riversidePanels.find(p=>p.entry.kind==='highway-guide');
assert.equal(across105.entry.text,'105 WEST\n← Port Hawkesbury\n-\n105 EAST\nWhycocomagh →');
assert.equal(stops.filter(p=>p.roadId===18).length,0,'the first stop is for the road to the highway');
const gussie = panels.filter(s=>s.entry.road==='Gussieville Road' && s.entry.kind==='warning');
assert.deepEqual(gussie.map(s=>[s.roadId,s.entry.symbol]),[[29,'turn-right'],[29,'pavement-ends'],[30,'reverse-left']]);
assert.deepEqual(gussie.map(s=>s.entry.plaque),['50 km/h',undefined,'45 km/h']);
assert.equal(gussie[0].entry.colour,'yellow');
assert.equal(gussie[0].yaw,-355*Math.PI/180);
assert.ok(!resolveObservedSigns(world.filter(r=>r.id!==29), village, true, [gussie[0].entry]).length,
  'keep the right turn on the paved approach');
assert.ok(Math.hypot(gussie[0].x-gussie[0].cx,gussie[0].z-gussie[0].cz)<7.6,
  'keep the sign near the right shoulder');
for(const sign of gussie) for(const p of props.poles.concat(props.mailboxes)) {
  const [x,z]=local([p.x,p.y]);
  assert.ok(Math.hypot(sign.x-x,sign.z-z)>1.35,'separate signs and posts on Gussieville');
}
for (const sign of panels) {
  for (const r of world) for (let j = 1; j < r.pts.length; j++) {
    const [x,z] = nearestPoint([sign.x,sign.z], r.pts[j-1], r.pts[j]);
    assert.ok(Math.hypot(x-sign.x,z-sign.z) > r.halfWidth + .45, 'clear every road and trail');
  }
}

function at(id, m, right = 0) {
  const { pts } = road(id);
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i - 1], dx = pts[i][0] - x, dy = pts[i][1] - y;
    const length = Math.hypot(dx, dy);
    if (m <= length) return [x + (m * dx + right * dy) / length, y + (m * dy - right * dx) / length];
    m -= length;
  }
  assert.fail('Probe outside the measured road');
}

for (const low of [false, true]) {
  const plan = judiqueHighway(roads, village, low);
  const { field, paint } = plan;
  const onRoad = (...args) => field.surface(...local(at(...args)));
  const apron = (...args) => plan.entrance.surface(...local(at(...args)));
  const fixtures = plan.roadside(props);
  for (const s of riversidePanels) {
    for (const sample of [plan.riverside,field]) {
      const p=sample.surface(s.x,s.z);
      assert.ok(!p || p.dist-p.half>.82,'Riverside signs clear of the paved flare and highway');
    }
  }
  const side = (m, d) => plan.riverside.surface(...local(at(102, m, d)));
  for (const [m,d] of [[8,-9], [9,9], [11,-9], [12,9], [16,-5.4], [21,5]]) {
    const s = side(m, d);
    assert.ok(s && s.kind === 2 && s.half > s.dist, 'paved turning room at ' + [m,d]);
    assert.ok(plan.excludesTree(...at(102, m, d)));
  }
  for (let m = 287; m < 326; m += .25) for (let d = 3; d < 6; d += .25) {
    assert.equal(plan.riverside.surface(...local(at(33,m,d))),null,'through lane owns the highway');
  }
  // At this cell the road bake has the side lane's half width with the
  // highway still on either side. Exercise both layers, in terrain order.
  const cell=local([630366,5071297]), crossing=new Uint8ClampedArray([129,60,2,255]);
  for (const layer of [field,plan.riverside]) {
    const p=layer.surface(...cell,0,8);
    if(p)paintSiteSurface(crossing,0,p,128,.1,.05);
  }
  assert.deepEqual([...crossing.slice(0,3)],[187,121,2],'retain the through lane at the join');
  assert.equal(side(39,0), null, 'finish before Dans Lane');
  for (const id of [33,102]) {
    const changed = roads.map(r => r.id === id ? { ...r, halfWidth: 3.2 } : r);
    const other = judiqueHighway(changed, village, low);
    assert.ok(!other.riverside && !other.paint.some(p => p.street === 'Riverside Road/102'));
    assert.deepEqual(other.roadside(props).poles.filter(p => p.road === 102),props.poles.filter(p => p.road === 102));
  }
  for (const s of highwayBoards) {
    const offset = (s.x - s.cx) * Math.cos(s.yaw) - (s.z - s.cz) * Math.sin(s.yaw);
    assert.ok(offset * s.entry.side > 6.6, 'face the correct side at ' + s.entry.at);
    for (const shift of [-.5, 0, .5]) {
      const x = s.x + shift * s.width * Math.cos(s.yaw), z = s.z - shift * s.width * Math.sin(s.yaw);
      const ground = field.surface(x,z);
      assert.ok(!ground || ground.dist > ground.half + .75, 'clear the extra lanes at ' + s.entry.at);
      for (const p of fixtures.poles.concat(fixtures.mailboxes)) {
        const [a,b] = local([p.x,p.y]);
        assert.ok(Math.hypot(a-x,b-z) > .75, 'sign separate from utility and mail posts');
      }
    }
  }
  assert.ok(!judiqueHighway(roads.filter(r => r.id !== 95), village, low).entrance);
  for (let m = 3600; m < 3650; m += .5) {
    for (let d = -4.8; d < 7.5; d += .25) {
      const s = onRoad(34, m, d);
      if (s && s.dist <= s.half) assert.equal(apron(34, m, d), null, 'never put gravel on the passing lane');
    }
  }
  for (const [m, offset] of [[8.6, 2.9], [12, -4.5], [14, -4.2], [15.2, -4.05], [20, -3.2]]) {
    const s = apron(95, m, offset);
    assert.equal(s.kind, 3);
    assert.ok(s.dist < s.half);
    assert.ok(plan.excludesTree(...at(95, m, offset)));
  }
  assert.equal(apron(95, 69, 0), null, 'end of the flare');
  for (const p of props.poles.filter(p => p.road === 95 || p.road === 34)) {
    const s = plan.entrance.surface(...local([p.x, p.y]));
    assert.ok(!s || s.dist - s.half > .75, 'poles outside the gravel');
  }
  for (const p of [[35, 139], [35, 154], [35, 440], [37, 16], [33, 3], [33, 2710], [36, 14],
    [34, 6], [34, 2012], [34, 2025], [34, 2054], [34, 5043], [34, 5057], [34, 5150], [39, 300]]) {
    assert.equal(onRoad(...p), null, 'leave deck, crossing or other road intact at ' + p);
  }
  for (const [id, m, right, left] of [[33, 105, 4.2, -4.2], [33, 356, 6.04, -6.04],
    [34, 2970, 7.87, -4.42], [34, 3200, 6.47, -5.97], [34, 4870, 7.47, -8.93]]) {
    for (const offset of [left, right]) {
      const s = Math.sign(offset), p = at(id, m, offset - s * .2);
      const surface = field.surface(...local(p));
      assert.equal(surface.kind, 2);
      assert.ok(Math.abs(surface.half - surface.dist - .2) < .04, 'asymmetric edge at ' + p);
      assert.ok(field.excludesTree(...p));
      assert.ok(!field.excludesTree(...at(id, m, offset + s * .4)));
    }
  }
  // The renderer groups spans by street and station. Equal distances on different
  // pieces must remain separate, even when the road has a single name.
  assert.deepEqual(new Set(paint.map(p => p.street)),
    new Set(['Highway 105/35', 'Highway 105/33', 'Highway 105/34', 'Riverside Road/102']));
  for (const shape of paint) for (const point of shape.points) {
    const surface = (shape.street === 'Riverside Road/102' ? plan.riverside : field).surface(...local(point));
    if (!surface && shape.street === 'Highway 105/34' && shape.station >= 2039 && shape.station <= 2059) {
      const path = road(34).pts.slice(502,524);
      const gap = Math.min(...path.slice(1).map((p,i) => {
        const [e,n] = nearestPoint(point,path[i],p);
        return Math.hypot(point[0]-e,point[1]-n);
      }));
      assert.ok(gap < road(34).halfWidth - .45, 'stripe stays inside the original shoulder past the brook');
    } else assert.ok(surface && surface.half - surface.dist > .45, 'stripe inside both shoulders');
  }
  const marks = (id, m, span, colour) => paint.filter(p => p.street === 'Highway 105/' + id &&
    p.colour === colour && Math.abs(p.station - m) < span);
  assert.equal(marks(33, 306, 15, 'yellow').length, 0, 'Riverside pocket opens into the turn');
  assert.ok(marks(33,248,2,'yellow').length>=4 && marks(33,435,2,'yellow').length>=4, 'both ends of the turn are hatched');
  assert.ok(marks(34,2049,4,'yellow').length>=2, 'continue past the brook on the original road');
  for (const m of [323.5,339.5,355.5]) assert.ok(marks(33, m, 1, 'white').length >= 4, 'turn arrow at ' + m);
  assert.ok(paint.some(p=>p.street==='Highway 105/33' && p.colour==='yellow' && Math.abs(p.station-540)<.6),
    'the last set of diagonal bars extends past the exit panel');
  assert.ok(marks(34, 4810, 15, 'white').some(p => p.points.some(pair => {
    const s = field.surface(...local(pair));
    return s.half - s.dist > 2;
  })), 'extra lane divider on the climb');

  const routed = applyObservedGuardrails(roads, true, judiqueGuardrails);
  const prior = routed.slice();
  plan.applyToRoads(routed);
  assert.deepEqual(routed.filter((r, i) => r !== prior[i]).map(r => r.id).sort((a,b) => a-b), [4, 13, 28, 33, 34, 35, 36, 37, 40, 55, 111, 1000]);
  assert.deepEqual(routed.filter(r => r.throughLanes && [33,34,35,36,37].includes(r.id)).map(r => r.id).sort(), [33, 34]);
  for (const id of [35,37,33,36,34]) {
    const r = routed.find(p => p.id === id);
    assert.equal(r.bridgeEdge, 2.4);
    assert.equal(r.pts, road(id).pts);
    assert.equal(r.halfWidth, road(id).halfWidth);
    assert.equal(r.bridge, road(id).bridge);
  }
  for (const edit of [{ bridge:false }, { halfWidth:3.1 }, { pts:road(36).pts.slice(1) },
    { name:'Another road' }, { pavement:'gravel' }]) {
    const other = prior.map(r => r.id === 36 ? { ...r, ...edit } : r);
    plan.applyToRoads(other);
    assert.ok(other.every(r => !r.bridgeEdge), 'skip a changed bridge chain');
  }
  for (const [id, m] of [[35,431], [33,13], [33,2699], [34,14], [34,1998], [34,2061]]) {
    for (const colour of ['yellow','white']) assert.ok(marks(id,m,4,colour).length, 'join the deck on road '+id);
  }
  for (const r of routed.filter(r => [33, 34].includes(r.id))) {
    assert.equal(r.pts, road(r.id).pts);
    for (const reverse of [false, true]) for (const [m] of r.throughLanes) {
      const side = laneAt(r.throughLanes, m, reverse) * (reverse ? -1 : 1);
      const surface = onRoad(r.id, m, side);
      if (surface) assert.ok(surface.half - surface.dist >= 1.5);
    }
  }
  const graph = buildTourGraph(routed.filter(r => [33, 102].includes(r.id))
    .map(r => ({ ...r, pts: r.pts.map(local) })));
  const approach = graph.edges.find(e => e.roadId === 33 && e.exit?.includes('Riverside Road') && e.length > 1100);
  assert.ok(approach, 'southbound fork on the installed road');
  assert.equal(approach.approachLane(approach.length - 25), 0);
  assert.ok(approach.throughLane(approach.length - 25) > 3.5);

  const junctions = plan.turns;
  assert.equal(junctions.sites.length, 37);
  // The Maple Brook arm tapers back to gravel. It must not paint across
  // the centre of Highway 105 or reach either of the nearest poles.
  const mapleRoads = [road(76),road(89),road(34)];
  const corner = lines => judiqueTurns(lines,village,lines[2]).sites;
  const maple = corner(mapleRoads);
  assert.equal(maple.length,1);
  const spur = (e,n) => maple[0].surface(...local([630000+e,5074000+n]));
  for (const xy of [[881.17,848.15],[880.17,847.5],[874.85,840.48],[875.89,843.28]]) {
    const contact = spur(...xy);
    assert.ok(contact && contact.kind===2 && contact.dist<contact.half && contact.replaceRoad,'Maple Brook turn '+xy);
  }
  assert.equal(spur(898,846.3)?.kind,3,'back to gravel past the paved approach');
  for (const xy of [[882.92,850.11],[867.89,848.4],[871.81,842.74],[902,847],[872,836.2],[893,850.5]]) {
    assert.equal(spur(...xy),null,'preserve highway, adjacent ground and poles '+xy);
  }
  for (const [i,r] of mapleRoads.entries()) {
    const pts = r.pts.slice(), index = [pts.length-4,1,516][i];
    pts[index] = [pts[index][0]+.25,pts[index][1]];
    for (const edit of [{bridge:true},{washboard:true},{correction:'replaced'},{halfWidth:7},{name:'changed'},
      {pts:r.pts.slice(1,5)},{pts},{turnLanes:[]},{openRange:[0,1]},{pavement:'gravel'},{tourRoute:false}]) {
      const lines = mapleRoads.slice();
      lines[i] = {...r,...edit};
      assert.equal(corner(lines).length,0,'leave a changed crossing alone');
    }
  }
  const edge = judiqueTurns([road(29),road(30)],village).sites;
  assert.equal(edge.length,1);
  for(const side of [-2.1,0,2.1])for(let m=-7;m<9;m+=.25) {
    const p=edge[0].surface(...local(m<0?at(29,1113.862+m,side):at(30,m,side)));
    assert.ok(p&&p.half-p.dist>.47 && (Math.abs(m)<.11||p.kind===(m>0?3:2)),'smooth transition at '+[side,m]);
  }
  assert.equal(edge[0].surface(...local(at(30,31,-6))).kind,3,'turnout after the line');
  assert.equal(edge[0].surface(...local(at(30,31,-12))),null,'leave the far bank alone');
  for (const id of [29,30]) for(const change of [{kind:1},{bridge:true},{pts:[]}]) {
    const lines=[29,30].map(i=>i===id?{...road(i),...change}:road(i));
    assert.equal(judiqueTurns(lines,village).sites.length,0,'leave a new paving limit alone');
  }
  for(const [main,side,station] of [[91,30,1467.52],[102,18,0],[102,85,0],[102,77,0],[102,564,0]]) {
    const ways=[road(main),road(side)], sites=judiqueTurns(ways,village).sites;
    assert.equal(sites.length,1,'one flared T at '+side);
    for (const [m,span] of [[5,4.3],[11,2.7],[19,2.1]]) for (const x of [-span,0,span]) {
      const p=sites[0].surface(...local(at(side,station?station-m:m,x)));
      assert.ok(p && p.dist<=p.half-.14 && (m===5 || p.kind===3),'open across the turn at '+[side,m,x]);
    }
    // Check the packed distance on either side of the lip. The drawing
    // channel can move the seam but cannot widen or reclassify the road.
    const join=road(side).pts.at(station ? -1 : 0);
    const mainRoad=road(main);
    const distance=([a,b],[x,y])=>Math.hypot(a-x,b-y);
    let near=Infinity,along=0,run=0;
    for(let i=1;i<mainRoad.pts.length;i++) {
      const a=mainRoad.pts[i-1],b=mainRoad.pts[i],q=nearestPoint(join,a,b);
      if(distance(join,q)<near){near=distance(join,q);along=run+distance(a,q);}
      run+=distance(a,b);
    }
    for(const d of [1.6,2.45,3.45,4.6]) {
      const f=sites[0].surface(...local(at(main,along,(side===30||side===85)?d:-d)));
      const bytes=new Uint8ClampedArray(4);
      paintSiteSurface(bytes,0,f,128,.1,.05);
      const drawn=drawnRoadBytes(bytes);
      assert.equal(drawn[2],d>3?3:130);
      assert.ok(Math.abs((drawn[3]-128)/16-(d-3))<.07,'signed distance at gravel lip on '+side);
      assert.deepEqual(drawn, new Uint8Array(bytes));
    }
    for (const sign of stops.filter(s=>s.roadId===side)) {
      const p=sites[0].surface(sign.x,sign.z);
      assert.ok(!p||p.dist-p.half>.85,'stop is outside the graded edge');
    }
    const roadside=plan.roadside(new JudiqueVillageSite(village).adjustProps(props));
    for(const p of roadside.poles.concat(roadside.mailboxes)) {
      const [x,z]=local([p.x,p.y]),[x0,z0,x1,z1]=sites[0].box;
      if(x<x0||x>x1||z<z0||z>z1)continue;
      const q=sites[0].surface(x,z);
      assert.ok(!q || q.dist-q.half>.8,'leave the entrance clear of roadside posts on '+side);
    }
    for(const which of ways)for(const change of [{kind:1},{pts:[]},{correction:'new'},{bridge:true}]) {
      const stale=ways.map(r=>r===which?{...r,...change}:r);
      assert.equal(judiqueTurns(stale,village).sites.length,0,'skip changed corner on '+side);
    }
  }
  for (const [i,s] of [[18,64],[77,503]]) {
    const mouth=judiqueTurns([road(i),road(102)],village).sites[0];
    assert.ok(mouth.surface(...local(at(102,s,3.38))).dist<3,'extra pavement beyond '+i);
    assert.equal(mouth.surface(...local(at(102,s+26,3.38))),null,'no change to the rest of Riverside');
  }
  const willow=judiqueTurns([road(564),road(102)],village).sites[0];
  assert.ok(willow.surface(...local(at(102,879,3.19))).dist<3,'sealed edge opposite the uphill entrance');
  for(const [m,d] of [[861,3.19],[903,3.19],[879,6.15]])assert.equal(willow.surface(...local(at(102,m,d))),null);
  assert.equal(willow.surface(...local(at(564,36))).kind,3);
  assert.equal(willow.surface(...local(at(564,49))).kind,4);
  assert.equal(willow.surface(...local(at(564,58))),null);
  const yRoads=[road(49),road(29),road(51)],fork=judiqueTurns(yRoads,village).sites;
  assert.equal(fork.length,1);
  for(const [id,m,kind] of [[49,2219,2],[29,5,2],[51,9,2],[51,19,3]]) {
    for(const d of [-2,0,2]){
      const p=fork[0].surface(...local(at(id,m,d)));
      assert.ok(p && p.kind===kind && p.half-p.dist>.56, 'continuous surface at the Y on '+[id,m,d]);
    }
  }
  const sideStop=stops.find(s=>s.roadId===51);
  const stopSide=fork[0].surface(sideStop.x,sideStop.z);
  assert.ok(!stopSide||stopSide.dist-stopSide.half>.83,'stop above the edge of the fan');
  for(const s of fixtures.poles.filter(p=>[29,49,51].includes(p.road))) {
    const p=fork[0].surface(...local([s.x,s.y]));
    assert.ok(!p || p.dist-p.half>.81,'clear both corners and the crossing pole');
  }
  for(const skip of yRoads)for (const change of [{correction:'new'},{bridge:true},{pts:[]}]) {
    const stale=yRoads.map(r=>r===skip?{...r,...change}:r);
    assert.equal(judiqueTurns(stale,village).sites.length,0,'skip an updated hillside fork');
  }
  const turnout = judiqueTurns([road(25),road(27),road(563)],village).sites;
  assert.equal(turnout.length,1);
  const top=turnout[0];
  for (const [id,m,d,kind] of [[25,449,0,2],[25,449,5,3],[25,457,-2.4,2],[27,3,-2.5,3],[27,3,2.5,3],
    [563,797,0,3],[563,784,0,4]]) {
    const s=top.surface(...local(at(id,m,d)));
    assert.ok(s && s.kind===kind && s.half-s.dist>.28, 'surface at the upper turnout '+[id,m,d]);
  }
  for (let m=784; m<=797; m+=.25) {
    const a=top.surface(...local(at(563,m))), b=top.surface(...local(at(563,m+.25)));
    assert.ok(a && b && Math.abs(a.half-b.half)<.075 && a.half-a.dist>1.42,
      'the taper must not step between road and track samples');
  }
  for (const p of fixtures.poles.filter(p=>p.road===25||p.road===27)) {
    const q=top.surface(...local([p.x,p.y]));
    assert.ok(!q || q.dist-q.half>.8,'the turnout clears the poles');
  }
  for (const id of [25,27,563]) for (const change of [{kind:5},{bridge:true},{pts:road(id).pts.slice(1)}]) {
    const lines=[25,27,563].map(i=>i===id?{...road(i),...change}:road(i));
    assert.equal(judiqueTurns(lines,village).sites.length,0,'skip a changed mountain approach');
  }
  const finish=judiqueTurns([road(97),road(98),road(866)],village,undefined,low);
  assert.equal(finish.sites.length,1);
  const endSite=finish.sites[0];
  for (const [m,kind] of [[.5,2],[8,2],[18,2],[21,2],[23,3],[25,3]]) for (const d of [-2,0,2]) {
    const patch=endSite.surface(...local(at(98,m,d)));
    assert.ok(patch?.kind===kind && patch.dist<=patch.half-.5 && patch.replaceRoad);
  }
  assert.equal(endSite.surface(...local(at(98,29,0))),null);
  assert.equal(endSite.surface(...local(at(866,6,0)))?.kind,4,'keep the track unpaved');
  assert.equal(endSite.surface(...local(at(866,25,0))),null);
  for (const side of [-1,0,1]) for (let m=0; m<=23; m+=.25) {
    const s=endSite.surface(...local(at(866,m,side)));
    assert.ok(s && s.dist<=s.half-.4,'keep the turnout connected');
  }
  const pole=endSite.surface(...local([618705.324,5081316.171]));
  assert.ok(!pole || pole.dist>pole.half+1.2,'west pole stays in the verge');
  for(const change of [{kind:5},{halfWidth:2},{pts:road(866).pts.slice(1)}]){
    const stale=judiqueTurns([road(97),road(98),{...road(866),...change}],village);
    assert.equal(stale.sites.length+stale.paint.length,0);
  }
  assert.ok(finish.paint.length>12 && finish.paint.every(p=>p.worn&&p.colour==='yellow'));
  for(const shape of finish.paint)for(const p of shape.points){
    const s=endSite.surface(...local(p));
    if (s) assert.equal(s.kind,2);
    else assert.ok(p[0]<618702,'the only overlap is an existing paved road');
  }
  for(const change of [{bridge:true},{washboard:true},{kind:4},{pts:road(98).pts.slice(1)}]){
    const stale=judiqueTurns([road(97),{...road(98),...change},road(866)],village);
    assert.equal(stale.sites.length+stale.paint.length,0);
  }
  // The two tracks are already connected. Check across each join on both sides of the track,
  // including the approach before the crossing and the curve back out to Shore Road.
  const openings=[[919,0,104,926],[919,22,104,917],[583,0,104,108],[583,32,1002,78]];
  for (const [index,[id,i,j,k]] of openings.entries()) {
    const site = junctions.sites[16+index], {pts} = road(id);
    assert.equal(site.surface(...local(road(j).pts[k]))?.kind, road(j).kind);
    for (const next of [pts[i-1], pts[i+1]].filter(Boolean)) {
      const [e,n]=pts[i], length=Math.hypot(next[0]-e,next[1]-n);
      const dx=(next[0]-e)/length, dy=(next[1]-n)/length;
      for(let d=0;d<=3.25;d+=.25)for(const off of [-1,0,1]){
        const p=[e+dx*d+dy*off,n+dy*d-dx*off], s=site.surface(...local(p));
        if (s) assert.ok(s.replaceRoad && s.dist <= s.half-.35,'keep the shared driving surface on '+id);
        else assert.ok(d>2.4,'the opening has no gap');
      }
    }
    for(const [victim,change] of [[id,{name:'named'}],[id,{halfWidth:2}],[j,{bridge:true}],[j,{pts:road(j).pts.slice(1)}]]){
      const input=[road(j),road(id)].map(q=>q.id===victim?{...q,...change}:q);
      assert.equal(judiqueTurns(input,village).sites.length,0,'skip an updated opening');
    }
  }
  // The Flyer follows the outer edge of a lawn. A straight line puts the path through the trees.
  const flyer = routed.find(r => r.id === 1000), bend = junctions.sites.at(-1), originalTrail = road(1000);
  assert.deepEqual(flyer.pts.slice(0,11), originalTrail.pts.slice(0,11));
  assert.deepEqual(flyer.pts.slice(-25), originalTrail.pts.slice(-25));
  assert.equal(flyer.kind, 5);
  assert.equal(flyer.halfWidth, 1.6);
  assert.ok(!flyer.tourRoute);
  assert.equal(bend.surface(...local([617426,5083562.94])).kind,0,'remove the old strip');
  assert.equal(bend.surface(...local([617425,5083585])).kind,5);
  for (const [i, p] of flyer.pts.entries()) {
    if (i<=10 || i>=flyer.pts.length-24) {
      if (i!==10 && i!==flyer.pts.length-25) assert.equal(bend.surface(...local(p)),null);
      continue;
    }
    const a=flyer.pts[i-1], dx=p[0]-a[0], dy=p[1]-a[1], len=Math.hypot(dx,dy);
    for (let k=0; k<=10; k++) {
      const e=a[0]+dx*k/10, n=a[1]+dy*k/10;
      const contact=bend.surface(...local([e,n]));
      assert.ok(contact?.kind===5 && contact.replaceRoad && contact.dist<.001 && contact.half===1.6);
      assert.ok(junctions.excludesTree(e,n));
      if (k===5) for (const side of [-1,1]) {
        const s=bend.surface(...local([e+dy/len*side,n-dx/len*side]));
        assert.ok(Math.abs(s.signedDist-side)<.001, 'keep the two sides of the bend distinct');
      }
    }
  }
  const bent = originalTrail.pts.map((q,i)=>i===26?[q[0]+.7,q[1]]:q);
  for(const edit of [{bridge:true},{pts:bent},{kind:4},{name:'Changed trail'},{openRange:[0,41]},
    {halfWidth:2},{pts:[...originalTrail.pts].reverse()},{correction:'survey'},{taper:[1.6,1.5]}]) {
    const stale={...originalTrail,...edit},lines=[stale],plan=judiqueTurns(lines,village);
    assert.ok(!plan.sites.length);
    plan.update(lines);
    assert.equal(lines[0],stale,'leave an updated trail alone');
  }
  const changedRoads = routed.map(r => ({ ...r, pts: r.pts.map(local) }));
  const corners = resolveObservedSigns(changedRoads, village, true, junctions.stops);
  assert.deepEqual(corners.map(p => p.roadId), [13, 111, 28, 55, 9, 74, 91, 24, 6]);
  assert.equal(junctions.bars.length, 11);
  for (const [j, s] of junctions.sites.slice(0, 4).entries()) {
    const id = [13, 111, 28, 55][j], highway = id === 28 ? 38 : 42;
    const updated = routed.find(r => r.id === id), old = road(id);
    const end = [13, 11, 9, 6][j];
    assert.deepEqual(updated.pts.slice(end - old.pts.length), old.pts.slice(end), 'keep the rest of the road');
    for (const p of updated.pts.slice(2,5)) {
      const contact = s.surface(...local(p));
      assert.ok(contact && contact.half > contact.dist + 2, 'drive to the existing line');
      assert.ok(junctions.excludesTree(...p));
    }
    const m = [3396, 3401, 5.5, 1163][j];
    for (let i = Math.max(0,m-18); i < m+18; i++) for (const d of [-3.55,0,3.55]) {
      const through = s.surface(...local(at(highway,i,d)));
      if (through) {
        assert.ok(through.plainPaint && through.kind===1 && through.half===3.6, 'only break the white stripe');
        assert.ok(Math.sign(through.signedDist)===Math.sign(d) && through.dist<=Math.abs(d)+.06 &&
          through.dist>2 && Math.abs(d)>2, 'the apron overlaps the highway without narrowing either lane');
      }
    }
    const sign = corners[j];
    const post = s.surface(sign.x,sign.z);
    assert.ok(!post || post.dist - post.half > .55, 'stop post outside the apron');
    if (j < 2) {
      const [a,b] = junctions.bars[j];
      for (let t=0; t<=1; t+=.125) {
        const p = [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        const q = s.surface(...local(p));
        assert.ok(q && q.kind===2 && q.half>q.dist, 'stop bar on asphalt');
      }
    }
    for (const p of [...fixtures.mailboxes,...fixtures.poles]) {
      const [x,z]=local([p.x,p.y]), [x0,z0,x1,z1]=s.box;
      if (x<x0 || x>x1 || z<z0 || z>z1) continue;
      const q=s.surface(x,z);
      assert.ok(!q || q.dist-q.half>.8, 'keep mail and poles off the turn on road '+id);
    }
    const stale = roads.map(r => r.id===id ? { ...r, pts:r.pts.slice(1) } : r);
    const skip=judiqueHighway(stale,village,low).turns;
    assert.equal(skip.sites.length,j<2 ? 35 : 36);
    const lines=stale.slice();
    skip.update(lines);
    assert.equal(lines.find(r=>r.id===id),stale.find(r=>r.id===id));
    assert.ok(!skip.stops.some(q => q.road===old.name));
    if (j<2) assert.ok(skip.bars.length === 9 && skip.stops.length === 7, 'apply both sides of the staggered junction together');
  }
  // Both loops and all of the side roads use the original driving graph.
  const sources = all.concat(shoreSigns, inlandSigns), saved = structuredClone(sources);
  const posted = resolveObservedSigns(changedRoads, village, true, junctions.withStops(sources));
  assert.deepEqual(sources, saved);
  const joins = [
    [9, 43, 0, 2], [5, 43], [74, 38], [61, 39, 1, 3], [97, 39, 0, 4],
    [61, 39, 0, 5], [62, 39, 0, 6], [49, 39, 0, 7], [105, 39, 1, 8], [91, 39], [24, 34, 0, 9], [6, 34, 0, 10],
  ];
  for (const [j, [id, trunk, reverse, bar]] of joins.entries()) {
    const r = road(id), t = junctions.sites[4+j];
    const pt = (m, d) => local(at(id, reverse ? roadLength(r)-m : m, reverse ? -d : d));
    const sample = (m,d=0) => t.surface(...pt(m,d));
    assert.equal(routed.find(line => line.id === id).pts,r.pts);
    for (const d of [-3.24,3.24]) {
      const edge = sample(8, d);
      assert.ok(edge && edge.half>edge.dist && edge.replaceRoad, 'round both corners at ' + id);
    }
    assert.equal(sample(8).kind,id===9 || id===6 ? 2 : r.kind);
    assert.equal(sample(19).kind,r.kind);
    if (trunk===34) {
      const m=id===6 ? 1230 : 427;
      for (let q=m-16;q<=m+16;q+=.5) for (const d of [-4.15,-3.6,0,3.6]) {
        assert.equal(t.surface(...local(at(34,q,d))),null,'keep the trunk surface and its paint');
      }
      for (const changed of [{...r,pts:r.pts.slice(1)}, {...r,taper:[3,3]}]) {
        const skip=judiqueHighway([road(34),changed],village,low);
        assert.equal(skip.turns.sites.length,0);
        assert.deepEqual(skip.turns.withStops(sources),sources);
      }
      const stale=judiqueHighway([road(33),{...road(34),pts:road(34).pts.slice(1)},r],village,low);
      assert.equal(stale.turns.sites.length,0);
      assert.deepEqual(stale.turns.withStops(sources),sources);
    }
    assert.equal(sample(26),null,'stop at the unchanged section');
    assert.ok(junctions.excludesTree(...at(id,reverse ? roadLength(r)-7 : 7)));
    const [x,z] = local(r.pts.at(reverse ? -1 : 0));
    const near = posted.filter(p => p.entry.kind === 'stop' && p.roadId===id && Math.hypot(p.x-x,p.z-z)<26);
    assert.equal(near.length,1,'one post at the turn off ' + id);
    const post = t.surface(near[0].x,near[0].z);
    assert.ok(!post || post.dist > post.half + .75,'stop clear of the turning lane on ' + id);
    if (bar) {
      const [a,b] = junctions.bars[bar];
      for (let n=0; n<=20; n++) {
        const q = t.surface(...local(a.map((x,k) => x + (b[k]-x)*n/20)));
        assert.ok(q && q.kind===2 && q.half > q.dist,'white bar on asphalt for ' + id);
      }
    }
    for (const p of [...fixtures.poles, ...fixtures.mailboxes]) {
      const [x,z] = local([p.x,p.y]), [a,b,u,v] = t.box;
      if (x<a || z<b || x>u || z>v) continue;
      const q=t.surface(x,z);
      assert.ok(!q || q.dist > q.half + .8, 'clear the pole and box at ' + id);
    }
    // A detached or updated side road cannot move its stop or paint over the highway.
    const outdated = { ...r, pts: reverse ? r.pts.slice(0,-1) : r.pts.slice(1) };
    for (const rows of [[outdated,road(trunk)],[r,{...road(trunk),halfWidth:4}],[r,{...road(trunk),pts:[]}],
      [r, {...road(trunk),bridge:true}], [{...r,correction:'updated'},road(trunk)]]) {
      const stale=judiqueTurns(rows,village);
      const expected = id===61 && rows[0]===outdated ? 1 : 0;
      assert.equal(stale.sites.length,expected);
      if (!expected) assert.deepEqual(stale.withStops(sources),sources);
    }
  }
  for (const [j,[a,b,w]] of junctions.bars.entries()) {
    const spans=junctions.paint.filter(s=>s.street==='Judique turn '+j);
    const length=Math.hypot(a[0]-b[0],a[1]-b[1]);
    assert.equal(spans.length,Math.ceil(length/1.5));
    for (const [n,s] of spans.entries()) {
      const [u,v,r,t]=s.points;
      assert.ok(s.colour==='white' && Math.abs(Math.hypot(u[0]-t[0],u[1]-t[1])-w)<1e-6);
      if(n) assert.deepEqual([u,t],spans[n-1].points.slice(1,3),'one continuous stop bar');
      assert.ok((v[0]-u[0])*(r[1]-u[1]) > (v[1]-u[1])*(r[0]-u[0]),'paint faces upwards');
      for(const p of s.points) assert.ok(junctions.sites.some(site=>{
        const q=site.surface(...local(p));
        return q && q.kind===2 && q.dist < q.half;
      }),'all four corners sit on asphalt');
    }
  }
  for (const [id,main] of [[63,24],[454,98],[965,98],[141,98],[189,99]]) {
    const side=road(id), through=road(main);
    const run=judiqueTurns([side,through],village);
    assert.equal(run.sites.length,1,'inland opening at '+id);
    const entrance=run.sites[0];
    for(const [m,d] of [[6,0],[7,-2.42],[7,2.41],[11,-1],[11,1]]){
      const q=entrance.surface(...local(at(id,m,d)));
      assert.ok(q && q.kind===(id===63?2:3) && q.dist<=q.half-.36 && q.replaceRoad,'mouth '+id+' '+m);
    }
    if (id===189) {
      for (let m=3690; m<3715; m+=.25) for (const d of [-1.3,0,1.3]) {
        const patch=entrance.surface(...local(at(99,m,d)));
        assert.ok(patch && patch.kind===4 && patch.half-patch.dist>.5, 'keep the main wheel line at the fork');
      }
      assert.equal(entrance.surface(...local(at(99,3735))),null,'preserve church spawn');
      assert.equal(entrance.surface(...local(at(99,3590))),null,'preserve the ruts');
    }
    if (id===63) {
      assert.ok(entrance.surface(...local(at(id,31)))?.wornAsphalt);
      assert.equal(entrance.surface(...local(at(id,41)))?.kind,3);
    }
    assert.equal(entrance.surface(...local(at(id,59))),null,'resume the existing road');
    for (const p of fixtures.poles.concat(fixtures.mailboxes)) {
      const [x,z]=local([p.x,p.y]), [x0,z0,x1,z1]=entrance.box;
      if (x<x0 || x>x1 || z<z0 || z>z1) continue;
      const q=entrance.surface(x,z);
      assert.ok(!q || q.dist-q.half>.8, 'clear the post or box at '+id);
    }
    for (const target of [side,through]) for(const change of [{bridge:true},{washboard:true},
      {halfWidth:4},{pts:target.pts.slice(1)},{pts:[]},{name:'New route'}]){
      const rows=[side,through].map(r=>r===target?{...r,...change}:r);
      assert.equal(judiqueTurns(rows,village).sites.length,0);
    }
  }
  const lane4 = routed.find(r=>r.id===4), gravel = junctions.sites.at(-2);
  assert.deepEqual(lane4.pts.slice(10),road(4).pts.slice(10));
  assert.ok(Math.hypot(lane4.pts[0][0]-620092.1,lane4.pts[0][1]-5080816.82)<.1);
  for(let m=3; m<=421; m+=.5) for(const off of [-1.83,0,1.83]) {
    const p=railPoint(lane4,m,off), q=gravel.surface(...local([p.x,p.z]));
    assert.ok(q && q.kind===3 && q.replaceRoad && q.half-q.dist>.32,'gravel missing at '+m+' / '+off);
  }
  for(let m=1490; m<=1531; m++) for(const off of [-2.46,0,2.46]){
    assert.equal(gravel.surface(...local(at(98,m,off))),null,'preserve River Denys');
  }
  assert.equal(gravel.surface(...local(at(4,12,-2.8)))?.kind,0,'clear the old shoulder');
  for(let m=0; m<=7; m+=.2) for (const d of [-1,0,1]) {
    const s=gravel.surface(...local(at(467,m,d)));
    if (s) assert.ok(s.kind===4 && s.half-s.dist>.35, 'retain the dirt spur');
    else assert.ok(m>1);
  }
  assert.equal(gravel.surface(...local(road(4).pts.at(-1))),null,'do not extend the lane');
  for (const p of fixtures.poles.concat(fixtures.mailboxes)) {
    const [x,z]=local([p.x,p.y]), [x0,z0,x1,z1]=gravel.box;
    if (x<x0 || x>x1 || z<z0 || z>z1) continue;
    const q=gravel.surface(x,z);
    assert.ok(!q || !q.kind || q.dist-q.half>.85, 'Austins Lane verge '+p.road+' / '+p.n);
  }
  for(const id of [4,98,467]) {
    const line=fixtures.poles.filter(p=>p.road===id);
    const j=id===4?0:24;
    if (id!==467) for (const n of [j-1,j+1]) if (line[n]) {
      assert.ok(Math.hypot(line[j].x-line[n].x,line[j].y-line[n].y)<80);
    }
    for(const change of [{kind:2},{bridge:true},{pts:road(id).pts.slice(1)},{taper:[2,3]}]) {
      const input=[road(4),road(98),road(467)].map(t=>t.id===id?{...t,...change}:t);
      const stale=judiqueTurns(input,village);
      assert.equal(stale.sites.length,0);
      const poles=props.poles.slice();
      stale.move(poles);
      assert.deepEqual(poles,props.poles);
    }
  }
  const shoreBar=junctions.bars[8];
  assert.ok(Math.hypot(shoreBar[0][0]-shoreBar[1][0],shoreBar[0][1]-shoreBar[1][1])>13);
  const shoreEnd = changedRoads.find(r => r.id === 105), opening = junctions.sites[12];
  const lastRail = shoreEnd.guardrailRuns.find(g => g.side===-1 && g.end>220);
  for (let m=lastRail.end; m>lastRail.start; m-=.25) {
    const p=railPoint(shoreEnd,m,railOffset(shoreEnd,-1,m)), q=opening.surface(p.x,p.z);
    assert.ok(!q || q.dist > q.half + .8, 'the existing north rail stays on the verge');
  }
  const connection = (lines) => {
    const net = buildTourGraph(lines);
    return net.nodes.map(n => n.outEdges.map(i => net.edges[i].roadId));
  };
  assert.deepEqual(connection(changedRoads), connection(world), 'preserve the existing tour connections');
  const mouths = [13,111].map(id=>routed.find(r=>r.id===id).pts[0]);
  assert.ok(Math.hypot(mouths[0][0]-mouths[1][0],mouths[0][1]-mouths[1][1])>5, 'stagger the entrances');

  const moved = plan.roadside(props);
  const posts = moved.poles.map(p => local([p.x, p.y]));
  for (const [id, count] of [[35,3], [33,5], [34,4]]) {
    const r = routed.find(p => p.id === id), line = { ...r, pts:r.pts.map(local) };
    assert.equal(line.guardrailRuns.length, count);
    for (const {start,end,side} of line.guardrailRuns) {
      assert.ok(end > start && start >= 0 && end <= roadLength(line));
      for (let m = start; m < end; m += 1.9) {
        const offset = railOffset(line, side, m);
        assert.ok(side * offset > 4 && Math.abs(offset) <= line.railEdges.reach + 1.21);
        const p = railPoint(line, m, offset);
        const actual = field.surface(p.x, p.z);
        if (actual) assert.ok(actual.dist - actual.half > 1.12, 'barrier off the pavement');
        assert.ok(posts.every(([x,z]) => Math.hypot(x-p.x, z-p.z) > 1.5), 'rail post clear of the power line');
      }
    }
  }
  for (const id of [33,34]) {
    const row = moved.poles.filter(p => p.road === id);
    for (const [j,p] of row.entries()) {
      assert.equal(p.n, j);
      if (j) assert.ok(Math.hypot(p.x-row[j-1].x, p.y-row[j-1].y) <= 80, 'keep the conductor between poles');
      if (p.extension) assert.ok(p.extension > 0 && p.extension <= 2.2);
    }
    const east = id === 33 ? [3, 42] : [1,45];
    for (const p of row.slice(east[0],east[1]+1)) {
      let nearest=Infinity,signed=0;
      const path=road(id).pts;
      for(let j=1;j<path.length;j++){
        const a=path[j-1],b=path[j],q=nearestPoint([p.x,p.y],a,b);
        const d=Math.hypot(q[0]-p.x,q[1]-p.y);
        if(d<nearest){ nearest=d; signed=(p.x-q[0])*(b[1]-a[1])-(p.y-q[1])*(b[0]-a[0]); }
      }
      assert.ok(signed>0 && nearest>11.7 && nearest<17.2, 'verified side through Glendale');
    }
    const altered=structuredClone(props);
    altered.poles.find(p=>p.road===id&&p.n===12).x+=.3;
    const stay=plan.roadside(altered).poles.find(p=>p.road===id&&p.n===16);
    assert.deepEqual(stay,props.poles.find(p=>p.road===id&&p.n===16),'changed source retains its own run');
  }
  assert.deepEqual(moved.poles.filter(p=>p.road===34&&p.light).map(p=>p.n),[15,16,17,18,19]);
  assert.deepEqual(moved.poles.filter(p=>p.road===33&&p.light).map(p=>p.n),[4]);
  for (const id of [43,38]) {
    const line=moved.poles.filter(p=>p.road===id);
    assert.equal(line.length,id===43?27:24);
    for (const [j,p] of line.entries()) {
      if(j) assert.ok(Math.hypot(p.x-line[j-1].x,p.y-line[j-1].y)<80, 'continuous wire on '+id);
      const [x,z]=local([p.x,p.y]);
      for (const s of junctions.sites) {
        const [a,b,u,v]=s.box;
        if (x<a||x>u||z<b||z>v) continue;
        const pad=s.surface(x,z);
        assert.ok(!pad || pad.dist-pad.half>1, 'turn clear of the high line');
      }
    }
    const stale={...props,poles:props.poles.filter(p=>p.road!==id||p.n!==10)};
    assert.deepEqual(plan.roadside(stale).poles.filter(p=>p.road===id),stale.poles.filter(p=>p.road===id));
  }
  const east = moved.poles.filter(p => p.road === 42);
  assert.equal(east.length, 82);
  for (const [j,p] of east.entries()) {
    const old = props.poles.find(x => x.road === 42 && x.n === p.n);
    assert.ok(Math.hypot(old.x-p.x, old.y-p.y) >= 15.3 && Math.hypot(old.x-p.x,old.y-p.y)<18.3);
    if (j) assert.ok(Math.hypot(p.x-east[j-1].x,p.y-east[j-1].y) < 66);
    for (const r of roads) for (let k = 1; k < r.pts.length; k++) {
      if (Math.abs(r.pts[k][0]-p.x)>25 || Math.abs(r.pts[k][1]-p.y)>25) continue;
      const [x,y] = nearestPoint([p.x,p.y],r.pts[k-1],r.pts[k]);
      assert.ok(Math.hypot(x-p.x,y-p.y)>r.halfWidth+2.8, 'keep each track open');
    }
  }
  const gap = { ...props, poles:props.poles.filter(p => p.road !== 42 || p.n !== 15) };
  assert.deepEqual(plan.roadside(gap).poles.filter(p=>p.road===42),gap.poles.filter(p=>p.road===42),
    'keep the entire source line if a support changes');
  const line40 = moved.poles.filter(p => p.road === 40);
  for (const p of line40) {
    if (p.n >= 2 && p.n <= 16) {
      const m = road(40).pts;
      assert.ok(m.slice(1).some((a,i) => {
        const [x,y] = nearestPoint([p.x,p.y],m[i],a);
        const d = Math.hypot(p.x-x,p.y-y);
        return d >= 8 && d < 9 && (p.x-x)*(a[1]-m[i][1]) < (p.y-y)*(a[0]-m[i][0]);
      }), 'seaward side of the rail at post ' + p.n);
    }
    if (p.n >= 1 && p.n <= 19) {
      const q = line40[p.n-1];
      assert.ok(Math.hypot(p.x-q.x,p.y-q.y) < 75, 'retain the power line');
    }
  }
  const coast = routed.find(r => r.id === 40);
  for (const m of [205, 370, 456, 712, 959, 1030, 4039]) {
    const rail = coast.guardrailRuns.some(r => r.side === -1 && m >= r.start && m <= r.end);
    assert.equal(rail, ![456,959].includes(m), 'coast rail, drive gaps and bridge join at ' + m);
  }
  const changed = structuredClone(props);
  changed.poles.find(p => p.road === 40 && p.n === 8).y++;
  const replacement = plan.roadside(changed).poles.filter(p => p.road === 40 && p.n <= 18);
  assert.deepEqual(replacement, changed.poles.filter(p => p.road === 40 && p.n <= 18), 'guard the full coastal run');
  assert.equal(moved.serviceDrops, props.serviceDrops);
  assert.equal(moved.communityBoxes, props.communityBoxes);
  for (const type of ['mailboxes', 'poles']) {
    const indices = [];
    assert.equal(moved[type].length, props[type].length);
    for (const [index, p] of moved[type].entries()) {
      const was = props[type][index], s = field.surface(...local([p.x, p.y]));
      assert.ok(!s || s.dist - s.half > .85, type + ' clear of the pavement at ' + index);
      const t = plan.riverside.surface(...local([p.x, p.y]));
      assert.ok(!t || t.dist - t.half > .85, type + ' clear of the Riverside turn at ' + index);
      if (p === was) continue;
      indices.push(index);
      if (type === 'mailboxes') {
        assert.deepEqual(p, { ...was, x: p.x, y: p.y }, 'keep the same delivery order');
        assert.ok(Math.hypot(p.x - was.x, p.y - was.y) < 4.6);
      } else {
        assert.ok([4,13,28,33,34,35,38,40,42,43,98,102,111].includes(was.road));
        if ([13,28,111].includes(was.road)) {
          assert.equal(was.n, 0);
          assert.deepEqual(p, { ...was, x:p.x, y:p.y, light:was.road===28 || was.light });
        }
        if (was.road === 102) {
          assert.ok(was.n === 0 && p.transformer);
          assert.deepEqual(p, { ...was, x:p.x, y:p.y });
          assert.ok(Math.hypot(p.x-was.x,p.y-was.y) < 5.3);
        }
        if (was.road===35) {
          assert.ok(was.n===6||was.n===7);
          assert.deepEqual(p,{...was,x:p.x,y:p.y});
          assert.ok(Math.hypot(p.x-was.x,p.y-was.y)<2.4);
        }
        const wire = (a) => [a.road,a.n,a.transformer];
        assert.deepEqual(wire(p),wire(was));
        assert.ok(Math.hypot(p.x-was.x,p.y-was.y) < (was.road===33?23:56));
        if(was.road===34&&was.n>46&&was.n!==56&&(was.n<63||was.n>67)) {
          assert.deepEqual(p,{...was,x:p.x,y:p.y});
          assert.ok(Math.hypot(p.x-was.x,p.y-was.y)<4.6);
        }
      }
    }
    if (type === 'mailboxes') {
      assert.deepEqual(indices, [1, 2, 39, 40]);
      const [a,b] = moved.mailboxes.slice(1,3);
      assert.ok(a.group === b.group && a.group !== null);
      assert.ok(Math.abs(Math.hypot(a.x-b.x,a.y-b.y)-.6)<.02,'keep the pair at the end of the taper together');
      for (const j of [1,2]) {
        const box=moved.mailboxes[j], old=props.mailboxes[j], track=road(798);
        const move=Math.hypot(box.x-old.x,box.y-old.y);
        assert.ok(move>.6 && move<.7,'both boxes stay on the same verge');
        for(let i=1;i<track.pts.length;i++){
          const [x,y]=nearestPoint([box.x,box.y],track.pts[i-1],track.pts[i]);
          assert.ok(Math.hypot(box.x-x,box.y-y)>track.halfWidth+.9,'keep the farm entrance clear');
        }
      }
    } else assert.equal(indices.length, 278);
  }
  assert.deepEqual(plan.roadside(moved), moved);
}
// Follow the actual embankment as it gains and loses detail. Keep the beach turnoff open.
let stoneLine;
for (const low of [false,true]) {
  const wall = shoreArmour(roads, village, low);
  const { mesh, solids } = wall;
  assert.equal(mesh.visible, false);
  if (stoneLine) assert.deepEqual(solids, stoneLine);
  stoneLine = solids;
  let tile = '', h = 1.5, reads = 0;
  const terrain = { drawnOver: () => tile, meshHeightAt: () => { reads++; return h; } };
  const [x,z] = local(at(104,2250)), camera = new Vector3(x,3,z);
  wall.update(terrain,camera);
  assert.ok(!mesh.visible && !reads);
  tile = 'fine';
  wall.update(terrain,camera);
  assert.ok(mesh.visible && mesh.count >= (low ? 143 : 285) && mesh.count < (low ? 170 : 341));
  assert.equal(mesh.geometry.getAttribute('position').count, 60);
  const first = new Matrix4(), check = new Matrix4(), p = new Vector3();
  mesh.getMatrixAt(0,first);
  const near = world.find(r => r.id === 104).pts.slice(525,606);
  function roadDistance(x,z) {
    let d=Infinity;
    for(let j=1;j<near.length;j++) {
      const [u,v]=nearestPoint([x,z],near[j-1],near[j]);
      d=Math.min(d,Math.hypot(x-u,z-v));
    }
    return d;
  }
  for (const s of solids) {
    assert.ok(roadDistance(s.x,s.z) - s.halfWidth > 5, 'rock bank clear of the shoulder');
    const [a,b]=local(at(104,2370,6));
    assert.ok(Math.hypot(a-s.x,b-s.z)>s.half+10, 'clear beach access');
  }
  for (let i=0; i<mesh.count; i++) {
    mesh.getMatrixAt(i,check);
    const pos = mesh.geometry.getAttribute('position');
    let bottom=Infinity,top=-Infinity;
    for (let v=0;v<pos.count;v++) {
      p.fromBufferAttribute(pos,v).applyMatrix4(check);
      bottom=Math.min(bottom,p.y); top=Math.max(top,p.y);
      assert.ok(roadDistance(p.x,p.z)>4.4, 'every corner stays off the road');
    }
    assert.ok(bottom<h && top>h+.3, 'each block is seated in the ground');
  }
  const sampled=reads;
  wall.update(terrain,camera);
  assert.equal(reads,sampled);
  tile='coarse'; h=1.8;
  wall.update(terrain,camera);
  mesh.getMatrixAt(0,check);
  assert.ok(Math.abs(check.elements[13] - first.elements[13] - .3)<.001);
  wall.update(terrain,new Vector3());
  assert.equal(mesh.visible,false);
  mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose();
}
for(const stale of [{name:'Spur'},{bridge:true},{kind:3},{pts:road(104).pts.slice(1)},
 {pts:road(104).pts.map((p,i)=>i===590?[p[0]+1,p[1]]:p)}]){
  assert.equal(shoreArmour([{...road(104),...stale}],village,false),undefined);
}
// The same positions match the Port Hood bake. Neither the common survey nor
// the 1884 path may pick up the three local rails, regardless of road IDs.
const shared = [road(105),road(14)].map((r,i)=>({...r,id:731+i}));
const common = applyObservedGuardrails(shared,true);
const localRuns = applyObservedGuardrails(shared,true,judiqueGuardrails);
assert.deepEqual(applyObservedGuardrails(shared,false,judiqueGuardrails),shared);
assert.deepEqual(common[0].guardrailRuns.map(r=>[r.side,Math.round(r.start),Math.round(r.end)]),[[-1,202,230]]);
assert.equal(localRuns[0].guardrailRuns.length,common[0].guardrailRuns.length+2);
assert.equal(localRuns[1].guardrailRuns.length,(common[1].guardrailRuns?.length??0)+1);
const railsInPlace = applyObservedGuardrails(roads, true, judiqueGuardrails);
const shore = structuredClone(railsInPlace);
const boards = paintLocalBridges(shore);
const marked = resolveObservedSigns(world,village,true,all.concat(shoreSigns,inlandSigns,boards));
const cornerBoards = marked.slice(inland.length);
assert.equal(cornerBoards.length,20,'two markers on each end of all five highway bridges');
for (let i = 0; i < cornerBoards.length; i += 4) {
  const [a,b,c,d]=cornerBoards.slice(i,i+4);
  assert.ok(a.roadId===b.roadId && c.roadId===d.roadId && a.roadId!==c.roadId);
  assert.ok(Math.cos(a.yaw-c.yaw)<-.93,'face both directions');
  for(const sign of [a,b,c,d]){
    assert.equal(sign.entry.kind,sign.entry.side<0?'hazard-left':'hazard-right');
    for(const r of world) for(let k=1;k<r.pts.length;k++){
      const [x,z]=nearestPoint([sign.x,sign.z],r.pts[k-1],r.pts[k]);
      assert.ok(Math.hypot(x-sign.x,z-sign.z)>r.halfWidth+.45,'clear both the deck and the approaches');
    }
  }
}
for(const id of [40,46,42]) {
  const altered=[40,46,42].map(j=>j===id?{...road(j),pts:[...road(j).pts].reverse()}:road(j));
  const before=structuredClone(altered);
  assert.deepEqual(paintLocalBridges(altered),[]);
  assert.deepEqual(altered,before,'check both abutments before marking the bridge');
}
for (const r of shore) {
  const prior = railsInPlace.find(p => p.id === r.id);
  assert.deepEqual(r, [14,15,16,104,105,106].includes(r.id) ? { ...prior, pavement: 'double-yellow' }
    : [44,45,46,47,48].includes(r.id) ? { ...prior, bridgeEdge: 3.33 }
    : r.id===26 ? { ...prior, plankRail:true } : prior,
    'keep the guardrails and every other road and deck');
}
assert.ok(shore.find(r => r.id === 14).guardrailRuns.some(g => g.side === 1 && g.start > 1686 && g.end > 1697));
assert.ok(shore.find(r => r.id === 15).guardrailRuns.some(g => g.side === -1 && g.start < 1 && g.end > 24));
assert.equal(panels.filter(p => p.roadId === 14 && p.entry.symbol === 'stop-ahead').length, 1);
assert.equal(before.filter(s => [14,15].includes(s.roadId) && s.entry.kind.startsWith('hazard')).length, 4);
assert.deepEqual(shore.filter(r=>r.plankRail).map(r=>r.id),[26]);
for (const id of [24,26,25]) for(const change of [{name:null},{correction:'new'}, {pts:[]}]) {
  const changed=[24,26,25].map(n=>n===id?{...road(n),...change}:road(n));
  const prior=structuredClone(changed);
  paintLocalBridges(changed);
  assert.deepEqual(changed,prior,'both banks and the timber crossing must match');
}
for (const id of [14,15,16]) {
  const changed = [14,15,16].map(n => n === id ? { ...road(id), kind: 3 } : road(n));
  const prior = structuredClone(changed);
  paintLocalBridges(changed);
  assert.deepEqual(changed, prior, 'keep the entire crossing if either approach changes');
}
for (const side of [1, -1]) {
  const runs = shore.find(r => r.id === 105).guardrailRuns;
  assert.ok(runs.some(g => g.side === side && g.start < 101 && g.end > 128 && g.end < 143));
}
for (const change of [{ id: 16 }, { name: 'Highway 19' }, { bridge: false }, { pts: road(106).pts.slice(1) },
  { pts: road(106).pts.slice(0, -1) }, { pavement: 'gravel' }]) {
  const shifted = [road(104), road(105), { ...road(106), ...change }], ref = structuredClone(shifted);
  paintLocalBridges(shifted);
  assert.deepEqual(shifted, ref);
}
for (const id of [104,105]) {
  const shifted = [104,105,106].map(n => id !== n ? road(n) : { ...road(n), pts: [...road(n).pts].reverse() });
  const ref = structuredClone(shifted);
  paintLocalBridges(shifted);
  assert.deepEqual(shifted, ref, 'a stale approach suppresses the deck adjustment');
}
// Local road finishes and the two marsh edges need the modern opt-in and the same land origin.
const manifest = read('manifest');
const load = TextureLoader.prototype.load;
try {
  TextureLoader.prototype.load = () => new Texture();
  const scene = (options, id = 'judique') =>
    new Terrain({ ...manifest, area: { ...manifest.area, id } }, '', {}, 1, 0, [], options);
  assert.equal(scene({}).judiqueRoads, false);
  assert.equal(scene({ judiqueRoads: true }, 'other').judiqueRoads, false);
  assert.equal(scene({ judiqueRoads: true, cartRoads: true }).judiqueRoads, false);
  for (const low of [false, true]) {
    const active = scene({ low, judiqueRoads: true }), old = scene({ low, cartRoads: true });
    assert.ok(active.judiqueRoads);
    for (const t of [active, old]) {
      t.coverPixels = { width: 1, height: 1, data: Uint8ClampedArray.from([0, 0, 4, 255]) };
      for (const [x, z, cls] of [[-953,-3482,5],[-954,-3500,4],[-945,-3461,4],
        [518,-3198,4],[574,-3224,8],[570,-3144,8],[628,-3150,4],[713,-3140,4]]) {
        assert.equal(t.coverAt(x,z), t === old ? 4 : cls);
      }
      // The rest stop and the relocated gravel path have land under them.
      // The pond remains open in both channels and beyond the marsh.
      for (const [e,n,cls] of [[516,3747.1,3], [521.2,3756.5,3], [509.4,3745.3,3], [486,3690,8], [481.7,3690.8,4],
        [408.12,3556.1,8], [363,3439,8], [479,3665,4], [352,3431,4], [466,3691,4],
        [361,3679,4], [392,3720,4], [414,3638,8], [518,3693,4], [339,3572,4]]) {
        assert.equal(t.coverAt(617000+e-village[0],village[1]-5080000-n),t===old?4:cls,'pond '+e+' '+n);
      }
      t.coverPixels.data[2] = 2;
      assert.equal(t.coverAt(617510.4-village[0],village[1]-5083738.4),2);
      assert.equal(t.coverAt(-953,-3482), 2, 'retain the survey where it already shows land');
    }
  }
} finally {
  TextureLoader.prototype.load = load;
}

// The narrow tracks were continuous at the original junctions. Run the
// production surface sampler against real road bytes at both texel sizes.
// Test both wheel lines as well as the centre of each approach.
for (const level of [7,8]) {
  const step = 2**(8-level), size = step*256;
  const {field,turns} = judiqueHighway(roads,village,level===7);
  const cache = new Map(), heights = new Float32Array(257*257);
  let tile;
  const sampler = Object.assign(Object.create(Terrain.prototype), {
    manifest, judiqueRoads:true, surveying:true, sites:[], find:()=>tile,
    groundClassAt:()=>0, withDeck:(x,z,h)=>h,
  });
  function contacts([e,n],extra) {
    const [x,z]=local([e,n]);
    const i=Math.floor((e-manifest.origin[0])/size), j=Math.floor((manifest.origin[1]-n)/size);
    const key=level+'/'+i+'_'+j;
    if (!cache.has(key)) {
      const bytes=png(readFileSync('data/baked/areas/judique/'+key+'.r.png')).pixels;
      cache.set(key,{x0:manifest.origin[0]+i*size-village[0],z0:village[1]-manifest.origin[1]+j*size,
        level,size,ground:heights,canopy:heights,base:bytes,paint:bytes.slice(),done:new Set()});
    }
    tile=cache.get(key);
    const a=Math.floor((x-tile.x0)/step), b=Math.floor((z-tile.z0)/step);
    for (const u of [a,a+1]) for (const v of [b,b+1]) {
      const index=4*(257*v+u);
      if (tile.done.has(index)) continue;
      const px=tile.x0+u*step, pz=tile.z0+v*step;
      const highway=field.surface(px,pz,0,level);
      if (highway) paintSiteSurface(tile.paint,index,highway,128,.1,.05);
      for (const site of extra) {
        const [left,top,right,bottom]=site.box;
        if (px<left || px>right || pz<top || pz>bottom) continue;
        const f=site.surface(px,pz,0,level);
        if (f) paintSiteSurface(tile.paint,index,f,128,.1,.05);
      }
      tile.done.add(index);
    }
    tile.road=tile.base;
    const prior=sampler.surfaceAt(x,z);
    tile.road=tile.paint;
    return [prior,sampler.surfaceAt(x,z)];
  }
  // The centre of a vehicle can stay on the road while a wheel drops
  // off this acute turn. Test the real packed distances at the wheels.
  for (const xy of [[630881.17,5074848.15],[630880.17,5074847.5],[630874.85,5074840.48],
      [630875.89,5074843.28],[630871.99,5074838.93]]) {
    const [,now]=contacts(xy,turns.sites);
    assert.ok(now.kind && now.roadDist<=now.halfWidth+.4,'Maple Brook wheel at '+[...xy,level]);
  }
  cache.clear();
  for (const [id,from,to] of [[220,0,12],[227,0,13],[230,1163,1176],[444,76,110],[614,890,922],
    [674,411,436],[675,251,264],[705,494,505],[782,0,13],[783,0,15],[783,117,132],[784,0,14],
    [788,0,15],[789,0,14],[796,0,12],[797,0,13],[798,0,14],[802,129,141],[805,0,13],
    [806,0,13],[921,0,15],[925,134,162],[926,51,86],[927,0,13]]) {
    assert.equal(road(id).kind,4);
    for(let k=from*20;k<=to*20;k++)for(const d of [0,-.8,.8]) {
      const [prior,now]=contacts(at(id,k/20,d),[]);
      if (prior.kind && prior.roadDist<=prior.halfWidth+.4) {
        assert.ok(now.kind && now.roadDist<=now.halfWidth+.4, 'track '+id+' at '+[k/20,d,level]);
      }
    }
  }
}

// A distance measured from one side of a bridge starts again on the
// next piece. Never borrow a paint height from kilometres down the road.
for (const low of [false,true]) {
  const h = judiqueHighway(roads,village,low);
  const paint = RoadPaint.forArea(roads,'judique',village,low,'today',h.paint.concat(h.turns.paint));
  const spans = paint.chunks.flatMap(c=>c.spans);
  assert.ok(spans.length>330);
  for (const {box:[x,z,u,v]} of spans)
    assert.ok(Math.hypot(u-x,v-z)<70,'one local 50 m paint interval');
  let probes=0;
  const ground = { drawnOver:()=>'visible', meshHeightAt:()=>{probes++;return 1;} };
  paint.update(ground,new Vector3(616500-village[0],0,village[1]-5086000));
  assert.equal(probes,0,'no work in the empty space between pieces');
  paint.update(ground,new Vector3(617736-village[0],0,village[1]-5084604));
  assert.ok(probes>0,'the paint still follows the ground at Shore Road');
  paint.dispose();
}

// Riverside has an open, unrailed shoulder. Compare the generated
// crossing with the same ground, triangles and cuts on the original span.
{
  function brook(modern, shift = 0, length = 0) {
    const heightAt = (x,z) => 1.8 + (z-10180)*.002;
    const terrain = {manifest,judiqueRoads:modern,cartRoads:false,dataRevision:1,seaLevel:-.2,
      heightAt,withContactHeight:(_,fn)=>fn(),
      surfaceAt:(x,z)=>({ground:heightAt(x,z),level:8,canopy:0,roadDist:0,halfWidth:3,kind:2,bridge:false,washboard:false})};
    const graph = new Roads({roads},village,terrain);
    const span = graph.modern.spans.find(s=>s.road.sourceRoad===102);
    assert.ok(span && span.road.name==='Riverside Road' && span.pts.length===4);
    if (shift) span.pts[2][0]+=shift;
    if (length) {
      const solve=graph.modern.toeLength.bind(graph.modern);
      graph.modern.toeLength=(s,...args)=>s===span ? length : solve(s,...args);
    }
    // The deck cache replays the original sequence of terrain samples.
    // Record the reads between installing the wheel triangles and committing the mesh.
    const samples=[], land=graph.modern.land.bind(graph.modern);
    graph.modern.land=(x,z)=>{
      if (span.triangles && !span.geometry) samples.push([x,z]);
      return land(x,z);
    };
    graph.update(new Vector3(13524,5,10180));
    if (length) assert.deepEqual([span.startLength,span.endLength],[length,length]);
    const position=span.geometry.getAttribute('position'), colour=span.geometry.getAttribute('color');
    let high=-Infinity;
    const yellow=[];
    for (let i=0; i<position.count; i++) {
      high=Math.max(high,position.getY(i)-heightAt(position.getX(i),position.getZ(i)));
      if (i%3===0 && colour.getX(i)>.53 && colour.getY(i)>.38 && colour.getZ(i)<.06)
        yellow.push([i,i+1,i+2].map(j=>[position.getX(j),position.getZ(j)]));
    }
    // Probe the emitted faces on both sides of the centre, independently
    // of the ground paint that the solved crossing covers.
    function stripe(m,offset) {
      const p=railPoint(road(102),m,offset), [x,z]=local([p.x,p.z]);
      const cross=([a,b],[c,d])=>(c-a)*(z-b)-(d-b)*(x-a);
      return yellow.some(([a,b,c])=>{
        const signs=[cross(a,b),cross(b,c),cross(c,a)];
        return signs.every(v=>v>=0) || signs.every(v=>v<=0);
      });
    }
    return {span,high,samples,lines:m=>[stripe(m,.115),stripe(m,-.115)]};
  }
  const before=brook(false), after=brook(true);
  assert.deepEqual(after.span.triangles,before.span.triangles);
  assert.deepEqual(after.span.triangleDeck,before.span.triangleDeck);
  assert.ok(before.high>.7 && after.high<.1,'no raised rail over the asphalt');
  assert.ok(before.samples.length>60);
  assert.deepEqual(after.samples,before.samples,'same cached ground reads at the brook');
  assert.deepEqual(before.lines(309),[false,false]);
  for (const m of [300,309,320]) assert.deepEqual(after.lines(m),[true,true],'brook lines at '+m);
  const long=brook(true,0,64);
  for (const [m,left,right] of [[259,true,false],[263,true,true],[267.9,true,false],[268.1,true,true],
    [309,true,true],[328,true,true],[329.9,true,true],[330.1,false,true],[332,false,true],[337,true,true]])
    assert.deepEqual(long.lines(m),[left,right],'extended brook lines at '+m);
  assert.ok(brook(true,.23).high>.7,'leave a changed brook crossing alone');
}

// Timber fittings change neither the wheel triangles nor the identity of
// the crossing. One span is in roads.json and the other in the gap survey.
{
  const lines = roads.slice();
  judiqueHighway(roads, village, false).turns.update(lines);
  function nearbySpans(judiqueRoads) {
    const heightAt = (x,z) => 1.8 + (z + 2200) * .002;
    const terrain = { manifest, judiqueRoads, cartRoads:false, dataRevision:1, seaLevel:-.2,
      heightAt, withContactHeight:(_,fn)=>fn(),
      surfaceAt:(x,z)=>({ground:heightAt(x,z),level:8,canopy:0,roadDist:0,halfWidth:1.6,kind:5,bridge:true,washboard:false}) };
    const graph = new Roads({roads:lines},village,terrain);
    graph.update(new Vector3(292,5,-2190));
    return graph.modern.spans.filter(s=>s.road.kind===5 && s.geometry);
  }
  const old = nearbySpans(false), revised = nearbySpans(true), changed = [];
  assert.equal(old.length,revised.length);
  for (const [i,span] of revised.entries()) {
    assert.deepEqual(span.triangles,old[i].triangles);
    assert.deepEqual(span.triangleDeck,old[i].triangleDeck);
    const approach=span.geometry.getAttribute('approach'), pos=span.geometry.getAttribute('position');
    const prior = old[i].geometry.getAttribute('position');
    const id = span.road.sourceRoad ?? span.road.id;
    if (id===1000 || id===1009) {
      changed.push(id);
      assert.ok(pos.count > prior.count && pos.count <= prior.count + 600,'three light boards each side');
      assert.ok(approach.count===pos.count && approach.array.some((v,j)=>j%4===0&&v===5.25),'local approach finish');
    } else {
      for (const key of ['position','color','approach']) {
        assert.deepEqual(span.geometry.getAttribute(key).array,old[i].geometry.getAttribute(key).array,'keep other bridges');
      }
    }
  }
  assert.deepEqual(changed.sort((a,b)=>a-b),[1000,1009]);
}

// Check the whole spread of each crown against the actual land, including short tracks.
// Scan strips along the east axis, independent of the two-dimensional placement grid.
const forest = judiqueVerges(roads, village, []);
// Check the actual approach lane, not just distance to the posts.
for (const [m,side] of [[1057,-1],[1451,1],[2577,-1]]) {
  const centre = local(at(39,m));
  const board = guides.find(s=>s.roadId===39 && Math.hypot(s.cx-centre[0],s.cz-centre[1])<2);
  assert.ok(board,'Highway 19 sign at '+m);
  const eye = local(at(39,m-48*side,1.67*side));
  for (const plant of forest.planting) {
    const [x,z] = nearestPoint([plant.x,plant.z],eye,[board.x,board.z]);
    assert.ok(Math.hypot(x-plant.x,z-plant.z) > plant.radius + board.width*.35,
      'clear view of the panel at '+m);
  }
}
for (const m of [1760,1783]) {
  const eye=local(at(91,m,1.5));
  for (const plant of forest.planting) {
    const [x,z]=nearestPoint([plant.x,plant.z],eye,[curve.x,curve.z]);
    assert.ok(Math.hypot(x-plant.x,z-plant.z)>plant.radius+curve.width/2,'see the curve warning at '+m);
  }
}
const isolated = ids => judiqueVerges(roads.map(r => ids.includes(r.id) ? r : { ...r, name:null }), village, []).planting;
const riverTrees = isolated([4,97,98,99]), shoreTrees = isolated([104,105]), trunkTrees = isolated([33,34,35]);
const inlandTrees = isolated([13,14,15,17,58,197]), coastTrees = isolated([40]), brookTrees = isolated([42]);
const approachTrees=isolated([38,43,55,28]), bankTrees=isolated([44,45,46,47,48]);
const glendaleTrees=isolated([24,25,26,27]), gussieTrees=isolated([29,30,51]);
const flyerTrees=isolated([995,998,1000]);
const rearTrees=isolated([91]), riversideTrees=isolated([102,85,77]);
const sideTrees=isolated([6,111]), villageTrees=isolated([39]), northTrees=isolated([41]), hillsdaleTrees=isolated([49]);
assert.equal(forest.planting.length, riverTrees.length + shoreTrees.length + trunkTrees.length + inlandTrees.length +
  coastTrees.length + brookTrees.length + approachTrees.length + bankTrees.length + villageTrees.length + northTrees.length + hillsdaleTrees.length + sideTrees.length + glendaleTrees.length + gussieTrees.length + rearTrees.length + riversideTrees.length + flyerTrees.length);
assert.ok(flyerTrees.length>311 && flyerTrees.length<571,'Flyer trees '+flyerTrees.length);
for (const [id,m,d] of [[995,25,9],[995,121,-9],[998,155,10],[998,175,-11],[1000,179,8],[1000,223,-9]]) {
  const [x,z]=local(at(id,m,d));
  assert.ok(flyerTrees.some(t=>Math.hypot(x-t.x,z-t.z)<10),'wooded trail at '+[id,m,d]);
}
for (const [id,m,d] of [[998,67,-9],[998,73,11],[998,94,10],[1000,32,12],[1000,93,-7],[1000,106,-7]]) {
  const [x,z]=local(at(id,m,d));
  assert.ok(flyerTrees.every(p=>p.height<2 || Math.hypot(p.x-x,p.z-z)>8),'open marsh or garden at '+[id,m,d]);
}
assert.ok(riversideTrees.length>635 && riversideTrees.length<1160,'Riverside trees '+riversideTrees.length);
for(const [id,m,d] of [[102,202,-12],[102,215,14],[102,353,-12],[102,423,14],[102,741,-12],
  [102,875,12],[102,967,-12],[102,1069,13],[85,44,-12],[77,26,12]]) {
  const [x,z]=local(at(id,m,d));
  assert.ok(riversideTrees.some(t=>Math.hypot(x-t.x,z-t.z)<10),'wooded edge at '+[id,m,d]);
}
for(const [id,m,d] of [[102,53,-11],[102,65,10],[102,376,11],[102,491,-11],
 [102,556,15],[102,644,14],[102,867,-9],[102,930,-11],[102,1193,-8],[85,63,12]]) {
  const [x,z]=local(at(id,m,d));
  assert.ok(riversideTrees.every(t=>t.height<3 || Math.hypot(t.x-x,t.z-z)>8),'open field, turn or transfer at '+[id,m,d]);
}
assert.ok(rearTrees.length>1220 && rearTrees.length<2230,'Rear Intervale trees '+rearTrees.length);
for(const [m,d] of [[32,12],[104,-12],[270,13],[441,-10],[594,13],[709,-12],[797,12],[907,14],
  [1048,-12],[1279,13],[1651,11],[1895,-12]]) {
  const [x,z]=local(at(91,m,d));
  assert.ok(rearTrees.some(t=>Math.hypot(x-t.x,z-t.z)<9),'wooded shoulder at '+m);
}
for(const [m,d] of [[118,10],[165,10],[677,-12],[732,-11],[843,-12],[852,12],[883,12],[1006,-15],
  [1170,-12],[1325,-15],[1972,10]]) {
  const [x,z]=local(at(91,m,d));
  assert.ok(rearTrees.every(t=>Math.hypot(x-t.x,z-t.z)>6),'clear opening or boundary at '+m);
}
assert.ok(gussieTrees.length>670 && gussieTrees.length<1100,'Gussieville and Hillsdale trees '+gussieTrees.length);
for(const [id,m,d] of [[29,92,-12],[29,201,13],[29,470,13],[29,978,-10],[30,48,10],[51,39,-12]]) {
  const [x,z]=local(at(id,m,d));
  assert.ok(gussieTrees.some(t=>Math.hypot(x-t.x,z-t.z)<9),'trees at the fork and bends on '+[id,m]);
}
for(const [id,m,d] of [[29,165,12],[29,457,-10],[29,576,12],[29,615,-12],[29,736,-15],[29,871,11],
  [29,1041,12],[30,30,-13]]) {
  const [x,z]=local(at(id,m,d));
  assert.ok(gussieTrees.every(t=>t.height<3 || Math.hypot(x-t.x,z-t.z)>8),'keep field or entrance at '+[id,m]);
}
assert.ok(glendaleTrees.length>1080 && glendaleTrees.length<1550, 'Glendale plant count '+glendaleTrees.length);
for (const [id,m,d] of [[24,118,11],[24,292,-11],[24,691,-13],[24,921,12],[24,1120,-11],
  [25,117,-12],[25,205,-11],[25,370,12],[25,449,-12],[27,28,11]]) {
  const [x,z] = local(at(id,m,d));
  assert.ok(glendaleTrees.some(t => Math.hypot(x-t.x,z-t.z)<8),'close wood at '+[id,m]);
}
for (const [id,m,d] of [[24,392,11],[24,452,-11],[24,699,11],[24,786,13],[24,867,11],[24,1028,14],
  [25,39,13],[25,114,10],[25,207,14],[25,449,13]]) {
  const [x,z] = local(at(id,m,d));
  assert.ok(glendaleTrees.every(t=>t.height<3 || Math.hypot(x-t.x,z-t.z)>7),'opening at '+[id,m]);
}
assert.ok(sideTrees.length > 175 && sideTrees.length < 310);
for (const [id,m,d] of [[111,44,11],[111,61,-15],[111,102,11],[6,23,-11],[6,65,11],[6,120,-12]]) {
  const [x,z] = local(at(id,m,d));
  assert.ok(sideTrees.some(t => Math.hypot(x-t.x,z-t.z) < 9), 'wood beyond turn on '+id);
}
for (const [id,m,d] of [[111,19,-14],[6,191,-11],[6,197,14]]) {
  const [x,z] = local(at(id,m,d));
  assert.ok(sideTrees.every(t => Math.hypot(x-t.x,z-t.z) > 9), 'open field on '+id);
}
for (const [m,d] of [[38,13],[68,-12],[118,12],[231,11],[225,-11]]) {
  const [x,z] = local(at(4,m,d));
  assert.ok(riverTrees.some(t=>Math.hypot(t.x-x,t.z-z)<11),'trees along Austins Lane at '+m);
}
for (const [m,d] of [[18,-10],[310,10],[328,-10],[385,16]]) {
  const [x,z] = local(at(4,m,d));
  assert.ok(riverTrees.every(t=>Math.hypot(t.x-x,t.z-z)>7),'the break in the woods at '+m);
}
assert.ok(hillsdaleTrees.length > 1450 && hillsdaleTrees.length < 2120);
for (const [m,d] of [[49,11],[178,-11],[344,12],[758,-12],[1030,10],[1052,-11],[1786,10],[1823,-11],[1941,12]]) {
  const [x,z] = local(at(49,m,d));
  assert.ok(hillsdaleTrees.some(t=>Math.hypot(t.x-x,t.z-z)<11), 'keep the wood by Hillsdale at '+m);
}
for (const [m,d] of [[77,-11],[281,9],[410,13],[483,14],[585,-10],[690,15],[845,-13],[1340,14],
  [1413,16],[1525,11],[1607,14],[1659,-12],[1706,-14],[2079,-10],[2197,11]]) {
  const [x,z]=local(at(49,m,d));
  assert.ok(hillsdaleTrees.every(t=>Math.hypot(t.x-x,t.z-z)>7), 'keep the clearing open at '+m);
}
assert.ok(villageTrees.length>1200 && villageTrees.length<1850 && northTrees.length>120 && northTrees.length<300);
for (const [id,m,d] of [[39,1905,18],[39,2150,21],[39,2397,-9],[39,2604,-15],[39,2624,-33],[39,2817,21],[39,2906,28],
  [39,2917,-27],[39,3050,24],[39,4210,-26],[39,4598,16],[39,5007,-10],
  [41,268,-25],[41,382,28],[41,679,-24]]) {
  const [x,z]=local(at(id,m,d));
  assert.ok(inCut(x+village[0],village[1]-z),'open field or water at '+[id,m,d]);
  assert.ok(forest.planting.every(p=>p.height<3 || Math.hypot(p.x-x,p.z-z)>10),'preserve the road view at '+[id,m,d]);
}
for (const m of [965,982,996,1008]) for (const d of [-11,0,11]) {
  const p = at(41,m,d), [x,z]=local(p);
  assert.ok(!inCut(...p) && northTrees.every(t=>Math.hypot(t.x-x,t.z-z)>19),'keep the Port Hood approach');
}
for (const [id,m,d] of [[39,999,-14],[39,2975,-14],[39,3768,-17],[39,4893,-14],[41,112,-12],[41,690,14]]) {
  const [x,z]=local(at(id,m,d));
  assert.ok(forest.planting.filter(t=>Math.hypot(t.x-x,t.z-z)<16).length>=3,'regrowth along '+[id,m]);
}
assert.ok(approachTrees.length>600 && approachTrees.length<960 && bankTrees.length>90 && bankTrees.length<145);
const water = new Streams(read('streams'), village);
const dry = judiqueVerges(roads, village, [], water).planting;
assert.ok(dry.length < forest.planting.length && dry.length > forest.planting.length*.94, 'keep the banks, leave the channel open');
const brook = {};
for (const p of dry) if (water.at(p.x,p.z,brook))
  assert.ok(Math.hypot(brook.dx,brook.dz)>brook.half + p.radius + .44, 'no crown inside the channel');
for (const id of [26,46,47,48,44,45]) {
  const r=road(id),m=roadLength(r)/2;
  for(const side of [-1,1]){
    const [x,z]=local(at(id,m,side*15));
    assert.ok(dry.filter(p=>Math.hypot(p.x-x,p.z-z)<15).length>=3, 'plant both banks at '+id);
  }
}
for(const [id,m,d] of [[43,284,-15],[43,796,-24],[38,207,-13],[38,505,24],[38,959,-19]]){
  const [x,z]=local(at(id,m,d));
  assert.ok(approachTrees.every(p=>p.height<3 || Math.hypot(p.x-x,p.z-z)>12),'open across farm fields');
}
assert.ok(brookTrees.length > 1600 && brookTrees.length < 2150);
for(const [m,d] of [[1240,18],[1240,-21],[2153,20],[2858,23],[2972,25]]) {
  const [x,z] = local(at(42,m,d));
  assert.ok(brookTrees.every(p=>p.height<3||Math.hypot(x-p.x,z-p.z)>10),'leave the cut and field openings clear');
}
assert.ok(coastTrees.length > 1200 && coastTrees.length < 1600);
for (const m of [696,856,904,948]) {
  const [x,z] = local(at(40,m,-12));
  assert.ok(coastTrees.every(p => p.height < 3 || Math.hypot(p.x-x,p.z-z)>12),'see water above the brush');
}
for (const m of [960,1024,1071,1130]) {
  const [x,z] = local(at(34,m,-16));
  assert.ok(trunkTrees.some(p => p.kind === 0 && p.height > 8 && Math.hypot(p.x-x,p.z-z)<4),'spruce windbreak across from the church');
}
assert.ok(inlandTrees.length > 3500 && inlandTrees.length < 4900);
for (const [id,m,side] of [[14,200,26],[15,734,-22],[15,744,22],[13,1830,21],[197,259,11]]) {
  const [x,z] = local(at(id,m,side));
  assert.ok(inlandTrees.every(p => Math.hypot(p.x-x,p.z-z) > 14), 'preserve the farm views and the drive-in');
}
for (const s of highwayBoards) {
  for (const t of trunkTrees) {
    const u = Math.max(-s.width/2, Math.min(s.width/2, (t.x-s.x)*Math.cos(s.yaw) - (t.z-s.z)*Math.sin(s.yaw)));
    const gap = Math.hypot(t.x-s.x-u*Math.cos(s.yaw),t.z-s.z+u*Math.sin(s.yaw)) - t.radius;
    assert.ok(t.height < s.bottomY || gap > .18, 'unobstructed panel at ' + s.entry.at);
  }
}
assert.ok(trunkTrees.length > 3000 && trunkTrees.length < 5200, 'bounded Highway 105 foliage');
for(const [id,m] of [[35,232], [33,303], [34,1012], [34,1057], [34,1102], [34,1154]]) {
  const [x,z] = local(at(id,m,23));
  assert.ok(trunkTrees.every(p=>Math.hypot(p.x-x,p.z-z)>20),'open meadow and church approach');
}
assert.ok(riverTrees.length > 9000 && riverTrees.length < 10300);
for (const [id,m,d] of [[98,9110,-16],[98,9180,18],[99,2080,-14],[99,3090,13]]) {
  const point=at(id,m,d), [x,z]=local(point), near=riverTrees.filter(t=>Math.hypot(t.x-x,t.z-z)<13);
  assert.ok(near.length>=3 && near.every(t=>t.height<5),'low regrowth in the open cut at '+m);
}
assert.ok(shoreTrees.length > 1250 && shoreTrees.length < 2280);
for(const m of [2190,2250,2290,2350,2380]) {
  const [x,z]=local(at(104,m));
  assert.ok(shoreTrees.every(p => Math.hypot(p.x-x,p.z-z) > 18),'keep the views across the beach');
}
assert.deepEqual(judiqueVerges(roads, village, []), forest, 'both detail levels use the same trees and gaps');
const point = forest.planting[0], sx = point.x, sz = point.z;
const reserved = judiqueVerges(roads, village, [[sx - 6, sz - 6, sx + 6, sz + 6]]);
assert.ok(!reserved.planting.some(p => Math.abs(p.x - sx) < 6 && Math.abs(p.z - sz) < 6));
for (const stale of [{ name: 'River' }, { kind: 1 }, { bridge: true }, { pts: road(98).pts.slice(1) },
  { pts: road(98).pts.slice(0, -1) }, { pts: [...road(98).pts].reverse() }]) {
  assert.deepEqual(judiqueVerges([{ ...road(98), ...stale }], village, []), { planting: [], clear: [] });
}
const strips = new Map();
function reserve(a, b, radius) {
  for (let i = Math.floor((Math.min(a[0], b[0]) - radius - 4) / 50); i <= (Math.max(a[0], b[0]) + radius + 4) / 50; i++) {
    if (!strips.has(i)) strips.set(i, []);
    strips.get(i).push([a, b, radius]);
  }
}
for (const r of world) for (let i = 1; i < r.pts.length; i++) reserve(r.pts[i-1], r.pts[i], r.halfWidth + 1.3);
const flyLines = roads.slice();
judiqueHighway(roads,village,false).turns.update(flyLines);
const actualFlyer = flyLines.find(r => r.id===1000).pts.map(local);
for (let i=1;i<actualFlyer.length;i++) reserve(actualFlyer[i-1],actualFlyer[i],1.6+1.3);
for (const sign of flyerPanels) for (let i=1;i<actualFlyer.length;i++) {
  const [x,z] = nearestPoint([sign.x,sign.z],actualFlyer[i-1],actualFlyer[i]);
  assert.ok(Math.hypot(sign.x-x,sign.z-z)>1.6+sign.width/2+.65,'stay clear of the restored bend');
}
const placed=new JudiqueVillageSite(village).adjustProps(props);
const adapted=judiqueHighway(roads,village,false).roadside(placed);
for (const fixture of props.poles.concat(props.mailboxes,adapted.poles,adapted.mailboxes)) {
  const p = local([fixture.x, fixture.y]);
  reserve(p, p, 1);
}
for (const p of forest.planting) {
  assert.ok(p.yard && p.radius > 0 && p.radius <= 4 && p.height > 0 && p.height < 16);
  const strip = strips.get(Math.floor(p.x / 50));
  for (const [a, b, radius] of strip) {
    const [x, z] = nearestPoint([p.x, p.z], a, b);
    assert.ok(Math.hypot(x - p.x, z - p.z) >= p.radius + radius, 'keep crowns off tracks, poles and mailboxes');
  }
}
function inCut(e, n) {
  const [x, z] = local([e, n]);
  return forest.clear.some(([left, near, right, far]) => left <= x && x <= right && near <= z && z <= far);
}
assert.ok(inCut(626767, 5079948) && !inCut(627034, 5080031), 'open stretch ends before the spruces');
assert.ok(inCut(629686, 5080652) && !inCut(629733, 5080642), 'keep the woods on the east slope');
assert.deepEqual({ roads, props }, original);
for (const stale of [{ name: 'Highway 19' }, { kind: 1 }, { bridge: true }, { halfWidth: 3.4 },
  { pavement: 'double-yellow' }, { correction: 'width:Highway 105' }, { tourRoute: false },
  { pts: road(34).pts.slice(1) }, { pts: [...road(34).pts].reverse() },
  { pts: [road(34).pts[0], road(34).pts.at(-1)] }, { pts: [road(34).pts[0], ...road(34).pts] }]) {
  assert.equal(judiqueHighway([{ ...road(34), ...stale }], village, false), null);
}
assert.equal(judiqueHighway(roads.filter(r => r.name !== 'Highway 105'), village, false), null);
console.log('Judique Highway 105 · both detail settings, joins, lanes, Riverside turn, woodland, mail and pole clearance');
