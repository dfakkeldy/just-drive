import { edgesAt, type Profile, type StreetField } from './hawkesbury-road-field';
import type { Point } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';
import type { ObservedRoadSign } from './road-signs';
import type { Road } from './roads';
import { frameToMap } from './site-kit';
import { RAIL } from './guardrail-rules';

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

function match(roads:readonly Road[], trace:Point[]) {
  const all=roads.filter(r=>r.name==='Reeves Street' && r.pts.length===trace.length &&
    r.pts.every(([x,y],i)=>Math.hypot(x-trace[i][0],y-trace[i][1])<.025));
  const r=all[0];
  if(all.length!==1 || r.bridge || r.kind!==1 || r.halfWidth!==3.6 || r.pavement ||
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

function path(out:PaintShape[], points:Point[], width:number, walk=false) {
  const band=(i:number):[Point,Point]=>{
    const [x,y]=points[i], [a,b]=points[Math.max(0,i-1)], [e,n]=points[Math.min(points.length-1,i+1)];
    const dx=e-a, dy=n-b, k=width*.5/Math.hypot(dx,dy);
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
      const row={street:'Reeves Street',station:i,baseEnd:61,colour:'white' as const};
      if(walk){
        const h=i===points.length-1 ? .021 : .113;
        const start=i===points.length-1 ? .113 : h;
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

/** Run only with both signal approaches and all three Reeves legs.
 * Leave the IDs and endpoints intact for navigation and collisions. */
export function reevesTurns(roads:readonly Road[],field:StreetField,paint:PaintShape[],
    signs:ObservedRoadSign[],moves:[number,Point,Point][]) {
  const west=match(roads,industrialTurn), east=match(roads,trunkTurn);
  if(!west || !east || !match(roads,through))return;
  surface(field,west,[[.02,-4.8,12.47],[4,-4.7,10.21],[8,-4.44,7.94],[12,-4.2,5.86],
    [16,-5.45,4.22],[20,-5.22,3.4],[24,-4.22,3.34],[28,-4.68,3.56],[32,-5.2,4.24],
    [36,-5.1,5.21],[40,-5,6.44],[44,-4.65,7.87],[48,-4.17,8.94],[53.89,-3.7,10.45]],[[0,23.4]]);
  surface(field,east,[[0,-3.8,9.34],[8,-4.7,7.23],[12,-4.74,5.93],[16,-4.21,4.78],
    [20,-4.64,3.58],[24,-5.1,3.12],[28,-5.21,3.03],[32,-4.32,3.38],
    [36,-4.58,3.83],[40,-4.76,4.52],[44,-4.66,5.62],[48,-4.3,6.95],
    [52,-4.6,8.34],[56,-4.86,10.66],[60.87,-4.26,13.12]],[]);
  path(paint,[[-13.24,-55],[-13.09,-41],[-12.99,-33],[-13.12,-28.5],[-13.51,-23.98],
    [-14.46,-20.85],[-15.63,-18.9],[-16.82,-17.35],[-17.64,-16.23]],1.48,true);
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
