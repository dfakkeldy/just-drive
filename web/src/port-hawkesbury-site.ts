import { DamageGroups, Destructible } from './areas/destructible';
import { plazaParking } from './hawkesbury-lotrows';
import type { PartsDisplay } from './hawkesbury-motorvan';
import type { Fleet } from './hawkesbury-haulage';
import type { Stockyard } from './hawkesbury-stockyard';
import { fitBuildingCentre } from './hawkesbury-building-centre';
import type { Building } from './buildings';
import { TradeBuildings } from './hawkesbury-trades';
import type { Parked, Pushable, Solid } from './parked';
import { strips } from './site-solids';
import { seeded } from './site-kit';
import { apartmentCourt, macleanPair, waterfrontHouses } from './hawkesbury-waterfront-data';
import { plazaAisle } from './hawkesbury-entrances';
export { harbourDeck } from './hawkesbury-moorings';
export { townStreets } from './hawkesbury-streets';
export { lightPoles, lightPosts } from './street-light-plan';

/**
 * Port Hawkesbury from the public-safe dash cam brief (the project brief): the hardware and auto store front, the car
 * dealers, the two gas bars, the corner garage, and the furniture of the big lots (stall lines, fire lanes, accessible
 * stalls, light poles, row-end islands, teardrops, curbs, cart corrals). Positions are EPSG:2961 from the brief, the
 * game's own footprints and the NSTDB lot polygons. The street survey adds road details and corrects the
 * roof by the retaining wall. Commercial signs use the game's own art.
 *
 * A place has a local frame: +x runs along compass azimuth `az`, +z along az + 90 degrees, +y is up.
 */
export type P2 = [number, number];
export function toMap(p: { e: number; n: number; az: number }, x: number, z: number): P2 {
  const a = p.az * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
  return [p.e + x * s + z * c, p.n + x * c - z * s];
}
export interface PhPlace {
  e: number; n: number; az: number;
  /** Baked boxes these models replace, by their stored site (the largest wing of a split building). */
  replaces: P2[];
  /** Local footprint rectangles [x0, x1, z0, z1]: collision, tree clearing, and no stall is painted on them. */
  rects: [number, number, number, number][];
  /** Further local rectangles kept free of lot paint (a canopy's sales floor, cart bays), not solid. */
  unpainted?: [number, number, number, number][];
}

export const PH_PLACES = {
  // Game 36, 86.6 x 38.2 m. x runs west-north-west along the long side; the front (+z) faces 25 degrees, to Reeves St.
  hardware: { e: 628241.01, n: 5052612.96, az: 295, replaces: [[628241.01, 5052612.96]],
    rects: [[-43.3, 43.3, -19.1, 19.1], [3.4, 19.8, 19.1, 20.7]], unpainted: [[23, 43.3, 19.1, 26.1], [0.2, 3.4, 19.1, 21.4], [19.8, 22.9, 19.1, 21.4]] },
  // The plaza gas bar in the notch of the plaza lot, replacing game 398 (a house guessed from the map). +z faces Reeves St.
  gasBar: { e: 628482, n: 5052627, az: 115, replaces: [[628494.0, 5052628.32]], rects: [[4, 16, -11, -3.5]] },
  // Game 103 with its wings 3073 and 3074: the showroom at the west end, the service wing behind. +z faces Paint St.
  dealerA: { e: 629993.67, n: 5052957.48, az: 109, replaces: [[629993.67, 5052957.48]],
    rects: [[-29, -9.7, -14.6, 16.8], [-9.7, 5.3, -14.2, -6.9], [5.3, 31.7, -14.1, -1.4]] },
  // Game 1991 (an OSM guess, 46 x 37 m): the second dealer; its showroom (-x) faces Paint St to the west. Its west face
  // stands at x = -19.5, clear of the lidar building 2383 at its north-west corner (kept).
  dealerB: { e: 630095.25, n: 5052850.71, az: 98, replaces: [[630095.25, 5052850.71]], rects: [[-19.5, 23, -18.5, 18.5]] },
  // The east gas station on the unpaved lot P12: canopy facing south-south-west, kiosk behind it.
  eastGas: { e: 630027, n: 5053046, az: 110, replaces: [], rects: [[-6, 6, -20, -12]] },
  // Game 1133, the corner garage: x runs north-north-east along Sydney Rd, -z (west) faces the road, -x faces Granville St.
  garage: { e: 628217.94, n: 5052158.02, az: 27, replaces: [[628217.94, 5052158.02]], rects: [[-9.7, 9.7, -6.1, 6.1]] },
} satisfies Record<string, PhPlace>;
export type PlaceName = keyof typeof PH_PLACES;

export function toLocal(p: { e: number; n: number; az: number }, e: number, n: number): P2 {
  const a = p.az * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), de = e - p.e, dn = n - p.n;
  return [de * s + dn * c, de * c - dn * s];
}

/** Blank pylons: map point, the azimuth of their drawn frame's +x (it runs across the face; the face looks along az ± 90), the
 *  half sizes of their solid body along x and z of that frame. The drawing and the solid both read this table. */
export interface Sign { at: P2; az: number; half: number; halfWidth: number }
export const PH_SIGNS = {
  /** The hardware store's pylon (a white box on two posts with a reader board) at the lot's west entrance. */
  hardwarePylon: { at: [628190, 5052667], az: 25, half: 2.4, halfWidth: 0.6 },
  /** The plaza's multi-tenant pylon. */
  plazaPylon: { at: [628455, 5052655], az: 24, half: 1.8, halfWidth: 0.5 },
  /** The tall white pylon of the first dealer (in its planted bed) and the dark slab pylon of the second. */
  dealerAPylon: { at: [629944, 5052967], az: 109, half: 0.8, halfWidth: 0.45 },
  dealerBPylon: { at: toMap({ e: 630095.25, n: 5052850.71, az: 98 }, -38.5, 12), az: 98, half: 1.25, halfWidth: 0.32 },
  /** The big-box store's pylon at the lot entrance from Highway 4 (the store is in the land). The brief's point
   *  (629800, 5052725) is 1.4 m from the store's west block (3222) in the land with big_buildings, so it stands 17 m
   *  south-west of it, clear of the block. */
  bigBoxPylon: { at: [629792, 5052710], az: 60, half: 2.3, halfWidth: 0.45 },
} satisfies Record<string, Sign>;
/** Small things on their own map points. */
export const PH_ITEMS = {
  hardwareHydrant: [628281.144, 5052675.257] as P2,
  /** Wooden utility poles with cobra heads at the garage corner (the lot's south-west corner, and across Sydney Rd), and
   *  the azimuth of each arm (toward Sydney Rd). */
  garageLamps: [[628189.99, 5052139.63], [628193.56, 5052185.04]] as P2[],
  garageLampArms: [322, 114],
};
/** Radius (m) kept free of stall paint round each item. */
const ITEM_CLEAR = 3;

// ---- lots ----------------------------------------------------------------------------------------------------------
/**
 * A big lot. `rings`: the NSTDB polygon with the lidar and game outlines cut out (outer ring first, then holes).
 * Stalls (2.7 x 5.5 m) stand in double rows with 7 m aisles; their lines run along `az`, the direction away from the
 * store front at `anchor`. Lot positions in (w, u): w along az, u along az + 90 degrees, metres from the anchor.
 */
export interface LotSpec {
  rings: P2[][]; az: number; anchor: P2;
  /** w of the first stall band (after the fire lane along the store front). */
  start: number;
  paint: 'yellow' | 'white';
  pole: { h: number; heads: 1 | 2 | 3 | 4; curved?: boolean };
  /** Minimum spacing between light poles (m). */
  spacing: number;
  fireLane: boolean;
  /** Accessible stalls start nearest this lot point (w, u). */
  accessible?: P2;
  /** Cart corrals (open rails) and cart shelters (roofed), at the stall nearest each lot point. */
  corrals?: P2[]; shelters?: P2[];
  /** The arched canopy corral (plaza). */
  arched?: P2[];
  /** Raised curbed teardrop islands at the entrances: lot point (w, u) and length along w. */
  teardrops?: [number, number, number][];
  /** Parked vehicles: full near `near` (lot point), thinning with distance. `display`: a dealer's full rows. */
  occupancy: { near: P2; peak: number; reach: number; display?: boolean };
  seed: number;
}

const RINGS: Record<string, P2[][]> = {
  P2: [[[629839.0, 5052958.0], [629906.0, 5052934.0], [629909.0, 5052945.0], [629918.0, 5052942.0], [629923.0, 5052940.0], [629921.0, 5052929.0], [629946.0, 5052920.0], [629948.0, 5052926.0], [629955.0, 5052926.0], [629956.0, 5052922.0], [629972.0, 5052916.0], [629974.0, 5052920.0], [629979.0, 5052917.0], [630049.0, 5052890.0], [630069.0, 5052877.0], [630071.0, 5052871.0], [630075.0, 5052872.0], [630075.0, 5052863.0], [630069.0, 5052861.0], [630067.0, 5052837.0], [630069.0, 5052826.0], [630011.0, 5052752.0], [630009.0, 5052755.0], [630000.0, 5052747.0], [629992.0, 5052749.0], [629986.0, 5052752.0], [629906.0, 5052733.0], [629890.0, 5052740.0], [629824.0, 5052737.0], [629778.0, 5052747.0], [629777.0, 5052750.0], [629763.0, 5052754.0], [629774.0, 5052809.0], [629781.0, 5052814.0], [629777.0, 5052819.0], [629777.0, 5052833.0], [629786.0, 5052860.0], [629804.0, 5052888.0], [629815.0, 5052906.0]],
    [[629825.2, 5052763.1], [629810.6, 5052776.9], [629806.7, 5052789.5], [629803.6, 5052792.2], [629798.9, 5052794.5], [629796.2, 5052799.5], [629799.4, 5052806.4], [629809.9, 5052809.0], [629814.2, 5052813.9], [629856.3, 5052835.8], [629871.1, 5052840.9], [629880.1, 5052845.1], [629887.6, 5052847.6], [629895.2, 5052855.3], [629917.5, 5052867.5], [629935.6, 5052874.5], [629953.6, 5052883.4], [629960.6, 5052883.7], [629964.6, 5052887.3], [629975.4, 5052892.3], [629980.6, 5052890.5], [629982.2, 5052884.7], [629986.7, 5052881.6], [629986.4, 5052877.1], [629991.3, 5052877.4], [629994.4, 5052876.7], [629996.6, 5052871.3], [630004.4, 5052868.5], [630020.5, 5052836.5], [630023.1, 5052826.8], [630028.3, 5052818.0], [630025.3, 5052817.4], [630023.5, 5052810.4], [630012.3, 5052808.3], [629983.4, 5052793.7], [629961.4, 5052786.4], [629928.4, 5052765.0], [629912.6, 5052761.5], [629901.4, 5052755.5], [629888.0, 5052753.3], [629878.0, 5052753.3], [629871.8, 5052749.4], [629853.0, 5052754.0], [629834.5, 5052756.3], [629832.5, 5052760.1], [629828.0, 5052759.8]]],
  P3: [[[629918.0, 5053046.0], [629901.0, 5053052.0], [629902.0, 5053055.0], [629852.0, 5053074.0], [629844.0, 5053075.0], [629841.0, 5053063.0], [629818.0, 5053072.0], [629815.0, 5053062.0], [629818.0, 5053052.0], [629838.0, 5052985.0], [629842.0, 5052979.0], [629931.0, 5052949.0], [629936.0, 5052949.0], [629958.0, 5052994.0], [629959.0, 5052999.0], [629946.0, 5053016.0], [629949.0, 5053024.0], [629949.0, 5053034.0], [629930.0, 5053041.0], [629927.0, 5053038.0], [629920.0, 5053038.0], [629918.0, 5053041.0], [629918.0, 5053046.0]]],
  P4: [[[630032.0, 5053035.0], [630082.7, 5053014.6], [630082.9, 5053012.5], [630098.0, 5053006.7], [630098.0, 5053006.0], [630132.6, 5052993.4], [630133.0, 5052992.0], [630127.0, 5052987.0], [630101.0, 5052958.0], [630074.0, 5052925.0], [630061.0, 5052920.0], [630051.0, 5052928.0], [630034.0, 5052911.0], [630028.0, 5052898.0], [630015.0, 5052890.0], [630010.0, 5052893.0], [629937.0, 5052919.0], [629948.0, 5052939.0], [629961.0, 5052961.0], [629972.0, 5052994.0], [629978.0, 5053004.0], [629986.0, 5053013.0]],
    [[629959.9, 5052951.5], [629969.9, 5052983.5], [629989.6, 5052976.7], [630028.4, 5052963.5], [630024.3, 5052948.4], [630017.3, 5052931.4]]],
  P5: [[[628516.0, 5052638.0], [628480.0, 5052650.0], [628468.0, 5052647.0], [628450.0, 5052603.0], [628407.0, 5052623.0], [628398.0, 5052608.0], [628387.0, 5052612.0], [628372.0, 5052647.0], [628351.0, 5052633.0], [628338.0, 5052628.0], [628333.0, 5052636.0], [628325.0, 5052639.0], [628309.0, 5052673.0], [628326.0, 5052679.0], [628329.0, 5052676.0], [628332.0, 5052676.0], [628334.0, 5052672.0], [628341.0, 5052674.0], [628352.0, 5052678.0], [628351.0, 5052681.0], [628364.0, 5052687.0], [628371.0, 5052721.0], [628364.0, 5052745.0], [628358.0, 5052749.0], [628347.0, 5052767.0], [628342.0, 5052770.0], [628341.0, 5052775.0], [628350.0, 5052782.0], [628363.0, 5052784.0], [628370.0, 5052779.0], [628387.0, 5052789.0], [628418.0, 5052770.0], [628418.0, 5052768.0], [628450.0, 5052754.0], [628454.0, 5052756.0], [628483.0, 5052744.0], [628487.0, 5052740.0], [628492.0, 5052740.0], [628538.0, 5052719.0], [628554.0, 5052684.0], [628548.0, 5052681.0]],
    // The old cut-out spanned the first two parking rows.
    [[628386.04, 5052750.62], [628348.4, 5052767.1], [628379.3, 5052835.7], [628494, 5052783.2],
     [628474.71, 5052739.69], [628397.64, 5052775.56], [628386.04, 5052750.62]]],
  P6: [[[628271.0, 5052673.0], [628277.0, 5052685.0], [628289.0, 5052680.0], [628282.0, 5052668.0], [628337.0, 5052642.0], [628334.0, 5052635.0], [628338.0, 5052633.0], [628325.0, 5052604.0], [628321.0, 5052604.0], [628294.0, 5052542.0], [628268.0, 5052553.0], [628290.0, 5052605.0], [628287.0, 5052610.0], [628288.0, 5052612.0], [628210.0, 5052649.0], [628204.0, 5052646.0], [628200.0, 5052648.0], [628200.0, 5052652.0], [628214.0, 5052680.0], [628225.0, 5052679.0], [628257.0, 5052665.0]]],
};

