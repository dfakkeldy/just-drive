import type { PlantedTree } from './trees';
import type { Building } from './buildings';
import type { Solid } from './parked';
import type { LotPaint } from './paved';
import { HALL_POLE, HOUSES, YARDS, approachTrees, mapPoint, outerYards, treeForm, yardBuildings, yardDrives, type YardName } from './judique-village-yards';

/**
 * Judique along Highway 19 and River Denys Road. Positions use EPSG:2961 metres from the surface model
 * and baked footprints. The shapes and colours follow observations from the road.
 *
 * A place has a local frame: +x runs along compass azimuth `az`, +z along az + 90 degrees, +y is up.
 */
export interface VillagePlace {
  e: number; n: number; az: number;
  /** The baked box that this model replaces: its stored site (the largest wing of a split building). */
  replaces: [number, number];
  /** Local footprint rectangles [x0, x1, z0, z1]: collision, and the tree layer is cleared under them. */
  rects: [number, number, number, number][];
}

export const VILLAGE_PLACES = {
  // Nave E 617113.5-617137.5, N 5081678-5081692; the axis of the baked outline is 95 degrees, the front faces west.
  church: { e: 617125.8, n: 5081684.6, az: 275, replaces: [617126.6, 5081683.9],
    rects: [[-12, 12, -6.75, 6.75], [12, 16.6, -2.9, 2.9], [-16, -12, -7, 7], [16.6, 32.6, -2.9, 4.8]] },
  // Baked outline 65: long side to the north-east (towards the highway), turret at the south-east corner.
  music: { e: 617075.0, n: 5081537.0, az: 315, replaces: [617075.0, 5081537.0],
    rects: [[-16, 16, -10.4, 10.4], [-17.2, -9.6, 3.8, 11.2], [-3.5, 3.5, 10.4, 12.0]] },
  // Baked outline 4 (split into 4, 1115, 1116): hall north-south, a cross wing at the south end facing east.
  hall: { e: 617029.3, n: 5081588.6, az: 355, replaces: [617029.3, 5081588.6],
    rects: [[-17, 17, -8.1, 8.1], [-14.6, -2.6, -13.3, 14.7], [-11.2, -6.0, 14.7, 17.4]] },
  // Lidar body E 617136-617152, N 5081636-5081648: main block facing west, a short ell east. The mapped driveway
  // loop (tracks 853/860) runs round it, so the house is fitted inside the loop.
  mansard: { e: 617140.8, n: 5081642.2, az: 180, replaces: [617145.3, 5081641.7],
    rects: [[-5.5, 5.5, -4.8, 4.8], [-3, 3, -8.4, -4.8]] },
  // Baked outline 10 (with 1118, 1119): gable end to the highway (east).
  store: { e: 617107.2, n: 5081472.6, az: 79, replaces: [617107.2, 5081472.6],
    rects: [[-11.2, 11.2, -4.4, 4.4], [-11.2, -4.5, 4.4, 9.4], [-11.2, -6.5, -8.2, -4.4], [-1.7, 5.05, -6.35, -4.4]] },
  // Baked outline 42: bay doors face the highway (west).
  garage: { e: 617181.4, n: 5081286.0, az: 266, replaces: [617181.4, 5081286.0],
    rects: [[-9.65, 9.65, -6.7, 6.7]] },
  // The low gables face one another at the River Denys Road end of the village.
  cottage: { e: 617110.49, n: 5081441.06, az: 82, replaces: [617110.49, 5081441.06],
    rects: [[-6.5, 6.5, -4.88, 4.88]] },
  lodge: { e: 617170.27, n: 5081449.02, az: 262, replaces: [617170.27, 5081449.02],
    rects: [[-7.38, 7.38, -4.87, 4.87], [7.38, 8.8, -1.55, 1.55]] },
  // River Denys Road. The tall bay block and the hall share a wall. The entrance projects north.
  fireHall: { e: 617333.82, n: 5081400.96, az: 87, replaces: [617333.82, 5081400.96],
    rects: [[-4, 16, -9.7, 10.66], [-16, -4, -8.9, 10.66], [-14, -5.4, -12.4, -8.9], [-11.4, -8, -13.4, -12.4]] },
  metalHall: { e: 617290.64, n: 5081383.95, az: 351, replaces: [617290.64, 5081383.95],
    rects: [[-18.6, 12.3, -8.6, 8.6], [12.3, 18.6, -9, 9]] },
  // Back from the road, beside the playing field. The outside stair climbs the west gable.
  fieldHouse: { e: 617546.23, n: 5081374.89, az: 82, replaces: [617546.23, 5081374.89],
    rects: [[-11.86, 11.86, -7.57, 7.57], [-13.7, -11.86, -8.95, -1.8]] },
  // The north shop presents its narrow gable to the road. Keep the surveyed centre.
  shop: { e: 617148.34, n: 5082552.54, az: 104.9, replaces: [617148.34, 5082552.54],
    rects: [[-5.5, 5.5, -4, 4]] },
  // The old building stood in today's forecourt. The new front wall is centred at E 617182.8, N 5082726.4.
  workshop: { e: 617170.85, n: 5082729.26, az: 103.4, replaces: [617196.8, 5082736.18],
    rects: [[-12.3, 12.3, -6.63, 6.63]] },
} satisfies Record<string, VillagePlace>;
export type PlaceName = keyof typeof VILLAGE_PLACES;

