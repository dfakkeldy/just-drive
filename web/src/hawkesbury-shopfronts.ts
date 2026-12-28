import type { Building } from './buildings';
import type { Kit } from './port-hawkesbury';
import { frameToMap, v } from './site-kit';

// Fit each front to the same walls that the player sees. The centres, sizes
// and bearings distinguish nearby shops, even if a later bake changes IDs.
// Turn the long axis to put the street on the positive z side of the frame.
type Front = [east: number, north: number, length: number, width: number, bearing: number, turn: number];
const fronts = {
  clinic: [627881.39, 5053037.93, 20.18, 16.83, 146, 180],
  sandwich: [627937.77, 5052965.64, 16.4, 11.28, 53, -90],
  office: [628016.27, 5052975.29, 26.83, 17.75, 142, 0],
  workshop: [627994.4, 5052888.29, 33.05, 21.74, 55, -90],
  pizza: [628019.11, 5052864.68, 18.99, 17.77, 53, -90],
  sunroom: [628037.7, 5052828.54, 27.02, 14.19, 55, -90],
  hall: [628054.13, 5052793.74, 25.35, 14.27, 145, 180],
  chapel: [628092.17, 5052765.58, 21.12, 10.49, 50, -90],
  lowOffice: [628378.94, 5052611.46, 23.82, 20.71, 26, -90],
} satisfies Record<string, Front>;
const pale = 0xebece5, ink = 0x33383a, grey = 0x747b80, red = 0x9b4037, glass = 0x476170;
export function reevesFronts(k: Kit, walls: readonly Building[], exag: number, sea: number, observe?: (building: Building) => void) {
  // Floor heights come from the same companion file as the building mesh.
  // All trim stays close to the existing wall and within the roof overhang.
  const panel = (x: number, y: number, w: number, h: number, d: number, colour: number) => {
    const a = x - w / 2, b = x + w / 2, c = y + h;
    k.facet([v(a, y, d), v(b, y, d), v(b, c, d), v(a, c, d)], colour);
  };
  const skin = (width: number, h: number, colour: number) => {
    panel(0, 0, width, h, .105, colour);
    for (const a of [-width / 2, width / 2]) k.facet([v(a, 0, 0), v(a, 0, .105), v(a, h, .105), v(a, h, 0)], colour);
  };
  const light = (x: number, bottom: number, width: number, top: number, trim = pale) => {
    panel(x, bottom - .065, width + .13, top - bottom + .13, .155, trim);
    panel(x, bottom, width, top - bottom, .18, glass);
    if (k.low) return;
    panel(x, (top + bottom) / 2, width, (top - bottom) / 2, .21, 0x849aa0);
    panel(x, (top + bottom) / 2, width, .052, .24, trim);
    if (width > 1.5) panel(x, bottom, .045, top - bottom, .25, trim);
  };
  const entrance = (x: number, w = 1.18) => {
    panel(x, 0, w + .18, 2.25, .15, pale);
    panel(x, 0, w, 2.17, .18, ink);
    panel(x, .28, w - .19, 1.76, .215, glass);
    if (w >= 1.6) panel(x, 0, .085, 2.17, .24, pale);
    if (!k.low) panel(x + w * .27, .94, .07, .38, .245, pale);
  };
  const drawn: string[] = [];
  for (const [name, [x, y, length, width, bearing, turn]] of Object.entries(fronts)) {
    const matches = walls.filter(b => !b.shape && b.buildingId === undefined && Math.hypot(b.x - x, b.y - y) < .2
      && Math.abs(length - b.length) < .08 && Math.abs(width - b.width) < .08 && Math.abs(b.axisDeg - bearing) < .1);
    if (matches.length !== 1) continue;
    const b = matches[0], end = turn === -90, w = end ? b.width : b.length;
    const az = b.axisDeg + turn;
    const [e, n] = frameToMap({ e: b.x, n: b.y, az }, 0, (end ? b.length : b.width) / 2);
    const h = b.eave - .05, floor = b.floorGround ?? b.ground;
    if (!Number.isFinite(h + floor + sea + exag) || h < 2.5) continue;
    observe?.(b);
    k.atFloor({ e, n, az }, sea + (floor - sea) * exag);
    drawn.push(name);
    if (name === 'office') {
      // Two rows of windows in tall dark bays. The recessed entry occupies the third bay.
      skin(w, h, 0xc7ab80);
      for (let i = 0; i < 9; i++) {
        const u = (i - 4) * 2.96;
        panel(u, 0, 1.32, h, .128, 0x393533);
        light(u, 4.27, 1.09, 6.42, ink);
        if (i !== 2) light(u, 1.16, 1.09, 2.88, ink);
        else { entrance(u, 1.75); panel(u, 2.4, 3.18, .42, .245, ink); }
      }
      for (const u of [-9.1, 2.25, 7.42]) panel(u, 3.1, 3.56, .58, .195, u < 0 ? pale : ink);
      panel(0, h - .56, w + .25, .56, .26, 0x444546);
      if (!k.low) for (let j = 0; j < 42; j++) panel(-13 + .63 * j, h - .55 + (j % 3) * .16, .49, .123, .29, j % 4 ? 0x61625f : 0x949490);
    } else if (name === 'sandwich') {
      skin(w, h, 0x795f4e);
      panel(0, .04, w * .84, h - .25, .125, ink);
      entrance(.35, 1.64);
      for (const u of [-3.21, -1.38, 2.13, 3.92]) light(u, .32, 1.54, 2.26, ink);
      panel(0, h - .29, w + .3, .28, .24, 0x285444);
    } else if (name === 'pizza') {
      skin(w, h, 0x383e47);
      for (const u of [-6.5, -3.64, -.78, 4.26, 7.12]) light(u, .41, 2.52, 2.37);
      entrance(1.74, 1.72);
      panel(0, 2.57, w + .12, .14, .27, pale);
      panel(0, 2.71, w + .12, 1.68, .265, 0x565963);
      panel(0, 2.73, 6.8, .18, .305, red);
      panel(0, 4.39, w + .22, .09, .277, grey);
    } else if (name === 'sunroom') {
      skin(w, h, 0x8a7965);
      const step = (w - .6) / 10;
      for (let i = 0; i < 10; i++) light((i - 4.5) * step, .33, step - .13, 2.22);
      panel(0, 2.45, w + .18, .54, .24, red);
      panel(0, 2.26, w + .27, .17, .265, pale);
      if (!k.low) for (let i = 0; i < 3; i++) panel(0, 2.6 + i * .14, w, .026, .28, 0x773831);
    } else if (name === 'chapel') {
      skin(w, h, pale);
      entrance(0, 1.87);
      panel(0, 2.43, 2.8, .16, .24, grey);
      panel(0, 2.81, .17, 1.96, .15, ink);
      panel(0, 4.03, 1.25, .16, .18, ink);
      for (const side of [-1, 1]) panel(side * 2.9, .35, .16, 1.7, .145, 0xbcbfb7);
    } else if (name === 'hall') {
      skin(w, h, pale);
      panel(-9, .06, 4.15, 3.39, .14, 0x959999);
      if (!k.low) for (let i = 1; i < 9; i++) panel(-9, i * .38, 4.15, .036, .175, grey);
      entrance(-5.6);
      for (const u of [-2, 1.1, 4.19]) light(u, 1.3, 2.03, 2.48);
      panel(8.5, 2.07, 4.27, .83, .18, 0xc6cac5);
    } else if (name === 'clinic') {
      skin(w, h, 0xa9957e);
      entrance(0, 1.55);
      for (const u of [-7.12, -4.5, 0, 4.5, 7.12]) {
        light(u, 2.78, u === 0 ? 2.46 : 1.56, 4.05);
        if (u !== 0) light(u, .5, 1.56, 1.67);
      }
    } else if (name === 'workshop') {
      skin(w, h, 0x536c83);
      entrance(-4.4); entrance(.63);
      for (const u of [-3.34, -.53, 2.15]) light(u, 2.72, 1.63, 3.45);
      panel(-1.36, h - .16, 11.8, .16, .24, pale);
    } else {
      skin(w, h, 0xc5b49f);
      entrance(-1.45, 1.73);
      for (const u of [-7.79, -4.91, 1.47, 4.31, 7.34]) light(u, .95, 2.22, 2.22, ink);
      panel(0, 2.61, w, .46, .23, pale);
    }
  }
  return drawn;
}
