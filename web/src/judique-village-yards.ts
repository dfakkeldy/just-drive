import type { LotPaint } from './paved';

// Coordinates in metres east and north of a local grid point in Judique.
export const mapPoint = (e: number, n: number): [number, number] => [617000 + e, 5080000 + n];
type Rect = [number, number, number, number];
type Point = [number, number];
type Tree = 'maple' | 'red' | 'birch' | 'spruce' | 'pine' | 'poplar' | 'bush';
// Native tree type, crown radius as a fraction of height, and foliage colour.
export const treeForm: Record<Tree, [number, number, number]> = {
  maple: [1, 0.37, 0x88a353], birch: [2, 0.29, 0x9eb459], red: [1, 0.35, 0xa24d40],
  spruce: [0, 0.21, 0x5c7957], pine: [0, 0.31, 0x729253], poplar: [1, 0.104, 0x839c54], bush: [4, 0.83, 0x738342],
};
type Fixture = 'stone' | 'gardenNet' | 'screen' | 'pasture' | 'panels' | 'recycling' | 'fence' | 'paperBirch' | 'box' | 'cabinet' | 'hydrant' | 'skip' | 'hedge' | 'post' | 'gardenPost' | 'yardPole' | 'culvert'
  | 'cairn' | 'mast' | 'boards' | 'floodlight' | 'dish' | 'splitRail' | 'picnic' | 'bench' | 'lectern' | 'trailMap';
export interface Plant { kind: Tree; e: number; n: number; size: number }
export interface Item { kind: Fixture; e: number; n: number; az: number; half: number; width: number }
const plant = (kind: Tree, e: number, n: number, size: number): Plant => ({ kind, e, n, size });
function item(kind: Fixture, e: number, n: number, az = 80, half = 0.65, width = 0.4): Item {
  return { kind, e, n, az, half, width };
}

// Place both pipe mouths in the ditch, outside the flared drive surface.
const pipe = (e: number, n: number, half: number, az = 80) => item('culvert', e, n, az, half, 0.26);

export interface YardBuilding {
  e: number; n: number; az: number;
  rects: Rect[];
  replaces?: Point;
  wire?: [number, number, number];
}

// The first rectangle is the main block. Additional ones are wings, porches or steps.
// Keep the surveyed property for mail. Only its ordinary drawing and solid are replaced.
function house(x: number, y: number, az: number, length: number, depth: number,
  extensions: Rect[] = [], wire?: [number, number, number], replaces: Point | null = [x, y]): YardBuilding {
  const [e, n] = mapPoint(x, y);
  return { e, n, az, rects: [[-length / 2, length / 2, -depth / 2, depth / 2], ...extensions],
    ...(replaces && { replaces: mapPoint(...replaces) }), wire };
}

export const HOUSES = {
  blueHip: house(1067.61, 5781.41, 236, 13.14, 11.13, [[1.2, 3.7, 5.565, 6.84]], [4.96, 5.565, 2.88]),
  loft: house(1095.74, 5803.65, 236, 7.98, 9.91, [], [3.41, 4.955, 2.66]),
  // The loop and the wide stone apron below the field have no corresponding house in the land survey.
  loopBungalow: house(1575, 6100.27, 94, 16.61, 9.51, [[-.8, 2.38, 4.755, 5.99]], undefined, null),
  endWindow: house(1789.55, 6236.23, 39, 5.28, 14.27,
    [[-4.39, -2.64, -2.51, 1.62], [-4.15, -2.73, 1.62, 2.92]], undefined, null),
  littleStore: house(1778.7, 6225.95, 311, 3.31, 4.43, [], undefined, null),
  // The new drive on the drop side returns to the road above the garage.
  twinPeaks: house(2270.64, 4306.3, 359, 16.18, 12.26,
    [[-8.09, .46, 6.13, 9.04], [.46, 7.76, 6.13, 8.34]], undefined, null),
  lowerStore: house(2273.8, 4329.64, 51, 9.74, 12.42, [], undefined, null),
  bankStore: house(2343.1, 4239.4, 171, 6.4, 7.2, [], undefined, [2334.56, 4251.87]),
  brickBase: house(2327.9, 4407.1, 166, 12.74, 10.35,
    [[-12.97, -6.37, -4, 5.18], [-.72, 1.21, 5.175, 6.34]], [5.91, 5.175, 3.32], [2327.27, 4409.95]),
  lowSteps: house(2295.53, 4457.29, 186, 21.24, 6.86,
    [[-10.62, -4.84, 3.43, 4.47], [6.26, 9.16, 3.43, 4.61]], undefined, [2296.33, 4459.22]),
  redChimney: house(2236, 4593.5, 135, 11.61, 9.2,
    [[-4.42, 3.67, 4.6, 6.55]], [-5.28, 4.6, 3.06]),
  longStore: house(2176.42, 4627.4, 303, 21.74, 6.44, [], undefined, null),
  cedarFront: house(2159.38, 4693.01, 350, 12.9, 13.5,
    [[1.47, 6.45, 6.75, 8.14]], [-4.34, 6.75, 3.07]),
  lawnGarage: house(2157.86, 4723.86, 44, 10.55, 8.15, [], [4.65, 4.075, 2.58]),
  hipLawn: house(2225.18, 4837.93, 209, 15.6, 10.5, [[-.73, 4.16, 5.25, 7.09], [-.22, 1.64, 7.09, 8.73]],
    [-6.53, 5.25, 3.46]),
  lowBarn: house(2233.22, 4854.32, 205, 3.34, 4.42, [], undefined, null),
  forkHome: house(12483.43, -6048.84, 354, 16.49, 6.37, [], [7.83, 3.185, 3.55]),
  blueMaple: house(12206.1, -5470.43, 129, 11.84, 8.8, [[-1.5, 1.6, 4.4, 5.9]], undefined, [12207.12, -5468.59]),
  mapleShed: house(12217.5, -5443.5, 136, 5.74, 6.4),
  // The wide outline includes a tree. The low house and red garage have separate ridges.
  pineLawn: house(12146.46, -5421.58, 140, 15.6, 9.8, [[7.8, 11.16, -4.8, 1.5], [7.8, 11.6, 1.5, 5.45],
    [1.76, 4.3, 4.9, 6.37]]),
  doubleRoof: house(12175.21, -5426.41, 153, 8.94, 12.8, [[-7.82, -4.47, -5.77, 5.95]]),
  rearStore: house(12109.1, -5391.9, 141, 5.12, 8, [], undefined, null),
  twinSash: house(12084.58, -5364.75, 135, 13.8, 9.55, [[-5.31, .63, 4.775, 6.36]],
    [1.36, 4.775, 3.19]),
  threeStalls: house(12066.2, -5357.68, 171, 6.34, 4.77, [], undefined, null),
  backShed: house(12075.62, -5352.15, 141, 3.64, 4.98, [], undefined, null),
  redFascia: house(11983.25, -5247.25, 137, 14.52, 11.36, [[7.26, 8.64, 2.6, 5.58]], [6.74, 5.68, 3.36]),
  threeDormers: house(373.27, 3345.58, 19, 14.26, 11.94),
  steepGarage: house(361.05, 3322.58, 289, 8.8, 11.4, [], undefined, null),
  // Shore Road. Keep both arms of the return lane behind the lower bungalow.
  blueSteps: house(-1671.21, 6743.12, 162, 8.5, 11,
    [[-1.9, 1.9, 5.5, 7.21], [-1.56, 1.56, 7.21, 8.66]], [3.45, 5.5, 3.66]),
  glassPorch: house(-1532.85, 6607.2, 149, 8.4, 10.96,
    [[-4.2, 4.2, 5.48, 7.83]], [-3.44, 7.83, 2.79], [-1531.45, 6606.41]),
  redGardenShed: house(-1511.3, 6607.6, 149, 4.58, 5.38, [], undefined, null),
  loopDormers: house(-1509.12, 6108.5, 354, 14.26, 11.94, [[-4.8, 5.4, -10.05, -5.97], [7.13, 11.2, -3.97, 4.21]]),
  littlePeak: house(-1343.15, 5842.49, 342, 8, 10.4,
    [[-3.41, -.5, 5.2, 6.41], [-3.17, -.7, 6.41, 7.53]], [-3.72, 5.2, 3.82]),
  crest: house(-1219.9, 5467.4, 177, 11, 8.1,
    [[-9.2, -3.8, -7.52, -.16], [-3.14, 3.29, 4.05, 5.9], [-2.82, 1.19, 5.9, 7.39]],
    [4.72, 4.05, 3.49], [-1218.65, 5466.91]),
  fieldPeak: house(-1175.43, 5227.02, 337, 11.6, 8.66,
    [[-8.64, -5.8, -3, 3.03], [1.14, 2.71, 4.33, 5.35]], [5.8, 3.68, 2.96]),
  whiteBirch: house(472, 4692, 107, 12.9, 8.4, [[-2.66, -.99, 4.2, 5.49]],
    [-5.92, 4.2, 2.95], [470.76, 4696.2]),
  splitWing: house(544.4, 4671.5, 100, 18.5, 9.65,
    [[-1.88, 3.28, 1.01, 5.73], [4.18, 11.16, -.22, 5.1], [11.16, 17.12, -5.82, 5.77],
      [-4.48, -1.88, 4.825, 6.53]], undefined, [548.05, 4670.59]),
  pairedWindows: house(330.45, 3253.01, 14, 13.88, 12.28,
    [[-.05, 6.9, 6.14, 7.99], [-6.49, -2.59, 6.14, 6.77]]),
  screenPorch: house(366.42, 3290.62, 21, 18.4, 11.56,
    [[-11.8, -9.2, -1.66, 4.51]], [8.1, 5.78, 3.08]),
  // A low house and separate garage occupy a clearing absent from the older land.
  lowDormer: house(434.4, 3454.1, 22, 21.2, 7.3, [[-3.29, 1.63, 3.65, 5.18], [1.63, 2.88, 3.85, 5.02]], undefined, null),
  pondShed: house(460.77, 3533.19, 290, 10.38, 8.19, [], undefined, null),
  sideGarage: house(442, 3477.46, 94, 5.98, 8.7, [], undefined, null),
  // The stand faces the bend in the farm drive. It is open under the front eave.
  roadStand: house(96.82, -427.9, 44, 2.94, 3.3, [], undefined, null),
  porchGable: house(7.2, 374.1, 15, 8.6, 10.8,
    [[-10.84, -4.3, -5.22, 2.91], [-4.3, 4.3, 5.4, 7.18]], undefined, [4.52, 373.3]),
  redBay: house(30.18, 465.64, 16, 11.58, 20.65),
  boarded: house(56.33, 507.28, 15, 24.9, 12.25),
  greenTrim: house(125.75, 752.57, 16, 10.74, 10.4,
    [[-3.6, 3.6, -13.7, -5.2], [-1.89, 1.89, 5.2, 6.46], [1.89, 3.54, 5.2, 7.58]], [-4.83, 5.2, 5.21], [121.51, 753.79]),
  fieldShed: house(745.5, -6829.5, 345, 6.8, 5.8, [], [1.94, 2.9, 2.55], [760.5, -6836.5]),
  loopHouse: house(13263.57, -5748.61, 145, 17, 11.1,
    [[-2.45, 2.45, 5.55, 7.16], [-1.3, 1.3, 7.16, 8.36]], undefined, [13265.7, -5747.61]),
  // The grey house below the curve and a lower dark wing share a wide apron.
  moidartField: house(13627.41, -8872.6, 341, 8.52, 13.6, [[-12.48, -4.26, -5.18, 5.77]], undefined, null),
  upperBlue: house(13995.31, -8668.28, 158, 11.7, 8.98, [[5.85, 7.55, -3.79, 3.79]]),
  upperShed: house(13985.2, -8657.28, 99, 6.63, 5.17, [], undefined, null),
  bankHouse: house(13406.58, -8645.24, 156, 12.4, 8.42,
    [[-2.35, -.42, 4.21, 5.41], [6.2, 7.73, -1.11, 1.13], [7.73, 8.91, -.94, .76]],
    [5.04, 4.21, 3.72], [13405.35, -8645.83]),
  bankGarage: house(13419.15, -8635.54, 69, 8.82, 6.46, [], undefined, [13418.51, -8635.25]),
  glendaleChurch: house(13208.5, -5785.2, 150, 20, 12.7,
    [[-12.31, -8.33, -1.99, 1.99], [10, 16.7, -4.13, 4.13], [-14.03, -12.31, -1.8, 1.8]],
    undefined, [13214.56, -5786.06]),
  glendaleHall: house(13024.1, -5813.56, 156, 22, 11.12,
    [[.92, 11, -13.29, -5.56]], undefined, [13028.5, -5811.2]),
  // The small structure beside the ditch is a shed. The taller gable faces it across the lawn.
  redDoor: house(1139.9, -5829.7, 132, 8.4, 7.5,
    [[4.2, 7.15, -3.64, 3.64], [4.42, 6.26, 3.64, 4.95], [-5.98, -4.2, -3.06, 3.06]],
    [-3.5, 3.75, 3.74], [1140.75, -5830.25]),
  boardShed: house(1155.65, -5837.65, 101, 4.65, 3.05, [], [2.325, 1.06, 2.06], [1155.5, -5830.5]),
  marshShelter: house(522.38, 3729.83, 111, 3.2, 2.8, [], undefined, null),
  marshKiosk: house(533.34, 3748.33, 21, 3.46, 1.15, [], undefined, null),
  shelter: house(1070.4, -8361.5, 339, 3.2, 2.8, [], undefined, null),
  // The old footprint combines the trailer, deck and garage. The raised house is farther along the drive.
  shoreGarage: house(-1372, 5979.8, 236, 8.4, 7.9, [], undefined, null),
  shoreCamper: house(-1364.5, 5967.3, 147, 10.4, 3.05, [[-5.1, 5.2, 1.525, 4.8], [3.3, 6.7, 4.8, 8.2]], undefined, null),
  shoreSteps: house(-1337.8, 5934.3, 144, 13.3, 8.8, [[-2.4, 2.6, 4.4, 6.5], [-4.6, -2.4, 4.7, 6.1]],
    [-5.88, 4.4, 3.62], [-1365.32, 5971.47]),
  birchMobile: house(758.8, 1544.7, 172, 20.3, 4.96, [[-1.4, 2.7, 2.48, 4.15]], undefined, null),
  laneMobile: house(679.3, 1479.2, 147, 20.2, 4.9, [], undefined, null),
  redPorch: house(1067.3, 1598.8, 159, 14.8, 9.5, [[-7.4, 7.4, 4.75, 6.87], [7.4, 15.65, -4.75, 4.75]], undefined, null),
  secondLane: house(1162.2, 1571.8, 123, 18, 11.5, [[-3.6, 2.64, 5.75, 7.8]], undefined, null),
  // The tall front, short projecting gable and low chimney wing are one house.
  highLawn: house(1673.86, 3605.53, 278, 12.3, 10,
    [[-1.03, 4.43, 5, 7.06], [6.15, 14.17, -4.8, 4.52]], undefined, null),
  cedarHome: house(1830.6, 3675.4, 16, 22.5, 11.4, [[-11.25, 0, -8.3, -5.7]], undefined, null),
  cedarGarage: house(1812.3, 3659.2, 105, 9.3, 7.6, [], undefined, null),
  oldGable: house(1129.9, 3382.6, 125, 8.7, 5.24, [], undefined, null),
  whiteSteps: house(1138.6, 3403.3, 34, 15.4, 5.1, [[0.23, 4.75, 2.55, 4.27], [3.04, 4.69, 4.27, 6.34]], undefined, null),
  hillShed: house(439, 3293.5, 111, 9.2, 6.6, [], undefined, null),
  hillsdale: house(430.3, 3267.5, 200, 21, 9.9, [[-10.5, -3, 4.95, 6.9], [-6.6, -4.2, 6.9, 8.6], [6, 8, 4.95, 6.3]], undefined, [431.48, 3268.28]),
  hillGable: house(478.3, 3230.6, 114, 15.8, 10, [[-7.9, -0.5, 5, 7.6]], undefined, [479.09, 3229.18]),
  kelticGarage: house(47, 1473.7, 178, 16.5, 10.1, [[-8.25, -1.5, 5.05, 8.4]], undefined, null),
  kelticPorch: house(49.8, 1452.1, 178, 15, 10.4, [[-7.5, -1, 5.2, 7.6], [-0.9, 7.5, 5.2, 7.3]], undefined, null),
  northMobile: house(1.05, 1445.94, 96, 21.4, 4.95, [[-8, -2.4, 2.475, 4.4]], undefined, null),
  southMobile: house(-1.76, 1423.3, 96, 21.6, 5.15, [[-8.6, -2, -4.42, -2.575]], undefined, null),
  fenced: house(49.5, 1411.5, 173, 14, 10, [[-7, -0.25, 5, 7.25], [-0.25, 6.7, 5, 6.7]], undefined, null),
  shortDeck: house(50.26, 1430.75, 174, 13, 10.2, [[-6.2, 0.55, 5.1, 7.6]], [-5.73, 5.1, 2.44]),
  highEntry: house(52.09, 1394.51, 172, 10.1, 10.3, [[-1.8, -0.23, 5.15, 6.55]], [4.25, 5.15, 3.46]),
  shrubLawn: house(12.04, 1394.31, 356, 11.1, 9.6, [[-1.67, -0.18, 4.8, 5.99]], [4.62, 4.8, 2.51]),
  raisedPorch: house(53.65, 1372, 177, 10.7, 10.4, [[-4.57, 0.3, 5.2, 7.6]], [-4.68, 5.2, 2.69]),
  narrowPorch: house(56, 1352.5, 177, 11.4, 10, [[-4.2, 0.07, 5, 7.6]], [-4.83, 5, 2.69]),
  stairEntry: house(14, 1348.26, 354, 12.3, 9.9, [[-0.35, 1.11, 4.95, 6.41]], [6.15, 4.14, 3.51]),
  southCorner: house(62.55, 1275, 174, 14.7, 10.5, [[-7.35, -0.62, 5.25, 7.35], [-0.54, 1.15, 5.25, 6.7]], [-7.35, 4.19, 3.1]),
  redGable: house(66.3, 1221.9, 84, 8.8, 10.4, [[-12.25, -4.4, -3.15, 3.65]], [-11.3, -3.15, 2.51], [63.5, 1220.29]),
  bend: house(4.09, 1491.25, 352, 17.2, 10.3, [[-3.6, 0, 5.15, 6.3]], [-8.6, 3.86, 2.66]),
  charcoal: house(6.18, 1467.45, 352, 13.3, 9.7, [[-1.91, 1, 4.85, 6.7]], [-6.65, 3.53, 2.64]),
  gableEnd: house(45.93, 1491.28, 176, 13.5, 10.25, [[-1.85, 1.45, 5.125, 6.9]], [3.43, 5.125, 2.66]),
  slateWing: house(26.6, 1531.7, 87, 24, 11.1, [[-12, -2.2, -18, -5.55], [-5.6, -1, 5.55, 7.3]], [8.4, 5.55, 4.54], [26.6, 1536.82]),
  musicAnnex: house(68.6, 1519.8, 90, 7.3, 6.5, [], undefined, null),
  kelticSouth: house(65.2, 1306.7, 180, 19, 10.4, [[3.6, 9.5, 5.2, 7.9], [-4.6, 2.8, 5.2, 7]], undefined, null),
  gardenHouse: house(207.9, 1595.2, 154, 12.1, 10.7, [[-2.2, 5.5, 5.35, 7.8]], [4.8, 5.35, 4.4]),
  gardenPorch: house(219.83, 1568.12, 156, 19.8, 9.4, [[-9.9, -2.7, -8.4, -4.7], [-9.9, -2.7, 4.7, 5.9], [-2.7, 6, 4.7, 6.8]], [9.9, 3.95, 2.93]),
  gardenCottage: house(246.74, 1513, 168, 9.7, 14.3, [[-4.85, 4.85, 7.15, 9]], [-3.68, 7.15, 2.66]),
  gardenGable: house(233.1, 1536.3, 154, 10.5, 12, [[-5.1, 5.1, 6, 8]], [4.5, 6, 2.48]),
  // The steep roof by the tall maples and the little red garage behind it are two different buildings.
  serviceShop: house(201.3, 1295.1, 266, 12.4, 10.1, [], undefined, null),
  dormer: house(195.6, 1351.8, 180, 8, 9.3, [[-3.7, 3.7, 4.65, 6.1]], undefined, null),
  redGarage: house(232, 1359.5, 180, 8.7, 7.9),
  trailer: house(177.32, 1386.98, 184, 21.7, 6.3, [[0, 6.2, 3.15, 5.45]]),
  corner: house(252.22, 1473.3, 78, 13.3, 8.8, [[-6.2, 2, 4.4, 5.7], [-4.9, 5.6, -10.8, -4.4]], [-5.6, 5.7, 2.39]),
  split: house(326.96, 1488.85, 81, 14.9, 10.8, [[-1.7, 0.6, 5.4, 6.7]], [6.6, 5.4, 3.48]),
  doubleGarage: house(311.95, 1504.12, 80, 10.1, 12.6),
  sage: house(349.5, 1491, 82, 13.5, 12.2, [[-1.8, 6.1, 6.1, 8]], [-5.9, 6.1, 2.82]),
  greenRoof: house(392.6, 1496.62, 79, 16.2, 10.7, [[-2.6, 0, 5.35, 6.65]], [7.4, 5.35, 3.48]),
  longHouse: house(431.71, 1492.49, 82, 21, 7.4, [[3.5, 8, 3.7, 5.6]]),
  porch: house(542.5, 1511.5, 85, 13.2, 9.4, [[-2.1, 3.6, 4.7, 6.9], [-2.1, -0.8, 6.9, 8.4]], [-4.45, 4.7, 3.4]),
  bungalow: house(593.5, 1520, 81, 14, 10, [[0.7, 7, 5, 6.2]], [6.3, 6.2, 3.4]),
  brick: house(611.96, 1521.79, 81, 15.5, 10.5, [[4, 6.4, 5.25, 7]], [-6.9, 5.25, 2.78]),
  band: house(659.24, 1528.59, 81, 14.2, 10, [[4.1, 6.4, 5, 7]], [6.8, 5, 2.79]),
  blueDoor: house(694.66, 1544, 81, 17, 7, [[-8.5, -4.4, 3.5, 6.1], [-4.4, -1.1, 3.5, 5.7]]),
} satisfies Record<string, YardBuilding>;
export type House = keyof typeof HOUSES;

