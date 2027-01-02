import assert from 'node:assert/strict';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Guardrails } from '../web/src/guardrails.ts';
import { BuildingSolids } from '../web/src/building-solids.ts';
import { breakWall } from '../web/src/areas/wall-cuts.ts';
import { WallOpening } from '../web/src/areas/wall-opening.ts';
import { CrashSites } from '../web/src/areas/crash-sites.ts';
import { RailBreaks } from '../web/src/areas/rail-breaks.ts';
import { CrashDrive } from '../web/src/gameplay/crash-drive.ts';
import { SmashSession } from '../web/src/gameplay/smash-session.ts';
import { bindSmashPenalties } from '../web/src/mail/smash-penalties.ts';
import { Props } from '../web/src/props.ts';
import { StreetLanterns } from '../web/src/street-lanterns.ts';
import { ParkedVehicles, pushOut } from '../web/src/parked.ts';
import { CrushCage, collide, breach } from '../web/src/gameplay/impact.ts';
import { contact, cutWall, walls } from '../web/src/gameplay/contact.ts';
import { verdict, freshCareer, nextCareer } from '../web/src/shift-rules.ts';
import { Complaints, dismissed } from '../web/src/complaints.ts';
import { Shift } from '../web/src/shift.ts';
import { allowsCrashDrive, smashPreference } from '../web/src/gameplay/drive-mode.ts';
import { AREAS } from '../web/src/area.ts';
import { GT_SPEC } from '../web/src/gameplay/gt.ts';
import { isDroneVehicle, isRacingCar, readVehicle } from '../web/src/garage.ts';
import { vehicleChoice } from '../web/src/vehicle-choice.ts';
import { bullPaintParams } from '../web/src/bull-paint-rules.ts';
import { canCarryBullOnRoof, cattleRoof } from '../web/src/cattle-rules.ts';
import { bindShiftWear } from '../web/src/mail/vehicle-wear.ts';
import { Damage } from '../web/src/damage-rules.ts';

