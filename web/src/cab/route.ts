/**
 * Where the self-driving cab can go: the road graph, the curb by a destination, and the route between two points.
 * No DOM and no three.js, so a Node check can test every rule.
 *
 * The graph is the tour's (tour-rules.ts), so the cab knows the same surveyed lanes and turn pockets. The tour only needs
 * a loop. A trip to a chosen stop needs every street, so the road list is repaired first (`cabRoads`), and a dead end is
 * a place to turn round instead of a place to avoid.
 */
import { buildTourGraph, projectOnEdge, sampleEdge, FORWARD_TURN_COS, type EdgeProjection, type TourEdge, type TourGraph, type TourRoad } from '../tour-rules';
import { cruiseSpeed, limitAt, speedProfiles, travelTime, type SpeedProfile, type SpeedSources } from '../speed-profile';
import { accessRoad, atWalls, carriageways, completeApproaches, directed, entranceLane, onApproach, serves } from './approaches';
import { cabLanes } from './lanes';
import { railwayRoad } from '../railway-road';
import type { Civic } from '../civics';
import type { Bounds } from '../playable-bounds';
import type { ThroughLanes } from '../through-lanes';

type Pt = readonly [number, number];
export type CabRoad = TourRoad & { readonly taper?: readonly number[]; readonly joinedIds?: readonly number[]; readonly railway?: string | boolean; readonly tags?: { railway?: string | boolean } };

/** These carriageways need a known direction. */
const ONE_WAY = /\b(NB|SB|EB|WB)\b|Ramp|Rotary/;
/** A piece shorter than this joins its neighbour. The graph drops pieces under 12 m: short bridges and road tapers. */
const SHORT = 24;
/** Two road ends this close are one point. */
const TOUCH = 1.5;
/** A crossing this close to a road's end already makes a junction in the graph. */
const END_NEAR = 14;

const gap = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const length = (pts: readonly Pt[]) => { let sum = 0; for (let i = 1; i < pts.length; i++) sum += gap(pts[i - 1], pts[i]); return sum; };
const shift = (lanes: ThroughLanes | undefined, by: number): ThroughLanes | undefined => lanes?.map(([m, f, r]) => [m + by, f, r] as const);
/** The same road with its stations moved: its first point is now `by` metres further along. */
function moved(road: CabRoad, pts: readonly Pt[], by: number): CabRoad {
  return { ...road, pts, parallelLanes: shift(road.parallelLanes, by), throughLanes: shift(road.throughLanes, by), turnLanes: shift(road.turnLanes, by),
    sideJunctions: road.sideJunctions?.map(j => ({ ...j, station: j.station + by, approach: shift(j.approach, by) })) };
}

/** Public roads a cab may use, with the short pieces joined and the crossroads cut, so the graph links every street. */
export function cabRoads(roads: readonly CabRoad[], deck: (x: number, z: number) => boolean = () => false): CabRoad[] {
  const open = roads.filter(completeApproaches(roads)).flatMap(accessRoad).flatMap(carriageways).map(directed).filter(r =>
    r.startDirection !== 0 && r.tourRoute !== false && r.pts.length > 1
    && (r.kind === 4 || r.kind >= 1 && r.kind <= 3 && r.halfWidth >= 2.2)
    && !railwayRoad(r) && (r.startDirection || !ONE_WAY.test(r.name ?? '')))
    // A route of its own (two decks) keeps its own line.
    .map(r => r.tourRoute ? { ...r, ...r.tourRoute, startDirection: r.tourRoute.throughLanes ? undefined : r.startDirection, tourRoute: undefined } as CabRoad : r).map(cabLanes);
  return cutCrossings(joinShort(open), deck);
}

