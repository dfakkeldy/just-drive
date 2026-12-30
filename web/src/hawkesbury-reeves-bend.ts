import { railwayRoad } from './railway-road';
import { boundaryDistance } from './cemetery-rules';
import { edgesAt, type Profile } from './hawkesbury-road-field';
import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import type { Site } from './terrain';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';
import type { PlantedTree } from './trees';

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

// The vehicle road stops at the paved apron. Only the shared path
// continues through the woods to the Pinecrest and Hemlock crossing.
// Keep the survey line for rendering. Limit vehicle routes separately.
const firstPin = 162, pathStart = 170;
const trail: Point[] = [
  [629292.26,5052632.79], [629296.25,5052632.52], [629300.24,5052632.38], [629304.23,5052632.33],
  [629308.23,5052632.38], [629312.22,5052632.51], [629316.22,5052632.71], [629320.2,5052632.98],
  [629324.19,5052633.32], [629328.17,5052633.71], [629332.14,5052634.16], [629336.11,5052634.64],
  [629340.07,5052635.16], [629344.03,5052635.72], [629347.99,5052636.32], [629351.93,5052636.95],
  [629355.87,5052637.63], [629359.8,5052638.36], [629363.71,5052639.18], [629367.61,5052640.06],
  [629371.49,5052641.02], [629375.34,5052642.07], [629379.15,5052643.24], [629382.91,5052644.57],
  [629386.6,5052646.06], [629390.25,5052647.67], [629393.87,5052649.38], [629397.46,5052651.14],
  [629401.04,5052652.92], [629404.61,5052654.71], [629408.18,5052656.51], [629411.76,5052658.31],
  [629415.33,5052660.11], [629418.9,5052661.91], [629422.47,5052663.7], [629426.05,5052665.5],
  [629429.62,5052667.3], [629433.19,5052669.1], [629436.76,5052670.9], [629440.34,5052672.69],
  [629443.91,5052674.49], [629447.49,5052676.27], [629451.08,5052678.03], [629454.69,5052679.75],
  [629458.33,5052681.4], [629462.0,5052682.97], [629465.71,5052684.45], [629469.45,5052685.87],
  [629473.2,5052687.26], [629476.95,5052688.63], [629480.71,5052690.0], [629484.47,5052691.36],
  [629488.23,5052692.73], [629491.99,5052694.1], [629495.75,5052695.46], [629499.51,5052696.83],
  [629503.27,5052698.19], [629507.03,5052699.56], [629510.78,5052700.93], [629514.54,5052702.29],
  [629518.3,5052703.66], [629522.06,5052705.03], [629525.82,5052706.39], [629529.58,5052707.76],
  [629533.34,5052709.13], [629537.1,5052710.49], [629540.85,5052711.86], [629544.61,5052713.22],
  [629548.37,5052714.59], [629552.13,5052715.96], [629555.89,5052717.32], [629559.65,5052718.69],
  [629563.41,5052720.06], [629567.17,5052721.42], [629570.93,5052722.79], [629574.68,5052724.16],
  [629578.44,5052725.52], [629582.2,5052726.89], [629585.96,5052728.25], [629589.72,5052729.62],
  [629593.48,5052730.98], [629597.24,5052732.33], [629601.01,5052733.69], [629604.76,5052735.06],
  [629608.46,5052736.52], [629612.09,5052738.13], [629615.57,5052739.99], [629618.84,5052742.14],
  [629621.82,5052744.64], [629624.47,5052747.49], [629626.73,5052750.65], [629628.61,5052754.07],
  [629630.13,5052757.69], [629631.37,5052761.44], [629632.46,5052765.27], [629633.49,5052769.12],
  [629634.56,5052772.97], [629635.67,5052776.81], [629636.81,5052780.64], [629637.96,5052784.47],
  [629639.12,5052788.3], [629640.28,5052792.12], [629641.44,5052795.95], [629642.6,5052799.78],
  [629643.76,5052803.61], [629644.91,5052807.44], [629646.07,5052811.26], [629647.23,5052815.09],
  [629648.39,5052818.92], [629649.55,5052822.75], [629650.71,5052826.58], [629651.86,5052830.4],
  [629653.02,5052834.23], [629654.18,5052838.06], [629655.34,5052841.89], [629656.5,5052845.72],
  [629657.66,5052849.54], [629658.81,5052853.37], [629659.97,5052857.2], [629661.71,5052862.94],
];

