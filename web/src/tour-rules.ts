/**
 * Pure rules for Self-Driving Tour Mode (?tour=lights): road graph, loop detection, house/lights scoring,
 * calm legal speed and braking profiles, lane steering, stuck detection and camera choreography.
 * No DOM and no three.js, so Node checks and mutation suites can exercise every rule directly.
 */
import { laneAt, turnHeading, type SideJunction, type ThroughLanes } from './through-lanes';
import { followSpeed } from './boss-rules';
import { insidePlayable, type Bounds } from './playable-bounds';

const ONE_WAY = /\b(NB|SB|EB|WB)\b|Ramp|Rotary/;

export type TourKind = 'lights' | 'scenic' | 'showcase';
export interface TourConfig {
  readonly kind: TourKind;
  readonly preferChristmas: boolean;
  readonly preferHouses: boolean;
  readonly pinnedView: 'chase' | 'seat' | null;
}

export function readTour(params: URLSearchParams): TourConfig | null {
  const raw = params.get('tour');
  if (raw === null) return null;
  const v = raw.trim().toLowerCase();
  if (!v || v === '0' || v === 'off' || v === 'false') return null;
  const vw = params.get('view');
  const showcase = v === 'showcase';
  const lights = showcase || v === 'lights' || v === 'christmas' || v === 'xmas';
  return {
    kind: showcase ? 'showcase' : lights ? 'lights' : 'scenic',
    preferChristmas: lights,
    preferHouses: true,
    pinnedView: vw === 'seat' || vw === 'chase' ? vw : null,
  };
}

export interface TourRoad {
  /** A fitted driving line on a road whose original shoulder is still the stop. */
  readonly curbAtEdge?: boolean;
  readonly parallelLanes?: ThroughLanes;
  readonly startDirection?: -1 | 0 | 1;
  readonly tourRoute?: false | { pts: readonly (readonly [number, number])[]; throughLanes?: ThroughLanes };
  readonly throughLanes?: ThroughLanes;
  readonly turnLanes?: ThroughLanes;
  readonly sideJunctions?: readonly SideJunction[];
  readonly id: number; readonly name: string | null; readonly kind: number; readonly halfWidth: number;
  readonly bridge?: boolean; readonly washboard?: boolean; readonly pts: readonly (readonly [number, number])[];
}
export interface TourBuilding { readonly id: number; readonly x: number; readonly z: number; readonly kind: 'house' | 'barn' | 'shed' | 'large'; }
export interface TourGraphOptions {
  readonly onDeck?: (x: number, z: number) => boolean;
  readonly directedRoads?: boolean; readonly minHalfWidth?: number; readonly boundsMargin?: number; readonly isNight?: boolean;
  readonly decoratedIds?: ReadonlySet<number>; readonly showcaseIds?: ReadonlySet<number>; readonly preferLights?: boolean;
}
export interface TourNode { readonly id: number; readonly x: number; readonly z: number; readonly outEdges: number[]; }
export interface TourEdge {
  readonly closeLink?: boolean;
  readonly curbAtEdge?: boolean;
  readonly parallelLane?: (s: number) => number | undefined;
  readonly wrongWay?: boolean;
  readonly throughLane?: (s: number) => number | undefined;
  /** The road continues beyond this graph cut, inside a turn pocket. */
  readonly pocketSplit?: boolean;
  readonly entrance?: readonly string[];
  readonly exit?: readonly string[];
  readonly approachLane?: (s: number) => number | undefined;
  readonly turnLane?: (s: number) => number | undefined;
  /** Only the designated source endpoint is a turn connection. */
  readonly turnAt?: 'start' | 'end';
  readonly id: number; twin: number; readonly from: number; readonly to: number;
  readonly roadId: number; readonly roadName: string | null; readonly kind: number; readonly halfWidth: number;
  readonly bridge: boolean; readonly washboard: boolean; readonly pts: readonly (readonly [number, number])[];
  readonly cum: readonly number[]; readonly length: number; readonly startHeading: number; readonly endHeading: number;
  readonly houseCount: number; readonly decoratedCount: number;
  readonly showcaseCount: number; readonly showcaseIds: readonly number[];
  readonly showcaseStops: readonly { readonly id: number; readonly s: number }[];
  readonly houseSide: -1 | 0 | 1; readonly scenicScore: number; inCycle: boolean;
}
export interface TourGraph { readonly nodes: readonly TourNode[]; readonly edges: readonly TourEdge[]; readonly hasLoops: boolean; }
export interface Pose2D { x: number; z: number; heading: number; }
export interface EdgeProjection { s: number; dist: number; side: number; heading: number; x: number; z: number; }

export const BOUNDS_MARGIN = 22, JOIN_DIST = 14, NODE_CLUSTER = 10, SPLIT_MERGE = 16, MIN_EDGE_LEN = 12, FORWARD_TURN_COS = -0.35, BUILDING_REACH = 48;

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number): number => v < lo ? lo : v > hi ? hi : v;
const hdg = (ax: number, az: number, bx: number, bz: number): number => Math.atan2(bx - ax, -(bz - az));
const cumLen = (pts: readonly (readonly [number, number])[]): number[] => {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return c;
};
const ptAt = (pts: readonly (readonly [number, number])[], cum: readonly number[], s: number): [number, number, number] => {
  const c = clamp(s, 0, cum[cum.length - 1]);
  let lo = 0, hi = pts.length - 2;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid + 1] < c) lo = mid + 1; else hi = mid; }
  const a = pts[lo], b = pts[lo + 1], len = cum[lo + 1] - cum[lo], t = len > 1e-6 ? clamp((c - cum[lo]) / len, 0, 1) : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, hdg(a[0], a[1], b[0], b[1])];
};
function projectPts(pts: readonly (readonly [number, number])[], cum: readonly number[], x: number, z: number, out: EdgeProjection): EdgeProjection {
  let bd = Infinity, bs = 0, bx = pts[0][0], bz = pts[0][1], bh = hdg(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [cx, cz] = pts[i + 1], dx = cx - ax, dz = cz - az, l2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < bd) { bd = d; bs = cum[i] + (cum[i + 1] - cum[i]) * t; bx = px; bz = pz; bh = hdg(ax, az, cx, cz); }
  }
  out.s = bs; out.dist = bd; out.heading = bh; out.x = bx; out.z = bz;
  out.side = (x - bx) * Math.cos(bh) + (z - bz) * Math.sin(bh);
  return out;
}
const bbox = (pts: readonly (readonly [number, number])[]): [number, number, number, number] => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, x1, z0, z1];
};

