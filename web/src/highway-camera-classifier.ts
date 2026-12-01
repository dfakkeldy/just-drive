// Two-stage road-condition classifier + burned-in timestamp reader for the 511 Nova Scotia Mabou Highway 19 S camera.
// Runs directly in the browser on the live 320x265 JPEG via an offscreen canvas (or in Node tests on raw RGBA),
// with zero external libraries, zero proxying and zero stored camera pixels.
// Emits the exact CameraRoadInput contract from web/src/road-conditions.ts (#255).
import { LIVE_WEATHER_TTL_MS, readCachedLiveWeather } from './live-weather';
import type { CameraRoadInput, CameraRoadState } from './road-conditions';
export { CAMERA_MIN_CONFIDENCE, type CameraRoadInput, type CameraRoadState } from './road-conditions';

export type CameraClassificationState = CameraRoadState | 'night' | 'offline';

/** Optional live weather context from #255 (per-area cache in `live-weather.ts`). */
export interface ClassifierWeatherContext {
  temperatureC: number;
  /** Recent rainfall in mm (clamped to [0, 15]). */
  rainMm?: number;
  /** Recent snowfall in cm (clamped to [0, 10]). */
  snowfallCm?: number;
}

export interface ParsedCameraTimestamp {
  /** Verified epoch milliseconds parsed from the camera's burned-in AST/ADT header. */
  readonly observedAt: number;
  /** Short Atlantic clock string read from the frame (e.g. '09:38 AST'). */
  readonly clockLabel: string;
  /** Full parsed header timestamp (e.g. '2026-11-29 22:18:00 AST'). */
  readonly text: string;
  /** Worst per-glyph normalized bitmap error in [0, 1]. */
  readonly maxError: number;
}

export interface MabouImageFeatures {
  readonly kind: 'day' | 'night' | 'offline';
  readonly topBar: number;
  readonly botBar: number;
  readonly sceneMean: number;
  readonly sceneSat: number;
  readonly roadMean: number;
  readonly roadP20: number;
  readonly roadP80: number;
  readonly roadSpread: number;
  readonly snowFrac: number;
  readonly darkFrac: number;
  readonly roadToVerge: number;
  readonly roadToSky: number;
  readonly vergeSnow: number;
  readonly vergeGreen: number;
  readonly skyBlue: number;
  readonly hillFine: number;
  readonly skyMottle: number;
}

export interface CameraClassification {
  readonly state: CameraClassificationState;
  readonly confidence: number;
  readonly mode: 'gate' | 'visual' | 'fused';
  readonly features: MabouImageFeatures;
  /** Verified capture timestamp parsed from the image header, or null if unreadable. */
  readonly captureTime: ParsedCameraTimestamp | null;
  /** Non-null only for daytime live frames with a verified capture timestamp; frames of unknown age,
   * night IR frames and offline placeholders return null so #255 weather stays authoritative. */
  readonly roadInput: CameraRoadInput | null;
}

export const MABOU_CAM_WIDTH = 320;
export const MABOU_CAM_HEIGHT = 265;

const VISIBILITY_HILL_FINE_MAX = 0.0036;
const VISIBILITY_LENS_MOTTLE_MIN = 0.04;
const VISIBILITY_LENS_HILL_FINE_MAX = 0.015;
const HEADER_GLYPH_H = 9;
const HEADER_MAX_GLYPH_ERROR = 0.10;
const HEADER_MIN_GLYPH_IOU = 0.80;
const HEADER_MIN_GLYPH_RECALL = 0.82;
const HEADER_MIN_GLYPH_MARGIN = 0.08;
const HEADER_MIN_GLYPH_INK = 9;
// Hard luma contradiction bounds (across all 190,350 pixels of the 235-frame archive,
// expected-lit pixels stay >= 94 and expected-dark pixels stay <= 118).
const HEADER_HARD_DARK_MAX = 75;
const HEADER_HARD_BRIGHT_MIN = 145;

const SURF_CLASSES: readonly CameraRoadState[] = ['bare', 'wet', 'slush', 'snow'];

interface LogisticModel {
  readonly mean: readonly number[];
  readonly std: readonly number[];
  readonly weights: readonly (readonly number[])[];
  readonly bias: readonly number[];
}

