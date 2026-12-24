import * as THREE from 'three';

let box: THREE.BoxGeometry | undefined;

/** The vertices stay fixed. Each instanced batch owns its transforms and colours.
 * Clone the geometry before changing its vertices or adding per-batch attributes. */
export function instanceBox(): THREE.BoxGeometry {
  if (!box) {
    box = new THREE.BoxGeometry();
    const white = new Float32Array(box.getAttribute('position').count * 3).fill(1);
    box.setAttribute('color', new THREE.Float32BufferAttribute(white, 3));
  }
  return box;
}
