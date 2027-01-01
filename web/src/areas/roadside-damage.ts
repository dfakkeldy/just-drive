import * as THREE from 'three';
import { contact } from '../gameplay/contact';
import { pushOut, type Solid } from '../parked';
import type { CrashDrive } from '../gameplay/crash-drive';
import type { Vehicle } from '../vehicle';
import type { Terrain } from '../terrain';
import type { Props } from '../props';
import type { PlacedRoadSign, RoadSigns } from '../road-signs';
import type { StreetLanterns } from '../street-lanterns';
import type { Trees, TreeTile } from '../trees';
import type { Tilt } from './tipping';

interface Target extends Solid {
  kind:'tree'|'pole'|'sign'|'lamp'|'cabinet';
  cabinet?:number;
  height:number;
  resistance:number;
  /** How hard a slow car has leaned on this trunk so far, in m/s of push. */
  strain?:number;
  tip:(tilt?:Tilt)=>void;
}
type Fall = Tilt & {target:Target;time:number;duration:number;rest:number};
type Trunk = {key:string; batch:number; instance:number; base:THREE.Matrix4; current:THREE.Matrix4};
const cell=(x:number,z:number)=>Math.floor(x/24)*65536+Math.floor(z/24);

/** The physics step reads a small list around the player. The render step tips the
 * actual tree, pole, sign or light once, regardless of the number of physics ticks. */
export class RoadsideDamage {
  onCabinet?: (index:number)=>void;
  /** A pole or a lamp post went down, or stands again after a reset. */
  onPost?: (x:number,z:number,down:boolean)=>void;
  private cells=new Map<number,Target[]>();
  private near: Target[]=[];
  private broken=new Set<Target>();
  private moving: Fall[]=[];
  private x=Infinity;
  private z=Infinity;
  private trunks=new Map<string,Map<number,Trunk>>();
  private readonly axis=new THREE.Vector3();
  private readonly orientation=new THREE.Matrix4();
  constructor(private terrain:Terrain,private trees:Trees|null,props:Props|null,signs:RoadSigns|null,
    lamps:StreetLanterns|StreetLanterns[]|null,private drive:CrashDrive) {
    const add=(target:Target)=>{
      const id=cell(target.x,target.z), list=this.cells.get(id);
      if(list)list.push(target);else this.cells.set(id,[target]);
    };
    const boards=new Map<number,PlacedRoadSign[]>();
    for(const sign of signs?.placed??[]){
      const post=sign.poleIndex;
      if(post===undefined)continue;
      const mates=boards.get(post)??[];
      mates.push(sign);
      boards.set(post,mates);
    }
    props?.poleSites.forEach(({x,z,height=9.5},i)=>add({kind:'pole',x,z,heading:0,half:.14,halfWidth:.14,
      height,resistance:6,tip:t=>{
        props.tip(i,false,t);
        const group=boards.get(i);
        if(group)for(const sign of group)signs!.tip(sign,t);
      }}));
    props?.sites.forEach(({x,z,heading},i)=>add({kind:'cabinet',cabinet:i,x,z,heading:heading*Math.PI/180,
      half:.42,halfWidth:.92,height:1.7,resistance:4,tip:t=>props.tip(i,true,t)}));
    signs?.placed.forEach(s=>s.poleIndex===undefined && add({kind:'sign',x:s.x,z:s.z,heading:-s.yaw,
      half:s.frame?.half??.1,halfWidth:s.frame?.halfWidth??(s.width>1.6?s.width*.32:.1),
      height:s.assembledHeight??(s.height+s.bottomY),
      resistance:2.6,tip:t=>signs.tip(s,t)}));
    for(const cluster of Array.isArray(lamps)?lamps:lamps?[lamps]:[]){
      cluster.lamps.forEach(({x,z,postHeight},i)=>add({kind:'lamp',x,z,heading:0,half:.135,halfWidth:.135,
        height:postHeight??8,resistance:5.5,tip:t=>cluster.tip(i,t)}));
    }
    if(trees)trees.onPlant=t=>{
      if(Math.abs(this.x-t.x-128)<150 && Math.abs(this.z-t.z-128)<150)this.x=Infinity;
      const dropped=this.trunks.get(t.key);
      if(dropped)for(const trunk of dropped.values())this.apply(t,trunk);
    };
  }

