import type { Site } from './terrain';
import type { Mesher, RGB } from './yard-kit';

// The wharf at the end of Mabou Mines Branch: a concrete strip along the boat basin, a gravel lot and a stone
// breakwater. Outlines and heights are from the 1 m elevation models (EPSG:2961, metres); the materials are from
// dash-cam footage.
type Point = readonly [east: number, north: number];
type Place = (e: number, n: number, height: number, az: number) => void;
type Block = (p: { e: number; n: number; az: number; length: number; width: number }) => void;

/** The front of the wharf, from the breakwater leg round to the east end of the solid ground. The water is on the right. */
export const WHARF_EDGE: readonly Point[] = [[618745.5, 5110076], [618771, 5110143.5], [618833, 5110123.6], [618856, 5110119.2]];
// East of the slab the bank steps back behind a small bay.
const BAY: readonly Point[] = [[618857.5, 5110126.2], [618867, 5110127.2], [618874, 5110124], [618879, 5110118]];
// The survey reads the water surface and stray boats as jagged ground. The basin is open water inside this ring.
const BASIN: readonly Point[] = [
  ...WHARF_EDGE, ...BAY, [618883, 5110112], [618889, 5110107], [618889, 5110097], [618874, 5110093], [618850, 5110095],
  [618838, 5110092], [618808, 5110094], [618799, 5110104], [618787, 5110104], [618781, 5110090], [618776, 5110074],
];
const WHARF_LOT: readonly Point[] = [
  [618737.5, 5110076], [618745, 5110092], [618750, 5110110], [618752.5, 5110130], [618756, 5110146], [618764, 5110158],
  [618768, 5110177], [618784, 5110177.5], [618801, 5110175], [618816, 5110181], [618838, 5110188], [618852, 5110193],
  [618860, 5110186], [618866, 5110166], [618876, 5110146], [618888, 5110126], [618889, 5110114], [618884, 5110114],
  ...[...WHARF_EDGE, ...BAY].reverse(),
];
// The slab is 4.2 m wide, and its face stands 0.6 m in front of the surveyed edge.
// A gravel strip behind it, just below the slab, closes the slope that the coarse land mesh leaves beside the cut.
const DECK = 1.62, FLOOR = -.9, STRIP = 4.2, FACE = .6, CUT = 2.2, GRAVEL = 2.2;
const LEGS = WHARF_EDGE.slice(1).map(([be, bn], i) => {
  const [ae, an] = WHARF_EDGE[i], length = Math.hypot(be - ae, bn - an);
  // The first leg runs on to fill the corner of the lot. The next ones overlap a little at the bend.
  return { ae, an, length, az: Math.atan2(be - ae, bn - an) * 180 / Math.PI, ux: (be - ae) / length, un: (bn - an) / length, past: i ? .5 : STRIP };
});
const onSlab = (e: number, n: number, back = 0): boolean => LEGS.some(({ ae, an, length, ux, un, past }, i) => {
  const along = (e - ae) * ux + (n - an) * un, across = (e - ae) * un - (n - an) * ux;
  return along >= 0 && along <= length + past + (i ? 0 : back) && across >= -STRIP - back && across <= FACE;
});
/** Under the front of the slab the ground is cut away, well behind the face. The cut stops short of both end walls. */
const underFront = (e: number, n: number): boolean => LEGS.some(({ ae, an, length, ux, un }, i) => {
  const along = (e - ae) * ux + (n - an) * un, across = (e - ae) * un - (n - an) * ux;
  return across >= -CUT && across <= 3 && along >= (i ? -.5 : 1.2) && along <= length + (i === LEGS.length - 1 ? -1.2 : CUT);
});
/** The top of the slab in the drawn world. */
const slabTop = (sea: number, exag: number) => sea + (DECK - sea) * exag + .06;
const BELOW = .1;

function reach(points: readonly Point[], e: number, n: number, closed: boolean): { distance: number; within: boolean } {
  let within = false, distance = Infinity;
  for (let i = closed ? 0 : 1, j = closed ? points.length - 1 : 0; i < points.length; j = i++) {
    const [ae, an] = points[j], [be, bn] = points[i], de = be - ae, dn = bn - an;
    if (closed && (an > n) !== (bn > n) && e < ae + de * (n - an) / dn) within = !within;
    const t = Math.max(0, Math.min(1, ((e - ae) * de + (n - an) * dn) / (de * de + dn * dn)));
    distance = Math.min(distance, Math.hypot(e - ae - t * de, n - an - t * dn));
  }
  return { distance, within };
}