for (const {id} of AREAS) {
  const q = new URLSearchParams({ area:id, crash:'1' });
  assert.ok(allowsCrashDrive(q,true,false,false));
  for(const flags of [[false,false,false],[true,true,false],[true,false,true]])
    assert.equal(allowsCrashDrive(q,...flags),false);
  for(const key of ['room','mp','trip','trailer','demo','daily']){
    q.set(key,'1');
    assert.equal(allowsCrashDrive(q,true,false,false),false);
    q.delete(key);
  }
  q.set('mp','0'); assert.ok(allowsCrashDrive(q,true,false,false));
}
// The racing car is a ride of its own on every modern map, by link or by the saved choice. It drives as the car.
{
  const saved=ride=>()=>({getItem:()=>ride}), q=text=>new URLSearchParams(text);
  for (const {id} of AREAS) {
    for (const [text,ride] of [['vehicle=gt',null],['vehicle=gt','bike'],['vehicle=gt','drone'],['','gt']]) {
      const params=q('area='+id+'&'+text);
      assert.ok(isRacingCar(params,true,saved(ride)),`${id} ${text} saved ${ride}`);
      assert.equal(readVehicle(params,true,saved(ride)).id,'car');
      assert.equal(isDroneVehicle(params,true,saved(ride)),false);
      assert.equal(isRacingCar(params,false,saved(ride)),false,'mail play keeps the mail car');
      assert.equal(readVehicle(params,false,saved(ride)).id,'car');
    }
    for (const text of ['vehicle=car','vehicle=bike','vehicle=drone','car=sxs'])
      assert.equal(isRacingCar(q('area='+id+'&'+text),true,saved('gt')),false,text+' wins over the saved racing car');
    assert.equal(isRacingCar(q('area='+id),true,saved(null)),false,'the ordinary car stays the default');
  }
  assert.ok(isRacingCar(q('vehicle=unknown'),true,saved('gt')) && isRacingCar(q('car=code'),true,saved('gt')),'a car body choice is not a ride');
  assert.equal(isRacingCar(q('era=1884&vehicle=gt'),true,saved('gt')),false);
  assert.equal(readVehicle(q('era=1884'),true,saved('gt')).id,'horse','1884 keeps its horse');
  assert.equal(isRacingCar(q('vehicle=gt'),true,()=>{throw Error('blocked');}),true);
  assert.equal(isRacingCar(q(''),true,()=>{throw Error('blocked');}),false);
  const paint=bullPaintParams(q('trip=paint-bull&vehicle=gt'));
  assert.ok(paint.get('trip')==='paint-bull' && paint.get('vehicle')==='gt','the painting trip keeps the racing car');
  // Another ride leaves Crash Drive and the Highway 19 race. Without a ride in the address, that needs a new address too.
  const names=['location','localStorage','sessionStorage'], real=names.map(n=>Object.getOwnPropertyDescriptor(globalThis,n));
  const kept=new Map(), store={getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,String(v)),removeItem:k=>kept.delete(k)};
  try {
    for (const [kind,next,search,want] of [
      ['gt','car','?mode=explore&crash=1','mode=explore&vehicle=car'],
      ['gt','bike','?mode=explore&crash=1&area=judique','mode=explore&area=judique&vehicle=bike'],
      ['gt','car','?mode=explore&astra=highway19&vehicle=car&race=1','mode=explore&astra=highway19&vehicle=car'],
      ['car','gt','?mode=explore&vehicle=car','mode=explore&vehicle=gt'],
      ['car','gt','?mode=explore','reload'],
      ['gt','gt','?mode=explore&crash=1','?mode=explore&crash=1'],
    ]) {
      kept.clear();
      const place={hostname:'localhost',pathname:'/',search,reload(){this.search='reload';}};
      for (const [i,value] of [place,store,store].entries()) Object.defineProperty(globalThis,names[i],{value,configurable:true,writable:true});
      vehicleChoice(kind,{x:0,z:0,y:0,heading:0}).choose(next);
      assert.equal(place.search,want,`${kind} to ${next} from ${search}`);
      assert.equal(store.getItem('mmm.vehicle'),kind===next?null:next);
    }
  } finally { names.forEach((n,i)=>real[i]?Object.defineProperty(globalThis,n,real[i]):delete globalThis[n]); }
  assert.ok(canCarryBullOnRoof('gt') && Math.abs(cattleRoof('gt').y-GT_SPEC.height)<.02,'the bull stands on the low roof');
  assert.ok(cattleRoof('car').y>cattleRoof('gt').y && cattleRoof('truck').y>cattleRoof('car').y);
}
const a={vx:-27,vz:6}, b={vx:7,vz:-5};
const energy=()=>a.vx**2+a.vz**2+1.12*(b.vx**2+b.vz**2);
const before=energy(), momentum=a.vx+1.12*b.vx;
assert.equal(collide(a,b,1,0),34);
assert.ok(energy()<before && Math.abs(a.vx+1.12*b.vx-momentum)<1e-9);
assert.equal(a.vz,6); assert.equal(b.vz,-5);
assert.equal(collide(a,b,1,0),0,'separating cars receive no second impulse');
const slide={vx:-7,vz:43};
assert.equal(breach(slide,1,0),0,'a glancing blow is not a breach');
slide.vx=-32;assert.equal(breach(slide,1,0),32);
assert.ok(slide.vx<0 && Math.abs(slide.vx**2-(32*32-120))<1e-9 && slide.vz===43);
const cage=new CrushCage();
cage.hit(0,-2,0,1,2.8);
assert.equal(cage.damage,0);
cage.hit(.9,-2.1,0,1,23);
for(let i=0;i<120;i++)cage.step(1/120);
assert.ok(cage.nodes[4].dz>.25 && cage.nodes[4].dz>cage.nodes[0].dz*2);
assert.ok(Math.abs(cage.nodes.at(-1).dz)<.01,'an impact at the nose leaves the tail intact');
assert.equal(cage.step(1/120),false,'dormant after settling');
for(let i=0;i<40;i++){ cage.hit(.9,-2.1,0,1,100); for(let j=0;j<120;j++)cage.step(1/120); }
assert.equal(cage.damage,1,'a wreck reaches 100%');
assert.ok(cage.nodes.every(p=>Math.hypot(p.dx,p.dz)<1.20),'geometry remains bounded even after a repeated hit');
const corners=new CrushCage();
corners.hit(.84,-2,0,1,22);
const first=corners.damage;
corners.hit(-.84,2,0,-1,22);
assert.ok(corners.damage>first && corners.damage<1,'the other corner still takes damage');
const after=cage.nodes.at(-1).rz;
cage.hit(.9,2,0,-1,22);
assert.ok(cage.nodes.at(-1).rz<after && cage.damage===1,'even at 100%, fresh sheet metal can bend');
const flag=s=>new URLSearchParams(s);
assert.equal(smashPreference(flag(''),()=>({getItem:()=>null})),true);
assert.equal(smashPreference(flag(''),()=>({getItem:()=>'0'})),false);
assert.equal(smashPreference(flag('smash=0')),false);
assert.equal(smashPreference(flag('smash=1'),()=>({getItem:()=>'0'})),true);
assert.equal(smashPreference(flag(''),()=>{throw Error('storage denied');}),true);
const calls=new Complaints(), day={ended:false,complaints:calls,customer:()=> 'A neighbour',elapsed:5};
for(let i=0;i<2;i++)Shift.prototype.buildingBroken.call(day,17,10,22);
assert.equal(calls.all.length,1,'entrance and exit count once');
assert.equal(dismissed(calls.all[0],[]),false);
const outcome=verdict(calls.all);
assert.equal(outcome,'suspension');
const next=nextCareer(freshCareer(),outcome);
assert.ok(next.day===3 && next.suspended && next.double);
assert.equal(verdict([{kind:'propertyDamage'}]),'warning','an ordinary yard incident keeps its old rule');
for(const heading of [0,1.5,Math.PI,-.7]){
  const home={x:10,z:-5,half:7,halfWidth:5,heading};
  for(const wall of walls(home)){
    const car={x:wall.x,z:wall.z,spec:GT_SPEC,heading:wall.heading+Math.PI/2};
    assert.ok(contact(car,wall));
    const sides=cutWall(wall,0,1.9);
    assert.equal(sides.length,2);
    assert.ok(sides.every(s=>!contact(car,s)),'the opening admits a car');
    car.x+=3*Math.sin(wall.heading);car.z-=3*Math.cos(wall.heading);
    assert.ok(sides.some(s=>contact(car,s)),'the neighbouring boards remain solid');
  }
}
const shift=new Damage(), vehicle={};
bindShiftWear(vehicle,shift,false,true);
assert.equal(vehicle.damage,shift);assert.ok(vehicle.desktopPull);
shift.hit('impact',12);assert.ok(shift.total>0);
bindShiftWear(vehicle,shift,true,false);assert.equal(shift.total,0);assert.equal(vehicle.damage,null);
const sameOwner = new Complaints();
sameOwner.add({kind:'propertyDamage',target:17,seen:true,at:1});
Shift.prototype.buildingBroken.call({...day,complaints:sameOwner},17,10,22);
assert.equal(sameOwner.all.length,1,'driving through the same fence and wall is one call');
assert.ok(sameOwner.all[0].seen && sameOwner.all[0].at===1 && verdict(sameOwner.all)==='suspension');
const stops={...day,complaints:new Complaints(),destroyedStops:new Set()};
for(let i=0;i<2;i++)Shift.prototype.stopDestroyed.call(stops,3,10,22);
assert.equal(stops.complaints.all.length,1);
assert.equal(verdict(stops.complaints.all),'suspension');
assert.equal(verdict([{kind:'boxDown'}]),'warning','ordinary box incidents keep the old penalty');
assert.ok(!dismissed(stops.complaints.all[0],[{at:0,facts:[{kind:'preExisting',target:3}]}]));
const weak={vx:-9,vz:0};
assert.equal(breach(weak,1,0),0);
assert.equal(breach(weak,1,0,true),9,'the broken frame gives way sooner on the way out');

