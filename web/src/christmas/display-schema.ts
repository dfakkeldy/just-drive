/**
 * Schema, palettes and strict validator for per-house Christmas display files
 * (`web/src/christmas/displays/<area>-<buildingId>.json`). Pure TypeScript, no DOM or three.js.
 */
import { HOUSE_BUDGET, SHOWCASE_BUDGET } from './budgets';

export type DisplayTier = 'standard' | 'showcase';

export const DISPLAY_AREAS = ['mabou', 'porthood', 'pointtupper', 'judique', 'westbay', 'cansocauseway'] as const;
export type DisplayArea = (typeof DISPLAY_AREAS)[number];

export const PALETTES = Object.freeze({
  'warm-white': ['#ffe2a8', '#ffd27f', '#fff0cc'],
  'cool-white': ['#e6f3ff', '#cbe4ff', '#ffffff'],
  'red-green': ['#ff2a32', '#1ee05a'],
  'multicolour': ['#ff2b35', '#1ee05a', '#2e8bff', '#ffbe26', '#e042ff'],
  'blue-white': ['#3ea2ff', '#eaf6ff', '#7ec8ff'],
  'gold-red': ['#ffd059', '#ff2a32', '#ffe9a3'],
  'candy-cane': ['#ff2630', '#fff7f2'],
  'nordic': ['#ffd994', '#86d2ff', '#2cd46b'],
} as const);
export type PaletteName = keyof typeof PALETTES;

export const LIGHT_PATTERNS = ['steady', 'twinkle', 'chase', 'fade', 'wave', 'sparkle'] as const;
export type LightPattern = (typeof LIGHT_PATTERNS)[number];
export const PATTERN_ID: Record<LightPattern, number> = {
  steady: 0, twinkle: 1, chase: 2, fade: 3, wave: 4, sparkle: 5,
};

