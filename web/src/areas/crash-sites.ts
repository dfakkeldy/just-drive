import type { Building, BuildingRange, Buildings } from '../buildings';
import { BuildingSolids, buildingSolid } from '../building-solids';
import { pushOut, type Solid } from '../parked';
import type { Vehicle } from '../vehicle';
import { breach } from '../gameplay/impact';
import { contact, cutWall, walls, syncSpeed, type Hit } from '../gameplay/contact';
import { WallOpening } from './wall-opening';

type House = { range: BuildingRange; sides?: Solid[]; opening?: WallOpening };

/** Maps the area's drawn survey records to the grid already used by car contacts.
 * Landmark and job-site meshes never enter this list. */
export class CrashSites {
  private houses = new Map<Solid,House>();
  private broken = new Set<House>();
  get count() { return this.broken.size; }
  constructor(private batch: Buildings, list: Building[], village: [number,number], spans: Map<Building,BuildingRange>,
    readonly grid: BuildingSolids, private player: Vehicle,
    private hit: (hit: Hit, closing: number, through: boolean) => void) {
    let i=0;
    for (const b of list) {
      if(!buildingSolid(b,village))continue;
      const row=grid.solids[i++], range=spans.get(b);
      if(range)this.houses.set(row,{range});
    }
    grid.contact=(body,candidates)=>{
      if(body!==player){pushOut(body,candidates,true);return;}
      for(const solid of candidates) this.resolve(solid);
    };
  }

  private resolve(s: Solid) {
    const car=this.player;
    const reach=s.half+s.halfWidth+4;
    if(Math.abs(car.x-s.x)>reach || Math.abs(car.z-s.z)>reach) return;
    const house=this.houses.get(s);
    if(!house) {
      const point=contact(car,s);
      if(point) {
        const speed=pushOut(car,[s],true);
        if(speed>3)this.hit(point,speed,false);
      }
      return;
    }
    const sides=house.sides??=walls(s);
    for (let i=sides.length-1; i>=0; i--) {
      const wall=sides[i], point=contact(car,wall);
      if(!point)continue;
      const speed=(house.opening || this.broken.size<32) ? breach(car,point.nx,point.nz) : 0;
      if(!speed) {
        const force=pushOut(car,[wall],true);
        if(force>3)this.hit(point,force,false);
        continue;
      }
      const half=Math.min(2.45,1.62+speed*.022);
      const opening=house.opening??=new WallOpening(this.batch.mesh,house.range);
      opening.cut(wall,point.along,half,car.y);
      sides.splice(i,1,...cutWall(wall,point.along,half));
      this.broken.add(house);
      syncSpeed(car); car.onSolidImpact(speed);
      this.hit(point,speed,true);
    }
  }
  reset() {
    for (const h of this.broken) {
      h.opening?.reset(); h.opening=undefined; h.sides=undefined;
    }
    this.broken.clear();
  }
}
