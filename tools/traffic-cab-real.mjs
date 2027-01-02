// A slow car in the inner lane, ordinary regional traffic everywhere else.
// Use the same fitted streets, tile loader and vehicle as cab-real.
import assert from 'node:assert/strict';
import * as T from '../web/node_modules/three/build/three.module.js';
import { readFileSync } from 'node:fs';
import { CivicIndex, civicStop, searchCivics } from '../web/src/civics.ts';
import { curbsNear } from '../web/src/cab/route.ts';
import { previewRide } from '../web/src/cab/plan.ts';
import { car, network, openLand, readMap, mapSigns } from './cab-world.mjs';
import { CAB_SPEC } from '../web/src/cab/spec.ts';
import { pushOut } from '../web/src/parked.ts';
import { CabDriver } from '../web/src/cab/driver.ts';
import { AmbientTraffic } from '../web/src/ambient-traffic.ts';
import { projectOnEdge, sampleEdge } from '../web/src/tour-rules.ts';
import { signalGap } from '../web/src/traffic-signal-rules.ts';
import { TrafficSignals } from '../web/src/traffic-signals.ts';
import { resolveObservedSigns, OBSERVED_ROAD_SIGNS } from '../web/src/road-signs.ts';

const map=readMap('pointtupper','data/baked/areas/pointtupper');
const world=openLand(map), net=network(world.roads,map.bounds);
const north=net.graph.edges.find(e=>e.roadName==='Reeves Street' && Math.abs(e.length-543)<1 && Math.cos(e.startHeading-2.58)>.98);
const camera=new T.PerspectiveCamera(60,16/9,.1,150000);
for (const edge of [north,net.graph.edges[north.twin]]) {
  const pose=s=>sampleEdge(edge,s,edge.throughLane(s),{});
  const start=pose(12), leader=pose(42);
  await world.load(start.x,start.z,750);
  const v=car(world,CAB_SPEC,start.x,start.z,start.heading), driver=new CabDriver(net,CAB_SPEC);
  const traffic=new AmbientTraffic(world.roads,world.terrain,false);
  const signs=resolveObservedSigns(world.roads.roads,map.manifest.village,true,map.town.withRoadSigns(OBSERVED_ROAD_SIGNS));
  traffic.regional('pointtupper',()=>16,signs);
  const lights=traffic.signals=TrafficSignals.forArea('pointtupper',map.manifest.village,world.roads,world.terrain,false,map.town.signals);
  const c=traffic.cars[0], match=traffic.flow.match(leader.x,leader.z,leader.heading,'Reeves Street');
  assert.ok(match);
  Object.assign(c,match,{active:true,speed:8,pace:8/traffic.flow.speed(match.path,match.along)});
  c.path.at(c.along,1.65,c.solid);
  traffic.place(c);
  assert.ok(driver.request(v,{...pose(edge.length-15),side:'same'},'Reeves').ok);
  let passes=0, contacts=0, peak=0, opposing=0, seconds=0, clearance=Infinity;
  for (let i=0;i<120*90 && driver.state==='driving';i++) {
    seconds=i/120;
    if (lights) lights.seconds=seconds;
    if (i%120===0) await world.load(v.x,v.z);
    camera.position.set(v.x,v.y+2,v.z);
    camera.lookAt(v.x+Math.sin(v.heading),v.y+2,v.z-Math.cos(v.heading));
    camera.updateMatrixWorld();
    if (!(i%2)) traffic.update(camera,v);
    const bodies=[];
    for (const o of traffic.cars) if (o.active) {
      const {x,z,heading,half,halfWidth}=o.solid;
      bodies.push({x,z,heading,halfWidth,halfLength:half,vx:Math.sin(heading)*o.speed,vz:-Math.cos(heading)*o.speed});
      if (Math.cos(heading-v.heading)<-.5 && Math.hypot(v.x-x,v.z-z)<100) opposing++;
    }
    peak=Math.max(peak,bodies.length);
    const input=driver.drive(1/120,v,{bodies,signal:signalGap(lights,v.x,v.z,v.heading,v.speed),held:false,signalled:()=>false});
    if (!input) break;
    v.update(1/120,input,()=>{
      traffic.step(1/120,v);
      const x=v.x,z=v.z;
      traffic.resolve(v);
      if (Math.hypot(x-v.x,z-v.z)>1e-6) contacts++;
    });
    const at=projectOnEdge(edge,v.x,v.z,{}), l=projectOnEdge(edge,c.solid.x,c.solid.z,{});
    if (Math.abs(at.s-l.s)<4.5) clearance=Math.min(clearance,at.side-l.side-CAB_SPEC.halfWidth-c.solid.halfWidth);
    if (at.s>l.s+5) passes ||= seconds;
  }
  console.log({edge:edge.id,passes,contacts,peak,opposing,clearance,seconds,end:driver.result?.end,doing:driver.doing});
  assert.equal(driver.result?.end,'arrived');
  assert.ok(passes>0 && clearance>.3 && peak>4);
  assert.equal(contacts,0);
}