export const PRESET_IDS = ['classic-warm', 'village-festive', 'winter-icicle', 'cottage-glow', 'jolly-yard', 'maritime-pine'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export const FIGURE_KINDS = ['snowman', 'reindeer', 'deer-pair', 'nutcracker', 'present-stack', 'candy-canes', 'snow-globe', 'tree-cone'] as const;
export type FigureKind = (typeof FIGURE_KINDS)[number];

export const ANIMATION_KINDS = ['none', 'sway', 'bob', 'nod'] as const;
export type AnimationKind = (typeof ANIMATION_KINDS)[number];

export interface LightStyle {
  palette: PaletteName | readonly string[];
  pattern?: LightPattern;
  /** Cycles per second, [0.1, 4.0]. Default 1.0. */
  speed?: number;
  /** Bulb spacing in metres, [0.25, 1.5]. Default 0.45. */
  spacing?: number;
  /** Visual bulb scale, [0.6, 1.8]. Default 1.0. */
  size?: number;
  /** Catenary sag in metres, [0, 0.45]. Default 0.04. */
  droop?: number;
}

export interface EaveStringsSpec extends LightStyle {
  faces?: 'front' | 'back' | 'left' | 'right' | 'all' | 'gables' | 'eaves';
  icicles?: boolean;
}

export interface RooflineSpec extends LightStyle {
  ridge?: boolean;
  rakes?: boolean;
  faces?: 'front' | 'all';
}

export interface WindowOutlinesSpec extends LightStyle {
  faces?: 'front' | 'sides' | 'all';
  storeys?: 'ground' | 'upper' | 'all';
  candles?: boolean;
}

export interface PorchWrapSpec extends LightStyle {
  rail?: boolean;
  posts?: boolean;
  eave?: boolean;
}

export interface WreathSpec {
  target: 'door' | 'gable' | 'windows' | 'porch';
  bow?: string;
  lit?: boolean;
  palette?: PaletteName | readonly string[];
  size?: number;
}

export interface GarlandSpec {
  target: 'door' | 'porch-rail' | 'porch-eave' | 'front-eave';
  lit?: boolean;
  palette?: PaletteName | readonly string[];
  pattern?: LightPattern;
  bows?: boolean;
}

export interface YardTreeSpec extends LightStyle {
  placement: 'front-left' | 'front-right' | 'flank-door' | 'side-left' | 'side-right';
  height?: number;
  distance?: number;
  star?: boolean;
}

export interface FigureSpec {
  kind: FigureKind;
  placement: 'front-left' | 'front-right' | 'front-center' | 'porch-left' | 'porch-right' | 'side-left' | 'side-right';
  distance?: number;
  scale?: number;
  lit?: boolean;
  palette?: PaletteName | readonly string[];
  animate?: AnimationKind;
}

export interface StarOrSignSpec {
  kind: 'star' | 'snowflake' | 'sign';
  placement: 'gable-peak' | 'front-roof' | 'porch-peak' | 'yard-front';
  text?: string;
  palette?: PaletteName | readonly string[];
  pattern?: LightPattern;
  scale?: number;
}

export interface PathLightsSpec extends LightStyle {
  side?: 'both' | 'left' | 'right';
  length?: number;
  stakeKind?: 'orb' | 'candy-cane' | 'lantern';
}

export interface LightPoolSpec {
  placement: 'front-wall' | 'porch' | 'yard-left' | 'yard-right' | 'roof';
  color: string;
  intensity?: number;
}

/** Local house-frame point [uAlongFront, vOutwardFromFrontWall, yAboveBaseOrGround] in metres. */
export type LocalPoint3 = readonly [number, number, number];
export type LocalPoint2 = readonly [number, number];

export interface CustomLightStringSpec extends LightStyle {
  points: readonly LocalPoint3[];
  icicles?: boolean;
  groundRelative?: boolean;
}

export interface LightArchSpec extends LightStyle {
  from: LocalPoint2;
  to: LocalPoint2;
  height: number;
  frame?: boolean;
  frameColor?: string;
  frameRadius?: number;
  glowFrame?: boolean;
}

export interface LightNetSpec extends LightStyle {
  origin: LocalPoint3;
  right: LocalPoint3;
  up: LocalPoint3;
  cols: number;
  rows: number;
  groundRelative?: boolean;
  mask?: readonly string[];
}

interface PrimitiveBase {
  color: string;
  glow?: boolean;
  animate?: AnimationKind;
  phase?: number;
  groundRelative?: boolean;
}

export interface BoxPrimitiveSpec extends PrimitiveBase {
  kind: 'box';
  at: LocalPoint3;
  size: readonly [number, number, number];
  rot?: readonly [number, number, number];
}

export interface CylinderPrimitiveSpec extends PrimitiveBase {
  kind: 'cylinder';
  at: LocalPoint3;
  rBottom: number;
  rTop: number;
  height: number;
  segs?: number;
  rot?: readonly [number, number, number];
}

export interface SpherePrimitiveSpec extends PrimitiveBase {
  kind: 'sphere';
  at: LocalPoint3;
  radius: number | readonly [number, number, number];
  segs?: number;
}

export interface TorusPrimitiveSpec extends PrimitiveBase {
  kind: 'torus';
  at: LocalPoint3;
  radius: number;
  tube: number;
  arc?: number;
  segs?: number;
  tubeSegs?: number;
  rot?: readonly [number, number, number];
}

export interface StarPrimitiveSpec extends PrimitiveBase {
  kind: 'star';
  at: LocalPoint3;
  points?: number;
  rOuter: number;
  rInner: number;
  depth?: number;
  rot?: readonly [number, number, number];
}

export interface TubePrimitiveSpec extends PrimitiveBase {
  kind: 'tube';
  points: readonly LocalPoint3[];
  radius: number;
  segs?: number;
}

export type ShowcasePrimitiveSpec =
  | BoxPrimitiveSpec
  | CylinderPrimitiveSpec
  | SpherePrimitiveSpec
  | TorusPrimitiveSpec
  | StarPrimitiveSpec
  | TubePrimitiveSpec;

export interface HouseDisplaySpec {
  version: 1;
  tier?: DisplayTier;
  area: DisplayArea;
  buildingId: number;
  /** Optional survey centre [east, north] in EPSG:2961 so a rebake cannot attach to a moved house. */
  at?: [number, number];
  /** Short generic title for gallery labels (no personal or real business names). */
  title?: string;
  preset?: PresetId;
  eaves?: EaveStringsSpec;
  roofline?: RooflineSpec;
  windows?: WindowOutlinesSpec;
  porch?: PorchWrapSpec;
  wreaths?: WreathSpec[];
  garlands?: GarlandSpec[];
  yardTrees?: YardTreeSpec[];
  figures?: FigureSpec[];
  toppers?: StarOrSignSpec[];
  pathLights?: PathLightsSpec;
  lightPools?: LightPoolSpec[];
  /** Showcase-only custom 3D light strings in house-local coordinates. */
  lightStrings?: CustomLightStringSpec[];
  /** Showcase-only glowing walkway/yard arches. */
  lightArches?: LightArchSpec[];
  /** Showcase-only 2D bulb grids, curtains, and pixel-art matrices. */
  lightNets?: LightNetSpec[];
  /** Showcase-only sculpted 3D primitives compiled into the shared solid/glow meshes. */
  primitives?: ShowcasePrimitiveSpec[];
}

export const HEX_RE = /^#[0-9a-f]{6}$/i;
/** Explicit allowlist of generic public holiday greetings for 3D signs (never real names, brands or civic numbers). */
export const ALLOWED_SIGN_GREETINGS: readonly string[] = [
  'MERRY CHRISTMAS',
  'MERRY CHRISTMAS!',
  'HAPPY HOLIDAYS',
  'HAPPY HOLIDAYS!',
  "SEASON'S GREETINGS",
  'HAPPY NEW YEAR',
  'HAPPY NEW YEAR!',
  'JOY',
  'JOY TO THE WORLD',
  'PEACE',
  'PEACE ON EARTH',
  'NOEL',
  'HO HO HO',
  'WELCOME',
  'WARM WISHES',
  'LET IT SNOW',
  'BELIEVE',
  'WINTER WONDERLAND',
];
const ALLOWED_SIGN_SET = new Set(ALLOWED_SIGN_GREETINGS);
const FORBIDDEN_TEXT = /\b(canada\s*post|postes\s*canada|coca[\s-]?cola|walmart|sobeys|tim\s*hortons|mcdonald|disney|grinch|snoopy|peanuts|pepsi|costco|amazon|fedex|ups|purolator)\b|@|https?:\/\/|\d/i;

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isHex = (v: unknown): v is string => typeof v === 'string' && HEX_RE.test(v);
const isOneOf = (v: unknown, allowed: readonly string[]): boolean => typeof v === 'string' && allowed.includes(v);

export function resolvePalette(palette: PaletteName | readonly string[] | undefined, fallback: PaletteName = 'warm-white'): readonly string[] {
  if (!palette) return PALETTES[fallback];
  if (typeof palette === 'string') return Object.hasOwn(PALETTES, palette) ? PALETTES[palette as PaletteName] : PALETTES[fallback];
  const valid = palette.filter(isHex);
  return valid.length ? valid : PALETTES[fallback];
}

function checkUnknownKeys(obj: Record<string, unknown>, allowed: readonly string[], path: string, errors: string[]): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) errors.push(`${path}: unknown key "${key}"`);
  }
}

