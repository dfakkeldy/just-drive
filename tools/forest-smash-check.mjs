// Smash scenery in the woods: the real Vehicle, crash drive and roadside contact in a stand as dense as Mabou's thickest
// surveyed woods (0.03 trees per square metre, 8 to 20 m tall). No land is needed. TABLE=1 prints the speed table.
import assert from 'node:assert/strict';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Vehicle } from '../web/src/vehicle.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
import { GT_SPEC } from '../web/src/gameplay/gt.ts';
import { Damage } from '../web/src/damage-rules.ts';
import { CrashDrive } from '../web/src/gameplay/crash-drive.ts';
import { RoadsideDamage } from '../web/src/areas/roadside-damage.ts';
import { SmashSession } from '../web/src/gameplay/smash-session.ts';
import { invinciblePreference } from '../web/src/gameplay/drive-mode.ts';
import { BikeRide } from '../web/src/bike-ride.ts';
import { ChurchParcelState } from '../web/src/church-parcel-rules.ts';
import { HORSE_SPEC } from '../web/src/horse.ts';

const dt=1/120, KMH=3.6, DENSITY=.03;
const node=()=>new THREE.Object3D();
const random=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;

function stand({seed=7,density=DENSITY,from=-256,to=768,only}={}) {
  // Rows of 256 m tiles to the east. `only` plants a list of [x, z, height] instead.
  const next=random(seed), tiles=new Map();
  for(let x=from;x<to;x+=256) {
    const rows=only ? only.filter(t=>t[0]>=x && t[0]<x+256) :
      Array.from({length:Math.round(density*256*256)},()=>[x+next()*256,-128+next()*256,8+next()*12]);
    if(!rows.length)continue;
    const a=new Float32Array(rows.length*16), m=new THREE.Matrix4();
    rows.forEach(([tx,tz,h],i)=>m.makeScale(2,h,2).setPosition(tx,-.25,tz).toArray(a,i*16));
    const far={instanceMatrix:{array:a,needsUpdate:false},boundingSphere:null};
    tiles.set(String(x),{key:String(x),x,z:-128,batches:[{far,matrices:a}]});
  }
  return {contactTiles:tiles};
}
function world({spec=CAR_SPEC,trees=stand(),props=null,height=()=>0,smash=true,invincible=false,canopy=8}={}) {
  const terrain={seaLevel:-1000,heightAt:height,meshHeightAt:height,withContactHeight:(_,f)=>f(),withGroundContact:(_,f)=>f(),
    surfaceAt:(x,z)=>({ground:height(x,z),kind:0,roadDist:40,halfWidth:3.5,canopy,level:8,bridge:false,washboard:false})};
  const rig={root:new THREE.Group(),body:new THREE.Group(),driverEye:node(),brakeLights:[],steer:{fl:node(),fr:node()},
    wheels:{fl:node(),fr:node(),rl:node(),rr:node()}};
  const v=new Vehicle(rig,terrain,{nearest:()=>null,deckHeight:()=>null,roads:[]},-1000,spec);
  v.assist=0;
  assert.ok(v.place(0,0,Math.PI/2));
  const drive=new CrashDrive(v,new THREE.Scene(),true,false,false,height);
  drive.invincible=invincible;
  const roadside=drive.roadside=new RoadsideDamage(terrain,trees,props,null,null,drive);
  if(smash)v.crashDrive=drive;
  const go=kmh=>{const s=kmh/KMH;v.vx=s*Math.sin(v.heading);v.vz=-s*Math.cos(v.heading);v.speed=s;};
  const run=(seconds,input={},each)=>{
    for(let i=0;i<Math.round(seconds/dt);i++){
      const idle=drive.wrecked && smash;
      v.update(dt,{steer:0,handbrake:false,...input,throttle:idle?0:input.throttle??1},()=>v.crashDrive?.step(dt));
      each?.(i*dt);
    }
  };
  return {v,drive,roadside,terrain,trees,go,run};
}
if(process.env.TABLE) {
  for(const [name,spec] of [['car',CAR_SPEC],['pickup',TRUCK_SPEC],['GT',GT_SPEC]])for(const entry of [0,20,40,60,100])for(const invincible of [false,true]) {
    if(invincible && (name!=='car' || entry!==40))continue;
    const all=[];
    for(let seed=1;seed<9;seed++) {
      const w=world({spec,invincible,trees:stand({seed:seed*99,to:1792})});w.go(entry);
      let low=Infinity;const at=[];
      w.run(60,{},t=>{if(t>5)low=Math.min(low,w.v.speed*KMH);if(Math.abs(t%10)<dt/2)at.push(Math.round(w.v.x));});
      all.push([w.v.x/60*KMH,w.v.speed*KMH,low,w.drive.smashed,w.drive.damage*100]);
    }
    const mean=i=>(all.reduce((s,r)=>s+r[i],0)/all.length).toFixed(1);
    console.log(`${name} in at ${entry}${invincible?' invincible':''}: mean ${mean(0)} km/h over 60 s, end ${mean(1)}, lowest ${Math.min(...all.map(r=>r[2])).toFixed(1)}, trees ${mean(3)}, damage ${mean(4)}%`);
  }
  for(const grade of [.1,.2,.3,.45,-.2,-.4]) {
    const w=world({height:x=>x*grade,trees:stand({to:1792})});w.go(40);w.run(20);
    console.log(`grade ${grade}: ${(w.v.x/20*KMH).toFixed(1)} km/h over 20 s, end ${(w.v.speed*KMH).toFixed(1)}, trees ${w.drive.smashed}`);
  }
  process.exit(0);
}

