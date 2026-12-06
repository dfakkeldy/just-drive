/**
 * Christmas decorations for the Highland bull on Mabou Mines Road:
 *  - A low-poly Santa hat (reusing buildSantaHatGeometry from car.ts: 1 merged draw, 0 textures)
 *    seated squarely between the bull's horns on rig.head so it follows head tracking.
 *  - A string of coloured bulbs draped along the nearby steel guardrail posts & beam, emitted into
 *    the shared ChristmasDisplays batch (0 extra draw calls, 0 textures) using the planned rail
 *    spans, shared W-beam top-edge geometry, and chunk visibility from Guardrails, plus dusk/night glow pools.
 */
import * as THREE from 'three';
import type { Rig } from '../animals';
import { HIGHLAND_BULL_POSITION } from '../animals';
import { damageShape, surveyedRailDamage } from '../guardrail-damage';
import { LOOK, beamTopEdgePoint } from '../guardrail-look';
import { RAIL, railPoint, railStation, roadLength } from '../guardrail-rules';
import type { Road, Roads } from '../roads';
import { buildSantaHatGeometry } from './car';
import type { DisplayAccumulator } from './display-builder';
import { resolvePalette } from './display-schema';

/** Name of the bull's Santa hat mesh (distinct from the mail car's 'Christmas Santa hat'). */
export const BULL_HAT_NAME = 'Christmas bull Santa hat';

/**
 * Placement of the Santa hat in rig.head local space for the Blender Highland bull GLB
 * (highland-bull.glb & highland-bull-low.glb; head pivot [0, 1.06, -0.68], crown y=0.167..0.201,
 * horn roots at x=±0.07, y=0.058, z=-0.079 sweeping outward before rising to y=0.269 at |x|=0.45).
 */
export const BULL_HAT_ANCHOR = Object.freeze({
  x: 0,
  y: 0.145,
  z: -0.095,
  scale: 0.50,
  tiltX: -0.12,
});

/** Fallback placement in rig.head local space for the built-in code Highland bull (createHighlandBull). */
export const BULL_FALLBACK_HAT_ANCHOR = Object.freeze({
  x: 0,
  y: 0.205,
  z: -0.105,
  scale: 0.62,
  tiltX: -0.10,
});

/** Number of 3.8 m post-to-post guardrail spans decorated beside the Highland bull (12 × 3.8 m = 45.6 m). */
export const BULL_RAIL_SPANS = 12;
/** Metres south of the bull's road projection to begin the guardrail light string (clears the south turn-down terminal). */
export const BULL_RAIL_LEAD_METRES = 14;
/** Height of the post-top light attachment above the top edge of the steel W-beam (postProud + 1 cm). */
export const BULL_RAIL_POST_OFFSET = LOOK.postProud + 0.01;
/** Nominal post-top height above road-edge profile (LOOK.top + BULL_RAIL_POST_OFFSET). */
export const BULL_RAIL_LIGHT_Y = LOOK.top + BULL_RAIL_POST_OFFSET;
/** Maximum mid-span catenary droop between adjacent guardrail posts (metres). */
export const BULL_RAIL_DROOP = 0.13;
/** Number of night light pools placed along the bull's guardrail (<= HOUSE_BUDGET.maxLightPools). */
export const BULL_RAIL_POOLS = 2;

const PROFILE_WEIGHTS = (() => {
  let row = [1];
  for (let n = 0; n < LOOK.smooth * 2; n++) row = [1, ...row.slice(1).map((v, i) => v + row[i]), 1];
  return row;
})();

const _c = new THREE.Color();
function hexToLinear(hex: string): [number, number, number] {
  _c.set(hex);
  return [_c.r, _c.g, _c.b];
}

