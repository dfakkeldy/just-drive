import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import type { Site } from './terrain';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';

// Sydney Road now meets Reeves opposite the strip mall. Keep its original
// identity and all the junctions beyond the first bend.
const bend: Point[] = [
  [628729.5,5052474.5], [628730.54,5052477.29], [628731.55,5052480.09], [628732.55,5052482.9],
  [628733.55,5052485.69], [628734.58,5052488.48], [628735.63,5052491.27], [628736.73,5052494.03],
  [628737.91,5052496.78], [628739.17,5052499.48], [628740.61,5052502.1], [628742.29,5052504.55],
  [628744.26,5052506.79], [628746.48,5052508.79], [628748.89,5052510.55], [628751.44,5052512.08],
  [628754.06,5052513.5], [628756.68,5052514.92], [628759.26,5052516.42], [628761.81,5052517.95],
  [628764.41,5052519.4], [628767.08,5052520.7], [628769.81,5052521.89], [628772.57,5052523.02],
  [628775.32,5052524.16], [628778.05,5052525.34], [628780.78,5052526.52], [628783.52,5052527.68],
  [628786.29,5052528.77], [628789.09,5052529.78],
];
const near = (a: Point, b: Point) => Math.hypot(a[0]-b[0],a[1]-b[1]) < .12;

export function reevesBend(roads: readonly Road[], village: readonly [number,number]) {
  const candidates = roads.filter(r => r.name === 'Sydney Road' && r.kind === 2 &&
    !r.correction && !r.bridge && !r.taper && !r.pavement && r.pts.length > 29 &&
    near(r.pts[0],[628689.15,5052493.56]) && near(r.pts[12],[628731.75,5052508.94]) &&
    near(r.pts[28],[628791.94,5052530.66]) && near(r.pts.at(-1)!,[629661.71,5052862.94]));
  const main = roads.filter(r => r.name === 'Reeves Street' && r.kind === 1 && !r.bridge &&
    r.correction === 'width:Reeves Street' && r.pts.length > 1 &&
    near(r.pts[0],[628134.69,5052769.62]) && near(r.pts.at(-1)!,[628992.08,5052303.24]) &&
    r.pts.some(p=>near(p,bend[0])));
  if (candidates.length !== 1 || main.length !== 1) return;
  const road = candidates[0], reeves = main[0], join = reeves.pts.find(p=>near(p,bend[0]))!;
  // A land pack may carry both alignments during a transition. In that
  // case leave both, the verge and the installed walk as the pack has them.
  const far=road.pts.at(-1)!;
  const meets=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1;
  if (roads.some(r=>r!==road && r.name===road.name && r.pts.length>1 &&
    ((meets(r.pts[0],join) && meets(r.pts.at(-1)!,far)) ||
     (meets(r.pts[0],far) && meets(r.pts.at(-1)!,join))))) return;
  const updated = { ...road, pts: [join, ...bend.slice(1), ...road.pts.slice(28)] };
  const [ve,vn] = village;
  // The old diagonal cuts across the planted island. Clear only that
  // strip, stopping at the inside edge of the through road.
  const clearing: Site = {
    box: [628680-ve,vn-5052525,628775-ve,vn-5052470], maxTexel: 2,
    roadField:false, roadPaint:true, height:(_x,_z,y)=>y,
    surface(x,z) {
      const e=x+ve, n=vn-z;
      if ((e-628689.15)*.422+(n-5052493.56)*.907 < 9.1) return null;
      for (let i=1; i<=20; i++) {
        const [p,q]=road.pts[i-1], dx=road.pts[i][0]-p, dy=road.pts[i][1]-q, u=e-p, v=n-q;
        const f=Math.max(0,Math.min(1,(u*dx+v*dy)/Math.max(.001,dx*dx+dy*dy)));
        if ((u-f*dx)**2+(v-f*dy)**2<5.18**2) return {kind:0,dist:0,half:0,replaceRoad:true};
      }
      return null;
    },
  };
  return {road, reeves, updated, clearing};
}

export function sydneyPaths(lots: LotPaint[], paint: PaintShape[]) {
  const path = (points: Point[], width: number) => {
    for (let i=1; i<points.length; i++) {
      const [a,b]=points[i-1], [c,d]=points[i];
      const l = Math.hypot(c-a,d-b), x = (d-b)*width/(2*l), y = (a-c)*width/(2*l);
      const at = (t:number, side:number):Point => [a+(c-a)*t+x*side,b+(d-b)*t+y*side];
      const count = Math.ceil(l/1.8);
      for (let j=0; j<count; j++) paint.push({ street:'Sydney Road', station:12, baseEnd:1094,
        points:[at(j/count,1),at((j+1)/count,1),at((j+1)/count,-1),at(j/count,-1)],
        tint:[.52,.50,.46], lift:.09, colour:'white' });
    }
  };
  // The old through-road distance field also covers the unsurfaced
  // verge. Continue the new pavement across that strip to the stop.
  lots.push({surface:1,ring:[
    [628723.58,5052486.02],[628729.0,5052491.81],[628733.33,5052498.8],[628737.93,5052506.81],
    [628748.42,5052512.14],[628757.62,5052514.72],[628754.21,5052510.12],[628746.48,5052503.68],
    [628742.16,5052497.24],[628737.65,5052485.65],[628740.23,5052478.47],
  ]});
  lots.push({surface:0,ring:[
  [628697.45,5052501.84], [628703.06,5052507.18], [628722.2,5052509.38], [628733.24,5052500.28],
  [628727.44,5052489.05], [628707.11,5052496.69],
  ]});
  // Remnant parking entrance and the curved pedestrian link beside it.
  lots.push({surface:1,ring:[
  [628746.48,5052512.05], [628730.02,5052519.6], [628711.71,5052555.66], [628698.92,5052543.98],
  [628722.01,5052507.45], [628736.0,5052500.64],
  ]});
  path([
  [628697.45,5052500.64], [628706.65,5052496.32],
  ],1.57);
  path([
  [628696.25,5052501.38], [628699.66,5052503.13], [628703.7,5052504.14], [628707.29,5052504.32],
  [628710.79,5052503.5], [628714.84,5052501.47], [628718.33,5052498.44], [628721.83,5052497.98],
  [628729.19,5052498.53], [628733.24,5052497.88],
  ],1.85);
  path([
  [628718.06,5052498.8], [628719.99,5052495.12], [628721.46,5052489.14],
  ],1.56);
  path([
  [628721.0,5052489.42], [628723.94,5052488.41], [628726.24,5052488.22], [628727.53,5052490.25],
  ],1.51);
  path([
  [628737.56,5052485.0], [628738.2,5052482.06], [628741.06,5052480.13],
  ],1.57);
}