export const northApproach = (name: PlaceName) => name === 'shop' || name === 'workshop';

// Keep these properties for mail and styling. Replace only the drawing.
export const DRAW_ONLY = new Set<PlaceName>(['cottage', 'lodge', 'shop', 'workshop', 'fireHall', 'metalHall', 'fieldHouse']);

// Local distances from each centre, half-widths at the building and shoulder, offset to the side.
export const APRONS = {
  cottage: [-2, 17, 1.45, 1.85, 7],
  lodge: [7.4, 34.4, 6, 8.6, 0],
  shop: [5.5, 27.3, 7, 11, 0],
  workshop: [12.3, 16.9, 6.93, 7.12, 0],
} as const;
export const LODGE_POSTS = [11, 13.5, 16, 18.5, 21] as const;

// Service wires used to end at corners of the generic roofs. Use a wall facing the supplying pole.
// Each entry gives local x, z and height above the model's ground anchor.
const serviceEnds: [PlaceName, number, number, number][] = [
  ['fireHall', 15.5, -9.7, 4.78], ['metalHall', 18.6, 6.9, 3.46],
  ['mansard', 4.98, 4.8, 3.64], ['music', -16, 2.5, 3.0], ['church', 12.6, -6.25, 5.1],
  ['store', -7.2, -8.2, 3.3], ['shop', 5.5, -3.14, 3.8], ['workshop', 12.3, 3.38, 3.8],
];

/** Small things on their own map points (their own frames are set in the model). */
export const VILLAGE_ITEMS = {
  workshopSign: [617218.2, 5082749.6],
  hallFlag: [617329, 5081415.1],
  hallBarrier: [[617302.2, 5081432.5], [617313.1, 5081434.3]],
  hallBin: [617284, 5081403.8],
  goals: [[617472.5, 5081420], [617486.8, 5081320.8]],
  arch: [617078, 5081691],
  churchTrees: [[617099, 5081675], [617099, 5081683], [617098, 5081693], [617099, 5081698]],
  monument: [617108.0, 5081645.0],
  churchSign: [617099.5, 5081703.5],
  gazebo: [617167.0, 5081554.0],
  welcomeSign: [617109.0, 5081600.5],
  musicSign: [617099.5, 5081557.5],
  mailboxes: [617095.0, 5081493.0],
  hydrant: [617094.6, 5081601.0],
  lotLamp: [617070.0, 5081598.0],
  shelters: [[617050.5, 5081623.5], [617057.5, 5081624.0]],
  noticeBoard: [617044.8, 5081617.5],
  /** The post-and-rail fence on the lot's north edge, west to east. */
  lotFence: [[617042.5, 5081629.5], [617064.0, 5081628.8], [617086.5, 5081627.8]],
  propaneTanks: [617166.0, 5081272.5],
  garageSign: [617158.5, 5081299.5],
  garageLamps: [[617164, 5081276.5], [617164, 5081282.0]],
  // The spruce clump behind the brush on the north corner of Keltic Drive.
  spruces: [[617109, 5081294], [617115, 5081306], [617105, 5081304], [617126, 5081301], [617133, 5081308], [617119, 5081282]],
  hedge: [[617138, 5081275], [617135, 5081309]],
  evPosts: [[617082.0, 5081512.4], [617086.5, 5081512.0]],
} as const;
/** The store's community mailbox bank: cabinets in one row, 0.88 m apart (the owner counted ten, 17 Nov). */
export const MAILBOX_CABINETS = 10;