function mergeHatIntoHeadGeometry(
  headMesh: THREE.Mesh,
  hatGeo: THREE.BufferGeometry,
  anchor: { readonly x: number; readonly y: number; readonly z: number; readonly scale: number; readonly tiltX: number },
): { merged: THREE.BufferGeometry; localBounds: THREE.Box3 } | null {
  const mat = headMesh.material;
  if (Array.isArray(mat) || !(mat as { vertexColors?: boolean }).vertexColors) return null;
  const base = headMesh.geometry;
  const bp = base.getAttribute('position');
  const bn = base.getAttribute('normal');
  const bc = base.getAttribute('color');
  const hp = hatGeo.getAttribute('position');
  const hn = hatGeo.getAttribute('normal');
  const hc = hatGeo.getAttribute('color');
  if (!bp || !bn || !bc || !hp || !hn || !hc) return null;
  if (bc.itemSize !== 3 && bc.itemSize !== 4) return null;

  const hatMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(anchor.x, anchor.y, anchor.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(anchor.tiltX, 0, 0)),
    new THREE.Vector3(anchor.scale, anchor.scale, anchor.scale),
  );
  headMesh.updateMatrix();
  const toMesh = headMesh.matrix.clone().invert().multiply(hatMatrix);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(toMesh);

  const baseCount = bp.count;
  const hatCount = hp.count;
  const totalVerts = baseCount + hatCount;
  const colStride = bc.itemSize;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * colStride);

  for (let i = 0; i < baseCount; i++) {
    positions[i * 3] = bp.getX(i);
    positions[i * 3 + 1] = bp.getY(i);
    positions[i * 3 + 2] = bp.getZ(i);
    normals[i * 3] = bn.getX(i);
    normals[i * 3 + 1] = bn.getY(i);
    normals[i * 3 + 2] = bn.getZ(i);
    colors[i * colStride] = bc.getX(i);
    colors[i * colStride + 1] = bc.getY(i);
    colors[i * colStride + 2] = bc.getZ(i);
    if (colStride === 4) colors[i * colStride + 3] = bc.getW(i);
  }

  const v = new THREE.Vector3();
  const localV = new THREE.Vector3();
  const n = new THREE.Vector3();
  const localBounds = new THREE.Box3();
  for (let i = 0; i < hatCount; i++) {
    const out = baseCount + i;
    v.fromBufferAttribute(hp, i).applyMatrix4(toMesh);
    positions[out * 3] = v.x;
    positions[out * 3 + 1] = v.y;
    positions[out * 3 + 2] = v.z;
    localV.fromBufferAttribute(hp, i).applyMatrix4(hatMatrix);
    localBounds.expandByPoint(localV);
    n.fromBufferAttribute(hn, i).applyMatrix3(normalMatrix).normalize();
    normals[out * 3] = n.x;
    normals[out * 3 + 1] = n.y;
    normals[out * 3 + 2] = n.z;
    colors[out * colStride] = hc.getX(i);
    colors[out * colStride + 1] = hc.getY(i);
    colors[out * colStride + 2] = hc.getZ(i);
    if (colStride === 4) colors[out * colStride + 3] = 1;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, colStride));

  const baseIndex = base.getIndex();
  if (baseIndex) {
    const hatIndex = hatGeo.getIndex();
    const hatIndexCount = hatIndex ? hatIndex.count : hatCount;
    const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(baseIndex.count + hatIndexCount);
    for (let i = 0; i < baseIndex.count; i++) indices[i] = baseIndex.getX(i);
    if (hatIndex) {
      for (let i = 0; i < hatIndexCount; i++) indices[baseIndex.count + i] = baseCount + hatIndex.getX(i);
    } else {
      for (let i = 0; i < hatCount; i++) indices[baseIndex.count + i] = baseCount + i;
    }
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
  }

  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return { merged, localBounds };
}

export class ChristmasBullHat {
  private hatMesh: THREE.Mesh | null = null;
  private hatGeo: THREE.BufferGeometry | null = null;
  private hatMat: THREE.MeshLambertMaterial | null = null;
  private mergedHeadMesh: THREE.Mesh | null = null;
  private mergedHeadGroup: THREE.Group | null = null;
  private mergedOriginalGeo: THREE.BufferGeometry | null = null;
  private mergedGeo: THREE.BufferGeometry | null = null;
  private mergedLocalBounds: THREE.Box3 | null = null;
  private readonly night: boolean;
  private readonly low: boolean;

  constructor(night: boolean, low = false) {
    this.night = night;
    this.low = low;
  }

