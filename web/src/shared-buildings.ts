import { AREA_MID_BOXES, buildingAnchorSeed, buildingFallbackHash, isSharedBuildingPosition, type Building, type BuildingStyle } from './buildings';

export { AREA_MID_BOXES, buildingAnchorSeed, buildingFallbackHash, isSharedBuildingPosition };

/** Minimal road record needed for road-facing house front resolution. */
export interface SharedRoad {
  readonly id: number;
  readonly pts: readonly (readonly [number, number])[];
}

/** Village centres (EPSG:2961 [east, north]) and half-extents (700 m x 550 m, matching pipeline/areas.py). */
export const AREA_VILLAGE_CENTRES: Readonly<Record<string, readonly [number, number]>> = Object.freeze({
  mabou: [624271, 5103301],
  porthood: [614206.015, 5096202.736],
  judique: [617134.985, 5081420.851],
  glencoe: [626050, 5090248],
  cansocauseway: [623862.811, 5056466.743],
  pointtupper: [628151.016, 5052750.5],
  westbay: [642342, 5063327],
});

const VILLAGE_HALF_X = 700;
const VILLAGE_HALF_Y = 550;
const VILLAGE_LIST = Object.values(AREA_VILLAGE_CENTRES);

/** Filmed areas (excluding West Bay's borrowed rural pool) used to choose one canonical observed palette per UTM spot. */
const FILMED_CENTRES: readonly (readonly [string, number, number])[] = Object.freeze([
  ['mabou', 624271, 5103301],
  ['porthood', 614206.015, 5096202.736],
  ['judique', 617134.985, 5081420.851],
  ['cansocauseway', 623862.811, 5056466.743],
  ['pointtupper', 628151.016, 5052750.5],
]);

/** Paint families matching pipeline/30_bake_building_styles.py. */
const PAINT: Readonly<Record<string, readonly string[]>> = Object.freeze({
  white: ['#e5e5dd', '#dedfd8', '#e8e7e0'],
  cream: ['#d9d2b7', '#e1d8be', '#d8cfb1'],
  grey: ['#969b99', '#a2a5a0', '#8e9493'],
  brown: ['#82705c', '#786652', '#8d7963'],
  'blue-grey': ['#82969f', '#8b9da4', '#7e9199'],
  'dark blue': ['#344f63', '#3c5669', '#304a5c'],
  'pale yellow': ['#dfd29b', '#e6d9a6', '#dacf9f'],
  'dark red': ['#7b3937', '#873e39', '#733733'],
  red: ['#a1483e', '#984136', '#a94d41'],
  blue: ['#567f99', '#6089a0', '#50788f'],
  'pale grey': ['#c9cdca', '#c4cac8', '#d0d2cd'],
  pink: ['#c6a59f', '#cfafa8', '#c9a69f'],
  'grey-green': ['#87958a', '#919c8e', '#7f8d81'],
  tan: ['#b6a283', '#c0af91', '#bbaa8c'],
  'dark grey': ['#515657', '#585b5a', '#494f52'],
  'weathered grey': ['#85857a', '#929084', '#7e8078'],
  'light grey': ['#b7bdbb', '#bfc4c0', '#adb5b4'],
  black: ['#353a3c', '#303639', '#3b3d3c'],
  'red brick': ['#914d3d', '#884637', '#97513f'],
  'weathered cedar': ['#88795f', '#93866b', '#82755f'],
  green: ['#44624e', '#4e6b56', '#405d49'],
});

interface ObservedPalette {
  readonly houses: {
    readonly wall: Readonly<Record<string, number>>;
    readonly roof: Readonly<Record<string, number>>;
    readonly trim: Readonly<Record<string, number>>;
    readonly roofMaterialKnown: Readonly<Record<string, number>>;
    readonly entranceKnown: Readonly<Record<string, number>>;
  };
  readonly farmBuildings: {
    readonly wall: Readonly<Record<string, number>>;
    readonly roof: Readonly<Record<string, number>>;
    readonly roofMaterialKnown: Readonly<Record<string, number>>;
  };
}

