import { ownParts } from './areas/destructible';
import type { JudiqueVillageSite } from './judique-village-site';
import { addFlag } from './flags';
import { Face, type Kit } from './site-kit';
import { VILLAGE_ITEMS, VILLAGE_PLACES } from './judique-village-site';

const white = 0xf1f0ea, glass = 0x263443, skirt = 0x545b60, grey = 0xa6abae, roof = 0x606675;
function pairedDoors<T extends string>(k: Kit<T>, face: Face, u: number): void {
  k.onWall(face, u, 1.16, 2.22, 2.32, 0, 0.045, white);
  for (const offset of [-0.51, 0.51]) {
    k.onWall(face, u + offset, 1.46, 0.85, 1.13, 0.05, 0.02, glass);
    if (!k.low) k.onWall(face, u + offset, 0.52, 0.88, 0.7, 0.05, 0.02, 0xcbced0);
  }
}

/** Four tall doors face River Denys Road. The lower wing steps forward twice at its entrance. */
export function fireHall<T extends string>(k: Kit<T>, site: JudiqueVillageSite): void {
  k.at(VILLAGE_PLACES.fireHall, 0.17);
  k.grounded(-4, 16, -9.7, 10.66, 0, skirt);
  k.span(-4, 16, 0, 5.35, -9.7, 10.66, grey);
  k.roof({ a0: -4, a1: 16, c: 0.48, w: 10.18, eave: 5.35, rise: 3.7, over: 0.42, alongX: true, color: roof, tex: null, fascia: white, rake: true });
  k.gable(new Face('x+', 16), -0.48, 10.18, 5.35, 3.7, grey);
  k.gable(new Face('x-', -4), 0.48, 10.18, 5.35, 3.7, grey);
  const bays = new Face('z-', -9.7);
  for (const u of [-13.2, -8.4, -3.6, 1.2]) {
    k.onWall(bays, u, 2.12, 4.44, 4.24, 0, 0.04, skirt);
    k.onWall(bays, u, 2.04, 4.14, 4.08, 0.04, 0.03, 0xe1e3e5);
    for (const offset of [-1.42, -0.47, 0.47, 1.42]) k.onWall(bays, u + offset, 1.81, 0.78, 0.38, 0.07, 0.02, glass);
    if (!k.low) for (const y of [0.65, 1.3, 2.2, 2.85, 3.5]) k.onWall(bays, u, y, 4.1, 0.065, 0.07, 0.02, 0xc5c8ca);
  }
  k.onWall(bays, -6, 4.79, 12.5, 0.47, 0, 0.08, 0xdadbd5);

  k.grounded(-16, -4, -8.9, 10.66, 0, skirt);
  k.span(-16, -4, 0, 4.14, -8.9, 10.66, grey);
  k.roof({ a0: -16, a1: -4, c: 0.88, w: 9.78, eave: 4.14, rise: 2.94, over: 0.36, endOver: 0.15, alongX: true, color: roof, tex: null, fascia: white, rake: true });
  k.gable(new Face('x-', -16), 0.88, 9.78, 4.14, 2.94, grey);
  const side = new Face('x-', -16);
  pairedDoors(k, side, -3);
  k.box(1.6, 0.14, 2.8, -16.75, 2.66, -3, roof, { rz: 0.13 });
  for (const z of [-4.26, -1.74]) k.grounded(-17.36, -17.24, z - 0.06, z + 0.06, 2.6, white);
  k.grounded(-14, -5.4, -12.4, -8.9, 1.12, skirt);
  k.span(-14, -5.4, 1.12, 3.55, -12.4, -8.9, grey);
  k.roof({ a0: -12.4, a1: -7.15, c: -9.7, w: 4.3, eave: 3.55, rise: 1.28, over: 0.34, alongX: false, color: roof, tex: null, fascia: white, rake: true });
  const face = new Face('z-', -12.4);
  k.gable(face, 9.7, 4.3, 3.55, 1.28, grey);
  k.cylinder(0.38, 0.38, 0.08, -9.7, 3.86, -12.44, skirt, 12, { rx: Math.PI / 2 });
  if (!k.low) k.cylinder(0.28, 0.28, 0.1, -9.7, 3.85, -12.46, 0xbec3c3, 12, { rx: Math.PI / 2 });
  for (const u of [6.72, 12.68]) {
    k.onWall(face, u, 1.86, 1.05, 1.38, 0, 0.06, white);
    k.onWall(face, u, 1.86, 0.85, 1.18, 0.06, 0.03, glass);
    k.onWall(face, u, 1.86, 0.08, 1.2, 0.09, 0.02, white);
  }
  for (const x of [-11.53, -7.87]) k.grounded(x - 0.09, x + 0.09, -13.48, -13.28, 2.53, white);
  k.grounded(-11.4, -8, -13.4, -12.4, 2.52, grey);
  const entry = new Face('z-', -13.4);
  k.gable(entry, 9.7, 1.7, 2.52, 0.65, grey);
  k.roof({ a0: -13.4, a1: -12.4, c: -9.7, w: 1.7, eave: 2.52, rise: 0.65, over: 0.24, alongX: false, color: roof, tex: null, fascia: white, rake: true });
  pairedDoors(k, entry, 9.7);
  k.withSnow('none', () => {
    ownParts(k,site.damage.get(VILLAGE_ITEMS.hallFlag),()=>{
      k.point(...VILLAGE_ITEMS.hallFlag, 0);
      k.cylinder(0.064, 0.04, 6.7, 0, 0, 0, white, 7);
      addFlag(k, 'canada', 0, 5.58, 0.02, 0.97);
    });
    ownParts(k,site.damage.get(VILLAGE_ITEMS.hallBarrier),()=>{
      const [a, b] = VILLAGE_ITEMS.hallBarrier;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      k.point(a[0], a[1], Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI);
      for (const x of [0, length / 2, length]) k.grounded(x - 0.09, x + 0.09, -0.1, 0.1, k.ground(x, 0) + 0.77, 0x6f5946);
      const slope = k.ground(length, 0);
      k.box(length, 0.25, 0.14, length / 2, 0.58 + slope / 2, 0, 0x7d8285, { rz: Math.atan2(slope, length) });
    });
  });
}

