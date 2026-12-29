import type { StreetField } from './hawkesbury-road-field';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Road } from './roads';
import type { ObservedRoadSign } from './road-signs';
import type { Point } from './hawkesbury-survey';
import type { SignalLayout, StopBar } from './traffic-signal-rules';

/** The two slip lanes pass outside the signal islands. The left and right
 * turns from Reeves each have their own white line. */
export function reevesLights(roads: readonly Road[], field: StreetField, marks: PaintShape[],
    lots: LotPaint[], signs: ObservedRoadSign[], bars: StopBar[]): SignalLayout | undefined {
  const through = roads.filter(r=>r.name==='Reeves Street' && r.pts.length>1 && !r.bridge && r.kind===1 &&
    !r.correction && !r.pavement && !r.taper &&
    Math.hypot(r.pts[0][0]-629009.87,r.pts[0][1]-5052284.75)<.12 &&
    Math.hypot(r.pts.at(-1)![0]-629035.91,r.pts.at(-1)![1]-5052262.14)<.12);
  if (through.length!==1 || bars.length!==2) return;
  const pts=through[0].pts, along=[0];
  for (let j=1;j<pts.length;j++) along.push(along[j-1]+Math.hypot(pts[j][0]-pts[j-1][0],pts[j][1]-pts[j-1][1]));
  if (Math.abs(along.at(-1)!-34.49)>.36) return;
  field.add(pts,along,{highway:true,plain:true,edges:[[0,-8.52,9.15],[14,-7.66,8.48],
    [22,-7.35,8.12],[29,-6.91,7.94],[34.49,-6.27,7.6]],curbs:[],wear:[]},1);
  function mark(a: Point, b: Point, width=.18) {
    const x=b[0]-a[0], y=b[1]-a[1], d=Math.hypot(x,y), u=y*width/(2*d), v=-x*width/(2*d);
    const at=(f:number, side:number):Point=>[a[0]+f*x+u*side,a[1]+f*y+v*side];
    const count=Math.ceil(d/2);
    for (let j=0;j<count;j++) marks.push({street:'Reeves Street',station:16,baseEnd:34.49,
      points:[at(j/count,1),at((j+1)/count,1),at((j+1)/count,-1),at(j/count,-1)],colour:'white',
      tint:width>1 ? [.61,.59,.52] : undefined, lift:width>1 ? .128 : .008});
  }
  for (const [a,b] of crossings) mark(a,b);
  mark([629022.58,5052273.94],[629019.36,5052271.15],.5);
  mark([629024.67,5052267.15],[629021.8,5052264.28],.5);
  // Both normals point to the northwest, back toward Reeves Street.
  bars.push({road:'Reeves Street',east:629020.97,north:5052272.55,dx:-.655,dz:-.756,halfWidth:2.13},
    {road:'Reeves Street',east:629023.24,north:5052265.72,dx:-Math.SQRT1_2,dz:-Math.SQRT1_2,halfWidth:2.03});
  // One asphalt surface connects the three legs and their two bypasses.
  for (const ring of pavement) lots.push({surface:1,ring});
  for (const ring of corners) {
    lots.push({surface:0,ring});
    island(ring,marks);
  }
  mark([629019.43,5052258.15],[629026.34,5052258.04],1.29);
  mark([629036.68,5052276.66],[629037.41,5052271.96],1.25);
  for (const kind of ['warning','island-board'] as const) {
    signs.push({road:'Highway 4',at:[629043.64,5052277.42],bearing:222,side:1,exact:true,
      kind,symbol:kind==='warning'?'split':undefined});
  }
  return {
    facing:{N:42.1,S:221.2,W:310.8,E:131.8},
    stopBars:bars,
    poles:[
      {east:629038.92,north:5052272.61,height:4.7,heads:['S'],pedestrians:['W','N']},
      {east:629026.12,north:5052257.96,height:6.3,heads:[],pedestrians:['W','S'],arm:{toward:'E',length:5.5,head:'N'}},
      {east:629051.9,north:5052260.89,height:6.3,heads:['W'],pedestrians:['W','S'],arm:{toward:'W',length:6.61,head:'S'}},
      {east:629038.76,north:5052246.97,height:6.3,heads:['N','W'],pedestrians:['N','W'],arm:{toward:'N',length:8.3,head:'W'}},
    ],
  };
}

