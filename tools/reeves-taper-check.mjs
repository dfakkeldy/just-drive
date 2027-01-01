// Driving check for both Reeves Street tapers at 50 km/h (centre line and 1.8 m right, both ways).
// Uses real Vehicle, Terrain and Roads. Runs on made-up land in CI (with smooth-road baseline limits
// and two failure controls: an injected 5 cm ground step and a gravel strip) and on data/baked when present.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Terrain } from '../web/src/terrain.ts';
import { Roads } from '../web/src/roads.ts';
import { Vehicle } from '../web/src/vehicle.ts';
import { TERRAIN_FRAG } from '../web/src/shaders.ts';

const ROOT = resolve(process.env.MMM_ROOT ?? process.cwd());
const CRUISE = 50 / 3.6, DT = 1 / 60, SLOPE = 0.01; // 50 km/h; 1% grade matches real Reeves tapers (0.60%, -0.31%)

function decodePng(bytes) {
  const chunks = []; let w = 0, h = 0, ch = 0;
  for (let o = 8; o < bytes.length;) {
    const n = bytes.readUInt32BE(o), type = bytes.toString('ascii', o + 4, o + 8), p = bytes.subarray(o + 8, o + 8 + n);
    o += 12 + n;
    if (type === 'IHDR') { w = p.readUInt32BE(0); h = p.readUInt32BE(4); ch = p[9] === 2 ? 3 : p[9] === 6 ? 4 : 0; }
    if (type === 'IDAT') chunks.push(p);
  }
  const raw = inflateSync(Buffer.concat(chunks)), stride = w * ch, dec = new Uint8Array(stride * h), pixels = new Uint8ClampedArray(w * h * 4);
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const k = y * stride + x, a = x >= ch ? dec[k - ch] : 0, b = y ? dec[k - stride] : 0, c = y && x >= ch ? dec[k - stride - ch] : 0;
      dec[k] = (raw[y * (stride + 1) + 1 + x] + (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? ((a + b) >> 1) : paeth(a, b, c))) & 255;
    }
  }
  for (let i = 0; i < w * h; i++) { pixels[i * 4] = dec[i * ch]; pixels[i * 4 + 1] = dec[i * ch + 1]; pixels[i * 4 + 2] = dec[i * ch + 2]; pixels[i * 4 + 3] = ch === 4 ? dec[i * ch + 3] : 255; }
  return { pixels, width: w, height: h, close() {} };
}

const rint = x => { const f = Math.floor(x), d = x - f; return d < 0.5 ? f : d > 0.5 ? f + 1 : (f & 1) === 0 ? f : f + 1; };

function makeHeightTile(slope, stepX = null, stepM = 0) {
  const out = new Uint8ClampedArray(257 * 257 * 4);
  for (let r = 0; r < 257; r++) for (let c = 0; c < 257; c++) {
    const q = Math.round((20 + slope * c + (stepX !== null && c >= stepX ? stepM : 0) + 10) / 0.01), k = (r * 257 + c) * 4;
    out[k] = (q >> 8) & 255; out[k + 1] = q & 255; out[k + 3] = 255;
  }
  return out;
}

