/**
 * Christmas decorations for the Highland bull on Mabou Mines Road:
 *  - A low-poly Santa hat (reusing buildSantaHatGeometry from car.ts: 1 merged draw, 0 textures)
 *    seated squarely between the bull's horns on rig.head so it follows head tracking.
 *  - A string of coloured bulbs draped along the nearby steel guardrail posts & beam, emitted into
 *    the shared ChristmasDisplays batch (0 extra draw calls, 0 textures) with dusk/night glow pools.
 */
import * as THREE from 'three';
import type { Rig } from '../animals';
import { HIGHLAND_BULL_POSITION } from '../animals';
import { damageShape, surveyedRailDamage } from '../guardrail-damage';
import { LOOK } from '../guardrail-look';
import { RAIL, railPoint, railStation, roadLength } from '../guardrail-rules';
import type { Roads } from '../roads';
import { buildSantaHatGeometry } from './car';
import type { DisplayAccumulator } from './display-builder';
import type { Vec3 } from './placement';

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
/** Height of the post-top light attachment above the road-edge reference height (LOOK.top + LOOK.postProud + 1 cm). */
export const BULL_RAIL_LIGHT_Y = LOOK.top + LOOK.postProud + 0.01;
/** Number of night light pools placed along the bull's guardrail (<= HOUSE_BUDGET.maxLightPools). */
export const BULL_RAIL_POOLS = 2;

export class ChristmasBullHat {
  private hatMesh: THREE.Mesh | null = null;
  private hatGeo: THREE.BufferGeometry | null = null;
  private hatMat: THREE.MeshLambertMaterial | null = null;
  private readonly night: boolean;

  constructor(night: boolean) {
    this.night = night;
  }

  get hatTriangles(): number {
    return this.hatGeo ? this.hatGeo.getAttribute('position').count / 3 : 0;
  }

  get mesh(): THREE.Mesh | null {
    return this.hatMesh;
  }

  get hatWorldBounds(): THREE.Box3 | null {
    if (!this.hatMesh || !this.hatMesh.visible) return null;
    this.hatMesh.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(this.hatMesh);
  }

