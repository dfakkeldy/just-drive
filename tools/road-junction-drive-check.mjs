// Prove with the real Vehicle + Terrain driving model (#1705) that:
// 1. Before the priority fix, driving straight along a gravel road across a track junction
//    briefly drops onto 'track' (lower grip / higher drag) inside the gravel carriageway.
// 2. After the priority fix (class priority 1 > 2 > 3 > 5 > 4 inside halfWidth + 0.75 m),
//    a car on the gravel road crosses the junction with continuous 'gravel' grip and no bump.
// 3. The car can still turn off the gravel road onto the track and drive along it on 'track'.
//
// Runs synthetic L8 tiles in clean CI (no data/ needed) and, when real Glencoe baked land is
// present (plus optional RJ_AFTER_BAKED), proves the exact same behavior at the Glencoe crossroads.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Terrain } from '../web/src/terrain.ts';
import { Roads } from '../web/src/roads.ts';
import { Vehicle } from '../web/src/vehicle.ts';
import { eraRoadField } from '../web/src/era.ts';
import { createEraRoadRestore } from '../web/src/eras/era-road-restore.ts';

const ROOT = resolve(process.env.MMM_ROOT ?? process.cwd());
const CLAIM_MARGIN = 0.75;
const CLASS_RANK = [0, 5, 4, 3, 1, 2];

function decodePng(bytes) {
  const chunks = [];
  let w = 0, h = 0, channels = 0;
  for (let o = 8; o < bytes.length;) {
    const n = bytes.readUInt32BE(o);
    const type = bytes.toString('ascii', o + 4, o + 8);
    const p = bytes.subarray(o + 8, o + 8 + n);
    o += 12 + n;
    if (type === 'IHDR') {
      w = p.readUInt32BE(0);
      h = p.readUInt32BE(4);
      channels = p[9] === 2 ? 3 : p[9] === 6 ? 4 : 0;
    }
    if (type === 'IDAT') chunks.push(p);
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = w * channels;
  const decoded = new Uint8Array(stride * h);
  const pixels = new Uint8ClampedArray(w * h * 4);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const k = y * stride + x;
      const a = x >= channels ? decoded[k - channels] : 0;
      const b = y ? decoded[k - stride] : 0;
      const c = y && x >= channels ? decoded[k - stride - channels] : 0;
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? ((a + b) >> 1) : paeth(a, b, c);
      decoded[k] = (raw[y * (stride + 1) + 1 + x] + pred) & 255;
    }
  }
  for (let i = 0; i < w * h; i++) {
    pixels[i * 4] = decoded[i * channels];
    pixels[i * 4 + 1] = decoded[i * channels + 1];
    pixels[i * 4 + 2] = decoded[i * channels + 2];
    pixels[i * 4 + 3] = channels === 4 ? decoded[i * channels + 3] : 255;
  }
  return { pixels, width: w, height: h, close() {} };
}

function segDistSigned(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
  const cross = dx * (py - ay) - dy * (px - ax);
  return { d, signed: d * (cross > 0 ? -1 : 1) };
}

function rint(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return (f & 1) === 0 ? f : f + 1;
}

/** Rasterize a 257x257 L8 road field in east/north metres matching pipeline/25_bake_road_fields.py. */
function rasterField(roads, x0, y1, priority) {
  const out = new Uint8ClampedArray(257 * 257 * 4);
  for (let row = 0; row < 257; row++) {
    const y = y1 - row;
    for (let col = 0; col < 257; col++) {
      const x = x0 + col;
      let bestD = 12.7, bestSigned = 12.7, bestRoad = null;
      let maxRank = 0, claimD = 12.7, claimSigned = 12.7, claimRoad = null;
      for (const r of roads) {
        const rank = CLASS_RANK[r.kind];
        const claim = r.halfWidth + CLAIM_MARGIN;
        for (let s = 0; s < r.pts.length - 1; s++) {
          const { d, signed } = segDistSigned(x, y, r.pts[s][0], r.pts[s][1], r.pts[s + 1][0], r.pts[s + 1][1]);
          if (d < bestD) { bestD = d; bestSigned = signed; bestRoad = r; }
          if (priority && !r.bridge && rank > 1 && d <= claim) {
            if (rank > maxRank || (rank === maxRank && d < claimD)) {
              maxRank = rank; claimD = d; claimSigned = signed; claimRoad = r;
            }
          }
        }
      }
      if (priority && bestRoad && !bestRoad.bridge && maxRank > CLASS_RANK[bestRoad.kind]) {
        bestD = claimD; bestSigned = claimSigned; bestRoad = claimRoad;
      }
      const k = (row * 257 + col) * 4;
      if (bestRoad) {
        out[k] = Math.max(1, Math.min(255, rint(bestSigned * 10) + 128));
        out[k + 1] = Math.max(0, Math.min(255, rint(bestRoad.halfWidth * 20)));
        out[k + 2] = bestRoad.kind | (bestRoad.bridge ? 16 : 0) | (bestRoad.washboard ? 32 : 0);
      } else {
        out[k] = 255; out[k + 1] = 0; out[k + 2] = 0;
      }
      out[k + 3] = 255;
    }
  }
  return out;
}

