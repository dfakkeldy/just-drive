// Bundle with esbuild (tools/check-port-hawkesbury.sh), then run from the repository root.
// Port Hawkesbury (the project brief): the site's rules against the baked land, no data change.
import {createHash} from 'node:crypto';
import {harmonizeSharedBuildings} from '../web/src/shared-buildings.ts';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {PortHawkesburySite,PH_PLACES,PH_ITEMS,PH_SIGNS,PH_LOTS,PH_PADS,PH_GROUPS,GARAGE_APRON,PLACE_VEHICLES,PAVED_ORIGIN,PAVED_TILE,PAVED_RES,PAVED_SIDE,aimDrops,layoutLot,lotSolids,parkedPose,lotToMap,lotBox,pavedKeys,pavedTest,toMap,toLocal,inLot,outline,inRing,segDist,STALL_W,STALL_D} from '../web/src/port-hawkesbury-site.ts';
import {CORNER_SLACK,strips} from '../web/src/site-solids.ts';
import {pushOut,PARKED_SIZE} from '../web/src/parked.ts';
import {png} from './quarry-height-read.mjs';
import {gunzipSync} from 'node:zlib';
import {Buildings,readBuildingStyles,applyBuildingFoundations} from '../web/src/buildings.ts';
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
assert.deepEqual(gone,[36,103,398,541,542,1133,1991,3073,3074]);
const renumbered=baked.map(b=>({...b,id:b.id+9000,...(b.buildingId===undefined?{}:{buildingId:b.buildingId+9000})}));
assert.deepEqual(site.buildings(renumbered).map(b=>[b.x,b.y]),site.buildings(baked).map(b=>[b.x,b.y]));
// Each model covers the baked box it replaces, and the garage, store and dealers keep the baked footprints.
for(const [name,p] of Object.entries(PH_PLACES))for(const spot of p.replaces){
 const b=baked.find(b=>Math.hypot((b.site??b).x-spot[0],(b.site??b).y-spot[1])<=6);
 assert.ok(b,`${name}: a baked box still stands on its spot`);
 for(const w of baked.filter(x=>(x.buildingId??x.id)===(b.buildingId??b.id))){
  const [x,z]=toLocal(p,w.x,w.y);
  if(name==='southGas'&&w.id===541){
   assert.ok(Math.abs(x)<5&&Math.abs(z)<5.25,'the old apron box is under the new roof');
   continue;
  }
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
for(const [i,d] of aimed.entries()){
 if(d===props[i])continue;
 const [place]=Object.entries(PH_PLACES).find(([,p])=>p.rects.some(r=>{const [x,z]=toLocal(p,d.x,d.y);return x>=r[0]-0.3&&x<=r[1]+0.3&&z>=r[2]-0.3&&z<=r[3]+0.3;}))??[];
 assert.ok(place,`drop to ${props[i].building} ends on a model`);
 assert.ok(d.height<=(props[i].building===36?3.8:4.0)-0.3&&d.ground===null,`drop to ${props[i].building} below the wall top`);
}
assert.deepEqual(aimed.filter((d,i)=>d!==props[i]).map(d=>d.building).sort(),props.filter(d=>[36,398,541,542,103,3073,3074,1991,1133].includes(d.building)).map(d=>d.building).sort(),'every drop to a replaced box is re-aimed');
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
 summary[ref]={stalls:count('stall'),islands:count('island'),accessible:count('accessible'),poles:L.poles.length,cars:L.cells.filter(c=>c.parked).length,curbs:L.curbs.length,hatch:L.hatch.length,teardrops:L.teardrops.length};
 assert.ok(count('stall')>=100,`${ref}: ${count('stall')} stalls`);
 assert.ok(L.poles.length>=4,`${ref}: ${L.poles.length} poles`);
 if(lot.accessible)assert.equal(count('accessible'),4,`${ref}: four accessible stalls`);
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
const poles=read(AREA+'props.json').poles.map(p=>[p.x,p.y]);
const modern=readFileSync('web/src/main.ts','utf8');
assert.match(modern,/hawkesburySite = ERA\.modern && AREA\.hawkesbury/);
assert.match(modern,/new part\.PortHawkesbury\([^;]*mappedBuildings, drawnBuildings/);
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
 checkSouth(low,walks,surveyed,place);
 for(const pair of pairs)checkPair(low,pair,walks,surveyed,place);
}
// Build through the normal runner. Isolate one station to count its geometry without the lot.
function station(name,ref,low,baseline=false){
 const group=PH_GROUPS[name];
 try{
  PH_GROUPS[name]={places:[ref],lots:[],items:[]};
  // The two existing station fingerprints use flat land with winter attributes.
  return buildGroup(name,baseline?new PortHawkesburySite([628151,5052750]):site,
   baseline?()=>0:ground,low,[],[],()=>false,{},baseline);
 }finally{PH_GROUPS[name]=group;}
}
// Load the station through the game's winter switch and inspect its shared paint mesh.
function winterStation(low,exag){
 const group=PH_GROUPS.plaza,seaLevel=-0.2;
 const height=(x,z)=>seaLevel+(ground(x,z)-seaLevel)*exag;
 try{
  PH_GROUPS.plaza={places:['southGas'],lots:[],items:[]};
  const ready=[...groupPoints('plaza'),...frontPoints('plaza')].map(p=>site.world(...p));
  const terrain={seaLevel,exag,uniforms:{winterCover:{value:1}},constructionHeightAt:height,
   levelAt:(x,z)=>ready.some(p=>p.x===x&&p.z===z)?8:0};
  const station=new PortHawkesbury(site,terrain,low,roads,baked,walls);
  station.update(site.world(PH_PLACES.southGas.e,PH_PLACES.southGas.n),0);
  assert.deepEqual(station.names,['plaza']);
  const mesh=station.group.getObjectByName('ph-west-paint');
  assert.ok(mesh.visible&&mesh.geometry.hasAttribute('snowHeight'),'winter station has snow heights');
  const pos=station.built.get('plaza').decal.attributes.position;
  // Sample the interior as well as the edges of every asphalt and concrete triangle.
  let min=Infinity,max=-Infinity;
  const n=96;
  for(let i=0;i<pos.count;i+=3){
   const a=pos.array.subarray(i*3,i*3+9);
   for(let j=0;j<=n;j++)for(let k=0;k<=n-j;k++){
    const w=n-j-k;
    const x=(w*a[0]+j*a[3]+k*a[6])/n,y=(w*a[1]+j*a[4]+k*a[7])/n,z=(w*a[2]+j*a[5]+k*a[8])/n;
    const gap=y-height(x,z);
    min=Math.min(min,gap);max=Math.max(max,gap);
   }
  }
  console.log('Station pads',low?'LOW':'HIGH',exag,min.toFixed(5),max.toFixed(5));
  assert.ok(pos.count>0&&min>=-0.3&&max<=0.15,'station pads follow the terrain');
  return mesh.geometry.attributes;
 }finally{PH_GROUPS.plaza=group;}
}
function checkSouth(low,walks,surveyed,place){
 // Before the new place, on level ground. Include colours, UVs, normals, snow and the pads.
 for(const [group,ref,phone,desktop] of [
  ['plaza','gasBar','4f7ac132d8bbd13268ff','4b0f79295e15f71eecff'],
  ['eastNorth','eastGas','82b1be6da398afe72e57','53a113848d51d87f21e3'],
 ]){
  const base=station(group,ref,low,true),hash=createHash('sha256');
  for(const g of [...base.models.values(),base.decal])for(const key of Object.keys(g.attributes).sort())
   hash.update(JSON.stringify(Array.from(g.attributes[key].array,v=>Math.round(v*10000))));
  assert.equal(hash.digest('hex').slice(0,20),low?phone:desktop,ref+' unchanged');
 }
 // The retired flat shop had a large-building look. Use the old geometry inputs, including the shared styles.
 const old=baked.filter(b=>b.id===541||b.id===542).map(b=>b.id===542?{...b,kind:'large'}:b);
 const styles=readBuildingStyles(read(AREA+'building-styles.json'));
 styles[542]={...styles[542],roofShape:'flat',entrance:'none'};
 const prior=harmonizeSharedBuildings(old,styles,roads,new Set(['542']));
 const removed=new Buildings(prior.buildings,V,1,0,prior.styles).triangles;
 const built=station('plaza','southGas',low);
 const group=PH_GROUPS.plaza;
 assert.equal(group.places.filter(p=>p==='southGas').length,1);
 const full=()=>buildGroup('plaza',site,ground,low,roads,baked,paved,{},true);
 const after=full();
 let before;
 try{
  PH_GROUPS.plaza={...group,places:group.places.filter(p=>p!=='southGas')};
  before=full();
 }finally{PH_GROUPS.plaza=group;}
 assert.deepEqual([...built.models.keys()],[null],'only vertex paint');
 assert.deepEqual([...after.models.keys()],[...before.models.keys()]);
 const draws=after.meshes-before.meshes;
 assert.equal(draws,0);
 assert.equal(after.triangles-before.triangles,built.triangles);
 // Count the shadow pass too on LOW, even for the lit apron.
 const net=(built.triangles-removed)*(low?2:1);
 assert.ok(net<=(low?600:2500),'station triangles including the phone shadow pass');
 const ref={e:628525.3,n:5052549.5,az:296},map=(x,z)=>toMap(ref,x,z);
 const at=(x,z)=>groundMap(...map(x,z)),floor=at(0,0);
 const close=(a,b)=>Math.abs(a-b)<0.002;
 const {position:pos,snowHeight:snow,normal}=winterStation(low,1);
 winterStation(low,2.5);
 const points=Array.from({length:pos.count},(_,i)=>{
  const [x,z]=toLocal(ref,...toMapW(pos.getX(i),pos.getZ(i)));
  return {x,z,y:pos.getY(i),ny:normal.getY(i),snow:snow.getX(i)};
 }).filter(p=>Math.abs(p.x)<20&&Math.abs(p.z)<21); // Exclude the other plaza fronts.
 function roof(y,x0,x1,z0,z1){
  const q=points.filter(p=>close(p.y,y)&&p.ny>0.99);
  assert.ok(q.length&&q.every(p=>p.snow>4),'winter snow on roof');
  for(const x of [x0,x1])for(const z of [z0,z1])
   assert.ok(q.some(p=>close(p.x,x)&&close(p.z,z)),'roof corner in place');
 }
 roof(floor+5.23,-5,5,-5.25,5.25);
 roof(at(-13.5,-9.4)+4.51,-13.59,1.69,-19.29,-9.31);
 const solids=place.solids.filter(s=>Math.hypot(s.x+V[0]-ref.e,V[1]-s.z-ref.n)<25);
 const blocked=(x,z)=>solids.some(s=>{
  const [a,b]=toLocal({e:s.x+V[0],n:V[1]-s.z,az:s.heading*180/Math.PI},...map(x,z));
  return Math.abs(a)<=s.half+0.002&&Math.abs(b)<=s.halfWidth+0.002;
 });
 const gaps=[];
 function contact(x,z,y){
  const gap=y-at(x,z);
  gaps.push(gap);
  assert.ok(gap>=-0.3&&gap<=0.15,'foundation at land level');
  assert.ok(blocked(x,z),'grounded geometry is solid');
 }
 for(const x of [-3,3])for(const z of [-3.6,3.6]){
  const post=points.filter(p=>close(Math.hypot(p.x-x,p.z-z),0.26));
  const foot=at(x,z);
  assert.ok(post.length>=36&&close(Math.min(...post.map(p=>p.y)),foot)&&
   close(Math.max(...post.map(p=>p.y)),floor+4.36),'round column from ground to canopy');
  for(const p of post)contact(p.x,p.z,foot);
  for(const a of [x-2,x+0.55])for(const b of [z-0.59,z+0.59]){
   const corner=points.filter(p=>close(p.x,a)&&close(p.z,b));
   assert.ok(corner.some(p=>close(p.y,foot+0.19)),'island under column');
   contact(a,b,Math.min(...corner.map(p=>p.y)));
  }
 }
 // Sample the bottom edge of every wall panel, including the dips between the corners.
 let length=0;
 for(let i=0;i<points.length;i+=3){
  const bottom=points.slice(i,i+3).filter(p=>p.z<=-9.39&&p.y<at(p.x,p.z));
  if(bottom.length!==2)continue;
  const [a,b]=bottom;
  length+=Math.hypot(a.x-b.x,a.z-b.z);
  for(let j=0;j<=8;j++)contact(a.x+(b.x-a.x)*j/8,a.z+(b.z-a.z)*j/8,a.y+(b.y-a.y)*j/8);
 }
 assert.ok(close(length,2*(15.1+9.8)),'whole shop perimeter seated');
 const canopy=box(ref.e,ref.n,5,5.25,ref.az*Math.PI/180);
 for(const s of solids){
  const poly=corners(s).slice(1);
  assert.ok(!walks.some(w=>overlaps(poly,w)),'off both sidewalk plans');
  for(const pt of surveyed){
   const [x,z]=toLocal(ref,...pt);
   assert.ok(Math.abs(x)>5.8||Math.abs(z)>6.05,'canopy clear of poles');
   assert.ok(!inRing(pt,poly)&&poly.every((p,i)=>segDist(pt,p,poly[(i+1)%4])>0.65),'off surveyed pole');
  }
 }
 for(const d of aimed.filter(d=>[541,542].includes(d.building))){
  const [x,z]=toLocal(ref,d.x,d.y);
  assert.ok(close(x,1.6)&&z>-19.2&&z<-9.4,'service drop on shop wall');
  const pole=read(AREA+'props.json').poles.find(p=>p.road===d.road&&p.n===d.n);
  assert.ok(edgeSamples([[pole.x,pole.y],[d.x,d.y]]).every(p=>!inRing(p,canopy)),'drop clear of canopy');
 }
 // Sweep a 4.8 by 2 m car along all three lanes, then through both drive openings.
 const obstacles=solids.map(s=>corners(s).slice(1));
 function sweep(x,z,turn){
  const h=(ref.az+turn)*Math.PI/180,car=box(...map(x,z),2.4,1,h);
  assert.ok(obstacles.every(o=>!overlap(car,o)),'clear lane');
  const w=site.world(...map(x,z)),body={...w,heading:h,vx:0,vz:0,speed:0};
  place.resolveSolids(body);
  assert.ok(close(body.x,w.x)&&close(body.z,w.z),'car passes through');
 }
 for(const z of [-6.5,0,6.5])for(let x=-12;x<=12;x+=0.25)sweep(x,z,0);
 for(const x of [-10,-0.7,9])for(let z=-6.5;z<=11;z+=0.25)sweep(x,z,90);
 console.log('South station',low?'LOW':'HIGH',{added:built.triangles,removed,net,draws,
  ground:[Math.min(...gaps),Math.max(...gaps)].map(v=>v.toFixed(3))});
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
 for(let t=0;t<10000;t+=500){
  scene.update(view,t);
  await new Promise(resolve=>setImmediate(resolve));
 }
 const expected=['reeves','plaza']; // Point Tupper truck chase view on main.
 assert.deepEqual([...started],expected,'LOW group start order');
 assert.deepEqual(scene.names,expected,'LOW groups built at the start');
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

console.log(`PASS port-hawkesbury: 9 baked records replaced, ${site.solids.length} solids at least ${worst.toFixed(2)} m off every carriageway, lots ${JSON.stringify(summary)}`);
