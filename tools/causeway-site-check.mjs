#!/usr/bin/env node
// Node-first contracts for Canso Causeway rock armour slopes, transmission lines, wooden pole removal and road edge repair.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { CausewaySite, CausewayBoulders, CAUSEWAY_SPAN, causewayTowerFootprints, buildQuarryBoulderGeometry } from '../web/src/causeway-riprap.ts';
import { CausewayFixtures, CAUSEWAY_FIXTURES, causewayCustomTowers } from '../web/src/causeway-fixtures.ts';
import { CanalLockSite, CANSO_LOCK, canalProject, canalToMap, canalWallInnerT, canalCopingRaw, isBogusCanalLockBuilding, filterCanalLockBuildings } from '../web/src/canal-lock.ts';
import { TroyTrailheadSite, TroyTrailhead, TROY_TRAILHEAD } from '../web/src/troy-trailhead.ts';
import { CausewayCableRail, CABLE_RAIL, buildCausewayCableRuns } from '../web/src/guardrail-cable.ts';
import { RAIL_ANCHOR, RAIL_CABLE, RAIL_METAL_POST } from '../web/src/guardrail-look.ts';
import { Guardrails } from '../web/src/guardrails.ts';
import { registerRailContacts, mabouRoadOverrides } from '../web/src/november-bridges.ts';
import { Roads } from '../web/src/roads.ts';
import { drivable } from '../web/src/places.ts';
import { areaPlaces } from '../web/src/places-areas.ts';
import { AreaContacts } from '../web/src/world-contacts.ts';
import { SWING_BRIDGE } from '../web/src/swing-bridge.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
import { NIGHT_ANCHORS } from '../web/src/night.ts';
import { Terrain } from '../web/src/terrain.ts';
import { Props } from '../web/src/props.ts';
import { TallLandmarks } from '../web/src/tall.ts';
import { CAUSEWAY_TRANSMISSION_SOURCES, causewayTransmissionFile, causewayTransmissionLines, mergeStraitTall } from '../web/src/tall-strait.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(new URL('../web/package.json', import.meta.url));
const { transformSync } = require('esbuild');
const ts = require('typescript');
const read = p => JSON.parse(readFileSync(p, 'utf8'));
const readText = p => readFileSync(root + p, 'utf8');

function mustFail(label, fn) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  assert.ok(threw, `mutant survived: ${label}`);
}

async function mustFailAsync(label, fn) {
  let threw = false;
  try { await fn(); } catch { threw = true; }
  assert.ok(threw, `mutant survived: ${label}`);
}

// Minimal PNG decoder and Node tile-loading shims matching terrain-lifecycle-check.mjs.
function decodePng(bytes) {
  const chunks = [];
  let w = 0, h = 0, channels = 0;
  for (let o = 8; o < bytes.length;) {
    const n = bytes.readUInt32BE(o);
    const type = bytes.toString('ascii', o + 4, o + 8);
    const p = bytes.subarray(o + 8, o + 8 + n);
    o += 12 + n;
    if (type === 'IHDR') {
      w = p.readUInt32BE(0); h = p.readUInt32BE(4);
      assert.equal(p[8], 8);
      channels = p[9] === 2 ? 3 : p[9] === 6 ? 4 : 0;
      assert.ok(channels > 0);
      assert.equal(p[12], 0);
    }
    if (type === 'IDAT') chunks.push(p);
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = w * channels;
  const decoded = new Uint8Array(stride * h);
  const pixels = new Uint8ClampedArray(w * h * 4);
  const paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const k = y * stride + x;
      const a = x >= channels ? decoded[k - channels] : 0;
      const b = y ? decoded[k - stride] : 0;
      const c = y && x >= channels ? decoded[k - stride - channels] : 0;
      decoded[k] = (raw[y * (stride + 1) + x + 1] + [0, a, b, Math.floor((a + b) / 2), paeth(a, b, c)][f]) & 255;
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

THREE.TextureLoader.prototype.load = () => new THREE.Texture();
globalThis.fetch = async path => new Response(readFileSync(String(path)));
globalThis.createImageBitmap = async blob => decodePng(Buffer.from(await blob.arrayBuffer()));
globalThis.OffscreenCanvas = class {
  getContext() {
    let bitmap;
    return {
      clearRect() {},
      drawImage(b) { bitmap = b; },
      getImageData() { return { data: bitmap.pixels }; },
    };
  }
};

// Parse the production GLSL alpha-channel road decoder directly from web/src/shaders.ts:
// bind each hw[a-d] variable to its exact q[a-d].a corner and capture complete GLSL numeric literals
// (including scientific notation) terminated by `,` or `;`, so decoder-only GLSL regressions fail.
const rawShaders = readText('web/src/shaders.ts');
const GLSL_NUM = '([0-9]+(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)';
function parseShaderDecoder(src) {
  const scales = {};
  for (const c of ['a', 'b', 'c', 'd']) {
    const re = new RegExp(`\\bhw${c}\\s*=\\s*\\(q${c}\\.a\\s*-\\s*roadZero\\)\\s*\\*\\s*${GLSL_NUM}\\s*[,;]`);
    const m = src.match(re);
    assert.ok(m, `TERRAIN_FRAG decodes hw${c} from q${c}.a with a complete numeric literal`);
    scales[c] = Number(m[1]);
    assert.ok(Number.isFinite(scales[c]) && scales[c] > 0, `finite positive alpha scale for hw${c}`);
  }
  assert.ok(scales.b === scales.a && scales.c === scales.a && scales.d === scales.a, 'all four tRoad.a corners share one scale');
  const cut = src.match(new RegExp(`if\\s*\\(\\s*hwDist\\s*<=\\s*${GLSL_NUM}\\s*\\)`));
  assert.ok(cut, 'TERRAIN_FRAG defines hwDist cutoff with a complete numeric literal');
  return { alphaScale: scales.a, hwCutoff: Number(cut[1]) };
}
const { alphaScale: SHADER_ALPHA_SCALE, hwCutoff: SHADER_HW_CUTOFF } = parseShaderDecoder(rawShaders);
// Verify parser catches both scientific-notation scale changes and mismatched corner bindings using fixed GLSL fixtures.
const PARSER_FIXTURE = 'float hwa = (qa.a - roadZero) * 38.25e-1, hwb = (qb.a - roadZero) * 38.25e-1;\nfloat hwc = (qc.a - roadZero) * 38.25e-1, hwd = (qd.a - roadZero) * 38.25e-1;\nif (hwDist <= 3.70)';
assert.equal(parseShaderDecoder(PARSER_FIXTURE).alphaScale, 3.825, 'parser reads scientific-notation GLSL literals accurately');
mustFail('mismatched hwd = (qc.a ...) corner rejected by parser', () => {
  parseShaderDecoder(PARSER_FIXTURE.replace('hwd = (qd.a - roadZero)', 'hwd = (qc.a - roadZero)'));
});

// Compile the production MODERN_ROAD_PAINT junction block directly from web/src/shaders.ts so sampleShaderRoad
// cannot drift out of sync with TERRAIN_FRAG.
function compileModernRoadPaint(src, roadPavement) {
  const blocks = [...src.matchAll(/\/\* MODERN_ROAD_PAINT_BEGIN \*\/([\s\S]*?)\/\* MODERN_ROAD_PAINT_END \*\//g)];
  const raw = blocks.find(b => b[1].includes('if (!oneRoad && rk.b > 0.0)'))?.[1];
  assert.ok(raw, 'TERRAIN_FRAG contains MODERN_ROAD_PAINT junction block');
  let js = raw.replace(/#ifdef ROAD_PAVEMENT([\s\S]*?)#else([\s\S]*?)#endif/g, (_, a, b) => roadPavement ? a : b);
  js = js
    .replace(/\b(?:float|bool|int)\s+/g, 'let ')
    .replace(/\bint\(/g, 'toInt(');
  return new Function(
    'qa', 'qb', 'qc', 'qd', 'rk', 'rw',
    'sa', 'sb', 'sc', 'sd', 'ca', 'cb', 'cc', 'cd',
    'oneRoad', 'texel', 'rdist',
    'mod', 'floor', 'abs', 'min', 'max', 'sqrt', 'mix', 'roadCode', 'toInt',
    js + '\nreturn rdist;',
  );
}
const MODERN_PAINT_PLAIN = compileModernRoadPaint(rawShaders, false);
const MODERN_PAINT_PAVEMENT = compileModernRoadPaint(rawShaders, true);
const glslMod = (x, y) => x - y * Math.floor(x / y);
const glslRoadCode = b => {
  const f = Math.floor(b * 255 + 0.5), k = glslMod(f, 16);
  return k > 2.5 && k < 4.5 && f >= 128 ? f - 128 : f;
};
const glslToInt = v => v ? 1 : 0;
mustFail('missing MODERN_ROAD_PAINT block rejected by compiler', () => {
  compileModernRoadPaint('/* no road paint block */', false);
});

// Exact GLSL bilinear road-field lookup matching web/src/shaders.ts (including MODERN_ROAD_PAINT and CAUSEWAY_RIPRAP tRoad.a).
function sampleShaderRoad(bytes, x0, z0, tileSize, wx, wz, mpp, zero = 128, causewayRiprap = false, alphaScale = SHADER_ALPHA_SCALE, hwCutoff = SHADER_HW_CUTOFF, modernRoadPaint = true, roadPavement = false) {
  const u = (wx - x0) / tileSize, v = (wz - z0) / tileSize;
  const rfx = u * 256, rfy = v * 256;
  const r0x = Math.min(Math.floor(rfx), 255), r0y = Math.min(Math.floor(rfy), 255);
  const rwx = rfx - r0x, rwy = rfy - r0y;
  const fetch = (ix, iy) => {
    const k = (iy * 257 + ix) * 4;
    return [bytes[k] / 255, bytes[k + 1] / 255, bytes[k + 2] / 255, bytes[k + 3] / 255];
  };
  const qa = fetch(r0x, r0y), qb = fetch(r0x + 1, r0y), qc = fetch(r0x, r0y + 1), qd = fetch(r0x + 1, r0y + 1);
  const roadZero = zero / 255;
  const sa = qa[2] > 0 ? (qa[0] - roadZero) * 25.5 : 13.0;
  const sb = qb[2] > 0 ? (qb[0] - roadZero) * 25.5 : 13.0;
  const sc = qc[2] > 0 ? (qc[0] - roadZero) * 25.5 : 13.0;
  const sd = qd[2] > 0 ? (qd[0] - roadZero) * 25.5 : 13.0;
  const ca = roadPavement ? glslRoadCode(qa[2]) : qa[2];
  const cb = roadPavement ? glslRoadCode(qb[2]) : qb[2];
  const cc = roadPavement ? glslRoadCode(qc[2]) : qc[2];
  const cd = roadPavement ? glslRoadCode(qd[2]) : qd[2];
  let oneRoad = qa[2] > 0 && ca === cb && ca === cc && ca === cd
    && qa[1] === qb[1] && qa[1] === qc[1] && qa[1] === qd[1]
    && Math.max(Math.max(Math.abs(sa - sb), Math.abs(sa - sc)), Math.max(Math.abs(sd - sb), Math.abs(sd - sc))) < 1.6 * mpp + 0.2;
  const mix = (a, b, t) => a + (b - a) * t;
  const rsigned = mix(mix(sa, sb, rwx), mix(sc, sd, rwx), rwy);
  let rdist = oneRoad ? Math.abs(rsigned) : mix(mix(Math.abs(sa), Math.abs(sb), rwx), mix(Math.abs(sc), Math.abs(sd), rwx), rwy);
  const rk = rwx < 0.5 ? (rwy < 0.5 ? qa : qc) : (rwy < 0.5 ? qb : qd);
  if (modernRoadPaint) {
    const qObj = q => ({ r: q[0], g: q[1], b: q[2], a: q[3] });
    const fn = roadPavement ? MODERN_PAINT_PAVEMENT : MODERN_PAINT_PLAIN;
    rdist = fn(
      qObj(qa), qObj(qb), qObj(qc), qObj(qd), qObj(rk), { x: rwx, y: rwy },
      sa, sb, sc, sd, ca, cb, cc, cd, oneRoad, mpp, rdist,
      glslMod, Math.floor, Math.abs, Math.min, Math.max, Math.sqrt, mix, glslRoadCode, glslToInt,
    );
  }
  let rhalf = rk[1] * 12.75;
  let rflags = Math.floor(rk[2] * 255 + 0.5);
  let rkind = rflags % 16;
  if (causewayRiprap && qa[3] > 0 && qb[3] > 0 && qc[3] > 0 && qd[3] > 0 && (Math.floor(rflags / 16) % 2) < 0.5 && (rkind < 1.5 || (rkind > 2.5 && rkind < 4.5))) {
    const hwa = (qa[3] - roadZero) * alphaScale, hwb = (qb[3] - roadZero) * alphaScale;
    const hwc = (qc[3] - roadZero) * alphaScale, hwd = (qd[3] - roadZero) * alphaScale;
    const hwDist = Math.abs(mix(mix(hwa, hwb, rwx), mix(hwc, hwd, rwx), rwy));
    if (hwDist <= hwCutoff) {
      rkind = 1.0;
      rflags = 1.0;
      rhalf = 3.6;
      rdist = hwDist;
      oneRoad = true;
    } else if (rkind > 0.5 && rkind < 1.5) {
      rdist = Math.max(rdist, hwDist);
    }
  }
  return { rdist, rhalf, rkind, rflags, oneRoad };
}

function pointPolylineDist(pts, e, n) {
  let best = Infinity, bestSigned = Infinity, bestE = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    if (l2 < 1e-12) continue;
    const t = Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / l2));
    const px = ax + t * dx, py = ay + t * dy;
    const d = Math.hypot(e - px, n - py);
    if (d < best) {
      best = d;
      const cross = dx * (n - ay) - dy * (e - ax);
      bestSigned = cross > 0 ? -d : d;
      bestE = px;
    }
  }
  return { dist: best, signed: bestSigned, eAt: bestE };
}

function triangleCount(group) {
  let tris = 0;
  for (const child of group.children) {
    if (!child.isMesh) continue;
    const count = child.isInstancedMesh ? child.count : 1;
    const verts = child.geometry.index ? child.geometry.index.count : child.geometry.getAttribute('position').count;
    tris += count * verts / 3;
  }
  return tris;
}

// 1. Pure unit contracts (run everywhere, including clean-clone CI without data/).
const synthHw = {
  id: 33, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: false,
  pts: [[622280, 5055560], [622600, 5055389], [622760, 5055409], [623100, 5055680], [623560, 5056056], [623624, 5056078]],
};
const synthBridge = {
  id: 35, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: true,
  pts: [[623624, 5056078], [623711, 5056108]],
};
const synthEastHw = {
  id: 36, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: false,
  pts: [[623711, 5056108], [623840, 5056134], [623980, 5056158]],
};
const synthRail = {
  id: 80, name: 'Railroad', kind: 3, halfWidth: 2.6, bridge: false,
  pts: [[622280, 5055548], [622600, 5055377], [622760, 5055397], [623100, 5055668], [623560, 5056044], [623624, 5056066]],
};
const synthVillage = [623862.811, 5056466.743];

for (const other of ['mabou', 'judique', 'porthood', 'westbay']) {
  assert.equal(CausewaySite.forArea(other, [synthHw, synthBridge, synthEastHw, synthRail], synthVillage), null, `${other} gets no causeway site`);
}
const synth = CausewaySite.forArea('cansocauseway', [synthHw, synthBridge, synthEastHw, synthRail], synthVillage);
assert.ok(synth && synth.riprap === true && synth.roadPaint === true, 'cansocauseway builds riprap site');
assert.equal(synth.roadField, false, 'causeway site never allocates blank road fields on road-free tiles');
assert.equal(synth.samplesTerrain, false, 'causeway site never modifies terrain height or CPU road bytes');
assert.ok(CausewaySite.forArea('pointtupper', [synthHw, synthBridge], synthVillage), 'pointtupper builds riprap site');
assert.equal(synth.height(0, 0, 4.47), 4.47, 'surveyed ground height unchanged');

const [ve, vn] = synthVillage;
const toW = (e, n) => [e - ve, vn - n];
const nwSlope = toW(623100 - 12 * 0.707, 5055680 + 12 * 0.707);
const seSlope = toW(623100 + 14 * 0.707, 5055680 - 14 * 0.707);
assert.ok(synth.weights(nwSlope[0], nwSlope[1], 2.5, 0.3)[3] > 0.95, 'NW causeway slope gets riprap armour');
assert.ok(synth.weights(seSlope[0], seSlope[1], 2.5, 0.3)[3] > 0.95, 'SE causeway slope gets riprap armour');
assert.equal(synth.treeAllowed(nwSlope[0], nwSlope[1], 2.5, 0.3), false, 'NW causeway slope clears wire canopy and trees');
assert.equal(synth.treeAllowed(seSlope[0], seSlope[1], 2.5, 0.3), false, 'SE causeway slope clears wire canopy and trees');
assert.equal(synth.excludesCanopy(623100 - 12 * 0.707, 5055680 + 12 * 0.707), true, 'excludesCanopy clears causeway slope');
assert.equal(synth.weights(nwSlope[0], nwSlope[1], 8.0, 0.3)[3], 0, 'elevated hillside above causeway crest stays natural');
assert.equal(synth.treeAllowed(nwSlope[0], nwSlope[1], 8.0, 0.3), true, 'elevated hillside keeps trees');
const canalNorth = toW(623595, 5056105);
assert.ok(synth.weights(canalNorth[0], canalNorth[1], 4.0, 0.1)[3] < 0.05, 'Canso Canal north bank stays natural');
const auldsSouth = toW(622650, 5055365);
assert.ok(synth.weights(auldsSouth[0], auldsSouth[1], 3.0, 0.2)[3] < 0.05, 'Aulds Cove south shore stays natural');

// Wooden pole exclusion.
assert.equal(synth.excludesPole(623100 - 6 * 0.707, 5055680 + 6 * 0.707), true, 'NW Highway 104 pole on causeway excluded');
assert.equal(synth.excludesPole(623100 + 14 * 0.707, 5055680 - 14 * 0.707), true, 'SE Railroad pole on causeway excluded');
assert.equal(synth.excludesPole(623674, 5056083), true, 'Railroad pole on swing bridge excluded');
assert.equal(synth.excludesPole(622568, 5055399), false, 'Aulds Cove shore pole kept');
assert.equal(synth.excludesPole(623721, 5056118), true, 'Port Hastings east-approach wooden pole replaced by streetlights');
assert.equal(synth.excludesPole(623960, 5056150), false, 'pole east of Port Hastings streetlight run kept');
assert.equal(synth.excludesPole(622657, 5055360), false, 'Lower Quarry Road E pole (23 m off highway) kept');

// CPU surface() returns null; GPU repairRoadBytes leaves RGB untouched and writes signed Highway 104 distance into alpha.
const inLaneSE = toW(623100 + 3.2 * 0.707, 5055680 - 3.2 * 0.707);
const offLaneSE = toW(623100 + 4.2 * 0.707, 5055680 - 4.2 * 0.707);
assert.equal(synth.surface(inLaneSE[0], inLaneSE[1]), null, 'CPU surface() leaves in-lane road bytes untouched');
assert.equal(synth.surface(offLaneSE[0], offLaneSE[1]), null, 'CPU surface() leaves off-highway Railroad contact untouched');
{
  const [wx, wz] = inLaneSE;
  const src = new Uint8Array(257 * 257 * 4);
  for (let i = 0; i < 257 * 257; i++) { src[i * 4] = 138; src[i * 4 + 1] = 52; src[i * 4 + 2] = 3; src[i * 4 + 3] = 255; }
  const snap = src.slice();
  const out = synth.repairRoadBytes(src, wx, wz, 1, 257);
  assert.notEqual(out, src, 'repairRoadBytes returns a copy');
  assert.deepEqual(src, snap, 'repairRoadBytes never mutates CPU road bytes');
  assert.deepEqual([out[0], out[1], out[2]], [138, 52, 3], 'RGB road bytes (Railroad distance, width, kind) stay untouched');
  assert.ok(out[3] > 128 + 16 && out[3] < 128 + 26, 'alpha encodes positive signed Highway 104 distance at 0.15 m/step');
  assert.equal(out[(256 * 257 + 256) * 4 + 3], 0, 'alpha cleared to 0 outside Highway 104 repair span');
  // Reversed Highway 104 vertex order flips signed alpha distance.
  const revSite = CausewaySite.forArea('cansocauseway', [{ ...synthHw, pts: [...synthHw.pts].reverse() }, synthBridge], synthVillage);
  assert.ok(revSite);
  const outRev = revSite.repairRoadBytes(src, wx, wz, 1, 257);
  assert.ok(Math.abs((out[3] - 128) + (outRev[3] - 128)) <= 1, 'reversed Highway 104 pts flip signed alpha distance');
}

// Standalone causeway transmission lines (phone LOW Off & Coarse, zero network fetches — runs even without data/).
{
  const synthManifest = {
    origin: [591000, 5089000], size: 65536,
    mid: [618000, 5050000, 630000, 5062000],
    village: synthVillage,
  };
  const cwLines = causewayTransmissionLines(synthManifest.mid);
  const dbl = cwLines.find(l => l.ref === 'L7004;L7003');
  const sgl = cwLines.find(l => l.ref === 'L6515');
  assert.ok(dbl && dbl.circuits === 2, 'causewayTransmissionLines includes double-circuit L7004;L7003');
  assert.ok(sgl && sgl.circuits === 1, 'causewayTransmissionLines includes single-circuit L6515');
  const dblCauseway = dbl.towers.filter(t => t.e >= 622900 && t.e <= 623600);
  const sglCauseway = sgl.towers.filter(t => t.e >= 622900 && t.e <= 623600);
  assert.ok(dblCauseway.length >= 3 && dblCauseway.every(t => t.height === 48 && t.kind === 'double'), 'L7004;L7003 causeway towers configured at 48 m double-circuit');
  assert.ok(sglCauseway.length >= 3 && sglCauseway.every(t => t.height === 40), 'L6515 causeway towers configured at 40 m');

  const fakeTerrain = { manifest: synthManifest, seaLevel: 0, exag: 1.5, heightAt: () => null };
  const file = causewayTransmissionFile(synthManifest);
  const phoneOffTall = new TallLandmarks(file, fakeTerrain, true, {}, false, false, false, true);
  assert.equal(phoneOffTall.causewayLinesOnly, true, 'phone Off causeway lines sets causewayLinesOnly');
  assert.equal(phoneOffTall.coarse, false, 'phone Off causeway lines sets coarse=false');
  assert.equal(phoneOffTall.turbineCount, 0, 'phone Off causeway lines add zero turbines');
  assert.ok(phoneOffTall.group.children.some(c => c.isInstancedMesh) && phoneOffTall.group.children.some(c => c.isLineSegments), 'phone Off draws both causeway tower and wire meshes');
  assert.ok(phoneOffTall.solids.length >= 10, 'phone Off keeps causeway tower solids');
  assert.ok(triangleCount(phoneOffTall.group) < 1000, 'phone Off LOW causeway towers stay under 1000 triangles');

  const withTurbine = { ...file, turbines: [{ e: 625000, n: 5055000, ground: 50, hub: 100, diameter: 120 }] };
  const extraLine = {
    pts: [[624100, 5055000], [624500, 5055000]],
    towers: [{ e: 624100, n: 5055000, ground: 40, height: 30, station: 0, kind: 'standard' }, { e: 624500, n: 5055000, ground: 40, height: 30, station: 400, kind: 'standard' }],
    spans: [{ sag: 4, ground: [40, 40], clearance: [40, 40] }],
    circuits: 1, ref: 'EXTRA', source: 'test:extra',
  };
  const withExtraLineOnly = { ...file, mid: [600000, 5100000, 610000, 5110000], lines: [...file.lines, extraLine] };
  const withExtraLandmarks = {
    ...withTurbine,
    far: [{ e: 626000, n: 5056000, ground: 60, hub: 100, diameter: 120 }],
    towers: [{ e: 624000, n: 5055500, ground: 40, height: 60 }],
    lines: [...file.lines, extraLine],
  };
  const standaloneStripped = new TallLandmarks(withExtraLandmarks, fakeTerrain, true, {}, false, true, false, true);
  assert.equal(standaloneStripped.causewayLinesOnly, true, 'standalone causewayLinesOnly keeps flag');
  assert.equal(standaloneStripped.coarse, false, 'standalone causewayLinesOnly sets coarse=false');
  assert.equal(standaloneStripped.turbineCount, 0, 'standalone causewayLinesOnly strips turbines even when rawData has them');
  assert.equal(standaloneStripped.group.getObjectByName('tall-rotors'), undefined, 'standalone causewayLinesOnly builds no turbine rotors');
  assert.equal(standaloneStripped.group.children.filter(c => c.isInstancedMesh).length, 1, 'standalone causewayLinesOnly builds only the causeway tower batch');
  assert.equal(standaloneStripped.solids.length, phoneOffTall.solids.length, 'standalone causewayLinesOnly strips turbine, mast and extra-line solids');
  assert.equal(triangleCount(standaloneStripped.group), triangleCount(phoneOffTall.group), 'standalone causewayLinesOnly matches pure causeway triangle count');

  const phoneCoarseCauseway = new TallLandmarks(withTurbine, fakeTerrain, true, {}, false, false, true, true);
  assert.equal(phoneCoarseCauseway.causewayLinesOnly, true, 'phone Coarse causeway lines sets causewayLinesOnly');
  assert.equal(phoneCoarseCauseway.coarse, true, 'phone Coarse causeway lines sets coarse=true');
  assert.equal(phoneCoarseCauseway.turbineCount, 1, 'phone Coarse keeps turbineCount');
  assert.ok(phoneCoarseCauseway.group.children.some(c => c.isInstancedMesh) && phoneCoarseCauseway.group.children.some(c => c.isLineSegments), 'phone Coarse with causewayLinesOnly draws towers and wires');
  assert.ok(phoneCoarseCauseway.solids.length > 1, 'phone Coarse keeps both turbine and causeway tower solids');

  const phoneCoarseDefault = new TallLandmarks(withTurbine, fakeTerrain, true, {}, false, false, true, false);
  assert.equal(phoneCoarseDefault.causewayLinesOnly, false, 'phone Coarse default sets causewayLinesOnly=false');
  assert.equal(phoneCoarseDefault.group.children.length, 0, 'phone Coarse outside causeway draws nothing');
  mustFail('phone Coarse drops causeway transmission meshes when causewayLinesOnly=false', () => {
    assert.ok(phoneCoarseDefault.group.children.some(c => c.isInstancedMesh) && phoneCoarseDefault.group.children.some(c => c.isLineSegments));
  });

  // Phone-Off budget predicate against real TallLandmarks instances: accept only standalone corridors on an active Causeway site.
  const { CAUSEWAY_CORRIDORS, phoneOffFarDrawn } = await import(pathToFileURL(root + 'tools/frame-budget-far.mjs').href);
  assert.deepEqual([...CAUSEWAY_CORRIDORS].sort(), [...CAUSEWAY_TRANSMISSION_SOURCES].sort(), 'budget corridor list matches tall-strait causeway sources');
  const summarizeTall = t => ({
    causewayLinesOnly: t.causewayLinesOnly,
    coarse: t.coarse,
    turbineCount: t.turbineCount,
    lineSources: [...t.lineSources],
    wireCount: t.wireCount,
    wireMeshes: t.group.children.filter(c => c.isLineSegments).length,
    extraMeshes: t.group.children.some(c => !c.isInstancedMesh && !c.isLineSegments) || t.group.children.filter(c => c.isInstancedMesh && c.name !== 'tall-beacons').length > 1 || !!t.group.getObjectByName('tall-rotors') || !!t.group.getObjectByName('tall-turbine-beacons'),
  });
  assert.equal(phoneOffFarDrawn({ farLand: false, farTurbines: false, causewaySite: true, tall: summarizeTall(phoneOffTall) }), false, 'phone-Off predicate accepts standalone causeway corridors on a Causeway site');
  assert.equal(phoneOffFarDrawn({ farLand: false, farTurbines: false, causewaySite: false, tall: summarizeTall(phoneOffTall) }), true, 'phone-Off predicate rejects flagged causeway corridors outside a Causeway scene');
  assert.equal(phoneOffFarDrawn({ farLand: false, farTurbines: false, causewaySite: true, tall: summarizeTall(phoneCoarseCauseway) }), true, 'phone-Off predicate rejects coarse causeway-flagged tall instance');
  const extraWireOnly = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
  phoneOffTall.group.add(extraWireOnly);
  assert.equal(phoneOffFarDrawn({ farLand: false, farTurbines: false, causewaySite: true, tall: summarizeTall(phoneOffTall) }), true, 'phone-Off predicate rejects an extra wire mesh added to a standalone instance');
  phoneOffTall.group.remove(extraWireOnly);
  extraWireOnly.geometry.dispose();
  extraWireOnly.material.dispose();
  const extraLineOnlyTall = new TallLandmarks(withExtraLineOnly, fakeTerrain, true, {}, false, false, false, false);
  const extraLineOnlySummary = summarizeTall(extraLineOnlyTall);
  assert.equal(extraLineOnlyTall.group.children.filter(c => c.isInstancedMesh).length, 1, 'extra-line-only fixture shares one tower batch');
  assert.equal(extraLineOnlySummary.extraMeshes, false, 'extra-line-only fixture has no extra meshes');
  assert.equal(extraLineOnlySummary.wireMeshes, extraLineOnlySummary.wireCount, 'extra-line-only fixture wire count matches built buckets');
  assert.equal(extraLineOnlySummary.turbineCount, 0, 'extra-line-only fixture has zero turbines');
  assert.equal(extraLineOnlySummary.lineSources.length, 3, 'extra-line-only fixture has the two Causeway corridors plus one extra corridor');
  assert.equal(phoneOffFarDrawn({ farLand: false, farTurbines: false, causewaySite: true, tall: { ...extraLineOnlySummary, causewayLinesOnly: true } }), true, 'phone-Off predicate rejects a flagged instance with only an extra transmission line');
  assert.equal(phoneOffFarDrawn({ farLand: false, farTurbines: false, causewaySite: true, tall: { ...extraLineOnlySummary, causewayLinesOnly: true, lineSources: [...CAUSEWAY_CORRIDORS] } }), false, 'only the corridor guard rejects the extra-line-only fixture');
  const fullExtraTall = new TallLandmarks(withExtraLandmarks, fakeTerrain, true, {}, false, false, false, false);
  assert.equal(phoneOffFarDrawn({ farLand: false, farTurbines: false, causewaySite: true, tall: { ...summarizeTall(fullExtraTall), causewayLinesOnly: true } }), true, 'phone-Off predicate rejects a flagged instance with extra landmarks');

  for (const t of [phoneOffTall, standaloneStripped, phoneCoarseCauseway, phoneCoarseDefault, extraLineOnlyTall, fullExtraTall]) {
    for (const m of t.group.children) { m.geometry?.dispose(); m.material?.dispose(); }
  }
}

// 2. Real main.ts loader contract: manifest with farLand but no tall pack must attach fallback towers ONCE (never twice).
const mainText = readText('web/src/main.ts');
async function checkNoDuplicateFallback(sourceText) {
  const ast = ts.createSourceFile('main.ts', sourceText, ts.ScriptTarget.Latest, true);
  const fnNode = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'loadFarViews');
  assert.ok(fnNode, 'loadFarViews found in main.ts');
  const code = transformSync(fnNode.getText(ast), { loader: 'ts', define: { 'import.meta.env.DEV': 'false' } }).code;
  for (const plan of [{ level: 'desktop', coarse: false }, { level: 'coarse', coarse: true }, { level: 'low', coarse: false }]) {
    const scene = new THREE.Scene();
    class FakeTall {
      constructor() { this.group = new THREE.Group(); this.group.name = 'causeway-tall-group'; this.solids = []; this.turbineCount = 0; }
    }
    const bootTall = new FakeTall();
    scene.add(bootTall.group);
    const rootBox = [591000, 5023464, 656536, 5089000];
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({ vertexShader: 'v', fragmentShader: 'f' }));
    const state = {
      scene, sea, seaColour: sea.material, shared: { farCurveOn: { value: 0 } }, farUse: plan,
      coarseTurbines: () => [], terrain: { seaLevel: 0, exag: 1.5, heightAt: () => null },
      farKey: { file: 'far-land.json' }, tallKey: undefined, ERA: { modern: true },
      manifest: { origin: [591000, 5089000], size: 65536, mid: [618000, 5050000, 630000, 5062000], village: synthVillage },
      sameRoot: () => true, base: 'fixture', LOW: plan.level !== 'desktop', sun: { el: 1 }, history: null,
      causewaySite: synth, AREA: { id: 'cansocauseway' }, placesUI: { addPlaces() {} }, tallPlaces: () => [],
      renderer: {}, farLand: null, tall: bootTall, farTurbines: null, farVisibility: null, console: { warn() {} },
      SEA_VERT: 'v', SEA_FRAG: 'f', farSeaVertex: s => s, farSeaFragment: s => s,
      getJson: async () => ({ root: rootBox, origin: synthVillage }),
      FarLand: { load: async () => ({ land: new THREE.Mesh(), group: new THREE.Group(), seaGeometry: new THREE.BufferGeometry() }) },
      TallLandmarks: FakeTall, FarTurbines: class {}, FarVisibility: class {},
      causewayTransmissionFile, waterReflections: null,
    };
    const loadFarViews = new Function('state', `with(state){${code};return loadFarViews;}`)(state);
    await loadFarViews();
    const attached = scene.children.filter(c => c.name === 'causeway-tall-group');
    assert.equal(attached.length, 1, `plan ${plan.level}: fallback towers attach exactly once when farLand exists without tall pack`);
    assert.equal(state.tall, bootTall, `plan ${plan.level}: boot tall reference preserved`);
  }
}
await checkNoDuplicateFallback(mainText);
await mustFailAsync('removing !tall guard duplicates fallback towers when farLand exists without tall pack', async () => {
  const mutant = mainText.replace('if(!near && !tall && ERA.modern && causewaySite)', 'if(!near && ERA.modern && causewaySite)');
  assert.notEqual(mutant, mainText, 'guard string present in main.ts');
  await checkNoDuplicateFallback(mutant);
});

// 3. Shader & wiring contracts (verified via coast-programs AST/preprocessor).
const { preprocess, program } = await import(pathToFileURL(root + 'tools/coast-programs.mjs').href);
const desktopRip = preprocess(program(rawShaders, 'COAST_SURFACE'), ['COAST_SHORE', 'CAUSEWAY_RIPRAP']);
const lowRip = preprocess(program(rawShaders, 'COAST_SURFACE'), ['COAST_SHORE', 'CAUSEWAY_RIPRAP', 'LOW']);
const fragRip = preprocess(program(rawShaders, 'TERRAIN_FRAG'), ['COAST_SHORE', 'CAUSEWAY_RIPRAP']);
const fragRipLow = preprocess(program(rawShaders, 'TERRAIN_FRAG'), ['COAST_SHORE', 'CAUSEWAY_RIPRAP', 'LOW']);
assert.ok(desktopRip.includes('bigGap') && desktopRip.includes('wetBand') && desktopRip.includes('quarryBed') && desktopRip.includes('cleavageAng') && desktopRip.includes('microBump'), 'desktop CAUSEWAY_RIPRAP draws multi-scale angular quarry stone with crevices, cleavage facets and wet tide band');
assert.ok(lowRip.includes('quarryBed') && lowRip.includes('facetSide') && lowRip.includes('wetBand'), 'LOW CAUSEWAY_RIPRAP draws multi-scale angular stone with quarry bed and wet tide band');
assert.ok(!/for\s*\(|sampler|texture|vnoise|fwidth|dFdx|dFdy/.test(lowRip), 'LOW CAUSEWAY_RIPRAP uses no loops, samplers, extra noise or derivatives');
assert.ok(fragRip.includes('edgeJag') && fragRipLow.includes('edgeJag'), 'TERRAIN_FRAG roughens the causeway shoulder edge in desktop and LOW modes');
assert.ok(fragRip.includes('baseLandN') && fragRip.includes('flatRoad') && fragRipLow.includes('baseLandN') && fragRipLow.includes('flatRoad'), 'TERRAIN_FRAG restores flat road/shoulder normals so riprap shading never spills onto white edge stripes');
assert.ok(fragRip.includes('hwDist <= 3.70') && fragRip.includes('qa.a > 0.0'), 'TERRAIN_FRAG repairs Highway 104 edge from tRoad.a without modifying Railroad RGB');
assert.ok(readText('web/src/terrain.ts').includes('CAUSEWAY_RIPRAP: 1'), 'terrain.ts enables CAUSEWAY_RIPRAP on causeway tiles');
assert.ok(mainText.includes('CausewaySite.forArea') && mainText.includes('causewaySite?.excludesPole'), 'main.ts wires CausewaySite and pole exclusion');
assert.ok(mainText.includes('new CausewayBoulders(causewaySite, terrain, LOW)') && mainText.includes('waterReflections?.include(causewayBoulders.group)') && mainText.includes('causewayBoulders.update(camera.position)'), 'main.ts wires CausewayBoulders into scene, water reflections and frame update');
assert.ok(mainText.includes('causewayTransmissionFile(manifest)'), 'main.ts wires standalone causeway transmission lines on phone LOW');

// 3b. Pure unit contracts for CausewayBoulders geometry, clearance, night anchor, and distance culling.
{
  const geo = buildQuarryBoulderGeometry();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  assert.equal(geo.index, null, 'quarry boulder uses non-indexed flat-shaded faces');
  assert.equal(pos.count, 60, 'quarry boulder has 20 triangles (60 vertices)');
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    minY = Math.min(minY, pos.getY(i));
    maxY = Math.max(maxY, pos.getY(i));
    assert.ok(Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)), 'boulder normal is finite');
  }
  assert.ok(minY < -0.5 && maxY <= 0.75, `quarry boulder has embedded skirt (${minY.toFixed(2)}) and angular top (${maxY.toFixed(2)})`);
  geo.dispose();

  const towerFootprints = causewayTowerFootprints();
  assert.ok(towerFootprints.length >= 6, 'causewayTowerFootprints derives real causeway tower bases from TallLandmarks data');
  for (const low of [false, true]) {
    let fakeStamp = '8/1_1:15;';
    let heightCalls = 0;
    const fakeT = {
      low, seaLevel: 0, exag: 1.5, drawnRevision: '1', uniforms: {},
      drawnOver: () => fakeStamp,
      meshHeightAt: () => { heightCalls++; return 3.5; },
    };
    const boulders = new CausewayBoulders(synth, fakeT, low);
    assert.ok(boulders.mesh.material.fragmentShader.includes(NIGHT_ANCHORS.coast[0]), `boulder shader (${low ? 'LOW' : 'desktop'}) retains NIGHT_ANCHORS.coast`);
    assert.equal(boulders.mesh.castShadow, false, 'boulders never add a shadow-map draw');
    assert.equal(boulders.mesh.userData.shadowSet, true, 'boulders opt out of shared shadow scanner');
    assert.ok(boulders.candidates.length >= (low ? 400 : 1200), `generated ${boulders.candidates.length} boulder candidates (${low ? 'LOW' : 'desktop'})`);
    // Distant camera (pointtupper-start, >5 km away) culls boulders with 0 draws/uploads.
    boulders.update(new THREE.Vector3(628151 - synthVillage[0], 10, synthVillage[1] - 5052750));
    assert.equal(boulders.group.visible, false, `boulders culled at pointtupper-start (${low ? 'LOW' : 'desktop'})`);
    assert.equal(boulders.placed, 0, 'culled boulders place 0 instances');
    assert.equal(heightCalls, 0, 'culled boulders do zero height reads');
    // Near camera on causeway activates and seats boulders within capacity & triangle budget.
    boulders.update(new THREE.Vector3(623100 - synthVillage[0], 10, synthVillage[1] - 5055680));
    assert.equal(boulders.group.visible, true, `boulders visible on causeway (${low ? 'LOW' : 'desktop'})`);
    assert.ok(boulders.placed > 0 && boulders.placed <= boulders.capacity, `seated ${boulders.placed} boulders within capacity ${boulders.capacity}`);
    if (low) assert.ok(triangleCount(boulders.group) <= 26000, `phone LOW boulder triangles (${triangleCount(boulders.group)}) stay <= 26000`);
    // Unchanged local stamp does zero refits even if global drawnRevision advances.
    const beforeCalls = heightCalls;
    fakeT.drawnRevision = '2';
    boulders.update(new THREE.Vector3(623100 - synthVillage[0], 10, synthVillage[1] - 5055680));
    assert.equal(heightCalls, beforeCalls, 'unrelated drawnRevision change triggers zero refits');
    // Moving near -> far hides the batch again.
    boulders.update(new THREE.Vector3(628151 - synthVillage[0], 10, synthVillage[1] - 5052750));
    assert.equal(boulders.group.visible, false, 'near-to-far camera move hides boulders');
    boulders.mesh.geometry.dispose();
    boulders.mesh.material.dispose();
  }
}