// Follow the observed edge of the undergrowth. Leave breaks at the lanes and the open fields.
function brush(...edge: Point[]): Plant[] {
  const row: Plant[] = [];
  for (let i = 1; i < edge.length; i++) {
    const [x, y] = edge[i - 1], dx = edge[i][0] - x, dy = edge[i][1] - y;
    const count = Math.ceil(Math.hypot(dx, dy) / 3.5);
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count, k = x + y + j * 3.71;
      row.push(plant('bush', x + dx * t + 0.61 * Math.cos(k), y + dy * t + 0.53 * Math.sin(k), 3.05 + Math.cos(k * 1.36)));
    }
  }
  return row;
}

export const approachTrees = [
  // The light willow hangs above a very short gravel pull-in.
  plant('spruce', 14165.7, -9043.4, 9.43), plant('spruce', 14176.43, -9037.18, 11.07),
  plant('birch', 14189.22, -9054.75, 10.81), plant('bush', 14187.35, -9053.91, 3.84),
  plant('bush', 14190.67, -9055.5, 4.51), plant('bush', 14189.1, -9057.26, 3.12),
  plant('spruce', 14186.17, -9036.51, 7.88), plant('pine', 14172.3, -9042.47, 8.41),
  // The long roof behind the Gussieville turn almost disappears behind short pines.
  plant('pine', 1734.49, 6118.99, 7.44), plant('bush', 1732.61, 6123.73, 2.29),
  plant('pine', 1736.81, 6124.29, 6.95), plant('birch', 1739.33, 6122, 6.32),
  plant('spruce', 1742.96, 6124.14, 7.36), plant('bush', 1740.84, 6128, 2.41),
  plant('pine', 1745, 6128, 8.34), plant('spruce', 1748.15, 6130.36, 10.55),
  plant('bush', 1748.88, 6134.74, 3.05), plant('maple', 1752.8, 6133.3, 9.11),
  plant('birch', 1720.21, 6111.9, 8.95), plant('bush', 1724.18, 6115.73, 2.47),
  plant('spruce', 1720.4, 6104.88, 7.94), plant('pine', 1725.34, 6108.7, 7.85),
  // Fill the shorter gap on the west bank, leaving the guy pole and stop clear.
  plant('bush', 1694, 6100, 2.09), plant('spruce', 1695.8, 6097.5, 8.37),
  plant('birch', 1700, 6091.4, 8.41), plant('bush', 1702.4, 6094.7, 2.1),
  // The three spruces on the spit, a second lone tree and the tall trees on the bridge approaches.
  plant('spruce', -761.3, 4904, 6.1), plant('spruce', -756.4, 4902.1, 10.2),
  plant('spruce', -751.4, 4901.9, 9.4), plant('spruce', -486.6, 4872.8, 9.7),
  plant('spruce', -57.6, 4828.2, 13.2), plant('maple', 624.2, 4612.7, 12.2),
  plant('spruce', 668.7, 4604.1, 8.8),
  // River Denys Mountain. The short spruce by the stone row stands in front of the tower on the approach.
  plant('spruce', 13816.6, 662.4, 4.75),
  plant('bush', 13810, 675.2, 2.7), plant('pine', 13814.4, 676.8, 9.6),
  plant('spruce', 13826.6, 675.1, 8.4), plant('spruce', 13831.4, 674.1, 11.9),
  plant('birch', 13838.2, 672.9, 8.7), plant('bush', 13842.7, 667.7, 3.7),
  // The high edge of the clearing bends around the church lawn and stops short of the cemetery lane.
  ...brush([13803, 651], [13809, 640], [13815, 631], [13824, 617], [13831, 610], [13838, 595]),
  ...brush([13864, 603], [13872, 617], [13882, 625]),
  plant('birch', 13802, 647, 12.4), plant('spruce', 13805, 641, 11.3), plant('maple', 13809, 636, 14.3),
  plant('birch', 13814, 628, 10.8), plant('birch', 13819, 622, 13.6), plant('maple', 13825, 614, 13.1),
  plant('spruce', 13832, 604, 15.4), plant('spruce', 13835, 597, 12.8), plant('pine', 13869, 608, 12.7),
  plant('birch', 13875, 614, 13.5), plant('spruce', 13879, 620, 12.6),
  // Highway 19 from the brook. Low brush by the container on the west
  // and two groups of tall trees on the east frame the open fields.
  ...brush([167, 904], [166, 920], [164, 938]),
  ...brush([161, 1051], [157, 1062], [157, 1074]),
  ...brush([154, 1122], [149, 1131], [146, 1138]),
  ...brush([147, 1158], [143, 1170], [144, 1183]),
  ...brush([145, 1211], [139, 1220], [139, 1230]),
  plant('spruce', 149, 1085, 8.6), plant('birch', 145, 1127, 9.4), plant('birch', 142, 1132, 9.1),
  plant('bush', 152.4, 1101.4, 1.7), plant('bush', 152.7, 1103.5, 1.56),
  plant('bush', 152.1, 1106.1, 1.68), plant('bush', 151.5, 1108.1, 1.61),
  plant('bush', 151.2, 1110.5, 1.76), plant('bush', 150.8, 1112.6, 1.6),
  plant('spruce', 191, 912, 9.2), plant('spruce', 193, 917, 8.6), plant('spruce', 190, 921, 10.6),
  plant('poplar', 193, 928, 13.6), plant('poplar', 194, 932, 16), plant('poplar', 191, 937, 14.7),
  plant('poplar', 189, 942, 11.8), plant('spruce', 191, 953, 4.1),
  plant('poplar', 185, 1052, 14.7), plant('poplar', 182, 1056, 15.9), plant('poplar', 183, 1061, 13.6),
  plant('maple', 185, 1067, 10.6), plant('spruce', 185, 1086, 5.2),
  ...brush([183, 1070], [180, 1078]), ...brush([182, 1096], [183, 1106], [180, 1111]),
  plant('poplar', 170, 1209, 13.9), plant('poplar', 169, 1215, 12.8), plant('birch', 168, 1220, 10.9),
  ...brush([168, 1225], [165, 1235]),
  // Baxters Cove Road. A short windbreak and a driveway precede the long wooded bank.
  plant('maple', 91, -735, 9.6), plant('birch', 78, -740, 9.3), plant('maple', 68, -743, 8.4),
  plant('spruce', 2.7, -731.9, 10.5), plant('pine', -2.6, -733.3, 12.8), plant('spruce', -6.2, -733, 11.3),
  plant('spruce', -11.1, -735, 9.8), plant('birch', -16.3, -734.8, 8.2),
  ...brush([1, -735], [-9, -736], [-20, -738]),
  ...brush([-41, -741], [-64, -745], [-87, -748], [-115, -751], [-150, -758], [-185, -763], [-219, -768]),
  plant('spruce', -44, -738, 8.8), plant('pine', -83, -746, 10.3), plant('birch', -114, -750, 10.6),
  plant('spruce', -152, -753, 9.4), plant('spruce', -185, -760, 11.8), plant('birch', -196, -762, 8.6),
  // The brush gets lower near the trail. Leave the fields and the view of the water open.
  ...brush([-219, -768], [-264, -774], [-303, -782], [-338, -786], [-360, -792], [-397, -795]),
  ...brush([-403, -799], [-417, -801], [-458, -809], [-483, -812], [-513, -817]),
  plant('spruce', -270, -769, 8.1), plant('pine', -346, -783, 7.4), plant('spruce', -423, -795, 9.3),
  plant('spruce', -464, -805, 7.7), plant('birch', -478, -807, 8.9),
  ...brush([-586, -807], [-594, -786], [-611, -758]),
  ...brush([-625, -767], [-638, -754], [-649, -747]),
  // D.R.'s Lane. Birch and evergreens back the shallow ditch. Keep both openings to the loop clear.
  ...brush([676.6, 1468.4], [687.6, 1450], [700.4, 1433.7]),
  ...brush([709.1, 1421], [723.6, 1400.6]),
  plant('birch', 677, 1466, 9.8), plant('spruce', 681, 1466, 12.7), plant('birch', 683.4, 1462.5, 13.4),
  plant('pine', 688.8, 1459.2, 11.9), plant('birch', 687.4, 1454.7, 12.3), plant('spruce', 692.6, 1453.7, 14.8),
  plant('birch', 690.4, 1447.3, 11), plant('birch', 694.5, 1445, 12.6), plant('pine', 697.2, 1447.4, 15.6),
  plant('spruce', 696.1, 1440.1, 12.2), plant('birch', 700.7, 1442.8, 10.9), plant('birch', 699.7, 1436, 13),
  plant('spruce', 709.3, 1421.2, 10.6), plant('birch', 713.3, 1417.8, 13.4), plant('pine', 717.4, 1419.8, 12.5),
  plant('spruce', 715.2, 1411.9, 11.6), plant('birch', 721.1, 1415, 10.2), plant('birch', 720.4, 1406.4, 9.2),
  plant('pine', 726.6, 1406.7, 14.8), plant('birch', 723, 1402, 10.7), plant('spruce', 729.3, 1402.8, 9.7),
  // Behind the shed the trunks are visible above the cut verge.
  plant('spruce', 758, 1356, 13.8), plant('birch', 759.3, 1350.8, 11.1), plant('pine', 765.1, 1353.5, 15.3),
  plant('birch', 764.2, 1345.2, 10.9), plant('spruce', 768.6, 1338.8, 13), plant('birch', 774.1, 1341.8, 12.5),
  plant('pine', 776.1, 1335, 14.6), plant('birch', 775.9, 1329, 11.1), plant('spruce', 782.3, 1319.9, 13.8),
  // The east end of River Denys Road. There is a track in the break on the north side.
  ...brush([819, 1538], [857, 1545], [902, 1552], [951, 1557], [988, 1561]),
  ...brush([810, 1519], [856, 1526], [918, 1536], [969, 1543], [1018, 1542], [1053, 1532], [1107, 1513]),
  // Hillsdale, opposite the white steps, past the cedar garage and around both rails.
  ...brush([1120, 3334], [1137, 3350], [1161, 3385], [1190, 3433], [1228, 3495]),
  ...brush([1167, 3428], [1199, 3480], [1227, 3528]),
  ...brush([1797, 3630], [1845, 3622], [1869, 3618]),
  ...brush([1909, 3626], [1938, 3623], [1958, 3629], [1976, 3642], [1990, 3658], [2003, 3676]),
  ...brush([1908, 3609], [1940, 3605], [1965, 3612], [1988, 3629], [2005, 3648], [2019, 3669]),
  // The trees above the two forecourts end before the long grass strip.
  plant('maple', 145, 2538, 12), plant('birch', 151, 2542, 8.3), plant('bush', 153, 2536, 5),
  plant('maple', 149, 2563, 8.8), plant('spruce', 139, 2559, 10.7), plant('spruce', 151, 2568, 11),
  plant('bush', 157, 2565, 4.2), plant('maple', 161.5, 2568, 7), plant('bush', 165, 2534, 1.5),
  plant('maple', 137, 2532, 13.7), plant('maple', 158, 2529, 10), plant('maple', 162, 2519, 10.4),
  plant('pine', 211, 2686, 11.5), plant('maple', 205, 2687, 9.2), plant('spruce', 198, 2682, 11.3),
  plant('maple', 198, 2691, 11.7), plant('birch', 188, 2696, 11.2), plant('pine', 180, 2699, 12.5),
  plant('bush', 223, 2754, 3.7), plant('pine', 219, 2761, 7.5), plant('maple', 222, 2760, 9.7),
  plant('spruce', 209, 2764, 12.4), plant('pine', 201, 2769, 12.5), plant('maple', 196, 2761, 9.2),
];
export const HALL_POLE = mapPoint(306.32, 1433.13);

