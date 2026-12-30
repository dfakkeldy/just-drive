/** Optional class-only NSTDB designated-area layer. No class request or texture on the default path.
 * Classes: 0 unknown, 1 hard paved (asphalt), 2 owner-observed gravel lot. The atlas is RG8: red is asphalt, green
 * is gravel, with fractional coverage along surveyed drives. Owner stall rows (painted
 * lines on an asphalt lot) come in the index, in EPSG:2961 metres; the nearest few go to the ground shader as uniforms. */
import * as THREE from 'three';
import { readFile } from './store';
import { pavedGroundShader, pavedGrassShader, STALL_ROWS } from './paved-shader';
const SIDE=128, SIZE=256, RADIUS=2, ACROSS=RADIUS*2+1, PIXELS=SIDE*ACROSS;
/** A stall row: front (aisle) line e0,n0 -> e1,n1; stalls reach `depth` metres to its left, one line every `spacing`. */
export type StallRow=[e0:number,n0:number,e1:number,n1:number,depth:number,spacing:number];
interface Index {source?:string;version:number;area:string;epsg:number;origin:[number,number];tileMetres:number;resolution:number;side:number;classes:Record<string,string>;tiles:string[];railTiles?:string[];stalls?:StallRow[]}
interface Entry {i:number;j:number;name:string;data:Uint8Array|null;loading:boolean;failed:boolean;attempts:number;retryAt:number}
export function classTile(buffer:ArrayBuffer):Uint8Array {
  const data=new Uint8Array(buffer);
  if(data.length!==SIDE*SIDE||data.some(v=>v>2))throw Error('Invalid paved class tile');
  return data;
}
/** Local lot corrections in map metres, in drawing order. Zero reopens a patch of grass. */
export type LotPaint = { surface: 0 | 1 | 2; ring: [number, number][]; driveway?: true };

// Keep the installed two-metre grid for driving, planting and cache keys.
// For narrow drives only, sample the sixteen subcells into the same RG8
// texture. Paint in order, so two halves of the same apron have no seam.
type Cover = { hard:number; gravel:number; base:number };
type EdgeTiles = Map<string, Map<number,Cover>>;

function inside(ring: LotPaint['ring'], e: number, n: number) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if ((ay > n) !== (by > n) && e < ax + (n - ay) * (bx - ax) / (by - ay)) hit = !hit;
  }
  return hit;
}
// Intersect the polygon with four half-metre scan lines per row.
// For each pair of crossings fill the sample centres in [left,right).
function masks(ring:LotPaint['ring'],west:number,north:number, cells:Uint16Array, cuts:number[]) {
  cells.fill(0);
  for(let row=0;row<4;row++){
    const y=north-row*.5-.25;
    cuts.length=0;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [a,u]=ring[j],[b,v]=ring[i];
      if((v>y)!==(u>y))cuts.push(Math.ceil((a+(y-u)*(b-a)/(v-u)-west)*2-.5));
    }
    if(cuts.length>1)cuts.sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i+=2){
      const from=Math.max(0,cuts[i-1]),to=Math.min(cuts[i],cells.length*4);
      for(let k=from;k<to;k++)cells[k>>2]|=1<<(4*row+(k&3));
    }
  }
}

function count(bits:number) {
  let n=0;
  for (let b=bits&65535;b;b&=b-1)n++;
  return n;
}

function lotEdits([west, north]: [number, number], lots: readonly LotPaint[], edges: EdgeTiles) {
  const tiles = new Map<string, Map<number, number>>();
  for (const { surface, ring, driveway } of lots) {
    const cols = ring.map(([x]) => Math.floor((x - west) / 2));
    const rows = ring.map(([, y]) => Math.floor((north - y) / 2));
    const x0 = Math.max(0, Math.min(...cols)), x1 = Math.max(...cols);
    const y0 = Math.max(0, Math.min(...rows)), y1 = Math.max(...rows);
    const cells=driveway && surface && x1>=x0 ? new Uint16Array(x1-x0+1) : undefined;
    const cuts:number[]=[];
    for (let row = y0; row <= y1; row++) {
      if(cells)masks(ring,west+2*x0,north-2*row,cells,cuts);
      for (let col = x0; col <= x1; col++) {
        const e = west + col * 2 + 1, n = north - row * 2 - 1;
        const hit=inside(ring,e,n);
        const stamp=cells?.[col-x0]??0;
        if (!hit && !stamp) continue;
        const key = `${Math.floor(col / SIDE)}_${Math.floor(row / SIDE)}.r8`;
        const cell=(row % SIDE) * SIDE + col % SIDE;
        if (!tiles.has(key)) tiles.set(key, new Map());
        const tile=tiles.get(key)!;
        if (stamp && (stamp!==65535 || !hit)) {
          if (!edges.has(key))edges.set(key,new Map());
          const samples=edges.get(key)!;
          const c=samples.get(cell) ?? {hard:0,gravel:0,base:tile.get(cell)??-1};
          c.hard=(c.hard&~stamp)|(surface===1 ? stamp : 0);
          c.gravel=(c.gravel&~stamp)|(surface===2 ? stamp : 0);
          samples.set(cell,c);
        } else if (hit)edges.get(key)?.delete(cell);
        if (hit)tile.set(cell,surface);
      }
    }
  }
  return tiles;
}