function joinShort(roads: readonly CabRoad[]): CabRoad[] {
  const list: (CabRoad | null)[] = [...roads];
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s || length(s.pts) >= SHORT) continue;
      // The same road first, then the straightest other piece that ends here.
      let best = -1, score = -Infinity, atStart = false, flip = false;
      for (let j = 0; j < list.length; j++) {
        const r = list[j];
        if (!r || i === j || r.startDirection || s.startDirection || (r.kind === 4 || s.kind === 4) && r.name !== s.name) continue;
        for (const start of [true, false]) for (const first of [true, false]) {
          const end = start ? r.pts[0] : r.pts[r.pts.length - 1], mine = first ? s.pts[0] : s.pts[s.pts.length - 1];
          if (gap(end, mine) > TOUCH) continue;
          const inner = start ? r.pts[1] : r.pts[r.pts.length - 2], outer = first ? s.pts[1] : s.pts[s.pts.length - 2];
          const ax = end[0] - inner[0], az = end[1] - inner[1], bx = outer[0] - mine[0], bz = outer[1] - mine[1];
          const cos = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1);
          const value = cos + (r.name === s.name ? 2 : 0);
          if (cos > .5 && value > score) { score = value; best = j; atStart = start; flip = first === start; }
        }
      }
      if (best < 0) continue;
      const r = list[best]!, add = flip ? [...s.pts].reverse() : s.pts;
      list[best] = atStart ? moved(r, [...add.slice(0, -1), ...r.pts], length(add)) : { ...r, pts: [...r.pts, ...add.slice(1)] };
      if (s.name && r.name === s.name) list[best] = { ...list[best]!, joinedIds: [...(r.joinedIds ?? []), s.id, ...(s.joinedIds ?? [])] };
      list[i] = null; changed = true;
    }
  }
  return list.filter((r): r is CabRoad => !!r);
}

/** Two roads that cross away from their ends, both on the ground: cut one, so the graph makes a junction there. */
function cutCrossings(roads: readonly CabRoad[], deck: (x: number, z: number) => boolean): CabRoad[] {
  const CELL = 64, cells = new Map<string, [number, number][]>(), cuts = new Map<number, number[]>(), done = new Set<string>();
  roads.forEach((r, ri) => {
    for (let s = 0; s + 1 < r.pts.length; s++) {
      const [ax, az] = r.pts[s], [bx, bz] = r.pts[s + 1];
      for (let cx = Math.floor(Math.min(ax, bx) / CELL); cx <= Math.floor(Math.max(ax, bx) / CELL); cx++)
        for (let cz = Math.floor(Math.min(az, bz) / CELL); cz <= Math.floor(Math.max(az, bz) / CELL); cz++) {
          const key = cx + ',' + cz, row = cells.get(key);
          if (row) row.push([ri, s]); else cells.set(key, [[ri, s]]);
        }
    }
  });
  const station = roads.map(r => { const m = [0]; for (let i = 1; i < r.pts.length; i++) m.push(m[i - 1] + gap(r.pts[i - 1], r.pts[i])); return m; });
  for (const row of cells.values()) for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length; j++) {
    const [ra, sa] = row[i], [rb, sb] = row[j], A = roads[ra], B = roads[rb];
    // A deck crosses over: no junction. A road that the map carries over another has a bridge piece there.
    if (ra === rb || A.bridge || B.bridge) continue;
    const a = A.pts[sa], b = A.pts[sa + 1], c = B.pts[sb], d = B.pts[sb + 1];
    const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) continue;
    const ma = station[ra][sa] + t * gap(a, b), mb = station[rb][sb] + u * gap(c, d);
    const clear = (r: number, m: number) => m > END_NEAR && m < station[r][station[r].length - 1] - END_NEAR;
    if (!clear(ra, ma) || !clear(rb, mb)) continue;
    if (deck(a[0] + rx * t, a[1] + rz * t)) continue;
    const key = Math.min(ra, rb) + ',' + Math.max(ra, rb) + ',' + Math.round(ra < rb ? ma : mb);
    if (done.has(key)) continue;
    done.add(key);
    // Cut the road that has no surveyed lanes: a cut there moves no stations.
    const cut = A.throughLanes && !B.throughLanes ? rb : ra, at = cut === ra ? ma : mb, list = cuts.get(cut) ?? [];
    if (!list.some(m => Math.abs(m - at) < END_NEAR)) { list.push(at); cuts.set(cut, list); }
  }
  return roads.flatMap((r, ri) => {
    const at = cuts.get(ri);
    if (!at) return [r];
    const marks = [0, ...at.sort((p, q) => p - q), station[ri][station[ri].length - 1]], out: CabRoad[] = [];
    for (let k = 1; k < marks.length; k++) {
      const [from, to] = [marks[k - 1], marks[k]], point = (m: number): Pt => {
        const c = station[ri];
        let i = 1; while (i < c.length - 1 && c[i] < m) i++;
        const f = (m - c[i - 1]) / (c[i] - c[i - 1] || 1), p = r.pts[i - 1], q = r.pts[i];
        return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
      };
      const pts = [point(from), ...r.pts.filter((_, i) => station[ri][i] > from + .5 && station[ri][i] < to - .5), point(to)];
      out.push(moved(r, pts, -from));
    }
    return out;
  });
}