/** The red sandstone retaining wall along the road edge in front of the church, south to north (map points): two
 *  runs, with the stair gap between them opposite the tower door. Both ends curve in towards the church. */
export const CHURCH_WALL: [number, number][][] = [
  [[617099.4, 5081661.0], [617096.4, 5081664.0], [617095.6, 5081670.0], [617095.3, 5081676.0], [617095.2, 5081682.0], [617095.2, 5081685.6]],
  [[617095.2, 5081689.0], [617095.3, 5081694.0], [617095.6, 5081699.5], [617097.8, 5081702.6]],
];

type Frame = Pick<VillagePlace, 'e' | 'n' | 'az'>;
export function toMap(p: Frame, x: number, z: number): [number, number] {
  const a = p.az * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
  return [p.e + x * s + z * c, p.n + x * c - z * s];
}

/** Include the corners of each wing and the bases of trees and equipment in the land check. */
export function yardPoints(name: YardName): [number, number][] {
  const yard = YARDS[name];
  const points = [...yard.planting, ...yard.items].map(p => mapPoint(p.e, p.n));
  for (const key of yard.buildings) {
    const p = HOUSES[key];
    points.push([p.e, p.n]);
    for (const [x, u, z, v] of p.rects) points.push(toMap(p, x, z), toMap(p, x, v), toMap(p, u, z), toMap(p, u, v));
  }
  return points;
}

/** Which small things are built with which place (their land must be fine before the place builds). */
const ITEMS_OF: Record<string, (readonly number[])[]> = {
  church: [VILLAGE_ITEMS.arch, ...VILLAGE_ITEMS.churchTrees, [617095.2, 5081687.3], VILLAGE_ITEMS.monument, VILLAGE_ITEMS.churchSign],
  music: [VILLAGE_ITEMS.musicSign, ...VILLAGE_ITEMS.evPosts],
  hall: [...VILLAGE_ITEMS.lotFence, ...VILLAGE_ITEMS.shelters, VILLAGE_ITEMS.noticeBoard, VILLAGE_ITEMS.lotLamp, VILLAGE_ITEMS.hydrant],
  mansard: [VILLAGE_ITEMS.gazebo, VILLAGE_ITEMS.welcomeSign, [617134, 5081526]],
  fireHall: [VILLAGE_ITEMS.hallFlag, ...VILLAGE_ITEMS.hallBarrier, [617304, 5081409], [617353, 5081444]],
  metalHall: [VILLAGE_ITEMS.hallBin, [617273, 5081400], [617304, 5081435]],
  fieldHouse: [...VILLAGE_ITEMS.goals, [617468, 5081419], [617491, 5081322]],
  cottage: [[617125, 5081433]], lodge: [[617135, 5081436], [617135, 5081455]],
  shop: [[617173, 5082535], [617178, 5082557]], workshop: [VILLAGE_ITEMS.workshopSign, [617207, 5082694], [617226, 5082744]],
  store: [VILLAGE_ITEMS.mailboxes],
  garage: [VILLAGE_ITEMS.garageSign, VILLAGE_ITEMS.propaneTanks, ...VILLAGE_ITEMS.garageLamps,
    ...VILLAGE_ITEMS.spruces, ...VILLAGE_ITEMS.hedge],
};
/** Map points under each place and its small things, for the build gate. */
export function placePoints(name: PlaceName): (readonly number[])[] {
  const p = VILLAGE_PLACES[name] as VillagePlace;
  return [[p.e, p.n], ...p.rects.flatMap(r => [toMap(p, r[0], r[2]), toMap(p, r[1], r[3]), toMap(p, r[0], r[3]), toMap(p, r[1], r[2])]),
    ...ITEMS_OF[name], ...(name === 'church' ? CHURCH_WALL.flat() : [])];
}

export { CORNER_SLACK, strips } from './site-solids';
import { strips } from './site-solids';

