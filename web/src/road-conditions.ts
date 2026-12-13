// Road surface conditions, grip multipliers, local bridge/shaded-hill black ice,
// mid-shift weather changes, and two-source merging (weather + 511 highway camera #1495).
// Pure TypeScript with no three.js or DOM so Node checks can test every rule and mutant.
import type { Mood, Rain } from './weather';
import type { LiveWeatherReading, SnowIntensity } from './live-weather';
import { SNOW_DEPTH, snowAmount, snowCoverFromDepth } from './live-weather';
export { SNOW_DEPTH, snowCoverFromDepth };

export type RoadCondition = 'dry' | 'wet' | 'slush' | 'snow' | 'black-ice';
export type RoadKindGroup = 'highway' | 'paved' | 'gravel' | 'track';

export interface RoadConditionsByKind {
  readonly highway: RoadCondition;
  readonly paved: RoadCondition;
  readonly gravel: RoadCondition;
  readonly track: RoadCondition;
}

/** Map a terrain Surface.kind (or deckRoadKind) to a road-condition group. Defaults to 'paved' when omitted. */
export function classifyRoadKind(roadKind?: number): RoadKindGroup {
  if (roadKind === 1) return 'highway';
  if (roadKind === 2 || roadKind === 9 || roadKind === 13) return 'paved';
  if (roadKind === 3 || roadKind === 8) return 'gravel';
  if (roadKind === 4 || roadKind === 5) return 'track';
  return 'paved';
}

/**
 * Optional highway road-condition report (seam for future 511 winter road feed, grok-bots#1702).
 * Applies only to numbered highways (roadKind === 1); side roads keep weather and snow-depth conditions.
 */
export interface HighwayRoadReport {
  condition: RoadCondition;
  /** True when the report notes icy patches on bridges and shaded hills. */
  icyPatches?: boolean;
  /** True when the report notes poor visibility. */
  poorVisibility?: boolean;
  /** Epoch milliseconds when the report was issued; reports older than ROAD_REPORT_MAX_AGE_MS are ignored. */
  observedAt?: number;
  /** Optional section or source identifier. */
  source?: string;
}

export const ROAD_REPORT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function isHighwayReportFresh(
  report: HighwayRoadReport | null | undefined,
  nowMs = Date.now(),
): report is HighwayRoadReport {
  if (!report || typeof report !== 'object') return false;
  if (!['dry', 'wet', 'slush', 'snow', 'black-ice'].includes(report.condition)) return false;
  if (report.observedAt !== undefined) {
    if (!Number.isFinite(report.observedAt)) return false;
    const age = nowMs - report.observedAt;
    if (age < -60_000 || age > ROAD_REPORT_MAX_AGE_MS) return false;
  }
  return true;
}

/** Visual road-surface snow amount (0..1) matching a road kind's resolved condition so look and grip agree. */
export function roadVisualSnow(
  condition: RoadCondition,
  winterCover: number,
  kind: 'highway' | 'paved' | 'gravel',
): number {
  if (condition === 'dry' || condition === 'wet' || condition === 'black-ice') return 0;
  if (condition === 'slush') {
    return kind === 'gravel' ? Math.max(0.45, Math.min(0.70, 0.35 + winterCover * 0.35)) : 0.45;
  }
  if (kind === 'gravel') {
    return Math.max(0.62, Math.min(0.96, 0.54 + winterCover * 0.42));
  }
  return 0.85;
}

/** Road state classified from an external source such as the 511 Nova Scotia highway camera (#1495). */
export type CameraRoadState = 'bare' | 'wet' | 'slush' | 'snow' | 'poor-visibility';

export interface CameraRoadInput {
  road: CameraRoadState;
  visibility?: 'clear' | 'haze' | 'poor';
  /** Classifier confidence 0..1; readings below CAMERA_MIN_CONFIDENCE are ignored. */
  confidence?: number;
  /** Epoch milliseconds when the camera frame was captured; stale readings are ignored. */
  observedAt?: number;
  /** Optional camera identifier (e.g. 'mabou-hwy19', 'canso-causeway'). */
  source?: string;
}

export const CAMERA_MIN_CONFIDENCE = 0.4;
export const CAMERA_MAX_AGE_MS = 45 * 60 * 1000;

export interface WeatherRoadInput {
  mood: Mood;
  rain: Rain;
  snowfallIntensity: SnowIntensity;
  temperatureC: number;
  windKmh: number;
  windDirDeg: number;
  freezingRain: boolean;
  winterGround: boolean;
  /** Snow depth on the ground in cm, or null/undefined when unknown (null keeps calendar winterGround behaviour). */
  snowDepthCm?: number | null;
  /** True when a recent thaw preceded current frost (from optional hourly weather history). */
  recentThaw?: boolean;
  /** Snowfall accumulated over the past ~6 hours in cm (from optional hourly weather history). */
  recentSnowfallCm?: number;
}

