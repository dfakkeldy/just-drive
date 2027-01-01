import type { RoadBody } from './driver';
import { joinLine, type DriveLine } from './line';
import type { Vehicle, GuidedPose } from '../vehicle';

export const CRAZY_SPEED = 200 / 3.6;
type Point = { x: number; z: number; heading: number };
const blend = (m: number) => { const t = Math.max(0, Math.min(1, m)); return t * t * (3 - 2 * t); };

/** Join the two headings at a turn round, or at the ends of an unbaked map seam. */
function link(a: Point, b: Point): Point[] {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const handle = length * (Math.cos(b.heading - a.heading) < -.5 ? .65 : .33);
  const steps = Math.max(6, Math.ceil(length * 1.5)), points = [{ x: a.x, z: a.z, heading: a.heading }];
  for (let i = 1; i < steps; i++) {
    const t = i / steps, s = 1 - t, f = blend(t), h = 3 * s * t * handle;
    const x = a.x + f * (b.x - a.x) + h * (s * Math.sin(a.heading) - t * Math.sin(b.heading));
    const z = a.z + f * (b.z - a.z) - h * (s * Math.cos(a.heading) - t * Math.cos(b.heading));
    points.push({ x, z, heading: Math.atan2(x - points[i-1].x, points[i-1].z - z) });
  }
  points.push(b);
  return points;
}

/** Walk the ordered samples. Never search ahead for the nearest road on a loop. */
export class CrazyLine {
  private next = 0;
  private passingUntil = 0;
  private readonly last: number;
  done = false;
  constructor(readonly line: DriveLine, start: number) {
    this.last = line.along.lastIndexOf(line.end);
    while (this.next < this.last && line.along[this.next] <= start) this.next++;
  }
  get along() { return this.line.along[Math.max(0, this.next - 1)]; }

  ahead(at: Point) {
    let i = this.next;
    while (i < this.last && this.line.along[i] < this.along + 12) i++;
    const q = this.line.pts[i];
    return Math.hypot(q.x - at.x, q.z - at.z) > 1 ? Math.atan2(q.x - at.x, at.z - q.z) : at.heading;
  }

  /** Predict the meeting point on the curved lane. Reserve the way back
   * before the next junction and favour the second marked through lane. */
  look(bodies: readonly RoadBody[]): void {
    if (!bodies.length || this.along < this.passingUntil) return;
    const { pts, along } = this.line;
    const start = this.next;
    for (let i = start; i < this.last && along[i] - this.along < 150; i += 2) {
      const p = pts[i], gap = along[i] - this.along, t = gap / CRAZY_SPEED;
      const sin = Math.sin(p.heading), cos = Math.cos(p.heading);
      const leader = bodies.find(b => {
        const x = b.x + b.vx * t - p.x, z = b.z + b.vz * t - p.z;
        return Math.cos(b.heading - p.heading) > .75 && Math.abs(x * cos + z * sin) < b.halfWidth + 1 &&
          Math.abs(x * sin - z * cos) < b.halfLength + 2;
      });
      if (!leader) continue;
      const by = p.across ?? -Math.min(3, p.side + p.half - 1.1);
      if (Math.abs(by) < 1.1 + leader.halfWidth || gap < 9) return;
      const from = Math.max(this.along, along[i] - 54), to = along[i] + 50;
      if (to > this.line.end - 5) return;
      const ramp = Math.min(38, gap - 6);
      let end = start;
      for (; end < this.last && along[end] <= to; end++) {
        if (along[end] < from) continue;
        const q = pts[end], s = (along[end] - this.along) / CRAZY_SPEED;
        if (q.edge !== p.edge || Math.abs(q.side + by) > q.half - .95) return;
        const x = q.x + Math.cos(q.heading) * by, z = q.z + Math.sin(q.heading) * by;
        if (bodies.some(b => b !== leader && Math.hypot(b.x + b.vx * s - x, b.z + b.vz * s - z) < b.halfLength + 4)) return;
      }
      for (let k = start; k < end; k++) {
        const q = pts[k], offset = by * blend((along[k] - from) / ramp) * blend((to - along[k]) / 35);
        q.x += Math.cos(q.heading) * offset;
        q.z += Math.sin(q.heading) * offset;
      }
      this.passingUntil = to;
      return;
    }
  }

  /** Intersect the next segment with a sphere centred on the car. This
   * spends the full 3D step even on a grade or across a sample boundary.
   * The only shorter step ends exactly on the last point. */
  step(v: Vehicle, dt: number, ground: (x: number, z: number) => number | null): GuidedPose {
    const reach = dt * CRAZY_SPEED;
    let a = { x: v.x, y: v.y, z: v.z };
    for (;;) {
      const p = this.line.pts[this.next];
      const run = Math.hypot(p.x - a.x, p.z - a.z);
      // Bound the slope at a tile change. A new mesh may correct the surface under us.
      const rise = Math.max(-.45 * run, Math.min(.45 * run, (ground(p.x, p.z) ?? a.y) - a.y));
      const dx = p.x - a.x, dz = p.z - a.z;
      if (Math.hypot(p.x - v.x, a.y + rise - v.y, p.z - v.z) > reach) {
        const x = a.x - v.x, y = a.y - v.y, z = a.z - v.z;
        const l2 = dx * dx + dz * dz + rise * rise;
        const dot = x * dx + y * rise + z * dz;
        const f = (Math.sqrt(dot * dot + l2 * Math.max(0, reach * reach - x*x - y*y - z*z)) - dot) / l2;
        const nx = a.x + dx * f, nz = a.z + dz * f;
        return { x: nx, y: a.y + rise * f, z: nz, heading: Math.atan2(nx - v.x, v.z - nz), speed: CRAZY_SPEED };
      }
      a = { x: p.x, y: a.y + rise, z: p.z };
      if (this.next === this.last) {
        this.done = true;
        return { ...a, heading: p.heading, speed: 0 };
      }
      this.next++;
    }
  }
}

/** A short connector uses the same fixed steps as the streets. */
export function connector(line: DriveLine, from: Point, to: Point): DriveLine {
  const pts = link(from, to).map(p => ({ ...line.pts[0], ...p }));
  return measure(line, pts);
}

export function continuous(lines: DriveLine[], at: Point, round: boolean, curb: Point) {
  const first = lines[0];
  const start = round ? 0 : joinLine(first, at.x, at.z);
  const pts: DriveLine['pts'] = [];
  for (const line of lines) {
    if (pts.length || round) {
      const from = pts.at(-1) ?? at;
      for (const p of link(from, line.pts[0]).slice(1, -1)) pts.push({ ...line.pts[0], ...p });
    }
    const begin = line === first ? line.along.indexOf(start) : 0;
    for (let i = begin; i < line.pts.length && line.along[i] <= line.end; i++) pts.push(line.pts[i]);
  }
  const last = lines[lines.length - 1];
  if (last.finish === 'curb') Object.assign(pts[pts.length - 1], { x: curb.x, z: curb.z, heading: curb.heading });
  return measure(last, pts);
}

function measure(line: DriveLine, pts: DriveLine['pts']) {
  const along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i-1] + Math.hypot(pts[i].x - pts[i-1].x, pts[i].z - pts[i-1].z));
  return { ...line, pts, along, end: along[along.length - 1], giveWays: [], merges: [] };
}
