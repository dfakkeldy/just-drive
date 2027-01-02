// Regional scheduler and junctions at the game's fixed physics rate.
import assert from 'node:assert/strict';
import * as T from '../web/node_modules/three/build/three.module.js';
import { AmbientTraffic } from '../web/src/ambient-traffic.ts';

const street=(id,pts,kind=2,extra={})=>({id,pts,kind,halfWidth:3.5,name:'Road '+id,...extra});
const bystander={x:900,z:900,heading:0,speed:0};
function make(lines,low=false,signs=[],network) {
  const t=new AmbientTraffic({roads:lines,deckHeight:()=>null},{heightAt:()=>0},low);
  t.regional('fixture',()=>16,signs,network);
  return t;
}
function start(t,path,along,i=0) {
  const c=t.cars[i];
  Object.assign(c,{path,along,speed:12,pace:.95,active:true});
  path.at(along,1.65,c.solid);
  t.place(c);
  return c;
}
const step=1/120;
const camera=new T.PerspectiveCamera(60,16/9,.1,10000);
const vertical=street(1,[[0,500],[0,-500]]);
const horizontal=street(2,[[-500,0],[500,0]]);
{
  const t=make([vertical,horizontal]);
  const pair=[t.paths[0],t.paths[2]].map((path,i)=>{
    const m=path.alongAt(1.65,1.65);
    t.flow.routes.get(path).stops.push(m-8);
    return start(t,path,m-100,i);
  });
  let gap=Infinity;
  for (let i=0;i<60*120;i++) {
    t.step(step,bystander);
    const [a,b]=pair.map(c=>c.solid);
    gap=Math.min(gap,Math.hypot(a.x-b.x,a.z-b.z));
  }
  assert.ok(gap>4 && pair.every(c=>c.along>550),'crossroads conflict '+gap);
}
function atSign(model) {
  const t=make([vertical,horizontal],false,[{roadId:1,cx:0,cz:12,entry:{kind:'stop',bearing:0}}]);
  const c=start(t,t.paths[0],488);
  t.fleet.dress(c,model,0);
  c.along-=c.solid.half;
  c.path.at(c.along,1.65,c.solid);
  c.speed=0;
  return {t,c};
}
// A signed side street continues across the main road. A completed
// stop does not give the driver priority over the approaching player.
for (const hz of [10,120]) for (const model of ['car','truck']) {
  for (const dir of [-1,1]) {
    const {t,c}=atSign(model);
    const player={heading:dir*Math.PI/2,speed:16,spec:{halfLength:2.1,halfWidth:.93},z:dir*1.65,x:0};
    for (let i=0;i<14*hz;i++) {
      player.x=1.65+dir*(player.speed*i/hz-70);
      t.step(1/hz,player);
      if (dir*(player.x-1.65)<=player.spec.halfLength+c.solid.halfWidth)
        assert.ok(c.solid.z-c.solid.half>=11.9,'wait at the sign for through traffic');
    }
    assert.ok(c.along>530,'cross after the player clears');
  }
}
// The cab slows and moves right to the curb as it crosses.
{
  const {t,c}=atSign('car');
  const player={x:-41,z:1.65,speed:14,heading:Math.PI/2,spec:{halfLength:2.1,halfWidth:.93}};
  for (let i=0;i<14*120;i++) {
    player.speed=Math.max(0,player.speed-1.6*step);
    player.heading=Math.PI/2+(player.x>-12 && player.x<12 ? .09 : 0);
    player.x+=player.speed*Math.sin(player.heading)*step;
    player.z-=player.speed*Math.cos(player.heading)*step;
    t.step(step,player);
    if (player.x<4.65) assert.ok(c.solid.z-c.solid.half>=11.9,'wait for a cab pulling over');
  }
  assert.ok(c.along>530,'clear after the cab pulls over');
}
// On a skew road, the cab approaches from the left and crosses at 40°.
{
  const {t,c}=atSign('car');
  const heading=40*Math.PI/180;
  for (let i=0;i<12*120;i++) {
    const at=16*i*step-70;
    t.step(step,{x:1.65+at*Math.sin(heading),z:-at*Math.cos(heading),heading,speed:16});
    if (at<0) assert.ok(c.solid.z-c.solid.half>=11.9,'yield at a skew crossing');
  }
  assert.ok(c.along>530);
}
// A stationary truck can block the crossing with just its tail. A
// parked truck short of the lane or clear of it must not hold traffic.
for (const offset of [-6,4.7,6]) {
  const {t,c}=atSign('car');
  const player={x:1.65+offset,z:1.65,heading:Math.PI/2,speed:0,spec:{halfLength:4,halfWidth:1.16}};
  for (let i=0;i<10*120;i++) t.step(step,player);
  if (offset===4.7) {
    assert.ok(c.solid.z-c.solid.half>=11.9,'truck tail across the lane');
    player.x+=2;
    for (let i=0;i<10*120;i++) t.step(step,player);
  }
  assert.ok(c.along>530,'do not wait for a truck clear of the lane');
}
// The stop was served under a red light. Check the gap when the
// queue can actually move, not only when the initial wait expires.
{
  const {t,c}=atSign('car');
  t.signals={stopDistance:()=>c.solid.half+.75};
  for (let i=0;i<2*120;i++) t.step(step,bystander);
  t.signals=null;
  for (let i=0;i<2*120;i++) t.step(step,{x:-63+16*i*step,z:1.65,heading:Math.PI/2,speed:16});
  assert.ok(c.solid.z-c.solid.half>=11.9,'recheck after a red light');
  for (let i=0;i<10*120;i++) t.step(step,bystander);
  assert.ok(c.along>530);
}
// A driver waiting just outside our lane is not swinging across it.
// Leave the ordinary courtesy pause and move on once it expires.
{
  const t=make([vertical,street(2,[[300,0],[0,0]])]);
  const c=start(t,t.paths[0],400);
  const player={x:5.15,z:0,heading:-Math.PI/2,speed:0,spec:{halfLength:2.25,halfWidth:.9}};
  for (let i=0;i<30*120;i++) {
    t.step(step,player);
    assert.ok(c.solid.x+c.solid.halfWidth<player.x-player.spec.halfLength);
  }
  assert.ok(c.along>550,'continue beside the waiting car');
}
// A parked truck beyond a T junction does not cross the right turn.
{
  const t=make([street(1,[[0,500],[0,0]]),street(2,[[-500,0],[500,0]],1)],false,
    [{roadId:1,cx:0,cz:12,entry:{kind:'stop',bearing:0}}]);
  const c=start(t,t.paths[2],400);
  const truck={x:6.25,z:-8.6,heading:Math.PI/2,speed:0,spec:{halfLength:4,halfWidth:1.16}};
  for (let i=0;i<30*120;i++) t.step(step,truck);
  assert.ok(c.path===t.paths[0] && c.along>550,'clear right turn beside a parked truck');
}
// A through car delays the side road after it leaves the sign.
// The player reaches the same crossing just as the queue restarts.
for (const far of [false,true]) {
  const {t,c}=atSign('car');
  c.stopped=.86;
  const lead=start(t,far ? t.paths[3] : t.paths[2],far ? 450 : 455.5,1);
  lead.speed=13.2;
  const player={heading:Math.PI/2,speed:far ? 14 : 16.67,spec:{halfLength:2.1,halfWidth:.93},z:1.65,x:0};
  let stopped=false;
  for (let i=0;i<15*120;i++) {
    player.x=1.65-100+i*step*player.speed;
    t.step(step,player);
    if (c.speed<.1 && c.along>489) stopped=true;
    if (Math.abs(player.x-c.solid.x)<player.spec.halfLength+c.solid.halfWidth)
      assert.ok(Math.abs(c.solid.z-player.z)>c.solid.half+player.spec.halfWidth,'restart contact');
  }
  assert.ok(stopped && c.along>530 && lead.along>550,'both drivers clear');
}
// With no free slots, keep arrivals near the observer ahead of the
// backlog. Two farther roads share the remaining slots in FIFO order.
{
  const roads=[0,120,300].map((x,i)=>street(i+1,[[x,1000],[x,-1000]],1));
  const t=make(roads,true), f=t.flow;
  f.advance(.2,0,0);
  while (f.take()) {}
  for (const r of f.routes.values()) r.due=1;
  const [near,,middle,,far]=t.paths;
  for (const p of [far,middle,near]) {
    f.routes.get(p).due=0;
    f.advance(.2,0,0);
  }
  assert.equal(f.take().path,near);
  assert.equal(f.take().path,far);
  f.advance(.2,2000,0);
  assert.equal(f.take(),undefined,'discard departures outside the new window');
}
// A side-road truck has served its stop. The through queue restarts
// while the truck travels from the yield point to the turn curve.
for (const hz of [10,120]) for (const delay of [0,1.2,4]) {
  const main=street(1,[[0,-600],[0,600]],1,{halfWidth:6,throughLanes:[[0,4.1,4.1],[1200,4.1,4.1]]});
  const t=make([main,street(2,[[-400,0],[0,0]])]);
  const through=start(t,t.paths[0],delay===4 ? 572 : 584), truck=start(t,t.paths[2],388,1);
  t.fleet.dress(through,'pickup',0);
  t.fleet.dress(truck,'truck',1);
  through.speed=delay ? 0 : 9;
  truck.speed=0;
  truck.stopAt=391;
  let gap=Infinity;
  for (let i=0;i<20*hz;i++) {
    t.signals=i<delay*hz ? {stopDistance:(_x,_z,_fx,fz)=>fz>.9 ? 0 : Infinity} : null;
    t.step(1/hz,bystander);
    const a=through.solid,b=truck.solid;
    gap=Math.min(gap,Math.hypot(a.x-b.x,a.z-b.z));
  }
  assert.equal(truck.along>through.along,delay===4,'yield unless the queue is far enough back');
  assert.ok(gap>7.5 && truck.path===through.path && Math.min(through.along,truck.along)>650,
    'queue and turning truck must both clear at '+hz+' Hz, gap '+gap);
}
const separate=(a,b)=>{
  const dx=b.x-a.x,dz=b.z-a.z,fx=Math.sin(a.heading),fz=-Math.cos(a.heading);
  const sin=Math.abs(Math.sin(b.heading-a.heading)),cos=Math.abs(Math.cos(b.heading-a.heading));
  return Math.abs(dx*fx+dz*fz)>a.half+b.half*cos+b.halfWidth*sin ||
    Math.abs(dx*fz-dz*fx)>a.halfWidth+b.halfWidth*cos+b.half*sin;
};
// A shallow left turn crosses the opposite lane before the connector.
// Do not accept a gap six metres past the point where a truck must wait.
for (const hz of [20,120]) for (const [speed,gap,restart] of [
  [0,50], [6,100], [6,110], [19,135], [0,27,true], [6,55,true],
]) {
  const t=make([street(1,[[0,600],[0,-600]],1),street(2,[[-196,349],[0,0]])]);
  const [main,opposite,side]=t.paths, r=t.flow.routes.get(side);
  const turn=r.exits[0];
  assert.ok(turn.path===main && turn.across===opposite);
  const a=start(t,side,r.length-(restart ? 18 : 35)), b=start(t,opposite,1200-turn.at-gap,1);
  if (restart) a.speed=0;
  for (const c of [a,b]) t.fleet.dress(c,'truck',0);
  b.speed=speed;
  for (let i=0;i<22*hz;i++) {
    t.step(1/hz,bystander);
    assert.ok(separate(a.solid,b.solid) || separate(b.solid,a.solid),'shallow turn contact at '+gap);
  }
  assert.ok(a.path===main && b.along>1200-turn.at+25,'both clear the shallow turn at '+gap);
}
// On a shallower on-ramp the two lanes overlap at 18 m. Leave a
// truck outside the through lane, including a start from rest.
for (const hz of [20,120]) for (const rolling of [false,true]) {
  const t=make([street(1,[[0,600],[0,-600]],1),street(2,[[102,593],[0,0]])]);
  const [main,,ramp]=t.paths, r=t.flow.routes.get(ramp), turn=r.exits[0];
  assert.ok(turn.path===main && turn.waitAt>18);
  const distance=rolling ? 60 : turn.waitAt;
  const a=start(t,ramp,r.length-distance), b=start(t,main,turn.at-(rolling ? 116 : 44),1);
  for (const c of [a,b]) t.fleet.dress(c,'truck',0);
  a.speed=rolling ? 12 : 0;
  b.speed=rolling ? 6 : 0;
  for (let i=0;i<35*hz;i++) {
    t.step(1/hz,bystander);
    assert.ok(separate(a.solid,b.solid) || separate(b.solid,a.solid),'on-ramp contact');
  }
  assert.ok(a.path===main && a.along>turn.at+25 && b.along>turn.at+25,'both clear the on-ramp');
}
// A left turn must leave room for a queue restarting in the lane
// it crosses. Check both rectangles on each truck's two axes.
for (const hz of [10,120]) {
  const t=make([street(1,[[0,-600],[0,600]],1),street(2,[[-400,0],[0,0]])]);
  const through=start(t,t.paths[0],590), truck=start(t,t.paths[2],388,1);
  for (const c of [through,truck]) {
    t.fleet.dress(c,'truck',0);
    c.speed=0;
  }
  truck.stopAt=391;
  truck.exitIndex=1;
  for (let i=0;i<20*hz;i++) {
    t.signals=i<.3*hz ? {stopDistance:(_x,_z,_fx,fz)=>fz>.9 ? 0 : Infinity} : null;
    t.step(1/hz,bystander);
    const a=through.solid,b=truck.solid;
    assert.ok(separate(a,b) || separate(b,a),'left turn contact at '+i/hz);
  }
  assert.ok(truck.path===t.paths[1] && through.along>650,'both trucks clear the crossing');
}
for (const driver of ['player','ai','extra']) {
  const t=make([street(1,[[0,600],[0,-600]],1),street(2,[[-400,0],[0,0]])]);
  const c=start(t,t.paths[2],300), exit=t.flow.routes.get(c.path).exits[0];
  const p={speed:18,spec:{halfLength:2.25}};
  if (driver==='ai') t.others=[p];
  if (driver==='extra') t.extraOthers=[p];
  let gap=Infinity;
  for (let i=0;i<30*120;i++) {
    exit.path.at(exit.at-250+18*i*step,1.65,p);
    t.step(step,driver==='player'?p:bystander);
    gap=Math.min(gap,Math.hypot(c.solid.x-p.x,c.solid.z-p.z));
  }
  assert.ok(gap>5 && c.path===exit.path,'merge with '+driver+': '+gap);
}
{
  const t=make([street(1,[[0,600],[0,-600]],1)],false,[
    {roadId:1,cx:0,cz:600,entry:{kind:'speed',bearing:0,text:'100'}},
    {roadId:1,cx:0,cz:63.75,entry:{kind:'stop',bearing:0}},
  ]);
  const path=t.paths[0], lead=start(t,path,534);
  lead.speed=lead.pace=0;
  const player={x:10,z:-400,speed:0,heading:0};
  camera.position.set(10,2,-400); camera.updateMatrixWorld();
  const c=t.cars[1];
  t.spawn(c,{path,along:505,speed:26,model:'truck',paint:2,exitIndex:0},player,camera);
  assert.ok(c.active && c.speed<13);
  for (let i=0;i<600;i++) {
    t.step(step,player);
    assert.ok(lead.along-c.along>lead.solid.half+c.solid.half);
  }
  assert.ok(c.speed<.5);
}
{
  const t=make([street(1,[[0,500],[0,0]]),street(2,[[0,0],[600,200]])]);
  const c=start(t,t.paths[0],400);
  let d=0;
  for (let i=0;i<3600;i++) {
    const {x,z}=c.solid;
    t.step(step,bystander);
    d=Math.max(d,Math.hypot(x-c.solid.x,z-c.solid.z));
  }
  assert.ok(d<.2 && c.path!==t.paths[0],'sharp join '+d);
}
{
  const road=street(1,[[0,2000],[0,-2000]],1,{startDirection:1});
  const t=make([road],true,[],{graph:{edges:[{id:0,roadId:1,pts:road.pts,length:4000}]},
    profiles:[[{at:0,kmh:80},{at:1700,kmh:50}]]});
  assert.equal(t.flow.speed(t.paths[0],800),80/3.6);
  assert.equal(t.flow.speed(t.paths[0],1900),50/3.6);
  const p={x:10,z:0,heading:0,speed:0};
  camera.position.set(p.x,2,p.z); camera.updateMatrixWorld();
  let spawns=0;
  for (let i=0;i<120*120;i++) {
    const active=t.cars.map(c=>c.active);
    t.step(step,p);
    t.update(camera,p);
    t.cars.forEach((c,j)=>{
      if (!c.active) return;
      assert.equal(c.path,t.paths[0]);
      if (!active[j]) {
        spawns++;
        assert.ok(!c.mesh.visible || !t.inView(c.solid.x,c.y,c.solid.z));
      }
    });
  }
  assert.ok(spawns>0);
  t.update(camera,p,false);
  assert.ok(t.cars.every(c=>!c.active && !c.mesh.visible));
}
console.log('PASS regional intersections, merge priority, stopped queue, sharp joins, direction, profiles and rooms');

