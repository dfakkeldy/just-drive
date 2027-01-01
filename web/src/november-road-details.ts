import * as THREE from 'three';
import { railPoint, railStation } from './guardrail-rules';
import type { Road } from './roads';
import type { Site, Terrain } from './terrain';
import { finlayWharfClears, finlayWharfSites } from './finlay-wharf';

type Point = [number, number];
type Box = Site['box'];
const MOUTHS = [
  { name: 'Hunters Road', east: 618304.81, north: 5097018.04, length: 16, stop: 6.6 },
  { name: 'New Rocky Ridge Road', east: 616896.45, north: 5096721.4, length: 12, stop: 6.5 },
] as const;

// Surveyed lane mouth and the bench through the field, down to the gravel forecourt.
const VILLAGE_DRIVE: Point[] = [
  [623235.7, 5104161.56], [623235.0, 5104152], [623232.9, 5104137], [623229, 5104120],
  [623222, 5104103], [623213, 5104086], [623200, 5104064], [623190, 5104045],
  [623183, 5104025], [623179, 5104005], [623179, 5103986], [623177, 5103965],
  [623173, 5103952], [623169, 5103944], [623165, 5103940],
];

// A farm lane off Rankinville Road. It is gravel from the road to the house at the top. The drive leaves the lane below
// the house and climbs to the garage door. The yard between the two long barns is open gravel.
const FARM_LANE_TOP = 5102500;
export const FARM_DRIVE: Point[] = [
  [626667.3, 5102557], [626671, 5102563], [626676.5, 5102569.5], [626682.5, 5102574.6], [626688.2, 5102577],
];
const FARM_YARD: readonly Point[] = [
  [626688.3, 5102734.5], [626698, 5102722], [626708, 5102709], [626716, 5102712], [626727, 5102732], [626739, 5102752],
  [626752, 5102775], [626758, 5102791], [626747, 5102791], [626738, 5102777], [626722, 5102766], [626720.8, 5102755.2],
];
// The survey took the service wires and poles beside the lane for trees.
const FARM_WIRES: Point[] = [
  [626751, 5102876], [626751.5, 5102840], [626753, 5102830], [626756, 5102792], [626727, 5102740], [626700, 5102690],
  [626692, 5102671], [626682, 5102649], [626680, 5102625], [626678, 5102599],
];

// Baxters Cove harbour (Judique), 21 Nov 2026 dash cam: open gravel from the wharf heads to the long gear shed's lot
// wall, and south past the white shed. Its feathered edge stays clear of the wharf outlines, and it leaves out the
// slipway and the grass round the gambrel shed.
export const BAXTERS_COVE_LOT: readonly Point[] = [
  [616228, 5079318], [616284, 5079318], [616290, 5079322], [616278, 5079332], [616268.3, 5079351.6],
  [616231.3, 5079415.6], [616229, 5079428], [616216, 5079428], [616228, 5079410], [616228, 5079362],
  [616246, 5079362], [616246, 5079343], [616228, 5079343],
];
// The gravel lane from the road into the trailhead lot west of the Judique Flyer Trail.
const TRAILHEAD_LANE: Point[] = [[616433, 5079164.5], [616433, 5079139], [616436, 5079135.5], [616448, 5079134]];

// Inside the breakwaters at Baxters Cove. The elevation survey includes the water's surface.
// Trace the open basin and the slipway around both public decks. Leave the finger pier intact.
const BASIN: Point[] = [
  [149, 346], [153, 367], [159, 380], [178, 392], [193, 403.1],
  [216.1, 391.5], [216.4, 360.54], [226.4, 360.54], [237.5, 361.3], [241.5, 358.6],
  [240.3, 355.4], [224, 355.6], [217, 355.6], [216.9, 351.1], [183.5, 350],
  [183.8, 340.9], [217.1, 342], [217.4, 325.4], [177.7, 324.3], [177.3, 334.5],
  [166.3, 334.2], [166.7, 318.1], [157, 313], [151, 323], [145, 334],
];