  get hatTriangles(): number {
    if (!this.hatGeo) return 0;
    const idx = this.hatGeo.getIndex();
    return (idx ? idx.count : this.hatGeo.getAttribute('position').count) / 3;
  }

  get mesh(): THREE.Mesh | null {
    return this.hatMesh;
  }

  get attached(): boolean {
    return !!this.hatMesh || !!this.mergedHeadMesh;
  }

  get mergedIntoHead(): boolean {
    return !!this.mergedHeadMesh;
  }

  get hatWorldBounds(): THREE.Box3 | null {
    if (this.hatMesh && this.hatMesh.visible) {
      this.hatMesh.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(this.hatMesh);
    }
    if (this.mergedHeadGroup && this.mergedHeadMesh?.visible && this.mergedLocalBounds) {
      this.mergedHeadGroup.updateMatrixWorld(true);
      return this.mergedLocalBounds.clone().applyMatrix4(this.mergedHeadGroup.matrixWorld);
    }
    return null;
  }

  attach(rig: Rig, blender = true): void {
    this.detach();
    const anchor = blender ? BULL_HAT_ANCHOR : BULL_FALLBACK_HAT_ANCHOR;
    if (!this.hatGeo) this.hatGeo = buildSantaHatGeometry();

    // On phone LOW, merge the Santa hat directly into rig.head's existing vertex-coloured Lambert mesh
    // so the hat adds strictly 0 draw calls (both main and shadow passes) at every camera distance.
    if (this.low) {
      const headMesh = rig.head.children.find(
        (o): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true && o.name !== BULL_HAT_NAME,
      );
      if (headMesh) {
        const res = mergeHatIntoHeadGeometry(headMesh, this.hatGeo, anchor);
        if (res) {
          this.mergedHeadMesh = headMesh;
          this.mergedHeadGroup = rig.head;
          this.mergedOriginalGeo = headMesh.geometry;
          this.mergedGeo = res.merged;
          this.mergedLocalBounds = res.localBounds;
          headMesh.geometry = res.merged;
          return;
        }
      }
    }

    if (!this.hatMat) {
      this.hatMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        emissive: this.night ? new THREE.Color(0x2a1412) : new THREE.Color(0x000000),
        emissiveIntensity: this.night ? 0.22 : 0,
      });
      this.hatMat.name = BULL_HAT_NAME;
    }
    const hat = new THREE.Mesh(this.hatGeo, this.hatMat);
    hat.name = BULL_HAT_NAME;
    hat.castShadow = true;
    hat.position.set(anchor.x, anchor.y, anchor.z);
    hat.scale.setScalar(anchor.scale);
    hat.rotation.x = anchor.tiltX;
    rig.head.add(hat);
    this.hatMesh = hat;
  }

  detach(): void {
    if (this.hatMesh) {
      this.hatMesh.removeFromParent();
      this.hatMesh = null;
    }
    if (this.mergedHeadMesh && this.mergedOriginalGeo) {
      this.mergedHeadMesh.geometry = this.mergedOriginalGeo;
    }
    if (this.mergedGeo) {
      this.mergedGeo.dispose();
    }
    this.mergedHeadMesh = null;
    this.mergedHeadGroup = null;
    this.mergedOriginalGeo = null;
    this.mergedGeo = null;
    this.mergedLocalBounds = null;
  }

  dispose(): void {
    this.detach();
    if (this.hatGeo) {
      this.hatGeo.dispose();
      this.hatGeo = null;
    }
    if (this.hatMat) {
      this.hatMat.dispose();
      this.hatMat = null;
    }
  }
}

export interface BullRailTerrainLike {
  levelAt(x: number, z: number): number;
  heightAt(x: number, z: number): number | null;
}

export interface BullGuardrailsLike {
  railReady(road: Road, start: number, end: number): boolean;
  railStateKey(road: Road, start: number, end: number): string;
  railTopAt(road: Road, side: number, along: number, requireVisible?: boolean): { x: number; y: number; z: number } | null;
}

/** World-space origin of the Highland bull for ChristmasDisplays street-budget accounting. */
export function bullWorldOrigin(village: readonly [number, number]): { x: number; z: number } {
  return {
    x: HIGHLAND_BULL_POSITION.east - village[0],
    z: village[1] - HIGHLAND_BULL_POSITION.north,
  };
}

