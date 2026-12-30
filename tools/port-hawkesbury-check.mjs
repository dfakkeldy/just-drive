import { plazaMarkings } from '../web/src/hawkesbury-lotrows.ts';
import { centreBlocks, fitBuildingCentre } from '../web/src/hawkesbury-building-centre.ts';
import { townStreets as makeStreets } from '../web/src/hawkesbury-streets.ts';
import { buildingCentreFront, yardFixtures } from '../web/src/hawkesbury-storefront.ts';
import { buildingSolid } from '../web/src/building-solids.ts';
import { roofHeights } from '../web/src/drone.ts';
// Bundle with esbuild (tools/check-port-hawkesbury.sh), then run from the repository root.
// Port Hawkesbury (the project brief): the site's rules against the baked land, no data change.
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {PortHawkesburySite,PH_PLACES,PH_ITEMS,PH_SIGNS,PH_LOTS,PH_PADS,PH_GROUPS,GARAGE_APRON,PLACE_VEHICLES,PAVED_ORIGIN,PAVED_TILE,PAVED_RES,PAVED_SIDE,aimDrops,layoutLot,lotSolids,parkedPose,lotToMap,lotBox,pavedKeys,pavedTest,toMap,toLocal,inLot,outline,inRing,segDist,STALL_W,STALL_D} from '../web/src/port-hawkesbury-site.ts';
import {CORNER_SLACK,strips} from '../web/src/site-solids.ts';
import {pushOut,PARKED_SIZE} from '../web/src/parked.ts';
import {png} from './quarry-height-read.mjs';
import {gunzipSync} from 'node:zlib';
import {buildingSites,applyBuildingFoundations} from '../web/src/buildings.ts';
import {applyPropertyLooks} from '../web/src/property-looks.ts';
import {readWalkPlan,restoreSelectedWalk} from '../web/src/sidewalks-cache.ts';
import {piecePolygon,overlaps} from '../web/src/sidewalk-layout.ts';
import {Kit} from '../web/src/site-kit.ts';
import {frontBoxSolids,frontPoints,streetFronts} from '../web/src/port-hawkesbury-fronts.ts';
import {roadStart} from '../web/src/area.ts';
import {TRUCK_SPEC} from '../web/src/truck.ts';
import {PortHawkesbury,buildGroup,groupPoints} from '../web/src/port-hawkesbury.ts';
const read=file=>JSON.parse(readFileSync(file));
const AREA='data/baked/areas/pointtupper/';
const manifest=read(AREA+'manifest.json'),site=new PortHawkesburySite(manifest.village);
const baked=read(AREA+'buildings.json').buildings,roads=read(AREA+'roads.json').roads;
const V=manifest.village,toMapW=(x,z)=>[x+V[0],V[1]-z];

// 1. Exactly the surveyed boxes (with their wings) are replaced, by position, whatever their IDs.
const retained=new Set(site.buildings(baked));
const gone=baked.filter(b=>!retained.has(b)).map(b=>b.id).sort((a,b)=>a-b);
assert.deepEqual(gone,[36,103,398,1133,1991,3073,3074]);
const renumbered=baked.map(b=>({...b,id:b.id+9000,...(b.buildingId===undefined?{}:{buildingId:b.buildingId+9000})}));
assert.deepEqual(site.buildings(renumbered).map(b=>[b.x,b.y]),site.buildings(baked).map(b=>[b.x,b.y]));
// Each model covers the baked box it replaces, and the garage, store and dealers keep the baked footprints.
for(const [name,p] of Object.entries(PH_PLACES))for(const spot of p.replaces){
 const b=baked.find(b=>Math.hypot((b.site??b).x-spot[0],(b.site??b).y-spot[1])<=6);
 assert.ok(b,`${name}: a baked box still stands on its spot`);
 for(const w of baked.filter(x=>(x.buildingId??x.id)===(b.buildingId??b.id))){
  const [x,z]=toLocal(p,w.x,w.y);
  assert.ok(p.rects.some(r=>x>=r[0]-1&&x<=r[1]+1&&z>=r[2]-1&&z<=r[3]+1)||name==='gasBar',`${name}: model covers baked ${w.id}`);
 }
}
for(const [name,id] of [['hardware',36],['garage',1133]]){
 const b=baked.find(b=>b.id===id),r=PH_PLACES[name].rects[0];
 for(const [e,n] of b.footprint){const [x,z]=toLocal(PH_PLACES[name],e,n);assert.ok(Math.abs(Math.abs(x)-Math.max(-r[0],r[1]))<0.6&&Math.abs(Math.abs(z)-Math.max(-r[2],r[3]))<0.6,`${name}: corner ${e},${n} on the baked footprint`);}
}

// 2. Nothing solid stands on a road: every solid's corners keep clear of every mapped carriageway.
const near=roads.filter(r=>r.pts.some(([e,n])=>e>627900&&e<630400&&n>5051900&&n<5053300));
const roadGap=(e,n,list=near)=>Math.min(...list.flatMap(r=>r.pts.slice(1).map((q,i)=>segDist([e,n],r.pts[i],q)-r.halfWidth)));
let worst=Infinity;
const corners=s=>{const ux=Math.sin(s.heading),uz=-Math.cos(s.heading),vx=Math.cos(s.heading),vz=Math.sin(s.heading);
 return [[0,0],[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>toMapW(s.x+ux*s.half*i+vx*s.halfWidth*j,s.z+uz*s.half*i+vz*s.halfWidth*j));};
for(const s of site.solids)for(const [e,n] of corners(s)){const g=roadGap(e,n);worst=Math.min(worst,g);assert.ok(g>=0.8,`solid at ${e.toFixed(1)},${n.toFixed(1)} is ${g.toFixed(2)} m from a carriageway`);}
for(const [name,p] of Object.entries(PH_ITEMS))for(const [e,n] of Array.isArray(p[0])?p:[p])assert.ok(roadGap(e,n)>=1.5,`${name} stands on a road`);
// Pads and the garage apron: every metre of their edges off the carriageways; the apron quads are convex.
const edgeSamples=q=>q.flatMap((a,i)=>{const b=q[(i+1)%q.length],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])));return Array.from({length:n},(_,k)=>[a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n]);});
const padQuads=[...PH_PADS.map(([place,x0,x1,z0,z1])=>[[x0,z0],[x1,z0],[x1,z1],[x0,z1]].map(([x,z])=>toMap(PH_PLACES[place],x,z))),...GARAGE_APRON];
for(const q of padQuads)for(const [e,n] of edgeSamples(q))assert.ok(roadGap(e,n)>=0.5,`a pad edge at ${e.toFixed(1)},${n.toFixed(1)} on a road (${roadGap(e,n).toFixed(2)})`);
for(const q of GARAGE_APRON){const cr=q.map((a,i)=>{const b=q[(i+1)%4],c=q[(i+2)%4];return (b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);}).filter(v=>Math.abs(v)>1e-6);assert.ok(cr.every(v=>v>0)||cr.every(v=>v<0),'an apron quad is convex');}
// Nothing of the models stands in a building the site keeps (the lidar house 2383 beside the second dealer, for one).
const kept=site.buildings(baked).map(outline);
const keptHit=(p,m=0)=>kept.some(r=>inRing(p,r)||(m>0&&r.some((q,i)=>segDist(p,q,r[(i+1)%r.length])<m)));
for(const [name,p] of Object.entries(PH_PLACES))for(const r of p.rects){
 for(let x=r[0];x<=r[1]+1e-9;x+=Math.max(0.5,(r[1]-r[0])/40))for(let z=r[2];z<=r[3]+1e-9;z+=Math.max(0.5,(r[3]-r[2])/40))assert.ok(!keptHit(toMap(p,x,z)),`${name}: model inside a kept building at ${x.toFixed(1)},${z.toFixed(1)}`);
 for(const ring of kept)for(const [e,n] of ring){const [x,z]=toLocal(p,e,n);assert.ok(!(x>r[0]+0.05&&x<r[1]-0.05&&z>r[2]+0.05&&z<r[3]-0.05),`${name}: a kept building's corner inside the model`);}
}
for(const q of padQuads)for(const pt of [...edgeSamples(q),[q.reduce((s,p)=>s+p[0],0)/4,q.reduce((s,p)=>s+p[1],0)/4]])assert.ok(!keptHit(pt),`a pad lies on a kept building at ${pt}`);
for(const [name,sign] of Object.entries(PH_SIGNS)){
 assert.ok(!keptHit(sign.at,1.5)&&roadGap(...sign.at)>=1.5,`${name}: on a building or road`);
 // The sign's solid is the drawn body: same place, the drawn frame's azimuth, its half sizes.
 const w=site.world(...sign.at),hit=site.solids.filter(s=>Math.abs(s.heading-sign.az*Math.PI/180)<1e-9&&Math.hypot(s.x-w.x,s.z-w.z)<sign.halfWidth+0.01);
 assert.ok(hit.length>=1&&hit.every(s=>Math.abs(s.half-sign.half)<1e-9),`${name}: its solid follows the drawn frame`);
}
// Place vehicles: off the roads and every building and model, and none overlapping another.
// A rectangle in map metres: centre, half length along compass azimuth h (radians), half width across it.
const box=(e,n,half,hw,h)=>{const ue=Math.sin(h),un=Math.cos(h),ve=Math.cos(h),vn=-Math.sin(h);return [[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j])=>[e+ue*half*i+ve*hw*j,n+un*half*i+vn*hw*j]);};
const overlap=(a,b)=>{for(const poly of [a,b])for(let i=0;i<4;i++){const p=poly[i],q=poly[(i+1)%4],nx=q[1]-p[1],nz=p[0]-q[0];const pa=a.map(c=>c[0]*nx+c[1]*nz),pb=b.map(c=>c[0]*nx+c[1]*nz);if(Math.max(...pa)<=Math.min(...pb)+1e-6||Math.max(...pb)<=Math.min(...pa)+1e-6)return false;}return true;};
const placeCars=PLACE_VEHICLES.map(([place,x,z,az,type])=>{const p=PH_PLACES[place],[e,n]=toMap(p,x,z),[l,w]=PARKED_SIZE[type];return box(e,n,l/2,w/2,(p.az+az)*Math.PI/180);});
placeCars.forEach((c,i)=>{for(const pt of c){assert.ok(roadGap(...pt)>=0.5&&!keptHit(pt)&&!modelRects().some(r=>inRing(pt,r)),`place vehicle ${i} on a road or building`);}
 placeCars.slice(i+1).forEach((d,j)=>assert.ok(!overlap(c,d),`place vehicles ${i} and ${i+j+1} overlap`));});
