// Check lane paint rules 1-8 (web/src/road-paint-rules.ts) and RoadPaint rules 9-12 (web/src/road-paint.ts).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { paintShapes } from '../web/src/road-paint-rules.ts';
import { RoadPaint } from '../web/src/road-paint.ts';

const root = process.env.MMM_ROOT ?? process.cwd();
const readJson = p => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const failures = [], check = (ok, msg) => { if (!ok) { failures.push(msg); console.error('FAIL', msg); } };
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const midPt = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const centroid = pts => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
const triCount = shapes => shapes.reduce((n, s) => n + Math.max(0, s.points.length - 2), 0);
const edgeMatch = (a, b, tol = 1e-9) =>
  (dist(a[0], b[0]) <= tol && dist(a[1], b[1]) <= tol) || (dist(a[0], b[1]) <= tol && dist(a[1], b[0]) <= tol);

function polyStations(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + dist(pts[i - 1], pts[i])); return c; }
function polyArea(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function isConvexCCW(pts) {
  if (!Array.isArray(pts) || pts.length < 3 || polyArea(pts) <= 1e-8) return false;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-9) return false;
  }
  return true;
}

function samplePoly(pts, cum, s) {
  const cl = Math.max(0, Math.min(cum[cum.length - 1], s));
  let i = 0; while (i < pts.length - 2 && cum[i + 1] < cl) i++;
  const [ae, an] = pts[i], [be, bn] = pts[i + 1], len = dist(pts[i], pts[i + 1]) || 1;
  const t = (cl - cum[i]) / len, tx = (be - ae) / len, ty = (bn - an) / len;
  return { e: ae + t * (be - ae), n: an + t * (bn - an), tx, ty, nx: -ty, ny: tx };
}

function projectToPoly(p, pts, cum) {
  let best = { dist: Infinity, station: 0, offset: 0 };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ae, an] = pts[i], [be, bn] = pts[i + 1], dx = be - ae, dy = bn - an, len = Math.hypot(dx, dy);
    if (len < 1e-12) continue;
    const t = Math.max(0, Math.min(1, ((p[0] - ae) * dx + (p[1] - an) * dy) / (len * len)));
    const cx = ae + t * dx, cy = an + t * dy, d = Math.hypot(p[0] - cx, p[1] - cy);
    if (d >= best.dist) continue;
    let nx = -dy / len, ny = dx / len;
    if (t === 0 && i > 0) { const u = ae - pts[i - 1][0], v = an - pts[i - 1][1], l = Math.hypot(u, v) || 1; nx += -v / l; ny += u / l; }
    else if (t === 1 && i < pts.length - 2) { const u = pts[i + 2][0] - be, v = pts[i + 2][1] - bn, l = Math.hypot(u, v) || 1; nx += -v / l; ny += u / l; }
    best = { dist: d, station: cum[i] + t * len, offset: ((p[0] - cx) * nx + (p[1] - cy) * ny >= 0 ? d : -d) };
  }
  return best;
}

function evalOffset(linePts, s) {
  if (s < linePts[0][0] - 1e-6 || s > linePts[linePts.length - 1][0] + 1e-6) return null;
  for (let i = 0; i < linePts.length - 1; i++) {
    const [s0, o0] = linePts[i], [s1, o1] = linePts[i + 1];
    if (s <= s1 + 1e-6 || i === linePts.length - 2) return o0 + (s1 === s0 ? 0 : Math.max(0, Math.min(1, (s - s0) / (s1 - s0)))) * (o1 - o0);
  }
  return null;
}

function polyOverlap(a, b, eps = 1e-5) {
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
    if (len < 1e-12) continue;
    const nx = -dy / len, ny = dx / len;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of a) { const d = v[0] * nx + v[1] * ny; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const v of b) { const d = v[0] * nx + v[1] * ny; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 <= b0 + eps || b1 <= a0 + eps) return false;
  }
  return true;
}

function quadMetrics(pts, roadPts, cum, slope = 0) {
  const sm = samplePoly(roadPts, cum, projectToPoly(centroid(pts), roadPts, cum).station);
  const ux = sm.tx + slope * sm.nx, uy = sm.ty + slope * sm.ny, ul = Math.hypot(ux, uy) || 1;
  const align = (a, b) => Math.abs(((b[0] - a[0]) * ux + (b[1] - a[1]) * uy) / ((dist(a, b) || 1) * ul));
  const a01 = align(pts[0], pts[1]) + align(pts[2], pts[3]), a12 = align(pts[1], pts[2]) + align(pts[3], pts[0]);
  const ends = a01 >= a12 ? [[pts[1], pts[2]], [pts[3], pts[0]]] : [[pts[0], pts[1]], [pts[2], pts[3]]];
  const sides = a01 >= a12 ? [[pts[0], pts[1]], [pts[2], pts[3]]] : [[pts[1], pts[2]], [pts[3], pts[0]]];
  const m0 = midPt(ends[0][0], ends[0][1]), m1 = midPt(ends[1][0], ends[1][1]), midLen = dist(m0, m1);
  return { ends, m0, m1, mid: midPt(m0, m1), maxLen: Math.max(dist(...sides[0]), dist(...sides[1])), width: midLen > 1e-9 ? polyArea(pts) / midLen : 0 };
}

