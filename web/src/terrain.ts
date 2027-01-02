import {RoadCuts,CUT_ATLAS_PAGES,inMask,maskTouches,type RoadCutSource} from './road-cuts';
import type { Paved } from './paved';
import type { NightShading } from './night';
import type {HistoryBridgeApproaches} from './eras/history-approaches';
import type {EraRoadRestore} from './eras/era-road-restore';
import type { EarlyRead } from './boot-tasks';
import { summerCanopy, summerGround } from './hawkesbury-summer';
import { CART_TERRAIN_FRAG, CART_WATER_MASK_FRAG } from './eras/cart-shaders';
import * as THREE from 'three';
import {STUNT_TERRAIN_FRAG} from './stunt-ground-style';
import { eraRoadField } from './era';
import { weatherTerrainFragment } from './weather-surfaces';
import { MIRROR_TERRAIN_VERT, TERRAIN_FRAG, TERRAIN_VERT, WATER_MASK_FRAG } from './shaders';
import { readFile } from './store';
import { terrainPixels } from './terrain-png';
import { updateCoastView } from './coast-view';
import { coastRecessUniforms, quarryGypsumFill, QUARRY_GRAVEL_FILL, RECESSES, type RockSite } from './coast-site';
import { BROOK_SAMPLE, brookBlend, brookDistance, brookField, Streams } from './streams';
import { GroundCover, type GroundMeta, clearsGroundTrees } from './ground-cover';
import { WATER_COVER_CLASS, isSeaHeight } from './water-bounds';
import type { GroundRay } from './sun-seeker-rules';

export interface Manifest {
  area?: { id: string; name: string };
  origin: [number, number];
  size: number;
  tile: number;
  height: { scale: number; offset: number; min?: number; max?: number }; // encoded ground bounds, metres; absent in older bakes
  canopy: { scale: number };
  seaFloor: number;
  /** The box with fine terrain and road data, EPSG:2961 [xmin, ymin, xmax, ymax]. */
  mid?: [number, number, number, number];
  /** Optional adjoining playable rectangle, already inset from the terrain edge. */
  playableExtension?: [number, number, number, number];
  village: [number, number];
  levels: Record<string, string[]>;
  cover: { file: string; xmin: number; ymin: number; xmax: number; ymax: number; res: number; ground?:GroundMeta; classes?:Record<string,string> };
  roads?: { file: string; levels: Record<string, string[]>; encoding: { distance: number; halfWidth: number; signed?: boolean; zero?: number } };
  trees?: { level: number; record: number; tiles: string[]; count: number };
  buildings?: { file: string; count: number };
  buildingStyles?: { file: string; count: number };
  stockpiles?: { file: string; count: number };
  props?: { file: string; mailboxes: number; poles: number };
  streams?: { file: string; count: number; culverts: number; km: number };
  /** Open NSTDB designated pavement class tiles (pipeline/32_bake_paved.py); absent until installed. */
  paved?: { file: string; tiles: number; source: string };
}

/** What is under a point: ground height (metres, with exaggeration), tree or roof height, and the nearest road. */
export interface Surface {
  ground: number;
  canopy: number;
  roadDist: number;     // metres to the nearest road centreline; 99 when no road is near
  roadSigned?: number;  // signed metres to the nearest road centreline when encoded; absent when no road is near
  halfWidth: number;    // half of that road's driving surface
  kind: number;         // 0 none, 1 highway, 2 paved, 3 gravel, 4 track, 5 rail trail
  bridge: boolean;
  washboard: boolean;   // a road shaken into ridges
  gravel?: boolean;     // a gravel driveway or pad: a track (4) carrying the gravel bit; drives as gravel. Absent otherwise
  rough?: boolean;      // a rough stretch of gravel or track (rough-roads.ts: bit 128): more and deeper holes, puddles. Absent otherwise
  brook: number;        // metres from the edge of a brook's water: negative in the water; 99 when none is near
  /** True only when an accepted hand-built deck supplies the driving surface. */
  deck?: boolean;
  /** That deck is a public road bridge or its approach: driving help stays on (a wharf or a slip ramp turns it off). */
  roadDeck?: boolean;
  /** The kind of the road that deck carries, for the touch speed limit (a concrete deck's own kind is a works surface). */
  deckRoadKind?: number;
  water?: boolean;     // mapped inland water; its LiDAR return is the surface, not a measured bed
  waterLimit?: number; // drawn water/return height plus contact tolerance; airborne bodies above it stay dry
  lotAsphalt?: boolean; // off-road paved lot contact
  lotGravel?: boolean;  // off-road mapped gravel lot contact
  mineral?: boolean;  // confirmed class 6 or authored quarry paint; never a road, grading or collision
  level: number;        // detail level the answer came from
}

const T = 256;          // intervals per tile; a tile has 257 samples per side
const S = T + 1;
const MAX_LOADS = 6;
const BURST_DISTANCE = 150;
// The two budgets are wall-time caps: a paused or burst update builds tiles until it has used its budget (always at least
// one). They were set as six and three builds of about 8 ms (p90 9-11 ms), measured before the normal-map change (#81)
// made a build cheaper. In a driving capture of Nov 2026 (Apple M1 Pro, two runs per view), no whole terrain.update
// (builds included) took longer than 7.1 ms with desktop detail or 12.5 ms with phone detail. With desktop detail that
// is below the old 8 ms, so each cap now holds more builds there. The dev server keeps the last and the longest single
// build in terrain.lastBuildMs and terrain.maxBuildMs, and counts timed builds in terrain.buildCount.
// Behind the title or while paused.
const PAUSED_BUILD_BUDGET_MS = 48;
// After a jump: short, so the coarse-land wait does not stretch.
const BURST_BUILD_BUDGET_MS = 24;
// A real-paced 1.2 km return needs about 86 spare tiles.
// Measured wanted land + 96 spares stays below the former 500-record bound.
const SPARE_CAP = 96;
const TILE_GRACE = 600, EVICT_INTERVAL = 30;
// At most two background reads (land outside the view, beyond lazyRange) at once. They start only on slots the view
// left free; decoded background tiles still hold a slot until they are built (last, one or more per frame).
const BACKGROUND_LOADS = 2;
// Maximum encoded ground metres across every tile of the baked areas (tiles baked 11-14 Nov 2026, scanned 16 Nov; rounded up to a metre).
// These maps share their wide terrain. Unknown maps use the full manifest encoding range.
const BAKED_HEIGHT_MAX: Readonly<Record<string, number>> = {
  mabou: 431, judique: 431, porthood: 431, glencoe: 431, cansocauseway: 330, pointtupper: 330, westbay: 330,
};
const segFor = (level: number) => (level >= 7 ? 128 : 64);   // mesh intervals per tile

class Tile {
  contactId=0;contactFrame=-1;contactPart=-1;walkFrame=-1;walkPart=-2;walkCoverageSerial=-1;walkCoveragePart=-2;
  ready = false;
  failed = false;
  tries = 0;
  retryAt = 0;      // a failed tile is asked for again after this time (ms)
  loading = false;
  lastUsed = 0;
  countedFrame = -1;
  wanted = -1;     // last frame that requested this tile, including the mirror
  prio = 0;
  /** Read only for the background (see Terrain.lazyRange); cleared once the view wants it or it is built. */
  background = false;
  backgroundFrame = -1;
  mesh: THREE.Mesh | null = null;
  mirror: { geometry: THREE.BufferGeometry; material: THREE.ShaderMaterial } | null = null;
  mask: THREE.Mesh | null = null;
  siteChanges: Map<Site,Uint8Array> | null = null;
  ground: Float32Array | null = null;
  canopy: Float32Array | null = null;
  contactCanopy: Float32Array | null = null;
  road: Uint8ClampedArray | null = null;   // RGBA: distance, half width, kind, visual gravel coverage
  brook: Uint8Array | null = null;         // RGBA: vector to the centre line (x, z), half width, direction of flow (see streams.ts)
  roadCutRevision=-1;
  quadSea = [false, false, false, false];
  box = new THREE.Box3();
  constructor(readonly level: number, readonly i: number, readonly j: number, readonly size: number,
    readonly x0: number, readonly z0: number) {}
}

interface DecodedTile { tile: Tile; px: Uint8ClampedArray; bakedRoad: Uint8ClampedArray | null }

interface Grid { index: THREE.BufferAttribute; uvs: THREE.BufferAttribute }
/** One reused record of a tile's main-view state while the mirror draws. Empty between mirror passes. */
interface MirrorSave { tile: Tile | null; mesh: THREE.Mesh | null; visible: boolean; hide: THREE.Vector4; geometry: THREE.BufferGeometry | null; material: THREE.Material | THREE.Material[] | null }
type MirrorHeld = { [K in keyof MirrorSave]: NonNullable<MirrorSave[K]> };

async function readPng(base: string, path: string): Promise<Uint8ClampedArray> {
  return terrainPixels(await readFile(base, path));
}

async function readDirectPng(base: string, path: string): Promise<Uint8ClampedArray> {
  return terrainPixels(await readFile(base, path, true));
}

/** The land cover picture. Its bytes are numbers (see tCover), so it must never go through a colour conversion. */
export type CoverImage = HTMLImageElement | ImageBitmap;

/**
 * True in Safari and in every browser on an iPhone or iPad. All of them run WebKit, and WebKit gives this vendor name.
 * WebKit decodes createImageBitmap on the page's main thread. There a bitmap costs more time than it saves.
 */
const appleWebKit = (): boolean => typeof navigator !== 'undefined' && navigator?.vendor === 'Apple Computer, Inc.';

/**
 * The land cover file as a bitmap, or null when this browser cannot be trusted with the numbers.
 * Edge and Chrome decode it off the main thread. WebKit does not, so it never gets here (see appleWebKit).
 * WebGL ignores a texture's flip, premultiply and colour settings for a bitmap, so the options here must do that work.
 * A browser reads each option it knows. One that skips either could change the colours, so its bitmap is not used.
 */
async function coverBitmap(file: Blob): Promise<ImageBitmap | null> {
  const read = new Set<string>();
  const options: ImageBitmapOptions = {
    get colorSpaceConversion() { read.add('colour'); return 'none' as const; },
    get premultiplyAlpha() { read.add('alpha'); return 'none' as const; },
  };
  try {
    const bitmap = await createImageBitmap(file, options);
    if (read.size === 2) return bitmap;
    bitmap.close();
  } catch { /* too big for this browser, or options it refuses: the <img> does the work */ }
  return null;
}

/** The land cover file as an <img>, and as a bitmap when that gives the same picture. An <img> decodes on first use. */
async function coverImages(file: Blob): Promise<{ element: HTMLImageElement; bitmap: ImageBitmap | null }> {
  const url = URL.createObjectURL(file), decoding = coverBitmap(file);   // it never rejects
  try {
    const [element, bitmap] = await Promise.all([new THREE.ImageLoader().loadAsync(url), decoding]);
    if (!bitmap || bitmap.width === element.width && bitmap.height === element.height) return { element, bitmap };
    bitmap.close();
    return { element, bitmap: null };
  } catch (error) {
    void decoding.then((bitmap) => bitmap?.close());   // the <img> failed: nobody will use the bitmap, now or when it comes
    throw error;
  } finally { URL.revokeObjectURL(url); }
}

/** Source descriptor for a fine tile borrowed from an adjoining baked area across a crossing line. */
export interface NeighbourTileSource {
  readonly base: string;
  readonly level: number;
  readonly i: number;
  readonly j: number;
  readonly hasRoad: boolean;
  readonly heightScale: number;
  readonly heightOffset: number;
  readonly canopyScale: number;
  readonly roadDistanceScale: number;
  readonly roadHalfWidthScale: number;
  readonly roadZero: number;
}

export interface SiteSurface {
  dist: number; half: number; kind: number; coverage?: number;
  /** A town curb ends the asphalt without a gravel shoulder. Only affects the drawn road. */
  curb?: boolean;
  /** Half the sample diagonal, in metres, at Judique highway junctions. */
  trackShoulder?: number;
  wornAsphalt?: boolean;
  /** Linear brightness of the surveyed pavement. Drawing only. */
  asphaltTone?: number;
  /** Original residential segment, before moving and resurfacing it. */
  bakedStreetKind?: 2 | 3 | 4;
  bakedStreetDistance?: number;
  /** Beyond the new edge and shoulder, touch only samples of the old street. */
  matchBakedOnly?: boolean;
  gravelDrive?: boolean;
  /** Reclassify a mapped gravel sample without moving the centre line or changing its width. */
  paveGravel?: boolean;
  /** Mark a mapped gravel road or track sample rough (bit 128). Its distance, width and kind stay as baked. */
  rough?: boolean;
  /** Replace an existing baked road sample (or clear it to grass with kind 0) inside a redeveloped site. */
  replaceRoad?: boolean;
  /** Signed lateral distance in metres (negative left, positive right) for replaceRoad samples. */
  signedDist?: number;
  /** Leave highway asphalt plain (bit 64) for custom lane markings on replaceRoad samples. */
  plainPaint?: boolean;
}

// Local metres from the Judique village origin. Restrict to plain kind 2
// samples so neither gravel branches nor custom corners change finish.
const wornSections = [
  [11438, 6186, 12388, 7491], // Glendale Mountain
  [2020, -3513, 2245, -2442], // Gussieville
  [13275, 10088, 14156, 10724], // Riverside beyond the highway turn
  [827, -4815, 1675, -4307],  // Rear Intervale, village to the field
  [2206, -5388, 2406, -5220], // cracked bend beside the brook
] as const;

/** The rough bit on a road sample's flag byte. Only gravel roads (3) and tracks (4) without a high bit carry it. */
export const ROUGH_BIT = 128;

/**
 * A hand-built place that changes the ground under it: graded pads, and surfaces painted through the road field
 * (kind 8 yard gravel, 9 concrete, 10 packed sand), so the picture and the wheels agree. Add before the first tile loads.
 */
export interface Site extends RoadCutSource {
  /** False skips blank fields; painted overlays allocate only when two samples resolve their width. */
  roadField?:boolean|'painted';
  /** False when the site supplies contacts and deck paint only, without grading or painting terrain samples. */
  samplesTerrain?: false;
  /** World box [x0, z0, x1, z1] outside which the site changes nothing. */
  box: [number, number, number, number];
  /** Occupied footprints for new sites when the query box covers disconnected spans. */
  sitingBoxes?: readonly (readonly [number, number, number, number])[];
  /** Restrict tile construction for a site with separated footprints inside its world box. */
  affectsTile?(x: number, z: number, size: number, level: number): boolean;
  /** Load survey data before building a tile that this site can grade. */
  prepareTile?(tile: { level: number; x0: number; z0: number; size: number }): Promise<void> | undefined;
  /** True ground height in metres, given the surveyed one. */
  height(x: number, z: number, surveyed: number, level?:number): number;
  /** The surface at a point: metres from an imaginary centre line, half width in metres, and kind. */
  surface(x: number, z: number,ground?:number,level?:number): SiteSurface | null;
  /** Kind 11 is visual gravel in the unused road alpha channel; RGB driving data stays untouched. */
  visualGravel?: boolean;
  /** Metres per sample of the coarsest tile this site is part of. A tile with no baked road field gets its own 257 x 257 texture
   *  only because a site overlaps it, so a site too small to show on coarse tiles names the limit and costs them nothing.
   *  Coarser tiles leave the site out of build() (height, clearCanopy, paint and the road-canopy fade under it; its `clear`
   *  boxes still apply), so only a site that keeps the surveyed height may set it. */
  maxTexel?: number;
  /** Use native one-metre samples only in these fine-tile cells. */
  /** Keep surveyed height and driving metadata on mapped roads, tracks and trails. */
  preserveRoads?: boolean;
  /** Tiles that overlap this site compile the AIRPORT runway-marking shader code; no other tile changes. */
  airportMarkings?: boolean;
  /** Local changed ground may use the visible mesh for physical wheel contact. */
  contactMesh?(x:number,z:number):number;
  /** Exact oriented clearing, avoiding oversized axis-aligned clearance boxes. */
  clearCanopy?(x:number,z:number,level?:number):boolean;
  /** Packed earth, loose gravel, native grass, and opacity; visual bytes only. */
  visualStyle?(x:number,z:number,target:Uint8Array,index:number,level?:number):void;
  visualStyleLevels?:readonly number[];
  /** Exact visible cap of a filled structure. There is no route beneath this ground. */
  groundHeight?(x:number,z:number):number|null;
  /** Driving metadata is applied only when this same deck supplies the contact surface. */
  deckDriving?: {kind:number;halfWidth:number;washboard?:boolean;road?:boolean;roadKind?:number} | ((x:number,z:number) => {kind:number;halfWidth:number});
  /** An exact route contact provider. It must select only a surface reachable from this caller height. */
  deckContactHeight?(x:number,z:number,referenceY?:number):number|null;
  /** Suppress road paint on bare earth beneath the structural span, while keeping the driving kind. */
  deckMask?(x:number,z:number,kind:number):boolean;
  /** Remove the averaged canopy hull over a deck corridor, without changing bare-earth contact. */
  deckClear?(x:number,z:number,pad:number):boolean;
  /** deckClear's answer at every point of a grid (xs and zs ascending; row b, column a at index b * xs.length + a), or
   *  null when no point is cleared. It must match deckClear point for point; it only skips points no corridor reaches. */
  deckClearGrid?(xs:Float64Array,zs:Float64Array,pad:number):Uint8Array|null;
  /** The site only repaints flags on roads that already exist. Its box is not a clearing, so lots, props and animals may use it. */
  roadPaint?: boolean;
  /** True water elevation for a mapped inland pool; null outside its polygon. */
  waterLevel?(x:number,z:number):number|null;
  /** Optional exact deck on top of the land. The callback samples land only, without any decks. `ceiling` is the highest
   *  surface the caller may step onto: its reference height + 0.25 (withDeck asks only with a reference). */
  deckHeight?(x: number, z: number, ground: (x: number, z: number) => number | null, ceiling?: number): number | null;
}

/** Site boxes that placement must avoid. Sites that only repaint existing roads are left out. A site spread over many
 *  places (the bridges: one query box over the whole area) gives its own footprints (sitingBoxes) instead of its box. */
export function placeBoxes(sites: readonly Site[]): (readonly [number, number, number, number])[] {
  return sites.filter(s => !s.roadPaint).flatMap(s => s.sitingBoxes ?? [s.box]);
}

