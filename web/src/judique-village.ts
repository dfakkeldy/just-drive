import { intactPosition, ownParts, startParts } from './areas/destructible';
/**
 * The heart of Judique, modelled by hand from the public-safe dash cam brief (the project brief). Words, numbers and
 * map positions only: no picture pixels, civic numbers or badges. The store front gable sign carries WAYNE’S (real
 * store name, used with the store’s permission) in plain letters; every other sign in the village is blank.
 *
 * Each place is built once, when the camera is near and the finest land is in memory, and is merged into one mesh per
 * surface pattern (plain paint, coursed stone, lap siding, shingles, standing-seam metal, plus the store front sign).
 * LOW detail leaves out the small parts (tracery, louvres, quoins, rails, furniture) and keeps the masses, colours and openings.
 */
import * as THREE from 'three';
import { artTags } from './art-tags';
import { addFlag, type Flag } from './flags';
import type { Terrain } from './terrain';
import { pushOut, type Pushable } from './parked';
import type { HandBuiltPlace } from './place';
import { APRONS, CHURCH_WALL, DRAW_ONLY, LODGE_POSTS, MAILBOX_CABINETS, VILLAGE_ITEMS, VILLAGE_PLACES, northApproach, placePoints, yardAnchor, yardPoints, type JudiqueVillageSite, type PlaceName, type VillagePlace } from './judique-village-site';
import { Kit as SiteKit, Face, canvas, grey, mergeKit, seeded, v } from './site-kit';
import { fieldHouse, fireHall, metalHall } from './judique-village-river';
import { buildYards } from './judique-village-houses';
import { HOUSES, YARDS, yardNames, type YardName } from './judique-village-yards';
import { winterMaterials } from './weather-surfaces';

type Tex = 'stone' | 'siding' | 'shingle' | 'seam' | 'storeSign' | null;
type V3 = THREE.Vector3;
type Kit = SiteKit<Exclude<Tex, null>>;

export const JUDIQUE_STORE_SIGN_TEXT = 'WAYNE’S';

