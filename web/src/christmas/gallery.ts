/**
 * House gallery framing (?xmas=gallery&house=<id>): places the mail car to frame one decorated house
 * clearly at night in both chase view (car + house front at a 3/4 angle) and seat view (looking out
 * the windshield directly at the lit house). Pure math, testable in Node.
 */
import type { Building, BuildingStyle } from '../buildings';
import { buildingAnchors } from './placement';

export interface GalleryPose {
  readonly buildingId: number;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly houseCenter: { readonly x: number; readonly z: number };
}

/**
 * Compute a clean car placement framing a target house.
 *  - `seat`: car faces directly toward the house front from ~17 m out so the full house fills the windshield.
 *  - `chase`: car sits slightly angled across the front yard/road (~12 m out, offset to one side) pointing toward
 *    the house front so the chase camera (7.4 m behind the car) frames both the festive mail car and the glowing house!
 */
export function galleryPoseForHouse(
  building: Building,
  style: BuildingStyle | undefined,
  village: readonly [number, number],
  exag: number,
  seaLevel: number,
  view: 'chase' | 'seat',
): GalleryPose {
  const anchors = buildingAnchors(building, style, village, exag, seaLevel);
  const fn = anchors.frontNormal;
  const fr = anchors.frontRight;
  const distOut = anchors.depth + (view === 'seat' ? 16.5 : 10.0);
  const sideShift = view === 'seat' ? 0 : Math.min(4.5, anchors.span * 0.45);
  const x = anchors.cx + fn.x * distOut + fr.x * sideShift;
  const z = anchors.cz + fn.z * distOut + fr.z * sideShift;
  // Aim toward the house front centre (game heading: 0 = north (-Z), clockwise positive -> atan2(dx, -dz)).
  const lookX = anchors.cx + fn.x * (anchors.depth * 0.4);
  const lookZ = anchors.cz + fn.z * (anchors.depth * 0.4);
  const heading = Math.atan2(lookX - x, -(lookZ - z));
  return {
    buildingId: anchors.buildingId,
    x,
    z,
    heading,
    houseCenter: { x: anchors.cx, z: anchors.cz },
  };
}
