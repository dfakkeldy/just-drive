import { civicCurb, civicStop, searchCivics, type CivicIndex } from '../civics';
import { CRAZY_SPEED } from './crazy';
import { REFUSAL, REST_TIME, type TripAnswer } from './driver';
import { cabAreas, menuStop } from './maps';
import { previewRide, type Field } from './plan';
import { pinPicker, routeView } from './ride-map';
import { distanceText } from './screen';
import type { CabMode, MapLoader, TripMap, TripStop } from './trip';
import type { Destination } from './ui';

export interface PlannerActions {
  map: TripMap;
  load: MapLoader;
  at: { x: number; z: number; heading: number; speed: number };
  half: number;
  read(id: string): Promise<CivicIndex[]>;
  items(id: string): Promise<readonly Destination[]>;
  start(stops: TripStop[], mode: CabMode): Promise<TripAnswer>;
  dismiss(): void;
}

export const plannerStyle = `
#cabPick section[hidden]{display:none}
#cabPick section{min-width:0;overflow:auto}
#cabPick .rideTools{display:flex;align-items:center;justify-content:space-between;gap:6px}
#cabPick #cabPlan,#cabPick #rideStart,#cabPick #ridePlanner canvas + .rideTools button:last-child{background:#1d5a52;border-color:#39e6c8}
#cabPick #ridePlanner{max-height:100%;gap:7px;overscroll-behavior:contain;overflow-wrap:anywhere;scroll-padding-bottom:84px}
#cabPick #ridePlanner .rideFooter{position:sticky;bottom:0;display:flex;align-items:center;justify-content:space-between;gap:10px;background:#0e1d23;box-shadow:0 10px 0 10px #0e1d23;padding-top:6px;border-top:1px solid #30504f}
#cabPick #rideStart{flex:none;padding:8px 16px}
#cabPick #ridePlanner p[role=status]:empty{display:none}
#ridePlanner div[role=status]{min-height:1.4em}
#ridePlanner .ridePreview canvas{max-width:360px;margin:4px auto}
#cabPick #ridePlanner .rideFooter:has(#rideSummary:empty) button{flex:1}
#cabPick #ridePlanner .rideOrder{gap:6px}
#cabPick #ridePlanner .rideTools button:first-child{min-width:0}
#ridePlanner select{font:16px system-ui;background:#071417;color:inherit;border:1px solid #6b7780;border-radius:8px;min-height:44px;max-width:100%;min-width:0}
#ridePlanner canvas{display:block;width:100%;height:auto;background:#071417;border-radius:10px;margin:6px 0;touch-action:manipulation}
#cabPick #ridePlanner button{min-width:44px;padding:7px 10px}
#cabPick #ridePlanner button:disabled{opacity:.45;cursor:default}
#ridePlanner .rideOrder{display:grid}
#ridePlanner .rideOrder button:first-child{flex:1;text-align:left;min-width:0}
#ridePlanner b{display:block;color:#57e4cd;font-size:12px;letter-spacing:.055em;text-transform:uppercase}
#ridePlanner .remove{color:#ffcf8a}
#ridePlanner .leg{padding-left:10px;font-size:13px;color:#badbd7}
#ridePlanner .leg.failed{color:#ffcf8a}
#ridePlanner #rideSummary{color:#eef2f6;font-size:13px;font-weight:650}
#cabPick #ridePlanner ul{min-height:110px;flex:1 0 140px}
#cabPick #ridePlanner:has(ul){height:100%}
#cabPick #ridePlanner input{flex-shrink:0;min-width:0}
#ridePlanner input,#ridePlanner select{box-sizing:border-box}
#ridePlanner .rideTools select{flex:1}
#ridePlanner li button{overflow-wrap:anywhere}
#cabPanel:is([data-replan],[data-state=arrived]){flex-wrap:wrap}
#cabPanel:is([data-replan],[data-state=arrived]) div{flex:1 0 100%}
#cabPanel:is([data-replan],[data-state=arrived]) button{flex:1;padding:4px}
#cabPanel[data-order] strong,#cabPanel[data-state=arrived] strong{white-space:normal;overflow-wrap:anywhere}
@media(max-width:460px){#cabPick #ridePlanner{padding:12px}#cabPick .rideOrder .rideTools{gap:4px}}
@media(max-height:430px){
#cabPick section:has(#cabPlan){gap:4px;padding-block:6px}
#cabPick section:has(#cabPlan) p:empty{display:none}
#cabPick section:has(#cabPlan) ul{min-height:100px}
#cabPick #ridePlanner p:not(:empty){display:block}#cabPick #ridePlanner{padding:8px 12px}}
`;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  return Object.assign(document.createElement(tag), { textContent: text, className });
}
function button(text: string, run: () => void, id = '') {
  const b = element('button', text);
  if (id) b.id = id;
  b.type = 'button'; b.onclick = run;
  return b;
}
const areaName = (id: string) => cabAreas.find(a => a.id === id)!.name;
const duration = (seconds: number) => seconds < 60 ? Math.ceil(seconds) + ' s' : Math.round(seconds / 60) + ' min';
const pointName = (east: number, north: number) => ' · ' + Math.round(east) + ' E, ' + Math.round(north) + ' N';

