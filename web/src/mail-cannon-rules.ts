/**
 * Pure rules for Mail Cannon scoring: throw distance, vehicle launch speed, clean opening hits, box-hit fall-outs and
 * misses. No DOM, no three.js. Game code reports plain facts onto the shared score stream (score-events.ts);
 * score-rules.ts and mail-cannon-feedback.ts read these rules.
 */
import { mailboxShape } from './mailbox-rules';

export const MAIL_CANNON_KIND = 'mailCannon';
/** Base points for a reference Mail Cannon throw (score-rules.ts POINTS row). */
export const MAIL_CANNON_BASE = 35;

/** How throw distance, launch speed and hit quality scale a Mail Cannon throw. */
export const MAIL_CANNON_MARKS = Object.freeze({
  /** Reference horizontal throw distance from the car to the box, metres. */
  distance: 12,
  /** Distance factor floor and ceiling (2.4 m to 30 m scales smoothly). */
  minDistance: 0.2,
  maxDistance: 2.5,
  /** Reference vehicle speed at launch, m/s (~65 km/h). */
  speed: 18,
  /** Added speed share at reference speed: 1 at standstill, growing with speed up to maxSpeed. */
  speedBonus: 0.75,
  maxSpeed: 2.2,
  /** Ceiling on the distance x speed factor before the hit-quality multiplier. */
  most: 3,
  /** Clean hit through the upright box opening: +50% bonus. */
  clean: 1.5,
  /** Delivered ground drop (community cabinet or pre-existing down box): base rate, no opening bonus. */
  drop: 1,
  /** Piece hit the box (rim, casing, stuffed or non-due) and fell out: scores much less. */
  fallout: 0.4,
});

/** Highest possible eventSize() multiplier for a single Mail Cannon throw (used by board-rules.ts ceiling). */
export const MAIL_CANNON_MAX_SIZE = MAIL_CANNON_MARKS.most * MAIL_CANNON_MARKS.clean;

/** Outer rim/casing pad around a mailbox in local metres: captures throws that clip the box without entering the door. */
export const MAIL_CANNON_RIM = 0.14;

export type MailCannonHit = 'clean' | 'drop' | 'fallout' | 'miss';

/** Plain facts of one Mail Cannon throw, carried on ScoreEvent.mailCannon. */
export interface MailCannonFacts {
  /** Horizontal metres from the car at launch to where the piece hit the box. */
  readonly distance: number;
  /** Vehicle speed at launch, m/s. */
  readonly speed: number;
  /** 'clean' opening hit, 'drop' cabinet/down-box delivery, 'fallout' hit box and fell out, or 'miss'. */
  readonly hit: MailCannonHit;
  /** Permanent props index of the box that was hit, or -1 when unknown or a miss. */
  readonly target: number;
}

interface Point { readonly x: number; readonly y: number; readonly z: number }

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * True when the swept local segment a -> b intersects the physical mailbox body or door rim.
 * Used only after entersMailbox() returned false, so a piece that clips the box and falls out still registers a hit.
 */
export function hitsMailboxBody(a: Point, b: Point, style: number): boolean {
  const { width, height, depth } = mailboxShape(style);
  const pad = MAIL_CANNON_RIM;
  const x0 = -width / 2 - pad, x1 = width / 2 + pad;
  const y0 = 1.05 - pad, y1 = 1.05 + height + pad;
  const z0 = -depth / 2 - pad, z1 = depth / 2 + 0.02;
  let tMin = 0, tMax = 1;
  const clip = (p0: number, p1: number, lo: number, hi: number): boolean => {
    const d = p1 - p0;
    if (Math.abs(d) < 1e-12) return p0 >= lo && p0 <= hi;
    let a0 = (lo - p0) / d, a1 = (hi - p0) / d;
    if (a0 > a1) { const tmp = a0; a0 = a1; a1 = tmp; }
    tMin = Math.max(tMin, a0);
    tMax = Math.min(tMax, a1);
    return tMin <= tMax;
  };
  return clip(a.x, b.x, x0, x1) && clip(a.y, b.y, y0, y1) && clip(a.z, b.z, z0, z1);
}

/** Size multiplier for score-rules.ts eventSize(): 0 on a miss, more for distance and speed, bonus on a clean hit. */
export function mailCannonSize(f: MailCannonFacts): number {
  if (f.hit === 'miss') return 0;
  const m = MAIL_CANNON_MARKS;
  const distance = Number.isFinite(f.distance) && f.distance > 0 ? f.distance : 0;
  const speed = Number.isFinite(f.speed) && f.speed > 0 ? f.speed : 0;
  const distFactor = clamp(distance / m.distance, m.minDistance, m.maxDistance);
  const speedFactor = clamp(1 + (speed / m.speed) * m.speedBonus, 1, m.maxSpeed);
  const quality = f.hit === 'clean' ? m.clean : f.hit === 'drop' ? m.drop : m.fallout;
  return Math.min(m.most, distFactor * speedFactor) * quality;
}

/** Standalone Mail Cannon points for one throw (0 on a miss). */
export function mailCannonPoints(f: MailCannonFacts): number {
  return Math.round(MAIL_CANNON_BASE * mailCannonSize(f));
}

/** Compact wire code for board-rules.ts: 0 fallout, 1 drop, 2 clean. */
export function mailCannonHitCode(hit: MailCannonHit): 0 | 1 | 2 {
  return hit === 'clean' ? 2 : hit === 'drop' ? 1 : 0;
}

export function mailCannonHitFromCode(code: number): MailCannonHit {
  return code === 2 ? 'clean' : code === 1 ? 'drop' : 'fallout';
}

/** Short uppercase tag for the Mail Cannon pill. */
export function mailCannonTag(hit: MailCannonHit): string {
  return hit === 'clean' ? 'CLEAN' : hit === 'drop' ? 'DROP' : hit === 'fallout' ? 'FELL OUT' : '';
}

/** One compact readout line for the light HUD pill (readable on desktop and 390x844 phone). */
export function mailCannonReadout(f: MailCannonFacts, points = mailCannonPoints(f)): string {
  if (f.hit === 'miss' || points <= 0) return '';
  const dist = Math.max(1, Math.round(Number.isFinite(f.distance) ? f.distance : 0));
  const kmh = Math.max(0, Math.round((Number.isFinite(f.speed) ? f.speed : 0) * 3.6));
  const tag = mailCannonTag(f.hit);
  return `+${points} · ${dist} m${kmh > 0 ? ` · ${kmh} km/h` : ''}${tag ? ` · ${tag}` : ''}`;
}

/** Suffix for Get Fired's last-offence line (fired.ts), matching drift's ' · clean'. */
export function mailCannonFiredTag(f: MailCannonFacts): string {
  return f.hit === 'clean' ? ' · clean' : f.hit === 'fallout' ? ' · fell out' : '';
}
