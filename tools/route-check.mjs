// Count and verify real baked route membership. No renderer or browser is needed.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Roads } from '../web/src/roads.ts';
import { Props } from '../web/src/props.ts';
import { Route, ROUTE_ROADS, JUDIQUE_ROUTE_ROADS } from '../web/src/route.ts';
import { careerKey, makeDay, missedCustomers } from '../web/src/shift-rules.ts';
import { village, terrain, roads, propsData } from './shift-fixture.mjs';
const props = new Props(propsData, village, terrain), route = new Route(roads, props);
assert.deepEqual(route.runs.map((r) => [r.rural.length, r.sites.length]), [[56,0],[36,0],[40,0],[51,1],[27,1],[48,2],[57,1],[50,1]]);
assert.equal(route.rural.length, 365); assert.equal(route.members.size,371);
assert.equal(props.mail.length - route.rural.length, props.sites.length === 7 ? 103 : 104);
assert.equal(route.forDay(1), route.forDay(9)); assert.equal(route.forDay(3),route.runs[2]);
assert.equal(route.forDay(1,4),route.runs[3]); assert.ok(route.runs[7].rural.includes(route.late));
const moved = [];
for (const [i,p] of [...props.mail,...props.sites].entries()) {
  const nearest=roads.nearest(p.x,p.z,256,r=>r.kind>=1&&r.kind<=3);
  assert.ok(nearest,'every target has a nearby public road');
  const stop = route.members.get(i);
  if (ROUTE_ROADS.includes(nearest.road.name)) assert.equal(stop?.hit.road.id, nearest.road.id);
  else if (stop) moved.push([i, nearest.road.name, stop.hit.road.name]);
}
assert.deepEqual(moved, [[165, 'Weaver Lane', 'Highway 252'], [166, 'Weaver Lane', 'Highway 252']]);
for (const run of route.runs) {
  assert.ok(run.start); const first=run.stops[0];
  const stop=[...props.mail,...props.sites][first.index];
  const startRoad=roads.nearest(run.start.x,run.start.z,2,r=>r.kind>=1&&r.kind<=3);
  assert.ok(startRoad,'run starts on a public road');
  const ahead=(stop.x-run.start.x)*Math.sin(run.start.heading)-(stop.z-run.start.z)*Math.cos(run.start.heading);
  assert.ok(ahead>=-1,`${run.name}: first box is ahead`);
  assert.ok(ahead<=36,`${run.name}: start is about 30m before first box`);
  for (let i=1;i<run.stops.length;i++) assert.ok(run.stops[i].section>=run.stops[i-1].section);
}
// Geometry, not baked IDs or a diagonal through the village, splits Highway 19.
const h19=route.runs.flatMap(r=>r.stops).filter(s=>s.hit.road.name==='Highway 19');
assert.equal(h19.filter(s=>s.section===0).length,56); assert.equal(h19.filter(s=>s.section===17).length,42);
let fixedFlags;
for(let day=1;day<=64;day++){
  const run=route.forDay(day), active=new Set([...run.rural,...run.sites]);
  const d=makeDay(day,props.mail.length+props.sites.length,{...run,allRural:route.rural,downCandidates:route.downCandidates});
  for(let i=0;i<d.pieces.length;i++)if(!active.has(i))assert.deepEqual([d.pieces[i],d.stuffed[i],d.down[i],d.flags[i]],[0,false,false,false]);
  const due=run.rural.filter(i=>d.pieces[i]>0);
  assert.equal(d.stuffed.filter(Boolean).length,Math.max(1,Math.round(due.length/12)));
  assert.ok(d.down.filter(Boolean).length>=1 && d.down.filter(Boolean).length<=2);
  for(const i of run.rural)if(d.stuffed[i])assert.ok(d.pieces[i]>0 && !d.down[i]);
  const allFlags=route.runs.flatMap(r=>makeDay(day,d.pieces.length,{...r,allRural:route.rural,downCandidates:route.downCandidates}).flags.flatMap((v,i)=>v?[i]:[])).sort((a,b)=>a-b);
  if(fixedFlags)assert.deepEqual(allFlags,fixedFlags);else fixedFlags=allFlags;
  assert.equal(allFlags.length,5);
  assert.ok(missedCustomers(day,d.pieces).length<=3);
}
// A junction can move a rural box to its route road. Parallel roads, boxes farther
// along the side road, and sites retain their nearest public road.
const fixtureRoads = new Roads({roads:[
  {id:1,name:'Highway 252',kind:1,halfWidth:3,bridge:false,pts:[[0,0],[100,0]]},
  {id:2,name:'Hunters Road',kind:3,halfWidth:3,bridge:false,pts:[[0,10],[100,10]]},
  {id:3,name:'Private',kind:4,halfWidth:1,bridge:false,pts:[[0,4],[100,4]]},
  {id:4,name:'Side Lane',kind:2,halfWidth:1.5,bridge:false,pts:[[50,0],[50,10]]},
  {id:5,name:'Other Lane',kind:2,halfWidth:1.5,bridge:false,pts:[[80,10],[80,0]]},
  {id:6,name:'Parallel Lane',kind:2,halfWidth:1.5,bridge:false,pts:[[10,5],[18,5]]},
]},[0,0],terrain);
const fake=(x,z)=>({x,z,motion:{}});
const synthetic = new Route(fixtureRoads, {
  // fake(14,-3.2) is nearer the Parallel Lane (1.8 m) than the highway (3.2 m) and within reach of the lane end;
  // only the junction test keeps it off the run, so removing or loosening that test fails here.
  mail: [fake(30,-4), fake(30,-9), fake(54,-4.3), fake(84,-4.3), fake(54,-5), fake(50.5,-4), fake(10,-5), fake(14,-3.2)],
  sites: [fake(30,-4), fake(54,-4.3)],
});
assert.deepEqual([...synthetic.members.keys()], [0, 2, 3, 8]);
assert.ok(synthetic.runs[3].stops.every((stop) => stop.hit.road.id === 1));
assert.equal(careerKey(), 'mmm.shift.v1');
assert.equal(careerKey('mabou'), 'mmm.shift.v1');
assert.equal(careerKey('judique'), 'mmm.shift.judique.v1');