export function buildTourGraph(
  roads: readonly TourRoad[], buildings: readonly TourBuilding[] = [],
  bounds: Bounds | null = null, boundsExtension: Bounds | null = null, options: TourGraphOptions = {},
): TourGraph {
  const minW = options.minHalfWidth ?? 2.2, margin = options.boundsMargin ?? BOUNDS_MARGIN;
  const isNight = options.isNight ?? false, preferLights = options.preferLights ?? true, decIds = options.decoratedIds, scIds = options.showcaseIds;
  const pieces: { road: TourRoad; start: number; pts: [number, number][]; cum: number[]; len: number; box: [number, number, number, number]; splits: number[]; close?: number[]; spacing: number }[] = [];
  const pushRun = (road: TourRoad, pts: [number, number][], start = 0) => {
    if (pts.length < 2) return;
    const cum = cumLen(pts), len = cum[cum.length - 1];
    if (len >= MIN_EDGE_LEN) pieces.push({ road, pts, start, cum, len, box: bbox(pts), splits: [0, len], spacing: options.directedRoads && road.startDirection && road.name === 'Highway 105 Rotary' ? 5 : SPLIT_MERGE });
  };
  for (const source of roads) {
    if (source.tourRoute===false) continue;
    const r=source.tourRoute ? { ...source, ...source.tourRoute } : source;
    const access = options.directedRoads && r.kind === 4 && r.halfWidth === 1.5;
    if (!access && (r.kind < 1 || r.kind > 3 || r.halfWidth < minW)) continue;
    if (r.pts.length < 2 || !options.directedRoads && ONE_WAY.test(r.name ?? '')) continue;
    if (!bounds) { pushRun(r, r.pts.map(([x, z]) => [x, z])); continue; }
    let cur: [number, number][] = [];
    // Preserve the original station of each clipped run. A boundary
    // may exclude the beginning of a road or split it several times.
    let start=0, along=0;
    for (let i=0; i<r.pts.length; i++) {
      const [x,z]=r.pts[i];
      if (r.throughLanes && i) along += Math.hypot(x-r.pts[i-1][0],z-r.pts[i-1][1]);
      if (insidePlayable(x, z, bounds, boundsExtension, margin)) {
        if (!cur.length) start=along;
        cur.push([x,z]);
      } else { pushRun(r,cur,start); cur=[]; }
    }
    pushRun(r,cur,start);
  }
  const tmpP: EdgeProjection = { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 };
  for (let pi = 0; pi < pieces.length; pi++) for (const [ex, ez] of [pieces[pi].pts[0], pieces[pi].pts[pieces[pi].pts.length - 1]]) {
    const pw = pieces[pi].road.halfWidth;
    for (let opi = 0; opi < pieces.length; opi++) {
      if (opi === pi || pieces[opi].road.bridge) continue;
      const o = pieces[opi], snap = Math.min(JOIN_DIST, pw + o.road.halfWidth + 2), [x0, x1, z0, z1] = o.box;
      if (ex < x0 - snap || ex > x1 + snap || ez < z0 - snap || ez > z1 + snap) continue;
      if (projectPts(o.pts, o.cum, ex, ez, tmpP).dist > snap) continue;
      // Two River Denys junctions are closer than 16 m to another cut.
      // Keep their short approaches only at the surveyed ground-level joins.
      if (options.directedRoads && !pieces[pi].road.bridge && tmpP.dist < .5 &&
        (o.road.name === 'Northside River Denys Road' && pieces[pi].road.name === 'Barren Road' ||
         o.road.name === 'Big Brook Road' && pieces[pi].road.name === 'Southside River Denys Road')) o.spacing = 10;
      // These three surveyed side streets meet the ground road less
      // than 16 m from another turn. Keep the existing cuts first.
      const side = pieces[pi], main = o.road.name;
      if (options.directedRoads && tmpP.dist < .5 && !side.road.bridge && !side.road.startDirection && !o.road.startDirection &&
          (main === 'Trainor Drive' && side.road.name === 'Hannahs Way' ||
           main === 'Highway 19' && side.road.name === 'Highland Street Extension' ||
           main === 'Highway 252' && side.road.name === 'Smithville Road')) {
        const [x, z] = side.pts[ex === side.pts[0][0] && ez === side.pts[0][1] ? 1 : side.pts.length - 2];
        if (Math.abs(Math.cos(hdg(ex, ez, x, z) - tmpP.heading)) < .5 && !options.onDeck?.(tmpP.x, tmpP.z))
          (o.close ??= []).push(tmpP.s);
      }
      if (tmpP.s > o.spacing && tmpP.s < o.len - o.spacing) o.splits.push(tmpP.s);
    }
  }

  const nodes: TourNode[] = [], nodeW: number[] = [];
  const nodeOf = (x: number, z: number, rw: number): number => {
    let best = -1, bestD = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n.x - x, n.z - z), lim = Math.min(NODE_CLUSTER, rw + nodeW[n.id] + 2);
      if (d <= lim && d < bestD) { bestD = d; best = n.id; }
    }
    if (best >= 0) { nodeW[best] = Math.max(nodeW[best], rw); return best; }
    const id = nodes.length;
    nodes.push({ id, x, z, outEdges: [] }); nodeW.push(rw);
    return id;
  };

  const scoreArc = (pts: readonly (readonly [number, number])[], cum: readonly number[], len: number) => {
    const [x0, x1, z0, z1] = bbox(pts);
    let houses = 0, buildingsNear = 0, decorated = 0, bal = 0;
    const showcaseHit: number[] = [];
    const showcaseStops: { id: number; s: number }[] = [];
    for (const b of buildings) {
      if (b.x < x0 - BUILDING_REACH || b.x > x1 + BUILDING_REACH || b.z < z0 - BUILDING_REACH || b.z > z1 + BUILDING_REACH) continue;
      if (projectPts(pts, cum, b.x, b.z, tmpP).dist > BUILDING_REACH) continue;
      buildingsNear++;
      const isSc = !!scIds?.has(b.id), isDeco = !!decIds?.has(b.id) || isSc, isH = b.kind === 'house';
      if (isH) houses++; if (isDeco) decorated++; if (isSc) { showcaseHit.push(b.id); showcaseStops.push({ id: b.id, s: tmpP.s }); }
      bal += (tmpP.side >= 0 ? 1 : -1) * (isSc ? 24 : isDeco ? (isNight ? 8 : 3) : isH ? 2 : 0.5);
    }
    const decoWeight = preferLights ? (isNight ? 14 : 6) : 3;
    const raw = houses * 2.5 + (buildingsNear - houses) * 0.6 + decorated * decoWeight;
    return { houses, decorated, showcaseIds: showcaseHit, showcaseStops, scenicScore: raw + (raw / Math.max(len / 100, 0.5)) * 2, houseSide: (bal > 1.5 ? 1 : bal < -1.5 ? -1 : 0) as -1 | 0 | 1 };
  };

  const edges: TourEdge[] = [];
  for (const p of pieces) {
    p.splits.sort((a, b) => a - b);
    const cuts = [p.splits[0]];
    for (let i = 1; i < p.splits.length; i++) {
      // Keep a short unsplit bridge at a boundary even when it is shorter than the junction spacing.
      const gap = options.directedRoads && p.splits.length === 2 ? MIN_EDGE_LEN : p.spacing;
      if (p.splits[i] - cuts[cuts.length - 1] >= gap) cuts.push(p.splits[i]);
      else if (i === p.splits.length - 1) cuts[cuts.length - 1] = p.splits[i];
    }
    // Smithville has 9.86 m of pavement before the bridge. No other
    // junction inherits that shorter minimum, even on the same road.
    const minimum = p.road.name === 'Highway 252' ? 9.5 : MIN_EDGE_LEN;
    for (const s of p.close ?? []) {
      const i = cuts.findIndex(m => m > s);
      if (i > 0 && s - cuts[i - 1] >= minimum && cuts[i] - s >= minimum) cuts.splice(i, 0, s);
    }
    for (let ci = 0; ci < cuts.length - 1; ci++) {
      const s0 = cuts[ci], s1 = cuts[ci + 1], a = ptAt(p.pts, p.cum, s0), b = ptAt(p.pts, p.cum, s1);
      const fPts: [number, number][] = [[a[0], a[1]]];
      for (let i = 1; i < p.pts.length - 1; i++) if (p.cum[i] > s0 + 0.5 && p.cum[i] < s1 - 0.5) fPts.push([p.pts[i][0], p.pts[i][1]]);
      const last = fPts[fPts.length - 1];
      if (Math.hypot(b[0] - last[0], b[1] - last[1]) > 0.25) fPts.push([b[0], b[1]]);
      if (fPts.length < 2) continue;
      const fCum = cumLen(fPts), len = fCum[fCum.length - 1];
      const close = p.close?.includes(s0) || p.close?.includes(s1);
      if (len < Math.min(close ? minimum : MIN_EDGE_LEN, p.spacing)) continue;
      const u = nodeOf(fPts[0][0], fPts[0][1], p.road.halfWidth), v = nodeOf(fPts[fPts.length - 1][0], fPts[fPts.length - 1][1], p.road.halfWidth);
      if (u === v && len < 60) continue;
      const rPts = [...fPts].reverse(), rCum = cumLen(rPts), info = scoreArc(fPts, fCum, len);
      const id0 = edges.length, id1 = id0 + 1;
      const lanes=p.road.throughLanes, turns=p.road.turnLanes;
      const junction = (m: number) => p.road.sideJunctions?.find(j => Math.abs(p.start + m - j.station) < 1.2);
      const enter = junction(s0), leave = junction(s1);
      const split = (s: number, reverse: boolean) => !junction(s) &&
        p.road.sideJunctions?.some(j => j.approach && (reverse ? j.station < p.start+s : j.station > p.start+s)
          && laneAt(j.approach,p.start+s,reverse)!==undefined);
      const approach = (bay: SideJunction | undefined, reverse: boolean) => {
        const track=bay?.approach;
        // Negative s addresses a preceding piece of the same approach.
        if (track) return (s:number)=>laneAt(track,p.start+(reverse ? s1-s : s0+s),reverse);
      };
      // A side street can cut the turn guide in two. Do not promote
      // that interior split or a clipping boundary to a new junction.
      const atStart=!!turns?.length && turns[0][0]===0;
      const anchor=turns?.length ? (atStart ? turns[0][0] : turns[turns.length-1][0]) : -1;
      const anchored=anchor>=0 && Math.abs(p.start+(atStart ? s0 : s1)-anchor)<.01;
      const mk = (id: number, twin: number, from: number, to: number, pts: [number, number][], cum: number[], hs: -1 | 0 | 1, rev: boolean): TourEdge => ({
        ...(close && len < SPLIT_MERGE ? { closeLink:true } : {}),
        id, twin, from, to, roadId: p.road.id, roadName: p.road.name, kind: p.road.kind, halfWidth: p.road.halfWidth,
        curbAtEdge: p.road.curbAtEdge,
        wrongWay: p.road.startDirection !== undefined && p.road.startDirection !== (rev ? -1 : 1),
        parallelLane: p.road.parallelLanes ? s=>laneAt(p.road.parallelLanes!,p.start+(rev ? s1-s : s0+s),rev) : undefined,
        entrance: (rev ? leave : enter)?.roads, exit: (rev ? enter : leave)?.roads,
        pocketSplit: split(rev ? s0 : s1,rev),
        approachLane: approach(rev ? enter : leave,rev),
        turnAt: anchored ? (atStart!==rev ? 'start' : 'end') : undefined,
        turnLane: turns ? s=>laneAt(turns,p.start+(rev ? s1-s : s0+s),rev) : undefined,
        throughLane: options.directedRoads && p.road.kind === 4 ? () => 0 : lanes ? s=>laneAt(lanes,p.start+(rev ? s1-s : s0+s),rev) : undefined,
        bridge: !!p.road.bridge, washboard: !!p.road.washboard, pts, cum, length: len,
        startHeading: hdg(pts[0][0], pts[0][1], pts[1][0], pts[1][1]),
        endHeading: hdg(pts[pts.length - 2][0], pts[pts.length - 2][1], pts[pts.length - 1][0], pts[pts.length - 1][1]),
        houseCount: info.houses, decoratedCount: info.decorated,
        showcaseCount: info.showcaseIds.length, showcaseIds: info.showcaseIds,
        showcaseStops: rev ? info.showcaseStops.map(st => ({ id: st.id, s: Math.max(0, len - st.s) })) : info.showcaseStops,
        houseSide: hs, scenicScore: info.scenicScore, inCycle: false,
      });
      edges.push(mk(id0, id1, u, v, fPts, fCum, info.houseSide, false), mk(id1, id0, v, u, rPts, rCum, (info.houseSide ? -info.houseSide : 0) as -1 | 0 | 1, true));
      nodes[u].outEdges.push(id0); nodes[v].outEdges.push(id1);
    }
  }

