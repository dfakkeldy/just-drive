import {
  areaSignLabel,
  buildCrossingUrl,
  crossingsForArea,
  distanceToCrossingGate,
  evaluateCrossing,
  writeCrossingHandoff,
  type AreaCrossing,
  type CrossingHandoff,
  type CrossingRuntimeState,
  type CrossingVehicleState,
} from './area-crossings-rules';
import type { Site } from './site';

export {
  AREA_CROSSINGS,
  AREA_SIGN_LABELS,
  CROSSING_HANDOFF_KEY,
  areaSignLabel,
  buildCrossingUrl,
  crossingsForArea,
  evaluateCrossing,
  matchGateCrossing,
  readCrossingHandoff,
  writeCrossingHandoff,
  type AreaCrossing,
  type CrossingHandoff,
} from './area-crossings-rules';

const CSS = `
#crossingBanner{position:fixed;left:50%;top:max(22%,calc(68px + env(safe-area-inset-top,0px)));transform:translateX(-50%);z-index:26;
  min-width:min(300px,calc(100vw - 32px));max-width:calc(100vw - 32px);box-sizing:border-box;
  padding:14px 22px;border-radius:10px;background:rgba(0,82,49,.94);border:2.5px solid #f4f7f2;
  color:#ffffff;text-align:center;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;
  box-shadow:0 10px 28px rgba(0,0,0,.5);pointer-events:none;opacity:0;transition:opacity .35s ease}
#crossingBanner.show{opacity:1}
#crossingBanner[hidden]{display:none!important}
#crossingBanner .crossingTitle{margin:0;font:800 clamp(20px,4vw,28px)/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.01em}
#crossingBanner .crossingSub{margin:4px 0 0;font:600 13px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#d6eee2}

#crossingPrompt{position:fixed;left:50%;bottom:32px;transform:translateX(-50%);z-index:7;
  width:min(440px,calc(100vw - 32px));box-sizing:border-box;padding:12px 14px;
  background:var(--panel-solid,#0c141c);border:1.5px solid #00824f;border-left:4px solid #e8a21a;border-radius:8px;
  color:var(--ink,#eef2f6);font:13px/1.45 var(--text,system-ui,sans-serif);box-shadow:0 8px 24px rgba(0,0,0,.45);pointer-events:auto}
#crossingPrompt[hidden]{display:none!important}
#crossingPrompt .crossingPromptTitle{margin:0 0 4px;font-weight:700;color:var(--ink,#eef2f6)}
#crossingPrompt .crossingPromptNote{margin:0 0 10px;font-size:12px;color:var(--ink-dim,#b9c3cc)}
#crossingPrompt .crossingPromptActions{display:flex;gap:8px;align-items:center}
#crossingPrompt button{min-height:44px;border-radius:6px;font:700 12px/1.2 var(--mono,ui-monospace,monospace);cursor:pointer;
  touch-action:manipulation;pointer-events:auto;box-sizing:border-box}
#crossingPrompt .crossingContinue{flex:1;min-width:0;padding:8px 12px;border:1px solid #a7d9bc;background:#00663d;color:#ffffff}
#crossingPrompt .crossingStay{flex:none;padding:8px 10px;border:1px solid var(--line,rgba(238,242,246,.22));background:transparent;color:var(--ink-dim,#b9c3cc)}
#crossingPrompt button:focus-visible{outline:3px solid #fff;outline-offset:2px}
body:has(#settings.open) #crossingPrompt,body:has(#pauseScreen:not([hidden])) #crossingPrompt,
body:has(#bigMap:not([hidden])) #crossingPrompt,body:has(#placesPanel:not([hidden])) #crossingPrompt,
body:has(#shiftReport:not([hidden])) #crossingPrompt,body.indoorOn #crossingPrompt,body.replaying #crossingPrompt{display:none!important}
body.tcOn #crossingPrompt{position:static;transform:none;width:100%;max-width:100%;margin:0;padding:8px 10px;font-size:12px;line-height:1.35}
body.tcOn #phoneHint:has(#crossingPrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
body.tcOn #crossingPrompt button{min-height:44px;padding:6px 8px;font-size:11px}
`;

