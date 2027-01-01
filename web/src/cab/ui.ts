import { RidePlanner, plannerStyle, type PlannerActions } from './planner';
import type { CabMode } from './trip';
import type { AddressResults } from './addresses';
import { civicCurb, type Civic } from '../civics';
import type { TripAnswer, TripResult, TripState } from './driver';
import { distanceText } from './screen';

const unavailableReason = (p: Civic, incomplete?: boolean) => incomplete ? 'Could not check the road connection.'
  : p.access === null ? 'No verified road entrance on this map.' : 'No connected road to this address.';
type Search = (query: string) => AddressResults | Promise<AddressResults>;
export interface Destination {
  readonly junction?: readonly [string, string];
  readonly street?: string;
  readonly entrance?: { x: number; z: number };
  readonly detail?: string;
  readonly kind: 'place' | 'street' | 'corner' | 'address'; readonly civic?: Civic; readonly name: string; readonly x: number; readonly z: number; readonly reach?: number }
export interface CabActions {
  planner?: PlannerActions;
  readonly touch: boolean;
  distance(civic: Civic): number;
  previewCivic(p: Civic): Promise<string | { street: string | null; distance: number }>;
  civicSearch(): (id: string) => Promise<Search | null>;
  canOpen(): boolean; pause(paused: boolean): void;
  destinations(): readonly Destination[]; here(): { x: number; z: number };
  areas: readonly { id: string; name: string }[]; area: string;
  browse(id: string): Promise<{ items: Destination[]; here: { x: number; z: number } }>;
  dismiss(): void;
  ride(d: Destination, area: string): TripAnswer | Promise<TripAnswer>; stop(): void; resume(): void; cancel(): void; openMap?(): void;
  /** A cab shift in this town (fares/). Left out where there is none. */
  readonly shift?: { start(auto: boolean): void; press(id: ShiftButton['id']): void; main(): boolean; refuse(): string | null };
}
export interface ShiftButton { readonly id: 'take' | 'skip' | 'pause' | 'self' | 'drive' | 'end'; readonly text: string; readonly main?: boolean }
/** The panel during a cab shift. `total` is the number of fares and the money. */
export interface ShiftView { readonly light: 'self' | 'player' | 'rest'; readonly head: string; readonly total: string; readonly title: string; readonly note: string; /** Three places. The end of the shift is always the last one, so it never takes the place of another button. */ readonly buttons: readonly (ShiftButton | null)[] }
export interface Summary { readonly title: string; readonly text: string; readonly rows: readonly (readonly [string, string])[] }
export interface PanelView { readonly order?: string; readonly offset?: string; readonly state: TripState; readonly label: string; readonly doing: string; readonly left: number; readonly message: string; readonly result: TripResult | null; readonly refuse: string | null; readonly turn: string }