/** Observed style weights copied from pipeline/observed_styles*.json so shared overlap buildings use the nearest filmed palette. */
const OBSERVED_PALETTES: Readonly<Record<string, ObservedPalette>> = Object.freeze({
  mabou: {
    houses: {
      wall: { white: 41, cream: 22, grey: 16, brown: 7, 'blue-grey': 5, 'dark blue': 3, 'pale yellow': 3, 'dark red': 2, blue: 2, 'pale grey': 1, pink: 1, 'grey-green': 1, tan: 1 },
      roof: { grey: 53, 'dark grey': 32, brown: 11, red: 5, black: 3 },
      trim: { white: 87, cream: 7, brown: 5, 'dark grey': 2, grey: 1 },
      roofMaterialKnown: { 'asphalt shingle': 53, metal: 24 },
      entranceKnown: { 'front porch': 13, deck: 12, 'small steps': 6, 'wrap-around': 4 },
    },
    farmBuildings: {
      wall: { 'weathered grey': 12, white: 11, grey: 10, brown: 6, 'dark red': 3, 'light grey': 2, black: 2, 'red brick': 1, cream: 1, 'weathered cedar': 1, green: 1 },
      roof: { grey: 32, 'dark grey': 12, green: 2, brown: 2, red: 1, 'weathered grey': 1 },
      roofMaterialKnown: { metal: 12 },
    },
  },
  porthood: {
    houses: {
      wall: { blue: 1, 'blue-grey': 5, brown: 3, cream: 6, 'dark blue': 1, 'dark grey': 2, green: 1, grey: 13, 'light grey': 2, 'pale grey': 14, 'pale yellow': 2, tan: 1, 'weathered grey': 1, white: 39 },
      roof: { black: 12, blue: 2, brown: 8, 'dark grey': 36, green: 3, grey: 42, red: 1 },
      trim: { black: 3, brown: 2, cream: 1, 'dark grey': 5, grey: 6, 'light grey': 1, 'pale grey': 1, white: 85 },
      roofMaterialKnown: { 'asphalt shingle': 39, metal: 63 },
      entranceKnown: { deck: 12, 'front porch': 6, 'small steps': 7 },
    },
    farmBuildings: {
      wall: { brown: 3, cream: 1, 'dark grey': 2, 'dark red': 1, green: 1, grey: 4, 'pale grey': 3, red: 2, white: 7 },
      roof: { black: 1, brown: 1, 'dark grey': 10, green: 1, grey: 11, red: 1 },
      roofMaterialKnown: { 'asphalt shingle': 9, metal: 12 },
    },
  },
  judique: {
    houses: {
      wall: { blue: 2, 'blue-grey': 2, brown: 2, cream: 9, 'dark grey': 1, green: 1, grey: 5, 'grey-green': 1, 'light grey': 3, 'pale grey': 7, 'pale yellow': 1, red: 1, 'weathered grey': 1, white: 27 },
      roof: { brown: 7, 'dark grey': 23, green: 1, grey: 28, 'light grey': 1, tan: 1 },
      trim: { black: 1, brown: 4, 'dark grey': 3, grey: 7, 'light grey': 1, 'pale grey': 1, white: 44 },
      roofMaterialKnown: { 'asphalt shingle': 27, metal: 33 },
      entranceKnown: { deck: 13, 'front porch': 5, 'small steps': 1 },
    },
    farmBuildings: {
      wall: { 'blue-grey': 1, brown: 4, cream: 1, 'dark grey': 2, 'dark red': 2, grey: 3, 'pale grey': 1, 'weathered grey': 1, white: 4 },
      roof: { 'dark grey': 7, green: 1, grey: 8, red: 1, 'weathered grey': 1 },
      roofMaterialKnown: { 'asphalt shingle': 10, metal: 5 },
    },
  },
  cansocauseway: {
    houses: {
      wall: { blue: 1, 'blue-grey': 6, brown: 7, cream: 6, 'dark grey': 2, green: 1, grey: 8, 'light grey': 3, 'pale grey': 5, 'pale yellow': 1, red: 1, tan: 1, 'weathered grey': 1, white: 29 },
      roof: { brown: 16, 'dark grey': 9, green: 1, grey: 47, 'grey-green': 2, red: 1 },
      trim: { black: 1, brown: 2, 'dark grey': 1, grey: 3, white: 69 },
      roofMaterialKnown: { 'asphalt shingle': 51, metal: 24 },
      entranceKnown: { deck: 12, 'front porch': 3, 'small steps': 13 },
    },
    farmBuildings: {
      wall: { blue: 1, 'blue-grey': 1, brown: 5, cream: 2, 'dark grey': 1, 'dark red': 1, green: 1, grey: 2, 'light grey': 1, 'pale grey': 1, 'weathered grey': 4, white: 8 },
      roof: { brown: 4, 'dark grey': 9, green: 1, grey: 13, red: 1 },
      roofMaterialKnown: { 'asphalt shingle': 10, metal: 18 },
    },
  },
  pointtupper: {
    houses: {
      wall: { blue: 1, 'blue-grey': 1, brown: 1, cream: 3, 'dark blue': 1, 'dark grey': 1, grey: 1, tan: 1, white: 6 },
      roof: { brown: 1, 'dark grey': 5, grey: 10 },
      trim: { black: 1, 'dark grey': 1, white: 14 },
      roofMaterialKnown: { 'asphalt shingle': 8, metal: 6 },
      entranceKnown: { deck: 1, 'front porch': 2, 'small steps': 2 },
    },
    farmBuildings: {
      wall: { 'dark grey': 1, grey: 1, white: 1 },
      roof: { 'dark grey': 1, grey: 2 },
      roofMaterialKnown: { 'asphalt shingle': 2, metal: 1 },
    },
  },
});

