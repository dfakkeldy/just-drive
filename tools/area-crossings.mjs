#!/usr/bin/env node
// Discover, list, generate and verify seamless road crossings between all baked areas.
// Usage:
//   node tools/area-crossings.mjs [--list] [--json] [--write] [--check]
// Reads data/baked/ (all six modern areas on the shared EPSG:2961 grid).
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = resolve(ROOT, 'web/src/area-crossings-data.ts');

export const EDGE_INSET = 120;
export const SIGN_BEFORE = 15;
export const OVERLAP_ADVANCE = 6;
export const SEAM_ARRIVE_INSET = 22;
export const MIN_ARRIVE_MARGIN = 10;

export const BAKED_AREAS = [
  { id: 'mabou', name: 'Mabou', dir: 'data/baked/terrain' },
  { id: 'judique', name: 'Judique', dir: 'data/baked/areas/judique' },
  { id: 'porthood', name: 'Port Hood', dir: 'data/baked/areas/porthood' },
  { id: 'glencoe', name: 'Glencoe', dir: 'data/baked/areas/glencoe' },
  { id: 'pointtupper', name: 'Point Tupper and Port Hawkesbury', dir: 'data/baked/areas/pointtupper' },
  { id: 'westbay', name: 'West Bay', dir: 'data/baked/areas/westbay' },
  { id: 'cansocauseway', name: 'Canso Causeway and Troy', dir: 'data/baked/areas/cansocauseway' },
];

const round2 = (v) => Math.round(v * 100) / 100;
const round1 = (v) => Math.round(v * 10) / 10;
const normDeg = (deg) => ((deg % 360) + 360) % 360;
const angleDiffDeg = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/** Exact match of web/src/railway-road.ts railwayRoad(). */
export function isRailwayRoad(road) {
  const tag = road.railway ?? road.tags?.railway;
  if (tag !== undefined) return tag === true || (typeof tag === 'string' && !['no', 'false', '0', ''].includes(tag));
  return road.name === 'Railroad';
}

function insideBox(e, n, box, margin = 0) {
  return e >= box[0] + margin && e <= box[2] - margin && n >= box[1] + margin && n <= box[3] - margin;
}

/** Exact EPSG:2961 equivalent of web/src/playable-bounds.ts insidePlayable(). */
export function insidePlayableEN(e, n, area, margin = 0) {
  const base = area.playable;
  if (insideBox(e, n, base, margin)) return true;
  const ext = area.ext;
  if (!ext) return false;
  if (insideBox(e, n, ext, margin)) return true;
  if (n - margin < base[1] || n + margin > ext[3]) return false;
  const join = [Math.max(base[0], ext[0]), base[3], Math.min(base[2] + 60, ext[2]), ext[1]];
  if (margin === 0) return [ext, join, base].some((box) => insideBox(e, n, box, 0));
  for (const box of [ext, join, base]) {
    if (n + margin <= box[1] || n - margin >= box[3]) continue;
    if (e - margin < box[0] || e + margin > box[2]) return false;
  }
  return true;
}

export function edgeClearanceEN(e, n, area) {
  const boxMargin = (box) => Math.min(e - box[0], box[2] - e, n - box[1], box[3] - n);
  let best = boxMargin(area.playable);
  if (area.ext) {
    best = Math.max(best, boxMargin(area.ext));
    const join = [Math.max(area.playable[0], area.ext[0]), area.playable[3], Math.min(area.playable[2] + 60, area.ext[2]), area.ext[1]];
    best = Math.max(best, boxMargin(join));
  }
  return best;
}

