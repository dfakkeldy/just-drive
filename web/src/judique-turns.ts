// The east and west roads at Centennial meet Highway 19 several metres apart.
// Keep the narrow sections and all IDs. The same short paths set the driving
// lines, the edges of the approaches and the clearings in the trees.
import type { Road } from './roads';
import type { PaintShape } from './road-paint-rules';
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

// The Flyer swings seaward beside the marsh, over 15 m from the straight
// railway line. The bend follows the Nova Scotia Orthophoto Database.
// Do not change either end or reconnect to anything across the marsh.
function flyerBend(roads: readonly Road[], village: readonly [number, number]) {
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

export function judiqueTurns(roads: readonly Road[], village: readonly [number,number], highway105?: Road) {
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
  const flyer = flyerBend(roads, village);
  if (flyer) sites.push(flyer.site);
  // Use the same paint, height samples and widths as the short bars
  // coming from the centre lines. One strip runs right across Shore Road.
  const paint: PaintShape[] = [];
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
      for (const {road,pts} of flyer ? [...changes, flyer] : changes) {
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
