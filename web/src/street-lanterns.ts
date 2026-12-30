import { Tipping, type Tilt } from './areas/tipping';
import * as THREE from 'three';
import type { Terrain } from './terrain';
import { untoned } from './finish-shaders';
import observed from './observed-street-lamps.json';

export type Lamp = typeof observed.areas.pointtupper[number] & {
  /** Ordered light poles sharing one feeder, with optional ground anchors. */
  circuit?: string; stay?: [number,number];
};
const areas: Record<string, Lamp[]> = observed.areas;
const BANNERS = [0x7a2a22, 0x26304a, 0x1f6b4a, 0xb9c6c4];
const BLACK = 0x161719, METAL = 0x9aa09e, LENS = 0xf3efdc;
const BURIED = -100;
const V = THREE.Vector3;

// Local x points to the road. Local z runs along the street.
class Batch {
  positions: number[] = [];
  colours: number[] = [];
  heights: number[] = [];
  ranges: number[] = [];
  position!: THREE.BufferAttribute;
  geometry = new THREE.BufferGeometry();

  add(shape: THREE.BufferGeometry, colour: number) {
    const points = shape.getAttribute('position'), index = shape.index;
    const c = new THREE.Color(colour);
    for (let i = 0; i < (index?.count ?? points.count); i++) {
      const j = index ? index.getX(i) : i;
      this.positions.push(points.getX(j), points.getY(j), points.getZ(j));
      this.colours.push(c.r, c.g, c.b);
    }
    shape.dispose();
  }

  place(x: number, z: number, bearing: number) {
    const dx = Math.sin(bearing), dz = -Math.cos(bearing);
    this.ranges.push(this.heights.length);
    for (let i = this.heights.length * 3; i < this.positions.length; i += 3) {
      const u = this.positions[i], w = this.positions[i + 2];
      this.positions[i] = x + u * dx - w * dz;
      this.heights.push(this.positions[i + 1]);
      this.positions[i + 1] += BURIED;
      this.positions[i + 2] = z + u * dz + w * dx;
    }
  }

  finish(material: THREE.Material) {
    this.ranges.push(this.heights.length);
    this.position = new THREE.Float32BufferAttribute(this.positions, 3);
    this.geometry.setAttribute('position', this.position);
    if (material.vertexColors) {
      this.geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
      this.geometry.computeVertexNormals();
    }
    this.positions = [];
    this.colours = [];
    return new THREE.Mesh(this.geometry, material);
  }

  ground(i: number, y: number) {
    for (let j = this.ranges[i]; j < this.ranges[i + 1]; j++) {
      this.position.setY(j, y + this.heights[j]);
    }
  }
}

function rod(body: Batch, a: THREE.Vector3, b: THREE.Vector3, sides: number, radius=.012, colour=BLACK) {
  const axis = b.clone().sub(a);
  const tube = new THREE.CylinderGeometry(radius, radius, axis.length(), sides);
  tube.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis.normalize()));
  const mid = a.lerp(b, 0.5);
  body.add(tube.translate(mid.x, mid.y, mid.z), colour);
}

function lantern(body: Batch, glass: Batch, height: number, colour: number | null, sides: number) {
  const rim = height - 0.16;
  // Keep the crown above the shorter waterfront shafts.
  const short=colour===null && height<5.7;
  const stem=short ? height-.55 : 5.15;
  body.add(new THREE.CylinderGeometry(0.05, 0.07, stem, sides).translate(0, stem/2, 0), BLACK);
  if(short){
    body.add(new THREE.CylinderGeometry(.174,.232,.173,sides).translate(0,.062,0),BLACK);
    body.add(new THREE.CylinderGeometry(.079,.133,.423,sides).translate(0,.346,0),BLACK);
    body.add(new THREE.CylinderGeometry(.116,.112,.064,sides).translate(0,.554,0),BLACK);
  }
  body.add(new THREE.CylinderGeometry(0.045, 0.25, 0.16, sides).translate(0, rim + 0.08, 0), BLACK);
  glass.add(new THREE.CylinderGeometry(0.18, 0.18, 0.04, sides).translate(0, rim - 0.02, 0), LENS);
  const thin = sides === 4 ? 3 : 4;
  for (let i = 0; i < 4; i++) {
    const x = Math.cos(i * Math.PI / 2), z = Math.sin(i * Math.PI / 2);
    rod(body, new V(0.04 * x, stem-.01, 0.04 * z), new V(0.175 * x, rim - 0.03, 0.175 * z), thin);
  }
  if (colour === null) return;
  for (const y of [3.3, 4.65]) rod(body, new V(0, y, 0), new V(0.65, y, 0), thin);
  for (const angle of [0, Math.PI]) {
    body.add(new THREE.PlaneGeometry(0.55, 1.35).rotateY(angle).translate(0.355, 3.975, 0), colour);
  }
}