// The follower brakes for the first drop-off, then starts moving again
// as the cab swings across the street. Keep the same traffic for all legs.
const area = 'pointtupper', { village, mid } = map.manifest;
const index = new CivicIndex(JSON.parse(readFileSync('web/src/civics/pointtupper.json')));
const stops = ['4271 Industrial Park Road', '105 Prince Street', '303 Reeves Street'].map(query =>
  civicStop(searchCivics([index], query, area)[0]));
const start = curbsNear(net, stops[2], CAB_SPEC.halfWidth)[0];
const town = { area, net, village, mid };
const plan = await previewRide(town, start, CAB_SPEC.halfWidth, async () => town, stops, [index], 'regular', () => true, false);
assert.equal(plan.failure, undefined);
assert.ok(plan.legs.every(l => !l.gates.length));
await world.load(start.x, start.z, 750);
for (const low of [false, true]) {
  const v = car(world, CAB_SPEC, start.x, start.z, start.heading), driver = new CabDriver(net, CAB_SPEC);
  const traffic = new AmbientTraffic(world.roads, world.terrain, low);
  traffic.regional(area, () => 16, [...mapSigns(map, world.roads), ...net.generated], net);
  const lights = traffic.signals = TrafficSignals.forArea(area, village, world.roads, world.terrain, false, map.town.signals);
  const signalled = (x, z) => lights.stops.some(s => Math.hypot(s.x - x, s.z - z) < 32);
  const results = [];
  function depart() {
    const stop = plan.stops[results.length];
    if (stop) assert.ok(driver.request(v, stop, stop.label).ok);
  }
  driver.onResult(r => {
    assert.equal(r.end, 'arrived');
    assert.equal(r.label, stops[results.length].label);
    assert.ok(r.curbError < 1 && Math.abs(v.speed) < .12);
    results.push(r);
    depart();
  });
  depart();
  const camera = new T.PerspectiveCamera(58, 16/9, .1, 150000), look = new T.Vector3(), aim = new T.Vector3();
  const { back, speedBack, maxSpeedBack, height, lookAhead, lookHeight } = CAB_SPEC.chase;
  let heading = v.heading, contacts = 0, queued = false;
  for (let i = 0; i < 60 * 750 && driver.state === 'driving'; i++) {
    if (i % 60 === 0) await world.load(v.x, v.z, 660);
    const bodies = [];
    for (const c of traffic.cars) if (c.active) {
      const { x, z, heading, half, halfWidth } = c.solid;
      bodies.push({ x, z, heading, halfWidth, halfLength: half, vx: Math.sin(heading)*c.speed, vz: -Math.cos(heading)*c.speed });
      if (results.length === 1 && driver.round && c.speed < 3 && Math.hypot(v.x-x, v.z-z) < 16) queued = true;
    }
    const input = driver.drive(1/60, v, { bodies, signal: signalGap(lights, v.x, v.z, v.heading, v.speed), held: false, signalled });
    v.update(1/60, input, () => {
      traffic.step(1/120, v);
      const { x, z } = v;
      traffic.resolve(v);
      if (Math.hypot(v.x-x, v.z-z) > 1e-6) contacts++;
    });
    // Visibility controls spawning. Follow the moving cab as in chase().
    const want = v.speed > 0 && Math.hypot(v.vx, v.vz) > 2 ? Math.atan2(v.vx, -v.vz) : v.heading;
    heading += Math.atan2(Math.sin(want-heading), Math.cos(want-heading)) * 3.5/60;
    const d = back + Math.min(Math.abs(v.speed)*speedBack, maxSpeedBack);
    camera.position.lerp(aim.set(v.x-Math.sin(heading)*d, v.y+height, v.z+Math.cos(heading)*d), i ? 7/60 : 1);
    look.lerp(aim.set(v.x+Math.sin(v.heading)*lookAhead, v.y+lookHeight, v.z-Math.cos(v.heading)*lookAhead), i ? 7/60 : 1);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    lights.update(1/60, camera.position);
    traffic.update(camera, v);
  }
  console.log({ low, queued, contacts, state: driver.state, metres: results.map(r => Math.round(r.metres)) });
  assert.equal(contacts, 0);
  assert.equal(results.length, 3);
  assert.ok(queued && results[1].turnsRound === 1 && results.every(r => !r.reroutes));
}