const canLink = (a: TourEdge, b: TourEdge): boolean => {
  const ae = a.pts[a.pts.length - 1], bs = b.pts[0];
  return Math.hypot(ae[0] - bs[0], ae[1] - bs[1]) <= a.halfWidth + b.halfWidth + 2.5
    && Math.cos(wrapAngle(b.startHeading - a.endHeading)) >= FORWARD_TURN_COS;
};

  const alive = new Uint8Array(edges.length).fill(1);
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < edges.length; i++) {
      if (!alive[i]) continue;
      const e = edges[i], selfLoop = e.from === e.to && e.length >= 60;
      if (!nodes[e.to].outEdges.some(nid => alive[nid] && nid !== e.twin && (nid !== i || selfLoop) && canLink(e, edges[nid]))) {
        alive[i] = 0; changed = true;
      }
    }
  }
  let hasLoops = false;
  for (let i = 0; i < edges.length; i++) if ((edges[i].inCycle = alive[i] === 1)) hasLoops = true;
  return { nodes, edges, hasLoops };
}

export function sampleEdge(edge: TourEdge, s: number, laneOffset: number, out: Pose2D): Pose2D {
  const [x, z, h] = ptAt(edge.pts, edge.cum, s);
  out.x = x + Math.cos(h) * laneOffset; out.z = z + Math.sin(h) * laneOffset; out.heading = h;
  return out;
}