// 3e. CausewayCableRail synthetic unit checks (runs even in CI without data/): both sides, 3 cables,
// anchored ends, outward winding, 2 draw calls, culling, exclusivity, collision + impact damage, and mutants.
{
  const checkWinding = (geo, mat = null) => {
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), ix = geo.getIndex();
    assert.ok(p && n && ix && ix.count > 0, 'indexed geometry with normals');
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
    const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cr = new THREE.Vector3();
    const nMat = mat ? new THREE.Matrix3().getNormalMatrix(mat) : null;
    for (let t = 0; t < ix.count; t += 3) {
      const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2);
      va.fromBufferAttribute(p, a); vb.fromBufferAttribute(p, b); vc.fromBufferAttribute(p, c);
      na.fromBufferAttribute(n, a); nb.fromBufferAttribute(n, b); nc.fromBufferAttribute(n, c);
      if (mat) {
        va.applyMatrix4(mat); vb.applyMatrix4(mat); vc.applyMatrix4(mat);
        na.applyMatrix3(nMat).normalize(); nb.applyMatrix3(nMat).normalize(); nc.applyMatrix3(nMat).normalize();
      }
      e1.subVectors(vb, va); e2.subVectors(vc, va); cr.crossVectors(e1, e2);
      assert.ok(cr.x * (na.x + nb.x + nc.x) + cr.y * (na.y + nb.y + nc.y) + cr.z * (na.z + nb.z + nc.z) > 0,
        'cable rail face winds outward along its normal');
    }
  };

  // Exclusivity: non-causeway areas produce no CausewaySite, and 1884 (cartRoads) attaches no cable rail.
  for (const otherArea of ['mabou', 'porthood', 'judique', 'westbay']) {
    assert.equal(CausewaySite.forArea(otherArea, [synthHw, synthBridge], synthVillage), null, `${otherArea}: no causeway cable rail`);
  }
  const cartT = { dataRevision: 1, cartRoads: true, low: false, exag: 1.5, seaLevel: 0, surfaceAt: () => null, heightAt: () => 5 };
  const cartRails = new Guardrails({ roads: [], nearest: () => null }, cartT);
  cartRails.setCausewayCable(synth);
  assert.equal(cartRails.cableRail, null, '1884 era attaches no causeway cable rail');

  const runs = buildCausewayCableRuns(synth);
  assert.equal(runs.length, 2, 'synthetic causeway builds exactly 2 cable runs (NW and SE)');
  assert.deepEqual(runs.map(r => r.side), [-1, 1], 'cable runs cover both NW (-1) and SE (+1) sides');
  for (const run of runs) {
    assert.ok(run.length > 1000, `side ${run.side}: run spans causeway (${run.length.toFixed(1)} m)`);
    assert.equal(run.stations[0].kind, 'anchor', `side ${run.side}: west end is anchored`);
    assert.equal(run.stations[run.stations.length - 1].kind, 'anchor', `side ${run.side}: east end is anchored`);
    assert.equal(run.stations[1].kind, 'terminal', `side ${run.side}: west transition post`);
    assert.equal(run.stations[run.stations.length - 2].kind, 'terminal', `side ${run.side}: east transition post`);
    for (const s of run.stations) {
      assert.ok(s.e >= CABLE_RAIL.minE - 10 && s.e <= CABLE_RAIL.maxE + 10, `side ${run.side}: station stays within causeway span`);
      assert.ok(s.offset >= synth.hwHalfWidth + CABLE_RAIL.minShoulder - 1e-6, `side ${run.side}: station clears Highway 104 asphalt`);
    }
  }

  for (const low of [false, true]) {
    let reads = 0;
    const fakeT = {
      dataRevision: 1, cartRoads: false, low, exag: 1.5, seaLevel: 0,
      drawnRevision: '1',
      drawnOver: () => 'local-1',
      surfaceAt: () => ({ level: 8, ground: 6.5 }),
      heightAt: () => { reads++; return 6.5; },
      meshHeightAt: () => { reads++; return 6.5; },
    };
    const rails = new Guardrails({ roads: [], nearest: () => null }, fakeT);
    rails.setCausewayCable(synth);
    const cable = rails.cableRail;
    assert.ok(cable, 'Guardrails attaches CausewayCableRail');
    assert.equal(cable.group.children.length, 2, 'cable rail uses exactly 2 meshes (posts + wires/anchors)');
    assert.equal(cable.postsMesh.castShadow, false, 'cable posts opt out of shadow-map draw');
    assert.equal(cable.cablesMesh.castShadow, false, 'cable wires opt out of shadow-map draw');
    // Culled at pointtupper-start (0 draws, 0 height reads).
    rails.update(new THREE.Vector3(628151 - synthVillage[0], 10, synthVillage[1] - 5052750));
    assert.equal(cable.group.visible, false, `cable rail culled at pointtupper-start (${low ? 'LOW' : 'desktop'})`);
    assert.equal(reads, 0, 'culled cable rail performs zero height reads');
    // Collision stays active even when culled on LOW!
    const midNw = cable.runs[0].stations[Math.floor(cable.runs[0].stations.length / 2)];
    let impactSpeed = 0;
    const carCulled = {
      x: midNw.roadX - midNw.ox * 0.1, z: midNw.roadZ - midNw.oz * 0.1,
      heading: Math.atan2(midNw.ox, -midNw.oz),
      vx: midNw.ox * 15, vz: midNw.oz * 15, speed: 15, spec: CAR_SPEC,
      onSolidImpact(sp) { impactSpeed = Math.max(impactSpeed, sp); },
    };
    for (let step = 0; step < 60; step++) {
      carCulled.x += carCulled.vx / 120; carCulled.z += carCulled.vz / 120;
      rails.block(carCulled, 1 / 120);
    }
    assert.ok(impactSpeed > 5, `culled cable rail triggers solid impact damage (${impactSpeed.toFixed(1)} m/s)`);
    assert.ok(synth.highwayDistance(carCulled.x + synthVillage[0], synthVillage[1] - carCulled.z) < midNw.offset, 'culled cable rail stops car before rail line');
    // Near camera activates, seats posts and builds cables + anchors.
    rails.update(new THREE.Vector3(623100 - synthVillage[0], 10, synthVillage[1] - 5055680));
    assert.equal(cable.group.visible, true, `cable rail visible on causeway (${low ? 'LOW' : 'desktop'})`);
    assert.ok(cable.placedPosts >= 600, `placed ${cable.placedPosts} instanced posts across both sides`);
    assert.ok(cable.cablesMesh.visible, 'cables + anchors mesh visible');
    const tris = triangleCount(cable.group);
    if (low) assert.ok(tris <= 18000, `phone LOW cable rail triangles (${tris}) <= 18000`);
    // Verify outward winding on post instances (both NW and SE sides!) and cables+anchors mesh.
    const m = new THREE.Matrix4();
    for (const idxPost of [0, 10, Math.floor(cable.placedPosts / 2) + 10, cable.placedPosts - 1]) {
      cable.postsMesh.getMatrixAt(idxPost, m);
      assert.ok(m.determinant() > 0, `post instance ${idxPost} has positive determinant (right-handed)`);
      checkWinding(cable.postsMesh.geometry, m);
    }
    checkWinding(cable.cablesMesh.geometry);
    // Verify RAIL_CABLE and RAIL_ANCHOR attributes exist in cablesMesh.
    const railAttr = cable.cablesMesh.geometry.getAttribute('rail');
    let cableVerts = 0, anchorVerts = 0, metalVerts = 0;
    for (let i = 0; i < railAttr.count; i++) {
      const k = railAttr.getZ(i);
      if (k === RAIL_CABLE) cableVerts++;
      else if (k === RAIL_ANCHOR) anchorVerts++;
      else if (k === RAIL_METAL_POST) metalVerts++;
    }
    assert.ok(cableVerts > 1000 && anchorVerts === 4 * 20 && metalVerts === 4 * 20, `cable/anchor vertex kinds verified (${cableVerts}/${anchorVerts}/${metalVerts})`);
    // Unchanged local stamp does zero extra reads.
    const readsBefore = reads;
    fakeT.drawnRevision = '2';
    rails.update(new THREE.Vector3(623100 - synthVillage[0], 10, synthVillage[1] - 5055680));
    assert.equal(reads, readsBefore, 'unrelated drawnRevision change triggers zero cable rail refits');

    // Diagonal camera (>1400 m from nearest cable station even though within 1400 m of riprapBox corner) must cull!
    const diagCam = new THREE.Vector3(621850 - synthVillage[0], 10, synthVillage[1] - 5057050);
    const dxBox = Math.max(synth.riprapBox[0] - diagCam.x, 0, diagCam.x - synth.riprapBox[2]);
    const dzBox = Math.max(synth.riprapBox[1] - diagCam.z, 0, diagCam.z - synth.riprapBox[3]);
    assert.ok(Math.hypot(dxBox, dzBox) < CABLE_RAIL.cullDistance, 'diagonal camera lies within 1400 m of riprapBox');
    let minStationDist = Infinity;
    for (const run of cable.runs) for (const s of run.stations) minStationDist = Math.min(minStationDist, Math.hypot(diagCam.x - s.x, diagCam.z - s.z));
    assert.ok(minStationDist > 1500, `diagonal camera is ${minStationDist.toFixed(0)} m (>1500 m) from nearest cable station`);
    const readsBeforeDiag = reads;
    rails.update(diagCam);
    assert.equal(cable.group.visible, false, 'diagonal camera >1400 m from actual runs culls cable rail');
    assert.equal(reads, readsBeforeDiag, 'diagonal cull performs zero height reads');

    // Measure actual rendered strand heights on mid-run RAIL_CABLE vertices against 5 Dec 2026 heights (0.46, 0.64, 0.82 m).
    rails.update(new THREE.Vector3(623100 - synthVillage[0], 10, synthVillage[1] - 5055680));
    const EXPECTED_STRANDS = [0.46, 0.64, 0.82];
    const cPos = cable.cablesMesh.geometry.getAttribute('position');
    const midRelY = [];
    for (let i = 0; i < cPos.count; i++) {
      if (railAttr.getZ(i) !== RAIL_CABLE) continue;
      const e = cPos.getX(i) + synthVillage[0];
      if (e > 622900 && e < 623300) midRelY.push(cPos.getY(i) - 6.5);
    }
    const rTol = (low ? CABLE_RAIL.cableRadiusLow : CABLE_RAIL.cableRadius) + 0.015;
    for (const targetH of EXPECTED_STRANDS) {
      const hits = midRelY.filter(h => Math.abs(h - targetH) <= rTol).length;
      assert.ok(hits >= 60, `rendered ${low ? 'LOW' : 'desktop'} wire strand at ${targetH} m has ${hits} mid-run vertices`);
    }
    assert.ok(midRelY.every(h => EXPECTED_STRANDS.some(t => Math.abs(h - t) <= rTol)),
      'every mid-run wire vertex sits on one of the three exact strand bands (0.46 / 0.64 / 0.82 m)');

    // End-on collision & impact damage strictly within the outer concrete anchor overhang (beyond the cable segment!).
    const carNose = Math.max(...CAR_SPEC.envelope.circles) + CAR_SPEC.envelope.radius;
    for (const run of cable.runs) {
      for (const endIdx of [0, run.stations.length - 1]) {
        const a = run.stations[endIdx];
        const dir = endIdx === 0 ? 1 : -1; // driving inward from outside the run end into the anchor block
        // Place the car nose at 0.30 m outside station[endIdx]: inside the [-0.525, 0] anchor overhang, 0.27 m short of the cable segment (-0.03).
        const noseAt = 0.30;
        const overlapProbe = {
          x: a.x - a.ux * dir * (carNose + noseAt),
          z: a.z - a.uz * dir * (carNose + noseAt),
          heading: Math.atan2(a.ux * dir, -a.uz * dir),
          spec: CAR_SPEC,
        };
        assert.equal(rails.allowsCable(overlapProbe), false, `outer concrete anchor overhang ${run.side}:${endIdx} rejects overlapping pose`);
        let impact = 0;
        const startDist = CABLE_RAIL.anchorLength * 0.5 + carNose + 0.5;
        const carEnd = {
          x: a.x - a.ux * dir * startDist, z: a.z - a.uz * dir * startDist,
          heading: Math.atan2(a.ux * dir, -a.uz * dir),
          vx: a.ux * dir * 12, vz: a.uz * dir * 12, speed: 12, spec: CAR_SPEC,
          onSolidImpact(sp) { impact = Math.max(impact, sp); },
        };
        for (let step = 0; step < 60; step++) {
          carEnd.x += carEnd.vx / 120; carEnd.z += carEnd.vz / 120;
          rails.block(carEnd, 1 / 120);
        }
        assert.ok(impact > 4, `end-on concrete anchor block ${run.side}:${endIdx} triggers impact damage (${impact.toFixed(1)} m/s)`);
        const noseInto = (carEnd.x - a.x) * (a.ux * dir) + (carEnd.z - a.z) * (a.uz * dir) + carNose;
        assert.ok(noseInto <= -(CABLE_RAIL.anchorLength * 0.5 - 0.02), `car nose stops outside concrete anchor face ${run.side}:${endIdx} (noseInto=${noseInto.toFixed(3)} m)`);
      }
    }

    // Production registerRailContacts: both soloContacts (solo trailers) and fleetContacts reject and resolve cable overlap.
    {
      const soloC = new AreaContacts(), fleetC = new AreaContacts();
      const active = {};
      registerRailContacts(fleetC, soloC, rails, body => body === active, TRUCK_SPEC);
      const mid = cable.runs[0].stations[Math.floor(cable.runs[0].stations.length / 2)];
      const trailerPose = () => ({
        x: mid.x - mid.ox * 0.2, z: mid.z - mid.oz * 0.2, y: 6.5,
        heading: Math.atan2(mid.ux, -mid.uz), vx: 0, vz: 0, speed: 0, spec: TRUCK_SPEC,
      });
      for (const [mode, contacts] of [['solo', soloC], ['fleet', fleetC]]) {
        const body = trailerPose();
        assert.equal(contacts.allows(body), false, `${mode}Contacts rejects trailer overlapping cable rail`);
        const bx = body.x, bz = body.z;
        contacts.resolve(body);
        assert.ok(Math.hypot(body.x - bx, body.z - bz) > 0.5, `${mode}Contacts pushes overlapping trailer out of cable rail`);
        assert.equal(contacts.allows(body), true, `${mode}Contacts resolved trailer pose is clear`);
      }
    }

    // Partial terrain: (a) edge ending 2 cm west of a post centre must omit that post; (b) interior gap must not bridge wires!
    {
      const probeStation = cable.runs[1].stations[Math.floor(cable.runs[1].stations.length / 2)];
      const edgeCutE = probeStation.e - 0.02;
      const edgeT = {
        dataRevision: 1, cartRoads: false, low, exag: 1.5, seaLevel: 0,
        drawnOver: () => 'edge-1',
        surfaceAt: (x) => (x + synthVillage[0] <= edgeCutE ? { level: 8, ground: 6.5 } : null),
        heightAt: (x) => (x + synthVillage[0] <= edgeCutE ? 6.5 : null),
        meshHeightAt: (x) => (x + synthVillage[0] <= edgeCutE ? 6.5 : null),
      };
      const edgeRails = new Guardrails({ roads: [], nearest: () => null }, edgeT);
      edgeRails.setCausewayCable(synth);
      edgeRails.update(new THREE.Vector3(probeStation.x, 10, probeStation.z));
      const eCable = edgeRails.cableRail;
      const em = new THREE.Matrix4();
      for (let i = 0; i < eCable.placedPosts; i++) {
        eCable.postsMesh.getMatrixAt(i, em);
        assert.ok(em.elements[12] + synthVillage[0] <= edgeCutE, `post ${i} with unsupported centre (2 cm past edge) omitted`);
      }
      edgeRails.setCausewayCable(null);

      // Interior gap [623000, 623120] unloaded while both west and east sides are loaded: zero posts in gap and zero triangles bridging gap!
      const gapLo = 623000, gapHi = 623120;
      const supported = (x) => { const e = x + synthVillage[0]; return e <= gapLo || e >= gapHi; };
      const gapT = {
        dataRevision: 1, cartRoads: false, low, exag: 1.5, seaLevel: 0,
        drawnOver: () => 'gap-1',
        surfaceAt: (x) => (supported(x) ? { level: 8, ground: 6.5 } : null),
        heightAt: (x) => (supported(x) ? 6.5 : null),
        meshHeightAt: (x) => (supported(x) ? 6.5 : null),
      };
      const gapRails = new Guardrails({ roads: [], nearest: () => null }, gapT);
      gapRails.setCausewayCable(synth);
      gapRails.update(new THREE.Vector3(623060 - synthVillage[0], 10, synthVillage[1] - 5055650));
      const gCable = gapRails.cableRail;
      let westPosts = 0, eastPosts = 0;
      for (let i = 0; i < gCable.placedPosts; i++) {
        gCable.postsMesh.getMatrixAt(i, em);
        const pe = em.elements[12] + synthVillage[0];
        assert.ok(pe <= gapLo || pe >= gapHi, `interior gap post ${i} (${pe.toFixed(1)}) never placed inside unloaded gap`);
        if (pe <= gapLo) westPosts++; else eastPosts++;
      }
      assert.ok(westPosts >= 50 && eastPosts >= 50, `interior gap keeps supported posts on both sides (${westPosts}/${eastPosts})`);
      const gPos = gCable.cablesMesh.geometry.getAttribute('position');
      const gIdx = gCable.cablesMesh.geometry.getIndex();
      for (let t = 0; t < gIdx.count; t += 3) {
        const es = [gPos.getX(gIdx.getX(t)), gPos.getX(gIdx.getX(t + 1)), gPos.getX(gIdx.getX(t + 2))].map(x => x + synthVillage[0]);
        assert.ok(Math.max(...es) <= gapLo + 1.0 || Math.min(...es) >= gapHi - 1.0,
          `interior gap triangle never bridges across unloaded gap (${es.map(v => v.toFixed(1)).join(',')})`);
      }
      gapRails.setCausewayCable(null);
    }

    // cowClearance agrees with animalPassage on cable rail.
    {
      const mid = cable.runs[0].stations[Math.floor(cable.runs[0].stations.length / 2)];
      assert.ok(rails.cowClearance({ x: mid.x, z: mid.z, heading: Math.atan2(mid.ux, -mid.uz), halfWidth: 0.45, halfLength: 1.1 }) < 0.05,
        'cowClearance detects body on cable rail');
      assert.ok(rails.cowClearance({ x: mid.roadX - mid.ox * 2.0, z: mid.roadZ - mid.oz * 2.0, heading: Math.atan2(mid.ux, -mid.uz), halfWidth: 0.45, halfLength: 1.1 }) > 1.0,
        'cowClearance clears body in lane');
    }

    rails.setCausewayCable(null);
  }
}