/** The ground under the slab, the basin floor and the lot surface. The mapped road keeps its own ground. */
export function finlayWharfSites(origin: readonly [number, number], sea: number, exag: number): Site[] {
  const slabAt = (x: number, z: number) => onSlab(x + origin[0], origin[1] - z) ? slabTop(sea, exag) : null;
  const groundAt = (x: number, z: number) => slabAt(x, z) ?? (onSlab(x + origin[0], origin[1] - z, GRAVEL) ? slabTop(sea, exag) - BELOW : null);
  const box = (points: readonly Point[], pad: number): Site['box'] => {
    const es = points.map(p => p[0]), ns = points.map(p => p[1]);
    return [Math.min(...es) - pad - origin[0], origin[1] - Math.max(...ns) - pad,
      Math.max(...es) + pad - origin[0], origin[1] - Math.min(...ns) + pad];
  };
  return [{
    box: box([...BASIN, ...WHARF_EDGE], 7), roadField: false, preserveRoads: true,
    groundHeight: groundAt, deckHeight: slabAt, deckDriving: { kind: 9, halfWidth: 4 },
    height(x, z, ground) {
      const e = x + origin[0], n = origin[1] - z;
      if (underFront(e, n)) return Math.min(ground, FLOOR);
      const edge = reach(WHARF_EDGE, e, n, false).distance, basin = reach(BASIN, e, n, true);
      if (basin.within) return ground <= FLOOR ? ground : ground - (ground - FLOOR) * Math.min(1, basin.distance / .5);
      if (edge > STRIP + GRAVEL + 2 || ground < .2) return ground;
      return DECK + (ground - DECK) * Math.max(0, (edge - STRIP - GRAVEL) / 2);
    },
    surface: () => null,
  }, {
    box: box(WHARF_LOT, 2), maxTexel: 2, height: (_x, _z, ground) => ground,
    surface(x, z) {
      const e = x + origin[0], n = origin[1] - z;
      const lot = reach(WHARF_LOT, e, n, true), depth = lot.within ? lot.distance : -lot.distance;
      // Full gravel 1.4 m inside the ring, and a soft edge 0.8 m outside it.
      return depth >= -.8 ? { dist: Math.max(6.5, 10 - 2.5 * depth), half: 10, kind: 8 } : null;
    },
  }];
}

// The survey took the overhead wires for a row of trees.
const WIRES: readonly Point[] = [[618808, 5110154], [618878, 5110138], [618900, 5110105]];
export const finlayWharfClears = (e: number, n: number): boolean => e > 618730 && e < 618906 && n > 5110070 && n < 5110200
  && (reach(WIRES, e, n, false).distance < 4 || reach(WHARF_LOT, e, n, true).within);

const concrete: RGB = [.48, .45, .38], gravel: RGB = [.34, .33, .33], pile: RGB = [.10, .13, .085], pole: RGB = [.25, .22, .18];
const lampGrey: RGB = [.36, .38, .38], mesh: RGB = [.20, .19, .14], lath: RGB = [.42, .36, .25], pale: RGB = [.40, .48, .39];
// The crest of the breakwater: east, north, surveyed height.
const CREST = [[618752, 5110148, 3.1], [618750, 5110138, 3.2], [618747.5, 5110126, 3.1], [618746, 5110118, 3.2],
  [618744, 5110104, 2.9], [618743, 5110096, 3.2], [618740.5, 5110088, 3.1], [618735, 5110078, 3], [618732, 5110070, 2.6]] as const;
export const WHARF_LAMPS = [[618757.6, 5110111, 290], [618744.6, 5110078, 290], [618776, 5110146, 15], [618831.6, 5110126, 15], [618855, 5110121.6, 10]] as const;
// East, north, bearing of the long side, traps along it, traps high.
const TRAPS = [[618843, 5110143.9, 117, 5, 4], [618841, 5110163, 69, 7, 4], [618824, 5110181.3, 69, 8, 4], [618808, 5110174.6, 69, 4, 4]] as const;

/** One rough block: an uneven foot sunk in the bank, an uneven shoulder and a tilted top. */
function stone(m: Mesher, size: number, sunk: number, colour: RGB, sides: number, random: () => number): void {
  const ring = (radius: number, y: number, rough: number) => Array.from({ length: sides }, (_, i) => {
    const a = -(i + random() * .6) * Math.PI * 2 / sides, r = size * radius * (1 - rough / 2 + random() * rough);
    return [Math.cos(a) * r, size * (random() - .5) * rough + y, Math.sin(a) * r];
  });
  const foot = ring(1.05, -sunk, .2), shoulder = ring(.74, .55 * size, .5);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    m.quad([foot[i], foot[j], shoulder[j], shoulder[i]], colour);
    if (i > 1) m.tri(shoulder[0][0], shoulder[0][1], shoulder[0][2], shoulder[i - 1][0], shoulder[i - 1][1], shoulder[i - 1][2], shoulder[i][0], shoulder[i][1], shoulder[i][2], colour);
  }
}