const scene=new THREE.Scene(), player={spec:GT_SPEC,car:{body:new THREE.Group()},onSolidImpact(){}};
const drive=player.crashDrive=new CrashDrive(player,scene,true,false,false,()=>0);
const nose=Math.max(...GT_SPEC.envelope.circles)+GT_SPEC.envelope.radius;
const effects=['Crash debris','Engine steam'].map(name=>scene.getObjectByName(name));
assert.ok(effects.every(m=>!m.visible),'idle effects stay out of the renderer');
for (let type=0;type<6;type++) {
  const lot=new ParkedVehicles([{x:0,z:0,heading:0,type,colour:0xd9d9d4}],()=>0);
  assert.ok(lot.seat());
  const parked=lot.solids[0],batch=lot.group.children.find(g=>g.count>0);
  const saved=batch.instanceMatrix.array.slice();
  const aim=speed=>Object.assign(player,{x:.11,y:0,z:parked.half+nose-.08,heading:0,vx:0,vz:-speed,speed});
  const moved=[];
  drive.onDestruction=e=>moved.push(e);
  aim(2);pushOut(player,[parked]);assert.equal(drive.smashed,0);
  aim(27);pushOut({...player},[parked]);assert.equal(drive.smashed,0,'a placement probe cannot smash things');
  pushOut(player,[parked]);
  for(let i=0;i<40;i++)drive.step(1/120);
  drive.draw(true);
  const loose=scene.getObjectByName('Struck parked vehicle');
  assert.ok(loose && loose.position.z<-.3 && loose.geometry!==batch.geometry && drive.smashed===1,'parked type '+type);
  assert.notDeepEqual(batch.instanceMatrix.array,saved,'no duplicate car at the old spot');
  player.x+=400;drive.step(1/120);
  assert.equal(scene.getObjectByName('Struck parked vehicle'),undefined);
  aim(27);pushOut(player,[parked]);
  assert.deepEqual(moved.map(e=>e.type),['parked']);
  assert.equal(player.speed,27);
  const probe={...player,crashDrive:undefined};
  pushOut(probe,[parked]);assert.equal(probe.speed,27);
  assert.notDeepEqual(batch.instanceMatrix.array,saved);
  drive.onDestruction=undefined;
  drive.reset();
  pushOut(probe,[parked]);assert.ok(Math.abs(probe.speed)<.001);
  assert.ok(effects.every(m=>!m.visible),'repair hides crash effects');
  assert.deepEqual(batch.instanceMatrix.array,saved);
  assert.equal(scene.getObjectByName('Struck parked vehicle'),undefined);
}
// Every model keeps spinning after its old slot returns to the pool.
for(const low of [false,true])for(const reducedMotion of [false,true]){
  const scene=new THREE.Scene(),events=[];
  const v={...player,car:{body:new THREE.Group()},reducedMotion};
  const d=v.crashDrive=new CrashDrive(v,scene,low,false,false,(x,z,ref)=>ref===undefined?0:3-z*.04);
  v.onSolidImpact=speed=>d.noteImpact(speed);
  d.invincible=true;
  d.onDestruction=e=>events.push(e);
  const effects=d.effects, base=scene.children.length;
  const traffic={solid:{x:0,z:0,heading:0},mesh:new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial())};
  for(const [model,half,halfWidth] of [['car',2.25,.9],['pickup',2.85,1],['truck',4,1.16]]){
    for(const [angle,x,speed] of [[0,0,0],[0,.3,9],[.21,-.6,4],[Math.PI,0,21]]) {
      Object.assign(traffic,{model,speed,y:3,active:true});
      Object.assign(traffic.solid,{x:0,half,halfWidth,heading:angle});
      traffic.mesh.visible=true;
      Object.assign(v,{x,y:3,z:half+nose-.15,heading:0,vx:0,vz:-200/3.6,speed:200/3.6});
      const before=events.length;
      d.resolve(v,traffic);d.resolve(v,traffic);
      assert.ok(!traffic.active && !traffic.mesh.visible && v.speed>50 && !d.damage,model+' '+angle);
      assert.equal(events.length,before+1);
      assert.equal(effects.spins.length,1);
      const node=effects.spins[0].car.node, yaw=node.rotation.y;
      assert.ok(node.parent===scene && node.position.y>=3);
      d.recycle(traffic);traffic.active=traffic.mesh.visible=true;traffic.solid.x=300;
      for(let i=0;i<72;i++){
        d.step(1/120);
        if(i%12===0)d.draw(true);
        if(i===36){
          assert.ok(node.parent && !effects.mesh.count && Math.abs(node.rotation.y-yaw)>(reducedMotion ? .5 : 2));
          assert.ok(Math.abs(node.rotation.z)>0 && node.position.y>2.5);
        }
      }
      d.draw(true);
      assert.ok(!node.parent && !effects.spins.length && effects.bursts.length===1 && effects.mesh.visible);
      const b=effects.bursts[0];
      assert.ok(Math.abs(b.x*Math.cos(angle)+b.z*Math.sin(angle))>=10.99);
      assert.ok(traffic.active && traffic.solid.x===300 && !d.damage && !d.damagedTraffic);
      d.reset();assert.ok(!effects.mesh.visible && scene.children.length===base);
    }
  }
  const bike=new THREE.Group(),slope=(x,z)=>3-z*.5;
  bike.position.y=3.35;
  const hill=new CrashDrive(v,new THREE.Scene(),low,false,false,slope);
  hill.invincible=true;
  Object.assign(v,{x:0,y:3,z:2+nose-.1,heading:0,vx:0,vz:-55,speed:55});
  const rider={x:0,y:3,z:0,vx:0,vz:0,heading:0,spec:{halfLength:2,halfWidth:.5,height:1.5}};
  assert.ok(hill.strikeDriver(rider,bike,()=>{}));
  for(let i=0;i<70;i++){
    hill.effects.step(1/120);
    assert.ok(Math.abs(bike.position.y-slope(0,bike.position.z)-.35)<1e-6);
  }
  assert.equal(hill.effects.bursts.length,1);
  for(let i=0;i<300;i++)d.destroyedAt('hydrant',{x:i,z:0},23);
  d.draw(true);
  assert.equal(effects.mesh.count,(low?6:14)*(reducedMotion?10:low?20:40));
  d.step(.9);d.draw(true);
  assert.ok(effects.mesh.count>0,'water outlasts the fire');
  d.step(.7);d.draw(true);
  assert.equal(effects.mesh.count,0);
  const lot=new ParkedVehicles([{x:0,z:0,heading:0,type:1,colour:0x778899}],()=>0);
  lot.seat();
  const solid=lot.solids[0];
  Object.assign(v,{x:0,y:0,z:solid.half+nose-.08,heading:0,vx:0,vz:-25,speed:25});
  d.invincible=false;pushOut(v,[solid]);
  const old=d.damage;
  assert.ok(old>0 && d.parked.count===1);
  d.invincible=true;
  v.z=solid.half+nose-.08;v.vz=-50;v.speed=50;
  d.step(1/120);
  assert.ok(!d.parked.count && effects.spins.length===1 && d.damage===old);
  d.reset();assert.ok(!lot.displaced.size && scene.children.length===base && !effects.spins.length);
}
// Fire burns on the ride only while Invincible is on.
for(const low of [false,true])for(const reducedMotion of [false,true]){
  const scene=new THREE.Scene(), root=new THREE.Group(), body=new THREE.Group();
  const shell=new THREE.Mesh(new THREE.BoxGeometry(1.8,1.2,4.4,4,4,12));
  shell.position.y=.7;body.add(shell);root.add(body);scene.add(root);
  const v={...player,car:{root,body},reducedMotion,x:40,y:5,z:-20,heading:1,vx:0,vz:0,speed:0};
  root.position.set(v.x,v.y,v.z);root.rotation.y=-v.heading;
  const d=new CrashDrive(v,scene,low,false,false,()=>5), fire=scene.getObjectByName('Invincible flames');
  const run=()=>{for(let i=0;i<60;i++)d.step(1/120);d.draw(true);};
  run();assert.ok(!fire.visible && !fire.count,'no fire without Invincible');
  d.invincible=true;run();
  const full=fire.count;
  assert.ok(fire.visible && full>10 && full<=fire.instanceMatrix.count);
  assert.ok(new THREE.Vector3().setFromMatrixPosition(fire.matrixWorld).distanceTo(root.position)<1e-6,'the fire follows the ride');
  const m=new THREE.Matrix4(), at=new THREE.Vector3();
  for(let i=0;i<full;i++){
    fire.getMatrixAt(i,m);at.setFromMatrixPosition(m);
    assert.ok(Math.abs(at.x)<2 && Math.abs(at.z)<3 && at.y>0 && at.y<4,'the fire stays on the body');
  }
  // Seen from the seat, only a few flames remain, in the same frame.
  const seat=new THREE.Vector3(0,1.1,0).applyMatrix4(root.matrixWorld), chase=new THREE.Vector3(0,3,8).applyMatrix4(root.matrixWorld);
  d.draw(true,seat);
  assert.ok(fire.count>0 && fire.count<full);
  d.draw(true,chase);
  assert.equal(fire.count,full);
  d.draw(false,chase,true);assert.ok(fire.visible,'a pause or a drone flight hides the card and keeps the fire');
  d.draw(false,null);assert.ok(!fire.visible,'a replay hides the fire');
  // On its roof, the fire still climbs.
  root.rotation.z=Math.PI;d.draw(true,chase);
  let high=-Infinity;
  for(let i=0;i<full;i++){fire.getMatrixAt(i,m);high=Math.max(high,at.setFromMatrixPosition(m).applyMatrix4(fire.matrixWorld).y);}
  assert.ok(high>v.y,'fire climbs from a rolled car');
  root.rotation.z=0;
  d.draw(true);assert.ok(fire.visible);
  d.invincible=false;d.draw(true);assert.ok(!fire.visible);
  d.invincible=true;run();d.reset();assert.ok(!fire.visible);
  d.draw(false,chase,true);assert.ok(fire.visible,'fire switched on while paused shows at once');
  run();assert.ok(fire.visible,'the fire comes back after a reset');
  d.replaceVehicle({...v,spec:{...GT_SPEC,locomotion:'horse'}});run();
  assert.ok(!fire.visible,'a horse does not burn');
}
const road={id:1,name:'road',kind:2,halfWidth:3,bridge:false,pts:[[0,0],[400,0]]};
const cliff=(x,z)=>100-Math.max(0,z-4)*.8;
const land={dataRevision:1,cartRoads:false,low:false,exag:1,seaLevel:0,
  surfaceAt:(x,z)=>({ground:cliff(x,z),level:8}),heightAt:cliff};