function modelRects(){return Object.values(PH_PLACES).flatMap(p=>p.rects.map(r=>[[r[0],r[2]],[r[1],r[2]],[r[1],r[3]],[r[0],r[3]]].map(([x,z])=>toMap(p,x,z))));}
// The service drops of replaced buildings end on a model wall, below its top.
const props=read(AREA+'props.json').serviceDrops,aimed=aimDrops(props);
{
 // Keep the original survey for each adjusted roof and reconnect its service drop to the new wall corner.
 const refitted=site.fitRoofs([...retained]);
 const centre=centreBlocks(refitted);
 assert.ok(centre,'both building centre blocks');
 const {main,porch}=centre;
 const survey=baked.find(b=>b.id===119);
 assert.equal(main.site,survey);
 assert.equal(main.id,survey.id);
 assert.equal(porch.buildingId,main.id);
 assert.equal(refitted.length,retained.size+1);
 assert.equal(new Set(refitted.map(b=>b.id)).size,refitted.length);
 assert.deepEqual(buildingSites(refitted).map(b=>b.id),buildingSites([...retained]).map(b=>b.id));
 assert.ok(Math.hypot(porch.x-629068.88,porch.y-5051960.01)<.1);
 assert.ok(main.length>113 && main.width===survey.width);
 for(const box of [main,porch]){
   const s=buildingSolid(box,V);
   assert.equal(s.half,box.length/2);
   assert.equal(s.halfWidth,box.width/2);
   for(const pt of box.footprint)assert.ok(roadGap(...pt)>10);
   for(const level of [1,1.5,3]){
     const roof=roofHeights(refitted,V,level,0);
     assert.ok(Math.abs(roof(s.x,s.z)-((box.floorGround??box.ground)*level+box.ridge))<.01);
   }
 }
 for(const test of [[{...survey,width:62}],[survey,{...survey,id:71}],[survey,{...porch,id:5,buildingId:undefined}],[{...survey,buildingId:survey.id}],[{...survey,x:survey.x-1}]]){
   assert.equal(fitBuildingCentre(test),test,'keep a changed footprint or existing wing');
 }
 const renumber=centreBlocks(fitBuildingCentre([{...survey,id:9999}]));
 assert.deepEqual(renumber.main.footprint,main.footprint);
 assert.equal(renumber.porch.buildingId,9999);
 for(const low of [true,false]) {
   const k=new Kit(low,V,()=>assert.fail('shop floor follows the building'),true,low);
   const ids=[];
   buildingCentreFront(k,[main],1,0,b=>ids.push(b.id));
   buildingCentreFront(k,[main,{...porch,x:porch.x+.9}],1,0,b=>ids.push(b.id));
   assert.equal(ids.length,0);
   buildingCentreFront(k,refitted,1,0,b=>ids.push(b.id));
   assert.deepEqual(ids,[main.id,porch.id]);
   const pieces=k.parts.get(null);
   const tris=pieces.reduce((q,p)=>q+p.attributes.position.count/3,0);
   console.log('Queen Street store',low?'phone':'desktop',tris,'triangles');
   assert.ok(tris>=140 && tris<(low?600:1550));
   for(const p of pieces){
     for(const attr of Object.values(p.attributes))assert.ok(attr.array.every(Number.isFinite));
     p.dispose();
   }
 }
 const fit=refitted.filter(b=>b!==main && b!==porch && !retained.has(b));
 assert.deepEqual(fit.map(b=>b.id).sort((a,b)=>a-b),[11,207,208,212,216,223,230,232,240,245,250,251,255,256,259,260,262,263,265,268,269,270,279,283,286,290,296,298,304,305,306,308,309,312,316,320,325,331,340,341,344,345,347,354,356,361,365,366,370,373,377,382,388,389,401,406,414,416,420,421,426,437,439,440,548,549,550,551,552,553,554,555,556,557,558,560,561,562,563,564,565,566,567,568,569,570,571,572,573,574,575,576,577,584,585,586,587,588,590,591,592,596,597,598,600,601,602,603,605,606,607,609,610,611,612,613,614,615,616,644,645,646,647,648,649,650,651,652,653,664,665,762,867,879,991,1136,1176,1218,1233,1234,1235,1237,1238,1241,1242,1249,1258,1260,1261,1268,1269,1272,1294,1330,1331,1332,1333,1334,1335,1399,1400,1403,1404,1406,1410,1411,1412,1413,1414,1415,1417,1418,1419,1420,1421,1422,1423,1424,1425,1426,1427,1428,1429,1430,1432,1475,1490,1501,1517,1542,1543,2380,2455,2456,2859,2913,2945,2946,2950,2998]);
 const patio=fit.find(b=>b.id===1218), garage=fit.find(b=>b.id===2380);
 assert.ok(!overlap(patio.footprint,garage.footprint),'standalone garage clears the Embree house');
 const roof=fit.find(b=>b.id===1517), surveyed=baked.find(b=>b.id===roof.id);
 assert.deepEqual([roof.site.x,roof.site.y],[surveyed.x,surveyed.y]);
 assert.equal(roof.site.id,roof.id);
 assert.ok(roof.width<surveyed.width && roof.length<surveyed.length);
 assert.ok(roof.x<surveyed.x && roof.y<surveyed.y);
 const drops=props.map(d=>site.fitDrop(d));
 assert.deepEqual(drops.filter((d,i)=>d!==props[i]).map(d=>d.building).sort((a,b)=>a-b),[11,207,223,245,251,255,256,263,265,270,290,305,306,308,320,340,341,345,347,356,361,366,382,406,414,421,437,440,550,551,552,553,554,555,558,560,561,562,563,564,565,566,567,568,569,570,571,572,574,576,577,585,586,587,588,590,591,592,596,597,598,609,610,611,612,613,614,615,616,644,645,646,647,648,650,651,652,653,664,665,762,879,991,1136,1176,1233,1234,1235,1237,1238,1241,1242,1249,1258,1260,1261,1268,1269,1272,1294,1330,1331,1332,1333,1334,1335,1400,1403,1406,1410,1411,1412,1413,1415,1418,1419,1420,1421,1422,1423,1424,1425,1426,1427,1428,1429,1430,1432,1475,1490,1501,1517,1542,2380,2456,2859,2913,2946,2950,2998]);
 for (const b of fit) {
   const drop=drops.find(d=>d.building===b.id), original=baked.find(v=>v.id===b.id);
   assert.deepEqual([b.site.x,b.site.y,b.site.id],[original.x,original.y,original.id]);
   if ([208,212,216,230,232,240,250,259,260,262,268,269,279,283,286,296,298,304,309,312,316,325,331,344,354,365,370,373,377,388,389,401,416,420,426,439,1218,1543,2455,2945,867,600,601,602,603,605,606,607,649,584,575,548,549,556,557,573,1399,1404,1414,1417].includes(b.id)) {
     assert.equal(drop,undefined,'no drop recorded for this building');
     continue;
   }
   assert.ok(b.footprint.some(([x,y])=>Math.hypot(drop.x-x,drop.y-y)<.001));
   assert.deepEqual([drop.groundX,drop.groundY],[b.x,b.y]);
 }
 assert.ok(site.fitRoofs(refitted).every((b,i)=>b===refitted[i]),'preserve an existing fit');
 assert.deepEqual(props.map(d=>site.fitDrop(d)),drops,'preserve its connections');
 const reconnected=drops.find(d=>d.building===roof.id);
 assert.ok(roof.footprint.some(([e,n])=>Math.hypot(e-reconnected.x,n-reconnected.y)<.001));
 const freshSite=new PortHawkesburySite(V);
 assert.ok(freshSite.fitRoofs([{...surveyed,x:surveyed.x+3}])[0].site===undefined);
 assert.equal(freshSite.fitDrop(reconnected),reconnected);
 const renumberedRoof=freshSite.fitRoofs(renumbered).find(b=>b.id===roof.id+9000);
 assert.deepEqual(renumberedRoof.footprint,roof.footprint);
}
for(const [i,d] of aimed.entries()){
 if(d===props[i])continue;
 const [place]=Object.entries(PH_PLACES).find(([,p])=>p.rects.some(r=>{const [x,z]=toLocal(p,d.x,d.y);return x>=r[0]-0.3&&x<=r[1]+0.3&&z>=r[2]-0.3&&z<=r[3]+0.3;}))??[];
 assert.ok(place,`drop to ${props[i].building} ends on a model`);
 assert.ok(d.height<=(props[i].building===36?3.8:4.0)-0.3&&d.ground===null,`drop to ${props[i].building} below the wall top`);
}
assert.deepEqual(aimed.filter((d,i)=>d!==props[i]).map(d=>d.building).sort(),props.filter(d=>[36,398,103,3073,3074,1991,1133].includes(d.building)).map(d=>d.building).sort(),'every drop to a replaced box is re-aimed');
// The paved constants are the index's.
const index=read(AREA+'paved/index.json');
assert.deepEqual([index.origin,index.tileMetres,index.resolution,index.side],[PAVED_ORIGIN,PAVED_TILE,PAVED_RES,PAVED_SIDE]);