function rasterField(roads, x0, y1, strip = null, mpp = 1) {
  const out = new Uint8ClampedArray(257 * 257 * 4);
  for (let row = 0; row < 257; row++) for (let col = 0; col < 257; col++) {
    const x = x0 + col * mpp, y = y1 - row * mpp; let bestD = 12.7, bestS = 12.7, bestW = 0, bestF = 0;
    for (const r of roads) for (let s = 0; s < r.pts.length - 1; s++) {
      const [ax, ay] = r.pts[s], [bx, by] = r.pts[s + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0, d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
      if (d < bestD) { bestD = d; bestS = d * (dx * (y - ay) - dy * (x - ax) > 0 ? -1 : 1); bestW = r.taper ? r.taper[0] + t * (r.taper[1] - r.taper[0]) : r.halfWidth; bestF = r.kind | (r.pavement === 'lane-paint' ? 64 : 0); }
    }
    const k = (row * 257 + col) * 4;
    if (bestF) { out[k] = Math.max(1, Math.min(255, rint(bestS * 10) + 128)); out[k + 1] = Math.max(0, Math.min(255, rint(bestW * 20))); out[k + 2] = strip && x >= strip.x0 && x <= strip.x1 ? strip.kind : bestF; }
    else { out[k] = 255; }
    out[k + 3] = 255;
  }
  return out;
}

function drivePath(terrain, roads, pts, laneOffset, winStart, winEnd) {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum.at(-1) + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum.at(-1);
  const at = s => {
    s = Math.max(0, Math.min(len, s)); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = pts[i - 1], b = pts[i], h = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
    return { x: a[0] + (b[0] - a[0]) * t + Math.cos(h) * laneOffset, z: a[1] + (b[1] - a[1]) * t + Math.sin(h) * laneOffset, h };
  };
  const nd = () => new THREE.Object3D();
  const v = new Vehicle({ root: nd(), body: nd(), steer: { fl: nd(), fr: nd() }, wheels: { fl: nd(), fr: nd(), rl: nd(), rr: nd() } }, terrain, roads, -0.2);
  v.desktopPull = false;
  const p0 = at(0); v.place(p0.x, p0.z, p0.h); v.vx = Math.sin(p0.h) * CRUISE; v.vz = -Math.cos(p0.h) * CRUISE; v.speed = CRUISE;
  let prog = 0; const frames = [];
  for (let step = 0; step < 900; step++) {
    let best = { dist: Infinity, s: prog };
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((v.x - a[0]) * dx + (v.z - a[1]) * dz) / l2)), d = Math.hypot(v.x - a[0] - t * dx, v.z - a[1] - t * dz);
      if (d < best.dist) best = { dist: d, s: cum[k - 1] + Math.hypot(dx, dz) * t };
    }
    prog = Math.max(prog, best.s);
    const q = at(prog + Math.max(4, v.speed * 0.45)), err = Math.atan2(Math.sin(Math.atan2(q.x - v.x, -(q.z - v.z)) - v.heading), Math.cos(Math.atan2(q.x - v.x, -(q.z - v.z)) - v.heading));
    v.update(DT, { throttle: Math.max(-0.3, Math.min(0.7, 0.14 + (CRUISE - v.speed) * 0.35)), steer: Math.max(-1, Math.min(1, err * 2.5)), handbrake: false, touch: false });
    if (prog >= winStart && prog <= winEnd) frames.push({ speed: v.speed, y: v.y, g: terrain.heightAt(v.x, v.z) ?? v.y, pitch: v.pitch, roll: v.roll, surface: v.surfaceName, airborne: v.airborne });
    if (prog >= len - 3) break;
  }
  let speedDrop = 0, yJerk = 0, gJerk = 0, dpitch = 0, droll = 0, minSpeed = Infinity, nonPavement = 0, airborne = 0;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]; if (f.surface !== 'pavement') nonPavement++; if (f.airborne) airborne++; minSpeed = Math.min(minSpeed, f.speed);
    if (i > 0) { const p = frames[i - 1]; speedDrop = Math.max(speedDrop, p.speed - f.speed); dpitch = Math.max(dpitch, Math.abs(f.pitch - p.pitch)); droll = Math.max(droll, Math.abs(f.roll - p.roll)); }
    if (i > 1) { yJerk = Math.max(yJerk, Math.abs((f.y - frames[i - 1].y) - (frames[i - 1].y - frames[i - 2].y))); gJerk = Math.max(gJerk, Math.abs((f.g - frames[i - 1].g) - (frames[i - 1].g - frames[i - 2].g))); }
  }
  return { finished: prog >= len - 3, count: frames.length, minSpeed, speedDrop, yJerk, gJerk, dpitch, droll, nonPavement, airborne };
}

function checkMetrics(label, m, lim) {
  const bad = [];
  if (!m.finished || m.count < 30) bad.push(`incomplete(${m.count})`);
  if (m.nonPavement) bad.push(`nonPavement=${m.nonPavement}`);
  if (m.airborne) bad.push(`airborne=${m.airborne}`);
  if (m.minSpeed < CRUISE - 1.5) bad.push(`minSpeed=${m.minSpeed.toFixed(2)}`);
  for (const k of ['speedDrop', 'yJerk', 'gJerk', 'dpitch', 'droll']) if (m[k] > lim[k]) bad.push(`${k}=${m[k].toFixed(4)}>${lim[k].toFixed(4)}`);
  return bad.length ? `${label}: ${bad.join(', ')}` : null;
}