{
  const highway=street(10,[[0,3000],[0,-18000]],1);
  for (const speed of [0,12,200/3.6]) {
    const t=make([highway],true);
    const player={x:1.65,z:0,heading:0,speed};
    let opposing=0, peak=0;
    const previous=new Map();
    for (let i=0;i<180*120;i++) {
      player.z-=speed*step;
      t.step(step,player);
      if (i%2) continue;
      camera.position.set(player.x,2,player.z+5);
      camera.updateMatrixWorld();
      t.update(camera,player);
      for (const c of t.cars) {
        const before=previous.get(c);
        if (!c.active) {
          if (before?.visible) assert.ok(before.distance>400,'lost a visible car');
          previous.delete(c);
          continue;
        }
        const gap=player.z-c.solid.z, distance=Math.hypot(player.x-c.solid.x,gap);
        const visible=c.mesh.visible && t.inView(c.solid.x,c.y,c.solid.z) && distance<400;
        if (!before) assert.ok(!visible && distance>100,'traffic appeared ahead');
        if (before?.gap>0 && gap<=0 && c.path===t.paths[1]) opposing++;
        previous.set(c,{distance,gap,visible});
      }
      peak=Math.max(peak,previous.size);
    }
    console.log({speed,opposing,peak});
    assert.ok(opposing>0 && peak<=20);
  }
}
{
  const store=new Map();
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),removeItem:k=>store.delete(k),
  }});
  const t=make([vertical]), p={x:1.65,z:0,heading:0,speed:12};
  start(t,t.paths[0],570);
  start(t,t.paths[0],670,1);
  t.saveCrossing('first',[0,0],p);
  const next=make([vertical],false,[{roadId:1,cx:0,cz:-76,entry:{kind:'stop',bearing:0}}]);
  // The second map also contains the old point, 270 m behind.
  next.resumeCrossing('first',[0,270],p);
  assert.equal(next.cars.filter(c=>c.active).length,2);
  assert.ok(Math.abs(next.cars[1].solid.z+170)<1);
  assert.ok(Math.abs(next.cars[0].solid.z+70)<1);
  assert.equal(store.size,0);
  let stopped=false;
  for (let i=0;i<360;i++) {
    next.step(step,p);
    if (next.cars[0].along<=574 && next.cars[0].speed<.1) stopped=true;
    if (!stopped) assert.ok(next.cars[0].along<=574);
  }
  assert.ok(stopped,'transfer brakes for new stop');
  next.reset();
  assert.ok(!next.cars.some(c=>c.active));
  console.log('PASS same-road seam transfer and reset');
}

