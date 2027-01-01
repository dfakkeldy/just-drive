// The east and west roads at Centennial meet Highway 19 several metres apart.
// Keep the narrow sections and all IDs. The same short paths set the driving
// lines, the edges of the approaches and the clearings in the trees.
import { roadLength } from './guardrail-rules';
import type { Road } from './roads';
import { paintShapes, type PaintShape } from './road-paint-rules';
import type { ObservedRoadSign } from './road-signs';
import type { Site } from './terrain';

type Point = [number, number];
type Bar = [from: Point, to: Point, width: number];
type Width = [left: number, right?: number];
type Section = [east: number, north: number, ...Width];
type Pole = { x: number; y: number; road?: number; n?: number; light?: boolean };
interface Corner {
  id: number;
  name: string;
  kind: 2 | 3;
  start: Point;
  end: Point;
  paved?: number;
}
// All positions use the local grid corner at 617000 E, 5070000 N.
interface Flare extends Corner {
  highway: number;
  reverse?: boolean;
  // Left and right widths looking away from the highway. Each pair
  // belongs to one road point. Return to the mapped width at the next one.
  widths: Width[];
  // White bar or the extra length beyond an existing short bar.
  bar?: Bar;
  sign?: [position: Point, bearing: number, previous?: Point];
}
interface Turn extends Corner {
  join: number;
  path: Section[];
  pole?: [from: Point, to: Point];
}

const centennial: Turn = {
  id: 13, name: 'Centennial Road', kind: 3, start: [906.21,7645.44], join: 13, end: [952.12,7621.26],
  // The inside of the south turn opens out below the white stop bar.
  path: [[910.2,7634.8,10,12], [914,7633.55,8,11.4], [919,7631.4,6,9.4], [925,7629.55,5.25,6.7],
    [931,7628.55,4.24], [937.47,7627.61,3.62], [944.7,7624.24,3.24]],
  paved: 23, pole: [[911.717,7648.948], [922.3,7644.8]],
};
const walkers: Turn = {
  id: 111, name: 'Walkers Cove Road', kind: 2, start: [906.21,7645.44], join: 11, end: [862.64,7649.27],
  path: [[908.04,7640.41,10], [903.8,7640.55,8.6], [897,7640.9,6.15], [890,7641.4,5.1],
    [882,7643.2,4.13], [874.1,7645.6,3.37]],
  pole: [[903.138,7639.678], [887.2,7631.45]],
};
const graham: Turn = {
  id: 28, name: 'Graham Road', kind: 3, start: [104.11,9722.44], join: 9, end: [140.01,9720.78],
  path: [[104.11,9722.44,7.4], [109,9722.7,6.5], [113.8,9722.12,5.56], [117.8,9721.4,4.4],
    [123.5,9720.48,3.63], [131.7,9720.65,3.09]],
  pole: [[116.412,9727.571], [118.63,9730.02]],
};
const james: Turn = {
  id: 55, name: 'James MacDonald Road', kind: 2, start: [1202.61,5438.84], join: 6, end: [1179.38,5432.77],
  path: [[1202.61,5438.84,8.5], [1198,5437.74,7.1], [1195.3,5437.05,4.64],
    [1191.2,5436.05,3.13], [1185.4,5434.39,2.8]],
};
// These turns keep their surveyed centre lines. The two ends of Keltic
// Drive have different shoulders. The north side of Shore meets a rail.
const flares: Flare[] = [
  { id: 9, name: 'Campbell Road', highway: 43, kind: 3, start: [304.41,8857.14], end: [327.21,8863.89],
    widths: [[8.5,10], [7,9.5], [4.54,6.3], [3.64,4.5], [3.14,3.7], [2.87,3]], paved: 14,
    sign: [[310.68,8866.48],249], bar: [[310.56,8859.41], [308.49,8862.45], 0.48] },
  { id: 5, name: 'Baxters Cove Road', highway: 43, kind: 3, start: [123.41,9278.74], end: [99.91,9273.89],
    widths: [[9.6,8.8], [8.5,7.8], [5.5,4.35], [4.2,3.3], [3.45,2.93], [2.9,2.72]],
    sign: [[115.96,9270.31],78,[115.76,9277.16]] },
  { id: 74, name: 'MacLellan Road', highway: 38, kind: 3, start: [96.01,10581.34], end: [120,10581.81],
    widths: [[9.4,8.6], [8.65,7.3], [5.35,5.2], [3.7,4.45], [3.1,3.62], [2.76,3.15]],
    sign: [[106.79,10587.53],269] },
  { id: 61, name: 'Keltic Drive', highway: 39, kind: 2, reverse: true,
    start: [149.11,11267.34], end: [125.5,11262.91],
    widths: [[9,9], [7.85,7.3], [5.55,4.7], [4.55,3.53], [3.94,3.21], [3.4,3]],
    bar: [[142.78,11263.2], [143.23,11260.72], .48] },
  { id: 97, name: 'River Denys Road', highway: 39, kind: 2, start: [136.41,11411.14], end: [160.06,11415.25],
    widths: [[10,10], [9.4,9], [6.85,6.5], [4.62,5.17], [3.53,4.27], [3.1,3.58]],
    bar: [[142.8,11415.18], [142.21,11418.7], .54] },
  { id: 61, name: 'Keltic Drive', highway: 39, kind: 2, start: [120.51,11509.84], end: [96.86,11505.92],
    widths: [[9,9.4], [7.95,8.3], [5.56,5.2], [4.05,4.25], [3.6,3.5], [3.28,3.17]],
    sign: [[112.9,11501.66],79,[113.6,11504.4]], bar: [[114.21,11505.62], [114.71,11503.08], .48] },
  { id: 62, name: 'Lauchlin Drive', highway: 39, kind: 2, start: [105.21,11580.54], end: [128.44,11586.84],
    widths: [[8.4,9.5], [7.15,8.3], [4.15,5.3], [3.4,4.25], [3,3.78], [3,3.4]],
    bar: [[111.2,11585.15], [111,11586.08], .55] },
  { id: 49, name: 'Hillsdale Road', highway: 39, kind: 2, start: [395.91,13247.14], end: [418.31,13238.6],
    widths: [[10.2,9], [9.2,8.2], [6.88,6.1], [5.25,4.93], [4.17,3.98], [3.51,3.3]],
    sign: [[407.97,13251.01],291,[406.4,13248.5]], bar: [[403.48,13247.54], [404.78,13251.12], .54] },
  { id: 105, name: 'Shore Road', highway: 39, kind: 2, reverse: true,
    start: [898.01,14569.64], end: [874.97,14576.22],
    widths: [[16.3,10], [15.15,8.96], [10.93,3.4], [7.72,3], [5.8,3], [4.05,3]],
    sign: [[887.3,14556.89],106,[888.2,14566.6]], bar: [[891.12,14571.54], [889.65,14558.05], .54] },
  { id: 91, name: 'Rear Intervale Road', highway: 39, kind: 2, start: [938.01,15740.44], end: [961.62,15744.5],
    widths: [[10,9.4], [9.3,8.55], [6.5,5.67], [4.98,4.5], [4.19,3.85], [3.52,3.43]],
    sign: [[947.78,15749.04],262] },
  // Both arms are paved at the bar. Only Cameron turns to gravel just past it.
  { id: 24, name: 'Glendale Mountain Road', highway: 34, kind: 2, start: [12541.71,3936.74], end: [12520.24,3947.08],
    widths: [[11.3,12], [9.8,10.1], [6.1,6.5], [4.28,4.94], [3.76,3.86], [3.28,3.35]],
    sign: [[12529.24,3932.91],114], bar: [[12532.11,3933.98],[12534.94,3939.11],.54] },
  { id: 6, name: 'Cameron Mountain Road', highway: 34, kind: 3, start: [13222.21,4337.54], end: [13224.39,4361.33],
    widths: [[9,11], [7,10], [4.99,8.45], [4.49,6.08], [4.24,4.33], [3.74,3.1]], paved: 18.4,
    sign: [[13217.97,4353.31],185], bar: [[13219.26,4348.18],[13223.18,4348.03],.49] },
];
const dist = (a: Point, b: Point) => Math.hypot(a[0]-b[0], a[1]-b[1]);
const grid = ([e,n]: Point | Section): Point => [617000+e,5070000+n];

