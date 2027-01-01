// Bundle with esbuild (tools/check-judique-village.sh), then run from the repository root.
// The heart of Judique (the project brief): the site's rules against the baked land, no data change.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import {APRONS,JudiqueVillageSite, CORNER_SLACK, VILLAGE_PLACES, VILLAGE_ITEMS, CHURCH_WALL, toMap, yardAnchor, yardPoints} from '../web/src/judique-village-site.ts';
import {HOUSES, YARDS, approachTrees, mapPoint, outerYards, yardNames, yardDrives} from '../web/src/judique-village-yards.ts';
import {JUDIQUE_STORE_NAME} from '../web/src/judique-counter-rules.ts';
import {JudiqueVillage, JUDIQUE_STORE_SIGN_TEXT, buildPlace, drawStoreSign} from '../web/src/judique-village.ts';
import {ROAD_EDGES, HEDGE_THICK, drawnSolids, edgeKind, fenceSegments, fenceSolids, nearestPoint, distance} from '../web/src/cemetery-rules.ts';
import {ChurchSite, CHURCH_LANE, laneDistance} from '../web/src/church-site.ts';
import {pushOut} from '../web/src/parked.ts';
import {Paved} from '../web/src/paved.ts';
import {railPoint} from '../web/src/guardrail-rules.ts';
import {paintShapes} from '../web/src/road-paint-rules.ts';
import {RoadPaint} from '../web/src/road-paint.ts';
import {resolveObservedSigns} from '../web/src/road-signs.ts';
const read=file=>JSON.parse(readFileSync(file));
const manifest=read('data/baked/areas/judique/manifest.json'),site=new JudiqueVillageSite(manifest.village);
const baked=read('data/baked/areas/judique/buildings.json').buildings,roads=read('data/baked/areas/judique/roads.json').roads;
const rawProps=read('data/baked/areas/judique/props.json'),adjusted=site.adjustProps(rawProps);
assert.equal(adjusted.mailboxes,rawProps.mailboxes);
assert.equal(adjusted.communityBoxes,rawProps.communityBoxes);
const fieldLine=[[617651.55,5081490.76],[617684.58,5081438.16],[617724.65,5081382.09],[617767.76,5081323.13]];
const bend={1:[617032.6,5081513.7],2:[617035.8,5081442.6],3:[617037.7,5081400.9],4:[617043.8,5081320],5:[617051.4,5081248]};
const inserted=[[1.5,617031.9,5081482.6],[3.5,617040.2,5081360.85],[3.75,617043.5,5081339.9],[4.5,617047.9,5081287]];
const coveLine=adjusted.poles.filter(p=>p.road===5);
const oldCove=rawProps.poles.filter(p=>p.road===5);
assert.deepEqual(coveLine.map(p=>[p.n,p.light,p.transformer]),oldCove.map(p=>[p.n,p.n===1||p.light,p.transformer]));
assert.deepEqual(coveLine.slice(15),oldCove.slice(15),'keep the breakwater poles');
assert.deepEqual(site.adjustProps({poles:oldCove.slice(0,-1)}).poles,oldCove.slice(0,-1),'no moves on a partial cove survey');
const highway = list => list.filter(p => p.road === 39);
const south = highway(adjusted.poles), was = highway(rawProps.poles);
assert.deepEqual(south.map(p => [p.n,p.light,p.transformer]), was.map(p => [p.n,p.light,p.transformer]));
assert.deepEqual(south.slice(7),was.slice(7),'preserve the garage and remaining highway poles');
assert.deepEqual(south.slice(0,7).map(p => p.extension), [0,0,2.8,0,0,0,2.45]);
for (const poles of [was.slice(0,8), was.filter(p => p.n !== 4), was.map(p => p.n === 3 ? {...p,x:p.x+1} : p), south])
  assert.deepEqual(site.adjustProps({poles}).poles, poles, 'keep a partial, changed or adjusted highway approach');
const shorePoles=ps=>ps.filter(p=>p.road===104);
const shoreBefore=shorePoles(rawProps.poles), shoreAfter=shorePoles(adjusted.poles);
assert.deepEqual(adjusted.poles.slice(0,rawProps.poles.length).map(p=>[p.road,p.n]),rawProps.poles.map(p=>[p.road,p.n]));
assert.ok(!adjusted.serviceDrops.some(d=>d.road===104&&d.n>=31&&d.n<=36),'no service drops on the crossing');
const tide=[[615899.36,5085158.58],[615931.5,5085103.13],[615964.36,5085045.9],
 [616002.81,5084996.02],[616054.54,5084963.65],[616108.03,5084932.31]];
const leads=[[615589.6,5086003.6],[615630.6,5085945.2],[615675.7,5085884.8],[615702.2,5085827.2],
 [615719.1,5085763.1],[615730.7,5085699.6],[615742.1,5085635.4],[615752.8,5085567],
 [615757.2,5085507.4],[615759.9,5085440.7],[615769.9,5085378.8]];
const shoreAt=n=>leads[n-16]??tide[n-31];
assert.deepEqual(shoreAfter,shoreBefore.map(p=>{
 const pos=shoreAt(p.n);
 return pos?{...p,x:pos[0],y:pos[1],transformer:p.n===17||p.transformer}:p;
}));
for(const poles of [shoreAfter,shoreBefore.slice(1),shoreBefore.map(p=>p.n===31?{...p,x:p.x+1}:p)])
 assert.deepEqual(site.adjustProps({poles}).poles,poles,'retain incomplete, moved or adjusted Shore Road lines');
for(let i=16;i<=37;i++)assert.ok(distance([shoreAfter[i-1].x,shoreAfter[i-1].y],[shoreAfter[i].x,shoreAfter[i].y])<77);
const atTurn=p=>(p.road===40&&p.n===70)||(p.road===14&&p.n===0);
const pins=rawProps.poles.filter(atTurn), moved=adjusted.poles.filter(atTurn);
assert.equal(pins.length,2);
assert.deepEqual(moved,pins.map(p=>p.road===14
 ?{...p,x:618110.8,y:5074154.8,light:true,heading:218,wireHeading:90}
 :{...p,x:618071.3,y:5074125.4,extension:.35}));
