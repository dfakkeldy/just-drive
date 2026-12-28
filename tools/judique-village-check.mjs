// Bundle with esbuild (tools/check-judique-village.sh), then run from the repository root.
// The heart of Judique (the project brief): the site's rules against the baked land, no data change.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import {APRONS,JudiqueVillageSite, CORNER_SLACK, VILLAGE_PLACES, VILLAGE_ITEMS, CHURCH_WALL, toMap, yardPoints} from '../web/src/judique-village-site.ts';
import {HOUSES, YARDS, approachTrees, mapPoint, outerYards, yardNames, yardDrives} from '../web/src/judique-village-yards.ts';
import {JUDIQUE_STORE_NAME} from '../web/src/judique-counter-rules.ts';
import {JUDIQUE_STORE_SIGN_TEXT, buildPlace, drawStoreSign} from '../web/src/judique-village.ts';
import {ROAD_EDGES, HEDGE_THICK, drawnSolids, edgeKind, fenceSegments, fenceSolids, nearestPoint, distance} from '../web/src/cemetery-rules.ts';
import {pushOut} from '../web/src/parked.ts';
import {Paved} from '../web/src/paved.ts';
import {paintShapes} from '../web/src/road-paint-rules.ts';
import {RoadPaint} from '../web/src/road-paint.ts';
import {resolveObservedSigns} from '../web/src/road-signs.ts';
const read=file=>JSON.parse(readFileSync(file));
const manifest=read('data/baked/areas/judique/manifest.json'),site=new JudiqueVillageSite(manifest.village);
const baked=read('data/baked/areas/judique/buildings.json').buildings,roads=read('data/baked/areas/judique/roads.json').roads;
const rawProps=read('data/baked/areas/judique/props.json'),adjusted=site.adjustProps(rawProps);
assert.equal(adjusted.mailboxes,rawProps.mailboxes);
assert.equal(adjusted.communityBoxes,rawProps.communityBoxes);
assert.deepEqual(adjusted.poles.map(p=>[p.road,p.n,p.x,p.y]),rawProps.poles.map(p=>
 p.road===97&&p.n===2?[97,2,617306.32,5081433.13]:[p.road,p.n,p.x,p.y]),'only the guardrail pole moves');
const span=adjusted.poles.filter(p=>p.road===97&&[1,2,3].includes(p.n)).sort((a,b)=>a.n-b.n);
assert.equal(span.length,3);
for(const q of [span[0],span[2]])assert.ok(Math.hypot(q.x-span[1].x,q.y-span[1].y)<80,'both power spans still join');
assert.ok(distance([span[1].x,span[1].y],nearestPoint([span[1].x,span[1].y],...VILLAGE_ITEMS.hallBarrier))<0.5);
const excluded=adjusted.poles.filter(p=>site.excludesPole(p.x,p.y));
assert.equal(excluded.length,1);
const [pole]=excluded,hasPole=(p,d)=>p.road===d.road&&p.n===d.n;
assert.ok(!adjusted.serviceDrops.some(d=>hasPole(pole,d)),'no service depends on the omitted pole');
const neighbours=adjusted.poles.filter(p=>p.road===pole.road&&Math.abs(p.n-pole.n)===1);
assert.equal(neighbours.length,2);
assert.ok(Math.hypot(neighbours[0].x-neighbours[1].x,neighbours[0].y-neighbours[1].y)<80,'Props can join the span over the garage');
assert.deepEqual(adjusted.poles.filter((p,i)=>p!==rawProps.poles[i]).map(p=>[p.light,p.transformer]),[[true,true],[true,false]]);
const aimed=adjusted.serviceDrops.filter((d,i)=>d!==rawProps.serviceDrops[i]);
assert.deepEqual(aimed.map(d=>d.building).sort((a,b)=>a-b),[1,2,8,10,65,236,249,251,267,277,283,291,294,299,303,306,318,327,328,925,934,941,943,945,947,948,951,952,958,982,988]);
assert.deepEqual(adjusted.serviceDrops.map(d=>[d.building,d.road,d.n]),rawProps.serviceDrops.map(d=>[d.building,d.road,d.n]));

// 1. Exactly the six surveyed boxes (ten records with their wings) are replaced, by position, whatever their IDs.
const gone=baked.filter(b=>!site.buildings(baked).includes(b)).map(b=>b.id).sort((a,b)=>a-b);
assert.deepEqual(gone,[4,8,10,42,65,958,1115,1116,1118,1119]);
const renumbered=baked.map(b=>({...b,id:b.id+5000,...(b.buildingId===undefined?{}:{buildingId:b.buildingId+5000})}));
assert.deepEqual(site.buildings(renumbered).map(b=>[b.x,b.y]),site.buildings(baked).map(b=>[b.x,b.y]));
// The additional sites remain properties. Only their generic drawing leaves the scene.
const display=site.buildings(baked,true);
assert.deepEqual(baked.filter(b=>!display.includes(b)).map(b=>b.id).sort((a,b)=>a-b),[1,2,11,236,249,251,252,267,268,272,277,283,289,291,294,299,303,306,318,327,328,338,925,934,935,938,941,943,945,947,948,951,952,982,988,996,1001]);
assert.deepEqual(site.buildings(renumbered,true).map(b=>[b.x,b.y]),display.map(b=>[b.x,b.y]));
for(const [name,p] of Object.entries(VILLAGE_PLACES)){
 const near=baked.filter(b=>Math.hypot(b.x-p.replaces[0],b.y-p.replaces[1])<=6);
 assert.ok(near.length>=1,`${name}: a baked box still stands on its spot`);
 if(name==='workshop'){
  const front=toMap(p,p.rects[0][1],0);
  assert.ok(distance(front,[617182.8,5082726.4])<0.1,'the vault now faces the lot from its far edge');
  for(const [e,n,blocked] of [[p.e,p.n,true],[...p.replaces,false],[617220,5082720,false]]){
   const {x,z}=site.world(e,n),car={x,z,vx:0,vz:0,speed:0,heading:0};
   pushOut(car,site.solids);
   assert.equal(Math.hypot(car.x-x,car.z-z)>0.01,blocked,'contact at the new vault and the old yard');
  }
  continue;
 }
 // The other models cover the baked centre.
 const local=[(near[0].x-p.e),(near[0].y-p.n)],a=p.az*Math.PI/180,x=local[0]*Math.sin(a)+local[1]*Math.cos(a),z=local[0]*Math.cos(a)-local[1]*Math.sin(a);
 assert.ok(p.rects.some(r=>x>=r[0]-1&&x<=r[1]+1&&z>=r[2]-1&&z<=r[3]+1),`${name}: model covers the baked box`);
}

