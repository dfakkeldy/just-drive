import { DamageGroups } from './areas/destructible';
import { artTags } from './art-tags';
import type { PlantedTree } from './trees';
import type { Building } from './buildings';
import type { Solid } from './parked';
import type { LotPaint } from './paved';
import { HALL_POLE, HOUSES, YARDS, approachTrees, mapPoint, yardNames, treeForm, yardBuildings, yardDrives, type YardName } from './judique-village-yards';

interface SitePole {
  x: number; y: number; light: boolean; transformer: boolean; road?: number; n?: number;
  heading?: number; wireHeading?: number; extension?: number;
}

// Match the complete run before moving any of its poles. Keep the survey's numbers for service drops.
function matchesRun(poles: SitePole[] | undefined, road: number, pins: readonly (readonly number[])[]): boolean {
  const run = poles?.filter(p => p.road === road);
  return run?.length === pins.length && pins.every(([e, n], index) =>
    run.some(p => p.n === index && Math.hypot(p.x - e, p.y - n) < 0.1));
}

// The line follows the right-hand ditch as you leave Highway 105. The
// first transformer belongs to that junction. Keep the two poles beyond
// the transfer, and all drop numbers, in their original positions.
const RIVERSIDE_PINS = [
  [630370.656, 5071304.508], [630399.517, 5071310.098], [630424.658, 5071310.457],
  [630508.376, 5071289.322], [630570.984, 5071271.836], [630633.612, 5071254.309],
  [630711.083, 5071232.037], [630734.067, 5071224.433], [630758.003, 5071216.362],
  [630824.814, 5071198.35], [630842.964, 5071178.241], [630881.674, 5071173.684],
  [630936.903, 5071137.988], [630989.61, 5071099.965], [631042.327, 5071061.923],
  [631095.236, 5071023.997], [631141.886, 5070977.367], [631184.998, 5070927.703],
  [631215.663, 5070869.037], [631241.398, 5070809.424], [631267.141, 5070749.687],
  [631292.471, 5070689.901], [631318.801, 5070630.422], [631347.69, 5070573.409],
] as const;
const RIVERSIDE_LINE = [
  [630402.33, 5071295.6], [630433.95, 5071294.83], [630499.94, 5071277.73],
  [630562.46, 5071259.92], [630627.25, 5071242.92], [630690.59, 5071224.38],
  [630731.38, 5071212.06], [630783.53, 5071196.1], [630820.29, 5071184.44],
  [630842.95, 5071178.25], [630883, 5071157.6], [630932.68, 5071125.29],
  [630982.15, 5071089.62], [631029.86, 5071054.91], [631078.41, 5071019.52],
  [631124.35, 5070976.49], [631169.65, 5070925.22], [631200.47, 5070870.19],
  [631225.98, 5070810.37], [631250.27, 5070754.47], [631275.63, 5070693.53],
] as const;