export class Paved {
  /** The live car, including while a free camera pauses vehicle physics. */
  car: {x:number;z:number} | null = null;
  readonly texture:THREE.DataTexture;
  readonly uniforms:Record<string,THREE.IUniform>;
  streetFinish?: { applyGround(material:THREE.ShaderMaterial):void };
  applyGround(material:THREE.ShaderMaterial):void {
    material.fragmentShader=pavedGroundShader(material.fragmentShader);Object.assign(material.uniforms,this.uniforms);
    this.streetFinish?.applyGround(material);
  }
  applyGrass(material:THREE.ShaderMaterial):void {
    material.vertexShader=pavedGrassShader(material.vertexShader);Object.assign(material.uniforms,this.uniforms);
  }
  private readonly pixels=new Uint8Array(PIXELS*PIXELS*2);
  private readonly pendingTiles=new Uint8Array(ACROSS*ACROSS);
  private readonly stallA=Array.from({length:STALL_ROWS},()=>new THREE.Vector4());
  private readonly stallB=Array.from({length:STALL_ROWS},()=>new THREE.Vector4());
  private readonly stallCount={value:0};
  /** Stall rows in world metres: front origin x,z, unit direction x,z; length, depth, spacing. */
  private readonly stalls:{x:number;z:number;dx:number;dz:number;len:number;depth:number;spacing:number}[];
  private readonly rect=new THREE.Vector4(0,0,0,0);
  private readonly carPosition=new THREE.Vector2();
  private nextRetry=Infinity;
  private readonly names:Set<string>;
  private readonly edges: EdgeTiles=new Map();
  private readonly backing=new WeakMap<Uint8Array,Uint8Array>();
  private readonly edits: ReturnType<typeof lotEdits>;
  private readonly local = new Map<string, Uint8Array>();
  private readonly entries=new Map<string,Entry>();
  private contactI=Infinity;
  private contactJ=Infinity;
  private left=NaN;private top=NaN;private active=0;private waiting=0;
  private readonly vx:number;private readonly vy:number;
  constructor(private readonly index:Index,private readonly base:string,village:readonly [number,number],private readonly now:()=>number=()=>performance.now(),lots: readonly LotPaint[] = []) {
    if(index.version!==1||!['mabou','judique','porthood','glencoe','westbay','pointtupper','cansocauseway'].includes(index.area)||index.epsg!==2961||index.tileMetres!==SIZE||index.resolution!==2||index.side!==SIDE||
       index.origin.length!==2||!index.origin.every(Number.isFinite)||![...index.tiles,...(index.railTiles??[])].every(n=>/^\d+_\d+\.r8$/.test(n))||
       !(index.stalls??[]).every(r=>r.length===6&&r.every(Number.isFinite)&&r[4]>0&&r[5]>0))throw Error('Invalid paved index');
    this.vx=village[0];this.vy=village[1];this.names=new Set(index.tiles);
    this.edits = lotEdits(index.origin, lots, this.edges);
    // A surveyed drive may be the first feature on this tile. It needs no fetch.
    for (const name of this.edits.keys()) if (!this.names.has(name)) {
      this.local.set(name, this.correct(new Uint8Array(SIDE * SIDE), name));
      // A tip may shade a neighbouring tile without any centre hits.
      // Draw that sliver while leaving the class and tree index unchanged.
      if(this.edits.get(name)!.size)this.names.add(name);
    }
    this.stalls=(index.stalls??[]).map(([e0,n0,e1,n1,depth,spacing])=>{
      const len=Math.hypot(e1-e0,n1-n0);
      return {x:e0-this.vx,z:this.vy-n0,dx:(e1-e0)/len,dz:-(n1-n0)/len,len,depth,spacing};
    });
    this.texture=new THREE.DataTexture(this.pixels,PIXELS,PIXELS,THREE.RGFormat,THREE.UnsignedByteType);
    this.texture.internalFormat='RG8';this.texture.magFilter=this.texture.minFilter=THREE.LinearFilter;
    this.texture.generateMipmaps=false;this.texture.flipY=false;this.texture.unpackAlignment=1;this.texture.needsUpdate=true;
    this.uniforms={tPaved:{value:this.texture},pavedRect:{value:this.rect},pavedCar:{value:this.carPosition},
      pavedStallA:{value:this.stallA},pavedStallB:{value:this.stallB},pavedStallCount:this.stallCount};
  }
  private correct(data: Uint8Array, name: string): Uint8Array {
    // Keep the uncovered class with these bytes. A separate tree read
    // or a reload after eviction must never change another tile's edges.
    const samples=this.edges.get(name);
    if(samples?.size){
      const saved=new Uint8Array(samples.size);
      let k=0;
      samples.forEach(({base},cell)=>{ saved[k++]=base<0 ? data[cell] : base; });
      this.backing.set(data,saved);
    }
    this.edits.get(name)?.forEach((surface, cell) => { data[cell] = surface; });
    return data;
  }
  /** Class bytes are shared with tree planting. No extra draw or GPU texture.
   * A failed class read holds planting in the tree loader's bounded retry path. */
  async treeMask(key:string):Promise<Uint8Array|null> {
    const name=key+'.r8';
    if(!this.names.has(name))return null;
    const cached=this.entries.get(name)?.data??this.local.get(name);if(cached)return cached;
    return this.correct(classTile(await (await readFile(this.base,`paved/${name}`)).arrayBuffer()),name);
  }
  /** Mapped lot class at world metres: -1 mapped tile not yet loaded, 0 empty, 1 hard paved (asphalt), 2 gravel lot. */
  lotClassAt(x: number, z: number): number {
    if (!Number.isNaN(this.left)) {
      const px = Math.floor((x - this.rect.x) / this.index.resolution);
      const py = Math.floor((z - this.rect.y) / this.index.resolution);
      if (px >= 0 && px < PIXELS && py >= 0 && py < PIXELS) {
        if (this.pendingTiles[(py >> 7) * ACROSS + (px >> 7)]) return -1;
        const k = (py * PIXELS + px) * 2;
        return this.pixels[k]>=128 ? 1 : this.pixels[k + 1]>=128 ? 2 : 0;
      }
    }
    const i = Math.floor((x + this.vx - this.index.origin[0]) / SIZE);
    const j = Math.floor((this.index.origin[1] - this.vy + z) / SIZE);
    const name=`${i}_${j}.r8`;
    // A free view may be in another part of town. Vehicle contact
    // still reads the corrected cell at the parked car's tyres.
    const tile=this.entries.get(name)?.data;
    if(tile){
      const col=Math.floor((x+this.vx-this.index.origin[0])/this.index.resolution)-i*SIDE;
      const row=Math.floor((this.index.origin[1]-this.vy + z)/this.index.resolution)-j*SIDE;
      return tile[row*SIDE+col];
    }
    return this.names.has(name) ? -1 : 0;
  }
  /** World-space origin and cell size (metres) of the lot grid, available before and after update(). */
  lotGrid(): { ox: number; oz: number; step: number } {
    return {
      ox: Number.isNaN(this.left) ? this.index.origin[0] - this.vx : this.rect.x,
      oz: Number.isNaN(this.left) ? this.vy - this.index.origin[1] : this.rect.y,
      step: this.index.resolution,
    };
  }
  get pending():number { return this.waiting; }
  private countWaiting():void {
    this.waiting=0;for(const e of this.entries.values())if(!e.data&&!e.failed)this.waiting++;
  }
  private visible(i:number,j:number) {
    return i>=this.left && i<this.left+ACROSS && j>=this.top && j<this.top+ACROSS;
  }
  private tile(i:number,j:number) {
    const name=`${i}_${j}.r8`;
    if(!this.names.has(name) && !this.local.has(name))return;
    let e=this.entries.get(name);
    if(!e){
      e={i,j,name,data:this.local.get(name)??null,loading:false,failed:false,attempts:0,retryAt:0};
      this.entries.set(name,e);
    }
    return e;
  }
  /** Rebuild only when either window crosses a 256 m boundary. */
  update(x:number,z:number,keepContact=false):void {
    this.carPosition.set(x,z);
    if(this.nextRetry<=this.now()){this.nextRetry=Infinity;this.pump();}
    const left=Math.floor((x+this.vx-this.index.origin[0])/SIZE)-RADIUS;
    const top=Math.floor((this.index.origin[1]-this.vy+z)/SIZE)-RADIUS;
    const car=keepContact ? this.car : null;
    const ci=car ? Math.floor((car.x+this.vx-this.index.origin[0])/SIZE) : Infinity;
    const cj=car ? Math.floor((this.index.origin[1]-this.vy+car.z)/SIZE) : Infinity;
    if(left===this.left && top===this.top && ci===this.contactI && cj===this.contactJ)return;
    this.contactI=ci;
    this.contactJ=cj;
    this.left=left;this.top=top;
    this.rect.set(this.index.origin[0]+left*SIZE-this.vx,this.vy-this.index.origin[1]+top*SIZE,SIZE*ACROSS,SIZE*ACROSS);
    this.pixels.fill(0);
    this.pendingTiles.fill(0);
    this.pickStalls(x,z);
    for(const [key,e] of this.entries){
      if(!this.visible(e.i,e.j) && (Math.abs(e.i-ci)>1 || Math.abs(e.j-cj)>1))this.entries.delete(key);
    }
    // The car can straddle a tile corner. Keep its tile and neighbours
    // on the CPU, including for a cold start far from the camera.
    if(car)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)this.tile(ci+i,cj+j);
    for(let j=top;j<top+ACROSS;j++)for(let i=left;i<left+ACROSS;i++){
      const e=this.tile(i,j);
      if(!e)continue;
      if(e.data)this.copy(e);
      else this.pendingTiles[(j-top)*ACROSS+(i-left)]=1;
    }
    this.texture.needsUpdate=true;this.countWaiting();this.pump();
  }
  /** The rows nearest the car (by their middle), refreshed when the car crosses a 256 m cell. */
  private pickStalls(x:number,z:number):void {
    const near=this.stalls.map(s=>({s,d:Math.hypot(s.x+s.dx*s.len/2-x,s.z+s.dz*s.len/2-z)})).filter(r=>r.d<SIZE*RADIUS).sort((a,b)=>a.d-b.d).slice(0,STALL_ROWS);
    near.forEach(({s},k)=>{this.stallA[k].set(s.x,s.z,s.dx,s.dz);this.stallB[k].set(s.len,s.depth,s.spacing,0);});
    this.stallCount.value=near.length;
  }
  private copy(e:Entry):void {
    const col=(e.i-this.left)*SIDE,row=(e.j-this.top)*SIDE;
    // Expand classes to the full normalized range before hardware filtering: red asphalt, green gravel.
    // Filtering byte values 0/1 loses fractional edge precision on Metal.
    for(let r=0;r<SIDE;r++)for(let c=0;c<SIDE;c++){
      const v=e.data![r*SIDE+c],k=((row+r)*PIXELS+col+c)*2;
      this.pixels[k]=v===1?255:0;this.pixels[k+1]=v===2?255:0;
    }
    const saved=this.backing.get(e.data!);
    if(!saved)return;
    let slot=0;
    this.edges.get(e.name)!.forEach(({hard,gravel},cell)=>{
      const base=saved[slot++];
      const other=65535^(hard|gravel), kind=e.data![cell];
      // Keep the centre class at half coverage, even at a narrow tip.
      const byte=(bits:number,id:number)=>{
        const a=Math.round(255*count(bits|(base===id ? other : 0))/16);
        return kind===id ? Math.max(a,128) : Math.min(a,127);
      };
      const k=((row+(cell>>7))*PIXELS+col+(cell&127))*2;
      const r=byte(hard,1),g=byte(gravel,2);
      this.pixels[k]=Math.min(r,(kind===0 ? 127 : 255)-g);
      this.pixels[k+1]=g;
    });
  }
  private pump():void {
    for(const e of this.entries.values()){
      if(this.active>=4)return;
      if(e.data||e.loading)continue;
      if(e.failed&&e.retryAt>this.now()){this.nextRetry=Math.min(this.nextRetry,e.retryAt);continue;}
      e.failed=false;
      e.loading=true;this.active++;this.countWaiting();
      void readFile(this.base,`paved/${e.name}`).then(blob=>blob.arrayBuffer()).then(buffer=>{
        if(this.entries.get(e.name)!==e)return;
        e.data=this.correct(classTile(buffer),e.name);
        if(!this.visible(e.i,e.j))return;
        this.copy(e);
        this.pendingTiles[(e.j-this.top)*ACROSS+(e.i-this.left)]=0;
        this.texture.needsUpdate=true;
      }).catch(error=>{if(this.entries.get(e.name)!==e)return;e.failed=true;e.loading=false;e.attempts++;e.retryAt=this.now()+Math.min(30000,1000*2**(e.attempts-1));this.nextRetry=Math.min(this.nextRetry,e.retryAt);console.warn('Paved tile unavailable; will retry',e.name,error);}).finally(()=>{this.active--;this.countWaiting();this.pump();});
    }
  }
}
/** `indexRead` is the index read main.ts started beside the other boot reads; without it, the index is read here. */
export async function loadPaved(base:string,village:readonly [number,number],area:string,indexRead?:Promise<Blob>,lots?: readonly LotPaint[]):Promise<Paved> {
  const index=JSON.parse(await (await (indexRead??readFile(base,'paved/index.json'))).text()) as Index;
  if(index.area!==area||index.source!=='nstdb-designated-open-v1')throw Error('Paved source/area mismatch');
  return new Paved(index,base,village,undefined,lots);
}
