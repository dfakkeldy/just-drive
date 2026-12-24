import * as THREE from 'three';
import { CrushCage } from './impact';

type Pose = {x:number; z:number; heading:number};

/** Bind the panels, glass and trim on first impact. Wheels retain their suspension. */
export class BodyPanels {
  private cage = new CrushCage();
  private patches: { update(): void; reset(): void }[] = [];
  private dirty = false;
  private readonly scale: THREE.Vector3;
  constructor(private root: THREE.Object3D, halfWidth=.96, halfLength=2.24, height=1.5) {
    this.scale=new THREE.Vector3(.96/halfWidth,1.5/height,2.24/halfLength);
  }
  get damage() { return this.cage.damage; }

  hit(pose: Pose, x: number, z: number, nx: number, nz: number, speed: number) {
    if (speed < 3) return;
    // A physics tick can be several metres ahead of the last rendered frame.
    const c=Math.cos(pose.heading), s=Math.sin(pose.heading), dx=x-pose.x, dz=z-pose.z;
    if (!this.patches.length) this.bind();
    this.cage.hit((dx*c+dz*s)*this.scale.x,(dz*c-dx*s)*this.scale.z,nx*c+nz*s,nz*c-nx*s,speed);
  }
  private bind() {
    this.root.updateWorldMatrix(true,true);
    const inverse = this.root.matrixWorld.clone().invert();
    // The player's model faces -Z. Traffic meshes face +X.
    if (this.root instanceof THREE.Mesh) inverse.premultiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
    const scale=this.scale;
    this.root.traverse(mesh => {
      if (!(mesh instanceof THREE.Mesh) || mesh instanceof THREE.SkinnedMesh || mesh instanceof THREE.InstancedMesh) return;
      const original = mesh.geometry;
      const rest = original.getAttribute('position');
      if (!rest || !rest.count) return;
      // The loaded mail car stores quantised positions and normals. Accumulating
      // small triangle normals into bytes rounds them to zero and blows out bloom.
      const copy=original.clone(), smooth=original.getAttribute('normal');
      const attr=new THREE.BufferAttribute(new Float32Array(rest.count*3),3);
      const normal=new THREE.BufferAttribute(new Float32Array(rest.count*3),3);
      copy.setAttribute('position',attr);
      copy.setAttribute('normal',normal);
      const local = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
      const back = new THREE.Matrix3().setFromMatrix4(local.clone().invert());
      const point = new THREE.Vector3();
      // Four compact weights per vertex. Large trucks and the mail car have
      // many more vertices than the GT, especially on the full detail path.
      const weights=new Float32Array(attr.count*4), indices=new Uint8Array(attr.count*4);
      for(let i=0;i<attr.count;i++){
        // A mailbox can land a hit after the last physics step of the frame.
        // Keep the car visible until the springs first advance.
        point.fromBufferAttribute(rest,i);
        attr.setXYZ(i,point.x,point.y,point.z);
        if(smooth)normal.setXYZ(i,smooth.getX(i),smooth.getY(i),smooth.getZ(i));
        point.applyMatrix4(local).multiply(scale);
        this.cage.bind(point.x,point.y,point.z,i*4,indices,weights);
      }
      const nodes=this.cage.nodes;
      mesh.geometry = copy;
      this.patches.push({
        update() {
          for (let i=0; i<attr.count; i++) {
            let dx=0,dz=0;
            for (let j=i*4;j<i*4+4;j++) {
              const p=nodes[indices[j]];
              dx+=p.dx*weights[j]; dz+=p.dz*weights[j];
            }
            const lift = Math.hypot(dx,dz)*(.23+.12*Math.cos(rest.getX(i)*17+rest.getZ(i)*8));
            point.set(dx/scale.x,lift/scale.y,dz/scale.z).applyMatrix3(back);
            attr.setXYZ(i,rest.getX(i)+point.x,rest.getY(i)+point.y,rest.getZ(i)+point.z);
          }
          attr.needsUpdate = true;
          copy.computeVertexNormals();
          if(smooth)for(let i=0;i<attr.count;i++){
            if(point.fromBufferAttribute(normal,i).lengthSq()<.01 ||
              Math.abs(attr.getX(i)-rest.getX(i))+Math.abs(attr.getZ(i)-rest.getZ(i))<.0001) {
              normal.setXYZ(i,smooth.getX(i),smooth.getY(i),smooth.getZ(i));
            }
          }
          copy.boundingSphere=null;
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
    if (!this.patches.length && !this.damage) return;
    for (const patch of this.patches) patch.reset();
    this.patches.length = 0; this.dirty = false;
    this.cage = new CrushCage();
  }
}
