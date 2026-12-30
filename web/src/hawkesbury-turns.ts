import { edgesAt, pavementTone, type Profile, type StreetField } from './hawkesbury-road-field';
import type { Point } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';
import type { ObservedRoadSign } from './road-signs';
import type { Road } from './roads';
import type { PlantedTree } from './trees';
import { frameToMap } from './site-kit';
import { RAIL } from './guardrail-rules';
import { railwayRoad } from './railway-road';

// The road lines meet inside the junction. The two right turns swing
// well outside those lines before joining their respective through lanes.
const industrialTurn:Point[] = [
  [629009.87,5052284.75], [629011.04,5052280.92], [629012.21,5052277.08],
  [629013.34,5052273.23], [629014.29,5052269.34], [629015.0,5052265.43],
  [629015.5,5052261.49], [629015.66,5052257.53], [629015.49,5052253.57],
  [629015.02,5052249.63], [629014.4,5052245.69], [629013.51,5052241.79],
  [629012.3,5052237.98], [629010.01,5052232.41],
];
const through:Point[] = [
  [629009.87,5052284.75], [629012.93,5052282.09], [629016.0,5052279.43],
  [629019.06,5052276.77], [629022.12,5052274.11], [629025.19,5052271.45],
  [629028.25,5052268.79], [629031.31,5052266.13], [629035.91,5052262.14],
];
const trunkTurn:Point[] = [
  [629067.19,5052296.92], [629063.75,5052294.97], [629060.31,5052293.02],
  [629056.87,5052291.07], [629053.42,5052289.14], [629049.93,5052287.32],
  [629046.38,5052285.65], [629042.75,5052284.23], [629039.03,5052283.16],
  [629035.21,5052282.49], [629031.34,5052282.22], [629027.44,5052282.28],
  [629023.52,5052282.53], [629019.61,5052283.07], [629015.71,5052283.73],
  [629009.87,5052284.75],
];

function match(roads:readonly Road[], trace:Point[], turn=false) {
  // A duplicate in reverse can offer a second, opposite start. The
  // rail and paint stations also require the entire line to be open.
  const follows=(r:Road,reverse=false)=>r.pts.every(([x,y],i)=>{
    const [e,n]=trace[reverse ? trace.length-1-i : i];
    return Math.hypot(x-e,y-n)<.025;
  });
  const all=roads.filter(r=>r.pts.length===trace.length && (follows(r) || follows(r,true)));
  const r=all[0];
  if(all.length!==1 || r.name!=='Reeves Street' || !follows(r) || r.openRange || railwayRoad(r) ||
      (r.startDirection!==undefined && !(turn && r.startDirection===1)) ||
      r.bridge || r.kind!==1 || r.halfWidth!==3.6 || r.pavement ||
      r.taper || r.correction || r.guardrailRuns?.length || r.railOffset || r.railEdges ||
      roads.some(other=>other!==r && other.id===r.id))return;
  return r;
}

const axis={e:629035.91,n:5052262.14,az:42};
const map=(x:number,y:number):Point=>frameToMap(axis,x,y);

// A measured right edge for the steel, including the wider strip behind
// the sidewalk. The left side of each turn keeps its normal shoulder.
function outside(rail:[number,number][]):NonNullable<Road['railEdges']> {
  const profile:Profile={edges:rail.map(([m,x])=>[m,-3.6,x-RAIL.shoulder]),curbs:[],wear:[]};
  return {reach:Math.max(...profile.edges.map(p=>p[2])),
    at:(m,side)=>edgesAt(profile,m)[side<0?0:1]};
}
const westBeam=outside([[0,15.9],[4,13.44],[8,11.03],[12,8.82],[16,6.61],[20,5.22],
  [24,4.58],[28,4.91],[32,5.42],[36,6.39],[40,7.82],[44,9.59],[48,11.14],[54,12.92]]);
const eastBeam=outside([[0,11.3],[4,10.01],[8,9.13],[12,8.27],[16,6.9],[20,5.4],
  [24,4.72],[28,4.41],[32,4.24],[36,4.48],[40,4.75]]);
function surface(field:StreetField,r:Road,edges:Profile['edges'],curbs:Profile['curbs']) {
  const along=[0];
  for(let i=1;i<r.pts.length;i++){
    const [x,y]=r.pts[i], [a,b]=r.pts[i-1];
    along.push(along[i-1]+Math.hypot(x-a,y-b));
  }
  field.add(r.pts,along,{edges,highway:true,plain:true,curbs,wear:[]},1);
}

