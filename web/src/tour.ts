/**
 * Self-Driving Tour Mode runtime controller (?tour=lights).
 * Drives the player's car calmly on real roads, prefers residential streets (and decorated houses at night),
 * avoids dead ends, smoothly fades and respawns if stuck, choreographs the cinematic camera,
 * and shows a small brief radio song notice when a song starts.
 */
import * as THREE from 'three';
import { autopilot, type Input, type Vehicle } from './vehicle';
import { signalGap, type SignalHook } from './traffic-signal-rules';
import type { Roads } from './roads';
import type { Terrain } from './terrain';
import { saveButton } from './save-song';
import type { Radio } from './radio';
import type { Bounds } from './playable-bounds';
import { TourCamera } from './tour-camera';
import type { DisplayArea } from './christmas/display-schema';
import { showcaseIdsForArea } from './christmas/showcase-registry';
import {
  StuckDetector, TourPlanner, buildTourGraph,
  type Pose2D, type StuckReason, type TourBuilding, type TourConfig, type TourDriveCommand, type TourGraph,
} from './tour-rules';

export { readTour, type TourConfig } from './tour-rules';

const FADE_SEC = 0.45, TOAST_SEC = 5.5, POLL_SEC = 0.5, XMAS_DIAL = '105.3';
const CSS = 'body.tourMode>:not(#c):not(#tourFade):not(#tourRadio):not(#gameError):not(#pauseScreen):not(#tourPause){display:none!important}body.tourMode #pauseReplay,body.tourMode #pauseSettings,body.tourMode #pauseSun{display:none!important}#tourPause{position:fixed;z-index:6;top:calc(10px + var(--safe-top,env(safe-area-inset-top,0px)));right:max(10px,env(safe-area-inset-right,0px));min-width:56px;min-height:44px;padding:0 14px;border:1px solid rgba(255,255,255,.32);border-radius:999px;background:rgba(12,18,26,.68);color:#eef2f6;font:700 12px/1 var(--mono,system-ui);text-transform:uppercase;cursor:pointer;backdrop-filter:blur(6px)}#tourFade{position:fixed;inset:0;z-index:25;background:#04080e;opacity:0;pointer-events:none}#tourRadio{position:fixed;z-index:12;left:18px;bottom:18px;max-width:min(340px,calc(100vw - 60px));padding:6px 10px;border-radius:6px;background:#080e14a3;color:#eef2f6;font:12px system-ui;pointer-events:none;overflow:hidden;opacity:0;transition:opacity .6s}#tourRadio.show{opacity:1}#tourRadio button{pointer-events:auto;background:#10202c;color:#ffd292;min-height:44px;border:1px solid;border-radius:6px;margin-left:6px;cursor:pointer}#tourRadio:not(.show) button{visibility:hidden}#tourRadio b{color:#e9b65c;margin-right:6px}';
const dtStep = (dt: number) => dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;

type FadeJob = { out: boolean; alpha: number; target: Pose2D | null };

export class TourMode {
  readonly graph: TourGraph;
  readonly planner: TourPlanner;
  readonly stuck = new StuckDetector();
  readonly camera: TourCamera;
  private readonly fadeEl: HTMLDivElement;
  private readonly save = saveButton();
  private readonly radioEl: HTMLDivElement;
  private readonly dialEl: HTMLElement;
  private readonly songEl: HTMLSpanElement;
  private readonly cmd: TourDriveCommand = { throttle: 0, steer: 0, handbrake: false, targetSpeed: 0, turnaroundReady: false };
  private readonly out: Input = { throttle: 0, steer: 0, handbrake: false };
  private fade: FadeJob | null = null;
  private radio: Radio | null = null;
  private poll = 0; private rKey = ''; private toast = 0; private shown = false;
  private lx = NaN; private lz = NaN; private dist = 0; private sec = 0;
  private recs = 0; private turns = 0; private lastWhy: StuckReason | 'turnaround' | null = null;
  private curV = 0; private rd = 0; private rw = 0;

