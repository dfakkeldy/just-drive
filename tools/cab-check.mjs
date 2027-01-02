// The self-driving cab: its road graph, its curbs, its driving line, and trips with the real Vehicle.
// Made-up streets run everywhere. `--real` runs the real roads and land of Port Hawkesbury in place of them, where
// data/baked has them.
// Usage: node tools/run-node-check.mjs tools/cab-check.mjs [--real [--trips N] [--seed N]]
import assert from 'node:assert/strict';
import { car, flatLand, landDir, network, openLand, readMap } from './cab-world.mjs';
import { CAB_SPEC } from '../web/src/cab/spec.ts';
import { CabDriver, PASS_AFTER, REST_TIME } from '../web/src/cab/driver.ts';
import { cabNetwork, cabRoads, curbsNear, planRoute } from '../web/src/cab/route.ts';
import { projectOnEdge, sampleEdge } from '../web/src/tour-rules.ts';
import { driveLines } from '../web/src/cab/line.ts';
import { signalGap, signalStopDistance, SIGNAL_JUNCTIONS } from '../web/src/traffic-signal-rules.ts';
import { areaPlaces } from '../web/src/places-areas.ts';
import { GARAGE, isDroneVehicle, isRacingCar, pickerCar, readVehicle } from '../web/src/garage.ts';
import { AmbientTraffic } from '../web/src/ambient-traffic.ts';
import { pushOut } from '../web/src/parked.ts';
import { RIDE_KINDS } from '../web/src/ride-kinds.ts';

const W = CAB_SPEC.halfWidth, DT = 1 / 60;
const street = (id, name, pts, more = {}) => ({ id, name, kind: 2, halfWidth: 3.5, pts, ...more });
const quiet = () => ({ bodies: [], signal: Infinity, held: false, signalled: () => false });
const body = (x, z, heading = 0, speed = 0) => ({ x, z, heading, vx: Math.sin(heading) * speed, vz: -Math.cos(heading) * speed, halfLength: 2.25, halfWidth: .9 });

/** Drive until the trip changes state. Every step is checked: no jump, and the wheels stay on a street. Made-up corners
 *  are square. A real curb is round, so an inner wheel may pass a made-up edge by `edge` metres. */
async function ride(world, driver, v, around, { limit = 400, until = d => d.state !== 'driving', each, edge = .5, outside, solids } = {}) {
  let t = 0, n = 0, worst = -9, top = 0, where = '', touched = 0, x = v.x, z = v.z;
  for (; t < limit && !until(driver); t += DT) {
    if (Math.round(t / DT) % 60 === 0) await world.load(v.x, v.z);
    const a = typeof around === 'function' ? around(t) : around, pedals = driver.drive(DT, v, a);
    if (!pedals) break;
    // While the game holds the car it ignores the pedals, as main.ts does.
    v.update(DT, a.held ? { throttle: 0, steer: 0, handbrake: true } : pedals, solids && (() => { const px = v.x, pz = v.z; pushOut(v, solids); if (Math.hypot(v.x - px, v.z - pz) > 1e-6) touched++; }));
    const step = Math.hypot(v.x - x, v.z - z);
    assert.ok(step < Math.abs(v.speed) * DT + (solids ? .3 : .06), `no jump: ${step.toFixed(2)} m in one step at ${Math.round(v.x)},${Math.round(v.z)}`);
    x = v.x; z = v.z; top = Math.max(top, v.speed);
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    if (++n % 4 === 0) for (const f of [1, -1]) for (const r of [1, -1]) {
      const px = v.x + s * f * 1.28 + c * r * .79, pz = v.z - c * f * 1.28 + s * r * .79, out = (outside ?? plain)(world, px, pz, v.y);
      if (out > worst) { worst = out; where = `${Math.round(px)},${Math.round(pz)} ${driver.doing}`; }
    }
    each?.(t, v, driver);
  }
  assert.ok(worst < edge, `the wheels stay on the street: ${worst.toFixed(2)} m outside at ${where}`);
  return { seconds: t, worst, top, touched };
}
const plain = (world, x, z) => { let out = 9; for (const r of world.roads.roads) for (let i = 0; i + 1 < r.pts.length; i++) out = Math.min(out, toSegment(x, z, r.pts[i], r.pts[i + 1]) - r.halfWidth); return out; };
function toSegment(x, z, [ax, az], [bx, bz]) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t); }
const start = (roads, x, z, heading) => { const world = flatLand(roads), net = network(world.roads, world.bounds), v = car(world, CAB_SPEC, x, z, heading); return { world, net, v, driver: new CabDriver(net, CAB_SPEC) }; };
const arrived = (d, near = 1) => { assert.equal(d.result?.end, 'arrived', `${d.trip?.label ?? d.result?.label}: arrived, not ${d.result?.end ?? d.state}: ${d.doing}`); assert.equal(d.state, 'arrived'); assert.ok(d.result.curbError < near, `at the curb: ${d.result.curbError.toFixed(2)} m`); return d.result; };

const REAL = process.argv.includes('--real');
if (process.argv.includes('--braking')) await brakingSweep();
else if (!REAL) await madeUp(); else await real();

