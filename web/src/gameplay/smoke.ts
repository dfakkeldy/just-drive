import * as THREE from 'three';
import type { Vehicle } from '../vehicle';

// A small trail of steam from a battered engine. Puffs stay in world space as the car moves.
export class Steam {
  readonly mesh: THREE.InstancedMesh;
  private puffs: {x:number; y:number; z:number; age:number; drift:number}[]=[];
  private wait=0;
  private index=0;
  private transform=new THREE.Object3D();
  constructor(low:boolean) {
    const count=low?9:18;
    this.mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
      new THREE.MeshBasicMaterial({color:0xc0c3be,opacity:.21,transparent:true,depthWrite:false}),count);
    this.mesh.frustumCulled=false; this.mesh.count=0; this.mesh.visible=false; this.mesh.name='Engine steam';
    for(let i=0;i<count;i++)this.puffs.push({x:0,y:0,z:0,age:10,drift:i*2.4});
  }
  step(v:Vehicle,dt:number,damage:number) {
    for(const p of this.puffs) p.age+=dt;
    if (damage<.67 || v.reducedMotion || (this.wait-=dt)>0) return;
    const p=this.puffs[this.index++%this.puffs.length];
    const lead=v.spec.halfLength*.6;
    p.x=v.x+Math.sin(v.heading)*lead; p.z=v.z-Math.cos(v.heading)*lead;
    p.y=v.y+v.spec.height*.53; p.age=0;
    this.wait=(1.6+(1-damage)*4)/this.puffs.length;
  }
  draw() {
    let count=0;
    for(const p of this.puffs){
      const t=p.age;
      if (t>=1.6)continue;
      const o=this.transform;
      o.position.set(p.x+t*(.3+.28*Math.sin(p.drift)),p.y+t*.9,p.z+t*.26*Math.cos(p.drift));
      const size=(.13+t*.24)*Math.min(1,(1.6-t)*2);
      o.scale.set(size,size*.85,size);o.rotation.y=t+p.drift;o.updateMatrix();
      this.mesh.setMatrixAt(count++,o.matrix);
    }
    this.mesh.count=count;
    this.mesh.visible=count>0;
    if(count)this.mesh.instanceMatrix.needsUpdate=true;
  }
  reset(){for(const p of this.puffs)p.age=10;this.mesh.count=this.wait=0;this.mesh.visible=false;}
}
