// Live weather per game area from Open-Meteo (free, keyless, CORS-enabled, fixed area coordinates only).
// Pure TypeScript with no three.js so Node checks can test mapping, caching, timeouts and fallbacks.
import { utm20ToLatLon } from './area';
import type { Mood, Rain } from './weather';

export const MABOU_WEATHER_LAT = 46.08;
export const MABOU_WEATHER_LON = -61.39;
export const SNOW_DEPTH_MODEL = 'gem_hrdps_continental';
export const FALLBACK_WEATHER_MODEL = 'best_match';
export type SnowDepthModel = typeof SNOW_DEPTH_MODEL | typeof FALLBACK_WEATHER_MODEL;
export const LIVE_WEATHER_CACHE_KEY = 'mmm.liveWeather.v3';
export const LIVE_WEATHER_TTL_MS = 15 * 60 * 1000;
export const LIVE_WEATHER_TIMEOUT_MS = 4000;

/** Named thresholds and cover targets for snow depth on the ground (cm) and road conditions. */
export const SNOW_DEPTH = Object.freeze({
  /** Maximum plausible Open-Meteo snow depth in metres (5 m = 500 cm); negative or higher values become null. */
  maxMeters: 5,
  /** Maximum plausible snow depth in centimetres. */
  maxCm: 500,
  /** Below this depth (cm), ground snow cover is 0 (bare ground). */
  noneCm: 1,
  /** Depth (cm) for patchy snow cover with grass showing between patches. */
  patchCm: 3,
  /** Depth (cm) where ground reaches full snow cover. */
  fullCm: 5,
  /** Depth (cm) where snowpack reaches deep full cover (1.0). */
  deepCm: 20,
  /** Target winterCover (0..1) at the patchy step (patchCm). */
  patchCover: 0.40,
  /** Target winterCover (0..1) at the full-cover step (fullCm). */
  fullCover: 0.78,
  /** Target winterCover (0..1) at deep snow (deepCm and above). */
  deepCover: 1.0,
  /** Minimum snow depth (cm) for gravel roads and tracks to hold packed snow or slush. */
  gravelSnowCm: 1,
  /** Temperature (°C) at or below which snowpack on gravel and tracks stays packed snow rather than slush. */
  gravelFreezeC: 0.5,
  /** Temperature (°C) above which melting snowbanks wet ploughed highways and paved roads. */
  meltWetC: 0,
  /** Temperature (°C) at or below which wet or melting roads and snowbanks risk black ice on bridges and shaded hills. */
  frostIceC: 1.5,
  /** Temperature (°C) at or below which a bare (< 1 cm) reading still notes "no snow on the ground" in Settings. */
  bareNoteMaxC: 5,
  /** Recent 6-hour snowfall (cm) that keeps ploughed highways slushy right after a snowfall stops. */
  recentHeavySnowCm: 1.5,
  /** Recent 6-hour snowfall (cm) that keeps ploughed highways wet after lighter snow. */
  recentLightSnowCm: 0.3,
});

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Map snow depth (cm) to ground cover (0..1) in smooth steps: none < 1 cm, patches ~3 cm, full >= 5 cm, deep >= 20 cm. */
export function snowCoverFromDepth(depthCm: number): number {
  if (!Number.isFinite(depthCm) || depthCm < SNOW_DEPTH.noneCm) return 0;
  if (depthCm < SNOW_DEPTH.patchCm) {
    return SNOW_DEPTH.patchCover * smoothstep01(SNOW_DEPTH.noneCm, SNOW_DEPTH.patchCm, depthCm);
  }
  if (depthCm < SNOW_DEPTH.fullCm) {
    const t = smoothstep01(SNOW_DEPTH.patchCm, SNOW_DEPTH.fullCm, depthCm);
    return SNOW_DEPTH.patchCover + (SNOW_DEPTH.fullCover - SNOW_DEPTH.patchCover) * t;
  }
  if (depthCm < SNOW_DEPTH.deepCm) {
    const t = smoothstep01(SNOW_DEPTH.fullCm, SNOW_DEPTH.deepCm, depthCm);
    return SNOW_DEPTH.fullCover + (SNOW_DEPTH.deepCover - SNOW_DEPTH.fullCover) * t;
  }
  return SNOW_DEPTH.deepCover;
}

