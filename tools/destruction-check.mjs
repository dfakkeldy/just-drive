import { ParkFixtures } from '../web/src/hawkesbury-park-fixtures.ts';
import { PortHawkesburyPostOffice } from '../web/src/ph-post-office.ts';
import { PortHawkesbury, buildGroup } from '../web/src/port-hawkesbury.ts';
import { PH_POST_OFFICE, poToMap } from '../web/src/port-hawkesbury-mail.ts';
import { PortHawkesburySite, PH_PLACES } from '../web/src/port-hawkesbury-site.ts';
import { TroyTrailhead, TroyTrailheadSite, TROY_TRAILHEAD } from '../web/src/troy-trailhead.ts';
// Run with node tools/run-node-check.mjs tools/destruction-check.mjs. No land needed.
import assert from 'node:assert/strict';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { mergeGeometries } from '../web/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';
import { Buildings } from '../web/src/buildings.ts';
import { BuildingSolids } from '../web/src/building-solids.ts';
import { CrashSites } from '../web/src/areas/crash-sites.ts';
import { Destructible, intactPosition, joined, targetOf } from '../web/src/areas/destructible.ts';
import { CrashDrive } from '../web/src/gameplay/crash-drive.ts';
import { SmashSession } from '../web/src/gameplay/smash-session.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { pushOut } from '../web/src/parked.ts';
import { RoadPaint } from '../web/src/road-paint.ts';
import { estateDetails, stationMast, cornerBoards } from '../web/src/hawkesbury-verges.ts';
import { buildUnit } from '../web/src/mabou-main.ts';
import { MabouMainSite, MAIN_PLACES } from '../web/src/mabou-main-site.ts';
import { JudiqueVillageSite, VILLAGE_ITEMS, VILLAGE_PLACES } from '../web/src/judique-village-site.ts';
import { buildPlace } from '../web/src/judique-village.ts';
import { NovemberBuildings } from '../web/src/november-buildings.ts';