for(const p of moved){
 const near=adjusted.poles.filter(q=>p.road===q.road&&Math.abs(p.n-q.n)===1);
 assert.equal(near.length,p.road===14?1:2);
 for(const q of near)assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<80,'retain the spans across the turn');
}
assert.ok(!adjusted.serviceDrops.some(atTurn));
for(const poles of [moved,...pins.map(p=>[p]),...pins.map(p=>pins.map(q=>q===p?{...q,x:q.x+1}:q))])
 assert.deepEqual(site.adjustProps({poles}).poles,poles,'move the corner lamp and highway pole together or leave both');
const mountainLine={
 24:{6:[629428.75,5074211.27], 7:[629399.61,5074257.92], 8:[629360.28,5074321.88], 9:[629315.83,5074379.02], 10:[629258.84,5074429.23], 13:[629107.01,5074560.41], 14:[629057.99,5074617.17], 15:[629008.32,5074674.69], 16:[628958.69,5074732.55]},
 25:{1:[628847.81,5074937.56], 2:[628828.14,5074999.59], 3:[628797.73,5075053.76], 4:[628739.98,5075094.84]},
};
const upperPoles=rawProps.poles.filter(p=>p.road===24||p.road===25);
const worked=adjusted.poles.filter(p=>p.road===24||p.road===25);
for(const line of [upperPoles.filter(p=>p.road!==25),worked,upperPoles.map(p=>p.road===24&&p.n===10?{...p,x:p.x+1}:p)]){
 assert.deepEqual(site.adjustProps({poles:line}).poles,line,'move both mountain lines only on a matching survey');
}
assert.deepEqual(worked.filter(p=>p.light).map(p=>[p.road,p.n]),[[24,7],[24,13],[25,1]]);
assert.deepEqual(worked.filter(p=>p.transformer).map(p=>[p.road,p.n]),[[24,0],[24,7],[24,9],[24,13],[24,16],[25,1],[25,7]]);
assert.deepEqual(worked.filter(p=>p.extension).map(p=>[p.road,p.n,p.extension]),
 [[24,8,.52],[24,9,.52],[24,14,1.72],[24,16,1.68],[25,2,1.14],[25,3,1.17],[25,4,.99],[25,5,1.11]]);
for(const id of [24,25]){
 const run=worked.filter(p=>p.road===id);
 for(const [i,p] of run.entries()) {
  assert.equal(p.n,i);
  if(i)assert.ok(distance([p.x,p.y],[run[i-1].x,run[i-1].y])<=80,'keep the connection over the turn');
 }
}
const gussieMoves={1:[619313.16,5083903.23],9:[619281.64,5084424.99],14:[619197.34,5084726.68]};
const spurPoles=adjusted.poles.filter(p=>p.road===29);
assert.equal(spurPoles.length,18);
for (const [i,p] of spurPoles.entries()){
 assert.equal(p.n,i);
 if(i)assert.ok(distance([p.x,p.y],[spurPoles[i-1].x,spurPoles[i-1].y])<80,'whole line across Hillsdale');
}
assert.ok(spurPoles[9].light && spurPoles[14].transformer && !spurPoles[13].transformer && spurPoles[13].extension===.69);
const oldSpur=rawProps.poles.filter(p=>p.road===29);
for(const poles of [oldSpur.slice(1), oldSpur.map(p=>p.n===14?{...p,x:p.x+1}:p),spurPoles])
 assert.deepEqual(site.adjustProps({poles}).poles,poles,'preserve a different pole run at the fork');
const oldIntervale=rawProps.poles.filter(p=>p.road===91);
const intervalePoles=adjusted.poles.filter(p=>p.road===91);
assert.equal(intervalePoles.length,33);
for(const [n,p]of intervalePoles.entries()){
 assert.equal(p.n,n);
 if(n)assert.ok(distance([p.x,p.y],[intervalePoles[n-1].x,intervalePoles[n-1].y])<62,'retain each span on Rear Intervale');
}
assert.deepEqual([0,2,19,23,25,32].map(n=>[intervalePoles[n].x,intervalePoles[n].y]),[[617979.4, 5085744.83], [618047.73, 5085815.97], [618688.72, 5086100.26], [618809.9, 5086207.14], [618858.5, 5086295.09], [618799, 5086516]]);
assert.deepEqual(intervalePoles.filter(p=>p.transformer).map(p=>p.n),[0,2,14,23,32]);
assert.deepEqual(intervalePoles.filter(p=>p.extension).map(p=>[p.n,p.extension]),[[2,.94],[24,.71],[25,.71]]);
for(const poles of [oldIntervale.slice(1),oldIntervale.map(p=>p.n===9?{...p,x:p.x+1}:p),intervalePoles])
 assert.deepEqual(site.adjustProps({poles}).poles,poles,'respect an updated or incomplete Intervale line');
assert.deepEqual(site.adjustProps({poles:oldIntervale,serviceDrops:[{road:91,n:20}]}).poles,oldIntervale,
 'do not move a new service away from its pole');
const oldRiverside=rawProps.poles.filter(p=>p.road===102);
const riversidePoles=adjusted.poles.filter(p=>p.road===102);
assert.equal(riversidePoles.length,24);
assert.deepEqual(riversidePoles[0],{...oldRiverside[0],light:true});
assert.deepEqual(riversidePoles.slice(-2),oldRiverside.slice(-2),'keep both posts on the far side of the transfer');
assert.deepEqual([1,7,16,21].map(n=>[riversidePoles[n].x,riversidePoles[n].y]),
 [[630402.33, 5071295.6], [630731.38, 5071212.06], [631124.35, 5070976.49], [631275.63, 5070693.53]]);
for (let i=1;i<riversidePoles.length;i++){
 const a=riversidePoles[i-1], b=riversidePoles[i];
 assert.ok(Math.hypot(b.x-a.x,b.y-a.y)<80,'connect the line past the field and willow');
 assert.equal(b.transformer,oldRiverside[i].transformer);
}
for(const poles of [oldRiverside.slice(1),oldRiverside.map(p=>p.n===16?{...p,x:p.x+1}:p),riversidePoles])
 assert.deepEqual(site.adjustProps({poles}).poles,poles,'preserve another Riverside survey');
