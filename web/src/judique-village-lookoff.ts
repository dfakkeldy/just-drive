import { type Kit, v } from './site-kit';

type Paint = Kit<never>;
const timber = 0x9b9385, grey = 0xb8b4a8, dark = 0x70685b;

// The low setting keeps the seat, the two sloping pairs of legs and the open ends.
function table(k: Paint): void {
  k.box(2.1, .09, .78, 0, .79, 0, timber);
  for (const s of [-1, 1]) {
    k.box(2.1, .07, .29, 0, .44, s * .69, grey);
    const x = s * .73;
    if (!k.low) k.box(.1, .12, 1.66, x, .35, 0, dark);
    for (const side of [-1, 1]) {
      const a = side * .26, b = side * .62, h = k.ground(x, b) - .16;
      if (k.low) k.facet([v(x, h, b - .08), v(x, .77, a - .08), v(x, .77, a + .08), v(x, h, b + .08)], dark);
      else k.box(.09, Math.hypot(.77 - h, a - b), .14, x, (.77 + h) / 2, (a + b) / 2,
        dark, { rx: Math.atan2(a - b, .77 - h) });
    }
  }
}

export function buildShelter(k: Paint): void {
  for (const x of [-1.52, 1.52]) {
    for (const z of [-1.32, 1.32]) k.grounded(x - .08, x + .08, z - .08, z + .08, 2.42, grey, null, 'sides');
    k.box(.14, .17, 2.95, x, 2.37, 0, timber);
  }
  k.roof({ a0: -1.6, a1: 1.6, w: 1.4, eave: 2.45, rise: .78, over: .36,
    alongX: true, color: 0x367771, tex: null, fascia: grey, rake: true });
  if (!k.low) {
    for (const z of [-1.36, 1.36]) k.box(3.81, .16, .14, 0, 2.35, z, timber);
    for (let j = -5; j <= 5; j++) for (const s of [-1, 1]) {
      const x = j * .33;
      k.facet([v(x, 3.23, 0), v(x, 2.245, s * 1.76), v(x, 2.29, s * 1.76), v(x, 3.27, 0)], 0x528b80);
    }
  }
  table(k);
}

// Each long run is one contact. Sample the ground at every post so the rails follow the slope.
function fence(k: Paint, a: number): void {
  const spans = Math.ceil(2 * a / 3.45);
  let x = -a, y = k.ground(x, 0);
  for (let i = 1; i <= spans; i++) {
    const end = 2 * a * i / spans - a, high = k.ground(end, 0);
    if (k.low) {
      k.facet([v(x - .07, y - .23, 0), v(x + .07, y - .23, 0), v(x + .07, y + 1.14, 0), v(x - .07, y + 1.14, 0)], grey);
    } else k.grounded(x - .07, x + .07, -.07, .07, y + 1.14, grey, null, true);
    for (const h of [.45, .96]) {
      k.facet([v(x, y + h, .04), v(end, high + h, .04), v(end, high + h - .10, .04), v(x, y + h - .10, .04)], grey);
      if (!k.low) k.facet([v(x, y + h, -.05), v(end, high + h, -.05), v(end, high + h, .04), v(x, y + h, .04)], timber);
    }
    x = end;
    y = high;
  }
  // The end of each run has a post even at a path or entrance.
  k.facet([v(a - .07, y - .23, 0), v(a + .07, y - .23, 0), v(a + .07, y + 1.14, 0), v(a - .07, y + 1.14, 0)], grey);
}

export function lookoffItem(k: Paint, kind: 'picnic' | 'bench' | 'splitRail' | 'lectern' | 'trailMap', a: number): void {
  if (kind === 'splitRail') return fence(k, a);
  if (kind === 'picnic') return table(k);
  if (kind === 'bench') {
    k.box(2 * a, .09, .47, 0, .48, 0, grey);
    if (k.low) k.facet([v(-a,.61,.19),v(a,.61,.19),v(a,1.01,.27),v(-a,1.01,.27)],timber);
    else k.box(2 * a, .4, .08, 0, .81, .23, timber, { rx: .18 });
    for (const x of [-.83, .83]) {
      k.grounded(x - .07, x + .07, .12, .25, .93, dark, null, true);
      if (!k.low) k.grounded(x - .07, x + .07, -.22, -.09, .47, dark, null, 'sides');
    }
    return;
  }
  // Three low, tilted panels by the water. The taller trail map faces into the turn.
  const upright = kind === 'trailMap';
  const top = upright ? 2.33 : a > .7 ? 1.42 : 1.29, bottom = upright ? .9 : .89;
  const depth = upright ? 0 : .47;
  for (const x of upright ? [-.55, .55] : [0]) {
    k.grounded(x - .07, x + .07, -.07, .07, upright ? 2.4 : 1.035, upright ? grey : 0x443d38, null, true);
  }
  // Broad colour blocks suggest the maps at road distance without reproducing the illustrations.
  const block = (l: number, r: number, b: number, t: number, colour: number, lift: number) => {
    const corner = (u: number, h: number) => v(a * u, bottom + (top - bottom) * h + (upright ? 0 : lift),
      upright ? .085 + lift : (.5 - h) * depth + lift);
    k.facet([corner(l, b), corner(r, b), corner(r, t), corner(l, t)], colour);
  };
  block(-1, 1, 0, 1, 0xe4e6df, 0);
  block(-.94, .94, .8, .94, upright ? 0x408e88 : 0x77999e, .007);
  block(-.85, .16, .15, .72, upright ? 0x91c9c1 : 0x94adb9, .008);
  if (!k.low) block(.26, .85, .25, .62, 0x53757b, .008);
}

// The second green roof at the marsh is a narrow information board, not another table.
export function buildKiosk(k: Paint): void {
  for (const x of [-1.46, 1.46]) k.grounded(x - .08, x + .08, -.08, .08, 2.48, timber, null, 'sides');
  k.box(2.82, 1.59, .11, 0, 1.49, 0, 0x407875);
  for (const side of [-1, 1]) {
    k.box(1.03, 1.15, .046, side * .59, 1.45, .083, 0xced8c9);
    if (!k.low) k.box(.85, .69, .024, side * .59, 1.48, .119, side > 0 ? 0x91c3b9 : 0x7ea499);
  }
  k.roof({ a0: -1.72, a1: 1.72, w: .62, eave: 2.51, rise: .5, over: .13,
    alongX: true, color: 0x367771, tex: null, fascia: grey, rake: true });
}

export function marshMarker(k: Paint, kind: 'cairn' | 'mast') {
  if (kind === 'mast') {
    k.grounded(-.081, .081, -.081, .081, 7.65, 0xa8a89f, null, true);
    return;
  }
  // The marker tapers towards a small bronze plaque at the top.
  k.grounded(-.86, .86, -.78, .78, .22, 0x736d61, null, true);
  const levels = k.low ? 3 : 9;
  for (let row = 0; row < levels; row++) {
    const x = .84 - .43 * row / levels, y = .21 + 2.4 * row / levels;
    k.box(x * 2, 2.4 / levels + .012, x * 1.86, 0, y + 1.2 / levels, 0,
      [0x8e8471, 0xa49a83, 0x988973, 0x8b8479][row % 4]);
  }
  k.box(.69, .53, .18, 0, 2.14, .53, 0x8d753f);
}
