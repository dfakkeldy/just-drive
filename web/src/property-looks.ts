import type { Building, BuildingStyle } from './buildings';
import { applyPropertyLookPack, type AreaPropertyLooks, type PropertyLookRoofBox } from './property-looks-apply';
import cansocausewayLooks from './property-looks/cansocauseway.json';
import judiqueLooks from './property-looks/judique.json';
import mabouLooks from './property-looks/mabou.json';
import pointtupperLooks from './property-looks/pointtupper.json';
import porthoodLooks from './property-looks/porthood.json';

export { applyPropertyLookPack, type AreaPropertyLooks, type PropertyLookOverride, type PropertyLookRoofBox } from './property-looks-apply';

const AREA_LOOKS: Partial<Record<string, AreaPropertyLooks>> = {
  cansocauseway: cansocausewayLooks as unknown as AreaPropertyLooks,
  judique: judiqueLooks as unknown as AreaPropertyLooks,
  mabou: mabouLooks as unknown as AreaPropertyLooks,
  pointtupper: pointtupperLooks as unknown as AreaPropertyLooks,
  porthood: porthoodLooks as unknown as AreaPropertyLooks,
};

export function areaPropertyLooks(areaId: string): AreaPropertyLooks | null {
  return AREA_LOOKS[areaId] ?? null;
}

/**
 * Apply dash-cam look overrides to an area's drawn buildings and styles.
 * Verifies each override against its anchored survey position so a rebake never paints the wrong building.
 * Never alters property IDs, footprints, positions, or un-overridden buildings.
 */
export function applyPropertyLooks(
  areaId: string,
  list: Building[],
  baseStyles?: Record<string, BuildingStyle>,
): { buildings: Building[]; styles: Record<string, BuildingStyle>; roofBoxes: PropertyLookRoofBox[] } | null {
  const pack = AREA_LOOKS[areaId];
  if (!pack) return null;
  return applyPropertyLookPack(pack, list, baseStyles);
}