// 3. The solids push a car out anywhere inside them, and leave one 3 m beside them alone.
for(const s of site.solids){
 assert.ok(s.half>=s.halfWidth&&Math.hypot(s.half,s.halfWidth)-s.half<=CORNER_SLACK+1e-9,'solid is cut into long strips');
 const ux=Math.sin(s.heading),uz=-Math.cos(s.heading),vx=Math.cos(s.heading),vz=Math.sin(s.heading);
 for(const i of [-0.9,0,0.9])for(const j of [-0.9,0,0.9]){
  const x=s.x+ux*s.half*i+vx*s.halfWidth*j,z=s.z+uz*s.half*i+vz*s.halfWidth*j,car={x,z,vx:0,vz:0,speed:0,heading:0};
  pushOut(car,[s]);assert.ok(Math.hypot(car.x-x,car.z-z)>0.01,'a car inside a solid is pushed out');
 }
 const d=s.halfWidth+3,far={x:s.x+vx*d,z:s.z+vz*d,vx:0,vz:0,speed:0,heading:0};
 pushOut(far,[s]);assert.ok(Math.hypot(far.x-s.x-vx*d,far.z-s.z-vz*d)<1e-9,'a car beside the solid is left alone');
}

// 4. Lot paint: every line, hatch stroke, island and parked vehicle lies in its lot, on the paved layer, off every road and
// off every mapped building (the replaced ones and any big block of the land too) and every model.
const tiles=new Map();
for(const lot of Object.values(PH_LOTS))for(const k of pavedKeys(lotBox(lot)))tiles.set(k,existsSync(`${AREA}paved/${k}.r8`)?new Uint8Array(readFileSync(`${AREA}paved/${k}.r8`)):null);
const paved=pavedTest(tiles),shapes=baked.map(outline);
const inBuilding=(p,m)=>shapes.some(r=>inRing(p,r)||r.some((q,i)=>segDist(p,q,r[(i+1)%r.length])<m));
const models=Object.values(PH_PLACES).flatMap(p=>p.rects.map(r=>[[r[0],r[2]],[r[1],r[2]],[r[1],r[3]],[r[0],r[3]]].map(([x,z])=>toMap(p,x,z))));
const inModel=p=>models.some(r=>inRing(p,r));
const summary={};
for(const [ref,lot] of Object.entries(PH_LOTS)){
 const L=layoutLot(lot,site.clearance(lot,roads,baked,paved)),M=(w,u)=>lotToMap(lot,w,u);
 let onPaved=0,points=0;
 for(const [w0,u0,w1,u1] of [...L.lines,...L.hatch])for(const t of [0,0.5,1]){
  const p=M(w0+(w1-w0)*t,u0+(u1-u0)*t);points++;if(paved(p))onPaved++;
  assert.ok(inLot(p,lot.rings)||lot.rings.some(r=>r.some((q,i)=>segDist(p,q,r[(i+1)%r.length])<0.35)),`${ref}: paint outside the lot at ${p}`);
  assert.ok(roadGap(...p)>1.0,`${ref}: paint on a road at ${p} (${roadGap(...p).toFixed(2)})`);
  assert.ok(!inBuilding(p,0.25)&&!inModel(p),`${ref}: paint on a building at ${p}`);
 }
 assert.ok(onPaved/points>=0.97,`${ref}: ${onPaved}/${points} paint points on the paved layer`);
 for(const c of L.cells){
  for(const [w,u] of [[c.w0,c.u0],[c.w1,c.u0],[c.w1,c.u1],[c.w0,c.u1]]){const p=M(w+(w<(c.w0+c.w1)/2?0.3:-0.3),u+(u<(c.u0+c.u1)/2?0.3:-0.3));
   assert.ok(roadGap(...p)>1.0&&!inBuilding(p,0.5)&&!inModel(p),`${ref}: a ${c.kind} cell reaches a road or a building`);}
  if(c.parked){const [e,n]=M((c.w0+c.w1)/2,(c.u0+c.u1)/2),[len]=PARKED_SIZE[c.parked.type];assert.ok(len<=STALL_D+0.3&&roadGap(e,n)>2.0,`${ref}: a parked vehicle by a road at ${e},${n} (${roadGap(e,n).toFixed(2)})`);}
 }
 for(const [w,u] of L.poles){const p=M(w,u);assert.ok(roadGap(...p)>1.5&&!inBuilding(p,1),`${ref}: pole on a road or building`);}
 // No stall, island or line under a teardrop.
 for(const [tw,tu,tl] of L.teardrops){
  for(const c of L.cells)assert.ok(!(c.w1>tw-tl/2&&c.w0<tw+tl/2&&c.u1>tu-1.6&&c.u0<tu+1.6),`${ref}: a ${c.kind} under a teardrop`);
  for(const [w0,u0,w1,u1] of L.lines)for(const t of [0,0.5,1]){const w=w0+(w1-w0)*t,u=u0+(u1-u0)*t;assert.ok(!(w>tw-tl/2&&w<tw+tl/2&&u>tu-1.6&&u<tu+1.6),`${ref}: a line under a teardrop`);}
 }
 // Parked vehicles never overlap one another or a pole, and every pole and corral has a solid.
 const cars=L.cells.filter(c=>c.parked).map(c=>{const pose=parkedPose(lot,c),[l,wd]=PARKED_SIZE[c.parked.type];return box(...M(pose.w,pose.u),l/2,wd/2,pose.az*Math.PI/180);});
 const grid=new Map();cars.forEach((c,i)=>{const k=`${Math.floor(c[0][0]/10)}_${Math.floor(c[0][1]/10)}`;for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const j of grid.get(`${Math.floor(c[0][0]/10)+a}_${Math.floor(c[0][1]/10)+b}`)??[])assert.ok(!overlap(c,cars[j]),`${ref}: parked vehicles ${i} and ${j} overlap`);(grid.get(k)??grid.set(k,[]).get(k)).push(i);});
 for(const [w,u] of L.poles){const p=M(w,u),pole=box(p[0],p[1],0.35,0.35,0);for(const c of cars)assert.ok(!overlap(pole,c),`${ref}: a pole stands in a parked vehicle`);}
 const ls=lotSolids(lot,L,(e,n)=>({x:e,z:-n}));
 assert.ok(ls.length>=L.poles.length+L.cells.filter(c=>['corral','shelter','arched'].includes(c.kind)).length,`${ref}: every pole and corral is solid`);
 for(let i=0;i<L.poles.length;i++)for(let j=i+1;j<L.poles.length;j++)assert.ok(Math.hypot(L.poles[i][0]-L.poles[j][0],L.poles[i][1]-L.poles[j][1])>=lot.spacing,`${ref}: poles closer than ${lot.spacing} m`);
 for(const [a,b] of L.curbs)assert.ok(roadGap((a[0]+b[0])/2,(a[1]+b[1])/2)>=2.5,`${ref}: a curb across a road`);
 const count=k=>L.cells.filter(c=>c.kind===k).length;
 if(ref==='P5'){
   // All four sides of the centre block are through aisles. Also
   // check the four cross aisles between rows and the through lanes at the ends.
   const aisles=[[18,24,-57,51],[105.5,111.8,-47,50],[21,110,43.3,51.3],
     [22,109,-54.7,-44.4],[32.49,38.93,-41,41],[50.75,57.35,-41,41],
     [69.3,75.61,-41,41],[87.29,93.79,-41,41],[56,75.7,-88,-56]];
   for(const [a,b,c,d] of aisles){
     const bounds=box(...M((a+b)/2,(c+d)/2),(b-a)/2,(d-c)/2,lot.az*Math.PI/180);
     for(const s of ls)assert.ok(!overlap(bounds,box(s.x,-s.z,s.half,s.halfWidth,s.heading)));
     for(const car of cars)assert.ok(!overlap(car,bounds),'keep the plaza aisles open');
   }
   assert.equal(count('island'),0);
   assert.equal(L.poles.length,8);
   for(const low of [false,true]){
     const disabled=()=>assert.fail('no plaza paint over missing pavement');
     plazaMarkings(baked,()=>false,low,disabled);
     plazaMarkings(baked.filter(b=>b.id!==37),()=>true,low,disabled);
     const checks=[];
     plazaMarkings(baked,()=>true,low,(points,yellow)=>{
       assert.equal(points.length,4);
       assert.ok(points.every(p=>inLot(p,lot.rings) && roadGap(...p)>1 && !inBuilding(p,.25)));
       checks.push(yellow);
     });
     assert.equal(checks.filter(Boolean).length,low?0:224);
     assert.equal(checks.filter(x=>!x).length,42,'sixteen white arrows and ten crossing stripes');
     const gap=new Map(pavedKeys(lotBox(lot)).map(k=>[k,new Uint8Array(PAVED_SIDE**2).fill(1)]));
     const tile=gap.get('144_197');
     for(const cell of [12621,12366]){
       tile[cell]=0;
       const remains=[];
       plazaMarkings(baked,pavedTest(gap),low,(_,yellow)=>{if(!yellow)remains.push(true);});
       assert.ok(remains.length===(cell===12621 ? 39 : 36),'omit the stripes above a missing interior cell');
       tile[cell]=1;
     }
     const bare=layoutLot(lot,site.clearance(lot,roads,baked,()=>false));
     for(const k of ['cells','lines','poles','hatch','curbs'])assert.equal(bare[k].length,0);
   }
   for(const [w,u] of L.poles){
     const base=box(...M(w,u),.54,.54,lot.az*Math.PI/180);
     for(const car of cars)assert.ok(!overlap(base,car),'square light bases clear of pickups');
   }
   for(const [w,u] of lot.arched){
     const bay=L.cells.find(c=>c.kind==='arched' && Math.hypot((c.w0+c.w1)/2-w,(c.u0+c.u1)/2-u)<.01);
     assert.ok(bay && Math.abs(bay.w1-bay.w0-11)<.01,'cart shelter across two rows');
     const arch=box(...M(w,u),5.15,1.3,lot.az*Math.PI/180);
     for(const car of cars)assert.ok(!overlap(arch,car));
     const blocked=site.clearance(lot,roads,baked,paved);
     blocked.addShape([M(w-.9,u-.9),M(w-.9,u+.9),M(w+.9,u+.9),M(w+.9,u-.9)]);
     const after=layoutLot(lot,blocked);
     assert.equal(after.cells.filter(c=>c.kind==='arched').length,2,'omit a blocked cart shelter');
     assert.ok(!after.cells.some(c=>c.w0<=w && c.w1>=w && c.u0<=u && c.u1>=u));
   }
 }
 summary[ref]={stalls:count('stall'),islands:count('island'),accessible:count('accessible'),poles:L.poles.length,cars:L.cells.filter(c=>c.parked).length,curbs:L.curbs.length,hatch:L.hatch.length,teardrops:L.teardrops.length};
 assert.ok(count('stall')>=100,`${ref}: ${count('stall')} stalls`);
 assert.ok(L.poles.length>=4,`${ref}: ${L.poles.length} poles`);
 if(lot.accessible)assert.equal(count('accessible'),ref==='P5' ? 8 : 4,`${ref}: accessible stalls`);
 assert.equal(count('corral')+count('shelter')+count('arched'),(lot.corrals??[]).length+(lot.shelters??[]).length+(lot.arched??[]).length,`${ref}: every corral placed`);
 assert.equal(L.teardrops.length,(lot.teardrops??[]).length,`${ref}: every teardrop placed`);
}
// The hardware store has its fire lane along the front (its building stands in the land); stalls run along 25 degrees.
assert.ok(summary.P6.hatch>=60,'P6: the fire lane along the store front');
assert.equal(PH_LOTS.P6.az,25);assert.equal(STALL_W,2.7);

