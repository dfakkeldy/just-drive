import type { TripAnswer, TripResult, TripState } from './driver';
import { distanceText } from './screen';

export interface Destination { readonly kind: 'place' | 'street' | 'corner'; readonly name: string; readonly x: number; readonly z: number; readonly reach?: number }
export interface CabActions {
  readonly touch: boolean;
  canOpen(): boolean; pause(paused: boolean): void;
  destinations(): readonly Destination[]; here(): { x: number; z: number };
  ride(d: Destination): TripAnswer; stop(): void; resume(): TripAnswer; cancel(): void; openMap?(): void;
}
export interface PanelView { readonly state: TripState; readonly label: string; readonly doing: string; readonly left: number; readonly message: string; readonly result: TripResult | null; readonly refuse: string | null; readonly turn: string }

const CSS = `
#cabPanel{position:fixed;z-index:5;left:10px;bottom:calc(44px + env(safe-area-inset-bottom,0px));box-sizing:border-box;width:min(330px,calc(100vw - 20px));display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--panel,#101b22e0);color:var(--ink,#eef2f6);border-left:3px solid #ffb14d;font:13px/1.35 var(--text,system-ui)}
#cabPanel[data-light=self]{border-left-color:#39e6c8}#cabPanel[data-light=rest]{border-left-color:#f4f1e4}
#cabPanel[hidden],#cabPick[hidden],#cabPanel button[hidden]{display:none}
#cabPanel div{flex:1;min-width:0}#cabPanel strong,#cabPanel span{display:block;overflow:hidden;text-overflow:ellipsis}#cabPanel strong{white-space:nowrap;font-size:15px}#cabPanel span{color:var(--ink-dim,#b9c4cc);max-height:2.7em}
#cabPanel button,#cabPick button{min-height:44px;min-width:52px;padding:6px 12px;border:1px solid #6b7780;border-radius:8px;background:#1c2c33;color:inherit;font:700 13px var(--text,system-ui);cursor:pointer;pointer-events:auto}
#cabPanel button.main{background:#1d5a52;border-color:#39e6c8}
#cabPanel button:focus-visible,#cabPick :focus-visible{outline:3px solid #fff;outline-offset:2px}
body.indoorOn #cabPanel,body.replaying #cabPanel,body.bullPaintOn #cabPanel,body:has(#settings.open) #cabPanel,body:has(#pauseScreen:not([hidden])) #cabPanel,body:has(#bigMap:not([hidden])) #cabPanel,body:has(#placesPanel:not([hidden])) #cabPanel{display:none}
body.tcOn #cabPanel{left:50%;transform:translateX(-50%);bottom:calc(182px + var(--safe-bottom,env(safe-area-inset-bottom,0px)));width:min(372px,calc(100vw - 18px));padding:6px 8px;gap:6px;font-size:12px}
body.tcOn #cabPanel strong{font-size:14px}body.tcOn #cabPanel button{padding:4px 9px;min-width:48px}
@media(orientation:landscape){body.tcOn #cabPanel{bottom:calc(8px + var(--safe-bottom,env(safe-area-inset-bottom,0px)));width:min(340px,calc(100vw - 390px))}body.tcOn #cabPanel span{max-height:1.35em;white-space:nowrap}}
#cabPick{position:fixed;inset:0;z-index:24;display:grid;grid-template-rows:minmax(0,1fr);place-items:center;background:#05101499;padding:12px;box-sizing:border-box}
#cabPick section{display:flex;flex-direction:column;gap:10px;box-sizing:border-box;width:min(520px,100%);max-height:min(680px,100%);padding:18px;background:#0e1d23;color:#eef2f6;border-radius:12px;border:1px solid #2f6a63;font:14px/1.4 system-ui}
#cabPick h2{margin:0;font:600 24px/1.15 "Iowan Old Style",Palatino,Georgia,serif}#cabPick p{margin:0;color:#b9ccc8}#cabPick p[role=status]:not(:empty){color:#ffcf8a;font-weight:600}
#cabPick input{min-height:44px;padding:0 12px;border-radius:8px;border:1px solid #6b7780;background:#071417;color:inherit;font:16px system-ui}
#cabPick ul{list-style:none;margin:0;padding:0 2px;overflow:auto;flex:1;min-height:80px;overscroll-behavior:contain}#cabPick li.head{padding:10px 2px 4px;font:700 11px system-ui;letter-spacing:.12em;text-transform:uppercase;color:#39e6c8}
#cabPick li button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin:0 0 6px;text-align:left;font-weight:600}#cabPick li small{color:#b9ccc8;font-weight:500;white-space:nowrap}
#cabPick footer{display:flex;gap:8px}#cabPick footer button{flex:1}
@media(max-height:430px){#cabPick section{padding:10px 14px;gap:6px}#cabPick h2{font-size:18px}#cabPick p:not([role=status]){display:none}}
`;
const typing = (ev: Event) => ev.target instanceof HTMLElement && !!ev.target.closest('input,select,textarea,[contenteditable]');
const button = (id: string, text: string, press: () => void) => { const b = Object.assign(document.createElement('button'), { id, type: 'button', textContent: text }); b.addEventListener('click', press); return b; };