const YELLOW = 'yellow', WHITE = 'white';
export const PH_LOTS = {
  // The big-box lot: rows perpendicular to the store front (lines along 150-330 degrees), clusters of heads.
  P2: { rings: RINGS.P2, az: 330, anchor: [629889.5, 5052847], start: 8.5, paint: YELLOW, pole: { h: 11.5, heads: 3 }, spacing: 32, fireLane: true,
    accessible: [9, -6], corrals: [[30, -40], [30, 30], [66, -10]], occupancy: { near: [10, 0], peak: 0.55, reach: 70 }, seed: 2 },
  // The east-plaza grocery lot: double yellow lines along 20-200 degrees, one head on a 10 m pole about 25 m apart.
  P3: { rings: RINGS.P3, az: 200, anchor: [629889, 5053064], start: 8.5, paint: YELLOW, pole: { h: 10, heads: 1 }, spacing: 25, fireLane: true,
    accessible: [9, -3], shelters: [[28, -20], [28, 18]], occupancy: { near: [10, 0], peak: 0.7, reach: 55 }, seed: 3 },
  // The first dealer's display lot: rows nose-in to Paint St, white lines, every space taken.
  P4: { rings: RINGS.P4, az: 21, anchor: [629987.2, 5052938.6], start: -24, paint: WHITE, pole: { h: 9, heads: 2 }, spacing: 28, fireLane: false,
    occupancy: { near: [0, 0], peak: 0.92, reach: 400, display: true }, seed: 4 },
  // The Reeves St plaza lot: yellow, along 24-204 degrees, 12 m poles with two flat heads.
  P5: { rings: RINGS.P5, az: 204.96, anchor: [628463.11, 5052762.17], start: 26.46, paint: YELLOW, pole: { h: 12, heads: 2 }, spacing: 30, fireLane: true,
    accessible: [26.46, 40.4], arched: [[63.26, 21.5], [81.5, 10.7], [99.58, 21.5]],
    occupancy: { near: [49, 32], peak: 0.59, reach: 47 }, seed: 5 },
  // The hardware store lot: perpendicular stalls along 25-205 degrees, 12 m poles with one curved arm, teardrops.
  P6: { rings: RINGS.P6, az: 25, anchor: [628249.08, 5052630.27], start: 8.5, paint: YELLOW, pole: { h: 12, heads: 1, curved: true }, spacing: 30, fireLane: true,
    accessible: [9, -11.6], corrals: [[30, -2]], teardrops: [[44, 7.6, 8], [22, -50, 7]], occupancy: { near: [10, -11.6], peak: 0.6, reach: 55 }, seed: 6 },
} satisfies Record<string, LotSpec>;
export type LotName = keyof typeof PH_LOTS;

/** Asphalt and concrete pads drawn over grass where a forecourt has no lot polygon: [place, x0, x1, z0, z1, kind]. */
export const PH_PADS: [PlaceName, number, number, number, number, 'asphalt' | 'concrete'][] = [
  ['gasBar', -15, 20, -14, 15, 'asphalt'], ['gasBar', -9, 9, 0.5, 11.5, 'concrete'],
  ['eastGas', -20, 20, -24, 14, 'asphalt'], ['eastGas', -9, 9, -4.5, 6.5, 'concrete'],
  ['dealerB', -37.5, -19.5, -7, 18.5, 'asphalt'], ['dealerB', -19.5, 23, 18.5, 26, 'asphalt'],
];
/** The corner garage's apron (the brief's P1, from the road offsets; its Sydney Rd edge pulled in 0.6 m off the
 *  carriageway), as convex map quads hugging the garage model.
 *  The land builder paves P1; until the paved layer has it, this asphalt is drawn (a quad over paved ground is left out). */
const G = (x: number, z: number) => toMap(PH_PLACES.garage, x, z);
export const GARAGE_APRON: P2[][] = [
  [[628197.74, 5052161.76], [628206.32, 5052181.42], G(9.7, -6.1), G(-9.7, -6.1)],
  [[628187.4, 5052141.04], [628197.74, 5052161.76], G(-9.7, -6.1), [628208, 5052133]],
  [[628208, 5052133], G(-9.7, -6.1), G(-9.7, 6.1), G(-9.7, 6.1)],
  [[628206.32, 5052181.42], [628229, 5052168], G(9.7, 6.1), G(9.7, -6.1)],
];
/** Vehicles that belong to a place, not a lot: [place, x, z, azimuth offset from the place's, type, colour]. */
export const PLACE_VEHICLES: [PlaceName, number, number, number, 0 | 1 | 2, number][] = [
  // The garage: nose-in to the west wall by the office, and a row along the Sydney Rd edge.
  ['garage', -5.3, -9.4, 90, 2, 0x46484c], ['garage', -8.2, -9.2, 90, 0, 0xb4b7b9],
  // (Not north of the garage: the land's P1 leaves that strip as grass, as the brief allows.)
  ['garage', -4.5, -15.5, 0, 1, 0x7a1f1c], ['garage', 1.5, -15.8, 0, 2, 0xd9d9d4],
  // The second dealer's display rows on its forecourt, nose to Paint St.
  ...[-34, -27.5].flatMap(x => [-5.5, -2.4, 0.7, 3.8, 6.9, 10, 13.1, 16.2].map((z, i) =>
    ['dealerB', x, z, 180, ((i + (x > -30 ? 1 : 0)) % 3) as 0 | 1 | 2, [0xd9d9d4, 0x46484c, 0xb4b7b9, 0x7a1f1c, 0x24364f][(i + (x > -30 ? 2 : 0)) % 5]] as [PlaceName, number, number, number, 0 | 1 | 2, number])),
];

/** What builds together: each group is one build and one mesh per surface pattern. */
export const PH_GROUPS = {
  reeves: { places: ['hardware'], lots: ['P6'], items: [PH_SIGNS.hardwarePylon.at, PH_ITEMS.hardwareHydrant] },
  plaza: { places: ['gasBar'], lots: ['P5'], items: [PH_SIGNS.plazaPylon.at] },
  eastNorth: { places: ['dealerA', 'eastGas'], lots: ['P3', 'P4'], items: [PH_SIGNS.dealerAPylon.at] },
  eastSouth: { places: ['dealerB'], lots: ['P2'], items: [PH_SIGNS.dealerBPylon.at, PH_SIGNS.bigBoxPylon.at] },
  garage: { places: ['garage'], lots: [], items: [...PH_ITEMS.garageLamps, ...GARAGE_APRON.flat()] },
} satisfies Record<string, { places: PlaceName[]; lots: LotName[]; items: P2[] }>;
export type GroupName = keyof typeof PH_GROUPS;

// ---- plane geometry ------------------------------------------------------------------------------------------------
export function inRing(p: P2, ring: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function inLot(p: P2, rings: P2[][]): boolean { return inRing(p, rings[0]) && !rings.slice(1).some(h => inRing(p, h)); }
export function segDist(p: P2, a: P2, b: P2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** A building's outline in map metres (its own footprint, or the box from its centre, axis and size). */
export function outline(b: Building): P2[] {
  if (b.footprint && b.footprint.length >= 3) return b.footprint as P2[];
  const a = b.axisDeg * Math.PI / 180, ux = Math.sin(a), uy = Math.cos(a), l = b.length / 2, w = b.width / 2;
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([s, t]) => [b.x + ux * l * s + uy * w * t, b.y + uy * l * s - ux * w * t] as P2);
}

/** The paved layer's class tiles (2 m cells, 256 m tiles, named i_j from the origin), as the game and the bake read them. */
export const PAVED_ORIGIN: P2 = [591500, 5103332];
export const PAVED_TILE = 256, PAVED_RES = 2, PAVED_SIDE = 128;
export function pavedKeys(box: [number, number, number, number]): string[] {
  const keys: string[] = [];
  for (let i = Math.floor((box[0] - PAVED_ORIGIN[0]) / PAVED_TILE); i <= Math.floor((box[2] - PAVED_ORIGIN[0]) / PAVED_TILE); i++)
    for (let j = Math.floor((PAVED_ORIGIN[1] - box[3]) / PAVED_TILE); j <= Math.floor((PAVED_ORIGIN[1] - box[1]) / PAVED_TILE); j++) keys.push(`${i}_${j}`);
  return keys;
}
/** A paved test over loaded tiles (a missing tile is unpaved). */
export function pavedTest(tiles: Map<string, Uint8Array | null>): (p: P2) => boolean {
  return ([e, n]) => {
    const fi = (e - PAVED_ORIGIN[0]) / PAVED_TILE, fj = (PAVED_ORIGIN[1] - n) / PAVED_TILE, i = Math.floor(fi), j = Math.floor(fj);
    const t = tiles.get(`${i}_${j}`);
    if (!t) return false;
    const c = Math.floor((fi - i) * PAVED_SIDE), r = Math.floor((fj - j) * PAVED_SIDE);
    return t[r * PAVED_SIDE + c] === 1;
  };
}

/** Map roads in a lot's neighbourhood: segments with the half width of their carriageway. */
export interface MapRoad { pts: P2[]; halfWidth: number }
/** Roads and outlines bucketed in 16 m cells, so the thousands of paint tests of a big lot each look at a few. */
const CELL = 16, REACH = 2;
export class Clearance {
  private segs = new Map<string, [P2, P2, number][]>();
  private shapes = new Map<string, { ring: P2[]; box: [number, number, number, number] }[]>();
  constructor(box: [number, number, number, number], roads: MapRoad[], buildings: Building[], private circles: [number, number, number][] = [], readonly paved: (p: P2) => boolean = () => true) {
    const [e0, n0, e1, n1] = box, pad = CELL * REACH;
    for (const r of roads) for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i];
      if (Math.max(a[0], b[0]) < e0 - pad || Math.min(a[0], b[0]) > e1 + pad || Math.max(a[1], b[1]) < n0 - pad || Math.min(a[1], b[1]) > n1 + pad) continue;
      this.put(this.segs, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], 0, [a, b, r.halfWidth]);
    }
    for (const b of buildings) {
      const ring = outline(b), xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
      const bb: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      if (bb[2] < e0 - 5 || bb[0] > e1 + 5 || bb[3] < n0 - 5 || bb[1] > n1 + 5) continue;
      this.put(this.shapes, bb, 2, { ring, box: bb });
    }
  }
  private put<T>(grid: Map<string, T[]>, [e0, n0, e1, n1]: number[], grow: number, item: T): void {
    for (let i = Math.floor((e0 - grow) / CELL); i <= Math.floor((e1 + grow) / CELL); i++) for (let j = Math.floor((n0 - grow) / CELL); j <= Math.floor((n1 + grow) / CELL); j++) {
      const k = `${i}_${j}`, list = grid.get(k); if (list) { if (!list.includes(item)) list.push(item); } else grid.set(k, [item]);
    }
  }
  addShape(ring: P2[]): void {
    const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]), bb: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    this.put(this.shapes, bb, 2, { ring, box: bb });
  }
  /** Metres from a point to the nearest carriageway edge (negative on it), looked for within 32 m (farther: 32). */
  roadGap(p: P2): number {
    let best = CELL * REACH;
    const i0 = Math.floor(p[0] / CELL), j0 = Math.floor(p[1] / CELL);
    for (let i = i0 - REACH; i <= i0 + REACH; i++) for (let j = j0 - REACH; j <= j0 + REACH; j++)
      for (const [a, b, hw] of this.segs.get(`${i}_${j}`) ?? []) best = Math.min(best, segDist(p, a, b) - hw);
    return best;
  }
  /** Inside a building outline or a model, or within `margin` (at most 2 m) of one. */
  built(p: P2, margin: number): boolean {
    for (const s of this.shapes.get(`${Math.floor(p[0] / CELL)}_${Math.floor(p[1] / CELL)}`) ?? []) {
      if (p[0] < s.box[0] - margin || p[0] > s.box[2] + margin || p[1] < s.box[1] - margin || p[1] > s.box[3] + margin) continue;
      if (inRing(p, s.ring)) return true;
      for (let i = 0; i < s.ring.length; i++) if (segDist(p, s.ring[i], s.ring[(i + 1) % s.ring.length]) < margin) return true;
    }
    return false;
  }
  item(p: P2): boolean { return this.circles.some(([e, n, r]) => Math.hypot(p[0] - e, p[1] - n) < r); }
  /** Free to paint: not on a road (with `road` metres of margin), not on or within `margin` of a building. */
  free(p: P2, road = 1, margin = 1): boolean { return this.roadGap(p) > road && !this.built(p, margin) && !this.item(p); }
}

