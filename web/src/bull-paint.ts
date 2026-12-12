import * as THREE from 'three';
import {
  BULL_PAINT,
  bullHeadTurnAt,
  bullPalette,
  galleryStorageKey,
  painterComment,
  passingVehicleDustsPaint,
  readGallery,
  removeFromGallery,
  sanitizeTitle,
  saveToGallery,
  suggestTitle,
  type BullPaintSessionState,
  type EaselStance,
  type PaletteSwatch,
  type SavedPainting,
} from './bull-paint-rules';
import { HALIFAX } from './light-study';

export interface PassingVehicleSample {
  x: number;
  z: number;
  speed: number;
  roadDistance: number;
}

export interface BullPaintHost {
  readonly stance: EaselStance;
  readonly mailMode: boolean;
  readonly touch: boolean;
  readonly day: number;
  readonly state: BullPaintSessionState;
  readonly bullPosition: () => { x: number; y: number; z: number; loaded: boolean } | null;
  readonly groundAt: (x: number, z: number) => number | null;
  readonly setBullLook: (target: { x: number; z: number } | null, headOffset: number) => void;
  readonly hatOn: () => boolean;
  readonly wetWeather: () => boolean;
  readonly painterPresent: () => boolean;
  readonly shiftClockText: () => string;
  readonly passingVehicles: () => readonly PassingVehicleSample[];
  readonly onClose: () => void;
}

const CW = 640;
const CH = 480;
const GRID_X = 24;
const GRID_Y = 18;
const MAX_UNDO = 6;
const BRUSH_RADII = [10, 19, 31] as const;

const MODAL_CSS = `
#bullPaintModal{
  position:fixed;inset:0;z-index:26;box-sizing:border-box;
  display:flex;flex-direction:column;gap:8px;
  padding:max(10px,var(--safe-top,env(safe-area-inset-top,0px))) max(12px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
  background:rgba(10,18,24,.74);color:#eef2f6;font:14px/1.4 system-ui,-apple-system,sans-serif;
  overscroll-behavior:contain;user-select:none;-webkit-user-select:none;
}
#bullPaintModal[hidden]{display:none!important}
#bullPaintModal *{box-sizing:border-box}
#bullPaintTop{
  flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;
  width:min(1080px,100%);margin:0 auto;
}
#bullPaintTop .bpLeave{
  min-height:44px;padding:8px 14px;border-radius:8px;cursor:pointer;
  border:1px solid rgba(165,186,192,.55);background:rgba(16,26,33,.92);color:#eef2f6;
  font:700 12px/1.2 ui-monospace,Menlo,monospace;letter-spacing:.04em;touch-action:manipulation;
}
#bullPaintTop .bpPills{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-left:auto}
#bullPaintTop .bpPill{
  padding:7px 12px;border-radius:16px;font:700 11px/1.2 ui-monospace,Menlo,monospace;letter-spacing:.04em;
  border:1px solid rgba(136,178,160,.65);background:rgba(18,34,32,.9);color:#cdeadd;
}
#bullPaintTop .bpPill.bpClock{
  border-color:rgba(224,154,98,.8);background:rgba(44,24,16,.92);color:#f7d2ab;
}
#bullPaintTop .bpPill[hidden]{display:none}
#bullPaintStage{
  flex:1 1 auto;min-height:0;width:min(1080px,100%);margin:0 auto;
  display:grid;grid-template-columns:minmax(0,1fr) 316px;gap:16px;align-items:center;
}
#bullPaintEaselCol{
  min-width:0;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;
  height:100%;
}
#bullPaintFrame{
  position:relative;width:min(100%,680px);max-height:100%;aspect-ratio:4/3;
  padding:10px;border-radius:10px;
  background:linear-gradient(145deg,#7c522e,#5b3a1e);
  border:2px solid #a87b4a;box-shadow:0 14px 40px rgba(0,0,0,.55);
  display:flex;align-items:center;justify-content:center;
}
#bullPaintFrame::after{
  content:'';position:absolute;left:-8px;right:-8px;bottom:-10px;height:14px;border-radius:6px;
  background:linear-gradient(180deg,#8d5e35,#694322);border:1px solid #b88a56;pointer-events:none;
}
#bullPaintCanvas{
  width:100%;height:100%;display:block;border-radius:3px;background:#ebe3ce;
  cursor:crosshair;touch-action:none;
}
#bullPaintCanvasHint{
  position:absolute;top:18px;right:18px;padding:4px 9px;border-radius:6px;
  background:rgba(20,28,33,.76);color:#ebe5d4;font:600 11px/1.2 ui-monospace,Menlo,monospace;
  pointer-events:none;transition:opacity .25s ease;
}
#bullPaintCanvasHint.faded{opacity:0}
#bullPaintToast{
  width:min(100%,680px);padding:8px 12px;border-radius:8px;
  background:rgba(42,34,24,.92);border:1px solid rgba(196,158,104,.75);color:#f3dec0;
  font:600 12px/1.35 system-ui,sans-serif;text-align:center;
}
#bullPaintToast[hidden]{display:none}
#bullPaintTray{
  background:rgba(13,22,28,.95);border:1px solid rgba(102,126,134,.55);border-radius:14px;
  padding:14px;display:flex;flex-direction:column;gap:12px;
  box-shadow:0 10px 30px rgba(0,0,0,.45);max-height:100%;overflow:auto;touch-action:pan-y;
}
#bullPaintTray .bpTrayHead{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font:700 12px/1.2 ui-monospace,Menlo,monospace;letter-spacing:.05em;color:#d6e0e4;
}
#bullPaintTray .bpGalleryBtn{
  min-height:36px;padding:4px 10px;border-radius:6px;cursor:pointer;
  border:1px solid rgba(136,178,160,.65);background:rgba(24,42,38,.9);color:#c2e7d4;
  font:700 11px/1.2 ui-monospace,Menlo,monospace;touch-action:manipulation;
}
#bullPaintTray .bpGalleryBtn[hidden]{display:none}
#bullPaintSwatches{
  display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;
}
#bullPaintSwatches button{
  width:100%;aspect-ratio:1;min-height:40px;max-width:44px;margin:0 auto;padding:0;
  border-radius:50%;border:2px solid rgba(16,22,26,.85);cursor:pointer;touch-action:manipulation;
  box-shadow:inset 0 2px 4px rgba(255,255,255,.22);
}
#bullPaintSwatches button[aria-pressed="true"]{
  outline:3px solid #fff;outline-offset:2px;transform:scale(1.06);
}
#bullPaintTools{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#bullPaintTools .bpBrush{
  width:44px;height:44px;border-radius:8px;padding:0;cursor:pointer;touch-action:manipulation;
  border:1px solid rgba(104,122,128,.7);background:#17242b;display:grid;place-items:center;
}
#bullPaintTools .bpBrush[aria-pressed="true"]{border:2px solid #eef2f6;background:#2a3e48}
#bullPaintTools .bpBrush i{display:block;border-radius:50%;background:#efe8d8}
#bullPaintTools .bpSmallBtn{
  flex:1 1 64px;min-height:44px;padding:8px 10px;border-radius:8px;cursor:pointer;touch-action:manipulation;
  border:1px solid rgba(104,122,128,.7);background:#1a262c;color:#e6edf1;
  font:700 12px/1.2 ui-monospace,Menlo,monospace;
}
#bullPaintTools .bpSmallBtn:disabled{opacity:.45;cursor:default}
#bullPaintFinishBtn{
  min-height:48px;width:100%;padding:10px 14px;border-radius:9px;cursor:pointer;touch-action:manipulation;
  border:2px solid #ebaa76;background:#ad4d23;color:#fffaf2;
  font:700 15px/1.2 system-ui,sans-serif;letter-spacing:.03em;
}
#bullPaintFinishBtn:disabled{opacity:.5;cursor:default}
#bullPaintFootNote{margin:0;color:#9eb0b8;font:11px/1.35 system-ui,sans-serif;text-align:center}
#bullPaintModal button:focus-visible,#bullPaintModal input:focus-visible{outline:3px solid #fff;outline-offset:2px}

#bullPaintFinishPanel,#bullPaintGalleryPanel{
  flex:0 1 auto;min-height:0;width:min(820px,100%);margin:auto;overflow:auto;touch-action:pan-y;
  background:rgba(13,22,28,.97);border:1px solid rgba(114,138,144,.65);border-top:4px solid #d0632e;
  border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:14px;
}
#bullPaintFinishPanel[hidden],#bullPaintGalleryPanel[hidden],#bullPaintStage[hidden]{display:none!important}
.bpFinishGrid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:16px;align-items:start}
.bpPreviewImg{width:100%;height:auto;display:block;border-radius:8px;border:1px solid rgba(168,128,84,.65);background:#1b1612}
.bpComment{
  margin:0;padding:11px 13px;border-left:3px solid #e5a16c;background:rgba(42,28,18,.78);border-radius:4px;
  color:#f5dfc7;font:italic 14px/1.45 Georgia,serif;
}
.bpComment span{display:block;margin-top:5px;font:700 11px/1.2 ui-monospace,Menlo,monospace;font-style:normal;color:#e5a16c;letter-spacing:.05em}
.bpTitleRow{display:flex;gap:8px;align-items:center}
.bpTitleRow input{
  flex:1 1 auto;min-width:0;min-height:44px;padding:8px 10px;border-radius:7px;
  border:1px solid #6e838b;background:#0d161c;color:#eef2f6;font:600 14px/1.3 system-ui,sans-serif;
  user-select:text;-webkit-user-select:text;
}
.bpTitleRow button{
  flex:none;min-height:44px;padding:8px 12px;border-radius:7px;cursor:pointer;
  border:1px solid #6e838b;background:#1e3038;color:#e8f0f4;font:700 12px/1.2 ui-monospace,Menlo,monospace;
}
.bpFinishActions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.bpFinishActions button{
  min-height:46px;padding:9px 12px;border-radius:8px;cursor:pointer;touch-action:manipulation;
  border:1px solid #7f949c;background:#21323b;color:#fff;font:700 13px/1.2 system-ui,sans-serif;
}
.bpFinishActions button.bpPrimary{background:#ad4d23;border-color:#ebaa76}
.bpStatus{margin:0;min-height:18px;color:#bde3cf;font:600 12px/1.3 ui-monospace,Menlo,monospace}
.bpGalleryGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}
.bpGalleryItem{
  background:#15222a;border:1px solid #536870;border-radius:9px;padding:10px;
  display:flex;flex-direction:column;gap:8px;
}
.bpGalleryItem img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:5px;background:#1a1510}
.bpGalleryItem strong{font-size:14px;color:#eef2f6}
.bpGalleryItem small{color:#a8b8c0;font-size:12px}
.bpGalleryItem p{margin:0;color:#ebd6bd;font:italic 12px/1.35 Georgia,serif}
.bpGalleryItem .bpGalBtns{display:flex;gap:6px}
.bpGalleryItem .bpGalBtns button{
  flex:1;min-height:40px;border-radius:6px;cursor:pointer;border:1px solid #6b8088;
  background:#22343d;color:#eef2f6;font:700 12px/1.2 ui-monospace,Menlo,monospace;
}

@media(max-width:760px){
  #bullPaintStage{grid-template-columns:1fr;grid-template-rows:minmax(0,1fr) auto;gap:10px;align-items:stretch}
  #bullPaintEaselCol{justify-content:center}
  #bullPaintFrame{width:min(100%,calc((100dvh - 380px) * 1.333),480px);padding:8px}
  #bullPaintTray{padding:11px 12px;gap:9px}
  .bpFinishGrid{grid-template-columns:1fr}
}
@media(orientation:landscape) and (max-height:500px){
  #bullPaintModal{gap:5px;padding-top:max(6px,var(--safe-top,env(safe-area-inset-top,0px)));padding-bottom:max(6px,env(safe-area-inset-bottom,0px))}
  #bullPaintTop .bpLeave{min-height:38px;padding:6px 10px}
  #bullPaintStage{grid-template-columns:minmax(0,1fr) 268px;grid-template-rows:1fr;gap:10px}
  #bullPaintFrame{width:auto;height:min(100%,300px);max-width:100%;padding:7px}
  #bullPaintTray{padding:9px 10px;gap:7px}
  #bullPaintSwatches button{min-height:32px;max-width:34px}
  #bullPaintTools .bpBrush,#bullPaintTools .bpSmallBtn{height:38px;min-height:38px}
  #bullPaintFinishBtn{min-height:40px;font-size:13px}
  #bullPaintFootNote{display:none}
}
`;

