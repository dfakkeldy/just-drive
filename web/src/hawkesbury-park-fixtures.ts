import { Destructible } from './areas/destructible';
import * as THREE from 'three';
import { pushOut, type Pushable, type Solid } from './parked';
import { strips } from './site-solids';
import type { Terrain } from './terrain';
import type { Point } from './hawkesbury-survey';

const white=0xe7e7d6, silver=0x989b97, green=0x367f45, blue=0x315897, dark=0x34413c;
const V=THREE.Vector3;
const lerp = (a:Point,b:Point,t:number):Point => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const distance = (a:Point,b:Point) => Math.hypot(b[0]-a[0],b[1]-a[1]);
type Frame = (x: number, z: number) => Point;
type Ground = Pick<Terrain,'heightAt'>;
type Builder = (ground: (p:Point,h:number)=>THREE.Vector3, batch: ParkBatch) => void;

/** One opaque draw for the fixtures and one cutout for the netting. */
class ParkBatch {
  private vertices: number[]=[];
  private colours: number[]=[];
  private netting: number[]=[];
  private uv: number[]=[];
  private add(geo:THREE.BufferGeometry, tint:number) {
    const colour=new THREE.Color(tint), pos=geo.getAttribute('position'), ix=geo.index;
    for(let i=0;i<(ix?.count??pos.count);i++){
      const j=ix?ix.getX(i):i;
      this.vertices.push(pos.getX(j),pos.getY(j),pos.getZ(j));
      this.colours.push(colour.r,colour.g,colour.b);
    }
    geo.dispose();
  }
  pole(a:THREE.Vector3,b:THREE.Vector3,r:number,tint:number,sides:number,top=r) {
    const axis=b.clone().sub(a), length=axis.length();
    if (length<.0001) return;
    const centre=a.clone().lerp(b,.5);
    const q=new THREE.Quaternion().setFromUnitVectors(new V(0,1,0),axis.divideScalar(length));
    const shape=new THREE.CylinderGeometry(top,r,length,sides,1,true).applyQuaternion(q);
    this.add(shape.translate(centre.x,centre.y,centre.z),tint);
  }
  box(c:THREE.Vector3,w:number,h:number,d:number,bearing:number,tint:number) {
    this.add(new THREE.BoxGeometry(w,h,d).rotateY(bearing).translate(c.x,c.y,c.z),tint);
  }
  slope(c:THREE.Vector3,w:number,d:number,yaw:number,tilt:number,tint:number) {
    this.add(new THREE.BoxGeometry(w,.12,d).rotateX(tilt).rotateY(yaw).translate(c.x,c.y,c.z),tint);
  }
  ball(c:THREE.Vector3,r:number,tint:number) {
    this.add(new THREE.SphereGeometry(r,8,5).translate(c.x,c.y,c.z),tint);
  }
  mesh(a:THREE.Vector3,b:THREE.Vector3,h:number) {
    const u=a.distanceTo(b)*5.8,v=h*5.8;
    for(const [p,y] of [[a,0],[b,0],[b,h],[b,h],[a,h],[a,0]] as const) {
      this.netting.push(p.x,p.y+y,p.z);
      this.uv.push(p===a?0:u,y===0?0:v);
    }
  }
  get bodyCount() {return this.vertices.length/3;}
  get wireCount() {return this.netting.length/3;}
  finish() {
    const geo=new THREE.BufferGeometry(), cloth=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.vertices,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colours,3));
    geo.computeVertexNormals();
    cloth.setAttribute('position',new THREE.Float32BufferAttribute(this.netting,3));
    cloth.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    return [geo,cloth] as const;
  }
}

