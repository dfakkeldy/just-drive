import type * as THREE from 'three';

/** Labels for an art style. A style must know a house, the church or the player's car without guessing from paint.
 * The label is a glow too faint to see (about 1/3300 of white) in the material's emissive colour. That is a value the
 * shader already has, so a label costs no shader program, which matters on a phone. art-style.ts reads it back and
 * takes it away again. With no style chosen, nothing is labelled. */
export const artTags: {
  on: boolean;
  /** A style may sort wall paints into up to six groups (0 to 5) from the original colour, before any shading. */
  wall?: (paint: readonly number[]) => number;
  /** A style without trees (art-style-choice.ts): a site leaves its own trees out too, with their collisions. */
  treeless?: boolean;
} = { on: false };
/** buildings.ts: what each corner of a house is, in the attribute `artPart` (a byte, not normalized). Only in a style.
 * A wall corner is ART_PART.wall + 8 * its paint group from `artTags.wall` (0 when a style has no groups). */
export const ART_PART = { other: 0, wall: 1, trim: 2, pane: 3, roof: 4 } as const;
export const ART_TAG = { building: 0x010000, landmark: 0x000100, car: 0x000001, traffic: 0x010100, lanePaint: 0x000101, sign: 0x010001 } as const;

export function artTag(material: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial, kind: keyof typeof ART_TAG): void {
  if (artTags.on) material.emissive.setHex(ART_TAG[kind]);
}

/** Both mail cars (code and Blender) name their paint 'Body paint': a style knows the mail car by it. */
export function tagMailCar<T extends { root: THREE.Object3D }>(car: T): T {
  car.root.traverse(object => {
    const own = (object as THREE.Mesh).material;
    for (const m of Array.isArray(own) ? own : own ? [own] : []) {
      if (m.name === 'Body paint' && 'emissive' in m) artTag(m as THREE.MeshStandardMaterial, 'car');
    }
  });
  return car;
}
