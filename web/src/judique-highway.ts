// Modern Highway 105 in Judique. Distances follow the game road in metres.
// The aerial road markings locate the extra lanes. The approach tapers keep the
// surveyed bridge decks and both crossings into West Bay at their original width.
import { OBSERVED_GUARDRAILS, type ObservedGuardrail } from './observed-guardrails';
import { railPoint } from './guardrail-rules';
import { StreetField, edgesAt, type Profile, type Section } from './hawkesbury-road-field';
import { paintShapes, type PaintShape } from './road-paint-rules';
import type { Road } from './roads';
import type { Site } from './terrain';
export { highway19Signs, shoreSigns, inlandSigns } from './judique-guides';
export { judiqueVerges } from './judique-verges';
export { shoreArmour } from './judique-shore';

// These runs are visible in Judique. The adjacent Port Hood map shares
// the same reach of Shore Road but keeps its own guardrails.
export const judiqueGuardrails: readonly ObservedGuardrail[] = [
  ...OBSERVED_GUARDRAILS,
  { road: 'Shore Road', from: [617761.45, 5084602.71], to: [617793.98, 5084597.15], side: -1, posts: 'timber' },
  { road: 'Shore Road', from: [617750.53, 5084603.99], to: [617792.01, 5084597.53], side: 1, posts: 'timber' },
  { road: 'Chisholm-MacLean Road', from: [619495.06, 5074540.2], to: [619488.41, 5074548.94], side: 1, posts: 'timber' },
];

// The bridge renderer owns its deck paint. The two abutments also guard against a new road survey.
export function paintLocalBridges(roads: Road[]) {
  stripe(104, 106, 105, 'Shore Road', [617648.13, 5084616.93], [617663.19, 5084614.24]);
  stripe(14, 16, 15, 'Chisholm-MacLean Road', [619488.41, 5074548.94], [619481.34, 5074554.82]);

  function stripe(from: number, id: number, to: number, name: string, a: Point, b: Point) {
    const i = roads.findIndex(r => r.id === id && r.bridge && r.kind === 2 && r.name === name);
    const deck = roads[i];
    if (!deck || deck.pavement || deck.halfWidth !== 3 || deck.pts.length < 2
      || distance(deck.pts[0], a) > .1 || distance(deck.pts.at(-1)!, b) > .1) return;
    // The deck surface covers short pieces of both approaches.
    const start = roads.findIndex(r => r.id === from && r.pts.length > 1 && distance(r.pts.at(-1)!, a) < .1);
    const end = roads.findIndex(r => r.id === to && r.pts.length > 1 && distance(r.pts[0], b) < .1);
    if ([roads[start], roads[end]].some(r => !r || r.kind !== 2 || r.name !== name || r.bridge || r.pavement)) return;
    for (const j of [start, i, end]) roads[j] = { ...roads[j], pavement: 'double-yellow' };
  }
}

type Point = [number, number];
type Cross = [metres: number, left: number, right: number, yellow: number];
interface Run {
  road: number;
  sections: Cross[];
  rightGaps?: Point[];
  leftGaps?: Point[];
  passing?: boolean;
  turn?: boolean;
}
const anchors: Record<number, [Point, Point, number]> = {
  35: [[630185.56, 5070564], [630373.5, 5070963.96], 444.5],
  33: [[630379.03, 5070992.27], [629533.42, 5073471.49], 2713.15],
  34: [[629528.52, 5073517.37], [632460, 5077343.5], 5204.03],
};
const ordinary = (m: number): Cross => [m, -3.58, 3.58, 0];
const runs: Run[] = [
  { road: 35, sections: [ordinary(187), ordinary(409)] },
  // A southbound left turn at Riverside Road, with a painted island at the uphill end.
  { road: 33, turn: true, rightGaps: [[286, 326]], sections: [
    ordinary(35), ordinary(182), [245, -4.4, 4.4, .8], [286, -5.42, 5.42, 1.78],
    [434, -5.42, 5.42, 1.78], [492, -4.63, 4.63, 1], ordinary(558), ordinary(2677),
  ] },
  // A separate bridge deck crosses this road between 2012 and 2026 metres.
  { road: 34, leftGaps: [[407, 446], [1216, 1246]], sections: [ordinary(35), ordinary(1977)] },
  { road: 34, passing: true, leftGaps: [[3602, 3645]], sections: [
    ordinary(2083), ordinary(2740), [2850, -3.95, 5.9, -.1], [2970, -3.8, 7.25, .1],
    [3110, -4.22, 7, -.35], [3200, -5.35, 5.85, -1.55], [3600, -4.32, 7, -.5],
    [4030, -5.2, 6.38, -1.24], [4450, -3.55, 8.15, .43], [4520, -3.67, 8.35, .61],
    [4665, -6.65, 7.91, .5], [4730, -7.45, 7.56, .12], [4870, -8.31, 6.85, -.88],
    [4920, -8.41, 6.73, -1.04], [4985, -5.41, 5.24, -.25], ordinary(5010),
  ] },
];

