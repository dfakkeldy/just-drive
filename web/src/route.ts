import type { Props } from './props';
import type { Road, RoadHit, Roads } from './roads';

// Road names, not prop indices, define this carrier's territory and driving order.
export const ROUTE_ROADS = [
  'Highway 19', 'Southwest Ridge Road', 'MacKillop Road', 'MacLeods Road',
  'Rankinville Road', 'Beaton Road', 'Sergeant Lane', 'Murray Hill Road', 'Mull River Road',
  'Whycocomagh Port Hood Road', 'Upper Glencoe Road', 'Glencoe Road', 'Old Mull River Road',
  'Highway 252', 'Smithville Road', 'Blackstone Road', 'Murphys Hill Road', 'Highway 19',
  'Glenora Falls Road', 'Mabou Harbour Road', 'Northeast Mabou Road', 'MacDonald Glen Road',
  'Mabou Mines Road', 'Mabou Mines Branch', 'Mountain Road', 'Maple Street', 'Birch Street', 'Meadow Road',
] as const;
// Contiguous cuts, counted against baked props by tools/route-check.mjs.
export const RUNS = [
  { name: 'Highway 19 southwest', short: 'HWY 19 SOUTHWEST', end: 1 },
  { name: 'Southwest Ridge', short: 'SOUTHWEST RIDGE', end: 4 },
  { name: 'Rankinville and Mull River', short: 'RANKINVILLE / MULL RIVER', end: 13 },
  { name: 'Highway 252', short: 'HIGHWAY 252', end: 14 },
  { name: 'Smithville', short: 'SMITHVILLE', end: 17 },
  { name: 'Highway 19 and Glenora', short: 'HWY 19 / GLENORA', end: 19 },
  { name: 'Mabou Harbour', short: 'MABOU HARBOUR', end: 20 },
  { name: 'Northeast, Mines and village', short: 'NORTHEAST / MINES / VILLAGE', end: 28 },
] as const;

// Judique mail route: all 32 named public roads with baked mailboxes in data/baked/areas/judique/props.json.
// Highway 19 splits geometrically at Judique village and Walkers Cove Road; MacEachern Road splits north/south of village.
export const JUDIQUE_ROUTE_ROADS = [
  'Highway 19', 'Shore Road', 'Moose Lane',
  'Hillsdale Road', 'Gussieville Road', 'MacEachern Road', 'Rear Intervale Road',
  'Highway 19', 'MacLellan Road', 'Graham Road', 'Baxters Cove Road', 'Walkers Cove Road',
  'Campbell Road', 'John D MacDonald Road', 'Centennial Road', 'Chisholm-MacLean Road',
  'Old Chisholm Mill Road', 'General Line Road', 'James MacDonald Road', 'Shannarra Road', 'Studebaker Lane',
  'Highway 19',
  'River Denys Road', 'Glendale Mountain Road', 'MacEachern Road', 'MacInnis Road',
  'Cameron Mountain Road', 'River Denys Mountain Road',
  'Highway 105', 'Old Trunk 5', 'Maple Brook Road', 'Mason Road', 'Riverside Road', 'Moidart Road', 'Dans Lane',
] as const;
export const JUDIQUE_RUNS = [
  { name: 'Highway 19 north and Shore Road', short: 'HWY 19 NORTH / SHORE RD', end: 3 },
  { name: 'Hillsdale and Gussieville', short: 'HILLSDALE / GUSSIEVILLE', end: 7 },
  { name: 'Judique South and Coves', short: 'JUDIQUE SOUTH / COVES', end: 12 },
  { name: 'Centennial and Chisholm-MacLean', short: 'CENTENNIAL / CHISHOLM-MACLEAN', end: 21 },
  { name: 'Long Point and Creignish', short: 'LONG POINT / CREIGNISH', end: 22 },
  { name: 'River Denys and Glendale Mountain', short: 'RIVER DENYS / GLENDALE MTN', end: 28 },
  { name: 'Highway 105 and Glendale', short: 'HWY 105 / GLENDALE', end: 35 },
] as const;
interface Point { x: number; z: number }
interface Piece { road: Road; reverse: boolean; offset: number; cum: number[]; length: number }
interface Line { pieces: Piece[]; length: number; start: Point; end: Point }
export interface RouteStop { index: number; section: number; along: number; hit: RoadHit }
export interface Run { name: string; short: string; rural: number[]; sites: number[]; stops: RouteStop[]; start: { x: number; z: number; heading: number } | null; seedRural?: number[] }
const point = (p: [number, number]): Point => ({ x: p[0], z: p[1] });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const first = (p: Piece) => point(p.road.pts[p.reverse ? p.road.pts.length - 1 : 0]);
const last = (p: Piece) => point(p.road.pts[p.reverse ? 0 : p.road.pts.length - 1]);
const isPublicRoad = (road: Road) => road.kind >= 1 && road.kind <= 3;
const MOUTH_RADIUS = 6;
const JUNCTION_TOLERANCE = 1;
const EXTRA_ROUTE_DISTANCE = 2;