// 2. Nothing solid stands on a road: every solid's corners keep clear of every mapped carriageway near the village.
const near=roads.filter(r=>r.pts.some(([e,n])=>Math.abs(e-617960)<1260&&Math.abs(n-5082400)<1640));
const roadGap=(e,n)=>Math.min(...near.flatMap(r=>r.pts.slice(1).map((q,i)=>distance([e,n],nearestPoint([e,n],r.pts[i],q))-r.halfWidth)));
// One breakaway stop sign per approach. The road-sign renderer owns the post and face.
const signRoads=near.map(r=>({...r,pts:r.pts.map(q=>{const {x,z}=site.world(...q);return [x,z];})}));
const stops=resolveObservedSigns(signRoads,manifest.village,true).filter(s=>s.entry.kind==='stop');
assert.ok(!Object.values(YARDS).some(y=>y.items.some(p=>p.kind==='stop')),'no fixed duplicate of a breakaway sign');
for(const [road,e,n,bearing] of [[61,113.6,1504.4,79],[61,141.3,1259.4,79],[62,113.6,1587.7,255],
 [62,227,1437,175],[49,406.4,3248.5,291],[97,143,1419,260]]){
 const at=site.world(...mapPoint(e,n));
 const matches=stops.filter(s=>Math.hypot(s.x-at.x,s.z-at.z)<15);
 assert.equal(matches.length,1,'one stop on the approach at '+[e,n]);
 const [s]=matches;
 assert.equal(s.roadId,road);
 assert.ok(Math.cos(s.yaw+bearing*Math.PI/180)>0.99,'sign faces incoming traffic');
 assert.ok((s.x-s.cx)*Math.cos(s.yaw)-(s.z-s.cz)*Math.sin(s.yaw)>0,'sign is on the right');
 assert.ok(roadGap(s.x+manifest.village[0],manifest.village[1]-s.z)>=0.5,'sign clears the road');
}
assert.equal(site.keepRoof({x:617196.8,y:5082736.18}),false,'no drone obstacle over the former workshop');
assert.equal(site.keepRoof({x:617207.8,y:5082736.18}),true,'unrelated roof untouched');
for(const name of outerYards){
 for(const key of YARDS[name].buildings){
  const p=HOUSES[key];
  assert.equal(p.replaces,undefined,key+' is scenery only');
  assert.ok(!display.some(b=>Math.hypot(b.x-p.e,b.y-p.n)<12),key+' has no existing building');
 }
 for(const [e,n] of yardPoints(name)){
  const {x,z}=site.world(e,n);
  assert.ok(site.outerBounds.some(([x0,z0,x1,z1])=>x>=x0&&x<=x1&&z>=z0&&z<=z1),name+' can block vehicles');
 }
}
assert.equal(site.planting.length,approachTrees.length+yardNames.reduce((n,id)=>n+YARDS[id].planting.length,0));
// Check tree trunks against the same custom footprints and surviving properties the driver sees.
const looks=read('web/src/property-looks/judique.json').overrides;
const footprints=[...Object.values(VILLAGE_PLACES),...Object.values(HOUSES),
 ...display.filter(b=>!looks[b.id]?.gone).map(b=>({e:b.x,n:b.y,az:b.axisDeg,
  rects:[[-b.length/2,b.length/2,-b.width/2,b.width/2]]}))];