// The gravel turn at Christy's Look-Off widens on the bay side. Leave the grass island in the centre.
const LOOKOFF: Point[] = [
  [113, 664.5], [107, 661.2], [96.3, 659.3], [91.7, 661.8], [83.4, 672.6], [79.7, 676.1],
  [74.5, 678.2], [68.6, 678.3], [62, 675.9], [58.1, 671.7], [58, 667.3],
  [66.1, 648.8], [70.3, 645.1], [75.1, 644.6], [86.3, 648.3], [95.8, 652.2],
  [108.7, 654.1], [117, 650.5],
];
const ISLAND: Point[] = [
  [71.6, 663.2], [73.7, 665.6], [76, 665.9], [79.2, 664.8], [87.3, 656.4],
  [81.4, 654.6], [75.6, 655.5], [72.5, 657.7], [71.4, 660.5],
];

// Two sharp turns on the same drive. The first has a wide, painted triangle.
// The second begins west of the mapped lane and follows it around the bend.
// Coordinates are metres east and north of 618000, 5074000.
const CHISHOLM_TURN: Point[] = [
  [56, 123], [61, 120], [69.7, 126.9], [79.8, 131.1], [84.3, 133.3],
  [92.2, 135.7], [103, 137.3], [115, 139.2], [134, 142], [134, 148.8],
  [121, 148.4], [114, 148.9], [110.3, 149.8], [107.9, 151.4], [106.2, 153.1],
  [106, 155.6], [109.8, 161.1], [106.1, 164.1], [81.3, 146.8],
];
const MILL_TURN: Point[] = [
  [511.4, 209.6], [514.7, 214.6], [517.2, 219.5], [522.1, 225.3], [529.7, 234.8],
  [534.5, 241.1], [535.6, 247.8], [535.4, 252], [540.3, 252], [541.7, 244.2],
  [540, 235.9], [536.6, 229.4], [530.5, 221.8], [529.5, 218.6], [531.4, 215.6],
  [535.6, 214.4], [534, 210.3], [523.2, 210.2],
];

// Gravel between the west shoulder and the timber fence at the Judique Flyer Trail.
// The ring follows both entries and comes back around the long wedge of grass.
const FLYER_PARKING: Point[] = [
  [552.92, 3692.2], [548.55, 3696.94], [547.14, 3700.61], [543.56, 3705.04], [537.76, 3710.24],
  [532.61, 3715.2], [530.57, 3719.05], [531.58, 3725.02], [536.56, 3738.11], [540.72, 3748.3],
  [544.29, 3757.66], [546.59, 3762.15], [550.97, 3763.79], [559.89, 3763.87], [568.43, 3765.15],
  [573.33, 3768.74], [579.89, 3769.64], [572.58, 3748.57], [568.32, 3754.6], [564.1, 3757.39],
  [558.87, 3757.88], [554.54, 3756.22], [551.36, 3752.03], [547.37, 3741.76], [544.17, 3731.24],
  [542.58, 3723.32], [542.27, 3718.14], [544.67, 3714.4], [548.02, 3711.69], [552.31, 3710.47],
  [559.88, 3712.01],
];

/** Signed distance to a polygon edge, positive inside. */
function edgeDepth(points: readonly Point[], x: number, z: number): number {
  let within = false, nearest = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[j], [bx, bz] = points[i], dx = bx - ax, dz = bz - az;
    if ((az > z) !== (bz > z) && x < ax + dx * (z - az) / dz) within = !within;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return within ? nearest : -nearest;
}

const boxOf = (points: readonly Point[], padding: number): Box => [
  Math.min(...points.map(p => p[0])) - padding, Math.min(...points.map(p => p[1])) - padding,
  Math.max(...points.map(p => p[0])) + padding, Math.max(...points.map(p => p[1])) + padding,
];
const inside = (x: number, z: number, [a, b, c, d]: Box) => x >= a && x <= c && z >= b && z <= d;