const CSS = `
#cabMode,#cabArea{min-height:38px;padding:0 10px;border-radius:8px;border:1px solid #6b7780;background:#071417;color:inherit;font:16px system-ui}
#cabMode{font-weight:700;flex-shrink:0}#cabMode:has(option[value=crazy]:checked){color:#ffcf8a;border-color:#ffb14d}
#cabTransit:not([hidden]){position:fixed;inset:0;z-index:4;pointer-events:none;display:grid;place-content:center;gap:16px;background:#071417;color:#ffcf8a;font:700 18px system-ui;text-align:center}
#cabTransit progress{width:min(78vw,460px);accent-color:#ffb14d}
#cabPick .unavailable{padding:10px 2px;color:#ffcf8a}
#cabPanel{position:fixed;z-index:5;left:10px;bottom:calc(44px + env(safe-area-inset-bottom,0px));box-sizing:border-box;width:min(330px,calc(100vw - 20px));display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--panel,#101b22e0);color:var(--ink,#eef2f6);border-left:3px solid #ffb14d;font:13px/1.35 var(--text,system-ui)}
#cabPanel[data-light=self]{border-left-color:#39e6c8}#cabPanel[data-light=rest]{border-left-color:#f4f1e4}
#cabPanel[hidden],#cabPick[hidden],#cabCard[hidden],#cabPanel button[hidden]{display:none}
#cabPanel div{flex:1;min-width:0}#cabPanel strong,#cabPanel span{display:block;overflow:hidden;text-overflow:ellipsis}#cabPanel strong{white-space:nowrap;font-size:15px}#cabPanel span{color:var(--ink-dim,#b9c4cc);max-height:2.7em}
#cabPanel button,#cabPick button,#cabCard button{min-height:44px;min-width:52px;padding:6px 12px;border:1px solid #6b7780;border-radius:8px;background:#1c2c33;color:inherit;font:700 13px var(--text,system-ui);cursor:pointer;pointer-events:auto}
#cabPanel button.main,#cabCard footer button.main{background:#1d5a52;border-color:#39e6c8}
#cabPanel button:focus-visible,#cabPick :focus-visible,#cabCard :focus-visible{outline:3px solid #fff;outline-offset:2px}
body.indoorOn #cabPanel,body.replaying #cabPanel,body.bullPaintOn #cabPanel,body:has(#settings.open) #cabPanel,body:has(#pauseScreen:not([hidden])) #cabPanel,body:has(#bigMap:not([hidden])) #cabPanel,body:has(#placesPanel:not([hidden])) #cabPanel{display:none}
body.tcOn #cabPanel{left:50%;transform:translateX(-50%);bottom:calc(182px + var(--safe-bottom,env(safe-area-inset-bottom,0px)));width:min(372px,calc(100vw - 18px));padding:6px 8px;gap:6px;font-size:12px}
body.tcOn #cabPanel strong{font-size:14px}body.tcOn #cabPanel button{padding:4px 9px;min-width:48px}
@media(orientation:landscape){body.tcOn #cabPanel{bottom:calc(8px + var(--safe-bottom,env(safe-area-inset-bottom,0px)));width:min(340px,calc(100vw - 390px))}body.tcOn #cabPanel span{max-height:1.35em;white-space:nowrap}}
:is(#cabPick,#cabCard){position:fixed;inset:0;z-index:24;display:grid;grid-template-rows:minmax(0,1fr);place-items:center;background:#05101499;padding:12px;box-sizing:border-box}
:is(#cabPick,#cabCard) section{display:flex;flex-direction:column;gap:10px;box-sizing:border-box;width:min(520px,100%);max-height:min(680px,100%);padding:18px;background:#0e1d23;color:#eef2f6;border-radius:12px;border:1px solid #2f6a63;font:14px/1.4 system-ui}
:is(#cabPick,#cabCard) h2{margin:0;font:600 24px/1.15 "Iowan Old Style",Palatino,Georgia,serif}:is(#cabPick,#cabCard) p{margin:0;color:#b9ccc8}:is(#cabPick,#cabCard) p[role=status]:not(:empty){color:#ffcf8a;font-weight:600}
:is(#cabPick,#cabCard) input{min-height:44px;padding:0 12px;border-radius:8px;border:1px solid #6b7780;background:#071417;color:inherit;font:16px system-ui}
:is(#cabPick,#cabCard) ul{list-style:none;margin:0;padding:0 2px;overflow:auto;flex:1;min-height:80px;overscroll-behavior:contain}:is(#cabPick,#cabCard) li.head{padding:10px 2px 4px;font:700 11px system-ui;letter-spacing:.12em;text-transform:uppercase;color:#39e6c8}
:is(#cabPick,#cabCard) li button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin:0 0 6px;text-align:left;font-weight:600}:is(#cabPick,#cabCard) li small{color:#b9ccc8;font-weight:500;white-space:nowrap}
:is(#cabPick,#cabCard) footer{display:flex;gap:8px}:is(#cabPick,#cabCard) footer button{flex:1}
@media(max-height:430px){:is(#cabPick,#cabCard) section{padding:10px 14px;gap:6px}:is(#cabPick,#cabCard) h2{font-size:18px}#cabPick p:not([role=status]){display:none}}
#cabPanel[data-shift]{flex-wrap:wrap;gap:4px 8px;width:min(372px,calc(100vw - 20px))}#cabPanel[data-shift] div{flex:1 0 100%}#cabPanel small{display:flex;justify-content:space-between;gap:10px;font:700 11px/1.5 var(--text,system-ui);letter-spacing:.06em;text-transform:uppercase;color:#ffb14d}
#cabPanel[data-light=self] small,#cabPanel[data-light=rest] small{color:#39e6c8}#cabPanel small b{color:var(--ink,#eef2f6);white-space:nowrap}#cabPanel small[hidden]{display:none}#cabPanel[data-shift] button{flex:1}
#cabCard section{width:min(430px,100%)}#cabCard .two{display:grid;gap:10px;overflow:auto}#cabCard .two button{text-align:left;padding:14px 16px;font-size:17px}#cabCard .two span{display:block;margin-top:3px;font:500 13px/1.4 system-ui;color:#c6d6d2}#cabCard button:disabled{opacity:.5}#cabCard .two button{background:#15282e}#cabCard .two button:first-child{border-color:#ffb14d}#cabCard .two button:nth-child(2){border-color:#39e6c8}
#cabCard ul.sum:empty{display:none}#cabCard ul.sum li{display:flex;justify-content:space-between;gap:14px;padding:6px 0;border-bottom:1px solid #ffffff1c}#cabCard ul.sum b{white-space:nowrap}
@media(orientation:landscape){body.tcOn #cabPanel[data-shift]{width:min(340px,calc(100vw - 390px));gap:2px 6px;padding:4px 8px}body.tcOn #cabPanel[data-shift] button{padding:4px 5px;min-width:44px;font-size:12px}}
@media(max-height:430px){#cabCard .two{grid-template-columns:1fr 1fr}#cabCard .two button{padding:10px 12px;font-size:15px}}
`;
const typing = (ev: Event) => ev.target instanceof HTMLElement && !!ev.target.closest('input,select,textarea,[contenteditable]');
const button = (id: string, text: string, press: () => void) => { const b = Object.assign(document.createElement('button'), { id, type: 'button', textContent: text }); b.addEventListener('click', press); return b; };

