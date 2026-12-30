import type { Mesher, RGB } from './yard-kit';
import type { Building } from './buildings';
import type { Road } from './roads';
import { openSite } from './hawkesbury-court-roads';

const navy:RGB=[.019,.05,.119],red:RGB=[.73,.025,.039],yellow:RGB=[.98,.61,.107];
const iron:RGB=[.115,.147,.169],orange:RGB=[.928,.192,.047],glass:RGB=[.019,.097,.14];
const white:RGB=[.89,.892,.819],black:RGB=[.018,.025,.029],grey:RGB=[.39,.44,.438];

// The November side camera shows two working boats at the inner
// pontoon. Most of the other slips are empty. A yellow wheelhouse
// and the raised orange booms stand out beyond the breakwater.
type Hull='launch'|'red boat'|'tug'|'barge';
const berths:[style:Hull,e:number,n:number,heading:number,length:number,width:number][]=[
  ['launch',627494.6,5052455.16,143.15,8.96,3.12],
  ['red boat',627487.1,5052450.18,143.26,9.89,3.7],
  ['tug',627406.92,5052507.85,56.66,23.82,8.47],
  ['barge',627378.93,5052431.45,58.4,23.54,8.81],
];

export function workboats(m:Mesher,village:readonly number[],sea:number,low:boolean,
    roads:readonly Road[],buildings:readonly Building[]){
  const tops=[];
  for(const [style,e,n,axisDeg,length,width] of berths){
    const l=length/2,w=width/2,yaw=axisDeg*Math.PI/180;
    if(!openSite(roads,buildings,e,n,yaw,l+.6,w+.5))continue;
    const x=e-village[0],z=village[1]-n,first=m.pos.length;
    const base=m.at(x,sea,z,Math.PI/2-yaw).frame;
    const rail=(from:number[],to:number[],r:number,tint:RGB)=>{
      const [a,b,c]=from,x=to[0]-a,y=to[1]-b,z=to[2]-c;
      m.within(base,a,b,c,Math.atan2(-z,x),0,Math.atan2(y,Math.hypot(x,z)));
      const d=Math.hypot(x,y,z);
      m.box(d/2,0,0,d,r,r,tint,false);
      m.within(base,0,0,0);
    };
    const tug=style==='tug',barge=style==='barge';
    const trim=style==='red boat'?red:navy;
    const free=tug?2.14:barge?1.53:1.04;
    if(barge){
      m.box(0,.47,0,length,2.12,width,iron,false);
      m.box(0,1.575,0,length+.055,.11,width+.048,grey);
    }else hull(m,l,w,free,trim,low);
    if(barge){
      // Paired derricks. The raised tips and stays are visible
      // above the service deck from the road.
      m.box(-5.1,2.73,0,5.8,2.24,5.3,orange);
      m.box(-5.3,4.64,0,3.83,1.63,4.82,white);
      m.box(-5.3,5.48,0,4.29,.14,5.23,iron);
      for(const s of [-1,1]){
        for(let i=0;i<3;i++)m.box(-6.51+i*1.21,4.94,s*2.445,1.08,.688,.087,glass);
        m.box(.34,2.16,s*2.28,3.52,1.17,2.25,iron);
        m.cyl(.34,3.01,s*2.28,1.11,.92,orange,'y',8);
        const arm=m.within(base,.34,3.1,s*2.28,0,0,.969).frame;
        m.box(6.7,0,0,13.4,.72,.741,orange,false);
        m.box(12.98,.021,0,1.17,.94,.95,white,false);
        if(!low)for(let i=0;i<7;i++)m.box(1.42+i*1.68,0,0,.159,.774,.78,iron,false);
        m.within(arm,13.12,-.33,0,0,0,-.969);
        m.box(0,-3.15,0,.067,6.52,.067,black,false);
        m.box(0,-6.45,0,.492,.46,.33,yellow,false);
        m.at(0,0,0);
        m.within(base,0,0,0);
      }
      m.box(-8.79,5.33,0,.21,7.91,.21,iron);
      m.box(-8.79,9.22,0,1.98,.17,.17,white);
      if(!low)for(const side of [-1,1]){
        const h=side*2.28;
        rail([-8.79,9.12,0],[7.76,14.04,h],.086,iron);
        rail([.54,3.18,h],[7.73,14.02,h],.131,orange);
        for(const x of [-10.5,-2,9.76])m.box(x,2,side*(w-.33),.175,.96,.163,grey);
        rail([-10.6,2.46,side*(w-.33)],[9.84,2.46,side*(w-.33)],.09,white);
      }
    }else{
      // Raised bridge with a strip of inset glazing. The two hull
      // colours continue up the coaming and over the cabin window line.
      const a=tug?3.32:l*.28,half=tug?2.85:1.394,b=tug?2.87:w*.703;
      const sill=tug?5.29:1.865,deck=tug?6.67:2.837,paint=tug?yellow:white;
      if(tug){
        m.box(-.14,3.1,0,13.84,2.29,6.34,yellow);
        m.box(-.24,4.244,0,14.3,.177,6.69,white);
        m.box(-2.61,5.69,0,1.62,3.4,1.68,black);
        m.box(-2.61,6.17,0,1.66,.66,1.72,orange);
        for(const s of [-1,1])for(const u of [-5.61,-3.67,-1.75,1.91,3.83,5.75])
          m.box(u,3.34,s*3.174,1.36,.768,.046,glass);
      }
      const bottom=tug?4.26:free-.099;
      m.box(a,(deck+bottom)/2,0,2*half,deck-bottom,2*b,paint,false);
      m.box(a,deck,0,2*half+.35,.169,2*b+.328,tug?yellow:trim,false);
      for(const sign of [-1,1]){
        const h=deck-sill-.229;
        for(let j=0;j<3;j++)m.box(a+(j-1)*half*.655,sill+h/2,sign*(b+.024),half*.534,h,.058,glass);
        for(let j=0;j<3;j++)m.box(a+sign*(half+.026),sill+h/2,(j-1)*b*.647,.064,h,b*.538,glass);
      }
      const mast=tug?14.74:5.22;
      m.cyl(a-.15,(mast+deck)/2,0,tug ? .127 : .056,mast-deck,iron,'y',6);
      m.box(a-.15,mast-.61,0,.125,.112,tug?4.09:1.41,white);
      m.box(a-.15,mast,0,.163,.134,.166,orange);
      if(!low || tug){
        m.box(a-.15,mast-1.32,0,.133,.104,tug?2.14:1.89,black);
        m.box(a-.15,mast-.994,0,.347,.26,.671,white);
        m.box(a-.15,mast+.72,0,.057,1.42,.057,black);
      }
      const d=tug?-.74:-l+.46;
      if(!tug){
        m.box(d,1.161,0,.724,.59,1.11,iron,false);
        m.box(d,1.48,0,.78,.064,1.17,grey,false);
        m.box(a-half-.073,1.74,0,.118,1.43,.886,trim);
        m.box(a-half-.135,2.106,0,.035,.535,.661,glass);
        m.box(a-half-.11,1.067,0,.225,.154,1.06,black);
        // A short stack at the aft corner with an angled outlet.
        const stack=a-half-.245;
        m.cyl(stack,2.312,b*.805,.095,2.74,iron,'y',6);
        rail([stack,3.667,b*.805],[stack-.232,3.827,b*.805],.153,black);
      }
      for(const side of [-1,1]){
        const y=free+.632,z=side*w*.862;
        if(!tug){
          m.box(a,1.671,side*(b+.034),2*half+.05,.11,.072,trim);
          m.box(a-.91,deck+.125,side*(b-.14),.238,.126,.16,
            side===-1?red:[.02,.55,.24]);
        }
        if(!low){
          for(const u of [-.83,-.53,-.24]){
            m.box(u*l,free+.28,z,.064,.734,.061,white);
          }
          rail([-.84*l,y,z],[-.23*l,y,z],.053,white);
          rail([-.84*l,y-.307,z],[-.23*l,y-.307,z],.046,white);
          const edge=.639*l;
          m.box(edge,free+.326,z*.929,.071,.824,.07,grey);
          rail([edge,y+.067,z*.929],[.928*l,y+.167,side*w*.257],.064,white);
          rail([.928*l,free+.111,side*w*.257],[.928*l,y+.167,side*w*.257],.064,grey);
        }
      }
    }
    // Fenders hang below the rubbing strip. They carry no street posts
    // or mailbox identities.
    for(const sign of [-1,1])for(const a of [-.63,-.12,.235]){
      if(!low && (tug||barge)){
        m.cyl(a*l,free-.49,sign*(w+.115),.577,.341,black,'z',9);
        m.cyl(a*l,free-.49,sign*(w+.3),.25,.049,iron,'z',8);
      }else m.box(a*l,free-.292,sign*(w+.045),.232,.65,.158,barge?black:white,false);
    }
    let peak=0;
    for(let i=first+1;i<m.pos.length;i+=3)peak=Math.max(peak,m.pos[i]-sea);
    tops.push({x:e,y:n,ground:sea,axisDeg,length,width,eave:free,ridge:peak+.045});
  }
  return tops;
}