function checkStripeRun(label, shapes, roadPts, cum, linePts, maxLen, shift = 0, wantChains = 1, circle = null) {
  check(shapes.length > 0, `${label} [rule-4-nonempty]: expected shapes, got ${shapes.length}`);
  if (!shapes.length) return [];
  let badConvex = 0, badQuads = 0, maxWErr = 0, worstW = 0, maxL = 0, maxOffErr = 0;
  const pieces = [];
  for (const s of shapes) {
    if (!isConvexCCW(s.points)) badConvex++;
    if (s.points.length !== 4) { badQuads++; continue; }
    const pr = projectToPoly(centroid(s.points), roadPts, cum);
    let slope = 0;
    for (let k = 0; k < linePts.length - 1; k++) if (pr.station <= linePts[k + 1][0] + 1e-6 || k === linePts.length - 2) {
      const ds = linePts[k + 1][0] - linePts[k][0]; slope = ds > 0 ? (linePts[k + 1][1] - linePts[k][1]) / ds : 0; break;
    }
    const m = quadMetrics(s.points, roadPts, cum, slope), wErr = Math.abs(m.width - 0.14);
    if (wErr > maxWErr) { maxWErr = wErr; worstW = m.width; }
    maxL = Math.max(maxL, m.maxLen);
    for (const pt of [m.m0, m.mid, m.m1]) {
      const p = projectToPoly(pt, roadPts, cum), trueOff = circle ? circle.radius - dist(pt, circle.center) : p.offset;
      const exp = evalOffset(linePts, p.station);
      if (exp !== null) maxOffErr = Math.max(maxOffErr, Math.abs(trueOff - (exp + shift)));
    }
    pieces.push({ s, m });
  }
  const adj = pieces.map(() => []);
  let extra = 0, overlaps = 0;
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    let sh = 0;
    for (const ea of pieces[i].m.ends) for (const eb of pieces[j].m.ends) if (edgeMatch(ea, eb)) sh++;
    if (sh > 0) { adj[i].push(j); adj[j].push(i); if (sh > 1) extra++; if (polyOverlap(pieces[i].s.points, pieces[j].s.points)) overlaps++; }
  }
  const seen = new Uint8Array(pieces.length), chains = [];
  for (let i = 0; i < pieces.length; i++) if (!seen[i]) {
    const comp = [], q = [i]; seen[i] = 1;
    while (q.length) { const u = q.pop(); comp.push(u); for (const v of adj[u]) if (!seen[v]) { seen[v] = 1; q.push(v); } }
    chains.push(comp);
  }
  const maxDeg = adj.reduce((m, a) => Math.max(m, a.length), 0);
  check(badConvex === 0, `${label} [partA-convex-ccw]: ${badConvex} non-convex or CW shapes`);
  check(badQuads === 0, `${label} [rule-4-quad]: ${badQuads} stripe pieces did not have 4 vertices`);
  check(maxWErr <= 0.005, `${label} [rule-4-width]: width ${worstW.toFixed(4)} m (expected 0.14 m, err ${maxWErr.toFixed(4)} m)`);
  check(maxOffErr <= 0.03, `${label} [rule-5-offset]: max centre offset error ${maxOffErr.toFixed(4)} m (> 0.03 m)`);
  check(maxL <= maxLen + 1e-3, `${label} [rule-6-length]: max piece length ${maxL.toFixed(4)} m (> ${maxLen} m)`);
  check(chains.length === wantChains && maxDeg <= 2 && extra === 0, `${label} [rule-6-shared-ends]: chains=${chains.length} (expected ${wantChains}), maxDeg=${maxDeg}, extra=${extra}`);
  check(overlaps === 0, `${label} [rule-6-no-overlap]: ${overlaps} overlapping neighbour pairs`);
  return chains.map(c => { const sts = c.flatMap(i => [pieces[i].m.m0, pieces[i].m.m1].map(pt => projectToPoly(pt, roadPts, cum).station)); return [Math.min(...sts), Math.max(...sts)]; }).sort((a, b) => a[0] - b[0]);
}

function checkArrow(label, shapes, roadPts, cum, station, offset, dir) {
  check(shapes.length > 0, `${label} [rule-7-nonempty]: expected arrow shapes, got ${shapes.length}`);
  if (!shapes.length) return;
  const tris = triCount(shapes), sm = samplePoly(roadPts, cum, station), sg = dir === 'e' ? 1 : -1;
  check(tris >= 2 && tris <= 8, `${label} [rule-7-tris]: arrow triangles ${tris} (expected 2..8)`);
  check(shapes.every(s => s.colour === 'white'), `${label} [rule-7-colour]: colours ${[...new Set(shapes.map(s => s.colour))].join(',')}`);
  check(shapes.every(s => isConvexCCW(s.points)), `${label} [rule-7-convex-ccw]: arrow has non-convex or CW polygon`);
  const me = sm.e + sm.nx * offset, mn = sm.n + sm.ny * offset, fx = sg * sm.tx, fy = sg * sm.ty, lx = sg * sm.nx, ly = sg * sm.ny;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, fMax = -Infinity, bMax = -Infinity, fS = 0, fW = 0, bS = 0, bW = 0;
  for (const s of shapes) {
    const loc = s.points.map(([e, n]) => [(e - me) * fx + (n - mn) * fy, (e - me) * lx + (n - mn) * ly]);
    for (const [u, v] of loc) {
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      if (u > 0) fMax = Math.max(fMax, v); if (u < 0) bMax = Math.max(bMax, v);
    }
    for (let i = 1; i < loc.length - 1; i++) {
      const [a, b, c] = [loc[0], loc[i], loc[i + 1]], area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      for (const [w0, w1, w2] of [[0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], [1 / 3, 1 / 3, 1 / 3]]) {
        const u = w0 * a[0] + w1 * b[0] + w2 * c[0], v = w0 * a[1] + w1 * b[1] + w2 * c[1];
        if (u > 0) { fS += v * area; fW += area; } else if (u < 0) { bS += v * area; bW += area; }
      }
    }
  }
  const len = u1 - u0, wid = v1 - v0, uMid = (u0 + u1) / 2, vMid = (v0 + v1) / 2, fMean = fW ? fS / fW : 0, bMean = bW ? bS / bW : 0;
  check(Math.abs(len - 3.0) <= 0.05, `${label} [rule-7-length]: length ${len.toFixed(3)} m (expected 3.0 m)`);
  check(wid >= 0.3 && wid <= 1.22, `${label} [rule-7-width]: width ${wid.toFixed(3)} m (expected 0.3..1.2 m)`);
  check(Math.abs(uMid) <= 0.05 && Math.abs(vMid) <= 0.05, `${label} [rule-7-middle]: middle (${uMid.toFixed(3)}, ${vMid.toFixed(3)}) m`);
  check(fMax > bMax + 0.15 && fMean > bMean + 0.05, `${label} [rule-7-left-bend]: front (${fMax.toFixed(3)}/${fMean.toFixed(3)}) vs back (${bMax.toFixed(3)}/${bMean.toFixed(3)})`);
}

