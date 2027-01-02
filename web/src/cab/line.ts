/**
 * The line that the self-driving cab follows: one point for each metre of road, in the right lane, with the speed for it.
 * A route (route.ts) becomes one line for each stretch between two turns round. No DOM and no three.js.
 */
import { fitReeves } from './lanes';
import { TourPlanner, projectOnEdge, sampleEdge, type Pose2D, type TourEdge } from '../tour-rules';
import { cruiseSpeed } from '../speed-profile';
import { approachSpeed, curbAt, type CabNetwork, type Leg, type Route } from './route';

export interface LinePoint {
  x: number; z: number; heading: number;
  /** The fastest safe speed here, m/s: the legal speed, the bend, and the stop ahead. */
  speed: number;
  /** The edge below, and metres right of its centre line. */
  readonly edge: number; readonly half: number; side: number;
  /** Signed step to a second through lane, where the divider is dashed. */
  readonly across?: number;
}
/** A junction where the cab gives way. `stop`: it comes to rest first (a stop sign, or the end of a side street). */
export interface GiveWay { readonly bar: number; readonly at: number; readonly x: number; readonly z: number; readonly stop: boolean; readonly left: boolean; readonly node: number }
export interface DriveLine {
  readonly pts: LinePoint[];
  /** Metres from the start of the line to each point. */
  readonly along: number[];
  /** Where the cab stops on this line, metres. The points after it only aim the wheels. */
  readonly end: number;
  readonly finish: 'curb' | 'round' | 'exit';
  readonly giveWays: GiveWay[];
  readonly merges: { at: number; x: number; z: number; ring?: { edges: TourEdge[]; bar: number } }[];
  /** The leg (index in the route) below each point. */
  readonly legs: readonly Leg[];
}
export interface CabBody { readonly halfWidth: number; readonly halfLength: number; readonly wheelbase: number; readonly maxSteer: number }

/** Sideways comfort and braking, m/s². */
export const SIDE_PULL = 1.9, EASY_BRAKE = 1.7;
/** Metres of line past the stop, so the steering still has a point to aim at. */
const OVERRUN = 8;
const PULL_IN = 24, PULL_OUT = 20;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** The tour's planner with the cab's route in place of the tour's own choice of roads. It only samples lanes here. */
class LanePlanner extends TourPlanner {
  at = 0;
  constructor(private readonly net: CabNetwork, readonly route: readonly number[]) { super(net.graph, false, false); }
  protected override fork(): TourPlanner { const copy = new LanePlanner(this.net, this.route); copy.at = this.at; return copy; }
  override chooseNextEdge(edgeId: number): number {
    const i = this.route.indexOf(edgeId, this.at);
    if (i < 0) return -1;
    this.at = i;
    return this.route[i + 1] ?? -1;
  }
  lane(s: number, halfWidth: number): Pose2D { return this.sampleChain(s, halfWidth, { x: 0, z: 0, heading: 0 }); }
}

/** Split a route at its turns round, and draw a line for each part. */
export function driveLines(net: CabNetwork, route: Route, body: CabBody): DriveLine[] {
  const parts: Leg[][] = [[]];
  for (const leg of route.legs) { parts[parts.length - 1].push(leg); if (leg.round) parts.push([]); }
  return parts.filter(p => p.length).map((legs, i, all) => {
    const prior = i ? parts[i-1].at(-1)?.edge : route.startRound ? net.graph.edges[legs[0].edge].twin : undefined;
    return driveLine(net, legs, body, i < all.length - 1 ? 'round' : route.curb.exit ? 'exit' : 'curb', prior);
  });
}

