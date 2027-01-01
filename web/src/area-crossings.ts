import {
  areaSignLabel,
  buildCrossingUrl,
  crossingsForArea,
  distanceToCrossingGate,
  evaluateCrossing,
  matchesArrivalPose,
  writeCrossingHandoff,
  type AreaCrossing,
  type CrossingHandoff,
  type CrossingPolicy,
  type CrossingPromptReason,
  type CrossingRuntimeState,
  type RoadCorridorCheck,
} from './area-crossings-rules';
import { clearCrossingCurtain, saveCrossingFrame } from './crossing-curtain';
import type { Bounds } from './playable-bounds';
import type { Site } from './site';

export {
  AREA_CROSSINGS,
  AREA_CROSSINGS_SHORE_AFTER,
  AREA_SIGN_LABELS,
  CROSSING_HANDOFF_KEY,
  PORTHOOD_SHORE_AFTER_MID_Y,
  areaSignLabel,
  buildCrossingUrl,
  crossingsForArea,
  evaluateCrossing,
  hasActiveRoomEvent,
  matchGateCrossing,
  matchesArrivalPose,
  mergeShoreAfterCrossings,
  readCrossingHandoff,
  reconcileCrossingMultiplayerUrl,
  resolveCrossingMultiplayer,
  shoreAfterCrossingFor,
  writeCrossingHandoff,
  type AreaCrossing,
  type CrossingHandoff,
  type CrossingPolicy,
  type CrossingPromptReason,
} from './area-crossings-rules';

const CSS = `
#crossingBanner{position:fixed;left:50%;top:max(22%,calc(68px + var(--safe-top,env(safe-area-inset-top,0px))));transform:translateX(-50%);z-index:26;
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
body:not(.tcOn):has(#fleetPrompt:not([hidden])) #crossingPrompt{bottom:108px}
body.tcOn #crossingPrompt{position:static;transform:none;width:100%;max-width:100%;margin:0;padding:8px 10px;font-size:12px;line-height:1.35}
body.tcOn #phoneHint:has(#crossingPrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
body.tcOn #crossingPrompt .crossingPromptTitle{margin:0 0 4px}
body.tcOn #crossingPrompt .crossingPromptNote{margin:0 0 6px;font-size:11px}
body.tcOn #crossingPrompt button{min-height:44px;padding:6px 8px;font-size:11px}
body.tcOn #phoneHint:has(#crossingPrompt:not([hidden])) #placeArrival{display:none}
/* Keep the right-edge 56 px column (+ 8 px gap) clear for Drone and Save picture in both orientations. */
body.tcOn.compactPhone #phoneHud #phoneHint:has(#crossingPrompt:not([hidden])){overflow:visible;width:min(360px,calc(100% - 64px))}
@media(orientation:landscape){
  body.tcOn #phoneHint:has(#crossingPrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
  body.tcOn #crossingPrompt{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:6px 8px}
  body.tcOn #crossingPrompt .crossingPromptTitle{margin:0;flex:1 1 160px;min-width:0}
  body.tcOn #crossingPrompt .crossingPromptNote{margin:0;flex:1 0 100%;font-size:11px}
  body.tcOn #crossingPrompt .crossingPromptActions{flex:1 1 100%;min-width:0;max-width:100%}
  body.tcOn #crossingPrompt .crossingContinue{flex:1 1 0;min-width:0;overflow-wrap:anywhere}
  /* Center lane between the left controls (#tcSteer/#tcBrake) and right controls (#tcGo/#savePictureButton). */
  body.tcOn.compactPhone #phoneHud #phoneHint:has(#crossingPrompt:not([hidden])){margin-left:var(--phone-lane-left,84px);width:min(520px,calc(100% - var(--phone-lane-left,84px) - var(--phone-lane-right,84px)))}
  body.tcOn.compactPhone:has(#crossingPrompt:not([hidden])) #phoneHud{grid-template-rows:56px auto minmax(0,1fr) 72px var(--mail-pedal-height)}
}
@media(orientation:landscape) and (max-height:319px){
  body.tcOn.compactPhone:has(#crossingPrompt:not([hidden])) #phoneHud{grid-template-rows:56px auto minmax(0,1fr) 64px 60px}
}
`;