export const projectOnEdge = (edge: TourEdge, x: number, z: number, out: EdgeProjection): EdgeProjection =>
  projectPts(edge.pts, edge.cum, x, z, out);

export const tourLaneOffset = (roadHalfWidth: number, carHalfWidth: number): number =>
  Math.min(Math.max(roadHalfWidth * 0.48, carHalfWidth + 0.12), Math.max(0.35, roadHalfWidth - carHalfWidth - 0.15));

function corner(a: TourEdge | undefined, b: TourEdge | undefined) {
  return !!a && !!b && a.to===b.from && a.roadId!==b.roadId &&
    (a.turnAt==='end' || b.turnAt==='start') &&
    Math.cos(a.endHeading-b.startHeading)<.7;
}

function sideTurn(a: TourEdge | undefined, b: TourEdge | undefined) {
  return !!a && !!b && a.to===b.from && a.roadId!==b.roadId &&
    (b.roadName !== null && a.exit?.includes(b.roadName) ||
     a.roadName !== null && b.entrance?.includes(a.roadName));
}

// A map node is on the road axis. Its two offset driving lines need not
// meet. Round the bend with the same end points on either side of the node.
function sampleJunction(a: TourEdge, b: TourEdge, d: number, carW: number, out: Pose2D) {
  // When the pocket feeds another divided road the departure lane
  // can be over five metres from the map axis. Start the turn earlier
  // to clear the tip of the next median.
  const span=Math.min(a.approachLane && b.throughLane ? 19 : 13,a.length*.46,b.length*.46);
  if (Math.abs(d)>span) return;
  const s=a.length-span;
  const left=a.approachLane?.(s) ?? a.throughLane?.(s) ?? tourLaneOffset(a.halfWidth,carW);
  const right=b.throughLane?.(span) ?? tourLaneOffset(b.halfWidth,carW);
  const p=sampleEdge(a,s,left,out), x=p.x, z=p.z, h=p.heading;
  const q=sampleEdge(b,span,right,out);
  const t=(d/span+1)*.5, u=1-t, tangent=Math.min(2*span,1.24*Math.hypot(q.x-x,q.z-z));
  const mix=(start:number,end:number,first:number,last:number)=>
    start*u*u*(1+2*t)+end*t*t*(1+2*u)+tangent*t*u*(first*u-last*t);
  out.x=mix(x,q.x,Math.sin(h),Math.sin(q.heading));
  out.z=mix(z,q.z,-Math.cos(h),-Math.cos(q.heading));
  out.heading=turnHeading(h,q.heading,6*d/span);
  return out;
}

function sampleLane(edge: TourEdge, s: number, carW: number, out: Pose2D,
    previous?: TourEdge, next?: TourEdge, followingTurn=false) {
  if (sideTurn(previous,edge) && sampleJunction(previous!,edge,s,carW,out)) return out;
  if (sideTurn(edge,next)) {
    if (sampleJunction(edge,next!,s-edge.length,carW,out)) return out;
    const approach=edge.approachLane?.(s);
    if (approach!==undefined) return sampleEdge(edge,s,approach,out);
  }
  const enters=corner(previous,edge), leaves=corner(edge,next);
  const inner=followingTurn || (enters && edge.turnAt==='start') || (leaves && edge.turnAt==='end')
    ? edge.turnLane?.(s) : undefined;
  const offset=inner ?? edge.throughLane?.(s) ?? tourLaneOffset(edge.halfWidth,carW);
  const curve = enters && s<6 ? turnHeading(previous!.endHeading,edge.startHeading,s)
    : leaves && s>edge.length-6 ? turnHeading(edge.endHeading,next!.startHeading,s-edge.length) : undefined;
  if (curve===undefined) return sampleEdge(edge,s,offset,out);
  const [x,z]=ptAt(edge.pts,edge.cum,s);
  out.x=x+Math.cos(curve)*offset;
  out.z=z+Math.sin(curve)*offset;
  out.heading=curve;
  return out;
}

export function tourEdgeCruise(edge: TourEdge, isNight: boolean, preferLights: boolean): number {
  let speed = edge.washboard ? 6.2 : edge.kind === 1 ? 14.5 : edge.kind === 2 ? 11.5 : 8.8;
  const density = edge.houseCount / Math.max(edge.length / 100, 0.6);
  if (density >= 3) speed = Math.min(speed, 8.2);
  else if (density >= 1.2 || edge.houseCount >= 3) speed = Math.min(speed, 9.6);
  if (preferLights && isNight && edge.decoratedCount > 0) speed = Math.max(6.8, Math.min(speed, 8));
  if (preferLights && edge.showcaseCount > 0) speed = Math.min(speed, 6.8);
  return speed;
}

export interface TourVehicleState {
  readonly x: number; readonly z: number; readonly heading: number; readonly speed: number;
  readonly wheelbase: number; readonly halfWidth: number; readonly maxSteer: number;
  readonly gripLock: number; readonly cornering: number; readonly surfaceName: string;
}
export interface TourDriveCommand { throttle: number; steer: number; handbrake: boolean; targetSpeed: number; turnaroundReady: boolean; }