export function driveLine(net: CabNetwork, legs: readonly Leg[], body: CabBody, finish: 'curb' | 'round' | 'exit', previous = -1): DriveLine {
  const { edges } = net.graph, ids = legs.map(l => l.edge), planner = new LanePlanner(net, ids);
  let pts: LinePoint[] = [];
  const giveWays: { i: number; crossing: TourEdge[]; ring?: TourEdge[]; way: Omit<GiveWay, 'at' | 'bar'> }[] = [];
  // First point index of each leg, moved when a corner is cut short.
  for (let k = 0; k < legs.length; k++) {
    const leg = legs[k], e = edges[leg.edge], start = pts.length;
    planner.at = k;
    planner.setEdge(e.id, 0);
    const last = k === legs.length - 1, steps = Math.max(1, Math.round(leg.to - leg.from));
    for (let i = k && legs[k - 1].to === edges[legs[k - 1].edge].length ? 1 : 0; i <= steps; i++) {
      const s = leg.from + (leg.to - leg.from) * i / steps;
      let p = planner.lane(s, body.halfWidth);
      if (last && finish === 'curb') {
        // Leave the lane for the curb over the last metres.
        const t = smooth(1 - (leg.to - 4 - s) / Math.min(PULL_IN, Math.max(8, leg.to - leg.from - 4)));
        if (t > 0) {
          const q = sampleEdge(e, s, curbAt(e, e.curbAtEdge && e.parallelLane ? leg.to : s, body.halfWidth), { x: 0, z: 0, heading: 0 });
          p = { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, heading: p.heading };
        }
      }
      const lane = e.throughLane?.(s), parallel = e.parallelLane?.(s);
      const across = parallel !== undefined && lane !== undefined && Math.abs(parallel - lane) >= 3 ? parallel - lane : undefined;
      pts.push({ ...p, across, speed: cruiseSpeed(e, approachSpeed(net, legs[k-1]?.edge ?? previous, e.id, s, leg.from)), edge: e.id, half: e.halfWidth, side: 0 });
    }
    if (k) {
      const before = edges[legs[k - 1].edge], turn = wrap(e.startHeading - before.endHeading);
      const way = priority(net, before, e, turn);
      if (way) giveWays.push({ i: start, crossing: way.crossing, ring: way.ring, way: { stop: way.stop, left: way.left, x: e.pts[0][0], z: e.pts[0][1], node: e.from } });
      if (start > 1 && pts.length > start + 1) {
        const size = pts.length, kept = roundCorner(pts, start, turn, before, e, body);
        for (const g of giveWays) if (g.i > kept) g.i += pts.length - size;
      }
    }
  }
  const slips = fitReeves(pts, net.graph);
  pts = ease(pts);
  const end = pts[pts.length - 1], aim = heading(pts, pts.length - 1);
  const along = measure(pts), stop = along[along.length - 1];
  for (let m = 1; m <= OVERRUN; m++) { pts.push({ ...end, x: end.x + Math.sin(aim) * m, z: end.z - Math.cos(aim) * m }); along.push(stop + m); }
  for (let i = 0; i < pts.length; i++) pts[i].heading = heading(pts, i);
  place(net, pts);
  // The existing crossing detector owns navigation. Aim through the gate without braking for a curb.
  const through = finish === 'exit';
  limits(pts, along, through ? Infinity : stop);
  const merges: DriveLine['merges'] = slips.map(({ index }) => ({ at: along[index], x: pts[index].x, z: pts[index].z }));
  for (const { i, way, ring } of giveWays) {
    if (ring) {
      const k = Math.min(i, along.length - 1);
      // The angle of the approach determines where the front corner
      // would enter the circulating lane.
      const bar = stopBar(pts, along, k, along[k], body, ring);
      merges.push({ at: along[k], x: way.x, z: way.z, ring: { edges: ring, bar } });
    }
  }
  const ordinary = giveWays.filter(g => !g.ring && !slips.some(s => s.node === g.way.node));
  return { pts, along, end: through ? stop + OVERRUN : stop, finish, legs, merges,
    giveWays: ordinary.map(({ i, crossing, way }) => {
      i = Math.min(i, along.length - 1);
      const wide = Math.max(3, ...net.graph.nodes[way.node].outEdges.map(id => edges[id].halfWidth));
      const bar = Math.max(body.halfLength + .5, along[i] - Math.min(wide, 8) - 1.2);
      return { ...way, at: along[i], bar: way.stop ? stopBar(pts, along, i, bar, body, crossing) : bar };
    }) };
}