// Calibrated via 5-fold stratified CV on 83 visually labelled Mabou Hwy 19 mornings
// (from the 246-image local morning archive, Dec 2025 – Jul 2026; private images never committed).
// Visual-only 5-fold CV: 79.5% overall (bare 70.8%, wet 61.1%, slush 75.0%, snow 93.8%, poor-visibility 100%).
const VISUAL_MODEL: LogisticModel = {
  mean: [0.48484, 0.41874, 0.54895, 0.1302, 0.30866, 0.18718, 0.97609, 0.58794, 0.28371, 0.02953, 0.14185],
  std: [0.10061, 0.10087, 0.12082, 0.07806, 0.35006, 0.23001, 0.34492, 0.17558, 0.32974, 0.03386, 0.1191],
  weights: [
    [0.00947, 0.15034, -0.20343, -0.50884, -0.69297, 0.04478, -0.01843, -0.14046, -0.21016, 0.30849, 0.35458],
    [-0.22574, -0.18681, -0.15927, -0.00506, 0.03898, -0.15188, 0.40759, -0.32331, -0.36099, 0.04478, -0.11915],
    [-0.10642, -0.2857, 0.06176, 0.46446, 0.14851, 0.2155, -0.32037, 0.06185, 0.08636, -0.20624, -0.20135],
    [0.32268, 0.32217, 0.30094, 0.04943, 0.50548, -0.10839, -0.06879, 0.40191, 0.48479, -0.14703, -0.03408],
  ],
  bias: [0.65209, 0.44545, -0.33744, -0.7601],
};

// Visual + weather fusion 5-fold CV: 95.2% overall (bare 100%, wet 88.9%, slush 87.5%, snow 93.8%, poor-visibility 100%).
const FUSED_MODEL: LogisticModel = {
  mean: [0.48484, 0.41874, 0.54895, 0.1302, 0.30866, 0.18718, 0.97609, 0.58794, 0.28371, 0.02953, 0.14185, 0.14505, 0.14859, 0.04156],
  std: [0.10061, 0.10087, 0.12082, 0.07806, 0.35006, 0.23001, 0.34492, 0.17558, 0.32974, 0.03386, 0.1191, 0.52996, 0.26564, 0.13493],
  weights: [
    [-0.04177, 0.07332, -0.21544, -0.42789, -0.4925, 0.07698, -0.00434, -0.15378, -0.19969, 0.17261, 0.26012, 0.48188, -0.72053, -0.12184],
    [-0.14864, -0.09264, -0.10697, -0.04589, -0.00098, -0.11918, 0.27773, -0.23208, -0.26562, 0.06252, -0.02954, 0.11706, 0.96109, -0.0959],
    [-0.11414, -0.28412, 0.05319, 0.44923, 0.05225, 0.16744, -0.24107, 0.02913, 0.02189, -0.12369, -0.21007, -0.36081, -0.32158, -0.03501],
    [0.30455, 0.30344, 0.26921, 0.02456, 0.44124, -0.12523, -0.03232, 0.35673, 0.44343, -0.11143, -0.02051, -0.23813, 0.08103, 0.25275],
  ],
  bias: [0.56703, 0.42433, -0.36195, -0.6294],
};

// Colon-anchored relative x-offsets (in units of spacing dc = c2 - c1) for YYYY-MM-DD HH:MM:SS A[S|D]T.
const HEADER_REL_X: readonly number[] = [
  -4.7353, -4.3235, -3.9118, -3.5,
  -2.9118, -2.5,
  -1.9118, -1.5,
  -0.9118, -0.5,
  0.0882, 0.5,
  1.0882, 1.5,
  2.5588,
];

// Unclipped 6x9 glyph bitmaps (6 bits per row, MSB left, preserving the middle bar at row 4).
// Verified 235/235 exact on the archive (min IoU 0.900, max pixel error 0.037) with a single rigid alignment.
export const HEADER_GLYPHS: Readonly<Record<string, readonly number[]>> = Object.freeze({
  '0': [14, 19, 17, 17, 17, 17, 17, 19, 14],
  '1': [12, 28, 4, 4, 4, 4, 4, 4, 4],
  '2': [14, 19, 17, 3, 2, 4, 8, 24, 31],
  '3': [14, 19, 1, 3, 14, 3, 1, 19, 30],
  '4': [2, 6, 6, 10, 26, 18, 63, 2, 2],
  '5': [15, 24, 16, 30, 1, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 19, 17, 17, 27, 14],
  '7': [63, 1, 3, 2, 6, 4, 4, 8, 8],
  '8': [14, 19, 17, 19, 14, 19, 17, 19, 14],
  '9': [14, 19, 17, 17, 19, 15, 3, 2, 12],
  'S': [15, 17, 16, 24, 14, 1, 1, 17, 15],
  'D': [30, 17, 16, 16, 16, 16, 16, 17, 30],
});

