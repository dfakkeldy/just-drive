import type { Building } from './buildings';
import type { Road } from './roads';
import type { LotPaint } from './paved';
import type { Parked, Solid } from './parked';
import type { Lamp } from './street-lanterns';
import type { Kit } from './port-hawkesbury';
import type { Point } from './hawkesbury-survey';
import { frameToMap, v } from './site-kit';
import { openSite } from './hawkesbury-court-roads';
import { shopFor } from './hawkesbury-workshop';
import { clearStall } from './hawkesbury-trades';

type Axle = readonly [left:number,right:number];
type Truck = readonly [kind:'silver'|'lime'|'white'|'box'|'short'|'haul',
  e:number,n:number,az:number,length:number,body:number,axles:readonly Axle[]];
export type Fleet = readonly Truck[];

// Wheel levels from front to rear. The two tankers and the green
// truck back onto the bank above the lane. The far row faces Paint.
const trucks:Fleet=[
  ['silver',629295.699,5052341.129,124.40,10.80,0xaeb5b8,[[43.920,43.948],[43.831,43.845],[43.824,43.840]]],
  ['lime',629292.814,5052336.931,124.80,9.77,0x94b842,[[43.977,44.006],[43.893,43.927],[43.915,43.960]]],
  ['white',629287.499,5052326.622,124.00,12.04,0xecebe6,[[44.205,44.247],[44.137,44.133],[44.122,44.094]]],
  ['box',629280.681,5052313.649,124.20,10.55,0xe6e6e1,[[44.328,44.358],[44.173,44.149],[44.179,44.170]]],
  ['short',629278.270,5052309.866,124.00,8.02,0xe4e5dc,[[44.364,44.397],[44.140,44.137]]],
  ['haul',629276.680,5052302.404,44.08,9.85,0x484948,[[44.395,44.409],[44.254,44.297],[44.276,44.316]]],
  ['short',629280.101,5052277.435,37.99,8.02,0xdedfdb,[[44.378,44.409],[44.307,44.327]]],
  ['short',629277.107,5052279.600,37.84,8.02,0xa54e3d,[[44.484,44.385],[44.374,44.315]]],
];
const yard={e:629263.33,n:5052324.84,az:38.66};
const at=(u:number,z:number):Point=>frameToMap(yard,u,z);

export function haulageYard(roads:readonly Road[],buildings:readonly Building[],
    village:readonly [number,number],lots:LotPaint[],bays:Parked[][],walls:Solid[],lamps:Lamp[],
    clear:(e:number,n:number)=>void):Fleet|undefined {
  const sheds=buildings.filter(b=>shopFor(b));
  if(sheds.length!==1 || !buildings.includes(shopFor(sheds[0])!))return;
  const shops=buildings.filter(b=>b.kind==='large' && b.roof==='gable' &&
    Math.hypot(b.x-629325.2,b.y-5052310.52)<.023 && Math.abs(b.axisDeg-34)<.021 &&
    Math.abs(b.width-15.42)<.021 && Math.abs(b.length-39)<.021 && Math.abs(b.ground-44.9)<.028);
  if(shops.length!==1)return;
  const [garage]=shops;
  const others=buildings.filter(b=>b!==garage);
  // The two fitted edges meet the apron. Keep the whole gravel
  // area, including the entrance on Paint, clear of new development.
  const near=(p:Point,e:number,n:number)=>Math.hypot(p[0]-e,p[1]-n)<.014;
  const interior=roads.filter(r=>{
    if(r.name===null && r.pts.length===31 && r.pts.some(p=>near(p,yard.e,yard.n)))return false;
    return r.name!=='Paint Street' || r.pts.length!==378 || !r.pts.some(p=>near(p,629301.07,5052373.8));
  });
  if(roads.length-interior.length!==2 ||
      !openSite(interior,others,...at(10.5,25.5),yard.az*Math.PI/180,50,24.5) ||
      !openSite(roads,[],...at(5.7,28),yard.az*Math.PI/180,45.3,20.61))return;
  for(const [,e,n,az,length] of trucks){
    if(!openSite(roads,buildings,e,n,az*Math.PI/180,length/2,1.34))return;
  }
  // The gravel apron joins Paint Street on the south side of the
  // guard post, with an island left for the power line and boxes.
  const coat=(points:Point[])=>lots.push({surface:2,ring:points.map(p=>at(...p))});
  coat([[-38.37,23.12],[-18.83,22.18],[-15.82,16.12],[.16,14.94],[5.44,14.38],[6.67,12.32],
    [22.91,10.55],[34.92,9.21],[41.62,9.03],[49.08,16.24],[49.27,23.36],
    [56.73,25.12],[59.76,39.84],[50.43,44.75],[7.89,49.49],[-34.06,46.24],[-38.53,42.14]]);
  coat([[36.39,13.06],[53.68,4.57],[57.98,1.93],[58.22,12.11],[53.1,15.81],[50.48,20.92],[39.33,19.61]]);
  for(let i=-36;i<51;i++)for(let j=12;j<46;j++){
    if(i<-15 && j<22 || i<6 && j<16)continue;
    clear(...at(i,j));
  }
  for(const [,e,n,az,length] of trucks){
    walls.push({x:e-village[0],z:village[1]-n,heading:az*Math.PI/180,half:length/2,halfWidth:1.29});
  }
  const [east,north]=at(6.64,21.18);
  if(openSite(roads,buildings,east,north,0,.46,.46))lamps.push({east,north,height:9.54,kind:'timber',road:211.27});
  const [x,y]=at(38.21,44.57),heading=124*Math.PI/180;
  if(clearStall(buildings,x,y,heading) && openSite(roads,[],x,y,heading,2.66,1.22))
    bays.push([{x:x-village[0],z:village[1]-y,heading,colour:0x292e33,type:1}]);
  return trucks;
}

