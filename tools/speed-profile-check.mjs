// Run with tools/run-node-check.mjs. Add --land for the seven maps or --drive for Point Tupper.
import assert from 'node:assert/strict';
import { car, flatLand, landDir, mapEntries, mapSigns, network, openLand, readMap } from './cab-world.mjs';
import { CAB_SPEC } from '../web/src/cab/spec.ts';
import { driveLines } from '../web/src/cab/line.ts';
import { CabDriver } from '../web/src/cab/driver.ts';
import { approachSpeed, cabNetwork, curbsNear, locate, planRoute, roundStation } from '../web/src/cab/route.ts';
import { RoadsideDamage } from '../web/src/areas/roadside-damage.ts';
import { speedSigns } from '../web/src/speed-signs.ts';
import { limitAt, travelTime } from '../web/src/speed-profile.ts';
import { projectOnEdge, sampleEdge } from '../web/src/tour-rules.ts';
import { AREAS } from '../web/src/area.ts';
import { mergeShoreAfterCrossings } from '../web/src/area-crossings-rules.ts';
import { OBSERVED_ROAD_SIGNS } from '../web/src/road-signs.ts';
import { approach, arrival } from '../web/src/cab/trip.ts';
import { remoteMap } from '../web/src/cab/maps.ts';
import { judiqueHighway, paintLocalBridges } from '../web/src/judique-highway.ts';
import { mabouRoadOverrides } from '../web/src/november-bridges.ts';

const quiet = { bodies: [], signal: Infinity, held: false, signalled: () => false };
const close = (a, b, tolerance = 1e-5) => assert.ok(Math.abs(a-b) <= tolerance, a + ' vs ' + b);
const place = (edge, at, offset = 0) => sampleEdge(edge, at, offset, {});
const board = (z, kmh, heading = 0) => ({ road: 'Test', x: 0, z, heading, kmh });

async function drive(world, net, edge, from, to, traffic = () => quiet) {
  const a = place(edge, from, 1.65), b = place(edge, to, edge.halfWidth);
  await world.load(a.x, a.z);
  const v = car(world, CAB_SPEC, a.x, a.z, a.heading), d = new CabDriver(net, CAB_SPEC);
  const answer = d.request(v, { ...b, side: 'same' }, 'Speed check');
  assert.ok(answer.ok);
  const trace = [];
  for (let i = 0; i < 60*420 && d.state === 'driving'; i++) {
    if (i % 60 === 0) await world.load(v.x, v.z);
    const around = traffic(v, i);
    if (!around) break;
    const input = d.drive(1/60, v, around);
    if (!input) break;
    v.update(1/60, input);
    if (i % 3 === 0) trace.push({ s: projectOnEdge(edge, v.x, v.z, {}).s, kmh: 3.6*v.speed });
  }
  return { trace, eta: answer.seconds, state: d.state, elapsed: d.result?.seconds };
}

function checkCruise(trace, from, to, kmh, tolerance = 1) {
  const samples = trace.filter(r => r.s >= from && r.s <= to).map(r => r.kmh);
  assert.ok(samples.length >= 50, 'a sustained run');
  const mean = samples.reduce((a,b) => a+b, 0) / samples.length;
  console.log('clear run', from, to, 'target', kmh, 'mean', mean.toFixed(2), 'range', Math.min(...samples).toFixed(2), Math.max(...samples).toFixed(2));
  close(mean, kmh, tolerance);
  assert.ok(Math.max(...samples) < kmh + 1);
}