// 5. Every group's build probes cover its places, pads and lots (finest land present under all of them).
const fine=new Set(manifest.levels['8']),size=manifest.size/256;
for(const name of Object.keys(PH_GROUPS))for(const [e,n] of [...groupPoints(name),...frontPoints(name)]){
 const key=`${Math.floor((e-manifest.origin[0])/size)}_${Math.floor((manifest.origin[1]-n)/size)}`;
 assert.ok(fine.has(key),`${name}: finest land under ${e},${n}`);
}
// 6. The corner garage (brief section 1): its long west side faces Sydney Rd about 17 m off the carriageway edge, its
// south gable end faces Granville St.
const g=PH_PLACES.garage,westMid=toMap(g,0,-6.1),southMid=toMap(g,-9.7,0);
const named=(p,name)=>Math.min(...near.filter(r=>r.name===name).flatMap(r=>r.pts.slice(1).map((q,i)=>segDist(p,r.pts[i],q))));
const bearing=(p,name)=>{let best=null;for(const r of near.filter(r=>r.name===name))for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy))),q=[a[0]+t*dx,a[1]+t*dy],d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(!best||d<best.d)best={d,az:Math.atan2(q[0]-p[0],q[1]-p[1])*180/Math.PI};}return best;};
const off=(a,b)=>Math.abs(((a-b)%360+540)%360-180);
const west=bearing(westMid,'Sydney Road'),south=bearing(southMid,'Granville Street');
assert.ok(west.d<25&&off(west.az,g.az-90)<25,`the west wall faces Sydney Rd (${west.az.toFixed(0)} vs ${g.az-90})`);
assert.ok(named(westMid,'Sydney Road')<named(westMid,'Granville Street'),'Sydney Rd is the west wall\'s road');
assert.ok(south.d<40&&off(south.az,g.az+180)<35,`the south gable faces Granville St (${south.az.toFixed(0)} vs ${g.az+180})`);
// 7. Check the actual street meshes against the boxes after floor and look corrections.
await applyBuildingFoundations(baked,readFileSync(AREA+'buildings.json','utf8'),read(AREA+'building-foundations.json'));
const walls=applyPropertyLooks('pointtupper',site.buildings(baked)).buildings;
const byId=id=>walls.find(b=>b.id===id);
assert.deepEqual([byId(100).eave,byId(100).ridge,byId(3071).eave],[5.4,8.4,3]);
assert.ok(byId(100).floorGround>byId(100).ground);
// Same level-eight bilinear height samples as Terrain.constructionHeightAt.
const heightTiles=new Map();
function ground(x,z){
 const [e,n]=toMapW(x,z),u=(e-manifest.origin[0])/size,v=(manifest.origin[1]-n)/size;
 const i=Math.floor(u),j=Math.floor(v),key=i+'_'+j;
 if(!heightTiles.has(key))heightTiles.set(key,png(readFileSync(AREA+'8/'+key+'.png')));
 const {pixels,width}=heightTiles.get(key),{scale,offset}=manifest.height;
 const a=(u-i)*(width-1),b=(v-j)*(width-1),col=Math.floor(a),row=Math.floor(b);
 const h=(c,r)=>{const k=4*(r*width+c);return (pixels[k]*256+pixels[k+1])*scale+offset;};
 const line=r=>h(col,r)*(1-a+col)+h(col+1,r)*(a-col);
 return line(row)*(1-b+row)+line(row+1)*(b-row);
}
const groundMap=(e,n)=>ground(e-V[0],V[1]-n);
// Verify actual vertices at both tyre edges, including the crossfall
// of the asphalt under each pair, in all three terrain settings.
{
 const fitted=site.fitRoofs(site.buildings(baked));
 const {stock}=makeStreets(roads,V,false,manifest.origin,fitted);
 const trailers=stock.filter(p=>p.kind==='trailer');
 assert.equal(trailers.length,4);
 const az=294.34*Math.PI/180;
 for(const level of [1,1.5,3])for(const low of [false,true])for(const trailer of trailers){
   const k=new Kit(low,V,()=>assert.fail('fixed parked trailer'));
   yardFixtures(k,[trailer],level,0);
   const tyres=k.parts.get(null).filter(g=>g.attributes.position.count===(low?6:10)*12);
   assert.equal(tyres.length,2);
   for(const tyre of tyres){
     const pos=tyre.attributes.position, gaps=[Infinity,Infinity];
     for(let i=0;i<pos.count;i++){
       const x=pos.getX(i),z=pos.getZ(i);
       const across=(x+V[0]-629021.1)*Math.cos(az)-(V[1]-z-5051979.25)*Math.sin(az)-trailer.z;
       if(Math.abs(across)<1.1)continue;
       const j=Number(across>0);
       gaps[j]=Math.min(gaps[j],pos.getY(i)-level*ground(x,z));
     }
     assert.ok(gaps.every(g=>g>=-.045 && g<=.001),'tyres touch the asphalt '+gaps);
   }
   for(const mesh of k.parts.get(null))mesh.dispose();
 }
}
const poles=read(AREA+'props.json').poles.map(p=>[p.x,p.y]);
const modern=readFileSync('web/src/main.ts','utf8');
assert.match(modern,/hawkesburySite = ERA\.modern && AREA\.hawkesbury/);
assert.match(modern,/new part\.PortHawkesbury\([^;]*mappedBuildings, drawnOrdinaryBuildings/);
assert.match(modern,/new CrashSites\([^;]*hawkesbury\?\.facings/);
// LOW takes a mean colour from the canvas. Its value has no bearing on mesh counts.
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},createLinearGradient:()=>({addColorStop(){}}),
 getImageData:()=>({data:new Uint8ClampedArray([255,255,255,255])})})})};