const storeSignFont = (px: number) => `900 ${px}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;

/** Plain bold red lettering on the off-white store gable board (used with the store’s permission). */
export function drawStoreSign(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = '#f1f0ea';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#b3262a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = h * 0.74;
  g.font = storeSignFont(size);
  while (size > 8 && g.measureText(JUDIQUE_STORE_SIGN_TEXT).width > w * 0.88) {
    size *= 0.96;
    g.font = storeSignFont(size);
  }
  g.fillText(JUDIQUE_STORE_SIGN_TEXT, w / 2, h * 0.54);
}

// Paint, from the brief (overcast frames read darker than the paint; these are the paint).
const C = {
  stone: 0xb7a07c, dressed: 0xcbbb9b, plinth: 0x8f8d88, sage: 0x84a79b, sageDark: 0x6f9085, slate: 0x3a4048,
  white: 0xf1f0ea, cream: 0xe9dfc2, glass: 0x1d2427, louvre: 0x7b7f84, brick: 0x8a4b3a, iron: 0x1b1c1d,
  redStone: 0x9a5843, concrete: 0xaaa69d, marble: 0xd8d5cc, flowers: 0x9a2a24, soil: 0x3d3027, evergreen: 0x2f4a32,
  musicWall: 0x8a9a7c, lightShingle: 0xa9abaa, cone: 0x45494d, maroon: 0x694147, led: 0x2b2a28, timber: 0x7a5a3c,
  hallWall: 0xa59e8f, hallRoof: 0x55595c, shelterRoof: 0x3f6b48, rail: 0x8a7a62,
  mansardWall: 0xeceae2, mansardRoof: 0x4b5651, door: 0x4a3a2c,
  storeWall: 0xcbbd98, storeRoof: 0x9b6a52, binRed: 0xa02a24, lime: 0x8cc43a,
  navy: 0x23314a, garageDoor: 0xe6e6e1, roofGrey: 0x6c6e70, signRed: 0xb3262a, signBlue: 0x23458f,
  welcome: 0x1f4e8c, cabinet: 0x8d8f8c, cabinetTop: 0xa5282a, hydrant: 0xb0221c, pole: 0x6f5a44, lamp: 0x7c807c,
  wood: 0xa07a50, gazeboRoof: 0x6e3426, tank: 0xe8e8e4,
};

function textures(): Record<Exclude<Tex, null>, THREE.Texture> {
  // Rock-faced coursed sandstone, two metres a repeat: courses of mixed height, blocks of mixed length, thin joints,
  // a mottled face, some warmer (rust) and darker (weathered) blocks and faint streaks running down.
  const stone = canvas(512, 512, g => {
    const rnd = seeded(11), px = 256;   // pixels a metre
    g.fillStyle = grey(0.7); g.fillRect(0, 0, 512, 512);
    let y = 0;
    while (y < 512) {
      const h = Math.min(512 - y, Math.round((0.24 + rnd() * 0.16) * px));
      let x = -Math.floor(rnd() * 200);
      while (x < 512) {
        const w = Math.round((0.38 + rnd() * 0.7) * px), l = 0.84 + rnd() * 0.16, tint = rnd();
        const [r, gg, b] = tint < 0.18 ? [1, 0.9, 0.78] : tint < 0.3 ? [0.86, 0.85, 0.84] : [1, 0.98, 0.95];
        for (const dx of [0, 512, -512]) {
          const x0 = x + dx + 2, y0 = y + 2, ww = w - 4, hh = h - 4;
          g.fillStyle = `rgb(${255 * l * r},${255 * l * gg},${255 * l * b})`; g.fillRect(x0, y0, ww, hh);
          g.fillStyle = grey(1, 0.08); g.fillRect(x0, y0, ww, 3);
          g.fillStyle = grey(0, 0.08); g.fillRect(x0, y0 + hh - 4, ww, 4);
          for (let k = 0; k < ww * hh / 120; k++) { g.fillStyle = grey(rnd() < 0.5 ? 0 : 1, 0.05 + rnd() * 0.05); g.fillRect(x0 + rnd() * (ww - 6), y0 + rnd() * (hh - 5), 3 + rnd() * 6, 2 + rnd() * 4); }
        }
        x += w;
      }
      y += h;
    }
    for (let k = 0; k < 9; k++) {
      const x = rnd() * 512, w = 4 + rnd() * 10, y0 = rnd() * 300, grad = g.createLinearGradient(0, y0, 0, y0 + 220);
      grad.addColorStop(0, 'rgba(45,32,22,0.12)'); grad.addColorStop(1, 'rgba(45,32,22,0)');
      g.fillStyle = grad; g.fillRect(x, y0, w, 220);
    }
  });
  stone.repeat.set(0.5, 0.5);
  // Lap siding: five boards a metre, each with a shadow line under its lap.
  const siding = canvas(16, 160, g => {
    for (let b = 0; b < 5; b++) {
      const y0 = b * 32, grad = g.createLinearGradient(0, y0, 0, y0 + 32);
      grad.addColorStop(0, grey(0.97)); grad.addColorStop(1, grey(0.86));
      g.fillStyle = grad; g.fillRect(0, y0, 16, 32);
      g.fillStyle = grey(0.66); g.fillRect(0, y0 + 30, 16, 2);
    }
  });
  // Asphalt shingles: five courses a metre, staggered tab joints.
  const shingle = canvas(128, 128, g => {
    const rnd = seeded(5);
    g.fillStyle = grey(0.95); g.fillRect(0, 0, 128, 128);
    for (let r = 0; r < 5; r++) {
      const y0 = r * 25.6;
      for (let x = -(r % 2) * 21; x < 128; x += 42) { g.fillStyle = grey(0.86 + rnd() * 0.14); g.fillRect(x + 1, y0, 40, 24); }
      g.fillStyle = grey(0.62); g.fillRect(0, y0 + 23, 128, 2.6);
    }
  });
  // Standing-seam metal: a raised seam every half metre (the seams run down the slope).
  const seam = canvas(128, 16, g => {
    g.fillStyle = grey(0.93); g.fillRect(0, 0, 128, 16);
    for (const x of [0, 64]) { g.fillStyle = grey(1); g.fillRect(x, 0, 3, 16); g.fillStyle = grey(0.7); g.fillRect(x + 3, 0, 3, 16); }
  });
  // Store front gable sign: plain bold red WAYNE’S lettering on the off-white board.
  const storeSign = canvas(512, 128, g => drawStoreSign(g, 512, 128), false);
  storeSign.anisotropy = 8;
  return { stone, siding, shingle, seam, storeSign };
}

// ---- shapes --------------------------------------------------------------------------------------------------------
/** A pointed (lancet) arch: sides up to `spring`, two curves meeting at `apex`. */
function lancetShape(w: number, y0: number, spring: number, apex: number, cx = 0): THREE.Shape {
  const r = w / 2, s = new THREE.Shape(), k = spring + (apex - spring) * 0.62;
  s.moveTo(cx - r, y0); s.lineTo(cx + r, y0); s.lineTo(cx + r, spring);
  s.quadraticCurveTo(cx + r, k, cx, apex); s.quadraticCurveTo(cx - r, k, cx - r, spring); s.closePath();
  return s;
}
/** A moon gate: a circle of radius r about height cy, cut flat at the ground (y = 0). */
function moonShape(r: number, cy: number, cx = 0): THREE.Shape {
  const x0 = Math.sqrt(Math.max(0.01, r * r - cy * cy)), a0 = Math.atan2(-cy, x0), a1 = Math.atan2(-cy, -x0) + Math.PI * 2;
  const s = new THREE.Shape(); s.moveTo(cx + x0, 0); s.absarc(cx, cy, r, a0, a1, false); s.closePath();
  return s;
}
function moonRing(r0: number, r1: number, cy: number, cx = 0): THREE.Shape {
  const outer = moonShape(r1, cy, cx), inner = moonShape(r0, cy, cx);
  outer.holes.push(new THREE.Path(inner.getPoints(24).reverse()));
  return outer;
}

// ---- reusable pieces ----------------------------------------------------------------------------------------------
/** A two-light lancet with Y tracery and a small circle in the head, in a dressed stone surround (church nave). */
function lancetWindow(k: Kit, f: Face, u: number, w: number, y0: number, spring: number, apex: number, surround: number, lights = 2): void {
  k.shape(lancetShape(w + 0.42, y0 - 0.14, spring, apex + 0.3, u), f, 0.02, surround, 12);
  k.shape(lancetShape(w + 0.14, y0 - 0.04, spring, apex + 0.1, u), f, 0.04, C.white, 12);
  k.shape(lancetShape(w, y0, spring, apex, u), f, 0.06, C.glass, 12);
  k.onWall(f, u, y0 - 0.12, w + 0.5, 0.12, 0, 0.16, surround);   // sill
  if (k.low || lights < 2) return;
  const t = 0.07, ym = spring + 0.1;
  k.onWall(f, u, (y0 + ym) / 2, t, ym - y0, 0.06, 0.04, C.white);
  const head = apex - spring, ry = spring + head * 0.45;
  for (const s of [-1, 1]) {
    const dx = w * 0.24 * s, len = Math.hypot(dx, ry - ym + 0.1);
    k.onWall(f, u + dx / 2, (ym + ry + 0.1) / 2, t, len, 0.06, 0.04, C.white, -Math.atan2(dx, ry - ym + 0.1));
  }
  const ring = new THREE.RingGeometry(w * 0.13, w * 0.13 + 0.06, 14);
  k.add(ring, C.white, null, f.at(u, ry + w * 0.2, 0.1));
}
/** A rectangular sash window with a white frame and glazing bars (cols x rows panes). */
function sashWindow(k: Kit, f: Face, u: number, y0: number, w: number, h: number, cols = 2, rows = 2, trim = C.white): void {
  k.onWall(f, u, y0 + h / 2, w + 0.2, h + 0.2, 0, 0.05, trim);
  // Only the casing and sill stand proud. One face suffices for glass and each glazing bar.
  panel(k, f, u, y0 + h / 2, w, h, C.glass, 0.07);
  k.onWall(f, u, y0 - 0.1, w + 0.3, 0.08, 0, 0.12, trim);
  if (k.low) { panel(k, f, u, y0 + h / 2, w, 0.06, trim, 0.09); return; }
  for (let i = 1; i < cols; i++) panel(k, f, u - w / 2 + w * i / cols, y0 + h / 2, 0.045, h, trim, 0.09);
  for (let j = 1; j < rows; j++) panel(k, f, u, y0 + h * j / rows, w, j === rows / 2 ? 0.07 : 0.045, trim, 0.09);
}
function heatPump(k: Kit, f: Face, u: number): void {
  k.onWall(f, u, 0.55, 0.95, 0.7, 0.15, 0.36, 0xd9d9d4);
  if (!k.low) k.add(new THREE.CircleGeometry(0.24, 12), 0x3a3d3f, null, f.at(u - 0.12, 0.55, 0.52));
}
/** Black metal handrail from a to b (local points, rail height already added), with posts every ~2 m. */
function rail(k: Kit, a: V3, b: V3, color = C.iron, post = 0.9): void {
  const d = b.clone().sub(a), len = d.length();
  k.add(new THREE.BoxGeometry(len, 0.05, 0.05), color, null, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5),
    new THREE.Quaternion().setFromUnitVectors(v(1, 0, 0), d.clone().normalize()), v(1, 1, 1)));
  if (k.low || post <= 0) return;
  const n = Math.max(1, Math.round(len / 2));
  for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); k.box(0.05, post, 0.05, p.x, p.y - post / 2, p.z, color); }
}
/** A wooden pole with a cobra-head lamp. */
function lamp(k: Kit, e: number, n: number, az: number, h = 8.5): void {
  k.withSnow('none', () => {
    k.point(e, n, az);
    k.cylinder(0.14, 0.11, h, 0, 0, 0, C.pole, 8);
    k.box(1.8, 0.08, 0.08, 0.9, h - 0.6, 0, C.lamp);
    k.box(0.6, 0.16, 0.3, 1.9, h - 0.68, 0, C.lamp);
  });
}
function flagpole(k: Kit, x: number, z: number, h: number, flags: readonly Flag[]): void {
  k.withSnow('none', () => {
    k.cylinder(0.07, 0.04, h, x, 0, z, C.white, 8);
    k.add(new THREE.SphereGeometry(0.08, 8, 6), C.white, null, k.matrix(x, h + 0.05, z));
    flags.forEach((flag, i) => addFlag(k, flag, x, h - 0.9 - i * 1.3, z + 0.05, 0.85));
  });
}
function shrub(k: Kit, x: number, z: number, r: number, color: number): void {
  if (k.low) return;
  k.withSnow('none', () => {
    const g = new THREE.IcosahedronGeometry(r, 0); g.scale(1, 0.7, 1);
    k.add(g, color, null, k.matrix(x, k.ground(x, z) + r * 0.45, z));
  });
}
function conifer(k: Kit, x: number, z: number, h: number): void {
  if (artTags.treeless) return;
  k.withSnow('none', () => {
    const g = k.ground(x, z);
    k.add(new THREE.ConeGeometry(h * 0.28, h, 7), C.evergreen, null, k.matrix(x, g + h / 2 + 0.15, z));
  });
}

// ---- the stone church ---------------------------------------------------------------------------------------------
function church(k: Kit): void {
  k.at(VILLAGE_PLACES.church, 0.3);
  const L = 12, W = 6.75, eave = 6, ridge = 13, TX = 16.6, TW = 2.9;
  const north = new Face('z+', W), south = new Face('z-', -W), west = new Face('x+', L), east = new Face('x-', -L);
  // Plinth and walls.
  k.grounded(-L - 0.1, L + 0.1, -W - 0.1, W + 0.1, 0.5, C.plinth);
  k.grounded(L, TX + 0.1, -TW - 0.1, TW + 0.1, 0.5, C.plinth);
  k.grounded(-16.1, -L, -7.1, 7.1, 0.5, C.plinth);
  k.span(-L, L, 0.5, eave, -W, W, C.stone, 'stone');
  k.gable(west, 0, W, eave, ridge - eave, C.stone, 'stone');
  k.gable(east, 0, W, eave, ridge - eave, C.stone, 'stone');
  // Steep sage standing-seam roof; the west end stops behind the coped parapet, the east end overhangs a little.
  k.roof({ a0: -L, a1: L, w: W, eave, rise: ridge - eave, over: 0.35, endOver: 0.0, alongX: true, color: C.sage, tex: 'seam', fascia: C.white });
  k.box(2 * L + 0.2, 0.18, 0.34, 0, ridge + 0.05, 0, C.sageDark);
  for (const s of [-1, 1]) {   // west coping along both rakes, kneelers at the eaves
    const ang = Math.atan2(ridge - eave, W), len = Math.hypot(W, ridge - eave) + 0.3;
    k.box(0.62, 0.32, len, L + 0.06, (eave + ridge) / 2 + 0.24, s * W / 2, C.dressed, { rx: s * ang });
    k.box(0.7, 0.5, 0.75, L + 0.06, eave + 0.1, s * (W + 0.05), C.dressed);
  }
  k.box(0.5, 0.5, 0.5, L + 0.06, ridge + 0.35, 0, C.dressed);
  // Brick chimney on the ridge near the east gable.
  k.span(-9.9, -9.0, ridge - 1.2, ridge + 1.6, -0.45, 0.45, C.brick);
  k.span(-10.0, -8.9, ridge + 1.6, ridge + 1.75, -0.55, 0.55, 0x5a3a30);
  // Pilaster buttresses between the six bays, both long sides; dressed quoins at the corners.
  const bays = [-8.75, -5.25, -1.75, 1.75, 5.25, 8.75];
  for (const f of [north, south]) {
    for (const x of [-10.5, -7, -3.5, 0, 3.5, 7, 10.5]) {
      const u = f === north ? x : -x;
      k.onWall(f, u, 2.95, 0.7, 4.9, 0, 0.26, C.stone);
      k.onWall(f, u, 5.47, 0.8, 0.16, 0, 0.32, C.dressed);
    }
    for (const x of bays) lancetWindow(k, f, f === north ? x : -x, 1.5, 2.1, 4.5, 5.45, C.dressed);
  }
  if (!k.low) for (const [f, us] of [[north, [-L, L]], [south, [-L, L]]] as const) for (const u of us) for (let y = 0.6, i = 0; y < eave - 0.3; y += 0.62, i++) {
    const long = i % 2 ? 0.9 : 0.5, side = u > 0 ? -1 : 1;
    k.onWall(f, u + side * long / 2, y + 0.29, long, 0.56, 0, 0.04, C.dressed);
  }
  // Stepped angle buttresses at the two west corners.
  for (const s of [-1, 1]) {
    k.grounded(L, L + 1.1, s > 0 ? W - 0.9 : -W, s > 0 ? W : -W + 0.9, 0.0, C.stone);
    k.span(L, L + 1.1, 0, 3.0, s > 0 ? W - 0.9 : -W, s > 0 ? W : -W + 0.9, C.stone, 'stone');
    k.span(L, L + 0.6, 3.0, 5.2, s > 0 ? W - 0.9 : -W, s > 0 ? W : -W + 0.9, C.stone, 'stone');
    k.span(L - 0.9, L, 0, 3.0, s > 0 ? W : -W - 1.1, s > 0 ? W + 1.1 : -W, C.stone, 'stone');
    k.span(L - 0.9, L, 3.0, 5.2, s > 0 ? W : -W - 0.6, s > 0 ? W + 0.6 : -W, C.stone, 'stone');
    if (!k.low) {
      k.span(L, L + 1.18, 2.95, 3.12, s > 0 ? W - 0.95 : -W - 0.05, s > 0 ? W + 0.05 : -W + 0.95, C.dressed);
      k.span(L, L + 0.68, 5.15, 5.32, s > 0 ? W - 0.95 : -W - 0.05, s > 0 ? W + 0.05 : -W + 0.95, C.dressed);
    }
    // The west front: one two-light lancet each side of the tower.
    lancetWindow(k, west, -s * 4.6, 1.35, 2.1, 4.5, 5.4, C.dressed);
  }
  // The tower: three stages, thickened corners, string courses, a belfry and a cornice.
  const T0 = L, top = 15.9, tw = new Face('x+', TX), tn = new Face('z+', TW), ts = new Face('z-', -TW), te = new Face('x-', T0);
  k.span(T0, TX, 0.5, top, -TW, TW, C.stone, 'stone');
  for (const [x, z] of [[TX, TW], [TX, -TW], [T0 + 0.35, TW], [T0 + 0.35, -TW]]) k.box(1.0, top - 0.5, 1.0, x - 0.25 * Math.sign(x - T0 - 2), (top + 0.5) / 2, z - 0.25 * Math.sign(z), C.stone, { tex: 'stone' });
  for (const y of [6.2, 11.4]) k.span(T0 - 0.05, TX + 0.35, y - 0.12, y + 0.12, -TW - 0.35, TW + 0.35, C.dressed);
  k.span(T0 - 0.25, TX + 0.55, top, top + 0.4, -TW - 0.55, TW + 0.55, C.dressed);
  k.span(T0 - 0.1, TX + 0.4, top + 0.4, top + 0.55, -TW - 0.4, TW + 0.4, C.dressed);
  for (const f of [tw, tn, ts, te]) {
    for (const s of [-1, 1]) {
      const u = (f === tw || f === te ? 0 : (f === tn ? 1 : -1) * (T0 + TX) / 2) + s * 0.62;
      k.shape(lancetShape(0.98, 11.9, 14.2, 14.95, u), f, 0.08, C.white, 10);
      k.shape(lancetShape(0.78, 12.0, 14.2, 14.8, u), f, 0.1, C.louvre, 10);
      if (!k.low) for (let y = 12.25; y < 14.4; y += 0.3) k.onWall(f, u, y, 0.78, 0.05, 0.1, 0.06, 0x5d6166, -0.0);
    }
  }
  const mid = (T0 + TX) / 2;
  for (const f of [tn, ts]) {   // shaft: one narrow lancet at nave-window height, a slit high up
    const u = f === tn ? mid : -mid;
    lancetWindow(k, f, u, 0.62, 2.7, 4.6, 5.2, C.dressed, 1);
    k.shape(lancetShape(0.3, 8.8, 10.0, 10.3, u), f, 0.04, C.glass, 6);
  }
  k.shape(lancetShape(0.5, 7.4, 8.9, 9.3, 0), tw, 0.04, C.glass, 6);
  // Main door: cream double doors under a traceried pointed fanlight, in a deep moulded surround with a gabled hood.
  for (const [w, apex, d, col] of [[3.1, 4.75, 0.02, C.dressed], [2.75, 4.5, 0.08, 0xbfae8c], [2.4, 4.3, 0.14, C.dressed]] as const) {
    k.shape(lancetShape(w, 0, 2.85, apex), tw, d, col, 14);
  }
  k.shape(lancetShape(2.0, 0, 2.85, 4.1), tw, 0.17, C.glass, 14);
  k.onWall(tw, 0, 1.38, 1.96, 2.76, 0.18, 0.05, C.cream);
  if (!k.low) {
    k.onWall(tw, 0, 1.38, 0.05, 2.76, 0.23, 0.02, 0x9b9277);
    for (const s of [-1, 1]) for (const y of [0.7, 2.0]) k.onWall(tw, s * 0.5, y, 0.7, 0.8, 0.23, 0.02, 0xdcd1b2);
    k.onWall(tw, 0, 2.86, 2.0, 0.09, 0.2, 0.03, C.white);
    k.onWall(tw, 0, 3.25, 0.06, 0.8, 0.2, 0.03, C.white);
    k.add(new THREE.RingGeometry(0.2, 0.26, 14), C.white, null, tw.at(0, 3.72, 0.21));
  }
  const hood = new THREE.Shape([new THREE.Vector2(-1.9, 0), new THREE.Vector2(1.9, 0), new THREE.Vector2(0, 1.2)]);
  k.add(new THREE.ExtrudeGeometry(hood, { depth: 0.55, bevelEnabled: false }), C.dressed, null, tw.at(0, 4.85, -0.05));
  k.span(TX, TX + 0.55, 4.7, 4.88, -2.05, 2.05, C.dressed);
  // Plain cream side door at the foot of the tower's south face.
  k.onWall(ts, -(T0 + 1.3), 1.12, 1.0, 2.2, 0.02, 0.05, C.cream);
  k.onWall(ts, -(T0 + 1.3), 1.12, 1.24, 2.4, 0.0, 0.03, C.dressed);
  // Spire: a steep square pyramid with a bell-cast foot, dark slate, and a cross.
  const R = 2.55, prof = [[R * 1.16, 0], [R * 0.93, 0.55], [R * 0.8, 1.0], [0.05, 4.5], [0, 4.52]].map(([x, y]) => new THREE.Vector2(x, y));
  const spire = new THREE.LatheGeometry(prof, 4, Math.PI / 4); spire.scale(1, 1, 1.18);
  k.add(spire, C.slate, null, k.matrix(mid, top + 0.55, 0));
  const tip = top + 0.55 + 4.5;
  k.box(0.1, 1.15, 0.1, mid, tip + 0.5, 0, C.iron);
  k.box(0.1, 0.1, 0.6, mid, tip + 0.75, 0, C.iron);
  // East annex: low, full nave width, same roof colour; two small lancets on its south face.
  k.span(-16, -L, 0.5, 3.4, -7, 7, C.stone, 'stone');
  k.roof({ a0: -7, a1: 7, c: -14, w: 2, eave: 3.4, rise: 1.6, over: 0.3, hip0: true, hip1: true, alongX: false, color: C.sage, tex: 'seam', fascia: C.white });
  const annexS = new Face('z-', -7);
  for (const x of [-15, -13.2]) lancetWindow(k, annexS, -x, 0.55, 1.3, 2.3, 2.7, C.dressed, 1);
  k.cylinder(0.06, 0.06, eave - 0.3, L - 0.25, 0.3, -W - 0.15, 0x7d8a86, 6);
}

/** Retaining wall, stair, handrails, ramp, planters, monument and lawn sign in front of the church. */
function churchGrounds(k: Kit, site: JudiqueVillageSite, bare: boolean): void {
  ownParts(k,site.damage.get(VILLAGE_ITEMS.arch),()=>{
    // Arched timber walk entrance across the highway. Leave the passage open.
    k.point(...VILLAGE_ITEMS.arch, 0);
    for (const sign of [-1, 1]) {
      const x = sign * 1.15;
      for (const z of [-0.87, 0.87]) k.grounded(x - 0.09, x + 0.09, z - 0.09, z + 0.09, 2.06, C.wood);
      k.box(0.16, 0.16, 2.16, x, 2.02, 0, C.timber);
      const ground = k.ground(sign * 3.35, 0);
      k.box(Math.hypot(2.2, 1.85 - ground), 0.13, 0.12, sign * 2.25, (ground + 1.85) / 2, 0, C.wood,
        { rz: -sign * Math.atan2(1.85 - ground, 2.2) });
    }
    const slats = k.low ? 8 : 14;
    for (let i = 0; i < slats; i++) {
      const a = Math.PI * (i + 0.5) / slats;
      k.box(3.52 / slats, 0.14, 2.32, 1.15 * Math.cos(a), 2.07 + 1.15 * Math.sin(a), 0, C.wood, { rz: a - Math.PI / 2 });
    }
  });
  // The four broad crowns frame the steps, with daylight under the branches.
  k.withSnow('none', () => {
    for (const [i, [e, n]] of VILLAGE_ITEMS.churchTrees.entries()) {
      if (artTags.treeless) break;
      const done=startParts(k,site.damage.get(VILLAGE_ITEMS.churchTrees[i]));
      k.point(e, n, 0);
      k.cylinder(0.45, 0.26, 5.8, 0, -0.2, 0, 0x66584b, 7);
      const h = 7.3 + (i % 3) * 0.55;
      if (bare) {
        for (const side of [-1, 1]) {
          k.box(0.24, 5.6, 0.24, side * 1.1, h - 1.4, 0, 0x66584b, { rz: -side * 0.45 });
          if (!k.low) k.box(0.15, 4.4, 0.15, side * 0.2, h, side, 0x66584b, { rx: side * 0.45 });
        }
        done(); continue;
      }
      for (const dx of (k.low ? [0] : [-1.35, 1.35, 0])) {
        const crown = new THREE.IcosahedronGeometry(dx ? 3.2 : 3.85, 0);
        crown.scale(1.12, 1, 1.16);
        k.add(crown, dx ? 0x536224 : 0x829038, null, k.matrix(dx, h + (dx ? 0 : 1), dx * 0.48, { ry: i + dx }));
      }
      done();
    }
  });
  // The red sandstone wall: two runs either side of the stair, each piece level-topped and set into the bank.
  for (const run of CHURCH_WALL) {
    ownParts(k,site.damage.get(run),()=>{
      const pts = run.map(([e, n]) => site.world(e, n));
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z), head = Math.atan2(b.x - a.x, -(b.z - a.z));
        const e = (a.x + b.x) / 2 + site.village[0], n = site.village[1] - (a.z + b.z) / 2;
        k.point(e, n, head * 180 / Math.PI);
        const front = Math.min(k.ground(0, -0.9), k.ground(-len / 2, -0.9), k.ground(len / 2, -0.9));
        const back = Math.max(k.ground(0, 1.0), k.ground(-len / 2, 1.0), k.ground(len / 2, 1.0));
        const top = Math.max(front + 0.9, back + 0.2);
        k.grounded(-len / 2 - 0.02, len / 2 + 0.02, -0.3, 0.3, top, C.redStone, 'stone');
        k.span(-len / 2 - 0.05, len / 2 + 0.05, top, top + 0.12, -0.36, 0.36, 0xa86a52);
      }
    });
  }
  // The stair, in the church frame: 8 steps, a landing, 5 steps to the door platform.
  k.at(VILLAGE_PLACES.church, 0.3);
  const xFoot = 31.0, xPlat = 18.6, sw = 1.25, foot = k.ground(xFoot + 0.6, 0);
  // Thirteen equal rises from the foot of the stair to the door platform, whatever the bank's height.
  const rise = Math.max(0.02, -foot / 13), run = 0.32, landing = foot + 8 * rise, rise2 = rise;
  for (let i = 0; i < 8; i++) k.grounded(xFoot - (i + 1) * run, xFoot - i * run + (i === 0 ? 0.3 : 0), -sw, sw, foot + (i + 1) * rise, C.concrete);
  const xL0 = xFoot - 8 * run, xL1 = xPlat + 5 * run;
  k.grounded(xL1, xL0, -sw, sw, landing, C.concrete);
  for (let i = 0; i < 5; i++) k.grounded(xPlat + (4 - i) * run, xPlat + (5 - i) * run, -sw, sw, landing + (i + 1) * rise2, C.concrete);
  k.grounded(16.6, xPlat, -2.4, 4.8, 0, C.concrete);
  for (const z of [-sw, 0, sw]) {
    rail(k, v(xFoot, foot + 0.9, z), v(xL0, landing + 0.9, z));
    rail(k, v(xL1, landing + 0.9, z), v(xPlat, 0.9, z));
    if (z !== 0) rail(k, v(xL0, landing + 0.9, z), v(xL1, landing + 0.9, z));
  }
  // The ramp along the north side of the front.
  const xr = 27.5, low = Math.min(-0.05, k.ground(xr + 0.4, 4.1)), steps = k.low ? 3 : 6;
  for (let i = 0; i < steps; i++) {
    const x0 = xPlat + (xr - xPlat) * i / steps, x1 = xPlat + (xr - xPlat) * (i + 1) / steps;
    const y0 = low * i / steps, y1 = low * (i + 1) / steps, len = Math.hypot(x1 - x0, y1 - y0);
    k.box(len, 0.2, 1.4, (x0 + x1) / 2, (y0 + y1) / 2 - 0.1, 4.1, C.concrete, { rz: Math.atan2(y1 - y0, x1 - x0) });
    k.grounded(x0, x1, 3.4, 4.8, Math.min(y0, y1) - 0.18, C.concrete);
  }
  for (const z of [3.35, 4.85]) rail(k, v(xPlat, 0.9, z), v(xr, low + 0.9, z));
  // Round planters at the stair foot.
  for (const s of [-1, 1]) {
    const x = xFoot + 0.9, z = s * 2.3, g = k.ground(x, z);
    k.cylinder(0.6, 0.6, 0.6, x, g - 0.05, z, C.dressed, 14);
    k.cylinder(0.52, 0.52, 0.04, x, g + 0.55, z, C.soil, 14);
    shrub(k, x, z, 0.45, C.evergreen);
  }
  // The monument: a figure on a tall stone pedestal in a red flower bed.
  k.withSnow('none', () => {
    ownParts(k,site.damage.get(VILLAGE_ITEMS.monument),()=>{
      const [me, mn] = VILLAGE_ITEMS.monument;
      k.point(me, mn, 275);
      const mg = Math.max(k.ground(0, 0), k.ground(0.8, 0.8), k.ground(-0.8, -0.8));
      k.add(new THREE.CircleGeometry(1.9, k.low ? 10 : 20).rotateX(-Math.PI / 2), C.flowers, null, k.matrix(0, mg + 0.06, 0));
      if (!k.low) k.add(new THREE.RingGeometry(1.9, 2.05, 20).rotateX(-Math.PI / 2), C.dressed, null, k.matrix(0, mg + 0.07, 0));
      k.grounded(-0.9, 0.9, -0.9, 0.9, mg + 0.35, C.dressed);
      k.span(-0.6, 0.6, mg + 0.35, mg + 2.6, -0.6, 0.6, 0xc4beaf);
      k.span(-0.72, 0.72, mg + 2.6, mg + 2.85, -0.72, 0.72, C.dressed);
      const f = mg + 2.85;
      k.cylinder(0.34, 0.2, 1.35, 0, f, 0, C.marble, 10);
      k.add(new THREE.SphereGeometry(0.15, 10, 8), C.marble, null, k.matrix(0, f + 1.52, 0));
      if (!k.low) for (const s of [-1, 1]) k.box(0.1, 0.62, 0.12, 0.05, f + 1.0, s * 0.27, C.marble, { rx: s * 0.25 });
    });
    // The lawn sign north-west of the church (blank), and a small black box on a post.
    ownParts(k,site.damage.get(VILLAGE_ITEMS.churchSign),()=>{
      const [se, sn] = VILLAGE_ITEMS.churchSign;
      k.point(se, sn, 5);
      const sg = k.ground(0, 0);
      for (const x of [-1.05, 1.05]) k.box(0.12, 1.9, 0.12, x, sg + 0.95, 0, C.white);
      k.box(2.2, 1.15, 0.1, 0, sg + 1.3, 0, C.white);
      if (!k.low) { k.box(2.0, 0.95, 0.02, 0, sg + 1.3, 0.06, 0xe7e6e0); k.box(0.06, 1.1, 0.06, 2.4, k.ground(2.4, 0) + 0.55, 0, C.iron); k.box(0.35, 0.3, 0.25, 2.4, k.ground(2.4, 0) + 1.2, 0, C.iron); }
    });
  });
}

// ---- the music centre ---------------------------------------------------------------------------------------------
function musicCentre(k: Kit, site: JudiqueVillageSite): void {
  k.at(VILLAGE_PLACES.music, 0.35);
  const eave = 3.3, wall = C.musicWall, sid: Tex = 'siding';
  k.grounded(-16, 16, -10.4, 10.4, 0.0, C.plinth);
  k.span(-13.5, 16, 0, eave, -10.4, 7.6, wall, sid);
  k.span(-3.5, 16, 0, eave, 7.6, 10.4, wall, sid);
  k.span(-16, -13.5, 0, eave, -10.4, -6, wall, sid);
  k.span(-16, -13.5, 0, eave, 1, 7.6, wall, sid);
  for (const [x, z] of [[16, 10.4], [16, -10.4], [-16, -10.4], [-3.5, 10.4]]) k.box(0.18, eave, 0.18, x, eave / 2, z, C.white);
  k.roof({ a0: -16, a1: 16, w: 10.4, eave, rise: 5.6, over: 0.5, hip0: true, hip1: true, alongX: true, color: C.lightShingle, tex: 'shingle', fascia: C.white });
  // The front cross gable with its moon gate entrance and a painted round emblem (no words).
  k.span(-3.5, 3.5, 0, eave, 10.4, 11.6, wall, sid);
  const fg = new Face('z+', 11.6);
  k.gable(fg, 0, 3.5, eave, 3.7, wall, sid);
  k.roof({ a0: 4, a1: 11.6, w: 3.5, eave, rise: 3.7, over: 0.4, alongX: false, color: C.lightShingle, tex: 'shingle', fascia: C.white, rake: true });
  k.onWall(fg, 0, eave - 0.12, 7.1, 0.25, 0, 0.06, C.white);
  k.shape(moonRing(1.32, 1.6, 1.25), fg, 0.03, C.white, 24);
  k.shape(moonShape(1.32, 1.25), fg, 0.02, 0x2d322f, 24);
  k.onWall(fg, 0, 1.12, 1.6, 2.24, 0.025, 0.04, C.white);
  k.onWall(fg, 0, 1.12, 1.4, 2.04, 0.05, 0.02, C.glass);
  if (!k.low) k.onWall(fg, 0, 1.12, 0.05, 2.04, 0.07, 0.02, C.white);
  k.add(new THREE.CircleGeometry(0.62, k.low ? 12 : 24), C.maroon, null, fg.at(0, 5.0, 0.03));
  k.add(new THREE.CircleGeometry(0.46, k.low ? 12 : 24), 0xe4cf8e, null, fg.at(0, 5.0, 0.04));
  // The recessed porch between the turret and the cross gable: square white columns, glazed doors with sidelights.
  k.grounded(-9.7, -3.5, 7.6, 10.4, 0.05, 0xb9b6ad);
  for (const x of [-9.1, -6.4, -3.9]) k.box(0.26, eave, 0.26, x, eave / 2, 10.1, C.white);
  k.span(-9.8, -3.5, eave - 0.3, eave, 9.95, 10.4, C.white);
  const porch = new Face('z+', 7.6);
  k.onWall(porch, -6.6, 1.2, 2.6, 2.4, 0, 0.05, C.white);
  for (const [u, w] of [[-6.6, 1.5], [-7.65, 0.38], [-5.55, 0.38]] as const) k.onWall(porch, u, 1.2, w, 2.2, 0.05, 0.02, C.glass);
  // The round turret with its witch-hat cone, a white fascia band and three multi-pane casements.
  const tx = -13.2, tz = 7.4, tr = 3.5;
  k.cylinder(tr + 0.05, tr + 0.05, 0.35, tx, -0.35, tz, C.plinth, 24);
  k.cylinder(tr, tr, 4.4, tx, 0, tz, wall, 24, { tex: sid });
  k.cylinder(tr + 0.08, tr + 0.08, 0.4, tx, 4.2, tz, C.white, 24);
  const cone = new THREE.ConeGeometry(tr + 0.45, 6.5, k.low ? 12 : 24, 1, true);
  const cuv = cone.attributes.uv; for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) * Math.PI * 2 * (tr + 0.45), cuv.getY(i) * 7.3);
  k.add(cone, C.cone, 'seam', k.matrix(tx, 4.6 + 3.25, tz));
  k.box(0.08, 0.6, 0.08, tx, 11.3, tz, C.cone);
  for (const deg of [90, 135, 180]) {
    const t = deg * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t);
    const m = k.matrix(tx + dx * (tr + 0.02), 0, tz + dz * (tr + 0.02), { ry: Math.atan2(dx, dz) });
    for (const [w, h, d, col] of [[1.2, 1.7, 0, C.white], [1.0, 1.5, 0.05, C.glass]] as const) k.add(new THREE.BoxGeometry(w, h, 0.04), col, null, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.85, d)));
    if (!k.low) for (const [w, h, y] of [[0.05, 1.5, 1.85], [1.0, 0.05, 1.6], [1.0, 0.05, 2.1]]) k.add(new THREE.BoxGeometry(w, h, 0.04), C.white, null, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0.09)));
  }
  // The north part of the front: two six-over-six windows and a heat pump.
  const front = new Face('z+', 10.4);
  for (const x of [7.4, 12.6]) sashWindow(k, front, x, 0.9, 1.0, 1.6, 3, 4);
  heatPump(k, front, 10.0);
  // A small triangular vent gable on the front slope.
  const vy = eave + (10.4 - 7.6) * 5.6 / 10.4;
  const vent = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.9, 0), new THREE.Vector2(0.9, 0), new THREE.Vector2(0, 0.9)]), { depth: 1.6, bevelEnabled: false });
  k.add(vent, C.lightShingle, null, k.matrix(9.5, vy - 0.15, 6.0));
  k.add(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.8, 0), new THREE.Vector2(0.8, 0), new THREE.Vector2(0, 0.8)])), C.white, null, k.matrix(9.5, vy - 0.12, 7.62));
  // The south side: a second recessed porch with white posts and a second moon gate, a window and a heat pump.
  k.grounded(-16, -13.5, -6, 1, 0.05, 0xb9b6ad);
  for (const z of [-5.6, -2.5, 0.6]) k.box(0.22, eave, 0.22, -15.75, eave / 2, z, C.white);
  const sp = new Face('x-', -13.5);
  k.shape(moonRing(1.1, 1.35, 1.05, -2.5), sp, 0.03, C.white, 20);
  k.shape(moonShape(1.1, 1.05, -2.5), sp, 0.02, 0x2d322f, 20);
  k.onWall(sp, -2.5, 1.0, 1.0, 2.0, 0.04, 0.03, C.cream);
  const side = new Face('x-', -16);
  sashWindow(k, side, -8.2, 0.9, 1.0, 1.5, 3, 4);
  heatPump(k, side, 2.4);
  // West and north faces were not seen: plain windows so they are not blank.
  const back = new Face('z-', -10.4);
  for (const u of [-11, -5, 1, 7, 12]) sashWindow(k, back, u, 0.9, 1.0, 1.5, 2, 2);
  sashWindow(k, new Face('x+', 16), 0, 0.9, 1.0, 1.5, 2, 2);
  // The front yard: a patio with picnic tables, a flagpole with two flags, shrubs and small conifers, bollards.
  k.grounded(-10, -2.5, 10.6, 15.4, Math.max(k.ground(-6, 13), k.ground(-10, 15)) + 0.04, 0xa19d94);
  if (!k.low) for (const [x, z] of [[-8.6, 12.3], [-5.6, 12.3], [-8.6, 14.4], [-5.6, 14.4]]) {
    const y = Math.max(k.ground(-6, 13), k.ground(-10, 15)) + 0.04;
    k.box(1.8, 0.06, 0.75, x, y + 0.75, z, C.timber);
    for (const s of [-1, 1]) { k.box(1.8, 0.05, 0.26, x, y + 0.45, z + s * 0.62, C.timber); k.box(0.08, 0.72, 1.4, x + s * 0.7, y + 0.36, z, 0x6b4e33); }
  }
  k.at(VILLAGE_PLACES.music, 0);
  flagpole(k, 4.5, 16.5, 8.0, ['canada', 'nova-scotia']);
  k.at(VILLAGE_PLACES.music, 0.35);
  for (const [x, z] of [[-11, 15.8], [-1.6, 15.8], [6, 12.2], [14, 12.0]]) shrub(k, x, z, 0.55, 0x6e2a26);
  for (const [x, z] of [[-12.4, 12.6], [2.2, 13.0]]) conifer(k, x, z, 2.2);
  if (!k.low) for (const x of [-2, 0.5, 3, 5.5]) k.box(0.18, 0.8, 0.18, x, k.ground(x, 17.5) + 0.4, 17.5, 0x3a3c3e);
  // The freestanding sign faces both approaches. The maroon board sits above a dark, blank panel.
  k.withSnow('none', () => {
    ownParts(k,site.damage.get(VILLAGE_ITEMS.musicSign),()=>{
      const [se, sn] = VILLAGE_ITEMS.musicSign;
      k.point(se, sn, 78);
      const g = Math.max(k.ground(-1.6, 0), k.ground(1.6, 0), k.ground(0, 0));
      k.grounded(-1.9, 1.9, -0.75, 0.75, g + 0.45, C.timber);
      k.span(-1.75, 1.75, g + 0.45, g + 0.5, -0.6, 0.6, C.soil);
      for (const x of [-1.3, 1.3]) k.box(0.2, 3.0, 0.2, x, g + 1.95, 0, C.white);
      const scroll = new THREE.Shape();
      scroll.moveTo(-1.45, 0); scroll.lineTo(1.45, 0); scroll.lineTo(1.45, 0.45); scroll.quadraticCurveTo(1.2, 0.5, 1.0, 0.75);
      scroll.quadraticCurveTo(0, 1.0, -1.0, 0.75); scroll.quadraticCurveTo(-1.2, 0.5, -1.45, 0.45); scroll.closePath();
      const board = new THREE.ExtrudeGeometry(scroll, { depth: 0.12, bevelEnabled: false, curveSegments: k.low ? 3 : 8 });
      k.add(board, C.maroon, null, k.matrix(0, g + 2.45, -0.06));
      k.box(2.4, 1.0, 0.16, 0, g + 1.75, 0, 0x16181a);
      k.box(2.2, 0.82, 0.02, 0, g + 1.75, 0.09, C.led);
      k.box(2.2, 0.82, 0.02, 0, g + 1.75, -0.09, C.led);
      if (!k.low) for (const x of [-0.9, 0.9]) shrub(k, x, 1.1, 0.35, 0x6e2a26);
    });
    // Two yellow charging posts by the parking on the side road.
    for (const point of VILLAGE_ITEMS.evPosts) {
      const [e,n]=point;
      ownParts(k,site.damage.get(point),()=>{
        k.point(e, n, 270);
        k.box(0.35, 1.5, 0.3, 0, k.ground(0, 0) + 0.75, 0, 0xe0c12a);
      });
    }
  });
}

// ---- the community centre and its lot -----------------------------------------------------------------------------
function communityCentre(k: Kit, site: JudiqueVillageSite): void {
  k.at(VILLAGE_PLACES.hall, 0.3);
  const wall = C.hallWall, roofC = C.hallRoof, sid: Tex = 'siding', he = 3.4, we = 3.6, wx0 = -14.6, wx1 = -2.6, wc = (wx0 + wx1) / 2;
  k.grounded(-17, 17, -8.05, 8.05, 0, C.plinth);
  k.grounded(wx0, wx1, -13.3, 14.7, 0, C.plinth);
  k.span(-17, 17, 0, he, -8.05, 8.05, wall, sid);
  k.roof({ a0: -17, a1: 17, w: 8.05, eave: he, rise: 4.6, over: 0.45, hip1: true, alongX: true, color: roofC, tex: 'shingle', fascia: C.white, rake: true });
  k.gable(new Face('x-', -17), 0, 8.05, he, 4.6, wall, sid);
  // The cross wing at the south end: a tall front gable facing the lot.
  k.span(wx0, wx1, 0, we, -13.3, 14.7, wall, sid);
  k.roof({ a0: -13.3, a1: 14.7, c: wc, w: 6, eave: we, rise: 4.9, over: 0.45, alongX: false, color: roofC, tex: 'shingle', fascia: C.white, rake: true });
  const fg = new Face('z+', 14.7), bg = new Face('z-', -13.3);
  k.gable(fg, wc, 6, we, 4.9, wall, sid);
  k.gable(bg, -wc, 6, we, 4.9, wall, sid);
  for (const [x, z] of [[wx0, 14.7], [wx1, 14.7], [wx0, -13.3], [wx1, -13.3], [17, 8.05], [17, -8.05], [-17, 8.05], [-17, -8.05]]) k.box(0.16, he, 0.16, x, he / 2, z, C.white);
  // A stepped group of three tall windows in the apex, the centre one tallest.
  for (const [du, h] of [[-1.15, 1.7], [0, 2.35], [1.15, 1.7]]) sashWindow(k, fg, wc + du, 4.15, 0.85, h, 1, 3);
  // The gabled entrance porch on two white columns; its gable board is blank.
  const px0 = wc - 2.1, px1 = wc + 2.1;
  k.grounded(px0, px1, 14.7, 17.4, 0.05, 0xb3afa6);
  for (const x of [px0 + 0.3, px1 - 0.3]) k.box(0.28, 2.85, 0.28, x, 1.47, 17.1, C.white);
  k.roof({ a0: 14.7, a1: 17.3, c: wc, w: 2.1, eave: 2.9, rise: 1.5, over: 0.25, alongX: false, color: roofC, tex: 'shingle', fascia: C.white, rake: true });
  const pg = new Face('z+', 17.55);
  k.gable(pg, wc, 2.35, 2.9, 1.5, C.white);
  k.onWall(pg, wc, 3.35, 1.7, 0.42, 0.02, 0.04, 0x2f3b4a);
  k.onWall(fg, wc, 1.15, 1.9, 2.3, 0, 0.05, C.white);
  k.onWall(fg, wc, 1.15, 1.7, 2.15, 0.05, 0.02, C.glass);
  if (!k.low) k.onWall(fg, wc, 1.15, 0.05, 2.15, 0.07, 0.02, C.white);
  for (const du of [-4.3, 4.3]) sashWindow(k, fg, wc + du, 0.95, 1.0, 1.45, 2, 2);
  // The north wing along the lot: four white six-pane windows and heat pumps.
  const ef = new Face('z+', 8.05);
  for (const x of [1.4, 5.4, 9.4, 13.4]) sashWindow(k, ef, x, 1.1, 1.0, 1.25, 3, 2);
  for (const x of [3.4, 11.4]) heatPump(k, ef, x);
  const wf = new Face('z-', -8.05);
  for (const x of [1.4, 5.4, 9.4, 13.4]) sashWindow(k, wf, -x, 1.1, 1.0, 1.25, 3, 2);
  for (const u of [5.7, 11.5]) sashWindow(k, bg, u, 0.95, 1.0, 1.4, 2, 2);
  sashWindow(k, new Face('x+', 17), 0, 1.1, 1.0, 1.25, 3, 2);

  // The lot's north edge: a post-and-rail fence, two small open shelters with green metal roofs, a notice board.
  const fence = VILLAGE_ITEMS.lotFence;
  for (let i = 1; i < fence.length; i++) {
    ownParts(k,site.damage.get(fence[i]),()=>{
      const [ae, an] = fence[i - 1], [be, bn] = fence[i], len = Math.hypot(be - ae, bn - an), az = Math.atan2(be - ae, bn - an) * 180 / Math.PI;
      k.point((ae + be) / 2, (an + bn) / 2, az);
      const posts = Math.round(len / (k.low ? 4.8 : 2.4));
      for (let j = 0; j <= posts; j++) { const x = -len / 2 + len * j / posts; k.box(0.13, 1.25, 0.13, x, k.ground(x, 0) + 0.5, 0, C.rail); }
      for (let j = 0; j < posts; j++) {
        const x0 = -len / 2 + len * j / posts, x1 = -len / 2 + len * (j + 1) / posts;
        for (const h of k.low ? [0.85] : [0.45, 0.95]) rail(k, v(x0, k.ground(x0, 0) + h, 0.06), v(x1, k.ground(x1, 0) + h, 0.06), C.rail, 0);
      }
    });
  }
  for (const point of VILLAGE_ITEMS.shelters) {
    const [e,n]=point;
    ownParts(k,site.damage.get(point),()=>{
      k.point(e, n, 355);
      const g = Math.max(k.ground(-1.5, -1.2), k.ground(1.5, 1.2), k.ground(0, 0));
      k.grounded(-1.5, 1.5, -1.2, 1.2, g + 0.12, 0x8d8a84);
      for (const [x, z] of [[-1.35, -1.05], [1.35, -1.05], [-1.35, 1.05], [1.35, 1.05]]) k.box(0.14, 2.25, 0.14, x, g + 1.24, z, C.wood);
      k.roof({ a0: -1.5, a1: 1.5, w: 1.2, eave: g + 2.36, rise: 0.7, over: 0.3, alongX: true, color: C.shelterRoof, tex: 'seam' });
      if (!k.low) { k.box(2.4, 0.06, 0.5, 0, g + 0.55, -0.6, C.timber); k.box(2.4, 0.06, 0.5, 0, g + 0.75, 0.3, C.timber); }
    });
  }
  ownParts(k,site.damage.get(VILLAGE_ITEMS.noticeBoard),()=>{
    const [ne, nn] = VILLAGE_ITEMS.noticeBoard;
    k.point(ne, nn, 85);
    const ng = k.ground(0, 0);
    for (const x of [-0.85, 0.85]) k.box(0.12, 2.2, 0.12, x, ng + 1.1, 0, C.wood);
    k.box(1.6, 1.0, 0.08, 0, ng + 1.4, 0, 0x6b4e33);
    k.box(1.45, 0.86, 0.02, 0, ng + 1.4, 0.05, 0xd8d2c0);
    k.roof({ a0: -1.0, a1: 1.0, w: 0.3, eave: ng + 2.05, rise: 0.3, over: 0.1, alongX: true, color: C.shelterRoof, tex: 'seam' });
  });
  // One tall lamp inside the lot, and a red hydrant at the highway edge.
  ownParts(k,site.damage.get(VILLAGE_ITEMS.lotLamp),()=>{
    lamp(k, VILLAGE_ITEMS.lotLamp[0], VILLAGE_ITEMS.lotLamp[1], 80, 9.5);
  });
  ownParts(k,site.damage.get(VILLAGE_ITEMS.hydrant),()=>{
    const [he2, hn] = VILLAGE_ITEMS.hydrant;
    k.point(he2, hn, 0);
    const hg = k.ground(0, 0);
    k.cylinder(0.16, 0.15, 0.62, 0, hg, 0, C.hydrant, 10);
    k.add(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), C.hydrant, null, k.matrix(0, hg + 0.62, 0));
    if (!k.low) k.box(0.5, 0.1, 0.1, 0, hg + 0.45, 0, C.hydrant);
  });
}

// ---- the white mansard house --------------------------------------------------------------------------------------
function mansardHouse(k: Kit): void {
  k.at(VILLAGE_PLACES.mansard, 0.45);
  // HX along the front (north-south), HZ deep; the driveway loop runs round the house and its ell.
  const wall = C.mansardWall, roofC = C.mansardRoof, eave = 4.18, curb = 7.0, inset = 0.95, sid: Tex = 'siding', HX = 5.5, HZ = 4.8;
  k.grounded(-HX, HX, -HZ, HZ, 0, C.plinth);
  k.span(-HX, HX, 0, eave, -HZ, HZ, wall, sid);
  k.span(-HX - 0.2, HX + 0.2, eave - 0.2, eave + 0.15, -HZ - 0.2, HZ + 0.2, C.white);
  // The Second Empire roof: a steep lower slope up to the curb, a shallow hip above it.
  const X = HX + 0.2, Z = HZ + 0.2, x1 = X - inset, z1 = Z - inset;
  const lo = (x: number, z: number) => v(x, eave + 0.15, z), hi = (x: number, z: number) => v(x, curb, z);
  k.facet([lo(-X, Z), lo(X, Z), hi(x1, z1), hi(-x1, z1)], roofC, 'shingle', v(1, 0, 0));
  k.facet([lo(X, -Z), lo(-X, -Z), hi(-x1, -z1), hi(x1, -z1)], roofC, 'shingle', v(-1, 0, 0));
  k.facet([lo(X, Z), lo(X, -Z), hi(x1, -z1), hi(x1, z1)], roofC, 'shingle', v(0, 0, -1));
  k.facet([lo(-X, -Z), lo(-X, Z), hi(-x1, z1), hi(-x1, -z1)], roofC, 'shingle', v(0, 0, 1));
  k.roof({ a0: -x1, a1: x1, w: z1, eave: curb, rise: 0.6, over: 0.12, hip0: true, hip1: true, alongX: true, color: 0x434c48, tex: 'shingle' });
  k.span(-x1 - 0.12, x1 + 0.12, curb - 0.08, curb + 0.06, -z1 - 0.12, z1 + 0.12, C.white);
  for (const x of [-3.2, 3.2]) { k.span(x - 0.35, x + 0.35, curb - 0.2, curb + 1.5, -1.6, -0.8, C.brick); k.span(x - 0.45, x + 0.45, curb + 1.5, curb + 1.62, -1.7, -0.7, 0x5a3a30); }
  // Three pedimented dormers on the front slope.
  for (const x of [-3.1, 0, 3.1]) {
    k.span(x - 0.6, x + 0.6, eave + 0.3, eave + 1.75, HZ - 1.1, HZ + 0.15, C.white);
    k.box(0.62, 0.95, 0.02, x, eave + 1.05, HZ + 0.17, C.glass);
    if (!k.low) k.box(0.62, 0.05, 0.03, x, eave + 1.05, HZ + 0.19, C.white);
    const ped = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.8, 0), new THREE.Vector2(0.8, 0), new THREE.Vector2(0, 0.6)]), { depth: 1.45, bevelEnabled: false });
    k.add(ped, C.white, null, k.matrix(x, eave + 1.75, HZ - 1.2));
    if (!k.low) for (const s of [-1, 1]) k.box(0.92, 0.05, 1.5, x + s * 0.4, eave + 2.07, HZ - 0.47, roofC, { rz: -s * 0.64 });
  }
  // The road sees three pairs of tall windows below the dormers. The entrance is on the side.
  const front = new Face('z+', HZ), sideN = new Face('x-', -HX), sideS = new Face('x+', HX), rear = new Face('z-', -HZ);
  for (const u of [-3.4, 0, 3.4]) {
    panel(k, front, u, 2.02, 2.16, 2.74, C.white);
    for (const offset of [-0.5, 0.5]) {
      panel(k, front, u + offset, 2.02, 0.87, 2.49, 0xa3aab0, 0.045);
      panel(k, front, u + offset, 2.02, 0.87, 0.09, C.white, 0.065);
      if (!k.low) panel(k, front, u + offset, 2.02, 0.056, 2.49, C.white, 0.065);
    }
    k.onWall(front, u, 0.63, 2.28, 0.1, 0, 0.16, C.white);
  }
  for (const f of [sideN, sideS]) for (const u of [-2.2, 2.2]) sashWindow(k, f, u, 1.1, 0.94, 2.0, 2, 2);
  sashWindow(k, rear, 3.6, 1.1, 0.94, 2.0, 2, 2);
  k.onWall(sideN, 0, 1.24, 1.24, 2.48, 0, 0.06, C.white);
  k.onWall(sideN, 0, 1.18, 1.02, 2.36, 0.06, 0.03, C.door);
  k.withSnow('none', () => {
    const tree = new THREE.IcosahedronGeometry(0.88, k.low ? 0 : 1);
    tree.scale(1, 1.54, 1);
    k.add(tree, 0x775249, null, k.matrix(0, k.ground(0, HZ + 1.8) + 1.24, HZ + 1.8));
  });
  // The rear ell, one and a half storeys under a gable, set inside the driveway's east bend.
  const e0 = -HZ - 3.6;
  k.grounded(-3, 3, e0, -HZ, 0, C.plinth);
  k.span(-3, 3, 0, 4.0, e0, -HZ, wall, sid);
  k.roof({ a0: e0, a1: -HZ, c: 0, w: 3, eave: 4.0, rise: 2.3, over: 0.3, alongX: false, color: roofC, tex: 'shingle', fascia: C.white, rake: true });
  const eg = new Face('z-', e0);
  k.gable(eg, 0, 3, 4.0, 2.3, wall, sid);
  sashWindow(k, eg, 0, 1.0, 0.85, 1.4, 2, 2);
  sashWindow(k, new Face('x-', -3), -6.6, 1.0, 0.85, 1.4, 2, 2);
}

// ---- the store, with the community mailbox bank --------------------------------------------------------------------
function store(k: Kit, site: JudiqueVillageSite): void {
  k.at(VILLAGE_PLACES.store, 0.25);
  const wall = C.storeWall, sid: Tex = 'siding', eave = 3.7, rise = 3.4, roofC = C.storeRoof;
  k.grounded(-11.2, 11.2, -4.4, 4.4, 0, C.plinth);
  k.span(-11.2, 11.2, 0, eave, -4.4, 4.4, wall, sid);
  k.roof({ a0: -11.2, a1: 11.2, w: 4.4, eave, rise, over: 0.35, alongX: true, color: roofC, tex: 'shingle', fascia: C.white, rake: true });
  const front = new Face('x+', 11.2), back = new Face('x-', -11.2), north = new Face('z-', -4.4), south = new Face('z+', 4.4);
  k.gable(front, 0, 4.4, eave, rise, wall, sid);
  k.gable(back, 0, 4.4, eave, rise, wall, sid);
  // White corner boards, and a brick chimney on the ridge.
  for (const [x, z] of [[11.2, -4.4], [11.2, 4.4], [-11.2, -4.4], [-11.2, 4.4]]) k.span(x - 0.09, x + 0.09, 0, eave, z - 0.09, z + 0.09, C.white);
  k.span(1.2, 1.8, eave + rise - 0.5, eave + rise + 0.9, -0.3, 0.3, C.brick);
  k.span(1.14, 1.86, eave + rise + 0.9, eave + rise + 1.0, -0.36, 0.36, 0x6f6c66);
  // The front is the gable end to the highway (u runs north): one white door on a concrete step with a shuttered
  // window each side, the WAYNE’S sign board leaning out above them, a lamp, and a small vent in the peak.
  k.grounded(11.2, 12.1, -0.3, 1.5, -0.05, C.concrete);
  k.onWall(front, -0.6, 1.07, 1.15, 2.2, 0, 0.05, C.white);
  k.onWall(front, -0.6, 1.02, 0.95, 2.05, 0.05, 0.03, 0xe4e2da);
  if (!k.low) { k.onWall(front, -0.6, 1.5, 0.55, 0.75, 0.08, 0.02, C.glass); k.onWall(front, -0.28, 1.0, 0.06, 0.14, 0.08, 0.04, 0x55585a); }
  for (const [u, w] of [[2.3, 1.15], [-3.0, 0.95]]) {
    sashWindow(k, front, u, 1.15, w, 1.0, 2, 2);
    for (const s of [-1, 1]) k.onWall(front, u + s * (w / 2 + 0.3), 1.65, 0.34, 1.12, 0, 0.04, C.white);
  }
  const signTilt = new THREE.Matrix4().makeRotationX(0.2);
  k.add(new THREE.BoxGeometry(3.1, 0.92, 0.08), 0x4a4d50, null, front.at(0.3, 3.5, 0.13).multiply(signTilt));
  k.add(new THREE.BoxGeometry(2.96, 0.78, 0.04), C.white, null, front.at(0.3, 3.5, 0.19).multiply(signTilt));
  k.add(
    new THREE.PlaneGeometry(2.9, 0.72),
    0xffffff,
    'storeSign',
    front.at(0.3, 3.5, 0.19).multiply(signTilt).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.025)),
  );
  if (!k.low) for (const u of [-0.9, 1.5]) k.onWall(front, u, 3.88, 0.06, 0.06, 0, 0.17, 0x4a4d50);
  k.onWall(front, 1.0, 2.55, 0.16, 0.2, 0, 0.16, 0x2c2e30);
  k.onWall(front, 0, eave + rise - 1.15, 0.5, 0.6, 0, 0.04, C.white);
  if (!k.low) for (let j = 0; j < 4; j++) k.onWall(front, 0, eave + rise - 1.36 + j * 0.14, 0.4, 0.05, 0.04, 0.02, C.louvre);
  // Blank boards near the front corner on both long walls: a tall yellow board on each, a long blue banner on the
  // north wall, and two small white boards. No words or marks.
  k.onWall(north, -9.3, 2.45, 1.05, 1.7, 0.02, 0.06, 0xe2b92e);
  k.onWall(north, -6.9, 2.75, 3.3, 1.15, 0.02, 0.03, 0x3f83c4);
  k.onWall(north, -6.9, 3.2, 3.3, 0.2, 0.05, 0.01, 0xf1f0ea);
  k.onWall(north, -10.5, 2.0, 0.75, 0.6, 0.02, 0.04, 0xf1f0ea);
  k.onWall(north, -10.3, 1.0, 0.5, 0.75, 0.02, 0.02, 0x3f83c4);
  k.onWall(south, 9.4, 2.45, 1.05, 1.7, 0.02, 0.06, 0xe2b92e);
  k.onWall(south, 10.5, 3.05, 0.7, 0.5, 0.02, 0.04, 0xf1f0ea);
  k.onWall(south, 9.4, 1.0, 0.5, 0.75, 0.02, 0.02, 0x4b3a78);
  sashWindow(k, south, 7.9, 2.15, 0.8, 0.75, 2, 1);
  k.onWall(south, 5.9, 1.45, 1.7, 1.35, 0, 0.05, C.white);
  k.onWall(south, 5.9, 1.45, 1.5, 1.15, 0.05, 0.01, 0xcfd9d6);
  heatPump(k, south, 3.9);
  if (!k.low) k.onWall(south, 3.9, 1.3, 1.2, 0.06, 0, 0.5, 0x8d8f8c);
  sashWindow(k, south, -1.0, 1.0, 1.0, 1.3, 2, 2);
  // The north wall, from the front corner back: a weathered ice panel, a red clothing bin and two lime-green dumpsters.
  k.onWall(north, -6.2, 1.35, 1.5, 1.6, 0, 0.05, 0xe9e8e2);
  k.onWall(north, -6.2, 1.35, 1.3, 1.4, 0.05, 0.01, 0xc3cfdb);
  const gn = k.ground(4.4, -5.2);
  k.span(3.8, 5.0, gn, gn + 1.8, -5.9, -4.7, C.binRed);
  if (!k.low) k.span(3.75, 5.05, gn + 1.8, gn + 1.95, -5.95, -4.65, 0x8a2420);
  for (const x of [1.7, -0.7]) { const g = k.ground(x, -5.6); k.span(x - 0.95, x + 0.95, g + 0.12, g + 1.25, -6.3, -4.9, C.lime); k.span(x - 1.0, x + 1.0, g + 1.25, g + 1.35, -6.35, -4.85, 0x4a4f52); }
  // Back additions (the baked wings). South: one storey under a shed roof. North: a taller wing under its own grey
  // gable, ridge north-south. Its roof runs on into the main slope, so the end is closed.
  // The south walls stop at the low edge of the shed roof (2.43 m); a wedge of wall closes each side under the slope.
  k.span(-11.2, -4.5, 0, 2.43, 4.4, 9.4, wall, sid);
  const wingEast = new Face('x+', -4.5);
  k.facet([back.point(4.4, 2.43), back.point(9.4, 2.43), back.point(4.4, 3.0)], wall, sid, back.uAxis());
  k.facet([wingEast.point(-9.4, 2.43), wingEast.point(-4.4, 2.43), wingEast.point(-4.4, 3.0)], wall, sid, wingEast.uAxis());
  k.facet([v(-11.4, 3.0, 4.4), v(-4.3, 3.0, 4.4), v(-4.3, 2.4, 9.7), v(-11.4, 2.4, 9.7)], roofC, 'shingle', v(1, 0, 0));
  k.span(-11.2, -6.5, 0, 3.3, -8.2, -4.4, wall, sid);
  k.roof({ a0: -8.2, a1: -3.1, c: -8.85, w: 2.35, eave: 3.3, rise: 1.5, over: 0.3, alongX: false, color: C.lightShingle, tex: 'shingle', fascia: C.white, rake: true });
  k.gable(new Face('z-', -8.2), 8.85, 2.35, 3.3, 1.5, wall, sid);
  if (!k.low) k.onWall(new Face('x+', -6.5), 6.3, 2.6, 0.16, 0.2, 0, 0.16, 0x2c2e30);
  k.grounded(-11.2, -4.5, 4.4, 9.4, 0, C.plinth);
  k.grounded(-11.2, -6.5, -8.2, -4.4, 0, C.plinth);

  // The community mailbox bank: ten grey cabinets with red top panels in one row on a concrete pad, doors to the
  // highway. No marks.
  ownParts(k,site.damage.get(VILLAGE_ITEMS.mailboxes),()=>{
    const [me, mn] = VILLAGE_ITEMS.mailboxes;
    k.point(me, mn, 350);
    const half = (MAILBOX_CABINETS / 2) * 0.88 + 0.21;   // the pad's half length along the row
    const g = Math.max(k.ground(-half + 0.25, 0), k.ground(half - 0.25, 0), k.ground(0, 0.5));
    k.grounded(-half, half, -0.6, 0.6, g + 0.12, 0x9a978e);
    for (let j = 0; j < MAILBOX_CABINETS; j++) {
      const x = (j - (MAILBOX_CABINETS - 1) / 2) * 0.88;
      k.box(0.8, 1.7, 0.5, x, g + 0.12 + 0.85, 0, C.cabinet);
      k.box(0.82, 0.28, 0.52, x, g + 0.12 + 1.56, 0, C.cabinetTop);
      k.box(0.84, 0.05, 0.55, x, g + 0.12 + 1.73, 0, 0x5b5b55);
      // The inset door faces need no hidden backs and sides.
      if (!k.low) for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) {
        panel(k, new Face('z+', 0.25), x + (col - 1) * 0.25, g + 0.74 + row * 0.215, 0.23, 0.2, 0x9e9c94, 0.02);
      }
    }
  });

}

// ---- the service garage -------------------------------------------------------------------------------------------
function garage(k: Kit, site: JudiqueVillageSite): void {
  k.at(VILLAGE_PLACES.garage, 0.15);
  const front = new Face('x+', 9.65);
  k.grounded(-9.65, 9.65, -6.7, 6.7, 0, C.plinth);
  k.span(-9.65, 9.65, 0, 4.25, -6.7, 6.7, 0xd8d9d4);
  k.span(-9.7, 9.7, 4.25, 4.38, -6.75, 6.75, C.slate);
  k.onWall(front, 0, 1.61, 13.4, 3.22, 0, 0.06, C.navy);
  k.span(-9.66, 9.66, 0, 4.25, -6.78, -6.7, 0xe3d184);
  // The dark shop front wraps around the south corner under the yellow siding.
  const south = new Face('z-', -6.78);
  panel(k, south, -7.16, 1.6, 5, 3.2, C.navy);
  panel(k, south, -7.16, 1.99, 4.5, 1.91, C.white, 0.05);
  for (const u of [-8.62, -7.16, -5.7]) panel(k, south, u, 1.99, 1.34, 1.76, 0x475868, 0.08);
  panel(k, south, 2.5, 0.51, 14.3, 1.02, 0xc1c3be);
  panel(k, south, -2.56, 1.21, 1.18, 2.42, C.white, 0.05);
  panel(k, south, -2.56, 1.19, 0.98, 2.32, 0x6a747b, 0.08);
  panel(k, south, -2.56, 1.74, 0.79, 0.9, C.glass, 0.1);
  // Metal panels and the side window seen on the southbound approach.
  const north = new Face('z+', 6.7);
  panel(k, north, 5.21, 1.65, 8.88, 3.3, 0x939da5);
  panel(k, north, 6.58, 1.73, 1.9, 1.55, C.white, 0.05);
  panel(k, north, 6.58, 1.73, 1.72, 1.4, 0x475868, 0.075);
  if (!k.low) for (const u of [1.05, 3.2, 5.35, 7.81, 9.53]) panel(k, north, u, 1.65, 0.09, 3.3, C.white, 0.05);
  // Dark sloping fascia over the two glass bays. The white grids sit above the red kick panels.
  k.box(0.14, 1.12, 14.2, 9.97, 4.54, 0, 0x302f35, { rz: 0.48 });
  k.span(9.48, 9.78, 4.31, 5.04, -6.7, 6.7, C.slate);
  for (const z of [-6.7, 6.7]) k.facet([v(9.72, 5.04, z), v(10.22, 4.04, z), v(9.64, 4.04, z)], C.slate);
  for (const u of [-4.35, -0.32]) {
    panel(k, front, u, 1.91, 3.56, 3.82, C.garageDoor, 0.08);
    panel(k, front, u, 0.34, 3.32, 0.5, C.signRed, 0.1);
    panel(k, front, u, 2.17, 3.32, 2.99, 0x2f3943, 0.1);
    for (const du of [-0.56, 0.56]) panel(k, front, u + du, 1.89, 0.055, 3.65, C.white, 0.12);
    for (let j = 1; j < 5; j++) panel(k, front, u, 0.67 + j * 0.6, 3.34, 0.055, C.white, 0.12);
  }
  panel(k, front, 2.72, 1.3, 1.28, 2.58, C.white, 0.08);
  panel(k, front, 2.72, 1.27, 1.05, 2.42, 0xa4513d, 0.1);
  panel(k, front, 2.72, 1.77, 0.77, 1.04, C.glass, 0.12);
  for (const u of [4.48, 5.86]) {
    panel(k, front, u, 1.99, 1.37, 1.91, C.white, 0.08);
    panel(k, front, u, 1.99, 1.22, 1.76, 0x445565, 0.1);
  }
  if (!k.low) {
    for (const z of [7.2, 8.1, 9]) {
      const y = k.ground(9.1, z);
      const count = z === 8.1 ? 4 : 2;
      for (let i = 0; i < count; i++) {
        k.add(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 7, 1, true), C.iron, null, k.matrix(9.1, y + 0.12 + i * 0.26, z));
      }
      k.add(new THREE.RingGeometry(0.2, 0.42, 7, 1, Math.PI / 2).rotateX(-Math.PI / 2), C.iron, null, k.matrix(9.1, y + count * 0.26 - 0.02, z));
    }
  }
  // The paired forecourt lights support a separate striped header, south of the bay doors.
  k.withSnow('none', () => {
    ownParts(k,site.damage.get(VILLAGE_ITEMS.garageLamps),()=>{
      const [a, b] = VILLAGE_ITEMS.garageLamps;
      k.point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
      const y = 3.55;
      for (const x of [(a[1] - b[1]) / 2, (b[1] - a[1]) / 2]) {
        k.grounded(x - 0.065, x + 0.065, -0.065, 0.065, y + 1.65, C.slate);
        for (const z of [-0.37, 0.37]) k.box(0.4, 0.19, 0.68, x, y + 1.65, z, C.lamp);
      }
      // Two fuel pumps and their raised island between the light standards.
      k.grounded(-2.95, 2.95, -0.58, 0.58, 0.15, C.concrete);
      for (const x of [-1.3, 1.3]) {
        k.box(0.98, 0.86, 0.63, x, 0.58, 0, C.signBlue);
        k.box(1.06, 1.12, 0.69, x, 1.57, 0, C.white);
        k.box(0.9, 0.42, 0.72, x, 1.65, 0, C.glass);
        if (!k.low) for (const side of [-1, 1]) k.box(0.09, 1.34, 0.12, x + side * 0.56, 1.17, 0, C.iron);
      }
      k.box(5.7, 0.88, 0.28, 0, y, 0, C.white);
      k.box(3.08, 0.61, 0.3, 0, y, 0, C.signBlue);
      for (const x of [-2.22, 2.22]) for (const dy of [-0.13, 0.13]) k.box(0.92, 0.17, 0.31, x, y + dy, 0, dy < 0 ? C.signRed : C.signBlue);
    });
  });
  // The dark freestanding sign north of the lot is separate from the striped pump sign.
  k.withSnow('none', () => {
    ownParts(k,site.damage.get(VILLAGE_ITEMS.garageSign),()=>{
      const [se, sn] = VILLAGE_ITEMS.garageSign;
      k.point(se, sn, 64);
      const g = k.ground(0, 0);
      k.cylinder(0.13, 0.13, 4.4, 0, g, 0, 0x634338, 8);
      k.box(2.05, 1.74, 0.19, 0, g + 3.65, 0, C.slate);
      k.box(1.91, 1.6, 0.21, 0, g + 3.65, 0, C.navy);
      if (!k.low) k.box(2.35, 0.1, 0.34, 0, g + 2.69, 0, 0x894339);
    });
    ownParts(k,site.damage.get(VILLAGE_ITEMS.propaneTanks),()=>{
      const [te, tn] = VILLAGE_ITEMS.propaneTanks;
      k.point(te, tn, 0);
      for (const x of [-1.4, 1.4]) {
        const tg = k.ground(x, 0);
        k.cylinder(0.6, 0.6, 2.8, x, tg + 0.75 - 1.4, 0, C.tank, 14, { rx: Math.PI / 2 });
        for (const z of [-0.9, 0.9]) k.box(0.9, 0.5, 0.2, x, tg + 0.25, z, 0x8b8f92);
      }
    });
  });
}

// Across the highway a low hedge ends at a taller clump of spruce. Leave both driveways open.
function kelticCorner(k: Kit, site: JudiqueVillageSite, bare: boolean): void {
  k.withSnow('none', () => {
    for (const [i, [e, n]] of VILLAGE_ITEMS.spruces.entries()) {
      if (artTags.treeless) break;
      k.point(e, n, 0);
      ownParts(k,site.damage.get(VILLAGE_ITEMS.spruces[i]),()=>{
        const h = [11.6, 13.8, 10.4, 9.4, 7.6, 6.8][i];
        k.cylinder(0.2, 0.11, h * 0.34, 0, -0.18, 0, C.timber, 7, {}, true);
        for (const f of k.low ? [0] : [0, 0.22, 0.43]) {
          const height = h * (k.low ? 0.87 : 0.44);
          const crown = new THREE.ConeGeometry(h * (0.27 - f * 0.28), height, 7);
          k.add(crown, f ? 0x315441 : C.evergreen, null, k.matrix(0, h * (0.13 + f) + height / 2, 0, { ry: i + f }));
        }
      });
    }
    ownParts(k,site.damage.get(VILLAGE_ITEMS.hedge),()=>{
      const [a, b] = VILLAGE_ITEMS.hedge;
      const step = Math.hypot(b[0] - a[0], b[1] - a[1]) / 10;
      k.point(a[0], a[1], Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI);
      for (let i = 0; i < 11; i++) {
        const x = i * step, z = Math.sin(2 * i) * 0.65, r = 1.95 + 0.34 * Math.cos(i * 3);
        const bush = new THREE.IcosahedronGeometry(r, 0);
        bush.scale(1.37, bare ? 0.64 : 0.82, 1);
        const color = bare ? (i % 3 ? 0x795643 : 0x64433b) : (i % 3 ? 0x52633c : 0x405939);
        k.add(bush, color, null, k.matrix(x, k.ground(x, z) + r * (bare ? 0.38 : 0.52), z));
        shrub(k, x - 0.8, z + 1.2, r * 0.82, bare ? 0x8e6a55 : (i % 2 ? 0x64783e : 0x596b3d));
      }
    });
  });
}

// ---- small items --------------------------------------------------------------------------------------------------
function smallItems(k: Kit, site: JudiqueVillageSite, bare: boolean): void {
  // Low planting beds leave the view across the garden open.
  k.point(617142, 5081540, 82);
  if (!bare) for (const z of [-10, -7, 8, 11]) {
    const corner = (x: number, dz: number) => v(x, k.ground(x, z + dz) + 0.12, z + dz);
    for (let x = -6; x < 10; x++) {
      k.facet([corner(x, -0.85), corner(x, 0.85), corner(x + 1, 0.85), corner(x + 1, -0.85)], C.soil);
      if (x % 4 === 0) shrub(k, x, z, 1, x % 8 === 0 ? 0x52692e : 0x768342);
    }
  }
  // The open octagonal gazebo on the east lawn: natural wood posts, a red-brown roof, a flagpole beside it.
  ownParts(k,site.damage.get(VILLAGE_ITEMS.gazebo),()=>{
    const [ge, gn] = VILLAGE_ITEMS.gazebo;
    k.point(ge, gn, 0);
    const g = Math.max(k.ground(-2, 0), k.ground(2, 0), k.ground(0, 2), k.ground(0, -2)) + 0.25;
    const deck = new THREE.CylinderGeometry(2.4, 2.4, 1, 8);
    k.add(deck, 0x8c6c48, null, k.matrix(0, g - 0.5, 0, { ry: Math.PI / 8 }));
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.5) * Math.PI / 4, x = Math.cos(t) * 2.2, z = Math.sin(t) * 2.2;
      k.box(0.16, 2.5, 0.16, x, g + 1.25, z, C.wood);
      if (!k.low && i !== 6) {
        const t2 = (i + 1.5) * Math.PI / 4;
        rail(k, v(x, g + 0.9, z), v(Math.cos(t2) * 2.2, g + 0.9, Math.sin(t2) * 2.2), C.wood, 0);
      }
    }
    k.add(new THREE.ConeGeometry(3.0, 1.7, 8, 1, true), C.gazeboRoof, null, k.matrix(0, g + 2.5 + 0.85, 0, { ry: Math.PI / 8 }));
    k.box(0.12, 0.6, 0.12, 0, g + 4.4, 0, C.gazeboRoof);
    k.point(ge + 3.8, gn + 1.5, 0);
    flagpole(k, 0, 0, 7.0, ['canada']);
  });
  // The blue welcome sign on two posts (blank), seen from both ways.
  k.withSnow('none', () => {
    ownParts(k,site.damage.get(VILLAGE_ITEMS.welcomeSign),()=>{
      const [we, wn] = VILLAGE_ITEMS.welcomeSign;
      k.point(we, wn, 80);
      const wg = Math.min(k.ground(-1.2, 0), k.ground(1.2, 0));
      for (const x of [-1.15, 1.15]) k.box(0.12, 2.3, 0.12, x, wg + 1.15, 0, 0x8b8f92);
      k.box(2.7, 1.35, 0.06, 0, wg + 1.55, 0, C.white);
      k.box(2.5, 1.15, 0.08, 0, wg + 1.55, 0, C.welcome);
    });
  });
}

// Flush trim needs only a single face.
function panel(k: Kit, face: Face, u: number, y: number, w: number, h: number, color: number, depth = 0.025): void {
  k.add(new THREE.PlaneGeometry(w, h), color, null, face.at(u, y, depth));
}

// A drive follows the ground, widening from the building towards the shoulder.
function apron(k: Kit, name: keyof typeof APRONS, color: number): void {
  const [x0, x1, w0, w1, centre] = APRONS[name];
  const step = k.low ? 3 : 1.5;
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil(2 * Math.max(w0, w1) / step);
  const point = (i: number, j: number) => {
    const x = x0 + (x1 - x0) * i / nx, z = centre + (2 * j / nz - 1) * (w0 + (w1 - w0) * i / nx);
    return v(x, k.ground(x, z) + 0.055, z);
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    k.facet([point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j)], color);
  }
}

function gableBuilding(k: Kit, p: VillagePlace, eave: number, rise: number, wall: number, roof: number): Face {
  const [back, front, , w] = p.rects[0];
  k.at(p, 0.16);
  k.grounded(back, front, -w, w, 0, C.plinth);
  k.span(back, front, 0, eave, -w, w, wall);
  k.roof({ a0: back, a1: front, w, eave, rise, over: 0.28, alongX: true, color: roof, tex: null, fascia: C.white, rake: true });
  const face = new Face('x+', front);
  for (const end of [face, new Face('x-', back)]) k.gable(end, 0, w, eave, rise, wall);
  return face;
}

function cottage(k: Kit): void {
  const front = gableBuilding(k, VILLAGE_PLACES.cottage, 2.7, 1.08, 0x38435a, C.slate);
  // Two banks of tall white-framed lights, each with a shallow transom.
  panel(k, front, 0, 2.58, 9.76, 0.22, C.white);
  for (const u of [-0.38, 2.95]) {
    panel(k, front, u, 1.24, 3.15, 2.46, C.white);
    panel(k, front, u, 2.1, 2.84, 0.47, 0x8194a2, 0.05);
    for (const du of [-0.97, 0, 0.97]) panel(k, front, u + du, 0.99, 0.82, 1.5, 0x506171, 0.05);
  }
  for (const z of [-4.8, 4.8]) k.box(0.16, 2.7, 0.16, 6.5, 1.35, z, C.white);
  const south = new Face('z+', 4.88);
  for (const u of [3.6, 4.9]) sashWindow(k, south, u, 0.26, 1, 1.95, 1, 2);
  k.onWall(south, 1.6, 1.1, 1.05, 2.2, 0, 0.05, C.wood);
  if (!k.low) heatPump(k, south, -2.2);
  apron(k, 'cottage', 0x777573);
}

function lodge(k: Kit): void {
  const front = gableBuilding(k, VILLAGE_PLACES.lodge, 2.53, 1, 0xe6e7e2, 0x787c82);
  k.grounded(7.38, 8.8, -1.55, 1.55, 2.42, C.white);
  k.roof({ a0: 7.38, a1: 8.8, w: 1.55, eave: 2.42, rise: 0.36, over: 0.16, alongX: true,
    color: C.roofGrey, tex: null, fascia: C.white, rake: true });
  const entry = new Face('x+', 8.8);
  k.gable(entry, 0, 1.55, 2.42, 0.36, C.white);
  panel(k, entry, 0, 1.18, 3.05, 2.36, C.iron);
  for (let i = -3; i <= 3; i++) panel(k, entry, i * 0.42, 1.12, 0.18, 2.17, 0x735958, 0.06);
  panel(k, front, -3.1, 1.49, 1.15, 1.32, C.slate);
  sashWindow(k, front, 3, 0.92, 0.85, 1.05, 1, 2);
  for (const u of [2.36, 3.64]) panel(k, front, u, 1.45, 0.26, 1.16, C.slate);
  for (const u of [-4.3, 0.3, 4.9]) sashWindow(k, new Face('z-', -4.87), u, 1.05, 0.86, 0.92);
  k.withSnow('none', () => {
    k.cylinder(0.035, 0.035, 1.7, 8.6, 2.75, 0, C.white, 6);
    addFlag(k, 'canada', 8.6, 3.7, 0, 0.64);
  });
  apron(k, 'lodge', 0xafa595);
  for (const x of LODGE_POSTS) {
    k.box(0.18, 0.86, 0.18, x, k.ground(x, 7.4) + 0.35, 7.4, C.slate);
  }
}

function shop(k: Kit): void {
  const front = gableBuilding(k, VILLAGE_PLACES.shop, 4.65, 3.6, 0x9d3933, C.slate);
  for (const u of [-3.9, 3.9]) panel(k, front, u, 2.32, 0.19, 4.64, C.white);
  panel(k, front, 0, 3.27, 8, 0.21, C.white);
  for (const side of [-1, 1]) {
    sashWindow(k, front, side * 2.37, 1, 1.43, 1.64, 3, 3);
    sashWindow(k, front, side * 1.74, 4.05, 0.91, 1.61, 2, 3);
    sashWindow(k, new Face(side > 0 ? 'z+' : 'z-', side * 4), 0, 1, 1.35, 1.65, 3, 3);
  }
  panel(k, front, 0, 6.6, 0.83, 0.74, C.white);
  panel(k, front, 0, 1.51, 2.12, 3, C.white);
  panel(k, front, 0, 1.46, 1.3, 2.64, 0xc4a25e, 0.05);
  panel(k, front, 0, 1.88, 0.82, 0.76, C.glass, 0.08);
  apron(k, 'shop', 0xb1aaa0);
}

function workshop(k: Kit, site: JudiqueVillageSite): void {
  k.at(VILLAGE_PLACES.workshop, 0.1);
  const metal = 0xb8bdc2, [, end, , w] = VILLAGE_PLACES.workshop.rects[0];
  k.grounded(-end, end, -w, w, 1.1, metal);
  // A continuous barrel vault, with end caps that follow the same arc.
  const count = k.low ? 8 : 16;
  const arc = (x: number, i: number) => v(x, 1.1 + 4.63 * Math.sin(Math.PI * i / count), w * Math.cos(Math.PI * i / count));
  for (let i = 0; i < count; i++) {
    k.facet([arc(-end, i), arc(end, i), arc(end, i + 1), arc(-end, i + 1)], metal);
    for (const x of [-end, end]) k.facet([v(x, 1.1, 0), arc(x, i), arc(x, i + 1)], metal);
  }
  const front = new Face('x+', end);
  panel(k, front, 0, 2.19, 4.89, 4.38, C.slate);
  panel(k, front, 0, 2.09, 4.54, 4.18, C.white, 0.05);
  for (const u of [-1.55, -0.52, 0.52, 1.55]) for (const y of [1.65, 2.33]) panel(k, front, u, y, 0.72, 0.31, C.glass, 0.08);
  panel(k, front, -4.66, 1.1, 1.14, 2.2, C.slate);
  if (!k.low) {
    heatPump(k, front, 5.1);
    for (let u = -6; u <= 6; u += 0.34) {
      const top = 1.1 + 4.52 * Math.sqrt(1 - (u / w) ** 2);
      panel(k, front, u, top / 2, 0.045, top, 0x92989d, 0.012);
    }
  }
  apron(k, 'workshop', 0xb6b2a9);
  ownParts(k,site.damage.get(VILLAGE_ITEMS.workshopSign),()=>{
    k.point(...VILLAGE_ITEMS.workshopSign, 14);
    k.grounded(-0.08, 0.08, -0.08, 0.08, 3.2, C.iron);
    k.box(1.25, 1.61, 0.09, 0, 2.56, 0, 0x733e35);
  });

}

// ---- merge and run ------------------------------------------------------------------------------------------------
const BUILDERS: Record<PlaceName, (k: Kit, site: JudiqueVillageSite, bare: boolean) => void> = {
  church: (k, site, bare) => { church(k); churchGrounds(k, site, bare); },
  music: musicCentre,
  hall: communityCentre,
  mansard: (k, site, bare) => { mansardHouse(k); smallItems(k, site, bare); },
  store: store,
  garage: (k, site, bare) => { garage(k,site); kelticCorner(k,site,bare); },
  cottage, lodge, shop, workshop, fireHall, metalHall, fieldHouse,
};

let shared: { tex: Record<Exclude<Tex, null>, THREE.Texture>; mats: Map<Tex, THREE.MeshLambertMaterial> } | null = null;
function materials() {
  if (shared) return shared;
  const tex = textures(), mats = new Map<Tex, THREE.MeshLambertMaterial>();
  for (const key of [null, 'stone', 'siding', 'shingle', 'seam', 'storeSign'] as Tex[]) {
    mats.set(key, new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: key === 'storeSign' ? THREE.FrontSide : THREE.DoubleSide,
      map: key ? tex[key] : null,
      ...(key === 'storeSign' ? { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } : {}),
    }));
  }
  return shared = { tex, mats };
}

type Part = PlaceName | YardName;
const isYard = (name: Part): name is YardName => name in YARDS;

/** Build one place into a group: one mesh per surface pattern. */
export function buildPlace(
  name: Part, site: JudiqueVillageSite, groundAt: (x: number, z: number) => number, low: boolean,
  winter = false, mats: Map<Tex, THREE.MeshLambertMaterial> = materials().mats, bare = winter,
): THREE.Group {
  if (isYard(name)) {
    const kit = new SiteKit<never>(low, site.village, groundAt, winter, true);
    buildYards(kit, name, bare, site.damage);
    return mergeKit(kit, `judique-${name}`, () => mats.get(null)!);
  }
  const kit: Kit = new SiteKit(low, site.village, groundAt, winter, DRAW_ONLY.has(name));
  ownParts(kit,site.damage.get(VILLAGE_PLACES[name]),()=>BUILDERS[name](kit, site, bare));
  return mergeKit(kit, `judique-${name}`, tex => mats.get(tex)!);
}

/** Each place builds once, when the camera comes within reach and the finest land under it is in memory. */
export class JudiqueVillage implements HandBuiltPlace {
  readonly group = new THREE.Group();
  triangles = 0;
  private pending: { name: Part; x: number; z: number; probes: { x: number; z: number }[] }[];
  private nextProbe = 0;
  private readonly mats: Map<Tex, THREE.MeshLambertMaterial>;
  private readonly winter: boolean;
  constructor(readonly site: JudiqueVillageSite, private terrain: Terrain, private low: boolean, private readonly bare: boolean) {
    this.group.name = 'judique-village';
    const cover = terrain.uniforms?.winterCover;
    this.winter = !!cover;
    this.mats = winterMaterials(materials().mats, cover, {
      skip: new Set<Tex>(['storeSign']),
      metal: new Set<Tex>(['seam']),
    });
    this.pending = (Object.keys(VILLAGE_PLACES) as PlaceName[]).map(name => {
      const p = VILLAGE_PLACES[name] as VillagePlace, c = site.world(p.e, p.n);
      return { name, x: c.x, z: c.z, probes: placePoints(name).map(([e, n]) => site.world(e, n)) };
    });
    for (const name of yardNames) {
      const c = site.world(...yardAnchor(name));
      this.pending.push({ name, ...c, probes: yardPoints(name).map(([e, n]) => site.world(e, n)) });
    }
    // The materials and their patterns exist from the start, and one empty mesh each is in every picture, so three.js
    // builds their shaders (and uploads the patterns) with the scene, not mid-drive at the first place (as cemeteries.ts).
    // Retire the empty draws when a group finishes. The other groups can be a kilometre away.
    for (const [tex, material] of this.mats) {
      const g = new THREE.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ...(tex ? [['uv', 2]] : [])] as [string, number][]) g.setAttribute(name, new THREE.Float32BufferAttribute([], size));
      if (cover && tex !== 'storeSign') g.setAttribute('snowHeight', new THREE.Float32BufferAttribute([], 1));
      const keeper = new THREE.Mesh(g, material);
      keeper.name = `judique-keeper-${tex ?? 'paint'}`; keeper.frustumCulled = false; keeper.castShadow = keeper.receiveShadow = true;
      this.group.add(keeper); this.keepers.push(keeper);
    }
  }
  // Use each wing's actual world height once it is visible. Keep the same metre of room as drone.ts.
  private roofs: { x: number; z: number; sin: number; cos: number; rect: number[]; top: number }[] = [];
  private measureRoofs(name: Part, group: THREE.Group): void {
    const buildings = isYard(name) ? YARDS[name].buildings.map(id => HOUSES[id]) :
      name === 'workshop' ? [VILLAGE_PLACES.workshop] : [];
    for (const p of buildings) {
      const {x, z} = this.site.world(p.e, p.n);
      const sin = Math.sin(p.az * Math.PI / 180), cos = Math.cos(p.az * Math.PI / 180);
      for (const rect of p.rects) {
        let top = -Infinity;
        for (const mesh of group.children) {
          if (!(mesh instanceof THREE.Mesh)) continue;
          const pos = intactPosition(mesh.geometry);
          for (let i = 0; i < pos.count; i++) {
            if (pos.getY(i) <= top) continue;
            const dx = pos.getX(i) - x, dn = z - pos.getZ(i), u = dx * sin + dn * cos, w = dx * cos - dn * sin;
            if (u >= rect[0] - 0.55 && u <= rect[1] + 0.55 && w >= rect[2] - 0.55 && w <= rect[3] + 0.55) top = pos.getY(i);
          }
        }
        if (Number.isFinite(top)) this.roofs.push({ x, z, sin, cos, rect, top });
      }
    }
  }
  roofAt(x: number, z: number): number {
    let top = -Infinity;
    for (const r of this.roofs) {
      if (r.top <= top) continue;
      const dx = x - r.x, dn = r.z - z, u = dx * r.sin + dn * r.cos, w = dx * r.cos - dn * r.sin;
      if (u >= r.rect[0] - 1 && u <= r.rect[1] + 1 && w >= r.rect[2] - 1 && w <= r.rect[3] + 1) top = r.top;
    }
    return top;
  }
  private keepers: THREE.Mesh[] = [];
  // The playing field and the north approach can both be out of reach from the village centre.
  get done(): boolean { return !this.pending.some(item => !isYard(item.name) && !northApproach(item.name) && item.name !== 'fieldHouse'); }
  get fieldDone(): boolean { return !this.pending.some(item => item.name === 'fieldHouse'); }
  get northDone(): boolean { return !this.pending.some(item => !isYard(item.name) && northApproach(item.name)); }
  // Give a picture another frame while nearby meshes are going in, without waiting for distant terrain.
  waiting = false;
  update(view: { x: number; z: number }, now: number): void {
    this.waiting = false;
    if (!this.pending.length || now < this.nextProbe) return;
    const reach = this.low ? 320 : 450;
    for (const item of [...this.pending]) {
      if (Math.hypot(view.x - item.x, view.z - item.z) > reach) continue;
      if (item.probes.some(p => (this.terrain.surfaceAt(p.x, p.z)?.level ?? 0) < 8)) continue;
      const fallback = this.terrain.constructionHeightAt(item.x, item.z);
      if (fallback === null) continue;
      const group = buildPlace(item.name, this.site, (x, z) => this.terrain.constructionHeightAt(x, z) ?? fallback, this.low, this.winter, this.mats, this.bare);
      group.traverse(o => { if (o instanceof THREE.Mesh) this.triangles += o.geometry.attributes.position.count / 3; });
      this.measureRoofs(item.name, group);
      this.group.add(group);
      this.pending.splice(this.pending.indexOf(item), 1);
      if (isYard(item.name) || this.done || this.northDone || this.fieldDone) for (const keeper of this.keepers.splice(0)) { this.group.remove(keeper); keeper.geometry.dispose(); }
      this.waiting = true;
      this.nextProbe = 0;
      return;   // one place per update, so no frame builds two
    }
    this.nextProbe = now + 400;
  }
  resolveSolids(car: Pushable): void {
    if (Math.hypot(car.x - this.site.centre.x, car.z - this.site.centre.z) < this.site.reach ||
        Math.hypot(car.x - this.site.north.x, car.z - this.site.north.z) < 140 ||
        Math.hypot(car.x - this.site.hillsdale.x, car.z - this.site.hillsdale.z) < 100 ||
        this.site.outerBounds.some(([x, z, u, v]) => car.x >= x && car.x <= u && car.z >= z && car.z <= v)) {
      pushOut(car, this.site.solids);
    }
  }
}