/** Edits stay here. Only Start ride may replace the driver's itinerary. */
export class RidePlanner {
  readonly page = element('section');
  private from?: Field;
  private to?: Field;
  private stops: Field[] = [];
  private indexes: CivicIndex[] = [];
  private version = 0;
  private editing = false;
  private readonly mode = element('select');
  private readonly catalog = new Map<string, readonly Destination[]>();
  private readonly size = () => {
    const viewport = window.visualViewport;
    if (viewport) {
      this.page.parentElement!.style.top = viewport.offsetTop + 'px';
      this.page.parentElement!.style.height = viewport.height + 'px';
    }
  };
  constructor(private act: PlannerActions, private close: () => void, private back: () => void) {
    this.page.id = 'ridePlanner'; this.page.hidden = true;
    this.mode.id = 'rideMode'; this.mode.ariaLabel = 'Ride mode';
    this.mode.onchange = () => this.show('rideMode');
  }
  open(variant: HTMLSelectElement) {
    this.mode.replaceChildren(...[...variant.options].map(o => new Option(o.text, o.value)));
    this.mode.value = variant.value;
    this.page.hidden = false;
    window.visualViewport?.addEventListener('resize', this.size);
    window.visualViewport?.addEventListener('scroll', this.size);
    this.size();
    this.show();
  }
  hide() {
    this.version++; this.page.hidden = true;
    window.visualViewport?.removeEventListener('resize', this.size);
    window.visualViewport?.removeEventListener('scroll', this.size);
    this.page.parentElement!.style.removeProperty('top');
    this.page.parentElement!.style.removeProperty('height');
    this.page.onkeydown = null; this.page.replaceChildren();
  }
  key(ev: KeyboardEvent) {
    if (ev.key === 'Escape') { ev.preventDefault(); this.escape(); return; }
    if (ev.key === 'Tab') {
      ev.preventDefault();
      const targets = [...this.page.querySelectorAll<HTMLElement>('button:enabled, input, select, canvas[tabindex="0"]')].filter(e => e.getClientRects().length);
      const i = targets.indexOf(document.activeElement as HTMLElement);
      targets[(i + (ev.shiftKey ? targets.length - 1 : 1)) % targets.length]?.focus();
      return;
    }
    if (ev.target instanceof HTMLButtonElement && (ev.key === 'Enter' || ev.code === 'Space')) {
      ev.preventDefault();
      if (!ev.repeat) ev.target.click();
      return;
    }
    if (ev.target instanceof HTMLCanvasElement) ev.target.onkeydown?.(ev);
    else this.page.onkeydown?.(ev);
  }
  escape() { if (this.editing) this.show(); else this.back(); }
  private heading(title: string) {
    const header = element('div', '', 'rideTools');
    const h = element('h2', title); h.id = 'rideTitle';
    header.append(h, button('Back', () => this.escape(), 'rideBack'));
    this.page.onkeydown = null; this.page.replaceChildren(header);
    this.page.scrollTop = 0;
  }
  private show(focus = 'rideTo') {
    const version = ++this.version;
    this.act.dismiss();
    this.editing = false;
    this.heading('Plan a ride');
    const order = element('div', '', 'rideOrder'), notes: HTMLElement[] = [];
    const field = (title: string, stop: Field | undefined, id: string, save: (s: Field) => void, index?: number) => {
      const row = element('div', '', 'rideTools');
      const edit = button(stop?.label ?? (id === 'rideFrom' ? 'Current position' : 'Choose a destination'), () =>
        this.edit(title, stop, s => { save(s); this.show(id); }, id === 'rideFrom'), id);
      edit.prepend(element('b', title)); row.append(edit);
      if (index !== undefined) {
        for (const step of [-1, 1]) {
          const j = index + step;
          const move = button(step < 0 ? '↑' : '↓', () => {
            [this.stops[index], this.stops[j]] = [this.stops[j], this.stops[index]];
            this.show('rideStop' + j);
          });
          move.ariaLabel = 'Move stop ' + (index + 1) + (step < 0 ? ' up' : ' down');
          move.disabled = !this.stops[j]; row.append(move);
        }
        const remove = button('×', () => { this.stops.splice(index, 1); this.show('rideAdd'); });
        remove.ariaLabel = 'Remove stop ' + (index + 1); remove.className = 'remove'; row.append(remove);
      }
      order.append(row);
      if (stop) {
        const note = element('div', 'Checking roads…', 'leg'); notes.push(note); order.append(note);
      }
    };
    let number = 0;
    field(this.from ? '1 · From' : 'From', this.from, 'rideFrom', s => this.from = s);
    if (this.from) {
      number++;
      order.append(element('p', 'The cab drives to your pickup first. The total includes that leg.'));
    }
    this.stops.forEach((s, i) => field(++number + ' · Stop ' + (i + 1), s, 'rideStop' + i, next => this.stops[i] = next, i));
    order.append(button('+ Add stop', () => this.edit('Add stop', undefined, s => {
      this.stops.push(s); this.show('rideStop' + (this.stops.length - 1));
    }), 'rideAdd'));
    field(this.to ? ++number + ' · To' : 'To', this.to, 'rideTo', s => this.to = s);
    const preview = element('div', '', 'ridePreview'), summary = element('div'), status = element('p');
    summary.id = 'rideSummary'; status.role = 'status';
    const start = element('button', 'Start ride'); start.id = 'rideStart';
    start.disabled = true;
    const footer = element('div', '', 'rideFooter');
    footer.append(summary, start);
    this.page.append(this.mode, order, preview, status, footer);
    this.page.querySelector<HTMLElement>('#' + focus)?.focus();
    const fields = [this.from, ...this.stops, this.to].filter((s): s is Field => !!s);
    if (!fields.length) { summary.textContent = 'Choose a place, address, junction or map pin.'; return; }
    const { map, at, load, half } = this.act, mode = this.mode.value as CabMode;
    const current = () => version === this.version;
    const previewFields = async () => {
      const plan = await previewRide(map, at, half, load, fields, this.indexes, mode, current);
      if (!current() || !plan.failure || this.indexes.length === cabAreas.length || !fields.some(s => s.civic)) return plan;
      // A quick selection can beat the second copy of an overlapping address.
      const indexes = (await Promise.all(cabAreas.map(a => this.act.read(a.id).catch(() => [])))).flat();
      if (!current()) return plan;
      this.indexes = indexes;
      return previewRide(map, at, half, load, fields, indexes, mode, current);
    };
    void previewFields().then(plan => {
      if (!current()) return;
      let metres = 0, seconds = 0;
      for (const [i, note] of notes.entries()) {
        const leg = plan.legs[i];
        if (!leg) {
          if (i === plan.legs.length && plan.failure) {
            note.classList.add('failed');
            const civic = fields[i].civic;
            note.textContent = plan.failure === 'not-ready' || civic && this.indexes.length < cabAreas.length
              ? 'Map data unavailable. Try again.'
              : civic && plan.failure === 'no-street' ? 'No verified road entrance for this address.' : REFUSAL[plan.failure];
          } else note.textContent = 'Waiting for the previous leg.';
          continue;
        }
        const time = REST_TIME + (mode === 'crazy' ? leg.metres / CRAZY_SPEED : leg.seconds);
        metres += leg.metres; seconds += time;
        const via = leg.sections!.slice(1, -1).map(s => areaName(s.map.area));
        if (plan.stops[i].area !== fields[i].area) via.push(areaName(plan.stops[i].area));
        const civic = plan.stops[i].civic;
        const offset = civic?.access ? ' · ' + civicCurb(civic.access, leg.stop)
          : plan.stops[i].entrance ? ' · ' + leg.stop.street + ' · ' + Math.round(leg.stop.distance) + ' m straight to site'
          : leg.stop.distance > 5 ? ' · curb ' + Math.round(leg.stop.distance) + ' m away' : '';
        note.textContent = distanceText(leg.metres) + ' · ~' + duration(time) + (via.length ? ' via ' + via.join(' → ') : '') + offset;
      }
      if (plan.legs.length) preview.append(routeView(plan.legs, [map.village[0] + at.x, map.village[1] - at.z]));
      if (plan.failure) {
        status.textContent = 'Check point ' + (plan.legs.length + 1) + '. Your existing ride is unchanged.';
        if (plan.failure === 'not-ready') preview.append(button('Retry', () => this.show()));
        return;
      }
      summary.textContent = distanceText(metres) + ' by road · about ' + duration(seconds) + (mode === 'crazy' ? ' plus map loading' : ' plus traffic and map loading');
      if (!this.to) { status.textContent = 'Choose To to finish the route.'; return; }
      start.disabled = false;
      start.onclick = async () => {
        start.disabled = true; status.textContent = 'Checking the route…';
        const answer = await this.act.start(plan.stops, mode);
        if (!current()) return;
        if (answer.ok) {
          this.stops = []; this.from = this.to = undefined; this.close();
        } else { status.textContent = answer.text; start.disabled = false; }
      };
    }).catch(() => { if (current()) status.textContent = 'The route could not be checked. Choose a point again.'; });
  }

