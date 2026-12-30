import type { Point, Street } from './hawkesbury-survey';

export type MappedPole = { wireHeading?: number; x: number; y: number; heading: number; road: number; n: number; light: boolean; transformer: boolean };
type Post = [station: number, right: number, light?: boolean, transformer?: boolean, heading?: number, wireHeading?:number];
type Support = Omit<MappedPole, 'road' | 'n'>;
type Anchor = { source: Point; position: Point };
export type Span = { from: Anchor; to: Anchor; supports: Support[] };

// The first two distances identify observed poles already in the map.
// Between them are the additional supports visible along the street.
// Keep the posts on Bernard and Prince outside the cemetery boundaries.
const measured: Record<string, [start: number, end: number, ...posts: Post[]][]> = {
  'Crandall Drive': [
    [29.86,82,[52.57,8.15,true,true,undefined,260]],
  ],
  'Straitview Street': [
    [38.95,126.37,[80.24,-5.29,false,false,148.8]],
  ],
  'Bourinot Drive': [
    [31.07,75.11,[49.03,6.18,false,true]],
    [75.11,145.88,[113.47,4.61]],
    [145.88,192.69,[174.6,5.26]],
    [192.69,259.2,[221.71,3.99]],
  ],
  'Embree Island Road': [
    [28.4,85.02,[46.76,-7.1],[63.64,-5.46,true]],
    [85.02,152.4,[121.11,-4.67]],
    [152.4,224.36,[171.77,-6.31],[184.17,-7.11,true]],
    [224.36,261.3,[226,-7.01]],
    [261.3,347.4,[285.77,-6.48],[308.9,-5.51,true],[335.91,-5.45]],
    [347.4,419.12,[378.67,9.07]],
  ],
  'Queen Street Extension': [
    [301.8,385.56,[356.06,15.94]],
  ],
  'Embree Street': [
    [132.16,217.48,[179.71,6.02,true]],
  ],
  'MacIntosh Ave': [
    [238.1,322.8,[270.2,-13.9,true]],
    [322.8,406.1,[356.6,-12.3,true]],
    [406.1,463.1,[431.9,-11.8]],
    [463.1,493.4,[478.4,-8.1]],
  ],
  'MacInnis Road': [
    [191.2,278.6,[248.6,-9.1,true,true]],
  ],
  'Unity Drive': [
    [83.7,182.8,[129.3,6.2]],
  ],
  'Malcolm Ave': [
    [9.32,109.69,[40.06,7.06],[63.96,7.38,true,true]],
  ],
  'Hiram Street': [
    [286.32,388.37,[332.7,-7.52,true]],
  ],
  'Bernard Street': [
    [307.83, 398.8, [344.1, 6.36]],
    [503.26, 603.12, [569.3, 7.3, true, true]],
  ],
  'Church Street': [
    [316, 422, [364.5, 6.1]],
    [710, 791.1, [752.8, 6.2]],
  ],
  'Granville Street': [
    [444, 528, [489.7, 6.97]],
    [575, 743, [616, 6.32], [646.6, 6.9], [707.9, 6.48]],
    [1015, 1108, [1063.7, -6.65]],
    [1821.4, 1929, [1859.4, 6.88], [1897.7, 5.61]],
  ],
  'Macdonald Street': [
    [24.91, 72.07, [45.12, 3.27]],
    [72.07, 144.75, [128.55, -6.91]],
    [144.75, 201.47, [164.39, -6.93]],
    [201.47, 275.38, [234.69, -6.71, false, true]],
    [317.56, 386.72, [352.08, 5.49, false, true]],
  ],
  'Charles MacLean Road': [
    [115.32,197.82,[164.06,-7.63,true]],
  ],
  'Hilltop Drive': [
    [522.5,612.59,[567.7,-12.7]],
  ],
  'MacKenzie Crt': [
    [74.81,167.11,[120.18,-7.29,true]],
  ],
  'MacQuarrie Drive Extension': [
    [243.31, 351, [292.8, -11.5, true]],
  ],
  'MacSween Street': [
    [236, 342.62, [274.59, 5.36, true]],
    [609, 750, [678.65, -11.46]],
    [780, 862, [821.8, -8.6]],
  ],
  'Napean Street': [
    [587.85, 675, [629.6, 6.64]],
    [706.35, 809, [750.6, 6.4, true]],
  ],
  'Sydney Road': [
    [110.1,184.05,[134.48,6.34,true]],
    [184.05,255.62,[224.19,7.19,true]],
    [255.62,314.93,[277.15,7.24,true]],
    // This run crosses the road and turns twice. Align the heads
    // with the wires, so the outer conductors clear the posts.
    [552.88,644.19,[586.36,-13.98,false,false,96.4],[578.38,7.18,false,false,98.6],
      [620.83,10.74,true,false,53]],
  ],
  'Prince Street': [
    [486, 610, [552.69, 7.12]],
    [642, 750.5, [674.7, 6.54]],
    [946, 1030, [980.8, 6.78]],
    [1099, 1205, [1168.12, 7.9]],
  ],
  'Queen Street': [
    [260, 355, [300, -10.7]],
    [809.64, 924.3, [883.4, -13.1, false, true]],
  ],
};