const secondPair=b=>[39,3169,3171].includes(b.id);
const northIds=[3178,544],northFront=b=>northIds.includes(b.id);
const earlier=walls.filter(b=>!northFront(b)),original=earlier.filter(b=>!secondPair(b));
const pairs=[
 {label:'hall and hotel',limit:[2500,7000],only:original,combined:original,
  sites:[['reeves',3276,8],['plaza',100,11]]},
 {label:'shops and branch',limit:[1800,5000],only:walls.filter(secondPair),combined:earlier,previous:original,
  sites:[['reeves',3171,13],['plaza',39,32]]},
 {label:'grocery and restaurant',north:true,limit:[900,3500],
  only:walls.filter(northFront),combined:walls,previous:earlier,sites:[['plaza',3178,0]]},
];
for(const low of [true,false]){
 const place=new PortHawkesbury(site,{},low,roads,baked,walls);
 const boxStrips=id=>{
  const b=byId(id),p=site.world(b.x,b.y),heading=b.axisDeg*Math.PI/180;
  const car={...p,heading,vx:0,vz:0,speed:0};
  place.resolveSolids(car);
  assert.ok(Math.hypot(car.x-p.x,car.z-p.z)>0.01,`car in ${id} meets collision before lots load`);
  return strips({...p,heading,half:b.length/2,halfWidth:b.width/2});
 };
 const fronts=[
  ['reeves',[3276,3274,206,3275,3277,3279],[3276,3274,206,3275,3277,3279]],
  ['plaza',[100,3071],[100,3071]],['plaza',[39],[39]],['reeves',[3171,3169],[3171,3169]],
  ...northIds.map(id=>['plaza',[id],[id]]),
 ];
 const groups=fronts.map(([,,ids])=>ids.flatMap(boxStrips));
 assert.deepEqual(place.solids.slice(site.solids.length),groups.flat(),'only the dressed boxes');
 if(low)for(const name of ['reeves','plaza']){
  const warn=console.warn;let warnings=0;
  try{
   console.warn=()=>warnings++;
   for(const [i,[group,ids]] of fronts.entries()){
    if(group!==name)continue;
    const remaining=groups.filter((_,j)=>j!==i).flat();
    const heights=northIds.includes(ids[0])?['eave','ridge']:[];
    for(const id of ids)for(const field of ['length','width','axisDeg','x',...heights]){
     const changed=walls.map(b=>b.id===id?{...b,[field]:b[field]+(heights.includes(field)?-2:field==='axisDeg'?3:1.2)}:b);
     assert.deepEqual(frontBoxSolids(site,changed),remaining,'changed front has no box collision');
     const empty=new Kit(low,V,ground,true),only=changed.filter(b=>ids.includes(b.id));
     assert.deepEqual(streetFronts(empty,name,site,{walls:only,exag:1,seaLevel:0}),[],'changed box leaves no solids');
     assert.equal(empty.parts.size,0,'changed box leaves no front');
    }
   }
  }finally{console.warn=warn;}
  assert.equal(warnings,1,'one warning per group');
 }
 const packed=read(AREA+'sidewalks-'+(low?'low':'desktop')+'.json');
 const walk=JSON.parse(gunzipSync(Buffer.from(packed.payload,'base64')));
 const plan=readWalkPlan(low?restoreSelectedWalk(walk):walk,low);
 const walks=plan.pieces.map(piecePolygon).concat(plan.furniture.map(f=>f.polygon));
 const surveyed=[...poles,...plan.poleMoves.map(p=>p.to)];
 for(const pair of pairs)checkPair(low,pair,walks,surveyed,place);
}
// Level eight is available only when LOW splits its parent tile.
function lowLevel(pt,x,z){
 const w=2*size;
 const gap=toMapW(x,z).map((v,i)=>{
  const start=manifest.origin[i]+w*Math.floor((v-manifest.origin[i])/w);
  return Math.max(0,start-pt[i],pt[i]-start-w);
 });
 return Math.hypot(...gap)<w*1.15?8:7;
}
async function startGroups(){
 const pose=roadStart(roads.map(r=>({kind:r.kind,pts:r.pts.map(([e,n])=>[e-V[0],V[1]-n])})));
 const back=TRUCK_SPEC.chase.back,view={x:pose.x-back*Math.sin(pose.heading),z:pose.z+back*Math.cos(pose.heading)};
 const pt=toMapW(view.x,view.z),started=new Set();
 const centers=Object.keys(PH_GROUPS).map(name=>{
  const points=groupPoints(name),mid=i=>{const a=points.map(p=>p[i]);return (Math.min(...a)+Math.max(...a))/2;};
  return {name,...site.world(mid(0),mid(1))};
 });
 // The loader samples the group centre before requesting paved tiles or laying out a lot.
 const terrain={exag:1,seaLevel:0,levelAt:(x,z)=>lowLevel(pt,x,z),paved:{treeMask:async key=>tiles.get(key)??null},
  constructionHeightAt(x,z){
   const c=centers.find(c=>c.x===x&&c.z===z);
   if(c)started.add(c.name);
   return ground(x,z);
  }};
 const scene=new PortHawkesbury(site,terrain,true,roads,baked,walls);
 const levelAt=terrain.levelAt;
 terrain.levelAt=()=>7;
 scene.update(view,0);
 assert.equal(scene.waitingForView(view),false,'coarse land does not hold a photo open');
 terrain.levelAt=levelAt;
 assert.ok(scene.waitingForView(view),'the next probe can build the plaza');
 // Delay the first mask. Wall time and the frame clock can differ by
 // minutes after a pause. One miss should wait two simulation seconds.
 const mask=terrain.paved.treeMask;
 let failed,again=0,time=500;
 terrain.paved.treeMask=async key=>{
  if(!failed){failed=key;throw Error('simulated missed mask');}
  if(key===failed)again=time;
  return mask(key);
 };
 const previous=globalThis.performance;
 try{
  globalThis.performance={now:()=>time+120000};
  for(;time<15000;time+=500){
   scene.update(view,time);
   await new Promise(resolve=>setImmediate(resolve));
  }
 }finally{globalThis.performance=previous;}
 assert.equal(again,2500,'mask retry matches the frame clock');
 const expected=['reeves','plaza']; // Point Tupper truck chase view on main.
 assert.deepEqual([...started],expected,'LOW group start order');
 assert.deepEqual(scene.names,expected,'LOW groups built at the start');
 assert.equal(scene.waitingForView(view),false,'distant groups do not block the starter');
 const far={x:view.x+6000,z:view.z};
 assert.ok(scene.waitingForView(far),'refresh parked cars when the camera moves');
 terrain.pending=1;
 scene.update(far,15500);
 terrain.pending=0;
 assert.ok(scene.waitingForView(far),'refresh visitor bays after loading');
 scene.update(far,16000);
 assert.equal(scene.waitingForView(far),false);
 terrain.pending=1;
 scene.update(far,16010);
 terrain.pending=0;
 scene.update(far,16020);
 assert.ok(scene.waitingForView(far),'a brief load between probes still requires a bay refresh');
 scene.update(far,16400);
 assert.equal(scene.waitingForView(far),false);
 terrain.dataRevision=1;
 assert.ok(scene.waitingForView(far),'a tile can arrive after the town update');
 scene.update(far,16800);
 assert.equal(scene.waitingForView(far),false);
 console.log('Point Tupper LOW start',scene.names);
}
await startGroups();