export function loadBakedAreas(root = ROOT) {
  const loaded = [];
  for (const spec of BAKED_AREAS) {
    const dir = resolve(root, spec.dir);
    const manifestPath = resolve(dir, 'manifest.json');
    if (!existsSync(manifestPath)) throw new Error(`Missing baked manifest: ${manifestPath}`);
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const roadsDoc = JSON.parse(readFileSync(resolve(dir, manifest.roads.file), 'utf8'));
    const buildings = manifest.buildings
      ? JSON.parse(readFileSync(resolve(dir, manifest.buildings.file), 'utf8')).buildings
      : [];
    const propsDoc = manifest.props && existsSync(resolve(dir, manifest.props.file))
      ? JSON.parse(readFileSync(resolve(dir, manifest.props.file), 'utf8'))
      : null;
    const obstacles = [];
    if (propsDoc) {
      for (const p of propsDoc.poles ?? []) {
        if (Array.isArray(p) ? p.length >= 2 : Number.isFinite(p?.x)) {
          obstacles.push({ e: Array.isArray(p) ? p[0] : p.x, n: Array.isArray(p) ? p[1] : p.y, radius: 0 });
        }
      }
      for (const m of propsDoc.mailboxes ?? []) {
        if (Number.isFinite(m?.x) && Number.isFinite(m?.y)) obstacles.push({ e: m.x, n: m.y, radius: 0 });
      }
      for (const cb of propsDoc.communityBoxes ?? []) {
        if (Number.isFinite(cb?.x) && Number.isFinite(cb?.y)) {
          const padLen = (cb.modules ?? 1) * 0.86 + 0.35;
          obstacles.push({ e: cb.x, n: cb.y, radius: Math.hypot(padLen / 2, 0.55) });
        }
      }
    }
    const playable = [
      manifest.mid[0] + EDGE_INSET,
      manifest.mid[1] + EDGE_INSET,
      manifest.mid[2] - EDGE_INSET,
      manifest.mid[3] - EDGE_INSET,
    ];
    const ext = manifest.playableExtension ?? null;
    const allPublicRoads = roadsDoc.roads.filter((r) => r.kind <= 3 && Array.isArray(r.pts) && r.pts.length >= 2);
    const drivableRoads = allPublicRoads.filter((r) => !isRailwayRoad(r));
    loaded.push({ ...spec, manifest, playable, ext, allPublicRoads, roads: drivableRoads, buildings, obstacles });
  }
  return loaded;
}

/** Exact EPSG:2961 equivalent of Edge's gate enumeration (web/src/edge.ts). */
export function findEdgeGates(area) {
  const gates = [];
  const [e0, n0, e1, n1] = area.playable;
  const inside = (pt) => area.ext
    ? insidePlayableEN(pt[0], pt[1], area, 0)
    : (pt[0] > e0 && pt[0] < e1 && pt[1] > n0 && pt[1] < n1);
  for (const road of area.allPublicRoads) {
    for (let segIdx = 0; segIdx < road.pts.length - 1; segIdx++) {
      const a = road.pts[segIdx], b = road.pts[segIdx + 1];
      const aIn = inside(a), bIn = inside(b);
      if (aIn === bIn) continue;
      const [p, q] = aIn ? [a, b] : [b, a];
      const de = q[0] - p[0], dn = q[1] - p[1];
      let lo = 0, hi = 1;
      for (let step = 0; step < 24; step++) {
        const mid = (lo + hi) / 2;
        if (inside([p[0] + de * mid, p[1] + dn * mid])) lo = mid;
        else hi = mid;
      }
      const gateE = p[0] + de * lo;
      const gateN = p[1] + dn * lo;
      const heading = normDeg(Math.atan2(de, dn) * 180 / Math.PI);
      gates.push({
        area,
        road,
        roadName: road.name ?? '',
        railway: isRailwayRoad(road),
        kind: road.kind,
        halfWidth: road.halfWidth,
        segIdx,
        fromA: aIn,
        gateE,
        gateN,
        heading,
        de,
        dn,
      });
    }
  }
  return gates;
}

/** Find a directed continuation on a drivable road matching geometry and heading. */
function findDirectedRoadMatch(area, e, n, headingDeg, { maxDist, maxAngleDeg, requireName = null }) {
  let best = null;
  for (const road of area.roads) {
    const sameName = Boolean(requireName && road.name && road.name.toLowerCase() === requireName.toLowerCase());
    if (requireName && !sameName) continue;
    for (let i = 0; i < road.pts.length - 1; i++) {
      const [ae, an] = road.pts[i], [be, bn] = road.pts[i + 1];
      const de = be - ae, dn = bn - an, l2 = de * de + dn * dn;
      if (!l2) continue;
      const t = Math.max(0, Math.min(1, ((e - ae) * de + (n - an) * dn) / l2));
      const pe = ae + t * de, pn = an + t * dn;
      const dist = Math.hypot(e - pe, n - pn);
      if (dist > maxDist) continue;
      const fwdH = normDeg(Math.atan2(de, dn) * 180 / Math.PI);
      const revH = normDeg(fwdH + 180);
      const fwdDiff = angleDiffDeg(fwdH, headingDeg);
      const revDiff = angleDiffDeg(revH, headingDeg);
      const alignedDir = fwdDiff <= revDiff ? 1 : -1;
      const dirHeading = alignedDir > 0 ? fwdH : revH;
      const angleDiff = Math.min(fwdDiff, revDiff);
      if (angleDiff > maxAngleDeg) continue;
      const score = dist + angleDiff * 0.02 - (sameName ? 0.25 : 0);
      if (!best || score < best.score) {
        best = { road, segIdx: i, t, e: pe, n: pn, dist, heading: dirHeading, alignedDir, angleDiff, score };
      }
    }
  }
  return best;
}