const rails=new Guardrails({roads:[road],nearest:()=>null},land);
rails.breaks=drive.rails=new RailBreaks(drive);
const camera=new THREE.Vector3(100,100,0);
function populate() { for(let i=0;i<1000;i++){rails.update(camera);if(!rails.audit.pending)break;} }
populate();
const beam=rails.chunks.flatMap(c=>c.solids).find(s=>s.z>0 && s.x>100);
assert.ok(beam);
const chunk=rails.chunks.find(c=>c.solids.includes(beam));
const originalRail=chunk.mesh.geometry.attributes.position.array.slice();
const aimAtRail=(across,along=0)=>{
  Object.assign(player,{x:beam.x,y:100,z:beam.z-beam.halfWidth-nose+.06,heading:Math.PI,vx:along,vz:across,speed:across});
  rails.block(player);
};
aimAtRail(5,35);
assert.ok(player.vx>34 && player.vz<.1 && drive.smashed===0,'a graze slides along the beam');
aimAtRail(26);
assert.ok(player.vz>18 && drive.damage>0 && drive.smashed===1,'a square hit folds the rail');
assert.notDeepEqual(chunk.mesh.geometry.attributes.position.array,originalRail);
aimAtRail(5);assert.equal(player.vz,5);
land.low=true;land.dataRevision++;populate();
aimAtRail(5);assert.equal(player.vz,5,'a detail rebuild keeps the crossing open');
drive.reset();aimAtRail(5);assert.ok(player.vz<.1,'reset reinstates the steel');
land.low=false;land.dataRevision++;populate();
assert.deepEqual(chunk.mesh.geometry.attributes.position.array,originalRail);
// A vehicle keeps its collision rules when it joins and leaves a room. Use
// the same session adapter and post callbacks as the real game, with no network.
const flat={heightAt:()=>0,surfaceAt:()=>({level:8,roadDist:20,halfWidth:3})};
const mailbox={x:0,y:0,heading:0,style:0,tilt:0,group:null,parcelBox:false};
for(const [preference,room,started] of [[false,false,true],[true,true,true],[true,false,false],[true,false,true]]){
  const props=new Props({crs:'EPSG:2961',mailboxes:[mailbox],communityBoxes:[],poles:[]},[0,0],flat);
  const driver={...player, crashDrive:undefined, car:{body:new THREE.Group()}};
  const layer=new CrashDrive(driver,new THREE.Scene(),true,false);
  const traffic={};
  const session=new SmashSession(layer,driver,traffic,flag('smash='+Number(preference)),undefined,false,room);
  const expected=preference && !room;
  assert.equal(!!driver.crashDrive,expected);assert.equal(driver.crashDrive,traffic.crashes);
  const shift={...day,complaints:new Complaints(),destroyedStops:new Set(),stopDestroyed:Shift.prototype.stopDestroyed};
  props.onKnock=target=>shift.complaints.add({kind:'boxDown',target});
  driver.damageActive=started;
  bindSmashPenalties(shift,layer,()=>driver,props,{},undefined);
  let bumps=0;props.onBump=()=>bumps++;
  props.hitCar(0,0,0,19,0,0,0,GT_SPEC);
  assert.equal(bumps,1,'ordinary mailbox scoring still runs');
  assert.ok(props.mail[0].motion.down);
  assert.equal(props.mail[0].motion.smashed,expected,'only a smash permits a drop at the post');
  assert.equal(shift.complaints.all.length,1);
  assert.equal(verdict(shift.complaints.all),expected&&started?'suspension':'warning');
  session.sync(true);
  assert.ok(!driver.crashDrive && !traffic.crashes);
  assert.equal(props.mail[0].motion.smashed,expected,'entering a room cannot change a previous delivery');
  const next={...driver,car:{body:new THREE.Group()}};
  session.replace(next);session.sync(false);
  assert.equal(!!next.crashDrive,preference);assert.equal(!!driver.crashDrive,false);
  assert.equal(next.crashDrive,traffic.crashes);
  props.resetShift();
  assert.ok(!props.mail[0].motion.down && !props.mail[0].motion.smashed);
}
const daily=new Props({crs:'EPSG:2961',mailboxes:[mailbox],communityBoxes:[],poles:[]},[0,0],flat);
daily.hitCar(0,0,0,19,0,0,0,GT_SPEC);
assert.ok(daily.mail[0].motion.down && !daily.mail[0].motion.smashed,'a run with no session keeps ranked rules');
for(const night of [false,true]){
  const lamps=StreetLanterns.forArea('pointtupper',[0,0],flat,true,night,true);
  const first=lamps.lamps[0];
  lamps.update(new THREE.Vector3(first.x,0,first.z));
  const original=lamps.group.children.map(m=>m.geometry.attributes.position.array.slice());
  lamps.tip(0,{dx:1,dz:0,angle:1.45});
  lamps.group.children.forEach((m,i)=>assert.notDeepEqual(m.geometry.attributes.position.array,original[i]));
  lamps.tip(0);
  lamps.group.children.forEach((m,i)=>assert.deepEqual(m.geometry.attributes.position.array,original[i]));
}
// Drive through more buildings than the old fixed cap. Only nearby openings
// should keep a live mesh. The original holes must still work on the way back.
const blocks=[],ranges=new Map(),vertices=[];
for(let i=0;i<40;i++){
  const b={x:i*100,y:0,id:i,buildingId:i===1?0:i,length:12,width:10,axisDeg:0,eave:4};
  const first=vertices.length/3;
  vertices.push(b.x+5,0,-6,b.x+5,0,6,b.x+5,4,0);
  ranges.set(b,{first,end:first+3,base:0});
  blocks.push(b);
}
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
geo.setAttribute('color',new THREE.Float32BufferAttribute(vertices.map(()=>1),3));
const batch={mesh:new THREE.Mesh(geo)};
const grid=new BuildingSolids(blocks,[0,0]);
const callsByOwner=[];
const sites=new CrashSites(batch,blocks,[0,0],ranges,grid,()=>player,()=>{},false);
sites.onBreach=owner=>callsByOwner.push(owner);
const approach=(b,speed)=>{
  Object.assign(player,{heading:-Math.PI/2,x:b.x+5+nose-.12,z:0,y:0,vx:-speed,vz:0,speed});
  grid.resolveSolids(player);sites.draw();
};
for(const b of blocks)approach(b,26);
assert.equal(sites.count,39,'the same owner counts once even across two house wings');
assert.equal(callsByOwner.length,39);
assert.ok(batch.mesh.children.length<=5,'only the nearby broken walls need draws');
assert.equal(geo.attributes.position.getZ(1),6,'distant building rejoins its ordinary batch');
approach(blocks[0],6);
assert.equal(player.vx,-6,'the first opening admits a slow return');
assert.equal(geo.attributes.position.getZ(1),-6,'the original mesh is replaced on return');
sites.reset();
assert.equal(sites.count,0);assert.equal(batch.mesh.children.length,0);
assert.deepEqual(Array.from(geo.attributes.position.array),vertices);
approach(blocks[0],6);
assert.ok(Math.abs(player.vx)<.001,'the repaired wall is solid');
// A free end of a broken board has a contact face of its own.
const circle={spec:{envelope:{circles:[0],radius:.9}},x:0,z:1.95,heading:0};
const inside=contact(circle,{x:0,z:0,heading:0,half:2,halfWidth:1});
assert.ok(inside.nz===1 && inside.nx===0 && Math.abs(inside.depth-.95)<1e-7 && inside.z===2);

