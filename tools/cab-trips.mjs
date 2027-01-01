// Run with node tools/run-node-check.mjs tools/cab-trips.mjs
import assert from 'node:assert/strict';
import { readMap, landDir } from './cab-world.mjs';
import { cabAreas, remoteMap } from '../web/src/cab/maps.ts';
import { CAB_SPEC } from '../web/src/cab/spec.ts';
import { sampleEdge } from '../web/src/tour-rules.ts';
import { approach, arrival, findTrip, gateKey, nextLeg, readTransfer } from '../web/src/cab/trip.ts';
import { curbsNear, planRoute } from '../web/src/cab/route.ts';
import { mergeShoreAfterCrossings, evaluateCrossing } from '../web/src/area-crossings-rules.ts';
import { judiqueHighway } from '../web/src/judique-highway.ts';
import { mabouRoadOverrides } from '../web/src/november-bridges.ts';
const maps = new Map(), starts = new Map(), half = CAB_SPEC.halfWidth;
const load = async id => maps.get(id);
for (const {id} of cabAreas) {
  const {manifest, data} = readMap(id, landDir(id));
  if (id === 'judique') judiqueHighway(data.roads, manifest.village, true)?.applyToRoads(data.roads);
  if (id === 'mabou') data.roads = mabouRoadOverrides(data.roads, true, id);
  const map = remoteMap(id, manifest, data), {edges} = map.net.graph;
  maps.set(id, map);
  const road = edges.filter(e => !e.wrongWay && !e.bridge && e.length > 150 && e.kind === (id === 'glencoe' ? 3 : 1))
    .sort((a,b) => Math.hypot(...a.pts[0]) - Math.hypot(...b.pts[0]))[0];
  const p = sampleEdge(road, road.length/2, 1.6, {});
  starts.set(id, { ...p, area:id, label:road.roadName, street:road.roadName });
  console.log(id, road.roadName, Math.round(map.village[0]+p.x), Math.round(map.village[1]-p.z), Math.round(p.heading*180/Math.PI));
  for (const e of edges) {
    if (e.wrongWay) assert.equal(map.net.links[e.id].length,0);
    for (const l of map.net.links[e.id]) assert.ok(!edges[l.to].wrongWay);
  }
}
for (const id of ['pointtupper', 'cansocauseway']) {
  const {net} = maps.get(id), {edges} = net.graph;
  const inbound = edges.find(e => e.roadName === 'Highway 104' && net.links[e.id].some(l => edges[l.to].roadName === 'Highway 105 Rotary'));
  assert.ok(inbound && edges[inbound.twin].wrongWay, id+' rotary approach');
  assert.ok(edges.some(e=>e.roadName==='Highway 104' && !e.wrongWay && !edges[e.twin].wrongWay));
  for (const e of edges.filter(e => /Ramp|Rotary| NB| SB/.test(e.roadName))) assert.notEqual(e.wrongWay,edges[e.twin].wrongWay);
}
const gates = mergeShoreAfterCrossings();
let isolatedOut = 0, isolatedIn = 0;
for (const c of gates) {
  const src = maps.get(c.from), dst = maps.get(c.to), q = approach(src,c), p = arrival(dst,c);
  const end = curbsNear(src.net,q,half)[0];
  assert.ok(end && p,gateKey(c));
  const edge = src.net.graph.edges[end.edge];
  const from = sampleEdge(edge, Math.max(0,end.s-40), 1, {});
  assert.equal(typeof planRoute(src.net,from,q,half),'object',gateKey(c));
  const dx = Math.sin(end.heading), dz = -Math.cos(end.heading);
  const event = evaluateCrossing({prevX:q.x-3*dx,prevZ:q.z-3*dz,x:q.x-2*dx,z:q.z-2*dz,vx:dx*10,vz:dz*10,speed:10,heading:end.heading},src.village,gates.filter(g=>g.from===c.from),'auto');
  assert.equal(event?.crossing,c,gateKey(c));
  if (typeof planRoute(src.net,starts.get(c.from),q,half) === 'string') isolatedOut++;
  if (typeof planRoute(dst.net,p,starts.get(c.to),half) === 'string') isolatedIn++;
}
assert.equal(gates.length,68);
console.log('PASS',gates.length,'directed approaches and arrivals. From/to reference points, isolated departures',isolatedOut,'arrivals',isolatedIn);
let pairs = 0;
for (const [id,map] of maps) for (const [other,stop] of starts) {
  if (id === other) continue;
  const path = await findTrip(map, starts.get(id), stop, half, load);
  assert.equal(typeof path,'object',id+' to '+other+' '+path);
  assert.equal(new Set(path.gates).size,path.gates.length);
  let area = id;
  for (const key of path.gates) {
    const c = gates.find(g => gateKey(g) === key);
    assert.equal(area,c.from);
    area = c.to;
  }
  assert.equal(area, other);
  if (id === 'judique' && other === 'glencoe') {
    // Hillsdale reaches the area but its Judique end is on a different component.
    assert.deepEqual(path.gates.map(k=>gates.find(g=>gateKey(g)===k).to),['porthood','glencoe']);
  }
  console.log(id, other, Math.round(path.metres)+'m',Math.round(path.seconds)+'s',path.gates.map(k=>gates.find(g=>gateKey(g)===k).road).join(' / '));
  pairs++;
}
assert.equal(pairs,42);
const start = maps.get('judique'), end = maps.get('porthood');
const stop = starts.get('porthood'), here = starts.get('judique');
assert.equal(await findTrip(start,here,{...stop,x:1e6},half,load),'no-street');
assert.equal(await findTrip(start,here,{...stop,east:1,north:2},half,load),'no-street');
const wrong = { ...stop, area:'judique', x:622442.9-start.village[0], z:start.village[1]-5086806.97, street:'Hillsdale Road' };
assert.equal(typeof planRoute(start.net,here,wrong,half),'string');
assert.equal(readTransfer({trip:{stops:[stop],index:1}},end),null);
const path = await findTrip(start,here,stop,half,load);
const transfer = { control:'manual', progress:{metres:100,seconds:10,rounds:0,reroutes:0,recoveries:0,takeovers:1},
  trip:{mode:'crazy',onward:[],stops:[here,stop],index:1,gates:[],remaining:0,stop:path.stop} };
assert.equal(readTransfer(transfer,end),transfer);
assert.equal(nextLeg(end,transfer.trip),stop);
assert.equal(readTransfer(transfer,start),null);
assert.equal(readTransfer({...transfer,progress:null},end),null);
const onward = [{gates:path.gates,metres:path.metres,stop:path.stop}];
assert.equal(readTransfer({...transfer,trip:{...transfer.trip,stops:[here,stop,stop],onward}},end),null);
assert.equal(readTransfer({...transfer,trip:{...transfer.trip,gates:['bad']}},end),null);
assert.equal(readTransfer({...transfer,trip:{...transfer.trip,mode:'bad'}},end),null);
console.log('PASS',pairs,'ordered pairs and refusals');