export interface WeatherPoint {
  readonly lat: number;
  readonly lon: number;
}

/** Named town weather points per baked area (all inside their EPSG:2961 playable bounds). Mabou keeps 46.08, -61.39. */
export const AREA_WEATHER_POINTS: Readonly<Record<string, WeatherPoint>> = Object.freeze({
  mabou: Object.freeze({ lat: MABOU_WEATHER_LAT, lon: MABOU_WEATHER_LON }),
  judique: Object.freeze({ lat: 45.88, lon: -61.49 }),
  porthood: Object.freeze({ lat: 46.01, lon: -61.52 }),
  glencoe: Object.freeze({ lat: 45.95, lon: -61.37 }),
  pointtupper: Object.freeze({ lat: 45.62, lon: -61.36 }),
  westbay: Object.freeze({ lat: 45.71, lon: -61.17 }),
  cansocauseway: Object.freeze({ lat: 45.65, lon: -61.41 }),
});

const finite = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;

export function normalizeWeatherAreaId(areaId = 'mabou'): string {
  const clean = typeof areaId === 'string' ? areaId.trim().toLowerCase() : '';
  return clean && /^[a-z0-9_-]+$/.test(clean) ? clean : 'mabou';
}

/** Per-area localStorage cache key. Mabou uses `mmm.liveWeather.v3`; other areas use `mmm.liveWeather.v3.<area>`. */
export function liveWeatherCacheKey(areaId = 'mabou'): string {
  const id = normalizeWeatherAreaId(areaId);
  return id === 'mabou' ? LIVE_WEATHER_CACHE_KEY : `${LIVE_WEATHER_CACHE_KEY}.${id}`;
}

/** Resolve the Open-Meteo lat/lon point for an area: named town point, or EPSG:2961 playable-bounds centre, else Mabou. */
export function areaWeatherPoint(
  areaId = 'mabou',
  bounds?: readonly [number, number, number, number] | null,
): WeatherPoint {
  const id = normalizeWeatherAreaId(areaId);
  if (Object.hasOwn(AREA_WEATHER_POINTS, id)) return AREA_WEATHER_POINTS[id];
  if (
    Array.isArray(bounds) &&
    bounds.length === 4 &&
    bounds.every(n => typeof n === 'number' && Number.isFinite(n)) &&
    bounds[0] <= bounds[2] &&
    bounds[1] <= bounds[3]
  ) {
    const projected = utm20ToLatLon((bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2);
    const lat = finite(Math.round(projected.lat * 10000) / 10000, -90, 90);
    const lon = finite(Math.round(projected.lon * 10000) / 10000, -180, 180);
    if (lat !== null && lon !== null) return { lat, lon };
  }
  return AREA_WEATHER_POINTS.mabou;
}

function normalizedCoords(lat = MABOU_WEATHER_LAT, lon = MABOU_WEATHER_LON): WeatherPoint {
  const validLat = finite(lat, -90, 90);
  const validLon = finite(lon, -180, 180);
  return validLat !== null && validLon !== null
    ? { lat: validLat, lon: validLon }
    : { lat: MABOU_WEATHER_LAT, lon: MABOU_WEATHER_LON };
}

const OPEN_METEO_CURRENT_FIELDS =
  '&current=temperature_2m,precipitation,rain,snowfall,snow_depth,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m';
const OPEN_METEO_HOURLY_FIELDS = '&hourly=snow_depth,temperature_2m,snowfall&past_days=2&forecast_days=1';

/** Build the single-request Open-Meteo URL combining `best_match` with Canada's 2.5 km HRDPS snow depth. */
export function openMeteoUrl(lat = MABOU_WEATHER_LAT, lon = MABOU_WEATHER_LON): string {
  const { lat: useLat, lon: useLon } = normalizedCoords(lat, lon);
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${useLat}&longitude=${useLon}` +
    OPEN_METEO_CURRENT_FIELDS +
    OPEN_METEO_HOURLY_FIELDS +
    `&models=${FALLBACK_WEATHER_MODEL},${SNOW_DEPTH_MODEL}` +
    '&timezone=America%2FHalifax'
  );
}

/** Plain `best_match` Open-Meteo URL used only when the multi-model request itself fails. */
export function openMeteoFallbackUrl(lat = MABOU_WEATHER_LAT, lon = MABOU_WEATHER_LON): string {
  const { lat: useLat, lon: useLon } = normalizedCoords(lat, lon);
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${useLat}&longitude=${useLon}` +
    OPEN_METEO_CURRENT_FIELDS +
    OPEN_METEO_HOURLY_FIELDS +
    '&timezone=America%2FHalifax'
  );
}

