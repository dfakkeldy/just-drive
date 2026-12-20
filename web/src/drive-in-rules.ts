// Pure rules, invented site definitions, film catalogue reader and Screen View camera framing for drive-in cinemas.
// Browser-free so Node checks and mutations test the exact production logic.

import type { Place } from './places';

/**
 * False until the owner says yes to putting the films and drive-ins in the public game.
 * While false, drive-ins appear only when `?drivein=1` is in the page address.
 */
export const DRIVE_IN_OFFERED = false;

/** Maximum site asset size for a film file (under Cloudflare's 25 MiB hard cap). */
export const DRIVE_IN_MAX_SITE_BYTES = 24_000_000;

/** Distance (m) within which the 3D drive-in cinema builds and draws; beyond this it costs nothing. */
export const DRIVE_IN_BUILD_RANGE = 1100;

/** Distance (m) beyond which a playing film stops automatically when the player drives away. */
export const DRIVE_IN_LEAVE_RANGE = 78;

/** Local lot geometry (metres). Local +v runs away from the highway into the lot; +u runs right when facing +v. */
export const DRIVE_IN_LOT = Object.freeze({
  /** Half-width of the gravel viewing lot along the road (m). */
  halfWidth: 34,
  /** Rear edge of the viewing lot, toward the highway (m). */
  vNear: -28,
  /** Far edge of the viewing lot, behind the screen (m). */
  vFar: 32,
  /** Smooth grade transition margin outside the pad (m). */
  gradeMargin: 16,
  /** Distance from lot centre to highway centreline (m). */
  highwayV: -55,
  /** Entry gravel lane u bounds [min, max] (m). */
  entryU: [-24, -12] as readonly [number, number],
  /** Exit gravel lane u bounds [min, max] (m). */
  exitU: [14, 26] as readonly [number, number],
  /** Big screen centre v coordinate (m); screen faces -v (toward the rows and the highway). */
  screenV: 25,
  /** Active 16:9 screen picture width and height (m). */
  screenWidth: 18.4,
  screenHeight: 10.35,
  /** Active 16:9 screen picture centre height above the graded ground at screenV (m). */
  screenCenterY: 10.2,
  /** Three parking rows: v coordinates (m). */
  rowsV: [2, -10, -22] as readonly number[],
  /** Six bay centres along u (m), with speaker posts standing between bays. */
  baysU: [-22.5, -13.5, -4.5, 4.5, 13.5, 22.5] as readonly number[],
  /** Speaker post u positions along each row (m). */
  postsU: [-27, -18, -9, 0, 9, 18, 27] as readonly number[],
  /** Ticket booth centre (u, v) and footprint (w, d) in metres. */
  ticketBooth: { u: -8.5, v: -34.5, w: 3.0, d: 2.6, h: 3.0 } as const,
  /** Concession & projection booth centre (u, v) and footprint (w, d) in metres. */
  concession: { u: 0, v: -31.5, w: 9.2, d: 5.4, h: 3.9 } as const,
  /** Roadside marquee sign centre (u, v) in metres. */
  marquee: { u: 1.5, v: -44.5, w: 7.4, h: 5.4 } as const,
});

export interface DriveInSiteSpec {
  readonly id: 'mabou-drive-in' | 'strait-drive-in';
  readonly area: 'mabou' | 'pointtupper';
  readonly name: string;
  /** Always true: every drive-in cinema is an invented place on open ground, never a real business or house. */
  readonly invented: true;
  readonly roadName: string;
  readonly note: string;
  /** Lot centre in EPSG:2961 (east, north). */
  readonly centerE: number;
  readonly centerN: number;
  /** Nearest highway centreline point in EPSG:2961 (east, north). */
  readonly roadE: number;
  readonly roadN: number;
  /** Unit vector from highway into the lot in EPSG:2961 (east, north). */
  readonly inE: number;
  readonly inN: number;
  /** Graded lot base elevation at lot centre (raw surveyed metres, before EXAG). */
  readonly padElevation: number;
  /** Gentle amphitheatre slope along +v (metres per metre, negative slopes gently toward screen). */
  readonly padSlopeV: number;
  /** Highway elevation at (roadE, roadN) in raw surveyed metres. */
  readonly roadElevation: number;
}

/**
 * Two invented drive-in cinemas on verified open, treeless ground beside main highways:
 * - Mabou Starlight Drive-In: Highway 19 north-east of Mabou (pure open field, 270 m from nearest barn, >4.2 km from start-up views).
 * - Strait Starlight Drive-In: Highway 4 north-east of Port Hawkesbury (open ground, 173 m from nearest shed, >2.6 km from start-up views).
 * Kept strictly out of 1884.
 */