let styleInjected = false;
function ensureStyles(): void {
  if (styleInjected) return;
  styleInjected = true;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: MODAL_CSS }));
}

function halifaxDateLabel(when = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: HALIFAX, year: 'numeric', month: 'short', day: 'numeric',
    }).format(when);
  } catch {
    return when.toISOString().slice(0, 10);
  }
}

function halifaxStamp(when = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: HALIFAX, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(when);
    const part = (t: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === t)?.value ?? '00';
    return `${part('year')}-${part('month')}-${part('day')}-${part('hour')}${part('minute')}`;
  } catch {
    return 'portrait';
  }
}

function getStorage(): Storage | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

/**
 * Lazy-loaded Highland bull easel painting studio.
 * Draws entirely on 2D canvases fed from the live WebGL scene: 0 extra 3D draw calls.
 */
export class BullPaintStudio {
  readonly root = document.createElement('div');
  private readonly stage = document.createElement('div');
  private readonly finishPanel = document.createElement('section');
  private readonly galleryPanel = document.createElement('section');
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly canvasHint = document.createElement('div');
  private readonly clockPill = document.createElement('span');
  private readonly coveragePill = document.createElement('span');
  private readonly toast = document.createElement('div');
  private readonly paletteLabel = document.createElement('span');
  private readonly galleryBtn = document.createElement('button');
  private readonly swatchesBox = document.createElement('div');
  private readonly undoBtn = document.createElement('button');
  private readonly clearBtn = document.createElement('button');
  private readonly finishBtn = document.createElement('button');
  private readonly leaveBtn = document.createElement('button');

  // Finish view controls
  private readonly previewImg = document.createElement('img');
  private readonly titleInput = document.createElement('input');
  private readonly commentBox = document.createElement('blockquote');
  private readonly finishStatus = document.createElement('p');
  private readonly saveBtn = document.createElement('button');
  private readonly shareBtn = document.createElement('button');
  private readonly galleryGrid = document.createElement('div');