const near=(a,b,slack,what)=>assert.ok(Math.abs(a-b)<=slack,`${what}: ${a} against ${b}`);
const nose=CAR_SPEC.envelope.circles.at(-1)+CAR_SPEC.envelope.radius;

// Invincible OFF: an ordinary entry speed is enough, and the car keeps going.
for(const entry of [0,20,45]) {
  const w=world();w.go(entry);
  let low=Infinity;
  w.run(30,{},t=>{if(t>5)low=Math.min(low,w.v.speed*KMH);});
  const mean=w.v.x/30*KMH;
  assert.ok(mean>33 && mean<62,`in at ${entry}: a brisk pace, never road speed (${mean.toFixed(1)} km/h)`);
  assert.ok(low>12,`in at ${entry}: no stall between trunks (${low.toFixed(1)} km/h)`);
  assert.ok(w.drive.smashed>=12,`in at ${entry}: trunks fall one after another (${w.drive.smashed})`);
  assert.ok(w.drive.damage>.03 && w.drive.damage<.4,`in at ${entry}: real wear, far from a wreck (${w.drive.damage})`);
}
// Smash scenery off: the owner's 5 km/h crawl, through the same stand, to the last digit.
{
  const off=world({smash:false}),bare=world({smash:false,trees:stand({density:0})});
  for(const w of [off,bare]){w.go(45);w.run(20);}
  near(off.v.speed*KMH,5,.01,'the crawl stays');
  assert.ok(off.v.x===bare.v.x && off.drive.smashed===0 && off.drive.damage===0);
}
// One 14 m trunk at 50 km/h has weight. It falls ahead and to its own side, with the same loss when Invincible.
const loss={};
for(const invincible of [false,true]) {
  const trees=stand({only:[[20,.7,14]]}),w=world({trees,invincible,canopy:0});
  const a=trees.contactTiles.get('0').batches[0].matrices,before=a.slice();
  w.go(50);
  let last=w.v.speed;loss[invincible]=0;
  w.run(2.5,{},()=>{loss[invincible]=Math.max(loss[invincible],last-w.v.speed);last=w.v.speed;});
  w.drive.draw(true);
  assert.equal(w.drive.smashed,1);
  assert.ok(loss[invincible]*KMH>3 && loss[invincible]*KMH<8,`a visible bite: ${(loss[invincible]*KMH).toFixed(1)} km/h`);
  assert.ok(a[5]<2 && a[4]>5 && a[6]>1,'the crown lies forward and to the side that was hit');
  assert.equal(w.drive.damage>0,!invincible);
  assert.ok(w.v.x>30,'through and past it');
  // Its tile is dropped far away and planted again on the way back: the trunk is still down.
  a.set(before);trees.onPlant(trees.contactTiles.get('0'));
  assert.ok(a[5]<2,'a reloaded tile keeps the fallen trunk');
  // Away and back over the fallen trunk, then a reset stands it up again, solid.
  w.v.place(0,0,Math.PI/2);w.go(50);w.run(2);
  assert.equal(w.drive.smashed,1,'a fallen trunk is not hit twice');
  w.drive.reset();
  assert.deepEqual(a,before);
  w.v.place(0,0,Math.PI/2);w.go(50);w.run(2);
  assert.equal(w.drive.smashed,1,'reset puts the trunk back in the way');
}
near(loss[true],loss[false],.001,'Invincible changes the damage, never the blow');
// Nose against a trunk from rest: it holds, then gives way to the engine. A car that only rolls up to it stops.
{
  const at=()=>world({trees:stand({only:[[nose+.05,0,14]]})});
  const shield=world({invincible:true,trees:stand({only:[[nose+.05,0,14]]})});
  shield.run(3);
  assert.ok(shield.drive.smashed===1 && shield.drive.damage===0 && shield.v.x>.2,'Invincible can push a trunk from rest');
  const push=at();
  push.run(.6);assert.equal(push.drive.smashed,0,'a 14 m tree does not fall at a touch');
  assert.ok(push.v.x<.2,'it holds the car');
  push.run(2.4);assert.equal(push.drive.smashed,1,'leaning on it brings it down');
  assert.equal(push.drive.damage,0,'a slow push bends nothing');
  push.run(3);assert.ok(push.v.speed*KMH>12,'and the car drives on');
  const roll=at();roll.go(4);roll.run(4,{throttle:0});
  assert.ok(roll.drive.smashed===0 && roll.v.speed<.1 && roll.v.x<.2,'no throttle, no felling');
  const back=at();back.v.place(2*nose+.1,0,Math.PI/2);back.run(4,{throttle:-1});
  assert.equal(back.drive.smashed,1,'reverse works as well');
}
// Other roadside things keep the hit they always needed. Woods are not a pass through them.
{
  const pole={poleSites:[{x:nose+1,z:0}],sites:[],tip(){}};
  const slow=world({trees:null,props:pole});slow.go(15);slow.run(3);
  assert.ok(slow.drive.smashed===0 && slow.v.x<1.1,'a pole still stops a slow car, however long it pushes');
  const fast=world({trees:null,props:pole});fast.go(40);fast.run(1);
  assert.equal(fast.drive.smashed,1);
}
// Steering, brakes, the pedal and the lie of the land all still matter.
{
  const turn=world();turn.go(40);turn.run(4,{steer:.6});
  assert.ok(turn.v.heading-Math.PI/2>1 && turn.v.speed*KMH>15,'the car turns in the woods');
  const brake=world();brake.go(50);brake.run(4,{throttle:0,handbrake:true});
  const lift=world();lift.go(50);lift.run(9,{throttle:0});
  assert.ok(brake.v.speed===0 && lift.v.speed===0 && lift.v.x>brake.v.x*1.3,'brake hard or roll to a stop');
  const pace=[-.2,0,.2,.45].map(g=>{const w=world({height:x=>g*x});w.go(40);w.run(20);return w.v.x;});
  assert.ok(pace.every((x,i)=>!i || x<pace[i-1]*.9),'every steeper bank is slower: '+pace.map(Math.round));
  assert.ok(pace[3]>25,'even a 45% bank can be climbed');
}
// Invincible over a long run: no damage, no bill, the same falling forest. Off again: ordinary wear at once.
{
  const bill=new Damage(),w=world({invincible:true,trees:stand({to:1792})});
  w.v.damage=bill;w.v.damageActive=true;bill.spared=()=>!!w.v.crashDrive?.invincible;
  w.go(70);w.run(60);
  assert.ok(w.drive.smashed>35 && w.drive.damage===0 && bill.total===0,'sixty seconds of trunks, not a scratch');
  bill.hit('landing',9);bill.hit('impact',20);bill.drive(.1,5,'grass',1);
  assert.equal(bill.total,0);
  w.drive.invincible=false;
  bill.drive(1,5,'grass',1);
  assert.equal(bill.total,0,'a ditch entered while Invincible is not charged later');
  w.run(8);
  const worn=w.drive.damage,owed=bill.total,count=w.drive.smashed;
  assert.ok(worn>0 && owed>0,'ordinary damage and repairs are back');
  w.drive.invincible=true;w.run(8);
  assert.ok(w.drive.damage===worn && bill.total===owed && w.drive.smashed>count,'switching on repairs nothing');
  for(let i=0;i<30;i++)w.drive.hit({x:w.v.x+2,z:w.v.z,nx:-1,nz:0,depth:0,along:0},30,false);
  w.drive.yardImpact(w.v.x+2,w.v.z,20);
  assert.equal(w.drive.damage,worn,'walls, traffic and yards go through the same gate');
  w.drive.invincible=false;
  for(let i=0;i<30;i++)w.drive.hit({x:w.v.x+2,z:w.v.z,nx:-1,nz:0,depth:0,along:0},30,false);
  assert.ok(w.drive.wrecked);
  w.drive.invincible=true;assert.ok(w.drive.wrecked,'Invincible never mends a wreck');
  w.drive.reset();assert.ok(w.drive.damage===0 && w.drive.invincible,'reset repairs, and keeps the choice');
}
// The choice starts off. It includes Smash scenery, and stands aside for rooms and the timed sprint.
{
  const q=s=>new URLSearchParams(s),saved=v=>()=>({getItem:()=>v});
  assert.equal(invinciblePreference(q(''),saved(null)),false);
  assert.equal(invinciblePreference(q(''),saved('1')),true);
  assert.equal(invinciblePreference(q('invincible=0'),saved('1')),false);
  assert.equal(invinciblePreference(q('invincible=1'),saved(null)),true);
  assert.equal(invinciblePreference(q(''),()=>{throw Error('storage denied');}),false);
  for(const [query,room,ranked,want] of [['smash=1&invincible=1',false,false,true],['smash=1',false,false,false],
    ['smash=0&invincible=1',false,false,true],['smash=0&invincible=1',false,true,false],['smash=1&invincible=1',true,false,false],['smash=1&invincible=1',false,true,false]]) {
    const w=world({smash:false}),session=new SmashSession(w.drive,w.v,null,q(query),undefined,false,room,ranked);
    assert.equal(!!w.v.crashDrive?.invincible,want,query+(room?' in a room':'')+(ranked?' in the sprint':''));
    if(!want)continue;
    session.sync(true);assert.ok(!w.v.crashDrive && !w.drive.invincible,'a room takes it away');
    session.sync(false);assert.ok(w.v.crashDrive.invincible,'and gives it back');
    const next=world({smash:false}).v;session.replace(next);
    assert.ok(next.crashDrive.invincible && !w.v.crashDrive,'another ride keeps the choice');
  }
}
// A horse is not a bulldozer. A full-grown trunk stops it, as before.
{
  const w=world({spec:HORSE_SPEC,trees:stand({only:[[5,0,20]]})});w.run(8);
  assert.ok(w.drive.smashed===0 && w.v.x<5);
}
// A parcel run keeps its best time after a brush with the trees, and loses it to a real short cut or to Invincible.
{
  const run=(...steps)=>{const s=new ChurchParcelState([624271,5103301]);s.watchSmash(9,true,true);s.start();for(const a of steps)s.watchSmash(...a);return s.recordable;};
  assert.ok(run([1,false,true],[60,false,false],[1.5,false,true]));
  assert.ok(!run([1.8,false,true],[5,false,false],[1.8,false,true]),'short cuts add up');
  assert.ok(!run([.01,true,false]));
}
// A dirt bike rider stays on through a hard hit.
for(const invincible of [false,true]) {
  let falls=0;
  BikeRide.prototype.onSolidImpact.call({damageActive:false,crashTime:0,crashDrive:{invincible},crash(){falls++;}},12);
  assert.equal(falls,invincible?0:1);
}
console.log('PASS forest ploughing, slow pushes, hills, other obstacles, reset, Invincible, repairs, rooms and the sprint');
