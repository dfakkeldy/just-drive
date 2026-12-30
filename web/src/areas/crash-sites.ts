import type { Building, BuildingRange, Buildings } from '../buildings';
import { BuildingSolids, buildingSolid } from '../building-solids';
import { pushOut, type Solid } from '../parked';
import type { Vehicle } from '../vehicle';
import { breach } from '../gameplay/impact';
import { contact, walls, syncSpeed, type Hit } from '../gameplay/contact';
import { breakWall, type WallCut } from './wall-cuts';
import { WallOpening, type Facing } from './wall-opening';

// Keep the four surveyed faces for the cutter. After a breach,
// the wall beside the hole is still solid back to the glazing.
function recessedWalls(sides:Solid[],front:Solid,{recess}:BuildingRange) {
  if(!recess || Math.abs(front.heading-recess.heading)>1e-8)return sides;
  const ax=Math.sin(front.heading),az=-Math.cos(front.heading);
  const back:Solid[]=[];
  for(const side of sides) {
    if(side.heading!==front.heading)continue;
    const centre=(side.x-front.x)*ax+(side.z-front.z)*az;
    const left=Math.max(-side.half,recess.left-centre);
    const right=Math.min(side.half,recess.right-centre);
    if(right-left<=1e-6)continue;
    const u=(left+right)/2,depth=side.halfWidth+recess.depth/2;
    back.push({x:side.x+u*ax+az*depth,z:side.z+u*az-ax*depth,heading:side.heading,
      half:(right-left)/2,halfWidth:recess.depth/2});
  }
  // resolve visits these in reverse. The unbroken outside edge
  // comes first so there is no extra corner at the end of a walk.
  return back.concat(sides);
}

type Structure = {range: BuildingRange; owner:number; solid:Solid; roof:number; faces?:Solid[]; sides?:Solid[]; opening?: WallOpening; facing?: Facing; cuts: WallCut[]};

/** The grid, the mesh and the mail shift use one record for the same surveyed property. */
export class CrashSites {
  private houses = new Map<Solid,Structure>();
  private broken = new Set<Structure>();
  private owners = new Set<number>();
  private lastX=Infinity;
  private lastZ=Infinity;
  get count() { return this.owners.size; }
  onBreach?: (owner:number,x:number,z:number)=>void;
  constructor(private batch: Buildings, list: Building[], village: [number,number], spans: Map<Building,BuildingRange>,
    readonly grid: BuildingSolids, private player: ()=>Vehicle,
    private hit: (hit: Hit, closing: number, through: boolean) => void, normalSolids: boolean, facings?: ReadonlyMap<number, Facing>) {
    let i=0;
    for (const b of list) {
      if (!buildingSolid(b,village)) continue;
      const row=grid.solids[i++], range=spans.get(b);
      if (range) this.houses.set(row,{range,owner:b.buildingId??b.id,solid:row,roof:b.eave,cuts:[],facing:facings?.get(b.id)});
    }
    grid.contact=(body,candidates)=>{
      const v=this.player();
      if (!v.crashDrive || body!==v) {
        if (normalSolids || v.crashDrive) pushOut(body,candidates,true);
        return;
      }
      for (const solid of candidates) this.resolve(v,solid);
    };
  }

  private resolve(car:Vehicle, s: Solid) {
    const reach=s.half+s.halfWidth+car.spec.envelope.reach;
    if (Math.abs(car.x-s.x)>reach || Math.abs(car.z-s.z)>reach) return;
    const house=this.houses.get(s);
    if (!house) {
      const point=contact(car,s);
      if (point) {
        const speed=pushOut(car,[s],true);
        if (speed>3) this.hit(point,speed,false);
      }
      return;
    }
    if (car.y > house.range.base+house.roof+.4) return;
    const faces=house.faces??=walls(s);
    const sides=house.sides??=recessedWalls(faces,faces[0],house.range);
    for (let i=sides.length-1; i>=0; i--) {
      const wall=sides[i], point=contact(car,wall);
      if (!point) continue;
      const speed=breach(car,point.nx,point.nz,house.cuts.length>0);
      if (!speed) {
        const force=pushOut(car,[wall],true);
        if (force>3) this.hit(point,force,false);
        continue;
      }
      const half=Math.max(car.spec.halfWidth+.75,Math.min(2.45,1.62+speed*.022));
      const height=Math.max(2.25,car.spec.height+.42);
      const remaining=breakWall(faces,house.cuts,wall,point,half,car.y,height);
      house.sides=recessedWalls(remaining,faces[0],house.range);
      this.show(house);
      if (!this.owners.has(house.owner)) {
        this.owners.add(house.owner);
        this.onBreach?.(house.owner,s.x,s.z);
      }
      this.broken.add(house);
      syncSpeed(car); car.onSolidImpact(speed);
      this.hit(point,speed,true);
      return; // The old list of pieces no longer describes this building.
    }
  }

  private show(house: Structure) {
    const opening=house.opening??=new WallOpening(this.batch.mesh,house.range,house.facing);
    opening.draw(house.cuts,house.range.base+house.roof);
  }

  // Retain cuts for the whole visit. Only nearby houses need their own detailed draw.
  draw() {
    if (!this.broken.size) return;
    const {x,z}=this.player();
    if ((this.lastX-x)**2+(this.lastZ-z)**2<20**2) return;
    this.lastX=x; this.lastZ=z;
    for (const h of this.broken) {
      const distance=Math.hypot(h.solid.x-x,h.solid.z-z)-Math.hypot(h.solid.half,h.solid.halfWidth);
      if (distance>380 && h.opening) { h.opening.reset(); h.opening=undefined; }
      else if(distance<320 && !h.opening) this.show(h);
    }
  }
  reset() {
    for (const h of this.broken) {
      h.opening?.reset(); h.opening=undefined; h.sides=undefined; h.cuts.length=0;
    }
    this.broken.clear(); this.owners.clear();
    this.lastX=this.lastZ=Infinity;
  }
}