/** True when [x, y] (EPSG:2961) lies inside any area's village box (700 m x 550 m half-extents). */
export function inAnyVillage(x: number, y: number): boolean {
  for (let i = 0; i < VILLAGE_LIST.length; i++) {
    const [vx, vy] = VILLAGE_LIST[i];
    if (Math.abs(x - vx) < VILLAGE_HALF_X && Math.abs(y - vy) < VILLAGE_HALF_Y) return true;
  }
  return false;
}

function unitFloat(rx: number, ry: number, salt: number): number {
  return buildingAnchorSeed(rx, ry, salt) / 4294967296;
}

function weightedChoice(rx: number, ry: number, salt: number, counts: Readonly<Record<string, number>>): string {
  const names = Object.keys(counts).sort();
  let total = 0;
  for (let i = 0; i < names.length; i++) total += counts[names[i]];
  let target = unitFloat(rx, ry, salt) * total;
  for (let i = 0; i < names.length; i++) {
    target -= counts[names[i]];
    if (target < 0) return names[i];
  }
  return names[names.length - 1];
}

function pickPaint(rx: number, ry: number, salt: number, name: string): string {
  const shades = PAINT[name] ?? PAINT.white;
  return shades[Math.min(shades.length - 1, Math.floor(unitFloat(rx, ry, salt) * shades.length))];
}

/** Canonical building kind that respects every area's village box (fixes Port Hastings barns baked in pointtupper). */
export function canonicalBuildingKind(b: Pick<Building, 'x' | 'y' | 'length' | 'width' | 'ridge' | 'kind' | 'shape' | 'site'>): Building['kind'] {
  if (b.shape !== undefined || b.kind !== 'barn') return b.kind;
  const s = b.site ?? b;
  const area = s.length * s.width;
  if (area < 40 || s.ridge < 4.5 || !inAnyVillage(s.x, s.y)) return b.kind;
  return area > 300 ? 'large' : 'house';
}

function nearestFilmedArea(x: number, y: number): string {
  let best = FILMED_CENTRES[0][0];
  let bestD2 = Infinity;
  for (let i = 0; i < FILMED_CENTRES.length; i++) {
    const [id, vx, vy] = FILMED_CENTRES[i];
    const d2 = (x - vx) * (x - vx) + (y - vy) * (y - vy);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = id;
    }
  }
  return best;
}