// Project parallel triangles onto their widest plane. A shared edge is fine.
// Keep a millimetre for rounding when world positions become float vertices.
function checkSpacing(parts){
 const triangles=[];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 function separated(a,b){
  return a.some(([x,y],i)=>{
   const [u,v]=a[(i+1)%3],dx=u-x,dy=v-y;
   const project=([e,n])=>dx*(n-y)-dy*(e-x),p=a.map(project),q=b.map(project);
   return Math.min(Math.max(...p),Math.max(...q))-Math.max(Math.min(...p),Math.min(...q))<=0.001*Math.hypot(dx,dy);
  });
 }
 for(const g of parts){
  const {position,normal}=g.attributes;
  for(let i=0;i<position.count;i+=3){
   const n=[normal.getX(i),normal.getY(i),normal.getZ(i)];
   const axis=n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
   const pts=[i,i+1,i+2].map(j=>[position.getX(j),position.getY(j),position.getZ(j)]);
   const a=pts.map(p=>p.filter((_,j)=>j!==axis));
   for(const {b,m,origin} of triangles){
    if(Math.abs(dot(n,m))<0.999999||Math.abs(dot(n,pts[0])-dot(n,origin))>=0.0399)continue;
    assert.ok(separated(a,b)||separated(b,a),`overlapping faces at ${pts[0]} and ${origin}`);
   }
   triangles.push({b:a,m:n,origin:pts[0]});
  }
 }
}
function checkPair(low,pair,walks,surveyed,place){
 let triangles=0,draws=0,gaps=[],gapsAtGround=[],roadMin=Infinity;
 for(const [name,id,minGrounded] of pair.sites){
  const land={walls:pair.only,exag:1,seaLevel:0};
  const anchor=byId(id),floor=anchor.floorGround??anchor.ground;
  const kit=new Kit(low,V,ground,true),solids=streetFronts(kit,name,site,land);
  assert.deepEqual([...kit.parts.keys()],[null],'only the existing paint material');
  const parts=kit.parts.get(null),counts=parts.reduce((sum,g)=>sum+g.attributes.position.count/3,0);
  const vertices=g=>Array.from({length:g.attributes.position.count},(_,i)=>{
   const p=g.attributes.position;return [...toMapW(p.getX(i),p.getZ(i)),p.getY(i)];
  });
  const quads=parts.filter(g=>g.attributes.position.count===6).map(vertices);
  // Each skin is planar. All four corners must span the right wall, from floor to eave.
  function checkWall(id,turn,visibleWidth){
   const b=byId(id),half=(turn%180?b.width:b.length)/2;
   const lo=visibleWidth===undefined?-half:half-visibleWidth;
   const skin=quads.map(q=>local(id,turn,q)).find(q=>[lo,half].every(x=>[0,b.eave].every(y=>q.some(p=>close(p[0],x)&&close(p[1],y))))&&q.every(p=>Math.abs(p[2])<1));
   assert.ok(skin,`skin missing at ${id}, turn ${turn}`);
   for(const [,,gap] of skin){
    assert.ok(gap>=0.04&&gap<=0.25,`skin offset ${gap} at ${id}`);
    assert.ok(gap>=0.065+0.04,'skin clears generic trim and panes');
    gaps.push(gap);
   }
   // The floor stands up to 1.4 m above the land. The base must close that gap along the whole wall.
   const base=boxes.find(q=>{
    const pts=local(id,turn,q);
    return [lo,half].every(x=>pts.some(p=>close(p[0],x)&&close(p[1],0)&&close(p[2],0.11)));
   });
   assert.ok(base,`wall base missing at ${id}, turn ${turn}`);
   const bottom=Math.min(...base.map(p=>p[2])),frame={e:b.x,n:b.y,az:b.axisDeg+turn},face=(turn%180?b.length:b.width)/2;
   for(let x=lo;x<half+1;x++){
    const at=toMap(frame,Math.min(x,half),face+0.11);
    assert.ok(bottom<=groundMap(...at),`wall base floats at ${id}, turn ${turn}`);
    const [cx,cz]=[at[0]-V[0],V[1]-at[1]];
    const car={x:cx,z:cz,heading:0,vx:0,vz:0,speed:0};
    place.resolveSolids(car);
    if(x>lo+1&&x<half-1)assert.ok(Math.hypot(car.x-cx,car.z-cz)>0.01,`car drives into ${id}, turn ${turn}`);
   }
  }
  // Inspect emitted faces in each wall's own frame, independent of paint and part order.
  const close=(a,b)=>Math.abs(a-b)<0.002;
  function local(id,turn,q){
   const b=byId(id),face=(turn%180?b.length:b.width)/2,frame={e:b.x,n:b.y,az:b.axisDeg+turn};
   return q.map(([e,n,y])=>{const [x,z]=toLocal(frame,e,n);return [x,y-(b.floorGround??b.ground),z-face];});
  }
  function panes(id,turn,width,bottom,depth=0.2){
   return quads.map(q=>local(id,turn,q)).filter(q=>q.every(p=>close(p[2],depth))&&
    close(q[0][1],bottom)&&close(q[1][0]-q[0][0],width)&&q[2][1]>bottom+0.2);
  }
  const boxes=parts.filter(g=>g.attributes.position.count===36).map(vertices);
  const isBase=s=>Math.abs(Math.min(s.half,s.halfWidth)-0.08)<1e-6,others=solids.filter(s=>!isBase(s)).length;
  function contact(q){
   const ys=q.map(p=>p[2]),bottom=Math.min(...ys),top=Math.max(...ys);
   for(const [e,n] of q){
    const height=groundMap(e,n);
    assert.ok(bottom<=height&&top>height+0.04,`ground contact at ${e},${n}: ${bottom}..${top} vs ${height}`);
   }
   return top;
  }
  if(pair.north){
   checkSpacing(parts);
   const faces=parts.map(g=>({g,q:vertices(g)}));
   const onWall=(id,turn)=>faces.map(({g,q})=>({g,p:local(id,turn,q)}));
   const atDepth=(p,d)=>p.every(v=>close(v[2],d));
   const clear=g=>g.attributes.snowHeight.array.every(y=>y===0);
   function snow(surfaces,count){
    assert.equal(surfaces.length,count,'roof surfaces');
    for(const {g} of surfaces)assert.ok(g.attributes.snowHeight.array.every(y=>y>3),'roof receives snow');
   }
   function support([e,n,y]){
    const delta=y-groundMap(e,n);
    gapsAtGround.push(delta);
    assert.ok(delta>=-0.30&&delta<=0.15,`front base at ${e},${n} is ${delta} m from land`);
    assert.ok(solids.some(s=>{
     const [x,z]=toLocal({e:s.x+V[0],n:V[1]-s.z,az:s.heading*180/Math.PI},e,n);
     return Math.abs(x)<=s.half+0.002&&Math.abs(z)<=s.halfWidth+0.002;
    }),'solid covers each base edge');
   }
   // Inspect the complete lower edge of each plinth, ramp face, jamb and return.
   // Breakpoints include both corners, even on a short end face.
   function edge(q){
    const [a,b]=q,n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])*10);
    for(let i=0;i<=n;i++)support(a.map((v,j)=>v+(b[j]-v)*i/n));
   }
   for(const [box,turn] of [[3178,90],[3178,0],[544,90],[544,0],[544,180]]){
    const b=byId(box),L=(turn%180?b.width:b.length)/2,h=b.roof==='flat'?b.ridge:b.eave;
    const panels=onWall(box,turn).filter(({p})=>p.length===6&&atDepth(p,0.11));
    const skin=panels.find(({p})=>close(p[0][0],-L)&&close(p[1][0],L)&&close(p[0][1],0.34));
    assert.ok(skin&&[2,5].every(i=>close(skin.p[i][1],h)),`wall corners at ${box}/${turn}`);
    for(const [,,gap] of skin.p){
     assert.ok(gap>=0.105&&gap<=0.25,'clear of baked trim');
     gaps.push(gap);
    }
    let x=-L;
    for(const {p,g} of panels.filter(({p})=>close(p[2][1],0.34)).sort((a,b)=>a.p[0][0]-b.p[0][0])){
     assert.ok(close(x,p[0][0])&&close(p[5][1],0.34),'continuous plinth');
     edge(vertices(g));
     x=p[1][0];
    }
    assert.ok(close(x,L),'plinth reaches far corner');
    for(const x of [-L,L]){
     const end=onWall(box,turn).find(({p})=>p.length===6&&p.every(v=>close(v[0],x))&&
      close(p[0][2],0)&&close(p[1][2],0.11)&&close(p[2][1],h));
     assert.ok(end,'closed wall end');
     edge(vertices(end.g));
    }
   }
   const market=onWall(3178,90),east=onWall(3178,0),diner=onWall(544,90);
   const panesAt=(list,d,y)=>list.filter(({g,p})=>p.length===6&&atDepth(p,d)&&close(p[0][1],y)&&clear(g));
   assert.equal(panesAt(east,0.245,0.42).length,10,'lower grocery glass');
   assert.equal(panesAt(east,0.245,0.95).length,5,'glass below the fascia');
   for(const y of [3.72,5.96])assert.equal(panesAt(east,0.245,y).length,2,'tower glass');
   const tower=east.find(({p})=>atDepth(p,0.2)&&close(p[0][1],3.62));
   const lip=east.filter(({p})=>p.every(v=>close(v[1],byId(3178).ridge))&&p[0][2]>0.5);
   assert.ok(tower&&Math.min(...lip.flatMap(({p})=>p.map(v=>v[0])))>=tower.p[1][0]+0.04,'tower clears green return');
   const entry=market.filter(({g,p})=>atDepth(p,0.245)&&close(p[2][1],2.05)&&clear(g));
   assert.equal(entry.length,1,'separate pedestrian door');
   edge(vertices(entry[0].g));
   assert.equal(panesAt(market,0.29,0.05).length,2,'recessed doors');
   const bay=market.filter(({p})=>atDepth(p,0.2)&&close(p[2][1],0.34));
   assert.equal(bay.length,1);
   edge(vertices(bay[0].g));
   const returns=market.filter(({p})=>p.length===6&&close(p[0][2],0.11)&&close(p[1][2],0.2)&&p[0][1]<0);
   assert.equal(returns.length,2,'bay ends');
   for(const {g} of returns)edge(vertices(g));
   const ramp=market.filter(({p})=>p.length===6&&atDepth(p,1.85)&&p[0][1]<0);
   assert.equal(ramp.length,4);
   for(const {g} of ramp)edge(vertices(g));
   const rampEnd=market.find(({p})=>p.length===6&&close(p[0][2],0)&&close(p[1][2],1.85)&&close(p[2][1],0.03)&&p[0][1]<0);
   assert.ok(rampEnd);
   edge(vertices(rampEnd.g));
   const toe=market.find(({p})=>p.length===6&&close(p[0][2],0)&&close(p[1][2],1.85)&&
    close(p[2][0],ramp.at(-1).p[1][0])&&close(p[5][2],0));
   assert.ok(toe,'ramp meets lot across its width');
   edge(vertices(toe.g).slice(4));
   const deck=market.filter(({p})=>p.length===6&&close(p[0][2],0)&&close(p[1][2],1.85)&&close(p[2][2],1.85)&&p[2][0]>p[0][0]+1);
   assert.equal(deck.length,4,'complete ramp');
   for(const {g} of deck)assert.ok(g.attributes.snowHeight.array.every(y=>y>=2.15),'snow reaches ramp toe');
   snow(lip,low?5:16);
   const brand=east.filter(({p,g})=>clear(g) && p.every(([x,y,z])=>x>3.9 && x<18 && y>4.5 && y<6.9 && z>2.3));
   assert.equal(brand.length,29,'grocery name on the bowed green fascia');
   for(const [turn,count,frames] of [[90,5,2],[0,5,1],[180,1,1]]){
    const side=onWall(544,turn);
    const panes=panesAt(side,0.2,0.12);
    assert.equal(panes.length,count,'corner glass');
    if(turn===90)assert.equal(panes.filter(({p})=>p[0][0]>-2.12).length,4,'four large panes beside blade');
    if(turn!==0){
     assert.equal(panesAt(side,0.2,0.44).length,1,'one raised sidelight');
     if(!low)assert.equal(panesAt(side,0.29,0.91).length,1,'one pull handle');
    }
    const jambs=side.filter(({p})=>atDepth(p,0.155)&&close(p[2][1],2.99));
    assert.equal(jambs.length,frames);
    for(const {g} of jambs)edge(vertices(g));
   }
   const service=onWall(544,180);
   for(const x of [-8.79,3.99]){
    const bay=service.filter(({g,p})=>clear(g) && atDepth(p,.31) &&
      p.every(([u,y])=>Math.abs(u-x)<.61 && y>=1 && y<2.13));
    assert.equal(bay.length,2,'a pair of windows facing Reynolds');
    assert.ok(service.some(({p})=>atDepth(p,.5) && close(p[0][0],x-1.25) &&
      close(p[2][1],byId(544).ridge+.16)), 'white cap over the service window');
   }
   const nameplate=service.filter(({g,p})=>clear(g) && atDepth(p,.51) &&
     p.every(([x,y])=>x>-5.5 && x<.3 && y>4 && y<4.8));
   assert.equal(nameplate.length,34,'the restaurant name runs between both windows');
   const piers=diner.filter(({p})=>p.length===6&&p[0][1]<0.2&&close(p[1][2],0.46)&&p[2][1]>5);
   assert.equal(piers.length,6,'blade and corner pier with two returns each');
   for(const {g} of piers)edge(vertices(g));
   snow(diner.filter(({p})=>p.every(v=>close(v[1],byId(544).ridge+0.16))&&p.some(v=>v[2]<-30)),1);
  }else if(id===3171||id===39){
   function threshold(turn,door,margin,depth){
    const step=boxes.find(q=>{
     const pts=local(id,turn,q);
     return [door[0][0]-margin,door[1][0]+margin].every(x=>pts.some(p=>close(p[0],x)&&close(p[2],depth)));
    });
    assert.ok(step&&close(contact(step),floor+door[0][1]),'landing meets the door and ground');
   }
   const faces=parts.filter(g=>g.attributes.position.count===6);
   function snow(turn,width,y){
    const surface=faces.find(g=>{
     const pts=local(id,turn,vertices(g)),xs=pts.map(p=>p[0]);
     return close(Math.max(...xs)-Math.min(...xs),width)&&close(Math.max(...pts.map(p=>p[1])),y)&&
      Math.abs(g.attributes.normal.getY(0))>0.95;
    });
    assert.ok(surface&&surface.attributes.snowHeight.array.every(h=>h>3),'snow on each roof surface');
   }
   if(id===3171){
    for(const turn of [0,90,-90])checkWall(3171,turn);
    for(const turn of [0,180])checkWall(3169,turn);
    const rear=byId(3169);
    checkWall(3169,90,rear.width-anchor.length);
    for(const [box,turn,count] of [[3171,0,6],[3171,90,3],[3171,-90,2],[3169,90,1],[3169,180,3],[3169,0,2]]){
     const panes=quads.map(q=>local(box,turn,q)).filter(q=>q.every(p=>close(p[2],0.155))&&
      close(q[0][1],0.15)&&q[2][1]>3&&q[1][0]-q[0][0]>0.5);
     assert.equal(panes.length,count,`branch glazing at ${box} turn ${turn}`);
    }
    assert.equal(panes(id,0,0.72,0.18).length,2,'double glass doors');
    const doors=panes(id,0,1.84,0.08,0.155);
    assert.equal(doors.length,1);
    threshold(0,doors[0],0.08,1.08);
    const posts=solids.filter(s=>close(s.half,0.13)).map(s=>local(id,0,[[...toMapW(s.x,s.z),floor]])[0]);
    for(const sign of [-1,1])assert.equal(posts.filter(([x,,z])=>x*sign>anchor.length/2-0.7&&z>0).length,3,'bollards at each end');
    const roof=Math.max(anchor.ridge,rear.ridge+rear.floorGround-floor)+0.12;
    snow(0,anchor.length+1.58,roof);
    snow(0,rear.width+1.49,roof);
    assert.ok(Math.max(...parts.flatMap(vertices).map(p=>p[2]))>floor+roof+3,'tower above the roof');
   }else{
    for(const [turn,bays,count,width] of [[180,14,6,anchor.length],[90,5,1,anchor.width]]){
     checkWall(39,turn);
     const w=(width/bays-0.92)/4-0.14,doors=panes(39,turn,w,0.12);
     assert.equal(doors.length,count,'observed shop doors');
     for(const door of doors)threshold(turn,door,0.07,0.74);
     assert.equal(panes(39,turn,w,0.41).length,4*bays-count,'shop glazing');
     snow(turn,width,3.8);
    }
    assert.equal(panes(39,180,1.44,4.03).length,19,'cream section upper windows');
    assert.equal(panes(39,180,1.26,4.13).length,6,'brick section upper windows');
    const sign=faces.filter(g=>local(39,90,vertices(g)).every(p=>close(p[2],.476)));
    checkSpacing(sign);
    const letters=sign.map(g=>local(39,90,vertices(g)));
    const lines=letters.filter(p=>p[1][0]-p[0][0]>7);
    assert.equal(lines.length,2,'blue rules either side of the name');
    assert.ok(lines.some(p=>p[0][0]>5) && lines.some(p=>p[1][0]<-5));
    for(const [bottom,h,span] of [[6.045,1.029,9.35],[5.19,.55,6.31]]){
     const text=letters.filter(p=>p.every(([,y])=>y>=bottom-.001 && y<=bottom+h+.001));
     const xs=text.flat().map(p=>p[0]);
     assert.ok(text.length>24 && close(Math.min(...xs),-span/2) && close(Math.max(...xs),span/2));
    }
    assert.ok(sign.every(g=>g.attributes.snowHeight.array.every(y=>y===0)),'snow stays off the lettering');
    assert.equal(solids.length,35,'posts, marker, plinths and landings');
   }
   const glass=faces.filter(g=>local(id,id===39?180:0,vertices(g)).every(p=>close(p[2],0.2)));
   assert.ok(glass.length>0&&glass.every(g=>g.attributes.snowHeight.array.every(y=>y===0)),'snow stays off the glass');
  }else if(id===3276){
   assert.equal(others,6,'four poles and two step strips');
   for(const [id,turn] of [[3276,0],[3276,-90],[3276,90],[3274,90],[3274,-90],[206,90],[3275,90],[3277,0],[3279,90],[3279,180]])checkWall(id,turn);
   checkWall(3274,0,byId(3274).length-byId(3276).length);
   assert.equal(quads.filter(q=>q[1][2]===q[0][2]&&Math.abs(Math.hypot(q[1][0]-q[0][0],q[1][1]-q[0][1])-2.44)<0.002&&
    Math.abs(q[0][2]-(byId(3276).floorGround??byId(3276).ground)-0.44)<0.002).length,11,'tall gallery bays');
   assert.equal(panes(3277,0,1.02,3.78).length,8,'office upper windows');
   assert.ok(panes(3277,0,1.02,1.36).length>=6,'office lower windows');
   for(const turn of [0,90])assert.equal(panes(3279,turn,1.3,0.38).length,1,'glazed west corner');
   const stairs=boxes.filter(q=>{const xs=local(3275,90,q).map(p=>p[0]);return close(Math.max(...xs)-Math.min(...xs),10);});
   assert.equal(stairs.length,4,'four treads');
   const tops=stairs.map(contact).sort((a,b)=>a-b);
   for(let i=1;i<4;i++)assert.ok(tops[i]-tops[i-1]>0.08,'separate risers');
   console.log('Hall tread heights',tops.map(t=>t.toFixed(2)));
  }else{
   assert.equal(others,17,'five columns and seven thresholds');
   checkWall(100,180);
   for(const turn of [90,180,-90])checkWall(3071,turn);
   const gables=parts.filter(g=>g.attributes.position.count===3);
   const eave=byId(100).floorGround+byId(100).eave;
   const peaks=gables.map(vertices).filter(q=>close(q[0][2],eave-0.23)).map(q=>local(100,180,q)).sort((a,b)=>a[0][0]-b[0][0]);
   assert.equal(peaks.length,12,'six pairs of eave gables');
   for(let i=1;i<peaks.length;i++)assert.ok(peaks[i][0][0]-peaks[i-1][1][0]>0.04,'separate gables');
   assert.equal(gables.length,20,'seven door hoods and the portico');
   assert.ok(gables.map(g=>local(3071,180,vertices(g))).some(q=>Math.abs(q[2][0])<0.1&&q[2][1]<4.5&&q[2][2]>1),'central hood');
   assert.equal(panes(3071,180,1.52,3.46,0.52).length,4,'upper entry windows');
   const slopes=parts.filter(g=>g.attributes.position.count===6&&Math.abs(g.attributes.normal.getY(0))>0.5&&Math.abs(g.attributes.normal.getY(0))<0.99);
   assert.equal(slopes.length,2*gables.length,'two slopes per gable');
   for(const g of slopes)assert.ok(g.attributes.snowHeight.array.every(h=>h>2.15),'each gable slope takes winter snow');
   const doors=panes(100,180,1.24,0.16);
   assert.equal(doors.length,6);
   for(const door of doors){
    const threshold=boxes.find(q=>{
     const pts=local(100,180,q),xs=pts.map(p=>p[0]);
     return close(Math.min(...xs),door[0][0]-0.08)&&close(Math.max(...xs),door[1][0]+0.08)&&close(Math.max(...pts.map(p=>p[2])),0.25);
    });
    assert.ok(threshold&&close(contact(threshold),byId(100).floorGround+0.08),'threshold reaches the door frame');
   }
  }
  for(const s of solids){
   const polygon=corners(s).slice(1),centre=toMapW(s.x,s.z);
   // Three mapped dirt tracks run under the hall. Its walls keep clear of the streets.
   const list=id===3276&&isBase(s)?near.filter(r=>r.kind<4):near;
   // Long thin plinths run parallel to the street. Bound each metre of the strip separately.
   const n=Math.ceil(2*s.half),step=s.half/n;
   let gap=Infinity;
   for(let i=0;i<n;i++){
    const d=(2*i+1)*step-s.half;
    gap=Math.min(gap,roadGap(centre[0]+d*Math.sin(s.heading),centre[1]+d*Math.cos(s.heading),list)-Math.hypot(step,s.halfWidth));
   }
   roadMin=Math.min(roadMin,gap);
   assert.ok(gap>0.8,'front solid off road');
   assert.ok(!walks.some(w=>overlaps(polygon,w)),'front solid off walk');
   assert.ok(surveyed.every(([e,n])=>{
    const [x,z]=toLocal({e:centre[0],n:centre[1],az:s.heading*180/Math.PI},e,n);
    return Math.hypot(Math.max(0,Math.abs(x)-s.half),Math.max(0,Math.abs(z)-s.halfWidth))>0.65;
   }),'front solid off pole');
  }
  // Every grounded part, including the lowest stair tread, sits inside a collision rectangle.
  const grounded=parts.filter(g=>g.attributes.position.count>6&&vertices(g).some(([e,n,y])=>y<groundMap(e,n)));
  assert.ok(grounded.length>=minGrounded);
  for(const g of grounded)for(const [e,n] of vertices(g))assert.ok(solids.some(s=>{
   const [x,z]=toLocal({e:s.x+V[0],n:V[1]-s.z,az:s.heading*180/Math.PI},e,n);
   return Math.abs(x)<=s.half+0.002&&Math.abs(z)<=s.halfWidth+0.002;
  }),'collision covers grounded part');
  const raised=new Kit(low,V,ground,true);
  streetFronts(raised,name,site,{...land,exag:1.5,seaLevel:2});
  const first=vertices(raised.parts.get(null)[0]);
  assert.ok(Math.abs(Math.min(...first.map(p=>p[2]))-(2+(floor-2)*1.5+(pair.north?0.34:0)))<0.002,'floor follows the exaggerated land');
  const build=fronts=>buildGroup(name,site,ground,low,roads,baked,paved,{},true,fronts);
  const before=build(pair.previous&&{...land,walls:pair.previous}),after=build({...land,walls:pair.combined});
  assert.deepEqual([...before.models.keys()],[...after.models.keys()]);
  assert.deepEqual(after.solids.slice(before.solids.length),solids);
  assert.equal(after.triangles-before.triangles,counts);
  // The shared paint mesh also casts into the phone shadow map.
  triangles+=counts*(pair.north&&low?2:1);draws+=after.meshes-before.meshes;
 }
 if(pair.north)console.log('North base against land (m)',Math.min(...gapsAtGround).toFixed(3),Math.max(...gapsAtGround).toFixed(3));
 assert.equal(draws,0);assert.ok(triangles<=pair.limit[low?0:1]);
 console.log(`Fronts ${pair.label} ${low?'LOW':'HIGH'}: +${triangles} triangles, +${draws} draws, gaps ${Math.min(...gaps).toFixed(4)}..${Math.max(...gaps).toFixed(4)} m, road clearance >= ${(Math.floor(roadMin*100)/100).toFixed(2)} m`);
}

console.log(`PASS port-hawkesbury: 7 baked records replaced, ${site.solids.length} solids at least ${worst.toFixed(2)} m off every carriageway, lots ${JSON.stringify(summary)}`);
