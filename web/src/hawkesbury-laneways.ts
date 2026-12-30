import type { SchoolLane } from './hawkesbury-buswalk';
import type { ShopLane } from './hawkesbury-thicket';
import { railwayRoad } from './railway-road';
import type { Road } from './roads';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { ObservedRoadSign } from './road-signs';
import type { Lamp } from './street-lanterns';
import type { Point } from './hawkesbury-survey';
import { edgesAt, type Profile, type StreetField } from './hawkesbury-road-field';

type Lane=Pick<Profile,'edges'|'curbs'|'wear'> & {trace:Point[];half:number};

// The access roads have no street names. Match every point so a
// similar track, a changed bend or an extended road is left alone.
const court:Lane={
  trace:[
    [628320.81,5053013.84],[628317.6,5053011.48],[628314.7,5053008.83],[628312.42,5053005.62],
    [628310.33,5053002.26],[628308.24,5052998.87],[628306.16,5052995.48],[628304.07,5052992.09],
    [628301.89,5052988.77],[628299.57,5052985.57],[628297.04,5052982.54],[628294.32,5052979.67],
    [628291.43,5052976.94],[628288.44,5052974.31],[628285.39,5052971.75],[628282.29,5052969.26],
    [628279.14,5052966.93],[628275.91,5052964.92],[628272.61,5052963.53],[628269.28,5052963.04],
    [628266.02,5052963.62],[628262.95,5052965.22],[628260.13,5052967.58],[628257.53,5052970.42],
    [628255.06,5052973.5],[628252.64,5052976.66],[628250.25,5052979.86],[628247.86,5052983.05],
    [628245.48,5052986.25],[628243.09,5052989.44],[628240.7,5052992.64],[628238.31,5052995.84],
    [628235.92,5052999.03],[628233.53,5053002.23],[628231.15,5053005.43],[628228.76,5053008.62],
    [628226.37,5053011.82],[628223.98,5053015.02],[628221.59,5053018.21],[628219.21,5053021.41],
    [628216.82,5053024.61],[628214.45,5053027.82],[628212.08,5053031.03],[628209.73,5053034.25],
    [628207.39,5053037.49],[628205.06,5053040.73],[628202.74,5053043.97],[628200.42,5053047.22],
    [628198.1,5053050.46],[628195.77,5053053.71],[628193.45,5053056.95],[628191.13,5053060.2],
    [628188.81,5053063.44],
  ],
  half:3.22,curbs:[[41.68,196.47]],wear:[[6,29],[76,195]],
  edges:[[0,-6.44,6.08],[11.74,-5.22,5.32],[29.2,-5.9,4.58],[38.7,-4.01,3.92],
    [51.72,-4.42,3.84],[62.5,-4.87,4.09],[69,-5.16,4.63],[76.43,-5.1,4.18],
    [87.6,-4.21,3.84],[100,-4.05,3.62],[140,-3.62,3.44],[170,-3.59,3.39],
    [192,-3.31,3.85],[199,-4.16,4.32],[204.13,-5.74,5.75]],
};
const rear:Lane={
  trace:[
    [628298.41,5052982.44],[628295.85,5052985.49],[628293.29,5052988.53],[628290.73,5052991.58],
    [628288.18,5052994.62],[628285.62,5052997.67],[628283.06,5053000.71],[628280.5,5053003.76],
    [628277.94,5053006.8],[628275.38,5053009.85],[628272.82,5053012.89],[628270.27,5053015.94],
    [628267.71,5053018.98],[628265.15,5053022.03],[628262.59,5053025.07],[628260.03,5053028.12],
    [628257.47,5053031.16],[628254.91,5053034.21],[628252.35,5053037.23],[628249.75,5053040.18],
    [628247.08,5053042.91],[628244.24,5053045.15],[628241.18,5053046.57],[628237.92,5053046.97],
    [628234.53,5053046.35],[628231.15,5053044.93],[628227.8,5053043.02],[628224.49,5053040.89],
    [628221.22,5053038.63],[628217.95,5053036.37],[628214.68,5053034.11],[628211.41,5053031.84],
  ],
  half:2.14,curbs:[],wear:[[9,76]],
  edges:[[0,-3.6,5.5],[10.72,-3.58,4.02],[24,-3.49,3.51],[36.15,-3.21,2.73],
    [52.34,-2.26,3.02],[69,-1.91,2.96],[77.12,-1.46,3.7],
    [82,-.76,4.13],[87,-.37,4.64],[91,-.44,4.83],[96,-1.9,4.48],
    [105,-3.19,3.31],[115,-3.59,3.44],[120.43,-4.1,4.19]],
};
const school:Lane={
  trace:[
    [629268.81,5053525.94],[629272.7,5053526.8],[629276.59,5053527.67],[629280.48,5053528.53],
    [629284.37,5053529.4],[629288.26,5053530.26],[629292.15,5053531.13],[629296.05,5053531.99],
    [629299.94,5053532.86],[629303.83,5053533.72],[629307.72,5053534.59],[629311.61,5053535.45],
    [629315.5,5053536.32],[629319.39,5053537.18],[629323.28,5053538.05],[629327.17,5053538.91],
    [629331.06,5053539.78],[629334.95,5053540.64],[629338.84,5053541.51],[629342.73,5053542.37],
    [629346.63,5053543.24],[629350.52,5053544.1],[629354.41,5053544.96],[629358.3,5053545.83],
    [629362.19,5053546.69],[629366.08,5053547.56],[629369.97,5053548.42],[629373.86,5053549.29],
    [629377.75,5053550.15],[629381.64,5053551.02],[629385.53,5053551.88],[629389.42,5053552.75],
    [629393.31,5053553.61],[629397.21,5053554.48],[629401.1,5053555.34],[629404.99,5053556.21],
    [629408.88,5053557.07],[629412.77,5053557.94],[629416.66,5053558.8],[629420.55,5053559.67],
    [629424.44,5053560.53],[629428.33,5053561.4],[629432.22,5053562.26],[629436.11,5053563.13],
    [629440.0,5053563.99],
  ],
  half:3.42,curbs:[[72.9,172]],wear:[[94.88,174]],
  edges:[[-4.78,-3.85,5.7],[18,-3.89,5.76],[48,-3.81,5.94],[69,-4.18,6.01],
    [91.2,-4.43,5.38],[111,-3.95,4.28],[145.06,-3.77,3.97],
    [160.52,-3.52,3.63],[169.2,-3.3,3.55],[175.38,-4.92,4.06]],
};
const bus:Lane={
  trace:[
    [629249.61,5053518.54],[629251.35,5053514.95],[629253.19,5053511.41],[629255.39,5053508.1],
    [629257.89,5053505.02],[629260.55,5053502.09],[629263.35,5053499.28],[629266.32,5053496.63],
    [629269.4,5053494.11],[629272.57,5053491.69],[629275.82,5053489.38],[629279.15,5053487.2],
    [629282.57,5053485.17],[629286.09,5053483.36],[629289.72,5053481.85],[629293.44,5053480.73],
    [629297.24,5053480.1],[629301.05,5053480.06],[629304.8,5053480.66],[629308.41,5053481.87],
    [629311.83,5053483.64],[629315.02,5053485.86],[629317.97,5053488.44],[629320.71,5053491.28],
    [629323.23,5053494.34],[629325.52,5053497.57],[629327.59,5053500.95],[629329.4,5053504.46],
    [629330.93,5053508.1],[629332.18,5053511.85],[629333.15,5053515.69],[629333.89,5053519.59],
    [629334.47,5053523.54],[629334.96,5053527.5],[629335.34,5053531.47],[629335.62,5053535.46],
    [629335.91,5053541.44],
  ],
  half:2.91,curbs:[[16.4,141.5]],wear:[],
  edges:[[-4.74,-4.62,4.57],[15,-3.21,3.87],[36,-3.05,3.52],[49,-3.24,3.53],
    [68,-2.99,6.37],[87,-3.33,4.98],[104,-3.04,4.31],[126,-3.16,4.6],
    [136,-3.68,4.24],[144.02,-5.13,5.9]],
};
const industrial:Lane={
  trace:[
    [629226.81,5052277.95],[629228.29,5052281.66],[629230.05,5052285.18],[629232.61,5052288.13],
    [629235.35,5052290.98],[629238.03,5052293.9],[629240.67,5052296.88],[629243.26,5052299.91],
    [629245.81,5052302.99],[629248.32,5052306.1],[629250.83,5052309.22],[629253.33,5052312.34],
    [629255.83,5052315.47],[629258.33,5052318.59],[629260.83,5052321.71],[629263.33,5052324.84],
    [629265.83,5052327.96],[629268.32,5052331.09],[629270.82,5052334.21],[629273.32,5052337.33],
    [629275.82,5052340.46],[629278.32,5052343.58],[629280.82,5052346.7],[629283.32,5052349.83],
    [629285.82,5052352.95],[629288.32,5052356.08],[629290.82,5052359.2],[629293.32,5052362.32],
    [629295.82,5052365.45],[629298.32,5052368.57],[629302.06,5052373.26],
  ],
  half:3.1,curbs:[],wear:[[7,120]],
  edges:[[-4.4,-4.11,5.49],[9.25,-3.57,5.36],[21.65,-3.31,4.48],[41.12,-3.61,4.29],
    [63.49,-3.49,3.83],[91.12,-3.87,3.59],[106.4,-4.26,4.07],[114,-6.24,5.59],
    [121.74,-6.37,5.83]],
};

