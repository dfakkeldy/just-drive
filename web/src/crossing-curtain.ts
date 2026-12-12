export const CROSSING_FRAME_KEY = 'mmm.crossing.frame';
export const CROSSING_FRAME_TTL_MS = 30_000;
export const CURTAIN_MAX_WAIT_MS = 12_000;

export interface CrossingFrameRecord {
  readonly to: string;
  readonly title: string;
  readonly subtitle: string;
  readonly img: string;
  readonly ts: number;
}

export interface ArrivalTerrainProbe {
  readonly low?: boolean;
  readonly manifest: { readonly mid?: readonly [number, number, number, number]; readonly village: readonly [number, number] };
  expectedLevelAt(x: number, z: number): number;
  drawnLevelAt(x: number, z: number): number | null;
  levelAt?(x: number, z: number): number;
  surfaceAt(x: number, z: number): { readonly level: number } | null;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Capture a compact JPEG snapshot of the live WebGL canvas for holding across area navigation. */
export function captureCanvasSnapshot(canvas: HTMLCanvasElement | null, maxEdge = 960): string {
  if (!canvas || !canvas.width || !canvas.height) return '';
  try {
    const scale = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
    const w = Math.max(1, Math.round(canvas.width * scale));
    const h = Math.max(1, Math.round(canvas.height * scale));
    const scratch = document.createElement('canvas');
    scratch.width = w;
    scratch.height = h;
    const ctx = scratch.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(canvas, 0, 0, w, h);
    return scratch.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  }
}

/** Mount or update the full-screen crossing curtain with the captured picture and optional green destination card. */
export function mountCrossingCurtain(title: string, subtitle: string, img: string, showCard = true): HTMLDivElement {
  let root = document.getElementById('crossingCurtain') as HTMLDivElement | null;
  if (!root) {
    root = document.createElement('div');
    root.id = 'crossingCurtain';
    root.style.cssText = 'position:fixed;inset:0;z-index:25;background:#0b1620;overflow:hidden;pointer-events:auto';
    if (img) {
      const pic = document.createElement('img');
      pic.src = img;
      pic.alt = '';
      pic.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block';
      root.appendChild(pic);
    }
    if (showCard) {
      const card = document.createElement('div');
      card.id = 'crossingCurtainCard';
      card.style.cssText = 'position:fixed;left:50%;top:max(22%,calc(68px + var(--safe-top,env(safe-area-inset-top,0px))));transform:translateX(-50%);z-index:26;min-width:min(300px,calc(100vw - 32px));max-width:calc(100vw - 32px);box-sizing:border-box;padding:14px 22px;border-radius:10px;background:rgba(0,82,49,.94);border:2.5px solid #f4f7f2;color:#ffffff;text-align:center;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.5)';
      const heading = document.createElement('p');
      heading.style.cssText = 'margin:0;font:800 clamp(20px,4vw,28px)/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.01em';
      heading.textContent = title;
      card.appendChild(heading);
      if (subtitle) {
        const sub = document.createElement('p');
        sub.style.cssText = 'margin:4px 0 0;font:600 13px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#d6eee2';
        sub.textContent = subtitle;
        card.appendChild(sub);
      }
      root.appendChild(card);
    }
    document.body.appendChild(root);
  }
  return root;
}

/** Save the last driving picture + banner text before navigating to the next area and pin it on screen. */
export function saveCrossingFrame(
  to: string,
  title: string,
  subtitle: string,
  img: string,
  storage?: StorageLike | null,
  now = Date.now(),
): void {
  const store = storage === undefined ? (() => { try { return sessionStorage; } catch { return null; } })() : storage;
  if (store) {
    const full: CrossingFrameRecord = { to, title, subtitle, img, ts: now };
    try {
      store.setItem(CROSSING_FRAME_KEY, JSON.stringify(full));
    } catch {
      try {
        store.setItem(CROSSING_FRAME_KEY, JSON.stringify({ to, title, subtitle, img: '', ts: now }));
      } catch { /* blocked storage */ }
    }
  }
  if (typeof document !== 'undefined' && document.body) {
    mountCrossingCurtain(title, subtitle, img, false);
  }
}

/** Read and consume a pending crossing frame for `expectedArea`, rejecting stale, wrong-area or non-image data. */
export function readCrossingFrame(
  expectedArea: string,
  storage?: StorageLike | null,
  now = Date.now(),
): CrossingFrameRecord | null {
  const store = storage === undefined ? (() => { try { return sessionStorage; } catch { return null; } })() : storage;
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(CROSSING_FRAME_KEY);
    store.removeItem(CROSSING_FRAME_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CrossingFrameRecord>;
    if (!parsed || typeof parsed.to !== 'string' || typeof parsed.ts !== 'number') return null;
    if (parsed.to !== expectedArea) return null;
    if (now - parsed.ts > CROSSING_FRAME_TTL_MS || parsed.ts > now + 5_000) return null;
    const img = typeof parsed.img === 'string' && parsed.img.startsWith('data:image/') ? parsed.img : '';
    return {
      to: parsed.to,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
      img,
      ts: parsed.ts,
    };
  } catch {
    return null;
  }
}

/** Remove any crossing curtain and storage entry on pages that did not arrive via an active crossing. */
export function clearCrossingCurtain(storage?: StorageLike | null): void {
  const store = storage === undefined ? (() => { try { return sessionStorage; } catch { return null; } })() : storage;
  try { store?.removeItem(CROSSING_FRAME_KEY); } catch { /* ignore */ }
  if (typeof document !== 'undefined') {
    document.getElementById('crossingCurtain')?.remove();
  }
}

/**
 * Pure check: true only once the ground under the vehicle AND the road corridor ahead of it
 * are actually built and visible in the rendered terrain (never open sea, never unsplit L4).
 */
export function isArrivalTerrainReady(
  terrain: ArrivalTerrainProbe,
  x: number,
  z: number,
  heading: number,
  awaitingGround: boolean,
): boolean {
  if (awaitingGround) return false;
  const expectedUnder = terrain.expectedLevelAt(x, z);
  const drawnUnder = terrain.drawnLevelAt(x, z);
  const surface = terrain.surfaceAt(x, z);
  if (expectedUnder < 0 || drawnUnder === null || surface === null) return false;
  const minUnder = expectedUnder >= 7 ? Math.min(expectedUnder, 8) : expectedUnder;
  if (drawnUnder < minUnder || surface.level < minUnder) return false;

  const ux = Math.sin(heading), uz = -Math.cos(heading);
  const rx = Math.cos(heading), rz = Math.sin(heading);
  // Centreline and tight foreground shoulders stay inside even a narrow 390x844 phone frustum.
  const checks: readonly [number, number, number][] = [
    [30, 0, 8],
    [60, -10, 7],
    [60, 10, 7],
    [85, 0, 8],
    [150, 0, 7],
    [240, 0, 6],
  ];
  for (const [along, lat, maxWant] of checks) {
    const px = x + ux * along + rx * lat;
    const pz = z + uz * along + rz * lat;
    const exp = terrain.expectedLevelAt(px, pz);
    if (exp < 0) continue;
    const drawn = terrain.drawnLevelAt(px, pz);
    if (drawn === null) return false;
    const want = exp >= 5 ? Math.min(exp, maxWant) : exp;
    if (drawn < want) return false;
  }
  // Wide foreground shoulders on desktop (checked by loaded level so wide FOV never reveals an unsplit L7 hull block;
  // omitted on LOW phones whose narrow portrait frustum keeps off-screen tiles out of the critical path).
  if (!terrain.low && terrain.levelAt) {
    for (const lat of [-55, 55]) {
      const px = x + ux * 130 + rx * lat;
      const pz = z + uz * 130 + rz * lat;
      const exp = terrain.expectedLevelAt(px, pz);
      if (exp < 7) continue;
      if (terrain.levelAt(px, pz) < Math.min(exp, 8)) return false;
    }
  }
  return true;
}

/**
 * Minimum safe ground check used only after CURTAIN_MAX_WAIT_MS so a stalled far tile cannot hold
 * forever, while missing ground under the vehicle still blocks reveal (never open sea or a floating car).
 */
export function isSafeFallbackGround(
  terrain: ArrivalTerrainProbe,
  x: number,
  z: number,
  awaitingGround: boolean,
): boolean {
  if (awaitingGround) return false;
  const expectedUnder = terrain.expectedLevelAt(x, z);
  const drawnUnder = terrain.drawnLevelAt(x, z);
  const surface = terrain.surfaceAt(x, z);
  if (expectedUnder < 0 || drawnUnder === null || surface === null) return false;
  const minSafe = Math.min(expectedUnder, 6);
  return drawnUnder >= minSafe && surface.level >= minSafe;
}

/**
 * Holds the frozen crossing picture + green destination card over the arrival scene
 * until the terrain under the car and ahead along the road is drawn, then reveals the live game.
 */
export class CrossingCurtain {
  private held = true;
  private recoveryShown = false;
  private readonly startedAt: number;
  private readonly title: string;
  private el: HTMLDivElement | null = null;

