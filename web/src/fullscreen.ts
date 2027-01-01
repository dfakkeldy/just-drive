/**
 * The full-screen switch: one on the title card, one in Pause, and a chip in the desktop button row.
 * The whole page goes full screen, so every control, panel and dialog stays with the picture. The browser owns the
 * state: Escape, F11 or a system gesture can end it, so the labels only ever follow `fullscreenchange`.
 * A browser without the Fullscreen API (an iPhone, a frame that forbids it) gets no button at all.
 */
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'
  + '<path class="fsIn" d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/><path class="fsOut" d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4"/></svg>';

const CSS = `
.fsButton .fsOut,.fsButton.fsOn .fsIn{display:none}.fsButton.fsOn .fsOut{display:inline}
/* The icon never takes the click: main.ts hands the focus back only from a click on an HTML element. */
.fsButton svg{flex:none;pointer-events:none}
.fsNote:empty{display:none!important}
#titleFullscreen{float:right;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;min-height:44px;margin:0 0 8px 12px;padding:4px 12px;border:1px solid #6b7780;border-radius:6px;background:transparent;color:var(--ink,#eef2f6);font:700 13px/1.2 system-ui,sans-serif;cursor:pointer}
#titleFullscreen:focus-visible{outline:3px solid #fff;outline-offset:2px}
#titleFullscreenNote{clear:right;margin:0 0 8px;color:var(--ink-dim,#b9c3cc)}
#pauseFullscreenNote{margin:8px 0;color:var(--ink-dim)}
@media(max-width:759px){#titleFullscreen{width:84px;padding:4px 8px;font-size:12px}#titleFullscreen svg{display:none}}
#pauseScreen .pausePair{display:flex;gap:8px}#pauseScreen .pausePair button{flex:1 1 0;min-width:0;padding:4px 8px}
#pauseFullscreen svg{vertical-align:-3px;margin-right:8px}
/* The chip stands left of whichever of MAP, PAUSE and PLACES show, clear of the longest centred road notice (#roadCondition).
   It drops its words, then goes, as the window gets narrow. Touch screens and close-up views use Pause. */
body:has(#bigMapButton:not([hidden])){--fs-map:78px}
body:has(#placesButton:not([hidden])){--fs-places:94px}
:is(#fullscreenButton,#fullscreenNote){position:fixed;right:calc(150px + var(--fs-map,0px) + var(--fs-places,0px) + env(safe-area-inset-right,0px));z-index:6;box-sizing:border-box;border:1px solid var(--line);border-radius:6px;background:var(--panel-solid);color:var(--ink)}
#fullscreenButton{display:flex;align-items:center;justify-content:center;gap:8px;top:calc(10px + var(--safe-top,env(safe-area-inset-top,0px)));min-width:44px;height:44px;padding:0 12px;font:700 12px var(--mono);text-transform:uppercase;white-space:nowrap;cursor:pointer}
#fullscreenButton:focus-visible{outline:3px solid #fff;outline-offset:2px}
#fullscreenNote{top:calc(62px + var(--safe-top,env(safe-area-inset-top,0px)));max-width:280px;margin:0;padding:8px 12px;font:13px/1.4 var(--text);pointer-events:none}
body:is(.tcOn,.droneSticks,.indoorOn,.bullPaintOn,.driveInView,.aerialMap,:not(.gameStarted)) :is(#fullscreenButton,#fullscreenNote){display:none}
@media(max-width:1199px){#fullscreenButton span{display:none}}
@media(max-width:1399px){body:has(#placesButton:not([hidden])) #fullscreenButton span{display:none}}
@media(max-width:999px){#fullscreenButton,#fullscreenNote{display:none}}
@media(max-width:1129px){body:has(#placesButton:not([hidden])) :is(#fullscreenButton,#fullscreenNote){display:none}}
`;

interface Control { button: HTMLButtonElement; note: HTMLElement }
const controls: Control[] = [];
const isOn = (): boolean => document.fullscreenElement !== null;

export const fullscreenSupported = (): boolean => document.fullscreenEnabled === true
  && typeof document.documentElement.requestFullscreen === 'function' && typeof document.exitFullscreen === 'function';

function sync(): void {
  const on = isOn(), label = on ? 'Exit full screen' : 'Full screen';
  for (const { button } of controls) {
    button.classList.toggle('fsOn', on);
    button.querySelector('span')!.textContent = label;
    button.setAttribute('aria-label', label); button.title = label;
  }
  // The browser takes the first Escape to leave full screen, so Pause names the other key meanwhile.
  const resume = document.getElementById('resumeGame');
  if (resume) resume.textContent = on ? 'Resume · P' : 'Resume · Esc';
}

/** Runs straight from the click: the browser only allows full screen during the player's own tap, click or key press. */
async function toggle(note: HTMLElement): Promise<void> {
  const leaving = isOn();
  for (const control of controls) control.note.textContent = '';
  try {
    if (leaving) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    // Refused, or the state changed under the request (Escape while it ran): say so only when nothing happened.
    if (isOn() === leaving) {
      note.textContent = leaving ? 'The browser did not leave full screen. Press Esc.' : 'The browser did not allow full screen. Try a click, a tap or a key, or play on.';
      const text = note.textContent;
      setTimeout(() => { if (note.textContent === text) note.textContent = ''; }, 6000);
    }
  }
  sync();
}

function control(id: string): Control {
  const button = Object.assign(document.createElement('button'), { id, type: 'button', className: 'fsButton', innerHTML: `${ICON}<span></span>` });
  const note = Object.assign(document.createElement('div'), { id: `${id}Note`, className: 'fsNote' });
  note.setAttribute('role', 'status');
  button.addEventListener('click', () => { void toggle(note); });
  const made = { button, note };
  controls.push(made);
  return made;
}

/** `hud` is false for a tour and for a bare picture, which keep the screen clear. */
export function mountFullscreen(hud: boolean): void {
  if (!fullscreenSupported()) return;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
  const card = document.getElementById('titleCard'), replay = document.getElementById('pauseReplay');
  if (card) { const { button, note } = control('titleFullscreen'); card.prepend(button, note); }
  if (replay) {
    // Side by side with the replay, so Pause is no taller and the areas still fit on a phone without scrolling.
    const { button, note } = control('pauseFullscreen'), pair = Object.assign(document.createElement('div'), { className: 'pausePair' });
    replay.before(pair, note); pair.append(replay, button);
  }
  if (hud) {
    const { button, note } = control('fullscreenButton');
    for (const event of ['pointerdown', 'pointerup', 'pointermove']) button.addEventListener(event, ev => ev.stopPropagation());
    // The driving keys follow: a chip that kept the focus after Enter would take the next Space, the brake.
    button.addEventListener('click', () => button.blur());
    document.body.append(button, note);
  }
  document.addEventListener('fullscreenchange', sync);
  sync();
}