export function areaOpenMeteoUrl(
  areaId = 'mabou',
  bounds?: readonly [number, number, number, number] | null,
): string {
  const point = areaWeatherPoint(areaId, bounds);
  return openMeteoUrl(point.lat, point.lon);
}

export const OPEN_METEO_URL = openMeteoUrl(MABOU_WEATHER_LAT, MABOU_WEATHER_LON);

export type SnowIntensity = 'none' | 'flurries' | 'steady' | 'heavy';

export interface LiveWeatherReading {
  source: 'open-meteo';
  /** Epoch milliseconds when this reading was fetched. */
  fetchedAt: number;
  /** Observation wall-clock timestamp in America/Halifax, e.g. '2026-11-29T21:00'. */
  observedAt: string;
  /** WMO weather interpretation code (0-99). */
  weatherCode: number;
  mood: Mood;
  rain: Rain;
  snowfallIntensity: SnowIntensity;
  /** Normalized precipitation density 0..1 for rain streaks or snow flakes. */
  precipAmount: number;
  temperatureC: number;
  windKmh: number;
  /** Meteorological wind direction in degrees (where wind blows from; 0 = N, 90 = E). */
  windDirDeg: number;
  cloudCover: number;
  precipitationMm: number;
  rainMm: number;
  snowfallCm: number;
  /** Snow depth on the ground in cm, or null when missing, negative or out of range. */
  snowDepthCm: number | null;
  /** Open-Meteo model that supplied `snowDepthCm` (`gem_hrdps_continental`, or `best_match` fallback). */
  snowDepthModel: SnowDepthModel;
  /** True when the past 24 h hourly series shows a thaw (> 0.5 °C) with snow/moisture present. */
  recentThaw?: boolean;
  /** Snowfall accumulated over the past 6 hours (cm), from the optional hourly series. */
  recentSnowfallCm?: number;
  /** True for WMO freezing drizzle/rain codes or liquid rain at/near freezing. */
  freezingRain: boolean;
  /** True in severe storm conditions (heavy snow/blizzard, freezing rain, high-wind storm, thunderstorm). */
  storm: boolean;
}

/** True when a live weather reading reports snow on the ground (>= 1 cm). */
export function hasSnowOnGround(reading: Pick<LiveWeatherReading, 'snowDepthCm'> | null | undefined): boolean {
  return typeof reading?.snowDepthCm === 'number'
    && Number.isFinite(reading.snowDepthCm)
    && reading.snowDepthCm >= SNOW_DEPTH.noneCm;
}

export interface OpenMeteoCurrent {
  time?: unknown;
  temperature_2m?: unknown;
  precipitation?: unknown;
  rain?: unknown;
  snowfall?: unknown;
  snow_depth?: unknown;
  snow_depth_best_match?: unknown;
  snow_depth_gem_hrdps_continental?: unknown;
  weather_code?: unknown;
  cloud_cover?: unknown;
  wind_speed_10m?: unknown;
  wind_direction_10m?: unknown;
}

export interface OpenMeteoHourly {
  time?: unknown;
  snow_depth?: unknown;
  snow_depth_best_match?: unknown;
  snow_depth_gem_hrdps_continental?: unknown;
  temperature_2m?: unknown;
  temperature_2m_best_match?: unknown;
  temperature_2m_gem_hrdps_continental?: unknown;
  snowfall?: unknown;
  snowfall_best_match?: unknown;
  snowfall_gem_hrdps_continental?: unknown;
}