// ---- Data file invariants (observed-road-paint.json + observed_road_widths.json) ------------------------------------
const paintData = readJson('web/src/observed-road-paint.json'), widthData = readJson('pipeline/observed_road_widths.json');
const reevesWidth = widthData.streets.find(s => s.name === 'Reeves Street'), reevesPaint = paintData.streets.find(s => s.name === 'Reeves Street');
check(!!reevesWidth && !!reevesPaint, '[data-present]: Reeves Street found in both JSON files');
const reevesCum = polyStations(reevesWidth.line), reevesLen = reevesCum[reevesCum.length - 1];
for (const [li, line] of reevesPaint.lines.entries()) {
  const half = line.form === 'double' ? 0.185 : 0.07;
  for (let i = 0; i < line.pts.length; i++) {
    const [st, off] = line.pts[i];
    if (i > 0) check(st > line.pts[i - 1][0], `[data-line-order]: line ${li} pt ${i} station ${st} <= ${line.pts[i - 1][0]}`);
    check(st >= 0 && st <= reevesLen, `[data-line-range]: line ${li} station ${st} outside [0, ${reevesLen.toFixed(2)}]`);
    check(Math.abs(off) + half <= 7.55, `[data-line-width]: line ${li} |${off}|+${half} > 7.55`);
  }
}
for (let i = 0; i < reevesPaint.lines.length; i++) for (let j = i + 1; j < reevesPaint.lines.length; j++) {
  const a = reevesPaint.lines[i], b = reevesPaint.lines[j];
  if (a.colour !== b.colour) continue;
  const s0 = Math.max(a.pts[0][0], b.pts[0][0]), s1 = Math.min(a.pts[a.pts.length - 1][0], b.pts[b.pts.length - 1][0]);
  if (s1 <= s0) continue;
  const half = (a.form === 'double' ? 0.185 : 0.07) + (b.form === 'double' ? 0.185 : 0.07);
  let minGap = Infinity;
  for (let k = 0; k <= 20; k++) { const s = s0 + (s1 - s0) * k / 20; minGap = Math.min(minGap, Math.abs(evalOffset(a.pts, s) - evalOffset(b.pts, s)) - half); }
  check(minGap >= -1e-6, `[data-same-colour-overlap]: lines ${i} & ${j} (${a.colour}) overlap by ${(-minGap).toFixed(3)} m`);
}
for (const [ai, [st, off]] of reevesPaint.arrows.entries()) {
  if (ai > 0) check(st > reevesPaint.arrows[ai - 1][0], `[data-arrow-order]: arrow ${ai} station ${st} <= ${reevesPaint.arrows[ai - 1][0]}`);
  check(off - 0.6 >= -1.8 && off + 0.6 <= 2.1, `[data-arrow-lane]: arrow ${ai} [${(off - 0.6).toFixed(2)}, ${(off + 0.6).toFixed(2)}] outside [-1.8, 2.1]`);
}

// ---- Part A: rules 1 to 8 on made-up roads --------------------------------------------------------------------------
const mkRoad = (pts, extra = {}) => ({ id: 1, name: 'Test St', kind: 1, bridge: false, halfWidth: 7.55, correction: 'width:Test St', pts, ...extra });
const mkStreet = (start, lines = [], arrows = []) => ({ area: 'test', name: 'Test St', start, lines, arrows });
const straightPts = [[620000, 5050000], [620100, 5050000]], straightCum = polyStations(straightPts);
const solidLine = { colour: 'white', form: 'solid', pts: [[10, 0], [35, 0]] };
const runOne = (st, roads, low = false, area = 'test') => paintShapes([st], roads, area, low);

// Rule 1: no width piece, two equal width pieces, unique widest wins, area filter
check(runOne(mkStreet(straightPts[0], [solidLine]), [mkRoad(straightPts, { correction: undefined })]).length === 0, '[rule-1-no-width-piece]: expected 0 shapes');
check(runOne(mkStreet(straightPts[0], [solidLine]), [mkRoad(straightPts, { id: 1 }), mkRoad(straightPts, { id: 2 })]).length === 0, '[rule-1-two-equal-width]: expected 0 shapes');
const widest = runOne(mkStreet(straightPts[0], [solidLine]), [mkRoad([[620000, 5050050], [620100, 5050050]], { id: 1, halfWidth: 5 }), mkRoad(straightPts, { id: 2, halfWidth: 7.55 })]);
check(widest.length > 0 && widest.every(s => Math.abs(s.points[0][1] - 5050000) < 1), `[rule-1-widest-wins]: got ${widest.length} shapes`);
check(runOne(mkStreet(straightPts[0], [solidLine]), [mkRoad(straightPts)], false, 'other').length === 0, '[rule-1-area-filter]: expected 0 shapes for wrong area');

// Rule 2: reversed piece, start 3 m away, start 1.5 m away
const rev = runOne(mkStreet(straightPts[0], [{ colour: 'white', form: 'solid', pts: [[10, 2], [20, 2]] }], [[40, 0.15, 'e', 'left']]), [mkRoad([...straightPts].reverse())]);
const revSpans = checkStripeRun('reversed-road', rev.filter(s => centroid(s.points)[0] < 620030), straightPts, straightCum, [[10, 2], [20, 2]], 2);
check(revSpans.length === 1 && Math.abs(revSpans[0][0] - 10) < 0.02 && Math.abs(revSpans[0][1] - 20) < 0.02, `[rule-2-reversed-span]: got ${JSON.stringify(revSpans)}`);
checkArrow('reversed-arrow', rev.filter(s => centroid(s.points)[0] >= 620030), straightPts, straightCum, 40, 0.15, 'e');
const farStart = runOne(mkStreet([619997, 5050000], [solidLine]), [mkRoad(straightPts)]);
check(farStart.length === 0, `[rule-2-start-3m]: expected 0 shapes when start is 3 m away, got ${farStart.length}`);
check(runOne(mkStreet([619998.5, 5050000], [solidLine]), [mkRoad(straightPts)]).length > 0, '[rule-2-start-1.5m]: expected shapes when start is 1.5 m away');
check(Math.abs(Math.min(...runOne(mkStreet([619998.5, 5050000], [solidLine]), [mkRoad(straightPts)]).flatMap(s => s.points.map(p => p[0]))) - 620010) < 0.01, '[rule-2-station-0]: station 0 must be the end of the road piece');