// At a skew junction the front corner can reach the through lane well
// before the centre of the bumper. Find room along the actual approach.
function stopBar(pts: LinePoint[], along: number[], i: number, bar: number, body: CabBody, crossing: TourEdge[]): number {
  const projection = { x: 0, z: 0, s: 0, dist: 0, heading: 0, side: 0 };
  // Bound the search to the approach. At a very short start there
  // may be no room left, so take the earliest available stop.
  const first = Math.max(.5, along[i] - 32);
  while (i > 0 && along[i - 1] >= bar - body.halfLength) i--;
  for (; i >= 0 && along[i] >= first; i--) {
    const p = pts[i], s = Math.sin(p.heading), c = Math.cos(p.heading);
    const x = p.x + s * body.halfLength, z = p.z - c * body.halfLength;
    const clear = crossing.every(e => [-body.halfWidth, body.halfWidth].every(w =>
      projectOnEdge(e, x + c * w, z + s * w, projection).dist >= e.halfWidth + .5));
    if (clear) return Math.min(bar, along[i] + body.halfLength);
  }
  return Math.min(bar, first + body.halfLength);
}

// Follow the reverse edges of the same one-way road. Only a closed
// loop has priority over every approach, regardless of road class.
function enteringRing(net: CabNetwork, from: TourEdge, to: TourEdge): TourEdge[] | undefined {
  const { nodes, edges } = net.graph;
  if (from.roadId === to.roadId || !edges[to.twin].wrongWay) return;
  const ring: TourEdge[] = [];
  let node = to.from;
  for (;;) {
    const back = nodes[node].outEdges.map(id => edges[id]).find(e => e.roadId === to.roadId && e.wrongWay);
    if (!back || ring.includes(back)) return;
    ring.push(back);
    if (back.twin === to.id) return ring;
    node = back.to;
  }
}

/** Who goes first where the route leaves `from` for `to`. Null: the cab has the road. */
function priority(net: CabNetwork, from: TourEdge, to: TourEdge, turn: number): { stop: boolean; left: boolean; crossing: TourEdge[]; ring?: TourEdge[] } | null {
  const others = net.graph.nodes[to.from].outEdges.map(id => net.graph.edges[id]).filter(e => e.id !== to.id && e.id !== from.twin);
  if (!others.length) return null;
  const same = (a: TourEdge, b: TourEdge) => a.roadId === b.roadId || a.roadName !== null && a.roadName === b.roadName;
  const ring = enteringRing(net, from, to);
  if (ring) return { stop: false, left: false, crossing: [], ring };
  const main = Math.min(to.kind, ...others.map(e => e.kind));
  // A through road crosses here, and the cab comes from a smaller street or from the end of one.
  const crossing = [to, ...others].filter((a, i, all) => !same(a, from) && a.kind <= from.kind && all.some((b, j) => j !== i && same(a, b)));
  const through = crossing.length > 0, left = turn < -.5;
  if (through && (from.kind > main || !same(from, to))) return { stop: true, left, crossing };
  // Straight on over a street of the same rank: no stop, but look first. A left turn lets the other lane go.
  return left || through ? { stop: false, left, crossing } : null;
}