function path(out:PaintShape[], points:Point[], width:number, walk=false,
    colour:'white'|'yellow'='white', approach=false) {
  const band=(i:number):[Point,Point]=>{
    const [x,y]=points[i], [a,b]=points[Math.max(0,i-1)], [e,n]=points[Math.min(points.length-1,i+1)];
    const dx=e-a, dy=n-b, k=width*.5/Math.hypot(dx,dy);
    // The inner and outer corners meet the last installed concrete slab.
    if(walk && approach && i===0)return [map(-11.2562,-141.0411),map(-9.75648,-141.07017)];
    return [map(x-dy*k,y+dx*k),map(x+dy*k,y-dx*k)];
  };
  const mix=(a:Point,b:Point,t:number):Point=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
  let [a,b]=band(0);
  for(let i=1;i<points.length;i++){
    const [c,d]=band(i);
    const count=Math.max(1,Math.floor(Math.min(Math.hypot(a[0]-c[0],a[1]-c[1]),Math.hypot(b[0]-d[0],b[1]-d[1]))/1.01));
    for(let j=0;j<count;j++){
      const u=j/count, v=(j+1)/count;
      const quad=[mix(a,c,u),mix(a,c,v),mix(b,d,v),mix(b,d,u)];
      const row={street:approach?'Reeves approach':'Reeves Street',station:i,baseEnd:approach?110:61,colour};
      if(walk){
        const h=!approach && i===points.length-1 ? .021 : .113;
        const start=approach && i===1 ? .004 : .113;
        const z=(t:number)=>start+(h-start)*t;
        out.push({...row,points:quad,tint:[.55,.52,.45],heights:[z(u),z(v),z(v),z(u)]});
        for(const [p,q] of [[0,1],[2,3]]) {
          const first=p?z(v):z(u),last=p?z(u):z(v);
          out.push({...row,points:[quad[q],quad[p],quad[p],quad[q]],tint:[.37,.35,.31],heights:[last,first,-.12,-.12]});
        }
      }else out.push({...row,points:quad,lift:.011});
    }
    a=c;b=d;
  }
}

// Keep grass and tree roots off the walk, including trees added back to
// an empty tile by the roadside planting pass. Test only its small box.
const upperWalk:Point[]=[[-10.506,-141.056],[-11.23,-136.48],[-12.66,-125.63],[-13.07,-111.28],
    [-13.44,-88.69],[-13.46,-82.1],[-13.39,-69],[-13.24,-55]];
const lowerWalk:Point[]=[[-13.24,-55],[-13.09,-41],[-12.99,-33],[-13.12,-28.5],[-13.51,-23.98],
    [-14.46,-20.85],[-15.63,-18.9],[-16.82,-17.35],[-17.64,-16.23]];
const walk=[...upperWalk,...lowerWalk.slice(1)].map(([u,v])=>map(u,v));
const west=Math.min(...walk.map(p=>p[0]))-1.2, east=Math.max(...walk.map(p=>p[0]))+1.2;
const south=Math.min(...walk.map(p=>p[1]))-1.2, north=Math.max(...walk.map(p=>p[1]))+1.2;
function concrete(e:number,n:number) {
  if(e<west || e>east || n<south || n>north)return false;
  for(let i=1;i<walk.length;i++){
    const p=walk[i-1],q=walk[i];
    const x=e-p[0],y=n-p[1],dx=q[0]-p[0],dy=q[1]-p[1];
    const t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy)));
    if((x-t*dx)**2+(y-t*dy)**2<=1.18**2)return true;
  }
  return false;
}

// The seven map pieces narrow from four lanes to two. On the ground
// this is the widest part of the approach. Keep all traffic links.
const endStreet:Point[]=[
  [628911.47,5052372.7], [628917.83,5052367.56], [628924.11,5052362.29],
  [628930.32,5052356.95], [628936.51,5052351.59], [628942.7,5052346.23],
  [628948.87,5052340.85], [628955.04,5052335.48], [628961.21,5052330.1],
  [628967.38,5052324.72], [628973.55,5052319.35], [628979.73,5052313.97],
  [628985.91,5052308.61], [628992.08,5052303.24],
];
const endTaper:Point[]=[
  [628992.08,5052303.24], [628994.752,5052300.749], [628997.292,5052298.106],
  [628999.756,5052295.376], [629002.193,5052292.613], [629004.654,5052289.88],
  [629007.2,5052287.243], [629009.87,5052284.75],
];
function same(a:Point,b:Point) { return Math.hypot(a[0]-b[0],a[1]-b[1])<.012; }

