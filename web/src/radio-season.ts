// Christmas radio season rules (1 Dec to 6 Jan inclusive), address switches and station/track filtering.
// Pure module (no DOM or three.js): shared by the car radio, Just Listen, main.ts and Node checks.
// Uses the same URL parameters (?christmas=, ?xmas=) and storage key (mmm.christmas) as the Christmas look lane.

export type RadioSeason = 'christmas';
export type ChristmasChoice = 'auto' | 'on' | 'off';

export const CHRISTMAS_STORAGE_KEY = 'mmm.christmas';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem?(key: string, value: string): void;
}

export interface ChristmasRadioSeason {
  /** True when Christmas stations and holiday tracks should be on the dial. */
  readonly active: boolean;
  /** The resolved preference ('auto', 'on' or 'off'). */
  readonly choice: ChristmasChoice;
  /** True when the address bar (?christmas= or ?xmas=) set the choice. */
  readonly fromUrl: boolean;
}

/** True when a YYYY-MM-DD date falls in the Christmas season: 1 December through 6 January inclusive. */
export function isChristmasDate(date: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const month = Number(m[2]), day = Number(m[3]);
  if (month === 12) return day >= 1 && day <= 31;
  if (month === 1) return day >= 1 && day <= 6;
  return false;
}

/** Today's calendar date (YYYY-MM-DD) in Atlantic time (America/Halifax), for pages without a game clock (/listen/). */
export function atlanticToday(now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Halifax',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const y = get('year'), m = get('month'), d = get('day');
    if (/^\d{4}$/.test(y) && /^\d{2}$/.test(m) && /^\d{2}$/.test(d)) return `${y}-${m}-${d}`;
  } catch { /* fall back to fixed AST (UTC-4) */ }
  const ast = new Date(now.getTime() - 4 * 3600e3);
  return `${ast.getUTCFullYear()}-${String(ast.getUTCMonth() + 1).padStart(2, '0')}-${String(ast.getUTCDate()).padStart(2, '0')}`;
}

function parseChoice(raw: string | null): ChristmasChoice | null {
  if (raw === null) return null;
  const v = raw.trim().toLowerCase();
  if (v === '1' || v === 'on' || v === 'true' || v === 'gallery') return 'on';
  if (v === '0' || v === 'off' || v === 'false') return 'off';
  if (v === 'auto' || v === 'date') return 'auto';
  return null;
}

function defaultStorage(): StorageLike | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

function safeRead(storage: StorageLike | null | undefined, key: string): string | null {
  if (!storage) return null;
  try { return storage.getItem(key); } catch { return null; }
}

/** Resolve whether Christmas radio programming is active for this page load. Modern era only. */
export function readChristmasRadioSeason(
  params: URLSearchParams,
  gameDate: string,
  modern = true,
  storage?: StorageLike | null,
): ChristmasRadioSeason {
  const store = storage === undefined ? defaultStorage() : storage;
  const urlChoice = parseChoice(params.get('xmas')) ?? parseChoice(params.get('christmas'));
  const rawTour = params.get('tour')?.trim().toLowerCase() ?? '';
  const tourLights = rawTour === 'lights' || rawTour === 'christmas' || rawTour === 'xmas';
  const storedChoice = parseChoice(safeRead(store, CHRISTMAS_STORAGE_KEY));
  const choice: ChristmasChoice = urlChoice ?? storedChoice ?? (tourLights ? 'on' : 'auto');
  const fromUrl = urlChoice !== null;
  const active = modern && (choice === 'on' || (choice === 'auto' && (isChristmasDate(gameDate) || tourLights)));
  return { active, choice, fromUrl };
}

export function saveChristmasRadioChoice(choice: ChristmasChoice, storage?: StorageLike | null): boolean {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store?.setItem) return false;
  try { store.setItem(CHRISTMAS_STORAGE_KEY, choice); return true; } catch { return false; }
}

/** Build the reload URL after changing the Christmas season choice in Settings. */
export function christmasRadioAddress(href: string, choice: ChristmasChoice, stored = true): URL {
  const url = new URL(href);
  url.searchParams.delete('xmas');
  url.searchParams.delete('christmas');
  if (!stored) {
    if (choice === 'on') url.searchParams.set('christmas', '1');
    else if (choice === 'off') url.searchParams.set('christmas', '0');
  }
  return url;
}

/** Filter seasonal stations and tracks out when their season is off; return everything intact when active. */
export function filterSeasonalStations<
  Track extends { season?: string },
  Station extends { season?: string; tracks: Track[] },
>(stations: readonly Station[], christmas: boolean): Station[] {
  if (christmas) return stations.map((s) => ({ ...s, tracks: [...s.tracks] }));
  const out: Station[] = [];
  for (const s of stations) {
    if (s.season === 'christmas') continue;
    const tracks = s.tracks.filter((t) => t.season !== 'christmas');
    if (tracks.length) out.push({ ...s, tracks });
  }
  return out;
}