export const heading = (pts: readonly LinePoint[], i: number): number => {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  return Math.hypot(b.x - a.x, b.z - a.z) < 1e-6 ? a.heading : Math.atan2(b.x - a.x, a.z - b.z);
};
function measure(pts: readonly LinePoint[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return out;
}

/** The lane lines of two streets end at the map node, metres apart. Join them with one arc. Returns the index where it starts. */
function roundCorner(pts: LinePoint[], start: number, turn: number, a: TourEdge, b: TourEdge, body: CabBody): number {
  const p = pts[start - 1], q = pts[start], jump = Math.hypot(q.x - p.x, q.z - p.z);
  const h0 = heading(pts, Math.max(1, start - 2)), h1 = heading(pts, Math.min(pts.length - 2, start + 1));
  // The tour's own surveyed turn already joins them.
  if (jump < 1.8 && Math.abs(wrap(h1 - h0)) < .5) return start;
  const first = Math.max(0, pts.findIndex(o => o.edge === a.id)), from = Math.max(first, lastRun(pts, start)), room = Math.floor((start - from) * .9), ahead = Math.floor((pts.length - start) * .9);
  let before = 6, after = 6;
  const sin = Math.sin(wrap(h1 - h0));
  if (Math.abs(turn) > .35 && Math.abs(sin) > .25) {
    // Where the two lanes cross, along each of them.
    const dx = q.x - p.x, dz = q.z - p.z, f0 = [Math.sin(h0), -Math.cos(h0)], f1 = [Math.sin(h1), -Math.cos(h1)];
    const t0 = (dx * f1[1] - dz * f1[0]) / (f0[0] * f1[1] - f0[1] * f1[0]), t1 = (dx * f0[1] - dz * f0[0]) / (f0[0] * f1[1] - f0[1] * f1[0]);
    const tight = body.wheelbase / Math.tan(body.maxSteer) + .5, half = Math.tan(Math.min(2.2, Math.abs(turn)) / 2);
    const radius = turn > 0 ? rightTurn(tight, half, curbRoom(a, p, h0), curbRoom(b, q, h1), body.halfWidth)
      : Math.max(tight, 6.2 + Math.max(0, (Math.min(a.halfWidth, 6) + Math.min(b.halfWidth, 6) - 6) * .55)), run = Math.min(radius * half, 14);
    before = Math.round(run - t0); after = Math.round(run + t1);
  } else before = after = Math.round(Math.min(14, 5 + jump * 3));
  const i0 = start - 1 - Math.max(1, Math.min(room, before)), i1 = start + Math.max(1, Math.min(ahead, after));
  const A = pts[Math.max(0, i0)], B = pts[Math.min(pts.length - 1, i1)];
  const hA = heading(pts, Math.max(1, i0)), hB = heading(pts, Math.min(pts.length - 2, i1)), d = Math.hypot(B.x - A.x, B.z - A.z);
  // Handles that make a circle's arc for a square turn, and a gentle S for a small side step.
  const bend = Math.abs(wrap(hB - hA)), reach = bend > .2 ? d / (3 * Math.cos(bend / 4) ** 2) : d * .4;
  const n = Math.max(2, Math.round(d * (1 + bend * .08))), arc: LinePoint[] = [];
  for (let i = 1; i < n; i++) {
    const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t, own = t < .5 ? A : B;
    arc.push({ ...own,
      x: w0 * A.x + w1 * (A.x + Math.sin(hA) * reach) + w2 * (B.x - Math.sin(hB) * reach) + w3 * B.x,
      z: w0 * A.z + w1 * (A.z - Math.cos(hA) * reach) + w2 * (B.z + Math.cos(hB) * reach) + w3 * B.z });
  }
  const cut = Math.max(0, i0) + 1;
  const short = start - lastRun(pts, start) < 26;   // counted before the corner replaces these points
  pts.splice(cut, Math.min(pts.length - 1, i1) - cut, ...arc);
  if (turn > .6) swingOut(pts, cut, cut + arc.length, Math.min(short ? SWING_OUT / 2 : SWING_OUT, Math.max(0, laneRoom(a, p, h0, body)), Math.max(0, laneRoom(b, q, h1, body))));
  return cut;
}
/** Metres from the lane line to the right-hand edge of its street. */
function curbRoom(e: TourEdge, p: LinePoint, way: number): number {
  const along = e.pts.length - 1;
  let best = Infinity, side = 0;
  for (let i = 0; i < along; i++) {
    const [ax, az] = e.pts[i], [bx, bz] = e.pts[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / l2)), ex = p.x - ax - dx * t, ez = p.z - az - dz * t, d = ex * ex + ez * ez;
    if (d < best) { best = d; side = ex * Math.cos(way) + ez * Math.sin(way); }
  }
  return Math.max(1, e.halfWidth - side);
}
/** The widest right turn that keeps the side of the cab off the corner of the two streets. `half` is the tangent of half the
 * turn; the lanes cross at 0,0, the first lane runs to -y, and its street's edge is `a` to the right. */
