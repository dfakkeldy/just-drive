/**
 * Generic seasonal house display presets (built on the exact same HouseDisplaySpec kit)
 * and loader for per-house showcase JSON files (`web/src/christmas/displays/<area>-<buildingId>.json`).
 */
import type { Building } from '../buildings';
import {
  PRESET_IDS,
  validateDisplaySpec,
  type DisplayArea,
  type HouseDisplaySpec,
  type PresetId,
} from './display-schema';

export type PresetBody = Omit<HouseDisplaySpec, 'version' | 'area' | 'buildingId'>;

export const DISPLAY_PRESETS: Readonly<Record<PresetId, PresetBody>> = Object.freeze({
  'classic-warm': {
    title: 'Classic Warm Eaves',
    eaves: { palette: 'warm-white', faces: 'front', pattern: 'steady', spacing: 0.55, size: 1.0 },
    windows: { palette: 'warm-white', faces: 'front', storeys: 'ground', candles: true },
    wreaths: [{ target: 'door', bow: '#c81d25', lit: true }],
    lightPools: [{ placement: 'front-wall', color: '#ffd088', intensity: 0.9 }],
  },
  'village-festive': {
    title: 'Red & Green Village',
    eaves: { palette: 'red-green', faces: 'all', pattern: 'chase', speed: 0.85, spacing: 0.6, size: 1.05 },
    porch: { palette: 'red-green', rail: true, eave: true, pattern: 'twinkle', spacing: 0.5 },
    wreaths: [{ target: 'door', bow: '#d91c28', lit: true, palette: 'warm-white' }],
    garlands: [{ target: 'door', lit: true, palette: 'warm-white', bows: true }],
    lightPools: [{ placement: 'front-wall', color: '#ff9668', intensity: 0.85 }],
  },
  'winter-icicle': {
    title: 'Blue & White Icicles',
    eaves: { palette: 'blue-white', faces: 'front', icicles: true, pattern: 'twinkle', speed: 0.7, spacing: 0.55 },
    yardTrees: [{ placement: 'front-right', palette: 'cool-white', height: 2.5, distance: 2.3, star: true, pattern: 'sparkle', spacing: 0.45 }],
    lightPools: [{ placement: 'front-wall', color: '#8ac8ff', intensity: 0.8 }],
  },
  'cottage-glow': {
    title: 'Gable Star Cottage',
    eaves: { palette: 'gold-red', faces: 'front', pattern: 'fade', speed: 0.55, spacing: 0.55 },
    roofline: { palette: 'warm-white', rakes: true, faces: 'front', pattern: 'steady', spacing: 0.65 },
    wreaths: [{ target: 'door', bow: '#c81d25', lit: true }],
    toppers: [{ kind: 'star', placement: 'gable-peak', palette: 'warm-white', scale: 1.0 }],
    pathLights: { palette: 'warm-white', stakeKind: 'lantern', side: 'both', length: 4.5, spacing: 1.1 },
    lightPools: [{ placement: 'front-wall', color: '#ffd38c', intensity: 0.9 }],
  },
  'jolly-yard': {
    title: 'Multicolour & Snowman',
    eaves: { palette: 'multicolour', faces: 'all', pattern: 'twinkle', speed: 1.0, spacing: 0.6, size: 1.1 },
    figures: [{ kind: 'snowman', placement: 'front-left', distance: 2.3, scale: 1.0, lit: true, animate: 'sway' }],
    pathLights: { palette: 'candy-cane', stakeKind: 'candy-cane', side: 'both', length: 4.5, spacing: 1.1 },
    lightPools: [{ placement: 'front-wall', color: '#ffbf7a', intensity: 0.85 }],
  },
  'maritime-pine': {
    title: 'Nordic Pine & Wreath',
    eaves: { palette: 'nordic', faces: 'front', pattern: 'wave', speed: 0.6, spacing: 0.55 },
    wreaths: [{ target: 'door', bow: '#b81d28', lit: true, palette: 'warm-white' }],
    garlands: [{ target: 'porch-eave', lit: true, palette: 'warm-white', bows: true }],
    yardTrees: [{ placement: 'flank-door', palette: 'warm-white', height: 2.3, distance: 1.9, star: true, pattern: 'steady', spacing: 0.5 }],
    lightPools: [{ placement: 'front-wall', color: '#ffd994', intensity: 0.85 }],
  },
});

/** Deterministic hash on buildingId only (rule 6: generic invented props, never real residents' decorations). */
export function houseHash(buildingId: number, salt = 0): number {
  let n = Math.imul(buildingId + 1, 0x9e3779b1) ^ Math.imul(salt + 17, 0x85ebca77);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}

/** Merge a preset base with any overrides in a HouseDisplaySpec. */
export function resolveDisplaySpec(spec: HouseDisplaySpec): HouseDisplaySpec {
  if (!spec.preset) return spec;
  const base = DISPLAY_PRESETS[spec.preset];
  return { ...base, ...spec };
}