export function collectSpans(spans: Span[], street: Street, point: (station: number, right: number) => Point) {
  const anchor = (station: number): Anchor | undefined => {
    const matches = street.poles?.filter(p => p[2] === station);
    if (matches?.length !== 1) return;
    const [e, n, m, right] = matches[0];
    return { source: [e, n], position: point(m, right) };
  };
  for (const [a, b, ...posts] of measured[street.name] ?? []) {
    const from = anchor(a), to = anchor(b);
    if (!from || !to) continue;
    const supports = posts.map(([station, right, light = false, transformer = false, surveyedHeading, wireHeading]) => {
      const [x, y] = point(station, right), [e, n] = point(station, 0);
      // The unlit supports on Bourinot carry the crossarms across
      // the span. Facing them towards the road puts a wire in the trunk.
      const heading = surveyedHeading ?? (street.name==='Bourinot Drive'
        ? Math.atan2(to.position[0]-from.position[0],to.position[1]-from.position[1])*180/Math.PI
        : Math.atan2(e - x, n - y) * 180 / Math.PI);
      return { x, y, heading, light, transformer, ...(wireHeading===undefined ? {} : {wireHeading}) };
    });
    spans.push({ from, to, supports });
  }
}

/** Keep every original pole index and service key. Props sorts the run by n
 * before building the wires, so only new supports need intermediate numbers. */
export function addSupports(spans: Span[], poles: readonly MappedPole[],
  moves: readonly { index: number; to: readonly number[] }[],
  skip: (e: number, n: number, road: number) => boolean) {
  const moved = new Map(moves.map(m => [m.index, m.to]));
  function anchor({ source, position }: Anchor) {
    let found: MappedPole | undefined;
    for (let i = 0; i < poles.length; i++) {
      const p = poles[i];
      if (Math.abs(p.x - source[0]) > .01 || Math.abs(p.y - source[1]) > .01) continue;
      const q = moved.get(i);
      if (found || !q || Math.hypot(q[0] - position[0], q[1] - position[1]) > .01) return;
      if (skip(p.x, p.y, p.road) || skip(q[0], q[1], p.road)) return;
      found = p;
    }
    return found;
  }
  const result = [...poles];
  for (const { from, to, supports } of spans) {
    const a = anchor(from), b = anchor(to);
    if (!a || !b || a.road !== b.road || Math.abs(a.n - b.n) !== 1) continue;
    const road = a.road;
    const low = Math.min(a.n, b.n), high = Math.max(a.n, b.n);
    if (result.some(p => p !== a && p !== b && p.road === road && p.n >= low && p.n <= high)) continue;
    const chain = [from.position, ...supports.map(p => [p.x, p.y]), to.position];
    if (chain.some(([x,y], i) => i > 0 && Math.hypot(x - chain[i-1][0], y - chain[i-1][1]) > 80)) continue;
    if (supports.some(p => skip(p.x, p.y, road) || result.some((q, i) => {
      const at = moved.get(i);
      return Math.hypot(p.x - (at?.[0] ?? q.x), p.y - (at?.[1] ?? q.y)) < 2;
    }))) continue;
    for (const [i, p] of supports.entries()) {
      result.push({ ...p, road, n: a.n + (b.n - a.n) * (i + 1) / (supports.length + 1) });
    }
  }
  return result;
}

