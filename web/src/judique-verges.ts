// The narrow edge of the wood, below the crowns in the land survey.
// Stations follow the mapped direction. Gaps leave fields, drives, bridges and the quarry mouths open.
import { highway19Signs, inlandSigns, shoreSigns } from './judique-guides';
import { railPoint, roadLength } from './guardrail-rules';
import type { Road } from './roads';
import type { PlantedTree } from './trees';
import { seeded } from './yard-kit';
import { segmentDistance } from './yard-props-rules';

type Point = [number, number];
type Cover = 'fir' | 'mixed' | 'birch' | 'scrub' | 'low' | '-';
type Edge = [from: number, to: number, left: Cover, right: Cover];
type Cutting = [from: number, to: number, side: 'left' | 'right' | 'both', depth: number];
interface Section {
  id: number; name: string; kind: number; first: Point; length: number;
  edges: Edge[];
  cut?: Cutting[];
  // Service line by station and side. Keep the crown behind the crossarms.
  poles?: [from: number, to: number, side: number, offset: number][];
}
const river = 'River Denys Road';
const sections: Section[] = [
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
      [914, 1092, 'fir', '-'], [1092, 1194, 'mixed', '-'], [1195, 1255, '-', 'low'],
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
      [6, 118, 'birch', 'mixed'], [150, 212, 'birch', 'scrub'], [247, 586, 'birch', 'mixed'],
      [613, 923, 'mixed', 'mixed'], [939, 1060, 'mixed', 'fir'], [1073, 1175, 'birch', 'low'],
      [1185, 1453, 'mixed', 'fir'], [1460, 1547, 'low', 'mixed'], [1558, 1708, 'fir', 'mixed'],
      [1745, 1846, 'low', 'mixed'], [1876, 1963, 'birch', 'scrub'], [1973, 2104, 'birch', 'mixed'],
      [2104, 2544, 'mixed', 'mixed'], [2544, 2721, 'birch', 'birch'], [2721, 2761, 'birch', 'low'],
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
      [9227, 9262, 'low', 'fir'], [9282, 9420, 'scrub', 'fir'], [9420, 9874, 'fir', 'fir'],
      [9874, 10065, 'mixed', 'fir'], [10065, 10166, 'scrub', 'mixed'], [10166, 10400, 'mixed', 'fir'],
    ],
    poles: [[0, 624, 1, 5.8], [636, 1540, -1, 5.8], [1094, 1149, 1, 5.8],
      [1540, 2029, 1, 5.8], [2300, 2592, 1, 5.8], [2721, 2780, -1, 5.8], [2790, 2845, 1, 5.8]],
    // Newer open ground on the south bank and around the old logging entrance.
    cut: [[7520, 7775, 'right', 27], [8085, 8255, 'right', 23], [8847, 9221, 'both', 42]],
  },
  {
    id: 99, name: river, kind: 4, first: [628049.31, 5080285.24], length: 4283.62,
    edges: [
      [12, 177, 'mixed', 'fir'], [177, 394, 'mixed', 'scrub'], [394, 607, 'mixed', 'mixed'],
      [631, 842, 'fir', 'scrub'], [858, 1049, 'birch', 'mixed'], [1049, 1352, 'mixed', 'fir'],
      [1352, 1536, 'mixed', 'scrub'], [1573, 1797, 'fir', 'mixed'], [1813, 1894, 'low', 'low'],
      [1934, 2206, 'low', 'mixed'], [2236, 2303, 'scrub', 'low'], [2303, 2420, 'mixed', 'scrub'],
      [2420, 2560, 'scrub', 'mixed'], [2560, 2690, 'birch', 'scrub'], [2690, 2987, 'birch', 'birch'],
      [2987, 3174, 'birch', 'low'], [3174, 3330, 'birch', 'birch'], [3330, 3422, 'mixed', 'fir'],
      [3422, 3493, 'scrub', 'scrub'], [3493, 3550, 'birch', 'mixed'], [3585, 3685, 'birch', 'mixed'],
      [3720, 3775, 'mixed', 'scrub'], [3780, 3874, 'fir', '-'], [3890, 4229, 'fir', 'mixed'],
    ],
    cut: [[1814, 1905, 'both', 33], [1916, 2185, 'left', 37], [3014, 3152, 'right', 19]],
  },
];

type Box = [number, number, number, number];
// Check the crowns against *all* roads, including unnamed accesses across the ditch.
// Bucket the new plants so the second pass visits only the segments beside them.
function keepClear(plants: PlantedTree[], roads: readonly Road[], village: Point, lots: number[][]) {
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
  return plants.filter(p => !blocked.has(p));
}

export function judiqueVerges(roads: readonly Road[], village: Point, lots: number[][]) {
  const plants: PlantedTree[] = [], clear: Box[] = [];
  for (const section of sections) {
    const road = roads.find(r => r.id === section.id);
    if (!road || road.name !== section.name || road.kind !== section.kind || !road.pts.length || road.bridge
      || Math.hypot(road.pts[0][0] - section.first[0], road.pts[0][1] - section.first[1]) > .1
      || Math.abs(roadLength(road) - section.length) > .2) continue;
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
    for (const [start, end, left, right] of section.edges) {
      for (const side of [-1, 1]) {
        const cover = side < 0 ? left : right;
        if (cover === '-') continue;
        const random = seeded(road.id * 100000 + start * 2 + side);
        const short = cover === 'low', regrowth = cover === 'scrub';
        const fir = cover === 'fir' ? .88 : cover === 'birch' ? .12 : .49;
        for (let m = start + random() * 3; m < end; m += (short ? 6 : 3.2) + random() * 4) {
          const height = short ? .95 + random() * 1.4 : (regrowth ? 2.5 : 1.9) + random() * 2.3;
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
  return { planting: keepClear(plants, roads, village, lots), clear };
}