export class TourPlanner {
  currentEdge = -1;
  private previousEdge = -1;
  private followingTurn = false;
  private pocket: TourEdge[] = [];
  nextEdge = -1;
  along = 0;
  private edgeStart = 0;
  readonly familiarity: Float32Array;
  readonly visitedShowcaseIds = new Set<number>();
  readonly totalShowcaseIds: ReadonlySet<number>;
  private plannedRoute: number[] = [];
  private readonly pr: EdgeProjection = { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 };
  private readonly pr2: EdgeProjection = { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 };
  private readonly pA: Pose2D = { x: 0, z: 0, heading: 0 };
  private readonly pB: Pose2D = { x: 0, z: 0, heading: 0 };
  private readonly tgt: Pose2D = { x: 0, z: 0, heading: 0 };

  constructor(
    readonly graph: TourGraph,
    private readonly night = false,
    private readonly lights = true,
    private readonly showcaseMode = false,
  ) {
    this.familiarity = new Float32Array(graph.edges.length);
    const scSet = new Set<number>();
    for (const e of graph.edges) {
      if (graph.hasLoops && !e.inCycle) continue;
      for (const id of e.showcaseIds) scSet.add(id);
    }
    this.totalShowcaseIds = scSet;
  }

  private isValidTransition(a: TourEdge, b: TourEdge, avoidEdgeId: number): boolean {
    const selfLoop = a.from === a.to && a.length >= 60;
    if (b.id === a.twin || (b.id === a.id && !selfLoop) || b.id === avoidEdgeId) return false;
    if (this.graph.hasLoops && !b.inCycle) return false;
    const ae = a.pts[a.pts.length - 1], bs = b.pts[0];
    if (Math.hypot(ae[0] - bs[0], ae[1] - bs[1]) > a.halfWidth + b.halfWidth + 2.5) return false;
    return Math.cos(wrapAngle(b.startHeading - a.endHeading)) >= FORWARD_TURN_COS;
  }

  private planToNextShowcase(fromEdgeId: number, avoidEdgeId: number): number[] {
    if (!this.totalShowcaseIds.size) return [];
    if (this.visitedShowcaseIds.size >= this.totalShowcaseIds.size) this.visitedShowcaseIds.clear();
    const es = this.graph.edges;
    const n = es.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    dist[fromEdgeId] = 0;
    let target = -1;

    for (let iter = 0; iter < n; iter++) {
      let u = -1, bestD = Infinity;
      for (let i = 0; i < n; i++) {
        if (!done[i] && dist[i] < bestD) { bestD = dist[i]; u = i; }
      }
      if (u < 0) break;
      done[u] = 1;
      if (u !== fromEdgeId && es[u].showcaseIds.some(id => !this.visitedShowcaseIds.has(id))) {
        target = u;
        break;
      }
      const edge = es[u], node = this.graph.nodes[edge.to];
      for (const v of node.outEdges) {
        if (done[v]) continue;
        if (!this.isValidTransition(edge, es[v], u === fromEdgeId ? avoidEdgeId : -1)) continue;
        const alt = bestD + es[v].length + (es[v].washboard ? 40 : 0);
        if (alt < dist[v]) { dist[v] = alt; prev[v] = u; }
      }
    }
    if (target < 0) return [];
    const path: number[] = [];
    for (let cur = target; cur !== fromEdgeId && cur >= 0; cur = prev[cur]) path.push(cur);
    path.reverse();
    return path;
  }

  private jump(id: number, s: number, carW: number): Pose2D {
    this.setEdge(id, s);
    return this.sampleChain(s, carW, { x: 0, z: 0, heading: 0 });
  }

  private bestLoopEdge(minLen: number, skip: number, nearX?: number, nearZ?: number): number {
    const es = this.graph.edges;
    let best = -1, score = -Infinity;
    for (let i = 0; i < es.length; i++) {
      if (i === skip) continue;
      const e = es[i];
      if ((this.graph.hasLoops && !e.inCycle) || e.length < minLen || e.bridge) continue;
      const f = this.familiarity[i];
      let s = e.scenicScore / (1 + f * 2.5) - f * 12 + (e.kind <= 2 ? 3 : 0) - (e.washboard ? 8 : 0);
      if (nearX !== undefined && nearZ !== undefined) { const m = e.pts[e.pts.length >> 1]; s -= Math.hypot(m[0] - nearX, m[1] - nearZ) * 0.015; }
      if (s > score) { score = s; best = i; }
    }
    return best;
  }