/** The trip panel, and the list that asks "Where to?". */
export class CabUI {
  private readonly panel = document.createElement('aside');
  private readonly title = document.createElement('strong');
  private readonly note = document.createElement('span');
  private readonly where: HTMLButtonElement; private readonly stopButton: HTMLButtonElement; private readonly goButton: HTMLButtonElement; private readonly endButton: HTMLButtonElement;
  private readonly pick = document.createElement('div');
  private readonly search = document.createElement('input');
  private readonly rows = document.createElement('ul');
  private readonly status = Object.assign(document.createElement('p'), { role: 'status' });
  private restore: HTMLElement | null = null;
  private shown = '';
  private readonly style = Object.assign(document.createElement('style'), { textContent: CSS });
  private readonly key: (ev: KeyboardEvent) => void;
  constructor(private readonly act: CabActions) {
    document.head.appendChild(this.style);
    this.panel.id = 'cabPanel'; this.panel.hidden = true; this.panel.setAttribute('aria-label', 'Self-driving cab');
    const text = document.createElement('div'); text.setAttribute('role', 'status'); text.append(this.title, this.note);
    const press = (f: () => void) => () => { f(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); };   // Space stays the brake
    this.where = button('cabWhere', act.touch ? 'WHERE TO' : 'Where to? · J', () => this.open()); this.where.className = 'main';
    this.stopButton = button('cabStop', 'Stop', press(() => act.stop()));
    this.goButton = button('cabResume', 'Resume', press(() => act.resume())); this.goButton.className = 'main';
    this.endButton = button('cabEnd', 'End trip', press(() => act.cancel()));
    this.panel.append(text, this.where, this.stopButton, this.goButton, this.endButton);
    this.pick.id = 'cabPick'; this.pick.hidden = true; this.pick.setAttribute('role', 'dialog'); this.pick.setAttribute('aria-modal', 'true'); this.pick.setAttribute('aria-labelledby', 'cabPickTitle');
    const card = document.createElement('section'), foot = document.createElement('footer');
    this.search.type = 'search'; this.search.placeholder = 'Find a place, a street or a corner'; this.search.setAttribute('aria-label', 'Find a place, a street or a corner'); this.search.autocomplete = 'off';
    this.search.addEventListener('input', () => this.fill());
    if (act.openMap) foot.append(button('cabMap', 'Choose on the map', () => { this.close(); act.openMap!(); }));
    foot.append(button('cabClose', act.touch ? 'Close' : 'Close · Esc', () => this.close()));
    card.append(Object.assign(document.createElement('h2'), { id: 'cabPickTitle', textContent: 'Where to?' }),
      Object.assign(document.createElement('p'), { textContent: 'The cab drives there on the streets and stops at the curb. Steer or brake to take over.' }), this.search, this.status, this.rows, foot);
    this.pick.append(card); document.body.append(this.panel, this.pick);
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel']) { this.pick.addEventListener(type, ev => ev.stopPropagation()); this.panel.addEventListener(type, ev => ev.stopPropagation()); }
    addEventListener('keydown', this.key = ev => {
      if (this.busy) {
        ev.stopPropagation();
        if (ev.code === 'Escape') { ev.preventDefault(); this.close(); }
        else if (ev.code === 'Tab') {
          ev.preventDefault();
          const all = [...this.pick.querySelectorAll<HTMLElement>('input,button')], i = all.indexOf(document.activeElement as HTMLElement);
          all[(i + (ev.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
        } else if (ev.code === 'ArrowDown' || ev.code === 'ArrowUp') {
          ev.preventDefault();
          const all = [...this.rows.querySelectorAll<HTMLElement>('button')], i = all.indexOf(document.activeElement as HTMLElement), next = i + (ev.code === 'ArrowDown' ? 1 : -1);
          (next < 0 ? this.search : all[Math.min(all.length - 1, next)])?.focus();
        } else if (ev.code === 'Enter' && document.activeElement === this.search) { ev.preventDefault(); this.rows.querySelector<HTMLButtonElement>('button')?.click(); }
      } else if (ev.code === 'KeyJ' && !ev.repeat && !ev.metaKey && !ev.ctrlKey && !typing(ev) && act.canOpen()) { ev.preventDefault(); ev.stopPropagation(); this.open(); }
    }, true);
  }
  get busy(): boolean { return !this.pick.hidden; }
  dispose(): void { this.close(); removeEventListener('keydown', this.key, true); this.panel.remove(); this.pick.remove(); this.style.remove(); }
  open(): void {
    if (this.busy || !this.act.canOpen()) return;
    this.restore = document.activeElement instanceof HTMLElement && document.activeElement !== document.body && !this.panel.contains(document.activeElement) ? document.activeElement : null;
    this.act.pause(true); this.pick.hidden = false; this.status.textContent = ''; this.search.value = ''; this.fill();
    if (this.act.touch) this.rows.querySelector('button')?.focus(); else this.search.focus();   // a phone keeps its keyboard down
  }
  close(): void {
    if (!this.busy) return;
    this.pick.hidden = true; this.act.pause(false);
    if (this.restore) this.restore.focus(); else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
  private fill(): void {
    const words = this.search.value.trim().toLowerCase().split(/\s+/).filter(Boolean), here = this.act.here(), rows: HTMLElement[] = [];
    for (const [kind, head] of [['place', 'Places'], ['street', 'Streets'], ['corner', 'Corners']] as const) {
      // Corners are many: they show only for a search.
      if (kind === 'corner' && !words.length) continue;
      const found = this.act.destinations().filter(d => d.kind === kind && words.every(w => d.name.toLowerCase().includes(w))).slice(0, kind === 'corner' ? 30 : 400);
      if (!found.length) continue;
      rows.push(Object.assign(document.createElement('li'), { className: 'head', textContent: head }));
      for (const d of found) {
        const li = document.createElement('li'), b = button('', '', () => this.choose(d)); b.removeAttribute('id'); b.dataset.kind = kind;
        b.append(Object.assign(document.createElement('span'), { textContent: d.name }), Object.assign(document.createElement('small'), { textContent: distanceText(Math.hypot(d.x - here.x, d.z - here.z)) }));
        li.append(b); rows.push(li);
      }
    }
    if (!rows.length) rows.push(Object.assign(document.createElement('li'), { textContent: 'Nothing here has that name.' }));
    this.rows.replaceChildren(...rows); this.rows.scrollTop = 0;
  }
  private choose(d: Destination): void {
    const answer = this.act.ride(d);
    if (answer.ok) this.close(); else this.status.textContent = `${d.name}: ${answer.text}`;
  }
  update(v: PanelView, visible: boolean): void {
    const key = visible ? [v.state, v.label, v.doing, v.turn, Math.round(v.left / 10), v.message, v.refuse, v.result?.id].join('|') : '';
    if (key === this.shown) return;
    this.shown = key; this.panel.hidden = !visible;
    if (!visible) return;
    const on = v.state === 'driving' || v.state === 'stopping' || v.state === 'blocked', waits = v.state === 'manual' || v.state === 'stopped' || v.state === 'blocked';
    this.panel.dataset.light = v.state === 'arrived' || v.state === 'stopped' ? 'rest' : on ? 'self' : 'player';
    this.panel.dataset.state = v.state;
    this.title.textContent = v.state === 'idle' ? 'Self-driving cab' : v.state === 'arrived' ? `Arrived: ${v.label}` : v.label;
    const far = v.result && v.result.distance > 35 ? ` This is the nearest curb, ${distanceText(v.result.distance)} away.` : '';
    this.note.textContent = v.message || v.refuse || (v.state === 'idle' ? 'You have the wheel.' : v.state === 'manual' ? 'You have the wheel. The trip waits.'
      : v.state === 'arrived' ? `Ready for the next trip.${far}` : v.state === 'stopped' ? 'Stopped. The trip waits.' : v.state === 'blocked' ? 'The road is blocked. Take over, or wait here.'
      : `${distanceText(v.left)} to go · ${v.doing || v.turn || 'On the way'}`);
    this.where.hidden = on || waits; this.stopButton.hidden = v.state !== 'driving'; this.goButton.hidden = !waits; this.endButton.hidden = !waits;
  }
}