export interface OpenMeteoPayload {
  current?: OpenMeteoCurrent;
  hourly?: OpenMeteoHourly;
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function windCompass(deg: number): string {
  if (!Number.isFinite(deg)) return 'N';
  const index = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return COMPASS[index];
}

/** Convert meteorological wind (km/h, direction wind blows FROM) to world X/Z drift in m/s (+x east, -z north). */
export function windVector(windKmh: number, windDirDeg: number): { x: number; z: number } {
  if (!Number.isFinite(windKmh) || windKmh <= 0 || !Number.isFinite(windDirDeg)) return { x: 0, z: 0 };
  const speedMs = Math.min(windKmh, 120) / 3.6;
  // Wind blowing FROM azimuth `deg` moves air TOWARD `deg + 180`.
  const normalized = ((windDirDeg % 360) + 360) % 360;
  const towardRad = ((normalized + 180) * Math.PI) / 180;
  const x = Math.sin(towardRad) * speedMs;
  const z = -Math.cos(towardRad) * speedMs;
  return Number.isFinite(x) && Number.isFinite(z) ? { x, z } : { x: 0, z: 0 };
}

export function snowAmount(intensity: SnowIntensity): number {
  if (intensity === 'flurries') return 0.4;
  if (intensity === 'steady') return 0.72;
  if (intensity === 'heavy') return 1;
  return 0;
}

/** Parse Open-Meteo `current.snow_depth` (metres) to centimetres, returning null on missing, negative or foolish values. */
export function parseSnowDepthCm(value: unknown): number | null {
  const metres = finite(value, 0, SNOW_DEPTH.maxMeters);
  if (metres === null) return null;
  return Math.round(metres * 1000) / 10;
}

function parseHourlyHistory(
  hourly: unknown,
  observedAt: string,
): {
  recentThaw: boolean;
  recentSnowfallCm: number;
  hrdpsCurrentDepthCm: number | null;
  bestCurrentDepthCm: number | null;
} {
  const empty = { recentThaw: false, recentSnowfallCm: 0, hrdpsCurrentDepthCm: null, bestCurrentDepthCm: null };
  if (!hourly || typeof hourly !== 'object') return empty;
  const h = hourly as OpenMeteoHourly;
  if (!Array.isArray(h.time) || h.time.length === 0) return empty;
  const times = h.time;
  const temps = Array.isArray(h.temperature_2m_best_match)
    ? h.temperature_2m_best_match
    : Array.isArray(h.temperature_2m)
      ? h.temperature_2m
      : [];
  const hrdpsDepths = Array.isArray(h.snow_depth_gem_hrdps_continental) ? h.snow_depth_gem_hrdps_continental : [];
  const bestDepths = Array.isArray(h.snow_depth_best_match)
    ? h.snow_depth_best_match
    : Array.isArray(h.snow_depth)
      ? h.snow_depth
      : [];
  const snows = Array.isArray(h.snowfall_best_match)
    ? h.snowfall_best_match
    : Array.isArray(h.snowfall)
      ? h.snowfall
      : [];
  let endIdx = -1;
  let currentHourIdx = -1;
  const limit = observedAt.length >= 13 ? `${observedAt.slice(0, 13)}:00` : '';
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (typeof t !== 'string') continue;
    if (limit && t === limit) currentHourIdx = i;
    if (!limit || t <= limit) endIdx = i;
  }
  const hrdpsCurrentDepthCm = currentHourIdx >= 0 ? parseSnowDepthCm(hrdpsDepths[currentHourIdx]) : null;
  const bestCurrentDepthCm = currentHourIdx >= 0 ? parseSnowDepthCm(bestDepths[currentHourIdx]) : null;
  if (endIdx < 0) return { recentThaw: false, recentSnowfallCm: 0, hrdpsCurrentDepthCm, bestCurrentDepthCm };
  const depthMetersAt = (i: number): number | null =>
    finite(hrdpsDepths[i], 0, SNOW_DEPTH.maxMeters) ?? finite(bestDepths[i], 0, SNOW_DEPTH.maxMeters);
  let recentSnowfallCm = 0;
  const snowStart = Math.max(0, endIdx - 5);
  for (let i = snowStart; i <= endIdx; i++) {
    const s = finite(snows[i], 0, 200);
    if (s !== null) recentSnowfallCm += s;
  }
  recentSnowfallCm = Math.round(recentSnowfallCm * 10) / 10;
  let maxDepth48M = 0;
  const depthStart = Math.max(0, endIdx - 47);
  for (let i = depthStart; i <= endIdx; i++) {
    const d = depthMetersAt(i);
    if (d !== null && d > maxDepth48M) maxDepth48M = d;
  }
  let hadWarmHour = false;
  let hadMoisture24 = maxDepth48M >= 0.01;
  const thawStart = Math.max(0, endIdx - 23);
  for (let i = thawStart; i <= endIdx; i++) {
    const temp = finite(temps[i], -60, 60);
    if (temp !== null && temp > 0.5) hadWarmHour = true;
    const d = depthMetersAt(i);
    const s = finite(snows[i], 0, 200);
    if ((d !== null && d >= 0.005) || (s !== null && s > 0)) hadMoisture24 = true;
  }
  return { recentThaw: hadWarmHour && hadMoisture24, recentSnowfallCm, hrdpsCurrentDepthCm, bestCurrentDepthCm };
}