// Synthetic Judique route checks (run with or without baked data): 3-way Highway 19 split in both directions,
// disconnected MacEachern Road north/south lines (no 10 km run.start teleport), and Walkers Cove fallback.
for (const reversed of [false, true]) {
  const h19Pts = reversed ? [[0, -600], [0, 200]] : [[0, 200], [0, -600]];
  const jSynthRoads = new Roads({ roads: [
    { id: 1, name: 'Highway 19', kind: 1, halfWidth: 3.5, bridge: false, pts: h19Pts },
    { id: 2, name: 'Walkers Cove Road', kind: 2, halfWidth: 2.5, bridge: false, pts: [[0, -300], [-100, -300]] },
    { id: 3, name: 'MacEachern Road', kind: 3, halfWidth: 2.5, bridge: false, pts: [[200, 400], [320, 400]] },
    { id: 4, name: 'MacEachern Road', kind: 3, halfWidth: 2.5, bridge: false, pts: [[2000, -8000], [2120, -8000]] },
  ] }, [0, 0], terrain);
  const jSynth = new Route(jSynthRoads, {
    // Remember world z = village[1] - northing, so y=+100 -> z=-100 (north), y=-100 -> z=+100 (south of village), y=-450 -> z=+450 (south of Walkers Cove at y=-300).
    mail: [fake(3, -100), fake(3, 100), fake(3, 450), fake(205, -400), fake(2005, 8000)],
    sites: [],
  }, true, 'judique');
  assert.deepEqual(jSynth.runs[0].rural, [0], `reversed=${reversed}: north Hwy 19 in Run 1`);
  assert.deepEqual(jSynth.runs[2].rural, [1], `reversed=${reversed}: mid Hwy 19 in Run 3`);
  assert.deepEqual(jSynth.runs[4].rural, [2], `reversed=${reversed}: south Hwy 19 in Run 5`);
  assert.deepEqual(jSynth.runs[1].rural, [3], `reversed=${reversed}: north MacEachern in Run 2`);
  assert.deepEqual(jSynth.runs[5].rural, [4], `reversed=${reversed}: south MacEachern in Run 6`);
  assert.ok(Math.hypot(jSynth.runs[1].start.x - 205, jSynth.runs[1].start.z - (-400)) < 40, 'north MacEachern start stays on north road');
  assert.ok(Math.hypot(jSynth.runs[5].start.x - 2005, jSynth.runs[5].start.z - 8000) < 40, 'south MacEachern start stays on south road');
}
// Walkers Cove Road absent -> Highway 19 falls back cleanly to midpoint south of village.
{
  const jFallbackRoads = new Roads({ roads: [
    { id: 1, name: 'Highway 19', kind: 1, halfWidth: 3.5, bridge: false, pts: [[0, 200], [0, -600]] },
  ] }, [0, 0], terrain);
  const jFallback = new Route(jFallbackRoads, { mail: [fake(3, -100), fake(3, 100), fake(3, 500)], sites: [] }, true, 'judique');
  assert.deepEqual([jFallback.runs[0].rural, jFallback.runs[2].rural, jFallback.runs[4].rural], [[0], [1], [2]]);
}

