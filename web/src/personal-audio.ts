// A private song never has a network address. Keep the bytes separate so building
// the dial reads only the small track records, even for a large collection.
import type { RadioTrack } from './radio-player';

const LOCAL = /^local:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const LIMIT = 32 * 1024 * 1024;
const UNAVAILABLE = 'This browser cannot access your local music. Check site storage and try again.';
const FORMAT = 'Choose an audio file this browser can play, such as MP3 or WAV.';
interface RecordRow { track: RadioTrack; digest: ArrayBuffer }

// Open only for one transaction. Wait for commit, since the last write can
// succeed and the whole transaction still fail for lack of space.
function store<T>(mode: IDBTransactionMode, work: (tracks: IDBObjectStore, songs: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction | undefined, stopped = false;
    const fail = (error?: unknown) => {
      stopped = true;
      clearTimeout(timer);
      try { tx?.abort(); } catch { /* already finished */ }
      reject(new Error(error instanceof DOMException && error.name === 'QuotaExceededError'
        ? 'There is not enough space. Remove some local audio and try again.' : UNAVAILABLE));
    };
    const timer = setTimeout(fail, 10000);
    try {
      const open = indexedDB.open('mmm.personal-audio', 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('tracks', { keyPath: 'track.file' }).createIndex('digest', 'digest', { unique: true });
        open.result.createObjectStore('songs');
      };
      open.onerror = () => fail(open.error);
      open.onblocked = () => fail();
      open.onsuccess = () => {
        const db = open.result;
        try {
          if (stopped) return;
          tx = db.transaction(['tracks', 'songs'], mode);
          const request = work(tx.objectStore('tracks'), tx.objectStore('songs'));
          tx.onabort = () => fail(tx?.error);
          tx.oncomplete = () => { clearTimeout(timer); resolve(request.result); };
        } catch (e) { fail(e); }
        finally { db.close(); }
      };
    } catch (e) { fail(e); }
  });
}

// Check the container before giving any bytes to the browser. A playlist
// pointing at other files must never become a source, even if renamed.
function audioType(name: string, bytes: Uint8Array): string {
  const head = String.fromCharCode(...bytes.subarray(0, 12));
  const frame = bytes[0] === 255 && (bytes[1] & 224) === 224;
  switch (name.toLowerCase().split('.').pop()) {
    case 'wav': if (head.startsWith('RIFF') && head.endsWith('WAVE')) return 'audio/wav'; break;
    case 'mp3': if (head.startsWith('ID3') || frame) return 'audio/mpeg'; break;
    case 'aac': if (frame) return 'audio/aac'; break;
    case 'm4a': if (head.slice(4, 8) === 'ftyp') return 'audio/mp4'; break;
    case 'flac': if (head.startsWith('fLaC')) return 'audio/flac'; break;
    case 'ogg': case 'opus': if (head.startsWith('OggS')) return 'audio/ogg'; break;
  }
  throw new Error(FORMAT);
}

function duration(blob: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    // A video element also tells us when a renamed movie has a picture.
    const probe = document.createElement('video'), url = URL.createObjectURL(blob);
    let timer: number;
    const arm = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => finish(0, true), 10000);
    };
    const finish = (seconds: number, timedOut = false) => {
      document.removeEventListener('visibilitychange', arm);
      clearTimeout(timer);
      probe.onloadedmetadata = probe.onerror = null;
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(url);
      if (Number.isFinite(seconds) && seconds > 0) resolve(seconds);
      else reject(new Error(timedOut ? 'Reading this song timed out. Try importing it again.' : FORMAT));
    };
    // Mobile browsers can suspend metadata decoding in a background tab.
    document.addEventListener('visibilitychange', arm);
    arm();
    probe.preload = 'metadata';
    probe.onerror = () => finish(0);
    probe.onloadedmetadata = () => finish(probe.videoWidth ? 0 : probe.duration);
    probe.src = url;
  });
}

export async function importAudio(file: File): Promise<RadioTrack> {
  if (!(file instanceof File) || !file.size) throw new Error(FORMAT);
  if (file.size > LIMIT) throw new Error('Choose an audio file of 32 MB or less.');
  if (!crypto.subtle || !crypto.randomUUID) throw new Error(UNAVAILABLE);
  const bytes = await file.arrayBuffer().catch(() => { throw new Error('Cannot read this file. Choose it again.'); });
  const blob = new Blob([bytes], { type: audioType(file.name, new Uint8Array(bytes)) });
  const seconds = await duration(blob);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const title = file.name.replace(/\.[^.]+$/, '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 120) || 'Local audio';
  const track = { file: 'local:' + crypto.randomUUID(), title, seconds };
  // The lookup and both writes share a transaction. Two tabs importing the
  // same song at once get the first copy, even if the filenames differ.
  const prior = await store<RecordRow | undefined>('readwrite', (tracks, songs) => {
    const lookup = tracks.index('digest').get(digest);
    lookup.onsuccess = () => {
      if (lookup.result) return;
      tracks.add({ track, digest });
      songs.add(blob, track.file);
    };
    return lookup;
  });
  return prior?.track ?? track;
}

export async function personalTracks(): Promise<RadioTrack[]> {
  const rows = await store<RecordRow[]>('readonly', tracks => tracks.getAll());
  return rows.map(row => row.track).filter(t => t && LOCAL.test(t.file) && typeof t.title === 'string'
    && Number.isFinite(t.seconds) && t.seconds > 0);
}

export async function personalBlob(file: string): Promise<Blob> {
  const blob = LOCAL.test(file) && await store<Blob>('readonly', (_, songs) => songs.get(file));
  if (!(blob instanceof Blob)) throw new Error('This song is no longer on this device.');
  return blob;
}

export async function deleteAudio(file: string): Promise<void> {
  if (!LOCAL.test(file)) throw new Error('Choose a local song to remove.');
  await store('readwrite', (tracks, songs) => {
    tracks.delete(file);
    return songs.delete(file);
  });
}
