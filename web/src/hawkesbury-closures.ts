import * as THREE from 'three';
import { Kit, mergeKit, v } from './site-kit';
import type { Point } from './hawkesbury-survey';
import type { Road } from './roads';
import type { Building } from './buildings';
import { siteChecks } from './hawkesbury-court-roads';
import type { Solid } from './parked';
import { lettering } from './hawkesbury-letters';

type Position = { x: number; z: number };
type Marker = [east: number, north: number, azimuth: number, length: number,
  kind: 'square' | 'jersey', boards?: number[]];
type Ground = { heightAt(x:number,z:number): number|null };
const white = 0xdcdcd5, black = 0x26262a, orange = 0xf76814;
const a = Math.PI/180;

// Three distinct rows. The broad opening into Embree Island has six
// connected sections. The old slip road has blocks at both ends.
const closed: Marker[] = [
  [627435.31,5053512.04,159.5,15.66,'jersey',[-7.77,0,7.77]],
  [627434.78,5053503.79,98,1.26,'square',[0]],
  [627431.96,5053504.23,98,1.26,'square',[0]],
  [627429.36,5053504.61,98,1.26,'square',[0]],
  [627447.99,5053469.72,141,7.89,'jersey'],
  [627444.61,5053474.66,156,1.38,'square',[0]],
  [627443.17,5053477.19,156,1.38,'square',[0]],
  [627441.65,5053479.84,156,1.38,'square'],
  [627440.32,5053482.49,156,1.38,'square'],
  [627451.39,5053465.45,158,1.38,'square',[0]],
  [627452.38,5053462.76,158,1.38,'square',[0]],
  [627453.38,5053460.06,158,1.38,'square'],
  [627409.67,5053357.34,123.5,2.34,'jersey',[-1.04]],
  [627413.04,5053355.12,123.5,2.34,'jersey',[1.04]],
];

// Check each footprint as well as the road mouths. The three small
// blocks south of the no-entry sign extend well beyond the main row.
export function clearForBlocks(roads: readonly Road[], buildings: readonly Building[]) {
  const available=siteChecks(roads);
  return closed.every(([e,n,az,length])=>available(buildings,e,n,az*a,length/2,.42));
}

function section(k: Kit, length: number, x: number, base: number) {
  // Cast foot, sloping shoulder and narrow top.
  const profile = [[-.36,-.26],[-.36,.23],[-.18,.51],[-.14,.93],[.14,.93],[.18,.51],[.36,.23],[.36,-.26]];
  const half=length/2-.009;
  const face = (i:number,side:number) => v(x+side*half,base+profile[i][1],profile[i][0]);
  for(let i=0;i<profile.length-1;i++) {
    k.facet([face(i,-1),face(i,1),face(i+1,1),face(i+1,-1)], i===0 || i===6 ? 0xb9b9b7 : white);
  }
  for(const side of [-1,1]) {
    for (const [p,q] of [[0,1],[1,2],[2,3]]) {
      k.facet([face(p,side),face(q,side),face(7-q,side),face(7-p,side)],0xb7b9b8);
    }
  }
}

function stripe(k: Kit, x: number, top: number) {
  k.box(.061,1.06,.063,x,top+.51,0,0x7d7770);
  k.box(.29,.9,.074,x,top+.64,0,black);
  for(let i=0;i<5;i++) k.box(.294,.091,.08,x,top+.285+i*.177,0,orange);
}

function barrier(low: boolean, [, , , length, kind, boards]: Marker) {
  const k=new Kit(low,[0,0],()=>0);
  k.point(0,0,90);
  const count=Math.ceil(length/2.7);
  if(kind==='jersey') {
    for(let i=0;i<count;i++) {
      section(k,length/count,((i+.5)/count-.5)*length,0);
      if(i) k.box(.019,1.17,.257,(i/count-.5)*length,.34,0,0x837f7c);
    }
  } else k.box(length,.88,.82,0,.18,0,0xb9b6ab);
  for(const x of boards??[]) stripe(k,x,kind==='jersey' ? .93 : .62);
  if (length===15.66) {
    // The no-entry plate shares the centre marker behind the barrier.
    k.box(.07,1.42,.07,0,1.63,-.1,0x777975);
    k.box(.88,.88,.055,0,2.43,-.08,0xd6d6d1,{rz:Math.PI/4});
    k.add(new THREE.CircleGeometry(.406,low?12:24),0xc2292e,null,k.matrix(0,2.43,-.119));
    k.box(.64,.142,.026,0,2.43,-.139,0xffffff);
  }
  return k;
}

function warning(low:boolean) {
  const k=new Kit(low,[0,0],()=>0);
  k.point(0,0,90);
  for(const side of [-1,1]) {
    k.box(.112,2.65,.13,side*1.02,1.27,0,0xaea280);
    k.box(.15,2.53,.145,side*1.02,1.02,-.71,0x997f62,{rx:.61});
  }
  k.box(3.12,2.06,.095,0,2.15,0,orange);
  for(const top of [1.44,2.86])for (const side of [-1,1])for(let i=0;i<4;i++){
    const x=(.31+i*.36)*side;
    for(const j of [-1,1]) k.facet([v(x-.23*side,top,.055),v(x-.055*side,top,.055),
      v(x+.135*side,top+.32*j,.055),v(x-.04*side,top+.32*j,.055)],black);
  }
  if(!low)for(const side of [-1,1])lettering('ENDS',.86,.25,.047,pts=>
    k.facet(pts.map(([x,y])=>v(x+side*.71,y+2.025,.057)),black));
  for(const x of [-1.31,0,1.31]) {
    k.add(new THREE.CylinderGeometry(.15,.15,.31,low?6:10),black,null,k.matrix(x,2.15,.2,{rx:Math.PI/2}));
  }
  return k;
}