async function synthetic() {
  const road = { id: 1, name: 'Test', kind: 1, halfWidth: 3.6, pts: [[0,0],[0,-2400]] };
  const w = flatLand([road]);
  const sources = { village: [0,0], boards: [board(-300,100), board(-1600,50), board(-1400,80,Math.PI)] };
  const net = cabNetwork([road], null, null, [], undefined, sources);
  const [f,r] = net.profiles;
  assert.deepEqual([299,300,1599,1600,2300].map(s => limitAt(f,s).kmh), [70,100,100,50,50]);
  assert.deepEqual([999,1000,2200].map(s => limitAt(r,s).kmh), [70,80,80]);
  const flipped = cabNetwork([{ ...road, pts: [...road.pts].reverse() }], null, null, [], undefined, sources);
  assert.deepEqual(flipped.profiles, [r,f]);
  // This dead end has a different limit on the way back. Turn nine metres
  // before the tip, then meet the 70 board twelve metres along the reverse edge.
  const posts = speedSigns(net, { forEachNearbySegment(x,z,reach,visit) { visit(road,0); } }, [0,0], []);
  assert.equal(posts.entryAt.get(1), 12);
  const signed = { ...net, ...posts };
  assert.equal(approachSpeed(signed,0,1,11.99),50);
  assert.equal(approachSpeed(signed,0,1,12),70);
  const back = planRoute(signed, place(net.graph.edges[0],2350,1.65),
    { ...place(net.graph.edges[1],500,3.6), side:'same' }, CAB_SPEC.halfWidth);
  assert.equal(back.legs[0].to, 2391);
  close(back.seconds, 22 + (41+3)*3.6/50 + (500-12)*3.6/70);
  for (const speed of [0,2]) {
    const late = planRoute(signed, place(net.graph.edges[0],2392,1.65),
      { ...place(net.graph.edges[1],500,3.6), side:'same' }, CAB_SPEC.halfWidth, { speed });
    const reverse = late.legs.at(-1);
    assert.equal(late.startRound, !speed);
    close(late.seconds, 12 + (8-reverse.from + 12-reverse.from)*3.6/50 + (500-12)*3.6/70);
    const line = driveLines(signed,late,CAB_SPEC).at(-1);
    close(line.pts[0].speed,50/3.6);
    close(line.pts[15].speed,70/3.6);
  }
  // Exercise the same collision registration, tip and reset as a fitted sign.
  const post = posts.generated.find(b => b.entry.text === '100');
  let tipped, hits = 0;
  const damage = new RoadsideDamage(w.terrain, null, null, {
    placed:posts.generated, tip(b,tilt) { assert.equal(b,post); tipped=tilt; },
  }, null, { smash() { hits++; } });
  const hit = { x:post.x, y:10, z:post.z+1.8, speed:10, vx:0, vz:-10, heading:0, spec:CAB_SPEC };
  damage.step(1/60,hit); damage.step(1/60,hit);
  assert.ok(tipped && hits===1);
  damage.reset();
  assert.equal(tipped,undefined);
  const seconds = 3.6*(270/70 + 1300/100 + 650/50);
  close(travelTime(f,30,2250), seconds);
  const turn = planRoute(net, place(net.graph.edges[0],1000,1.65),
    { ...place(net.graph.edges[1],2100,3.6), side:'same' }, CAB_SPEC.halfWidth, { speed:20 });
  assert.equal(turn.legs.length, 2);
  assert.ok(turn.legs[0].round && turn.legs[0].to > 1000);
  close(turn.seconds, 12 + turn.legs.reduce((sum, l) => sum + travelTime(net.profiles[l.edge], l.from, l.to), 0));
  const trip = await drive(w,net,net.graph.edges[0],30,2250);
  close(trip.eta, seconds);
  assert.equal(trip.state, 'arrived');
  checkCruise(trip.trace,550,1300,100);
  checkCruise(trip.trace,1750,2090,50);
  assert.ok(trip.trace.filter(p => p.s < 300).every(p => p.kmh < 70.2));
  close(trip.trace.find(p => p.s >= 1600).kmh,50,.5);
  for (const red of [true,false]) {
    const blocked = await drive(w,net,net.graph.edges[0],30,2250,(v,i) => {
      if (i > 1200 && v.speed < .2) return null;
      const distance = 1200 + v.z;
      return red ? { ...quiet, signal: distance <= 80 ? distance : Infinity } :
        { ...quiet, bodies: [{ x:1.65, z:-1200, vx:0, vz:0, heading:0, halfWidth:1, halfLength:2 }] };
    });
    const last = blocked.trace.at(-1);
    assert.ok(last.s > 1170 && last.s < 1198 && last.kmh < 2, JSON.stringify({red,last}));
  }
  console.log('PASS directed profiles, reversed vertices, partial ETA, braking for a drop, a red light and a stopped car');
}

function onRoad(net, name, x, z, heading) {
  let best;
  for (const e of net.graph.edges) {
    if (e.wrongWay || e.roadName !== name) continue;
    const p = projectOnEdge(e,x,z,{});
    if (Math.cos(p.heading-heading) < .6 || best && p.dist >= best.dist) continue;
    best = { ...p, edge:e, kmh:limitAt(net.profiles[e.id],p.s).kmh };
  }
  return best;
}

