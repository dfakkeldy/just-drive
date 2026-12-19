/**
 * Light on-screen feedback and contextual treat/drop prompt for cattle rustling, matching drift-feedback.ts,
 * mail-cannon-feedback.ts and stunt-feedback.ts.
 *
 * Two small DOM elements (created only when `hud` is true):
 * - `#cattleMeter`: brief status/score pill stacked below `#driftMeter`, `#mailCannon` and `#stuntMeter`.
 * - `#cattlePrompt`: contextual one-tap / one-key (`X`) button shown ONLY near cattle or while carrying/leading one.
 *   Never a permanent phone button. Zero extra 3D meshes or draw calls.
 */
import { setHud } from './hud-text';
import type { ScoreEvent, ScoreStream } from './score-events';
import { scores } from './score-rules';
import {
  CATTLE_KIND, cattlePoints, cattleReadout,
  type CattleNotice, type CattleOffer, type CattleSlot,
} from './cattle-rules';

const HOLD_SCORE = 3.2;
const HOLD_NOTICE = 3.0;

const CSS = `
#cattleMeter{position:fixed;z-index:3;left:50%;top:26vh;transform:translateX(-50%);
 display:flex;align-items:center;gap:7px;max-width:calc(100vw - 24px);box-sizing:border-box;
 padding:4px 9px;border-radius:6px;background:var(--panel,rgba(8,14,20,.78));
 border-bottom:2px solid #d4a14a;font:700 12px/1.3 var(--mono,ui-monospace,Menlo,Consolas,monospace);
 letter-spacing:.05em;color:var(--ink,#eef2f6);pointer-events:none;white-space:nowrap;
 overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
#cattleMeter[hidden]{display:none}
#cattleMeter.score{border-bottom-color:#4fb87a}
#cattleMeter.warn{border-bottom-color:#d0632e}
#cattleMeter .cattleBadge{color:#f5d07a;flex:none}
#cattleMeter.score .cattleBadge{color:#8be0a8}
#cattleMeter.warn .cattleBadge{color:#f5b482}
#cattleMeter .cattleText{min-width:0;overflow:hidden;text-overflow:ellipsis}
body.tcOn #cattleMeter{font-size:11px;gap:5px;padding:4px 7px;left:auto;right:8px;transform:none;max-width:calc(100vw - 112px)}
body.indoorOn #cattleMeter,body.bullPaintOn #cattleMeter,body:not(.gameStarted) #cattleMeter{display:none}
body:has(#settings.open) #cattleMeter,body:has(#pauseScreen:not([hidden])) #cattleMeter,
body:has(#bigMap:not([hidden])) #cattleMeter,body:has(#placesPanel:not([hidden])) #cattleMeter{display:none}

#cattlePrompt{position:fixed;left:50%;bottom:44px;transform:translateX(-50%);z-index:6;
 display:flex;align-items:center;gap:6px;max-width:calc(100vw - 24px)}
#cattlePrompt[hidden]{display:none!important}
#cattlePrompt button{font:700 12px/1.2 var(--mono,ui-monospace,Menlo,Consolas,monospace);letter-spacing:.04em;
 color:#fff3d6;background:rgba(24,36,28,.94);border:1px solid #d4a14a;border-radius:9px;
 min-height:44px;padding:8px 13px;cursor:pointer;touch-action:manipulation;pointer-events:auto;
 max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cattlePrompt button:disabled{color:#ffd9bd;border-color:#c87f52;opacity:1;cursor:default}
#cattlePrompt button:focus-visible{outline:3px solid #fff;outline-offset:2px}
body:not(.tcOn):has(#fleetPrompt:not([hidden])) #cattlePrompt{bottom:86px}
body:not(.tcOn):has(#bullPaintPrompt:not([hidden])) #cattlePrompt,
body:not(.tcOn):has(#mountainRideHint:not([hidden])) #cattlePrompt{bottom:184px}
body:has(#settings.open) #cattlePrompt,body:has(#pauseScreen:not([hidden])) #cattlePrompt,
body:has(#bigMap:not([hidden])) #cattlePrompt,body:has(#placesPanel:not([hidden])) #cattlePrompt,
body.indoorOn #cattlePrompt,body.bullPaintOn #cattlePrompt,body.replaying #cattlePrompt,
body:not(.gameStarted) #cattlePrompt{display:none!important}

body.tcOn #cattlePrompt{position:static;transform:none;width:fit-content;max-width:100%;align-self:flex-start;pointer-events:auto;margin:0}
body.tcOn #cattlePrompt button{min-height:44px;font-size:11px;padding:7px 11px}
body.tcOn #phoneHint:has(#cattlePrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
body.tcOn #phoneHint:has(#cattlePrompt:not([hidden])) #placeArrival{display:none}
body.tcOn.compactPhone #phoneHud #phoneHint:has(#cattlePrompt:not([hidden])){overflow:visible;width:min(360px,calc(100% - 64px))}
@media(orientation:landscape){
 body.tcOn #phoneHint:has(#cattlePrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
 body.tcOn.compactPhone #phoneHud #phoneHint:has(#cattlePrompt:not([hidden])){margin-left:var(--phone-lane-left,84px);width:min(520px,calc(100% - var(--phone-lane-left,84px) - var(--phone-lane-right,84px)))}
 body.tcOn.compactPhone:has(#cattlePrompt:not([hidden])) #phoneHud{grid-template-rows:56px auto minmax(0,1fr) 72px var(--mail-pedal-height)}
}
@media(orientation:landscape) and (max-height:319px){
 body.tcOn.compactPhone:has(#cattlePrompt:not([hidden])) #phoneHud{grid-template-rows:56px auto minmax(0,1fr) 64px 60px}
}
`;

