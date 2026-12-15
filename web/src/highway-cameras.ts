// Nova Scotia 511 highway cameras inside the game land.
// Pure TypeScript with zero relative runtime imports so Node tools (tools/just-home.mjs),
// Vite and checks share one single source of truth.

/** Camera pose in EPSG:2961 (UTM 20N) and game camera angles.
 * heading: compass degrees clockwise from north (0 = N, 90 = E, 180 = S, 270 = W).
 * pitch: degrees (negative looks down). fov: vertical field of view in degrees.
 * eye: height above the ground in metres (used with camground=1). */
export interface HighwayCameraPose {
  readonly e: number;
  readonly n: number;
  readonly eye: number;
  readonly heading: number;
  readonly pitch: number;
  readonly fov: number;
  readonly exag: number;
}

export interface HighwayCamera {
  /** Stable identifier shared with road-condition sources (#1491 / #1495). */
  readonly id: 'mabou-hwy19' | 'canso-causeway';
  /** 511 Nova Scotia camera site ID (/map/Cctv/<siteId>). */
  readonly siteId: number;
  readonly name: string;
  readonly roadway: string;
  /** Burned-in caption shown on the provincial RWIS camera image. */
  readonly caption: string;
  /** Game area ID containing this camera. */
  readonly area: 'mabou' | 'cansocauseway';
  /** WGS84 latitude and longitude published by 511 Nova Scotia (/map/mapIcons/Cameras). */
  readonly lat: number;
  readonly lon: number;
  /** Direct 511 Nova Scotia JPEG URL (never proxied or stored in the repo or site). */
  readonly imageUrl: string;
  /** Official Nova Scotia Public Works camera page. */
  readonly pageUrl: string;
  /** 511 Nova Scotia camera list page. */
  readonly mapUrl: string;
  /** 511 tooltip refresh polling interval in ms (data-refresh-rate). */
  readonly refreshPollMs: number;
  /** Provider-stated reload cadence under ideal conditions (DPW disclaimer). */
  readonly providerRefreshText: string;
  /** Whether provider non-commercial reproduction terms allow direct unmodified display. */
  readonly termsAllowed: boolean;
  /** Matched in-game camera pose showing the same road, direction and horizon. */
  readonly pose: HighwayCameraPose;
  /** Static autumn game still for the public front page (shipped in /about/img/). */
  readonly stillPath: string;
  /** Static winter game still for the public front page when snow is on the ground (shipped in /about/img/). */
  readonly winterStillPath: string;
  /** Same autumn game still inside the PWA offline shell (shipped in /offline/cameras/). */
  readonly offlineStillPath: string;
  /** Same winter game still inside the PWA offline shell (shipped in /offline/cameras/). */
  readonly offlineWinterStillPath: string;
  /** Whether the Mabou Hwy 19 road-condition classifier is calibrated for this camera's ROI. */
  readonly supportsClassifier: boolean;
}

/** Attribution and terms summary for 511 Nova Scotia camera images.
 * Source: https://511.novascotia.ca/about/about and https://novascotia.ca/copyright/
 * Non-commercial reproduction without modification is permitted without charge or further
 * permission, provided it is not represented as official or government-endorsed. */
export const HIGHWAY_CAMERA_ATTRIBUTION =
  '© Province of Nova Scotia, Department of Public Works (511 Nova Scotia)';
export const HIGHWAY_CAMERA_TERMS_URL = 'https://511.novascotia.ca/about/about';
export const HIGHWAY_CAMERA_DISCLAIMER =
  'Informational only; images reload about every 30–40 min and may be delayed. Not an official road report.';

/** Nova Scotia 511 highway cameras inside the game land.
 * Coordinates come from 511.novascotia.ca/map/mapIcons/Cameras; poses are matched visually
 * to the game land without copying or tracing any camera pixels. */
