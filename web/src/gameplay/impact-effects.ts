import * as THREE from 'three';

export type Destruction = { type:string; impact:number; x:number; y:number; z:number };
export type Runoff = {
  node: THREE.Object3D;
  x:number; y:number; z:number; heading:number;
  vx:number; vz:number;
  rig?:boolean;
  release():void;
};
type Spin = { car:Runoff; hit:Destruction; time:number; dx:number; dz:number; turn:number; yaw:number; floor:number; lift:number };
type Burst = Destruction & { age:number; scale:number };

const fire = [0xfff6b3,0xffbb35,0xff681e,0xc63e18,0x593f39,0x413d3c].map(c=>new THREE.Color(c));
const spray = [0x42bdf6,0xa8eaff,0xf4ffff].map(c=>new THREE.Color(c));
const duration = .58;

/** Only player contact starts a sequence. A spinning vehicle is a drawing,
 * independent of its former traffic slot, with no contacts of its own. */
export class ImpactEffects {
  readonly mesh: THREE.InstancedMesh;
  private readonly pose=new THREE.Object3D();
  private readonly bursts:Burst[]=[];
  private readonly spins:Spin[]=[];
  private readonly limit:number;
  sound?: (power:number)=>void;
  constructor(private low:boolean,private ground:(x:number,z:number,y:number)=>number|null) {
    this.limit=low?6:14;
    // One unlit draw for the hot core, embers, smoke and water. No scene lights.
    this.mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
      new THREE.MeshBasicMaterial({toneMapped:false}),this.limit*(low?20:40));
    this.mesh.name='Impact bursts';
    this.mesh.frustumCulled=false;
    this.reset();
  }
  start(hit:Destruction, reduced:boolean, car?:Runoff) {
    if(!car){this.burst(hit);return;}
    if(this.spins.length>=this.limit)this.finish(0);
    const c=Math.cos(car.heading), s=Math.sin(car.heading);
    // Strike the nearer shoulder even on a square hit with no angular impulse.
    // Carry the player's forward momentum so a fast cab can see the spin.
    const across=car.vx*c+car.vz*s;
    const sign=Math.abs(across)>2 ? Math.sign(across) : 1;
    const side=sign*(11+Math.min(5,Math.abs(across)*.16));
    const along=THREE.MathUtils.clamp(car.vx*s-car.vz*c,-58,58)*duration;
    const spin={car,hit,time:0,dx:c*side+s*along,dz:s*side-c*along,
      turn:sign*(reduced?1.1:4.8),yaw:car.node.rotation.y,
      floor:car.y,lift:car.rig ? car.node.position.y-car.y : .03};
    this.spins.push(spin);
    this.place(spin);
  }
  private place(f:Spin) {
    const {car}=f, t=Math.min(1,f.time/duration), travel=t*(1.28-.28*t);
    const x=car.x+travel*f.dx,z=car.z+travel*f.dz;
    // A bike's root sits at axle height. Sample the road at the wheels.
    // Follow a rising bank but limit the drop off a deck or missing tile.
    const land=this.ground(x,z,f.floor);
    if(t && land!==null)f.floor=Math.max(land,f.floor-.18);
    car.node.position.set(x,f.floor+f.lift,z);
    car.node.rotation.y=f.yaw-travel*f.turn;
  }
  private finish(i:number) {
    const {hit,car}=this.spins.splice(i,1)[0];
    const {x,y,z}=car.node.position;
    this.burst({...hit,x,y,z});
    car.release();
  }
  private burst(hit:Destruction) {
    const big=hit.type==='building'?2.6:hit.type==='traffic'||hit.type==='parked'?1.8:1;
    const scale=big*(.85+Math.min(.45,hit.impact*.012));
    if(this.bursts.length>=this.limit)this.bursts.shift();
    this.bursts.push({...hit,age:0,scale});
    this.sound?.(Math.min(1,scale*.52));
  }
  step(dt:number) {
    for(let i=this.bursts.length-1;i>=0;i--){
      const b=this.bursts[i];
      b.age+=dt;
      if(b.age>=(b.type==='hydrant'?1.5:.84))this.bursts.splice(i,1);
    }
    for(let i=this.spins.length-1;i>=0;i--){
      const f=this.spins[i];
      f.time+=dt;
      this.place(f);
      if(f.time>=duration)this.finish(i);
    }
  }
  private bit(x:number,y:number,z:number,r:number,h:number,colour:THREE.Color) {
    const p=this.pose,i=this.mesh.count++;
    p.position.set(x,y,z);
    p.scale.set(r,h,r);
    p.updateMatrix();
    this.mesh.setMatrixAt(i,p.matrix);
    this.mesh.setColorAt(i,colour);
  }
  draw(reduced:boolean) {
    // The traffic and lot meshes face +X. Driver rigs face -Z.
    for(const {car,floor} of this.spins){
      const {position:{x,z},rotation}=car.node;
      const h=(car.rig?0:Math.PI/2)-rotation.y;
      const dx=1.4*Math.sin(h),dz=-1.4*Math.cos(h);
      const front=this.ground(x+dx,z+dz,floor),rear=this.ground(x-dx,z-dz,floor);
      if(front!==null && rear!==null){
        const pitch=THREE.MathUtils.clamp(Math.atan2(front-rear,2.8),-.4,.4);
        if(car.rig)rotation.x=pitch;
        else rotation.z=pitch;
      }
    }
    this.mesh.count=0;
    for(const {x,y,z,type,age,scale} of this.bursts){
      const size=scale*(reduced ? .62 : 1);
      const t=age/.84;
      if(t<1){
        const n=reduced?5:this.low?10:20;
        for(let j=0;j<n;j++){
          const a=j*2.4, ember=j>=6 && j%2===0;
          const d=j===0?0:size*(.18+t*(ember?3.8:1.15));
          const r=size*(ember ? .13 : j===0 ? 1.1 : .74)*(1-t)*Math.min(1,.55+t*4);
          const rise=ember?t*(4+j%4-6*t):(.2+t*(1+j%4));
          const tint=Math.min(5,Math.floor(t*6)+j%3);
          this.bit(x+Math.sin(a)*d,y+.5+size*Math.max(0,rise),z+Math.cos(a)*d,r,r*1.14,
            fire[reduced?Math.max(1,tint):tint]);
        }
      }
      if(type==='hydrant'){
        // Stagger the droplets so a blue jet remains after the fire dies.
        for(let j=0;j<(reduced?5:this.low?10:20);j++){
          const u=(age+j*.073)%.78, a=j*2.4, d=u*(.25+j%4*.42);
          const r=(.08+.035*(j%3))*Math.min(1,(1.5-age)*3);
          this.bit(x+d*Math.sin(a),y+.22+u*(.8-u)*(reduced?11:27),z+d*Math.cos(a),r,r*2.65,spray[j%3]);
        }
      }
    }
    this.mesh.visible=this.mesh.count>0;
    if(this.mesh.visible){
      this.mesh.instanceMatrix.needsUpdate=true;
      this.mesh.instanceColor!.needsUpdate=true;
    }
  }
  reset(){
    for(const f of this.spins)f.car.release();
    this.spins.length=this.bursts.length=this.mesh.count=0;
    this.mesh.visible=false;
  }
}
