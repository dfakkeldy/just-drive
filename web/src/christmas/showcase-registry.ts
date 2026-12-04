/**
 * Registry of the 27 showcase houses (9 models × 3 effort levels) spread across Mabou, Port Hood and Judique.
 * Every house is a detached house on a tour-drivable loop road, spaced >= 530 m apart within its area
 * (well above the 250 m showcase minimum so every 250 m street window holds at most one showcase house).
 * No civic numbers or resident names — building IDs, surveyed EPSG:2961 coordinates and public dimensions only.
 */
import type { DisplayArea } from './display-schema';

export type ShowcaseArea = 'mabou' | 'porthood' | 'judique';
export type ShowcaseEffort = 'low' | 'medium' | 'high';
export type ShowcaseRoof = 'flat' | 'gable' | 'hip' | 'gambrel' | 'shed';
export type ShowcaseEntrance = 'none' | 'small steps' | 'front porch' | 'deck' | 'wrap-around';

export interface ShowcaseModelInfo {
  readonly id: string;
  readonly label: string;
  readonly provider: 'claudeAgent' | 'codex' | 'antigravity' | 'grok';
  readonly effortOptionId: 'effort' | 'reasoningEffort' | 'thought_level';
}

export const SHOWCASE_EFFORTS: readonly ShowcaseEffort[] = ['low', 'medium', 'high'] as const;

export const SHOWCASE_MODELS: readonly ShowcaseModelInfo[] = [
  { id: 'claude-opus-5-5', label: 'Opus 5.5', provider: 'claudeAgent', effortOptionId: 'effort' },
  { id: 'claude-fable-5-2', label: 'Fable 5.2', provider: 'claudeAgent', effortOptionId: 'effort' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', provider: 'claudeAgent', effortOptionId: 'effort' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', provider: 'claudeAgent', effortOptionId: 'effort' },
  { id: 'gpt-6.2-sol', label: 'GPT Sol', provider: 'codex', effortOptionId: 'reasoningEffort' },
  { id: 'gpt-6.2-astra', label: 'GPT Astra', provider: 'codex', effortOptionId: 'reasoningEffort' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', provider: 'antigravity', effortOptionId: 'thought_level' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', provider: 'antigravity', effortOptionId: 'thought_level' },
  { id: 'grok-4.7', label: 'Grok 4.7', provider: 'grok', effortOptionId: 'reasoningEffort' },
] as const;

export interface ShowcaseHouseEntry {
  readonly slug: string;
  readonly area: ShowcaseArea;
  readonly buildingId: number;
  /** Surveyed building centre [easting, northing] in EPSG:2961. */
  readonly at: readonly [number, number];
  /** Public road name beside the house (never a civic number). */
  readonly road: string;
  /** Public survey dimensions so clean-clone CI audits exact house geometry without data/baked. */
  readonly length: number;
  readonly width: number;
  readonly eave: number;
  readonly ridge: number;
  readonly roof: ShowcaseRoof;
  readonly axisDeg: number;
  /** True when the baked main structure carries `buildingId` (multi-part building), matching placement.ts roof selection. */
  readonly multiPart?: true;
  /** Optional baked primary wing centre when it differs from the multi-part property site `at`. */
  readonly bakedCenter?: readonly [number, number];
  /** Baked entrance kind from building-styles.json so clean-clone CI matches game porch/step anchors. */
  readonly bakedEntrance?: ShowcaseEntrance;
  /** Baked front-facade orientation from building-styles.json so clean-clone CI matches game face/window anchors. */
  readonly bakedFront?: { readonly end: boolean; readonly side: -1 | 1 };
  readonly modelId: string;
  readonly modelLabel: string;
  readonly provider: ShowcaseModelInfo['provider'];
  readonly effort: ShowcaseEffort;
  /** Deterministic shuffled slot (1..27) used for the blind-first comparison grid. */
  readonly blindIndex: number;
}

