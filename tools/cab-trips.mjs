// Run with node tools/run-node-check.mjs tools/cab-trips.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inFootprint, pointSegment } from '../web/src/tall-rules.ts';
import { mapEntries, readMap, landDir, car, openLand, network } from './cab-world.mjs';
import { cabAreas, remoteMap, destinations, mapPlaces, menuStop } from '../web/src/cab/maps.ts';
import { previewRide } from '../web/src/cab/plan.ts';
import { CabDriver } from '../web/src/cab/driver.ts';
import { CAB_SPEC } from '../web/src/cab/spec.ts';
import { sampleEdge, FORWARD_TURN_COS } from '../web/src/tour-rules.ts';
import { approach, arrival, findTrip, gateKey, nextLeg, readTransfer } from '../web/src/cab/trip.ts';
import { limitAt } from '../web/src/speed-profile.ts';
import { cabNetwork, curbsNear, locate, planRoute } from '../web/src/cab/route.ts';
import { mergeShoreAfterCrossings, evaluateCrossing } from '../web/src/area-crossings-rules.ts';
import { judiqueHighway } from '../web/src/judique-highway.ts';
import { mabouRoadOverrides } from '../web/src/november-bridges.ts';
const loaded = new Map(), maps = new Map(), starts = new Map(), half = CAB_SPEC.halfWidth;
const load = async id => maps.get(id);
for (const {id} of cabAreas) {
  const land = readMap(id, landDir(id)), {manifest, data} = land;
  if (id === 'judique') judiqueHighway(data.roads, manifest.village, true)?.applyToRoads(data.roads);
  if (id === 'mabou') data.roads = mabouRoadOverrides(data.roads, true, id);
  const map = remoteMap(id, manifest, data, mapEntries(land)), {edges} = map.net.graph;
  maps.set(id, map);
  loaded.set(id, { ...map, net: network(openLand(land).roads, land.bounds) });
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
// The driver stays still when a repeated pin is already at the curb.
// Do not move the next starting point, or treat a moving cab as parked.
{
  const map = maps.get('judique'), target = starts.get('judique');
  const curb = curbsNear(map.net, target, half)[0];
  const at = { x: curb.x - 2 * Math.sin(curb.heading), z: curb.z + 2 * Math.cos(curb.heading), heading: curb.heading, speed: 0 };
  for (const mode of ['regular', 'crazy']) {
    const held = await findTrip(map, at, target, half, load, { mode });
    assert.equal(held.metres, 0);
    assert.deepEqual(held.end, at);
    const moving = await findTrip(map, { ...at, speed: 6 }, target, half, load, { mode });
    assert.ok(moving.metres > 0);
  }
}
const { flatLand } = await import('./cab-world.mjs');
const gates = mergeShoreAfterCrossings();

// Start with the public Place entry and a plain pin. The loaded road comes
// from the scene's site, independently of the remote map's road list.
{
  const area = 'cansocauseway', street = 'Troy Station Road', map = maps.get(area);
  const land = readMap(area, landDir(area)), world = openLand(land), net = network(world.roads, land.bounds);
  const place = destinations(map, mapPlaces(map)).find(p => p.name === 'Troy Station trailhead');
  assert.equal(place.reach, 300);
  const pin = land.at(621308, 5060890);
  assert.ok(!land.data.roads.some(r => r.name === street), 'the survey must stay unfitted');
  const road = world.roads.roads.filter(r => r.name === street);
  assert.equal(road.length, 1);
  const fitted = map.net.graph.edges.filter(e => e.roadName === street);
  assert.equal(fitted.length, 2, 'one Troy Station Road in both directions');
  assert.deepEqual(fitted[0].pts, road[0].pts);
  for (const from of ['pointtupper', 'judique']) {
    const gate = gates.find(c => c.from === from && c.to === area && c.road === 'Highway 19');
    const at = arrival(map, gate), src = maps.get(from), exit = approach(src, gate);
    const end = curbsNear(src.net, exit, half)[0];
    const start = sampleEdge(src.net.graph.edges[end.edge], Math.max(0, end.s - 80), 1, {});
    const first = planRoute(src.net, start, exit, half);
    const seam = Math.hypot(gate.gateE - gate.arriveE, gate.gateN - gate.arriveN);
    const pos = locate(net, at.x, at.z, at.heading);
    const limit = limitAt(net.profiles[pos.edge], pos.s);
    assert.deepEqual([limit.source, limit.kmh, limit.way], ['osm', 90, from === 'judique' ? 224398279 : 1185000546]);
    for (const want of [pin, place]) {
      const remote = planRoute(map.net, at, want, half);
      const live = planRoute(net, at, want, half);
      assert.equal(live.curb.street, street);
      assert.ok(live.curb.distance < 13);
      assert.deepEqual(remote, live);
      const path = await findTrip(src, start, { ...want, area, label: place.name }, half, load);
      assert.deepEqual(path.gates, [gateKey(gate)]);
      assert.ok(Math.abs(path.metres - first.metres - seam - live.metres) < .01);
      assert.ok(Math.abs(path.seconds - first.seconds - seam * 3.6 / limit.kmh - live.seconds) < .01);
      assert.equal(path.stop.street, street);
      assert.ok(path.stop.distance < 13);
      console.log(from, want.reach ?? 'pin', remote.metres, remote.seconds, remote.curb.distance);
    }
    if (from === 'judique') {
      const route = planRoute(net, at, place, half);
      // The long southbound section sets its speed from the mapped way.
      assert.ok(route.legs.some(l => l.to - l.from > 4000 && net.graph.edges[l.edge].roadName === 'Highway 19' &&
        limitAt(net.profiles[l.edge], l.from).way === 165783936));
      assert.ok(Math.abs(route.seconds - 438.95) < .1, 'signed Judique approach time');
      continue;
    }
    const { edges } = net.graph;
    const route = planRoute(net, at, place, half);
    const legs = route.legs.map(l => edges[l.edge]);
    // The northbound left is too sharp. Keep going to the first turn
    // round and take the gravel road from the southbound lane.
    assert.equal(legs[0].to, legs.at(-1).from);
    assert.ok(Math.cos(legs[0].endHeading - legs.at(-1).startHeading) < FORWARD_TURN_COS);
    assert.deepEqual(net.links[legs[0].id].map(l => l.to), [legs[1].id]);
    assert.equal(legs[route.legs.findIndex(l => l.round)].roadName, 'Steeles Lane');
    assert.ok(legs.every(e => e.kind !== 4 && !e.wrongWay));
    assert.ok(route.metres > 9700 && route.metres < 9900);
    await world.load(at.x, at.z);
    const v = car(world, CAB_SPEC, at.x, at.z, at.heading), d = new CabDriver(net, CAB_SPEC);
    for (const [want, name] of [[place, street], [{ ...at, street: 'Highway 19', reach: 12 }, 'Highway 19']]) {
      const expected = planRoute(map.net, v, want, half, { speed: v.speed });
      const trip = d.request(v, want, name);
      assert.ok(trip.ok, name);
      assert.equal(trip.seconds, expected.seconds);
      assert.equal(trip.metres, expected.metres);
      assert.deepEqual(trip.trip.curb, expected.curb);
      for (let step = 0; step < 1200 * 60 && d.state === 'driving'; step++) {
        const { x, z } = v;
        if (!(step % 60)) await world.load(x, z);
        v.update(1/60, d.drive(1/60, v, { bodies: [], signal: Infinity, held: false, signalled: () => false }));
        assert.ok(Math.hypot(v.x - x, v.z - z) < 1, 'continuous motion');
      }
      assert.equal(d.state, 'arrived', name);
      console.log('Troy round trip', name, d.result.metres, 'm in', d.result.seconds, 's, curb error', d.result.curbError);
      assert.equal(d.result.recoveries, 0);
      assert.equal(d.result.reroutes, 0);
      assert.equal(d.result.street, name);
      assert.ok(d.result.curbError < 1 && Math.abs(d.result.metres - trip.metres) < 50);
    }
  }
}

let isolatedOut = 0, isolatedIn = 0;
for (const c of gates) {
  const src = maps.get(c.from), dst = maps.get(c.to), q = approach(src,c), p = arrival(dst,c);
  const end = curbsNear(src.net,q,half)[0];
  assert.ok(end && p,gateKey(c));
  const edge = src.net.graph.edges[end.edge];
  const from = sampleEdge(edge, Math.max(0,end.s-40), 1, {});
  assert.deepEqual(arrival(loaded.get(c.to), c), p, gateKey(c));
  const departure = planRoute(src.net, from, q, half);
  assert.equal(typeof departure, 'object', gateKey(c));
  assert.deepEqual(planRoute(loaded.get(c.from).net, from, q, half), departure, gateKey(c));
  const dx = Math.sin(end.heading), dz = -Math.cos(end.heading);
  const event = evaluateCrossing({prevX:q.x-3*dx,prevZ:q.z-3*dz,x:q.x-2*dx,z:q.z-2*dz,vx:dx*10,vz:dz*10,speed:10,heading:end.heading},src.village,gates.filter(g=>g.from===c.from),'auto');
  assert.equal(event?.crossing,c,gateKey(c));

  // Drive the actual gate geometry on a level surface. A single render
  // frame covers more than a short overlap between the maps.
  const v = car(flatLand([], { half: 1e6 }), CAB_SPEC, from.x, from.z, from.heading);
  const d = new CabDriver(src.net, CAB_SPEC), [e,n] = src.village;
  assert.ok(d.request(v,q,c.road,true).ok,gateKey(c));
  v.beforeClamp = (prevX,prevZ,x,z,vx,vz,heading,speed) => {
    if (d.crossing) return;
    const hit = evaluateCrossing({prevX,prevZ,x,z,vx,vz,heading,speed},src.village,gates.filter(g=>g.from===c.from),'auto');
    if (!hit) return;
    assert.equal(hit.crossing,c);
    d.cross(v,{x:c.arriveE-e,z:n-c.arriveN,heading:c.arriveHeading*Math.PI/180});
  };
  let x=v.x,z=v.z,ticks=0,total=0;
  for(let frame=0; frame<250 && !d.crossed && d.state==='driving'; frame++){
    v.update(.2,d.drive(.2,v,{bodies:[],signal:0,held:false,signalled:()=>true}),()=>{
      const step=Math.hypot(v.x-x,v.z-z);
      if(!d.crossed) assert.ok(Math.abs(step*120*3.6-200)<1e-6,gateKey(c));
      total+=step;ticks++;x=v.x;z=v.z;
    });
  }
  assert.ok(d.crossed && Math.hypot(v.x+e-c.arriveE,n-v.z-c.arriveN)<.001,gateKey(c));
  assert.ok(total>=Math.hypot(v.x-from.x,v.z-from.z)-.001 && Math.abs(total-ticks*200/3.6/120)<.463);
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

// These side roads meet the main road just beside another junction or bridge.
// Follow each turn on the real road surface, with no other traffic.
const west = readMap('westbay', landDir('westbay')), world = openLand(west);
for (const [street, e, n, heading, toE, toN] of [
  ['Barren Road', 641588.61, 5077382.83, -29, 641519.55, 5077512.73],
  ['Southside River Denys Road', 641666.85, 5077025.36, -166.62, 641523.29, 5076963.97],
]) {
  const start = west.at(e, n), target = { ...west.at(toE, toN), street, reach: 8 };
  await world.load(start.x, start.z, 430);
  const vehicle = car(world, CAB_SPEC, start.x, start.z, heading * Math.PI / 180);
  const driver = new CabDriver(maps.get('westbay').net, CAB_SPEC);
  assert.ok(driver.request(vehicle, target, street).ok, street);
  for (let step = 0; step < 60 * 60 && driver.state === 'driving'; step++) {
    const pedals = driver.drive(1/60, vehicle, { bodies: [], signal: Infinity, held: false, signalled: () => false });
    vehicle.update(1/60, pedals);
    const road = world.roads.nearest(vehicle.x, vehicle.z, 15, r => r.kind <= 3);
    assert.ok(road && road.dist <= road.road.halfWidth, street);
  }
  assert.equal(driver.state, 'arrived', street);
  assert.ok(driver.result.curbError < 1 && driver.result.street === street);
  console.log('PASS', street, Math.round(driver.result.metres), 'm in', driver.result.seconds.toFixed(1), 's');
}

// A precise pin between nearby junctions belongs to the through road.
// Stop on a safe adjacent stretch or decline a tight reach.
for (const [area,street,e,n] of [
  ['pointtupper','Trainor Drive',629166.64,5052132.35],
  ['mabou','Highway 19',624336.53,5103286.67],
  ['mabou','Highway 252',627060.80,5103570.81],
]) {
  const map = maps.get(area), pin = {area,label:'Map pin',x:e-map.village[0],z:map.village[1]-n};
  const ride = await previewRide(map,starts.get(area),half,load,[pin],[],'regular',()=>true);
  assert.equal(ride.legs[0].stop.street,street);
  assert.equal(ride.stops[0].east,e);
  assert.equal(ride.stops[0].north,n);
  assert.deepEqual(curbsNear(map.net,{...pin,reach:10},half),[]);
}

// Adding a restricted track must leave room to turn on the wider street.
for (const [area,street] of [['mabou','Glenora Falls Road'],['judique','MacIntyre Mountain Road']]) {
  const {net} = maps.get(area);
  const road = net.graph.edges.find(e=>e.roadName===street && e.length>1500 &&
    (area==='judique' ? e.id>e.twin : e.id<e.twin));
  if (area==='judique') assert.ok(!net.graph.edges.some(e=>e.kind===4 && e.roadName===street));
  const at = sampleEdge(road,road.length-500,1.6,{});
  const to = {...sampleEdge(road,road.length-200,-1.6,{}),street,reach:12,side:'same'};
  const route = planRoute(net,at,to,half);
  assert.ok(route.legs.some(l=>l.round) && route.legs.every(l=>net.graph.edges[l.edge].kind!==4));
  const late = sampleEdge(road,road.length-6,1.6,{});
  const back = planRoute(net,late,{...at,street,reach:12},half,{speed:2});
  assert.ok(back.legs[0].round && back.legs.every(l=>net.graph.edges[l.edge].kind!==4));
}

// Drive the newly connected approaches both ways on the loaded terrain.
// Start on each side of the short Trainor link. The other drives use
// the actual narrow lanes, including the uphill restart at Whiteside.
for (const [area, main, e, n, heading, street, targetE, targetN, lane] of [
  ['pointtupper','Trainor Drive',629114.94,5052153.75,112.13,'Hannahs Way',629173.76,5052161.37],
  ['pointtupper','Trainor Drive',629196.22,5052119.35,-62.33,'Hannahs Way',629173.76,5052161.37],
  ['mabou','Highway 19',624382.45,5103319.67,-123.89,'Highland Street Extension',624356.5,5103260.0],
  ['mabou','Highway 252',627006.01,5103575.27,98.33,'Smithville Road',627095.11,5103670.80],
  ['pointtupper','Whiteside Road',639189.61,5052564.06,130.54,'Orion Cres',638671.33,5051971.09,'RI0522 - Walkerville Road'],
  ['mabou','Glenora Falls Road',624886.95,5109349.54,-32.19,'Cape Mabou Road',623751.79,5110865.52,'Glenora Falls Road'],
  ['mabou','Old Mull River Road',630537.94,5098984.36,154.4,'Rosedale Road',632105.91,5095655.08,'Rosedale Road'],
  ['cansocauseway','Creignish Mountain Road',621822.28,5066556.08,99.51,'General Line Road',620840.63,5070198.31,'General Line Road'],
  ['cansocauseway','MacIntyre Mountain Road',626738.68,5070047.98,-42.87,'MacIntyre Mountain Road',622754.49,5071633.53,'MacIntyre Mountain Road'],
  ['westbay','West Bay Road',652815.95,5064799.59,60.09,'Cameron Mountain Road',654689.84,5059822.47,'Cameron Mountain Road'],
]) {
  const land = readMap(area,landDir(area)), world = openLand(land), {net} = loaded.get(area);
  const start = land.at(e,n), goal = land.at(targetE,targetN);
  const walls = street === 'Hannahs Way' ? JSON.parse(readFileSync(land.dir+'/buildings.json')).buildings
    .map(b=>b.footprint).filter(w=>w.some(([x])=>x>targetE-120) && w.some(([x])=>x<targetE+120) &&
      w.some(([,y])=>y>targetN-120) && w.some(([,y])=>y<targetN+120)) : [];
  if (street === 'Hannahs Way') assert.ok(walls.length);
  await world.load(start.x,start.z);
  for (const crazy of [false,true]) {
    const v = car(world,CAB_SPEC,start.x,start.z,heading*Math.PI/180), d = new CabDriver(net,CAB_SPEC);
    for (const want of [{...goal,street,reach:8}, {...start,street:main,reach:12}]) {
      assert.ok(d.request(v,want,want.street,crazy).ok,street);
      const path = d.route.legs.map(l=>net.graph.edges[l.edge]);
      if (lane) assert.ok(path.some(e=>e.kind===4 && e.roadName===lane),street);
      else if (want.street===street || street==='Hannahs Way') assert.ok(path.every(e=>e.roadName===main || e.roadName===street),street);
      const ids = new Set(path.map(e=>e.roadId));
      let stopped, climbed = false, clearance = Infinity;
      for (let i=0;i<180000 && d.state==='driving';i++) {
        if (i%60===0) await world.load(v.x,v.z);
        const input = d.drive(1/60,v,{bodies:[],signal:Infinity,held:false,signalled:()=>false});
        if (d.doing==='Giving way' && Math.abs(v.speed)<.2) stopped = { x:v.x, z:v.z };
        if (!crazy && input.throttle>.75) assert.ok(v.speed<2 && v.pitch>.16 && !input.handbrake);
        if (stopped && Math.hypot(v.x-stopped.x,v.z-stopped.z)<2 && Math.abs(v.speed)<.5 &&
            input.throttle===1 && v.pitch>.16) climbed = true;
        v.update(1/60,input);
        if (walls.length) for (const offset of CAB_SPEC.envelope.circles) {
          const x = land.manifest.village[0]+v.x+offset*Math.sin(v.heading);
          const y = land.manifest.village[1]-v.z+offset*Math.cos(v.heading);
          for (const wall of walls) {
            assert.ok(!inFootprint(x,y,wall));
            for (const [j,a] of wall.entries())
              clearance = Math.min(clearance, pointSegment(x,y,a,wall[(j+1)%wall.length])-CAB_SPEC.envelope.radius);
          }
        }
        const hit = world.roads.nearest(v.x,v.z,12,r=>ids.has(r.id) || r.bridge && r.name===lane);
        assert.ok(hit && hit.dist <= hit.road.halfWidth + (hit.road.kind===4 ? 1.1 : 0),street);
      }
      assert.equal(d.state,'arrived',street);
      assert.equal(d.result.street,want.street);
      assert.ok(!d.result.recoveries && d.result.curbError<.5 && d.result.distance<=want.reach);
      assert.ok(Math.abs(d.result.distance-Math.hypot(v.x-want.x,v.z-want.z))<.001);
      if (walls.length) {
        assert.ok(clearance>.2 && Number.isFinite(clearance));
        console.log('Trainor turn',crazy,want.street,{clearance,offset:d.result.distance,error:d.result.curbError});
      }
      if (!crazy && want.street==='Whiteside Road') assert.ok(climbed);
    }
    console.log('PASS round trip',street,crazy?'crazy':'regular');
  }
}

// A narrow approach serves only the street at its end. Drive to a curb and
// back to the main road. Check both copies of the overlap independently.
for (const [area, main, access, street, e, n, heading, toE, toN] of [
  ['cansocauseway','Highway 19','Troy Hill Drive','Troy Drive',621970.24,5059675.22,142.73,622053.52,5059732.11],
  ['pointtupper','Highway 19','Troy Hill Drive','Troy Drive',621970.24,5059675.22,142.73,622053.52,5059732.11],
  ['westbay','West Bay Road','Marina Road','Ballams Point Lane',648176.23,5062242.82,86.13,648632.20,5062634.45],
  ['westbay','Marble Mountain Road','Tranquil Shore Road','Golden Shore Lane',642991.96,5064889.34,30.03,643705.53,5064664.18],
]) {
  const land = readMap(area, landDir(area)), world = openLand(land), net = maps.get(area).net;
  const origin = land.at(e,n), target = land.at(toE,toN);
  await world.load(origin.x,origin.z);
  const v = car(world,CAB_SPEC,origin.x,origin.z,heading*Math.PI/180);
  const d = new CabDriver(net,CAB_SPEC);
  if (access === 'Troy Hill Drive') {
    const {edges,nodes} = net.graph;
    const mainEdge = edges.find(e=>e.roadName===main && e.length>450 && nodes[e.from].outEdges.some(i=>edges[i].roadName===access));
    const at = sampleEdge(edges[mainEdge.twin],mainEdge.length-35,1.6,{});
    const pin = sampleEdge(mainEdge,90,3,{});
    assert.ok(curbsNear(net,pin,half).some(c=>c.street===street));
    const route = planRoute(net,at,pin,half);
    assert.equal(route.curb.street,main);
    assert.ok(route.legs.every(l=>edges[l.edge].kind!==4),'no turnaround on an access lane');
  }
  if (access === 'Marina Road') {
    const lane = net.graph.edges.find(e => e.roadName === access && e.length > 500);
    const pin = sampleEdge(lane, lane.length / 2, 0, {});
    const stop = planRoute(net, {...origin, heading:heading*Math.PI/180}, pin, half);
    assert.equal(typeof stop,'object');
    assert.ok(stop.curb.street === main || stop.curb.street === street);
    assert.ok(stop.curb.distance > 150 && Math.abs(stop.curb.distance - Math.hypot(stop.curb.x - pin.x,stop.curb.z - pin.z)) < .01);
    assert.equal(planRoute(net, {...origin, heading:heading*Math.PI/180}, {...pin,reach:22}, half),'no-street');
  }
  for (const want of [{...target,street,reach:8}, {...origin,street:main,reach:10}]) {
    assert.ok(d.request(v,want,want.street).ok, street);
    const lane = d.route.legs.map(l=>net.graph.edges[l.edge]).filter(e=>e.kind===4);
    assert.ok(lane.length && lane.every(e=>e.roadName===access && !net.links[e.id].some(l=>l.round)));
    assert.ok(net.graph.edges[d.trip.curb.edge].kind <= 3);
    // Recount metres independently, including the approach up to each sign.
    let eta = d.route.startRound ? 12 : 0, prior;
    for (const leg of d.route.legs) {
      const edge = net.graph.edges[leg.edge], steps = net.profiles[leg.edge];
      const entry = prior ? net.entryAt.get(edge.id) ?? 0 : 0;
      if (prior) eta += net.links[prior.id].find(l => l.to === edge.id).cost;
      assert.ok(!leg.round);
      const cap = edge.kind === 4 ? 4 : edge.washboard ? 7 : Infinity;
      if (entry) eta += entry / Math.min(cap, net.profiles[prior.id].at(-1).kmh / 3.6);
      for (const [i, step] of steps.entries()) {
        const metres = Math.min(leg.to, steps[i+1]?.at ?? leg.to) - Math.max(leg.from, entry, step.at);
        if (metres > 0) eta += metres / Math.min(cap, step.kmh / 3.6);
      }
      prior = edge;
    }
    assert.ok(Math.abs(eta - d.route.seconds) < .001, JSON.stringify({access, eta, seconds:d.route.seconds}));
    for (let step=0;step<300*60 && d.state==='driving';step++) {
      if (!(step%60)) await world.load(v.x,v.z);
      const pedals = d.drive(1/60,v,{bodies:[],signal:Infinity,held:false,signalled:()=>false});
      v.update(1/60,pedals);
      const hit = world.roads.nearest(v.x,v.z,10,r=>[main,access,street].includes(r.name));
      assert.ok(hit && hit.dist <= hit.road.halfWidth + 1.1, street+' left the road corridor');
    }
    assert.equal(d.state,'arrived',street);
    assert.ok(d.result.curbError<1 && d.result.street===want.street);
    console.log('PASS',area,access,'to',want.street,Math.round(d.result.metres),'m in',Math.round(d.result.seconds),'s');
  }
}

// Measure the real vehicle after each physics step. Neither the dash nor
// the trip counter supplies the distance, speed or clock.
for (const [label, e, n, heading, toE, toN, street] of [
  ['Reeves to Point Tupper',628086.7,5052826.7,140,627529.5,5051763.5],
  ['Troy Hill approach',621970.24,5059675.22,142.73,622053.52,5059732.11,'Troy Drive'],
]) {
  const land = readMap('pointtupper',landDir('pointtupper')), world = openLand(land);
  const net = maps.get('pointtupper').net, start = land.at(e,n);
  await world.load(start.x,start.z);
  const v = car(world,CAB_SPEC,start.x,start.z,heading*Math.PI/180), d = new CabDriver(net,CAB_SPEC);
  const want = {...land.at(toE,toN),street};
  const answer = d.request(v,want,label,true);
  assert.ok(answer.ok,label);
  let metres=0,steps=0,slow=0,turn=0,rise=0,access=0,peak=0;
  let {x,y,z,heading:h}=v;
  for(let frame=0;frame<1200 && d.state==='driving';frame++){
    if(frame%6===0) await world.load(v.x,v.z);
    const input = d.drive(.2,v,{held:false,signal:0,bodies:[],signalled:()=>true});
    v.update(.2,input,()=>{
      const run=Math.hypot(v.x-x,v.y-y,v.z-z);
      if(run>1e-9){
        const kmh=run*120*3.6;
        if(kmh<199.99999) { slow++; assert.ok(v.speed===0 && Math.hypot(v.x-answer.trip.curb.x,v.z-answer.trip.curb.z)<.001); }
        else { assert.ok(kmh<200.00001); steps++; }
        peak=Math.max(peak,kmh);
        turn=Math.max(turn,Math.abs(Math.atan2(Math.sin(v.heading-h),Math.cos(v.heading-h))));
        rise+=Math.abs(v.y-y);
        if(world.roads.nearest(v.x,v.z,5)?.road.name==='Troy Hill Drive') access++;
        metres+=run;
      }
      ({x,y,z,heading:h}=v);
    });
  }
  assert.equal(d.result?.end,'arrived');
  assert.ok(steps>100 && slow<=1 && d.result.curbError<.01 && rise>1);
  if(street) assert.ok(access>40);
  console.log(label,{metres,steps,seconds:steps/120,peak,turn,rise,access,slow,curb:d.result.curbError});
}

// After a turnaround the safe curb is farther down the street. Starting
// a preview must rebuild that curb even when the pin is behind it.
{
  const map = {area:'mabou',mid:[-800,-800,800,800],village:[0,0],
    net:cabNetwork([{id:1,name:'Test Road',kind:2,halfWidth:3.5,pts:[[0,0],[400,0]]}])};
  const at = {x:300,z:1.6,heading:Math.PI/2,speed:0};
  const pin = {area:map.area,label:'Pin',x:375,z:-6,reach:40,side:'same'};
  const run = fields=>previewRide(map,at,half,async id=>{assert.equal(id,map.area);return map;},fields,[],'regular',()=>true);
  const ride = await run([pin]), again = await run(ride.stops);
  assert.equal(ride.legs[0].curb.x,365);
  assert.deepEqual(again.legs[0].curb,ride.legs[0].curb);
  const driver = new CabDriver(map.net,CAB_SPEC);
  assert.ok(driver.request(at,ride.stops[0],pin.label).ok);
  assert.deepEqual(driver.trip.curb,ride.legs[0].curb);
}

// A turnaround can leave a curb within the site's reach but too far
// from the driveway. Use the legal curb before offering a preview.
{
  const street = 'Mabou Harbour Road';
  const map = {area:'mabou',mid:[618000,5104000,620000,5106000],village:[618800.52,5105101.83],
    net:cabNetwork([{id:1,name:street,kind:2,halfWidth:3.5,pts:[[400,0],[0,0]]}])};
  const field = menuStop(destinations(map,mapPlaces(map)).find(d=>d.entrance),map.area);
  const at = {x:18,z:-1.6,heading:-Math.PI/2,speed:0};
  const run = (x,fields)=>previewRide(map,{...at,x},half,async ()=>map,fields,[],'regular',()=>true);
  for (const x of [18,80]) {
    const ride = await run(x,[field]), again = await run(x,ride.stops);
    const {curb} = ride.legs[0];
    assert.ok(curb.distance <= field.reach && Math.hypot(curb.x,curb.z) <= 18);
    assert.deepEqual(again.legs[0].curb,curb);
  }
}

// No gate leads straight back to Judique. Drive out of the arrival spur on
// the mapped track. Passengers can only stop on the wider road beyond it.
{
  const area = 'cansocauseway', map = maps.get(area), {net} = map;
  const gate = gates.find(g=>g.from==='judique' && g.to===area && g.road==='General Line Road');
  const at = arrival(map,gate), street = gate.road;
  const track = net.graph.edges.find(e=>e.kind===4 && e.roadName===street && net.links[e.id].some(l=>net.graph.edges[l.to].roadName==='Creignish Mountain Road'));
  assert.ok(track && track.length>3019 && !net.graph.edges[track.twin].wrongWay);
  assert.deepEqual(curbsNear(net,sampleEdge(track,1500,0,{}),half),[]);
  assert.equal(typeof await findTrip(map,at,starts.get(area),half,load),'object');
  const out = net.links[track.id].map(l=>net.graph.edges[l.to]).find(e=>e.roadName===street);
  const world = openLand(readMap(area,landDir(area)));
  await world.load(at.x,at.z);
  const v = car(world,CAB_SPEC,at.x,at.z,at.heading), d = new CabDriver(net,CAB_SPEC);
  const want = {...sampleEdge(out,140,1.3,{}),street,reach:8};
  assert.ok(d.request(v,want,street).ok);
  let steps = 0;
  for(let i=0;i<1200*60 && d.state==='driving';i++){
    if(i%60===0) await world.load(v.x,v.z);
    v.update(1/60,d.drive(1/60,v,{bodies:[],signal:Infinity,held:false,signalled:()=>false}));
    const hit=world.roads.nearest(v.x,v.z,10,r=>r.name===street);
    assert.ok(hit && hit.dist <= hit.road.halfWidth);
    if(hit.road.kind===4) steps++;
  }
  assert.ok(steps>40000 && d.result?.end==='arrived' && d.result.curbError<1 && !d.result.recoveries);
  console.log('General Line return',d.result.metres,'m, curb error',d.result.curbError);
}

// Every published destination, including both parts of Cameron Mountain Road.
// Recheck the actual accepted stop after serialization and route home from it.
const totals = { place: 0, street: 0, corner: 0 }, copies = {}, refused = [];
let returns = 0;
for (const [area, map] of maps) {
  const at = { ...starts.get(area), speed: 0 };
  for (const d of destinations(map, mapPlaces(map))) {
    totals[d.kind]++;
    const field = menuStop(d, area);
    const ride = await previewRide(map, at, half, load, [field], [], 'regular', () => true);
    if (ride.failure) {
      assert.ok(['no-street','not-connected'].includes(ride.failure));
      refused.push(area + '/' + field.label);
      continue;
    }
    const stop = JSON.parse(JSON.stringify(ride.stops[0])), [leg] = ride.legs, target = maps.get(stop.area);
    assert.equal(stop.label, field.label);
    assert.equal(stop.reach, field.reach);
    assert.ok(Math.hypot(target.village[0] + stop.x - (map.village[0] + d.x),
      target.village[1] - stop.z - (map.village[1] - d.z)) < .001);
    if (d.kind === 'street') assert.equal(leg.stop.street, d.name);
    if (d.entrance) {
      assert.ok(Math.hypot(leg.curb.x - d.entrance.x, leg.curb.z - d.entrance.z) <= 18);
      assert.equal(leg.stop.street, d.street);
      assert.ok(leg.stop.distance > 150 && leg.stop.distance <= field.reach);
      for (const bad of [{...field,x:field.x+5000},{...field,reach:1},{...field,entrance:{x:field.x,z:field.z}}]) {
        assert.equal(await findTrip(map,at,bad,half,load),'no-street');
        const trip = {...transfer.trip, stops:[bad],index:0};
        assert.equal(readTransfer({...transfer,trip},map),null);
      }
    }
    assert.ok(Math.abs(leg.stop.distance - Math.hypot(leg.end.x - stop.x, leg.end.z - stop.z)) < .001);
    if (area !== stop.area) {
      const key = [area,stop.area,d.kind].join('/');
      copies[key] = (copies[key] ?? 0) + 1;
      if (d.junction) {
        const {nodes,edges} = target.net.graph;
        assert.ok(nodes.some(n=>Math.hypot(n.x-stop.x,n.z-stop.z)<.5 &&
          d.junction.every(name=>n.outEdges.some(i=>edges[i].roadName===name))));
        assert.ok(d.junction.includes(leg.stop.street));
      }
      const raw = await findTrip(map, at, field, half, load);
      assert.equal(raw,'not-connected');
    }
    const repeat = await findTrip(map, at, stop, half, load);
    assert.deepEqual(repeat.stop,leg.stop,field.label);
    const back = await findTrip(target, leg.end, at, half, load);
    assert.equal(typeof back,'object',field.label);
    returns++;
  }
}
assert.deepEqual(totals,{place:58,street:417,corner:611});
assert.deepEqual(copies,{'mabou/porthood/street':1,'judique/westbay/street':11,
  'judique/cansocauseway/street':1,'judique/westbay/corner':14,'westbay/pointtupper/street':1});
assert.deepEqual(refused.sort(),[
  'judique/River Denys Mountain church',
  'judique/Glendale Mountain Road at MacInnis Road',
  'westbay/West Wall Lookoff','westbay/East Top Lookoff','westbay/Active Rail Road',
  'cansocauseway/Blue Ridge Road','cansocauseway/Havre Boucher Road',
].sort());
console.log('Menu',totals,copies,returns,'returns, refused',refused);

// Cut both exits from Hunters Road on just the Mabou copy. The first leg
// still works there. Only the Port Hood copy allows the return.
{
  const map = maps.get('mabou'), at = starts.get(map.area);
  const field = menuStop(destinations(map,[]).find(d=>d.name==='Hunters Road'),map.area);
  const edge = map.net.graph.edges[curbsNear(map.net,field,half)[0].edge];
  const links = map.net.links.map((row,i)=>i===edge.id || i===edge.twin ? [] : row);
  const cut = {...map,net:{...map.net,links}};
  const get = async id=>id===cut.area ? cut : maps.get(id);
  const first = await findTrip(cut,at,field,half,get);
  assert.equal(typeof first,'object');
  assert.equal(await findTrip(cut,first.end,at,half,get),'not-connected');
  const ride = await previewRide(cut,at,half,get,[field,at],[],'regular',()=>true);
  assert.deepEqual(ride.stops.map(s=>s.area),['porthood','mabou']);
  assert.equal(ride.legs[0].stop.street,field.street);
  assert.equal(ride.stops[0].east,map.village[0]+field.x);
  assert.equal(ride.stops[0].north,map.village[1]-field.z);
}

// A failed overlap download should offer a retry. Avoid building networks
// outside the pin, even when there is no road in the selected map.
{
  const map = maps.get('pointtupper'), at = starts.get(map.area), reads = [];
  const pin = {area:map.area,label:'Map pin',x:635167.1-map.village[0],z:map.village[1]-5058507.5};
  const get = async id=>{reads.push(id); if(id==='westbay') throw Error('offline'); return maps.get(id);};
  get.boxes = async ()=>new Map([...maps].map(([id,m])=>[id,m.mid]));
  const ride = await previewRide(map,at,half,get,[pin],[],'regular',()=>true);
  assert.equal(ride.failure,'not-ready');
  assert.deepEqual(reads,['pointtupper','westbay']);
}

// A same-name road a few metres away is not another copy of the pin.
{
  const source = maps.get('westbay'), other = maps.get('pointtupper');
  const {x,z,name} = destinations(source,[]).find(d=>d.name==='MacGregor Lane');
  const pin = {area:source.area,label:'Map pin',x,z};
  const edges = other.net.graph.edges.map(e=>e.roadName===name ?
    {...e,pts:e.pts.map(([a,b])=>[a,b+7])} : e);
  const parallel = {...other,net:{...other.net,graph:{...other.net.graph,edges}}};
  const get = async id=>id===other.area ? parallel : maps.get(id);
  const ride = await previewRide(source,starts.get(source.area),half,get,[pin],[],'regular',()=>true);
  assert.equal(ride.failure,'not-connected');
}

// A pinned first stop, a junction and a street on the same overlap.
for (const mode of ['regular','crazy']) {
  const map = maps.get('judique'), at = starts.get(map.area);
  const items = destinations(map, []);
  const pick = name => menuStop(items.find(d=>d.name===name),map.area);
  const corner = pick('Maple Brook Road at Old Trunk 5'), street = pick('Highway 105');
  const road = pick('Cameron Mountain Road');
  const pin = {area:map.area,label:'Map pin',x:road.x+.25,z:road.z-.61,reach:8};
  const fields = [pin, corner, street, at];
  const ride = await previewRide(map, at, half, load, fields, [], mode, () => true);
  assert.deepEqual(ride.stops.map(s=>s.area),['westbay','westbay','westbay','judique']);
  assert.equal(ride.stops[0].east,map.village[0]+pin.x);
  assert.equal(ride.stops[0].north,map.village[1]-pin.z);
  assert.equal(ride.legs[0].stop.street,road.street);
  assert.ok(corner.junction.includes(ride.legs[1].stop.street));
  const again = await previewRide(map, at, half, load, ride.stops, [], mode, () => true, false);
  assert.deepEqual(again.legs.map(l=>l.stop),ride.legs.map(l=>l.stop));
  for (const wrong of [{...corner,junction:[corner.junction[0],'Cameron Mountain Road']},
    {...pin,reach:.01}, {...pin,street:'Cameron Mountain Road',x:pin.x+200}]) {
    const bad = await previewRide(map, at, half, load, [wrong], [], mode, () => true);
    assert.ok(bad.failure);
  }
}

if (process.argv.includes('--civics')) {
  const { checkCivicTrips } = await import('./civic-trips.mjs');
  await checkCivicTrips(maps, starts, half);
}