for(const tree of site.planting){
 const e=tree.x+manifest.village[0],n=manifest.village[1]-tree.z;
 const key=[Math.floor((e-manifest.origin[0])/256),Math.floor((manifest.origin[1]-n)/256)].join('_');
 assert.ok(manifest.trees.tiles.includes(key),'native planted tree has a source tile at '+[e,n]);
 assert.ok(roadGap(e,n)>=0.8,'tree on a carriageway at '+[e,n]);
 assert.ok(tree.radius>0&&tree.height>0&&Number.isFinite(tree.colour));
 for(const p of footprints){
  const angle=p.az*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const x=(e-p.e)*s+(n-p.n)*c,z=(e-p.e)*c-(n-p.n)*s;
  assert.ok(!p.rects.some(([a,b,u,v])=>x>=a&&x<=b&&z>=u&&z<=v),'tree inside building at '+[e,n]);
 }
}
assert.deepEqual(yardNames.flatMap(n=>YARDS[n].buildings).sort(),Object.keys(HOUSES).sort(),'every yard building drawn exactly once');
for(const name of yardNames){
 const probes=yardPoints(name);
 for(const key of YARDS[name].buildings){
  const p=HOUSES[key];
  assert.ok(probes.some(([e,n])=>e===p.e&&n===p.n));
  if(p.replaces){
   const matches=baked.filter(b=>distance([b.x,b.y],p.replaces)<6);
   assert.equal(matches.length,1,key+' has a unique baked site');
   assert.ok(!display.includes(matches[0])&&site.buildings(baked).includes(matches[0]),key+' retains the property');
  }
  const {x,z}=site.world(p.e,p.n),car={x,z,heading:0,vx:0,vz:0,speed:0};
  pushOut(car,site.solids);
  assert.ok(Math.hypot(x-car.x,z-car.z)>0.1,key+' blocks the car');
 }
}
// No painted entrance cuts across a public lane. Include the wide corners where a drive flares out.
for(const {ring} of yardDrives){
 const streets=near.filter(r=>r.name);
 for(const [j,p] of ring.entries()){
  const q=ring[(j+1)%ring.length],steps=Math.ceil(distance(p,q));
  for(let i=0;i<steps;i++){
   const a=p.map((x,k)=>x+(q[k]-x)*i/steps);
   for(const r of streets)for(let k=1;k<r.pts.length;k++){
    if(Math.abs(r.pts[k][0]-a[0])>25||Math.abs(r.pts[k][1]-a[1])>25)continue;
    assert.ok(distance(a,nearestPoint(a,r.pts[k-1],r.pts[k]))>=r.halfWidth,'drive crosses '+r.name+' at '+a);
   }
  }
 }
}
// The road paint follows the paved sections only. One centre stripe on Keltic, two elsewhere.
const paint=read('web/src/observed-road-paint.json').streets;
for(const low of [false,true]){
 const shapes=paintShapes(paint,roads,'judique',low);
 assert.equal(RoadPaint.forArea(roads,'judique',manifest.village,low,'1884'),null);
 assert.equal(shapes.length,paintShapes(paint,[...roads].reverse(),'judique',low).length);
 assert.equal(new Set(shapes.map(s=>s.street)).size,4);
 for(const [id,ends] of [[97,1],[61,2],[62,2],[49,1]]){
  const road=roads.find(r=>r.id===id),pieces=shapes.filter(s=>s.street===road.name);
  const stripes=pieces.filter(s=>s.colour==='yellow'),bars=pieces.filter(s=>s.colour==='white');
  const length=road.pts.slice(1).reduce((sum,p,i)=>sum+distance(p,road.pts[i]),0);
  assert.ok(stripes.length>0&&stripes.every(s=>s.worn&&Math.abs(s.baseEnd-length)<0.01),road.name+' follows the paved section');
  assert.equal(stripes.filter(s=>s.station===stripes[0].station).length,id===61?1:2);
  assert.equal(new Set(bars.map(s=>s.station)).size,ends);
  for(const bar of bars){
   const start=bar.station<10;
   assert.ok(start||length-bar.station<10);
   const points=start?road.pts:road.pts.slice().reverse();
   const [[a,b],,[c,d]]=points;
   for(const [e,n] of bar.points)assert.ok((c-a)*(n-b)-(d-b)*(e-a)>0,'stop bar is on the inbound half of '+road.name);
  }
  if(id===97)assert.ok(stripes.some(s=>s.station<95)&&stripes.some(s=>s.station>105)&&
    !stripes.some(s=>s.station>95&&s.station<105),'Lauchlin junction stays unpainted');
 }
}
// Check both the tree loader's first read and the live atlas, including a tile with no baked file.
const folder='data/baked/areas/judique/paved/',index=read(folder+'index.json');
const paved=new Paved(index,'village',manifest.village,undefined,site.lots);
const originalFetch=globalThis.fetch;
try{
 const reads=[];
 globalThis.fetch=async url=>{
  const name=url.split('/').at(-1);
  reads.push(name);
  return new Response(readFileSync(folder+name));
 };
 const samples=[[617171,5081287,1],[617333,5081425,1],[617291,5081411,2],[617283,5081429,0],[617307,5081433,0],
   [617117,5081639,0],[617125,5081647,1],[617125,5081635,1],[617307,5081449,0],[617327,5081453,2],[617405,5081491,2],
   [617249,5081453,1],[617277,5081449,1],[617493,5081481,1],[617583,5081527,2],[617687,5081527,2],
   [617125,5081319,1],[617125,5081379,1],[617125,5081355,0],
   [618067,5081551,2],[618111,5081541,2],[618151,5083405,2],[618819,5083657,2],[618851,5083645,2]];
 for(const [e,n,value] of samples){
  const x=(e-index.origin[0]-1)/2,y=(index.origin[1]-n-1)/2;
  const data=await paved.treeMask(Math.floor(x/128)+'_'+Math.floor(y/128));
  assert.equal(data[(y%128)*128+x%128],value,'tree mask at '+[e,n]);
 }
 const masks=new Map();
 const classAt=async (e,n)=>{
  const x=Math.floor((e-index.origin[0])/2),y=Math.floor((index.origin[1]-n)/2),key=Math.floor(x/128)+'_'+Math.floor(y/128);
  if(!masks.has(key))masks.set(key,await paved.treeMask(key));
  return masks.get(key)?.[(y%128)*128+x%128]??0;
 };
 for(const p of site.planting){
  const e=p.x+manifest.village[0],n=manifest.village[1]-p.z;
  assert.equal(await classAt(e,n),0,'no planted tree in the drive at '+[e,n]);
 }
 for(const p of Object.values(YARDS).flatMap(y=>y.items)){
  const [e,n]=mapPoint(p.e,p.n);
  if(p.kind==='skip')continue; // The skip stands on a hard parking pad.
  if(p.kind==='culvert'){
   const t=p.az*Math.PI/180;
   for(const s of [-1,1])assert.equal(await classAt(e+s*p.half*Math.sin(t),n+s*p.half*Math.cos(t)),0,'culvert mouth is outside the drive at '+[e,n]);
  }else if(p.kind==='hedge'||p.kind==='fence'){
   const t=p.az*Math.PI/180,c=Math.cos(t),s=Math.sin(t),steps=Math.ceil(p.half*8);
   for(let i=0;i<=steps;i++)for(const z of [-p.width,0,p.width]){
    const x=(2*i/steps-1)*p.half;
    assert.equal(await classAt(e+x*s+z*c,n+x*c-z*s),0,p.kind+' crosses driveway at '+[e,n]);
   }
  }else assert.equal(await classAt(e,n),0,p.kind+' stays off the drive at '+[e,n]);
 }
 for(const [e,n] of [[330,1451],[329,1456],[325,1465],[319,1481]]){
  assert.equal(await classAt(617000+e,5080000+n),2,'a continuous gravel entrance opposite the hall');
  const {x,z}=site.world(...mapPoint(e,n)),car={x,z,heading:Math.PI*1.9,vx:0,vz:0,speed:0};
  pushOut(car,site.solids);
  assert.equal(Math.hypot(car.x-x,car.z-z),0,'the car can drive between the pole and the verge');
 }
 // The atlas follows the car. Centre it on each approach before reading the actual uploaded mask.
 for(const [e,n,value] of samples){
  const {x,z}=site.world(e,n);
  paved.update(x,z);
  for(let i=0;i<100&&paved.pending;i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(paved.pending,0);
  assert.equal(paved.lotClassAt(x,z),value,'atlas at '+[e,n]);
 }
 assert.ok(reads.length>0&&reads.every(name=>index.tiles.includes(name)),'a local drive never requests a missing tile');
}finally{globalThis.fetch=originalFetch;paved.texture.dispose();}
// Check the actual trapezoids, including the two flared corners at the shoulder.
for(const [name,[x0,x1,w0,w1,offset]] of Object.entries(APRONS)){
 const p=VILLAGE_PLACES[name];
 const corners=[[x0,offset-w0],[x0,offset+w0],[x1,offset+w1],[x1,offset-w1]];
 for(const [i,[x,z]] of corners.entries()){
  const [u,v]=corners[(i+1)%4];
  const steps=Math.ceil(Math.hypot(x-u,z-v));
  for(let j=0;j<=steps;j++){
   const point=toMap(p,x+(u-x)*j/steps,z+(v-z)*j/steps);
   assert.ok(roadGap(...point)>=0.5,`${name} apron encroaches on road at ${point}`);
  }
 }
}
for(const [e,n] of VILLAGE_ITEMS.churchTrees){
 for(const [name,p] of Object.entries(VILLAGE_PLACES)){
  const a=p.az*Math.PI/180;
  const x=(e-p.e)*Math.sin(a)+(n-p.n)*Math.cos(a),z=(e-p.e)*Math.cos(a)-(n-p.n)*Math.sin(a);
  for(const [x0,x1,z0,z1] of p.rects)assert.ok(x<x0-0.5||x>x1+0.5||z<z0-0.5||z>z1+0.5,`tree obstructs ${name}`);
 }
}
let worst=Infinity;
for(const s of site.solids){
 const ux=Math.sin(s.heading),uz=-Math.cos(s.heading),vx=Math.cos(s.heading),vz=Math.sin(s.heading);
 for(const [i,j] of [[0,0],[-1,-1],[1,-1],[1,1],[-1,1]]){
  const x=s.x+ux*s.half*i+vx*s.halfWidth*j,z=s.z+uz*s.half*i+vz*s.halfWidth*j,gap=roadGap(x+manifest.village[0],manifest.village[1]-z);
  worst=Math.min(worst,gap);assert.ok(gap>=0.8,`solid ${JSON.stringify(s)} is ${gap.toFixed(2)} m from a carriageway`);
 }
}
for(const [name,p] of Object.entries(VILLAGE_ITEMS)){
 const pts=Array.isArray(p[0])?p:[p];
 for(const [e,n] of pts)assert.ok(roadGap(e,n)>=0.8,`${name} stands on a road`);
}
for(const run of CHURCH_WALL)for(const [e,n] of run)assert.ok(roadGap(e,n)>=2.5,'the church wall is off the shoulder');
// The stair gap lines up with the tower door (the church frame's z = 0 line, 31 m out).
const [ge,gn]=toMap(VILLAGE_PLACES.church,30.7,0);
assert.ok(CHURCH_WALL[0].at(-1)[1]<gn-1.2&&CHURCH_WALL[1][0][1]>gn+1.2&&Math.abs(CHURCH_WALL[0].at(-1)[0]-ge)<0.6,'stair gap opposite the door');

// 3. The solids push a car out anywhere inside them (pushOut skips a solid beyond its long side, so half must be the
// long side), and leave one 3 m beside them alone.
for(const s of site.solids){
 assert.ok(s.half>=s.halfWidth,'half is the long side');
 assert.ok(Math.hypot(s.half,s.halfWidth)-s.half<=CORNER_SLACK+1e-9,'no corner reaches past the early-out of pushOut');
 const ux=Math.sin(s.heading),uz=-Math.cos(s.heading),vx=Math.cos(s.heading),vz=Math.sin(s.heading);
 for(const i of [-0.9,-0.45,0,0.45,0.9])for(const j of [-0.9,0,0.9]){
  const x=s.x+ux*s.half*i+vx*s.halfWidth*j,z=s.z+uz*s.half*i+vz*s.halfWidth*j,car={x,z,vx:0,vz:0,speed:0,heading:0};
  pushOut(car,[s]);assert.ok(Math.hypot(car.x-x,car.z-z)>0.01,`a car inside ${JSON.stringify(s)} at (${i},${j}) is pushed out`);
 }
 const d=s.halfWidth+3,far={x:s.x+vx*d,z:s.z+vz*d,vx:0,vz:0,speed:0,heading:0};
 pushOut(far,[s]);assert.ok(Math.hypot(far.x-s.x-vx*d,far.z-s.z-vz*d)<1e-9,'a car beside the solid is left alone');
}
for(const [e,n,blocked] of [[617136.5,5081292,true],[617138,5081269,false],[617135,5081315,false]]){
 const {x,z}=site.world(e,n),car={x,z,vx:0,vz:0,speed:0,heading:0};
 pushOut(car,site.solids);
 assert.equal(Math.hypot(car.x-x,car.z-z)>0.1,blocked,'hedge and open drives at '+[e,n]);
}

// 4. Cemetery road edges: the church cemetery is open to the road, the one opposite has a hedge; nothing else changes.
const cem=read('data/baked/areas/judique/cemeteries.json').cemeteries;
for(const e of ROAD_EDGES){
 const on=cem.some(c=>c.wall.some(line=>line.some((p,i)=>i>0&&distance(e.a,nearestPoint(e.a,line[i-1],p))<0.05&&distance(e.b,nearestPoint(e.b,line[i-1],p))<0.05)));
 assert.ok(on,`road edge ${e.kind} lies on a baked wall line`);
 const hw=roads.find(r=>r.id===39);
 // A lane entry (church-check.mjs proves its lane crosses it) is not on the highway.
 if(!e.lane)for(const p of [e.a,e.b])assert.ok(hw.pts.slice(1).some((q,i)=>distance(p,nearestPoint(p,hw.pts[i],q))<20),'edge faces Highway 19');
}
const counts={};
for(const c of cem)for(const [a,b] of fenceSegments(c)){const k=`${c.id}:${edgeKind('judique',a,b)}`;counts[k]=(counts[k]??0)+1;}
assert.deepEqual(Object.keys(counts).filter(k=>!k.endsWith(':wall')).sort(),['cemetery-14a82b80c872:open','cemetery-3d9dfda0d9e5:hedge','cemetery-e26f6ceae9b8:open']);
// The church cemetery opens only where the mown lane enters: two 2.7 m wall pieces.
assert.ok(counts['cemetery-14a82b80c872:open']>=25&&counts['cemetery-3d9dfda0d9e5:hedge']>=30&&counts['cemetery-e26f6ceae9b8:open']===2);
for(const area of ['mabou','porthood','westbay'])for(const c of cem)for(const [a,b] of fenceSegments(c))assert.equal(edgeKind(area,a,b),'wall');
// The renderer's solids (drawnSolids): none along the open edge, hedge-thick along the hedge, the rest unchanged.
for(const c of cem){
 const solids=drawnSolids(c,[0,0],'judique'),all=fenceSolids(c,[0,0]);
 for(const s of solids){
  const m=[s.x,-s.z],e=ROAD_EDGES.find(e=>distance(m,nearestPoint(m,e.a,e.b))<0.3);
  assert.notEqual(e?.kind,'open','a solid remains on the open edge');
  assert.equal(s.halfWidth,e?.kind==='hedge'?HEDGE_THICK/2:0.15);
 }
 assert.equal(all.length-solids.length,counts[`${c.id}:open`]??0);
 assert.deepEqual(drawnSolids(c,[0,0],'mabou'),all,'other areas keep the baked solids');
}

// 5. Store gable sign and blank-board privacy guard:
//    Only the store front gable sign carries WAYNE’S (plain bold red on off-white, readable from Highway 19);
//    every other sign and board in the village stays blank.
const villageSource=readFileSync('web/src/judique-village.ts','utf8')+readFileSync('web/src/judique-village-river.ts','utf8');
const FORBIDDEN_MARKS=new RegExp(
 Buffer.from('XGIoY2FuYWRhXHMqcG9zdHxwb3N0ZXNccypjYW5hZGF8cm95YWxccyptYWlsfHVzcHN8cHVyb2xhdG9yfGZlZGV4fHVwcylcYg==','base64').toString('utf8'),
 'i',
);
function verifyVillageSource(src){
 assert.doesNotMatch(src,FORBIDDEN_MARKS,'judique-village.ts has no real postal marks');
 assert.doesNotMatch(src,/Judique General Store/i,'judique-village.ts does not use old store name');
 assert.doesNotMatch(src,/['"`][^'"`]*\bICE\b[^'"`]*['"`]/,'judique-village.ts has no ICE sign text');
 const textOps=[...src.matchAll(/\b(?:fillText|strokeText)\s*\(/g)];
 assert.equal(textOps.length,1,`only drawStoreSign may draw text in judique-village.ts (found ${textOps.length})`);
 const drawStart=src.indexOf('export function drawStoreSign');
 const drawEnd=src.indexOf('\n}',drawStart);
 assert.ok(drawStart>=0&&drawEnd>drawStart,'drawStoreSign present');
 assert.ok(textOps[0].index>drawStart&&textOps[0].index<drawEnd,'single text op lives inside drawStoreSign');
 // 'storeSign' may only be passed to k.add inside store(), never on any other village place.
 const signAdds=[...src.matchAll(/['"]storeSign['"]/g)].map(m=>m.index);
 const storeStart=src.indexOf('function store(');
 const storeEnd=src.indexOf('\nfunction garage(',storeStart);
 assert.ok(storeStart>=0&&storeEnd>storeStart,'store() builder present');
 const inStore=signAdds.filter(i=>i>storeStart&&i<storeEnd);
 assert.equal(inStore.length,1,'store() attaches storeSign once');
 const inOtherBuilders=signAdds.filter(i=>{
  const afterTextures=i>src.indexOf('// ---- shapes');
  const beforeMerge=i<src.indexOf('// ---- merge and run');
  return afterTextures&&beforeMerge&&(i<storeStart||i>storeEnd);
 });
 assert.deepEqual(inOtherBuilders,[],'no other village place uses storeSign');
}
verifyVillageSource(villageSource);

function makeCanvasRecorder(){
 const textCalls=[],rectCalls=[];
 const makeCtx=()=>{
  const ctx={
   fillStyle:'',font:'',textAlign:'',textBaseline:'',
   fillRect(x,y,w,h){rectCalls.push({fillStyle:ctx.fillStyle,x,y,w,h});},
   createLinearGradient(){return {addColorStop(){}};},
   measureText(s){const m=/(\d+(?:\.\d+)?)px/.exec(ctx.font);const px=m?Number(m[1]):16;return {width:String(s).length*px*0.62};},
   fillText(text,x,y){textCalls.push({op:'fillText',text:String(text),fillStyle:ctx.fillStyle,font:ctx.font,x,y});},
   strokeText(text,x,y){textCalls.push({op:'strokeText',text:String(text),fillStyle:ctx.fillStyle,font:ctx.font,x,y});},
  };
  return ctx;
 };
 return {
  textCalls,rectCalls,
  document:{createElement(tag){if(tag!=='canvas')throw Error('unexpected tag '+tag);return {width:0,height:0,getContext(){return makeCtx();}};}}
 };
}

function measureSignOrientation(mesh){
 const pos=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv;
 assert.equal(pos.count,6,'store sign is a single quad (2 triangles)');
 const p0=new THREE.Vector3().fromBufferAttribute(pos,0);
 const p1=new THREE.Vector3().fromBufferAttribute(pos,1);
 const p2=new THREE.Vector3().fromBufferAttribute(pos,2);
 const normal=new THREE.Vector3().subVectors(p1,p0).cross(new THREE.Vector3().subVectors(p2,p0)).normalize();
 // Find (u=0,v=1) -> (u=1,v=1) for +u and (u=0,v=0) -> (u=0,v=1) for +v.
 const find=(u,v)=>{for(let i=0;i<pos.count;i++)if(Math.abs(uv.getX(i)-u)<1e-4&&Math.abs(uv.getY(i)-v)<1e-4)return new THREE.Vector3().fromBufferAttribute(pos,i);throw Error(`missing uv (${u},${v})`);};
 const uDir=find(1,1).sub(find(0,1)).normalize();
 const vDir=find(0,1).sub(find(0,0)).normalize();
 return {normal,uDir,vDir};
}

const storeAz=VILLAGE_PLACES.store.az*Math.PI/180;
const highwayOutward=new THREE.Vector3(Math.sin(storeAz),0,-Math.cos(storeAz)).normalize();
const worldUp=new THREE.Vector3(0,1,0);
// Standing on Highway 19 looking at the store (-outward), viewer's right is (-outward) x up = up x outward.
const readableRight=new THREE.Vector3().crossVectors(worldUp,highwayOutward).normalize();

function verifyStoreSign({textCalls,rectCalls,signMeshesByPlace,orientation}){
 assert.equal(JUDIQUE_STORE_SIGN_TEXT,'WAYNE’S','store sign constant matches approved name');
 assert.equal(JUDIQUE_STORE_SIGN_TEXT,JUDIQUE_STORE_NAME.toUpperCase(),'store sign matches JUDIQUE_STORE_NAME');
 assert.equal(textCalls.length,1,`exactly one canvas text draw in village (got ${textCalls.length})`);
 assert.equal(textCalls[0].op,'fillText','plain filled lettering');
 assert.equal(textCalls[0].text,'WAYNE’S','sign draws WAYNE’S');
 assert.equal(textCalls[0].fillStyle.toLowerCase(),'#b3262a','sign letters are bold red (#b3262a)');
 assert.match(textCalls[0].font,/^900\s/,'sign uses bold weight');
 assert.ok(rectCalls.some(r=>typeof r.fillStyle==='string'&&r.fillStyle.toLowerCase()==='#f1f0ea'&&r.w===512&&r.h===128),'off-white #f1f0ea 512x128 board background');
 for(const [place,meshes] of Object.entries(signMeshesByPlace)){
  if(place==='store')assert.equal(meshes.length,1,'store has exactly one storeSign mesh');
  else assert.equal(meshes.length,0,`${place} has zero storeSign meshes (other boards stay blank)`);
 }
 assert.ok(orientation.normal.dot(highwayOutward)>0.9,`sign faces Highway 19 (dot=${orientation.normal.dot(highwayOutward).toFixed(3)})`);
 assert.ok(orientation.uDir.dot(readableRight)>0.99,`sign reads left-to-right from Highway 19, not mirrored (dot=${orientation.uDir.dot(readableRight).toFixed(3)})`);
 assert.ok(orientation.vDir.dot(worldUp)>0.9,`sign is upright (dot=${orientation.vDir.dot(worldUp).toFixed(3)})`);
}

const prevDoc=globalThis.document;
const rec=makeCanvasRecorder();
globalThis.document=rec.document;
let desktopOrientation;
try {
 for(const low of [false,true]){
  const signMeshesByPlace={};
  let orientation;
  for(const place of Object.keys(VILLAGE_PLACES)){
   const group=buildPlace(place,site,()=>0,low);
   const model=VILLAGE_PLACES[place];
   for(const d of aimed.filter(d=>d.groundX===model.e&&d.groundY===model.n)){
    assert.equal(d.ground,null,'sample terrain at the model origin');
    const from=adjusted.poles.find(p=>hasPole(p,d));
    const toWorld=(e,n,h)=>{const p=site.world(e,n);return new THREE.Vector3(p.x,h,p.z);};
    const end=toWorld(d.x,d.y,d.height),origin=toWorld(from.x,from.y,6.71);
    // Test the last metre at the wall. The church line passes through a tree crown near the pole.
    const ray=new THREE.Raycaster(origin,end.clone().sub(origin).normalize(),end.distanceTo(origin)-1);
    const [hit]=ray.intersectObject(group,true);
    assert.ok(hit&&hit.point.distanceTo(end)<0.22,place+' service must meet the outside wall, gap '+hit?.point.distanceTo(end));
   }
   // Hit the frontmost material at the actual window height, from outside each building.
   function seen(x,z,dx,dz,y){
    const world=(a,b)=>{const q=site.world(...toMap(VILLAGE_PLACES[place],a,b));return new THREE.Vector3(q.x,y,q.z);};
    const origin=world(x,z),ray=new THREE.Raycaster(origin,world(x+dx,z+dz).sub(origin).normalize());
    const [hit]=ray.intersectObject(group,true);
    assert.ok(hit,place+' visible at '+[x,z,y]);
    return new THREE.Color().fromBufferAttribute(hit.object.geometry.attributes.color,hit.face.a).getHex();
   }
   if(place==='fireHall'){
    for(const x of [13.2,8.4,3.6,-1.2]){
     for(const offset of [-1.42,-0.47,0.47,1.42])assert.equal(seen(x+offset,-16,0,1,1.98),0x263443,'four lights across each bay');
     assert.equal(seen(x,-16,0,1,2.66),0xe1e3e5,'door panel');
    }
    for(const x of [-10.21,-9.19])assert.equal(seen(x,-16,0,1,1.63),0x263443,'glazed entrance');
   }
   if(place==='metalHall'){
    for(const z of [-1.65,0,1.65])assert.equal(seen(22,z,-1,0,1.93),0x263443,'low lobby');
    assert.equal(seen(6.2,12,0,-1,3.03),0x263443,'side loading door');
   }
   if(place==='mansard')for(const x of [-3.4,0,3.4])for(const dx of [-0.36,0.36]){
    assert.equal(seen(x+dx,6,0,-1,2.88),0xa3aab0,'three pairs of windows face the highway');
   }
   if(place==='garage')for(const x of [8.62,7.16,5.7])assert.equal(seen(x,-10,0,1,2.14),0x475868,'shop windows face south');
   if(place==='shop'||place==='workshop'){
    assert.equal(group.children.length,1,place+' shares one painted mesh');
    const mesh=group.children[0], pos=mesh.geometry.attributes.position;
    assert.ok(pos.count/3<800,place+' stays below 800 triangles');
    const p=VILLAGE_PLACES[place], a=p.az*Math.PI/180;
    const tops=[];
    for(let i=0;i<pos.count;i++){
     const dx=pos.getX(i)+manifest.village[0]-p.e, dn=manifest.village[1]-pos.getZ(i)-p.n;
     const u=dx*Math.sin(a)+dn*Math.cos(a), across=dx*Math.cos(a)-dn*Math.sin(a);
     if(pos.getY(i)>3.5)tops.push({u,across,y:pos.getY(i)});
    }
    if(place==='workshop')for(const z of [-1.55,-0.52,0.52,1.55])for(const y of [1.75,2.43]){
     assert.equal(seen(16,z,-1,0,y),0x1d2427,'eight clear lights in the vault door');
    }
    if(place==='shop')assert.ok(tops.some(t=>t.u>5.5&&Math.abs(t.across)<0.1&&t.y>8),'shop ridge projects over road-facing gable');
    else assert.ok(tops.some(t=>Math.abs(t.across)>1&&t.y>4)&&tops.some(t=>Math.abs(t.across)<0.1&&t.y>4.5),'workshop has curved shoulders and a central crown');
   }
   if(['church','mansard','garage','fieldHouse','metalHall','fireHall'].includes(place)){
    const snowy=buildPlace(place,site,()=>0,low,true);
    const liveSummer=buildPlace(place,site,()=>0,low,true,undefined,false);
    const vertices=g=>g.children.reduce((sum,m)=>sum+m.geometry.attributes.position.count,0);
    const colours=place==='garage'?[0x52633c,0x405939,0x64783e,0x596b3d]:[place==='church'?0x829038:0x52692e];
    const hasLeaves=(g,foliage)=>g.children.some(m=>{
     const c=m.geometry.attributes.color;
     for(let j=0;j<c.count;j++)if(Math.abs(c.getX(j)-foliage.r)+Math.abs(c.getY(j)-foliage.g)+Math.abs(c.getZ(j)-foliage.b)<1e-5)return true;
     return false;
    });
    for(const [i,colour] of colours.entries()){
     const foliage=new THREE.Color(colour);
     assert.equal(hasLeaves(snowy,foliage),false,place+' omits summer foliage in winter');
     const leafy=place==='church'||(place==='garage'&&(!low||i<2))||(place==='mansard'&&!low);
     assert.equal(hasLeaves(liveSummer,foliage),leafy,place+' shows the expected leaves in summer');
    }
    assert.equal(vertices(liveSummer),vertices(group),place+' live weather can still have summer foliage');
    for(const g of [snowy,liveSummer])for(const m of g.children){
     const a=m.geometry.attributes;
     assert.equal(a.snowHeight.count,a.position.count);
     m.geometry.dispose();
    }
   }
   const signs=[];
   group.traverse(o=>{if(o.isMesh&&o.name.endsWith('-storeSign'))signs.push(o);});
   signMeshesByPlace[place]=signs;
   if(place==='store'){orientation=measureSignOrientation(signs[0]);if(!low)desktopOrientation=orientation;}
   group.traverse(o=>{if(o.isMesh)o.geometry.dispose();});
  }
  let yardTriangles=0,outerTriangles=0;
  for(const name of yardNames){
   const summer=buildPlace(name,site,()=>0,low),winter=buildPlace(name,site,()=>0,low,true);
   const mesh=summer.children[0],snow=winter.children[0].geometry.attributes;
   assert.equal(summer.children.length,1,name+' one merged mesh');
   assert.equal(winter.children.length,1);
   const count=mesh.geometry.attributes.position.count;
   if(outerYards.includes(name))outerTriangles+=count/3;
   else yardTriangles+=count/3;
   const birch=YARDS[name].items.some(p=>p.kind==='paperBirch');
   if(birch)assert.ok(count>snow.position.count,name+' loses its birch leaves in winter');
   else assert.equal(count,snow.position.count,name+' keeps yard structures in winter');
   assert.equal(snow.snowHeight.count,snow.position.count);
   assert.ok(snow.snowHeight.array.some(h=>h>2)&&snow.snowHeight.array.some(h=>h===0));
   for(const attributes of [mesh.geometry.attributes,snow])for(const a of Object.values(attributes))assert.ok(a.array.every(Number.isFinite));
   for(const key of YARDS[name].buildings){
    const model=HOUSES[key];
    if(!model.wire)continue;
    const drop=aimed.find(d=>d.groundX===model.e&&d.groundY===model.n);
    assert.ok(drop&&drop.ground===null,key+' local ground anchor');
    const pole=adjusted.poles.find(p=>hasPole(p,drop));
    const pt=(e,n,h)=>{const p=site.world(e,n);return new THREE.Vector3(p.x,h,p.z);};
    const end=pt(drop.x,drop.y,drop.height),origin=pt(pole.x,pole.y,6.71);
    const ray=new THREE.Raycaster(origin,end.clone().sub(origin).normalize(),end.distanceTo(origin)-1);
    const hit=ray.intersectObject(summer,true)[0];
    assert.ok(hit&&hit.point.distanceTo(end)<0.22,key+' drop reaches the wall, gap '+hit?.point.distanceTo(end));
   }
   mesh.geometry.dispose();winter.children[0].geometry.dispose();
  }
  console.log(low?'LOW':'desktop','yard triangles',yardTriangles,'outer roads',outerTriangles);
  assert.ok(outerTriangles<=(low?750:1300),'outer road budget');
  assert.ok(yardTriangles<=(low?4650:9200),'yard budget');
  verifyStoreSign({textCalls:rec.textCalls,rectCalls:rec.rectCalls,signMeshesByPlace,orientation});
 }
 // Direct drawStoreSign check with a fresh canvas context.
 const direct=makeCanvasRecorder();
 drawStoreSign(direct.document.createElement('canvas').getContext('2d'),512,128);
 assert.equal(direct.textCalls.length,1);
 assert.equal(direct.textCalls[0].text,'WAYNE’S');
 assert.equal(direct.textCalls[0].fillStyle.toLowerCase(),'#b3262a');
} finally {
 if(prevDoc===undefined)delete globalThis.document;
 else globalThis.document=prevDoc;
}

// Negative controls: prove the new assertions fail when the sign is wrong, mirrored, or another board gets words.
const goodState={
 textCalls:[{op:'fillText',text:'WAYNE’S',fillStyle:'#b3262a',font:'900 94.72px "Arial Black", sans-serif',x:256,y:69}],
 rectCalls:[{fillStyle:'#f1f0ea',x:0,y:0,w:512,h:128}],
 signMeshesByPlace:{church:[],music:[],hall:[],mansard:[],store:[{}],garage:[]},
 orientation:desktopOrientation,
};
verifyStoreSign(goodState);
const badCases=[
 ['wrong store text',()=>verifyStoreSign({...goodState,textCalls:[{...goodState.textCalls[0],text:'WRONG NAME'}]})],
 ['blank store sign',()=>verifyStoreSign({...goodState,textCalls:[]})],
 ['second board with words',()=>verifyStoreSign({...goodState,textCalls:[goodState.textCalls[0],{...goodState.textCalls[0],text:'ICE'}]})],
 ['wrong letter colour',()=>verifyStoreSign({...goodState,textCalls:[{...goodState.textCalls[0],fillStyle:'#000000'}]})],
 ['mirrored sign orientation',()=>verifyStoreSign({...goodState,orientation:{...desktopOrientation,uDir:desktopOrientation.uDir.clone().negate()}})],
 ['sign mesh on another place',()=>verifyStoreSign({...goodState,signMeshesByPlace:{...goodState.signMeshesByPlace,garage:[{}]}})],
 ['source adds fillText on another board',()=>verifyVillageSource(villageSource.replace('function garage(k: Kit): void {','function garage(k: Kit): void {\n  // mock fillText("ICE")'))],
 ['source puts storeSign on garage',()=>verifyVillageSource(villageSource.replace("k.box(1.91, 1.6, 0.21, 0, g + 3.65, 0, C.navy);","k.box(1.91, 1.6, 0.21, 0, g + 3.65, 0, C.navy, { tex: 'storeSign' });"))],
 ['source adds ICE literal',()=>verifyVillageSource(villageSource+"\nconst bad = 'ICE';\n")],
];
for(const [label,fn] of badCases){
 assert.throws(fn,`negative control must fail: ${label}`);
}

console.log(`PASS judique-village: 10 baked records replaced, ${site.solids.length} solids at least ${worst.toFixed(2)} m off every carriageway, ${counts['cemetery-14a82b80c872:open']} open and ${counts['cemetery-3d9dfda0d9e5:hedge']} hedge cemetery segments, WAYNE’S store sign verified (${badCases.length}/${badCases.length} negative controls failed as expected)`);