export type CellKind = 'stall' | 'island' | 'accessible' | 'aisle' | 'corral' | 'shelter' | 'arched';
export interface Cell { band: number; j: number; w0: number; w1: number; u0: number; u1: number; kind: CellKind; parked?: { type: 0 | 1 | 2; colour: number; nose: number } }
/** Body length by type (parked.ts PARKED_SIZE). */
const LENGTH = [4.5, 4.7, 5.7];
/** A parked vehicle's centre in its stall (lot w, u) and azimuth: pulled toward the row's back line, but never so far
 *  that it passes the line (a pickup is longer than the stall, so it stands centred and a little out). */
export function parkedPose(lot: LotSpec, c: Cell): { w: number; u: number; az: number } {
  const p = c.parked!, shift = Math.min(0.25, (STALL_D - LENGTH[p.type]) / 2 - 0.05);
  const back = c.band % 2 === 0 ? 1 : -1;   // the row's shared back line: band A's far edge, band B's near edge
  return { w: (c.w0 + c.w1) / 2 + back * shift, u: (c.u0 + c.u1) / 2, az: lot.az + (p.nose > 0 ? 0 : 180) };
}
/** Solids of a lot's own furniture: every light pole and every corral or shelter (islands and curbs are mountable). */
export function lotSolids(lot: LotSpec, layout: LotLayout, world: (e: number, n: number) => { x: number; z: number }, damage?:DamageGroups): Solid[] {
  const out: Solid[] = [], h = lot.az * Math.PI / 180;
  const radius=lot===PH_LOTS.P5 ? .54 : .35;
  for (const pole of layout.poles) {
    const s={ ...world(...lotToMap(lot,...pole)), half:radius, halfWidth:radius, heading:h };
    damage?.get(pole,'lamp').bind([s]);
    out.push(s);
  }
  for (const c of layout.cells) if (c.kind === 'corral' || c.kind === 'shelter' || c.kind === 'arched') {
    out.push({ ...world(...lotToMap(lot, (c.w0 + c.w1) / 2, (c.u0 + c.u1) / 2)), half: (c.w1-c.w0) / 2 - 0.35, halfWidth: c.kind === 'arched' ? 1.3 : 0.85, heading: h });
    damage?.get(c,c.kind).bind(out.slice(-1));
  }
  return out.flatMap(strips);
}
export interface LotLayout {
  cells: Cell[];
  /** Stall lines and hatching, as lot-local segments [w0, u0, w1, u1]. */
  lines: [number, number, number, number][];
  hatch: [number, number, number, number][];
  /** Light poles (lot points). */
  poles: [number, number][];
  /** Curb pieces along the lot's outer edge (map points). */
  curbs: [P2, P2][];
  teardrops: [number, number, number][];
}

export const STALL_W = 2.7, STALL_D = 5.5, AISLE = 7, PERIOD = 2 * STALL_D + AISLE;
const FIRE_LANE: [number, number] = [1.6, 6.4];
/** Hatching: 45-degree strokes across the rectangle w0..w1 by u0..u1, `step` apart along u, clipped to it. */
export function diagonals(w0: number, w1: number, u0: number, u1: number, step: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let c = u0 - (w1 - w0) + step / 2; c < u1; c += step) {   // the stroke is u = c + (w - w0)
    const a = Math.max(w0, w0 + u0 - c), b = Math.min(w1, w0 + u1 - c);
    if (b - a > 0.05) out.push([a, c + a - w0, b, c + b - w0]);
  }
  return out;
}

export function lotToMap(lot: LotSpec, w: number, u: number): P2 { return toMap({ e: lot.anchor[0], n: lot.anchor[1], az: lot.az }, w, u); }
export function lotBox(lot: LotSpec): [number, number, number, number] {
  const xs = lot.rings[0].map(p => p[0]), ys = lot.rings[0].map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Body colours of a lot: mostly white, silver, grey and black, some blue and red (as parked.ts). */
const COLOURS = [0xd9d9d4, 0xd9d9d4, 0xb4b7b9, 0xb4b7b9, 0x6f7376, 0x6f7376, 0x46484c, 0x46484c, 0x24364f, 0x7a1f1c, 0x4f5b4a, 0x8a8271, 0x2f3a45];

function perimeter(ring:P2[],clear:Clearance){
  // Curbs along the outer edge, where grass lies outside: every 2 m, not across a road or against a building.
  const curbs: [P2, P2][] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.5) continue;
    const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len, n = Math.max(1, Math.round(len / 2));
    for (let k = 0; k < n; k++) {
      const p0: P2 = [a[0] + dx * len * k / n, a[1] + dy * len * k / n], p1: P2 = [a[0] + dx * len * (k + 1) / n, a[1] + dy * len * (k + 1) / n];
      const m: P2 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], side = inRing([m[0] - dy * 0.6, m[1] + dx * 0.6], ring) ? 1 : -1;
      const outside: P2 = [m[0] + dy * 2 * side, m[1] - dx * 2 * side];
      const inside: P2 = [m[0] - dy * 1.2 * side, m[1] + dx * 1.2 * side];
      if (clear.roadGap(m) < 2.5 || clear.roadGap(outside) < 1 || clear.built(outside, 0.5) || clear.built(m, 0.5) || !clear.paved(inside) || clear.paved(outside)) continue;
      curbs.push([p0, p1]);
    }
  }
  return curbs;
}

function fillStalls(lot:LotSpec,cells:Cell[],blocked?:ReadonlySet<Cell>){
  // Parked vehicles: nose into the stall, toward the row's back line.
  const rnd = seeded(lot.seed * 9973 + 17), o = lot.occupancy;
  for (const c of cells) {
    if (blocked?.has(c)) continue;
    if (c.kind !== 'stall' && c.kind !== 'accessible') continue;
    const d = Math.hypot((c.w0 + c.w1) / 2 - o.near[0], (c.u0 + c.u1) / 2 - o.near[1]);
    const p = o.display ? o.peak : o.peak * Math.exp(-d / o.reach) + 0.04;
    const r = rnd(), t = rnd(), col = rnd();
    if (r >= (c.kind === 'accessible' ? p * 0.5 : p)) continue;
    c.parked = { type: (t < (o.display ? 0.4 : 0.3) ? 2 : t < 0.65 ? 1 : 0) as 0 | 1 | 2, colour: COLOURS[Math.floor(col * COLOURS.length)],
      // A dealer's display rows all face the street (the anchor side); elsewhere vehicles nose into the row.
      nose: o.display ? -1 : c.band % 2 === 0 ? 1 : -1 };
  }
}

/**
 * Lay out one lot: double rows of stalls inside the lot polygon, off every road, building and model; islands at row
 * ends and every twelfth stall; light poles on the islands; accessible stalls, corrals and parked vehicles; curbs
 * along the outer edge where it meets grass (not where a road or a building meets it).
 */
export function layoutLot(lot: LotSpec, clear: Clearance): LotLayout {
  const ring = lot.rings[0], local = ring.map(([e, n]) => toLocal({ e: lot.anchor[0], n: lot.anchor[1], az: lot.az }, e, n));
  const wMin = Math.min(...local.map(p => p[0])), wMax = Math.max(...local.map(p => p[0]));
  const uMin = Math.min(...local.map(p => p[1])), uMax = Math.max(...local.map(p => p[1]));
  const at = (w: number, u: number) => lotToMap(lot, w, u);
  // The fire lane runs along a store front, 1.6 to 6.4 m out from it. The front is found in each column: the nearest
  // building face within 8 m either side of the anchor line (a land block can stand a few metres off the lidar line).
  const fronts = new Map<number, number | null>();
  const front = (j: number): number | null => {
    if (!lot.fireLane) return null;
    if (!fronts.has(j)) {
      const u = (j + 0.5) * STALL_W;
      let f: number | null = null;
      for (let w = 8; w >= -8; w -= 0.25) if (clear.built(at(w, u), 0)) { f = w + 0.25; break; }
      fronts.set(j, f);
    }
    return fronts.get(j)!;
  };
  const ok = (w0: number, w1: number, u0: number, u1: number) => {
    const inset = 0.3, pts = [[w0 + inset, u0 + inset], [w1 - inset, u0 + inset], [w1 - inset, u1 - inset], [w0 + inset, u1 - inset], [(w0 + w1) / 2, (u0 + u1) / 2]];
    return pts.every(([w, u]) => { const p = at(w, u); return inLot(p, lot.rings) && clear.paved(p) && clear.free(p, 1.2, 0.8); });
  };
  if(lot===PH_LOTS.P5){
    const {cells,poles,lines,hatch,blocked}=plazaParking(ok,lot.arched??[],STALL_W,STALL_D);
    fillStalls(lot,cells,blocked);
    return {cells,poles,lines,hatch,curbs:perimeter(ring,clear),teardrops:[]};
  }
  // Bands: two stall bands then an aisle, repeating from `start` both ways.
  const bands: [number, number][] = [];
  const k0 = Math.floor((wMin - lot.start) / PERIOD) - 1, k1 = Math.ceil((wMax - lot.start) / PERIOD) + 1;
  for (let k = k0; k <= k1; k++) {
    const w = lot.start + k * PERIOD;
    if (w + 2 * STALL_D < wMin || w > wMax) continue;
    bands.push([w, w + STALL_D], [w + STALL_D, w + 2 * STALL_D]);
  }
  const cells: Cell[] = [];
  const j0 = Math.floor(uMin / STALL_W) - 1, j1 = Math.ceil(uMax / STALL_W) + 1;
  bands.forEach(([w0, w1], band) => {
    for (let j = j0; j <= j1; j++) {
      const u0 = j * STALL_W, u1 = u0 + STALL_W;
      const f = front(j);
      if (f !== null && w0 < f + FIRE_LANE[1] + 0.5 && w1 > f + FIRE_LANE[0] - 0.5) continue;   // never a stall on the fire lane
      if (ok(w0, w1, u0, u1)) cells.push({ band, j, w0, w1, u0, u1, kind: 'stall' });
    }
  });
  // Teardrops first: no stall, island or line is painted under one (its box with 0.3 m to spare).
  const teardrops = (lot.teardrops ?? []).filter(([w, u, l]) => [[w - l / 2, u], [w + l / 2, u], [w, u - 1.6], [w, u + 1.6]].every(([a, b]) => { const p = at(a, b); return inLot(p, lot.rings) && clear.paved(p) && clear.free(p, 1.5, 1); }));
  cells.splice(0, cells.length, ...cells.filter(c => !teardrops.some(([w, u, l]) => c.w1 > w - l / 2 - 0.3 && c.w0 < w + l / 2 + 0.3 && c.u1 > u - 1.9 && c.u0 < u + 1.9)));
  // Runs of stalls in each band: the end stalls of a run of five or more are islands, and every twelfth stall
  // (by its column, so the two bands of a double row agree) when the run goes on three stalls beyond it.
  const byBand = new Map<number, Map<number, Cell>>();
  for (const c of cells) { const m = byBand.get(c.band) ?? new Map(); m.set(c.j, c); byBand.set(c.band, m); }
  for (const m of byBand.values()) {
    const js = [...m.keys()].sort((a, b) => a - b);
    let s = 0;
    while (s < js.length) {
      let e = s; while (e + 1 < js.length && js[e + 1] === js[e] + 1) e++;
      // A run of one or two stalls left in a corner reads as stray paint: it is not painted.
      if (e - s + 1 < 3 && !lot.occupancy.display) for (let i = s; i <= e; i++) m.get(js[i])!.kind = 'none' as CellKind;
      if (e - s + 1 >= 5) {
        m.get(js[s])!.kind = 'island'; m.get(js[e])!.kind = 'island';
        for (let i = s + 3; i <= e - 3; i++) if (((js[i] % 12) + 12) % 12 === 6) m.get(js[i])!.kind = 'island';
      }
      s = e + 1;
    }
  }
  for (const m of byBand.values()) for (const [j, c] of [...m]) if ((c.kind as string) === 'none') m.delete(j);
  cells.splice(0, cells.length, ...cells.filter(c => (c.kind as string) !== 'none'));
  // Light poles in the middle of the islands (clear of a long pickup across the row), at least `spacing` apart.
  const poles: [number, number][] = [];
  const candidates = cells.filter(c => c.kind === 'island').map(c => [(c.w0 + c.w1) / 2, (c.u0 + c.u1) / 2] as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const p of candidates) if (!poles.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < lot.spacing)) poles.push(p);
  // Accessible stalls: six free stalls in one band nearest the entrance, as stall, loading aisle, stall, stall, aisle, stall.
  if (lot.accessible) {
    const [aw, au] = lot.accessible;
    let best: Cell[] | null = null, bestD = Infinity;
    for (const m of byBand.values()) for (const c of m.values()) {
      const run = Array.from({ length: 6 }, (_, i) => m.get(c.j + i));
      if (run.some(x => !x || x.kind !== 'stall')) continue;
      const d = Math.hypot((c.w0 + c.w1) / 2 - aw, c.u0 + 3 * STALL_W - au);
      if (d < bestD) { bestD = d; best = run as Cell[]; }
    }
    if (best) best.forEach((c, i) => { c.kind = i === 1 || i === 4 ? 'aisle' : 'accessible'; });
  }
  const nearest = (p: P2, kind: CellKind) => {
    let best: Cell | null = null, d = Infinity;
    for (const c of cells) if (c.kind === 'stall') { const x = Math.hypot((c.w0 + c.w1) / 2 - p[0], (c.u0 + c.u1) / 2 - p[1]); if (x < d) { d = x; best = c; } }
    if (best) best.kind = kind;
  };
  for (const p of lot.corrals ?? []) nearest(p, 'corral');
  for (const p of lot.shelters ?? []) nearest(p, 'shelter');
  for (const p of lot.arched ?? []) nearest(p, 'arched');
  fillStalls(lot,cells);
  // Lines: the two long sides of every painted cell (shared sides once).
  const lines: [number, number, number, number][] = [];
  const painted = (c: Cell | undefined) => !!c && c.kind !== 'island';
  for (const m of byBand.values()) {
    const js = [...m.keys()].sort((a, b) => a - b);
    for (const j of js) {
      const c = m.get(j)!;
      if (painted(c) || painted(m.get(j - 1))) lines.push([c.w0, c.u0, c.w1, c.u0]);
      if (painted(c) && !m.has(j + 1)) lines.push([c.w0, c.u1, c.w1, c.u1]);
    }
  }
  // Hatching: the loading aisles beside accessible stalls, and the fire lane where a building stands behind it.
  const hatch: [number, number, number, number][] = [];
  for (const c of cells) if (c.kind === 'aisle') hatch.push([c.w0, c.u0, c.w0, c.u1], [c.w1, c.u0, c.w1, c.u1], ...diagonals(c.w0, c.w1, c.u0, c.u1, 0.9));
  if (lot.fireLane) {
    const step = 1.4;
    for (let j = Math.floor(uMin / STALL_W); j <= Math.ceil(uMax / STALL_W); j++) {
      const u0 = j * STALL_W, u1 = u0 + STALL_W, f = front(j);
      if (f === null) continue;
      const f0 = f + FIRE_LANE[0], f1 = f + FIRE_LANE[1];
      const inside = [[f0 + 0.2, u0 + 0.1], [f1 - 0.2, u0 + 0.1], [f0 + 0.2, u1 - 0.1], [f1 - 0.2, u1 - 0.1]].every(([w, u]) => { const p = at(w, u); return inLot(p, lot.rings) && clear.paved(p) && clear.free(p, 1.2, 0.3); });
      if (!inside) continue;
      hatch.push([f0, u0, f0, u1], [f1, u0, f1, u1], ...diagonals(f0, f1, u0, u1, step));
    }
  }
  const curbs=perimeter(ring,clear);
  return { cells, lines, hatch, poles, curbs, teardrops };
}

