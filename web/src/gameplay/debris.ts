import * as THREE from 'three';
import type { Hit } from './contact';

/** Reuse one instanced draw for splintered boards and metal fragments. */
export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private dummy=new THREE.Object3D();
  private colours=[0x7c858a,0x301b18,0xe5be8c,0x6f4328].map(c=>new THREE.Color(c));
  private bits: {p:THREE.Vector3; v:THREE.Vector3; size:THREE.Vector3; spin:number; y:number; life:number; colour:number}[]=[];
  constructor(private limit: number) {
    this.mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial(),limit);
    this.mesh.frustumCulled=false; this.mesh.count=0; this.mesh.visible=false; this.mesh.name='Crash debris';
  }
  burst(point: Hit, y: number, speed: number, wood: boolean) {
    const count=Math.min(this.limit,wood?21:9);
    for (let i=0; i<count; i++) {
      if(this.bits.length>=this.limit)this.bits.shift();
      const t=i*2.4, power=Math.min(10,speed*.27);
      const p=new THREE.Vector3(point.x+Math.cos(t)*.72,y+.45+(i%6)*.21,point.z+Math.sin(t)*.72);
      const v=new THREE.Vector3(Math.sin(t)*3-point.nx*power,1+i%5,Math.cos(t)*3-point.nz*power);
      const size=wood ? new THREE.Vector3(.23+(i%5)*.13,.055,.145) : new THREE.Vector3(.07+i%4*.05,.048,.081);
      this.bits.push({p,v,size,spin:t+1,y,life:3.5+i%3,colour:(wood?2:0)+i%2});
    }
    this.mesh.count=this.bits.length;

  }
  step(dt: number) {
    if(!this.bits.length)return;
    for(let i=this.bits.length-1;i>=0;i--){
      const b=this.bits[i];
      b.life-=dt;
      if(b.life<=0){this.bits.splice(i,1);continue;}
      b.v.y-=9.81*dt; b.p.addScaledVector(b.v,dt);
      if(b.p.y<b.y+.08) {b.p.y=b.y+.08;b.v.y*=-.28;b.v.x*=.78;b.v.z*=.78;}
      b.spin+=dt*(b.v.y+Math.hypot(b.v.x,b.v.z));
    }
  }
  draw() {
    this.mesh.visible=this.bits.length>0;
    this.mesh.count=this.bits.length;
    for(let i=0;i<this.bits.length;i++) {
      const b=this.bits[i],d=this.dummy;
      this.mesh.setColorAt(i,this.colours[b.colour]);
      d.position.copy(b.p); d.scale.copy(b.size).multiplyScalar(Math.min(1,b.life*3));
      d.rotation.set(b.spin*.4,b.spin,b.spin*.7);
      d.updateMatrix();this.mesh.setMatrixAt(i,d.matrix);
    }
    if(this.bits.length) {
      this.mesh.instanceMatrix.needsUpdate=true;
      this.mesh.instanceColor!.needsUpdate=true;
    }
  }
  reset(){this.bits.length=this.mesh.count=0;this.mesh.visible=false;}
}