export interface CrossingHost {
  readonly areaId: string;
  readonly site: Site;
  readonly village: readonly [number, number];
  readonly loadedMid?: readonly number[] | null;
  readonly arrival: CrossingHandoff | null;
  readonly runtimeState: () => CrossingRuntimeState;
  readonly radioDial: () => string | null;
  readonly bounds?: () => Bounds | null;
  readonly boundsExtension?: () => Bounds | null;
  readonly onRoadCorridor?: RoadCorridorCheck;
  readonly resolveCrossing?: (crossing: AreaCrossing) => Promise<AreaCrossing>;
  readonly cabCross?: (crossing: AreaCrossing) => boolean;
  readonly cabTransfer?: (crossing: AreaCrossing) => unknown;
  readonly captureFrame?: () => string;
  readonly navigate?: (url: string) => void;
}

export interface CrossingVehicleTarget {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speed: number;
}

const ARRIVAL_HOLD_SEC = 1.4;
const NAVIGATE_DELAY_MS = 20;
const DISMISS_RESET_DIST = 48;

export class AreaCrossings {
  readonly crossings: readonly AreaCrossing[];
  readonly banner: HTMLDivElement;
  readonly prompt: HTMLElement;
  private readonly bannerTitle: HTMLParagraphElement;
  private readonly bannerSub: HTMLParagraphElement;
  private readonly promptTitle: HTMLParagraphElement;
  private readonly promptNote: HTMLParagraphElement;
  private readonly continueButton: HTMLButtonElement;
  private readonly stayButton: HTMLButtonElement;
  private readonly navigate: (url: string) => void;
  private navigating = false;
  private pendingCarrySpeed = 0;
  private arrivalTimer = 0;
  private arrivalFadePending = false;
  private activePromptCrossing: AreaCrossing | null = null;
  private activePromptReason: CrossingPromptReason | null = null;
  private dismissedCrossing: AreaCrossing | null = null;
  private navTimer: ReturnType<typeof setTimeout> | null = null;
  private maxNavTimer: ReturnType<typeof setTimeout> | null = null;
  private navGen = 0;
  private pendingCross: AreaCrossing | null = null;
  private pendingCrossSpeed = 0;
  private readonly stepProbe = { prevX: 0, prevZ: 0, x: 0, z: 0, vx: 0, vz: 0, heading: 0, speed: 0 };
  private readonly onPageShow = (ev: PageTransitionEvent) => { if (ev.persisted) this.resetTransition(); };

  constructor(private readonly host: CrossingHost) {
    this.crossings = crossingsForArea(host.areaId, host.loadedMid);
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
    this.prompt.setAttribute('aria-label', 'Road continues ahead');
    this.promptTitle = document.createElement('p');
    this.promptTitle.className = 'crossingPromptTitle';
    this.promptNote = document.createElement('p');
    this.promptNote.className = 'crossingPromptNote';
    const actions = document.createElement('div');
    actions.className = 'crossingPromptActions';
    this.continueButton = document.createElement('button');
    this.continueButton.id = 'crossingContinueButton';
    this.continueButton.className = 'crossingContinue';
    this.continueButton.type = 'button';
    this.continueButton.addEventListener('click', () => {
      if (this.activePromptCrossing) this.beginCrossing(this.activePromptCrossing, 0);
      this.continueButton.blur();
    });
    this.stayButton = document.createElement('button');
    this.stayButton.id = 'crossingStayButton';
    this.stayButton.className = 'crossingStay';
    this.stayButton.type = 'button';
    this.stayButton.addEventListener('click', () => {
      this.dismissedCrossing = this.activePromptCrossing;
      this.hidePrompt();
      this.stayButton.blur();
    });
    actions.append(this.continueButton, this.stayButton);
    this.prompt.append(this.promptTitle, this.promptNote, actions);
    for (const name of ['pointerdown', 'pointerup', 'pointermove', 'dblclick']) {
      this.prompt.addEventListener(name, (ev) => {
        ev.stopPropagation();
        if (name === 'dblclick') ev.preventDefault();
      });
    }
    this.attachPrompt();
    window.addEventListener('pageshow', this.onPageShow);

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
    this.activePromptReason = null;
    this.prompt.hidden = true;
  }