export class ParkFixtures {
  readonly group=new THREE.Group();
  private pieces: Builder[]=[];
  private probes: Point[]=[];
  private solids: Solid[]=[];
  private contacts: Solid[]=[];
  private kind='playset';
  private sections: {target:Destructible; probes: Point[]; pieces: Builder[]; solids: Solid[]; heights: number[]}[]=[];
  private next=0;
  private meshFence?: THREE.Mesh;
  constructor(private village: readonly [number,number], private low:boolean, private location:'park'|'island'|'ridge'='park') {
    this.group.name=location==='ridge'?'Pine Ridge ball field':location==='island'?'Gillis Crescent':'Community Park';
    this.group.visible=false;
  }
  /** A fence line or a piece of equipment loads with its own contact boxes.
   * Missing ground in a distant tile cannot hold up the near side of the park. */
  private finishSection(nextKind='fixture') {
    const kind=this.kind;
    this.kind=nextKind;
    if (!this.pieces.length) return;
    const target=new Destructible(kind).bind(this.solids);
    this.sections.push({target,probes:this.probes,pieces:this.pieces,solids:this.solids,heights:[]});
    this.probes=[];this.pieces=[];this.solids=[];
  }
  resolveSolids(car: Pushable) {
    const e=car.x+this.village[0], n=this.village[1]-car.z;
    if(this.location==='ridge'){
      if(Math.hypot(e-628273,n-5053286)<86)pushOut(car,this.contacts,true);
      return;
    }
    if(this.location==='island' ? Math.hypot(e-629095,n-5052190)<62 :
      Math.abs(e-628710)<211 && Math.abs(n-5052919)<143) pushOut(car,this.contacts);
  }
  private solid(a:Point,b:Point,thickness=.072) {
    const [e,n]=lerp(a,b,.5);
    const box = { x: e - this.village[0], z: this.village[1] - n, half: distance(a,b) * .5,
      halfWidth: thickness, heading: Math.atan2(b[0] - a[0], b[1] - a[1]) };
    // Wide rotated shelters need the same corner coverage as the main lots.
    if (thickness > .4 && box.half > 0) this.solids.push(...strips(box));
    else this.solids.push(box);
  }
  openGateLeaf(hinge:Point,rest:Point) {
    this.finishSection('gate');
    this.probes.push(hinge,rest);
    this.solid(hinge,rest,.086);
    this.pieces.push((at,shape)=>{
      // Each frame rests on a short keeper at the end away from the hinge.
      const rail=(start:number,y:number,end:number,h:number,thick=.034)=>{
        shape.pole(at(hinge,y).lerp(at(rest,y),start),at(hinge,h).lerp(at(rest,h),end),thick,white,5);
      };
      shape.box(at(hinge,.46),.16,1.4,.16,0,white);
      shape.box(at(hinge,1.17),.17,.04,.17,0,silver);
      shape.box(at(rest,.18),.13,.68,.13,0,silver);
      for(const h of [.45,.98])rail(0,h,1,h);
      for(let i=0;i<4;i++)rail(i/4,i%2?.45:.98,(i+1)/4,i%2?.98:.45,.024);
      rail(1,.45,1,1.2);rail(1,1.2,.8,1.2);rail(.8,1.2,.8,.98);
    });
    this.finishSection();
  }
  fence(a:Point,b:Point,h:number,spacing:number,tint:number,rail=tint) {
    this.finishSection('fence');
    const count=Math.ceil(distance(a,b)/spacing);
    this.solid(a,b);
    for(let i=0;i<=count;i++){
      const p=lerp(a,b,i/count);
      const q=this.probes.at(-1);
      this.probes.push(p);
      this.pieces.push((at,shape)=>{
        shape.pole(at(p,-.13),at(p,h+.06),.052,tint,this.low?4:6);
        if(!q)return;
        shape.pole(at(q,h),at(p,h),rail===tint ? .04 : .064,rail,4);
        shape.mesh(at(q,.035),at(p,.035),h-.035);
      });
    }
  }
  enclose(rect:Point[],height:number,entrance:number) {
    for(let i=0;i<rect.length;i++) {
      const a=rect[i], b=rect[(i+1)%rect.length];
      if (i!==entrance) { this.fence(a,b,height,4.1,silver); continue; }
      const gap=2.25/distance(a,b);
      this.fence(a,lerp(a,b,.5-gap),height,4.1,silver);
      this.fence(lerp(a,b,.5+gap),b,height,4.1,silver);
    }
  }
  net(a:Point,b:Point,h:number) {
    this.fence(a,b,h,14,dark);
    this.pieces.push((at,shape)=>shape.pole(at(a,h+.02),at(b,h+.02),.039,white,5));
  }
  hoop(base:Point,end:Point) {
    this.finishSection('hoop');
    this.probes.push(base);
    const bearing=Math.atan2(end[1]-base[1],end[0]-base[0])+Math.PI/2;
    this.solid(lerp(base,end,-.08),lerp(base,end,.08),.13);
    this.pieces.push((at,shape)=>{
      const floor=at(base,0).y, p=at(end,0);p.y=floor+3.44;
      shape.pole(at(base,-.1),at(base,3.67),.094,dark,6);
      shape.pole(at(base,3.52),p,.079,dark,6);
      if(this.location==='island') {
        shape.box(at(base,.096),.72,.216,1.07,.28,0x292a30);
        shape.box(p,1.23,.71,.093,bearing,blue);
        shape.box(p,1.07,.54,.104,bearing,white);
        shape.box(p,.99,.45,.12,bearing,0x304058);
      } else shape.box(p,1.82,1.04,.105,bearing,white);
      const centre=at(lerp(base,end,1.17),0);centre.y=floor+3.05;
      const edge=(t:number)=>new V(centre.x+.23*Math.cos(t),centre.y,centre.z+.23*Math.sin(t));
      for(let i=0;i<10;i++)shape.pole(edge(i*Math.PI/5),edge((i+1)*Math.PI/5),.022,0xcb5938,4);
    });
  }
  goal(outer:Point,inner:Point) {
    const w=3.66/distance(outer,inner), x=(inner[1]-outer[1])*w, y=(outer[0]-inner[0])*w;
    const a:Point=[inner[0]-x,inner[1]-y],b:Point=[inner[0]+x,inner[1]+y];
    const c:Point=[outer[0]-x*.97,outer[1]-y*.97],d:Point=[outer[0]+x*.97,outer[1]+y*.97];
    this.finishSection('goal');
    this.probes.push(a,b,c,d);
    this.solid(a,c);this.solid(b,d);this.solid(c,d);
    this.pieces.push((at,shape)=>{
      for(const [p,q]of [[a,c],[b,d]]) {
        shape.pole(at(p,-.09),at(p,2.44),.063,white,6);
        shape.pole(at(q,.07),at(p,2.44),.041,white,4);
      }
      shape.pole(at(a,2.44),at(b,2.44),.062,white,6);
      shape.mesh(at(c,0),at(d,0),2.17);
    });
  }
  ballField(ring:Point[]) {
    // Two openings flank the backstop. The approach from the park is on the west.
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      const backstop=i===7||i===8;
      this.fence(i===0?lerp(a,b,.19):a,i===6?lerp(a,b,.94):b,
        backstop ? 5.3 : 1.81,4.9,silver,backstop ? dark : 0xddc24b);
    }
    this.finishSection();
    const bases: Point[]=[[628728.22,5052839.24],[628736.65,5052865.14],
      [628712.21,5052869.5],[628704.72,5052846.1]];
    const plate:Point=[628720.53,5052853.59];
    this.probes.push(plate);
    this.pieces.push((at,s)=>s.box(at(plate,.025),.61,.064,.151,.49,white));
    for(const p of bases){
      this.probes.push(p);
      this.pieces.push((at,s)=>s.box(at(p,.041),.46,.091,.46,.27,white));
    }
  }
  splash(f:(x:number,z:number)=>Point) {
    // Use the same local axes as the concrete pad. The short nozzles,
    // two leaves, tipping buckets and high spray heads are distinct fixtures.
    type Head='frog'|'jet'|'rabbit'|'bird'|'leaf'|'bell'|'bucket';
    const sprays: [number,number,number,number,Head][]=[
      [-2.71,-2.32,2.03,green,'bucket'],[.4,-5.92,2.86,blue,'rabbit'],
      [-8,.43,2.49,green,'leaf'],[-7.13,-.67,2.34,green,'leaf'],[-5.12,-5.49,2.59,green,'bell'],
      [-6.61,-4.12,1.51,blue,'jet'],[3.62,2.51,.995,green,'frog'],[-.25,2.94,.58,blue,'rabbit'],
      [-4.04,1.32,.79,0xc77b32,'bird'],[.22,-.49,.68,blue,'jet'],
      [4.61,-3.15,1.12,green,'jet'],[5.17,.06,1.12,green,'jet'],[6.64,3.18,1.1,blue,'jet'],
    ];
    for(const [x,z,h,tint,head] of sprays){
      this.finishSection('sprayer');
      const p=f(x,z);
      this.probes.push(p);
      this.solid(f(x-.142,z),f(x+.142,z),.14);
      this.pieces.push((at,s)=>{
        s.pole(at(p,-.18),at(p,.14),.225,blue,9,.136);
        s.pole(at(p,.12),at(p,h),.081,tint,8,.069);
        const tip=at(p,h);
        const fromTip=(u:number,v:number,w:number)=>tip.clone().add(new V(u,v,w));
        if(head==='jet'){
          s.ball(tip,.095,tint===blue?blue:0xdcc148);return;
        }
        if(head==='frog'||head==='bird'||head==='rabbit'){
          s.ball(tip,.221,tint);
          if(head==='frog')s.pole(fromTip(0,-.03,0),fromTip(0,.07,0),.33,tint,12,.28);
          for(const side of [-1,1]){
            if(head==='rabbit'&&h>1)s.pole(fromTip(.08*side,.09,0),fromTip(.11*side,.37,0),.04,tint,6);
            const eye=fromTip(.112*side,.176,.068);
            if(head==='frog')s.ball(eye,.082,green);
            s.ball(eye.clone().add(new V(0,0,.05)),.054,dark);
          }
          if(head==='bird')s.pole(tip,fromTip(.46,.16,0),.151,0xf0b045,8,.038);
          return;
        }
        const splits=head==='bucket'?2:1;
        for(let arm=0;arm<splits;arm++) {
          const a=head==='leaf'?(z<0?0:Math.PI):arm*Math.PI+1.13;
          const delta=(v:number,y:number)=>fromTip(v*Math.cos(a),y,v*Math.sin(a));
          let from=tip;
          for(let i=1;i<=7;i++){
            const t=i*(head==='leaf'?1.94:2.85)/7;
            const to=delta((1-Math.cos(t))*.67,Math.sin(t)*1.09);
            s.pole(from,to,.054,tint,5);from=to;
          }
          if(head==='leaf')s.pole(from,delta(1.41,1.12),.18,0x6a9431,6,.025);
          if(head==='bell')s.pole(from.clone().add(new V(0,-.31,0)),from,.35,0xe0a23d,8,.072);
          if(head==='bucket'){
            s.box(from,.52,.51,.47,.62,0xb63531);
            s.pole(from,from.clone().add(new V(0,-.69,0)),.031,dark,4);
            s.ball(from.clone().add(new V(0,-.72,0)),.087,0xe39f31);
          }
        }
      });
    }
    for(const [x,z,back] of [[-.4,9,1],[5.9,8.2,0],[-5.51,8.31,0],[-9.8,5.74,1],[-11.72,-1.69,1]]){
      this.finishSection('bench');
      const p=f(x,z);
      const t=Math.atan2(z/8.47,x/11.8);
      const atSeat=(u:number,v:number)=>f(x+u*Math.sin(t)+v*Math.cos(t),z-u*Math.cos(t)+v*Math.sin(t));
      const a=atSeat(-1,0),b=atSeat(1,0);
      this.probes.push(p,a,b);
      this.solid(a,b,.35);
      this.pieces.push((at,s)=>{
        const yaw=Math.atan2(b[1]-a[1],b[0]-a[0]);
        s.box(at(p,.48),2.18,.09,.61,yaw,0x875b39);
        if(back) {
          s.box(at(atSeat(0,.26),.81),2.18,.34,.07,yaw,0x875b39);
          for(const i of [-1,1])s.box(at(atSeat(.94*i,.26),.69),.068,.47,.068,yaw,dark);
        }
        for(const q of [a,b])s.pole(at(q,-.24),at(q,.48),.061,dark,5);
      });
    }
  }
  shelter(f:Frame,w:number,d:number,tint:number,picnic=false) {
    this.finishSection('shelter');
    const centre=f(0,0),a=f(-w/2,0),b=f(w/2,0);
    const yaw=Math.atan2(b[1]-a[1],b[0]-a[0]);
    this.probes.push(centre);
    if(!picnic)this.solid(a,b,d/2);
    const posts:Point[]=[];
    if(picnic)for(const i of [-1,1])for(const j of [-1,1]) {
      const p=f(i*(w/2-.36),j*(d/2-.36));
      posts.push(p);this.probes.push(p);this.solid(p,p,.096);
    }
    this.pieces.push((at,s)=>{
      const local=(x:number,h:number,z:number)=>{
        const q=at(f(x,z),0);q.y=at(centre,h).y;return q;
      };
      if(!picnic){
        s.box(local(0,1.2,0),w,2.93,d,yaw,tint);
        for(const side of [-1,1]){
          s.box(local(1.3,1.1,side*d/2),1.1,2.25,.1,yaw,white);
          s.box(local(-1.5,1.88,side*d/2),1.7,.45,.095,yaw,dark);
        }
      }else for(const p of posts) {
        const top=at(p,0);top.y=at(centre,2.73).y;
        s.pole(at(p,-.2),top,.081,dark,6);
      }
      for(const side of [-1,1]){
        const half=.5*d+.32,rise=.75;
        s.slope(local(0,2.66+rise/2,side*half/2),w+.65,Math.hypot(half,rise),yaw,side*Math.atan2(rise,half),picnic?tint:0x494c51);
      }
    });
  }
  seats(f:Frame,length:number) {
    this.finishSection('bench');
    const a=f(-length/2,0),b=f(length/2,0),yaw=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const front=f(0,-.5),back=f(0,.48);
    const roof=f(0,0);
    this.solid(a,b,.91);this.probes.push(a,b,front,back,roof);
    this.pieces.push((at,s)=>{
      s.box(at(front,.46),length,.9,.16,yaw,0x464d72);
      s.box(at(back,.43),length,.09,.5,yaw,silver);
      const centre=at(roof,2.25);
      for(const p of [a,b,front]){
        const top=at(p,0);top.y=centre.y;
        s.pole(at(p,-.12),top,.062,dark,5);
      }
      s.box(centre,length+.6,.111,2.4,yaw,dark);
    });
  }
  playground(f:Frame) {
    this.finishSection('playset');
    const first=f(-2,0),last=f(3,0),yaw=Math.atan2(last[1]-first[1],last[0]-first[0]);
    this.solid(f(-3,0),f(4,0),1.36);
    this.probes.push(first,last);
    this.pieces.push((at,s)=>{
      for(const x of [-2,3]) {
        for(const a of [-1,1])for(const b of [-1,1]){
          const post=f(x+a*.94,b*.94);
          s.pole(at(post,-.23),at(post,3.14),.083,blue,6);
        }
        s.box(at(f(x,0),1.43),2,.15,2,yaw,0xdda235);
        s.pole(at(f(x,0),3.1),at(f(x,0),4.1),1.62,0xb74236,6,.15);
      }
      s.box(at(f(.5,0),1.39),3.1,.14,1.08,yaw,0xdda235);
      for(const b of [-1,1]){
        s.pole(at(f(-1,b*.54),2.26),at(f(2,b*.54),2.26),.062,blue,6);
        for(let i=0;i<=6;i++){
          const p=f(-1+i*.5,b*.54);
          s.pole(at(p,1.41),at(p,2.23),.033,blue,4);
        }
      }
      s.slope(at(f(3,2.58),.82),1.06,3.44,yaw,.407,0xb74236);
    });
    this.solid(f(3,1),f(3,4.2),.53);
  }
  /** Gillis Crescent. Keep the loose ball and net on the grass side of
   * the edge. The toddler slide faces the bench across the island. */
  gillis() {
    const p=(x:number,n:number):Point=>[629000+x,5052100+n];
    const sky=0x568cda, red=0xc84737, timber=0x675444;
    const first=p(92.57,86.56),last=p(85.79,89.1);
    const origin=p(98.69,82.67);
    const slide=(x:number,z:number)=>p(98.69+x*.978+z*.208,82.67-x*.208+z*.978);
    const start=p(95.82,82.92),end=p(96.87,86.38);
    const equipment=(draw:(at:Parameters<Builder>[0],s:ParkBatch,pole:(a:Point,b:Point,h:number,k:number,r:number,c:number)=>void)=>void)=>{
      this.pieces.push((at,s)=>draw(at,s,(a,b,h,k,r,c)=>s.pole(at(a,h),at(b,k),r,c,this.low?4:6)));
    };
    this.finishSection('slide');
    this.probes.push(origin,slide(0,2.92));
    this.solid(slide(0,-1.1),slide(0,2.98),.54);
    equipment((at,s,pole)=>{
      for(const x of [-.48,.48]) {
        pole(slide(x,-.44),slide(x,-.44),-.23,2.64,.051,red);
        pole(slide(x,.4),slide(x,.4),-.23,2.64,.051,sky);
        pole(slide(x,-.44),slide(x,.4),2.64,2.64,.049,red);
      }
      s.box(at(origin,1.37),1.06,.13,.97,-.21,sky);
      for(let i=1;i<=4;i++) {
        const z=-1.11+.158*i;
        s.box(at(slide(0,z),.285*i),.87,.073,.2,-.21,silver);
      }
      for(const x of [-.447,.447])pole(slide(x,-1.2),slide(x,-.41),-.13,1.64,.043,silver);
      const path=[[.4,1.42],[.81,1.34],[2.25,.52],[2.67,.34],[3,.34]];
      for(let i=1;i<path.length;i++) {
        const [a,y]=path[i-1],[b,h]=path[i];
        s.slope(at(slide(0,(a+b)/2),(y+h)/2),.77,Math.hypot(b-a,y-h)+.037,-.21,Math.atan2(h-y,b-a),sky);
        for(const x of [-.383,.383])pole(slide(x,a),slide(x,b),y+.09,h+.09,.087,0x83a9eb);
      }
    });
    this.finishSection('climber');
    this.probes.push(start,end);
    this.solid(start,end,.57);
    equipment((_at,_s,pole)=>{
      // The blue climbing rails are low in the middle.
      const rail=(i:number,side:number):Point=>{
        const [x,z]=lerp(start,end,i/12);
        return [x+side*.48,z-side*.146];
      };
      const level=(i:number)=>i===0||i===12?-.16:1.16+.38*Math.cos(i*Math.PI/6);
      for(let i=0;i<=12;i++){
        for(const side of [-1,1])if(i)pole(rail(i-1,side),rail(i,side),level(i-1),level(i),.042,sky);
        if(i>0&&i<12)pole(rail(i,-1),rail(i,1),level(i),level(i),.044,sky);
      }
    });
    this.finishSection('swings');
    this.probes.push(first,last);
    for(const t of [0,.5,1]) {
      const post=lerp(first,last,t);
      this.solid(post,post,.105);
    }
    equipment((at,s,pole)=>{
      pole(first,last,2.83,2.83,.068,red);
      for(const t of [0,.5,1])pole(lerp(first,last,t),lerp(first,last,t),-.23,2.83,.064,red);
      for(const t of [.13,.37,.63,.87]){
        const middle=lerp(first,last,t);
        s.box(at(middle,.614),.59,.092,.23,.358,dark);
        for(const d of [-.035,.035]) {
          const chain=lerp(first,last,t+d);
          pole(chain,chain,.63,2.8,.018,silver);
        }
      }
    });
    this.finishSection('sign');
    const sign=p(102.36,86.55);
    this.probes.push(sign);
    this.solid(sign,sign,.07);
    equipment((at,s,pole)=>{
      pole(sign,sign,-.23,1.55,.066,dark);
      s.box(at(sign,1.282),.71,.67,.079,-1.31,blue);
      for(const h of [1.074,1.26,1.36])s.box(at(sign,h),.5,.056,.09,-1.31,white);
    });

    this.finishSection('bench');
    const seat=p(95.93,98.03);
    this.probes.push(seat);
    this.solid(p(95.52,97.06),p(96.34,99.0),.36);
    this.pieces.push((at,s)=>{
      s.box(at(seat,.48),2.09,.102,.54,1.17,timber);
      s.box(at(p(95.69,98.13),.82),2.09,.324,.104,1.17,timber);
      for(const a of [-1,1]){
        const post=p(95.68+a*.29,98.13+a*.697);
        s.pole(at(post,-.157),at(post,.95),.064,dark,5);
      }
    });

    this.finishSection('net');
    const base=p(98.22,100.08),net=p(96.84,100.9),far=p(97.75,99.64);

    this.solid(net,far,.14);
    this.probes.push(base,net,far);
    this.pieces.push((at,s)=>{
      const a=at(net,0),b=at(far,0);
      s.mesh(a,b,1.17);
      s.pole(a,at(net,1.19),.038,red,4);
      s.pole(b,at(far,1.19),.038,red,4);
      s.pole(at(net,1.19),at(far,1.19),.041,red,4);
      s.ball(at(p(96.54,100.59),.138),.139,0xbb694e);

    });
    this.hoop(base,p(98.38,100.56));
    this.finishSection('bin');
    const bin=p(102.07,49.31);
    this.probes.push(bin);
    this.solid(p(101.16,49.68),p(102.98,48.94),.82);
    this.pieces.push((at,s)=>{
      s.box(at(bin,.86),1.91,1.91,1.65,-.386,0xb9c63a);
      s.slope(at(bin,1.95),1.94,1.72,-.386,.198,dark);
      s.box(at(p(102.39,50.07),1.16),.56,.54,.091,-.386,0x404132);
    });
  }
  private rebuild(terrain:Ground) {
    const batch=new ParkBatch();
    const ranges: [Destructible,number,number,number,number][]=[];
    this.contacts=[];
    for(const section of this.sections) {
      if(!section.heights.length)continue;
      const at=(p:Point,h:number)=>{
        const x=p[0]-this.village[0],z=this.village[1]-p[1];
        const i=section.probes.indexOf(p);
        return new V(x,(i>=0?section.heights[i]:terrain.heightAt(x,z)??section.heights[0])+h,z);
      };
      const start=batch.bodyCount, net=batch.wireCount;
      for(const make of section.pieces)make(at,batch);
      ranges.push([section.target,start,batch.bodyCount,net,batch.wireCount]);
      this.contacts.push(...section.solids);
    }
    const [body,wire]=batch.finish();
    wire.computeBoundingBox();
    for(const [target,a,b,c,d] of ranges){
      target.replace(body,a,b);
      target.add(wire,c,d);
    }
    if (this.group.children.length) {
      for (const [i,g] of [body,wire].entries()) {
        const mesh=this.group.children[i] as THREE.Mesh;
        mesh.geometry.dispose();mesh.geometry=g;
      }
      return;
    }
    const opaque=new THREE.Mesh(body,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
    opaque.receiveShadow=true;opaque.castShadow=!this.low;
    const pixels=new Uint8Array(16*16*4);
    for(let j=0;j<16;j++)for(let i=0;i<16;i++){
      const on=i===j||i+j===15;
      pixels.set([255,255,255,on?255:0],(j*16+i)*4);
    }
    const grid=new THREE.DataTexture(pixels,16,16);
    grid.wrapS=grid.wrapT=THREE.RepeatWrapping;grid.generateMipmaps=true;
    grid.magFilter=THREE.LinearFilter;grid.minFilter=THREE.LinearMipmapLinearFilter;grid.needsUpdate=true;
    const fence=new THREE.Mesh(wire,new THREE.MeshBasicMaterial({map:grid,color:0x3b4444,alphaTest:.21,side:THREE.DoubleSide}));
    this.meshFence=fence;
    this.group.add(opaque,fence);
  }
  update(camera:THREE.Vector3,terrain:Ground,now=performance.now()) {
    const e=this.location==='ridge'?628273:this.location==='island'?629095:628710;
    const n=this.location==='ridge'?5053286:this.location==='island'?5052190:5052903;
    const d2=(camera.x+this.village[0]-e)**2+(this.village[1]-camera.z-n)**2;
    if(d2>(this.low?385:558)**2) {this.group.visible=false;this.next=0;return;}
    if(now>=this.next) {
      this.next=now+500;
      this.finishSection();
      let changed=false;
      for(const item of this.sections) {
        const levels=item.probes.map(p=>terrain.heightAt(p[0]-this.village[0],this.village[1]-p[1]));
        if(levels.every(h=>h!==null) && levels.some((h,i)=>h!==item.heights[i])){
          item.heights=levels;changed=true;
        }
      }
      if(changed)this.rebuild(terrain);
    }
    // At a distance the fine, repeating mesh shrinks below a pixel.
    // Keep the rail silhouette and contacts. Use the nearest loaded edge
    // so approaching a court at either end of the park shows the mesh.
    if (this.meshFence && !this.meshFence.geometry.boundingBox) this.meshFence.geometry.computeBoundingBox();
    const box = this.meshFence?.geometry.boundingBox;
    if (this.meshFence && box) {
      const dx = Math.max(box.min.x-camera.x, 0, camera.x-box.max.x);
      const dz = Math.max(box.min.z-camera.z, 0, camera.z-box.max.z);
      this.meshFence.visible = dx*dx + dz*dz <= (this.low ? 143 : 225)**2;
    }
    this.group.visible=!!this.group.children.length;
  }
}
