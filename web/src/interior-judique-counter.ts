/**
 * Wayne’s — Post Office Counter interior (InteriorGame).
 * The player stands behind the varnished wooden mail counter inside Wayne’s in Judique
 * while stylized, faceless neighbours walk in from Highway 19 to complain about their mail service.
 * Shadow-free, low draw counts, responsive desktop and phone overlay controls.
 * Real store name used with the store’s permission; customers stay invented. No real postal service name or logo, no real residents’ names.
 */
import * as THREE from 'three';
import type { Door, InteriorGame, InteriorResult } from './interiors';
import { Mesher, type RGB } from './yard-kit';
import type { Input } from './vehicle';
import {
  CounterSession,
  JUDIQUE_COUNTER_DOOR_ID,
  JUDIQUE_COUNTER_DOOR_RADIUS,
  JUDIQUE_COUNTER_TITLE,
  JUDIQUE_STORE_NAME,
  counterDoorWorld,
  type CounterComplaintInput,
  type CustomerOutfit,
  type CustomerProp,
} from './judique-counter-rules';

const PANEL_CSS = `
#counterPanel{position:fixed;z-index:8;left:50%;bottom:max(14px,env(safe-area-inset-bottom,0px));transform:translateX(-50%);
  width:min(580px,calc(100% - 24px));box-sizing:border-box;padding:14px 16px;border-radius:10px;
  background:rgba(16,24,28,.94);border:1px solid #8f7e60;border-top:3px solid #d0632e;color:#eef2f6;
  font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 12px 44px #0009}
#counterPanel .cntTag{font:700 11px/1.3 ui-monospace,Menlo,monospace;letter-spacing:.11em;text-transform:uppercase;color:#efbb68;margin:0 0 6px}
#counterPanel .cntSpeech{margin:0 0 10px;color:#eef2f6;font-size:15px}
#counterPanel .cntQuote{margin:0 0 12px;padding:10px 12px;border-left:3px solid #d0632e;background:rgba(255,255,255,.06);border-radius:4px}
#counterPanel .cntQuote strong{display:block;font-size:12px;color:#efbb68;margin-bottom:3px}
#counterPanel .cntQuote p{margin:0;font-style:italic;color:#f5f0e2}
#counterPanel .cntActions{display:grid;gap:8px}
#counterPanel button{min-height:46px;padding:9px 13px;border-radius:7px;border:1px solid #7f8d96;background:#22323c;color:#fff;
  font:600 14px/1.3 system-ui,sans-serif;cursor:pointer;text-align:left;touch-action:manipulation;box-sizing:border-box}
#counterPanel button.primary{background:#b85225;border-color:#e59d6d;font-weight:700;text-align:center}
#counterPanel button.primary:active{background:#d46a37}
#counterPanel button:focus-visible{outline:3px solid #fff;outline-offset:2px}
body.counterIndoor #tcTrack,body.counterIndoor #tcBrake,body.counterIndoor #tcGo,body.counterIndoor #tcSteer,body.counterIndoor #phoneStatus{display:none!important}
@media(max-width:600px){
  body.counterIndoor #pauseButton{display:none!important}
  #counterPanel{padding:11px 12px;font-size:13px;width:calc(100% - 16px);bottom:max(10px,env(safe-area-inset-bottom,0px))}
  #counterPanel .cntSpeech{font-size:13.5px;margin-bottom:8px}
  #counterPanel .cntQuote{padding:8px 10px;margin-bottom:9px}
  #counterPanel button{min-height:44px;font-size:13px;padding:8px 11px}
}
@media(max-height:450px){
  #counterPanel{padding:8px 12px;max-height:58dvh;overflow-y:auto}
  #counterPanel .cntSpeech{margin-bottom:6px;font-size:13px}
  #counterPanel .cntQuote{padding:6px 10px;margin-bottom:8px}
  #counterPanel button{min-height:40px;padding:6px 10px;font-size:12.5px}
}
`;

let styleInjected = false;
function ensurePanelStyle(): void {
  if (styleInjected || typeof document === 'undefined') return;
  styleInjected = true;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: PANEL_CSS }));
}