function segments(points: readonly Point[]) {
  return points.slice(1).map(([x, z], i) => {
    const [a, b] = points[i], dx = x - a, dz = z - b, length = Math.hypot(dx, dz);
    return { a, b, length, ux: dx / length, uz: dz / length };
  }).filter(s => s.length > 0);
}

function distance(points: ReturnType<typeof segments>, x: number, z: number): number {
  let min = Infinity;
  for (const { a, b, length, ux, uz } of points) {
    const dx = x - a, dz = z - b;
    const t = Math.max(0, Math.min(length, dx * ux + dz * uz));
    min = Math.min(min, Math.hypot(dx - ux * t, dz - uz * t));
  }
  return min;
}

function addTurn(sites: Site[], ring: Point[], spur: Road, main: Road, world: (p: Point) => Point) {
  const [e, n] = spur.pts[0];
  const nearby = main.pts.filter(([x,y]) => Math.hypot(x - e, y - n) < 70);
  const through = segments(nearby.map(world));
  if (!through.length || distance(through, ...world([e,n])) > 1) return false;
  const pad = ring.map(([x, y]) => world([618000 + x, 5074000 + y]));
  const centre = segments(spur.pts.slice(0, 22).map(world));
  sites.push({
    box: boxOf(pad, 1.5), maxTexel: 2, roadPaint: true, roadField: false,
    height: (_x, _z, ground) => ground,
    surface(x, z) {
      if (distance(through, x, z) <= main.halfWidth) return null;
      const depth = edgeDepth(pad, x, z);
      // Do not narrow a through lane or cap the mapped road where the flare ends.
      if (depth < -1.2) return null;
      // Match the mapped width at the join. The tyre sampler interpolates the
      // distance but reads the width of the closest sample.
      const half = spur.halfWidth;
      const dist = Math.min(distance(centre, x, z), Math.max(0, half - depth));
      return { kind: spur.kind, dist, half, replaceRoad: true };
    },
  });
  return true;
}

// The marsh rail follows the south shoulder. Start clear of the bridge at the west end.
export function littleMabouMarshRail(road: Road): Road {
  if (road.name !== 'Little Mabou Road' || road.kind !== 2 || road.bridge) return road;
  const onRoad = (e: number, n: number): number | undefined => {
    for (let i = 0; i < road.pts.length - 1; i++) {
      const [ae, an] = road.pts[i], [be, bn] = road.pts[i + 1];
      const t = (e - ae) / (be - ae);
      if (t >= 0 && t <= 1 && Math.abs(an + t * (bn - an) - n) < 5) return railStation(road, i, t);
    }
  };
  const west = onRoad(622264, 5102049), east = onRoad(622400, 5101997);
  if (west === undefined || east === undefined) return road;
  const start = Math.min(west, east), end = Math.max(west, east), side = east > west ? 1 : -1;
  if (road.guardrailRuns?.some(r => r.side === side && r.start <= start && r.end >= end)) return road;
  return { ...road, guardrailRuns: [...road.guardrailRuns ?? [], { start, end, side, posts: 'metal' }] };
}

type StopBar = { points: Point[]; box: Box; mesh?: THREE.Mesh; stamp?: string };

export class NovemberRoadDetails {
  readonly sites: Site[] = [];
  readonly bars: StopBar[] = [];
  readonly group = new THREE.Group();
  readonly added: Road[] = [];
  private readonly clearDrive: ((east: number, north: number) => boolean) | undefined;
  private readonly material = new THREE.MeshLambertMaterial({
    color: 0xceccc3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });

  constructor(data: readonly Road[], area: string, origin: readonly [number, number], sea: number, exag: number) {
    this.group.name = 'Highway 19 stop lines';
    const world = ([e, n]: Point): Point => [e - origin[0], origin[1] - n];
    if (area === 'mabou') {
      const drive = VILLAGE_DRIVE.map(world);
      const line = segments(drive), end = drive[drive.length - 2];
      const box = boxOf(drive, 5);
      const width = (x: number, z: number) => Math.hypot(x - end[0], z - end[1]) < 8 ? 2.8 : 1.65;
      const clears = (x: number, z: number) => inside(x, z, box) && distance(line, x, z) <= width(x, z) + 0.7;
      this.sites.push({
        box, maxTexel: 2, height: (_x, _z, ground) => ground,
        surface(x, z) {
          const half = width(x, z), dist = distance(line, x, z);
          return dist <= half + 1.2 ? { dist, half, kind: 4, gravelDrive: true } : null;
        },
        clearCanopy: clears,
      });
      this.added.push({ id: 910000, name: null, kind: 4, bridge: false, halfWidth: 1.65, pts: VILLAGE_DRIVE });
      this.sites.push(...finlayWharfSites(origin, sea, exag));
      const farm = this.addFarm(data, world);
      this.clearDrive = (e, n) => clears(e - origin[0], origin[1] - n) || finlayWharfClears(e, n)
        || (farm?.(e - origin[0], origin[1] - n) ?? false);
    }
    if (area === 'judique') {
      const lot = BAXTERS_COVE_LOT.map(world);
      this.sites.push({
        box: boxOf(lot, 2.5), maxTexel: 2, height: (_x, _z, ground) => ground,
        // The yard gravel field, as at the Maryville store: full gravel 3.5 m in from the edge, feathered 2 m out.
        surface: (x, z) => {
          const depth = edgeDepth(lot, x, z);
          return depth >= -2 ? { dist: Math.max(6.5, 10 - depth), half: 10, kind: 8 } : null;
        },
      });
      const lane = TRAILHEAD_LANE.map(world), line = segments(lane);
      this.sites.push({
        box: boxOf(lane, 4), maxTexel: 2, height: (_x, _z, ground) => ground,
        surface(x, z) {
          const dist = distance(line, x, z);
          return dist <= 2.8 ? { dist, half: 1.6, kind: 4, gravelDrive: true } : null;
        },
      });

      // The lane has a continuous gravel bed. It narrows past the last pair of drives.
      // Paint the ground between the wheel paths without changing the track the tyres read.
      const drive = data.find(r => r.name === "D.R.'s Lane" && r.kind === 4 && !r.bridge && r.halfWidth === 1.5
        && r.pts.length > 2 && Math.hypot(r.pts[0][0] - 617652.71, r.pts[0][1] - 5081499.84) < 0.5
        && Math.hypot(r.pts.at(-1)![0] - 617804.91, r.pts.at(-1)![1] - 5081278.74) < 0.5);
      if (drive) {
        const points = drive.pts.map(world), bed = segments(points);
        const narrow = origin[1] - 5081364;
        this.sites.push({
          box: boxOf(points, 5), maxTexel: 2, roadPaint: true, roadField: false, visualGravel: true,
          height: (_x, _z, ground) => ground,
          surface(x, z) {
            // Leave the paved through road clear. The lane runs south-east from the junction.
            const first = bed[0];
            if ((x - first.a) * first.ux + (z - first.b) * first.uz < 3.5) return null;
            const half = 2.35 - 0.8 * Math.max(0, Math.min(1, (z - narrow) / 12));
            const dist = distance(bed, x, z);
            return dist < half + 2 ? { dist, half, kind: 11 } : null;
          },
        });
      }
      const cove = data.find(r => r.name === 'Baxters Cove Road' && r.kind === 3 && !r.bridge);
      if (cove && cove.pts.length && Math.hypot(cove.pts.at(-1)![0] - 616141.11, cove.pts.at(-1)![1] - 5079346.34) < 1) {
        const basin = BASIN.map(([e, n]) => world([616000 + e, 5079000 + n]));
        this.sites.push({
          box: boxOf(basin, 0), roadField: false, preserveRoads: true,
          height(x, z, ground) {
            const depth = edgeDepth(basin, x, z);
            if (depth <= 0 || ground <= -0.9) return ground;
            return ground - (ground + 0.9) * Math.min(1, depth / 0.5);
          },
          surface: () => null,
        });
      }
      const chisholm = data.find(r => r.id === 14 && r.name === 'Chisholm-MacLean Road'
        && r.kind === 2 && !r.bridge && r.halfWidth === 3 && r.pts.length > 100
        && Math.hypot(r.pts[0][0] - 618078.91, r.pts[0][1] - 5074145.44) < .1);
      const trunk = data.find(r => r.id === 40 && r.name === 'Highway 19' && r.kind === 1 && !r.bridge);
      const mill = data.find(r => r.id === 197 && r.name === 'Old Chisholm Mill Road'
        && r.kind === 3 && !r.bridge && r.pts.length > 10
        && Math.hypot(r.pts[0][0] - 618522.71, r.pts[0][1] - 5074211.84) < .1);
      if (chisholm && trunk && addTurn(this.sites, CHISHOLM_TURN, chisholm, trunk, world)) {
        // Several tree returns fall on the paved triangle, away from both old centre lines.
        const bounds = boxOf(CHISHOLM_TURN, 1);
        this.clearDrive = (e, n) => inside(e - 618000, n - 5074000, bounds)
          && edgeDepth(CHISHOLM_TURN, e - 618000, n - 5074000) >= -.75;
        // The stop bar crosses the flared exit at an angle, from the centre paint to the spruces.
        const corners: Point[] = [];
        for (let i = 0; i <= 10; i++) for (const s of [-1, 1]) {
          corners.push(world([618095.5 + .96 * i - s * .16, 5074144.2 + .77 * i + s * .2]));
        }
        this.bars.push({ points: corners, box: boxOf(corners, 0) });
      }
      if (chisholm && mill) addTurn(this.sites, MILL_TURN, mill, chisholm, world);

      // Keep the track graph and the highway's through lanes. Both arms meet at the same point.
      const mouth = ([e, n]: Point) => Math.hypot(e - 618096.57, n - 5071654.7) < .5;
      const loop = data.find(r => r.id === 814 && r.kind === 4 && !r.bridge && !r.name && r.pts.length > 8);
      const spur = data.find(r => r.id === 815 && r.kind === 4 && !r.bridge && !r.name && r.pts.length > 1);
      const highway = data.find(r => r.id === 40 && r.kind === 1 && !r.bridge && r.name === 'Highway 19');
      const edge = highway?.pts.filter(([e, n]) => Math.hypot(e - 618116.61, n - 5071658.04) < 22);
      if (highway && highway.halfWidth === 3.6 && edge && edge.length > 8 && loop && spur && mouth(loop.pts[0]) && mouth(loop.pts.at(-1)!) && mouth(spur.pts.at(-1)!)
          && Math.hypot(spur.pts[0][0] - 618116.61, spur.pts[0][1] - 5071658.04) < .5) {
        const local = ([e, n]: Point) => world([618000 + e, 5071000 + n]);
        const pad = LOOKOFF.map(local), island = ISLAND.map(local), through = segments(edge.map(world));
        const half = highway.halfWidth;
        this.sites.push({
          box: boxOf(pad, 1.5), maxTexel: 2, roadPaint: true, roadField: false,
          height: (_x, _z, ground) => ground,
          surface(x, z) {
            // Bring the gravel over the shoulder to the edge of the asphalt.
            if (distance(through, x, z) <= half) return null;
            const depth = Math.min(edgeDepth(pad, x, z), -edgeDepth(island, x, z));
            return depth < -1.2 ? null : { dist: Math.max(0, 4 - depth), half: 4, kind: 4, gravelDrive: true, replaceRoad: true };
          },
        });
      }

      // A pull-off beside the wetland. The trail itself stays separate and is never a tour road.
      const flyer = data.find(r => r.id === 998 && r.name === 'Judique Flyer Trail' && r.kind === 5 &&
        r.pts.length && Math.hypot(r.pts[0][0] - 617479.01, r.pts[0][1] - 5083665.74) < .1);
      const north = data.find(r => r.id === 39 && r.kind === 1 && r.name === 'Highway 19' &&
        r.halfWidth === 3.6 && !r.bridge && !r.taper && !r.correction);
      const near = north?.pts.filter(([e,n]) => Math.hypot(e - 617566, n - 5083732) < 81);
      if (flyer && north && near && near.length > 15) {
        const pad = FLYER_PARKING.map(([e,n]) => world([617000 + e, 5080000 + n]));
        const through = segments(near.map(world));
        const joins = [[2868, 552.92, 3692.2], [2950, 579.89, 3769.64]];
        if (joins.every(([m, e, n]) => {
          const p = railPoint(north, m);
          return Math.hypot(p.x - 617000 - e, p.z - 5080000 - n) < .1;
        })) {
          this.sites.push({
            box: boxOf(pad, 1.5), maxTexel: 2, roadPaint: true, roadField: false,
            height: (_x, _z, ground) => ground,
            surface(x, z) {
              const d = distance(through, x, z);
              if (d < 2.25) return null;
              const depth = edgeDepth(pad, x, z), half = north.halfWidth;
              if (depth < -1.2) return null;
              // The shoulder shares the highway's driving surface. The two
              // openings keep the white stripe, even across a mixed texel.
              if (d <= half + .2) {
                const dist = Math.min(d, Math.max(2.35, half - depth));
                return { dist, signedDist: -dist, half, kind: 1, plainPaint: true, replaceRoad: true };
              }
              return { dist: Math.max(0, half - depth), half, kind: 4, gravelDrive: true, replaceRoad: true };
            },
          });
        }
      }
    }
    if (area === 'porthood') {
      // Water Street north of the Wharf Road corner is paved asphalt in dash-cam footage, though baked as gravel.
      const water = data.find(r => r.name === 'Water Street' && r.kind === 3 && !r.bridge && r.pts.length >= 2);
      if (water) {
        const points = water.pts.map(world), line = segments(points), laneHalf = water.halfWidth;
        this.sites.push({
          box: boxOf(points, laneHalf + 3), maxTexel: 2, roadPaint: true, height: (_x, _z, ground) => ground,
          surface(x, z) {
            const dist = distance(line, x, z);
            return dist <= laneHalf + 1.2 ? { dist, half: laneHalf, kind: 2, paveGravel: true } : null;
          },
        });
      }
    }
    for (const mouth of MOUTHS) {
      const road = data.find(r => r.name === mouth.name && r.kind === 3 && !r.bridge
        && Math.hypot(r.pts[0][0] - mouth.east, r.pts[0][1] - mouth.north) <= 1);
      if (!road) continue;
      const points = road.pts.slice(0, 7).map(world), line = segments(points);
      const box = boxOf(points, road.halfWidth + 3);
      const first = line[0], laneHalf = road.halfWidth;
      this.sites.push({
        box, maxTexel: 2, height: (_x, _z, ground) => ground,
        surface(x, z) {
          const along = (x - first.a) * first.ux + (z - first.b) * first.uz;
          const dist = distance(line, x, z);
          // Reclassify the apron on the existing field. Its distance, width and highway priority stay intact.
          return along >= -1 && along <= mouth.length && dist <= laneHalf + 1.2
            ? { dist, half: laneHalf, kind: 2, paveGravel: true } : null;
        },
      });
      let station = mouth.stop;
      const stop = line.find(s => { if (station <= s.length) return true; station -= s.length; return false; });
      if (!stop) continue;
      // Stop bar on the right-hand approach lane, facing Highway 19.
      const { a, b, ux, uz } = stop;
      const x = a + ux * station, z = b + uz * station;
      const corners: Point[] = [];
      for (let i = 0; i <= 10; i++) {
        const across = 0.12 + (laneHalf - 0.35) * i / 10;
        for (const forward of [-0.19, 0.19]) corners.push([x + forward * ux + across * uz, z + forward * uz - across * ux]);
      }
      this.bars.push({ points: corners, box: boxOf(corners, 0) });
    }
  }