export function drawFinlayWharf(m: Mesher, place: Place, block: Block, sea: number, exag: number, low: boolean,
    begin?: (type:string)=>()=>void): void {
  const lift = (height: number) => sea + (height - sea) * exag, top = slabTop(sea, exag);
  for (const { ae, an, length, az, ux, un, past } of LEGS) {
    place(ae, an, top, az);
    m.noSnow();
    m.box((length + past) / 2, -.25, (FACE - STRIP) / 2, length + past, .5, STRIP + FACE, concrete);
    m.box((length + past + (past > 1 ? GRAVEL : 0)) / 2, -BELOW - .25, -STRIP - GRAVEL / 2, length + past + (past > 1 ? GRAVEL : 0), .5, GRAVEL, gravel);
    if (past > 1) m.box(length + past + GRAVEL / 2, -BELOW - .25, (FACE - STRIP) / 2, GRAVEL, .5, STRIP + FACE, gravel);
    // Dark timber faces the water below the slab. A low curb runs along the edge.
    m.box(length / 2, (sea - 1.2 - top - .5) / 2, FACE - .35, length + .5, top - sea + .7, .6, pile);
    // Each end has its own timber wall and curb.
    const end = ae < 618750 ? .25 : ae > 618800 ? length + past - .25 : null;
    if (end !== null) {
      const middle = (FACE - STRIP) / 2, width = STRIP + FACE;
      m.box(end, (sea - 1.2 - top - .5) / 2, middle, .48, top - sea + .7, width - .1, pile);
      m.box(end, .14, middle, .3, .28, width, concrete);
      block({ e: ae + ux * end + un * middle, n: an + un * end - ux * middle, az, length: .4, width });
    }
    m.box(length / 2, .14, FACE - .2, length + (past > 1 ? FACE : 0), .28, .3, concrete);
    const pieces = Math.ceil(length / 11);
    for (let j = 0; j < pieces; j++) {
      const t = (j + .5) * length / pieces, side = FACE - .2;
      block({ e: ae + ux * t + un * side, n: an + un * t - ux * side, az, length: length / pieces, width: .4 });
    }
  }
  for (const [e, n, az] of WHARF_LAMPS) {
    const finishLamp=begin?.('lamp');
    place(e, n, top, az);
    m.noSnow();
    m.cyl(0, 3.6, 0, .15, 8.2, pole, 'y', low ? 4 : 6, .1, null);
    m.box(.5, 7.45, 0, 1.1, .07, .07, lampGrey);
    m.box(1.05, 7.38, 0, .5, .16, .24, lampGrey, false);
    block({ e, n, az, length: .3, width: .3 });
    finishLamp?.();
  }
  for (const [e, n, az, along, high] of TRAPS) {
    const finishTraps=begin?.('traps');
    const length = along * .98, height = high * .42, width = 1.05;
    place(e, n, lift(n > 5110170 ? 1.95 : n > 5110150 ? 1.7 : 1.45), az);
    m.noSnow();
    m.box(0, (height - .5 * exag) / 2, 0, length, height + .5 * exag, width, mesh);
    for (const z of [-width / 2 - .02, width / 2 + .02]) {
      for (let row = 0; row <= high; row++) m.quad([[-length / 2, row * .42 - .04, z], [length / 2, row * .42 - .04, z], [length / 2, row * .42 + .03, z], [-length / 2, row * .42 + .03, z]], lath);
      if (!low) for (let u = 0; u <= along; u++) {
        const x = u * .98 - length / 2;
        m.quad([[x - .035, 0, z], [x + .035, 0, z], [x + .035, height, z], [x - .035, height, z]], lath);
      }
    }
    block({ e, n, az, length, width });
    finishTraps?.();
  }
  // A pale green storage box against the west end of the long shed.
  const finishBox=begin?.('box');
  place(618798.9, 5110162.6, lift(1.8), 69);
  m.noSnow();
  m.box(0, 1.25 - .2 * exag, 0, 6.1, 2.5 + .4 * exag, 2.4, pale);
  block({ e: 618798.9, n: 5110162.6, az: 69, length: 6.1, width: 2.4 });
  finishBox?.();
  // Blocks of dark stone stand along the crest, then down its lot side and its sea side.
  let seed = 41;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const rows = low ? [[0, 1.8]] : [[0, 1.5], [-1.45, 1.8], [1.35, 2.1]];
  for (const [out, spacing] of rows) for (let i = 1; i < CREST.length; i++) {
    const [ae, an, ag] = CREST[i - 1], [be, bn, bg] = CREST[i], length = Math.hypot(be - ae, bn - an);
    const count = Math.round(length / spacing), ue = (bn - an) / length, un = -(be - ae) / length;
    for (let j = 0; j < count; j++) {
      const t = (j + random() * .5) / count, off = out - random() * .6, size = .95 + random() * .45;
      const grey = .12 + random() * .13;
      place(ae + (be - ae) * t + ue * off, an + (bn - an) * t + un * off, lift(ag + (bg - ag) * t - Math.abs(out) * .3), random() * 360);
      m.noSnow();
      stone(m, size, .95 * size + .8 * (exag - 1), [grey * 1.12, grey, grey * .93], low ? 4 : 5, random);
    }
    // One solid for each stretch of the crest, the same at both detail settings.
    if (!out) block({ e: (ae + be) / 2 - .3 * ue, n: (an + bn) / 2 - .3 * un, az: Math.atan2(be - ae, bn - an) * 180 / Math.PI, length, width: 2 });
  }
}