async function madeUp() {
await brakingSweep(false);
// ---- The ride ----
{
  const saved = id => () => ({ getItem: () => id }), q = text => new URLSearchParams(text);
  assert.equal(pickerCar(q('vehicle=cab'), true, saved(null)), 'cab'); assert.equal(pickerCar(q(''), true, saved('cab')), 'cab');
  assert.equal(pickerCar(q('vehicle=gt'), true, saved('cab')), 'gt', 'the address wins over the saved ride');
  for (const text of ['vehicle=car', 'vehicle=bike', 'vehicle=drone', 'car=sxs', 'era=1884', 'era=1884&vehicle=cab']) assert.equal(pickerCar(q(text), true, saved('cab')), null, text);
  assert.equal(pickerCar(q('vehicle=cab'), false, saved('cab')), null, 'mail play keeps the mail car');
  assert.equal(isRacingCar(q('vehicle=cab'), true, saved('gt')), false); assert.equal(isDroneVehicle(q('vehicle=cab'), true, saved('drone')), false);
  assert.equal(readVehicle(q('vehicle=cab'), true, saved('bike')).id, 'car', 'it drives in the car’s place');
  // The room server and the replays know a fixed list of rides. The cab is not one of them, so it changes neither.
  assert.ok(!RIDE_KINDS.includes('cab') && !GARAGE.some(e => e.id === 'cab'));
}

// A slow leader, a thin contact and a red light in the same 5 fps ride.
// Measure position after collision resolution, before the next substep.
{
  const road = street(1, 'Main', [[-1600,0],[1600,0]], {
    kind: 1, halfWidth: 7.55, throughLanes: [[0,1.8,1.8],[3200,1.8,1.8]],
  });
  const { driver:d, v } = start([road],0,1.8,Math.PI/2);
  assert.ok(d.request(v,{x:620,z:1.8},'Express',true).ok);
  const post = {x:260,z:1.8,half:.05,halfWidth:.05,heading:0};
  let x=v.x,z=v.z,t=0,clearance=Infinity,hits=0,steps=0,drift=0;
  const step = v.guidedStep.bind(v);
  v.guidedStep = (...args) => {
    step(...args);
    const kmh = Math.hypot(v.x-x,v.z-z)*120*3.6;
    if (v.speed) { assert.ok(Math.abs(kmh-200)<1e-6); steps++; }
    clearance=Math.min(clearance,Math.hypot(v.x-(80+8*t),v.z-1.8));
    if(v.x>230 && v.x<490) drift=Math.max(drift,Math.abs(v.z-1.8));
    x=v.x;z=v.z;t+=1/120;
  };
  for(let i=0;i<100 && d.state==='driving';i++){
    const input = d.drive(.2,v,{...quiet(),signal:0,bodies:[body(80+t*8,1.8,Math.PI/2,8),body(320+t*8,5.4,Math.PI/2,8)]});
    v.update(.2,input,()=>{ if(pushOut(v,[post])>0) hits++; });
    if(i===30){
      d.stop(v);
      const hold=d.drive(.2,v,quiet());
      v.update(.2,hold);
      assert.equal(v.speed,0);
      assert.equal(hold.throttle,0);
      assert.ok(d.resume(v).ok);
    }
  }
  arrived(d);
  assert.ok(drift<.1,'stay out of the occupied parallel lane: '+drift);
  assert.ok(steps>1200 && clearance>3 && hits>0, JSON.stringify({steps,clearance,hits}));
  assert.ok(d.request(v,{x:1000,z:1.8},'Regular').ok);
  const pedals=d.drive(.1,v,quiet());
  assert.equal(pedals.guide,undefined);
  v.update(.1,pedals);
  assert.ok(v.speed<1);
  console.log('Crazy Cab at 5 fps', {steps,clearance,hits});
}

// Reset uses the most recent dry road, even if the player drove first.
for (const take of [false,true]) {
  const {driver:d,v}=start([street(1,'Long Road',[[-500,0],[1500,0]])],0,1.6,Math.PI/2);
  const own={throttle:1,steer:0,handbrake:false};
  for(let i=0;i<60;i++) v.update(.1,own);
  assert.ok(d.request(v,{x:900,z:1.6},'Drop-off',true).ok);
  for(let i=0;i<300 && d.state==='driving';i++){
    v.update(.1,d.drive(.1,v,quiet()));
    if(take && v.x>600) { d.takeOver(); v.update(.1,own); break; }
  }
  assert.equal(d.state,take?'manual':'arrived');
  assert.equal(v.surfaceName,'pavement');
  const before=v.x;
  v.respawn();
  assert.ok(before-v.x>35 && before-v.x<70, 'reset back '+(before-v.x));
}

// Same geometry in both directions. A 30 m lead at 8 m/s used to
// hold the cab at 28.8 km/h for the entire minute.
for (const dir of [1, -1]) for (const test of ['clear','leader','boxed','behind','oncoming','drop','junction','single','pocket','queue','merge','catch','late','released','accelerate']) {
  const way = dir * Math.PI / 2, lane = 1.8 * dir, other = 5.4 * dir;
  const road = street(1, 'Main', [[-1600,0],[1600,0]], {
    kind: 1, halfWidth: test === 'single' ? 3.6 : 7.55,
    throughLanes: [[0,1.8,1.8],[3200,1.8,1.8]],
    ...(test === 'pocket' ? { turnLanes: [[0,5.4,5.4],[3200,5.4,5.4]] } : {}),
    ...(test === 'drop' ? { taper: [7.55,3.6] } : {}),
  });
  const roads = test === 'junction' ? [road, street(2,'Side',[[130*dir,-100],[130*dir,100]])] : [road];
  const {world,v,driver} = start(roads,0,lane,way);
  assert.ok(driver.request(v,{x:1450*dir,z:lane,side:'same'},test).ok);
  let high = 0, changes = 0, outside = false, clearance = Infinity, endSpeed = 0, samples = 0;
  let leaderX = 30;
  const traffic = t => {
    const elapsed = test === 'accelerate' ? Math.max(0,t-10) : 0, ramp = Math.min(elapsed,18/3.4);
    const x = (30 + t*8 + 3.4*ramp*(elapsed-ramp/2))*dir;
    leaderX = x;
    const bodies = test === 'clear' ? [] : [body(x,lane,way,8+3.4*ramp)];
    if (test === 'catch') bodies.push(body((-145+24*t)*dir,other,way,24));
    if (test === 'late' && 330-18*t-v.x*dir < 260) bodies.push(body((330-18*t)*dir,other,-way,18));
    if (test === 'boxed' || test === 'released' && t < 17) bodies.push(body(v.x,other,way,v.speed));
    if (test === 'behind') bodies.push(body(v.x-dir*42,other,way,26));
    if (test === 'oncoming') bodies.push(body(v.x+dir*120,other,-way,16));
    if (test === 'queue') bodies.push(body(x+dir*55,lane,way,8));
    if (test === 'merge' && t > 8 && t < 16) bodies.push(body(v.x,lane,way,v.speed));
    for (const b of bodies) {
      const side = Math.abs(b.z-v.z), along = Math.abs(b.x-v.x);
      assert.ok(along > 4.6 || side > 2.3, test + ' collision at ' + t);
    }
    return { ...quiet(), bodies };
  };
  const duration = ['leader','clear','catch','late','released','accelerate'].includes(test) ? 60 : test === 'junction' ? 10 : 24;
  await ride(world, driver, v, traffic, { limit: duration, each(t) {
    const side = v.z*dir, offset = Math.abs(Math.sin(v.heading-way));
    assert.ok(side - W - offset*2.1 > .18, test + ': stays right of yellow');
    if (test !== 'clear' && Math.abs(v.x - leaderX) < 4.5) clearance = Math.min(clearance, side-1.8-W-.9-offset*2.1);
    high = Math.max(high,side);
    if (outside !== (side > 3.6)) { changes++; outside = !outside; }
    if (test === 'merge' && t > 13 && t < 16) assert.ok(side > 4.9, 'stays out while the return is occupied');
    if (t > duration-6) { endSpeed += v.speed*3.6; samples++; }
  }});
  const pass = ['leader','merge','catch','late','released','accelerate'].includes(test);
  assert.equal(changes,pass?2:0,test+' lane changes');
  assert.ok(pass ? high > 5 && clearance > .75 && clearance < 3 : high < 2.1, test+' '+JSON.stringify({high,clearance}));
  if (duration === 60) {
    assert.ok(endSpeed/samples > 64);
    console.log('four lanes',dir,test,(endSpeed/samples).toFixed(1),'km/h',changes,'lane changes');
  }
}

// A stopped leader needs a clear lane out and a clear return. Keep
// opposing traffic flowing even after the hazard clears.
for (const test of ['free','beside','closing','crossing','diagonal','return','wrong way','queue','red','lane end']) {
  const way = Math.PI/2, end = test === 'lane end' ? 153 : 500;
  const r = street(1,'Main',[[0,0],[500,0]],{kind:1,halfWidth:7.55,sideJunctions:[],
    throughLanes:[[0,1.8,1.8],[500,1.8,1.8]],parallelLanes:[[0,5.4,5.4],[end,5.4,5.4]]});
  const {world,v,driver} = start([r],100,1.8,way);
  assert.ok(driver.request(v,{x:400,z:2,side:'same'},test).ok);
  let passed = false;
  await ride(world,driver,v,t=>{
    const bodies = [body(260-16*(t%6),-1.8,-way,16)];
    if (test !== 'lane end' || t<18) bodies.push(body(142,1.8,way));
    if (test === 'diagonal' || test === 'return') {
      // At the first chance to pass this car is still behind the cab.
      // It reaches the return path after more than four seconds.
      const [at,x0,z0,vx,vz] = test === 'diagonal' ? [19.5,154,3.5,6,2.4] : [21,160,.3,8,.5];
      const x = x0+vx*(t-at), z = z0+vz*(t-at);
      bodies.push(body(x,z,Math.atan2(vx,-vz),Math.hypot(vx,vz)));
      assert.ok(Math.abs(x-v.x)>5 || Math.abs(z-v.z)>2.8);
    }
    if (t<18) {
      if (test === 'beside' || test === 'red' && t<14) bodies.push(body(132,5.4,way));
      if (test === 'closing') bodies.push(body(60,5.4,way,16));
      if (test === 'crossing') bodies.push(body(144,-35,Math.PI,6));
      if (test === 'wrong way') bodies.push(body(235,1.8,-way,16));
      if (test === 'queue') bodies.push(body(153,1.8,way));
    }
    return {...quiet(),bodies,signal:test === 'red' && t>=14 && t<18 ? 40 : Infinity};
  },{limit:65,each(t){
    if (test !== 'free' && t<18) assert.ok(v.x<137 && v.z<2.2, test+' must wait');
    assert.ok(v.z-W-CAB_SPEC.halfLength*Math.abs(Math.sin(v.heading-way))>0, test+' yellow');
    if (Math.abs(v.x-142)<4.5 && test !== 'lane end') {
      assert.ok(v.z>4.3,test+' clear of leader');
      passed = true;
    }
  }});
  assert.equal(arrived(driver).reroutes,0);
  assert.equal(passed,test !== 'lane end');
}

// The pull-out may need more room than the route has behind its start.
// Do not reverse through a follower to get that room.
{
  const road = street(1,'Main',[[0,0],[500,0]],{kind:1,halfWidth:7.55,throughLanes:[[0,1.8,1.8],[500,1.8,1.8]]});
  const way = Math.PI/2, {world,v,driver} = start([road],100,1.8,way);
  assert.ok(driver.request(v,{x:400,z:2,side:'same'},'close start').ok);
  let backed = false;
  await ride(world,driver,v,t=>{
    const bodies = [body(109,1.8,way)];
    if (t<12) bodies.push(body(93,1.8,way));
    return {...quiet(),bodies};
  },{limit:70,each(t){
    if (t<12) assert.ok(v.x>=99.9 && v.speed>-.2);
    if (v.x<99) backed = true;
    assert.ok(v.z>1.2 && (Math.abs(v.x-109)>4.5 || v.z>4));
  }});
  assert.ok(backed);
  assert.equal(arrived(driver).reroutes,0);
}

// At a fitted stop, the cab must not cross an occupied outer lane.
{
  const r = street(1,'Main',[[-800,0],[1600,0]],{kind:1,halfWidth:7.55,throughLanes:[[0,1.8,1.8],[2400,1.8,1.8]]});
  const {world,v,driver} = start([r],0,1.8,Math.PI/2);
  let other;
  assert.ok(driver.request(v,{x:400,z:9,side:'same'},'stop').ok);
  await ride(world,driver,v,()=>{
    if (v.x<300) return quiet();
    other = (other ?? v.x-20) + 13*DT;
    assert.ok(Math.abs(v.x-other)>4.6 || 5.4-v.z>2.3);
    return {...quiet(),bodies:[body(other,5.4,Math.PI/2,13)]};
  });
  arrived(driver);
  assert.ok(v.z<2.5);
}

// The leader accelerates and stops ahead of the initially expected
// merge. Use the available dashed lane until its rear is clear.
for (const [stop,park] of [[380,320],[400,320],[420,320],[800,320],[800,700],[800,720],[800,740],[400,366],[400,370],[400,378],[400,384],[800,770]]) {
  const r = street(1,'Main',[[-400,0],[900,0]],{kind:1,halfWidth:7.55,throughLanes:[[0,1.8,1.8],[1300,1.8,1.8]]});
  const {world,v,driver} = start([r],0,1.8,Math.PI/2);
  assert.ok(driver.request(v,{x:stop,z:2,side:'same'},'delayed merge').ok);
  let x=30, speed=8, passed=false;
  await ride(world,driver,v,t=>{
    if (t>5) speed = Math.min(speed+1.5*DT,19,Math.sqrt(Math.max(0,6*(park-x))));
    x += speed*DT;
    assert.ok(v.z>1.2 && v.z<6.25, 'stay inside the marked pavement');
    if (Math.abs(x-v.x)<4.6) { assert.ok(v.z>4.2); passed=true; }
    return {...quiet(),bodies:[body(x,1.8,Math.PI/2,speed)]};
  },{limit:90});
  assert.ok(passed);
  assert.equal(arrived(driver).recoveries,0);
}

// A newly visible car cancels the pass. The leader then stops.
for (const reveal of [0,1.4,3.4,3.6,3.8]) {
  const r = street(1,'Main',[[-400,0],[1000,0]],{kind:1,halfWidth:7.55,throughLanes:[[0,1.8,1.8],[1400,1.8,1.8]]});
  const {world,v,driver} = start([r],0,1.8,Math.PI/2);
  assert.ok(driver.request(v,{x:700,z:2},'aborted pass').ok);
  await ride(world,driver,v,t=>{
    const x = 12+8*Math.min(t,3);
    assert.ok(v.z>1.2 && (Math.abs(x-v.x)>4.5 || v.z>4), 'clear of yellow and the stopped leader');
    return {...quiet(),bodies:[body(x,1.8,Math.PI/2,t<3?8:0),
      ...(t>=reveal?[body(195+5*t,5.4,Math.PI/2,5)]:[])]};
  },{limit:100});
  arrived(driver);
}

// The whole pull-in follows one curb. A station just past the last
// dash cannot make the car swing across the still occupied lane.
for (const x of [442,445,450]) {
  const r = street(1,'Main',[[0,0],[800,0]],{kind:1,halfWidth:7.55,curbAtEdge:true,
    throughLanes:[[0,1.8,1.8],[800,1.8,1.8]],parallelLanes:[[0,5.4,5.4],[440,5.4,5.4]],sideJunctions:[]});
  const {world,v,driver} = start([r],100,1.8,Math.PI/2);
  assert.ok(driver.request(v,{x,z:9,side:'same'},'last dash').ok);
  await ride(world,driver,v,()=>({...quiet(),bodies:[body(v.x-3,5.4,Math.PI/2,v.speed)]}),
    {each:()=>assert.ok(v.z<2.5)});
  arrived(driver);
}

// A stopped car right before a junction leaves no safe return. Wait
// behind it and then continue, without crossing yellow or the junction.
for (const park of [277,292]) {
  const r = street(1,'Main',[[0,0],[1000,0]],{kind:1,halfWidth:7.55,throughLanes:[[0,1.8,1.8],[1000,1.8,1.8]]});
  const {world,v,driver} = start([r,street(2,'Side',[[300,0],[300,200]])],20,1.8,Math.PI/2);
  assert.ok(driver.request(v,{x:600,z:2},'wait at junction').ok);
  await ride(world,driver,v,t=>{
    if (t<48) assert.ok(v.x<park-5 && v.z>1.2 && v.z<2.5);
    return {...quiet(),bodies:t<48?[body(park,1.8,Math.PI/2)]:[]};
  },{limit:130});
  arrived(driver);
}

// ---- The graph ----
// Close turns survive even when the side road comes first. Keep the
// earlier junction and the main road's original station coordinates.
{
  const trainor = street(1, 'Trainor Drive', [[0,0],[180,0]], {
    throughLanes: [[0,1,1],[180,2,2]],
  });
  const first = street(2, 'Malcolm Ave', [[60,0],[60,70]]);
  const side = street(3, 'Hannahs Way', [[75.64,0],[75.64,-36]]);
  const graph = (r, main = trainor, deck) => cabNetwork([r,first,main],null,null,[],deck).graph;
  const connected = g => g.nodes.some(n=>n.outEdges.length === 3 && n.outEdges.some(i=>g.edges[i].roadId===3));
  const g = graph(side);
  assert.ok(connected(g));
  const link = g.edges.find(e=>e.roadId===1 && e.id<e.twin && e.pts[0][0]===60);
  assert.ok(Math.abs(link.length-15.64)<.001 && link.halfWidth===trainor.halfWidth);
  assert.ok(Math.abs(link.throughLane(6)-(1+66/180))<.001);
  for (const bad of [{bridge:true}, {startDirection:1}, {name:'Other'}, {pts:[[75.64,0],[130,12]]},
    {pts:[[75.64,-1],[75.64,-36]]}]) assert.ok(!connected(graph({...side,...bad})));
  assert.ok(!connected(graph(side, {...trainor,startDirection:-1})));
  assert.ok(!connected(graph(side, trainor, x=>x>70)));
}

{
  // A short bridge, a taper of very short pieces, and a crossroads with no shared end: the tour's graph breaks at each.
  const taper = Array.from({ length: 7 }, (_, i) => street(20 + i, 'Main Street', [[200 + i * 5, 0], [205 + i * 5, 0]], { kind: 1, halfWidth: 7 - i * .4 }));
  const roads = [street(1, 'Main Street', [[0, 0], [90, 0]], { kind: 1 }), street(2, 'Main Street', [[90, 0], [99, 0]], { kind: 1, bridge: true }), street(3, 'Main Street', [[99, 0], [200, 0]], { kind: 1 }),
    ...taper, street(4, 'Main Street', [[235, 0], [500, 0]], { kind: 1 }), street(5, 'Cross Street', [[320, -200], [320, 200]]),
    street(6, 'Railroad', [[0, 60], [500, 60]], { kind: 3 }), street(7, 'Highway 9 EB Ramp', [[0, 80], [500, 80]]), street(8, 'Farm Track', [[0, 90], [500, 90]], { kind: 4 }), street(9, 'Far Road', [[0, 900], [500, 900]])];
  const net = cabNetwork(roads), names = new Set(net.graph.edges.map(e => e.roadName));
  assert.deepEqual([...names].sort(), ['Cross Street', 'Far Road', 'Main Street'], 'no railway, no one-way ramp, no track');
  const from = { x: 10, z: 2, heading: Math.PI / 2 }, route = planRoute(net, from, { x: 316, z: 150 }, W);
  assert.equal(typeof route, 'object', 'past the bridge and the taper, and round the crossroads'); assert.equal(route.curb.street, 'Cross Street');
  assert.ok(Math.abs(route.metres - 460) < 15, `the direct way: ${route.metres}`);
  assert.equal(planRoute(net, from, { x: 250, z: 905 }, W), 'not-connected'); assert.equal(planRoute(net, from, { x: 2000, z: 2000 }, W), 'no-street');
  assert.equal(planRoute(net, { x: 30, z: 40, heading: 0 }, { x: 324, z: 150 }, W), 'off-road', 'a field is not a start');
  // A deck over a road is not a crossroads.
  assert.equal(cabRoads(roads, x => Math.abs(x - 320) < 5).length + 1, cabRoads(roads).length);
  // Every street can be reached from every street, because a dead end is a place to turn round.
  const main = net.graph.edges.filter(e => e.roadName !== 'Far Road');
  for (const e of main) { const seen = new Set([e.id]), list = [e.id]; for (const id of list) for (const l of net.links[id]) if (!seen.has(l.to)) { seen.add(l.to); list.push(l.to); } assert.equal(seen.size, main.length); }
}

// A known one-way ramp reaches a gate between samples. It never
// offers the opposite lane or pulls over at the wall.
{
  const net = cabNetwork([street(1, 'Test Ramp', [[0,0], [170,0], [250,0]], { startDirection: 1 })], [-20,-20,200,20]);
  const at = { x: 120, z: 1.6, heading: Math.PI / 2, speed: 0 };
  const want = { x: 200, z: 0, exit: { road: 'Test Ramp', heading: at.heading } };
  const route = planRoute(net,at,want,W);
  assert.equal(typeof route,'object');
  assert.equal(planRoute(net,at,{x:50,z:0},W),'not-connected');
  assert.equal(curbsNear(net,{...want,exit:{...want.exit,heading:-at.heading}},W).length,0);
  const [line] = driveLines(net,route,CAB_SPEC);
  assert.ok(line.finish==='exit' && line.pts.at(-1).speed>1);
  const d = new CabDriver(net,CAB_SPEC);
  assert.ok(d.request(at,{x:120,z:1.6},'Here').ok);
  d.stop(at);
  for(let i=0;i<80;i++) d.drive(DT,at,quiet());
  assert.equal(d.state,'stopped');
  assert.ok(d.resume(at).ok);
  for(let i=0;i<80;i++) d.drive(DT,at,quiet());
  assert.equal(d.state,'arrived');
}

// ---- The curb ----
{
  const net = cabNetwork([street(1, 'Long Street', [[0, 0], [0, -400]])]);
  const east = curbsNear(net, { x: 20, z: -200 }, W), west = curbsNear(net, { x: -20, z: -200 }, W);
  assert.ok(east[0].sameSide && east[0].x > 1 && Math.cos(east[0].heading) > .9, 'a point to the east: stop northbound on the east side');
  assert.ok(west[0].sameSide && west[0].x < -1 && Math.cos(west[0].heading) < -.9, 'a point to the west: stop southbound');
  assert.equal(curbsNear(net, { x: 20, z: -200, side: 'same' }, W).length, 1); assert.equal(curbsNear(net, { x: 20, z: -200, reach: 5 }, W).length, 0);
  for (const z of [-1, -399]) assert.ok(curbsNear(net, { x: 20, z }, W).every(c => c.s >= 12 && c.s <= 388), 'clear of the ends');
}

// ---- Trips on made-up streets ----
const grid = [street(1, 'First Street', [[-200, 0], [0, 0], [200, 0], [400, 0]]), street(2, 'Second Street', [[-200, -160], [400, -160]]), street(3, 'North Road', [[0, 120], [0, -300]]), street(4, 'East Road', [[200, 120], [200, -300]]), street(5, 'End Court', [[400, 0], [400, 90]], { halfWidth: 3 })];
{
  // Left, right, and both ways along the same streets, one trip after another with the same car.
  const { world, v, driver } = start(grid, -150, 1.6, Math.PI / 2), ends = [];
  driver.onResult(r => ends.push(r));
  for (const [x, z, label] of [[6, -230, 'left turn'], [-150, -166, 'left again'], [194, 70, 'across'], [340, -6, 'right'], [406, 60, 'into the court'], [-120, 6, 'out of the court'], [-150, -6, 'the other side of the same street']]) {
    const answer = driver.request(v, { x, z, side: 'same' }, label);
    assert.ok(answer.ok, label + ': ' + answer.text);
    await ride(world, driver, v, quiet());
    const r = arrived(driver);
    assert.ok(r.sameSide && r.distance < 9, `${label}: ${r.distance.toFixed(1)} m`);
    assert.ok(Math.abs(v.speed) < .15, 'really at rest');
    // It stays at rest. Nothing moves it until the next request.
    const at = [v.x, v.z];
    for (let i = 0; i < 120; i++) v.update(DT, driver.drive(DT, v, quiet()));
    assert.ok(Math.hypot(v.x - at[0], v.z - at[1]) < .05, 'the parking brake holds');
  }
  assert.equal(ends.length, 7); assert.ok(ends.every(r => r.end === 'arrived') && ends.some(r => r.turnsRound > 0), 'a dead end was turned round in, by driving');
  assert.equal(new Set(ends.map(r => r.id)).size, 7);
}
{
  // The cab gives way at the end of a side street, and it waits for the cars that come.
  const { world, v, driver } = start(grid, 1.6, 100, 0);
  assert.ok(driver.request(v, { x: 150, z: 6 }, 'right turn').ok);
  let rest = 0;
  const other = t => ({ ...quiet(), bodies: t < 26 ? [0, 30, 60].map(m => body(-60 + m + (t % 3) * 10, 1.6, Math.PI / 2, 10)) : [] });
  const far = [];
  await ride(world, driver, v, other, { each: (t, c) => { if (c.z > 4 && c.z < 14 && Math.abs(c.speed) < .2) { rest += DT; far.push(c.z); } } });
  arrived(driver); assert.ok(rest > 5, `it waited at the corner: ${rest.toFixed(1)} s`); assert.ok(Math.min(...far) - CAB_SPEC.halfLength > 3.4, 'with its nose outside the other street');
}
// A side street meets a through road at an angle. A truck passes the
// cab's front corner while it waits. Keep the same stop on an empty road.
for (const angle of [.35, .45, .65, .85, 1.05, 1.4, Math.PI / 2]) for (const truck of ['none', 'moving', 'restart']) {
  const s = Math.sin(angle), c = Math.cos(angle);
  const roads = [street(1, 'Side', [[0, 150], [0, 0]], { kind: 3, halfWidth: 2.6 }),
    street(2, 'Through', [[-180*s, -180*c], [0, 0], [180*s, 180*c]], { halfWidth: 3.6 })];
  const { world, v, driver } = start(roads, 1.2, 100, 0);
  assert.ok(driver.request(v, { x: -110*s + 5*c, z: -110*c - 5*s }, 'skew').ok);
  let rest = 0, clearance = Infinity, ready;
  const solids = [];
  const traffic = t => {
    if (ready === undefined && driver.waited >= .6) ready = t;
    const elapsed = ready === undefined ? 0 : Math.max(0, t - ready - .25);
    const m = truck === 'restart' ? elapsed * elapsed - 10 : 12 * (t - 14);
    const b = { ...body(m*s - 1.8*c, m*c + 1.8*s, Math.PI - angle, truck === 'restart' ? 2 * elapsed : 12), halfLength: 4, halfWidth: 1.16 };
    if (truck === 'none') return quiet();
    solids[0] = { ...b, half: b.halfLength };
    return { ...quiet(), bodies: [b] };
  };
  const run = await ride(world, driver, v, traffic, { limit: 55, solids, each: () => {
    if (driver.doing !== 'Giving way' || Math.abs(v.speed) > .4) return;
    rest += DT;
    const skew = v.heading + angle;
    clearance = Math.min(clearance, v.z*s - v.x*c - CAB_SPEC.halfLength*Math.sin(skew) - W*Math.abs(Math.cos(skew)));
  } });
  assert.equal(run.touched, 0);
  assert.ok(clearance > 3.6 && clearance < 5.5);
  assert.ok(truck === 'none' ? rest > .5 && rest < 1 : rest > 1);
  assert.equal(arrived(driver).reroutes, 0);
}
// Stop is pressed when the pull-over target falls between the bar and
// the junction. Stay behind the bar while traffic passes in either lane.
for (const dir of [-1, 1]) {
  const angle = .45, s = Math.sin(angle), c = Math.cos(angle);
  const roads = [street(1, 'Side', [[0, 150], [0, 0]], { kind: 3, halfWidth: 2.6 }),
    street(2, 'Through', [[-180*s, -180*c], [0, 0], [180*s, 180*c]], { halfWidth: 3.6 })];
  const { world, v, driver } = start(roads, 1.2, 100, 0);
  assert.ok(driver.request(v, { x: -110*s + 5*c, z: -110*c - 5*s }, 'stop before turn').ok);
  const solids = [];
  const run = await ride(world, driver, v, t => {
    const m = dir * 12 * (t - 17);
    const b = { ...body(m*s - dir*1.8*c, m*c + dir*1.8*s, dir > 0 ? Math.PI - angle : -angle, 12), halfLength: 4, halfWidth: 1.16 };
    solids[0] = { ...b, half: b.halfLength };
    return { ...quiet(), bodies: [b] };
  }, { limit: 20, solids, until: () => false, each: () => {
    if (driver.state === 'driving' && v.z < 20) driver.stop(v);
  } });
  assert.equal(driver.state, 'stopped');
  assert.equal(run.touched, 0);
  assert.ok(v.z > 14);
}
// The truck on the left starts a quarter second after the cab releases
// the brake. The same truck staying parked must not hold up the turn.
for (const restart of [false, true, 'pair']) {
  const { world, v, driver } = start(grid, 1.6, 100, 0);
  assert.ok(driver.request(v, { x: 150, z: 6 }, 'right across a queue').ok);
  let released, moved, cleared = false;
  const solids = [];
  const traffic = t => {
    if (released === undefined && driver.waited >= .6) released = t;
    const elapsed = restart && released !== undefined ? Math.max(0, t - released - .25) : 0;
    const x = -10 + elapsed * elapsed;
    if (x > 6) cleared = true;
    const b = { ...body(x, 1.6, Math.PI / 2, 2 * elapsed), halfLength: 4, halfWidth: 1.16 };
    solids[0] = { ...b, half: b.halfLength };
    const bodies = [b];
    if (restart === 'pair') {
      const other = body(8 - .4 * elapsed, -1.6, -Math.PI / 2, .4);
      bodies.unshift(other);
      solids[1] = { ...other, half: other.halfLength };
    }
    return { ...quiet(), bodies };
  };
  const run = await ride(world, driver, v, traffic, { limit: 45, solids, each: () => {
    if (released !== undefined && moved === undefined && v.speed > 1) moved = driver.clock;
    if (restart && !cleared) assert.ok(v.z > 5, 'turn across the restarting truck');
  } });
  assert.ok(released !== undefined && (!restart || cleared));
  if (!restart) assert.ok(moved - released < 1, 'leave a parked truck behind');
  assert.equal(run.touched, 0);
  assert.equal(arrived(driver).reroutes, 0);
}
// The cab has committed to the right turn when a car in the far lane
// picks up speed. A parked truck must not keep it watching mid-turn.
for (const delay of [1.75, 2, 2.5]) {
  const { world, v, driver } = start(grid, 1.6, 100, 0);
  assert.ok(driver.request(v, { x: 150, z: 6 }, 'clear the crossing').ok);
  const truck = { ...body(-10, 1.6, Math.PI / 2), halfLength: 4, halfWidth: 1.16 };
  const solids = [{ ...truck, half: truck.halfLength }];
  let released, x = 14, speed = .4;
  const run = await ride(world, driver, v, t => {
    if (released === undefined && driver.waited >= .6) released = t;
    if (released !== undefined) {
      if (t - released > delay) speed = Math.min(6, speed + DT);
      x -= speed * DT;
    }
    const other = body(x, -1.6, -Math.PI / 2, speed);
    solids[1] = { ...other, half: other.halfLength };
    return { ...quiet(), bodies: [truck, other] };
  }, { limit: 45, solids, each: () => {
    if (v.z < 5 && v.x < 10) assert.ok(v.speed > .3, 'stopped across the near lane');
  } });
  assert.equal(run.touched, 0);
  assert.equal(arrived(driver).reroutes, 0);
}
// Both drivers stop. A left turn waits for an oncoming driver who
// has started across, even during the first metre of acceleration.
for (const [mode, distance, delay] of [['restart',11,.2],['restart',15,.45],['steady',65,0],['parked',11,0]]) {
  const { world, v, driver } = start(grid, -80, 1.6, Math.PI / 2);
  assert.ok(driver.request(v, { x: 6, z: -115 }, 'left across traffic').ok);
  let startTime, crossed = false;
  const traffic = t => {
    if (startTime === undefined && driver.waited >= delay) startTime = t;
    const elapsed = startTime === undefined ? 0 : t - startTime;
    const speed = mode === 'restart' ? 2 * elapsed : mode === 'steady' ? 5 : 0;
    const x = distance - (mode === 'steady' ? 5 * t : speed * elapsed / 2);
    if (x < -5) crossed = true;
    return { ...quiet(), bodies: [body(x, -1.6, -Math.PI / 2, speed)] };
  };
  await ride(world, driver, v, traffic, { limit: 40, each: () => {
    if (mode !== 'parked' && !crossed) assert.ok(v.x < -4, 'left turn before the ' + mode + ' driver cleared');
  } });
  assert.ok(mode === 'parked' || crossed);
  assert.equal(arrived(driver).reroutes, 0);
}
// A steady stream still leaves a shorter gap after a long wait.
for (const [speed, interval] of [[12,6], [5,7.2], [3,9], [2,10], [1,18]]) {
  const { world, v, driver } = start(grid, -80, 1.6, Math.PI / 2);
  assert.ok(driver.request(v, { x: 6, z: -115 }, 'left in a stream').ok);
  const solids = [];
  const traffic = t => {
    const bodies = [-1,0,1,2].map(i => body(speed * (interval * i - t % interval), -1.6, -Math.PI / 2, speed));
    solids.length = 0;
    for (const b of bodies) solids.push({ ...b, half: b.halfLength });
    return { ...quiet(), bodies };
  };
  const { seconds, touched } = await ride(world, driver, v, traffic, { limit: 60, solids });
  assert.equal(touched, 0);
  assert.ok(seconds > 20);
  assert.equal(arrived(driver).reroutes, 0);
}
{
  // A red light: the cab stops at the line, goes on green, and never backs up or goes another way.
  const { world, v, driver } = start(grid, -150, 1.6, Math.PI / 2), junction = { ...SIGNAL_JUNCTIONS[0], offset: 0 };
  const stops = [{ x: -6, z: 1.6, dx: -1, dz: 0, halfWidth: 3, phase: 1, junction }];
  let now = 0;
  const hook = { stopDistance: (x, z, fx, fz) => signalStopDistance(stops, now, x, z, fx, fz) };
  assert.ok(driver.request(v, { x: 150, z: 6 }, 'through the light').ok);
  let nose = -99, wait = 0;
  await ride(world, driver, v, t => { now = t; return { ...quiet(), signal: signalGap(hook, v.x, v.z, v.heading, v.speed), signalled: () => true }; }, { each: (t, c) => { if (t < 29) nose = Math.max(nose, c.x + CAB_SPEC.halfLength); if (Math.abs(c.speed) < .1) wait += DT; } });
  const r = arrived(driver);
  assert.ok(nose < -6 && nose > -9, `it stopped at the line: ${nose.toFixed(1)}`); assert.ok(wait > 8 && r.recoveries === 0 && r.reroutes === 0);
}
{
  // Slow traffic: the cab follows it and never touches it.
  const { world, v, driver } = start(grid, -150, 1.6, Math.PI / 2);
  assert.ok(driver.request(v, { x: 340, z: 6 }, 'behind a tractor').ok);
  let gap = 99;
  await ride(world, driver, v, t => ({ ...quiet(), bodies: [body(-120 + 4 * t, 1.6, Math.PI / 2, 4)] }), { limit: 500, each: (t, c) => { const x = -120 + 4 * t; if (x > c.x) gap = Math.min(gap, x - c.x - 2.25 - CAB_SPEC.halfLength); } });
  arrived(driver); assert.ok(gap > 1.5, `it kept its distance: ${gap.toFixed(1)} m`);
}
{
  // A parked car in the lane: wait, then pass it where the street is wide enough. It waits for the oncoming car first.
  const wide = grid.map(r => r.id === 1 ? { ...r, halfWidth: 4.4 } : r), { world, v, driver } = start(wide, -150, 2, Math.PI / 2), parked = body(-60, 2.6, Math.PI / 2);
  assert.ok(driver.request(v, { x: 150, z: 6 }, 'past a parked car').ok);
  let touch = 9, first = 0;
  const around = t => ({ ...quiet(), bodies: [parked, ...(t < 24 ? [body(-40 + Math.max(0, 24 - t) * 3, -2, -Math.PI / 2, 3)] : [])] });
  await ride(world, driver, v, around, { each: (t, c) => { if (Math.abs(c.x + 60) < 4.3) { touch = Math.min(touch, Math.abs(c.z - 2.6) - W - .9); first ||= t; } } });
  const r = arrived(driver); assert.ok(touch > .2, `clear of the parked car: ${touch.toFixed(2)} m`); assert.ok(first > 22 && first > PASS_AFTER, `after the oncoming car: ${first.toFixed(0)} s`); assert.equal(r.reroutes, 0);
}
{
  // The oncoming car can be far away when the cab wants to pass. It does not yield, and they never meet in its lane.
  const wide = grid.map(r => r.id === 1 ? { ...r, halfWidth: 4.4 } : r), parked = body(-60, 2.6, Math.PI / 2);
  for (const far of [60, 95, 130, 160]) {
    const { world, v, driver } = start(wide, -110, 2, Math.PI / 2);
    assert.ok(driver.request(v, { x: 150, z: 6 }, `oncoming from ${far} m`).ok);
    const x = t => -60 + far - Math.max(0, t - 9) * 13; let near = 9;
    await ride(world, driver, v, t => ({ ...quiet(), bodies: [parked, body(x(t), -2.1, -Math.PI / 2, t > 9 ? 13 : 0)] }), { each: (t, c) => { if (Math.abs(x(t) - c.x) < 4.3) near = Math.min(near, Math.abs(c.z + 2.1) - W - .9); } });
    arrived(driver); assert.ok(near > .2, `they pass each other ${near.toFixed(2)} m apart`);
  }
}
{
  // A street closed by a wreck: turn round and go another way.
  const { world, v, driver } = start(grid, 20, 1.6, Math.PI / 2), wreck = [-2.4, 0, 2.4].map(z => body(120, z, 0));
  assert.ok(driver.request(v, { x: 194, z: 70 }, 'round the block').ok);
  await ride(world, driver, v, { ...quiet(), bodies: wreck }, { limit: 300 });
  const r = arrived(driver); assert.ok(r.reroutes >= 1 && r.turnsRound >= 1, JSON.stringify(r));
}
{
  // The only street is closed: stop, say so, keep the trip, and go on when it opens.
  const { world, v, driver } = start([street(1, 'Only Street', [[0, 0], [400, 0]])], 30, 1.6, Math.PI / 2), wreck = [-2.4, 0, 2.4].map(z => body(200, z, 0));
  assert.ok(driver.request(v, { x: 350, z: 6 }, 'no way round').ok);
  await ride(world, driver, v, { ...quiet(), bodies: wreck }, { limit: 300 });
  assert.equal(driver.state, 'blocked'); assert.ok(driver.trip && !driver.result && v.x < 196, 'at rest before the wreck, with the trip kept');
  await ride(world, driver, v, quiet(), { limit: 300, until: d => d.state === 'arrived' });
  arrived(driver);
}
{
  // Stop, go on, take over, drive away by hand, and go on again from there.
  const { world, v, driver } = start(grid, -150, 1.6, Math.PI / 2);
  assert.ok(driver.request(v, { x: 194, z: 70 }, 'with a break').ok);
  await ride(world, driver, v, quiet(), { limit: 8 });
  const asked = v.x; driver.stop(v); assert.equal(driver.state, 'stopping');
  await ride(world, driver, v, quiet(), { limit: 30, until: d => d.state === 'stopped' });
  assert.equal(driver.state, 'stopped'); assert.ok(v.x - asked < 75 && Math.abs(v.speed) < .15 && v.z > 1.9, 'it pulled over soon');
  assert.ok(driver.trip, 'the destination is kept'); assert.ok(driver.resume(v).ok);
  await ride(world, driver, v, quiet(), { limit: 6 });
  driver.takeOver(); assert.equal(driver.state, 'manual'); assert.equal(driver.drive(DT, v, quiet()), null, 'the player has the wheel');
  for (let i = 0; i < 90; i++) v.update(DT, { throttle: .4, steer: 0, handbrake: false });
  for (let i = 0; i < 240; i++) v.update(DT, { throttle: 0, steer: 0, handbrake: true });
  assert.ok(driver.resume(v).ok); await ride(world, driver, v, quiet());
  assert.equal(arrived(driver).takeovers, 1);
  driver.takeOver(); assert.equal(driver.state, 'idle', 'after an arrival the player just drives away');
}
{
  // A reset or a jump ends a trip. It never counts as an arrival.
  const { world, v, driver } = start(grid, -150, 1.6, Math.PI / 2);
  assert.ok(driver.request(v, { x: 194, z: 70 }, 'moved').ok);
  await ride(world, driver, v, quiet(), { limit: 5 });
  v.place(194, 68, Math.PI); v.speed = v.vx = v.vz = 0;
  assert.equal(driver.drive(DT, v, quiet()), null); assert.equal(driver.result.end, 'moved'); assert.equal(driver.state, 'idle');
  // A refused request leaves a running trip alone; a new good one replaces it.
  const second = start(grid, -150, 1.6, Math.PI / 2);
  assert.ok(second.driver.request(second.v, { x: 150, z: 6 }, 'kept').ok);
  assert.equal(second.driver.request(second.v, { x: 2900, z: 2900 }, 'nowhere').reason, 'no-street'); assert.equal(second.driver.trip?.label, 'kept'); assert.equal(second.driver.state, 'driving');
  assert.ok(second.driver.request(second.v, { x: 6, z: -230 }, 'new').ok); assert.equal(second.driver.result.end, 'replaced'); assert.equal(second.driver.trip?.label, 'new');
}
{
  // At speed: the cab brakes in its lane first. It does not turn across the road, and it passes a curb that is too close.
  for (const speed of [8, 14, 20, 28]) for (const [x, z] of [[-120, -6], [40, 6]]) {
    const { world, v, driver } = start([street(1, 'Fast Road', [[-300, 0], [700, 0]])], 20, 1.6, Math.PI / 2);
    v.speed = speed; v.vx = speed;
    assert.ok(driver.request(v, { x, z, side: 'same' }, 'at speed').ok);
    await ride(world, driver, v, quiet(), { edge: .1 });
    arrived(driver);
  }
  // Too fast for the next corner: straight on, and back by another street.
  const { world, v, driver } = start(grid, -25, 1.6, Math.PI / 2);
  v.speed = v.vx = 20; assert.ok(driver.request(v, { x: 6, z: 90 }, 'past the corner').ok);
  await ride(world, driver, v, quiet()); arrived(driver);
}
{
  // Near the end of a dead end, and past the usual place to turn round: still no wheel over the end.
  for (const left of [1, 4, 8, 12]) for (const speed of [0, 5]) {
    const { world, v, driver } = start(grid, 398.6, 90 - left - speed * 1.6, Math.PI);
    v.speed = speed; v.vz = speed;
    assert.ok(driver.request(v, { x: 340, z: -6 }, `${left} m from the end at ${speed} m/s`).ok);
    for (const leg of driver.route.legs) assert.ok(leg.to >= leg.from, 'a leg never runs backwards');
    let far = 0;
    await ride(world, driver, v, quiet(), { each: (t, c) => { far = Math.max(far, c.z); } }); assert.equal(arrived(driver).turnsRound, 1);
    assert.ok(far < 90.6, `it stays on the street: ${far.toFixed(1)}`);
  }
}
{
  // Stopped just before the curb: go on means a few metres, not round the block.
  for (const before of [1, 9]) {
    const { world, v, driver } = start(grid, 150 - before, 2, Math.PI / 2);
    const a = driver.request(v, { x: 150, z: 6 }, 'nearly there'); assert.ok(a.ok && a.metres < 20, `${a.metres} m`);
    await ride(world, driver, v, quiet()); arrived(driver, 5);
  }
}
{
  // Straight over an equal street, with cars at random times: it never waits with its nose in the other street.
  for (let run = 0; run < 24; run++) {
    const { world, v, driver } = start(grid, 1.6, 100, 0), at = 4 + run * .25;
    assert.ok(driver.request(v, { x: 6, z: -100 }, 'straight over').ok);
    await ride(world, driver, v, t => ({ ...quiet(), bodies: t > at ? [body(-70 + (t - at) * 12, 1.6, Math.PI / 2, 12)] : [] }), { each: (t, c) => { if (Math.abs(c.speed) < .3) assert.ok(c.z - 2.1 > 3.4 || c.z < -8, `stopped at ${c.z.toFixed(1)} in run ${run}`); if (t > at && Math.abs(c.z - 1.6) < 3) assert.ok(Math.abs(-70 + (t - at) * 12 - c.x) > 3.3, `it met the other car in run ${run}`); } });
    arrived(driver);
  }
}
{
  // The front wheels point ahead when the cab drives off along a straight street, whatever its compass direction.
  for (const way of [0, 45, 90, 180, 250]) for (const wait of [0, 4]) {
    const h = way * Math.PI / 180, s = Math.sin(h), c = Math.cos(h), at = m => [s * m + c * 1.68, -c * m + s * 1.68];
    const { world, v, driver } = start([street(1, 'Compass Street', [[-s * 60, c * 60], [s * 300, -c * 300]])], ...at(0), h), [x, z] = at(150);
    assert.ok(driver.request(v, { x: x + c * 4, z: z + s * 4 }, `heading ${way}`).ok);
    let most = 0;
    const ahead = t => ({ ...quiet(), bodies: t < wait ? [body(s * 9 + c * 1.68, -c * 9 + s * 1.68, h)] : [] });
    await ride(world, driver, v, ahead, { limit: wait + 4, each: () => { most = Math.max(most, Math.abs(v.steerAngle)); } });
    assert.ok(most < .08, `the wheels turn ${(most * 57.3).toFixed(0)} degrees on a straight street`);
  }
}
{
  // The next trip may be asked for inside the result of the last one. This is how a taxi goes on.
  const { world, v, driver } = start(grid, -150, 1.6, Math.PI / 2), ends = [];
  driver.onResult(r => { ends.push(r.label + ' ' + r.end); if (r.label === 'pickup') assert.ok(driver.request(v, { x: 194, z: 70 }, 'drop-off').ok); });
  assert.ok(driver.request(v, { x: 60, z: 6 }, 'pickup').ok);
  await ride(world, driver, v, quiet()); arrived(driver);
  assert.deepEqual(ends, ['pickup arrived', 'drop-off arrived']); assert.ok(Math.hypot(v.x - 194, v.z - 70) < 9);
  // The same from a cancelled trip. A point at the curb where the cab stands is an arrival at once.
  ends.length = 0; assert.ok(driver.request(v, { x: -150, z: 6 }, 'pickup').ok); driver.cancel(v);
  assert.equal(driver.state, 'driving'); assert.equal(driver.trip?.label, 'drop-off');
  const at = [v.x, v.z]; await ride(world, driver, v, quiet()); arrived(driver, 5);
  assert.ok(Math.hypot(v.x - at[0], v.z - at[1]) < .2 && driver.result.metres < 1, 'the cab was there already');
}
{
  // Stop behind a closed street stays a stop, also when the street opens.
  const { world, v, driver } = start(grid, 20, 1.6, Math.PI / 2), wreck = [-2.4, 0, 2.4].map(z => body(70, z, 0));
  assert.ok(driver.request(v, { x: 150, z: 6 }, 'stop behind').ok);
  await ride(world, driver, v, { ...quiet(), bodies: wreck }, { limit: 5 }); driver.stop(v);
  await ride(world, driver, v, { ...quiet(), bodies: wreck }, { limit: 20, until: () => false });
  assert.equal(driver.state, 'stopped', 'soon, not only when it gives up'); const x = v.x;
  await ride(world, driver, v, { ...quiet(), bodies: wreck }, { limit: 60, until: () => false });
  await ride(world, driver, v, quiet(), { limit: 20, until: () => false }); assert.ok(Math.abs(v.x - x) < .1, 'a stop never undoes itself');
}
{
  // Somebody stands at the curb: stop right behind them. With a short reach that is not good enough.
  const one = [street(1, 'Only Street', [[0, 0], [400, 0]])], parked = body(200, 2, Math.PI / 2);
  const { world, v, driver } = start(one, 30, 1.6, Math.PI / 2);
  assert.ok(driver.request(v, { x: 200, z: 6 }, 'taken').ok); await ride(world, driver, v, { ...quiet(), bodies: [parked] });
  const r = arrived(driver); assert.ok(r.distance < 14 && v.x + CAB_SPEC.halfLength < 200 - 2.25 - 1, `${r.distance.toFixed(1)} m away, behind the other car`);
}
{
  // No curb is further from the point than the request allows, also after a turn round at a dead end.
  const net = cabNetwork(grid);
  for (let x = 330; x < 420; x += 6) for (let z = -8; z < 96; z += 8) for (const reach of [12, 20, 40]) {
    const r = planRoute(net, { x: 300, z: 1.6, heading: Math.PI / 2 }, { x, z, reach }, W);
    if (typeof r === 'object') assert.ok(r.curb.distance <= reach + .01, `${r.curb.distance.toFixed(1)} m with a reach of ${reach}`);
  }
}
{
  // Cars that never leave a gap: the cab does not pull out in front of them. It goes another way.
  const { world, v, driver } = start(grid, 1.6, 100, 0);
  assert.ok(driver.request(v, { x: 150, z: 6 }, 'a steady stream').ok);
  let near = 99;
  const stream = t => ({ ...quiet(), bodies: [0, 20, 40, 60, 80, 100].map(m => body(-60 + m + (t % 2) * 10, 1.6, Math.PI / 2, 10)) });
  await ride(world, driver, v, stream, { limit: 120, until: () => false, each: (t, c) => { if (Math.abs(c.z) < 30 && c.z > 0) for (const b of stream(t).bodies) near = Math.min(near, Math.hypot(b.x - c.x, b.z - c.z)); } });
  assert.ok(near > 4, `never in front of a car: ${near.toFixed(1)} m`);
}
{
  // The game holds the car for a while: no backing up, and the trip goes on. A tow while the player drives ends a trip.
  const { world, v, driver } = start(grid, -150, 1.6, Math.PI / 2);
  assert.ok(driver.request(v, { x: 194, z: 70 }, 'held').ok);
  await ride(world, driver, v, t => ({ ...quiet(), held: t > 4 && t < 34 && 'screen' })); const r = arrived(driver); assert.ok(r.recoveries === 0 && r.reroutes === 0, 'a screen is not a blocked street');
  // An animal that does not leave is a reason for another street.
  const cow = start(grid, 20, 1.6, Math.PI / 2); assert.ok(cow.driver.request(cow.v, { x: 194, z: 70 }, 'a cow').ok);
  await ride(cow.world, cow.driver, cow.v, () => ({ ...quiet(), held: Math.abs(cow.v.x - 90) < 8 && Math.abs(cow.v.z) < 5 && Math.cos(cow.v.heading - Math.PI / 2) > .5 && cow.driver.count.reroutes === 0 && 'animal' })); assert.ok(arrived(cow.driver).reroutes >= 1);
  assert.ok(driver.request(v, { x: -150, z: 6 }, 'towed').ok); driver.takeOver(); driver.drive(DT, v, quiet());
  v.place(0, 60, 0); driver.drive(DT, v, quiet()); assert.equal(driver.result.end, 'moved'); assert.equal(driver.trip, null);
}
{
  // The gap is measured in seconds. A fast car can reach the turn
  // from beyond the usual lookout. Start a little crooked at the curb.
  const { world, v, driver } = start([street(1, 'Main', [[0, 0], [500, 0]])], 210, 2.2, Math.PI / 2 - .2);
  assert.ok(driver.request(v, { x: 60, z: -6 }, 'back').ok);
  await ride(world, driver, v, t => ({
    ...quiet(), bodies: [body(277 - t * 12, -1.65, -Math.PI / 2, 12)],
  }), { each(t) {
    if (t < 5.5) assert.ok(Math.hypot(v.x - 210, v.z - 2.2) < .1, 'wait for the oncoming car');
  } });
  assert.equal(arrived(driver).turnsRound, 1);
}
{
  // A follower starts again as the cab clears its lane. With a car
  // parked in the return lane instead, the cab needs the full reverse.
  for (const parked of [false, true]) {
    const way = Math.PI / 2;
    const { world, v, driver } = start([street(1, 'Main', [[0, 0], [400, 0]])], 200, 2.1, way);
    assert.ok(driver.request(v, { x: 60, z: -5.5, side: 'same' }, 'return').ok);
    const other = parked ? body(198, -2.3, -way) : body(190, 1.65, way);
    const solid = { ...other, half: other.halfLength };
    const run = await ride(world, driver, v, () => {
      if (!parked && (other.vx || v.z < -.75)) {
        other.vx = Math.min(8, other.vx + 2 * DT);
        other.x += other.vx * DT;
        solid.x = other.x;
      }
      return { ...quiet(), bodies: [other] };
    }, { solids: [solid], limit: 80 });
    assert.equal(run.touched, 0);
    assert.equal(arrived(driver).turnsRound, 1);
  }
}
{
  // A stopped car across the first swing. The cab can turn further
  // along this street, then pass the same solid on its way back.
  const way = Math.PI / 2, goal = { x: 60, z: -6, side: 'same' };
  for (const ahead of [1, 7]) {
    const { world, driver, v } = start([street(1, 'Main', [[0, 0], [400, 0]])], 200, 2.1, way);
    const parked = { ...body(200 + ahead, -2.3, -way), half: 2.25 };
    const events = [];
    driver.onResult(r => events.push(r.end));
    const answer = driver.request(v, goal, 'return');
    assert.ok(answer.ok && driver.route.startRound);
    let forward = 0, stopped = false;
    const run = await ride(world, driver, v, { ...quiet(), bodies: [parked] }, {
      limit: 80, solids: [parked], each(t) {
        if (driver.trip) assert.equal(driver.trip, answer.trip);
        forward = Math.max(forward, v.x - 200);
        if (v.x > parked.x + 10 && Math.abs(v.speed) < .12 && Math.sin(v.heading) > .99) stopped = true;
      },
    });
    assert.ok(stopped && forward < 45);
    assert.equal(run.touched, 0);
    assert.deepEqual(events, ['arrived']);
    assert.equal(arrived(driver, .5).turnsRound, 1);
    assert.equal(driver.result.id, answer.trip.id);
  }

  for (const test of ['both lanes', 'return pass', 'end', 'narrow', 'divider', 'junction', 'light', 'grade', 'building', 'take over']) {
    const road = street(1, 'Main', [[0, 0], [test === 'end' ? 206 : 400, 0]]);
    if (test === 'narrow') road.halfWidth = 2.6;
    if (test === 'divider') road.throughLanes = [[0, 1.7, 1.7], [400, 1.7, 1.7]];
    const { world, net, v } = start([road], 200, 1.6, way);
    const driver = new CabDriver(net, CAB_SPEC, (x, z) => {
      if (test === 'building' && x >= 224 && x <= 232 && z <= -3.6) return null;
      return test === 'grade' ? Math.max(0, x - 215) * .4 : 0;
    });
    const bodies = [body(203, -2.3, -way)];
    if (test === 'both lanes') bodies.push(body(210, 1.65, way));
    if (test === 'return pass') bodies.push(body(195, 1.65, way));
    const around = { ...quiet(), bodies, signal: test === 'light' ? 22 : Infinity, signalled: x => test === 'junction' && x > 220 };
    const answer = driver.request(v, goal, test);
    assert.ok(answer.ok && driver.route.startRound, test);
    if (test === 'take over') {
      await ride(world, driver, v, around, { limit: 1 });
      assert.ok(v.x > 200 && v.speed > 0);
      driver.takeOver();
      assert.equal(driver.drive(DT, v, around), null);
      assert.equal(driver.state, 'manual');
    } else {
      await ride(world, driver, v, around, { limit: 18, until: () => false });
      assert.equal(driver.state, 'blocked', test);
      assert.equal(driver.progress().rounds, 0);
      assert.ok(Math.hypot(v.x - 200, v.z - 1.6) < .05, test);
    }
    assert.equal(driver.trip, answer.trip);
    assert.equal(driver.result, null);
  }
}
{
  // A car arrives while we wait and stops in the first swing. A car
  // beyond the dead end is outside it, even on the same heading.
  for (const beyond of [false, true]) {
    const way = Math.PI / 2, x = beyond ? 394 : 200;
    const { world, v, driver } = start([street(1, 'Main', [[0, 0], [400, 0]])], x, 2.1, way);
    const other = { ...body(x + (beyond ? 10 : 9), -2.3, -way), half: 2.25 };
    assert.ok(driver.request(v, { x: 60, z: -6, side: 'same' }, 'return').ok);
    const run = await ride(world, driver, v, t => {
      if (!beyond) {
        other.x = x + 3 + 6 * Math.max(0, 1 - t) ** 2;
        other.vx = -12 * Math.max(0, 1 - t);
      }
      return { ...quiet(), bodies: [other] };
    }, { solids: [other], limit: 100 });
    assert.equal(run.touched, 0);
    assert.equal(arrived(driver).turnsRound, 1);
  }
}
// A creeping follower can occupy the return pass. Either the follower
// clears the pass or the original obstruction leaves our lane free.
for (const leaves of ['follower', 'obstruction']) {
  const way = Math.PI / 2;
  const { world, v, driver } = start([street(1, 'Main', [[0, 0], [400, 0]])], 200, 1.6, way);
  const parked = { ...body(203, -2.3, -way), half: 2.25 };
  const follower = { ...body(193, 1.65, way, .4), half: 2.25 };
  const bodies = [parked, follower];
  const answer = driver.request(v, { x: 60, z: -6, side: 'same' }, 'return');
  assert.ok(answer.ok);
  let waited = false;
  const run = await ride(world, driver, v, t => {
    const stop = leaves === 'obstruction' && t >= 6;
    follower.vx = stop ? 0 : .4;
    follower.x = 193 + .4 * (stop ? 6 : t);
    if (driver.state === 'blocked') {
      waited = true;
      if (stop && bodies.length === 2) bodies.shift();
    }
    return { ...quiet(), bodies };
  }, { solids: bodies, limit: 130, until: d => d.state === 'arrived' });
  assert.ok(waited);
  assert.equal(run.touched, 0);
  assert.equal(arrived(driver).turnsRound, 1);
  assert.equal(driver.result.id, answer.trip.id);
}
{
  // A truck restarting in its own lane can be close to the turning cab
  // without blocking the return lane. Try straight and curved approaches.
  for (const [radius, halfWidth, parked] of [[0, 3], [-60, 3.3], [60, 3.4], [-120, 3, -2.5], [-120, 3, 2]]) {
    const pts = radius ? Array.from({ length: 76 }, (_, i) => [
      radius * Math.sin(4 * i / radius), radius * (1 - Math.cos(4 * i / radius)),
    ]) : [[0, 0], [1400, 0]];
    const world = flatLand([street(1, 'Main', pts, { kind: 1, halfWidth })]);
    const driver = new CabDriver(network(world.roads, world.bounds), CAB_SPEC);
    const traffic = new AmbientTraffic(world.roads, world.terrain, false), truck = traffic.cars[0];
    const path = traffic.paths.find(p => { const q = {}; p.at(10, 0, q); return Math.sin(q.heading) > .5 && Math.hypot(q.x, q.z) < 60; });
    const at = (s, side) => { const q = {}; path.at(s, side, q); return q; };
    const start = at(150, 1.65), v = car(world, CAB_SPEC, start.x, start.z, start.heading);
    Object.assign(truck, { path, active: true, along: 130, speed: 8, model: 'truck' });
    const b = truck.solid;
    path.at(truck.along, 1.65, b);
    b.half = 4;
    b.halfWidth = 1.16;
    traffic.place(truck);
    let contacts = 0;
    // Try a parked car just behind the stop and one in the first swing.
    const spot = at(210 + (parked ?? 0), parked > 0 ? -1.65 : -2.3);
    const obstacle = { ...body(spot.x, spot.z, spot.heading + Math.PI), half: 2.25 };
    for (const stop of [at(210, halfWidth + 2), at(90, -halfWidth - 2)]) {
      assert.ok(driver.request(v, { x: stop.x, z: stop.z, side: 'same' }, 'truck on radius ' + radius).ok);
      for (let i = 0; i < 60 * 60 && driver.state === 'driving'; i++) {
        const other = { ...body(b.x, b.z, b.heading, truck.speed), halfLength: b.half, halfWidth: b.halfWidth };
        const input = driver.drive(DT, v, { ...quiet(), bodies: parked ? [other, obstacle] : [other] });
        v.update(DT, input, () => {
          traffic.step(1/120, v);
          const { x, z } = v;
          traffic.resolve(v);
          if (parked) pushOut(v, [obstacle]);
          if (Math.hypot(x - v.x, z - v.z) > 1e-6) contacts++;
        });
      }
      arrived(driver);
    }
    assert.equal(contacts, 0, 'truck on radius ' + radius);
    assert.equal(driver.result.turnsRound, 1);
  }
}
{
  // Yield after the initial reverse. Waiting for the oncoming driver
  // must not restart the reverse behind the parked pickup.
  const road = street(1, 'Court', [[0, 0], [0, -200]], { halfWidth: 4.44 });
  const { world, v, driver } = start([road], 3.2, -188, 0);
  assert.ok(driver.request(v, { x: -3, z: -50, side: 'same' }, 'return').ok);
  const pickup = { ...body(3.24, -196.9), half: 2.85, halfLength: 2.85, halfWidth: 1 };
  const other = { ...body(-1.65, -197, Math.PI), half: 2.25 };
  let reverse = 0, waited = false;
  const run = await ride(world, driver, v, t => {
    other.vz = t < 6 ? 0 : 4;
    other.z = -197 + 4 * Math.max(0, t - 6);
    return { ...quiet(), bodies: [pickup, other] };
  }, { solids: [pickup, other], limit: 80, each(t) {
    if (v.speed < 0) reverse -= v.speed * DT;
    if (t >= 6 && driver.doing === 'Waiting to turn round') waited = true;
  } });
  assert.ok(waited && reverse > 4 && reverse < 10, 'one reverse before yielding, travelled ' + reverse);
  assert.equal(run.touched, 0);
  assert.equal(arrived(driver).turnsRound, 1);
}
// The car in the opposite lane can start while the cab is backing
// up, or later when the cab is already swinging across the lane.
for (const [delay,half,halfWidth] of [[6,2.85,1],[7,2.85,1],[5.5,4,1.16]]) {
  const { world,v,driver } = start([street(1,'Court',[[0,0],[0,-200]],{halfWidth:4.44})],3.2,-188,0);
  assert.ok(driver.request(v,{x:-3,z:-50,side:'same'},'return').ok);
  const parked = { ...body(4.44-halfWidth-.2,-200+half+.25), half, halfLength:half, halfWidth };
  const traffic = new AmbientTraffic(world.roads,world.terrain,false);
  traffic.regional('fixture',()=>16,[]);
  const other = traffic.cars[0];
  traffic.fleet.dress(other,'car',0);
  Object.assign(other,{path:traffic.paths[1],along:3,active:true,pace:1,speed:0});
  other.path.at(3,1.65,other.solid);
  assert.ok(other.solid.z < -196 && other.solid.x < 0);
  let reverse=0;
  for (let i=0;i<60*120 && driver.state!=='arrived';i++) {
    const bodies=[parked,{...other.solid,halfLength:other.solid.half,vx:0,vz:other.speed}];
    const input=driver.drive(1/120,v,{...quiet(),bodies});
    v.update(1/120,input,()=>{
      if (i>=120*delay) traffic.step(1/120,v);
      const {x,z}=v;
      pushOut(v,[parked,other.solid]);
      assert.ok(Math.hypot(x-v.x,z-v.z)<1e-6,'contact after '+delay+' s release');
    });
    reverse+=Math.max(0,-v.speed)/120;
  }
  assert.ok(reverse<10 && other.along>20);
  assert.equal(arrived(driver).turnsRound,1);
}
{
  // A car behind rules out even the first reverse step at a dead end.
  const { v, driver } = start(grid, 398.6, 86, Math.PI);
  assert.ok(driver.request(v, { x: 340, z: -6 }, 'leave the end').ok);
  assert.ok(driver.round?.backUp > 0);
  const input = driver.drive(DT, v, { ...quiet(), bodies: [body(v.x, v.z - 6, v.heading)] });
  assert.ok(input.handbrake && !input.throttle);
}
{
  // Right at a bend, the return lane turns away from the local tangent.
  const road = street(1, 'Bend', [[0, 0], [400, 0], [412, 99]], { halfWidth: 2.4 });
  const { world, v, driver } = start([road], 399.5, 1.1, Math.PI / 2);
  assert.ok(driver.request(v, { x: 339.5, z: -3.4 }, 'back').ok);
  const post = { x: 398, z: -4.2, heading: 0, half: .1, halfWidth: .1 };
  const run = await ride(world, driver, v, quiet(), { solids: [post] });
  assert.equal(run.touched, 0);
  arrived(driver);
}
{
  // The wrong way round on a narrow street: a turn in the width of the road.
  const { world, v, driver } = start([street(1, 'Narrow Lane', [[0, 0], [300, 0]], { kind: 3, halfWidth: 2.7 })], 200, 1.4, Math.PI / 2);
  assert.ok(driver.request(v, { x: 60, z: -6 }, 'back').ok);
  await ride(world, driver, v, quiet()); assert.equal(arrived(driver).turnsRound, 1);
}
{
  // A wall right on the corner, a hand's width off the road: the right turn clears it, whatever the widths of the streets.
  for (const [a, b] of [[3.5, 3.5], [3.1, 3.5], [7, 3.5], [3.5, 6]]) {
    const { world, v, driver } = start([street(1, 'Up Street', [[0, 120], [0, -120]], { halfWidth: a }), street(2, 'Wall Street', [[-120, 0], [120, 0]], { halfWidth: b })], a * .48, 60, 0);
    const wall = { x: a + .25 + 10, z: b + .25 + 10, half: 10, halfWidth: 10, heading: 0 };
    assert.ok(driver.request(v, { x: 90, z: b + 2 }, 'round the wall').ok);
    const run = await ride(world, driver, v, quiet(), { solids: [wall] });
    arrived(driver); assert.equal(run.touched, 0, `clear of a wall on a ${a} by ${b} corner`);
  }
  // A thin post at the sharp corner itself, a hand's width outside both edges, on corners of every angle.
  for (const turn of [60, 75, 90, 105]) for (const half of [3.5, 4.5]) {
    const t = turn * Math.PI / 180, out = [Math.sin(t), -Math.cos(t)], right = [Math.cos(t), Math.sin(t)];
    // The edge of the first street is x = half. Walk along the edge of the second one until it meets that.
    const m = (half - right[0] * half) / out[0], corner = [half, right[1] * half + out[1] * m], in2 = [1 + right[0], right[1]], l = Math.hypot(...in2);
    const post = { x: corner[0] + in2[0] / l * .2, z: corner[1] + in2[1] / l * .2, half: .05, halfWidth: .05, heading: 0 };
    const { world, v, driver } = start([street(1, 'Up Street', [[0, 120], [0, -120]], { halfWidth: half }), street(2, 'Skew Street', [[-out[0] * 120, -out[1] * 120], [out[0] * 120, out[1] * 120]], { halfWidth: half })], half * .48, 60, 0);
    assert.ok(driver.request(v, { x: out[0] * 90 + right[0] * (half + 2), z: out[1] * 90 + right[1] * (half + 2), side: 'same' }, `a turn of ${turn} degrees`).ok);
    const run = await ride(world, driver, v, quiet(), { solids: [post] });
    arrived(driver); assert.equal(run.touched, 0, `clear of the post on a corner of ${turn} degrees, ${half} m`);
  }
  // The cab stands off its lane just before such a corner, as after a turn round: it is in its lane before it turns.
  for (const before of [9, 11, 14, 18, 24]) for (const off of [-1.5, 0, 2.5]) {
    const { world, v, driver } = start([street(1, 'Up Street', [[0, 120], [0, -120]]), street(2, 'Wall Street', [[-120, 0], [120, 0]])], off, before, 0);
    assert.ok(driver.request(v, { x: 90, z: 6 }, `from ${off} m, ${before} m before the corner`).ok);
    const run = await ride(world, driver, v, quiet(), { solids: [{ x: 13.75, z: 13.75, half: 10, halfWidth: 10, heading: 0 }] });
    arrived(driver); assert.equal(run.touched, 0, `clear of the wall from ${off} m, ${before} m before`);
  }
  // A post in the cab's own line, which it cannot see: it backs up and takes a wider line.
  const { world, v, driver } = start([street(1, 'Post Street', [[0, 120], [0, -120]], { halfWidth: 4 })], 2, 100, 0);
  assert.ok(driver.request(v, { x: 6, z: -90 }, 'past a post').ok);
  await ride(world, driver, v, quiet(), { solids: [{ x: 2.3, z: 0, half: .2, halfWidth: .2, heading: 0 }] });
  const r = arrived(driver); assert.ok(r.recoveries >= 1 && r.recoveries <= 3, `${r.recoveries} tries`);
}
console.log('PASS made-up streets: graph, curbs, trips, signals, traffic, blocked streets, stop, take over and go on');

}