interface Yard {
  buildings: House[];
  planting: Plant[];
  items: Item[];
  // Mown areas and beds where the generated fences and tall grass would block the real view.
  clear: Rect[];
}

// Two rails run around the rest stop and end at the highway entrance. Leave the trail access open.
function rail(...points: Point[]): Item[] {
  return points.slice(1).map(([e, n], i) => {
    const [x, y] = points[i];
    return item('splitRail', (x + e) / 2, (y + n) / 2,
      Math.atan2(e - x, n - y) * 180 / Math.PI, Math.hypot(e - x, n - y) / 2, .08);
  });
}

const lookoffFence = (...points: Point[]) => rail(...points.map(([x,y]): Point => [1000 + x, -9000 + y]));

// Each group shares a single paint mesh. The ground for the whole group must be ready before it is drawn.
export const YARDS = {
  // Each building waits only for the terrain at its own corners.
  standDrive: {
    buildings: ['roadStand'],
    planting: [
      plant('spruce', 99.7, -423.7, 1.3), plant('maple', 80.2, -413.6, 8.4),
      ...brush([89.8, -432.2], [92.7, -431.6]),
    ],
    items: [],
    clear: [[79, -432.1, 103, -408]],
  },
  porchLawn: {
    buildings: ['porchGable'],
    planting: [
      plant('birch', 12, 384, 8.3), plant('spruce', 8.3, 357.6, 8.3),
      plant('spruce', 19, 382.9, 4.4), plant('maple', -5, 385, 10.3),
      ...brush([21, 402], [20, 413], [19, 420]),
    ],
    items: [],
    clear: [[-3, 362, 24, 397]],
  },
  westEaves: {
    buildings: ['redBay', 'boarded'],
    planting: [
      plant('birch', 40.1, 488.6, 6.2), plant('pine', 32.4, 491.1, 9.2),
      ...brush([31.6, 484.2], [37.6, 487.4], [45.5, 490.5]),
    ],
    items: [],
    clear: [[24.4, 455, 53.5, 480.7], [45, 477, 59.4, 494], [52, 494, 70.4, 521]],
  },
  bayLawn: {
    buildings: ['greenTrim'],
    planting: [
      plant('maple', 125, 737.8, 10.8), plant('birch', 130, 736.4, 12.5),
      plant('birch', 133.7, 739.3, 10.2), plant('spruce', 139, 768.4, 8.5),
      plant('maple', 128.4, 771.3, 13.7), plant('maple', 114, 767.8, 11.4),
    ],
    items: [],
    clear: [[110, 741.2, 142.5, 765.8]],
  },
  westClearing: {
    // The small red gable is well back behind the scrub, south of the wooded track.
    buildings: ['fieldShed'],
    planting: [
      ...brush([762.8, -6843.2], [761.1, -6840.7], [760.4, -6837.5], [759.8, -6834]),
      plant('spruce', 748.8, -6813.2, 9.2), plant('pine', 753.8, -6811.8, 10.7),
    ],
    items: [item('paperBirch', 765, -6825, 5, .35, .35)],
    clear: [[732, -6851, 771, -6822]],
  },
  moidartLawn: {
    buildings: ['moidartField'], items: [
      item('box', 13726.86, -8773.61, 109, .79, .4),
      item('box', 13730.67, -8775.25, 108, .75, .39),
    ],
    planting: [
      plant('birch', 13606, -8853, 7.85), plant('poplar', 13623.92, -8906, 9.11),
      plant('poplar', 13631.11, -8908, 9.93), plant('poplar', 13638.63, -8912, 9.52),
      plant('poplar', 13647.16, -8913.99, 8.77), plant('poplar', 13655.27, -8915, 9.71),
      plant('poplar', 13661, -8916, 8.81), plant('bush', 13636, -8871.25, 1.52),
      plant('bush', 13635.71, -8874, 1.6), plant('bush', 13638.26, -8880.4, 1.31),
    ],
    clear: [[13616, -8888, 13666, -8832], [13643, -8864, 13710, -8811], [13665, -8828, 13710, -8795]],
  },
  mapleRise: {
    buildings: ['upperBlue', 'upperShed'],
    items: rail([13808.04, -8811.99], [13825.7, -8817.56], [13847.26, -8826.05], [13865, -8834.1],
      [13886, -8845.5], [13903, -8856.57], [13923.47, -8870.48], [13942.73, -8884.4],
      [13961.84, -8898.24], [13981.64, -8912.45]).map(p => ({...p, kind:'pasture' as const, width:.06})),
    planting: [
      plant('spruce', 13981.66, -8666.7, 9.4), plant('spruce', 13985.73, -8669.34, 5.49),
      plant('maple', 13971, -8678, 8.37), plant('bush', 13989, -8675, 1.18),
      plant('bush', 13991, -8677, 1.41), plant('bush', 13995, -8679, 1.24),
    ],
    clear: [[13988, -8694, 14014, -8651], [13980, -8681, 13996, -8651], [13995, -8703, 14012, -8691]],
  },
  riversideBank: {
    buildings: ['bankHouse', 'bankGarage'],
    planting: [
      // The tree row below the house turns up the bank alongside the second drive.
      plant('spruce', 13373.64, -8644.8, 7.1), plant('pine', 13377.19, -8645.14, 9.8),
      plant('spruce', 13383.15, -8640.86, 8.8), plant('maple', 13388.33, -8638.88, 6.9),
      plant('birch', 13392.67, -8637.12, 9.2), plant('spruce', 13397.24, -8636.4, 5.8),
      plant('maple', 13394.31, -8655.59, 4.77), plant('birch', 13397.15, -8661.77, 4.2),
      plant('maple', 13400.18, -8666.9, 3.7), plant('maple', 13413.21, -8650.18, 5.5),
      ...brush([13369.7, -8647.4], [13378.2, -8643.4], [13387.4, -8641.5], [13396.7, -8637.6]),
    ],
    items: [item('box', 13424.09, -8687.91, 85, .92, .4)],
    clear: [[13382, -8664, 13423, -8626]],
  },
  glendaleLoop: {
    buildings: ['loopHouse'],
    planting: [
      plant('maple', 13241.2, -5761.88, 6.4), plant('pine', 13283.68, -5749.56, 8.7),
      plant('spruce', 13292.31, -5743.56, 10.8),
    ],
    items: [],
    clear: [[13231, -5773, 13275, -5736]],
  },
  glendaleParish: {
    buildings: ['glendaleChurch'],
    planting: [
      plant('spruce', 13194.4, -5788.4, 7.9), plant('pine', 13197.7, -5794.4, 8.2),
      plant('spruce', 13200.7, -5800.4, 9.1), plant('spruce', 13204.2, -5805.9, 8.6),
      plant('maple', 13235, -5798.7, 7.2),
    ],
    items: [],
    clear: [[13165, -5786, 13235, -5732], [13200, -5806, 13230, -5774]],
  },
  glendaleField: {
    buildings: ['glendaleHall'],
    planting: [
      plant('spruce', 12990.6, -5793.4, 9.2), plant('spruce', 12984.9, -5796.5, 7.4),
      plant('spruce', 12980.5, -5797, 8.9), plant('pine', 12976.2, -5799.8, 8.7),
      plant('maple', 13018, -5831.1, 6.9), plant('birch', 13053.5, -5807.1, 5.3),
      ...brush([12985, -5798.9], [12978.2, -5800], [12968.9, -5805.6], [12957.7, -5810.8]),
    ],
    items: [],
    clear: [[13002, -5820, 13057, -5765], [13047, -5790, 13160, -5720]],
  },
  cornerSpruce: {
    buildings: ['redDoor', 'boardShed'],
    planting: [
      // The row screens the house on the highway side but leaves the upper drive open.
      plant('spruce', 1110.5, -5839.6, 8.1), plant('pine', 1114.5, -5836.8, 9.3),
      plant('spruce', 1117.4, -5834.9, 10.2), plant('pine', 1121.3, -5833.8, 9.5),
      plant('pine', 1125, -5830.5, 9.7), plant('pine', 1126.3, -5826.8, 8.6),
      plant('spruce', 1129.1, -5824, 9.4), plant('birch', 1132.7, -5820.5, 8.4),
      plant('birch', 1135.8, -5816.1, 7.6), plant('spruce', 1139.8, -5812.7, 6.2),
      plant('maple', 1165.5, -5821.3, 8.1), plant('birch', 1163.5, -5833.9, 9.8),
      plant('spruce', 1170.2, -5826, 7.8),
      ...brush([1110.8, -5841.5], [1116, -5836.2], [1120.3, -5834.5], [1126.6, -5827.1]),
    ],
    items: [],
    clear: [[1111, -5847, 1159, -5824], [1136, -5827, 1164, -5819]],
  },
  intervaleSpruce: {
    buildings: ['blueHip', 'loft'], items: [],
    planting: [
      plant('spruce', 990, 5751, 9.86), plant('spruce', 1000, 5754, 8.8), plant('birch', 1002, 5756, 7.4),
      plant('spruce', 1038, 5783, 11.69), plant('spruce', 1040, 5786, 10.86), plant('pine', 1048, 5796, 9.41),
      plant('spruce', 1056.63, 5798.71, 8.32), plant('spruce', 1076.4, 5805.2, 10.53),
      plant('spruce', 1074, 5809.9, 9.23), plant('maple', 1084, 5801, 5.16),
      plant('bush', 1072, 5791, 1.49), plant('bush', 1075, 5788, 1.27),
    ],
    clear: [[1042, 5778, 1072, 5799], [1062, 5798, 1083, 5814], [1080, 5799, 1096, 5813]],
  },
  intervaleLoop: {
    buildings: ['loopBungalow'], items: [item('box', 1542.63, 6047.61, 66, .57, .34)],
    planting: [
      plant('birch', 1593.45, 6072.96, 8.4), plant('spruce', 1589, 6080, 9.3),
      plant('spruce', 1574, 6076, 7.89), plant('birch', 1571, 6073, 9.96),
      plant('pine', 1562, 6071, 8.81), plant('maple', 1589, 6090, 9.87),
      plant('bush', 1578, 6094, 1.65), plant('bush', 1581.3, 6093.7, 1.28),
    ],
    clear: [[1531, 6060, 1543, 6104], [1543, 6089, 1583, 6110], [1579, 6073, 1586, 6090]],
  },
  intervaleStone: {
    buildings: ['endWindow', 'littleStore'], items: [item('yardPole', 1795.36, 6216.54, 132, .13, .13)],
    planting: [
      plant('spruce', 1801, 6232, 8.6), plant('spruce', 1803, 6229, 9.67), plant('spruce', 1797, 6239, 6.89),
      plant('birch', 1787, 6218, 7.25), plant('maple', 1784, 6219, 5.2), plant('bush', 1791, 6220, 1.72),
    ],
    clear: [[1781, 6222, 1800, 6242], [1796, 6217, 1805, 6227]],
  },
  twoGables: {
    buildings: ['twinPeaks', 'lowerStore', 'bankStore'], items: [item('yardPole', 2305.3, 4285, 5, .13, .13)],
    planting: [
      plant('spruce', 2252, 4319, 8.3), plant('maple', 2280, 4279, 6.2), plant('spruce', 2299, 4298, 3.4),
      plant('birch', 2301, 4311, 6.34), plant('bush', 2301, 4314, 1.14), plant('maple', 2264, 4340, 9.28),
      plant('bush', 2337, 4237, 2.46), plant('pine', 2343, 4251, 8.2),
    ],
    clear: [[2254, 4284, 2283, 4321], [2271, 4286, 2306, 4335], [2288, 4310, 2300, 4347]],
  },
  brickHill: {
    buildings: ['brickBase', 'lowSteps'], items: [item('box', 2288.8, 4402.3, 162, .6, .38)],
    planting: [
      plant('birch', 2299, 4391, 9.16), plant('bush', 2297, 4395, .8), plant('bush', 2296, 4397, 1.23),
      plant('bush', 2295, 4399.4, 1.14), plant('bush', 2294, 4402, 1.02), plant('bush', 2293, 4405, 1.54),
      ...brush([2321, 4411], [2320, 4406], [2321, 4402]),
      plant('spruce', 2286.1, 4469.8, 6.95), plant('birch', 2283, 4471, 9.66),
      plant('spruce', 2288.1, 4476, 12.12), plant('spruce', 2287.2, 4482, 10.75),
      plant('maple', 2284, 4447, 5.85), plant('bush', 2280, 4451, 2.05),
      ...[4454, 4457, 4460, 4463].map(n => plant('bush', 2290.2, n, 1.45)),
      plant('poplar', 2265.78, 4495.64, 16.79), plant('maple', 2261.5, 4511.2, 4.73),
    ],
    clear: [[2299, 4390, 2335, 4419], [2285, 4398, 2323, 4415], [2273, 4446, 2292, 4466]],
  },
  chimneyLawn: {
    buildings: ['redChimney', 'longStore'], items: [item('box', 2212.68, 4599, 340, .62, .39)],
    planting: [
      plant('birch', 2214.1, 4603.3, 10.6), plant('birch', 2213, 4606.2, 9.66),
      plant('maple', 2217.1, 4601.1, 11.17), plant('birch', 2222.2, 4580, 8.6),
      plant('birch', 2223.91, 4575.4, 10.17), plant('birch', 2226, 4570, 8.73),
      plant('bush', 2228, 4597.6, 2.81), plant('spruce', 2158, 4615.84, 11.45),
    ],
    clear: [[2214, 4577, 2234, 4594], [2212, 4589, 2238, 4598], [2168, 4616, 2190, 4634]],
  },
  cedarDrive: {
    buildings: ['cedarFront', 'lawnGarage'], items: [item('yardPole', 2179.3, 4707.9, 359, .14, .14)],
    planting: [
      ...[4686, 4689, 4694, 4698].map(n => plant('spruce', 2169, n, 6.32)),
      plant('bush', 2168.6, 4700.1, 2.52), plant('bush', 2174.7, 4691, 2.6),
      plant('maple', 2169, 4705, 5.3), plant('red', 2180, 4704.2, 2.94),
      plant('spruce', 2183, 4662.6, 4.91), plant('spruce', 2183.7, 4669.4, 4.15),
      plant('spruce', 2181.9, 4673.6, 3.82),
      ...[2154, 2159, 2164, 2169, 2174, 2179].map(e => plant('spruce', e, 4650+(2180-e)*.41, 12.76)),
    ],
    clear: [[2159, 4679, 2189, 4712], [2166, 4659, 2189, 4705], [2152, 4707, 2184, 4716]],
  },
  lastHip: {
    buildings: ['hipLawn', 'lowBarn'], items: [],
    planting: [
      plant('red', 2210.36, 4853.7, 4.79), plant('bush', 2215, 4847, 1.35), plant('bush', 2216.1, 4845, 1.04),
      plant('bush', 2214.3, 4842, 1.48), plant('bush', 2214.21, 4840.53, 1.45), plant('birch', 2206, 4844, 2.91),
    ],
    clear: [[2206, 4827, 2226, 4857], [2198, 4836, 2217, 4851]],
  },
  forkLawn: {
    buildings: ['forkHome'], items: [],
    planting: [
      plant('pine', 12491.7, -6064, 10.78), plant('spruce', 12485, -6078.6, 12.48),
      plant('birch', 12476, -6038, 8.8), plant('maple', 12470, -6061.8, 6.79),
      plant('bush', 12473.45, -6037, 2.94), plant('bush', 12478, -6036, 3.4),
    ],
    clear: [[12454, -6060, 12486, -6042], [12483, -6062, 12506, -6039]],
  },
  mapleLawn: {
    buildings: ['blueMaple', 'mapleShed'], items: [],
    planting: [
      plant('maple', 12177, -5478.2, 9.15), plant('red', 12199, -5483, 6.8), plant('red', 12202, -5484, 6),
      plant('birch', 12171, -5473, 11.31), plant('spruce', 12167, -5477, 10.47),
      plant('spruce', 12163, -5470, 12.81), plant('pine', 12173.4, -5461, 9.74),
      ...[0,1,2,3,4,5].map(i => plant('bush', 12198+i*1.03, -5475-i*.78, .72 + i%2*.23)),
    ],
    clear: [[12182, -5502, 12208, -5460], [12175, -5491, 12194, -5472], [12190, -5465, 12221, -5440]],
  },
  pineDrive: {
    buildings: ['pineLawn', 'doubleRoof', 'rearStore'], items: [],
    planting: [
      plant('pine', 12130, -5435.7, 9.62), plant('pine', 12126.7, -5433.6, 11.35),
      plant('maple', 12154, -5417.4, 9.33), plant('birch', 12144.51, -5439.27, 4.09),
      plant('bush', 12142.46, -5439.86, 2.23), plant('maple', 12161.8, -5405, 7.36),
      ...[0,1,2,3,4,5,6].map(i => plant('birch', 12125-i*3.54, -5441+i*4.56, 11.23 + i*5%6*.64)),
    ],
    clear: [[12115, -5453, 12168, -5413], [12132, -5455, 12173, -5434], [12100, -5426, 12158, -5391]],
  },
  stallDrive: {
    buildings: ['twinSash', 'threeStalls', 'backShed'], items: [],
    planting: [
      plant('spruce', 12094.5, -5388.8, 10.69), plant('maple', 12056, -5354.8, 9.58),
      plant('bush', 12064, -5352.7, 1.67), plant('birch', 12063, -5350.71, 11.35),
      plant('spruce', 12054.3, -5355.87, 9.89), plant('maple', 12099.3, -5363.82, 7.8),
    ],
    clear: [[12060, -5372, 12083, -5357], [12068, -5385, 12098, -5363]],
  },
  lastGable: {
    buildings: ['redFascia'], items: [item('yardPole', 11963.2, -5245.58, 144, .13, .13)],
    planting: [
      plant('bush', 11973.66, -5245.32, 2.82), plant('bush', 11976.4, -5250.15, 1.6),
      plant('bush', 11979, -5254.4, 1.14), plant('bush', 11981.3, -5255.4, 1.46),
      plant('birch', 11967, -5245, 6.4), plant('maple', 11971, -5238, 10.81),
      plant('pine', 11989, -5260, 9.36), plant('spruce', 11986, -5264.3, 11.54),
    ],
    clear: [[11963, -5264, 11987, -5242]],
  },
  flyerMarsh: {
    buildings: ['marshShelter', 'marshKiosk'],
    items: [
      item('cairn', 533.6, 3707.1, 28, .87, .83),
      item('bench', 514.62, 3720.9, 208, 1.06, .34), item('bench', 525.7, 3743, 205, 1.06, .34),
      item('stone', 501.2, 3719.25, 113, .74, .56), item('stone', 525.48, 3712, 17, .66, .48),
      // The seats face the pond. The low reading panels follow the bank, clear of the path.
      item('bench', 516, 3747.1, 27, 1.06, .34), item('bench', 521.2, 3756.5, 27, 1.06, .34),
      item('lectern', 507.4, 3735.6, 26, .55, .29), item('lectern', 509.4, 3745.3, 22, .55, .29),
      item('lectern', 510.8, 3753.6, 7, .55, .29), item('lectern', 513, 3763.1, 12, .55, .29),
      item('trailMap', 524.65, 3764.3, 23, .64, .15),
      item('mast', 559.88, 3741.54, 18, .09, .09),
      ...rail([524.9, 3716], [532.56, 3732], [539.1, 3747.7], [545.1, 3763.1]),
    ],
    planting: [
      plant('spruce', 561.4, 3778.9, 12.2), plant('birch', 551.8, 3775.6, 11),
      plant('birch', 557.1, 3777.6, 13.5), plant('spruce', 564.6, 3780.3, 9.4),
      ...brush([498.5, 3718.7], [499.8, 3725.2], [500.4, 3732.4], [500.1, 3742.2]),
      ...brush([513, 3715.9], [519.83, 3713], [521.3, 3710.9]),
      plant('bush', 530.8, 3696, 1.17), plant('bush', 527.2, 3697, 1.4),
    ],
    clear: [[513, 3709, 553, 3764], [530, 3690, 549, 3711], [550, 3712, 564, 3751]],
  },
  lookoff: {
    buildings: ['shelter'],
    items: [
      item('picnic', 1067.2, -8357.1, 70, 1.06, .84),
      item('bench', 1063.55, -8350.3, 339, 1.06, .34), item('bench', 1059.73, -8341.7, 339, 1.06, .34),
      item('lectern', 1061.54, -8347.25, 339, .62, .33), item('lectern', 1060.93, -8345.74, 339, .82, .4),
      item('lectern', 1060.34, -8344.19, 339, .62, .33), item('trailMap', 1062, -8321.2, 65, .72, .16),
      ...lookoffFence([102.1, 650.5], [94.3, 643.1], [86.5, 638.4], [67.6, 633.6], [51.4, 675.7], [63.9, 680.85]),
      ...lookoffFence([67, 682.36], [81.58, 688.56], [96.2, 661.9]),
    ],
    planting: [
      plant('spruce', 1054.7, -8321.5, 6.8), plant('spruce', 1059.1, -8317.8, 7.2),
      plant('spruce', 1074.9, -8311.9, 6.4), plant('spruce', 1086.5, -8370.7, 6.8),
      plant('spruce', 1099.8, -8361.2, 7.3), plant('spruce', 1096.2, -8357.4, 6.3),
      plant('spruce', 1055, -8340, 3.25), plant('spruce', 1051, -8335, 3.1),
      plant('spruce', 1057, -8349, 4.4), plant('spruce', 1062, -8366.5, 3.6),
      // Below the fence the tree tops meet the water, leaving the horizon clear.
      plant('spruce', 1053, -8350, 6.8), plant('spruce', 1048, -8351.2, 7.5),
      plant('spruce', 1053.8, -8358, 6.9), plant('spruce', 1059.4, -8366, 6.3),
      plant('pine', 1082, -8371, 8.6), plant('spruce', 1076, -8372, 9.4),
      plant('spruce', 1071, -8369, 6.7), plant('spruce', 1067.2, -8371.4, 8.6),
      plant('pine', 1090.8, -8366.4, 8.8), plant('spruce', 1094.8, -8368.2, 9.7),
      ...brush([1049, -8330], [1053.6, -8342.5], [1058.1, -8356.2], [1063.5, -8367]),
      ...brush([1066, -8370], [1080, -8366], [1097, -8361]),
      ...brush([1103, -8337], [1096, -8331], [1086.9, -8316.4]),
      ...brush([1098, -8356.2], [1105, -8350], [1108, -8348.5]),
    ],
    clear: [],
  },
  shorePeaks: {
    buildings: ['blueSteps'],
    planting: [
      plant('birch', -1685.2, 6750.1, 7.5), plant('maple', -1677.1, 6757.4, 10.5),
      plant('bush', -1680.7, 6750.6, 3.16), plant('bush', -1682.7, 6754.3, 2.75),
    ],
    items: [item('box', -1688.1, 6731.78, 167, .81, .43)],
    clear: [[-1688, 6723, -1650, 6755]],
  },
  shoreGarden: {
    buildings: ['glassPorch', 'redGardenShed'],
    planting: [plant('birch', -1557.7, 6584.7, 10.8), ...brush([-1572, 6607], [-1562, 6594], [-1556, 6586])],
    items: [],
    clear: [[-1562, 6589, -1518, 6626]],
  },
  shoreReturn: {
    buildings: ['loopDormers'],
    planting: [
      plant('birch', -1456.7, 6103.6, 9.3), plant('maple', -1465, 6104.9, 6.9),
      plant('birch', -1448, 6141, 11.5), plant('birch', -1457.2, 6139.5, 10.2),
    ],
    items: [item('yardPole', -1473.2, 6095.17, 180, .14, .14)],
    clear: [[-1519, 6085, -1448, 6136]],
  },
  shoreWhite: {
    buildings: ['littlePeak'],
    planting: [
      plant('spruce', -1334.5, 5871.8, 11.8), plant('maple', -1330.1, 5852.9, 12.5),
      plant('spruce', -1326.3, 5844.1, 12.1),
    ],
    items: [],
    clear: [[-1352, 5831, -1328, 5868]],
  },
  shoreCrest: {
    buildings: ['crest'],
    planting: [
      plant('spruce', -1235.7, 5479.9, 10.3), plant('spruce', -1236.6, 5464.3, 8.5),
      plant('birch', -1239.4, 5485, 9.7), ...brush([-1242, 5483], [-1236.4, 5487.7], [-1227, 5488]),
    ],
    items: [],
    clear: [[-1239, 5446, -1188, 5484]],
  },
  shoreField: {
    buildings: ['fieldPeak'],
    planting: [],
    items: [],
    clear: [[-1214, 5218, -1175, 5268], [-1190, 5214, -1165, 5246]],
  },
  shoreBirches: {
    buildings: ['whiteBirch', 'splitWing'],
    planting: [
      plant('birch', 463.2, 4684.6, 9.8), plant('maple', 479.7, 4682.1, 11.4),
      plant('spruce', 490.6, 4687, 12.4), plant('spruce', 496.5, 4683.5, 13.51),
      plant('bush', 476.91, 4685.8, 2), plant('bush', 474.8, 4685.72, 1.83),
      plant('red', 538.1, 4659.4, 4.46), plant('red', 546.13, 4658.4, 4.08),
      plant('birch', 546.07, 4652.43, 7.03),
    ],
    items: [item('box', 454.9, 4678.04, 107, .83, .38), item('box', 547.1, 4647.7, 109, .83, .38)],
    clear: [[455, 4679, 485, 4701], [531, 4654, 565, 4680], [547, 4647, 568, 4668]],
  },
  shoreDrive: {
    buildings: ['shoreGarage', 'shoreCamper', 'shoreSteps'],
    planting: [
      plant('spruce', -1382, 5969.3, 4.42), plant('spruce', -1381.3, 5964.9, 3.95),
      plant('spruce', -1376.4, 5959.9, 2.3), plant('spruce', -1369.9, 5951, 2.67),
      plant('spruce', -1349.8, 5921.1, 3.8), plant('birch', -1346.9, 5919.6, 7.6),
      plant('birch', -1336, 5916.9, 9.1), plant('spruce', -1324.9, 5915.8, 12),
      // A band of dark spruce and birch continues behind the camper and the house.
      ...brush([-1368, 5989.1], [-1355.2, 5971.6], [-1342.9, 5962.1], [-1321.4, 5932.8]),
      plant('spruce', -1368, 5989.1, 11.2), plant('birch', -1364, 5983.7, 10.7),
      plant('spruce', -1360.5, 5978.9, 13.1), plant('pine', -1358.2, 5975.7, 12.7),
      plant('birch', -1355.2, 5971.6, 11.3), plant('spruce', -1352.3, 5967.6, 11.9),
      plant('pine', -1348.7, 5962.8, 12.3), plant('birch', -1342.9, 5962.1, 10.2),
      plant('spruce', -1339.9, 5958, 14.1), plant('birch', -1336.4, 5953.2, 9.4),
      plant('spruce', -1332.9, 5948.4, 11.3), plant('pine', -1328.8, 5942.7, 11.6),
      plant('spruce', -1325.3, 5938, 12.1), plant('birch', -1321.4, 5932.8, 11.4),
    ],
    items: [],
    clear: [[-1388, 5968, -1361, 5986], [-1380, 5948, -1352, 5970], [-1361, 5922, -1329, 5955]],
  },
  riverBend: {
    buildings: ['redPorch', 'secondLane'],
    planting: [
      plant('birch', 1029, 1558, 9.6), plant('birch', 1031.1, 1558.4, 10.6), plant('birch', 1032.6, 1558, 11.2),
      plant('birch', 1043.1, 1554.8, 11.1), plant('birch', 1044.4, 1555.1, 12.3), plant('birch', 1046.4, 1555.3, 10.5),
      plant('spruce', 1083, 1575, 14.96), plant('spruce', 1085, 1581, 13.85), plant('spruce', 1087, 1589, 15.3),
      plant('maple', 1081, 1595, 16.3), plant('spruce', 1082, 1602, 14.5), plant('spruce', 1076, 1611, 17.5),
      plant('maple', 1066, 1617, 13.6), plant('spruce', 1059, 1614, 13.9), plant('pine', 1056, 1618, 15.3),
      plant('maple', 1123, 1546, 10.8), plant('spruce', 1129, 1551, 14.1), plant('pine', 1132, 1548, 9.6),
      plant('bush', 1025, 1557, 2.9), plant('bush', 1029, 1555, 1.9), plant('bush', 1045, 1555, 1.7),
      plant('bush', 1049, 1552, 1.32), plant('bush', 1052, 1553, 0.91), plant('birch', 1078, 1554, 11.4),
      plant('maple', 1082, 1556, 14), plant('spruce', 1084, 1552, 13.5), plant('spruce', 1089, 1563, 12.6),
      plant('spruce', 1079, 1548, 8.7), plant('bush', 1074, 1545, 3.7), plant('bush', 1077, 1544, 4.5),
      plant('bush', 1081, 1544, 4.8), plant('bush', 1085, 1542, 3.6), plant('birch', 1086, 1543, 10.3),
      plant('bush', 1091, 1538, 3.84), plant('bush', 1094, 1537, 2.4), plant('spruce', 1119, 1535, 8.9),
      plant('spruce', 1124, 1533, 10.5), plant('maple', 1115, 1531, 10.7), plant('spruce', 1126, 1541, 12.7),
    ],
    items: [item('panels', 1044, 1629, 89, 7.4, 1.19), item('recycling', 1067.2, 1545.6, 111, 0.32, 0.31),
      pipe(1063.55, 1545.5, 4.4, 110), item('box', 1098, 1531.8, 110)],
    clear: [[1018, 1553, 1057, 1616], [1046, 1548, 1074, 1588], [1033, 1617, 1057, 1636],
      [1099, 1530, 1111, 1553], [1106, 1546, 1128, 1567], [1120, 1556, 1154, 1592], [1138, 1546, 1180, 1593]],
  },
  hillGarden: {
    buildings: ['highLawn'],
    items: [item('yardPole', 1687.8, 3632.4, 8, .15, .15), item('gardenPost', 1675.4, 3653.9, 98, .16, .25)],
    planting: [
      plant('bush', 1674.4, 3652.2, 2.36), plant('bush', 1673.9, 3650.4, 2.8), plant('bush', 1672.1, 3651.8, 1.11),
      plant('bush', 1675, 3646.4, 1.51), plant('bush', 1667, 3644, .92), plant('bush', 1664, 3644, .76),
      plant('bush', 1661, 3645, .86), plant('bush', 1658, 3645, 1.13), plant('birch', 1657, 3629, 4.57),
      plant('maple', 1662, 3628, 4.84), plant('bush', 1664, 3627, 1.78), plant('red', 1661.2, 3626, 2.9),
      plant('bush', 1677, 3615, 2.6), plant('bush', 1672, 3616, 2.41), plant('bush', 1663, 3614, 3.14),
      plant('birch', 1673.3, 3647.2, 3.65), plant('bush', 1675.1, 3651.5, 1.67),
      plant('maple', 1647, 3639, 12.6), plant('spruce', 1649, 3634, 10.14), plant('birch', 1647, 3625, 11.23),
      plant('maple', 1649, 3621, 12.61), plant('spruce', 1650, 3614, 12.64), plant('maple', 1654, 3605, 13.24),
      plant('spruce', 1691, 3625, 12.21), plant('maple', 1695, 3631, 13.06), plant('birch', 1694, 3645, 10.11),
      plant('maple', 1654, 3615, 8.94), plant('birch', 1691, 3634, 8.23), plant('spruce', 1693, 3640, 10.22),
    ],
    clear: [[1649, 3620, 1687, 3655], [1657, 3596, 1691, 3622]],
  },
  cedarLane: {
    buildings: ['cedarHome', 'cedarGarage'],
    planting: [
      plant('spruce', 1803, 3648.5, 12.8), plant('spruce', 1807, 3649, 10.4), plant('birch', 1810, 3651, 10.1),
      plant('bush', 1808, 3645, 3.1), plant('bush', 1811, 3645, 2.8), plant('bush', 1804, 3646, 3.6),
      plant('maple', 1825, 3648, 12), plant('maple', 1830, 3644.8, 9.7), plant('spruce', 1835, 3652, 13.1),
      plant('birch', 1837, 3643, 8.3), plant('maple', 1841, 3646, 12.8), plant('spruce', 1838, 3639, 11.6),
      plant('bush', 1858, 3638, 3.2), plant('bush', 1862, 3637, 3.78), plant('spruce', 1861, 3642, 12.5),
    ],
    items: [],
    clear: [[1814, 3639, 1823, 3662], [1820, 3650, 1852, 3674], [1841, 3635, 1856, 3654]],
  },
  hillClearing: {
    buildings: ['whiteSteps', 'oldGable'],
    planting: [
      plant('maple', 1134.5, 3394.5, 8.9), plant('birch', 1136.6, 3394.2, 7.6), plant('maple', 1126, 3408, 10.7),
      plant('spruce', 1129, 3377, 13.6), plant('spruce', 1131, 3375, 11.7), plant('maple', 1132.8, 3389.3, 10.5),
      plant('birch', 1136.8, 3388.25, 10.87), plant('bush', 1136, 3387, 2.11), plant('bush', 1133, 3375, 2.85), plant('bush', 1134, 3373, 2.5),
      plant('bush', 1132, 3393, 3.5), plant('bush', 1137, 3392, 2.7), plant('bush', 1129, 3394, 3.1),
      plant('birch', 1149, 3418, 10.4), plant('maple', 1158, 3416, 11.8), plant('spruce', 1154, 3413, 9.9),
      plant('bush', 1158, 3411, 3.46), plant('bush', 1161, 3413, 3.2), plant('bush', 1155, 3414, 2.7),
    ],
    items: [],
    clear: [[1132, 3395, 1156, 3411]],
  },
  westGables: {
    buildings: ['pairedWindows', 'screenPorch'],
    planting: [
      plant('spruce', 367, 3311.1, 10.2), plant('spruce', 373.3, 3309.2, 11.6),
      plant('spruce', 378, 3306.5, 8.2), plant('spruce', 386.4, 3304.6, 10.8),
      plant('spruce', 391.2, 3302.3, 9), plant('spruce', 397.7, 3300.7, 8.4),
      ...brush([319, 3241], [317, 3258], [322.2, 3275]),
    ],
    items: [item('yardPole', 382.9, 3239.9, 19, .14, .14), item('box', 389.1, 3254, 19, .64, .4)],
    clear: [[321, 3235, 390, 3282], [350, 3274, 386, 3307], [327, 3225, 361, 3261]],
  },
  dormerLawn: {
    buildings: ['threeDormers', 'steepGarage'],
    planting: [
      plant('maple', 388.7, 3335.1, 8.6), plant('birch', 396.7, 3332.1, 6.3),
      plant('birch', 403, 3329.8, 6.2), plant('maple', 393.8, 3358.3, 11.6),
      plant('spruce', 409, 3349.8, 12.3), plant('spruce', 388.7, 3312.2, 5.4),
    ],
    items: [item('yardPole', 402.8, 3311.5, 19, .14, .14)],
    clear: [[353, 3316, 381, 3359], [377, 3315, 411, 3355]],
  },
  westDrive: {
    buildings: ['lowDormer', 'sideGarage', 'pondShed'],
    planting: [
      plant('birch', 443.6, 3426.4, 13.1), plant('spruce', 438.2, 3429.4, 12.4),
      plant('maple', 420.3, 3440.1, 12.9), plant('birch', 417.1, 3445.7, 12.1),
      plant('spruce', 419.6, 3451, 15.6), plant('maple', 422, 3456.4, 14.1),
      plant('spruce', 424.5, 3463.4, 10.1), plant('spruce', 428, 3461.6, 12.8),
      plant('birch', 430.4, 3483.6, 10.7), plant('maple', 434.8, 3488.9, 13.1),
      plant('birch', 439.6, 3491, 15.1), plant('spruce', 446, 3491.2, 12.4),
      plant('birch', 427, 3432, 12), plant('spruce', 430.4, 3431, 9.5), plant('spruce', 436, 3424.4, 11.7),
      plant('spruce', 454, 3489.2, 14.1), plant('spruce', 460.4, 3486.9, 13.2), plant('birch', 450, 3490, 11.5),
      ...brush([440, 3424.8], [429, 3429.1], [415, 3434]),
      // Opening at the driveway. The red roof shows through young birch
      // on the south side and a dark row of fir on the north side.
      plant('birch', 492.76, 3558, 8.02), plant('spruce', 490.6, 3555.1, 7.91),
      plant('pine', 488.86, 3558.2, 9.3), plant('spruce', 491.21, 3552.47, 9.58),
      plant('birch', 489.63, 3545.27, 11.04), plant('birch', 483.8, 3543.1, 9.94),
      plant('spruce', 488.62, 3539.4, 8.67), plant('birch', 482.41, 3536, 10.64),
      plant('pine', 489, 3590.73, 8.49), plant('spruce', 493, 3589.17, 9.71),
      plant('birch', 469.7, 3580, 11.82), plant('spruce', 462.59, 3582, 9.33),
      plant('spruce', 455.88, 3579.06, 9.21), plant('spruce', 452.64, 3582.32, 9.77),
      plant('spruce', 448.4, 3586.05, 12.68), plant('spruce', 446, 3580.81, 8.66),
      plant('birch', 442.54, 3584.33, 10.15), plant('spruce', 441.32, 3580.32, 9.64),
      plant('birch', 432.74, 3552, 11.61), plant('birch', 428.57, 3553.47, 11.23),
      plant('spruce', 430.1, 3547.2, 8.19), plant('spruce', 435.1, 3543.4, 8.45),
      ...brush([489.5, 3539.4], [492.5, 3548], [493.4, 3554.25], [493.8, 3559.91]),
      ...brush([436, 3495.1], [448, 3493.3], [464, 3485]),
    ],
    // Keep the red metal roof and service drop of the original house.
    items: [
      item('yardPole', 450.7, 3438.77, 19, .14, .14), item('box', 464.1, 3471, 19, .75, .42),
      item('gardenNet', 423.17, 3576.1, 114, 3.08, .08), item('screen', 442.92, 3553.25, 20, 8.7, .12),
    ],
    clear: [
      [419, 3440, 452, 3475], [435, 3465, 462, 3481], [414, 3566, 468, 3577],
      [413, 3560, 453, 3569], [431, 3553, 463, 3569], [440, 3544, 477, 3561],
      [453, 3529, 480, 3548], [474, 3542, 486, 3569], [482, 3564, 501, 3573],
    ],
  },
  hillsdaleJunction: {
    buildings: ['hillsdale', 'hillGable', 'hillShed'],
    planting: [
      plant('birch', 439, 3250, 11.2), plant('maple', 444.2, 3243, 11.9), plant('spruce', 449.5, 3242.4, 13.5),
      plant('birch', 450, 3237, 10.7), plant('maple', 456, 3234, 10.6), plant('spruce', 453, 3250, 13),
      plant('maple', 449, 3262, 12), plant('bush', 423, 3254.1, 1.7), plant('bush', 421, 3263, 1.2),
      plant('bush', 410, 3233.8, 3.3), plant('bush', 414, 3232, 3.8), plant('maple', 419, 3228.7, 7.7),
      plant('bush', 423, 3226, 4.3), plant('maple', 428, 3225, 7.4), plant('bush', 432, 3224.4, 4),
      plant('birch', 436, 3222, 8.8), plant('bush', 442, 3220.6, 3.6), plant('bush', 405, 3235.4, 2.3),
      plant('spruce', 432.7, 3301, 9.3), plant('spruce', 436.1, 3306.3, 12.7), plant('spruce', 429.4, 3305, 10.4),
      plant('maple', 448, 3257, 9.2), plant('maple', 480, 3219, 5.2), plant('maple', 493, 3215, 7.6),
    ],
    items: [],
    clear: [[404, 3247, 435, 3283], [415, 3237, 438, 3253], [418, 3271, 446, 3292], [463, 3221, 498, 3241]],
  },
  kelticBend: {
    buildings: ['bend', 'charcoal', 'gableEnd', 'slateWing', 'musicAnnex', 'kelticGarage', 'kelticPorch'],
    planting: [
      plant('maple', 16.7, 1492.3, 8.4), plant('maple', 13.3, 1499.6, 8.3), plant('maple', 8, 1502, 7.1),
      plant('red', 14.1, 1476, 6.4), plant('spruce', 10, 1478, 6.1), plant('spruce', 14.4, 1473, 5.7),
      plant('maple', 44, 1517, 6.2), plant('bush', 34, 1496, 1.21), plant('bush', 59.7, 1493, 2.8),
      plant('bush', 60, 1498, 3.41), plant('bush', 68, 1489, 3.2), plant('spruce', 74, 1486, 6.8),
    ],
    items: [item('hedge', 17.8, 1485.6, 354, 7.8, 0.75), item('skip', 72.6, 1512.3, 89, 1.22, 0.74),
      item('hydrant', 44.8, 1500, 0, 0.2, 0.2), item('box', 11.2, 1499.4, 0)],
    clear: [[-6, 1463, 21, 1502], [28, 1465, 56, 1502], [12, 1510, 55, 1543], [50, 1509, 91, 1527]],
  },
  kelticSouthLawns: {
    buildings: ['kelticSouth', 'northMobile', 'southMobile', 'fenced', 'southCorner', 'redGable',
      'shortDeck', 'highEntry', 'shrubLawn', 'raisedPorch', 'narrowPorch', 'stairEntry'],
    planting: [
      plant('spruce', -15, 1456, 11.9), plant('maple', -11, 1453, 8.4), plant('birch', -16, 1447, 11.2),
      plant('spruce', -16, 1439, 9.6), plant('maple', -21, 1434, 10.5), plant('spruce', -15, 1429, 12.6),
      plant('pine', -18.5, 1422, 8.8), plant('spruce', -16.5, 1419, 7.3), plant('maple', 8.7, 1452, 6.3),
      plant('spruce', 41, 1446, 6.4), plant('bush', 39, 1450, 1.65), plant('bush', 36, 1424, 1.95),
      plant('bush', 21.4, 1391.2, 1.29), plant('bush', 20.3, 1394.5, 1.53), plant('bush', 22.4, 1396.7, 1.37),
      plant('bush', 22, 1361, 3.2), plant('bush', 23, 1365, 3.1), plant('bush', 17.6, 1366, 3.5),
      plant('spruce', 17.3, 1373, 8.6), plant('bush', 21.7, 1370, 3.91), plant('maple', 11.6, 1378.5, 8.3),
      plant('bush', 20.8, 1337, 2.8), plant('bush', 16, 1339, 2.8), plant('bush', 12.5, 1338, 2.4),
      plant('bush', 9.6, 1338, 2.2), plant('bush', 7, 1338, 2.1),
      plant('bush', 42, 1303, 2), plant('maple', 47, 1310, 3.6), plant('bush', 48, 1314, 1.6),
      plant('bush', 38.7, 1347, 1.6), plant('bush', 43.4, 1347, 1.4), plant('bush', 48.3, 1347, 1.8),
      plant('bush', 35.6, 1367, 1.8), plant('bush', 43.1, 1375, 1.9), plant('red', 23.5, 1343, 5.1),
      plant('spruce', 16, 1364, 9.2), plant('spruce', 21, 1372, 7.4), plant('maple', 15, 1380, 7.6),
      plant('bush', 19, 1393, 2.1), plant('spruce', 22, 1399, 4.5),
      // The south bend has low wet ground with a dense line of spruce behind it.
      plant('spruce', 30, 1269, 9.61), plant('maple', 26, 1279.5, 9), plant('birch', 27.4, 1266.5, 8.2),
      plant('spruce', 31.2, 1270.9, 7.4), plant('pine', 25.5, 1269.8, 7.9),
      ...brush([19, 1269], [30, 1266], [37, 1259], [42, 1255]),
      ...brush([47.5, 1240], [51.3, 1243], [61, 1246]),
      ...brush([81, 1246], [92, 1249], [111, 1252], [133, 1256]),
      plant('bush', 33, 1267, 3.7), plant('bush', 38, 1260, 2.9), plant('bush', 42, 1253, 2.15),
      plant('bush', 53, 1246, 3.3), plant('birch', 50, 1242, 6.2), plant('bush', 56.8, 1245, 2.55),
      plant('bush', 66, 1245, 2.42), plant('bush', 76, 1244, 2.7), plant('bush', 89, 1245, 3.2),
      plant('bush', 94, 1249, 2.9), plant('bush', 100, 1248, 2.76), plant('bush', 112, 1250, 2.2),
      plant('spruce', 82, 1273, 12.7), plant('spruce', 87, 1276, 10.6), plant('spruce', 91, 1272, 13.3),
      plant('spruce', 96, 1269, 8.8), plant('maple', 101, 1278, 9.6), plant('spruce', 105, 1272, 12.7),
      plant('spruce', 115, 1277, 11.3), plant('spruce', 120, 1275, 10.2), plant('birch', 129, 1270, 8.9),
      plant('bush', 83, 1264, 3.8), plant('bush', 87, 1262, 2.5), plant('bush', 91, 1264, 3.63),
      plant('bush', 94.5, 1265, 3.8), plant('bush', 98, 1263, 3.2), plant('bush', 101, 1266, 4.3),
      plant('bush', 104, 1264, 3.02), plant('bush', 109, 1267, 2.7), plant('bush', 123, 1270, 3.74),
      plant('bush', 128, 1271, 4.2), plant('bush', 134, 1270, 3.83),
    ],
    items: [item('fence', 36.6, 1404.7, 173, 4.4, 0.09), item('box', 20, 1420.5, 2), item('box', 42, 1339, 0), item('box', 70, 1261, 91), pipe(35, 1391, 3.5, 176)],
    clear: [[-13, 1414, 24, 1457], [32, 1375, 59, 1442], [8, 1388, 25, 1459], [35, 1320, 57, 1373], [41, 1267, 73, 1317], [5, 1307, 30, 1358]],
  },
  gardenLawns: {
    buildings: ['gardenHouse', 'gardenPorch', 'gardenGable', 'gardenCottage'],
    planting: [
      plant('bush', 128, 1575, 2.2), plant('bush', 124, 1574, 2.4), plant('bush', 147, 1569, 1.86),
      plant('maple', 170, 1585, 5.9), plant('red', 157, 1576, 3.7), plant('spruce', 152, 1570, 3.2),
      plant('red', 185, 1552, 3.2), plant('maple', 192, 1596, 8.5), plant('maple', 204, 1603, 7.6),
      plant('bush', 142, 1604, 2.6), plant('bush', 147, 1604, 3.5), plant('bush', 152, 1605, 2.7),
      plant('bush', 157, 1605, 2.45), plant('maple', 166, 1604, 6.52), plant('maple', 219, 1550, 8.6),
      // Lauchlin Drive. Brush in the north bend, a break at the garden
      // entrances and a low bank opposite the two white gables.
      ...brush([160.4, 1602.1], [167.6, 1601.9], [174.4, 1602]),
      plant('birch', 170.3, 1603.3, 6.8), plant('bush', 183.2, 1602.3, 3.7),
      plant('bush', 187.2, 1594.6, 2.85), plant('bush', 188.5, 1596, 2.2),
      ...brush([194.6, 1551.1], [197.2, 1544.6], [199.3, 1540.2]),
      ...brush([201, 1536.6], [207.8, 1525.3]), plant('birch', 199.8, 1537.1, 5.1),
      plant('bush', 223, 1523.4, 3.2), plant('birch', 226.9, 1521.9, 8.8),
      plant('bush', 231.5, 1495.8, 2.6), plant('maple', 237.8, 1482.6, 7.4),
      plant('spruce', 230, 1526, 12), plant('spruce', 235, 1525, 11.7), plant('birch', 233, 1522, 7),
      plant('bush', 206.4, 1574.5, 1.21), plant('bush', 211, 1577, 1.5), plant('bush', 210, 1569, 1.42),
      plant('bush', 214.9, 1559.1, 1.3), plant('maple', 219, 1555, 7.4), plant('spruce', 225, 1552, 6.1),
      plant('birch', 231.5, 1521.4, 8.9), plant('spruce', 244, 1525.5, 12.9), plant('spruce', 251, 1527, 13.8),
      plant('bush', 234, 1496, 1.99), plant('bush', 236, 1496, 2.4), plant('spruce', 244, 1499, 12.8),
      plant('maple', 252, 1497, 8.7), plant('spruce', 257, 1493, 9.9), plant('spruce', 266, 1500, 11.1),
      plant('spruce', 258, 1525, 12.2), plant('spruce', 259, 1521, 13.4), plant('maple', 263, 1518, 10.6),
      plant('maple', 266, 1507, 9.5), plant('birch', 273, 1513, 8.8), plant('bush', 257, 1500, 3.4),
      plant('bush', 248, 1499, 2.6), plant('spruce', 252, 1500.5, 10.2), plant('spruce', 238, 1497, 9.9),
      plant('bush', 211, 1564, 1.46), plant('bush', 211, 1566, 1.32), plant('bush', 209, 1573, 1.63),
      plant('spruce', 235, 1491.4, 10.7), plant('maple', 239, 1463, 8.3), plant('maple', 239, 1454, 6.2),
    ],
    items: [item('hedge', 195.5, 1587.2, 157, 6.55, 1), item('hedge', 204.4, 1583.2, 70, 6.45, .84),
      item('hydrant', 177, 1585, 0, 0.2, 0.2)],
    clear: [[181, 1587, 216, 1602], [206, 1551, 224, 1580], [217, 1524, 238, 1547], [224, 1498, 253, 1524]],
  },
  highwayLawns: {
    buildings: ['dormer', 'redGarage', 'serviceShop', 'trailer'],
    planting: [
      plant('spruce', 104, 1398, 12.8), plant('spruce', 108, 1394, 11.7), plant('spruce', 114, 1395, 7.8),
      plant('maple', 126, 1413, 8), plant('pine', 121, 1408, 8.6), plant('maple', 118, 1328, 8.7),
      plant('bush', 128, 1375, 1.8), plant('bush', 122, 1375, 1.51), plant('bush', 116, 1375, 1.47),
      plant('bush', 109, 1375, 1.3), plant('bush', 106, 1376, 1.2), plant('bush', 131, 1325, 1.5),
      plant('maple', 194, 1342, 17), plant('maple', 199, 1339, 18), plant('maple', 194, 1336, 14),
      plant('maple', 158, 1379, 4.6), plant('bush', 176, 1373, 2.8), plant('spruce', 183, 1371, 6.2),
      plant('spruce', 169, 1401, 8.3), plant('pine', 194.5, 1387, 8.5), plant('red', 217.5, 1399, 10),
      plant('bush', 187, 1372, 3.1), plant('bush', 192, 1372, 2.5), plant('bush', 198, 1372, 3.1),
    ],
    items: [item('hedge', 116.9, 1360.4, 88, 14.8, 0.68), item('hydrant', 162, 1406, 0, 0.2, 0.2), item('box', 179, 1407), pipe(150, 1366, 3.5, 176)],
    clear: [[93, 1317, 138, 1406], [151, 1297, 192, 1321], [148, 1337, 202, 1376], [144, 1372, 193, 1408], [168, 1398, 184, 1411]],
  },
  lauchlinLawns: {
    buildings: ['corner'],
    planting: [
      plant('red', 253.8, 1443.1, 5.8), plant('maple', 263.2, 1445.5, 5.2),
      plant('birch', 254, 1462.6, 10), plant('bush', 260, 1451, 1.6), plant('red', 270.4, 1453.6, 7),
      plant('maple', 278, 1454, 9), plant('spruce', 280, 1474, 12), plant('spruce', 275, 1476, 9.8),
      plant('maple', 214, 1408, 9.5), plant('birch', 231, 1414, 7.8), plant('bush', 217, 1417, 2.1),
    ],
    items: [item('paperBirch', 244, 1441.5, 81, 0.3, 0.3), item('box', 248, 1421), pipe(279, 1443, 4.15), item('hydrant', 264, 1426, 0, 0.2, 0.2)],
    clear: [[235, 1434, 285, 1478], [198, 1399, 265, 1426], [181, 1425, 226, 1476]],
  },
  hallLawns: {
    buildings: ['split', 'doubleGarage', 'sage'],
    planting: [
      plant('pine', 288, 1453, 9), plant('birch', 294, 1468, 10), plant('maple', 284, 1472, 12),
      plant('spruce', 304, 1474, 10.6), plant('spruce', 307, 1465, 9), plant('birch', 297, 1464, 8.5),
      plant('maple', 294, 1451, 4.4), plant('maple', 301, 1454, 4.1), plant('maple', 307, 1455, 3.8),
      plant('pine', 316, 1458, 10), plant('spruce', 312, 1462, 8.4), plant('spruce', 315, 1466, 9.5),
      plant('bush', 313, 1457, 2.6), plant('bush', 310, 1461, 2), plant('bush', 319, 1459, 2),
      plant('pine', 311, 1459, 7.4), plant('bush', 314, 1455, 3.1), plant('bush', 317, 1457, 3.4),
      plant('maple', 299, 1471, 9), plant('birch', 280, 1467, 8.1),
      plant('bush', 334, 1480, 1.55), plant('bush', 345, 1480, 1.4), plant('red', 352, 1479, 3.8),
    ],
    items: [item('post', 324.3, 1454.4, 0, 0.18, 0.18), item('box', 370.5, 1460), pipe(330, 1452, 4.65)],
    clear: [[283, 1447, 321, 1485], [317, 1451, 375, 1489], [318, 1469, 326, 1493]],
  },
  orchard: {
    buildings: ['greenRoof', 'longHouse'],
    planting: [
      plant('pine', 380, 1478, 7.2), plant('pine', 383, 1486, 7.6), plant('maple', 388, 1467.6, 6.8),
      plant('maple', 396, 1470.5, 5.8), plant('maple', 389, 1479, 4.2), plant('maple', 430, 1474, 9.4),
      plant('bush', 445, 1478, 3), plant('bush', 447, 1482, 3.6), plant('bush', 449, 1489, 3.2),
      plant('bush', 401, 1470, 1.4),
    ],
    items: [pipe(405, 1465, 4.1), item('box', 424, 1470), item('hydrant', 428, 1456, 0, 0.2, 0.2)],
    clear: [[373, 1462, 404, 1497], [400, 1466, 445, 1492], [445, 1471, 469, 1493], [377, 1429, 444, 1458]],
  },
  poplars: {
    buildings: ['porch'],
    planting: [
      plant('spruce', 537, 1466, 12.4), plant('spruce', 541, 1463, 11.5),
      plant('red', 479, 1496, 10.2), plant('red', 487, 1482, 3.9), plant('bush', 486, 1492, 3.7),
      plant('bush', 502, 1501, 4.3), plant('bush', 508, 1500, 4.9), plant('bush', 514, 1500, 4.6),
      plant('spruce', 504, 1500, 5), plant('spruce', 507, 1498, 5.9), plant('spruce', 511, 1499, 6.1),
      plant('spruce', 514, 1497, 4.4), plant('birch', 494, 1507, 12.1), plant('maple', 494, 1516, 9.5),
      plant('poplar', 506, 1486, 13.4), plant('poplar', 511, 1485, 14.1), plant('poplar', 514, 1488, 12.3),
      plant('poplar', 515, 1493, 10.9), plant('poplar', 516, 1498, 12), plant('birch', 502, 1499, 11),
      plant('bush', 534, 1490, 1.65), plant('birch', 553, 1496, 8), plant('maple', 556, 1506, 10.9),
      plant('birch', 570, 1502, 10.4), plant('maple', 574, 1506, 12), plant('pine', 559, 1509, 9),
    ],
    items: [item('cabinet', 503.2, 1482.6, 81, 0.74, 0.51), pipe(522, 1484, 4.4)],
    clear: [[468, 1474, 501, 1502], [496, 1480, 531, 1506], [526, 1484, 578, 1515], [513, 1441, 540, 1471]],
  },
  birches: {
    buildings: ['bungalow', 'brick'],
    planting: [
      plant('bush', 605, 1511, 2.2), plant('bush', 612, 1511, 2.3),
      plant('bush', 588, 1551, 3.4), plant('spruce', 576, 1527, 10.1), plant('birch', 578, 1517, 10.4),
      plant('maple', 614, 1504.5, 8), plant('maple', 619.7, 1506, 9.4), plant('birch', 631, 1511, 8.8),
      plant('maple', 637.6, 1510, 11), plant('birch', 644.6, 1512.2, 7.8), plant('bush', 630, 1507, 1.4),
    ],
    items: [item('paperBirch', 596.7, 1501.5, 79, 0.3, 0.3), item('box', 584, 1500), item('box', 629.6, 1506), pipe(626, 1503, 4.8)],
    clear: [[578, 1495, 614, 1525], [610, 1501, 646, 1526], [579, 1519, 587, 1542]],
  },
  eastLawns: {
    buildings: ['band', 'blueDoor', 'laneMobile', 'birchMobile'],
    planting: [
      // The far side of River Denys Road. Two gravel entrances break the low screen under the wires.
      ...brush([686.5, 1495.4], [697, 1497.4], [723, 1502.3]),
      ...brush([737, 1504.7], [756, 1508.7]), ...brush([771.5, 1511.1], [804, 1516.7]),
      plant('spruce', 691, 1493.6, 8.3), plant('spruce', 698.3, 1492.9, 10.4), plant('maple', 703, 1496.4, 6.1),
      plant('birch', 715.8, 1498.1, 8.2), plant('maple', 742.3, 1502.2, 6.3), plant('pine', 778.5, 1506.7, 7.2),
      // A break in the birches for a curved gravel drive. Two short trees stand on the lawn.
      ...brush([712, 1524], [729, 1527], [742, 1531]),
      ...brush([736, 1559], [754, 1563], [768, 1560], [774, 1546], [777, 1539]),
      plant('spruce', 741, 1559, 12.1), plant('birch', 747, 1561, 12.5), plant('pine', 756, 1564, 13.3),
      plant('spruce', 764, 1558, 11.1), plant('spruce', 768, 1551, 12.8), plant('birch', 772, 1541, 9.9),
      ...brush([772, 1532], [792, 1535], [810, 1537]),
      plant('birch', 720, 1534, 12), plant('birch', 726, 1531, 10), plant('spruce', 729, 1535, 10.4),
      plant('birch', 735, 1532, 9.8), plant('maple', 744.6, 1533, 4.3), plant('bush', 747, 1531, 3),
      plant('birch', 749.7, 1527.3, 3.7), plant('pine', 770.6, 1546, 9.1), plant('maple', 776, 1531, 9.6),
      plant('birch', 783, 1536, 11.2), plant('spruce', 799, 1539, 13.8), plant('birch', 805, 1534, 12.2),
      plant('maple', 653, 1521, 8.3), plant('maple', 643, 1516, 9.4), plant('birch', 645, 1518, 10.1),
      plant('pine', 678, 1521, 8.5), plant('spruce', 680, 1536, 10.2), plant('spruce', 673, 1537, 12),
      plant('bush', 677, 1517, 3.9), plant('maple', 714, 1518, 7.5),
      plant('birch', 649, 1518, 8.3), plant('red', 664, 1516.5, 7.4), plant('bush', 660, 1515, 2.2),
      plant('bush', 665, 1514, 2.7), plant('maple', 676.5, 1515, 9.5), plant('birch', 681, 1525, 11),
      plant('spruce', 680, 1532, 9.6), plant('maple', 703, 1520, 10), plant('birch', 710, 1524, 11.1),
      plant('spruce', 713, 1531, 12), plant('maple', 717, 1527, 11.7), plant('bush', 708, 1516, 1.79),
    ],
    items: [
      item('cabinet', 765.1, 1528.3, 80, .48, .34), item('dish', 767.2, 1530.8, 64, .1, .1),
      item('box', 692, 1516), pipe(689, 1514, 4.65), pipe(670, 1511, 4.65),
      // The two courts share one enclosure, with the lamps outside the long sides.
      item('boards', 641.28, 1430.43, 80, 16.7, 0.1), item('boards', 660.95, 1415.06, 170, 18.55, 0.1),
      item('boards', 647.72, 1393.89, 260, 16.7, 0.1), item('boards', 628.05, 1409.26, 350, 18.55, 0.1),
      item('floodlight', 628.1, 1401.6, 170, 0.15, 0.15), item('floodlight', 625.5, 1416.4, 170, 0.15, 0.15),
      item('floodlight', 663.5, 1407.9, 350, 0.15, 0.15), item('floodlight', 660.9, 1422.7, 350, 0.15, 0.15),
    ],
    // Three low returns stand in the open strip along the field, beside the poles.
    clear: [[647, 1506, 679, 1532], [678, 1512, 710, 1544], [742, 1523, 768, 1558],
      [688, 1434, 690, 1436], [727, 1379, 729, 1381], [766, 1324, 768, 1326]],
  },
} satisfies Record<string, Yard>;
export type YardName = keyof typeof YARDS;
export const outerYards = ['riverBend', 'hillClearing', 'cedarLane', 'hillGarden'] as const satisfies readonly YardName[];
export const yardNames = Object.keys(YARDS) as YardName[];
export const yardBuildings = Object.values(HOUSES) as YardBuilding[];