// The chassis follows the grade between the steering and rear
// axles. Each tyre meets its own ground sample on the cross slope.
export function drawFleet(k:Kit,items:Fleet,exag:number,sea:number){
  const dark=0x27282b,tyre=0x202125,rim=0x999997,glass=0x304457,red=0x9f342f;
  for(const [kind,e,n,az,length,tint,wheels] of items){
    const half=length/2,steer=half-1.54,back=1.38-half,axles=[steer,back,back+1.44];
    const mean=([a,b]:Axle)=>(a+b)*.5;
    const rate=(mean(wheels[0])-mean(wheels[1]))/(steer-back);
    const floor=mean(wheels[0])-rate*steer;
    const rise=rate*exag,rz=Math.atan(rise);
    k.atFloor({e,n,az},sea+(floor-sea)*exag);
    const box=(l:number,h:number,w:number,x:number,y:number,z:number,col:number)=>
      k.box(l,h,w,x,y+rise*x,z,col,{rz});
    const q=(x:number,y:number,z:number)=>v(x,y+rise*x,z);
    const tank=kind==='silver' || kind==='white',van=kind==='box' || kind==='short';
    box(length-.21,.31,1.71,0,1.025,0,dark);
    for(const [index,pair]of wheels.entries()){
      const x=axles[index];
      for(const side of [-1,1]){
        const z=side*.99,y=(pair[side<0?0:1]-floor)*exag+.511;
        const w=index===0 ? .34 : .533;
        k.cylinder(.521,.521,w,x,y-w/2,z,tyre,12,{rx:Math.PI/2});
        if(!k.low)k.cylinder(.264,.264,.048,x,y-.024,z+side*w/2,rim,10,{rx:Math.PI/2});
      }
    }
    // The hood tapers towards the grille. The cab is narrower above
    // the door line. Its quarter lights follow the rake of the screen.
    const cab=kind==='lime'?0x91ba35:tint;
    const edge=half-3.74,hood=edge+2.12;
    box(2.12,1.02,2.31,edge+1.06,1.579,0,cab);
    box(1.71,.113,2.195,edge+.86,2.995,0,cab);
    box(.119,.94,2.19,edge+.06,2.559,0,cab);
    const lt=q(hood-.47,2.953,1.078),rt=q(hood-.47,2.953,-1.078);
    const lb=q(hood,2.08,1.146),rb=q(hood,2.08,-1.146);
    k.facet([lb,rb,rt,lt],glass);
    k.facet([q(hood,2.08,.04),q(hood,2.08,-.04),
      q(hood-.456,2.953,-.04),q(hood-.456,2.953,.04)],cab);
    box(1.67,.508,1.51,half-.9,1.391,0,cab);
    const nose=half-.102;
    k.facet([q(nose,1.744,.759),q(nose,1.744,-.759),
      q(hood,2.081,-.756),q(hood,2.081,.756)],cab);
    box(.127,.891,1.22,half-.078,1.34,0,rim);
    box(.049,.726,1.088,half-.022,1.36,0,0x3c4146);
    box(.204,.265,2.55,half-.102,.836,0,0xbac0c1);
    if(!k.low)for(let j=0;j<5;j++)
      box(.041,.043,1.142,half-.014,1.082+j*.132,0,0xb6b9b6);
    for(const side of [-1,1]){
      const z=side*.756;
      const flank=(points:ReturnType<typeof v>[],colour:number)=>k.facet(side>0?points:points.reverse(),colour);
      flank([q(hood,1.48,z),q(nose,1.48,z),q(nose,1.744,z),q(hood,2.081,z)],cab);
      const a=q(edge+.115,2.08,side*1.148),b=q(edge+.115,2.954,side*1.078);
      const c=side>0?lt:rt,d=side>0?lb:rb;
      flank([a,d,c,b],glass);
      box(.126,.913,.086,edge+.4,2.535,side*1.126,cab);
      box(.094,.229,.385,half-.048,1.298,side*.878,0xe4e3d9);
      box(.616,.34,.551,half-.42,1.155,side*.889,cab);
      box(1.39,.237,.502,steer+.09,1.233,side*.906,cab);
      box(1.134,.175,.314,edge+.674,.835,side*1.053,rim);
      if(!k.low){
        box(.124,.372,.149,edge+1.799,2.269,side*1.204,dark);
        box(.105,.121,.322,edge+1.8,2.14,side*1.104,rim);
        box(.111,.186,.367,-half+.065,1.021,side*.882,red);
        box(.136,.684,.197,-half+3.46,.676,side*1.047,dark);
        box(.06,.532,.673,-half+.557,.525,side*.927,dark);
        box(.285,.056,.03,edge+.589,1.891,side*1.162,dark);
        box(.092,.093,.159,edge+1.574,3.056,side*.903,0xefab44);
      }
    }
    const len=length-3.89,cx=-half+.078+len/2;
    if(tank){
      const steel=kind==='silver'?0xbfc1bd:0xe7e6de;
      k.cylinder(1.205,1.205,len,cx,2.52+rise*cx-len/2,0,steel,16,{rz:rz-Math.PI/2});
      box(len-.31,.113,.42,cx,3.742,0,rim);
      for(const side of [-1,1]){
        box(1.57,.722,.342,cx+1.24,1.012,side*.97,rim);
        if(k.low)continue;
        for(const x of [cx-len*.29,cx+len*.29])box(.083,.922,.074,x,1.557,side*.914,0x636963);
        const x=cx-.074;
        const colour=kind==='silver'?0x6a8091:0xbe282d;
        const points=[q(x-1.23,2.51,side*1.227),q(x,2.04,side*1.227),
          q(x+1.23,2.51,side*1.227),q(x,2.97,side*1.227)];
        k.facet(side>0?points:points.reverse(),colour);
      }
      box(.24,1.13,1.59,-half+.095,1.718,0,0x626568);
      if(!k.low){
        for(const side of [-1,1]){
          box(.14,.144,.28,-half+.035,1.94,side*.91,0xc14238);
          box(.119,.126,.29,-half+.03,1.71,side*.91,0xecc66b);
          box(.111,1.03,.108,-half+.12,1.9,side*.879,rim);
          const z=side*1.241;
          for(const i of [-1,1])box(len*.25,.065,.041,cx+i*len*.32,2.52,z,kind==='silver'?0xa6504a:0xac242a);
          box(.086,.968,.086,edge-.156,2.473,side*.974,dark);
        }
        box(.085,.074,1.72,-half+.014,1.33,0,rim);
      }
    }else if(van){
      box(len,2.621,2.495,cx,2.555,0,kind==='short'?tint:0xdfdedb);
      box(len+.051,.122,2.537,cx,3.84,0,rim);
      if(!k.low)for(const side of [-1,1]){
        box(len-.08,.127,.025,cx,1.49,side*1.258,red);
        box(.084,2.38,.024,-half+.121,2.54,side*1.259,rim);
      }
    }else{
      box(len,2.488,2.49,cx,2.481,0,cab);
      box(len+.037,.159,2.52,cx,3.748,0,0x444a45);
      box(.621,1.24,2.37,-half+.31,1.65,0,dark);
      if(!k.low)for(let x=-half+.91;x<edge-.17;x+=.99)
        for(const side of [-1,1])box(.128,2.14,.031,x,2.367,side*1.25,cab);
    }
  }
}