interface Connection {
  building: number; road: number; n: number; x: number; y: number; height: number;
  ground: number | null; groundX: number; groundY: number;
}
type House = Pick<import('./buildings').Building, 'id'|'x'|'y'|'length'|'width'|'axisDeg'|'floorGround'|'ground'|'eave'|'buildingId'>;

// The old leads ran through the next building after a roof or a pole moved.
// Match the house terminal and both pole positions before using the clear path.
// A sign pair selects a different corner in the drawn building's local frame.
// A two-wing house has one old drop anchor and a separate drawn wall.
type Wing=[oldSite:Point, wall:Point, length:number, width:number, angle:number];
const routes: [id: number, terminal: Point, from: Point, to: Point, corner?: Point, clearance?: number, wing?:Wing][] = [
  [207, [629205.11, 5052160.98], [629173.88, 5052151.84], [629221.40, 5052134.12], [1, -1]],
  [209, [629143.31, 5052090.94], [629128.77, 5052032.17], [629156.38, 5052079.33]],
  [229, [628701.25, 5052168.66], [628719.88, 5052174.99], [628702.47, 5052138.20], [-1, 1]],
  [243, [629014.77, 5052161.06], [629038.16, 5052159.42], [629038.16, 5052159.42], [1, 1]],
  [255, [629061.04, 5052076.31], [629019.51, 5052066.23], [629083.00, 5052087.05]],
  [263, [629122.45, 5052049.37], [629070.71, 5052041.27], [629128.77, 5052032.17]],
  [285, [627984.66, 5052511.09], [627949.78, 5052524.74], [627990.02, 5052562.91]],
  [305, [629043.16, 5052124.50], [629060.24, 5052168.31], [629083.00, 5052087.05], [-1, 1]],
  [306, [629198.00, 5052148.77], [629173.88, 5052151.84], [629221.40, 5052134.12], [1, -1]],
  [308, [629293.40, 5051942.89], [629258.15, 5051945.02], [629293.57, 5051967.52]],
  [328, [629005.26, 5052152.13], [629038.16, 5052159.42], [628966.80, 5052162.86], [-1, -1]],
  [336, [629298.11, 5052107.73], [629292.93, 5052070.72], [629260.09, 5052110.12], [-1, 1]],
  [339, [628786.81, 5052221.99], [628737.67, 5052213.28], [628764.02, 5052238.91]],
  [340, [629070.04, 5052085.79], [629019.51, 5052066.23], [629083.00, 5052087.05]],
  [350, [628818.23, 5052284.12], [628779.17, 5052270.05], [628779.17, 5052270.05], [-1, -1]],
  [353, [629169.24, 5052088.24], [629128.77, 5052032.17], [629156.38, 5052079.33]],
  [379, [629309.39, 5052092.85], [629292.93, 5052070.72], [629260.09, 5052110.12]],
  [387, [628638.09, 5051951.41], [628620.11, 5051945.03], [628629.42, 5051962.97], [-1, -1]],
  [391, [628698.70, 5052183.39], [628668.22, 5052242.28], [628719.88, 5052174.99]],
  [395, [629168.03, 5052040.38], [629121.80, 5052017.55], [629144.65, 5052058.26], [-1, -1]],
  [406, [629256.15, 5051979.18], [629293.57, 5051967.52], [629258.15, 5051945.02]],
  [409, [629233.51, 5052012.38], [629213.84, 5052043.51], [629229.20, 5051955.66], [-1, 1]],
  [423, [629070.23, 5052122.12], [629081.05, 5052162.49], [629083.00, 5052087.05], [1, 1]],
  // The leads used to dip under the bank above Charles MacLean Road.
  [437, [626514.11, 5054501.22], [626484.74, 5054469.99], [626460.72, 5054512.79], [-1,-1]],
  [438, [626520.30, 5054498.39], [626484.74, 5054469.99], [626508.45, 5054427.96], [1,1]],
  // Reach the rear corners from Summit, clear of the bungalow behind them.
  [651, [628834.59, 5052733.05], [628805.38, 5052788.74], [628874.68, 5052768.52]],
  // The wire approaches the deep overhang at an angle.
  [652, [628852.55,5052740.32], [628874.68,5052768.52], [628874.68,5052768.52], [1,-1], .42],
  [671, [627810.00, 5052355.58], [627826.13, 5052389.89], [627826.13, 5052389.89], [-1, 1]],
  [736, [627836.11, 5052721.62], [627808.85, 5052771.87], [627858.34, 5052703.80]],
  [802, [628112.25, 5052612.98], [628122.38, 5052586.43], [628103.42, 5052639.09], [-1, -1]],
  [831, [627503.27, 5052891.22], [627533.76, 5052845.42], [627553.23, 5052903.19]],
  [1057, [628712.77, 5052260.90], [628668.22, 5052242.28], [628708.65, 5052223.35]],
  [1065, [628755.22, 5052312.96], [628779.17, 5052270.05], [628771.53, 5052309.95]],
  // Reach the near corners around the two lower Reynolds junctions.
  [1086, [628412.60,5052206.42], [628414.23,5052176.77], [628383.56,5052191.07], [-1,1]],
  [1087, [628381.81,5052223.32], [628324.10,5052219.35], [628383.56,5052191.07], [1,1]],
  [1089, [628370.86,5052170.13], [628332.82,5052192.74], [628383.56,5052191.07], [-1,-1]],
  [1106, [628542.67,5052410.91], [628571.40,5052392.62], [628516.88,5052363.37], [1,1]],
  [1126, [628296.39,5052258.52], [628294.72,5052231.88], [628267.72,5052286.57], [-1,-1]],
  [1131, [628337.69,5052183.54], [628332.82,5052192.74], [628332.82,5052192.74], [1,-1], .12],
  [1136, [628247.00,5052084.89], [628277.07,5052075.61], [628266.42,5052094.50], [1,1]],
  [1117, [628385.34, 5052480.19], [628340.82, 5052510.84], [628384.73, 5052489.84]],
  [1118, [628418.17, 5052453.31], [628439.61, 5052456.53], [628384.73, 5052489.84], [-1, -1]],
  [1124, [628372.59, 5052250.38], [628324.10, 5052219.35], [628348.26, 5052257.08]],
  // At the low pair beyond the yellow house on Granville, take both
  // leads from the pole by the hipped roof. The yellow house uses the
  // intermediate pole instead of a diagonal across two front yards.
  [1144, [628355.00,5052049.24], [628288.62,5052084.05], [628357.57,5052051.43], [1,-1], .48],
  [1145, [628360.89,5052041.86], [628288.62,5052084.05], [628385.94,5052037.76], [1,-1], .48],
  [1146, [628375.70,5052031.78], [628288.62,5052084.05], [628385.94,5052037.76], [1,-1], .48],
  [1177, [627902.79, 5052432.50], [627865.39, 5052434.10], [627918.44, 5052435.52], [1, -1]],
  [1200, [628020.21, 5052309.37], [628011.10, 5052358.76], [627987.96, 5052315.52]],
  [1203, [628067.93, 5052329.44], [628010.92, 5052367.76], [628076.43, 5052334.11]],
  [1216, [627914.14, 5052708.12], [627858.34, 5052703.80], [627858.34, 5052703.80], [1, 1]],
  [1264, [627387.53, 5053142.60], [627382.70, 5053161.87], [627413.02, 5053113.61], [1, -1]],
  [1293, [627714.12, 5052898.03], [627736.42, 5052879.02], [627697.14, 5052932.08]],
  [1305, [627762.59, 5052987.13], [627803.96, 5053017.50], [627743.13, 5052986.50]],
  // Use the near gable on MacQuarrie instead of passing through
  // the neighbour's upper floor. Two leads come across from Langley.
  [1364,[627964.81,5053252.81],[628019.42,5053271.46],[627910.22,5053266.54],[-1,-1],.48],
  [1371,[627942.70,5053329.24],[627969.83,5053308.67],[627979.26,5053333.23],[1,-1],.48],
  [1373,[627982.74,5053355.17],[627979.26,5053333.23],[627979.26,5053333.23],[-1,1],.48],
  [1379,[628042.00,5053268.29],[628053.23,5053224.04],[628019.42,5053271.46],[-1,1],.48],
  [1400, [628079.47, 5053153.51], [628127.33, 5053178.81], [628038.21, 5053173.11], [-1, 1]],
  [1408, [628119.80, 5053203.50], [628092.26, 5053212.45], [628127.33, 5053178.81], [1, 1]],
  [1484, [627761.25, 5053565.04], [627730.42, 5053536.48], [627730.42, 5053536.48], [1, 1]],
  // On the bend and the court, take the near corner from the moved
  // pole. The old connections passed through neighbouring houses.
  [1400,[628069.32,5053146.09],[628127.33,5053178.81],[628006.34,5053169.97],[-1,1],.48],
  [1406,[628060.73,5053171.47],[628006.34,5053169.97],[628049.63,5053181.00],[-1,-1],.48],
  [1410,[628032.50,5053199.08],[628057.33,5053217.48],[628049.63,5053181.00],[1,1],.48],
  [1411,[628003.11,5053178.06],[628008.12,5053151.75],[628006.34,5053169.97],[-1,1],.48],
  [1412,[628003.30,5053175.78],[628008.12,5053151.75],[628006.34,5053169.97],[1,1],.48],
  [1416,[627982.38,5053160.47],[627960.15,5053109.37],[628008.12,5053151.75],[-1,1],.48,
    [[627983.93,5053164.77],[627974.76,5053166.71],17.61,8.78,54]],
  [1418,[627956.00,5053100.57],[627993.77,5053075.75],[627960.15,5053109.37],[-1,-1],.48],
  [1421,[627961.52,5053081.47],[627993.77,5053075.75],[627960.15,5053109.37],[-1,-1],.48],
  [1427,[628043.33,5053009.05],[628069.77,5052984.90],[628055.91,5053034.17],[1,-1],.48],
  [1428,[628064.12,5053038.64],[628031.28,5053050.66],[628055.91,5053034.17],[1,1],.48],
  // Keep the drops beneath the eaves, and connect the far house
  // to the pole on Prince instead of running through the duplex.
  [1233,[627727.94,5052751.76],[627738.42,5052748.83],[627738.42,5052748.83],[1,-1],.61],
  [1235,[627761.6,5052774.18],[627774.44,5052775.06],[627774.44,5052775.06],[1,-1],.52],
  [1241,[627721.71,5052812.44],[627684.19,5052819.61],[627684.19,5052819.61],[-1,1],.58],
  [1243,[627739.76,5052845.13],[627684.19,5052819.61],[627764.51,5052837.69],[1,-1],.57,
    [[627744.07,5052842.28],[627746.45,5052848.18],16.3,7.45,143]],
  // The two corner lots on Prince are fed from Prince. Take the next
  // two connections below the eaves clear of the projecting trim.
  [1256,[627415.38,5053217.61],[627473.88,5053205.75],[627401.13,5053230.08],[1,-1],.46],
  [1257,[627430.77,5053212.35],[627473.88,5053205.75],[627437.46,5053244.54],[-1,-1],.46],
  [1258,[627450.73,5053212.58],[627473.88,5053205.75],[627473.88,5053205.75],[1,1],.46],
  [1330,[627474.53,5053220.18],[627473.88,5053205.75],[627473.88,5053205.75],[-1,1],.68],

  // On the Prince bend one service crossed the neighbouring roof
  // and the two shorter ones clipped their own sloping eaves.
  [1321,[627559.34,5053173.09],[627559.72,5053201.39],[627559.72,5053201.39],[-1,-1],.51],
  [1322,[627555.21,5053183.82],[627559.72,5053201.39],[627559.72,5053201.39],[-1,-1],.51],
  [1328,[627513.11,5053258.99],[627537.86,5053270.86],[627537.86,5053270.86],[1,1],.51],
  // Use the post in front of the house instead of spanning the entire hill.
  [1261,[627469.77,5053173.59],[627519.56,5053131.22],[627495.53,5053170.6]],
  [1268,[627478.65,5053159.75],[627519.56,5053131.22],[627495.53,5053170.6]],
  [1269,[627481.02,5053154.42],[627519.56,5053131.22],[627495.53,5053170.6]],
  [1331,[627485.3,5053210.1],[627519.56,5053131.22],[627473.88,5053205.75]],
  [1332,[627499.03,5053185.52],[627519.56,5053131.22],[627495.53,5053170.6]],
  [1333,[627507.58,5053171.12],[627519.56,5053131.22],[627495.53,5053170.6]],
  [1334,[627510.96,5053166.63],[627519.56,5053131.22],[627495.53,5053170.6]],
  [1526, [626901.85, 5053976.78], [626937.79, 5054001.37], [626937.79, 5054001.37], [1, -1]],
  // Bring the lead in below the eave, clear of the projecting trim.
  [568, [628951.04,5052447.90], [628944.79,5052427.11], [628944.79,5052427.11], [1,1], .42],
  [569, [629033.41,5052450.03], [629054.31,5052397.72], [629036.64,5052469.49]],
  [577, [628890.88,5052550.85], [628859.76,5052542.39], [628882.95,5052558.09], [-1,1], .46],
  [1582, [626889.00, 5054809.26], [626853.23, 5054789.06], [626904.01, 5054836.78]],
  [1585, [626929.02, 5054851.83], [626948.89, 5054834.42], [626904.01, 5054836.78]],
  [2429, [627861.71, 5052778.69], [627808.85, 5052771.87], [627848.41, 5052808.56], [-1, 1]],
  [2963, [628052.58, 5052597.68], [628025.61, 5052609.09], [628105.25, 5052550.51], [1, 1]],
];

