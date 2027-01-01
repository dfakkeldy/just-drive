/**
 * The way into a cab shift in Port Hawkesbury from any other ride: two lines in Places, and a page change into the cab.
 * The shift itself is in cab/fares/, and it loads only when it starts.
 */
import { CAB } from './garage';
import type { Place } from './places';

const ASK = 'mmm.cab.shift';
export type CabShift = 'cab-drive' | 'cab-watch';
export const isCabShift = (id: string): id is CabShift => id === 'cab-drive' || id === 'cab-watch';
/** The map that has the town. */
export const cabShiftArea = (area: string, modern: boolean): boolean => modern && area === 'pointtupper';

export function cabShiftPlaces(): Place[] {
  const row = (id: CabShift, name: string, note: string): Place => ({ id, area: 'pointtupper', name, kind: 'site', e: 628129.1, n: 5052721.6, note, sources: ['src/cab/fares/stops.ts'], mission: id, mark: false });
  return [
    row('cab-drive', 'Drive a cab in Port Hawkesbury', 'Take the calls, find your passengers and earn your tips.'),
    row('cab-watch', 'Watch the self-driving cab at work', 'It takes the calls and drives every fare. You enjoy the town.'),
  ];
}
/** Change to the cab. The page that opens starts the shift at once, and only once. */
export function goToCabShift(id: CabShift): void {
  try { sessionStorage.setItem(ASK, JSON.stringify({ id, when: Date.now() })); } catch { /* the cab opens, and its own button starts a shift */ }
  const q = new URLSearchParams(location.search);
  for (const key of ['car', 'trip', 'crash', 'race']) q.delete(key);
  q.set('vehicle', CAB); location.search = q.toString();
}
/** The shift that the last page asked for. */
export function askedCabShift(): CabShift | null {
  try {
    const saved = sessionStorage.getItem(ASK); sessionStorage.removeItem(ASK);
    const ask = saved ? JSON.parse(saved) : null;
    return ask && isCabShift(ask.id) && Math.abs(Date.now() - ask.when) < 120000 ? ask.id : null;
  } catch { return null; }
}
