import type { Mesher, RGB } from './yard-kit';

type Place = (e: number, n: number, height: number, az: number) => void;
type Block = (p: { e: number; n: number; az: number; length: number; width: number }) => void;
const white: RGB = [.84, .86, .84], glass: RGB = [.049, .094, .124], dark: RGB = [.045, .054, .066];
const red: RGB = [.38, .064, .043], blue: RGB = [.032, .15, .26], wood: RGB = [.29, .2, .12];

// East, north, bow heading and ground level. The two boats at the north wharf sit in the water.
const boats = [
  [616248.5, 5079330.7, 94, 1.6, red], [616248.3, 5079336, 99, 1.49, blue],
  [616221.5, 5079419.3, 146, 1.86, red],
  // Inland, beside the gambrel barn. The bow faces the village across the gravel apron.
  [618508.25, 5081335.8, 316, 36.03, blue],
  [616208.2, 5079387.5, 262, null, blue], [616208.4, 5079372.4, 268, null, red],
] as const;

// The narrow keel widens to a square stern. The foredeck sweeps up to the bow.
function workboat(m: Mesher, stripe: RGB, ashore: boolean, low: boolean): void {
  const sections = [[-5.8, 1.89, 1.94], [1.65, 2.06, 1.87], [4.33, 1.49, 2.14], [5.8, .08, 2.5]];
  const hull = sections.map(([x, half, top]) => {
    const edge = (side: number) => [
      [x * .83, 0, side * half * .49], [x * .98, .68, side * half * .88], [x, top, side * half],
    ];
    return [edge(-1), edge(1)];
  });
  for (let i = 1; i < hull.length; i++) {
    const a = hull[i - 1], b = hull[i];
    for (const row of [0, 1]) {
      m.quad([a[row][0], b[row][0], b[row][1], a[row][1]], stripe);
      m.quad([a[row][1], b[row][1], b[row][2], a[row][2]], white);
    }
    m.quad([a[1][2], b[1][2], b[0][2], a[0][2]], i === 1 ? dark : white);
    if (ashore) m.quad([a[0][0], b[0][0], b[1][0], a[1][0]], stripe);
  }
  for (const [a, b] of [hull[0], hull[3]]) {
    m.quad([a[0], b[0], b[1], a[1]], stripe);
    m.quad([a[1], b[1], b[2], a[2]], white);
  }
  if (ashore) m.box(0, -.22, 0, 6.9, .95, 1.34, wood);
  m.box(1.38, 2.21, 0, 4.12, .98, 3.04, white);
  m.box(1.47, 3.14, 0, 3.88, .89, 2.88, glass);
  m.box(1.44, 3.65, 0, 4.39, .16, 3.32, stripe);
  for (const z of [-.53, .53]) m.quad([[3.42, 2.69, z], [3.42, 3.59, z], [3.42, 3.59, z+.09], [3.42, 2.69, z+.09]], white);
  if (!low) {
    for (const z of [-1.45, 1.45]) m.quad([[1.7, 2.69, z], [1.81, 2.69, z], [1.81, 3.59, z], [1.7, 3.59, z]], white);
    m.quad([[.5, 3.7, 0], [.59, 3.7, 0], [.59, 5.3, 0], [.5, 5.3, 0]], dark);
    m.quad([[.54, 3.7, -.055], [.54, 3.7, .055], [.54, 5.3, .055], [.54, 5.3, -.055]], dark);
    m.quad([[.54, 4.86, -1.6], [.54, 4.96, -1.6], [.54, 4.96, 1.6], [.54, 4.86, 1.6]], dark);
  }
}

// The pasture opposite the light-coloured house. A single rail follows the slope between the corners.
const field = [[616985.9, 5079246.3, 15.26], [617022.3, 5079251.4, 15.59],
  [617027.5, 5079214.9, 16.38], [616991, 5079210.1, 16.36]];

export function drawCove(m: Mesher, place: Place, block: Block, sea: number, exag: number, low: boolean,
    begin?: (type:string)=>()=>void): void {
  const lift = (height: number) => sea + (height - sea) * exag;
  for (const [e, n, az, ground, stripe] of boats) {
    const finishBoat=begin?.('boat');
    place(e, n, ground === null ? sea - .84 : lift(ground) + .36, az);
    m.noSnow();
    workboat(m, stripe, ground !== null, low);
    block({ e, n, az, length: 11.6, width: 4.12 });
    finishBoat?.();
  }
  for (const [i, [e, n, g]] of field.entries()) {
    const finishFence=begin?.('fence');
    const [east, north, height] = field[(i+1) % field.length];
    const dx = east-e, dy = north-n, length = Math.hypot(dx, dy);
    const az = Math.atan2(dx, dy) * 180 / Math.PI, rise = lift(height) - lift(g);
    place(e, n, lift(g), az);
    m.noSnow();
    m.quad([[0, 1, 0], [length, rise+1, 0], [length, rise+1.14, 0], [0, 1.14, 0]], wood);
    for (let j = 0; j < 12; j++) {
      const x = j * length / 12, y = j * rise / 12;
      m.quad([[x-.085,y-.5,0], [x+.085,y-.5,0], [x+.085,y+1.27,0], [x-.085,y+1.27,0]], wood);
      if (j % 3 === 0) m.quad([[x,y-.5,-.08], [x,y-.5,.08], [x,y+1.27,.08], [x,y+1.27,-.08]], wood);
    }
    for (let j = 0; j < 4; j++) {
      const t = (j + .5) / 4;
      block({ e:e+dx*t, n:n+dy*t, az, length:length/4, width:.17 });
    }
    finishFence?.();
  }
}