  constructor(expectedArea: string, title: string, subtitle: string, now = performance.now()) {
    this.startedAt = now;
    this.title = title;
    const saved = readCrossingFrame(expectedArea);
    const savedImg = saved?.img ?? '';
    this.el = mountCrossingCurtain(title, subtitle, savedImg);
    // AreaCrossings owns #crossingBanner (z-index 26) once booted; remove the boot-only card so there is no double card.
    document.getElementById('crossingCurtainCard')?.remove();
  }

  get active(): boolean { return this.held; }
  get stalled(): boolean { return this.recoveryShown; }

  private showRecovery(): void {
    if (this.recoveryShown || typeof document === 'undefined' || !this.el) return;
    this.recoveryShown = true;
    const box = document.createElement('div');
    box.id = 'crossingRecovery';
    box.setAttribute('role', 'status');
    box.style.cssText = 'position:fixed;left:50%;bottom:max(24px,env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:27;max-width:calc(100vw - 32px);padding:12px 16px;border-radius:10px;background:rgba(12,20,28,.94);border:1px solid #6b7780;color:#eef2f6;text-align:center;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.55)';
    const msg = document.createElement('p');
    msg.style.cssText = 'margin:0 0 10px';
    msg.textContent = `${this.title} is taking longer than usual. Waiting for the road to load.`;
    const btn = document.createElement('button');
    btn.id = 'crossingReloadButton';
    btn.type = 'button';
    btn.textContent = 'Reload';
    btn.style.cssText = 'min-height:40px;padding:0 18px;border:1px solid #f4f7f2;border-radius:6px;background:#005231;color:#fff;font:700 14px system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer';
    btn.addEventListener('click', () => { try { location.reload(); } catch { /* ignore */ } });
    box.append(msg, btn);
    this.el.appendChild(box);
  }

  readyToReveal(
    terrain: ArrivalTerrainProbe,
    x: number,
    z: number,
    heading: number,
    awaitingGround: boolean,
    now = performance.now(),
  ): boolean {
    if (!this.held) return true;
    if (isArrivalTerrainReady(terrain, x, z, heading, awaitingGround)) return true;
    if (now - this.startedAt >= CURTAIN_MAX_WAIT_MS) {
      if (isSafeFallbackGround(terrain, x, z, awaitingGround)) return true;
      this.showRecovery();
    }
    return false;
  }

  release(): void {
    if (!this.held) return;
    this.held = false;
    this.recoveryShown = false;
    this.el?.remove();
    this.el = null;
    document.getElementById('crossingCurtain')?.remove();
  }
}