/** A turn from one edge to the next. `round` is a turn round, back along the same street. */
interface Link { readonly to: number; readonly cost: number; readonly round: boolean }
export interface CabNetwork {
  readonly joinedIds?: ReadonlyMap<number, number>;
  readonly graph: TourGraph;
  readonly links: readonly (readonly Link[])[];
  readonly profiles: readonly SpeedProfile[];
  /** Metres to the first post beyond a junction. Keep the approach limit up to the post. */
  readonly entryAt?: ReadonlyMap<number, number>;
}

export function approachSpeed(net: CabNetwork, previous: number, edge: number, s: number, from?: number): number {
  if (previous >= 0 && s < (net.entryAt?.get(edge) ?? 0)) {
    const before = net.graph.edges[previous];
    const turn = from === undefined ? roundStation(before) : before.length - from;
    return limitAt(net.profiles[previous], before.twin === edge ? turn : before.length).kmh;
  }
  return limitAt(net.profiles[edge], s).kmh;
}

/** Seconds that a turn round takes at a dead end, and on a street where there is no dead end. */
export const ROUND_TIME = 22, START_ROUND_TIME = 30, HIGHWAY_ROUND_TIME = 150;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function cabNetwork(roads: readonly CabRoad[], bounds: Bounds | null = null, extension: Bounds | null = null,
  buildings: Parameters<typeof buildTourGraph>[1] = [], deck?: (x: number, z: number) => boolean, sources?: SpeedSources): CabNetwork {
  const open = cabRoads(roads, deck), joinedIds = new Map<number, number>();
  for (const r of open) for (const id of r.joinedIds ?? []) joinedIds.set(id, r.id);
  const graph = buildTourGraph(open.map(r => atWalls(r, bounds, extension)), buildings, bounds, extension, { boundsMargin: 0, directedRoads: true, onDeck: deck });
  const links = graph.edges.map(e => {
    if (e.wrongWay) return [];
    const end = e.pts[e.pts.length - 1], out: Link[] = [];
    for (const id of graph.nodes[e.to].outEdges) {
      const n = graph.edges[id];
      if (n.wrongWay || id === e.twin || gap(end, n.pts[0]) > e.halfWidth + n.halfWidth + 2.5) continue;
      const turn = wrap(n.startHeading - e.endHeading);
      if (Math.cos(turn) < FORWARD_TURN_COS) continue;
      // A left turn waits for the other lane. A right turn only slows down.
      out.push({ to: id, round: false, cost: turn < -.5 ? 6 : turn > .5 ? 3 : 0 });
    }
    if (graph.edges[e.twin].wrongWay || e.kind === 4) return out;
    // A destination-only approach does not take away the last
    // chance to turn on the wider road.
    if (out.every(l => graph.edges[l.to].kind === 4)) out.push({ to: e.twin, round: true, cost: ROUND_TIME });
    return out;
  });
  return { graph, links, joinedIds, profiles: speedProfiles(graph, sources) };
}