function path(points: Point[], widths?: Width[]) {
  let length = 0;
  const steps = points.slice(1).map(([e,n],i) => {
    const [x,y] = points[i], size = Math.hypot(e-x,n-y), along = length;
    length += size;
    return { x,y, dx:(e-x)/size, dy:(n-y)/size, size, along, a:widths?.[i], b:widths?.[i+1] };
  });
  return (e: number, n: number) => {
    let distance = Infinity, half = 0, station = 0, side = 0;
    for (const s of steps) {
      const x = e-s.x, y = n-s.y, t = Math.max(0,Math.min(s.size,x*s.dx+y*s.dy));
      const d = (x-s.dx*t)**2 + (y-s.dy*t)**2;
      if (d >= distance) continue;
      distance = d;
      side = x*s.dy - y*s.dx;
      if (s.a && s.b) {
        const a = side > 0 ? s.a[1] ?? s.a[0] : s.a[0];
        const b = side > 0 ? s.b[1] ?? s.b[0] : s.b[0];
        half = a+(b-a)*t/s.size;
      }
      station = s.along+t;
    }
    return { distance:Math.sqrt(distance), half, station, side };
  };
}

// The two field lanes meet wider surfaces. Blending the distance from the
// wider one with the lane's half-width made a narrow strip of grass across
// each opening. Limit the blend to the existing footprints and keep the
// wider surface continuous, including the short Flyer crossing.
function shoreOpenings(roads: readonly Road[], village: readonly [number, number]): Site[] {
  const out: Site[] = [];
  function patch(id: number, i: number, anchor: Point, other: number, j: number, check: Point) {
    const primary = roads.find(r => r.id === other);
    const lane = roads.find(r => r.id === id);
    const trail = other === 1002;
    if (!lane || !primary || lane.name || lane.kind !== 4 || lane.halfWidth !== 1.5 ||
        primary.name !== (trail ? 'Judique Flyer Trail' : 'Shore Road') ||
        primary.kind !== (trail ? 5 : 2) || primary.halfWidth !== (trail ? 1.6 : 3) ||
        [lane,primary].some(r => r.bridge || r.correction || r.taper || r.washboard || r.openRange || r.pavement)) return;
    if (!lane.pts[i] || !primary.pts[j] || dist(lane.pts[i], anchor) > .06 || dist(primary.pts[j], check) > .06) return;
    const short = lane.pts.slice(Math.max(0,i-3),i+4), long = primary.pts.slice(j-3,j+4);
    if (short.length !== (trail ? 7 : 4) || long.length !== 7) return;
    for (const pts of [short,long]) {
      for (let k = 1; k < pts.length; k++) {
        const span = id === 919 && i === 22 && pts === short && k === 3 ? 5.95 : 4;
        if (!(Math.abs(dist(pts[k], pts[k-1]) - span) < .1)) return;
      }
    }
    const track = path(short), main = path(long);
    if (main(...anchor).distance > 1.1 || track(...check).distance > 2) return;
    const [e,n] = anchor, x0 = e-village[0], z0 = village[1]-n;
    out.push({
      box: [x0-9,z0-9,x0+9,z0+9], maxTexel: 2, roadPaint: true, roadField: false,
      height: (_x,_z,ground) => ground,
      surface(x,z) {
        const a = main(village[0]+x,village[1]-z), b = track(village[0]+x,village[1]-z);
        if (a.distance > primary.halfWidth + 2.5 || b.distance > lane.halfWidth + 1.7) return null;
        const through = a.distance <= primary.halfWidth;
        const owner = through ? primary : lane, side = through ? a.side : b.side;
        const d = Math.min(a.distance,b.distance);
        return { kind: owner.kind, dist: d, half: owner.halfWidth, signedDist: side < 0 ? -d : d, replaceRoad: true };
      },
    });
  }
  patch(919, 0, [617482.21,5084663.84], 104, 926, [617480.86,5084663.97]);
  patch(919, 22, [617446.01,5084675.14], 104, 917, [617446.59,5084674.99]);
  patch(583, 0, [615442.31,5086570.54], 104, 108, [615442.75,5086569.94]);
  patch(583, 32, [615533.98,5086645.49], 1002, 78, [615534.41,5086646.96]);
  return out;
}

