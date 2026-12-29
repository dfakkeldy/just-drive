import type { Road } from './roads';
import { openSite } from './hawkesbury-court-roads';
import type { Building } from './buildings';
import type { LotPaint } from './paved';
import type { Parked } from './parked';
import * as THREE from 'three';
import type { Point } from './hawkesbury-survey';
import { Kit, mergeKit, v, frameToMap } from './site-kit';
import { lettering } from './hawkesbury-letters';

type Ground = { heightAt(x:number,z:number): number|null };
type Position = { x:number; z:number };
type Passing = { active:boolean; solid:Position; speed:number };
const steel=0x79736a, pale=0xded8ca, rusty=0x774f39, bright=0xdab151;
const angle=Math.PI/2;

/** The last view on Unity is a pair of swing gates at the training yard.
 * Keep the route through the yard driveable. The leaves open away from
 * the town, with more lead for a faster approach on either side. */
export class UnityGate {
  readonly group=new THREE.Group();
  private left:THREE.Group|undefined;
  private right:THREE.Group|undefined;
  private moving=0;
  private until=0;
  private last=0;
  private readonly half:number;
  private readonly yaw:number;
  readonly centre:Position;
  traffic:readonly Passing[]=[];
  others?: (approach:(p:Position,speed:number)=>void)=>void;
  trailer?:()=>(Position & {vehicle:Position & {speed:number}})|null;
  constructor(private a:Position,private b:Position,private low:boolean) {
    this.half=Math.hypot(b.x-a.x,b.z-a.z)/2;
    this.yaw=-Math.atan2(b.z-a.z,b.x-a.x);
    this.centre={x:(a.x+b.x)/2,z:(a.z+b.z)/2};
    this.group.name='Unity Drive';
    this.group.position.set(this.centre.x,0,this.centre.z);
    this.group.rotation.y=this.yaw;
    this.group.visible=false;
  }
  private build() {
    const material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    const section=(name:string,draw:(kit:Kit)=>void)=>{
      const k=new Kit(this.low,[0,0],()=>0);
      draw(k);
      const g=mergeKit(k,name,()=>material,!this.low);
      this.group.add(g);
      return g;
    };
    const half=this.half;
    section('posts',k=>{
      for(const side of [-1,1]){
        k.box(.155,2.43,.16,side*half,.41,0,bright);
        k.box(.171,.14,.164,side*half,1.4,0,steel);
      }
      const x=-half-1.05;
      k.box(.094,2.41,.094,x,.33,3.42,rusty);
      k.box(1.78,1.32,.067,x,1.05,3.42,0x345683);
      k.box(.62,.28,.08,x-.58,1.56,3.42,0x99352a);
      k.box(.67,.28,.08,x+.54,1.56,3.42,0xe2b13d);
      for(const [i,name] of ['HEAVY','EQUIPMENT','TRAINING'].entries()){
        lettering(name,i===0?.81:1.45,.177,.033,ps=>
          k.facet(ps.map(([u,y])=>v(x+u,1.104-.273*i+y,3.49)),pale));
      }
    });
    const leaf=(dir:number)=>{
      const span=half-.099;
      const panel=section('gate',k=>{
        for(const h of [.51,1.18])k.box(span,.061,.063,dir*span/2,h,0,steel);
        const stride=span/7;
        for(let i=0;i<7;i++)k.box(Math.hypot(stride,.67),.043,.048,dir*(i+.5)*stride,.845,0,
          i%2?rusty:steel,{rz:dir*(i%2?1:-1)*Math.atan2(.67,stride)});
        k.box(.09,1.11,.09,dir*(span-.04),.74,0,rusty);
        if(dir===1) {
          const centre=span-1.08;
          for(const [r,z,col] of [[.443,.063,pale],[.413,.086,0xb53d36]]){
            k.facet(Array.from({length:8},(_,j)=>{
              const t=(j+.5)*Math.PI/4;
              return v(centre+r*Math.cos(t),.81+r*Math.sin(t),z);
            }),col);
          }
          lettering('STOP',.607,.209,.032,ps=>k.facet(ps.map(([x,y])=>v(centre+x,.698+y,.111)),0xfaf3e8));
        }
      });
      panel.position.x=-dir*half;
      return panel;
    };
    this.left=leaf(1);this.right=leaf(-1);
  }
  update(camera:Position, player:Position & {speed:number}, terrain:Ground, now=performance.now()) {
    const {x,z}=this.centre;
    if((x-camera.x)**2+(z-camera.z)**2>(this.low?155:272)**2){
      this.group.visible=false;this.last=0;return;
    }
    const a=terrain.heightAt(this.a.x,this.a.z),b=terrain.heightAt(this.b.x,this.b.z);
    if(a===null || b===null){this.group.visible=false;this.last=0;return;}
    if(!this.left)this.build();
    // Count the actual truck, the trailer axle and the local driver
    // independently. Waiting on the public approach leaves the gate
    // shut once the speed-dependent opening request has expired.
    let gap=Infinity;
    const approach=(p:Position,speed:number)=>{
      const distance=Math.hypot(x-p.x,z-p.z);
      if(distance<10.25+Math.min(65,Math.abs(speed)*1.63))this.until=now+1600;
      gap=Math.min(gap,distance);
    };
    approach(player,player.speed);
    const tow=this.trailer?.();
    if(tow) {
      // The player may have stepped out of the towing truck.
      approach(tow.vehicle,tow.vehicle.speed);
      approach(tow,tow.vehicle.speed);
    }
    for(const c of this.traffic)if(c.active)approach(c.solid,c.speed);
    this.others?.(approach);
    const dt=this.last?Math.min((now-this.last)/1100,1):0;
    this.last=now;
    this.moving=THREE.MathUtils.clamp(this.moving+(this.until>now?dt:-dt),0,1);
    // A teleport, a skipped frame or a new car must never be inside
    // a lowered leaf. Use actual clearance as well as elapsed time.
    this.moving=Math.max(this.moving,1-THREE.MathUtils.smoothstep(gap,7.8,10.25));
    const open=THREE.MathUtils.smoothstep(this.moving,0,1);
    const tilt=Math.atan2(b-a,2*this.half)*(1-open);
    this.group.position.y=(a+b)/2;
    this.left!.position.y=(a-b)/2;this.right!.position.y=(b-a)/2;
    this.left!.rotation.set(0,angle*open,tilt,'YXZ');
    this.right!.rotation.set(0,-angle*open,tilt,'YXZ');
    this.group.visible=true;
  }
}

