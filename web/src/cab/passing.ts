import { projectOnEdge, type TourEdge } from '../tour-rules';
import type { CabMotion, RoadBody, Surroundings, Trip } from './driver';
import { CURB_REACH, besideEntrance } from './route';
import { heading, type DriveLine, type LinePoint } from './line';

const RAMP = 45, SLOW_RAMP = 20;
const smooth = (m: number, ramp = RAMP) => { const t = Math.max(0, Math.min(1, m / ramp)); return t * t * (3 - 2 * t); };

/** One lane change and its return. Keep the original line until the
 * merge is clear. A moving leader may be much further on by then. */
export class Overtake {
  private home: LinePoint[];
  private returning = Infinity;
  private ramp = RAMP;
  private constructor(private line: DriveLine, private edge: TourEdge, private first: number,
    last: number, private start: number, private end: number) {
    this.home = line.pts.slice(first, last + 1);
    this.shift();
  }

  // A car can stop after an aborted pass. Use the marked lane for
  // the low-speed manoeuvre too, instead of swinging across yellow.
  static parked(line: DriveLine, edge: TourEdge, first: number, v: CabMotion,
    leader: RoadBody, around: Surroundings, until: number) {
    const by = line.pts[first].across;
    if (!by || !clear(edge,v,around.bodies,true,leader,55,true)) return;
    for (let i = first; i < line.pts.length && line.along[i] < until + 20; i++) {
      if (line.pts[i].edge !== edge.id || !line.pts[i].across) return;
    }
    const p = line.pts[first], hit = projectOnEdge(edge, p.x, p.z, { s:0, dist:0, x:0, z:0, side:0, heading:0 });
    const lane = edge.parallelLane?.(hit.s);
    return lane === undefined ? undefined : hit.side - lane;
  }

  static begin(line: DriveLine, edge: TourEdge, first: number, m: number, v: CabMotion,
    leader: RoadBody, gap: number, speed: number, around: Surroundings) {
    const p = line.pts[first];
    if (!p.across || gap > 40 || gap < 3 || speed < 1 || v.speed < 1 ||
        speed > p.speed - 4 || Math.cos(leader.heading - p.heading) < .94 ||
        gap < (v.speed - speed) * 3 + 2 || around.signal < 220) return;
    // Reserve both ramps, room to gain a full car length and a buffer
    // before any junction (including priority roads), lane drop or curb.
    const need = 2 * RAMP + (gap + 22) * p.speed / (p.speed - speed) + 28;
    // Reserve at normal speed. If the leader changes pace we may
    // finish more slowly within the same dashed section.
    let last = first, reserve = Infinity;
    while (last + 1 < line.pts.length && line.along[last + 1] < line.end - 8) {
      const q = line.pts[last + 1];
      if (q.edge !== p.edge || !q.across || q.across * p.across <= 0) break;
      if (q.speed < speed + 3) reserve = Math.min(reserve, line.along[last]);
      last++;
    }
    const end = line.along[last] - 8;
    if (Math.min(reserve, end, line.end - 40) - m < need + 10 || !clear(edge, v, around.bodies, true, leader, Math.max(220, need))) return;
    return new Overtake(line, edge, first, last, m, end);
  }

  /** Limit speed on the ramps. If the old lane is occupied, wait short
   * of its taper with room left for the complete return. */
  update(m: number, v: CabMotion, around: Surroundings): number | null {
    if (m >= this.returning + this.ramp) return null;
    // A car can come into view during the outward move. Abandon it
    // while still in the original lane and with room to stop in it.
    // At rest the ordinary parked-car handler can take over.
    if (this.returning === Infinity && m - this.start < RAMP / 2 &&
        (v.speed < .25 || !clear(this.edge, v, around.bodies, true, null, Math.min(220, this.end - m)) &&
          clear(this.edge, v, around.bodies, false, null, 6 + v.speed ** 2 / 10))) {
      this.returning = m;
      this.shift();
    }
    if (this.returning === Infinity && m >= this.start + RAMP &&
        clear(this.edge, v, around.bodies, false, null, RAMP + 20)) {
      this.ramp = Math.max(SLOW_RAMP, Math.min(RAMP, this.end - m));
      this.returning = m;
      this.shift();
    }
    if (this.returning === Infinity) return Math.min(m < this.start + RAMP ? 12 : Infinity,
      Math.sqrt(3.4 * Math.max(0, this.end - SLOW_RAMP - m)));
    return this.returning < this.start + RAMP ? 8 : 13 * this.ramp / RAMP;
  }