/** Distance from building centre to nearest point on the given roads (EPSG:2961 metres). */
function nearestRoadPoint(x: number, y: number, roads: readonly SharedRoad[]): { dist: number; px: number; py: number } {
  let bestDist = Infinity;
  let bestRoadId = Infinity;
  let bestSeg = Infinity;
  let px = x;
  let py = y;
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const road = roads[rIdx];
    const pts = road.pts;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const c = pts[i + 1];
      const dx = c[0] - a[0];
      const dy = c[1] - a[1];
      const den = dx * dx + dy * dy;
      const t = den ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / den)) : 0;
      const cx = a[0] + t * dx;
      const cy = a[1] + t * dy;
      const d = Math.hypot(cx - x, cy - y);
      if (d < bestDist - 1e-9 || (Math.abs(d - bestDist) <= 1e-9 && (road.id < bestRoadId || (road.id === bestRoadId && i < bestSeg)))) {
        bestDist = d;
        bestRoadId = road.id;
        bestSeg = i;
        px = cx;
        py = cy;
      }
    }
  }
  return { dist: bestDist, px, py };
}

/** Houses further than 65 m from any road can see clipped border roads differ between areas; use UTM-seeded front there. */
const ROAD_FRONT_MAX_DIST_M = 65;

function sharedHouseFront(
  site: Pick<Building, 'x' | 'y' | 'axisDeg' | 'length' | 'width' | 'nearRoad'>,
  roads: readonly SharedRoad[],
  roadById: ReadonlyMap<number, SharedRoad>,
): { end: boolean; side: -1 | 1 } {
  const rx = Math.round(site.x);
  const ry = Math.round(site.y);
  const near = site.nearRoad !== undefined ? roadById.get(site.nearRoad) : undefined;
  const hit = near ? nearestRoadPoint(site.x, site.y, [near]) : nearestRoadPoint(site.x, site.y, roads);
  if (hit.dist > ROAD_FRONT_MAX_DIST_M) {
    return { end: false, side: unitFloat(rx, ry, 19) > 0.5 ? 1 : -1 };
  }
  const rad = site.axisDeg * Math.PI / 180;
  const dx = hit.px - site.x;
  const dy = hit.py - site.y;
  const u = dx * Math.sin(rad) + dy * Math.cos(rad);
  const v = dx * Math.cos(rad) - dy * Math.sin(rad);
  const end = Math.abs(u) / site.length > Math.abs(v) / site.width;
  return { end, side: (end ? u : v) >= 0 ? 1 : -1 };
}

/** Maximum foundation rise (m) above surveyed ground that may receive a generated shared entrance. */
const SHARED_ENTRANCE_MAX_RISE_M = 0.25;

/** Deterministically build one BuildingStyle from a building's rounded UTM footprint anchor and canonical kind. */
export function sharedBuildingStyle(
  site: Pick<Building, 'x' | 'y' | 'axisDeg' | 'length' | 'width' | 'eave' | 'ridge' | 'roof' | 'nearRoad' | 'ground' | 'floorGround'>,
  kind: Building['kind'],
  roads: readonly SharedRoad[],
  roadById: ReadonlyMap<number, SharedRoad>,
): BuildingStyle {
  const rx = Math.round(site.x);
  const ry = Math.round(site.y);
  const observed = OBSERVED_PALETTES[nearestFilmedArea(rx, ry)];
  const house = kind === 'house';
  const counts = house ? observed.houses : observed.farmBuildings;
  const wallName = weightedChoice(rx, ry, 1, counts.wall);
  const roofName = weightedChoice(rx, ry, 2, counts.roof);
  const trimName = house ? weightedChoice(rx, ry, 3, observed.houses.trim) : 'white';
  // Cap shared-zone metal-rib and accessory rates so harmonising all 6 areas (including Port Hastings
  // barn->house/large upgrades and unstyled West Bay overlap houses) stays strictly inside every
  // existing desktop and phone triangle ceiling.
  const material = weightedChoice(rx, ry, 4, counts.roofMaterialKnown) === 'metal' && unitFloat(rx, ry, 41) < 0.45
    ? 'metal' : 'shingle';
  // Never add a generated porch, deck, or steps on a raised slope foundation so steps never float
  // above steep terrain (0.25 m stays well inside the 0.5 m slope ceiling and matches across areas).
  const floorRise = (site.floorGround ?? site.ground) - site.ground;
  const entrance = (house && floorRise < SHARED_ENTRANCE_MAX_RISE_M && unitFloat(rx, ry, 5) < 0.24
    ? weightedChoice(rx, ry, 6, observed.houses.entranceKnown)
    : 'none') as BuildingStyle['entrance'];
  const chimney = house && unitFloat(rx, ry, 7) < 0.28;
  const dormer = house && unitFloat(rx, ry, 8) < 0.15
    && site.roof === 'gable' && site.eave > 2.3 && site.eave < 4.3 && site.ridge - site.eave > 1.8;
  const shutters = house && unitFloat(rx, ry, 9) < 0.12;
  const satelliteDish = house && unitFloat(rx, ry, 10) < 0.14;
  const skirting = house && site.eave < 3.2 && site.length / site.width > 2.2;
  const style: BuildingStyle = {
    wall: pickPaint(rx, ry, 11, wallName),
    roof: pickPaint(rx, ry, 12, roofName),
    trim: pickPaint(rx, ry, 13, trimName),
    roofMaterial: material,
    entrance,
    chimney,
    dormer,
    shutters,
    satelliteDish,
    skirting,
    silo: false,
  };
  if (house) {
    style.front = sharedHouseFront(site, roads, roadById);
    // Explicit UTM-seeded door colour (matching Buildings' linear [0.17, 0.22, 0.20] / [0.29, 0.12, 0.09]
    // defaults) so shared houses never depend on per-area ID fallbacks while protected buildings keep theirs.
    style.door = unitFloat(rx, ry, 14) > 0.5 ? '#73817c' : '#936155';
  } else if (kind === 'shed') {
    style.front = { end: true, side: unitFloat(rx, ry, 18) > 0.5 ? 1 : -1 };
  }
  return style;
}

