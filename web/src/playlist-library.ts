// The games and Just Listen share these choices. The radio keeps its own tuned dial and volume.
import type { RadioStation } from './radio-player';

export interface Playlist { id: string; name: string; files: string[] }
export interface Library { inbox: string[]; playlists: Playlist[]; order: string[]; hidden: string[] }

export const LIBRARY_KEY = 'mmm.playlists';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const playlistId = (id: string) => id.startsWith('pl:') && uuid.test(id.slice(3));
const dial = (id: string) => /^\d{2,3}\.\d$/.test(id) || id === 'new-year-2027' || playlistId(id);
// Keep missing and out-of-season files. Playback and sharing each check the actual catalogue.
const song = (id: string) => /^[\w-]+\.mp3$/.test(id) || (id.startsWith('local:') && uuid.test(id.slice(6)));
// Keep the original dial cycle until someone adds the featured playlist to it.
const empty = (): Library => ({ inbox: [], playlists: [], order: [], hidden: ['new-year-2027'] });

/** Salvage valid entries on read. Refuse a bad edit before it can replace the stored copy. */
function clean(value: Library, writing = false): Library {
  function check(ok: boolean): boolean {
    if (!ok && writing) throw new Error('Invalid playlist data.');
    return ok;
  }
  function ids(list: string[], valid: (id: string) => boolean): string[] {
    return check(Array.isArray(list)) ? list.filter(id => check(typeof id === 'string' && valid(id))) : [];
  }
  const playlists: Playlist[] = [], seen = new Set<string>();
  if (check(Array.isArray(value.playlists))) {
    for (const p of value.playlists) {
      if (!check(typeof p?.id === 'string' && playlistId(p.id) && !seen.has(p.id)
        && typeof p.name === 'string' && p.name.trim() !== '' && Array.isArray(p.files))) continue;
      seen.add(p.id);
      playlists.push({ id: p.id, name: p.name.trim(), files: ids(p.files, song) });
    }
  }
  return {
    inbox: [...new Set(ids(value.inbox, song))], playlists,
    order: [...new Set(ids(value.order, dial))],
    hidden: !writing && !Array.isArray(value.hidden) ? empty().hidden : [...new Set(ids(value.hidden, dial))],
  };
}

// A tab left open in the editor must not erase a song saved in another tab.
const original = new WeakMap<Library, string | null>();

function decode(raw: string): Library {
  const data = JSON.parse(raw);
  if (data?.version !== 1) throw new Error('Unknown playlist version.');
  return data;
}

export function readLibrary(): Library {
  let library = empty(), raw = null;
  try {
    raw = localStorage.getItem(LIBRARY_KEY);
    if (raw !== null) library = clean(decode(raw));
  } catch { /* The radio still works when storage is unavailable. */ }
  original.set(library, raw);
  return library;
}

export class StaleLibrary extends Error {}

export function writeLibrary(value: Library): void {
  const raw = localStorage.getItem(LIBRARY_KEY);
  if (original.has(value) && original.get(value) !== raw) throw new StaleLibrary('Your playlists changed in another tab. Check the updated list and try again.');
  if (raw !== null) decode(raw); // Never overwrite a newer format or unreadable data.
  const next = JSON.stringify({ version: 1, ...clean(value, true) });
  localStorage.setItem(LIBRARY_KEY, next);
  if (localStorage.getItem(LIBRARY_KEY) !== next) throw new Error('Could not save playlists.');
  original.set(value, next);
}

export function newPlaylist(name: string, files: string[] = []): Playlist {
  if (!name.trim()) throw new Error('Give the playlist a name.');
  if (!files.every(file => typeof file === 'string' && song(file))) throw new Error('Invalid song.');
  return { id: 'pl:' + crypto.randomUUID(), name: name.trim(), files: [...files] };
}

/** False means it was already saved. A failed save throws so the button can say so. */
export function saveSong(file: string): boolean {
  const library = readLibrary();
  if (library.inbox.includes(file)) return false;
  library.inbox.unshift(file);
  writeLibrary(library);
  return true;
}

/** Keep hidden stations in the editor. New stations follow the saved order in catalogue order. */
export function orderedStations(stations: readonly RadioStation[], library: Library): RadioStation[] {
  const rank = new Map(library.order.map((id, index) => [id, index]));
  const at = (s: RadioStation) => rank.get(s.dial) ?? library.order.length;
  return [...stations].sort((a, b) => at(a) - at(b));
}