const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const name = 'Highway 105';
type Verge = { road: Road; stations: number[]; profile: Profile; run: Run };
type Fixture = { x: number; y: number; road?: number; n?: number };

// Keep each side road's field separate. Nearest-centreline selection at an
// acute junction would otherwise cut a wedge out of the highway shoulder.
function apron(points: Point[], profile: Profile, village: readonly [number, number], highway: StreetField) {
  const stations = [0], side = new StreetField(village);
  for (let i = 1; i < points.length; i++) {
    const length = distance(points[i-1], points[i]);
    if (!Number.isFinite(length) || length < .1) return;
    stations.push(stations[i-1] + length);
  }
  if (stations.at(-1)! < profile.edges.at(-1)![0]) return;
  side.add(points, stations, profile, 1);
  const site: Site = {
    box: side.box, maxTexel: 2, roadPaint: true, roadField: false,
    height: (_x, _z, ground) => ground,
    surface(x, z) {
      const spur = side.surface(x, z);
      if (!spur) return null;
      const main = highway.surface(x, z);
      return main && main.dist <= main.half ? null : spur;
    },
  };
  return { site, side };
}

// The gravel road flares into a triangle as it turns onto the highway.
// Its outer edge is wide enough for the rear wheels of the long truck.
function mountainEntrance(road: Road | undefined, village: readonly [number, number], pavement: StreetField) {
  if (!road || road.name !== 'River Denys Mountain Road' || road.kind !== 3 || road.bridge || road.washboard
    || road.halfWidth !== 2.6 || road.correction || road.pavement || road.pts.length < 20
    || distance(road.pts[0], [631302.21, 5076313.04]) > .1 || distance(road.pts[16], [631299, 5076373.22]) > .1) return;
  return apron(road.pts.slice(0, 20), {
    edges: [[3, -9, 8], [8, -7, 6.4], [12, -4.85, 4.8], [14, -4.59, 4.2], [16, -4.27, 3.7], [20, -3.56, 3.1],
      [26, -3.35, 3.55], [38, -3.04, 4.52], [51, -2.6, 4.3], [64, -2.6, 2.6]],
    trackBed: true, curbs: [], wear: [],
  }, village, pavement);
}

// The stop bar spans only the exit half. The flared pavement narrows
// before the next side road, Dans Lane, which keeps its original surface.
function riversideEntrance(road: Road | undefined, village: readonly [number, number], highway: StreetField, low: boolean) {
  if (!road || road.name !== 'Riverside Road' || road.kind !== 2 || road.bridge || road.washboard
    || road.halfWidth !== 3 || road.correction || road.pavement || road.taper || road.pts.length < 12
    || distance(road.pts[0], [630360.31, 5071295.84]) > .1 || distance(road.pts[11], [630403.42, 5071304.26]) > .1) return;
  const pts = road.pts.slice(0, 12);
  const approach = apron(pts, {
    edges: [[4, -13, 13], [9, -12.1, 11.8], [11, -9.95, 10.5], [13, -7.5, 9.4], [16, -6, 8.1],
      [20, -4.8, 7.55], [26, -4.45, 6.95], [32, -4.2, 5.9], [38, -3, 3]],
    curbs: [], wear: [],
  }, village, highway);
  if (!approach) return;
  const name = road.name + '/' + road.id;
  const bars = [['white', 10.25, 9.1, 11.4, -.4, .5]];
  const shapes = paintShapes([{ area: 'judique', name, start: pts[0], lines: [], arrows: [], bars }],
    [{ ...road, pts, correction: 'width:' + name }], 'judique', low);
  if (!shapes.length) return;
  return { ...approach, shapes, road };
}

