import * as THREE from 'three';
import { snowRoof } from './weather-surfaces';
import { ART_PART, artTag, artTags } from './art-tags';

export interface Building {
  /** A split group shares one identity; only its largest wing carries the original site. */
  buildingId?: number; site?: Building;
  id: number; x: number; y: number; ground: number; footprint: [number, number][];
  /** Raised floor and lowest surveyed mesh corner for a building on a slope. */
  floorGround?: number; foundationGround?: number;
  axisDeg: number; length: number; width: number; eave: number; ridge: number;
  roof: 'gable' | 'flat' | 'shed'; kind: 'house' | 'barn' | 'shed' | 'large'; confidence: number;
  nearRoad?: number; source?: string;
  /** A large building measured as blocks (pipeline/big_buildings.py): each block has its own height. A tank is round:
   *  `length` is its diameter, `eave` the top of its shell, `ridge` the top of its roof, and `footprint` is points
   *  on its circle (the box round them is the square round the tank). */
  shape?: 'block' | 'tank';
}

/** Apply the companion only to the exact survey file used to bake it. */
export async function applyBuildingFoundations(buildings: Building[], source: string, companion: unknown): Promise<void> {
  if (!companion || typeof companion !== 'object' || !globalThis.crypto?.subtle) return;
  const { source: expected, rows } = companion as { source?: unknown; rows?: unknown };
  if (typeof expected !== 'string' || typeof rows !== 'string') return;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== expected) return;
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(rows), character => character.charCodeAt(0));
  } catch {
    return;
  }
  if (bytes.length % 8 !== 0) return;
  const view = new DataView(bytes.buffer);
  const byId = new Map(buildings.map(building => [building.id, building]));
  let id = 0;
  // Little-endian rows store the ID delta, floor rise and foundation depth in centimetres.
  for (let offset = 0; offset < bytes.length; offset += 8) {
    id += view.getUint32(offset, true);
    const building = byId.get(id);
    if (!building) continue;
    building.floorGround = building.ground + view.getUint16(offset + 4, true) / 100;
    building.foundationGround = building.floorGround - view.getUint16(offset + 6, true) / 100;
  }
}

/** One property per mapped building, at its unchanged pre-split position. */
export const buildingSites = (list: Building[]): Building[] => list
  .filter((b) => b.buildingId === undefined || b.buildingId === b.id)
  .map((b) => b.site ?? b);

/** Everything with a roof today, for a scene that removes the tree layer under the roofs and does not draw them: one
 *  record per building (buildingSites), and every further block of a large building. */
export const roofSites = (list: Building[]): Building[] => [...buildingSites(list),
  ...list.filter((b) => b.shape !== undefined && b.buildingId !== undefined && b.buildingId !== b.id)];

/** World boxes [x0, z0, x1, z1] under one building, each grown by `margin`, so the terrain's tree layer is removed
 *  there. A tank: the square round its circle. A block can be 300 m long and turned, and one box round it would clear
 *  a square of forest beside it, so a block is cleared in cells of at most 12 m. Any other building: the box of its
 *  footprint, and that of its site. */
export function clearBoxes(b: Building, origin: [number, number], margin: number): number[][] {
  const cx = b.x - origin[0], cz = origin[1] - b.y;
  if (b.shape === 'tank') { const radius = b.length / 2; return [[cx - radius - margin, cz - radius - margin, cx + radius + margin, cz + radius + margin]]; }
  const boxes: number[][] = [];
  if (b.shape === 'block') {
    const a = THREE.MathUtils.degToRad(b.axisDeg);
    const ux = Math.sin(a), uz = -Math.cos(a), vx = Math.cos(a), vz = Math.sin(a), L = b.length / 2, W = b.width / 2;
    const nu = Math.ceil(b.length / 12), nv = Math.ceil(b.width / 12);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const cell = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([p, q]) => { const u = -L + p * b.length / nu, v = -W + q * b.width / nv; return [cx + ux * u + vx * v, cz + uz * u + vz * v]; });
      boxes.push([Math.min(...cell.map((c) => c[0])) - margin, Math.min(...cell.map((c) => c[1])) - margin, Math.max(...cell.map((c) => c[0])) + margin, Math.max(...cell.map((c) => c[1])) + margin]);
    }
  } else for (const footprint of [b.footprint, ...(b.site ? [b.site.footprint] : [])]) {
    const xs = footprint.map((p) => p[0] - origin[0]), zs = footprint.map((p) => origin[1] - p[1]);
    boxes.push([Math.min(...xs) - margin, Math.min(...zs) - margin, Math.max(...xs) + margin, Math.max(...zs) + margin]);
  }
  return boxes;
}

export interface BuildingStyle {
  wall: string; roof: string; trim: string;
  roofMaterial: 'shingle' | 'metal';
  entrance: 'none' | 'small steps' | 'front porch' | 'deck' | 'wrap-around';
  chimney: boolean; dormer: boolean; shutters: boolean; satelliteDish: boolean; skirting: boolean; silo: boolean;
  door?: string;
  rollUpDoor?: boolean;
  /** How many roll-up doors stand side by side on the front of a garage, workshop or fire hall. Needs rollUpDoor. */
  rollUpDoors?: number;
  /** How many windows stand in one row on each long wall of a house or a large building. Without it the length decides. */
  windowColumns?: number;
  boardAndBatten?: boolean;
  metalCladding?: boolean;
  /** The side entrance and the narrow gable of a single-storey manufactured home.
   * End is along the ridge. The door position is a fraction of the half-length. */
  miniHome?: { end: -1 | 1; panes: 0 | 1 | 2 | 3; door: number; skirt?: string };
  bareEnd?: { side: -1 | 1; wall: string };
  barnDoors?: number;
  solarSide?: -1 | 1;
  steppedShed?: boolean;
  windowWall?: boolean;
  doorWindows?: boolean;
  roofShape?: 'flat' | 'gable' | 'hip' | 'gambrel' | 'shed';
  front?: { end: boolean; side: -1 | 1 };
  siloPosition?: { u: number; v: number; diameter: number; height: number };
  storeys?: 1 | 2 | 3;
  dormers?: 1 | 2 | 3;
  attachedGarage?: { end: boolean; side: -1 | 1; offset?: number; width?: number; doors?: 1 | 2; door?: string };
  storefront?: boolean;
  observedStoreys?: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isPaint = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isStyle = (s: unknown): s is BuildingStyle => {
  if (!isRecord(s)) return false;
  if (![s.wall, s.roof, s.trim].every(isPaint)) return false;
  if (s.roofMaterial !== 'shingle' && s.roofMaterial !== 'metal') return false;
  if (typeof s.entrance !== 'string' || !['none', 'small steps', 'front porch', 'deck', 'wrap-around'].includes(s.entrance)) return false;
  if (!['chimney', 'dormer', 'shutters', 'satelliteDish', 'skirting', 'silo'].every((k) => typeof s[k] === 'boolean')) return false;
  if (s.door !== undefined && !isPaint(s.door)) return false;
  if (![s.rollUpDoor, s.boardAndBatten, s.steppedShed, s.windowWall, s.doorWindows, s.storefront].every((value) => value === undefined || typeof value === 'boolean')) return false;
  if (s.metalCladding !== undefined && typeof s.metalCladding !== 'boolean') return false;
  if (s.miniHome !== undefined) {
    const h=s.miniHome;
    if (!isRecord(h) || (h.end!==-1 && h.end!==1) || typeof h.panes!=='number' ||
        ![0,1,2,3].includes(h.panes) || typeof h.door!=='number' || !(Math.abs(h.door)<=.57) ||
        (h.skirt!==undefined && !isPaint(h.skirt))) return false;
  }
  if (s.bareEnd !== undefined && (!isRecord(s.bareEnd) || !isPaint(s.bareEnd.wall) ||
      (s.bareEnd.side !== -1 && s.bareEnd.side !== 1))) return false;
  if (s.rollUpDoors !== undefined && (s.rollUpDoor !== true || typeof s.rollUpDoors !== 'number' || ![2, 3, 4, 5].includes(s.rollUpDoors))) return false;
  if (s.windowColumns !== undefined && (typeof s.windowColumns !== 'number' || ![2, 3, 4, 5, 6].includes(s.windowColumns))) return false;
  if (s.barnDoors !== undefined && (typeof s.barnDoors !== 'number' || ![1, 2, 3, 4, 5].includes(s.barnDoors))) return false;
  if (s.solarSide !== undefined && s.solarSide !== -1 && s.solarSide !== 1) return false;
  if (s.roofShape !== undefined && (typeof s.roofShape !== 'string' || !['flat', 'gable', 'hip', 'gambrel', 'shed'].includes(s.roofShape))) return false;
  if (s.front !== undefined && (!isRecord(s.front) || typeof s.front.end !== 'boolean' || (s.front.side !== -1 && s.front.side !== 1))) return false;
  if (s.storeys !== undefined && (typeof s.storeys !== 'number' || ![1, 2, 3].includes(s.storeys))) return false;
  if (s.dormers !== undefined && (typeof s.dormers !== 'number' || ![1, 2, 3].includes(s.dormers))) return false;
  if (s.attachedGarage !== undefined) {
    const g = s.attachedGarage;
    if (!isRecord(g) || typeof g.end !== 'boolean' || (g.side !== -1 && g.side !== 1)) return false;
    if (g.offset !== undefined && (typeof g.offset !== 'number' || !Number.isFinite(g.offset))) return false;
    if (g.width !== undefined && (typeof g.width !== 'number' || !Number.isFinite(g.width) || g.width <= 0)) return false;
    if (g.doors !== undefined && g.doors !== 1 && g.doors !== 2) return false;
    if (g.door !== undefined && !isPaint(g.door)) return false;
  }
  if (s.siloPosition !== undefined) {
    const p = s.siloPosition;
    if (!isRecord(p) || !['u', 'v', 'diameter', 'height'].every((k) => typeof p[k] === 'number' && Number.isFinite(p[k]))) return false;
    if (typeof p.diameter !== 'number' || typeof p.height !== 'number' || p.diameter <= 0 || p.height <= 0) return false;
  }
  return !s.silo || s.siloPosition !== undefined;
};

/** Parse the optional scenery file once at the network boundary. */
export function readBuildingStyles(data: unknown): Record<string, BuildingStyle> {
  if (!isRecord(data) || data.version !== 1 || !isRecord(data.styles)) throw new Error('Invalid building styles file');
  const result: Record<string, BuildingStyle> = {};
  for (const [id, style] of Object.entries(data.styles)) {
    if (!isStyle(style)) throw new Error(`Invalid building style ${id}`);
    result[id] = style;
  }
  return result;
}

type BuildingPaint = Record<string, BuildingStyle>;
type FacadeStudy = { study: 'window-light' | 'wall-shadows'; low: boolean; sunDir: THREE.Vector3; styles?: BuildingPaint };

export function buildingAppearance(flag: string | null, low: boolean, sunDir: THREE.Vector3, styles?: BuildingPaint): BuildingPaint | FacadeStudy | undefined {
  return flag === 'window-light' || flag === 'wall-shadows' ? { study: flag, low, sunDir, styles } : styles;
}

function isFacadeStudy(paint: BuildingPaint | FacadeStudy): paint is FacadeStudy {
  return typeof paint.study === 'string';
}

type FacadeRange = { x: number; z: number; first: number; end: number };
const facadeCellSize = 128;

// Keep one draw and the original primitive order. Near-coplanar glass must still draw after its
// backing. Crossing a cell selects a precomputed full or reduced sequence for each part of the mesh.
function streamFacadeDetail(mesh: THREE.Mesh, ranges: FacadeRange[], fullCells = 2): void {
  if (!ranges.length) return;
  const geo = mesh.geometry, count = geo.getAttribute('position').count;
  const source = new Uint32Array(count);
  for (let i = 0; i < count; i++) source[i] = i;
  const parts: Array<{ x: number; z: number; full: Uint32Array; far: Uint32Array }> = [];
  let vertex = 0, span = 0;
  while (span < ranges.length) {
    const { x, z } = ranges[span], begin = vertex, far: number[] = [];
    do {
      const { first, end } = ranges[span++];
      while (vertex < first) far.push(vertex++);
      vertex = end;
    } while (span < ranges.length && ranges[span].x === x && ranges[span].z === z);
    parts.push({ x, z, full: source.subarray(begin, vertex), far: Uint32Array.from(far) });
  }
  const tail = source.subarray(vertex);
  const indices = source.slice();
  const index = new THREE.BufferAttribute(indices, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setIndex(index);
  let lastX = NaN, lastZ = NaN;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    // Only the driver's view picks the cell. A directional shadow camera sits far up the sun line.
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) return;
    const world = camera.matrixWorld.elements;
    const x = Math.floor(world[12] / facadeCellSize), z = Math.floor(world[14] / facadeCellSize);
    if (x === lastX && z === lastZ) return;
    lastX = x; lastZ = z;
    let used = 0;
    for (const part of parts) {
      const near = Math.abs(part.x - x) <= fullCells && Math.abs(part.z - z) <= fullCells;
      const selected = near ? part.full : part.far;
      indices.set(selected, used);
      used += selected.length;
    }
    indices.set(tail, used);
    used += tail.length;
    geo.setDrawRange(0, used);
    index.clearUpdateRanges();
    index.addUpdateRange(0, used);
    index.needsUpdate = true;
  };
}