  /** The leader parked near our destination. If this lane goes all
   * the way to the stop, finish here instead of trying to merge back. */
  finishOutside(m: number, trip: Trip) {
    const { line, edge } = this, { curb, want } = trip;
    if (this.returningHome || line.finish !== 'curb' || curb.edge !== edge.id ||
        m < this.end - RAMP || line.end - m > 80) return;
    const lane = edge.parallelLane?.(curb.s);
    const home = edge.throughLane?.(curb.s);
    if (lane === undefined || home === undefined || lane <= home) return;
    // The first part is already shifted. Extend the same offset through
    // the last metres and the steering points beyond the stop.
    const tail = line.pts.slice(this.first + this.home.length);
    if (tail.some(p => p.edge !== edge.id || !p.across || p.across < 0)) return;
    const by = lane - home;
    const x = curb.x + Math.cos(curb.heading)*by, z = curb.z + Math.sin(curb.heading)*by;
    const distance = Math.hypot(x-want.x,z-want.z);
    if (distance > (want.reach ?? CURB_REACH) || !besideEntrance(want, x, z)) return;
    this.home.push(...tail);
    this.shift();
    return { ...curb, x, z, distance };
  }

  /** If the cab has stopped during a return, keep the planned line
   * but release it to the ordinary obstruction handler. */
  get returningHome() { return Number.isFinite(this.returning); }

  private shift() {
    const { pts, along } = this.line;
    for (let k = 0; k < this.home.length; k++) {
      const i = this.first + k, p = this.home[k], m = along[i];
      const by = p.across! * smooth(Math.min(m, this.returning) - this.start) * (1 - smooth(m - this.returning, this.ramp));
      pts[i] = { ...p, x: p.x + Math.cos(p.heading) * by, z: p.z + Math.sin(p.heading) * by, side: p.side + by };
    }
    for (let i = this.first; i < this.first + this.home.length; i++) pts[i].heading = heading(pts, i);
  }
}

// Project both lanes on the same road, including cars behind the start
// of this trip. Look through the bend instead of using a tangent ray.
function clear(edge: TourEdge, v: CabMotion, bodies: readonly RoadBody[], out: boolean, leader: RoadBody | null, reach: number, parked = false) {
  const hit = { s: 0, dist: 0, side: 0, x: 0, z: 0, heading: 0 };
  const here = projectOnEdge(edge, v.x, v.z, hit).s;
  for (const b of bodies) {
    if (b === leader) continue;
    const p = projectOnEdge(edge, b.x, b.z, hit), sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    const gap = p.s - here + (b.x - p.x) * sin - (b.z - p.z) * cos;
    const speed = b.vx * sin - b.vz * cos, across = b.vx * cos + b.vz * sin;
    const guide = out ? edge.parallelLane : edge.throughLane;
    const lane = guide?.(p.s) ?? guide?.(here);
    if (lane === undefined) return false;
    const side = p.side - lane, width = 1.45 + b.halfWidth + b.halfLength * Math.abs(Math.sin(b.heading - p.heading));
    const ahead = out ? reach : Math.min(reach, RAMP + 14);
    // Allow for braking on both ramps. A car fast enough to catch
    // the cab on the way back also occupies the passing lane.
    const seconds = out ? 15 : 5;
    const closing = Math.max(0, speed - Math.min(v.speed, out ? 12 : 8));
    const tail = !out && Math.abs(speed) < .4 ? 6 : 16;
    if (gap < -tail - b.halfLength - closing * seconds ||
        gap > ahead + b.halfLength + Math.max(0, -speed) * seconds) continue;
    if (Math.abs(side) <= width || side * across < 0 && Math.abs(side) < width + Math.abs(across) * 4) return false;
    // From rest the cab needs longer to get back. Keep both lanes
    // clear of crossing traffic and wrong-way cars for the whole pass.
    if (parked && (speed < 0 || Math.abs(across) > .01)) {
      const home = edge.throughLane?.(p.s) ?? edge.throughLane?.(here);
      if (home === undefined) return false;
      // A follower already in our lane and moving away from the
      // outside lane stays behind the obstruction.
      if (gap < -b.halfLength && speed > 0 && Math.abs(p.side-home) <= width && across*(lane-home) <= 0) continue;
      // Compare lateral travel only while the body can be alongside
      // the manoeuvre. A road behind us may bend before it joins ours.
      const start = -b.halfLength - 3, end = reach + b.halfLength;
      const enter = Math.max(0, speed > 0 ? (start-gap)/speed : speed < 0 ? (end-gap)/speed : 0);
      const leave = Math.min(seconds, speed > 0 ? (end-gap)/speed : speed < 0 ? (start-gap)/speed : seconds);
      const a = p.side + across*enter, bSide = p.side + across*leave;
      if (enter <= leave && Math.max(a,bSide) >= Math.min(home,lane)-width &&
          Math.min(a,bSide) <= Math.max(home,lane)+width) return false;
    }
    // Do not pull out to pass a queue.
    if (leader && gap > 0 && gap < reach && Math.abs(p.side - (edge.throughLane?.(p.s) ?? 0)) < width) return false;
  }
  return true;
}