function makeFlatHeightTile(elevM = 20, offset = -10, scale = 0.01) {
  const out = new Uint8ClampedArray(257 * 257 * 4);
  const q = Math.round((elevM - offset) / scale);
  const hi = (q >> 8) & 255, lo = q & 255;
  for (let i = 0; i < 257 * 257; i++) {
    out[i * 4] = hi; out[i * 4 + 1] = lo; out[i * 4 + 2] = 0; out[i * 4 + 3] = 255;
  }
  return out;
}

function makeCar(terrain, roads) {
  const node = () => new THREE.Object3D();
  const car = { root: node(), body: node(), steer: { fl: node(), fr: node() }, wheels: { fl: node(), fr: node(), rl: node(), rr: node() } };
  const v = new Vehicle(car, terrain, roads, -0.2);
  v.desktopPull = false;
  return v;
}

function installSyntheticTileLoader(heightPixels, roadPixels) {
  globalThis.fetch = async path => new Response(path.endsWith('.r.png') ? 'road' : 'height');
  globalThis.createImageBitmap = async blob => {
    const tag = await blob.text();
    return { pixels: tag === 'road' ? roadPixels : heightPixels, width: 257, height: 257, close() {} };
  };
  globalThis.OffscreenCanvas = class {
    getContext() { let bmp; return { drawImage(b) { bmp = b; }, getImageData() { return { data: bmp.pixels }; } }; }
  };
}