function rightTurn(tight: number, half: number, a: number, b: number, carHalf: number): number {
  const angle = 2 * Math.atan(half), sin = Math.sin(angle), cos = Math.cos(angle);
  // The corner: `a` right of the first lane and `b` right of the second.
  const kx = a, ky = sin > .05 ? (b - a * cos) / sin : b;
  for (let r = 12; r > tight; r -= .2) if (Math.hypot(r - kx, r * half - ky) <= r - carHalf + CORNER_CUT) return r;
  return tight;
}
/** The side of the cab may pass this far inside the sharp corner of two streets, metres. None: some corners have a wall. */
const CORNER_CUT = 0;
/** A tight right turn starts and ends a little to the left, inside the cab's own half of the street, metres. In a short
 * street between two corners the two turns share it. */
const SWING_OUT = .5;
/** Metres from the left side of a cab in its lane to the centre line. */
const laneRoom = (e: TourEdge, p: LinePoint, way: number, body: CabBody): number => e.halfWidth - curbRoom(e, p, way) - body.halfWidth;
function swingOut(pts: LinePoint[], from: number, to: number, by: number): void {
  const RAMP = 9, moved = pts.slice(Math.max(0, from - RAMP), to + RAMP).map((_, k) => {
    const i = Math.max(0, from - RAMP) + k, h = heading(pts, i), w = by * smooth((i - from + RAMP) / RAMP) * smooth((to + RAMP - i) / RAMP);
    return { i, x: pts[i].x - Math.cos(h) * w, z: pts[i].z - Math.sin(h) * w };
  });
  for (const m of moved) { pts[m.i].x = m.x; pts[m.i].z = m.z; }
}
/** First index of the unbroken run of points on the edge just before `start`. */
function lastRun(pts: readonly LinePoint[], start: number): number {
  const edge = pts[start - 1].edge;
  let i = start - 1;
  while (i > 0 && pts[i - 1].edge === edge) i--;
  return i;
}

/** Round the small kinks of the map line. The ends stay. */
function ease(pts: LinePoint[]): LinePoint[] {
  for (let pass = 0; pass < 4; pass++) {
    let px = pts[0].x, pz = pts[0].z;
    for (let i = 1; i < pts.length - 1; i++) {
      const { x, z } = pts[i];
      pts[i].x = (px + 2 * x + pts[i + 1].x) / 4; pts[i].z = (pz + 2 * z + pts[i + 1].z) / 4;
      px = x; pz = z;
    }
  }
  return pts;
}

/** Keep each point's distance right of its street's centre line, for the room beside it. */
function place(net: CabNetwork, pts: LinePoint[]): void {
  // Bound groups of segments once. Start with the last match, then
  // discard only boxes that cannot contain a nearer segment. This also
  // works at hairpins and when a route uses the same edge twice.
  const size = 24;
  let edge = -1, last = 1;
  const boxes: number[][] = [];
  for (const p of pts) {
    const e = net.graph.edges[p.edge];
    if (edge !== e.id) {
      edge = e.id; last = 1; boxes.length = 0;
      for (let i = 1; i < e.pts.length; i += size) {
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        for (let j = i - 1; j < Math.min(i + size, e.pts.length); j++) {
          const [x, z] = e.pts[j];
          box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z);
          box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z);
        }
        boxes.push(box);
      }
    }
    let best = Infinity;
    const test = (i: number) => {
      const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
      const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (l * l))), ex = p.x - ax - dx * t, ez = p.z - az - dz * t, d = ex * ex + ez * ez;
      if (d < best || d === best && i < last) { best = d; last = i; p.side = (ex * -dz + ez * dx) / l; }
    };
    test(last);
    for (let j = 0; j < boxes.length; j++) {
      const b = boxes[j];
      const dx = Math.max(0, b[0] - p.x, p.x - b[2]), dz = Math.max(0, b[1] - p.z, p.z - b[3]);
      if (dx * dx + dz * dz > best + 1e-9) continue;
      for (let i = j * size + 1; i < Math.min((j + 1) * size + 1, e.pts.length); i++) test(i);
    }
  }
}

