import * as THREE from 'three';
import { Mesher } from '../yard-kit';
import type { Runoff } from './impact-effects';
import { parkedMatrix, parkedModels, parkedShape, parkedSlots, type ParkedSlot, type Solid } from '../parked';
import type { Vehicle } from '../vehicle';
import { BodyPanels } from './body-panels';
import { contact, syncSpeed, type Hit } from './contact';
import { collide } from './impact';

interface Loose {
  slot:ParkedSlot; pose:Solid; mesh:THREE.Mesh<THREE.BufferGeometry,THREE.MeshLambertMaterial>;
  panels:BodyPanels; vx:number; vz:number; spin:number; mass:number;
}

/** Keep undisturbed parking in its single instanced draw. Only an actual hit
 * takes a model out of the batch and gives it a body of its own. */
export class ParkedImpact {
  private cleared=new Map<Solid,ParkedSlot>();
  private moved=new Map<Solid,Loose>();
  constructor(private scene:THREE.Scene,private ground:(x:number,z:number)=>number|null,
    private hit:(p:Hit,speed:number,wood:boolean)=>void,private onMove?:(p:Hit,speed:number)=>void,private trial=false){}
  get count(){return this.moved.size;}

  // A streamed car may be part of a vertex batch. Rebuild that model alone
  // from its paint and type. Never retain a cluster's disposable geometry.
  private shapes=new Map<number,THREE.BufferGeometry>();
  launch(s:Solid,v:Vehicle,y:number):Runoff|undefined {
    const slot=parkedSlots.get(s);
    const model=slot??parkedModels.get(s);
    if(!model || slot?.hidden)return;
    if(slot){
      slot.hidden=true;
      slot.hide(true);
      this.cleared.set(s,slot);
    }
    let geometry=this.shapes.get(model.type);
    if(!geometry){
      const m=new Mesher();
      parkedShape(m,model.type);
      this.shapes.set(model.type,geometry=m.geometry());
    }
    const node=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({vertexColors:true,color:model.colour}));
    node.rotation.set(0,Math.PI/2-s.heading,0,'YXZ');
    parkedMatrix(s,this.ground,node);
    this.scene.add(node);
    return {...s,y,node,vx:v.vx,vz:v.vz,release:()=>{this.scene.remove(node);node.material.dispose();}};
  }
  displace(v:Vehicle,s:Solid) {
    const slot=parkedSlots.get(s);
    if (!slot)return false;
    if (this.cleared.has(s) || this.moved.has(s))return true;
    const p=contact(v,s);
    if(!p || v.vx*p.nx+v.vz*p.nz> -4)return false;
    const y=this.ground(s.x,s.z);
    if(y===null || v.y>y+2 || v.y<y-v.spec.height)return false;
    const mesh=new THREE.Mesh(slot.geometry,new THREE.MeshLambertMaterial({vertexColors:true,color:slot.colour}));
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.name='Struck parked vehicle';
    mesh.position.set(s.x,y,s.z);mesh.rotation.y=Math.PI/2-s.heading;
    const loose:Loose={slot,mesh,panels:new BodyPanels(mesh,s.halfWidth,s.half,1.6),pose:{...s},
      vx:0,vz:0,spin:0,mass:[1,1.12,1.38,.48,2.2,.18][slot.type]};
    this.moved.set(s,loose);
    slot.hidden=true;slot.hide(true);this.scene.add(mesh);
    this.onMove?.(p,-v.vx*p.nx-v.vz*p.nz);
    this.bump(v,loose,p);
    return true;
  }
  private bump(v:Vehicle,o:Loose,p:Hit) {
    const speed=collide(v,o,p.nx,p.nz,o.mass);
    v.x+=p.nx*p.depth;v.z+=p.nz*p.depth;
    syncSpeed(v);
    if (speed<=0)return;
    const load=speed*Math.min(.85,o.mass*.57);
    v.onSolidImpact(load);
    if (speed<3)return;
    this.hit(p,load,false);
    o.panels.hit(o.pose,p.x,p.z,-p.nx,-p.nz,speed*.67);
    o.spin=THREE.MathUtils.clamp(((p.z-o.pose.z)*p.nx-(p.x-o.pose.x)*p.nz)*speed*.09,-4,4);
  }
  step(dt:number,v:Vehicle,launch?:(p:Hit,speed:number,car:Runoff)=>void) {
    for(const [original,o] of this.moved) {
      const s=o.pose;
      if(Math.abs(v.x-s.x)>260 || Math.abs(v.z-s.z)>260){
        this.release(o);
        if(this.trial)this.restore(o.slot);
        else this.cleared.set(original,o.slot);
        this.moved.delete(original);continue;
      }
      const p=contact(v,s);
      if(p && Math.abs(v.y-o.mesh.position.y)<2){
        const speed=(o.vx-v.vx)*p.nx+(o.vz-v.vz)*p.nz;
        if(launch && speed>.5){
          this.moved.delete(original);
          this.cleared.set(original,o.slot);
          launch(p,speed,{...s,node:o.mesh,y:o.mesh.position.y,vx:v.vx,vz:v.vz,release:()=>this.release(o)});
          continue;
        }
        this.bump(v,o,p);
      }
      s.x+=o.vx*dt;s.z+=o.vz*dt;s.heading+=o.spin*dt;
      const drag=Math.exp(-3.6*dt);
      o.vx*=drag;o.vz*=drag;o.spin*=drag;
      o.panels.step(dt);
    }
  }
  draw() {
    for(const o of this.moved.values()){
      parkedMatrix(o.pose,this.ground,o.mesh);
      o.panels.draw();
    }
  }
  private release(o:Loose){o.panels.reset();this.scene.remove(o.mesh);o.mesh.material.dispose();}
  private restore(slot:ParkedSlot){slot.hidden=false;slot.hide(false);}
  reset(){
    for(const o of this.moved.values()){this.release(o);this.restore(o.slot);}
    for(const slot of this.cleared.values())this.restore(slot);
    this.moved.clear();this.cleared.clear();
  }
}