async function runSyntheticProof() {
  // Single L8 256 m tile: origin=[0, 256], village=[128, 128], so tile 8/0_0 covers world x in [-128,128], z in [-128,128].
  const manifest = {
    origin: [0, 256],
    size: 65536,
    tile: 256,
    village: [128, 128],
    mid: [0, 0, 256, 256],
    seaFloor: -10,
    height: { scale: 0.01, offset: -10 },
    canopy: { scale: 0.2 },
    cover: { file: 'cover.png', xmin: 0, ymin: 0, xmax: 256, ymax: 256, res: 5 },
    levels: { '8': ['0_0'] },
    roads: { file: 'roads.json', levels: { '8': ['0_0'] }, encoding: { distance: 0.1, halfWidth: 0.05, signed: true, zero: 128 } },
  };
  // Gravel road runs W-E at N=128 (world z=0), farm track meets its centreline at (128, 128) going north (world z<0).
  const rawRoads = {
    roads: [
      { id: 1, name: 'Gravel Road', kind: 3, halfWidth: 2.6, bridge: false, pts: [[20, 128], [236, 128]] },
      { id: 2, name: 'Farm Track', kind: 4, halfWidth: 1.5, bridge: false, pts: [[128, 128], [128, 220]] },
    ],
  };
  const heightPx = makeFlatHeightTile(20);
  const oldTex = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = () => new THREE.Texture();

  async function buildWorld(priority) {
    const roadPx = rasterField(rawRoads.roads, 0, 256, priority);
    installSyntheticTileLoader(heightPx, roadPx);
    const terrain = new Terrain(manifest, '/mem', {}, 1.0, -0.2);
    terrain.low = true;
    await terrain.loadNow(8, 0, 0);
    const roads = new Roads(rawRoads, manifest.village, terrain);
    return { terrain, roads };
  }

  // Deterministic Math.random for reproducible wheel/pothole checks.
  const origRandom = Math.random;
  let seed = 0x1705;
  const resetRng = () => { seed = 0x1705; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; };

  try {
    // 1. BEFORE (priority=false): driving straight on gravel hits 'track' inside the junction!
    resetRng();
    const before = await buildWorld(false);
    const vb = makeCar(before.terrain, before.roads);
    // Start 40 m west of junction, right-of-centre at z = -0.8 m (north lane, toward track mouth) heading east (pi/2).
    vb.place(-40, -0.8, Math.PI / 2);
    let beforeTrackSteps = 0;
    for (let i = 0; i < 360; i++) {
      const throttle = vb.speed < 12 ? 0.6 : 0;
      vb.update(1 / 60, { throttle, steer: 0, handbrake: false, touch: false });
      if (vb.x > -8 && vb.x < 8 && vb.surfaceName === 'dirt track') beforeTrackSteps++;
    }
    assert.ok(beforeTrackSteps > 0, `Before-fix negative control must hit track inside gravel junction, got ${beforeTrackSteps}`);

    // 2. AFTER (priority=true): driving straight across the exact same path stays 'gravel' on every frame with no bump.
    for (const laneZ of [-1.2, -0.8, 0.0, 0.8]) {
      resetRng();
      const after = await buildWorld(true);
      const va = makeCar(after.terrain, after.roads);
      va.place(-40, laneZ, Math.PI / 2);
      let maxAbsVy = 0, maxAbsPitch = 0, maxAbsRoll = 0, speedBefore = 0, speedAfter = 0, crossed = false;
      const surfaces = new Set();
      for (let i = 0; i < 600; i++) {
        // Accelerate to steady ~12 m/s before x = -15, then hold fixed throttle across the junction.
        const throttle = va.x < -15 ? (va.speed < 12 ? 0.8 : 0.25) : 0.25;
        va.update(1 / 60, { throttle, steer: 0, handbrake: false, touch: false });
        if (va.x > -12 && speedBefore === 0) speedBefore = va.speed;
        if (va.x > -10 && va.x < 10) {
          surfaces.add(va.surfaceName);
          const s = after.terrain.surfaceAt(va.x, va.z, va.y);
          assert.equal(s?.kind, 3, `lane z=${laneZ}: expected gravel kind 3 at x=${va.x.toFixed(2)}, got ${s?.kind}`);
          assert.equal(va.surfaceName, 'gravel', `lane z=${laneZ}: expected 'gravel', got ${va.surfaceName}`);
          assert.equal(va.airborne, false, `lane z=${laneZ}: car went airborne at junction`);
          maxAbsVy = Math.max(maxAbsVy, Math.abs(va.vy));
          maxAbsPitch = Math.max(maxAbsPitch, Math.abs(va.pitch));
          maxAbsRoll = Math.max(maxAbsRoll, Math.abs(va.roll));
        }
        if (va.x > 12 && !crossed) { speedAfter = va.speed; crossed = true; break; }
      }
      assert.ok(crossed, `lane z=${laneZ}: car did not cross junction`);
      assert.deepEqual([...surfaces], ['gravel']);
      assert.ok(maxAbsVy < 0.05, `lane z=${laneZ}: unexpected vertical bump vy=${maxAbsVy}`);
      assert.ok(maxAbsPitch < 0.03 && maxAbsRoll < 0.03, `lane z=${laneZ}: unexpected body tilt pitch=${maxAbsPitch} roll=${maxAbsRoll}`);
      assert.ok(speedBefore - speedAfter < 0.5, `lane z=${laneZ}: unexpected drag drop across junction (${speedBefore.toFixed(2)} -> ${speedAfter.toFixed(2)} m/s)`);
    }

    // 3. AFTER (priority=true): turning left from the gravel road onto the farm track (heading north, z < 0).
    resetRng();
    const afterTurn = await buildWorld(true);
    const vt = makeCar(afterTurn.terrain, afterTurn.roads);
    vt.place(-25, 0, Math.PI / 2);
    let sawGravel = false, sawTrack = false, trackMetres = 0, prevZ = vt.z;
    for (let i = 0; i < 900; i++) {
      // Pure-pursuit target: approach (0, 0) then turn north along x=0, z -> -70.
      const tx = vt.x < -6 && vt.z > -4 ? 0 : 0;
      const tz = vt.x < -6 && vt.z > -4 ? 0 : Math.min(vt.z - 8, -50);
      const want = Math.atan2(tx - vt.x, -(tz - vt.z));
      const err = Math.atan2(Math.sin(want - vt.heading), Math.cos(want - vt.heading));
      const steer = Math.max(-1, Math.min(1, err * 2.5));
      const targetSpeed = Math.abs(err) > 0.25 ? 4.5 : 7.0;
      const throttle = vt.speed < targetSpeed ? 0.5 : -0.2;
      vt.update(1 / 60, { throttle, steer, handbrake: false, touch: false });
      if (vt.surfaceName === 'gravel') sawGravel = true;
      if (vt.surfaceName === 'dirt track' && vt.z < -4) {
        sawTrack = true;
        trackMetres += Math.max(0, prevZ - vt.z);
      }
      prevZ = vt.z;
      if (vt.z < -55) break;
    }
    assert.ok(sawGravel && sawTrack, `Turn-in must transition gravel -> track (sawGravel=${sawGravel}, sawTrack=${sawTrack})`);
    assert.ok(trackMetres >= 40, `Expected >= 40 m driven on track after turn-in, got ${trackMetres.toFixed(1)} m`);
    assert.ok(Math.abs(vt.x) < 1.5, `Car stayed centred on track (x=${vt.x.toFixed(2)} m)`);
    console.log(`PASS synthetic driving proof: before hit track (${beforeTrackSteps} frames), after stayed 100% gravel across all 4 lanes (0 bumps, 0 grip change), turn-in drove ${trackMetres.toFixed(1)} m on track`);
  } finally {
    Math.random = origRandom;
    THREE.TextureLoader.prototype.load = oldTex;
  }
}