/** A place to stop at the right-hand side of a street. */
export interface Curb {
  readonly exit?: boolean;
  readonly edge: number; readonly s: number; readonly x: number; readonly z: number; readonly heading: number;
  /** Metres from the requested point to the middle of the stopped cab. */
  readonly distance: number;
  /** The requested point is on the cab's right, so nobody crosses the street. */
  readonly sameSide: boolean;
  readonly street: string | null;
}
export interface StopRequest {
  /** A through lane at the wall. Never a passenger stop. */
  readonly exit?: { readonly heading: number; readonly road: string };
  readonly street?: string;
  /** Both named roads must meet at this point. */
  readonly junction?: readonly [string, string];
  /** Centre line at the chosen pin, independent of map-specific edge IDs. */
  readonly frontage?: { x: number; z: number; street: string | null };
  /** A named site's mapped driveway mouth. Keep x and z at the site. */
  readonly entrance?: { x: number; z: number };
  /** The accepted curb in this copy of the map. */
  readonly accepted?: { x: number; z: number; heading: number };
  readonly civic?: Pick<Civic, 'access' | 'area' | 'roadId' | 'street' | 'x' | 'z' | 'east' | 'north'>;
  readonly x: number; readonly z: number;
  /** 'same': only a curb on the point's own side of the street. 'any' (the default) prefers it. */
  readonly side?: 'same' | 'any';
  /** The furthest that the curb may be from the point, metres. */
  readonly reach?: number;
}
export const CURB_REACH = 150;
const ENTRANCE_REACH = 18;
export function besideEntrance(want: StopRequest, x: number, z: number): boolean {
  return !want.entrance || Math.hypot(x - want.entrance.x, z - want.entrance.z) <= ENTRANCE_REACH;
}
/** Keep a stop this far from a junction or a dead end. */
const CORNER_CLEAR = 12;

/** The cab stops this far right of the centre line: by the edge of the road, but never left of its lane. */
export const curbOffset = (half: number, carHalf: number): number => Math.max(half - carHalf - .3, Math.min(half * .48, half - carHalf - .15));

/** The same on a street with surveyed lanes: its edges are not the same distance from the map line, so follow the lane. */
export function curbAt(e: TourEdge, s: number, carHalf: number): number {
  const lane = e.throughLane?.(s), curb = curbOffset(e.halfWidth, carHalf);
  // Keep the fitted stop if a second lane intervenes at any point
  // during the pull-in. Do not step sideways as the dashes end.
  const parallel = e.parallelLane?.(s) ?? e.parallelLane?.(Math.max(0, s - 28));
  return lane === undefined || e.curbAtEdge && parallel === undefined ? curb : lane + .25;
}

// The same road can be thousands of samples long. Skip it before projection
// when the point is well outside its box.
const boxes = new WeakMap<TourEdge, number[]>();
function nearby(e: TourEdge, x: number, z: number, reach: number) {
  let b = boxes.get(e);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [a, c] of e.pts) {
      b[0] = Math.min(b[0], a); b[1] = Math.min(b[1], c);
      b[2] = Math.max(b[2], a); b[3] = Math.max(b[3], c);
    }
    boxes.set(e, b);
  }
  return x >= b[0] - reach && x <= b[2] + reach && z >= b[1] - reach && z <= b[3] + reach;
}

// The driver may have to pass the nearest curb to finish a turnaround.
// Rebuild that same legal station when checking a preview or a transfer.
const afterRound = (e: TourEdge, net: CabNetwork) =>
  e.length - roundStation(net.graph.edges[e.twin]) + PULL_OVER + ROUND_ROOM;