export const DRIVE_IN_SITES: readonly DriveInSiteSpec[] = Object.freeze([
  Object.freeze({
    id: 'mabou-drive-in',
    area: 'mabou',
    name: 'Mabou Starlight Drive-In',
    invented: true,
    roadName: 'Highway 19',
    note: 'An invented drive-in cinema beside Highway 19, north-east of Mabou. Pull into the gravel lot to watch music videos on the big screen.',
    centerE: 626933.1,
    centerN: 5106849.5,
    roadE: 626984.72,
    roadN: 5106830.5,
    inE: -0.9384486049,
    inN: 0.3454189166,
    padElevation: 93.8,
    padSlopeV: -0.02,
    roadElevation: 95.37,
  }),
  Object.freeze({
    id: 'strait-drive-in',
    area: 'pointtupper',
    name: 'Strait Starlight Drive-In',
    invented: true,
    roadName: 'Highway 4',
    note: 'An invented drive-in cinema beside Highway 4, north-east of Port Hawkesbury. Pull into the gravel lot to watch music videos on the big screen.',
    centerE: 630879.9,
    centerN: 5054445.0,
    roadE: 630852.26,
    roadN: 5054492.58,
    inE: 0.5023108785,
    inN: -0.8646871005,
    padElevation: 71.7,
    padSlopeV: -0.008,
    roadElevation: 71.68,
  }),
]);

export function driveInSiteForArea(areaId: string): DriveInSiteSpec | null {
  return DRIVE_IN_SITES.find(s => s.area === areaId) ?? null;
}

/**
 * True only in modern era (never 1884) for an area with a drive-in, when offered publicly or enabled via `?drivein=1`.
 * `?drivein=0` always disables it.
 */
export function driveInEnabled(
  areaId: string,
  eraModern: boolean,
  params: URLSearchParams,
  offered = DRIVE_IN_OFFERED,
): boolean {
  if (!eraModern) return false;
  if (!driveInSiteForArea(areaId)) return false;
  const flag = params.get('drivein')?.trim().toLowerCase();
  if (flag === '0' || flag === 'off' || flag === 'false') return false;
  if (flag === '1' || flag === 'on' || flag === 'true') return true;
  return offered;
}

/** Convert site-local (u right, v into lot) to EPSG:2961 (east, north). */
export function driveInLocalToEpsg(site: DriveInSiteSpec, u: number, v: number): { e: number; n: number } {
  // Right-handed basis: in = (inE, inN), right (+u) = (inN, -inE).
  return {
    e: site.centerE + u * site.inN + v * site.inE,
    n: site.centerN - u * site.inE + v * site.inN,
  };
}

/** Convert world coordinates (x, z) relative to area village origin to site-local (u, v). */
export function driveInWorldToLocal(
  site: DriveInSiteSpec,
  village: readonly [number, number],
  x: number,
  z: number,
): { u: number; v: number } {
  const de = (x + village[0]) - site.centerE;
  const dn = (village[1] - z) - site.centerN;
  return {
    u: de * site.inN - dn * site.inE,
    v: de * site.inE + dn * site.inN,
  };
}

/** Convert site-local (u, v) to world coordinates (x, z) relative to area village origin. */
export function driveInLocalToWorld(
  site: DriveInSiteSpec,
  village: readonly [number, number],
  u: number,
  v: number,
): { x: number; z: number } {
  const { e, n } = driveInLocalToEpsg(site, u, v);
  return { x: e - village[0], z: village[1] - n };
}

/** Heading (game radians, 0 = north, +PI/2 = east) facing into the lot toward the big screen. */
export function driveInScreenHeading(site: DriveInSiteSpec): number {
  return Math.atan2(site.inE, site.inN);
}

/** Places list entry for the area's invented drive-in (empty in 1884 or areas without one). */
export function driveInPlaces(areaId: string, eraModern: boolean): Place[] {
  if (!eraModern) return [];
  const site = driveInSiteForArea(areaId);
  if (!site) return [];
  // Jump directly into a prime Row 2 bay facing the big screen, ready to pick a film or drive out.
  const bay = driveInLocalToEpsg(site, -4.5, DRIVE_IN_LOT.rowsV[1]);
  return [{
    id: site.id,
    area: site.area,
    name: site.name,
    kind: 'site',
    e: site.centerE,
    n: site.centerN,
    radius: 95,
    note: site.note,
    sources: ['src/drive-in-site.ts'],
    start: { e: bay.e, n: bay.n, heading: driveInScreenHeading(site) },
  }];
}

/** True when a world position is inside the drive-in viewing lot (ready to pick and watch a film). */
export function inDriveInLot(
  site: DriveInSiteSpec,
  village: readonly [number, number],
  x: number,
  z: number,
): boolean {
  const { u, v } = driveInWorldToLocal(site, village, x, z);
  return Math.abs(u) <= DRIVE_IN_LOT.halfWidth + 2 && v >= DRIVE_IN_LOT.vNear - 2 && v <= DRIVE_IN_LOT.screenV - 3;
}

/** Distance from world position to the drive-in lot centre (m). */
export function driveInDistance(
  site: DriveInSiteSpec,
  village: readonly [number, number],
  x: number,
  z: number,
): number {
  const cx = site.centerE - village[0];
  const cz = village[1] - site.centerN;
  return Math.hypot(x - cx, z - cz);
}