export function serviceLines(drops: readonly Connection[], poles: readonly MappedPole[],
  moves: readonly { index: number; to: readonly number[] }[], buildings: readonly House[],
  skip: (e: number, n: number, road: number) => boolean) {
  if (!drops.length || !buildings.length || !moves.length) return drops;
  const moved = new Map(moves.map(m => [m.index, m.to]));
  const near = (x: number, y: number, point: Point) => Math.abs(x-point[0]) < .02 && Math.abs(y-point[1]) < .02;
  // A surveyed support can replace its old sidewalk position.
  // Accept one or the other. Two candidates are ambiguous.
  const find = (at: Point) => {
    const other:Point|undefined=near(628092.26,5053212.45,at) ? [628090.16,5053209.57] :
      near(628127.33,5053178.81,at) ? [628125.78,5053180.88] :
      near(628057.33,5053217.48,at) ? [628053.23,5053224.04] : undefined;
    let resolved=at;
    const matched = poles.filter((p,i) => {
      const q = moved.get(i);
      const x=q?.[0]??p.x,y=q?.[1]??p.y;
      if (other && near(x,y,other)) { resolved=other; return true; }
      return near(x,y,at);
    });
    if (matched.length !== 1) return;
    const p = matched[0];
    if (!skip(p.x, p.y, p.road) && !skip(resolved[0], resolved[1], p.road)) return p;
  };
  return drops.map(d => {
    if (d.ground === null) return d;
    const route = routes.find(([id, terminal]) => d.building === id && near(d.x,d.y,terminal));
    if (!route) return d;
    const [id,, from, to, corner, clearance, wing] = route;
    if(wing && !near(d.groundX,d.groundY,wing[0]))return d;
    const wall=buildings.find(b=>b.id===id && (wing || Math.hypot(b.x-d.groundX,b.y-d.groundY)<.25));
    if(!wall)return d;
    if(wing){
      const [,centre,l,w,angle]=wing;
      if(wall.buildingId!==id || !near(wall.x,wall.y,centre) || Math.abs(wall.length-l)>.025 ||
          Math.abs(wall.width-w)>.025 || Math.abs(wall.axisDeg-angle)>.035 ||
          buildings.some(b=>b!==wall && b.id===id))return d;
    }
    // The Ryans lead remains on Ryans whether or not the Bourinot
    // survey moved the original support on the other side of the block.
    const source = find(from) ?? (id===569 ? find([629046.29,5052373.94]) : undefined);
    // On the wider south approach the light is one verge farther west.
    const post = find(to) ?? (id===1124 ? find([628347.50,5052257.42]) : undefined);
    if (!source || source.road !== d.road || source.n !== d.n || !post) return d;
    const line = { ...d, road: post.road, n: post.n };
    if (!corner) return line;
    const u = corner[0] * wall.length / 2, v = corner[1] * wall.width / 2;
    const a = wall.axisDeg * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
    return { ...line, x: wall.x + s*u + c*v, y: wall.y + c*u - s*v,
      ground: wall.floorGround ?? wall.ground, height: clearance === undefined
        ? Math.min(wall.eave, d.height) - .12 : Math.min(d.height, wall.eave - clearance) };
  });
}