// 3b. CausewayFixtures & TroyTrailhead unit tests (run even without data/baked in CI).
{
  // CausewayFixtures: 1 draw call, zero textures, culled at pointtupper-start, custom towers + streetlights + solids.
  const customTowers = causewayCustomTowers();
  assert.equal(customTowers.length, 10, '10 causeway custom-silhouette transmission towers');
  assert.equal(customTowers.filter(t => t.doubleCircuit).length, 5, '5 double-circuit 3-crossarm L7004;L7003 towers');
  assert.equal(customTowers.filter(t => !t.doubleCircuit).length, 5, '5 single-circuit Y-top L6515 towers');

  for (const low of [false, true]) {
    let reads = 0;
    const fxT = {
      dataRevision: 1, low, exag: 1.5, seaLevel: 0,
      drawnOver: () => 'fx-1',
      heightAt: () => { reads++; return 6.5; },
      meshHeightAt: () => { reads++; return 6.5; },
    };
    const fx = new CausewayFixtures(synth, fxT, low);
    assert.equal(fx.group.children.length, 1, `CausewayFixtures uses 1 draw (${low ? 'LOW' : 'desktop'})`);
    assert.equal(fx.mesh.castShadow, false, 'CausewayFixtures opts out of shadow map');
    assert.equal(fx.mesh.material.map, null, 'CausewayFixtures uses zero textures');
    assert.ok(fx.nwLights.length >= 15, `NW causeway streetlight run has ${fx.nwLights.length} poles`);
    assert.ok(fx.solids.length >= fx.nwLights.length + 1, 'CausewayFixtures exposes streetlight and lock-building solids');
    const nearFar = fx.update(new THREE.Vector3(628151 - synthVillage[0], 10, synthVillage[1] - 5052750));
    assert.equal(nearFar, false, 'CausewayFixtures culled at pointtupper-start');
    assert.equal(fx.group.visible, false, 'CausewayFixtures group hidden when culled');
    assert.equal(reads, 0, 'culled CausewayFixtures performs zero height reads');
    const nearHere = fx.update(new THREE.Vector3(623100 - synthVillage[0], 10, synthVillage[1] - 5055680));
    assert.equal(nearHere, true, 'CausewayFixtures visible on causeway');
    assert.equal(fx.group.visible, true, 'CausewayFixtures group shown on causeway');
    assert.equal(fx.mesh.visible, true, 'CausewayFixtures mesh populated');
    const tris = triangleCount(fx.group);
    assert.ok(tris > 1500 && tris < (low ? 15000 : 30000), `CausewayFixtures ${low ? 'LOW' : 'desktop'} triangles bounded (${tris})`);
    // Lock building, weather mast, and approach W-beam solids all push overlapping cars out.
    const lockCar = { x: CAUSEWAY_FIXTURES.lockHouseE - synthVillage[0], z: synthVillage[1] - CAUSEWAY_FIXTURES.lockHouseN, vx: 0, vz: 0, speed: 0, heading: 0, spec: CAR_SPEC };
    const lx = lockCar.x, lz = lockCar.z;
    fx.resolveSolids(lockCar);
    assert.ok(Math.hypot(lockCar.x - lx, lockCar.z - lz) > 1.0, 'CausewayFixtures lock-building solid pushes out overlapping car');
    assert.ok(fx.solids.length >= fx.nwLights.length + fx.eastLights.length + 10, 'CausewayFixtures registers streetlights, weather mast, lock building, and W-beam solids');
    const mastSolid = fx.solids.find(s => Math.abs((s.x + synthVillage[0]) - CAUSEWAY_FIXTURES.weatherMastE) < 12 && Math.abs(s.half - 0.45) < 1e-6);
    assert.ok(mastSolid, 'CausewayFixtures includes weather-mast solid');
    const mastCar = { x: mastSolid.x, z: mastSolid.z, vx: 0, vz: 0, speed: 0, heading: 0, spec: CAR_SPEC };
    fx.resolveSolids(mastCar);
    assert.ok(Math.hypot(mastCar.x - mastSolid.x, mastCar.z - mastSolid.z) > 0.5, 'weather-mast solid pushes out overlapping car');
    const wbeamSolid = fx.solids.find(s => Math.abs(s.halfWidth - 0.22) < 1e-6);
    assert.ok(wbeamSolid, 'CausewayFixtures includes approach W-beam guardrail solids');
    const wbNx = Math.cos(wbeamSolid.heading), wbNz = Math.sin(wbeamSolid.heading);
    const wbCar = { x: wbeamSolid.x + wbNx * 0.25, z: wbeamSolid.z + wbNz * 0.25, vx: 0, vz: 0, speed: 0, heading: wbeamSolid.heading, spec: CAR_SPEC };
    const wbx = wbCar.x, wbz = wbCar.z;
    fx.resolveSolids(wbCar);
    assert.ok(Math.hypot(wbCar.x - wbx, wbCar.z - wbz) > 0.6, 'approach W-beam solid pushes out overlapping car');
    // Verify custom tower crossarms reach the wire attachment endpoints (L7004;L7003 >= 5.5 m at 0.66/0.79/0.92; L6515 at 1.00*H).
    const fxPos = fx.mesh.geometry.getAttribute('position');
    const fxWorldPts = [];
    for (let i = 0; i < fxPos.count; i++) fxWorldPts.push([fxPos.getX(i), fxPos.getY(i), fxPos.getZ(i)]);
    // Verify Canso Canal concrete walls, lock chamber walls, and closed NW+SE sector gates exist along the entire cut.
    const assertCanalWallPresent = (pts) => {
      for (const side of [-1, 1]) {
        const sStations = side < 0 ? [-220, -189, -120, -40, 40, 76, 130, 195] : [-380, -260, -189, -120, -40, 40, 76, 155, 230];
        for (const s0 of sStations) {
          const innerT = canalWallInnerT(s0, side);
          const copingY = -0.2 + (canalCopingRaw(s0, side) + 0.2) * 1.5; // fxT has seaLevel=0, exag=1.5 -> check >= 2.8 m
          let minY = Infinity, maxY = -Infinity;
          for (const [wx, wy, wz] of pts) {
            const p = canalProject(wx + synthVillage[0], synthVillage[1] - wz);
            if (Math.abs(p.s - s0) <= 26 && side * p.t >= innerT - 0.8 && side * p.t <= innerT + 8.5) {
              if (wy < minY) minY = wy;
              if (wy > maxY) maxY = wy;
            }
          }
          assert.ok(minY <= -1.2 && maxY >= 3.2, `canal concrete wall present at s=${s0} side=${side} (minY=${minY.toFixed(2)}, maxY=${maxY.toFixed(2)}, ref=${copingY.toFixed(2)})`);
        }
      }
      // Both NW (-189) and SE (+76) closed sector gates must span the canal centreline (|t| < 1 m).
      for (const gateS of [CANSO_LOCK.nwGateS, CANSO_LOCK.seGateS]) {
        let gatePts = 0;
        for (const [wx, wy, wz] of pts) {
          const p = canalProject(wx + synthVillage[0], synthVillage[1] - wz);
          if (Math.abs(p.s - gateS) <= 12 && Math.abs(p.t) <= 1.2 && wy >= 1.0) gatePts++;
        }
        assert.ok(gatePts >= 6, `closed steel sector gate spans canal centreline at s=${gateS} (${gatePts} verts)`);
      }
    };
    assertCanalWallPresent(fxWorldPts);
    if (!low) {
      // Mutant: stripping canal lock vertices must fail the missing lock-wall check.
      const withoutLock = fxWorldPts.filter(([wx, _wy, wz]) => {
        const p = canalProject(wx + synthVillage[0], synthVillage[1] - wz);
        return !(p.s >= -430 && p.s <= 270 && Math.abs(p.t) <= 36);
      });
      mustFail('missing Canso Canal lock walls rejected by wall check', () => assertCanalWallPresent(withoutLock));
    }
    for (const tw of fx.towers) {
      const tx = tw.e - synthVillage[0], tz = synthVillage[1] - tw.n;
      const baseY = tw.ground > 0 ? tw.ground * 1.5 : tw.ground;
      const ca = Math.cos(tw.yaw), sa = Math.sin(tw.yaw);
      const localX = (px, pz) => (px - tx) * ca - (pz - tz) * sa;
      if (tw.doubleCircuit) {
        for (const f of [0.66, 0.79, 0.92]) {
          const targetY = baseY + f * tw.height;
          let maxAbsX = 0;
          for (const [px, py, pz] of fxWorldPts) {
            if (Math.abs(py - targetY) <= 0.35 && Math.hypot(px - tx, pz - tz) < 8) maxAbsX = Math.max(maxAbsX, Math.abs(localX(px, pz)));
          }
          assert.ok(maxAbsX >= 5.6, `L7004;L7003 tower crossarm at ${f}H spans >= 5.6 m (${maxAbsX.toFixed(2)} m)`);
        }
      } else {
        const targetY = baseY + tw.height;
        let maxAbsX = 0;
        for (const [px, py, pz] of fxWorldPts) {
          if (Math.abs(py - targetY) <= 0.35 && Math.hypot(px - tx, pz - tz) < 7) maxAbsX = Math.max(maxAbsX, Math.abs(localX(px, pz)));
        }
        assert.ok(maxAbsX >= 4.2, `L6515 Y-top crossarm at 1.00H spans >= 4.2 m (${maxAbsX.toFixed(2)} m)`);
      }
    }
    fx.dispose();
  }

  // TallLandmarks.setCausewayCustomTowers hides/restores only causeway towers with zero draw-call change.
  {
    const tm = { origin: [591000, 5089000], size: 65536, mid: [618000, 5050000, 630000, 5062000], village: synthVillage };
    const tf = causewayTransmissionFile(tm);
    const tallT = { manifest: tm, exag: 1.5, seaLevel: 0, heightAt: () => null };
    const tl = new TallLandmarks(tf, tallT, false, {}, false, false, false, true);
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 1, 20000);
    cam.position.set(623100 - synthVillage[0], 10, synthVillage[1] - 5055680);
    tl.update(cam, 0);
    const powerMesh = tl.group.children.find(c => c.isInstancedMesh && c.count >= 10);
    assert.ok(powerMesh, 'TallLandmarks builds instanced causeway power towers');
    const m = new THREE.Matrix4();
    const visibleCount = () => {
      let n = 0;
      for (let i = 0; i < powerMesh.count; i++) { powerMesh.getMatrixAt(i, m); if (Math.abs(m.elements[5]) > 10) n++; }
      return n;
    };
    const total = powerMesh.count;
    assert.equal(visibleCount(), total, 'all generic towers visible when custom towers off');
    tl.setCausewayCustomTowers(true);
    assert.equal(visibleCount(), total - 10, 'exactly the 10 causeway towers are zero-scaled when custom towers active');
    tl.setCausewayCustomTowers(false);
    assert.equal(visibleCount(), total, 'all generic towers restored when leaving causeway');

    // Verify Port Hastings L7004;L7003 transition continuity: all 6 incoming & 6 outgoing wire ends meet at the exact
    // same 6 points on tower 4 (matching custom crossarms within 0.35 m) and at tower 5 (6-to-6, <= 0.01 m gap).
    {
      const wireLine = tl.group.children.find(c => c.isLineSegments);
      assert.ok(wireLine, 'TallLandmarks builds wire LineSegments');
      const wPos = wireLine.geometry.getAttribute('position');
      const fxT2 = { dataRevision: 1, low: false, exag: 1.5, seaLevel: 0, drawnOver: () => 'fx-2', heightAt: () => 6.5, meshHeightAt: () => 6.5 };
      const fx2 = new CausewayFixtures(synth, fxT2, false);
      fx2.update(new THREE.Vector3(623677 - synthVillage[0], 10, synthVillage[1] - 5056272));
      const fPos = fx2.mesh.geometry.getAttribute('position');
      const fxTris = [];
      for (let i = 0; i < fPos.count; i += 3) {
        const ax = fPos.getX(i), ay = fPos.getY(i), az = fPos.getZ(i);
        if (Math.hypot(ax - (623677.1 - synthVillage[0]), az - (synthVillage[1] - 5056271.79)) > 12) continue;
        fxTris.push(new THREE.Triangle(
          new THREE.Vector3(ax, ay, az),
          new THREE.Vector3(fPos.getX(i + 1), fPos.getY(i + 1), fPos.getZ(i + 1)),
          new THREE.Vector3(fPos.getX(i + 2), fPos.getY(i + 2), fPos.getZ(i + 2)),
        ));
      }
      const collectAt = (te, tn) => {
        const tx = te - synthVillage[0], tz = synthVillage[1] - tn;
        const inc = [], out = [];
        for (let i = 0; i < wPos.count; i += 2) {
          const ax = wPos.getX(i), ay = wPos.getY(i), az = wPos.getZ(i);
          const bx = wPos.getX(i + 1), by = wPos.getY(i + 1), bz = wPos.getZ(i + 1);
          const da = Math.hypot(ax - tx, az - tz), db = Math.hypot(bx - tx, bz - tz);
          if (da < 7.0 && db > 10.0) out.push([ax, ay, az]);
          else if (db < 7.0 && da > 10.0) inc.push([bx, by, bz]);
        }
        return { inc, out };
      };
      // Tower 4 (last custom 48 m causeway tower at 623677.1, 5056271.79): 6 incoming + 6 outgoing meet 1-to-1 and touch crossarms.
      const t4 = collectAt(623677.1, 5056271.79);
      assert.equal(t4.inc.length, 6, `tower 4 has 6 incoming wire endpoints (${t4.inc.length})`);
      assert.equal(t4.out.length, 6, `tower 4 has 6 outgoing wire endpoints (${t4.out.length})`);
      const probeV = new THREE.Vector3(), closestV = new THREE.Vector3();
      for (const pt of [...t4.inc, ...t4.out]) {
        probeV.set(pt[0], pt[1], pt[2]);
        let minMesh = Infinity;
        for (const tri of fxTris) {
          tri.closestPointToPoint(probeV, closestV);
          minMesh = Math.min(minMesh, probeV.distanceTo(closestV));
        }
        assert.ok(minMesh <= 0.15, `tower 4 wire endpoint lands on custom crossarm triangle (dist=${minMesh.toFixed(4)} m)`);
      }
      for (const p of t4.inc) {
        const best = Math.min(...t4.out.map(q => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
        assert.ok(best <= 0.01, `tower 4 incoming/outgoing wire pair meets cleanly (gap=${best.toFixed(4)} m)`);
      }
      // Tower 5 (first generic 36 m inland tower at 623725.52, 5056461.13): 6 incoming match all 6 outgoing 1-to-1.
      const t5 = collectAt(623725.52, 5056461.13);
      assert.equal(t5.inc.length, 6, `tower 5 has 6 incoming wire endpoints (${t5.inc.length})`);
      assert.equal(t5.out.length, 6, `tower 5 has 6 outgoing wire endpoints (${t5.out.length})`);
      for (const p of t5.inc) {
        const best = Math.min(...t5.out.map(q => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
        assert.ok(best <= 0.01, `tower 5 incoming/outgoing wire pair meets cleanly (gap=${best.toFixed(4)} m)`);
      }
      for (const q of t5.out) {
        const best = Math.min(...t5.inc.map(p => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
        assert.ok(best <= 0.01, `every tower 5 outgoing wire has a matching incoming wire (gap=${best.toFixed(4)} m)`);
      }
      fx2.dispose();
    }
  }

  // TroyTrailheadSite & TroyTrailhead: cansocauseway-only, gravel overlays, tree/grass exclusions, 1 draw call, solids.
  assert.equal(TroyTrailheadSite.forArea('pointtupper', synthVillage), null, 'TroyTrailheadSite absent in pointtupper');
  assert.equal(TroyTrailheadSite.forArea('mabou', synthVillage), null, 'TroyTrailheadSite absent in mabou');
  const troySite = TroyTrailheadSite.forArea('cansocauseway', synthVillage);
  assert.ok(troySite, 'TroyTrailheadSite active in cansocauseway');
  assert.equal(troySite.sites.length, 3, 'TroyTrailheadSite provides parking lot, access road and trail connector overlays');
  assert.equal(troySite.added.length, 1, 'TroyTrailheadSite registers Troy Station Road gravel access road');
  assert.equal(troySite.added[0].kind, 3, 'Troy Station access road is drivable gravel (kind 3)');
  assert.equal(drivable(troySite.added[0]), true, 'Troy Station Road passes Places drivable filter');
  const [lotE, lotN] = TROY_TRAILHEAD.lotCenter;
  const lotSurf = troySite.sites[0].surface(lotE - synthVillage[0], synthVillage[1] - lotN);
  assert.ok(lotSurf && lotSurf.kind === 8, 'Troy parking lot centre gets yard gravel surface');
  assert.equal(troySite.sites[0].height(lotE - synthVillage[0], synthVillage[1] - lotN, 7.2), TROY_TRAILHEAD.padGround, 'Troy parking lot levels sloped interior to flat padGround');
  const accessSurf = troySite.sites[1].surface(621452 - synthVillage[0], synthVillage[1] - 5060920);
  assert.ok(accessSurf && accessSurf.kind === 4 && accessSurf.gravelDrive === true, 'Troy access road gets gravel drive surface');
  assert.equal(troySite.sites[1].surface(621513 - synthVillage[0], synthVillage[1] - 5060968), null, 'Troy access flare never overwrites Highway 19 east shoulder');
  assert.equal(troySite.sites[1].surface(621509 - synthVillage[0], synthVillage[1] - 5060968), null, 'Troy access flare never overwrites Highway 19 asphalt centreline');
  assert.equal(troySite.excludesTree(lotE, lotN), true, 'Troy parking lot excludes trees');
  assert.equal(troySite.excludesGrass(lotE, lotN), true, 'Troy parking lot excludes grass');
  assert.equal(troySite.excludesTree(621600, 5061050), false, 'nearby hillside outside Troy trailhead keeps trees');

  // Verify mabouRoadOverrides returns a fresh array so appending Troy Station Road never mutates roadData.roads.
  {
    const orig = [{ id: 1, name: 'Highway 19', kind: 1, bridge: false, halfWidth: 3.6, pts: [[0, 0], [10, 0]] }];
    const copy = mabouRoadOverrides(orig, true, 'cansocauseway');
    assert.notEqual(copy, orig, 'mabouRoadOverrides returns a fresh array in cansocauseway');
    copy.push(...troySite.added);
    assert.equal(orig.length, 1, 'appending Troy Station Road never mutates original roadData.roads');
  }

  for (const low of [false, true]) {
    let reads = 0;
    const tT = {
      dataRevision: 1, low, exag: 1.5, seaLevel: 0,
      drawnOver: () => 'troy-1',
      heightAt: () => { reads++; return 8.0; },
      meshHeightAt: () => { reads++; return 8.0; },
    };
    const troy = new TroyTrailhead(troySite, tT, synthVillage, low);
    assert.equal(troy.group.children.length, 1, `TroyTrailhead uses 1 draw (${low ? 'LOW' : 'desktop'})`);
    assert.equal(troy.mesh.castShadow, false, 'TroyTrailhead opts out of shadow map');
    assert.equal(troy.mesh.material.map, null, 'TroyTrailhead uses zero textures');
    assert.ok(troy.solids.length >= 12, 'TroyTrailhead registers fence, bollard, sign, kiosk and shelter solids');
    // Verify wide sign/board/kiosk/shelter solids span wider across az (halfWidth) than along az (half).
    for (const [label, ptObj, minW, maxD] of [
      ['hwySign', TROY_TRAILHEAD.hwySign, 1.0, 0.3],
      ['infoBoard', TROY_TRAILHEAD.infoBoard, 0.6, 0.25],
      ['kiosk', TROY_TRAILHEAD.kiosk, 1.0, 0.35],
      ['shelter', TROY_TRAILHEAD.shelter, 1.5, 1.4],
    ]) {
      const s = troy.solids.find(x => Math.abs((x.x + synthVillage[0]) - ptObj.e) < 0.05 && Math.abs((synthVillage[1] - x.z) - ptObj.n) < 0.05);
      assert.ok(s && s.halfWidth >= minW && s.half <= maxD, `${label} solid aligned with rendered footprint (half=${s?.half}, halfWidth=${s?.halfWidth})`);
    }
    troy.update(new THREE.Vector3(623100 - synthVillage[0], 10, synthVillage[1] - 5055680));
    assert.equal(troy.group.visible, false, 'TroyTrailhead culled from Canso Causeway (>900 m)');
    assert.equal(reads, 0, 'culled TroyTrailhead performs zero height reads');
    troy.update(new THREE.Vector3(lotE - synthVillage[0], 10, synthVillage[1] - lotN));
    assert.equal(troy.group.visible, true, 'TroyTrailhead visible at parking lot');
    assert.equal(troy.mesh.visible, true, 'TroyTrailhead mesh built');
    const tris = triangleCount(troy.group);
    assert.ok(tris > 500 && tris < 8000, `TroyTrailhead ${low ? 'LOW' : 'desktop'} triangles bounded (${tris})`);
    // Every teal roof triangle (shelter + kiosk) must face upward (ny > 0.1) so back-face culling never hides roofs from uphill.
    {
      const posA = troy.mesh.geometry.getAttribute('position');
      const colA = troy.mesh.geometry.getAttribute('color');
      const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), nrm = new THREE.Vector3();
      let tealTris = 0;
      for (let i = 0; i < posA.count; i += 3) {
        // Teal roof colour (#1f8c68 -> linear green dominates red & blue).
        const r = colA.getX(i), g = colA.getY(i), b = colA.getZ(i);
        if (g > 0.20 && r < 0.05 && b > 0.10) {
          va.fromBufferAttribute(posA, i); vb.fromBufferAttribute(posA, i + 1); vc.fromBufferAttribute(posA, i + 2);
          ab.subVectors(vb, va); ac.subVectors(vc, va); nrm.crossVectors(ab, ac).normalize();
          assert.ok(nrm.y > 0.1, `Troy ${low ? 'LOW' : 'desktop'} teal roof triangle ${tealTris} faces upward (ny=${nrm.y.toFixed(3)})`);
          tealTris++;
        }
      }
      assert.equal(tealTris, 10, `Troy ${low ? 'LOW' : 'desktop'} builds all 10 upward-facing teal roof triangles (6 shelter + 4 kiosk)`);
    }
    // Shelter solid pushes an overlapping car out.
    const shCar = { x: TROY_TRAILHEAD.shelter.e - synthVillage[0], z: synthVillage[1] - TROY_TRAILHEAD.shelter.n, vx: 0, vz: 0, speed: 0, heading: 0, spec: CAR_SPEC };
    const sx = shCar.x, sz = shCar.z;
    troy.resolveSolids(shCar);
    assert.ok(Math.hypot(shCar.x - sx, shCar.z - sz) > 1.0, 'TroyTrailhead picnic shelter solid pushes out overlapping car');
    troy.dispose();
  }

  // Live world-update-fixture test: verify both causewayFixtures (forwarding near -> tall.setCausewayCustomTowers) and troyTrailhead run in drive & ending frames, and mutants removing either fail.
  {
    const { spy: spyWorldUpdates, current: currentMainSource } = await import(pathToFileURL(`${root}tools/world-update-fixture.mjs`).href);
    const mainSrc = currentMainSource();
    const runLiveUpdates = (src, ending) => {
      let customFlag = null;
      const res = spyWorldUpdates(src, ending, true, false, (ctx, trace) => {
        ctx.causewayFixtures = { update: (...a) => { trace('causewayFixtures')(...a); return true; } };
        ctx.troyTrailhead = { update: trace('troyTrailhead') };
        ctx.tall.setCausewayCustomTowers = v => { customFlag = v; trace('tall.setCausewayCustomTowers')(v); };
      });
      return { ...res, customFlag };
    };
    for (const ending of [false, true]) {
      const r = runLiveUpdates(mainSrc, ending);
      assert.ok(r.calls.includes('causewayFixtures'), `main.ts ${ending ? 'ending' : 'drive'} frame calls causewayFixtures.update`);
      assert.ok(r.calls.includes('troyTrailhead'), `main.ts ${ending ? 'ending' : 'drive'} frame calls troyTrailhead.update`);
      assert.equal(r.customFlag, true, `main.ts ${ending ? 'ending' : 'drive'} frame forwards near flag to tall.setCausewayCustomTowers`);
    }
    for (const [label, needle] of [
      ['causewayFixtures update row removed', `...(causewayFixtures ? [{ name: 'causewayFixtures', segment: 'landscape' as const, ending: true, update: () => { const near = causewayFixtures.update(camera.position); tall?.setCausewayCustomTowers(near); } }] : []),`],
      ['troyTrailhead update row removed', `...(troyTrailhead ? [{ name: 'troyTrailhead', segment: 'landscape' as const, ending: true, update: () => troyTrailhead.update(camera.position) }] : []),`],
    ]) {
      assert.equal(mainSrc.split(needle).length, 2, `unique main.ts anchor for mutant: ${label}`);
      const mutated = mainSrc.replace(needle, '');
      mustFail(`world-update mutant rejected: ${label}`, () => {
        const r = runLiveUpdates(mutated, false);
        assert.ok(r.calls.includes('causewayFixtures') && r.calls.includes('troyTrailhead') && r.customFlag === true);
      });
    }
  }
}

// 4. Real production Terrain, Props, and TallLandmarks audit on cansocauseway and pointtupper (when data/baked exists).
function assertPoleAudit(area, site, propsJson, hw, bridge, village) {
  const dummyTerrain = { heightAt: () => 5, surfaceAt: () => ({ level: 8, kind: 1, roadDist: 0, halfWidth: 3.6 }) };
  const rawProps = new Props(propsJson, village, dummyTerrain);
  const filteredProps = new Props(propsJson, village, dummyTerrain, undefined, [], new Map(), site.excludesPole);

  const hwPts = hw.pts.filter(([e]) => e >= CAUSEWAY_SPAN.poleMinE - 30 && e <= CAUSEWAY_SPAN.poleMaxE + 30);
  const orderedHw = hwPts[0][0] > hwPts[hwPts.length - 1][0] ? [...hwPts].reverse() : hwPts;
  const brPts = bridge ? (bridge.pts[0][0] <= bridge.pts[bridge.pts.length - 1][0] ? bridge.pts : [...bridge.pts].reverse()) : [];
  const corridor = [...orderedHw, ...brPts];
  const onCausewayCorridor = (wx, wz) => {
    const e = wx + village[0], n = village[1] - wz;
    const hit = pointPolylineDist(corridor, e, n);
    return hit.eAt >= CAUSEWAY_SPAN.poleMinE && hit.eAt <= CAUSEWAY_SPAN.poleMaxE
      && hit.signed >= -CAUSEWAY_SPAN.poleNwMax && hit.signed <= CAUSEWAY_SPAN.poleSeMax;
  };

  const rawCausewayPoles = rawProps.poleSites.filter(p => onCausewayCorridor(p.x, p.z));
  assert.ok(rawCausewayPoles.length >= 40, `${area}: production Props without exclusion has ${rawCausewayPoles.length} causeway poles`);
  const filteredCausewayPoles = filteredProps.poleSites.filter(p => onCausewayCorridor(p.x, p.z));
  assert.equal(filteredCausewayPoles.length, 0, `${area}: production Props removes all causeway poles from poleSites`);
  const filteredRailCauseway = filteredProps.railObstacles.filter(p => onCausewayCorridor(p.x, p.z));
  assert.equal(filteredRailCauseway.length, 0, `${area}: production Props removes all causeway poles from railObstacles`);
  assert.equal(filteredProps.mail.length, rawProps.mail.length, `${area}: all mailboxes preserved`);
  assert.equal(filteredProps.sites.length, rawProps.sites.length, `${area}: all community boxes preserved`);
  assert.ok(filteredProps.poleSites.some(p => { const e = p.x + village[0], n = village[1] - p.z; return e < CAUSEWAY_SPAN.poleMinE && e > 622500 && n > 5055350 && n < 5055450; }), `${area}: Aulds Cove shore poles kept`);
  assert.ok(filteredProps.poleSites.some(p => { const e = p.x + village[0], n = village[1] - p.z; return e > CAUSEWAY_SPAN.poleMaxE && e < 624150 && n > 5056050 && n < 5056350; }), `${area}: Port Hastings shore poles east of streetlight run kept`);
  const keptPoleKeys = new Set(propsJson.poles.filter(p => !site.excludesPole(p.x, p.y)).map(p => `${p.road}:${p.n}`));
  assert.equal(propsJson.serviceDrops.filter(d => !keptPoleKeys.has(`${d.road}:${d.n}`) && propsJson.poles.some(p => p.road === d.road && p.n === d.n)).length, 0, `${area}: zero service drops orphaned`);
  return { rawCount: rawCausewayPoles.length, rawProps, onCausewayCorridor };
}

async function loadAreaTiles(dir, manifest, site, levels, withCanopyClears = true, withRoadRepair = true) {
  const terrain = new Terrain(manifest, dir, {}, 1.5, 0);
  if (site) {
    const activeSite = withRoadRepair ? site : Object.assign(Object.create(Object.getPrototypeOf(site)), site, {
      prepareMesh: () => {},
    });
    const finalSite = withCanopyClears ? activeSite : Object.assign(Object.create(Object.getPrototypeOf(activeSite)), activeSite, {
      clearCanopy: () => false,
      treeAllowed: () => true,
      excludesCanopy: () => false,
    });
    terrain.sites.push(finalSite);
    terrain.coast = finalSite;
    if (withCanopyClears) terrain.canopyExcludes = finalSite.excludesCanopy;
  }
  const [vx, vy] = manifest.village;
  const loaded = new Map();
  for (const level of levels) {
    const tileSize = manifest.size / (1 << level);
    const list = manifest.levels?.[String(level)] ?? [];
    const keys = [];
    for (const k of list) {
      const [i, j] = k.split('_').map(Number);
      const x0 = manifest.origin[0] + i * tileSize - vx;
      const z0 = vy - (manifest.origin[1] - j * tileSize);
      if (x0 + tileSize < 622250 - vx || x0 > 623660 - vx || z0 + tileSize < vy - 5056150 || z0 > vy - 5055320) continue;
      await terrain.loadNow(level, i, j);
      keys.push([level, i, j]);
    }
    loaded.set(level, keys);
  }
  return { terrain, loaded };
}

function stripeCheck(terrain, manifest, hw, level, causewayRiprap, alphaScale = SHADER_ALPHA_SCALE) {
  const [vx, vy] = manifest.village;
  const tileSize = manifest.size / (1 << level);
  const mpp = tileSize / 256;
  const zero = manifest.roads?.encoding?.zero ?? 128;
  const ordered = hw.pts[0][0] > hw.pts[hw.pts.length - 1][0] ? [...hw.pts].reverse() : hw.pts;
  let checked = 0, misses = 0, ghostStripes = 0;
  for (let i = 1; i + 1 < ordered.length; i++) {
    const [e, n] = ordered[i];
    if (e < CAUSEWAY_SPAN.roadRepairMinE || e > CAUSEWAY_SPAN.roadRepairMaxE) continue;
    const de = ordered[i + 1][0] - ordered[i - 1][0], dn = ordered[i + 1][1] - ordered[i - 1][1];
    const len = Math.hypot(de, dn);
    const rx = dn / len, ry = -de / len;
    for (const side of [-1, 1]) {
      const target = 3.33;
      const se = e + side * target * rx, sn = n + side * target * ry;
      const wx = se - vx, wz = vy - sn;
      const ti = Math.floor((se - manifest.origin[0]) / tileSize);
      const tj = Math.floor((manifest.origin[1] - sn) / tileSize);
      const tile = terrain.tiles.get(`${level}/${ti}_${tj}`);
      if (!tile?.mesh || tile.mesh.material.uniforms.tRoad.value.image.width !== 257) continue;
      const bytes = tile.mesh.material.uniforms.tRoad.value.image.data;
      const sample = sampleShaderRoad(bytes, tile.x0, tile.z0, tile.size, wx, wz, mpp, zero, causewayRiprap, alphaScale);
      checked++;
      if (sample.rkind !== 1 || Math.abs(sample.rhalf - hw.halfWidth) > 0.1 || Math.abs(sample.rdist - target) > 0.2) misses++;
    }
    for (const off of [4.4, 5.1, 5.8, 6.5, 7.5, 8.5, 9.5, 10.5]) {
      const se = e + off * rx, sn = n + off * ry;
      const wx = se - vx, wz = vy - sn;
      const ti = Math.floor((se - manifest.origin[0]) / tileSize);
      const tj = Math.floor((manifest.origin[1] - sn) / tileSize);
      const tile = terrain.tiles.get(`${level}/${ti}_${tj}`);
      if (!tile?.mesh || tile.mesh.material.uniforms.tRoad.value.image.width !== 257) continue;
      const bytes = tile.mesh.material.uniforms.tRoad.value.image.data;
      const sample = sampleShaderRoad(bytes, tile.x0, tile.z0, tile.size, wx, wz, mpp, zero, causewayRiprap, alphaScale);
      if (sample.rkind === 1 && sample.rdist >= 3.22 && sample.rdist <= 3.44) ghostStripes++;
    }
  }
  return { checked, misses, ghostStripes };
}

function canopyAudit(terrain, manifest, hw) {
  const [vx, vy] = manifest.village;
  const tileSize = manifest.size / 256;
  const ordered = hw.pts[0][0] > hw.pts[hw.pts.length - 1][0] ? [...hw.pts].reverse() : hw.pts;
  let maxCanopy = 0, maxMeshHull = 0, spikesOver5m = 0;
  for (let i = 1; i + 1 < ordered.length; i += 2) {
    const [e, n] = ordered[i];
    if (e < 622800 || e > 623530 || n < 5055410 || n > 5056040) continue;
    const de = ordered[i + 1][0] - ordered[i - 1][0], dn = ordered[i + 1][1] - ordered[i - 1][1];
    const len = Math.hypot(de, dn);
    const rx = dn / len, ry = -de / len;
    for (const off of [-14, -10, 14, 18]) {
      const se = e + off * rx, sn = n + off * ry;
      const ti = Math.floor((se - manifest.origin[0]) / tileSize);
      const tj = Math.floor((manifest.origin[1] - sn) / tileSize);
      const tile = terrain.tiles.get(`8/${ti}_${tj}`);
      if (!tile?.canopy || !tile.mesh) continue;
      const a = Math.max(0, Math.min(256, Math.round(se - vx - tile.x0)));
      const b = Math.max(0, Math.min(256, Math.round(vy - sn - tile.z0)));
      const c = tile.canopy[b * 257 + a];
      if (c > maxCanopy) maxCanopy = c;
      if (c > 5) spikesOver5m++;
      const posAttr = tile.mesh.geometry.getAttribute('position');
      const gndAttr = tile.mesh.geometry.getAttribute('ground');
      const nGrid = Math.round(Math.sqrt(posAttr.count));
      const seg = nGrid - 3;
      const step = 256 / seg;
      const ga = Math.min(seg, Math.round(a / step)) + 1;
      const gb = Math.min(seg, Math.round(b / step)) + 1;
      const vIdx = gb * nGrid + ga;
      const hull = posAttr.getY(vIdx) - gndAttr.getX(vIdx);
      if (hull > maxMeshHull) maxMeshHull = hull;
    }
  }
  return { maxCanopy, maxMeshHull, spikesOver5m };
}

let bakedChecked = 0;
for (const area of ['cansocauseway', 'pointtupper']) {
  const dir = `${root}data/baked/areas/${area}`;
  if (!existsSync(`${dir}/manifest.json`)) continue;
  bakedChecked++;
  const manifest = read(`${dir}/manifest.json`);
  const roads = read(`${dir}/roads.json`).roads;
  const propsJson = read(`${dir}/props.json`);
  const tallJson = read(`${dir}/tall.json`);
  const site = CausewaySite.forArea(area, roads, manifest.village, manifest.roads?.encoding);
  assert.ok(site, `${area}: CausewaySite constructed from real baked roads`);

  const hw = roads.find(r => r.name === 'Highway 104' && !r.bridge && r.pts.some(([e, n]) => e >= 622800 && e <= 623500 && n >= 5055400 && n <= 5056050));
  const rr = roads.find(r => r.name === 'Railroad' && r.pts.some(([e, n]) => e >= 622800 && e <= 623500 && n >= 5055400 && n <= 5056050));
  const bridge = roads.find(r => r.name === 'Highway 104' && r.bridge && r.pts.some(([e, n]) => e >= 623620 && e <= 623720 && n >= 5056070 && n <= 5056120));
  assert.ok(hw && rr, `${area}: Highway 104 and Railroad present`);

  // A. Real Props audit + real mutant (unfiltered Props fails).
  const { rawCount, rawProps, onCausewayCorridor } = assertPoleAudit(area, site, propsJson, hw, bridge, manifest.village);
  mustFail(`${area}: unfiltered Props leaves causeway poles`, () => {
    assert.equal(rawProps.poleSites.filter(p => onCausewayCorridor(p.x, p.z)).length, 0);
  });

  // B. Real TallLandmarks audit: desktop merged + phone LOW Off + phone LOW Coarse + exact configured heights (48 m / 40 m).
  const merged = mergeStraitTall(tallJson);
  const dbl = merged.lines.find(l => l.ref === 'L7004;L7003');
  const sgl = merged.lines.find(l => l.ref === 'L6515');
  assert.ok(dbl && dbl.circuits === 2, `${area}: L7004;L7003 double-circuit present`);
  assert.ok(sgl && sgl.circuits === 1, `${area}: L6515 single-circuit present`);
  const dblCauseway = dbl.towers.filter(t => t.e >= 622900 && t.e <= 623600);
  const sglCauseway = sgl.towers.filter(t => t.e >= 622900 && t.e <= 623600);
  assert.ok(dblCauseway.length >= 3 && dblCauseway.every(t => t.height === 48 && t.kind === 'double'), `${area}: L7004;L7003 causeway towers are 48 m double-circuit`);
  assert.ok(sglCauseway.length >= 3 && sglCauseway.every(t => t.height === 40), `${area}: L6515 causeway towers are 40 m`);

  const tallStubTerrain = { manifest, seaLevel: 0, exag: 1.5, heightAt: () => null };
  const lowOffTall = new TallLandmarks(causewayTransmissionFile(manifest), tallStubTerrain, true, {}, false, false, false, true);
  assert.ok(lowOffTall.group.children.some(c => c.isInstancedMesh) && lowOffTall.group.children.some(c => c.isLineSegments), `${area}: phone LOW Off renders causeway towers and wires`);
  assert.ok(triangleCount(lowOffTall.group) < 1000, `${area}: phone LOW Off causeway triangles < 1000`);
  const lowCoarseTall = new TallLandmarks(tallJson, tallStubTerrain, true, {}, false, false, true, true);
  assert.ok(lowCoarseTall.group.children.some(c => c.isInstancedMesh) && lowCoarseTall.group.children.some(c => c.isLineSegments), `${area}: phone LOW Coarse renders causeway towers and wires`);
  assert.equal(lowCoarseTall.turbineCount, tallJson.turbines.filter(p => p.ground !== null).length, `${area}: phone LOW Coarse keeps turbineCount`);
  for (const t of [lowOffTall, lowCoarseTall]) for (const m of t.group.children) { m.geometry?.dispose(); m.material?.dispose(); }

  // C. Real production Terrain audit across L8, L7, L6, L5, AND L4 (tile without baked road data!).
  const { terrain: baseT } = await loadAreaTiles(dir, manifest, null, [8, 7, 6, 5, 4]);
  const { terrain: fixedT, loaded: fixedLoaded } = await loadAreaTiles(dir, manifest, site, [8, 7, 6, 5, 4]);
  const [vx, vy] = manifest.village;

  // C0. Road-free L4 tile keeps t.road === null and untouched shared empty noRoad texture (no 264 KB allocation or synthetic texels).
  const l4Keys = fixedLoaded.get(4) ?? [];
  assert.ok(l4Keys.length >= 1, `${area}: loaded L4 tile overlapping causeway without baked road data`);
  for (const [lvl, ti, tj] of l4Keys) {
    const k = `${lvl}/${ti}_${tj}`;
    const bTile = baseT.tiles.get(k), fTile = fixedT.tiles.get(k);
    assert.equal(bTile.road, null, `${area} ${k}: baseline L4 tile has no road field`);
    assert.equal(fTile.road, null, `${area} ${k}: CausewaySite keeps road-free L4 tile t.road === null`);
    const texData = fTile.mesh.material.uniforms.tRoad.value.image.data;
    assert.ok(texData.every(v => v === 0), `${area} ${k}: road-free L4 tile keeps shared empty road texture untouched`);
  }

  // C1. Exact surveyed ground heights preserved & riprap weights applied on slopes (flat on asphalt).
  let slopeSamples = 0;
  const orderedHw = hw.pts[0][0] > hw.pts[hw.pts.length - 1][0] ? [...hw.pts].reverse() : hw.pts;
  for (let i = 1; i + 1 < orderedHw.length; i += 8) {
    const [e, n] = orderedHw[i];
    if (e < 622800 || e > 623520 || n < 5055400 || n > 5056050) continue;
    const de = orderedHw[i + 1][0] - orderedHw[i - 1][0], dn = orderedHw[i + 1][1] - orderedHw[i - 1][1];
    const len = Math.hypot(de, dn);
    const rx = dn / len, ry = -de / len;
    const hx = e - vx, hz = vy - n;
    assert.equal(fixedT.heightAt(hx, hz), baseT.heightAt(hx, hz), `${area}: Highway 104 height preserved`);
    assert.equal(site.weights(hx, hz, 4.5, 0.02)[3], 0, `${area}: Highway 104 asphalt stays flat (no riprap normal bleed)`);
    for (const off of [-14, 18]) {
      const pe = e + off * rx, pn = n + off * ry;
      const wx = pe - vx, wz = vy - pn;
      assert.equal(fixedT.heightAt(wx, wz), baseT.heightAt(wx, wz), `${area}: slope height preserved`);
      const w = site.weights(wx, wz, 2.5, 0.3)[3];
      assert.ok(w > 0.9, `${area}: causeway slope (${pe.toFixed(0)}, ${pn.toFixed(0)}) has riprap weight ${w.toFixed(2)}`);
      slopeSamples++;
    }
  }
  assert.ok(slopeSamples >= 40, `${area}: checked ${slopeSamples} causeway slope points`);

  // C2. CPU t.road bytes AND GPU tRoad RGB channels AND surfaceAt are 100% preserved everywhere.
  for (const level of [8, 7, 6, 5]) {
    for (const [lvl, ti, tj] of fixedLoaded.get(level) ?? []) {
      const k = `${lvl}/${ti}_${tj}`;
      const bTile = baseT.tiles.get(k), fTile = fixedT.tiles.get(k);
      if (!bTile?.road) { assert.equal(fTile?.road, null, `${area} ${k}: null road preserved`); continue; }
      assert.equal(Buffer.compare(Buffer.from(bTile.road), Buffer.from(fTile.road)), 0, `${area} ${k}: CPU t.road bit-identical to baseline`);
      const bGpu = bTile.mesh.material.uniforms.tRoad.value.image.data;
      const fGpu = fTile.mesh.material.uniforms.tRoad.value.image.data;
      for (let p = 0; p < bGpu.length; p += 4) {
        assert.equal(fGpu[p], bGpu[p], `${area} ${k}: GPU tRoad.r preserved`);
        assert.equal(fGpu[p + 1], bGpu[p + 1], `${area} ${k}: GPU tRoad.g preserved`);
        assert.equal(fGpu[p + 2], bGpu[p + 2], `${area} ${k}: GPU tRoad.b preserved`);
      }
    }
  }
  for (const [label, pe, pn] of [
    ['beside Railroad E623243 N5055812', 623243, 5055812],
    ['outside Highway 104 lane E622316.891 N5055520.787', 622316.891, 5055520.787],
  ]) {
    const baseSurf = baseT.surfaceAt(pe - vx, vy - pn);
    const fixedSurf = fixedT.surfaceAt(pe - vx, vy - pn);
    assert.ok(baseSurf && fixedSurf, `${area}: surfaceAt available at ${label}`);
    assert.equal(fixedSurf.kind, baseSurf.kind, `${area}: surfaceAt kind preserved at ${label}`);
    assert.ok(Math.abs(fixedSurf.roadDist - baseSurf.roadDist) < 1e-6, `${area}: surfaceAt roadDist preserved at ${label}`);
    assert.ok(Math.abs(fixedSurf.halfWidth - baseSurf.halfWidth) < 1e-6, `${area}: surfaceAt halfWidth preserved at ${label}`);
  }

  // C3. Rendered Railroad center & edge paint outside Highway 104 stays 100% unmodified at L8!
  {
    const tileSize = manifest.size / 256, zero = manifest.roads?.encoding?.zero ?? 128;
    const probePoints = [
      ['Railroad center E622307.45 N5055524.49', 622307.45, 5055524.49],
      ['Railroad shoulder E622385.46 N5055462.48', 622385.46, 5055462.48],
    ];
    for (const [label, pe, pn] of probePoints) {
      const ti = Math.floor((pe - manifest.origin[0]) / tileSize), tj = Math.floor((manifest.origin[1] - pn) / tileSize);
      const bTile = baseT.tiles.get(`8/${ti}_${tj}`), fTile = fixedT.tiles.get(`8/${ti}_${tj}`);
      const bs = sampleShaderRoad(bTile.mesh.material.uniforms.tRoad.value.image.data, bTile.x0, bTile.z0, bTile.size, pe - vx, vy - pn, 1, zero, false);
      const fs = sampleShaderRoad(fTile.mesh.material.uniforms.tRoad.value.image.data, fTile.x0, fTile.z0, fTile.size, pe - vx, vy - pn, 1, zero, true);
      assert.equal(fs.rkind, bs.rkind, `${area}: ${label} rkind preserved (${fs.rkind} vs ${bs.rkind})`);
      assert.ok(Math.abs(fs.rdist - bs.rdist) < 1e-6, `${area}: ${label} rdist preserved (${fs.rdist} vs ${bs.rdist})`);
      assert.ok(Math.abs(fs.rhalf - bs.rhalf) < 1e-6, `${area}: ${label} rhalf preserved (${fs.rhalf} vs ${bs.rhalf})`);
    }
    // Also verify sampled Railroad center and 2.2 m edge points along the entire causeway outside Highway 104 (> 4.0 m).
    // pipeline/25_bake_road_fields.py gives Highway 104 its carriageway (3.6 m) plus CLAIM_MARGIN (0.75 m), so texels
    // within 3.6 + 0.75 m plus one texel can be highway in the baked field itself.
    const mpp = tileSize / 256;
    const hwClaimLimit = 3.6 + 0.75 + mpp;
    const assertRailroadLine = (sampleFixed) => {
      let railChecked = 0, firstRailSample = null;
      for (let i = 1; i + 1 < rr.pts.length; i += 3) {
        const [e, n] = rr.pts[i];
        if (e < CAUSEWAY_SPAN.roadRepairMinE || e > CAUSEWAY_SPAN.roadRepairMaxE) continue;
        const de = rr.pts[i + 1][0] - rr.pts[i - 1][0], dn = rr.pts[i + 1][1] - rr.pts[i - 1][1], len = Math.hypot(de, dn);
        const rx = dn / len, ry = -de / len;
        for (const off of [0, 2.2]) {
          const pe = e + off * rx, pn = n + off * ry;
          const hwDist = pointPolylineDist(orderedHw, pe, pn).dist;
          if (hwDist <= 4.0) continue;
          const ti = Math.floor((pe - manifest.origin[0]) / tileSize), tj = Math.floor((manifest.origin[1] - pn) / tileSize);
          const bTile = baseT.tiles.get(`8/${ti}_${tj}`), fTile = fixedT.tiles.get(`8/${ti}_${tj}`);
          if (!bTile?.mesh || !fTile?.mesh) continue;
          const bs = sampleShaderRoad(bTile.mesh.material.uniforms.tRoad.value.image.data, bTile.x0, bTile.z0, bTile.size, pe - vx, vy - pn, mpp, zero, false);
          const fs = sampleFixed(fTile, pe, pn);
          if (bs.rkind === 1) {
            assert.equal(fs.rkind, 1, `${area}: highway-claimed sample (${pe.toFixed(0)},${pn.toFixed(0)}) stays highway`);
            assert.ok(Math.abs(fs.rhalf - bs.rhalf) < 1e-6, `${area}: highway-claimed sample (${pe.toFixed(0)},${pn.toFixed(0)}) rhalf preserved`);
            assert.ok(Math.abs(fs.rdist - hwDist) <= 0.15, `${area}: highway-claimed sample (${pe.toFixed(0)},${pn.toFixed(0)}) rdist tracks Highway 104 (${fs.rdist.toFixed(3)} vs ${hwDist.toFixed(3)} m)`);
            assert.ok(hwDist <= hwClaimLimit, `${area}: highway-claimed sample (${pe.toFixed(0)},${pn.toFixed(0)}) lies inside 3.6 + 0.75 m + 1 texel (${hwDist.toFixed(2)} m <= ${hwClaimLimit.toFixed(2)} m)`);
            continue;
          }
          assert.equal(fs.rkind, bs.rkind, `${area}: Railroad (${pe.toFixed(0)},${pn.toFixed(0)}) rkind preserved`);
          assert.ok(Math.abs(fs.rdist - bs.rdist) < 1e-6, `${area}: Railroad (${pe.toFixed(0)},${pn.toFixed(0)}) rdist preserved`);
          assert.ok(Math.abs(fs.rhalf - bs.rhalf) < 1e-6, `${area}: Railroad (${pe.toFixed(0)},${pn.toFixed(0)}) rhalf preserved`);
          if (!firstRailSample) firstRailSample = { tile: fTile, pe, pn };
          railChecked++;
        }
      }
      assert.ok(railChecked >= 40, `${area}: verified ${railChecked} Railroad center and edge shader samples preserved`);
      return { railChecked, firstRailSample };
    };
    const { firstRailSample } = assertRailroadLine((fTile, pe, pn) =>
      sampleShaderRoad(fTile.mesh.material.uniforms.tRoad.value.image.data, fTile.x0, fTile.z0, fTile.size, pe - vx, vy - pn, mpp, zero, true));
    // Prove the repaired check still fails when railroad paint is really changed.
    {
      const src = firstRailSample.tile.mesh.material.uniforms.tRoad.value.image.data;
      const u = (firstRailSample.pe - vx - firstRailSample.tile.x0) / firstRailSample.tile.size;
      const v = (vy - firstRailSample.pn - firstRailSample.tile.z0) / firstRailSample.tile.size;
      const rx0 = Math.min(Math.floor(u * 256), 255), ry0 = Math.min(Math.floor(v * 256), 255);
      const ix = (u * 256 - rx0) < 0.5 ? rx0 : rx0 + 1;
      const iy = (v * 256 - ry0) < 0.5 ? ry0 : ry0 + 1;
      const k = (iy * 257 + ix) * 4;
      const mutDist = new Uint8Array(src);
      mutDist[k] = mutDist[k] > 128 ? mutDist[k] - 2 : mutDist[k] + 2;
      mustFail(`${area}: shifted railroad rdist fails repaired Railroad check`, () => {
        assertRailroadLine((fTile, pe, pn) => {
          const bytes = fTile === firstRailSample.tile ? mutDist : fTile.mesh.material.uniforms.tRoad.value.image.data;
          return sampleShaderRoad(bytes, fTile.x0, fTile.z0, fTile.size, pe - vx, vy - pn, mpp, zero, true);
        });
      });
      const mutKind = new Uint8Array(src);
      mutKind[k + 2] = 1;
      mustFail(`${area}: railroad texel overwritten as highway fails repaired Railroad check`, () => {
        assertRailroadLine((fTile, pe, pn) => {
          const bytes = fTile === firstRailSample.tile ? mutKind : fTile.mesh.material.uniforms.tRoad.value.image.data;
          return sampleShaderRoad(bytes, fTile.x0, fTile.z0, fTile.size, pe - vx, vy - pn, mpp, zero, true);
        });
      });
      mustFail(`${area}: wider shader highway cutoff (6.0 m) fails repaired Railroad check`, () => {
        assertRailroadLine((fTile, pe, pn) =>
          sampleShaderRoad(fTile.mesh.material.uniforms.tRoad.value.image.data, fTile.x0, fTile.z0, fTile.size, pe - vx, vy - pn, mpp, zero, true, SHADER_ALPHA_SCALE, 6.0));
      });
    }
  }

  // C4. Real baked 8/*.png canopy clearing (with exact 128-segment L8 mesh stride) + real in-memory mutant.
  const baseCanopy = canopyAudit(baseT, manifest, hw);
  assert.ok(baseCanopy.spikesOver5m >= 5 && baseCanopy.maxMeshHull > 4, `${area}: baked 8/*.png has overhead-wire DSM canopy spikes before fix (max ${baseCanopy.maxCanopy.toFixed(1)} m, hull ${baseCanopy.maxMeshHull.toFixed(1)} m)`);
  const fixedCanopy = canopyAudit(fixedT, manifest, hw);
  assert.equal(fixedCanopy.maxCanopy, 0, `${area}: production Terrain clears all causeway slope canopy`);
  assert.equal(fixedCanopy.maxMeshHull, 0, `${area}: production Terrain flattens all causeway wire-hull mounds`);
  const { terrain: noCanopyClearT } = await loadAreaTiles(dir, manifest, site, [8], false, true);
  mustFail(`${area}: disabling clearCanopy/treeAllowed/excludesCanopy lets DSM canopy mounds return`, () => {
    const res = canopyAudit(noCanopyClearT, manifest, hw);
    assert.equal(res.maxCanopy, 0);
    assert.equal(res.maxMeshHull, 0);
  });

  // C5. Exact shader bilinear white-edge stripe interpolation across the FULL repair span and gravel seam at L8, L7, L6, AND L5.
  for (const level of [8, 7, 6, 5]) {
    const before = stripeCheck(baseT, manifest, hw, level, false);
    const after = stripeCheck(fixedT, manifest, hw, level, true);
    assert.ok(before.checked >= 200, `${area} L${level}: sampled ${before.checked} full-span stripe positions`);
    if (level === 7) {
      // #395 (CLAIM_MARGIN + MODERN_ROAD_PAINT) already eliminates L8's pre-fix stripe misses and ghosts, and cuts
      // L7 from ~160 down to 10-14 misses plus 6 ghosts; CausewaySite's runtime repair still brings L7/L6/L5 to 0/0.
      assert.ok(before.misses >= 10 && before.ghostStripes >= 5, `${area} L7: pre-fix baked road field still has ${before.misses} misses and ${before.ghostStripes} ghosts (proves regression)`);
    } else if (level <= 6) {
      assert.ok(before.misses >= 20, `${area} L${level}: pre-fix baked road field has ${before.misses} stripe misses (proves regression)`);
    }
    assert.equal(after.misses, 0, `${area} L${level}: post-fix full-span interpolated white stripe matches within 0.2 m (${after.misses}/${after.checked} misses)`);
    assert.equal(after.ghostStripes, 0, `${area} L${level}: zero ghost white stripes on gravel/track seam`);
  }
  const { terrain: noRoadRepairT } = await loadAreaTiles(dir, manifest, site, [8, 7, 5], true, false);
  mustFail(`${area}: disabling prepareMesh leaves PNG alpha at 255 and fails L5 stripe check`, () => {
    assert.equal(stripeCheck(noRoadRepairT, manifest, hw, 5, true).misses, 0);
  });
  mustFail(`${area}: disabling shader road repair lets L7 stripe misses and ghosts return`, () => {
    const res = stripeCheck(fixedT, manifest, hw, 7, false);
    assert.equal(res.misses, 0);
    assert.equal(res.ghostStripes, 0);
  });
  mustFail(`${area}: mismatched shader alpha decoder scale (25.5 vs ${SHADER_ALPHA_SCALE}) fails stripe check`, () => {
    assert.equal(stripeCheck(fixedT, manifest, hw, 5, true, 25.5).misses, 0);
  });

  // Height-regression mutant: raising ground by 0.5 m with real exag = 1.5 must fail the height-preservation assertion.
  {
    const raisedSite = Object.assign(Object.create(Object.getPrototypeOf(site)), site, {
      samplesTerrain: undefined,
      height: (_x, _z, surveyed) => surveyed + 0.5,
    });
    const { terrain: raisedT } = await loadAreaTiles(dir, manifest, raisedSite, [8], true, true);
    const [sampleE, sampleN] = orderedHw.find(([e]) => e >= 623000 && e <= 623200);
    mustFail(`${area}: 0.5 m ground shift fails height-preservation check at exag=1.5`, () => {
      assert.equal(raisedT.heightAt(sampleE - vx, vy - sampleN), baseT.heightAt(sampleE - vx, vy - sampleN));
    });
  }

  // C6. Real baked terrain grounding, transformed-geometry clearance, size range, LOD switch and local-only refit.
  {
    for (const tile of fixedT.tiles.values()) if (tile.mesh) {
      tile.mesh.visible = true;
      tile.mesh.material.uniforms.hideQuad.value.set(0, 0, 0, 0);
    }
    const camNear = new THREE.Vector3(623100 - vx, 10, vy - 5055680);
    const camPtStart = new THREE.Vector3(628151 - vx, 10, vy - 5052750);
    const towerSolids = new TallLandmarks(causewayTransmissionFile(manifest), { manifest, seaLevel: 0, exag: 1.5, heightAt: () => null }, false, {}, false, false, false, true);
    const towers = causewayTowerFootprints();
    // Verify derived footprints match real TallLandmarks solids on the causeway.
    for (const t of towers) {
      const tx = t.e - vx, tz = vy - t.n;
      const match = towerSolids.solids.find(s => Math.hypot(s.x - tx, s.z - tz) < 0.05);
      assert.ok(match && Math.abs(match.half - t.half) < 1e-6, `${area}: tower footprint matches TallLandmarks solid (${t.e.toFixed(1)}, ${t.n.toFixed(1)})`);
    }
    for (const m of towerSolids.group.children) { m.geometry?.dispose(); m.material?.dispose(); }

    const verifyTransformedRocks = (boulders, terrainRef, label) => {
      const posAttr = boulders.mesh.geometry.getAttribute('position');
      const mat = new THREE.Matrix4(), v = new THREE.Vector3();
      const spans = [];
      let minSpan = Infinity, maxSpan = 0;
      for (let i = 0; i < boulders.placed; i++) {
        boulders.mesh.getMatrixAt(i, mat);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        const ptsXZ = [];
        for (let vi = 0; vi < posAttr.count; vi++) {
          v.fromBufferAttribute(posAttr, vi).applyMatrix4(mat);
          if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
          if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
          ptsXZ.push([v.x, v.z]);
          const ve = v.x + vx, vn = vy - v.z;
          assert.ok(site.highwayDistance(ve, vn) >= site.hwHalfWidth + 1.10, `${label}: vertex ${i} clears Highway 104`);
          assert.ok(site.railDistance(ve, vn) >= 3.0, `${label}: vertex ${i} clears 3.0 m Railroad buffer`);
          for (const t of towers) {
            const dx = Math.abs(ve - t.e), dn = Math.abs(vn - t.n);
            assert.ok(Math.max(dx, dn) > t.half && Math.hypot(dx, dn) > t.half * Math.SQRT2, `${label}: vertex ${i} clears TallLandmarks tower base`);
          }
        }
        let span2 = 0;
        for (let a = 0; a < ptsXZ.length; a++) for (let b = a + 1; b < ptsXZ.length; b++) {
          const d2 = (ptsXZ[a][0] - ptsXZ[b][0]) ** 2 + (ptsXZ[a][1] - ptsXZ[b][1]) ** 2;
          if (d2 > span2) span2 = d2;
        }
        const span = Math.sqrt(span2);
        assert.ok(span >= 0.499 && span <= 2.001, `${label}: stone ${i} horizontal span ${span.toFixed(3)} m stays inside 0.50-2.00 m`);
        spans.push(span);
        if (span < minSpan) minSpan = span;
        if (span > maxSpan) maxSpan = span;
        const cx = mat.elements[12], cz = mat.elements[14];
        const yc = terrainRef.meshHeightAt(cx, cz, true);
        assert.ok(yc !== null, `${label}: placed stone ${i} sits on drawn mesh`);
        const r = Math.max(Math.abs(maxX - cx), Math.abs(cx - minX), Math.abs(maxZ - cz), Math.abs(cz - minZ));
        const ys = [yc, terrainRef.meshHeightAt(cx + r, cz, true), terrainRef.meshHeightAt(cx - r, cz, true), terrainRef.meshHeightAt(cx, cz + r, true), terrainRef.meshHeightAt(cx, cz - r, true)].filter(y => y !== null);
        const yMin = Math.min(...ys);
        assert.ok(minY <= yMin + 0.02, `${label}: stone ${i} embeds into slope (minY=${minY.toFixed(2)} vs yMin=${yMin.toFixed(2)})`);
        assert.ok(maxY >= yc + 0.08 && maxY <= yc + 2.0, `${label}: stone ${i} top protrudes realistically (maxY=${maxY.toFixed(2)} vs yc=${yc.toFixed(2)})`);
      }
      spans.sort((a, b) => a - b);
      const med = spans[Math.floor(spans.length / 2)];
      assert.ok(minSpan >= 0.499 && maxSpan <= 2.001 && med >= 0.65 && med <= 1.85, `${label}: stone footprints in strict 0.5-2.0 m riprap range (min=${minSpan.toFixed(2)}m, med=${med.toFixed(2)}m, max=${maxSpan.toFixed(2)}m)`);
    };

    // Verify interpolated L8 coast.w at the Highway 104 3.33 m white edge stripe stays minimal (<= 6 samples > 0.10).
    {
      let stripeSamples = 0, stripeLeaks = 0;
      const tileSize = manifest.size / 256;
      for (let i = 1; i + 1 < orderedHw.length; i++) {
        const [e, n] = orderedHw[i];
        if (e < CAUSEWAY_SPAN.nwMinE || e > CAUSEWAY_SPAN.seMaxE) continue;
        const de = orderedHw[i + 1][0] - orderedHw[i - 1][0], dn = orderedHw[i + 1][1] - orderedHw[i - 1][1];
        const len = Math.hypot(de, dn), rx = dn / len, ry = -de / len;
        for (const side of [-1, 1]) {
          const se = e + side * 3.33 * rx, sn = n + side * 3.33 * ry;
          const wx = se - vx, wz = vy - sn;
          const ti = Math.floor((se - manifest.origin[0]) / tileSize), tj = Math.floor((manifest.origin[1] - sn) / tileSize);
          const tile = fixedT.tiles.get(`8/${ti}_${tj}`);
          const coastAttr = tile?.mesh?.geometry?.getAttribute('coast');
          if (!tile?.mesh || !coastAttr) continue;
          const nGrid = Math.round(Math.sqrt(coastAttr.count)), seg = nGrid - 3;
          const fa = ((wx - tile.x0) / tile.size) * seg, fb = ((wz - tile.z0) / tile.size) * seg;
          const ia = Math.max(0, Math.min(seg - 1, Math.floor(fa))), ib = Math.max(0, Math.min(seg - 1, Math.floor(fb)));
          const u = fa - ia, v = fb - ib;
          const idx = (ga, gb) => (gb + 1) * nGrid + (ga + 1);
          const w00 = coastAttr.getW(idx(ia, ib)), w10 = coastAttr.getW(idx(ia + 1, ib));
          const w01 = coastAttr.getW(idx(ia, ib + 1)), w11 = coastAttr.getW(idx(ia + 1, ib + 1));
          const wInterp = u + v <= 1 ? w00 + u * (w10 - w00) + v * (w01 - w00) : w11 + (1 - u) * (w01 - w11) + (1 - v) * (w10 - w11);
          stripeSamples++;
          if (wInterp > 0.10) stripeLeaks++;
        }
      }
      assert.ok(stripeSamples >= 400 && stripeLeaks <= 20, `${area}: interpolated L8 coast.w > 0.10 on 3.33 m white stripe (${stripeLeaks}/${stripeSamples} <= 20)`);
    }

    const desktopB = new CausewayBoulders(site, fixedT, false);
    const lowB = new CausewayBoulders(site, fixedT, true);
    desktopB.update(camPtStart);
    lowB.update(camPtStart);
    assert.equal(desktopB.group.visible, false, `${area}: desktop stones culled at pointtupper-start`);
    assert.equal(lowB.group.visible, false, `${area}: phone LOW stones culled at pointtupper-start`);
    desktopB.update(camNear);
    lowB.update(camNear);
    assert.ok(desktopB.placed >= 1200 && desktopB.placed <= desktopB.capacity, `${area}: desktop placed ${desktopB.placed} stones on baked L8 slopes`);
    assert.ok(lowB.placed >= 500 && lowB.placed <= lowB.capacity, `${area}: phone LOW placed ${lowB.placed} stones on baked L8 slopes`);
    assert.ok(triangleCount(lowB.group) <= 26000, `${area}: phone LOW stones <= 26000 triangles (${triangleCount(lowB.group)})`);
    verifyTransformedRocks(desktopB, fixedT, `${area} desktop L8`);
    verifyTransformedRocks(lowB, fixedT, `${area} LOW L8`);

    // Floating-rock mutant (+4 m and +0.5 m) and clearance-breach mutants must fail transformed-geometry verification.
    for (const lift of [4.0, 0.5]) {
      const m0 = new THREE.Matrix4();
      desktopB.mesh.getMatrixAt(0, m0);
      const lifted = m0.clone(); lifted.elements[13] += lift;
      desktopB.mesh.setMatrixAt(0, lifted);
      mustFail(`${area}: lifting stone by +${lift} m fails terrain-contact check`, () => verifyTransformedRocks(desktopB, fixedT, 'lifted'));
      desktopB.mesh.setMatrixAt(0, m0);
    }
    {
      const m0 = new THREE.Matrix4();
      desktopB.mesh.getMatrixAt(0, m0);
      const intoTower = m0.clone();
      intoTower.elements[12] = towers[0].e - vx;
      intoTower.elements[14] = vy - towers[0].n;
      desktopB.mesh.setMatrixAt(0, intoTower);
      mustFail(`${area}: moving stone into tower footing fails transformed clearance check`, () => verifyTransformedRocks(desktopB, fixedT, 'tower-breach'));
      desktopB.mesh.setMatrixAt(0, m0);
    }

    // Unrelated tile toggle outside riprapBox triggers ZERO height reads; local L8->L7 LOD switch refits cleanly.
    let heightReads = 0;
    const origMeshHeightAt = fixedT.meshHeightAt.bind(fixedT);
    fixedT.meshHeightAt = (...args) => { heightReads++; return origMeshHeightAt(...args); };
    const farTile = [...fixedT.tiles.values()].find(t => t.mesh && (t.x0 + t.size < site.riprapBox[0] || t.x0 > site.riprapBox[2] || t.z0 + t.size < site.riprapBox[1] || t.z0 > site.riprapBox[3]));
    if (farTile?.mesh) {
      const prevRev = fixedT.drawnRevision;
      farTile.mesh.visible = !farTile.mesh.visible;
      assert.notEqual(fixedT.drawnRevision, prevRev, `${area}: unrelated tile toggle changes global drawnRevision`);
      desktopB.update(camNear);
      lowB.update(camNear);
      assert.equal(heightReads, 0, `${area}: toggling unrelated tile triggers zero boulder refits`);
      farTile.mesh.visible = !farTile.mesh.visible;
    }
    // Pick an occupied L8 tile that actually holds placed stones in both desktop and LOW, hide it (L8->L7), and prove reseating.
    const snapshotPos = boulders => {
      const m = new THREE.Matrix4(), map = new Map();
      for (let i = 0; i < boulders.placed; i++) {
        boulders.mesh.getMatrixAt(i, m);
        map.set(`${m.elements[12].toFixed(3)},${m.elements[14].toFixed(3)}`, m.elements[13]);
      }
      return map;
    };
    const countInTile = (snap, tile) => {
      let n = 0;
      for (const k of snap.keys()) {
        const [x, z] = k.split(',').map(Number);
        if (x >= tile.x0 && x < tile.x0 + tile.size && z >= tile.z0 && z < tile.z0 + tile.size) n++;
      }
      return n;
    };
    const deskBefore = snapshotPos(desktopB), lowBefore = snapshotPos(lowB);
    const l8Tiles = (fixedLoaded.get(8) ?? []).map(([l, i, j]) => fixedT.tiles.get(`${l}/${i}_${j}`)).filter(t => t?.mesh);
    l8Tiles.sort((a, b) => countInTile(deskBefore, b) - countInTile(deskBefore, a));
    const occupiedL8 = l8Tiles[0];
    assert.ok(occupiedL8 && countInTile(deskBefore, occupiedL8) >= 100 && countInTile(lowBefore, occupiedL8) >= 40,
      `${area}: selected occupied L8 tile (desktop=${occupiedL8 ? countInTile(deskBefore, occupiedL8) : 0}, LOW=${occupiedL8 ? countInTile(lowBefore, occupiedL8) : 0})`);
    occupiedL8.mesh.visible = false;
    desktopB.update(camNear);
    lowB.update(camNear);
    assert.ok(heightReads > 0, `${area}: hiding occupied L8 tile (L8->L7 LOD switch) triggers refit`);
    const countReseated = (before, after) => {
      let changed = 0;
      for (const [k, y] of before) {
        const y2 = after.get(k);
        if (y2 === undefined || Math.abs(y2 - y) > 1e-4) changed++;
      }
      for (const k of after.keys()) if (!before.has(k)) changed++;
      return changed;
    };
    const deskChanged = countReseated(deskBefore, snapshotPos(desktopB));
    const lowChanged = countReseated(lowBefore, snapshotPos(lowB));
    assert.ok(deskChanged >= 50 && lowChanged >= 20, `${area}: L8->L7 switch actually reseats occupied-tile stones (desktop=${deskChanged}, LOW=${lowChanged})`);
    verifyTransformedRocks(desktopB, fixedT, `${area} desktop L8->L7`);
    verifyTransformedRocks(lowB, fixedT, `${area} LOW L8->L7`);
    occupiedL8.mesh.visible = true;
    desktopB.update(camNear);
    lowB.update(camNear);
    // Near-to-far camera move hides boulders with zero extra refits.
    const readsBeforeFar = heightReads;
    desktopB.update(camPtStart);
    lowB.update(camPtStart);
    assert.equal(desktopB.group.visible, false, `${area}: near-to-far move hides desktop stones`);
    assert.equal(lowB.group.visible, false, `${area}: near-to-far move hides phone LOW stones`);
    assert.equal(heightReads, readsBeforeFar, `${area}: far cull performs zero height reads`);

    // C7. Real baked CausewayCableRail on both sides: clearances (asphalt, 3D riprap stones, towers, Railroad,
    // canal bridge/portal/Road 593), grounding, L8->L7 reseat, collision + damage, and negative mutants.
    {
      const cableRails = new Guardrails({ roads: [], nearest: () => null }, fixedT);
      cableRails.setCausewayCable(site);
      const cable = cableRails.cableRail;
      assert.ok(cable && cable.runs.length === 2, `${area}: cable rail runs on both sides`);
      assert.deepEqual(cable.runs.map(r => r.side), [-1, 1], `${area}: NW and SE cable runs present`);

      // Collect live placed boulder footprints (desktop + LOW) so we verify zero stone-vs-post/anchor overlap.
      desktopB.update(camNear);
      lowB.update(camNear);
      const liveRocks = [];
      for (const bSet of [desktopB, lowB]) {
        const m = new THREE.Matrix4();
        const posA = bSet.mesh.geometry.getAttribute('position'), tv = new THREE.Vector3();
        for (let i = 0; i < bSet.placed; i++) {
          bSet.mesh.getMatrixAt(i, m);
          const cx = m.elements[12], cz = m.elements[14];
          let r = 0;
          for (let vi = 0; vi < posA.count; vi++) {
            tv.fromBufferAttribute(posA, vi).applyMatrix4(m);
            r = Math.max(r, Math.hypot(tv.x - cx, tv.z - cz));
          }
          liveRocks.push({ e: cx + vx, n: vy - cz, r });
        }
      }

      const verifyCableClearanceAndGrounding = (label) => {
        const halfA = CABLE_RAIL.postAlong * 0.5, halfO = CABLE_RAIL.postAcross * 0.5;
        for (const run of cable.runs) {
          assert.ok(run.length >= 1150, `${label} side ${run.side}: covers full causeway length (${run.length.toFixed(1)} m)`);
          let prevLine = null;
          for (const s of run.stations) {
            // East/west bounds clear of canal swing bridge (623624.8), portal (623614.8), barrier arm (623616.3), Road 593 (623603.6).
            assert.ok(s.e >= CABLE_RAIL.minE - 5 && s.e <= CABLE_RAIL.maxE + 5, `${label}: station stays on causeway (${s.e.toFixed(1)})`);
            assert.ok(Math.hypot(s.e - 623603.6, s.n - 5056071.5) > 15, `${label}: clears canal lock Road 593 crossing`);
            assert.ok(Math.hypot(s.e - 623614.78, s.n - 5056074.90) > 25, `${label}: clears canal signal portal`);
            // Strictly outside Highway 104 asphalt edge (3.60 m).
            const pad = s.kind === 'anchor' ? CABLE_RAIL.anchorWidth * 0.5 : halfO;
            const hwD = site.highwayDistance(s.e, s.n);
            assert.ok(hwD - pad >= site.hwHalfWidth + 0.005, `${label}: station clears Highway 104 asphalt (${(hwD - pad).toFixed(3)} m)`);
            // Clear of standard 1.435 m Railroad track envelope (half-gauge = 0.7175 m).
            const rrD = site.railDistance(s.e, s.n);
            assert.ok(rrD - pad >= SWING_BRIDGE.railGauge * 0.5, `${label}: station clears 0.7175 m Railroad track half-gauge (${(rrD - pad).toFixed(3)} m)`);
            // Clear of all transmission tower feet.
            for (const t of towers) {
              assert.ok(Math.hypot(s.e - t.e, s.n - t.n) > t.half * Math.SQRT2 + pad + 2.0, `${label}: clears transmission tower foot`);
            }
            // Clear of every placed 3D riprap stone.
            const foot = s.kind === 'anchor' ? Math.hypot(CABLE_RAIL.anchorLength * 0.5, CABLE_RAIL.anchorWidth * 0.5) : Math.hypot(halfA, halfO);
            for (const rock of liveRocks) {
              if (Math.abs(s.e - rock.e) > rock.r + foot + 0.5 || Math.abs(s.n - rock.n) > rock.r + foot + 0.5) continue;
              assert.ok(Math.hypot(s.e - rock.e, s.n - rock.n) > rock.r + foot + 0.05, `${label}: clears 3D riprap boulder`);
            }
            if (s.kind === 'line') {
              if (prevLine) {
                const sp = Math.hypot(s.x - prevLine.x, s.z - prevLine.z);
                assert.ok(sp >= 3.0 && sp <= 3.4, `${label}: regular high-tension post spacing (${sp.toFixed(2)} m)`);
              }
              prevLine = s;
            }
          }
        }
        // Verify EVERY transformed vertex of postsMesh and cablesMesh clears Highway 104 asphalt (>= 3.60 m)
        // AND the 1.435 m Railroad track half-gauge (>= 0.7175 m), plus verify grounded posts and real strand heights.
        const m = new THREE.Matrix4(), v = new THREE.Vector3();
        const postPosA = cable.postsMesh.geometry.getAttribute('position');
        const halfGauge = SWING_BRIDGE.railGauge * 0.5;
        let groundedPosts = 0;
        for (let i = 0; i < cable.placedPosts; i++) {
          cable.postsMesh.getMatrixAt(i, m);
          assert.ok(m.determinant() > 0, `${label}: post ${i} matrix right-handed`);
          for (let vi = 0; vi < postPosA.count; vi++) {
            v.fromBufferAttribute(postPosA, vi).applyMatrix4(m);
            const ve = v.x + vx, vn = vy - v.z;
            assert.ok(site.highwayDistance(ve, vn) >= site.hwHalfWidth, `${label}: post ${i} vertex clears Highway 104 asphalt`);
            assert.ok(site.railDistance(ve, vn) >= halfGauge, `${label}: post ${i} vertex clears 0.7175 m Railroad half-gauge`);
          }
          const px = m.elements[12], bottom = m.elements[13], pz = m.elements[14];
          const top = bottom + Math.hypot(m.elements[4], m.elements[5], m.elements[6]);
          const yc = origMeshHeightAt(px, pz, true);
          assert.ok(yc !== null, `${label}: post ${i} stands on drawn terrain`);
          assert.ok(bottom <= yc - 0.08, `${label}: post ${i} embedded below drawn ground (${bottom.toFixed(2)} vs ${yc.toFixed(2)})`);
          assert.ok(top >= yc + 0.35 && top <= yc + 1.30, `${label}: post ${i} top realistic (${top.toFixed(2)} vs ${yc.toFixed(2)})`);
          groundedPosts++;
        }
        assert.ok(groundedPosts >= 700, `${label}: ${groundedPosts} grounded posts across both sides`);

        const cabPosA = cable.cablesMesh.geometry.getAttribute('position');
        const cabRailA = cable.cablesMesh.geometry.getAttribute('rail');
        // Measure each mid-causeway wire ring's vertical centre relative to its local road edge height,
        // and independently assert all three fixed strand heights (0.46, 0.64, 0.82 m).
        const EXPECTED_STRANDS = [0.46, 0.64, 0.82];
        const stationLookup = [];
        for (const run of cable.runs) for (const s of run.stations) stationLookup.push(s);
        const strandRel = [];
        for (let vi = 0; vi < cabPosA.count; vi++) {
          const cx = cabPosA.getX(vi), cy = cabPosA.getY(vi), cz = cabPosA.getZ(vi);
          const ve = cx + vx, vn = vy - cz;
          assert.ok(site.highwayDistance(ve, vn) >= site.hwHalfWidth, `${label}: cable/anchor vertex ${vi} clears Highway 104 asphalt`);
          assert.ok(site.railDistance(ve, vn) >= halfGauge, `${label}: cable/anchor vertex ${vi} clears 0.7175 m Railroad half-gauge`);
        }
        // Group consecutive triplets of RAIL_CABLE vertices (each 3-vertex ring) to get exact strand centreline Y.
        for (let vi = 0; vi + 2 < cabPosA.count; ) {
          if (cabRailA.getZ(vi) !== RAIL_CABLE) { vi++; continue; }
          const cx = (cabPosA.getX(vi) + cabPosA.getX(vi + 1) + cabPosA.getX(vi + 2)) / 3;
          const cy = (cabPosA.getY(vi) + cabPosA.getY(vi + 1) + cabPosA.getY(vi + 2)) / 3;
          const cz = (cabPosA.getZ(vi) + cabPosA.getZ(vi + 1) + cabPosA.getZ(vi + 2)) / 3;
          vi += 3;
          const ve = cx + vx;
          if (ve <= 622950 || ve >= 623350) continue;
          // Nearest station's road-edge drawn height (smooth road crest along flat causeway).
          let bestS = null, bestD2 = Infinity;
          for (let si = 0; si < stationLookup.length; si++) {
            const st = stationLookup[si], d2 = (st.x - cx) ** 2 + (st.z - cz) ** 2;
            if (d2 < bestD2) { bestD2 = d2; bestS = st; }
          }
          const yRoad = bestS ? origMeshHeightAt(bestS.roadX, bestS.roadZ, true) : null;
          if (yRoad !== null) strandRel.push(cy - yRoad);
        }
        assert.ok(strandRel.length > 200, `${label}: sampled ${strandRel.length} mid-causeway rendered wire ring centres`);
        const bandTol = 0.045;
        for (const targetH of EXPECTED_STRANDS) {
          const band = strandRel.filter(h => Math.abs(h - targetH) <= bandTol);
          assert.ok(band.length >= 60, `${label}: strand at ${targetH} m has ${band.length} rings within +/-${bandTol} m`);
          const mean = band.reduce((a, b) => a + b, 0) / band.length;
          assert.ok(Math.abs(mean - targetH) <= 0.025, `${label}: strand mean ${mean.toFixed(3)} m matches fixed target ${targetH} m`);
        }
        const outsideBands = strandRel.filter(h => !EXPECTED_STRANDS.some(t => Math.abs(h - t) <= bandTol + 0.03)).length;
        assert.equal(outsideBands, 0, `${label}: zero mid-causeway wire rings stray outside 0.46/0.64/0.82 m bands`);
      };

      // Culled at pointtupper-start (0 draws, 0 height reads).
      fixedT.low = false;
      const readsStart = heightReads;
      cableRails.update(camPtStart);
      assert.equal(cable.group.visible, false, `${area}: cable rail culled at pointtupper-start`);
      assert.equal(heightReads, readsStart, `${area}: culled cable rail does zero height reads`);

      // Activate near causeway (desktop + phone LOW).
      cableRails.update(camNear);
      assert.equal(cable.group.visible, true, `${area}: cable rail visible on causeway (desktop)`);
      const deskCableTris = triangleCount(cable.group);
      verifyCableClearanceAndGrounding(`${area} desktop L8`);

      fixedT.low = true;
      cableRails.update(camNear);
      assert.equal(cable.group.visible, true, `${area}: cable rail visible on causeway (phone LOW)`);
      const lowCableTris = triangleCount(cable.group);
      assert.ok(lowCableTris < deskCableTris && lowCableTris <= 18000, `${area}: phone LOW cable rail (${lowCableTris} tris) strictly cheaper than desktop (${deskCableTris} tris)`);
      verifyCableClearanceAndGrounding(`${area} LOW L8`);

      // Unrelated far tile toggle triggers zero cable refits; occupied L8->L7 toggle reseats posts & wires.
      const snapshotCableInTile = (tile) => {
        const pm = new THREE.Matrix4(), posts = new Map(), wires = new Map();
        for (let i = 0; i < cable.placedPosts; i++) {
          cable.postsMesh.getMatrixAt(i, pm);
          const x = pm.elements[12], y = pm.elements[13], z = pm.elements[14];
          if (x >= tile.x0 && x < tile.x0 + tile.size && z >= tile.z0 && z < tile.z0 + tile.size) {
            posts.set(`${x.toFixed(2)},${z.toFixed(2)}`, y);
          }
        }
        const pa = cable.cablesMesh.geometry.getAttribute('position');
        for (let i = 0; i < pa.count; i++) {
          const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
          if (x >= tile.x0 && x < tile.x0 + tile.size && z >= tile.z0 && z < tile.z0 + tile.size) {
            wires.set(i, y);
          }
        }
        return { posts, wires };
      };
      const cableBeforeL7 = snapshotCableInTile(occupiedL8);
      const readsBeforeToggle = heightReads;
      const farCableTile = [...fixedT.tiles.values()].find(t => t.mesh && (t.x0 + t.size < cable.box[0] || t.x0 > cable.box[2] || t.z0 + t.size < cable.box[1] || t.z0 > cable.box[3]));
      if (farCableTile?.mesh) {
        farCableTile.mesh.visible = !farCableTile.mesh.visible;
        cableRails.update(camNear);
        assert.equal(heightReads, readsBeforeToggle, `${area}: unrelated tile toggle triggers zero cable rail refits`);
        farCableTile.mesh.visible = !farCableTile.mesh.visible;
      }
      occupiedL8.mesh.visible = false;
      cableRails.update(camNear);
      assert.ok(heightReads > readsBeforeToggle, `${area}: L8->L7 switch triggers cable rail refit`);
      const cableAfterL7 = snapshotCableInTile(occupiedL8);
      let postsMoved = 0, wiresMoved = 0;
      for (const [k, y] of cableBeforeL7.posts) if (Math.abs((cableAfterL7.posts.get(k) ?? y) - y) > 1e-4) postsMoved++;
      for (const [k, y] of cableBeforeL7.wires) if (Math.abs((cableAfterL7.wires.get(k) ?? y) - y) > 1e-4) wiresMoved++;
      assert.ok(postsMoved >= 20 && wiresMoved >= 50, `${area}: L8->L7 switch actually reseats occupied-tile posts (${postsMoved}) and wires (${wiresMoved})`);
      verifyCableClearanceAndGrounding(`${area} LOW L8->L7`);
      occupiedL8.mesh.visible = true;
      fixedT.low = false;
      cableRails.update(camNear);

      // Collision + impact damage on BOTH NW and SE sides, and zero false hits when driving in both lanes!
      for (const run of cable.runs) {
        const s = run.stations[Math.floor(run.stations.length * 0.45)];
        let impact = 0;
        const car = {
          x: s.roadX - s.ox * 0.5, z: s.roadZ - s.oz * 0.5,
          heading: Math.atan2(s.ox, -s.oz),
          vx: s.ox * 14, vz: s.oz * 14, speed: 14, spec: CAR_SPEC,
          onSolidImpact(sp) { impact = Math.max(impact, sp); },
        };
        for (let step = 0; step < 60; step++) {
          car.x += car.vx / 120; car.z += car.vz / 120;
          cableRails.block(car, 1 / 120);
        }
        assert.ok(impact > 5, `${area} side ${run.side}: hitting cable rail triggers impact damage (${impact.toFixed(1)} m/s)`);
        assert.ok(site.highwayDistance(car.x + vx, vy - car.z) < s.offset, `${area} side ${run.side}: cable rail keeps car on causeway`);
        assert.equal(cableRails.animalPassage(s.x, s.z, 0.5), 'blocked', `${area} side ${run.side}: animalPassage blocked at cable rail`);
      }
      // Driving down both Highway 104 lanes (+/- 1.8 m) across the entire causeway hits zero cable solids.
      for (const run of cable.runs) {
        for (let i = 0; i < run.stations.length; i += 4) {
          const s = run.stations[i];
          const laneX = s.roadX - s.ox * (site.hwHalfWidth - 1.8);
          const laneZ = s.roadZ - s.oz * (site.hwHalfWidth - 1.8);
          const car = { x: laneX, z: laneZ, heading: Math.atan2(s.ux, -s.uz), vx: s.ux * 22, vz: s.uz * 22, speed: 22, spec: CAR_SPEC };
          cableRails.block(car, 1 / 120);
          assert.equal(car.x, laneX, `${area}: lane driving never clips cable rail`);
          assert.equal(car.z, laneZ, `${area}: lane driving never clips cable rail`);
        }
      }
      // Production-code mutants on baked cansocauseway: verify strand heights, Railroad clearance, two-sidedness and collision cannot regress silently.
      if (area === 'cansocauseway') {
        const cableSrc = readText('web/src/guardrail-cable.ts');
        const evalMutant = async (label, from, to, checkFn) => {
          assert.equal(cableSrc.split(from).length, 2, `mutant anchor unique: ${label}`);
          const mutated = cableSrc.replace(from, to);
          const { build } = require('esbuild');
          const res = await build({
            stdin: { contents: mutated, resolveDir: `${root}web/src`, loader: 'ts' },
            bundle: true, format: 'esm', platform: 'node', write: false,
            external: ['three', 'three/*'],
          });
          const threeUrl = JSON.stringify(pathToFileURL(`${root}web/node_modules/three/build/three.module.js`).href);
          const bguUrl = JSON.stringify(pathToFileURL(`${root}web/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js`).href);
          const code = res.outputFiles[0].text
            .replaceAll('"three"', threeUrl)
            .replaceAll('"three/examples/jsm/utils/BufferGeometryUtils.js"', bguUrl);
          const dataUrl = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
          const mod = await import(dataUrl);
          await mustFailAsync(`production mutant rejected: ${label}`, () => checkFn(mod));
        };
        await evalMutant('middle wire strand shifted (0.64 -> 0.58 m)', 'cableHeights: [0.46, 0.64, 0.82]', 'cableHeights: [0.46, 0.58, 0.82]', async mod => {
          const c = new mod.CausewayCableRail(site, fixedT);
          c.update(camNear);
          const pa = c.cablesMesh.geometry.getAttribute('position'), ra = c.cablesMesh.geometry.getAttribute('rail');
          const stations = c.runs.flatMap(r => r.stations);
          const rel = [];
          for (let i = 0; i + 2 < pa.count; ) {
            if (ra.getZ(i) !== RAIL_CABLE) { i++; continue; }
            const cx = (pa.getX(i) + pa.getX(i + 1) + pa.getX(i + 2)) / 3;
            const cy = (pa.getY(i) + pa.getY(i + 1) + pa.getY(i + 2)) / 3;
            const cz = (pa.getZ(i) + pa.getZ(i + 1) + pa.getZ(i + 2)) / 3;
            i += 3;
            if (cx + vx <= 622950 || cx + vx >= 623350) continue;
            let best = stations[0], bestD = Infinity;
            for (const st of stations) { const d = (st.x - cx) ** 2 + (st.z - cz) ** 2; if (d < bestD) { bestD = d; best = st; } }
            const yr = origMeshHeightAt(best.roadX, best.roadZ, true);
            if (yr !== null) rel.push(cy - yr);
          }
          c.dispose();
          const midBand = rel.filter(h => Math.abs(h - 0.64) <= 0.045);
          assert.ok(midBand.length >= 60 && Math.abs(midBand.reduce((a, b) => a + b, 0) / midBand.length - 0.64) <= 0.025);
        });
        await evalMutant('removed concrete terminal anchor solids', 'half: CABLE_RAIL.anchorLength * 0.5,\n            halfWidth: CABLE_RAIL.anchorWidth * 0.5,', 'half: 0,\n            halfWidth: 0,', async mod => {
          const c = new mod.CausewayCableRail(site, fixedT);
          const a = c.runs[0].stations[0];
          const carNose = Math.max(...CAR_SPEC.envelope.circles) + CAR_SPEC.envelope.radius;
          const probe = { x: a.x - a.ux * (carNose + 0.30), z: a.z - a.uz * (carNose + 0.30), heading: Math.atan2(a.ux, -a.uz), spec: CAR_SPEC };
          const allowed = c.allowsBody(probe);
          c.dispose();
          assert.equal(allowed, false);
        });
        await evalMutant('dropped SE side run', 'for (const side of [-1, 1] as const)', 'for (const side of [-1] as const)', async mod => {
          assert.equal(mod.buildCausewayCableRuns(site).length, 2);
        });
        await evalMutant('weakened Railroad track-envelope clearance', 'railClearance: 0.775,', 'railClearance: 0.20,', async mod => {
          const c = new mod.CausewayCableRail(site, fixedT);
          c.update(camNear);
          const pa = c.cablesMesh.geometry.getAttribute('position');
          for (let i = 0; i < pa.count; i++) {
            assert.ok(site.railDistance(pa.getX(i) + vx, vy - pa.getZ(i)) >= SWING_BRIDGE.railGauge * 0.5);
          }
          c.dispose();
        });
        await evalMutant('disabled cable block collision', 'const hit = pushOut(car, bucket, false, dt);', 'const hit = 0; void pushOut;', async mod => {
          const c = new mod.CausewayCableRail(site, fixedT);
          const s = c.runs[0].stations[100];
          const car = { x: s.roadX - s.ox * 0.5, z: s.roadZ - s.oz * 0.5, heading: Math.atan2(s.ox, -s.oz), vx: s.ox * 14, vz: s.oz * 14, speed: 14, spec: CAR_SPEC };
          for (let step = 0; step < 60; step++) { car.x += car.vx / 120; car.z += car.vz / 120; c.block(car, 1 / 120); }
          c.dispose();
          assert.ok(site.highwayDistance(car.x + vx, vy - car.z) < s.offset);
        });
      }

      cableRails.setCausewayCable(null);
    }

    fixedT.meshHeightAt = origMeshHeightAt;

    desktopB.mesh.geometry.dispose(); desktopB.mesh.material.dispose();
    lowB.mesh.geometry.dispose(); lowB.mesh.material.dispose();
  }

  // Verify real baked Troy Station tiles in cansocauseway: Hwy 19 west stripe preserved on L8 & L7, flat lot pad, grounded mesh, and Places jump landing at the lot.
  if (area === 'cansocauseway') {
    const troySite = TroyTrailheadSite.forArea('cansocauseway', manifest.village);
    assert.ok(troySite, 'cansocauseway builds TroyTrailheadSite');
    const loadTroyTerrain = async (withSite, levels) => {
      const t = new Terrain(manifest, dir, {}, 1.0, 0);
      if (withSite) t.sites.push(...troySite.sites);
      for (const lv of levels) {
        const ts = manifest.size / (1 << lv);
        for (const k of manifest.levels?.[String(lv)] ?? []) {
          const [i, j] = k.split('_').map(Number);
          const e0 = manifest.origin[0] + i * ts, n1 = manifest.origin[1] - j * ts;
          if (e0 + ts < 621200 || e0 > 621560 || n1 < 5060800 || n1 - ts > 5061020) continue;
          await t.loadNow(lv, i, j);
          const loaded = t.tiles.get(`${lv}/${i}_${j}`);
          if (loaded?.mesh) {
            loaded.mesh.visible = true;
            loaded.mesh.material.uniforms.hideQuad.value.set(0, 0, 0, 0);
          }
        }
      }
      return t;
    };
    const shaderRoadSample = (terrain, lv, e, n, modernRoadPaint = true) => {
      const ts = manifest.size / (1 << lv), mpp = ts / 256;
      const i = Math.floor((e - manifest.origin[0]) / ts), j = Math.floor((manifest.origin[1] - n) / ts);
      const tile = terrain.tiles.get(`${lv}/${i}_${j}`);
      assert.ok(tile?.mesh?.material?.uniforms?.tRoad?.value?.image?.data, `baked Troy L${lv} tile ${i}_${j} has GPU tRoad texture`);
      const bytes = tile.mesh.material.uniforms.tRoad.value.image.data;
      return sampleShaderRoad(bytes, tile.x0, tile.z0, tile.size, e - vx, vy - n, mpp, manifest.roads?.encoding?.zero ?? 128, false, SHADER_ALPHA_SCALE, SHADER_HW_CUTOFF, modernRoadPaint, Boolean(tile.mesh.material.defines?.ROAD_PAVEMENT));
    };
    const assertTroyHwySeam = (withT, baseT, lv, modernRoadPaint = true) => {
      for (const [e, n] of stripeProbes) {
        const b = shaderRoadSample(baseT, lv, e, n, modernRoadPaint);
        const a = shaderRoadSample(withT, lv, e, n, modernRoadPaint);
        assert.equal(a.rkind, b.rkind, `baked Troy L${lv} Highway 19 west stripe kind at (${e},${n}) unchanged`);
        assert.ok(Math.abs(a.rdist - b.rdist) < 1e-6, `baked Troy L${lv} Highway 19 west stripe at (${e},${n}) unchanged (${b.rdist.toFixed(3)} -> ${a.rdist.toFixed(3)} m)`);
      }
      for (let w = 4.6; w <= 7.5; w += 0.25) {
        for (let along = -6; along <= 6; along += 0.5) {
          const pe = 621509.01 - 0.986 * w - 0.165 * along;
          const pn = 5060968.63 - 0.165 * w + 0.986 * along;
          const s = shaderRoadSample(withT, lv, pe, pn, modernRoadPaint);
          assert.ok(!(s.rkind === 1 && s.rdist <= s.rhalf + 0.1), `baked Troy L${lv} west shoulder seam (${pe.toFixed(1)},${pn.toFixed(1)}) has no ghost Hwy 19 asphalt (kind=${s.rkind}, dist=${s.rdist.toFixed(2)} m, half=${s.rhalf.toFixed(2)} m)`);
        }
      }
    };
    // Verify Highway 19 west white edge stripe GPU tRoad lookup is bit-for-bit unchanged at BOTH L8 and L7,
    // and zero ghost asphalt pixels appear in the west shoulder seam (westOfHwy = 4.6..7.5 m)!
    const stripeProbes = [
      [621505.65, 5060968.30],
      [621506.30, 5060964.30],
      [621505.00, 5060972.25],
      [621507.00, 5060960.35],
    ];
    for (const lv of [8, 7]) {
      const baseT = await loadTroyTerrain(false, [lv]);
      const withT = await loadTroyTerrain(true, [lv]);
      assertTroyHwySeam(withT, baseT, lv);
      for (const [e, n, desc] of [[621513, 5060968, 'Highway 19 east shoulder'], [621509, 5060968, 'Highway 19 centreline']]) {
        const s = withT.surfaceAt(e - vx, vy - n);
        assert.ok(s && s.kind === 1, `baked Troy L${lv}: ${desc} stays Highway 19 asphalt (kind=${s?.kind})`);
      }
      if (lv === 8 || lv === 7) {
        // Mutants:
        // - L7: lowering the Highway 19 clearance guard (westOfHwy < 5.8 -> 2.0) invades the 2 m/texel L7 bilinear
        //   stencil of Highway 19's west stripe and fails the current MODERN_ROAD_PAINT seam check.
        // - L8: removing the shoulder-seam bias still fails plain bilinear sampling (defense in depth on tRoad bytes;
        //   #395's MODERN_ROAD_PAINT extrapolates across kind-1/kind-4 seams in the modern shader).
        const troySrc = readText('web/src/troy-trailhead.ts');
        const { build } = require('esbuild');
        const threeUrl = JSON.stringify(pathToFileURL(`${root}web/node_modules/three/build/three.module.js`).href);
        const bguUrl = JSON.stringify(pathToFileURL(`${root}web/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js`).href);
        const loadTroyMutant = async (needle, replacement, label) => {
          assert.equal(troySrc.split(needle).length, 2, `unique anchor for ${label}`);
          const res = await build({
            stdin: { contents: troySrc.replace(needle, replacement), resolveDir: `${root}web/src`, loader: 'ts' },
            bundle: true, format: 'esm', platform: 'node', write: false, external: ['three', 'three/*'],
          });
          const mutCode = res.outputFiles[0].text
            .replaceAll('"three"', threeUrl)
            .replaceAll('"three/examples/jsm/utils/BufferGeometryUtils.js"', bguUrl);
          const mod = await import(`data:text/javascript;base64,${Buffer.from(mutCode).toString('base64')}`);
          const mutSite = mod.TroyTrailheadSite.forArea('cansocauseway', manifest.village);
          const mutT = new Terrain(manifest, dir, {}, 1.0, 0);
          mutT.sites.push(...mutSite.sites);
          const ts = manifest.size / (1 << lv);
          for (const k of manifest.levels?.[String(lv)] ?? []) {
            const [i, j] = k.split('_').map(Number);
            const e0 = manifest.origin[0] + i * ts, n1 = manifest.origin[1] - j * ts;
            if (e0 + ts < 621200 || e0 > 621560 || n1 < 5060800 || n1 - ts > 5061020) continue;
            await mutT.loadNow(lv, i, j);
          }
          return mutT;
        };
        if (lv === 8) {
          const mutBiasT = await loadTroyMutant('const bias = westOfHwy < 12 ? (1 - (westOfHwy - 5.8) / 6.2) * 3.9 : 0;', 'const bias = 0;', 'Troy seam bias mutant');
          mustFail('Troy seam bias removed fails plain bilinear ghost-asphalt check at L8', () => assertTroyHwySeam(mutBiasT, baseT, 8, false));
        } else {
          const mutClearanceT = await loadTroyMutant('if (westOfHwy < 5.8) return null;', 'if (westOfHwy < 2.0) return null;', 'Troy Highway 19 clearance mutant');
          mustFail('Troy Highway 19 clearance weakened fails current-shader seam check at L7', () => assertTroyHwySeam(mutClearanceT, baseT, 7, true));
        }
      }
    }
    const troyTerrain = await loadTroyTerrain(true, [8, 7]);
    // Gravel lot interior must be leveled flat (< 0.15 m range at Hill scale 1.0, down from 2.21 m).
    const lotHeights = [];
    for (const [e, n] of [[621308, 5060890], [621300, 5060900], [621315, 5060880], [621295, 5060910], [621308, 5060914], [621312, 5060870]]) {
      const s = troyTerrain.surfaceAt(e - vx, vy - n);
      assert.ok(s && s.kind === 8, `baked Troy lot (${e},${n}) paints yard gravel (kind=${s?.kind})`);
      const h = troyTerrain.heightAt(e - vx, vy - n);
      assert.ok(h !== null, `baked Troy lot (${e},${n}) has height`);
      lotHeights.push(h);
    }
    const lotSpan = Math.max(...lotHeights) - Math.min(...lotHeights);
    assert.ok(lotSpan <= 0.15, `baked Troy lot leveled flat at Hill 1.0 (span=${lotSpan.toFixed(3)} m <= 0.15 m)`);
    // Build TroyTrailhead on real baked tiles (desktop + LOW) and verify every structure is grounded in drawn terrain.
    for (const low of [false, true]) {
      const troyMesh = new TroyTrailhead(troySite, troyTerrain, manifest.village, low);
      troyMesh.update(new THREE.Vector3(TROY_TRAILHEAD.lotCenter[0] - vx, 10, vy - TROY_TRAILHEAD.lotCenter[1]));
      assert.equal(troyMesh.group.visible, true, `baked TroyTrailhead visible (${low ? 'LOW' : 'desktop'})`);
      assert.equal(troyMesh.mesh.visible, true, `baked TroyTrailhead mesh built (${low ? 'LOW' : 'desktop'})`);
      const posA = troyMesh.mesh.geometry.getAttribute('position');
      for (const [label, fe, fn, rad] of [
        ['hwySign', TROY_TRAILHEAD.hwySign.e, TROY_TRAILHEAD.hwySign.n, 1.8],
        ['infoBoard', TROY_TRAILHEAD.infoBoard.e, TROY_TRAILHEAD.infoBoard.n, 1.2],
        ['shelter', TROY_TRAILHEAD.shelter.e, TROY_TRAILHEAD.shelter.n, 2.5],
        ['kiosk', TROY_TRAILHEAD.kiosk.e, TROY_TRAILHEAD.kiosk.n, 1.8],
        ['bollard0', TROY_TRAILHEAD.bollards[0][0], TROY_TRAILHEAD.bollards[0][1], 0.5],
        ['markerPost', TROY_TRAILHEAD.markerPost[0], TROY_TRAILHEAD.markerPost[1], 0.5],
      ]) {
        const fx = fe - vx, fz = vy - fn;
        const yg = troyTerrain.meshHeightAt(fx, fz, true) ?? troyTerrain.heightAt(fx, fz);
        assert.ok(yg !== null, `baked Troy ${label} has terrain height`);
        let minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < posA.count; i++) {
          const px = posA.getX(i), py = posA.getY(i), pz = posA.getZ(i);
          if (Math.hypot(px - fx, pz - fz) <= rad) { minY = Math.min(minY, py); maxY = Math.max(maxY, py); }
        }
        assert.ok(minY <= yg - 0.05 && maxY >= yg + 1.0,
          `baked Troy ${low ? 'LOW' : 'desktop'} ${label} grounded in drawn terrain (minY=${minY.toFixed(2)}, maxY=${maxY.toFixed(2)}, ground=${yg.toFixed(2)})`);
      }
      troyMesh.dispose();
    }
    // Places jump to troy-station with Troy Station Road added lands right at the parking lot (< 15 m from lotCenter).
    const troyPlace = areaPlaces('cansocauseway').find(p => p.id === 'troy-station');
    assert.ok(troyPlace, 'cansocauseway has troy-station place');
    const troyRoads = read(`${dir}/roads.json`);
    const augRoads = new Roads({ ...troyRoads, roads: [...troyRoads.roads, ...troySite.added] }, manifest.village, { heightAt: () => 5, surfaceAt: () => null });
    const jumpHit = augRoads.nearest(troyPlace.e - vx, vy - troyPlace.n, troyPlace.radius, drivable);
    assert.ok(jumpHit && jumpHit.road.name === 'Troy Station Road' && jumpHit.dist < 15,
      `Places jump to troy-station lands on Troy Station Road at parking lot (road=${jumpHit?.road.name}, dist=${jumpHit?.dist?.toFixed(1)} m)`);

    for (const [other, folder] of [['mabou', 'data/baked/terrain'], ['porthood', 'data/baked/areas/porthood'], ['judique', 'data/baked/areas/judique'], ['westbay', 'data/baked/areas/westbay']]) {
      if (!existsSync(`${root}${folder}/roads.json`)) continue;
      const om = read(`${root}${folder}/manifest.json`);
      const or = read(`${root}${folder}/roads.json`);
      assert.equal(CausewaySite.forArea(other, or.roads, om.village, om.roads?.encoding), null, `${other}: baked area has no causeway cable rail`);
    }
  }

  // 5b. Canso Canal lock terrain shaping, floating-building filter, separate-LOD triangle clearance & concrete wall checks on real baked data.
  {
    const lockSite = CanalLockSite.forArea(area, manifest.village, 1.5, -0.2);
    assert.ok(lockSite && lockSite.roadField === false, `${area}: CanalLockSite builds without blank road fields`);
    assert.equal(CanalLockSite.forArea('mabou', manifest.village, 1.5, -0.2), null, 'other areas get no CanalLockSite');
    // Real baked buildings: bogus LiDAR canal artifacts (438/1054 in cansocauseway, 2665/3017 in pointtupper)
    // must be excluded so zero buildings hang over canal water or sit on submerged canal ground.
    const bJson = read(`${dir}/buildings.json`);
    const allBldgs = bJson.buildings ?? bJson;
    const assertNoFloatingCanalBuildings = (list) => {
      for (const b of list) {
        const c = canalProject(b.x, b.y);
        if (c.s < CANSO_LOCK.swMinS - 10 || c.s > CANSO_LOCK.swMaxS + 10 || Math.abs(c.t) > 45) continue;
        assert.ok(b.ground >= 1.5, `${area}: canal building ${b.id} not on submerged ground (g=${b.ground})`);
        for (const [fe, fn] of b.footprint ?? [[b.x, b.y]]) {
          const fp = canalProject(fe, fn);
          const side = fp.t >= 0 ? 1 : -1;
          const inner = canalWallInnerT(fp.s, side);
          assert.ok(Math.abs(fp.t) >= inner - 0.1, `${area}: canal building ${b.id} does not overhang water (s=${fp.s.toFixed(1)}, t=${fp.t.toFixed(1)}, wall=${inner.toFixed(1)})`);
        }
      }
    };
    mustFail(`${area}: unfiltered baked buildings fail floating-canal-building check`, () => assertNoFloatingCanalBuildings(allBldgs));
    const filteredBldgs = filterCanalLockBuildings(allBldgs);
    const removedIds = allBldgs.filter(b => !filteredBldgs.includes(b)).map(b => b.id).sort((a, b) => a - b);
    const expectedIds = area === 'cansocauseway' ? [438, 1054] : [2665, 3017];
    assert.deepEqual(removedIds, expectedIds, `${area}: exact bogus LiDAR canal building IDs excluded (${removedIds.join(',')})`);
    assertNoFloatingCanalBuildings(filteredBldgs);
    // Dry-bank synthetic LiDAR building near the lock stays untouched; split wings sharing buildingId exclude together.
    const [dryE, dryN] = canalToMap(0, 27);
    const synthDryLidar = { id: 99001, x: dryE, y: dryN, ground: 3.0, source: 'lidar', length: 12, width: 8 };
    assert.equal(isBogusCanalLockBuilding(synthDryLidar), false, `${area}: dry-bank LiDAR building at (s=0,t=27) preserved`);
    const bogusSample = allBldgs.find(b => b.id === expectedIds[0]);
    const splitGroup = [
      { ...bogusSample, id: 99101, buildingId: 9999 },
      { ...synthDryLidar, id: 99102, buildingId: 9999 },
      synthDryLidar,
    ];
    assert.deepEqual(filterCanalLockBuildings(splitGroup).map(b => b.id), [99001], `${area}: split-building wings sharing buildingId exclude together`);
    // Real OSM/polygon NE canal buildings (t ~ 26..56 m) stay intact and grounded.
    const keptRealNe = filteredBldgs.filter(b => {
      const p = canalProject(b.x, b.y);
      return p.s >= -250 && p.s <= 10 && p.t >= 25 && p.t <= 60;
    });
    assert.ok(keptRealNe.length >= 6, `${area}: all ${keptRealNe.length} real NE canal buildings preserved`);

    const loadCanalTerrain = async (withLock, levels) => {
      const t = new Terrain(manifest, dir, {}, 1.5, -0.2);
      if (withLock) {
        t.sites.push(lockSite);
        t.canopyExcludes = lockSite.excludesCanopy;
      }
      for (const lv of levels) {
        const ts = manifest.size / (1 << lv);
        for (const k of manifest.levels?.[String(lv)] ?? []) {
          const [i, j] = k.split('_').map(Number);
          const e0 = manifest.origin[0] + i * ts, n1 = manifest.origin[1] - j * ts;
          if (e0 + ts < 623200 || e0 > 623900 || n1 < 5055950 || n1 - ts > 5056580) continue;
          await t.loadNow(lv, i, j);
          const loaded = t.tiles.get(`${lv}/${i}_${j}`);
          if (loaded?.mesh) {
            loaded.mesh.visible = true;
            loaded.mesh.material.uniforms.hideQuad.value.set(0, 0, 0, 0);
          }
        }
      }
      return t;
    };

    // Separate-LOD rendered triangle clearance (L5, L6, L7, L8 loaded individually) in BOTH cansocauseway and pointtupper:
    // zero rendered terrain triangles may break above SEA_LEVEL (-0.20 m) anywhere inside the open canal water channel.
    for (const lv of [5, 6, 7, 8]) {
      const lodT = await loadCanalTerrain(true, [lv]);
      assert.ok(lodT.tiles.size > 0, `${area} L${lv}: loaded canal tiles (${lodT.tiles.size})`);
      for (const s0 of [-220, -189, -150, -90, -30, 30, 76, 120, 143, 160, 170, 171, 179, 200]) {
        for (const t0 of [-12.15, -11.0, -6.0, 0.0, 6.0, 11.0, 12.115]) {
          const [pe, pn] = canalToMap(s0, t0);
          const h = lodT.meshHeightAt(pe - vx, vy - pn, true);
          assert.ok(h !== null && h < -0.20, `${area} L${lv}: rendered triangle at (s=${s0}, t=${t0}) stays below sea level (h=${h?.toFixed(3)} m)`);
        }
      }
      // Dense east abutment waterline check (s = 160..182 at t = 12.115, just outside the 0.08 m coping lip).
      for (let s0 = 160; s0 <= 182; s0 += 0.5) {
        const [pe, pn] = canalToMap(s0, 12.115);
        const h = lodT.meshHeightAt(pe - vx, vy - pn, true);
        assert.ok(h !== null && h < -0.20, `${area} L${lv}: east abutment waterline (s=${s0}, t=12.115) stays submerged (h=${h?.toFixed(3)} m)`);
      }
      if (lv === 8) {
        // Explicit L8 triangle-edge peak beside the east Railroad abutment (66e31e04 reached -0.138 m here).
        const [pe, pn] = canalToMap(170.01, 12.115);
        const h = lodT.meshHeightAt(pe - vx, vy - pn, true);
        assert.ok(h !== null && h < -0.20, `${area} L8: east abutment waterline corner (s=170.01, t=12.115) stays submerged (h=${h?.toFixed(3)} m)`);
      }
      // Recess water basins (including steep NW & SE diagonal entrances such as (67.75, -20) and (-197.375, -19.375)) stay strictly submerged on every LOD.
      for (const gs of [CANSO_LOCK.nwGateS, CANSO_LOCK.seGateS]) {
        for (const side of [-1, 1]) {
          for (const [rs, rt] of [
            [gs - 8.5, side * 16.5], [gs - 8.25, side * 20.0], [gs - 7.5, side * 24.0],
            [gs - 4, side * 18], [gs, side * 23], [gs + 2, side * 24],
            [gs + 5.0, side * 21.0], [gs + 7.0, side * 16.5],
          ]) {
            const [pe, pn] = canalToMap(rs, rt);
            const h = lodT.meshHeightAt(pe - vx, vy - pn, true);
            assert.ok(h !== null && h < -0.20, `${area} L${lv}: recess water at (s=${rs}, t=${rt}) stays submerged (h=${h?.toFixed(3)} m)`);
          }
        }
      }
    }

    // L4 far-horizon dry banks stay unflooded and preserve surveyed bare ground height.
    {
      const baseL4 = await loadCanalTerrain(false, [4]);
      const shapedL4 = await loadCanalTerrain(true, [4]);
      for (const [s0, t0] of [[0, -50], [0, 50], [-70, 60]]) {
        const [pe, pn] = canalToMap(s0, t0);
        const hb = baseL4.heightAt(pe - vx, vy - pn);
        const hs = shapedL4.heightAt(pe - vx, vy - pn);
        const ms = shapedL4.meshHeightAt(pe - vx, vy - pn, true);
        assert.ok(hb !== null && hs !== null && Math.abs(hs - hb) < 0.01, `${area} L4: dry bank (s=${s0},t=${t0}) heightAt untouched (${hs?.toFixed(3)} vs ${hb?.toFixed(3)})`);
        assert.ok(ms !== null && ms > 8.0, `${area} L4: dry bank (s=${s0},t=${t0}) stays dry (mesh=${ms?.toFixed(2)} m)`);
      }
    }

    // L8 terrain preservation + flat coping terrace in BOTH areas.
    const baseCanalT = await loadCanalTerrain(false, [8]);
    const shapedCanalT = await loadCanalTerrain(true, [8]);
    const yLock15 = -0.2 + (CANSO_LOCK.lockCopingRaw + 0.2) * 1.5;
    for (const s0 of [-160, -80, 0, 50]) {
      for (const t0 of [-21, 21]) {
        const [pe, pn] = canalToMap(s0, t0);
        const h = shapedCanalT.heightAt(pe - vx, vy - pn);
        assert.ok(h !== null && Math.abs(h - yLock15) < 0.25, `${area}: flat land behind lock wall (s=${s0}, t=${t0}) meets coping (h=${h?.toFixed(2)} vs ${yLock15.toFixed(2)})`);
      }
    }
    // Ground-supported Highway 104 AND Railroad east/west approaches (incl. (623711.932, 5056100.431)) untouched on L8 (both heightAt and rendered meshHeightAt).
    const approachProbes = [
      ['Hwy104 west approach', 623615, 5056075],
      ['Hwy104 east approach', 623721, 5056111],
      ['Railroad east abutment', 623711.932, 5056100.431],
      ['Railroad east track', 623709.80, 5056102.04],
      ['NE building 93', 623557.85, 5056267.09],
      ['NE building 62', 623528.04, 5056288.96],
      ['SW building 31', 623610.82, 5056110.81],
    ];
    const canalRoads = read(`${dir}/roads.json`).roads;
    for (const r of canalRoads) {
      if (r.bridge || (r.name !== 'Highway 104' && r.name !== 'Railroad')) continue;
      for (const [pe, pn] of r.pts) {
        if (pe >= 623560 && pe <= 623800 && pn >= 5056020 && pn <= 5056200) {
          const p = canalProject(pe, pn);
          // Railroad id=80 carries bridge:false across the swing-bridge span (t in [-63, +13.65]); approaches are outside that span.
          if (r.name === 'Railroad' && p.t >= -63.0 && p.t < 13.65) continue;
          approachProbes.push([`${r.name} vertex (${pe.toFixed(1)},${pn.toFixed(1)})`, pe, pn]);
        }
      }
    }
    for (const [label, pe, pn] of approachProbes) {
      const hb = baseCanalT.heightAt(pe - vx, vy - pn);
      const hs = shapedCanalT.heightAt(pe - vx, vy - pn);
      const mb = baseCanalT.meshHeightAt(pe - vx, vy - pn, true);
      const ms = shapedCanalT.meshHeightAt(pe - vx, vy - pn, true);
      assert.ok(hb !== null && hs !== null && Math.abs(hs - hb) < 1e-4, `${area}: ${label} heightAt preserved (${hs?.toFixed(4)} vs ${hb?.toFixed(4)})`);
      assert.ok(mb !== null && ms !== null && Math.abs(ms - mb) < 1e-4, `${area}: ${label} meshHeightAt preserved (${ms?.toFixed(4)} vs ${mb?.toFixed(4)})`);
    }

    // Raycast CausewayFixtures concrete coping mesh vs CanalLockSite.deckHeight() on desktop & LOW.
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    for (const lowFlag of [false, true]) {
      const fx = new CausewayFixtures(site, shapedCanalT, lowFlag, area !== 'cansocauseway');
      fx.update(new THREE.Vector3(CANSO_LOCK.originE - vx, 15, vy - CANSO_LOCK.originN));
      assert.ok(fx.mesh.visible, `${area}: CausewayFixtures builds (${lowFlag ? 'LOW' : 'desktop'})`);
      fx.mesh.updateMatrixWorld(true);
      const deckProbes = [
        ['NW flare (-307,16)', -307, 16, true],
        ['NE SE approach (185,18)', 185, 18, true],
        ['Lock SW (-120,-15)', -120, -15, true],
        ['Lock SW outer curb (-120,-19.52)', -120, -19.52, true],
        ['Lock NE (0,15)', 0, 15, true],
        ['Lock NE water lip (0,12.15)', 0, 12.15, true],
        ['Lock NE outer curb (0,19.52)', 0, 19.52, true],
        ['SW step north (86.5,-15)', 86.5, -15, true],
        ['SE recess water (80,-15)', 80, -15, false],
        ['SW step south (95,-15)', 95, -15, true],
        ['NE bridge east (155,14)', 155, 14, true],
        ['NW recess outer (-189,28)', -189, 28, true],
        ['SE recess outer (76,-28)', 76, -28, true],
        ['Open water (0,0)', 0, 0, false],
        ['Dry bank outside deck (0,24)', 0, 24, false],
      ];
      for (const [label, ps, pt, expectDeck] of deckProbes) {
        const [pe, pn] = canalToMap(ps, pt);
        const wx = pe - vx, wz = vy - pn;
        const dh = lockSite.deckHeight(wx, wz);
        if (!expectDeck) {
          assert.equal(dh, null, `${area} ${lowFlag ? 'LOW' : 'desktop'}: ${label} off-deck returns null`);
          continue;
        }
        assert.ok(dh !== null, `${area} ${lowFlag ? 'LOW' : 'desktop'}: ${label} returns non-null deckHeight`);
        raycaster.set(new THREE.Vector3(wx, 30, wz), down);
        const hits = raycaster.intersectObject(fx.mesh, false);
        assert.ok(hits.length > 0, `${area} ${lowFlag ? 'LOW' : 'desktop'}: ${label} ray hits concrete coping mesh`);
        assert.ok(Math.abs(hits[0].point.y - dh) < 0.02, `${area} ${lowFlag ? 'LOW' : 'desktop'}: ${label} deckHeight (${dh.toFixed(3)}) matches concrete mesh ray (${hits[0].point.y.toFixed(3)})`);
      }
      fx.dispose();
    }

    // Stray trees/canopy on the canal banks are cleared.
    const [ce, cn] = canalToMap(20, -14);
    assert.equal(lockSite.excludesCanopy(ce, cn), true, `${area}: canal concrete deck clears stray trees/canopy`);
  }

  mustFail(`${area}: disabling riprapWeight fails slope armour check`, () => {
    const muted = Object.assign(Object.create(Object.getPrototypeOf(site)), site, { riprapWeight: () => 0 });
    assert.ok(muted.weights(623100 - 12 * 0.707 - vx, vy - (5055680 + 12 * 0.707), 2.5, 0.3)[3] > 0.9);
  });

  console.log(`PASS ${area}: ${rawCount} causeway poles removed, ${slopeSamples} riprap slopes, boulders grounded (desktop+LOW) & culled at pointtupper-start, DSM canopy cleared (${baseCanopy.maxCanopy.toFixed(1)}m->0m), full-span L8/L7/L6/L5 stripes 0 misses/0 ghosts, Railroad center/edge & CPU t.road & road-free L4 preserved, L7004;L7003 (48m) + L6515 (40m) verified`);
}

console.log(`PASS causeway-site-check (unit, shader, no-duplicate fallback, TallLandmarks LOW/Coarse, ${bakedChecked} baked areas with real Terrain/Props/mutants)`);