// Eastbound, the double yellow continues past the first drive in the woods.
// The change to loose stone falls between that drive and the next clearing.
// Keep the gravel route, its track junction and its full chainage for the tour.
function pavementEnd(roads: readonly Road[], village: readonly [number, number], low: boolean) {
  const west = roads.find(r => r.id === 97), east = roads.find(r => r.id === 98);
  const lane = roads.find(r => r.id === 866);
  const join: Point = [618703.64, 5081322.48];
  if (!west || !east || west.kind !== 2 || east.kind !== 3 || west.halfWidth !== 3 || east.halfWidth !== 2.6 ||
      west.name !== 'River Denys Road' || east.name !== west.name || west.pts.length !== 407 || east.pts.length !== 2611 ||
      !lane || lane.name || lane.kind !== 4 || lane.halfWidth !== 1.5 || lane.pts.length !== 69 ||
      [west,east,lane].some(r => r.bridge || r.correction || r.washboard || r.pavement || r.taper || r.openRange) ||
      dist(west.pts[0],[617136.41,5081411.14]) > .05 ||
      dist(lane.pts[0],[618711.21,5081320.74]) > .05 || dist(lane.pts[6],[618715.69,5081297.24]) > .05 ||
      dist(west.pts.at(-1)!,join) > .05 || dist(east.pts[0],join) > .05 ||
      dist(east.pts[8],[618735.01,5081316.23]) > .05) return;
  // Match the end station on the west piece in observed-road-paint.
  const overlap = roadLength(west) - 1618;
  if (Math.abs(overlap - 5.48) > .1) return;
  const pts = [...west.pts.slice(-4,-1), ...east.pts.slice(0,9)];
  const mouth = lane.pts.slice(0,7);
  for (const line of [pts,mouth]) {
    if (!line.slice(1).every((q,i) => Math.abs(dist(q,line[i])-4) < .12)) return;
  }
  // The stone opening on the south side narrows toward the woods.
  // Its west lip continues down the lane beyond the first two wheel marks.
  const entrance = path(mouth, [[7.2,5.6],[6.2,4.95],[2.9,4],[2,3.69],[1.83,2.94],[1.61,2.1],[1.5]]);
  const centre = path(pts), base = centre(...join).station;
  const name = 'River Denys pavement end';
  const stripes = paintShapes([{ area: 'judique', name, start: pts[0], surveyEnd: pts.at(-1)!, arrows: [],
    lines: [{ colour: 'yellow', form: 'double', worn: true, pts: [[base-overlap,0], [base+18,0]] }] }],
    [{ ...west, pts, name }], 'judique', low);
  if (!stripes.length) return;
  const x0 = join[0]-village[0], z0 = village[1]-join[1];
  const site: Site = {
    box: [x0-9,z0-8,x0+33,z0+28], maxTexel: 2, roadPaint: true, roadField: false,
    height: (_x,_z,ground) => ground,
    surface(x,z) {
      const p = centre(village[0]+x,village[1]-z);
      const m = p.station-base;
      if (m < -3 || m > 26) return null;
      const half = 3 - .4 * Math.max(0,Math.min(1,(m-17)/7));
      if (p.side > 1.6) {
        const q = entrance(village[0]+x,village[1]-z), gap = q.distance-q.half;
        if (q.station > 0 && q.station < 23.9 && gap <= 1.6) {
          // A single distance across the join keeps the tyres on the
          // driving surface when the sampler changes to the narrower lane.
          const d = Math.min(p.distance, Math.max(0, lane.halfWidth+gap));
          if (p.distance > half) return { kind:4, half:lane.halfWidth, dist:d, replaceRoad:true };
          return { kind:2, half, dist:d, replaceRoad:true };
        }
      }
      if (p.distance > 3.04) return null;
      return { kind: m < 22 ? 2 : 3, half, dist:p.distance, replaceRoad:true };
    },
  };
  return { site, stripes };
}

// The first bend in Austins Lane meets River Denys Road east of the
// original track. The gravel narrows to wheel marks just before the spur.
// Keep the classification and endpoints at the far end of the lane.
function austinsLane(roads: readonly Road[], village: readonly [number,number]) {
  const road = roads.find(r => r.id === 4), river = roads.find(r => r.id === 98);
  const spur = roads.find(r => r.id === 467);
  if (!road || !river || road.name !== 'Austins Lane' || road.kind !== 4 || road.halfWidth !== 1.5 ||
      road.pts.length !== 116 || Math.abs(roadLength(road)-459.78) > .12 ||
      river.name !== 'River Denys Road' || river.kind !== 3 || river.halfWidth !== 2.6 || river.pts.length !== 2611 ||
      !spur || spur.name || spur.kind !== 4 || spur.halfWidth !== 1.5 || spur.pts.length !== 48 ||
      dist(spur.pts[0],[620097.71,5081243.84]) > .05 || dist(spur.pts[2],[620103.15,5081249.64]) > .05 ||
      [road,river,spur].some(r => r.bridge || r.correction || r.washboard || r.pavement || r.taper || r.openRange ||
        r.guardrailRuns || r.tourRoute !== undefined) ||
      dist(road.pts[0],[620084.71,5080817.54]) > .05 || dist(road.pts[10],[620088.54,5080856.91]) > .05 ||
      dist(road.pts[81],[620066.37,5081139.5]) > .05 || dist(road.pts[108],[620098.14,5081239.32]) > .05 ||
      dist(river.pts[378],[620088.75,5080817.09]) > .05) return;
  const line: Point[] = [
    [3092.1,816.82], [3092.58,820.8], [3092.83,824.8], [3092.8,828.8], [3092.55,832.8],
    [3092.1,836.8], [3091.42,840.9], [3090.66,844.95], [3089.91,848.98], [3089.14,852.95],
  ];
  const pts = [...line.map(([a,b]): Point => [617000+a,5080000+b]), ...road.pts.slice(10)];
  const run = pts.slice(0,114), nearby = river.pts.slice(368,389);
  for (const points of [run,nearby,road.pts.slice(0,11),spur.pts.slice(0,3)]) {
    if (!points.slice(1).every((p,i) => Math.abs(dist(p,points[i])-4) < .39)) return;
  }
  const main = path(nearby), old = path(road.pts.slice(0,11));
  if (main(...pts[0]).distance > .1 || main(...road.pts[0]).distance > .3) return;
  const widths: Width[] = [[12,12],[9.15,9.35],[6.5,6.94],[5.6,6],[4.86,5],[4.15,4.7],
    [3.48,3.85],[3.12,3.43],[2.86,3.07],[2.74,2.9]];
  // The gravel forks at the last yard. Use one nominal half-width
  // on the two-metre grid there. Only the edge distance interpolates.
  const fork = path(spur.pts.slice(0,3));
  const upper: Width[] = [[2.31,3.06],[2.24,3.1],[2.12,2.94],[2,2.68],[1.8,2.39],
    [1.67,2.13],[1.55,1.92],[1.5,1.76],[1.5,1.62],[1.5]];
  const route = path(run,run.map((_,i) => widths[i] ?? upper[i-104] ?? [i < 82 ? 2.64 : 2.31]));
  const x0 = 617000-village[0], z0 = village[1]-5080000;
  const site: Site = {
    box:[x0+3056,z0-1260,x0+3110,z0-813], roadPaint:true, roadField:false, maxTexel:2,
    height: (_x,_z,ground) => ground,
    surface(x,z) {
      const e = village[0]+x, n = village[1]-z;
      const start = n < 5080862;
      if (start && main(e,n).side >= -river.halfWidth) return null;
      const last = run.at(-1)!, prev = run.at(-2)!;
      if ((e-last[0])*(last[0]-prev[0])+(n-last[1])*(last[1]-prev[1]) > 0) return null;
      const p = route(e,n), gap = p.distance-p.half;
      if (gap > 2) {
        // Clear the abandoned edge of the old approach, up to the gravel shoulder.
        return start && old(e,n).distance < 3.4 ? { kind:0, dist:0, half:0, replaceRoad:true } : null;
      }
      const half = p.station > 404 ? road.halfWidth : river.halfWidth;
      const edge = Math.max(0,half+gap);
      if (p.station > 430) return { kind:4, half, dist:Math.min(edge,fork(e,n).distance), replaceRoad:true };
      return { kind:3, half, dist:edge, replaceRoad:true };
    },
  };
  return { site, road, pts };
}