function nextConnectedSegment(area, curRoad, endPt, visited, travelHeadingDeg = null) {
  let best = null;
  for (const candidate of area.roads) {
    if (visited.has(candidate)) continue;
    const sameName = !curRoad.name || !candidate.name || candidate.name.toLowerCase() === curRoad.name.toLowerCase();
    const d0 = Math.hypot(candidate.pts[0][0] - endPt[0], candidate.pts[0][1] - endPt[1]);
    const d1 = Math.hypot(candidate.pts[candidate.pts.length - 1][0] - endPt[0], candidate.pts[candidate.pts.length - 1][1] - endPt[1]);
    const bestD = Math.min(d0, d1);
    if (bestD >= 1.5) continue;
    const dir = d0 <= d1 ? 1 : -1;
    const idx = dir > 0 ? 1 : candidate.pts.length - 2;
    const a = candidate.pts[dir > 0 ? 0 : candidate.pts.length - 1];
    const b = candidate.pts[idx];
    const candH = normDeg(Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI);
    const turn = travelHeadingDeg !== null ? angleDiffDeg(candH, travelHeadingDeg) : 0;
    if (travelHeadingDeg !== null && turn > (sameName ? 100 : 45)) continue;
    if (!sameName && travelHeadingDeg === null) continue;
    const score = (sameName ? 0 : 100) + bestD + turn * 0.1;
    if (!best || score < best.score) {
      best = { road: candidate, dir, idx, dist: bestD, score };
    }
  }
  return best;
}

/** Walk `distance` metres backward along the road polyline inside `area` from the gate to place the guide sign. */
function walkBackwardForSign(gate, distance = SIGN_BEFORE) {
  const { area, road, segIdx, fromA, gateE, gateN, heading } = gate;
  const visited = new Set();
  let curRoad = road;
  let curDir = fromA ? -1 : 1;
  let idx = fromA ? segIdx : segIdx + 1;
  let prev = [gateE, gateN];
  let walked = 0;
  let lastValid = { e: gateE, n: gateN, heading };

  for (let hops = 0; hops < 12; hops++) {
    visited.add(curRoad);
    while (idx >= 0 && idx < curRoad.pts.length) {
      const pt = curRoad.pts[idx];
      const segLen = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
      if (segLen > 1e-4) {
        const approachH = normDeg(Math.atan2(prev[0] - pt[0], prev[1] - pt[1]) * 180 / Math.PI);
        if (walked + segLen >= distance) {
          const remain = distance - walked;
          const frac = remain / segLen;
          const e = prev[0] + (pt[0] - prev[0]) * frac;
          const n = prev[1] + (pt[1] - prev[1]) * frac;
          if (insidePlayableEN(e, n, area, 0.5)) {
            return { e, n, heading: approachH };
          }
        }
        walked += segLen;
        if (insidePlayableEN(pt[0], pt[1], area, 0.5)) {
          lastValid = { e: pt[0], n: pt[1], heading: approachH };
        }
        prev = pt;
      }
      idx += curDir;
    }
    const next = nextConnectedSegment(area, curRoad, prev, visited, normDeg(lastValid.heading + 180));
    if (!next) break;
    curRoad = next.road;
    curDir = next.dir;
    idx = next.idx;
  }
  return lastValid;
}

/** Trace outward from a gate along the source road graph until the mid border or re-entry into playable bounds. */
function traceOutward(gate) {
  const { area, road, segIdx, fromA, gateE, gateN } = gate;
  const visited = new Set();
  const path = [[gateE, gateN]];
  let curRoad = road;
  let curDir = fromA ? 1 : -1;
  let idx = fromA ? segIdx + 1 : segIdx;
  let reentered = false;
  for (let hops = 0; hops < 20; hops++) {
    visited.add(curRoad);
    while (idx >= 0 && idx < curRoad.pts.length) {
      const pt = curRoad.pts[idx];
      path.push(pt);
      if (path.length > 2 && insidePlayableEN(pt[0], pt[1], area, 0.5)) {
        reentered = true;
        return { path, reentered, end: pt };
      }
      idx += curDir;
    }
    const end = path[path.length - 1];
    const prev = path[Math.max(0, path.length - 2)];
    const travelH = normDeg(Math.atan2(end[0] - prev[0], end[1] - prev[1]) * 180 / Math.PI);
    const next = nextConnectedSegment(area, curRoad, end, visited, travelH);
    if (!next) break;
    curRoad = next.road;
    curDir = next.dir;
    idx = next.idx;
  }
  return { path, reentered, end: path[path.length - 1] };
}

/**
 * Walk strictly forward along the directed road continuation in `target` to compute the arrival pose.
 * Requires shared geometry (within 2.5 m for overlap, 1.5 m for seam) and aligned forward direction
 * — never jumps to a nearby disconnected parallel road or reverses direction.
 */