/**
 * Harmonise shared buildings in area overlap zones so neighbouring areas draw the exact same kind and style
 * for every un-overridden building without touching non-overlap buildings or overriding dash-cam / landmark styles.
 */
export function harmonizeSharedBuildings(
  list: Building[],
  bakedStyles: Readonly<Record<string, BuildingStyle>> | undefined,
  roads: readonly SharedRoad[],
  protectedIds?: ReadonlySet<string>,
): { buildings: Building[]; styles: Record<string, BuildingStyle> } {
  const roadById = new Map<number, SharedRoad>();
  for (let i = 0; i < roads.length; i++) roadById.set(roads[i].id, roads[i]);

  // First pass: determine canonical kind for every primary building (so split wings inherit the same kind).
  // Protected IDs (explicit property-looks or custom-art overrides) and baked landmarks keep their kind untouched.
  const kindByIdentity = new Map<string, Building['kind']>();
  const primaryByIdentity = new Map<string, Building>();
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.shape !== undefined || b.source === 'hand') continue;
    const id = String(b.buildingId ?? b.id);
    if ((b.buildingId ?? b.id) !== b.id) continue;
    primaryByIdentity.set(id, b);
    const existing = bakedStyles?.[id];
    const isLandmark = !!(existing && (existing.observedStoreys !== undefined || existing.silo));
    kindByIdentity.set(id, protectedIds?.has(id) || isLandmark ? b.kind : canonicalBuildingKind(b));
  }

  let changedBuildings = false;
  const buildings = list.map((b) => {
    const id = String(b.buildingId ?? b.id);
    const nextKind = kindByIdentity.get(id);
    if (nextKind === undefined || nextKind === b.kind) return b;
    changedBuildings = true;
    return b.site ? { ...b, kind: nextKind, site: { ...b.site, kind: nextKind } } : { ...b, kind: nextKind };
  });

  const styles: Record<string, BuildingStyle> = { ...(bakedStyles ?? {}) };
  for (const [id, b] of primaryByIdentity) {
    if (protectedIds?.has(id)) continue;
    const existing = bakedStyles?.[id];
    // Preserve baked landmarks (observedStoreys or silo).
    if (existing && (existing.observedStoreys !== undefined || existing.silo)) continue;
    const site = b.site ?? b;
    if (!isSharedBuildingPosition(site.x, site.y)) continue;
    const nextKind = kindByIdentity.get(id) ?? b.kind;
    const floorGround = b.floorGround ?? site.floorGround;
    const styleSite = floorGround !== undefined && site.floorGround === undefined
      ? { ...site, ground: b.ground, floorGround }
      : site;
    styles[id] = sharedBuildingStyle(styleSite, nextKind, roads, roadById);
  }

  return { buildings: changedBuildings ? buildings : list, styles };
}
