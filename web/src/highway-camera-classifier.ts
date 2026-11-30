// Two-stage road-condition classifier for the 511 Nova Scotia Mabou Highway 19 S camera.
// Runs directly in the browser on the live 320x265 JPEG via an offscreen canvas (or in Node tests on raw RGBA),
// with zero external libraries, zero proxying and zero stored camera pixels.
// Emits the exact CameraRoadInput contract agreed with lane #1491 (web/src/road-conditions.ts).

export type CameraRoadState = 'bare' | 'wet' | 'slush' | 'snow' | 'poor-visibility';
export type CameraClassificationState = CameraRoadState | 'night' | 'offline';

/** Matches web/src/road-conditions.ts (#1491) 1-to-1 so camera readings plug straight into resolveRoadCondition / liveWeather.setCameraInput. */
export interface CameraRoadInput {
  road: CameraRoadState;
  visibility?: 'clear' | 'haze' | 'poor';
  confidence?: number;
  observedAt?: number;
  source?: string;
}

/** Optional live weather context from #1491 (localStorage mmm.liveWeather.v1 or Open-Meteo). */
export interface ClassifierWeatherContext {
  temperatureC: number;
  /** Recent rainfall in mm (current hour or recent accumulation, clamped to [0, 15]). */
  rainMm?: number;
  /** Recent snowfall in cm (current hour or recent accumulation, clamped to [0, 10]). */
  snowfallCm?: number;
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
  /** Non-null only for daytime live frames; night IR and offline placeholder frames return null so weather stays authoritative. */
  readonly roadInput: CameraRoadInput | null;
}

export const MABOU_CAM_WIDTH = 320;
export const MABOU_CAM_HEIGHT = 265;
export const CAMERA_MIN_CONFIDENCE = 0.4;

const VISIBILITY_HILL_FINE_MAX = 0.0036;
const VISIBILITY_LENS_MOTTLE_MIN = 0.04;
const VISIBILITY_LENS_HILL_FINE_MAX = 0.015;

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

/** Classify a Mabou Hwy 19 camera frame from raw RGBA pixels, optionally fused with live weather context. */
export function classifyMabouCameraPixels(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: { weather?: ClassifierWeatherContext | null; source?: string; observedAt?: number } = {},
): CameraClassification {
  const features = extractMabouFeatures(rgba, width, height);
  const source = options.source ?? 'mabou-hwy19';
  const observedAt = options.observedAt ?? Date.now();
  if (features.kind === 'offline') {
    return { state: 'offline', confidence: 1, mode: 'gate', features, roadInput: null };
  }
  if (features.kind === 'night') {
    return { state: 'night', confidence: 1, mode: 'gate', features, roadInput: null };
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
      roadInput: { road: 'poor-visibility', visibility: 'poor', confidence, observedAt, source },
    };
  }
  const visVec = [
    features.roadMean, features.roadP20, features.roadP80, features.roadSpread,
    features.snowFrac, features.darkFrac, features.roadToVerge, features.roadToSky,
    features.vergeSnow, features.vergeGreen, features.skyBlue,
  ];
  const wx = options.weather;
  const useFused = !!wx && Number.isFinite(wx.temperatureC);
  const result = useFused
    ? runLogistic(FUSED_MODEL, [
        ...visVec,
        Math.max(-1, Math.min(1, wx!.temperatureC / 15)),
        Math.max(0, Math.min(1, (wx!.rainMm ?? 0) / 15)),
        Math.max(0, Math.min(1, (wx!.snowfallCm ?? 0) / 10)),
      ])
    : runLogistic(VISUAL_MODEL, visVec);
  return {
    state: result.state,
    confidence: result.confidence,
    mode: useFused ? 'fused' : 'visual',
    features,
    roadInput: {
      road: result.state,
      visibility: 'clear',
      confidence: result.confidence,
      observedAt,
      source,
    },
  };
}

/** Read cached live weather from lane #1491's localStorage key (`mmm.liveWeather.v1`) without adding a second weather fetch. */
export function readSharedLiveWeatherContext(): ClassifierWeatherContext | null {
  try {
    const raw = localStorage.getItem('mmm.liveWeather.v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      temperatureC?: number;
      rainMm?: number;
      snowfallCm?: number;
      fetchedAt?: number;
    };
    if (typeof parsed.temperatureC !== 'number' || !Number.isFinite(parsed.temperatureC)) return null;
    if (typeof parsed.fetchedAt === 'number' && Date.now() - parsed.fetchedAt > 90 * 60_000) return null;
    return {
      temperatureC: parsed.temperatureC,
      rainMm: typeof parsed.rainMm === 'number' ? parsed.rainMm : 0,
      snowfallCm: typeof parsed.snowfallCm === 'number' ? parsed.snowfallCm : 0,
    };
  } catch {
    return null;
  }
}

/** Draw a loaded cross-origin-permitted camera image onto an offscreen canvas and classify it.
 * Returns null cleanly if the image failed to load or CORS blocks pixel access. */
export function classifyCameraImageElement(
  img: HTMLImageElement,
  options: { weather?: ClassifierWeatherContext | null; source?: string; observedAt?: number } = {},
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
      weather: options.weather ?? readSharedLiveWeatherContext(),
      source: options.source,
      observedAt: options.observedAt,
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

/** Lightweight road-grip multiplier when driving with a fresh, confident camera reading before #1491 merges.
 * Phone touch keeps an extra steering margin, matching winterRoadGrip in weather-surfaces.ts. */
export function cameraRoadGrip(input: CameraRoadInput | null | undefined, onRoad: boolean, touch?: boolean, nowMs = Date.now()): number {
  if (!input || !onRoad) return 1;
  if (input.confidence !== undefined && input.confidence < CAMERA_MIN_CONFIDENCE) return 1;
  if (input.observedAt !== undefined && nowMs - input.observedAt > 45 * 60_000) return 1;
  switch (input.road) {
    case 'snow': return touch ? 0.88 : 0.78;
    case 'slush': return touch ? 0.9 : 0.84;
    case 'wet': return touch ? 0.96 : 0.92;
    case 'poor-visibility': return touch ? 0.94 : 0.9;
    case 'bare': return 1;
  }
}