function validatePalette(v: unknown, path: string, errors: string[]): void {
  if (typeof v === 'string') {
    if (!Object.hasOwn(PALETTES, v)) errors.push(`${path}: unknown palette "${v}"`);
    return;
  }
  if (Array.isArray(v)) {
    if (v.length < 1 || v.length > 6 || !v.every(isHex)) {
      errors.push(`${path}: custom palette must be 1 to 6 #rrggbb hex strings`);
    }
    return;
  }
  errors.push(`${path}: palette must be a palette name or array of #rrggbb hex strings`);
}

function validateLightStyle(obj: Record<string, unknown>, path: string, errors: string[], extraKeys: readonly string[], showcase = false): void {
  checkUnknownKeys(obj, ['palette', 'pattern', 'speed', 'spacing', 'size', 'droop', ...extraKeys], path, errors);
  validatePalette(obj.palette, `${path}.palette`, errors);
  if (obj.pattern !== undefined && !isOneOf(obj.pattern, LIGHT_PATTERNS)) {
    errors.push(`${path}.pattern: must be one of ${LIGHT_PATTERNS.join(', ')}`);
  }
  if (obj.speed !== undefined && !isNum(obj.speed, 0.1, 4.0)) errors.push(`${path}.speed: must be in [0.1, 4.0]`);
  const minSp = showcase ? 0.12 : 0.25;
  if (obj.spacing !== undefined && !isNum(obj.spacing, minSp, 1.5)) errors.push(`${path}.spacing: must be in [${minSp}, 1.5]`);
  const minSz = showcase ? 0.5 : 0.6, maxSz = showcase ? 2.2 : 1.8;
  if (obj.size !== undefined && !isNum(obj.size, minSz, maxSz)) errors.push(`${path}.size: must be in [${minSz}, ${maxSz}]`);
  const maxDroop = showcase ? 0.8 : 0.45;
  if (obj.droop !== undefined && !isNum(obj.droop, 0, maxDroop)) errors.push(`${path}.droop: must be in [0, ${maxDroop}]`);
}

function validateLocalPoint3(v: unknown, path: string, errors: string[]): void {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(n => typeof n === 'number' && Number.isFinite(n))) {
    errors.push(`${path}: must be [u, v, y] finite numbers`);
    return;
  }
  if (v[0] < -22 || v[0] > 22) errors.push(`${path}[0] (u): must be in [-22, 22]`);
  if (v[1] < -16 || v[1] > 18) errors.push(`${path}[1] (v): must be in [-16, 18]`);
  if (v[2] < -0.2 || v[2] > 14) errors.push(`${path}[2] (y): must be in [-0.2, 14]`);
}

function validateLocalPoint2(v: unknown, path: string, errors: string[]): void {
  if (!Array.isArray(v) || v.length !== 2 || !v.every(n => typeof n === 'number' && Number.isFinite(n))) {
    errors.push(`${path}: must be [u, v] finite numbers`);
    return;
  }
  if (v[0] < -20 || v[0] > 20) errors.push(`${path}[0] (u): must be in [-20, 20]`);
  if (v[1] < -14 || v[1] > 18) errors.push(`${path}[1] (v): must be in [-14, 18]`);
}

function validateVec3Range(v: unknown, path: string, lo: number, hi: number, errors: string[]): void {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(n => isNum(n, lo, hi))) {
    errors.push(`${path}: must be 3 finite numbers in [${lo}, ${hi}]`);
  }
}

function validateRot3(v: unknown, path: string, errors: string[]): void {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(n => isNum(n, -360, 360))) {
    errors.push(`${path}: must be [rx, ry, rz] degrees in [-360, 360]`);
  }
}

