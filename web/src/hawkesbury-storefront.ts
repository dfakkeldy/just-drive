import type { Stockyard } from './hawkesbury-stockyard';
import { centreBlocks, centreFrame, entry } from './hawkesbury-building-centre';
import { lettering } from './hawkesbury-letters';
import type { Building } from './buildings';
import type { Kit } from './port-hawkesbury';
import { v } from './site-kit';

const white=0xede6dc, red=0xb33928, silver=0xa6a9ad, glass=0x354454;
const departments: [number,string,number][] = [
  [109.3,'DRIVE THRU',3.69],[93.4,'WINDOWS & DOORS',5.57],[81.73,'KITCHEN & BATH',4.69],
  [71.91,'FLOORING',3.83],[63.43,'PAINT',2.38],[38.12,'PLUMBING',3.74],
  [20.42,'ELECTRICAL',3.73],[12.02,'LIGHTING',3.19],[3.90,'POWER TOOLS',4.43],
];

export function buildingCentreFront(k: Kit, walls: readonly Building[], exag:number, sea:number, mark:(b:Building)=>void) {
  const found=centreBlocks(walls);
  if(!found)return;
  const {main,porch}=found;
  const floor=sea+((main.floorGround??main.ground)-sea)*exag;
  if(!Number.isFinite(floor))return;
  k.atFloor(centreFrame,floor);
  const panel=(x:number,bottom:number,width:number,height:number,z:number,col:number)=>{
    const l=x-width/2,r=x+width/2;
    k.facet([v(l,bottom,z),v(r,bottom,z),v(r,bottom+height,z),v(l,bottom+height,z)],col);
  };
  const words=(name:string,x:number,y:number,z:number,w:number,h:number,weight:number,col:number)=>{
    lettering(name,w,h,weight,ps=>k.facet(ps.map(([dx,t])=>v(x+dx,y+t,z)),col));
  };
  const glazing=(x:number,y:number,w:number,h:number,z:number,n:number)=>{
    panel(x,y-.088,w+.176,h+.176,z,0xd1d1cd);
    panel(x,y,w,h,z+.028,glass);
    panel(x,y+h*.54,w,h*.27,z+.044,0x62778a);
    for(let i=1;i<n;i++)panel(x+w*(i/n-.5),y,.085,h,z+.062,0xa9abaa);
    panel(x,y+h*.8,w,.097,z+.069,silver);
  };

  // Galvanized cladding, red department band and two tall loading bays.
  mark(main);
  for(const [lo,hi] of [[0,entry.along-entry.width/2],[entry.along+entry.width/2,main.length]]) {
    panel(-(lo+hi)/2,-.53,hi-lo,6.51,.092,silver);
    panel(-(lo+hi)/2,3.21,hi-lo,.92,.148,0xb9513a);
    panel(-(lo+hi)/2,5.81,hi-lo,.18,.132,0x747a86);
    panel(-(lo+hi)/2,-.19,hi-lo,.41,.124,0x757171);
    if(!k.low)for(let m=lo+.61;m<hi;m+=1.17)panel(-m,.22,.031,5.59,.108,0x84858a);
  }
  if(!k.low)for(const [at,name,w] of departments)words(name,-at,3.492,.176,w,.36,.057,white);
  for(const [m,w] of [[102.33,5.46],[29.69,3.92]]) {
    panel(-m,-.21,w+.27,4.51,.191,0x686570);
    panel(-m,0,w,4.21,.213,0x151a20);
    panel(-m,.13,w,.13,.225,0x574e47);
    if(!k.low)for(const i of [-1,1]) {
      panel(-m+i*(w/2+.22),.01,.14,1.28,.23,0xf3ba3b);
      panel(-m+i*(w/2-.07),.2,.14,3.96,.234,0x2e3238);
    }
  }
  glazing(-88.45,1.12,5.72,1.41,.19,7);
  glazing(-35.26,1.15,3.31,1.32,.19,4);
  glazing(-72.76,.06,2.29,2.57,.19,2);
  glazing(-93.1,.06,1.34,2.39,.19,2);
  // Tall posts either side of the entrance and a timber gable above.
  mark(porch);
  const c=-entry.along,z=entry.depth+.108;
  panel(c,-.55,entry.width,entry.eave+.55,z,0x554843);
  k.facet([v(c-7.02,entry.eave,z),v(c+7.02,entry.eave,z),v(c,entry.ridge,z)],0x403838);
  panel(c,0,entry.width-.3,3.72,z+.018,0x645650);
  glazing(c,.07,5.36,3.17,z+.064,6);
  for(const dir of [-1,1]){
    const x=c+dir*5.52;
    glazing(c+dir*3.72,.13,1.42,2.89,z+.068,2);
    panel(x,-.5,1.25,4.63,z+.12,0xb7aa99);
    panel(x,4.13,1.49,.18,z+.13,0xe2dccf);
    for(const offset of [-.28,.28])panel(x+offset,4.31,.247,1.91,z+.122,0x906043);
    if(!k.low)for(let i=0;i<12;i++) {
      panel(x,.04+i*.34,1.24,.046,z+.14,0x756e6a);
      panel(x+(i%2?.21:-.27),.04+i*.34,.055,.34,z+.148,0x756e6a);
    }
    const tip=c+dir*7.59;
    const fascia=[v(c,8.83,z+.16),v(tip,5.04,z+.16),v(tip,5.51,z+.16),v(c,9.29,z+.16)];
    k.facet(dir>0?fascia:fascia.reverse(),0xba4b35);
  }
  panel(c,6.7,.21,2.14,z+.135,0x925534);
  panel(c,3.54,6.87,3.11,z+.206,0x8d3226);
  panel(c,3.64,6.62,2.9,z+.233,red);
  panel(c-2.29,4.65,1.66,1.66,z+.265,0xf2b339);
  panel(c-2.29,4.78,1.41,1.41,z+.288,0x9e3425);
  words('HH',c-2.29,5,z+.309,1.08,.94,.113,white);
  words('HOME',c+.88,5.44,z+.28,4.06,.82,.134,white);
  words('HARDWARE',c+.88,4.75,z+.28,4.18,.45,.083,0xffdb72);
  words('BUILDING CENTRE',c,3.87,z+.28,6.02,.47,.068,0xffdb72);
}