  /** Reset in-flight crossing UI when the page returns from browser back-forward cache. */
  resetTransition(): void {
    this.navGen++;
    if (this.navTimer !== null) {
      clearTimeout(this.navTimer);
      this.navTimer = null;
    }
    if (this.maxNavTimer !== null) {
      clearTimeout(this.maxNavTimer);
      this.maxNavTimer = null;
    }
    this.navigating = false;
    this.pendingCross = null;
    this.pendingCrossSpeed = 0;
    this.arrivalFadePending = false;
    this.hideBanner();
    this.hidePrompt();
    clearCrossingCurtain();
  }

  get busy(): boolean { return this.navigating; }
  get promptVisible(): boolean { return !this.prompt.hidden && this.activePromptCrossing !== null; }
  get promptReason(): CrossingPromptReason | null { return this.promptVisible ? this.activePromptReason : null; }
  get bannerVisible(): boolean { return !this.banner.hidden; }
  get carriedSpeedPending(): number { return this.pendingCarrySpeed; }

  /**
   * Observe each physics substep BEFORE bounds clamping zeroes outward velocity.
   * Latches an outward road-corridor crossing so fast vehicles cannot lose their crossing to the wall clamp.
   */
  recordStep(
    prevX: number,
    prevZ: number,
    x: number,
    z: number,
    vx: number,
    vz: number,
    heading: number,
    speed: number,
  ): void {
    if (this.navigating || !this.crossings.length) return;
    const p = this.stepProbe;
    p.prevX = prevX; p.prevZ = prevZ; p.x = x; p.z = z;
    p.vx = vx; p.vz = vz; p.heading = heading; p.speed = speed;
    const ev = evaluateCrossing(
      p,
      this.host.village,
      this.crossings,
      'auto',
      this.host.bounds?.() ?? null,
      this.host.boundsExtension?.() ?? null,
      this.host.onRoadCorridor ?? null,
    );
    if (ev?.kind === 'cross' && !this.host.cabCross?.(ev.crossing)) {
      this.pendingCross = ev.crossing;
      this.pendingCrossSpeed = Math.max(0, speed);
    }
  }

  /** Trigger a crossing into the neighbour area (used by Just Drive line-crossing and confirmation prompts). */
  beginCrossing(crossing: AreaCrossing, speed: number, entryFixed = false): void {
    if (this.navigating) return;
    this.navigating = true;
    const gen = ++this.navGen;
    this.pendingCross = null;
    this.pendingCrossSpeed = 0;
    this.hidePrompt();
    const label = areaSignLabel(crossing.to);
    const title = `Entering ${label.displayName}`;
    this.showBanner(title, crossing.road);
    const frameImg = this.host.captureFrame?.() ?? '';
    saveCrossingFrame(crossing.to, title, crossing.road, frameImg);
    const runtime = this.host.runtimeState();
    const radioDial = this.host.radioDial();
    const pathname = location.pathname;
    const search = new URLSearchParams(location.search);
    const finish = (resolved: AreaCrossing) => {
      if (gen !== this.navGen) return;
      writeCrossingHandoff(resolved, speed, radioDial, undefined, Date.now(), runtime.multiplayer ?? null, undefined, runtime.multiplayerStored, this.host.cabTransfer?.(resolved));
      const url = buildCrossingUrl(this.host.site, resolved, pathname, new URLSearchParams(search), runtime);
      this.navigate(url);
    };
    if (!entryFixed && this.host.resolveCrossing && crossing.from === 'judique' && crossing.to === 'porthood') {
      let resolved = crossing;
      let settled = false;
      let delayDone = false;
      const done = () => {
        if (this.navTimer !== null) { clearTimeout(this.navTimer); this.navTimer = null; }
        if (this.maxNavTimer !== null) { clearTimeout(this.maxNavTimer); this.maxNavTimer = null; }
        finish(resolved);
      };
      void this.host.resolveCrossing(crossing).then((next) => { resolved = next; }).catch(() => {}).finally(() => {
        settled = true;
        if (delayDone && gen === this.navGen) done();
      });
      this.navTimer = setTimeout(() => {
        this.navTimer = null;
        delayDone = true;
        if (settled && gen === this.navGen) done();
        else if (gen === this.navGen) {
          this.maxNavTimer = setTimeout(() => {
            this.maxNavTimer = null;
            if (gen === this.navGen) done();
          }, 470);
        }
      }, NAVIGATE_DELAY_MS);
      return;
    }
    writeCrossingHandoff(crossing, speed, radioDial, undefined, Date.now(), runtime.multiplayer ?? null, undefined, runtime.multiplayerStored, this.host.cabTransfer?.(crossing));
    const url = buildCrossingUrl(this.host.site, crossing, pathname, search, runtime);
    this.navTimer = setTimeout(() => {
      this.navTimer = null;
      if (gen !== this.navGen) return;
      this.navigate(url);
    }, NAVIGATE_DELAY_MS);
  }