// Use the same measured edges for paint, driving surface and clearance.
function layout(run: Run, road: Road, low: boolean) {
  const first = run.sections[0][0], end = run.sections.at(-1)![0];
  const edges: Section[] = run.sections.map(([m, l, r]) => [m, l - .62, r + .62]);
  edges.unshift([first - 25, -3, 3]);
  edges.push([end + 25, -3, 3]);
  const profile: Profile = { edges, curbs: [], wear: [], refit: 2 };
  // Continue across the width transitions. The deck mesh carries its own paint onto each approach.
  const stripes: Cross[] = [[first - 24, -2.4, 2.4, 0], ...run.sections, [end + 24, -2.4, 2.4, 0]];
  const lines: {colour: string; form: string; pts: Point[]}[] = [];
  // StreetField offsets run right. The stripe builder takes metres left of the same line.
  function stripe(colour: string, form: string, column: 1 | 2 | 3, gaps: Point[] = []) {
    let start = stripes[0][0];
    const offset = (m: number) => {
      const i = Math.max(1, stripes.findIndex(s => s[0] >= m));
      const a = stripes[i-1], b = stripes[i];
      return -(a[column] + (b[column] - a[column]) * (m - a[0]) / (b[0] - a[0]));
    };
    const limit = stripes.at(-1)![0];
    for (const [stop, next] of [...gaps, [limit, limit]]) {
      const at = [start, ...stripes.map(p => p[0]).filter(m => m > start && m < stop), stop];
      lines.push({ colour, form, pts: at.map(m => [m, offset(m)]) });
      start = next;
    }
  }
  stripe('white', 'solid', 1, run.leftGaps);
  stripe('white', 'solid', 2, run.rightGaps);
  stripe('yellow', 'double', 3, run.turn ? [[290, 322]] : []);
  if (run.passing) {
    // The brook crossing has a short approach. Keep the centre on the original
    // three-metre half width past Old Trunk 5. Its side-road opening is on the left.
    lines.push({ colour: 'yellow', form: 'double', pts: [[2039, 0], [first - 24, 0]] });
    lines.push({ colour: 'white', form: 'solid', pts: [[2039, -2.4], [first - 24, -2.4]] });
  }
  const bars: (string | number)[][] = [], arrows: (string | number)[][] = [];
  if (run.turn) {
    // Cross-hatching also fills the short nose on the far side of Riverside.
    lines.push({ colour: 'yellow', form: 'solid', pts: [[197, .17], [245, .8], [286, 1.78], [290, 1.78]] });
    for (let m = 222; m < 290; m += 5.5) {
      const half = m < 245 ? .65 * (m - 197) / 48 : .65 + .93 * (m - 245) / 41;
      bars.push(['yellow', m - 1, -half, m + 1, half, .18]);
    }
    lines.push({ colour: 'white', form: 'dashed', pts: [[322, 1.78], [406, 1.78]] });
    lines.push({ colour: 'yellow', form: 'solid', pts: [[406, -1.65], [429, 1.78], [434, 1.78], [492, 1], [556, .15]] });
    for (const m of [323.5, 339.5, 355.5]) arrows.push([m, 0, 'w', 'left']);
    for (let m = 430; m < 548; m += 5.5) {
      const half = 1.63 * (558 - m) / 128;
      bars.push(['yellow', m - 1, half, m + 1, -half, .18]);
    }
  }
  if (run.passing) {
    const right: Point[] = run.sections.filter(([m]) => m >= 2970 && m <= 4920)
      .map(([m,,r,c]) => [m, -(r + c) / 2]);
    const left: Point[] = run.sections.filter(([m]) => m >= 4730 && m <= 4920)
      .map(([m,l,,c]) => [m, -(l + c) / 2]);
    lines.push({ colour: 'white', form: 'dashed', pts: right }, { colour: 'white', form: 'dashed', pts: left });
  }
  // This copy bounds the drawing only. The field interpolates the actual asymmetric widths.
  const halfWidth = Math.max(...edges.flatMap(([, l, r]) => [-l, r]));
  // Each road starts at station zero. Give RoadPaint a separate batch key per piece
  // so it never loads a distant stripe just because the station numbers match.
  const street = name + '/' + road.id;
  const path = { ...road, halfWidth, correction: 'width:' + street };
  const shapes = paintShapes([{ area: 'judique', name: street, start: road.pts[0], lines, arrows, bars }], [path], 'judique', low);
  return { shapes, profile };
}