function approachMarks(out:PaintShape[]) {
  const white=(...p:Point[])=>path(out,p,.138,false,'white',true);
  const yellow=(...p:Point[])=>path(out,p,.135,false,'yellow',true);
  // Connect to the lane paint on the last wide section. The two
  // left-turn lanes stop at different distances from the crossing.
  white([-6.066,-60.08],[-6.85,-49],[-7.29,-38],[-7.14,-25],[-7.31,-15.2]);
  white([-8.47,-140.1],[-9.84,-130.62],[-11.04,-118.25],[-11.27,-99.4],[-11.1,-85.1],[-11.46,-67],[-11.43,-41]);
  white([-6.61,-141.2],[-6.98,-117.06],[-6.87,-89.3],[-6.066,-60.08]);
  white([-3.34,-59.9],[-3.54,-45],[-3.58,-25.9],[-3.96,-12.03]);
  white([6.916,-60.076],[7.48,-49],[7.95,-40.6],[8.41,-35.44]);
  for(let v=-38.2;v<-16;v+=6)white([6.94,v],[6.74,v+2.11]);
  yellow([.715,-60.078],[.02,-45],[-.08,-25.9],[-.22,-18]);
  yellow([2.815,-60.077],[2.16,-45],[1.48,-32],[-.02,-18]);
  for(const [v,x] of [[-57,2.6],[-51,2.29],[-45,2.04],[-39,1.71],[-33,1.5],[-27,.92],[-21,.34]]){
    path(out,[[Math.max(-.13,.52-(v+57)*.039),v+1.17],[x,v-.8]],.27,false,'yellow',true);
  }
  // The hatched yellow divider continues up the hill towards town.
  for(let i=0;i<12;i++){
    const v=-129+i*5.92;
    const left=v< -123 ? -.05 : v< -75 ? -.03+(v+123)*.011 : .48;
    const right=2.04+(v+129)*.011;
    path(out,[[left+.11,v+1],[right-.1,v-.82]],.25,false,'yellow',true);
  }
  const arrow=(x:number,v:number,dir:number)=>{
    const paint=(pairs:Point[])=>{
      const points=pairs.map(([a,b])=>map(x+a*dir,v+b));
      if(dir<0)points.reverse();
      out.push({street:'Reeves approach',station:100+v,baseEnd:110,colour:'white',points,worn:true});
    };
    paint([[-.14,-1.44],[-.14,.22],[.14,.22],[.14,-1.44]]);
    paint([[-.14,.22],[.29,.81],[.45,.56],[.14,.06]]);
    paint([[.29,.81],[.96,.81],[.96,.56],[.45,.56]]);
    paint([[.84,1.32],[1.53,.67],[.84,.04]]);
  };
  for(const v of [-101.4,-76.8,-45.7,-25.35]){
    arrow(-9.31,v,-1);
    arrow(-5.39,v,1);
    arrow(-1.87,v,1);
  }
  path(out,upperWalk,1.48,true,'white',true);
}

