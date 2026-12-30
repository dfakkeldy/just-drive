import { railwayRoad } from './railway-road';
import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import { edgesAt, type Profile } from './hawkesbury-road-field';

// The right edge of Paint Street runs close to the mapped line in
// two places. Keep the original end on the highway and all the side
// road junctions between and beyond these bends.
const bends:[start:number,points:Point[]][]=[
  [0,[
    [629194.61,5052437.14],[629198.04,5052435.08],[629201.46,5052433.02],[629204.89,5052430.97],
    [629208.33,5052428.92],[629211.77,5052426.89],[629215.22,5052424.88],[629218.68,5052422.87],
    [629222.15,5052420.89],[629225.63,5052418.91],[629229.1,5052416.93],[629232.58,5052414.96],
    [629236.06,5052412.99],[629239.54,5052411.02],[629243.02,5052409.05],[629246.5,5052407.08],
    [629249.97,5052405.11],[629253.45,5052403.13],[629256.93,5052401.16],[629260.41,5052399.19],
    [629263.89,5052397.22],[629267.36,5052395.24],[629270.83,5052393.26],
  ]],
  [86,[
    [629484.52,5052253.43],[629488.31,5052252.24],[629492.15,5052251.26],[629496.05,5052250.55],
    [629499.98,5052250.15],[629503.92,5052250.08],[629507.87,5052250.34],[629511.78,5052250.9],
    [629515.66,5052251.73],[629519.5,5052252.78],[629523.28,5052254.04],[629527.0,5052255.45],
    [629530.67,5052257.02],[629534.27,5052258.73],[629537.79,5052260.6],[629541.21,5052262.63],
    [629544.54,5052264.82],[629547.76,5052267.16],[629550.88,5052269.64],[629553.93,5052272.22],
    [629556.93,5052274.85],[629559.92,5052277.5],[629562.94,5052280.12],[629565.98,5052282.72],
    [629569.04,5052285.29],[629572.11,5052287.84],[629575.19,5052290.39],[629578.28,5052292.93],
    [629581.36,5052295.48],[629584.44,5052298.03],[629587.52,5052300.57],[629590.61,5052303.12],
    [629593.69,5052305.67],[629596.77,5052308.21],[629599.85,5052310.76],[629602.93,5052313.31],
    [629606.02,5052315.85],[629609.1,5052318.4],[629612.18,5052320.94],[629615.26,5052323.49],
    [629618.34,5052326.04],[629621.42,5052328.59],[629624.49,5052331.15],[629627.54,5052333.73],
    [629630.58,5052336.34],[629633.59,5052338.97],[629636.59,5052341.61],[629639.58,5052344.26],
    [629642.58,5052346.91],[629645.59,5052349.54],[629648.61,5052352.15],[629651.66,5052354.74],
    [629654.7,5052357.33],[629657.75,5052359.91],[629660.81,5052362.5],[629663.86,5052365.08],
  ]],
];
const distance=(p:Point,q:Point)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const weight=(m:number,tangent:number)=>{
  const smooth=(u:number)=>u<=0 ? 0 : u>=1 ? 1 : u*u*(3-2*u);
  if(m<79){
    // Hold the original heading at the highway. Start the sweep
    // after the first segment and level out over the next 22 m.
    const t=Math.max(0,Math.min(1,(m-tangent)/22));
    return (t+t*t*(1-t))*smooth((79-m)/27);
  }
  return smooth((m-350)/27)*smooth((557-m)/46);
};

// The input has already been matched to the survey and oriented
// from the west end. Return points in the road file's own order.
export function paintPath(source:readonly Road[],street:Road,along:number[],profile:Profile){
  const {pts}=street;
  if(street.name!=='Paint Street' || street.kind!==2 || street.halfWidth!==3 || street.bridge ||
      street.washboard || street.pavement || street.taper || street.openRange || street.correction ||
      railwayRoad(street) || pts.length!==378 || Math.abs(along[377]-1505.848)>.12)return;
  const original=source.filter(r=>r.id===street.id);
  if(original.length!==1 || original[0].pts.length!==pts.length)return;
  for(const [start,line] of bends){
    if(!line.every((p,j)=>distance(p,pts[start+j])<.031))return;
  }
  if(Math.abs(along[86]-343.726)>.067 || Math.abs(along[141]-563.136)>.08)return;
  const shifted=pts.map((p,i):Point=>{
    const m=along[i],t=weight(m,along[1]);
    if(!t)return p;
    const [e,n]=pts[i-1],[x,y]=pts[i+1];
    const [l,r]=edgesAt(profile,m);
    const k=(l+r)*t*.5/Math.hypot(x-e,y-n);
    return [p[0]+(y-n)*k,p[1]-(x-e)*k];
  });
  // If a new side road meets either changed stretch, wait for its
  // actual turn to be surveyed before applying the shift. Allow for
  // the full 14 m graph snap distance, including later width edits.
  for(const r of source){
    if(r===original[0])continue;
    const ends=r.pts.length>1 ? [r.pts[0],r.pts.at(-1)!] : [];
    if(r.tourRoute && r.tourRoute.pts.length>1)ends.push(r.tourRoute.pts[0],r.tourRoute.pts.at(-1)!);
    if(r.openRange){
      const span=r.pts.slice(...r.openRange);
      if(span.length>1)ends.push(span[0],span.at(-1)!);
    }
    for(const [e,n] of ends){
      if(e<629180 || e>629680 || n<5052210 || n>5052450)continue;
      for(const [start,line] of bends)for(let i=start+1;i<start+line.length;i++){
        if(shifted[i]===pts[i] && shifted[i-1]===pts[i-1])continue;
        for(const track of [pts,shifted]){
          const [a,b]=track[i-1],[x,y]=track[i];
          const u=x-a,v=y-b;
          const t=Math.max(0,Math.min(1,((e-a)*u+(n-b)*v)/(u*u+v*v)));
          if(Math.hypot(e-a-u*t,n-b-v*t)<=14)return;
        }
      }
    }
  }
  return original[0]===street ? shifted : shifted.reverse();
}