// Highway 105 is a paved road in the land file. The two short bridge roads
// and the additional crossing carried by 34 all have white edges and a double centre.
function deckPaint(lines: Road[], verges: Verge[]) {
  if (verges.length !== runs.length) return;
  const ids = [35, 37, 33, 36, 34];
  const indices = ids.map(id => lines.findIndex(r => r.id === id));
  for (const [j, index] of indices.entries()) {
    const r = lines[index];
    if (!r || r.kind !== 2 || r.name !== name || r.halfWidth !== 3 || r.pts.length < 2
        || r.bridge !== (j % 2 === 1) || r.pavement || r.deckSection || r.bridgeEdge) return;
    if (!r.bridge && !verges.some(v => v.road.pts === r.pts && v.road.id === r.id)) return;
    if (j && distance(r.pts[0], lines[indices[j - 1]].pts.at(-1)!) > .1) return;
  }
  for (const index of indices) lines[index] = { ...lines[index], bridgeEdge: 2.4 };
}

// The two sides stop at different drives and bridge ends. Leave the junctions
// to the same access and ground checks as the rest of the game's rails.
const rails: Record<number, [number, number, number][]> = {
  35: [[216, 326, 1], [350, 444, 1], [377, 444, -1]],
  33: [[0, 67, -1], [0, 56, 1], [1404, 1534, -1], [2646, 2713, -1], [2649, 2713, 1]],
  34: [[0, 42, -1], [0, 30, 1], [322, 408, -1], [4004, 4176, -1]],
};

function roadsideRails(lines: Road[], verges: Verge[]) {
  for (const [i, road] of lines.entries()) {
    const wanted = rails[road.id];
    if (!wanted || road.railEdges || road.railOffset || road.guardrailRuns?.length) continue;
    const runs = verges.filter(v => v.road.id === road.id && v.road.pts === road.pts);
    if (runs.length !== (road.id === 34 ? 2 : 1)) continue;
    const reach = Math.max(...runs.flatMap(v => v.profile.edges.map(([,l,r]) => Math.max(-l,r))));
    // The climb and the turn lane have asymmetric pavement. Follow the actual
    // shoulder, including between the measured widths, when planning a post.
    const edge = (m: number, side: number) => {
      for (const { profile } of runs) {
        if (m < profile.edges[0][0] || m > profile.edges.at(-1)![0]) continue;
        return edgesAt(profile, m)[side < 0 ? 0 : 1];
      }
      return side * road.halfWidth;
    };
    lines[i] = { ...road, railEdges: { reach, at: edge },
      guardrailRuns: wanted.map(([start, end, side]) => ({ start, end, side, posts: 'metal' })) };
  }
}

// The line runs on the east side through Glendale. It crosses the road before the long climb.
// Stations and offsets follow the road. Preserve the pole numbers used by the building leads.
type PoleChange = [source: number, station?: number, right?: number];
interface Wires {
  id: number;
  first: number;
  supports: PoleChange[];
  extra: Record<number, number>;
  lights: number[];
}
const wires: Wires[] = [
  // Keep the last span behind the metal barrier before the west bridge.
  { id: 35, first: 6, supports: [[410, 410, -8.5], [432.36, 432.36, -8.5]], extra: {}, lights: [] },
  {
    id: 33, first: 2, supports: [
      [150, 150, -6.2], [215, 223, 14], [294.19, 292, 13], [318.19, 323.9, 13.5], [345], [410],
      [475], [540], [605], [670], [735], [800],
      [865], [930], [995], [1060], [1125], [1190],
      [1255], [1320], [1385], [1450], [1515], [1580, 1570, 13.6],
      [1645], [1710], [1775], [1840], [1905], [1970],
      [2035], [2100], [2165], [2230], [2295], [2360],
      [2425], [2490], [2555], [2620], [2701.15, 2694, 12.9],
    ],
    extra: { 2: 1.4, 3: 1.4, 4: 0.8, 5: 0.8, 8: 1.3, 9: 1.3, 12: 1.4, 13: 1.4, 17: 1.8, 18: 1.8, 34: 1.2, 35: 1.2 }, lights: [4],
  }, {
    id: 34, first: 0, supports: [
      [11.98, 12, -6.2], [85, 78, 12.7], [150, 145, 13.9], [215, 210.9, 14.4], [280, 277.9, 14.5], [345, 344.1, 15.4],
      [415.15, 405, 14.7], [439.15, 446, 14.1], [475, 497, 15], [540, 548, 14.3], [605, 608, 13.5], [670, 663, 13.5],
      [735, 732, 13.7], [800, 805, 14.1], [865, 876.9, 14.8], [930, 926.7, 15.4], [995, 974.5, 14.8], [1060, 1032.5, 16.9],
      [1125, 1092, 15.6], [1190, 1139, 14.9], [1218.1, 1207.5, 13.9], [1242.1, 1248, 13.5], [1320, 1317, 13.4], [1385, 1384, 12.7],
      [1450, 1448, 13], [1515, 1512, 13.1], [1580, 1570, 12.9], [1645, 1644, 13.6], [1710, 1710, 13.5], [1775, 1775, 13.4],
      [1840], [1905], [1970], [2035, 2042, 12.9], [2100, 2106, 13.4], [2165, 2165, 13.8],
      [2230, 2233, 13.7], [2295, 2295, 13.4], [2360, 2360, 13.2], [2425], [2490], [2555],
      [2620], [2685], [2750], [2815, 2818, 12.8], [2880, 2880, -6.2],
    ],
    extra: { 0: 1.6, 1: 1.6, 2: 0.9, 3: 0.9, 33: 2.2, 34: 2.2, 37: 1.9, 38: 1.9, 45: 0.85, 46: 0.85 }, lights: [15, 16, 17, 18, 19],
  }, {
    // A gap of over eighty metres broke this span before the mountain junction.
    id: 34, first: 56, supports: [[3530, 3535, -9.25]], extra: {}, lights: [],
  }, {
    id: 34, first: 63, supports: [
      [3920, 3920, -11.8], [3985, 3984.9, -11.7], [4050, 4050, -12.1], [4115, 4115, -12.4], [4180, 4180, -12.1],
    ],
    extra: {}, lights: [],
  },
];

