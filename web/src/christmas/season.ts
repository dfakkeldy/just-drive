/**
 * Pure Christmas season rules (1 Dec to 6 Jan inclusive), address switches and saved settings.
 * No DOM or three.js: shared with sibling Christmas lanes (radio, Santa in Get Fired) and Node checks.
 */

export type ChristmasChoice = 'auto' | 'on' | 'off';
export type CarTopper = 'beacon' | 'hat';

export const CHRISTMAS_STORAGE_KEY = 'mmm.christmas';
export const TOPPER_STORAGE_KEY = 'mmm.christmasTopper';
/** Default winter night clock used by the house gallery (?xmas=gallery) when no date/time is in the address. */
export const GALLERY_DEFAULT_DATE = '2026-12-20';
export const GALLERY_DEFAULT_TIME = '20:30';

export interface ChristmasSettings {
  /** Active this page load: in season (1 Dec – 6 Jan) or forced on by address/setting, and modern era only. */
  readonly active: boolean;
  /** The resolved preference ('auto', 'on', or 'off'). */
  readonly choice: ChristmasChoice;
  /** True when the address bar (?christmas= or ?xmas=) explicitly set the season. */
  readonly fromUrl: boolean;
  /** Roof look on the mail car during the season: alternating red/green beacon or low-poly Santa hat. */
  readonly topper: CarTopper;
  /** True when ?xmas=gallery is active to frame a single house at night for review pictures. */
  readonly gallery: boolean;
  /** Requested building ID for ?xmas=gallery&house=<id>, or null if omitted/invalid. */
  readonly galleryHouse: number | null;
}

/** True when a YYYY-MM-DD game date falls in the Christmas season: 1 December through 6 January inclusive. */
export function isChristmasDate(date: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month === 12) return day >= 1 && day <= 31;
  if (month === 1) return day >= 1 && day <= 6;
  return false;
}

function parseChoice(raw: string | null): ChristmasChoice | null {
  if (raw === null) return null;
  const v = raw.trim().toLowerCase();
  if (v === '1' || v === 'on' || v === 'true' || v === 'gallery') return 'on';
  if (v === '0' || v === 'off' || v === 'false') return 'off';
  if (v === 'auto' || v === 'date') return 'auto';
  return null;
}

function parseTopper(raw: string | null): CarTopper | null {
  if (raw === null) return null;
  const v = raw.trim().toLowerCase();
  if (v === 'hat' || v === 'santa' || v === 'santahat') return 'hat';
  if (v === 'beacon' || v === 'light' || v === 'lights') return 'beacon';
  return null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem?(key: string, value: string): void;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; }
  catch { return null; }
}

function safeRead(storage: StorageLike | null | undefined, key: string): string | null {
  if (!storage) return null;
  try { return storage.getItem(key); } catch { return null; }
}

/** Resolve Christmas season, car topper and gallery mode from game date, URL params and local storage. */
export function readChristmasSettings(
  params: URLSearchParams,
  gameDate: string,
  modern = true,
  storage?: StorageLike | null,
): ChristmasSettings {
  const store = resolveStorage(storage);
  const rawXmas = params.get('xmas');
  const rawChristmas = params.get('christmas');
  const gallery = modern && rawXmas?.trim().toLowerCase() === 'gallery';
  const showcaseTour = modern && params.get('tour')?.trim().toLowerCase() === 'showcase';
  const urlChoice = parseChoice(rawXmas) ?? parseChoice(rawChristmas) ?? (showcaseTour ? 'on' : null);
  const storedChoice = parseChoice(safeRead(store, CHRISTMAS_STORAGE_KEY));
  const choice: ChristmasChoice = gallery ? 'on' : (urlChoice ?? storedChoice ?? 'auto');
  const fromUrl = gallery || urlChoice !== null;

  const urlTopper = parseTopper(params.get('carTopper'));
  const storedTopper = parseTopper(safeRead(store, TOPPER_STORAGE_KEY));
  const topper: CarTopper = urlTopper ?? storedTopper ?? 'beacon';

  const rawHouse = params.get('house');
  const houseNum = rawHouse !== null && /^\d+$/.test(rawHouse.trim()) ? Number(rawHouse.trim()) : null;
  const galleryHouse = gallery && houseNum !== null && Number.isSafeInteger(houseNum) && houseNum >= 0 ? houseNum : null;

  const active = modern && (choice === 'on' || (choice === 'auto' && isChristmasDate(gameDate)));
  return { active, choice, fromUrl, topper, gallery, galleryHouse };
}

export function saveChristmasChoice(choice: ChristmasChoice, storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store?.setItem) return false;
  try { store.setItem(CHRISTMAS_STORAGE_KEY, choice); return true; } catch { return false; }
}

export function saveCarTopper(topper: CarTopper, storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store?.setItem) return false;
  try { store.setItem(TOPPER_STORAGE_KEY, topper); return true; } catch { return false; }
}
