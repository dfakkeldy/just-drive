// This UI lives only on the private concert page. Walk and look stay with the ferry.
import { SONG } from './train-score';
import { saveButton } from './save-song';

export function trainControls() {
  const ui = document.createElement('div');
  ui.id = 'trainConcert'; ui.className = 'ferryShow';
  ui.innerHTML = `<style>
    body.atConcert > :not(#c,#ferryControls,#pauseScreen,#gameError,.ferryShow) {visibility:hidden!important;pointer-events:none!important}
    body.atConcert :is(#pauseSettings,#pauseKeys,#pauseSun,#pauseReplay,#pauseState,#pauseRadio,#pauseHome,#pauseSwitch) {display:none!important}
    body:not(.atConcert) #trainConcert {z-index:5}
    body:has(#pauseScreen:not([hidden])) #trainConcert,
    body:not(.atConcert):has(#settings.open,#miniMap.enlarged) #trainConcert {visibility:hidden}
    body.atConcert:has(#trainConcert .arrival:not([hidden])) #ferryControls p {display:none}
    #trainConcert {
      --ink:#091929; --cream:#fff8df; --gold:#ffba39;
      --top:max(16px,var(--safe-top,env(safe-area-inset-top,0px)));
      --bt:max(24px,env(safe-area-inset-bottom));
      position:fixed; inset:0; z-index:8; pointer-events:none; font:650 15px/1.2 system-ui,sans-serif;
      color:var(--cream); text-align:center; user-select:none; -webkit-user-select:none;
    }
    #trainConcert [hidden] {display:none!important}
    #trainConcert button {
      color:var(--cream); min-height:46px; min-width:46px; font:inherit; cursor:pointer; pointer-events:auto;
      border-radius:8px; border:1.5px solid #ffebba; padding:8px 14px; background:#10283ef5;
      box-shadow:0 2px 0 var(--ink); display:inline-flex; align-items:center; justify-content:center; gap:9px;
    }
    #trainConcert button:hover {background:#28506a}
    #trainConcert button:focus-visible {outline:3px solid var(--gold); outline-offset:4px}
    #trainConcert .exit {position:absolute;left:max(18px,env(safe-area-inset-left));top:var(--top)}
    #trainConcert .right {position:absolute;right:max(18px,env(safe-area-inset-right));top:var(--top);display:flex;gap:9px}
    #trainConcert .right button {padding:8px}
    #trainConcert .saveSong::before {content:attr(data-icon)}
    @media(max-width:380px){#trainConcert .exit span{display:none}}
    #trainConcert svg {width:20px;height:20px;fill:var(--gold)}
    #trainConcert .invite {position:absolute;top:calc(var(--top) + 68px);left:50%;transform:translateX(-50%);white-space:nowrap}
    #trainConcert .ticket {
      position:absolute; bottom:var(--bt); left:50%; transform:translateX(-50%); padding:12px 14px 12px 20px;
      display:flex; align-items:center; gap:20px; background:#10253a; border:2px solid #ffebba; border-radius:10px;
      box-shadow:0 0 0 3px var(--ink),0 5px 0 3px #09192980; text-align:left; white-space:nowrap;
    }
    #trainConcert .ticket span {display:block;color:#74d9c6;letter-spacing:.14em;font-size:11px;font-weight:800;text-transform:uppercase;margin:0 0 3px}
    #trainConcert strong {font-size:19px;letter-spacing:-.02em}
    #trainConcert .action {background:var(--gold);border-color:var(--gold);color:var(--ink);font-weight:800}
    #trainConcert .action:hover {background:#ffdc71}
    #trainConcert .action svg {fill:var(--ink);width:15px}
    #trainConcert .status {position:absolute;bottom:calc(var(--bt) + 96px);left:50%;transform:translateX(-50%);padding:10px 15px;background:var(--ink);border-radius:6px;width:max-content;max-width:80vw}
    #trainConcert .steam {position:absolute;inset:0;overflow:hidden}
    #trainConcert .steam svg {position:absolute;top:0;height:100%;width:100%;left:0}
    #trainConcert .steam svg + svg {transform:rotate(180deg)}
    #trainConcert .arrival {
      position:absolute;bottom:var(--bt);right:max(18px,env(safe-area-inset-right));background:var(--ink);
      padding:10px 15px;border-radius:7px;line-height:1.5;max-width:calc(100vw - 202px);
    }
    #trainConcert .arrival b {display:block;color:var(--gold);letter-spacing:.025em}
    @media(max-width:650px) {
      #trainConcert .ticket {flex-direction:column;text-align:center;gap:11px;padding:14px;max-width:calc(100vw - 60px);white-space:normal}
      #trainConcert .ticket strong {font-size:clamp(15px,4.6vw,18px)}
      #trainConcert .ticket {width:315px}
      #trainConcert .ticket button {width:100%}
      #trainConcert .status {bottom:calc(var(--bt) + 157px)}
      #trainConcert .arrival {font-size:13px}
    }
    @media(max-height:480px) {
      #trainConcert {--bt:max(12px,env(safe-area-inset-bottom))}
      #trainConcert .ticket {padding:6px 9px 6px 12px;gap:12px;flex-direction:row;text-align:left;width:max-content}
      #trainConcert .ticket strong {font-size:15px}
      #trainConcert .ticket button {width:auto;white-space:nowrap}
      #trainConcert .status {bottom:calc(var(--bt) + 74px)}
    }
  </style>
  <div class="steam" hidden aria-hidden="true">
    <svg viewBox="0 0 600 600" preserveAspectRatio="none">
      <path fill="#abcecb" d="M0 0H417Q485 56 416 130C576 153 542 293 467 300C571 403 458 494 427 475Q490 549 412 600H0Z"/>
      <path fill="#fff6dc" d="M0 0H374Q450 64 371 146C530 158 477 294 423 311C500 400 417 468 366 469Q440 520 359 600H0Z"/>
      <path fill="#e3e8d7" d="M0 0H211Q297 66 234 107C411 197 318 310 263 323Q368 479 187 499Q250 560 213 600H0Z"/>
    </svg>
  </div>
  <button class="invite" hidden>Granville Green</button>
  <button class="exit" hidden aria-label="Leave concert"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M9 1 0 10l9 9 2-2-6-6h15V9H5l6-6z"/></svg><span>Back to car</span></button>
  <div class="right" hidden>
    <button class="mute" aria-label="Mute concert" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 8h5l6-5v18l-6-5H2z"/><path class="waves" d="M16 7q5 5 0 10m3-13q8 8 0 16" fill="none" stroke="currentColor" stroke-width="2"/>
    </svg></button>
    <button class="pause" aria-label="Pause concert"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 2h5v16H3zM12 2h5v16h-5z"/></svg></button>
  </div>
  <div class="ticket" hidden><div><span>Granville Green · 2:24</span><strong>The Train Came Over on a Boat</strong></div>
    <button class="action"><svg viewBox="0 0 16 20" aria-hidden="true"><path d="M1 1L15 10 1 19z"/></svg><b>Play song</b></button>
  </div>
  <div class="status" role="status" hidden></div>
  <div class="arrival" role="status" hidden><b>Mulgrave</b>Stay to explore, or use Return for the Green.</div>`;
  const button = (name: string) => ui.querySelector<HTMLButtonElement>('.' + name)!;
  const invite = button('invite'), leave = button('exit'), action = button('action');
  const mute = button('mute'), pause = button('pause'), right = ui.querySelector<HTMLElement>('.right')!;
  const save = saveButton(true);
  save.button.setAttribute('style', 'font-size:21px');
  right.prepend(save.button);
  const ticket = ui.querySelector<HTMLElement>('.ticket')!, steam = ui.querySelector<HTMLElement>('.steam')!;
  const arrival = ui.querySelector<HTMLElement>('.arrival')!, status = ui.querySelector<HTMLElement>('.status')!;
  steam.append(steam.firstElementChild!.cloneNode(true));
  document.body.append(ui);
  function message(text: string) {
    status.hidden = !text; status.textContent = text;
  }
  function muted(muted: boolean) {
    mute.setAttribute('aria-pressed', String(muted));
    mute.setAttribute('aria-label', muted ? 'Unmute concert' : 'Mute concert');
    mute.querySelector('.waves')!.setAttribute('d', muted ? 'M16 8l7 8m-7 0 7-8' : 'M16 7q5 5 0 10m3-13q8 8 0 16');
  }
  return { invite, leave, action, pause, mute, muted, message,
    show(view: 'car' | 'loading' | 'green' | 'intro' | 'deck' | 'arrival', returned: boolean) {
      const driving = view === 'car', onDeck = view === 'deck' || view === 'arrival';
      document.body.classList.toggle('atConcert', !driving);
      invite.hidden = !driving;
      leave.hidden = driving || onDeck;
      leave.querySelector('span')!.textContent = view === 'intro' ? 'Back to lawn' : 'Back to car';
      save.set(SONG, true);
      ticket.hidden = view !== 'green'; right.hidden = !onDeck && view !== 'intro';
      action.querySelector('b')!.textContent = returned ? 'Play again' : 'Play song';
      arrival.hidden = view !== 'arrival';
      message(view === 'loading' ? 'Setting the stage…' : '');
      if (view === 'green') action.focus({ preventScroll: true });
    },
    steam(opacity: number) {
      steam.hidden = opacity <= 0;
      if (!steam.hidden) {
        const turn = (1 - opacity) * 100;
        steam.style.opacity = String(Math.min(1, opacity * 2));
        steam.children[0].setAttribute('style', `transform:translateX(-${turn}%)`);
        steam.children[1].setAttribute('style', `transform:translateX(${turn}%) rotate(180deg)`);
      }
    },
  };
}