const DIGIT_KEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const TZ_KEYS = ['S', 'D'] as const;

function grayAt(rgba: Uint8ClampedArray | Uint8Array, width: number, x: number, y: number): number {
  const i = (y * width + x) * 4;
  return 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
}

/** Read the burned-in Atlantic timestamp (`YYYY-MM-DD HH:MM:SS AST/ADT`) from the top black caption bar.
 * Returns null if the header is missing, malformed, or does not match the fixed bitmap within HEADER_MAX_GLYPH_ERROR. */
export function extractCameraCaptureTime(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): ParsedCameraTimestamp | null {
  if (width !== MABOU_CAM_WIDTH || height !== MABOU_CAM_HEIGHT || rgba.length < width * height * 4) return null;
  let y0 = -1, y1 = -1;
  for (let y = 0; y < 24; y++) {
    let bright = 0;
    for (let x = 0; x < width; x++) {
      if (grayAt(rgba, width, x, y) > 115) bright++;
    }
    if (bright >= 8) {
      if (y0 < 0) y0 = y;
      y1 = y + 1;
    }
  }
  const bandH = y1 - y0;
  if (y0 < 0 || bandH < 6 || bandH > 14) return null;

  // Segment contiguous bright column runs in the text band and locate the two ':' colons of HH:MM:SS.
  const runs: Array<[number, number]> = [];
  let inRun = false, start = 0;
  for (let x = 0; x < width; x++) {
    let on = false;
    for (let y = y0; y < y1; y++) {
      if (grayAt(rgba, width, x, y) > 115) { on = true; break; }
    }
    if (on && !inRun) { start = x; inRun = true; }
    else if (!on && inRun) { runs.push([start, x]); inRun = false; }
  }
  if (inRun) runs.push([start, width]);

  const colons: number[] = [];
  const half = Math.floor(bandH / 2);
  for (const [rx0, rx1] of runs) {
    if (rx1 - rx0 > 3) continue;
    let topOn = false, botOn = false, midOn = false, rowsOn = 0;
    for (let ry = 0; ry < bandH; ry++) {
      let rowOn = false;
      for (let x = rx0; x < rx1; x++) {
        if (grayAt(rgba, width, x, y0 + ry) > 115) { rowOn = true; break; }
      }
      if (!rowOn) continue;
      rowsOn++;
      if (ry >= 1 && ry < half) topOn = true;
      else if (ry === half) midOn = true;
      else if (ry > half) botOn = true;
    }
    if (topOn && botOn && !midOn && rowsOn / bandH < 0.72) {
      colons.push((rx0 + rx1) / 2);
    }
  }

  let c1 = -1, c2 = -1;
  for (let a = 0; a < colons.length; a++) {
    for (let b = a + 1; b < colons.length; b++) {
      const dc = colons[b] - colons[a];
      if (dc >= 13 && dc <= 21) { c1 = colons[a]; c2 = colons[b]; }
    }
  }
  if (c1 < 0) return null;

  const dc = c2 - c1;
  const wBox = dc * 0.35;
  // Evaluate ONE rigid horizontal alignment (gdx) across all 15 slots: zero per-slot shifting prevents
  // damaged/partial glyphs from sliding sideways to impersonate another digit.
  const patchPixels = 6 * HEADER_GLYPH_H;
  let bestGlobalScore = -1;
  let bestChars: string[] | null = null;
  let worstErr = 0;

  for (const gdx of [0, -0.5, 0.5]) {
    const candChars: string[] = [];
    let sumIoU = 0;
    let candWorstErr = 0;
    let valid = true;
    for (let slot = 0; slot < HEADER_REL_X.length; slot++) {
      const cands = slot === 14 ? TZ_KEYS : DIGIT_KEYS;
      const xLeft = c1 + HEADER_REL_X[slot] * dc + gdx;
      const patch = new Uint8Array(patchPixels);
      const luma = new Float32Array(patchPixels);
      let ink = 0;
      for (let ry = 0; ry < HEADER_GLYPH_H; ry++) {
        const sy = y0 + Math.min(bandH - 1, Math.floor(((ry + 0.5) * bandH) / HEADER_GLYPH_H));
        for (let rx = 0; rx < 6; rx++) {
          const sx = Math.round(xLeft + ((rx + 0.5) * wBox) / 6);
          const g = sx >= 0 && sx < width ? grayAt(rgba, width, sx, sy) : 0;
          const bit = g > 110 ? 1 : 0;
          patch[ry * 6 + rx] = bit;
          luma[ry * 6 + rx] = g;
          ink += bit;
        }
      }
      let bestIoU = -1, secondIoU = -1, bestErr = Infinity, bestCh = '', bestRecall = 0, bestContradictions = 1;
      let zeroContradictionCount = 0;
      for (const ch of cands) {
        const rows = HEADER_GLYPHS[ch];
        let diff = 0, tp = 0, union = 0, expectedBits = 0, contradictions = 0;
        for (let ry = 0; ry < HEADER_GLYPH_H; ry++) {
          const bits = rows[ry];
          for (let rx = 0; rx < 6; rx++) {
            const idx = ry * 6 + rx;
            const expected = (bits >> (5 - rx)) & 1;
            const actual = patch[idx];
            const g = luma[idx];
            if (actual !== expected) diff++;
            if (actual && expected) tp++;
            if (actual || expected) union++;
            if (expected) {
              expectedBits++;
              if (g < HEADER_HARD_DARK_MAX) contradictions++;
            } else if (g > HEADER_HARD_BRIGHT_MIN) {
              contradictions++;
            }
          }
        }
        if (contradictions === 0) zeroContradictionCount++;
        const iou = union > 0 ? tp / union : 0;
        const err = diff / patchPixels;
        const recall = expectedBits > 0 ? tp / expectedBits : 0;
        if (iou > bestIoU || (iou === bestIoU && err < bestErr)) {
          secondIoU = bestIoU;
          bestIoU = iou;
          bestErr = err;
          bestCh = ch;
          bestRecall = recall;
          bestContradictions = contradictions;
        } else if (iou > secondIoU) {
          secondIoU = iou;
        }
      }
      if (
        bestContradictions > 0 ||
        zeroContradictionCount !== 1 ||
        ink < HEADER_MIN_GLYPH_INK ||
        bestIoU < HEADER_MIN_GLYPH_IOU ||
        bestRecall < HEADER_MIN_GLYPH_RECALL ||
        bestErr > HEADER_MAX_GLYPH_ERROR ||
        bestIoU - secondIoU < HEADER_MIN_GLYPH_MARGIN
      ) {
        valid = false;
        break;
      }
      if (bestErr > candWorstErr) candWorstErr = bestErr;
      sumIoU += bestIoU;
      candChars.push(bestCh);
    }
    if (valid && sumIoU > bestGlobalScore) {
      bestGlobalScore = sumIoU;
      bestChars = candChars;
      worstErr = candWorstErr;
    }
  }
  if (!bestChars) return null;
  const chars = bestChars;

  const s = chars.join('');
  const year = Number(s.slice(0, 4));
  const month = Number(s.slice(4, 6));
  const day = Number(s.slice(6, 8));
  const hour = Number(s.slice(8, 10));
  const minute = Number(s.slice(10, 12));
  const second = Number(s.slice(12, 14));
  const tz = s[14] === 'D' ? 'ADT' : 'AST';
  if (year < 2020 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const offsetHours = tz === 'ADT' ? 3 : 4;
  const checkDate = new Date(Date.UTC(year, month - 1, day));
  if (checkDate.getUTCFullYear() !== year || checkDate.getUTCMonth() !== month - 1 || checkDate.getUTCDate() !== day) {
    return null;
  }
  const observedAt = Date.UTC(year, month - 1, day, hour + offsetHours, minute, second);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const clockLabel = `${pad2(hour)}:${pad2(minute)} ${tz}`;
  const text = `${year}-${pad2(month)}-${pad2(day)} ${pad2(hour)}:${pad2(minute)}:${pad2(second)} ${tz}`;
  return { observedAt, clockLabel, text, maxError: worstErr };
}

function percentile(sorted: Float32Array, p: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos), hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const OFFLINE_FEATURES: MabouImageFeatures = Object.freeze({
  kind: 'offline',
  topBar: 1, botBar: 1, sceneMean: 0, sceneSat: 0,
  roadMean: 0, roadP20: 0, roadP80: 0, roadSpread: 0, snowFrac: 0, darkFrac: 0,
  roadToVerge: 0, roadToSky: 0, vergeSnow: 0, vergeGreen: 0, skyBlue: 0, hillFine: 0, skyMottle: 0,
});

/** Extract physical road, verge, sky and horizon-sharpness features from a 320x265 RGBA frame. */
export function extractMabouFeatures(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): MabouImageFeatures {
  if (width !== MABOU_CAM_WIDTH || height !== MABOU_CAM_HEIGHT || rgba.length < width * height * 4) {
    return OFFLINE_FEATURES;
  }
  const inv = 1 / 255;
  const luma = new Float32Array(width * height);
  for (let i = 0, p = 0; p < width * height; p++, i += 4) {
    luma[p] = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * inv;
  }
  let topSum = 0, topN = 0;
  for (let y = 0; y < 22; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      topSum += (rgba[i] + rgba[i + 1] + rgba[i + 2]) * (inv / 3);
      topN++;
    }
  }
  let botSum = 0, botN = 0;
  for (let y = 242; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      botSum += (rgba[i] + rgba[i + 1] + rgba[i + 2]) * (inv / 3);
      botN++;
    }
  }
  const topBar = topSum / topN;
  const botBar = botSum / botN;
  if (topBar > 0.22 || botBar > 0.22) {
    return { ...OFFLINE_FEATURES, topBar, botBar };
  }

  let sceneSum = 0, sceneSatSum = 0, sceneN = 0;
  for (let y = 26; y < 238; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x, i = p * 4;
      const r = rgba[i] * inv, g = rgba[i + 1] * inv, b = rgba[i + 2] * inv;
      sceneSum += luma[p];
      sceneSatSum += Math.max(r, g, b) - Math.min(r, g, b);
      sceneN++;
    }
  }
  const sceneMean = sceneSum / sceneN;
  const sceneSat = sceneSatSum / sceneN;
  const kind: 'day' | 'night' = sceneMean < 0.18 || sceneSat < 0.012 ? 'night' : 'day';

  const roadLumas: number[] = [];
  let roadSum = 0, snowHits = 0, darkHits = 0;
  let vergeSum = 0, vergeGreenSum = 0, vergeSnowHits = 0, vergeN = 0;
  for (let y = 145; y < 232; y++) {
    const cx = 92 + (y - 130) * 1.238;
    const hw = 5 + (y - 130) * 0.16;
    const x0 = Math.max(0, Math.floor(cx - hw));
    const x1 = Math.min(width, Math.floor(cx + hw));
    for (let x = x0; x < x1; x++) {
      const p = y * width + x, i = p * 4;
      const r = rgba[i] * inv, b = rgba[i + 2] * inv, yv = luma[p];
      roadLumas.push(yv);
      roadSum += yv;
      if (yv > 0.5 && r - b < 0.035) snowHits++;
      if (yv < 0.36) darkHits++;
    }
    const vx0 = Math.min(310, Math.floor(cx + hw + 16));
    const vx1 = Math.min(318, Math.floor(cx + hw + 55));
    for (let x = vx0; x < vx1; x++) {
      const p = y * width + x, i = p * 4;
      const r = rgba[i] * inv, g = rgba[i + 1] * inv, b = rgba[i + 2] * inv, yv = luma[p];
      const green = g - 0.5 * (r + b);
      vergeSum += yv;
      vergeGreenSum += green;
      if (yv > 0.55 && green < 0.015) vergeSnowHits++;
      vergeN++;
    }
  }
  const roadSorted = Float32Array.from(roadLumas).sort();
  const roadN = Math.max(1, roadLumas.length);
  const roadMean = roadSum / roadN;
  const roadP20 = percentile(roadSorted, 0.2);
  const roadP80 = percentile(roadSorted, 0.8);
  const roadSpread = roadP80 - roadP20;
  const snowFrac = snowHits / roadN;
  const darkFrac = darkHits / roadN;
  const vergeMean = vergeN > 0 ? vergeSum / vergeN : 0.5;
  const vergeGreen = vergeN > 0 ? vergeGreenSum / vergeN : 0;
  const vergeSnow = vergeN > 0 ? vergeSnowHits / vergeN : 0;

  let skySum = 0, skyBlueSum = 0, skyN = 0;
  for (let y = 30; y < 82; y++) {
    for (let x = 50; x < 270; x++) {
      const p = y * width + x, i = p * 4;
      skySum += luma[p];
      skyBlueSum += (rgba[i + 2] - rgba[i]) * inv;
      skyN++;
    }
  }
  const skyMean = skySum / skyN;
  const skyBlue = skyBlueSum / skyN;
  const roadToVerge = roadMean / Math.max(vergeMean, 0.15);
  const roadToSky = roadMean / Math.max(skyMean, 0.2);

  let hillFineSum = 0, hillFineN = 0;
  for (let y = 96; y < 131; y++) {
    for (let x = 90; x < 240; x++) {
      hillFineSum += Math.abs(luma[(y + 1) * width + x] - luma[y * width + x]);
      hillFineN++;
    }
  }
  const hillFine = hillFineSum / hillFineN;

  let hMotSum = 0, hMotN = 0;
  for (let y = 32; y < 80; y++) {
    for (let x = 40; x < 268; x++) {
      hMotSum += Math.abs(luma[y * width + x + 12] - 2 * luma[y * width + x + 6] + luma[y * width + x]);
      hMotN++;
    }
  }
  let vMotSum = 0, vMotN = 0;
  for (let y = 32; y < 68; y++) {
    for (let x = 40; x < 280; x++) {
      vMotSum += Math.abs(luma[(y + 12) * width + x] - 2 * luma[(y + 6) * width + x] + luma[y * width + x]);
      vMotN++;
    }
  }
  const skyMottle = hMotSum / hMotN + vMotSum / vMotN;

  return {
    kind, topBar, botBar, sceneMean, sceneSat,
    roadMean, roadP20, roadP80, roadSpread, snowFrac, darkFrac,
    roadToVerge, roadToSky, vergeSnow, vergeGreen, skyBlue, hillFine, skyMottle,
  };
}