export interface CrossingHost {
  readonly areaId: string;
  readonly site: Site;
  readonly village: readonly [number, number];
  readonly mailMode: boolean;
  readonly arrival: CrossingHandoff | null;
  readonly runtimeState: () => CrossingRuntimeState;
  readonly radioDial: () => string | null;
  readonly navigate?: (url: string) => void;
}

export interface CrossingVehicleTarget extends CrossingVehicleState {
  vx: number;
  vz: number;
  speed: number;
}

const ARRIVAL_HOLD_SEC = 1.4;
const NAVIGATE_DELAY_MS = 180;
const DISMISS_RESET_DIST = 48;

export class AreaCrossings {
  readonly crossings: readonly AreaCrossing[];
  readonly banner: HTMLDivElement;
  readonly prompt: HTMLElement;
  private readonly bannerTitle: HTMLParagraphElement;
  private readonly bannerSub: HTMLParagraphElement;
  private readonly promptTitle: HTMLParagraphElement;
  private readonly continueButton: HTMLButtonElement;
  private readonly stayButton: HTMLButtonElement;
  private readonly navigate: (url: string) => void;
  private navigating = false;
  private pendingCarrySpeed = 0;
  private arrivalTimer = 0;
  private arrivalFadePending = false;
  private activePromptCrossing: AreaCrossing | null = null;
  private dismissedCrossing: AreaCrossing | null = null;
  private navTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly host: CrossingHost) {
    this.crossings = crossingsForArea(host.areaId);
    this.navigate = host.navigate ?? ((url) => { location.assign(url); });

    if (!document.getElementById('areaCrossingsStyle')) {
      document.head.appendChild(Object.assign(document.createElement('style'), {
        id: 'areaCrossingsStyle',
        textContent: CSS,
      }));
    }

    this.banner = document.createElement('div');
    this.banner.id = 'crossingBanner';
    this.banner.hidden = true;
    this.banner.setAttribute('role', 'status');
    this.banner.setAttribute('aria-live', 'polite');
    this.bannerTitle = document.createElement('p');
    this.bannerTitle.className = 'crossingTitle';
    this.bannerSub = document.createElement('p');
    this.bannerSub.className = 'crossingSub';
    this.banner.append(this.bannerTitle, this.bannerSub);
    document.body.appendChild(this.banner);

    this.prompt = document.createElement('aside');
    this.prompt.id = 'crossingPrompt';
    this.prompt.hidden = true;
    this.prompt.setAttribute('role', 'dialog');
    this.prompt.setAttribute('aria-label', 'Route ends here');
    this.promptTitle = document.createElement('p');
    this.promptTitle.className = 'crossingPromptTitle';
    const note = document.createElement('p');
    note.className = 'crossingPromptNote';
    note.textContent = 'Mail delivery is only in Mabou. Continuing in Just Drive leaves your shift.';
    const actions = document.createElement('div');
    actions.className = 'crossingPromptActions';
    this.continueButton = document.createElement('button');
    this.continueButton.id = 'crossingContinueButton';
    this.continueButton.className = 'crossingContinue';
    this.continueButton.type = 'button';
    this.continueButton.textContent = 'Continue in Just Drive';
    this.continueButton.addEventListener('click', () => {
      if (this.activePromptCrossing) this.beginCrossing(this.activePromptCrossing, 0);
      this.continueButton.blur();
    });
    this.stayButton = document.createElement('button');
    this.stayButton.id = 'crossingStayButton';
    this.stayButton.className = 'crossingStay';
    this.stayButton.type = 'button';
    this.stayButton.textContent = 'Stay on route';
    this.stayButton.addEventListener('click', () => {
      this.dismissedCrossing = this.activePromptCrossing;
      this.hidePrompt();
      this.stayButton.blur();
    });
    actions.append(this.continueButton, this.stayButton);
    this.prompt.append(this.promptTitle, note, actions);
    for (const name of ['pointerdown', 'pointerup', 'pointermove', 'dblclick']) {
      this.prompt.addEventListener(name, (ev) => {
        ev.stopPropagation();
        if (name === 'dblclick') ev.preventDefault();
      });
    }
    this.attachPrompt();

    if (host.arrival) {
      this.pendingCarrySpeed = host.arrival.speed;
      this.arrivalTimer = ARRIVAL_HOLD_SEC;
      this.arrivalFadePending = true;
      const label = areaSignLabel(host.areaId);
      this.showBanner(`Entering ${label.displayName}`, host.arrival.road || '');
    }
  }

  private attachPrompt(): void {
    const parent = document.getElementById('phoneHint') ?? document.body;
    if (this.prompt.parentElement !== parent) parent.appendChild(this.prompt);
  }

  private showBanner(title: string, subtitle: string): void {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = subtitle;
    this.bannerSub.hidden = !subtitle;
    this.banner.hidden = false;
    this.banner.classList.add('show');
  }

  private hideBanner(): void {
    this.banner.classList.remove('show');
    this.banner.hidden = true;
  }

  private hidePrompt(): void {
    this.activePromptCrossing = null;
    this.prompt.hidden = true;
  }

  get busy(): boolean { return this.navigating; }
  get promptVisible(): boolean { return !this.prompt.hidden && this.activePromptCrossing !== null; }
  get bannerVisible(): boolean { return !this.banner.hidden; }
  get carriedSpeedPending(): number { return this.pendingCarrySpeed; }

  /** Trigger a crossing into the neighbour area (used by Just Drive line-crossing and Mail mode button). */
  beginCrossing(crossing: AreaCrossing, speed: number): void {
    if (this.navigating) return;
    this.navigating = true;
    this.hidePrompt();
    const label = areaSignLabel(crossing.to);
    this.showBanner(`Entering ${label.displayName}`, crossing.road);
    writeCrossingHandoff(crossing, speed, this.host.radioDial());
    const url = buildCrossingUrl(
      this.host.site,
      crossing,
      location.pathname,
      new URLSearchParams(location.search),
      this.host.runtimeState(),
    );
    this.navTimer = setTimeout(() => {
      this.navTimer = null;
      this.navigate(url);
    }, NAVIGATE_DELAY_MS);
  }

  /** Called once per drive frame. Applies carried speed once ground loads, fades arrival card, and checks gates. */
  update(dt: number, vehicle: CrossingVehicleTarget, active: boolean, groundReady: boolean, canCarrySpeed = true): void {
    if (this.navigating) return;

    if (this.pendingCarrySpeed > 0 && groundReady) {
      const carry = this.pendingCarrySpeed;
      this.pendingCarrySpeed = 0;
      if (canCarrySpeed && carry > 0.2) {
        vehicle.vx = Math.sin(vehicle.heading) * carry;
        vehicle.vz = -Math.cos(vehicle.heading) * carry;
        vehicle.speed = carry;
      }
    }

    if (this.arrivalFadePending && groundReady && dt > 0) {
      this.arrivalTimer -= dt;
      if (this.arrivalTimer <= 0) {
        this.arrivalFadePending = false;
        this.hideBanner();
      }
    }

    if (!active || !this.crossings.length) {
      if (this.activePromptCrossing) this.hidePrompt();
      return;
    }

    if (this.dismissedCrossing && distanceToCrossingGate(vehicle, this.host.village, this.dismissedCrossing) > DISMISS_RESET_DIST) {
      this.dismissedCrossing = null;
    }

    const event = evaluateCrossing(vehicle, this.host.village, this.crossings, this.host.mailMode);
    if (!event) {
      if (this.activePromptCrossing) this.hidePrompt();
      return;
    }

    if (event.kind === 'cross') {
      this.beginCrossing(event.crossing, Math.max(0, vehicle.speed));
      return;
    }

    // Mail mode: show explicit prompt, never break the shift silently.
    if (this.dismissedCrossing === event.crossing) return;
    this.attachPrompt();
    if (this.activePromptCrossing !== event.crossing || this.prompt.hidden) {
      this.activePromptCrossing = event.crossing;
      const dest = areaSignLabel(event.crossing.to).displayName;
      this.promptTitle.textContent = `Route ends here — ${dest} is ahead.`;
      this.prompt.hidden = false;
    }
  }

  dispose(): void {
    if (this.navTimer !== null) { clearTimeout(this.navTimer); this.navTimer = null; }
    this.banner.remove();
    this.prompt.remove();
  }
}