for (const speed of [0,.2]) {
  const t=make([street(1,[[0,600],[0,-600]],1),street(2,[[-400,0],[0,0]])]);
  const c=start(t,t.paths[2],300), exit=t.flow.routes.get(c.path).exits[0];
  const player={speed};
  for (let i=0;i<20*120;i++) {
    exit.path.at(exit.at+(speed ? 8.3 : 10.5)+speed*i*step,1.65,player);
    t.step(step,player);
    assert.ok(Math.hypot(c.solid.x-player.x,c.solid.z-player.z)>5,'blocked landing');
  }
  for (let i=0;i<1200;i++) t.step(step,bystander);
  assert.equal(c.path,exit.path,'turn after the queue clears');
}

{
  const t=make([street(1,[[0,600],[0,0]]),street(2,[[0,0],[0,-600]],1)],false,
    [{roadId:1,cx:0,cz:3,entry:{kind:'stop',bearing:0}}]);
  const c=start(t,t.paths[2],500);
  let stopped=false;
  for (let i=0;i<30*120;i++) {
    t.step(step,bystander);
    if (!c.merging && c.path===t.paths[2] && c.speed<.1 && c.along<591) stopped=true;
    if (c.merging) assert.ok(stopped,'stop before late bar');
  }
  assert.ok(stopped && c.path===t.paths[0]);
}

