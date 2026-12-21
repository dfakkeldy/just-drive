import * as THREE from 'three';
import { Mesher, type RGB } from './yard-kit';
import { colour, ink, paintedMesh } from './ferry-model';

export { colour, cream, gold, ink, mist, navy, paper, red, steel } from './ferry-model';
export type { RGB } from './yard-kit';
export const sea = colour(0x087582), mint = colour(0x74d9c6), ochre = colour(0xd77c29);
export const wine = colour(0x812c2d), orange = colour(0xf35b30), teal = colour(0x25b1ac);
export const sides = [-1, 1];

/** Batch the small blocks of a moving part. Unlike a building, even the soles can be seen. */
export class Blocks extends Mesher {
  block(x: number, y: number, z: number, w: number, h: number, d: number, colour: RGB) {
    this.box(x, y, z, w, h, d, colour, false);
  }
  part(parent: THREE.Object3D, name: string, x = 0, y = 0, z = 0) {
    const mesh = paintedMesh(this, name);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
}
export function group(parent: THREE.Object3D, name: string, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.name = name; g.position.set(x, y, z);
  parent.add(g);
  return g;
}
export function shadow(parent: THREE.Object3D, x: number, z: number, w: number, d: number) {
  const m = new Blocks();
  m.cyl(.06, .019, -.06, .5, .004, ink, 'y', 12);
  const obj = m.part(parent, 'Shadow', x, 0, z);
  obj.scale.set(w, 1, d);
  obj.material.transparent = true; obj.material.opacity = .52; obj.material.depthWrite = false;
  return obj;
}

/** A piece of printed scenery. Draw once, then let the GPU shrink it with distance. */
export function print(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const sheet = document.createElement('canvas');
  sheet.width = width; sheet.height = height;
  draw(sheet.getContext('2d')!);
  const texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function disposeArt(root: THREE.Object3D) {
  root.removeFromParent();
  const resources = new Set<{ dispose(): void }>();
  root.traverse(child => {
    if (child instanceof THREE.Mesh) {
      resources.add(child.geometry);
      resources.add(child.material);
      if (child.material.map) resources.add(child.material.map);
    }
  });
  for (const item of resources) item.dispose();
}