export type DriveInBrand = 'mail' | 'just';

export interface DriveInFilm {
  readonly id: string;
  readonly file: string;
  readonly title: string;
  readonly subtitle: string;
  readonly seconds: number;
  readonly bytes: number;
  readonly modes: readonly DriveInBrand[];
  readonly creditText: string;
}

const SAFE_MP4 = /^[a-z0-9][a-z0-9._-]*\.mp4$/i;

/** Parse videos.json / videos-just.json, dropping malformed entries and filtering by game brand. */
export function readDriveInFilms(json: unknown, brand: DriveInBrand): DriveInFilm[] {
  const list = (json as { films?: unknown } | null)?.films;
  if (!Array.isArray(list)) return [];
  const out: DriveInFilm[] = [];
  const seen = new Set<string>();
  for (const item of list as Partial<DriveInFilm>[]) {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    if (typeof item.file !== 'string' || !SAFE_MP4.test(item.file)) continue;
    if (typeof item.title !== 'string' || !item.title.trim()) continue;
    const seconds = Number(item.seconds);
    if (!Number.isFinite(seconds) || seconds <= 1) continue;
    const bytes = Number(item.bytes ?? 0);
    if (!Number.isFinite(bytes) || bytes < 0) continue;
    const rawModes = Array.isArray(item.modes)
      ? item.modes.filter((m): m is DriveInBrand => m === 'mail' || m === 'just')
      : (['mail', 'just'] as DriveInBrand[]);
    if (!rawModes.includes(brand)) continue;
    seen.add(item.id);
    out.push({
      id: item.id,
      file: item.file,
      title: item.title.trim(),
      subtitle: typeof item.subtitle === 'string' ? item.subtitle.trim() : '',
      seconds,
      bytes,
      modes: rawModes,
      creditText: typeof item.creditText === 'string' ? item.creditText.trim() : '',
    });
  }
  return out;
}

export interface ScreenViewCamera {
  /** Camera position in site-local (u, y above screen ground, v). */
  readonly u: number;
  readonly y: number;
  readonly v: number;
  /** Look-at target in site-local (u, y above screen ground, v). */
  readonly lookU: number;
  readonly lookY: number;
  readonly lookV: number;
  /** Vertical field of view (degrees). */
  readonly fov: number;
}

/**
 * Compute a Screen View camera pose inside the drive-in lot so the entire 16:9 big screen
 * fits comfortably in both desktop landscape and narrow portrait phones (zero horizontal crop,
 * leaving room below for the compact controls bar while keeping the sky and lot visible around it).
 */
export function driveInCameraPose(
  aspect: number,
  carLocal: { u: number; v: number },
  screenWidth = DRIVE_IN_LOT.screenWidth,
  screenHeight = DRIVE_IN_LOT.screenHeight,
  screenCenterY = DRIVE_IN_LOT.screenCenterY,
): ScreenViewCamera {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 16 / 9;
  const portrait = safeAspect < 1;
  // Margins around the 16:9 frame: leave clean room below for the controls bar on both desktop and phone.
  const fillW = portrait ? 0.90 : 0.78;
  const fillH = portrait ? 0.44 : 0.60;
  // Max distance 50 m keeps the camera at v >= -25 m, always cleanly in front of the concession booth (v = -28.8 m).
  const maxDist = 50;
  // Widen FOV smoothly on ultra-narrow screens (aspect < 0.36) so the full screen width still fits inside maxDist.
  let fov = portrait ? 58 : 42;
  if (portrait) {
    const neededTanH = (screenWidth / 2) / (maxDist * fillW);
    const minFov = (Math.atan(neededTanH / safeAspect) * 360) / Math.PI;
    if (minFov > fov) fov = Math.min(92, Math.ceil(minFov));
  }
  const tanHalfV = Math.tan((fov * Math.PI) / 360);
  const tanHalfH = tanHalfV * safeAspect;
  const distForW = (screenWidth / 2) / (tanHalfH * fillW);
  const distForH = (screenHeight / 2) / (tanHalfV * fillH);
  // Clamp distance so the camera always stays inside the drive-in lot (between Row 1 and Concession).
  const dist = Math.max(portrait ? 18 : 23, Math.min(maxDist, Math.max(distForW, distForH)));

  // Keep a subtle hint of the player's own bay side offset so you still feel parked in your spot.
  const u = Math.max(-7, Math.min(7, carLocal.u * 0.35));
  const v = DRIVE_IN_LOT.screenV - dist;
  // Eye height near a parked car's roof/windshield looking gently up at the big screen.
  const y = portrait ? 3.2 : 2.6;
  // Aim slightly below screen centre so the entire 16:9 frame sits cleanly above the bottom controls bar.
  const lookY = portrait ? screenCenterY - 2.2 : screenCenterY - 2.3;

  return { u, y, v, lookU: 0, lookY, lookV: DRIVE_IN_LOT.screenV, fov };
}
