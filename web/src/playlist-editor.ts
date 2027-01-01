// The organizer sits over Just Listen. Only an explicit Play asks the player to change stations.
import { deleteAudio, importAudio } from './personal-audio';
import { StaleLibrary, newPlaylist, orderedStations, readLibrary, writeLibrary, type Library, type Playlist } from './playlist-library';
import { readShare, shareHash } from './playlist-share';
import { editorStyle } from './playlist-style';
import type { RadioStation, RadioTrack } from './radio-player';
import { atlanticToday, filterSeasonalStations, readChristmasRadioSeason } from './radio-season';

// The page builder supplies only explicitly public music, without the talk station.
declare const PUBLIC_SONG_FILES: string[];

interface Options {
  music: ReadonlyMap<string, RadioTrack>;
  stations: readonly RadioStation[];
  personal: Map<string, RadioTrack>;
  refresh: () => void;
  play: (dial: string) => void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
}
function button(text: string, click: () => void, label = text, style = '') {
  const b = make('button', text);
  b.type = 'button';
  b.className = style;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', click);
  return b;
}
function group(kind: string, ...children: Node[]) {
  const box = make('div', ...children);
  box.className = kind;
  return box;
}
const count = (n: number) => n === 1 ? '1 song' : `${n} songs`;
const title = (name: string, detail: string) => make('span', name, make('small', detail));
const featured = 'new-year-2027';