type RGB = [number, number, number];

const WALLS: Record<Building['kind'], RGB[]> = {
  house: [[0.78, 0.77, 0.71], [0.69, 0.66, 0.53], [0.48, 0.53, 0.54], [0.72, 0.64, 0.40], [0.42, 0.46, 0.47], [0.36, 0.29, 0.22], [0.50, 0.45, 0.36], [0.66, 0.66, 0.62]],
  barn: [[0.34, 0.08, 0.06], [0.40, 0.37, 0.33], [0.30, 0.28, 0.26], [0.55, 0.52, 0.46]],
  shed: [[0.45, 0.43, 0.40], [0.62, 0.61, 0.57], [0.34, 0.10, 0.08], [0.36, 0.34, 0.30]],
  large: [[0.66, 0.63, 0.56], [0.55, 0.36, 0.28], [0.70, 0.70, 0.68]],
};
const TANKS: RGB[] = [[0.80, 0.80, 0.77], [0.71, 0.73, 0.73], [0.62, 0.65, 0.63]];
const ROOFS: [number, number, number][] = [[0.11, 0.11, 0.12], [0.16, 0.15, 0.14], [0.20, 0.13, 0.10], [0.13, 0.20, 0.16], [0.30, 0.09, 0.07], [0.30, 0.31, 0.32]];

/** Playable mid boxes (EPSG:2961 [xmin, ymin, xmax, ymax]) of the seven baked areas. */
export const AREA_MID_BOXES: Readonly<Record<string, readonly [number, number, number, number]>> = Object.freeze({
  mabou: [616076, 5095140, 632460, 5111524],
  porthood: [607884, 5082852, 620172, 5103332],
  judique: [614028, 5070564, 632460, 5086948],
  glencoe: [620172, 5086948, 632460, 5095140],
  cansocauseway: [616076, 5054180, 628364, 5072612],
  pointtupper: [620172, 5045988, 640652, 5060324],
  westbay: [628364, 5058276, 654988, 5078756],
});
const MID_BOX_LIST = Object.values(AREA_MID_BOXES);

/** True when [x, y] (EPSG:2961) lies inside at least two areas' playable mid boxes. */
export function isSharedBuildingPosition(x: number, y: number): boolean {
  let count = 0;
  for (let i = 0; i < MID_BOX_LIST.length; i++) {
    const b = MID_BOX_LIST[i];
    if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) {
      count++;
      if (count >= 2) return true;
    }
  }
  return false;
}