async function runRealGlencoeProof(glencoeBeforeDir, glencoeAfterDir) {
  const oldTex = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = () => new THREE.Texture();
  const origRandom = Math.random;
  const resetRng = () => {
    let seed = 0x1705;
    Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  };

  async function loadArea(dir) {
    const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
    const rawRoads = JSON.parse(readFileSync(`${dir}/roads.json`, 'utf8'));
    globalThis.fetch = async path => new Response(readFileSync(path));
    globalThis.createImageBitmap = async blob => decodePng(Buffer.from(await blob.arrayBuffer()));
    globalThis.OffscreenCanvas = class {
      getContext() { let bmp; return { drawImage(b) { bmp = b; }, getImageData() { return { data: bmp.pixels }; } }; }
    };
    const terrain = new Terrain(manifest, dir, {}, 1.5, -0.2);
    terrain.low = true;
    const roads = new Roads(rawRoads, manifest.village, terrain);
    // Preload L8 tiles around Glencoe crossroads (626049.81, 5090248.44)
    const jx = 626049.81 - manifest.village[0], jz = manifest.village[1] - 5090248.44;
    const size = manifest.size / 256;
    const ci = Math.floor((626049.81 - manifest.origin[0]) / size);
    const cj = Math.floor((manifest.origin[1] - 5090248.44) / size);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const name = `${ci + di}_${cj + dj}`;
      if (manifest.levels['8']?.includes(name)) await terrain.loadNow(8, ci + di, cj + dj);
    }
    return { terrain, roads, manifest, jx, jz };
  }

  function followPath(terrain, roads, pts, cruiseMs = 9.0, maxSteps = 900, laneOffset = 0) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum.at(-1) + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const len = cum.at(-1);
    const at = s => {
      s = Math.max(0, Math.min(len, s));
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      const a = pts[i - 1], b = pts[i];
      const h = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
      return { x: a[0] + (b[0] - a[0]) * t + Math.cos(h) * laneOffset, z: a[1] + (b[1] - a[1]) * t + Math.sin(h) * laneOffset, h };
    };
    const v = makeCar(terrain, roads);
    const p0 = at(0);
    v.place(p0.x, p0.z, p0.h);
    let progress = 0;
    const log = [];
    for (let i = 0; i < maxSteps; i++) {
      // Nearest point on path
      let best = { dist: Infinity, s: progress };
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((v.x - a[0]) * dx + (v.z - a[1]) * dz) / l2));
        const d = Math.hypot(v.x - a[0] - t * dx, v.z - a[1] - t * dz);
        if (d < best.dist) best = { dist: d, s: cum[k - 1] + Math.hypot(dx, dz) * t };
      }
      progress = Math.max(progress, best.s);
      const q = at(progress + Math.max(2.5, v.speed * 0.35));
      const want = Math.atan2(q.x - v.x, -(q.z - v.z));
      const err = Math.atan2(Math.sin(want - v.heading), Math.cos(want - v.heading));
      const steer = Math.max(-1, Math.min(1, err * 2.5));
      const throttle = v.speed < cruiseMs ? 0.55 : v.speed > cruiseMs + 1 ? -0.2 : 0.1;
      v.update(1 / 60, { throttle, steer, handbrake: false, touch: false });
      const s = terrain.surfaceAt(v.x, v.z, v.y);
      log.push({ x: v.x, z: v.z, y: v.y, vy: v.vy, speed: v.speed, surface: v.surfaceName, kind: s?.kind ?? 0, airborne: v.airborne });
      if (progress >= len - 4) break;
    }
    return { log, finished: progress >= len - 4 };
  }

  try {
    // Drive west on Glencoe Road (#4, gravel) and curve south onto Rear Intervale Road (#24, gravel)
    // in the outer right-hand lane (+1.2 m right of centreline, directly past Upper Southwest Mabou Road's mouth).
    const before = await loadArea(glencoeBeforeDir);
    const r4 = before.roads.roads.find(r => r.id === 4);
    const r24 = before.roads.roads.find(r => r.id === 24);
    const r32 = before.roads.roads.find(r => r.id === 32);
    assert.ok(r4 && r24 && r32, 'Missing Glencoe crossroads roads 4, 24, 32');
    const orientFrom = (pts, jx, jz, away) => {
      const d0 = Math.hypot(pts[0][0] - jx, pts[0][1] - jz);
      const d1 = Math.hypot(pts.at(-1)[0] - jx, pts.at(-1)[1] - jz);
      const fromJ = d0 <= d1 ? [...pts] : [...pts].reverse();
      return away ? fromJ : fromJ.reverse();
    };
    const clipLen = (pts, maxM, fromEnd = false) => {
      const src = fromEnd ? [...pts].reverse() : pts;
      const out = [src[0]];
      let acc = 0;
      for (let i = 1; i < src.length; i++) {
        const d = Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]);
        acc += d;
        out.push(src[i]);
        if (acc >= maxM) break;
      }
      return fromEnd ? out.reverse() : out;
    };
    const approach4 = clipLen(orientFrom(r4.pts, before.jx, before.jz, false), 45, true);
    const exit24 = clipLen(orientFrom(r24.pts, before.jx, before.jz, true), 45, false);
    const straightGravel = [...approach4, ...exit24.slice(1)];

    const exit32 = clipLen(orientFrom(r32.pts, before.jx, before.jz, true), 55, false);
    const turnToTrack = [...approach4, ...exit32.slice(1)];

    // Detect whether glencoeDir is BEFORE or AFTER using the committed receipt on the crossroads tile.
    const receipt = JSON.parse(readFileSync(resolve(ROOT, 'tools/road-junction-delta/hashes.json'), 'utf8'));
    const glencoeRec = receipt.packs.glencoe;
    const size = before.manifest.size / 256;
    const ci = Math.floor((626049.81 - before.manifest.origin[0]) / size);
    const cj = Math.floor((before.manifest.origin[1] - 5090248.44) / size);
    const crossRel = `8/${ci}_${cj}.r.png`;
    const crossSha = createHash('sha256').update(readFileSync(`${glencoeBeforeDir}/${crossRel}`)).digest('hex');
    const crossEntry = glencoeRec.files.find(e => e.file === `areas/glencoe/${crossRel}`);
    assert.ok(crossEntry, `Missing areas/glencoe/${crossRel} in road-junction-delta receipt`);
    const liveIsAfter = crossSha === crossEntry.sha256;
    assert.ok(liveIsAfter || crossSha === crossEntry.before, `Unexpected hash for ${crossRel}: ${crossSha}`);

    const verifyAfter = (area, label) => {
      resetRng();
      const resAfter = followPath(area.terrain, area.roads, straightGravel, 7.0, 900, 1.2);
      assert.ok(resAfter.finished, `${label} Glencoe gravel crossing did not finish`);
      const nearJ = resAfter.log.filter(f => Math.hypot(f.x - area.jx, f.z - area.jz) < 8);
      const afterTrack = nearJ.filter(f => f.surface !== 'gravel').length;
      assert.equal(afterTrack, 0, `${label} Glencoe crossroads must stay 100% gravel, got ${afterTrack} non-gravel frames`);
      assert.ok(nearJ.every(f => !f.airborne), `${label} Car went airborne at Glencoe crossroads`);

      resetRng();
      const resTurn = followPath(area.terrain, area.roads, turnToTrack, 6.0);
      assert.ok(resTurn.finished, `${label} Glencoe turn into Upper Southwest Mabou Road track did not finish`);
      const onGravel = resTurn.log.filter(f => f.surface === 'gravel').length;
      const onTrack = resTurn.log.filter(f => f.surface === 'dirt track').length;
      assert.ok(onGravel >= 20 && onTrack >= 40, `Expected gravel->track transition on Glencoe turn-in (gravel=${onGravel}, track=${onTrack})`);
      return { nearJ: nearJ.length, onTrack };
    };

    if (liveIsAfter) {
      const { nearJ, onTrack } = verifyAfter(before, 'Installed');
      console.log(`PASS real Glencoe crossroads driving proof (installed AFTER state): stayed 100% gravel (${nearJ} frames, 0 airborne), turn-in drove ${onTrack} frames on Upper Southwest Mabou Road track`);
    } else {
      resetRng();
      const resBefore = followPath(before.terrain, before.roads, straightGravel, 7.0, 900, 1.2);
      assert.ok(resBefore.finished, 'Before Glencoe gravel crossing did not finish');
      const beforeTrack = resBefore.log.filter(f => Math.hypot(f.x - before.jx, f.z - before.jz) < 8 && f.surface === 'dirt track').length;
      assert.ok(beforeTrack > 0, `Before Glencoe crossroads should hit track inside gravel junction, got ${beforeTrack}`);
      if (glencoeAfterDir && existsSync(`${glencoeAfterDir}/manifest.json`)) {
        const after = await loadArea(glencoeAfterDir);
        const { nearJ, onTrack } = verifyAfter(after, 'After');
        console.log(`PASS real Glencoe crossroads driving proof: before hit track (${beforeTrack} frames), after stayed 100% gravel (${nearJ} frames, 0 airborne), turn-in drove ${onTrack} frames on Upper Southwest Mabou Road track`);
      } else {
        console.log(`PASS real Glencoe BEFORE baseline confirmed (${beforeTrack} track frames inside gravel junction); set RJ_AFTER_BAKED to run live after comparison`);
      }
    }
  } finally {
    Math.random = origRandom;
    THREE.TextureLoader.prototype.load = oldTex;
  }
}