{
  const t=make([street(1,[[0,2000],[0,0]],1)]);
  const p={x:8,z:200,speed:0,heading:0,y:0};
  camera.position.set(8,2,200);
  camera.lookAt(0,0,-100);
  camera.updateMatrixWorld();
  for (let i=0;i<300*120;i++) {
    t.step(step,p);
    if (i%2===0) t.update(camera,p);
  }
  const parked=t.cars.filter(c=>c.active && c.path===t.paths[0] && c.speed<.5);
  assert.equal(parked.length,1,'only one arrival parks at the visible end');
  assert.ok(parked[0].solid.z<16);
}

// A small bend between the north and south arms looks like a left
// turn. With three loaded approaches the old gap checks formed a cycle.
for (const hz of [20,120]) for (const first of [0,1,2]) {
  const t=make([street(1,[[-500,0],[0,0]],1),street(2,[[0,-500],[0,0]],2),street(3,[[10,500],[0,0]],3)]);
  const approaches=[t.paths[0],t.paths[2],t.paths[4]];
  const leads=approaches.map((path,i)=>{
    const r=t.flow.routes.get(path);
    const c=start(t,path,r.length-30,(i+first)%3);
    t.fleet.dress(c,'truck',0);
    c.speed=5;
    c.exitIndex=r.exits.findIndex(e=>e.path===t.paths[(2*i+3)%6]);
    assert.ok(c.exitIndex>=0);
    return c;
  });
  for (let tick=0;tick<45*hz;tick++) {
    // First give the west arm a green with both other bars red.
    t.signals=tick<8*hz ? {stopDistance:(x,z,fx,fz)=>Math.abs(fz)>.9 ? Math.max(0,-z*fz-13) : Infinity} : null;
    t.step(1/hz,bystander);
    if (tick<8*hz) assert.ok(!leads[1].merging && !leads[2].merging,'red queue claimed junction');
    for (const c of leads) for (const o of leads) if (c.slot<o.slot)
      assert.ok(separate(c.solid,o.solid) || separate(o.solid,c.solid),'truck clearance');
  }
  assert.ok(leads.every((c,i)=>c.path===t.paths[(2*i+3)%6] && c.along>50),'three approaches clear');
}

