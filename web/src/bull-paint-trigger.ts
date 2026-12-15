import type * as THREE from 'three';
import type { Device } from './gamepad-rules';
import type { Roads } from './roads';
import {
  BULL_PAINT,
  BullPaintSessionState,
  bullPromptCopy,
  computeEaselStance,
  isSafeEaselStance,
  type EaselStance,
} from './bull-paint-rules';
import type { BullPaintHost, BullPaintStudio, PassingVehicleSample } from './bull-paint';

const PROMPT_CSS = `
#bullPaintPrompt{
  position:fixed;left:50%;bottom:32px;transform:translateX(-50%);z-index:6;
  width:min(440px,calc(100vw - 32px));box-sizing:border-box;padding:12px 14px;
  background:var(--panel-solid);border:1px solid #d59e6a;border-left:3px solid #d59e6a;border-radius:8px;
  color:var(--ink);font:13px/1.45 var(--text);box-shadow:0 8px 24px rgba(0,0,0,.45);pointer-events:auto;
}
#bullPaintPrompt[hidden]{display:none!important}
#bullPaintPrompt strong{display:block;margin:0 0 4px;color:#f3c499;font:700 12px/1.3 var(--mono);letter-spacing:.06em;text-transform:uppercase}
#bullPaintPrompt p{margin:0 0 10px;color:var(--ink)}
#bullPaintPrompt .bpPromptActions{display:flex;gap:8px;align-items:center}
#bullPaintPrompt button{
  min-height:44px;border-radius:6px;font:700 12px/1.2 var(--mono);cursor:pointer;
  touch-action:manipulation;pointer-events:auto;box-sizing:border-box;
}
#bullPaintPrompt .bpPromptOpen{flex:1;min-width:0;padding:8px 10px;border:1px solid #e5a16c;background:#5c351d;color:#fff4e8}
#bullPaintPrompt .bpPromptDismiss{flex:none;padding:8px 10px;border:1px solid var(--line);background:transparent;color:var(--ink-dim)}
#bullPaintPrompt button:focus-visible{outline:3px solid #fff;outline-offset:2px}
body:has(#settings.open) #bullPaintPrompt,body:has(#pauseScreen:not([hidden])) #bullPaintPrompt,
body:has(#bigMap:not([hidden])) #bullPaintPrompt,body:has(#placesPanel:not([hidden])) #bullPaintPrompt,
body:has(#bullPaintModal:not([hidden])) #bullPaintPrompt,
body.indoorOn #bullPaintPrompt,body.replaying #bullPaintPrompt,body.bullPaintOn #bullPaintPrompt{display:none!important}
body.bullPaintOn :is(#hud,#shiftHud,#stopHint,#mailScore,#mailButton,#cameraButton,#endShift,#photoTag,#gear,#placesButton,#placeArrival,#droneButton,#phoneHud,#radioChip,#pauseButton,#savePictureButton,#savePictureStatus,#miniMap,#relief,#roadConditionHud){display:none!important}
body:not(.tcOn):has(#doorPrompt:not([hidden])) #bullPaintPrompt,
body:not(.tcOn):has(#fleetPrompt:not([hidden])) #bullPaintPrompt{bottom:132px}
body.tcOn #bullPaintPrompt{position:static;transform:none;width:100%;max-width:100%;margin:0;padding:8px 10px;font-size:12px;line-height:1.35}
body.tcOn #phoneHint:has(#bullPaintPrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
body.tcOn #bullPaintPrompt p{margin:0 0 6px}
body.tcOn #bullPaintPrompt button{min-height:44px;padding:6px 8px;font-size:11px}
body.tcOn #phoneHint:has(#bullPaintPrompt:not([hidden])) #placeArrival{display:none}
body.tcOn.compactPhone #phoneHud #phoneHint:has(#bullPaintPrompt:not([hidden])){overflow:visible;width:min(360px,calc(100% - 64px))}
@media(orientation:landscape){
  body.tcOn #phoneHint:has(#bullPaintPrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
  body.tcOn #bullPaintPrompt{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:6px 8px}
  body.tcOn #bullPaintPrompt p{margin:0;flex:1 1 180px;min-width:0}
  body.tcOn #bullPaintPrompt .bpPromptActions{flex:1 1 100%;min-width:0;max-width:100%}
  body.tcOn.compactPhone #phoneHud #phoneHint:has(#bullPaintPrompt:not([hidden])){margin-left:var(--phone-lane-left,84px);width:min(520px,calc(100% - var(--phone-lane-left,84px) - var(--phone-lane-right,84px)))}
  body.tcOn.compactPhone:has(#bullPaintPrompt:not([hidden])) #phoneHud{grid-template-rows:56px auto minmax(0,1fr) 72px var(--mail-pedal-height)}
}
@media(orientation:landscape) and (max-height:319px){
  body.tcOn.compactPhone:has(#bullPaintPrompt:not([hidden])) #phoneHud{grid-template-rows:56px auto minmax(0,1fr) 64px 60px}
}
`;