// On Rear Intervale the line crosses behind the spruce lawn, returns
// over the lane, then heads across the last field. The wooded bends along
// the brook have no line. Keep each original service key and source index.
const INTERVALE_PINS = [
  [617950.797, 5085736.047], [618016.463, 5085772.594], [618065.716, 5085815.01],
  [618115.43, 5085854.129], [618175.514, 5085877.126], [618236.485, 5085899.934],
  [618296.288, 5085926.155], [618355.594, 5085952.724], [618414.917, 5085979.206],
  [618474.436, 5086005.33], [618533.955, 5086031.454], [618593.377, 5086057.833],
  [618652.778, 5086084.241], [618688.672, 5086100.24], [618710.481, 5086111.89],
  [618763.353, 5086154.866], [618806.574, 5086203.4], [618849.81, 5086251.949],
  [618893.029, 5086300.486], [618936.245, 5086349.126], [618978.575, 5086398.511],
  [619021.22, 5086447.524], [619063.847, 5086496.679], [619109.418, 5086541.038],
  [619162.76, 5086577.199], [619217.454, 5086612.124], [619272.601, 5086646.491],
  [619328.174, 5086680.029], [619383.905, 5086713.346], [619442.224, 5086738.395],
  [619503.839, 5086763.995], [619540.009, 5086821.29], [619553.457, 5086870.629],
] as const;
const INTERVALE_LINE = [
  [617979.4, 5085744.83, 38], [618009.92, 5085783.26, 44], [618047.73, 5085815.97, 49],
  [618077.94, 5085842.11, 61], [618113.69, 5085853.26, 70], [618154.9, 5085869.44, 69],
  [618201.74, 5085886.92, 69], [618242.14, 5085902.18, 68], [618278.94, 5085918.38, 66],
  [618314.54, 5085934.33, 66], [618351.04, 5085950.68, 66], [618387.54, 5085967.04, 66],
  [618424.99, 5085983.62, 66], [618468.94, 5086002.91, 66], [618506.48, 5086019.4, 66],
  [618545.86, 5086036.71, 66], [618580.59, 5086052.15, 66], [618615.32, 5086067.59, 66],
  [618653.7, 5086084.65, 66], [618688.72, 5086100.26, 64], [618710.49, 5086111.9, 57],
  [618749.67, 5086139.84, 48], [618779.98, 5086173.53, 42], [618809.9, 5086207.14, 42],
  [618841.83, 5086242.99, 29], [618858.5, 5086295.09, 23], [618878, 5086330, 21],
  [618887, 5086369, 6], [618887, 5086410, 359], [618886, 5086453, 348],
  [618871, 5086486, 314], [618835, 5086503, 293], [618799, 5086516, 290],
] as const;

// The main line follows the field on the west, then crosses to the east
// by the garage. Include both sides of that crossing in the survey check.
const SOUTH_PINS = [
  [617185.519, 5080914.017], [617183.692, 5080977.125], [617178.631, 5081032.345],
  [617173.816, 5081086.977], [617168.714, 5081141.891], [617164.177, 5081196.596],
  [617157.058, 5081255.904], [617155.266, 5081279.82], [617153.261, 5081305.957],
] as const;
// East, north and extra pole height for the two leads that now cross the highway.
const SOUTH_POLES = [
  [617170.3, 5080912.8, 0], [617169, 5080963.6, 0], [617164.2, 5081024.7, 2.8],
  [617158.9, 5081082.7, 0], [617153.1, 5081145.2, 0], [617148.1, 5081203.8, 0],
  [617142.9, 5081243.7, 2.45],
] as const;

// House leads run beside the garage on the north-east shoulder.
const SHORE_LEADS = [
  [615586.173, 5085984.806, 615589.6, 5086003.6],
  [615624.141, 5085931.755, 615630.6, 5085945.2],
  [615663.11, 5085880, 615675.7, 5085884.8],
  [615689.77, 5085822.779, 615702.2, 5085827.2],
  [615706.076, 5085761.407, 615719.1, 5085763.1],
  [615717.811, 5085697.072, 615730.7, 5085699.6],
  [615729.092, 5085633.268, 615742.1, 5085635.4],
  [615739.266, 5085569.249, 615752.8, 5085567],
  [615744.124, 5085505.184, 615757.2, 5085507.4],
  [615746.766, 5085440.071, 615759.9, 5085440.7],
  [615757.527, 5085374.475, 615769.9, 5085378.8],
] as const;

// The line crosses to the marsh before Hideaway Drive. It returns to the beach just
// before the gravel turnoff. A different pole survey must keep its original alignment.
const MARSH_POLES = [
  [615889.874, 5085149.475, 615899.36, 5085158.58],
  [615922.383, 5085093.293, 615931.50, 5085103.13],
  [615954.75, 5085036.925, 615964.36, 5085045.90],
  [615996.515, 5084984.71, 616002.81, 5084996.02],
  [616052.383, 5084950.078, 616054.54, 5084963.65],
  [616108.484, 5084917.223, 616108.03, 5084932.31],
] as const;