  private apply(tile:TreeTile,trunk:Trunk) {
    const {batch:i,instance:j,current,base}=trunk;
    const b=tile.batches[i];
    if(!b)return;
    const {far:mesh,matrices:a}=b;
    // The seed and slot are stable on a reloaded tile. Verify the root as well.
    if(a[j*16+12]!==base.elements[12] || a[j*16+14]!==base.elements[14])return;
    current.toArray(a,j*16);
    if(a===mesh.instanceMatrix.array) {
      mesh.instanceMatrix.needsUpdate=true; mesh.boundingSphere=null;
    } else {
      // Full detail compacts both LOD lists from this source in Trees.update.
      tile.splitX=Infinity;tile.detail=true;
    }
  }
  private tipTree(trunk:Trunk,tilt?:Tilt) {
    const {base,current,key,batch,instance}=trunk;
    const id=batch*1000000+instance;
    let entries=this.trunks.get(key);
    if(tilt) {
      if(!entries)this.trunks.set(key,entries=new Map());
      entries.set(id,trunk);
      this.orientation.makeRotationAxis(this.axis.set(tilt.dz,0,-tilt.dx),tilt.angle);
      current.multiplyMatrices(this.orientation,base).copyPosition(base);
    }else{
      current.copy(base);
      entries?.delete(id);
      if(!entries?.size)this.trunks.delete(key);
    }
    const t=this.trees?.contactTiles.get(key);
    if(t && t!=='loading')this.apply(t,trunk);
  }
  private collect(tile:TreeTile,batch:number,matrices:ArrayLike<number>){
    for(let j=0;j<matrices.length;j+=16){
      const x=matrices[j+12],z=matrices[j+14];
      if(Math.abs(x-this.x)>14 || Math.abs(z-this.z)>14)continue;
      const n=j/16, id=batch*1000000+n;
      if(this.trunks.get(tile.key)?.has(id))continue;
      const height=matrices[j+5];
      if(height<.8)continue;
      const radius=Math.min(.37,.06+height*.011);
      // Store only this tree's pose. A fallen trunk must never pin a streamed tile.
      const trunk={key:tile.key,batch,instance:n,base:new THREE.Matrix4().fromArray(matrices,j),current:new THREE.Matrix4()};
      this.near.push({kind:'tree',x,z,height,resistance:Math.min(8,1.9+height*.34),heading:0,half:radius,halfWidth:radius,
        tip:t=>this.tipTree(trunk,t)});
    }
  }
  private gather(x:number,z:number){
    this.x=x;this.z=z;
    this.near.length=0;
    const key=cell(x,z);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const list=this.cells.get(key+i*65536+j);
      if(list)for(const o of list)if(Math.abs(o.x-x)<15&&Math.abs(o.z-z)<15)this.near.push(o);
    }
    if(this.trees)for(const t of this.trees.contactTiles.values()) {
      if(t==='loading'||Math.abs(x-t.x-128)>142||Math.abs(z-t.z-128)>142)continue;
      for(let i=0;i<t.batches.length;i++)this.collect(t,i,t.batches[i].matrices);
    }
  }

  step(dt:number,v:Vehicle) {
    for(const f of this.moving)f.time+=dt;
    if(Math.abs(v.speed)<.02 && Math.abs(v.vx)+Math.abs(v.vz)<.05)return;
    if((this.x-v.x)**2+(this.z-v.z)**2>7**2)this.gather(v.x,v.z);
    for (const o of this.near) {
      if(this.broken.has(o))continue;
      const hit=contact(v,o);
      if(!hit)continue;
      const y=this.terrain.heightAt(o.x,o.z);
      if(y===null || v.y>y+o.height+.12 || v.y+v.spec.height<y-.5)continue;
      const speed=Math.hypot(v.vx,v.vz);
      const approach=-(v.vx*hit.nx+v.vz*hit.nz);
      if(approach<=0)continue;
      // The first contact can be at the far post of a wide board.
      // Include both dimensions in the push-out distance check.
      const tree=o.kind==='tree' && v.spec.locomotion!=='horse';
      if(tree)o.strain=(o.strain??0)+approach;
      // A trunk gives way to speed, or to an engine that keeps leaning on it. A post needs a real hit.
      const breaks=tree ? Math.max(speed,o.strain!)>=o.resistance*.5 : speed>=o.resistance*1.3;
      const explosive=this.drive.invincible && v.spec.locomotion!=='horse' && speed>=.5;
      if(!breaks && !explosive){pushOut(v,[o],true);continue;}
      let dx=v.vx/speed,dz=v.vz/speed;
      if(tree){
        // Away from the corner that struck it, so a stand opens to both sides of the car.
        dx-=hit.nx;dz-=hit.nz;
        const d=Math.hypot(dx,dz);
        dx/=d;dz/=d;
      }
      const ground=this.terrain.heightAt(o.x+dx*o.height,o.z+dz*o.height)??y;
      const rest=Math.PI/2-THREE.MathUtils.clamp((ground-y+.1)/o.height,-.4,.45);
      const f={target:o,dx,dz,time:0,duration:Math.min(.94,.27+o.height*.044),rest,angle:.04};
      this.broken.add(o);this.moving.push(f);o.tip(f);
      this.drive.destroyedAt?.(o.kind,hit,approach);
      if(o.cabinet!==undefined)this.onCabinet?.(o.cabinet);
      if(o.kind==='pole' || o.kind==='lamp')this.onPost?.(o.x,o.z,true);
      if(tree)this.drive.fell(hit,speed,Math.min(.13,.015+o.height*.0055),o.resistance);
      else this.drive.smash(hit,speed,o.kind==='tree'||o.kind==='pole',o.resistance);
    }
  }

  draw(){
    for(let i=this.moving.length-1;i>=0;i--){
      const f=this.moving[i], t=f.time/f.duration;
      f.angle=f.rest*(t<1 ? .025+.27*t+.705*t*t : 1-.09*Math.sin((t-1)*Math.PI/.28)*Math.max(0,1-(t-1)/.28));
      f.target.tip(f);
      if(t>=1.28)this.moving.splice(i,1);
    }
  }
  reset(){
    for(const o of this.broken){
      o.tip();
      if(o.kind==='pole' || o.kind==='lamp')this.onPost?.(o.x,o.z,false);
    }
    this.broken.clear();this.moving.length=this.near.length=0;this.x=Infinity;
  }
}