function land() {
  const maps = new Map(), seen = [];
  for (const {id} of AREAS) {
    const map = readMap(id,landDir(id));
    if (id === 'mabou') map.data.roads = mabouRoadOverrides(map.data.roads, true, id);
    if (id === 'judique') {
      judiqueHighway(map.data.roads, map.manifest.village, true)?.applyToRoads(map.data.roads);
      map.markers = paintLocalBridges(map.data.roads);
    }
    const {roads} = openLand(map), net = network(roads,map.bounds);
    // The journey planner reads remote road files without building terrain.
    const remote = remoteMap(id, map.manifest, map.data, mapEntries(map)).net;
    assert.equal(remote.profiles.length, net.profiles.length, id + ' directed edges');
    for (const e of net.graph.edges) {
      assert.deepEqual(remote.profiles[e.id], net.profiles[e.id], id + ' edge ' + e.id);
      assert.equal(remote.entryAt.get(e.id), net.entryAt.get(e.id), id + ' entry ' + e.id);
    }
    const signs = mapSigns(map,roads), boards = [...signs.filter(b => b.entry.kind === 'speed'), ...net.generated];
    const totals = { osm:0, inferred:0, fallback:0, posted:0 };
    let metres = 0, inside = 0, entrances = 0;
    maps.set(id, {net, village:map.manifest.village});
    for (const b of boards) {
      const p = onRoad(net,b.entry.road || null,b.cx,b.cz,-b.yaw);
      assert.ok(p && p.dist < 1, id + ' ' + JSON.stringify(b.entry));
      assert.equal(+b.entry.text,limitAt(net.profiles[p.edge.id],p.s+.01).kmh, JSON.stringify(b.entry));
      if (!net.generated.includes(b)) {
        seen.push(b.entry);
        continue;
      }
      const near = roads.nearest(b.x,b.z,25,r => r.kind <= 3 ||
        r.kind === 4 && ['Marina Road','Troy Hill Drive','Tranquil Shore Road'].includes(r.name));
      assert.ok(!near || near.dist > near.road.halfWidth + .65, 'outside the road ' + JSON.stringify(b.entry));
      assert.ok((b.x-b.cx)*Math.cos(p.heading)+(b.z-b.cz)*Math.sin(p.heading) > 2, 'right shoulder');
      assert.ok(boards.every(o => o===b || Math.hypot(o.x-b.x,o.z-b.z) >= 3), 'no duplicate post');
    }
    // Enumerate every legal incoming turn independently of sign generation.
    for (const e of net.graph.edges) {
      if (e.wrongWay) continue;
      const profile = net.profiles[e.id];
      const verify = (s,kmh) => {
        const p = place(e,s);
        const matches = boards.filter(b => Math.hypot(b.cx-p.x,b.cz-p.z) < 1 && Math.cos(b.yaw+p.heading) > .75 && +b.entry.text===kmh);
        assert.equal(matches.length,1,JSON.stringify([id,e.id,e.roadName,s,kmh]));
      };
      assert.equal(profile[0].at,0);
      for (const [i,step] of profile.entries()) {
        assert.ok(step.kmh > 0 && step.at <= e.length && (!i || step.at > profile[i-1].at));
        totals[step.source] += (profile[i+1]?.at ?? e.length) - step.at;
        if (i && step.kmh !== profile[i-1].kmh) { verify(step.at,step.kmh); inside++; }
      }
      metres += e.length;
      for (const l of net.links[e.id]) {
        const next = net.graph.edges[l.to], end = l.round ? roundStation(e) : e.length;
        const start = l.round ? e.length - end : 0;
        const before = limitAt(profile, end).kmh, after = limitAt(net.profiles[l.to], start).kmh;
        if (before === after) continue;
        const s = net.entryAt.get(l.to);
        assert.ok(s >= start && s < next.length, JSON.stringify([id,e.id,l.to,s,start]));
        assert.equal(approachSpeed(net,e.id,l.to,s-.001),before);
        assert.equal(approachSpeed(net,e.id,l.to,s),after);
        const p = place(next,s);
        assert.equal(boards.filter(b => Math.hypot(b.cx-p.x,b.cz-p.z)<1 && Math.cos(b.yaw+p.heading)>.75 && +b.entry.text===after).length,1,JSON.stringify([id,next.id,next.roadName,s,after]));
        entrances++;
      }
    }
    close(Object.values(totals).reduce((a,b)=>a+b,0),metres);
    console.log(id,'directed km', (metres/1000).toFixed(2), 'OSM %', (100*totals.osm/metres).toFixed(1),
      'no OSM km', ((metres-totals.osm)/1000).toFixed(2), 'inferred km', (totals.inferred/1000).toFixed(2),
      'fallback km', (totals.fallback/1000).toFixed(2), 'inside',inside,'turns',entrances,'entry posts',net.entryAt.size,'generated',net.generated.length);
  }
  // Sample the source itself, including opposite values on one OSM way.
  const {net, village:[east,north]} = maps.get('pointtupper');
  for (const [road,x,y,bearing,kmh,way] of [
    ['Reeves Street',627679,5053257,109,70,626390420],
    ['Reeves Street',627949,5053014,324,50,295033946],
    ['Highway 104',624095,5056087,100,50,626391257],
    ['Highway 104',624089,5056088,281,70,626391257],
  ]) {
    const p = onRoad(net,road,x-east,north-y,bearing*Math.PI/180);
    assert.ok(p.dist < 2);
    const step = limitAt(net.profiles[p.edge.id],p.s);
    assert.deepEqual([step.source,step.kmh,step.way],['osm',kmh,way]);
  }
  const joins = mergeShoreAfterCrossings();
  for (const c of joins) {
    const src = maps.get(c.from), dst = maps.get(c.to);
    const gate = curbsNear(src.net, approach(src,c), CAB_SPEC.halfWidth)[0];
    const a = arrival(dst,c);
    assert.ok(gate && a, JSON.stringify(c));
    const next = locate(dst.net,a.x,a.z,a.heading);
    const before = limitAt(src.net.profiles[gate.edge],gate.s);
    const after = limitAt(dst.net.profiles[next.edge],next.s);
    assert.equal(before.kmh,after.kmh,JSON.stringify(c));
    // A reloaded map must not put a second post on the same approach.
    for (const [map,edge,station] of [[src,gate.edge,gate.s],[dst,next.edge,next.s]]) {
      const entry = map.net.entryAt.get(edge);
      assert.ok(!entry || entry <= station, JSON.stringify([c,entry,station]));
    }
  }
  const observed = OBSERVED_ROAD_SIGNS.filter(s=>s.kind==='speed');
  assert.equal(observed.length,22);
  for (const s of observed) {
    // The town refits Henry Paint's old pin to station 54.6 on its surveyed verge.
    const [east,north] = s.road === 'Henry Paint Street' ? [628352.84,5051570.03] : s.at;
    assert.ok(seen.some(b => b.road === s.road && b.bearing === s.bearing && b.text === s.text &&
      Math.hypot(b.at[0]-east,b.at[1]-north) < 15), JSON.stringify(s));
  }
  console.log('PASS',joins.length,'crossings, every directed transition,',observed.length,'catalogue boards and',seen.length,'placements including overlaps and local additions');
}

