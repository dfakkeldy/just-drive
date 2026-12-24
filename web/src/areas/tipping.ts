import * as THREE from 'three';

export interface Tilt { dx:number; dz:number; angle:number }

/** Tilt a batch range about its actual foot. Keep a copy only for objects hit. */
export class Tipping {
  private readonly original:Float32Array;
  private readonly normals?: Float32Array;
  private readonly foot=new THREE.Vector3();
  private readonly v=new THREE.Vector3();
  private readonly rotation=new THREE.Quaternion();
  constructor(private geometry: THREE.BufferGeometry,private first:number,private end:number, x:number,y:number,z:number) {
    this.foot.set(x,y,z);
    this.original=(geometry.attributes.position.array as Float32Array).slice(first*3,end*3);
    this.normals=(geometry.attributes.normal?.array as Float32Array|undefined)?.slice(first*3,end*3);
  }
  apply(y:number, tilt?:Tilt) {
    const {position:p,normal:n}=this.geometry.attributes;
    const {v,rotation,foot}=this;
    if(tilt)rotation.setFromAxisAngle(v.set(tilt.dz,0,-tilt.dx),tilt.angle);
    else rotation.identity();
    for(let i=this.first;i<this.end;i++){
      const o=(i-this.first)*3;
      v.fromArray(this.original,o).sub(foot).applyQuaternion(rotation);
      p.setXYZ(i,foot.x+v.x,y+v.y,foot.z+v.z);
      if(this.normals&&n) {
        v.fromArray(this.normals,o).applyQuaternion(rotation);
        n.setXYZ(i,v.x,v.y,v.z);
      }
    }
    p.needsUpdate=true;
    if(n)n.needsUpdate=true;
    this.geometry.boundingSphere=null;
  }
}