export function traceDirectedArrival(target, startE, startN, sourceRoadName, headingDeg, mode, sourceHalfWidth = 3) {
  // Same-named continuation may shift slightly across independent road-bed bakes (within road width, <= 4.5 m);
  // unnamed or name-changing continuations require exact shared geometry (<= 0.8 m).
  const sameNameMaxDist = mode === 'overlap' ? Math.min(4.5, Math.max(3.0, sourceHalfWidth + 0.9)) : 1.5;
  const maxAngleDeg = mode === 'overlap' ? 25 : 35;
  let hit = sourceRoadName
    ? findDirectedRoadMatch(target, startE, startN, headingDeg, { maxDist: sameNameMaxDist, maxAngleDeg, requireName: sourceRoadName })
    : null;
  if (!hit) {
    hit = findDirectedRoadMatch(target, startE, startN, headingDeg, { maxDist: 0.8, maxAngleDeg });
  }
  if (!hit) return null;

  const targetWalk = mode === 'overlap' ? OVERLAP_ADVANCE : SEAM_ARRIVE_INSET;
  const visited = new Set();
  let curRoad = hit.road;
  let curDir = hit.alignedDir;
  let idx = curDir > 0 ? hit.segIdx + 1 : hit.segIdx;
  let prev = [hit.e, hit.n];
  let insideDist = insidePlayableEN(prev[0], prev[1], target, 0) ? 0 : -1;
  let entryRoad = null;
  let entrySegIdx = -1;
  let entryGateE = null;
  let entryGateN = null;
  let entryHeading = null;
  let walked = 0;
  let prevHeading = hit.heading;

  for (let hops = 0; hops < 20; hops++) {
    visited.add(curRoad);
    while (idx >= 0 && idx < curRoad.pts.length) {
      const pt = curRoad.pts[idx];
      const segIdx = curDir > 0 ? idx - 1 : idx;
      const segLen = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
      if (segLen > 1e-4) {
        const segH = normDeg(Math.atan2(pt[0] - prev[0], pt[1] - prev[1]) * 180 / Math.PI);
        if (angleDiffDeg(segH, prevHeading) > 120) return null;
        prevHeading = segH;
      }
      const steps = Math.max(1, Math.ceil(segLen));
      for (let s = 1; s <= steps; s++) {
        const frac = s / steps;
        const ce = prev[0] + (pt[0] - prev[0]) * frac;
        const cn = prev[1] + (pt[1] - prev[1]) * frac;
        const stepLen = segLen / steps;
        walked += stepLen;
        if (insidePlayableEN(ce, cn, target, 0)) {
          if (insideDist < 0) {
            insideDist = 0;
            // Bisect the exact boundary crossing on prev -> pt so the traced entry matches findEdgeGates.
            const prevStepFrac = (s - 1) / steps;
            const outE = prev[0] + (pt[0] - prev[0]) * prevStepFrac;
            const outN = prev[1] + (pt[1] - prev[1]) * prevStepFrac;
            let lo = 0, hi = 1;
            for (let b = 0; b < 24; b++) {
              const mid = (lo + hi) / 2;
              if (insidePlayableEN(outE + (ce - outE) * mid, outN + (cn - outN) * mid, target, 0)) hi = mid;
              else lo = mid;
            }
            entryRoad = curRoad;
            entrySegIdx = segIdx;
            entryGateE = outE + (ce - outE) * hi;
            entryGateN = outN + (cn - outN) * hi;
            entryHeading = prevHeading;
          }
          insideDist += stepLen;
          if (insideDist >= targetWalk && insidePlayableEN(ce, cn, target, MIN_ARRIVE_MARGIN) && !curRoad.bridge) {
            const h = normDeg(Math.atan2(pt[0] - prev[0], pt[1] - prev[1]) * 180 / Math.PI);
            if (mode === 'overlap' && angleDiffDeg(h, headingDeg) > 45) return null;
            return {
              arriveE: ce,
              arriveN: cn,
              arriveHeading: h,
              targetRoad: curRoad.name ?? '',
              targetHalfWidth: curRoad.halfWidth,
              entryRoad,
              entrySegIdx,
              entryGateE,
              entryGateN,
              entryHeading,
              kind: mode,
              clearance: edgeClearanceEN(ce, cn, target),
            };
          }
        }
      }
      prev = pt;
      idx += curDir;
      if (walked > 900) break;
    }
    if (walked > 900) break;
    const next = nextConnectedSegment(target, curRoad, prev, visited, prevHeading);
    if (!next) break;
    curRoad = next.road;
    curDir = next.dir;
    idx = next.idx;
  }
  return null;
}