async function real() {
  const m = readMap('pointtupper',landDir('pointtupper')), w = openLand(m), n = network(w.roads,m.bounds);
  for (const [name,roadId,forward,from,to,kmh] of [
    ['Industrial Park Road',107,true,1400,2000,70], ['Industrial Park Road',107,false,900,1300,70],
    ['Highway 4',91,true,900,1300,80], ['Reeves Street',1530,true,120,210,50],
  ]) {
    const edge = n.graph.edges.filter(e => e.roadName===name && e.roadId===roadId && (e.id < e.twin)===forward).sort((a,b)=>b.length-a.length)[0];
    const trip = await drive(w,n,edge,18,edge.length-16);
    assert.equal(trip.state,'arrived');
    console.log(name,forward?'forward':'reverse','ETA',trip.eta.toFixed(2),'actual',trip.elapsed.toFixed(2));
    checkCruise(trip.trace,from,to,kmh);
    if (roadId===107 && forward) {
      const at = n.profiles[edge.id].find(p=>p.kmh===60).at;
      const crossing = trip.trace.find(p=>p.s>=at);
      console.log('60 board',at.toFixed(2),crossing);
      close(crossing.kmh,60,1);
    }
  }
}
if (process.argv.includes('--land')) land();
else if (process.argv.includes('--drive')) await real();
else await synthetic();