  attach(rig: Rig, blender = true): void {
    this.detach();
    const anchor = blender ? BULL_HAT_ANCHOR : BULL_FALLBACK_HAT_ANCHOR;
    if (!this.hatGeo) this.hatGeo = buildSantaHatGeometry();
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

/** World-space origin of the Highland bull for ChristmasDisplays street-budget accounting. */
export function bullWorldOrigin(village: readonly [number, number]): { x: number; z: number } {
  return {
    x: HIGHLAND_BULL_POSITION.east - village[0],
    z: village[1] - HIGHLAND_BULL_POSITION.north,
  };
}

/**
 * Emit a multicolour string of Christmas lights draped along the steel guardrail beside the Highland bull,
 * directly into the shared DisplayAccumulator (0 extra draw calls). When level-8 terrain is not yet loaded
 * at Mabou Mines (typical when starting in Mabou village), records per-span archSeat and latePool entries
 * that snap onto the exact level-8 road-edge height once the player approaches.
 */
export function emitBullGuardrailChristmas(
  acc: DisplayAccumulator,
  roads: Pick<Roads, 'nearest'>,
  village: readonly [number, number],
  terrain?: BullRailTerrainLike | null,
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
  const baseOffset = side * (road.halfWidth + RAIL.shoulder - 0.03);
  const edgeOffset = side * road.halfWidth;
  const spacing = acc.low ? 0.68 : 0.48;
  const startBulbs = acc.totalBulbs;
  const startPools = acc.lightPools.length;
  const startSeats = acc.yardSeats.length;
  let spans = 0;

  for (let k = 0; k < BULL_RAIL_SPANS; k++) {
    const s0 = firstPost + k * RAIL.postPitch;
    const s1 = s0 + RAIL.postPitch;
    if (s1 > totalLen - RAIL.postPitch) break;

    const edgeA = railPoint(road, s0, edgeOffset);
    const edgeB = railPoint(road, s1, edgeOffset);
    const dA = damageShape(s0, damage);
    const dB = damageShape(s1, damage);
    const railA = railPoint(road, s0, baseOffset + side * dA.bend);
    const railB = railPoint(road, s1, baseOffset + side * dB.bend);

    const readyA = !!terrain && terrain.levelAt(edgeA.x, edgeA.z) >= 8;
    const readyB = !!terrain && terrain.levelAt(edgeB.x, edgeB.z) >= 8;
    const gA = readyA ? terrain!.heightAt(edgeA.x, edgeA.z) : null;
    const gB = readyB ? terrain!.heightAt(edgeB.x, edgeB.z) : null;
    const known = gA !== null && Number.isFinite(gA) && gB !== null && Number.isFinite(gB);
    const baseA = known ? gA : -500;
    const baseB = known ? gB : -500;

    const ptA: Vec3 = { x: railA.x, y: baseA + BULL_RAIL_LIGHT_Y - dA.sag + dA.lip, z: railA.z };
    const ptB: Vec3 = { x: railB.x, y: baseB + BULL_RAIL_LIGHT_Y - dB.sag + dB.lip, z: railB.z };

    const emitSpan = () => {
      acc.emitString(
        ptA,
        ptB,
        {
          palette: 'multicolour',
          pattern: 'twinkle',
          speed: 0.85,
          spacing,
          size: 1.15,
          droop: 0.13,
        },
        k * 1.37,
        false,
        1.0,
        false,
      );
    };

    if (known) {
      emitSpan();
    } else {
      const bulbT: number[] = [];
      const dx = ptB.x - ptA.x, dz = ptB.z - ptA.z;
      const len2 = dx * dx + dz * dz || 1;
      acc.recordYardProp(
        (edgeA.x + edgeB.x) * 0.5,
        (edgeA.z + edgeB.z) * 0.5,
        -500,
        () => {
          const b0 = acc.bulbPos.length;
          emitSpan();
          for (let i = b0; i < acc.bulbPos.length; i += 3) {
            const bx = acc.bulbPos[i], bz = acc.bulbPos[i + 2];
            const t = Math.max(0, Math.min(1, ((bx - ptA.x) * dx + (bz - ptA.z) * dz) / len2));
            bulbT.push(t);
          }
        },
        {
          minLevel: 8,
          archSeat: {
            fromX: edgeA.x,
            fromZ: edgeA.z,
            toX: edgeB.x,
            toZ: edgeB.z,
            fromBaseY: baseA,
            toBaseY: baseB,
            solidT: [],
            glowT: [],
            bulbT,
          },
        },
      );
    }
    spans++;
  }

  // Two warm festive night light pools so the guardrail, snow and bull glow softly at dusk/night.
  const poolSpecs: readonly { along: number; hex: string; intensity: number }[] = [
    { along: bullAlong, hex: '#ffc878', intensity: 1.15 },
    { along: Math.max(firstPost + 2, bullAlong - 11), hex: '#ff9668', intensity: 0.95 },
  ];
  for (const ps of poolSpecs) {
    const edge = railPoint(road, ps.along, edgeOffset);
    const pos = railPoint(road, ps.along, baseOffset + side * 0.55);
    const ready = !!terrain && terrain.levelAt(edge.x, edge.z) >= 8;
    const g = ready ? terrain!.heightAt(edge.x, edge.z) : null;
    if (g !== null && Number.isFinite(g)) {
      acc.addLightPool(pos.x, g + 1.65, pos.z, ps.hex, ps.intensity, false);
    } else {
      acc.recordYardProp(edge.x, edge.z, -500, () => {}, {
        minLevel: 8,
        latePool: { x: pos.x, yOffset: 1.65, z: pos.z, hex: ps.hex, intensity: ps.intensity },
      });
    }
  }

  const latePools = acc.yardSeats.slice(startSeats).filter(s => !!s.latePool).length;
  return {
    spans,
    bulbs: acc.totalBulbs - startBulbs,
    pools: (acc.lightPools.length - startPools) + latePools,
  };
}