export interface CattleLast {
  readonly event: ScoreEvent;
  readonly points: number;
  readonly text: string;
}

export class CattleFeedback {
  moves = 0;
  total = 0;
  last: CattleLast | null = null;
  readonly meter: HTMLElement | null = null;
  readonly prompt: HTMLElement | null = null;
  readonly button: HTMLButtonElement | null = null;
  private readonly badge: HTMLElement | null = null;
  private readonly text: HTMLElement | null = null;
  private hold = 0;
  private holdBadge = '';
  private holdText = '';
  private holdTone: '' | 'score' | 'warn' = '';
  private shown = false;
  private promptShown = false;
  private activeTone: '' | 'score' | 'warn' = '';
  private topStyle = '';
  private promptBottomStyle = '';
  private run: number;
  private readonly stop: () => void;

  constructor(
    private readonly stream: ScoreStream,
    hud: boolean,
    onAction?: () => void,
    private readonly award?: (e: ScoreEvent) => number,
  ) {
    this.run = stream.runs;
    if (hud && typeof document !== 'undefined') {
      document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
      this.meter = Object.assign(document.createElement('div'), { id: 'cattleMeter', hidden: true });
      this.meter.setAttribute('role', 'status');
      this.meter.setAttribute('aria-label', 'Cattle');
      this.badge = Object.assign(document.createElement('span'), { className: 'cattleBadge' });
      this.text = Object.assign(document.createElement('span'), { className: 'cattleText' });
      this.meter.append(this.badge, this.text);
      document.body.appendChild(this.meter);

      this.prompt = Object.assign(document.createElement('div'), { id: 'cattlePrompt', hidden: true });
      this.button = Object.assign(document.createElement('button'), { id: 'cattleAction', type: 'button' });
      this.button.addEventListener('click', () => {
        onAction?.();
        this.button?.blur();
      });
      for (const name of ['pointerdown', 'pointerup', 'pointermove', 'dblclick']) {
        this.prompt.addEventListener(name, e => {
          e.stopPropagation();
          if (name === 'dblclick') e.preventDefault();
        });
      }
      this.prompt.appendChild(this.button);
      (document.getElementById('phoneHint') ?? document.body).appendChild(this.prompt);
    }
    this.stop = stream.listen(e => this.hear(e));
  }