function curved(body: Batch, glass: Batch, height: number, sides: number) {
  // Join rings along a quarter ellipse. Each ring faces along the pole.
  const points: number[] = [], indices: number[] = [];
  const steps = sides, rise = height - 6.5;
  for (let j = -1; j <= steps; j++) {
    const a = Math.max(0, j) * Math.PI / (2 * steps);
    const x = 2.6 * (1 - Math.cos(a)), y = j < 0 ? 0 : 6.5 + rise * Math.sin(a);
    const tilt = Math.atan2(2.6 * Math.sin(a), rise * Math.cos(a));
    const r = j < 0 ? 0.09 : 0.065 - 0.015 * j / steps;
    for (let i = 0; i < sides; i++) {
      const b = 2 * Math.PI * i / sides, u = r * Math.cos(b);
      points.push(x + u * Math.cos(tilt), y - u * Math.sin(tilt), r * Math.sin(b));
      if (j < 0) continue;
      const p = j * sides + i, q = j * sides + (i + 1) % sides;
      indices.push(p, p + sides, q, q, p + sides, q + sides);
    }
  }
  const pole = new THREE.BufferGeometry().setIndex(indices);
  pole.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  body.add(pole, METAL);
  body.add(new THREE.BoxGeometry(0.6, 0.1, 0.25).translate(2.6, height, 0), METAL);
  glass.add(new THREE.BoxGeometry(0.5, 0.03, 0.2).translate(2.6, height - 0.065, 0), LENS);
}

// Waye Court uses a low pedestal, silver shaft and flared cap.
function capped(body:Batch,glass:Batch,height:number,sides:number){
  body.add(new THREE.BoxGeometry(.44,.39,.44).translate(0,.065,0),0x76736e);
  body.add(new THREE.CylinderGeometry(.063,.094,height-.51,sides).translate(0,(height-.05)/2,0),0xb4b8b6);
  const y=height-.47;
  glass.add(new THREE.CylinderGeometry(.205,.139,.39,sides).translate(0,y+.13,0),LENS);
  for(const [i,r] of [[0,.176],[1,.201],[2,.226]]){
    body.add(new THREE.CylinderGeometry(r,r,.055,sides).translate(0,y-.05+i*.17,0),0x4c5152);
  }
  body.add(new THREE.CylinderGeometry(.08,.36,.14,sides).translate(0,height-.07,0),0x4a4c4b);
}

// The wooden residential standards have a short curved arm and
// a narrow head. Both batches pivot and settle with the same pole.
function timber(body:Batch, glass:Batch, height:number, sides:number) {
  body.add(new THREE.CylinderGeometry(.085,.143,height+.25,sides).translate(0,(height-.25)/2,0),0x796950);
  const arm=(x:number,y:number,u:number,v:number)=>{
    const length=Math.hypot(u-x,v-y);
    body.add(new THREE.CylinderGeometry(.043,.043,length,sides)
      .rotateZ(Math.atan2(v-y,u-x)-Math.PI/2).translate((x+u)/2,height+(y+v)/2,0),METAL);
  };
  arm(0,-.92,.59,-.29);
  arm(.59,-.29,1.48,.08);
  arm(1.48,.08,2.64,.19);
  body.add(new THREE.BoxGeometry(.63,.13,.31).translate(2.64,height+.19,0),METAL);
  glass.add(new THREE.BoxGeometry(.53,.048,.24).translate(2.64,height+.109,0),LENS);
}

// Square aluminium posts with a short, straight outreach on residential streets.
function streetLight(body: Batch, glass: Batch, height: number, twin: boolean) {
  body.add(new THREE.BoxGeometry(.13, height, .13).translate(0, height / 2, 0), METAL);
  const reach = twin ? 2.75 : 1.95;
  body.add(new THREE.BoxGeometry(twin ? 2 * reach : reach, .1, .11)
    .translate(twin ? 0 : reach / 2, height - .055, 0), METAL);
  for (const side of twin ? [-1, 1] : [1]) {
    body.add(new THREE.BoxGeometry(.64, .14, .31).translate(side * reach, height - .1, 0), METAL);
    glass.add(new THREE.BoxGeometry(.56, .055, .26).translate(side * reach, height - .194, 0), LENS);
  }
}

