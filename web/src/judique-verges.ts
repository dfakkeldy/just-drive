// The narrow edge of the wood, below the crowns in the land survey.
// Stations follow the mapped direction. Gaps leave fields, drives, bridges and the quarry mouths open.
import { highway19Signs, inlandSigns, shoreSigns } from './judique-guides';
import { flyerBend } from './judique-turns';
import { railPoint, roadLength } from './guardrail-rules';
import type { Road } from './roads';
import type { PlantedTree } from './trees';
import type { Streams } from './streams';
import { seeded } from './yard-kit';
import { segmentDistance } from './yard-props-rules';

type Point = [number, number];
type Cover = 'fir' | 'mixed' | 'birch' | 'scrub' | 'low' | 'spruceRow' | '-';
type Edge = [from: number, to: number, left: Cover, right: Cover];
type Cutting = [from: number, to: number, side: 'left' | 'right' | 'both', depth: number];
interface Section {
  id: number; name: string; kind: number; first: Point; length: number;
  edges: Edge[];
  // Where young growth forms a continuous screen below the overstorey.
  dense?: boolean;
  cut?: Cutting[];
  // Service line by station and side. Keep the crown behind the crossarms.
  poles?: [from: number, to: number, side: number, offset: number][];
}
const river = 'River Denys Road', flyer = 'Judique Flyer Trail';
const sections: Section[] = [
  {
    id: 24, name: 'Glendale Mountain Road', kind: 2, first: [629541.71, 5073936.74], length: 1164.87,
    dense: true, poles: [[0,1165,-1,6.2], [1011,1052,1,7.5]],
    edges: [
      [21, 43, '-', 'fir'], [64, 79, '-', 'mixed'], [80, 137, 'fir', 'mixed'], [137, 188, 'birch', 'mixed'],
      [188, 240, 'scrub', 'birch'], [240, 351, 'birch', 'scrub'], [351, 383, 'scrub', 'mixed'],
      [383, 405, 'mixed', '-'], [405, 446, 'scrub', 'birch'], [446, 468, '-', 'mixed'],
      [468, 511, 'mixed', 'scrub'], [511, 547, 'mixed', '-'], [547, 592, 'fir', 'birch'],
      [592, 628, 'fir', '-'], [628, 670, 'mixed', 'fir'], [670, 718, 'fir', '-'],
      [719, 745, 'mixed', 'spruceRow'], [745, 829, 'fir', '-'], [830, 849, 'fir', 'mixed'],
      [849, 859, 'birch', '-'], [876, 899, 'mixed', '-'], [899, 970, 'fir', 'mixed'],
      [970, 1008, 'mixed', 'fir'], [1008, 1046, 'scrub', '-'], [1046, 1118, 'mixed', 'fir'],
      [1118, 1164, 'birch', 'mixed'],
    ],
  },
  {
    // Across the brook the high bank stays wooded, with low brush on the valley side.
    id: 25, name: 'Glendale Mountain Road', kind: 2, first: [628876.12, 5074866.21], length: 469.52,
    dense: true, poles: [[0,470,-1,6.2], [19,238,1,6.2]],
    edges: [
      [1, 20, 'birch', 'low'], [20, 54, 'scrub', 'low'], [54, 77, '-', 'scrub'],
      [77, 107, 'mixed', 'scrub'], [107, 127, 'birch', '-'], [127, 174, 'fir', 'scrub'],
      [174, 245, 'mixed', 'low'], [245, 267, 'fir', 'scrub'], [267, 283, 'fir', '-'],
      [283, 314, 'mixed', 'low'],
      [314, 368, 'fir', 'scrub'], [368, 397, 'mixed', 'birch'], [397, 425, 'mixed', 'low'],
      [425, 469, 'fir', '-'],
    ],
  },
  {
    id: 27, name: 'Glendale Mountain Road', kind: 3, first: [628591.69, 5075212.1], length: 812.13,
    poles: [[0,135,1,6.2]], dense: true,
    edges: [[1, 14, 'mixed', '-'], [14, 43, 'fir', 'birch'], [43, 72, 'mixed', 'mixed']],
  },
  {
    id: 40, name: 'Highway 19', first: [618582.09, 5070564], kind: 1, length: 4041.99,
    poles: [[0, 917, 1, 6.9], [918, 1008, 1, 9], [1009, 4042, 1, 6.9], [83, 929, -1, 9], [3840, 3908, -1, 7.4]],
    edges: [
      [124, 159, 'scrub', 'fir'], [159, 226, 'fir', 'fir'], [226, 353, 'mixed', 'mixed'],
      [353, 399, 'fir', 'mixed'], [399, 435, 'scrub', 'mixed'], [452, 509, 'low', 'scrub'],
      // Low gaps in the seaward trees give a long view across the water.
      [509, 546, 'fir', 'scrub'], [547, 581, 'low', 'scrub'], [581, 630, 'scrub', 'scrub'],
      [630, 734, 'low', 'low'], [735, 777, 'scrub', 'low'], [777, 842, 'low', 'scrub'],
      [842, 920, 'low', 'mixed'], [951, 983, '-', 'mixed'], [983, 1044, 'scrub', 'mixed'],
      [1044, 1101, 'fir', 'mixed'], [1126, 1169, 'mixed', 'birch'], [1169, 1201, 'scrub', 'low'],
      [1236, 1293, '-', 'low'], [1316, 1344, 'mixed', 'scrub'], [1431, 1454, '-', 'scrub'],
      [1584, 1675, 'fir', 'low'], [1690, 1754, 'low', 'low'], [1790, 1810, 'low', '-'],
      [1840, 1880, 'low', 'mixed'], [1880, 1932, '-', 'fir'], [1956, 1995, '-', 'low'],
      [2045, 2061, 'scrub', '-'], [2088, 2150, 'mixed', '-'], [2150, 2192, 'scrub', '-'],
      [2212, 2272, 'mixed', '-'], [2285, 2330, 'scrub', 'mixed'], [2351, 2437, 'fir', 'mixed'],
      [2437, 2462, '-', 'birch'], [2490, 2510, '-', 'low'], [2514, 2600, 'mixed', 'scrub'],
      [2600, 2698, 'scrub', '-'], [2738, 2770, 'low', 'low'], [2804, 2818, '-', 'fir'],
      [2835, 2850, 'fir', 'mixed'], [2850, 2916, 'fir', '-'], [2916, 2945, 'mixed', 'scrub'],
      [2945, 2970, 'fir', '-'], [3007, 3017, 'low', '-'], [3066, 3071, '-', 'birch'],
      [3091, 3178, 'mixed', 'birch'], [3178, 3213, 'scrub', 'birch'], [3232, 3283, 'mixed', 'birch'],
      [3304, 3341, 'fir', 'mixed'], [3341, 3419, 'low', 'spruceRow'], [3419, 3450, 'low', '-'],
      [3490, 3533, 'fir', 'birch'], [3533, 3557, '-', 'birch'], [3557, 3681, 'fir', 'birch'],
      [3708, 3752, 'fir', '-'], [3771, 3794, 'fir', 'low'], [3794, 3820, 'mixed', 'scrub'],
      [3837, 3868, 'spruceRow', 'low'], [3899, 3912, 'mixed', '-'], [3917, 3940, '-', 'spruceRow'],
      [3968, 3987, 'low', 'scrub'], [3997, 4008, 'mixed', 'fir'], [4026, 4039, 'fir', 'mixed'],
    ],
    cut: [[554, 576, 'left', 24], [642, 720, 'left', 23], [776, 964, 'left', 27],
      [1214, 1307, 'right', 24], [1401, 1515, 'both', 28], [1516, 1580, 'right', 38],
      [1686, 1823, 'both', 37], [1938, 2043, 'right', 38], [2172, 2272, 'right', 36],
      [2619, 2751, 'right', 31], [2735, 2792, 'left', 30], [3356, 3435, 'left', 23],
      [3754, 3838, 'right', 31]],
  },
  {
    id: 42, name: 'Highway 19', first: [618185.11, 5074296.43], kind: 1, length: 4293.41,
    poles: [[0, 4294, -1, 6.8], [0, 4294, 1, 8.6]],
    edges: [
      [0, 32, 'fir', 'mixed'], [33, 94, '-', 'birch'], [94, 143, '-', 'mixed'],
      [143, 221, 'mixed', 'birch'], [221, 287, 'mixed', 'scrub'], [287, 302, 'birch', '-'],
      [326, 369, '-', 'scrub'], [391, 412, 'fir', 'birch'], [431, 473, '-', 'mixed'],
      [473, 490, 'birch', 'mixed'], [503, 531, '-', 'birch'], [531, 610, 'mixed', 'birch'],
      [610, 703, 'mixed', 'mixed'], [742, 758, '-', 'mixed'], [780, 881, 'fir', 'mixed'],
      [892, 913, '-', 'fir'], [917, 941, 'fir', '-'], [966, 989, 'mixed', 'low'],
      [992, 1065, 'mixed', 'fir'], [1065, 1081, 'fir', 'mixed'], [1082, 1116, '-', 'mixed'],
      [1125, 1149, 'birch', 'mixed'], [1161, 1186, '-', 'mixed'],
      // The clearing on both sides extends down to the James MacDonald turn.
      [1187, 1290, 'low', 'low'], [1312, 1341, 'low', 'low'], [1341, 1364, 'fir', 'low'],
      [1391, 1472, 'mixed', 'birch'], [1472, 1568, 'fir', 'mixed'],
      [1568, 1643, '-', 'mixed'], [1644, 1714, 'low', 'birch'], [1714, 1741, 'scrub', 'scrub'],
      [1766, 1799, 'fir', 'mixed'], [1799, 1855, '-', 'mixed'], [1862, 1878, 'spruceRow', 'fir'],
      [1892, 1906, 'spruceRow', 'mixed'], [1932, 2025, 'scrub', 'birch'],
      [2047, 2076, 'mixed', 'mixed'], [2110, 2215, 'mixed', 'low'], [2215, 2267, 'mixed', 'scrub'],
      [2280, 2307, 'fir', 'mixed'], [2307, 2413, 'scrub', 'fir'], [2413, 2506, 'mixed', 'fir'],
      [2506, 2605, 'mixed', 'birch'], [2633, 2756, 'mixed', 'mixed'], [2756, 2872, 'scrub', 'low'],
      [2896, 2962, 'mixed', 'low'], [2962, 3056, 'mixed', 'scrub'], [3076, 3085, 'low', 'scrub'],
      [3109, 3186, 'fir', 'mixed'], [3186, 3208, 'scrub', 'mixed'], [3243, 3354, 'mixed', 'birch'],
      [3354, 3371, '-', 'mixed'], [3414, 3512, 'scrub', 'mixed'], [3512, 3536, 'scrub', 'fir'],
      [3570, 3652, 'mixed', 'scrub'], [3652, 3680, 'scrub', 'mixed'], [3700, 3770, 'mixed', 'birch'],
      [3770, 3841, 'mixed', 'scrub'], [3841, 3910, 'fir', 'birch'], [3939, 3998, 'mixed', 'mixed'],
      [4000, 4011, 'low', '-'], [4045, 4098, 'low', 'mixed'], [4101, 4140, 'scrub', '-'],
      [4168, 4191, 'fir', 'scrub'], [4191, 4206, 'fir', 'scrub'], [4227, 4262, 'mixed', 'birch'], [4263, 4293, 'mixed', 'mixed'],
    ],
    cut: [[56, 132, 'left', 33], [1177, 1276, 'both', 46], [1277, 1326, 'right', 51],
      [1587, 1678, 'left', 26], [1811, 1843, 'left', 34], [2081, 2205, 'right', 49],
      [2778, 3071, 'right', 54], [3370, 3390, 'left', 29], [3771, 3820, 'right', 33]],
  },
  {
    id: 43, name: 'Highway 19', first: [617551.64, 5078473.69], kind: 1, length: 1336.65,
    poles: [[0, 452, 1, 8.5], [453, 1337, 1, 6.8], [454, 1337, -1, 8.8]],
    edges: [
      [1, 58, 'birch', 'scrub'], [58, 158, 'mixed', 'fir'], [158, 174, 'scrub', 'mixed'],
      [174, 313, '-', 'fir'], [313, 373, '-', 'mixed'], [385, 412, 'low', 'fir'],
      [414, 447, 'fir', 'mixed'], [464, 484, 'mixed', 'spruceRow'], [484, 498, 'mixed', '-'],
      [498, 516, '-', 'low'], [546, 573, 'birch', '-'], [620, 634, '-', 'scrub'],
      [685, 700, '-', 'low'], [704, 779, '-', 'mixed'], [779, 848, '-', 'fir'],
      [861, 902, '-', 'mixed'], [921, 957, '-', 'fir'], [976, 1022, '-', 'mixed'],
      [1027, 1058, 'scrub', '-'], [1060, 1118, 'scrub', 'scrub'], [1125, 1155, '-', 'low'],
      [1172, 1192, 'low', 'scrub'], [1192, 1226, '-', 'low'], [1247, 1258, 'fir', 'mixed'],
      [1269, 1302, 'birch', 'mixed'], [1302, 1335, 'mixed', 'fir'],
    ],
    cut: [[183, 367, 'left', 42], [517, 537, 'both', 35], [584, 615, 'both', 39],
      [644, 686, 'both', 43], [710, 851, 'left', 48], [928, 1012, 'left', 47],
      [1053, 1108, 'left', 20], [1060, 1198, 'right', 31], [1135, 1236, 'left', 29]],
  },
  {
    id: 28, name: 'Graham Road', first: [617104.11, 5079722.44], kind: 3, length: 416.53,
    poles: [[0, 38, -1, 9.6]],
    // Only the entry is visible from the public road.
    edges: [[17, 37, 'mixed', 'scrub'], [37, 55, 'scrub', 'mixed']],
  },
  {
    id: 111, name: 'Walkers Cove Road', first: [617906.21, 5077645.44], kind: 2, length: 127.88, dense: true,
    // The left bank starts beyond the grass triangle. A wire angles back to the road there.
    poles: [[23, 49, -1, 12.8], [49, 71, -1, 10.6], [71, 86, -1, 7.9], [86, 127, -1, 5.8]],
    edges: [[23, 34, '-', 'fir'], [34, 61, 'scrub', 'birch'], [61, 93, 'mixed', 'fir'], [93, 126, 'fir', 'mixed']],
  },
  {
    id: 55, name: 'James MacDonald Road', first: [618202.61, 5075438.84], kind: 2, length: 95.97,
    poles: [[0, 40, 1, 6.5]],
    edges: [[15, 32, 'fir', 'mixed'], [32, 48, 'birch', 'scrub']],
  },
  {
    id: 38, name: 'Highway 19', first: [617104.21, 5079716.94], kind: 1, length: 1214.25,
    poles: [[0, 1215, -1, 9.2], [0, 1215, 1, 7]],
    edges: [
      [2, 16, 'scrub', '-'], [23, 49, 'birch', 'mixed'], [51, 80, '-', 'fir'],
      [81, 103, 'scrub', 'mixed'], [103, 124, 'fir', '-'], [124, 149, 'mixed', '-'],
      [165, 195, 'low', 'scrub'], [195, 230, '-', 'low'], [231, 248, 'mixed', 'scrub'],
      [263, 278, 'spruceRow', 'low'], [281, 290, '-', 'low'], [309, 350, '-', 'scrub'],
      [365, 406, 'low', 'mixed'], [420, 432, 'low', '-'], [542, 570, '-', 'low'],
      [574, 587, 'low', 'low'], [605, 632, 'birch', '-'], [634, 651, 'fir', '-'],
      [651, 681, '-', 'fir'], [711, 736, 'birch', '-'], [750, 760, 'scrub', '-'],
      [847, 876, '-', 'low'], [902, 935, '-', 'mixed'], [935, 1031, '-', 'scrub'],
      [1038, 1047, 'birch', 'low'], [1055, 1091, '-', 'low'], [1102, 1113, '-', 'birch'],
      [1113, 1157, '-', 'birch'], [1170, 1180, '-', 'scrub'], [1199, 1213, 'low', 'mixed'],
    ],
    cut: [[41, 78, 'left', 31], [114, 139, 'right', 40], [169, 227, 'left', 43],
      [272, 340, 'left', 35], [446, 540, 'both', 45], [548, 639, 'right', 35],
      [655, 710, 'left', 18], [712, 897, 'right', 39], [760, 820, 'left', 33],
      [833, 1030, 'left', 48], [1068, 1081, 'left', 19], [1106, 1198, 'left', 45]],
  },
  {
    id: 39, name: 'Highway 19', first: [617178.92, 5080901.9], kind: 1, length: 5144.64,
    poles: [[0, 362, -1, 8.5], [0, 5145, 1, 6.8]],
    // Low growth in the ditch continues under the power line. Leave both
    // cemetery entrances and the open lawns around the hall and church.
    edges: [
      [10, 41, 'scrub', 'mixed'], [44, 50, 'low', 'low'], [102, 125, 'low', '-'],
      [156, 187, 'scrub', 'low'], [222, 232, 'scrub', 'low'], [248, 282, 'scrub', '-'],
      [303, 323, 'scrub', '-'], [380, 402, 'scrub', '-'], [402, 412, 'fir', '-'],
      [880, 908, '-', 'birch'], [938, 961, '-', 'mixed'], [961, 1002, 'mixed', 'fir'],
      [1002, 1075, 'mixed', 'mixed'], [1078, 1088, 'low', 'mixed'], [1095, 1139, '-', 'birch'],
      [1175, 1220, 'fir', 'scrub'], [1220, 1291, 'scrub', 'low'], [1292, 1336, 'mixed', 'scrub'],
      [1336, 1348, 'fir', 'mixed'], [1371, 1385, '-', 'fir'], [1418, 1437, '-', 'scrub'],
      [1447, 1475, '-', 'fir'], [1480, 1533, 'scrub', 'mixed'], [1533, 1575, 'mixed', 'birch'],
      [1595, 1638, 'mixed', 'mixed'], [1671, 1683, '-', 'fir'], [1695, 1716, '-', 'scrub'],
      [1779, 1812, 'birch', '-'], [1874, 1919, 'mixed', '-'], [1919, 1975, 'fir', 'low'],
      [1975, 2028, 'mixed', '-'], [2041, 2054, 'scrub', '-'], [2102, 2174, 'mixed', '-'], [2174, 2190, 'birch', '-'],
      [2196, 2242, 'fir', 'low'], [2242, 2281, 'birch', '-'], [2311, 2339, 'spruceRow', '-'],
      [2474, 2503, '-', 'mixed'], [2522, 2552, 'scrub', 'scrub'], [2554, 2581, 'mixed', 'mixed'],
      [2581, 2644, '-', 'mixed'],
      [2645, 2671, 'fir', 'scrub'], [2671, 2694, 'birch', 'low'], [2728, 2751, '-', 'low'],
      // Water is visible through the poles all the way to the trail stop.
      [2755, 2780, '-', 'low'], [2948, 2992, 'birch', '-'], [2993, 3040, 'mixed', '-'],
      [3040, 3105, 'birch', '-'], [3105, 3164, 'mixed', '-'], [3165, 3195, 'scrub', 'low'],
      [3197, 3230, 'low', 'scrub'], [3233, 3283, 'mixed', 'mixed'], [3291, 3330, 'birch', '-'],
      [3332, 3374, 'fir', 'scrub'], [3377, 3387, 'mixed', 'low'], [3407, 3463, 'mixed', 'scrub'],
      [3463, 3530, 'birch', 'mixed'], [3551, 3591, 'fir', 'mixed'], [3592, 3612, 'mixed', 'fir'],
      [3613, 3660, '-', 'mixed'], [3707, 3764, 'birch', 'mixed'], [3764, 3799, 'scrub', 'fir'],
      [3799, 3812, 'birch', 'mixed'], [3814, 3838, '-', 'scrub'], [3844, 3873, 'low', 'birch'],
      [3877, 3940, 'birch', '-'], [3940, 3977, 'mixed', 'scrub'], [3981, 4025, 'scrub', 'mixed'],
      [4025, 4079, 'low', 'scrub'], [4079, 4126, 'birch', 'low'], [4167, 4202, '-', 'low'],
      [4203, 4250, '-', 'scrub'], [4250, 4307, 'low', 'mixed'], [4309, 4376, 'scrub', 'fir'],
      [4377, 4436, 'birch', 'scrub'], [4436, 4452, 'fir', '-'], [4477, 4530, 'mixed', '-'],
      [4547, 4568, 'low', '-'], [4572, 4623, '-', 'low'], [4648, 4683, 'scrub', 'fir'],
      [4683, 4773, 'fir', 'mixed'], [4774, 4811, 'mixed', '-'], [4816, 4892, 'mixed', 'scrub'],
      [4892, 4940, 'birch', 'mixed'], [4940, 4964, 'fir', 'scrub'], [4965, 4998, 'mixed', '-'],
      [5019, 5035, 'scrub', '-'], [5035, 5073, 'fir', '-'], [5073, 5106, 'mixed', 'low'],
      [5111, 5130, 'scrub', 'low'],
    ],
    cut: [[61, 148, 'both', 54], [151, 289, 'right', 47], [431, 532, 'right', 35],
      [578, 759, 'right', 38], [866, 925, 'left', 35], [1098, 1157, 'left', 32],
      [1363, 1461, 'left', 39], [1654, 1757, 'left', 43], [1727, 1885, 'right', 52],
      [1892, 1980, 'right', 25], [1980, 2200, 'right', 50], [2200, 2267, 'right', 23],
      [2308, 2464, 'both', 43], [2580, 2646, 'left', 49],
      [2686, 2763, 'right', 34], [2780, 2930, 'both', 70],
      [2936, 3160, 'right', 48], [3299, 3322, 'right', 30], [3614, 3690, 'left', 29],
      [3817, 3833, 'both', 25], [3876, 3930, 'right', 46], [4054, 4111, 'left', 36],
      [4157, 4294, 'left', 51], [4297, 4334, 'left', 32], [4468, 4610, 'right', 27],
      [4550, 4620, 'left', 37], [4965, 5024, 'right', 44], [5000, 5016, 'left', 18],
      [5035, 5110, 'right', 21]],
  },
  {
    id: 41, name: 'Highway 19', first: [617957.91, 5085906.83], kind: 1, length: 1137.85,
    // The Port Hood gate and its approaches retain the common land.
    poles: [[0, 940, 1, 6.8]],
    edges: [
      [9, 64, 'mixed', 'scrub'], [64, 134, 'birch', 'low'], [134, 151, 'scrub', 'low'],
      [169, 193, '-', 'low'], [242, 314, '-', 'low'], [348, 378, 'mixed', '-'],
      [378, 421, 'scrub', '-'], [431, 486, 'low', '-'], [512, 550, 'scrub', '-'],
      [556, 603, 'low', 'fir'], [604, 656, '-', 'mixed'], [656, 732, '-', 'fir'],
      [733, 767, '-', 'scrub'], [768, 800, '-', 'mixed'], [831, 864, 'birch', '-'],
      [865, 917, 'scrub', 'mixed'], [917, 938, '-', 'fir'],
    ],
    cut: [[167, 312, 'left', 45], [194, 259, 'right', 24], [348, 525, 'right', 50],
      [607, 799, 'left', 43], [808, 844, 'right', 39], [897, 911, 'left', 32]],
  },
  {
    id: 14, name: 'Chisholm-MacLean Road', first: [618078.91, 5074145.44], kind: 2, length: 1697.98,
    poles: [[0, 1698, -1, 6.2]],
    edges: [
      [41, 60, '-', 'mixed'], [60, 149, '-', 'scrub'], [152, 177, 'mixed', 'low'],
      [178, 218, 'birch', '-'], [218, 251, 'mixed', '-'], [251, 304, 'mixed', 'birch'],
      [304, 346, 'fir', 'mixed'], [347, 373, 'mixed', '-'], [373, 430, 'birch', 'mixed'],
      [430, 473, '-', 'mixed'], [473, 571, 'mixed', 'fir'], [571, 612, 'fir', '-'],
      [613, 656, 'fir', 'mixed'], [656, 694, 'birch', '-'], [694, 804, 'mixed', 'mixed'],
      [804, 875, 'fir', 'scrub'], [875, 923, 'mixed', '-'], [925, 968, 'fir', 'low'],
      [983, 1104, 'mixed', 'mixed'], [1104, 1209, 'fir', 'birch'], [1209, 1228, 'mixed', '-'],
      [1228, 1366, 'mixed', 'fir'], [1366, 1452, 'scrub', 'mixed'], [1452, 1514, 'low', 'mixed'],
      [1543, 1602, 'fir', 'birch'], [1602, 1620, '-', 'mixed'], [1654, 1676, '-', 'scrub'],
    ],
  },
  {
    id: 15, name: 'Chisholm-MacLean Road', first: [619481.34, 5074554.82], kind: 2, length: 1026.41,
    poles: [[0, 1026, 1, 6.2]],
    edges: [
      [30, 118, 'fir', 'mixed'], [118, 164, 'mixed', 'fir'], [165, 203, 'birch', '-'],
      [203, 245, 'mixed', 'mixed'], [245, 310, 'scrub', 'mixed'], [310, 402, 'mixed', 'fir'],
      [409, 470, 'fir', 'mixed'], [470, 508, 'mixed', '-'], [600, 615, '-', 'low'],
      [836, 852, 'scrub', '-'], [931, 953, 'mixed', '-'], [953, 987, 'mixed', 'fir'],
    ],
  },
  {
    id: 17, name: 'Chisholm-MacLean Road', first: [619175.36, 5075510.04], kind: 3, length: 2334.15,
    poles: [[0, 2335, -1, 5.8]],
    edges: [
      [17, 69, 'birch', 'fir'], [69, 122, 'mixed', 'mixed'], [122, 204, 'scrub', '-'],
      [209, 310, 'mixed', 'fir'], [310, 365, 'fir', 'mixed'], [366, 424, 'birch', 'scrub'],
      [434, 562, 'mixed', 'mixed'], [562, 623, 'fir', 'birch'], [623, 679, 'mixed', 'fir'],
      [679, 708, 'mixed', 'scrub'], [714, 862, 'fir', 'mixed'], [862, 989, 'mixed', 'mixed'],
      [989, 1098, 'fir', 'birch'], [1098, 1195, 'scrub', 'mixed'], [1195, 1269, 'fir', 'fir'],
      [1271, 1316, 'mixed', '-'], [1317, 1409, 'mixed', 'scrub'], [1409, 1449, 'fir', 'mixed'],
      [1449, 1613, 'mixed', 'scrub'], [1613, 1697, 'fir', 'low'], [1703, 1789, 'mixed', 'scrub'],
      [1789, 1971, 'scrub', 'low'], [2000, 2127, 'low', 'scrub'], [2127, 2156, 'mixed', 'scrub'],
      [2156, 2256, 'mixed', 'mixed'], [2256, 2306, 'fir', 'mixed'],
    ],
  },
  {
    id: 58, name: 'John D MacDonald Road', first: [618448.71, 5077031.54], kind: 3, length: 231.26,
    poles: [[0, 231, 1, 5.8], [195, 231, -1, 5.8]],
    edges: [
      [22, 94, 'low', 'scrub'], [94, 156, 'scrub', 'scrub'], [156, 207, 'scrub', 'fir'],
    ],
  },
  {
    id: 13, name: 'Centennial Road', first: [617906.21, 5077645.44], kind: 3, length: 3600.14,
    // The eastern end disappears under the canopy. Keep the last clearing and the lane beyond it open.
    poles: [[0, 3601, 1, 5.8], [0, 44, -1, 5.8], [220, 290, -1, 5.8]],
    edges: [
      [28, 119, 'fir', 'fir'], [163, 220, 'mixed', 'mixed'], [272, 359, 'mixed', '-'],
      [359, 463, 'mixed', 'fir'], [463, 511, 'fir', 'low'], [511, 591, 'scrub', 'low'],
      [623, 674, 'scrub', 'low'], [692, 755, 'mixed', 'scrub'], [756, 798, '-', 'low'],
      [823, 866, 'mixed', 'mixed'], [894, 932, '-', 'scrub'], [932, 1029, 'scrub', 'mixed'],
      [1029, 1166, 'mixed', 'mixed'], [1166, 1247, '-', 'fir'], [1264, 1374, 'mixed', 'birch'],
      [1375, 1410, 'low', 'mixed'], [1434, 1471, '-', 'fir'], [1471, 1609, 'mixed', 'mixed'],
      [1609, 1669, 'mixed', '-'], [1670, 1730, 'fir', 'scrub'], [1730, 1772, 'scrub', 'low'],
      [1801, 1881, 'scrub', '-'], [1884, 1942, '-', 'low'], [1962, 2045, 'mixed', 'mixed'],
      [2045, 2117, 'fir', 'scrub'], [2117, 2250, 'mixed', 'fir'], [2250, 2336, 'fir', 'mixed'],
      [2336, 2389, 'fir', 'scrub'], [2389, 2481, 'mixed', 'low'], [2481, 2547, 'fir', '-'],
      [2560, 2675, 'mixed', 'mixed'], [2675, 2712, 'birch', 'fir'], [2712, 2769, '-', 'mixed'],
      [2777, 2885, 'mixed', 'birch'], [2885, 2976, 'fir', 'mixed'], [2976, 3023, 'mixed', 'scrub'],
      [3070, 3087, '-', 'mixed'], [3129, 3151, '-', 'scrub'],
    ],
  },
  {
    id: 197, name: 'Old Chisholm Mill Road', first: [618522.71, 5074211.84], kind: 3, length: 307.39,
    // Leave the drive-in entrance and turning area clear.
    edges: [
      [48, 101, 'mixed', 'birch'], [101, 160, 'birch', 'scrub'], [160, 209, 'fir', 'mixed'],
      [209, 221, 'mixed', '-'], [221, 274, 'mixed', '-'], [274, 288, 'scrub', '-'],
    ],
  },
  // The fields open on the bridge approaches. Keep the views over the low ground and through the bends.
  {
    id: 35, name: 'Highway 105', first: [630185.56, 5070564], kind: 2, length: 444.5,
    poles: [[0, 445, -1, 8.6], [0, 445, 1, 6]],
    edges: [
      [164, 193, 'fir', '-'], [194, 211, 'scrub', '-'], [222, 303, 'low', '-'],
      [302, 326, 'low', 'low'], [353, 429, 'mixed', 'scrub'],
    ],
    cut: [[182, 318, 'right', 43], [224, 307, 'left', 47]],
  },
  {
    id: 33, name: 'Highway 105', first: [630379.03, 5070992.27], kind: 2, length: 2713.15,
    poles: [[0, 195, -1, 6.4], [193, 515, -1, 7.8], [516, 2713, -1, 6.6],
      [0, 201, 1, 6.5], [202, 403, 1, 14.6], [404, 2708, 1, 13.9]],
    edges: [
      [8, 56, 'low', 'mixed'], [57, 155, '-', 'fir'], [155, 172, '-', 'low'], [189, 202, '-', 'low'],
      [207, 264, '-', 'low'], [339, 401, '-', 'low'], [416, 477, 'fir', 'mixed'],
      [478, 501, 'scrub', '-'], [520, 560, 'low', '-'], [562, 636, 'mixed', 'low'], [636, 760, 'scrub', '-'],
      [775, 880, 'low', '-'], [886, 1046, 'low', '-'], [1050, 1168, 'scrub', 'mixed'],
      [1175, 1231, 'fir', 'mixed'], [1232, 1333, 'mixed', 'birch'], [1359, 1406, 'mixed', 'scrub'],
      [1406, 1510, 'fir', 'scrub'], [1510, 1603, 'mixed', '-'], [1617, 1790, 'fir', 'mixed'],
      [1795, 1977, 'mixed', 'scrub'], [1977, 2156, 'fir', 'low'], [2184, 2279, 'mixed', 'scrub'],
      [2279, 2482, 'fir', 'mixed'], [2482, 2612, 'mixed', 'fir'], [2638, 2706, 'mixed', 'scrub'],
    ],
    cut: [[42, 371, 'left', 38], [221, 371, 'right', 37], [677, 1042, 'right', 41],
      [830, 1024, 'left', 23], [1962, 2155, 'right', 29]],
  },
  {
    id: 34, name: 'Highway 105', first: [629528.52, 5073517.37], kind: 2, length: 5204.03,
    poles: [[0, 2700, -1, 6.7], [0, 850, 1, 16], [850, 1225, 1, 17], [1225, 2850, 1, 14.1],
      [2700, 3908, -1, 9.5], [3908, 4214, -1, 12.8], [4214, 4750, -1, 9.9], [4750, 5030, -1, 11.5], [2850, 5030, 1, 10.8]],
    edges: [
      [11, 138, 'mixed', 'fir'], [144, 165, 'birch', '-'], [189, 265, 'low', 'low'],
      [267, 299, 'scrub', 'low'], [324, 392, 'scrub', 'mixed'], [455, 519, 'scrub', 'fir'],
      [519, 653, 'mixed', '-'], [681, 784, 'fir', 'scrub'], [804, 908, 'mixed', 'fir'],
      // The church tower and the hall are visible together across the field.
      [914, 926, 'fir', '-'], [946, 1147, 'spruceRow', '-'], [1150, 1194, 'low', '-'], [1195, 1255, '-', 'low'],
      [1261, 1423, 'mixed', 'mixed'], [1423, 1628, 'scrub', 'mixed'], [1628, 1670, 'low', 'birch'],
      [1700, 1855, 'scrub', 'low'], [1883, 1968, 'scrub', '-'], [1970, 2035, 'low', 'low'],
      [2085, 2229, '-', 'scrub'], [2264, 2308, 'low', 'mixed'], [2308, 2344, 'low', '-'], [2344, 2380, 'low', 'mixed'], [2380, 2495, 'birch', 'fir'],
      [2495, 2670, 'mixed', 'fir'], [2670, 2799, 'mixed', 'scrub'], [2821, 2932, 'low', 'mixed'],
      [2932, 3100, 'mixed', 'fir'], [3100, 3183, 'scrub', 'mixed'], [3184, 3252, 'low', '-'],
      [3252, 3324, 'scrub', 'mixed'], [3324, 3362, 'mixed', '-'], [3362, 3494, 'mixed', 'fir'],
      [3494, 3586, 'mixed', 'fir'], [3586, 3670, '-', 'fir'], [3670, 3795, 'mixed', 'fir'],
      [3795, 3997, 'mixed', 'mixed'], [3997, 4176, 'birch', 'fir'], [4176, 4291, 'mixed', 'fir'],
      [4292, 4460, 'scrub', 'fir'], [4460, 4606, 'mixed', 'fir'], [4650, 4731, 'scrub', 'mixed'],
      [4731, 4835, 'mixed', 'fir'], [4835, 5011, 'mixed', 'fir'],
    ],
    cut: [[190, 375, 'right', 30], [947, 1188, 'right', 53], [1782, 1943, 'right', 33],
      [2014, 2234, 'left', 42], [3206, 3236, 'right', 28], [3325, 3350, 'right', 24]],
  },
  {
    id: 6, name: 'Cameron Mountain Road', first: [630222.21, 5074337.54], kind: 3, length: 216.61, dense: true,
    poles: [[0, 212, -1, 5.8]],
    edges: [[14, 25, 'scrub', '-'], [25, 39, 'mixed', 'low'], [39, 99, 'mixed', 'fir'],
      [99, 152, 'birch', 'mixed'], [152, 172, '-', 'low']],
  },
  {
    id: 102, name: 'Riverside Road', first: [630360.31, 5071295.84], kind: 2, length: 1327.22,
    dense: true, poles: [[0, 1180, -1, 6.2], [0, 113, 1, 8.6], [113, 1180, 1, 8.76]],
    // Keep the valley visible beyond the pasture. The taller tree line
    // turns in by the stream and opens again for the willow and drive.
    edges: [
      [25, 50, '-', 'low'], [77, 105, 'scrub', '-'], [105, 139, 'low', '-'],
      [139, 195, 'scrub', 'fir'], [195, 221, 'mixed', 'mixed'], [221, 283, 'scrub', 'scrub'],
      [284, 326, 'mixed', 'low'], [326, 360, 'scrub', 'low'], [361, 371, 'birch', '-'],
      [372, 389, 'scrub', '-'], [391, 429, 'birch', 'fir'], [429, 454, 'mixed', 'mixed'],
      [454, 479, 'scrub', 'low'], [480, 505, '-', 'low'], [506, 528, 'mixed', 'low'],
      [529, 581, 'low', 'low'], [581, 669, 'scrub', 'low'], [669, 692, 'mixed', 'low'],
      [693, 758, 'fir', 'mixed'], [758, 786, 'birch', 'scrub'], [786, 849, 'fir', 'mixed'],
      [850, 881, '-', 'scrub'], [881, 915, 'low', 'fir'], [915, 941, '-', 'scrub'],
      [941, 1014, 'mixed', 'birch'], [1014, 1109, 'scrub', 'mixed'], [1109, 1135, '-', 'mixed'],
      [1136, 1159, 'low', 'scrub'], [1160, 1178, 'mixed', 'scrub'],
    ],
  },
  {
    id: 85, name: 'Moidart Road', first: [630720.71, 5071222.54], kind: 3, length: 318.99,
    poles: [[0, 124, 1, 5.8]], edges: [[17, 46, 'mixed', '-'], [46, 78, 'fir', '-'], [78, 105, 'low', '-']],
  },
  {
    id: 77, name: 'Maple Brook Road', first: [630834.41, 5071188.74], kind: 3, length: 2458.36,
    poles: [[0, 240, 1, 5.8]], edges: [[14, 36, 'low', 'scrub'], [36, 137, 'low', 'low'], [137, 196, '-', 'scrub']],
  },
  {
    id: 91, name: 'Rear Intervale Road', first: [617938.01, 5085740.44], kind: 2, length: 2033.01,
    dense: true, poles: [[0, 1980, 1, 6.2], [62, 197, -1, 6.45], [926, 1102, -1, 7.5]],
    // Leave both mouths of the loop and the gravel openings in the woods.
    // A long field opens on the left above the brook, then closes at the descent.
    edges: [
      [15, 52, 'birch', 'fir'], [52, 70, 'mixed', '-'], [79, 107, 'mixed', 'fir'],
      [107, 129, 'fir', '-'], [129, 162, 'scrub', '-'], [163, 178, 'mixed', '-'],
      [179, 186, 'mixed', 'fir'], [186, 202, '-', 'mixed'], [202, 257, 'birch', 'mixed'],
      [257, 348, 'mixed', 'fir'], [349, 369, '-', 'mixed'], [370, 455, 'mixed', 'fir'],
      [455, 532, 'birch', 'mixed'], [532, 666, 'mixed', 'fir'], [666, 685, '-', 'fir'],
      [685, 722, 'fir', 'mixed'], [722, 741, '-', 'fir'], [742, 835, 'mixed', 'fir'],
      [850, 864, 'mixed', '-'], [865, 875, 'fir', 'mixed'],
      [875, 889, 'birch', '-'], [889, 936, 'birch', 'fir'], [936, 948, 'low', 'mixed'],
      [949, 989, 'mixed', 'mixed'], [989, 1018, '-', 'mixed'], [1019, 1090, 'fir', 'mixed'],
      [1090, 1108, '-', 'mixed'], [1108, 1124, 'scrub', 'fir'], [1124, 1250, '-', 'mixed'], [1250, 1369, '-', 'fir'],
      [1369, 1413, 'mixed', 'birch'], [1413, 1453, 'birch', 'mixed'], [1453, 1481, '-', 'fir'],
      [1482, 1541, 'birch', 'fir'], [1541, 1590, 'scrub', 'mixed'], [1590, 1653, 'birch', 'mixed'],
      [1653, 1724, 'mixed', 'birch'], [1724, 1810, 'birch', 'mixed'], [1811, 1878, 'birch', 'birch'],
      [1879, 1954, 'mixed', 'birch'],
    ],
  },
  {
    id: 29, name: 'Gussieville Road', first: [619264.71, 5083846.34], kind: 2, length: 1113.86,
    poles: [[0, 43, -1, 6.2], [31, 1114, 1, 6.2]], dense: true,
    // Preserve the open downhill fields on the left, including the long view over the sea.
    edges: [
      [13, 30, 'mixed', '-'], [31, 64, 'mixed', 'birch'], [64, 118, 'fir', 'mixed'],
      [118, 142, 'fir', '-'], [142, 155, 'mixed', 'scrub'], [155, 181, 'fir', '-'],
      [181, 236, 'fir', 'birch'], [237, 338, 'mixed', 'mixed'], [338, 383, 'mixed', 'scrub'],
      [383, 418, 'scrub', 'low'], [418, 435, 'low', 'scrub'], [435, 465, '-', 'birch'],
      [465, 511, '-', 'mixed'], [514, 533, 'fir', 'mixed'], [533, 548, 'scrub', 'fir'],
      [548, 576, 'low', '-'], [703, 734, '-', 'mixed'], [734, 757, 'low', 'birch'],
      [757, 779, 'low', '-'], [800, 832, 'scrub', 'birch'], [832, 845, 'fir', 'scrub'],
      [845, 862, '-', 'scrub'], [887, 902, '-', 'mixed'], [922, 960, 'mixed', 'fir'],
      [960, 1020, 'fir', 'mixed'], [1020, 1044, 'low', '-'], [1044, 1068, 'mixed', '-'],
      [1068, 1114, 'mixed', 'fir'],
    ],
  },
  {
    id: 30, name: 'Gussieville Road', first: [619224.13, 5084914.66], kind: 3, length: 1467.52,
    poles: [[0, 108, -1, 6.2], [1378, 1468, -1, 5.8]], dense: true,
    edges: [[1, 19, 'fir', 'birch'], [19, 41, '-', 'birch'], [41, 91, 'fir', 'birch'],
      [1383, 1446, 'mixed', 'birch']],
  },
  {
    id: 51, name: 'Hillsdale Road', first: [619264.71, 5083846.34], kind: 3, length: 3469.98,
    poles: [[0, 89, 1, 6.2]],
    edges: [[24, 46, 'mixed', '-'], [46, 69, 'fir', 'low']],
  },
  {
    id: 49, name: 'Hillsdale Road', dense: true, first: [617395.91, 5083247.14], kind: 2, length: 2224.41,
    poles: [[44, 126, 1, 6.2], [123, 2190, -1, 6.2]],
    // The roadside growth opens out at the loop drive and the two fields.
    // Keep the sightlines to the white gables, the barn and the next junction.
    edges: [
      [25, 45, '-', 'birch'], [45, 61, 'birch', 'scrub'], [69, 80, '-', 'low'],
      [99, 107, 'scrub', '-'], [116, 134, '-', 'birch'], [134, 239, 'mixed', 'mixed'],
      [239, 258, 'scrub', 'mixed'], [258, 296, 'scrub', '-'], [296, 325, 'mixed', 'low'],
      [325, 398, 'mixed', 'fir'], [398, 435, 'mixed', '-'], [435, 460, 'scrub', 'low'],
      [460, 474, 'birch', '-'], [490, 540, 'mixed', 'mixed'], [540, 565, 'scrub', 'fir'],
      [568, 618, '-', 'low'], [618, 655, 'mixed', 'birch'], [655, 701, 'birch', '-'],
      [701, 775, 'mixed', 'mixed'], [775, 807, 'fir', 'fir'], [807, 825, 'birch', 'mixed'],
      [825, 860, '-', 'fir'], [860, 931, 'birch', 'mixed'], [931, 971, 'mixed', 'scrub'],
      [971, 995, 'mixed', '-'], [995, 1119, 'mixed', 'mixed'], [1119, 1151, 'scrub', 'fir'],
      [1151, 1235, 'birch', 'mixed'], [1235, 1261, 'scrub', 'birch'], [1261, 1310, 'mixed', 'fir'],
      [1310, 1355, 'mixed', '-'], [1355, 1396, 'birch', 'low'], [1396, 1432, 'mixed', '-'],
      [1432, 1496, 'scrub', 'mixed'], [1496, 1543, 'mixed', '-'], [1543, 1596, 'mixed', 'birch'],
      [1596, 1614, 'mixed', '-'], [1614, 1651, 'mixed', 'mixed'], [1651, 1668, '-', 'fir'],
      [1668, 1693, 'fir', 'mixed'], [1693, 1718, '-', 'fir'], [1718, 1737, 'scrub', '-'],
      [1737, 1815, 'fir', 'mixed'], [1815, 1883, 'mixed', 'fir'], [1883, 1967, 'mixed', 'mixed'],
      [1967, 1984, 'scrub', 'fir'], [1984, 2006, 'low', 'mixed'], [2006, 2067, 'birch', 'mixed'],
      [2067, 2089, '-', 'mixed'], [2089, 2141, 'fir', 'mixed'], [2141, 2182, 'mixed', 'low'],
      [2182, 2205, 'scrub', '-'],
    ],
  },
  {
    id: 104, name: 'Shore Road', first: [615296.17, 5086948], kind: 2, length: 3876.73,
    edges: [
      // South from the map gate. Retain the two-storey house and the low home on opposite sides.
      [135, 160, 'mixed', '-'], [170, 244, '-', 'mixed'], [255, 366, 'mixed', 'fir'],
      [366, 390, 'scrub', 'low'], [399, 421, '-', 'low'], [440, 474, '-', 'mixed'],
      [479, 537, 'mixed', 'scrub'], [537, 797, 'mixed', 'mixed'], [797, 827, 'scrub', 'mixed'],
      [853, 904, 'scrub', 'low'], [907, 968, 'mixed', '-'], [978, 1058, 'mixed', 'mixed'],
      [1058, 1071, 'fir', '-'], [1086, 1151, '-', 'mixed'], [1158, 1191, 'mixed', 'scrub'],
      [1191, 1242, 'birch', '-'], [1242, 1408, 'mixed', 'fir'], [1442, 1496, 'scrub', 'mixed'],
      [1526, 1594, 'scrub', 'mixed'], [1594, 1611, '-', 'mixed'], [1649, 1719, 'mixed', 'birch'],
      [1719, 1766, 'scrub', 'fir'], [1814, 1912, 'scrub', '-'], [1912, 1981, 'mixed', '-'],
      [1993, 2068, 'scrub', 'low'], [2068, 2148, 'fir', 'scrub'], [2148, 2167, 'fir', '-'],
      // The beach and tidal meadow remain open. A small clump marks the return of the woods.
      [2408, 2446, '-', 'fir'], [2464, 2595, '-', 'fir'], [2619, 2679, '-', 'mixed'],
      [2704, 2743, 'scrub', 'fir'], [2743, 2787, 'mixed', 'mixed'],
      [2812, 2825, '-', 'fir'], [2849, 2919, 'mixed', 'fir'], [2944, 2962, 'mixed', 'scrub'],
      [2993, 3015, 'mixed', 'mixed'], [3039, 3077, 'birch', 'scrub'],
      // Keep clear sight through both sides of the rail trail and across the paired driveways.
      [3129, 3159, 'mixed', 'scrub'], [3162, 3231, 'mixed', 'fir'], [3261, 3387, 'mixed', 'fir'],
      [3387, 3429, '-', 'fir'], [3430, 3578, 'mixed', 'fir'], [3578, 3596, 'mixed', 'birch'],
      [3620, 3655, 'mixed', '-'], [3663, 3699, '-', 'scrub'], [3712, 3744, 'mixed', 'mixed'],
      [3744, 3768, '-', 'mixed'], [3807, 3844, 'mixed', 'mixed'], [3844, 3861, 'scrub', 'birch'],
    ],
    poles: [[120, 3864, 1, 6.2], [1013, 1790, -1, 6.95], [1930, 2173, -1, 6.6]],
  },
  {
    id: 105, name: 'Shore Road', first: [617663.19, 5084614.24], kind: 2, length: 239.65,
    edges: [[16, 83, '-', 'low'], [139, 162, 'scrub', 'birch'], [162, 190, 'scrub', 'mixed'],
      [191, 217, 'low', 'scrub']],
    poles: [[0, 230, -1, 6.2]],
  },
  {
    id: 4, name: 'Austins Lane', first: [620084.71,5080817.54], length: 459.78, kind: 4,
    // The power clearing ends at a line of firs. The upper part of
    // the lane has only the baked canopy, beyond the individual tree tiles.
    edges: [[26,49,'-','fir'], [49,138,'mixed','fir'], [138,194,'fir','mixed'], [194,205,'-','mixed'],
      [205,240,'mixed','birch']],
    poles: [[0,55,1,8.4], [55,300,1,5], [0,91,-1,6]],
  },
  {
    id: 97, name: river, first: [617136.41, 5081411.14], kind: 2, length: 1623.48,
    edges: [
      // The planted yards end at the red porch. Keep the two accesses to the clearing.
      [982, 1053, 'birch', 'mixed'], [1073, 1190, 'birch', 'mixed'], [1190, 1260, 'scrub', 'fir'],
      [1260, 1278, 'scrub', '-'], [1295, 1355, 'scrub', 'mixed'], [1355, 1396, 'birch', 'scrub'],
      [1396, 1437, 'low', '-'], [1441, 1482, 'scrub', 'mixed'], [1482, 1559, 'birch', 'fir'],
      [1559, 1583, '-', 'mixed'], [1583, 1615, 'mixed', 'mixed'],
    ],
    poles: [[980, 1623, 1, 6.2]],
  },
  {
    id: 98, name: river, kind: 3, first: [618703.64, 5081322.48], length: 10422.96,
    edges: [
      [6, 118, 'birch', 'mixed'], [150, 237, 'birch', 'scrub'], [237, 276, '-', 'mixed'], [276, 586, 'birch', 'mixed'],
      [613, 923, 'mixed', 'mixed'], [939, 1060, 'mixed', 'fir'], [1073, 1175, 'birch', 'low'],
      [1185, 1453, 'mixed', 'fir'], [1468, 1494, 'low', 'mixed'], [1494, 1531, '-', 'mixed'], [1531, 1547, 'scrub', 'mixed'], [1558, 1708, 'fir', 'mixed'],
      [1745, 1846, 'low', 'mixed'], [1876, 1963, 'birch', 'scrub'], [1973, 2076, 'birch', 'mixed'],
      [2076, 2122, 'low', 'mixed'], [2122, 2544, 'mixed', 'mixed'], [2544, 2721, 'birch', 'birch'], [2721, 2761, 'birch', 'low'],
      [2795, 2844, 'birch', '-'], [2844, 2955, 'mixed', 'low'], [2966, 3216, 'birch', 'scrub'],
      // The road becomes a muddy two-track. High woods give way to regrowth below the cut.
      [3216, 3635, 'birch', 'mixed'], [3635, 4076, 'mixed', 'mixed'], [4076, 4452, 'fir', 'birch'],
      [4452, 5171, 'birch', 'fir'], [5171, 5240, 'mixed', 'scrub'], [5265, 5554, 'scrub', 'scrub'],
      [5586, 5708, 'scrub', 'scrub'], [5708, 5765, 'low', 'scrub'], [5765, 5972, 'scrub', 'scrub'],
      [5972, 6465, 'mixed', 'scrub'], [6465, 6702, 'fir', 'mixed'], [6702, 6745, '-', 'mixed'],
      [6745, 6980, 'mixed', 'fir'], [6980, 7132, 'fir', 'low'], [7132, 7393, 'birch', 'mixed'],
      [7424, 7502, 'fir', 'mixed'], [7502, 7822, 'mixed', 'low'], [7822, 8063, 'birch', 'fir'],
      [8063, 8290, 'mixed', 'low'], [8317, 8588, 'mixed', 'fir'], [8588, 8785, 'scrub', 'low'],
      [8785, 8807, 'fir', 'low'], [8848, 9005, 'low', 'low'], [9010, 9070, 'scrub', 'low'],
      [9070, 9261, 'low', 'low'], [9283, 9320, 'low', 'fir'], [9320, 9420, 'scrub', 'fir'], [9420, 9874, 'fir', 'fir'],
      [9874, 10065, 'mixed', 'fir'], [10065, 10166, 'scrub', 'mixed'], [10166, 10400, 'mixed', 'fir'],
    ],
    poles: [[0, 624, 1, 5.8], [636, 1540, -1, 5.8], [1094, 1149, 1, 5.8],
      [1540, 2029, 1, 5.8], [2300, 2592, 1, 5.8], [2721, 2780, -1, 5.8], [2790, 2845, 1, 5.8]],
    // Newer open ground on the south bank and around the old logging entrance.
    cut: [[7520, 7775, 'right', 27], [8085, 8255, 'right', 23], [249, 260, 'left', 28],
      [8847, 9260, 'both', 39], [9260, 9308, 'left', 27]],
  },
  {
    id: 99, name: river, kind: 4, first: [628049.31, 5080285.24], length: 4283.62,
    edges: [
      [12, 177, 'mixed', 'fir'], [177, 394, 'mixed', 'scrub'], [394, 607, 'mixed', 'mixed'],
      [631, 842, 'fir', 'scrub'], [858, 1049, 'birch', 'mixed'], [1049, 1352, 'mixed', 'fir'],
      [1352, 1536, 'mixed', 'scrub'], [1573, 1797, 'fir', 'mixed'], [1813, 1894, 'low', 'low'],
      [1934, 2221, 'low', 'mixed'], [2236, 2303, 'scrub', 'low'], [2303, 2420, 'mixed', 'scrub'],
      [2420, 2560, 'scrub', 'mixed'], [2560, 2690, 'birch', 'scrub'], [2690, 2987, 'birch', 'birch'],
      [2987, 3174, 'birch', 'low'], [3174, 3330, 'birch', 'birch'], [3330, 3422, 'mixed', 'fir'],
      [3422, 3493, 'scrub', 'scrub'], [3493, 3550, 'birch', 'mixed'], [3585, 3685, 'birch', 'mixed'],
      [3720, 3775, 'mixed', 'scrub'], [3780, 3874, 'fir', '-'], [3890, 4229, 'fir', 'mixed'],
    ],
    cut: [[1814, 1905, 'both', 33], [1916, 2205, 'left', 38], [3014, 3164, 'right', 22]],
  },
  {
    id: 995, name: flyer, kind: 5, first: [617355.38,5083425.08], length: 1220.16, dense: true,
    edges: [[6,21,'low','mixed'], [21,49,'mixed','fir'], [49,98,'scrub','mixed'], [98,155,'mixed','birch']],
  },
  {
    id: 998, name: flyer, kind: 5, first: [617479.01,5083665.74], length: 922.04, dense: true,
    // Low growth beside the causeway. Keep the entire lawn open until the trail boards.
    edges: [[9,40,'low','-'], [43,52,'low','low'], [120,147,'birch','mixed'], [147,208,'mixed','mixed']],
  },
  {
    id: 1000, name: flyer, kind: 5, first: [617477.83,5083662.55], length: 270.82, dense: true,
    // A marsh to the west, a conifer break and a garden on the inside of the loop.
    edges: [
      [6,40,'low','low'], [41,48,'scrub','low'], [48,78,'mixed','low'], [79,91,'fir','low'],
      [91,124,'-','low'], [124,151,'mixed','birch'], [151,188,'mixed','fir'],
      [188,198,'scrub','fir'], [198,212,'scrub','mixed'], [212,249,'fir','fir'], [249,261,'mixed','scrub'],
    ],
  },
];