  constructor(
    readonly config: TourConfig, private readonly roads: Roads, buildings: readonly TourBuilding[],
    bounds: Bounds | null, boundsExtension: Bounds | null, isNight: boolean, decoratedIds?: ReadonlySet<number>,
    areaOrShowcase?: DisplayArea | ReadonlySet<number>,
  ) {
    const scSet = config.kind === 'showcase'
      ? (typeof areaOrShowcase === 'string' ? showcaseIdsForArea(areaOrShowcase) : areaOrShowcase)
      : undefined;
    const showcaseIds = scSet && scSet.size ? scSet : undefined;
    this.graph = buildTourGraph(roads.roads, buildings, bounds, boundsExtension, { isNight, decoratedIds, showcaseIds, preferLights: config.preferChristmas });
    this.planner = new TourPlanner(this.graph, isNight, config.preferChristmas, config.kind === 'showcase');
    this.camera = new TourCamera(config.pinnedView);
    const mk = <K extends keyof HTMLElementTagNameMap>(t: K, id?: string) => Object.assign(document.createElement(t), id ? { id } : {});
    document.body.classList.add('tourMode');
    document.head.appendChild(Object.assign(mk('style'), { textContent: CSS }));
    this.fadeEl = mk('div', 'tourFade'); this.radioEl = mk('div', 'tourRadio');
    this.dialEl = mk('b'); this.songEl = mk('span');
    this.radioEl.append(this.dialEl, this.songEl, this.save.button); document.body.append(this.fadeEl, this.radioEl);
  }

  private place(v: Vehicle, p: Pose2D): boolean {
    const ok = v.restart(p.x, p.z, p.heading);
    v.vx = v.vz = v.vy = v.speed = 0;
    this.stuck.reset(v.x, v.z); this.lx = v.x; this.lz = v.z; this.camera.snap();
    return ok;
  }

  placeStart(v: Vehicle, params: URLSearchParams): boolean {
    v.canDrift = false;
    let keep = false;
    for (const [k] of params) if (k === 'at' || k === 'driveAt' || k === 'road' || k === 'start') { keep = true; break; }
    if (keep && this.planner.attach(v.x, v.z, v.heading)) { this.stuck.reset(v.x, v.z); this.lx = v.x; this.lz = v.z; return true; }
    const p = this.planner.pickStart(0, 0, v.spec.halfWidth);
    return p ? this.place(v, p) : false;
  }

