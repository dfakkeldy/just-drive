// Lazy-loaded 3D drive-in cinema, HTML5 video screen player and touch/keyboard/gamepad UI.
// Loaded via dynamic import() ONLY when the player comes within DRIVE_IN_BUILD_RANGE of a drive-in site.
// Built with ordinary game materials (MeshLambertMaterial + plain vertex colors, texture maps for signs/screen,
// untoned MeshBasicMaterial for dusk bulbs & screen) so art styles (#1952) cover the site automatically.
// Follows iPhone Safari rules: playsinline + webkit-playsinline, muted fallback + one-tap sound for loop mode.

import * as THREE from 'three';
import { saveButton } from './save-song';
import { untoned } from './finish-shaders';
import {
  DRIVE_IN_BUILD_RANGE,
  DRIVE_IN_LEAVE_RANGE,
  DRIVE_IN_LOT,
  driveInCameraPose,
  driveInClockAt,
  driveInDistance,
  driveInLocalToWorld,
  driveInLoopPlaylist,
  driveInRadioLabel,
  driveInWorldToLocal,
  inDriveInLot,
  readDriveInFilms,
  type DriveInBrand,
  type DriveInFilm,
  type DriveInSiteSpec,
} from './drive-in-rules';
import type { DriveInSite } from './drive-in-site';
import type { Device } from './gamepad-rules';
import type { Terrain } from './terrain';
import { Mesher, type RGB } from './yard-kit';

// Film IDs and music filenames have separate manifests. The video uses the second take.
const soundtracks = new Map([
  ['word-is-bond', 'word-is-bond.mp3'],
  ['put-it-in-writing', 'put-it-in-writing-2.mp3'],
  ['the-tide-in-the-mine', 'the-tide-in-the-mine.mp3'],
  ['where-two-rivers-meet-beat', 'where-two-rivers-meet-beat.mp3'],
  ['the-train-came-over-on-a-boat', 'the-train-came-over-on-a-boat.mp3'],
]);

const CSS = `
.driveInPanel{
  position:fixed;left:50%;bottom:max(26px,env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:12;
  width:min(880px,calc(100vw - 20px));box-sizing:border-box;padding:10px 12px;
  background:rgba(11,20,28,.92);border:1px solid #d4a664;border-radius:10px;
  color:var(--ink,#eef2f6);font:13px/1.35 var(--text,system-ui,sans-serif);
  box-shadow:0 10px 28px rgba(0,0,0,.55);pointer-events:auto;
}
body:has(.driveInPanel:not([hidden])) #placeArrival{display:none!important}
.driveInPanel[hidden]{display:none!important}
.driveInPanel .diHead{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap}
.driveInPanel .diTitle{font:700 12px/1.2 var(--mono,ui-monospace,monospace);letter-spacing:.07em;text-transform:uppercase;color:#f2c97d}
.driveInPanel .diStatus{font:12px/1.3 var(--mono,ui-monospace,monospace);color:var(--ink-dim,#b9c3cc);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.driveInPanel .diFilms{display:flex;gap:6px;flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;margin-bottom:8px;padding-bottom:2px}
.driveInPanel .diControls{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.driveInPanel button{
  min-height:44px;padding:6px 12px;border-radius:6px;cursor:pointer;touch-action:manipulation;
  font:700 12px/1.2 var(--mono,ui-monospace,monospace);color:var(--ink,#eef2f6);
  background:#1c2d3a;border:1px solid rgba(238,242,246,.28);box-sizing:border-box;
}
.driveInPanel button.diFilm{flex:1 0 150px;max-width:220px;text-align:left;font-family:var(--text,system-ui,sans-serif);font-weight:600;background:#162430}
.driveInPanel button.diFilm small{display:block;font-weight:400;font-size:11px;color:var(--ink-dim,#b9c3cc);margin-top:2px}
.driveInPanel button.diFilm.selected{border-color:#f2c97d;background:#2f291c;color:#fff6e2}
.driveInPanel button.diPrimary{background:#8b471e;border-color:#f2c97d;color:#fff8ee}
.driveInPanel button.diSound{background:#9b2c20;border-color:#ffd099;color:#fff}
.driveInPanel button:disabled{opacity:.45;cursor:default}
.driveInPanel button:focus-visible{outline:3px solid #fff;outline-offset:2px}
body:has(#settings.open) .driveInPanel,body:has(#pauseScreen:not([hidden])) .driveInPanel,
body:has(#bigMap:not([hidden])) .driveInPanel,body:has(#placesPanel:not([hidden])) .driveInPanel,
body.indoorOn .driveInPanel,body.replaying .driveInPanel,body.bullPaintOn .driveInPanel{display:none!important}
/* Screen View hides driving clutter so the big screen fills desktop and phone cleanly without leaving the world. */
body.driveInView :is(#hud,#shiftHud,#stopHint,#mailScore,#mailButton,#cameraButton,#endShift,#photoTag,#gear,#placesButton,#bigMapButton,#placeArrival,#droneButton,#phoneHud,#pauseButton,#savePictureButton,#savePictureStatus,#miniMap,#relief,#roadConditionHud,#radio,#credit,#mpCards){display:none!important}
body.tcOn:not(.driveInView) .driveInPanel{
  bottom:auto;top:calc(62px + var(--phone-top-gap,6px) + var(--safe-top,env(safe-area-inset-top,0px)));
  padding:8px 10px;
}
body.tcOn:not(.driveInView) .driveInPanel .diFilms{display:none}
/* A phone's film controls sit where a room shows its countdown and final scores: those come first. */
body.tcOn:not(.driveInView):has(:is(.roomCountdown,#gameResults):not([hidden])) .driveInPanel{display:none!important}
body.tcOn.driveInView .driveInPanel{
  bottom:max(10px,env(safe-area-inset-bottom,0px));top:auto;padding:8px 10px;
}
body.tcOn.driveInView .driveInPanel .diFilms{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:2px}
body.tcOn.driveInView .driveInPanel button.diFilm{flex:0 0 auto;min-width:142px;max-width:210px}
@media(orientation:landscape) and (max-height:460px){
  body.tcOn.driveInView .driveInPanel{padding:6px 8px}
  body.tcOn.driveInView .driveInPanel .diHead{margin-bottom:4px}
  body.tcOn.driveInView .driveInPanel .diFilms{margin-bottom:4px}
  body.tcOn.driveInView .driveInPanel button{min-height:40px;padding:4px 10px}
}
`;

const rgb = (hex: number): RGB => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