function rgb(hex: number): RGB {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

function makeCanvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) return undefined;
  paint(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function boxMesh(
  geo: THREE.BufferGeometry[],
  mat: THREE.Material[],
  w: number, h: number, d: number,
  color: number,
  x: number, y: number, z: number,
  map?: THREE.Texture,
): THREE.Mesh {
  const g = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.MeshLambertMaterial({ color, ...(map ? { map } : {}) });
  geo.push(g); mat.push(m);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = false;
  return mesh;
}

function stopPanelPointer(el: HTMLElement): void {
  for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel']) {
    el.addEventListener(ev, e => e.stopPropagation());
  }
}

function modalOverlayOpen(): boolean {
  if (typeof document === 'undefined' || !document.getElementById) return false;
  const pause = document.getElementById('pauseScreen');
  if (pause && !pause.hidden) return true;
  if (document.getElementById('settings')?.classList.contains('open')) return true;
  const title = document.getElementById('title');
  if (title && !title.hidden && !title.classList.contains('gone')) return true;
  return false;
}

function focusedOnControl(ev: KeyboardEvent): boolean {
  const t = ev.target;
  return typeof HTMLElement !== 'undefined' && t instanceof HTMLElement && t.closest('button, input, select, textarea, a[href]') !== null;
}

function keyHint(label: string, touch: boolean): string {
  return touch ? label : `${label} · Space`;
}

interface CustomerFigure {
  readonly root: THREE.Group;
  readonly head: THREE.Group;
  readonly rightArm: THREE.Group;
  dispose(): void;
}

const OUTFIT_PALETTE: Record<CustomerOutfit, { coat: RGB; shirt: RGB; pants: RGB; hat: RGB; accent: RGB }> = {
  plaid: { coat: rgb(0x9a2e28), shirt: rgb(0x28323c), pants: rgb(0x364758), hat: rgb(0x2c3e32), accent: rgb(0xd9b86c) },
  slicker: { coat: rgb(0xd4a428), shirt: rgb(0x2b3c4a), pants: rgb(0x2d353d), hat: rgb(0xc49520), accent: rgb(0x28313a) },
  parka: { coat: rgb(0x284360), shirt: rgb(0xe6e0d2), pants: rgb(0x3a3734), hat: rgb(0x7c2529), accent: rgb(0xd8cfc0) },
  fleece: { coat: rgb(0x385e47), shirt: rgb(0xc9bfa8), pants: rgb(0x3c434a), hat: rgb(0x4b4640), accent: rgb(0x70563c) },
  cardigan: { coat: rgb(0x6e3142), shirt: rgb(0xf0eadc), pants: rgb(0x34383e), hat: rgb(0x8c7a62), accent: rgb(0xd6c39c) },
};

const SKIN = rgb(0xd5aa89);
const BOOT = rgb(0x24292e);
const PAPER = rgb(0xf3eee0);
const FLYER_COL = rgb(0xe0c86e);
const PARCEL_COL = rgb(0xa87c52);
const TAPE_COL = rgb(0xd9ccb2);