type Box = [number, number, number, number];
// Check the crowns against *all* roads, including unnamed accesses across the ditch.
// Bucket the new plants so the second pass visits only the segments beside them.
function keepClear(plants: PlantedTree[], roads: readonly Road[], village: Point, lots: number[][], water: Streams | null) {
  const cells = new Map<number, PlantedTree[]>(), blocked = new Set<PlantedTree>();
  const cell = (x: number, z: number) => Math.floor(x / 32) * 65536 + Math.floor(z / 32);
  function reserve(x: number, z: number, u: number, v: number, margin: number, lot = false) {
    const left = Math.min(x, u), right = Math.max(x, u), near = Math.min(z, v), far = Math.max(z, v);
    // Crowns are at most four metres wide on either side of the trunk.
    const pad = margin + 4;
    for (let j = Math.floor((left - pad) / 32); j <= (right + pad) / 32; j++) {
      for (let k = Math.floor((near - pad) / 32); k <= (far + pad) / 32; k++) {
        const row = cells.get(cell(j * 32, k * 32));
        if (!row) continue;
        for (const p of row) {
          const d = lot ? Math.hypot(Math.max(left - p.x, p.x - right, 0), Math.max(near - p.z, p.z - far, 0))
            : segmentDistance(p.x, p.z, x, z, u, v);
          if (d < margin + p.radius) blocked.add(p);
        }
      }
    }
  }
  for (const p of plants) {
    const key = cell(p.x, p.z), row = cells.get(key) ?? [];
    row.push(p);
    cells.set(key, row);
  }
  // Leave a line of sight from the approach lane to both ends of each
  // board. A bush that misses the asphalt can still hide the whole face.
  for (const sign of [...highway19Signs, ...inlandSigns, ...shoreSigns]) {
    if (!sign.exact) continue;
    const x = sign.at[0] - village[0], z = village[1] - sign.at[1];
    const a = sign.bearing * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a);
    const trail = sign.road === 'Judique Flyer Trail';
    const reach = trail ? 14 : 45, side = (trail ? 2.6 : 5.8) * sign.side;
    reserve(x, z, x - reach*sin - side*cos, z + reach*cos - side*sin, (sign.size?.[0] ?? .78) / 2 + .3);
  }
  for (const [x, z, u, v] of lots) reserve(x, z, u, v, .5, true);
  for (const road of roads) {
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1], b = road.pts[i];
      reserve(a[0] - village[0], village[1] - a[1], b[0] - village[0], village[1] - b[1], road.halfWidth + 1.3);
    }
  }
  if (water) {
    // Check every segment. A tributary can be closer than the channel under the deck.
    const s = water.segments;
    for (let i = 0; i < s.length; i += 5) reserve(s[i], s[i+1], s[i+2], s[i+3], s[i+4] + .45);
    for (const p of water.mouths) reserve(p.x, p.z, p.x, p.z, p.dia * .5 + .7, true);
  }
  return plants.filter(p => !blocked.has(p));
}