  // Offscreen canvases (all 2D, 0 WebGL resources)
  private readonly refCanvas = document.createElement('canvas');
  private readonly refCtx: CanvasRenderingContext2D;
  private readonly styledRefCanvas = document.createElement('canvas');
  private readonly styledRefCtx: CanvasRenderingContext2D;
  private readonly underCanvas = document.createElement('canvas');
  private readonly underCtx: CanvasRenderingContext2D;
  private readonly paintCanvas = document.createElement('canvas');
  private readonly paintCtx: CanvasRenderingContext2D;
  private refPixels: Uint8ClampedArray | null = null;
  private styledRefReady = false;
  private underReady = false;
  private needsRefCapture = true;
  private readonly undoStack: ImageData[] = [];
  private readonly coveredCells = new Uint8Array(GRID_X * GRID_Y);

  // Brush & interaction state
  private swatches: readonly PaletteSwatch[] = [];
  private activeSwatchIndex = 0;
  private activeBrushIndex = 1;
  private activePointerId: number | null = null;
  private lastPt: { x: number; y: number } | null = null;
  private activeStrokeId = 0;

  // Live scene & camera restoration state
  private openFlag = false;
  private mode: 'paint' | 'finish' | 'gallery' = 'paint';
  private elapsedSec = 0;
  private refRefreshTimer = 0;
  private lastHeadAngle = 0;
  private toastTimer = 0;
  private dustCooldown = 0;
  private seed = 1;
  private titleIndex = 0;
  private currentComment = '';
  private currentTitle = '';
  private currentPaintingId: string | null = null;
  private titleEdited = false;
  private storageWriteFailed = false;
  private renderToken = 0;
  private readonly storageKey: string;
  private framedCanvas: HTMLCanvasElement | null = null;
  private shareFile: File | null = null;
  private savedCamera: { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number } | null = null;
  private readonly lookTarget = new THREE.Vector3();
  private gallery: SavedPainting[] = [];
  private readonly keyHandler: (ev: KeyboardEvent) => void;