// The paint ends as the gravel starts. Both wheels must sample the same
// taper through the seam. The small turnout beyond is a pocket in the trees.
function gussieEnd(roads: readonly Road[], village: readonly [number, number]): Site | undefined {
  const south=roads.find(r=>r.id===29), north=roads.find(r=>r.id===30), join:Point=[619224.13,5084914.66];
  if (!south || !north || south.kind!==2 || south.halfWidth!==3 || north.kind!==3 || north.halfWidth!==2.6 ||
      [south,north].some(r=>r.name!=='Gussieville Road' || r.bridge || r.correction || r.pavement ||
        r.washboard || r.taper || r.openRange || r.pts.length<14) ||
      dist(south.pts.at(-1)!,join)>.05 || dist(north.pts[0],join)>.05 ||
      dist(south.pts.at(-4)!,[619218.39,5084901.88])>.05 || dist(north.pts[13],[619245.65,5084961.97])>.05) return;
  const line=path([...south.pts.slice(-4), ...north.pts.slice(1,14)]);
  const x0=join[0]-village[0], z0=village[1]-join[1];
  return {
    box:[x0-12,z0-54,x0+30,z0+16], height:(_x,_z,y)=>y, maxTexel:2, roadPaint:true, roadField:false,
    surface(x,z) {
      const p=line(village[0]+x,village[1]-z), m=p.station-14;
      if (m < -10 || m>47) return null;
      const half=3-.4*Math.max(0,Math.min(1,(m+2)/8));
      let gap=p.distance-half;
      if (p.side < 0 && m>21 && m<43) {
        const shoulder=Math.max(0,Math.min(1,(m-21)/9,(43-m)/11));
        gap-=shoulder*shoulder*6.1;
      }
      if (gap>1.85) return null;
      return {kind:m>0?3:2, half, dist:Math.max(0,half+gap), replaceRoad:true, wornAsphalt:m<=0};
    },
  };
}

// A gravel road spreads into a fan before meeting the paved edge. The
// side distance, unlike the end cap on the last road segment, allows the
// tyres to turn across the entire apron. Width pairs face away from the T.
function gravelJunctions(roads: readonly Road[], village: readonly [number, number]) {
  const sites: Site[] = [];
  function junction(id: number, name: string | null, start: Point, end: Point, index: number, pin: Point, widths: Width[]) {
    const rear = id === 30, lane = id === 564;
    const side = roads.find(r => r.id === id), main = roads.find(r => r.id === (rear ? 91 : 102));
    if (!side || !main || side.name !== name || side.kind !== (lane ? 4 : 3) || side.halfWidth !== (lane ? 1.5 : 2.6) ||
        main.name !== (rear ? 'Rear Intervale Road' : 'Riverside Road') || main.kind !== 2 || main.halfWidth !== 3 ||
        [main,side].some(r => r.bridge || r.washboard || r.pavement || r.correction || r.openRange || r.taper) ||
        !main.pts[index] || dist(main.pts[index],pin) > .05 || side.pts.length < widths.length) return;
    const arm = rear ? side.pts.slice(-widths.length).reverse() : side.pts.slice(0,widths.length);
    const near = main.pts.slice(index-11,index+12);
    if (near.length !== 23 || dist(arm[0],start) > .05 || dist(arm.at(-1)!,end) > .05 ||
        near.slice(1).some((p,i)=>Math.abs(dist(p,near[i])-4)>.26) ||
        arm.slice(1).some((p,i)=>Math.abs(dist(p,arm[i])-(rear && !i ? 6 : 4))>.13)) return;
    const through = path(near), branch = path(arm,widths);
    const dir = Math.sign(through(...end).side), lip = through(...start).station;
    if (through(...start).distance > .68 || Math.abs(through(...end).side) < 15) return;
    const xs = arm.map(p=>p[0]-village[0]), zs = arm.map(p=>village[1]-p[1]);
    const pad = 2 + Math.max(...widths.map(([l,r])=>Math.max(l,r??l)));
    // A narrow strip of seal runs along the far shoulder after the
    // three north-side openings, where a long vehicle finishes its turn.
    const shoulder = lane ? .46 : id === 77 ? .75 : id === 18 ? .53 : 0;
    if (shoulder) {
      const p = near[20];
      xs.push(p[0]-village[0]);
      zs.push(village[1]-p[1]);
    }
    const prev = arm.at(-2)!;
    sites.push({
      box:[Math.min(...xs)-pad, Math.min(...zs)-pad, Math.max(...xs)+pad, Math.max(...zs)+pad],
      height:(_x,_z,y)=>y, roadPaint:true, roadField:false, maxTexel:2,
      surface(x,z) {
        const e = village[0]+x, n = village[1]-z;
        if ((e-end[0])*(end[0]-prev[0])+(n-end[1])*(end[1]-prev[1]) > 0) return null;
        const trunk = through(e,n), across = trunk.side*dir;
        if (shoulder && across < -1 && across > -5.2) {
          const s = trunk.station-lip;
          const extra = shoulder*Math.min(1,(s-3)/8,(30-s)/7);
          if (extra > 0) return {kind:2, half:3, dist:-across-extra, replaceRoad:true, wornAsphalt:true};
        }
        if (across < .68) return null;
        const p = branch(e,n), gap = p.distance-p.half;
        if (gap > 1.75) return null;
        const gravel = across > main.halfWidth;
        // The uphill drive is a track in the network. Keep that route
        // and taper the graded entrance down to the two ruts in the trees.
        const track = lane && p.station > 43;
        const half = !gravel ? main.halfWidth : lane && !track ? 2.6 : side.halfWidth;
        const edge = Math.min(gap, across-main.halfWidth);
        // Encode the edge in the drawing channel, 16 steps per metre.
        // All untouched road tiles are RGB. They give an opaque alpha.
        const coverage = across < 7 ? (128 + 16*(across-main.halfWidth))/255 : undefined;
        return {kind:track?4:gravel?3:2, half, dist:Math.max(0,half+edge), coverage, replaceRoad:true, wornAsphalt:!gravel};
      },
    });
  }
  junction(18, 'Dans Lane', [630412.11,5071304.84], [630419.01,5071331.39], 13, [630411.39,5071304.66],
    [[12.5,12.2],[7.7,8.1],[4.58,5.21],[3.56,4.02],[3.1,3.51],[2.89,3.17],[2.7,2.84],[2.6]]);
  junction(85, 'Moidart Road', [630720.71,5071222.54], [630725.72,5071195.31], 93, [630719.98,5071222.68],
    [[11.4,9.42],[8.11,6.24],[5.52,4.65],[4.29,3.87],[3.64,3.52],[3.27,3.12],[2.84,2.81],[2.6]]);
  junction(77, 'Maple Brook Road', [630834.41,5071188.74], [630856.59,5071205.58], 123, [630834.81,5071188.35],
    [[10.2,11.8],[6.63,9.32],[4.91,5.45],[3.92,4.03],[3.56,3.55],[3.14,3.25],[2.86,2.86],[2.6]]);
  junction(564, null, [631138.51,5070971.44], [631182.06,5070995.09], 217, [631139,5070971.35],
    [[10.9,9.74],[7.1,6.25],[4.93,4.43],[3.96,3.69],[3.54,3.22],[3.11,2.97],[2.94,2.82],
      [2.79],[2.74],[2.65],[2.58],[2.31],[1.94],[1.5]]);
  junction(30, 'Gussieville Road', [618697.11,5086110.74], [618717.62,5086088.86], 213, [618697.2,5086111.35],
    [[11.9,10.8],[8.32,5.81],[3.72,4.17],[3.02,3.63],[2.85,3.42],[2.7,3.1],[2.61,2.84],[2.6]]);
  return sites;
}

