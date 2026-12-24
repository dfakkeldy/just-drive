/** Pure daily rules. Stable IDs are props.json mailbox indices, never civic addresses. */
export const CLOCK_FACTOR = 20;
export const START_TIME = 10 * 3600;
export const END_TIME = 18 * 3600;
/** What the carrier is paid for a worked day, and for the use of their own car on it (the owner's figures). */
export const DAILY_PAY = 210;
export const VEHICLE_ALLOWANCE = 135;
export interface Career {
  day: number; pay: number; warnings: number; double: boolean; suspended: boolean; carryover: number[]; mailCount?: number;
  /** True when the carrier stayed home for a storm yesterday and today carries two days of mail. */
  stormCarried?: boolean;
  /** The day number whose mail was carried forward by staying home. */
  stormFromDay?: number;
}
export const freshCareer = (): Career => ({ day: 1, pay: 0, warnings: 0, double: false, suspended: false, carryover: [] });
/** Mabou rural mailbox removed when Little Mabou Hall became a community site (grok-bots#1347: 469+6 -> 468+7). */
export const MABOU_REMOVED_RURAL_1347 = 217;
export function migrateCareer(career: Career, mailCount: number, siteCount: number): Career {
  const old = career.carryover;
  // Legacy pre-1347 Mabou saves have 469 rural + 6 community slots (length 475), distinct from a modern 469+7 save (length 476).
  const isLegacy469 = career.mailCount === undefined
    || (career.mailCount === 469 && old.length === 475);
  if (mailCount >= 468 && siteCount === 7) {
    if (career.mailCount === mailCount && !isLegacy469) return career;
    if (career.mailCount !== undefined && !isLegacy469 && career.mailCount < 468) return career;
    let base = old;
    let prevMail = career.mailCount;
    if (isLegacy469) {
      base = old.length === 475
        ? [...old.slice(0, MABOU_REMOVED_RURAL_1347), ...old.slice(MABOU_REMOVED_RURAL_1347 + 1), 0]
        : old.slice();
      prevMail = 468;
    }
    let carryover = base;
    if (prevMail !== undefined && prevMail !== mailCount && base.length === prevMail + siteCount) {
      const ruralKeep = base.slice(0, Math.min(prevMail, mailCount));
      const pad = Array(Math.max(0, mailCount - ruralKeep.length)).fill(0);
      const sites = base.slice(prevMail, prevMail + siteCount);
      carryover = [...ruralKeep, ...pad, ...sites];
    }
    return { ...career, carryover, mailCount };
  }
  if (mailCount === 469 && siteCount === 6 && career.mailCount !== undefined && !isLegacy469 && career.mailCount >= 468) {
    if (career.mailCount === 469 && old.length === 0) return career;
    const prevMail = career.mailCount;
    const base = old.length === prevMail + 7 && prevMail > 468
      ? [...old.slice(0, 468), ...old.slice(prevMail, prevMail + 7)]
      : old;
    const carryover = base.length === 475
      ? [...base.slice(0, MABOU_REMOVED_RURAL_1347), 0, ...base.slice(MABOU_REMOVED_RURAL_1347, 474)]
      : base.slice();
    return { ...career, carryover, mailCount: 469 };
  }
  return career;
}
export function draw(seed: number, id: number, salt = 0): number {
  let n = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(id + 1, 0xc2b2ae35) ^ Math.imul(salt + 1, 0x27d4eb2d);
  n = Math.imul(n ^ n >>> 16, 0x7feb352d); n = Math.imul(n ^ n >>> 15, 0x846ca68b);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
export function dayType(day: number): 'flyers' | 'light' | 'ordinary' {
  const n = draw(day, 0, 77); return n < .2 ? 'flyers' : n < .35 ? 'light' : 'ordinary';
}
function pieces(day: number, id: number, christmas = false): number {
  const type = dayType(day);
  const chance = christmas
    ? (type === 'flyers' ? .98 : type === 'light' ? .65 : .85)
    : (type === 'flyers' ? .97 : type === 'light' ? .28 : .6);
  if (draw(day, id) >= chance) return 0;
  const base = 1 + Math.floor(draw(day, id, 1) * 3);
  return christmas ? base + (draw(day, id, 11) < .65 ? 1 : 0) : base;
}
export interface DayDraw { pieces: number[]; stuffed: boolean[]; down: boolean[]; flags: boolean[] }
export interface DayRoute {
  rural: readonly number[];
  sites: readonly number[];
  allRural: readonly number[];
  downCandidates: readonly number[];
  /** Optional full pre-retirement index lists so removing a gone building's stop never changes draws for other stops. */
  seedRural?: readonly number[];
  seedAllRural?: readonly number[];
  seedDownCandidates?: readonly number[];
}
export function makeDay(day: number, total: number, route: DayRoute, double = false, carryover: readonly number[] = [], christmas = false): DayDraw {
  const result: DayDraw = { pieces: Array(total).fill(0), stuffed: Array(total).fill(false),
    down: Array(total).fill(false), flags: Array(total).fill(false) };
  const ruralSeed = route.seedRural ?? route.rural;
  const allRuralSeed = route.seedAllRural ?? route.allRural;
  const downSeed = route.seedDownCandidates ?? route.downCandidates;
  const ruralSeedSet = new Set(ruralSeed);
  const siteBase = christmas ? 5 : 3;
  for (const i of [...ruralSeed, ...route.sites]) {
    const rural = ruralSeedSet.has(i);
    const a = rural ? pieces(day, i, christmas) : siteBase;
    const b = double ? (rural ? pieces(day - 1, i, christmas) : siteBase) : 0;
    const combined = double ? (christmas ? Math.min(6, Math.round(1.5 * Math.max(a, b))) : 2 * Math.max(a, b)) : a;
    result.pieces[i] = combined + (carryover[i] ?? 0);
  }
  const ranked = (ids: readonly number[], seed: number, salt: number, count: number) => [...ids]
    .sort((a, b) => draw(seed, a, salt) - draw(seed, b, salt)).slice(0, count);
  // Single posts keep a pre-existing fall from taking a whole shared frame down.
  const down = ranked(downSeed.filter((i) => ruralSeedSet.has(i)), day, 4, 1 + Math.floor(draw(day, 0, 4) * 2));
  for (const i of down) result.down[i] = true;
  const due = ruralSeed.filter((i) => result.pieces[i] > 0);
  for (const i of ranked(due.filter((i) => !result.down[i]), day, 3, Math.max(1, Math.round(due.length / 12)))) result.stuffed[i] = true;
  // Five fixed people across the whole route. Only today's customers can call.
  const flags = ranked(allRuralSeed, 1, 5, 5);
  for (const i of ruralSeed) result.flags[i] = flags.includes(i);
  if (route.seedRural) {
    const active = new Set([...route.rural, ...route.sites]);
    for (const i of ruralSeed) if (!active.has(i)) {
      result.pieces[i] = 0; result.stuffed[i] = false; result.down[i] = false; result.flags[i] = false;
    }
  }
  return result;
}
/** One call per four missed stops, from distinct seeded customers. */
export function missedCustomers(day: number, remaining: readonly number[]): number[] {
  const missed = remaining.flatMap((n, i) => n > 0 ? [i] : []);
  return missed.sort((a, b) => draw(day, a, 31) - draw(day, b, 31)).slice(0, Math.min(3, Math.floor(missed.length / 4)));
}
export function clock(seconds: number, endTime = END_TIME): string {
  const minute = Math.floor(Math.min(endTime, START_TIME + seconds) / 60);
  return `${Math.floor(minute / 60).toString().padStart(2, '0')}:${(minute % 60).toString().padStart(2, '0')}`;
}
/** Two yards, one breached building or one demolished mail stop costs a day. */
export const PROPERTY_SUSPENSION = 2;
export function verdict(upheld: { kind: string; buildingBreach?: boolean; stopDestroyed?: boolean }[]): 'clear' | 'warning' | 'suspension' {
  const avoidable = upheld.filter((c) => c.kind !== 'late' && c.kind !== 'flag');
  if (avoidable.length === 0) return 'clear';
  if (avoidable.some(c => c.kind === 'propertyDamage' && c.buildingBreach || c.kind === 'boxDown' && c.stopDestroyed)) return 'suspension';
  if (avoidable.some((c) => c.kind === 'lawnDamage') || avoidable.length >= 3 ||
    avoidable.filter((c) => c.kind === 'propertyDamage').length >= PROPERTY_SUSPENSION) return 'suspension';
  return avoidable.length ? 'warning' : 'clear';
}
export function nextCareer(career: Career, outcome: ReturnType<typeof verdict>, repairs = 0, bonus = 0): Career {
  const suspended = outcome === 'suspension';
  const next: Career = { day: career.day + (suspended ? 2 : 1), pay: career.pay + DAILY_PAY + VEHICLE_ALLOWANCE - repairs + bonus,
    warnings: career.warnings + (outcome === 'warning' ? 1 : 0), double: suspended, suspended, carryover: career.carryover.slice() };
  if (career.mailCount !== undefined) next.mailCount = career.mailCount;
  return next;
}
const KEY = 'mmm.shift.v1';
export function careerKey(areaId = 'mabou'): string {
  return areaId === 'mabou' ? KEY : `mmm.shift.${areaId}.v1`;
}
export function readCareer(areaId = 'mabou'): Career {
  try {
    const c = JSON.parse(localStorage.getItem(careerKey(areaId)) ?? 'null') as Career | null;
    if (c && Number.isSafeInteger(c.day) && c.day > 0 && Number.isFinite(c.pay) && c.pay >= 0 &&
      Number.isSafeInteger(c.warnings) && c.warnings >= 0 && typeof c.double === 'boolean' && typeof c.suspended === 'boolean' &&
      (c.carryover === undefined || Array.isArray(c.carryover) && c.carryover.every((n) => Number.isSafeInteger(n) && n >= 0)) &&
      (c.mailCount === undefined || Number.isSafeInteger(c.mailCount) && c.mailCount >= 0) &&
      (c.stormCarried === undefined || typeof c.stormCarried === 'boolean') &&
      (c.stormFromDay === undefined || Number.isSafeInteger(c.stormFromDay) && c.stormFromDay > 0))
      return { ...c, carryover: c.carryover ?? [] };
  } catch { /* A sandbox may refuse storage. */ }
  return freshCareer();
}
export function saveCareer(career: Career, areaId = 'mabou'): void { try { localStorage.setItem(careerKey(areaId), JSON.stringify(career)); } catch { /* Memory still works. */ } }