  constructor(private readonly host: BullPaintHost) {
    ensureStyles();
    this.storageKey = galleryStorageKey(host.mailMode);
    this.canvas.width = CW; this.canvas.height = CH; this.canvas.id = 'bullPaintCanvas';
    this.canvas.setAttribute('aria-label', 'Painting canvas of the Highland bull on Mabou Mines Road');
    this.ctx = this.canvas.getContext('2d')!;

    this.refCanvas.width = CW; this.refCanvas.height = CH;
    this.refCtx = this.refCanvas.getContext('2d', { willReadFrequently: true })!;
    this.styledRefCanvas.width = CW; this.styledRefCanvas.height = CH;
    this.styledRefCtx = this.styledRefCanvas.getContext('2d')!;
    this.underCanvas.width = CW; this.underCanvas.height = CH;
    this.underCtx = this.underCanvas.getContext('2d')!;
    this.paintCanvas.width = CW; this.paintCanvas.height = CH;
    this.paintCtx = this.paintCanvas.getContext('2d', { willReadFrequently: true })!;

    this.drawBlankLinen();
    this.buildDom();

    this.keyHandler = (ev: KeyboardEvent) => {
      if (!this.openFlag) return;
      if (ev.code === 'Escape') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        this.handleEscape();
        return;
      }
      const typing = ev.target instanceof HTMLElement && ev.target.closest('input,textarea');
      if (typing) {
        ev.stopPropagation();
        return;
      }
      if (this.mode === 'paint') {
        if (ev.key >= '1' && ev.key <= '7') {
          const idx = Number(ev.key) - 1;
          if (idx < this.swatches.length) { ev.stopImmediatePropagation(); this.selectSwatch(idx); }
        } else if (ev.code === 'BracketLeft') {
          ev.stopImmediatePropagation();
          this.selectBrush(Math.max(0, this.activeBrushIndex - 1));
        } else if (ev.code === 'BracketRight') {
          ev.stopImmediatePropagation();
          this.selectBrush(Math.min(BRUSH_RADII.length - 1, this.activeBrushIndex + 1));
        } else if ((ev.metaKey || ev.ctrlKey) && ev.code === 'KeyZ') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          this.undo();
        }
      }
    };
    addEventListener('keydown', this.keyHandler, true);
  }

  get busy(): boolean { return this.openFlag; }
  get viewMode(): 'paint' | 'finish' | 'gallery' { return this.mode; }

  handleEscape(): void {
    if (!this.openFlag) return;
    if (this.mode === 'gallery') this.showMode('paint');
    else this.leave(false);
  }

  private buildDom(): void {
    this.root.id = 'bullPaintModal';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Paint the Highland bull');
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) {
      this.root.addEventListener(ev, e => e.stopPropagation());
    }

    // Top bar
    const top = document.createElement('div');
    top.id = 'bullPaintTop';
    this.leaveBtn.type = 'button';
    this.leaveBtn.className = 'bpLeave';
    this.leaveBtn.id = 'bullPaintLeave';
    this.leaveBtn.textContent = this.host.touch ? '← BACK' : '← LEAVE · Esc';
    this.leaveBtn.addEventListener('click', () => this.leave(false));

    const pills = document.createElement('div');
    pills.className = 'bpPills';
    this.clockPill.className = 'bpPill bpClock';
    this.clockPill.id = 'bullPaintClock';
    this.clockPill.hidden = !this.host.mailMode;
    this.coveragePill.className = 'bpPill';
    this.coveragePill.id = 'bullPaintCoverage';
    this.coveragePill.textContent = 'CANVAS · 0%';
    pills.append(this.clockPill, this.coveragePill);
    top.append(this.leaveBtn, pills);

    // Paint stage
    this.stage.id = 'bullPaintStage';
    const easelCol = document.createElement('div');
    easelCol.id = 'bullPaintEaselCol';
    const frame = document.createElement('div');
    frame.id = 'bullPaintFrame';
    this.canvasHint.id = 'bullPaintCanvasHint';
    this.canvasHint.textContent = 'drag to paint · live view';
    frame.append(this.canvas, this.canvasHint);

    this.toast.id = 'bullPaintToast';
    this.toast.setAttribute('role', 'status');
    this.toast.hidden = true;
    easelCol.append(frame, this.toast);

    const tray = document.createElement('aside');
    tray.id = 'bullPaintTray';
    const trayHead = document.createElement('div');
    trayHead.className = 'bpTrayHead';
    this.paletteLabel.textContent = 'PALETTE · Ochre Coat';
    this.galleryBtn.type = 'button';
    this.galleryBtn.className = 'bpGalleryBtn';
    this.galleryBtn.id = 'bullPaintGalleryOpen';
    this.galleryBtn.addEventListener('click', () => this.openGallery());
    trayHead.append(this.paletteLabel, this.galleryBtn);

    this.swatchesBox.id = 'bullPaintSwatches';

    const tools = document.createElement('div');
    tools.id = 'bullPaintTools';
    BRUSH_RADII.forEach((rad, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bpBrush';
      btn.dataset.brush = String(i);
      btn.setAttribute('aria-label', i === 0 ? 'Small brush' : i === 1 ? 'Medium brush' : 'Broad brush');
      btn.setAttribute('aria-pressed', i === this.activeBrushIndex ? 'true' : 'false');
      const dot = document.createElement('i');
      const size = i === 0 ? 10 : i === 1 ? 16 : 24;
      dot.style.width = `${size}px`; dot.style.height = `${size}px`;
      btn.appendChild(dot);
      btn.addEventListener('click', () => this.selectBrush(i));
      tools.appendChild(btn);
    });

    this.undoBtn.type = 'button';
    this.undoBtn.className = 'bpSmallBtn';
    this.undoBtn.id = 'bullPaintUndo';
    this.undoBtn.textContent = 'UNDO';
    this.undoBtn.addEventListener('click', () => this.undo());

    this.clearBtn.type = 'button';
    this.clearBtn.className = 'bpSmallBtn';
    this.clearBtn.id = 'bullPaintClear';
    this.clearBtn.textContent = 'CLEAR';
    this.clearBtn.addEventListener('click', () => this.clearCanvas());
    tools.append(this.undoBtn, this.clearBtn);

    this.finishBtn.type = 'button';
    this.finishBtn.id = 'bullPaintFinishBtn';
    this.finishBtn.textContent = 'SIGN & FINISH';
    this.finishBtn.addEventListener('click', () => this.openFinishView());

    const foot = document.createElement('p');
    foot.id = 'bullPaintFootNote';
    foot.textContent = 'No timer · leave & resume anytime · saved on device only';

    tray.append(trayHead, this.swatchesBox, tools, this.finishBtn, foot);
    this.stage.append(easelCol, tray);

    // Finish / signed view
    this.finishPanel.id = 'bullPaintFinishPanel';
    this.finishPanel.hidden = true;
    const finishGrid = document.createElement('div');
    finishGrid.className = 'bpFinishGrid';
    this.previewImg.className = 'bpPreviewImg';
    this.previewImg.id = 'bullPaintPreview';
    this.previewImg.alt = 'Finished framed painting of the Highland bull';

    const metaCol = document.createElement('div');
    metaCol.style.cssText = 'display:flex;flex-direction:column;gap:12px';
    const titleLabel = document.createElement('label');
    titleLabel.style.cssText = 'display:block;font:700 11px/1.2 ui-monospace,Menlo,monospace;color:#b8c8d0;letter-spacing:.06em';
    titleLabel.textContent = 'PAINTING TITLE';
    const titleRow = document.createElement('div');
    titleRow.className = 'bpTitleRow';
    this.titleInput.type = 'text';
    this.titleInput.id = 'bullPaintTitleInput';
    this.titleInput.maxLength = 60;
    this.titleInput.setAttribute('aria-label', 'Painting title');
    this.titleInput.addEventListener('input', () => {
      this.titleEdited = true;
      this.currentTitle = sanitizeTitle(this.titleInput.value, suggestTitle(this.paintingContext(), this.titleIndex));
      this.renderFramedCard();
    });
    const shuffleBtn = document.createElement('button');
    shuffleBtn.type = 'button';
    shuffleBtn.id = 'bullPaintShuffleTitle';
    shuffleBtn.textContent = 'NEW TITLE';
    shuffleBtn.addEventListener('click', () => {
      this.titleIndex++;
      this.titleEdited = true;
      this.currentTitle = suggestTitle(this.paintingContext(), this.titleIndex);
      this.titleInput.value = this.currentTitle;
      this.renderFramedCard();
    });
    titleRow.append(this.titleInput, shuffleBtn);

    this.commentBox.className = 'bpComment';
    this.commentBox.id = 'bullPaintComment';

    const finishActions = document.createElement('div');
    finishActions.className = 'bpFinishActions';
    this.saveBtn.type = 'button';
    this.saveBtn.id = 'bullPaintSave';
    this.saveBtn.className = 'bpPrimary';
    this.saveBtn.textContent = 'Save PNG';
    this.saveBtn.addEventListener('click', () => this.downloadPng());

    this.shareBtn.type = 'button';
    this.shareBtn.id = 'bullPaintShare';
    this.shareBtn.textContent = 'Share';
    this.shareBtn.hidden = typeof navigator === 'undefined' || typeof navigator.share !== 'function';
    this.shareBtn.addEventListener('click', () => { void this.sharePng(); });

    const keepPaintingBtn = document.createElement('button');
    keepPaintingBtn.type = 'button';
    keepPaintingBtn.id = 'bullPaintKeepPainting';
    keepPaintingBtn.textContent = 'Keep painting';
    keepPaintingBtn.addEventListener('click', () => this.showMode('paint'));

    const anotherBtn = document.createElement('button');
    anotherBtn.type = 'button';
    anotherBtn.id = 'bullPaintAnother';
    anotherBtn.textContent = 'Paint another';
    anotherBtn.addEventListener('click', () => {
      this.clearCanvas();
      this.host.state.discardDraft();
      this.currentPaintingId = null;
      this.titleEdited = false;
      this.showMode('paint');
    });

    const backRoadBtn = document.createElement('button');
    backRoadBtn.type = 'button';
    backRoadBtn.id = 'bullPaintDoneRoad';
    backRoadBtn.style.gridColumn = '1 / -1';
    backRoadBtn.textContent = this.host.touch ? 'Sign & back to road' : 'Sign & back to road · Esc';
    backRoadBtn.addEventListener('click', () => {
      this.saveCurrentToGallery();
      this.leave(true);
    });

    finishActions.append(this.saveBtn, this.shareBtn, keepPaintingBtn, anotherBtn, backRoadBtn);
    this.finishStatus.className = 'bpStatus';
    this.finishStatus.setAttribute('role', 'status');

    metaCol.append(titleLabel, titleRow, this.commentBox, finishActions, this.finishStatus);
    finishGrid.append(this.previewImg, metaCol);
    this.finishPanel.append(finishGrid);

    // Local gallery panel
    this.galleryPanel.id = 'bullPaintGalleryPanel';
    this.galleryPanel.hidden = true;
    const galHead = document.createElement('div');
    galHead.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px';
    const galTitle = document.createElement('h2');
    galTitle.style.cssText = 'margin:0;font:700 18px/1.2 system-ui,sans-serif';
    galTitle.textContent = 'Saved on this device';
    const galBack = document.createElement('button');
    galBack.type = 'button';
    galBack.style.cssText = 'min-height:44px;padding:8px 14px;border-radius:8px;border:1px solid #7c939b;background:#1e3038;color:#eef2f6;font:700 12px ui-monospace,Menlo,monospace;cursor:pointer';
    galBack.textContent = 'Back to easel';
    galBack.addEventListener('click', () => this.showMode('paint'));
    galHead.append(galTitle, galBack);
    this.galleryGrid.className = 'bpGalleryGrid';
    this.galleryPanel.append(galHead, this.galleryGrid);

    this.root.append(top, this.stage, this.finishPanel, this.galleryPanel);
    document.body.appendChild(this.root);

    this.bindCanvasPointers();
    this.rebuildPalette();
    this.loadGalleryFromStorage();
    this.syncButtons();
  }

  private rebuildPalette(): void {
    this.swatches = bullPalette(this.host.hatOn());
    this.swatchesBox.innerHTML = '';
    this.swatches.forEach((sw, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.swatch = sw.id;
      btn.style.background = sw.hex;
      btn.setAttribute('aria-label', sw.name);
      btn.setAttribute('aria-pressed', i === this.activeSwatchIndex ? 'true' : 'false');
      btn.addEventListener('click', () => this.selectSwatch(i));
      this.swatchesBox.appendChild(btn);
    });
    const active = this.swatches[this.activeSwatchIndex] ?? this.swatches[0];
    if (active) this.paletteLabel.textContent = `PALETTE · ${active.name}`;
  }

  private selectSwatch(index: number): void {
    this.activeSwatchIndex = Math.max(0, Math.min(this.swatches.length - 1, index));
    this.swatchesBox.querySelectorAll<HTMLButtonElement>('button').forEach((b, i) => {
      b.setAttribute('aria-pressed', i === this.activeSwatchIndex ? 'true' : 'false');
    });
    this.paletteLabel.textContent = `PALETTE · ${this.swatches[this.activeSwatchIndex].name}`;
  }

  private selectBrush(index: number): void {
    this.activeBrushIndex = Math.max(0, Math.min(BRUSH_RADII.length - 1, index));
    this.root.querySelectorAll<HTMLButtonElement>('.bpBrush').forEach((b, i) => {
      b.setAttribute('aria-pressed', i === this.activeBrushIndex ? 'true' : 'false');
    });
  }

  private bindCanvasPointers(): void {
    const toCanvasPt = (ev: PointerEvent) => {
      const r = this.canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(CW, (ev.clientX - r.left) * (CW / Math.max(1, r.width)))),
        y: Math.max(0, Math.min(CH, (ev.clientY - r.top) * (CH / Math.max(1, r.height)))),
      };
    };
    this.canvas.addEventListener('pointerdown', ev => {
      if (!this.openFlag || this.mode !== 'paint') return;
      if (this.activePointerId !== null) return;
      ev.preventDefault();
      this.canvas.setPointerCapture(ev.pointerId);
      this.activePointerId = ev.pointerId;
      this.pushUndo();
      this.activeStrokeId++;
      const pt = toCanvasPt(ev);
      this.lastPt = pt;
      this.dabStroke(pt.x, pt.y, 0.15);
      this.host.state.recordStroke(this.coverageRatio());
      this.compositeDisplay();
      this.syncButtons();
    });
    this.canvas.addEventListener('pointermove', ev => {
      if (ev.pointerId !== this.activePointerId || !this.lastPt || this.mode !== 'paint') return;
      ev.preventDefault();
      const pt = toCanvasPt(ev);
      this.paintSegment(this.lastPt.x, this.lastPt.y, pt.x, pt.y);
      this.lastPt = pt;
      this.host.state.setProgress(this.host.state.strokes, this.coverageRatio());
      this.compositeDisplay();
      this.syncButtons();
    });
    const endPointer = (ev: PointerEvent) => {
      if (ev.pointerId !== this.activePointerId) return;
      this.activePointerId = null;
      this.lastPt = null;
      try { this.canvas.releasePointerCapture(ev.pointerId); } catch { /* released */ }
    };
    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
  }

  private pushUndo(): void {
    try {
      this.undoStack.push(this.paintCtx.getImageData(0, 0, CW, CH));
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    } catch { /* ignore */ }
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.paintCtx.putImageData(prev, 0, 0);
    this.recomputeCoverageFromCanvas();
    this.host.state.setProgress(Math.max(0, this.host.state.strokes - 1), this.coverageRatio());
    this.compositeDisplay();
    this.syncButtons();
  }

  clearCanvas(): void {
    this.undoStack.length = 0;
    this.paintCtx.clearRect(0, 0, CW, CH);
    this.coveredCells.fill(0);
    this.host.state.setProgress(0, 0);
    this.compositeDisplay();
    this.syncButtons();
  }

  private drawBlankLinen(): void {
    const g = this.underCtx;
    g.fillStyle = '#ebe3ce';
    g.fillRect(0, 0, CW, CH);
    // Subtle woven linen grain
    g.fillStyle = 'rgba(182,168,138,0.14)';
    for (let x = 0; x < CW; x += 6) g.fillRect(x, 0, 1, CH);
    for (let y = 0; y < CH; y += 6) g.fillRect(0, y, CW, 1);
  }

  /** Build a gentle pencil/charcoal under-drawing from the live 3D snapshot on woven linen. */
  private buildUnderSketch(): void {
    this.drawBlankLinen();
    if (!this.refPixels) return;
    const g = this.underCtx;
    // Soft washed imprimatura so the canvas hints at warm coastal light even before painting
    g.save();
    g.globalAlpha = 0.12;
    g.drawImage(this.refCanvas, 0, 0);
    g.restore();

    // Downsampled 160x120 Sobel charcoal guide lines
    const sw = 160, sh = 120;
    const luma = new Float32Array(sw * sh);
    const px = this.refPixels;
    for (let y = 0; y < sh; y++) {
      const sy = y * 4;
      for (let x = 0; x < sw; x++) {
        const i = (sy * CW + x * 4) * 4;
        luma[y * sw + x] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      }
    }
    const sketch = document.createElement('canvas');
    sketch.width = sw; sketch.height = sh;
    const sg = sketch.getContext('2d')!;
    const out = sg.createImageData(sw, sh);
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const tl = luma[(y - 1) * sw + (x - 1)], tc = luma[(y - 1) * sw + x], tr = luma[(y - 1) * sw + (x + 1)];
        const ml = luma[y * sw + (x - 1)], mr = luma[y * sw + (x + 1)];
        const bl = luma[(y + 1) * sw + (x - 1)], bc = luma[(y + 1) * sw + x], br = luma[(y + 1) * sw + (x + 1)];
        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.hypot(gx, gy);
        if (mag > 28) {
          const idx = (y * sw + x) * 4;
          out.data[idx] = 72;
          out.data[idx + 1] = 64;
          out.data[idx + 2] = 54;
          out.data[idx + 3] = Math.min(115, Math.round((mag - 28) * 0.9));
        }
      }
    }
    sg.putImageData(out, 0, 0);
    g.save();
    g.imageSmoothingEnabled = true;
    g.drawImage(sketch, 0, 0, CW, CH);
    g.restore();
    sketch.width = sketch.height = 0;
    this.underReady = true;
  }

  private sampleRefRgb(x: number, y: number): [number, number, number] {
    if (!this.refPixels) {
      const sw = this.swatches[this.activeSwatchIndex] ?? this.swatches[0];
      return [sw.rgb[0], sw.rgb[1], sw.rgb[2]];
    }
    const ix = Math.max(0, Math.min(CW - 1, Math.round(x)));
    const iy = Math.max(0, Math.min(CH - 1, Math.round(y)));
    const i = (iy * CW + ix) * 4;
    return [this.refPixels[i], this.refPixels[i + 1], this.refPixels[i + 2]];
  }

  private paintSegment(x0: number, y0: number, x1: number, y1: number): void {
    const dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy);
    const rad = BRUSH_RADII[this.activeBrushIndex];
    const step = Math.max(3, rad * 0.32);
    const angle = dist > 0.5 ? Math.atan2(dy, dx) : 0.12;
    const count = Math.max(1, Math.ceil(dist / step));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      this.dabStroke(x0 + dx * t, y0 + dy * t, angle);
    }
  }

  /** Build a warm oil-painted reference layer from the live WebGL frame so brushwork reveals crisp detail. */
  private buildStyledRef(): void {
    const g = this.styledRefCtx;
    g.save();
    g.clearRect(0, 0, CW, CH);
    try { g.filter = 'contrast(1.08) saturate(1.16)'; } catch { /* unsupported */ }
    g.drawImage(this.refCanvas, 0, 0);
    g.filter = 'none';
    // Subtle woven linen canvas tooth so revealed areas feel painted on cloth
    g.fillStyle = 'rgba(246,238,218,0.06)';
    for (let x = 0; x < CW; x += 6) g.fillRect(x, 0, 1, CH);
    for (let y = 0; y < CH; y += 6) g.fillRect(0, y, CW, 1);
    g.restore();
    this.styledRefReady = true;
  }

  /** Lay down a bristle-edged oil brushstroke revealing the crisp live scene glazed with the chosen pigment. */
  private dabStroke(x: number, y: number, angle: number): void {
    const sw = this.swatches[this.activeSwatchIndex] ?? this.swatches[0];
    const rad = BRUSH_RADII[this.activeBrushIndex];
    const g = this.paintCtx;
    const [pr, pg, pb] = sw.rgb;
    const hash = (k: number) => {
      const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.71 + this.activeStrokeId * 1.7);
      return v - Math.floor(v);
    };

    g.save();
    g.beginPath();
    const bristles = 6;
    for (let b = 0; b < bristles; b++) {
      const frac = (b / (bristles - 1)) - 0.5;
      const oy = frac * rad * 1.15;
      const ox = (hash(b) - 0.5) * rad * 0.45;
      const rx = rad * (0.85 + hash(b + 11) * 0.35);
      const ry = Math.max(2.6, rad * (0.28 + hash(b + 23) * 0.14));
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const cx = x + ox * cos - oy * sin;
      const cy = y + ox * sin + oy * cos;
      g.moveTo(cx + rx * cos, cy + rx * sin);
      g.ellipse(cx, cy, rx, ry, angle, 0, Math.PI * 2);
    }
    g.clip();

    if (this.styledRefReady) {
      const pad = Math.ceil(rad * 1.65) + 4;
      const sx = Math.max(0, Math.floor(x - pad));
      const sy = Math.max(0, Math.floor(y - pad));
      const ex = Math.min(CW, Math.ceil(x + pad));
      const ey = Math.min(CH, Math.ceil(y + pad));
      if (ex > sx && ey > sy) {
        g.drawImage(this.styledRefCanvas, sx, sy, ex - sx, ey - sy, sx, sy, ex - sx, ey - sy);
      }
      // Subtle pigment glaze weighted by colour harmony so player choice shapes the mood without muddying detail
      const [sr, sg, sb] = this.sampleRefRgb(x, y);
      const diff = Math.hypot(sr - pr, sg - pg, sb - pb) / 441.67;
      const glaze = 0.08 + Math.min(0.14, diff * 0.15);
      g.fillStyle = `rgba(${pr},${pg},${pb},${glaze.toFixed(2)})`;
      g.fillRect(sx, sy, ex - sx, ey - sy);
    } else {
      g.fillStyle = `rgba(${pr},${pg},${pb},0.85)`;
      g.fillRect(x - rad * 2, y - rad * 2, rad * 4, rad * 4);
    }

    // Fine directional impasto bristle highlights & shadows along the stroke
    g.translate(x, y);
    g.rotate(angle);
    g.lineWidth = Math.max(1.1, rad * 0.09);
    for (let k = -2; k <= 2; k++) {
      const oy = k * rad * 0.34;
      const len = rad * (0.7 + hash(k + 40) * 0.45);
      g.strokeStyle = k % 2 === 0 ? 'rgba(255,248,232,0.11)' : 'rgba(24,18,12,0.09)';
      g.beginPath();
      g.moveTo(-len, oy);
      g.lineTo(len, oy);
      g.stroke();
    }
    g.restore();

    // Mark coverage cells touched by this dab
    const cellW = CW / GRID_X, cellH = CH / GRID_Y;
    const xMin = Math.max(0, Math.floor((x - rad * 0.9) / cellW));
    const xMax = Math.min(GRID_X - 1, Math.floor((x + rad * 0.9) / cellW));
    const yMin = Math.max(0, Math.floor((y - rad * 0.9) / cellH));
    const yMax = Math.min(GRID_Y - 1, Math.floor((y + rad * 0.9) / cellH));
    for (let cy = yMin; cy <= yMax; cy++) {
      for (let cx = xMin; cx <= xMax; cx++) this.coveredCells[cy * GRID_X + cx] = 1;
    }
  }

  /** Programmatic stroke helper for automated browser checks and accessibility. */
  applyStrokePath(points: readonly (readonly [number, number])[], swatchId?: string, brushIndex?: number): void {
    if (swatchId) {
      const idx = this.swatches.findIndex(s => s.id === swatchId);
      if (idx >= 0) this.selectSwatch(idx);
    }
    if (brushIndex !== undefined) this.selectBrush(brushIndex);
    if (!points.length) return;
    this.pushUndo();
    this.activeStrokeId++;
    const [x0, y0] = points[0];
    this.dabStroke(x0, y0, 0.1);
    for (let i = 1; i < points.length; i++) {
      this.paintSegment(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
    }
    this.host.state.recordStroke(this.coverageRatio());
    this.compositeDisplay();
    this.syncButtons();
  }

  private coverageRatio(): number {
    let filled = 0;
    for (let i = 0; i < this.coveredCells.length; i++) filled += this.coveredCells[i];
    return filled / this.coveredCells.length;
  }

  private recomputeCoverageFromCanvas(): void {
    this.coveredCells.fill(0);
    const img = this.paintCtx.getImageData(0, 0, CW, CH).data;
    const cellW = CW / GRID_X, cellH = CH / GRID_Y;
    for (let cy = 0; cy < GRID_Y; cy++) {
      const sy = Math.min(CH - 1, Math.floor((cy + 0.5) * cellH));
      for (let cx = 0; cx < GRID_X; cx++) {
        const sx = Math.min(CW - 1, Math.floor((cx + 0.5) * cellW));
        if (img[(sy * CW + sx) * 4 + 3] > 32) this.coveredCells[cy * GRID_X + cx] = 1;
      }
    }
  }

  private compositeDisplay(): void {
    const g = this.ctx;
    g.clearRect(0, 0, CW, CH);
    g.drawImage(this.underCanvas, 0, 0);
    g.drawImage(this.paintCanvas, 0, 0);
  }

  /** Apply gravel dust speckles across the wet paint when a vehicle passes too fast on Mabou Mines Road. */
  applyRoadDust(): void {
    if (!this.openFlag) return;
    this.host.state.recordDust();
    this.dustCooldown = 20;
    const g = this.paintCtx;
    g.save();
    let s = (this.host.state.dustHits * 7919 + this.host.state.strokes * 104729 + 13) >>> 0;
    const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 150; i++) {
      const x = rand() * CW;
      const y = CH * (0.25 + rand() * 0.75);
      const r = 1.2 + rand() * 3.6;
      const alpha = 0.24 + rand() * 0.32;
      g.fillStyle = `rgba(188,172,146,${alpha.toFixed(2)})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    this.compositeDisplay();
    this.showToast('Someone went by too fast. Road dust settled on the wet paint — brush over it or keep it.');
  }

  private showToast(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    this.toastTimer = 6.5;
  }

  private syncButtons(): void {
    const pct = Math.round(this.coverageRatio() * 100);
    this.coveragePill.textContent = `CANVAS · ${pct}%`;
    this.canvasHint.classList.toggle('faded', this.host.state.strokes > 0);
    this.undoBtn.disabled = this.undoStack.length === 0;
    this.clearBtn.disabled = this.host.state.strokes === 0;
    this.finishBtn.disabled = !this.host.state.canFinish();
  }

  private paintingContext() {
    return {
      hatOn: this.host.hatOn(),
      dustHits: this.host.state.dustHits,
      mailMode: this.host.mailMode,
      painterPresent: this.host.painterPresent(),
      coverage: this.coverageRatio(),
      seed: this.seed + this.host.day + this.host.state.completedCount,
    };
  }

  private showMode(next: 'paint' | 'finish' | 'gallery'): void {
    this.mode = next;
    this.stage.hidden = next !== 'paint';
    this.finishPanel.hidden = next !== 'finish';
    this.galleryPanel.hidden = next !== 'gallery';
  }

  openFinishView(): void {
    if (!this.openFlag) return;
    const ctx = this.paintingContext();
    if (!this.currentPaintingId) {
      this.currentPaintingId = `bp-${Date.now().toString(36)}-${this.seed}`;
      this.titleIndex = 0;
      this.titleEdited = false;
      this.currentTitle = suggestTitle(ctx, 0);
    } else if (!this.titleEdited) {
      this.currentTitle = suggestTitle(ctx, this.titleIndex);
    }
    this.currentComment = painterComment(ctx);
    this.titleInput.value = this.currentTitle;
    this.commentBox.innerHTML = '';
    this.commentBox.append(
      document.createTextNode(`“${this.currentComment}”`),
      Object.assign(document.createElement('span'), { textContent: '— THE PAINTER ON MABOU MINES ROAD' }),
    );
    this.finishStatus.textContent = '';
    this.renderFramedCard();
    this.showMode('finish');
  }

  private renderFramedCard(): void {
    const W = 1200, H = 960;
    const out = this.framedCanvas ?? document.createElement('canvas');
    out.width = W; out.height = H;
    this.framedCanvas = out;
    const g = out.getContext('2d')!;
    // Warm timber gallery frame
    g.fillStyle = '#4e331c';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#9c7143';
    g.lineWidth = 8;
    g.strokeRect(12, 12, W - 24, H - 24);
    // Archival cream mat
    g.fillStyle = '#efe8d6';
    g.fillRect(36, 36, W - 72, H - 72);
    // Painting inset (1040 x 780, exact 4:3)
    const px = 80, py = 64, pw = 1040, ph = 780;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(px + 4, py + 4, pw, ph);
    g.drawImage(this.underCanvas, px, py, pw, ph);
    g.drawImage(this.paintCanvas, px, py, pw, ph);
    g.strokeStyle = '#7c6b53';
    g.lineWidth = 2;
    g.strokeRect(px, py, pw, ph);

    // Subtle corner signature on the canvas
    g.save();
    g.font = 'italic 22px Georgia,serif';
    g.fillStyle = 'rgba(34,26,18,0.72)';
    g.textAlign = 'right';
    g.fillText('Mabou Mines Rd.', px + pw - 18, py + ph - 16);
    g.restore();

    // Museum plaque below painting
    const title = sanitizeTitle(this.currentTitle, 'Bull Behind the Guardrail');
    g.fillStyle = '#241c15';
    g.font = '700 30px Georgia,"Iowan Old Style",serif';
    g.textAlign = 'left';
    g.fillText(title, px, 888, 760);

    g.fillStyle = '#5c4e3e';
    g.font = '600 18px ui-monospace,Menlo,monospace';
    g.fillText(`Mabou Mines Road · Cape Breton · ${halifaxDateLabel()}`, px, 916, 760);

    g.textAlign = 'right';
    g.fillStyle = '#6d5b48';
    g.font = '700 18px system-ui,sans-serif';
    g.fillText(this.host.mailMode ? 'Mabou Mail Madness' : 'Just Drive · Mabou', px + pw, 904);
    g.textAlign = 'left';

    try { this.previewImg.src = out.toDataURL('image/png'); } catch { /* ignore */ }
    // Prepare File ahead of tap so iOS Safari can invoke navigator.share synchronously.
    // Guard with renderToken so late callbacks from earlier title edits never overwrite a newer render.
    const token = ++this.renderToken;
    this.shareFile = null;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      this.shareBtn.disabled = true;
      try {
        out.toBlob(blob => {
          if (token !== this.renderToken) return;
          if (blob) this.shareFile = new File([blob], `highland-bull-${halifaxStamp()}.png`, { type: 'image/png' });
          this.shareBtn.disabled = false;
        }, 'image/png');
      } catch {
        if (token === this.renderToken) this.shareBtn.disabled = false;
      }
    }
  }

  private saveCurrentToGallery(): void {
    const thumb = document.createElement('canvas');
    thumb.width = 320; thumb.height = 240;
    const tg = thumb.getContext('2d');
    if (!tg) return;
    tg.drawImage(this.underCanvas, 0, 0, 320, 240);
    tg.drawImage(this.paintCanvas, 0, 0, 320, 240);
    let dataUrl = '';
    try { dataUrl = thumb.toDataURL('image/jpeg', 0.78); } catch { return; }
    thumb.width = thumb.height = 0;
    const id = this.currentPaintingId ?? `bp-${Date.now().toString(36)}-${this.seed}`;
    this.currentPaintingId = id;
    const entry: SavedPainting = {
      id,
      title: sanitizeTitle(this.currentTitle, 'Bull Behind the Guardrail'),
      date: halifaxDateLabel(),
      comment: this.currentComment,
      hat: this.host.hatOn(),
      dataUrl,
    };
    const res = saveToGallery(getStorage(), entry, this.storageKey, this.gallery, this.storageWriteFailed);
    this.gallery = res.entries;
    if (!res.persisted) this.storageWriteFailed = true;
    this.syncGalleryButton();
  }

  private loadGalleryFromStorage(): void {
    if (!this.storageWriteFailed) {
      this.gallery = readGallery(getStorage(), this.storageKey, this.gallery);
    }
    this.syncGalleryButton();
  }

  private syncGalleryButton(): void {
    this.galleryBtn.hidden = this.gallery.length === 0;
    this.galleryBtn.textContent = `Saved (${this.gallery.length})`;
  }

  private openGallery(): void {
    this.loadGalleryFromStorage();
    this.galleryGrid.innerHTML = '';
    if (!this.gallery.length) {
      this.galleryGrid.append(Object.assign(document.createElement('p'), { textContent: 'No paintings saved on this device yet.' }));
    }
    for (const item of this.gallery) {
      const card = document.createElement('article');
      card.className = 'bpGalleryItem';
      const img = Object.assign(document.createElement('img'), { src: item.dataUrl, alt: item.title });
      const strong = Object.assign(document.createElement('strong'), { textContent: item.title });
      const date = Object.assign(document.createElement('small'), { textContent: `${item.date}${item.hat ? ' · Santa hat' : ''}` });
      const quote = Object.assign(document.createElement('p'), { textContent: `“${item.comment}”` });
      const btns = document.createElement('div');
      btns.className = 'bpGalBtns';
      const save = Object.assign(document.createElement('button'), { type: 'button', textContent: 'SAVE' });
      save.addEventListener('click', () => {
        const link = Object.assign(document.createElement('a'), { href: item.dataUrl, download: `highland-bull-${item.id}.jpg`, hidden: true });
        document.body.append(link); link.click(); link.remove();
      });
      const del = Object.assign(document.createElement('button'), { type: 'button', textContent: 'REMOVE' });
      del.addEventListener('click', () => {
        const res = removeFromGallery(getStorage(), item.id, this.storageKey, this.gallery, this.storageWriteFailed);
        this.gallery = res.entries;
        if (!res.persisted) this.storageWriteFailed = true;
        this.syncGalleryButton();
        this.openGallery();
      });
      btns.append(save, del);
      card.append(img, strong, date, quote, btns);
      this.galleryGrid.append(card);
    }
    this.showMode('gallery');
  }

  private downloadPng(): void {
    this.saveCurrentToGallery();
    if (!this.framedCanvas) this.renderFramedCard();
    const out = this.framedCanvas;
    if (!out) return;
    const name = `highland-bull-${halifaxStamp()}.png`;
    try {
      out.toBlob(blob => {
        if (!blob) { this.finishStatus.textContent = 'Could not export PNG here.'; return; }
        const url = URL.createObjectURL(blob);
        const link = Object.assign(document.createElement('a'), { href: url, download: name, hidden: true });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.finishStatus.textContent = 'Painting saved on this device.';
      }, 'image/png');
    } catch {
      this.finishStatus.textContent = 'Could not export PNG here.';
    }
  }

  private async sharePng(): Promise<void> {
    this.saveCurrentToGallery();
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return;
    const title = sanitizeTitle(this.currentTitle, 'Bull Behind the Guardrail');
    const brand = this.host.mailMode ? 'Mabou Mail Madness' : 'Just Drive · Mabou';
    const data: ShareData = { title: `${title} · ${brand}`, text: `${title} — painted on Mabou Mines Road.` };
    try {
      if (this.shareFile && navigator.canShare?.({ files: [this.shareFile] })) data.files = [this.shareFile];
    } catch { /* text only */ }
    try {
      await navigator.share(data);
      this.finishStatus.textContent = data.files ? 'Shared with the painting.' : 'Shared.';
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        this.finishStatus.textContent = 'Sharing did not work here. Use Save PNG instead.';
      }
    }
  }

  open(camera: THREE.PerspectiveCamera): void {
    if (this.openFlag) return;
    this.openFlag = true;
    this.savedCamera = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
    this.elapsedSec = 0;
    this.refRefreshTimer = 0;
    this.lastHeadAngle = 0;
    this.dustCooldown = 4;
    this.toastTimer = 0;
    this.toast.hidden = true;
    this.seed = (this.seed + 1) % 997;
    this.host.state.openEasel();
    this.rebuildPalette();
    this.loadGalleryFromStorage();
    if (!this.host.state.hasDraft) {
      this.clearCanvas();
      this.underReady = false;
      this.currentPaintingId = null;
      this.titleEdited = false;
    }
    this.needsRefCapture = true;
    this.showMode('paint');
    this.root.hidden = false;
    document.body.classList.add('bullPaintOn');
    this.updateClockPill();
    this.syncButtons();
  }

  leave(finished = false): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.activePointerId = null;
    this.lastPt = null;
    this.root.hidden = true;
    document.body.classList.remove('bullPaintOn');
    this.host.setBullLook(null, 0);
    this.host.state.leaveEasel(finished);
    if (finished) {
      this.clearCanvas();
      this.currentPaintingId = null;
      this.titleEdited = false;
    }
    this.host.onClose();
  }

  closeForShiftEnd(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.activePointerId = null;
    this.lastPt = null;
    this.root.hidden = true;
    document.body.classList.remove('bullPaintOn');
    this.host.setBullLook(null, 0);
    this.host.state.closeForShiftEnd();
    this.host.onClose();
  }

  restoreCamera(camera: THREE.PerspectiveCamera): void {
    if (!this.savedCamera) return;
    camera.position.copy(this.savedCamera.pos);
    camera.quaternion.copy(this.savedCamera.quat);
    if (camera.fov !== this.savedCamera.fov) {
      camera.fov = this.savedCamera.fov;
      camera.updateProjectionMatrix();
    }
    this.savedCamera = null;
  }

  /** Aim the 3D camera from the safe uphill easel stance toward the Highland bull, guardrail and sea. */
  aimCamera(camera: THREE.PerspectiveCamera): void {
    if (!this.openFlag) return;
    const { stance } = this.host;
    const bull = this.host.bullPosition();
    const standGround = this.host.groundAt(stance.x, stance.z) ?? bull?.y ?? 54;
    const bx = bull?.x ?? (stance.x + Math.sin(stance.headingToBull) * stance.distToBull);
    const by = bull?.y ?? standGround;
    const bz = bull?.z ?? (stance.z - Math.cos(stance.headingToBull) * stance.distToBull);
    camera.position.set(stance.x, standGround + BULL_PAINT.easelEyeHeight, stance.z);
    // Aim slightly above shoulder height so bull, horns, Santa hat, guardrail and Gulf horizon fill the 4:3 frame
    this.lookTarget.set(bx, by + 0.92, bz);
    camera.lookAt(this.lookTarget);
    const portrait = typeof innerWidth !== 'undefined' && innerWidth < innerHeight;
    const targetFov = portrait ? 31 : 19;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
  }

  private updateClockPill(): void {
    if (!this.host.mailMode) { this.clockPill.hidden = true; return; }
    this.clockPill.hidden = false;
    const txt = this.host.shiftClockText();
    this.clockPill.textContent = txt ? `${txt} · RUNNING` : 'SHIFT RUNNING';
  }

  update(dt: number): void {
    if (!this.openFlag) return;
    this.elapsedSec += dt;
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast.hidden = true;
    }
    if (this.dustCooldown > 0) this.dustCooldown = Math.max(0, this.dustCooldown - dt);
    this.updateClockPill();

    // Gentle periodic bull head turn while posing
    const headAngle = bullHeadTurnAt(this.elapsedSec);
    this.host.setBullLook({ x: this.host.stance.x, z: this.host.stance.z }, headAngle);
    this.refRefreshTimer += dt;
    if (Math.abs(headAngle - this.lastHeadAngle) > 0.08 || this.refRefreshTimer >= 3.5) {
      this.lastHeadAngle = headAngle;
      this.refRefreshTimer = 0;
      this.needsRefCapture = true;
    }

    // Check actual passing vehicles on Mabou Mines Road against the shared painterDust rule
    if (this.dustCooldown <= 0 && this.mode === 'paint') {
      const wet = this.host.wetWeather();
      const { stance } = this.host;
      for (const v of this.host.passingVehicles()) {
        const dist = Math.hypot(v.x - stance.x, v.z - stance.z);
        if (passingVehicleDustsPaint({
          speed: v.speed,
          distance: dist,
          roadDistance: v.roadDistance,
          halfWidth: stance.halfWidth,
          kind: stance.kind,
          wetWeather: wet,
          strokes: this.host.state.strokes,
        })) {
          this.applyRoadDust();
          break;
        }
      }
    }
  }

  /** Capture a cropped 4:3 snapshot of the live WebGL canvas right after drawWorld(). */
  afterWorld(glCanvas: HTMLCanvasElement): void {
    if (!this.openFlag || !this.needsRefCapture) return;
    if (glCanvas.width < 16 || glCanvas.height < 16) return;
    this.needsRefCapture = false;
    const sw = glCanvas.width, sh = glCanvas.height;
    const targetAspect = CW / CH;
    let sx = 0, sy = 0, cw = sw, ch = sh;
    if (sw / sh > targetAspect) {
      cw = sh * targetAspect;
      sx = (sw - cw) * 0.5;
    } else {
      ch = sw / targetAspect;
      sy = (sh - ch) * 0.5;
    }
    this.refCtx.drawImage(glCanvas, sx, sy, cw, ch, 0, 0, CW, CH);
    this.buildStyledRef();
    try {
      this.refPixels = this.refCtx.getImageData(0, 0, CW, CH).data;
    } catch {
      this.refPixels = null;
    }
    if (!this.underReady && this.refPixels) {
      this.buildUnderSketch();
      this.compositeDisplay();
    }
  }

  dispose(): void {
    this.leave(false);
    removeEventListener('keydown', this.keyHandler, true);
    this.root.remove();
    this.refCanvas.width = this.refCanvas.height = 0;
    this.styledRefCanvas.width = this.styledRefCanvas.height = 0;
    this.underCanvas.width = this.underCanvas.height = 0;
    this.paintCanvas.width = this.paintCanvas.height = 0;
    if (this.framedCanvas) this.framedCanvas.width = this.framedCanvas.height = 0;
  }
}