// Detached displays and parked trailers keep their own supports when
// the store is breached. The footprints also drive contact in the yard.
export function yardFixtures(k:Kit, stock:Stockyard, exag:number, sea:number) {
  for(const {kind,x,z,width:w,depth:d,height:h,tint,floor,wheels} of stock) {
    k.atFloor(centreFrame,sea+(floor-sea)*exag);
    const l=x-w/2, r=x+w/2, a=z-d/2, b=z+d/2;
    const face=(left:number,right:number,y0:number,y1:number,at:number,col:number)=>{
      k.facet([v(left,y0,at),v(right,y0,at),v(right,y1,at),v(left,y1,at)],col);
    };
    if(kind==='trailer') {
      // The four box trailers stand parallel to Queen Street Extension.
      const dark=0x363430;
      k.box(w,h-1.14,d,x,(h+1.14)/2,z,tint);
      k.box(w-.35,.23,d-.14,x,1.09,z,dark);
      k.box(.12,1.5,d-.96,l+1.28,.38,z,0x564f4a);
      for(const [i,[back,front]] of wheels!.entries()) {
        const axle=r-(i?2.27:1.16);
        const rx=Math.PI/2-Math.atan((front-back)*exag/(d-.15));
        const y=((front+back)/2-floor)*exag+.519;
        k.cylinder(.536,.536,d-.15,axle,y-(d-.15)/2,z,0x24232a,k.low?6:10,{rx});
        if(!k.low)k.cylinder(.251,.251,d-.084,axle,y-(d-.084)/2,z,0x898785,8,{rx});
      }
      for(const m of [l+.09,r-.09])face(m-.07,m+.07,1.14,h,b+.036,silver);
      face(l+.067,r-.067,h-.12,h,b+.023,0xc2b882);
      const logo=(name:string,x0:number,y0:number,length:number,height:number,c:number,weight:number)=>{
        lettering(name,length,height,weight,points=>k.facet(points.map(([u,t])=>v(x0+u,y0+t,b+.082)),c));
      };
      face(l+1.17,l+3.15,1.62,3.63,b+.056,red);
      logo('HH',l+2.16,1.96,1.56,1.38,white,.17);
      logo('HOME',x+1.23,2.66,4.57,.99,dark,.17);
      logo('HARDWARE',x+1.23,1.72,4.63,.58,red,.114);
      if(!k.low) {
        for(const side of [l-.04,r+.04]){
          k.facet([v(side,1.35,a+.08),v(side,h-.1,a+.08),v(side,h-.1,b-.08),v(side,1.35,b-.08)],0xe5da9a);
          const badge=side+Math.sign(side-x)*.04;
          k.facet([v(badge,2.94,z-.61),v(badge,3.44,z-.61),v(badge,3.44,z+.61),v(badge,2.94,z+.61)],0xa43f29);
        }
      }
    } else if(kind==='shed') {
      k.box(w,2.53,d,x,.81,z,tint);
      k.facet([v(l,2.06,b),v(r,2.06,b),v(x,h,b)],tint);
      for(const dir of [-1,1]) {
        const edge=x+dir*(w/2+.092);
        k.facet([v(x,h,a-.073),v(x,h,b+.073),v(edge,2.03,b+.073),v(edge,2.03,a-.073)],0x564f4a);
        face(x+dir*w*.47-.063,x+dir*w*.47+.063,-.19,2.08,b+.033,0x675446);
      }
    } else if(kind==='board'){
      for(const offset of [-2.49,2.49])k.box(.145,h+1,.145,x+offset,(h-1)/2,z,0x534e44);
      k.box(w,2.38,d,x,h-1.19,z,tint);
      lettering('PRO',3.95,1.22,.186,ps=>k.facet(ps.map(([u,t])=>v(x+u,h-1.79+t,b+.062)),0x353431));
    } else {
      k.box(w,h+.58,d,x,(h-.58)/2,z,tint);
      const strap=kind==='pack'?0xe6dfd6:0x4b6191;
      for(let y=.29;y<h;y+=.82)face(l,r,y,y+.084,b+.038,strap);
      if(!k.low)for(let q=l+.45;q<r;q+=2.28) {
        face(q,q+.074,-.21,h,b+.052,0x797d75);
        k.facet([v(q,h+.035,a),v(q,h+.035,b),v(q+.074,h+.035,b),v(q+.074,h+.035,a)],0x64655e);
      }
    }
  }
}