// Place a solid across the first swing on the signed street. Keep it
// there on the return. A second car in our lane rules out moving ahead.
const drop = plan.legs[0].curb;
const road = net.graph.edges[drop.edge], back = net.graph.edges[road.twin];
await world.load(drop.x, drop.z, 660);
for (const queued of [false, true]) {
  const v = car(world, CAB_SPEC, drop.x, drop.z, drop.heading);
  const driver = new CabDriver(net, CAB_SPEC, (x, z) => world.terrain.heightAt(x, z));
  const solid = (edge, s) => ({ ...sampleEdge(edge, s, edge.halfWidth - 1.1, {}),
    vx: 0, vz: 0, halfLength: 2.25, half: 2.25, halfWidth: .9 });
  const bodies = [solid(back, road.length - drop.s - 3)];
  if (queued) bodies.push(solid(road, drop.s + 10));
  const answer = driver.request(v, plan.stops[1], plan.stops[1].label);
  assert.ok(answer.ok && driver.route.startRound);
  const events = [];
  driver.onResult(r => events.push(r.end));
  for (let i = 0; i < 120 * 600 && driver.state !== 'arrived'; i++) {
    if (queued && i >= 25 * 120) {
      // Only the car in front drives away. The opposite car stays put.
      const t = i / 120 - 25, s = Math.min(500, t < 6 ? t*t : 12*t - 36);
      const speed = s < 500 ? Math.min(12, 2*t) : 0;
      const front = solid(road, drop.s + 10 + s);
      bodies[1] = { ...front, vx: Math.sin(front.heading)*speed, vz: -Math.cos(front.heading)*speed };
    }
    if (i % 120 === 0) await world.load(v.x, v.z);
    assert.equal(driver.trip, answer.trip);
    const input = driver.drive(1/120, v, { bodies, held: false, signal: Infinity, signalled: () => false });
    v.update(1/120, input, () => {
      const { x, z } = v;
      pushOut(v, bodies);
      assert.ok(Math.hypot(x - v.x, z - v.z) < 1e-6);
    });
    if (queued && i < 25 * 120) {
      assert.ok(Math.hypot(v.x - drop.x, v.z - drop.z) < .1);
      if (i > 10 * 120) assert.equal(driver.state, 'blocked');
    }
  }
  assert.equal(driver.state, 'arrived');
  assert.deepEqual(events, ['arrived']);
  assert.ok(driver.result.curbError < .5 && driver.result.turnsRound === 1);
}

