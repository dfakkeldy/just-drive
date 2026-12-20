// Terrain site grading, gravel lot painting, tree clearing and solid colliders for an invented drive-in cinema.
// Implements Terrain's Site interface with zero cost outside its ~115 m world box.

import {
  DRIVE_IN_LOT,
  driveInLocalToWorld,
  driveInWorldToLocal,
  type DriveInSiteSpec,
} from './drive-in-rules';
import type { Site, SiteSurface } from './terrain';

const GRAVEL = Object.freeze({ dist: 0, half: 2, kind: 8 });
const EDGE = 3.0;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Signed distance inside axis-aligned rectangle (positive inside, negative outside). */
function rectDepth(u: number, v: number, u0: number, v0: number, u1: number, v1: number): number {
  const du = Math.min(u - u0, u1 - u);
  const dv = Math.min(v - v0, v1 - v);
  return Math.min(du, dv);
}

export interface DriveInSolid {
  readonly name: string;
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
}

/** Solid boxes in site-local (u, v) so vehicles cannot drive through the screen tower, booths or marquee. */
export const DRIVE_IN_SOLIDS: readonly DriveInSolid[] = Object.freeze([
  // Big screen tower base & rear bracing footprint
  { name: 'screen', u0: -11.0, v0: DRIVE_IN_LOT.screenV - 1.2, u1: 11.0, v1: DRIVE_IN_LOT.screenV + 5.8 },
  // Ticket booth at entrance
  {
    name: 'ticket-booth',
    u0: DRIVE_IN_LOT.ticketBooth.u - DRIVE_IN_LOT.ticketBooth.w / 2 - 0.3,
    v0: DRIVE_IN_LOT.ticketBooth.v - DRIVE_IN_LOT.ticketBooth.d / 2 - 0.3,
    u1: DRIVE_IN_LOT.ticketBooth.u + DRIVE_IN_LOT.ticketBooth.w / 2 + 0.3,
    v1: DRIVE_IN_LOT.ticketBooth.v + DRIVE_IN_LOT.ticketBooth.d / 2 + 0.3,
  },
  // Concession & projection booth
  {
    name: 'concession',
    u0: DRIVE_IN_LOT.concession.u - DRIVE_IN_LOT.concession.w / 2 - 0.3,
    v0: DRIVE_IN_LOT.concession.v - DRIVE_IN_LOT.concession.d / 2 - 0.3,
    u1: DRIVE_IN_LOT.concession.u + DRIVE_IN_LOT.concession.w / 2 + 0.3,
    v1: DRIVE_IN_LOT.concession.v + DRIVE_IN_LOT.concession.d / 2 + 0.3,
  },
  // Roadside marquee sign posts
  {
    name: 'marquee',
    u0: DRIVE_IN_LOT.marquee.u - DRIVE_IN_LOT.marquee.w / 2 - 0.3,
    v0: DRIVE_IN_LOT.marquee.v - 1.0,
    u1: DRIVE_IN_LOT.marquee.u + DRIVE_IN_LOT.marquee.w / 2 + 0.3,
    v1: DRIVE_IN_LOT.marquee.v + 1.0,
  },
]);

export class DriveInSite implements Site {
  readonly box: [number, number, number, number];
  readonly clear: [number, number, number, number][];

  constructor(
    readonly spec: DriveInSiteSpec,
    readonly village: readonly [number, number],
  ) {
    const padU = DRIVE_IN_LOT.halfWidth + DRIVE_IN_LOT.gradeMargin + 4;
    const corners = [
      driveInLocalToWorld(spec, village, -padU, DRIVE_IN_LOT.highwayV - 4),
      driveInLocalToWorld(spec, village, padU, DRIVE_IN_LOT.highwayV - 4),
      driveInLocalToWorld(spec, village, -padU, DRIVE_IN_LOT.vFar + DRIVE_IN_LOT.gradeMargin + 4),
      driveInLocalToWorld(spec, village, padU, DRIVE_IN_LOT.vFar + DRIVE_IN_LOT.gradeMargin + 4),
    ];
    const xs = corners.map(c => c.x);
    const zs = corners.map(c => c.z);
    this.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];

