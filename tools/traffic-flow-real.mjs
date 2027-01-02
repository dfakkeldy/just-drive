// Sample hours and a continuous day on Reeves. Use installed road lines, signs and
// signal phases on level ground. Browser checks exercise the loaded tiles.
import assert from 'node:assert/strict';
import * as T from '../web/node_modules/three/build/three.module.js';
import { touchesPlayer } from '../web/src/road-scene-rules.ts';
import { AmbientTraffic } from '../web/src/ambient-traffic.ts';
import { readMap, openLand, mapSigns, network } from './cab-world.mjs';
import { TrafficSignals } from '../web/src/traffic-signals.ts';
import { resolveObservedSigns, OBSERVED_ROAD_SIGNS } from '../web/src/road-signs.ts';

const stations={mabou:28,porthood:38,judique:42,glencoe:5,cansocauseway:33,pointtupper:236,westbay:79};
const flat={heightAt:()=>0};
const camera=new T.PerspectiveCamera(60,16/9,.1,150000);
const run=process.argv[2];
for (const [area,id] of Object.entries(stations)) {
  if (run && run!==area) continue;
  const map=readMap(area,'data/baked/'+(area==='mabou'?'terrain':'areas/'+area));
  const world=openLand(map);
  if(area==='cansocauseway') for(const low of [false,true]) checkRotary(map,world,low);
  sampleMap(map,world,id);
  if (area==='pointtupper') {
    const net=network(world.roads,map.bounds);
    for (const low of [false,true]) sampleMap(map,world,id,net,low);
  }
}

function sampleMap(map,{roads,terrain},id,net,low=false) {
  const {area}=map;
  const day=!!net;
  let hour=16;
  const t=new AmbientTraffic(roads,flat,low);
  if (day) t.regional(area,()=>hour,[...mapSigns(map,roads),...net.generated],net);
  else t.regional(area,()=>hour,resolveObservedSigns(roads.roads,map.manifest.village,true,map.town?.withRoadSigns(OBSERVED_ROAD_SIGNS)));
  t.signals=TrafficSignals.forArea(area,map.manifest.village,roads,terrain,false,map.town?.signals);
  const routes=[...t.flow.routes.entries()].filter((_,i)=>i%2===0);
  for (const [,r] of routes) {
    assert.ok(r.pieces.every(p=>Number.isFinite(p.start+p.end)),area+' broken chain');
    assert.ok(r.pieces[0].start===0 && r.pieces.at(-1).end===r.length);
  }
  const trunk=routes.find(([,r])=>r.pieces.some(p=>p.road.id===id));
  assert.ok(trunk);
  const tests=[trunk];
  for (const kind of [2,3]) {
    const local=routes.filter(([,r])=>r.pieces[0].road.kind===kind && r.length>1500 && !tests.some(([,a])=>a===r))
      .sort((a,b)=>b[1].length-a[1].length)[0];
    if (local) tests.push(local);
  }
  if (area==='westbay') {
    tests.push(routes.find(([,r])=>r.pieces.some(p=>p.road.id===15)));
  }
  for (const [path,r] of day ? [trunk] : tests) {
    const selected=r.pieces.find(p=>p.road.id===id);
    // The Reeves counter is 80 m west of MacSween.
    const at=day ? path.alongAt(628010.05-map.manifest.village[0],map.manifest.village[1]-5052931.92)-80 :
      selected ? Math.max(600,Math.min(r.length-600,(selected.start+selected.end)/2)) : r.length/2;
    const back=t.paths[t.paths.indexOf(path)+1];
    const points=[at,r.length-at];
    const player={speed:0,y:0};
    path.at(at,9,player);
    camera.position.set(player.x,2,player.z);
    camera.lookAt(player.x+Math.sin(player.heading),2,player.z-Math.cos(player.heading));
    camera.updateMatrixWorld();
    const totals=[0,0];
    if (day) {
      assert.ok(t.signals);
      assert.equal(t.flow.at(path,at).source,'4110');
      assert.equal(t.flow.at(path,at).status,'measured');
    }
    for (hour of day ? Array.from({length:24},(_,i)=>i) : [16,10,2]) {
      const warmup=!day || hour===0;
      if (warmup) t.reset();
      const flows=[t.flow.at(path,at),t.flow.at(back,r.length-at)];
      const actual=[0,0], trucks=[0,0], pickups=[0,0];
      let peak=0, visible=0, samples=0;
      for(let tick=warmup ? -1200 : 0;tick<36000;tick++) {
        if (t.signals) t.signals.seconds=(day ? hour*3600 : 0)+tick/10;
        for(const c of t.cars) { c.previous=c.along; c.previousPath=c.active ? c.path : null; }
        t.step(.1,player);
        if(tick>=0) for(const c of t.cars) {
          const j=c.path===path ? 0 : c.path===back ? 1 : -1;
          if(!c.active || c.previousPath!==c.path || j<0 || c.previous>=points[j] || c.along<points[j]) continue;
          actual[j]++;
          if(c.model==='truck') trucks[j]++;
          if(c.model==='pickup') pickups[j]++;
        }
        t.update(camera,player);
        if(tick>=0 && tick%10===0) {
          const count=t.cars.filter(c=>c.active && c.mesh.visible && t.inView(c.solid.x,c.y,c.solid.z) && c.mesh.position.distanceTo(camera.position)<410).length;
          visible+=count; samples++; peak=Math.max(peak,count);
        }
      }
      const target=flows.map(f=>+f.vehiclesPerHour.toFixed(2));
      const row={area,day,low,road:r.pieces.find(p=>p.end>=at).road.name,at:Math.round(at),hour,source:flows[0].source,status:flows[0].status,target,actual,trucks,pickups,
        expectedTruck:flows.map(f=>f.truckShare),meanVisible:+(visible/samples).toFixed(2),peak};
      console.log(JSON.stringify(row));
      for (const j of [0,1]) {
        totals[j]+=actual[j];
        if (day) assert.ok(actual[j]>0,JSON.stringify(row));
        assert.ok(Math.abs(actual[j]-target[j])<=Math.max(6,target[j]*.22),JSON.stringify(row));
        if (actual[j]>=80) assert.ok(Math.abs(trucks[j]/actual[j]-flows[j].truckShare)<.07,JSON.stringify(row));
      }
    }
    if (day) {
      const daily=[t.flow.at(path,at).daily,t.flow.at(back,r.length-at).daily];
      console.log({area,low,daily,totals});
      for (const j of [0,1]) assert.ok(Math.abs(totals[j]-daily[j])<daily[j]*.08,'daily flow '+totals);
    }
    assert.ok(totals.every(n=>n>0),area+' missing a direction at '+at);
    if (day) {
      hour=16;
      checkJunction(t,low,path);
    }
  }
}