export interface RoadForecast {
  baseCondition: RoadCondition;
  /** Resolved road condition per road kind (highways/paved ploughed; gravel/tracks keep snowpack). */
  roadConditions: RoadConditionsByKind;
  /** True when bridges and shaded hills can hold black ice even if flat roadbeds are wet/slush/snow. */
  blackIceRisk: boolean;
  /** True when highway bridges and shaded hills hold black-ice risk (includes highway-only road reports). */
  highwayBlackIceRisk?: boolean;
  /** True when fog/blowing snow or camera poor-visibility raises haze. */
  poorVisibility: boolean;
  /** True when a plough or camera 'bare' observation has cleared snow from the road surface. */
  ploughed: boolean;
  /** Target terrain snow-cover uniform (0..1). */
  winterCover: number;
  /** Target road-surface snow amount (0..1) on highways, paved roads and gravel roads so look agrees with grip. */
  highwayRoadSnow: number;
  pavedRoadSnow: number;
  gravelRoadSnow: number;
  /** Target terrain road-wetness uniform (0..1). */
  rainWet: number;
  /** Active weather visuals driven by this forecast. */
  mood: Mood;
  rain: Rain;
  snowfallIntensity: SnowIntensity;
  precipAmount: number;
  temperatureC: number;
  windKmh: number;
  windDirDeg: number;
  freezingRain: boolean;
  /** Which source(s) produced this forecast. */
  source: 'weather' | 'weather+camera' | 'weather+report' | 'shift-event';
}

export const ROAD_GRIP: Readonly<Record<RoadCondition, { desktop: number; touch: number }>> = Object.freeze({
  dry: Object.freeze({ desktop: 1, touch: 1 }),
  wet: Object.freeze({ desktop: 0.88, touch: 0.94 }),
  slush: Object.freeze({ desktop: 0.78, touch: 0.88 }),
  snow: Object.freeze({ desktop: 0.72, touch: 0.85 }),
  'black-ice': Object.freeze({ desktop: 0.48, touch: 0.68 }),
});

/** Road-surface grip multiplier. Off-road surfaces keep their existing grip (1). Touch keeps an easier margin. */
export function roadSurfaceGrip(condition: RoadCondition, onRoad: boolean, touch?: boolean): number {
  if (!onRoad) return 1;
  const entry = ROAD_GRIP[condition] ?? ROAD_GRIP.dry;
  return touch ? entry.touch : entry.desktop;
}

export type TerrainRoadGrip = (
  onRoad: boolean, onBridge: boolean, slopeF: number, slopeR: number,
  fx: number, fz: number, rx: number, rz: number, touch?: boolean, roadKind?: number,
) => number;

const terrainRoadGrips = new WeakMap<object, TerrainRoadGrip>();

/** Attach a dynamic road-grip evaluator to a terrain instance without modifying Terrain's source/schema. */
export function setTerrainRoadGrip(terrain: object, evaluator: TerrainRoadGrip | null): void {
  if (evaluator) terrainRoadGrips.set(terrain, evaluator);
  else terrainRoadGrips.delete(terrain);
}

export function getTerrainRoadGrip(terrain: object | null | undefined): TerrainRoadGrip | undefined {
  return terrain ? terrainRoadGrips.get(terrain) : undefined;
}

/** Build a WeatherRoadInput from a live Open-Meteo reading and the active winter-ground flag. */
export function weatherInputFromLive(reading: LiveWeatherReading, winterGround: boolean): WeatherRoadInput {
  const hasDepth = typeof reading.snowDepthCm === 'number' && Number.isFinite(reading.snowDepthCm) && reading.snowDepthCm >= 0;
  return {
    mood: reading.mood,
    rain: reading.rain,
    snowfallIntensity: reading.snowfallIntensity,
    temperatureC: reading.temperatureC,
    windKmh: reading.windKmh,
    windDirDeg: reading.windDirDeg,
    freezingRain: reading.freezingRain,
    // When snow depth is known, depth alone decides ground snow regardless of calendar month.
    // When depth is null, keep legacy calendar winterGround gated by cold live temperature.
    winterGround: hasDepth
      ? (reading.snowDepthCm as number) > SNOW_DEPTH.noneCm
      : reading.mood === 'snow' || (winterGround && reading.temperatureC <= 2.5),
    snowDepthCm: hasDepth ? reading.snowDepthCm : null,
    recentThaw: reading.recentThaw,
    recentSnowfallCm: reading.recentSnowfallCm,
  };
}