/** The road texture and the tyre field can share a tile buffer. A side mask follows only
 * buffers that have a curb. No new contact bits, textures or work on other roads. */
// One byte per street sample. The low bit removes the shoulder.
// The remaining bits store the linear pavement tone in steps of 1/255.
const streetPaint = new WeakMap<ArrayBufferLike, Uint8Array>();

// A wider junction replaces the texels that the spur uses to
// interpolate its last metre. Save just those samples for this tile.
// The key is the road array that Terrain keeps until the tile retires.
const unpavedCorners = new WeakMap<Uint8ClampedArray, Map<number, number>>();

/** Apply a runtime field sample. Kind 11 only paints; it cannot change a mapped road's driving samples. */
export function paintSiteSurface(road:Uint8ClampedArray,k:number,f:SiteSurface,zero:number,dScale:number,wScale:number):void {
  if(f.coverage!==undefined)road[k+3]=Math.round(Math.max(0,Math.min(1,f.coverage))*255);
  if(f.kind===11){road[k+3]=Math.max(0,Math.min(255,Math.round((2+f.half-f.dist)*255/4)));return;}
  const flags=road[k+2];
  if (f.rough) {
    const kind = flags & 15;
    const baked = Math.abs(road[k] - zero) * dScale;
    // The baked distance must match the stretch's own, so a nearby gravel road or lane keeps its plain surface. The bit
    // reaches 2.6 m past the edge: the drawn shoulder (1.1 m) plus half a 2 m texel's diagonal, as the shader takes the
    // nearest sample's flags. Beyond the edge the wheels read grass, so only the paint uses it there.
    if ((kind === 3 || kind === 4) && (flags & 192) === 0 && baked < road[k + 1] * wScale + 2.6 && Math.abs(baked - f.dist) < 1) road[k + 2] = flags | ROUGH_BIT;
    return;
  }
  if (f.paveGravel) {
    if (flags === 3) road[k+2] = 2;
    return;
  }
  if (f.replaceRoad) {
    if (f.curb !== undefined) {
      const existing = flags & 15;
      // Leave overpasses and the through road intact. At the edge of a wider
      // street, keep side streets connected right up to the new asphalt.
      if ((flags & 16) || (existing === 1 && f.kind !== 1)) return;
      // Leave one full cell diagonal beyond the last drivable point
      // on the spur. Its tyres interpolate all four corners. The extra
      // .4 m is the same edge allowance the vehicle uses.
      if (f.trackShoulder && (existing === 3 || existing === 4) && f.dist >= f.half) {
        const edge = road[k+1]*wScale + .4;
        if (Math.abs(road[k]-zero)*dScale <= edge + 2*f.trackShoulder) return;
      }
      if (f.matchBakedOnly || (existing && existing <= 4 && f.dist >= f.half - .4 &&
          Math.abs(road[k] - zero) * dScale < road[k + 1] * wScale)) {
        // Retire only our old road and shoulder. Other widths, flags or signed
        // distances indicate a connecting street or a previous site edit.
        const distance = f.bakedStreetDistance;
        const original = f.bakedStreetKind, half = original === 4 ? 1.5 : original === 3 ? 2.6 : 3;
        if (distance === undefined || flags !== original || road[k + 1] !== Math.round(half / wScale) ||
            Math.abs((road[k] - zero) * dScale - distance) > dScale * .501) return;
      }
    }
    if (f.trackShoulder && f.kind === 2 && f.dist <= f.half && ((flags & 31) === 3 || (flags & 31) === 4)) {
      let original = unpavedCorners.get(road);
      if (!original) unpavedCorners.set(road, original = new Map());
      original.set(k, ((flags & 31) << 16) | (road[k + 1] << 8) | road[k]);
    }
    // Later street or site samples may replace a curb at a junction.
    const index = (road.byteOffset + k) >> 2;
    let mask = streetPaint.get(road.buffer);
    const tone = f.asphaltTone && f.asphaltTone >= .04 && f.asphaltTone <= .20 &&
      (f.kind === 1 || f.kind === 2) ? Math.round(f.asphaltTone * 255) : 0;
    if ((f.curb || tone) && !mask) streetPaint.set(road.buffer, mask = new Uint8Array(Math.ceil(road.buffer.byteLength / 4)));
    if (mask) mask[index] = tone * 2 + (f.curb ? 1 : 0);
    if (f.kind === 0) { road[k] = 255; road[k + 1] = 0; road[k + 2] = 0; return; }
    const d = f.signedDist !== undefined ? f.signedDist : f.dist;
    road[k] = Math.max(1, Math.min(255, zero + Math.round(d / dScale)));
    road[k + 1] = Math.min(255, Math.round(f.half / wScale));
    road[k + 2] = f.gravelDrive ? 68 : (f.plainPaint && f.kind === 1 ? (f.kind | 64) : f.kind);
    if (f.wornAsphalt && f.kind === 2) road[k + 2] |= 128;
    return;
  }
  if(flags>0 && (flags&15)<=3 && Math.abs(road[k]-zero)*dScale<road[k+1]*wScale+1.2)return;
  road[k]=Math.min(255,zero+Math.round(f.dist/dScale));road[k+1]=Math.min(255,Math.round(f.half/wScale));road[k+2] = f.gravelDrive ? 68 : f.kind;
}

/** The road bytes a tile draws. A gravel driveway or pad is a track (kind 4) with the gravel bit (64); it is drawn exactly
 *  as a gravel road (kind 3), by the programs that already draw gravel roads, so it needs no shader variant of its own.
 *  Only the texture's copy changes: surfaceAt keeps reading the track and its gravel bit, and a tile without a gravel
 *  driveway or bridge paint mask keeps sharing its bytes. The road flags stay in the CPU data. */
export function drawnRoadBytes(road: Uint8Array | Uint8ClampedArray, bridgePaint?: Uint8Array, useTone = false): Uint8Array {
  const bytes = new Uint8Array(road.buffer, road.byteOffset, road.byteLength);
  const mask = streetPaint.get(road.buffer);
  let out = bytes;
  for (let k = 2; k < bytes.length; k += 4) {
    const flags = bytes[k];
    let drawn = flags, tone = 0;
    if (bridgePaint?.[k >> 2]) drawn = flags & 240;
    else if ((flags & 207) === 68) drawn = (flags & 48) | 3;
    // The curb markers exist only in the drawing. Tyres still read a road (2) or highway (1).
    else if (mask) {
      const paint = mask[(road.byteOffset + k) >> 2];
      if (paint & 1) {
        if (flags === 2 || flags === 130 || flags === 65) drawn = 14 | (flags & 128);
        else if (flags === 1) drawn = 15;
      }
      // Bridge paint, quarry gravel and the causeway keep their own bytes.
      if (useTone && (flags === 2 || flags === 130 || flags === 65 || flags === 1)) tone = paint >> 1;
    }
    if (drawn === flags && !tone) continue;
    if (out === bytes) out = bytes.slice();
    out[k] = drawn;
    if (tone) out[k+1] = tone;
  }
  return out;
}

/** The settings main.ts knows before the first tile is built. Each one left out keeps its field's default. */
export interface TerrainOptions {
  summerLeaves?: boolean;
  judiqueRoads?: boolean;
  night?: NightShading | null; cartRoads?: boolean; split?: number; low?: boolean; lazyRange?: number; shadows?: boolean;
  /** The ground class file, already being read with the other boot reads (main.ts). Without it, readGroundCover fetches it. */
  ground?: EarlyRead<ArrayBuffer> | null;
  /** An art style with smooth, simple land (art-style-choice.ts `wideLand`): see `widen`. */
  wideLand?: boolean;
  /** An art style without trees (art-style-choice.ts `trees: 'none'`): far woods stay flat, and nothing in them slows a car. */
  bareLand?: boolean;
}

export class Terrain {
  readonly group = new THREE.Group();
  bridgeApproaches:HistoryBridgeApproaches|null=null;
  eraRoadRestore:EraRoadRestore|null=null;
  dataRevision = 0;
  contactRevision = 0;
  // Sites that can answer a deck or a contact query, refreshed when a site is added or removed. Hot queries walk only
  // these (both eras): walking every site shape makes each property read megamorphic.
  private eraSiteCount=-1;private eraLastSite:Site|undefined;private eraDeckSites:Site[]=[];private eraContactSites:Site[]=[];
  private contactSerial=0;private walkCoverageSerial=0;
  private contactEvents:Float64Array|null=null;
  private contactSelected:Tile[]=[];private contactPrevious:Tile[]=[];
  /** Primary LOD selection includes off-screen tiles; a turn cannot switch them to older cached detail. */
  private selectedContactTile(x:number,z:number):Tile|null {
    const m=this.manifest,e=x+m.village[0]-m.origin[0],s=z-(m.village[1]-m.origin[1]);
    for(let level=this.maxLevel;level>=0;level--){const size=m.size/2**level,t=this.tiles.get(`${level}/${Math.floor(e/size)}_${Math.floor(s/size)}`);if(!t?.ready||!t.mesh||t.contactFrame!==this.frame)continue;const q=(x>=t.x0+size/2?1:0)|(z>=t.z0+size/2?2:0);if(t.contactPart===0||(t.contactPart&(1<<q)))return t;}
    return null;
  }
  /** A tile's loaded geometry identifies the source. Entering/leaving the view does not. */
  /** touch=false leaves the tile's last use alone (a far bridge's source check must not keep the tile from eviction). */
  meshContactSource(x:number,z:number,land=false,touch=true):number {
    const t=(land?null:this.cartRoads&&this.selectedContactTile?this.selectedContactTile(x,z):this.drawnTile(x,z))??this.find(x,z,touch);
    return t?.mesh?(t.contactId||t.level*100000000+t.i*10000+t.j):-1;
  }
  meshContactAt(x:number,z:number,out:{height:number;source:number;drawn:boolean}):boolean {
    const visible=this.cartRoads&&this.selectedContactTile?this.selectedContactTile(x,z):this.drawnTile(x,z),t=visible??this.find(x,z);if(!t?.mesh)return false;
    out.height=this.triangleHeight(t,x,z);out.source=t.contactId||t.level*100000000+t.i*10000+t.j;out.drawn=!!t.mesh.visible;return true;
  }
  private contactTile(t:Tile):void {
    this.contactRevision++;this.contactEvents??=new Float64Array(4096*5);
    const k=(this.contactRevision%4096)*5;this.contactEvents[k]=this.contactRevision;
    this.contactEvents[k+1]=t.x0;this.contactEvents[k+2]=t.z0;this.contactEvents[k+3]=t.x0+t.size;this.contactEvents[k+4]=t.z0+t.size;
  }
  /** Bounded change history. A reader that fell behind resamples its own cached points once. */
  meshContactChanges(version:number,visit:(x0:number,z0:number,x1:number,z1:number)=>void):boolean {
    if(version===this.contactRevision)return true;
    if(!this.contactEvents||version<0||this.contactRevision-version>=4096)return false;
    for(let v=version+1;v<=this.contactRevision;v++){const k=(v%4096)*5;visit(this.contactEvents[k+1],this.contactEvents[k+2],this.contactEvents[k+3],this.contactEvents[k+4]);}
    return true;
  }
  private noteSelection(t:Tile,part:number):void {
    if(this.sidewalks && (t.walkFrame!==this.frame-1 && t.walkFrame!==this.frame || t.walkPart!==part))this.sidewalks.tileSelected?.(t.level,t.i,t.j,part);
    t.walkFrame=this.frame;t.walkPart=part;
    if(!this.cartRoads)return;
    if(t.contactFrame!==this.frame-1||t.contactPart!==part)this.contactTile(t);
    t.contactFrame=this.frame;t.contactPart=part;this.contactSelected.push(t);
  }
  private noteWalkCoverage(t:Tile,part:number):void {
    if(!this.sidewalks)return;
    if(t.walkCoverageSerial!==this.walkCoverageSerial-1&&t.walkCoverageSerial!==this.walkCoverageSerial||t.walkCoveragePart!==part)this.sidewalks.coverageSelected?.(t.level,t.i,t.j,part);
    t.walkCoverageSerial=this.walkCoverageSerial;t.walkCoveragePart=part;
  }
  readonly sites: Site[] = [];
  private treeOnlyClear=new WeakSet<number[]>();
  addTreeClear(box:[number,number,number,number]):void {this.treeOnlyClear.add(box);this.clear.push(box);}
  private groundContact: { y: number } | null = null;
  private drawnContact = false;
  private body: { x: number; z: number } | null = null;

  /** Only this body's wheel queries reject decks above its present height. Other ground readers see the full deck. */
  withGroundContact<T>(body: { y: number; x?: number; z?: number }, read: () => T, drawn = false): T {
    // Keep the live car position even while a free camera pauses its physics queries.
    if (body.x !== undefined && body.z !== undefined) this.body = body as { x: number; z: number };
    const previous = this.groundContact, previousDrawn = this.drawnContact;
    this.groundContact = body; this.drawnContact = drawn;
    try { return read(); } finally { this.groundContact = previous; this.drawnContact = previousDrawn; }
  }
  /**
   * Reads the ground as the body in force would have read it at another height of its own (the height it had when it
   * last sampled its wheels). With no body in force this changes nothing.
   */
  withContactHeight<T>(body: { y: number }, read: () => T): T {
    return this.groundContact ? this.withGroundContact(body, read, this.drawnContact) : read();
  }
  readonly uniforms: Record<string, THREE.IUniform>;

  readonly summerLeaves: boolean;
  readonly judiqueRoads: boolean;
  private applyWeather(material: THREE.ShaderMaterial): void {
    if(this.summerLeaves)material.fragmentShader=summerGround(summerCanopy(material.fragmentShader));
    if (!this.cartRoads && (this.uniforms.winterCover || this.uniforms.rainWet)) {
      material.fragmentShader = weatherTerrainFragment(material.fragmentShader, !!this.uniforms.winterCover, !!this.uniforms.rainWet);
    }
  }
  private tiles = new Map<string, Tile>();
  private walkTiles: (Tile|undefined)[] = [];
  private exists = new Set<string>();
  private hasRoad = new Set<string>();
  private hasTrees = new Set<string>();
  /** Level 8 tiles drawn this frame; single trees are shown on exactly these. */
  readonly drawnFine = new Set<string>();
  private maxLevel = 0;
  private grids = new Map<number, Grid>();
  /** Meshes that skip vertices, by `mesh intervals * 8 + step`. */
  private wideIndices = new Map<number, THREE.BufferAttribute>();
  private readonly wideLand: boolean;
  private readonly bareLand: boolean;
  private readonly mirrorFocus = { value: new THREE.Vector2() };
  private readonly maskScene = new THREE.Scene();
  private noRoad: THREE.DataTexture;
  private readonly roadCuts:RoadCuts;
  private surveying=false;
  private coverReady: Promise<CoverImage | null>;
  /** Set once the cover file has arrived: settles when its bitmap is decoded. It never rejects. Always null in WebKit. */
  coverDecoding: Promise<void> | null = null;
  private coverPixels: ImageData | null = null;
  private coverRead: Promise<void> | null = null;
  private groundCover:GroundCover|null=null;
  private groundRead:Promise<void>|null=null;
  private noBrook: THREE.DataTexture;
  /** Brooks, when the land data has them. Set before the first tile loads. */
  streams: Streams | null = null;
  /** Local paint and vegetation rules; never changes measured ground or road data. */
  coast: (RockSite & { readonly riprap?: boolean }) | null = null;
  /** Modern sidewalk slab and mown buffer; never changes road driving data. */
  sidewalks: { vegetationAt(x:number,z:number,margin?:number):boolean; terrainMask?(level:number,i:number,j:number):Uint8Array|null;
    clearCanopy?(level:number,i:number,j:number,canopy:Float32Array,px:Uint8ClampedArray):Float32Array|null;
    tileReady?(level:number,i:number,j:number):void; tileSelected?(level:number,i:number,j:number,part:number):void;
    coverageSelected?(level:number,i:number,j:number,part:number):void } | null = null;
  private active = 0;
  private queue: Tile[] = [];
  private builds: DecodedTile[] = [];
  private backgroundQueue: Tile[] = [];
  private backgroundLoading = new Set<Tile>();
  private readonly lazyBox = new THREE.Box3();
  private frame = 0;
  private focusX = NaN; private focusY = NaN; private focusZ = NaN;
  private bodyX = NaN; private bodyZ = NaN;
  private bursting = false;
  get burst() { return this.bursting; }
  /** The budget used by the last update, including the update that ended a burst. */
  private lastBuildMode: 'driving' | 'paused' | 'burst' = 'driving';
  get buildMode() { return this.lastBuildMode; }
  /** Dev server only: the last and the longest single tile build, in milliseconds (buildWaiting), and how many builds
   *  were timed. A driving update builds at most one tile, so a reader that sees buildCount go up by one reads that build
   *  in lastBuildMs once. Never set in production. */
  declare lastBuildMs?: number;
  declare maxBuildMs?: number;
  declare buildCount?: number;
  private readyCount = 0;
  private wantedCount = 0;
  private lastEvict = 0;
  private spare: Tile[] = [];
  private frustum = new THREE.Frustum();
  private readonly mirrorFrustum = new THREE.Frustum();
  private readonly mirrorSaved: MirrorSave[] = [];
  private m4 = new THREE.Matrix4();
  drawn = 0;
  /** A tile splits into finer tiles when the camera is nearer than split x its size. */
  readonly split: number = 1.6;
  /** Phone mode: cheaper shading. Set before the first tile loads. */
  readonly low: boolean = false;
  /**
   * Phones: a missing tile farther than this from the camera (metres) and outside the view is not waited for. The
   * parent keeps that quarter, and the tile is read in the background, behind every tile in view; it does not count as
   * pending. 0 (desktop) waits for every tile, as before. Everything in view is selected exactly as with 0.
   */
  readonly lazyRange: number = 0;
  /** While true, background tiles are not read at all: main.ts holds them until the first pedal after a start or jump. */
  holdBackground = false;
  /** Period-only road field and shader. Set before any tile loads. */
  readonly cartRoads: boolean = false;
  /** Optional Point Tupper class atlas, installed before any tile builds. */
  paved: Paved | null = null;
  propertyOverlay: { applyGround(material: THREE.ShaderMaterial): void } | null = null;
  /** Measured stockpile faces replace surface returns, in map coordinates. Set before tile loads. */
  canopyExcludes?: (east: number, north: number) => boolean;
  /** The light study's night: adds the lamps' light to every land tile made from here on (night.ts). */
  readonly night: NightShading | null = null;
  /** Desktop only: the land's shader reads the sun's shadow map (the uniforms come in with `shared`). */
  readonly shadows: boolean = false;
  private previewShadows: Record<string, THREE.IUniform> | null = null;