/** Stylized faceless geometric walk-in customer (facing +Z toward the clerk behind the counter). */
function buildCustomerFigure(outfit: CustomerOutfit, prop: CustomerProp): CustomerFigure {
  const p = OUTFIT_PALETTE[outfit];
  const root = new THREE.Group();
  root.name = `Customer (${outfit}, ${prop})`;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const geometries: THREE.BufferGeometry[] = [];
  const meshOf = (m: Mesher, name: string): THREE.Mesh => {
    const g = m.geometry();
    geometries.push(g);
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = false;
    return mesh;
  };

  const body = new Mesher();
  for (const side of [-1, 1]) {
    body.box(side * 0.12, 0.42, 0, 0.16, 0.72, 0.19, p.pants);
    body.box(side * 0.12, 0.06, 0.04, 0.18, 0.12, 0.28, BOOT);
  }
  body.box(0, 1.06, 0, 0.48, 0.64, 0.28, p.coat);
  body.box(0, 1.21, 0.145, 0.15, 0.26, 0.025, p.shirt);
  body.box(0, 1.06, 0.148, 0.04, 0.44, 0.015, p.accent);
  // Left arm resting at side
  body.box(-0.30, 1.08, 0.02, 0.13, 0.48, 0.14, p.coat);
  body.box(-0.30, 0.80, 0.04, 0.10, 0.10, 0.10, SKIN);
  root.add(meshOf(body, 'customer-body'));

  const head = new THREE.Group();
  head.position.set(0, 1.42, 0);
  const hm = new Mesher();
  hm.box(0, 0.04, 0, 0.12, 0.09, 0.12, SKIN);
  hm.box(0, 0.19, 0.01, 0.22, 0.25, 0.22, SKIN);
  // Knit toque or brimmed cap (faceless, matching boss-character.ts)
  hm.box(0, 0.33, 0, 0.245, 0.12, 0.245, p.hat);
  if (outfit === 'plaid' || outfit === 'parka') {
    hm.box(0, 0.42, 0, 0.09, 0.08, 0.09, p.accent); // pom-pom toque
  } else if (outfit === 'slicker') {
    hm.box(0, 0.28, 0.08, 0.30, 0.03, 0.32, p.hat); // rain brim
  }
  head.add(meshOf(hm, 'customer-head'));
  root.add(head);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.30, 1.28, 0.02);
  const am = new Mesher();
  am.box(0, -0.14, 0.02, 0.13, 0.30, 0.14, p.coat);
  am.box(-0.04, -0.26, 0.18, 0.11, 0.11, 0.30, p.coat);
  am.box(-0.06, -0.26, 0.34, 0.10, 0.09, 0.10, SKIN);
  if (prop === 'flyer') {
    am.box(-0.07, -0.22, 0.42, 0.24, 0.30, 0.025, FLYER_COL);
    am.box(-0.07, -0.20, 0.435, 0.18, 0.06, 0.01, rgb(0xb8352f));
  } else if (prop === 'parcel') {
    am.box(-0.10, -0.20, 0.44, 0.30, 0.22, 0.24, PARCEL_COL);
    am.box(-0.10, -0.20, 0.44, 0.31, 0.04, 0.05, TAPE_COL);
  } else {
    am.box(-0.07, -0.24, 0.42, 0.22, 0.14, 0.018, PAPER);
  }
  rightArm.add(meshOf(am, 'customer-arm'));
  root.add(rightArm);

  return {
    root,
    head,
    rightArm,
    dispose() {
      for (const g of geometries) g.dispose();
      material.dispose();
    },
  };
}

export interface JudiqueCounterOptions {
  readonly day: number;
  readonly complaints?: readonly CounterComplaintInput[];
  readonly touch?: boolean;
}

/**
 * Cozy rural general store interior viewed from behind the mail counter.
 * Walk-in neighbours step up from the front shop door one by one with mail complaints.
 */