/** Validate a per-house Christmas display JSON object. Returns a list of human-readable errors (empty = valid). */
export function validateDisplaySpec(raw: unknown, fileName?: string): string[] {
  const errors: string[] = [];
  if (!isRec(raw)) return ['root: display must be a JSON object'];
  const showcase = raw.tier === 'showcase';
  if (raw.tier !== undefined && !isOneOf(raw.tier, ['standard', 'showcase'])) {
    errors.push('tier: must be "standard" or "showcase"');
  }
  checkUnknownKeys(raw, [
    'version', 'tier', 'area', 'buildingId', 'at', 'title', 'preset',
    'eaves', 'roofline', 'windows', 'porch', 'wreaths', 'garlands',
    'yardTrees', 'figures', 'toppers', 'pathLights', 'lightPools',
    ...(showcase ? ['lightStrings', 'lightArches', 'lightNets', 'primitives'] : []),
  ], 'root', errors);

  if (raw.version !== 1) errors.push('version: must be 1');
  if (!isOneOf(raw.area, DISPLAY_AREAS)) {
    errors.push(`area: must be one of ${DISPLAY_AREAS.join(', ')}`);
  }
  if (typeof raw.buildingId !== 'number' || !Number.isSafeInteger(raw.buildingId) || raw.buildingId < 0) {
    errors.push('buildingId: must be a non-negative integer');
  }
  if (fileName) {
    const m = /^([a-z]+)-(\d+)\.json$/.exec(fileName);
    if (!m) errors.push(`fileName "${fileName}": must match <area>-<buildingId>.json`);
    else {
      if (m[1] !== raw.area) errors.push(`fileName "${fileName}": area "${m[1]}" does not match spec.area`);
      if (Number(m[2]) !== raw.buildingId) errors.push(`fileName "${fileName}": buildingId ${m[2]} does not match spec.buildingId`);
    }
  }
  if (raw.at !== undefined) {
    if (!Array.isArray(raw.at) || raw.at.length !== 2 || !raw.at.every(n => typeof n === 'number' && Number.isFinite(n))) {
      errors.push('at: must be [easting, northing] finite numbers');
    }
  }
  if (raw.title !== undefined) {
    if (typeof raw.title !== 'string' || raw.title.trim().length === 0 || raw.title.length > 64) {
      errors.push('title: must be a non-empty string up to 64 characters');
    } else if (FORBIDDEN_TEXT.test(raw.title.normalize('NFKC'))) {
      errors.push('title: contains forbidden brand, personal, or address text');
    }
  }
  if (raw.preset !== undefined && !isOneOf(raw.preset, PRESET_IDS)) {
    errors.push(`preset: must be one of ${PRESET_IDS.join(', ')}`);
  }

  if (raw.eaves !== undefined) {
    if (!isRec(raw.eaves)) errors.push('eaves: must be an object');
    else {
      validateLightStyle(raw.eaves, 'eaves', errors, ['faces', 'icicles'], showcase);
      if (raw.eaves.faces !== undefined && !isOneOf(raw.eaves.faces, ['front', 'back', 'left', 'right', 'all', 'gables', 'eaves'])) {
        errors.push('eaves.faces: invalid face selector');
      }
      if (raw.eaves.icicles !== undefined && typeof raw.eaves.icicles !== 'boolean') errors.push('eaves.icicles: must be boolean');
    }
  }
  if (raw.roofline !== undefined) {
    if (!isRec(raw.roofline)) errors.push('roofline: must be an object');
    else {
      validateLightStyle(raw.roofline, 'roofline', errors, ['ridge', 'rakes', 'faces'], showcase);
      if (raw.roofline.ridge !== undefined && typeof raw.roofline.ridge !== 'boolean') errors.push('roofline.ridge: must be boolean');
      if (raw.roofline.rakes !== undefined && typeof raw.roofline.rakes !== 'boolean') errors.push('roofline.rakes: must be boolean');
      if (raw.roofline.faces !== undefined && !isOneOf(raw.roofline.faces, ['front', 'all'])) errors.push('roofline.faces: must be front or all');
    }
  }
  if (raw.windows !== undefined) {
    if (!isRec(raw.windows)) errors.push('windows: must be an object');
    else {
      validateLightStyle(raw.windows, 'windows', errors, ['faces', 'storeys', 'candles'], showcase);
      if (raw.windows.faces !== undefined && !isOneOf(raw.windows.faces, ['front', 'sides', 'all'])) errors.push('windows.faces: invalid');
      if (raw.windows.storeys !== undefined && !isOneOf(raw.windows.storeys, ['ground', 'upper', 'all'])) errors.push('windows.storeys: invalid');
      if (raw.windows.candles !== undefined && typeof raw.windows.candles !== 'boolean') errors.push('windows.candles: must be boolean');
    }
  }
  if (raw.porch !== undefined) {
    if (!isRec(raw.porch)) errors.push('porch: must be an object');
    else {
      validateLightStyle(raw.porch, 'porch', errors, ['rail', 'posts', 'eave'], showcase);
      for (const k of ['rail', 'posts', 'eave']) {
        if (raw.porch[k] !== undefined && typeof raw.porch[k] !== 'boolean') errors.push(`porch.${k}: must be boolean`);
      }
    }
  }
  const maxWreaths = showcase ? 24 : 6;
  if (raw.wreaths !== undefined) {
    if (!Array.isArray(raw.wreaths) || raw.wreaths.length > maxWreaths) errors.push(`wreaths: array of at most ${maxWreaths} items`);
    else raw.wreaths.forEach((w, i) => {
      if (!isRec(w)) { errors.push(`wreaths[${i}]: must be an object`); return; }
      checkUnknownKeys(w, ['target', 'bow', 'lit', 'palette', 'size'], `wreaths[${i}]`, errors);
      if (!isOneOf(w.target, ['door', 'gable', 'windows', 'porch'])) errors.push(`wreaths[${i}].target: invalid`);
      if (w.bow !== undefined && !isHex(w.bow)) errors.push(`wreaths[${i}].bow: must be #rrggbb`);
      if (w.lit !== undefined && typeof w.lit !== 'boolean') errors.push(`wreaths[${i}].lit: must be boolean`);
      if (w.palette !== undefined) validatePalette(w.palette, `wreaths[${i}].palette`, errors);
      if (w.size !== undefined && !isNum(w.size, 0.7, 1.5)) errors.push(`wreaths[${i}].size: must be in [0.7, 1.5]`);
    });
  }
  const maxGarlands = showcase ? 16 : 4;
  if (raw.garlands !== undefined) {
    if (!Array.isArray(raw.garlands) || raw.garlands.length > maxGarlands) errors.push(`garlands: array of at most ${maxGarlands} items`);
    else raw.garlands.forEach((g, i) => {
      if (!isRec(g)) { errors.push(`garlands[${i}]: must be an object`); return; }
      checkUnknownKeys(g, ['target', 'lit', 'palette', 'pattern', 'bows'], `garlands[${i}]`, errors);
      if (!isOneOf(g.target, ['door', 'porch-rail', 'porch-eave', 'front-eave'])) errors.push(`garlands[${i}].target: invalid`);
      if (g.lit !== undefined && typeof g.lit !== 'boolean') errors.push(`garlands[${i}].lit: must be boolean`);
      if (g.bows !== undefined && typeof g.bows !== 'boolean') errors.push(`garlands[${i}].bows: must be boolean`);
      if (g.palette !== undefined) validatePalette(g.palette, `garlands[${i}].palette`, errors);
      if (g.pattern !== undefined && !isOneOf(g.pattern, LIGHT_PATTERNS)) errors.push(`garlands[${i}].pattern: invalid`);
    });
  }
  const maxTrees = showcase ? 24 : 4;
  if (raw.yardTrees !== undefined) {
    if (!Array.isArray(raw.yardTrees) || raw.yardTrees.length > maxTrees) errors.push(`yardTrees: array of at most ${maxTrees} items`);
    else raw.yardTrees.forEach((t, i) => {
      if (!isRec(t)) { errors.push(`yardTrees[${i}]: must be an object`); return; }
      validateLightStyle(t, `yardTrees[${i}]`, errors, ['placement', 'height', 'distance', 'star'], showcase);
      if (!isOneOf(t.placement, ['front-left', 'front-right', 'flank-door', 'side-left', 'side-right'])) {
        errors.push(`yardTrees[${i}].placement: invalid`);
      }
      if (t.height !== undefined && !isNum(t.height, 1.8, 4.5)) errors.push(`yardTrees[${i}].height: must be in [1.8, 4.5]`);
      if (t.distance !== undefined && !isNum(t.distance, 1.2, 5.5)) errors.push(`yardTrees[${i}].distance: must be in [1.2, 5.5]`);
      if (t.star !== undefined && typeof t.star !== 'boolean') errors.push(`yardTrees[${i}].star: must be boolean`);
    });
  }
  const maxFigures = showcase ? 32 : 4;
  if (raw.figures !== undefined) {
    if (!Array.isArray(raw.figures) || raw.figures.length > maxFigures) errors.push(`figures: array of at most ${maxFigures} items`);
    else raw.figures.forEach((f, i) => {
      if (!isRec(f)) { errors.push(`figures[${i}]: must be an object`); return; }
      checkUnknownKeys(f, ['kind', 'placement', 'distance', 'scale', 'lit', 'palette', 'animate'], `figures[${i}]`, errors);
      if (!isOneOf(f.kind, FIGURE_KINDS)) errors.push(`figures[${i}].kind: must be one of ${FIGURE_KINDS.join(', ')}`);
      if (!isOneOf(f.placement, ['front-left', 'front-right', 'front-center', 'porch-left', 'porch-right', 'side-left', 'side-right'])) {
        errors.push(`figures[${i}].placement: invalid`);
      }
      if (f.distance !== undefined && !isNum(f.distance, 0.8, 6.0)) errors.push(`figures[${i}].distance: must be in [0.8, 6.0]`);
      if (f.scale !== undefined && !isNum(f.scale, 0.6, 1.6)) errors.push(`figures[${i}].scale: must be in [0.6, 1.6]`);
      if (f.lit !== undefined && typeof f.lit !== 'boolean') errors.push(`figures[${i}].lit: must be boolean`);
      if (f.palette !== undefined) validatePalette(f.palette, `figures[${i}].palette`, errors);
      if (f.animate !== undefined && !isOneOf(f.animate, ANIMATION_KINDS)) errors.push(`figures[${i}].animate: invalid`);
    });
  }
  const maxToppers = showcase ? 12 : 2;
  if (raw.toppers !== undefined) {
    if (!Array.isArray(raw.toppers) || raw.toppers.length > maxToppers) errors.push(`toppers: array of at most ${maxToppers} items`);
    else raw.toppers.forEach((tp, i) => {
      if (!isRec(tp)) { errors.push(`toppers[${i}]: must be an object`); return; }
      checkUnknownKeys(tp, ['kind', 'placement', 'text', 'palette', 'pattern', 'scale'], `toppers[${i}]`, errors);
      if (!isOneOf(tp.kind, ['star', 'snowflake', 'sign'])) errors.push(`toppers[${i}].kind: invalid`);
      if (!isOneOf(tp.placement, ['gable-peak', 'front-roof', 'porch-peak', 'yard-front'])) errors.push(`toppers[${i}].placement: invalid`);
      if (tp.kind === 'sign') {
        const normalized = typeof tp.text === 'string' ? tp.text.trim().replace(/\s+/g, ' ').toUpperCase() : '';
        if (!ALLOWED_SIGN_SET.has(normalized)) {
          errors.push(`toppers[${i}].text: sign must use an approved generic holiday greeting`);
        }
      } else if (tp.text !== undefined) {
        errors.push(`toppers[${i}].text: only valid when kind is "sign"`);
      }
      if (tp.palette !== undefined) validatePalette(tp.palette, `toppers[${i}].palette`, errors);
      if (tp.pattern !== undefined && !isOneOf(tp.pattern, LIGHT_PATTERNS)) errors.push(`toppers[${i}].pattern: invalid`);
      if (tp.scale !== undefined && !isNum(tp.scale, 0.7, 1.6)) errors.push(`toppers[${i}].scale: must be in [0.7, 1.6]`);
    });
  }
  if (raw.pathLights !== undefined) {
    if (!isRec(raw.pathLights)) errors.push('pathLights: must be an object');
    else {
      validateLightStyle(raw.pathLights, 'pathLights', errors, ['side', 'length', 'stakeKind'], showcase);
      if (raw.pathLights.side !== undefined && !isOneOf(raw.pathLights.side, ['both', 'left', 'right'])) errors.push('pathLights.side: invalid');
      if (raw.pathLights.length !== undefined && !isNum(raw.pathLights.length, 2, 10)) errors.push('pathLights.length: must be in [2, 10]');
      if (raw.pathLights.stakeKind !== undefined && !isOneOf(raw.pathLights.stakeKind, ['orb', 'candy-cane', 'lantern'])) errors.push('pathLights.stakeKind: invalid');
    }
  }
  const maxPools = showcase ? SHOWCASE_BUDGET.maxLightPools : HOUSE_BUDGET.maxLightPools;
  if (raw.lightPools !== undefined) {
    if (!Array.isArray(raw.lightPools) || raw.lightPools.length > maxPools) {
      errors.push(`lightPools: array of at most ${maxPools} pools`);
    } else raw.lightPools.forEach((lp, i) => {
      if (!isRec(lp)) { errors.push(`lightPools[${i}]: must be an object`); return; }
      checkUnknownKeys(lp, ['placement', 'color', 'intensity'], `lightPools[${i}]`, errors);
      if (!isOneOf(lp.placement, ['front-wall', 'porch', 'yard-left', 'yard-right', 'roof'])) errors.push(`lightPools[${i}].placement: invalid`);
      if (!isHex(lp.color)) errors.push(`lightPools[${i}].color: must be #rrggbb`);
      if (lp.intensity !== undefined && !isNum(lp.intensity, 0.3, 2.0)) errors.push(`lightPools[${i}].intensity: must be in [0.3, 2.0]`);
    });
  }

  // Showcase-only expressive sections
  if (showcase && raw.lightStrings !== undefined) {
    if (!Array.isArray(raw.lightStrings) || raw.lightStrings.length > 64) {
      errors.push('lightStrings: array of at most 64 items');
    } else raw.lightStrings.forEach((ls, i) => {
      if (!isRec(ls)) { errors.push(`lightStrings[${i}]: must be an object`); return; }
      validateLightStyle(ls, `lightStrings[${i}]`, errors, ['points', 'icicles', 'groundRelative'], true);
      if (!Array.isArray(ls.points) || ls.points.length < 2 || ls.points.length > 48) {
        errors.push(`lightStrings[${i}].points: must have 2 to 48 [u,v,y] points`);
      } else ls.points.forEach((pt, pi) => validateLocalPoint3(pt, `lightStrings[${i}].points[${pi}]`, errors));
      if (ls.icicles !== undefined && typeof ls.icicles !== 'boolean') errors.push(`lightStrings[${i}].icicles: must be boolean`);
      if (ls.groundRelative !== undefined && typeof ls.groundRelative !== 'boolean') errors.push(`lightStrings[${i}].groundRelative: must be boolean`);
    });
  }

  if (showcase && raw.lightArches !== undefined) {
    if (!Array.isArray(raw.lightArches) || raw.lightArches.length > 24) {
      errors.push('lightArches: array of at most 24 items');
    } else raw.lightArches.forEach((la, i) => {
      if (!isRec(la)) { errors.push(`lightArches[${i}]: must be an object`); return; }
      validateLightStyle(la, `lightArches[${i}]`, errors, ['from', 'to', 'height', 'frame', 'frameColor', 'frameRadius', 'glowFrame'], true);
      validateLocalPoint2(la.from, `lightArches[${i}].from`, errors);
      validateLocalPoint2(la.to, `lightArches[${i}].to`, errors);
      if (!isNum(la.height, 1.0, 7.0)) errors.push(`lightArches[${i}].height: must be in [1.0, 7.0]`);
      if (la.frame !== undefined && typeof la.frame !== 'boolean') errors.push(`lightArches[${i}].frame: must be boolean`);
      if (la.frameColor !== undefined && !isHex(la.frameColor)) errors.push(`lightArches[${i}].frameColor: must be #rrggbb`);
      if (la.frameRadius !== undefined && !isNum(la.frameRadius, 0.02, 0.12)) errors.push(`lightArches[${i}].frameRadius: must be in [0.02, 0.12]`);
      if (la.glowFrame !== undefined && typeof la.glowFrame !== 'boolean') errors.push(`lightArches[${i}].glowFrame: must be boolean`);
    });
  }

  if (showcase && raw.lightNets !== undefined) {
    if (!Array.isArray(raw.lightNets) || raw.lightNets.length > 16) {
      errors.push('lightNets: array of at most 16 items');
    } else raw.lightNets.forEach((ln, i) => {
      if (!isRec(ln)) { errors.push(`lightNets[${i}]: must be an object`); return; }
      validateLightStyle(ln, `lightNets[${i}]`, errors, ['origin', 'right', 'up', 'cols', 'rows', 'groundRelative', 'mask'], true);
      validateLocalPoint3(ln.origin, `lightNets[${i}].origin`, errors);
      validateVec3Range(ln.right, `lightNets[${i}].right`, -20, 20, errors);
      validateVec3Range(ln.up, `lightNets[${i}].up`, -12, 12, errors);
      if (typeof ln.cols !== 'number' || !Number.isInteger(ln.cols) || ln.cols < 2 || ln.cols > 40) errors.push(`lightNets[${i}].cols: integer in [2, 40]`);
      if (typeof ln.rows !== 'number' || !Number.isInteger(ln.rows) || ln.rows < 2 || ln.rows > 32) errors.push(`lightNets[${i}].rows: integer in [2, 32]`);
      if (ln.groundRelative !== undefined && typeof ln.groundRelative !== 'boolean') errors.push(`lightNets[${i}].groundRelative: must be boolean`);
      if (ln.mask !== undefined) {
        if (!Array.isArray(ln.mask) || ln.mask.length !== ln.rows || !ln.mask.every(r => typeof r === 'string' && r.length === ln.cols && /^[. #1-6]+$/.test(r))) {
          errors.push(`lightNets[${i}].mask: must be ${ln.rows} strings of length ${ln.cols} using only ".", " ", "#", or "1"-"6"`);
        }
      }
    });
  }

  if (showcase && raw.primitives !== undefined) {
    if (!Array.isArray(raw.primitives) || raw.primitives.length > 300) {
      errors.push('primitives: array of at most 300 items');
    } else raw.primitives.forEach((pr, i) => {
      const p = `primitives[${i}]`;
      if (!isRec(pr)) { errors.push(`${p}: must be an object`); return; }
      const kind = pr.kind;
      if (!isOneOf(kind, ['box', 'cylinder', 'sphere', 'torus', 'star', 'tube'])) {
        errors.push(`${p}.kind: must be box, cylinder, sphere, torus, star, or tube`);
        return;
      }
      const baseKeys = ['kind', 'color', 'glow', 'animate', 'phase', 'groundRelative'];
      if (!isHex(pr.color)) errors.push(`${p}.color: must be #rrggbb`);
      if (pr.glow !== undefined && typeof pr.glow !== 'boolean') errors.push(`${p}.glow: must be boolean`);
      if (pr.animate !== undefined && !isOneOf(pr.animate, ANIMATION_KINDS)) errors.push(`${p}.animate: invalid`);
      if (pr.phase !== undefined && !isNum(pr.phase, -100, 100)) errors.push(`${p}.phase: must be finite in [-100, 100]`);
      if (pr.groundRelative !== undefined && typeof pr.groundRelative !== 'boolean') errors.push(`${p}.groundRelative: must be boolean`);
      if (kind === 'box') {
        checkUnknownKeys(pr, [...baseKeys, 'at', 'size', 'rot'], p, errors);
        validateLocalPoint3(pr.at, `${p}.at`, errors);
        validateVec3Range(pr.size, `${p}.size`, 0.03, 12, errors);
        if (pr.rot !== undefined) validateRot3(pr.rot, `${p}.rot`, errors);
      } else if (kind === 'cylinder') {
        checkUnknownKeys(pr, [...baseKeys, 'at', 'rBottom', 'rTop', 'height', 'segs', 'rot'], p, errors);
        validateLocalPoint3(pr.at, `${p}.at`, errors);
        if (!isNum(pr.rBottom, 0.02, 5)) errors.push(`${p}.rBottom: must be in [0.02, 5]`);
        if (!isNum(pr.rTop, 0, 5)) errors.push(`${p}.rTop: must be in [0, 5]`);
        if (!isNum(pr.height, 0.05, 12)) errors.push(`${p}.height: must be in [0.05, 12]`);
        if (pr.segs !== undefined && (!Number.isInteger(pr.segs) || !isNum(pr.segs, 3, 20))) errors.push(`${p}.segs: integer in [3, 20]`);
        if (pr.rot !== undefined) validateRot3(pr.rot, `${p}.rot`, errors);
      } else if (kind === 'sphere') {
        checkUnknownKeys(pr, [...baseKeys, 'at', 'radius', 'segs'], p, errors);
        validateLocalPoint3(pr.at, `${p}.at`, errors);
        if (typeof pr.radius === 'number') {
          if (!isNum(pr.radius, 0.03, 4)) errors.push(`${p}.radius: must be in [0.03, 4]`);
        } else {
          validateVec3Range(pr.radius, `${p}.radius`, 0.03, 4, errors);
        }
        if (pr.segs !== undefined && (!Number.isInteger(pr.segs) || !isNum(pr.segs, 6, 16))) errors.push(`${p}.segs: integer in [6, 16]`);
      } else if (kind === 'torus') {
        checkUnknownKeys(pr, [...baseKeys, 'at', 'radius', 'tube', 'arc', 'segs', 'tubeSegs', 'rot'], p, errors);
        validateLocalPoint3(pr.at, `${p}.at`, errors);
        if (!isNum(pr.radius, 0.08, 5)) errors.push(`${p}.radius: must be in [0.08, 5]`);
        if (!isNum(pr.tube, 0.02, 1.0)) errors.push(`${p}.tube: must be in [0.02, 1.0]`);
        if (pr.arc !== undefined && !isNum(pr.arc, 15, 360)) errors.push(`${p}.arc: must be in [15, 360]`);
        if (pr.segs !== undefined && (!Number.isInteger(pr.segs) || !isNum(pr.segs, 6, 24))) errors.push(`${p}.segs: integer in [6, 24]`);
        if (pr.tubeSegs !== undefined && (!Number.isInteger(pr.tubeSegs) || !isNum(pr.tubeSegs, 4, 10))) errors.push(`${p}.tubeSegs: integer in [4, 10]`);
        if (pr.rot !== undefined) validateRot3(pr.rot, `${p}.rot`, errors);
      } else if (kind === 'star') {
        checkUnknownKeys(pr, [...baseKeys, 'at', 'points', 'rOuter', 'rInner', 'depth', 'rot'], p, errors);
        validateLocalPoint3(pr.at, `${p}.at`, errors);
        if (pr.points !== undefined && (!Number.isInteger(pr.points) || !isNum(pr.points, 4, 12))) errors.push(`${p}.points: integer in [4, 12]`);
        if (!isNum(pr.rOuter, 0.1, 4)) errors.push(`${p}.rOuter: must be in [0.1, 4]`);
        if (!isNum(pr.rInner, 0.05, 3)) errors.push(`${p}.rInner: must be in [0.05, 3]`);
        if (pr.depth !== undefined && !isNum(pr.depth, 0.04, 1.0)) errors.push(`${p}.depth: must be in [0.04, 1.0]`);
        if (pr.rot !== undefined) validateRot3(pr.rot, `${p}.rot`, errors);
      } else {
        checkUnknownKeys(pr, [...baseKeys, 'points', 'radius', 'segs'], p, errors);
        if (!Array.isArray(pr.points) || pr.points.length < 2 || pr.points.length > 32) {
          errors.push(`${p}.points: must have 2 to 32 [u,v,y] points`);
        } else pr.points.forEach((pt, pi) => validateLocalPoint3(pt, `${p}.points[${pi}]`, errors));
        if (!isNum(pr.radius, 0.02, 0.6)) errors.push(`${p}.radius: must be in [0.02, 0.6]`);
        if (pr.segs !== undefined && (!Number.isInteger(pr.segs) || !isNum(pr.segs, 4, 10))) errors.push(`${p}.segs: integer in [4, 10]`);
      }
    });
  }
  return errors;
}
