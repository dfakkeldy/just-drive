import * as THREE from 'three';
import { ART_PART } from '../art-tags';
import { Mesher, type RGB } from '../yard-kit';
import type { Solid } from '../parked';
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

export class WallOpening {
  private faces: Point[][]=[];
  private readonly mesh: THREE.Mesh;
  private readonly original: Float32Array;
  constructor(private batch: THREE.Mesh, private range: BuildingRange) {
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
  cut(wall: Solid, at: number, half: number, height: number, clearance: number) {
    const ax=Math.sin(wall.heading), az=-Math.cos(wall.heading);
    const u=(p:Point)=>(p.x-wall.x)*ax+(p.z-wall.z)*az-at;
    const v=(p:Point)=>(p.z-wall.z)*ax-(p.x-wall.x)*az;
    const planes: Plane[]=[p=>half-u(p),p=>half+u(p),p=>1.05-v(p),p=>1.05+v(p),
      p=>p.y-height+1.1,p=>height+clearance-p.y];
    const next: Point[][]=[];
    for(const face of this.faces) subtract(face,planes,next);
    // Splintered siding at each jamb and broken studs above the roof of the car.
    // Add them to the same triangle list so a second strike can shear them off.
    const trim=new Mesher(), wood:RGB=[.65,.355,.134], core:RGB=[.28,.118,.042], pale:RGB=[.89,.64,.35];
    const piece=(u:number,h:number,w:number,t:number,d:number,angle:number,colour:RGB)=>{
      trim.at(wall.x+ax*(at+u),height+h,wall.z+az*(at+u),Math.PI/2-wall.heading,0,angle);
      trim.box(0,0,0,w,t,d,colour,false);
    };
    for(const side of [-1,1]) {
      piece(side*half,clearance*.5,.088,clearance+.28,.245,.018*side,core);
      for(let k=0;k<13;k++){
        const n=Math.sin(k*9.7+side*2.1), length=.14+.29*(n+1)*.5;
        piece(side*(half+.07-length*.43),k*.18+.06,length,.098+.027*n,.27,n*.27,k%3?wood:pale);
      }
      piece(side*(half-.19),clearance-.34,.102,1.15,.255,side*.57,wood);
    }
    piece(0,clearance+.02,2*half,.14,.245,.021,core);
    for(let k=-3;k<=3;k++){
      const n=Math.cos(k*2.8+height);
      piece(k*half/3.6,clearance-.02,.083,.48+.33*n,.195,n*.25,k%2?pale:wood);
    }
    const corner=(i:number)=>({x:trim.pos[i],y:trim.pos[i+1],z:trim.pos[i+2],r:trim.col[i],g:trim.col[i+1],b:trim.col[i+2],part:ART_PART.other,snow:0,wall:0});
    for(let i=0;i<trim.pos.length;i+=9)next.push([corner(i),corner(i+3),corner(i+6)]);
    this.faces=next;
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
    const pos=this.batch.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.array.set(this.original,this.range.first*3);
    this.changed(pos);
    this.batch.remove(this.mesh); this.mesh.geometry.dispose();
  }
}