// Two well-spaced arrivals on a cut highway. An end in view parks
// one car. An end beyond draw range or behind the camera can drain.
for (const [end,heading,allowed] of [[540,0,true],[300,Math.PI,true],[300,0,false]]) {
  const t=make([street(1,[[0,600],[0,-end]],1)]);
  const p={x:9,y:0,z:0,speed:0,heading};
  camera.position.set(9,2,0);
  camera.lookAt(9,2,-Math.cos(heading));
  camera.updateMatrixWorld();
  t.update(camera,p);
  t.reset();
  const path=t.paths[0];
  start(t,path,650);
  const next=t.cars[1];
  t.spawn(next,{path,along:110,speed:19,model:'car',paint:0,exitIndex:0},p,camera);
  assert.equal(next.active,allowed,'road end at '+end+' facing '+heading);
}

// Two entrances feed the same lane. The upstream truck has committed
// to turning but its present heading still points across the highway.
{
  const t=make([street(1,[[0,-600],[0,600]],1),street(2,[[-400,0],[0,0]]),
    street(3,[[-140,-300],[0,40]],3)]);
  const [main,,upstream,,slip]=t.paths;
  const truck=start(t,upstream,388), car=start(t,slip,t.flow.routes.get(slip).length-18,1);
  t.fleet.dress(truck,'truck',0);
  truck.merging=true;
  truck.stopAt=391;
  truck.speed=3;
  car.speed=0;
  const waitAt=car.along;
  for (let i=0;i<20*120;i++) {
    t.step(step,bystander);
    if (truck.path===upstream) assert.equal(car.along,waitAt,'keep the slip clear');
    assert.ok(separate(truck.solid,car.solid) || separate(car.solid,truck.solid),'slip contact');
  }
  assert.ok(truck.path===main && car.path===main && truck.along>car.along);
}