// The line on D.R.'s Lane follows the field, opposite the wooded bank. The last pole stays at the bend.
const FIELD_POLES = [
  { from: [617666.177, 5081484.329], x: 617651.55, y: 5081490.76 },
  { from: [617701.236, 5081430.561], x: 617684.58, y: 5081438.16 },
  { from: [617738.873, 5081377.432], x: 617724.65, y: 5081382.09 },
  { from: [617777.413, 5081325.08], x: 617767.76, y: 5081323.13 },
  { from: [617806.512, 5081284.081], x: 617806.512, y: 5081284.081 },
] as const;

// Keltic Drive crosses to the east verge at the north bend. The lamps face the road.
const KELTIC_PINS = [
  [617107.55, 5081513.577], [617034.258, 5081510.095], [617021.307, 5081444.443],
  [617023.971, 5081379.381], [617029.886, 5081314.592], [617049.735, 5081248.903], [617138.464, 5081259.028],
] as const;
// Props sorts on n. Intermediate numbers put the extra poles in their spans without changing a drop key.
const KELTIC_SPANS = [
  [1.5, 617031.9, 5081482.6], [3.5, 617040.2, 5081360.85],
  [3.75, 617043.5, 5081339.9], [4.5, 617047.9, 5081287],
] as const;

// The lamps at the side roads and the line which crosses into the valley above the brook.
// Keep a single continuous run on each side of the bridge. The last column adds height
// to the two leads over the road and the four spans across the slope.
const MOUNTAIN_POLES = [
  [24, 6, 629412.859, 5074236.71, 629428.75, 5074211.27, 0],
  [24, 7, 629378.435, 5074291.897, 629399.61, 5074257.92, 0],
  [24, 8, 629344.152, 5074346.234, 629360.28, 5074321.88, 0.52],
  [24, 9, 629300.946, 5074393.76, 629315.83, 5074379.02, 0.52],
  [24, 10, 629251.681, 5074434.673, 629258.84, 5074429.23, 0],
  [24, 13, 629104.398, 5074563.432, 629107.01, 5074560.41, 0],
  [24, 14, 629061.914, 5074612.629, 629057.99, 5074617.17, 1.72],
  [24, 15, 629019.435, 5074661.812, 629008.32, 5074674.69, 0],
  [24, 16, 628976.945, 5074711.015, 628958.69, 5074732.55, 1.68],
  [25, 1, 628846.47, 5074946.455, 628847.81, 5074937.56, 0],
  [25, 2, 628825.182, 5075005.762, 628828.14, 5074999.59, 1.14],
  [25, 3, 628782.522, 5075049.459, 628797.73, 5075053.76, 1.17],
  [25, 4, 628725.462, 5075078.666, 628739.98, 5075094.84, 0.99],
  [25, 5, 628668.761, 5075113.476, 628668.761, 5075113.476, 1.11],
] as const;

// From the highway to the harbour the wires follow the wooded side of Baxters Cove Road.
// Surveyed base, observed verge position and crossarm bearing. The breakwater has its own run.
const COVE_POLES = [
  [617112.833, 5079270.64, 617101.6, 5079280.2, 258],
  [617040.796, 5079257.132, 617042.6, 5079269.1, 261],
  [616976.314, 5079248.18, 616985.7, 5079261.1, 263],
  [616912.267, 5079237.906, 616927.2, 5079252.1, 261],
  [616847.933, 5079228.333, 616865, 5079242.6, 262],
  [616783.604, 5079218.06, 616806.6, 5079233.3, 260],
  [616719.752, 5079207.731, 616747.2, 5079224.6, 260],
  [616655.511, 5079197.08, 616683.3, 5079213.3, 261],
  [616591.589, 5079186.351, 616619, 5079203.7, 260],
  [616527.514, 5079175.471, 616554, 5079192, 260],
  [616463.641, 5079164.37, 616491.1, 5079181, 262],
  [616401.892, 5079185.572, 616427.4, 5079174.2, 293],
  [616371.498, 5079239.696, 616395.6, 5079228.6, 330],
  [616319.614, 5079278.381, 616343.5, 5079275.1, 306],
  [616272.616, 5079322.955, 616300.8, 5079316.7, 316],
] as const;
const COVE_PINS = [...COVE_POLES, [616192.365, 5079407.52], [616150.428, 5079369.182]];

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

