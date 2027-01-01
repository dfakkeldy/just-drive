// Check the Judique profiles against the installed roads, including the two West Bay joins.
import assert from 'node:assert/strict';
import { png } from './quarry-height-read.mjs';
import { RoadPaint } from '../web/src/road-paint.ts';
import { readFileSync } from 'node:fs';
import { judiqueHighway, judiqueGuardrails, highway19Signs, shoreSigns, inlandSigns, judiqueVerges, paintLocalBridges, shoreArmour } from '../web/src/judique-highway.ts';
import { OBSERVED_ROAD_SIGNS, resolveObservedSigns } from '../web/src/road-signs.ts';
import { Matrix4, Texture, TextureLoader, Vector3 } from '../web/node_modules/three/build/three.module.js';
import { Terrain, paintSiteSurface } from '../web/src/terrain.ts';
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
assert.deepEqual(stops.map(s => s.roadId), [14]);
assert.equal(stops[0].yaw, -318 * Math.PI / 180, 'face the flared exit');
assert.equal(resolveObservedSigns(world.filter(r => r.id !== 14), village, true, inlandSigns)
  .filter(s => s.entry.kind === 'stop').length, 0, 'no stray stop on a different road');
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
  const side = (m, d) => plan.riverside.surface(...local(at(102, m, d)));
  for (const [m,d] of [[8,-9], [9,9], [11,-9], [12,9], [16,-5.4], [21,5]]) {
    const s = side(m, d);
    assert.ok(s && s.kind === 2 && s.half > s.dist, 'paved turning room at ' + [m,d]);
    assert.ok(plan.excludesTree(...at(102, m, d)));
  }
  for (let m = 287; m < 326; m += .25) for (let d = 3; d < 6; d += .25) {
    assert.equal(plan.riverside.surface(...local(at(33,m,d))),null,'through lane owns the highway');
  }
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
  assert.deepEqual(routed.filter((r, i) => r !== prior[i]).map(r => r.id).sort(), [33, 34, 35, 36, 37]);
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
        assert.ok([33,34,35,102].includes(was.road));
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
    } else assert.equal(indices.length, 119);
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
paintLocalBridges(shore);
for (const r of shore) {
  const prior = railsInPlace.find(p => p.id === r.id);
  assert.deepEqual(r, [14,15,16,104,105,106].includes(r.id) ? { ...prior, pavement: 'double-yellow' } : prior,
    'keep the guardrails and every other road and deck');
}
assert.ok(shore.find(r => r.id === 14).guardrailRuns.some(g => g.side === 1 && g.start > 1686 && g.end > 1697));
assert.ok(shore.find(r => r.id === 15).guardrailRuns.some(g => g.side === -1 && g.start < 1 && g.end > 24));
assert.equal(panels.filter(p => p.roadId === 14 && p.entry.symbol === 'stop-ahead').length, 1);
assert.equal(before.filter(s => [14,15].includes(s.roadId) && s.entry.kind.startsWith('hazard')).length, 4);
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
      t.coverPixels.data[2] = 2;
      assert.equal(t.coverAt(-953,-3482), 2, 'retain the survey where it already shows land');
    }
  }
} finally {
  TextureLoader.prototype.load = load;
}

// Check the whole spread of each crown against the actual land, including short tracks.
// Scan strips along the east axis, independent of the two-dimensional placement grid.
// The narrow tracks were continuous at the original junctions. Run the
// production surface sampler against real road bytes at both texel sizes.
// Test both wheel lines as well as the centre of each approach.
for (const level of [7,8]) {
  const step = 2**(8-level), size = step*256;
  const {field} = judiqueHighway(roads,village,level===7);
  const cache = new Map(), heights = new Float32Array(257*257);
  let tile;
  const sampler = Object.assign(Object.create(Terrain.prototype), {
    manifest, judiqueRoads:true, surveying:true, sites:[], find:()=>tile,
    groundClassAt:()=>0, withDeck:(x,z,h)=>h,
  });
  for (const [id,from,to] of [[220,0,12],[227,0,13],[230,1163,1176],[444,76,110],[614,890,922],
    [674,411,436],[675,251,264],[705,494,505],[782,0,13],[783,0,15],[783,117,132],[784,0,14],
    [788,0,15],[789,0,14],[796,0,12],[797,0,13],[798,0,14],[802,129,141],[805,0,13],
    [806,0,13],[921,0,15],[925,134,162],[926,51,86],[927,0,13]]) {
    assert.equal(road(id).kind,4);
    for(let k=from*20;k<=to*20;k++)for(const d of [0,-.8,.8]) {
      const [e,n]=at(id,k/20,d), [x,z]=local([e,n]);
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
        const f=field.surface(tile.x0+u*step,tile.z0+v*step,0,level);
        if (f) paintSiteSurface(tile.paint,index,f,128,.1,.05);
        tile.done.add(index);
      }
      tile.road=tile.base;
      const prior=sampler.surfaceAt(x,z);
      tile.road=tile.paint;
      const now=sampler.surfaceAt(x,z);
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
  const paint = RoadPaint.forArea(roads,'judique',village,low,'today',h.paint);
  const spans = paint.chunks.flatMap(c=>c.spans);
  assert.ok(spans.length>120);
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
const isolated = ids => judiqueVerges(roads.map(r => ids.includes(r.id) ? r : { ...r, name:null }), village, []).planting;
const riverTrees = isolated([97,98,99]), shoreTrees = isolated([104,105]), trunkTrees = isolated([33,34,35]);
const inlandTrees = isolated([13,14,15,17,58,197]);
assert.equal(forest.planting.length, riverTrees.length + shoreTrees.length + trunkTrees.length + inlandTrees.length);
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
assert.ok(riverTrees.length > 7400 && riverTrees.length < 9000);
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
const adapted=judiqueHighway(roads,village,false).roadside(props);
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