// Time each approach without traffic. Then send a through truck to
// the same entry just before the cab would reach it on its own.
const destinations = {
  19: { x: -4399.46, z: -3901.62, street: 'Highway 19' },
  104: { x: -4172.35, z: -3376.27, street: 'Highway 104' },
};
for (const [origin, x, z, heading, exit, offset] of [
  [104, -4380.13, -3374.79, 1.262, 19, -1],
  [105, -3461.90, -3862.86, 3.054, 104, -.35],
  [4, -3213.10, -3033.73, -1.181, 19, -.35],
  [19, -4411.62, -3915.05, 2.590, 104, -.35],
]) {
  const start = { x, z, heading };
  let solo, free;
  const hz = 120;
  // Stopped starts specify the cab centre's distance to the entry,
  // then how long the circulating truck waits before it starts.
  for (const [shift, setback, delay = 0] of [
    [null], [offset], ['distant'], ['restart', 22], ['parked', 22],
    // A truck already on the loop restarts as the cab releases.
    ...(origin === 19 ? [['queue', 11, 1]] : []),
    ['queue', 18, .75], ['queue', 14.25, .45], ['late', 24, 1.75],
  ]) {
    const stopped = setback !== undefined, distant = shift === 'distant';
    const driver = new CabDriver(net,CAB_SPEC);
    await world.load(start.x,start.z,540);
    const v = car(world,CAB_SPEC,start.x,start.z,start.heading);
    v.speed=9.56; v.vx=v.speed*Math.sin(v.heading); v.vz=-v.speed*Math.cos(v.heading);
    assert.ok(driver.request(v,{...destinations[exit],side:'same',reach:8},'rotary').ok);
    const ring = driver.route.legs.map(l=>net.graph.edges[l.edge]).find(e=>e.roadName==='Highway 105 Rotary');
    assert.ok(ring);
    const [x,z]=ring.pts[0];
    const traffic = new AmbientTraffic(world.roads,world.terrain,false);
    traffic.regional(area,()=>16,[...mapSigns(map,world.roads),...net.generated],net);
    const [circle,route]=[...traffic.flow.routes].find(([,r])=>r.loop);
    const goal=circle.alongAt(x,z), from=stopped ? goal-11 : Math.max(1.5,goal-60), truck=traffic.cars[0];
    const exitIndex=route.exits.findIndex(e=>e.from>goal+2 && e.path!==circle);
    assert.ok(exitIndex>=0);
    const merge = driver.line.merges.find(m => m.ring);
    assert.ok(merge);
    const add=()=>{
      traffic.fleet.dress(truck,'truck',0);
      Object.assign(truck,{active:true,path:circle,along:from,side:1.65,pace:1,speed:stopped ? 0 : 9,merging:false,exitIndex,stopAt:-1,held:0,passing:false});
      circle.at(from,1.65,truck.solid);
      if (distant) {
        assert.ok(!driver.gaveWay.has(merge.at), 'truck visible before commitment');
        truck.speed = 2;
        truck.pace = 2 / traffic.flow.speed(circle,from);
      }
      truck.mesh.visible=true;
    };
    if (shift===null) {
      await world.load(x,z,380);
      add();
      const absent={x:x+190,z:z+180,speed:0,heading:0};
      for (free=0;free<14*hz && truck.path===circle && truck.along<goal;free++) traffic.step(1/hz,absent);
      assert.ok(free<14*hz);
      truck.active=truck.mesh.visible=false;
    }
    if (stopped) {
      // Both vehicles are still when the cab first looks. The parked
      // truck stays put. In the queue case the cab already accepted a gap.
      const line = driver.line;
      driver.along = merge.at - setback;
      if (shift === 'queue') driver.gaveWay.add(merge.at);
      const p = driver.point(driver.along);
      await world.load(x,z,260);
      v.place(p.x,p.z,line.pts[driver.at(driver.along)].heading);
      v.vx = v.vz = v.speed = 0;
    }
    // Start the distant, slow truck before the last look on every arm.
    const release = stopped ? 0 : distant ? solo - 7*hz : shift === null ? -1 : solo - free + Math.round(shift*hz);
    let cabAt,truckAt,best=Infinity,contacts=0,cleared=false;
    for(let tick=0;tick<120*hz;tick++){
      if(!(tick%hz)) await world.load(v.x,v.z,500);
      if(tick===release)add();
      if(truck.active && (truck.along>=goal || truck.path!==circle))truckAt??=tick;
      const gap=Math.hypot(v.x-x,v.z-z);
      if(gap<best){best=gap;cabAt=tick;}
      if(best<6&&gap>30&&(shift===null||shift==='parked'||truckAt!==undefined)){cleared=true;break;}
      const {x:tx,z:tz,heading,half,halfWidth}=truck.solid;
      const bodies=truck.active?[{x:tx,z:tz,heading,halfWidth,halfLength:half,vx:truck.speed*Math.sin(heading),vz:-truck.speed*Math.cos(heading)}]:[];
      const input=driver.drive(1/hz,v,{bodies,held:false,signal:Infinity,signalled:()=>false});
      if(!input)break;
      v.update(1/hz,input,()=>{
        if (shift !== 'parked' && tick >= delay * hz) traffic.step(1/hz,v);
        const {x,z}=v;
        traffic.resolve(v);
        if(Math.hypot(v.x-x,v.z-z)>1e-6)contacts++;
      });
    }
    if(shift===null)solo=cabAt;
    const label = [area, origin, shift ?? 'empty', setback].join(' ').trim();
    assert.ok(cleared, 'both pass the entry ' + label);
    assert.equal(contacts, 0, 'cab and truck overlap ' + label);
    if (shift === 'restart' || shift === 'queue' || shift === 'late') {
      assert.ok(truckAt < cabAt && truckAt < (delay + 5)*hz, 'wait for restarting truck ' + label);
    } else if (shift === 'parked') {
      assert.ok(cabAt < 6*hz, 'stopped for a parked truck ' + label);
    } else if (shift < 0) {
      assert.ok(truckAt < cabAt, 'circulating truck first ' + label);
      assert.ok(truckAt - release - free < hz, 'truck delayed at entry ' + label);
    } else if (distant) {
      assert.ok(Math.abs(cabAt - solo) < hz, 'distant truck changed arrival ' + label);
    }
  }
}