/** Every curb near a point, nearest first. */
export function curbsNear(net: CabNetwork, want: StopRequest, carHalf: number): Curb[] {
  if (want.civic?.access === null) return [];
  if (want.entrance) {
    const { entrance, ...stop } = want;
    return curbsNear(net, { ...stop, ...entrance, reach: ENTRANCE_REACH }, carHalf)
      .map(c => ({ ...c, distance: Math.hypot(c.x - want.x, c.z - want.z) }))
      .filter(c => c.distance <= (want.reach ?? CURB_REACH));
  }
  const arms = want.junction;
  const corner = arms && net.graph.nodes.find(n => Math.hypot(n.x - want.x, n.z - want.z) < .5 &&
    arms.every(name => n.outEdges.some(id => net.graph.edges[id].roadName === name)));
  if (arms && !corner) return [];
  const reach = want.reach ?? CURB_REACH, out: Curb[] = [], p: EdgeProjection = { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 };
  // A short link between turns has no safe stopping room. A pin
  // on it still belongs to this road, not the closer side-street curb.
  const pin = !corner && !want.street && !want.frontage && !want.civic && !want.exit;
  let closest = Infinity, short: TourEdge | undefined;
  for (const e of net.graph.edges) {
    if (e.kind === 4 || !nearby(e, want.x, want.z, reach)) continue;
    if (want.exit) {
      if (e.wrongWay || e.roadName !== want.exit.road || projectOnEdge(e, want.x, want.z, p).dist > 2 ||
          Math.cos(p.heading - want.exit.heading) < .9 || p.s < 1) continue;
      out.push({ edge: e.id, s: p.s, x: p.x, z: p.z, heading: p.heading, distance: p.dist, street: e.roadName, sameSide: true, exit: true });
      continue;
    }
    if (want.civic && (e.roadId !== (net.joinedIds?.get(want.civic.roadId) ?? want.civic.roadId) || e.roadName !== (want.civic.access?.street ?? want.civic.street))) continue;
    if (want.street && e.roadName !== want.street) continue;
    if (corner && e.from !== corner.id && e.to !== corner.id) continue;
    if (want.frontage && (e.roadName !== want.frontage.street ||
      projectOnEdge(e, want.frontage.x, want.frontage.z, p).dist > .5)) continue;
    if (e.wrongWay || e.bridge || projectOnEdge(e, want.x, want.z, p).dist > reach) continue;
    if (pin && p.dist < closest) {
      closest = p.dist;
      short = e.closeLink && p.s > 0 && p.s < e.length && p.dist <= e.halfWidth ? e : undefined;
    }
    if (e.length < 16) continue;
    const room = Math.min(CORNER_CLEAR, e.length * .4), s = Math.max(room, Math.min(e.length - room, p.s));
    const sameSide = p.side >= 0;
    if (want.side === 'same' && !sameSide) continue;
    const add = (station: number) => {
      const pose = sampleEdge(e, station, curbAt(e, station, carHalf), { x: 0, z: 0, heading: 0 });
      const distance = Math.hypot(pose.x - want.x, pose.z - want.z);
      if (distance <= reach) out.push({ edge: e.id, s: station, ...pose, distance, sameSide, street: e.roadName });
    };
    add(s);
    if (want.accepted) {
      const first = afterRound(e, net);
      if (s < first && first <= e.length - 4) add(first);
    }
  }
  // A pin on a narrow access lane can be farther than CURB_REACH from
  // either end. Offer only actual junctions on that lane, and measure
  // the walk from the original pin. Explicit reach and address limits stand.
  if (!out.length && !corner && !want.frontage && !want.exit && !want.street && !want.civic && want.reach === undefined && want.side !== 'same') {
    const { edges, nodes } = net.graph;
    const lane = edges.find(e => e.kind === 4 && entranceLane(e.roadName) && projectOnEdge(e, want.x, want.z, p).dist <= e.halfWidth + 2);
    if (lane) for (const e of edges) {
      if (e.kind !== 4 || e.roadName !== lane.roadName) continue;
      const node = nodes[e.to];
      if (!node.outEdges.some(id => edges[id].kind <= 3)) continue;
      for (const curb of curbsNear(net, { x: node.x, z: node.z, reach: 18 }, carHalf)) {
        const road = edges[curb.edge];
        if (road.from !== node.id && road.to !== node.id) continue;
        out.push({ ...curb, distance: Math.hypot(curb.x - want.x, curb.z - want.z) });
      }
    }
  }
  // At a bridge crossing both requested arms can forbid stopping. Only
  // then use another curb at that very node, never a nearby junction.
  const named = arms && out.filter(c => c.street && arms.includes(c.street));
  const choices = short ? out.filter(c => {
    const road = net.graph.edges[c.edge];
    return road.roadId === short.roadId && (road.from === short.from || road.from === short.to ||
      road.to === short.from || road.to === short.to);
  }) : named?.length ? named : out;
  const lock = want.accepted;
  return (lock ? choices.filter(c => Math.hypot(c.x - lock.x, c.z - lock.z) < .001 &&
    Math.cos(c.heading - lock.heading) > .99) : choices).sort((a, b) => a.distance - b.distance);
}

/** Where the cab is on the network now. */
export interface CabPlace { readonly edge: number; readonly s: number; readonly dist: number; readonly turned: number }
// The short map taper at the slip is narrower than the surveyed
// approach. The outside arrow feeds a continuous right turn.
function slipFrom(net: CabNetwork, e: TourEdge) {
  if (e.roadName !== 'Reeves Street' || Math.abs(e.length - 22) > .2) return;
  return net.graph.nodes[e.to].outEdges.find(id => net.graph.edges[net.graph.edges[id].twin].wrongWay);
}

