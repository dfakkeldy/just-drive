import { targetOf, type Destructible } from '../areas/destructible';
import { Mesh, type Scene, type Vector3 } from 'three';
import type { Vehicle } from '../vehicle';
import type { CrashResponse, TrafficCar } from '../ambient-traffic';
import { parkedSlots, type Pushable, type Solid } from '../parked';
import { BodyPanels } from './body-panels';
import { contact, syncSpeed, type Hit } from './contact';
import { breach, collide, type Motion } from './impact';
import { Debris } from './debris';
import { DamageDisplay } from './damage-display';
import { Steam } from './smoke';
import { Flames } from './flames';
import { ParkedImpact } from './parked-impact';
import { ImpactEffects, type Destruction, type Runoff } from './impact-effects';

type Wreck = Motion & { spin: number; body: BodyPanels };

/** A visit owns its temporary damage. Nothing is written to a shift or land file. */
export class CrashDrive implements CrashResponse {
  start?: {x:number; z:number; heading:number};
  private player: BodyPanels;
  private readonly wrecks=new Map<TrafficCar,Wreck>();
  private readonly debris: Debris;
  private readonly panel?: DamageDisplay;
  private readonly steam: Steam;
  readonly flames: Flames;
  private readonly parked: ParkedImpact;
  rails?: import('../areas/rail-breaks').RailBreaks;
  private strikes=0;
  private readonly destroyed = new Set<Destructible>();
  private readonly falling: { target: Destructible; time: number; ground: number }[] = [];
  readonly effects:ImpactEffects;
  onDestruction?: (event:Destruction)=>void;
  onBuilding?: (target:Destructible,x:number,z:number) => void;
  destroyedAt(type:string, point:{x:number;z:number}, impact:number, car?:Runoff) {
    const event={type,impact,x:point.x,y:this.vehicle.y,z:point.z};
    if(this.invincible){this.effects.start(event,this.vehicle.reducedMotion,car);this.flames.feed();}
    this.onDestruction?.(event);
  }
  collapse(target:Destructible, point:Hit, impact:number) {
    if(target.down)return;
    this.destroyed.add(target);
    if(target.type==='building') {
      target.setDown(true,true);
      const ground=this.vehicle.y;
      target.showFall(.08,ground);
      // Limit work even on a pile-up or a frame with rendering suspended.
      if(this.falling.length>=(this.low?3:8))this.falling.shift()!.target.showFall(1,0);
      this.falling.push({target,time:0,ground});
    } else target.setDown(true);
    target.onBreak?.();
    this.destroyedAt(target.type,point,impact);
  }
  private notice=0;
  private message='';
  sites?: {readonly count: number; reset():void; draw():void};
  /** The player's ride takes no new damage. Hits still cost speed and still break things. */
  invincible=false;
  roadside?: {step(dt:number,car:Vehicle):void; draw():void; reset():void};
  get wrecked() { return this.damage >= 1; }
  get smashed() { return this.strikes; }
  announce(message:string) { this.message=message;this.notice=5; }
  get damage() { return this.player.damage; }
  get damagedTraffic() { return this.wrecks.size; }
  constructor(private vehicle: Vehicle, private scene: Scene, private low: boolean, hud: boolean, private trial=false,
    private ground:(x:number,z:number,y?:number)=>number|null=()=>null) {
    this.player=this.panels(vehicle);
    this.debris=new Debris(low ? 28 : 76);
    this.steam=new Steam(low);
    this.flames=new Flames(low);
    this.parked=new ParkedImpact(scene,(x,z)=>ground(x,z),this.hit,(p,speed)=>this.destroyedAt('parked',p,speed),trial);
    this.effects=new ImpactEffects(low,ground);
    scene.add(this.debris.mesh,this.steam.mesh,this.effects.mesh,this.flames.mesh);
    if(hud)this.panel=new DamageDisplay();
  }
  private panels(v:Vehicle) {
    return new BodyPanels(v.car.body,v.spec.halfWidth,v.spec.halfLength,v.spec.height);
  }
  replaceVehicle(v:Vehicle) {
    this.player.reset();
    this.vehicle=v;
    this.player=this.panels(v);
    this.steam.reset();
    this.flames.reset();
    this.start=undefined;
  }
  /** A small break that knocks a prop away, without the abrupt stop of a solid wall. */
  smash=(point:Hit, speed:number, wood:boolean, resistance:number)=>{
    this.strikes++;
    const v=this.vehicle;
    const factor=Math.max(this.invincible ? .9 : 0,Math.sqrt(Math.max(0,1-resistance*resistance/Math.max(speed*speed,1))));
    v.vx*=factor; v.vz*=factor; syncSpeed(v);
    const blow=Math.min(speed*.65,resistance*1.2);
    v.onSolidImpact(blow);
    this.hit(point,blow,wood);
  };
  /** A trunk goes over. It takes a share of the speed, and the car bends by what it lost. */
  fell=(point:Hit, speed:number, share:number, resistance:number)=>{
    this.strikes++;
    const v=this.vehicle;
    v.vx*=1-share; v.vz*=1-share; syncSpeed(v);
    const blow=Math.min(speed*.65,resistance*1.2);
    v.onSolidImpact(blow);
    this.strike(point,blow,speed*share<.2?0:3+speed*share*.3,true);
  };
  // Older solid sites report only the speed lost. A detailed traffic or house
  // contact in the same step takes precedence over this fallback.
  private impact = 0;
  private detailed = false;
  private solidCooldown=0;
  noteImpact(speed: number) { this.impact=Math.max(this.impact,speed); }
  hit=(point: Hit, speed: number, through: boolean)=>this.strike(point,speed,through ? Math.min(23,speed*.56) : speed,through);
  private strike(point:Hit, speed:number, bend:number, through:boolean) {
    this.detailed=true; this.notice=Math.max(4,this.notice);
    if(!this.invincible)this.player.hit(this.vehicle,point.x,point.z,point.nx,point.nz,bend);
    if(!this.invincible || !this.vehicle.reducedMotion)this.debris.burst(point,this.vehicle.y,speed,through);
  }
  yardImpact(x:number,z:number,speed:number,type='mailbox') {
    this.destroyedAt(type,{x,z},speed);
    const v=this.vehicle;
    const d=Math.hypot(v.x-x,v.z-z) || 1;
    this.strikes++;
    this.hit({x,z,nx:(v.x-x)/d,nz:(v.z-z)/d,depth:0,along:0},Math.min(10,speed*.36),true);
  }
  displace(body:Pushable,s:Solid) {
    if(body!==this.vehicle)return false;
    const target=targetOf(s);
    if(this.invincible && (parkedSlots.has(s) || target?.type==='parked') && !target?.down){
      const v=this.vehicle, p=contact(v,s);
      if(p){
        const speed=-(v.vx*p.nx+v.vz*p.nz);
        const y=this.ground(s.x,s.z);
        if(speed>.5 && y!==null && v.y<=y+2 && v.y+v.spec.height>=y){
          const car=this.parked.launch(s,v,y);
          if(car){
            if(target){target.setDown(true);this.destroyed.add(target);}
            this.launch('parked',p,speed,car);
            return true;
          }
        }
      }
    }
    // The GT challenge still cuts holes in walls. Its fixtures can explode too.
    if(target && (!this.trial || this.invincible && target.type!=='building')){
      if(target.down)return true;
      const v=this.vehicle, point=contact(v,s);
      if(!point)return false;
      const ground=this.ground(point.x,point.z);
      if(ground!==null && (v.y+v.spec.height<ground-.5 || v.y>ground+(target.type==='building'?15:3)))return true;
      const impact=-(v.vx*point.nx+v.vz*point.nz);
      if(target.type==='building'){
        if(!breach(v,point.nx,point.nz) && !(this.invincible && impact>.5))return false;
        this.collapse(target,point,impact);
        if(!target.onBreak){
          this.strikes++;
          this.onBuilding?.(target,s.x,s.z);
        }
        syncSpeed(v); v.onSolidImpact(impact);
        this.hit(point,impact,true);
      }else{
        if(impact<(this.invincible ? .5 : 4))return false;
        this.collapse(target,point,impact);
        this.smash(point,Math.hypot(v.vx,v.vz),true,3);
      }
      return true;
    }
    if(this.rails?.displace(this.vehicle,s))return true;
    const count=this.parked.count;
    const moved=this.parked.displace(this.vehicle,s);
    if(count!==this.parked.count)this.strikes++;
    return moved;
  }
  private launchParked=(point:Hit,speed:number,car:Runoff)=>this.launch('parked',point,speed,car);
  private launch(type:'parked'|'traffic',point:Hit,speed:number,car:Runoff) {
    this.destroyedAt(type,point,speed,car);
    this.strikes++;
    const v=this.vehicle;
    v.vx*=.96;v.vz*=.96;syncSpeed(v);
    v.onSolidImpact(speed*.2);
    this.hit(point,speed*.66,false);
  }
  strikeDriver(other:Vehicle, node:Runoff['node'], release:()=>void) {
    const v=this.vehicle;
    if(!this.invincible || other.y>v.y+v.spec.height || v.y>other.y+other.spec.height)return false;
    const {x,y,z,heading,vx,vz}=other;
    const p=contact(v,{x,z,heading,half:other.spec.halfLength,halfWidth:other.spec.halfWidth});
    if(!p)return false;
    const speed=(vx-v.vx)*p.nx+(vz-v.vz)*p.nz;
    if(speed<=.5)return false;
    this.launch('traffic',p,speed,{node,rig:true,x,y,z,heading,vx:v.vx+vx*.25,vz:v.vz+vz*.25,release});
    return true;
  }
  resolve(body: Pushable, car: TrafficCar): boolean {
    if(body!==this.vehicle)return false;
    if(car.active===false)return true;
    if(this.invincible && (this.vehicle.y>car.y+(car.model==='truck'?3.3:2) || this.vehicle.y+this.vehicle.spec.height<car.y))return true;
    const point=contact(body,car.solid);
    if(!point)return true;
    let other=this.wrecks.get(car);
    const motion=other ?? {vx:car.speed*Math.sin(car.solid.heading),vz:-car.speed*Math.cos(car.solid.heading)};
    const {nx,nz,x,z}=point;
    if(this.invincible) {
      const speed=(motion.vx-body.vx)*nx+(motion.vz-body.vz)*nz;
      if(speed>.5){
        this.recycle(car);
        const node=new Mesh(car.mesh.geometry,car.mesh.material);
        node.rotation.set(0,Math.PI/2-car.solid.heading,car.mesh.rotation.z,'YXZ');
        this.scene.add(node);
        car.active=car.mesh.visible=false;
        this.launch('traffic',point,speed,{...car.solid,y:car.y,node,
          vx:body.vx+motion.vx*.25,vz:body.vz+motion.vz*.25,release:()=>this.scene.remove(node)});
        return true;
      }
    }
    const closing=collide(body,motion,nx,nz);
    body.x+=point.depth*nx; body.z+=point.depth*nz;
    syncSpeed(body);
    if(closing<=0)return true;
    body.onSolidImpact?.(closing);
    if(closing<4)return true;
    if(!other){
      this.destroyedAt('traffic',point,closing);
      this.strikes++;
      const height=car.model==='truck' ? 3.3 : car.model==='pickup' ? 1.86 : 1.5;
      other={...motion,spin:0,body:new BodyPanels(car.mesh,car.solid.halfWidth,car.solid.half,height)};
      this.wrecks.set(car,other);
    }
    car.speed=0;
    other.spin=Math.max(-3,Math.min(3,((z-car.solid.z)*nx-(x-car.solid.x)*nz)*closing*.08));
    this.hit(point,closing*.66,false);
    other.body.hit(car.solid,x,z,-nx,-nz,closing*.66);
    return true;
  }
  move(car: TrafficCar, dt: number) {
    const w=this.wrecks.get(car);
    if(!w)return false;
    // A wreck slides to rest instead of snapping back onto the traffic spline.
    car.solid.x+=w.vx*dt; car.solid.z+=w.vz*dt; car.solid.heading+=w.spin*dt;
    const drag=Math.exp(-3.8*dt);
    w.vx*=drag; w.vz*=drag; w.spin*=drag;
    w.body.step(dt);
    return true;
  }
  settled(car: TrafficCar) {
    const w=this.wrecks.get(car);
    return !!w && w.vx*w.vx+w.vz*w.vz<.01;
  }
  recycle(car: TrafficCar) {
    const w=this.wrecks.get(car);
    if(w){w.body.reset();this.wrecks.delete(car);}
  }
  step(dt: number) {
    if (!this.start) {
      const {x,z,heading}=this.vehicle; this.start={x,z,heading};
    }
    this.solidCooldown=Math.max(0,this.solidCooldown-dt);
    if(this.impact>3 && !this.detailed) {
      const v=this.vehicle, sign=v.speed<0?-1:1;
      const nx=-Math.sin(v.heading)*sign,nz=Math.cos(v.heading)*sign;
      const point={x:v.x-2*nx,z:v.z-2*nz,nx,nz,depth:0,along:0};
      if(this.invincible && !this.solidCooldown){
        this.effects.start({type:'solid',...point,y:v.y,impact:this.impact},v.reducedMotion);
        this.solidCooldown=.35;
      }
      this.hit(point,this.impact,false);
    }
    this.impact=0;this.detailed=false;
    for(let i=this.falling.length-1;i>=0;i--){
      const f=this.falling[i];
      f.time+=dt;
      if(f.time>=.34){
        f.target.showFall(1,0);
        this.falling.splice(i,1);
      }
    }
    this.roadside?.step(dt,this.vehicle);
    this.parked.step(dt,this.vehicle,this.invincible ? this.launchParked : undefined);
    this.player.step(dt);
    this.steam.step(this.vehicle,dt,this.damage);
    this.notice=Math.max(0,this.notice-dt);
    if(!this.notice)this.message='';
    this.debris.step(dt);
    this.effects.step(dt);
    this.flames.step(dt,this.invincible && !this.wrecked,this.vehicle.speed);
    // A bent body drags and loses top speed. Coasting cannot add energy.
    if(this.damage>0) {
      const drag=Math.exp(-(this.wrecked ? .86 : .105*this.damage)*dt);
      this.vehicle.vx*=drag;this.vehicle.vz*=drag;
      syncSpeed(this.vehicle);
    }
  }
  /** `visible` shows the card. `eye` is the camera that sees the fire, or null to hide it.
   * `held` means that no physics step runs now. */
  draw(visible: boolean, eye?:Vector3|null, held=false) {
    const count=this.strikes+(this.sites?.count??0);
    this.panel?.show(visible && (this.trial || this.invincible || this.damage>0 || this.notice>0),this.damage,count,this.message,this.invincible);
    this.flames.draw(this.vehicle,(eye===undefined ? visible : !!eye) && this.invincible && !this.wrecked,eye ?? undefined,held);
    if(!visible)return;
    for(const f of this.falling)f.target.showFall(.08+.92*(f.time/.34)**2,f.ground);
    this.effects.draw(this.vehicle.reducedMotion);
    this.sites?.draw();
    this.roadside?.draw();
    this.parked.draw();
    this.player.draw(); this.debris.draw(); this.steam.draw();
    for(const other of this.wrecks.values())other.body.draw();
  }
  reset() {
    this.solidCooldown=this.impact=0;this.detailed=false;this.player.reset();this.debris.reset();this.effects.reset();this.flames.reset();
    for(const car of this.wrecks.keys()){this.recycle(car);car.active=car.mesh.visible=false;}
    for(const target of this.destroyed)target.setDown(false);
    this.destroyed.clear();this.falling.length=0;
    this.strikes=this.notice=0;this.message='';
    this.steam.reset();this.parked.reset();this.rails?.reset();this.roadside?.reset();this.sites?.reset();
    this.draw(false);
  }
}