export function mountEditor({ music, stations, personal, refresh, play }: Options) {
  const publicFiles = new Set(PUBLIC_SONG_FILES);
  const shareable = new Map([...music].filter(([file]) => publicFiles.has(file)));
  const christmas = readChristmasRadioSeason(new URLSearchParams(location.search), atlanticToday()).active;
  const active = new Set(filterSeasonalStations(stations, christmas).flatMap(s => s.tracks.map(t => t.file)));
  const track = (file: string) => music.get(file) ?? personal.get(file);
  const playable = (file: string) => personal.has(file) || (music.has(file) && active.has(file));
  const pinned = stations.find(s => s.dial === featured);
  let target = '', search = '';
  const heading = make('h2', 'Your music'), nav = make('nav'), body = make('section'), status = make('div');
  const dialog = make('dialog', make('header', heading, button('Done', () => dialog.close())), nav, body, status);
  dialog.id = 'playlistEditor';
  dialog.setAttribute('aria-label', 'Your music');
  dialog.addEventListener('keydown', e => e.stopPropagation());
  nav.setAttribute('aria-label', 'Music library');
  status.setAttribute('role', 'status');
  document.head.append(make('style', editorStyle));
  document.body.append(dialog);

  const views = { Inbox: inbox, Playlists: playlists, Stations: dial };
  for (const [name, view] of Object.entries(views)) nav.append(button(name, () => view()));

  // A share preview is a snapshot. The other views hold live library records.
  let redraw: (() => void) | undefined;
  function show(tab: keyof typeof views, name?: string) {
    redraw = name === undefined ? views[tab] : undefined;
    heading.textContent = name ?? 'Your music';
    for (const b of nav.children) b.setAttribute('aria-pressed', String(b.textContent === tab));
    body.replaceChildren();
    status.textContent = '';
    if (!dialog.open) dialog.showModal();
    body.scrollTop = 0;
    if (!dialog.contains(document.activeElement)) nav.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus();
  }

  // Keep focus on the same row after moving a song or changing station visibility.
  function focusRow(index: number, control = 0) {
    const rows = body.querySelectorAll('.line');
    const buttons = rows[Math.min(index, rows.length - 1)]?.querySelectorAll('button');
    if (!buttons?.length) return;
    (buttons[control]?.disabled ? [...buttons].find(b => !b.disabled) : buttons[control])?.focus();
  }

  function save(lib: Library, reset?: () => void) {
    try { writeLibrary(lib); }
    catch (error) {
      if (error instanceof StaleLibrary) {
        sync();
        status.textContent = error.message;
        return false;
      }
      // Discard any unsaved mutations before another edit can write them by accident.
      reset?.();
      status.textContent = 'Could not save. Reopen your playlists and check browser storage.';
      return false;
    }
    refresh();
    return true;
  }

  function nameForm(action: string, value: string, accept: (name: string) => void) {
    const field = make('input'), submit = make('button', action);
    field.id = 'playlistName';
    field.placeholder = 'Playlist name';
    field.setAttribute('aria-label', field.placeholder);
    field.maxLength = 80;
    field.required = true;
    field.defaultValue = value;
    submit.className = 'primary';
    const form = make('form', field, submit);
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!field.value.trim()) { status.textContent = 'Give your playlist a name.'; field.focus(); return; }
      accept(field.value.trim());
    });
    return form;
  }

  function create(files: string[] = []) {
    return nameForm(files.length ? 'Save playlist' : 'Create', files.length ? 'Shared playlist' : '', name => {
      const lib = readLibrary();
      let list: Playlist;
      try { list = newPlaylist(name, files); }
      catch { status.textContent = 'This browser could not create a playlist.'; return; }
      lib.playlists.push(list);
      if (save(lib)) { target = list.id; edit(); }
    });
  }

  function inbox() {
    show('Inbox');
    const lib = readLibrary();
    const selected = lib.playlists.find(p => p.id === target) ?? lib.playlists[0];
    target = selected?.id ?? '';
    if (selected) {
      const pick = make('select');
      pick.id = 'playlistTarget';
      pick.setAttribute('aria-label', 'Add songs to');
      for (const list of lib.playlists) pick.add(new Option(list.name, list.id));
      pick.value = selected.id;
      pick.onchange = () => { target = pick.value; inbox(); body.querySelector('select')?.focus(); };
      body.append(make('h3', 'Add songs to'), group('actions', pick, button('Open', edit), button('New', () => {
        playlists(); body.querySelector('input')?.focus();
      })));
    } else {
      body.append(make('h3', 'Start a playlist'), create(), make('p', 'Add songs to turn your playlist into a radio station.'));
    }

    function row(file: string, source: 'saved' | 'audio' | 'game') {
      const song = track(file);
      const name = song?.title ?? 'Unavailable song';
      const detail = !song ? 'Skipped' : personal.has(file) ? 'Private' : !playable(file) ? 'Seasonal' : '';
      const line = group('line', title(name, detail));
      if (song) {
        const added = selected?.files.includes(file);
        const add = button(added ? 'Added' : 'Add', () => {
          if (!selected) {
            body.querySelector('input')?.focus();
            status.textContent = 'Create a playlist first.';
            return;
          }
          if (selected.files.includes(file)) return;
          selected.files.push(file);
          if (!save(lib)) { selected.files.pop(); return; }
          for (const b of addButtons.get(file) ?? []) {
            b.textContent = 'Added';
            b.setAttribute('aria-label', `Added ${name}`);
            b.setAttribute('aria-disabled', 'true');
          }
          status.textContent = `Added to ${selected.name}.`;
        }, `${added ? 'Added' : 'Add'} ${name}`);
        add.disabled = !!added;
        addButtons.set(file, [...(addButtons.get(file) ?? []), add]);
        line.append(add);
      }
      if (source === 'saved') line.append(button('×', () => {
        const index = lib.inbox.indexOf(file);
        lib.inbox.splice(index, 1);
        if (save(lib)) { inbox(); focusRow(index, 1); }
        else lib.inbox.splice(index, 0, file);
      }, `Remove ${name} from inbox`));
      if (source === 'audio') line.append(button('Delete', () => removeAudio(file), `Delete ${name}`, 'danger'));
      return line;
    }

    const addButtons = new Map<string, HTMLButtonElement[]>();
    body.append(make('h3', `Saved songs · ${lib.inbox.length}`));
    if (!lib.inbox.length) body.append(make('p', 'Save a song while you listen or drive. It will appear here.'));
    for (const file of lib.inbox) body.append(row(file, 'saved'));

    const upload = make('input');
    upload.type = 'file'; upload.accept = '.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus'; upload.multiple = true; upload.hidden = true;
    upload.onchange = () => { if (upload.files?.length) void addAudio([...upload.files]); };
    body.append(make('h3', 'Your audio'), make('p', 'Up to 32 MB per song. Private to this browser and site. Clearing site data removes your files.'),
      upload, button('Import audio', () => upload.click()));
    for (const file of personal.keys()) body.append(row(file, 'audio'));

    const find = make('input'), results = make('div');
    find.type = 'search'; find.placeholder = 'Search game music'; find.value = search;
    find.setAttribute('aria-label', find.placeholder);
    const songs = [...music.values()].sort((a, b) => a.title.localeCompare(b.title));
    const catalogue = songs.map(song => row(song.file, 'game'));
    const filter = () => {
      search = find.value;
      const query = search.toLowerCase().trim();
      const matches = catalogue.filter((_, i) => songs[i].title.toLowerCase().includes(query));
      results.replaceChildren(...(matches.length ? matches : [make('p', 'No songs found.')]));
    };
    find.oninput = filter;
    filter();
    body.append(make('h3', 'Game music'), find, results);
  }

  async function addAudio(files: File[]) {
    let added = 0, duplicates = 0, failed = 0, reason = '';
    for (const file of files) {
      status.textContent = `Importing ${added + duplicates + failed + 1} of ${files.length}…`;
      try {
        const song = await importAudio(file);
        if (personal.has(song.file)) duplicates++; else added++;
        personal.set(song.file, song);
      } catch (error) {
        failed++;
        reason = error instanceof Error ? error.message : 'Could not import audio.';
      }
    }
    refresh();
    if (dialog.open && nav.firstElementChild?.getAttribute('aria-pressed') === 'true') inbox();
    status.textContent = `${count(added)} imported.${duplicates ? ` ${duplicates} already here.` : ''}${failed ? ` ${failed} failed. ${reason}` : ''}`;
  }

  async function removeAudio(file: string) {
    if (!confirm('Delete this audio from this browser and remove it from all playlists?')) return;
    try { await deleteAudio(file); }
    catch { status.textContent = 'Could not delete this audio.'; return; }
    personal.delete(file);
    const lib = readLibrary();
    lib.inbox = lib.inbox.filter(f => f !== file);
    for (const list of lib.playlists) list.files = list.files.filter(f => f !== file);
    // The bytes are gone even if this browser can no longer write the references.
    if (!save(lib)) {
      if (dialog.open) inbox();
      status.textContent = 'Audio deleted. Could not remove the unavailable song from your lists.';
      refresh();
    } else if (dialog.open) inbox();
  }

  function start(id: string) {
    const lib = readLibrary();
    if (lib.hidden.includes(id)) {
      lib.hidden = lib.hidden.filter(dial => dial !== id);
      if (!save(lib)) return;
    }
    dialog.close();
    play(id);
  }

  function playlists() {
    show('Playlists');
    const lib = readLibrary();
    body.append(make('h3', 'New playlist'), create(), make('h3', 'Your stations'));
    if (!lib.playlists.length) body.append(make('p', 'Create a playlist, then add songs from your inbox.'));
    for (const list of lib.playlists) {
      const open = button(list.name, () => { target = list.id; edit(); }, `Edit ${list.name}`, 'entry');
      open.append(make('small', count(list.files.length) + ' · Edit →'));
      const launch = button('Play', () => start(list.id), `Play ${list.name}`);
      launch.disabled = !list.files.some(playable);
      body.append(group('line', open, launch));
    }
    if (pinned?.tracks.length) {
      body.append(make('h3', 'Featured playlist'), group('line', title(pinned.name, count(pinned.tracks.length)),
        button('Play', () => start(featured), `Play ${pinned.name}`, 'primary'),
        button('Share', () => share(pinned.tracks.map(t => t.file)), `Share ${pinned.name}`)));
    }
    body.append(make('p', 'Playing a hidden playlist puts it back on the dial.'));
  }

  function arrows(index: number, length: number, name: string, move: (to: number) => void) {
    const up = button('↑', () => move(index - 1), `Move ${name} up`);
    const down = button('↓', () => move(index + 1), `Move ${name} down`);
    up.disabled = index === 0; down.disabled = index === length - 1;
    return [up, down];
  }

  function edit() {
    const lib = readLibrary(), list = lib.playlists.find(p => p.id === target);
    if (!list) { playlists(); return; }
    show('Playlists');
    redraw = edit;
    const launch = button('Play', () => start(list.id), 'Play', 'primary');
    launch.disabled = !list.files.some(playable);
    body.append(nameForm('Rename', list.name, name => {
      list.name = name;
      if (save(lib, edit)) { edit(); status.textContent = 'Playlist renamed.'; }
    }), group('actions', launch, button('Add songs', inbox), button('Share', () => share(list.files)), button('Delete', () => {
      if (!confirm('Delete this playlist? Your saved songs and audio will stay here.')) return;
      lib.playlists = lib.playlists.filter(p => p.id !== list.id);
      lib.order = lib.order.filter(id => id !== list.id);
      lib.hidden = lib.hidden.filter(id => id !== list.id);
      if (save(lib, edit)) playlists();
    }, 'Delete playlist', 'danger')), make('h3', count(list.files.length)));
    if (!list.files.length) body.append(make('p', 'Add a song to put this playlist on the dial.'));
    if (lib.hidden.includes(list.id)) body.append(make('p', 'Play to put this playlist back on the dial.'));
    list.files.forEach((file, index) => {
      const name = track(file)?.title ?? 'Unavailable song';
      const detail = !playable(file) ? 'Skipped · seasonal or missing' : personal.has(file) ? 'Private' : '';
      body.append(group('line', title(`${index + 1}. ${name}`, detail),
        ...arrows(index, list.files.length, name, to => {
          list.files.splice(index, 1);
          list.files.splice(to, 0, file);
          if (save(lib, edit)) { edit(); focusRow(to, to > index ? 1 : 0); }
        }), button('×', () => {
          list.files.splice(index, 1);
          if (save(lib, edit)) { edit(); focusRow(index, 2); }
        }, `Remove ${name} from playlist`)));
    });
  }

  function dial() {
    show('Stations');
    const lib = readLibrary();
    const all = orderedStations([...stations, ...lib.playlists.map(p => ({ dial: p.id, name: p.name, tracks: [] }))], lib);
    const order = all.map(s => s.dial);
    body.append(group('actions', button('Restore defaults', () => {
      lib.order = []; lib.hidden = [featured];
      if (save(lib, dial)) dial();
    }), button('Show all', () => {
      lib.hidden = [];
      if (save(lib, dial)) dial();
    })), make('p', 'Move stations up or down the dial. Empty playlists and out-of-season stations wait until they have songs to play.'));
    all.forEach(({ dial: id, name }, index) => {
      const hidden = lib.hidden.includes(id), action = hidden ? 'Show' : 'Hide';
      body.append(group('line', title(name, (id === featured || id.startsWith('pl:') ? 'Playlist' : id + ' FM') + (hidden ? ' · Hidden' : '')),
        ...arrows(index, order.length, name, to => {
          order.splice(index, 1);
          order.splice(to, 0, id);
          lib.order = order;
          if (save(lib, dial)) { dial(); focusRow(to, to > index ? 1 : 0); }
        }), button(action, () => {
          lib.hidden = hidden ? lib.hidden.filter(d => d !== id) : [...lib.hidden, id];
          if (save(lib, dial)) { dial(); focusRow(index, 2); }
        }, `${action} ${name}`)));
    });
  }

  function share(files: string[]) {
    let hash: string;
    try { hash = shareHash(files, shareable); }
    catch { status.textContent = 'Too many songs for one link. Try a shorter playlist.'; return; }
    if (!hash) { status.textContent = 'Only game music can be shared. Add a game song first.'; return; }
    show('Playlists', 'Share playlist');
    const field = make('input');
    field.readOnly = true; field.setAttribute('aria-label', 'Playlist link');
    const url = new URL('./', location.href);
    url.username = url.password = '';
    field.value = url.href + hash;
    field.onclick = () => field.select();
    const copy = button('Copy link', async () => {
      try { await navigator.clipboard.writeText(field.value); status.textContent = 'Link copied.'; }
      catch { field.focus(); field.select(); status.textContent = 'Select and copy the link above.'; }
    }, 'Copy link', 'primary');
    body.append(make('p', 'The link includes only game songs in order. Your playlist name and personal audio stay private.'),
      group('actions', field, copy));
  }

  function preview() {
    if (!location.hash.startsWith('#playlist=')) return;
    const shared = readShare(location.hash, shareable);
    const clean = new URL(location.href);
    clean.hash = '';
    history.replaceState(history.state, '', clean);
    show('Playlists', 'Shared playlist');
    if (!shared?.files.length) { body.append(make('p', 'This link has no available game songs.')); return; }
    body.append(make('h3', count(shared.files.length)), create(shared.files));
    if (shared.missing) body.append(make('p', `${shared.missing} unavailable. Only the songs below will be saved.`));
    body.append(make('ol', ...shared.files.map(file => make('li', music.get(file)!.title))));
  }

  addEventListener('hashchange', preview);
  preview();
  function sync() {
    if (!dialog.open || !redraw) return;
    const view = redraw, top = body.scrollTop, message = status.textContent;
    const field = body.querySelector<HTMLInputElement>('#playlistName');
    const draft = field && field.value !== field.defaultValue ? field.value : null;
    const focused = document.activeElement;
    view();
    // A first playlist created elsewhere can replace the Inbox form with a picker.
    if (view === inbox && draft !== null && !body.querySelector('#playlistName')) playlists();
    const next = body.querySelector<HTMLInputElement>('#playlistName');
    if (next && draft !== null && (view !== edit || redraw === edit)) next.value = draft;
    if (field && next && focused === field) {
      next.focus();
      next.setSelectionRange(field.selectionStart, field.selectionEnd);
    } else if (focused instanceof HTMLInputElement && focused.type === 'search') {
      body.querySelector<HTMLInputElement>('input[type=search]')?.focus();
    }
    status.textContent = message;
    body.scrollTop = top;
  }
  return { open: inbox, sync };
}