// Chainage of the channel on each side of a bridge, sampled 10, 14, 18 and 22 m from the centre line.
// The bends are different at each abutment. Leave the bed and the stone at the feet of the rails open.
const banks: [id: number, start: Point, length: number, west: number[], east: number[]][] = [
  [26, [628882.4, 5074852.46], 15.12, [16, 20, 23, 25], [5, 2, 0, -2]],
  [46, [618174.52, 5074274.25], 24.58, [13, 15, 16, 17], [6, 4, 3, 1]],
  [47, [617557.9, 5078459.96], 15.09, [13, 13, 14, 14], [4, 0, -6, -10]],
  [48, [617104.62, 5079695.36], 21.58, [13, 13, 13, 13], [9, 10, 8, 4]],
  [44, [617177.21, 5080885.84], 16.16, [9, 12, 14, 17], [9, 10, 11, 11]],
  [45, [617954.43, 5085877.89], 29.15, [20, 20, 19, 19], [22, 23, 23, 23]],
];

function lineBanks(plants: PlantedTree[], roads: readonly Road[], village: Point) {
  for (const [id, start, length, west, east] of banks) {
    const hill = id === 26;
    const r = roads.find(p => p.id === id && p.bridge && p.pts.length > 1 &&
      (hill ? p.name === 'Glendale Mountain Road' && p.kind === 2 && p.halfWidth === 3 :
        p.name === 'Highway 19' && p.kind === 1 && p.halfWidth === 3.6));
    if (!r || Math.hypot(r.pts[0][0] - start[0], r.pts[0][1] - start[1]) > .1 ||
        Math.abs(roadLength(r) - length) > .1) continue;
    const [e,n] = r.pts.at(-1)!, u = (e-start[0])/length, v = (n-start[1])/length;
    const random = seeded(371*id);
    for (const side of [-1,1]) for (const [j,mid] of (side < 0 ? west : east).entries()) {
      for (const shore of [-1,1]) {
        const m = mid + shore * (5.9 + random()), d = side * (10 + j*4);
        const point = (s: number, t: number) => ({
          x: start[0] + u*s + v*t - village[0], z: village[1] - start[1] - v*s + u*t,
        });
        const seed = Math.floor(random()*256);
        plants.push({ ...point(m,d), height: 3.3 + random()*1.7, radius: 2.53,
          kind: 4, seed, yard:true, colour: 0x567440 });
        if (j === 0 || (id === 44 && side < 0) || (id === 48 && side > 0 && shore > 0)) continue;
        const spruce = random() < (hill ? .18 : .57);
        plants.push({ ...point(m+shore*3.8, d+side*1.34), height: 9.2 + random()*4.1, radius: spruce ? 2.34 : 3.2,
          kind: spruce ? 0 : 2, seed, yard:true, colour: spruce ? 0x44644e : 0x7e974e });
      }
    }
  }
}