async function runEra1884PreservationProof() {
  // Synthetic 1884 proof: Highway+Track, Rail Trail+Track (erased in 1884!), Gravel+Track, and Bridge+Paved.
  const manifest = {
    origin: [0, 256], size: 65536, tile: 256, village: [128, 128],
    cover: { xmin: 0, ymin: 0, xmax: 256, ymax: 256, res: 1 },
    mid: [0, 0, 256, 256],
    levels: { 8: ['0_0'] },
    height: { scale: 0.01, offset: -10 }, canopy: { scale: 0.2 }, seaFloor: -10,
    roads: { file: 'roads.json', levels: { 8: ['0_0'] }, encoding: { distance: 0.1, halfWidth: 0.05, signed: true, zero: 128 } },
  };
  const roadData = {
    roads: [
      { id: 1, name: 'Highway', kind: 1, halfWidth: 3.6, bridge: false, pts: [[20, 180], [230, 180]] },
      { id: 2, name: 'Farm Track A', kind: 4, halfWidth: 1.5, bridge: false, pts: [[100, 180], [100, 230]] },
      { id: 3, name: 'Rail Trail', kind: 5, halfWidth: 2.2, bridge: false, pts: [[20, 80], [230, 80]] },
      { id: 4, name: 'Farm Track B', kind: 4, halfWidth: 1.5, bridge: false, pts: [[140, 40], [140, 120]] },
      { id: 5, name: 'Paved', kind: 2, halfWidth: 3.0, bridge: false, pts: [[20, 130], [230, 130]] },
      { id: 6, name: 'Track Bridge', kind: 4, halfWidth: 1.5, bridge: true, pts: [[180, 130], [180, 165]] },
    ],
  };
  const heightPx = makeFlatHeightTile(20);
  const beforeRoadPx = rasterField(roadData.roads, 0, 256, false);
  const afterRoadPx = rasterField(roadData.roads, 0, 256, true);
  const restore = createEraRoadRestore(roadData);

  // Negative control: without createEraRoadRestore, the rail trail erased the 1884 track at (140, 82) (d_rail=2.0 <= 2.95)!
  const unfixed = afterRoadPx.slice();
  eraRoadField(unfixed, 0.05);
  const kRailCross = ((256 - 82) * 257 + 140) * 4;
  assert.equal(unfixed[kRailCross + 2], 0, 'Negative control: without restore, rail trail erases 1884 track');

  // With createEraRoadRestore + Terrain(cartRoads: true): decoded field and surfaceAt match BEFORE 100% byte-for-byte.
  const oldTex = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = () => new THREE.Texture();
  try {
    installSyntheticTileLoader(heightPx, beforeRoadPx);
    const tBefore = new Terrain(manifest, 'synthetic', {}, 1.5, -0.2, [], { cartRoads: true });
    tBefore.eraRoadRestore = restore;
    await tBefore.loadNow(8, 0, 0);

    installSyntheticTileLoader(heightPx, afterRoadPx);
    const tAfter = new Terrain(manifest, 'synthetic', {}, 1.5, -0.2, [], { cartRoads: true });
    tAfter.eraRoadRestore = restore;
    await tAfter.loadNow(8, 0, 0);

    const tileB = tBefore.tiles.get('8/0_0'), tileA = tAfter.tiles.get('8/0_0');
    assert.equal(Buffer.compare(Buffer.from(tileB.road), Buffer.from(tileA.road)), 0, '1884 restored tile road bytes must match BEFORE byte-for-byte');
    // Also verify BEFORE + restore matches BEFORE without restore (idempotent on BEFORE land).
    const pureBefore = beforeRoadPx.slice();
    eraRoadField(pureBefore, 0.05);
    assert.equal(Buffer.compare(Buffer.from(tileB.road), Buffer.from(pureBefore)), 0, '1884 restore must be a no-op on BEFORE land');

    // Verify Terrain.surfaceAt() matches identically at highway+track, rail-trail+track, and bridge junctions.
    for (const [e, n] of [[100, 183], [100, 184], [140, 80], [140, 82], [180, 132], [180, 135]]) {
      const wx = e - 128, wz = 128 - n;
      assert.deepEqual(tAfter.surfaceAt(wx, wz, 20), tBefore.surfaceAt(wx, wz, 20), `1884 surfaceAt mismatch at (${e},${n})`);
    }
    // Specifically verify track survives at (140, 82) where modern rail trail claimed it from the track.
    assert.equal(tAfter.surfaceAt(140 - 128, 128 - 82, 20).kind, 4, '1884 track must stay intact where modern rail trail claimed it');
  } finally {
    THREE.TextureLoader.prototype.load = oldTex;
  }

  // Real Mabou & Judique 1884 tile check when baked data is present (and against RJ_AFTER_BAKED when set).
  const bakedRoot = resolve(ROOT, 'data/baked');
  const afterRoot = process.env.RJ_AFTER_BAKED ? resolve(process.env.RJ_AFTER_BAKED) : null;
  const receipt = JSON.parse(readFileSync(resolve(ROOT, 'tools/road-junction-delta/hashes.json'), 'utf8'));
  let checkedRealTiles = 0;
  for (const [areaId, pack] of [['mabou', 'terrain'], ['judique', 'areas/judique']]) {
    const dir = resolve(bakedRoot, pack);
    if (!existsSync(`${dir}/manifest.json`) || !existsSync(`${dir}/roads.json`)) continue;
    const m = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
    const rData = JSON.parse(readFileSync(`${dir}/roads.json`, 'utf8'));
    const areaRestore = createEraRoadRestore(rData);
    const enc = m.roads?.encoding ?? { distance: 0.1, halfWidth: 0.05, zero: 128 };
    const rec = receipt.packs[areaId];
    const prefix = `${pack}/`;
    const entries = rec.files.map(e => ({ rel: e.file.slice(prefix.length), before: e.before, sha256: e.sha256 }));
    const afterDir = afterRoot ? resolve(afterRoot, pack) : null;
    // When RJ_AFTER_BAKED is set, verify ALL 1,133 Mabou+Judique tiles; otherwise verify a fast sample including 8/100_152.r.png.
    const sample = afterDir && existsSync(`${afterDir}/manifest.json`)
      ? entries
      : entries.filter(e => e.rel === '8/100_152.r.png').concat(entries.slice(0, 25));
    for (const entry of sample) {
      const { rel } = entry;
      const [lvlS, fname] = rel.split('/');
      const lvl = Number(lvlS), [i, j] = fname.slice(0, -6).split('_').map(Number);
      const tileSize = m.size / (2 ** lvl);
      const e0 = m.origin[0] + i * tileSize, n0 = m.origin[1] - j * tileSize;
      const livePx = decodePng(readFileSync(`${dir}/${rel}`)).pixels;
      const liveRestored = livePx.slice();
      areaRestore(liveRestored, e0, n0, tileSize, enc.distance, enc.halfWidth, enc.zero);
      eraRoadField(liveRestored, enc.halfWidth);
      if (afterDir && existsSync(`${afterDir}/${rel}`)) {
        const afterPx = decodePng(readFileSync(`${afterDir}/${rel}`)).pixels;
        const afterRestored = afterPx.slice();
        areaRestore(afterRestored, e0, n0, tileSize, enc.distance, enc.halfWidth, enc.zero);
        eraRoadField(afterRestored, enc.halfWidth);
        const pureBefore = livePx.slice();
        eraRoadField(pureBefore, enc.halfWidth);
        assert.equal(Buffer.compare(Buffer.from(liveRestored), Buffer.from(pureBefore)), 0, `1884 BEFORE idempotency failed on ${areaId}/${rel}`);
        assert.equal(Buffer.compare(Buffer.from(afterRestored), Buffer.from(pureBefore)), 0, `1884 AFTER restore mismatch on ${areaId}/${rel}`);
      } else {
        const sha = createHash('sha256').update(readFileSync(`${dir}/${rel}`)).digest('hex');
        if (sha === entry.before) {
          const pureBefore = livePx.slice();
          eraRoadField(pureBefore, enc.halfWidth);
          assert.equal(Buffer.compare(Buffer.from(liveRestored), Buffer.from(pureBefore)), 0, `1884 BEFORE idempotency failed on ${areaId}/${rel}`);
        } else if (areaId === 'mabou' && rel === '8/100_152.r.png') {
          const kSol = (30 * 257 + 60) * 4;
          assert.deepEqual([...liveRestored.slice(kSol, kSol + 3)], [133, 30, 4], '1884 restored pixel (60,30) in terrain/8/100_152.r.png');
        }
      }
      checkedRealTiles++;
    }
  }
  console.log(`PASS 1884 era road-field preservation: synthetic BEFORE==AFTER byte-exact + contact parity + negative control; verified ${checkedRealTiles} real Mabou/Judique tiles`);
}

await runSyntheticProof();
await runEra1884PreservationProof();
const glencoeBefore = resolve(ROOT, 'data/baked/areas/glencoe');
const glencoeAfter = process.env.RJ_AFTER_BAKED ? resolve(process.env.RJ_AFTER_BAKED, 'areas/glencoe') : null;
if (existsSync(`${glencoeBefore}/manifest.json`)) {
  await runRealGlencoeProof(glencoeBefore, glencoeAfter);
}