// The paved arm runs round the bend onto Gussieville Road. The smaller
// east arm of Hillsdale runs straight on, with a short gravel fan at the stop.
function hillsdaleFork(roads: readonly Road[], village: readonly [number, number]): Site | undefined {
  const west=roads.find(r=>r.id===49), north=roads.find(r=>r.id===29), east=roads.find(r=>r.id===51);
  const join:Point=[619264.71,5083846.34];
  if (!west || !north || !east || west.name !== 'Hillsdale Road' || east.name !== west.name ||
      north.name !== 'Gussieville Road' || east.kind !== 3 || east.halfWidth !== 2.6 ||
      [west,north].some(r=>r.kind!==2 || r.halfWidth!==3) ||
      [west,north,east].some(r=>r.bridge || r.pavement || r.washboard || r.correction || r.taper || r.openRange || r.pts.length<10) ||
      dist(west.pts.at(-1)!,join)>.05 || dist(north.pts[0],join)>.05 || dist(east.pts[0],join)>.05 ||
      dist(west.pts.at(-8)!,[619234.9,5083849.63])>.05 || dist(north.pts[8],[619284.94,5083871.11])>.05 ||
      dist(east.pts[8],[619296.52,5083843.42])>.05) return;
  const through=[...west.pts.slice(-8),...north.pts.slice(1,9)];
  const line=path(through, [[3],[3],[3],[3.09],[3.24],[3.69],[4.29],[4.85],[4.68,5.13],[4.16,5.5],
    [3.83,5.27],[3.5,4.44],[3.21,3.66],[3.04,3.16],[3],[3]]);
  const branch=path(east.pts.slice(0,9), [[5,4],[5.65,4.12],[6.22,4.09],[5.67,3.82],
    [4.87,3.44],[3.66,3.1],[3.1,2.86],[2.6],[2.6]]);
  const x0=join[0]-village[0],z0=village[1]-join[1];
  return {
    box:[x0-35,z0-34,x0+38,z0+14], height:(_x,_z,y)=>y, maxTexel:2, roadPaint:true, roadField:false,
    surface(x,z) {
      const e=village[0]+x,n=village[1]-z;
      const main=line(e,n), fork=branch(e,n);
      if (main.station<2 || main.station>60 || fork.station>30) return null;
      const gap=Math.min(main.distance-main.half, fork.station>0 ? fork.distance-fork.half : Infinity);
      if (gap>1.76) return null;
      const gravel=fork.station>12 && main.distance>main.half;
      const half=3-.4*Math.min(1,Math.max(0,(fork.station-11)/15))*Math.min(1,Math.max(0,(main.distance-4)/6));
      return {kind:gravel?3:2, half, dist:Math.max(0,half+gap), replaceRoad:true, wornAsphalt:!gravel};
    },
  };
}

// At the top of the paved climb the wide gravel turnout narrows into
// the downhill lane. Keep the centre of the main road continuous at the join.
function mountainTurnout(roads: readonly Road[], village: readonly [number, number]): Site | undefined {
  const lower = roads.find(r => r.id === 25), upper = roads.find(r => r.id === 27);
  const lane = roads.find(r => r.id === 563), join: Point = [628591.69, 5075212.1];
  if (!lower || !upper || !lane || lower.name !== 'Glendale Mountain Road' || upper.name !== lower.name || lane.name ||
      lower.kind !== 2 || lower.halfWidth !== 3 || lower.pts.length !== 118 ||
      upper.kind !== 3 || upper.halfWidth !== 2.6 || upper.pts.length !== 205 ||
      lane.kind !== 4 || lane.halfWidth !== 1.5 || lane.pts.length !== 203 ||
      [lower, upper, lane].some(r => r.bridge || r.washboard || r.taper || r.pavement || r.openRange || r.correction) ||
      dist(lower.pts.at(-1)!, join) > .05 || dist(upper.pts[0], join) > .05 ||
      dist(lower.pts.at(-12)!, [628621.71, 5075177.26]) > .05 || dist(upper.pts[6], [628574.68, 5075229.01]) > .05 ||
      dist(lane.pts.at(-1)!, [628599.81, 5075203.14]) > .05 || dist(lane.pts.at(-8)!, [628605.9, 5075231.91]) > .05) return;
  const climb = [...lower.pts.slice(-12), ...upper.pts.slice(1,7)];
  const spur = lane.pts.slice(-8).reverse();
  const widths: Width[] = [[3], [3], [3,3.2], [3,4.33], [3,6.42], [3,8.31], [3,9.58],
    [3,10.11], [3,10.27], [3,9.16], [3,7.39], [3,4.49], [3,3.58], [2.93,3.03],
    [2.78,2.84], [2.65], [2.6], [2.6]];
  const main = path(climb, widths);
  const branch = path(spur, [[5.7], [5.24], [4.09], [3.03], [2.41], [2.02], [1.68], [1.5]]);
  const x0 = join[0]-village[0], z0 = village[1]-join[1];
  return {
    box: [x0-22,z0-21,x0+42,z0+39], maxTexel: 2, roadPaint: true, roadField: false,
    height: (_x,_z,ground) => ground,
    surface(x,z) {
      const e = village[0]+x, n = village[1]-z, p = main(e,n), q = branch(e,n);
      if (p.station <= 4 || p.station >= 66) return null;
      const edge = p.distance-p.half, side = q.distance-q.half;
      const gap = p.side>1 && q.station>0 && q.station<29.7 ? Math.min(edge,side) : edge;
      if (gap>1.95) return null;
      const asphalt = p.station < 46 && p.side <= 3;
      const kind = asphalt ? 2 : q.station>20 && side<edge ? 4 : 3;
      // The wheel sampler blends distance but takes the nearest width.
      // Taper the encoded width as well as the visible edge to avoid an
      // abrupt change at the first rut. Keep the same physical margin.
      const taper = (m: number) => Math.max(0, Math.min(m, 1));
      const width = 3 - .4 * taper((p.station-44)/6);
      const half = side < edge ? width + (1.5-width) * taper((q.station-12)/11) : width;
      return { kind, half, dist:Math.max(0,half+gap), replaceRoad:true, wornAsphalt:asphalt };
    },
  };
}