// Rule 3: cut past road end with offset interpolation
const shortPts = [[620000, 5050000], [620050, 5050000]], shortCum = polyStations(shortPts);
const cut = runOne(mkStreet(shortPts[0], [{ colour: 'white', form: 'solid', pts: [[40, 0], [70, 3]] }]), [mkRoad(shortPts)]);
const cutSpans = checkStripeRun('cut-end', cut, shortPts, shortCum, [[40, 0], [50, 1]], 2);
const maxE = cut.length ? Math.max(...cut.flatMap(s => s.points.map(p => p[0]))) : 0;
check(cutSpans.length === 1 && Math.abs(cutSpans[0][1] - 50) < 0.02 && maxE <= 620050.01, `[rule-3-cut-end]: span=${JSON.stringify(cutSpans)} maxE=${maxE.toFixed(3)}`);
check(runOne(mkStreet(shortPts[0], [{ colour: 'white', form: 'solid', pts: [[60, 0], [80, 0]] }]), [mkRoad(shortPts)]).length === 0, '[rule-3-past-end]: expected 0 shapes');

// Rules 4, 5, 6: solid (normal/low), double yellow, dashed (3m/6m + <1m tail), linear ramp
for (const [low, maxLen] of [[false, 2], [true, 4]]) {
  const sp = checkStripeRun(`straight-solid-low=${low}`, runOne(mkStreet(straightPts[0], [solidLine]), [mkRoad(straightPts)], low), straightPts, straightCum, solidLine.pts, maxLen);
  check(sp.length === 1 && Math.abs(sp[0][0] - 10) < 0.02 && Math.abs(sp[0][1] - 35) < 0.02, `[rule-6-span-low=${low}]: span=${JSON.stringify(sp)}`);
}
const dblLine = { colour: 'yellow', form: 'double', pts: [[10, 1], [30, 1]] }, dbl = runOne(mkStreet(straightPts[0], [dblLine]), [mkRoad(straightPts)]);
check(dbl.every(s => s.colour === 'yellow'), '[rule-4-double-colour]: expected all yellow');
checkStripeRun('double-minus', dbl.filter(s => centroid(s.points)[1] < 5050001), straightPts, straightCum, dblLine.pts, 2, -0.115);
checkStripeRun('double-plus', dbl.filter(s => centroid(s.points)[1] >= 5050001), straightPts, straightCum, dblLine.pts, 2, 0.115);
for (const [endSt, exp] of [[30, [[10, 13], [19, 22], [28, 30]]], [28.9, [[10, 13], [19, 22]]], [29.1, [[10, 13], [19, 22], [28, 29.1]]]]) {
  const dl = { colour: 'white', form: 'dashed', pts: [[10, 2], [endSt, 2]] };
  const spans = checkStripeRun(`dashed-${endSt}`, runOne(mkStreet(straightPts[0], [dl]), [mkRoad(straightPts)]), straightPts, straightCum, dl.pts, 2, 0, exp.length);
  const err = spans.length === exp.length ? Math.max(...spans.flatMap((sp, i) => [Math.abs(sp[0] - exp[i][0]), Math.abs(sp[1] - exp[i][1])])) : Infinity;
  check(err <= 0.02, `[rule-4-dashed-${endSt}]: spans=${JSON.stringify(spans)} expected=${JSON.stringify(exp)} err=${err.toFixed(4)}`);
}
checkStripeRun('straight-ramp', runOne(mkStreet(straightPts[0], [{ colour: 'white', form: 'solid', pts: [[10, -1.8], [30, 2.2]] }]), [mkRoad(straightPts)]),
  straightPts, straightCum, [[10, -1.8], [30, 2.2]], 2);

// Rule 7 & 60 m radius bend (Rules 4-7 normal & low)
checkArrow('straight-arrow-e', runOne(mkStreet(straightPts[0], [], [[40, 0.15, 'e', 'left']]), [mkRoad(straightPts)]), straightPts, straightCum, 40, 0.15, 'e');
checkArrow('straight-arrow-w', runOne(mkStreet(straightPts[0], [], [[60, 0.15, 'w', 'left']]), [mkRoad(straightPts)]), straightPts, straightCum, 60, 0.15, 'w');
const bendCenter = [620000, 5050060], bendR = 60, bendCircle = { center: bendCenter, radius: bendR };
const bendPts = Array.from({ length: 95 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI / 2) * (i / 94); return [bendCenter[0] + bendR * Math.cos(a), bendCenter[1] + bendR * Math.sin(a)]; });
const bendCum = polyStations(bendPts);
for (const [low, maxLen] of [[false, 2], [true, 4]]) {
  for (const off of [0, 4, -5]) {
    const bl = { colour: 'white', form: 'solid', pts: [[5, off], [85, off]] };
    checkStripeRun(`bend60-off${off}-low=${low}`, runOne(mkStreet(bendPts[0], [bl]), [mkRoad(bendPts)], low), bendPts, bendCum, bl.pts, maxLen, 0, 1, bendCircle);
  }
  const br = { colour: 'yellow', form: 'double', pts: [[10, -1.8], [60, 2.1]] }, brs = runOne(mkStreet(bendPts[0], [br]), [mkRoad(bendPts)], low);
  const minus = brs.filter(s => { const c = centroid(s.points), p = projectToPoly(c, bendPts, bendCum); return (bendR - dist(c, bendCenter)) < evalOffset(br.pts, p.station); });
  checkStripeRun(`bend60-ramp-minus-low=${low}`, minus, bendPts, bendCum, br.pts, maxLen, -0.115, 1, bendCircle);
  checkStripeRun(`bend60-ramp-plus-low=${low}`, brs.filter(s => !minus.includes(s)), bendPts, bendCum, br.pts, maxLen, 0.115, 1, bendCircle);
}
checkArrow('bend60-arrow-e', runOne(mkStreet(bendPts[0], [], [[45, 0.15, 'e', 'left']]), [mkRoad(bendPts)]), bendPts, bendCum, 45, 0.15, 'e');