  /** Daylight preview on a night visit. The terrain keeps its ordinary shader outside the preview. */
  setPreviewShadows(uniforms: Record<string, THREE.IUniform> | null): void {
    const previous = this.previewShadows;
    if (previous === uniforms) return;
    this.previewShadows = uniforms;
    for (const tile of this.tiles.values()) {
      if (!tile.mesh) continue;
      const material = tile.mesh.material as THREE.ShaderMaterial;
      if (uniforms) this.applyPreviewShadows(material, uniforms);
      else if (previous) {
        delete material.defines.SHADOWS;
        for (const key of Object.keys(previous)) delete material.uniforms[key];
        material.needsUpdate = true;
      }
    }
  }

  private applyPreviewShadows(material: THREE.ShaderMaterial, uniforms: Record<string, THREE.IUniform>): void {
    material.defines.SHADOWS = 1;
    Object.assign(material.uniforms, uniforms);
    material.needsUpdate = true;
  }

  private readonly tileSources = new Map<string, NeighbourTileSource>();
  private readonly extraRoots: { level: number; i: number; j: number }[] = [];
  private readonly extraRootKeys = new Set<string>();
  private readonly prefetchedPngs = new Map<string, Promise<Uint8ClampedArray>>();
  private prefetchGen = 0;
  private crossingMidGates: readonly { x: number; z: number }[] = [];

  private resolveTileSource(key: string) {
    const src = this.tileSources.get(key);
    if (!src) {
      return {
        base: this.base,
        name: key,
        direct: false,
        hasRoad: this.hasRoad.has(key),
        heightScale: this.manifest.height.scale,
        heightOffset: this.manifest.height.offset,
        canopyScale: this.manifest.canopy.scale,
      };
    }
    return {
      base: src.base,
      name: `${src.level}/${src.i}_${src.j}`,
      direct: true,
      hasRoad: src.hasRoad,
      heightScale: src.heightScale,
      heightOffset: src.heightOffset,
      canopyScale: src.canopyScale,
    };
  }

  /** Register world-space crossing gates so coarse L4 edges near crossings fade their canopy cleanly. */
  registerCrossingGates(gates: readonly { x: number; z: number }[]): void {
    this.crossingMidGates = gates;
  }

  /** Register fine tiles borrowed from a neighbour area past this area's mid edge (never overwrites local tiles). */
  registerNeighbourTiles(
    entries: readonly { level: number; i: number; j: number; source: NeighbourTileSource }[],
    roots: readonly { level: number; i: number; j: number }[] = [],
  ): number {
    let added = 0;
    for (const entry of entries) {
      const key = `${entry.level}/${entry.i}_${entry.j}`;
      if (this.exists.has(key)) continue;
      this.exists.add(key);
      this.tileSources.set(key, entry.source);
      if (entry.source.hasRoad) this.hasRoad.add(key);
      if (entry.level > this.maxLevel) this.maxLevel = entry.level;
      added++;
    }
    for (const r of roots) {
      const key = `${r.level}/${r.i}_${r.j}`;
      if (!this.exists.has(key) || this.extraRootKeys.has(key)) continue;
      this.extraRootKeys.add(key);
      this.extraRoots.push({ level: r.level, i: r.i, j: r.j });
    }
    return added;
  }

  /** Highest baked tile level available in this terrain (local or borrowed) at world position (x, z), or -1. */
  expectedLevelAt(x: number, z: number): number {
    const m = this.manifest;
    const e = x + m.village[0] - m.origin[0], s = z - (m.village[1] - m.origin[1]);
    for (let level = this.maxLevel; level >= 0; level--) {
      const size = m.size / 2 ** level;
      if (this.exists.has(`${level}/${Math.floor(e / size)}_${Math.floor(s / size)}`)) return level;
    }
    return -1;
  }

  /** Compute the ancestor quads and road-ahead tile keys needed for a fast, seamless crossing arrival. */
  private arrivalTileKeys(x: number, z: number, heading: number): { level: number; i: number; j: number; prio: number }[] {
    const m = this.manifest;
    const ux = Math.sin(heading), uz = -Math.cos(heading);
    const rx = Math.cos(heading), rz = Math.sin(heading);
    const seen = new Set<string>();
    const out: { level: number; i: number; j: number; prio: number }[] = [];
    const addExact = (level: number, i: number, j: number, prio: number) => {
      const key = `${level}/${i}_${j}`;
      if (seen.has(key) || !this.exists.has(key)) return;
      seen.add(key);
      out.push({ level, i, j, prio });
    };
    const addPoint = (level: number, px: number, pz: number, prio: number, withSiblings: boolean) => {
      const e = px + m.village[0] - m.origin[0], s = pz - (m.village[1] - m.origin[1]);
      const size = m.size / 2 ** level;
      const i = Math.floor(e / size), j = Math.floor(s / size);
      addExact(level, i, j, prio);
      if (withSiblings && level >= 1) {
        const pi = (i >> 1) << 1, pj = (j >> 1) << 1;
        for (let q = 0; q < 4; q++) addExact(level, pi + (q & 1), pj + (q >> 1), prio + 0.5);
      }
    };
    // Full ancestor chain + sibling quads under the car so visit() splits L0..L8 in one wave.
    for (let level = 0; level <= this.maxLevel; level++) addPoint(level, x, z, level * 2, level >= 1 && level <= this.maxLevel);
    // Road ahead along heading (+ wide desktop shoulders) so the first revealed frame has fine road and land.
    const samples: [number, number, boolean][] = this.low
      ? [[40, 0, true], [110, 0, true], [180, 0, false], [240, 0, false]]
      : [[40, 0, true], [110, 0, true], [130, -55, true], [130, 55, true], [180, 0, false], [260, 0, false]];
    for (const [along, lat, sibs] of samples) {
      const px = x + ux * along + rx * lat;
      const pz = z + uz * along + rz * lat;
      const maxLv = along <= 180 ? this.maxLevel : Math.min(this.maxLevel, 7);
      // Include L1..L4 ancestors too: crossings sit ~120 m before a coarse L4/L3/L2 boundary!
      for (let level = 1; level <= maxLv; level++) addPoint(level, px, pz, level * 2 + along * 0.01, sibs || level <= 5);
    }
    return out;
  }

  /** Start bounded decoding of critical arrival PNGs (capped at 16 files, at most MAX_LOADS concurrent). */
  preloadArrivalTiles(x: number, z: number, heading: number): void {
    const MAX_PREFETCH_PNGS = 16;
    const gen = ++this.prefetchGen;
    this.prefetchedPngs.clear();
    const items = this.arrivalTileKeys(x, z, heading).sort((a, b) => a.prio - b.prio);
    const jobs: Array<{ cacheKey: string; base: string; path: string; direct: boolean }> = [];
    const seen = new Set<string>();
    const enqueue = (base: string, path: string, direct: boolean) => {
      if (jobs.length >= MAX_PREFETCH_PNGS) return;
      const cacheKey = `${base}|${path}`;
      if (seen.has(cacheKey)) return;
      seen.add(cacheKey);
      jobs.push({ cacheKey, base, path, direct });
    };
    for (const item of items) {
      if (jobs.length >= MAX_PREFETCH_PNGS) break;
      const src = this.resolveTileSource(`${item.level}/${item.i}_${item.j}`);
      enqueue(src.base, `${src.name}.png`, src.direct);
      if (src.hasRoad) enqueue(src.base, `${src.name}.r.png`, src.direct);
    }
    let next = 0;
    const pumpPrefetch = () => {
      if (this.prefetchGen !== gen || next >= jobs.length) return;
      const job = jobs[next++];
      const p = (job.direct ? readDirectPng(job.base, job.path) : readPng(job.base, job.path)).finally(() => {
        if (this.prefetchGen !== gen) this.prefetchedPngs.delete(job.cacheKey);
        pumpPrefetch();
      });
      p.catch(() => { if (this.prefetchedPngs.get(job.cacheKey) === p) this.prefetchedPngs.delete(job.cacheKey); });
      this.prefetchedPngs.set(job.cacheKey, p);
    };
    const workers = Math.min(MAX_LOADS, jobs.length);
    for (let w = 0; w < workers; w++) pumpPrefetch();
  }

  /** Queue all unready arrival tiles with top priority so the ancestor chain and road ahead build before distant tiles. */
  warmArrival(x: number, z: number, heading: number): void {
    for (const item of this.arrivalTileKeys(x, z, heading)) {
      const t = this.tile(item.level, item.i, item.j);
      if (!t || t.ready) continue;
      const prio = -1000 + item.prio;
      if (t.loading) { if (prio < t.prio) t.prio = prio; continue; }
      this.request(t, prio);
    }
  }

  /** Cancel pending prefetch work and release any unconsumed pre-decoded PNG promises. */
  clearPrefetchedTiles(): void {
    this.prefetchGen++;
    this.prefetchedPngs.clear();
  }

  /** The early ground class read, if main.ts started one. */
  private readonly groundEarly: EarlyRead<ArrayBuffer> | null;