export function sydneyTrail(roads: readonly Road[], road: Road, along: number[], street: Profile) {
  if (road.kind !== 2 || road.halfWidth !== 3 || road.bridge || railwayRoad(road) ||
      road.openRange || road.tourRoute !== undefined || road.startDirection !== undefined ||
      road.deckSection || road.washboard || road.correction || road.taper || road.pavement ||
      road.throughLanes || road.turnLanes || road.sideJunctions ||
      roads.filter(r => r.id === road.id).length !== 1 ||
      road.pts.length !== firstPin + trail.length ||
      !(Math.abs(along[pathStart] - 649.04) < .03) ||
      !trail.every(([e,n],i) => {
        const [x,y] = road.pts[firstPin + i];
        return Math.hypot(x-e,y-n) < .031;
      })) return;
  // A new junction on this reach needs a new end for motor traffic.
  // The tour can also join the apron to the middle of a road up to
  // 14 m away. The full line includes any shorter open range.
  const apron = 173;
  for (const r of roads) {
    if (r === road) continue;
    if (boundaryDistance(road.pts[apron],r.pts) <= 14 ||
        (r.tourRoute && boundaryDistance(road.pts[apron],r.tourRoute.pts) <= 14)) return;
    if (r.pts.length < 2) continue;
    const ends = [r.pts[0], r.pts.at(-1)!];
    if (r.tourRoute && r.tourRoute.pts.length>1) ends.push(r.tourRoute.pts[0],r.tourRoute.pts.at(-1)!);
    if (r.openRange) {
      const run = r.pts.slice(...r.openRange);
      if (run.length>1) ends.push(run[0],run.at(-1)!);
    }
    for (const [e,n] of ends) {
      if (e<629275 || e>629680 || n<5052615 || n>5052880) continue;
      if ((r.name==='Hemlock Drive' || r.name==='Pinecrest Drive') && near([e,n],trail.at(-1)!)) continue;
      if (trail.some(([x,y]) => Math.hypot(e-x,n-y) < 15)) return;
    }
  }

  const start = along[pathStart];
  // The path takes the left side of the old pavement. It curves back
  // across the centre before the water tank access. Allow three metres
  // between the grassy shoulders and flare the mouth beside Pinecrest.
  const profile: Profile = {
    refit: 2, asphaltTone: street.asphaltTone, curbs: [[666,1086]], wear: [],
    edges: [
      [start,...edgesAt(street,start)], [655,-2.4,3.7], [661.5,-2.2,4.48],
      [664,-2.1,.9], [673,-1.3,1.7], [683,-.56,2.44], [695,-.45,2.55],
      [705,-1.59,1.41], [716,-3.55,-.55], [726,-4.3,-1.3], [748,-4.35,-1.35],
      [764,-3.86,-.86], [782,-2.36,.64], [812,-2.51,.49], [851,-3.05,-.05],
      [884,-2.89,.11], [924,-3.52,-.52], [960,-3.66,-.66], [972,-2.44,.56],
      [1000,-1.5,1.5], [1047,-2.45,.55], [1066,-4.1,-1.1], [1086,-3.56,-.56],
      // Leave the last seven metres to the two intersecting streets.
      [1087,-3.8,1.2],
    ],
  };
  return { start: pathStart, openRange: [0,apron + 1] as const, profile };
}

// Low brush screens the bank on both sides of the apron. At Pinecrest
// the woods stop short of the lawn and the pedestrian crossing.
export function trailBrush(point: (m:number,d:number)=>Point, village: readonly [number,number]) {
  const shrubs: PlantedTree[] = [];
  for (const [from,to,offset] of [[620,710,-5.7],[622,650,5.2],[655,663,7.4],[665,706,5.5],
      [1030,1082,-6.7],[1038,1060,4.7]]) {
    for (let i=0; from+i*1.4<to; i++) {
      const seed=(from*37+i*83)%256;
      const [e,n]=point(from+i*1.4+seed/600,offset+Math.sin(i*1.8)*.73);
      shrubs.push({x:e-village[0],z:village[1]-n,kind:4,seed,yard:true,
        radius:.85+seed/800,height:1.12+seed/173,colour:[0x56713c,0x72843f,0x526734][seed%3]});
    }
  }
  return shrubs;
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