// Outside the tested range a street gives no shapes at all. Inside it, right up to the limits, every shape is sound.
const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
const turnRoad = (deg, len = 20) => { const a = deg * Math.PI / 180; return [[0, 0], [len, 0], [len + len * Math.cos(a), len * Math.sin(a)]]; };
const okLine = [{ colour: 'white', form: 'dashed', pts: [[2, 0], [35, 0]] }], okArrow = [[10, 0, 'e', 'left']];
const onLine = (pts, more) => [{ colour: 'white', form: 'solid', pts, ...more }];
for (const [tag, road, lines, arrows] of [
  ['90 degree bend', turnRoad(90), okLine, []], ['7 degree bend', turnRoad(7), okLine, []], ['fold back', [[0, 0], [20, 0], [0, 0]], okLine, []],
  ['two bends 1 m apart', [[0, 0], [20, 0], [20.995, 0.1], [40, 4]], okLine, []], ['negative start', turnRoad(0), onLine([[-5, 1], [10, 1]]), []],
  ['same station twice', turnRoad(0), onLine([[10, 1], [10, 1], [30, 1]]), []], ['steep taper', turnRoad(0), onLine([[10, 0], [11, 1], [20, 1]]), []],
  ['over the kerb', turnRoad(0), onLine([[10, 7.5], [20, 7.5]]), []], ['not a number', turnRoad(0), onLine([[10, NaN], [20, 1]]), []],
  ['red', turnRoad(0), onLine([[10, 1], [20, 1]], { colour: 'red' }), []], ['unknown form', turnRoad(0), onLine([[10, 1], [20, 1]], { form: 'x' }), []],
  ['arrow past the end', turnRoad(0), okLine, [[39, 0, 'e', 'left']]], ['arrow before the start', turnRoad(0), okLine, [[1, 0, 'e', 'left']]],
  ['right arrow', turnRoad(0), okLine, [[10, 0, 'e', 'right']]], ['arrow north', turnRoad(0), okLine, [[10, 0, 'n', 'left']]],
]) {
  const before = warned;
  check(runOne(mkStreet([0, 0], lines, arrows), [mkRoad(road)]).length === 0 && warned === before + 1, `[refuse]: ${tag} was drawn or gave no warning`);
}
check(runOne(mkStreet([0, 0], okLine, okArrow), [mkRoad(turnRoad(6))]).length > 0, '[refuse]: a 6 degree bend must be drawn');
console.warn = warn;
let seed = 7, worstOff = 0, unsound = 0, drawn = 0;
const rnd = (a, b) => { seed = (seed * 48271) % 2147483647; return a + (b - a) * seed / 2147483647; };
for (let k = 0; k < 1500; k++) {
  const pts = [[0, 0]]; let a = rnd(0, 6), last = rnd(4, 12);
  for (let i = 0; i < 12; i++) {
    pts.push([pts.at(-1)[0] + last * Math.cos(a), pts.at(-1)[1] + last * Math.sin(a)]);
    const next = rnd(4, 12), most = Math.min(0.104, Math.min(last, next) / 40.1); a += k % 3 ? rnd(-most, most) : most; last = next;
  }
  const cum = polyStations(pts), s0 = k % 2 ? cum[2] + (k % 4 === 1 ? 0 : rnd(-0.25, 0.25)) : rnd(0, 10), p = [[s0, rnd(-7, 7)]];
  for (let i = 0; i < 4; i++) { const d = rnd(0.5, 12); p.push([p.at(-1)[0] + d, Math.max(-7.2, Math.min(7.2, p.at(-1)[1] + rnd(-0.349, 0.349) * d))]); }
  const form = ['solid', 'dashed', 'double'][k % 3], shapes = runOne(mkStreet([0, 0], [{ colour: 'white', form, pts: p }]), [mkRoad(pts)], k % 5 === 0);
  if (shapes.length) drawn++;
  for (const { points } of shapes) {
    if (!isConvexCCW(points)) unsound++;
    if (form === 'double') continue;
    for (const c of [midPt(points[0], points[3]), midPt(points[1], points[2]), centroid(points)]) {
      const at = projectToPoly(c, pts, cum), want = evalOffset(p, Math.max(p[0][0], Math.min(p.at(-1)[0], at.station)));
      if (at.station > 0.5 && at.station < cum.at(-1) - 0.5) worstOff = Math.max(worstOff, Math.abs(at.offset - want));
    }
  }
}
check(drawn === 1500 && unsound === 0, `[limits]: ${drawn}/1500 streets drawn, ${unsound} shapes folded or not convex`);
check(worstOff <= 0.15, `[limits]: paint ${worstOff.toFixed(3)} m from its place (0.15 m allowed at the limits)`);