// Local drives and lot edges in map metres. Keep the public road surfaces clear.
const lotPaint: LotPaint[] = [
  ...yardDrives,
  // Hard apron at the arch. The wide packed yard extends past both sides of it.
  { surface: 2, ring: [[617163, 5082712], [617210, 5082690], [617226, 5082750], [617184, 5082754], [617167, 5082740]] },
  { surface: 1, ring: [[617182, 5082719], [617188, 5082718], [617191, 5082732], [617185, 5082733]] },
  // The two lots meet behind the ditch and the short rail.
  { surface: 1, ring: [[617300, 5081400], [617354, 5081408], [617352, 5081436], [617345, 5081438], [617342, 5081443], [617308, 5081437], [617304, 5081432], [617299, 5081430]] },
  { surface: 2, ring: [[617281, 5081398], [617304, 5081398], [617303, 5081435], [617294, 5081434], [617294, 5081425], [617283, 5081408]] },
  // A patch of grass and the short guardrail divide the two approaches.
  { surface: 0, ring: [[617299, 5081429], [617315, 5081432], [617317, 5081438], [617299, 5081435]] },
  // Meet the garage doors and keep the grass out from under the service apron.
  { surface: 1, ring: [[617167, 5081278], [617175, 5081278], [617175, 5081295], [617167, 5081295]] },
  // Mown ground between the narrower branches of the mansard drive. Preserve the church lot to the north.
  { surface: 0, ring: [[617099, 5081640], [617113, 5081641], [617130, 5081647], [617130, 5081636], [617112, 5081638], [617099, 5081637]] },
  { surface: 1, ring: [[617097, 5081637], [617109, 5081638], [617116, 5081636], [617131, 5081632], [617132, 5081635], [617115, 5081639], [617131, 5081647], [617131, 5081650], [617109, 5081641], [617097, 5081640]] },
];

