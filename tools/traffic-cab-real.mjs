// A slow car in the inner lane, ordinary regional traffic everywhere else.
// Use the same fitted streets, tile loader and vehicle as cab-real.
import assert from 'node:assert/strict';
import * as T from '../web/node_modules/three/build/three.module.js';
import { car, network, openLand, readMap } from './cab-world.mjs';
import { CAB_SPEC } from '../web/src/cab/spec.ts';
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