/**
 * Fallback smoothed road-edge profile matching Guardrails.makePlanning() and beamTopEdgePoint()
 * used only when a live Guardrails planner is not supplied.
 */
function smoothedRailTop(
  road: Road,
  side: number,
  along: number,
  terrain: BullRailTerrainLike,
  damage: ReturnType<typeof surveyedRailDamage>,
  low: boolean,
): { x: number; y: number; z: number } | null {
  const totalLen = roadLength(road);
  const edgeSample = (idx: number): number | null => {
    const s = idx * RAIL.pitch;
    if (s < 0 || s > totalLen) return null;
    const e = railPoint(road, s, side * road.halfWidth);
    const p = railPoint(road, s, side * (road.halfWidth + RAIL.shoulder));
    const road0 = terrain.levelAt(e.x, e.z) >= 8 ? terrain.heightAt(e.x, e.z) : null;
    const post = terrain.levelAt(p.x, p.z) >= 8 ? terrain.heightAt(p.x, p.z) : null;
    if (road0 === null && post === null) return null;
    return road0 === null ? post : post === null ? road0 : Math.max(road0, post - LOOK.berm);
  };
  const profileAt = (idx: number): number | null => {
    let sum = 0, weight = 0;
    for (let k = -LOOK.smooth; k <= LOOK.smooth; k++) {
      const h = edgeSample(idx + k);
      if (h !== null) {
        const w = PROFILE_WEIGHTS[k + LOOK.smooth];
        sum += h * w;
        weight += w;
      }
    }
    return weight ? sum / weight : null;
  };
  const idx = Math.floor(along / RAIL.pitch);
  const sA = idx * RAIL.pitch, sB = Math.min(totalLen, (idx + 1) * RAIL.pitch);
  const ya = profileAt(idx), yb = profileAt(idx + 1);
  if (ya === null || yb === null) return null;
  const off = side * (road.halfWidth + RAIL.shoulder);
  const a = railPoint(road, sA, off), b = railPoint(road, sB, off);
  const t = sB > sA + 1e-6 ? Math.max(0, Math.min(1, (along - sA) / (sB - sA))) : 0;
  const alongAt = (u: number) => sA + (sB - sA) * u;
  const dent = damage?.road === road ? damage : null;
  return beamTopEdgePoint({
    ax: a.x, az: a.z, bx: b.x, bz: b.z, ya, yb, ua: 0, ub: 0, side,
    pieces: dent ? (low ? 2 : 4) : 1,
    shape: u => damageShape(alongAt(u), dent),
    drop: () => 0,
  }, t);
}

interface BulbStation {
  along: number;
  sag: number;
  ox: number;
  oz: number;
  phaseOffset: number;
  index: number;
}

/**
 * Emit a multicolour string of Christmas lights draped along the steel guardrail beside the Highland bull,
 * directly into the shared DisplayAccumulator (0 extra draw calls, zero duplicate interior post bulbs).
 * Continuously tracks Guardrails plan revisions and chunk visibility so staged tile loads reveal lights
 * as soon as the rail appears and LOW chunk culling hides lights whenever their supporting rail culls.
 */