// The landing closes after the first driver takes a gap. An approach
// using a different exit must still be able to clear.
for (const at of [17,16,14,12,10]) for (const wreck of at===17 ? [false,true] : [false]) {
  const t=make([street(1,[[-500,0],[0,0]],1),street(2,[[0,-500],[0,0]],2),street(3,[[10,500],[0,0]],3)]);
  const [west,out,north,,south]=t.paths;
  const waiting=start(t,west,483);
  waiting.speed=0;
  waiting.stopAt=485;
  const exit=t.flow.routes.get(west).exits.find(e=>e.path===t.partner.get(north));
  waiting.exitIndex=t.flow.routes.get(west).exits.indexOf(exit);
  t.step(step,bystander);
  assert.ok(waiting.merging);
  const obstruction={speed:0};
  exit.path.at(exit.at+17,1.65,obstruction);
  // A truck already past the waiting point must finish first
  // once the player clears the exit. Nothing may cross its nose.
  if (at<17) t.fleet.dress(waiting,'truck',0);
  for (let tick=0;tick<5*120 && 500-waiting.along>at;tick++) t.step(step,bystander);
  assert.ok(500-waiting.along<=at && waiting.path===west);
  if (wreck) t.crashes={move:c=>c===waiting,settled:c=>c===waiting};
  const other=start(t,south,460,1);
  other.speed=5;
  other.exitIndex=t.flow.routes.get(south).exits.findIndex(e=>e.path===out);
  t.fleet.dress(other,'truck',0);
  for (let i=0;i<45*120;i++) {
    const blocked=at===17 || i<20*120;
    t.step(step,wreck || !blocked ? bystander : obstruction);
    if (blocked) assert.equal(waiting.merging,at<17,'reserve only while inside the junction');
    assert.ok(separate(waiting.solid,other.solid) || separate(other.solid,waiting.solid), 'blocked turn '+at+' '+wreck+' '+i);
  }
  assert.equal(waiting.path===west,at===17);
  assert.ok(other.path===out && other.along>50,'clear exit beside a blocked driver');
}