  syncRadio(radio: Radio | null, explicit: boolean): void {
    if (!radio || this.radio === radio) return;
    this.radio = radio; radio.useReception(null);
    if (this.config.preferChristmas && !explicit) radio.tuneTemporarily(XMAS_DIAL);
    radio.start();
    for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, () => radio.start(), { once: true, passive: true });
  }

  private startFade(target: Pose2D, reason: StuckReason | 'turnaround'): void {
    if (this.fade) return;
    this.fade = { out: true, alpha: 0, target }; this.lastWhy = reason;
    if (reason === 'turnaround') this.turns++; else this.recs++;
  }

  driveInput(dt: number, v: Vehicle, signals: SignalHook | null, loaded: boolean): Input {
    v.canDrift = false;
    const s = dtStep(dt), f = this.fade;
    this.curV = v.speed;
    const stopOut = () => { this.out.throttle = this.out.steer = 0; this.out.handbrake = true; return this.out; };
    if (f) {
      f.alpha = f.out ? Math.min(1, f.alpha + s / FADE_SEC) : Math.max(0, f.alpha - s / FADE_SEC);
      this.fadeEl.style.opacity = f.alpha.toFixed(3);
      if (f.out) {
        if (f.alpha >= 1 && f.target) { this.place(v, f.target); f.out = false; f.target = null; }
        return stopOut();
      }
      if (f.alpha <= 0) { this.fadeEl.style.opacity = '0'; this.fade = null; }
    }
    if (!loaded) return stopOut();
    this.sec += s;
    if (Number.isFinite(this.lx)) { const d = Math.hypot(v.x - this.lx, v.z - this.lz); if (d < 40) this.dist += d; }
    this.lx = v.x; this.lz = v.z;
    const pl = this.planner;
    if (pl.currentEdge < 0 && !pl.attach(v.x, v.z, v.heading)) return autopilot(v, this.roads, 10, r => r.kind >= 1 && r.kind <= 3 && r.halfWidth >= 2.2);
    const stop = signalGap(signals, v.x, v.z, v.heading, v.speed), sp = v.spec;
    const cmd = pl.stepControl({
      x: v.x, z: v.z, heading: v.heading, speed: v.speed, wheelbase: sp.wheelbase, halfWidth: sp.halfWidth,
      maxSteer: sp.maxSteer, gripLock: sp.gripLock, cornering: sp.cornering, surfaceName: v.surfaceName,
    }, stop, this.cmd);
    if (cmd.turnaroundReady) { const p = pl.turnaroundPose(sp.halfWidth); if (p) this.startFade(p, 'turnaround'); return stopOut(); }
    const proj = pl.currentProjection(v.x, v.z), cur = pl.currentEdge >= 0 ? this.graph.edges[pl.currentEdge] : null;
    if (proj && cur) { this.rd = proj.dist; this.rw = cur.halfWidth; }
    if (proj && cur && !this.fade) {
      const dec = this.stuck.tick(s, {
        x: v.x, z: v.z, heading: v.heading, speed: v.speed, roadDist: proj.dist, roadHalfWidth: cur.halfWidth,
        roadHeading: proj.heading, airborne: v.airborne, vehicleStuck: v.waitingForDeck,
        waitingAtSignal: Number.isFinite(stop) && stop < 22, atEdge: v.atEdge, edgeId: cur.id,
      });
      if (dec) { const p = pl.recoveryPose(sp.halfWidth, dec.escalate); if (p) this.startFade(p, dec.reason); }
    }
    this.out.throttle = cmd.throttle; this.out.steer = cmd.steer; this.out.handbrake = cmd.handbrake;
    return this.out;
  }

  updateCamera(camera: THREE.PerspectiveCamera, dt: number, v: Vehicle, eye: THREE.Object3D, terrain: Terrain): void {
    const e = this.planner.currentEdge >= 0 ? this.graph.edges[this.planner.currentEdge] : null;
    this.camera.update(camera, dt, v, eye, terrain, e?.houseCount ?? 0, e?.houseSide ?? 0);
    const s = dtStep(dt);
    if (this.toast > 0 && (this.toast = Math.max(0, this.toast - s)) === 0 && this.shown) { this.shown = false; this.radioEl.classList.remove('show'); }
    if ((this.poll -= s) > 0 || !this.radio) return;
    this.poll = POLL_SEC;
    this.save.set(this.radio.currentSong);
    const dial = this.radio.tunedDial;
    if (!dial) return;
    const st = this.radio.stationNamed(dial) ?? dial, title = document.querySelector('#radio span')?.textContent?.trim() ?? '';
    if (!title || title === 'NO SIGNAL') return;
    const key = `${st}|${title}`;
    if (key !== this.rKey) {
      this.rKey = key; this.dialEl.textContent = `♪ ${st}`; this.songEl.textContent = `· ${title}`; this.toast = TOAST_SEC;
      if (!this.shown) { this.shown = true; this.radioEl.classList.add('show'); }
    }
  }

  get stats() {
    const e = this.planner.currentEdge >= 0 ? this.graph.edges[this.planner.currentEdge] : null;
    return {
      active: true, kind: this.config.kind, distanceMetres: this.dist, elapsedSeconds: this.sec,
      recoveries: this.recs, turnarounds: this.turns, lastRecoveryReason: this.lastWhy,
      cameraShot: this.camera.shot, edgeId: this.planner.currentEdge, roadName: e?.roadName ?? null,
      houseCount: e?.houseCount ?? 0, speedKmh: this.curV * 3.6, fadeAlpha: this.fade?.alpha ?? 0,
      roadDist: this.rd, roadHalfWidth: this.rw, hasLoops: this.graph.hasLoops, radioTrack: this.rKey,
      showcaseVisited: this.planner.visitedShowcaseIds.size, showcaseTotal: this.planner.totalShowcaseIds.size,
    };
  }
}