function positionLine(poles: Fixture[], verges: Verge[]) {
  const result = poles.slice();
  for (const { id, first, supports, extra, lights } of wires) {
    const road = verges.find(v => v.road.id === id)?.road;
    if (!road) continue;
    const run = new Map<number, number>();
    for (const [i, p] of poles.entries()) {
      if (p.road === id && p.n !== undefined) run.set(p.n, run.has(p.n) ? -1 : i);
    }
    // A changed land survey wins. Never move only half a line at a junction.
    const matches = supports.every(([s], j) => {
      const point = railPoint(road, s, id === 34 && first + j === 6 ? -6.2 : 6.2);
      const p = poles[run.get(first + j) ?? -1];
      return p && Math.hypot(p.x - point.x, p.y - point.z) < .14;
    });
    if (!matches) continue;
    for (const [j, [s, m = s, right = 12.6]] of supports.entries()) {
      const n = first + j, i = run.get(n)!, p = poles[i];
      // railPoint uses a southward z axis. These points are still in the map grid.
      const q = railPoint(road, m, -right);
      const light = lights.includes(n);
      const heading = Math.atan2(Math.sin(q.heading), -Math.cos(q.heading)) * 180 / Math.PI;
      result[i] = { ...p, x: q.x, y: q.z,
        ...(extra[n] && { extension: extra[n] }),
        ...(light && { light, heading: heading - 90, wireHeading: heading }) };
    }
  }
  return result;
}

// Clear the new lane without changing a mailbox group, the ordered delivery list or a pole's service key.
function clearVerge<T extends Fixture>(p: T, verges: Verge[], pole: boolean): T {
  for (const { road, stations, profile } of verges) {
    if (pole && p.road !== road.id) continue;
    const runs = profile.edges, lo = runs[0][0], hi = runs.at(-1)![0];
    for (let i = 1; i < road.pts.length; i++) {
      const [e, n] = road.pts[i-1];
      if (stations[i] < lo || stations[i-1] > hi || Math.abs(e - p.x) > 14 || Math.abs(n - p.y) > 14) continue;
      const length = stations[i] - stations[i-1];
      const dx = (road.pts[i][0] - e) / length, dy = (road.pts[i][1] - n) / length;
      const t = (p.x - e) * dx + (p.y - n) * dy;
      if (t < -.12 || t > length + .12) continue;
      const d = (p.x - e) * dy - (p.y - n) * dx;
      if (Math.abs(Math.abs(d) - (pole ? 6.2 : 5.2)) > .08) continue;
      const [left, right] = edgesAt(profile, stations[i-1] + t);
      const clearance = pole ? 1.65 : 1;
      const move = d < 0 ? Math.min(0, left - clearance - d) : Math.max(0, right + clearance - d);
      return Math.abs(move) < .02 ? p : { ...p, x: p.x + dy * move, y: p.y - dx * move };
    }
  }
  return p;
}