const otherLine=p=>p.road!==5 && p.road!==39 && p.road!==91 && p.road!==102;
assert.deepEqual(adjusted.poles.filter(otherLine).map(p=>[p.road,p.n,p.x,p.y]),[...rawProps.poles.filter(otherLine).map(p=>
 p.road===29&&gussieMoves[p.n]?[29,p.n,...gussieMoves[p.n]]:
 mountainLine[p.road]?.[p.n]?[p.road,p.n,...mountainLine[p.road][p.n]]:
 p.road===40&&p.n===70?[40,70,618071.3,5074125.4]:
 p.road===14&&p.n===0?[14,0,618110.8,5074154.8]:
 p.road===104&&shoreAt(p.n)?[104,p.n,...shoreAt(p.n)]:
 p.road===97&&p.n===2?[97,2,617306.32,5081433.13]:
 p.road===61&&bend[p.n]?[61,p.n,...bend[p.n]]:
 p.road===1&&fieldLine[p.n]?[1,p.n,...fieldLine[p.n]]:[p.road,p.n,p.x,p.y]),...inserted.map(p=>[61,...p])],
 'keep every other pole and preserve all the original indices');
const keltic=adjusted.poles.filter(p=>p.road===61).sort((a,b)=>a.n-b.n);
assert.deepEqual(keltic.map(p=>p.n),[0,1,1.5,2,3,3.5,3.75,4,4.5,5,6]);
for(let i=1;i<keltic.length-1;i++){
 const a=keltic[i-1],b=keltic[i];
 assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<80,'no broken span between the bends');
}
for(const poles of [keltic,keltic.filter(p=>Number.isInteger(p.n)&&p.n!==4),
 rawProps.poles.filter(p=>p.road===61).map(p=>p.n===2?{...p,x:p.x+1}:p)])
 assert.deepEqual(site.adjustProps({poles}).poles,poles,'never extend a partial, stale or adjusted run');
const lanePoles=adjusted.poles.filter(p=>p.road===1);
assert.deepEqual(lanePoles.map(p=>p.n),[0,1,2,3,4]);
for(let i=1;i<lanePoles.length;i++){
 const a=lanePoles[i-1],b=lanePoles[i];
 assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<80,'no break in the run to the bend');
}
const staleLane=rawProps.poles.filter(p=>p.road===1).map(p=>p.n===2?{...p,x:p.x+1}:p);
assert.deepEqual(site.adjustProps({poles:staleLane}).poles,staleLane,'a changed pole leaves the whole lane as surveyed');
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
assert.deepEqual(adjusted.poles.filter((p,i)=>p!==rawProps.poles[i]&&otherLine(p)&&!atTurn(p)&&p.road!==104&&p.road!==29&&!mountainLine[p.road]).map(p=>[p.light,p.transformer]),
 [[false,false],[true,false],[false,true],[true,true],[false,false],[true,true],[true,false],[true,false],[false,true],[false,false],[false,true],
  [false,false],[false,true],[false,false],[false,false]]);
const aimed=adjusted.serviceDrops.filter((d,i)=>d!==rawProps.serviceDrops[i]);
assert.deepEqual(aimed.map(d=>d.building).sort((a,b)=>a-b),[1,2,8,10,19,65,74,92,184,219,236,249,251,259,267,277,283,291,294,299,303,306,318,327,328,351,426,428,439,536,646,787,797,884,887,905,906,909,922,925,934,941,943,945,947,948,951,952,958,962,972,982,988,1016,1020,1035,1091]);
assert.deepEqual(adjusted.serviceDrops.map(d=>[d.building,d.road,d.n]),rawProps.serviceDrops.map(d=>
 [d.building,d.road,d.building===306?1.5:d.building===922?3.5:d.n]),'only the two obstructed spans change pole');
const lead = aimed.find(d=>d.building===74);
const gable = baked.find(b=>b.id===74), angle = gable.axisDeg*Math.PI/180;
assert.ok(Math.hypot(lead.x-gable.x-Math.sin(angle)*gable.length/2,
 lead.y-gable.y-Math.cos(angle)*gable.length/2)<.02 && lead.height<gable.ridge && lead.height>gable.eave,
 'the west drop ends high on the gable above the track');
for(const d of adjusted.serviceDrops.filter(d=>d.road===61))
 assert.equal(keltic.filter(p=>hasPole(p,d)).length,1,'Keltic service has one pole');
const staleKeltic=site.adjustProps({...rawProps,poles:rawProps.poles.filter(p=>p.road!==61||p.n!==5)});
assert.deepEqual(staleKeltic.serviceDrops.map(d=>d.n),rawProps.serviceDrops.map(d=>d.n),'never send a wire to an absent pole');

// 1. Exactly the six surveyed boxes (ten records with their wings) are replaced, by position, whatever their IDs.
const gone=baked.filter(b=>!site.buildings(baked).includes(b)).map(b=>b.id).sort((a,b)=>a-b);
assert.deepEqual(gone,[4,8,10,42,65,958,1115,1116,1118,1119]);
const renumbered=baked.map(b=>({...b,id:b.id+5000,...(b.buildingId===undefined?{}:{buildingId:b.buildingId+5000})}));
assert.deepEqual(site.buildings(renumbered).map(b=>[b.x,b.y]),site.buildings(baked).map(b=>[b.x,b.y]));
// The additional sites remain properties. Only their generic drawing leaves the scene.
const display=site.buildings(baked,true);
assert.deepEqual(baked.filter(b=>!display.includes(b)).map(b=>b.id).sort((a,b)=>a-b),[1,2,11,19,20,30,40,92,134,139,184,219,236,249,251,252,259,267,268,272,277,283,289,291,294,299,303,306,318,327,328,338,351,426,428,439,531,536,540,646,729,743,755,786,787,788,797,875,883,884,887,894,904,905,906,909,925,934,935,938,941,943,945,947,948,951,952,962,972,982,984,988,996,1001,1016,1020,1035,1078,1091,1120]);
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

