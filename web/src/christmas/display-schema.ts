/**
 * Schema, palettes and strict validator for per-house Christmas display files
 * (`web/src/christmas/displays/<area>-<buildingId>.json`). Pure TypeScript, no DOM or three.js.
 */
import { HOUSE_BUDGET } from './budgets';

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

export interface HouseDisplaySpec {
  version: 1;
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

function validateLightStyle(obj: Record<string, unknown>, path: string, errors: string[], extraKeys: readonly string[]): void {
  checkUnknownKeys(obj, ['palette', 'pattern', 'speed', 'spacing', 'size', 'droop', ...extraKeys], path, errors);
  validatePalette(obj.palette, `${path}.palette`, errors);
  if (obj.pattern !== undefined && !isOneOf(obj.pattern, LIGHT_PATTERNS)) {
    errors.push(`${path}.pattern: invalid pattern "${String(obj.pattern)}"`);
  }
  if (obj.speed !== undefined && !isNum(obj.speed, 0.1, 4.0)) errors.push(`${path}.speed: must be in [0.1, 4.0]`);
  if (obj.spacing !== undefined && !isNum(obj.spacing, 0.25, 1.5)) errors.push(`${path}.spacing: must be in [0.25, 1.5]`);
  if (obj.size !== undefined && !isNum(obj.size, 0.6, 1.8)) errors.push(`${path}.size: must be in [0.6, 1.8]`);
  if (obj.droop !== undefined && !isNum(obj.droop, 0, 0.45)) errors.push(`${path}.droop: must be in [0, 0.45]`);
}

/** Validate a per-house Christmas display JSON object. Returns a list of human-readable errors (empty = valid). */
export function validateDisplaySpec(raw: unknown, fileName?: string): string[] {
  const errors: string[] = [];
  if (!isRec(raw)) return ['root: display must be a JSON object'];
  checkUnknownKeys(raw, [
    'version', 'area', 'buildingId', 'at', 'title', 'preset',
    'eaves', 'roofline', 'windows', 'porch', 'wreaths', 'garlands',
    'yardTrees', 'figures', 'toppers', 'pathLights', 'lightPools',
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
      if (m[1] !== raw.area) errors.push(`fileName "${fileName}": area "${m[1]}" does not match spec.area "${String(raw.area)}"`);
      if (Number(m[2]) !== raw.buildingId) errors.push(`fileName "${fileName}": buildingId ${m[2]} does not match spec.buildingId ${String(raw.buildingId)}`);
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
    } else if (FORBIDDEN_TEXT.test(raw.title)) {
      errors.push('title: contains forbidden brand, personal, or address text');
    }
  }
  if (raw.preset !== undefined && !isOneOf(raw.preset, PRESET_IDS)) {
    errors.push(`preset: unknown preset "${String(raw.preset)}"`);
  }

  if (raw.eaves !== undefined) {
    if (!isRec(raw.eaves)) errors.push('eaves: must be an object');
    else {
      validateLightStyle(raw.eaves, 'eaves', errors, ['faces', 'icicles']);
      if (raw.eaves.faces !== undefined && !isOneOf(raw.eaves.faces, ['front', 'back', 'left', 'right', 'all', 'gables', 'eaves'])) {
        errors.push('eaves.faces: invalid face selector');
      }
      if (raw.eaves.icicles !== undefined && typeof raw.eaves.icicles !== 'boolean') errors.push('eaves.icicles: must be boolean');
    }
  }
  if (raw.roofline !== undefined) {
    if (!isRec(raw.roofline)) errors.push('roofline: must be an object');
    else {
      validateLightStyle(raw.roofline, 'roofline', errors, ['ridge', 'rakes', 'faces']);
      if (raw.roofline.ridge !== undefined && typeof raw.roofline.ridge !== 'boolean') errors.push('roofline.ridge: must be boolean');
      if (raw.roofline.rakes !== undefined && typeof raw.roofline.rakes !== 'boolean') errors.push('roofline.rakes: must be boolean');
      if (raw.roofline.faces !== undefined && !isOneOf(raw.roofline.faces, ['front', 'all'])) errors.push('roofline.faces: must be front or all');
    }
  }
  if (raw.windows !== undefined) {
    if (!isRec(raw.windows)) errors.push('windows: must be an object');
    else {
      validateLightStyle(raw.windows, 'windows', errors, ['faces', 'storeys', 'candles']);
      if (raw.windows.faces !== undefined && !isOneOf(raw.windows.faces, ['front', 'sides', 'all'])) errors.push('windows.faces: invalid');
      if (raw.windows.storeys !== undefined && !isOneOf(raw.windows.storeys, ['ground', 'upper', 'all'])) errors.push('windows.storeys: invalid');
      if (raw.windows.candles !== undefined && typeof raw.windows.candles !== 'boolean') errors.push('windows.candles: must be boolean');
    }
  }
  if (raw.porch !== undefined) {
    if (!isRec(raw.porch)) errors.push('porch: must be an object');
    else {
      validateLightStyle(raw.porch, 'porch', errors, ['rail', 'posts', 'eave']);
      for (const k of ['rail', 'posts', 'eave']) {
        if (raw.porch[k] !== undefined && typeof raw.porch[k] !== 'boolean') errors.push(`porch.${k}: must be boolean`);
      }
    }
  }
  if (raw.wreaths !== undefined) {
    if (!Array.isArray(raw.wreaths) || raw.wreaths.length > 6) errors.push('wreaths: array of at most 6 items');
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
  if (raw.garlands !== undefined) {
    if (!Array.isArray(raw.garlands) || raw.garlands.length > 4) errors.push('garlands: array of at most 4 items');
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
  if (raw.yardTrees !== undefined) {
    if (!Array.isArray(raw.yardTrees) || raw.yardTrees.length > 4) errors.push('yardTrees: array of at most 4 items');
    else raw.yardTrees.forEach((t, i) => {
      if (!isRec(t)) { errors.push(`yardTrees[${i}]: must be an object`); return; }
      validateLightStyle(t, `yardTrees[${i}]`, errors, ['placement', 'height', 'distance', 'star']);
      if (!isOneOf(t.placement, ['front-left', 'front-right', 'flank-door', 'side-left', 'side-right'])) {
        errors.push(`yardTrees[${i}].placement: invalid`);
      }
      if (t.height !== undefined && !isNum(t.height, 1.8, 4.5)) errors.push(`yardTrees[${i}].height: must be in [1.8, 4.5]`);
      if (t.distance !== undefined && !isNum(t.distance, 1.2, 5.5)) errors.push(`yardTrees[${i}].distance: must be in [1.2, 5.5]`);
      if (t.star !== undefined && typeof t.star !== 'boolean') errors.push(`yardTrees[${i}].star: must be boolean`);
    });
  }
  if (raw.figures !== undefined) {
    if (!Array.isArray(raw.figures) || raw.figures.length > 4) errors.push('figures: array of at most 4 items');
    else raw.figures.forEach((f, i) => {
      if (!isRec(f)) { errors.push(`figures[${i}]: must be an object`); return; }
      checkUnknownKeys(f, ['kind', 'placement', 'distance', 'scale', 'lit', 'palette', 'animate'], `figures[${i}]`, errors);
      if (!isOneOf(f.kind, FIGURE_KINDS)) errors.push(`figures[${i}].kind: invalid "${String(f.kind)}"`);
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
  if (raw.toppers !== undefined) {
    if (!Array.isArray(raw.toppers) || raw.toppers.length > 2) errors.push('toppers: array of at most 2 items');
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
      validateLightStyle(raw.pathLights, 'pathLights', errors, ['side', 'length', 'stakeKind']);
      if (raw.pathLights.side !== undefined && !isOneOf(raw.pathLights.side, ['both', 'left', 'right'])) errors.push('pathLights.side: invalid');
      if (raw.pathLights.length !== undefined && !isNum(raw.pathLights.length, 2, 10)) errors.push('pathLights.length: must be in [2, 10]');
      if (raw.pathLights.stakeKind !== undefined && !isOneOf(raw.pathLights.stakeKind, ['orb', 'candy-cane', 'lantern'])) errors.push('pathLights.stakeKind: invalid');
    }
  }
  if (raw.lightPools !== undefined) {
    if (!Array.isArray(raw.lightPools) || raw.lightPools.length > HOUSE_BUDGET.maxLightPools) {
      errors.push(`lightPools: array of at most ${HOUSE_BUDGET.maxLightPools} pools`);
    } else raw.lightPools.forEach((lp, i) => {
      if (!isRec(lp)) { errors.push(`lightPools[${i}]: must be an object`); return; }
      checkUnknownKeys(lp, ['placement', 'color', 'intensity'], `lightPools[${i}]`, errors);
      if (!isOneOf(lp.placement, ['front-wall', 'porch', 'yard-left', 'yard-right', 'roof'])) errors.push(`lightPools[${i}].placement: invalid`);
      if (!isHex(lp.color)) errors.push(`lightPools[${i}].color: must be #rrggbb`);
      if (lp.intensity !== undefined && !isNum(lp.intensity, 0.3, 2.0)) errors.push(`lightPools[${i}].intensity: must be in [0.3, 2.0]`);
    });
  }
  return errors;
}