/** Deterministic 32-bit anchor hash from rounded UTM coordinates [Math.round(x), Math.round(y)]. */
export function buildingAnchorSeed(x: number, y: number, salt = 0): number {
  const rx = Math.round(x) | 0;
  const ry = Math.round(y) | 0;
  let h = (Math.imul(rx, 0x85ebca6b) ^ Math.imul(ry, 0xc2b2ae35) ^ Math.imul(salt | 0, 0x27d4eb2f) ^ 0x9e3779b9) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

const legacyIdHash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * Per-building deterministic fallback in [0, 1). Uses rounded UTM coordinates inside area overlap zones
 * for unstyled shapes such as storage tanks while keeping non-overlap areas and synthetic (0, 0) fixtures unchanged.
 */
export function buildingFallbackHash(x: number, y: number, identity: number, offset: number): number {
  if (isSharedBuildingPosition(x, y)) {
    return buildingAnchorSeed(x, y, Math.round(offset * 10) + 101) / 4294967296;
  }
  return legacyIdHash(identity + offset);
}

// THREE.Color converts sRGB hex paint to the linear vertex colours expected by the material.
const rgbCache = new Map<string, RGB>();
const scratchColor = new THREE.Color();
const rgb = (hex: string): RGB => {
  let c = rgbCache.get(hex);
  if (!c) { scratchColor.set(hex); c = [scratchColor.r, scratchColor.g, scratchColor.b]; rgbCache.set(hex, c); }
  return c;
};

/** Measured LiDAR envelopes with stable, inexpensive rural facade details. */
export type BuildingRange = {first: number; end: number; base:number;
  recess?: {heading:number; left:number; right:number; depth:number}};

// A measured front can use the same paint, light and damage spans as
// the underlying building. Coordinates are metres along the wall and
// metres above its floor. A null colour uses the regular window glass.
export type Facade = {
  wall?:string; roof?:string; profile?:Building['roof']|'gambrel'|'hip';
  /** Roof over the full footprint when a second storey occupies only part of it. */
  lowerRoof?:{eave:number;ridge:number} & Pick<Facade,'blocks'|'sheets'>;
  /** Half lengths of the hipped roof above an open platform, before the drip edge. */
  hipCover?:readonly [number,number];
  /** Platform blocks and sheets stay intact when a car opens a hole in the wall. */
  fixedPlatform?:boolean;
  /** Open walk inside the roof and post line of the long positive side. */
  arcade?: {left:number; right:number; depth:number; height:number};
  /** Depth of a surveyed base below its floor, in drawn metres. */
  footDepth?:number;
  // Solid trim in the building frame. A roof face uses ridge, across and height.
  blocks?: [u0:number,u1:number,v0:number,v1:number,bottom:number,top:number,tint:string][];
  sheets?: [corners:[number,number,number][],tint:string][];
  panels:[end:boolean, side:-1|1, lo:number, hi:number, bottom:number, top:number, colour:string|null, lift:number][];
  strokes:[end:boolean, side:-1|1, corners:[number,number][], colour:string, lift:number][];
};

export class Buildings {
  readonly mesh: THREE.Mesh;
  readonly triangles: number;
  /** World boxes [x0, z0, x1, z1] under the buildings, so the terrain's tree layer is removed there. */
  readonly clear: number[][] = [];

  constructor(list: Building[], village: [number, number], exag: number, seaLevel: number, paint: BuildingPaint | FacadeStudy = {},
    details?: { pos: readonly number[]; col: readonly number[]; snowHeight?: readonly number[] | null }, winter?: THREE.IUniform,
    spans?: Map<Building, BuildingRange>, fullDetailCells?: number, fronts?: ReadonlyMap<Building,Facade>) {
    const { styles = {}, study, low, sunDir } = isFacadeStudy(paint) ? paint : { styles: paint, study: undefined, low: false, sunDir: undefined };
    const pos: number[] = [], col: number[] = [];
    // In an art style each corner also says which part of the house it is (art-tags.ts). A colour is marked by the
    // array it is, not by its value: walls and trim, or glass and a wall, can share a paint.
    const part: number[] | null = artTags.on ? [] : null, roles = new WeakMap<RGB, number>();
    const as = (c: RGB, role: number): RGB => { if (!part) return c; const own: RGB = [c[0], c[1], c[2]]; roles.set(own, role); return own; };
    // A wall's role also carries the style's paint group, from the original paint. Battens and courses copy it.
    const wallRole = (c: RGB) => ART_PART.wall + 8 * Math.min(5, Math.max(0, (Math.floor(artTags.wall?.(c) ?? 0) || 0)));
    const sameRole = (c: RGB, from: RGB): RGB => as(c, roles.get(from) ?? ART_PART.wall);
    const snowHeight: number[] | null = winter ? [] : null;
    let snowBase = 0;
    let snowSign = 1;
    const triN = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number,
      colourA: RGB, shade = 1, colourB = colourA, colourC = colourA) => {
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      if (part) part.push(roles.get(colourA) ?? 0, roles.get(colourB) ?? 0, roles.get(colourC) ?? 0);
      snowHeight?.push(
        snowSign * Math.max(0, ay - snowBase),
        snowSign * Math.max(0, by - snowBase),
        snowSign * Math.max(0, cy - snowBase),
      );
      col.push(
        colourA[0] * shade, colourA[1] * shade, colourA[2] * shade,
        colourB[0] * shade, colourB[1] * shade, colourB[2] * shade,
        colourC[0] * shade, colourC[1] * shade, colourC[2] * shade,
      );
    };
    const quadN = (ax: number, ay: number, az: number, bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, k: RGB, shade = 1, top = k) => {
      triN(ax, ay, az, bx, by, bz, cx, cy, cz, k, shade, k, top);
      triN(ax, ay, az, cx, cy, cz, dx, dy, dz, k, shade, top, top);
    };
    const reverseQuadN = (ax: number, ay: number, az: number, bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, k: RGB, shade = 1, top = k) => {
      triN(ax, ay, az, cx, cy, cz, bx, by, bz, k, shade, top, k);
      triN(ax, ay, az, dx, dy, dz, cx, cy, cz, k, shade, top, top);
    };

    const windowLight = study === 'window-light';
    const simpleWindows = low && windowLight;
    const simpleSiding = low && study === 'wall-shadows';
    // The town streams distant trim and entrance details on phones without
    // changing the appearance study. Walls, roofs and ordinary windows remain.
    const facadeRanges: FacadeRange[] | undefined = simpleSiding || fullDetailCells !== undefined ? [] : undefined;
    const wallShadows = !low && study === 'wall-shadows';
    const closedWallRanges: number[] | undefined = wallShadows ? [] : undefined;
    // The two-sided paint hides an inward face, but the shadow lookup still offsets along its normal.
    // Keep the same diagonal and vertices. Swap the winding so a wall receives the sun from outside.
    const shellWallN = wallShadows ? reverseQuadN : quadN;
    const shellEndN = (ax: number, ay: number, az: number, bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number, colour: RGB) =>
      wallShadows ? triN(ax, ay, az, cx, cy, cz, bx, by, bz, colour) : triN(ax, ay, az, bx, by, bz, cx, cy, cz, colour);

    // The game's Lambert material interpolates these six existing pane vertices in linear light.
    const upperPane: RGB = as([0.19, 0.30, 0.37], ART_PART.pane), lowerPane: RGB = as([0.027, 0.046, 0.045], ART_PART.pane);
    for (const b of list) {
      const firstVertex = pos.length / 3;
      const cx = b.x - village[0], cz = village[1] - b.y;
      const nearPaint = facadeRanges && Math.max(b.length, b.width) <= facadeCellSize ? (first: number, end = pos.length / 3) => {
        if (end > first) facadeRanges.push({ x: Math.floor(cx / facadeCellSize), z: Math.floor(cz / facadeCellSize), first, end });
      } : undefined;
      const floorGround = b.floorGround ?? b.ground;
      const base = seaLevel + (floorGround - seaLevel) * exag;
      const foundationDepth = (depth: number) => Math.min(-depth,
        ((b.foundationGround ?? floorGround) - floorGround) * exag - 0.1);
      snowBase = base;
      snowSign = 1;
      const a = THREE.MathUtils.degToRad(b.axisDeg);
      const ux = Math.sin(a), uz = -Math.cos(a), vx = Math.cos(a), vz = Math.sin(a);   // along the ridge, across it
      const L = b.length / 2, W = b.width / 2;
      // u along the ridge, v across, h above the ground at the building.
      const triP = (au: number, av: number, ah: number, bu: number, bv: number, bh: number, cu: number, cv: number, ch: number, colour: RGB, shade = 1) =>
        triN(cx + ux * au + vx * av, base + ah, cz + uz * au + vz * av,
          cx + ux * bu + vx * bv, base + bh, cz + uz * bu + vz * bv,
          cx + ux * cu + vx * cv, base + ch, cz + uz * cu + vz * cv, colour, shade);
      const quadP = (au: number, av: number, ah: number, bu: number, bv: number, bh: number,
        cu: number, cv: number, ch: number, du: number, dv: number, dh: number, colour: RGB, shade = 1, top = colour) =>
        quadN(cx + ux * au + vx * av, base + ah, cz + uz * au + vz * av,
          cx + ux * bu + vx * bv, base + bh, cz + uz * bu + vz * bv,
          cx + ux * cu + vx * cv, base + ch, cz + uz * cu + vz * cv,
          cx + ux * du + vx * dv, base + dh, cz + uz * du + vz * dv, colour, shade, top);
      const shellWallP = (au: number, av: number, ah: number, bu: number, bv: number, bh: number,
        cu: number, cv: number, ch: number, du: number, dv: number, dh: number, colour: RGB, shade = 1) =>
        shellWallN(cx + ux * au + vx * av, base + ah, cz + uz * au + vz * av,
          cx + ux * bu + vx * bv, base + bh, cz + uz * bu + vz * bv,
          cx + ux * cu + vx * cv, base + ch, cz + uz * cu + vz * cv,
          cx + ux * du + vx * dv, base + dh, cz + uz * du + vz * dv, colour, shade);
      const shellEndP = (au: number, av: number, ah: number, bu: number, bv: number, bh: number, cu: number, cv: number, ch: number, colour: RGB) =>
        shellEndN(cx + ux * au + vx * av, base + ah, cz + uz * au + vz * av,
          cx + ux * bu + vx * bv, base + bh, cz + uz * bu + vz * bv,
          cx + ux * cu + vx * cv, base + ch, cz + uz * cu + vz * cv, colour);
      if (b.shape === 'tank') {
        snowSign = -1;
        // A storage tank: a steel shell up to the measured rim, and a low cone up to the measured top.
        const radius = b.length / 2, shell = TANKS[Math.floor(buildingFallbackHash(b.x, b.y, b.id, 0) * TANKS.length)];
        const cap: RGB = [shell[0] * 0.86, shell[1] * 0.86, shell[2] * 0.86], topY = base + b.ridge;
        const tankFoot = foundationDepth(7 * Math.max(1, exag));
        const segments = 32;
        for (let i = 0; i < segments; i++) {
          const t0 = i * Math.PI * 2 / segments, t1 = (i + 1) * Math.PI * 2 / segments;
          const x0 = cx + Math.cos(t0) * radius, z0 = cz + Math.sin(t0) * radius;
          const x1 = cx + Math.cos(t1) * radius, z1 = cz + Math.sin(t1) * radius;
          quadN(x0, base + tankFoot, z0, x1, base + tankFoot, z1, x1, base + b.eave, z1, x0, base + b.eave, z0, shell, 0.8 + 0.2 * Math.cos((i + 0.5) * Math.PI * 2 / segments));
          triN(x0, base + b.eave, z0, x1, base + b.eave, z1, cx, topY, cz, cap);
        }
        spans?.set(b,{first:firstVertex,end:pos.length/3,base});
        this.clear.push(...clearBoxes(b, village, 2.5));
        continue;
      }
      const identity = b.buildingId ?? b.id;
      const primary = identity === b.id;
      const bHash = (offset: number) => legacyIdHash(identity + offset);
      const paint = styles[identity];
      // Wing joints use simple roofs. Property accessories are never multiplied,
      // and uncertain porches/dormers are omitted rather than put on an inner wall.
      const style = b.buildingId !== undefined && paint ? { ...paint,
        entrance: 'none' as const, dormer: false, dormers: undefined, satelliteDish: false, solarSide: undefined, steppedShed: false, windowWall: false,
        attachedGarage: undefined, storefront: false,
        chimney: primary && paint.chimney, silo: primary && paint.silo,
        roofShape: paint.roofShape === 'flat' || b.roof === 'flat' ? 'flat' as const : 'gable' as const,
      } : paint;
      const fitted = fronts?.get(b);
      const wallPaint = fitted?.wall ? rgb(fitted.wall) : style ? rgb(style.wall) : WALLS[b.kind][Math.floor(bHash(0) * WALLS[b.kind].length)];
      const wall = as(wallPaint, part ? wallRole(wallPaint) : ART_PART.wall);
      const bareEnd = style?.bareEnd ? as(rgb(style.bareEnd.wall), part ? wallRole(rgb(style.bareEnd.wall)) : ART_PART.wall) : wall;
      const endWall = (side: number) => style?.bareEnd?.side === side ? bareEnd : wall;
      const roofPalette = b.kind === 'barn' ? [ROOFS[3], ROOFS[4], ROOFS[5]] : ROOFS;
      const roof = as(fitted?.roof ? rgb(fitted.roof) : style ? rgb(style.roof) : roofPalette[Math.floor(bHash(0.5) * roofPalette.length)], ART_PART.roof);
      // Walls and foundation run below the ground line so a slope never shows a gap.
      // Large mapped blocks span wide slopes and coarse parent terrain meshes, so scale depth with exaggeration.
      const foot = foundationDepth(fitted?.footDepth ?? (b.shape === 'block' ? 7 * Math.max(1, exag) : 3));
      const shape = fitted?.profile ?? style?.roofShape ?? (b.buildingId !== undefined && b.roof !== 'flat' ? 'gable' : b.roof);
      const flat = shape === 'flat';
      const shed = shape === 'shed';
      const e = fitted?.lowerRoof?.eave ?? b.eave, r = fitted?.lowerRoof?.ridge ?? b.ridge;
      const storefront = primary && b.kind === 'house' && !!style?.storefront && style.front?.end === true && shape === 'gable' && e >= 2.8 && r - e > 0.8 && W >= 3;
      const sfSide = storefront ? style.front!.side : 1;
      const sfParapetH = storefront ? Math.min(r - 0.24, Math.max(e + 0.4, r - (r - e) * 0.22)) : e;
      const stepped = shed && !!style?.steppedShed;
      const split = L * 0.23, upperEave = e + 1.0, lowerHigh = e + 1.1;
      // Walls. The two long walls are a little darker so the corners read.
      const wallStart = pos.length / 3;
      shellWallP(-L, -W, foot, L, -W, foot, L, -W, e, -L, -W, e, wall, 0.92);
      const arcade = fitted?.arcade;
      if (arcade && flat) {
        const {left:a,right:b,depth,height:h} = arcade, z = W-depth;
        shellWallP(a,W,foot,-L,W,foot,-L,W,e,a,W,e,wall,0.92);
        shellWallP(L,W,foot,b,W,foot,b,W,e,L,W,e,wall,0.92);
        shellWallP(b,W,h,a,W,h,a,W,e,b,W,e,wall,0.92);
        shellWallP(b,z,foot,a,z,foot,a,z,h,b,z,h,wall,0.82);
        shellWallP(a,z,foot,a,W,foot,a,W,h,a,z,h,wall);
        shellWallP(b,W,foot,b,z,foot,b,z,h,b,W,h,wall);
        shellWallP(a,W,h,b,W,h,b,z,h,a,z,h,wall,0.82);
      } else {
        shellWallP(L, W, foot, -L, W, foot, -L, W, e, L, W, e, wall, 0.92);
      }
      shellWallP(L, -W, foot, L, W, foot, L, W, e, L, -W, e, endWall(1));
      shellWallP(-L, W, foot, -L, -W, foot, -L, -W, e, -L, W, e, endWall(-1));
      closedWallRanges?.push(wallStart, pos.length / 3);
      const trim: RGB = as(style ? rgb(style.trim) : b.kind === 'house' ? [0.79, 0.77, 0.69] : [0.56, 0.54, 0.47], ART_PART.trim);
      const foundation: RGB = style?.skirting ? rgb('#dddeda') : [0.23, 0.23, 0.21];
      const glass: RGB = as([0.065, 0.105, 0.13], ART_PART.pane);
      const door: RGB = style?.door ? rgb(style.door) : b.kind === 'house' ? (bHash(3) > 0.5 ? [0.17, 0.22, 0.20] : [0.29, 0.12, 0.09]) : [wall[0] * 0.52, wall[1] * 0.52, wall[2] * 0.52];
      // Facade rectangles use a local horizontal coordinate and an outward offset.
      const panel = (end: boolean, side: number, u0: number, u1: number, y0: number, y1: number, colour: RGB, offset = 0.025) => {
        const pane = windowLight && colour === glass;
        const face = wallShadows && (end ? side > 0 : side < 0) ? reverseQuadN : quadN;
        const lo = pane ? lowerPane : colour, hi = pane ? upperPane : colour;
        const by0 = base + y0, by1 = base + y1;
        if (end) {
          const s = side * (L + offset);
          const ax = cx + ux * s + vx * u0, az = cz + uz * s + vz * u0;
          const bx = cx + ux * s + vx * u1, bz = cz + uz * s + vz * u1;
          face(ax, by0, az, bx, by0, bz, bx, by1, bz, ax, by1, az, lo, 1, hi);
        } else {
          const s = side * (W + offset);
          const ax = cx + ux * u0 + vx * s, az = cz + uz * u0 + vz * s;
          const bx = cx + ux * u1 + vx * s, bz = cz + uz * u1 + vz * s;
          face(ax, by0, az, bx, by0, bz, bx, by1, bz, ax, by1, az, lo, 1, hi);
        }
      };
      const box = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, colour: RGB) => {
        quadP(u0, v0, y0, u1, v0, y0, u1, v0, y1, u0, v0, y1, colour, 0.9);
        quadP(u1, v1, y0, u0, v1, y0, u0, v1, y1, u1, v1, y1, colour, 0.9);
        quadP(u1, v0, y0, u1, v1, y0, u1, v1, y1, u1, v0, y1, colour);
        quadP(u0, v1, y0, u0, v0, y0, u0, v0, y1, u0, v1, y1, colour);
        quadP(u0, v0, y1, u1, v0, y1, u1, v1, y1, u0, v1, y1, colour);
      };
      // Box with strictly outward normals on all five faces; optionally marks vertical walls for closedWall shadow clipping.
      const outwardBox = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, colour: RGB, closed = false) => {
        const start = pos.length / 3;
        quadP(u1, v0, y0, u0, v0, y0, u0, v0, y1, u1, v0, y1, colour, 0.9);
        quadP(u0, v1, y0, u1, v1, y0, u1, v1, y1, u0, v1, y1, colour, 0.9);
        quadP(u1, v1, y0, u1, v0, y0, u1, v0, y1, u1, v1, y1, colour);
        quadP(u0, v0, y0, u0, v1, y0, u0, v1, y1, u0, v0, y1, colour);
        if (closed) closedWallRanges?.push(start, pos.length / 3);
        quadP(u0, v0, y1, u0, v1, y1, u1, v1, y1, u1, v0, y1, colour);
      };
      const opening = (end: boolean, side: number, u: number, bottom: number, width: number, height: number, isDoor = false) => {
        const half = width / 2, t = isDoor ? 0.105 : 0.09;
        const trimStart = pos.length / 3;
        panel(end, side, u - half - t, u + half + t, bottom - t, bottom + height + t, trim, 0.035);
        nearPaint?.(trimStart);
        // The door or pane remains in the distant facade; only the raised trim leaves.
        panel(end, side, u - half, u + half, bottom, bottom + height, isDoor ? door : glass, 0.05);
        const sashStart = pos.length / 3;
        if (!isDoor) {
          if (style?.shutters) for (const sign of [-1, 1]) {
            const edge = u + sign * (half + t + 0.04);
            panel(end, side, Math.min(edge, edge + sign * width * 0.28), Math.max(edge, edge + sign * width * 0.28), bottom - 0.03, bottom + height + 0.03, rgb('#394548'), 0.045);
          }
          // In the small drawing buffer the 5 cm upright dwindles to a pixel. The horizontal sash still reads
          // from the road at delivery distance, so LOW keeps it with the perimeter and shutters.
          if (b.kind !== 'large' || !style) {
            if (!simpleWindows) panel(end, side, u - 0.025, u + 0.025, bottom, bottom + height, trim, 0.065);
            panel(end, side, u - half, u + half, bottom + height * 0.52, bottom + height * 0.52 + 0.035, trim, 0.065);
          }
        }
        nearPaint?.(sashStart);
      };
      // Blocks of one building stand wall to wall: an eave that hangs over would cut into the next block's roof.
      const over = b.shape === 'block' ? 0 : flat ? 0.20 : 0.30;
      const metalRoof = style?.roofMaterial === 'metal' || (!style && b.kind === 'barn');
      snowSign = metalRoof ? -1 : 1;
      const roofFace = (u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, shade = 1) => {
        quadP(u0, v0, h0, u1, v0, h0, u1, v1, h1, u0, v1, h1, roof, shade);
        if (metalRoof) {
          const seamStart = pos.length / 3;
          const seam: RGB = as([Math.min(1, roof[0] * 1.17 + 0.012), Math.min(1, roof[1] * 1.17 + 0.012), Math.min(1, roof[2] * 1.17 + 0.012)], ART_PART.roof);
          // Sparse standing seams read from the road without subpixel strips across every 0.5 m panel.
          const seamStep = u1 - u0 > 20 ? 2.4 : 1.5;
          for (let u = u0 + 0.65; u < u1 - 0.1; u += seamStep) {
            quadP(u, v0, h0 + 0.025, u + 0.035, v0, h0 + 0.025, u + 0.035, v1, h1 + 0.025, u, v1, h1 + 0.025, seam, shade);
          }
          nearPaint?.(seamStart);
        }
      };
      if (flat && arcade) {
        // The canopy roof stops at the eave. The high wall and roof
        // step back to the glass line, clear of the shop signs.
        const {left:a,right:b,depth} = arcade, z = W-depth;
        roofFace(-L,L,-W,z,r,r);
        roofFace(-L,a,z,W,r,r);
        roofFace(b,L,z,W,r,r);
        roofFace(a,b,z,W,e,e);
        panel(false,-1,-L,L,e,r,wall,0);
        for(const sign of [-1,1]) panel(true,sign,-W,W,e,r,wall,0);
        panel(false,1,-L,a,e,r,wall,0);
        panel(false,1,b,L,e,r,wall,0);
        panel(false,1,a,b,e,r,wall,-depth);
        quadP(a,W,e,a,z,e,a,z,r,a,W,r,wall);
        quadP(b,z,e,b,W,e,b,W,r,b,z,r,wall);
      } else if (flat) {
        roofFace(-L - over, L + over, -W - over, W + over, r, r);
        for (const side of [-1, 1]) {
          panel(false, side, -L - over, L + over, e, r, wall);
          panel(true, side, -W - over, W + over, e, r, wall);
        }
      } else if (shape === 'hip') {
        const [length,width] = fitted?.hipCover ?? [L,W];
        const inset = Math.min(length * 0.55, width);
        const drop = over * (r - e) / width;
        const overEnd = over * inset / width;
        const Le = length + overEnd, We = width + over, ye = e - drop;
        roofFace(-length + inset, length - inset, -We, 0, ye, r);
        roofFace(-length + inset, length - inset, 0, We, r, ye, 0.85);
        for (const side of [-1, 1]) {
          const tip = side * (length - inset);
          triP(side * Le, -We, ye, side * Le, We, ye, tip, 0, r, roof);
          triP(side * Le, -We, ye, tip, 0, r, tip, -We, ye, roof);
          triP(side * Le, We, ye, tip, We, ye, tip, 0, r, roof, 0.85);
        }
      } else if (shape === 'gambrel') {
        const bend = W * 0.62, h = e + (r - e) * 0.72;
        const drop = over * (h - e) / (W - bend);
        for (const side of [-1, 1]) {
          roofFace(-L - over, L + over, side * (W + over), side * bend, e - drop, h, side === 1 ? 0.85 : 1);
          roofFace(-L - over, L + over, side * bend, 0, h, r, side === 1 ? 0.85 : 1);
          const u = side * L;
          // The gable above the eave takes the end wall's paint, as the plain gable does.
          quadP(u, -W, e, u, W, e, u, bend, h, u, -bend, h, endWall(side));
          triP(u, -bend, h, u, bend, h, u, 0, r, endWall(side));
        }
      } else if (stepped) {
        // Two parallel shed roofs. Close the step with a wall above the lower roof.
        const drop = (low: number, high: number) => over * (high - low) / (2 * W);
        roofFace(-L - over, split, -W - over, W, upperEave - drop(upperEave, r), r);
        roofFace(split, L + over, -W - over, W, e - drop(e, lowerHigh), lowerHigh, 0.9);
        panel(false, -1, -L, split, e, upperEave, wall);
        panel(false, 1, -L, split, e, r, wall);
        panel(false, 1, split, L, e, lowerHigh, wall);
        quadP(-L, -W, e, -L, W, e, -L, W, r, -L, -W, upperEave, wall);
        triP(L, -W, e, L, W, e, L, W, lowerHigh, wall);
        quadP(split, -W, e, split, W, lowerHigh, split, W, r, split, -W, upperEave, wall);
        panel(false, 1, -L - over, split, r - 0.17, r, trim, 0.035);
        panel(false, 1, split, L + over, lowerHigh - 0.17, lowerHigh, trim, 0.035);
      } else if (shed) {
        const slope = (r - e) / (2 * W);
        roofFace(-L - over, L + over, -W - over, W, e - over * slope, r);
        panel(false, 1, -L, L, e, r, wall);
        const shedEndStart = pos.length / 3;
        shellEndP(L, -W, e, L, W, e, L, W, r, endWall(1));
        shellEndP(-L, W, e, -L, -W, e, -L, W, r, endWall(-1));
        closedWallRanges?.push(shedEndStart, pos.length / 3);
      } else {
        const gableStart = pos.length / 3;
        if (!storefront || sfSide !== 1) shellEndP(L, -W, e, L, W, e, L, 0, r, endWall(1));
        if (!storefront || sfSide !== -1) shellEndP(-L, W, e, -L, -W, e, -L, 0, r, endWall(-1));
        closedWallRanges?.push(gableStart, pos.length / 3);
        const drop = (over * (r - e)) / W;
        const roofU0 = storefront && sfSide === -1 ? -L : -L - over;
        const roofU1 = storefront && sfSide === 1 ? L : L + over;
        roofFace(roofU0, roofU1, -W - over, 0, e - drop, r);
        roofFace(roofU0, roofU1, W + over, 0, e - drop, r, 0.85);
        if (storefront) {
          // Stepped boomtown false-front parapet hiding the gable end behind it, capped at measured ridge height.
          const pD = 0.24, uIn = sfSide * (L - pD), uOut = sfSide * L;
          const uLo = Math.min(uIn, uOut), uHi = Math.max(uIn, uOut);
          const crownW = W * 0.34, capH = 0.12;
          const pCol = endWall(sfSide);
          outwardBox(uLo, uHi, -W, W, e, sfParapetH - capH, pCol, true);
          outwardBox(uLo, uHi, -crownW, crownW, sfParapetH - capH, r - capH, pCol, true);
          // Crisp parapet cap trim along shoulders and stepped crown.
          outwardBox(uLo - 0.04, uHi + 0.05, -W - 0.08, -crownW, sfParapetH - capH, sfParapetH, trim);
          outwardBox(uLo - 0.04, uHi + 0.05, crownW, W + 0.08, sfParapetH - capH, sfParapetH, trim);
          outwardBox(uLo - 0.04, uHi + 0.05, -crownW - 0.08, crownW + 0.08, r - capH, r, trim);
        }
        if (style?.solarSide && W >= 2.5 && L >= 2.5) {
          const side = style.solarSide;
          const row = (u0: number, u1: number, v0: number, v1: number, lift: number, colour: RGB) => {
            const h0 = r - (r - e) * v0 / W + lift, h1 = r - (r - e) * v1 / W + lift;
            quadP(u0, side * v0, h0, u1, side * v0, h0, u1, side * v1, h1, u0, side * v1, h1, colour);
          };
          const frame = rgb('#727a7d'), cell = rgb('#26394d');
          for (let column = 0; column < 4; column++) {
            const u = -2.18 + column * 1.10;
            for (const v of [W * 0.17, W * 0.53]) {
              row(u, u + 1.06, v, v + W * 0.32, 0.08, frame);
              row(u + 0.035, u + 1.025, v + 0.035, v + W * 0.32 - 0.035, 0.09, cell);
            }
          }
        }
      }
      if (fitted) {
        const fittings=(detail:Pick<Facade,'blocks'|'sheets'>)=>{
          for(const [u0,u1,v0,v1,h0,h1,tint] of detail.blocks ?? []) {
            outwardBox(u0,u1,v0,v1,h0,h1,as(rgb(tint),ART_PART.trim));
          }
          for(const [[a,b,c,d],tint] of detail.sheets ?? []) {
            quadP(...a,...b,...c,...d,as(rgb(tint),ART_PART.trim));
          }
        };
        if(fitted.lowerRoof)fittings(fitted.lowerRoof);
        // Keep both storeys when distant trim leaves the draw.
        const first=pos.length/3;
        if(!fitted.fixedPlatform)fittings(fitted);
        for (const [end,sign,lo,hi,bot,top,tint,offset] of fitted.panels) {
          panel(end,sign,lo,hi,bot,top,tint===null ? glass : as(rgb(tint),ART_PART.trim),offset);
        }
        for (const [end,sign,corners,tint,offset] of fitted.strokes) {
          const v=sign*((end ? L : W)+offset);
          const [a,b,c,d]=corners;
          const stroke=as(rgb(tint),ART_PART.trim);
          if (end) quadP(v,a[0],a[1],v,b[0],b[1],v,c[0],c[1],v,d[0],d[1],stroke);
          else quadP(a[0],v,a[1],b[0],v,b[1],c[0],v,c[1],d[0],v,d[1],stroke);
        }
        const recess=arcade && flat ? {heading:a,left:arcade.left,right:arcade.right,depth:arcade.depth} : undefined;
        spans?.set(b,{first:firstVertex,end:pos.length/3,base,...(recess ? {recess} : {})});
        if(fitted.fixedPlatform)fittings(fitted);
        nearPaint?.(first);
        this.clear.push(...clearBoxes(b,village,2.5));
        continue;
      }
      const home = style?.miniHome;
      if (home && style && b.kind==='house' && !b.shape && b.buildingId===undefined &&
          !storefront && L>=5 && W>=1.65 && e>=2.8 && (flat || shape==='gable')) {
        // The long wall carries the door. The gable facing the road can
        // have a picture window, a pair, a single pane or no window.
        const skirt=home.skirt ? rgb(home.skirt) : foundation;
        const side=style.front?.side ?? (bHash(2)>.5 ? 1 : -1);
        for (const face of [-1,1]) {
          panel(true,face,-W,W,foot,.64,skirt,.016);
          panel(false,face,-L,L,foot,.64,skirt,.016);
        }
        const sash=(end:boolean,face:number,u:number,width:number,height=1.08)=>{
          const middle=e-1.09, x=width/2, y=height/2;
          const first=pos.length/3;
          panel(end,face,u-x-.087,u+x+.087,middle-y-.087,middle+y+.087,trim,.037);
          nearPaint?.(first);
          panel(end,face,u-x,u+x,middle-y,middle+y,glass,.059);
          const detail=pos.length/3;
          if(width>1.54)for(const dir of [-1,1]) {
            const edge=u+dir*width*.176;
            panel(end,face,edge-.034,edge+.034,middle-y,middle+y,trim,.078);
          } else panel(end,face,u-x,u+x,middle-.027,middle+.027,trim,.078);
          if(end && style.shutters)for(const dir of [-1,1]){
            const edge=u+dir*(x+.194);
            panel(end,face,edge-.102,edge+.102,middle-y-.056,middle+y+.056,roof,.041);
          }
          nearPaint?.(detail);
        };
        if (home.panes===2) {
          for(const dir of [-1,1])sash(true,home.end,dir*.62,1);
        } else if (home.panes) sash(true,home.end,0,home.panes===3?2.28:1.07,1.26);
        const step=home.door*L;
        opening(false,side,step,.61,.92,1.94,true);
        for (const u of [-.77,-.34,.3,.72]) {
          if (Math.abs(u*L-step) > 1.69) sash(false,side,u*L,1.1);
        }
        for (const u of [-.72,.11,.64]) sash(false,-side,u*L,.87,.78);
        const first=pos.length/3;
        for(const dir of [-1,1]){
          panel(false,dir,-L,L,e-.101,e+.025,trim,.096);
          if (!flat) {
            const u=dir*(L+over+.018);
            for(const v of [-W,W])quadP(u,v,e-.13,u,v,e,u,0,r,u,0,r-.13,trim);
          }
        }
        // Thin clapboard lips and white corner strips break up the broad
        // side wall. Keep the windows in front of the siding.
        const lip=sameRole([wall[0]*.72,wall[1]*.72,wall[2]*.72],wall);
        for(let y=.86;y<e-.05;y+=.238){
          panel(true,home.end,-W,W,y,y+.025,lip,.015);
          panel(false,side,-L,L,y,y+.025,lip,.015);
        }
        for(const u of [-1,1]){
          panel(true,home.end,u*W-.068,u*W+.068,.63,e,trim,.032);
          panel(false,side,u*L-.068,u*L+.068,.63,e,trim,.032);
        }
        if(!flat && r-e>.45){
          const y=e+.19;
          panel(true,home.end,-.212,.212,y-.13,y+.13,trim,.026);
          for(const dy of [-.058,.035])panel(true,home.end,-.155,.155,y+dy,y+dy+.042,lip,.048);
        }
        panel(false,side,step-.325,step+.325,1.71,2.31,glass,.073);
        // Close off each tread down to the foundation on sloping sites.
        if (style.entrance==='small steps' || style.entrance==='deck'){
          const timber: RGB=[.34,.24,.16], deck=style.entrance==='deck';
          const tread=(u:number,width:number,start:number,end:number,top:number)=>{
            const a=side*(W+start),b=side*(W+end);
            box(u-width/2,u+width/2,Math.min(a,b),Math.max(a,b),foot,top,timber);
          };
          const depth=deck ? 1.56 : .85;
          tread(step,deck?3.3:1.46,.012,depth,.6);
          tread(step,1.39,depth,depth+.31,.4);
          tread(step,1.39,depth+.31,depth+.62,.2);
          if(deck){
            const railEnd=side*(W+depth);
            for(const d of [-1,1]){
              const u=step+d*1.62, v=side*(W+.02);
              panel(false,side,step+d*.74-.044,step+d*.74+.044,.59,1.56,timber,depth);
              panel(false,side,u-.045,u+.045,.59,1.56,timber,depth);
              for (const h of [.83,1.45]){
                panel(false,side,Math.min(u,step+d*.73),Math.max(u,step+d*.73),h,h+.095,timber,depth);
                quadP(u,v,h,u,railEnd,h,u,railEnd,h+.095,u,v,h+.095,timber);
              }
            }
          }
        }
        nearPaint?.(first);
        spans?.set(b,{first:firstVertex,end:pos.length/3,base});
        this.clear.push(...clearBoxes(b,village,2.5));
        continue;
      }
      const cornerStart = pos.length / 3;
      for (const side of [-1, 1]) {
        panel(false, side, -L, L, foot, Math.min(0.38, e * 0.15), foundation, 0.016);
        panel(true, side, -W, W, foot, Math.min(0.38, e * 0.15), foundation, 0.016);
        for (const corner of [-1, 1]) {
          const u = corner * L, v = corner * W;
          const cornerTop = storefront && corner === sfSide ? sfParapetH - 0.12 : e;
          panel(false, side, u - (corner === 1 ? 0.14 : 0), u + (corner === -1 ? 0.14 : 0), 0.38, cornerTop, trim, 0.04);
          panel(true, side, v - (corner === 1 ? 0.14 : 0), v + (corner === -1 ? 0.14 : 0), 0.38, storefront && side === sfSide ? sfParapetH - 0.12 : e, trim, 0.04);
        }
        // Fascia follows the measured roof slope, including both rake edges.
        const edgeHeight = flat ? r : shed && side === 1 ? r
          : shape === 'gambrel' ? e - over * ((r - e) * 0.72) / (W * 0.38)
          : e - over * (r - e) / (shed ? 2 * W : W);
        const fasciaU0 = storefront && sfSide === -1 ? -L : -(shape === 'hip' ? L + over * Math.min(L * 0.55, W) / W : L + over);
        const fasciaU1 = storefront && sfSide === 1 ? L : (shape === 'hip' ? L + over * Math.min(L * 0.55, W) / W : L + over);
        if (!stepped) panel(false, side, fasciaU0, fasciaU1, edgeHeight - 0.14, edgeHeight, trim, shed && side === 1 ? 0.01 : over + 0.01);
        if (!stepped && !flat && shape !== 'hip' && shape !== 'gambrel' && !(storefront && side === sfSide)) {
          const v = L + over + 0.01;
          const rake = (v0: number, v1: number, y0: number, y1: number) => quadP(side * v, v0, y0, side * v, v1, y1, side * v, v1, y1 - 0.14, side * v, v0, y0 - 0.14, trim);
          if (shed) rake(-W - over, W, e - over * (r - e) / (2 * W), r);
          else {
            const low = e - over * (r - e) / W;
            rake(-W - over, 0, low, r); rake(0, W + over, r, low);
          }
        }
      }
      nearPaint?.(cornerStart);
      // Shallow clapboard courses, kept behind openings and corner trim.
      // Muted bands suggest weathered shingles without adding a texture or draw call.
      if (style?.boardAndBatten || style?.metalCladding) {
        const claddingStart = pos.length / 3;
        for (const side of [-1, 1]) for (const end of [false, true]) {
          const span = end ? W : L;
          const base = end ? endWall(side) : wall;
          const raised: RGB = sameRole([base[0] * 1.15, base[1] * 1.14, base[2] * 1.12], base);
          const spacing = style.metalCladding ? (Math.max(L, W) > 10 ? 1.4 : 0.65) : 0.42;
          for (let u = -span + 0.28; u < span - 0.14; u += spacing) {
            const high = end && style.metalCladding && shape === 'gable' ? e + (r - e) * (1 - Math.abs(u) / W) - 0.06 : e;
            panel(end, side, u, u + 0.046, 0.38, high, raised, 0.022);
          }
        }
        nearPaint?.(claddingStart);
      } else if (!simpleSiding && (b.kind === 'house' || b.kind === 'barn')) {
        const course: RGB = sameRole([wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95], wall);
        const sides = style ? [style.front?.side ?? 1] : [-1, 1];
        for (let y = 0.65; y < e - 0.15; y += style ? 0.78 : b.kind === 'barn' ? 0.44 : 0.32) {
          // Spend siding detail on one long wall and one end wall. The other walls
          // keep their paint; this pays for porches and windows without more draw calls.
          for (const side of sides) {
            panel(false, side, -L + 0.14, L - 0.14, y, y + 0.018, course, 0.022);
            panel(true, side, -W + 0.14, W - 0.14, y, y + 0.018, course, 0.022);
          }
        }
      }
      if (b.kind === 'house') {
        const front = style?.front?.side ?? (bHash(2) > 0.5 ? 1 : -1);
        const frontEnd = style?.front?.end ?? false;
        const span = frontEnd ? W : L;
        const depth = frontEnd ? L : W;
        const tallFront = stepped && !!style?.windowWall && !frontEnd && front === 1;
        const deckHeight = tallFront ? 0.62 : 0.23;
        const garage = style?.attachedGarage;
        const garageSpan = garage ? (garage.end ? W : L) : 0;
        const garageDoors = garage?.doors ?? 1;
        const garageSingleW = garage ? Math.min(garage.width ?? (garageDoors === 2 ? 2.4 : 2.8), garageSpan * (garageDoors === 2 ? 0.38 : 0.65)) : 0;
        const garageGap = garageDoors === 2 ? 0.32 : 0;
        const garageTotalW = garage ? garageSingleW * garageDoors + garageGap : 0;
        const garageCenter = garage ? Math.max(-garageSpan + garageTotalW / 2 + 0.25,
          Math.min(garageSpan - garageTotalW / 2 - 0.25, garage.offset ?? (garageSpan > 3.5 ? garageSpan * 0.35 : 0))) : 0;
        const garageH = garage ? Math.min(2.2, e - 0.35) : 0;
        const hasGarage = !!garage && garageH > 1.2 && garageSingleW > 1.2;
        const dh = Math.min(2.05, e - 0.35), dw = Math.min(0.95, b.length * 0.22);
        let doorU = tallFront ? span * 0.57 : span > 4 ? -span * 0.25 : 0;
        let showDoor = dh > 1.1;
        if (showDoor && hasGarage && garage.end === frontEnd && garage.side === front) {
          const minGap = garageTotalW / 2 + dw / 2 + 0.4;
          if (Math.abs(doorU - garageCenter) < minGap) {
            const leftU = garageCenter - minGap;
            const rightU = garageCenter + minGap;
            const leftOk = leftU - dw / 2 >= -span + 0.25;
            const rightOk = rightU + dw / 2 <= span - 0.25;
            if (leftOk && (!rightOk || Math.abs(leftU - doorU) <= Math.abs(rightU - doorU))) doorU = leftU;
            else if (rightOk) doorU = rightU;
            else showDoor = false;
          }
        }
        const quadF = (au: number, av: number, ah: number, bu: number, bv: number, bh: number,
          cu: number, cv: number, ch: number, du: number, dv: number, dh: number, colour: RGB) =>
          frontEnd ? quadP(av, au, ah, bv, bu, bh, cv, cu, ch, dv, du, dh, colour)
            : quadP(au, av, ah, bu, bv, bh, cu, cv, ch, du, dv, dh, colour);
        const triF = (au: number, av: number, ah: number, bu: number, bv: number, bh: number,
          cu: number, cv: number, ch: number, colour: RGB) =>
          frontEnd ? triP(av, au, ah, bv, bu, bh, cv, cu, ch, colour)
            : triP(au, av, ah, bu, bv, bh, cu, cv, ch, colour);
        const frontBox = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, colour: RGB) => {
          if (frontEnd) box(v0, v1, u0, u1, y0, y1, colour);
          else box(u0, u1, v0, v1, y0, y1, colour);
        };
        if (showDoor && !storefront) opening(frontEnd, front, doorU, tallFront ? deckHeight : 0.22, dw, dh, true);
        if (storefront) {
          // Cantilevered front pent canopy across the full storefront width (no ground posts to float on slopes).
          const awnReach = 1.05, awnOver = 0.35;
          const awnTop = Math.min(e - 0.2, 3.25), awnEdge = awnTop - 0.42, awnSoffit = awnEdge - 0.13;
          const uWall = sfSide * L, uTip = sfSide * (L + awnReach);
          const uLoA = Math.min(uWall, uTip), uHiA = Math.max(uWall, uTip);
          const hLoA = sfSide === 1 ? awnTop : awnEdge, hHiA = sfSide === 1 ? awnEdge : awnTop;
          quadP(uLoA, -W - awnOver, hLoA, uLoA, W + awnOver, hLoA, uHiA, W + awnOver, hHiA, uHiA, -W - awnOver, hHiA, roof, 0.92);
          if (sfSide === 1) {
            quadP(uTip, W + awnOver, awnSoffit, uTip, -W - awnOver, awnSoffit, uTip, -W - awnOver, awnEdge, uTip, W + awnOver, awnEdge, trim);
          } else {
            quadP(uTip, -W - awnOver, awnSoffit, uTip, W + awnOver, awnSoffit, uTip, W + awnOver, awnEdge, uTip, -W - awnOver, awnEdge, trim);
          }
          quadP(uLoA, W + awnOver, awnSoffit, uLoA, -W - awnOver, awnSoffit, uHiA, -W - awnOver, awnSoffit, uHiA, W + awnOver, awnSoffit, trim, 0.78);
          quadP(uLoA, W + awnOver, awnSoffit, uHiA, W + awnOver, awnSoffit, uHiA, W + awnOver, hHiA, uLoA, W + awnOver, hLoA, trim, 0.9);
          quadP(uHiA, -W - awnOver, awnSoffit, uLoA, -W - awnOver, awnSoffit, uLoA, -W - awnOver, hLoA, uHiA, -W - awnOver, hHiA, trim, 0.9);
          if (!simpleSiding) {
            const pCourse: RGB = sameRole([endWall(sfSide)[0] * 0.94, endWall(sfSide)[1] * 0.94, endWall(sfSide)[2] * 0.94], endWall(sfSide));
            for (let y = awnTop + 0.35; y < sfParapetH - 0.22; y += 0.56) {
              panel(true, sfSide, -W + 0.14, W - 0.14, y, y + 0.02, pCourse, 0.022);
            }
          }
          // Left double entry door in door paint + grounded entry step, right white-framed display window.
          const doorCenter = sfSide * W * 0.44;
          const doorW = Math.min(2.15, W * 0.44), doorH = Math.min(2.28, awnSoffit - 0.30);
          const dHalf = doorW / 2, dBot = 0.22;
          const doorTrim: RGB = [door[0] * 0.85, door[1] * 0.85, door[2] * 0.85];
          panel(true, sfSide, doorCenter - dHalf - 0.11, doorCenter + dHalf + 0.11, dBot, dBot + doorH + 0.11, doorTrim, 0.036);
          panel(true, sfSide, doorCenter - dHalf, doorCenter + dHalf, dBot, dBot + doorH, door, 0.05);
          const sfDetailStart = pos.length / 3;
          const seamCol: RGB = [door[0] * 0.45, door[1] * 0.45, door[2] * 0.45];
          panel(true, sfSide, doorCenter - 0.025, doorCenter + 0.025, dBot, dBot + doorH, seamCol, 0.062);
          for (const frac of [-0.52, 0.28, 0.62]) {
            const lu = doorCenter + frac * dHalf;
            panel(true, sfSide, lu - 0.075, lu + 0.075, dBot + doorH * 0.46, dBot + doorH * 0.84, glass, 0.064);
          }
          nearPaint?.(sfDetailStart);
          const stepLo = Math.min(uWall, sfSide * (L + 0.55)), stepHi = Math.max(uWall, sfSide * (L + 0.55));
          outwardBox(stepLo, stepHi, doorCenter - dHalf - 0.14, doorCenter + dHalf + 0.14, foundationDepth(0.3), dBot, foundation);
          const winCenter = -sfSide * W * 0.34;
          const winW = Math.min(3.05, W * 0.60), winH = Math.min(1.88, awnSoffit - 0.72);
          const wHalf = winW / 2, wBot = 0.62;
          panel(true, sfSide, winCenter - wHalf - 0.14, winCenter + wHalf + 0.14, wBot - 0.16, wBot + winH + 0.14, trim, 0.036);
          panel(true, sfSide, winCenter - wHalf, winCenter + wHalf, wBot, wBot + winH, glass, 0.05);
          const transomY = wBot + winH * 0.30;
          panel(true, sfSide, winCenter - wHalf, winCenter + wHalf, transomY - 0.035, transomY + 0.045, trim, 0.065);
          const mullionStart = pos.length / 3;
          for (let i = 1; i <= 3; i++) {
            const mu = winCenter - wHalf + (i * winW) / 4;
            panel(true, sfSide, mu - 0.03, mu + 0.03, wBot, transomY, trim, 0.065);
          }
          nearPaint?.(mullionStart);
        }
        if (tallFront) {
          const wood = rgb('#ad8c69');
          // Off the upper wall's own plane (0.025), under the glass (0.05): the two would z-fight.
          panel(false, front, -L + 0.2, split - 0.18, deckHeight + 0.22, r - 0.32, wood, 0.035);
          const start = -L + 0.51, step = (split - 0.34 - start) / 4;
          for (let i = 0; i < 4; i++) {
            const u = start + i * step;
            panel(false, front, u, u + step - 0.11, deckHeight + 0.44, r - 0.54, glass, 0.05);
            panel(false, front, u, u + step - 0.11, 3.72, 3.8, trim, 0.065);
          }
        }
        const storeys = style?.storeys
          ? Math.max(1, Math.min(style.storeys, Math.floor(e / 1.8)))
          : Math.max(1, Math.min(3, Math.floor((e + 0.3) / 2.65)));
        const floor = e / storeys, wh = Math.min(1.25, floor * 0.43);
        const hitsGarage = (end: boolean, side: number, u: number, row: number) =>
          hasGarage && row === 0 && garage.end === end && garage.side === side &&
          Math.abs(u - garageCenter) < garageTotalW / 2 + 0.7;
        if (hasGarage) {
          const gCol = garage.door ? rgb(garage.door) : rgb('#e5e3db');
          const gSeam: RGB = [gCol[0] * 0.74, gCol[1] * 0.74, gCol[2] * 0.74];
          const centres = garageDoors === 2
            ? [garageCenter - (garageSingleW + garageGap) / 2, garageCenter + (garageSingleW + garageGap) / 2]
            : [garageCenter];
          for (const gu of centres) {
            const half = garageSingleW / 2;
            const trimStart = pos.length / 3;
            panel(garage.end, garage.side, gu - half - 0.1, gu + half + 0.1, 0.08, 0.12 + garageH + 0.1, trim, 0.035);
            nearPaint?.(trimStart);
            panel(garage.end, garage.side, gu - half, gu + half, 0.12, 0.12 + garageH, gCol, 0.05);
            const slatStart = pos.length / 3;
            for (let sy = 0.56; sy < 0.12 + garageH - 0.2; sy += 0.44) {
              panel(garage.end, garage.side, gu - half, gu + half, sy, sy + 0.024, gSeam, 0.06);
            }
            nearPaint?.(slatStart);
          }
        }
        const columns = storefront
          ? Math.max(1, Math.min(2, Math.floor((b.length - 3) / 4.5)))
          : style?.windowColumns ?? Math.max(1, Math.min(9, Math.floor((b.length - 1.5) / 2.7)));
        for (const side of [-1, 1]) for (let row = 0; row < storeys; row++) {
          const y = row * floor + Math.max(0.65, (floor - wh) * 0.48);
          for (let c = 0; c < columns; c++) {
            const u = -L + (c + 0.5) * b.length / columns;
            if (tallFront && side === front) continue;
            if (showDoor && !frontEnd && side === front && row === 0 && Math.abs(u - doorU) < 1.2) continue;
            if (hitsGarage(false, side, u, row)) continue;
            opening(false, side, u, y, Math.min(1.1, b.length / columns * 0.48), wh);
          }
        }
        for (const side of [-1, 1]) {
          if (storefront && side === sfSide) continue;
          if (W > 2) for (const v of [-W * 0.48, W * 0.48]) {
            if (!hitsGarage(true, side, v, 0) && !(showDoor && frontEnd && side === front && Math.abs(v - doorU) < 1.2)) {
              opening(true, side, v, 0.85, Math.min(0.95, W * 0.35), Math.min(1.2, e * 0.38));
            }
            if (style?.storeys && storeys >= 2 && frontEnd && side === front && e >= 4.2) {
              for (let row = 1; row < storeys; row++) {
                opening(true, side, v, row * floor + Math.max(0.65, (floor - wh) * 0.48), Math.min(0.95, W * 0.35), wh);
              }
            }
          }
          if ((shape === 'gable' || shape === 'gambrel') && r - e > 1.5) opening(true, side, 0, e + 0.25, 0.6, Math.min(0.7, (r - e) * 0.3));
        }
        const entrance = b.buildingId !== undefined || storefront ? 'none' : style?.entrance ?? (bHash(6) > 0.4 ? 'small steps' : 'none');
        if (showDoor && entrance !== 'none') {
          const steps = entrance === 'small steps';
          const entranceStart = pos.length / 3;
          const half = steps ? 0.85 : Math.min(span - 0.4, entrance === 'wrap-around' ? span * 0.85 : 2.5);
          const reach = steps ? 0.85 : 2.2;
          const v0 = front === 1 ? depth : -depth - reach, v1 = front === 1 ? depth + reach : -depth;
          let u0 = tallFront ? -span : Math.max(-span, doorU - half);
          let u1 = tallFront ? span : Math.min(span, doorU + half);
          if (hasGarage && garage.end === frontEnd && garage.side === front) {
            const gLo = garageCenter - garageTotalW / 2 - 0.15;
            const gHi = garageCenter + garageTotalW / 2 + 0.15;
            if (doorU < garageCenter) u1 = Math.min(u1, gLo);
            else u0 = Math.max(u0, gHi);
          }
          if (u1 - u0 >= 0.8) {
          const porchFoot = b.foundationGround === undefined ? -0.3 : foundationDepth(0.3);
          frontBox(u0, u1, v0, v1, tallFront ? deckHeight - 0.22 : porchFoot, deckHeight, steps ? foundation : rgb('#857c68'));
          const stepHalf = Math.min(0.65, (u1 - u0) / 2);
          const stepLo = Math.max(u0, Math.min(u1 - stepHalf * 2, doorU - stepHalf));
          const stepFoot = b.foundationGround === undefined ? -0.2 : foundationDepth(0.2);
          frontBox(stepLo, stepLo + stepHalf * 2, front * (depth + reach + 0.35) - 0.18, front * (depth + reach + 0.35) + 0.18, stepFoot, 0.1, foundation);
          const garageOnReturnWall = hasGarage && garage.end === !frontEnd && garage.side === -1;
          const returnDetached = hasGarage && garage.end === frontEnd && garage.side === front && doorU > garageCenter;
          if (entrance === 'wrap-around' && !garageOnReturnWall && !returnDetached) {
            frontBox(-span - 1.8, -span, -depth, depth + (front === 1 ? reach : 0), porchFoot, 0.23, rgb('#857c68'));
          }
          if (entrance === 'deck') {
            const v = front * (depth + reach - 0.12);
            const spanW = u1 - u0;
            const posts = tallFront && spanW >= 1.2
              ? [u0 + 0.12, u0 + spanW / 3, u0 + (spanW * 2) / 3, u1 - 0.12]
              : [u0 + 0.12, u1 - 0.12];
            const top = deckHeight + 0.87;
            for (const u of posts) frontBox(u - 0.06, u + 0.06, v - 0.06, v + 0.06, tallFront ? foot : deckHeight, top, trim);
            frontBox(u0 + 0.12, u1 - 0.12, v - 0.045, v + 0.045, top - 0.08, top, trim);
            if (tallFront) {
              for (let u = u0 + 0.32; u < u1 - 0.2; u += 0.23) {
                frontBox(u - 0.018, u + 0.018, v - 0.023, v + 0.023, deckHeight, top, trim);
              }
              for (const u of [u0 + 0.12, u1 - 0.12]) {
                frontBox(u - 0.045, u + 0.045, Math.min(v, front * depth), Math.max(v, front * depth), top - 0.08, top, trim);
              }
            }
          }
          if (entrance === 'front porch' || entrance === 'wrap-around') {
            const top = Math.min(2.65, e - 0.22);
            for (const u of [u0 + 0.12, u1 - 0.12]) {
              const v = front * (depth + reach - 0.12);
              frontBox(u - 0.07, u + 0.07, v - 0.07, v + 0.07, 0.23, top, trim);
            }
            const roofPad = hasGarage && garage.end === frontEnd && garage.side === front ? 0 : 0.15;
            quadF(u0 - roofPad, front * depth, top + 0.23, u1 + roofPad, front * depth, top + 0.23, u1 + roofPad, front * (depth + reach + 0.15), top, u0 - roofPad, front * (depth + reach + 0.15), top, roof);
          }
          if (steps || entrance === 'deck') nearPaint?.(entranceStart);
          }
        }
        if (style?.dormer && !flat && !shed && shape !== 'hip' && span > 3) {
          const count = style.dormers ?? 1;
          const centres = count === 3 && L > 4.5 ? [-L * 0.54, 0, L * 0.54]
            : count === 2 && L > 3.2 ? [-L * 0.4, L * 0.4]
            : [0];
          const gambrel = shape === 'gambrel';
          const bend = W * 0.62, h = e + (r - e) * 0.72;
          // Sit gambrel dormers on the lower, steeper slope; other roofs keep the gable placement.
          const v = front * (gambrel ? W - (W - bend) * 0.22 : W * 0.58), d = Math.min(1.2, W * 0.28);
          const y = gambrel ? e + (h - e) * 0.22 : r - (r - e) * 0.58;
          const top = Math.min(r - 0.32, y + 1.25);
          if (!gambrel || top - y >= 0.5) {
            const peak = Math.min(r, top + 0.4);
            const roofV = (z: number) => {
              if (r <= e) return 0;
              if (gambrel) {
                return z >= h ? bend * Math.max(0, r - z) / (r - h) : bend + (W - bend) * Math.max(0, h - z) / (h - e);
              }
              return W * Math.max(0, r - z) / (r - e);
            };
            const vBack = front * Math.max(0, Math.min(Math.abs(v) - d, roofV(top)));
            const vPeak = front * Math.max(0, Math.min(Math.abs(v) - d, roofV(peak)));
            for (const cu of centres) {
              box(cu - 0.9, cu + 0.9, Math.min(v, vBack), Math.max(v, vBack), y - 0.15, top, wall);
              panel(false, front, cu - 0.65, cu + 0.65, y + 0.12, top - 0.12, trim, Math.abs(v) - W + 0.035);
              panel(false, front, cu - 0.48, cu + 0.48, y + 0.22, top - 0.21, glass, Math.abs(v) - W + 0.05);
              triP(cu - 1, v, top, cu + 1, v, top, cu, v, peak, wall);
              for (const side of [-1, 1]) quadP(cu + side, v + front * 0.15, top, cu + side, vBack, top, cu, vPeak, peak, cu, v + front * 0.15, peak, roof);
            }
          }
        }
        if (style?.satelliteDish) {
          const dishStart = pos.length / 3;
          const u = doorU + 1.4, v = front * (depth + 0.35), y = Math.min(e - 0.3, 2.5);
          frontBox(u - 0.035, u + 0.035, v - 0.04, v + 0.04, y - 0.5, y, foundation);
          const dish = rgb('#a3aaa9');
          for (let i = 0; i < 8; i++) {
            const a0 = i * Math.PI / 4, a1 = (i + 1) * Math.PI / 4;
            triF(u, v - front * 0.12, y, u + Math.cos(a0) * 0.38, v, y + Math.sin(a0) * 0.32, u + Math.cos(a1) * 0.38, v, y + Math.sin(a1) * 0.32, dish);
          }
          triF(u, v, y - 0.28, u + 0.04, v, y - 0.28, u, v + front * 0.4, y - 0.08, foundation);
          nearPaint?.(dishStart);
        }
        if (primary && (style?.chimney ?? (bHash(4) > 0.45)) && L > 3 && W > 2) {
          const u = L * 0.45, v = W * 0.3;
          const roofY = flat ? r : shed ? e + (r - e) * 0.65 : r - (r - e) * 0.3;
          box(u - 0.28, u + 0.28, v - 0.26, v + 0.26, roofY - 0.4, roofY + 1.05, [0.27, 0.18, 0.14]);
          box(u - 0.34, u + 0.34, v - 0.32, v + 0.32, roofY + 1.05, roofY + 1.16, foundation);
        }
      } else if (b.kind === 'barn') {
        const doorCount = style?.barnDoors ?? 1;
        const frontEnd = style?.barnDoors ? style.front?.end ?? true : true;
        const front = style?.barnDoors ? style.front?.side ?? 1 : 1;
        const span = frontEnd ? b.width : b.length;
        const stride = span / doorCount;
        const wide = Math.min(4.5, stride * (style?.barnDoors && frontEnd ? 0.25 : 0.55));
        const tall = Math.min(3.3, e - 0.2);
        for (let i = 0; i < doorCount && tall > 0.8; i++) {
          const u = stride * (i + 0.5) - span / 2;
          opening(frontEnd, front, u, 0.05, wide, tall, true);
          if (!style?.barnDoors || wide > 2) panel(frontEnd, front, u - 0.035, u + 0.035, 0.05, tall, trim, 0.067);
          panel(frontEnd, front, u - wide * 0.65, u + wide * 0.65, tall + 0.2, tall + 0.28, foundation, 0.07);
        }
        for (const side of [-1, 1]) {
          if (!frontEnd && side === front) continue;
          for (const u of [-L * 0.55, L * 0.55]) if (e > 2.2) opening(false, side, u, e * 0.5, 0.7, 0.65);
        }
      } else if (b.kind === 'large' && style && b.shape !== 'block') {
        // Low apartments and village shops need a readable rhythm of doors and windows too. A block is one part of a
        // large mapped hall (big_buildings.py: plants, malls, arenas; some over 60 m high): it keeps the plain end door below.
        const rows = Math.max(1, Math.min(3, Math.floor((e + 0.3) / 2.65)));
        const floor = e / rows;
        // 2.3 m takes one window with its trim and shutters.
        const columns = Math.max(1, Math.min(style.windowColumns ?? 8, Math.floor(b.length / (style.windowColumns ? 2.3 : 4.2))));
        for (const side of [-1, 1]) for (let row = 0; row < rows; row++) {
          for (let c = 0; c < columns; c++) {
            const u = -L + (c + 0.5) * b.length / columns;
            if (row === 0 && c % 4 === 1) opening(false, side, u, 0.18, 0.95, Math.min(2.05, floor - 0.3), true);
            else opening(false, side, u, row * floor + 0.8, 1.25, Math.min(1.2, floor - 1));
          }
        }
        for (const side of [-1, 1]) for (const v of [-W * 0.5, W * 0.5]) {
          if (e > 2) opening(true, side, v, 0.85, 1.2, Math.min(1.2, e - 1.1));
        }
      } else if (e > 1.3) {
        const end = style?.front?.end ?? true;
        const side = style?.front?.side ?? (bHash(1) > 0.5 ? 1 : -1);
        const span = end ? b.width : b.length;
        // A short wall takes fewer doors: each needs 1.5 m, so the row clears its neighbours and the corner boards.
        const doors = Math.max(1, Math.min(style?.rollUpDoors ?? 1, Math.floor(span / 1.5)));
        const stride = span / doors;
        const width = doors > 1 ? Math.min(stride * 0.8, 4.2)
          : style?.rollUpDoor ? Math.min(span * 0.72, 4.8) : Math.min(span * 0.45, b.kind === 'large' ? 3 : 1.15);
        // A row of bays on a tall hall has tall doors. A single door keeps its size.
        const height = Math.min(style?.rollUpDoor ? (doors > 1 ? Math.max(2.4, Math.min(3.6, e * 0.8)) : 2.4) : 2.2, e - 0.25);
        for (let d = 0; d < doors; d++) {
          const c = (d - (doors - 1) / 2) * stride;
          opening(end, side, c, 0.12, width, height, true);
          if (style?.rollUpDoor) {
            const slatStart = pos.length / 3;
            // Each door of a row has half as many slat lines, so a row of bays stays cheap on a phone.
            for (let y = 0.43; y < height; y += doors > 1 ? 0.62 : 0.31) {
              panel(end, side, c - width / 2, c + width / 2, y, y + 0.019, door, 0.06);
              panel(end, side, c - width / 2, c + width / 2, y + 0.019, y + 0.033, [door[0] * 0.7, door[1] * 0.7, door[2] * 0.7], 0.061);
            }
            nearPaint?.(slatStart);
          }
          if (style?.doorWindows && height > 1.5) {
            const pane = width / 5, paneStart = pos.length / 3;
            for (let i = 0; i < 5; i++) {
              const u = c + (i - 2) * pane;
              panel(end, side, u - pane * 0.39, u + pane * 0.39, height - 0.47, height - 0.15, glass, 0.07);
            }
            if (doors > 1) nearPaint?.(paneStart);
          }
        }
      }
      if (primary && style?.silo && style.siloPosition) {
        const site = b.site ?? b, angle = site.axisDeg * Math.PI / 180;
        const sx = site.x - village[0], sz = village[1] - site.y;
        const sa = Math.sin(angle), ca = Math.cos(angle);
        const sX = (u: number, v: number) => sx + sa * u + ca * v;
        const sZ = (u: number, v: number) => sz - ca * u + sa * v;
        const { u, v, diameter, height } = style.siloPosition;
        const radius = diameter / 2, cap = height - 2;
        const concrete = rgb('#c3c5bf'), red = rgb('#a04438'), white = rgb('#e2e1d8');
        const segments = 16;
        const siloFoot = base + foundationDepth(1);
        const topX = sX(u, v), topZ = sZ(u, v), topY = base + height;
        for (let i = 0; i < segments; i++) {
          const a0 = i * Math.PI * 2 / segments, a1 = (i + 1) * Math.PI * 2 / segments;
          const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
          const x0 = sX(u + c0 * radius, v + s0 * radius), z0 = sZ(u + c0 * radius, v + s0 * radius);
          const x1 = sX(u + c1 * radius, v + s1 * radius), z1 = sZ(u + c1 * radius, v + s1 * radius);
          quadN(x0, siloFoot, z0, x1, siloFoot, z1, x1, base + cap, z1, x0, base + cap, z0, concrete, 0.83 + 0.17 * c0);
          const colour = i % 2 === 0 ? red : white;
          // Three latitude bands form a rounded striped dome, 14 m total height.
          for (let j = 0; j < 3; j++) {
            const t0 = j * Math.PI / 6, t1 = (j + 1) * Math.PI / 6;
            const r0 = radius * Math.cos(t0), y0 = base + (cap + 2 * Math.sin(t0));
            const p0x = sX(u + c0 * r0, v + s0 * r0), p0z = sZ(u + c0 * r0, v + s0 * r0);
            const p1x = sX(u + c1 * r0, v + s1 * r0), p1z = sZ(u + c1 * r0, v + s1 * r0);
            if (j === 2) triN(p0x, y0, p0z, p1x, y0, p1z, topX, topY, topZ, colour);
            else {
              const r1 = radius * Math.cos(t1), y1 = base + (cap + 2 * Math.sin(t1));
              quadN(p0x, y0, p0z, p1x, y0, p1z,
                sX(u + c1 * r1, v + s1 * r1), y1, sZ(u + c1 * r1, v + s1 * r1),
                sX(u + c0 * r1, v + s0 * r1), y1, sZ(u + c0 * r1, v + s0 * r1), colour);
            }
          }
        }
        const x0 = sX(u - radius - 1, v - radius - 1), z0 = sZ(u - radius - 1, v - radius - 1);
        const x1 = sX(u + radius + 1, v + radius + 1), z1 = sZ(u + radius + 1, v + radius + 1);
        const x2 = sX(u - radius - 1, v + radius + 1), z2 = sZ(u - radius - 1, v + radius + 1);
        const x3 = sX(u + radius + 1, v - radius - 1), z3 = sZ(u + radius + 1, v - radius - 1);
        this.clear.push([Math.min(x0, x1, x2, x3), Math.min(z0, z1, z2, z3), Math.max(x0, x1, x2, x3), Math.max(z0, z1, z2, z3)]);
      }
      spans?.set(b, { first:firstVertex, end:pos.length / 3, base });
      this.clear.push(...clearBoxes(b, village, 2.5));
    }
    // Hand-built roofs and park props share the ordinary building draws and their water reflection.
    if (details) {
      for (const value of details.pos) pos.push(value);
      for (const value of details.col) col.push(value);
      if (part) for (let i = details.pos.length / 3; i > 0; i--) part.push(ART_PART.other);
    }
    this.triangles = pos.length / 9;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // The LOW paint stays in linear light. A normalized byte retains the ramp at a quarter of the colour bandwidth.
    if (low) {
      const bytes = new Uint8Array(col.length);
      for (let i = 0; i < col.length; i++) {
        const v = col[i];
        bytes[i] = Math.round(255 * (v < 0 ? 0 : v > 1 ? 1 : v));
      }
      geo.setAttribute('color', new THREE.BufferAttribute(bytes, 3, true));
    } else {
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    }
    if (part) geo.setAttribute('artPart', new THREE.BufferAttribute(Uint8Array.from(part), 1));
    geo.computeVertexNormals();
    if (low) {
      const normals = geo.getAttribute('normal').array;
      const packed = new Int8Array(normals.length);
      for (let i = 0; i < normals.length; i++) packed[i] = Math.round(normals[i] * 127);
      geo.setAttribute('normal', new THREE.BufferAttribute(packed, 3, true));
    }
    this.mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    artTag(this.mesh.material as THREE.MeshLambertMaterial, 'building');
    if (winter && snowHeight) {
      const heights = new Float32Array(pos.length / 3);
      heights.set(snowHeight);
      if (details?.snowHeight && details.snowHeight.length === details.pos.length / 3) {
        heights.set(details.snowHeight, snowHeight.length);
      }
      geo.setAttribute('snowHeight', new THREE.BufferAttribute(heights, 1));
      snowRoof(this.mesh.material as THREE.MeshLambertMaterial, winter);
    }
    if (closedWallRanges && sunDir) {
      // The world-space mesh and the directional sun stay fixed for this load. Each marked flat face
      // gets one depth decision. The shadow camera follows the driver along this same sun direction.
      const normals = geo.getAttribute('normal');
      const wall = new Uint8Array(normals.count);
      for (let r = 0; r < closedWallRanges.length; r += 2) {
        for (let i = closedWallRanges[r]; i < closedWallRanges[r + 1]; i += 3) {
          const facing = normals.getX(i) * sunDir.x + normals.getY(i) * sunDir.y + normals.getZ(i) * sunDir.z;
          wall.fill(facing > 0 ? 2 : 1, i, i + 3);
        }
      }
      geo.setAttribute('closedWall', new THREE.BufferAttribute(wall, 1));
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      depth.onBeforeCompile = shader => {
        // Zero is an open surface, one is a back face, and two faces the sun. Clip only the last case.
        shader.vertexShader = 'attribute float closedWall;\n' + shader.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\nif (closedWall > 1.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
      };
      this.mesh.customDepthMaterial = depth;
    }
    if (facadeRanges) streamFacadeDetail(this.mesh, facadeRanges, simpleSiding ? undefined : fullDetailCells);
    this.mesh.frustumCulled = false;
  }
}