/** Fallback WeatherRoadInput when no live reading is available yet (derived from clock/season/mood). */
export function weatherInputFromFallback(
  mood: Mood,
  rain: Rain,
  winterGround: boolean,
  month: number,
): WeatherRoadInput {
  const coldMonth = month === 12 || month === 1 || month === 2 || month === 3;
  const shoulder = month === 11 || month === 4;
  const temperatureC = mood === 'snow' ? -3 : winterGround ? -2 : coldMonth ? -1 : shoulder ? 4 : 12;
  return {
    mood,
    rain,
    snowfallIntensity: mood === 'snow' ? 'steady' : 'none',
    temperatureC,
    windKmh: 12,
    windDirDeg: 290,
    freezingRain: false,
    winterGround,
  };
}

export function isCameraInputFresh(camera: CameraRoadInput | null | undefined, nowMs = Date.now()): camera is CameraRoadInput {
  if (!camera || typeof camera !== 'object') return false;
  if (!['bare', 'wet', 'slush', 'snow', 'poor-visibility'].includes(camera.road)) return false;
  if (camera.confidence !== undefined && (!Number.isFinite(camera.confidence) || camera.confidence < CAMERA_MIN_CONFIDENCE)) return false;
  if (camera.observedAt !== undefined) {
    if (!Number.isFinite(camera.observedAt)) return false;
    const age = nowMs - camera.observedAt;
    if (age < -60_000 || age > CAMERA_MAX_AGE_MS) return false;
  }
  return true;
}

export function forecastsEqual(a: RoadForecast, b: RoadForecast): boolean {
  return a.baseCondition === b.baseCondition
    && a.roadConditions.highway === b.roadConditions.highway
    && a.roadConditions.paved === b.roadConditions.paved
    && a.roadConditions.gravel === b.roadConditions.gravel
    && a.roadConditions.track === b.roadConditions.track
    && a.blackIceRisk === b.blackIceRisk
    && a.highwayBlackIceRisk === b.highwayBlackIceRisk
    && a.poorVisibility === b.poorVisibility
    && a.ploughed === b.ploughed
    && a.winterCover === b.winterCover
    && a.highwayRoadSnow === b.highwayRoadSnow
    && a.pavedRoadSnow === b.pavedRoadSnow
    && a.gravelRoadSnow === b.gravelRoadSnow
    && a.rainWet === b.rainWet
    && a.mood === b.mood
    && a.rain === b.rain
    && a.snowfallIntensity === b.snowfallIntensity
    && a.precipAmount === b.precipAmount
    && a.freezingRain === b.freezingRain
    && a.source === b.source;
}

function precipFor(mood: Mood, rain: Rain, snow: SnowIntensity): number {
  if (mood === 'snow') return snowAmount(snow === 'none' ? 'steady' : snow);
  if (mood === 'rain') return rain === 'drizzle' ? 0.35 : rain === 'downpour' ? 1 : 0.65;
  return 0;
}

/**
 * Resolve road conditions from weather data plus optional camera (#1495) and highway road report (grok-bots#1702).
 * Freezing rain from weather always keeps black-ice risk because cameras and reports cannot reliably spot clear glaze.
 * When `weather.snowDepthCm` is known (>= 0), snow depth controls ground cover and gravel/track snowpack in every month;
 * when null/undefined, legacy calendar `winterGround` behaviour stays unchanged.
 */