/** The long silver building has a flat high roof, a shallow lower lobby and a side loading door. */
export function metalHall<T extends string>(k: Kit<T>, site: JudiqueVillageSite): void {
  k.at(VILLAGE_PLACES.metalHall, 0.18);
  k.grounded(-18.6, 12.3, -8.6, 8.6, 6.85, 0xbfc4c8);
  k.span(-18.7, 12.4, 6.85, 7.04, -8.7, 8.7, 0x747b80);
  k.grounded(12.3, 18.6, -9, 9, 3.65, 0xa7afb4);
  k.span(12.3, 18.85, 3.65, 3.86, -9.2, 9.2, 0x656c72);
  const front = new Face('x+', 18.6);
  k.onWall(front, 0, 1.7, 5.4, 3.4, 0, 0.05, 0x47515b);
  k.box(0.62, 0.16, 5.76, 18.88, 3.39, 0, white);
  k.onWall(front, 0, 1.2, 1.25, 2.4, 0.05, 0.03, white);
  for (const u of [-1.65, 0, 1.65]) {
    k.onWall(front, u, 1.75, 1.04, 1.27, 0.08, 0.02, white);
    k.onWall(front, u, 1.75, 0.86, 1.09, 0.1, 0.02, glass);
  }
  const loading = new Face('z+', 8.6);
  k.onWall(loading, 6.2, 2.1, 4.52, 4.2, 0, 0.04, skirt);
  k.onWall(loading, 6.2, 2.05, 4.28, 4.1, 0.04, 0.025, white);
  for (const u of [4.9, 6.2, 7.5]) k.onWall(loading, u, 2.85, 0.72, 0.31, 0.07, 0.02, glass);
  if (!k.low) {
    for (let x = -18; x < 12; x += 0.64) if (x < 3.9 || x > 8.5) k.onWall(loading, x, 3.42, 0.095, 6.84, 0, 0.03, 0xaeb5ba);
    const end = new Face('x+', 12.3);
    for (let y = 4.24; y < 6.85; y += 0.31) k.onWall(end, 0, y, 17.2, 0.075, 0, 0.03, 0xa7b0b6);
    for (const s of [-1, 1]) for (let u = 3; u < 9; u += 0.53) k.onWall(front, s * u, 1.81, 0.09, 3.62, 0, 0.03, 0x9aa1a7);
  }
  ownParts(k,site.damage.get(VILLAGE_ITEMS.hallBin),()=>{
    k.point(...VILLAGE_ITEMS.hallBin, 81);
    k.grounded(-1.05, 1.05, -0.61, 0.61, 1.3, 0x606567);
    k.box(2.24, 0.16, 1.35, 0, 1.34, 0, 0x343937);
  });

}

