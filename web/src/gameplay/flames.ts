import * as THREE from 'three';
import type { Vehicle } from '../vehicle';

type Source = { x:number; y:number; z:number; ox:number; oz:number; size:number; seat?:boolean };
type Shape = { halfWidth:number; front:number; back:number; floor:number; top:(z:number)=>number };

const UP=new THREE.Vector3(0,1,0);
const BINS=12;
// The colours of the explosions in impact-effects.ts. A puff cools as it climbs.
const fire=[0xfff6b3,0xffd84a,0xffbb35,0xff8f26,0xff681e,0xe04f1a,0xc63e18,0x8a3a22].map(c=>new THREE.Color(c));
const glow=(t:number,out:THREE.Color)=>{
  const k=THREE.MathUtils.clamp(t,0,.999)*(fire.length-1), i=Math.floor(k);
  return out.copy(fire[i]).lerp(fire[i+1],k-i);
};

/** The faceted ball of the explosions, drawn out to a point on top. */
function puff() {
  const g=new THREE.IcosahedronGeometry(1,0), at=g.getAttribute('position');
  for(let i=0;i<at.count;i++){
    const y=at.getY(i);
    if(y>0)at.setXYZ(i,at.getX(i)*(1-.45*y),y*1.7,at.getZ(i)*(1-.45*y));
  }
  return g;
}

/** Measure the drawn body, so the fire sits on the bonnet and the roof of any ride. */
function measure(v:Vehicle):Shape {
  const {halfWidth,halfLength,height}=v.spec, root=v.car.root;
  // A dirt bike's root sits at axle height. Its fire stays below the rider.
  if(!v.spec.track)return {halfWidth:.24,front:-halfLength*.75,back:halfLength*.75,floor:-v.spec.wheelRadius,top:()=>.4};
  const roof=Math.min(height,2.1)*.85;
  const plain:Shape={halfWidth,front:-halfLength,back:halfLength,floor:0,
    top:z=>roof*(Math.abs(z)>halfLength*.45 ? .62 : 1)};
  if(!root)return plain;
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert(), local=new THREE.Matrix4(), p=new THREE.Vector3();
  const tops=new Float32Array(BINS).fill(-Infinity);
  let wide=0, front=Infinity, back=-Infinity;
  const bin=(z:number)=>THREE.MathUtils.clamp(Math.floor((z+halfLength)/(2*halfLength)*BINS),0,BINS-1);
  v.car.body.traverseVisible(o=>{
    const mesh=o as THREE.Mesh;
    if(!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh)return;
    const at=mesh.geometry?.getAttribute('position');
    if(!at)return;
    local.multiplyMatrices(inverse,mesh.matrixWorld);
    const stride=Math.max(1,Math.floor(at.count/6000));
    for(let i=0;i<at.count;i+=stride){
      p.fromBufferAttribute(at,i).applyMatrix4(local);
      const x=Math.abs(p.x);
      if(x>halfWidth*1.05 || Math.abs(p.z)>halfLength*1.1 || p.y>height*1.05)continue;
      wide=Math.max(wide,x); front=Math.min(front,p.z); back=Math.max(back,p.z);
      // Sample over the shoulders. An aerial, a beacon or a roof sign stands nearer the middle.
      if(x>halfWidth*.5 && x<halfWidth*.85){const b=bin(p.z);tops[b]=Math.max(tops[b],p.y);}
    }
  });
  if(wide<halfWidth*.4 || back-front<halfLength)return plain;
  // A long flat panel has corners only at its ends. Fill the gaps from the neighbours.
  const known=[...tops.keys()].filter(i=>tops[i]>-Infinity);
  if(!known.length)return plain;
  for(let i=0;i<BINS;i++){
    if(tops[i]>-Infinity)continue;
    const a=known.filter(k=>k<i).pop(), b=known.find(k=>k>i);
    tops[i]=a===undefined ? tops[b!] : b===undefined ? tops[a] : THREE.MathUtils.lerp(tops[a],tops[b],(i-a)/(b-a));
  }
  // Bridge the open bays between the bars of a roll cage.
  const even=tops.map((t,i)=>i && i<BINS-1 ? Math.max(t,Math.min(tops[i-1],tops[i+1])) : t);
  return {halfWidth:wide,front,back,floor:0,top:z=>even[bin(z)]};
}