export function resolveRoadCondition(
  weather: WeatherRoadInput,
  camera?: CameraRoadInput | null,
  nowMs = Date.now(),
  highwayReport?: HighwayRoadReport | null,
): RoadForecast {
  const freezingRain = weather.freezingRain || (weather.mood === 'rain' && weather.temperatureC <= 0.5);
  const hasDepth = typeof weather.snowDepthCm === 'number' && Number.isFinite(weather.snowDepthCm) && weather.snowDepthCm >= 0;
  const depthCm = hasDepth ? (weather.snowDepthCm as number) : null;
  const hasGroundSnow = depthCm !== null && depthCm > SNOW_DEPTH.noneCm;
  const hasGravelSnow = depthCm !== null && depthCm > SNOW_DEPTH.gravelSnowCm;
  const recentSnow = weather.recentSnowfallCm ?? 0;
  const coldWinterGround = !hasDepth && weather.winterGround && weather.temperatureC <= 2.5;
  let baseCondition: RoadCondition = 'dry';
  let ploughed = false;

  if (freezingRain) {
    baseCondition = 'black-ice';
  } else if (hasDepth) {
    if (weather.mood === 'snow') {
      if (weather.snowfallIntensity === 'heavy') {
        baseCondition = weather.temperatureC >= 1.0 ? 'slush' : 'snow';
      } else if (weather.snowfallIntensity === 'steady') {
        baseCondition = weather.temperatureC <= -2 ? 'snow' : 'slush';
      } else {
        baseCondition = weather.temperatureC <= -1 ? 'slush' : 'wet';
      }
    } else if (weather.mood === 'rain') {
      baseCondition = 'wet';
    } else if (recentSnow >= SNOW_DEPTH.recentHeavySnowCm) {
      baseCondition = 'slush';
      ploughed = true;
    } else if (hasGroundSnow && (weather.temperatureC > SNOW_DEPTH.meltWetC || recentSnow >= SNOW_DEPTH.recentLightSnowCm)) {
      baseCondition = 'wet';
      ploughed = true;
    } else {
      baseCondition = 'dry';
      ploughed = hasGroundSnow;
    }
  } else if (weather.mood === 'snow') {
    baseCondition = weather.temperatureC >= 0.5 && weather.temperatureC <= 2.5 ? 'slush' : 'snow';
  } else if (weather.mood === 'rain') {
    baseCondition = 'wet';
  } else if (coldWinterGround) {
    baseCondition = weather.temperatureC > 0 ? 'slush' : 'snow';
  }

  let gravelCondition: RoadCondition = baseCondition;
  if (hasDepth) {
    if (freezingRain) {
      gravelCondition = 'black-ice';
    } else if (weather.mood === 'snow') {
      if (weather.temperatureC > 1.0 && !hasGravelSnow) gravelCondition = 'slush';
      else if (weather.temperatureC > SNOW_DEPTH.gravelFreezeC && weather.snowfallIntensity !== 'heavy') gravelCondition = 'slush';
      else gravelCondition = 'snow';
    } else if (weather.mood === 'rain') {
      gravelCondition = hasGravelSnow && weather.temperatureC <= 3 ? 'slush' : 'wet';
    } else if (hasGravelSnow) {
      gravelCondition = weather.temperatureC > SNOW_DEPTH.gravelFreezeC ? 'slush' : 'snow';
    } else {
      gravelCondition = 'dry';
    }
  }

  let highwayCondition: RoadCondition = baseCondition;
  let pavedCondition: RoadCondition = baseCondition;
  let trackCondition: RoadCondition = gravelCondition;
  let poorVisibility = weather.mood === 'fog' || (weather.mood === 'snow' && weather.snowfallIntensity === 'heavy' && weather.windKmh >= 35);
  let source: RoadForecast['source'] = 'weather';

  if (isCameraInputFresh(camera, nowMs)) {
    source = 'weather+camera';
    if (camera.visibility === 'poor' || camera.road === 'poor-visibility') poorVisibility = true;
    if (!freezingRain) {
      if (camera.road === 'bare') {
        baseCondition = 'dry';
        ploughed = hasDepth ? hasGroundSnow : coldWinterGround;
      } else if (camera.road === 'wet') {
        baseCondition = 'wet';
        ploughed = hasDepth ? hasGroundSnow : coldWinterGround;
      } else if (camera.road === 'slush') {
        baseCondition = 'slush';
      } else if (camera.road === 'snow') {
        baseCondition = 'snow';
      }
      if (camera.road !== 'poor-visibility') {
        highwayCondition = baseCondition;
        pavedCondition = baseCondition;
        if (!hasDepth) {
          gravelCondition = baseCondition;
          trackCondition = baseCondition;
        }
      }
    }
  }

  const weatherHighwayCondition = highwayCondition;
  let reportIcyPatches = false;
  if (isHighwayReportFresh(highwayReport, nowMs)) {
    if (highwayReport.poorVisibility) poorVisibility = true;
    if (highwayReport.icyPatches && weather.temperatureC <= 2.5) reportIcyPatches = true;
    if (!freezingRain) {
      const heavySnowWins = weather.mood === 'snow' && weather.snowfallIntensity === 'heavy'
        && (highwayReport.condition === 'dry' || highwayReport.condition === 'wet');
      if (!heavySnowWins) {
        highwayCondition = highwayReport.condition;
        baseCondition = highwayCondition;
        ploughed = (hasDepth ? hasGroundSnow : coldWinterGround)
          && (highwayCondition === 'dry' || highwayCondition === 'wet');
        source = 'weather+report';
      }
    }
  }

  const roadConditions: RoadConditionsByKind = Object.freeze({
    highway: highwayCondition,
    paved: pavedCondition,
    gravel: gravelCondition,
    track: trackCondition,
  });

  const blackIceRisk = freezingRain
    || (hasDepth
      ? weather.temperatureC <= SNOW_DEPTH.frostIceC && (
        weatherHighwayCondition !== 'dry' || pavedCondition !== 'dry' || gravelCondition !== 'dry'
        || hasGroundSnow || !!weather.recentThaw
      )
      : weather.temperatureC <= SNOW_DEPTH.frostIceC && (weatherHighwayCondition !== 'dry' || coldWinterGround));
  const highwayBlackIceRisk = blackIceRisk
    || reportIcyPatches
    || (weather.temperatureC <= SNOW_DEPTH.frostIceC && highwayCondition !== 'dry');

  const winterCover = hasDepth
    ? snowCoverFromDepth(depthCm as number)
    : (coldWinterGround || baseCondition === 'snow'
      ? (ploughed ? 0.85 : 1)
      : baseCondition === 'slush'
        ? 0.55
        : 0);

  const highwayRoadSnow = roadVisualSnow(highwayCondition, winterCover, 'highway');
  const pavedRoadSnow = roadVisualSnow(pavedCondition, winterCover, 'paved');
  const gravelRoadSnow = roadVisualSnow(gravelCondition, winterCover, 'gravel');

  const rainWet = weather.mood === 'rain'
    ? precipFor('rain', weather.rain, 'none')
    : (highwayCondition === 'black-ice' || pavedCondition === 'black-ice')
      ? 0.65
      : (highwayCondition === 'slush' || pavedCondition === 'slush')
        ? 0.5
        : (highwayCondition === 'wet' || pavedCondition === 'wet')
          ? 0.45
          : 0;

  return {
    baseCondition,
    roadConditions,
    blackIceRisk,
    highwayBlackIceRisk,
    poorVisibility,
    ploughed,
    winterCover,
    highwayRoadSnow,
    pavedRoadSnow,
    gravelRoadSnow,
    rainWet,
    mood: weather.mood,
    rain: weather.rain,
    snowfallIntensity: weather.snowfallIntensity,
    precipAmount: precipFor(weather.mood, weather.rain, weather.snowfallIntensity),
    temperatureC: weather.temperatureC,
    windKmh: weather.windKmh,
    windDirDeg: weather.windDirDeg,
    freezingRain,
    source,
  };
}