// Local distances are measured along Highway 4 and across it toward
// the water. The sidewalk continues behind the outside right turn.
export function reevesApproach(roads:readonly Road[], entry:Road,field:StreetField,paint:PaintShape[],
    lots:import('./paved').LotPaint[],clear:(e:number,n:number)=>void) {
  const family=(r:Road)=>r.name==='Reeves Street' && !r.bridge && r.kind===1 &&
    !r.openRange && r.startDirection===undefined && !railwayRoad(r) &&
    r.correction==='width:Reeves Street' && r.pavement==='lane-paint';
  const tail=entry.pts.slice(-endStreet.length);
  if(!family(entry)||entry.halfWidth!==7.55||entry.taper||entry.pts.length!==123 ||
      roads.filter(r=>r.id===entry.id || r.name===entry.name && r.pts.length &&
        same(r.pts[0],entry.pts[0]) && same(r.pts.at(-1)!,endTaper[0])).length!==1 ||
      !tail.every((pt,i)=>same(pt,endStreet[i])))return;
  let baseEnd=0;
  for(let j=1;j<entry.pts.length;j++)baseEnd+=Math.hypot(entry.pts[j][0]-entry.pts[j-1][0],entry.pts[j][1]-entry.pts[j-1][1]);
  if(Math.abs(baseEnd-981.19447)>.005)return;
  for(let i=1;i<endTaper.length;i++){
    const pair=roads.filter(r=>r.name===entry.name && r.pts.length===2 &&
      (same(r.pts[0],endTaper[i-1]) && same(r.pts[1],endTaper[i]) ||
       same(r.pts[1],endTaper[i-1]) && same(r.pts[0],endTaper[i])));
    const r=pair[0];
    if(pair.length!==1 || !family(r) || roads.some(o=>o!==r&&o.id===r.id) ||
        !r.taper || !same(r.pts[0],endTaper[i-1]) ||
        Math.abs(r.taper[0]-(7.55-(i-1)*3.95/7))>.001 || Math.abs(r.taper[1]-(7.55-i*3.95/7))>.001)return;
  }
  // Offsets from the same straight survey line through all the tapers.
  // Positive is the side beside the walk.
  const stations:[number,number,number][]=[
    [-156,-6.93,8.16],[-142,-7.12,9.24],[-136,-7.35,9.92],[-126,-7.52,11.14],
    [-114,-7.86,11.48],[-99,-8.18,11.61],[-92,-8.26,11.61],[-87,-8.43,11.51],
    [-69,-8.57,11.62],[-56,-9.54,11.61],[-46,-9.89,11.58],
    [-37,-10.49,11.57],[-31,-10.96,11.58],[-28.8,-11.06,11.71],
  ];
  const along=stations.map(([v])=>v+156);
  field.add(stations.map(([v])=>map(0,v)),along,{highway:true,plain:true,curbs:[[15,127.2]],
    asphaltTone:pavementTone('Reeves Street',entry.pts[0][0]),wear:[],edges:stations.map(([,l,r],i)=>[along[i],l,r])},1);
  // The asphalt is continuous across the seams with the slip roads.
  // The map centre of the turn runs into Industrial Park Road.
  // Keep the through lanes paved up to the original island masks.
  lots.unshift({surface:1,ring:[map(-52,-3.64),map(-18.97,-3.45),map(-10.88,-2.88),
    map(-8.31,9.61),map(-40.2,9.87),map(-52,9.63)]});
  lots.push({surface:1,ring:stations.map(([v,l])=>map(-l+.84,v))
    .concat([...stations].reverse().map(([v,,r])=>map(-r+.84,v)))});
  for(let i=1;i<stations.length;i++){
    const [a,l,r]=stations[i-1], [b,p,q]=stations[i];
    for(let v=a;v<b;v+=1.2){
      const t=(v-a)/(b-a);
      for(let x=-r+(r-q)*t;x< -l+(l-p)*t;x+=1.2)clear(...map(x,v));
    }
  }
  field.reevesJunction=map(0,0);
  field.walkClear=concrete;
  approachMarks(paint);
  // The final guardrail follows the widened outside lane and the sidewalk.
  const shoulder:NonNullable<Road['railEdges']>={
    reach:14.55,at:(m,side)=>side<0 ? -entry.halfWidth :
      m<885 ? entry.halfWidth : m<908 ? 7.55+(m-885)*4.41/23 :
      m<923 ? 11.96+(m-908)*1.67/15 : m<954 ? 13.63+(m-923)*.92/31 : 14.55,
  };
  return {id:entry.id,paint:{street:entry.name!,baseEnd},shoulder};
}

