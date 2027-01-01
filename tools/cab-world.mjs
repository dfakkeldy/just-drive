// A map in Node for the self-driving cab's checks: the real roads (with the town's fitted streets), the real land tiles
// when they are present, and the real Vehicle. It draws nothing.
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Terrain } from '../web/src/terrain.ts';
import { Roads } from '../web/src/roads.ts';
import { Vehicle } from '../web/src/vehicle.ts';
import { townStreets } from '../web/src/hawkesbury-streets.ts';
import { OBSERVED_ROAD_SIGNS, resolveObservedSigns } from '../web/src/road-signs.ts';
import { highway19Signs, shoreSigns, inlandSigns } from '../web/src/judique-guides.ts';
import { signedNetwork } from '../web/src/speed-signs.ts';
import { TroyTrailheadSite } from '../web/src/troy-trailhead.ts';
import { cabNetwork } from '../web/src/cab/route.ts';

const EDGE = 120, SEA = -.2;
const maps = new WeakMap();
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
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 4; c++) pixels[i * 4 + c] = c < ch ? dec[i * ch + c] : 255;
  return { pixels, width: w, height: h, close() {} };
}
export const rig = () => { const o = () => new THREE.Object3D(); return { root: o(), body: o(), steer: { fl: o(), fr: o() }, wheels: { fl: o(), fr: o(), rl: o(), rr: o() }, brakeLights: [], driverEye: o() }; };

/** Roads and network of an area from its public files. `dir` has manifest.json and roads.json. */
export function readMap(area, dir) {
  const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8')), data = JSON.parse(readFileSync(`${dir}/roads.json`, 'utf8'));
  const lines = data.roads.slice(), town = area === 'pointtupper' ? townStreets(data.roads, manifest.village, false, manifest.origin) : null;
  town?.applyToRoads(lines);
  const [e, n] = manifest.village, m = manifest.mid;
  const bounds = [m[0] - e + EDGE, n - m[3] + EDGE, m[2] - e - EDGE, n - m[1] - EDGE];
  return { area, dir, manifest, data: { ...data, roads: lines }, town, bounds, at: (east, north) => ({ x: east - e, z: n - north }) };
}
/** Land under the wheels from the baked tiles, loaded as the car reaches them. `read` gives the bytes of a file. */
export function openLand(map, read = readFileSync) {
  const { manifest, dir, town } = map;
  THREE.TextureLoader.prototype.load = () => new THREE.Texture();
  globalThis.fetch = async path => new Response(await read(path));
  globalThis.createImageBitmap = async blob => decodePng(Buffer.from(await blob.arrayBuffer()));
  globalThis.OffscreenCanvas = class { getContext() { let b; return { drawImage(v) { b = v; }, getImageData() { return { data: b.pixels }; } }; } };
  const terrain = new Terrain(manifest, dir, {}, 1.5, SEA);
  terrain.low = true;
  if (town) terrain.sites.push(...town.sites);
  // Fit the loaded world separately. The remote map must start with the
  // original survey, without the scene's extra road already in its input.
  const trail = TroyTrailheadSite.forArea(map.area, manifest.village, manifest.mid);
  if (trail) terrain.sites.push(...trail.sites);
  const data = trail ? { ...map.data, roads: [...map.data.roads, ...trail.added] } : map.data;
  const roads = new Roads(data, manifest.village, terrain);
  maps.set(roads, map);
  const have = new Set(), [e, n] = manifest.village;
  const levels = Object.fromEntries(Object.entries(manifest.levels).map(([k, v]) => [k, new Set(v)]));
  const load = async (x, z, reach = 260) => {
    for (const level of [8, 7, 6]) {
      const size = manifest.size / 2 ** level, i0 = Math.floor((x + e - reach - manifest.origin[0]) / size), i1 = Math.floor((x + e + reach - manifest.origin[0]) / size);
      const j0 = Math.floor((manifest.origin[1] - (n - z) - reach) / size), j1 = Math.floor((manifest.origin[1] - (n - z) + reach) / size);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const key = `${level}/${i}_${j}`;
        if (have.has(key)) continue;
        have.add(key);
        if (levels[level]?.has(`${i}_${j}`)) await terrain.loadNow(level, i, j);
      }
    }
  };
  return { terrain, roads, load };
}
/** Flat land for checks of a made-up street plan: no tiles at all. */
export function flatLand(list, { half = 3000 } = {}) {
  const roads = list.map(r => ({ bridge: false, name: null, ...r }));
  const nearest = (x, z, reach = 60, filter) => {
    let best = null;
    for (const road of roads) {
      if (filter && !filter(road)) continue;
      for (let seg = 0; seg + 1 < road.pts.length; seg++) {
        const [ax, az] = road.pts[seg], [bx, bz] = road.pts[seg + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const px = ax + dx * t, pz = az + dz * t, dist = Math.hypot(x - px, z - pz);
        if (dist <= reach && (!best || dist < best.dist)) best = { road, dist, x: px, z: pz, heading: Math.atan2(dx, -dz), seg, t };
      }
    }
    return best;
  };
  const surfaceAt = (x, z) => { const r = nearest(x, z, 60); return { ground: 10, canopy: 0, level: 8, kind: r && r.dist <= r.road.halfWidth ? r.road.kind : 0, roadDist: r?.dist ?? 99, halfWidth: r?.road.halfWidth ?? 0 }; };
  return { terrain: { surfaceAt, heightAt: () => 10, drawnHeightAt: () => 10, withGroundContact: (_, run) => run(), withContactHeight: (_, run) => run(), contactRevision: 0 }, roads: { roads, nearest, deckHeight: () => null }, load: async () => {}, bounds: [-half, -half, half, half] };
}
export function mapEntries(map) {
  return map.town?.withRoadSigns(OBSERVED_ROAD_SIGNS) ??
    (map.area === 'judique' ? OBSERVED_ROAD_SIGNS.concat(highway19Signs, shoreSigns, inlandSigns, map.markers ?? []) : OBSERVED_ROAD_SIGNS);
}
export function mapSigns(map, roads) {
  return resolveObservedSigns(roads.roads, map.manifest.village, true, mapEntries(map));
}
export function network(roads, bounds) {
  const map = maps.get(roads);
  return map ? signedNetwork(roads, map.manifest, mapSigns(map, roads)) : cabNetwork(roads.roads, bounds);
}
export function car(world, spec, x, z, heading) {
  const v = new Vehicle(rig(), world.terrain, world.roads, SEA, spec);
  v.canDrift = false; v.assist = 0;
  v.place(x, z, heading);
  return v;
}
/** Every land folder that this computer has for an area. */
export const landDir = area => [`data/baked/areas/${area}`, area === 'mabou' ? 'data/baked/terrain' : ''].find(d => d && existsSync(`${d}/manifest.json`)) ?? null;
