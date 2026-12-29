import type { PlantedTree } from './trees';
import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import { edgesAt, type Profile, type StreetField } from './hawkesbury-road-field';
import type { ObservedRoadSign } from './road-signs';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Solid } from './parked';
import type { Building } from './buildings';
import { openSite } from './hawkesbury-court-roads';

const drive: Point[] = [
  [626628.32,5054205.41], [626631.48,5054207.86], [626634.64,5054210.32], [626637.80,5054212.77],
  [626640.96,5054215.22], [626644.12,5054217.68], [626647.28,5054220.13], [626650.44,5054222.58],
  [626653.60,5054225.04], [626656.76,5054227.49], [626659.92,5054229.95], [626663.08,5054232.40],
  [626666.24,5054234.85], [626669.40,5054237.31], [626672.56,5054239.76], [626675.72,5054242.21],
  [626678.88,5054244.67], [626682.04,5054247.12], [626685.19,5054249.59], [626688.33,5054252.07],
  [626691.44,5054254.58], [626694.53,5054257.13], [626697.59,5054259.70], [626700.64,5054262.29],
  [626703.68,5054264.89], [626706.72,5054267.49], [626709.75,5054270.11], [626712.76,5054272.74],
  [626715.75,5054275.40], [626718.72,5054278.07], [626721.68,5054280.76], [626724.65,5054283.45],
  [626727.65,5054286.08], [626730.74,5054288.61], [626733.92,5054290.98], [626737.24,5054293.15],
  [626740.70,5054295.04], [626744.30,5054296.58], [626748.02,5054297.69], [626751.82,5054298.27],
  [626755.64,5054298.25],
];
const service: Point[] = [
  [626643.81,5054182.54], [626647.30,5054184.49], [626650.78,5054186.44], [626654.27,5054188.39],
  [626657.75,5054190.34], [626661.23,5054192.29], [626664.72,5054194.24], [626668.19,5054196.21],
  [626671.66,5054198.19], [626675.11,5054200.19], [626678.57,5054202.19], [626682.03,5054204.18],
  [626685.51,5054206.13], [626689.02,5054208.02], [626692.57,5054209.86], [626696.13,5054211.65],
  [626699.72,5054213.41], [626703.31,5054215.16], [626706.90,5054216.89], [626710.50,5054218.63],
  [626714.10,5054220.36], [626719.49,5054222.96],
];
const dist=(a: Point,b: Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Only the first climb of Wilson is visible. Keep the track classification
// and surface farther round the bend. The other road ends at the yard.
const top: Profile={
  edges:[[7.55,-9.66,9.48],[11,-7.63,7.55],[15.69,-5.32,5.16],[22.1,-4.78,4.94],
    [31,-4.36,4.47],[52,-4.21,4.35],[79,-4.17,4.17],[111,-4.02,4.01],
    [129,-3.89,4.06],[138,-3.55,3.68],[147,-1.5,1.5]],
  curbs:[],wear:[],refit:4,
};
const lower: Profile={
  edges:[[7.11,-12.05,11.76],[11.86,-10.78,10.53],[15.06,-9.47,8.99],
    [18.44,-8.17,5.1],[23,-7.28,2.12],[28,-6.71,1.49],[39,-6.03,.96],[48,-5.91,.79],
    [51.14,-5.91,1.5],[55.4,-5.68,3.97],[60.14,-5.54,1.26],[65.71,-5.43,1.26],
    [73.24,-5.25,1.55],[79.42,-5.14,2.69],[85.84,-6.55,5.81],[94.1,-5.43,1.7],[108.52,-4.67,.78]],
  curbs:[],wear:[[8.11,85.84]],refit:4,
};

export function wilsonEntrances(roads:readonly Road[], village:readonly [number,number], field:StreetField,
    signs:ObservedRoadSign[], surfaces:PaintShape[], walls:Solid[], buildings:readonly Building[],
    driveAt:(lot:LotPaint)=>void, shifts:[Point,Point][], clear:(e:number,n:number)=>void,
    bushes:PlantedTree[], plant:(east:number,north:number,height:number,radius:number,spruce:boolean)=>void) {
  function fit(name:string|null,trace:Point[],total:number,finish:Point){
    const match=roads.filter(r=>r.name===name && r.pts.length===total &&
      (dist(r.pts[0],trace[0])<.03 || dist(r.pts[total-1],trace[0])<.03));
    if(match.length!==1)return;
    const [road]=match;
    if(road.kind!==4 || road.halfWidth!==1.5 || road.bridge || road.pavement || road.correction ||
        road.taper || road.washboard || roads.some(r=>r!==road && r.id===road.id))return;
    const forward=dist(road.pts[0],trace[0])<.03;
    const pts=forward ? road.pts : [...road.pts].reverse();
    if(!trace.every((p,i)=>dist(p,pts[i])<.031) || !(dist(finish,pts.at(-1)!)<.031))return;
    const along=[0];
    for(let i=1;i<pts.length;i++)along.push(along[i-1]+dist(pts[i-1],pts[i]));
    return {road,pts,forward,along};
  }
  const hill=fit('Wilson Drive',drive,158,[627042.79,5054476.91]);
  const shop=fit(null,service,service.length,service.at(-1)!);
  if(!hill || !shop)return;
  const other=roads.filter(r=>r!==hill.road && r!==shop.road && r.name!=='Reeves Street');
  if(!openSite(other,buildings,626660.38,5054202.76,1,7,7))return;
  field.add(hill.pts,hill.along,top,hill.forward?1:-1);
  // The pavement carries past the final mapped vertex to the upper court.
  const edge:Point=[626741.66,5054237.6];
  field.add([...shop.pts,edge],[...shop.along,shop.along.at(-1)!+dist(shop.pts.at(-1)!,edge)],
    lower,shop.forward?1:-1);
  signs.push({road:'Wilson Drive',kind:'stop',exact:true,at:[626637.08,5054220.29],bearing:232,side:1},
    {road:'',unnamedRoad:shop.road.id,kind:'stop',exact:true,at:[626651.12,5054200.19],bearing:241,side:1});
  shifts.push([[626641.229,5054221.386],[626662.59,5054207.29]],
    [[626623.692,5054224.442],[626617.13,5054245.06]],
    [[626654.49,5054179.051],[626645.23,5054203.44]],
    [[626685.734,5054133.804],[626672.82,5054159.41]],
    [[626716.998,5054088.525],[626709.27,5054105.19]]);

  // The access lane has two pairs of yellow gates folded back onto
  // the verges. Run the drives between the posts, clear of the wall.
  const rad=148*Math.PI/180,s=Math.sin(rad),c=Math.cos(rad);
  const point=(u:number,v:number):Point=>[626746.5+u*s+v*c,5054157.1+u*c-v*s];
  const yellow=[.85,.565,.049] as const;
  function upright(u:number,v:number) {
    const a=point(u-.09,v-.09),b=point(u+.09,v-.09),p=point(u+.09,v+.09),q=point(u-.09,v+.09);
    for (const [x,y] of [[a,b],[b,p],[p,q],[q,a]])panel(x,y,-.19,1.32);
  }
  function panel(a:Point,b:Point,bottom:number,height:number,top=bottom) {
    for (const flip of [false,true]) {
      const points=[a,b,b,a],heights=[bottom,top,top+height,bottom+height];
      surfaces.push({street:'Reeves access gates',station:55,baseEnd:85.83,colour:'white',
        points:flip?points.reverse():points,heights:flip?heights.reverse():heights,tint:yellow});
    }
  }
  function leaf(u:number,v:number,du:number,dv:number){
    const p=(t:number)=>point(u+t*du,v+t*dv);
    const [e,n]=p(.5);
    if(!openSite(other,buildings,e,n,rad,2.1,.15))return;
    upright(u,v);
    for(const y of [.31,1.02])panel(p(0),p(1),y,.064);
    for(let i=0;i<3;i++)panel(p(i/3),p((i+1)/3),i%2 ? .31 : 1.02,.058,i%2?1.02:.31);
    panel(p(.98),p(1),.31,.76);
    walls.push({x:e-village[0],z:village[1]-n,half:Math.hypot(du,dv)/2+.09,halfWidth:.105,
      heading:rad+Math.atan2(dv,du)});
  }
  const yard=(a:number,b:number,f:number,g:number)=>driveAt({surface:1,ring:[point(a,f),point(b,f),point(b,g),point(a,g)]});
  yard(-73,-39,17.18,21.69);
  yard(-73,7,-17.66,-11.76);
  yard(-76,-70,-42,-13.34);
  leaf(-65.16,14.79,3.98,.25);leaf(-65.40,23.07,3.98,-.18);
  leaf(-65.92,-10.35,3.45,1.7);leaf(-66.12,-19.64,3.6,-1.58);
  for(let u=-76;u<7;u+=1.5)for(let v=-43;v<25;v+=1.5){
    if((v>=-21 && v<=-9) || (u<-32 && v>11) || u<-66)clear(...point(u,v));
  }
  // Dense scrub between the two grades, with a break at the gravel
  // crossover. The bank facing the water has tall spruces.
  for(const [i,j,x,y] of [[626641.06,5054233.06,626707.67,5054279.33],
    [626659.84,5054215.52,626695.87,5054240.5],[626656.44,5054202.81,626698.58,5054229.29],
    [626665.94,5054175.72,626680.37,5054157.02]]) {
    const count=Math.ceil(Math.hypot(x-i,y-j)/1.29);
    for(let k=0;k<count;k++){
      const seed=(k*71+Math.floor(i))%256,t=(k+.5)/count;
      const e=i+(x-i)*t, n=j+(y-j)*t+(seed-128)/140;
      bushes.push({x:e-village[0],z:village[1]-n,kind:4,seed,
        radius:.93+seed/1100,height:1.41+seed/132,colour:seed%3===0 ? 0x789052 : 0x516e38});
    }
  }
  for(const [u,v,h,w] of [[-64,36,7.2,2.48],[-60,35,8.12,2.89],[-55,42,11.51,3.32],
      [-48,39,8.51,2.64],[-34,35,9.11,2.48],[-30,39,12.2,4.01],[-25,43,9.32,3.51],
      [-58,31,7.48,3.12],[-54,34,7.72,2.59],[-35,30,8.56,3.07],[-12,36,10.4,3.68]]) {
    const [e,n]=point(u,v);plant(e,n,h,w,true);
  }

  function board(a:Point,b:Point,base:number,top:number,tint:NonNullable<PaintShape['tint']>){
    for(const flip of [false,true]){
      const points=[a,b,b,a],heights=[base,base,top,top];
      surfaces.push({street:'Wilson Drive fixtures',station:18,baseEnd:147,colour:'white',
        points:flip?points.reverse():points,heights:flip?heights.reverse():heights,tint});
    }
  }
  const grey=[.53,.52,.47] as const, dark=[.13,.15,.16] as const;
  // The bank is scenery only, so this does not create customers in town.
  const post=(x:number,z:number):Point=>[626647.42+.79*x+.613*z,5054211.63+.613*x-.79*z];
  for(const x of [-.94,0,.94]){
    const left=x-.46,right=x+.46;
    for(const off of [-.28,.28])board(post(left,off),post(right,off),.2,1.59,grey);
    for(const end of [left,right])board(post(end,-.28),post(end,.28),.14,1.61,grey);
    board(post(left,-.31),post(right,-.31),1.48,1.6,[.33,.05,.03]);
    board(post(x-.36,-.24),post(x+.36,-.24),-.14,.24,dark);
    board(post(x-.02,-.32),post(x+.02,-.32),.21,1.49,dark);
    for(let j=1;j<8;j++)board(post(left,-.325),post(right,-.325),.2+.16*j,.213+.16*j,[.3,.29,.27]);
  }
  walls.push({x:626647.42-village[0],z:village[1]-5054211.63,heading:52.2*Math.PI/180,half:1.41,halfWidth:.31});
  const sign=(q:number,off=0):Point=>[626634.64+.062*q+off,5054223.95+q-.062*off];
  for(const end of [-.79,.79])board(sign(end-.07),sign(end+.07),-.21,2.65,[.36,.29,.21]);
  board(sign(-.79),sign(.79),.47,2.53,[.019,.023,.04]);
  board(sign(-.78,-.022),sign(.78,-.022),1.87,2.52,[.64,.64,.65]);
  for(const [y,w] of [[.82,.61],[.96,.49],[2.13,.56],[2.29,.41]]){
    board(sign(-w,-.047),sign(w,-.047),y,y+.058,y>2?[.024,.034,.062]:grey);
  }
  walls.push({x:626634.64-village[0],z:village[1]-5054223.95,heading:.062,half:.86,halfWidth:.082});

  // Steer on the measured centre of the service lane. The through
  // road and both links retain their original IDs and destinations.
  const line=shop.pts.map((p,i):Point=>{
    if(!i || i===shop.pts.length-1)return p;
    const a=shop.pts[i-1],b=shop.pts[i+1], [l,r]=edgesAt(lower,shop.along[i]);
    const ratio=(l+r)*.5/dist(a,b);
    return [p[0]+ratio*(b[1]-a[1]),p[1]-ratio*(b[0]-a[0])];
  });
  return {id:shop.road.id,hill:hill.road.id,pts:shop.forward ? line : line.reverse(),
    edges:{nameAtEdge:true,reach:9.66,at(m:number,side:number){
      const station=hill.forward ? m : hill.along.at(-1)!-m;
      if(station<top.edges[0][0] || station>147)return side*hill.road.halfWidth;
      const sign=hill.forward ? 1:-1;
      return sign*edgesAt(top,station)[side*sign<0 ? 0:1];
    }}};
}