// The fence is below Maple Brook Road and the house is on the hill.
// Load them from the field between them so both ends come in on time.
export function yardAnchor(name: YardName): [number,number] {
  if (name === 'mapleRise') return mapPoint(13902,-8784);
  const p = HOUSES[YARDS[name].buildings[0]];
  return [p.e,p.n];
}

/** Include the corners of each wing and the bases of trees and equipment in the land check. */
export function yardPoints(name: YardName): [number, number][] {
  const yard = YARDS[name];
  const points = [...yard.planting, ...yard.items].map(p => mapPoint(p.e, p.n));
  if (name === 'mapleRise') points.push(yardAnchor(name));
  for (const p of yard.items) {
    if (p.kind === 'boards' || p.kind === 'splitRail' || p.kind === 'pasture' || p.kind === 'screen' || p.kind === 'gardenNet') for (const x of [-p.half, p.half]) points.push(mapPoint(...toMap(p, x, 0)));
  }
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
  // Old short patches of hard paving cover the graded stone. Clear the
  // lot layer before adding drives, leaving the road and tyre surface intact.
  { surface: 0, ring: [[618696, 5086092], [618714, 5086092], [618714, 5086112], [618696, 5086112]] },
  { surface: 0, ring: [[619268, 5083840], [619288, 5083840], [619288, 5083850], [619268, 5083850]] },
  { surface: 0, ring: [[630406, 5071308], [630418, 5071308], [630418, 5071328], [630406, 5071328]] },
  { surface: 0, ring: [[630716, 5071198], [630726, 5071198], [630726, 5071218], [630716, 5071218]] },
  { surface: 0, ring: [[630834, 5071190], [630854, 5071190], [630854, 5071206], [630834, 5071206]] },
  ...yardDrives,
  // A small asphalt patch in the lot survey hides the gravel at Old Chisholm Mill.
  // Leave the stone and its wheel tracks to the road surface.
  { surface: 0, ring: [[618516, 5074216], [618530, 5074215], [618541, 5074233], [618533, 5074236], [618516, 5074222]] },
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
  readonly field: number[][] = [];
  readonly damage = new DamageGroups();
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
    this.centre = { x: 617110 - village[0], z: village[1] - 5081560 };
    // Use the same corner and fixture probes for streamed drawings and outlying contacts.
    for (const name of yardNames) {
      const points = yardPoints(name).map(([e, n]) => this.world(e, n));
      if (points.every(p => Math.hypot(p.x - this.centre.x, p.z - this.centre.z) < this.reach - 15)) continue;
      const xs = points.map(p => p.x), zs = points.map(p => p.z);
      this.outerBounds.push([Math.min(...xs) - 15, Math.min(...zs) - 15, Math.max(...xs) + 15, Math.max(...zs) + 15]);
    }
    const structures: Pick<VillagePlace, 'e' | 'n' | 'az' | 'rects'>[] = [...Object.values(VILLAGE_PLACES), ...yardBuildings];
    for (const p of structures) for (const r of p.rects) {
      const start=this.solids.length;
      // Run the strips through the full length of the side wing. A seam
      // at the end of the main block pushed a car back between the two.
      if (p === HOUSES.loopDormers) {
        const [main, rear, wing] = p.rects;
        if (r === main) this.solids.push(
          this.rect(p, ...rear),
          this.rect(p, main[0], wing[1], wing[2], wing[3]),
          this.rect(p, main[0], main[1], main[2], wing[2]),
          this.rect(p, main[0], main[1], wing[3], main[3]));
      } else this.solids.push(this.rect(p, ...r));
      this.damage.get(p).bind(this.solids.slice(start));
      const corners = [[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]].map(([x, z]) => this.world(...toMap(p, x, z)));
      const xs = corners.map(c => c.x), zs = corners.map(c => c.z);
      this.clear.push([Math.min(...xs) - 2, Math.min(...zs) - 2, Math.max(...xs) + 2, Math.max(...zs) + 2]);
    }
    for (const run of CHURCH_WALL) for (let i = 1; i < run.length; i++) {
      this.solids.push(this.segment(run[i - 1], run[i], 0.3));
      this.damage.get(run,'wall').bind(this.solids.slice(-1));
    }
    const fence = VILLAGE_ITEMS.lotFence;
    for (let i = 1; i < fence.length; i++) {
      this.solids.push(this.segment(fence[i - 1], fence[i], 0.1));
      this.damage.get(fence[i],'fence').bind(this.solids.slice(-1));
    }
    const at = (e: number, n: number, half: number, halfWidth = half, heading = 0): Solid => ({ ...this.world(e, n), half, halfWidth, heading });
    for (const p of [...approachTrees, ...Object.values(YARDS).flatMap(y => y.planting)]) {
      const [kind, spread, colour] = treeForm[p.kind];
      const {x, z} = this.world(...mapPoint(p.e, p.n));
      this.planting.push({ x, z, height: p.size, radius: p.size * spread, kind, colour,
        seed: Math.floor(Math.abs(p.e * 101 + p.n * 39)) % 256 });
    }
    for (const yard of Object.values(YARDS)) {
      for (const p of yard.items) {
        if (p.kind === 'culvert' || p.kind === 'paperBirch' && artTags.treeless) continue;
        // One contact per wire span. A single long rectangle can push
        // opposite ends of a car back onto the fence.
        const first=this.solids.length;
        const spans = p.kind === 'pasture' ? 3 : 1, half = p.half / spans;
        for (let i = 0; i < spans; i++) {
          const point = toMap(p, (2*i + 1 - spans)*half, 0);
          this.solids.push(at(...mapPoint(...point), half, p.width, p.az * Math.PI / 180));
        }
        this.damage.get(p,p.kind).bind(this.solids.slice(first));
      }
      for (const [west, south, east, north] of yard.clear) {
        const a = this.world(...mapPoint(west, north)), b = this.world(...mapPoint(east, south));
        this.clear.push([a.x, a.z, b.x, b.z]);
      }
    }
    const items = VILLAGE_ITEMS, churchTrees = artTags.treeless ? [] : items.churchTrees, spruces = artTags.treeless ? [] : items.spruces;
    const fixtures=this.solids.length;
    this.solids.push(at(...items.workshopSign, 0.66, 0.13, 14 * Math.PI / 180));
    this.solids.push(this.segment(...items.garageLamps, 0.58), at(...items.hallFlag, 0.15), at(...items.hallBin, 1.05, 0.61, 81 * Math.PI / 180),
      this.segment(...items.hallBarrier, 0.14));
    for (const [e, n] of churchTrees) this.solids.push(at(e, n, 0.36));
    for (const [e, n] of spruces) this.solids.push(at(e, n, 0.2));
    this.solids.push(this.segment(...items.hedge, 0.78));
    for (const [e, n] of items.goals) for (const sign of [-1, 1]) {
      const az = 82 * Math.PI / 180;
      this.solids.push(at(e + sign * 3.66 * Math.sin(az), n + sign * 3.66 * Math.cos(az), 0.08));
    }
    const link=(first:number,items:[object,string][])=>items.forEach(([key,type],i)=>
      this.damage.get(key,type).bind([this.solids[first+i]]));
    link(fixtures,[
      [items.workshopSign,'sign'],[items.garageLamps,'pump'],[items.hallFlag,'pole'],[items.hallBin,'bin'],[items.hallBarrier,'fence'],
      ...[...churchTrees,...spruces].map((p):[object,string]=>[p,'tree']),[items.hedge,'hedge'],
      ...items.goals.flatMap((p):[object,string][]=>[[p,'goal'],[p,'goal']]),
    ]);
    for (const x of LODGE_POSTS) this.solids.push(at(...toMap(VILLAGE_PLACES.lodge, x, 7.4), 0.09));
    this.damage.get(VILLAGE_PLACES.lodge).bind(this.solids.slice(-LODGE_POSTS.length));
    for (const sign of [-1, 1]) {
      this.solids.push(at(items.arch[0], items.arch[1] + sign * 1.15, 0.95, 0.12, Math.PI / 2));
      this.solids.push(at(items.arch[0], items.arch[1] + sign * 2.25, 1.1, 0.06));
    }
    this.damage.get(items.arch,'arch').bind(this.solids.slice(-4));
    // This field continues past the village arrival point. There is no building here.
    for (const [west, south, east, north] of [
      // Old poles appear as narrow tree crowns along the west ditch.
      [617124, 5080944, 617178, 5081052], [617152, 5081052, 617168, 5081254],
      [617133, 5081125, 617153, 5081164], [617136, 5081164, 617152, 5081246],
    ]) this.field.push([west - village[0], village[1] - north, east - village[0], village[1] - south]);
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
      // Leave the last uphill driveway on Riverside Road open through the bend.
      [631255, 5070760, 631265, 5070773], [631265, 5070764, 631277, 5070775],
      [631277, 5070767, 631296, 5070777],
    ]) this.clear.push([west - village[0], village[1] - north, east - village[0], village[1] - south]);
    const lawn=this.solids.length;
    this.solids.push(at(items.monument[0], items.monument[1], 0.7), at(items.gazebo[0], items.gazebo[1], 2.4),
      at(items.mailboxes[0], items.mailboxes[1], MAILBOX_CABINETS * 0.44 + 0.21, 0.6, 350 * Math.PI / 180), at(items.musicSign[0], items.musicSign[1], 1.9, 0.75, 78 * Math.PI / 180),
      at(items.propaneTanks[0], items.propaneTanks[1], 2.2, 2.8), at(items.noticeBoard[0], items.noticeBoard[1], 0.9, 0.3, Math.PI / 2),
      ...items.shelters.map(([e, n]) => at(e, n, 1.6, 1.3)),
      // Poles, posts and signs: thin, but a car should not pass through them.
      ...[items.lotLamp, items.garageSign, ...items.garageLamps, ...items.evPosts].map(([e, n]) => at(e, n, 0.3)),
      at(items.welcomeSign[0], items.welcomeSign[1], 1.35, 0.25, 80 * Math.PI / 180), at(items.churchSign[0], items.churchSign[1], 1.2, 0.25, 5 * Math.PI / 180));
    link(lawn,[
      [items.monument,'monument'],[items.gazebo,'building'],[items.mailboxes,'cabinet'],[items.musicSign,'sign'],
      [items.propaneTanks,'tank'],[items.noticeBoard,'sign'],...items.shelters.map((p):[object,string]=>[p,'building']),
      [items.lotLamp,'lamp'],[items.garageSign,'sign'],...items.garageLamps.map(():[object,string]=>[items.garageLamps,'pump']),
      ...items.evPosts.map((p):[object,string]=>[p,'post']),[items.welcomeSign,'sign'],[items.churchSign,'sign'],
    ]);
    this.solids.push(at(...items.hydrant,.2));
    this.damage.get(items.hydrant,'hydrant').bind(this.solids.slice(-1));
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
    poles?: SitePole[];
    serviceDrops?: Array<{ groundX: number; groundY: number; x: number; y: number; height: number; ground: number | null;
      road?: number; n?: number }>;
  }>(data: T): T {
    const fieldLine = matchesRun(data.poles, 1, FIELD_POLES.map(p => p.from));
    // The turn carries pavement to the lamp beside the spruce hedge.
    const junction = [[40, 70, 618073.959, 5074132.499], [14, 0, 618090.481, 5074138.473]].every(
      ([road, n, e, y]) => data.poles?.some(p => p.road === road && p.n === n && Math.hypot(p.x - e, p.y - y) < .1));
    const keltic = matchesRun(data.poles, 61, KELTIC_PINS);
    // The first span on the bend is too long to carry the line across
    // Hillsdale. Keep the lamp between drives and lift the crossing to the white house.
    const riverside = matchesRun(data.poles, 102, RIVERSIDE_PINS) &&
      !data.serviceDrops?.some(d => d.road === 102 && d.n !== 1);
    const intervale = matchesRun(data.poles, 91, INTERVALE_PINS) &&
      !data.serviceDrops?.some(d => d.road === 91 && d.n !== 0 && d.n !== 2);
    const gussie = data.poles?.filter(p => p.road === 29).length === 18 &&
      [[0,619261.904,5083852.63],[1,619318.571,5083913.417],[2,619335.181,5083978.363],
        [9,619278.635,5084429.148],[13,619200.908,5084673.939],[14,619196.586,5084738.637]]
        .every(([n,x,y]) => data.poles?.some(p => p.road === 29 && p.n === n && Math.hypot(p.x-x,p.y-y) < .08));
    const mountain = data.poles?.filter(p => p.road === 24).length === 20
      && data.poles.filter(p => p.road === 25).length === 8
      && MOUNTAIN_POLES.every(([road,n,x,y]) =>
        data.poles?.some(p => p.road === road && p.n === n && Math.hypot(p.x-x,p.y-y) < .08));
    const cove = matchesRun(data.poles, 5, COVE_PINS);
    const marsh = data.poles?.filter(p => p.road === 104);
    const shore = marsh?.length === 61 && [SHORE_LEADS, MARSH_POLES].every((pins, run) =>
      pins.every(([e,n], i) => marsh.some(p => p.n === i + (run ? 31 : 16) && Math.hypot(p.x - e, p.y - n) < .1)));
    const south = matchesRun(data.poles?.filter(p => p.n !== undefined && p.n < SOUTH_PINS.length), 39, SOUTH_PINS);
    // Keep the order of the source poles so any sidewalk moves still refer to the same indices.
    const poles = data.poles?.map(p => {
      if (riverside && p.road === 102 && p.n !== undefined) {
        if (p.n === 0) return { ...p, light: true };
        const point = RIVERSIDE_LINE[p.n-1];
        if (point) {
          const [x,y] = point;
          return { ...p, x, y, extension: p.n === 1 ? .28 : p.n === 21 ? 1.66 : 0 };
        }
      }
      if (intervale && p.road === 91 && p.n !== undefined) {
        const [x,y,heading] = INTERVALE_LINE[p.n];
        const extension = p.n === 2 ? .94 : p.n === 24 || p.n === 25 ? .71 : 0;
        return { ...p, x, y, heading, extension, transformer: [0,2,14,23,32].includes(p.n) };
      }
      if (gussie && p.road === 29) {
        if (p.n === 1) return { ...p, x: 619313.16, y: 5083903.23 };
        if (p.n === 9) return { ...p, x: 619281.64, y: 5084424.99, light: true };
        if (p.n === 13) return { ...p, extension: .69, transformer: false };
        if (p.n === 14) return { ...p, x: 619197.34, y: 5084726.68, transformer: true };
      }
      if (mountain && (p.road === 24 || p.road === 25)) {
        const move = MOUNTAIN_POLES.find(([road,n]) => p.road === road && p.n === n);
        if (move) {
          const [road, n, , , x, y, extension] = move;
          const light = road === 24 ? n === 7 || n === 13 : n === 1;
          const transformer = road === 24 ? n === 7 || n === 9 || n === 13 || n === 16 : n === 1;
          return { ...p, x, y, extension, light, transformer };
        }
      }
      if (junction && p.road === 40 && p.n === 70) return { ...p, x: 618071.3, y: 5074125.4, extension: .35 };
      if (junction && p.road === 14 && p.n === 0) {
        return { ...p, x: 618110.8, y: 5074154.8, light: true, heading: 218, wireHeading: 90 };
      }
      if (south && p.road === 39 && p.n !== undefined && p.n < SOUTH_POLES.length) {
        const [x, y, extension] = SOUTH_POLES[p.n];
        return { ...p, x, y, extension };
      }
      if (shore && p.road === 104 && p.n !== undefined && p.n >= 16 && p.n <= 26) {
        const [, , x, y] = SHORE_LEADS[p.n - 16];
        return { ...p, x, y, transformer: p.n === 17 || p.transformer };
      }
      if (shore && p.road === 104 && p.n !== undefined && p.n >= 31 && p.n <= 36) {
        const [, , x, y] = MARSH_POLES[p.n - 31];
        return { ...p, x, y };
      }
      if (cove && p.road === 5 && p.n !== undefined && p.n < COVE_POLES.length) {
        const [, , x, y, wireHeading] = COVE_POLES[p.n];
        if (p.n === 1) return { ...p, x, y, heading: 171, wireHeading, light: true };
        return { ...p, x, y, heading: wireHeading };
      }
      if (fieldLine && p.road === 1 && p.n !== undefined && p.n < FIELD_POLES.length - 1) {
        const { x, y } = FIELD_POLES[p.n];
        return { ...p, x, y, light: p.n === 0 || p.light, transformer: p.n === 1 || p.transformer };
      }
      if (keltic && p.road === 61) {
        if (p.n === 1) return { ...p, x: 617032.6, y: 5081513.7 };
        if (p.n === 2) return { ...p, x: 617035.8, y: 5081442.6, heading: 267, wireHeading: 177, light: true };
        if (p.n === 3) return { ...p, x: 617037.7, y: 5081400.9, transformer: true };
        if (p.n === 4) return { ...p, x: 617043.8, y: 5081320, heading: 265, wireHeading: 175, light: true, transformer: true };
        // Leave room at the mouth of the track to the field.
        if (p.n === 5) return { ...p, x: 617051.4, y: 5081248 };
      }
      // Put the transformer behind the short guardrail. The two adjacent spans still meet the same pole.
      if (Math.hypot(p.x - 617285.3, p.y - 5081430.1) < 0.3) return { ...p, x: HALL_POLE[0], y: HALL_POLE[1], transformer: true, light: true };
      if (Math.hypot(p.x - 617349.4, p.y - 5081441.4) < 0.3) return { ...p, light: true };
      return p;
    });
    if (keltic && poles) {
      for (const [n, x, y] of KELTIC_SPANS) {
        poles.push({ road: 61, n, x, y, heading: 176, light: false, transformer: n === 3.5 });
      }
    }
    const serviceDrops = data.serviceDrops?.map(d => {
      // The service crosses a turnout before the house. Fix it to the high
      // gable face instead of the low outside corner beside the track.
      if (d.road === 38 && d.n === 7 && Math.hypot(d.groundX - 616944.1, d.groundY - 5080102.64) < .15 &&
          Math.hypot(d.x - 616953.035, d.y - 5080098.164) < .1 && d.height === 2.5) {
        return { ...d, x: 616951.17, y: 5080104.67, height: 4.44 };
      }
      // Two spans would cut through a neighbouring roof. Use the new pole beside each entrance.
      if (keltic && d.road === 61 && d.n === 3 && Math.hypot(d.groundX - 617073.29, d.groundY - 5081389.38) < 0.5) {
        return { ...d, n: 3.5 };
      }
      for (const p of yardBuildings) {
        if (!p.replaces || !p.wire || Math.hypot(d.groundX - p.replaces[0], d.groundY - p.replaces[1]) > 0.5) continue;
        const [u, v, height] = p.wire, [x, y] = toMap(p, u, v);
        const lead = keltic && d.road === 61 && d.n === 2 && p === HOUSES.gableEnd ? { ...d, n: 1.5 } : d;
        return { ...lead, x, y, height, ground: null, groundX: p.e, groundY: p.n };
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