// 2. Cover the entire road file, including access lanes well beyond the village.
// Index each segment in all 32 m squares within reach of the largest clearance test.
const cells = new Map();
const tile = x => Math.floor(x/32);
for (const r of roads) for (let i=1; i<r.pts.length; ++i) {
 const a=r.pts[i-1], b=r.pts[i], pad=r.halfWidth+5;
 for(let x=tile(Math.min(a[0],b[0])-pad); x<=tile(Math.max(a[0],b[0])+pad); x++)
  for(let y=tile(Math.min(a[1],b[1])-pad); y<=tile(Math.max(a[1],b[1])+pad); y++){
   const id=x+','+y;
   if (!cells.has(id)) cells.set(id,[]);
   cells.get(id).push({r,a,b});
  }
}
const segments=(e,n)=>cells.get(tile(e)+','+tile(n))??[];
const roadGap=(e,n)=>Math.min(...segments(e,n).map(({r,a,b})=>distance([e,n],nearestPoint([e,n],a,b))-r.halfWidth));
const cove=roads.find(r=>r.id===5);
const trunk=roads.find(r=>r.id===39);
for (const p of south.slice(0,7)) {
 const closest=trunk.pts.slice(1).map((b,i)=>{
  const a=trunk.pts[i],q=nearestPoint([p.x,p.y],a,b);
  return {dist:distance([p.x,p.y],q),side:(b[1]-a[1])*(p.x-q[0])-(b[0]-a[0])*(p.y-q[1])};
 }).sort((a,b)=>a.dist-b.dist)[0];
 assert.ok(closest.side<0 && Math.abs(closest.dist-8.4)<.18,'power line follows the west field');
 assert.ok(roadGap(p.x,p.y)>3.5);
 const next=south[p.n===6?8:p.n+1];
 assert.ok(Math.hypot(next.x-p.x,next.y-p.y)<80,'line connects across the garage');
}
for(const p of coveLine.slice(0,15)){
 const here=[p.x,p.y];
 const closest=cove.pts.slice(1).map((b,i)=>{
  const a=cove.pts[i],q=nearestPoint(here,a,b);
  return {dist:distance(here,q),side:(b[1]-a[1])*(p.x-q[0])-(b[0]-a[0])*(p.y-q[1])};
 }).sort((a,b)=>a.dist-b.dist)[0];
 assert.ok(closest.side>0&&Math.abs(closest.dist-5.8)<.15,'wire stays on the wooded side '+p.n);
 assert.ok(roadGap(p.x,p.y)>2,'cove pole clear of trail and roads '+p.n);
 if(p.n)assert.ok(distance(here,[coveLine[p.n-1].x,coveLine[p.n-1].y])<80,'no broken cove wire');
}
for(const p of shoreAfter.filter(p=>shoreAt(p.n)))assert.ok(roadGap(p.x,p.y)>2,'shore pole away from any driveway');
for (const [e,n] of fieldLine) assert.ok(roadGap(e,n)>2, 'pole leaves room on the shoulder');
for(const p of keltic)assert.ok(roadGap(p.x,p.y)>1,'Keltic pole off the road '+p.n);
assert.ok(!baked.some(b=>Math.hypot(b.x-HOUSES.laneMobile.e,b.y-HOUSES.laneMobile.n)<12),'no second home at the lane entrance');
const mobile=HOUSES.birchMobile;
assert.ok(!baked.some(b=>Math.hypot(b.x-mobile.e,b.y-mobile.n)<12),'the separate home has no baked duplicate');
const mobileEnd=toMap(mobile,mobile.rects[0][1],0);
assert.ok(distance(mobileEnd,mapPoint(760.3,1534.6))<.5,'narrow gable faces River Denys Road');
// Exercise the village's contact bounds, not just the low-level list of solids.
for (const [e,n] of [[mobile.e,mobile.n],mapPoint(765.1,1528.3),mapPoint(767.2,1530.8)]) {
 const {x,z}=site.world(e,n);
 const car={x,z,heading:0,vx:0,vz:0,speed:0};
 JudiqueVillage.prototype.resolveSolids.call({site},car);
 assert.ok(Math.hypot(x-car.x,z-car.z)>.1,'contact reaches the last entrance on River Denys Road');
}
// A car just inside the dormer house could be pushed back to the seam
// where the side wing met the end of a narrow collision strip.
{
 const house=HOUSES.loopDormers;
 const [e,n]=toMap(house,6.0605,-4.776);
 const {x,z}=site.world(e,n);
 const car={x,z,heading:350*Math.PI/180,vx:0,vz:0,speed:0};
 JudiqueVillage.prototype.resolveSolids.call({site},car);
 assert.ok(Math.hypot(x-car.x,z-car.z)>1,'push the car away from the inside joint on Shore Road');
 for(const [u,v] of [[7.2,-3.82],[10.86,3.84],[-6.9,5.81],[5.05,-9.87]]) {
  const corner=site.world(...toMap(house,u,v)),body={...corner,heading:0,vx:0,vz:0,speed:0};
  JudiqueVillage.prototype.resolveSolids.call({site},body);
  assert.ok(Math.hypot(corner.x-body.x,corner.z-body.z)>.1,'retain every projecting corner');
 }
}
for(const p of riversidePoles.slice(1))
 assert.ok(roadGap(p.x,p.y)>1.5,'keep poles off Riverside and every track at '+p.n);