  get visible(): boolean { return this.shown; }
  get promptVisible(): boolean { return this.promptShown; }

  private sync(): void {
    if (this.stream.runs !== this.run) {
      this.run = this.stream.runs;
      this.reset();
    }
  }

  private hear(e: ScoreEvent): void {
    this.sync();
    if (e.kind !== CATTLE_KIND || !e.cattle || !scores(e)) return;
    const points = this.award ? this.award(e) : cattlePoints(e.cattle);
    if (points <= 0) return;
    const text = cattleReadout(e.cattle, points);
    this.moves++;
    this.total += points;
    this.last = { event: e, points, text };
    this.hold = HOLD_SCORE;
    this.holdBadge = 'CATTLE';
    this.holdText = text;
    this.holdTone = 'score';
  }

  showNotice(notice: CattleNotice): void {
    // Do not overwrite a fresh score readout with a lower-priority info line.
    if (this.holdTone === 'score' && this.hold > 1.5 && notice.tone !== 'score') return;
    this.hold = notice.tone === 'score' ? HOLD_SCORE : HOLD_NOTICE;
    this.holdBadge = 'CATTLE';
    this.holdText = notice.text;
    this.holdTone = notice.tone === 'info' ? '' : notice.tone;
  }

  /** Once a frame while playing: update the contextual prompt and the status/score pill. */
  update(dt: number, active: CattleSlot | null, offer: CattleOffer | null, driving: boolean): void {
    this.sync();
    if (dt > 0 && driving && this.hold > 0) this.hold = Math.max(0, this.hold - dt);

    // 1. Contextual treat/drop prompt (never permanently visible on phone or desktop).
    const showPrompt = driving && !!offer;
    if (this.promptShown !== showPrompt) {
      this.promptShown = showPrompt;
      if (this.prompt) this.prompt.hidden = !showPrompt;
    }
    if (showPrompt && offer && this.button) {
      const disabled = offer.kind === 'blocked';
      if (this.button.disabled !== disabled) this.button.disabled = disabled;
      setHud(this.button, offer.label);
      if (this.button.getAttribute('aria-label') !== offer.label) {
        this.button.setAttribute('aria-label', offer.label);
      }
      // On desktop, stack cleanly above any visible bottom prompt (such as #bullPaintPrompt or #fleetPrompt).
      if (this.prompt && typeof document !== 'undefined') {
        const isTouchHud = document.body.classList.contains('tcOn');
        let nextBottom = '';
        if (!isTouchHud) {
          let highestTop = Infinity;
          for (const id of ['bullPaintPrompt', 'fleetPrompt', 'mountainRideHint', 'doorPrompt']) {
            const el = document.getElementById(id);
            if (!el || el.hidden) continue;
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0 && r.top < highestTop) highestTop = r.top;
          }
          if (highestTop < Infinity) {
            nextBottom = `${Math.max(44, Math.ceil(window.innerHeight - highestTop + 10))}px`;
          }
        }
        if (this.promptBottomStyle !== nextBottom) {
          this.promptBottomStyle = nextBottom;
          this.prompt.style.bottom = nextBottom;
        }
      }
    }

