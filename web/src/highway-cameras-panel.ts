import {
  HIGHWAY_CAMERA_ATTRIBUTION,
  HIGHWAY_CAMERA_DISCLAIMER,
  HIGHWAY_CAMERA_TERMS_URL,
  cameraBackUrl,
  cameraLiveUrl,
  camerasForArea,
  canUseCameraHistoryBack,
  formatAtlanticTimestamp,
  type HighwayCamera,
} from './highway-cameras';
import {
  classifyCameraImageElement,
  roadConditionLabel,
  type CameraClassification,
  type CameraRoadInput,
} from './highway-camera-classifier';
import { fetchLiveWeather, hasSnowOnGround, readCachedLiveWeather } from './live-weather';
import type { Site } from './site';

export interface HighwayCamerasPanelOptions {
  /** Element to mount before (typically `.titleFooter` inside `#titleCard`), or container to append to. */
  card: HTMLElement;
  areaId: string;
  site: Pick<Site, 'brand'>;
  /** Disable network loads (e.g. offline mode or explicit offline test). */
  offline?: boolean;
  /** Defer a single background fetch of Mabou #9 after boot to supply live road conditions (#255). */
  autoClassify?: boolean;
  /** Called only when a camera belonging to `areaId` yields a verified road-condition update (or null to clear). */
  onRoadCondition?: (input: CameraRoadInput | null, classification: CameraClassification | null) => void;
  /** Supplies the parent's current weather & clock query params so embedded Live 3D iframes share weather without a second Open-Meteo loop. */
  getPreviewWeatherParams?: () => URLSearchParams | undefined;
  /** Whether live weather is active on the parent page (switches matched game still to winter when snow is on the ground). */
  liveWeather?: boolean;
  /** Optional Open-Meteo fetch override for deterministic tests. */
  fetchLiveWeatherImpl?: typeof fetch;
  /** Optional URL resolver for tests (defaults to `cam.imageUrl`). */
  resolveImageUrl?: (cam: HighwayCamera, cacheBust?: number) => string;
  /** Optional still URL resolver (defaults to `cam.offlineWinterStillPath` on snow, else `cam.offlineStillPath`). */
  resolveStillUrl?: (cam: HighwayCamera) => string;
  /** Optional clock for deterministic tests. */
  now?: () => Date;
}

export interface HighwayCamerasPanelHandle {
  readonly element: HTMLDetailsElement;
  readonly lastClassification: () => CameraClassification | null;
  loadLiveCameras(force?: boolean): void;
  setAreaSnowOnGround(areaId: string, hasSnow: boolean): void;
  teardownLiveViews(): void;
}