export function discoverCrossings(areas) {
  const crossings = [];
  const stopped = [];

  for (const area of areas) {
    const gates = findEdgeGates(area);
    for (const gate of gates) {
      if (gate.railway) {
        stopped.push({
          from: area.id,
          road: gate.roadName,
          gateE: round2(gate.gateE),
          gateN: round2(gate.gateN),
          heading: round1(gate.heading),
          reason: 'railway',
        });
        continue;
      }

      const outward = traceOutward(gate);
      const candidates = [];

      if (!outward.reentered) {
        for (const other of areas) {
          if (other.id === area.id) continue;
          if (insidePlayableEN(gate.gateE, gate.gateN, other, 0)) {
            const arr = traceDirectedArrival(other, gate.gateE, gate.gateN, gate.roadName, gate.heading, 'overlap', gate.halfWidth);
            if (arr) candidates.push({ to: other.id, priority: 0, ...arr });
          } else {
            const last = outward.path[outward.path.length - 1];
            const prev = outward.path[Math.max(0, outward.path.length - 2)];
            const endH = normDeg(Math.atan2(last[0] - prev[0], last[1] - prev[1]) * 180 / Math.PI);
            const arr = traceDirectedArrival(other, last[0], last[1], gate.roadName, endH, 'seam', gate.halfWidth);
            if (arr) candidates.push({ to: other.id, priority: 1, ...arr });
          }
        }
      }

      if (!candidates.length) {
        stopped.push({
          from: area.id,
          road: gate.roadName,
          gateE: round2(gate.gateE),
          gateN: round2(gate.gateN),
          heading: round1(gate.heading),
          reason: outward.reentered ? 'reenters-self' : 'unbaked',
        });
        continue;
      }

      // Prefer direct overlap (0 m seam jump) over an abutting seam, then deeper playable clearance.
      candidates.sort((a, b) => a.priority - b.priority || b.clearance - a.clearance || a.to.localeCompare(b.to));
      const best = candidates[0];
      const sign = walkBackwardForSign(gate, SIGN_BEFORE);
      crossings.push({
        from: area.id,
        to: best.to,
        road: gate.roadName || best.targetRoad,
        kind: best.kind,
        halfWidth: round2(gate.halfWidth),
        gateE: round2(gate.gateE),
        gateN: round2(gate.gateN),
        gateHeading: round1(gate.heading),
        signE: round2(sign.e),
        signN: round2(sign.n),
        signHeading: round1(sign.heading),
        arriveE: round2(best.arriveE),
        arriveN: round2(best.arriveN),
        arriveHeading: round1(best.arriveHeading),
      });
    }
  }

  crossings.sort((a, b) =>
    a.from.localeCompare(b.from)
    || a.to.localeCompare(b.to)
    || a.road.localeCompare(b.road)
    || a.gateE - b.gateE
    || a.gateN - b.gateN
    || a.gateHeading - b.gateHeading);

  return { crossings, stopped };
}