export class JudiqueVillageSite {
  readonly planting: PlantedTree[] = [];
  readonly clear: number[][] = [];
  readonly solids: Solid[] = [];
  /** World centre and reach of everything here, for the build trigger and contact tests. */
  readonly centre: { x: number; z: number };
  readonly reach = 635;
  readonly outerBounds: [number, number, number, number][] = [];
  readonly hillsdale: { x: number; z: number };
  readonly north: { x: number; z: number };
  readonly lots = lotPaint;
  constructor(readonly village: readonly [number, number]) {
    this.hillsdale = this.world(HOUSES.hillsdale.e, HOUSES.hillsdale.n);
    this.north = this.world(617172, 5082644);
    // The east ends of the side roads lie well outside the centre and the Hillsdale turn.
    for (const name of outerYards) {
      const points = yardPoints(name).map(([e, n]) => this.world(e, n));
      const xs = points.map(p => p.x), zs = points.map(p => p.z);
      this.outerBounds.push([Math.min(...xs) - 15, Math.min(...zs) - 15, Math.max(...xs) + 15, Math.max(...zs) + 15]);
    }
    this.centre = { x: 617110 - village[0], z: village[1] - 5081560 };
    const structures: Pick<VillagePlace, 'e' | 'n' | 'az' | 'rects'>[] = [...Object.values(VILLAGE_PLACES), ...yardBuildings];
    for (const p of structures) for (const r of p.rects) {
      this.solids.push(this.rect(p, ...r));
      const corners = [[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]].map(([x, z]) => this.world(...toMap(p, x, z)));
      const xs = corners.map(c => c.x), zs = corners.map(c => c.z);
      this.clear.push([Math.min(...xs) - 2, Math.min(...zs) - 2, Math.max(...xs) + 2, Math.max(...zs) + 2]);
    }
    for (const run of CHURCH_WALL) for (let i = 1; i < run.length; i++) this.solids.push(this.segment(run[i - 1], run[i], 0.3));
    const fence = VILLAGE_ITEMS.lotFence;
    for (let i = 1; i < fence.length; i++) this.solids.push(this.segment(fence[i - 1], fence[i], 0.1));
    const at = (e: number, n: number, half: number, halfWidth = half, heading = 0): Solid => ({ ...this.world(e, n), half, halfWidth, heading });
    for (const p of [...approachTrees, ...Object.values(YARDS).flatMap(y => y.planting)]) {
      const [kind, spread, colour] = treeForm[p.kind];
      const {x, z} = this.world(...mapPoint(p.e, p.n));
      this.planting.push({ x, z, height: p.size, radius: p.size * spread, kind, colour,
        seed: Math.floor(Math.abs(p.e * 101 + p.n * 39)) % 256 });
    }
    for (const yard of Object.values(YARDS)) {
      for (const p of yard.items) {
        if (p.kind !== 'culvert') this.solids.push(at(...mapPoint(p.e, p.n), p.half, p.width, p.az * Math.PI / 180));
      }
      for (const [west, south, east, north] of yard.clear) {
        const a = this.world(...mapPoint(west, north)), b = this.world(...mapPoint(east, south));
        this.clear.push([a.x, a.z, b.x, b.z]);
      }
    }
    const items = VILLAGE_ITEMS;
    this.solids.push(at(...items.workshopSign, 0.66, 0.13, 14 * Math.PI / 180));
    this.solids.push(this.segment(...items.garageLamps, 0.58), at(...items.hallFlag, 0.15), at(...items.hallBin, 1.05, 0.61, 81 * Math.PI / 180),
      this.segment(...items.hallBarrier, 0.14));
    for (const [e, n] of items.churchTrees) this.solids.push(at(e, n, 0.36));
    for (const [e, n] of items.spruces) this.solids.push(at(e, n, 0.2));
    this.solids.push(this.segment(...items.hedge, 0.78));
    for (const [e, n] of items.goals) for (const sign of [-1, 1]) {
      const az = 82 * Math.PI / 180;
      this.solids.push(at(e + sign * 3.66 * Math.sin(az), n + sign * 3.66 * Math.cos(az), 0.08));
    }
    for (const x of LODGE_POSTS) this.solids.push(at(...toMap(VILLAGE_PLACES.lodge, x, 7.4), 0.09));
    for (const sign of [-1, 1]) {
      this.solids.push(at(items.arch[0], items.arch[1] + sign * 1.15, 0.95, 0.12, Math.PI / 2));
      this.solids.push(at(items.arch[0], items.arch[1] + sign * 2.25, 1.1, 0.06));
    }
    // Mown ground, parking and the path through the timber arch. Leave the highway verge outside the gardens.
    for (const [west, south, east, north] of [
      [617074, 5081687, 617082, 5081695], [617095, 5081670, 617104, 5081700], [617133, 5081433, 617167, 5081461],
      [617101, 5081431, 617127, 5081450], [617118, 5081514, 617169, 5081564],
      [617106, 5081597, 617137, 5081647], [617149, 5082534, 617180, 5082563],
      [617170, 5082702, 617213, 5082751], [617208, 5082695, 617225, 5082750],
      [617275, 5081398, 617305, 5081434], [617301, 5081392, 617354, 5081445],
      [617156, 5081307, 617191, 5081364], [617090, 5081530, 617105, 5081566],
      [617307, 5081447, 617361, 5081478], [617425, 5081313, 617534, 5081457],
      [617456, 5081457, 617529, 5081465],
    ]) this.clear.push([west - village[0], village[1] - north, east - village[0], village[1] - south]);
    this.solids.push(at(items.monument[0], items.monument[1], 0.7), at(items.gazebo[0], items.gazebo[1], 2.4),
      at(items.mailboxes[0], items.mailboxes[1], MAILBOX_CABINETS * 0.44 + 0.21, 0.6, 350 * Math.PI / 180), at(items.musicSign[0], items.musicSign[1], 1.9, 0.75, 78 * Math.PI / 180),
      at(items.propaneTanks[0], items.propaneTanks[1], 2.2, 2.8), at(items.noticeBoard[0], items.noticeBoard[1], 0.9, 0.3, Math.PI / 2),
      ...items.shelters.map(([e, n]) => at(e, n, 1.6, 1.3)),
      // Poles, posts and signs: thin, but a car should not pass through them.
      ...[items.lotLamp, items.garageSign, ...items.garageLamps, ...items.evPosts].map(([e, n]) => at(e, n, 0.3)),
      at(items.welcomeSign[0], items.welcomeSign[1], 1.35, 0.25, 80 * Math.PI / 180), at(items.churchSign[0], items.churchSign[1], 1.2, 0.25, 5 * Math.PI / 180));
    // The mailbox bank's pad clears trees (and the invented driveway) like a building does, with a metre to stand in.
    const bank = at(items.mailboxes[0], items.mailboxes[1], MAILBOX_CABINETS * 0.44 + 0.21, 0.6, 350 * Math.PI / 180);
    const bankReach = Math.abs(bank.half * Math.cos(bank.heading)) + Math.abs(bank.halfWidth * Math.sin(bank.heading)) + 1;
    const bankDepth = Math.abs(bank.half * Math.sin(bank.heading)) + Math.abs(bank.halfWidth * Math.cos(bank.heading)) + 1;
    this.clear.push([bank.x - bankDepth, bank.z - bankReach, bank.x + bankDepth, bank.z + bankReach]);
    this.solids.splice(0, this.solids.length, ...this.solids.flatMap(strips));
  }
  world(e: number, n: number): { x: number; z: number } { return { x: e - this.village[0], z: this.village[1] - n }; }
  // Keep the clear opening in front of the pumps. Props joins the adjacent poles after this filter.
  readonly excludesPole = (e: number, n: number): boolean => Math.hypot(e - 617155.266, n - 5081279.82) < 0.1;

