import * as THREE from 'three';
import { CrushCage } from './impact';

/** Bind the actual panels, glass and trim on first impact. Wheels retain their suspension. */
export class BodyPanels {
  private cage = new CrushCage();
  private patches: { update(): void; reset(): void }[] = [];
  private dirty = false;
  constructor(private root: THREE.Object3D) {}
  get damage() { return this.cage.damage; }

  hit(pose: {x:number; z:number; heading:number}, x: number, z: number, nx: number, nz: number, speed: number) {
    if (speed < 3) return;
    // A physics tick can be several metres ahead of the last rendered frame.
    // Project the hit with the current pose. Only the mesh binding needs matrices.
    const c=Math.cos(pose.heading), s=Math.sin(pose.heading), dx=x-pose.x, dz=z-pose.z;
    if (!this.patches.length) this.bind();
    this.cage.hit(dx*c+dz*s,dz*c-dx*s,nx*c+nz*s,nz*c-nx*s,speed);
  }
  private bind() {
    this.root.updateWorldMatrix(true,true);
    const inverse = this.root.matrixWorld.clone().invert();
    // The player's model faces -Z. Traffic meshes face +X.
    if (this.root instanceof THREE.Mesh) inverse.premultiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
    this.root.traverse(mesh => {
      if (!(mesh instanceof THREE.Mesh)) return;
      const original = mesh.geometry, copy = original.clone();
      const attr = copy.getAttribute('position') as THREE.BufferAttribute;
      const rest = original.getAttribute('position');
      const local = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
      const back = new THREE.Matrix3().setFromMatrix4(local.clone().invert());
      const point = new THREE.Vector3();
      const weights = Array.from({length:attr.count}, (_,i)=>{
        point.fromBufferAttribute(rest,i).applyMatrix4(local);
        return this.cage.bind(point.x,point.y,point.z);
      });
      mesh.geometry = copy;
      this.patches.push({
        update() {
          for (let i=0; i<attr.count; i++) {
            let dx=0,dz=0;
            for (const {node,weight} of weights[i]) { dx+=node.dx*weight; dz+=node.dz*weight; }
            const lift = Math.hypot(dx,dz)*(.23+.12*Math.cos(rest.getX(i)*17+rest.getZ(i)*8));
            point.set(dx,lift,dz).applyMatrix3(back);
            attr.setXYZ(i,rest.getX(i)+point.x,rest.getY(i)+point.y,rest.getZ(i)+point.z);
          }
          attr.needsUpdate = true;
          copy.computeVertexNormals();
        },
        reset() { mesh.geometry = original; copy.dispose(); },
      });
    });
  }

  step(dt: number) { if (this.cage.step(dt)) this.dirty = true; }
  draw() {
    if (!this.dirty) return;
    for (const patch of this.patches) patch.update();
    this.dirty = false;
  }
  reset() {
    for (const patch of this.patches) patch.reset();
    this.patches.length = 0; this.dirty = false;
    this.cage = new CrushCage();
  }
}