/** Dark gabled building behind the field. The white goal frames follow two crossbars in the surface model. */
export function fieldHouse<T extends string>(k: Kit<T>, site: JudiqueVillageSite): void {
  const wall = 0x69615a, wood = 0xbe925f;
  k.at(VILLAGE_PLACES.fieldHouse, 0.15);
  k.grounded(-11.86, 11.86, -7.57, 7.57, 5.1, wall);
  k.roof({ a0: -11.86, a1: 11.86, w: 7.57, eave: 5.1, rise: 3.2, over: 0.38, alongX: true, color: roof, tex: null, fascia: grey });
  const west = new Face('x-', -11.86);
  k.gable(west, 0, 7.57, 5.1, 3.2, wall);
  k.gable(new Face('x+', 11.86), 0, 7.57, 5.1, 3.2, wall);
  if (!k.low) {
    const north = new Face('z-', -7.57);
    for (let u = -11.5; u < 11.7; u += 0.74) k.onWall(north, u, 2.55, 0.09, 5.1, 0, 0.03, 0x736a60);
  }
  k.onWall(west, -2.65, 3.86, 1.1, 2.22, 0, 0.07, 0x806b5c);
  // Landing, stair and two rails, visible in profile on the eastbound approach.
  k.box(1.82, 0.23, 1.8, -12.77, 2.67, -2.7, wood);
  const floor = k.ground(-12.77, -8.95), rise = 2.76 - floor;
  const length = Math.hypot(5.35, rise), rx = -Math.atan2(rise, 5.35);
  k.box(1.65, 0.27, length, -12.77, floor + rise / 2 - 0.08, -6.275, wood, { rx });
  for (const x of [-13.55, -12]) {
    k.grounded(x - 0.07, x + 0.07, -3.66, -3.52, 3.65, wood);
    k.box(0.12, 0.14, length, x, floor + rise / 2 + 0.89, -6.275, wood, { rx });
    k.grounded(x - 0.07, x + 0.07, -9.02, -8.88, floor + 0.89, wood);
    if (!k.low) {
      k.grounded(x - 0.07, x + 0.07, -1.94, -1.8, 3.65, wood);
      k.box(0.12, 0.14, 1.84, x, 3.65, -2.7, wood);
    }
  }
  if (!k.low) {
    for (let i = 0; i < 16; i++) k.box(1.47, 0.08, 0.34, -12.77, floor + rise * (i + 1) / 16, -8.95 + 5.35 * (i + 0.5) / 16, wood);
  }
  k.withSnow('none', () => {
    for (const [i, [e, n]] of VILLAGE_ITEMS.goals.entries()) {
      ownParts(k,site.damage.get(VILLAGE_ITEMS.goals[i]),()=>{
        k.point(e, n, i ? 262 : 82);
        const top = 2.44 + (k.ground(-3.66, 0) + k.ground(3.66, 0)) / 2;
        k.box(7.44, 0.12, 0.12, 0, top, 0, white);
        for (const x of [-3.66, 3.66]) {
          k.grounded(x - 0.06, x + 0.06, -0.06, 0.06, top, white);
          if (!k.low) k.box(0.075, 0.08, 0.92, x, top, -0.46, white);
        }
        if (!k.low) k.box(7.37, 0.08, 0.08, 0, top, -0.92, white);
      });
    }
  });
}