// The raised road is lined with alders. On the two inside bends most
// of the broad crowns sit behind the shorter brush. The water side
// has a few taller spruce and gaps under the lines above the shops.
export function reevesBanks(out:PlantedTree[],village:readonly [number,number]) {
  let seed=73452;
  const first=out.length;
  const random=()=>(seed=seed*16807%2147483647)/2147483647;
  const poles:Point[]=[[-16.11,-35.63],[-31.69,-13.42],[-22.76,-17.28],[13.72,-46.21],
    [13.74,-29.88],[48.77,-13.89],[-64.82,14.79],[-34.37,15.14],
    [17.63,15.73],[39.59,20.57],[77,20.75],[11.81,-107.65],[10.51,-120.23]];
  const plant=(u:number,v:number,height:number,radius:number,kind:number)=>{
    const [e,n]=map(u,v);
    const colours=kind===4 ? [0x5d8339,0x68833f,0x6d8b3d] : kind===0 ?
      [0x365944,0x385f43,0x36564b] : [0x56773b,0x628643,0x53763a];
    const colour=colours[Math.floor(3*random())],tone=Math.floor(256*random());
    // Keep the short rows from meeting twice on the inside of a bend.
    for(let i=first;i<out.length;i++){
      const t=out[i],dx=t.x-(e-village[0]),dz=t.z-(village[1]-n);
      const spacing=kind===4 || t.kind===4 ? 1.25 : 1.85;
      if(dx*dx+dz*dz < spacing*spacing)return;
    }
    if(poles.some(([x,y])=>Math.hypot(u-x,v-y)<radius+.32))return;
    // Low strips under the feeders and the two drops to the houses.
    // Keep the taller spruce uphill, away from the sag in the lines.
    if(v>12 && u>17 && v<25.5){
      if(u<30 && v<17.55)height=Math.min(height,2.45);
      else if(u>26)height=Math.min(height,u<45 && v<21 ? 2.96 : 4.46);
    }
    if(v< -97 && v> -114 && u>13)height=Math.min(height,6.21);
    if(v> -30 && v< -17 && u< -19 && u> -29)height=Math.min(height,6.23);
    if(v> -31 && v< -14 && u>21 && u<44)height=Math.min(height,7.18);
    if(v> -42 && v< -15 && u>47 && u<61)height=Math.min(height,5.54);
    out.push({x:e-village[0],z:village[1]-n,height,radius,kind,colour,seed:tone,yard:true});
  };
  // Each row starts at the surveyed inside edge. Positive depth is
  // away from the road. Keep the front of the guide and both islands open.
  const bank=(points:Point[],south=false)=>{
    for(let i=1;i<points.length;i++){
      const [u,v]=points[i-1],du=points[i][0]-u,dv=points[i][1]-v;
      const length=Math.hypot(du,dv),count=Math.ceil(length/2.55);
      for(let j=0;j<count;j++){
        const t=(j+.17+.42*random())/count;
        const x=u+du*t,y=v+dv*t;
        const depth=.32+random()*.74;
        const front=x+dv*depth/length,edge=y-du*depth/length;
        if(!south || x< -11 || x>1.9)plant(front,edge,2.92+random()*1.96,1.62+.61*random(),4);
        if(j%2===0){
          const d=3.05+random()*1.68;
          const a=x+dv*d/length,b=y-du*d/length;
          const fir=random()<.39;
          const high=south ? 5.17+1.76*random() : 6.1+random()*2.96;
          plant(a,b,high,fir ? 2.04 : 2.66+random()*.77,fir ? 0 : random()>.58 ? 2 : 1);
        }
        if(j%2===1 && (!south || Math.abs(x)>12)){
          const d=7.87+random()*2.14;
          const a=x+dv*d/length,b=y-du*d/length;
          const high=south ? 5.71+random()*2.08 : 7.1+random()*4.04;
          const fir=random()<.45;
          plant(a,b,high,fir ? 2.21 : 2.85+random()*.58,fir ? 0 : 1);
        }
      }
    }
  };
  bank([[-82.5,-13.31],[-58,-13.84],[-41.25,-13.81],[-30,-14.27],[-25.8,-16.91],
    [-21.19,-20.42],[-18.23,-26.71],[-17.44,-38.61],[-16.8,-58.13],[-17.62,-84.2],
    [-17.17,-109.32],[-16.17,-125.52],[-14.55,-138.78]]);
  bank([[12.51,-136.53],[12.76,-108],[13.25,-79],[13.46,-56.82],[14.6,-42],
    [16.93,-30.62],[18.74,-23.07],[23.07,-18.81],[30.72,-15.12],[43.91,-14.63],
    [64.12,-14.56],[94.26,-14.08]]);
  bank([[88,15.18],[64,14.55],[41.5,14.62],[25.16,14.71],[11.37,14.63],
    [-2.6,15.96],[-18.85,14.59],[-45.7,14.44],[-88.76,14.66]],true);
  // The gaps between the short outer rows show taller canopies on
  // the two bends. Keep the separate short opening at the guide.
  for(const [x,y,h,r] of [
    [27,-31.8,10.9,3.42],[32.8,-34.91,11.54,3.18],[38.52,-35.12,11.63,3.43],
    [45,-31.73,9.66,3.5],[48.2,-27.3,10.24,3.69],[32.4,-39.1,10.8,3.37],
    [-31.2,-29.27,10.73,3.42],[-32.61,-24.8,10.89,3.64],[-37.48,-25.31,10.35,3.75],
    [-36.02,-31.14,11.85,3.5],[-25.92,-36.84,10.34,3.16],
    [10.67,25.62,8.72,2.82],[15.86,24.3,9.07,3.28],[-12.25,21.78,8.47,2.82],
  ])plant(x,y,h,r,0);
}