const court=YARDS.eastLawns.items.filter(p=>p.kind==='boards');
const lights=YARDS.eastLawns.items.filter(p=>p.kind==='floodlight');
assert.equal(court.length,4);
assert.equal(lights.length,4);
assert.deepEqual(yardAnchor('mapleRise'),mapPoint(13902,-8784));
const pasture=YARDS.mapleRise.items.filter(p=>p.kind==='pasture');
assert.equal(pasture.length,9);
for(const [i,p] of pasture.entries()) {
 if(i)assert.ok(distance(toMap(pasture[i-1],pasture[i-1].half,0),toMap(p,-p.half,0))<.01);
 for(let j=-p.half;j<=p.half;j+=.5)assert.ok(roadGap(...mapPoint(...toMap(p,j,0)))>4,'fence beyond the ditch');
}
const corners=yardPoints('eastLawns');
for(const [i,side] of court.entries()){
 const next=court[(i+1)%court.length],end=toMap(side,side.half,0);
 assert.ok(distance(end,toMap(next,-next.half,0))<.02,'court corners meet');
 assert.ok(corners.some(p=>distance(p,mapPoint(...end))<.001),'check the land at each corner');
}
for(const p of [...court,...lights]){
 const {x,z}=site.world(...mapPoint(p.e,p.n)),car={x,z,heading:0,vx:0,vz:0,speed:0};
 assert.ok(Math.hypot(x-site.centre.x,z-site.centre.z)<site.reach,'inside the contact check');
 pushOut(car,site.solids);
 assert.ok(Math.hypot(x-car.x,z-car.z)>.1,'court fixtures block a car');
}
// One breakaway stop sign per approach. The road-sign renderer owns the post and face.
const signRoads=roads.map(r=>({...r,pts:r.pts.map(q=>{const {x,z}=site.world(...q);return [x,z];})}));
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
assert.ok(YARDS.westDrive.buildings.includes('pondShed'));
assert.ok(!HOUSES.pondShed.replaces);
assert.equal(YARDS.westDrive.items.filter(p=>p.kind==='gardenNet' || p.kind==='screen').length,2);
const marsh=YARDS.flyerMarsh;
assert.deepEqual(marsh.buildings,['marshShelter','marshKiosk']);
assert.ok(marsh.items.some(p=>p.kind==='mast') && marsh.items.some(p=>p.kind==='cairn'));
assert.equal(marsh.items.filter(p=>p.kind==='lectern').length,4);
assert.equal(marsh.items.filter(p=>p.kind==='bench').length,4);
assert.equal(marsh.items.filter(p=>p.kind==='stone').length,2);
assert.equal(marsh.items.filter(p=>p.kind==='splitRail').length,3);
for (const item of marsh.items) {
 for(let i=-item.half;i<=item.half;i+=.1)
   assert.ok(roadGap(...mapPoint(...toMap(item,i,0))) > item.width+.9,'clear of the highway and trail at '+item.kind);
}
const lookout=YARDS.lookoff;
// Cross the opening square to the two ends of the fence.
for(const heading of [-.43,Math.PI-.43])for(let d=-3;d<=3;d+=.25){
 const {x,z}=site.world(618065.45+Math.sin(heading)*d,5071681.6+Math.cos(heading)*d);
 const car={x,z,vx:0,vz:0,speed:0,heading};
 pushOut(car,site.solids);
 assert.equal(Math.hypot(x-car.x,z-car.z),0,'the trail opening remains clear at '+d);
}
assert.deepEqual([HOUSES.shelter.e,HOUSES.shelter.n],[618070.4,5071638.5]);
assert.equal(lookout.items.filter(p=>p.kind==='lectern').length,3);
assert.equal(lookout.items.filter(p=>p.kind==='bench').length,2);
assert.equal(lookout.items.filter(p=>p.kind==='picnic').length,1);
for(const [e,n] of yardPoints('lookoff')){
 const {x,z}=site.world(e,n);
 assert.ok(site.outerBounds.some(([x0,z0,x1,z1])=>x>=x0&&x<=x1&&z>=z0&&z<=z1),'look-off has contacts around the loop');
 assert.ok(e>=618045&&e<618114&&n>5071623&&n<5071692,'look-off stays in the clearing');
}
for(const p of lookout.items.filter(item=>item.kind==='splitRail')){
 for(let i=-p.half;i<=p.half;i+=.25)assert.ok(roadGap(...mapPoint(...toMap(p,i,0)))>3.7,'rails stay well clear of both routes');
}
for(const name of yardNames){
 const anchor=yardAnchor(name);
 for(const [e,n] of yardPoints(name)){
  assert.ok(distance([e,n],anchor)<175,name+' loads before the vehicle reaches the far end on low');
  const {x,z}=site.world(e,n);
  if(Math.hypot(x-site.centre.x,z-site.centre.z)<site.reach-15)continue;
  assert.ok(site.outerBounds.some(([x0,z0,x1,z1])=>x>=x0&&x<=x1&&z>=z0&&z<=z1),name+' can block vehicles on the outer roads');
 }
}
assert.equal(site.keepRoof({x:615634.68,y:5085971.47}),false,'no ghost roof at the old camper');
const chapel = new ChurchSite(manifest.village);
const mountainTrees = site.planting.filter(p=>p.x+manifest.village[0]>630000);
assert.ok(mountainTrees.some(p=>Math.hypot(p.x+manifest.village[0]-630816.6,manifest.village[1]-p.z-5080662.4)<.1));
for(const p of mountainTrees){
 const local=chapel.local(p.x,p.z);
 assert.ok(laneDistance(local.x,local.z)>CHURCH_LANE.half+p.radius,'keep the mown lane open');
 assert.equal(chapel.surface(p.x,p.z),null,'trunks are outside the gravel lot and lawn lane');
 const point=[p.x+manifest.village[0],manifest.village[1]-p.z];
 for(const r of roads)for(let i=1;i<r.pts.length;i++){
  const q=r.pts[i];
  if(Math.abs(point[0]-q[0])>30||Math.abs(point[1]-q[1])>30)continue;
  assert.ok(distance(point,nearestPoint(point,r.pts[i-1],q))>r.halfWidth+p.radius+.7,'clear the church approach and side tracks');
 }
}
assert.equal(site.planting.length,approachTrees.length+yardNames.reduce((n,id)=>n+YARDS[id].planting.length,0));
// Check tree trunks against the same custom footprints and surviving properties the driver sees.
const looks=read('web/src/property-looks/judique.json').overrides;
assert.deepEqual(looks[902].front,{end:true,side:1},'the entrance faces the highway from the east gable');
assert.equal(looks[902].entrance,'front porch');
const hedge=YARDS.gardenLawns.items.filter(p=>p.kind==='hedge');
assert.equal(hedge.length,2,'the clipped hedge returns along the drive');
const hedgeEnd=(p,sign)=>[p.e+sign*p.half*Math.sin(p.az*Math.PI/180),p.n+sign*p.half*Math.cos(p.az*Math.PI/180)];
assert.ok(distance(hedgeEnd(hedge[0],1),hedgeEnd(hedge[1],-1))<1,'both sides meet');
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
 for(const [j,p] of ring.entries()){
  const q=ring[(j+1)%ring.length],steps=Math.ceil(distance(p,q));
  for(let i=0;i<steps;i++){
   const a=p.map((x,k)=>x+(q[k]-x)*i/steps);
   for(const {r,a:start,b:end} of segments(...a)) {
    if(r.name) assert.ok(distance(a,nearestPoint(a,start,end))>=r.halfWidth,'drive crosses '+r.name+' at '+a);
   }
  }
 }
}
// The road paint follows the paved sections only. The broken stripe changes sides on the inland climb.
const paint=read('web/src/observed-road-paint.json').streets;
for(const low of [false,true]){
 const shapes=paintShapes(paint,roads,'judique',low);
 assert.equal(RoadPaint.forArea(roads,'judique',manifest.village,low,'1884'),null);
 assert.equal(shapes.length,paintShapes(paint,[...roads].reverse(),'judique',low).length);
 assert.equal(new Set(shapes.map(s=>s.street)).size,10);
 const gussie=shapes.filter(s=>s.street==='Gussieville Road');
 assert.ok(gussie.length>540 && gussie.every(s=>s.station>=13 && s.station<1113 && s.colour==='yellow' && s.worn));
 assert.equal(gussie.filter(s=>s.station===gussie[0].station).length,2,'double line past the hill');
 assert.equal(paintShapes(paint,roads.filter(r=>r.id===30),'judique',low).length,0);
 const mountain=shapes.filter(s=>s.street==='Glendale Mountain Road');
 const first=mountain.filter(s=>Math.abs(s.baseEnd-1164.87)<.02);
 const last=mountain.filter(s=>Math.abs(s.baseEnd-469.52)<.02);
 assert.equal(first.length+last.length,mountain.length);
 assert.equal(first.length,low?389:673);
 assert.equal(last.length,low?152:269);
 assert.ok(mountain.every(s=>s.colour==='yellow'&&s.worn));
 assert.ok(first.every(s=>s.station>=10 && (s.station<=51.5 || s.station>=69) && s.station<1164));
 assert.ok(last.every(s=>s.station>=1.5 && s.station<468));
 assert.equal(paintShapes(paint,roads.filter(r=>r.id===26||r.id===27),'judique',low).length,0,
  'no stripe over the short deck or on gravel beyond the last turnout');
 const riverside=shapes.filter(s=>s.street==='Riverside Road');
 assert.ok(riverside.length>550&&riverside.every(s=>s.worn&&s.colour==='yellow'&&s.station>11.8&&s.station<1188),
   'centre line from the highway bar to the transfer');
 assert.equal(riverside.filter(s=>s.station===riverside[0].station).length,2);
 assert.equal(paintShapes(paint,roads.filter(r=>[18,77,85,564].includes(r.id)),'judique',low).length,0);
 // On the way out from the highway the broken stripe changes sides
 // at the field, the wooded bend and the last rise. Keep a solid pair
 // over the brook and on the approach to the area crossing.
 const lane=roads.find(r=>r.id===102);
 const stripe=(m,offset)=>{
   const {x,z}=railPoint(lane,m,offset);
   return riverside.some(part=>{
     if (Math.abs(part.station-m)>3) return false;
     const [a,b,c,d]=part.points;
     const mid=(u,v)=>[(u[0]+v[0])/2,(u[1]+v[1])/2];
     return distance([x,z],nearestPoint([x,z],mid(a,d),mid(b,c)))<.03;
   });
 };
 for (const [m,left,right] of [[80,true,true],[101,true,true],[106,true,false],[124,true,false],
     [259,true,false],[273,true,true],[306,true,true],[321,true,true],[332,false,true],[337,true,true],
     [544,true,true],[548,false,true],[550,true,true],[555,true,false],[577,true,true],[593,true,false],
     [625,true,false],[632,true,true],[635,true,false],[637,true,true],[652,true,true],
     [753,true,true],[758,true,true],[764,false,true],[803,true,true],[808,false,true],[844,false,true],
     [849,true,true],[869,true,true],[948,true,true],[952,true,true],[957,true,false],[1001,true,false],
     [1060,true,true],[1066,true,false],[1072,true,true],[1124,true,true],[1183,true,true]]) {
   assert.deepEqual([stripe(m,.115),stripe(m,-.115)],[left,right],'Riverside stripes at '+m);
 }
 const rear=shapes.filter(s=>s.street==='Rear Intervale Road');
 assert.ok(rear.length>900 && rear.every(s=>s.colour==='yellow' && s.worn && s.station>=5.25 && s.station<1958));
 assert.equal(rear.filter(s=>s.station===rear[0].station).length,2);
 const rearLine=roads.find(r=>r.id===91);
 for(const [near,left] of [[480,false],[600,true],[1000,false]]) {
  const n=side=>rear.filter(r=>{
   if(Math.abs(r.station-near)>32)return false;
   const [x,y]=r.points[0],q=rearLine.pts;
   let d=Infinity,sign=0;
   for(let i=1;i<q.length;i++){
    const [a,b]=q[i-1],[e,f]=q[i];
    const delta=distance([x,y],nearestPoint([x,y],q[i-1],q[i]));
    if(delta<d){d=delta;sign=(e-a)*(y-b)-(f-b)*(x-a);}
   }
   return (sign>0)===side;
  }).length;
  assert.ok(n(left)>4 && n(left)<n(!left),'passing side of the paired lines at '+near);
 }
 assert.equal(paintShapes(paint,[{...rearLine,pts:rearLine.pts.slice(0,-1)}],'judique',low).length,0);
 const hill=shapes.filter(s=>s.street==='Chisholm-MacLean Road');
 const east=hill.filter(s=>Math.abs(s.baseEnd-1026.41)<.02);
 const west=hill.filter(s=>Math.abs(s.baseEnd-1697.98)<.02);
 assert.equal(hill.length,west.length+east.length);
 assert.ok(hill.every(s=>s.colour==='yellow'&&s.worn));
 assert.ok(west.length>800&&west.every(s=>s.station>16.6)&&west.some(s=>s.station>1695));
 assert.ok(east.length>400&&east.every(s=>s.station<857),'the line fades before the change to gravel');
 assert.equal(paintShapes(paint,roads.filter(r=>r.id===17),'judique',low).length,0);
 for(const id of [14,15]){
  const road=roads.find(r=>r.id===id);
  assert.equal(paintShapes(paint,[{...road,pts:road.pts.slice(0,-1)}],'judique',low).length,0);
 }
 const shore=shapes.filter(s=>s.street==='Shore Road');
 const causeway=shore.filter(s=>Math.abs(s.baseEnd-3876.73)<.02);
 const approach=shore.filter(s=>Math.abs(s.baseEnd-239.65)<.02);
 assert.ok(causeway.length>1000&&approach.length>100&&shore.length===causeway.length+approach.length);
 assert.ok(causeway.every(s=>s.colour==='yellow'&&s.worn&&s.station>120.08),'only the Judique side of the seam');
 assert.ok(causeway.some(s=>s.station>=2509&&s.station<=2512)&&
   !causeway.some(s=>s.station>2513&&s.station<2517),'broken line on the long straight');
 const stop=approach.filter(s=>s.colour==='white');
 assert.equal(stop.length,0,'the flared exit owns the whole Shore stop bar');
 assert.ok(approach.filter(s=>s.colour==='yellow').every(s=>s.worn&&s.station<232));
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
   [617645,5081413,1],[617649,5081389,0],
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
 // Gravel reaches the shoulder without cutting across Riverside Road.
 // The bend and the entrance must stay clear of trees in both terrain passes.
 for(const [e,n] of [[14259,-9233],[14265,-9231],[14275,-9229],[14285,-9227],[14293,-9229]]){
  const pt=mapPoint(e,n), {x,z}=site.world(...pt);
  assert.equal(await classAt(...pt),2,'gravel on the last turn off Riverside at '+pt);
  assert.ok(site.clear.some(([a,b,c,d])=>x>=a&&x<=c&&z>=b&&z<=d),'clear the uphill bend at '+pt);
 }
 for(const [e,n] of [[14253,-9235],[14269,-9223],[14281,-9235],[14299,-9229]])
  assert.equal(await classAt(...mapPoint(e,n)),0,'keep the road and both sides of the drive unchanged');
 for(const [e,n] of [[1681,3649],[1681,3631],[1681,3621],[1685,3605],[1685,3599]])
  assert.equal(await classAt(...mapPoint(e,n)),2,'gravel up the side of the Hillsdale lawn');
 for(const [e,n] of [[1673,3651],[1665,3639],[1673,3619]])
  assert.equal(await classAt(...mapPoint(e,n)),0,'mown ground around the shrubs');
 for(const [e,n] of [[2295,4287],[2283,4313],[2292,4342],[2299,4413],[2287,4439],[2263,4501],[2207,4837]])
  assert.equal(await classAt(...mapPoint(e,n)),2,'Gussieville gravel arm at '+[e,n]);
 for(const [e,n] of [[2217,4594],[2228,4587],[2177,4711],[2163,4718]])
  assert.equal(await classAt(...mapPoint(e,n)),1,'Gussieville paved arm at '+[e,n]);
 for(const [e,n] of [[13412,-8685],[13415,-8677],[13721,-8788],[13840,-8806],[13849,-8799]])
  assert.equal(await classAt(...mapPoint(e,n)),0,'no parking lot over a Riverside gravel arm');
 for(const [e,n] of [[1702,6105],[1705,6100],[1711,6095],[2280,3844],[2285,3843]])
  assert.equal(await classAt(...mapPoint(e,n)),0,'remove old patches of asphalt over the Gussieville forks');
 for(const [e,n] of [[1047,5787],[1057,5775]])
  assert.equal(await classAt(...mapPoint(e,n)),1,'paving at the blue hip');
 for(const [e,n] of [[1538,6059],[1546,6087],[1585,6079],[1800,6223],[1685,6117],[1731,6117]])
  assert.equal(await classAt(...mapPoint(e,n)),2,'gravel on the loop and outer openings');
 for(const [e,n] of [[1557,6077],[1677,6116],[1795,6212]])
  assert.equal(await classAt(...mapPoint(e,n)),0,'retain the grass or ditch');
 for(const p of [...intervalePoles,...rawProps.mailboxes.filter(p=>p.x>=618001&&p.x<619000&&p.y>5085760)])
  assert.equal(await classAt(p.x,p.y),0,'keep mailbox and pole out of the opening');
 for(const p of spurPoles)assert.equal(await classAt(p.x,p.y),0,'pole kept out of the drive on Gussieville');
 // Keep each mountain driveway to one side of its delivery point.
 for(const [e,n] of [[12465,-6047],[12184,-5488],[12140,-5449],[12071,-5369],[11967,-5249]])
  assert.equal(await classAt(...mapPoint(e,n)),2,'gravel at the mountain entrance '+[e,n]);
 const mountainBoxes=rawProps.mailboxes.filter(p=>p.x>628960&&p.x<629185&&p.y>5074495&&p.y<5074750);
 assert.equal(mountainBoxes.length,4);
 for(const p of mountainBoxes)assert.equal(await classAt(p.x,p.y),0,'keep the delivery point clear of the gravel');
 // Test all asphalt samples across the surveyed mill entrance, including both corners.
 for(let e=618515;e<=618541;e+=2)for(let n=5074215;n<=5074237;n+=2){
  assert.equal(await classAt(e,n),0,'the lot does not paint over the gravel at '+[e,n]);
 }
 for(const p of keltic.filter(p=>p.n>=1&&p.n<=5)){
  assert.equal(await classAt(p.x,p.y),0,'Keltic pole outside drive '+p.n);
 }
 for(const p of coveLine.slice(0,15))assert.equal(await classAt(p.x,p.y),0,'cove pole off the driveway '+p.n);
 for(const p of south.slice(0,7))assert.equal(await classAt(p.x,p.y),0,'field pole off the driveway '+p.n);
 for(const [e,n] of [[159,1120],[155,1119],[149,1118],[141,1117]])
  assert.equal(await classAt(...mapPoint(e,n)),1,'the paved drive reaches the north side of the house');
 for(const [e,n] of [[757.6,1528.1],[753.6,1534.9],[750.6,1542.4],[731.4,1500.3],[732.8,1492.5],[762.8,1510.1],[767.3,1496.9]])
  assert.equal(await classAt(...mapPoint(e,n)),2,'curved gravel drives reach the three homes');
 for(const [e,n] of [[159,1116],[155,1123],[142,1111],[124,1104]])
  assert.equal(await classAt(...mapPoint(e,n)),0,'no driveway on the neighbouring grass or house');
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
  }else if(p.kind==='hedge'||p.kind==='fence'||p.kind==='boards'){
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
   if(name==='lookoff'){
    console.log('Look-off triangles',count/3);
    assert.ok(count/3 <= (low?640:1450),'one mesh for the shelter, furniture and fence');
   } else if(name==='westGables'||name==='westDrive'||name==='dormerLawn'){
    console.log(name,'triangles',count/3);
    assert.ok(count/3<=(low?395:670),'one mesh for each west lawn');
   } else if(['forkLawn','mapleLawn','pineDrive','stallDrive','lastGable'].includes(name)){
    console.log(name,'triangles',count/3);
    assert.ok(count/3<=(low?375:590),'one mesh for each mountain clearing');
   } else if(name==='moidartLawn'||name==='mapleRise'){
    console.log(name,'triangles',count/3);
    assert.ok(count/3<=(low?375:590),'one house and pasture mesh per branch');
   } else if(['intervaleSpruce','intervaleLoop','intervaleStone'].includes(name)){
    console.log(name,'triangles',count/3);
    assert.ok(count/3<=(low?370:570),'one mesh for each opening on Rear Intervale');
   } else if(['twoGables','brickHill','chimneyLawn','cedarDrive','lastHip'].includes(name)){
    console.log(name,'triangles',count/3);
    assert.ok(count/3<=(low?375:590),'one mesh for each Gussieville group');
   } else if(name==='flyerMarsh'){
    console.log('Marsh turnout triangles',count/3);
    assert.ok(count/3 <= (low?630:1210),'one mesh at the marsh');
   } else if(name==='glendaleParish'||name==='glendaleField'){
    console.log(name,'triangles',count/3);
    assert.ok(count/3 <= (low?470:760),'one compact mesh for '+name);
   } else if(['standDrive','porchLawn','westEaves','bayLawn'].includes(name)){
    console.log(name,'triangles',count/3);
    assert.ok(count/3<=(low?215:440),'one road-facing batch at '+name);
   } else if(name==='westClearing'){
    console.log('Red gable and birch triangles',count/3);
    assert.ok(count/3 <= (low?215:440),'one mesh for the shed and birch');
   } else if(name==='glendaleLoop'||name==='riversideBank'){
    console.log(name,'triangles',count/3);
    assert.ok(count/3 <= (low?235:350),'single house group on the bank at '+name);
   } else if(name==='cornerSpruce'){
    console.log('Corner house and shed triangles',count/3);
    assert.ok(count/3 <= (low?260:430),'corner house and shed in one mesh');
   } else if(['shorePeaks','shoreGarden','shoreReturn','shoreWhite','shoreCrest','shoreField','shoreBirches'].includes(name)){
    console.log(name,'triangles',count/3);
    assert.ok(count/3 <= (low?375:590),'one mesh for the nearby Shore houses');
   } else if(name==='shoreDrive'){
    console.log('Shore Road triangles',count/3);
    assert.ok(count/3 <= (low?440:800),'one remote Shore Road mesh');
   } else if(name==='hillGarden'){
    console.log('Hillsdale garden triangles',count/3);
    assert.ok(count/3 <= (low?260:430),'the three roof sections and yard share one draw');
   } else if(outerYards.includes(name))outerTriangles+=count/3;
   else yardTriangles+=count/3;
   const birch=YARDS[name].items.some(p=>p.kind==='paperBirch');
   if(birch)assert.ok(count>snow.position.count,name+' loses its birch leaves in winter');
   else assert.equal(count,snow.position.count,name+' keeps yard structures in winter');
   assert.equal(snow.snowHeight.count,snow.position.count);
   assert.ok(snow.snowHeight.array.some(h=>h>2)&&snow.snowHeight.array.some(h=>h===0));
   for(const attributes of [mesh.geometry.attributes,snow])for(const a of Object.values(attributes))assert.ok(a.array.every(Number.isFinite));
   // Follow the dip in each Keltic lead. The last metre alone cannot detect an earlier roof crossing.
   if(name==='kelticBend'||name==='kelticSouthLawns'){
    for(const d of adjusted.serviceDrops.filter(d=>d.road===61)){
     const p=keltic.find(p=>hasPole(p,d)),angle=(p.wireHeading??p.heading)*Math.PI/180;
     const from=site.world(p.x-.38*Math.cos(angle),p.y+.38*Math.sin(angle)),to=site.world(d.x,d.y);
     const dip=Math.min(.65,.018*Math.hypot(d.x-p.x,d.y-p.y));
     const point=t=>new THREE.Vector3(from.x+t*(to.x-from.x),6.71+t*(d.height-6.71)-4*t*(1-t)*dip,from.z+t*(to.z-from.z));
     for(let i=0;i<10;i++){
      const a=point(i/10),b=point((i+1)/10);
      const ray=new THREE.Raycaster(a,b.clone().sub(a).normalize(),0,a.distanceTo(b));
      for(const hit of ray.intersectObject(summer,true))
       assert.ok(hit.point.distanceTo(point(1))<.22,'service to '+d.building+' crosses a Keltic building');
     }
    }
   }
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
 ['source adds fillText on another board',()=>verifyVillageSource(villageSource.replace('function garage(k: Kit, site: JudiqueVillageSite): void {','function garage(k: Kit, site: JudiqueVillageSite): void {\n  // mock fillText("ICE")'))],
 ['source puts storeSign on garage',()=>verifyVillageSource(villageSource.replace("k.box(1.91, 1.6, 0.21, 0, g + 3.65, 0, C.navy);","k.box(1.91, 1.6, 0.21, 0, g + 3.65, 0, C.navy, { tex: 'storeSign' });"))],
 ['source adds ICE literal',()=>verifyVillageSource(villageSource+"\nconst bad = 'ICE';\n")],
];
for(const [label,fn] of badCases){
 assert.throws(fn,`negative control must fail: ${label}`);
}

console.log(`PASS judique-village: 10 baked records replaced, ${site.solids.length} solids at least ${worst.toFixed(2)} m off every carriageway, ${counts['cemetery-14a82b80c872:open']} open and ${counts['cemetery-3d9dfda0d9e5:hedge']} hedge cemetery segments, WAYNE’S store sign verified (${badCases.length}/${badCases.length} negative controls failed as expected)`);