export interface LocalRoadSample {
  onRoad: boolean;
  onBridge: boolean;
  /** Pitch slope along vehicle forward axis (radians). */
  slopeF: number;
  /** Cross slope along vehicle right axis (radians). */
  slopeR: number;
  /** Vehicle forward XZ unit components (sin(heading), -cos(heading)). */
  fx: number;
  fz: number;
  /** Vehicle right XZ unit components (cos(heading), sin(heading)). */
  rx: number;
  rz: number;
  /** Unit sun direction (+x east, +y up, -z north). */
  sunDir: { x: number; y: number; z: number };
  /** Terrain road kind (1 highway, 2 paved, 3 gravel, 4 track, 5 rail trail, 9 deck, 13 runway). */
  roadKind?: number;
}

export type LocalConditionReason = 'base' | 'bridge' | 'shaded-hill';

export const SHADED_HILL_MIN_GRADE = 0.055;
export const SHADED_SUN_ELEVATION_Y = 0.14;
export const SHADED_SUN_DOT_MAX = 0.35;

/** Check whether a sloped road point is shaded from the sun and steep enough to hold black ice. */
export function isShadedHill(sample: LocalRoadSample): boolean {
  const gf = Math.sin(sample.slopeF);
  const gr = Math.sin(sample.slopeR);
  const grade = Math.hypot(gf, gr);
  if (!Number.isFinite(grade) || grade < SHADED_HILL_MIN_GRADE) return false;
  if (sample.sunDir.y <= SHADED_SUN_ELEVATION_Y) return true;
  const nx = -(gf * sample.fx + gr * sample.rx);
  const nz = -(gf * sample.fz + gr * sample.rz);
  const ny = Math.sqrt(Math.max(0.01, 1 - Math.min(0.99, gf * gf + gr * gr)));
  const len = Math.hypot(nx, ny, nz);
  const dot = (nx * sample.sunDir.x + ny * sample.sunDir.y + nz * sample.sunDir.z) / len;
  return dot < SHADED_SUN_DOT_MAX;
}

/** Local road condition at the vehicle's current position, adding black ice on cold bridges and shaded hills. */
export function localRoadCondition(
  forecast: RoadForecast,
  sample: LocalRoadSample,
): { condition: RoadCondition; reason: LocalConditionReason } {
  if (!sample.onRoad) return { condition: 'dry', reason: 'base' };
  const group = classifyRoadKind(sample.roadKind);
  const roadCond = forecast.roadConditions[group];
  if (roadCond === 'black-ice') return { condition: 'black-ice', reason: 'base' };
  const iceRisk = group === 'highway' ? (forecast.highwayBlackIceRisk ?? forecast.blackIceRisk) : forecast.blackIceRisk;
  if (iceRisk) {
    if (sample.onBridge) return { condition: 'black-ice', reason: 'bridge' };
    if (isShadedHill(sample)) return { condition: 'black-ice', reason: 'shaded-hill' };
  }
  return { condition: roadCond, reason: 'base' };
}