function runLogistic(model: LogisticModel, x: readonly number[]): { state: CameraRoadState; confidence: number } {
  const logits = new Float64Array(SURF_CLASSES.length);
  let maxLogit = -Infinity;
  for (let c = 0; c < SURF_CLASSES.length; c++) {
    let z = model.bias[c];
    const w = model.weights[c];
    for (let j = 0; j < x.length; j++) {
      z += w[j] * ((x[j] - model.mean[j]) / model.std[j]);
    }
    logits[c] = z;
    if (z > maxLogit) maxLogit = z;
  }
  let sum = 0;
  const probs = new Float64Array(SURF_CLASSES.length);
  for (let c = 0; c < SURF_CLASSES.length; c++) {
    probs[c] = Math.exp(logits[c] - maxLogit);
    sum += probs[c];
  }
  let bestIdx = 0;
  for (let c = 1; c < SURF_CLASSES.length; c++) {
    if (probs[c] > probs[bestIdx]) bestIdx = c;
  }
  return { state: SURF_CLASSES[bestIdx], confidence: probs[bestIdx] / sum };
}

function validWeatherContext(wx: ClassifierWeatherContext | null | undefined): wx is ClassifierWeatherContext {
  if (!wx || !Number.isFinite(wx.temperatureC)) return false;
  if (wx.rainMm !== undefined && (!Number.isFinite(wx.rainMm) || wx.rainMm < 0)) return false;
  if (wx.snowfallCm !== undefined && (!Number.isFinite(wx.snowfallCm) || wx.snowfallCm < 0)) return false;
  return true;
}