// Follow all three incoming queues through a continuous rush hour.
// Count completed turns, including the through move between the two
// halves of the highway. A green on Reeves alone cannot prove progress.
function checkJunction(t,low,path) {
  const approaches=new Map(), [x,z]=path.points.at(-1);
  for (const [incoming,r] of t.flow.routes) {
    const end=incoming.points.at(-1);
    if (Math.hypot(end[0]-x,end[1]-z)<1)
      approaches.set(incoming,{road:r.pieces.at(-1).road.name,length:r.length,turns:[0,0]});
  }
  assert.deepEqual([...approaches.values()].map(a=>a.road).sort(),['Highway 4','Industrial Park Road','Reeves Street']);
  assert.equal(approaches.get(path).road,'Reeves Street');
  const player={speed:0,y:0};
  path.at(5788.970637,9,player);
  camera.position.set(player.x,2,player.z);
  camera.lookAt(player.x+Math.sin(player.heading),2,player.z-Math.cos(player.heading));
  camera.updateMatrixWorld();
  t.reset();
  const hz=20, waiting=new Map();
  let last=0;
  for (let tick=-120*hz;tick<3600*hz;tick++) {
    t.signals.seconds=16*3600+tick/hz;
    for (const c of t.cars) {
      c.before=c.active && approaches.get(c.path);
      c.turn=c.exitIndex;
    }
    t.step(1/hz,player);
    for (const c of t.cars) {
      const a=c.before;
      if (a && !approaches.has(c.path) && tick>=0) {
        a.turns[c.turn]++;
        last=tick;
      }
      if (tick%hz) continue;
      if (a && approaches.has(c.path) && a.length-c.along<25 && c.speed<.2) {
        const seconds=(waiting.get(c) ?? 0)+1;
        assert.ok(seconds<180,a.road+' stopped for three signal cycles');
        waiting.set(c,seconds);
      } else waiting.delete(c);
    }
    assert.ok(tick-last<180*hz,'no traffic through the junction for three signal cycles');
    t.update(camera,player);
  }
  console.log({low,approaches:[...approaches.values()].map(a=>[a.road,...a.turns])});
  for (const a of approaches.values()) assert.ok(a.turns.every(n=>n>0),a.road+' missing turn');
}

