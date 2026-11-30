/**
 * Christmas decorations for the Port Hood Mail Depot exterior, using the exact same frame math as depot.ts
 * (`frameToMap(DEPOT_FRAME, ...)`) and the shared Christmas DisplayAccumulator (zero real business names or logos).
 * Shares the single area draw batch in ChristmasDisplays so Port Hood stays <= 4 draw calls total.
 */
import { DEPOT_DOCK, DEPOT_FRAME, DEPOT_HALL, DEPOT_OFFICE, type DepotSite } from '../depot-site';
import { frameToMap } from '../site-kit';
import type { DisplayAccumulator } from './display-builder';
import type { Vec3 } from './placement';

/** Convert depot-local (lx, ly, lz) into world coordinates matching site-kit.ts Kit.at(DEPOT_FRAME, 0). */
export function depotLocalToWorld(
  village: readonly [number, number],
  baseY: number,
  lx: number,
  ly: number,
  lz: number,
): Vec3 {
  const [e, n] = frameToMap(DEPOT_FRAME, lx, lz);
  return { x: e - village[0], y: baseY + ly, z: village[1] - n };
}

export interface DepotTerrainLike {
  levelAt(x: number, z: number): number;
  hasFinest?(x: number, z: number): boolean;
  meshHeightAt?(x: number, z: number): number | null;
}

/** Exact same terrain readiness gate as PortHoodDepot.update() in depot.ts (level 8 when finest exists, else 7). */
export function depotTerrainReady(site: Pick<DepotSite, 'probes'>, terrain: DepotTerrainLike): boolean {
  return !site.probes.some(([x, z]) => terrain.levelAt(x, z) < (terrain.hasFinest?.(x, z) ? 8 : 7));
}

/**
 * Emit Port Hood Mail Depot's exterior Christmas lights, canopy garland, door wreaths, flanking trees and dock pool
 * directly into the shared area DisplayAccumulator. When `baseY` is null (terrain not yet at depot readiness), records
 * lazy grounding seats using the exact `site.probes` readiness rule and `terrain.meshHeightAt` used by depot.ts.
 */
export function emitDepotChristmas(
  acc: DisplayAccumulator,
  site: Pick<DepotSite, 'village' | 'centre'> & { readonly probes?: DepotSite['probes'] },
  baseY: number | null,
  groundAt?: (x: number, z: number) => number | null,
): void {
  const knownBase = baseY !== null && Number.isFinite(baseY);
  const y0 = knownBase ? baseY : -500;
  const toWorld = (lx: number, ly: number, lz: number) => depotLocalToWorld(site.village, y0, lx, ly, lz);
  const [, front, north, south] = DEPOT_HALL;
  const [, dx1, dz0, dz1] = DEPOT_DOCK;
  const [, ofr, on, os] = DEPOT_OFFICE;

  // Outward normal of the front (+x) wall in world space from frameToMap.
  const [e0, n0] = frameToMap(DEPOT_FRAME, 0, 0);
  const [e1, n1] = frameToMap(DEPOT_FRAME, 1, 0);
  const fn: Vec3 = { x: e1 - e0, y: 0, z: -(n1 - n0) };
  const poolPos = toWorld(dx1 + 1.6, 3.1, (dz0 + dz1) * 0.5);

  const emitBuildingDecor = () => {
    // 1. Hall front eave red & green chase lights (y = 4.32 along Highway 19 facade).
    acc.emitString(
      toWorld(front + 0.45, 4.32, north - 0.3),
      toWorld(front + 0.45, 4.32, south + 0.3),
      { palette: 'red-green', pattern: 'chase', speed: 0.9, spacing: 0.55, size: 1.15, droop: 0.04 },
      0.5, false, acc.low ? 1.25 : 1.0, true,
    );

    // 2. Loading dock canopy fascia warm-white lights + lit evergreen garland with red bows.
    const canA = toWorld(dx1 + 0.40, 2.80, dz0 - 0.15);
    const canB = toWorld(dx1 + 0.40, 2.80, dz1 + 0.15);
    acc.emitString(
      canA, canB,
      { palette: 'warm-white', pattern: 'twinkle', speed: 0.75, spacing: 0.48, size: 1.05, droop: 0.03 },
      1.7, false, acc.low ? 1.25 : 1.0, true,
    );
    acc.emitGarland(canA, canB, true, true, 'warm-white', 'steady', true);

    // 3. Supervisor's office wing front eave lights.
    acc.emitString(
      toWorld(ofr + 0.34, 3.12, on),
      toWorld(ofr + 0.34, 3.12, os + 0.25),
      { palette: 'gold-red', pattern: 'steady', spacing: 0.55, size: 1.0, droop: 0.03 },
      2.4, false, acc.low ? 1.25 : 1.0, true,
    );

    // 4. Festive lit wreaths on the personnel entrance door wall (z = 4.6) and office front.
    acc.emitWreath(toWorld(front + 0.18, 2.05, 4.6), fn, 0.42, '#c81d25', true, 'warm-white', true);
    acc.emitWreath(toWorld(ofr + 0.18, 2.15, 10.1), fn, 0.38, '#c81d25', true, 'warm-white', true);
  };

  const depotProbes = site.probes ?? [[site.centre.x, site.centre.z] as const];
  if (knownBase) {
    emitBuildingDecor();
    acc.addLightPool(poolPos.x, poolPos.y, poolPos.z, '#ffd088', 1.15, true);
  } else {
    acc.recordYardProp(site.centre.x, site.centre.z, y0, emitBuildingDecor, {
      probes: depotProbes,
      useMeshHeight: true,
      latePool: { x: poolPos.x, yOffset: 3.1, z: poolPos.z, hex: '#ffd088', intensity: 1.15 },
    });
  }

  // 5. Two wrapped evergreen trees flanking the loading bay and personnel steps.
  for (const [lx, lz, h, seed] of [
    [front + 2.35, 6.25, 2.8, 3.1],
    [dx1 + 1.15, dz0 - 1.1, 2.6, 4.7],
  ] as const) {
    const p = toWorld(lx, 0, lz);
    const sampled = knownBase ? groundAt?.(p.x, p.z) : null;
    const knownTree = sampled !== null && sampled !== undefined && Number.isFinite(sampled);
    const treeY = knownTree ? sampled : y0;
    const emitTree = () => acc.emitYardTree(
      { x: p.x, y: treeY, z: p.z },
      h,
      { palette: 'multicolour', pattern: 'twinkle', speed: 0.85, size: 1.05 },
      true, seed, true,
    );
    if (knownTree) emitTree();
    else acc.recordYardProp(p.x, p.z, treeY, emitTree, { probes: depotProbes, useMeshHeight: true, fallbackCenter: site.centre });
  }
}
