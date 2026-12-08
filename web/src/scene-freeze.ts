import type { Object3D } from 'three';

/** Commits a fixed local transform and marks its world matrix dirty. */
export function freezeLocalTransform(object: Object3D): void {
  object.updateMatrix();
  object.matrixAutoUpdate = false;
}