/** A rural box at a side lane's mouth can be served from the route road. */
function laneMouthHit(roads: Roads, lines: ReadonlyMap<string, Line>, box: Point, side: RoadHit): RoadHit | null {
  if (side.road.bridge) return null;
  const ends = [side.road.pts[0], side.road.pts[side.road.pts.length - 1]];
  // Keep the route road within reach and close enough to be a plausible approach.
  const reach = Math.min(MOUTH_RADIUS, side.dist + EXTRA_ROUTE_DISTANCE);
  let best: RoadHit | null = null;
  for (const end of ends) {
    if (distance(box, point(end)) > MOUTH_RADIUS) continue;
    const junction = roads.nearest(end[0], end[1], JUNCTION_TOLERANCE,
      (r) => isPublicRoad(r) && !r.bridge && r.name !== null && lines.has(r.name));
    if (!junction) continue;
    const hit = roads.nearest(box.x, box.z, reach, (r) => isPublicRoad(r) && r.name === junction.road.name);
    if (hit && (!best || hit.dist < best.dist)) best = hit;
  }
  return best;
}

/** Join the baked pieces (including bridges) before measuring distance along a named road. */
function line(roads: Road[]): Line | null {
  const waiting: Piece[] = roads.map((road) => {
    const cum = [0];
    for (let i = 1; i < road.pts.length; i++) cum.push(cum[i - 1] + distance(point(road.pts[i - 1]), point(road.pts[i])));
    return { road, reverse: false, offset: 0, cum, length: cum[cum.length - 1] };
  });
  const seed = waiting.shift(); if (!seed) return null;
  const pieces = [seed];
  while (waiting.length) {
    let best = { i: 0, prepend: false, reverse: false, distance: Infinity };
    for (let i = 0; i < waiting.length; i++) for (const prepend of [false, true]) for (const reverse of [false, true]) {
      const p = { ...waiting[i], reverse };
      const d = prepend ? distance(last(p), first(pieces[0])) : distance(last(pieces[pieces.length - 1]), first(p));
      if (d < best.distance) best = { i, prepend, reverse, distance: d };
    }
    const p = waiting.splice(best.i, 1)[0]; p.reverse = best.reverse;
    if (best.prepend) pieces.unshift(p); else pieces.push(p);
  }
  let length = 0;
  for (const p of pieces) { p.offset = length; length += p.length; }
  return { pieces, length, start: first(pieces[0]), end: last(pieces[pieces.length - 1]) };
}
function along(line: Line, hit: RoadHit): number {
  const p = line.pieces.find((p) => p.road.id === hit.road.id)!;
  const s = p.cum[hit.seg] + (p.cum[hit.seg + 1] - p.cum[hit.seg]) * hit.t;
  return p.offset + (p.reverse ? p.length - s : s);
}
function at(line: Line, s: number): Point {
  s = Math.max(0, Math.min(line.length, s));
  const p = line.pieces.find((p) => s <= p.offset + p.length) ?? line.pieces[line.pieces.length - 1];
  const local = p.reverse ? p.length - (s - p.offset) : s - p.offset;
  let i = 0; while (i < p.cum.length - 2 && p.cum[i + 1] < local) i++;
  const t = (local - p.cum[i]) / (p.cum[i + 1] - p.cum[i] || 1);
  const a = point(p.road.pts[i]), b = point(p.road.pts[i + 1]);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

export class Route {
  readonly runs: Run[];
  readonly members = new Map<number, RouteStop>();
  readonly rural: number[] = [];
  readonly downCandidates: number[] = [];
  /** Un-retired index lists preserved so removing a gone building's box never shifts daily draws for other houses. */
  readonly seedRural: number[] = [];
  readonly seedDownCandidates: number[] = [];
  readonly late: number;

  /** Set before the route is built: a box the car cannot reach (outside the map's wall) is not on the route. */
  static reachable: ((x: number, z: number) => boolean) | null = null;

  constructor(roads: Roads, props: (Pick<Props, 'mail' | 'sites'> & { readonly retiredMail?: ReadonlySet<number>; readonly rawGroupedMail?: ReadonlySet<number> }) | null, enabled = true, areaId = 'mabou') {
    const isJudique = areaId === 'judique';
    const routeRoads: readonly string[] = isJudique ? JUDIQUE_ROUTE_ROADS : ROUTE_ROADS;
    const runDefs: readonly { readonly name: string; readonly short: string; readonly end: number }[] = isJudique ? JUDIQUE_RUNS : RUNS;
    this.runs = enabled ? runDefs.map((r) => ({ ...r, rural: [], sites: [], stops: [], start: null }))
      : [{ name: 'Local roads', short: 'LOCAL ROADS', rural: [], sites: [], stops: [], start: null }];
    if (!enabled) { this.late = -1; return; }
    const lines = new Map<string, Line>();
    for (const name of new Set(routeRoads)) {
      const l = line(roads.roads.filter((r) => r.name === name && isPublicRoad(r)));
      if (l) lines.set(name, l);
    }
    const pieceMidZ = (r: Road) => {
      const a = r.pts[0]?.[1] ?? 0, b = r.pts[r.pts.length - 1]?.[1] ?? 0;
      return (a + b) / 2;
    };
    const macNorth = isJudique ? line(roads.roads.filter((r) => r.name === 'MacEachern Road' && isPublicRoad(r) && pieceMidZ(r) < 0)) : null;
    const macSouth = isJudique ? line(roads.roads.filter((r) => r.name === 'MacEachern Road' && isPublicRoad(r) && pieceMidZ(r) >= 0)) : null;
    const sectionLine = (section: number, name: string): Line | null => {
      if (isJudique && name === 'MacEachern Road') return section === 5 ? macNorth : macSouth;
      return lines.get(name) ?? null;
    };
    const highway = lines.get('Highway 19');
    const centre = roads.nearest(0, 0, 1000, (r) => r.name === 'Highway 19' && isPublicRoad(r));
    const village = highway && centre ? along(highway, centre) : 0;
    // Mabou Highway 19 runs southwest to northeast (easting increases); Judique Highway 19 runs north to south (z increases).
    const highwayForward = !highway || (isJudique ? highway.start.z < highway.end.z : highway.start.x < highway.end.x);
    let walkersSplit = village;
    if (isJudique && highway) {
      let bestDist = Infinity;
      for (const r of roads.roads) {
        if (r.name !== 'Walkers Cove Road' || !isPublicRoad(r) || !r.pts.length) continue;
        for (const end of [r.pts[0], r.pts[r.pts.length - 1]]) {
          const hit = roads.nearest(end[0], end[1], 100, (h) => h.name === 'Highway 19' && isPublicRoad(h));
          if (hit && hit.dist < bestDist) { bestDist = hit.dist; walkersSplit = along(highway, hit); }
        }
      }
      if (!Number.isFinite(bestDist)) walkersSplit = (village + (highwayForward ? highway.length : 0)) / 2;
    }
    const directions: boolean[] = [];
    let previous: Point | null = null;
    routeRoads.forEach((name, section) => {
      const l = sectionLine(section, name); if (!l) { directions.push(true); return; }
      const forward = name === 'Highway 19'
        ? (isJudique && section === 0 ? !highwayForward : highwayForward)
        : !previous || distance(previous, l.start) <= distance(previous, l.end);
      directions.push(forward);
      previous = !isJudique && section === 0 ? at(l, village)
        : isJudique && section === 7 ? at(l, walkersSplit)
          : forward ? l.end : l.start;
    });
    if (props) {
      const retired = props.retiredMail;
      const targets = [...props.mail, ...props.sites];
      targets.forEach((p, index) => {
        // Start with the closest public road. Only rural boxes get the lane-mouth rule.
        const nearest = roads.nearest(p.x, p.z, 256, isPublicRoad);
        if (!nearest) return;
        const isRoute = nearest.road.name !== null && lines.has(nearest.road.name);
        const hit = isRoute || index >= props.mail.length ? nearest : laneMouthHit(roads, lines, p, nearest);
        if (!hit?.road.name) return;
        if (Route.reachable && !(Route.reachable(p.x, p.z) && Route.reachable(hit.x, hit.z))) return;
        let section: number;
        if (isJudique && hit.road.name === 'Highway 19') {
          if (!highway) return;
          const sHwy = along(highway, hit);
          const southOfVillage = highwayForward ? sHwy > village : sHwy < village;
          const southOfWalkers = highwayForward ? sHwy > walkersSplit : sHwy < walkersSplit;
          section = !southOfVillage ? 0 : !southOfWalkers ? 7 : 21;
        } else if (isJudique && hit.road.name === 'MacEachern Road') {
          section = pieceMidZ(hit.road) < 0 ? 5 : 24;
        } else if (hit.road.name === 'Highway 19') {
          if (!highway) return;
          const sHwy = along(highway, hit);
          section = (highwayForward ? sHwy < village : sHwy > village) ? 0 : 17;
        } else {
          section = routeRoads.findIndex((name) => name === hit.road.name);
        }
        const l = sectionLine(section, hit.road.name); if (!l) return;
        const s = along(l, hit);
        const stop = { index, section, along: directions[section] ? s : l.length - s, hit };
        const run = this.runs[runDefs.findIndex((r) => section < r.end)];
        const isRural = index < props.mail.length;
        if (isRural) {
          this.seedRural.push(index);
          (run.seedRural ??= []).push(index);
          if (retired?.has(index)) return;
        }
        this.members.set(index, stop);
        run.stops.push(stop);
        (isRural ? run.rural : run.sites).push(index);
        if (isRural) this.rural.push(index);
      });
      const frames = new Map<object, number>();
      for (let i = 0; i < props.mail.length; i++) {
        if (retired?.has(i)) continue;
        frames.set(props.mail[i].motion, (frames.get(props.mail[i].motion) ?? 0) + 1);
      }
      this.downCandidates.push(...this.rural.filter((i) => frames.get(props.mail[i].motion) === 1));
      if (props.rawGroupedMail) {
        this.seedDownCandidates.push(...this.seedRural.filter((i) => !props.rawGroupedMail!.has(i)));
      } else {
        const rawFrames = new Map<object, number>();
        for (const p of props.mail) rawFrames.set(p.motion, (rawFrames.get(p.motion) ?? 0) + 1);
        this.seedDownCandidates.push(...this.seedRural.filter((i) => rawFrames.get(props.mail[i].motion) === 1));
      }
    }
    for (const run of this.runs) {
      run.stops.sort((a, b) => a.section - b.section || a.along - b.along || a.index - b.index);
      const stop = run.stops[0];
      if (!stop) continue;
      const l = sectionLine(stop.section, stop.hit.road.name!)!;
      const s = along(l, stop.hit), direction = directions[stop.section] ? 1 : -1;
      // Clamp the approach at a baked road edge rather than spawning off the network.
      const before = Math.max(0, Math.min(l.length, s - direction * 30));
      const p = at(l, before), ahead = at(l, before + direction * 2);
      run.start = { ...p, heading: Math.atan2(ahead.x - p.x, -(ahead.z - p.z)) };
    }
    const lastRun = this.runs[this.runs.length - 1];
    const lateRoad = isJudique ? 'Dans Lane' : 'Birch Street';
    this.late = lastRun.rural.find((i) => this.members.get(i)?.hit.road.name === lateRoad) ?? lastRun.rural[0] ?? -1;
  }

  forDay(day: number, forced = 0): Run { return this.runs[forced > 0 ? forced - 1 : (day - 1) % this.runs.length]; }
}
