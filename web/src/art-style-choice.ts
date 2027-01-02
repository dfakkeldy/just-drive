// Which art style this page draws. Nothing chosen means today's look, and then no style code is downloaded or compiled.
// It is decided once, when the page's modules load, because every shader is written for one style (art-style.ts).
// So the setting loads the page again, as Low detail does.
//
//   style=poster | tide | village | vivid | playdoh | topo   one style for this visit, over the saved choice
//   style=today                                              today's look for this visit
//
// The mail game keeps its own look: a style needs the drive-around mode.

import { SAVE_BLOCKED } from './detail';
import { readMode } from './mode';
import { qualityStore } from './quality-store';
import { readSite } from './site';

export const ART_STYLES = [
  { id: 'poster', label: 'Poster' },
  { id: 'tide', label: 'Tide' },
  { id: 'village', label: 'Toy village' },
  { id: 'vivid', label: 'Vivid village' },
  { id: 'playdoh', label: 'Play-Doh' },
  { id: 'topo', label: 'Topographic' },
] as const;
export type ArtStyleId = typeof ART_STYLES[number]['id'];

/** What a style builds with other shapes than today's. These are known before the style's own file arrives, because the
 * land, the trees and the grass start to load first. A style that is not listed keeps every shape. */
export interface ArtShapes {
  /** 'dough': a smooth ball or cone with few faces. 'none': no trees at all, and far woods do not rise above the land.
   * Then nothing stands in the woods, and driving there is like driving on grass. */
  trees?: 'dough' | 'none';
  /** The land draws the map's kilometre grid. */
  grid?: true;
  /** False leaves the blades of grass out. */
  grass?: false;
  /** False: the water shows no mirror of the shore, so the land is not drawn a second time for it. */
  mirror?: false;
  /** Land away from the car is drawn with a wider mesh. The land under the wheels does not change. */
  wideLand?: true;
}
const SHAPES: Partial<Record<ArtStyleId, ArtShapes>> = {
  playdoh: { trees: 'dough', grass: false, mirror: false, wideLand: true },
  topo: { trees: 'none', grid: true, grass: false, mirror: false },
};

/** The settings panel offers the list in the drive-around mode. False hides it again: then it shows only on a page that already has a style (`?style=` or a saved choice). */
export const ART_OFFERED = true;

const KEY = 'mmm.style';
const known = (value: string | null | undefined): ArtStyleId | null => ART_STYLES.find(style => style.id === value)?.id ?? null;

/** `drive` is true in the drive-around mode; Today's run (?daily=1) is the mail game whatever the mode says. An unknown name in the address gives today's look. */
export function artStyleChoice(params: URLSearchParams, drive: boolean, saved: string | null): ArtStyleId | null {
  if (!drive || params.get('daily') === '1') return null;
  return known(params.has('style') ? params.get('style') : saved);
}

/** The page where a style can apply: the game page in the drive-around mode by the address or the saved mode, not Today's run.
 * A place with no mail route drives around in the mail game too, but its address does not say so. There a saved style would
 * not apply, so the list is not shown either. */
const STYLE_PAGE: { drive: boolean; saved: ArtStyleId | null } = (() => {
  if (typeof document === 'undefined' || typeof location === 'undefined') return { drive: false, saved: null };
  try {
    // Only the game page has styles (index.html, the canvas with id "c"), not the car and truck pages.
    if (!document.getElementById('c')) return { drive: false, saved: null };
    const params = new URLSearchParams(location.search), site = readSite(location.hostname, location.pathname, params);
    const drive = readMode(params, undefined, site) === 'explore' && params.get('daily') !== '1';
    return { drive, saved: artStyleChoice(params, drive, qualityStore().read(KEY) ?? null) };
  } catch { return { drive: false, saved: null }; }
})();

/** True where the list belongs: a page on which the chosen style is drawn. */
export const ART_PAGE = STYLE_PAGE.drive;
export const ART: ArtStyleId | null = STYLE_PAGE.saved;
export const ART_SHAPES: ArtShapes = ART && SHAPES[ART] || {};

/** The style's file did not arrive: load the page again in today's look. It never resolves, so nothing starts meanwhile. */
export function artStyleFailed(error: unknown, go: (search: string) => void = search => { location.search = search; }): Promise<never> {
  console.warn('art style: the file did not load; today\'s look instead', error);
  const query = new URLSearchParams(location.search);
  query.set('style', 'today');
  go(query.toString());
  return new Promise<never>(() => {});
}

/** The list in the settings panel, before `before`. A choice is saved and the page loads again (`go`; a test gives another). */
export function artStyleSetting(panel: HTMLElement | null, before: HTMLElement | null, current: ArtStyleId | null, touch: boolean,
  go: (search: string) => void = search => { if ('?' + search === location.search || !search && !location.search) location.reload(); else location.search = search; }): void {
  if (!panel) return;
  const group = Object.assign(document.createElement('div'), { id: 'artStyle' });
  group.style.cssText = 'margin:12px 0';
  const label = Object.assign(document.createElement('label'), { textContent: 'Art style' });
  label.style.cssText = 'display:flex;align-items:center;gap:8px;margin:0';
  const list = document.createElement('select');
  list.style.cssText = 'flex:1;width:auto;font:inherit' + (touch ? ';min-height:44px;font-size:16px' : '');   // under 16 px, iPhone Safari zooms in on focus
  for (const { id, label: text } of [{ id: '', label: 'Today' }, ...ART_STYLES]) {
    const option = document.createElement('option');
    option.value = id; option.textContent = text;
    list.append(option);
  }
  list.value = current ?? '';
  label.append(list);
  const note = Object.assign(document.createElement('small'), { textContent: 'How the drive is drawn. The roads and places stay the same. The page loads again.' });
  note.style.cssText = 'display:block;margin-top:4px';
  group.append(label, note);
  list.addEventListener('change', () => {
    const want = known(list.value), saved = qualityStore().intend(KEY, want);
    if (!saved && !want && known(qualityStore().read(KEY))) { list.value = current ?? ''; list.disabled = true; note.textContent = SAVE_BLOCKED; return; }
    const query = new URLSearchParams(location.search);
    query.delete('style');
    // The list shows only where `ART_PAGE` holds, so the address or the saved mode already makes the next page drive-around.
    if (!saved && want) query.set('style', want);   // a browser that will not save still gets the choice, for this visit
    go(query.toString());
  });
  panel.insertBefore(group, before);
}