const PALETTE = {
  cream: rgb(0xe7dec8),
  trimGreen: rgb(0x284738),
  sageWall: rgb(0x55705e),
  barnRed: rgb(0x9a362a),
  charcoal: rgb(0x252b31),
  steel: rgb(0x6d757c),
  speaker: rgb(0x9ca4aa),
  timber: rgb(0x7c5e42),
  fencePost: rgb(0x634b35),
  roofDark: rgb(0x3a3f44),
  counter: rgb(0xcabca0),
  bulb: rgb(0xffd27a),
};

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function makeStandbyTexture(siteName: string, isLoop: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e1926';
  ctx.fillRect(0, 0, 640, 360);
  // Crisp double retro cinema frame
  ctx.strokeStyle = '#e4be73';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 600, 320);
  ctx.strokeStyle = '#b45334';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 32, 576, 296);
  // Subtle star dots
  ctx.fillStyle = '#f8e6b4';
  for (const [sx, sy, sr] of [[80, 76, 3], [560, 76, 3], [120, 286, 2.5], [520, 286, 2.5], [320, 72, 4.5]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5e7c8';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(siteName.toUpperCase(), 320, 152);
  ctx.fillStyle = '#e4be73';
  ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
  ctx.fillText(isLoop ? '24/7 MUSIC VIDEO LOOP' : 'MUSIC VIDEOS ON DEMAND', 320, 204);
  ctx.fillStyle = '#a8c0cf';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(isLoop ? 'Drive up to tune in automatically' : 'Pull into a row and pick a film to play', 320, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

function makeMarqueeTexture(siteName: string, isLoop: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 224;
  const ctx = canvas.getContext('2d')!;
  // Cream retro marquee board
  ctx.fillStyle = '#f3ebd5';
  ctx.fillRect(0, 0, 512, 224);
  // Barn-red header stripe
  ctx.fillStyle = '#9a362a';
  ctx.fillRect(0, 0, 512, 74);
  ctx.strokeStyle = '#252b31';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 218);
  // Letterboard track lines
  ctx.strokeStyle = 'rgba(37,43,49,0.22)';
  ctx.lineWidth = 2;
  for (const y of [118, 162, 200]) {
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(494, y);
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6e4';
  ctx.font = 'bold 27px Georgia, serif';
  ctx.fillText(siteName.toUpperCase(), 256, 48);
  ctx.fillStyle = '#1e262e';
  ctx.font = 'bold 24px ui-monospace, Menlo, monospace';
  ctx.fillText('TONIGHT: MUSIC VIDEOS', 256, 112);
  ctx.fillStyle = '#8e2f23';
  ctx.font = 'bold 22px ui-monospace, Menlo, monospace';
  ctx.fillText(isLoop ? '24/7 LOOP' : 'ON DEMAND', 256, 155);
  ctx.fillStyle = '#284738';
  ctx.font = 'bold 18px ui-monospace, Menlo, monospace';
  ctx.fillText(isLoop ? 'AUTO-TUNE RADIO' : 'PULL IN & PARK', 256, 193);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

export interface DriveInOptions {
  readonly site: DriveInSite;
  readonly terrain: Terrain;
  readonly brand: DriveInBrand;
  readonly videoBase: string;
  readonly night: boolean;
  readonly onPlaybackChange: (playing: boolean) => void;
  readonly onExternalTune?: (tune: { dial: string; name: string; title: string; song?: string } | null, onClick?: () => void) => void;
  readonly onExitScreenView?: () => void;
}

export class DriveIn {
  readonly group = new THREE.Group();
  readonly spec: DriveInSiteSpec;
  private readonly site: DriveInSite;
  private readonly terrain: Terrain;
  private readonly brand: DriveInBrand;
  private readonly videoBase: string;
  private readonly isLoop: boolean;
  private readonly onPlaybackChange: (playing: boolean) => void;
  private readonly onExternalTune?: (tune: { dial: string; name: string; title: string; song?: string } | null, onClick?: () => void) => void;
  private readonly onExitScreenView?: () => void;

  // 3D components (compact static meshes when in range; 0 draws when hidden)
  private readonly staticMesh: THREE.Mesh;
  private readonly windowMat: THREE.MeshLambertMaterial;
  private readonly windowMesh: THREE.Mesh;
  private readonly bulbMat: THREE.MeshBasicMaterial;
  private readonly bulbMesh: THREE.Mesh;
  private readonly screenMat: THREE.MeshBasicMaterial;
  private readonly screenMesh: THREE.Mesh;
  private readonly standbyTex: THREE.CanvasTexture;
  private readonly marqueeTex: THREE.CanvasTexture;
  private readonly marqueeGeo: THREE.PlaneGeometry;
  private readonly marqueeMat: THREE.MeshBasicMaterial;
  private readonly groundedProps: Array<{ obj: THREE.Object3D; u: number; v: number; fallbackDy: number }> = [];
  private videoTex: THREE.VideoTexture | null = null;
  private groundY = 0;
  private stamp = '';
  private duskLevel = 0;

  // Video & film catalogue state
  private readonly video: HTMLVideoElement;
  private films: DriveInFilm[] = [];
  private manifestState: 'idle' | 'loading' | 'ready' | 'empty' = 'idle';
  private selectedIndex = 0;
  private activeIndex = -1;
  private isPlaying = false;
  private stoppingInternally = false;
  private playToken = 0;
  private needsSoundTap = false;
  private inView = false;
  private lastInLot = false;
  private userStopped = false;
  private loopBlocked = false;
  private ownsRadioTune = false;
  private pendingSeekAt = 0;
  private pendingSeekToken = -1;
  private statusOverride = '';

  // UI elements
  private readonly panel = document.createElement('section');
  private readonly save = saveButton();
  private readonly titleEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly filmsEl: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly stopBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly viewBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly onVisibility: () => void;

  constructor(opts: DriveInOptions) {
    this.site = opts.site;
    this.spec = opts.site.spec;
    this.terrain = opts.terrain;
    this.brand = opts.brand;
    this.videoBase = opts.videoBase.replace(/\/+$/, '');
    this.isLoop = opts.site.spec.playback === 'loop';
    this.onPlaybackChange = opts.onPlaybackChange;
    this.onExternalTune = opts.onExternalTune;
    this.onExitScreenView = opts.onExitScreenView;

    this.group.name = `Drive-In: ${this.spec.name}`;
    const cx = this.spec.centerE - this.site.village[0];
    const cz = this.site.village[1] - this.spec.centerN;
    this.group.position.set(cx, 0, cz);
    // Local +z faces -in (toward highway & rows); local -z faces +in (into lot toward screen); local +x is +u.
    this.group.rotation.y = Math.atan2(-this.spec.inE, this.spec.inN);
    this.group.visible = false;

    const { staticGeo, windowGeo, bulbGeo } = this.buildGeometry();
    const staticMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.staticMesh = new THREE.Mesh(staticGeo, staticMat);
    this.staticMesh.castShadow = false;
    this.staticMesh.receiveShadow = true;
    this.group.add(this.staticMesh);

    this.windowMat = new THREE.MeshLambertMaterial({
      color: 0x263544,
      emissive: new THREE.Color(0xffbd64),
      emissiveIntensity: opts.night ? 1.35 : 0.08,
    });
    this.windowMesh = new THREE.Mesh(windowGeo, this.windowMat);
    this.group.add(this.windowMesh);

    this.bulbMat = untoned(new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }));
    this.bulbMesh = new THREE.Mesh(bulbGeo, this.bulbMat);
    this.group.add(this.bulbMesh);

    // Big 16:9 cinema screen facing +z_local (toward parking rows & highway)
    const screenDy = this.localDy(DRIVE_IN_LOT.screenV);
    this.standbyTex = makeStandbyTexture(this.spec.name, this.isLoop);
    this.screenMat = untoned(new THREE.MeshBasicMaterial({ map: this.standbyTex, toneMapped: false }));
    this.screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(DRIVE_IN_LOT.screenWidth, DRIVE_IN_LOT.screenHeight),
      this.screenMat,
    );
    this.screenMesh.position.set(0, screenDy + DRIVE_IN_LOT.screenCenterY, -(DRIVE_IN_LOT.screenV - 0.56));
    this.group.add(this.screenMesh);

    // Roadside props (ticket booth, marquee, entrance/exit gate posts) sit off the graded pad near the highway,
    // so each snaps to terrain.meshHeightAt when fine tiles arrive and carries a buried footing below grade.
    this.marqueeTex = makeMarqueeTexture(this.spec.name, this.isLoop);
    this.marqueeMat = new THREE.MeshBasicMaterial({ map: this.marqueeTex });
    this.marqueeGeo = new THREE.PlaneGeometry(6.6, 2.8);
    this.buildRoadsideProps(staticMat);

    // Offscreen attached HTML5 <video> element (strict iOS Safari inline playback compatibility)
    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    this.video.crossOrigin = 'anonymous';
    this.video.preload = 'none';
    this.video.style.cssText = 'position:fixed;left:-2px;top:-2px;width:1px;height:1px;opacity:0.001;pointer-events:none';
    document.body.appendChild(this.video);

    this.video.addEventListener('loadedmetadata', () => {
      if (this.pendingSeekToken !== this.playToken || this.pendingSeekAt <= 0.5) return;
      const target = this.pendingSeekAt;
      this.pendingSeekAt = 0;
      const dur = this.video.duration;
      if (Number.isFinite(dur) && dur > 1) {
        try { this.video.currentTime = Math.min(target, Math.max(0, dur - 0.5)); } catch { /* play from start */ }
      }
    });
    this.video.addEventListener('ended', () => {
      if (!this.isPlaying) return;
      if (this.isLoop && this.films.length) {
        this.playIndex((this.activeIndex + 1) % this.films.length, { seekAt: 0, autoTune: true, preserveMute: true });
        return;
      }
      const finished = this.films[this.activeIndex]?.title ?? 'Film';
      this.stopFilm(`Finished · ${finished}`);
    });
    this.video.addEventListener('pause', () => {
      // External pauses (iOS phone call, Control Center, AirPods removed) release radio/engine hold cleanly.
      if (this.stoppingInternally || !this.isPlaying || this.video.ended) return;
      if (this.isLoop) this.loopBlocked = true;
      this.stopFilm('Paused');
    });
    this.video.addEventListener('error', () => {
      if (!this.isPlaying) return;
      if (this.isLoop) this.loopBlocked = true;
      this.stopFilm('Film could not load here');
    });

    this.onVisibility = () => {
      if (document.hidden && this.isPlaying) this.stopFilm('Paused while page was hidden');
    };
    document.addEventListener('visibilitychange', this.onVisibility);

    // Build compact UI bar
    if (!document.getElementById('driveInStyle')) {
      document.head.appendChild(Object.assign(document.createElement('style'), { id: 'driveInStyle', textContent: CSS }));
    }
    this.panel.className = 'driveInPanel';
    this.panel.dataset.driveIn = this.spec.id;
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'region');
    this.panel.setAttribute('aria-label', `${this.spec.name} controls`);
    this.panel.innerHTML = `
      <div class="diHead">
        <span class="diTitle"></span>
        <span class="diStatus" role="status"></span>
      </div>
      <div class="diFilms" role="group" aria-label="Choose a film"></div>
      <div class="diControls">
        <button type="button" class="diPlay diPrimary">Play</button>
        <button type="button" class="diStop" disabled>Stop</button>
        <button type="button" class="diNext" disabled>Next</button>
        <button type="button" class="diView">Screen view</button>
        <button type="button" class="diSound" hidden>Tap for sound</button>
      </div>`;
    this.panel.querySelector('.diControls')!.append(this.save.button);
    this.titleEl = this.panel.querySelector('.diTitle')!;
    this.statusEl = this.panel.querySelector('.diStatus')!;
    this.filmsEl = this.panel.querySelector('.diFilms')!;
    this.playBtn = this.panel.querySelector('.diPlay')!;
    this.stopBtn = this.panel.querySelector('.diStop')!;
    this.nextBtn = this.panel.querySelector('.diNext')!;
    this.viewBtn = this.panel.querySelector('.diView')!;
    this.soundBtn = this.panel.querySelector('.diSound')!;
    this.titleEl.textContent = this.spec.name;

    this.playBtn.addEventListener('click', ev => {
      if (ev.detail > 0) this.playBtn.blur();
      this.playIndex(this.selectedIndex);
    });
    this.stopBtn.addEventListener('click', ev => {
      if (ev.detail > 0) this.stopBtn.blur();
      this.userStopped = true;
      this.stopFilm('Stopped');
    });
    this.nextBtn.addEventListener('click', ev => {
      if (ev.detail > 0) this.nextBtn.blur();
      this.nextFilm();
    });
    this.viewBtn.addEventListener('click', ev => {
      if (ev.detail > 0) this.viewBtn.blur();
      this.setScreenView(!this.inView);
    });
    this.soundBtn.addEventListener('click', ev => {
      if (ev.detail > 0) this.soundBtn.blur();
      this.unmuteOnGesture();
    });
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel']) {
      this.panel.addEventListener(ev, e => e.stopPropagation());
    }
    document.body.appendChild(this.panel);
    this.syncUI();
  }

  /** Local pad height delta relative to centre (raw metres; scaled by EXAG when placed). */
  private localDy(v: number): number {
    return this.spec.padSlopeV * v * this.terrain.exag;
  }

  private buildGeometry(): {
    staticGeo: THREE.BufferGeometry;
    windowGeo: THREE.BufferGeometry;
    bulbGeo: THREE.BufferGeometry;
  } {
    const m = new Mesher();
    const w = new Mesher();
    const b = new Mesher();
    const L = DRIVE_IN_LOT;

    // --- 1. Big Screen Tower (at v = +25, facing +z_local) ---
    const sv = L.screenV;
    const sz = -sv;
    const sy0 = this.localDy(sv);
    m.at(0, sy0, sz);
    // Lower skirt & baseboard (extends 0.8 m below grade so sloped edges never show a gap)
    m.box(0, 1.95, 0, 20.6, 5.5, 1.1, PALETTE.cream);
    m.box(0, 0.08, 0.04, 20.8, 0.96, 1.18, PALETTE.trimGreen);
    for (let x = -9.6; x <= 9.61; x += 2.4) m.box(x, 2.5, 0.56, 0.14, 4.1, 0.08, PALETTE.trimGreen);
    // Screen shadow-box bezel & backing wall
    m.box(0, L.screenCenterY, -0.18, 20.2, 11.7, 0.9, PALETTE.charcoal);
    // Top & bottom & side framing lips jutting forward around the 16:9 screen
    m.box(0, L.screenCenterY + L.screenHeight / 2 + 0.38, 0.34, 20.2, 0.76, 0.45, PALETTE.charcoal);
    m.box(0, L.screenCenterY - L.screenHeight / 2 - 0.35, 0.34, 20.2, 0.7, 0.45, PALETTE.charcoal);
    m.box(-(L.screenWidth / 2 + 0.45), L.screenCenterY, 0.34, 0.9, L.screenHeight, 0.45, PALETTE.charcoal);
    m.box(L.screenWidth / 2 + 0.45, L.screenCenterY, 0.34, 0.9, L.screenHeight, 0.45, PALETTE.charcoal);
    // Stepped small-town red & cream top crest
    m.box(0, 16.25, 0.05, 16.4, 0.62, 0.9, PALETTE.barnRed);
    m.box(0, 16.75, 0.05, 9.6, 0.45, 0.85, PALETTE.cream);
    // Rear A-frame bracing trusses (4 bays)
    for (const tx of [-8.2, -2.8, 2.8, 8.2]) {
      m.box(tx, 7.6, -1.0, 0.45, 15.2, 0.45, PALETTE.steel);
      // Slanted rear leg from top back down to ground at z = -5.4
      m.at(tx, sy0 + 7.2, sz - 3.1, 0, -0.29, 0);
      m.box(0, 0, 0, 0.36, 15.0, 0.36, PALETTE.steel);
      m.at(0, sy0, sz);
      // Horizontal ties
      for (const ty of [3.5, 8.2, 12.6]) {
        const span = 0.6 + (15.2 - ty) * 0.29;
        m.box(tx, ty, -0.7 - span / 2, 0.26, 0.26, span, PALETTE.steel);
      }
    }
    // Cross-beam tying the rear trusses together
    m.box(0, 4.6, -3.5, 16.8, 0.28, 0.28, PALETTE.steel);
    m.box(0, 9.8, -2.3, 16.8, 0.28, 0.28, PALETTE.steel);
    // Warm cornice bulbs along top of screen crest
    b.at(0, sy0, sz);
    for (let x = -7.6; x <= 7.61; x += 1.52) b.box(x, 16.26, 0.56, 0.22, 0.22, 0.16, PALETTE.bulb, false);

    // --- 2. Concession & Projection Booth behind Row 3 (sits on graded pad with deep plinth) ---
    const cb = L.concession;
    const cby = this.localDy(cb.v);
    m.at(cb.u, cby, -cb.v);
    m.box(0, 1.55, 0, cb.w, 4.3, cb.d, PALETTE.sageWall);
    m.box(0, -0.35, 0, cb.w + 0.08, 1.7, cb.d + 0.08, PALETTE.charcoal);
    // Corner trim boards
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) {
      m.box(sx * (cb.w / 2 + 0.02), 1.9, sz2 * (cb.d / 2 + 0.02), 0.2, 3.6, 0.2, PALETTE.cream);
    }
    // Roof & red fascia
    m.box(0, 3.85, 0, cb.w + 0.7, 0.36, cb.d + 0.7, PALETTE.barnRed);
    m.box(0, 4.08, 0, cb.w + 0.5, 0.14, cb.d + 0.5, PALETTE.roofDark);
    // Front awning & serving counter facing the screen (-z_local)
    m.box(0, 2.75, -cb.d / 2 - 0.85, 6.4, 0.18, 1.7, PALETTE.barnRed);
    m.box(0, 1.05, -cb.d / 2 - 0.24, 5.2, 0.12, 0.48, PALETTE.counter);
    // Upper projection booth box facing screen
    m.box(0, 4.65, -0.6, 3.8, 1.15, 2.8, PALETTE.cream);
    m.box(0, 5.3, -0.6, 4.1, 0.18, 3.1, PALETTE.roofDark);
    // Lit serving windows & projection porthole
    w.at(cb.u, cby, -cb.v);
    w.box(-1.35, 1.75, -cb.d / 2 - 0.03, 2.1, 1.15, 0.06, PALETTE.cream);
    w.box(1.35, 1.75, -cb.d / 2 - 0.03, 2.1, 1.15, 0.06, PALETTE.cream);
    w.box(0, 4.68, -2.02, 1.4, 0.46, 0.06, PALETTE.cream);
    // Warm string lights under concession awning
    b.at(cb.u, cby, -cb.v);
    for (let x = -2.8; x <= 2.81; x += 1.12) b.box(x, 2.6, -cb.d / 2 - 1.55, 0.18, 0.18, 0.18, PALETTE.bulb, false);

    // --- 4. Three Parking Rows: Speaker Posts & Timber Wheel Stops ---
    for (const rv of L.rowsV) {
      const rdy = this.localDy(rv);
      for (const pu of L.postsU) {
        m.at(pu, rdy, -rv);
        m.cyl(0, 0.6, 0, 0.055, 1.2, PALETTE.steel, 'y', 6);
        m.box(0, 1.18, 0, 0.46, 0.06, 0.08, PALETTE.steel);
        // Two vintage silver window-hook speakers
        m.box(-0.2, 1.12, 0.04, 0.14, 0.24, 0.16, PALETTE.speaker);
        m.box(0.2, 1.12, 0.04, 0.14, 0.24, 0.16, PALETTE.speaker);
        // Warm amber pilot cap on every speaker post, with larger dusk bollard globes at row ends
        b.at(pu, rdy, -rv);
        if (Math.abs(pu) >= 26) {
          b.box(0, 1.40, 0, 0.24, 0.24, 0.24, PALETTE.bulb, false);
        } else {
          b.box(0, 1.28, 0, 0.09, 0.09, 0.09, PALETTE.bulb, false);
        }
      }
      // Low timber wheel-stop curbs in each parking bay
      for (const bu of L.baysU) {
        m.at(bu, rdy, -(rv + 2.3));
        m.box(0, 0.08, 0, 2.9, 0.16, 0.2, PALETTE.timber);
      }
    }

    // --- 4. Perimeter Post-and-Rail Timber Fence (leaving entry & exit lanes open) ---
    for (const side of [-1, 1]) {
      const fu = side * (L.halfWidth + 0.5);
      for (let v = L.vNear; v <= L.vFar - 4; v += 6) {
        const fy = this.localDy(v);
        m.at(fu, fy, -v);
        m.box(0, 0.65, 0, 0.18, 1.3, 0.18, PALETTE.fencePost);
        if (v + 6 <= L.vFar - 4) {
          m.at(fu, this.localDy(v + 3), -(v + 3));
          m.box(0, 0.95, 0, 0.1, 0.12, 6.0, PALETTE.timber);
          m.box(0, 0.48, 0, 0.1, 0.12, 6.0, PALETTE.timber);
        }
      }
    }

    return { staticGeo: m.geometry(), windowGeo: w.geometry(), bulbGeo: b.geometry() };
  }

  /** Builds roadside props (ticket booth, marquee, entrance/exit gate posts) seated individually to fine terrain. */
  private buildRoadsideProps(staticMat: THREE.MeshLambertMaterial): void {
    const L = DRIVE_IN_LOT;
    const addProp = (u: number, v: number, sm: Mesher, wm?: Mesher, bm?: Mesher): THREE.Group => {
      const g = new THREE.Group();
      const dy = this.localDy(v);
      g.position.set(u, dy, -v);
      const sMesh = new THREE.Mesh(sm.geometry(), staticMat);
      sMesh.receiveShadow = true;
      g.add(sMesh);
      if (wm) g.add(new THREE.Mesh(wm.geometry(), this.windowMat));
      if (bm) g.add(new THREE.Mesh(bm.geometry(), this.bulbMat));
      this.group.add(g);
      this.groundedProps.push({ obj: g, u, v, fallbackDy: dy });
      return g;
    };

    // Ticket booth beside entry lane
    const tb = L.ticketBooth;
    const tbm = new Mesher(), tbw = new Mesher(), tbb = new Mesher();
    tbm.box(0, 1.1, 0, tb.w, 3.4, tb.d, PALETTE.cream);
    tbm.box(0, -0.35, 0, tb.w + 0.08, 2.1, tb.d + 0.08, PALETTE.trimGreen);
    tbm.box(0, 2.95, 0, tb.w + 1.1, 0.34, tb.d + 1.0, PALETTE.barnRed);
    tbm.box(0, 3.18, 0, tb.w + 0.9, 0.14, tb.d + 0.8, PALETTE.roofDark);
    tbm.box(-tb.w / 2 - 0.18, 1.05, 0, 0.36, 0.1, 1.6, PALETTE.counter);
    tbw.box(-tb.w / 2 - 0.02, 1.65, 0, 0.06, 1.0, 1.65, PALETTE.cream);
    tbw.box(0, 1.65, tb.d / 2 + 0.02, 1.7, 1.0, 0.06, PALETTE.cream);
    tbb.box(-tb.w / 2 - 0.28, 2.75, 0, 0.22, 0.14, 0.22, PALETTE.bulb, false);
    tbb.box(0, 2.75, tb.d / 2 + 0.28, 0.22, 0.14, 0.22, PALETTE.bulb, false);
    addProp(tb.u, tb.v, tbm, tbw, tbb);

    // Roadside marquee cabinet, twin posts, cornice bulbs and double-sided faces
    const mq = L.marquee;
    const mqm = new Mesher(), mqb = new Mesher();
    mqm.box(-2.5, 1.6, 0, 0.34, 7.2, 0.34, PALETTE.cream);
    mqm.box(2.5, 1.6, 0, 0.34, 7.2, 0.34, PALETTE.cream);
    mqm.box(0, 3.8, 0, 7.0, 3.1, 0.42, PALETTE.barnRed);
    mqm.box(0, 5.45, 0, 7.2, 0.22, 0.56, PALETTE.cream);
    for (let x = -3.0; x <= 3.01; x += 1.2) {
      mqb.box(x, 5.46, 0.32, 0.18, 0.18, 0.12, PALETTE.bulb, false);
      mqb.box(x, 5.46, -0.32, 0.18, 0.18, 0.12, PALETTE.bulb, false);
    }
    const mqGroup = addProp(mq.u, mq.v, mqm, undefined, mqb);
    const mqFront = new THREE.Mesh(this.marqueeGeo, this.marqueeMat);
    mqFront.position.set(0, 3.8, 0.24);
    const mqBack = new THREE.Mesh(this.marqueeGeo, this.marqueeMat);
    mqBack.position.set(0, 3.8, -0.24);
    mqBack.rotation.y = Math.PI;
    mqGroup.add(mqFront, mqBack);

    // Warm entrance & exit gate post lamps (individually grounded with buried footings)
    const gateV = L.vNear - 14;
    for (const gu of [L.entryU[0] - 0.8, L.entryU[1] + 0.8, L.exitU[0] - 0.8, L.exitU[1] + 0.8]) {
      const gm = new Mesher(), gb = new Mesher();
      gm.box(0, 0.3, 0, 0.26, 3.0, 0.26, PALETTE.cream);
      gb.box(0, 1.92, 0, 0.28, 0.28, 0.28, PALETTE.bulb, false);
      addProp(gu, gateV, gm, undefined, gb);
    }
  }

  get playing(): boolean { return this.isPlaying; }
  get screenView(): boolean { return this.inView; }
  get inLotNow(): boolean { return this.lastInLot; }
  get lotName(): string { return this.spec.name; }
  get filmCount(): number { return this.films.length; }

  inLot(pos: { x: number; z: number }): boolean {
    return inDriveInLot(this.spec, this.site.village, pos.x, pos.z);
  }

  /** Ensure film manifest is fetched lazily once the player enters the lot (never on boot or passing by). */
  private ensureManifest(): void {
    if (this.manifestState !== 'idle') return;
    this.manifestState = 'loading';
    this.syncUI();
    const listFile = this.brand === 'just' ? 'videos-just.json' : 'videos.json';
    const tryRead = async (file: string) => {
      const res = await fetch(`${this.videoBase}/${file}`);
      if (!res.ok) return null;
      return readDriveInFilms(await res.json(), this.brand);
    };
    void (async () => {
      try {
        let list = await tryRead(listFile);
        if ((!list || !list.length) && listFile !== 'videos.json') list = await tryRead('videos.json');
        const loaded = list ?? [];
        this.films = this.isLoop ? driveInLoopPlaylist(loaded, this.spec.playlist) : loaded;
        this.manifestState = this.films.length ? 'ready' : 'empty';
        if (this.selectedIndex >= this.films.length) this.selectedIndex = 0;
        this.renderFilmButtons();
        this.syncUI();
      } catch {
        this.films = [];
        this.manifestState = 'empty';
        this.syncUI();
      }
    })();
  }

  private renderFilmButtons(): void {
    this.filmsEl.replaceChildren();
    this.films.forEach((film, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'diFilm';
      btn.dataset.film = film.id;
      const name = document.createElement('span');
      name.textContent = film.title;
      const sub = document.createElement('small');
      sub.textContent = `${film.subtitle ? `${film.subtitle} · ` : ''}${formatClock(film.seconds)}`;
      btn.append(name, sub);
      btn.addEventListener('click', ev => {
        if (ev.detail > 0) btn.blur();
        this.selectedIndex = idx;
        this.playIndex(idx);
      });
      this.filmsEl.appendChild(btn);
    });
  }

  private syncRadioTune(active: boolean): void {
    if (!this.onExternalTune || !this.isLoop) return;
    if (!active) {
      if (this.ownsRadioTune) {
        this.ownsRadioTune = false;
        this.onExternalTune(null);
      }
      return;
    }
    const film = this.films[this.activeIndex];
    if (!film) return;
    const { dial, name } = driveInRadioLabel(this.spec);
    this.ownsRadioTune = true;
    this.onExternalTune(
      { dial, name, song: soundtracks.get(film.id), title: this.needsSoundTap ? `Tap for sound · ${film.title}` : film.title },
      () => this.unmuteOnGesture(),
    );
  }

  /**
   * Starts playing a film by index. Called synchronously inside a tap/click/keydown handler
   * so iPhone Safari allows unmuted inline playback without leaving the page.
   */
  playIndex(index: number, opts: { seekAt?: number; autoTune?: boolean; preserveMute?: boolean } = {}): boolean {
    if (!this.films.length) {
      this.ensureManifest();
      return false;
    }
    const idx = ((index % this.films.length) + this.films.length) % this.films.length;
    const film = this.films[idx];
    const token = ++this.playToken;
    this.userStopped = false;
    this.loopBlocked = false;
    this.selectedIndex = idx;
    this.activeIndex = idx;
    this.statusOverride = '';
    const keepMuted = Boolean(opts.preserveMute && this.needsSoundTap);
    if (!keepMuted) this.needsSoundTap = false;

    const url = `${this.videoBase}/${film.file}`;
    this.video.muted = keepMuted;
    this.video.preload = 'auto';
    if (this.video.getAttribute('src') !== url) {
      this.stoppingInternally = true;
      try { this.video.src = url; } finally { this.stoppingInternally = false; }
    }
    const seekAt = Number.isFinite(opts.seekAt) && (opts.seekAt ?? 0) > 0.5 ? opts.seekAt! : 0;
    this.pendingSeekAt = seekAt;
    this.pendingSeekToken = seekAt > 0 ? token : -1;
    if (seekAt > 0 && this.video.readyState >= 1 && Number.isFinite(this.video.duration)) {
      this.pendingSeekAt = 0;
      try { this.video.currentTime = Math.min(seekAt, Math.max(0, this.video.duration - 0.5)); } catch { /* wait for metadata */ }
    } else if (seekAt === 0 && this.video.readyState >= 1) {
      try { this.video.currentTime = 0; } catch { /* play from start */ }
    }

    if (!this.videoTex) {
      this.videoTex = new THREE.VideoTexture(this.video);
      this.videoTex.colorSpace = THREE.SRGBColorSpace;
      this.videoTex.minFilter = THREE.LinearFilter;
      this.videoTex.magFilter = THREE.LinearFilter;
      this.videoTex.generateMipmaps = false;
    }
    this.screenMat.map = this.videoTex;
    this.screenMat.needsUpdate = true;

    const wasPlaying = this.isPlaying;
    this.isPlaying = true;
    if (!wasPlaying) this.onPlaybackChange(true);
    if (opts.autoTune || this.isLoop) this.syncRadioTune(true);
    this.syncUI();

    const p = this.video.play();
    if (p) {
      p.catch((err: unknown) => {
        if (!this.isPlaying || this.playToken !== token) return;
        const name = (err as { name?: string } | null)?.name;
        if (name === 'AbortError') return;
        if (name === 'NotAllowedError') {
          if (keepMuted) {
            if (this.isLoop) this.loopBlocked = true;
            this.stopFilm('Tap Play to watch');
            return;
          }
          // Strict autoplay policy (e.g. non-gesture call or silent browser): fall back to muted + one-tap sound button.
          this.video.muted = true;
          this.needsSoundTap = true;
          if (opts.autoTune || this.isLoop) this.syncRadioTune(true);
          const mp = this.video.play();
          if (mp) {
            mp.catch((err2: unknown) => {
              if (!this.isPlaying || this.playToken !== token) return;
              if ((err2 as { name?: string } | null)?.name !== 'AbortError') {
                if (this.isLoop) this.loopBlocked = true;
                this.stopFilm('Could not play film');
              }
            });
          }
          this.syncUI();
          return;
        }
        if (this.isLoop) this.loopBlocked = true;
        this.stopFilm('Could not play film');
      });
    }
    return true;
  }

  /** Unmutes inside a user tap after a NotAllowedError fallback. */
  unmuteOnGesture(): void {
    if (!this.needsSoundTap && !this.video.muted && this.isPlaying) return;
    const token = ++this.playToken;
    if (this.pendingSeekToken >= 0 && this.pendingSeekAt > 0.5) {
      this.pendingSeekToken = token;
    }
    this.video.muted = false;
    this.needsSoundTap = false;
    this.loopBlocked = false;
    if (this.isLoop && this.isPlaying) this.syncRadioTune(true);
    const p = this.video.play();
    if (p) {
      p.catch((err: unknown) => {
        if (!this.isPlaying || this.playToken !== token) return;
        const name = (err as { name?: string } | null)?.name;
        if (name === 'AbortError') return;
        if (name === 'NotAllowedError') {
          this.video.muted = true;
          this.needsSoundTap = true;
          if (this.isLoop && this.isPlaying) this.syncRadioTune(true);
          const mp = this.video.play();
          if (mp) {
            mp.catch((err2: unknown) => {
              if (!this.isPlaying || this.playToken !== token) return;
              if ((err2 as { name?: string } | null)?.name !== 'AbortError') {
                if (this.isLoop) this.loopBlocked = true;
                this.stopFilm('Could not play film');
              }
            });
          }
          this.syncUI();
          return;
        }
        if (this.isLoop) this.loopBlocked = true;
        this.stopFilm('Could not play film');
      });
    }
    this.syncUI();
  }

  nextFilm(): boolean {
    if (!this.films.length) return false;
    const next = this.isPlaying ? this.activeIndex + 1 : this.selectedIndex + 1;
    return this.playIndex(next, { seekAt: 0, autoTune: this.isLoop });
  }

  stopFilm(reason = ''): void {
    this.playToken++;
    this.pendingSeekAt = 0;
    this.pendingSeekToken = -1;
    const wasPlaying = this.isPlaying;
    this.isPlaying = false;
    this.activeIndex = -1;
    this.needsSoundTap = false;
    this.statusOverride = reason;
    this.stoppingInternally = true;
    try {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.preload = 'none';
      this.video.load();
    } finally {
      this.stoppingInternally = false;
    }
    // Keep the single VideoTexture instance alive across Stop/Play so r170's requestVideoFrameCallback loop is never duplicated.
    this.screenMat.map = this.standbyTex;
    this.screenMat.needsUpdate = true;
    this.syncRadioTune(false);
    if (wasPlaying) this.onPlaybackChange(false);
    this.syncUI();
  }

  setScreenView(on: boolean, focusControl = false): void {
    if (on === this.inView) return;
    this.inView = on;
    document.body.classList.toggle('driveInView', on);
    this.panel.classList.toggle('padActive', on);
    if (on) {
      this.ensureManifest();
      if (focusControl) this.playBtn.focus();
    } else {
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.panel.contains(active)) active.blur();
      this.onExitScreenView?.();
    }
    this.syncUI();
  }

  /** Keyboard shortcut handler while inside the drive-in lot. Returns true when the key was handled. */
  handleKey(code: string, ev?: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }): boolean {
    if (ev && (ev.metaKey || ev.ctrlKey || ev.altKey)) return false;
    if (!this.lastInLot && !this.inView) return false;
    if (code === 'Escape') {
      if (this.inView) { this.setScreenView(false); return true; }
      return false;
    }
    if (code === 'KeyN' && this.films.length) {
      this.nextFilm();
      return true;
    }
    if (code === 'KeyV') {
      this.setScreenView(!this.inView);
      return true;
    }
    if (code === 'Enter') {
      if (this.needsSoundTap) { this.unmuteOnGesture(); return true; }
      if (!this.inView) {
        this.setScreenView(true);
        if (!this.isPlaying && this.films.length) this.playIndex(this.selectedIndex);
        return true;
      }
      if (this.isPlaying) this.stopFilm('Stopped');
      else if (this.films.length) this.playIndex(this.selectedIndex);
      return true;
    }
    return false;
  }

  /** Gamepad Y/Triangle while parked in lot: open Screen View and start/focus film controls. */
  triggerGamepadEnter(): boolean {
    if (!this.lastInLot) return false;
    this.setScreenView(true, true);
    if (!this.isPlaying && this.films.length) this.playIndex(this.selectedIndex);
    return true;
  }

  /** Aim the 3D camera at the big screen from inside the lot, adapting cleanly to portrait phones & desktop. */
  aimCamera(camera: THREE.PerspectiveCamera, vehicle: { x: number; z: number }): void {
    const carLocal = driveInWorldToLocal(this.spec, this.site.village, vehicle.x, vehicle.z);
    const pose = driveInCameraPose(camera.aspect, carLocal);
    if (Math.abs(camera.fov - pose.fov) > 0.05) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    const camW = driveInLocalToWorld(this.spec, this.site.village, pose.u, pose.v);
    const lookW = driveInLocalToWorld(this.spec, this.site.village, pose.lookU, pose.lookV);
    const screenGroundY = this.groundY + this.localDy(DRIVE_IN_LOT.screenV);
    const camGroundY = this.terrain.meshHeightAt(camW.x, camW.z, true) ?? (this.groundY + this.localDy(pose.v));
    camera.position.set(camW.x, camGroundY + pose.y, camW.z);
    camera.lookAt(lookW.x, screenGroundY + pose.lookY, lookW.z);
  }

  /**
   * Frame update: hides beyond DRIVE_IN_BUILD_RANGE, snaps to fine terrain, updates dusk glow,
   * and shows/hides the film controls when parked inside the lot.
   */
  update(
    cameraPos: { x: number; z: number },
    vehicle: { x: number; z: number; speed: number },
    allowUi: boolean,
    sunElevationDeg: number,
    night: boolean,
    _device: Device,
  ): void {
    const camDist = driveInDistance(this.spec, this.site.village, cameraPos.x, cameraPos.z);
    const visible = camDist <= DRIVE_IN_BUILD_RANGE;
    this.group.visible = visible;

    if (visible) {
      const stamp = `${this.terrain.dataRevision}|${this.terrain.drawnRevision}`;
      if (stamp !== this.stamp) {
        const cx = this.spec.centerE - this.site.village[0];
        const cz = this.site.village[1] - this.spec.centerN;
        const h = this.terrain.meshHeightAt(cx, cz, true);
        if (h !== null) {
          this.stamp = stamp;
          this.groundY = h;
          this.group.position.y = h;
          for (const prop of this.groundedProps) {
            const w = driveInLocalToWorld(this.spec, this.site.village, prop.u, prop.v);
            const ph = this.terrain.meshHeightAt(w.x, w.z, true);
            prop.obj.position.y = ph !== null ? ph - h : prop.fallbackDy;
          }
        }
      }
      // Smooth warm dusk/night lighting intensity
      const dusk = night ? 1 : Math.max(0, Math.min(1, (10 - sunElevationDeg) / 10));
      if (Math.abs(dusk - this.duskLevel) > 0.02) {
        this.duskLevel = dusk;
        this.windowMat.emissiveIntensity = 0.08 + dusk * 1.35;
        this.bulbMat.color.setHex(dusk > 0.35 ? 0xffd27a : 0xefe3c6);
      }
    }

    const carDist = driveInDistance(this.spec, this.site.village, vehicle.x, vehicle.z);
    if (carDist > DRIVE_IN_LEAVE_RANGE) {
      this.userStopped = false;
      this.loopBlocked = false;
      if (this.inView) this.setScreenView(false);
      if (this.isPlaying) this.stopFilm('');
    } else if (this.isLoop && allowUi) {
      // 24/7 loop theatres start their synced video & auto-tune the car radio as soon as you drive up.
      this.ensureManifest();
      if (!this.isPlaying && !this.userStopped && !this.loopBlocked && this.films.length) {
        const slot = driveInClockAt(this.films, Date.now(), this.spec.clockOffsetSec ?? 0);
        if (slot) this.playIndex(slot.index, { seekAt: slot.at, autoTune: true });
      }
    }

    const insideLot = allowUi && this.inLot(vehicle) && Math.abs(vehicle.speed) < 6;
    if (insideLot) this.ensureManifest();
    if (insideLot !== this.lastInLot) {
      this.lastInLot = insideLot;
      if (!insideLot && this.inView) this.setScreenView(false);
      this.syncUI();
    } else if (this.isPlaying && !this.panel.hidden) {
      this.syncStatusLine();
    }

    const showPanel = (insideLot || this.inView) && allowUi;
    if (this.panel.hidden === showPanel) {
      this.panel.hidden = !showPanel;
    }
    if (showPanel) {
      if (this.panel.id !== 'driveInPanel' && !document.getElementById('driveInPanel')) this.panel.id = 'driveInPanel';
    } else if (this.panel.id === 'driveInPanel') {
      this.panel.removeAttribute('id');
    }
  }

  private syncStatusLine(): void {
    if (this.isPlaying && this.activeIndex >= 0 && this.films[this.activeIndex]) {
      const f = this.films[this.activeIndex];
      const cur = formatClock(this.video.currentTime);
      const dur = formatClock(Number.isFinite(this.video.duration) && this.video.duration > 0 ? this.video.duration : f.seconds);
      const txt = `${this.needsSoundTap ? 'Muted · ' : ''}${f.title} · ${cur} / ${dur}`;
      if (this.statusEl.textContent !== txt) this.statusEl.textContent = txt;
      return;
    }
    const txt = this.manifestState === 'loading' ? 'Loading film list…'
      : this.manifestState === 'empty' ? 'No films installed here yet'
        : this.statusOverride || 'Pick a film · Enter to play · V for screen view';
    if (this.statusEl.textContent !== txt) this.statusEl.textContent = txt;
  }

  private syncUI(): void {
    const hasFilms = this.films.length > 0;
    this.save.set(this.isPlaying ? soundtracks.get(this.films[this.activeIndex]?.id) : undefined);
    this.playBtn.disabled = !hasFilms;
    this.playBtn.textContent = this.isPlaying ? 'Restart' : 'Play';
    this.stopBtn.disabled = !this.isPlaying;
    this.nextBtn.disabled = this.films.length < 2;
    this.viewBtn.textContent = this.inView ? 'Car view' : 'Screen view';
    this.soundBtn.hidden = !this.needsSoundTap;
    for (const btn of this.filmsEl.querySelectorAll<HTMLButtonElement>('button.diFilm')) {
      const activeId = this.films[this.isPlaying ? this.activeIndex : this.selectedIndex]?.id;
      btn.classList.toggle('selected', btn.dataset.film === activeId);
    }
    this.syncStatusLine();
  }

  /** Diagnostic snapshot for automated browser checks. */
  snapshot() {
    return {
      siteId: this.spec.id,
      siteName: this.spec.name,
      playback: this.isLoop ? 'loop' : 'demand',
      radioTuned: this.ownsRadioTune,
      visible: this.group.visible,
      inLot: this.lastInLot,
      screenView: this.inView,
      playing: this.isPlaying,
      muted: this.video.muted,
      needsSoundTap: this.needsSoundTap,
      userStopped: this.userStopped,
      playsInline: this.video.playsInline,
      hasPlaysInlineAttr: this.video.hasAttribute('playsinline'),
      hasWebkitPlaysInlineAttr: this.video.hasAttribute('webkit-playsinline'),
      readyState: this.video.readyState,
      currentTime: this.video.currentTime,
      videoSrc: this.video.getAttribute('src') ?? '',
      films: this.films.map(f => f.id),
      activeFilm: this.films[this.activeIndex]?.id ?? null,
      panelHidden: this.panel.hidden,
      duskLevel: this.duskLevel,
      groundY: this.groundY,
    };
  }

  dispose(): void {
    this.stopFilm();
    if (this.inView) this.setScreenView(false);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.video.remove();
    this.panel.remove();
    if (this.videoTex) {
      this.videoTex.dispose();
      this.videoTex = null;
    }
    this.standbyTex.dispose();
    this.marqueeTex.dispose();
    this.marqueeGeo.dispose();
    this.marqueeMat.dispose();
    for (const prop of this.groundedProps) {
      for (const child of prop.obj.children) {
        if (child instanceof THREE.Mesh && child.geometry !== this.marqueeGeo) child.geometry.dispose();
      }
    }
    this.staticMesh.geometry.dispose();
    (this.staticMesh.material as THREE.Material).dispose();
    this.windowMesh.geometry.dispose();
    this.windowMat.dispose();
    this.bulbMesh.geometry.dispose();
    this.bulbMat.dispose();
    this.screenMesh.geometry.dispose();
    this.screenMat.dispose();
  }
}
