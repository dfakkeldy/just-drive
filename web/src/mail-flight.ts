/** The launch and one flight step are shared by live mail and the throw-now preview. */
export interface Flight { x: number; y: number; z: number; vx: number; vy: number; vz: number }
export interface Launch {
  x: number; y: number; z: number; vx: number; vz: number; heading: number; kind: number; thrown: number; sideOffset?: number;
}
export const MAIL_CYCLE = [0, 1, 0, 2, 1, 0, 2, 0, 3, 1, 2, 0, 1];
/** Holiday parcel rush: mostly safe small parcels (kind 2), keeping the same 1/13 oversize box rate so shifts stay fair. */
export const CHRISTMAS_MAIL_CYCLE = [2, 2, 0, 2, 2, 1, 2, 3, 2, 0, 2, 2, 1];
export const MAIL_SIZES = [[.34, .065, .23], [.38, .035, .27], [.36, .26, .3], [.72, .55, .62]];
export const FLIGHT_STEP = 1 / 60;
export const PREVIEW_TICKS = 120;
export const SIDE_MIN = .5;
export const SIDE_DOWN_LIMIT = 6.5;
export const SIDE_UP_LIMIT = 4;
export const FORWARD_MIN_LIMIT = 4.5;
export const FORWARD_BACK_LIMIT = 9.5;
export const FORWARD_RATE_LIMIT = .45;
export const LIFT_DOWN_LIMIT = 4.5;
export const LIFT_UP_LIMIT = 3;

function aimRange(side: number, forward: number) {
  const sMin = Math.min(side, Math.max(SIDE_MIN, side - SIDE_DOWN_LIMIT));
  const sMax = Math.max(side, side + SIDE_UP_LIMIT);
  const fUp = Math.max(FORWARD_MIN_LIMIT, Math.abs(forward) * FORWARD_RATE_LIMIT);
  const fDown = Math.max(FORWARD_BACK_LIMIT, Math.abs(forward) * FORWARD_RATE_LIMIT);
  return { sMin, sMax, fMin: forward - fDown, fMax: forward + fUp };
}
export function launchMail(v: Launch): Flight {
  const rightX = Math.cos(v.heading), rightZ = Math.sin(v.heading);
  const parcel = v.kind >= 2, sideways = parcel ? 6 : 7;
  const variety = Math.sin(v.thrown * 2.4);
  return { x: v.x + rightX * (v.sideOffset ?? .48), y: v.y - .08, z: v.z + rightZ * (v.sideOffset ?? .48),
    vx: v.vx + rightX * sideways + Math.sin(v.heading) * variety * .5,
    vz: v.vz + rightZ * sideways - Math.cos(v.heading) * variety * .5,
    vy: (parcel ? 2.1 : 2.5) + variety * .18 };
}
export function stepMail(p: Flight, kind: number, dt: number): Flight {
  const drag = kind === 1 ? Math.exp(-dt * 1.8) : Math.exp(-dt * .12);
  const vx = p.vx * drag, vz = p.vz * drag, vy = p.vy - (kind === 1 ? 5.8 : 9.81) * dt;
  return { vx, vy, vz, x: p.x + vx * dt, y: p.y + vy * dt, z: p.z + vz * dt };
}

export interface CatchTarget { x: number; z: number; y?: number; ground?: boolean; nx?: number; ny?: number; nz?: number }
type Ground = (x: number, z: number, referenceY?:number) => number | null;
export type FlightHit = (a: Flight, b: Flight, landed: boolean) => number;
/** One complete physics/contact tick. Prediction and assisted pieces use this same operation. */
export function advanceMail(p: Flight, kind: number, dt: number, ground: Ground, hit: FlightHit) {
  const flight = stepMail(p, kind, dt), floor = ground(flight.x, flight.z,flight.y);
  const landed = floor !== null && flight.y - MAIL_SIZES[kind][1] / 2 <= floor;
  return { flight, ground: floor, landed, hit: hit(p, flight, landed) };
}
interface Trace { hit: boolean; miss: number }
/** Up to two seconds, stopping at first contact. */
function trace(start: Flight, kind: number, target: CatchTarget, ground: Ground,
  hit: FlightHit, accepts: (index: number) => boolean, targetIndex: number): Trace {
  const level = ground(target.x, target.z);
  if (level === null) return { hit: false, miss: Infinity };
  const targetY = target.y ?? level + 1.2;
  let p = start, miss = Infinity;
  for (let k = 0; k < PREVIEW_TICKS; k++) {
    const contact = advanceMail(p, kind, FLIGHT_STEP, ground, hit), next = contact.flight;
    const index = contact.hit;
    if (index >= 0) return { hit: index === targetIndex && accepts(index), miss: Infinity };
    const distance = Math.hypot(next.x - target.x, next.y - targetY, next.z - target.z);
    if (distance < miss) miss = distance;
    if (contact.landed) break;
    p = next;
  }
  return { hit: false, miss };
}
export interface FlightBounds { x0: number; x1: number; z0: number; z1: number }
/** Drag only reduces horizontal speed. Cover both traces and every bounded aim change, plus landing reach. */
export function previewBounds(start: Flight, heading: number): FlightBounds {
  const rx = Math.cos(heading), rz = Math.sin(heading), fx = Math.sin(heading), fz = -Math.cos(heading);
  const side = start.vx * rx + start.vz * rz, forward = start.vx * fx + start.vz * fz;
  const { sMin, sMax, fMin, fMax } = aimRange(side, forward);
  const vxMin = Math.min(sMin * rx, sMax * rx) + Math.min(fMin * fx, fMax * fx);
  const vxMax = Math.max(sMin * rx, sMax * rx) + Math.max(fMin * fx, fMax * fx);
  const vzMin = Math.min(sMin * rz, sMax * rz) + Math.min(fMin * fz, fMax * fz);
  const vzMax = Math.max(sMin * rz, sMax * rz) + Math.max(fMin * fz, fMax * fz);
  const duration = PREVIEW_TICKS * FLIGHT_STEP, reach = 1.3000001;
  return { x0: start.x + Math.min(0, vxMin) * duration - reach,
    x1: start.x + Math.max(0, vxMax) * duration + reach,
    z0: start.z + Math.min(0, vzMin) * duration - reach,
    z1: start.z + Math.max(0, vzMax) * duration + reach };
}

