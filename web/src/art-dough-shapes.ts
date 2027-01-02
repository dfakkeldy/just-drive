// The outlines of the Play-Doh trees: a pinched cone (0), a ball on a stick (1) and a low mound (2). Radius 1, height 1.

/** How fine a dough tree is. `round` is for the trees beside the road on a phone, which has no `near` bodies.
 * `speck` is for far trees: 5 to 20 faces, and no trunk. */
export type DoughSize = 'near' | 'round' | 'middle' | 'speck';

/** From the top down: [radius, height]. */
export function doughOutline(shape: number, size: DoughSize): [number, number][] {
  const cone = shape === 0, mound = shape === 2, fine = size === 'near', speck = size === 'speck';
  return speck ? cone ? [[0, 1], [1, 0.08]] : mound ? [[0, 0.72], [1, 0]] : [[0, 1], [0.86, 0.84], [0.86, 0.44], [0, 0.27]]
    : cone ? fine ? [[0, 1], [0.13, 0.97], [0.24, 0.87], [0.52, 0.58], [0.84, 0.28], [0.98, 0.15], [0.93, 0.07], [0.6, 0.04], [0, 0.04]]
      : [[0, 1], [0.24, 0.86], [1, 0.13], [0, 0.06]]
    : mound ? fine ? [[0, 0.72], [0.45, 0.66], [0.82, 0.46], [1, 0.2], [0.92, -0.02]] : [[0, 0.72], [0.8, 0.5], [1, 0]]
    : fine ? [[0, 1], [0.38, 0.965], [0.72, 0.86], [0.94, 0.70], [1, 0.57], [0.90, 0.43], [0.62, 0.33], [0, 0.29]]
      : size === 'round' ? [[0, 1], [0.6, 0.92], [0.98, 0.66], [0.84, 0.4], [0, 0.29]] : [[0, 1], [0.78, 0.86], [0.96, 0.5], [0, 0.29]];
}
/** Faces around it. */
export const doughSides = (shape: number, size: DoughSize): number => ({ near: 16, round: 11, middle: shape === 0 ? 6 : 8, speck: 5 })[size];
