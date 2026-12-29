import { matchedStreet } from './hawkesbury-match';
import { streets } from './hawkesbury-survey';
import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import type { Building } from './buildings';
import { openSite } from './hawkesbury-court-roads';

const drive: Point[] = [
  [626628.32,5054205.41], [626631.48,5054207.86], [626634.64,5054210.32], [626637.80,5054212.77],
  [626640.96,5054215.22], [626644.12,5054217.68], [626647.28,5054220.13], [626650.44,5054222.58],
  [626653.60,5054225.04], [626656.76,5054227.49], [626659.92,5054229.95], [626663.08,5054232.40],
  [626666.24,5054234.85], [626669.40,5054237.31], [626672.56,5054239.76], [626675.72,5054242.21],
  [626678.88,5054244.67], [626682.04,5054247.12], [626685.19,5054249.59], [626688.33,5054252.07],
  [626691.44,5054254.58], [626694.53,5054257.13], [626697.59,5054259.70], [626700.64,5054262.29],
  [626703.68,5054264.89], [626706.72,5054267.49], [626709.75,5054270.11], [626712.76,5054272.74],
  [626715.75,5054275.40], [626718.72,5054278.07], [626721.68,5054280.76], [626724.65,5054283.45],
  [626727.65,5054286.08], [626730.74,5054288.61], [626733.92,5054290.98], [626737.24,5054293.15],
  [626740.70,5054295.04], [626744.30,5054296.58], [626748.02,5054297.69], [626751.82,5054298.27],
  [626755.64,5054298.25],
];
const service: Point[] = [
  [626643.81,5054182.54], [626647.30,5054184.49], [626650.78,5054186.44], [626654.27,5054188.39],
  [626657.75,5054190.34], [626661.23,5054192.29], [626664.72,5054194.24], [626668.19,5054196.21],
  [626671.66,5054198.19], [626675.11,5054200.19], [626678.57,5054202.19], [626682.03,5054204.18],
  [626685.51,5054206.13], [626689.02,5054208.02], [626692.57,5054209.86], [626696.13,5054211.65],
  [626699.72,5054213.41], [626703.31,5054215.16], [626706.90,5054216.89], [626710.50,5054218.63],
  [626714.10,5054220.36], [626719.49,5054222.96],
];
const dist=(a: Point,b: Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Match the two adjacent access roads once, using the same survey
// for the street edits and the buildings on the two different levels.
export function accessLanes(roads:readonly Road[],buildings:readonly Building[]) {
  const trunk=streets.find(s=>s.name==='Reeves Street' && s.ends[0][0]===626490.4);
  if (!trunk || !matchedStreet(trunk,roads))return;
  function fit(name:string|null,trace:Point[],total:number,finish:Point){
    const match=roads.filter(r=>r.name===name && r.pts.length===total &&
      (dist(r.pts[0],trace[0])<.03 || dist(r.pts[total-1],trace[0])<.03));
    if(match.length!==1)return;
    const [road]=match;
    if(road.kind!==4 || road.halfWidth!==1.5 || road.bridge || road.pavement || road.correction ||
        road.taper || road.washboard || roads.some(r=>r!==road && r.id===road.id))return;
    const forward=dist(road.pts[0],trace[0])<.03;
    const pts=forward ? road.pts : [...road.pts].reverse();
    if(!trace.every((p,i)=>dist(p,pts[i])<.031) || !(dist(finish,pts.at(-1)!)<.031))return;
    const along=[0];
    for(let i=1;i<pts.length;i++)along.push(along[i-1]+dist(pts[i-1],pts[i]));
    return {road,pts,forward,along};
  }
  const hill=fit('Wilson Drive',drive,158,[627042.79,5054476.91]);
  const shop=fit(null,service,service.length,service.at(-1)!);
  if(!hill || !shop)return;
  const other=roads.filter(r=>r!==hill.road && r!==shop.road && r.name!=='Reeves Street');
  if(!openSite(other,buildings,626660.38,5054202.76,1,7,7))return;
  return {hill,shop,other};
}