const STYLE_ID = 'highwayCamsStyle';
const PANEL_CSS = `
#highwayCams{margin-top:14px;border:1px solid rgba(238,242,246,.16);border-radius:8px;background:rgba(15,25,35,.72);overflow:hidden}
#highwayCams>summary{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;padding:6px 12px;cursor:pointer;font:600 13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink,#eef2f6);list-style:none}
#highwayCams>summary::-webkit-details-marker{display:none}
#highwayCams>summary:focus-visible{outline:2px solid var(--title-accent,#d0632e);outline-offset:-2px}
#highwayCams>summary>span:first-child{min-width:0}
#highwayCams .hcSummaryMeta{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;flex:0 1 auto;font:600 11.5px/1.2 ui-monospace,Menlo,Consolas,monospace;color:var(--ink-dim,#b9c3cc)}
#highwayCams .hcPill{display:inline-block;max-width:100%;padding:2px 7px;border-radius:999px;background:rgba(238,242,246,.12);color:var(--ink,#eef2f6);overflow-wrap:anywhere}
#highwayCams .hcCaret{flex:none;transition:transform .15s ease;font-size:12px}
@media(max-width:649px){
 #highwayCams{margin-top:6px}
 #highwayCams>summary{padding:4px 10px;gap:6px;font-size:12px;line-height:1.25}
 #highwayCams .hcSummaryMeta{gap:4px;font-size:10.5px}
 #highwayCams .hcPill{padding:2px 6px}
}
#highwayCams[open] .hcCaret{transform:rotate(180deg)}
#highwayCams .hcBody{padding:0 12px 12px;border-top:1px solid rgba(238,242,246,.12)}
#highwayCams .hcIntro{margin:8px 0 10px;font:12.5px/1.45 system-ui,sans-serif;color:var(--ink-dim,#b9c3cc)}
#highwayCams .hcList{display:grid;gap:12px}
#highwayCams .hcCard{border:1px solid rgba(238,242,246,.12);border-radius:7px;padding:10px;background:rgba(8,14,20,.62)}
#highwayCams .hcHead{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px;margin-bottom:8px}
#highwayCams .hcHead h3{margin:0;font:700 13.5px/1.3 system-ui,sans-serif;color:var(--ink,#eef2f6)}
#highwayCams .hcStatus{font:11.5px/1.3 ui-monospace,Menlo,Consolas,monospace;color:var(--ink-dim,#b9c3cc)}
#highwayCams .hcPairGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
@media(max-width:460px){#highwayCams .hcPairGrid{grid-template-columns:minmax(0,1fr)}}
#highwayCams .hcPane{margin:0;display:flex;flex-direction:column;gap:5px}
#highwayCams .hcMedia{position:relative;aspect-ratio:320/265;width:100%;border-radius:5px;overflow:hidden;background:#070d13;border:1px solid rgba(238,242,246,.12)}
#highwayCams .hcMedia img,#highwayCams .hcMedia iframe{display:block;width:100%;height:100%;object-fit:cover;border:0}
#highwayCams .hcMedia img[hidden],#highwayCams .hcMedia iframe[hidden],#highwayCams .hcFallback[hidden]{display:none}
#highwayCams .hcMedia img.hcLiveImg{object-fit:contain;background:#000}
#highwayCams .hcFallback{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:10px;text-align:center;font:12px/1.4 system-ui,sans-serif;color:var(--ink-dim,#b9c3cc);background:#091119}
#highwayCams .hcFallback a,#highwayCams .hcCap a,#highwayCams .hcLegal a{color:#9fd4b6;text-underline-offset:2px}
#highwayCams .hcCap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 8px;font:11.5px/1.35 system-ui,sans-serif;color:var(--ink-dim,#b9c3cc)}
#highwayCams .hcBtn{min-height:32px;padding:3px 9px;border:1px solid rgba(238,242,246,.28);border-radius:5px;background:rgba(238,242,246,.07);color:var(--ink,#eef2f6);font:600 11.5px/1.2 system-ui,sans-serif;cursor:pointer}
#highwayCams .hcBtn:hover{background:rgba(238,242,246,.15)}
#highwayCams .hcBtn:focus-visible{outline:2px solid var(--title-accent,#d0632e);outline-offset:2px}
#highwayCams .hcLegal{margin:10px 0 0;font:11.5px/1.45 system-ui,sans-serif;color:var(--ink-dim,#b9c3cc)}
`;

const DEFAULT_BADGE = 'Mabou & Causeway';
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

function ensureStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = PANEL_CSS;
  document.head.appendChild(style);
}

/** Mount the lazy-loaded Highway Camera Pairs disclosure panel inside `#titleCard`.
 * Keeps initial game boot fast: no external camera image or 3D preview loads until expanded
 * (or after idle for the single lightweight Mabou road-condition check). */