/** Slow for each bend, then work back from every slow place so that the cab brakes in time. */
export function limits(pts: LinePoint[], along: readonly number[], stop: number): void {
  const SPAN = 3;
  for (let i = 0; i < pts.length; i++) {
    const a = Math.max(0, i - SPAN), b = Math.min(pts.length - 1, i + SPAN), run = along[b] - along[a];
    const bend = run > .5 ? Math.abs(wrap(pts[b].heading - pts[a].heading)) / run : 0;
    if (bend > .002) pts[i].speed = Math.min(pts[i].speed, Math.max(1.8, Math.sqrt(SIDE_PULL / bend)));
    if (along[i] >= stop) pts[i].speed = 0;
  }
  for (let i = pts.length - 2; i >= 0; i--)
    pts[i].speed = Math.min(pts[i].speed, Math.sqrt(pts[i + 1].speed ** 2 + 2 * EASY_BRAKE * (along[i + 1] - along[i])));
}

/** Start the line where the cab stands now: ease from its own place to the lane over the first metres. After a turn round
 * the cab is already some metres along the line, so measure from the nearest point. Returns that distance along the line. */
export function joinLine(line: DriveLine, x: number, z: number): number {
  const { pts, along } = line;
  let near = 0, best = Infinity;
  for (let i = 0; i < pts.length && along[i] < JOIN_REACH && along[i] <= line.end; i++) { const d = Math.hypot(pts[i].x - x, pts[i].z - z); if (d < best) { best = d; near = i; } }
  const from = along[near], dx = x - pts[near].x, dz = z - pts[near].z;
  if (best < .1) return from;
  // Be in the lane before the first corner. A sideways shift that goes on through a corner would cut it.
  const way = pts[Math.min(near + 2, pts.length - 1)].heading, bend = pts.findIndex((q, i) => along[i] > from + 3 && Math.abs(wrap(q.heading - way)) > .2);
  const corner = bend < 0 ? Infinity : along[bend] - 2 - from;
  const over = Math.max(4, Math.min(PULL_OUT + best * 2, Math.max(8, (line.end - from) * .7), corner));
  for (let i = 0; i < pts.length && along[i] < from + over; i++) {
    const k = 1 - smooth((along[i] - from) / over);
    pts[i].x += dx * k; pts[i].z += dz * k;
  }
  for (let i = 0; i < pts.length; i++) pts[i].heading = heading(pts, i);
  return from;
}
const JOIN_REACH = 40;

/** True when the street is wide enough to move the line `by` metres to the left from `from` to `to`, before its stop. */
export function canPass(line: DriveLine, from: number, to: number, by: number, body: CabBody): boolean {
  if (to + PASS_RAMP > line.end) return false;
  return line.pts.every((p, i) => line.along[i] < from - 1 || line.along[i] > to + 1 || p.side - by >= -(p.half - body.halfWidth - .1));
}
const PASS_RAMP = 11;
/** Shift the line past a stopped body. Negative offsets move right. */
export function passLine(line: DriveLine, from: number, to: number, by: number, ramp = PASS_RAMP, close = false): void {
  for (let i = 0; i < line.pts.length; i++) {
    const m = line.along[i], t = Math.max(0, Math.min(1, (m - from + ramp) / ramp));
    // Start a close pass with zero curvature as well as zero slope.
    const out = close ? t*t*t*(4 - 3*t) : smooth(t);
    const k = out * smooth((to + PASS_RAMP - m) / PASS_RAMP);
    if (k <= 0) continue;
    const p = line.pts[i];
    p.x -= Math.cos(p.heading) * by * k; p.z -= Math.sin(p.heading) * by * k; p.side -= by * k; p.speed = Math.min(p.speed, 4);
  }
  for (let i = 0; i < line.pts.length; i++) line.pts[i].heading = heading(line.pts, i);
}