// A parked arrival used to fill the end of the street. Cars turning
// in from the side street then filled the junction behind it.
const granville = civicStop(searchCivics([index], '102 Granville Street', area)[0]);
const pickup = curbsNear(net, granville, CAB_SPEC.halfWidth)[0];
await world.load(pickup.x, pickup.z, 750);
for (const [number, low, model] of [[54, false, 'truck'], [62, true, 'pickup'], [57, true]]) {
  const v = car(world, CAB_SPEC, pickup.x, pickup.z, pickup.heading);
  const driver = new CabDriver(net, CAB_SPEC, (x,z) => world.terrain.heightAt(x,z));
  const traffic = new AmbientTraffic(world.roads, world.terrain, low);
  traffic.regional(area, () => 16, [...mapSigns(map, world.roads), ...net.generated], net);
  const lights = traffic.signals = TrafficSignals.forArea(area, village, world.roads, world.terrain, false, map.town.signals);
  const signalled = (x,z) => lights.stops.some(s => Math.hypot(s.x-x,s.z-z)<32);
  const [path, end] = [...traffic.flow.routes].find(([,r]) =>
    !r.exits.length && r.pieces.some(p => p.road.name === 'Maclaughlin Drive'));
  const view = heading => {
    camera.position.set(v.x-6*Math.sin(heading),v.y+3,v.z+6*Math.cos(heading));
    camera.lookAt(v.x+10*Math.sin(heading),v.y+1,v.z-10*Math.cos(heading));
    camera.updateMatrixWorld();
    traffic.update(camera,v);
  };
  let time = 16*3600;
  if (!model) {
    // Wait on Granville with the end in view before booking the ride.
    for (let i=0;i<20*1200;i++) {
      lights.seconds = time + i/20;
      traffic.step(1/20,v);
      view(-3.026);
    }
    time += 1200;
    const waiting = traffic.cars.filter(c => c.active && c.speed<.2 &&
      traffic.flow.routes.get(c.path).pieces.some(p => p.road.name === 'Maclaughlin Drive'));
    assert.equal(waiting.length,1,'only the parked arrival should remain');
    assert.equal(waiting[0].path,path);
  }
  let parked = false;
  const goal = civicStop(searchCivics([index], number+' Maclaughlin Drive', area)[0]);
  for (const target of [goal,granville]) {
    const answer = driver.request(v,target,target.label);
    assert.ok(answer.ok);
    const booked = answer.trip.curb;
    for (let i=0;i<120*180 && driver.state!=='arrived';i++) {
      lights.seconds = time;
      time += 1/120;
      if (!(i%2)) view(v.heading);
      const bodies = [];
      for (const c of traffic.cars) if (c.active) {
        if (c.path===path && model && c.model!==model && c.along<end.length-60) traffic.fleet.dress(c,model,0);
        const {x,z,heading,half,halfWidth} = c.solid;
        if (c.path===path && c.speed<.2 && end.length-c.along<half+1 && c.mesh.visible &&
            Math.hypot(v.x-x,v.z-z)<30 && (!model || c.model===model)) parked = true;
        bodies.push({x,z,heading,halfWidth,halfLength:half,vx:c.speed*Math.sin(heading),vz:-c.speed*Math.cos(heading)});
      }
      const input = driver.drive(1/120,v,{bodies,signal:signalGap(lights,v.x,v.z,v.heading,v.speed),held:false,signalled});
      v.update(1/120,input,()=>{
        traffic.step(1/120,v);
        const {x,z}=v;
        traffic.resolve(v);
        assert.ok(Math.hypot(v.x-x,v.z-z)<1e-6,'contact on '+target.label);
      });
    }
    assert.equal(driver.state,'arrived',target.label);
    assert.equal(driver.result.label,target.label);
    assert.ok(Math.hypot(v.x-booked.x,v.z-booked.z)<.5,'keep the booked curb');
  }
  assert.ok(parked,'saw the parked vehicle at the turn');
}