// Separate two rectangular footprints on either vehicle's axes.
function apart(a,b) {
  const dx=b.x-a.x,dz=b.z-a.z,fx=Math.sin(a.heading),fz=-Math.cos(a.heading);
  const sin=Math.abs(Math.sin(b.heading-a.heading)),cos=Math.abs(Math.cos(b.heading-a.heading));
  return Math.abs(dx*fx+dz*fz)>a.half+b.half*cos+b.halfWidth*sin ||
    Math.abs(dx*fz-dz*fx)>a.halfWidth+b.halfWidth*cos+b.half*sin;
}

// Track cars from all four approaches. Look away from each queue in
// turn so the far end can supply cars outside the field of view.
function checkRotary(map,{roads},low) {
  const net=network(roads,map.bounds);
  const t=new AmbientTraffic(roads,flat,low);
  t.regional(map.area,()=>16,[...mapSigns(map,roads),...net.generated],net);
  const inbound=new Map([39,49,34,44].map(id=>[id,0])),outbound=new Set();
  const links=new Set([32,36,37,38,39,43,44,47,49,50]);
  let eastbound=0;
  for(const [path,r] of t.flow.routes) {
    const {road,dir}=r.pieces[0];
    if(!links.has(road.id) && !(road.id===34 && road.startDirection)) continue;
    const pose={};
    path.at(r.length/2,1.65,pose);
    if(dir===-1) {
      assert.equal(t.flow.at(path,r.length/2).daily,0,'reverse demand on '+road.name);
      assert.notEqual(t.flow.match(pose.x,pose.z,pose.heading,road.name)?.path,path,'reverse handoff on '+road.name);
    }
    for(const {path:to} of r.exits) {
      const piece=t.flow.routes.get(to).pieces[0];
      if(links.has(piece.road.id)) assert.equal(piece.dir,1,'reverse turn onto '+piece.road.name);
    }
  }
  const hz=20;
  for(const heading of [1.9,.1]) {
    const player={x:460,z:419,y:0,speed:0,heading};
    camera.position.set(player.x,2,player.z);
    camera.lookAt(player.x+Math.sin(heading),2,player.z-Math.cos(heading));
    camera.updateMatrixWorld();
    t.reset();
    for(let tick=0;tick<600*hz;tick++) {
      for(const c of t.cars) {
        if(!c.active) { c.origin=undefined; c.wait=0; continue; }
        const r=t.flow.routes.get(c.path),id=r.pieces.at(-1).road.id;
        c.before=id;
        if(inbound.has(id)) c.origin=id;
      }
      t.step(1/hz,player);
      for(const c of t.cars) {
        if(!c.active) continue;
        const r=t.flow.routes.get(c.path),{road,dir}=r.pieces.at(-1);
        if(c.before!==38 && road.id===38) {
          assert.ok(inbound.has(c.origin),'unexpected rotary entry '+c.origin);
          inbound.set(c.origin,inbound.get(c.origin)+1);
        }
        if(c.before===38 && road.id!==38) outbound.add(road.id);
        if(c.before===36 && road.id===50) eastbound++;
        if(links.has(road.id) || road.id===34 && road.startDirection) assert.equal(dir,1);
        if(Math.hypot(c.solid.x-player.x,c.solid.z-player.z)>200) continue;
        c.wait=c.speed<.2 ? c.wait+1 : 0;
        assert.ok(c.wait<120*hz,'stalled on '+road.name+' at '+tick/hz+' s');
        for(const o of t.cars) {
          if(o.slot>=c.slot) break;
          if(!o.active || Math.abs(o.solid.x-c.solid.x)>10 || Math.abs(o.solid.z-c.solid.z)>10) continue;
          assert.ok(apart(c.solid,o.solid) || apart(o.solid,c.solid),'overlap on '+road.name+' at '+tick/hz+' s');
        }
      }
      t.update(camera,player);
    }
  }
  console.log({low,inbound,outbound});
  for(const n of inbound.values()) assert.ok(n>5,'missing rotary approach');
  assert.deepEqual(outbound,new Set([32,36,43]));
  assert.ok(eastbound>0,'no eastbound traffic on Highway 4');

  // A stopped driver on the wide approach leaves room on the left.
  // A moving driver leaving the rotary has priority at the crossing.
  const lane=id=>t.paths.find(p=>t.flow.routes.get(p).pieces[0].road.id===id);
  const through=lane(36),cross=lane(49),player={speed:0,y:0};
  for(const [path,at] of [[through,200],[lane(39),150],[cross,90]]) {
    t.reset();
    path.at(at,1.65,player);
    const c=t.cars[0];
    t.fleet.dress(c,'truck',0);
    Object.assign(c,{active:true,path,along:at-45,side:1.65,pace:1,speed:10,merging:false,
      exitIndex:0,stopAt:-1,held:0,passing:false});
    path.at(c.along,1.65,c.solid);
    for(let i=0;i<30*hz && c.path===path && c.along<at+12;i++) {
      t.step(1/hz,player);
      assert.ok(!touchesPlayer(c.solid,player),'pass clipped stopped driver');
    }
    assert.ok(c.path!==path || c.along>=at+12,'queue behind stopped driver');
  }
  for(const speed of [9.56,14]) for(const start of [40,60,80]) {
    t.reset();
    const c=t.cars[0];
    Object.assign(c,{active:true,path:cross,along:10,side:1.65,pace:1,speed:12,merging:false,
      exitIndex:0,stopAt:-1,held:0,passing:false});
    cross.at(c.along,1.65,c.solid);
    player.speed=speed;
    for(let tick=0;tick<15*hz;tick++) {
      through.at(133-start+tick/hz*speed,1.65,player);
      t.step(1/hz,player);
      assert.ok(!touchesPlayer(c.solid,player),'truck crossed in front of driver');
    }
    assert.ok(c.path!==cross || c.along>75,'crossing did not clear');
  }
  // A queue at the far end of the through lane does not own the fork.
  const circle=lane(38);
  const fork=t.flow.routes.get(through).exits.findIndex(e=>e.path===lane(50));
  assert.ok(fork>=0);
  t.reset();
  const turn=t.cars[0],far=t.cars[1];
  for(const c of [turn,far]) {
    Object.assign(c,{active:true,path:through,along:c===turn?10:150,side:1.65,pace:c===turn?1:0,
      speed:c===turn?8:0,merging:false,exitIndex:c===turn?fork:0,stopAt:-1,held:0,passing:false});
    through.at(c.along,1.65,c.solid);
  }
  for(let i=0;i<12*hz;i++) t.step(1/hz,{x:0,z:0,speed:0,heading:0});
  assert.equal(turn.path,lane(50),'fork blocked by distant queue');

  // Block each departure separately. Other vehicles can still leave,
  // including drivers who need to circle past the last exit.
  for(const [id,at] of [[36,20],[43,15],[32,20],[36,45],[36,4.5],[36,5],[36,5.5],[43,4.5],[43,5],[43,5.5]]) {
    t.reset();
    player.speed=0;
    lane(id).at(at,1.65,player);
    camera.position.set(player.x,2,player.z);
    camera.lookAt(player.x+Math.sin(player.heading),2,player.z-Math.cos(player.heading));
    camera.updateMatrixWorld();
    let last=0,passed=0;
    // At a shallow exit the tail is still in the lane. Let the
    // driver pull clear, then check that the queue restarts.
    const occupied=at<6 ? 90*hz : 0;
    for(let i=0;i<(occupied ? 240 : 360)*hz;i++) {
      if(occupied && i>=occupied && i<occupied+5*hz) {
        player.speed=3;
        lane(id).at(at+3*(i-occupied)/hz,1.65,player);
      } else player.speed=0;
      for(const c of t.cars) c.before=c.active && c.path;
      t.step(1/hz,player);
      for(const c of t.cars) if(c.active) {
        if(c.before===circle && c.path!==c.before) last=i;
        if(c.before===through && c.path!==through) passed++;
        assert.ok(!touchesPlayer(c.solid,player),'blocked exit contact on '+id);
      }
      assert.ok(i-Math.max(last,occupied)<120*hz,'stalled circle at '+id);
      t.update(camera,player);
    }
    if(at===45) assert.ok(passed>0,'stalled through lane before fork');
  }
}