export class JudiqueCounterInterior implements InteriorGame {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 35);
  readonly session: CounterSession;
  result: InteriorResult | null = null;
  private readonly geo: THREE.BufferGeometry[] = [];
  private readonly mat: THREE.Material[] = [];
  private readonly tex: THREE.Texture[] = [];
  private readonly bell: THREE.Group;
  private figure: CustomerFigure | null = null;
  private figureId = '';
  private readonly size = new THREE.Vector2();
  private readonly panel: HTMLDivElement | null = null;
  private readonly tagEl: HTMLParagraphElement | null = null;
  private readonly speechEl: HTMLParagraphElement | null = null;
  private readonly quoteBox: HTMLDivElement | null = null;
  private readonly quoteWho: HTMLElement | null = null;
  private readonly quoteText: HTMLParagraphElement | null = null;
  private readonly actionsEl: HTMLDivElement | null = null;
  private readonly onKeyDown: (ev: KeyboardEvent) => void;
  private readonly touch: boolean;
  private elapsed = 0;
  private bellTimer = 0;
  private lookAngle = 0;
  private paintedKey = '';

  constructor(options: JudiqueCounterOptions) {
    this.touch = !!options.touch;
    this.session = new CounterSession(options.day, options.complaints ?? []);
    this.scene.background = new THREE.Color(0x232a2c);
    this.scene.add(new THREE.HemisphereLight(0xfff5e0, 0x6e5e4b, 2.0));
    const key = new THREE.DirectionalLight(0xffecc8, 0.85);
    key.position.set(1.8, 3.6, 2.2);
    key.castShadow = false;
    this.scene.add(key);

    // Warm varnished wood-plank store floor
    const floorTex = makeCanvas(256, 256, g => {
      g.fillStyle = '#7b5b3e';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 === 0 ? '#725236' : '#826243';
        g.fillRect(i * 32, 0, 31, 256);
        g.fillStyle = '#4e3723';
        g.fillRect(i * 32 + 31, 0, 1, 256);
      }
    });
    if (floorTex) this.tex.push(floorTex);

    // Store & mail counter signboard (real store name used with permission; no real postal service name or logo)
    const signTex = makeCanvas(512, 112, g => {
      g.fillStyle = '#20382e'; g.fillRect(0, 0, 512, 112);
      g.strokeStyle = '#d8b46c'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 102);
      g.fillStyle = '#f8f2e2'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 44px Georgia, serif'; g.fillText(JUDIQUE_STORE_NAME.toUpperCase(), 256, 39);
      g.fillStyle = '#efbb68'; g.font = '700 18px ui-monospace, monospace';
      g.fillText('MAIL COUNTER · PARCELS · STAMPS', 256, 82);
    });
    if (signTex) this.tex.push(signTex);

    // Community bulletin board beside the front door
    const boardTex = makeCanvas(256, 160, g => {
      g.fillStyle = '#8b6844'; g.fillRect(0, 0, 256, 160);
      g.strokeStyle = '#533b24'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 152);
      g.fillStyle = '#f4efe0'; g.fillRect(18, 20, 68, 52);
      g.fillStyle = '#e7d27e'; g.fillRect(98, 22, 58, 46);
      g.fillStyle = '#d6e3df'; g.fillRect(168, 18, 66, 62);
      g.fillStyle = '#f4efe0'; g.fillRect(30, 88, 76, 48);
      g.fillStyle = '#e6c3a5'; g.fillRect(122, 92, 96, 44);
    });
    if (boardTex) this.tex.push(boardTex);

    // Room shell (6.4 m wide × 6.2 m deep × 3.2 m tall) — clerk behind counter at +Z looking toward front door at -Z
    this.scene.add(
      boxMesh(this.geo, this.mat, 6.4, 0.1, 6.4, 0xffffff, 0, -0.05, -0.6, floorTex),
      boxMesh(this.geo, this.mat, 6.4, 3.2, 0.16, 0xd8cdb4, 0, 1.6, -3.7),     // front shop wall (-Z)
      boxMesh(this.geo, this.mat, 6.4, 1.0, 0.18, 0x8b6b49, 0, 0.5, -3.68),    // front wainscot
      boxMesh(this.geo, this.mat, 0.16, 3.2, 6.4, 0xd0c4aa, -3.15, 1.6, -0.6), // left wall
      boxMesh(this.geo, this.mat, 0.16, 3.2, 6.4, 0xd0c4aa, 3.15, 1.6, -0.6),  // right wall
      boxMesh(this.geo, this.mat, 6.4, 0.16, 6.4, 0xe8e2d2, 0, 3.2, -0.6),     // ceiling
      // Front glazed shop door (left-of-centre at x=-0.1) looking out to Cape Breton daylight
      boxMesh(this.geo, this.mat, 1.24, 2.24, 0.10, 0x4b3828, -0.1, 1.12, -3.60),
      boxMesh(this.geo, this.mat, 0.92, 1.18, 0.12, 0x9ec4d8, -0.1, 1.54, -3.59),
      // Two sunny front shop windows flanking the door
      boxMesh(this.geo, this.mat, 1.26, 1.16, 0.10, 0xf2efe6, -1.9, 1.62, -3.60),
      boxMesh(this.geo, this.mat, 1.12, 1.02, 0.12, 0xa8cde0, -1.9, 1.62, -3.59),
      boxMesh(this.geo, this.mat, 1.26, 1.16, 0.10, 0xf2efe6, 1.75, 1.62, -3.60),
      boxMesh(this.geo, this.mat, 1.12, 1.02, 0.12, 0xa8cde0, 1.75, 1.62, -3.59),
      // "WAYNE’S · MAIL COUNTER" signboard mounted above the front door
      boxMesh(this.geo, this.mat, 2.75, 0.60, 0.08, 0xffffff, 0, 2.68, -3.56, signTex),
      // Community bulletin board on left wall
      boxMesh(this.geo, this.mat, 0.06, 0.88, 1.40, 0xffffff, -3.04, 1.82, -1.95, boardTex),
      // Warm pendant lamps along the store ceiling
      boxMesh(this.geo, this.mat, 0.04, 0.56, 0.04, 0x2a2f32, -1.1, 2.86, -1.1),
      boxMesh(this.geo, this.mat, 0.42, 0.16, 0.42, 0x2c4b3c, -1.1, 2.54, -1.1),
      boxMesh(this.geo, this.mat, 0.24, 0.05, 0.24, 0xfff0c4, -1.1, 2.45, -1.1),
      boxMesh(this.geo, this.mat, 0.04, 0.56, 0.04, 0x2a2f32, 1.1, 2.86, -1.1),
      boxMesh(this.geo, this.mat, 0.42, 0.16, 0.42, 0x2c4b3c, 1.1, 2.54, -1.1),
      boxMesh(this.geo, this.mat, 0.24, 0.05, 0.24, 0xfff0c4, 1.1, 2.45, -1.1),
    );

    // Brass shop bell mounted above the front door (rings & swings as each customer enters)
    this.bell = new THREE.Group();
    this.bell.position.set(0.32, 2.26, -3.48);
    this.bell.add(
      boxMesh(this.geo, this.mat, 0.04, 0.12, 0.04, 0x3b332a, 0, -0.06, 0),
      boxMesh(this.geo, this.mat, 0.11, 0.10, 0.11, 0xd8ad45, 0, -0.14, 0),
    );
    this.scene.add(this.bell);

    // Foreground wooden post office counter (clerk stands behind +Z, customers stand at -Z)
    this.scene.add(
      boxMesh(this.geo, this.mat, 3.6, 0.94, 0.72, 0x6f4d30, 0, 0.47, 0.30),    // counter cabinet
      boxMesh(this.geo, this.mat, 3.74, 0.07, 0.86, 0x9b7048, 0, 0.97, 0.30),   // varnished counter top
      // Brass parcel scale on left side of counter
      boxMesh(this.geo, this.mat, 0.30, 0.18, 0.26, 0x384b44, -0.92, 1.10, 0.28),
      boxMesh(this.geo, this.mat, 0.32, 0.03, 0.26, 0xc7a34b, -0.92, 1.22, 0.28),
      // Open complaint binder, rubber stamp & red ink pad in front of clerk
      boxMesh(this.geo, this.mat, 0.44, 0.05, 0.30, 0x7c2529, 0.06, 1.03, 0.42),
      boxMesh(this.geo, this.mat, 0.38, 0.02, 0.25, 0xf3eee0, 0.06, 1.06, 0.42),
      boxMesh(this.geo, this.mat, 0.14, 0.03, 0.10, 0xa82e2a, 0.46, 1.02, 0.38),
      boxMesh(this.geo, this.mat, 0.06, 0.11, 0.06, 0x624328, 0.62, 1.06, 0.38),
      // Waiting brown parcel & stamp box on right end of counter
      boxMesh(this.geo, this.mat, 0.34, 0.24, 0.26, 0xa87c52, 1.08, 1.13, 0.24),
      boxMesh(this.geo, this.mat, 0.18, 0.06, 0.14, 0xd8c89c, 0.76, 1.04, 0.16),
    );

    // Merged store shelving, grocery/hardware boxes & mail pigeonhole cubbies along left and right walls (1 draw!)
    const shelves = new Mesher();
    const wood = rgb(0x7c5a3c), woodDark = rgb(0x5b4029);
    // Right wall: wooden grocery shelves + colourful rural store goods
    shelves.box(2.76, 1.05, -1.65, 0.56, 2.0, 2.6, woodDark);
    for (const sy of [0.52, 1.02, 1.52, 1.98]) shelves.box(2.74, sy, -1.65, 0.60, 0.05, 2.64, wood);
    const shelfCols = [rgb(0xb8352f), rgb(0x2f6848), rgb(0xd9a838), rgb(0x3a648c), rgb(0xc97b42), rgb(0xe6dfd0)];
    for (let row = 0; row < 3; row++) {
      const y = 0.66 + row * 0.50;
      for (let k = 0; k < 7; k++) {
        const z = -2.65 + k * 0.33;
        shelves.box(2.68, y, z, 0.24, 0.22 + (k % 2) * 0.05, 0.22, shelfCols[(row * 3 + k) % shelfCols.length]);
      }
    }
    // Left wall: mail pigeonhole sorting rack beside the counter end + small coffee stand
    shelves.box(-2.78, 1.15, -0.35, 0.48, 1.75, 1.50, woodDark);
    for (let r = 0; r < 4; r++) shelves.box(-2.76, 0.55 + r * 0.40, -0.35, 0.50, 0.04, 1.52, wood);
    for (let c = 0; c < 4; c++) shelves.box(-2.76, 1.15, -0.95 + c * 0.40, 0.50, 1.65, 0.04, wood);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      shelves.box(-2.68, 0.68 + r * 0.40, -0.75 + c * 0.40, 0.22, 0.14, 0.26, (r + c) % 2 === 0 ? PAPER : FLYER_COL);
    }
    const shelfGeo = shelves.geometry();
    const shelfMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.geo.push(shelfGeo); this.mat.push(shelfMat);
    const shelfMesh = new THREE.Mesh(shelfGeo, shelfMat);
    shelfMesh.castShadow = shelfMesh.receiveShadow = false;
    this.scene.add(shelfMesh);

    this.camera.position.set(0, 1.62, 1.68);
    this.camera.lookAt(0, 1.24, -1.05);

    this.onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat || modalOverlayOpen()) return;
      if (ev.code === 'Escape') { ev.preventDefault(); this.leave(); return; }
      if ((ev.code === 'Space' || ev.code === 'Enter') && focusedOnControl(ev)) return;
      if (this.session.phase === 'complaint') {
        if (ev.key === '1' || ev.key === '2' || ev.key === '3') {
          ev.preventDefault();
          this.session.choose(Number(ev.key) - 1);
          this.paintUI();
        }
      } else if (ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        this.session.advance();
        this.paintUI();
      }
    };

    if (typeof document !== 'undefined' && document.body?.appendChild) {
      ensurePanelStyle();
      document.body.classList?.add('counterIndoor');
      const panel = document.createElement('div');
      panel.id = 'counterPanel';
      stopPanelPointer(panel);
      const tag = Object.assign(document.createElement('p'), { className: 'cntTag' });
      const speech = Object.assign(document.createElement('p'), { className: 'cntSpeech' });
      const quoteBox = Object.assign(document.createElement('div'), { className: 'cntQuote', hidden: true });
      const quoteWho = document.createElement('strong');
      const quoteText = document.createElement('p');
      quoteBox.append(quoteWho, quoteText);
      const actions = Object.assign(document.createElement('div'), { className: 'cntActions' });
      panel.append(tag, speech, quoteBox, actions);
      document.body.appendChild(panel);
      this.panel = panel;
      this.tagEl = tag;
      this.speechEl = speech;
      this.quoteBox = quoteBox;
      this.quoteWho = quoteWho;
      this.quoteText = quoteText;
      this.actionsEl = actions;
      addEventListener('keydown', this.onKeyDown);
      this.paintUI();
    }
  }

  get readout(): string {
    const s = this.session;
    if (s.phase === 'intro') return 'BEHIND THE COUNTER · WALK-IN MAIL COMPLAINTS';
    if (s.phase === 'summary' || s.phase === 'done') return `${s.handled} COMPLAINTS HEARD · ${s.stampsSold} STAMPS SOLD`;
    return `VISITOR ${s.index + 1} OF ${s.visitors.length} · ${s.phase === 'complaint' ? 'CHOOSE A REPLY' : 'AT THE COUNTER'}`;
  }

  private syncCustomerMesh(): void {
    const v = this.session.current;
    const wantId = v ? v.id : '';
    if (wantId === this.figureId) return;
    if (this.figure) {
      this.scene.remove(this.figure.root);
      this.figure.dispose();
      this.figure = null;
    }
    this.figureId = wantId;
    if (v) {
      this.figure = buildCustomerFigure(v.outfit, v.prop);
      this.figure.root.position.set(-0.1, 0, -3.1);
      this.scene.add(this.figure.root);
      this.bellTimer = 1.1;
    }
  }

  update(dt: number, input: Input): void {
    const step = Math.max(0, dt);
    this.elapsed += step;
    this.bellTimer = Math.max(0, this.bellTimer - step);
    this.session.update(step);
    this.syncCustomerMesh();

    this.lookAngle = THREE.MathUtils.clamp(this.lookAngle + (input.steer * 0.35 - this.lookAngle) * Math.min(1, step * 5), -0.35, 0.35);
    this.bell.rotation.z = this.bellTimer > 0 ? Math.sin(this.elapsed * 22) * 0.38 * this.bellTimer : 0;

    if (this.figure) {
      const s = this.session;
      const counterZ = -0.58;
      const doorZ = -3.15;
      if (s.phase === 'entering') {
        const t = s.walkT;
        this.figure.root.position.set(THREE.MathUtils.lerp(-0.15, 0, t), Math.abs(Math.sin(t * Math.PI * 3)) * 0.04, THREE.MathUtils.lerp(doorZ, counterZ, t));
        this.figure.root.rotation.y = 0;
        this.figure.head.rotation.y = Math.sin(this.elapsed * 2.5) * 0.08;
        this.figure.rightArm.rotation.x = -0.08;
      } else if (s.phase === 'leaving') {
        const t = s.walkT;
        this.figure.root.position.set(THREE.MathUtils.lerp(0, -0.15, t), Math.abs(Math.sin(t * Math.PI * 2.5)) * 0.04, THREE.MathUtils.lerp(counterZ, doorZ, t));
        this.figure.root.rotation.y = Math.PI;
        this.figure.head.rotation.y = 0;
        this.figure.rightArm.rotation.x = 0;
      } else {
        this.figure.root.position.set(0, 0, counterZ);
        this.figure.root.rotation.y = 0;
        const talking = s.phase === 'complaint';
        this.figure.head.rotation.x = talking ? 0.08 + Math.sin(this.elapsed * 3.1) * 0.06 : Math.sin(this.elapsed * 1.8) * 0.05;
        this.figure.head.rotation.y = Math.sin(this.elapsed * 1.2) * 0.10;
        this.figure.rightArm.rotation.x = talking
          ? -0.22 + Math.sin(this.elapsed * 5.2) * 0.14
          : -0.06 + Math.sin(this.elapsed * 2.1) * 0.04;
      }
    }

    const portrait = this.camera.aspect > 0 && this.camera.aspect < 0.8;
    this.camera.position.set(this.lookAngle * 0.35, portrait ? 1.66 : 1.64, portrait ? 2.10 : 2.02);
    this.camera.lookAt(this.lookAngle * 0.45, portrait ? 1.05 : 1.32, -1.05);

    this.paintUI();
    if (this.session.phase === 'done' && !this.result) {
      this.result = {
        delivered: false,
        note: this.session.skipped ? 'Stepped away from the counter.' : this.session.summaryLine,
      };
    }
  }

  private paintUI(): void {
    if (!this.tagEl || !this.speechEl || !this.quoteBox || !this.quoteWho || !this.quoteText || !this.actionsEl) return;
    const s = this.session;
    const key = `${s.phase}:${s.index}:${s.handled}:${s.stampsSold}`;
    if (key === this.paintedKey) return;
    this.paintedKey = key;

    const v = s.current;
    this.tagEl.textContent = s.phase === 'intro' ? `${JUDIQUE_STORE_NAME.toUpperCase()} · MAIL COUNTER`
      : s.phase === 'summary' ? 'COUNTER TALLY · QUIET AFTERNOON'
        : `${JUDIQUE_STORE_NAME.toUpperCase()} · VISITOR ${s.index + 1} OF ${s.visitors.length}`;

    if (s.phase === 'complaint' && v) {
      this.speechEl.textContent = `${v.customer} leans over the mail counter:`;
      this.quoteBox.hidden = false;
      this.quoteWho.textContent = v.customer.includes(v.roadNote) ? v.customer : `${v.customer} · ${v.roadNote}`;
      this.quoteText.textContent = `“${v.line}”`;
    } else if (s.phase === 'reaction' && v) {
      this.speechEl.textContent = s.clerkPrompt;
      this.quoteBox.hidden = false;
      this.quoteWho.textContent = v.customer;
      this.quoteText.textContent = s.reactionLine;
    } else {
      this.speechEl.textContent = s.clerkPrompt;
      this.quoteBox.hidden = true;
    }

    this.actionsEl.replaceChildren();
    if (s.phase === 'complaint') {
      s.choices.forEach((choice, i) => {
        const btn = Object.assign(document.createElement('button'), {
          type: 'button',
          textContent: `${i + 1}. “${choice.label}”`,
        });
        btn.addEventListener('click', () => { s.choose(i); this.paintUI(); });
        this.actionsEl!.appendChild(btn);
      });
    } else if (s.phase === 'entering' || s.phase === 'leaving') {
      const btn = Object.assign(document.createElement('button'), {
        type: 'button',
        className: 'primary',
        id: 'counterNext',
        textContent: s.phase === 'entering' ? keyHint('Greet customer', this.touch) : keyHint('Next', this.touch),
      });
      btn.addEventListener('click', () => { s.advance(); this.paintUI(); });
      this.actionsEl.appendChild(btn);
    } else if (s.phase !== 'done') {
      const btn = Object.assign(document.createElement('button'), {
        type: 'button',
        className: 'primary',
        id: 'counterNext',
        textContent: s.phase === 'intro' ? keyHint('Open the counter', this.touch)
          : s.phase === 'reaction' ? keyHint(s.index + 1 < s.visitors.length ? 'Next neighbour' : 'Finish counter tally', this.touch)
            : keyHint('Step back outside', this.touch),
      });
      btn.addEventListener('click', () => { s.advance(); this.paintUI(); });
      this.actionsEl.appendChild(btn);
    }
  }

  render(renderer: THREE.WebGLRenderer, draw?: (scene: THREE.Scene, camera: THREE.Camera) => void): void {
    const size = renderer.getSize(this.size);
    const aspect = size.x / Math.max(1, size.y);
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect;
      this.camera.fov = aspect < 0.8 ? 64 : 52;
      this.camera.updateProjectionMatrix();
    }
    const exp = renderer.toneMappingExposure;
    renderer.toneMappingExposure = 1.0;
    try { if (draw) draw(this.scene, this.camera); else renderer.render(this.scene, this.camera); }
    finally { renderer.toneMappingExposure = exp; }
  }

  leave(): void {
    this.session.skip();
    if (!this.result) this.result = { delivered: false, note: 'Stepped away from the counter.' };
  }

  dispose(): void {
    if (typeof removeEventListener === 'function') removeEventListener('keydown', this.onKeyDown);
    if (typeof document !== 'undefined') document.body?.classList?.remove('counterIndoor');
    this.panel?.remove();
    this.figure?.dispose();
    for (const g of this.geo) g.dispose();
    for (const m of this.mat) m.dispose();
    for (const t of this.tex) t.dispose();
    this.scene.clear();
  }
}

export function judiqueCounterDoor(
  village: readonly [number, number],
  getComplaints: () => readonly CounterComplaintInput[],
  touch = false,
): Door {
  return {
    id: JUDIQUE_COUNTER_DOOR_ID,
    name: JUDIQUE_COUNTER_TITLE,
    position: counterDoorWorld(village),
    radius: JUDIQUE_COUNTER_DOOR_RADIUS,
    prompt: 'Neighbours are stepping into the store to talk about their mail. Step behind the counter.',
    leave: touch ? 'STEP OUT' : 'STEP OUT · Esc',
    repeat: true,
    afterShift: true,
    dismissible: true,
    create: day => new JudiqueCounterInterior({ day: Math.max(1, day), complaints: getComplaints(), touch }),
  };
}