/** Run only with both signal approaches and all three Reeves legs.
 * Leave the IDs and endpoints intact for navigation and collisions. */
export function reevesTurns(roads:readonly Road[],field:StreetField,paint:PaintShape[],
    signs:ObservedRoadSign[],moves:[number,Point,Point][]) {
  const west=match(roads,industrialTurn,true), east=match(roads,trunkTurn,true);
  if(!west || !east || !match(roads,through))return;
  surface(field,west,[[.02,-4.8,12.47],[4,-4.7,10.21],[8,-4.44,7.94],[12,-4.2,5.86],
    [16,-5.45,4.22],[20,-5.22,3.4],[24,-4.22,3.34],[28,-4.68,3.56],[32,-5.2,4.24],
    [36,-5.1,5.21],[40,-5,6.44],[44,-4.65,7.87],[48,-4.17,8.94],[53.89,-3.7,10.45]],[[0,23.4]]);
  surface(field,east,[[0,-3.8,9.34],[8,-4.7,7.23],[12,-4.74,5.93],[16,-4.21,4.78],
    [20,-4.64,3.58],[24,-5.1,3.12],[28,-5.21,3.03],[32,-4.32,3.38],
    [36,-4.58,3.83],[40,-4.76,4.52],[44,-4.66,5.62],[48,-4.3,6.95],
    [52,-4.6,8.34],[56,-4.86,10.66],[60.87,-4.26,13.12]],[]);
  path(paint,lowerWalk,1.48,true);
  path(paint,[[-11.43,-41],[-11.4,-33],[-11.58,-28.5],[-12.06,-24],[-13.29,-20.45],[-14.57,-18.51]],.136);
  path(paint,[[-18.32,-14.78],[-20.32,-13.61],[-24.87,-11.58],[-29.86,-10.12],[-35.64,-9.22],[-42.6,-8.67]],.136);
  path(paint,[[33.94,-6.3],[29.81,-7.42],[24.56,-9.41],[20.88,-11.37],[18.57,-13.14]],.136);
  path(paint,[[15.69,-16.72],[13.39,-20.98],[11.56,-26.32],[10.34,-32.53],[10.06,-37.53]],.136);
  const road='Reeves Street';
  signs.push({road,at:map(-18.66,-16.13),bearing:176,side:1,exact:true,kind:'yield'},
    {road,at:map(-21.16,-14.1),bearing:359,side:-1,exact:true,kind:'no-entry'},
    {road,at:map(15.84,-20.39),bearing:85,side:1,exact:true,kind:'no-entry'});
  moves.push([west.id,[629004.243,5052279.894],map(-16.11,-35.63)],
    [west.id,[629007.321,5052245.233],map(-31.69,-13.42)],
    [east.id,[629022.637,5052289.517],map(13.74,-29.88)]);
  return (line:Road):Road=>{
    if(line.id!==east.id && line.id!==west.id)return line;
    const left=line.id===west.id;
    const start=left ? 0 : 4.79, end=left ? 53.89 : 37.7;
    const guardrailRuns=[...(line.guardrailRuns??[])];
    if(!guardrailRuns.some(run=>run.start===start && run.end===end && run.side===1))
      guardrailRuns.push({start,end,side:1,posts:'metal'});
    return {...line,railEdges:left ? westBeam : eastBeam,guardrailRuns,startDirection:1};
  };
}