/** Classify a Mabou Hwy 19 camera frame from raw RGBA pixels, optionally fused with live weather context.
 * Uses only a verified capture time (`options.observedAt` if explicitly supplied, otherwise parsed from the
 * frame's burned-in AST/ADT header). Frames with unknown capture time return `roadInput: null` so stale
 * frames never override #255's current weather. */
export function classifyMabouCameraPixels(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: { weather?: ClassifierWeatherContext | null; source?: string; observedAt?: number | null } = {},
): CameraClassification {
  const features = extractMabouFeatures(rgba, width, height);
  const source = options.source ?? 'mabou-hwy19';
  const captureTime = features.kind === 'offline' ? null : extractCameraCaptureTime(rgba, width, height);
  const verifiedObservedAt =
    options.observedAt !== undefined
      ? (typeof options.observedAt === 'number' && Number.isFinite(options.observedAt) ? options.observedAt : null)
      : (captureTime?.observedAt ?? null);

  if (features.kind === 'offline') {
    return { state: 'offline', confidence: 1, mode: 'gate', features, captureTime: null, roadInput: null };
  }
  if (features.kind === 'night') {
    return { state: 'night', confidence: 1, mode: 'gate', features, captureTime, roadInput: null };
  }
  if (
    features.hillFine < VISIBILITY_HILL_FINE_MAX ||
    (features.skyMottle > VISIBILITY_LENS_MOTTLE_MIN && features.hillFine < VISIBILITY_LENS_HILL_FINE_MAX)
  ) {
    const confidence = 0.9;
    return {
      state: 'poor-visibility',
      confidence,
      mode: 'gate',
      features,
      captureTime,
      roadInput: verifiedObservedAt === null
        ? null
        : { road: 'poor-visibility', visibility: 'poor', confidence, observedAt: verifiedObservedAt, source },
    };
  }
  const visVec = [
    features.roadMean, features.roadP20, features.roadP80, features.roadSpread,
    features.snowFrac, features.darkFrac, features.roadToVerge, features.roadToSky,
    features.vergeSnow, features.vergeGreen, features.skyBlue,
  ];
  const useFused = validWeatherContext(options.weather);
  const result = useFused
    ? runLogistic(FUSED_MODEL, [
        ...visVec,
        Math.max(-1, Math.min(1, options.weather!.temperatureC / 15)),
        Math.max(0, Math.min(1, (options.weather!.rainMm ?? 0) / 15)),
        Math.max(0, Math.min(1, (options.weather!.snowfallCm ?? 0) / 10)),
      ])
    : runLogistic(VISUAL_MODEL, visVec);
  return {
    state: result.state,
    confidence: result.confidence,
    mode: useFused ? 'fused' : 'visual',
    features,
    captureTime,
    roadInput: verifiedObservedAt === null
      ? null
      : { road: result.state, visibility: 'clear', confidence: result.confidence, observedAt: verifiedObservedAt, source },
  };
}