    // 2. Status / score pill (#cattleMeter).
    let liveBadge = '';
    let liveText = '';
    let liveTone: '' | 'score' | 'warn' = '';
    if (driving && active) {
      const dist = Math.round(Math.hypot(active.x - active.homeX, active.z - active.homeZ));
      if (active.state === 'onTrailer') {
        liveBadge = 'TRAILER';
        liveText = `Cow aboard · ${dist} m`;
      } else if (active.state === 'onRoof') {
        liveBadge = 'ROOF';
        liveText = `Highland bull riding · ${dist} m`;
      } else if (active.state === 'boarding') {
        liveBadge = 'TRAILER';
        liveText = 'Cow walking up the ramp';
      } else if (active.state === 'jumpingOn') {
        liveBadge = 'ROOF';
        liveText = 'Highland bull climbing up';
      } else if (active.state === 'alighting') {
        liveBadge = 'CATTLE';
        liveText = active.kind === 'bull' ? 'Bull hopping down' : 'Cow walking down';
      } else if (active.state === 'following') {
        if (active.stopReason === 'tooFast') {
          liveBadge = 'SLOW DOWN';
          liveText = 'Cow stopped — too fast';
          liveTone = 'warn';
        } else if (active.stopReason === 'tooFar') {
          liveBadge = 'WAIT';
          liveText = 'Cow stopped — too far';
          liveTone = 'warn';
        } else if (active.stopReason === 'blocked') {
          liveBadge = 'BLOCKED';
          liveText = 'Cow cannot pass there';
          liveTone = 'warn';
        } else {
          liveBadge = 'FOLLOWING';
          liveText = `Cow behind you · ${dist} m`;
        }
      }
    }

    const showHold = driving && this.hold > 0 && (this.holdTone === 'score' || this.holdTone === 'warn' || !liveText);
    const showLive = driving && !showHold && !!liveText;
    const visible = showHold || showLive;
    if (this.shown !== visible) {
      this.shown = visible;
      if (this.meter) this.meter.hidden = !visible;
    }
    if (!visible || !this.meter || !this.badge || !this.text) return;

    // Stack below any visible top-band meter/HUD pill (#driftMeter, #mailCannon, #stuntMeter, plus phone top controls).
    let topPx = 0;
    const isTouchHud = document.body.classList.contains('tcOn');
    const above = isTouchHud
      ? ['driftMeter', 'mailCannon', 'stuntMeter', 'radioChip', 'firedHud', 'phoneHint', 'droneButton']
      : ['driftMeter', 'mailCannon', 'stuntMeter'];
    for (const id of above) {
      const el = document.getElementById(id);
      if (!el || el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom < window.innerHeight * 0.48) {
        topPx = Math.max(topPx, r.bottom + 6);
      }
    }
    if (isTouchHud) {
      // Keep clear of the left-side miniMap / bladder column on portrait phones.
      let leftGuard = 8;
      for (const id of ['miniMap', 'relief']) {
        const el = document.getElementById(id);
        if (!el || el.hidden) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.left < window.innerWidth * 0.5 && r.bottom > topPx && r.top < topPx + 36) {
          leftGuard = Math.max(leftGuard, Math.ceil(r.right + 8));
        }
      }
      this.meter.style.maxWidth = `calc(100vw - ${leftGuard + 8}px)`;
    } else if (this.meter.style.maxWidth) {
      this.meter.style.maxWidth = '';
    }
    const nextTop = topPx > 0 ? `${Math.ceil(topPx)}px` : '';
    if (this.topStyle !== nextTop) {
      this.topStyle = nextTop;
      this.meter.style.top = nextTop;
    }

    if (showHold) {
      this.setTone(this.holdTone);
      setHud(this.badge, this.holdBadge);
      setHud(this.text, this.holdText);
    } else {
      this.setTone(liveTone);
      setHud(this.badge, liveBadge);
      setHud(this.text, liveText);
    }
  }

  private setTone(tone: '' | 'score' | 'warn'): void {
    if (this.activeTone === tone) return;
    this.activeTone = tone;
    this.meter?.classList.toggle('score', tone === 'score');
    this.meter?.classList.toggle('warn', tone === 'warn');
  }

  reset(): void {
    this.moves = 0;
    this.total = 0;
    this.last = null;
    this.hold = 0;
    this.holdBadge = '';
    this.holdText = '';
    this.holdTone = '';
    this.topStyle = '';
    this.promptBottomStyle = '';
    if (this.prompt) this.prompt.style.bottom = '';
    this.setTone('');
    if (this.meter && this.shown) { this.shown = false; this.meter.hidden = true; }
    if (this.prompt && this.promptShown) { this.promptShown = false; this.prompt.hidden = true; }
  }

  dispose(): void {
    this.stop();
    this.reset();
  }
}