export function mountHighwayCamerasPanel(options: HighwayCamerasPanelOptions): HighwayCamerasPanelHandle {
  ensureStyles();
  const now = options.now ?? (() => new Date());
  const cameras = camerasForArea(options.areaId);
  const resolveImage = options.resolveImageUrl ?? ((cam, bust) => (bust ? `${cam.imageUrl}?t=${bust}` : cam.imageUrl));
  const areaSnow = new Map<string, boolean>();
  const stillFor = (cam: HighwayCamera): string => {
    if (options.resolveStillUrl) return options.resolveStillUrl(cam);
    if (options.liveWeather === false) return cam.offlineStillPath;
    if (areaSnow.has(cam.area)) return areaSnow.get(cam.area) ? cam.offlineWinterStillPath : cam.offlineStillPath;
    const cached = readCachedLiveWeather(now().getTime(), undefined, undefined, cam.area);
    return hasSnowOnGround(cached) ? cam.offlineWinterStillPath : cam.offlineStillPath;
  };
  const isOffline = () => Boolean(options.offline || (typeof navigator !== 'undefined' && navigator.onLine === false));

  const details = document.createElement('details');
  details.id = 'highwayCams';
  details.dataset.area = options.areaId;

  const summary = document.createElement('summary');
  summary.innerHTML =
    '<span>Highway cameras vs. the game</span>' +
    `<span class="hcSummaryMeta"><span class="hcPill" id="hcRoadBadge">${DEFAULT_BADGE}</span><span class="hcCaret" aria-hidden="true">▾</span></span>`;
  details.appendChild(summary);

  const body = document.createElement('div');
  body.className = 'hcBody';
  body.innerHTML =
    '<p class="hcIntro">Live Nova Scotia 511 highway cameras beside the same spot, direction and lens in the game.</p>';

  const list = document.createElement('div');
  list.className = 'hcList';
  body.appendChild(list);

  const legal = document.createElement('p');
  legal.className = 'hcLegal';
  legal.innerHTML =
    `${esc(HIGHWAY_CAMERA_ATTRIBUTION)}. ${esc(HIGHWAY_CAMERA_DISCLAIMER)} ` +
    `<a href="${esc(HIGHWAY_CAMERA_TERMS_URL)}" target="_blank" rel="noopener noreferrer">511 terms</a> · ` +
    '<a href="https://511.novascotia.ca/cctv" target="_blank" rel="noopener noreferrer">All 511 cameras</a>';
  body.appendChild(legal);
  details.appendChild(body);

  const footer = options.card.querySelector('.titleFooter');
  if (footer) footer.before(details);
  else options.card.appendChild(details);

  const badge = details.querySelector<HTMLElement>('#hcRoadBadge')!;
  let lastClassification: CameraClassification | null = null;
  let loadedOnce = false;
  let lastFetchMs = 0;
  let classificationGen = 0;
  const areaStillGen = new Map<string, number>();
  const bumpAreaStillGen = (areaId: string): number => {
    const next = (areaStillGen.get(areaId) ?? 0) + 1;
    areaStillGen.set(areaId, next);
    return next;
  };

  const affectsActiveArea = (cam: HighwayCamera) => cam.supportsClassifier && cam.area === options.areaId;
  const clearClassification = (badgeText = DEFAULT_BADGE) => {
    lastClassification = null;
    badge.textContent = badgeText;
    options.onRoadCondition?.(null, null);
  };

  interface CardBinding {
    cam: HighwayCamera;
    img: HTMLImageElement | null;
    fallback: HTMLElement;
    status: HTMLElement;
    gameBox: HTMLElement;
    stillImg: HTMLImageElement;
    stillFallback: HTMLElement;
    liveBtn: HTMLButtonElement;
    iframe: HTMLIFrameElement | null;
    retriedWithoutCors: boolean;
    stillFailed: boolean;
    loadGen: number;
    loading: boolean;
  }

  const bindings: CardBinding[] = [];
  const usePathMode = () =>
    options.site.brand === 'just' &&
    typeof location !== 'undefined' &&
    location.hostname !== 'localhost' &&
    location.hostname !== '127.0.0.1';

  for (const cam of cameras) {
    const card = document.createElement('article');
    card.className = 'hcCard';
    card.dataset.cameraId = cam.id;

    const head = document.createElement('div');
    head.className = 'hcHead';
    const title = document.createElement('h3');
    title.textContent = cam.name;
    const status = document.createElement('span');
    status.className = 'hcStatus';
    status.textContent = isOffline() ? 'Offline' : 'Open to load';
    head.append(title, status);
    card.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'hcPairGrid';

    const livePane = document.createElement('figure');
    livePane.className = 'hcPane';
    const liveBox = document.createElement('div');
    liveBox.className = 'hcMedia';
    let liveImg: HTMLImageElement | null = null;
    const liveFallback = document.createElement('div');
    liveFallback.className = 'hcFallback';
    liveFallback.innerHTML =
      `<span>${cam.termsAllowed ? 'Live 511 image unavailable offline.' : 'Live embedding unavailable.'}</span>` +
      `<a href="${esc(cam.pageUrl)}" target="_blank" rel="noopener noreferrer">Open on 511 Nova Scotia</a>`;

    if (cam.termsAllowed) {
      liveImg = document.createElement('img');
      liveImg.className = 'hcLiveImg';
      liveImg.alt = `Live 511 Nova Scotia highway camera: ${cam.name}`;
      liveImg.width = 320;
      liveImg.height = 265;
      liveImg.loading = 'eager'; // src is deferred until the disclosure opens; lazy + hidden suppresses Chromium fetches
      liveImg.decoding = 'async';
      liveImg.referrerPolicy = 'no-referrer';
      liveImg.hidden = true;
      liveFallback.hidden = !isOffline();
      liveBox.append(liveImg, liveFallback);
    } else {
      liveFallback.hidden = false;
      liveBox.appendChild(liveFallback);
    }

    const liveCap = document.createElement('figcaption');
    liveCap.className = 'hcCap';
    const liveLabel = document.createElement('span');
    liveLabel.innerHTML = `511 live · <a href="${esc(cam.pageUrl)}" target="_blank" rel="noopener noreferrer">511 page</a>`;
    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'hcBtn';
    refreshBtn.textContent = 'Refresh';
    refreshBtn.addEventListener('click', () => {
      if (Date.now() - lastFetchMs < 5_000) return;
      loadLiveCameras(true);
    });
    liveCap.append(liveLabel, refreshBtn);
    livePane.append(liveBox, liveCap);

    const gamePane = document.createElement('figure');
    gamePane.className = 'hcPane';
    const gameBox = document.createElement('div');
    gameBox.className = 'hcMedia';

    const stillImg = document.createElement('img');
    stillImg.alt = `In-game view matching the ${cam.name} camera`;
    stillImg.width = 632;
    stillImg.height = 446;
    stillImg.loading = 'lazy';
    stillImg.decoding = 'async';
    stillImg.src = stillFor(cam);

    const stillFallback = document.createElement('div');
    stillFallback.className = 'hcFallback';
    stillFallback.hidden = true;
    stillFallback.innerHTML = '<span>Click “Live 3D view” to render this camera in the game.</span>';
    const syncGamePane = (b: CardBinding) => {
      if (b.iframe) {
        b.stillImg.hidden = true;
        b.stillFallback.hidden = true;
      } else {
        b.stillImg.hidden = b.stillFailed;
        b.stillFallback.hidden = !b.stillFailed;
      }
    };
    gameBox.append(stillImg, stillFallback);

    const gameCap = document.createElement('figcaption');
    gameCap.className = 'hcCap';
    // Player-facing Full view always opens with live weather and preserves localhost site=just.
    const fullUrl = cameraLiveUrl(cam, options.site, { pathMode: usePathMode() });
    const gameLinks = document.createElement('span');
    gameLinks.innerHTML = `In the game · <a href="${esc(fullUrl)}">Full view</a>`;

    const liveBtn = document.createElement('button');
    liveBtn.type = 'button';
    liveBtn.className = 'hcBtn';
    liveBtn.dataset.action = 'live-3d';
    liveBtn.textContent = 'Live 3D view';
    liveBtn.setAttribute('aria-pressed', 'false');
    gameCap.append(gameLinks, liveBtn);
    gamePane.append(gameBox, gameCap);

    grid.append(livePane, gamePane);
    card.appendChild(grid);
    list.appendChild(card);

    const binding: CardBinding = {
      cam,
      img: liveImg,
      fallback: liveFallback,
      status,
      gameBox,
      stillImg,
      stillFallback,
      liveBtn,
      iframe: null,
      retriedWithoutCors: false,
      stillFailed: false,
      loadGen: 0,
      loading: false,
    };

    stillImg.addEventListener('error', () => {
      binding.stillFailed = true;
      syncGamePane(binding);
    });
    stillImg.addEventListener('load', () => {
      binding.stillFailed = false;
      syncGamePane(binding);
    });

    liveBtn.addEventListener('click', () => {
      if (binding.iframe) {
        binding.iframe.remove();
        binding.iframe = null;
        syncGamePane(binding);
        binding.liveBtn.textContent = 'Live 3D view';
        binding.liveBtn.setAttribute('aria-pressed', 'false');
        return;
      }
      // Embedded previews mirror the parent's active weather & clock via explicit params so they never start a second Open-Meteo loop.
      const sharedWeather = options.getPreviewWeatherParams?.();
      const previewUrl = cameraLiveUrl(cam, options.site, {
        low: true,
        still: true,
        liveWeather: !sharedWeather,
        extra: sharedWeather,
        pathMode: usePathMode(),
      });
      const frame = document.createElement('iframe');
      frame.loading = 'lazy';
      frame.title = `Live 3D game view matching ${cam.name}`;
      frame.src = previewUrl;
      binding.gameBox.appendChild(frame);
      binding.iframe = frame;
      syncGamePane(binding);
      binding.liveBtn.textContent = 'Show picture';
      binding.liveBtn.setAttribute('aria-pressed', 'true');
    });

    bindings.push(binding);
  }

  function startBindingLoad(b: CardBinding, bust?: number): void {
    const img = b.img;
    if (!img) return;
    const reqGen = ++b.loadGen;
    const reqClassGen = classificationGen;
    const isActiveMabou = affectsActiveArea(b.cam);
    b.loading = true;
    b.retriedWithoutCors = false;
    b.status.textContent = 'Loading…';
    const isStale = () => reqGen !== b.loadGen || (isActiveMabou && reqClassGen !== classificationGen);

    img.onload = () => {
      if (isStale()) return;
      if (isOffline()) {
        b.loading = false;
        img.hidden = true;
        b.fallback.hidden = false;
        b.status.textContent = 'Offline';
        if (isActiveMabou) clearClassification('Offline');
        return;
      }
      b.loading = false;
      img.hidden = false;
      b.fallback.hidden = true;
      const stamp = formatAtlanticTimestamp(now());
      if (b.cam.supportsClassifier) {
        if (img.crossOrigin === 'anonymous') {
          const classified = classifyCameraImageElement(img, { source: b.cam.id, areaId: b.cam.area });
          if (classified) {
            const label = roadConditionLabel(classified.state);
            const timeSuffix = classified.captureTime ? `cam ${classified.captureTime.clockLabel}` : `loaded ${stamp}`;
            b.status.textContent = `${label} · ${timeSuffix}`;
            if (isActiveMabou) {
              lastClassification = classified;
              badge.textContent = label;
              options.onRoadCondition?.(classified.roadInput, classified);
            }
            return;
          }
        }
        // Display-only CORS retry or unreadable canvas: clear any stale prior reading.
        b.status.textContent = `Loaded ${stamp}`;
        if (isActiveMabou) clearClassification();
        return;
      }
      b.status.textContent = `Loaded ${stamp}`;
    };

    img.onerror = () => {
      if (isStale()) return;
      if (img.crossOrigin === 'anonymous' && !b.retriedWithoutCors && !isOffline()) {
        b.retriedWithoutCors = true;
        img.removeAttribute('crossorigin');
        img.src = resolveImage(b.cam, bust);
        return;
      }
      b.loading = false;
      img.hidden = true;
      b.fallback.hidden = false;
      b.status.textContent = 'Offline / unavailable';
      if (isActiveMabou) clearClassification('Offline');
    };

    img.crossOrigin = 'anonymous';
    img.src = resolveImage(b.cam, bust);
  }

  function applyAreaSnow(areaId: string, hasSnow: boolean): void {
    areaSnow.set(areaId, hasSnow);
    for (const b of bindings) {
      if (b.cam.area !== areaId) continue;
      const next = stillFor(b.cam);
      if (b.stillImg.getAttribute('src') !== next) {
        b.stillFailed = false;
        b.stillImg.src = next;
      }
    }
  }

  function refreshStillWeather(force = false): void {
    if (options.liveWeather === false || options.resolveStillUrl || isOffline()) return;
    const areas = [...new Set(bindings.map(b => b.cam.area))];
    for (const areaId of areas) {
      const reqGen = bumpAreaStillGen(areaId);
      void fetchLiveWeather({
        areaId,
        forceRefresh: force,
        nowMs: now().getTime(),
        fetchImpl: options.fetchLiveWeatherImpl,
      }).then(reading => {
        if (reqGen !== areaStillGen.get(areaId) || isOffline()) return;
        const effective = reading ?? readCachedLiveWeather(now().getTime(), undefined, undefined, areaId);
        applyAreaSnow(areaId, hasSnowOnGround(effective));
      });
    }
  }

  function loadLiveCameras(force = false): void {
    if (loadedOnce && !force) return;
    loadedOnce = true;
    classificationGen++;
    lastFetchMs = Date.now();
    const offlineNow = isOffline();
    if (!offlineNow) refreshStillWeather(force);
    const bust = force ? Math.floor(lastFetchMs / 1000) : undefined;
    for (const b of bindings) {
      if (!b.cam.termsAllowed || !b.img) continue;
      if (offlineNow) {
        b.loadGen++;
        b.loading = false;
        b.img.onload = null;
        b.img.onerror = null;
        b.img.removeAttribute('src');
        b.img.hidden = true;
        b.fallback.hidden = false;
        b.status.textContent = 'Offline';
        if (affectsActiveArea(b.cam)) clearClassification('Offline');
        continue;
      }
      startBindingLoad(b, bust);
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('offline', () => {
      classificationGen++;
      for (const b of bindings) bumpAreaStillGen(b.cam.area);
      for (const b of bindings) {
        b.loadGen++;
        if (b.loading && b.img) {
          b.loading = false;
          b.img.onload = null;
          b.img.onerror = null;
          b.img.removeAttribute('src');
          b.img.hidden = true;
          b.fallback.hidden = false;
          b.status.textContent = 'Offline';
        }
      }
      if (cameras.some(c => affectsActiveArea(c))) {
        clearClassification('Offline');
      }
    });
  }

  function teardownLiveViews(): void {
    for (const b of bindings) {
      if (b.iframe) {
        b.iframe.remove();
        b.iframe = null;
        b.stillImg.hidden = b.stillFailed;
        b.stillFallback.hidden = !b.stillFailed;
        b.liveBtn.textContent = 'Live 3D view';
        b.liveBtn.setAttribute('aria-pressed', 'false');
      }
    }
  }

  details.addEventListener('toggle', () => {
    if (details.open) loadLiveCameras(false);
    else teardownLiveViews();
  });

  if (options.autoClassify && !isOffline()) {
    const mabou = cameras.find(c => affectsActiveArea(c));
    if (mabou && typeof Image !== 'undefined') {
      const schedule = typeof requestIdleCallback === 'function'
        ? (fn: () => void) => requestIdleCallback(fn, { timeout: 2500 })
        : (fn: () => void) => setTimeout(fn, 1200);
      const scheduledGen = classificationGen;
      schedule(() => {
        if (scheduledGen !== classificationGen || loadedOnce || isOffline()) return;
        const probeGen = classificationGen;
        const probe = new Image();
        probe.crossOrigin = 'anonymous';
        probe.referrerPolicy = 'no-referrer';
        probe.onload = () => {
          if (probeGen !== classificationGen || loadedOnce || isOffline()) return;
          const classified = classifyCameraImageElement(probe, { source: mabou.id, areaId: mabou.area });
          if (!classified) {
            clearClassification();
            return;
          }
          lastClassification = classified;
          badge.textContent = roadConditionLabel(classified.state);
          options.onRoadCondition?.(classified.roadInput, classified);
        };
        probe.onerror = () => { /* stay silent offline; weather stays authoritative */ };
        probe.src = resolveImage(mabou);
      });
    }
  }

  function setAreaSnowOnGround(areaId: string, hasSnow: boolean): void {
    bumpAreaStillGen(areaId);
    applyAreaSnow(areaId, hasSnow);
  }

  return {
    element: details,
    lastClassification: () => lastClassification,
    loadLiveCameras,
    setAreaSnowOnGround,
    teardownLiveViews,
  };
}

export interface HighwayCameraBackOptions {
  camera: HighwayCamera;
  site: Pick<Site, 'brand'>;
  areaId: string;
  params?: URLSearchParams;
  historyBack?: () => void;
  navigate?: (url: string) => void;
  getHistoryLength?: () => number;
  getReferrer?: () => string;
  getCurrentHref?: () => string;
  scheduleRearm?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  cancelRearm?: (id: ReturnType<typeof setTimeout>) => void;
  rearmDelayMs?: number;
}

export interface HighwayCameraBackHandle {
  readonly button: HTMLButtonElement;
  readonly fallbackUrl: string;
  goBack(): void;
  dispose(): void;
}

const BACK_STYLE_ID = 'highwayCamBackStyle';
const BACK_CSS = `
#cameraBackButton{position:fixed;z-index:30;top:calc(12px + var(--safe-top,var(--test-safe-top,env(safe-area-inset-top,0px))));left:calc(12px + var(--test-safe-left,env(safe-area-inset-left,0px)));box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:88px;min-height:44px;padding:0 16px;border:1px solid rgba(238,242,246,.42);border-radius:999px;background:rgba(8,14,20,.84);color:#eef2f6;font:600 15px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.01em;box-shadow:0 2px 10px rgba(0,0,0,.42);cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
#cameraBackButton:hover{background:rgba(16,28,40,.94);border-color:rgba(238,242,246,.68)}
#cameraBackButton:active{transform:scale(.97);background:rgba(24,40,56,.96)}
#cameraBackButton:focus-visible{outline:3px solid #fff;outline-offset:2px}
@media(pointer:coarse){#cameraBackButton{min-width:96px;min-height:48px;padding:0 18px;font-size:16px}}
`;

function ensureBackStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(BACK_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = BACK_STYLE_ID;
  style.textContent = BACK_CSS;
  document.head.appendChild(style);
}

/** Mount a thumb-sized, safe-area-aware Back button (and desktop Escape shortcut) on a full highway camera view page. */
export function mountHighwayCameraBackControl(options: HighwayCameraBackOptions): HighwayCameraBackHandle {
  ensureBackStyles();
  const fallbackUrl = cameraBackUrl(options.site, options.areaId, options.params);
  const getHistoryLength = options.getHistoryLength ?? (() => (typeof history !== 'undefined' ? history.length : 0));
  const getReferrer = options.getReferrer ?? (() => (typeof document !== 'undefined' ? document.referrer ?? '' : ''));
  const getCurrentHref = options.getCurrentHref ?? (() => (typeof location !== 'undefined' ? location.href : ''));
  const historyBack = options.historyBack ?? (() => { if (typeof history !== 'undefined') history.back(); });
  const navigate = options.navigate ?? (url => { if (typeof location !== 'undefined') location.replace(url); });
  const scheduleRearm = options.scheduleRearm ?? ((fn, ms) => setTimeout(fn, ms));
  const cancelRearm = options.cancelRearm ?? (id => { clearTimeout(id); });
  const rearmDelayMs = options.rearmDelayMs ?? 500;

  // 'idle' -> first tap tries history.back() (when safe) and enters 'history-pending'.
  // After rearmDelayMs without unloading, 'fallback-ready' lets a second tap fall back to fallbackUrl
  // without interrupting a slow in-flight history traversal. A same-document popstate falls back at once.
  let state: 'idle' | 'history-pending' | 'fallback-ready' | 'navigating' = 'idle';
  let rearmTimer: ReturnType<typeof setTimeout> | null = null;
  const clearTimer = (): void => {
    if (rearmTimer !== null) {
      cancelRearm(rearmTimer);
      rearmTimer = null;
    }
  };
  const fallbackNow = (): void => {
    clearTimer();
    if (state === 'navigating') return;
    state = 'navigating';
    navigate(fallbackUrl);
  };
  const goBack = (): void => {
    if (state === 'history-pending' || state === 'navigating') return;
    if (state === 'fallback-ready') {
      fallbackNow();
      return;
    }
    if (canUseCameraHistoryBack(getHistoryLength(), getReferrer(), getCurrentHref())) {
      state = 'history-pending';
      rearmTimer = scheduleRearm(() => {
        rearmTimer = null;
        if (state === 'history-pending') state = 'fallback-ready';
      }, rearmDelayMs);
      historyBack();
    } else {
      fallbackNow();
    }
  };

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'cameraBackButton';
  button.setAttribute('aria-label', `Back from ${options.camera.name} view`);
  button.title = 'Back to title card (Esc)';
  button.textContent = '← Back';

  const stopPointer = (ev: Event) => { ev.stopPropagation(); };
  for (const type of ['pointerdown', 'pointerup', 'pointermove']) button.addEventListener(type, stopPointer);
  button.addEventListener('click', goBack);
  document.body.appendChild(button);

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.code !== 'Escape' || ev.repeat) return;
    const target = ev.target as { closest?: (sel: string) => unknown } | null;
    if (target && typeof target.closest === 'function' && target.closest('input,select,textarea')) return;
    ev.preventDefault();
    ev.stopImmediatePropagation?.();
    goBack();
  };
  const onPageHide = (): void => { clearTimer(); };
  const onPageShow = (): void => { clearTimer(); state = 'idle'; };
  const onPopState = (): void => {
    if (state === 'history-pending' || state === 'fallback-ready') fallbackNow();
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('popstate', onPopState);
  }

  return {
    button,
    fallbackUrl,
    goBack,
    dispose(): void {
      clearTimer();
      button.remove();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', onKeyDown, { capture: true });
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('pageshow', onPageShow);
        window.removeEventListener('popstate', onPopState);
      }
    },
  };
}