  pickStart(nearX?: number, nearZ?: number, carW = 0.9): Pose2D | null {
    const es = this.graph.edges;
    if (!es.length) return null;
    if (this.showcaseMode && this.totalShowcaseIds.size > 0) {
      let best = -1, bestD = Infinity;
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        if ((this.graph.hasLoops && !e.inCycle) || e.bridge || e.showcaseCount === 0) continue;
        const m = e.pts[e.pts.length >> 1];
        const d = nearX !== undefined && nearZ !== undefined ? Math.hypot(m[0] - nearX, m[1] - nearZ) : i;
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0) return this.jump(best, Math.min(20, es[best].length * 0.25), carW);
    }
    let best = this.bestLoopEdge(40, -1, nearX, nearZ);
    if (best < 0) best = Math.max(0, es.findIndex(e => (!this.graph.hasLoops || e.inCycle) && !e.bridge));
    return this.jump(best, Math.min(20, es[best].length * 0.25), carW);
  }

  attach(x: number, z: number, heading: number): boolean {
    let best = -1, cost = Infinity, s = 0;
    for (let i = 0; i < this.graph.edges.length; i++) {
      const e = this.graph.edges[i], p = projectOnEdge(e, x, z, this.pr);
      if (p.dist > 55) continue;
      const c = p.dist + (1 - Math.cos(wrapAngle(p.heading - heading))) * 18 + (this.graph.hasLoops && !e.inCycle ? 30 : 0);
      if (c < cost) { cost = c; best = i; s = p.s; }
    }
    if (best < 0) return false;
    this.setEdge(best, s);
    return true;
  }

  /** A planner that chooses the same roads, for a look ahead. The cab's planner (cab/line.ts) carries its route into it. */
  protected fork(): TourPlanner { return new TourPlanner(this.graph,this.night,this.lights,this.showcaseMode); }

  // A short straight continuation can start in the middle of the
  // lane change. Look past each such split before entering the pocket.
  // Predict with the same route choice and visits as an actual arrival,
  // without spending a visit or advancing the showcase route.
  private planPocket(): TourEdge[] {
    const cur=this.graph.edges[this.currentEdge], next=this.graph.edges[this.nextEdge];
    if (!cur?.pocketSplit || !next || cur.roadId!==next.roadId || next.id===cur.twin) return [];
    const plan=this.fork();
    plan.familiarity.set(this.familiarity);
    plan.plannedRoute=this.plannedRoute.slice();
    for (const id of this.visitedShowcaseIds) plan.visitedShowcaseIds.add(id);
    const path: TourEdge[]=[];
    let leg: TourEdge|undefined=next;
    while (leg && leg.roadId===cur.roadId && !path.includes(leg)) {
      path.push(leg);
      plan.enterEdge(leg.id,0);
      const after: TourEdge|undefined=this.graph.edges[plan.nextEdge];
      if (!after) return [];
      if (!leg.pocketSplit || after.roadId!==leg.roadId) return [...path,after];
      leg=after;
    }
    return [];
  }

  setEdge(edgeId: number, along = 0): void {
    const continuing=this.nextEdge===edgeId && this.pocket[0]?.id===edgeId;
    this.enterEdge(edgeId,along);
    if (continuing) {
      this.pocket.shift();
      this.nextEdge=this.pocket[0].id;
      if (this.pocket.length===1) this.pocket=[];
    } else this.pocket=this.planPocket();
  }

  private enterEdge(edgeId: number, along: number): void {
    this.previousEdge = this.nextEdge===edgeId ? this.currentEdge : -1;
    const previous=this.graph.edges[this.previousEdge], target=this.graph.edges[edgeId];
    this.followingTurn = target?.turnAt==='start' && corner(previous,target) ||
      this.followingTurn && this.continues(previous,target);
    this.currentEdge = edgeId; this.along = this.edgeStart = along;
    for (let i = 0; i < this.familiarity.length; i++) this.familiarity[i] *= 0.94;
    if (edgeId >= 0 && edgeId < this.familiarity.length) {
      this.familiarity[edgeId] = Math.min(20, this.familiarity[edgeId] + 1);
      const t = this.graph.edges[edgeId].twin;
      this.familiarity[t] = Math.min(20, this.familiarity[t] + 0.5);
      if (this.showcaseMode) {
        // Full-edge entry (along <= 0.01) credits houses on this edge; mid-edge attach credits only houses near/ahead as stepControl passes them.
        if (along <= 0.01) {
          for (const id of this.graph.edges[edgeId].showcaseIds) this.visitedShowcaseIds.add(id);
        } else {
          for (const st of this.graph.edges[edgeId].showcaseStops) {
            if (Math.abs(st.s - along) <= 18) this.visitedShowcaseIds.add(st.id);
          }
        }
        if (this.plannedRoute[0] === edgeId) this.plannedRoute.shift();
        else this.plannedRoute = [];
      }
    }
    this.nextEdge = edgeId >= 0 ? this.chooseNextEdge(edgeId) : -1;
  }

  chooseNextEdge(edgeId: number, avoidEdgeId = -1): number {
    const edge = this.graph.edges[edgeId], node = this.graph.nodes[edge.to], selfLoop = edge.from === edge.to && edge.length >= 60;
    if (this.showcaseMode && this.totalShowcaseIds.size > 0) {
      const candNext = this.plannedRoute[0];
      if (candNext !== undefined && this.isValidTransition(edge, this.graph.edges[candNext], avoidEdgeId)) {
        return candNext;
      }
      this.plannedRoute = this.planToNextShowcase(edgeId, avoidEdgeId);
      if (this.plannedRoute.length > 0) return this.plannedRoute[0];
    }
    const ae = edge.pts[edge.pts.length - 1];
    let bestId = -1, bestScore = -Infinity;
    for (const candId of node.outEdges) {
      if (candId === edge.twin || (candId === edgeId && !selfLoop) || candId === avoidEdgeId) continue;
      const cand = this.graph.edges[candId], bs = cand.pts[0];
      if (Math.hypot(ae[0] - bs[0], ae[1] - bs[1]) > edge.halfWidth + cand.halfWidth + 2.5) continue;
      const turnCos = Math.cos(wrapAngle(cand.startHeading - edge.endHeading));
      if (turnCos < FORWARD_TURN_COS) continue;
      if (this.graph.hasLoops && !cand.inCycle) continue;
      const fam = this.familiarity[candId];
      const freshScenic = cand.scenicScore / (1 + fam * 2.5);
      const repeatPenalty = fam * 12;
      const score = freshScenic + (cand.kind <= 2 ? 2.5 : 0) + turnCos * 2 - repeatPenalty - (cand.washboard ? 6 : 0);
      if (score > bestScore) { bestScore = score; bestId = candId; }
    }
    return bestId < 0 && avoidEdgeId >= 0 ? this.chooseNextEdge(edgeId, -1) : bestId;
  }

  recoveryPose(carW: number, escalate: boolean): Pose2D | null {
    const es = this.graph.edges;
    if (!es.length) return null;
    if (escalate || this.currentEdge < 0) {
      let best = this.bestLoopEdge(25, this.currentEdge);
      if (best < 0) best = this.currentEdge >= 0 ? es[this.currentEdge].twin : 0;
      return this.jump(best, Math.min(18, es[best].length * 0.25), carW);
    }
    const cur = es[this.currentEdge], s = this.along + 18;
    if (s < cur.length - 12 && !cur.bridge) { this.along = s; return this.sampleChain(s, carW, { x: 0, z: 0, heading: 0 }); }
    const n = this.nextEdge >= 0 ? this.nextEdge : cur.twin;
    return this.jump(n, Math.min(14, es[n].length * 0.25), carW);
  }

  turnaroundPose(carW: number): Pose2D | null {
    if (this.currentEdge < 0) return null;
    const cur = this.graph.edges[this.currentEdge], twin = this.graph.edges[cur.twin];
    return this.jump(cur.twin, clamp(cur.length - this.along, Math.min(6, twin.length * 0.15), Math.max(0, twin.length * 0.45)), carW);
  }

  private continues(a: TourEdge | undefined,b: TourEdge | undefined) {
    return !!a && !!b && a.to===b.from && a.roadId===b.roadId && a.twin!==b.id &&
      b.turnLane?.(0)!==undefined;
  }

  protected sampleChain(s: number, carW: number, out: Pose2D): Pose2D {
    const cur = this.graph.edges[this.currentEdge];
    const n = this.graph.edges[this.nextEdge];
    const plan=this.pocket;
    if (plan.length && plan[0]===n) {
      // Follow the original road stations through the cuts. The last
      // two legs use the same rounded turn on both sides of the node.
      const approach=plan[plan.length-2], exit=plan[plan.length-1];
      let leg=cur, prev=this.graph.edges[this.previousEdge], i=0;
      while (i<plan.length && s>leg.length) {
        s-=leg.length; prev=leg; leg=plan[i++];
      }
      if (i<plan.length-1 && sideTurn(approach,exit)) {
        let local=s-leg.length;
        for (let j=i;j<plan.length-2;j++) local-=plan[j].length;
        const lane=approach.approachLane?.(local);
        if (lane!==undefined) return sampleEdge(leg,s,lane,out);
      }
      return sampleLane(leg,s,carW,out,prev,plan[i],this.followingTurn);
    }
    if (s <= cur.length || !n) return sampleLane(cur,s,carW,out,this.graph.edges[this.previousEdge],n,this.followingTurn);
    return sampleLane(n,s-cur.length,carW,out,cur,undefined,this.followingTurn && this.continues(cur,n));
  }

  currentProjection(x: number, z: number): EdgeProjection | null {
    return this.currentEdge < 0 ? null : projectOnEdge(this.graph.edges[this.currentEdge], x, z, this.pr);
  }

  stepControl(v: TourVehicleState, signalStopDist: number, out: TourDriveCommand): TourDriveCommand {
    out.throttle = out.steer = out.targetSpeed = 0; out.handbrake = out.turnaroundReady = false;
    if (this.currentEdge < 0) return out;
    let cur = this.graph.edges[this.currentEdge], p = projectOnEdge(cur, v.x, v.z, this.pr);
    const prevAlong = this.along;
    this.along = p.s;
    if (this.showcaseMode && cur.showcaseStops.length) {
      const lo = Math.min(prevAlong, p.s) - 12, hi = Math.max(prevAlong, p.s) + 12;
      for (const st of cur.showcaseStops) {
        if (st.s >= lo && st.s <= hi) this.visitedShowcaseIds.add(st.id);
      }
    }
    if (this.nextEdge === this.currentEdge && prevAlong > cur.length * 0.75 && p.s < cur.length * 0.25) {
      this.setEdge(this.nextEdge, p.s); cur = this.graph.edges[this.currentEdge]; p = projectOnEdge(cur, v.x, v.z, this.pr); this.along = p.s;
    } else if (this.nextEdge >= 0 && this.nextEdge !== this.currentEdge && cur.length - p.s < 8) {
      const n = this.graph.edges[this.nextEdge], np = projectOnEdge(n, v.x, v.z, this.pr2);
      // On the same straight approach an early handoff clamps the
      // projection to the next piece and jumps the steering lookahead.
      if (this.pocket[0]===n ? p.s>=cur.length-.001 :
          cur.length - p.s < 3.5 || (np.dist + 1.2 < p.dist && np.s < n.length * 0.5)) {
        this.setEdge(this.nextEdge, np.s); cur = this.graph.edges[this.currentEdge]; p = projectOnEdge(cur, v.x, v.z, this.pr); this.along = p.s;
      }
    }
    const remain = Math.max(0, cur.length - p.s), next = this.nextEdge >= 0 ? this.graph.edges[this.nextEdge] : null;
    let target = tourEdgeCruise(cur, this.night, this.lights);
    const via=this.pocket.length && this.pocket[0]===next ? this.pocket : undefined;
    let distance=remain;
    if (via) for (let i=0;i<via.length-1;i++) distance+=via[i].length;
    const exit=via ? via[via.length-1] : next;
    const maxLook = Math.min(70, exit ? distance + exit.length : distance);
    for (let d = 10; d <= maxLook; d += 12) {
      const a = this.sampleChain(p.s + d - 6, v.halfWidth, this.pA), b = this.sampleChain(p.s + d + 6, v.halfWidth, this.pB);
      const turn = Math.abs(wrapAngle(b.heading - a.heading));
      if (turn > 0.04) {
        const cornerSpeed = Math.sqrt(2 / (turn / 12));
        const approach = Math.sqrt(cornerSpeed * cornerSpeed + 2 * 1.6 * Math.max(0, d - 8));
        if (approach < target) target = approach;
      }
    }
    if (exit) {
      const approach=via ? via[via.length-2] : cur;
      const jt = Math.abs(wrapAngle(exit.startHeading - approach.endHeading));
      if (jt > 0.35) {
        const ts = clamp(9.2 - jt * 2.8, 4.6, 9.2);
        target = Math.min(target, Math.sqrt(ts * ts + 2 * 1.6 * Math.max(0, distance - 6)));
      }
    } else {
      const stopM = Math.min(18, cur.length * 0.25), turnZ = Math.min(26, cur.length * 0.35), minP = Math.min(8, cur.length * 0.25);
      target = Math.min(target, Math.sqrt(2 * 1.4 * Math.max(0, remain - stopM)));
      if (remain <= turnZ && (p.s - this.edgeStart >= minP || p.s > cur.length * 0.5) && Math.abs(v.speed) < 0.7) { out.turnaroundReady = true; out.handbrake = true; return out; }
    }
    if (Number.isFinite(signalStopDist) && signalStopDist < 50) {
      const gap = Math.max(0, signalStopDist - 3.5);
      target = Math.min(target, followSpeed(gap, 0, target));
      if (gap < 2.2) { out.throttle = v.speed > 0.15 ? -0.8 : 0; out.handbrake = true; return out; }
    }
    const goal = this.sampleChain(p.s + clamp(7 + Math.max(0, v.speed) * 0.65, 7, 17), v.halfWidth, this.tgt);
    const dist = Math.max(1.5, Math.hypot(goal.x - v.x, goal.z - v.z));
    const err = wrapAngle(hdg(v.x, v.z, goal.x, goal.z) - v.heading);
    const mu = v.surfaceName === 'washboard' ? 0.6 : v.surfaceName === 'gravel' ? 0.72 : 1;
    const lock = Math.min(v.maxSteer, Math.atan((v.wheelbase * v.gripLock * v.cornering * mu * 9.81) / Math.max(v.speed * v.speed, 4)));
    target *= 1 - 0.45 * Math.min(1, Math.abs(err) * 1.4);
    out.targetSpeed = target;
    out.steer = clamp(Math.atan2(2 * v.wheelbase * Math.sin(err), dist) / Math.max(lock, 0.08), -1, 1);
    out.throttle = clamp((target - v.speed) * 0.45, -0.85, 0.68);
    if (target < 0.3 && Math.abs(v.speed) < 0.4) { out.throttle = 0; out.handbrake = true; }
    return out;
  }
}