export interface ThrowPlan { flight: Flight; hit: boolean; helped: boolean }
export function planMail(start: Flight, kind: number, heading: number, target: CatchTarget, ground: Ground,
  hit: FlightHit, accepts: (index: number) => boolean, targetIndex: number): ThrowPlan {
  const level = ground(target.x, target.z);
  if (level === null) return { flight: start, hit: false, helped: false };
  const rx = Math.cos(heading), rz = Math.sin(heading), fx = Math.sin(heading), fz = -Math.cos(heading);
  const side = start.vx * rx + start.vz * rz, forward = start.vx * fx + start.vz * fz;
  const { sMin, sMax, fMin, fMax } = aimRange(side, forward);
  const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
  const dx = target.x - start.x, dz = target.z - start.z, dy = (target.y ?? level + 1.2) - start.y;
  const nLen = !target.ground && target.nx !== undefined && target.nz !== undefined ? Math.hypot(target.nx, target.ny ?? 0, target.nz) : 0;
  const ix = nLen > 1e-6 ? -target.nx! / nLen : rx, iy = nLen > 1e-6 ? -(target.ny ?? 0) / nLen : 0, iz = nLen > 1e-6 ? -target.nz! / nLen : rz;
  const dn = dx * ix + dy * iy + dz * iz;
  const drag = Math.exp(-FLIGHT_STEP * (kind === 1 ? 1.8 : .12)), gravity = kind === 1 ? 5.8 : 9.81;
  const origReach = target.ground ? 5 : 1.2;
  let unitV = 1, scale = 0, origNear = false;
  const best: { correction: number; s: number; f: number; lift: number }[] = [];
  const aimDx = dx + (target.ground ? 0 : ix * 1e-6), aimDz = dz + (target.ground ? 0 : iz * 1e-6);
  // Solve the actual fixed-step arc with natural wrist aim: forward/back reach when stopped or rolling,
  // softer side toss when pulled close, and bounded lift for sloped verges.
  for (let k = 1; k <= PREVIEW_TICKS; k++) {
    const prevScale = scale;
    unitV *= drag; scale += unitV * FLIGHT_STEP;
    const time = k * FLIGHT_STEP, drop = gravity * FLIGHT_STEP ** 2 * k * (k + 1) / 2;
    if (!origNear) {
      const od = Math.hypot(start.vx * scale - dx, start.vy * time - drop - dy, start.vz * scale - dz);
      if (od <= origReach) origNear = true;
    }
    const s = clamp((aimDx * rx + aimDz * rz) / scale, sMin, sMax);
    const f = clamp((aimDx * fx + aimDz * fz) / scale, fMin, fMax);
    const lift = clamp((dy + drop) / time, start.vy - LIFT_DOWN_LIMIT, start.vy + LIFT_UP_LIMIT);
    if (!target.ground) {
      const vx = s * rx + f * fx, vz = s * rz + f * fz;
      const pCur = (vx * ix + vz * iz) * scale + (lift * time - drop) * iy;
      const prevTime = (k - 1) * FLIGHT_STEP, prevDrop = gravity * FLIGHT_STEP ** 2 * (k - 1) * k / 2;
      const pPrev = (vx * ix + vz * iz) * prevScale + (lift * prevTime - prevDrop) * iy;
      if (pCur < dn || pPrev >= dn) continue;
    }
    const horizontalError = Math.hypot((s * rx + f * fx) * scale - dx, (s * rz + f * fz) * scale - dz);
    const verticalError = Math.abs(lift * time - drop - dy);
    if (horizontalError > (target.ground ? .5 : .0800001) || verticalError > (target.ground ? .15 : .04)) continue;
    const correction = (s - side) ** 2 + (f - forward) ** 2 + (lift - start.vy) ** 2 + (horizontalError ** 2 + verticalError ** 2) * 400;
    if (best.length < 2 || correction < best[best.length - 1].correction) {
      best.push({ correction, s, f, lift });
      best.sort((a, b) => a.correction - b.correction);
      if (best.length > 2) best.length = 2;
    }
  }
  if (origNear) {
    const original = trace(start, kind, target, ground, hit, accepts, targetIndex);
    if (original.hit) return { flight: start, hit: true, helped: false };
  }
  for (const choice of best) {
    const bestSide = choice.s, bestForward = choice.f, bestLift = choice.lift;
    const flight = { ...start, vx: bestSide * rx + bestForward * fx, vz: bestSide * rz + bestForward * fz, vy: bestLift };
    const adjusted = trace(flight, kind, target, ground, hit, accepts, targetIndex);
    if (adjusted.hit) return { flight, hit: true, helped: true };
  }
  return { flight: start, hit: false, helped: false };
}
