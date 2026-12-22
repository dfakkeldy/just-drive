import type { Building } from './buildings';
import type { Solid } from './parked';
import { YELLOW_SHOPS, YELLOW_SHOPS_SIZE, type GroupName, type P2, type PortHawkesburySite } from './port-hawkesbury-site';
import { strips } from './site-solids';
import { Face, frameToMap, v, type Frame } from './site-kit';
import type { Kit } from './port-hawkesbury';

// Match individual wall centres by the enclosing box, even if a new bake renumbers the wings.
const hall = {
  gallery: [628264.89, 5052726.59], east: [628273.02, 5052735.39], arena: [628299.73, 5052770.08],
  lobby: [628260.37, 5052788.51], offices: [628230.37, 5052764.26], west: [628216.32, 5052762.73],
} satisfies Record<string, P2>;
const hotel = { rooms: [628574.33, 5052496.56], entry: [628580.17, 5052506.22] } satisfies Record<string, P2>;
const shops: P2 = [628706.53, 5052416.54];
const branch = { glass: [628574.11, 5052579.14], rear: [628583.55, 5052593.08] } satisfies Record<string, P2>;
const north = {
  market: [628356.14, 5052725.98],
  diner: [628543.41, 5052613.47],
} satisfies Record<string, P2>;
export function frontPoints(name: GroupName): P2[] {
  if (name === 'reeves') return [...Object.values(hall), ...Object.values(branch)];
  return name === 'plaza' ? [...Object.values(hotel), shops, ...Object.values(north)] : [];
}

const white = 0xefefdf, blue = 0x4b5b73, roof = 0x393e45, stone = 0xb59a83, red = 0xb55739;
const glass = 0x5f7884, concrete = 0xb6b0a6;
export interface FrontLand { walls: Building[]; seaLevel: number; exag: number }

// Length, width and compass bearing in the same order as the surveyed axes.
const envelopes = new Map<P2, [number, number, number, number?, number?]>([
  [hall.gallery, [50.96, 6.98, 115.74]], [hall.east, [57.95, 15.95, 115.74]],
  [hall.arena, [69.76, 39.97, 25.74]], [hall.lobby, [70.76, 10.99, 25.74]],
  [hall.offices, [15.99, 14.95, 115.74]], [hall.west, [15.95, 7.99, 25.74]],
  [shops, [95.55, 31.64, 122]], [branch.glass, [11.86, 8.99, 112.25]], [branch.rear, [23.97, 18.78, 22.25]],
  [hotel.rooms, [73.17, 15.83, 119]], [hotel.entry, [17.15, 6.74, 119]],
]);
envelopes.set(north.market, [60.96, 44.84, 24.96, 7.32, 7.9]);
envelopes.set(YELLOW_SHOPS, [...YELLOW_SHOPS_SIZE, 3.56, 6.78]);
envelopes.set(north.diner, [30.58, 13.55, 22, 3.94, 5.38]);
const warned = new Set<GroupName>();

function matchedBox(walls: Building[], name: GroupName, point: P2): Building | undefined {
  const [e, n] = point, expected = envelopes.get(point);
  const box = walls.find(b => Math.hypot(b.x - e, b.y - n) < 0.5);
  if (!expected) return box;
  const [length, width, az, eave, ridge] = expected;
  if (box && Math.abs(box.length-length) <= 1 && Math.abs(box.width-width) <= 1 && Math.abs(box.axisDeg-az) <= 2 &&
      (eave === undefined || Math.abs(box.eave-eave) <= 0.25) && (ridge === undefined || Math.abs(box.ridge-ridge) <= 0.25)) {
    // The uncorrected hotel has a single storey.
    return point === hotel.rooms && box.eave < 5 ? undefined : box;
  }
  if (!warned.has(name)) {
    console.warn('Skipping street front. Check the surveyed box at', e, n);
    warned.add(name);
  }
  return undefined;
}

// Point Tupper has no general box collision. Register these before the lots load and towing takes its copy.
export function frontBoxSolids(site: PortHawkesburySite, walls: Building[]): Solid[] {
  const out: Solid[] = [];
  function add(name: GroupName, points: P2[], solid: P2[]) {
    const boxes = new Map<P2, Building>();
    for (const point of points) {
      const b = matchedBox(walls, name, point);
      if (!b) return;
      boxes.set(point, b);
    }
    for (const point of solid) {
      const b = boxes.get(point)!;
      out.push(...strips({ ...site.world(b.x, b.y), heading: b.axisDeg * Math.PI/180, half: b.length/2, halfWidth: b.width/2 }));
    }
  }
  add('reeves', Object.values(hall), Object.values(hall));
  add('plaza', Object.values(hotel), [hotel.rooms, hotel.entry]);
  add('plaza', [shops], [shops]);
  add('reeves', Object.values(branch), Object.values(branch));
  for (const p of Object.values(north)) add('plaza', [p], [p]);
  add('yellowShops', [YELLOW_SHOPS], [YELLOW_SHOPS]);
  return out;
}