// ---- Real Reeves Street (Part A Rules 1-8) --------------------------------------------------------------------------
const reevesRoad = { id: 100, name: 'Reeves Street', kind: 1, bridge: false, halfWidth: 7.55, correction: 'width:Reeves Street', pts: reevesWidth.line };
const reevesNormal = paintShapes(paintData.streets, [reevesRoad], 'pointtupper', false);
const reevesLow = paintShapes(paintData.streets, [reevesRoad], 'pointtupper', true);
const trisNormal = triCount(reevesNormal), trisLow = triCount(reevesLow);
check(trisNormal > 0 && trisNormal <= 9000, `[rule-8-reeves-tris]: normal=${trisNormal} (expected 1..9000)`);
check(trisLow > 0 && trisLow <= 5000, `[rule-8-reeves-tris-low]: low=${trisLow} (expected 1..5000)`);
check(reevesNormal.some(s => s.colour === 'yellow') && reevesNormal.some(s => s.colour === 'white'), '[reeves-colours]: expected yellow and white');
let badGeom = 0, maxOff = 0, maxSt = 0;
for (const s of reevesNormal) {
  if (!isConvexCCW(s.points) || s.street !== 'Reeves Street' || !Number.isFinite(s.station)) badGeom++;
  for (const p of s.points) { const pr = projectToPoly(p, reevesWidth.line, reevesCum); maxOff = Math.max(maxOff, Math.abs(pr.offset)); maxSt = Math.max(maxSt, pr.station); }
}
check(badGeom === 0, `[reeves-valid]: ${badGeom} invalid shapes on Reeves Street`);
check(maxOff <= 7.55 && maxSt <= reevesLen + 0.05, `[reeves-bounds]: maxOff=${maxOff.toFixed(3)} m, maxSt=${maxSt.toFixed(2)} m`);
for (const [low, maxLen] of [[false, 2], [true, 4]]) {
  let maxL = 0;
  for (const s of paintShapes([{ ...reevesPaint, arrows: [] }], [reevesRoad], 'pointtupper', low))
    if (s.points.length === 4) maxL = Math.max(maxL, quadMetrics(s.points, reevesWidth.line, reevesCum).maxLen);
  check(maxL <= maxLen + 1e-3, `[rule-6-reeves-lines-low=${low}]: max stripe length ${maxL.toFixed(4)} m (> ${maxLen} m)`);
}
let reevesOff = 0;
for (const line of reevesPaint.lines.filter(l => l.form !== 'double')) for (const { points } of paintShapes([{ ...reevesPaint, lines: [line], arrows: [] }], [reevesRoad], 'pointtupper', false)) {
  const at = projectToPoly(centroid(points), reevesWidth.line, reevesCum); reevesOff = Math.max(reevesOff, Math.abs(at.offset - evalOffset(line.pts, at.station)));
}
check(reevesOff <= 0.03, `[rule-5-reeves]: paint ${reevesOff.toFixed(3)} m from its place`);
for (const yellow of reevesPaint.lines.filter(l => l.colour === 'yellow')) {
  for (const white of reevesPaint.lines.filter(l => l.colour === 'white')) for (let s = white.pts[0][0]; s <= white.pts[1][0]; s += 0.5) {
    const y = evalOffset(yellow.pts, s); check(y === null || Math.abs(y - evalOffset(white.pts, s)) >= 0.7, `[data-white-on-yellow]: at ${s} m`);
  }
  for (const [s, off, dir] of reevesPaint.arrows) { const y = evalOffset(yellow.pts, s); check(y === null || (dir === 'e' ? off < y - 0.6 : off > y + 0.6), `[data-arrow-side]: arrow at ${s} m`); }
}
for (const [ai, [st, off]] of reevesPaint.arrows.entries()) {
  const sm = samplePoly(reevesWidth.line, reevesCum, st), target = [sm.e + sm.nx * off, sm.n + sm.ny * off];
  check(reevesNormal.some(s => s.colour === 'white' && dist(centroid(s.points), target) < 2.2), `[rule-7-reeves-arrow-${ai}]: missing arrow near st=${st}`);
}

// ---- Part B: RoadPaint (Rules 9 to 12) ------------------------------------------------------------------------------
const origin = [reevesWidth.line[0][0], reevesWidth.line[0][1]];
const worldAt = s => { const sm = samplePoly(reevesWidth.line, reevesCum, s); return [sm.e - origin[0], origin[1] - sm.n]; };
const h1 = (x, z) => 12 + 0.02 * x - 0.015 * z + 0.4 * Math.sin(x * 0.05), h2 = (x, z) => h1(x, z) + 2.5;
const makeTerrain = (heightFn, stamp = 'lod1', cartRoads = false) => {
  const boxes = []; let calls = 0, badDrawn = 0;
  return { cartRoads, stamp, heightFn, get calls() { return calls; }, get badDrawn() { return badDrawn; }, drawnOver(...box) { boxes.push(box); return this.stamp; }, boxes,
    meshHeightAt(x, z, drawnOnly) { calls++; const y = this.heightFn(x, z); if (drawnOnly !== true && y !== null) badDrawn++; return y; } };
};
const getMeshes = g => { const out = []; g.traverse(o => { if (o instanceof THREE.Mesh) out.push(o); }); return out; };
const visCount = g => getMeshes(g).filter(m => m.visible).length;
const meshTris = m => { const g = m.geometry; return g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3; };
function checkMeshHeights(list, hFn, tag, checkWind = false) {
  let minLift = Infinity, maxLift = -Infinity, badWind = 0;
  for (const m of list) {
    const pos = m.geometry.attributes.position, idx = m.geometry.index;
    for (let i = 0; i < pos.count; i++) { const d = pos.getY(i) - hFn(pos.getX(i), pos.getZ(i)); minLift = Math.min(minLift, d); maxLift = Math.max(maxLift, d); }
    if (checkWind) for (let t = 0, n = meshTris(m); t < n; t++) {
      const i0 = idx ? idx.getX(3 * t) : 3 * t, i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1, i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
      if ((pos.getZ(i1) - pos.getZ(i0)) * (pos.getX(i2) - pos.getX(i0)) - (pos.getX(i1) - pos.getX(i0)) * (pos.getZ(i2) - pos.getZ(i0)) <= 0) badWind++;
    }
  }
  check(minLift >= 0.001 && maxLift <= 0.03 + 1e-6, `[${tag}]: lift [${minLift.toFixed(4)}, ${maxLift.toFixed(4)}] m (expected (0, 0.03])`);
  if (checkWind) check(badWind === 0, `[rule-10-winding]: ${badWind} downward triangles`);
}

const terrain = makeTerrain(h1, 'lod1'), paint = new RoadPaint([reevesRoad], 'pointtupper', origin, false, 'today');
check(paint.group instanceof THREE.Group, '[partB-group]: RoadPaint.group must be a THREE.Group');
const midW = worldAt(450), midCam = new THREE.Vector3(midW[0], 2, midW[1]);
paint.update(terrain, midCam);
const meshes = getMeshes(paint.group), visMeshes = meshes.filter(m => m.visible), partBTris = visMeshes.reduce((n, m) => n + meshTris(m), 0);
check(meshes.length >= 1 && meshes.length <= 4, `[rule-9-mesh-count]: built ${meshes.length} meshes (expected 1..4)`);
check(visMeshes.length === meshes.length && partBTris > 0 && partBTris <= 9000, `[rule-9-visible-tris]: visible=${visMeshes.length}/${meshes.length}, tris=${partBTris}`);
check(terrain.badDrawn === 0, `[rule-10-drawnOnly]: meshHeightAt asked for undrawn ground ${terrain.badDrawn} times where drawn ground has a height`);
checkMeshHeights(visMeshes, h1, 'rule-10-lift', true);