// Two banks of paired floodlights on timber poles. The fixtures and
// the lit lenses turn and fall together with the original street batches.
function diamondLight(body:Batch,glass:Batch,height:number,low:boolean){
  const wood=0x86715c;
  body.add(new THREE.CylinderGeometry(.104,.166,height+.29,low?5:8)
    .translate(0,(height-.29)/2,0),wood);
  for(const lift of [-.98,-.16]){
    const y=height+lift;
    body.add(new THREE.BoxGeometry(.136,.104,1.68).translate(.084,y,0),METAL);
    for(const side of [-1,1]){
      const z=side*.536;
      body.add(new THREE.CylinderGeometry(.291,.211,.43,low?5:8)
        .rotateZ(-1.96).translate(.248,y+.088,z),BLACK);
      glass.add(new THREE.CircleGeometry(.252,low?5:8)
        .rotateY(Math.PI/2).rotateZ(-.39).translate(.456,y+.002,z),LENS);
    }
  }
}

function floodlight(body: Batch, glass: Batch, height: number, low: boolean) {
  body.add(new THREE.CylinderGeometry(.10, .20, height, low ? 4 : 6).translate(0, height / 2, 0), METAL);
  body.add(new THREE.BoxGeometry(.2, .16, 2.9).translate(0, height - .15, 0), METAL);
  for (const z of [-1.05, -.35, .35, 1.05]) {
    body.add(new THREE.BoxGeometry(.41, .56, .56).rotateZ(-.45).translate(.14, height + .21, z), BLACK);
    glass.add(new THREE.BoxGeometry(.05, .46, .46).rotateZ(-.45).translate(.35, height + .11, z), LENS);
  }
}

// Blue roadside pennants, paired overhead pedestrian signals and their push
// buttons. These share the existing pole batches, grounding and impact animation.
function pennants(body: Batch, height: number, low: boolean) {
  body.add(new THREE.CylinderGeometry(.045, .075, height, low ? 4 : 6).translate(0, height / 2, 0), BLACK);
  for (const side of [-1, 1]) {
    const offset = side * .45;
    body.add(new THREE.BoxGeometry(.64, 1.94, .035).translate(offset, height - 1.4, 0), 0x244f86);
    body.add(new THREE.BoxGeometry(.78, .055, .06).translate(side * .38, height - .39, 0), BLACK);
    if (!low) {
      body.add(new THREE.BoxGeometry(.64, .12, .045).translate(offset, height - 2.27, 0), 0xe0ba49);
      body.add(new THREE.BoxGeometry(.15, 1.05, .045).translate(offset, height - 1.31, 0), 0xdce5ea);
    }
  }
}

function pedestrianLights(body: Batch, low: boolean) {
  const beam = (x: number, y: number, w: number, h: number, angle = 0) =>
    body.add(new THREE.BoxGeometry(w, h, h).rotateZ(angle).translate(x, y, 0), METAL);
  const amber = 0xf2ac1d;
  body.add(new THREE.CylinderGeometry(.085, .14, 6.65, low ? 4 : 8).translate(0, 3.325, 0), METAL);
  body.add(new THREE.CylinderGeometry(.26, .29, .35, 6).translate(0, .175, 0), 0x918e85);
  beam(2.62, 5.78, 5.3, .12);
  beam(2.62, 6.19, 5.31, .075, -.15);
  if (!low) beam(1.7, 6.08, .62, .05, Math.PI / 2);
  body.add(new THREE.BoxGeometry(.18, .32, .17).translate(.16, 1.14, 0), amber);
  body.add(new THREE.BoxGeometry(.9, 1.07, .23).translate(5.24, 5.33, 0), amber);
  body.add(new THREE.BoxGeometry(.8, .97, .25).translate(5.24, 5.33, 0), 0x202328);
  for (const side of [-1, 1]) {
    body.add(new THREE.BoxGeometry(.32, .39, .54).translate(5.24 + .61 * side, 5.31, 0), amber);
    body.add(new THREE.CylinderGeometry(.125, .125, .6, 6).rotateX(Math.PI / 2)
      .translate(5.24 + .61 * side, 5.31, 0), 0x753c13);
  }
  // The walking silhouette faces both directions of travel.
  const white = 0xf7f8ec;
  const bar = (x: number, y: number, h: number, a: number) =>
    body.add(new THREE.BoxGeometry(.078, h, .265).rotateZ(a).translate(5.24 + x, y, 0), white);
  bar(.06, 5.60, .115, 0); bar(0, 5.35, .33, -.24);
  bar(.095, 5.14, .33, .63); bar(-.13, 5.14, .32, -.66);
  if (!low) { bar(.14, 5.4, .26, .68); bar(-.125, 5.39, .24, -.82); }
}