// ---- The real maps ----
async function real() {
const arg = (name, other) => { const i = process.argv.indexOf(name); return i < 0 ? other : Number(process.argv[i + 1]); };
const other = landDir('mabou');
if (other) {
  const map = readMap('mabou', other), world = openLand(map), net = network(world.roads,map.bounds);
  const e = net.graph.edges.find(e=>e.roadName==='Highway 19' && e.length>500 && e.halfWidth<4);
  assert.ok(e);
  const pose = m => sampleEdge(e,m,1.7,{}), p = pose(20);
  await world.load(p.x,p.z);
  const v = car(world,CAB_SPEC,p.x,p.z,p.heading), d = new CabDriver(net,CAB_SPEC);
  assert.ok(d.request(v,{...pose(420),side:'same'},'Highway 19').ok);
  let gap = Infinity;
  await ride(world,d,v,t=>{
    const l = pose(50+8*t);
    return {...quiet(),bodies:[body(l.x,l.z,l.heading,8)]};
  },{limit:25,outside:(w,x,z)=>w.roads.nearest(x,z,12).dist-e.halfWidth,each(t){
    const hit = projectOnEdge(e,v.x,v.z,{});
    gap = Math.min(gap,50+8*t-hit.s-4.35);
    assert.ok(hit.side>1 && hit.side<2.5);
  }});
  assert.ok(gap>1.5 && v.speed>6 && v.speed<10);
  console.log('PASS Mabou Highway 19, single lane, minimum bumper gap',gap);
} else console.log('SKIP Mabou land absent');
const dir = landDir('pointtupper');
if (!dir) console.log('SKIP the real roads and land: data/baked/areas/pointtupper is not here');
else {
  const map = readMap('pointtupper', dir), world = openLand(map), net = network(world.roads, map.bounds), { edges, nodes } = net.graph;
  const at = (e, n) => map.at(e, n), reeves = { ...at(628086.7, 5052826.7), heading: 140 * Math.PI / 180 };
  // Every street in the town and round it is one network. Mulgrave is over the strait, and only the rotary joins it.
  const seen = new Set(), list = [edges.find(e => e.roadName === 'Reeves Street').id];
  for (const id of list) for (const l of net.links[id]) if (!seen.has(l.to)) { seen.add(l.to); list.push(l.to); }
  const km = [...seen].reduce((sum, id) => sum + edges[id].length, 0) / 2000;
  assert.ok(km > 145, `one network of ${km.toFixed(0)} km`);
  for (const name of ['Reeves Street', 'Granville Street', 'Pitt Street', 'Reynolds Street', 'Industrial Park Road', 'Tamarac Drive', 'Queen Street Extension', 'Paint Street', 'Highway 4'])
    if (edges.some(e => e.roadName === name)) assert.ok(edges.some(e => e.roadName === name && seen.has(e.id)), name + ' can be reached');
  assert.ok(nodes.some(n => { const s = new Set(n.outEdges.map(i => edges[i].roadName)); return s.has('Bernard Street') && s.has('Reynolds Street'); }), 'the grid streets meet');
  const answers = Object.fromEntries(areaPlaces('pointtupper').map(p => [p.id, planRoute(net, reeves, at(p.e, p.n), W)]));
  for (const [id, r] of Object.entries(answers)) {
    assert.equal(typeof r, 'object', id);
    if (!['mcnairs-cove', 'pirate-harbour'].includes(id)) continue;
    const way = r.legs.map(l => edges[l.edge]);
    assert.ok(way.some(e => e.roadName === 'Highway 105 Rotary') && way.some(e => e.roadName === 'Highway 104' && e.bridge), id);
    assert.ok(way.every(e => !e.wrongWay));
  }
  // No driving line has a step or leaves the streets.
  const rnd = (seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296))(arg('--seed', 11));
  const town = edges.filter(e => seen.has(e.id) && e.length > 40 && !e.bridge && Math.abs(e.pts[0][0] - 200) < 1700 && Math.abs(e.pts[0][1]) < 1400), pick = () => town[Math.floor(rnd() * town.length)];
  let lines = 0;
  for (let i = 0; i < 150; i++) {
    const a = pick(), b = pick(), p = a.pts[a.pts.length >> 1], q = b.pts[b.pts.length >> 1], r = planRoute(net, { x: p[0], z: p[1], heading: a.startHeading }, { x: q[0], z: q[1] }, W);
    assert.equal(typeof r, 'object', `${a.roadName} to ${b.roadName}`);
    for (const line of driveLines(net, r, CAB_SPEC)) { lines++; for (let k = 1; k < line.pts.length; k++) { const s = line.along[k] - line.along[k - 1]; assert.ok(s < 2.6, `an even line: ${s.toFixed(1)} m on ${edges[line.pts[k].edge].roadName}`); } }
  }
  console.log(`PASS Port Hawkesbury: ${km.toFixed(0)} km in one network, ${lines} driving lines, two mainland routes via the rotary and causeway`);

  const outside = (w, x, z, y) => {
    const s = w.terrain.surfaceAt(x, z, y), f = map.town.streetFinish?.surface(x, z, 0, 8);
    let out = Math.min(s?.kind ? s.roadDist - s.halfWidth : 9, f ? f.dist - f.half : 9);
    // The tiles keep only the nearest street for each sample, so ask the streets themselves too.
    w.roads.forEachNearbySegment(x, z, 2, (r, i) => { if (r.kind < 4) out = Math.min(out, toSegment(x, z, r.pts[i], r.pts[i + 1]) - r.halfWidth); });
    return out;
  };
  const edge = (name, length, heading) => {
    const e = edges.find(e => e.roadName === name && Math.abs(e.length-length)<1 && Math.cos(e.startHeading-heading)>.98);
    assert.ok(e, name+' '+length);
    return e;
  };
  const north = edge('Reeves Street',543,2.58), bridge = edge('Reeves Street',456,2.4);
  for (const e of [north,edges[north.twin],bridge,edges[bridge.twin]]) {
    const pose = m => sampleEdge(e,m,e.throughLane(m),{}), p = pose(12);
    await world.load(p.x,p.z);
    const v = car(world,CAB_SPEC,p.x,p.z,p.heading), d = new CabDriver(net,CAB_SPEC);
    assert.ok(d.request(v,{...pose(e.length-15),side:'same'},'Reeves').ok);
    let passed = 0, waited = 0, sum = 0, count = 0, gap = Infinity, yellow = Infinity, wheel = Infinity;
    await ride(world,d,v,t => {
      const l = pose(42+8*t);
      return {...quiet(),bodies:[body(l.x,l.z,l.heading,8)]};
    }, {limit:22, outside, each(t) {
      const here = projectOnEdge(e,v.x,v.z,{}), lead = 42+8*t-here.s;
      if (lead < -5) passed ||= t;
      if (d.doing === 'Following traffic') waited += DT;
      if (t >= 16) { sum += v.speed*3.6; count++; }
      const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
      // StreetField paints yellow halfway between the surveyed pavement edges.
      for (const [len,w] of [[2.1,.93],[1.28,.79]]) for (const f of [-len,len]) {
        const x = v.x + f*sin - w*cos, z = v.z - f*cos - w*sin;
        const field = map.town.streetFinish.surface(x,z,0,8);
        const clearance = (e.id < e.twin ? 1 : -1)*field.signedDist - .185;
        if (len === 2.1) yellow = Math.min(yellow,clearance);
        else wheel = Math.min(wheel,clearance);
      }
      if (Math.abs(lead)<4.5) gap = Math.min(gap,here.side-e.throughLane(here.s)-W-.9);
    }});
    const result = {road:e.roadId,heading:e.startHeading,passed,waited,gap,kmh:sum/count,yellow,wheel};
    console.log('Reeves pass',JSON.stringify(result));
    assert.ok(passed && passed < 15 && waited < 4 && gap > .9 && yellow > 0 && wheel > 0 && sum/count > 52);
  }

  // A steady stream across the double yellow must cost no time when
  // the marked outer lane is free. Drive the same route without it first.
  for (const e of [north,edges[north.twin]]) {
    const twin = edges[e.twin], pose = s => sampleEdge(e,s,e.throughLane(s),{});
    const cases = [0,9.8,6.5].map(interval=>({interval,station:54,shift:0}));
    // At the near end of the dashes a close start tests the rear swing.
    if (e === north) {
      cases.push({interval:6.5,station:24,shift:-.05});
      // Back past the trip start without leaving the dashed section.
      for (const shift of [0,-.05,-.15]) cases.push({interval:6.5,station:21,shift});
    }
    let control;
    for (const {interval,station,shift} of cases) {
      const leader = pose(station), parked = body(leader.x,leader.z,leader.heading);
      const p = sampleEdge(e,12,e.throughLane(12)+shift,{});
      await world.load(p.x,p.z);
      const v = car(world,CAB_SPEC,p.x,p.z,p.heading), d = new CabDriver(net,CAB_SPEC);
      assert.ok(d.request(v,{...pose(e.length-15),side:'same'},'Reeves stopped leader').ok);
      let gap = Infinity, yellow = Infinity, backed = false;
      const run = await ride(world,d,v,t=>{
        const bodies = [parked];
        if (interval) for (let s=16*(t%interval); s<twin.length; s+=16*interval) {
          const p = sampleEdge(twin,s,twin.throughLane(s),{});
          bodies.push(body(p.x,p.z,p.heading,16));
        }
        return {...quiet(),bodies};
      },{limit:75,outside,each(){
        if (station === 21) {
          const here = projectOnEdge(e,v.x,v.z,{});
          if (here.s < 12) backed = true;
          if (here.s < station) assert.ok(e.parallelLane(here.s) !== undefined);
        }
        const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
        for (const f of [-CAB_SPEC.halfLength,CAB_SPEC.halfLength]) {
          const x = v.x+f*sin-W*cos, z = v.z-f*cos-W*sin;
          const field = map.town.streetFinish.surface(x,z,0,8);
          yellow = Math.min(yellow,(e.id < e.twin ? 1 : -1)*field.signedDist-.185);
        }
        // Use the same cab circles and solid rectangle as pushOut.
        for (const f of CAB_SPEC.envelope.circles) {
          const dx = v.x+f*sin-leader.x, dz = v.z-f*cos-leader.z;
          const along = Math.abs(dx*Math.sin(leader.heading)-dz*Math.cos(leader.heading))-parked.halfLength;
          const across = Math.abs(dx*Math.cos(leader.heading)+dz*Math.sin(leader.heading))-parked.halfWidth;
          gap = Math.min(gap,Math.hypot(Math.max(0,along),Math.max(0,across))-CAB_SPEC.envelope.radius);
        }
      }});
      console.log('Reeves stopped leader',JSON.stringify({edge:e.id,station,shift,interval,gap,yellow,seconds:run.seconds}));
      assert.equal(arrived(d).reroutes,0);
      assert.ok(Number.isFinite(gap) && gap>.75 && yellow>0);
      control ??= run.seconds;
      if (station === 54) assert.ok(run.seconds<=control+1);
      if (station === 21) assert.ok(backed);
    }
  }

  const townEnd = edge('Reeves Street',319,2.02), industrial = edge('Industrial Park Road',144,.72);
  for (const right of [true,false]) {
    const a = right ? townEnd : industrial, b = edges[(right ? industrial : townEnd).twin];
    const p = sampleEdge(a,12,a.throughLane(12),{}), q = sampleEdge(b,b.length-15,5,{});
    await world.load(p.x,p.z);
    const v = car(world,CAB_SPEC,p.x,p.z,p.heading), d = new CabDriver(net,CAB_SPEC);
    assert.ok(d.request(v,{...q,side:'same'},'Industrial').ok);
    assert.ok(d.route.legs.every(l=>!edges[l.edge].wrongWay));
    const o = at(629035.91,5052262.14), s = Math.sin(42*Math.PI/180), c = Math.cos(42*Math.PI/180);
    let bodyGap = Infinity, wheelGap = Infinity, radius = Infinity, slow = 0, fast = 0, last = v.heading;
    // Paint in the junction survey frame. Measure the corners as well
    // as both axles and infer the turning radius from the driven yaw.
    const marks = right ? [[-7.29,-38],[-7.14,-25],[-7.31,-15.2]] :
      [[2.815,-60.077],[2.16,-45],[1.48,-32],[-.02,-18]];
    const run = await ride(world,d,v,quiet(),{outside,each() {
      const turn = Math.abs(Math.sin(last-v.heading)); last = v.heading;
      const x = (v.x-o.x)*s-(v.z-o.z)*c, z = (v.x-o.x)*c+(v.z-o.z)*s;
      if (Math.hypot(x,z)>65) return;
      if (turn>1e-6 && v.speed>1) radius = Math.min(radius,v.speed*DT/turn);
      if (v.speed<.5) slow+=DT;
      if (turn>.002) fast = Math.max(fast,v.speed*3.6);
      const h = v.heading-42*Math.PI/180, fx = Math.cos(h), fz = Math.sin(h);
      for (const [len,w] of [[2.1,.93],[1.28,.79]]) for (const f of [-len,len]) for (const r of [-w,w]) {
        const u = x+f*fx-r*fz, t = z+f*fz+r*fx;
        let gap = Infinity;
        for (let i=1;i<marks.length;i++) gap = Math.min(gap,toSegment(u,t,marks[i-1],marks[i])-.07);
        if (right && t > -110 && t < -37) gap = Math.min(gap,-7.29-u,u+11.1);
        if (!right && t > -60 && t < -25) gap = Math.min(gap,6.91-u);
        if (len === 2.1) bodyGap = Math.min(bodyGap,gap);
        else wheelGap = Math.min(wheelGap,gap);
      }
    }});
    console.log('Reeves turn',JSON.stringify({right,bodyGap,wheelGap,radius,slow,fast,seconds:run.seconds}));
    assert.ok(bodyGap > .3 && wheelGap > .4 && radius > (right?18:11) && slow < 1 && fast > 12);
    assert.equal(arrived(d).recoveries,0);
  }

  // Through traffic on Industrial Park has priority over the slip,
  // even with a signal nearby. Hold the cab outside the shared lane.
  for (const [signalled,speed,when] of [[true,12,21],[false,12,21],[true,20,20.5],[true,18,20.8],[true,30,24]]) {
    const p = sampleEdge(townEnd, townEnd.length-150,4,{}), b = edges[industrial.twin];
    const q = sampleEdge(b,b.length-15,5,{}), v = car(world,CAB_SPEC,p.x,p.z,p.heading);
    const d = new CabDriver(net,CAB_SPEC), h = 222*Math.PI/180, o = at(629035.91,5052262.14);
    assert.ok(d.request(v,{...q,side:'same'},'slip').ok);
    let wait = 0;
    await ride(world,d,v,t=>{
      const along = (t-when)*speed;
      const x = o.x+along*Math.sin(h)+5.1*Math.cos(h), z = o.z-along*Math.cos(h)+5.1*Math.sin(h);
      assert.ok(Math.hypot(x-v.x,z-v.z)>5, 'yield to through traffic');
      if (d.doing==='Giving way' && v.speed<.3) wait+=DT;
      return {...quiet(),bodies:[body(x,z,h,speed)],signalled:()=>signalled};
    },{outside});
    assert.ok(wait>1,'waited for through traffic');
    arrived(d);
  }
  // Replanning from the wide approach or partway around the slip
  // must keep the yield even with the traffic lights nearby.
  for (const distance of [50,40,27]) {
    const p = sampleEdge(townEnd,townEnd.length-150,4,{}), b = edges[industrial.twin];
    const q = sampleEdge(b,b.length-15,5,{}), v = car(world,CAB_SPEC,p.x,p.z,p.heading);
    const d = new CabDriver(net,CAB_SPEC), h = 222*Math.PI/180, o = at(629035.91,5052262.14);
    assert.ok(d.request(v,{...q,side:'same'},'resume').ok);
    let start = 0, wait = 0;
    await ride(world,d,v,t=>{
      if (!start && d.line.merges[0].at-d.along<distance) {
        start = t; d.takeOver(); assert.ok(d.resume(v).ok); assert.equal(d.line.merges.length,1);
      }
      if (!start) return quiet();
      const along = (t-start-3)*12;
      const x = o.x+along*Math.sin(h)+5.1*Math.cos(h), z = o.z-along*Math.cos(h)+5.1*Math.sin(h);
      assert.ok(Math.hypot(x-v.x,z-v.z)>5);
      if (d.doing==='Giving way' && v.speed<.3) wait+=DT;
      return {...quiet(),bodies:[body(x,z,h,12)],signalled:()=>true};
    },{outside});
    assert.ok(wait>1); arrived(d);
  }
  // Starts four metres from the end of real dead ends, facing the end: turn round, and no wheel past the end.
  const ends = town.filter(e => net.links[e.id].some(l => l.round) && e.length < 400).slice(0, 12);
  assert.ok(ends.length >= 8, 'real dead ends');
  for (const e of ends) {
    const s = e.length - 4, k = e.cum.findIndex(m => m >= s), [ax, az] = e.pts[k - 1], [bx, bz] = e.pts[k], h = Math.atan2(bx - ax, az - bz), t = (s - e.cum[k - 1]) / (e.cum[k] - e.cum[k - 1]);
    const x = ax + (bx - ax) * t + Math.cos(h) * 1.4, z = az + (bz - az) * t + Math.sin(h) * 1.4;
    await world.load(x, z);
    const c = car(world, CAB_SPEC, x, z, h), d = new CabDriver(net, CAB_SPEC), back = e.pts[Math.max(0, Math.floor(e.pts.length * .25))];
    assert.ok(d.request(c, { x: back[0], z: back[1] }, e.roadName ?? 'a lane').ok);
    await ride(world, d, c, quiet(), { limit: 200, outside, edge: .8 }); arrived(d, 1.5);
  }
  console.log(`PASS ${ends.length} real dead ends, from four metres before the end`);

  await world.load(reeves.x, reeves.z);
  const v = car(world, CAB_SPEC, reeves.x, reeves.z, reeves.heading), driver = new CabDriver(net, CAB_SPEC), rows = [];
  // Across the town and back, with the same car, then any streets.
  const stops = [['Point Tupper', at(627529.5, 5051763.5)], ['Granville Green', at(627728, 5052338)], ['Community Park', at(628708.4, 5052921.3)], ['Port Hawkesbury', at(628086.7, 5052826.7)],
    ...Array.from({ length: arg('--trips', 4) }, () => { const e = pick(), m = e.pts[Math.floor(rnd() * e.pts.length)]; return [e.roadName ?? 'a street', { x: m[0] + (rnd() - .5) * 30, z: m[1] + (rnd() - .5) * 30 }]; })];
  for (const [label, want] of stops) {
    const answer = driver.request(v, want, label);
    assert.ok(answer.ok, `${label}: ${answer.text}`);
    const run = await ride(world, driver, v, quiet(), { limit: answer.seconds * 3 + 120, outside, edge: .4 }), r = arrived(driver, 1);
    rows.push(`${label}: ${Math.round(r.metres)} m in ${Math.round(r.seconds)} s, ${r.curbError.toFixed(1)} m from the curb, ${r.turnsRound} turned round, top ${Math.round(run.top * 3.6)} km/h, wheels ${run.worst < 0 ? 'inside the street' : run.worst.toFixed(1) + ' m over the edge at most'}`);
  }
  console.log(rows.join('\n')); console.log(`PASS ${rows.length} real trips in a row with the real Vehicle, at rest for ${REST_TIME} s at each curb`);
}
}

