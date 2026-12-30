import * as THREE from 'three';
import { ART_PART } from '../art-tags';
import { Mesher, type RGB } from '../yard-kit';
import { CUT_DEPTH, type WallCut } from './wall-cuts';
import type { BuildingRange } from '../buildings';

// Preserve the source triangles outside an opening, including their siding and window colours.
// The batch retains its existing indices for distant views and shadow draws.
type Point = { x:number; y:number; z:number; r:number; g:number; b:number; part:number; snow:number; wall:number };
type Plane = (p: Point) => number;
function mix(a: Point, b: Point, t: number): Point {
  return { x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, z:a.z+(b.z-a.z)*t,
    r:a.r+(b.r-a.r)*t, g:a.g+(b.g-a.g)*t, b:a.b+(b.b-a.b)*t,
    part:a.part, snow:a.snow+(b.snow-a.snow)*t, wall:a.wall };
}

/** Remove the intersection of six half-spaces. Keep each outside strip once. */
function subtract(face: Point[], planes: Plane[], keep: Point[][]) {
  if (planes.some(f => face.every(p => f(p) <= 0))) { keep.push(face); return; }
  let inside=face;
  for (const distance of planes) {
    const rest: Point[]=[], outside: Point[]=[];
    let a=inside[inside.length-1], da=distance(a);
    for (const b of inside) {
      const db=distance(b);
      if ((da<0)!==(db<0)) {
        const p=mix(a,b,da/(da-db));
        rest.push(p); outside.push(p);
      }
      (db<0 ? outside : rest).push(b);
      a=b; da=db;
    }
    if (outside.length>2) keep.push(outside);
    if (rest.length<3) return;
    inside=rest;
  }
}

// A painted front may be batched separately from the ordinary building.
export type Facing = { mesh: THREE.Mesh; first: number; end: number };