// A sequence of cross-sections, with the half-width at each bend. The first section meets the shoulder.
function drive(surface: 1 | 2, ...path: [number, number, number][]): LotPaint {
  const left: Point[] = [], right: Point[] = [];
  path.forEach(([e, n, half], i) => {
    const [x0, y0] = path[Math.max(0, i - 1)], [x1, y1] = path[Math.min(path.length - 1, i + 1)];
    const scale = half / Math.hypot(x1 - x0, y1 - y0);
    const de = (y1 - y0) * scale, dn = (x0 - x1) * scale;
    left.push(mapPoint(e - de, n - dn));
    right.push(mapPoint(e + de, n + dn));
  });
  return { surface, ring: [...left, ...right.reverse()] };
}

export const yardDrives = [
  // The field drive comes round the red roof below Cameron's Pond.
  drive(2, [504, 3567.2, 3.34], [500.1, 3568.6, 2.61], [489.1, 3566.1, 2.11], [481.2, 3558.4, 2.19], [476, 3548.4, 4.2]),
  drive(2, [478.25, 3549.45, 5.35], [469, 3546.64, 5.81], [461.56, 3544.19, 5.12]),
  // Rear Intervale. Leave the two mapped tracks to the roads layer.
  drive(1, [1039.91, 5796.17, 3.4], [1046.67, 5787.01, 2.24], [1058.46, 5773.5, 3.72], [1063.84, 5769.41, 3.96]),
  drive(2, [1060.89, 5813.99, 2.58], [1066.58, 5805.56, 1.81], [1071.7, 5794.83, 1.79]),
  drive(2, [1241.14, 5912.48, 2.48], [1237.92, 5919.23, 1.44], [1237.86, 5926.78, 1.34]),
  drive(2, [1537.31, 6044.26, 3.02], [1536.98, 6047.4, 2.43], [1538.79, 6055.86, 2.19], [1538.64, 6074.54, 2.16],
    [1541.24, 6082.34, 2.52], [1546.63, 6087.53, 2.47], [1560.17, 6090.97, 3.71],
    [1572.9, 6091.32, 2.39], [1580.34, 6087.78, 2.25], [1585.64, 6079.27, 2.32], [1588.65, 6066.77, 3.06]),
  drive(2, [1562.25, 6089.41, 3.82], [1562, 6105, 3.29]),
  drive(2, [1687.91, 6110.81, 2.36], [1685.87, 6116.55, 1.36], [1681.14, 6124.15, 1.13]),
  drive(2, [1725.37, 6123.67, 3.49], [1731.24, 6116.42, 2.11], [1746.99, 6101.22, 2.33]),
  drive(2, [1805.54, 6217.72, 6.42], [1799.69, 6222.79, 5.37], [1794.61, 6227.15, 6.28], [1783.62, 6229.56, 4.07]),
  // Gussieville Road. Both arms of the lower gravel loop and the two separate drives above it.
  drive(2, [2306.52, 4275.68, 3.56], [2295, 4286.5, 2.39], [2286.5, 4297.48, 3.11],
    [2283, 4312.54, 4.63], [2284.53, 4324.14, 4.39], [2293.2, 4344.18, 3.43]),
  drive(2, [2286.9, 4407.36, 3.72], [2298, 4412.46, 2.31], [2315, 4417.84, 2.96], [2323, 4419.14, 2.91]),
  drive(2, [2275.81, 4435.3, 3.9], [2286.66, 4438.1, 2.61], [2299, 4442.32, 4.81], [2304.74, 4442.3, 3.91]),
  drive(2, [2251.28, 4496.83, 3.27], [2263.47, 4501.22, 2.36], [2280, 4505.67, 3.1], [2299.84, 4512.7, 4.25]),
  drive(1, [2214.77, 4594.45, 3.25], [2222, 4591.73, 2.35], [2228.67, 4587.18, 2.69], [2233.5, 4581.8, 3.12]),
  drive(1, [2187.7, 4711.71, 3.28], [2177.65, 4711.4, 2.58], [2161.89, 4711.58, 4.13], [2153, 4711.53, 5.71]),
  drive(1, [2162, 4710.88, 4.96], [2161.6, 4719.1, 4.98]),
  drive(2, [2196.49, 4838.86, 3.58], [2206.68, 4836.59, 2.47], [2220.64, 4829.02, 2.93], [2225, 4826.56, 3.89]),
  // The first driveway faces MacEachern Road. The others open on Glendale Mountain Road.
  drive(2, [12461.94, -6040.06, 5.04], [12464.1, -6047, 5.66], [12465, -6055, 5.44]),
  drive(2, [12176.26, -5495.76, 3.15], [12183.8, -5488.18, 1.84], [12194, -5467, 1.86],
    [12201.5, -5456.4, 2.31], [12213.4, -5448.9, 3.91]),
  drive(2, [12133.67, -5454.42, 3.82], [12140.12, -5448.7, 2.55], [12159, -5439.39, 3.21], [12168.8, -5431.4, 4.42]),
  drive(2, [12162, -5436.87, 3.54], [12155.51, -5429.33, 3.33]),
  drive(2, [12062.88, -5373.23, 3.5], [12068.86, -5369.2, 4.05], [12077.71, -5369.42, 3.44]),
  drive(2, [12066.9, -5372.23, 1.5], [12065.8, -5360.32, 1.33]),
  drive(2, [12076.02, -5383.1, 2], [12084.13, -5385.63, 2.37], [12095.7, -5376.72, 2.71]),
  drive(2, [11960.81, -5253.80, 4.7], [11967.35, -5249.42, 3.37], [11974.66, -5247.45, 2.11]),
  // The gravel drive curves along the east edge of the lawn.
  drive(2, [1682.4, 3655.6, 3.48], [1681.5, 3650.6, 2.03], [1680.3, 3635.2, 1.66],
    [1680.7, 3622, 1.65], [1682, 3614, 2.14], [1684.6, 3605, 4.2], [1685.6, 3597.96, 4.76]),
  // Entrances on the west side of Highway 19. The broad gravel area ends before the long grey gable.
  drive(2, [103.1, -435, 4.37], [97.3, -435.4, 3.18], [81.2, -436.7, 3.45], [72, -436.8, 4.9]),
  drive(2, [21.7, 353.6, 3.1], [15.1, 357.1, 2.25], [11.97, 364.1, 3.32]),
  drive(2, [31.2, 387.8, 3.35], [25, 389.7, 1.83], [4, 395.02, 1.84]),
  drive(2, [50.6, 457.6, 4.75], [45.6, 460, 5.9], [40, 462.2, 6.05]),
  drive(2, [44.81, 463.14, 5.48], [48.61, 475, 6.7], [55, 490.8, 3.95]),
  drive(2, [139.5, 740.15, 3], [133, 741.8, 1.92], [118.45, 745.54, 1.84]),
  // Short field entrances off Riverside and the uphill farm drive.
  drive(2, [13425.04, -8700.46, 3.73], [13423.33, -8706.78, 2.55], [13418.32, -8709.31, 2.37],
    [13413.2, -8710.27, 1.51]),
  drive(2, [14185.64, -9074.16, 3.35], [14189.77, -9070.73, 2.11], [14193, -9068.88, 1.72]),
  drive(2, [13729.8, -8836.77, 3.34], [13709, -8841.78, 2.4], [13678, -8855.53, 2.53],
    [13655, -8856.94, 6.51], [13641.23, -8857.1, 9.34], [13633.28, -8859.4, 7.81]),
  drive(2, [14011.56, -8711.36, 2.46], [14009.7, -8700.47, 1.97], [14003.77, -8676.74, 3.47]),
  // The last gravel drive before the West Bay crossing climbs out of
  // the ditch and curves right behind the spruce. Only paint the visible bend.
  drive(2, [14257.13, -9234.29, 5.43], [14261.49, -9232.41, 3.12], [14267.16, -9230.41, 2.47],
    [14275.14, -9228.73, 2.26], [14284.6, -9227.93, 2.16], [14294.84, -9228.97, 2.04]),
  // Twin tracks to the house and detached garage on the bank above Riverside Road.
  drive(2, [13416.5, -8665.5, 2.94], [13413.21, -8661.64, 2.06], [13410.36, -8655.25, 2.08]),
  drive(2, [13423.43, -8657.73, 3.08], [13420.62, -8655.27, 2.48], [13420.82, -8650.87, 2.87], [13417.99, -8640.96, 3.38]),
  // Return around the single tree between the church and the hipped roof.
  drive(2, [13218.96, -5765.26, 3.3], [13229.44, -5758.18, 2.8], [13239.58, -5754.43, 2.97],
    [13248.12, -5754.05, 3.05], [13252.78, -5757.27, 3.3], [13254.76, -5762.22, 3.05],
    [13250.52, -5768.96, 3.55], [13242.89, -5772.86, 3.02], [13228.6, -5770.2, 3.35]),
  // The parking area runs the length of the hall. Its front and the church face the highway.
  drive(2, [13006.9, -5777.35, 3.6], [13012.1, -5788.1, 9.4], [13020.3, -5801.9, 7.05]),
  drive(2, [13009, -5785.6, 7.8], [13030.2, -5777.6, 9.7], [13050.2, -5775.1, 4.1],
    [13064.4, -5767.5, 3.35], [13079.4, -5758.4, 3.05]),
  drive(2, [13154.1, -5708.6, 5.2], [13166.3, -5721, 4.3], [13183.9, -5745.1, 5.2],
    [13196, -5762, 9.1], [13201.8, -5771.2, 7.2]),
  drive(2, [13188.2, -5763.5, 5.9], [13202.1, -5767, 4.55], [13213, -5768.2, 3.65],
    [13228.6, -5770.2, 3.35]),
  // Shore Road. Both entrances serve the same dormers, with an island of lawn between.
  drive(2, [-1692.64, 6737.21, 3.14], [-1687.31, 6737.95, 2.3], [-1679.9, 6739.14, 2.43]),
  drive(2, [-1444.35, 6133.27, 3.09], [-1466.4, 6129.9, 1.86], [-1481.2, 6125.4, 1.86],
    [-1487.13, 6120.87, 1.86], [-1491.2, 6113.93, 1.86], [-1491.03, 6103.4, 2.32],
    [-1489.32, 6096.4, 4.4], [-1477.3, 6098.38, 2.32], [-1447.72, 6100.08, 3.68]),
  drive(2, [-1326.4, 5866.97, 2.93], [-1333.51, 5861.61, 1.57], [-1336.2, 5857.21, 1.58], [-1335.47, 5850.72, 2.46]),
  drive(2, [-1243.18, 5447.56, 2.91], [-1234.34, 5448.1, 1.95], [-1216.71, 5452.2, 2.18], [-1204.04, 5455.31, 3.27]),
  drive(2, [-1174.74, 5262.26, 2.83], [-1183.3, 5255.44, 1.72], [-1190.24, 5244.46, 1.87],
    [-1194, 5235.8, 4.01], [-1190.6, 5225.08, 4.41]),
  drive(2, [553.81, 4645.04, 4.28], [556.82, 4651.2, 3.01], [562.87, 4658, 4.71], [563.78, 4674.2, 3.47]),
  // Two flared gravel driveways on Shore Road, with a narrow lane beside the camper.
  drive(2, [-1393.9, 5974.3, 3.35], [-1387.2, 5976.6, 2.23], [-1378.5, 5976.8, 4.46], [-1374.1, 5978.6, 4.45]),
  drive(2, [-1381.4, 5977.3, 2.47], [-1379.2, 5972.9, 1.68], [-1373.7, 5963.1, 1.77], [-1365.8, 5954, 1.94]),
  drive(2, [-1366.2, 5936.3, 3.5], [-1361, 5938.9, 2.56], [-1354, 5940.3, 4.29], [-1346.2, 5939.8, 4.7]),
  // The drive passes the north gable of the low house beside the open field.
  drive(1, [159.5, 1120.3, 3], [153.3, 1118.6, 1.75], [147.1, 1117.9, 1.73], [138, 1116.9, 2.13]),
  // The two entrances in the first bend of Baxters Cove Road.
  drive(2, [37.6, -733.3, 2.9], [36.9, -731, 2.3], [32.1, -728, 2.1], [24.3, -726.6, 2]),
  drive(2, [17.5, -727.9, 2], [10, -729.9, 2.2], [6.6, -736.25, 2.85]),
  // The hard court floor stops inside the boards.
  drive(1, [641.6, 1428.5, 15.1], [647.4, 1395.7, 15.1]),
  // Entrances beyond the houses in the village. The climbing lane passes the garage and ends in a wider yard.
  drive(2, [1062.75, 1544, 2.9], [1066.3, 1551.4, 1.93], [1073, 1566, 2.17], [1074.7, 1576, 3.54], [1073.1, 1584.2, 4.49]),
  drive(2, [1103, 1529.5, 3.2], [1111, 1541, 2.04], [1122, 1553, 2.15], [1143, 1574, 2.27], [1159, 1591, 5.2]),
  drive(2, [1155.3, 3401, 2.8], [1151, 3403.8, 2], [1146, 3407, 2.27]),
  drive(2, [1816, 3641.5, 2.82], [1817.6, 3650, 1.8], [1820, 3659, 2.53], [1823, 3663, 2.4]),
  drive(2, [1852.4, 3635.6, 2.93], [1851.2, 3644, 1.94], [1846, 3654, 2.34], [1837, 3663, 3.7]),
  // The two homes opposite the junction have separate entrances.
  drive(2, [377.72, 3207.85, 3.31], [364.3, 3212.2, 2.35], [330, 3223.77, 2.4], [317.74, 3228.08, 4.07]),
  drive(2, [466.37, 3464, 3.63], [456.9, 3467.3, 2.32], [448, 3469.6, 3.1], [444.58, 3473, 3.6]),
  drive(2, [448.4, 3470, 2.6], [445.86, 3462, 2.68], [444.5, 3456.7, 2.76]),
  drive(2, [416.11, 3320.37, 3.85], [397.8, 3325.55, 2.16], [376.2, 3332.9, 2.38], [366.7, 3334.4, 5.3]),
  drive(2, [367, 3334.6, 4.71], [364, 3328.4, 4.23]),
  // The Hillsdale corner opens on both roads.
  drive(2, [388, 3258.5, 3.3], [381, 3261.5, 2.2], [363, 3268, 2.2], [350, 3274, 3.1]),
  drive(2, [432, 3236.8, 3.3], [433, 3244, 2.2], [439, 3267, 2.4], [445, 3276, 2.8]),
  drive(2, [417, 3291, 3.4], [428, 3288, 2.4], [443, 3281, 2.4], [446, 3276, 2.8]),
  drive(1, [463, 3221.4, 3.7], [466, 3227, 2.4], [472, 3233, 2.9]),
  // Keltic and Lauchlin Drives.
  drive(1, [20, 1496, 2.9], [13, 1495, 2.1], [8, 1496, 2.19]),
  drive(2, [20, 1460, 2.65], [13, 1460, 1.8], [2, 1459, 2.1]),
  drive(2, [55, 1500, 2.78], [55, 1490, 2.1], [56, 1480, 1.9]),
  drive(1, [52, 1510, 3.3], [51, 1523, 2.45], [49, 1530, 5.5], [47, 1547, 6.5]),
  drive(1, [41.4, 1297, 3.3], [45, 1297, 2.8], [59, 1300, 3.6]),
  drive(2, [76, 1259, 3.1], [75, 1267, 2.2], [74, 1284, 2.15]),
  drive(1, [30, 1320, 2.9], [22, 1320, 1.8], [8, 1319, 2.2]),
  drive(2, [38, 1331, 2.65], [49, 1331, 1.8], [69, 1330, 2.4]),
  drive(2, [37, 1344, 3], [44, 1344, 2.1], [63, 1343, 2.2]),
  drive(2, [34, 1379, 2.8], [45, 1379, 2], [65, 1378, 1.85]),
  drive(1, [33, 1414, 3.6], [44, 1415, 2.55]),
  drive(2, [24, 1417, 2.4], [13, 1417, 2], [-10, 1418, 1.93]),
  drive(2, [32, 1439, 2.84], [39, 1439, 2.1], [51, 1438, 1.85]),
  drive(2, [23, 1442, 2.5], [15, 1442, 2.1], [11, 1442, 2]),
  drive(2, [31, 1456, 2.7], [44, 1456, 2.1]),
  drive(1, [30, 1478, 3.45], [44, 1478, 2.8]),
  drive(2, [184, 1597, 2.8], [198, 1606, 2.4], [215, 1611, 3.8]),
  drive(2, [197, 1576, 2.75], [209, 1580, 2], [228, 1586, 2.4], [234, 1573, 3.5]),
  drive(2, [214, 1540, 2.77], [228, 1546, 2.2], [237, 1550, 2.3]),
  drive(2, [224, 1514, 2.77], [232, 1517, 2], [248, 1520.8, 1.9]),
  // Two asphalt lanes west of Highway 19. The southern one turns north behind the house.
  drive(1, [139.5, 1321, 3.36], [132, 1319, 2.1], [88, 1319, 2.46], [86, 1324, 3.1], [86, 1346, 3.35]),
  drive(1, [134.5, 1379.4, 3.53], [128, 1379.5, 1.93], [104, 1379, 1.93], [85, 1379, 2.45]),
  drive(2, [175, 1413, 3.6], [174, 1405, 2.2], [173, 1396, 2.3]),
  drive(1, [205, 1419, 3.1], [206, 1411, 2.1], [207, 1395, 2.4]),
  drive(2, [253, 1426, 3.6], [254, 1414, 2.2], [256, 1388, 3]),
  // Paved loop around the corner lawn. A spur continues past the east side of the house.
  drive(1, [238, 1438, 2.65], [239, 1442, 2], [245, 1450, 2], [253, 1455, 2], [263, 1458, 2],
    [270, 1457, 2.2], [276, 1452, 2.2], [280, 1440.4, 3]),
  drive(1, [271, 1455, 3.6], [267, 1464, 2.5], [264, 1474, 2.2]),
  drive(2, [230, 1485, 2.8], [236, 1486, 2], [253, 1485, 2.2]),
  drive(2, [330.3, 1449.5, 3.85], [329, 1456, 2.38], [323.2, 1470, 2.5], [317, 1486, 3.2], [312, 1499, 5.2]),
  drive(2, [368, 1456, 3.9], [364, 1463, 2.3], [361, 1487, 2.4], [359, 1498, 4]),
  drive(2, [380, 1457, 3.5], [378, 1464, 2], [375, 1493, 2.5]),
  drive(2, [405, 1461.8, 3.7], [405, 1470, 2.2], [403, 1492, 2.7], [403, 1507, 3.2]),
  drive(2, [414, 1463.6, 3.1], [413, 1470, 1.8], [413, 1492, 2.7]),
  drive(2, [460, 1471.6, 2.8], [460, 1478, 1.8], [458, 1495, 2.1]),
  drive(1, [493, 1477.7, 3.2], [492, 1485, 2.1], [488, 1518, 2.5]),
  drive(2, [501, 1479, 2.7], [500, 1488, 1.7], [498, 1518, 1.8]),
  drive(2, [521, 1483, 3.5], [523, 1488, 1.9], [529, 1526, 2.1]),
  drive(2, [531, 1474.7, 3.7], [531, 1466, 2.5], [535, 1438, 2.7], [543, 1420, 3.4], [556, 1404, 4]),
  drive(2, [589, 1494.3, 3.3], [587, 1501, 2], [582, 1530, 2.1], [581, 1544, 4.6]),
  drive(2, [626, 1500.6, 3.5], [626, 1508, 2.3], [623, 1521, 2.5], [634, 1526, 4.5]),
  drive(2, [670, 1508.3, 3.3], [669, 1516, 2], [667, 1532, 2.6]),
  drive(2, [1498.8, 1347.9, 10.6], [1498, 1343.1, 12], [1497.4, 1337.5, 10.8]),
  drive(2, [729.3, 1509.8, 2.45], [731.4, 1500.3, 1.72], [732.8, 1491.8, 2.35]),
  drive(2, [761.2, 1515.1, 2.8], [762.8, 1510.1, 1.86], [767.35, 1496.8, 2.18], [769.2, 1487.2, 2.7]),
  drive(2, [759.4, 1523.3, 2.9], [757.7, 1528.1, 1.97], [753.6, 1534.9, 1.78],
    [750.6, 1542.4, 2.25], [747.8, 1549, 3.56]),
  drive(2, [689, 1511.9, 3.3], [688, 1519, 2.1], [684, 1545, 2.6]),
  drive(2, [594, 1485, 3.4], [592, 1479, 2], [587, 1465, 2.6]),
  drive(2, [572, 1483, 3.2], [573, 1476, 2], [576, 1452, 2.5]),
];
