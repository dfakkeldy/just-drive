// Metres from the middle of the rail deck. X is starboard, Y up and -Z forward.
// Six 45-foot cars need 82.3 m of track. The side walks widen the hull for the show.
export const TRACKS = [-4, 0, 4] as const;
export const DECK = { halfLength: 46, halfWidth: 8, freeboard: 2.15 };
export const BRIDGE = { fore: -21.2, aft: -14.8, halfWidth: 7.45, height: 6.4 };
export const HOUSE = { fore: -19.6, aft: -16.4, halfWidth: 3, door: 1.9 };
export const STAIRS = { x: -6, width: 2.1, foot: -5.4, head: BRIDGE.aft, count: 36 };
export const SHOW = {
  audience: { x: -6.65, z: 13, heading: Math.atan2(6.65, 1.83) },
  band: { x: 0, z: 11, width: 2.4, length: 7 },
  cars: [{ x: 4, z: 0 }, { x: 4, z: 20 }], carLength: 45 * 0.3048, thickness: 0.24,
} as const;

export const GANTRIES = [BRIDGE.fore + 0.55, BRIDGE.aft - 0.55, 25, 31];
export const FUNNEL = { x: 6.84, z: 0.5, width: 2.3, length: 3.6 };
export const VENTS = [FUNNEL.z - 2.95, FUNNEL.z + 2.95];
export const CAPSTANS = [-40, 40];
export const WALK_RADIUS = 0.32;
export const EYE = 1.62;

export function halfBeam(z: number): number {
  return DECK.halfWidth - Math.max(0, Math.abs(z) - 41) * 0.48;
}

// A staged crossing on the Point Tupper water, not a claim about the last sailing.
// EPSG:2961. The tangent sets the heading, clockwise from north, even when held still.
export function crossing(fraction: number) {
  const t = Math.max(0, Math.min(1, fraction));
  return {
    e: 627340 - 1545 * t, n: 5052360 - 675 * t + 215 * t * t,
    heading: Math.atan2(-1545, -675 + 430 * t),
  };
}

export interface Walker {
  x: number;
  z: number;
  level: 'deck' | 'stairs' | 'bridge';
}

export function floorHeight(p: Walker): number {
  if (p.level === 'deck') return 0;
  if (p.level === 'bridge') return BRIDGE.height;
  // Run the eye along the nosings instead of jumping at every riser.
  return BRIDGE.height * (STAIRS.foot - p.z) / (STAIRS.foot - STAIRS.head);
}

function solid(x: number, z: number, width: number, length: number) {
  return { x, z, dx: width / 2 + WALK_RADIUS, dz: length / 2 + WALK_RADIUS };
}
const lower = [
  solid(SHOW.band.x, SHOW.band.z, SHOW.band.width, SHOW.band.length),
  ...SHOW.cars.map(c => solid(c.x, c.z, SHOW.thickness, SHOW.carLength)),
  ...[-1, 1].flatMap(s => [
    solid(s * FUNNEL.x, FUNNEL.z, FUNNEL.width, FUNNEL.length),
    ...VENTS.map(z => solid(s * 7.05, z, 1.4, 1.4)),
    ...CAPSTANS.map(z => solid(s * 5.95, z, 1.25, 1.25)),
    ...GANTRIES.map(z => solid(s * 7, z, 1.25, 1.1)),
    solid(s * 5.35, -44, 0.75, 2), solid(s * 5.35, 43.6, 0.75, 1.2),
  ]),
];
const side = (HOUSE.halfWidth - HOUSE.door / 2) / 2;
const upper = [
  solid(0, HOUSE.fore, 2 * HOUSE.halfWidth, 0.16),
  ...[-1, 1].flatMap(s => [
    solid(s * HOUSE.halfWidth, (HOUSE.fore + HOUSE.aft) / 2, 0.16, HOUSE.aft - HOUSE.fore),
    solid(s * (HOUSE.halfWidth - side), HOUSE.aft, 2 * side, 0.16),
  ]),
  solid(0, HOUSE.fore + 0.48, 1.45, 1.04), // helm
];

function tryStep(p: Walker, x: number, z: number): void {
  let level = p.level;
  const across = Math.abs(x - STAIRS.x);
  const lane = across <= STAIRS.width / 2 - WALK_RADIUS;
  if (level === 'stairs') {
    if (!lane) return;
    if (z <= STAIRS.head) level = 'bridge';
    if (z >= STAIRS.foot) level = 'deck';
  } else if (level === 'bridge') {
    if (Math.abs(x) > BRIDGE.halfWidth - WALK_RADIUS || z < BRIDGE.fore + WALK_RADIUS) return;
    if (z > BRIDGE.aft - WALK_RADIUS && !lane) return;
    if (z > STAIRS.head) level = 'stairs';
  } else {
    if (Math.abs(z) > DECK.halfLength - WALK_RADIUS || Math.abs(x) > halfBeam(z) - 0.42) return;
    // The rail deck continues under the bridge. The only way up is through the foot of the stair.
    if (across < STAIRS.width / 2 + WALK_RADIUS && z < STAIRS.foot + WALK_RADIUS && z > STAIRS.head - WALK_RADIUS) {
      if (!lane || p.z < STAIRS.foot) return;
      if (z < STAIRS.foot) level = 'stairs';
    }
  }
  if (level !== 'stairs') {
    for (const b of level === 'deck' ? lower : upper) {
      if (Math.abs(x - b.x) < b.dx && Math.abs(z - b.z) < b.dz) return;
    }
  }
  p.x = x; p.z = z; p.level = level;
}

/** Slide along fittings. Substeps keep a long stride from crossing even a paper edge. */
export function walkDeck(p: Walker, dx: number, dz: number): void {
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.12);
  for (let i = 0; i < steps; i++) {
    if (dx) tryStep(p, p.x + dx / steps, p.z);
    if (dz) tryStep(p, p.x, p.z + dz / steps);
  }
}