/** Map an Open-Meteo `current` JSON payload to game weather state. Returns null on malformed input. */
export function mapOpenMeteo(payload: unknown, fetchedAt = Date.now()): LiveWeatherReading | null {
  if (!payload || typeof payload !== 'object') return null;
  const current = (payload as OpenMeteoPayload).current;
  if (!current || typeof current !== 'object') return null;
  const temperatureC = finite(current.temperature_2m, -60, 60);
  const weatherCode = finite(current.weather_code, 0, 99);
  const cloudCover = finite(current.cloud_cover, 0, 100);
  const windKmh = finite(current.wind_speed_10m, 0, 300);
  const windDirDeg = finite(current.wind_direction_10m, 0, 360);
  const precipitationMm = finite(current.precipitation ?? 0, 0, 500);
  const rainMm = finite(current.rain ?? 0, 0, 500);
  const snowfallCm = finite(current.snowfall ?? 0, 0, 200);
  if (
    temperatureC === null || weatherCode === null || cloudCover === null ||
    windKmh === null || windDirDeg === null || precipitationMm === null ||
    rainMm === null || snowfallCm === null || !Number.isFinite(fetchedAt)
  ) {
    return null;
  }
  const code = Math.round(weatherCode);
  const observedAt = typeof current.time === 'string' && current.time.length >= 10 && current.time.length <= 32
    ? current.time : '';

  let mood: Mood = 'clear';
  let rain: Rain = 'steady';
  let snowfallIntensity: SnowIntensity = 'none';
  let freezingRain = false;

  if (code === 45 || code === 48) {
    mood = 'fog';
  } else if (code === 56 || code === 57 || code === 66 || code === 67) {
    mood = 'rain';
    freezingRain = true;
    rain = code === 67 || rainMm >= 4 ? 'downpour' : code === 56 && rainMm < 0.8 ? 'drizzle' : 'steady';
  } else if (code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) {
    mood = 'snow';
    snowfallIntensity = (code === 75 || code === 86 || snowfallCm >= 1.5)
      ? 'heavy'
      : (code === 71 || code === 77) && snowfallCm < 0.35
        ? 'flurries'
        : 'steady';
  } else if (code === 51 || code === 53 || code === 55) {
    mood = 'rain';
    rain = code === 55 || rainMm >= 1.5 ? 'steady' : 'drizzle';
  } else if (code === 61 || code === 63 || code === 65 || code === 80 || code === 81 || code === 82) {
    mood = 'rain';
    rain = (code === 65 || code === 82 || rainMm >= 4)
      ? 'downpour'
      : (code === 61 || code === 80) && rainMm < 0.8
        ? 'drizzle'
        : 'steady';
  } else if (code === 95 || code === 96 || code === 99) {
    if (temperatureC <= 0 && snowfallCm > 0) {
      mood = 'snow';
      snowfallIntensity = 'heavy';
    } else {
      mood = 'rain';
      rain = 'downpour';
    }
  } else if (snowfallCm > 0) {
    mood = 'snow';
    snowfallIntensity = snowfallCm >= 1.5 ? 'heavy' : snowfallCm >= 0.35 ? 'steady' : 'flurries';
  } else if (rainMm > 0 || precipitationMm > 0) {
    mood = 'rain';
    rain = rainMm >= 4 ? 'downpour' : rainMm < 0.8 ? 'drizzle' : 'steady';
  } else if (code === 3 || cloudCover >= 85) {
    mood = 'overcast';
  } else {
    mood = 'clear';
  }

  // Liquid rain at or near freezing creates freezing-rain / glaze conditions.
  if (mood === 'rain' && temperatureC <= 0.5) freezingRain = true;

  const precipAmount = mood === 'snow'
    ? snowAmount(snowfallIntensity)
    : mood === 'rain'
      ? (rain === 'drizzle' ? 0.35 : rain === 'downpour' ? 1 : 0.65)
      : 0;

  const storm = freezingRain
    || (mood === 'snow' && (snowfallIntensity === 'heavy' || windKmh >= 45))
    || (mood === 'rain' && rain === 'downpour' && windKmh >= 55)
    || code === 95 || code === 96 || code === 99;

  const history = parseHourlyHistory((payload as OpenMeteoPayload).hourly, observedAt);
  const hrdpsDepthCm = parseSnowDepthCm(current.snow_depth_gem_hrdps_continental) ?? history.hrdpsCurrentDepthCm;
  const fallbackDepthCm =
    parseSnowDepthCm(current.snow_depth_best_match)
    ?? parseSnowDepthCm(current.snow_depth)
    ?? history.bestCurrentDepthCm;
  const snowDepthModel: SnowDepthModel = hrdpsDepthCm !== null ? SNOW_DEPTH_MODEL : FALLBACK_WEATHER_MODEL;
  const snowDepthCm = hrdpsDepthCm !== null ? hrdpsDepthCm : fallbackDepthCm;

  return {
    source: 'open-meteo',
    fetchedAt,
    observedAt,
    weatherCode: code,
    mood,
    rain,
    snowfallIntensity,
    precipAmount,
    temperatureC,
    windKmh,
    windDirDeg,
    cloudCover,
    precipitationMm,
    rainMm,
    snowfallCm,
    snowDepthCm,
    snowDepthModel,
    ...(history.recentThaw ? { recentThaw: true } : {}),
    ...(history.recentSnowfallCm > 0 ? { recentSnowfallCm: history.recentSnowfallCm } : {}),
    freezingRain,
    storm,
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function validReading(value: unknown): value is LiveWeatherReading {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<LiveWeatherReading>;
  return r.source === 'open-meteo'
    && typeof r.fetchedAt === 'number' && Number.isFinite(r.fetchedAt) && r.fetchedAt > 0
    && typeof r.observedAt === 'string' && r.observedAt.length <= 32
    && finite(r.weatherCode, 0, 99) !== null
    && (r.mood === 'clear' || r.mood === 'overcast' || r.mood === 'fog' || r.mood === 'rain' || r.mood === 'snow')
    && (r.rain === 'drizzle' || r.rain === 'steady' || r.rain === 'downpour')
    && (r.snowfallIntensity === 'none' || r.snowfallIntensity === 'flurries' || r.snowfallIntensity === 'steady' || r.snowfallIntensity === 'heavy')
    && finite(r.precipAmount, 0, 1) !== null
    && finite(r.temperatureC, -60, 60) !== null
    && finite(r.windKmh, 0, 300) !== null
    && finite(r.windDirDeg, 0, 360) !== null
    && finite(r.cloudCover, 0, 100) !== null
    && finite(r.precipitationMm, 0, 500) !== null
    && finite(r.rainMm, 0, 500) !== null
    && finite(r.snowfallCm, 0, 200) !== null
    && (r.snowDepthCm === null || finite(r.snowDepthCm, 0, SNOW_DEPTH.maxCm) !== null)
    && (r.snowDepthModel === SNOW_DEPTH_MODEL || r.snowDepthModel === FALLBACK_WEATHER_MODEL)
    && (r.recentThaw === undefined || typeof r.recentThaw === 'boolean')
    && (r.recentSnowfallCm === undefined || finite(r.recentSnowfallCm, 0, 500) !== null)
    && typeof r.freezingRain === 'boolean'
    && typeof r.storm === 'boolean';
}

function readStoredLiveWeather(
  storage: () => Store,
  areaId: string,
): LiveWeatherReading | null {
  try {
    const raw = storage().getItem(liveWeatherCacheKey(areaId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return validReading(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Read a fresh cached weather reading for `areaId` (within `ttlMs`). Never throws. */
export function readCachedLiveWeather(
  nowMs = Date.now(),
  storage: () => Store = () => localStorage,
  ttlMs = LIVE_WEATHER_TTL_MS,
  areaId = 'mabou',
): LiveWeatherReading | null {
  const parsed = readStoredLiveWeather(storage, areaId);
  if (!parsed) return null;
  const age = nowMs - parsed.fetchedAt;
  if (age < 0 || age > ttlMs) return null;
  return parsed;
}

export function writeCachedLiveWeather(
  reading: LiveWeatherReading,
  storage: () => Store = () => localStorage,
  areaId = 'mabou',
): void {
  try {
    storage().setItem(liveWeatherCacheKey(areaId), JSON.stringify(reading));
  } catch { /* private mode or quota full */ }
}

export interface FetchLiveWeatherOptions {
  areaId?: string;
  lat?: number;
  lon?: number;
  bounds?: readonly [number, number, number, number] | null;
  nowMs?: number;
  timeoutMs?: number;
  ttlMs?: number;
  forceRefresh?: boolean;
  signal?: AbortSignal;
  url?: string;
  fetchImpl?: typeof fetch;
  storage?: () => Store;
}

/**
 * Fetch current weather for an area (or explicit lat/lon) with 15-minute per-area caching and a fast timeout.
 * Coordinate-only requests without an explicit valid `areaId` bypass the cache so they never contaminate Mabou's entry.
 * Returns null on offline, abort, timeout, network error or bad payload; never throws.
 */
export async function fetchLiveWeather(options: FetchLiveWeatherOptions = {}): Promise<LiveWeatherReading | null> {
  if (options.signal?.aborted) return null;
  const rawArea = typeof options.areaId === 'string' ? options.areaId.trim().toLowerCase() : '';
  const validExplicitArea = rawArea.length > 0 && /^[a-z0-9_-]+$/.test(rawArea);
  const areaId = validExplicitArea ? rawArea : 'mabou';
  const nowMs = options.nowMs ?? Date.now();
  const ttlMs = options.ttlMs ?? LIVE_WEATHER_TTL_MS;
  const timeoutMs = options.timeoutMs ?? LIVE_WEATHER_TIMEOUT_MS;
  const storage = options.storage ?? (() => localStorage);

  const explicitLat = options.lat !== undefined ? finite(options.lat, -90, 90) : null;
  const explicitLon = options.lon !== undefined ? finite(options.lon, -180, 180) : null;
  const hasExplicitCoords = explicitLat !== null && explicitLon !== null;
  const point = hasExplicitCoords
    ? { lat: explicitLat, lon: explicitLon }
    : areaWeatherPoint(areaId, options.bounds);
  const bypassCache =
    !validExplicitArea &&
    hasExplicitCoords &&
    (point.lat !== MABOU_WEATHER_LAT || point.lon !== MABOU_WEATHER_LON);

  if (!options.forceRefresh && !bypassCache) {
    const cached = readCachedLiveWeather(nowMs, storage, ttlMs, areaId);
    if (cached) return cached;
  }

  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) return null;

  const requestUrl = options.url ?? openMeteoUrl(point.lat, point.lon);
  const fallbackUrl = options.url ? null : openMeteoFallbackUrl(point.lat, point.lon);

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const onCallerAbort = () => controller?.abort();
  if (controller && options.signal) {
    if (options.signal.aborted) return null;
    options.signal.addEventListener('abort', onCallerAbort, { once: true });
  }
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  const readUrl = async (url: string): Promise<{ reading: LiveWeatherReading | null; networkError: boolean }> => {
    let response: Response;
    try {
      response = await fetchFn(url, {
        signal: controller?.signal,
        headers: { Accept: 'application/json' },
      });
    } catch {
      return { reading: null, networkError: true };
    }
    if (options.signal?.aborted || !response.ok) return { reading: null, networkError: false };
    try {
      const data: unknown = await response.json();
      if (options.signal?.aborted) return { reading: null, networkError: false };
      return { reading: mapOpenMeteo(data, nowMs), networkError: false };
    } catch {
      return { reading: null, networkError: false };
    }
  };
  try {
    let { reading, networkError } = await readUrl(requestUrl);
    if (
      !reading
      && !networkError
      && fallbackUrl
      && fallbackUrl !== requestUrl
      && !options.signal?.aborted
      && !controller?.signal.aborted
    ) {
      reading = (await readUrl(fallbackUrl)).reading;
    }
    if (!reading || options.signal?.aborted) return null;
    if (!bypassCache) {
      // Do not let an out-of-order response overwrite a fresher cached reading for the same area.
      const existing = readStoredLiveWeather(storage, areaId);
      if (!existing || existing.fetchedAt <= reading.fetchedAt || existing.fetchedAt - reading.fetchedAt > ttlMs) {
        writeCachedLiveWeather(reading, storage, areaId);
      }
    }
    return reading;
  } finally {
    if (timer !== null) clearTimeout(timer);
    options.signal?.removeEventListener('abort', onCallerAbort);
  }
}

/** Plain-English snow depth phrase for the Settings weather line, or empty string when omitted. */
export function formatSnowDepthPhrase(snowDepthCm: number | null, temperatureC = 0): string {
  if (snowDepthCm === null || !Number.isFinite(snowDepthCm)) return '';
  if (snowDepthCm >= SNOW_DEPTH.noneCm) {
    const cm = Math.round(snowDepthCm);
    return `about ${cm} cm of snow on the ground`;
  }
  return temperatureC <= SNOW_DEPTH.bareNoteMaxC ? 'no snow on the ground' : '';
}

/** Short plain-English weather summary for Settings (contains no mail-specific words). */
export function formatLiveWeatherSummary(
  reading: LiveWeatherReading | null,
  clockText: string,
  loading = false,
  areaName = 'Mabou',
): string {
  const place = areaName.trim() || 'Mabou';
  if (!reading) {
    return loading
      ? `${place} now · ${clockText} Atlantic · Checking weather…`
      : `${place} now · ${clockText} Atlantic · Clear (offline fallback)`;
  }
  const moodLabel = reading.freezingRain
    ? 'Freezing rain'
    : reading.mood === 'snow'
      ? (reading.snowfallIntensity === 'heavy' ? 'Heavy snow' : reading.snowfallIntensity === 'flurries' ? 'Snow flurries' : 'Snow')
      : reading.mood === 'rain'
        ? (reading.rain === 'downpour' ? 'Heavy rain' : reading.rain === 'drizzle' ? 'Drizzle' : 'Rain')
        : reading.mood === 'fog'
          ? 'Fog'
          : reading.mood === 'overcast'
            ? 'Overcast'
            : 'Clear';
  const temp = `${Math.round(reading.temperatureC)} °C`;
  const wind = reading.windKmh >= 3 ? ` · Wind ${Math.round(reading.windKmh)} km/h ${windCompass(reading.windDirDeg)}` : '';
  const snowPhrase = formatSnowDepthPhrase(reading.snowDepthCm, reading.temperatureC);
  const snowNote = snowPhrase ? ` · ${snowPhrase}` : '';
  return `${place} now · ${clockText} Atlantic · ${moodLabel} · ${temp}${wind}${snowNote}`;
}