export type StuckReason = 'no-progress' | 'off-road' | 'wrong-way' | 'airborne' | 'edge-wall' | 'oscillating';
export const STUCK_PROGRESS_TIME = 8, STUCK_PROGRESS_MIN = 3, STUCK_OFFROAD_TIME = 2.5, STUCK_OFFROAD_MARGIN = 4.5;
export const STUCK_WRONGWAY_TIME = 3.5, STUCK_WRONGWAY_COS = -0.35, STUCK_AIRBORNE_TIME = 2.5, STUCK_EDGE_TIME = 2;
export const STUCK_TRAP_TIME = 18, STUCK_TRAP_MIN = 14, MAX_SIGNAL_WAIT = 45, RECOVERY_ESCALATE_WINDOW = 30;

export interface StuckSample {
  readonly x: number; readonly z: number; readonly heading: number; readonly speed: number;
  readonly roadDist: number; readonly roadHalfWidth: number; readonly roadHeading: number;
  readonly airborne: boolean; readonly vehicleStuck: boolean; readonly waitingAtSignal: boolean;
  readonly atEdge: boolean; readonly edgeId: number;
}
export interface StuckDecision { readonly reason: StuckReason; readonly escalate: boolean; }

export class StuckDetector {
  private ax = NaN; private az = NaN; private progressTimer = 0;
  private tx = NaN; private tz = NaN; private trapTimer = 0;
  private offRoadTimer = 0; private wrongWayTimer = 0; private airborneTimer = 0;
  private edgeTimer = 0; private signalTimer = 0; private clk = 0;
  private lastAt = -Infinity; private lastEdge = -1; private sameEdgeRecoveries = 0;