const maxOf = list => Object.fromEntries(['speedDrop', 'yJerk', 'gJerk', 'dpitch', 'droll'].map(k => [k, Math.max(...list.map(m => m[k]))]));
const fmt = m => ['speedDrop', 'yJerk', 'gJerk', 'dpitch', 'droll'].map(k => `${k}=${m[k].toFixed(4)}`).join(', ');
const makeTaperPieces = (x0, len, w0, w1, id0) => Array.from({ length: 7 }, (_, i) => ({
  id: id0 + i, name: 'Reeves Street', kind: 1, bridge: false, pavement: 'lane-paint',
  halfWidth: w0 + (w1 - w0) * (i + 1) / 8, taper: [Math.round((w0 + (w1 - w0) * i / 7) * 1e4) / 1e4, Math.round((w0 + (w1 - w0) * (i + 1) / 7) * 1e4) / 1e4],
  pts: [[x0 + len * i / 7, 128], [x0 + len * (i + 1) / 7, 128]],
}));

async function buildSynthetic(roads, slope, stepX = null, stepM = 0, strip = null) {
  const manifest = {
    origin: [0, 256], size: 65536, tile: 256, village: [128, 128], mid: [0, 0, 256, 256], seaFloor: -10,
    height: { scale: 0.01, offset: -10 }, canopy: { scale: 0.2 }, cover: { file: 'c.png', xmin: 0, ymin: 0, xmax: 256, ymax: 256, res: 5 },
    levels: { '8': ['0_0'] }, roads: { file: 'roads.json', levels: { '8': ['0_0'] }, encoding: { distance: 0.1, halfWidth: 0.05, signed: true, zero: 128 } },
  };
  const hPx = makeHeightTile(slope, stepX, stepM), rPx = rasterField(roads, 0, 256, strip);
  globalThis.fetch = async p => new Response(p.endsWith('.r.png') ? 'r' : 'h');
  globalThis.createImageBitmap = async b => ({ pixels: (await b.text()) === 'r' ? rPx : hPx, width: 257, height: 257, close() {} });
  globalThis.OffscreenCanvas = class { getContext() { let bmp; return { drawImage(b) { bmp = b; }, getImageData() { return { data: bmp.pixels }; } }; } };
  const terrain = new Terrain(manifest, '/mem', {}, 1.0, -0.2); terrain.low = true; await terrain.loadNow(8, 0, 0);
  return { terrain, roads: new Roads({ roads }, manifest.village, terrain) };
}