  private edit(title: string, previous: Field | undefined, save: (stop: Field) => void, from = false) {
    const version = ++this.version;
    this.act.dismiss(); this.editing = true; this.heading(title);
    const area = element('select'), input = element('input'), tools = element('div', '', 'rideTools');
    area.ariaLabel = 'Search area'; area.add(new Option('All maps', ''));
    for (const a of cabAreas) area.add(new Option(a.name, a.id));
    input.type = 'search'; input.maxLength = 100; input.autocomplete = 'off';
    input.placeholder = 'Address, place, street or junction'; input.ariaLabel = input.placeholder;
    const status = element('div', 'Loading maps…'), rows = element('ul'), pin = element('div');
    status.role = 'status';
    const mapButton = element('button', 'Pick on map'); mapButton.id = 'ridePin';
    tools.append(area, mapButton);
    if (from) this.page.append(button('Use current position', () => { this.from = undefined; this.show('rideFrom'); }, 'rideHere'));
    this.page.append(tools, input, status, rows, pin);
    input.focus({ preventScroll: true });
    const all: { area: string; d: Destination }[] = [];
    const packs = new Map(this.indexes.map(index => [index.area, index]));
    let loading = true, incomplete = false, revision = 0;
    let pressing = false, release = 0;
    rows.onpointerdown = () => {
      clearTimeout(release);
      pressing = true;
    };
    rows.onpointerup = rows.onpointercancel = rows.onpointerleave = () => {
      if (!pressing) return;
      // A tap's click follows pointerup. Do not replace the row under the finger.
      clearTimeout(release);
      release = window.setTimeout(() => {
        pressing = false;
        if (version === this.version && !input.hidden) fill();
      }, 350);
    };
    const fill = () => {
      const query = input.value.trim(), words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const matches = searchCivics(this.indexes, query, area.value || undefined);
      const results: HTMLLIElement[] = [];
      const add = (kind: string, stop: Field) => {
        const li = element('li'), b = button(stop.label, () => save(stop));
        b.dataset.kind = kind;
        b.dataset.key = [kind, stop.area, stop.x, stop.z, stop.civic?.id].join('/');
        li.append(b); results.push(li);
      };
      for (const p of matches) {
        const duplicate = matches.some(q => q !== p && q.label === p.label && q.community === p.community);
        add('address', { ...civicStop(p), label: p.label + ', ' + p.community + (duplicate ? pointName(p.east, p.north) : '') });
      }
      for (const { area: id, d } of all) {
        if (area.value && area.value !== id || !query && d.kind !== 'place') continue;
        const label = d.name + (d.entrance ? '' : d.detail ?? '') + ', ' + areaName(id);
        if (!words.every(w => label.toLowerCase().includes(w))) continue;
        if (/^#?\d/.test(query) && d.name.toLowerCase() !== query.toLowerCase()) continue;
        const duplicate = all.some(o => o.area === id && o.d !== d && o.d.name === d.name);
        const suffix = duplicate && !d.detail ? ' · ' + Math.round(d.x) + ' m east, ' + Math.round(-d.z) + ' m north of centre' : '';
        add(d.kind, menuStop(d, id, label + suffix));
        if (results.length >= 100) break;
      }
      status.textContent = loading ? 'Loading maps…' : !results.length ? 'No matches. Check the name or map.' : '';
      if (incomplete) status.textContent += ' Some maps could not load. Reopen to retry.';
      // Keep the focused choice in place when another area becomes available.
      if (pressing || rows.contains(document.activeElement)) return;
      if (results.length === rows.children.length && results.every((row, i) =>
        row.textContent === rows.children[i].textContent && row.firstElementChild?.getAttribute('data-key') ===
        rows.children[i].firstElementChild?.getAttribute('data-key'))) return;
      rows.replaceChildren(...results); rows.scrollTop = 0;
    };
    const display = async () => {
      const token = ++revision;
      pin.replaceChildren();
      if (!input.hidden) { fill(); input.focus(); return; }
      if (!area.value) area.value = this.act.map.area;
      const id = area.value;
      status.textContent = 'Loading roads…';
      try {
        const map = await this.act.load(id);
        if (version !== this.version || token !== revision) return;
        status.textContent = 'Tap to centre the pin. Use + to zoom in.';
        pin.append(pinPicker(map, this.act.half, areaName(id), save, previous?.area === id ? previous : undefined));
      } catch { if (version === this.version && token === revision) status.textContent = 'Map unavailable. Try another area.'; }
    };
    mapButton.onclick = () => {
      input.hidden = rows.hidden = !input.hidden;
      if (input.hidden && !area.value) area.value = previous?.area ?? this.act.map.area;
      mapButton.textContent = input.hidden ? 'Search' : 'Pick on map';
      void display();
    };
    area.onchange = () => void display();
    input.oninput = () => { pressing = false; fill(); };
    input.onfocus = fill;
    this.page.onkeydown = ev => {
      if (version !== this.version || input.hidden || ev.isComposing) return;
      const buttons = [...rows.querySelectorAll('button')];
      if (ev.key === 'Enter' && ev.target === input) {
        ev.preventDefault();
        if (!loading && !incomplete && buttons.length === 1) buttons[0].click();
        else buttons[0]?.focus();
      } else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && (ev.target === input || rows.contains(ev.target as Node))) {
        ev.preventDefault();
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement) + (ev.key === 'ArrowDown' ? 1 : -1);
        (i < 0 ? input : buttons[Math.min(i, buttons.length - 1)])?.focus();
      }
    };
    // The local list and civic index are useful while a remote road map is still loading.
    let pending = cabAreas.length * 2;
    let frame = 0;
    const update = () => {
      loading = --pending > 0;
      if (!frame && version === this.version) frame = requestAnimationFrame(() => {
        frame = 0;
        if (version === this.version && !input.hidden) fill();
      });
    };
    for (const { id } of cabAreas) {
      void this.act.read(id).then(indexes => {
        if (version !== this.version) return;
        if (!indexes.length) incomplete = true;
        for (const index of indexes) packs.set(index.area, index);
        this.indexes = cabAreas.flatMap(a => packs.get(a.id) ?? []);
      }).catch(() => { incomplete = true; }).finally(update);
      const items = this.catalog.get(id) ?? this.act.items(id);
      void Promise.resolve(items).then(list => {
        this.catalog.set(id, list);
        for (const d of list) all.push({ area: id, d });
      }).catch(() => { incomplete = true; }).finally(update);
    }
  }
}