// ---- the site ------------------------------------------------------------------------------------------------------
// Keep the survey centre for styling and mail. The drawing, solid,
// service corner and vegetation clearance follow the measured roof.
const setbacks = [
  // Match the front walls to the driveways along Crandall and around Grants Court.
  { x:628058.81, y:5052994.82, l:24.7, w:13.3, bearing:162, kind:'large',
    e:628055.82, n:5052994.1, az:139.6, length:21.35, width:10.27, corner:0, bottom:34.35 },
  { x:628040.21, y:5053010.87, l:14.08, w:9.33, bearing:124, kind:'house',
    e:628034.82, n:5053009.23, az:125.7, length:14.03, width:9.63, corner:0, bottom:33.07 },
  { x:628022.68, y:5053022.95, l:16.88, w:11.92, bearing:34, kind:'house',
    e:628019.86, n:5053019.07, az:122.8, length:12.85, width:11.05, corner:1, bottom:32.47 },
  { x:628009.49, y:5053032.49, l:14.71, w:12.17, bearing:124, kind:'house',
    e:628006.59, n:5053028.58, az:123.2, length:14.38, width:10.89, corner:0, bottom:30.68 },
  { x:627991.15, y:5053040.73, l:14.55, w:13.12, bearing:125, kind:'house',
    e:627989.43, n:5053039.34, az:125.2, length:14.19, width:11.75, corner:1, bottom:30.67 },
  { x:627972.75, y:5053058.75, l:15.14, w:7.36, bearing:135, kind:'house',
    e:627970.94, n:5053055.99, az:137.55, length:13.36, width:9.89, corner:0, bottom:28.83 },
  { x:627964.23, y:5053077.17, l:17.64, w:13.01, bearing:149, kind:'house',
    e:627959.74, n:5053073.87, az:151.9, length:11.73, width:10.29, corner:1, bottom:28.21 },
  { x:627957.62, y:5053095.4, l:14.29, w:9.11, bearing:163, kind:'house',
    e:627953.27, n:5053093.6, az:162.3, length:11.62, width:9.44, corner:1, bottom:27.58 },
  { x:627957.15, y:5053138.9, l:18.19, w:15.35, bearing:27, kind:'shed',
    e:627954.25, n:5053139.52, az:27.3, length:14.49, width:10.82, corner:3, bottom:23.97 },
  { x:627994.9, y:5053177.25, l:21.72, w:13.02, bearing:58, kind:'house',
    e:627993.52, n:5053175.38, az:55.1, length:16.5, width:10.54, corner:3, bottom:21.48 },
  { x:628006.05, y:5053192.35, l:21.64, w:14.24, bearing:145, kind:'large',
    e:628004.99, n:5053188.5, az:54.81, length:15.1, width:14.9, corner:2, bottom:21.06 },
  { x:628025.42, y:5053199.96, l:13.58, w:12.84, bearing:153, kind:'house',
    e:628023.12, n:5053200.0, az:55.0, length:14.31, width:12.26, corner:3, bottom:20.63 },
  { x:628078.62, y:5053034.87, l:15.56, w:10.95, bearing:127, kind:'house',
    e:628078.44, n:5053033.75, az:130.4, length:13.59, width:10.64, corner:3, bottom:30.92 },
  { x:628066.87, y:5053048.8, l:13.69, w:10.88, bearing:121, kind:'house',
    e:628061.93, n:5053046.4, az:123.45, length:12.21, width:10.53, corner:3, bottom:31.46 },
  { x:628049.24, y:5053057.61, l:15.04, w:13.84, bearing:124, kind:'house',
    e:628046.21, n:5053056.17, az:33.89, length:14.04, width:10.81, corner:1, bottom:30.44 },
  { x:628029.35, y:5053068.51, l:15.86, w:12.22, bearing:109, kind:'house',
    e:628028.54, n:5053066.79, az:122.5, length:15.53, width:10.23, corner:3, bottom:29.51 },
  { x:628012.47, y:5053081.92, l:14.0, w:13.74, bearing:117, kind:'house',
    e:628009.83, n:5053078.49, az:123.9, length:13.74, width:10.49, corner:2, bottom:27.91 },
  { x:628001.03, y:5053098.99, l:14.9, w:11.84, bearing:154, kind:'house',
    e:627997.9, n:5053097.73, az:150.21, length:16.19, width:9.98, corner:3, bottom:26.08 },
  { x:628006.21, y:5053126.71, l:20.7, w:14.44, bearing:45, kind:'shed',
    e:628001.76, n:5053127.56, az:46.91, length:22.58, width:10.87, corner:1, bottom:23.73 },
  { x:628027.48, y:5053139.6, l:21.8, w:12.87, bearing:141, kind:'house',
    e:628024.07, n:5053140.35, az:144.52, length:16.84, width:11.48, corner:2, bottom:22.82 },
  { x:628064.28, y:5053163.85, l:18.71, w:11.26, bearing:140, kind:'house',
    e:628062.14, n:5053161.14, az:143.98, length:18.37, width:9.87, corner:1, bottom:23.41 },
  { x:628080.26, y:5053143.72, l:16.77, w:10.23, bearing:144, kind:'house',
    e:628078.66, n:5053142.01, az:144.18, length:17.56, width:10.37, corner:2, bottom:24.89 },
  { x:628096.46, y:5053123.09, l:18.28, w:15.32, bearing:10, kind:'house',
    e:628095.32, n:5053123.08, az:171.61, length:14.52, width:13.4, corner:2, bottom:26.61 },
  { x:628084.89, y:5053096.98, l:18.44, w:15.75, bearing:76, kind:'shed',
    e:628085.31, n:5053095.54, az:54.22, length:21.11, width:10.62, corner:2, bottom:27.31 },
  { x:628055.1, y:5053092.32, l:13.03, w:12.4, bearing:19, kind:'house',
    e:628054.81, n:5053092.46, az:16.77, length:12.76, width:11.66, corner:1, bottom:27.14 },
  { x:628038.32, y:5053109.42, l:17.14, w:8.82, bearing:140, kind:'house',
    e:628038.45, n:5053110.47, az:144.28, length:16.56, width:9.91, corner:2, bottom:26.21 },
  // The paired homes on Nova leave narrow separate driveways at each end.
  { x:627722.58, y:5052756.56, l:15.34, w:8.81, bearing:143, kind:'house',
    e:627720.66, n:5052753.86, az:142.9, length:12.13, width:9.08, corner:0, bottom:36.66 },
  { x:627708.89, y:5052771.9, l:15.84, w:10.52, bearing:143, kind:'house',
    e:627707.96, n:5052768.9, az:142.65, length:13.12, width:9.63, corner:0, bottom:36.79 },
  { x:627697.19, y:5052788.53, l:15.41, w:9.63, bearing:142, kind:'house',
    e:627695.47, n:5052785.09, az:142.7, length:13.4, width:9.81, corner:1, bottom:36.87 },
  { x:627756.2, y:5052778.52, l:13.39, w:8.09, bearing:149, kind:'house',
    e:627754.69, n:5052776.07, az:146.8, length:10.73, width:9.49, corner:0, bottom:38.79 },
  { x:627743.01, y:5052796.42, l:15.13, w:8.92, bearing:145, kind:'house',
    e:627741.33, n:5052794.59, az:143.5, length:12.48, width:9.35, corner:0, bottom:38.5 },
  { x:627730.64, y:5052812.82, l:14.95, w:9.61, bearing:143, kind:'house',
    e:627729.29, n:5052810.24, az:142.6, length:12.7, width:9.38, corner:2, bottom:38.01 },
  { x:627718.54, y:5052830.05, l:16.63, w:10.18, bearing:145, kind:'house',
    e:627716.98, n:5052826.22, az:142.77, length:13.43, width:9.54, corner:2, bottom:37.4 },
  { x:627694.79, y:5052841.91, l:25.78, w:13.05, bearing:56, kind:'large',
    e:627691.17, n:5052836.76, az:53.18, length:21.81, width:10.56, corner:2, bottom:36.77 },
  // The bungalows on Straitview leave narrow drives between the gables.
  { x:627444.1, y:5053214.81, l:11.29, w:10.85, bearing:63, kind:'house',
    e:627443.64, n:5053214.55, az:62, length:10.68, width:10.13, corner:3, bottom:11.34 },
  { x:627456.69, y:5053192.2, l:13.37, w:12.53, bearing:12, kind:'house',
    e:627453.6, n:5053191.15, az:149.5, length:11.4, width:9.44, corner:1, bottom:14.7 },
  { x:627471.54, y:5053177.39, l:13.77, w:8.81, bearing:143, kind:'house',
    e:627462.87, n:5053176.13, az:149, length:11.45, width:9.21, corner:0, bottom:16.81 },
  { x:627475.09, y:5053162.36, l:14.22, w:8.4, bearing:149, kind:'house',
    e:627471.98, n:5053162.13, az:148, length:11.1, width:8.8, corner:0, bottom:19.03 },
  { x:627484.59, y:5053147.94, l:14.49, w:7.38, bearing:143, kind:'house',
    e:627480.42, n:5053147.09, az:148.5, length:11.87, width:8.69, corner:1, bottom:21.16 },
  { x:627494.59, y:5053130.7, l:15.58, w:11.14, bearing:153, kind:'house',
    e:627490.69, n:5053128.51, az:149.1, length:12.46, width:10.37, corner:0, bottom:23.92 },
  { x:627484.12, y:5053227.24, l:11.49, w:9.6, bearing:57, kind:'house',
    e:627476.99, n:5053227.23, az:59, length:11.47, width:9.55, corner:2, bottom:11.53 },
  { x:627497.94, y:5053207.53, l:13.07, w:10.17, bearing:148, kind:'house',
    e:627492.34, n:5053207.42, az:149.4, length:11.79, width:9.39, corner:2, bottom:15.41 },
  { x:627501.92, y:5053193.11, l:14.67, w:9.03, bearing:160, kind:'house',
    e:627500.02, n:5053192.81, az:149.5, length:11.55, width:9.1, corner:3, bottom:17.53 },
  { x:627512.49, y:5053178.47, l:15.41, w:9.06, bearing:154, kind:'house',
    e:627508.46, n:5053178.51, az:149, length:11.77, width:9.12, corner:3, bottom:19.54 },
  { x:627521.34, y:5053163.88, l:15.64, w:10.65, bearing:146, kind:'house',
    e:627517.98, n:5053163.8, az:149, length:12.09, width:9.12, corner:2, bottom:21.97 },
  { x:627529.21, y:5053149.6, l:14.88, w:8.61, bearing:153, kind:'house',
    e:627527.49, n:5053149.75, az:148, length:11.84, width:9.12, corner:3, bottom:23.64 },
  // The small bungalows and split entries around Bourinot Drive.
  { x:628911.25, y:5052474.25, l:10.9, w:7.9, bearing:135, kind:'shed',
    e:628910.62, n:5052473.35, az:125, length:9.42, width:7.9, corner:0, bottom:35.45 },
  { x:628951.0, y:5052455.5, l:14.44, w:7.36, bearing:135, kind:'house',
    e:628951.02, n:5052455.1, az:142, length:11.37, width:8.84, corner:3, bottom:35.5 },
  { x:628963.51, y:5052444.49, l:12.56, w:9.24, bearing:130, kind:'house',
    e:628962.83, n:5052444.02, az:127, length:11.64, width:10.23, corner:2, bottom:35.11 },
  { x:628977.04, y:5052431.96, l:12.42, w:8.07, bearing:135, kind:'house',
    e:628975.41, n:5052431.73, az:132, length:13.35, width:8.71, corner:2, bottom:35.08 },
  { x:628994.64, y:5052422.39, l:13.25, w:10.47, bearing:39, kind:'house',
    e:628995.53, n:5052421.25, az:39, length:13.14, width:10.74, corner:1, bottom:34.64 },
  { x:629005.51, y:5052407.91, l:14.33, w:8.32, bearing:130, kind:'house',
    e:629004.45, n:5052407.13, az:132, length:12.88, width:8.69, corner:3, bottom:34.57 },
  { x:629028.8, y:5052389.75, l:12.9, w:12.28, bearing:39, kind:'house',
    e:629028.03, n:5052388.96, az:42, length:12.51, width:10.95, corner:2, bottom:34.1 },
  { x:629041.88, y:5052401.88, l:13.73, w:12.66, bearing:135, kind:'house',
    e:629041.07, n:5052401.24, az:42, length:13.51, width:11.05, corner:3, bottom:34.81 },
  { x:629053.25, y:5052416.75, l:13.02, w:12.31, bearing:135, kind:'house',
    e:629052.48, n:5052416.11, az:44, length:12.48, width:10.91, corner:3, bottom:35.6 },
  { x:629066.19, y:5052429.42, l:12.94, w:12.3, bearing:40, kind:'house',
    e:629065.82, n:5052428.71, az:42, length:12.39, width:10.91, corner:2, bottom:36.24 },
  { x:628964.25, y:5052392.25, l:22.21, w:11.61, bearing:135, kind:'barn',
    e:628963.54, n:5052391.35, az:133, length:20.36, width:12.21, corner:1, bottom:32.71 },
  { x:628975.75, y:5052380.75, l:13.73, w:7.36, bearing:135, kind:'shed',
    e:628974.9, n:5052379.74, az:129, length:11.72, width:7.66, corner:0, bottom:32.71 },
  { x:628989.5, y:5052368.5, l:15.14, w:10.9, bearing:135, kind:'house',
    e:628988.12, n:5052367.54, az:134, length:14.09, width:10.41, corner:2, bottom:32.25 },
  { x:629004.14, y:5052357.02, l:14.27, w:10.57, bearing:130, kind:'house',
    e:629003.28, n:5052356.17, az:131, length:13.36, width:10.45, corner:1, bottom:32.27 },
  { x:629020.21, y:5052344.82, l:12.4, w:12.01, bearing:104, kind:'house',
    e:629019.31, n:5052343.81, az:103, length:12.44, width:11.07, corner:0, bottom:32.4 },
  { x:629040.07, y:5052344.26, l:13.37, w:13.09, bearing:172, kind:'house',
    e:629039.63, n:5052343.48, az:77, length:12.58, width:11.18, corner:0, bottom:33.21 },
  { x:629052.76, y:5052359.75, l:10.9, w:10.21, bearing:135, kind:'house',
    e:629052.79, n:5052358.94, az:51, length:9.68, width:8.44, corner:0, bottom:34.48 },
  { x:629065.02, y:5052373.49, l:10.23, w:10.19, bearing:135, kind:'house',
    e:629065.36, n:5052372.37, az:45, length:9.78, width:8.56, corner:1, bottom:36.04 },
  { x:629078.0, y:5052387.0, l:9.49, w:9.49, bearing:45, kind:'shed',
    e:629078.83, n:5052386.65, az:42, length:11.91, width:7.88, corner:0, bottom:37.37 },
  { x:629090.56, y:5052400.91, l:11.16, w:9.06, bearing:39, kind:'shed',
    e:629090.1, n:5052399.63, az:40, length:11.44, width:7.71, corner:0, bottom:37.74 },
  { x:629103.5, y:5052412.5, l:11.0, w:10.61, bearing:37, kind:'house',
    e:629103.21, n:5052411.89, az:42, length:9.94, width:8.85, corner:1, bottom:37.97 },
  // The gable ends, double garages and split entrances on Ryans Road.
  { x:629035.36, y:5052444.93, l:8.53, w:8.18, bearing:27, kind:'house',
    e:629035.26, n:5052443.42, az:22.43, length:10.82, width:8.46, corner:0, bottom:37.68 },
  { x:629022.79, y:5052447.49, l:13.47, w:9.72, bearing:112, kind:'house',
    e:629021.19, n:5052447.64, az:112.53, length:8.58, width:7.92, corner:1, bottom:37.9 },
  { x:629004.43, y:5052456.86, l:9.79, w:9.59, bearing:116, kind:'house',
    e:629004.53, n:5052456.17, az:114.95, length:10.35, width:9.59, corner:1, bottom:37.72 },
  { x:628979.84, y:5052467.81, l:8.88, w:8.87, bearing:9, kind:'house',
    e:628980.36, n:5052467.31, az:21.2, length:10.7, width:9.42, corner:0, bottom:38.74 },
  { x:628929.14, y:5052494.05, l:11.77, w:10.29, bearing:22, kind:'house',
    e:628927.27, n:5052494.06, az:22.48, length:11.91, width:10.58, corner:3, bottom:36.95 },
  { x:628994.45, y:5052503.81, l:29.07, w:16.15, bearing:119, kind:'barn',
    e:628993.72, n:5052501.66, az:114.13, length:27.23, width:10.69, corner:3, bottom:40.01 },
  { x:628954.44, y:5052516.75, l:14.66, w:9.21, bearing:31, kind:'house',
    e:628952.23, n:5052514.99, az:30.04, length:11.89, width:6.84, corner:1, bottom:38.92 },
  { x:628898.86, y:5052552.59, l:16.31, w:11.13, bearing:129, kind:'house',
    e:628899.11, n:5052550.94, az:125.55, length:13.28, width:9.72, corner:2, bottom:37.97 },
  // Waye Court. Fit the garage sides and the houses around the central lawn.
  { x:628860.29, y:5052589.02, l:24.48, w:14.97, bearing:162, kind:'barn',
    e:628858.67, n:5052587.15, az:160.92, length:21.98, width:9.89, corner:3, bottom:38.52 },
  { x:628849.48, y:5052614.16, l:14.03, w:9.09, bearing:148, kind:'house',
    e:628847.54, n:5052613.63, az:145.28, length:14.26, width:9.11, corner:3, bottom:38.66 },
  { x:628828.5, y:5052630.0, l:17.0, w:10.0, bearing:90, kind:'house',
    e:628827.29, n:5052629.28, az:94.48, length:16.62, width:9.29, corner:2, bottom:39.49 },
  { x:628801.54, y:5052625.92, l:14.58, w:11.4, bearing:68, kind:'house',
    e:628799.32, n:5052624.97, az:69.97, length:14.7, width:9.57, corner:2, bottom:38.54 },
  { x:628783.3, y:5052619.64, l:13.8, w:10.83, bearing:71, kind:'house',
    e:628783.76, n:5052618.94, az:69.69, length:13.41, width:9.77, corner:3, bottom:38.31 },
  { x:628745.08, y:5052614.19, l:11.27, w:8.76, bearing:52, kind:'house',
    e:628741.45, n:5052612.27, az:53.21, length:10.99, width:8.61, corner:3, bottom:38.26 },
  { x:628729.0, y:5052588.75, l:16.49, w:10.0, bearing:0, kind:'house',
    e:628728.49, n:5052588.01, az:356.69, length:14.84, width:9.54, corner:3, bottom:37.73 },
  { x:628738.89, y:5052567.11, l:19.08, w:9.49, bearing:135, kind:'house',
    e:628736.84, n:5052565.53, az:133.14, length:16.21, width:8.74, corner:0, bottom:37.69 },
  { x:628823.89, y:5052571.22, l:15.26, w:11.36, bearing:162, kind:'house',
    e:628821.24, n:5052568.84, az:159.54, length:15.07, width:10.76, corner:3, bottom:37.61 },
  { x:628817.45, y:5052586.16, l:16.95, w:7.99, bearing:160, kind:'house',
    e:628816.45, n:5052585.95, az:160.52, length:16.91, width:8.47, corner:1, bottom:38.03 },
  { x:628790.48, y:5052578.27, l:20.02, w:10.92, bearing:72, kind:'house',
    e:628788.73, n:5052576.98, az:70.93, length:18.87, width:8.76, corner:1, bottom:37.79 },
  // Harold Street. Keep the parallel ridges out of shared drives and paths.
  { x:628595.13, y:5052684.75, l:17.09, w:12.14, bearing:135, kind:'shed',
    e:628594.49, n:5052683.49, az:114.9, length:13.31, width:8.71, corner:0, bottom:38.68 },
  { x:628614.2, y:5052675.85, l:12.69, w:8.65, bearing:117, kind:'shed',
    e:628613.01, n:5052675.06, az:114.1, length:11.83, width:8.19, corner:0, bottom:38.67 },
  { x:628632.45, y:5052667.71, l:13.41, w:11.27, bearing:123, kind:'shed',
    e:628630.92, n:5052666.53, az:114.8, length:11.92, width:8.58, corner:1, bottom:38.75 },
  { x:628651.44, y:5052660.43, l:14.54, w:14.28, bearing:115, kind:'shed',
    e:628649.48, n:5052657.03, az:115.1, length:12.04, width:8.77, corner:1, bottom:38.72 },
  { x:628686.15, y:5052641.6, l:11.94, w:9.3, bearing:104, kind:'shed',
    e:628685.13, n:5052641.08, az:102.6, length:12.34, width:8.79, corner:0, bottom:38.39 },
  { x:628706.5, y:5052638.5, l:11.0, w:11.0, bearing:0, kind:'shed',
    e:628705.97, n:5052638.05, az:91.5, length:10.88, width:8.45, corner:0, bottom:38.3 },
  { x:628726.99, y:5052640.21, l:11.25, w:10.77, bearing:168, kind:'shed',
    e:628725.82, n:5052640.02, az:80.5, length:11.79, width:9.61, corner:1, bottom:38.41 },
  { x:628763.78, y:5052653.01, l:11.05, w:10.47, bearing:158, kind:'house',
    e:628763.05, n:5052651.66, az:68.74, length:10.68, width:8.64, corner:0, bottom:38.81 },
  { x:628782.19, y:5052660.39, l:11.94, w:11.71, bearing:69, kind:'house',
    e:628780.73, n:5052660.26, az:68.87, length:11.92, width:8.74, corner:0, bottom:39.24 },
  { x:628801.27, y:5052668.4, l:14.28, w:12.08, bearing:70, kind:'house',
    e:628799.29, n:5052667.34, az:69.7, length:11.99, width:8.57, corner:1, bottom:39.1 },
  { x:628819.29, y:5052676.43, l:12.75, w:10.83, bearing:157, kind:'house',
    e:628817.59, n:5052675.79, az:69.97, length:11.87, width:8.6, corner:1, bottom:39.15 },
  { x:628837.5, y:5052684.03, l:11.39, w:10.84, bearing:162, kind:'house',
    e:628836.35, n:5052683.28, az:69.54, length:11.87, width:8.55, corner:1, bottom:39.47 },
  { x:628859.78, y:5052691.7, l:13.49, w:8.87, bearing:72, kind:'house',
    e:628855.15, n:5052691.07, az:69.56, length:13.72, width:8.72, corner:1, bottom:39.45 },
  { x:628878.5, y:5052698.15, l:19.77, w:12.25, bearing:73, kind:'house',
    e:628873.83, n:5052696.97, az:69.93, length:13.95, width:8.61, corner:1, bottom:40.15 },
  { x:628896.12, y:5052704.53, l:18.41, w:12.58, bearing:76, kind:'house',
    e:628891.36, n:5052703.04, az:69.62, length:13.64, width:8.92, corner:1, bottom:40.1 },
  { x:628697.69, y:5052690.41, l:15.63, w:14.65, bearing:14, kind:'house',
    e:628695.58, n:5052687.82, az:105.32, length:13.53, width:11.65, corner:2, bottom:39.54 },
  { x:628718.5, y:5052688.0, l:16.0, w:13.0, bearing:0, kind:'house',
    e:628716.19, n:5052686.62, az:82.01, length:13.14, width:10.41, corner:3, bottom:39.52 },
  { x:628738.79, y:5052690.94, l:11.25, w:10.88, bearing:154, kind:'house',
    e:628737.03, n:5052689.37, az:69.42, length:11.96, width:8.62, corner:2, bottom:39.31 },
  { x:628758.18, y:5052697.62, l:11.29, w:10.44, bearing:153, kind:'house',
    e:628756.23, n:5052696.74, az:69.53, length:11.78, width:8.68, corner:3, bottom:39.49 },
  { x:628776.84, y:5052705.02, l:11.99, w:10.85, bearing:67, kind:'house',
    e:628775.23, n:5052704.42, az:69.64, length:11.72, width:8.51, corner:3, bottom:39.6 },
  { x:628795.06, y:5052713.14, l:11.4, w:10.69, bearing:69, kind:'shed',
    e:628793.93, n:5052712.45, az:69.49, length:11.81, width:8.49, corner:3, bottom:39.49 },
  { x:628813.51, y:5052720.38, l:12.02, w:11.11, bearing:162, kind:'house',
    e:628813.12, n:5052719.96, az:69.17, length:11.73, width:8.36, corner:2, bottom:39.69 },
  { x:628831.87, y:5052728.4, l:13.17, w:11.14, bearing:162, kind:'house',
    e:628830.56, n:5052726.98, az:69.98, length:11.73, width:8.64, corner:0, bottom:40.13 },
  { x:628850.07, y:5052735.81, l:12.65, w:11.17, bearing:162, kind:'house',
    e:628848.45, n:5052734.25, az:70.12, length:11.85, width:8.63, corner:0, bottom:40.26 },
  { x:628871.54, y:5052742.02, l:18.36, w:12.12, bearing:68, kind:'house',
    e:628868.48, n:5052740.68, az:70.28, length:13.13, width:8.67, corner:3, bottom:40.59 },
  // Above Charles MacLean the lower drive ends at the garage under
  // a raised deck. The neighbouring gable faces back down the hill.
  { x:626521.4, y:5054511.47, l:18.17, w:11.73, bearing:63, kind:'house',
    e:626518.28, n:5054508.47, az:63, length:14.02, width:9.14, corner:2, bottom:19.87, floor:20.94 },
  { x:626505.77, y:5054532.96, l:19.72, w:8.75, bearing:137, kind:'house',
    e:626501.99, n:5054529.92, az:137, length:18.3, width:9.68, corner:3, bottom:18.43, floor:21.27 },
  // At the top of Embree the old rear box covers the drive and
  // overlaps the bungalow. Keep the actual separate garage beyond it.
  { x:627955.79, y:5052720.45, l:27.2, w:11.43, bearing:124, kind:'large',
    e:627949.02, n:5052724.2, az:55, length:10.86, width:9.82, corner:3, bottom:44.67, floor:45.5 },
  { x:627957.33, y:5052707.74, l:18.73, w:11.52, bearing:138, kind:'shed',
    e:627956.41, n:5052706.68, az:144, length:14.58, width:10.86, corner:0, bottom:44.32, floor:44.99 },
  // The four fire doors sit behind the apron. The outline in the old
  // building layer extends over both side passages.
  { x:627922.27, y:5052784.03, l:31.75, w:22.51, bearing:146, kind:'large',
    e:627921.54, n:5052784.57, az:145.53, length:28.16, width:20.45, corner:1, bottom:45.24, floor:45.54 },
  { x:628131.5, y:5052531, l:10, w:9, bearing:0, kind:'shed',
    e:628130.74, n:5052530.17, az:113.3, length:7.44, width:5.48, corner:1, bottom:34.55, floor:35.31 },
  { x:628158.29, y:5052542.15, l:22.19, w:14.51, bearing:121, kind:'shed',
    e:628153.89, n:5052544.4, az:113, length:11.89, width:8.89, corner:1, bottom:37.15, floor:37.85 },
  { x:628078.66, y:5052555.72, l:14.5, w:11.94, bearing:22, kind:'house',
    e:628075.53, n:5052552.95, az:112.9, length:8.61, width:7.02, corner:1, bottom:35.82, floor:36.17 },
  // The small turquoise garage sits across the slope, above the wall.
  { x:627937, y:5052541.5, l:21, w:10, bearing:0, kind:'house',
    e:627935.8, n:5052546.03, az:46.69, length:7.49, width:6.6, corner:0, bottom:32.89, floor:33.82 },
  // The long front gable has a recessed garage. The original rectangle
  // included the lawn and the wires over the driveway.
  { x:627921.05, y:5052421.83, l:24.04, w:13.39, bearing:33, kind:'large',
    e:627916.28, n:5052421.08, az:35.78, length:19, width:10.19, corner:0, bottom:24.08 },
  { x:628252.45, y:5052244.24, l:16.52, w:11.93, bearing:66, kind:'house',
    e:628253.11, n:5052241.6, az:66, length:14.62, width:8.24, corner:2, bottom:20.83 },
  { x:627727, y:5052887.21, l:16.48, w:11.67, bearing:140, kind:'house',
    e:627723.28, n:5052884.28, az:52, length:11.43, width:11.75, corner:0, bottom:37.52 },
  { x:627907.79, y:5052843.27, l:23.31, w:10.02, bearing:149, kind:'house',
    e:627909.08, n:5052839.57, az:145, length:10.5, width:7.27, corner:1, bottom:44.6 },
  { x:627647.74, y:5052444.11, l:18.81, w:9.91, bearing:56, kind:'house',
    e:627646.71, n:5052442.97, az:54.4, length:12.45, width:8.56, corner:2, bottom:7.84 },
  { x:627480.34, y:5052537.01, l:7.1, w:7.1, bearing:153, kind:'house',
    e:627480.22, n:5052535.92, az:60, length:4.89, width:4.46, corner:0, bottom:1.38 },
  { x:627375.35, y:5053612.81, l:18.49, w:12.33, bearing:117, kind:'house',
    e:627370.8, n:5053610.35, az:126, length:13.8, width:7.3, corner:1 },
  { x:627432, y:5052760.25, l:18, w:17.5, bearing:90, kind:'large',
    e:627429.81, n:5052759.71, az:52.3, length:19.4, width:11.1, corner:3, bottom:6.94 },
  { x:627633.84, y:5052466, l:23.9, w:17.6, bearing:148, kind:'large',
    e:627630.34, n:5052463.74, az:148, length:23.2, width:13.98, corner:2, bottom:8.37 },
  { x:628247.62, y:5052096.19, l:11.49, w:8.69, bearing:26, kind:'house',
    e:628245.61, n:5052091.96, az:26, length:11.49, width:8.69, corner:2, bottom:13.06 },
  // The narrow, parallel roofs sit on either side of shared driveways.
  { x:629060.79, y:5052085.32, l:19.25, w:4.66, bearing:145.0, kind:'house',
    e:629053.65, n:5052082.51, az:144, length:18.72, width:4.68, corner:0, bottom:23.56 },
  { x:629066.71, y:5052094.55, l:20.59, w:5.55, bearing:143.0, kind:'house',
    e:629062.82, n:5052092.09, az:144.8, length:18.61, width:4.54, corner:0, bottom:23.71 },
  { x:629084.24, y:5052071.36, l:17.28, w:7.51, bearing:99.0, kind:'shed',
    e:629083.42, n:5052070.87, az:92.1, length:16.8, width:4.63, corner:0, bottom:23.57 },
  { x:629101.16, y:5052090.63, l:20.4, w:6.41, bearing:69.0, kind:'house',
    e:629095.06, n:5052088.28, az:69.7, length:19.7, width:4.55, corner:1, bottom:23.76 },
  { x:629206.75, y:5052142.03, l:20.01, w:4.67, bearing:145.0, kind:'house',
    e:629201.57, n:5052139.66, az:145.7, length:19.07, width:4.37, corner:1, bottom:27.49 },
  { x:629213.63, y:5052153.75, l:20.12, w:4.44, bearing:149.0, kind:'house',
    e:629208.27, n:5052151.16, az:149.6, length:20.14, width:4.5, corner:1, bottom:27.86 },
  { x:629223.8, y:5052152.72, l:12.01, w:6.54, bearing:19.0, kind:'house',
    e:629225.77, n:5052156.06, az:17.6, length:11.92, width:4.2, corner:1, bottom:28.47 },
  { x:629184.26, y:5052153.45, l:16.84, w:9.67, bearing:83.0, kind:'shed',
    e:629185.67, n:5052155.66, az:28.8, length:22.93, width:5.64, corner:0, bottom:27.84 },
  { x:629167.75, y:5052176.14, l:19.34, w:9.66, bearing:159.0, kind:'shed',
    e:629162.03, n:5052173.75, az:161.7, length:14.85, width:4.14, corner:0, bottom:27.89 },
  { x:629175.83, y:5052179.32, l:20.04, w:5.63, bearing:173.0, kind:'house',
    e:629169.49, n:5052176.42, az:173, length:18.9, width:4.41, corner:0, bottom:28.0 },
  { x:629159.03, y:5052164.49, l:17.04, w:4.03, bearing:136.0, kind:'house',
    e:629156.24, n:5052174.58, az:157.6, length:9.6, width:2.91, corner:3, bottom:27.95 },
  { x:629288.17, y:5052077.93, l:17.38, w:5.15, bearing:1.0, kind:'house',
    e:629283.9, n:5052075.56, az:1.5, length:17.43, width:4.19, corner:2, bottom:28.2 },
  { x:629300.29, y:5052086.26, l:20.98, w:6.01, bearing:1.0, kind:'house',
    e:629295.3, n:5052083.86, az:1.2, length:20.25, width:4.62, corner:2, bottom:28.6 },
  { x:629310.82, y:5052057.85, l:19.37, w:7.4, bearing:114.0, kind:'shed',
    e:629308.4, n:5052054.96, az:114.4, length:18.73, width:4.67, corner:0, bottom:28.08 },
  { x:629301.44, y:5052050.45, l:21.65, w:4.9, bearing:125.0, kind:'house',
    e:629296.3, n:5052045.96, az:122.9, length:21.15, width:4.32, corner:0, bottom:27.6 },
  { x:629031.37, y:5052099.63, l:23.78, w:5.48, bearing:119.0, kind:'barn',
    e:629024.71, n:5052097.31, az:114.2, length:23.4, width:5.42, corner:0, bottom:23.64 },
  { x:629023.75, y:5052163.48, l:18.42, w:5.45, bearing:8.0, kind:'house',
    e:629019.43, n:5052162.11, az:38, length:18.63, width:4.78, corner:3, bottom:25.22 },
  { x:628990.72, y:5052131.96, l:18.83, w:6.51, bearing:133.0, kind:'house',
    e:628985.73, n:5052129.27, az:134, length:18.83, width:4.65, corner:0, bottom:24.12 },
  { x:629000.11, y:5052140.28, l:10.41, w:6.37, bearing:64.0, kind:'shed',
    e:628997.73, n:5052138.78, az:81, length:10.41, width:5.94, corner:0, bottom:24.96 },
  { x:629068.27, y:5052214.6, l:15.15, w:8.09, bearing:68.0, kind:'shed',
    e:629070.0, n:5052217.67, az:123.8, length:18.69, width:4.76, corner:0, bottom:27.23 },
  { x:629033.19, y:5052114.0, l:20.37, w:10.0, bearing:90.0, kind:'shed',
    e:629025.5, n:5052116.4, az:123, length:4.32, width:3.03, corner:0, bottom:24.16 },
  { x:629040.52, y:5052119.19, l:17.35, w:3.6, bearing:107.0, kind:'house',
    e:629036.0, n:5052117.33, az:53, length:20.18, width:4.81, corner:3, bottom:23.89 },
  { x:629052.5, y:5052129.97, l:19.21, w:4.52, bearing:113.0, kind:'house',
    e:629052.33, n:5052129.33, az:49, length:20.17, width:4.74, corner:1, bottom:24.32 },
  { x:629061.68, y:5052145.92, l:18.62, w:3.73, bearing:110.0, kind:'house',
    e:629064.33, n:5052146.0, az:50, length:19.87, width:4.85, corner:1, bottom:25.2 },
  { x:629166.55, y:5052072.36, l:18.01, w:11.52, bearing:120.0, kind:'shed',
    e:629165.43, n:5052069.87, az:115.1, length:18.27, width:4.69, corner:0, bottom:25.23 },
  { x:629163.4, y:5052061.63, l:21.94, w:11.28, bearing:119.0, kind:'shed',
    e:629161.7, n:5052060.0, az:114.5, length:20.91, width:4.46, corner:0, bottom:25.02 },
  { x:629185.31, y:5052089.59, l:18.87, w:10.89, bearing:117.0, kind:'barn',
    e:629184.67, n:5052087.33, az:116.2, length:18.6, width:5.18, corner:0, bottom:26.04 },
  { x:629131.78, y:5052102.79, l:18.99, w:9.94, bearing:112.0, kind:'shed',
    e:629129.93, n:5052098.63, az:110, length:19.42, width:4.6, corner:0, bottom:24.58 },
  { x:629194.17, y:5052059.08, l:23.85, w:11.24, bearing:122.0, kind:'barn',
    e:629190.33, n:5052057.0, az:118, length:21.9, width:4.75, corner:0, bottom:25.73 },
  { x:629196.37, y:5052066.78, l:23.75, w:5.47, bearing:121.0, kind:'shed',
    e:629195.0, n:5052065.33, az:118.2, length:21.35, width:4.46, corner:0, bottom:26.01 },
  { x:629209.42, y:5052084.01, l:18.93, w:6.84, bearing:26.0, kind:'shed',
    e:629208.67, n:5052082.0, az:28.5, length:19.16, width:4.83, corner:0, bottom:26.94 },
  { x:629206.13, y:5052015.06, l:23.68, w:8.86, bearing:31.0, kind:'shed',
    e:629204.33, n:5052012.33, az:26.5, length:21.93, width:5.75, corner:0, bottom:25.11 },
  { x:629217.69, y:5052008.54, l:23.62, w:8.62, bearing:27.0, kind:'shed',
    e:629215.33, n:5052007.67, az:26.75, length:21.78, width:5.48, corner:0, bottom:25.37 },
  { x:629182.74, y:5052022.71, l:21.19, w:7.17, bearing:21.0, kind:'shed',
    e:629180.67, n:5052023.0, az:24.3, length:19.12, width:4.45, corner:0, bottom:24.92 },
  { x:629275.0, y:5051973.42, l:24.3, w:7.14, bearing:129.0, kind:'shed',
    e:629273.0, n:5051972.0, az:124, length:21.81, width:4.99, corner:0, bottom:25.51 },
  { x:629262.98, y:5051983.56, l:15.34, w:6.05, bearing:29.0, kind:'house',
    e:629257.33, n:5051987.0, az:24.9, length:15.18, width:4.44, corner:2, bottom:25.46 },
  { x:629232.48, y:5052071.4, l:22.7, w:6.08, bearing:44.0, kind:'barn',
    e:629230.67, n:5052070.67, az:43.0, length:20.74, width:4.96, corner:0, bottom:27.51 },
  { x:629272.43, y:5052023.1, l:18.57, w:6.09, bearing:43.0, kind:'house',
    e:629270.33, n:5052023.0, az:42.7, length:18.37, width:4.65, corner:3, bottom:26.71 },
  { x:629291.62, y:5052002.74, l:18.34, w:5.26, bearing:142.0, kind:'house',
    e:629286.67, n:5051998.33, az:141.1, length:18.58, width:4.97, corner:1, bottom:26.11 },
  { x:629119.36, y:5052058.52, l:19.61, w:4.79, bearing:145.0, kind:'house',
    e:629114.93, n:5052055.57, az:143.8, length:18.89, width:4.82, corner:0, bottom:23.73 },
  { x:629153.84, y:5052129.21, l:21.47, w:4.68, bearing:113.0, kind:'house',
    e:629150.67, n:5052126.0, az:112.2, length:21.21, width:4.64, corner:1, bottom:26.56 },
  { x:629123.13, y:5052134.62, l:19.17, w:5.01, bearing:5.0, kind:'house',
    e:629126.93, n:5052125.0, az:176, length:17.52, width:4.38, corner:1, bottom:25.99 },
  { x:629395.4, y:5052003.89, l:25.03, w:13.37, bearing:144.0, kind:'barn',
    e:629393.0, n:5052000.67, az:146.6, length:22.4, width:5.41, corner:0, bottom:27.31 },
  { x:629149.51, y:5052035.94, l:21.95, w:7.24, bearing:117.0, kind:'shed',
    e:629149.51, n:5052035.94, az:117.0, length:20.16, width:4.6, corner:0, bottom:24.41 },
  { x:629222.98, y:5052031.4, l:21.4, w:10.65, bearing:115.0, kind:'shed',
    e:629222.98, n:5052031.4, az:115.0, length:20.88, width:4.49, corner:0, bottom:26.3 },
  { x:629229.72, y:5052041.59, l:20.66, w:9.85, bearing:123.0, kind:'house',
    e:629229.72, n:5052041.59, az:123.0, length:20.05, width:4.56, corner:2, bottom:26.65 },
  { x:629249.69, y:5052115.64, l:22.6, w:6.22, bearing:173.0, kind:'barn',
    e:629249.69, n:5052115.64, az:173.0, length:22.35, width:5.72, corner:0, bottom:28.17 },
  { x:629269.58, y:5052092.83, l:19.39, w:7.51, bearing:104.0, kind:'shed',
    e:629269.58, n:5052092.83, az:104.0, length:19.2, width:5.35, corner:0, bottom:28.18 },
  { x:629279.53, y:5052101.38, l:19.15, w:8.46, bearing:94.0, kind:'shed',
    e:629279.53, n:5052101.38, az:94.0, length:18.41, width:4.79, corner:0, bottom:28.41 },
  { x:629324.46, y:5052020.5, l:18.88, w:9.76, bearing:76.0, kind:'shed',
    e:629324.46, n:5052020.5, az:76.0, length:18.8, width:5.32, corner:0, bottom:26.99 },
  { x:629331.29, y:5052009.32, l:17.45, w:8.04, bearing:76.0, kind:'shed',
    e:629331.29, n:5052009.32, az:76.0, length:17.38, width:4.92, corner:0, bottom:26.93 },
  { x:629332.45, y:5051981.73, l:19.12, w:8.74, bearing:86.0, kind:'shed',
    e:629332.45, n:5051981.73, az:86.0, length:19.1, width:5.56, corner:0, bottom:26.39 },
  { x:629124.91, y:5052210.88, l:21.22, w:7.94, bearing:48.0, kind:'shed',
    e:629124.91, n:5052210.88, az:48.0, length:20.46, width:4.81, corner:0, bottom:27.52 },
  { x:629134.04, y:5052181.03, l:22.29, w:7.77, bearing:94.0, kind:'shed',
    e:629134.04, n:5052181.03, az:94.0, length:21.58, width:5.11, corner:0, bottom:27.33 },
  { x:629133.86, y:5052171.67, l:18.23, w:6.87, bearing:96.0, kind:'shed',
    e:629133.86, n:5052171.67, az:96.0, length:18.19, width:4.33, corner:0, bottom:27.41 },
  { x:629321.24, y:5051959.45, l:21.91, w:6.86, bearing:116.0, kind:'shed',
    e:629321.24, n:5051959.45, az:116.0, length:21, width:5.44, corner:0, bottom:26.02 },
  { x:629326.9, y:5051967.79, l:20.91, w:6.91, bearing:115.0, kind:'shed',
    e:629326.9, n:5051967.79, az:115.0, length:20.45, width:5.22, corner:0, bottom:26.21 },
  { x:629353.77, y:5052037.89, l:24.74, w:7.53, bearing:139.0, kind:'shed',
    e:629353.77, n:5052037.89, az:139.0, length:23.8, width:5.52, corner:0, bottom:27.65 },
  { x:629303.36, y:5051939.55, l:20.62, w:7.67, bearing:124.0, kind:'house',
    e:629303.36, n:5051939.55, az:124.0, length:20.25, width:5.61, corner:2, bottom:25.11 },
  { x:629241.35, y:5052058.85, l:21.67, w:5.81, bearing:44.0, kind:'house',
    e:629241.35, n:5052058.85, az:44.0, length:20.41, width:4.83, corner:0, bottom:27.58 },
  // These two broad roof boxes ran into the flagstaff and fence. Use
  // the actual narrower walls. Retain the original sites for delivery.
  { x:629535.25, y:5052903.25, l:16.56, w:14.44, bearing:135, kind:'house',
    e:629532.62, n:5052899.31, az:131.49, length:13.15, width:9.26, corner:1, bottom:54.63 },
  { x:629680.93, y:5052867.13, l:14.67, w:8.81, bearing:21, kind:'shed',
    e:629679.72, n:5052865.18, az:20.8, length:12.16, width:7.35, corner:2, bottom:55.52 },
  // The tall canopy behind Birchwood reached the surface survey.
  // Fit the single-storey roof directly below it to the street side.
  { x:629698.85, y:5053280.23, l:10.9, w:8.12, bearing:56, kind:'house',
    e:629690.14, n:5053279.18, az:96.84, length:14.12, width:8.7, corner:3, bottom:56.84 },
  // The utility shed stands on a gravel apron between the two roads.
  { x:626496.11, y:5054469.73, l:7.85, w:3.84, bearing:160, kind:'shed',
    e:626489.58, n:5054467.32, az:335.24, length:7.01, width:3.82, corner:0, bottom:11.19, floor:12.23 },
  // Davis. Line the garage fronts up with the two driveways.
  { x:626539.12, y:5054656.2, l:22.45, w:17.01, bearing:157, kind:'barn',
    e:626535.88, n:5054653.28, az:165.52, length:16.61, width:9.86, corner:0, bottom:29.82 },
  { x:626553.81, y:5054621.59, l:19.36, w:13.06, bearing:161, kind:'house',
    e:626552.06, n:5054621.07, az:161.07, length:16.64, width:11.44, corner:0, bottom:28.33 },
  // Hilltop. The original rectangle included the brush along the
  // ditch. The short gambrel faces the street with its gable end.
  { x:626483.28, y:5054624.46, l:20.67, w:12.09, bearing:9, kind:'house',
    e:626482.43, n:5054619.97, az:337.4, length:8.34, width:6.42, corner:3, bottom:21.6, floor:22.39 },
  macleanPair,
  // A tree canopy and a narrow lower wing pulled these boxes away
  // from the long ridges, toward the drive and the lane.
  { x:627489.68, y:5053607.14, l:16.07, w:14.15, bearing:146, kind:'house',
    e:627485.66, n:5053603.76, az:146, length:13.71, width:9.07, corner:0, bottom:6.08 },
  { x:627224.04, y:5053648.17, l:19.79, w:9.95, bearing:34, kind:'house',
    e:627220.02, n:5053645.76, az:34, length:19.65, width:9.87, corner:0, bottom:8.77 },
] as const;