export function emitBullGuardrailChristmas(
  acc: DisplayAccumulator,
  roads: Pick<Roads, 'nearest'>,
  village: readonly [number, number],
  terrain?: BullRailTerrainLike | null,
  guardrails?: BullGuardrailsLike | null,
): { spans: number; bulbs: number; pools: number } {
  const bull = bullWorldOrigin(village);
  const hit = roads.nearest(bull.x, bull.z, 250, r => r.kind <= 3 && !r.bridge);
  if (!hit) return { spans: 0, bulbs: 0, pools: 0 };

  const road = hit.road;
  const totalLen = roadLength(road);
  const bullAlong = railStation(road, hit.seg, hit.t);
  const side = Math.sign((bull.x - hit.x) * Math.cos(hit.heading) + (bull.z - hit.z) * Math.sin(hit.heading)) || -1;
  const damage = surveyedRailDamage(roads as Roads, village);

  const firstPost = Math.max(
    RAIL.postPitch,
    Math.floor((bullAlong - BULL_RAIL_LEAD_METRES) / RAIL.postPitch) * RAIL.postPitch,
  );
  const maxSpans = Math.min(BULL_RAIL_SPANS, Math.floor((totalLen - RAIL.postPitch - firstPost) / RAIL.postPitch));
  if (maxSpans <= 0) return { spans: 0, bulbs: 0, pools: 0 };
  const lastPost = firstPost + maxSpans * RAIL.postPitch;

  const spacing = acc.low ? 0.68 : 0.48;
  const spanCount = Math.max(2, Math.floor(RAIL.postPitch / spacing) + 1);
  const colors = resolvePalette('multicolour').map(hexToLinear);
  const bulbSize = 1.15 * 0.24;
  const stations: BulbStation[] = [];

  for (let k = 0; k < maxSpans; k++) {
    const s0 = firstPost + k * RAIL.postPitch;
    const s1 = s0 + RAIL.postPitch;
    const endIdx = k === maxSpans - 1 ? spanCount : spanCount - 1;
    for (let i = 0; i < endIdx; i++) {
      const t = i / (spanCount - 1);
      const along = s0 + (s1 - s0) * t;
      const rp = railPoint(road, along, 0);
      const ox = Math.cos(rp.heading) * side;
      const oz = Math.sin(rp.heading) * side;
      stations.push({
        along,
        sag: Math.sin(t * Math.PI) * BULL_RAIL_DROOP,
        ox,
        oz,
        phaseOffset: k * 1.37 + t * 6.28,
        index: stations.length,
      });
    }
  }

  const edgeProbes = Array.from({ length: maxSpans + 1 }, (_, k) =>
    railPoint(road, firstPost + k * RAIL.postPitch, side * road.halfWidth),
  );
  const level8Ready = (t: BullRailTerrainLike | null | undefined): boolean => {
    if (!t) return false;
    for (const ep of edgeProbes) {
      if (t.levelAt(ep.x, ep.z) < 8) return false;
    }
    return true;
  };
  const terrainReady = (t: BullRailTerrainLike | null | undefined): boolean =>
    level8Ready(t) && (guardrails ? guardrails.railReady(road, firstPost, lastPost) : true);
  const topAt = (along: number, t: BullRailTerrainLike): { x: number; y: number; z: number } | null =>
    guardrails ? guardrails.railTopAt(road, side, along, true) : smoothedRailTop(road, side, along, t, damage, acc.low);

  const hiddenPositions = (): number[] => {
    const out: number[] = [];
    for (const st of stations) {
      const rp = railPoint(road, st.along, side * (road.halfWidth + RAIL.shoulder));
      out.push(rp.x, -500, rp.z);
    }
    return out;
  };

  const sampleBulbPositions = (t: BullRailTerrainLike): number[] | null => {
    if (!guardrails && !terrainReady(t)) return null;
    if (guardrails) {
      const key = guardrails.railStateKey(road, firstPost, lastPost);
      if (!key) return null;
      if (!level8Ready(t)) return hiddenPositions();
      const ready = guardrails.railReady(road, firstPost, lastPost);
      const out: number[] = [];
      for (const st of stations) {
        const top = ready ? topAt(st.along, t) : (guardrails.railTopAt(road, side, st.along, true));
        if (top && ready) {
          out.push(top.x - st.ox * 0.03, top.y + BULL_RAIL_POST_OFFSET - st.sag, top.z - st.oz * 0.03);
        } else {
          const rp = railPoint(road, st.along, side * (road.halfWidth + RAIL.shoulder));
          out.push(rp.x, -500, rp.z);
        }
      }
      return out;
    }
    const out: number[] = [];
    for (const st of stations) {
      const top = topAt(st.along, t);
      if (top) {
        out.push(top.x - st.ox * 0.03, top.y + BULL_RAIL_POST_OFFSET - st.sag, top.z - st.oz * 0.03);
      } else {
        const rp = railPoint(road, st.along, side * (road.halfWidth + RAIL.shoulder));
        out.push(rp.x, -500, rp.z);
      }
    }
    return out;
  };

  const startBulbs = acc.totalBulbs;
  const startPools = acc.lightPools.length;
  const startSeats = acc.yardSeats.length;
  const initialPositions = terrain ? sampleBulbPositions(terrain) : null;
  let lastRailKey = initialPositions && guardrails
    ? `${level8Ready(terrain) ? 1 : 0}:${guardrails.railReady(road, firstPost, lastPost) ? 1 : 0}:${guardrails.railStateKey(road, firstPost, lastPost)}`
    : '';

  const emitBulbs = (positions: readonly number[] | null) => {
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      let x: number, y: number, z: number;
      if (positions) {
        x = positions[i * 3];
        y = positions[i * 3 + 1];
        z = positions[i * 3 + 2];
      } else {
        const rp = railPoint(road, st.along, side * (road.halfWidth + RAIL.shoulder));
        x = rp.x;
        y = -500;
        z = rp.z;
      }
      const col = colors[i % colors.length];
      if (!acc.addBulb(x, y, z, col, bulbSize, 'twinkle', 0.85, st.phaseOffset, st.index, false)) break;
    }
  };

  const midEdge = railPoint(road, (firstPost + lastPost) * 0.5, side * road.halfWidth);
  if (guardrails) {
    // Always keep watching Guardrails plan revisions and chunk visibility so staged loads reveal
    // lights when the rail appears and LOW chunk culling hides lights whenever the rail culls.
    acc.recordYardProp(
      midEdge.x,
      midEdge.z,
      -500,
      () => emitBulbs(initialPositions),
      {
        minLevel: 8,
        customSeat: t => {
          const rawKey = guardrails.railStateKey(road, firstPost, lastPost);
          if (!rawKey) return null;
          const nextKey = `${level8Ready(t) ? 1 : 0}:${guardrails.railReady(road, firstPost, lastPost) ? 1 : 0}:${rawKey}`;
          if (nextKey === lastRailKey) return null;
          const bulbPositions = sampleBulbPositions(t);
          if (!bulbPositions) return null;
          lastRailKey = nextKey;
          return { bulbPositions, keepWatching: true };
        },
      },
    );
  } else if (initialPositions) {
    emitBulbs(initialPositions);
  } else {
    acc.recordYardProp(
      midEdge.x,
      midEdge.z,
      -500,
      () => emitBulbs(null),
      {
        minLevel: 8,
        customSeat: t => {
          const bulbPositions = sampleBulbPositions(t);
          return bulbPositions ? { bulbPositions } : null;
        },
      },
    );
  }

  // Two warm festive night light pools flanking the bull so the guardrail, snow and bull glow softly
  // at dusk/night without placing a close point light directly in front of the bull's face/hat.
  const poolSpecs: readonly { along: number; hex: string; intensity: number }[] = [
    { along: Math.min(lastPost - 2, bullAlong + 4.5), hex: '#ffc878', intensity: 0.95 },
    { along: Math.max(firstPost + 2, bullAlong - 11), hex: '#ff9668', intensity: 0.90 },
  ];
  for (const ps of poolSpecs) {
    const pos = railPoint(road, ps.along, side * (road.halfWidth + RAIL.shoulder + 0.52));
    const initialTop = initialPositions && terrain ? topAt(ps.along, terrain) : null;
    if (initialTop) {
      acc.addLightPool(pos.x, initialTop.y + 0.95, pos.z, ps.hex, ps.intensity, false);
    } else {
      const edge = railPoint(road, ps.along, side * road.halfWidth);
      acc.recordYardProp(edge.x, edge.z, -500, () => {}, {
        minLevel: 8,
        latePool: { x: pos.x, yOffset: 0.95, z: pos.z, hex: ps.hex, intensity: ps.intensity },
        customSeat: t => {
          if (!terrainReady(t)) return null;
          const top = topAt(ps.along, t);
          // Stay unseated until a planned visible rail actually appears here (handles staged tile loads).
          return top ? { poolY: top.y } : null;
        },
      });
    }
  }

  const latePools = acc.yardSeats.slice(startSeats).filter(s => !!s.latePool).length;
  return {
    spans: maxSpans,
    bulbs: acc.totalBulbs - startBulbs,
    pools: (acc.lightPools.length - startPools) + latePools,
  };
}