export class WallOpening {
  private readonly facing?: WallOpening;
  private readonly originalGeometry: number;
  private faces: Point[][]=[];
  private readonly mesh: THREE.Mesh;
  private readonly original: Float32Array;
  constructor(private batch: THREE.Mesh, private range: BuildingRange, facing?: Facing) {
    this.originalGeometry = batch.geometry.id;
    if (facing) {
      const {mesh, first, end} = facing;
      this.facing = new WallOpening(mesh, {first, end, base:range.base});
    }
    const pos = batch.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), batch.material);
    this.mesh.customDepthMaterial=batch.customDepthMaterial;
    const col = batch.geometry.getAttribute('color');
    const {artPart,snowHeight,closedWall}=batch.geometry.attributes;
    const point = (i:number) => ({x:pos.getX(i), y:pos.getY(i), z:pos.getZ(i),
      r:col.getX(i),g:col.getY(i),b:col.getZ(i),part:artPart?.getX(i)??0,
      snow:snowHeight?.getX(i)??0,wall:closedWall?.getX(i)??0});
    const {first,end}=range;
    for(let i=first;i<end;i+=3) this.faces.push([point(i),point(i+1),point(i+2)]);
    this.original=(pos.array as Float32Array).slice(first*3,end*3);
    for (let i=first;i<end;i++) pos.setXYZ(i,pos.getX(first),pos.getY(first),pos.getZ(first));
    this.changed(pos);
    this.mesh.name='Breached house';
    this.mesh.castShadow=batch.castShadow;
    this.mesh.receiveShadow=batch.receiveShadow;
    batch.add(this.mesh);
  }
  private changed(pos: THREE.BufferAttribute) {
    pos.addUpdateRange(this.range.first*3, this.original.length);
    pos.needsUpdate=true;
  }
  private frame(trim:Mesher, {wall,from,to,bottom:height,top}: WallCut, eave:number) {
    const at=(from+to)/2, half=(to-from)/2, clearance=Math.min(top,eave)-height;
    if (clearance <= 0) return;
    const ax=Math.sin(wall.heading), az=-Math.cos(wall.heading);
    const wood:RGB=[.65,.355,.134], core:RGB=[.28,.118,.042], pale:RGB=[.89,.64,.35];
    const piece=(u:number,h:number,w:number,t:number,d:number,angle:number,colour:RGB)=>{
      // Keep the tips of tilted boards below the roof on low sheds.
      const rise=(Math.abs(Math.sin(angle))*w+Math.abs(Math.cos(angle))*t)/2;
      // A broken shop door sits behind the posts. Fit the broken
      // trim to that door, including cuts across the end of the walk.
      const alcove=this.range.recess;
      const inset=alcove && Math.abs(alcove.heading-wall.heading)<1e-8 &&
        at+u>alcove.left && at+u<alcove.right ? alcove.depth-wall.halfWidth : 0;
      trim.at(wall.x+ax*(at+u)+az*inset,Math.min(height+h,eave-rise),
        wall.z+az*(at+u)-ax*inset,Math.PI/2-wall.heading,0,angle);
      trim.box(0,0,0,w,t,d,colour,false);
    };
    for(const side of [-1,1]) {
      // An opening at a corner or across a whole face has no jamb there.
      if (side < 0 ? from === -wall.half : to === wall.half) continue;
      piece(side*half,clearance*.5,.088,clearance+.28,.245,.018*side,core);
      for(let k=0;k*.18<clearance;k++){
        const n=Math.sin(k*9.7+side*2.1), length=.14+.29*(n+1)*.5;
        piece(side*(half+.07-length*.43),k*.18+.06,length,.098+.027*n,.27,n*.27,k%3?wood:pale);
      }
      if (clearance>1) piece(side*(half-.19),clearance-.34,.102,1.15,.255,side*.57,wood);
    }
    if (top > eave) return;
    piece(0,clearance+.02,2*half,.14,.245,0,core);
    for(let k=-3;k<=3;k++){
      const n=Math.cos(k*2.8+height);
      const length=.48+.33*n;
      piece(k*half/3.6,clearance+.03-length*.5,.083,length,.195,n*.25,k%2?pale:wood);
    }
  }

  draw(cuts:readonly WallCut[], eave:number, trimOpening = true) {
    this.facing?.draw(cuts, eave, false);
    // Start with the surveyed faces. Trimming a previous decorative frame
    // would strand old boards in a widened opening.
    let next=this.faces;
    const trim=new Mesher();
    for(const cut of cuts) {
      const {wall,from,to,bottom,top}=cut;
      const ax=Math.sin(wall.heading), az=-Math.cos(wall.heading);
      const u=(p:Point)=>(p.x-wall.x)*ax+(p.z-wall.z)*az;
      const v=(p:Point)=>(p.z-wall.z)*ax-(p.x-wall.x)*az;
      // Reach past the end only to take away the outside corner trim.
      const lo=from===-wall.half ? from-.25 : from;
      const hi=to===wall.half ? to+.25 : to;
      // Reach the glazing behind the posts on this face alone.
      const alcove=this.range.recess;
      const back=alcove && Math.abs(alcove.heading-wall.heading)<1e-8 &&
        hi>alcove.left && lo<alcove.right ? Math.max(CUT_DEPTH,alcove.depth) : CUT_DEPTH;
      const planes: Plane[]=[p=>hi-u(p),p=>u(p)-lo,p=>CUT_DEPTH-v(p),p=>back+v(p),
        p=>p.y-bottom+1.1,p=>Math.min(top,eave)-p.y];
      const keep:Point[][]=[];
      for(const face of next) subtract(face,planes,keep);
      next=keep;
      if (trimOpening) this.frame(trim,cut,eave);
    }
    const corner=(i:number)=>({x:trim.pos[i],y:trim.pos[i+1],z:trim.pos[i+2],r:trim.col[i],g:trim.col[i+1],b:trim.col[i+2],part:ART_PART.other,snow:0,wall:0});
    for(let i=0;i<trim.pos.length;i+=9)next.push([corner(i),corner(i+3),corner(i+6)]);

    const positions: number[]=[], colours: number[]=[];
    const parts:number[]=[],snow:number[]=[],walls:number[]=[];
    const vertex=(p:Point)=>{
      positions.push(p.x,p.y,p.z);colours.push(p.r,p.g,p.b);
      parts.push(p.part);snow.push(p.snow);walls.push(p.wall);
    };
    for(const f of next) for(let i=2;i<f.length;i++) {vertex(f[0]);vertex(f[i-1]);vertex(f[i]);}
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
    const attrs=this.batch.geometry.attributes;
    if(attrs.artPart)geometry.setAttribute('artPart',new THREE.Uint8BufferAttribute(parts,1));
    if(attrs.snowHeight)geometry.setAttribute('snowHeight',new THREE.Float32BufferAttribute(snow,1));
    if(attrs.closedWall)geometry.setAttribute('closedWall',new THREE.Uint8BufferAttribute(walls,1));
    geometry.computeVertexNormals();
    this.mesh.geometry.dispose();
    this.mesh.geometry=geometry;
  }
  reset() {
    this.facing?.reset();
    const pos=this.batch.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.array.set(this.original,this.range.first*3);
    this.changed(pos);
    // A cluster may have appended another lot while the front was
    // collapsed. Its replacement bounds need to include the restored wall.
    if (this.batch.geometry.id !== this.originalGeometry) {
      this.batch.geometry.computeBoundingBox();
      this.batch.geometry.computeBoundingSphere();
    }
    this.batch.remove(this.mesh); this.mesh.geometry.dispose();
  }
}
