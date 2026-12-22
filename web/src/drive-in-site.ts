// Terrain site grading, gravel lot painting, tree clearing and solid colliders for an invented drive-in cinema.
// Implements Terrain's Site interface with zero cost outside its ~115 m world box.

import {
  DRIVE_IN_LOT,
  DRIVE_IN_SITES,
  driveInLocalToWorld,
  driveInScreenHeading,
  driveInWorldToLocal,
  type DriveInSiteSpec,
} from './drive-in-rules';
export { DRIVE_IN_SITES };
import { pushOut, type Pushable, type Solid } from './parked';
import { strips } from './site-solids';
import type { Site, SiteSurface } from './terrain';

const GRAVEL = Object.freeze({ dist: 0, half: 2, kind: 8 });
const EDGE = 3.0;
const ROAD_KEEP_V = DRIVE_IN_LOT.highwayV + 4.5;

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
  /** Skip blank road-field textures on coarse tiles (L4 and coarser); L5-L8 tiles beside highways already have baked road fields. */
  readonly roadField = 'painted' as const;
  readonly preserveRoads = true;
  readonly box: [number, number, number, number];
  readonly clear: [number, number, number, number][];
  readonly solids: Solid[];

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
      driveInLocalToWorld(spec, village, -(DRIVE_IN_LOT.halfWidth + 4), ROAD_KEEP_V),
      driveInLocalToWorld(spec, village, DRIVE_IN_LOT.halfWidth + 4, ROAD_KEEP_V),
      driveInLocalToWorld(spec, village, -(DRIVE_IN_LOT.halfWidth + 4), DRIVE_IN_LOT.vFar + 4),
      driveInLocalToWorld(spec, village, DRIVE_IN_LOT.halfWidth + 4, DRIVE_IN_LOT.vFar + 4),
    ];
    const cxs = clearCorners.map(c => c.x);
    const czs = clearCorners.map(c => c.z);
    this.clear = [[Math.min(...cxs), Math.min(...czs), Math.max(...cxs), Math.max(...czs)]];

    // Express every building/tower collider as world-space Solid strips for multi-circle pushOut().
    const heading = driveInScreenHeading(spec);
    this.solids = DRIVE_IN_SOLIDS.flatMap(s => {
      const center = driveInLocalToWorld(spec, village, (s.u0 + s.u1) / 2, (s.v0 + s.v1) / 2);
      return strips({
        x: center.x,
        z: center.z,
        heading,
        half: (s.v1 - s.v0) / 2,
        halfWidth: (s.u1 - s.u0) / 2,
      });
    });
  }

  private padHeight(v: number): number {
    return this.spec.padElevation + this.spec.padSlopeV * v;
  }

  /** Smoothly grades the gravel lot and driveway ramp in raw surveyed metres, leaving the highway untouched. */
  height(x: number, z: number, surveyed: number): number {
    const { u, v } = driveInWorldToLocal(this.spec, this.village, x, z);
    // Never alter the highway surface or shoulder.
    if (v <= ROAD_KEEP_V) return surveyed;
    const m = DRIVE_IN_LOT.gradeMargin;
    let h = surveyed;

    // Main viewing lot pad
    const dLot = rectDepth(u, v, -DRIVE_IN_LOT.halfWidth, DRIVE_IN_LOT.vNear, DRIVE_IN_LOT.halfWidth, DRIVE_IN_LOT.vFar);
    if (dLot > -m) {
      const target = this.padHeight(Math.max(DRIVE_IN_LOT.vNear, Math.min(DRIVE_IN_LOT.vFar, v)));
      const w = dLot >= 0 ? 1 : 1 - smoothstep(0, m, -dLot);
      h = h * (1 - w) + target * w;
    }

    // Smooth entry and exit driveway ramps blending directly from surveyed highway shoulder up to the lot edge.
    for (const [u0, u1] of [DRIVE_IN_LOT.entryU, DRIVE_IN_LOT.exitU]) {
      const dLane = rectDepth(u, v, u0, ROAD_KEEP_V, u1, DRIVE_IN_LOT.vNear + 2);
      if (dLane > -6) {
        const s = smoothstep(ROAD_KEEP_V, DRIVE_IN_LOT.vNear, v);
        const laneTarget = surveyed * (1 - s) + this.padHeight(DRIVE_IN_LOT.vNear) * s;
        // Lateral blend only (v <= ROAD_KEEP_V already returned surveyed above).
        const sideD = Math.min(u - u0, u1 - u, DRIVE_IN_LOT.vNear + 2 - v);
        const w = sideD >= 0 ? 1 : 1 - smoothstep(0, 6, -sideD);
        h = h * (1 - w) + laneTarget * w;
      }
    }
    return h;
  }

  /** Paints kind 8 yard gravel across the viewing lot and entry/exit driveways. */
  surface(x: number, z: number): SiteSurface | null {
    const { u, v } = driveInWorldToLocal(this.spec, this.village, x, z);
    // Keep highway asphalt untouched inside road shoulder.
    if (v < ROAD_KEEP_V) return null;
    const dLot = rectDepth(u, v, -DRIVE_IN_LOT.halfWidth, DRIVE_IN_LOT.vNear, DRIVE_IN_LOT.halfWidth, DRIVE_IN_LOT.vFar);
    const dEntry = rectDepth(u, v, DRIVE_IN_LOT.entryU[0], ROAD_KEEP_V, DRIVE_IN_LOT.entryU[1], DRIVE_IN_LOT.vNear + 2);
    const dExit = rectDepth(u, v, DRIVE_IN_LOT.exitU[0], ROAD_KEEP_V, DRIVE_IN_LOT.exitU[1], DRIVE_IN_LOT.vNear + 2);
    const d = Math.max(dLot, dEntry, dExit);
    if (d <= -EDGE) return null;
    if (d >= 0) return GRAVEL;
    return { dist: 2 + (-d / EDGE) * 2, half: 2, kind: 8, coverage: 1 + d / EDGE };
  }

  /** Push any vehicle (using its full multi-circle envelope) cleanly out of the screen, booths and marquee. */
  resolveSolids(body: Pushable): number {
    if (body.x < this.box[0] || body.x > this.box[2] || body.z < this.box[1] || body.z > this.box[3]) return 0;
    return pushOut(body, this.solids);
  }
}