// The tip of each island is narrower than a terrain cell. Follow the
// perimeter with short panels so the curb stays visible on the slope.
function island(ring: Point[], marks: PaintShape[]) {
  const e=ring.reduce((s,p)=>s+p[0],0)/ring.length, n=ring.reduce((s,p)=>s+p[1],0)/ring.length;
  for (let i=0; i<ring.length; i++) {
    const a=ring[i], b=ring[(i+1)%ring.length];
    const count=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/1.32);
    const at=(t:number,scale:number):Point=>[e+(a[0]-e+t*(b[0]-a[0]))*scale,n+(a[1]-n+t*(b[1]-a[1]))*scale];
    const panel=(points:Point[],heights:number[],grass=false) => marks.push({
      street:'Reeves Street',station:16,baseEnd:34.49,colour:'white',heights,points,
      tint:grass ? [.23,.31,.074] : [.56,.55,.49] });
    for (let k=0; k<count; k++) {
      const u=k/count, v=(k+1)/count;
      panel([at(v,1),at(u,1),at(u,.96),at(v,.96)],[-.04,-.04,.11,.11]);
      panel([at(v,.96),at(u,.96),at(u,.83),at(v,.83)],[.11,.11,.11,.11]);
      panel([at(v,.83),at(u,.83),at(u,.43),at(v,.43)],[.095,.095,.095,.095],true);
      panel([at(v,.43),at(u,.43),[e,n]],[.095,.095,.095],true);
    }
  }
}

const corners: Point[][] = [
  [[629032.24,5052276.2],[629036.85,5052276.37],[629043.2,5052277.59],[629039.63,5052272.46],[629038.24,5052271.24]],
  [[629019.45,5052264.11],[629025.63,5052259.15],[629019.36,5052258.54]],
  [[629019.54,5052257.49],[629025.45,5052256.97],[629019.62,5052250.19]],
];
const crossings: [Point,Point][] = [
  [[629034.94,5052285.6],[629035.72,5052276.98]],
  [[629037.11,5052285.94],[629037.89,5052276.81]],
  [[629012.49,5052258.63],[629019.36,5052258.8]],
  [[629012.58,5052256.45],[629019.45,5052256.71]],
  [[629035.54,5052272.2],[629025.63,5052260.71]],
  [[629037.11,5052270.72],[629027.28,5052259.41]],
  [[629025.97,5052256.1],[629036.5,5052247.4]],
  [[629027.11,5052257.67],[629037.72,5052248.97]],
];

const pavement: Point[][] = [
  [
    [629019.28,5052265.67],[629021.8,5052276.72],[629038.76,5052278.46],[629051.64,5052271.59],
    [629039.98,5052245.84],[629024.5,5052248.01],[629021.54,5052256.1],
  ],
  [
    [628999.7,5052281.51],[629011.18,5052286.73],[629028.06,5052274.11],[629044.59,5052273.42],
    [629033.54,5052263.5],[629019.1,5052262.89],
  ],
  [
    [628998.22,5052287.42],[629005.36,5052288.03],[629013.88,5052281.33],[629019.62,5052266.11],
    [629019.71,5052254.88],[629017.54,5052245.92],[629012.92,5052233.83],[629008.84,5052229.13],
    [629001.44,5052234.44],[629007.18,5052244.1],[629009.71,5052253.93],[629009.01,5052264.37],
    [629005.36,5052272.72],
  ],
  [
    [629010.23,5052290.38],[629019.8,5052290.47],[629032.67,5052286.2],[629040.5,5052287.16],
    [629050.51,5052291.25],[629062.17,5052300.04],[629066.78,5052294.9],[629056.08,5052286.29],
    [629044.16,5052278.11],[629032.15,5052276.46],[629019.45,5052279.16],
  ],
];
