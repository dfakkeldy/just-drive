import type { Object3D } from 'three';

/** For an object that never moves inside its parent: keep the present position, rotation and scale, and stop three.js
 * from working them out again in every frame. A later write to any of the three shows only after updateMatrix(). */
export function freezeLocalTransform(object: Object3D): void {
  object.updateMatrix();
  object.matrixAutoUpdate = false;
}