// Short openings off Glendale Mountain and River Denys. A side track
// can have a graded gravel mouth even when it narrows to ruts uphill.
// Widths are measured to either side as you turn away from the main road.
function inlandEntrances(roads: readonly Road[], village: readonly [number,number]) {
  const sites: Site[] = [];
  function opening(id: number, start: Point, end: Point, main: number, j: number, check: Point, widths: Width[]) {
    const route = roads.find(r => r.id === main), side = roads.find(r => r.id === id);
    const mac = id === 63;
    if (!route || !side || side.kind !== (mac ? 3 : 4) || side.halfWidth !== (mac ? 2.6 : 1.5) ||
        side.name !== (mac ? 'MacEachern Road' : null) || route.name !== (mac ? 'Glendale Mountain Road' : 'River Denys Road') ||
        route.kind !== (mac ? 2 : main === 98 ? 3 : 4) || route.halfWidth !== (mac ? 3 : main === 98 ? 2.6 : 1.5) ||
        [route,side].some(r => r.bridge || r.washboard || r.correction || r.pavement || r.taper || r.openRange) ||
        !route.pts[j] || dist(route.pts[j],check) > .05 || !side.pts[14] ||
        dist(side.pts[0],start) > .05 || dist(side.pts[14],end) > .05) return;
    const line = side.pts.slice(0,15), near = route.pts.slice(j-11,j+12);
    if (near.length !== 23) return;
    for (const points of [line,near]) {
      if (!points.slice(1).every((p,i)=>Math.abs(dist(p,points[i])-4) < .28)) return;
    }
    // The narrow track swings right at the church fork. The inside
    // wheel line runs along the edge of a much wider, flat gravel fan.
    const fan: Width[] = [[1.5],[1.9,1.73],[2.5,2.05],[3.35,2.31],[4.31,2.36],
      [4.78,2.49],[5.21,2.49],[5.21,2.43],[5.16,2.39],[4.81,2.36],[4.27,2.22],
      [3.9,2.11],[3.27,1.92],[2.75,1.8],[2.22,1.68],[1.5]];
    const through = path(near,main === 99 ? near.map((_,i)=>fan[i-4] ?? [1.5]) : undefined);
    if (through(...start).distance > (main === 99 ? 2.32 : .76) || through(...line[3]).side > -9) return;
    // Bring the first edge of the signed fork back to the main track.
    if (main === 99) line[0] = [630739.94,5080659.07];
    const run = line.slice(0,widths.length);
    const entrance = path(run,widths), last = run.at(-1)!, prev = run.at(-2)!;
    const bounds = main === 99 ? [...run,...near.slice(4,20)] : run;
    const xs = bounds.map(p=>p[0]-village[0]), zs = bounds.map(p=>village[1]-p[1]);
    const pad = Math.max(...widths.map(([l,r])=>Math.max(l,r??l)))+2;
    sites.push({
      box:[Math.min(...xs)-pad,Math.min(...zs)-pad,Math.max(...xs)+pad,Math.max(...zs)+pad],
      height:(_x,_z,ground)=>ground, roadPaint:true, roadField:false, maxTexel:2,
      surface(x,z) {
        const e = village[0]+x, n = village[1]-z;
        if ((e-last[0])*(last[0]-prev[0])+(n-last[1])*(last[1]-prev[1]) > 0) return null;
        const trunk = through(e,n), across = -trunk.side;
        if (main !== 99 && across < .75) return null;
        const p = entrance(e,n), gap = p.distance-p.half;
        const d = Math.max(0,side.halfWidth+gap);
        if (main === 99 && trunk.half > route.halfWidth && trunk.distance <= trunk.half+1.4) {
          const edge = Math.max(0,route.halfWidth+trunk.distance-trunk.half);
          // Keep the main track continuous. Only the branch gets stone.
          if (across <= route.halfWidth || gap>0) {
            return { kind:4, half:route.halfWidth, dist:across > 0 ? Math.min(d,edge) : edge, replaceRoad:true };
          }
        }
        if (across < .75 || gap > 1.9) return null;
        if (across <= route.halfWidth) {
          // At the lip retain the through grade and blend the distance to the lane.
          return { kind:route.kind, half:route.halfWidth, dist:Math.min(d,across), replaceRoad:true, wornAsphalt:mac };
        }
        const kind = mac ? p.station < 37 ? 2 : 3 : p.station > (run.length-2)*4 ? 4 : 3;
        return { kind, half:side.halfWidth, dist:d, replaceRoad:true, wornAsphalt:kind===2 };
      },
    });
  }
  opening(63,[629497.81,5073979.84],[629446.17,5073957.96],24,16,[629498.62,5073978.48],
    [[11,10],[9.6,7.6],[7.5,4.8],[5.88,3.53],[4.6,3.2],[3.5,3],[2.97],[2.84],[2.84],[2.8],[2.77],[2.66],[2.6]]);
  opening(454,[621504.81,5080709.24],[621483.7,5080759.39],98,788,[621504.26,5080708.66],
    [[7.8,7.8],[5.6,5.9],[3.6,3.75],[2.64],[2.1],[1.72],[1.5]]);
  opening(965,[624625.31,5079311.74],[624612.16,5079366.2],98,1685,[624624.71,5079311.59],
    [[14,14],[10.3,9.66],[7.3,6.75],[4.5,4.75],[3.7],[3.46],[3.18],[3.14],[3.13],[3.06],[2.98],[2.93],[2.62],[2.11],[1.5]]);
  opening(141,[626561.21,5079914.24],[626546.98,5079968.36],98,2214,[626562.61,5079914.42],
    [[15,15],[12.6,12],[9.92,9.7],[7.68,7.18],[5.84,6.22],[5.62],[5.1],[4.9],[4.73],[4.7],[4.65],[4.51],[3.7],[2.61],[1.5]]);
  opening(189,[630738.51,5080660.84],[630697.09,5080698.49],99,931,[630740.01,5080659.13],
    [[11,11],[8.8,8.14],[6.5,5.3],[4.12,4.25],[3.65],[3.41],[3.2],[3.1],[2.83],[2.38],[1.94],[1.5]]);
  return sites;
}

// The Flyer swings seaward beside the marsh, over 15 m from the straight
// railway line. The bend follows the Nova Scotia Orthophoto Database.
// Do not change either end or reconnect to anything across the marsh.
export function flyerBend(roads: readonly Road[], village: readonly [number, number]) {
  const road = roads.find(r => r.id === 1000);
  if (!road || road.kind !== 5 || road.name !== 'Judique Flyer Trail' || road.bridge || road.halfWidth !== 1.6 ||
      road.washboard || road.pavement || road.taper || road.correction || road.openRange || road.guardrailRuns || road.tourRoute !== undefined || road.pts.length !== 67 ||
      dist(road.pts[0], [617477.83, 5083662.55]) > .05 || dist(road.pts[66], [617356.51, 5083427.34]) > .05) return;
  const first: Point = [617459.32, 5083626.98], last: Point = [617400.09, 5083513.14];
  for (let j = 0; j <= 32; j++) {
    const expected: Point = [first[0] + (last[0] - first[0]) * j/32, first[1] + (last[1] - first[1]) * j/32];
    if (!(dist(road.pts[10+j], expected) < .05)) return;
  }
  const bend: Point[] = [
    [456.9,3622], [454.3,3617], [451.6,3612], [448.9,3607.6], [446.1,3603.7], [442.5,3599.7],
    [437.6,3595.2], [431.2,3590], [425.1,3585], [419.9,3580.2], [415.2,3575.1], [411.7,3570],
    [409.5,3565.3], [408.35,3560.6], [408.12,3556.1], [408.3,3551.5], [408.78,3546.4],
    [409.03,3540.9], [408.88,3536.1], [407.94,3530.9], [405.96,3525.5], [402.9,3519.53],
  ];
  const pts = [...road.pts.slice(0, 11), ...bend.map(([x,y]): Point => [617000+x,5080000+y]), ...road.pts.slice(42)];
  const line = path(pts.slice(8, 36)), original = path([first, last]);
  const e0 = 617000 - village[0], z0 = village[1] - 5080000;
  const site: Site = {
    box: [e0+396, z0-3631, e0+464, z0-3509],
    height: (_x, _z, surveyed) => surveyed,
    roadField: false, roadPaint: true, maxTexel: 2,
    surface(x, z) {
      const e = x+village[0], n = village[1]-z;
      if (n > first[1] || n < last[1]) return null;
      const p = line(e,n);
      if (p.distance <= 4.2) {
        return { kind: 5, half: 1.6, dist: p.distance, signedDist: p.side < 0 ? -p.distance : p.distance, replaceRoad: true };
      }
      // Remove only the old straight strip. The new trail is the sole driving and tree exclusion line.
      return original(e,n).distance < 4.2 ? { kind: 0, half: 0, dist: p.distance, replaceRoad: true } : null;
    },
  };
  return { road, pts, site };
}