  reset(x?: number, z?: number): void {
    this.ax = this.tx = x ?? NaN; this.az = this.tz = z ?? NaN;
    this.progressTimer = this.trapTimer = this.offRoadTimer = this.wrongWayTimer = this.airborneTimer = this.edgeTimer = this.signalTimer = 0;
  }

  tick(dt: number, s: StuckSample): StuckDecision | null {
    if (!(dt > 0) || !Number.isFinite(dt)) return null;
    this.clk += dt;
    if (!Number.isFinite(this.ax)) { this.ax = this.tx = s.x; this.az = this.tz = s.z; }
    this.signalTimer = s.waitingAtSignal ? this.signalTimer + dt : 0;
    const excusedWait = s.waitingAtSignal && this.signalTimer < MAX_SIGNAL_WAIT;
    if (Math.hypot(s.x - this.ax, s.z - this.az) >= STUCK_PROGRESS_MIN) { this.ax = s.x; this.az = s.z; this.progressTimer = 0; }
    else if (!excusedWait) this.progressTimer += dt;
    if (Math.hypot(s.x - this.tx, s.z - this.tz) >= STUCK_TRAP_MIN) { this.tx = s.x; this.tz = s.z; this.trapTimer = 0; }
    else if (!excusedWait) this.trapTimer += dt;
    this.offRoadTimer = s.roadDist > s.roadHalfWidth + STUCK_OFFROAD_MARGIN ? this.offRoadTimer + dt : 0;
    this.wrongWayTimer = Math.cos(wrapAngle(s.heading - s.roadHeading)) < STUCK_WRONGWAY_COS ? this.wrongWayTimer + dt : 0;
    this.airborneTimer = s.airborne || s.vehicleStuck ? this.airborneTimer + dt : 0;
    this.edgeTimer = s.atEdge ? this.edgeTimer + dt : 0;

    let reason: StuckReason | null = null;
    if (this.airborneTimer >= STUCK_AIRBORNE_TIME) reason = 'airborne';
    else if (this.edgeTimer >= STUCK_EDGE_TIME) reason = 'edge-wall';
    else if (this.offRoadTimer >= STUCK_OFFROAD_TIME) reason = 'off-road';
    else if (this.wrongWayTimer >= STUCK_WRONGWAY_TIME) reason = 'wrong-way';
    else if (this.progressTimer >= STUCK_PROGRESS_TIME) reason = 'no-progress';
    else if (this.trapTimer >= STUCK_TRAP_TIME) reason = 'oscillating';
    if (!reason) return null;

    const rep = s.edgeId === this.lastEdge && this.clk - this.lastAt <= RECOVERY_ESCALATE_WINDOW;
    this.sameEdgeRecoveries = rep ? this.sameEdgeRecoveries + 1 : 1;
    this.lastAt = this.clk; this.lastEdge = s.edgeId;
    const escalate = this.sameEdgeRecoveries >= 2 || reason === 'edge-wall' || reason === 'oscillating';
    this.reset();
    return { reason, escalate };
  }
}

export type TourCameraShot = 'chase' | 'high' | 'side' | 'seat';
export const TOUR_CHASE_HOLD = 30, TOUR_ALT_HOLD = 13, TOUR_BLEND_SECONDS = 2.4;

export class TourCameraDirector {
  shot: TourCameraShot = 'chase';
  previous: TourCameraShot = 'chase';
  blend = 1;
  sideDir: -1 | 1 = 1;
  private el = 0;
  private idx = 0;

  constructor(private readonly pinnedView: 'chase' | 'seat' | null = null) {
    if (pinnedView) this.shot = this.previous = pinnedView;
  }
  reset(): void { this.shot = this.previous = this.pinnedView ?? 'chase'; this.blend = 1; this.el = 0; }

  update(dt: number, houses: number, houseSide: -1 | 0 | 1): void {
    if (this.pinnedView) {
      this.shot = this.pinnedView;
      this.previous = this.pinnedView;
      this.blend = 1;
      return;
    }
    if (!(dt > 0)) return;
    if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / TOUR_BLEND_SECONDS);
    this.el += dt;
    if (this.el < (this.shot === 'chase' ? TOUR_CHASE_HOLD : TOUR_ALT_HOLD)) return;
    this.el = 0; this.previous = this.shot;
    if (this.shot !== 'chase') this.shot = 'chase';
    else {
      const order: readonly TourCameraShot[] = houses >= 2 ? ['side', 'high', 'seat'] : ['high', 'seat'];
      this.shot = order[this.idx++ % order.length];
      if (this.shot === 'side') this.sideDir = houseSide === 0 ? (this.idx % 2 === 0 ? -1 : 1) : (-houseSide as -1 | 1);
    }
    this.blend = this.shot === 'seat' || this.previous === 'seat' ? 1 : 0;
  }
}