  /** exag stretches ground heights about sea level; trees and roofs keep their true height. */
  constructor(readonly manifest: Manifest, readonly base: string, shared: Record<string, THREE.IUniform>,
    readonly exag = 1, readonly seaLevel = 0,
    /** World-space boxes [x0, z0, x1, z1] where the canopy layer is removed, because a model stands there. */
    readonly clear: number[][] = [], options: TerrainOptions = {}) {
    for (const [level, names] of Object.entries(manifest.levels)) {
      this.maxLevel = Math.max(this.maxLevel, +level);
      for (const n of names) this.exists.add(`${level}/${n}`);
    }
    for (const [level, names] of Object.entries(manifest.roads?.levels ?? {})) for (const n of names) this.hasRoad.add(`${level}/${n}`);
    for (const n of manifest.trees?.tiles ?? []) this.hasTrees.add(n);
    const c = manifest.cover;
    const [vx, vy] = manifest.village;
    let coverLoaded!: (image: CoverImage | null) => void;
    this.coverReady = new Promise((resolve) => { coverLoaded = resolve; });
    const cover = new THREE.Texture(), coverUrl = `${base}/${c.file}`;
    const showCover = (image: CoverImage) => { cover.image = image; cover.needsUpdate = true; coverLoaded(image); };
    // The plain way, and the only way in WebKit: the browser decodes the <img> inside the texture upload, and the frame waits.
    const plainCover = () => {
      new THREE.TextureLoader().load(coverUrl, (texture) => showCover(texture.image as HTMLImageElement), undefined, () => coverLoaded(null));
    };
    const readyCover = ({ element, bitmap }: { element: HTMLImageElement; bitmap: ImageBitmap | null }) => {
      // Called when the pixels are on the graphics chip. A bitmap keeps 4 bytes a pixel in memory (87 MB at West Bay), an
      // <img> only the file. So the <img> serves later readers and a lost graphics context, once a read under way is done.
      if (bitmap) cover.onUpdate = () => {
        cover.onUpdate = () => { /* once */ };
        cover.image = element; this.coverReady = Promise.resolve(element);
        void Promise.allSettled([this.coverRead]).then(() => bitmap.close());
      };
      showCover(bitmap ?? element);
    };
    if (!appleWebKit() && typeof createImageBitmap === 'function' && typeof Image === 'function') {
      // Low, as a browser asks for an <img> that is not on the page: the land tiles go first.
      fetch(coverUrl, { priority: 'low' }).then((response) => {
        if (!response.ok) throw new Error(`${response.status} ${coverUrl}`);
        return response.blob();
      }).then((file) => { this.coverDecoding = coverImages(file).then(readyCover).catch(plainCover); }).catch(plainCover);
    } else plainCover();
    cover.magFilter = cover.minFilter = THREE.NearestFilter;
    cover.generateMipmaps = false;
    cover.flipY = false;
    cover.colorSpace = THREE.NoColorSpace;
    // Full tile size, because the shader reads the road field sample by sample. All zero means no road anywhere.
    this.noRoad = new THREE.DataTexture(new Uint8Array(S * S * 4), S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.noRoad.needsUpdate = true;
    this.roadCuts=new RoadCuts(this.sites,this.noRoad);
    // The dry-tile branch never samples its brook texture. Bind the same
    // immutable zero field as roadless tiles, leaving one sampler image for leaves.
    this.noBrook = this.noRoad;
    this.uniforms = {
      airportFrame: { value: new THREE.Vector4() }, airportSize: { value: new THREE.Vector2() },
      ...shared,
      tCover: { value: cover },
      grassFocus: { value: new THREE.Vector3() },
      roadZero: { value: this.zero / 255 },
      // World x = east - village east; world z = village north - north. The cover image starts at its north-west corner.
      coverRect: { value: new THREE.Vector4(c.xmin - vx, vy - c.ymax, 1 / (c.xmax - c.xmin), 1 / (c.ymax - c.ymin)) },
    };
    // Game code sets these fields only through TerrainOptions. The node checks (plain .mjs) still write them on a terrain they made.
    this.summerLeaves = !!options.summerLeaves && !options.cartRoads;
    this.judiqueRoads = !!options.judiqueRoads && !options.cartRoads && manifest.area?.id === 'judique'
      && Math.hypot(vx - 617134.985, vy - 5081420.851) < .1;
    this.night = options.night ?? this.night; this.cartRoads = options.cartRoads ?? this.cartRoads; this.split = options.split ?? this.split;
    this.low = options.low ?? this.low; this.lazyRange = options.lazyRange ?? this.lazyRange; this.shadows = options.shadows ?? this.shadows;
    this.groundEarly = options.ground ?? null;
    this.wideLand = options.wideLand ?? false;
    this.bareLand = options.bareLand ?? false;
  }

  /** Tiny derived row runs on phones too. No full RGBA readback or extra GPU texture. */
  readGroundCover():Promise<void> {
    return this.groundRead??=(async()=>{
      const m=this.manifest.cover.ground;if(!m)return;
      if(m.version!==1)throw Error('Unsupported ground classes');
      // Root files are copied beside packs.json, not listed inside terrain packs. main.ts usually started the read already.
      const bytes=this.groundEarly?await this.groundEarly.take():await(async()=>{
        const response=await fetch(`${this.base}/${m.file}`);
        if(!response.ok)throw Error('Ground classes unavailable');
        return response.arrayBuffer();
      })();
      this.groundCover=new GroundCover(bytes,m.width,m.height);
    })();
  }
  /** True once the class runs are read. Modern land only: main.ts skips the read in the 1884 era. */
  get groundClasses():boolean{return !!this.groundCover;}
  groundClassAt(x:number,z:number):number {
    if(!this.groundCover)return 0;
    const r=this.uniforms.coverRect.value as THREE.Vector4;
    return this.groundCover?.at((x-r.x)*r.z,(z-r.y)*r.w)??0;
  }

  /** Desktop plants read the existing cover image once. Phones never make this CPU copy. */
  readCover(): Promise<void> {
    return this.coverRead ??= this.coverReady.then(async (image) => {
      if (!image) throw new Error('land cover did not load');
      const pixels = new ImageData(image.width, image.height);
      const strip = 64;
      const canvas = new OffscreenCanvas(image.width, Math.min(strip, image.height));
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      // Small strips, as many as fit in about 6 ms, then a yield: no long stall in a drive frame, and few
      // enough yields that the read does not starve behind the start-up terrain burst (32-row yields did).
      let slice = performance.now();
      for (let row = 0; row < image.height; row += strip) {
        const rows = Math.min(strip, image.height - row);
        ctx.drawImage(image, 0, row, image.width, rows, 0, 0, image.width, rows);
        pixels.data.set(ctx.getImageData(0, 0, image.width, rows).data, row * image.width * 4);
        if (performance.now() - slice > 6) { await new Promise<void>((resolve) => setTimeout(resolve, 0)); slice = performance.now(); }
      }
      this.coverPixels = pixels;
      canvas.width = canvas.height = 0;
    });
  }

  /** Same nearest-cell lookup as tCover, with unknown land outside its box. */
  coverAt(x: number, z: number): number {
    const pixels = this.coverPixels;
    if (!pixels) return 0;
    const r = this.uniforms.coverRect.value as THREE.Vector4;
    const u = (x - r.x) * r.z, v = (z - r.y) * r.w;
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return 0;
    const cls = pixels.data[(Math.floor(v * pixels.height) * pixels.width + Math.floor(u * pixels.width)) * 4 + 2];
    // The five-metre water cells cross Shore Road at the beach and fill the salt marsh at its bridge.
    // Match the terrain shader so the truck can pull over here. Keep the two tidal channels open.
    if (this.judiqueRoads && cls === WATER_COVER_CLASS) {
      const bank = z + 3483 - .117 * (x + 980);
      if (x >= -986 && x <= -900 && bank >= -13 && bank <= 5) return 5;
      if (z > -3268 && z < -3108 && x > 526 - .27 * (z + 3195) && x < 660) {
        const creek = x - 634 - .31 * Math.min(z + 3170, 0) + .29 * Math.max(z + 3170, 0);
        if (z < -3176 || Math.abs(creek) > 9) return 8;
      }
      // The cover survey puts Cameron's Pond over the lawn and the Flyer.
      // Measure along the old rail bed from the short bridge, east positive
      // across it. Leave both creek mouths and the two salt pools open.
      if (z > -2430 && z < -1980 && x > 140 && x < 425) {
        const e = x - 343.435, south = z + 2243.319;
        const along = .458 * e - .889 * south, across = .889 * e + .458 * south;
        if (along > 5 && along < 137 && across < 5 && across > -7 - .84 * Math.max(along - 54, 0)) {
          return along > 60 && across > -Math.min(22, 6 + .4 * (along - 60)) ? 3 : 8;
        }
        if (along > -262 && along < -3 + Math.min(39, .42 * Math.max(0, -across - 25)) && across < 5) {
          const width = 21 + .12 * (along + 262) + .64 * Math.max(0, along + 110) + 1.85 * Math.max(0, along + 77);
          if (across > -Math.min(133, width) && Math.hypot(across + 111, 2.2 * (along + 41)) > 14
              && Math.hypot(across + 102, along - 10) > 5) return 8;
        }
      }
    }
    return cls;
  }

  /** The same vertices with every second (or fourth) row and column left out. The skirts stay, and hide the joins. */
  private wideIndex(seg: number, step: 2 | 4): THREE.BufferAttribute {
    const key = seg * 8 + step, have = this.wideIndices.get(key);
    if (have) return have;
    const n = seg + 3, axis = [0], ids: number[] = [];
    for (let i = 1; i <= seg + 1; i += step) axis.push(i);
    axis.push(seg + 2);
    for (let y = 0; y < axis.length - 1; y++) for (let x = 0; x < axis.length - 1; x++) {
      const a = axis[y] * n + axis[x], b = axis[y + 1] * n + axis[x], c = axis[y] * n + axis[x + 1], d = axis[y + 1] * n + axis[x + 1];
      ids.push(a, b, c, c, b, d);
    }
    const index = new THREE.BufferAttribute(new Uint32Array(ids), 1);
    this.wideIndices.set(key, index);
    return index;
  }

  /** Smooth land needs fewer faces. Past the land near the camera, a tile skips vertices, so that a face keeps about
   * the same size in the picture. Nothing is loaded or built again, and contact still reads every vertex. */
  private widen(t: Tile, dist: number): void {
    const seg = segFor(t.level), face = t.size / seg;
    const step = dist < Math.max(90, face * 30) ? 1 : dist < face * 120 ? 2 : 4;
    const index = step === 1 ? this.grid(seg).index : this.wideIndex(seg, step);
    const geometry = t.mesh!.geometry;
    if (geometry.index !== index) geometry.setIndex(index);
  }

  /** One grid per mesh density, with an extra ring that hangs down as a skirt to hide gaps between detail levels. */
  private grid(seg: number): Grid {
    let g = this.grids.get(seg);
    if (g) return g;
    const n = seg + 3;
    const idx = new Uint32Array((n - 1) * (n - 1) * 6);
    const uv = new Float32Array(n * n * 2);
    let k = 0;
    for (let b = 0; b < n; b++) {
      for (let a = 0; a < n; a++) {
        uv[(b * n + a) * 2] = Math.min(Math.max(a - 1, 0), seg) / seg;
        uv[(b * n + a) * 2 + 1] = Math.min(Math.max(b - 1, 0), seg) / seg;
        if (a < n - 1 && b < n - 1) {
          const p = b * n + a;
          idx[k++] = p; idx[k++] = p + n; idx[k++] = p + 1;
          idx[k++] = p + 1; idx[k++] = p + n; idx[k++] = p + n + 1;
        }
      }
    }
    g = { index: new THREE.BufferAttribute(idx, 1), uvs: new THREE.BufferAttribute(uv, 2) };
    this.grids.set(seg, g);
    return g;
  }

  private tile(level: number, i: number, j: number): Tile | null {
    const key = `${level}/${i}_${j}`;
    if (!this.exists.has(key)) return null;
    let t = this.tiles.get(key);
    if (!t) {
      const size = this.manifest.size / 2 ** level;
      t = new Tile(level, i, j, size,
        this.manifest.origin[0] + i * size - this.manifest.village[0],
        this.manifest.village[1] - (this.manifest.origin[1] - j * size));
      // Until the data arrives, assume a generous height range for culling and distance.
      t.box.set(new THREE.Vector3(t.x0, -10, t.z0), new THREE.Vector3(t.x0 + size, 400 * this.exag, t.z0 + size));
      this.tiles.set(key, t);
    }
    return t;
  }

  private request(t: Tile, dist: number) {
    t.wanted = this.frame;
    this.use(t);
    // Preserve negative arrival priority while an arrival tile is still queued ahead of ordinary tiles.
    if (dist < 0 || t.prio >= 0) t.prio = dist;
    // The view wants it now: a background read in flight or decoded counts as pending from here on.
    t.background = false;
    if (t.ready || t.loading) return;
    if (t.failed) { if (performance.now() < t.retryAt) return; t.failed = false; }
    if (!this.queue.includes(t)) this.queue.push(t);
  }

  /** A missing tile the view does not need: beyond lazyRange and outside the view, with its unknown height range. */
  private lazy(t: Tile, dist: number, mirror: boolean): boolean {
    if (!this.lazyRange || mirror || t.ready || dist <= this.lazyRange) return false;
    // An unread tile's default box is only a distance estimate. Bound all encoded land and canopy here,
    // including the skirt used by build(): coarse skirts reach much deeper than 200 m.
    const m = this.manifest;
    const rawMax = m.height.max ?? BAKED_HEIGHT_MAX[m.area?.id ?? 'mabou'] ?? 65535 * m.height.scale + m.height.offset;
    const high = rawMax > this.seaLevel ? this.seaLevel + (rawMax - this.seaLevel) * this.exag : rawMax;
    const rawMin = Math.min(m.height.min ?? m.height.offset, m.seaFloor);
    const low = rawMin > this.seaLevel ? this.seaLevel + (rawMin - this.seaLevel) * this.exag : rawMin;
    this.lazyBox.copy(t.box);
    this.lazyBox.max.y = high + 255 * m.canopy.scale;
    // A recorded minimum is the lowest PNG sample; build() can cut a little below it (the brook crease, up to
    // about 0.54 m), so keep 1 m more. Legacy manifests use the encoding offset, far below the land already.
    this.lazyBox.min.y = low - Math.max(t.size * 0.04, 6) - (m.height.min === undefined ? 0 : 1);
    return !this.frustum.intersectsBox(this.lazyBox);
  }

  private requestBackground(t: Tile, dist: number) {
    t.backgroundFrame = this.frame;
    if (this.holdBackground || t.loading) return;
    if (t.failed) { if (performance.now() < t.retryAt) return; t.failed = false; }
    t.prio = dist;
    if (!this.backgroundQueue.includes(t)) this.backgroundQueue.push(t);
  }

  private pump() {
    // Bound decoded bytes plus reads to six tiles; decoded tiles keep their slot until built.
    if (this.queue.length && this.active + this.builds.length < MAX_LOADS) {
      this.queue.sort((a, b) => a.prio - b.prio);
      const arrivalOnly = this.queue[0].prio < 0;
      while (this.queue.length && this.active + this.builds.length < MAX_LOADS) {
        if (arrivalOnly && this.queue[0].prio >= 0) break;
        const t = this.queue.shift()!;
        t.loading = true;
        this.active++;
        this.load(t).then(
          (decoded) => { this.active--; this.builds.push(decoded); },
          (e) => { this.active--; t.loading = false; this.fail(t, e); this.finishBurst(); });
      }
    }
    if (!this.backgroundQueue.length) return;
    // Drop what this frame's selection no longer asked for, what the view took over, and everything while held.
    let n = 0;
    for (const t of this.backgroundQueue) if (!this.holdBackground && t.backgroundFrame === this.frame && !t.ready && !t.loading && !this.queue.includes(t)) this.backgroundQueue[n++] = t;
    this.backgroundQueue.length = n;
    // The view went first above and took every free slot it could use, so these slots are ones it does not need.
    this.backgroundQueue.sort((a, b) => a.prio - b.prio);
    while (this.backgroundQueue.length && this.backgroundLoading.size < BACKGROUND_LOADS && this.active + this.builds.length < MAX_LOADS) {
      const t = this.backgroundQueue.shift()!;
      t.loading = true; t.background = true;
      this.active++; this.backgroundLoading.add(t);
      this.load(t).then(
        (decoded) => { this.active--; this.backgroundLoading.delete(t); this.builds.push(decoded); },
        (e) => { this.active--; this.backgroundLoading.delete(t); t.loading = false; t.background = false; this.fail(t, e); this.finishBurst(); });
    }
  }

  get pending() {
    let background = 0;
    if (this.lazyRange) {
      for (const t of this.backgroundLoading) if (t.background) background++;
      for (const d of this.builds) if (d.tile.background) background++;
    }
    return this.queue.length + this.active + this.builds.length - background + (this.paved?.pending ?? 0) + (!this.cartRoads ? this.roadCuts.pending : 0);
  }
  /** Wanted reads in retry back-off are not queued or active. Old, unwanted failures do not block settling. */
  get failed() { let n = 0; for (const t of this.tiles.values()) if (t.failed && t.wanted === this.frame) n++; return n; }

  /** Optional sleeping-fleet notification. It does not change the land or ordinary visits. */
  fleetGroundChanged: ((x: number, z: number, size: number) => void) | null = null;
  private readonly fleetMasks = new WeakMap<Tile, number>();
  /** Survey datums before any tiles are built, without sites, decks or exaggeration. */
  surveyHeightsAt(points: readonly { x: number; z: number }[]): Promise<(number | null)[]> {
    const m = this.manifest, pages = new Map<string, Promise<Uint8ClampedArray>>();
    return Promise.all(points.map(async ({ x, z }) => {
      const e = x + m.village[0] - m.origin[0], s = z - (m.village[1] - m.origin[1]);
      for (let level = this.maxLevel; level >= 0; level--) {
        const size = m.size / 2 ** level, i = Math.floor(e / size), j = Math.floor(s / size), key = `${level}/${i}_${j}`;
        if (!this.exists.has(key)) continue;
        const src = this.resolveTileSource(key);
        let page = pages.get(key);
        if (!page) {
          page = src.direct ? readDirectPng(src.base, `${src.name}.png`) : readPng(src.base, `${src.name}.png`);
          pages.set(key, page);
        }
        const px = await page;
        const a = Math.min(T, Math.max(0, Math.round((e / size - i) * T)));
        const b = Math.min(T, Math.max(0, Math.round((s / size - j) * T)));
        const k = (b * S + a) * 4;
        return (px[k] * 256 + px[k + 1]) * src.heightScale + src.heightOffset;
      }
      return null;
    }));
  }

  async surveyHeightAt(x: number, z: number): Promise<number | null> {
    const [height] = await this.surveyHeightsAt([{ x, z }]);
    return height;
  }

  private finishBurst() {
    if (this.pending === 0) this.bursting = false;
    if (this.pending === 0 && !this.bursting && this.prefetchedPngs.size > 0) this.clearPrefetchedTiles();
  }

  private fail(t: Tile, error: unknown) {
    t.failed = true;
    t.retryAt = performance.now() + Math.min(30000, 1000 * 2 ** t.tries++);
    console.warn('tile', t.level, t.i, t.j, error);
  }

  /** Node tools may build one idle tile immediately, using exactly the queued path's maths. */
  async loadNow(level: number, i: number, j: number): Promise<void> {
    const t = this.tile(level, i, j);
    if (!t || t.ready) return;
    if (t.loading || this.queue.includes(t)) throw new Error('tile is already pending');
    t.loading = true; this.active++;
    try { this.build(await this.load(t)); t.failed = false; }
    catch (e) { this.fail(t, e); throw e; }
    finally { t.loading = false; this.active--; }
  }

  private buildWaiting(cam: THREE.Vector3, budgetMs: number) {
    // Unwanted decoded tiles build last as spares; the queue scan allocates no arrays.
    const started = performance.now();
    let built = 0;
    while (this.builds.length) {
      let best = 0, bestRank = Infinity, bestUnder = false;
      for (let i = 0; i < this.builds.length; i++) {
        const t = this.builds[i].tile, body = this.body;
        const under = cam.z >= t.z0 && cam.z < t.z0 + t.size && cam.x >= t.x0 && cam.x < t.x0 + t.size ||
          body && body.z >= t.z0 && body.z < t.z0 + t.size && body.x >= t.x0 && body.x < t.x0 + t.size;
        // Camera/car columns first, current requests next; coarse before fine, then request distance.
        // Equal ranks keep decode arrival order. Scan in place: no per-update queue arrays.
        const rank = under ? 0 : t.wanted === this.frame ? 1 : 2;
        const effRank = t.prio < 0 ? 0 : rank;
        const previous = this.builds[best].tile;
        if (effRank < bestRank || effRank === bestRank && (t.level < previous.level || t.level === previous.level && t.prio < previous.prio)) {
          best = i; bestRank = effRank; bestUnder = !!under;
        }
      }
      const decoded = this.builds[best], t = decoded.tile;
      try {
        // Guard at the call site, as updateWorld does: the production bundle keeps no clock. The `?.` lets the node
        // checks bundle this file with no import.meta.env; there the guard is false and nothing is timed.
        if (import.meta.env?.DEV) {
          const start = performance.now();
          this.build(decoded);
          this.lastBuildMs = performance.now() - start;
          this.maxBuildMs = Math.max(this.maxBuildMs ?? 0, this.lastBuildMs);
          this.buildCount = (this.buildCount ?? 0) + 1;
        } else this.build(decoded);
        // The pin pass ran before this tile was ready; protect a newly built camera/car column too.
        if (bestUnder) this.use(t);
      }
      catch (e) { this.fail(t, e); }
      finally {
        this.builds.copyWithin(best, best + 1); this.builds.pop();
        // No visit has used a background tile yet: without this, eviction later in this update could drop it at once.
        if (t.background) t.lastUsed = this.frame;
        t.loading = false; t.background = false;
        if (t.prio < 0) t.prio = 0;
      }
      built++;
      if (budgetMs === 0 ? built >= 1 : performance.now() - started >= budgetMs) break;
    }
    return built;
  }

  private takePng(base: string, path: string, direct: boolean): Promise<Uint8ClampedArray> {
    const cacheKey = `${base}|${path}`;
    const cached = this.prefetchedPngs.get(cacheKey);
    if (cached) {
      this.prefetchedPngs.delete(cacheKey);
      return cached;
    }
    return direct ? readDirectPng(base, path) : readPng(base, path);
  }

  private applyBoundaryCanopyFade(t: Tile, px: Uint8ClampedArray, borrowed: boolean): void {
    const midBox = this.manifest.mid;
    if (!midBox) return;
    if (!borrowed && (t.level > 4 || !this.crossingMidGates.length)) return;
    const mx0 = midBox[0] - this.manifest.village[0];
    const mx1 = midBox[2] - this.manifest.village[0];
    const mz0 = this.manifest.village[1] - midBox[3];
    const mz1 = this.manifest.village[1] - midBox[1];
    if (!borrowed) {
      const nearAny = this.crossingMidGates.some(
        (g) => g.x >= t.x0 - 2500 && g.x <= t.x0 + t.size + 2500 && g.z >= t.z0 - 2500 && g.z <= t.z0 + t.size + 2500,
      );
      if (!nearAny) return;
    }
    const mpp = t.size / T;
    // Borrowed tiles start bare at the mid seam (matching local 3D-tree tiles) and ramp canopy over 55 m.
    // Coarse L4 tiles near crossings clear canopy past their 80 m averaging window so their skirt never rises as a wall.
    const clearDist = borrowed ? 6 : 96;
    const fullDist = borrowed ? 56 : 220;
    for (let b = 0; b < S; b++) {
      const sz = t.z0 + b * mpp;
      const dz = sz < mz0 ? mz0 - sz : sz > mz1 ? sz - mz1 : 0;
      if (dz >= fullDist) continue;
      const row = b * S;
      for (let a = 0; a < S; a++) {
        const k4 = (row + a) * 4;
        const rawC = px[k4 + 2];
        if (rawC === 0) continue;
        const sx = t.x0 + a * mpp;
        const dx = sx < mx0 ? mx0 - sx : sx > mx1 ? sx - mx1 : 0;
        if (dx >= fullDist) continue;
        const dOut = Math.hypot(dx, dz);
        if (dOut >= fullDist) continue;
        if (!borrowed && !this.crossingMidGates.some((g) => Math.hypot(sx - g.x, sz - g.z) < 2400)) continue;
        const w = dOut <= clearDist ? 0 : THREE.MathUtils.smoothstep(dOut, clearDist, fullDist);
        px[k4 + 2] = Math.round(rawC * w);
      }
    }
  }

  private async load(t: Tile) {
    const key = `${t.level}/${t.i}_${t.j}`;
    const src = this.resolveTileSource(key);
    const [px, bakedRoad] = await Promise.all([
      this.takePng(src.base, `${src.name}.png`, src.direct),
      src.hasRoad ? this.takePng(src.base, `${src.name}.r.png`, src.direct) : Promise.resolve(null),
      ...(src.direct ? [] : this.sites.map(s => s.prepareTile?.(t))),
    ]);
    this.applyBoundaryCanopyFade(t, px, src.direct);
    if (this.cartRoads && bakedRoad && this.eraRoadRestore) {
      const enc = this.manifest.roads?.encoding;
      this.eraRoadRestore(bakedRoad, this.manifest.village[0] + t.x0, this.manifest.village[1] - t.z0, t.size, enc?.distance ?? 0.1, enc?.halfWidth ?? 0.05, this.zero);
    }
    return { tile: t, px, bakedRoad };
  }

  private build({ tile: t, px, bakedRoad }: DecodedTile) {
    const sites = this.sites.filter((s) => !(s.box[2] < t.x0 || s.box[0] > t.x0 + t.size || s.box[3] < t.z0 || s.box[1] > t.z0 + t.size) && (s.maxTexel === undefined || t.size / T <= s.maxTexel)
      && (s.affectsTile?.(t.x0, t.z0, t.size, t.level) ?? true));
    const gravelOverlay=sites.some(s=>s.visualGravel);
    const airportMarkings=sites.some(s=>s.airportMarkings);
    const terrainSites = sites.filter(site => site.samplesTerrain !== false);
    let road = bakedRoad ?? (sites.some(s=>s.roadField!==false&&s.roadField!=='painted') ? new Uint8ClampedArray(S * S * 4) : null);
    // Brooks get a field only on the two finest levels (samples 1 m and 2 m apart). Further off a brook is a pixel
    // wide, and the field's guarantee against seams needs close samples (see BROOK_SAMPLE in streams.ts).
    const brook = this.streams && t.size / T <= BROOK_SAMPLE ? brookField(this.streams, t.x0, t.z0, t.size, S) : null;
    const { scale, offset } = this.manifest.height;
    const cs = this.manifest.canopy.scale;
    const dScale = this.manifest.roads?.encoding.distance ?? 0.1, wScale = this.manifest.roads?.encoding.halfWidth ?? 0.05;
    const zero = this.zero;
    if (this.cartRoads && road) eraRoadField(road, wScale);
    // Where single trees exist, the terrain shows bare ground and the trees stand on it.
    const hull = !this.bareLand && !(t.level === 8 && this.hasTrees.has(`${t.i}_${t.j}`));
    const mpp = t.size / T;
    const walkMask=this.sidewalks?.terrainMask?.(t.level,t.i,t.j);
    const ground = new Float32Array(S * S);
    const canopy = new Float32Array(S * S);
    // Cracks on Shore Road use the pavement shader even in a tile with no baked wear flags.
    const shore = this.judiqueRoads && t.x0 < 780 && t.z0 < -3095 && t.z0 + t.size > -5406.9;
    // Only worn stretches intersecting this tile can set the bit. The
    // newer asphalt beside the field on Rear Intervale remains smooth.
    const worn = this.judiqueRoads ? wornSections.filter(([x0,z0,x1,z1])=>
      t.x0 < x1 && t.x0 + t.size > x0 && t.z0 < z1 && t.z0 + t.size > z0) : null;
    let lo = Infinity, hi = -Infinity, roadPavement = false;
    const tracked=sites.filter(site=>site.preserveRoads&&site.contactMesh);
    t.siteChanges=tracked.length?new Map(tracked.map(site=>[site,new Uint8Array(S*S)])):null;
    for (let k = 0; k < S * S; k++) {
      if(road && gravelOverlay)road[k*4+3]=0;
      let raw = (px[k * 4] * 256 + px[k * 4 + 1]) * scale + offset;
      for (const site of terrainSites) {
        const x = t.x0 + (k % S) * mpp, z = t.z0 + Math.floor(k / S) * mpp;
        if (x < site.box[0] || x > site.box[2] || z < site.box[1] || z > site.box[3]) continue;
        if (site.preserveRoads && road) {
          const k4=k*4,kind=road[k4+2]&15;
          if(kind>0&&kind<=5&&Math.abs(road[k4]-zero)*dScale<road[k4+1]*wScale+2*t.size/segFor(t.level)+2)continue;
        }
        const beforeSite=raw;raw = site.height(x, z, raw,t.level);
        const afterHeight=raw>this.seaLevel?this.seaLevel+(raw-this.seaLevel)*this.exag:raw,beforeHeight=beforeSite>this.seaLevel?this.seaLevel+(beforeSite-this.seaLevel)*this.exag:beforeSite;if(Math.fround(afterHeight)!==Math.fround(beforeHeight))t.siteChanges?.get(site)?.fill(1,k,k+1);
        const f = site.surface(x, z,raw,t.level);
        if(f&&!road&&site.roadField==='painted'&&mpp<=f.half)road=new Uint8ClampedArray(S*S*4);
        if(f && road)paintSiteSurface(road,k*4,f,zero,dScale,wScale);
      }
      if (brook && brook[k * 4 + 2] > 0) {
        // A soft crease along the brook, so the painted water lies in a dip. Not under a road: there it runs in a pipe.
        const piped = road && road[k * 4 + 2] > 0 && Math.abs(road[k * 4] - zero) * dScale < road[k * 4 + 1] * wScale + 1.5;
        if (!piped) {const cut=Streams.cut(brookDistance(brook,k),brook[k*4+2]*.02);raw-=cut;}
      }
      const g = raw > this.seaLevel ? this.seaLevel + (raw - this.seaLevel) * this.exag : raw;
      ground[k] = g;
      let c = px[k * 4 + 2] * cs;
      // Both tree representations use the same approved class cell. Heights remain measured.
      if(this.groundCover){
        const x=t.x0+(k%S)*mpp,z=t.z0+Math.floor(k/S)*mpp;
        if(clearsGroundTrees(this.groundClassAt(x,z))){c=0;px[k*4+2]=0;}
      }
      if (road && road[k * 4 + 2] > 0) {
        if (worn?.length && road[k * 4 + 2] === 2) {
          const x = t.x0 + (k % S) * mpp, z = t.z0 + Math.floor(k / S) * mpp;
          for (const [x0,z0,x1,z1] of worn) {
            if (x > x0 && x < x1 && z > z0 && z < z1) road[k * 4 + 2] |= 128;
          }
        }
        roadPavement ||= shore && (road[k * 4 + 2] & 15) === 2;
        roadPavement ||= (road[k * 4 + 2] & 192) !== 0 && ((road[k * 4 + 2] & 15) !== 4 || (road[k * 4 + 2] & 192) === 128);
        // Nothing stands on a road: fade the tree layer out from the shoulder to the road edge.
        const d = Math.abs(road[k * 4] - zero) * dScale, hw = road[k * 4 + 1] * wScale;
        c *= THREE.MathUtils.smoothstep(d, hw + 0.8, hw + 4.5);
        px[k * 4 + 2] = Math.round(c / cs);
      }
      for(const site of sites)if(site.clearCanopy){const x=t.x0+(k%S)*mpp,z=t.z0+Math.floor(k/S)*mpp;const rk=road?(road[k*4+2]&15):0,protectedRoad=site.preserveRoads&&road&&rk>0&&rk<=5&&Math.abs(road[k*4]-zero)*dScale<road[k*4+1]*wScale+2*t.size/segFor(t.level)+2;if(!protectedRoad&&site.clearCanopy(x,z,t.level)){c=0;px[k*4+2]=0;}}
      if (this.canopyExcludes?.(t.x0 + (k % S) * mpp + this.manifest.village[0], this.manifest.village[1] - (t.z0 + Math.floor(k / S) * mpp))) { c = 0; px[k * 4 + 2] = 0; }
      canopy[k] = c;
      if (g < lo) lo = g;
      if (g + c > hi) hi = g + c;
    }
    const contactCanopy=this.sidewalks?.clearCanopy?.(t.level,t.i,t.j,canopy,px)??null;
    for (const box of this.clear) {
      if(this.treeOnlyClear.has(box))continue;const [bx0,bz0,bx1,bz1]=box;
      if (bx1 < t.x0 || bx0 > t.x0 + t.size || bz1 < t.z0 || bz0 > t.z0 + t.size) continue;
      const a0 = Math.max(0, Math.floor((bx0 - t.x0) / mpp)), a1 = Math.min(T, Math.ceil((bx1 - t.x0) / mpp));
      const b0 = Math.max(0, Math.floor((bz0 - t.z0) / mpp)), b1 = Math.min(T, Math.ceil((bz1 - t.z0) / mpp));
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { canopy[b * S + a] = 0; if(contactCanopy)contactCanopy[b*S+a]=0; px[(b * S + a) * 4 + 2] = 0; }
    }
    const sea = this.manifest.seaFloor + 0.05;
    for (let q = 0; q < 4; q++) {
      const a0 = (q & 1) * (T / 2), b0 = (q >> 1) * (T / 2);
      let all = true;
      for (let b = b0; b <= b0 + T / 2 && all; b += 4) for (let a = a0; a <= a0 + T / 2; a += 4) if (ground[b * S + a] > sea) { all = false; break; }
      t.quadSea[q] = all;
    }

    const coastal = this.coast?.intersects(t.x0, t.z0, t.size) ? this.coast : null;
    const coastField = coastal ? new Float32Array(S * S * 4) : null;
    if (coastal && coastField) {
      const h = (a:number,b:number) => ground[Math.max(0,Math.min(T,b))*S+Math.max(0,Math.min(T,a))];
      for(let b=0;b<S;b++)for(let a=0;a<S;a++){
        const k=b*S+a,x=t.x0+a*mpp,z=t.z0+b*mpp;
        const raw=h(a,b)>this.seaLevel?this.seaLevel+(h(a,b)-this.seaLevel)/this.exag:h(a,b);
        const dx=(h(a+1,b)-h(a-1,b))/((Math.min(T,a+1)-Math.max(0,a-1))*mpp*this.exag);
        const dz=(h(a,b+1)-h(a,b-1))/((Math.min(T,b+1)-Math.max(0,b-1))*mpp*this.exag);
        const slope=Math.hypot(dx,dz);
        const curvature=coastal.quarry?(h(a+1,b)+h(a-1,b)+h(a,b+1)+h(a,b-1)-4*h(a,b))/(mpp*mpp*this.exag):0;
        coastField.set(coastal.weights(x,z,raw,slope,curvature),k*4);
        if(canopy[k]>0 && !coastal.treeAllowed(x,z,raw,slope)){canopy[k]=0;px[k*4+2]=0;}
        if(contactCanopy&&contactCanopy[k]>0&&!coastal.treeAllowed(x,z,raw,slope))contactCanopy[k]=0;
      }
    }

    // Lighting detail comes from a normal map at full sample density.
    // This loop is most of a tile build. The edge clamps are worked out once per row and per column, not per read.
    // Math.sqrt replaces Math.hypot here (finite ground/canopy slopes, byte-identical across baked tiles).
    const nm = new Uint8Array(S * S * 4);
    for (let b = 0; b < S; b++) {
      const b0 = Math.max(b - 1, 0), b1 = Math.min(b + 1, T), h = (b1 - b0) * mpp;
      const row = b * S, up = b0 * S, down = b1 * S;
      for (let a = 0; a < S; a++) {
        const a0 = Math.max(a - 1, 0), a1 = Math.min(a + 1, T), w = (a1 - a0) * mpp;
        const gl = ground[row + a0], gr = ground[row + a1], gu = ground[up + a], gd = ground[down + a];
        // The surface the light sees: ground plus the tree hull.
        const sl = gl + (hull ? 0.6 * canopy[row + a0] : 0), sr = gr + (hull ? 0.6 * canopy[row + a1] : 0);
        const su = gu + (hull ? 0.6 * canopy[up + a] : 0), sd = gd + (hull ? 0.6 * canopy[down + a] : 0);
        let nx = -(sr - sl) / w, nz = -(sd - su) / h;
        const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
        nx *= inv; nz *= inv;
        const gx = (gr - gl) / w, gz = (gd - gu) / h;
        const gs = Math.sqrt(gx * gx + gz * gz);
        const k = (row + a) * 4;
        nm[k] = Math.round((nx * 0.5 + 0.5) * 255);
        nm[k + 1] = Math.round((nz * 0.5 + 0.5) * 255);
        nm[k + 2] = px[k + 2];
        nm[k + 3] = Math.round(Math.min(gs, 1) * 255);
      }
    }
    const tex = new THREE.DataTexture(nm, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    let roadTex: THREE.DataTexture = this.noRoad;
    if (road) {
      // Keep the CPU flags intact. The texture omits draped paint under decks.
      let drawn = new Uint8Array(road.buffer, road.byteOffset, road.byteLength);
      if (!this.cartRoads) drawn = drawnRoadBytes(drawn, this.deckPaint(t, sites, road, mpp), !gravelOverlay && !coastal?.riprap);
      roadTex = new THREE.DataTexture(drawn, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
      roadTex.magFilter = roadTex.minFilter = THREE.NearestFilter;   // the shader blends the samples itself
      roadTex.needsUpdate = true;
    }
    let brookTex: THREE.DataTexture = this.noBrook;
    if (brook) {
      brookTex = new THREE.DataTexture(brook, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
      brookTex.magFilter = brookTex.minFilter = THREE.NearestFilter;   // the shader blends the samples itself
      brookTex.needsUpdate = true;
    }

    const seg = segFor(t.level), step = T / seg, n = seg + 3;
    const deckClear = hull ? this.deckClearMask(t, sites, seg, step, mpp) : null;
    const pos = new Float32Array(n * n * 3);
    const coastAttr = coastal ? new Float32Array(n * n * 4) : null;
    const gattr = new Float32Array(n * n), crowns = this.low ? null : new Float32Array(n * n);
    const drop = Math.max(t.size * 0.04, 6);
    const win = Math.max(2, Math.round(6 / Math.max(mpp, 1))), stride = Math.max(1, Math.round(win / 2));
    const needCanopy = !!(hull || crowns);
    let anyCanopy = false;
    if (needCanopy) for (let k = 0; k < S * S; k++) if (canopy[k] > 0) { anyCanopy = true; break; }
    for (let b = 0; b < n; b++) {
      const gb = Math.min(Math.max(b - 1, 0), seg) * step;
      const skirtB = b === 0 || b === n - 1;
      for (let a = 0; a < n; a++) {
        const ga = Math.min(Math.max(a - 1, 0), seg) * step;
        const skirt = skirtB || a === 0 || a === n - 1;
        // The mesh is coarser than the data, so trees and roofs are averaged into a soft canopy surface.
        // Single trees come in Stage 1C.
        let c = 0;
        const k0 = gb * S + ga;
        if (anyCanopy) {
          let cnt = 0;
          for (let v = -win; v <= win; v += stride) {
            const bb = gb + v;
            if (bb < 0 || bb > T) continue;
            const row = bb * S;
            for (let u = -win; u <= win; u += stride) {
              const aa = ga + u;
              if (aa >= 0 && aa <= T) { c += canopy[row + aa]; cnt++; }
            }
          }
          c /= cnt;
        // Averaging must not grow the neighbouring forest hull back over a cleared cell.
        if(this.groundCover&&clearsGroundTrees(this.groundClassAt(t.x0+ga*mpp,t.z0+gb*mpp)))c=0;
        if (road && road[k0 * 4 + 2] > 0) {
          // Keep the averaged canopy off the driving surface.
          const hw = road[k0 * 4 + 1] * wScale;
          c *= THREE.MathUtils.smoothstep(Math.abs(road[k0 * 4] - zero) * dScale, hw + 0.8, hw + 6);
        }
        if(coastal?.quarry && coastField && coastField[k0*4+1]>.5)c=0;
        if (this.canopyExcludes?.(t.x0 + ga * mpp + this.manifest.village[0], this.manifest.village[1] - (t.z0 + gb * mpp))) c=0;
        // A coarse forest hull can cross a narrow bridge even when its vertex misses the road field.
        // Clear the vertices that feed that triangle, rather than using the hull as an abutment height.
        if(c>0&&deckClear?.[k0])c=0;
        if(walkMask?.[k0])c=0;
        if (crowns) crowns[b * n + a] = hull ? 0 : c;
        if (!hull) c = 0;
        }
        const g = ground[k0];
        const k = b * n + a;
        pos[k * 3] = t.x0 + ga * mpp;
        pos[k * 3 + 1] = g + c - (skirt ? drop : 0);
        pos[k * 3 + 2] = t.z0 + gb * mpp;
        gattr[k] = g;
        if(coastAttr && coastField)coastAttr.set(coastField.subarray(k0*4,k0*4+4),k*4);
      }
    }
    const grid = this.grid(seg);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('ground', new THREE.BufferAttribute(gattr, 1));
    if(coastAttr)geo.setAttribute('coast',new THREE.BufferAttribute(coastAttr,4));
    geo.setAttribute('uv', grid.uvs);
    if (crowns) geo.setAttribute('mirrorCrown', new THREE.BufferAttribute(crowns, 1));
    geo.setIndex(grid.index);
    const styled=this.cartRoads?[]:sites.filter(site=>site.visualStyle&&(!site.visualStyleLevels||site.visualStyleLevels.includes(t.level))),stylePixels=styled.length?new Uint8Array(S*S*4):null;
    if(stylePixels)for(let k=0;k<S*S;k++){
      const x=t.x0+(k%S)*mpp,z=t.z0+Math.floor(k/S)*mpp,rk=road?(road[k*4+2]&15):0;
      if(road&&rk>0&&rk<=5&&Math.abs(road[k*4]-zero)*dScale<road[k*4+1]*wScale+2)continue;
      for(const site of styled)if(x>=site.box[0]&&x<=site.box[2]&&z>=site.box[1]&&z<=site.box[3])site.visualStyle!(x,z,stylePixels,k*4,t.level);
    }
    let styleTex:THREE.DataTexture|null=null;
    if(stylePixels){styleTex=new THREE.DataTexture(stylePixels,S,S,THREE.RGBAFormat);styleTex.minFilter=styleTex.magFilter=THREE.LinearFilter;styleTex.needsUpdate=true;}
    const tileUniforms = { ...this.uniforms, ...(styleTex?{tSiteStyle:{value:styleTex}}:{}), ...(coastal ? {
        coastOrigin: { value: new THREE.Vector2(this.manifest.village[0]-618000,5109000-this.manifest.village[1]) },
        ...(coastal.quarry ? {quarryBox:{value:new THREE.Vector4(...coastal.box)}} : {}),
        coastExag: { value:this.exag }, coastOn: { value:1 }, ...(this.low ? {coastPixelScale:{value:0}} : {}), ...coastRecessUniforms(),
      } : {}), tRoadCut:{value:null},roadCutRect:{value:new THREE.Vector4()},roadCutLayout:{value:new THREE.Vector4()},roadCuts:{value:0},tNormal: { value: tex }, tRoad: { value: roadTex }, tBrook: { value: brookTex }, brook: { value: brook ? 1 : 0 }, texel: { value: mpp }, hull: { value: hull ? 1 : 0 }, hideQuad: { value: new THREE.Vector4() } };
    const mat=!styleTex?new THREE.ShaderMaterial({vertexShader: TERRAIN_VERT,fragmentShader: this.cartRoads ? CART_TERRAIN_FRAG : TERRAIN_FRAG,defines: { ...(this.groundCover ? { GROUND_CLASSES: 1 } : {}), ...(coastal ? { COAST_SHORE: 1, ...(coastal.quarry ? { QUARRY: 1 } : {}), ...(coastal.riprap ? { CAUSEWAY_RIPRAP: 1 } : {}) } : {}), ...(this.low ? { LOW: 1 } : { ...(this.shadows ? { SHADOWS: 1 } : {}), ...(lo <= this.seaLevel + 2 ? { SEA_WATER: 1 } : {}) }), ...(gravelOverlay ? { SITE_GRAVEL: 1 } : {}), ...(airportMarkings ? { AIRPORT: 1 } : this.judiqueRoads ? { JUDIQUE_ROADS: 1 } : {}), ...(roadPavement && !this.cartRoads ? { ROAD_PAVEMENT: 1 } : {}) },uniforms:tileUniforms}):new THREE.ShaderMaterial({vertexShader: TERRAIN_VERT,fragmentShader: STUNT_TERRAIN_FRAG,defines: {STUNT_PARK:1, ...(this.groundCover ? { GROUND_CLASSES: 1 } : {}), ...(coastal ? { COAST_SHORE: 1, ...(coastal.quarry ? { QUARRY: 1 } : {}), ...(coastal.riprap ? { CAUSEWAY_RIPRAP: 1 } : {}) } : {}), ...(this.low ? { LOW: 1 } : { ...(this.shadows ? { SHADOWS: 1 } : {}), ...(lo <= this.seaLevel + 2 ? { SEA_WATER: 1 } : {}) }), ...(gravelOverlay ? { SITE_GRAVEL: 1 } : {}), ...(airportMarkings ? { AIRPORT: 1 } : {}) },uniforms:tileUniforms});
    const mesh = new THREE.Mesh(geo, mat);
    if(coastal && this.low)mesh.onBeforeRender=(renderer,_scene,camera,_geometry,material)=>updateCoastView(renderer,camera,material);
    coastal?.prepareMesh?.(mesh);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    t.box.set(new THREE.Vector3(t.x0, lo - drop, t.z0), new THREE.Vector3(t.x0 + t.size, hi, t.z0 + t.size));
    t.mesh = mesh;
    if (!this.low && lo <= this.seaLevel + 2) {
      // This mask uses the main mesh depth, including water painted just above the sea plane.
      t.mask = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: TERRAIN_VERT, fragmentShader: this.cartRoads ? CART_WATER_MASK_FRAG : WATER_MASK_FRAG,
        uniforms: mat.uniforms, colorWrite: false, depthWrite: false }));
      t.mask.frustumCulled = false; t.mask.matrixAutoUpdate = false;
      this.maskScene.add(t.mask);
    }
    t.ground = ground;
    t.canopy = canopy;
    t.contactCanopy=contactCanopy;
    t.road = road;
    t.brook = brook;
    if (!t.ready) this.readyCount++;
    t.ready = true;
    if(!this.cartRoads)this.roadCuts.update(t);
    this.dataRevision++;if(this.cartRoads){t.contactId=++this.contactSerial;this.contactTile(t);}else this.contactRevision++;
    // The request touched an unready tile; count its completion in this frame's wanted set.
    if (t.lastUsed === this.frame) this.use(t);
    this.group.add(mesh);
    this.applyWeather(mat);
    this.paved?.applyGround(mat);
    this.sidewalks?.tileReady?.(t.level,t.i,t.j);
    this.night?.applyGround(mat);
    if (this.previewShadows) this.applyPreviewShadows(mat, this.previewShadows);
    this.propertyOverlay?.applyGround(mat);
    this.fleetGroundChanged?.(t.x0, t.z0, t.size);
  }

  /** Samples whose road paint lies under a structural deck (Site.deckMask), for drawnRoadBytes; the CPU flags keep it.
   *  build() calls this after its sample loop, which has then finished every sample's road bytes. A sample passes a
   *  site's mask only inside a populated cell, so a site with a mask visits only those samples. Each sample keeps the
   *  same tests, in the same site order, as one scan over all samples. */
  private deckPaint(t: Tile, sites: Site[], road: Uint8ClampedArray, mpp: number): Uint8Array | undefined {
    let paint: Uint8Array | undefined;
    for (const site of sites) {
      if (!site.deckMask) continue;
      const m = site.mask;
      if (!m) {
        for (let k = 0; k < S * S; k++) {
          const kind = road[k * 4 + 2] & 15;
          if (kind === 0 || paint?.[k]) continue;
          if (site.deckMask(t.x0 + (k % S) * mpp, t.z0 + Math.floor(k / S) * mpp, kind)) (paint ??= new Uint8Array(S * S))[k] = 1;
        }
        continue;
      }
      if (!maskTouches(m, t.x0, t.z0, t.x0 + t.size, t.z0 + t.size)) continue;
      // Mask columns near the tile, one spare each side. The sample's own column test below is inMask's test.
      const i0 = Math.max(0, Math.floor((t.x0 - m.x0) / m.size) - 1), i1 = Math.min(m.w - 1, Math.floor((t.x0 + t.size - m.x0) / m.size) + 1);
      for (let b = 0; b < S; b++) {
        const z = t.z0 + b * mpp, j = Math.floor((z - m.z0) / m.size);
        if (j < 0 || j >= m.h) continue;
        for (let i = i0; i <= i1; i++) {
          if (m.bits[j * m.w + i] !== 1) continue;
          const cx = m.x0 + i * m.size;
          const a0 = Math.max(0, Math.floor((cx - t.x0) / mpp) - 1), a1 = Math.min(T, Math.ceil((cx + m.size - t.x0) / mpp) + 1);
          for (let a = a0; a <= a1; a++) {
            const k = b * S + a, kind = road[k * 4 + 2] & 15;
            if (kind === 0 || paint?.[k]) continue;
            const x = t.x0 + a * mpp;
            if (Math.floor((x - m.x0) / m.size) !== i) continue;
            if (site.deckMask(x, z, kind)) (paint ??= new Uint8Array(S * S))[k] = 1;
          }
        }
      }
    }
    return paint;
  }

  /** The hull vertices a deck corridor clears (Site.deckClear), indexed by sample like build()'s k0, or null when none.
   *  Each distinct vertex position is asked once, as a grid, before build()'s vertex loop. */
  private deckClearMask(t: Tile, sites: Site[], seg: number, step: number, mpp: number): Uint8Array | null {
    const pad = mpp * step * 1.5;
    let clear: Uint8Array | null = null, xs: Float64Array | null = null, zs: Float64Array | null = null;
    for (const site of sites) {
      if (!site.deckClear || site.mask && !maskTouches(site.mask, t.x0 - pad, t.z0 - pad, t.x0 + t.size + pad, t.z0 + t.size + pad)) continue;
      if (!xs || !zs) {
        // The positions build() gives the vertices: t.x0 + ga * mpp, with ga = 0, step, ..., seg * step.
        xs = new Float64Array(seg + 1); zs = new Float64Array(seg + 1);
        for (let i = 0; i <= seg; i++) { const g = i * step; xs[i] = t.x0 + g * mpp; zs[i] = t.z0 + g * mpp; }
      }
      const grid = site.deckClearGrid ? site.deckClearGrid(xs, zs, pad) : undefined;
      if (grid === null) continue;
      for (let b = 0; b <= seg; b++) for (let a = 0; a <= seg; a++) {
        if (grid ? grid[b * (seg + 1) + a] : site.deckClear(xs[a], zs[b], pad)) (clear ??= new Uint8Array(S * S))[b * step * S + a * step] = 1;
      }
    }
    return clear;
  }

  /** The level of the finest tile in memory at a world position (-1: none). Lighter than surfaceAt, and unlike find it
   * does not mark the tile as used, so asking about a far place never keeps its tile in memory. */
  levelAt(x: number, z: number): number {
    const m = this.manifest;
    const e = x + m.village[0] - m.origin[0], s = z - (m.village[1] - m.origin[1]);
    for (let level = this.maxLevel; level >= 0; level--) {
      const size = m.size / 2 ** level, t = this.tiles.get(`${level}/${Math.floor(e / size)}_${Math.floor(s / size)}`);
      if (t?.ready && t.ground) return level;
    }
    return -1;
  }

  /** The finest tile in memory that holds a world position. */
  private find(x: number, z: number, touch = true): Tile | null {
    const m = this.manifest;
    const e = x + m.village[0] - m.origin[0], s = z - (m.village[1] - m.origin[1]);
    for (let level = this.maxLevel; level >= 0; level--) {
      const size = m.size / 2 ** level;
      const t = this.tiles.get(`${level}/${Math.floor(e / size)}_${Math.floor(s / size)}`);
      if (t?.ready && t.ground) { if (touch) this.use(t); return t; }
    }
    return null;
  }

  /** True where the finest land exists at a point, whether it is in memory or not. Outside it, nothing will ever load. */
  hasFinest(x: number, z: number): boolean {
    const m = this.manifest, size = m.size / 2 ** this.maxLevel;
    return this.exists.has(`${this.maxLevel}/${Math.floor((x + m.village[0] - m.origin[0]) / size)}_${Math.floor((z - (m.village[1] - m.origin[1])) / size)}`);
  }

  updateRoadCuts():void {if(!this.cartRoads)for(const t of this.tiles.values())if(t.ready)this.roadCuts.update(t);}

  /** Bare ground for sight lines, without roofs, canopy or raised decks. */
  bareHeightAt(x: number, z: number): number | null {
    const tile = this.find(x, z, false);
    return tile ? this.bilinearHeight(tile, x, z) : null;
  }

  /** Read a fixed set of survey tiles in every direction. Camera turns and the render LRU cannot change it. */
  async bareGroundRays(x: number, z: number, range: number): Promise<GroundRay> {
    const m = this.manifest;
    const west = m.origin[0] - m.village[0], north = m.village[1] - m.origin[1];
    const pages = new Map<string, { px: Uint8ClampedArray; heightScale: number; heightOffset: number }>();
    const needed = new Set<string>();
    const bands = [[256, 256], [1024, 1024], [range, 2048]].map(([reach, tileSize]) => {
      const level = Math.max(0, Math.min(this.maxLevel, Math.floor(Math.log2(m.size / tileSize))));
      const size = m.size / 2 ** level;
      const tiles = new Map<string, { key: string; size: number; i: number; j: number }>();
      for (let j = Math.floor((z - reach - north) / size); j <= Math.floor((z + reach - north) / size); j++) {
        for (let i = Math.floor((x - reach - west) / size); i <= Math.floor((x + reach - west) / size); i++) {
          for (let l = level, ti = i, tj = j, span = size; l >= 0; l--, ti = Math.floor(ti / 2), tj = Math.floor(tj / 2), span *= 2) {
            const key = `${l}/${ti}_${tj}`;
            if (!this.exists.has(key)) continue;
            needed.add(key);
            tiles.set(`${i}_${j}`, { key, size: span, i: ti, j: tj });
            break;
          }
        }
      }
      return { reach, size, tiles };
    });
    const queue = needed.values();
    await Promise.all(Array.from({ length: MAX_LOADS }, async () => {
      for (const key of queue) {
        const src = this.resolveTileSource(key);
        const px = src.direct ? await readDirectPng(src.base, `${src.name}.png`) : await readPng(src.base, `${src.name}.png`);
        pages.set(key, { px, heightScale: src.heightScale, heightOffset: src.heightOffset });
      }
    }));
    return () => {
      let lastBand = -1, lastI = NaN, lastJ = NaN, tileSize = 0, x0 = 0, z0 = 0;
      let page: { px: Uint8ClampedArray; heightScale: number; heightOffset: number } | undefined;
      return (x, z, distance) => {
        const index = distance <= bands[0].reach ? 0 : distance <= bands[1].reach ? 1 : 2;
        const { size, tiles } = bands[index];
        const e = x - west, s = z - north;
        const i = Math.floor(e / size), j = Math.floor(s / size);
        if (index !== lastBand || i !== lastI || j !== lastJ) {
          lastBand = index; lastI = i; lastJ = j;
          const tile = tiles.get(`${i}_${j}`);
          page = tile && pages.get(tile.key);
          if (tile) { tileSize = tile.size; x0 = tile.i * tileSize; z0 = tile.j * tileSize; }
        }
        if (!page) return null;
        const pixels = page.px;
        const u = T * (e - x0) / tileSize, v = T * (s - z0) / tileSize;
        const a = Math.min(T - 1, Math.floor(u)), b = Math.min(T - 1, Math.floor(v));
        const dx = u - a, dz = v - b, k = (b * S + a) * 4;
        const top = (pixels[k] * 256 + pixels[k + 1]) * (1 - dx) + (pixels[k + 4] * 256 + pixels[k + 5]) * dx;
        const q = k + S * 4;
        const bottom = (pixels[q] * 256 + pixels[q + 1]) * (1 - dx) + (pixels[q + 4] * 256 + pixels[q + 5]) * dx;
        return (top * (1 - dz) + bottom * dz) * page.heightScale + page.heightOffset;
      };
    };
  }

  /** Unreferenced queries return land. A finite caller height can select a reachable deck. */
  heightAt(x: number, z: number, referenceY?:number): number | null {
    const ground = this.landHeightAt(x, z);
    if (ground === null) return null;
    return this.withDeck(x, z, ground,undefined,referenceY);
  }

  /** Construction caches use the finest cached land, independent of a vehicle contact scope. */
  constructionHeightAt(x: number, z: number): number | null {
    const body=this.groundContact,drawn=this.drawnContact,surveying=this.surveying;
    this.groundContact=null;this.drawnContact=false;this.surveying=true;
    try { return this.heightAt(x,z); }
    finally { this.groundContact=body;this.drawnContact=drawn;this.surveying=surveying; }
  }

  private refreshEraSites():void {
    const last=this.sites[this.sites.length-1];
    if(this.eraSiteCount===this.sites.length&&this.eraLastSite===last)return;this.eraSiteCount=this.sites.length;this.eraLastSite=last;this.eraDeckSites.length=this.eraContactSites.length=0;
    for(let i=0;i<this.sites.length;i++){const s=this.sites[i];if(s.deckHeight||s.deckContactHeight||s.groundHeight)this.eraDeckSites.push(s);if(s.contactMesh)this.eraContactSites.push(s);}
  }
  private withDeck(x: number, z: number, ground: number, surface?:Surface,referenceY?:number): number {
    if(this.surveying)return ground;
    this.refreshEraSites();
    for (const site of this.eraDeckSites) {
      if (x < site.box[0] || x > site.box[2] || z < site.box[1] || z > site.box[3]) continue;
      if(site.mask&&!inMask(site.mask,x,z))continue;
      if(site.preserveRoads&&this.protectedRoadAt(x,z))continue;
      // A filled structure's cap is ground for every reader: there is no route beneath it.
      const cap=site.groundHeight?.(x,z);
      if(cap!=null&&cap>ground)ground=cap;
      if(referenceY===undefined&&!site.deckContactHeight)continue;
      const deck = site.deckContactHeight?site.deckContactHeight(x,z,referenceY):site.deckHeight?.(x, z, this.landHeightAt,referenceY===undefined?Infinity:referenceY+.25);
      // Apply exact route contact or the site's body-height and land gates.
      const bodyY=referenceY;
      if (deck != null && (site.deckContactHeight!==undefined || bodyY!==undefined&&Number.isFinite(bodyY)&&deck<=bodyY+.25) && (site.deckContactHeight!==undefined || deck>=ground)) {
        ground=deck;
        if (surface && site.deckDriving) {
          const driving:{kind:number;halfWidth:number;washboard?:boolean;road?:boolean;roadKind?:number}=typeof site.deckDriving==='function'?site.deckDriving(x,z):site.deckDriving;
          surface.kind=driving.kind;surface.halfWidth=driving.halfWidth;surface.roadDist=0;surface.roadSigned=0;
          surface.deck=true;surface.canopy=0;surface.washboard=driving.washboard??false;surface.bridge=false;surface.roadDeck=driving.road===true;surface.deckRoadKind=driving.roadKind;
        }
      }
    }
    return ground;
  }

  private landHeightAt = (x: number, z: number): number | null => {
    // An attached trailer samples the visible triangles at its four wheel contacts, once in the fixed step.
    if (this.drawnContact) { const drawn = this.drawnTile(x, z); if (drawn) return this.triangleHeight(drawn, x, z); }
    const t = this.find(x,z);
    if (!t) return null;
    let ground = this.bilinearHeight(t, x, z);
    if (this.groundContact && this.wantsDrawnContact(x,z)) {
      const drawn=this.drawnTile(x,z);if(drawn)ground+=(this.triangleHeight(drawn,x,z)-ground)*this.wantsDrawnContact(x,z);
    }
    return this.surveying||this.cartRoads?ground:this.roadCuts.land(x,z,ground);
  };

  private bilinearHeight(t: Tile, x: number, z: number): number {
    const fa = ((x - t.x0) / t.size) * T, fb = ((z - t.z0) / t.size) * T;
    const a = Math.min(Math.floor(fa), T - 1), b = Math.min(Math.floor(fb), T - 1);
    const u = fa - a, v = fb - b, g = t.ground!;
    return (g[b * S + a] * (1 - u) + g[b * S + a + 1] * u) * (1 - v) + (g[(b + 1) * S + a] * (1 - u) + g[(b + 1) * S + a + 1] * u) * v;
  }

  /** Indexed primary terrain coverage, including off-screen tiles and partial parents. */
  walkSelectedLevelAt(x:number,z:number):number|null {
    const m=this.manifest,e=x+m.village[0]-m.origin[0],south=z-(m.village[1]-m.origin[1]);
    for(let level=this.maxLevel;level>=0;level--){
      const size=m.size/2**level,t=this.tiles.get(`${level}/${Math.floor(e/size)}_${Math.floor(south/size)}`);
      if(!t?.ready||!t.mesh||t.walkCoverageSerial!==this.walkCoverageSerial)continue;
      const q=(x>=t.x0+size/2?1:0)|(z>=t.z0+size/2?2:0);
      if(t.walkCoveragePart===0||t.walkCoveragePart>0&&(t.walkCoveragePart&(1<<q)))return level;
    }
    return null;
  }

  /** Copy only an eligible walk tile for its height worker; the live geometry is never transferred. */
  walkTileData(level:number,i:number,j:number):{level:number;i:number;j:number;x0:number;z0:number;size:number;positions:Float32Array}|null {
    const t=this.tiles.get(`${level}/${i}_${j}`);if(!t?.ready||!t.mesh)return null;
    const positions=(t.mesh.geometry.getAttribute('position').array as Float32Array).slice();
    return {level,i,j,x0:t.x0,z0:t.z0,size:t.size,positions};
  }

  /** Exact triangle in one indexed terrain level. Construction reads never scan or keep far tiles alive. */
  walkHeightAt(level:number,x:number,z:number):number|null {
    const cached=this.walkTiles[level];
    if(cached?.ready && cached.mesh && cached.level===level && x>=cached.x0 && x<cached.x0+cached.size && z>=cached.z0 && z<cached.z0+cached.size)return this.triangleHeight(cached,x,z);
    const m=this.manifest,e=x+m.village[0]-m.origin[0],south=z-(m.village[1]-m.origin[1]);
    for(let l=level;l>=0;l--) {
      const size=m.size/2**l,key=`${l}/${Math.floor(e/size)}_${Math.floor(south/size)}`,t=this.tiles.get(key);
      if(t?.ready&&t.mesh){if(l===level)this.walkTiles[level]=t;return this.triangleHeight(t,x,z);}
      if(this.exists.has(key))return null;
    }
    return null;
  }

  /** Short plants need the drawn triangle, not a finer height sample that may sit below it. */
  meshHeightAt(x: number, z: number, drawnOnly = false): number | null {
    let t = this.find(x, z);
    if(drawnOnly && this.cartRoads)t=this.drawnTile(x,z);
    else if(drawnOnly)t=this.drawnBoundsTile(x,z);
    if (!t?.mesh) return null;
    this.use(t);
    const height = this.triangleValue(t, x, z, t.mesh.geometry.getAttribute('position'), 1);
    const cut=this.cartRoads?null:this.roadCuts.height(x,z);return cut!==null&&height>cut-.035?null:height;
  }
  /** The finest visible tile whose bounds hold the point and whose quarter is shown. Tiles are found by key, a few
   *  lookups per sample, not a walk over every loaded tile. The test is each tile's own bounds, not the floor() key,
   *  so a point on a seam gets the same tile as before; neighbouring tiles of other levels can differ there. */
  private drawnBoundsTile(x:number,z:number):Tile|null {
    const m=this.manifest,e=x+m.village[0]-m.origin[0],s=z-(m.village[1]-m.origin[1]);
    const holds=(q:Tile)=>x>=q.x0&&x<q.x0+q.size&&z>=q.z0&&z<q.z0+q.size;
    for(let level=this.maxLevel;level>=0;level--){
      // Rounding can move floor() one tile from the tile whose bounds hold the point, so try the neighbours too.
      const size=m.size/2**level,i0=Math.floor(e/size),j0=Math.floor(s/size);
      let t:Tile|null=null,count=0;
      for(let di=-1;di<=1;di++){
        const i=i0+di,x0=m.origin[0]+i*size-m.village[0];if(!(x>=x0&&x<x0+size))continue;
        for(let dj=-1;dj<=1;dj++){
          const j=j0+dj,z0=m.village[1]-(m.origin[1]-j*size);if(!(z>=z0&&z<z0+size))continue;
          const q=this.tiles.get(`${level}/${i}_${j}`);
          if(q?.mesh?.visible&&holds(q)&&this.shownAt(q,x,z)){t=q;count++;}
        }
      }
      if(count===1)return t;
      // Two tiles of one level can overlap by a rounding step at a seam: keep the first in map order, as the scan did.
      if(count>1){for(const q of this.tiles.values())if(q.level===level&&q.mesh?.visible&&holds(q)&&this.shownAt(q,x,z))return q;}
    }
    return null;
  }
  private shownAt(q:Tile,x:number,z:number):boolean {
    const quarter=(x>=q.x0+q.size/2?1:0)+(z>=q.z0+q.size/2?2:0);
    return (q.mesh!.material as THREE.ShaderMaterial).uniforms.hideQuad.value.getComponent(quarter)<.5;
  }
  /** Mapped driving data only; this never enters a ground or deck query. */
  protectedRoadAt(x:number,z:number):boolean {
    const t=this.find(x,z),r=t?.road;if(!t||!r)return false;
    const fa=(x-t.x0)*T/t.size,fb=(z-t.z0)*T/t.size,a=Math.min(Math.floor(fa),T-1),b=Math.min(Math.floor(fb),T-1),u=fa-a,v=fb-b,k=(Math.min(Math.round(fb),T)*S+Math.min(Math.round(fa),T))*4,k0=(b*S+a)*4;
    const kind=r[k+2]&15;if(kind<1||kind>5)return false;
    const whole=r[k0+2]>0&&r[k0+6]>0&&r[k0+S*4+2]>0&&r[k0+S*4+6]>0;
    const distance=whole?(r[k0]*(1-u)+r[k0+4]*u)*(1-v)+(r[k0+S*4]*(1-u)+r[k0+S*4+4]*u)*v:r[k];
    return Math.abs(distance-this.zero)*this.manifest.roads!.encoding.distance<r[k+1]*this.manifest.roads!.encoding.halfWidth+2;
  }
  /** A site changes contact only where a sampled height or a drawn triangle actually changed. */
  siteGroundChangedAt(site:Site,x:number,z:number):boolean {
    const t=this.find(x,z);if(!t)return false;
    const changed=t.siteChanges?.get(site),a=Math.min(T-1,Math.max(0,Math.floor((x-t.x0)*T/t.size))),b=Math.min(T-1,Math.max(0,Math.floor((z-t.z0)*T/t.size)));
    if(changed&&(changed[b*S+a]||changed[b*S+a+1]||changed[(b+1)*S+a]||changed[(b+1)*S+a+1]))return true;
    const drawn=this.drawnTile(x,z),flags=drawn?.siteChanges?.get(site);if(!drawn||!flags)return false;
    const seg=segFor(drawn.level),step=T/seg,fa=(x-drawn.x0)*seg/drawn.size,fb=(z-drawn.z0)*seg/drawn.size,i=Math.min(seg-1,Math.floor(fa)),j=Math.min(seg-1,Math.floor(fb)),u=fa-i,v=fb-j,k=j*step*S+i*step;
    return u+v<=1?!!(flags[k]||flags[k+step]||flags[k+step*S]):!!(flags[k+step]||flags[k+step*S]||flags[k+step*S+step]);
  }

  private wantsDrawnContact(x:number,z:number):number {
    if(this.cartRoads)this.refreshEraSites();
    for(const site of (this.cartRoads?this.eraContactSites:this.sites))if(x>=site.box[0]&&x<=site.box[2]&&z>=site.box[1]&&z<=site.box[3]&&!(site.preserveRoads&&this.protectedRoadAt(x,z))&&site.contactMesh?.(x,z))return site.contactMesh(x,z);
    return 0;
  }
  /** The visible triangle source, distinct from finer height data that may remain cached. */
  drawnLevelAt(x:number,z:number):number|null {return this.drawnTile(x,z)?.level??null;}
  private drawnTile(x:number,z:number):Tile|null {
    const m=this.manifest,e=x+m.village[0]-m.origin[0],s=z-(m.village[1]-m.origin[1]);
    for(let level=this.maxLevel;level>=0;level--){
      const size=m.size/2**level,t=this.tiles.get(`${level}/${Math.floor(e/size)}_${Math.floor(s/size)}`);
      if(!t?.ready||!t.mesh?.visible)continue;
      const q=(x>=t.x0+size/2?1:0)|(z>=t.z0+size/2?2:0),hide=(t.mesh.material as THREE.ShaderMaterial).uniforms.hideQuad?.value as THREE.Vector4|undefined;
      if(!hide||hide.getComponent(q)<.5){this.use(t);return t;}
    }
    return null;
  }
  private triangleHeight(t:Tile,x:number,z:number):number {
    const height=this.triangleValue(t,x,z,t.mesh!.geometry.getAttribute('position'),1);
    const cut=this.cartRoads?null:this.roadCuts.height(x,z);
    if(cut===null||height<=cut-.035)return height;
    const fa0=((x-t.x0)/t.size)*T,fb0=((z-t.z0)/t.size)*T,ia=Math.min(Math.floor(fa0),T-1),ib=Math.min(Math.floor(fb0),T-1),ua=fa0-ia,ub=fb0-ib,g=t.ground!;
    return (g[ib*S+ia]*(1-ua)+g[ib*S+ia+1]*ua)*(1-ub)+(g[(ib+1)*S+ia]*(1-ua)+g[(ib+1)*S+ia+1]*ua)*ub;
  }

  private triangleValue(t:Tile,x:number,z:number,attr:THREE.BufferAttribute|THREE.InterleavedBufferAttribute,component:number):number {
    const seg=segFor(t.level),n=seg+3,fa=(x-t.x0)*seg/t.size,fb=(z-t.z0)*seg/t.size;
    const a=Math.min(Math.floor(fa),seg-1),b=Math.min(Math.floor(fb),seg-1),u=fa-a,v=fb-b,i=(b+1)*n+a+1;
    const h00=attr.getComponent(i,component),h10=attr.getComponent(i+1,component),h01=attr.getComponent(i+n,component),h11=attr.getComponent(i+n+1,component);
    return u+v<=1?h00+(h10-h00)*u+(h01-h00)*v:h11+(h01-h11)*(1-u)+(h10-h11)*(1-v);
  }

  private quarryMineral(t:Tile,x:number,z:number,surface:Surface,lerp:(arr:ArrayLike<number>,stride:number,off:number)=>number):boolean {
    const site=this.coast;
    // The renderer uses individual trees near the player. Their ground keeps the existing brush boundary.
    if(!site?.quarryFloorAllowsMineral || surface.canopy>1.6
      || (surface.kind>0 && surface.roadDist<=surface.halfWidth+.4))return false;
    const paint=t.mesh?.geometry.getAttribute('coast');
    if(!paint)return false;
    const weight=Math.max(this.triangleValue(t,x,z,paint,0),this.triangleValue(t,x,z,paint,3));
    const uniforms=(t.mesh!.material as THREE.ShaderMaterial).uniforms;
    const style=uniforms.tSiteStyle?.value.image.data;
    // STUNT_TERRAIN_FRAG samples style alpha bilinearly at the terrain grid's texel centres.
    const styleAlpha=style?lerp(style,4,3)/255:0;
    // tNormal.b is linearly sampled in the shader at the same grid coordinates. Each canopy byte is 0.2 m.
    const renderCanopy=clearsGroundTrees(this.groundClassAt(x,z))?0:lerp(uniforms.tNormal.value.image.data,4,2)*.2;
    if(quarryGypsumFill(weight,renderCanopy,uniforms.hull.value)*(1-styleAlpha)<QUARRY_GRAVEL_FILL)return false;
    const h=this.seaLevel+(surface.ground-this.seaLevel)/this.exag;
    return site.quarryFloorAllowsMineral(x,z,h);
  }

  /** `keep`: false for a look from far away, which must not hold the tile in memory. */
  surfaceAt(x: number, z: number, referenceY?:number, keep = true): Surface | null {
    const t = this.find(x, z, keep);
    if (!t) return null;
    const fa = ((x - t.x0) / t.size) * T, fb = ((z - t.z0) / t.size) * T;
    const a = Math.min(Math.floor(fa), T - 1), b = Math.min(Math.floor(fb), T - 1);
    const u = fa - a, v = fb - b;
    const lerp = (arr: ArrayLike<number>, stride: number, off: number) =>
      (arr[(b * S + a) * stride + off] * (1 - u) + arr[(b * S + a + 1) * stride + off] * u) * (1 - v) +
      (arr[((b + 1) * S + a) * stride + off] * (1 - u) + arr[((b + 1) * S + a + 1) * stride + off] * u) * v;
    // Without trees, canopy still says that the map's water stops here (over 1.5), but it is no brush (over 1.6).
    const canopy = lerp(t.contactCanopy??t.canopy!, 1, 0);
    const out: Surface = { ground: lerp(t.ground!, 1, 0), canopy: this.bareLand ? Math.min(canopy, 1.55) : canopy, roadDist: 99, halfWidth: 0, kind: 0, bridge: false, washboard: false, brook: 99, level: t.level };
    if (t.brook) {
      const k = Math.min(Math.round(fb), T) * S + Math.min(Math.round(fa), T);
      if (t.brook[k * 4 + 2] > 0) out.brook = Math.min(99, brookBlend(t.brook, S, t.size / T, fa, fb) - t.brook[k * 4 + 2] * 0.02);
    }
    if (t.road) {
      const k = (Math.min(Math.round(fb), T) * S + Math.min(Math.round(fa), T)) * 4;
      const raw = t.road[k + 2];
      if (raw > 0) {
        const enc = this.manifest.roads!.encoding;
        // Blend the distance only between samples that all have a road; the "no road" value is not a distance.
        const r = t.road, k00 = (b * S + a) * 4;
        const whole = r[k00 + 2] > 0 && r[k00 + 6] > 0 && r[k00 + S * 4 + 2] > 0 && r[k00 + S * 4 + 6] > 0;
        const signed = ((whole ? lerp(r, 4, 0) : r[k]) - this.zero) * enc.distance;
        out.roadDist = Math.abs(signed);
        out.roadSigned = signed;
        out.halfWidth = t.road[k + 1] * enc.halfWidth;
        out.kind = raw & 15;
        // At the gravel and track turns off Highway 105 the next
        // corner can measure from the centre of a much wider road.
        // A wheel on the spur should see the edge where they meet.
        if (this.judiqueRoads && whole && ((raw & 31) === 4 || (raw & 31) === 3)
            && out.roadDist > out.halfWidth && t.level >= 7 && x > 12290 && z > 3450) {
          const paved = (i: number) => (r[i + 2] & 31) === 2 && r[i + 1] * enc.halfWidth > 3
            && Math.abs(r[i] - this.zero) * enc.distance <= r[i + 1] * enc.halfWidth;
          const k10 = k00 + 4, k01 = k00 + S * 4, k11 = k01 + 4;
          if (paved(k00) || paved(k10) || paved(k01) || paved(k11)) {
            // A corner barely inside the pavement is still near the
            // edge of the turn. Preserve its depth, on the spur's side.
            const sign = r[k] < this.zero ? -1 : 1;
            const distance = (i: number) => {
              if (paved(i)) {
                const saved = unpavedCorners.get(r)?.get(i);
                if (saved !== undefined && (saved >> 16) === out.kind && ((saved >> 8) & 255) === r[k+1]) {
                  return ((saved & 255) - this.zero) * enc.distance;
                }
                const depth = r[i + 1] * enc.halfWidth - Math.abs(r[i] - this.zero) * enc.distance;
                return sign * Math.max(0, out.halfWidth - depth);
              }
              const corner = (r[i + 2] & 31) === out.kind ? i : k;
              return (r[corner] - this.zero) * enc.distance;
            };
            const north = distance(k00) * (1-u) + distance(k10) * u;
            const south = distance(k01) * (1-u) + distance(k11) * u;
            const spur = north * (1-v) + south * v;
            if (Math.abs(spur) < out.roadDist) {
              out.roadSigned = spur;
              out.roadDist = Math.abs(spur);
            }
          }
        }
        out.bridge = (raw & 16) !== 0;
        out.washboard = (raw & 32) !== 0;
        // A gravel driveway, drawn as a gravel road (drawnRoadBytes); in 1884 it is drawn and driven as the track it is.
        if (!this.cartRoads && (raw & 15) === 4 && (raw & 192) === 64) out.gravel = true;
        if ((raw & 192) === ROUGH_BIT && ((raw & 15) === 3 || (raw & 15) === 4)) out.rough = true;
      }
    }
    // Mail and every other ground reader see the same exact deck as the wheels.
    let usedDrawn=false;
    if(this.drawnContact){const drawn=this.drawnTile(x,z);if(drawn){out.ground=this.triangleHeight(drawn,x,z);usedDrawn=true;}}
    else if (this.groundContact && this.wantsDrawnContact(x,z)){const drawn=this.drawnTile(x,z);if(drawn)out.ground+=(this.triangleHeight(drawn,x,z)-out.ground)*this.wantsDrawnContact(x,z);}
    if(!usedDrawn&&!this.surveying&&!this.cartRoads)out.ground=this.roadCuts.land(x,z,out.ground);
    out.ground = this.withDeck(x, z, out.ground,out,referenceY);
    const waterLevel=out.deck?null:this.waterLevelAt(x,z,out.ground);
    if (waterLevel!==null) {out.water=true;out.waterLimit=Math.max(waterLevel,out.ground)+.25;}
    if(!this.cartRoads&&!out.deck&&!out.water){
      const quarry=this.coast?.quarry&&this.coast.contains(x,z);
      if(quarry ? this.quarryMineral(t,x,z,out,lerp) : this.groundClassAt(x,z)===6)out.mineral=true;
      const lotClass=this.paved&&!isSeaHeight(out.ground,this.seaLevel)&&this.coverAt(x,z)!==WATER_COVER_CLASS?(this.paved.lotClassAt?.(x,z)??0):0;
      if(lotClass>0){
        // Mapped paved and gravel lots clear trees (trees.ts) and zero canopy in the shader (paved-shader.ts).
        out.canopy=0;
        if(!out.mineral&&(out.kind===0||out.roadDist>out.halfWidth+.4)){
          if(lotClass===1)out.lotAsphalt=true;
          else if(lotClass===2)out.lotGravel=true;
        }
      }
    }
    return out;
  }

  /** Planar washboard ridge axis `[ax, az]` from the terrain's road distance field (same gradient as TERRAIN_FRAG),
   *  oriented along road tangent `(tx, tz)`. Rejects twisted bilinear cells (`sa - sb - sc + sd != 0`), where
   *  `dot(worldXZ, along)` aliases inside a single texel. Read-only: leaves tile recency untouched. */
  roadAlongAxis(x: number, z: number, tx: number, tz: number): [number, number] | null {
    const t = this.find(x, z, false);
    if (!t?.road) return null;
    const mpp = t.size / T, dScale = this.manifest.roads?.encoding.distance ?? 0.1;
    const fa = ((x - t.x0) / t.size) * T, fb = ((z - t.z0) / t.size) * T;
    const a = Math.max(0, Math.min(T - 1, Math.floor(fa))), b = Math.max(0, Math.min(T - 1, Math.floor(fb)));
    const r = t.road, k00 = (b * S + a) * 4, k10 = k00 + 4, k01 = k00 + S * 4, k11 = k01 + 4;
    const code = (f: number) => ((f & 15) === 3 || (f & 15) === 4) && f >= 128 ? f - 128 : f;
    const ca = code(r[k00 + 2]);
    if (r[k00 + 2] === 0 || ca !== code(r[k10 + 2]) || ca !== code(r[k01 + 2]) || ca !== code(r[k11 + 2])
      || r[k00 + 1] !== r[k10 + 1] || r[k00 + 1] !== r[k01 + 1] || r[k00 + 1] !== r[k11 + 1]) return null;
    const sa = (r[k00] - this.zero) * dScale, sb = (r[k10] - this.zero) * dScale;
    const sc = (r[k01] - this.zero) * dScale, sd = (r[k11] - this.zero) * dScale;
    if (Math.max(Math.abs(sa - sb), Math.abs(sa - sc), Math.abs(sd - sb), Math.abs(sd - sc)) >= 1.6 * mpp + 0.2) return null;
    if (Math.abs(sa - sb - sc + sd) > 1e-4) return null;
    const gx = (sb - sa) / mpp, gz = (sc - sa) / mpp;
    const ax = -gz + 1e-5, az = gx + 1e-5, an = Math.hypot(ax, az);
    if (an < 1e-7) return null;
    let ux = ax / an, uz = az / an;
    if (ux * tx + uz * tz < 0) { ux = -ux; uz = -uz; }
    return [ux, uz];
  }

  /** Mapped lake returns need no invented bathymetry to reject a wet placement. */
  waterAt(x:number,z:number,drawnGround?:number,supportingDeck=false):boolean {
    const level=this.waterLevelAt(x,z,drawnGround);
    // Survey noise applies to LiDAR water returns, not a known supporting deck above the actual water plane.
    return level!==null&&(!supportingDeck||drawnGround===undefined||drawnGround<=level+.01);
  }
  waterLevelAt(x:number,z:number,drawnGround?:number):number|null {
    for(const site of this.sites) if(x>=site.box[0]&&x<=site.box[2]&&z>=site.box[1]&&z<=site.box[3]){
      const raw=site.waterLevel?.(x,z);if(raw==null)continue;
      const level=this.seaLevel+(raw-this.seaLevel)*this.exag,ground=drawnGround??this.heightAt(x,z);
      // Inland LiDAR returns describe the water surface, within its survey noise. Dry islands and decks stand above it.
      if(ground===null||ground<=level+.6*this.exag)return level;
    }
    return null;
  }

  /** Surface-painted openings follow the actual selected triangles, including partly submerged cells. */
  fitCoastRecesses():void {
    if(!this.coast || this.coast.quarry || this.coast.riprap)return;
    const sea=this.seaLevel;
    const heights=RECESSES.map(p=>{
      const y=this.meshHeightAt(p.e-this.coast!.village[0],this.coast!.village[1]-p.n,true);
      return y===null?p.h:sea+(y-sea)/this.exag;
    });
    for(const tile of this.tiles.values())for(const mat of [tile.mesh?.material,tile.mirror?.material]){
      const anchor=(mat as THREE.ShaderMaterial|undefined)?.uniforms?.coastRecessAnchor?.value as Float32Array|undefined;
      if(anchor)for(let i=0;i<heights.length;i++)anchor[i*4+2]=heights[i];
    }
  }

  /** The drawn tile quarters over one world box [x0, z0, x1, z1]. It changes when a load, an eviction or an LOD switch
   *  changes the drawn land there (not when a coarse tile changes a quarter elsewhere), and is '' when none is drawn. */
  drawnOver(x0:number,z0:number,x1:number,z1:number):string {
    let stamp='';
    for(const [key,t] of this.tiles){
      if(!t.mesh?.visible||t.x0>x1||t.x0+t.size<x0||t.z0>z1||t.z0+t.size<z0)continue;
      const h=(t.mesh.material as THREE.ShaderMaterial).uniforms.hideQuad.value as THREE.Vector4,mid=t.size/2;
      let shown=0;
      for(let q=0;q<4;q++){
        const qx=t.x0+(q&1)*mid,qz=t.z0+(q>>1)*mid;
        if(qx<=x1&&qx+mid>=x0&&qz<=z1&&qz+mid>=z0&&h.getComponent(q)<.5)shown|=1<<q;
      }
      if(shown)stamp+=key+':'+shown+'|';
    }
    return stamp;
  }
  /** The current visible tile identities; local props only refit when a load or LOD switch changes them. */
  get drawnRevision():string {return [...this.tiles.entries()].filter(([,t])=>t.mesh?.visible).map(([key])=>key).join('|');}

  private use(t: Tile) {
    t.lastUsed = this.frame;
    if (t.ready && t.countedFrame !== this.frame) { t.countedFrame = this.frame; this.wantedCount++; }
  }

  update(camera: THREE.PerspectiveCamera, startMode = false, pavingView?: { x: number; z: number }) {
    this.frame++;
    // While the game waits for the driver, a finished cut job uploads all its pages in one frame (no one drives yet,
    // and ready waits for it). While driving, one page per frame keeps each frame's upload small.
    if(!this.cartRoads)this.roadCuts.step(2,this.holdBackground?CUT_ATLAS_PAGES:1);
    if(this.cartRoads){const previous=this.contactPrevious;this.contactPrevious=this.contactSelected;this.contactSelected=previous;this.contactSelected.length=0;}
    this.wantedCount = 0;
    this.drawn = 0;
    this.drawnFine.clear();
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const cam = camera.position, body = this.body;
    // The texture window, stall selection and distance fade share an
    // origin. A still camera can move it without moving the live car.
    const focus = pavingView ?? this.paved?.car;
    if (this.paved && focus) this.paved.update(focus.x, focus.z, !!pavingView);
    // Driving builds one; paused/burst use 48/24 ms, at least one, capped by six outstanding tiles.
    // First update or >150 m camera/car movement starts burst; pending zero ends it after refinement.
    // Default flight stays driving; fast/boosted/capped-step flight and long-tab returns may burst harmlessly.
    if (this.frame === 1 || Math.hypot(cam.x - this.focusX, cam.y - this.focusY, cam.z - this.focusZ) > BURST_DISTANCE ||
      body && Math.hypot(body.x - this.bodyX, body.z - this.bodyZ) > BURST_DISTANCE) this.bursting = true;
    this.focusX = cam.x; this.focusY = cam.y; this.focusZ = cam.z;
    this.bodyX = body?.x ?? NaN; this.bodyZ = body?.z ?? NaN;
    this.lastBuildMode = startMode ? 'paused' : this.bursting ? 'burst' : 'driving';
    for (const t of this.tiles.values()) {
      if (t.mesh) t.mesh.visible = false;
      if (t.ready && (t.level <= 2 ||
        cam.x >= t.x0 && cam.x < t.x0 + t.size && cam.z >= t.z0 && cam.z < t.z0 + t.size ||
        body && body.x >= t.x0 && body.x < t.x0 + t.size && body.z >= t.z0 && body.z < t.z0 + t.size)) this.use(t);
    }
    this.walkCoverageSerial++;
    this.visit(0, 0, 0, camera.position);
    for (let i = 0; i < this.extraRoots.length; i++) {
      const r = this.extraRoots[i];
      this.visit(r.level, r.i, r.j, camera.position);
    }
    const budgetMs = this.buildMode === 'paused' ? PAUSED_BUILD_BUDGET_MS : this.buildMode === 'burst' ? BURST_BUILD_BUDGET_MS : 0;
    const built = this.buildWaiting(cam, budgetMs);
    if (this.bursting && built) {
      // A completed sibling group can expose another level: request it before testing pending zero.
      this.drawn = 0; this.drawnFine.clear();
      for (const t of this.tiles.values()) if (t.mesh) t.mesh.visible = false;
      // 1884 era: this second visit replaces the first one's contact selection. A tile keeps the change event it already sent.
      if (this.cartRoads) { for (let i = 0; i < this.contactSelected.length; i++) this.contactSelected[i].contactFrame = this.frame - 1; this.contactSelected.length = 0; }
      this.walkCoverageSerial++;
      this.visit(0, 0, 0, cam);
      for (let i = 0; i < this.extraRoots.length; i++) {
        const r = this.extraRoots[i];
        this.visit(r.level, r.i, r.j, cam);
      }
    }
    if(this.cartRoads)for(let i=0;i<this.contactPrevious.length;i++){const t=this.contactPrevious[i];if(t.contactFrame!==this.frame)this.contactTile(t);}
    if (this.fleetGroundChanged) for (const t of this.tiles.values()) {
      if (!t.mesh) continue;
      const hide = (t.mesh.material as THREE.ShaderMaterial).uniforms.hideQuad.value as THREE.Vector4;
      const mask = t.mesh.visible ? 16 + hide.x + hide.y * 2 + hide.z * 4 + hide.w * 8 : 0;
      if (this.fleetMasks.get(t) !== mask) {
        const previous = this.fleetMasks.get(t) ?? 0;
        const changed = (previous >= 16 ? ~previous & 15 : 0) ^ (mask >= 16 ? ~mask & 15 : 0);
        this.fleetMasks.set(t, mask);
        for (let q = 0; q < 4; q++) if (changed & 1 << q)
          this.fleetGroundChanged(t.x0 + (q & 1) * t.size / 2, t.z0 + (q >> 1) * t.size / 2, t.size / 2);
      }
    }
    this.pump();
    this.finishBurst();
    if (this.readyCount - this.wantedCount > SPARE_CAP && this.frame - this.lastEvict >= EVICT_INTERVAL) {
      this.lastEvict = this.frame;
      this.evict();
    }
  }

  private get zero() { return this.manifest.roads?.encoding.signed ? this.manifest.roads.encoding.zero ?? 128 : 0; }

  private visit(level: number, i: number, j: number, cam: THREE.Vector3, mirror = false): boolean {
    const t = this.tile(level, i, j);
    if (!t) return false;
    if (mirror && !this.frustum.intersectsBox(t.box)) return true;
    const dist = t.box.distanceToPoint(cam);
    if (!t.ready) { this.request(t, dist); return false; }
    this.use(t);
    const hide = (t.mesh!.material as THREE.ShaderMaterial).uniforms.hideQuad.value as THREE.Vector4;
    if (level < this.maxLevel && dist < t.size * this.split) {
      const kids: Tile[] = [];
      let ok = true, partial = 0, lazy = 0, waiting = 0;
      for (let q = 0; q < 4; q++) {
        const c = this.tile(level + 1, i * 2 + (q & 1), j * 2 + (q >> 1));
        if (c) {
          const cd = c.box.distanceToPoint(cam);
          // Out of view and far: this tile keeps that quarter (unseen) and the child is read in the background.
          if (this.lazy(c, cd, mirror)) { this.requestBackground(c, cd); lazy |= 1 << q; continue; }
          if (!c.ready && this.lazyRange && !mirror && cd > this.lazyRange) {
            // Far land that comes into view (a turn): this tile shows that quarter until the child arrives, and the
            // near children already read stay drawn. Without lazyRange the whole tile waits for all four, as before.
            this.request(c, cd); waiting |= 1 << q; continue;
          }
          this.use(c); kids.push(c); if (!c.ready) { this.request(c, cd); ok = false; }
        }
        else if (!t.quadSea[q]) partial |= 1 << q;   // finer data stops here: this tile keeps that quarter
      }
      if (ok && (kids.length || lazy)) {
        for (const c of kids) this.visit(c.level, c.i, c.j, cam, mirror);
        // Quarters without finer data, or still waiting for it, make this tile visible; a lazy quarter is out of view.
        const inView=(partial|waiting)&&this.frustum.intersectsBox(t.box);
        const keep = partial | lazy | waiting;
        // Sidewalk heights follow the same kept quarters, on screen or not.
        if(!mirror&&this.sidewalks)this.noteWalkCoverage(t,keep||-1);
        if (keep&&(this.cartRoads||inView)) {
          hide.set(keep & 1 ? 0 : 1, keep & 2 ? 0 : 1, keep & 4 ? 0 : 1, keep & 8 ? 0 : 1);
          if(!mirror)this.noteSelection(t,keep);
          if(inView){t.mesh!.visible=true;this.drawn++;if(this.wideLand&&!mirror)this.widen(t,dist);}
        }
        return true;
      }
    }
    hide.set(0, 0, 0, 0);
    if(!mirror&&this.sidewalks)this.noteWalkCoverage(t,0);
    if(!mirror)this.noteSelection(t,0);
    if (this.frustum.intersectsBox(t.box)) { t.mesh!.visible = true; this.drawn++; if (this.wideLand && !mirror) this.widen(t, dist); }
    if (!mirror && level === 8 && !this.tileSources.has(`${level}/${i}_${j}`)) this.drawnFine.add(`${i}_${j}`);   // also when off screen: its trees may still reach into view
    return true;
  }

  /** The colourless query uses only sea-capable tiles currently visible in the main picture. */
  waterMask(): THREE.Scene | null {
    let count = 0;
    for (const t of this.tiles.values()) if (t.mask) {
      t.mask.visible = !!t.mesh?.visible;
      if (t.mask.visible) count++;
    }
    this.maskScene.name = 'Water visibility';
    return count ? this.maskScene : null;
  }

  /** Mirror visibility has its own frustum. Restore the main visibility and quadrant masks even on failure. */
  withReflection(camera: THREE.PerspectiveCamera, focus: THREE.Vector3, draw: () => void, view: 'water' | 'rear' = 'water'): void {
    // The save records are reused each frame: no new frustum, record or mask vector per resident tile.
    const frustum = this.mirrorFrustum.copy(this.frustum), drawn = this.drawn, saved = this.mirrorSaved;
    let count = 0;
    for (const t of this.tiles.values()) if (t.mesh) {
      const mesh = t.mesh, hide = (mesh.material as THREE.ShaderMaterial).uniforms.hideQuad.value as THREE.Vector4;
      const state = saved[count] ??= { tile: null, mesh: null, visible: false, hide: new THREE.Vector4(), geometry: null, material: null };
      count++;
      state.tile = t; state.mesh = mesh; state.visible = mesh.visible; state.hide.copy(hide); state.geometry = mesh.geometry; state.material = mesh.material;
      mesh.visible = false;
    }
    if (view === 'water') this.mirrorFocus.value.set(focus.x, focus.z);
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    try {
      this.visit(0, 0, 0, focus, true);
      for (let i = 0; i < this.extraRoots.length; i++) {
        const r = this.extraRoots[i];
        this.visit(r.level, r.i, r.j, focus, true);
      }
      // The car mirror needs the normal road material and grid, just the reverse frustum.
      if (view === 'rear') { draw(); return; }
      for (let k = 0; k < count; k++) {
        const state = saved[k] as MirrorHeld, t = state.tile;
        if (!state.mesh.visible) continue;
        if (!t.mirror) {
          // One coarser grid step, without moving the tile or changing its LOD boundaries.
          const index = this.wideIndex(segFor(t.level), 2);
          const geometry = new THREE.BufferGeometry();
          for (const [name, attribute] of Object.entries(state.geometry.attributes)) geometry.setAttribute(name, attribute);
          geometry.setIndex(index);
          const original = state.material as THREE.ShaderMaterial;
          const MIRROR_COAST=original.defines.COAST_SHORE;
          const mirrorUniforms={ ...original.uniforms, sourceHull: original.uniforms.hull, mirrorFocus: this.mirrorFocus };
          const material=!original.defines.STUNT_PARK?new THREE.ShaderMaterial({vertexShader: MIRROR_TERRAIN_VERT,fragmentShader: this.cartRoads ? CART_TERRAIN_FRAG : TERRAIN_FRAG,defines: { MIRROR: 1, ...(original.defines.GROUND_CLASSES ? { GROUND_CLASSES: 1 } : {}), ...(MIRROR_COAST ? { COAST_SHORE: 1, ...(original.defines.QUARRY ? { QUARRY: 1 } : {}), ...(original.defines.CAUSEWAY_RIPRAP ? { CAUSEWAY_RIPRAP: 1 } : {}) } : {}), ...(original.defines.SITE_GRAVEL ? { SITE_GRAVEL: 1 } : {}), ...(original.defines.AIRPORT ? { AIRPORT: 1 } : original.defines.JUDIQUE_ROADS ? { JUDIQUE_ROADS: 1 } : {}), ...(original.defines.ROAD_PAVEMENT ? { ROAD_PAVEMENT: 1 } : {}) },uniforms:mirrorUniforms}):new THREE.ShaderMaterial({vertexShader: MIRROR_TERRAIN_VERT,fragmentShader: STUNT_TERRAIN_FRAG,defines: {STUNT_PARK:1, MIRROR: 1, ...(original.defines.GROUND_CLASSES ? { GROUND_CLASSES: 1 } : {}), ...(MIRROR_COAST ? { COAST_SHORE: 1, ...(original.defines.QUARRY ? { QUARRY: 1 } : {}), ...(original.defines.CAUSEWAY_RIPRAP ? { CAUSEWAY_RIPRAP: 1 } : {}) } : {}), ...(original.defines.SITE_GRAVEL ? { SITE_GRAVEL: 1 } : {}), ...(original.defines.AIRPORT ? { AIRPORT: 1 } : {}) },uniforms:mirrorUniforms});
          this.applyWeather(material);
          this.paved?.applyGround(material);
          this.night?.applyGround(material);
          t.mirror = { geometry, material };
        }
        this.propertyOverlay?.applyGround(t.mirror.material);
        state.mesh.geometry = t.mirror.geometry; state.mesh.material = t.mirror.material;
      }
      draw();
    } finally {
      for (let k = 0; k < count; k++) {
        const state = saved[k] as MirrorHeld;
        state.mesh.visible = state.visible; state.mesh.geometry = state.geometry; state.mesh.material = state.material;
        ((state.material as THREE.ShaderMaterial).uniforms.hideQuad.value as THREE.Vector4).copy(state.hide);
        // Drop the references, so a tile evicted later is not kept alive by its old record.
        saved[k].tile = saved[k].mesh = saved[k].geometry = saved[k].material = null;
      }
      this.frustum.copy(frustum); this.drawn = drawn;
    }
  }

  private evict() {
    let excess = this.readyCount - this.wantedCount - SPARE_CAP;
    // Reuse only eligible candidates; ordinary frames allocate no eviction array.
    for (const t of this.tiles.values()) if (t.ready && t.level > 2 && this.frame - t.lastUsed > TILE_GRACE && !t.mesh!.visible) this.spare.push(t);
    this.spare.sort((a, b) => a.lastUsed - b.lastUsed);
    for (const t of this.spare) {
      if (excess <= 0) break;
      this.group.remove(t.mesh!);
      if (t.mask) { this.maskScene.remove(t.mask); (t.mask.material as THREE.Material).dispose(); }
      if (t.mirror) {
        for (const name of Object.keys(t.mirror.geometry.attributes)) t.mirror.geometry.deleteAttribute(name);
        t.mirror.geometry.setIndex(null); t.mirror.geometry.dispose(); t.mirror.material.dispose();
      }
      // The index and uv buffers are shared by all tiles of a mesh density; free only what this tile owns.
      const geo = t.mesh!.geometry;
      geo.deleteAttribute('uv');
      geo.setIndex(null);
      geo.dispose();
      const mat = t.mesh!.material as THREE.ShaderMaterial;
      (mat.uniforms.tNormal.value as THREE.Texture).dispose();
      if (mat.uniforms.tRoad.value !== this.noRoad) (mat.uniforms.tRoad.value as THREE.Texture).dispose();
      if (mat.uniforms.tBrook.value !== this.noBrook) (mat.uniforms.tBrook.value as THREE.Texture).dispose();
      this.roadCuts.release(t);
      (mat.uniforms.tSiteStyle?.value as THREE.Texture|undefined)?.dispose();
      mat.dispose();
      this.tiles.delete(`${t.level}/${t.i}_${t.j}`);this.dataRevision++;if(this.cartRoads)this.contactTile(t);else this.contactRevision++;
      this.readyCount--;
      t.ready = false; t.mesh = null; t.mask = null; t.mirror = null;
      t.ground = t.canopy = t.contactCanopy = null; t.road = null; t.brook = null;
      excess--;
    }
    this.spare.length = 0;
  }
}