function pointInPolygon(e, n, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    const intersect = ((yi > n) !== (yj > n)) && (e < (xj - xi) * (n - yi) / (yj - yi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function distanceToPolygon(e, n, poly) {
  if (pointInPolygon(e, n, poly)) return 0;
  let minD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ae, an] = poly[i], [be, bn] = poly[(i + 1) % poly.length];
    const de = be - ae, dn = bn - an, l2 = de * de + dn * dn;
    const t = l2 ? Math.max(0, Math.min(1, ((e - ae) * de + (n - an) * dn) / l2)) : 0;
    minD = Math.min(minD, Math.hypot(e - (ae + t * de), n - (an + t * dn)));
  }
  return minD;
}

export function verifyCrossings(areas, crossings) {
  const byId = new Map(areas.map((a) => [a.id, a]));
  const gatesByArea = new Map(areas.map((a) => [a.id, findEdgeGates(a)]));
  const errors = [];

  for (const c of crossings) {
    const tag = `${c.from}->${c.to} ${c.road} (${c.gateE},${c.gateN})`;
    const src = byId.get(c.from);
    const dst = byId.get(c.to);
    if (!src || !dst) { errors.push(`${tag}: unknown area`); continue; }

    // 1. Source gate must match an actual non-railway Edge gate in `from`.
    const srcGates = gatesByArea.get(c.from);
    const srcMatch = srcGates.find((g) => Math.hypot(g.gateE - c.gateE, g.gateN - c.gateN) <= 1.5 && angleDiffDeg(g.heading, c.gateHeading) <= 5);
    if (!srcMatch) {
      errors.push(`${tag}: source gate does not match any Edge gate in ${c.from}`);
      continue;
    }
    if (srcMatch.railway) {
      errors.push(`${tag}: railway track must not be registered as a driving crossing`);
      continue;
    }

    // 2. Sign must lie inside `from` playable bounds and on the drivable road aligned with approach.
    if (!insidePlayableEN(c.signE, c.signN, src, 0.25)) {
      errors.push(`${tag}: sign (${c.signE},${c.signN}) is outside ${c.from} playable bounds`);
    }
    const signRoad = findDirectedRoadMatch(src, c.signE, c.signN, c.signHeading, { maxDist: 1.5, maxAngleDeg: 25 });
    if (!signRoad) {
      errors.push(`${tag}: sign (${c.signE},${c.signN}) is off-road or misaligned in ${c.from}`);
    }

    // 3. Arrival must be strictly inside `to` playable bounds with safety margin.
    if (!insidePlayableEN(c.arriveE, c.arriveN, dst, MIN_ARRIVE_MARGIN)) {
      errors.push(`${tag}: arrival (${c.arriveE},${c.arriveN}) is outside ${c.to} playable bounds (clearance ${edgeClearanceEN(c.arriveE, c.arriveN, dst).toFixed(1)} m)`);
    }

    // 4. Arrival must follow the actual directed road continuation from `srcMatch` into `dst`
    //    (rejects re-entering roads, swapped roads, disconnected parallel roads, and 180-degree reversed arrivals).
    const outward = traceOutward(srcMatch);
    let expectedArr = null;
    if (outward.reentered) {
      errors.push(`${tag}: source gate re-enters ${c.from} and must stay barricaded`);
    } else if (c.kind === 'overlap' && insidePlayableEN(srcMatch.gateE, srcMatch.gateN, dst, 0)) {
      expectedArr = traceDirectedArrival(dst, srcMatch.gateE, srcMatch.gateN, srcMatch.roadName, srcMatch.heading, 'overlap', srcMatch.halfWidth);
    } else if (c.kind === 'seam') {
      const last = outward.path[outward.path.length - 1];
      const prev = outward.path[Math.max(0, outward.path.length - 2)];
      const endH = normDeg(Math.atan2(last[0] - prev[0], last[1] - prev[1]) * 180 / Math.PI);
      expectedArr = traceDirectedArrival(dst, last[0], last[1], srcMatch.roadName, endH, 'seam', srcMatch.halfWidth);
    }
    if (!expectedArr) {
      errors.push(`${tag}: no directed road continuation found into ${c.to}`);
    } else {
      const posErr = Math.hypot(c.arriveE - expectedArr.arriveE, c.arriveN - expectedArr.arriveN);
      const dirErr = angleDiffDeg(c.arriveHeading, expectedArr.arriveHeading);
      if (posErr > 1.5) {
        errors.push(`${tag}: arrival (${c.arriveE},${c.arriveN}) deviates ${posErr.toFixed(2)} m from directed continuation (${expectedArr.arriveE.toFixed(1)},${expectedArr.arriveN.toFixed(1)})`);
      }
      if (dirErr > 15) {
        errors.push(`${tag}: arrival heading ${c.arriveHeading}° deviates ${dirErr.toFixed(1)}° from directed continuation ${expectedArr.arriveHeading.toFixed(1)}°`);
      }
      if (expectedArr.targetHalfWidth < 1.5) {
        errors.push(`${tag}: destination road halfWidth ${expectedArr.targetHalfWidth} m too narrow for vehicle envelope`);
      }
    }

    // 5. Arrival must lie on a non-bridge drivable road, not be blocked by any closed barricade gate in `to`,
    //    and seam arrivals must match the exact open destination gate of the traced continuation.
    const arriveRoad = findDirectedRoadMatch(dst, c.arriveE, c.arriveN, c.arriveHeading, { maxDist: 1.5, maxAngleDeg: 15 });
    if (!arriveRoad || arriveRoad.road.bridge) {
      errors.push(`${tag}: arrival (${c.arriveE},${c.arriveN}) is not on a drivable non-bridge road in ${c.to}`);
    }
    const dstGates = gatesByArea.get(c.to);
    const dstOpenCrossings = crossings.filter((x) => x.from === c.to);
    for (const g of dstGates) {
      const dist = Math.hypot(g.gateE - c.arriveE, g.gateN - c.arriveN);
      if (dist <= 40) {
        const isOpen = dstOpenCrossings.some((x) => Math.hypot(x.gateE - g.gateE, x.gateN - g.gateN) <= 1.5 && angleDiffDeg(x.gateHeading, g.heading) <= 10);
        if (!isOpen) {
          errors.push(`${tag}: arrival is within ${dist.toFixed(1)} m of a closed barricade gate in ${c.to} (${g.roadName} at ${g.gateE.toFixed(1)},${g.gateN.toFixed(1)})`);
        }
      }
    }
    if (c.kind === 'seam') {
      const matchedEntryGate = expectedArr && expectedArr.entryRoad && expectedArr.entryGateE !== null
        ? dstGates.find((g) => !g.railway
          && g.road === expectedArr.entryRoad
          && g.segIdx === expectedArr.entrySegIdx
          && Math.hypot(g.gateE - expectedArr.entryGateE, g.gateN - expectedArr.entryGateN) <= 1.0
          && angleDiffDeg(g.heading, normDeg(expectedArr.entryHeading + 180)) <= 20)
        : null;
      const entryGateOpen = matchedEntryGate
        ? dstOpenCrossings.some((x) => Math.hypot(x.gateE - matchedEntryGate.gateE, x.gateN - matchedEntryGate.gateN) <= 0.5 && angleDiffDeg(x.gateHeading, matchedEntryGate.heading) <= 5)
        : false;
      if (!matchedEntryGate || !entryGateOpen) {
        errors.push(`${tag}: seam arrival does not match an open destination gate on the traced road in ${c.to}`);
      }
    }

    // 6. Vehicle envelope clearance: clear of surveyed building footprints (>= 3.2 m) and roadside props/community boxes (>= 2.2 m).
    for (const b of dst.buildings) {
      if (!Array.isArray(b.footprint) || b.footprint.length < 3) continue;
      if (Math.abs(b.x - c.arriveE) > 60 || Math.abs(b.y - c.arriveN) > 60) continue;
      const d = distanceToPolygon(c.arriveE, c.arriveN, b.footprint);
      if (d < 3.2) {
        errors.push(`${tag}: arrival is within ${d.toFixed(2)} m of building ${b.id} in ${c.to}`);
      }
    }
    for (const ob of dst.obstacles) {
      const d = Math.hypot(ob.e - c.arriveE, ob.n - c.arriveN) - ob.radius;
      if (d < 2.2) {
        errors.push(`${tag}: arrival is within ${d.toFixed(2)} m of roadside prop in ${c.to}`);
      }
    }
  }

  return errors;
}

export function renderDataModule(crossings, shoreAfter = null) {
  const fmt = (c) =>
    `  { from: '${c.from}', to: '${c.to}', road: ${JSON.stringify(c.road)}, kind: '${c.kind}', halfWidth: ${c.halfWidth}, `
    + `gateE: ${c.gateE}, gateN: ${c.gateN}, gateHeading: ${c.gateHeading}, `
    + `signE: ${c.signE}, signN: ${c.signN}, signHeading: ${c.signHeading}, `
    + `arriveE: ${c.arriveE}, arriveN: ${c.arriveN}, arriveHeading: ${c.arriveHeading} },`;
  const lines = [
    '// Generated by tools/area-crossings.mjs --write from data/baked/ (EPSG:2961).',
    '// Do not edit by hand; rerun `node tools/area-crossings.mjs --write` after baking area boundaries.',
    'export interface AreaCrossing {',
    '  readonly from: string;',
    '  readonly to: string;',
    '  readonly road: string;',
    '  readonly kind: \'overlap\' | \'seam\';',
    '  readonly halfWidth: number;',
    '  readonly gateE: number;',
    '  readonly gateN: number;',
    '  readonly gateHeading: number;',
    '  readonly signE: number;',
    '  readonly signN: number;',
    '  readonly signHeading: number;',
    '  readonly arriveE: number;',
    '  readonly arriveN: number;',
    '  readonly arriveHeading: number;',
    '}',
    '',
    'export const AREA_CROSSINGS: readonly AreaCrossing[] = Object.freeze([',
    ...crossings.map(fmt),
    ']);',
  ];
  if (shoreAfter && shoreAfter.length) {
    lines.push(
      '',
      '/** Southern mid bound of Port Hood once the Shore Road land extension delta (#1669) is installed. */',
      'export const PORTHOOD_SHORE_AFTER_MID_Y = 5082852;',
      '',
      '/** Replacement Judique <-> Port Hood crossings once Port Hood extends south to N=5082852 (overlap, zero dead zone). */',
      'export const AREA_CROSSINGS_SHORE_AFTER: readonly AreaCrossing[] = Object.freeze([',
      ...shoreAfter.map(fmt),
      ']);',
    );
  }
  lines.push('');
  return lines.join('\n');
}

function formatTable(crossings) {
  const lines = [
    `Area crossings (${crossings.length} total):`,
    '| From | To | Road | Kind | Gate (E, N) | Gate Hdg | Arrival (E, N) | Arr Hdg |',
    '|---|---|---|---|---|---:|---|---:|',
  ];
  for (const c of crossings) {
    lines.push(
      `| ${c.from} | ${c.to} | ${c.road} | ${c.kind} | ${c.gateE.toFixed(1)}, ${c.gateN.toFixed(1)} | ${c.gateHeading.toFixed(1)}° | ${c.arriveE.toFixed(1)}, ${c.arriveN.toFixed(1)} | ${c.arriveHeading.toFixed(1)}° |`,
    );
  }
  return lines.join('\n');
}

const isShorePair = (c) =>
  (c.from === 'judique' && c.to === 'porthood') || (c.from === 'porthood' && c.to === 'judique');
const sortCrossings = (list) => [...list].sort((a, b) =>
  a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.road.localeCompare(b.road) || a.gateE - b.gateE || a.gateN - b.gateN);

/** Split or preserve before/after Shore Road tables so --write keeps both exports valid on either land state. */
export function planWriteTables(crossings, shoreAfterInstalled, existingBefore = [], existingShoreAfter = []) {
  if (!shoreAfterInstalled) {
    return {
      beforeCrossings: sortCrossings(crossings),
      shoreAfter: existingShoreAfter.length ? sortCrossings(existingShoreAfter) : null,
    };
  }
  const existingSeams = existingBefore.filter(isShorePair);
  const beforeCrossings = existingSeams.length
    ? sortCrossings([...crossings.filter((c) => !isShorePair(c)), ...existingSeams])
    : sortCrossings(crossings);
  return {
    beforeCrossings,
    shoreAfter: sortCrossings(crossings.filter(isShorePair)),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = new Set(process.argv.slice(2));
  const areas = loadBakedAreas(ROOT);
  const { crossings, stopped } = discoverCrossings(areas);
  const phArea = areas.find((a) => a.id === 'porthood');

  if (args.has('--write')) {
    const errors = verifyCrossings(areas, crossings);
    assert.equal(errors.length, 0, `Crossing verification failed:\n${errors.join('\n')}`);
    const existing = existsSync(OUT_FILE)
      ? await import(new URL('../web/src/area-crossings-data.ts', import.meta.url))
      : null;
    const midY = existing?.PORTHOOD_SHORE_AFTER_MID_Y ?? 5082852;
    const shoreAfterInstalled = Boolean(phArea && phArea.manifest.mid[1] <= midY);
    const { beforeCrossings, shoreAfter } = planWriteTables(
      crossings,
      shoreAfterInstalled,
      existing?.AREA_CROSSINGS ?? [],
      existing?.AREA_CROSSINGS_SHORE_AFTER ?? [],
    );
    const content = renderDataModule(beforeCrossings, shoreAfter);
    writeFileSync(OUT_FILE, content, 'utf8');
    console.log(`Wrote ${beforeCrossings.length} base crossings${shoreAfter ? ` + ${shoreAfter.length} shore-after crossings` : ''} (${stopped.length} unbaked/railway/re-entering gates kept as barricades) to web/src/area-crossings-data.ts`);
  } else if (args.has('--check')) {
    const errors = verifyCrossings(areas, crossings);
    assert.equal(errors.length, 0, `Crossing verification failed:\n${errors.join('\n')}`);
    assert.ok(existsSync(OUT_FILE), 'web/src/area-crossings-data.ts is missing; run node tools/area-crossings.mjs --write');
    const dataMod = await import(new URL('../web/src/area-crossings-data.ts', import.meta.url));
    const shoreAfterInstalled = Boolean(phArea && phArea.manifest.mid[1] <= dataMod.PORTHOOD_SHORE_AFTER_MID_Y);
    const expectedList = shoreAfterInstalled
      ? sortCrossings([...dataMod.AREA_CROSSINGS.filter((c) => !isShorePair(c)), ...dataMod.AREA_CROSSINGS_SHORE_AFTER])
      : [...dataMod.AREA_CROSSINGS];
    assert.deepEqual(crossings, expectedList, `web/src/area-crossings-data.ts does not match ${shoreAfterInstalled ? 'after' : 'before'} Shore Road land`);
    const actual = readFileSync(OUT_FILE, 'utf8');
    // Verify --write round-trip preserves both tables identically on both before and after land.
    for (const [isAfter, input] of [
      [false, dataMod.AREA_CROSSINGS],
      [true, sortCrossings([...dataMod.AREA_CROSSINGS.filter((c) => !isShorePair(c)), ...dataMod.AREA_CROSSINGS_SHORE_AFTER])],
    ]) {
      const planned = planWriteTables(input, isAfter, dataMod.AREA_CROSSINGS, dataMod.AREA_CROSSINGS_SHORE_AFTER);
      assert.equal(renderDataModule(planned.beforeCrossings, planned.shoreAfter), actual,
        `--write round-trip drifted for shoreAfterInstalled=${isAfter}`);
    }
    console.log(`PASS area-crossings land check (${shoreAfterInstalled ? 'shore-after' : 'shore-before'}): ${crossings.length} crossings verified across ${areas.length} baked areas (${stopped.length} barricaded gates kept), data file and --write round-trip verified`);
  } else if (args.has('--json')) {
    console.log(JSON.stringify({ crossings, stopped }, null, 2));
  } else {
    console.log(formatTable(crossings));
    console.log(`\nUnbaked / railway / re-entering gates keeping barricades: ${stopped.length}`);
  }
}
