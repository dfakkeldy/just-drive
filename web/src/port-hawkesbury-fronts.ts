import type { Building } from './buildings';
import type { Solid } from './parked';
import type { GroupName, P2, PortHawkesburySite } from './port-hawkesbury-site';
import { strips } from './site-solids';
import { Face, frameToMap, v, type Frame } from './site-kit';
import type { Kit } from './port-hawkesbury';

// Match individual wall centres by the enclosing box, even if a new bake renumbers the wings.
const hall = {
  gallery: [628264.89, 5052726.59], east: [628273.02, 5052735.39], arena: [628299.73, 5052770.08],
  lobby: [628260.37, 5052788.51], offices: [628230.37, 5052764.26], west: [628216.32, 5052762.73],
} satisfies Record<string, P2>;
const hotel = { rooms: [628574.33, 5052496.56], entry: [628580.17, 5052506.22] } satisfies Record<string, P2>;
export function frontPoints(name: GroupName): P2[] {
  return name === 'reeves' ? Object.values(hall) : name === 'plaza' ? Object.values(hotel) : [];
}

const white = 0xefefdf, blue = 0x4b5b73, roof = 0x393e45, stone = 0xb59a83, red = 0xb55739;
const glass = 0x5f7884, concrete = 0xb6b0a6;
export interface FrontLand { walls: Building[]; seaLevel: number; exag: number }

// Length, width and compass bearing in the same order as the surveyed axes.
const envelopes = new Map<P2, [number, number, number]>([
  [hall.gallery, [50.96, 6.98, 115.74]], [hall.east, [57.95, 15.95, 115.74]],
  [hall.arena, [69.76, 39.97, 25.74]], [hall.lobby, [70.76, 10.99, 25.74]],
  [hall.offices, [15.99, 14.95, 115.74]], [hall.west, [15.95, 7.99, 25.74]],
  [hotel.rooms, [73.17, 15.83, 119]], [hotel.entry, [17.15, 6.74, 119]],
]);
const warned = new Set<GroupName>();

function matchedBox(walls: Building[], name: GroupName, point: P2): Building | undefined {
  const [e, n] = point, expected = envelopes.get(point);
  const box = walls.find(b => Math.hypot(b.x - e, b.y - n) < 0.5);
  if (!expected) return box;
  const [length, width, az] = expected;
  if (box && Math.abs(box.length-length) <= 1 && Math.abs(box.width-width) <= 1 && Math.abs(box.axisDeg-az) <= 2) {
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
  if (name === 'reeves') civic();
  if (name === 'plaza') inn();
  return solids;
}