for (const m of meshes) {
  const g = m.geometry; g.computeBoundingBox(); const { min, max } = g.boundingBox;
  const on = terrain.boxes.filter(b => b[0] >= min.x - 0.01 && b[1] >= min.z - 0.01 && b[2] <= max.x + 0.01 && b[3] <= max.z + 0.01);
  const ends = [Math.min(...on.map(b => b[0])) - min.x, Math.min(...on.map(b => b[1])) - min.z, Math.max(...on.map(b => b[2])) - max.x, Math.max(...on.map(b => b[3])) - max.z];
  check(ends.every(d => Math.abs(d) < 0.01) && on.every(b => Math.hypot(b[2] - b[0], b[3] - b[1]) < 75), '[rule-10-box]: drawnOver must be asked about pieces of about 50 m that cover the mesh');
  check(Math.hypot(max.x - min.x, max.z - min.z) <= 270, '[rule-9-250m]: a mesh covers more than 250 m of street');
  check(m.receiveShadow === true && !!g.attributes.normal, '[rule-11-program]: shadow or normals differ from the shared decal');
}
const callsAfterBuild = terrain.calls;
paint.update(terrain, midCam);
check(terrain.calls === callsAfterBuild, `[rule-10-stamp-cache]: unchanged stamp caused ${terrain.calls - callsAfterBuild} extra meshHeightAt calls`);
terrain.stamp = 'lod2'; terrain.heightFn = h2; paint.update(terrain, midCam);
checkMeshHeights(getMeshes(paint.group).filter(m => m.visible), h2, 'rule-10-lod-rebuild');

// Rule 11: one shared material matching port-hawkesbury.ts decal
const mats = new Set(getMeshes(paint.group).map(m => m.material)), mat = [...mats][0];
const noMaps = !!mat && ['map', 'alphaMap', 'aoMap', 'bumpMap', 'emissiveMap', 'envMap', 'lightMap', 'normalMap', 'specularMap'].every(k => mat[k] === null);
check(mats.size === 1, `[rule-11-shared-material]: expected 1 shared material, got ${mats.size}`);
check(mat instanceof THREE.MeshLambertMaterial && mat.vertexColors === true && mat.polygonOffset === true && mat.polygonOffsetFactor === -2
  && mat.polygonOffsetUnits === -4 && mat.side === THREE.FrontSide && noMaps && !mat.transparent && mat.depthWrite && mat.depthTest && mat.color.getHex() === 0xffffff,
  `[rule-11-decal-settings]: lambert=${mat instanceof THREE.MeshLambertMaterial}, vc=${mat?.vertexColors}, po=${mat?.polygonOffset}, f=${mat?.polygonOffsetFactor}, u=${mat?.polygonOffsetUnits}, side=${mat?.side}, noMaps=${noMaps}`);
check(getMeshes(paint.group).every(m => m.castShadow === false), '[rule-11-no-shadow-cast]: at least one mesh casts shadows');

// Rule 12: colours look like the old paint beside them (set from game pictures)
const matchRGB = (r, g, b, [tr, tg, tb]) => Math.abs(r - tr) <= 1e-3 && Math.abs(g - tg) <= 1e-3 && Math.abs(b - tb) <= 1e-3;
let yVerts = 0, wVerts = 0, badVerts = 0;
for (const m of getMeshes(paint.group)) {
  const col = m.geometry.attributes.color;
  check(!!col, '[rule-12-color-attr]: mesh missing vertex color attribute');
  if (col) for (let i = 0; i < col.count; i++) {
    const r = col.getX(i), g = col.getY(i), b = col.getZ(i);
    if (matchRGB(r, g, b, [1.15, 0.80, 0.12])) yVerts++; else if (matchRGB(r, g, b, [1.0, 0.95, 0.82])) wVerts++; else badVerts++;
  }
}
check(yVerts > 0 && wVerts > 0 && badVerts === 0, `[rule-12-colours]: yellow=${yVerts}, white=${wVerts}, unmatched=${badVerts}`);

// Rule 9 & 10: distance limits (500 m normal, 300 m low) and empty/null ground hiding
const c0W = worldAt(130), midRangeCam = new THREE.Vector3(c0W[0], 2, c0W[1] - 410);
paint.update(terrain, midRangeCam);
check(visCount(paint.group) >= 1, '[rule-9-normal-410m]: chunk at ~410 m should be visible when low=false');
paint.update(terrain, new THREE.Vector3(c0W[0] - 80, 2, c0W[1]));
const westVis = visCount(paint.group);
check(westVis >= 1 && westVis < getMeshes(paint.group).length, `[rule-9-chunk-cull]: west view visible=${westVis}/${getMeshes(paint.group).length}`);
paint.update(terrain, new THREE.Vector3(midW[0], 2, midW[1] - 800));
check(visCount(paint.group) === 0, '[rule-9-normal-far]: expected 0 visible meshes > 500 m away');
terrain.stamp = ''; paint.update(terrain, midCam);
check(visCount(paint.group) === 0, '[rule-10-empty-stamp]: expected 0 visible meshes when drawnOver is empty');
terrain.stamp = 'lod3'; terrain.heightFn = () => null; paint.update(terrain, midCam);
check(visCount(paint.group) === 0, '[rule-10-null-height]: expected 0 visible meshes when meshHeightAt returns null');