export function trainingGate(point:(m:number,x:number)=>Point,village:readonly [number,number],low:boolean) {
  const world=(p:Point)=>({x:p[0]-village[0],z:village[1]-p[1]});
  return new UnityGate(world(point(169.24,-4.84)),world(point(169.24,4.36)),low);
}

/** The two pickups face the road at the end of the ditch. Behind
 * them is a line of work vans, broken at the service lane. */
export function unityLot(roads:readonly Road[], buildings:readonly Building[],point:(m:number,x:number)=>Point,
    village:readonly [number,number],lots:LotPaint[],bays:Parked[][]) {
  const found=buildings.filter(b=>b.shape==='block' && Math.hypot(b.x-629600.34,b.y-5052246.54)<.12 &&
    Math.abs(b.length-60.95)<.05 && Math.abs(b.width-53.53)<.05 && Math.abs(b.axisDeg-51.05)<.05);
  if(found.length!==1)return;
  const b=found[0], frame={e:b.x,n:b.y,az:b.axisDeg};
  const at=(x:number,z:number)=>frameToMap(frame,x,z);
  const other=buildings.filter(q=>q!==b);
  const facing=b.axisDeg*Math.PI/180;
  if(!openSite(roads,other,...at(-34.69,1.5),facing,3.11,22.19) ||
     !openSite(roads,other,...at(-49.04,-9.27),facing,3.02,2.89))return;
  lots.push({surface:1,ring:[point(38.45,-12.22),point(49.65,-19.57),at(-30.37,-28.64),
    at(-30.37,26.82),at(-8.27,26.82),at(-8.27,47.62),point(155.32,-10.62),
    point(142.18,-7.59),point(97.7,-10.91),point(78.83,-12.47),point(56.47,-14.19)]});
  const cars:Parked[]=[];
  function park(x:number,z:number,back:boolean,tint:number,type:0|1|2) {
    const [e,n]=at(x,z);
    cars.push({x:e-village[0],z:village[1]-n,heading:b.axisDeg*Math.PI/180+(back?Math.PI:0),type,colour:tint});
  }
  const colours=[0x2f343a,0xe4e3df,0xc9cece,0x344357,0xe1dddc,0x75685c];
  for(const i of [0,3,4,5,7,8,9,10,11,13])park(-34.69,-18.46+i*3.11,i%3!==0,colours[i%6],i%3?2:1);
  park(-49.04,-7.74,true,0xf1eee9,2);
  park(-49.04,-10.8,false,0x424855,2);
  bays.push(cars);
}