// A hard hit can remove the entire short wall of a narrow shed. The next
// wall must have the same missing corner as the mesh, in either direction.
for (const end of [-1,1]) {
  const shed=walls({x:0,z:0,half:6,halfWidth:1.28,heading:0}),cuts=[];
  const point={x:shed[0].x,z:-end*6};
  const remains=breakWall(shed,cuts,shed[0],point,2.45,0,2.25);
  assert.equal(cuts.length,3);
  assert.ok(!remains.some(s=>contact({...circle,x:shed[2].x,z:point.z},s)));
}

// Two hits from opposite ends of the same short wall join cleanly in the middle.
for(const end of [-1,1]){
  const sides=walls({x:0,z:0,half:7,halfWidth:2.25,heading:0}),cuts=[];
  const first=breakWall(sides,cuts,sides[0],{x:sides[0].x,z:end*7},2.21,0,2.25);
  const second=breakWall(sides,cuts,first.find(p=>p.heading===sides[2].heading),{x:sides[2].x,z:end*7},2.21,0,2.25);
  assert.equal(cuts.length,3);
  assert.equal(second.length,3);
  assert.ok(!second.some(s=>contact({...circle,x:0,z:end*7},s)));
}

// Every corner in both directions, including buildings rotated away from the grid.
for(const heading of [0,Math.PI/3,-2.1]) for(let face=0;face<4;face++) for(const end of [-1,1]){
  const home={x:22,z:-13,half:6,halfWidth:3.2,heading};
  const faces=walls(home),w=faces[face],adjacent=faces[(face-end+4)%4],cuts=[];
  const at=t=>({x:w.x+Math.sin(w.heading)*t,z:w.z-Math.cos(w.heading)*t});
  const aim=at(end*(w.half-.1));
  const standing=breakWall(faces,cuts,w,aim,2,0,2.25);
  assert.equal(cuts.length,2);
  assert.equal(cuts[1].wall,adjacent);
  assert.equal(standing.length,4,'a corner leaves two shortened faces and two intact');
  assert.ok(!standing.some(s=>contact({...circle,...aim},s)),'no invisible corner post');
  assert.ok(standing.some(s=>contact({...circle,...at(0)},s)),'solid beside the opening');
  // Widen an opening by hitting the cut end, without leaving a post between cuts.
  const piece=standing.find(s=>s.heading===w.heading);
  breakWall(faces,cuts,piece,at(end*(w.half-2.35)),1.6,0,2.25);
  assert.equal(cuts.filter(c=>c.wall===w).length,1);
  const geo=new THREE.BoxGeometry(2*home.halfWidth,4,2*home.half).toNonIndexed();
  geo.rotateY(-heading);geo.translate(home.x,2,home.z);
  const pos=geo.attributes.position,original=pos.array.slice();
  geo.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(original.length).fill(1),3));
  const source=new THREE.Mesh(geo),hole=new WallOpening(source,{first:0,end:pos.count,base:0});
  hole.draw(cuts,2.25);
  const {position:p,color}=source.children[0].geometry.attributes;
  let studs=0;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i)-home.x,z=p.getZ(i)-home.z;
    const u=x*Math.sin(heading)-z*Math.cos(heading),v=x*Math.cos(heading)+z*Math.sin(heading);
    assert.ok(Math.abs(u)<home.half+.05 && Math.abs(v)<home.halfWidth+.05,'no timber hanging beyond the building');
    if(color.getX(i)<.99)assert.ok(p.getY(i)<=2.25,'no boards stick up through the roof');
    if(color.getX(i)<.99 && p.getY(i)<1.2){
      studs++;
      assert.ok(Math.hypot(x+home.x-aim.x,z+home.z-aim.z)>1,'no post in the gap');
    }
  }
  assert.ok(studs>0,'the remaining edges still have broken timber');
  hole.reset();
  assert.deepEqual(pos.array,original);
}
console.log('PASS impact forces, parked vehicles, folding rails, walls, recovery, mail penalties and settings');