export const SHOWCASE_HOUSES: readonly ShowcaseHouseEntry[] = [
  // Opus 5.5
  { slug: 'mabou-965', area: 'mabou', buildingId: 965, at: [624408.59, 5103309.39], road: 'Highway 19', length: 16.08, width: 9.92, eave: 2.8, ridge: 5.85, roof: 'hip', axisDeg: 146, bakedEntrance: 'front porch', bakedFront: { end: true, side: -1 }, modelId: 'claude-opus-5-5', modelLabel: 'Opus 5.5', provider: 'claudeAgent', effort: 'low', blindIndex: 14 },
  { slug: 'porthood-683', area: 'porthood', buildingId: 683, at: [613375.02, 5097436.21], road: 'Main Street', length: 14.19, width: 12.77, eave: 5.2, ridge: 10.53, roof: 'gable', axisDeg: 160, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'claude-opus-5-5', modelLabel: 'Opus 5.5', provider: 'claudeAgent', effort: 'medium', blindIndex: 3 },
  { slug: 'judique-277', area: 'judique', buildingId: 277, at: [617052.09, 5081394.51], road: 'Keltic Drive', length: 12.68, width: 11.15, eave: 2.53, ridge: 5.55, roof: 'gable', axisDeg: 172, bakedEntrance: 'small steps', bakedFront: { end: false, side: 1 }, modelId: 'claude-opus-5-5', modelLabel: 'Opus 5.5', provider: 'claudeAgent', effort: 'high', blindIndex: 22 },

  // Fable 5.2
  { slug: 'porthood-43', area: 'porthood', buildingId: 43, at: [613725.02, 5096926.73], road: 'Main Street', length: 15.14, width: 8.86, eave: 6.16, ridge: 8.63, roof: 'shed', axisDeg: 159, multiPart: true, bakedCenter: [613721.36, 5096929.83], bakedEntrance: 'none', bakedFront: { end: false, side: 1 }, modelId: 'claude-fable-5-2', modelLabel: 'Fable 5.2', provider: 'claudeAgent', effort: 'low', blindIndex: 9 },
  { slug: 'judique-152', area: 'judique', buildingId: 152, at: [617847.82, 5084379.44], road: 'Highway 19', length: 13.07, width: 10.96, eave: 2.72, ridge: 6.46, roof: 'gable', axisDeg: 11, bakedEntrance: 'small steps', bakedFront: { end: false, side: 1 }, modelId: 'claude-fable-5-2', modelLabel: 'Fable 5.2', provider: 'claudeAgent', effort: 'medium', blindIndex: 26 },
  { slug: 'mabou-1618', area: 'mabou', buildingId: 1618, at: [622033.3, 5101298.43], road: 'Highway 19', length: 17.89, width: 10.85, eave: 5, ridge: 8, roof: 'gable', axisDeg: 122, bakedEntrance: 'none', bakedFront: { end: true, side: -1 }, modelId: 'claude-fable-5-2', modelLabel: 'Fable 5.2', provider: 'claudeAgent', effort: 'high', blindIndex: 5 },

  // Sonnet 5.5
  { slug: 'judique-484', area: 'judique', buildingId: 484, at: [617267, 5082960.5], road: 'Highway 19', length: 11, width: 10, eave: 4.2, ridge: 7.62, roof: 'gable', axisDeg: 0, bakedEntrance: 'none', bakedFront: { end: false, side: 1 }, modelId: 'claude-sonnet-5-5', modelLabel: 'Sonnet 5.5', provider: 'claudeAgent', effort: 'low', blindIndex: 18 },
  { slug: 'mabou-124', area: 'mabou', buildingId: 124, at: [625685.35, 5103872.36], road: 'Highway 19', length: 13.74, width: 13.63, eave: 3.45, ridge: 4.48, roof: 'gable', axisDeg: 127, bakedEntrance: 'none', modelId: 'claude-sonnet-5-5', modelLabel: 'Sonnet 5.5', provider: 'claudeAgent', effort: 'medium', blindIndex: 1 },
  { slug: 'porthood-131', area: 'porthood', buildingId: 131, at: [613759.9, 5096237.22], road: 'Main Street', length: 9.26, width: 6.77, eave: 3, ridge: 5, roof: 'gable', axisDeg: 176, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'claude-sonnet-5-5', modelLabel: 'Sonnet 5.5', provider: 'claudeAgent', effort: 'high', blindIndex: 12 },

  // Haiku 5.5
  { slug: 'mabou-1197', area: 'mabou', buildingId: 1197, at: [623737.17, 5103495.03], road: 'Birch Street', length: 18.21, width: 12.98, eave: 4.5, ridge: 6.2, roof: 'shed', axisDeg: 125, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'claude-haiku-5-5', modelLabel: 'Haiku 5.5', provider: 'claudeAgent', effort: 'low', blindIndex: 25 },
  { slug: 'porthood-1708', area: 'porthood', buildingId: 1708, at: [615956.49, 5090710.55], road: 'Colin L Drive', length: 11, width: 8, eave: 2.9, ridge: 5.4, roof: 'gable', axisDeg: 21.88, bakedEntrance: 'none', bakedFront: { end: false, side: 1 }, modelId: 'claude-haiku-5-5', modelLabel: 'Haiku 5.5', provider: 'claudeAgent', effort: 'medium', blindIndex: 7 },
  { slug: 'judique-514', area: 'judique', buildingId: 514, at: [617823.67, 5083202.47], road: 'Hillsdale Road', length: 14.98, width: 11.34, eave: 2.54, ridge: 4.83, roof: 'gable', axisDeg: 70, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'claude-haiku-5-5', modelLabel: 'Haiku 5.5', provider: 'claudeAgent', effort: 'high', blindIndex: 16 },

  // GPT Sol
  { slug: 'porthood-1098', area: 'porthood', buildingId: 1098, at: [615616.43, 5092013.99], road: 'Highway 19', length: 13.19, width: 10.52, eave: 2.6, ridge: 4.66, roof: 'gable', axisDeg: 171, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'gpt-6.2-sol', modelLabel: 'GPT Sol', provider: 'codex', effort: 'low', blindIndex: 20 },
  { slug: 'judique-259', area: 'judique', buildingId: 259, at: [619225.18, 5084837.93], road: 'Gussieville Road', length: 17.42, width: 12.34, eave: 2.58, ridge: 5.06, roof: 'gable', axisDeg: 29, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'gpt-6.2-sol', modelLabel: 'GPT Sol', provider: 'codex', effort: 'medium', blindIndex: 4 },
  { slug: 'mabou-175', area: 'mabou', buildingId: 175, at: [623589.97, 5102711.36], road: 'Highway 19', length: 10.86, width: 10.14, eave: 3, ridge: 5, roof: 'gable', axisDeg: 55, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'gpt-6.2-sol', modelLabel: 'GPT Sol', provider: 'codex', effort: 'high', blindIndex: 11 },

  // GPT Astra
  { slug: 'judique-426', area: 'judique', buildingId: 426, at: [618067.61, 5085781.41], road: 'Rear Intervale Road', length: 13.14, width: 11.13, eave: 2.77, ridge: 4.52, roof: 'gable', axisDeg: 56, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'gpt-6.2-astra', modelLabel: 'GPT Astra', provider: 'codex', effort: 'low', blindIndex: 27 },
  { slug: 'mabou-1066', area: 'mabou', buildingId: 1066, at: [627902.02, 5102563.89], road: 'Murray Hill Road', length: 24.07, width: 8, eave: 2.23, ridge: 4.08, roof: 'gable', axisDeg: 82, bakedEntrance: 'none', modelId: 'gpt-6.2-astra', modelLabel: 'GPT Astra', provider: 'codex', effort: 'medium', blindIndex: 15 },
  { slug: 'porthood-720', area: 'porthood', buildingId: 720, at: [613994, 5094135], road: 'Highway 19', length: 12, width: 10, eave: 3.51, ridge: 6.17, roof: 'gable', axisDeg: 0, bakedEntrance: 'front porch', bakedFront: { end: false, side: -1 }, modelId: 'gpt-6.2-astra', modelLabel: 'GPT Astra', provider: 'codex', effort: 'high', blindIndex: 8 },

  // Gemini 4 Neon
  { slug: 'mabou-1668', area: 'mabou', buildingId: 1668, at: [625904.95, 5104363.51], road: 'Highway 19', length: 18.47, width: 13.6, eave: 3.19, ridge: 6.83, roof: 'gable', axisDeg: 27, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'gemini-4-neon', modelLabel: 'Gemini 4 Neon', provider: 'antigravity', effort: 'low', blindIndex: 2 },
  { slug: 'porthood-464', area: 'porthood', buildingId: 464, at: [614997.62, 5096421.42], road: 'Highway 19', length: 17.86, width: 12.85, eave: 3.15, ridge: 4.63, roof: 'gable', axisDeg: 96, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'gemini-4-neon', modelLabel: 'Gemini 4 Neon', provider: 'antigravity', effort: 'medium', blindIndex: 21 },
  { slug: 'judique-151', area: 'judique', buildingId: 151, at: [619338.43, 5084313.04], road: 'Gussieville Road', length: 9.58, width: 5.77, eave: 2.29, ridge: 6.75, roof: 'shed', axisDeg: 27, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'gemini-4-neon', modelLabel: 'Gemini 4 Neon', provider: 'antigravity', effort: 'high', blindIndex: 10 },

  // Gemini 4 Carbon
  { slug: 'porthood-1518', area: 'porthood', buildingId: 1518, at: [616096.64, 5096399], road: 'Highway 19', length: 12, width: 9.28, eave: 3.13, ridge: 5.53, roof: 'gable', axisDeg: 0, bakedEntrance: 'deck', bakedFront: { end: true, side: 1 }, modelId: 'gemini-4-carbon', modelLabel: 'Gemini 4 Carbon', provider: 'antigravity', effort: 'low', blindIndex: 19 },
  { slug: 'mabou-1411', area: 'mabou', buildingId: 1411, at: [617177.22, 5096916.81], road: 'Highway 19', length: 17.4, width: 15.76, eave: 4.8, ridge: 7.59, roof: 'gable', axisDeg: 98, bakedEntrance: 'none', bakedFront: { end: true, side: -1 }, modelId: 'gemini-4-carbon', modelLabel: 'Gemini 4 Carbon', provider: 'antigravity', effort: 'medium', blindIndex: 6 },
  { slug: 'porthood-1823', area: 'porthood', buildingId: 1823, at: [617358.87, 5103170.56], road: 'Little Mabou Road', length: 14.25, width: 8.5, eave: 2.23, ridge: 5.71, roof: 'gable', axisDeg: 95, bakedEntrance: 'none', bakedFront: { end: false, side: -1 }, modelId: 'gemini-4-carbon', modelLabel: 'Gemini 4 Carbon', provider: 'antigravity', effort: 'high', blindIndex: 24 },

  // Grok 4.7
  { slug: 'mabou-207', area: 'mabou', buildingId: 207, at: [618247.05, 5097043.29], road: 'Highway 19', length: 17.79, width: 12.65, eave: 2.63, ridge: 4.79, roof: 'gable', axisDeg: 84, bakedEntrance: 'none', bakedFront: { end: false, side: 1 }, modelId: 'grok-4.7', modelLabel: 'Grok 4.7', provider: 'grok', effort: 'low', blindIndex: 13 },
  { slug: 'porthood-1810', area: 'porthood', buildingId: 1810, at: [615368.25, 5101870.25], road: 'Little Mabou Road', length: 19.37, width: 10.18, eave: 2.47, ridge: 5.1, roof: 'gable', axisDeg: 45, bakedEntrance: 'none', bakedFront: { end: false, side: 1 }, modelId: 'grok-4.7', modelLabel: 'Grok 4.7', provider: 'grok', effort: 'medium', blindIndex: 23 },
  { slug: 'mabou-118', area: 'mabou', buildingId: 118, at: [626348.27, 5105085.6], road: 'Highway 19', length: 11.07, width: 8.96, eave: 3, ridge: 5, roof: 'gable', axisDeg: 38, bakedEntrance: 'front porch', bakedFront: { end: false, side: 1 }, modelId: 'grok-4.7', modelLabel: 'Grok 4.7', provider: 'grok', effort: 'high', blindIndex: 17 },
] as const;

export const SHOWCASE_AREA_ORDER: readonly ShowcaseArea[] = ['mabou', 'porthood', 'judique'] as const;

const BY_SLUG = new Map<string, ShowcaseHouseEntry>(SHOWCASE_HOUSES.map(h => [h.slug, h]));

export function showcaseHousesForArea(area: DisplayArea): readonly ShowcaseHouseEntry[] {
  return SHOWCASE_HOUSES.filter(h => h.area === area);
}

export function showcaseIdsForArea(area: DisplayArea): ReadonlySet<number> {
  return new Set(showcaseHousesForArea(area).map(h => h.buildingId));
}

export function showcaseHouseBySlug(slug: string): ShowcaseHouseEntry | undefined {
  return BY_SLUG.get(slug);
}

export function isShowcaseHouse(area: DisplayArea, buildingId: number): boolean {
  return BY_SLUG.has(`${area}-${buildingId}`);
}