function refitRoof(b: Building, pairedGarage: boolean): Building {
  if (b.site || b.buildingId !== undefined || b.shape) return b;
  const roof = setbacks.find(r => b.kind===r.kind && Math.hypot(b.x-r.x,b.y-r.y)<.25 &&
    Math.abs(b.width-r.w)<.05 && Math.abs(b.length-r.l)<.05 && Math.abs(b.axisDeg-r.bearing)<.1);
  if (!roof || (roof===macleanPair && !pairedGarage)) return b;
  const {length,width} = roof;
  const footprint = [[1,-1],[-1,-1],[-1,1],[1,1]].map(([u,v]) => toMap(roof,u*length/2,v*width/2));
  const base = 'bottom' in roof ? Math.min(b.foundationGround ?? b.ground,roof.bottom) : b.foundationGround;
  return { ...b, footprint, x:roof.e, y:roof.n, axisDeg:roof.az, length, width,
    foundationGround:base, ...('floor' in roof ? { floorGround:roof.floor } : {}), site:{ ...b, footprint } };
}

export class PortHawkesburySite {
  readonly trades = new TradeBuildings();
  readonly clear: number[][] = [];
  streetWalls: readonly Solid[] = [];
  streetContacts(walls:readonly Solid[], shops:TradeBuildings | undefined, gone:ReadonlySet<number>) {
    if (!shops) return walls;
    const bind=(id:number,s:Solid)=>this.property(id).bind([s]);
    return [...walls, ...shops.waterObstacles(this.village,gone,bind), ...shops.stepObstacles(this.village,gone,bind)];
  }
  park?: { resolveSolids(car: Pushable): void };
  bays: Parked[][] = [];
  stock?: Stockyard;
  fleet?: Fleet;
  partsDisplay?: PartsDisplay;
  play?: { resolveSolids(car:Pushable):void };
  diamond?: { resolveSolids(car:Pushable):void };
  waterfront: ReturnType<typeof waterfrontHouses> = [];
  court?: ReturnType<typeof apartmentCourt>;
  private relocated = new Map<number, { building: Building; point: P2 }>();
  /** The drone uses the same turned footprints and hillside datum as the
   * infill meshes. A newer surveyed building can replace any one of them. */
  roofBoxes() {
    const tops = { bay: 7.21, gable: 8.35, store: 9.39, hill: 8.23, birch: 5.42,
      tower: 10.06, flats: 12.34, office: 6.71, spruce: 5.98, aspen: 6.44, garden: 3.55, maclean: 8.36, tupper: 5.78, doubleGarage: 4.79, chiavari: 6.56, pier: 3.795, utility: 3.66 };
    return this.waterfront.flatMap(h => h.rects.map(([left,right,back,front]) => {
      const [x, y] = toMap(h, (left + right) / 2, (back + front) / 2);
      const ridge = tops[h.style];
      return { x, y, ground: h.floor, axisDeg: h.az, length: right-left, width: front-back, eave: ridge, ridge };
    }));
  }
  fitRoofs(list: Building[]): Building[] {
    if (!this.waterfront.length) {
      this.waterfront = waterfrontHouses(list);
      this.court = apartmentCourt(this.waterfront, this.village);
      for (const house of this.waterfront) {
        for (const rect of house.rects) {
          this.clear.push(this.box(house, rect, 1.2));
          const walls=strips(this.rect(house,...rect));
          this.damage.get(house).bind(walls);
          this.solids.push(...walls);
        }
        const centre = this.world(house.e, house.n);
        this.reach = Math.max(this.reach, Math.hypot(centre.x - this.centre.x, centre.z - this.centre.z) + 32);
      }
    }
    this.relocated.clear();
    const pairedGarage=this.waterfront.some(h=>h.style==='doubleGarage');
    return fitBuildingCentre(list).map(b => {
      const fit = refitRoof(b,pairedGarage);
      if (fit.site) {
        const roof = setbacks.find(r => r.e===fit.x && r.n===fit.y);
        if (roof) this.relocated.set(b.id, { building:fit, point:fit.footprint[roof.corner] });
      }
      return fit;
    });
  }
  /** Pair the original connection point with the wall that will be drawn.
   * The road clearance pass can shorten a building after we match the survey. */
  dropRoofs(drawn: readonly Building[], surveyed: readonly Building[], looks?: Readonly<Record<string, unknown>>) {
    const roofs = new Map<number, { drawn: Building; original: Building }>();
    if (!looks) return roofs;
    const active = new Map<number, Building>();
    for (const b of drawn) {
      if (!b.shape && b.buildingId === undefined && looks[b.id]) active.set(b.id, b);
    }
    for (const original of surveyed) {
      const b = active.get(original.id);
      if (b) roofs.set(original.id, { drawn:b, original });
    }
    return roofs;
  }
  fitDrop<T extends { building: number; x: number; y: number; height: number; ground: number | null;
    groundX: number; groundY: number }>(d: T, roofs?: ReadonlyMap<number, { drawn: Building; original: Building }>): T {
    if (d.ground === null) return d;
    const moved = this.relocated.get(d.building), roof = roofs?.get(d.building);
    const b = roof?.drawn ?? moved?.building;
    const before = moved?.building.site ?? roof?.original;
    if (!b || !before || Math.hypot(d.groundX-before.x, d.groundY-before.y) > .25) return d;
    let [x,y] = moved?.point ?? [d.x, d.y];
    const box = moved?.building ?? before;
    if (b.x !== box.x || b.y !== box.y || b.width !== box.width || b.length !== box.length) {
      // Project a displaced corner onto the smaller box in its own axes.
      const frame = { e:b.x, n:b.y, az:b.axisDeg };
      const [u,v] = toLocal(frame,x,y);
      const clamp = (s:number, span:number) => Math.max(-span/2,Math.min(span/2,s));
      [x,y] = toMap(frame,clamp(u,b.length),clamp(v,b.width));
    }
    // The wire starts at the original survey datum. Lower only connections
    // left above the eave by a change in the shape or height of the roof.
    const height = roof && d.height > b.eave ? b.eave - .12 : d.height;
    if (!moved && height === d.height && x === d.x && y === d.y) return d;
    return { ...d, x, y, groundX:b.x, groundY:b.y, height };
  }
  readonly damage = new DamageGroups();
  readonly pumps = {
    gasBar: GAS_ISLANDS.map(x=>({x})),
    eastGas: GAS_ISLANDS.map(x=>({x})),
  };
  readonly properties = new Map<number,Destructible>();
  property(b: Building | number) {
    const id=typeof b==='number' ? b : b.buildingId??b.id;
    let target=this.properties.get(id);
    if(!target)this.properties.set(id,target=new Destructible());
    return target;
  }
  readonly solids: Solid[] = [];
  readonly centre: { x: number; z: number };
  reach = 1400;
  constructor(readonly village: readonly [number, number]) {
    this.centre = this.world(629150, 5052600);
    for (const p of Object.values(PH_PLACES) as PhPlace[]) for (const r of p.rects) {
      this.solids.push(this.rect(p, ...r));
      this.damage.get(p).bind(this.solids.slice(-1));
      this.clear.push(this.box(p, r, 2));
    }
    for (const [name, x0, x1, z0, z1] of PH_PADS) this.clear.push(this.box(PH_PLACES[name], [x0, x1, z0, z1], 1));
    // The garage apron: 3 m cells whose middle lies on it (no grass or tree grows through the asphalt or the vehicles).
    for (const q of GARAGE_APRON) {
      const es = q.map(p => p[0]), ns = q.map(p => p[1]);
      for (let e = Math.floor(Math.min(...es)); e < Math.max(...es); e += 3) for (let n = Math.floor(Math.min(...ns)); n < Math.max(...ns); n += 3) {
        if (!inRing([e + 1.5, n + 1.5], q) && ![[e, n], [e + 3, n], [e, n + 3], [e + 3, n + 3]].some(c => inRing(c as P2, q))) continue;
        const a = this.world(e, n + 3), b = this.world(e + 3, n); this.clear.push([a.x, a.z, b.x, b.z]);
      }
    }
    const at = (p: P2, half: number, halfWidth = half, heading = 0): Solid => ({ ...this.world(p[0], p[1]), half, halfWidth, heading });
    for (const sign of Object.values(PH_SIGNS) as Sign[]) {
      this.solids.push(at(sign.at, sign.half, sign.halfWidth, sign.az * Math.PI / 180));
      this.damage.get(sign,'sign').bind(this.solids.slice(-1));
    }
    this.solids.push(at(PH_ITEMS.hardwareHydrant, 0.2));
    this.damage.get(PH_ITEMS.hardwareHydrant,'hydrant').bind(this.solids.slice(-1));
    for (const p of PH_ITEMS.garageLamps) {
      const lamp = at(p, 0.25);
      this.solids.push(lamp);
      this.damage.get(p, 'lamp').bind([lamp]);
    }
    // The hardware store's cart-bay posts, and the gas bars' curbed tree beds.
    for (const x of CART_BAY_POSTS) this.solids.push(this.rect(PH_PLACES.hardware, x - 0.1, x + 0.1, 21.1, 21.3));
    this.damage.get(PH_PLACES.hardware).bind(this.solids.slice(-CART_BAY_POSTS.length));
    for (const [name, beds] of Object.entries(GAS_TREES) as [PlaceName, P2[]][]) for (const bed of beds) {
      const [x,z]=bed;
      this.solids.push(this.rect(PH_PLACES[name], x - 1.4, x + 1.4, z - 1.4, z + 1.4));
      this.damage.get(bed,'tree').bind(this.solids.slice(-1));
    }
    // Canopy columns and pump islands at the two gas bars, and the hardware store's garden-centre canopy posts.
    for (const name of ['gasBar', 'eastGas'] as const) {
      const p = PH_PLACES[name];
      const start=this.solids.length;
      for (const [x, z] of GAS_COLUMNS) this.solids.push(this.rect(p, x - 0.3, x + 0.3, z - 0.3, z + 0.3));
      this.damage.get(this.pumps[name],'canopy').bind(this.solids.slice(start));
      for (const pump of this.pumps[name]) {
        this.solids.push(this.rect(p, pump.x - 0.6, pump.x + 0.6, 3, 9));
        this.damage.get(pump,'pump').bind(this.solids.slice(-1));
      }
    }
    for (const x of CANOPY_POSTS) this.solids.push(this.rect(PH_PLACES.hardware, x - 0.15, x + 0.15, 25.6, 25.9));
    this.damage.get(PH_PLACES.hardware).bind(this.solids.slice(-CANOPY_POSTS.length));
    this.solids.splice(0, this.solids.length, ...this.solids.flatMap(strips));
  }
  world(e: number, n: number): { x: number; z: number } { return { x: e - this.village[0], z: this.village[1] - n }; }
  private box(p: PhPlace, r: number[], pad: number): number[] {
    const corners = [[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]].map(([x, z]) => this.world(...toMap(p, x, z)));
    const xs = corners.map(c => c.x), zs = corners.map(c => c.z);
    return [Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad];
  }
  rect(p: PhPlace, x0: number, x1: number, z0: number, z1: number): Solid {
    const [e, n] = toMap(p, (x0 + x1) / 2, (z0 + z1) / 2);
    return { ...this.world(e, n), half: (x1 - x0) / 2, halfWidth: (z1 - z0) / 2, heading: p.az * Math.PI / 180 };
  }
  /** Leave out the baked boxes the models replace, by position; a split building goes with all its wings. */
  buildings(list: Building[]): Building[] {
    const spots = (Object.values(PH_PLACES) as PhPlace[]).flatMap(p => p.replaces);
    const onSpot = (b: Building) => { const c = b.site ?? b; return spots.some(([e, n]) => (c.x - e) ** 2 + (c.y - n) ** 2 <= 6 ** 2); };
    const groups = new Set(list.filter(onSpot).map(b => b.buildingId ?? b.id));
    return list.filter(b => !onSpot(b) && !groups.has(b.buildingId ?? b.id));
  }
  /** Everything a lot's paint must keep off: roads, every mapped building (also the replaced ones), the models, items. */
  clearance(lot: LotSpec, roads: MapRoad[], buildings: Building[], paved?: (p: P2) => boolean): Clearance {
    const items: [number, number, number][] = [...(Object.values(PH_SIGNS) as Sign[]).map(s => s.at), PH_ITEMS.hardwareHydrant].map(([e, n]) => [e, n, ITEM_CLEAR]);
    const c = new Clearance(lotBox(lot), roads, buildings, items, paved);
    if (lot === PH_LOTS.P5) c.addShape(plazaAisle);
    for (const p of Object.values(PH_PLACES) as PhPlace[]) for (const r of [...p.rects, ...(p.unpainted ?? [])]) c.addShape([[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]].map(([x, z]) => toMap(p, x, z)));
    for (const [name, x0, x1, z0, z1] of PH_PADS) c.addShape([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => toMap(PH_PLACES[name], x, z)));
    return c;
  }
}