// Maple Brook fans into 105 across from Old Trunk 5. It is paved as
// far as the white bar, then tapers to the original gravel road.
// Leave the approach to the brook bridge and all three routes in place.
function mapleApron(roads: readonly Road[], highway: Road | undefined, village: readonly [number, number]): Site | undefined {
  const branch = roads.find(r => r.id === 76), opposite = roads.find(r => r.id === 89);
  if (!highway || highway.id !== 34 || highway.name !== 'Highway 105' || highway.kind !== 2 ||
      !branch || branch.name !== 'Maple Brook Road' || branch.kind !== 3 || branch.halfWidth !== 2.6 ||
      !opposite || opposite.name !== 'Old Trunk 5' || opposite.kind !== 2 || opposite.halfWidth !== 3 ||
      branch.pts.length < 8 || opposite.pts.length < 2 || highway.pts.length < 521 || highway.halfWidth !== 3 ||
      [branch, opposite, highway].some(r => r.bridge || r.washboard || r.pavement || r.correction || r.taper || r.openRange ||
        r.deckSection || r.sideJunctions || r.throughLanes || r.turnLanes || r.tourRoute !== undefined)) return;
  const line = branch.pts.slice(-8).reverse();
  const near = highway.pts.slice(508,521);
  const matches = (arr: Point[], expected: Point[]) => arr.every((pt,i) => dist(pt,grid(expected[i])) < .05);
  if (!matches(line, [[13871.81,4842.74], [13877.75,4843.55], [13881.71,4844.09], [13885.67,4844.63],
        [13889.62,4845.17], [13893.58,4845.71], [13897.54,4846.24], [13901.5,4846.78]]) ||
      !matches(opposite.pts.slice(0,2), [[13871.81,4842.74], [13867.85,4842.12]]) ||
      !matches(near, [[13856.68,4826.54], [13859.41,4829.46], [13862.12,4832.4], [13864.8,4835.37],
        [13867.45,4838.37], [13870.03,4841.42], [13872.57,4844.51], [13875.07,4847.63], [13877.54,4850.78],
        [13880,4853.93], [13882.45,4857.09], [13884.91,4860.25], [13887.36,4863.41]])) return;
  const join = line[0], through = path(near);
  const lane = path(line, [[5.6,4.4],[6.1,4.6],[5.55,4.05],[4.2,3.8],[3.6,3.65],[3.15,3.4],[2.73,2.95],[2.6]]);
  const x = join[0]-village[0], z = village[1]-join[1];
  return {
    box: [x-4,z-13,x+33,z+9], roadPaint: true, roadField: false, maxTexel: 2,
    height: (_x,_z,ground) => ground,
    surface(x,z) {
      const e = village[0]+x, n = village[1]-z;
      const trunk = through(e,n), arm = lane(e,n);
      if (trunk.side < 2.25 || arm.station < .05 || arm.station > 29.8) return null;
      const gap = arm.distance - arm.half;
      if (gap > 0) return null;
      const paved = arm.station < 24, half = paved ? 3 : 2.6;
      // The original road points toward the highway. Keep the sign of
      // that distance where the sampler blends old and new pavement.
      const d = Math.max(0,half+gap);
      return { kind: paved ? 2 : 3, half, dist:d, signedDist: arm.side > 0 ? -d : d, replaceRoad:true };
    },
  };
}

