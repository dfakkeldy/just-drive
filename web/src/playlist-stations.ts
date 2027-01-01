// Keep the release order independent of later catalogue additions and credit changes.
import type { RadioStation, RadioTrack } from './radio-player';
import { orderedStations, readLibrary } from './playlist-library';
import { personalTracks } from './personal-audio';

export const NEW_YEAR = `
shes-a-boat-now
dont-sell-the-boat
the-second-window
straight-up
less-the-driver
how-far-is-it-in-stitches
ten-barrels-loose
three-miles-to-the-harbour
every-other-september
the-dyers-glen
meet-me-on-smokey
every-half-hour
the-mill-across-the-river
blue-hour-at-the-co-op
two-cars-at-a-four-way-stop
one-good-earbud
west-mabou-in-reverse
the-good-scissors
saturday-at-the-laundromat
two-oclock-ferry-of-light
salt-on-the-gauge
the-bridge-is-one-car-wide
put-me-down-for-saturday
last-bus-to-the-dance
mirror-ball-at-the-rink
the-quiet-side-of-the-strait
my-name-on-the-line
over-the-hill-to-the-red-light
gold-chain-on-a-work-shirt
backshift-breakfast
nothing-on-the-roof
low-gear-high-tide
silver-boots-at-the-fire-hall
borrowed-light
the-last-house-on-the-plough-run
a-mile-of-yellow-line
half-a-tank-to-heaven
where-the-river-loses-count
the-long-way-to-your-door
`.trim().split('\n');

export function musicOf(stations: readonly RadioStation[]): Map<string, RadioTrack> {
  const music = new Map<string, RadioTrack>();
  for (const s of stations) {
    if (s.dial === '94.9') continue; // The Party Line carries speech and fictional calls.
    for (const t of s.tracks) if (/^[\w-]+\.mp3$/.test(t.file)) music.set(t.file, t);
  }
  return music;
}

function tracksFor(files: readonly string[], music: ReadonlyMap<string, RadioTrack>, personal?: ReadonlyMap<string, RadioTrack>) {
  const tracks: RadioTrack[] = [];
  for (const file of files) {
    const track = file.startsWith('local:') ? personal?.get(file) : music.get(file);
    if (track) tracks.push(track);
  }
  return tracks;
}

export function featured(music: ReadonlyMap<string, RadioTrack>): RadioStation {
  return { dial: 'new-year-2027', name: 'New Year’s Day 2027', playlist: true,
    tracks: tracksFor(NEW_YEAR.map(id => id + '.mp3'), music) };
}

export async function localSongs(previous?: Map<string, RadioTrack>): Promise<Map<string, RadioTrack>> {
  const tracks = await personalTracks().catch(() => null);
  // A denied read is not evidence that a playing song has been deleted.
  if (!tracks) return previous ?? new Map();
  return new Map(tracks.map(t => [t.file, t]));
}

// Resolve only against this brand's in-season songs and this browser's private records.
// Original clock slots never change when a listener hides or moves a station.
export function stationPlan(active: RadioStation[], personal: ReadonlyMap<string, RadioTrack>): RadioStation[] {
  const library = readLibrary(), music = musicOf(active);
  const all: RadioStation[] = active.map((s, clock) => ({ ...s, clock }));
  all.push(featured(music));
  for (const p of library.playlists) {
    all.push({ dial: p.id, name: p.name, playlist: true, tracks: tracksFor(p.files, music, personal) });
  }
  return orderedStations(all, library).filter(s => s.tracks.length && !library.hidden.includes(s.dial));
}
