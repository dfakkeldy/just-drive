import type { Scene } from 'three';
import type { Vehicle } from '../vehicle';
import type { CrashResponse, TrafficCar } from '../ambient-traffic';
import type { Pushable } from '../parked';
import { BodyPanels } from './body-panels';
import { contact, syncSpeed, type Hit } from './contact';
import { collide, type Motion } from './impact';
import { Debris } from './debris';

type Wreck = Motion & { spin: number; body: BodyPanels };

/** A visit owns its temporary damage. Nothing is written to a shift or land file. */
export class CrashDrive implements CrashResponse {
  start?: {x:number; z:number; heading:number};
  private readonly player: BodyPanels;
  private readonly wrecks=new Map<TrafficCar,Wreck>();
  private readonly debris: Debris;
  private readonly panel?: HTMLElement;
  private lastDamage=-1;
  private lastCount=-1;
  sites?: {readonly count: number; reset():void};
  get damage() { return this.player.damage; }
  get damagedTraffic() { return this.wrecks.size; }
  constructor(private vehicle: Vehicle, scene: Scene, low: boolean, hud: boolean) {
    this.player=new BodyPanels(vehicle.car.body);
    this.debris=new Debris(low ? 28 : 76);
    scene.add(this.debris.mesh);
    if(hud) {
      this.panel=document.createElement('div'); this.panel.id='crashStatus';
      this.panel.style.cssText='position:fixed;top:calc(var(--safe-top,0px) + 85px);left:50%;transform:translateX(-50%);pointer-events:none;padding:5px 10px;border-radius:5px;color:#fff6df;background:#141b20e8;text-align:center;font:600 12px/1.4 ui-monospace,monospace;max-width:calc(100% - 180px)';
      this.panel.hidden=true;
      document.body.append(this.panel);
    }
  }
  // Older solid sites report only the speed lost. A detailed traffic or house
  // contact in the same step takes precedence over this fallback.
  private impact = 0;
  private detailed = false;
  noteImpact(speed: number) { this.impact=Math.max(this.impact,speed); }
  hit=(point: Hit, speed: number, through: boolean)=>{
    this.detailed=true;
    this.player.hit(this.vehicle,point.x,point.z,point.nx,point.nz,through ? Math.min(23,speed*.56) : speed);
    this.debris.burst(point,this.vehicle.y,speed,through);
  };
  resolve(body: Pushable, car: TrafficCar): boolean {
    if(body!==this.vehicle)return false;
    const point=contact(body,car.solid);
    if(!point)return true;
    let other=this.wrecks.get(car);
    const motion=other ?? {vx:car.speed*Math.sin(car.solid.heading),vz:-car.speed*Math.cos(car.solid.heading)};
    const {nx,nz,x,z}=point;
    const closing=collide(body,motion,nx,nz);
    body.x+=point.depth*nx; body.z+=point.depth*nz;
    syncSpeed(body);
    if(closing<=0)return true;
    body.onSolidImpact?.(closing);
    if(closing<4)return true;
    if(!other){
      other={...motion,spin:0,body:new BodyPanels(car.mesh)};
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
    if(this.impact>3 && !this.detailed) {
      const v=this.vehicle, sign=v.speed<0?-1:1;
      const nx=-Math.sin(v.heading)*sign,nz=Math.cos(v.heading)*sign;
      this.hit({x:v.x-2*nx,z:v.z-2*nz,nx,nz,depth:0,along:0},this.impact,false);
    }
    this.impact=0;this.detailed=false;
    this.player.step(dt);
    this.debris.step(dt);
    // A bent body drags and loses top speed. Coasting cannot add energy.
    if(this.damage>0) {
      const drag=Math.exp(-.105*this.damage*dt);
      this.vehicle.vx*=drag;this.vehicle.vz*=drag;
      syncSpeed(this.vehicle);
    }
  }
  draw(visible: boolean) {
    if(this.panel) {
      this.panel.hidden=!visible;
      const count=this.sites?.count??0;
      const percent=Math.round(100*this.damage);
      if(percent!==this.lastDamage || count!==this.lastCount) {
        this.panel.textContent='GT · '+percent+'% damage · '+count+(count===1?' house':' houses');
        this.lastDamage=percent; this.lastCount=count;
      }
    }
    if(!visible)return;
    this.player.draw(); this.debris.draw();
    for(const other of this.wrecks.values())other.body.draw();
  }
  reset() {
    this.impact=0;this.detailed=false;this.player.reset();this.debris.reset();
    for(const car of this.wrecks.keys()){this.recycle(car);car.active=car.mesh.visible=false;}
    this.sites?.reset();
  }
}