// A follower can creep up to the yield point behind a wreck. It
// cannot take a turn while the first car still occupies the approach.
{
  const t=make([street(1,[[-500,0],[0,0]],1),street(2,[[0,-500],[0,0]],2),street(3,[[10,500],[0,0]],3)]);
  const wreck=start(t,t.paths[0],492);
  wreck.speed=0;
  t.crashes={move:c=>c===wreck,settled:c=>c===wreck};
  const follower=start(t,t.paths[0],450,1);
  follower.exitIndex=0;
  for (let tick=0;tick<30*120;tick++) {
    t.step(step,bystander);
    assert.ok(!follower.merging,'claim behind a wreck');
  }
  assert.ok(follower.along>480 && follower.speed<.1);
}

// A close follower reaches the landing just before the lead vehicle
// finishes the connector. It must not hold that vehicle on the curve.
for (const model of ['car','truck']) {
  const t=make([street(1,[[-500,0],[0,0]],1),street(2,[[0,0],[500,0]],2)]);
  const lead=start(t,t.paths[0],440);
  t.fleet.dress(lead,model,0);
  const player={speed:0,spec:{halfLength:3}};
  for (let tick=0;tick<30*120;tick++) {
    Object.assign(player,lead.solid,{x:lead.solid.x-lead.solid.half-player.spec.halfLength-1,speed:lead.speed});
    t.step(step,player);
  }
  assert.ok(lead.path===t.paths[2] && lead.along>50,'close follower stopped the lead '+model);
}