  adjustProps<T extends {
    poles?: Array<{ x: number; y: number; light: boolean; transformer: boolean }>;
    serviceDrops?: Array<{ groundX: number; groundY: number; x: number; y: number; height: number; ground: number | null }>;
  }>(data: T): T {
    // Keep the order of the source poles so any sidewalk moves still refer to the same indices.
    const poles = data.poles?.map(p => {
      // Put the transformer behind the short guardrail. The two adjacent spans still meet the same pole.
      if (Math.hypot(p.x - 617285.3, p.y - 5081430.1) < 0.3) return { ...p, x: HALL_POLE[0], y: HALL_POLE[1], transformer: true, light: true };
      if (Math.hypot(p.x - 617349.4, p.y - 5081441.4) < 0.3) return { ...p, light: true };
      return p;
    });
    const serviceDrops = data.serviceDrops?.map(d => {
      for (const p of yardBuildings) {
        if (!p.replaces || !p.wire || Math.hypot(d.groundX - p.replaces[0], d.groundY - p.replaces[1]) > 0.5) continue;
        const [u, v, height] = p.wire, [x, y] = toMap(p, u, v);
        return { ...d, x, y, height, ground: null, groundX: p.e, groundY: p.n };
      }
      for (const [name, u, v, height] of serviceEnds) {
        const place = VILLAGE_PLACES[name];
        // The store's connection uses the centre of its smaller north wing.
        const [e, n] = name === 'store' ? [617099.2, 5081477.42] : place.replaces;
        if (!(Math.hypot(d.groundX - e, d.groundY - n) <= 0.5)) continue;
        const [x, y] = toMap(place, u, v);
        return { ...d, x, y, height, ground: null, groundX: place.e, groundY: place.n };
      }
      return d;
    });
    return { ...data, poles, serviceDrops };
  }
  /** The old workshop now lies in the open lot. The new houses also have their own measured roof heights. */
  readonly keepRoof = ({ x, y }: { x: number; y: number }): boolean => {
    const [e, n] = VILLAGE_PLACES.workshop.replaces;
    return (x - e) ** 2 + (y - n) ** 2 > 36 &&
      !yardBuildings.some(p => p.replaces && (x - p.replaces[0]) ** 2 + (y - p.replaces[1]) ** 2 <= 36);
  };
  private rect(p: Frame, x0: number, x1: number, z0: number, z1: number): Solid {
    const [e, n] = toMap(p, (x0 + x1) / 2, (z0 + z1) / 2);
    return { ...this.world(e, n), half: (x1 - x0) / 2, halfWidth: (z1 - z0) / 2, heading: p.az * Math.PI / 180 };
  }
  private segment(a: readonly number[], b: readonly number[], halfWidth: number): Solid {
    return { ...this.world((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), half: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, halfWidth,
      heading: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }
  /**
   * Leave out the baked boxes that the models replace, by position (bake IDs can change). A split building is a
   * group: only its largest wing carries the original site, so one wing on the spot takes the whole group with it.
   */
  buildings(list: Building[], drawOnly = false): Building[] {
    const spots = (Object.keys(VILLAGE_PLACES) as PlaceName[])
      .filter(name => DRAW_ONLY.has(name) === drawOnly).map(name => VILLAGE_PLACES[name].replaces);
    if (drawOnly) for (const p of yardBuildings) if (p.replaces) spots.push(p.replaces);
    const onSpot = (b: Building) => { const c = b.site ?? b; return spots.some(([e, n]) => (c.x - e) ** 2 + (c.y - n) ** 2 <= 6 ** 2); };
    const groups = new Set(list.filter(onSpot).map(b => b.buildingId ?? b.id));
    return list.filter(b => !onSpot(b) && !groups.has(b.buildingId ?? b.id));
  }
}