export class StreetLanterns {
  readonly group = new THREE.Group();
  readonly lamps: { x: number; z: number; y: number | null; postHeight?: number }[] = [];
  // Each cable range is separate from the poles that can be tipped.
  // It shares the opaque vertex buffer, including at night.
  private readonly leads: {a:number; b?:number; anchor?:[number,number];
    first:number; end:number; fraction:number[]; ya?:number; yb?:number}[] = [];

  private addLeads(data:Lamp[],village:readonly [number,number],body:Batch) {
    const add=(a:number,b?:number,anchor?:[number,number])=>{
      const source=this.lamps[a];
      const x=b===undefined ? anchor![0] : this.lamps[b].x;
      const z=b===undefined ? anchor![1] : this.lamps[b].z;
      const dx=x-source.x, dz=z-source.z, length2=dx*dx+dz*dz;
      if(length2<1 || length2>80*80)return;
      const first=body.positions.length/3, fraction:number[]=[];
      const point=(t:number)=>new V(source.x+t*dx,
        b===undefined ? 7.46-7.62*t : 7.46-3.68*t*(1-t),source.z+t*dz);
      if(b===undefined) {
        rod(body,point(0),point(.69),4);
        rod(body,point(.69),point(1),5,.032,0xe8bd31);
      }else for(let j=0;j<12;j++)rod(body,point(j/12),point((j+1)/12),3);
      const end=body.positions.length/3;
      for(let k=first;k<end;k++){
        const u=body.positions[3*k]-source.x,v=body.positions[3*k+2]-source.z;
        fraction.push(Math.min(1,Math.max(0,(u*dx+v*dz)/length2)));
      }
      this.leads.push({a,b,anchor,first,end,fraction});
    };
    for(const [i,lamp] of data.entries())if(lamp.circuit){
      if(i && data[i-1].circuit===lamp.circuit)add(i-1,i);
      if(lamp.stay)add(i,undefined,[lamp.stay[0]-village[0],village[1]-lamp.stay[1]]);
    }
    if(this.leads.length)body.place(0,0,Math.PI/2);
  }

  private groundLeads() {
    const body=this.batches[0];
    for(const lead of this.leads){
      const {a,b,anchor,first,end,fraction}=lead;
      const ya=this.lamps[a].y, yb=b===undefined
        ? this.terrain.heightAt(anchor![0],anchor![1]) : this.lamps[b].y;
      const off=ya===null || yb===null || this.fallen.has(a) || (b!==undefined && this.fallen.has(b));
      const start=off?BURIED:ya, finish=off?BURIED:yb;
      if(start===lead.ya && finish===lead.yb)continue;
      lead.ya=start;
      lead.yb=finish;
      for(let k=first;k<end;k++){
        body.position.setY(k,body.heights[k]+start+(finish-start)*fraction[k-first]);
      }
      body.position.needsUpdate=true;
      body.geometry.boundingSphere=null;
    }
  }

  private readonly fallen = new Map<number,{parts:Tipping[]; tilt:Tilt}>();
  tip(i:number, tilt?:Tilt) {
    const {x,y,z}=this.lamps[i];
    if(y===null)return;
    const parts=this.fallen.get(i)?.parts ?? this.batches.map(b=>new Tipping(b.geometry,b.ranges[i],b.ranges[i+1],x,y,z));
    for(const t of parts)t.apply(y,tilt);
    if(tilt)this.fallen.set(i,{parts,tilt});else this.fallen.delete(i);
    if(this.leads.length)this.groundLeads();
    for(const mesh of this.meshes)if(mesh instanceof THREE.InstancedMesh)mesh.boundingSphere=null;
  }
  private batches: Batch[];
  private meshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
  private nextGround = 0;

  static forArea(area: string, village: readonly [number, number], terrain: Terrain,
    modern: boolean, night: boolean, low: boolean): StreetLanterns | null {
    const lamps = areas[area];
    if (!modern || !Array.isArray(lamps) || !lamps.length) return null;
    return new StreetLanterns(lamps, village, terrain, night, low);
  }