export interface BullPaintTriggerOptions {
  readonly roads: Pick<Roads, 'nearest'>;
  readonly village: readonly [number, number];
  readonly mailMode: boolean;
  readonly touch: boolean;
  readonly camera: THREE.PerspectiveCamera;
  readonly day: () => number;
  readonly bullPosition: () => { x: number; y: number; z: number; loaded: boolean } | null;
  readonly groundAt: (x: number, z: number) => number | null;
  readonly setBullLook: (target: { x: number; z: number } | null, headOffset: number) => void;
  readonly hatOn: () => boolean;
  readonly wetWeather: () => boolean;
  readonly painterPresent: () => boolean;
  readonly shiftClockText: () => string;
  readonly passingVehicles: () => readonly PassingVehicleSample[];
  readonly canOpenNow: () => boolean;
  readonly onExitRestore: () => void;
}

/**
 * Lightweight driving-side trigger for the Highland bull painting side quest.
 * Creates zero 3D meshes / draw calls and loads `bull-paint.ts` only when the player opens the easel.
 */
export class BullPaintTrigger {
  readonly state = new BullPaintSessionState();
  readonly stance: EaselStance | null;
  private readonly bullWorld: { x: number; z: number };
  private readonly prompt = document.createElement('aside');
  private readonly heading = document.createElement('strong');
  private readonly text = document.createElement('p');
  private readonly openBtn = document.createElement('button');
  private readonly dismissBtn = document.createElement('button');
  private studio: BullPaintStudio | null = null;
  private loading = false;
  private openToken = 0;
  private autoOpenPending = false;
  private lastDevice: 'keyboard' | 'touch' | 'gamepad' | null = null;
  private lastResuming: boolean | null = null;