// Both directions on MacSween end in parking. A queue short of the
// curb still has its turn. A parked arrival at the end fills that arm.
{
  const t = new AmbientTraffic(world.roads,world.terrain,false);
  t.regional(area,()=>16,[...mapSigns(map,world.roads),...net.generated],net);
  const [side,r] = [...t.flow.routes].find(([,r]) =>
    r.pieces.some(p=>p.road.name==='Crandall Drive') && r.exits.length===2);
  const [turn,other] = r.exits, dest = t.flow.routes.get(turn.path);
  assert.ok(dest.parkingWidth && dest.length-turn.at>150 && t.flow.routes.get(other.path).parkingWidth);
  const [lead,arrival] = t.cars;
  function place(c,path,along) {
    t.fleet.dress(c,'car',0);
    Object.assign(c,{path,active:true,along,speed:0,pace:1,merging:false,exitIndex:0});
    path.at(along,1.65,c.solid);
  }
  for (const parked of [false,true]) {
    place(lead,turn.path,dest.length-(parked ? 2.5 : 35));
    place(arrival,side,r.length-28);
    t.step(1/120,{...pickup,speed:0});
    assert.equal(arrival.exitIndex,parked ? 1 : 0);
    assert.equal(lead.active,true);
    assert.equal(lead.path,turn.path);
  }
}