/** The hardware store's cart-bay posts (local x, at z = 21.2). */
export const CART_BAY_POSTS = [0.3, 3.3, 19.9, 22.8];
/** The gas bars' curbed beds with young trees (local x, z). */
export const GAS_TREES: Partial<Record<PlaceName, P2[]>> = { gasBar: [[-12.5, 12.5], [17, 12.5]], eastGas: [[-16, -18], [16, -18]] };
/** Service drops whose building the models replace: the replacement end (place, local x, z) and attachment height. */
const DROP_ENDS: Record<number, [PlaceName, number, number, number]> = { 36: ['hardware', -32.7, -19.1, 3.2], 398: ['gasBar', 16, -7.25, 3.6] };
/** Re-aim the service drops of replaced buildings at the models (a wire must not end in the air). */
export function aimDrops<T extends { building: number; x: number; y: number; height: number; ground: number | null; groundX: number; groundY: number }>(drops: T[]): T[] {
  return drops.map(d => {
    const end = DROP_ENDS[d.building]; if (!end) return d;
    const [x, y] = toMap(PH_PLACES[end[0]], end[1], end[2]);
    return { ...d, x, y, height: end[3], ground: null, groundX: x, groundY: y };
  });
}
/** Gas bar canopy columns (local x, z) on the two pump islands (local x, from z = 3 to 9); the canopy spans x -9..9, z 0.5..11.5. */
export const GAS_COLUMNS: P2[] = [[-4.5, 3.6], [4.5, 3.6], [-4.5, 8.4], [4.5, 8.4]];
export const GAS_ISLANDS = [-4.5, 4.5];
/** The hardware store's garden-centre canopy posts (local x along the front, at z = 25.75). */
export const CANOPY_POSTS = [23.15, 28.15, 33.15, 38.15, 43.15];