const dist=([e,n]:Point,[x,y]:Point)=>Math.hypot(x-e,y-n);
function same(r:Road,trace:Point[],reverse:boolean){
  return r.pts.length===trace.length && trace.every((p,i)=>dist(p,r.pts[reverse ? trace.length-1-i : i])<.014);
}
function original(r:Road) {
  return !r.bridge && !r.washboard && !r.pavement && !r.correction && !r.taper && !r.openRange && !railwayRoad(r);
}
function junction(roads:readonly Road[],name:string,size:number,kind:number,trace:Point[]){
  const found=roads.filter(r=>r.pts.length===size && r.pts.some((_,i)=>
      trace.every((p,j)=>!!r.pts[i+j] && dist(p,r.pts[i+j])<.014) ||
      trace.every((p,j)=>!!r.pts[i-j] && dist(p,r.pts[i-j])<.014)));
  const [road]=found;
  return found.length===1 && road.name===name && road.kind===kind && road.halfWidth===(kind===3 ? 2.6 : 3) &&
    original(road) && roads.filter(r=>r.id===road.id).length===1;
}

export function fitLaneways(roads:readonly Road[],field:StreetField,lots:LotPaint[],
  paint:PaintShape[],signs:ObservedRoadSign[],lamps:Lamp[],grounds?:(drive:number)=>void,workshop?:(point:ShopLane)=>void,
  schoolPaths?:(entry:SchoolLane,bus:SchoolLane)=>void){
  const fitted=new Map<number,{pts:Point[];half:number}>();
  function fit(lane:Lane) {
    const {trace,half}=lane;
    const matches=roads.filter(r=>same(r,trace,false)||same(r,trace,true));
    if(matches.length!==1 || roads.filter(r=>r.id===matches[0].id).length!==1)return;
    const [road]=matches;
    if(road.name!==null || road.kind!==4 || road.halfWidth!==1.5 || !original(road))return;
    const forward=same(road,trace,false);
    const pts=forward ? road.pts : [...road.pts].reverse(),along=[0];
    for(let i=1;i<pts.length;i++)along.push(along[i-1]+dist(pts[i-1],pts[i]));
    const profile:Profile={...lane,plain:true,refit:4};
    field.add(pts,along,profile,forward ? 1 : -1);
    // Keep the existing graph connections. The rear service drive must
    // bend away from the north corner of the long building.
    const centre=pts.map(([e,n],i):Point=>{
      if(i===0 || i===pts.length-1)return [e,n];
      const [a,b]=pts[i-1],[x,y]=pts[i+1], [l,r]=edgesAt(profile,along[i]);
      const f=(l+r)*.5/Math.hypot(x-a,y-b);
      return [e+f*(y-b),n-f*(x-a)];
    });
    fitted.set(road.id,{pts:forward ? centre : centre.reverse(),half});
    function point(m:number,d:number):Point{
      let i=1;
      while(i<along.length-1 && m>along[i])i++;
      const [e,n]=pts[i-1],[x,y]=pts[i],s=along[i]-along[i-1];
      const a=(x-e)/s,b=(y-n)/s,t=m-along[i-1];
      return [e+a*t+b*d,n+b*t-a*d];
    }
    const stripe=(a:number,b:number,l:number,r:number)=>{
      // Points run counter-clockwise in map coordinates.
      const points=[point(a,l),point(a,r),point(b,r),point(b,l)];
      paint.push({street:'Access road '+road.id,station:a,baseEnd:along.at(-1)!,points,colour:'white',lift:.024});
    };
    return {id:road.id,point,stripe,edge:(m:number)=>edgesAt(profile,m)[1]};
  }
  if(junction(roads,'MacQuarrie Drive Extension',32,2,[[628312.09,5053018.84],[628315.58,5053016.84],[628320.81,5053013.84]]) &&
      junction(roads,'MacQuarrie Drive Extension',107,3,[[628320.81,5053013.84],[628324.78,5053013.45],[628328.64,5053012.76]]) &&
      junction(roads,'MacSween Street',256,2,[[628185.84,5053061.13],[628189.08,5053063.48],[628192.32,5053065.84]])){
    const front=fit(court);
    if(front){
      grounds?.(front.id);
      fit(rear);
      front.stripe(196.46,196.93,-3.52,3.92);
      for(const m of [128.7,154.03]){
        for(const station of [m-.91,m+.81])front.stripe(station,station+.1,-3.64,3.32);
        for(let i=0;i<8;i++)front.stripe(m-.81,m+.81,-3.58+i*.94,-3.47+i*.94);
      }
    }
  }
  if(junction(roads,'Tamarac Drive',292,2,[[629441.04,5053558.38],[629440.29,5053562.31],[629439.48,5053566.23]])){
    const entry=fit(school);
    if(entry){
      const {point,stripe,id}=entry;
      const loop=fit(bus);
      if(loop){
        schoolPaths?.(entry,loop);
        // Patch the western end where the two mapped traces stop short.
        lots.push({surface:1,ring:[point(-23,-1.6),point(-15,-3.2),point(1,-3.9),
          point(1,5.68),point(-10,6.23),point(-18,8.69),point(-24,7.4)]});
      }
      lots.push({surface:1,ring:[point(-5,3.82),point(60.63,3.8),point(60.42,12.13),point(-5,11.62)]});
      for(let i=0;i<25;i++)stripe(-4+i*2.64,-3.902+i*2.64,6.31,11.57+i*.016);
      for(const s of [76.77,78.86])stripe(s,s+.116,-4.02,5.88);
      for(let i=0;i<10;i++)stripe(76.88,78.86,-3.78+i,-3.596+i);
      signs.push({road:'',unnamedRoad:id,kind:'stop',exact:true,at:point(166.11,4.82),bearing:77.47,side:1});
    }
  }
  if(junction(roads,'Paint Street',378,2,[[629297.76,5052376.05],[629301.07,5052373.8],[629304.37,5052371.54]])){
    const shop=fit(industrial);
    if(shop){
      workshop?.(shop.point);
      shop.stripe(112.15,112.74,-.41,3.84);
      signs.push({road:'',unnamedRoad:shop.id,kind:'stop',exact:true,at:shop.point(112.42,6.46),bearing:38.65,side:1});
      const posts:Point[]=[[629237.75,5052299.75],[629250,5052315.25],[629262,5052330.62],
        [629274.25,5052346.38],[629286.88,5052362.38]];
      for(const [east,north] of posts)lamps.push({east,north,kind:'straight',height:7.28,road:128.64});
    }
  }
  return fitted;
}
