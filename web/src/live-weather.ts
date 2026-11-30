// Live weather for Mabou from Open-Meteo (free, keyless, CORS-enabled, fixed coordinates only).
// Pure TypeScript with no three.js so Node checks can test mapping, caching, timeouts and fallbacks.
import type { Mood, Rain } from './weather';

export const MABOU_WEATHER_LAT = 46.08;
export const MABOU_WEATHER_LON = -61.39;
export const LIVE_WEATHER_CACHE_KEY = 'mmm.liveWeather.v1';
export const LIVE_WEATHER_TTL_MS = 15 * 60 * 1000;
export const LIVE_WEATHER_TIMEOUT_MS = 4000;

export const OPEN_METEO_URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${MABOU_WEATHER_LAT}&longitude=${MABOU_WEATHER_LON}` +
  '&current=temperature_2m,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m' +
  '&timezone=America%2FHalifax';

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
  /** True for WMO freezing drizzle/rain codes or liquid rain at/near freezing. */
  freezingRain: boolean;
  /** True in severe storm conditions (heavy snow/blizzard, freezing rain, high-wind storm, thunderstorm). */
  storm: boolean;
}

export interface OpenMeteoCurrent {
  time?: unknown;
  temperature_2m?: unknown;
  precipitation?: unknown;
  rain?: unknown;
  snowfall?: unknown;
  weather_code?: unknown;
  cloud_cover?: unknown;
  wind_speed_10m?: unknown;
  wind_direction_10m?: unknown;
}

export interface OpenMeteoPayload {
  current?: OpenMeteoCurrent;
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

const finite = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;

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
    && typeof r.freezingRain === 'boolean'
    && typeof r.storm === 'boolean';
}

/** Read a fresh cached Mabou weather reading (within `ttlMs`). Never throws. */
export function readCachedLiveWeather(
  nowMs = Date.now(),
  storage: () => Store = () => localStorage,
  ttlMs = LIVE_WEATHER_TTL_MS,
): LiveWeatherReading | null {
  try {
    const raw = storage().getItem(LIVE_WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!validReading(parsed)) return null;
    const age = nowMs - parsed.fetchedAt;
    if (age < 0 || age > ttlMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedLiveWeather(reading: LiveWeatherReading, storage: () => Store = () => localStorage): void {
  try {
    storage().setItem(LIVE_WEATHER_CACHE_KEY, JSON.stringify(reading));
  } catch { /* private mode or quota full */ }
}

export interface FetchLiveWeatherOptions {
  nowMs?: number;
  timeoutMs?: number;
  ttlMs?: number;
  forceRefresh?: boolean;
  url?: string;
  fetchImpl?: typeof fetch;
  storage?: () => Store;
}

/**
 * Fetch current Mabou weather with 15-minute caching and a fast timeout.
 * Returns null on offline, timeout, network error or bad payload; never throws.
 */
export async function fetchLiveWeather(options: FetchLiveWeatherOptions = {}): Promise<LiveWeatherReading | null> {
  const nowMs = options.nowMs ?? Date.now();
  const ttlMs = options.ttlMs ?? LIVE_WEATHER_TTL_MS;
  const timeoutMs = options.timeoutMs ?? LIVE_WEATHER_TIMEOUT_MS;
  const storage = options.storage ?? (() => localStorage);

  if (!options.forceRefresh) {
    const cached = readCachedLiveWeather(nowMs, storage, ttlMs);
    if (cached) return cached;
  }

  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) return null;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchFn(options.url ?? OPEN_METEO_URL, {
      signal: controller?.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    const reading = mapOpenMeteo(data, nowMs);
    if (!reading) return null;
    writeCachedLiveWeather(reading, storage);
    return reading;
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/** Short plain-English weather summary for Settings (contains no mail-specific words). */
export function formatLiveWeatherSummary(reading: LiveWeatherReading | null, clockText: string, loading = false): string {
  if (!reading) {
    return loading
      ? `Mabou now · ${clockText} Atlantic · Checking weather…`
      : `Mabou now · ${clockText} Atlantic · Clear (offline fallback)`;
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
  return `Mabou now · ${clockText} Atlantic · ${moodLabel} · ${temp}${wind}`;
}