// Loft the sides between sections, tapering toward the bow. The narrow
// transom and flared bow rise towards the gunwale on both launches.
function hull(m:Mesher,l:number,w:number,free:number,paint:RGB,low:boolean){
  const ribs=[[-1,.82,1.03],[-.81,.975,1],[-.56,1,1],[.21,1,1],[.46,.963,1.037],
    [.741,.751,1.103],[.917,.394,1.194],[1,.048,1.282]];
  const strip:[number,number,RGB][]=[[-.41,.714,paint],[.05,.886,white],[.147,.916,paint],
    [free-.125,1,black],[free,1,black]];
  if(low)strip.splice(1,1);
  const p=(i:number,j:number,side:number)=>{
    const [x,z,rise]=ribs[i],[h,k]=strip[j];
    return [x*l,h*rise,z*w*k*side];
  };
  const top=strip.length-1;
  for(let i=1;i<ribs.length;i++){
    for(const side of [-1,1])for(let j=0;j<top;j++){
      const points=[p(i-1,j,side),p(i,j,side),p(i,j+1,side),p(i-1,j+1,side)];
      m.quad(side>0?points:points.reverse(),strip[j][2]);
    }
    m.quad([p(i-1,top,1),p(i,top,1),p(i,top,-1),p(i-1,top,-1)],grey);
  }
  for(let j=0;j<top;j++){
    const last=ribs.length-1;
    m.quad([p(0,j,-1),p(0,j,1),p(0,j+1,1),p(0,j+1,-1)],strip[j][2]);
    m.quad([p(last,j,1),p(last,j,-1),p(last,j+1,-1),p(last,j+1,1)],strip[j][2]);
  }
}
