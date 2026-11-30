/**
 * Pure rules for Storm Days in plain mail play: when weather conditions are unsafe to drive,
 * the start of a shift offers a choice — drive now in the storm, or stay home and carry today's
 * mail forward so tomorrow has two days of load and stops with fair shift time and pay.
 * No DOM, no three.js.
 */
import type { Mood, Rain } from './weather';
import type { RoadForecast } from './road-conditions';
import { isTestVisit } from './visit';
import { CLOCK_FACTOR, DAILY_PAY, END_TIME, START_TIME, VEHICLE_ALLOWANCE, draw, type Career } from './shift-rules';

/** Extra shift seconds added on a storm-carried double day (10:00 to 20:30 instead of 18:00: +2.5 shift hours). */
export const STORM_CARRY_EXTRA_TIME = 2.5 * 3600;
/** Closing time on a storm-carried double day (20:30). */
export const STORM_CARRY_END_TIME = END_TIME + STORM_CARRY_EXTRA_TIME;
/** Extra backlog pay for hauling two days of mail on a storm-carried shift (hard but fair). */
export const STORM_CARRY_PAY = 140;
/** Hazard pay bonus for choosing to drive now in a storm and finishing cleanly (no suspension, >= half stops done). */
export const STORM_DRIVE_BONUS = 75;
/** Minimum share of due stops delivered to earn the storm-drive hazard bonus. */
export const STORM_DRIVE_MIN_SHARE = 0.5;
/** Gentler missed-stop call rate on a storm-carried two-day shift (1 call per 6 missed stops, capped at 2). */
export const STORM_CARRY_MISSED_STEP = 6;
export const STORM_CARRY_MISSED_CAP = 2;

/** Weather fields read from weather.ts and live RoadForecast inputs from lane Christmas 1 (#1491). */
export interface StormWeather {
  readonly mood: Mood;
  readonly rain?: Rain;
  /** Optional explicit unsafe flag from live weather or 511 road-condition classifier. */
  readonly unsafe?: boolean;
  /** Optional classified road condition label (e.g. 'black-ice', 'blizzard', 'freezing-rain', 'snowstorm', 'ice'). */
  readonly roadCondition?: string;
  /** Optional wind speed in km/h from live weather. */
  readonly windKmh?: number;
  /** Optional snowfall rate in cm/h from live weather. */
  readonly snowfallCmH?: number;
  /** Optional snowfall intensity bucket from live RoadForecast ('none' | 'light' | 'moderate' | 'heavy'). */
  readonly snowfallIntensity?: string;
  /** Optional freezing rain flag from live RoadForecast. */
  readonly freezingRain?: boolean;
  /** Optional poor visibility flag from live RoadForecast or 511 camera. */
  readonly poorVisibility?: boolean;
}

/** Build a StormWeather snapshot from the live dynamic RoadForecast. */
export function stormWeatherFromForecast(forecast: Pick<RoadForecast, 'mood' | 'rain' | 'baseCondition' | 'windKmh' | 'freezingRain' | 'snowfallIntensity' | 'poorVisibility'>): StormWeather {
  return {
    mood: forecast.mood,
    rain: forecast.rain,
    roadCondition: forecast.baseCondition,
    windKmh: forecast.windKmh,
    freezingRain: forecast.freezingRain,
    snowfallIntensity: forecast.snowfallIntensity,
    poorVisibility: forecast.poorVisibility,
  };
}

export interface StormCondition {
  readonly active: boolean;
  readonly reason: string;
  readonly forced: boolean;
}

const SEVERE_ROAD = new Set(['ice', 'black-ice', 'black ice', 'blizzard', 'freezing-rain', 'freezing rain', 'snowstorm', 'impassable', 'unsafe']);

/** Whether conditions are unsafe to drive today. Reads ?storm=1/0, live RoadForecast fields, and severe moods. */
export function stormCondition(weather: StormWeather, params: URLSearchParams, liveUnsafe = false): StormCondition {
  const flag = params.get('storm');
  if (flag === '0') return { active: false, reason: '', forced: false };
  if (flag === '1') return { active: true, reason: 'Heavy snow and drifting across the route. Roads are slick and visibility is low.', forced: true };
  if (liveUnsafe || weather.unsafe) {
    return { active: true, reason: 'Live weather reports unsafe road conditions on the route today.', forced: false };
  }
  if (weather.freezingRain) {
    return { active: true, reason: 'Freezing rain is glazing the route today.', forced: false };
  }
  const road = weather.roadCondition?.trim().toLowerCase() ?? '';
  if (road && SEVERE_ROAD.has(road)) {
    return { active: true, reason: `Road conditions report ${road.replace(/-/g, ' ')} on the route today.`, forced: false };
  }
  if ((weather.snowfallCmH ?? 0) >= 3 || weather.snowfallIntensity === 'heavy') {
    return { active: true, reason: 'Heavy snowfall is accumulating on the route. Roads are drifting.', forced: false };
  }
  if (road === 'snow' && weather.poorVisibility) {
    return { active: true, reason: 'Snow-covered roads and poor visibility make the route unsafe today.', forced: false };
  }
  if ((weather.windKmh ?? 0) >= 60 && (weather.mood === 'snow' || weather.mood === 'rain')) {
    return { active: true, reason: 'High winds and precipitation make the route unsafe today.', forced: false };
  }
  const hasSnowSeverity = weather.snowfallIntensity !== undefined || weather.snowfallCmH !== undefined;
  if (weather.mood === 'snow' && !hasSnowSeverity) {
    return { active: true, reason: 'Snowstorm on the route. Roads are slick and drifting.', forced: false };
  }
  if (weather.mood === 'rain' && weather.rain === 'downpour') {
    return { active: true, reason: 'Heavy downpour and standing water make the route unsafe today.', forced: false };
  }
  return { active: false, reason: '', forced: false };
}