// Judique baked route: all 340 rural mailboxes across 32 named roads and 7 ordered runs.
const judiqueRoot = existsSync('../data/baked/areas/judique/manifest.json') ? '../data/baked/areas/judique' : 'data/baked/areas/judique';
if (existsSync(`${judiqueRoot}/manifest.json`)) {
  const jManifest = JSON.parse(readFileSync(`${judiqueRoot}/manifest.json`, 'utf8'));
  const jRoads = new Roads(JSON.parse(readFileSync(`${judiqueRoot}/roads.json`, 'utf8')), jManifest.village, terrain);
  const jProps = new Props(JSON.parse(readFileSync(`${judiqueRoot}/props.json`, 'utf8')), jManifest.village, terrain);
  const jRoute = new Route(jRoads, jProps, true, 'judique');
  assert.deepEqual(jRoute.runs.map((r) => [r.rural.length, r.sites.length]), [[53,0],[42,0],[54,0],[43,0],[54,0],[38,0],[56,0]]);
  assert.equal(jRoute.rural.length, 340);
  assert.equal(jRoute.members.size, 340);
  assert.equal(jProps.mail.length - jRoute.rural.length, 0);
  assert.equal(jRoute.forDay(1), jRoute.forDay(8));
  assert.equal(jRoute.forDay(3), jRoute.runs[2]);
  assert.equal(jRoute.forDay(1, 5), jRoute.runs[4]);
  assert.ok(jRoute.runs[6].rural.includes(jRoute.late));
  for (const [i, p] of jProps.mail.entries()) {
    const nearest = jRoads.nearest(p.x, p.z, 256, (r) => r.kind >= 1 && r.kind <= 3);
    assert.ok(nearest, `Judique box ${i} has a nearby public road`);
    assert.ok(JUDIQUE_ROUTE_ROADS.includes(nearest.road.name), `Judique box ${i} road on route: ${nearest.road.name}`);
    assert.equal(jRoute.members.get(i)?.hit.road.id, nearest.road.id);
  }
  const jH19 = jRoute.runs.flatMap((r) => r.stops).filter((s) => s.hit.road.name === 'Highway 19');
  assert.equal(jH19.filter((s) => s.section === 0).length, 35);
  assert.equal(jH19.filter((s) => s.section === 7).length, 35);
  assert.equal(jH19.filter((s) => s.section === 21).length, 54);
  const jMac = jRoute.runs.flatMap((r) => r.stops).filter((s) => s.hit.road.name === 'MacEachern Road');
  assert.equal(jMac.filter((s) => s.section === 5).length, 1);
  assert.equal(jMac.filter((s) => s.section === 24).length, 3);
  for (const run of jRoute.runs) {
    assert.ok(run.start, `${run.name}: start pose`);
    const first = run.stops[0], stop = jProps.mail[first.index];
    const startRoad = jRoads.nearest(run.start.x, run.start.z, 2, (r) => r.kind >= 1 && r.kind <= 3);
    assert.ok(startRoad, `${run.name}: starts on a public road`);
    const ahead = (stop.x - run.start.x) * Math.sin(run.start.heading) - (stop.z - run.start.z) * Math.cos(run.start.heading);
    assert.ok(ahead >= -1, `${run.name}: first box is ahead (${ahead})`);
    assert.ok(ahead <= 36, `${run.name}: start is about 30m before first box (${ahead})`);
    for (let i = 1; i < run.stops.length; i++) assert.ok(run.stops[i].section >= run.stops[i - 1].section);
  }
  let jFixedFlags;
  for (let day = 1; day <= 64; day++) {
    const run = jRoute.forDay(day), active = new Set([...run.rural, ...run.sites]);
    const d = makeDay(day, jProps.mail.length + jProps.sites.length, { ...run, allRural: jRoute.rural, downCandidates: jRoute.downCandidates });
    for (let i = 0; i < d.pieces.length; i++) if (!active.has(i)) assert.deepEqual([d.pieces[i], d.stuffed[i], d.down[i], d.flags[i]], [0, false, false, false]);
    const due = run.rural.filter((i) => d.pieces[i] > 0);
    assert.equal(d.stuffed.filter(Boolean).length, Math.max(1, Math.round(due.length / 12)));
    assert.ok(d.down.filter(Boolean).length >= 1 && d.down.filter(Boolean).length <= 2);
    const allFlags = jRoute.runs.flatMap((r) => makeDay(day, d.pieces.length, { ...r, allRural: jRoute.rural, downCandidates: jRoute.downCandidates }).flags.flatMap((v, i) => v ? [i] : [])).sort((a, b) => a - b);
    if (jFixedFlags) assert.deepEqual(allFlags, jFixedFlags); else jFixedFlags = allFlags;
    assert.equal(allFlags.length, 5);
  }
  console.log(`PASS Judique route: ${jRoute.rural.length} rural boxes across ${jRoute.runs.length} runs.`);
  for (const [i, r] of jRoute.runs.entries()) console.log(`  Judique Run ${i + 1}: ${r.name}: ${r.rural.length} boxes.`);
}
console.log('PASS: baked counts, lane-mouth ownership, sites, Highway 19 split, eight ordered runs, road starts, run cycle/override, 64 daily draws, fixed flag customers.');
for (const [i, from, to] of moved) console.log(`Moved box ${i}: ${from} -> ${to}.`);
for(const [i,r]of route.runs.entries())console.log(`Run ${i+1}: ${r.name}: ${r.rural.length} boxes, ${r.sites.length} sites.`);