  /** The gravel on the Rankinville Road farm lane. Returns the ground that trees must leave clear. */
  private addFarm(data: readonly Road[], world: (p: Point) => Point): ((x: number, z: number) => boolean) | undefined {
    const lane = data.find(r => r.kind === 4 && !r.name && !r.bridge && r.halfWidth === 1.5 && r.pts.length > 100
      && Math.hypot(r.pts[0][0] - 626722.81, r.pts[0][1] - 5102889.13) < .5);
    if (!lane) return;
    const points = lane.pts.filter(p => p[1] > FARM_LANE_TOP).map(world), bed = segments(points), first = bed[0];
    const yard = FARM_YARD.map(world), drive = FARM_DRIVE.map(world), line = segments(drive), door = drive[drive.length - 1];
    const height = (_x: number, _z: number, ground: number) => ground;
    const driveHalf = (x: number, z: number) => Math.hypot(x - door[0], z - door[1]) < 9 ? 3.1 : 2.3;
    const box = boxOf(yard, 2.5), driveBox = boxOf(drive, 6);
    this.sites.push({
      box, maxTexel: 2, height,
      surface(x, z) {
        const depth = edgeDepth(yard, x, z);
        // The lane keeps its own gravel where the yard fades out across it.
        if (depth < 2.4 && distance(bed, x, z) < 3) return null;
        return depth >= -1.5 ? { dist: Math.max(6.5, 10 - 1.5 * depth), half: 10, kind: 8 } : null;
      },
    }, {
      box: driveBox, maxTexel: 2, height,
      surface(x, z) {
        const half = driveHalf(x, z), dist = distance(line, x, z);
        // Keep the lane's own wheel tracks where the drive leaves it.
        if (dist > half + 1.2 || (dist > half && distance(bed, x, z) < 2.7)) return null;
        return { dist, half, kind: 4, gravelDrive: true };
      },
    }, {
      // Paint the bed between the wheel paths, and close the joint with the drive. The track that the tyres read does not change.
      box: boxOf([...points, ...drive], 5), maxTexel: 2, roadPaint: true, roadField: false, visualGravel: true, height,
      surface(x, z) {
        if ((x - first.a) * first.ux + (z - first.b) * first.uz < 3.5) return null;
        const dist = Math.min(distance(bed, x, z), distance(line, x, z) - driveHalf(x, z) + 2.2);
        return dist < 4.2 ? { dist, half: 2.2, kind: 11 } : null;
      },
    });
    const wires = segments(FARM_WIRES.map(world)), wireBox = boxOf(FARM_WIRES.map(world), 4);
    return (x, z) => (inside(x, z, wireBox) && distance(wires, x, z) < 4)
      || (inside(x, z, box) && edgeDepth(yard, x, z) > -1)
      || (inside(x, z, driveBox) && distance(line, x, z) < 4);
  }