export function judiqueVerges(roads: readonly Road[], village: Point, lots: number[][], water: Streams | null = null) {
  const plants: PlantedTree[] = [], clear: Box[] = [];
  // At the marsh the old line crosses the inside of the curve. Check both
  // paths for clearance, but measure the tree offsets from the restored bend.
  const bend = flyerBend(roads, village);
  const curve = bend && { ...bend.road, pts: bend.pts };
  for (const section of sections) {
    const road = section.id === 1000 ? curve : roads.find(r => r.id === section.id);
    if (!road || road.name !== section.name || road.kind !== section.kind || !road.pts.length || road.bridge
      || Math.hypot(road.pts[0][0] - section.first[0], road.pts[0][1] - section.first[1]) > .1
      || (road.name === flyer && road.halfWidth !== 1.6) || Math.abs(roadLength(road) - section.length) > .2) continue;
    // railPoint uses a downward Z axis. These points are still eastings and northings.
    const at = (m: number, right: number) => {
      const point = railPoint(road, m, -right);
      return { x: point.x - village[0], z: village[1] - point.z };
    };
    for (const [start, end, side, depth] of section.cut ?? []) {
      for (let m = start; m <= end; m += 12) {
        const { x, z } = at(m, side === 'both' ? 0 : (side === 'left' ? -1 : 1) * depth * .62);
        const r = side === 'both' ? depth * .8 : depth * .41;
        clear.push([x - r, z - r, x + r, z + r]);
      }
    }
    // On the recent cuts the bare treeline is well back from the road.
    // Short alders and groups of young fir still break the open ground.
    if (section.name === river) for (const [start, end, side, depth] of section.cut ?? []) {
      if (end - start < 50) continue;
      const random = seeded(section.id*100000+start);
      for (const sign of [-1,1]) {
        if (side !== 'both' && (side === 'left') !== (sign === -1)) continue;
        for (let m=start+3; m<end; m+=5+random()*5) {
          const d = 8.5 + random()*(depth*.78-8.5);
          for (let i=0; i<3; i++) {
            const fir = i === 2 && random() < .42, seed = Math.floor(random()*256);
            const height = fir ? 2.2 + random()*2.7 : 1.05 + random()*1.35;
            plants.push({ ...at(m+i*1.85, sign*(d+random()*4)), height,
              radius:height*(fir ? .26 : .88), kind:fir ? 0 : 4, seed, yard:true,
              colour: fir ? 0x4d694c : seed%2 ? 0x8c8948 : 0x676e37 });
          }
        }
      }
    }
    if (road === curve) {
      // The windbreak runs across the field to the road, not along the path.
      const random = seeded(3612);
      for (let d = 11; d <= 41; d += 3.35) {
        plants.push({ ...at(45 + random() * .85, -d), height: 6.4 + random() * 2.6,
          radius: 1.59, kind: 0, seed: Math.floor(random() * 256), yard: true, colour: 0x526748 });
      }
    }
    for (const [start, end, left, right] of section.edges) {
      for (const side of [-1, 1]) {
        const cover = side < 0 ? left : right;
        if (cover === '-') continue;
        const random = seeded(road.id * 100000 + start * 2 + side);
        if (cover === 'spruceRow') {
          // A planted windbreak has a common setback, with daylight at its ends.
          const offset = road.id === 34 ? 16 : 13.4;
          for (let m = start + 1; m < end; m += 3.2 + random() * 1.5) {
            const height = 8.5 + random() * 4.3;
            plants.push({ ...at(m, side * (offset + random() * 1.3)), height, radius: height * .225,
              kind: 0, seed: Math.floor(random() * 256), yard: true, colour: 0x49674e });
          }
          continue;
        }
        if (road.name === flyer && cover === 'low') {
          // Short brush stays on the crown of the causeway, out of the salt pools.
          for (let m = start + 1; m < end; m += 1.8 + random() * 4.3) {
            const seed = Math.floor(random() * 256);
            plants.push({ ...at(m, side * (4.29 + random() * .72)), height: .59 + random() * .97,
              radius: .94 + random() * .4, kind: 4, seed, yard: true, colour: [0x59733e, 0x70853e, 0x808d43][seed % 3] });
          }
          continue;
        }
        const short = cover === 'low', regrowth = cover === 'scrub';
        const fir = cover === 'fir' ? .88 : cover === 'birch' ? .12 : .49;
        const dense = section.dense && !short;
        for (let m = start + random() * 3; m < end; m += dense ? 2.3 + random() * 2 : (short ? 6 : 3.2) + random() * 4) {
          const height = short ? .95 + random() * 1.4 : (dense ? 2.9 : regrowth ? 2.5 : 1.9) + random() * 2.3;
          const radius = Math.min(3.7, height * (.65 + random() * .26));
          const line = section.poles?.find(([a, b, s]) => side === s && a <= m && m <= b);
          const d = radius + Math.max(road.halfWidth + 1.55 + random() * 2.65, (line?.[3] ?? 0) + 1.4);
          const seed = Math.floor(random() * 256);
          plants.push({ ...at(m, side * d), height, radius, kind: 4, seed, yard: true,
            colour: [0x59733e, 0x778843, 0x809346, 0x576c39, 0x697f4e][seed % 5] });
          if (short || random() > (regrowth ? .32 : .74)) continue;
          const needle = random() < fir, h = (regrowth ? 4 : 7.5) + random() * (regrowth ? 3.3 : 6.8);
          const crown = Math.min(3.9, h * (needle ? .215 : .32));
          const along = m + random() * 3;
          const setback = Math.max(d + 1.7 + random() * 3.4, (line?.[3] ?? 0) + 1.4 + crown);
          plants.push({ ...at(along, side * setback), height: h, radius: crown, kind: needle ? 0 : 2, seed, yard: true,
            colour: needle ? (seed % 2 ? 0x536f58 : 0x516e4d) : (seed % 2 ? 0x91a65c : 0x789246) });
        }
      }
    }
  }
  lineBanks(plants, roads, village);
  return { planting: keepClear(plants, curve ? [...roads, curve] : roads, village, lots, water), clear };
}