/**
 * Deterministic generic house display selection.
 * Picks ~26% of primary standalone houses (on phone ~18%) so streets feel festive without overwhelming the frame budget.
 * `force` is used by the gallery (?xmas=gallery&house=<id>) to preview any house even without a custom JSON file.
 */
export function genericDisplayForHouse(
  area: DisplayArea,
  building: Pick<Building, 'id' | 'buildingId' | 'kind' | 'shape' | 'length' | 'width'>,
  low = false,
  force = false,
): HouseDisplaySpec | null {
  if (building.kind !== 'house' || building.shape !== undefined) return null;
  const identity = building.buildingId ?? building.id;
  if (identity !== building.id) return null;
  if (building.length < 4 || building.width < 3.5) return null;
  const threshold = low ? 0.18 : 0.26;
  if (!force && houseHash(identity, 1) >= threshold) return null;
  const presetIndex = Math.floor(houseHash(identity, 2) * PRESET_IDS.length) % PRESET_IDS.length;
  const preset = PRESET_IDS[presetIndex];
  return resolveDisplaySpec({ version: 1, area, buildingId: identity, preset });
}

// Plug-and-play loader for per-house JSON files in web/src/christmas/displays/<area>-<buildingId>.json.
// Direct call inside try/catch so Vite statically replaces import.meta.glob(...) in builds while Node checks fall back cleanly.
const customModules: Record<string, unknown> = (() => {
  try { return import.meta.glob('./displays/*.json', { eager: true, import: 'default' }); }
  catch { return {}; }
})();

const MATCH_RADIUS_M = 4;
const DISPLAY_FILE_RE = /^([a-z]+)-(\d+)\.json$/;

/** Validate and resolve one showcase-tier JSON payload (loaded on demand from /showcase/displays/<area>-<id>.json). */
export function parseShowcaseSpec(mod: unknown, fileName: string, expectedArea: DisplayArea): HouseDisplaySpec | null {
  if (!DISPLAY_FILE_RE.test(fileName)) return null;
  let errors: string[];
  try {
    errors = validateDisplaySpec(mod, fileName);
  } catch {
    console.warn(`christmas showcase ${fileName} skipped: malformed spec`);
    return null;
  }
  if (errors.length) {
    console.warn(`christmas showcase ${fileName} skipped:`, errors.join('; '));
    return null;
  }
  const raw = mod as HouseDisplaySpec;
  if (raw.tier !== 'showcase') {
    console.warn(`christmas showcase ${fileName} skipped: tier must be "showcase"`);
    return null;
  }
  if (!Array.isArray(raw.at) || raw.at.length !== 2) {
    console.warn(`christmas showcase ${fileName} skipped: missing required "at" anchor`);
    return null;
  }
  const spec = resolveDisplaySpec(raw);
  return spec.area === expectedArea ? spec : null;
}

/** Load and validate all custom per-house display specs for one area. */
export function loadAreaCustomDisplays(area: DisplayArea, rawModules: Record<string, unknown> = customModules): Map<number, HouseDisplaySpec> {
  const byId = new Map<number, HouseDisplaySpec>();
  for (const [path, mod] of Object.entries(rawModules)) {
    const fileName = path.split('/').pop() ?? path;
    let errors: string[];
    try {
      errors = validateDisplaySpec(mod, fileName);
    } catch {
      console.warn(`christmas display ${fileName} skipped: malformed spec`);
      continue;
    }
    if (errors.length) {
      console.warn(`christmas display ${fileName} skipped:`, errors.join('; '));
      continue;
    }
    const rawSpec = mod as HouseDisplaySpec;
    if (rawSpec.tier === 'showcase') {
      console.warn(`christmas display ${fileName} skipped: showcase specs must load from assets/christmas/showcase/`);
      continue;
    }
    const spec = resolveDisplaySpec(rawSpec);
    if (spec.area !== area) continue;
    byId.set(spec.buildingId, spec);
  }
  return byId;
}

/** Validate a synchronous map of showcase-tier display specs for one area (used by checks and tests). */
export function loadAreaShowcaseDisplays(area: DisplayArea, rawModules: Record<string, unknown> = {}): Map<number, HouseDisplaySpec> {
  const byId = new Map<number, HouseDisplaySpec>();
  for (const [path, mod] of Object.entries(rawModules)) {
    const fileName = path.split('/').pop() ?? path;
    const spec = parseShowcaseSpec(mod, fileName, area);
    if (spec) byId.set(spec.buildingId, spec);
  }
  return byId;
}

/** Verify optional `at` anchor against a building's surveyed centre (same 4 m guard as property-looks.ts). */
export function displayMatchesBuilding(spec: HouseDisplaySpec, building: Pick<Building, 'x' | 'y' | 'site'>): boolean {
  if (!spec.at) return true;
  const site = building.site ?? building;
  return Math.hypot(site.x - spec.at[0], site.y - spec.at[1]) <= MATCH_RADIUS_M;
}