const oldTex = THREE.TextureLoader.prototype.load, origRandom = Math.random;
THREE.TextureLoader.prototype.load = () => new THREE.Texture();
const resetRng = () => { let s = 0x1931; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

try {
  // 1. Smooth 1.0% road baseline (both ways, centre and 1.8 m right).
  // Highway (kind 1) has deterministic procedural potholes (defects.ts, 17% of 3 m cells, 5-14 cm deep),
  // setting the non-zero baseline for speedDrop, yJerk, dpitch and droll on a flat plane.
  // Ground height second difference (gJerk) is immune to potholes (0.0000 m on the plane) and catches a 5 cm step (>= 0.0089 m).
  const smoothWorld = await buildSynthetic([{ id: 1, name: 'Smooth St', kind: 1, halfWidth: 3.6, bridge: false, pts: [[10, 128], [246, 128]] }], SLOPE);
  const smoothRuns = [];
  for (const pts of [[[-110, 0], [110, 0]], [[110, 0], [-110, 0]]]) for (const off of [0, 1.8]) {
    resetRng(); smoothRuns.push(drivePath(smoothWorld.terrain, smoothWorld.roads, pts, off, 50, 170));
  }
  const base = maxOf(smoothRuns);
  // Limits = smooth baseline + margin (speedDrop +0.05 m/s, yJerk +0.010 m, gJerk +0.008 m, dpitch/droll +0.004 rad).
  const limits = { speedDrop: base.speedDrop + 0.05, yJerk: base.yJerk + 0.010, gJerk: base.gJerk + 0.008, dpitch: base.dpitch + 0.004, droll: base.droll + 0.004 };
  console.log(`INFO smooth 1.0% baseline: ${fmt(base)}`);

  // 2. Made-up tapered road (40 m west taper + 70 m base + 26 m east taper) and two failure controls.
  const taperRoads = [
    { id: 1, name: 'Reeves Street', kind: 1, halfWidth: 3.6, bridge: false, pts: [[10, 128], [50, 128]] },
    ...makeTaperPieces(50, 40, 3.6, 7.55, 2),
    { id: 9, name: 'Reeves Street', kind: 1, halfWidth: 7.55, bridge: false, pavement: 'lane-paint', pts: [[90, 128], [160, 128]] },
    ...makeTaperPieces(160, 26, 7.55, 3.6, 10),
    { id: 17, name: 'Reeves Street', kind: 1, halfWidth: 3.6, bridge: false, pts: [[186, 128], [246, 128]] },
  ];
  const taperWorld = await buildSynthetic(taperRoads, SLOPE), synthResults = [];
  for (const [name, pts, w0, w1] of [['west-eb', [[-110, 0], [10, 0]], 27, 77], ['west-wb', [[10, 0], [-110, 0]], 43, 93], ['east-eb', [[0, 0], [110, 0]], 27, 63], ['east-wb', [[110, 0], [0, 0]], 47, 83]]) {
    for (const off of [0, 1.8]) {
      resetRng(); const m = drivePath(taperWorld.terrain, taperWorld.roads, pts, off, w0, w1);
      synthResults.push(m); assert.equal(checkMetrics(`synth-${name}-off${off}`, m, limits), null);
    }
  }
  console.log(`PASS synthetic tapers (8 runs @ 50 km/h): 100% pavement, max ${fmt(maxOf(synthResults))}`);

  const stepWorld = await buildSynthetic(taperRoads, SLOPE, 70, 0.05); resetRng();
  const stepErr = checkMetrics('injected-5cm-step', drivePath(stepWorld.terrain, stepWorld.roads, [[-110, 0], [10, 0]], 0, 27, 77), limits);
  assert.ok(stepErr !== null, 'Negative control failed: 5 cm step passed');
  console.log(`PASS negative control (5 cm step caught): ${stepErr}`);

  const stripWorld = await buildSynthetic(taperRoads, SLOPE, null, 0, { x0: 69, x1: 71, kind: 3 }); resetRng();
  const stripM = drivePath(stripWorld.terrain, stripWorld.roads, [[-110, 0], [10, 0]], 1.8, 27, 77);
  const stripErr = checkMetrics('injected-gravel-strip', stripM, limits);
  assert.ok(stripErr !== null && stripM.nonPavement > 0, 'Negative control failed: gravel strip passed');
  console.log(`PASS negative control (surface strip caught): ${stripErr}`);

  // 3. Real data/baked/areas/pointtupper when present.
  const ptDir = resolve(ROOT, 'data/baked/areas/pointtupper');
  if (existsSync(`${ptDir}/manifest.json`)) {
    const manifest = JSON.parse(readFileSync(`${ptDir}/manifest.json`, 'utf8')), rawRoads = JSON.parse(readFileSync(`${ptDir}/roads.json`, 'utf8'));
    globalThis.fetch = async p => new Response(readFileSync(p));
    globalThis.createImageBitmap = async b => decodePng(Buffer.from(await b.arrayBuffer()));
    globalThis.OffscreenCanvas = class { getContext() { let bmp; return { drawImage(b) { bmp = b; }, getImageData() { return { data: bmp.pixels }; } }; } };
    const terrain = new Terrain(manifest, ptDir, {}, 1.5, -0.2); terrain.low = true;
    const roads = new Roads(rawRoads, manifest.village, terrain), byId = new Map(roads.roads.map(r => [r.id, r]));
    const r236 = byId.get(236), r1530 = byId.get(1530), r238 = byId.get(238);
    const westT = Array.from({ length: 7 }, (_, i) => byId.get(1523 + i)), eastT = Array.from({ length: 7 }, (_, i) => byId.get(1531 + i));
    assert.ok(r236 && r1530 && r238 && westT.every(Boolean) && eastT.every(Boolean), 'Missing Reeves Street pieces');
    const size = manifest.size / 256, tiles = new Set();
    for (const r of [r236, ...westT, r1530, ...eastT, r238]) for (const [wx, wz] of r.pts) {
      const ci = Math.floor((wx + manifest.village[0] - manifest.origin[0]) / size), cj = Math.floor((manifest.origin[1] - (manifest.village[1] - wz)) / size);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) tiles.add(`${ci + di}_${cj + dj}`);
    }
    for (const name of tiles) if (manifest.levels['8']?.includes(name)) { const [i, j] = name.split('_').map(Number); await terrain.loadNow(8, i, j); }
    const polyLen = pts => pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
    const clip = (pts, maxM, fromEnd) => { const src = fromEnd ? [...pts].reverse() : pts, out = [src[0]]; let acc = 0; for (let i = 1; i < src.length && acc < maxM; i++) { acc += Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]); out.push(src[i]); } return fromEnd ? out.reverse() : out; };
    const wPre = clip(r236.pts, 60, true), wPost = clip(r1530.pts, 60, false), wChain = [...wPre, ...westT.map(r => r.pts[1]), ...wPost.slice(1)];
    const wA = polyLen(wPre), wT = westT.reduce((a, r) => a + polyLen(r.pts), 0), wTot = polyLen(wChain);
    const ePre = clip(r1530.pts, 60, true), r238P = Math.hypot(r238.pts[0][0] - eastT[6].pts[1][0], r238.pts[0][1] - eastT[6].pts[1][1]) < 1 ? r238.pts : [...r238.pts].reverse();
    const eChain = [...ePre, ...eastT.map(r => r.pts[1]), ...r238P.slice(1)];
    const eA = polyLen(ePre), eT = eastT.reduce((a, r) => a + polyLen(r.pts), 0), eTot = polyLen(eChain);
    const realResults = [];
    for (const [name, pts, w0, w1] of [['west-eb', wChain, wA - 5, wA + wT + 5], ['west-wb', [...wChain].reverse(), wTot - (wA + wT) - 5, wTot - wA + 5], ['east-eb', eChain, eA - 5, eA + eT + 5], ['east-wb', [...eChain].reverse(), eTot - (eA + eT) - 5, eTot - eA + 5]]) {
      for (const off of [0, 1.8]) {
        resetRng(); const m = drivePath(terrain, roads, pts, off, w0, w1);
        realResults.push(m); assert.equal(checkMetrics(`real-${name}-off${off}`, m, limits), null);
      }
    }
    const state = rawRoads.roads.find(r => r.id === 1523)?.taper ? 'tapered' : 'live-stepped';
    console.log(`PASS real pointtupper (${state}, 8 runs @ 50 km/h): 100% pavement, max ${fmt(maxOf(realResults))}`);
  } else {
    console.log('SKIP real pointtupper driving check: data/baked/areas/pointtupper/manifest.json not present');
  }

  // 4. Taper asphalt edge check: mirror TERRAIN_FRAG road-width rule directly from web/src/shaders.ts.
  assert.equal(taperWorld.terrain.tiles.get('8/0_0')?.mesh?.material?.defines?.ROAD_PAVEMENT, 1, 'taper tile needs ROAD_PAVEMENT');
  const compileRoadEdge = src => {
    const i0 = src.indexOf('float sa ='), i1 = src.indexOf('float onRoad = 0.0;'), keep = [true], lines = [];
    assert.ok(i0 > 0 && i1 > i0, 'TERRAIN_FRAG road block not found');
    for (const line of src.slice(i0, i1).split('\n')) {
      const t = line.replace(/\/\/.*/, '').trim();
      if (t.startsWith('#if')) keep.push(keep.at(-1) && (t.startsWith('#ifndef ') ? t.slice(8).trim() !== 'ROAD_PAVEMENT' : /\bROAD_PAVEMENT\b/.test(t) && !t.includes('!')));
      else if (t === '#else') keep[keep.length - 1] = keep[keep.length - 2] && !keep[keep.length - 1];
      else if (t === '#endif') keep.pop();
      else if (keep.at(-1)) lines.push(line);
    }
    // A GLSL vector assignment copies its value. Width edits must leave the four cached samples alone.
    const js = lines.join('\n').replace(/vec4 rk = ([^;]+);/, 'vec4 rk = { ...($1) };').replace(/\b(?:float|bool|int|vec[234])\s+/g, 'let ').replace(/\bint\(/g, 'toInt(');
    const mod = (x, y) => x - y * Math.floor(x / y), mix = (a, b, t) => a + (b - a) * t, step = (e, x) => (x < e ? 0 : 1);
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), toInt = v => Math.trunc(Number(v));
    const roadCode = b => { const f = Math.floor(b * 255 + 0.5), k = mod(f, 16); return k > 2.5 && k < 4.5 && f >= 128 ? f - 128 : f; };
    const fn = new Function('qa', 'qb', 'qc', 'qd', 'rw', 'roadZero', 'texel', 'mod', 'mix', 'step', 'clamp', 'floor', 'abs', 'min', 'max', 'sqrt', 'roadCode', 'toInt', 'float', js + '\nreturn { rdist, rhalf, oneRoad };');
    return (qa, qb, qc, qd, rw, texel) => fn(qa, qb, qc, qd, rw, 128 / 255, texel, mod, mix, step, clamp, Math.floor, Math.abs, Math.min, Math.max, Math.sqrt, roadCode, toInt, Number);
  };
  const walkEdge = (evalRoad, mpp, refine = false) => {
    const ang = -47 * Math.PI / 180, ux = Math.cos(ang), uy = Math.sin(ang), x0 = 80, y0 = 150, L = 40, w0 = 3.6, w1 = 7.55, y1 = 256 * mpp;
    const pieces = Array.from({ length: 7 }, (_, i) => ({
      kind: 1, pavement: 'lane-paint', halfWidth: w0 + (w1 - w0) * (i + 1) / 8,
      taper: [Math.round((w0 + (w1 - w0) * i / 7) * 1e4) / 1e4, Math.round((w0 + (w1 - w0) * (i + 1) / 7) * 1e4) / 1e4],
      pts: [[x0 + ux * L * i / 7, y0 + uy * L * i / 7], [x0 + ux * L * (i + 1) / 7, y0 + uy * L * (i + 1) / 7]],
    }));
    const grid = rasterField(pieces, 0, y1, null, mpp);
    const raw = (ix, iy) => { const k = (iy * 257 + ix) * 4; return { r: grid[k] / 255, g: grid[k + 1] / 255, b: grid[k + 2] / 255, a: grid[k + 3] / 255 }; };
    const cells = new Map();
    let maxErr = 0, maxJump = 0;
    for (const side of [-1, 1]) for (let i = 0, prev = null; i <= 800; i++) {
      const s = i * 0.05, cx = x0 + ux * s, cy = y0 + uy * s; let lo = 2, hi = 10;
      for (let it = 0; it < 22; it++) {
        const mid = (lo + hi) * 0.5, rfx = (cx - side * uy * mid) / mpp, rfy = (y1 - (cy + side * ux * mid)) / mpp;
        const r0x = Math.min(Math.floor(rfx), 255), r0y = Math.min(Math.floor(rfy), 255);
        const key = r0y * 257 + r0x;
        if (!cells.has(key)) cells.set(key, refine ? cell(raw, r0x, r0y, mpp)
          : [raw(r0x, r0y), raw(r0x + 1, r0y), raw(r0x, r0y + 1), raw(r0x + 1, r0y + 1)]);
        const { rdist, rhalf } = evalRoad(...cells.get(key), { x: rfx - r0x, y: rfy - r0y }, mpp);
        if (rdist < rhalf) lo = mid; else hi = mid;
      }
      const edge = (lo + hi) * 0.5;
      maxErr = Math.max(maxErr, Math.abs(edge - (w0 + (w1 - w0) * s / L)));
      if (prev !== null) maxJump = Math.max(maxJump, Math.abs(edge - prev));
      prev = edge;
    }
    return { maxErr, maxJump };
  };
  const evalShader = compileRoadEdge(TERRAIN_FRAG), q = (g, b) => ({ r: 168 / 255, g: g / 255, b: b / 255, a: 1 });
  // Run the corner fit from the shader. Opposite neighbours come from
  // the texture. The other two are already in the bilinear cell.
  const body = TERRAIN_FRAG.match(/float roadCorner\([^)]*\) \{([\s\S]*?)\n\}/)[1]
    .replace(/\b(?:float|vec4) /g, 'let ')
    .replace(/texelFetch\(tRoad, at \+ ivec2\(([^)]+)\), 0\)/g, 'sample($1)');
  const corner = new Function('q', 'x', 'y', 'at', 'dx', 'dy', 'sample', 'abs', 'max', 'floor', 'mod', body);
  const prelude = TERRAIN_FRAG.slice(TERRAIN_FRAG.indexOf('if (roadZero > 0.0 && texel <= 2.0'), TERRAIN_FRAG.indexOf('  // A sample with no road'))
    .replace(/\b(?:float|vec4) /g, 'let ').replace(/ri \+ ivec2\(/g, 'offset(');
  const runCell = new Function('qa', 'qb', 'qc', 'qd', 'ri', 'roadZero', 'texel', 'floor', 'mod', 'vec4', 'offset', 'roadCorner',
    prelude + '\nreturn [qa, qb, qc, qd];');
  function cell(sample, x, y, mpp = 1, zero = 128) {
    const offset = (i, j) => ({ x: x + i, y: y + j });
    const fit = (q, a, b, at, dx, dy) => corner(q, a, b, at, dx, dy, (i, j) => sample(at.x + i, at.y + j), Math.abs, Math.max, Math.floor, (a, b) => a % b);
    return runCell(sample(x, y), sample(x + 1, y), sample(x, y + 1), sample(x + 1, y + 1),
      { x, y }, zero / 255, mpp, Math.floor, (a, b) => a % b, (x, y, z, w) => ({ x, y, z, w }), offset, fit);
  }
  for (const mpp of [1, 2]) {
    let before = 0, after = 0;
    for (const angle of [0.1, 0.27, 0.53, 0.89, 1.17]) {
      const distance = (x, y) => mpp * ((x - 128) * Math.sin(angle) - (y - 128) * Math.cos(angle));
      const field = (x, y) => ({ ...q(72, 1), r: (128 + Math.round(10 * distance(x, y))) / 255 });
      for (let s = -80; s <= 80; s++) for (const offset of [-3.6, -.115, .115, 3.33]) {
        const x = Math.round(128 + s * Math.cos(angle) + offset * Math.sin(angle) / mpp);
        const y = Math.round(128 + s * Math.sin(angle) - offset * Math.cos(angle) / mpp);
        const value = cell(field, x, y, mpp)[0].r;
        assert.ok(Math.abs(value - cell(field, x - 1, y - 1, mpp)[3].r) < 1e-9, 'adjacent cells share the same corner');
        assert.ok(Math.abs(value - field(x, y).r) * 25.5 <= .04001, 'within half a distance step');
        before += ((field(x, y).r * 255 - 128) / 10 - distance(x, y)) ** 2;
        after += ((value * 255 - 128) / 10 - distance(x, y)) ** 2;
      }
    }
    assert.ok(after < before * .55, 'reduce centre and edge rounding error at ' + mpp + ' m');
    const sample = (r, g) => ({ ...q(g, 1), r: r / 255 });
    const left = sample(128 - 5 * mpp, 72), right = sample(128 + 5 * mpp, 73);
    const step = evalShader(left, right, left, right, { x: .5, y: .5 }, mpp);
    assert.ok(step.oneRoad && step.rdist < 1e-6 && Math.abs(step.rhalf - 3.625) < 1e-6, 'one width step keeps both yellows');
    const seam = evalShader(sample(103, 72), sample(153, 73), sample(103, 72), sample(153, 73), { x: .5, y: .5 }, mpp);
    assert.ok(!seam.oneRoad && seam.rdist > 2, 'no false centre between adjacent roads');
  }
  const flat = (x, y) => ({ ...q(72, 1), r: (128 + (x === 11 ? 1 : 0)) / 255 });
  for (const [x, y, i] of [[0, 10, 0], [255, 10, 1], [10, 0, 0], [10, 255, 2]]) {
    assert.equal(cell(flat, x, y)[i].r, 128 / 255, 'shared tile border stays exact');
  }
  assert.equal(cell(flat, 10, 10, 4)[0].r, 128 / 255, 'coarse tile');
  assert.equal(cell(flat, 10, 10, 1, 0)[0].r, 128 / 255, 'unsigned tile');
  for (const flags of [3, 4, 17, 81]) {
    const offRoad = (x, y) => ({ ...flat(x, y), b: flags / 255 });
    assert.equal(cell(offRoad, 10, 10)[0].r, 128 / 255, 'leave tracks and bridge samples alone');
  }
  const mixed = (x, y) => x === 9 ? { ...flat(x, y), b: 3 / 255 } : flat(x, y);
  assert.equal(cell(mixed, 10, 10)[0].r, flat(10, 10).r, 'no fit through a junction');
  const diagonal = (x, y) => x === 11 && y === 11 ? q(72, 3) : flat(x, y);
  assert.equal(cell(diagonal, 10, 10)[0].r, cell(diagonal, 9, 9)[3].r, 'a different diagonal must not split a corner');
  const evalNearest = (qa, qb, qc, qd, rw) => {
    const s = p => (p.b > 0 ? (p.r - 128 / 255) * 25.5 : 13);
    return { rdist: (Math.abs(s(qa)) * (1 - rw.x) + Math.abs(s(qb)) * rw.x) * (1 - rw.y) + (Math.abs(s(qc)) * (1 - rw.x) + Math.abs(s(qd)) * rw.x) * rw.y, rhalf: (rw.x < 0.5 ? (rw.y < 0.5 ? qa : qc) : (rw.y < 0.5 ? qb : qd)).g * 12.75 };
  };
  for (const [label, bs] of [['plain-hwy', [1, 1, 1, 1]], ['double-yellow', [66, 66, 66, 66]], ['gravel', [3, 3, 3, 3]], ['mixed-b', [65, 1, 65, 65]], ['mixed-c', [65, 65, 1, 65]], ['mixed-flag', [65, 65, 65, 1]], ['mixed-bridge', [65, 65, 65, 81]]])
    assert.ok(Math.abs(evalShader(q(72, bs[0]), q(100, bs[1]), q(120, bs[2]), q(150, bs[3]), { x: 0.3, y: 0.4 }, 1).rhalf - 3.6) < 1e-6, `${label} must stay nearest`);
  for (const mpp of [1, 2]) {
    const near = walkEdge(evalNearest, mpp), cur = walkEdge(evalShader, mpp, true);
    assert.ok(near.maxErr > 0.06 || near.maxJump > 0.03, `nearest-sample control must fail at ${mpp} m/sample`);
    assert.ok(cur.maxErr <= 0.06 && cur.maxJump <= 0.03, `TERRAIN_FRAG taper edge at ${mpp} m/sample: err=${cur.maxErr.toFixed(4)} jump=${cur.maxJump.toFixed(4)}`);
    console.log(`PASS shader taper edge (${mpp} m/sample): err=${cur.maxErr.toFixed(4)} m, jump=${cur.maxJump.toFixed(4)} m (nearest caught: err=${near.maxErr.toFixed(4)}, jump=${near.maxJump.toFixed(4)})`);
  }
  const gotBlend = evalShader(q(72, 65), q(100, 65), q(120, 65), q(150, 65), { x: 0.3, y: 0.4 }, 1).rhalf;
  assert.ok(Math.abs(gotBlend - ((72 * 0.7 + 100 * 0.3) * 0.6 + (120 * 0.7 + 150 * 0.3) * 0.4) * 0.05) < 1e-6, `lane-paint blend mismatch: ${gotBlend.toFixed(4)}`);
} finally {
  Math.random = origRandom;
  THREE.TextureLoader.prototype.load = oldTex;
}