// The game does not draw the ground behind the camera, but it can still know its height (`loaded`). The paint in view
// must stay, at the right height and without spikes, while the camera turns round and the detail of the ground changes.
const steep = (x, z) => 12 + 0.08 * x - 0.04 * z;
for (const at of [100, 204, 392, 475, 640]) for (const loaded of [true, false]) {
  const [cx, cz] = worldAt(at), cam = new THREE.Vector3(cx, 14, cz), p = new RoadPaint([reevesRoad], 'pointtupper', origin, false, 'today');
  let dx = 1, dz = 0, detail = 0;
  const seenTile = (i, j) => [0, 1].some(a => [0, 1].some(b => ((i + a) * 64 - cx) * dx + ((j + b) * 64 - cz) * dz > 0));
  const seenAt = (x, z) => seenTile(Math.floor(x / 64), Math.floor(z / 64)), ground = (x, z) => steep(x, z) + detail * 0.2;
  const turn = { calls: 0, meshHeightAt(x, z, drawnOnly) { this.calls++; return seenAt(x, z) || (loaded && !drawnOnly) ? ground(x, z) : null; },
    drawnOver(x0, z0, x1, z1) { let s = ''; for (let i = Math.floor(x0 / 64); i <= Math.floor(x1 / 64); i++) for (let j = Math.floor(z0 / 64); j <= Math.floor(z1 / 64); j++) if (seenTile(i, j)) s += `${detail}/${i}_${j}|`; return s; } };
  let seen = 0, hidden = 0, wrong = 0, spike = 0, outside = 0, old = 0;
  for (let step = 0; step < 72; step++) {
    [dx, dz] = [Math.cos(step * Math.PI / 18), Math.sin(step * Math.PI / 18)]; detail = step >> 4;
    const versions = getMeshes(p.group).map(m => m.geometry.attributes.position.version), ys = getMeshes(p.group).map(m => m.geometry.attributes.position.array.slice());
    p.update(turn, cam);
    getMeshes(p.group).forEach((m, n) => {
      const pos = m.geometry.attributes.position, idx = m.geometry.index, ball = m.geometry.boundingSphere, b = new THREE.Box3().setFromBufferAttribute(pos); b.min.y = b.max.y = 14;
      if (b.distanceToPoint(cam) > 500) return; // too far away to show
      if (pos.version === versions[n] && pos.array.some((y, i) => y !== ys[n][i])) old++;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); if (!seenAt(x, z)) continue;
        seen++; if (!m.visible) hidden++; if (!(y - ground(x, z) > 0 && y - ground(x, z) <= 0.03)) wrong++;
        if (m.visible && !(ball && Math.hypot(x - ball.center.x, y - ball.center.y, z - ball.center.z) <= ball.radius + 0.01)) outside++;
      }
      for (let t = 0; t < idx.count; t += 3) {
        const at3 = [0, 1, 2].map(k => idx.getX(t + k)); if (!at3.some(i => seenAt(pos.getX(i), pos.getZ(i)))) continue;
        const lift = at3.map(i => pos.getY(i) - ground(pos.getX(i), pos.getZ(i))); spike = Math.max(spike, ...lift.map(Math.abs));
      }
    });
  }
  check(seen > 5000 && hidden + wrong + outside + old === 0 && spike <= (loaded ? 0.031 : 0.5), `[rule-10-turn]: at ${at} m, loaded=${loaded}: ${seen} corners, ${hidden} hidden, ${wrong} at a wrong height, ${outside} outside the sphere, ${old} not sent to the screen, worst corner ${spike.toFixed(2)} m off`);
  const before = turn.calls; p.update(turn, cam); check(turn.calls === before, '[rule-10-turn]: laid again without a change');
  p.dispose();
}
// When more of the ground is drawn, all paint on it is laid again.
terrain.stamp = 'half'; terrain.heightFn = (x, z) => x < 180 ? h1(x, z) : null; paint.update(terrain, midCam);
terrain.stamp = 'whole'; terrain.heightFn = h2; paint.update(terrain, midCam);
check(visCount(paint.group) === meshes.length, '[rule-10-partial]: paint must come back with the ground');
checkMeshHeights(meshes, h2, 'rule-10-partial');

const lowTerrain = makeTerrain(h1, 'lod1'), lowPaint = new RoadPaint([reevesRoad], 'pointtupper', origin, true, 'today');
lowPaint.update(lowTerrain, new THREE.Vector3(c0W[0], 2, c0W[1] - 50));
check(visCount(lowPaint.group) >= 1, '[rule-9-low-near]: expected visible mesh within 300 m when low=true');
lowPaint.update(lowTerrain, midRangeCam);
check(visCount(lowPaint.group) === 0, '[rule-9-low-410m]: expected 0 visible meshes at ~410 m (> 300 m) when low=true');
for (const s of [150, 400, 650, 800]) { const w = worldAt(s); lowPaint.update(lowTerrain, new THREE.Vector3(w[0], 2, w[1])); }
const lowMeshes = getMeshes(lowPaint.group), lowTris = lowMeshes.reduce((n, m) => n + meshTris(m), 0);
check(lowMeshes.length >= 1 && lowMeshes.length <= 4 && lowTris > 0 && lowTris <= 5000, `[rule-9-low-budget]: meshes=${lowMeshes.length}, tris=${lowTris}`);
lowPaint.dispose();

// Rule 12: 1884 era & dispose
const eraPaint = new RoadPaint([reevesRoad], 'pointtupper', origin, false, '1884');
eraPaint.update(makeTerrain(h1, 'lod1', true), midCam);
check(visCount(eraPaint.group) === 0, '[rule-12-1884]: expected 0 visible meshes in 1884 era');
eraPaint.dispose();

terrain.stamp = 'lod4'; terrain.heightFn = h1; paint.update(terrain, midCam);
const builtBefore = getMeshes(paint.group);
let geoDisposed = 0, matDisposed = 0;
for (const m of builtBefore) { const orig = m.geometry.dispose.bind(m.geometry); m.geometry.dispose = () => { geoDisposed++; orig(); }; }
if (builtBefore[0]?.material) { const sm = builtBefore[0].material, orig = sm.dispose.bind(sm); sm.dispose = () => { matDisposed++; orig(); }; }
paint.dispose();
check(geoDisposed === builtBefore.length && builtBefore.length > 0, `[rule-12-dispose-geo]: disposed ${geoDisposed}/${builtBefore.length} geometries`);
check(matDisposed === 1, `[rule-12-dispose-mat]: shared material dispose calls=${matDisposed} (expected 1)`);
check(paint.group.children.length === 0, `[rule-12-dispose-group]: group still has ${paint.group.children.length} children after dispose`);
paint.dispose(); paint.update(terrain, midCam);
check(paint.group.children.length === 0, `[rule-12-post-dispose]: update after dispose added ${paint.group.children.length} children`);

if (failures.length) { console.error(`FAIL road-paint: ${failures.length} check(s) failed`); process.exit(1); }
console.log(`PASS road-paint: Reeves normal=${trisNormal} tris, low=${trisLow} tris, meshes=${builtBefore.length}`);