export class ShoreBarriers {
  readonly group = new THREE.Group();
  private readonly bar=new THREE.Mesh(new THREE.BufferGeometry(),
    new THREE.MeshLambertMaterial({color:0xf5f0db,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
  private readonly material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  private readonly batches=[{start:0,end:4},{start:4,end:12},{start:12,end:14},{start:14,end:15}].map(range=>({
    ...range,mesh:undefined as THREE.Group|undefined, heights:[] as number[],
  }));
  private readonly posts: Solid[]=[];
  private readonly lenses=new THREE.InstancedMesh(new THREE.CircleGeometry(.11,10),
    new THREE.MeshBasicMaterial({color:0xffbe15,toneMapped:false}),3);
  constructor(village:readonly [number,number], private low:boolean, walls:Solid[], landing:Point[]) {
    const triangles:number[]=[], vertices:number[]=[];
    for(const [i,[e,n]] of landing.entries()) {
      vertices.push(e-village[0],0,village[1]-n);
      if (i>=2 && i%2===0) triangles.push(i,i+1,i-1,i,i-1,i-2);
    }
    this.bar.geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    this.bar.geometry.setIndex(triangles);
    this.bar.geometry.computeVertexNormals();
    this.bar.name='Granville bridge stop';
    this.group.add(this.bar);
    for(const [e,n,az,length] of closed) {
      const piece = {x:e-village[0],z:village[1]-n,heading:az*a,half:length/2,halfWidth:.39};
      this.posts.push(piece);
      walls.push(piece);
    }
    const board={x:627448.33-village[0],z:village[1]-5053466.33,heading:292*a,half:1.52,halfWidth:.26};
    this.posts.push(board);
    walls.push(board);
    for(let i=0;i<3;i++) this.lenses.setMatrixAt(i,new THREE.Matrix4().makeTranslation((i-1)*1.31,2.15,.36));
    this.group.add(this.lenses);
    this.group.name='Shore road barriers';
    this.group.visible=false;
  }
  // One draw for each row, plus the chevrons and their three flashing
  // lenses. Refit each row when the ground under it changes level.
  update(camera: Position, terrain: Ground, roads: {
    builtDeckHeight(x:number,z:number):number|null;
  }, now=performance.now()) {
    const reach=this.low?190:320;
    this.group.visible=this.lenses.visible=this.bar.visible=false;
    const position=this.bar.geometry.getAttribute('position');
    if ((position.getX(0)-camera.x)**2+(position.getZ(0)-camera.z)**2<reach*reach) {
      let complete=true,changed=false;
      for(let i=0;i<position.count;i++) {
        const y=roads.builtDeckHeight(position.getX(i),position.getZ(i));
        if (y===null) { complete=false;break; }
        const target=Math.fround(y+.032);
        if (position.getY(i)!==target) {
          position.setY(i,target);changed=true;
        }
      }
      if(changed) {
        position.needsUpdate=true;
        this.bar.geometry.computeBoundingSphere();
      }
      if (complete) this.group.visible=this.bar.visible=true;
    }
    for(const row of this.batches) {
      const centre=this.posts[row.start];
      if(row.mesh)row.mesh.visible=false;
      if((camera.x-centre.x)**2+(camera.z-centre.z)**2>reach*reach) continue;
      let changed=false, ready=true;
      for(let i=row.start;i<row.end;i++){
        const p=this.posts[i], y=terrain.heightAt(p.x,p.z);
        if(y===null){ready=false;break;}
        const dx=Math.sin(p.heading)*p.half, dz=-Math.cos(p.heading)*p.half;
        const l=terrain.heightAt(p.x-dx,p.z-dz)??y, r=terrain.heightAt(p.x+dx,p.z+dz)??y;
        if(row.heights[2*i]!==y || row.heights[2*i+1]!==r-l)changed=true;
        row.heights[2*i]=y;
        row.heights[2*i+1]=r-l;
      }
      if(!ready){row.heights.length=0;continue;}
      const board=row.start===closed.length;
      if(changed || !row.mesh) {
        const batch=new Kit(this.low,[0,0],()=>0), pieces:THREE.BufferGeometry[]=[];
        for(let i=row.start;i<row.end;i++) {
          const part=board ? warning(this.low) : barrier(this.low,closed[i]);
          const p=this.posts[i], slope=Math.atan2(row.heights[2*i+1],2*p.half);
          const placement=part.matrix(p.x,row.heights[2*i],p.z,{ry:Math.PI/2-p.heading,rz:slope});
          for(const geometry of part.parts.get(null)!)pieces.push(geometry.applyMatrix4(placement));
          if(board) {
            this.lenses.matrixAutoUpdate=false;
            this.lenses.matrix.copy(placement);
            this.lenses.matrixWorldNeedsUpdate=true;
          }
        }
        batch.parts.set(null,pieces);
        if(row.mesh){
          this.group.remove(row.mesh);
          row.mesh.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});
        }
        row.mesh=mergeKit(batch,'Shore road closure',()=>this.material,!this.low);
        this.group.add(row.mesh);
      }
      row.mesh.visible=this.group.visible=true;
      if(board)this.lenses.visible=now%940<475;
    }
  }
}