export const HIGHWAY_CAMERAS: readonly HighwayCamera[] = Object.freeze([
  Object.freeze({
    id: 'mabou-hwy19',
    siteId: 9,
    name: 'Mabou (Highway 19)',
    roadway: 'Highway 19',
    caption: 'Mabou Hwy 19 S, NS',
    area: 'mabou',
    lat: 46.1035,
    lon: -61.3566,
    imageUrl: 'https://511.novascotia.ca/map/Cctv/9',
    pageUrl: 'https://novascotia.ca/tran/cameras/cameradetails.asp?id=Mabou',
    mapUrl: 'https://511.novascotia.ca/cctv',
    refreshPollMs: 60_000,
    providerRefreshText: '30–40 min',
    termsAllowed: true,
    pose: Object.freeze({ e: 627011, n: 5106859, eye: 10.5, heading: 217, pitch: -5.5, fov: 40, exag: 1 }),
    stillPath: '/about/img/cam-mabou.jpg',
    winterStillPath: '/about/img/cam-mabou-winter.jpg',
    offlineStillPath: '/offline/cameras/cam-mabou.jpg',
    offlineWinterStillPath: '/offline/cameras/cam-mabou-winter.jpg',
    supportsClassifier: true,
  }),
  Object.freeze({
    id: 'canso-causeway',
    siteId: 4,
    name: 'Canso Causeway (Highway 104)',
    roadway: 'Highway 104',
    caption: 'Canso Causeway Hwy 4 E, NS',
    area: 'cansocauseway',
    lat: 45.6472,
    lon: -61.414,
    imageUrl: 'https://511.novascotia.ca/map/Cctv/4',
    pageUrl: 'https://novascotia.ca/tran/cameras/cameradetails.asp?id=Canso%20Causeway',
    mapUrl: 'https://511.novascotia.ca/cctv',
    refreshPollMs: 60_000,
    providerRefreshText: '30–40 min',
    termsAllowed: true,
    pose: Object.freeze({ e: 623585.5, n: 5056073.4, eye: 12.5, heading: 237, pitch: -8, fov: 42, exag: 1 }),
    stillPath: '/about/img/cam-cansocauseway.jpg',
    winterStillPath: '/about/img/cam-cansocauseway-winter.jpg',
    offlineStillPath: '/offline/cameras/cam-cansocauseway.jpg',
    offlineWinterStillPath: '/offline/cameras/cam-cansocauseway-winter.jpg',
    supportsClassifier: false,
  }),
]);

export function cameraById(id: string): HighwayCamera | undefined {
  return HIGHWAY_CAMERAS.find(c => c.id === id);
}

export function camerasForArea(areaId: string): readonly HighwayCamera[] {
  const first = HIGHWAY_CAMERAS.filter(c => c.area === areaId);
  const rest = HIGHWAY_CAMERAS.filter(c => c.area !== areaId);
  return [...first, ...rest];
}

/** Query string for rendering the game's live 3D view at a highway camera's exact pose. */
export function cameraQuery(
  cam: HighwayCamera,
  options: {
    includeArea?: boolean;
    low?: boolean;
    still?: boolean;
    liveWeather?: boolean;
    siteQuery?: 'just';
    extra?: URLSearchParams;
  } = {},
): string {
  const q = new URLSearchParams();
  if (options.siteQuery === 'just') q.set('site', 'just');
  if (options.includeArea !== false) q.set('area', cam.area);
  const { e, n, eye, heading, pitch, fov, exag } = cam.pose;
  q.set('cam', `${e},${n},${eye},${heading},${pitch},${fov}`);
  q.set('camground', '1');
  q.set('exag', String(exag));
  q.set('hud', '0');
  if (options.low) q.set('q', 'low');
  if (options.still) q.set('still', '1');
  let hasFixedWeather = false;
  if (options.extra) {
    for (const key of ['playerDate', 'playerTime', 'weather', 'season', 'rain', 'hour'] as const) {
      const value = options.extra.get(key);
      if (value) {
        q.set(key, value);
        hasFixedWeather = true;
      }
    }
  }
  if (options.liveWeather !== false && !hasFixedWeather) q.set('weather', 'live');
  return q.toString();
}