export function judiqueTurns(roads: readonly Road[], village: readonly [number,number], highway105?: Road, low = false) {
  const sites: Site[] = [], changes: { road: Road; pts: Point[]; spec: Turn }[] = [];
  function prepare<T extends Turn | Flare>(spec: T, highway: number) {
    const reroute = 'path' in spec;
    const join = reroute ? spec.join : spec.widths.length;
    const reverse = !reroute && spec.reverse;
    const half = reroute || spec.kind === 3 ? 2.6 : 3;
    const road = roads.find(r => r.id === spec.id && r.name === spec.name && r.kind === spec.kind
      && !r.bridge && r.correction === (reroute && spec.kind === 2 ? '16nov:' + spec.name : undefined)
      && !r.pavement && !r.taper && r.tourRoute === undefined && r.halfWidth === half && r.pts.length > join
      && dist(r.pts.at(reverse ? -1 : 0)!, grid(spec.start)) < .1
      && dist(r.pts.at(reverse ? -1 - join : join)!, grid(spec.end)) < .1);
    // Only the checked, two-lane reach of 105 has the 4.2 m shoulder here.
    const main = highway === 34 ? highway105 : roads.find(r => r.id === highway && r.name === 'Highway 19' && r.kind === 1
      && !r.bridge && !r.correction && !r.taper && r.halfWidth === 3.6);
    if (!road || !main) return;
    const old = reverse ? road.pts.slice(-1 - join).reverse() : road.pts.slice(0,join+1);
    if (old.some((p,i) => i && !(dist(p,old[i-1]) > .1))) return;
    if (!reroute && old.some((p,i) => i && Math.abs(dist(p,old[i-1]) - 4) > .1)) return;
    const line = reroute ? [...spec.path.map(grid),old[join]] : old;
    const widths: Width[] = reroute ? spec.path.map(([, , left, right]) => [left, right]) : spec.widths;
    const near = main.pts.filter(p => dist(p,old[0]) < 85);
    if (near.length < 2) return;
    const through = path(near);
    if (through(...old[0]).distance > .6 || (reroute && through(...line[0]).distance > .3)) return;
    const mapped = reroute ? path(old) : null, actual = path(line,[...widths,[road.halfWidth]]);
    const side = Math.sign(through(...old.at(-1)!).side);
    const points = reroute ? [...line, ...old] : old;
    const xs = points.map(p => p[0] - village[0]), zs = points.map(p => village[1] - p[1]);
    const pad = 2 + Math.max(...widths.map(([l, r]) => Math.max(l, r ?? l)));
    const site: Site = {
      box: [Math.min(...xs)-pad, Math.min(...zs)-pad, Math.max(...xs)+pad, Math.max(...zs)+pad],
      roadPaint:true, roadField:false, maxTexel:2, height: (_x,_z,ground)=>ground,
      surface(x,z) {
        const e = village[0]+x, n = village[1]-z;
        const trunk = through(e,n), across = trunk.side * side;
        // The separate Highway 105 surface already carries the breaks in its white stripe.
        if (highway === 34 && across <= 4.2) return null;
        if (across < 2.25 || (spec === graham && trunk.station < .1)) return null;
        const p = actual(e,n);
        if (p.station < .1) return null;
        // Stop at the unchanged section. Don't cap it or paint a new shoulder beyond it.
        const end = line.at(-1)!, last = line.at(-2)!;
        if ((e-end[0])*(end[0]-last[0])+(n-end[1])*(end[1]-last[1]) > 0) return null;
        const gap = p.distance-p.half;
        if (across <= main.halfWidth) {
          // The white line ends at the turn. A full metre of overlap keeps
          // the terrain sampler from drawing gravel through the asphalt.
          if (gap > .1) return null;
          const dist = Math.min(across, Math.max(main.halfWidth - 1.45, main.halfWidth + gap));
          return { kind:1, half:main.halfWidth, dist, signedDist:dist*side, replaceRoad:true, plainPaint:true };
        }
        if (gap > 2 && (!mapped || mapped(e,n).distance > road.halfWidth+2)) return null;
        // Keep the nominal half width at both joins. The tyre sampler
        // interpolates the distance, but takes the width of the nearest texel.
        return { kind:p.station < (spec.paved ?? 0) ? 2 : spec.kind, half:road.halfWidth,
          dist:Math.max(0,road.halfWidth+gap), replaceRoad:true };
      },
    };
    return { site, road, spec, pts:reroute ? [...line,...road.pts.slice(join+1)] : road.pts };
  }
  const east = prepare(centennial,42), west = prepare(walkers,42);
  const both = east && west ? [east,west] : [];
  const stops: ObservedRoadSign[] = [], bars: Bar[] = [];
  if (both.length) {
    stops.push(
      { road: centennial.name, at: grid([924.1,7637.7]), bearing: 291, side: 1, exact: true, kind: 'stop' },
      { road: walkers.name, at: grid([901.6,7631.2]), bearing: 93, side: 1, exact: true, kind: 'stop' },
    );
    bars.push([grid([923.1,7629]), grid([921.5,7633.7]), .4], [grid([899.9,7639.6]),grid([901.7,7634.9]), .4]);
  }
  for (const turn of [...both, prepare(graham,38), prepare(james,42)]) {
    if (!turn) continue;
    if (turn.spec === graham) stops.push({
      road: graham.name, at: grid([114.35,9728.94]), bearing: 273, side: 1, exact: true, kind: 'stop',
    });
    if (turn.spec === james) stops.push({
      road: james.name, at: grid([1193.8,5431]), bearing: 75, side: 1, exact: true, kind: 'stop',
    });
    sites.push(turn.site);
    changes.push(turn);
  }
  const moved: { from: Point; sign: ObservedRoadSign }[] = [];
  for (const spec of flares) {
    const turn = prepare(spec, spec.highway);
    if (!turn) continue;
    sites.push(turn.site);
    if (spec.bar) bars.push([grid(spec.bar[0]), grid(spec.bar[1]), spec.bar[2]]);
    if (!spec.sign) continue;
    const [p, bearing, from] = spec.sign;
    const sign: ObservedRoadSign = { road: spec.name, kind: 'stop', side: 1, at: grid(p), bearing, exact: true };
    if (from) moved.push({ from: grid(from), sign });
    else stops.push(sign);
  }
  sites.push(...shoreOpenings(roads, village));
  const limit = pavementEnd(roads, village, low);
  if (limit) sites.push(limit.site);
  sites.push(...inlandEntrances(roads, village));
  const gravelEnd=gussieEnd(roads, village);
  if (gravelEnd) sites.push(gravelEnd);
  sites.push(...gravelJunctions(roads, village));
  const hill = hillsdaleFork(roads, village);
  if (hill) sites.push(hill);
  const turnout = mountainTurnout(roads, village);
  if (turnout) sites.push(turnout);
  const maple = mapleApron(roads, highway105, village);
  if (maple) sites.push(maple);
  const austins = austinsLane(roads, village);
  if (austins) sites.push(austins.site);
  const flyer = flyerBend(roads, village);
  if (flyer) sites.push(flyer.site);
  // Use the same paint, height samples and widths as the short bars
  // coming from the centre lines. One strip runs right across Shore Road.
  const paint: PaintShape[] = limit?.stripes ?? [];
  for (const [index, [a, b, width]] of bars.entries()) {
    const length = dist(a,b), count = Math.ceil(length / 1.5);
    const dx = b[0] - a[0], dy = b[1] - a[1], step = width / (2 * length);
    const at = (i: number, side: number): Point => [
      a[0] + i * dx / count - side * step * dy, a[1] + i * dy / count + side * step * dx,
    ];
    for (let i = 0; i < count; i++) {
      paint.push({ street: 'Judique turn ' + index, colour: 'white', station: 0, baseEnd: length,
        points: [at(i,-1), at(i+1,-1), at(i+1,1), at(i,1)] });
    }
  }
  return {
    sites, stops, bars, paint,
    // Keep the inventory intact. Only relocate the post at this exact widened corner.
    withStops(list: readonly ObservedRoadSign[]) {
      return list.map(entry => {
        if (entry.kind !== 'stop') return entry;
        return moved.find(p => p.sign.road === entry.road && p.from[0] === entry.at[0] &&
          p.from[1] === entry.at[1])?.sign ?? entry;
      }).concat(stops);
    },
    update(lines: Road[]) {
      for (const turn of [...changes, austins, flyer]) {
        if (!turn) continue;
        const {road,pts} = turn;
        const i = lines.findIndex(r => r.id === road.id && r.pts === road.pts);
        if (i >= 0) lines[i] = { ...lines[i],pts };
      }
    },
    excludesTree(e: number,n: number) {
      const x=e-village[0], z=village[1]-n;
      for (const site of sites) {
        const [a,b,u,v]=site.box;
        if (x<a||x>u||z<b||z>v) continue;
        const s=site.surface(x,z,0);
        if (s && s.dist < s.half+.65) return true;
      }
      return false;
    },
    move(poles: Pole[]) {
      if (austins) {
        // Both original posts stood inside the corrected entrance.
        const shift = (id: number, n: number, from: Point, to: Point) => {
          const i = poles.findIndex(p => p.road === id && p.n === n && dist([p.x,p.y], from) < .06);
          if (i >= 0) poles[i] = { ...poles[i], x:to[0], y:to[1] };
        };
        shift(98,24,[620094.182,5080822.46],[620081.7,5080826]);
        shift(4,0,[620093.055,5080836.593],[620083,5080845.3]);
      }
      for (const {spec} of changes) {
        if (!spec.pole) continue;
        const i=poles.findIndex(p=>p.road===spec.id && p.n===0);
        if (i<0) continue;
        const p=poles[i], [from,to]=spec.pole;
        if (dist([p.x,p.y],grid(from))>.1) continue;
        const [x,y]=grid(to);
        poles[i]={...p,x,y,...(spec === graham && { light: true })};
      }
    },
  };
}