  private applyPromptCopy(reason: CrossingPromptReason, dest: string): void {
    if (reason === 'mail') {
      this.prompt.setAttribute('aria-label', 'Route ends here');
      this.promptTitle.textContent = `Route ends here — ${dest} is ahead.`;
      this.promptNote.textContent = `The road goes on into ${dest}. Mail is in Mabou and Judique only; continuing in Just Drive leaves your shift.`;
      this.continueButton.textContent = 'Continue in Just Drive';
      this.stayButton.textContent = 'Stay on route';
    } else if (reason === 'fleet') {
      this.prompt.setAttribute('aria-label', `Road continues to ${dest}`);
      this.promptTitle.textContent = `Road continues to ${dest}.`;
      this.promptNote.textContent = `Only the vehicle you are driving crosses into ${dest}. Your parked fleet stays behind.`;
      this.continueButton.textContent = 'Continue alone';
      this.stayButton.textContent = 'Keep fleet here';
    } else {
      this.prompt.setAttribute('aria-label', `Road continues to ${dest}`);
      this.promptTitle.textContent = `Road continues to ${dest}.`;
      this.promptNote.textContent = `A room race or game is running here. Crossing into ${dest} leaves this event.`;
      this.continueButton.textContent = `Cross to ${dest}`;
      this.stayButton.textContent = 'Stay here';
    }
  }

  /** Called once per drive frame. Applies carried speed once settled at arrival pose, fades banner, and checks gates. */
  update(
    dt: number,
    vehicle: CrossingVehicleTarget,
    active: boolean,
    policy: CrossingPolicy,
    groundReady: boolean,
    canCarrySpeed = true,
  ): void {
    const crossed = this.pendingCross;
    const crossedSpeed = this.pendingCrossSpeed;
    this.pendingCross = null;
    this.pendingCrossSpeed = 0;

    if (this.navigating) return;

    if (this.pendingCarrySpeed > 0 && groundReady) {
      const carry = this.pendingCarrySpeed;
      this.pendingCarrySpeed = 0;
      if (canCarrySpeed && carry > 0.2 && matchesArrivalPose(vehicle, this.host.village, this.host.arrival)) {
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

    if (policy === 'auto') {
      if (this.activePromptCrossing) this.hidePrompt();
      if (crossed) this.beginCrossing(crossed, crossedSpeed);
      return;
    }

    // Confirmation-required policies (Mail mode, active Fleet, or active multiplayer race/game).
    const p = this.stepProbe;
    p.prevX = vehicle.x; p.prevZ = vehicle.z; p.x = vehicle.x; p.z = vehicle.z;
    p.vx = vehicle.vx; p.vz = vehicle.vz; p.heading = vehicle.heading; p.speed = vehicle.speed;
    const event = evaluateCrossing(p, this.host.village, this.crossings, policy);
    if (!event || event.kind !== 'prompt') {
      if (this.activePromptCrossing) this.hidePrompt();
      return;
    }

    if (this.dismissedCrossing === event.crossing) return;
    this.attachPrompt();
    if (this.activePromptCrossing !== event.crossing || this.activePromptReason !== event.reason || this.prompt.hidden) {
      this.activePromptCrossing = event.crossing;
      this.activePromptReason = event.reason;
      this.applyPromptCopy(event.reason, areaSignLabel(event.crossing.to).displayName);
      this.prompt.hidden = false;
    }
  }

  dispose(): void {
    this.navGen++;
    window.removeEventListener('pageshow', this.onPageShow);
    if (this.navTimer !== null) { clearTimeout(this.navTimer); this.navTimer = null; }
    if (this.maxNavTimer !== null) { clearTimeout(this.maxNavTimer); this.maxNavTimer = null; }
    this.banner.remove();
    this.prompt.remove();
  }
}