/** The lane that the cab stands in, or null when it is not on a road that the cab can use. */
export function locate(net: CabNetwork, x: number, z: number, heading: number): CabPlace | null {
  const p: EdgeProjection = { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 };
  let best: CabPlace | null = null, cost = Infinity;
  for (const e of net.graph.edges) {
    if (e.wrongWay || !nearby(e, x, z, Math.max(11.6, e.halfWidth + ON_ROAD))) continue;
    projectOnEdge(e, x, z, p);
    if (p.dist > e.halfWidth + ON_ROAD &&
        (p.side < 0 || p.dist > 11.6 || slipFrom(net,e) === undefined)) continue;
    const turned = wrap(p.heading - heading), value = Math.max(0, p.dist - e.halfWidth * .6) + (1 - Math.cos(turned)) * 9 + (p.side < -.4 ? 1 : 0);
    if (value < cost) { cost = value; best = { edge: e.id, s: p.s, dist: p.dist, turned }; }
  }
  return best;
}
/** The cab joins a road from this far outside its edge, metres: a shoulder or a curb, never a field. */
export const ON_ROAD = 4;

export interface Leg { readonly edge: number; readonly from: number; readonly to: number; /** Turn round at the end of this leg. */ readonly round: boolean }
export interface Route { readonly legs: readonly Leg[]; /** Turn round before the first leg. */ readonly startRound: boolean; readonly curb: Curb; readonly metres: number; readonly seconds: number }
export type NoRoute = 'not-ready' | 'off-road' | 'no-street' | 'not-connected' | 'blocked';
/** The preview and driver must agree when another stop is already at this curb. */
export function stoppedCurb(net: CabNetwork, at: { x: number; z: number; heading: number; speed?: number }, want: StopRequest, half: number) {
  if (want.exit || Math.abs(at.speed ?? 0) > .5) return;
  const curbs = curbsNear(net, want, half), best = curbs[0];
  return curbs.find(c => c.distance < best.distance + 6 && Math.hypot(c.x - at.x, c.z - at.z) < 5 && Math.cos(c.heading - at.heading) > .9);
}

export interface RouteOptions {
  /** Edges that are blocked now. */
  readonly avoid?: ReadonlySet<number>;
  /** How fast the cab drives now, m/s. It cannot take a turn or a curb that is too close to brake for. */
  readonly speed?: number;
}

/** Where a turn round starts: short of the end of the street. */
export const roundStation = (e: Pick<TourEdge, 'length'>): number => Math.max(e.length * .55, e.length - 9);

