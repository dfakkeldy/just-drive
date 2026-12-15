import { readSite, type Site } from './site';
/** 'fired' is Get Fired: the mail shift's route and clock, where complaints score. Never offered in Just Drive. */
export type GameMode = 'mail' | 'explore' | 'fired';
export const EXPLORE_TITLE = 'Driving Mabou';
const KEY = 'mmm.mode';
type ModeStore = Pick<Storage, 'getItem'>;
const valid = (value: string | null): value is GameMode => value === 'mail' || value === 'explore' || value === 'fired';

/** Called once at boot. Invalid queries do not erase a saved choice. Storage can be blocked. */
export function readMode(params: URLSearchParams, storage: () => ModeStore = () => localStorage, site?: Site): GameMode {
  if (site?.brand === 'just') return 'explore';
  const query = params.get('mode');
  if (valid(query)) return query;
  try { const saved = storage().getItem(KEY); if (valid(saved)) return saved; } catch { /* private window */ }
  return 'mail';
}

/** Keep an existing query honest; add a fallback only when the saved choice cannot be read back. */
export function chooseMode(mode: GameMode): void {
  if (readSite(location.hostname ?? '', location.pathname ?? '/', new URLSearchParams(location.search)).brand === 'just') return;
  let saved = false;
  try { localStorage.setItem(KEY, mode); saved = localStorage.getItem(KEY) === mode; } catch { /* query fallback */ }
  const query = new URLSearchParams(location.search);
  const keepBullTrip = query.get('trip')?.trim().toLowerCase() === 'paint-bull';
  const hadTrip = !keepBullTrip && query.has('trip');
  if (hadTrip) query.delete('trip');
  const hadDriveAt = mode !== 'explore' && query.has('driveAt');
  if (hadDriveAt) query.delete('driveAt');
  // Leaving Today's run (?daily=1) for a mode is a new address too.
  const hadDaily = query.has('daily'); query.delete('daily');
  if (query.has('mode') || !saved || hadTrip || hadDaily || hadDriveAt) { query.set('mode', mode); location.search = query.toString(); }
  else location.reload();
}

/** The title card's "Today's run": the same page with ?daily=1. Nothing is saved: the next plain visit keeps the mode. */
export function chooseDaily(): void {
  const query = new URLSearchParams(location.search);
  query.delete('trip'); query.set('daily', '1'); location.search = query.toString();
}