    // Clear trees across the viewing lot and entrance lanes (both sites are already open fields,
    // this guarantees zero stray edge saplings inside the gravel lot or blocking the screen).
    const clearCorners = [
      driveInLocalToWorld(spec, village, -(DRIVE_IN_LOT.halfWidth + 4), DRIVE_IN_LOT.highwayV + 4),
      driveInLocalToWorld(spec, village, DRIVE_IN_LOT.halfWidth + 4, DRIVE_IN_LOT.highwayV + 4),
      driveInLocalToWorld(spec, village, -(DRIVE_IN_LOT.halfWidth + 4), DRIVE_IN_LOT.vFar + 4),
      driveInLocalToWorld(spec, village, DRIVE_IN_LOT.halfWidth + 4, DRIVE_IN_LOT.vFar + 4),
    ];
    const cxs = clearCorners.map(c => c.x);
    const czs = clearCorners.map(c => c.z);
    this.clear = [[Math.min(...cxs), Math.min(...czs), Math.max(...cxs), Math.max(...czs)]];
  }

  private padHeight(v: number): number {
    return this.spec.padElevation + this.spec.padSlopeV * v;
  }

  /** Smoothly grades the gravel lot and driveway ramp in raw surveyed metres (before EXAG). */
  height(x: number, z: number, surveyed: number): number {
    const { u, v } = driveInWorldToLocal(this.spec, this.village, x, z);
    const m = DRIVE_IN_LOT.gradeMargin;
    let h = surveyed;

    // Main viewing lot pad
    const dLot = rectDepth(u, v, -DRIVE_IN_LOT.halfWidth, DRIVE_IN_LOT.vNear, DRIVE_IN_LOT.halfWidth, DRIVE_IN_LOT.vFar);
    if (dLot > -m) {
      const target = this.padHeight(Math.max(DRIVE_IN_LOT.vNear, Math.min(DRIVE_IN_LOT.vFar, v)));
      const w = dLot >= 0 ? 1 : 1 - smoothstep(0, m, -dLot);
      h = h * (1 - w) + target * w;
    }

    // Smooth entry and exit driveway aprons connecting the lot to the highway shoulder
    for (const [u0, u1] of [DRIVE_IN_LOT.entryU, DRIVE_IN_LOT.exitU]) {
      const dLane = rectDepth(u, v, u0, DRIVE_IN_LOT.highwayV + 4, u1, DRIVE_IN_LOT.vNear + 2);
      if (dLane > -6) {
        const s = smoothstep(DRIVE_IN_LOT.highwayV + 4, DRIVE_IN_LOT.vNear, v);
        const laneTarget = this.spec.roadElevation * (1 - s) + this.padHeight(DRIVE_IN_LOT.vNear) * s;
        const w = dLane >= 0 ? 1 : 1 - smoothstep(0, 6, -dLane);
        h = h * (1 - w) + laneTarget * w;
      }
    }
    return h;
  }

  /** Paints kind 8 yard gravel across the viewing lot and entry/exit driveways. */
  surface(x: number, z: number): SiteSurface | null {
    const { u, v } = driveInWorldToLocal(this.spec, this.village, x, z);
    // Keep highway asphalt untouched inside road shoulder.
    if (v < DRIVE_IN_LOT.highwayV + 3.8) return null;
    const dLot = rectDepth(u, v, -DRIVE_IN_LOT.halfWidth, DRIVE_IN_LOT.vNear, DRIVE_IN_LOT.halfWidth, DRIVE_IN_LOT.vFar);
    const dEntry = rectDepth(u, v, DRIVE_IN_LOT.entryU[0], DRIVE_IN_LOT.highwayV + 4, DRIVE_IN_LOT.entryU[1], DRIVE_IN_LOT.vNear + 2);
    const dExit = rectDepth(u, v, DRIVE_IN_LOT.exitU[0], DRIVE_IN_LOT.highwayV + 4, DRIVE_IN_LOT.exitU[1], DRIVE_IN_LOT.vNear + 2);
    const d = Math.max(dLot, dEntry, dExit);
    if (d <= -EDGE) return null;
    if (d >= 0) return GRAVEL;
    return { dist: 2 + (1 - d / -EDGE) * 2, half: 2, kind: 8, coverage: 1 + d / EDGE };
  }

  /** Push a vehicle gently out of the screen base, booths and marquee posts. */
  resolveSolids(body: { x: number; z: number; vx: number; vz: number; heading?: number; speed?: number; radius?: number; spec?: { envelope?: { radius?: number } } }): boolean {
    if (body.x < this.box[0] || body.x > this.box[2] || body.z < this.box[1] || body.z > this.box[3]) return false;
    const r = body.spec?.envelope?.radius ?? body.radius ?? 1.25;
    const loc = driveInWorldToLocal(this.spec, this.village, body.x, body.z);
    let hit = false;
    let u = loc.u;
    let v = loc.v;
    for (const s of DRIVE_IN_SOLIDS) {
      const cu = Math.max(s.u0, Math.min(s.u1, u));
      const cv = Math.max(s.v0, Math.min(s.v1, v));
      const du = u - cu;
      const dv = v - cv;
      const dist = Math.hypot(du, dv);
      if (dist >= r) continue;
      hit = true;
      let nu = 0;
      let nv = 0;
      let push = 0;
      if (dist > 1e-4) {
        nu = du / dist;
        nv = dv / dist;
        push = r - dist;
      } else {
        // Centre is inside box: push out along nearest face.
        const penL = u - s.u0;
        const penR = s.u1 - u;
        const penB = v - s.v0;
        const penT = s.v1 - v;
        const m = Math.min(penL, penR, penB, penT);
        if (m === penL) { nu = -1; push = penL + r; }
        else if (m === penR) { nu = 1; push = penR + r; }
        else if (m === penB) { nv = -1; push = penB + r; }
        else { nv = 1; push = penT + r; }
      }
      u += nu * push;
      v += nv * push;
      // Damp inward velocity along the contact normal in world coordinates.
      const wx = nu * this.spec.inN + nv * this.spec.inE;
      const wz = nu * this.spec.inE - nv * this.spec.inN;
      const vn = body.vx * wx + body.vz * wz;
      if (vn < 0) {
        body.vx -= 1.2 * vn * wx;
        body.vz -= 1.2 * vn * wz;
      }
    }
    if (hit) {
      const w = driveInLocalToWorld(this.spec, this.village, u, v);
      body.x = w.x;
      body.z = w.z;
      if (typeof body.heading === 'number' && typeof body.speed === 'number') {
        body.speed = body.vx * Math.sin(body.heading) - body.vz * Math.cos(body.heading);
      }
    }
    return hit;
  }
}