/** Same-site URL that opens the game at this highway camera's matched pose.
 * On the Just Drive host (`pathMode: true`), the path names the area (`/<area>?...`).
 * On localhost Just Drive (`site.brand === 'just'`, `pathMode: false`), preserves `site=just` in the query. */
export function cameraLiveUrl(
  cam: HighwayCamera,
  site: { readonly brand: 'mail' | 'just' } = { brand: 'just' },
  options: { low?: boolean; still?: boolean; liveWeather?: boolean; extra?: URLSearchParams; pathMode?: boolean } = {},
): string {
  const pathArea = options.pathMode ?? (site.brand === 'just');
  const siteQuery = !pathArea && site.brand === 'just' ? 'just' : undefined;
  const query = cameraQuery(cam, {
    includeArea: !pathArea,
    low: options.low,
    still: options.still,
    liveWeather: options.liveWeather,
    siteQuery,
    extra: options.extra,
  });
  return pathArea ? `/${cam.area}?${query}` : `/?${query}`;
}

/** Match a `?cam=e,n,eye,heading,pitch,fov` query against the known highway cameras. */
export function cameraForQuery(params: URLSearchParams): HighwayCamera | null {
  const raw = params.get('cam');
  if (!raw) return null;
  const parts = raw.split(',').map(Number);
  if (parts.length < 6 || parts.some(n => !Number.isFinite(n))) return null;
  const [e, n, eye, heading, pitch, fov] = parts;
  for (const cam of HIGHWAY_CAMERAS) {
    const p = cam.pose;
    if (
      Math.abs(e - p.e) <= 1e-3 &&
      Math.abs(n - p.n) <= 1e-3 &&
      Math.abs(eye - p.eye) <= 1e-3 &&
      Math.abs(heading - p.heading) <= 1e-3 &&
      Math.abs(pitch - p.pitch) <= 1e-3 &&
      Math.abs(fov - p.fov) <= 1e-3
    ) {
      return cam;
    }
  }
  return null;
}

/** Return the matched highway camera when a full camera view page should show a Back control.
 * Embedded iframe previews (`still=1` or running inside an iframe) stay free of that button;
 * phone detail recovery (`q=low&detailRecovery=...`) keeps it. */
export function shouldShowCameraBack(params: URLSearchParams, isEmbedded = false): HighwayCamera | null {
  if (isEmbedded) return null;
  if (params.get('hud') !== '0' || params.get('camground') !== '1') return null;
  if (params.get('still') === '1') return null;
  return cameraForQuery(params);
}

/** True when `history.back()` will stay on the same origin and leave the current camera URL.
 * Rejects camera-view referrers too (e.g. after phone detail recovery's `location.replace`),
 * where the previous history entry may still belong to another site. */
export function canUseCameraHistoryBack(historyLength: number, referrer: string, currentHref: string): boolean {
  if (historyLength <= 1 || !referrer) return false;
  try {
    const ref = new URL(referrer);
    const cur = new URL(currentHref);
    if (ref.origin !== cur.origin || ref.href === cur.href) return false;
    if (cameraForQuery(ref.searchParams) !== null) return false;
    return true;
  } catch {
    return false;
  }
}

/** Fallback start URL (title card) with the same area when there is no same-site history to return to. */
export function cameraBackUrl(
  site: { readonly brand: 'mail' | 'just' },
  areaId: string,
  params?: URLSearchParams,
): string {
  const safeArea = areaId || 'mabou';
  if (site.brand === 'just') {
    const keepSite = params?.get('site') === 'just';
    return keepSite ? `/${encodeURIComponent(safeArea)}?site=just` : `/${encodeURIComponent(safeArea)}`;
  }
  return safeArea === 'mabou' ? '/' : `/?area=${encodeURIComponent(safeArea)}`;
}