/** The trip panel, and the list that asks "Where to?". */
export class CabUI {
  private planner?: RidePlanner;
  private readonly panel = document.createElement('aside');
  private readonly title = document.createElement('strong');
  private readonly note = document.createElement('span');
  private readonly head = document.createElement('small'); private readonly headText = document.createElement('span'); private readonly headTotal = document.createElement('b');
  private readonly slots: HTMLButtonElement[] = []; private changed = 0;
  private readonly shiftButton: HTMLButtonElement;
  private readonly card = document.createElement('div');
  private readonly where: HTMLButtonElement; private readonly stopButton: HTMLButtonElement; private readonly goButton: HTMLButtonElement; private readonly endButton: HTMLButtonElement;
  private readonly pick = document.createElement('div');
  private readonly search = document.createElement('input');
  private readonly variant = document.createElement('select');
  get mode(): CabMode { return this.variant.value === 'crazy' ? 'crazy' : 'regular'; }
  set mode(mode: CabMode) { this.variant.value = mode; }
  private readonly transit = document.createElement('div');
  private readonly road = document.createElement('span');
  private readonly progress = document.createElement('progress');
  crossing(road: string | undefined, along: number, end: number) {
    this.transit.hidden = !road;
    if (!road) return;
    this.road.textContent = road + ' · ' + Math.ceil(end - along) + ' m to the next map';
    this.progress.max = end;
    this.progress.value = along;
  }
  private readonly area = document.createElement('select');
  private remote?: Awaited<ReturnType<CabActions['browse']>>;
  private sequence = 0;
  private lookup?: ReturnType<CabActions['civicSearch']>;
  private addresses?: Search | null;
  private revision = 0;
  private choice = 0;
  private readonly rows = document.createElement('ul');
  private readonly status = Object.assign(document.createElement('p'), { role: 'status' });
  private restore: HTMLElement | null = null;
  private shown = '';
  private readonly style = Object.assign(document.createElement('style'), { textContent: CSS + plannerStyle });
  private readonly key: (ev: KeyboardEvent) => void;
  constructor(private readonly act: CabActions) {
    document.head.appendChild(this.style);
    this.panel.id = 'cabPanel'; this.panel.hidden = true; this.panel.setAttribute('aria-label', 'Self-driving cab');
    const text = document.createElement('div'); text.setAttribute('role', 'status'); this.head.hidden = true; this.head.append(this.headText, this.headTotal); text.append(this.head, this.title, this.note);
    const press = (f: () => void) => () => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); f(); };   // Space stays the brake; a card that opens takes the focus
    this.where = button('cabWhere', act.touch ? 'WHERE TO' : 'Where to? · J', () => { if (performance.now() - this.changed > 300) this.open(); else this.where.blur(); }); this.where.className = 'main';
    this.stopButton = button('cabStop', 'Stop', press(() => act.stop()));
    this.goButton = button('cabResume', 'Resume', press(() => act.resume())); this.goButton.className = 'main';
    this.endButton = button('cabEnd', 'End trip', press(() => act.cancel()));
    this.shiftButton = button('cabShift', 'Cab shift', () => { if (performance.now() - this.changed > 300) this.chooseShift(); else this.shiftButton.blur(); }); this.shiftButton.hidden = !act.shift;
    this.panel.append(text, this.where, this.shiftButton, this.stopButton, this.goButton, this.endButton);
    // The same three buttons for the whole shift. A tap on one that has only just changed was meant for the old one.
    for (const id of ['fareFirst', 'fareSecond', 'fareThird']) { const b = button(id, '', press(() => { if (b.dataset.act && performance.now() - this.changed > 300) act.shift!.press(b.dataset.act as ShiftButton['id']); })); b.hidden = true; this.slots.push(b); this.panel.append(b); }
    this.card.id = 'cabCard'; this.card.hidden = true; this.card.setAttribute('role', 'dialog'); this.card.setAttribute('aria-modal', 'true'); this.card.setAttribute('aria-labelledby', 'cabCardTitle');
    this.pick.id = 'cabPick'; this.pick.hidden = true; this.pick.setAttribute('role', 'dialog'); this.pick.setAttribute('aria-modal', 'true'); this.pick.setAttribute('aria-labelledby', 'cabPickTitle');
    const card = document.createElement('section'), foot = document.createElement('footer');
    this.transit.id = 'cabTransit';
    this.transit.hidden = true;
    this.transit.append(this.road, this.progress);
    document.body.append(this.transit);
    this.variant.id = 'cabMode';
    this.variant.setAttribute('aria-label', 'Cab driving mode');
    this.variant.add(new Option('Regular cab', 'regular'));
    this.variant.add(new Option('Crazy Cab · 200 km/h', 'crazy'));
    this.variant.addEventListener('change', () => {
      this.choice++; act.dismiss(); this.status.textContent = '';
      if (this.rows.querySelector('#cabConfirm')) this.fill();
    });
    this.search.type = 'search'; this.search.maxLength = 100; this.search.placeholder = 'Address, place, street or corner'; this.search.setAttribute('aria-label', this.search.placeholder); this.search.autocomplete = 'off';
    this.area.id = 'cabArea';
    this.area.setAttribute('aria-label', 'Destination area');
    this.area.hidden = !act.areas.length;
    for (const a of act.areas) this.area.add(new Option(a.name, a.id));
    this.area.addEventListener('change', () => { void this.browse(); });
    this.search.addEventListener('input', () => {
      this.choice++; this.act.dismiss();
      if (!this.area.value || this.area.value === act.area || this.remote) this.status.textContent = '';
      this.fill();
    });
    if (act.openMap) foot.append(button('cabMap', 'Choose on the map', () => { this.close(); act.openMap!(); }));
    if (act.shift) foot.append(button('cabPickShift', 'Cab shift', () => { this.close(); this.chooseShift(); }));
    foot.append(button('cabClose', act.touch ? 'Close' : 'Close · Esc', () => this.close()));
    card.append(Object.assign(document.createElement('h2'), { id: 'cabPickTitle', textContent: 'Where to?' }),
      Object.assign(document.createElement('p'), { textContent: 'The cab drives there on the streets and stops at the curb. Steer or brake to take over.' }), this.variant, this.area, this.search, this.status, this.rows, foot);
    this.pick.append(card);
    if (act.planner) {
      const plan = button('cabPlan', 'Plan a ride', () => {
        this.choice++; act.dismiss();
        card.hidden = true;
        this.pick.setAttribute('aria-labelledby', 'rideTitle');
        this.planner!.open(this.variant);
      });
      const header = Object.assign(document.createElement('div'), { className: 'rideTools' });
      card.prepend(header); header.append(card.querySelector('h2')!, plan);
      this.planner = new RidePlanner(act.planner, () => this.close(), () => {
        act.dismiss(); this.planner!.hide(); card.hidden = false;
        this.pick.setAttribute('aria-labelledby', 'cabPickTitle');
        this.status.textContent = ''; this.fill(); plan.focus();
      });
      this.pick.append(this.planner.page);
    }
    document.body.append(this.panel, this.pick, this.card);
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel']) { this.pick.addEventListener(type, ev => ev.stopPropagation()); this.card.addEventListener(type, ev => ev.stopPropagation()); this.panel.addEventListener(type, ev => ev.stopPropagation()); }
    addEventListener('keydown', this.key = ev => {
      if (this.busy) {
        ev.stopPropagation();
        if (ev.code === 'Enter' && ev.repeat) { ev.preventDefault(); return; }
        if (this.planner && !this.planner.page.hidden) { this.planner.key(ev); return; }
        if (ev.code === 'Escape') { ev.preventDefault(); this.close(); }
        else if (ev.code === 'Tab') {
          ev.preventDefault();
          const all = [...(this.card.hidden ? this.pick : this.card).querySelectorAll<HTMLElement>('input,select:not([hidden]),button:not(:disabled)')], i = all.indexOf(document.activeElement as HTMLElement);
          all[(i + (ev.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
        } else if (!this.card.hidden && (ev.code === 'Enter' || ev.code === 'Space')) { ev.preventDefault(); if (!ev.repeat && document.activeElement instanceof HTMLButtonElement && this.card.contains(document.activeElement)) document.activeElement.click();
        } else if (document.activeElement !== this.variant && document.activeElement !== this.area && this.card.hidden && (ev.code === 'ArrowDown' || ev.code === 'ArrowUp')) {
          ev.preventDefault();
          const all = [...this.rows.querySelectorAll<HTMLElement>('button')], i = all.indexOf(document.activeElement as HTMLElement), next = i + (ev.code === 'ArrowDown' ? 1 : -1);
          (next < 0 ? this.search : all[Math.min(all.length - 1, next)])?.focus();
        } else if (ev.code === 'Enter' && document.activeElement instanceof HTMLButtonElement &&
            document.activeElement.id === 'cabConfirm') {
          ev.preventDefault(); document.activeElement.click();
        } else if (ev.code === 'Enter' && document.activeElement === this.search) {
          ev.preventDefault();
          if (this.rows.querySelector('.unavailable')) return;
          const query = this.search.value.trim().toLowerCase();
          const choices = [...this.rows.querySelectorAll<HTMLButtonElement>('button')];
          if (!/^#?\d/.test(query)) choices[0]?.click();
          else {
            // A missing or ambiguous house number must never send the cab to a corner or a street midpoint.
            const matches = choices.filter(b => b.dataset.kind === 'address' ||
              b.dataset.kind === 'street' && b.firstChild?.textContent?.toLowerCase() === query);
            if (matches.length === 1) matches[0].click();
            else matches[0]?.focus();
          }
        }
      } else if (ev.code === 'KeyJ' && !ev.repeat && !ev.metaKey && !ev.ctrlKey && !typing(ev) && act.canOpen()) { ev.preventDefault(); ev.stopPropagation(); this.open(); }
    }, true);
  }
  get busy(): boolean { return !this.pick.hidden || !this.card.hidden; }
  dispose(): void { this.close(); removeEventListener('keydown', this.key, true); this.panel.remove(); this.pick.remove(); this.card.remove(); this.style.remove(); this.transit.remove(); }
  /** Resolve the map's exact point with the quick picker's own overlap and road checks. */
  async mapAddress(p: Civic): Promise<string | (() => void)> {
    if (p.area !== this.act.area && !this.act.areas.some(a => a.id === p.area)) return 'Connected rides are unavailable here.';
    const lookup = this.act.civicSearch(), search = await lookup(p.area);
    if (!search) throw Error('Missing civic index');
    const name = p.label + ', ' + p.community;
    const result = await search(name);
    const civic = result.matches.find(q => q.id === p.id);
    if (!civic && result.incomplete) throw Error('Incomplete road connection');
    if (!civic) return unavailableReason(p);
    const remote = p.area === this.act.area ? undefined : await this.act.browse(p.area);
    return () => {
      this.beginPick();
      this.remote = remote; this.area.value = p.area;
      this.lookup = lookup; this.addresses = search; this.search.value = name;
      this.fill(result); this.variant.focus();
      void this.choose({ kind: 'address', civic, x: civic.x, z: civic.z, name });
    };
  }
  private beginPick() {
    this.restore = document.activeElement instanceof HTMLElement && document.activeElement !== document.body && !this.panel.contains(document.activeElement) ? document.activeElement : null;
    this.act.pause(true); this.pick.hidden = false; this.status.textContent = '';
  }
  open(): void {
    if (this.busy || !this.act.canOpen()) return;
    // During a shift the same key answers the call, or goes on.
    if (this.act.shift?.main()) return;
    this.beginPick();
    this.remote = undefined; this.area.value = this.act.area;
    this.lookup = this.act.civicSearch();
    this.loadAddresses(this.act.area);
    this.search.value = ''; this.fill();
    if (this.act.touch) this.rows.querySelector('button')?.focus(); else this.search.focus();   // a phone keeps its keyboard down
  }
  close(): void {
    if (!this.busy) return;
    this.sequence++; this.act.dismiss();
    this.planner?.hide();
    this.pick.querySelector('section')!.hidden = false;
    this.pick.setAttribute('aria-labelledby', 'cabPickTitle');
    this.pick.hidden = this.card.hidden = true; this.act.pause(false);
    if (this.restore) this.restore.focus(); else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
  /** A card over the road: some text, something in the middle, and buttons at the foot. */
  private show(title: string, text: string, middle: HTMLElement, foot: readonly HTMLButtonElement[]): void {
    if (this.busy || !this.act.canOpen()) return;
    this.restore = null; this.act.pause(true);
    const box = document.createElement('section'), footer = document.createElement('footer'); footer.append(...foot);
    box.append(Object.assign(document.createElement('h2'), { id: 'cabCardTitle', textContent: title }), Object.assign(document.createElement('p'), { textContent: text }), middle, footer);
    this.card.replaceChildren(box); this.card.hidden = false; box.querySelector<HTMLButtonElement>('.two button:not(:disabled),footer button')?.focus();
  }
  /** Two ways to work a shift. Either one starts it. */
  chooseShift(): void {
    const { shift } = this.act, no = shift?.refuse(), two = document.createElement('div'); two.className = 'two';
    if (!shift) return;
    for (const [id, auto, name, text] of [['fareDrive', false, 'Drive the cab', 'Take the calls, find your passengers and choose the way. A good route and a smooth ride earn a tip.'], ['fareWatch', true, 'Watch the cab', 'Sit back. The cab takes the calls and drives every fare by itself. Steer at any time to take over.']] as const) {
      const b = button(id, name, () => { this.close(); shift.start(auto); }); b.disabled = !!no; b.append(Object.assign(document.createElement('span'), { textContent: text })); two.append(b);
    }
    this.show('Cab shift in Port Hawkesbury', no ?? 'People around town need a ride.', two, [button('fareBack', this.act.touch ? 'Close' : 'Close · Esc', () => this.close())]);
  }
  /** The end of a shift. */
  summary(s: Summary): void {
    const list = document.createElement('ul'); list.className = 'sum';
    for (const [a, b] of s.rows) { const li = document.createElement('li'); li.append(Object.assign(document.createElement('span'), { textContent: a }), Object.assign(document.createElement('b'), { textContent: b })); list.append(li); }
    const free = button('fareFree', 'Drive free', () => this.close()); free.className = 'main';
    this.show(s.title, s.text, list, [free, button('fareAgain', 'New shift', () => { this.close(); this.chooseShift(); })]);
  }
  private loadAddresses(area: string): void {
    const seq = this.sequence;
    this.addresses = undefined;
    void this.lookup!(area).then(search => {
      if (seq !== this.sequence) return;
      this.addresses = search;
      if (this.search.value) this.fill();
    });
  }
  private async browse(): Promise<void> {
    const id = this.area.value, seq = ++this.sequence;
    this.act.dismiss();
    this.loadAddresses(id);
    this.remote = undefined;
    this.status.textContent = '';
    if (id === this.act.area) return this.fill();
    this.rows.replaceChildren();
    this.status.textContent = 'Loading streets…';
    try {
      const remote = await this.act.browse(id);
      if (seq !== this.sequence) return;
      this.remote = remote;
      this.status.textContent = '';
      this.fill();
    } catch {
      if (seq === this.sequence) this.status.textContent = 'The map did not load. Choose another area or try again.';
    }
  }
  private fill(resolved?: AddressResults): void {
    if (this.area.value && this.area.value !== this.act.area && !this.remote) return;
    const seq = this.sequence, revision = ++this.revision;
    const items = this.remote?.items ?? this.act.destinations();
    const words = this.search.value.trim().toLowerCase().split(/\s+/).filter(Boolean), here = this.remote?.here ?? this.act.here(), rows: HTMLElement[] = [];
    const query = this.search.value.trim(), numbered = /^#?\d/.test(query);
    const result = resolved ?? this.addresses?.(query);
    const loading = result instanceof Promise;
    if (loading) void result.then(matches => {
      if (seq === this.sequence && revision === this.revision) this.fill(matches);
    });
    const addresses = loading ? [] : result?.matches ?? [];
    const unavailable = loading ? [] : result?.unavailable ?? [];
    for (const p of unavailable) {
      const reason = unavailableReason(p, !loading && result?.incomplete);
      rows.push(Object.assign(document.createElement('li'), {
        className: 'unavailable', textContent: p.label + ', ' + p.community +
          (unavailable.length > 1 || addresses.length ? ' · ' + Math.round(p.east) + ' E, ' + Math.round(p.north) + ' N' : '') + ' · ' + reason,
      }));
    }
    // A numbered road is a street destination in its own right.
    const exactStreet = numbered && items.some(d => d.kind === 'street' && d.name.toLowerCase() === query.toLowerCase());
    const kinds = [['place', 'Places'], ['street', 'Streets'], ['corner', 'Corners']] as const;
    const address = ['address', 'Addresses on this map'] as const;
    for (const [kind, head] of numbered ? [address, ...kinds] : [...kinds, address]) {
      if (unavailable.length && kind !== 'address') continue;
      // Corners are many: they show only for a search.
      if (kind === 'corner' && !words.length) continue;
      const found: Destination[] = kind === 'address' ? addresses.map(civic => ({
        kind, civic, x: civic.x, z: civic.z, name: civic.label + ', ' + civic.community,
      })) : items.filter(d => d.kind === kind && words.every(w => d.name.toLowerCase().includes(w))).slice(0, kind === 'corner' ? 30 : 400);
      if (!found.length) continue;
      rows.push(Object.assign(document.createElement('li'), { className: 'head', textContent: head }));
      for (const d of found) {
        const li = document.createElement('li'), b = button('', '', () => this.choose(d)); b.removeAttribute('id'); b.dataset.kind = kind;
        const duplicate = d.civic && (unavailable.length || found.some(other => other !== d && other.name === d.name));
        const text = duplicate ? d.name + ' · ' + Math.round(d.civic!.east) + ' E, ' + Math.round(d.civic!.north) + ' N' : d.name + (d.detail ?? '');
        b.append(Object.assign(document.createElement('span'), { textContent: text }), Object.assign(document.createElement('small'), { textContent: distanceText(d.civic ? this.act.distance(d.civic) : Math.hypot(d.x - here.x, d.z - here.z)) }));
        li.append(b); rows.push(li);
      }
    }
    if (numbered && !addresses.length && !unavailable.length && !exactStreet) {
      const message = loading ? 'Checking connected roads…' : this.addresses ? 'No matching address on this map.' : this.addresses === null ? 'Addresses unavailable on this map.' : 'Loading addresses…';
      rows.unshift(Object.assign(document.createElement('li'), { textContent: message }));
    } else if (!rows.length) rows.push(Object.assign(document.createElement('li'), { textContent: 'Nothing here has that name.' }));
    this.rows.replaceChildren(...rows); this.rows.scrollTop = 0;
  }
  private async choose(d: Destination, confirmed?: HTMLButtonElement): Promise<void> {
    if (confirmed?.ariaBusy === 'true') return;
    const seq = this.sequence, choice = confirmed ? this.choice : ++this.choice;
    this.status.textContent = 'Finding a route…';
    if (d.civic?.access && !confirmed) {
      this.act.dismiss();
      const stop = await this.act.previewCivic(d.civic).catch(() => 'Road map unavailable. Try again.');
      if (this.sequence !== seq || choice !== this.choice) return;
      if (typeof stop === 'string') { this.status.textContent = stop; return; }
      this.status.textContent = '';
      const note = Object.assign(document.createElement('li'), { textContent: d.name + ' · ' + civicCurb(d.civic.access, stop) });
      const actions = document.createElement('li');
      const ride = button('cabConfirm', 'Ride to this curb', () => {
        if (ride.isConnected && this.sequence === seq && choice === this.choice) void this.choose(d, ride);
      });
      const back = button('cabResults', 'Back to results', () => {
        this.choice++; this.act.dismiss(); this.status.textContent = ''; this.fill(); this.search.focus();
      });
      actions.append(ride, back);
      this.rows.replaceChildren(note, actions); this.rows.scrollTop = 0;
      ride.focus();
      return;
    }
    // Keep keyboard focus while suppressing repeated taps during the request.
    if (confirmed) confirmed.ariaBusy = 'true';
    const answer = await this.act.ride(d, this.area.value || this.act.area);
    if (confirmed) confirmed.ariaBusy = 'false';
    if (this.sequence !== seq || choice !== this.choice) return;
    if (answer.ok) this.close(); else this.status.textContent = `${d.name}: ${answer.text}`;
  }
  update(v: PanelView, visible: boolean, shift: ShiftView | null = null): void {
    if (shift) {
      const key = visible ? JSON.stringify(shift) : '';
      if (key === this.shown) return;
      this.shown = key; this.panel.hidden = !visible;
      if (!visible) return;
      delete this.panel.dataset.order; delete this.panel.dataset.replan;
      this.panel.dataset.shift = '1'; this.panel.dataset.light = shift.light; this.panel.dataset.state = 'shift'; this.head.hidden = false;
      this.headText.textContent = shift.head; this.headTotal.textContent = shift.total; this.title.textContent = shift.title; this.note.textContent = shift.note;
      for (const b of [this.where, this.shiftButton, this.stopButton, this.goButton, this.endButton]) b.hidden = true;
      this.slots.forEach((b, i) => { const q = shift.buttons[i], act = q?.id ?? ''; if (b.dataset.act !== act) this.changed = performance.now(); b.hidden = false; b.style.visibility = q ? '' : 'hidden'; b.dataset.act = act; b.className = q?.main ? 'main' : ''; b.textContent = q ? q.text + (q.main && !this.act.touch ? ' · J' : '') : ''; });
      return;
    }
    if (this.panel.dataset.shift) { this.changed = performance.now(); delete this.panel.dataset.shift; this.head.hidden = true; this.shown = ' '; for (const b of this.slots) b.hidden = true; }
    const key = visible ? [v.order, v.state, v.label, v.doing, v.turn, Math.round(v.left / 10), v.message, v.offset, v.refuse, v.result?.id].join('|') : '';
    if (key === this.shown) return;
    this.shown = key; this.panel.hidden = !visible;
    if (!visible) return;
    const on = v.state === 'driving' || v.state === 'stopping' || v.state === 'blocked', waits = v.state === 'manual' || v.state === 'stopped' || v.state === 'blocked';
    this.panel.dataset.light = v.state === 'arrived' || v.state === 'stopped' ? 'rest' : on ? 'self' : 'player';
    this.panel.dataset.state = v.state;
    this.panel.toggleAttribute('data-order', !!v.order);
    this.head.hidden = !v.order; this.headText.textContent = v.order ?? ''; this.headTotal.textContent = '';
    this.title.textContent = v.state === 'idle' ? 'Self-driving cab' : v.state === 'arrived' ? `Arrived: ${v.label}` : v.label;
    const far = v.result && v.result.distance > 5 ? `${Math.round(v.result.distance)} m straight to pin · ${v.result.street ?? 'Curb'}` : '';
    this.note.textContent = v.message || v.refuse || (v.state === 'idle' ? 'You have the wheel.' : v.state === 'manual' ? 'You have the wheel. The trip waits.'
      : v.state === 'arrived' ? far || 'Ready for the next trip.' : v.state === 'stopped' ? 'Stopped. The trip waits.' : v.state === 'blocked' ? 'The road is blocked. Take over, or wait here.'
      : `${distanceText(v.left)} to go · ${v.doing || v.turn || v.offset || 'On the way'}`);
    this.where.hidden = on || waits && !(this.act.planner && (v.state === 'stopped' || this.act.touch));
    this.panel.toggleAttribute('data-replan', waits && !this.where.hidden);
    this.shiftButton.hidden = on || waits || !this.act.shift; this.stopButton.hidden = v.state !== 'driving'; this.goButton.hidden = !waits; this.endButton.hidden = !waits;
  }
}