  /** Independently ground and cull the clusters on outlying streets. */
  static clusters(data: Lamp[], village: readonly [number, number], terrain: Terrain, night: boolean, low: boolean) {
    const cells = new Map<string, Lamp[]>();
    for (const lamp of data) {
      // Connected timber lights must see one another fall, even at a cell boundary.
      const key = lamp.circuit ? 'lighting/' + lamp.circuit
        : Math.floor(lamp.east / 512) + ',' + Math.floor(lamp.north / 512);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(lamp);
    }
    return [...cells.values()].map(list => new StreetLanterns(list, village, terrain, night, low));
  }

  private constructor(data: Lamp[], village: readonly [number, number], private terrain: Terrain,
    night: boolean, low: boolean) {
    const body = new Batch(), glass = night ? new Batch() : body;
    this.batches = night ? [body, glass] : [body];
    const sides = low ? 4 : 8;
    data.forEach((lamp, i) => {
      const x = lamp.east - village[0], z = village[1] - lamp.north;
      // The low capped posts and timber standards have measured shaft heights.
      const postHeight=lamp.kind==='capped' || lamp.kind==='timber' || lamp.kind==='diamond' ? lamp.height : undefined;
      this.lamps.push({ x, z, y: null, postHeight });
      if (lamp.kind === 'straight' || lamp.kind === 'twin') streetLight(body, glass, lamp.height, lamp.kind === 'twin');
      else if (lamp.kind === 'capped') capped(body, glass, lamp.height, sides);
      else if (lamp.kind === 'timber') timber(body, glass, lamp.height, sides);
      else if (lamp.kind === 'plain-lantern') lantern(body, glass, lamp.height, null, sides);
      else if (lamp.kind === 'crossing') pedestrianLights(body, low);
      else if (lamp.kind === 'pennants') pennants(body, lamp.height, low);
      else if (lamp.kind === 'diamond') diamondLight(body,glass,lamp.height,low);
      else if (lamp.kind === 'field') floodlight(body, glass, lamp.height, low);
      else if (lamp.kind === 'curved') curved(body, glass, lamp.height, sides);
      else lantern(body, glass, lamp.height, BANNERS[i % 4], sides);
      for (const batch of this.batches) batch.place(x, z, THREE.MathUtils.degToRad(lamp.road));
    });
    if(data.some(l=>l.circuit))this.addLeads(data,village,body);
    this.meshes = [body.finish(new THREE.MeshLambertMaterial({ vertexColors: true }))];
    if (night) {
      // One coloured instance: the traffic lights draw this way, so both share one shader program.
      const lens = glass.finish(untoned(new THREE.MeshBasicMaterial({ toneMapped: false })));
      const lit = new THREE.InstancedMesh(lens.geometry, lens.material, 1);
      lit.setMatrixAt(0, new THREE.Matrix4());
      lit.setColorAt(0, new THREE.Color(0xffe2b0));
      this.meshes.push(lit);
    }
    this.group.add(...this.meshes);
    this.group.visible = false;
  }

  update(camera: THREE.Vector3): void {
    const now = performance.now(), tick = now >= this.nextGround;
    if (tick) this.nextGround = now + 500;
    let visible = false, changed = false;
    for (let i = 0; i < this.lamps.length; i++) {
      const lamp = this.lamps[i];
      const d2 = (camera.x - lamp.x) ** 2 + (camera.z - lamp.z) ** 2;
      if (tick && d2 <= 800 ** 2) {
        const y = this.terrain.heightAt(lamp.x, lamp.z);
        if (y !== null && y !== lamp.y) {
          lamp.y = y;
          changed = true;
          for (const batch of this.batches) batch.ground(i, y);
          const fallen=this.fallen.get(i); if(fallen)this.tip(i,fallen.tilt);
        }
      }
      if (lamp.y !== null && d2 <= 700 ** 2) visible = true;
    }
    if(tick && visible && this.leads.length)this.groundLeads();
    this.group.visible = visible;
    if (changed) {
      for (const batch of this.batches) {
        batch.position.needsUpdate = true;
        batch.geometry.computeBoundingSphere();
      }
      // An instanced mesh keeps a sphere of its own, and the renderer culls by that one.
      for (const mesh of this.meshes) if (mesh instanceof THREE.InstancedMesh) mesh.computeBoundingSphere();
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.clear();
  }
}