// The highway shoulders touch several unpaved tracks. Leave enough of
// the old field to read a track at every point up to the pavement, even
// when the four corners of a ground sample are two metres apart.
class HighwayField extends StreetField {
  override surface(x: number, z: number, ground?: number, level?: number) {
    const sample = super.surface(x,z,ground,level);
    if (sample && level !== undefined) sample.trackShoulder = level === 8 ? .72 : 1.42;
    return sample;
  }
}

export function judiqueHighway(roads: readonly Road[], village: readonly [number, number], low: boolean) {
  const field = new HighwayField(village), paint: PaintShape[] = [], verges: Verge[] = [];
  for (const run of runs) {
    const [a, b, length] = anchors[run.road];
    const road = roads.find(r => r.id === run.road);
    if (!road || road.name !== name || road.kind !== 2 || road.bridge || road.pavement || road.correction || road.taper
      || road.throughLanes || road.sideJunctions || road.turnLanes || road.tourRoute !== undefined
      || road.halfWidth !== 3 || road.pts.length < 2
      || distance(road.pts[0], a) > .1 || distance(road.pts.at(-1)!, b) > .1) continue;
    const stations = [0];
    for (let i = 1; i < road.pts.length; i++) stations.push(stations[i-1] + distance(road.pts[i-1], road.pts[i]));
    if (Math.abs(stations.at(-1)! - length) > .2 || stations.some((m, i) => !Number.isFinite(m) || i && m === stations[i-1])) continue;
    const { profile, shapes } = layout(run, road, low);
    if (!shapes.length) continue;
    field.add(road.pts, stations, profile, 1);
    verges.push({ road, stations, profile, run });
    for (const shape of shapes) paint.push(shape);
  }
  if (!paint.length) return null;
  const entrance = verges.some(v => v.run.passing)
    ? mountainEntrance(roads.find(r => r.id === 95), village, field) : undefined;
  const riverside = verges.some(v => v.run.turn)
    ? riversideEntrance(roads.find(r => r.id === 102), village, field, low) : undefined;
  if (riverside) paint.push(...riverside.shapes);
  return {
    field, paint, entrance: entrance?.site, riverside: riverside?.site,
    excludesTree(e: number, n: number) {
      return field.excludesTree(e, n) || entrance?.side.excludesTree(e, n) || riverside?.side.excludesTree(e, n);
    },
    // The tour normally follows a two-lane road. Keep it in the outside
    // lane through the extra lanes, except when turning into Riverside.
    applyToRoads(lines: Road[]) {
      deckPaint(lines, verges);
      roadsideRails(lines, verges);
      for (const { road, run, profile } of verges) {
        if (!run.passing && !run.turn) continue;
        const i = lines.findIndex(r => r.id === road.id && r.pts === road.pts);
        if (i < 0) continue;
        const throughLanes = profile.edges.map(([m, l, r], index) => {
          const inset = index === 0 || index === profile.edges.length - 1 ? 1.56 : 2.42;
          return [m, r - inset, -l - inset] as const;
        });
        lines[i] = { ...lines[i], throughLanes };
        if (run.turn) lines[i].sideJunctions = [{
          station: 306.2, roads: ['Riverside Road'],
          approach: [[305, 3.62, 0], [341, 3.62, 0], [405, 3.62, 3.62]],
        }];
      }
    },
    roadside<T extends {poles?: Fixture[]; mailboxes?: Fixture[]}>(data: T): T {
      const poles = data.poles && positionLine(data.poles, verges);
      if (riverside && poles) {
        // Keep the transformer and its wire number, outside the stop bar.
        const i = poles.findIndex(p => p.road === 102 && p.n === 0);
        const p = poles[i];
        if (p && Math.hypot(p.x - 630370.656, p.y - 5071304.508) < .1) {
          const q = railPoint(riverside.road, 15.35, 10.15);
          poles[i] = { ...p, x: q.x, y: q.z };
        }
      }
      return { ...data, poles:poles?.map(p => clearVerge(p, verges, true)),
        mailboxes:data.mailboxes?.map(p => clearVerge(p, verges, false)) };
    },
  };
}