export type ShiftWeatherEventKind = 'snow-start' | 'freezing-rain' | 'plough-pass' | 'rain-start' | 'clearing';

export interface ShiftWeatherEvent {
  /** Active driving seconds after shift start (or latest live observation) when this passing spell begins. */
  atSeconds: number;
  /** How long this passing spell lasts before conditions return to the current live observation. */
  durationSeconds: number;
  kind: ShiftWeatherEventKind;
  /** Short HUD notice shown when this event activates (no mail-specific words). */
  label: string;
  patch: Partial<WeatherRoadInput> & {
    ploughed?: boolean;
    baseCondition?: RoadCondition;
  };
}

function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

function unitRoll(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/**
 * Build a deterministic sequence of passing weather and road-condition spells over a shift.
 * Each spell expires after `durationSeconds` so conditions return to the live observation.
 * Cold days get snow squalls, freezing rain and plough passes; cool days get showers and slush;
 * mild days get passing showers or brief lulls.
 */
export function buildShiftWeatherPlan(
  date: string,
  shiftDay: number,
  initial: WeatherRoadInput,
): ShiftWeatherEvent[] {
  const seed = hashSeed(`${date}|${shiftDay}|road-weather`);
  const r1 = unitRoll(seed, 1);
  const r2 = unitRoll(seed, 2);
  // Base cold classification on actual temperature/precipitation, never warm calendar ground flags.
  const cold = initial.temperatureC <= 1.5 || initial.mood === 'snow' || initial.freezingRain;
  const cool = !cold && initial.temperatureC <= 7;

  const t1 = Math.round(65 + r1 * 35);        // ~1.1 to 1.7 min of driving
  const t2 = Math.round(t1 + 110 + r2 * 45);  // ~3.0 to 4.2 min
  const t3 = Math.round(t2 + 120 + r1 * 45);  // ~5.1 to 6.6 min

  if (cold) {
    if (initial.mood === 'snow' || initial.freezingRain) {
      return [
        {
          atSeconds: t1,
          durationSeconds: 80,
          kind: 'plough-pass',
          label: 'Plough pass · slushy roads',
          patch: {
            mood: 'overcast',
            snowfallIntensity: 'none',
            freezingRain: false,
            ploughed: true,
            baseCondition: 'slush',
          },
        },
        {
          atSeconds: t2,
          durationSeconds: 85,
          kind: r2 < 0.5 ? 'freezing-rain' : 'snow-start',
          label: r2 < 0.5 ? 'Freezing rain · black ice' : 'Snow picking up · snow-covered roads',
          patch: r2 < 0.5
            ? { mood: 'rain', rain: 'steady', freezingRain: true, temperatureC: -0.5, snowfallIntensity: 'none', baseCondition: 'black-ice' }
            : { mood: 'snow', snowfallIntensity: 'heavy', freezingRain: false, temperatureC: Math.min(initial.temperatureC, -2), winterGround: true, baseCondition: 'snow' },
        },
        {
          atSeconds: t3,
          durationSeconds: 80,
          kind: 'plough-pass',
          label: 'Plough and salt pass · wet roads, icy bridges',
          patch: {
            mood: 'overcast',
            snowfallIntensity: 'none',
            freezingRain: false,
            temperatureC: -1,
            ploughed: true,
            baseCondition: 'wet',
          },
        },
      ];
    }
    return [
      {
        atSeconds: t1,
        durationSeconds: 80,
        kind: 'snow-start',
        label: 'Snow starting · snow-covered roads',
        patch: {
          mood: 'snow',
          snowfallIntensity: 'steady',
          freezingRain: false,
          temperatureC: Math.min(initial.temperatureC, -1.5),
          winterGround: true,
          baseCondition: 'snow',
        },
      },
      {
        atSeconds: t2,
        durationSeconds: 80,
        kind: 'plough-pass',
        label: 'Plough pass · slushy roads',
        patch: {
          mood: 'snow',
          snowfallIntensity: 'flurries',
          ploughed: true,
          baseCondition: 'slush',
        },
      },
      {
        atSeconds: t3,
        durationSeconds: 85,
        kind: 'freezing-rain',
        label: 'Freezing rain · black ice',
        patch: {
          mood: 'rain',
          rain: 'drizzle',
          freezingRain: true,
          temperatureC: -0.5,
          snowfallIntensity: 'none',
          baseCondition: 'black-ice',
        },
      },
    ];
  }

  if (cool) {
    return [
      {
        atSeconds: t1,
        durationSeconds: 80,
        kind: 'rain-start',
        label: 'Rain starting · wet roads',
        patch: { mood: 'rain', rain: 'steady', freezingRain: false, baseCondition: 'wet' },
      },
      {
        atSeconds: t2,
        durationSeconds: 80,
        kind: 'snow-start',
        label: 'Temperature dropping · slushy roads, icy bridges',
        patch: { mood: 'snow', snowfallIntensity: 'flurries', temperatureC: 0.5, winterGround: true, baseCondition: 'slush' },
      },
      {
        atSeconds: t3,
        durationSeconds: 75,
        kind: 'clearing',
        label: 'Clearing · wet roads, watch bridges',
        patch: { mood: 'overcast', snowfallIntensity: 'none', temperatureC: 1, baseCondition: 'wet' },
      },
    ];
  }

  // Mild season: passing break during rain, or passing coastal shower during dry weather.
  // Each spell expires cleanly so live rain is never permanently replaced by dry skies.
  if (initial.mood === 'rain') {
    return [
      {
        atSeconds: t1,
        durationSeconds: 75,
        kind: 'clearing',
        label: 'Rain easing · wet roads',
        patch: { mood: 'overcast', baseCondition: 'wet' },
      },
    ];
  }
  return [
    {
      atSeconds: t1,
      durationSeconds: 80,
      kind: 'rain-start',
      label: 'Passing shower · wet roads',
      patch: { mood: 'rain', rain: 'drizzle', baseCondition: 'wet' },
    },
  ];
}

/**
 * Apply any currently active shift spell (within `[atSeconds, atSeconds + durationSeconds)`) onto the base
 * weather and camera inputs. Outside active spells conditions return to the live observation, and a fresh
 * camera observation always takes precedence over a simulated spell's road state.
 */
export function evaluateShiftWeather(
  initial: WeatherRoadInput,
  plan: readonly ShiftWeatherEvent[],
  elapsedDrivingSeconds: number,
  camera?: CameraRoadInput | null,
  nowMs = Date.now(),
  highwayReport?: HighwayRoadReport | null,
): { forecast: RoadForecast; activeEvent: ShiftWeatherEvent | null } {
  let activeEvent: ShiftWeatherEvent | null = null;
  for (let i = 0; i < plan.length; i++) {
    const ev = plan[i];
    if (elapsedDrivingSeconds >= ev.atSeconds && elapsedDrivingSeconds < ev.atSeconds + ev.durationSeconds) {
      activeEvent = ev;
    }
  }
  if (!activeEvent) {
    return { forecast: resolveRoadCondition(initial, camera, nowMs, highwayReport), activeEvent: null };
  }
  const merged: WeatherRoadInput = {
    ...initial,
    ...activeEvent.patch,
  };
  const resolved = resolveRoadCondition(merged, camera, nowMs, highwayReport);
  const cameraActive = isCameraInputFresh(camera, nowMs);
  const cameraHasSurface = cameraActive && camera?.road !== 'poor-visibility';
  if (cameraHasSurface) {
    return { forecast: resolved, activeEvent };
  }
  const reportActive = resolved.source === 'weather+report';
  const spellBaseCondition = activeEvent.patch.baseCondition ?? resolved.roadConditions.paved;
  const highwayCond = reportActive ? resolved.roadConditions.highway : spellBaseCondition;
  const pavedCond = spellBaseCondition;
  const baseCondition = reportActive ? highwayCond : spellBaseCondition;
  const ploughed = activeEvent.patch.ploughed ?? resolved.ploughed;
  const hasDepth = typeof merged.snowDepthCm === 'number' && Number.isFinite(merged.snowDepthCm) && merged.snowDepthCm >= 0;
  const coldWinterGround = !hasDepth && merged.winterGround && merged.temperatureC <= 2.5;
  const gravelCond: RoadCondition = spellBaseCondition === 'black-ice'
    ? 'black-ice'
    : (hasDepth ? resolved.roadConditions.gravel : (ploughed ? resolved.roadConditions.gravel : spellBaseCondition));
  const trackCond: RoadCondition = gravelCond;
  const roadConditions: RoadConditionsByKind = Object.freeze({
    highway: highwayCond,
    paved: pavedCond,
    gravel: gravelCond,
    track: trackCond,
  });
  const blackIceRisk = merged.freezingRain || resolved.blackIceRisk
    || (merged.temperatureC <= SNOW_DEPTH.frostIceC && (spellBaseCondition !== 'dry' || coldWinterGround));
  const highwayBlackIceRisk = blackIceRisk || !!resolved.highwayBlackIceRisk
    || (merged.temperatureC <= SNOW_DEPTH.frostIceC && highwayCond !== 'dry');
  const winterCover = hasDepth
    ? resolved.winterCover
    : (coldWinterGround || baseCondition === 'snow'
      ? (ploughed ? 0.85 : 1)
      : baseCondition === 'slush'
        ? 0.55
        : 0);
  const highwayRoadSnow = roadVisualSnow(highwayCond, winterCover, 'highway');
  const pavedRoadSnow = roadVisualSnow(pavedCond, winterCover, 'paved');
  const gravelRoadSnow = roadVisualSnow(gravelCond, winterCover, 'gravel');
  const rainWet = merged.mood === 'rain'
    ? precipFor('rain', merged.rain, 'none')
    : baseCondition === 'black-ice'
      ? 0.65
      : baseCondition === 'slush'
        ? 0.5
        : baseCondition === 'wet'
          ? 0.45
          : 0;
  return {
    forecast: {
      ...resolved,
      baseCondition,
      roadConditions,
      ploughed,
      blackIceRisk,
      highwayBlackIceRisk,
      winterCover,
      highwayRoadSnow,
      pavedRoadSnow,
      gravelRoadSnow,
      rainWet,
      source: cameraActive ? 'weather+camera' : reportActive ? 'weather+report' : 'shift-event',
    },
    activeEvent,
  };
}

/** Return the shift event's HUD label only when the final forecast still matches that event's road condition. */
export function activeBannerLabel(
  forecast: RoadForecast,
  activeEvent: ShiftWeatherEvent | null,
): string | undefined {
  if (!activeEvent) return undefined;
  if (activeEvent.patch.baseCondition && forecast.baseCondition !== activeEvent.patch.baseCondition) return undefined;
  return activeEvent.label;
}

/** Plain-English HUD banner text for a road condition change (no mail-specific words). */
export function formatRoadConditionBanner(
  condition: RoadCondition,
  reason: LocalConditionReason = 'base',
  eventLabel?: string,
): string {
  if (reason === 'bridge' && condition === 'black-ice') return 'Black ice on bridge';
  if (reason === 'shaded-hill' && condition === 'black-ice') return 'Black ice · shaded hill';
  if (eventLabel) return eventLabel;
  switch (condition) {
    case 'black-ice': return 'Black ice · very slippery';
    case 'snow': return 'Snow-covered roads';
    case 'slush': return 'Slushy roads';
    case 'wet': return 'Wet roads';
    case 'dry': return 'Dry roads';
  }
}

export const BANNER_DURATION_S = 5.5;
export const LOCAL_HAZARD_COOLDOWN_S = 18;

/** Tracks brief HUD announcements when the road condition changes, preventing spam on repeated bridges/hills. */
export class RoadConditionAnnouncer {
  text = '';
  remaining = 0;
  condition: RoadCondition = 'dry';
  private lastGlobalKey = '';
  private lastHazardAt = -Infinity;
  private localHazardAnnounced = false;
  private clock = 0;

  reset(initialCondition: RoadCondition = 'dry', initialEventLabel = ''): void {
    this.text = '';
    this.remaining = 0;
    this.condition = initialCondition;
    this.lastGlobalKey = `${initialCondition}|${initialEventLabel}`;
    this.lastHazardAt = -Infinity;
    this.localHazardAnnounced = false;
    this.clock = 0;
  }

  /** Advance timer and optionally announce a new global/local condition. Returns true when banner text changed.
   * `allowLocalHazard` gates only new local-hazard alerts (e.g. while stopped at spawn). Once a continuous icy
   * stretch has been announced, stopping and resuming on it will not repeat the warning; starting parked on ice
   * still warns as soon as the vehicle begins moving. */
  update(
    dt: number,
    baseCondition: RoadCondition,
    localCondition: RoadCondition,
    localReason: LocalConditionReason,
    eventLabel?: string,
    allowLocalHazard = true,
  ): boolean {
    this.clock += Math.max(0, dt);
    const prevText = this.text;
    if (this.remaining > 0) {
      this.remaining = Math.max(0, this.remaining - Math.max(0, dt));
      if (this.remaining === 0) this.text = '';
    }
    const globalKey = `${baseCondition}|${eventLabel ?? ''}`;
    const onLocalHazard = localCondition === 'black-ice'
      && (localReason === 'bridge' || localReason === 'shaded-hill');
    if (!onLocalHazard) this.localHazardAnnounced = false;
    if (globalKey !== this.lastGlobalKey) {
      this.lastGlobalKey = globalKey;
      this.condition = baseCondition;
      this.text = formatRoadConditionBanner(baseCondition, 'base', eventLabel);
      this.remaining = BANNER_DURATION_S;
    } else if (
      allowLocalHazard
      && onLocalHazard
      && !this.localHazardAnnounced
      && this.clock - this.lastHazardAt >= LOCAL_HAZARD_COOLDOWN_S
    ) {
      this.lastHazardAt = this.clock;
      this.localHazardAnnounced = true;
      this.condition = localCondition;
      this.text = formatRoadConditionBanner(localCondition, localReason);
      this.remaining = BANNER_DURATION_S;
    } else {
      this.condition = localCondition;
    }
    return this.text !== prevText;
  }
}