const nose=Math.max(...CAR_SPEC.envelope.circles)+CAR_SPEC.envelope.radius;
function visit(low){
  const car={spec:CAR_SPEC,car:{body:new THREE.Group()},onSolidImpact(){},x:0,y:0,z:0,heading:0,speed:0,vx:0,vz:0};
  const scene=new THREE.Scene(), events=[];
  const drive=new CrashDrive(car,scene,low,false,false,()=>0);
  drive.onDestruction=e=>events.push(e);
  const session=new SmashSession(drive,car,null,new URLSearchParams('smash=1'),undefined,false,false);
  function aim(s,speed=23,along=0){
    const dx=Math.cos(s.heading),dz=Math.sin(s.heading),r=s.halfWidth+nose-.065;
    Object.assign(car,{x:s.x+dx*r+dz*along,z:s.z+dz*r-dx*along,heading:s.heading-Math.PI/2,
      vx:-speed*dx,vz:-speed*dz,speed});
  }
  function finish(){
    for(let i=0;i<25;i++){drive.step(1/60);drive.draw(true);}
  }
  return {aim,car,drive,events,session,finish};
}
function matches(s){
  const bounds=new THREE.Box3(), point=new THREE.Vector3();
  for(const {geometry,first,end} of targetOf(s).pieces){
    for(let i=first;i<end;i++)bounds.expandByPoint(point.fromBufferAttribute(geometry.attributes.position,i));
  }
  assert.ok(s.x>=bounds.min.x-.55 && s.x<=bounds.max.x+.55 && s.z>=bounds.min.z-.55 && s.z<=bounds.max.z+.55,
    targetOf(s).type+' at '+[s.x,s.z]+' outside '+JSON.stringify(bounds));
}
function flat(array,first,end){
  return array.subarray(first*3,end*3).every((n,i)=>n===array[first*3+i%3]);
}
for(const low of [false,true]){
  const {aim,car,drive,events,session,finish}=visit(low);
  const root={id:1,x:0,y:0,axisDeg:34,length:174,width:38,ground:0,eave:9,ridge:12,
    footprint:[],confidence:1,roof:'flat',kind:'large'};
  const list=[root,{...root,id:2,buildingId:1,x:150,width:12,length:20,roof:'gable',kind:'house'},
    {...root,id:3,x:350,shape:'tank',length:16,width:16}];
  const spans=new Map(),grid=new BuildingSolids(list,[0,0]);
  const mesh=new Buildings(list,[0,0],1,0,{study:'wall-shadows',sunDir:new THREE.Vector3(1,2,3),low},
    undefined,{value:.2},spans,1);
  const front=new THREE.Mesh(new THREE.BoxGeometry().toNonIndexed());
  const frontSaved=front.geometry.attributes.position.array.slice();
  const sites=drive.sites=new CrashSites(mesh,list,[0,0],spans,grid,()=>car,drive.hit,true,
    new Map([[2,{mesh:front,first:0,end:frontSaved.length/3}]]),new Map());
  const pos=mesh.mesh.geometry.attributes.position.array,saved=pos.slice();
  const [main,wing,tank]=grid.solids;
  aim(main,5,85); grid.resolveSolids(car);
  assert.equal(sites.count,0);
  assert.ok(Math.abs(car.speed)<.1);
  aim(main,25,85);grid.resolveSolids({...car});assert.equal(events.length,0,'no damage from a probe');
  grid.resolveSolids(car);
  assert.equal(sites.count,1);
  assert.ok(car.speed>0 && car.speed<25 && drive.damage>0);
  assert.ok(events[0].type==='building' && Math.abs(events[0].impact-25)<.001 && events[0].y===0);
  assert.ok(Math.hypot(events[0].x-car.x,events[0].z-car.z)<nose+.01);
  finish();
  const camera=new THREE.PerspectiveCamera();
  for(const x of [4000,0]){
    camera.position.x=x;camera.updateMatrixWorld();mesh.mesh.onBeforeRender(null,null,camera);
    for(const b of list.slice(0,2)){
      const {first,end}=spans.get(b);
      assert.ok(flat(pos,first,end),'all wings gone at both detail levels');
    }
  }
  assert.ok(flat(front.geometry.attributes.position.array,0,frontSaved.length/3));
  const old=front.geometry, tail=old.clone().translate(99,0,0);
  front.geometry=mergeGeometries([old,tail]);joined([old,tail],front.geometry);
  front.geometry.computeBoundingSphere();
  assert.deepEqual(intactPosition(front.geometry).array.slice(0,frontSaved.length),frontSaved);
  for(const s of [main,wing]){
    aim(s,3);grid.resolveSolids(car);assert.equal(car.speed,3);
  }
  assert.equal(events.length,1);
  aim(tank);grid.resolveSolids(car);finish();assert.equal(events.length,2);
  assert.equal(drive.sites.count,2);
  session.sync(true);
  assert.equal(car.crashDrive,undefined);
  assert.equal(front.geometry.boundingSphere,null,'reset invalidates bounds measured when down');
  assert.deepEqual(pos,saved);
  assert.deepEqual(front.geometry.attributes.position.array.slice(0,frontSaved.length),frontSaved);
  assert.deepEqual(front.geometry.attributes.position.array.slice(frontSaved.length),tail.attributes.position.array);
  aim(main);grid.resolveSolids(car);assert.equal(events.length,2);
  session.sync(false);
  aim(main);grid.resolveSolids(car);assert.equal(events.length,3);
  session.reset();assert.deepEqual(pos,saved,'mid-fall reset');
  const geo=()=>new THREE.BoxGeometry().toNonIndexed();
  const local=new Destructible().bind([main]);
  local.replace(geo(),0,36);aim(main);pushOut(car,[main],true);
  const replacement=geo(), original=replacement.attributes.position.array.slice();
  local.replace(replacement,0,36);finish();
  assert.ok(flat(replacement.attributes.position.array,0,36));
  session.reset();assert.deepEqual(replacement.attributes.position.array,original);

  for(const [name,make] of [
    ['Mabou',()=>{const p=MAIN_PLACES.grocery,site=new MabouMainSite([p.e,p.n]);
      return [site,site.damage.get(p),[...buildUnit('grocery',site,()=>0,low,[]).values()]];}],
    ['Judique',()=>{const p=VILLAGE_PLACES.store,site=new JudiqueVillageSite([p.e,p.n]);
      const batch=buildPlace('store',site,()=>0,low,false,new Map([[null,new THREE.MeshBasicMaterial()]]));
      return [site,site.damage.get(p),batch.children.map(o=>o.geometry)];}],
    ['Port Hood',()=>{const site=new NovemberBuildings('porthood',[],[614477,5096378],1,0,low);
      const batch=new Buildings([],[0,0],1,0,{},site.drawing);site.attach(batch.mesh);
      return [site,targetOf(site.solids[0]),[batch.mesh.geometry]];}],
  ]){
    const [site,target,geos]=make();
    const initial=geos.map(g=>g.attributes.position.array.slice());
    const pieces=site.solids.filter(s=>targetOf(s)===target);
    assert.ok(pieces.length,name);
    const count=events.length;
    aim(pieces[0]);pushOut(car,pieces,true);finish();
    assert.equal(events.length,count+1,name);
    assert.ok(geos.some((g,i)=>g.attributes.position.array.some((v,j)=>v!==initial[i][j])),name+' disappears');
    for(const piece of pieces){aim(piece,2);pushOut(car,[piece],true);assert.equal(car.speed,2);}
    session.reset();geos.forEach((g,i)=>assert.deepEqual(g.attributes.position.array,initial[i]));
  }
  // The hydrant beside the hall owns only its own pieces, including in the GT.
  const hall=new JudiqueVillageSite([...VILLAGE_ITEMS.hydrant]);
  buildPlace('hall',hall,()=>0,low,false,new Map([[null,new THREE.MeshBasicMaterial()]]));
  const tap=hall.damage.get(VILLAGE_ITEMS.hydrant),hydrant=hall.solids.find(s=>targetOf(s)===tap);
  assert.ok(hydrant && tap.pieces.length);
  const trial=new CrashDrive(car,new THREE.Scene(),low,false,true,()=>0);
  car.crashDrive=trial;
  aim(hydrant);pushOut(car,[hydrant],true);assert.ok(!tap.down);
  trial.invincible=true;
  aim(hydrant);pushOut(car,[hydrant],true);trial.effects.step(.9);trial.draw(true);
  assert.ok(tap.down && trial.effects.mesh.count && !hall.damage.get(VILLAGE_PLACES.hall).down);
  trial.reset();assert.ok(!tap.down);car.crashDrive=drive;

  const paint=[],solids=[],origin=[628200,5052240];
  estateDetails('Nova Crt',(s,r)=>[origin[0]+s,origin[1]+r],origin,paint,solids,low,[]);
  stationMast(origin,paint,solids);cornerBoards(origin,paint,solids,low);
  const roads=new RoadPaint([],'fixture',origin,low,'today',paint);
  const indices=roads.group.children.map(o=>o.geometry.index.array);
  const intact=indices.map(a=>a.slice());
  for(const [i,kind] of ['hydrant','pole','fence'].entries()){
    const s=solids[i], before=events.length;
    aim(s);pushOut(car,[s],true);aim(s);pushOut(car,[s],true);
    assert.equal(events.length,before+1);
    assert.equal(events.at(-1).type,kind);
    assert.ok(indices.some((a,i)=>a.some((v,j)=>v!==intact[i][j])),kind);
    session.reset();assert.deepEqual(indices,intact);
  }
  // Street contact lists use one owner for a building, its steps and platform.
  const site=new PortHawkesburySite(origin), walls=[{...main,x:200}];
  const extra={owner:601,east:origin[0],north:origin[1],heading:0,half:4,halfWidth:1};
  site.trades.platforms=[extra];
  site.trades.hill.steps=[{...extra,east:extra.east+30}];
  const [wall,platform,step]=site.streetContacts(walls,site.trades,new Set());
  assert.equal(wall,walls[0]);
  assert.deepEqual(site.streetContacts(walls,site.trades,new Set([601])),walls);
  assert.equal(targetOf(step),targetOf(platform));
  aim(step);pushOut(car,[step],true);
  assert.equal(targetOf(platform).down,true);
  aim(platform,3);
  const ai={...car,crashDrive:undefined};
  pushOut(ai,[platform],true);assert.equal(ai.speed,3);
  session.reset();pushOut(ai,[platform],true);assert.ok(Math.abs(ai.speed)<.01);

  // Unload and return after terrain refinement. Both fence meshes stay down.
  const at=[628710,5052903], park=new ParkFixtures(at,low);
  park.fence(at,[at[0]+5,at[1]],1.8,2,0x888888);
  const ground={heightAt:()=>0,dataRevision:0};
  const near=new THREE.Vector3();
  park.update(near,ground,0);
  const fence=park.contacts[0];
  aim(fence);park.resolveSolids(car);
  assert.equal(targetOf(fence).down,true);
  park.update(new THREE.Vector3(2000,0,2000),ground,500);
  ground.heightAt=()=>.3;park.update(near,ground,1000);
  const collapsed=o=>flat(o.geometry.attributes.position.array,0,o.geometry.attributes.position.count);
  assert.ok(park.group.children.every(collapsed));
  session.reset();assert.ok(!park.group.children.some(collapsed));

  park.update(new THREE.Vector3(275,0,0),ground,1500);
  assert.equal(park.meshFence.visible,false);
  park.update(near,ground,2000);assert.equal(park.meshFence.visible,true);
  const island=new ParkFixtures([629095,5052190],low,'island');
  island.gillis();island.update(near,ground,0);
  const play=new Set(island.contacts.map(targetOf));
  for(const kind of ['slide','swings','climber','sign'])assert.ok([...play].some(t=>t.type===kind));
  const splash=new ParkFixtures(at,low);
  splash.splash((x,z)=>[at[0]+x,at[1]+z]);splash.update(near,ground,0);
  assert.equal(new Set(splash.contacts.map(targetOf)).size,splash.contacts.length);

  const office=new PortHawkesburyPostOffice(origin,ground,low);
  for(const [key,kind] of [['flagpole','pole'],['letterBox','mailbox']]){
    const [e,n]=poToMap(...PH_POST_OFFICE[key]);
    const strips=office.solids.filter(s=>Math.hypot(s.x-e+origin[0],s.z+n-origin[1])<.4);
    assert.ok(strips.length);
    assert.ok(strips.every(s=>targetOf(s).type===kind));
    assert.equal(new Set(strips.map(targetOf)).size,1);
    aim(strips[0]);pushOut(car,strips,true);
    assert.equal(events.at(-1).type,kind);
    assert.ok(!office.structure.down);session.reset();
  }
  // The plaza's LOW texture averaging needs a browser canvas. Test the same contact layout here.
  buildGroup('plaza',site,()=>0,false,[],[],()=>false);
  const roof=site.damage.get(site.pumps.gasBar);
  assert.equal(roof.type,'canopy');
  const column=site.solids.find(s=>targetOf(s)===roof);
  matches(column);aim(column);pushOut(car,[column],true);
  assert.ok(roof.down && !site.damage.get(PH_PLACES.gasBar).down);
  session.reset();

  // Exercise both the baked mobile batch and the instanced desktop row.
  const parkingSite=new PortHawkesburySite(origin);
  parkingSite.bays=[[0,6,12,18].map(x=>({x,z:0,heading:0,type:0,colour:0xffffff}))];
  const town=new PortHawkesbury(parkingSite,{exag:1,seaLevel:0,levelAt:()=>8,constructionHeightAt:()=>0},true,[],[]);
  town.low=low;
  const cluster=town.cluster('west');
  town.showNear('west',near);
  const parked=town.solids.find(s=>targetOf(s)?.type==='parked');
  aim(parked);pushOut(car,[parked],true);
  const hidden=()=>low?flat(cluster.vehicles.geometry.attributes.position.array,0,targetOf(parked).pieces[0].end):
    cluster.parked.displaced.has(parkingSite.bays[0][0]);
  assert.ok(hidden());
  town.showNear('west',{x:3000,z:0});town.showNear('west',near);
  assert.ok(hidden());session.reset();assert.ok(!hidden());

  drive.invincible=true;
  aim(parked);pushOut(car,[parked],true);
  assert.ok(hidden() && drive.effects.spins.length===1 && !drive.damage);
  town.showNear('west',{x:3000,z:0});town.showNear('west',near);
  assert.ok(hidden() && !targetOf(town.solids.filter(s=>targetOf(s)?.type==='parked')[1]).down);
  for(let i=0;i<72;i++)drive.step(1/120);
  assert.ok(hidden() && drive.effects.bursts.length===1 && !drive.effects.spins.length);
  session.reset();assert.ok(!hidden());drive.invincible=false;

  const center=TROY_TRAILHEAD.lotCenter;
  const troy=new TroyTrailhead(new TroyTrailheadSite(center),ground,center,low);
  troy.update(near);
  assert.ok(troy.solids.every(s=>targetOf(s)?.pieces.length));
  troy.solids.forEach(matches);
  const post=troy.solids.at(-4);
  aim(post);pushOut(car,[post],true);assert.equal(targetOf(post).down,true);
  ground.dataRevision++;troy.update(near);
  const piece=targetOf(post).pieces[0];
  assert.ok(flat(troy.mesh.geometry.attributes.position.array,piece.first,piece.end));
  session.reset();assert.ok(!flat(troy.mesh.geometry.attributes.position.array,piece.first,piece.end));

  for(const name of ['judique','mabou']){
    const lots=new NovemberBuildings(name,[],[0,0],1,0,low);
    const batch=new Buildings([],[0,0],1,0,{},lots.drawing);
    lots.attach(batch.mesh);
    const kinds=new Set(lots.solids.map(s=>targetOf(s)?.type));
    for(const type of name==='judique'?['fence','container','sign','shelter']:['lamp','box','traps','building']){
      assert.ok(kinds.has(type),name+' '+type);
    }
    for(const s of lots.solids)if(targetOf(s))matches(s);
  }
  console.log('Destruction, ' +(low?'LOW':'desktop')+' passed');
}