  excludesTree = (east: number, north: number): boolean => this.clearDrive?.(east, north) ?? false;

  update(terrain: Terrain, camera: THREE.Vector3): void {
    for (const bar of this.bars) {
      const [x, z] = bar.points[0];
      if (Math.hypot(camera.x - x, camera.z - z) > 100) {
        if (bar.mesh) bar.mesh.visible = false;
        continue;
      }
      const stamp = terrain.drawnOver(...bar.box);
      if (!stamp) { if (bar.mesh) bar.mesh.visible = false; continue; }
      if (bar.mesh) bar.mesh.visible = true;
      if (stamp === bar.stamp) continue;
      const ground = bar.points.map(([x, z]) => terrain.meshHeightAt(x, z, true));
      if (ground.some(y => y === null)) { if (bar.mesh) bar.mesh.visible = false; continue; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(bar.points.flatMap(([x, z], i) => [x, ground[i]! + 0.035, z]), 3));
      geo.setIndex(Array.from({ length: 10 }, (_, i) => [2*i, 2*i+2, 2*i+1, 2*i+1, 2*i+2, 2*i+3]).flat());
      geo.computeVertexNormals();
      if (bar.mesh) { bar.mesh.geometry.dispose(); bar.mesh.geometry = geo; }
      else { bar.mesh = new THREE.Mesh(geo, this.material); bar.mesh.receiveShadow = true; this.group.add(bar.mesh); }
      bar.stamp = stamp;
    }
  }
}
