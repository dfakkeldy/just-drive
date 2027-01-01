import type { BufferGeometry } from 'three';
import type { Road } from '../roads';
import type { Solid } from '../parked';
import type { Vehicle } from '../vehicle';
import type { CrashDrive } from '../gameplay/crash-drive';
import { RAIL } from '../guardrail-rules';
import { contact } from '../gameplay/contact';
import { Tipping, type Tilt } from './tipping';

type Beam = { side:number; aAlong:number; ya:number; yb:number; first:number; end:number };
type Piece = {
  road:Road; slot:number; solid:Solid; beam:Beam; geometry:BufferGeometry;
  tipped?:Tipping;
};

/** Only the ordinary roadside W-beam has breakable posts. Deck rails, trusses
 * and the causeway cable use separate collision paths. */
export class RailBreaks {
  private pieces=new WeakMap<Solid,Piece>();
  private live=new Map<Road,Map<number,Piece>>();
  private down=new Map<Road,Map<number,Tilt>>();
  constructor(private drive:CrashDrive) {}

  forget(solids:Solid[]) {
    for(const solid of solids){
      const piece=this.pieces.get(solid);
      if(piece)this.live.get(piece.road)?.delete(piece.slot);
      this.pieces.delete(solid);
    }
  }
  built(road:Road,beams:Beam[],solids:Solid[],geometry:BufferGeometry) {
    let live=this.live.get(road);
    if(!live)this.live.set(road,live=new Map());
    for(let i=0;i<beams.length;i++){
      const beam=beams[i], solid=solids[i];
      const slot=beam.side*(1+Math.round(beam.aAlong/RAIL.pitch));
      const piece={road,slot,solid,beam,geometry};
      live.set(slot,piece);
      this.pieces.set(solid,piece);
      const tilt=this.down.get(road)?.get(slot);
      if(tilt)this.fold(piece,tilt);
    }
  }
  private fold(p:Piece,tilt?:Tilt) {
    const {solid:s,beam:b}=p, y=(b.ya+b.yb)/2;
    const part=p.tipped??=new Tipping(p.geometry,b.first,b.end,s.x,y,s.z);
    part.apply(y,tilt);
    if(!tilt)p.tipped=undefined;
  }
  displace(v:Vehicle,s:Solid) {
    const piece=this.pieces.get(s);
    if(!piece)return false;
    if(piece.tipped)return true;
    // A fast graze still rides the steel. Use only the speed across the beam.
    const dx=Math.cos(s.heading),dz=Math.sin(s.heading);
    const speed=dx*v.vx+dz*v.vz;
    if(Math.abs(speed)<(this.drive.invincible ? 1 : 15))return false;
    const p=contact(v,s);
    if(!p || v.vx*p.nx+v.vz*p.nz>=0)return false;
    const {road,slot,beam}=piece, y=(beam.ya+beam.yb)/2;
    if(v.y>y+.85 || v.y+v.spec.height<y)return false;
    const tilt={dx:dx*Math.sign(speed),dz:dz*Math.sign(speed),angle:1.39};
    let down=this.down.get(road);
    if(!down)this.down.set(road,down=new Map());
    // Drop the next posts too, including across the seam between two chunks.
    for(let j=slot-1;j<=slot+1;j++){
      if(!j || down.has(j))continue;
      down.set(j,tilt);
      const neighbour=this.live.get(road)?.get(j);
      if(neighbour)this.fold(neighbour,tilt);
    }
    this.drive.destroyedAt?.('rail',p,Math.abs(speed));
    this.drive.smash(p,Math.hypot(v.vx,v.vz),false,11);
    return true;
  }
  reset() {
    for(const [road,down] of this.down)for(const slot of down.keys()){
      const p=this.live.get(road)?.get(slot);
      if(p)this.fold(p);
    }
    this.down.clear();
  }
}