/** Fire around the player's ride while Invincible is on. One unlit draw, no scene lights. */
export class Flames {
  readonly mesh:THREE.InstancedMesh;
  private sources:Source[]=[];
  private fitted?:Vehicle;
  private shape?:Shape;
  private scale=1;
  private time=0;
  private heat=0;
  private flare=0;
  private lean=0;
  private inside=false;
  private readonly pose=new THREE.Object3D();
  private readonly aim=new THREE.Vector3();
  private readonly eye=new THREE.Vector3();
  private readonly up=new THREE.Vector3(0,1,0);
  private readonly inverse=new THREE.Matrix4();
  private readonly tint=new THREE.Color();
  private readonly puffs:number;
  private readonly embers:number;
  constructor(private low:boolean) {
    this.puffs=4; this.embers=low?5:14;
    this.mesh=new THREE.InstancedMesh(puff(),new THREE.MeshBasicMaterial({toneMapped:false}),(low?16:26)*this.puffs+this.embers);
    this.mesh.name='Invincible flames';
    this.mesh.frustumCulled=false;
    this.mesh.matrixAutoUpdate=false;
    this.mesh.setColorAt(0,fire[0]);
    this.reset();
  }
  /** A hit feeds the fire for a moment. */
  feed() { this.flare=1; }
  step(dt:number,on:boolean,speed:number) {
    this.heat=on ? Math.min(1,this.heat+dt*2.5) : 0;
    if(!on)return;
    this.time=(this.time+dt)%3600;
    this.flare=Math.max(0,this.flare-dt*1.8);
    const want=THREE.MathUtils.clamp(speed/28,-.5,1.3);
    this.lean+=(want-this.lean)*Math.min(1,dt*5);
  }
  private fit(v:Vehicle) {
    this.fitted=v;
    const s=this.shape=measure(v), list:Source[]=this.sources=[];
    const length=s.back-s.front, w=s.halfWidth;
    const bike=!v.spec.track;
    this.scale=bike ? .5 : THREE.MathUtils.clamp(length/4.4,.8,1.25);
    const along=(t:number)=>s.front+length*t;
    const up=(z:number,k:number)=>s.floor+(s.top(z)-s.floor)*k;
    const both=(make:(side:number)=>void)=>{make(-1);make(1);};
    // Along each flank, in turn low by the sills and high on the shoulders.
    const flank=this.low||bike?4:6;
    for(let i=0;i<flank;i++)both(side=>{
      const z=along(.1+.8*(i+(side>0?.65:.35))/flank);
      list.push({x:side*w*.96,y:up(z,i%2?.6:.28),z,ox:side,oz:0,size:1});
    });
    // The corners of the nose and the tail. The middle of the tail stays clear.
    for(const end of [-1,1])both(side=>{
      const z=end>0?s.back-.06:s.front+.06;
      list.push({x:side*w*.78,y:up(z,.4),z,ox:side*.6,oz:end*.8,size:1.05});
      if(!this.low && !bike)list.push({x:side*w*.42,y:up(z,.78),z,ox:side*.3,oz:end,size:.8});
    });
    // On the bonnet, the boot and the edges of the roof.
    const tops=bike?0:this.low?2:3;
    for(let i=0;i<tops;i++)both(side=>{
      const t=[.16,.8,.5][i]+(side>0?.05:-.03), z=along(t), roof=i===2;
      list.push({x:side*w*(roof?.6:.45),y:s.top(z)-.05,z,ox:side*.35,oz:0,size:roof?.7:.9});
    });
    // From the seat, only low flames show at the front corners.
    for(let i=0;i<2;i++)both(side=>{
      const z=along(.02+.06*i);
      list.push({x:side*w*(1-.12*i),y:s.top(z)-.16,z,ox:side*.6,oz:-.3,size:.34,seat:true});
    });
  }
  draw(v:Vehicle,on:boolean,eye?:THREE.Vector3,held=false) {
    if(!on || v.spec.locomotion==='horse' || v.car.root?.visible===false){this.hide();return;}
    // Switched on in Settings while the game holds still: show the fire at once.
    if(held)this.heat=1;
    if(!this.heat){this.hide();return;}
    if(this.fitted!==v)this.fit(v);
    const s=this.shape!;
    const root=v.car.root, m=this.mesh.matrix;
    if(root){root.updateWorldMatrix(true,false);m.copy(root.matrixWorld);}
    else m.makeRotationY(-v.heading).setPosition(v.x,v.y,v.z);
    this.inverse.copy(m).invert();
    this.mesh.matrixWorld.copy(m);
    // Fire climbs to the sky, also from a car on its roof.
    this.up.copy(UP).transformDirection(this.inverse);
    // From the seat, keep the road clear.
    const e=eye && this.eye.copy(eye).applyMatrix4(this.inverse);
    this.inside=!!e && Math.abs(e.x)<s.halfWidth+.3 && e.z>s.front && e.z<s.back && e.y<s.floor+2.6;
    this.fill();
  }
  private bit(r:number,stretch:number,turn:number,t:number) {
    const p=this.pose, i=this.mesh.count++;
    p.scale.set(r,r*stretch,r);
    p.quaternion.setFromUnitVectors(UP,this.aim);
    p.rotateY(turn);
    p.updateMatrix();
    this.mesh.setMatrixAt(i,p.matrix);
    this.mesh.setColorAt(i,glow(t,this.tint));
  }
  private fill() {
    const calm=!!this.fitted?.reducedMotion, p=this.pose.position, mesh=this.mesh;
    const clock=this.time*(calm?.25:1), flare=calm?0:this.flare, lean=this.lean;
    const grow=this.heat*this.scale*(calm?.8:1)*(1+.3*flare);
    const puffs=calm?2:this.puffs;
    mesh.count=0;
    for(let i=0;i<this.sources.length;i++){
      const f=this.sources[i];
      if(!!f.seat!==this.inside)continue;
      const k=f.size*grow, rate=1.5+(i*.377%1)*.7;
      for(let j=0;j<puffs;j++){
        const age=clock*rate+i*.618+j/puffs, t=age%1, turn=Math.floor(age)*2.4+i+j;
        // Each puff swells, climbs, drifts with the wind and burns out.
        const r=(this.low?.23:.24)*k*Math.min(1,.45+t*5)*(1-t*t*.92);
        const rise=(.15+t*1.05)*k*(1-.35*Math.min(1,Math.abs(lean)));
        const out=(.16-.12*t)*k, sway=.07*k*t;
        this.aim.set(f.ox*.35,0,f.oz*.3+lean*1.8).add(this.up).normalize();
        p.set(f.x+f.ox*out+Math.cos(turn)*sway,f.y,f.z+f.oz*out+Math.sin(turn)*sway+t*lean*1.5*k).addScaledVector(this.up,rise);
        this.bit(r,1.05+.5*t+.5*Math.abs(lean),turn+t*2,.08+t*.95);
      }
    }
    if(!calm && !this.inside)for(let i=0;i<this.embers;i++){
      const f=this.sources[(i*7)%(this.sources.length-4)];
      const t=(clock*.9+i*.618)%1;
      this.aim.set(f.ox*.3,0,.2+lean*2.5).add(this.up).normalize();
      p.set(f.x+f.ox*t*.6,f.y,f.z+t*(.2+lean*3.4)).addScaledVector(this.up,(.5+t*1.3)*grow);
      this.bit(.055*grow*(1-t*.7),1.6+Math.abs(lean)*1.5,i,.2+t*.5);
    }
    mesh.visible=mesh.count>0;
    mesh.instanceMatrix.needsUpdate=true;
    mesh.instanceColor!.needsUpdate=true;
  }
  hide() { this.mesh.count=0; this.mesh.visible=false; }
  reset() { this.heat=this.flare=this.lean=0; this.hide(); }
}
