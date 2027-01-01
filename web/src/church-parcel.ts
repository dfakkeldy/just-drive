import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Device } from './gamepad-rules';
import type { MiniMap } from './minimap';
import type { MountainSwitchOutcome } from './mountain-hint';
import { isSideBySideId } from './mountain-hint-rules';
import type { Roads } from './roads';
import type { Terrain } from './terrain';
import type { Rig } from './vehicle-spec';
import {
  ChurchParcelState,
  OFF_SXS_HUD_LINE,
  PROMPT_TEXT,
  PROMPT_TITLE,
  buildChurchParcelRoute,
  churchParcelAddress,
  churchParcelDropWorld,
  climbStartPose,
  completionCardCopy,
  drownedCardCopy,
  parcelHudLine,
  parcelMountFor,
  parcelRouteProgress,
  pickupButtonLabel,
  recordChurchParcelBest,
  startKindForTrip,
  storeStartPose,
  syncChurchParcelTripUrl,
  tripIdForStartKind,
  type ChurchParcelRoute,
  type ChurchParcelTripId,
  type MissionCardCopy,
  type ParcelPose,
  type ParcelStartKind,
} from './church-parcel-rules';

const CSS = `
#churchParcelHud{position:fixed;left:12px;bottom:30px;z-index:4;max-width:calc(100% - 30px);box-sizing:border-box;
  padding:9px 12px;border:1px solid #8cc9bc;border-radius:5px;background:#112723e8;color:#ecf1e8;
  font:700 13px/1.35 system-ui,sans-serif;pointer-events:none}
#churchParcelHud[hidden]{display:none!important}
body:has(#settings.open) #churchParcelHud,body:has(#pauseScreen:not([hidden])) #churchParcelHud,
body:has(#bigMap:not([hidden])) #churchParcelHud,body:has(#placesPanel:not([hidden])) #churchParcelHud,
body:has(#churchParcelModal:not([hidden])) #churchParcelHud,
body.indoorOn #churchParcelHud,body.replaying #churchParcelHud{display:none!important}
body.tcOn #churchParcelHud{position:static;padding:2px 6px;max-width:100%;font-size:10px;line-height:12px}
body.tcOn #phoneStatus:has(#churchParcelHud:not([hidden])){gap:2px}
@media(orientation:portrait){body.tcOn #phoneStatus:has(#churchParcelHud:not([hidden])){max-height:none;overflow:visible}}
@media(orientation:landscape) and (max-width:650px){body.tcOn #churchParcelHud{font-size:9px;line-height:10px;padding:0 4px}}

#churchParcelPrompt{position:fixed;left:50%;bottom:32px;transform:translateX(-50%);z-index:6;
  width:min(440px,calc(100vw - 32px));box-sizing:border-box;padding:12px 14px;
  background:var(--panel-solid);border:1px solid #e5a16c;border-left:3px solid #e5a16c;border-radius:8px;
  color:var(--ink);font:13px/1.45 var(--text);box-shadow:0 8px 24px rgba(0,0,0,.45);pointer-events:auto}
#churchParcelPrompt[hidden]{display:none!important}
#churchParcelPrompt strong{display:block;margin:0 0 4px;color:#f3c499;font:700 12px/1.3 var(--mono);letter-spacing:.06em;text-transform:uppercase}
#churchParcelPrompt .parcelPromptText{margin:0 0 10px;color:var(--ink)}
#churchParcelPrompt .parcelPromptNote{margin:0 0 8px;color:#ffd9bd;font:12px/1.35 var(--mono)}
#churchParcelPrompt .parcelPromptNote[hidden]{display:none}
#churchParcelPrompt .parcelPromptActions{display:flex;gap:8px;align-items:center}
#churchParcelPrompt button{min-height:44px;border-radius:6px;font:700 12px/1.2 var(--mono);cursor:pointer;
  touch-action:manipulation;pointer-events:auto;box-sizing:border-box}
#churchParcelPrompt .parcelPromptTake{flex:1;min-width:0;padding:8px 10px;border:1px solid #e5a16c;background:#59341d;color:#fff4e8}
#churchParcelPrompt .parcelPromptDismiss{flex:none;padding:8px 10px;border:1px solid var(--line);background:transparent;color:var(--ink-dim)}
#churchParcelPrompt button:focus-visible{outline:3px solid #fff;outline-offset:2px}
body:has(#settings.open) #churchParcelPrompt,body:has(#pauseScreen:not([hidden])) #churchParcelPrompt,
body:has(#bigMap:not([hidden])) #churchParcelPrompt,body:has(#placesPanel:not([hidden])) #churchParcelPrompt,
body:has(#churchParcelModal:not([hidden])) #churchParcelPrompt,
body.indoorOn #churchParcelPrompt,body.replaying #churchParcelPrompt{display:none!important}
body:not(.tcOn):has(#doorPrompt:not([hidden])) #churchParcelPrompt,
body:not(.tcOn):has(#fleetPrompt:not([hidden])) #churchParcelPrompt{bottom:132px}
body.tcOn #churchParcelPrompt{position:static;transform:none;width:100%;max-width:100%;margin:0;padding:8px 10px;font-size:12px;line-height:1.35}
body.tcOn #phoneHint:has(#churchParcelPrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
body.tcOn #churchParcelPrompt .parcelPromptText{margin:0 0 6px}
body.tcOn #churchParcelPrompt .parcelPromptNote{margin:0 0 6px;font-size:11px}
body.tcOn #churchParcelPrompt button{min-height:44px;padding:6px 8px;font-size:11px}
body.tcOn #phoneHint:has(#churchParcelPrompt:not([hidden])) #placeArrival{display:none}
body.tcOn.compactPhone #phoneHud #phoneHint:has(#churchParcelPrompt:not([hidden])){overflow:visible;width:min(360px,calc(100% - 64px))}
@media(orientation:landscape){
  body.tcOn #phoneHint:has(#churchParcelPrompt:not([hidden])){display:flex;flex-direction:column;align-items:stretch;gap:6px}
  body.tcOn #churchParcelPrompt{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:6px 8px}
  body.tcOn #churchParcelPrompt .parcelPromptText{margin:0;flex:1 1 180px;min-width:0}
  body.tcOn #churchParcelPrompt .parcelPromptNote{margin:0;flex:1 0 100%}
  body.tcOn #churchParcelPrompt .parcelPromptActions{flex:1 1 100%;min-width:0;max-width:100%}
  body.tcOn #churchParcelPrompt .parcelPromptTake{flex:1 1 0;min-width:0;overflow-wrap:anywhere}
  body.tcOn.compactPhone #phoneHud #phoneHint:has(#churchParcelPrompt:not([hidden])){margin-left:var(--phone-lane-left,84px);width:min(520px,calc(100% - var(--phone-lane-left,84px) - var(--phone-lane-right,84px)))}
  body.tcOn.compactPhone:has(#churchParcelPrompt:not([hidden])) #phoneHud{grid-template-rows:56px auto minmax(0,1fr) 72px var(--mail-pedal-height)}
}
@media(orientation:landscape) and (max-height:319px){
  body.tcOn.compactPhone:has(#churchParcelPrompt:not([hidden])) #phoneHud{grid-template-rows:56px auto minmax(0,1fr) 64px 60px}
}

#churchParcelModal{position:fixed;inset:0;z-index:22;display:grid;place-items:center;box-sizing:border-box;
  padding:max(12px,var(--safe-top,env(safe-area-inset-top,0px))) max(12px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
  background:rgba(7,16,22,.72);color:#eef2f6;font:15px/1.5 system-ui,sans-serif;touch-action:none;overscroll-behavior:contain}
#churchParcelModal[hidden]{display:none!important}
#churchParcelCard{box-sizing:border-box;width:min(100%,480px);max-height:100%;overflow:auto;touch-action:pan-y;
  background:rgba(12,20,28,.96);border:1px solid #69747c;border-top:4px solid #d0632e;border-radius:10px;
  padding:22px;box-shadow:0 12px 60px rgba(0,0,0,.55)}
#churchParcelCard .parcelTag{text-transform:uppercase;letter-spacing:.14em;font:700 11px ui-monospace,Menlo,monospace;color:#e5a16c;margin:0 0 10px}
#churchParcelCard h2{font-size:26px;line-height:1.15;margin:0 0 14px;color:#eef2f6}
#churchParcelCard p{margin:8px 0;color:#cbd2d8}
#churchParcelActions{display:grid;gap:10px;margin-top:18px}
#churchParcelActions button{min-height:52px;width:100%;border:1px solid #9ba6ae;border-radius:7px;
  background:#253440;color:#fff;font:700 15px system-ui,sans-serif;padding:10px 14px;cursor:pointer}
#churchParcelActions button:first-child{background:#ad4d23}
#churchParcelActions button:focus-visible{outline:3px solid #fff;outline-offset:2px}
@media(max-height:440px){#churchParcelCard{padding:12px 16px}#churchParcelCard h2{font-size:20px;margin-bottom:8px}#churchParcelCard p{margin:4px 0;font-size:13px}#churchParcelActions{margin-top:10px;grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

/** One-draw merged cardboard parcel with twine bands and a blank shipping tag (no logos or text). */
function createParcelMesh(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number) => {
    const raw = new THREE.BoxGeometry(w, h, d);
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (g !== raw) raw.dispose();
    g.deleteAttribute('uv');
    g.translate(x, y, z);
    const c = new THREE.Color(hex);
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  // Brown kraft box resting at y = 0 (size 0.56 x 0.36 x 0.42 m).
  addBox(0.56, 0.36, 0.42, 0, 0.18, 0, 0xb68652);
  // Packing tape seam along the lid.
  addBox(0.565, 0.012, 0.065, 0, 0.362, 0, 0xd4b180);
  // Twine straps crossed over the box so it reads clearly from chase camera on the SxS rack.
  addBox(0.575, 0.372, 0.024, 0, 0.18, 0, 0xede2cb);
  addBox(0.024, 0.372, 0.435, 0, 0.18, 0, 0xede2cb);
  // Plain white parcel tag on top (no text or marks).
  addBox(0.18, 0.008, 0.13, 0.14, 0.366, -0.09, 0xf2f0e8);

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Church parcel mesh merge failed');
  merged.normalizeNormals();
  const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'Church parcel';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface ChurchParcelVehicle {
  x: number;
  z: number;
  speed: number;
  vy: number;
  airborne: boolean;
  sunk: number;
  surfaceName?: string;
}

export interface ChurchParcelHost {
  readonly roads: Pick<Roads, 'roads'>;
  readonly terrain: Pick<Terrain, 'heightAt'>;
  readonly scene: THREE.Scene;
  readonly village: readonly [number, number];
  readonly miniMap: MiniMap | null;
  readonly bare: boolean;
  readonly mailMode: boolean;
  readonly isFleet?: () => boolean;
  readonly pause: (paused: boolean) => void;
  readonly currentRig: () => Rig;
  readonly currentRideKind: () => string;
  readonly switchToSxs: (onSettled?: (ok: boolean, reason?: string) => void) => MountainSwitchOutcome;
  readonly placeAt: (pose: ParcelPose) => boolean;
  readonly navigate?: (href: string) => void;
  readonly clearMountainHint?: () => void;
}

/**
 * Side-by-side parcel mission from the Judique store up River Denys Road to River Denys Mountain church.
 * Lazy-loaded in Judique only. Creates zero extra scene meshes while idle.
 */
export class ChurchParcelMission {
  readonly route: ChurchParcelRoute;
  readonly state: ChurchParcelState;
  readonly hud = document.createElement('div');
  readonly prompt = document.createElement('aside');
  readonly modal = document.createElement('div');
  private readonly styleEl = document.createElement('style');
  private readonly note = document.createElement('p');
  private readonly takeButton = document.createElement('button');
  private readonly dismissButton = document.createElement('button');
  private parcelMesh: THREE.Mesh | null = null;
  private deliveredMesh: THREE.Mesh | null = null;
  private mountedRig: Rig | null = null;
  private mountedKind = '';
  private deliveredPlaced = false;
  private hudTimer = 1;
  private lastHudText = '';
  private lastButtonLabel = '';
  private canAccept = false;
  private pending = false;
  private pendingGen = 0;
  private disposed = false;
  private modalRestore: HTMLElement | null = null;
  private modalInert: { node: HTMLElement; was: boolean }[] = [];
  private readonly onDocumentFocusIn = (ev: FocusEvent) => {
    if (this.modalBusy && ev.target instanceof Node && !this.modal.contains(ev.target)) {
      this.modal.querySelector('button')?.focus();
    }
  };

  constructor(private readonly host: ChurchParcelHost) {
    this.route = buildChurchParcelRoute(host.roads.roads, host.village);
    this.state = new ChurchParcelState(host.village);

    this.styleEl.textContent = CSS;
    document.head.appendChild(this.styleEl);

    this.hud.id = 'churchParcelHud';
    this.hud.hidden = true;
    this.hud.setAttribute('role', 'status');

    this.prompt.id = 'churchParcelPrompt';
    this.prompt.hidden = true;
    this.prompt.setAttribute('role', 'status');
    this.prompt.setAttribute('aria-live', 'polite');

    const title = document.createElement('strong');
    title.textContent = PROMPT_TITLE;
    const text = document.createElement('p');
    text.className = 'parcelPromptText';
    text.textContent = PROMPT_TEXT;
    this.note.className = 'parcelPromptNote';
    this.note.hidden = true;

    const actions = document.createElement('div');
    actions.className = 'parcelPromptActions';
    this.takeButton.id = 'churchParcelTake';
    this.takeButton.className = 'parcelPromptTake';
    this.takeButton.type = 'button';
    this.takeButton.textContent = pickupButtonLabel(false, 'touch');
    this.takeButton.addEventListener('click', () => {
      this.acceptPickup();
      this.takeButton.blur();
    });

    this.dismissButton.id = 'churchParcelDismiss';
    this.dismissButton.className = 'parcelPromptDismiss';
    this.dismissButton.type = 'button';
    this.dismissButton.textContent = 'Not now';
    this.dismissButton.addEventListener('click', () => {
      this.dismissPickup();
      this.dismissButton.blur();
    });

    actions.append(this.takeButton, this.dismissButton);
    this.prompt.append(title, text, this.note, actions);
    for (const name of ['pointerdown', 'pointerup', 'pointermove', 'dblclick']) {
      this.prompt.addEventListener(name, ev => {
        ev.stopPropagation();
        if (name === 'dblclick') ev.preventDefault();
      });
    }

    this.modal.id = 'churchParcelModal';
    this.modal.hidden = true;
    this.modal.setAttribute('role', 'dialog');
    this.modal.setAttribute('aria-modal', 'true');
    this.modal.setAttribute('aria-labelledby', 'churchParcelTitle');
    for (const name of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel']) {
      this.modal.addEventListener(name, ev => ev.stopPropagation());
    }
    this.modal.addEventListener('keydown', ev => {
      ev.stopPropagation();
      // Escape always dismisses safely (same as controller Back: never teleports the player).
      if (ev.code === 'Escape') {
        ev.preventDefault();
        this.closeModal();
        return;
      }
      if (ev.code !== 'Tab') return;
      const buttons = [...this.modal.querySelectorAll<HTMLButtonElement>('button')].filter(b => !b.hidden && !b.disabled);
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      ev.preventDefault();
      buttons[i < 0 ? (ev.shiftKey ? buttons.length - 1 : 0) : (i + (ev.shiftKey ? buttons.length - 1 : 1)) % buttons.length]?.focus();
    });
    document.addEventListener('focusin', this.onDocumentFocusIn);

    document.body.append(this.hud, this.modal);
    this.attachDom();
  }

  get active(): boolean { return this.state.phase === 'active'; }
  get modalBusy(): boolean { return !this.modal.hidden; }
  get promptVisible(): boolean { return this.state.pickupPrompt && !this.prompt.hidden; }
  get startPose(): ParcelPose { return storeStartPose(this.host.village); }
  get climbPose(): ParcelPose { return climbStartPose(this.host.village); }
  /** For dev inspection and tests. */
  get carriedMesh(): THREE.Mesh | null { return this.parcelMesh; }
  get droppedMesh(): THREE.Mesh | null { return this.deliveredMesh; }

  poseForTrip(trip: ChurchParcelTripId): ParcelPose {
    return trip === 'church-parcel-climb' ? this.climbPose : this.startPose;
  }

  private attachDom(): void {
    const tc = document.body.classList.contains('tcOn');
    const hudHost = tc ? document.getElementById('phoneStatus') : document.body;
    if (hudHost && this.hud.parentElement !== hudHost) hudHost.appendChild(this.hud);
    const promptHost = tc ? (document.getElementById('phoneHint') ?? document.body) : document.body;
    if (promptHost && this.prompt.parentElement !== promptHost) promptHost.appendChild(this.prompt);
  }

  /** Attach the parcel mesh strictly to a side-by-side rig; never move it onto a truck or bike. */
  private ensureParcelAttached(): void {
    const kind = this.host.currentRideKind();
    if (!isSideBySideId(kind)) return;
    const rig = this.host.currentRig();
    if (!this.parcelMesh) this.parcelMesh = createParcelMesh();
    if (this.mountedRig !== rig || this.mountedKind !== kind || this.parcelMesh.parent !== rig.body) {
      this.parcelMesh.removeFromParent();
      const mount = parcelMountFor(kind);
      this.parcelMesh.position.set(mount.x, mount.y, mount.z);
      this.parcelMesh.rotation.set(0, 0.08, 0);
      rig.body.add(this.parcelMesh);
      this.mountedRig = rig;
      this.mountedKind = kind;
    }
    this.parcelMesh.visible = true;
  }

  private detachCarriedParcel(): void {
    if (this.parcelMesh) {
      this.parcelMesh.visible = false;
      this.parcelMesh.removeFromParent();
    }
    this.mountedRig = null;
    this.mountedKind = '';
  }

  private showDeliveredParcel(): void {
    if (!this.deliveredMesh) {
      this.deliveredMesh = createParcelMesh();
      this.deliveredMesh.name = 'Delivered church parcel';
    }
    if (this.deliveredMesh.parent !== this.host.scene) this.host.scene.add(this.deliveredMesh);
    this.deliveredPlaced = false;
    this.placeDeliveredParcel();
  }

  private placeDeliveredParcel(): void {
    if (!this.deliveredMesh || this.deliveredPlaced) return;
    const spot = churchParcelDropWorld(this.host.village);
    const y = this.host.terrain.heightAt(spot.x, spot.z);
    if (y === null) {
      this.deliveredMesh.visible = false;
      return;
    }
    this.deliveredMesh.position.set(spot.x, y, spot.z);
    this.deliveredMesh.rotation.set(0, -297.65 * Math.PI / 180 + 0.16, 0);
    this.deliveredMesh.visible = true;
    this.deliveredPlaced = true;
  }

  private clearDeliveredParcel(): void {
    if (this.deliveredMesh) {
      this.deliveredMesh.visible = false;
      this.deliveredMesh.removeFromParent();
    }
    this.deliveredPlaced = false;
  }

  private openModal(copy: MissionCardCopy, onPrimary: () => void, onSecondary: () => void): void {
    if (!this.modalBusy) {
      this.modalRestore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.modalInert = [...document.body.children]
        .filter((n): n is HTMLElement => n instanceof HTMLElement && n !== this.modal && n.tagName !== 'SCRIPT' && n.tagName !== 'STYLE')
        .map(node => ({ node, was: node.inert }));
      for (const item of this.modalInert) item.node.inert = true;
    }
    this.host.pause(true);
    this.modal.replaceChildren();
    const card = document.createElement('section');
    card.id = 'churchParcelCard';
    const tag = Object.assign(document.createElement('p'), { className: 'parcelTag', textContent: copy.tag });
    const heading = Object.assign(document.createElement('h2'), { id: 'churchParcelTitle', textContent: copy.title });
    card.append(tag, heading);
    for (const line of copy.lines) card.appendChild(Object.assign(document.createElement('p'), { textContent: line }));
    const actions = document.createElement('div');
    actions.id = 'churchParcelActions';
    const primary = Object.assign(document.createElement('button'), { type: 'button', id: 'churchParcelPrimary', textContent: copy.primary });
    primary.addEventListener('click', () => { this.closeModal(); onPrimary(); });
    const secondary = Object.assign(document.createElement('button'), { type: 'button', id: 'churchParcelSecondary', textContent: copy.secondary });
    secondary.addEventListener('click', () => { this.closeModal(); onSecondary(); });
    actions.append(primary, secondary);
    card.appendChild(actions);
    this.modal.appendChild(card);
    this.modal.hidden = false;
    primary.focus();
  }

  /** Close any open mission card safely (Escape and controller B both dismiss without teleporting). */
  closeModal(): void {
    if (!this.modalBusy) return;
    this.modal.hidden = true;
    const active = document.activeElement;
    if (active instanceof HTMLElement && this.modal.contains(active)) active.blur();
    for (const item of this.modalInert) item.node.inert = item.was;
    this.modalInert = [];
    if (this.state.phase !== 'active') this.state.cancel();
    this.host.pause(false);
    if (this.modalRestore?.isConnected && !this.modal.contains(this.modalRestore)) this.modalRestore.focus();
    this.modalRestore = null;
  }

  /** Begin carrying the parcel right now (requires a side-by-side). */
  beginCarry(startKind: ParcelStartKind = 'store', recordable = true): boolean {
    if (this.disposed || !isSideBySideId(this.host.currentRideKind())) return false;
    this.closeModal();
    this.pending = false;
    this.pendingGen++;
    this.clearDeliveredParcel();
    this.state.start(startKind, recordable);
    this.note.hidden = true;
    this.note.textContent = '';
    this.prompt.hidden = true;
    this.hudTimer = 1;
    this.ensureParcelAttached();
    this.host.clearMountainHint?.();
    this.host.miniMap?.setRoute(this.route.points, this.route.destination);
    syncChurchParcelTripUrl(tripIdForStartKind(startKind), this.host.currentRideKind(), recordable);
    return true;
  }

  /** Exclude an active run from local best-time records after a mid-run reposition (e.g. Start where I am). */
  markUnrecordable(): void {
    this.state.markUnrecordable();
  }

  /** Smash scenery during a run: see ChurchParcelState. */
  watchSmash(dt: number, invincible: boolean, ploughing: boolean): void {
    this.state.watchSmash(dt, invincible, ploughing);
  }

  /**
   * Start a fresh mission from the Judique store (or climb start) when already driving a solo side-by-side.
   * Returns false for fleets (where a place jump re-selects the pickup) or non-SxS rides so callers fall back to URL navigation.
   */
  startFrom(trip: ChurchParcelTripId = 'church-parcel'): boolean {
    if (this.disposed || this.host.isFleet?.() || !isSideBySideId(this.host.currentRideKind())) return false;
    const pose = this.poseForTrip(trip);
    const placed = this.host.placeAt(pose);
    if (!placed || !isSideBySideId(this.host.currentRideKind())) return false;
    return this.beginCarry(startKindForTrip(trip), true);
  }

  private retryFromStore(): void {
    if (this.startFrom('church-parcel')) return;
    const href = churchParcelAddress('church-parcel', this.host.mailMode ? 'mail' : 'explore');
    if (this.host.navigate) this.host.navigate(href);
    else if (typeof location !== 'undefined') location.href = href;
  }

  dismissPickup(): void {
    this.pending = false;
    this.pendingGen++;
    this.state.dismissPickup();
    this.note.hidden = true;
    this.note.textContent = '';
    this.prompt.hidden = true;
  }

  /** Accept the store counter pickup prompt (button, Enter, or gamepad Y/Triangle). */
  acceptPickup(): boolean {
    if (this.disposed || !this.state.pickupPrompt || !this.canAccept || this.pending) return false;
    if (isSideBySideId(this.host.currentRideKind())) {
      return this.beginCarry('store', true);
    }
    const gen = ++this.pendingGen;
    let outcome: MountainSwitchOutcome;
    try {
      outcome = this.host.switchToSxs((ok, reason) => {
        if (this.disposed || gen !== this.pendingGen) return;
        this.pending = false;
        if (ok && isSideBySideId(this.host.currentRideKind())) {
          this.beginCarry('store', true);
          return;
        }
        this.note.textContent = reason || 'Could not switch right now';
        this.note.hidden = false;
        this.prompt.hidden = false;
      });
    } catch {
      outcome = { ok: false, reason: 'Could not switch right now' };
    }
    const ok = typeof outcome === 'boolean' ? outcome : outcome.ok;
    const pending = typeof outcome === 'object' && !!outcome.pending;
    if (ok && pending) {
      this.pending = true;
      this.prompt.hidden = true;
      return true;
    }
    if (ok && isSideBySideId(this.host.currentRideKind())) {
      return this.beginCarry('store', true);
    }
    const reason = typeof outcome === 'object' && outcome.reason ? outcome.reason : 'Could not switch right now';
    this.note.textContent = reason;
    this.note.hidden = false;
    return false;
  }

  reset(): void {
    this.closeModal();
    this.pending = false;
    this.pendingGen++;
    this.state.cancel();
    this.detachCarriedParcel();
    this.clearDeliveredParcel();
    this.hud.hidden = true;
    this.prompt.hidden = true;
    this.note.hidden = true;
    this.note.textContent = '';
    this.lastHudText = '';
    this.host.miniMap?.setRoute([], null);
    syncChurchParcelTripUrl(null);
  }

  update(dt: number, vehicle: ChurchParcelVehicle, rideKind: string, active: boolean, device: Device, suppressPrompt = false): void {
    if (this.disposed) return;
    this.attachDom();
    this.canAccept = active && !this.modalBusy;

    if (this.deliveredMesh && !this.deliveredPlaced) this.placeDeliveredParcel();

    const event = this.state.update(dt, {
      x: vehicle.x,
      z: vehicle.z,
      speed: vehicle.speed,
      vy: vehicle.vy,
      airborne: vehicle.airborne,
      sunk: vehicle.sunk,
      rideKind,
      active: this.canAccept,
      surfaceName: vehicle.surfaceName,
    });

    if (event.kind === 'delivered') {
      this.detachCarriedParcel();
      this.showDeliveredParcel();
      this.hud.hidden = true;
      this.host.miniMap?.setRoute([], null);
      syncChurchParcelTripUrl(null);
      const recordable = this.state.recordable;
      const recorded = recordable ? recordChurchParcelBest(this.state.elapsed, this.state.startKind) : null;
      const copy = completionCardCopy(
        this.state.tier,
        this.state.elapsed,
        recorded?.best ?? null,
        recorded?.isNewBest ?? false,
        recordable,
      );
      if (!this.host.bare) {
        this.openModal(
          copy,
          () => { this.state.cancel(); },
          () => { this.retryFromStore(); },
        );
      }
      return;
    }

    if (event.kind === 'drowned') {
      this.detachCarriedParcel();
      this.hud.hidden = true;
      this.host.miniMap?.setRoute([], null);
      syncChurchParcelTripUrl(null);
      const copy = drownedCardCopy();
      if (!this.host.bare) {
        this.openModal(
          copy,
          () => { this.retryFromStore(); },
          () => { this.state.cancel(); },
        );
      }
      return;
    }

    // Store pickup prompt visibility and button copy.
    const showPrompt = !this.host.bare && !suppressPrompt && this.state.pickupPrompt && this.canAccept && !this.pending;
    if (this.prompt.hidden !== !showPrompt) this.prompt.hidden = !showPrompt;
    if (showPrompt) {
      const label = pickupButtonLabel(isSideBySideId(rideKind), device);
      if (label !== this.lastButtonLabel) {
        this.lastButtonLabel = label;
        this.takeButton.textContent = label;
      }
    }

    // Active mission HUD and 3D parcel attachment.
    if (this.state.phase !== 'active') {
      if (!this.hud.hidden) this.hud.hidden = true;
      return;
    }

    const onSxs = isSideBySideId(rideKind);
    if (onSxs) this.ensureParcelAttached();
    const showHud = !this.host.bare && this.canAccept;
    if (this.hud.hidden !== !showHud) this.hud.hidden = !showHud;
    this.hudTimer += dt;
    if (this.hudTimer < 0.25) return;
    this.hudTimer = 0;

    const progress = parcelRouteProgress(this.route, vehicle.x, vehicle.z);
    const text = onSxs
      ? parcelHudLine(this.route, progress, this.state.elapsed, this.state.tier)
      : OFF_SXS_HUD_LINE;
    if (text !== this.lastHudText) {
      this.lastHudText = text;
      this.hud.textContent = text;
    }
    this.hud.dataset.remaining = String(Math.round(progress.remaining));
    this.hud.dataset.tier = this.state.tier;
  }

  dispose(): void {
    this.disposed = true;
    this.pending = false;
    this.pendingGen++;
    this.closeModal();
    this.state.cancel();
    this.detachCarriedParcel();
    this.clearDeliveredParcel();
    this.host.miniMap?.setRoute([], null);
    this.parcelMesh?.geometry.dispose();
    (this.parcelMesh?.material as THREE.Material | undefined)?.dispose();
    this.deliveredMesh?.geometry.dispose();
    (this.deliveredMesh?.material as THREE.Material | undefined)?.dispose();
    this.parcelMesh = null;
    this.deliveredMesh = null;
    document.removeEventListener('focusin', this.onDocumentFocusIn);
    this.styleEl.remove();
    this.hud.remove();
    this.prompt.remove();
    this.modal.remove();
  }
}
