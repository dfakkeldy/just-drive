// Rollover UI prompt ("FLIP ME"), phone RESET label swap while overturned,
// and single-event score-stream reporting for car rollovers.
// Zero 3D draws; zero per-frame DOM writes unless state changes.

import { setHud } from './hud-text';
import type { ScoreEvent, ScoreStream } from './score-events';
import {
  ROLLOVER_COOLDOWN, ROLLOVER_KIND, rolloverActionHint, rolloverHeadline,
  type RolloverFacts, type RolloverPose,
} from './rollover-rules';

export type RolloverDevice = 'keyboard' | 'touch' | 'gamepad';

export interface RolloverScoreHost {
  readonly score: ScoreStream;
  placeAt(x: number, z: number): string;
  subjectAt(x: number, z: number): string | undefined;
  witness?(x: number, z: number): boolean;
  time(): number;
}

export interface RolloverVehicleLike {
  readonly flipped: boolean;
  readonly rollover: { readonly targetPose: RolloverPose };
  takeRollover(): RolloverFacts | null;
}

const CSS = `
#rolloverPrompt{position:fixed;z-index:6;left:50%;top:62%;transform:translateX(-50%);
 display:flex;flex-direction:column;align-items:center;gap:6px;box-sizing:border-box;
 max-width:min(360px,calc(100vw - 24px));padding:10px 14px;border-radius:8px;
 background:rgba(8,14,20,.90);border:1px solid rgba(238,242,246,.32);border-top:3px solid var(--maple,#d0632e);
 color:var(--ink,#eef2f6);font:13px/1.35 var(--mono,ui-monospace,Menlo,Consolas,monospace);
 text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.45)}
#rolloverPrompt[hidden]{display:none}
#rolloverHeadline{font-size:14px;letter-spacing:.04em}
#rolloverHint{font-size:11px;opacity:.92;line-height:1.35}
#rolloverFlip{min-width:136px;min-height:44px;padding:8px 16px;border-radius:8px;
 border:2px solid #fff;background:var(--maple,#d0632e);color:#fff;cursor:pointer;
 font:700 13px/1 var(--mono,ui-monospace,Menlo,Consolas,monospace);letter-spacing:.08em;
 touch-action:manipulation;-webkit-tap-highlight-color:transparent}
#rolloverFlip:active{filter:brightness(1.12)}
body.tcOn #rolloverPrompt{top:56%;max-width:min(320px,calc(100vw - 24px));padding:10px 12px;gap:6px}
body.tcOn #rolloverFlip{min-width:152px;min-height:56px;font-size:14px}
@media(orientation:landscape){
 body.tcOn #rolloverPrompt{top:58%;padding:8px 12px;gap:4px}
 body.tcOn #rolloverFlip{min-height:48px}
}
#tcReset.flip{background:var(--maple,#d0632e);border-color:#fff;color:#fff}
body.indoorOn #rolloverPrompt,body.bullPaintOn #rolloverPrompt,body:not(.gameStarted) #rolloverPrompt{display:none}
`;

const flipButtonLabel = (device: RolloverDevice): string =>
  device === 'touch' ? 'FLIP ME' : device === 'gamepad' ? 'FLIP ME · Back' : 'FLIP ME · R';

export class RolloverFeedback {
  readonly prompt: HTMLElement | null = null;
  readonly button: HTMLButtonElement | null = null;
  private readonly headline: HTMLElement | null = null;
  private readonly hint: HTMLElement | null = null;
  private shown = false;
  private resetSwapped = false;
  private lastScoredTime = -Infinity;
  private lastEvent: ScoreEvent | null = null;

  constructor(
    private readonly host: RolloverScoreHost | null,
    private readonly onFlip: () => void,
    hud: boolean,
  ) {
    if (!hud || typeof document === 'undefined') return;
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
    this.prompt = Object.assign(document.createElement('div'), { id: 'rolloverPrompt', hidden: true });
    this.prompt.setAttribute('role', 'status');
    this.prompt.setAttribute('aria-live', 'polite');
    this.headline = Object.assign(document.createElement('b'), { id: 'rolloverHeadline' });
    this.hint = Object.assign(document.createElement('span'), { id: 'rolloverHint' });
    this.button = Object.assign(document.createElement('button'), { id: 'rolloverFlip', type: 'button', textContent: 'FLIP ME' });
    this.button.addEventListener('click', () => this.onFlip());
    this.prompt.append(this.headline, this.hint, this.button);
    document.body.appendChild(this.prompt);
  }

  /** Last rollover ScoreEvent emitted (useful for tests/diagnostics). */
  get last(): ScoreEvent | null { return this.lastEvent; }

  /**
   * Once per rendered frame: drain any newly committed rollover score event (at most one per rollover)
   * and sync the on-screen FLIP ME prompt and phone RESET button label.
   */
  update(vehicle: RolloverVehicleLike, active: boolean, eligible: boolean, device: RolloverDevice): void {
    const facts = vehicle.takeRollover();
    if (facts && eligible && this.host) {
      const time = this.host.time();
      if (time - this.lastScoredTime >= ROLLOVER_COOLDOWN - 1e-6) {
        this.lastScoredTime = time;
        const place = this.host.placeAt(facts.x, facts.z);
        const subject = this.host.subjectAt(facts.x, facts.z);
        const witnessed = this.host.witness ? this.host.witness(facts.x, facts.z) : false;
        const event: ScoreEvent = {
          kind: ROLLOVER_KIND,
          place,
          speed: facts.speed,
          time,
          rollover: facts,
          ...(subject ? { subject } : {}),
          ...(witnessed ? { witnessed: true } : {}),
          x: facts.x,
          z: facts.z,
        };
        this.lastEvent = event;
        this.host.score.report(event);
      }
    }

    const visible = active && vehicle.flipped;
    if (this.prompt && this.headline && this.hint && this.button) {
      if (this.shown !== visible) {
        this.shown = visible;
        this.prompt.hidden = !visible;
      }
      if (visible) {
        const pose = vehicle.rollover.targetPose;
        setHud(this.headline, rolloverHeadline(pose));
        setHud(this.hint, rolloverActionHint(pose, device));
        setHud(this.button, flipButtonLabel(device));
      }
    }

    if (typeof document !== 'undefined') {
      const tcReset = document.getElementById('tcReset');
      if (tcReset && this.resetSwapped !== visible) {
        this.resetSwapped = visible;
        tcReset.classList.toggle('flip', visible);
        setHud(tcReset, visible ? 'FLIP' : 'RESET');
        tcReset.setAttribute('aria-label', visible ? 'Flip the car back onto its wheels' : 'Reset: put the car back on the road');
      }
    }
  }

  reset(): void {
    this.lastScoredTime = -Infinity;
    this.lastEvent = null;
    if (this.prompt && this.shown) {
      this.shown = false;
      this.prompt.hidden = true;
    }
    if (typeof document !== 'undefined' && this.resetSwapped) {
      const tcReset = document.getElementById('tcReset');
      this.resetSwapped = false;
      if (tcReset) {
        tcReset.classList.remove('flip');
        setHud(tcReset, 'RESET');
        tcReset.setAttribute('aria-label', 'Reset: put the car back on the road');
      }
    }
  }
}
