// A playlist as a link: '#playlist=1.first-song.second-song'.
// The 1 is the format version. Each part after it is one public game song: its file name without '.mp3', in playing order.
// Nothing else goes in the link: no playlist name, no title, and no song that the player imported.
// Every part must be a plain song id, so a link needs no decoding. One bad part makes the whole link unreadable.

import type { RadioTrack } from './radio-player';

const PREFIX = '#playlist=';
const VERSION = '1';
/** A full stop is never in a song id, and a URL never escapes it. */
const SEPARATOR = '.';
const SONG_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ENDING = '.mp3';

/** The longest link that is made or read, in characters from the '#'. The whole game's music is about a third of it. */
export const MAX_SHARE_LENGTH = 16384;

/**
 * The link fragment for a playlist. Songs that are not in `music` are left out: imported, retired or talk.
 * A song that is in the list twice stays in the link twice. With no song left, the answer is ''.
 * Throws a RangeError when the link would be too long, because a shortened playlist would look complete.
 */
export function shareHash(files: readonly string[], music: ReadonlyMap<string, RadioTrack>): string {
  const ids: string[] = [];
  for (const file of files) {
    if (!music.has(file) || !file.endsWith(ENDING)) continue;
    const id = file.slice(0, -ENDING.length);
    if (SONG_ID.test(id)) ids.push(id);
  }
  if (!ids.length) return '';
  const hash = PREFIX + [VERSION, ...ids].join(SEPARATOR);
  if (hash.length > MAX_SHARE_LENGTH) throw new RangeError('This playlist is too long to share as a link.');
  return hash;
}

/**
 * Reads a link fragment. `files` are keys of `music`, in the link's order. `missing` counts the well-formed songs that
 * this game does not have, such as retired ones; when all are missing, `files` is empty.
 * The answer is null for any other fragment, another version, a malformed link or one that is too long.
 */
export function readShare(hash: string, music: ReadonlyMap<string, RadioTrack>): { files: string[]; missing: number } | null {
  if (typeof hash !== 'string' || hash.length > MAX_SHARE_LENGTH || !hash.startsWith(PREFIX)) return null;
  const [version, ...ids] = hash.slice(PREFIX.length).split(SEPARATOR);
  if (version !== VERSION || !ids.length || !ids.every((id) => SONG_ID.test(id))) return null;
  const files = ids.map((id) => id + ENDING).filter((file) => music.has(file));
  return { files, missing: ids.length - files.length };
}