/** The quickest way from where the cab stands to a curb by the point, or the reason why there is none. */
export function planRoute(net: CabNetwork, at: { x: number; z: number; heading: number }, want: StopRequest, carHalf: number, options: RouteOptions = {}): Route | NoRoute {
  const place = locate(net, at.x, at.z, at.heading);
  if (!place) return 'off-road';
  const curbs = curbsNear(net, want, carHalf);
  if (!curbs.length) return 'no-street';
  const { edges } = net.graph, n = edges.length, avoid = options.avoid;
  const time = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  const here = edges[place.edge], twin = edges[here.twin], heap = new Heap();
  const facing = Math.cos(place.turned) > .2;
  const speed = Math.max(0, options.speed ?? 0), brake = speed * speed / (2 * EASY_STOP), hard = speed * speed / (2 * HARD_STOP);
  // A moving cab first stops in its lane. The turn round starts there, and not at the end of the street where it does not fit.
  // Near the end of a dead end the cab is past the usual place to turn. It turns where it can stop.
  const deadEnd = net.links[here.id].some(l => l.round), late = deadEnd && place.s + brake > roundStation(here) - 1;
  // Just before a junction there is little room for it.
  const roundTime = (here.kind === 1 && !deadEnd ? HIGHWAY_ROUND_TIME : START_ROUND_TIME) + (!deadEnd && here.length - place.s < 14 ? 45 : 0);
  const roll = speed > 1 ? brake + 5 : 0, roundAt = Math.min(place.s + roll, late && roll ? Math.max(place.s + 1, here.length - 3) : Infinity), back = here.length - roundAt;
  const duration = (e: TourEdge, from: number, to: number) => travelTime(net.profiles[e.id], from, to, e);
  const rollingTime = duration(here, place.s, roundAt);
  const mayRound = here.kind !== 4 && !twin.wrongWay && (!roll || facing && (late || roundAt < here.length - 6));
  // At rest by the curb it only has to roll on a little.
  const pullOver = speed < 1 ? 7 : Math.max(PULL_OVER, brake + 8);
  if (!facing && !mayRound) return 'not-ready';   // it slides or rolls across the street
  const START = -2, ROUND = -3;
  const relax = (edge: number, cost: number, by: number) => {
    if (edges[edge].kind === 4) {
      const lane = edges[edge], streets = serves(lane.roadName);
      if (!onApproach(here, streets) && !curbs.some(c => c.street && streets.includes(c.street))) return;
      // Do not enter for a possible stop and come back out to another
      // curb. A lane and the wide street beyond it can share a name.
      if (done[lane.twin]) {
        for (let i = by; i >= 0; i = from[i]) if (i === lane.twin) return;
      }
    }
    if (avoid?.has(edge) || cost >= time[edge]) return;
    time[edge] = cost; from[edge] = by; heap.push(cost, edge);
  };
  // Compare arrivals at the first post on the outgoing street. The
  // incoming limit applies up to that point, so all costs stay positive.
  const entry = (edge: number) => net.entryAt?.get(edge) ?? 0;
  const previous = (edge: number) => from[edge] === START ? here.id : from[edge] === ROUND ? twin.id : from[edge];
  // A turn round starts short of the dead end. Resume at the same point on
  // the reverse edge, without charging for the unused tips of both edges.
  const startAt = (edge: number, by: number) => by === edges[edge].twin ? edges[edge].length - roundStation(edges[by]) : 0;
  const begin = (edge: number) => Math.max(entry(edge), startAt(edge, previous(edge)));
  // When already near the tip, the first turn may start past the usual
  // turning point. Charge the approach from the actual landing station.
  const reverseTime = (to: number) => {
    const post = Math.max(back, entry(twin.id));
    const approach = Math.max(0, Math.min(post, to) - back);
    return approach / cruiseSpeed(twin, limitAt(net.profiles[here.id], roundAt).kmh) + duration(twin, post, to);
  };
  const leave = (e: TourEdge, start: number, cost: number, by: number, links = net.links[e.id]) => {
    for (const l of links) {
      const end = l.round ? roundStation(e) : e.length;
      const arrival = cost + (by === ROUND ? reverseTime(end) : duration(e, start, end));
      const toPost = Math.max(0, entry(l.to) - startAt(l.to, e.id));
      relax(l.to, arrival + l.cost + toPost / cruiseSpeed(edges[l.to], limitAt(net.profiles[e.id], end).kmh), by);
    }
  };
  if (facing && !avoid?.has(here.id)) {
    // Too fast for the next corner: only the way straight on, when there is one.
    const room = here.length - place.s, out = net.links[here.id];
    const slip = place.dist > 7 ? slipFrom(net,here) : undefined;
    const straight = out.filter(l => slip === undefined ? !l.cost : l.to === slip);
    const close = (slip !== undefined || hard + 4 > room) && straight.length > 0;
    const choices = close ? straight : out;
    leave(here, place.s, 0, START, late ? choices.filter(l => !l.round) : choices);
  }
  if (mayRound) leave(twin, back, roundTime + rollingTime, ROUND);
  while (heap.size) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1;
    leave(edges[u], begin(u), time[u], u);
  }
  // The nearest curb decides the street. Among curbs that are about as near, the quickest trip wins.
  const near = curbs[0].distance + 15;
  let best: { curb: Curb; cost: number; seconds: number; by: number } | null = null, connected = false;
  for (const pass of [near, Infinity]) {
    for (let curb of curbs) {
      if (curb.distance > pass) break;
      const e = edges[curb.edge];
      // Just after a turn round at the end of this street, the cab needs room to pull over.
      const first = afterRound(e, net);
      if (!want.exit && (from[e.id] === e.twin || e.id === twin.id && from[e.id] === START && deadEnd) && curb.s < first) {
        if (want.accepted || first > e.length - 4) continue;
        const pose = sampleEdge(e, first, curbAt(e, first, carHalf), { x: 0, z: 0, heading: 0 });
        curb = { ...curb, ...pose, s: first, distance: Math.hypot(pose.x - want.x, pose.z - want.z) };
        if (curb.distance > (want.reach ?? CURB_REACH)) continue;
        if (!besideEntrance(want, curb.x, curb.z)) continue;
      }
      const firstPost = begin(e.id);
      const run = curb.s < firstPost && previous(e.id) >= 0
        ? (curb.s - firstPost) / cruiseSpeed(e, approachSpeed(net, previous(e.id), e.id, curb.s))
        : duration(e, firstPost, curb.s);
      const walk = curb.distance * 1.2 + (curb.sameSide ? 0 : 25);
      const consider = (seconds: number, by: number) => {
        if (!Number.isFinite(seconds)) return;
        connected = true;
        const cost = seconds + walk;
        if (!best || cost < best.cost) best = { curb, cost, seconds, by };
      };
      if (!avoid?.has(e.id)) consider(time[e.id] + run, e.id);
      // Further along the street where the cab stands now. It needs room to pull over.
      if (facing && e.id === here.id && curb.s > place.s + (want.exit ? 0 : pullOver) && !avoid?.has(e.id)) consider(duration(e, place.s, curb.s), START);
      if (mayRound && e.id === twin.id && curb.s > back + PULL_OVER + ROUND_ROOM) consider(roundTime + rollingTime + reverseTime(curb.s), ROUND);
    }
    if (best) break;
  }
  if (!best) return connected || avoid?.size && typeof planRoute(net, at, want, carHalf) === 'object' ? 'blocked' : 'not-connected';
  const { curb, by, seconds } = best as { curb: Curb; by: number; seconds: number };
  const ids: number[] = [];
  let cursor = by;
  while (cursor >= 0) { ids.push(cursor); cursor = from[cursor]; }
  const turnsFirst = cursor === ROUND, startRound = turnsFirst && !roll;
  ids.push(turnsFirst ? twin.id : here.id); ids.reverse();
  const start = turnsFirst ? back : place.s;
  const legs = ids.map((id, i): Leg => {
    const e = edges[id], round = i + 1 < ids.length && ids[i + 1] === e.twin;
    // A leg after a turn round starts where the turn ended.
    const after = i > 0 && ids[i - 1] === e.twin;
    return { edge: id, from: i === 0 ? start : after ? e.length - roundStation(e) : 0, to: i === ids.length - 1 ? curb.s : round ? roundStation(e) : e.length, round };
  });
  if (turnsFirst && roll) legs.unshift({ edge: here.id, from: place.s, to: roundAt, round: true });
  return { legs, startRound, curb, seconds: turnsFirst ? seconds - roundTime + 12 : seconds, metres: legs.reduce((sum, l) => sum + Math.max(0, l.to - l.from), 0) };
}
/** The cab needs this much road to pull over from its lane, metres. */
export const PULL_OVER = 16;
/** Braking that a passenger likes, and the most that the cab plans with, m/s². */
const EASY_STOP = 1.7, HARD_STOP = 4.5;
/** A turn round also moves the cab this far along the street, metres. */
const ROUND_ROOM = 10;

class Heap {
  private readonly cost: number[] = [];
  private readonly id: number[] = [];
  get size(): number { return this.id.length; }
  push(cost: number, id: number): void {
    let i = this.id.length;
    this.cost.push(cost); this.id.push(id);
    for (; i > 0;) { const p = (i - 1) >> 1; if (this.cost[p] <= this.cost[i]) break; this.swap(i, p); i = p; }
  }
  pop(): number {
    const top = this.id[0], last = this.id.length - 1;
    this.swap(0, last); this.cost.pop(); this.id.pop();
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < last && this.cost[l] < this.cost[m]) m = l;
      if (r < last && this.cost[r] < this.cost[m]) m = r;
      if (m === i) break;
      this.swap(i, m); i = m;
    }
    return top;
  }
  private swap(a: number, b: number): void {
    [this.cost[a], this.cost[b]] = [this.cost[b], this.cost[a]];
    [this.id[a], this.id[b]] = [this.id[b], this.id[a]];
  }
}