/** Read cached live weather for `areaId` from lane #255 (`web/src/live-weather.ts`) using its standard 15-minute TTL. */
export function readSharedLiveWeatherContext(nowMs = Date.now(), areaId = 'mabou'): ClassifierWeatherContext | null {
  const reading = readCachedLiveWeather(nowMs, undefined, LIVE_WEATHER_TTL_MS, areaId);
  if (!reading || !Number.isFinite(reading.temperatureC)) return null;
  if (!Number.isFinite(reading.rainMm) || reading.rainMm < 0) return null;
  if (!Number.isFinite(reading.snowfallCm) || reading.snowfallCm < 0) return null;
  return {
    temperatureC: reading.temperatureC,
    rainMm: reading.rainMm,
    snowfallCm: reading.snowfallCm,
  };
}

/** Draw a loaded cross-origin-permitted camera image onto an offscreen canvas and classify it.
 * Never fabricates `observedAt` from the browser clock; capture time comes solely from the burned-in header.
 * Returns null cleanly if the image failed to load or CORS blocks pixel access. */
export function classifyCameraImageElement(
  img: HTMLImageElement,
  options: { weather?: ClassifierWeatherContext | null; source?: string; areaId?: string } = {},
): CameraClassification | null {
  if (!img.complete || !img.naturalWidth || !img.naturalHeight) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return classifyMabouCameraPixels(data.data, canvas.width, canvas.height, {
      weather: options.weather ?? readSharedLiveWeatherContext(Date.now(), options.areaId ?? 'mabou'),
      source: options.source,
    });
  } catch {
    return null;
  }
}

export function roadConditionLabel(state: CameraClassificationState): string {
  switch (state) {
    case 'bare': return 'Bare / dry';
    case 'wet': return 'Wet road';
    case 'slush': return 'Slush';
    case 'snow': return 'Snow-covered';
    case 'poor-visibility': return 'Poor visibility';
    case 'night': return 'Night view (weather only)';
    case 'offline': return 'Camera offline';
  }
}