// Run with node tools/run-node-check.mjs tools/cab-check.mjs --braking.
// No land, browser or external services. Traffic does not react to the cab.
// Measure contact before push-out, with the game's own collision envelopes.
async function brakingSweep(full = true) {
  const { bodyGap } = await import('../web/src/parked.ts');
  const road = street(1, 'Main', [[-400,0],[1000,0]], {
    kind:1, halfWidth:7.55, throughLanes:[[0,1.8,1.8],[1400,1.8,1.8]],
  });
  const way = Math.PI/2;
  const failures = [];
  for (const test of ['reveal','continuous','alone']) {
    let runs=0, arrived=0, contacts=0, crossed=0, minGap=Infinity;
    const cases = [];
    // A newly reported body is a stress input, not a stock spawn.
    if (test==='reveal') for (let i=0;i<=30;i++) for (let j=0;j<13;j++)
      cases.push({initial:12, brake:2+j*.5, other:195, reveal:i*.2});
    // Same two trajectories but no sudden entry into view.
    if (test==='continuous') for (let i=0;i<=50;i++) for (let j=0;j<4;j++)
      cases.push({initial:12, brake:2+j*.5, other:220+i*.2, reveal:0});
    if (test==='alone') for (const initial of [12,20,30]) for (let j=0;j<=40;j++)
      cases.push({initial, brake:j*.2, other:0, reveal:Infinity});
    for (const kind of ['car','truck']) for (const scenario of cases) {
      const {initial,brake,other,reveal}=scenario;
      // Keep the previously failing examples in every ordinary cab run.
      if (!full && !(brake===2 && (test==='alone' && initial===12 ||
          test==='continuous' && other===224.8 || test==='reveal' && reveal===3.6))) continue;
      const {world,v,driver}=start([road],0,1.8,way);
      const spec=GARAGE.find(e=>e.id===kind).spec;
      const leader=car(world,spec,initial,1.8,way);
      leader.speed=leader.vx=8;
      assert.ok(driver.request(v,{x:700,z:2},'brake').ok);
      let gap=Infinity, left=Infinity;
      for(let i=0;i<120*60 && driver.state==='driving';i++){
        const t=i/60, speed=leader.speed;
        const bodies=[{...body(leader.x,leader.z,way,speed),halfLength:spec.halfLength,halfWidth:spec.halfWidth}];
        if(t>=reveal) bodies.push(body(other+5*t,5.4,way,5));
        const throttle=t<brake ? .12+(8-speed)*.4 : speed>.1 ? -1 : 0;
        v.update(DT,driver.drive(DT,v,{...quiet(),bodies}));
        leader.update(DT,{throttle,steer:0,handbrake:t>=brake});
        gap=Math.min(gap,bodyGap(v,leader));
        left=Math.min(left,v.z);
      }
      runs++;
      minGap=Math.min(minGap,gap);
      if(driver.state==='arrived') arrived++;
      if(gap<=0) contacts++;
      if(left<0) crossed++;
      if(driver.state!=='arrived' || gap<=0 || left<0)
        failures.push({test,kind,...scenario,gap,left,state:driver.state,doing:driver.doing});
    }
    console.log(JSON.stringify({test,runs,arrived,contacts,crossed,minGap}));
  }
  console.log('First failures',failures.slice(0,4));
  assert.equal(failures.length,0,'no contact, centre crossing or failure to arrive');
}