export interface CameraBoundsReport {
  ok: boolean;
  reasons: string[];
  projectedE: number;
  projectedN: number;
  poseOffsetM: number;
}

/** Verify a camera's published 511 coordinates and matched pose both lie inside its playable area box
 * with valid viewing angles. Caller supplies the area box and projection from start-here.ts so there is no duplication. */
export function validateCameraConfig(
  cam: HighwayCamera,
  areaBox: readonly [number, number, number, number] | undefined,
  projected: { e: number; n: number },
): CameraBoundsReport {
  const reasons: string[] = [];
  const poseOffsetM = Math.hypot(cam.pose.e - projected.e, cam.pose.n - projected.n);
  if (!areaBox) {
    reasons.push(`unknown area ${cam.area}`);
  } else {
    const [w, s, e, n] = areaBox;
    const margin = 200;
    if (!(projected.e >= w + margin && projected.e <= e - margin && projected.n >= s + margin && projected.n <= n - margin)) {
      reasons.push(`511 lat/lon (${projected.e.toFixed(1)}, ${projected.n.toFixed(1)}) outside ${cam.area} playable box`);
    }
    if (!(cam.pose.e >= w + margin && cam.pose.e <= e - margin && cam.pose.n >= s + margin && cam.pose.n <= n - margin)) {
      reasons.push(`camera pose (${cam.pose.e}, ${cam.pose.n}) outside ${cam.area} playable box`);
    }
  }
  if (poseOffsetM > 25) reasons.push(`pose offset ${poseOffsetM.toFixed(1)} m exceeds 25 m from 511 point`);
  if (!Number.isFinite(cam.pose.heading) || cam.pose.heading < 0 || cam.pose.heading >= 360) {
    reasons.push(`heading ${cam.pose.heading} outside [0, 360)`);
  }
  if (!Number.isFinite(cam.pose.pitch) || cam.pose.pitch < -45 || cam.pose.pitch > 20) {
    reasons.push(`pitch ${cam.pose.pitch} outside [-45, 20]`);
  }
  if (!Number.isFinite(cam.pose.fov) || cam.pose.fov < 20 || cam.pose.fov > 80) {
    reasons.push(`fov ${cam.pose.fov} outside [20, 80]`);
  }
  if (!Number.isFinite(cam.pose.eye) || cam.pose.eye < 2 || cam.pose.eye > 30) {
    reasons.push(`eye ${cam.pose.eye} outside [2, 30]`);
  }
  if (!cam.imageUrl.startsWith('https://511.novascotia.ca/')) reasons.push('imageUrl must point directly to 511.novascotia.ca');
  if (!cam.pageUrl.startsWith('https://')) reasons.push('pageUrl must be HTTPS');
  if (!cam.stillPath.startsWith('/about/img/')) reasons.push('stillPath must live in /about/img/');
  if (!cam.winterStillPath.startsWith('/about/img/')) reasons.push('winterStillPath must live in /about/img/');
  if (cam.winterStillPath === cam.stillPath) reasons.push('winterStillPath must differ from stillPath');
  if (!cam.offlineStillPath.startsWith('/offline/cameras/')) reasons.push('offlineStillPath must live in /offline/cameras/');
  if (!cam.offlineWinterStillPath.startsWith('/offline/cameras/')) reasons.push('offlineWinterStillPath must live in /offline/cameras/');
  if (cam.offlineWinterStillPath === cam.offlineStillPath) reasons.push('offlineWinterStillPath must differ from offlineStillPath');
  if (cam.refreshPollMs < 30_000) reasons.push('refreshPollMs must be at least 30 s');
  return { ok: reasons.length === 0, reasons, projectedE: projected.e, projectedN: projected.n, poseOffsetM };
}

/** Format an instant in Atlantic time (America/Halifax) for the camera panel timestamp. */
export function formatAtlanticTimestamp(when: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Halifax',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    }).format(when);
  } catch {
    return when.toISOString().slice(11, 16) + ' UTC';
  }
}