/** Dress the existing boxes. Local x runs left to right from the street, z points out of the wall. */
export function streetFronts(k: Kit, name: GroupName, site: PortHawkesburySite, land: FrontLand): Solid[] {
  const solids: Solid[] = [];
  const find = (point: P2) => matchedBox(land.walls, name, point);
  let frame: Frame;
  function wall(b: Building, turn = 0) {
    const end = turn % 180 !== 0, az = b.axisDeg + turn;
    const [e, n] = frameToMap({ e: b.x, n: b.y, az }, 0, (end ? b.length : b.width) / 2);
    frame = { e, n, az };
    const floor = land.seaLevel + ((b.floorGround ?? b.ground) - land.seaLevel) * land.exag;
    k.atFloor(frame, floor);
    return (end ? b.width : b.length) / 2;
  }
  function solid(x: number, z: number, half: number, halfWidth: number) {
    const centre = site.world(...frameToMap(frame, x, z));
    solids.push(...strips({ ...centre, half, halfWidth, heading: frame.az * Math.PI / 180 }));
  }
  // Baked trim and glass reach 6.5 cm. The skin, frames, panes and bars are 4.5 cm apart.
  function panel(a: number, b: number, bottom: number, top: number, d: number, colour: number) {
    k.facet([v(a, bottom, d), v(b, bottom, d), v(b, top, d), v(a, top, d)], colour);
  }
  function skin(a: number, b: number, top: number, colour: number) {
    panel(a, b, 0, top, 0.11, colour);
    // The floor can stand over a metre above the land on the low side. Carry the wall down to it.
    k.grounded(a, b, -0.05, 0.11, 0, colour);
    solid((a+b)/2, 0.03, (b-a)/2, 0.08);
    for (const x of [a, b]) k.facet([v(x, 0, 0), v(x, 0, 0.11), v(x, top, 0.11), v(x, top, 0)], colour);
  }
  function pane(x: number, w: number, bottom: number, top: number, tall = false) {
    const l = x - w / 2, r = x + w / 2;
    for (const y of [bottom-0.08, top]) panel(l-0.08, r+0.08, y, y+0.08, 0.2, white);
    for (const u of [l-0.08, r]) panel(u, u+0.08, bottom, top, 0.2, white);
    k.withSnow('none', () => {
      const split = bottom + (top-bottom) * (tall ? 0.29 : 0.55);
      panel(l, r, bottom, split, 0.2, tall ? 0x344b58 : glass);
      if (!tall) panel(l, r, split, top, 0.2, 0x9eafb8);
      else {
        const mid = (top+split)/2;
        panel(l, r, split, mid, 0.2, 0x73948f);
        panel(l, r, mid, top, 0.2, 0x95ada4);
      }
    });
    if (k.low) return;
    for (const u of tall ? [l+w*0.2, r-w*0.2] : [x]) panel(u-0.026, u+0.026, bottom, top, 0.245, white);
    if (tall) for (const t of [0.07, 0.29, 0.5, 0.71, 0.92]) {
      const y = bottom + (top-bottom)*t;
      for (const [a, b] of [[l, l+w*0.2-0.026], [l+w*0.2+0.026, r-w*0.2-0.026], [r-w*0.2+0.026, r]])
        panel(a, b, y-0.026, y+0.026, 0.245, white);
    }
  }
  function sign(x: number, y: number, w: number, h: number, z = 0.2) {
    k.withSnow('none', () => {
      panel(x-w/2-0.09, x+w/2+0.09, y-h/2-0.09, y+h/2+0.09, z, 0x595e60);
      panel(x-w/2, x+w/2, y-h/2, y+h/2, z+0.045, 0xdadad3);
    });
  }
  function masonry(a: number, b: number, h: number) {
    skin(a, b, h, stone);
    panel(a, b, h-1.93, h, 0.155, red);
    for (let i = 0; i < 5; i++) {
      const y = h-2.1-1.12*i;
      panel(a, b, y, y+0.15, 0.155, 0x995b45);
    }
  }
  function civic() {
    const gallery = find(hall.gallery), east = find(hall.east), arena = find(hall.arena);
    const lobby = find(hall.lobby), offices = find(hall.offices), west = find(hall.west);
    if (!gallery || !east || !arena || !lobby || !offices || !west) return;
    const L = wall(gallery), h = gallery.eave;
    masonry(-L, L, h);
    for (let i = 0; i < 11; i++) pane(-14.8 + (i ? 5 + (i-1)*3.68 : 0), 2.44, 0.44, h-2.04, true);
    if (!k.low) for (const x of [-20.6, -7.96, 6.76, 21.48])
      k.cylinder(0.18, 0.18, 0.12, x, 4.05, 0.11, 0xe9d5a3, 10, { rx: Math.PI/2 });
    // The glass turns the corner. The next block steps back by the depth of this wing.
    const side = wall(gallery, -90);
    masonry(-side, side, h);
    for (const x of [-1.6, 1.6]) pane(x, 2.38, 0.44, h-2.04, true);
    const E = wall(east);
    masonry(E-(east.length-gallery.length), E, east.eave);
    panel(E-(east.length-gallery.length), E, east.eave, east.ridge, 0.11, red);
    const endEast = wall(east, -90);
    masonry(-endEast, endEast, east.eave);
    panel(-endEast, endEast, east.eave, east.ridge, 0.11, red);
    const A = wall(arena, 90);
    skin(-A, A, arena.eave, 0xd3ccb1);
    panel(-A, A, arena.eave-0.94, arena.eave, 0.16, 0x8db8ae);
    const sideA = wall(arena);
    panel(-sideA, sideA, arena.eave-0.94, arena.eave, 0.16, 0x8db8ae);
    // Office windows face across the recessed court.
    const inner = wall(gallery, 90);
    masonry(-inner, inner, h);
    const D = wall(east, 90);
    masonry(-D, D, east.eave);
    for (const x of [-5.2, 0, 5.2]) {
      pane(x, 2.62, 0.76, 2.82);
      pane(x, 2.62, 4.34, 5.15);
    }
    const W = wall(west, 90);
    masonry(-W, W, west.eave);
    // The glass wraps around the inside corner of the west wing.
    pane(W-0.78, 1.3, 0.38, west.eave-2.04, true);
    const returnEnd = wall(west);
    masonry(-returnEnd, 0, west.eave);
    pane(-returnEnd+0.78, 1.3, 0.38, west.eave-2.04, true);
    const end = wall(west, 180);
    masonry(-end, end, west.eave);
    sign(0, west.eave-1, 3.8, 0.82);
    const O = wall(offices);
    masonry(-O, O, offices.eave);
    for (let i = 0; i < 8; i++) {
      const x = -6.65 + i*1.9;
      pane(x, 1.02, 3.78, 5.84);
      if (i >= 2) pane(x, 1.02, 1.36, 2.08);
    }
    const B = wall(lobby, 90), H = lobby.eave;
    masonry(-B, B, H);
    let high = -Infinity;
    for (let x = -5; x <= 5; x++) high = Math.max(high, k.ground(x, 2.8));
    const landing = high + 0.48;
    for (const x of [-3.58, 0, 3.58]) {
      panel(x-1.42, x+1.42, landing, H-2, 0.2, 0x233d46);
      for (const u of [x-1.45, x, x+1.45]) panel(u-0.05, u+0.05, landing, H-2, 0.245, white);
      for (const y of [2.67, 4.22, 5.83]) for (const u of [x-1.4, x+0.05]) panel(u, u+1.35, y, y+0.085, 0.245, white);
      if (x <= 0) for (const u of [x-0.6, x+0.6]) {
        panel(u-0.56, u+0.56, landing, 2.67, 0.295, white);
        panel(u-0.43, u+0.43, landing+0.2, 2.51, 0.34, glass);
      }
    }
    for (const x of [-1.79, 1.79]) k.span(x-0.28, x+0.28, landing, H-1.82, 0.06, 0.35, red);
    sign(0, H-1, 6.5, 1.13);
    for (let i = 0; i < 4; i++) k.grounded(-5, 5, i*0.7, (i+1)*0.7, landing-0.12*i, concrete);
    solid(0, 1.4, 5, 1.4);
    k.withSnow('none', () => {
      for (const x of [-11, -8, -5, -2]) {
        const z = 15, y = k.ground(x, z);
        k.cylinder(0.092, 0.06, 9.5, x, y-0.15, z, white, 8);
        solid(x, z, 0.13, 0.13);
      }
    });
  }

  // A contrasting rake outlines each gable against the dark roof.
  function gable(x: number, w: number, y: number, rise: number, front: number, back: number, trim: number) {
    k.roof({ a0: back, a1: front, c: x, w, eave: y, rise, over: 0, alongX: false, color: roof, tex: null });
    const small = w < 2;
    k.gable(new Face('z+', front), x, w, y, rise, small ? 0x919ba1 : white);
    for (const s of [-1, 1]) {
      const a = x+s*w, d = front+0.05;
      k.facet([v(a, y, d), v(x, y+rise, d), v(x, y+rise-trim, d), v(a, y-trim, d)], small ? white : roof);
    }
  }
  function inn() {
    const rooms = find(hotel.rooms), entry = find(hotel.entry);
    if (!rooms || !entry) return;
    const L = wall(rooms, 180), h = rooms.eave;
    skin(-L, L, h, blue);
    k.span(-L, L, h-0.37, h-0.19, 0.05, 0.42, white);
    for (const s of [-1, 1]) {
      // Three pairs on each side, with a lower hood over each doorway.
      for (let i = 0; i < 3; i++) {
        const centre = s*(L-4.8-i*8.35);
        for (const offset of [-1.54, 1.54]) {
          const x = centre+offset, wide = i === 0 && s*offset > 0;
          const w = wide ? 1.64 : 1.19;
          panel(x-w/2-0.19, x+w/2+0.19, 0.12, h-0.23, 0.155, 0xb5babc);
          for (const y of [0.66, 3.35]) pane(x, w, y, y+1.42);
          gable(x, wide ? 1.62 : 1.38, h-0.23, wide ? 1.45 : 1.17, 0.62, -3.8, 0.14);
          if (!k.low) for (let j = 0; j < 5; j++) panel(x-0.42, x+0.42, 2.47+j*0.08, 2.5+j*0.08, 0.2, 0x70777a);
        }
        const door = centre-s*4.16;
        pane(door, 1.24, 0.16, 2.34);
        k.grounded(door-0.7, door+0.7, 0, 0.25, 0.08, concrete);
        solid(door, 0.125, 0.7, 0.125);
        gable(door, 1.34, 2.59, 1.26, 1.16, 0, 0.14);
        k.span(door-1.42, door+1.42, 2.44, 2.59, 0, 1.21, white);
      }
    }
    for (const turn of [90, -90]) {
      const end = wall(entry, turn);
      skin(-end, end, entry.eave, blue);
      for (const x of [-1.62, 1.62]) {
        pane(x, 1.3, 0.66, 2.08);
        panel(x-0.74, x+0.74, 3.38, 4.82, 0.47, white);
        panel(x-0.66, x+0.66, 3.46, 4.74, 0.52, 0x8194a0);
      }
    }
    const B = wall(entry, 180);
    skin(-B, B, entry.eave, blue);
    // Close the space above the low wing, outside its 31 cm roof trim.
    k.span(-B-0.42, B+0.42, entry.eave, h-0.29, -entry.width, 0.42, blue);
    for (const x of [-5.9, -1.18, 1.18, 5.9]) pane(x, 1.96, 0.16, 2.45);
    k.grounded(-2.24, 2.24, 0, 0.25, 0.08, concrete);
    solid(0, 0.125, 2.24, 0.125);
    for (const x of [-5.9, -2.15, 2.15, 5.9]) {
      panel(x-0.84, x+0.84, 3.38, 4.82, 0.47, white);
      panel(x-0.76, x+0.76, 3.46, 4.74, 0.52, 0x8194a0);
    }
    gable(0, 1.86, 2.72, 1.35, 1.92, 0, 0.14);
    k.span(-1.92, 1.92, 2.56, 2.72, 0, 1.98, white);
    const front = 5.6, rise = rooms.ridge-h;
    gable(0, B+0.65, h, rise, front, -entry.width-rooms.width/2, 0.23);
    k.span(-B-0.65, B+0.65, h-0.29, h, -entry.width, front, white);
    k.facet([v(-B-0.65, h-0.34, 0), v(B+0.65, h-0.34, 0),
      v(B+0.65, h-0.34, front), v(-B-0.65, h-0.34, front)], 0x393c40);
    sign(0, h+1.19, 1.42, 1.3, front+0.05);
    if (!k.low) {
      k.box(0.84, 0.74, 0.84, 0, h+rise+0.2, front-2.4, white);
      k.box(1.04, 0.14, 1.04, 0, h+rise+0.64, front-2.4, roof);
    }
    for (const x of [-7.8, -3.9, 0, 3.9, 7.8]) {
      k.grounded(x-0.32, x+0.32, 4.56, 5.2, h-0.25, white);
      solid(x, 4.88, 0.4, 0.4);
      if (!k.low) {
        k.grounded(x-0.4, x+0.4, 4.48, 5.28, 0.49, concrete);
        k.box(0.85, 0.23, 0.85, x, h-0.39, 4.88, white);
      }
    }
  }

  const brick = 0x80665a, cream = 0xdeddd3, slate = 0x73828b, charcoal = 0x404449;
  function landing(a: number, b: number, top: number, depth: number) {
    k.grounded(a, b, 0, depth, top, concrete);
    solid((a+b)/2, depth/2, (b-a)/2, depth/2);
  }
  function horizontal(a: number, b: number, back: number, front: number, y: number, colour: number) {
    k.facet([v(a,y,back), v(a,y,front), v(b,y,front), v(b,y,back)], colour);
  }
  function endFace(x: number, back: number, front: number, y: number, top: number, colour: number) {
    k.facet([v(x,y,back), v(x,y,front), v(x,top,front), v(x,top,back)], colour);
  }
  // The arched marker faces traffic in both directions across the car park entrance.
  function marker() {
    const x = 7.4, z = 15.3, y = k.ground(x, z);
    for (const side of [-1, 1]) {
      const u = z+side*2.1, top = y+(side > 0 ? 5.04 : 4.48);
      k.grounded(x-0.49, x+0.49, u-0.39, u+0.39, top, brick);
      k.box(1.12, 0.16, 0.94, x, top+0.08, u, charcoal);
      solid(x, u, 0.49, 0.39);
    }
    k.span(x-0.32, x+0.32, y+0.91, y+4.48, z-1.71, z+1.71, 0x907969);
    solid(x, z, 0.32, 1.71);
    for (const s of [-1, 1]) {
      const d = x+s*0.38;
      const arc = (a: number, r: number) => v(d, y+2.54+r*Math.sin(a), z+r*Math.cos(a));
      const steps = k.low ? 8 : 16;
      for (let i = 0; i < steps; i++) {
        const a = Math.PI*i/steps, b = Math.PI*(i+1)/steps;
        k.facet([arc(a, 1.62), arc(b, 1.62), arc(b, 1.34), arc(a, 1.34)], 0x613e36);
      }
    }
  }
  function shoppingBlock() {
    const b = find(shops);
    if (!b) return;
    const L = wall(b, 180), h = b.eave, top = b.ridge, join = L-21.6;
    skin(-L, L, h, brick);
    // A shallow parapet screens the long roof slope.
    panel(-L, join, 3.6, h, 0.155, cream);
    panel(-L, join, h, top, 0.155, cream);
    k.span(-L, join, top-0.15, top+0.06, -0.08, 0.245, white);
    panel(join, L, h, top-0.58, 0.11, brick);
    // Box in the pale fascia, which projects 31 cm past the old brick.
    k.span(join, L+0.36, h-0.24, h+0.08, 0.04, 0.38, brick);
    const mid = (join+L)/2;
    k.facet([v(join,top-0.58,0.11), v(L,top-0.58,0.11), v(mid,top+0.84,0.11)], brick);
    for (const x of [join, L]) k.facet([v(x,top-0.58,0.17), v(mid,top+0.84,0.17),
      v(mid,top+0.62,0.17), v(x,top-0.8,0.17)], white);

    // Nineteen upper bays, then three pairs of square windows in the brick end.
    k.withSnow('none', () => {
      for (let i = 0; i < 19; i++) {
        const x = -L+(i+0.5)*(join+L)/19;
        panel(x-0.72, x+0.72, 4.03, h-0.3, 0.2, i%5 === 2 ? glass : 0x35434c);
        panel(x-0.05, x+0.05, 4.03, h-0.3, 0.245, cream);
        if (!k.low) panel(x-0.8, x+0.8, 3.95, 4.03, 0.2, white);
      }
      for (const centre of [mid-7, mid, mid+7]) for (const x of [centre-1.42, centre+1.42]) {
        panel(x-0.74, x+0.74, 4.02, 5.4, 0.155, 0xb0aba0);
        panel(x-0.63, x+0.63, 4.13, 5.29, 0.2, 0x414951);
      }
    });
    function arcade(a: number, end: number, bays: number, outer: number, doors: number[]) {
      const pitch = (end-a)/bays;
      horizontal(a, end, 0, 2.86, 2.84, slate);
      panel(a, end, 2.84, 3.47, 2.86, slate);
      endFace(outer, 0, 2.86, 2.84, 3.47, slate);
      k.facet([v(a,3.47,2.86), v(end,3.47,2.86), v(end,3.8,0), v(a,3.8,0)], 0xd5d9d7);
      k.facet([v(outer,3.47,2.86), v(outer,3.8,0), v(outer,3.47,0)], slate);
      if (!k.low) {
        panel(a, end, 3.42, 3.53, 2.91, 0x839aaa);
        for (let x = a+0.6; x < end-0.1; x += 0.86)
          k.facet([v(x,3.53,2.86), v(x+0.04,3.53,2.86), v(x+0.04,3.86,0), v(x,3.86,0)], 0x98a3a8);
      }
      for (let i = 0; i <= bays; i++) {
        const x = a+i*pitch, post = Math.min(end-0.24,Math.max(a+0.24,x));
        k.grounded(post-0.13, post+0.13, 2.39, 2.65, 2.84, slate);
        solid(post, 2.52, 0.15, 0.15);
        if (i === bays) break;
        const l = x+0.46, r = x+pitch-0.46;
        const w = (r-l)/4;
        if (doors.includes(i)) landing(l+w, l+2*w, 0.12, 0.74);
        k.withSnow('none', () => {
          panel(l, r, 0.12, 2.84, 0.155, charcoal);
          for (let j = 0; j < 4; j++) {
            const u = l+j*w, door = j === 1 && doors.includes(i);
            panel(u+0.07, u+w-0.07, door ? 0.12 : 0.41, 2.34, 0.2, door ? 0x364346 : 0x596367);
            if (!k.low) {
              panel(u+0.07, u+w-0.07, 2.43, 2.77, 0.2, glass);
              if (door) panel(u+0.16, u+0.22, 0.9, 1.46, 0.245, white);
            }
          }
        });
        if (i%3 !== 1) sign(x+pitch/2, 3.15, pitch*0.46, 0.31, 2.92);
      }
    }
    arcade(-L, L, 14, -L, [0, 1, 3, 10, 12, 13]);
    // Mitre the canopy around the corner under the blank wall panel.
    horizontal(L, L+2.86, 0, 2.86, 2.84, slate);
    panel(L, L+2.86, 2.84, 3.47, 2.86, slate);
    endFace(L+2.86, 0, 2.86, 2.84, 3.47, slate);
    const corner = v(L, 3.8, 0), tip = v(L+2.86, 3.47, 2.86);
    k.facet([corner, tip, v(L,3.47,2.86)], 0xd5d9d7);
    k.facet([corner, v(L+2.86,3.47,0), tip], 0xd5d9d7);
    marker();
    const side = wall(b, 90);
    skin(-side, side, h, brick);
    panel(-side, side, 3.6, h, 0.155, cream);
    panel(-side, side, h, top, 0.155, cream);
    k.span(-side, side, top-0.15, top+0.06, -0.08, 0.245, white);
    // The baked rake projects 31 cm. Stand the blank sign clear of it.
    sign(0, 6.08, 24, 2.54, 0.37);
    arcade(-side, side, 5, side, [2]);
  }

  function glassBranch() {
    const front = find(branch.glass), rear = find(branch.rear);
    if (!front || !rear) return;
    const L = wall(front), h = front.eave, lip = front.ridge, green = 0x4f7a58;
    const tower = L-2.32, door = -L+1.78;
    const step = ((rear.floorGround ?? rear.ground)-(front.floorGround ?? front.ground))*land.exag;
    const roofTop = Math.max(lip, rear.ridge+step)+0.12, soffit = roofTop-0.69;
    skin(-L, L, h, charcoal);
    panel(-L, L, h, soffit, 0.11, charcoal);
    const transom = soffit-1.16;
    function glazing(a: number, b: number, cap: number, colour: number, street = false) {
      k.withSnow('none', () => {
        const rail = street ? transom : cap-1.03;
        panel(a, b, 0.15, rail, 0.155, colour);
        panel(a, b, rail+0.08, cap, 0.155, street ? 0xc2c9b4 : 0x9ba9a8);
        if (k.low) return;
        // A reflected roofline crosses the street panes, broken at each mullion.
        if (street) {
          const line = (x: number) => Math.max(0.86, Math.min(rail-0.09, 2.72+0.47*x));
          k.facet([v(a,line(a),0.2), v(b,line(b),0.2), v(b,rail,0.2), v(a,rail,0.2)], 0xa8aaa0);
          for (const x of [a+0.06, b-0.11]) panel(x, x+0.05, 0.15, rail, 0.245, 0x788883);
        }
        panel(a, b, 0.15, 0.43, 0.2, 0x35494a);
      });
    }
    const edges = [-L+0.05, door-0.97, door+0.97, -2.13, -0.64, 0.85, 2.35, tower];
    for (let i = 1; i < edges.length; i++) {
      if (i === 2) continue;
      glazing(edges[i-1]+0.045, edges[i]-0.045, soffit-0.06, [0x556561, 0x465855, 0x596967][i%3], true);
    }
    landing(door-1, door+1, 0.08, 1.08);
    k.withSnow('none', () => {
      panel(door-0.92, door+0.92, 0.08, 2.58, 0.155, white);
      for (const x of [door-0.43, door+0.43]) {
        panel(x-0.36, x+0.36, 0.18, 2.43, 0.2, 0x374549);
        if (!k.low) {
          const u = x < door ? door-0.18 : door+0.18;
          panel(u-0.035, u+0.035, 0.89, 1.46, 0.245, white);
        }
      }
      panel(door-0.92, door+0.92, 2.63, transom, 0.155, 0x889595);
      panel(door-0.92, door+0.92, transom+0.08, soffit-0.06, 0.155, 0xa4b7a4);
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const x = side < 0 ? -L-0.34+i*0.48 : L+0.29;
        const z = 0.58+i*1.38, y = k.ground(x,z);
        k.cylinder(0.105, 0.105, k.low ? 1.31 : 1.16, x, y-0.1, z, charcoal, 10);
        if (!k.low) {
          k.cylinder(0.105, 0.105, 0.07, x, y+1.06, z, white, 10);
          k.cylinder(0.105, 0.08, 0.08, x, y+1.13, z, charcoal, 10);
        }
        solid(x, z, 0.13, 0.13);
      }
    });
    // The square green corner continues through the white roof lip.
    k.span(tower, L+0.18, 0.18, soffit, -2.32, 0.2, green);
    const elbow = -front.width+0.73, far = -front.width-rear.length;
    const left = -L-0.79, right = L+0.79, wing = rear.width-L+0.7;
    for (const y of [soffit, roofTop]) {
      horizontal(left, right, elbow, 0.93, y, white);
      horizontal(left, wing, far, elbow, y, white);
    }
    panel(left, right, soffit, roofTop, 0.93, white);
    panel(right, wing, soffit, roofTop, elbow, white);
    panel(left, wing, soffit, roofTop, far, white);
    endFace(left, far, 0.93, soffit, roofTop, white);
    endFace(right, elbow, 0.93, soffit, roofTop, white);
    endFace(wing, far, elbow, soffit, roofTop, white);
    k.span(tower, L+0.18, roofTop, roofTop+1.75, -2.32, 0.2, green);
    k.span(tower-0.06, L+0.24, roofTop+1.75, roofTop+1.88, -2.38, 0.26, 0x344938);
    k.span(tower-0.06, L+0.24, roofTop+1.88, roofTop+4.04, -2.38, 0.26, green);
    if (!k.low) {
      for (const y of [1.14, 2.1, 3.06, 4.02, roofTop+0.86]) panel(tower, L+0.18, y, y+0.045, 0.245, 0x42634b);
      sign(tower+0.95, 1.05, 0.66, 0.91, 0.29);
    }
    for (const turn of [90,-90]) {
      const D = wall(front, turn);
      skin(-D, D, h, charcoal);
      panel(-D, D, h, soffit, 0.11, charcoal);
      if (turn === 90) glazing(D-1.84, D-0.05, soffit-0.06, 0x738882);
      for (const x of [-1.5, 1.5]) glazing(x-0.47, x+0.47, soffit-0.06, 0x738181);
    }
    // Only the right part of the rear block faces the street. The rest meets the glass wing.
    const R = wall(rear, 90), back = R-rear.width+front.length;
    const H = soffit-step;
    skin(back, R, rear.eave, charcoal);
    panel(back, R, rear.eave, H, 0.11, charcoal);
    glazing(back+1.23, back+2.19, H-0.06, 0x607475);
    for (const turn of [0,180]) {
      const D = wall(rear, turn);
      skin(-D, D, rear.eave, charcoal);
      panel(-D, D, rear.eave, H, 0.11, charcoal);
      for (const d of turn ? [1.92, 5.22, 8.52] : [1.92, 5.22]) {
        const x = (turn ? 1 : -1)*(D-d);
        glazing(x-0.48, x+0.48, H-0.06, 0x657577);
      }
    }
  }
  if (name === 'reeves') { civic(); glassBranch(); }
  if (name === 'plaza') { inn(); shoppingBlock(); }

  // North side of Reeves. Follow the land with a tapered plinth instead of burying
  // a level box at the high end. The grocery floor is over a metre above the lot.
  function cladding(b: Building, turn: number, colour: number, base: number) {
    const depth = 0.11, L = wall(b, turn), h = b.roof === 'flat' ? b.ridge : b.eave;
    panel(-L, L, 0.34, h, depth, colour);
    // Split a chord only where the terrain departs from it by more than 12 cm.
    const foot = (x: number) => v(x, k.ground(x,depth)-0.13, depth);
    function plinth(a: number,c: number) {
      const l = foot(a), r = foot(c);
      let split = a, worst = 0.12;
      for (let x = a+0.5; x < c; x += 0.5) {
        const error = Math.abs(foot(x).y-l.y-(r.y-l.y)*(x-a)/(c-a));
        if (error > worst) { split = x; worst = error; }
      }
      if (split > a) { plinth(a,split); plinth(split,c); }
      else k.facet([l,r,v(c,0.34,depth),v(a,0.34,depth)],base);
    }
    plinth(-L,L);
    for (const x of [-L,L]) endFace(x, 0, depth, foot(x).y, h, colour);
    solid(0, depth/2, L, depth/2);
    return L;
  }
  function grocery() {
    const b = find(north.market);
    if (!b) return;
    const orange = 0xb77252, course = 0xe0c59e, grey = 0x948b7f;
    function brickwork(box: Building, turn: number) {
      const L = cladding(box, turn, orange, grey), h = box.ridge;
      for (const y of [h-4.13,h-2.24]) panel(-L,L,y,y+0.31,0.155,course);
      panel(-L,L,h-0.17,h,0.155,cream);
      horizontal(-L,L,0,0.16,h+0.05,cream);
      if (!k.low) for (const [y,t] of [[0.34,h-4.13],[h-3.82,h-2.24],[h-1.93,h-0.17]])
        for (let u = y+0.22; u < t-0.04; u += 0.23) panel(-L,L,u,u+0.027,0.155,0xae7053);
      return L;
    }
    const L = brickwork(b,90), h = b.ridge;
    sign(7.5,h-3.06,10.8,2.2);
    // The narrow west wing is set back. The door bay stands proud of the main wall.
    const a = -L+0.18, end = a+8.7, door = end-2.1;
    panel(a,end,0.34,h+0.44,0.20,orange);
    k.facet([v(a,k.ground(a,0.2)-0.07,0.2),v(end,k.ground(end,0.2)-0.07,0.2),
      v(end,0.34,0.2),v(a,0.34,0.2)],grey);
    solid((a+end)/2,0.155,(end-a)/2,0.045);
    for (const x of [a,end]) endFace(x,0.11,0.20,k.ground(x,0.2)-0.07,h+0.44,orange);
    for (const y of [h-4.13,h-2.24,h+0.17]) panel(a,end,y,y+0.27,0.245,course);
    horizontal(a,end,0,0.25,h+0.44,cream);
    sign(a+3.9,h-1.9,4.2,1.77,0.29);
    const entry = a+2.37;
    k.withSnow('none', () => panel(entry-0.56,entry+0.56,k.ground(entry,0.245)-0.04,2.05,0.245,0x382d2a));
    solid(entry,0.22,0.56,0.025);
    // The ramp drops from the delivery doors to the lot along the blind wall.
    const start = door-1.7, toe = start+17, z = 1.85;
    const slope = (k.ground(toe,z)-0.03)/(toe-door-1.7);
    const level = (x: number) => 0.03+Math.max(0,x-door-1.7)*slope;
    const edge = (x: number) => v(x,level(x),z);
    const foot = (x: number) => v(x,k.ground(x,z)-0.07,z);
    const xs = [start,door+1.7,start+7,start+12,toe];
    for (let i = 1; i < xs.length; i++) {
      const l = xs[i-1], r = xs[i];
      // The deck slopes below the store floor. Use a lower snow datum so even
      // its toe clears the roof shader's 2.15 m cutoff, without moving the deck.
      const floor = k.base;
      k.atFloor(frame,floor-4);
      k.facet([v(l,level(l)+4,0),v(l,level(l)+4,z),v(r,level(r)+4,z),v(r,level(r)+4,0)],concrete);
      k.atFloor(frame,floor);
      k.facet([foot(l),foot(r),edge(r),edge(l)],grey);
      if (!k.low) {
        const rail = (x: number,y: number) => v(x,level(x)+y,z-0.08);
        for (const y of [0.45,0.93]) k.facet([rail(l,y),rail(r,y),rail(r,y+0.055),rail(l,y+0.055)],cream);
        for (const x of [l,(l+r)/2]) panel(x-0.032,x+0.032,level(x),level(x)+0.99,z-0.13,cream);
      }
    }
    k.facet([v(start,k.ground(start,0)-0.07,0),foot(start),edge(start),v(start,level(start),0)],grey);
    solid((start+toe)/2,z/2,(toe-start)/2,z/2);
    k.withSnow('none', () => {
      panel(door-1.7,door+1.7,0.03,3.51,0.245,0x292526);
      for (const x of [door-0.8,door+0.8]) panel(x-0.48,x+0.48,0.05,2.55,0.29,0x535050);
    });
    if (!k.low) {
      for (const x of [door-1.79,door+1.79]) {
        panel(x-0.09,x+0.09,0.03,3.51,0.52,orange);
        for (const side of [x-0.09,x+0.09]) endFace(side,0.2,0.52,0.03,3.51,orange);
      }
      panel(door-1.88,door+1.88,3.51,3.66,0.52,course);
      for (const x of [door-1.88,door+1.88]) endFace(x,0.2,0.52,3.51,3.66,course);
      for (const y of [3.51,3.66]) horizontal(door-1.88,door+1.88,0.2,0.52,y,course);
    }
    const D = brickwork(b,0), corner = -D+16;
    // Silver entrance tower and a bowed green band turning back at both ends.
    const silver = 0xc0c4c0;
    panel(corner-10,corner+10,0.34,3.62,0.20,silver);
    panel(corner-1.1,corner+6.9,3.62,h+0.42,0.20,silver);
    horizontal(corner-1.1,corner+6.9,-0.1,0.20,h+0.42,silver);
    k.withSnow('none', () => {
      for (let i = 0; i < 10; i++) {
        const x = corner-9.9+i*1.98;
        panel(x,x+1.87,0.42,3.45,0.245,i%3 ? 0x647681 : 0x435461);
        if (!k.low) panel(x,x+1.87,2.6,2.69,0.29,silver);
      }
      for (const y of [3.72,5.96]) for (let i = 0; i < 2; i++) {
        const x = corner-0.91+3.88*i;
        panel(x,x+3.74,y,y+2.1,0.245,i === 1 ? 0x96a5ac : 0x82939a);
      }
    });
    for (const x of [corner-1.1,corner+6.9]) endFace(x,0,0.2,3.62,h+0.42,silver);
    // A shorter run of glass continues beneath the green fascia.
    panel(corner+10,D-1.2,0.34,3.19,0.2,stone);
    k.withSnow('none', () => {
      for (let i = 0; i < 5; i++) {
        const u = corner+13+i*2.49;
        panel(u,u+2.36,0.95,2.98,0.245,i%2 ? 0x566961 : 0x687775);
        if (!k.low) panel(u+1.13,u+1.23,0.95,2.98,0.29,silver);
      }
    });
    const green = 0x328069, n = k.low ? 5 : 16;
    const lip = (i: number,y: number) => {
      const t = i/n;
      const arc = Math.sin(Math.PI*t);
      return v(corner+7+(D-corner-8)*t,y,0.58+2.12*Math.sqrt(Math.max(0,arc)));
    };
    for (let i = 0; i < n; i++) {
      const l = lip(i,h), r = lip(i+1,h);
      k.facet([lip(i,k.low ? 3.2 : 3.36),lip(i+1,k.low ? 3.2 : 3.36),r,l],green);
      k.facet([l,r,v(r.x,h,0),v(l.x,h,0)],green);
      if (!k.low) {
        k.facet([lip(i,3.2),lip(i+1,3.2),v(r.x,3.2,0),v(l.x,3.2,0)],cream);
        k.facet([lip(i,3.2),lip(i+1,3.2),lip(i+1,3.36),lip(i,3.36)],course);
      }
    }
    for (const i of [0,n]) endFace(lip(i,h).x,0,0.58,3.2,h,green);
  }

  function yellowShops() {
    const b = find(YELLOW_SHOPS);
    if (!b) return;
    const yellow = 0xdfbc69, shutter = 0x973631, awning = 0xb62322;
    const L = cladding(b,0,yellow,stone), h = b.eave-0.21;
    for (const x of [-L,L-0.18]) panel(x,x+0.18,0.34,h,0.155,white);
    if (!k.low) for (let y = 0.52; y < h; y += 0.19) panel(-L+0.18,L-0.18,y,y+0.018,0.155,0xd9b462);
    // Ten pairs of sashes. The two at the west entrance have red hoods too.
    for (const x of [-15,-9.15,-6.6,-4.36,-1.96,2.7,5,7.16,9.48,15.05]) {
      const y = 0.78;
      panel(x-1.04,x+1.04,y,2.34,0.20,shutter);
      panel(x-0.73,x+0.73,y,2.34,0.245,white);
      k.withSnow('none', () => {
        for (const u of [x-0.35,x+0.35]) {
          panel(u-0.30,u+0.30,y+0.08,2.26,0.29,glass);
          if (!k.low) {
            for (const t of [1.2,1.56,1.92]) panel(u-0.30,u+0.30,t,t+0.04,0.335,white);
            for (const t of [u-0.11,u+0.09]) panel(t,t+0.035,0.86,2.26,0.38,white);
          }
        }
      });
      if (!k.low) {
        k.span(x-0.8,x+0.8,0.7,y,0.055,0.34,cream);
        if (x < -9) panel(x-0.91,x+0.91,2.34,2.89,0.29,awning);
      }
    }
    for (const [x,w,rise] of [[-12.1,2.51,2.54],[0.38,3.98,3.36],[12.21,2.35,2.16]]) {
      const west = x < 0, middle = w > 3, d = middle ? 0.84 : 0.65;
      const back = -b.width/2;
      k.roof({ a0:back,a1:d,c:x,w,eave:h,rise,over:0,alongX:false,color:0x808080,tex:null });
      horizontal(x-w,x+w,0,d,h,yellow);
      k.gable(new Face('z+',d),x,w,h,rise,west ? 0xb28a60 : yellow);
      for (const s of [-1,1]) {
        const u = x+s*w;
        k.facet([v(u,h,d+0.05),v(x,h+rise,d+0.05),v(x,h+rise-0.17,d+0.05),v(u,h-0.17,d+0.05)],white);
        if (!k.low) {
          const post = x+s*(middle ? 3.47 : west ? 1.65 : 1.4);
          panel(post-0.06,post+0.06,0.34,h,0.245,white);
        }
      }
      const width = west ? 1.28 : middle ? 1.03 : 0.58;
      panel(x-width,x+width,k.ground(x,0.2)-0.04,2.69,0.2,west ? charcoal : white);
      solid(x,0.16,width,0.06);
      k.withSnow('none', () => {
        panel(x-width+0.10,x+width-0.10,0.05,2.56,0.245,0x627379);
        if (!k.low) {
          if (middle || west) for (const u of [-0.57,0.57]) panel(x+u-0.04,x+u+0.04,0.15,2.56,0.29,west ? charcoal : white);
          for (const t of [0.9,1.48,2.04]) panel(x-width+0.1,x+width-0.1,t,t+0.05,0.335,white);
        }
      });
      if (middle) {
        sign(x,2.99,4.74,0.93,d+0.1);
        k.gable(new Face('z+',d+0.1),x,1.28,3.59,1.24,cream);
        k.withSnow('none', () => {
          const disc = (i: number) => v(x+0.57*Math.cos(i),h+1.96+0.57*Math.sin(i),d+0.15);
          const count = k.low ? 10 : 24;
          k.facet(Array.from({length:count},(_,i)=>disc(i*2*Math.PI/count)),0x518788);
        });
      } else sign(x,h+0.53,west ? 2.88 : 2.04,0.61,d+0.1);
      if (west) {
        k.facet([v(x-1.35,3.16,0.12),v(x-1.35,2.83,1.09),v(x+1.35,2.83,1.09),v(x+1.35,3.16,0.12)],awning);
        panel(x-1.35,x+1.35,2.56,2.83,1.09,awning);
      }
    }
  }

  function restaurant() {
    const b = find(north.diner);
    if (!b) return;
    const grey = 0x756d69, brown = 0x91633d, blade = 0xc63428;
    const L = cladding(b,90,grey,charcoal), H = b.ridge+0.16;
    // A flat cap wraps the old rake. Its fascia stands beyond the 31 cm roof trim.
    const edge = L+0.38, back = -b.length-0.38;
    horizontal(-edge,edge,back,0.38,H,grey);
    panel(-edge,edge,3.58,H,0.38,grey);
    panel(-edge,edge,3.58,H,back,grey);
    for (const x of [-edge,edge]) endFace(x,back,0.38,3.58,H,grey);
    horizontal(-edge,edge,back,0.38,3.58,charcoal);
    const redL = -L+2.08, redR = redL+2.58;
    if (!k.low) {
      for (let y = 3.78; y < H; y += 0.43) {
        for (const [a,c] of [[-edge,redL-0.05],[redR+0.05,L-1.99]]) panel(a,c,y,y+0.032,0.425,0x605a59);
        for (const x of [-edge-0.05,edge+0.05]) endFace(x,back,0.38,y,y+0.032,0x605a59);
      }
    }
    function pier(a: number,c: number,top: number,paint: number) {
      const bottom = (x: number) => k.ground(x,0.46)-0.08;
      k.facet([v(a,bottom(a),0.46),v(c,bottom(c),0.46),v(c,top,0.46),v(a,top,0.46)],paint);
      for (const x of [a,c]) endFace(x,0,0.46,bottom(x),top,paint);
      solid((a+c)/2,0.23,(c-a)/2,0.23);
    }
    pier(redL,redR,H+1.35,blade);
    horizontal(redL,redR,-0.36,0.46,H+1.35,blade);
    panel(redL,redR,H,H+1.35,-0.36,blade);
    for (const x of [redL,redR]) endFace(x,-0.36,0,H,H+1.35,blade);
    const returnX = edge+0.1;
    pier(L-1.94,returnX,H+0.13,brown);
    horizontal(L-1.94,returnX,0,0.46,H+0.13,brown);
    panel(L-1.94,returnX,H,H+0.13,0,brown);
    sign(1.35,H-0.98,5.42,0.77,0.48);
    function panes(a: number,c: number,count: number,door = false) {
      k.facet([v(a,k.ground(a,0.155)-0.04,0.155),v(c,k.ground(c,0.155)-0.04,0.155),
        v(c,2.99,0.155),v(a,2.99,0.155)],0x302e2c);
      solid((a+c)/2,0.15,(c-a)/2,0.05);
      k.withSnow('none', () => {
        for (let i = 0; i < count; i++) {
          const split = a+(c-a)*0.61;
          const u = (door ? (i ? split : a) : a+(c-a)*i/count)+0.06;
          const r = (door ? (i ? c : split) : a+(c-a)*(i+1)/count)-0.06;
          panel(u,r,door && i ? 0.44 : 0.12,2.89,0.2,i%2 ? 0x758280 : 0x59686a);
          if (!k.low) {
            panel(u,r,2.27,2.35,0.245,charcoal);
            panel(u,r,2.35,2.89,0.245,0x99a4a1);
            if (door && !i) panel(u+0.11,u+0.17,0.91,1.54,0.29,white);
          }
        }
      });
    }
    panes(-L,redL,2,true);
    panes(redR,L-1.94,4);
    const hood = redL+1.93;
    if (k.low) {
      horizontal(-edge-0.56,hood,0.06,1.12,3.29,white);
      panel(-edge-0.56,hood,3.02,3.29,1.12,white);
    } else k.span(-edge-0.56,hood,3.02,3.29,0.06,1.12,white);
    for (const turn of [180,0]) {
      const D = cladding(b,turn,grey,charcoal);
      if (turn) {
        panel(D-10,D-2.5,0.34,3.58,0.155,brown);
        panes(D-2.5,D,2,true);
        if (k.low) {
          horizontal(D-10,D-0.05,0.06,0.94,3.29,white);
          panel(D-10,D-0.05,3.02,3.29,0.94,white);
        } else k.span(D-10,D-0.05,3.02,3.29,0.06,0.94,white);
      } else {
        panel(-D,-D+1.96,0.34,3.58,0.155,brown);
        panes(-D+1.96,-D+8.96,5);
      }
    }
  }
  if (name === 'plaza') { grocery(); restaurant(); }
  if (name === 'yellowShops') yellowShops();
  return solids;
}