/** Whether this page is an eligible plain mail shift that may evaluate live storm conditions at shift start. */
export function stormPageEligible(
  gameMode: string,
  modern: boolean,
  hasRoute: boolean,
  justSite: boolean,
  daily: boolean,
  bare: boolean,
): boolean {
  return gameMode === 'mail' && modern && hasRoute && !justSite && !daily && !bare;
}

/**
 * Whether the start-of-shift storm choice may open on this page for the given weather snapshot.
 * Plain mail play only (never Get Fired, Today's run, Just Drive, 1884, or bare screenshot views).
 * Test visits do not pop up the choice unless ?storm=1 asks for it explicitly.
 */
export function stormOfferEnabled(
  gameMode: string,
  modern: boolean,
  hasRoute: boolean,
  justSite: boolean,
  daily: boolean,
  bare: boolean,
  params: URLSearchParams,
  weather: StormWeather,
  liveUnsafe = false,
): boolean {
  if (!stormPageEligible(gameMode, modern, hasRoute, justSite, daily, bare)) return false;
  const condition = stormCondition(weather, params, liveUnsafe);
  if (!condition.active) return false;
  if (!condition.forced && isTestVisit(params)) return false;
  return true;
}

/** Whether today's shift can offer "stay home". A day already carrying yesterday's storm mail must be driven. */
export function canOfferStayHome(career: Pick<Career, 'stormCarried'>): boolean {
  return !career.stormCarried;
}

/** Shift closing time in seconds from midnight (18:00 normally or in Get Fired; 20:30 on a mail storm-carried double day). */
export function shiftEndTime(career: Pick<Career, 'stormCarried'>, fired = false): number {
  return !fired && career.stormCarried ? STORM_CARRY_END_TIME : END_TIME;
}

/** Shift duration in shift seconds (28,800 s normally or in Get Fired; 37,800 s on a mail storm-carried double day). */
export function shiftDuration(career: Pick<Career, 'stormCarried'>, fired = false): number {
  return shiftEndTime(career, fired) - START_TIME;
}

/** Build tomorrow's career when the carrier stays home for a storm: $0 today, no warning, today's mail carried forward. */
export function stayHomeCareer(
  career: Career,
  todayPieces: readonly number[],
  runStopIndices: readonly number[],
): Career {
  const total = Math.max(career.carryover.length, todayPieces.length);
  const carryover = Array.from({ length: total }, (_, i) => career.carryover[i] ?? 0);
  for (const idx of runStopIndices) {
    if (idx >= 0 && idx < todayPieces.length) carryover[idx] = todayPieces[idx];
  }
  const next: Career = {
    day: career.day + 1,
    pay: career.pay,
    warnings: career.warnings,
    double: false,
    suspended: false,
    carryover,
    stormCarried: true,
    stormFromDay: career.day,
  };
  if (career.mailCount !== undefined) next.mailCount = career.mailCount;
  return next;
}

/** Fair missed-stop call count on a storm-carried double day (1 per 6 missed stops, capped at 2). */
export function stormMissedCustomers(day: number, remaining: readonly number[]): number[] {
  const missed = remaining.flatMap((n, i) => (n > 0 ? [i] : []));
  return missed
    .sort((a, b) => draw(day, a, 31) - draw(day, b, 31))
    .slice(0, Math.min(STORM_CARRY_MISSED_CAP, Math.floor(missed.length / STORM_CARRY_MISSED_STEP)));
}

/** Extra storm pay earned at the end of a shift (backlog pay for a storm-carried day, or hazard pay for driving in a storm). */
export function stormShiftBonus(
  stormCarried: boolean,
  stormDriven: boolean,
  outcome: 'clear' | 'warning' | 'suspension',
  done: number,
  stops: number,
): { amount: number; label: string } {
  if (stormCarried) {
    return { amount: STORM_CARRY_PAY, label: 'Backlog pay (2 days)' };
  }
  if (stormDriven && outcome !== 'suspension' && stops > 0 && done / stops >= STORM_DRIVE_MIN_SHARE) {
    return { amount: STORM_DRIVE_BONUS, label: 'Storm hazard pay' };
  }
  return { amount: 0, label: '' };
}

/** Modal copy shown at the start of a storm-day mail shift. */
export function stormModalCopy(day: number, reason: string): {
  tag: string;
  title: string;
  lines: string[];
  driveLabel: string;
  stayLabel: string;
} {
  const realExtraMin = Math.round(STORM_CARRY_EXTRA_TIME / CLOCK_FACTOR / 60);
  return {
    tag: `Storm warning · Day ${day}`,
    title: 'Unsafe roads today',
    lines: [
      reason || 'Conditions on the route are not safe today.',
      `Drive now: one day of mail on rough roads. Finish at least half your stops without suspension for +$${STORM_DRIVE_BONUS} storm pay.`,
      `Stay home: $0 today and no warning. Tomorrow carries both days of mail, with the clock extended to 20:30 (+${realExtraMin} min) and +$${STORM_CARRY_PAY} backlog pay ($${DAILY_PAY + VEHICLE_ALLOWANCE + STORM_CARRY_PAY} before repairs).`,
    ],
    driveLabel: 'Drive now in the storm',
    stayLabel: 'Stay home · carry mail',
  };
}