  constructor(private readonly opts: BullPaintTriggerOptions) {
    this.bullWorld = {
      x: BULL_PAINT.bullEast - opts.village[0],
      z: opts.village[1] - BULL_PAINT.bullNorth,
    };
    const hit = opts.roads.nearest(this.bullWorld.x, this.bullWorld.z, 250, r => r.kind <= 3 && !r.bridge);
    const candidate = hit ? computeEaselStance(hit.road, this.bullWorld) : null;
    this.stance = candidate && isSafeEaselStance(candidate) ? candidate : null;

    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: PROMPT_CSS }));
    this.prompt.id = 'bullPaintPrompt';
    this.prompt.hidden = true;
    this.prompt.setAttribute('role', 'region');
    this.prompt.setAttribute('aria-label', 'Highland bull easel');
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click']) {
      this.prompt.addEventListener(ev, e => e.stopPropagation());
    }
    const actions = document.createElement('div');
    actions.className = 'bpPromptActions';
    this.openBtn.type = 'button';
    this.openBtn.className = 'bpPromptOpen';
    this.openBtn.id = 'bullPaintOpenBtn';
    this.openBtn.addEventListener('click', () => { void this.open(); });
    this.dismissBtn.type = 'button';
    this.dismissBtn.className = 'bpPromptDismiss';
    this.dismissBtn.id = 'bullPaintDismissBtn';
    this.dismissBtn.addEventListener('click', () => {
      this.state.dismiss();
      this.prompt.hidden = true;
    });
    actions.append(this.openBtn, this.dismissBtn);
    this.prompt.append(this.heading, this.text, actions);
    document.body.appendChild(this.prompt);
    this.attachPhone();
  }

  get busy(): boolean { return !!this.studio?.busy || this.loading; }
  get promptVisible(): boolean { return !this.prompt.hidden && !this.busy; }
  get activeStudio(): BullPaintStudio | null { return this.studio; }

  /** Request automatic easel open once terrain & bull settle (for `?trip=paint-bull`). */
  requestAutoOpen(): void {
    this.autoOpenPending = true;
    this.state.clearDismissed();
  }

  clearDismissed(): void {
    this.state.clearDismissed();
  }

  resetForNewShift(): void {
    this.openToken++;
    this.autoOpenPending = false;
    if (this.studio?.busy) {
      this.studio.closeForShiftEnd();
      this.studio.restoreCamera(this.opts.camera);
    }
    this.state.resetForNewShift();
    this.prompt.hidden = true;
  }

  closeForShiftEnd(): void {
    this.openToken++;
    this.autoOpenPending = false;
    if (!this.studio?.busy) return;
    this.studio.closeForShiftEnd();
    this.studio.restoreCamera(this.opts.camera);
    this.opts.onExitRestore();
  }

  leave(): void {
    this.openToken++;
    if (!this.studio?.busy) return;
    this.studio.leave(false);
  }

  handleEscape(): void {
    if (this.loading) { this.openToken++; return; }
    this.studio?.handleEscape();
  }

  async open(): Promise<boolean> {
    if (!this.stance || this.busy || !this.opts.canOpenNow()) return false;
    const token = ++this.openToken;
    this.prompt.hidden = true;
    this.autoOpenPending = false;
    if (!this.studio) {
      this.loading = true;
      try {
        const mod = await import('./bull-paint');
        if (token !== this.openToken || !this.opts.canOpenNow()) return false;
        const host: BullPaintHost = {
          stance: this.stance,
          mailMode: this.opts.mailMode,
          touch: this.opts.touch,
          day: this.opts.day(),
          state: this.state,
          bullPosition: this.opts.bullPosition,
          groundAt: this.opts.groundAt,
          setBullLook: this.opts.setBullLook,
          hatOn: this.opts.hatOn,
          wetWeather: this.opts.wetWeather,
          painterPresent: this.opts.painterPresent,
          shiftClockText: this.opts.shiftClockText,
          passingVehicles: this.opts.passingVehicles,
          onClose: () => {
            this.studio?.restoreCamera(this.opts.camera);
            this.opts.onExitRestore();
          },
        };
        this.studio = new mod.BullPaintStudio(host);
      } catch (err) {
        console.warn('Could not load the painting screen.', err);
        return false;
      } finally {
        this.loading = false;
      }
    }
    if (token !== this.openToken || !this.opts.canOpenNow()) return false;
    this.studio.open(this.opts.camera);
    return true;
  }

  private attachPhone(): void {
    const hint = document.body.classList.contains('tcOn') ? document.getElementById('phoneHint') : null;
    if (hint && this.prompt.parentElement !== hint) hint.appendChild(this.prompt);
    else if (!hint && this.prompt.parentElement !== document.body) document.body.appendChild(this.prompt);
  }

  update(
    dt: number,
    player: { x: number; z: number; speed: number },
    enabled: boolean,
    shiftEnded: boolean,
    loaded: boolean,
    device: Device,
  ): void {
    if (!this.stance) { this.prompt.hidden = true; return; }
    if (shiftEnded && this.studio?.busy) {
      this.closeForShiftEnd();
      this.prompt.hidden = true;
      return;
    }
    if (this.studio?.busy) {
      this.prompt.hidden = true;
      this.studio.update(dt);
      return;
    }
    this.attachPhone();
    const bull = this.opts.bullPosition();
    const bx = bull?.x ?? this.bullWorld.x;
    const bz = bull?.z ?? this.bullWorld.z;
    const dist = Math.hypot(player.x - bx, player.z - bz);
    this.state.updateDistance(dist);

    if (this.autoOpenPending && enabled && !shiftEnded && bull && dist <= BULL_PAINT.startRange
      && (loaded || (bull.loaded && this.opts.groundAt(this.stance.x, this.stance.z) !== null))) {
      this.autoOpenPending = false;
      void this.open();
      return;
    }

    const show = this.state.shouldShowPrompt({
      available: true,
      distToBull: dist,
      speed: player.speed,
      blocked: !enabled,
      shiftEnded,
    });
    this.prompt.hidden = !show;
    if (show) {
      const uiDevice = this.opts.touch && device !== 'gamepad' ? 'touch' : device === 'gamepad' ? 'gamepad' : 'keyboard';
      if (uiDevice !== this.lastDevice || this.state.hasDraft !== this.lastResuming) {
        this.lastDevice = uiDevice;
        this.lastResuming = this.state.hasDraft;
        const copy = bullPromptCopy(this.state.hasDraft, uiDevice);
        this.heading.textContent = copy.heading;
        this.text.textContent = copy.text;
        this.openBtn.textContent = copy.action;
        this.dismissBtn.textContent = copy.dismiss;
      }
    }
  }

  aimCamera(camera: THREE.PerspectiveCamera): void {
    this.studio?.aimCamera(camera);
  }

  afterWorld(glCanvas: HTMLCanvasElement): void {
    this.studio?.afterWorld(glCanvas);
  }
}
