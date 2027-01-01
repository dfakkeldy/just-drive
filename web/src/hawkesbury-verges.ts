import { Destructible, fixtureFaces } from './areas/destructible';
import { matchedStreet } from './hawkesbury-match';
import type { Road } from './roads';
import type { Point, Street } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';
import type { Solid } from './parked';
import type { Lamp } from './street-lanterns';

// Offsets from the surveyed centre, measured toward Summit.
const haroldLights:Point[]=[[48.38,8.09],[124.05,9.77],[188.62,6.51],[257.92,-11.71]];

type Projection = (station: number, right: number) => Point;
const white = [.78,.77,.72] as const;
const faceA = [.26,.21,.17] as const, faceB = [.22,.18,.15] as const;

/** Draw the same run that protects the raised side yard or the drop into a park.
 * Keep the posts, rails and courses on common end points through a bend. */
export function roadsideWalls(street: Street, length: number, point: Projection,
  village: readonly [number, number], surfaces: PaintShape[], walls: Solid[], low: boolean) {
  const runs = [...street.fences ?? [], ...street.masonry ?? []];
  for (const [start, end, side, setback, masonry] of runs) {
    if (end > length || end <= start) continue;
    const count = Math.max(1, Math.round((end - start) / (masonry ? 2 : 3.4)));
    const half = masonry ? .15 : .063;
    const station = (i: number) => start + (end - start) * i / count;
    function section(m: number, n: number, width: number, height: number, base: number,
      top: number, colour: PaintShape['tint']) {
      const a = point(m, side * (setback - width)), b = point(n, side * (setback - width));
      const c = point(n, side * (setback + width)), d = point(m, side * (setback + width));
      const footA = { road: masonry ? point(m, side * (setback - .65)) : point(m, side * setback), face:a, back:d, top:height };
      const footB = { road: masonry ? point(n, side * (setback - .65)) : point(n, side * setback), face:b, back:c, top:height };
      const face = (pts: Point[], y: number[]) => {
        const points = side === 1 ? pts : pts.reverse();
        surfaces.push({ street: street.name, station: m, baseEnd: length, points,
          colour: 'white', tint: colour, fencePost: !masonry && width === half ? true : undefined, heights: side === 1 ? y : y.reverse(),
          foot: points.map(p => p === a || p === d ? footA : footB) });
      };
      face([a,a,b,b], [base,top,top,base]);
      face([d,c,c,d], [base,base,top,top]);
      if (top === height || !masonry) face([d,c,b,a], [top,top,top,top]);
      if (!masonry && n - m < .3) {
        face([a,d,d,a], [base,base,top,top]); face([b,b,c,c], [base,top,top,base]);
      }
    }
    for (let i = 0; i < count; i++) {
      const done = masonry ? undefined : fixture(surfaces,walls,'fence');
      const a = station(i), b = station(i + 1);
      const x = point(a, side * setback), z = point(b, side * setback);
      const [e, n] = point((a+b)/2, side * setback);
      walls.push({ x: e - village[0], z: village[1] - n,
        half: Math.hypot(z[0] - x[0], z[1] - x[1]) / 2 + .03, halfWidth: half,
        heading: Math.atan2(z[0] - x[0], z[1] - x[1]) });
      if (masonry) {
        const rows = low ? 1 : Math.ceil(masonry / .23);
        for (let j = 0; j < rows; j++) section(a, b, half, masonry,
          j ? j * masonry / rows : -.25, j + 1 === rows ? masonry : (j+1) * masonry / rows,
          j % 2 ? faceB : faceA);
      } else {
        const picket=street.name==='J D Maclean Cres';
        const timber=street.name==='Tupper Crt';
        const boards=street.name==='Ryans Road';
        const colour=boards ? [.248,.23,.201] as const : picket ? [.037,.041,.035] as const : timber ? [.39,.24,.115] as const : white;
        const height=timber ? 1.83 : 1.1;
        section(a,a+.13,half,height,-.18,height,colour);
        if(i+1===count)section(b-.13,b,half,height,-.18,height,colour);
        if(boards) {
          for(const bottom of [.13,.32,.51,.7,.89])
            section(a+.11,b-(i+1===count ? .11 : -.02),.036,height,bottom,bottom+.121,colour);
        } else if(timber) {
          section(a+.12,b-.01,.044,height,-.12,1.76,colour);
          if(!low)for(let z=a+.37;z<b-.12;z+=.26)
            section(z,z+.018,.046,height,-.06,1.76,[.26,.15,.072]);
        } else {
          for(const bottom of picket ? [.19,.83] : [.37,.84])
            section(a+.1,b-(i+1===count ? .11 : -.02),.043,height,bottom,bottom+(picket ? .047 : .115),colour);
          if(picket)for(let z=a+.28;z<b-.18;z+=low ? .38 : .206)
            section(z,z+.042,.026,height,.054,.99,colour);
        }
      }
      done?.();
    }
  }
}

// A fixture owns both faces of every panel, including caps and raised trim.
function fixture(paint:PaintShape[],solids:Solid[],type:string) {
  const first=paint.length, start=solids.length;
  return ()=>{
    const owner=new Destructible(type).bind(solids.slice(start));
    for(let i=first;i<paint.length;i++)fixtureFaces.set(paint[i],owner);
  };
}

// Single flagstaff on the grassy edge of the fire department apron.
// Both the stem and its solid follow the measured foot, independently
// of the building model or the terrain exaggeration.
export function stationMast(village:readonly [number,number], paint:PaintShape[], solids:Solid[]) {
  const done=fixture(paint,solids,'pole');
  const e=627927.4,n=5052803.28;
  solids.push({x:e-village[0],z:village[1]-n,half:.1,halfWidth:.1,heading:0});
  const silver=[.46,.49,.52] as const, crimson=[.64,.045,.033] as const;
  const strand=(a:Point,b:Point,lo:number,hi:number,tint:PaintShape['tint'],slant=0)=>{
    for(const [left,right] of [[a,b],[b,a]]){
      const x=left===a?0:slant, y=right===a?0:slant;
      paint.push({street:'Fire station mast',station:0,baseEnd:1,colour:'white',tint,
        points:[left,right,right,left],heights:[lo+x,lo+y,hi+y,hi+x]});
    }
  };
  const post:Point[]=[[e-.073,n-.073],[e-.073,n+.073],[e+.073,n+.073],[e+.073,n-.073]];
  for(let i=0;i<4;i++)strand(post[i],post[(i+1)%4],-.24,10.37,silver);
  const arm=(x:number):Point=>[e-.83*x,n+.56*x];
  strand(arm(-1.83),arm(1.83),6.68,6.73,silver);
  // A short fold in each hanging flag leaves the silver stays visible.
  for(const [x,d,top,colour] of [[0,-1,10.17,crimson],[-1.68,-1,6.58,[.05,.15,.5]],[1.68,1,6.58,[.056,.36,.115]]] as const){
    const a=arm(x),b=arm(x+d*.38),c=arm(x+d*.65);
    strand(a,b,top-.86,top,colour,-.22);
    strand(b,c,top-1.08,top-.22,white,-.22);
    strand(c,arm(x+d*.85),top-1.3,top-.44,colour,-.13);
  }
  done();
}

// Short, red board fence above the corner at Sydney. The bottom follows
// the bank. One continuous solid keeps cars out of the spaces between boards.
export function cornerBoards(village: readonly [number,number], paint: PaintShape[], solids: Solid[], low: boolean) {
  const done=fixture(paint,solids,'fence');
  const a: Point = [628239.9,5052242.43], b: Point = [628248.24,5052251.91];
  const dx=b[0]-a[0], dy=b[1]-a[1], length=Math.hypot(dx,dy);
  const at = (m: number):Point=>[a[0]+m*dx/length,a[1]+m*dy/length];
  const count = low ? 11 : 84;
  const middle=at(length/2);
  solids.push({x:middle[0]-village[0],z:village[1]-middle[1],half:length/2,halfWidth:.072,heading:Math.atan2(dx,dy)});
  for(let i=0;i<count;i++){
    const p=at(i*length/count), q=at((i+1)*length/count-(low?0:.019));
    const tint = i%3===0 ? [.214,.069,.048] as const : [.241,.079,.061] as const;
    const height = !low && i%12===0 ? 1.54 : 1.44;
    for(const [x,y] of [[p,q],[q,p]]) paint.push({street:'Sydney corner',station:i,baseEnd:count,
      points:[x,y,y,x],heights:[-.15,-.15,height,height],tint,colour:'white'});
  }
  done();
}

/** The flagstaff, roadside hoop, chain-link return and hydrant sit behind
 * the kerbs. Their supports join the same collisions as the garden walls. */
export function estateDetails(street:string,point:Projection,village:readonly [number,number],
    paint:PaintShape[],solids:Solid[],low:boolean,lamps:Lamp[]) {
  let finish:(()=>void)|undefined;
  function begin(type:string) {
    finish?.();
    finish=fixture(paint,solids,type);
  }
  drawEstate(street,point,village,paint,solids,low,lamps,begin);
  finish?.();
}

function drawEstate(street:string,point:Projection,village:readonly [number,number],
    paint:PaintShape[],solids:Solid[],low:boolean,lamps:Lamp[],begin:(type:string)=>void) {
  type Tone=NonNullable<PaintShape['tint']>;
  const iron:Tone=[.045,.044,.045],red:Tone=[.54,.054,.036],silver:Tone=[.43,.44,.45],white:Tone=[.76,.76,.71];
  let label=street+' fixtures';
  const mark=(q:Point[],heights:number[],tint:Tone)=>{
    for(const flip of [false,true])paint.push({street:label,baseEnd:407,station:128,colour:'white',
      points:flip ? [...q].reverse() : q,heights:flip ? [...heights].reverse() : heights,tint});
  };
  const panel=(a:Point,b:Point,y:number,top:number,c:Tone,drop=0)=>
    mark([a,b,b,a],[y,y+drop,top+drop,top],c);
  function post([e,n]:Point,r:number,h:number,c:Tone,type='pole') {
    if(type)begin(type);
    const corners:Point[]=[[e-r,n-r],[e+r,n-r],[e+r,n+r],[e-r,n+r]];
    for(let i=0;i<4;i++)panel(corners[i],corners[(i+1)%4],-.21,h,c);
    solids.push({x:e-village[0],z:village[1]-n,heading:0,half:r,halfWidth:r});
  }
  function hoopAt(m:number,offset:number) {
    // A portable net facing the street, short of the driveway.
    const hoop=(u:number,z=0)=>point(m+u,offset-Math.sign(offset)*z);
    post(hoop(0),.067,3.36,iron,'hoop');
    panel(hoop(-.66,.12),hoop(.66,.12),2.77,3.68,[.63,.58,.48]);
    for(const side of [-1,1])panel(hoop(side*.244-.012,.14),hoop(side*.244+.012,.14),3.047,3.339,iron);
    for(const y of [3.046,3.339])panel(hoop(-.252,.14),hoop(.252,.14),y,y+.021,iron);
    const count=low?6:12;
    for(let i=0;i<count;i++){
      const rim=(j:number)=>hoop(.231*Math.sin(j*2*Math.PI/count),.344+.231*Math.cos(j*2*Math.PI/count));
      const a=rim(i),b=rim(i+1);
      panel(a,b,2.97,3.016,red);
      if(!low && i%2===0)panel(a,[a[0]+.016,a[1]+.015],2.62,2.97,white);
    }
  }
  const hydrantAt=(m:number,offset:number)=>hydrant(point(m,offset),point(m,0),
    street==='Straitview Street' && m<10);
  function hydrant(root:Point,road:Point,raised=false) {
    begin('hydrant');
    // The two smaller outlets run parallel to the curb and the large
    // coupling faces the road. Keep the cap level on the steep verges.
    const angle=Math.atan2(road[0]-root[0],road[1]-root[1]);
    const s=Math.sin(angle),c=Math.cos(angle),rise=raised ? .238 : 0;
    const brass:Tone=[.81,.508,.115],ochre:Tone=[.56,.272,.041];
    const enamel:Tone=[.427,.033,.021],lip:Tone=[.33,.014,.011];
    type Vertex=[east:number,north:number,up:number];
    const at=(forward:number,right:number,h:number):Vertex=>
      [root[0]+s*forward+c*right,root[1]+c*forward-s*right,h];
    const face=(p:Vertex[],t:Tone,shade=1)=>{
      paint.push({street:street+' hydrant',baseEnd:407,station:128,colour:'white',levelAt:root,
        points:p.map(([e,n])=>[e,n]),heights:p.map(v=>v[2]),tint:[t[0]*shade,t[1]*shade,t[2]*shade]});
    };
    // Turn a closed sequence of shoulders and rings around a common
    // axis. RoadPaint supplies the opposite face for level hardware.
    type Ring=[position:number,radius:number,tint:Tone];
    const casting=(n:number,profile:Ring[],place:(d:number,u:number,v:number)=>Vertex)=>{
      let prior:Vertex[]=[];
      for(const [d,r,col]of profile){
        const ring=Array.from({length:n},(_,i)=>place(d,r*Math.cos(i*2*Math.PI/n),r*Math.sin(i*2*Math.PI/n)));
        if(!prior.length)face([...ring].reverse(),col,.6);
        else for(let i=0;i<n;i++){
          const j=(i+1)%n;
          face([prior[i],prior[j],ring[j],ring[i]],col,.81+.19*Math.sin((i+.5)*2*Math.PI/n));
        }
        prior=ring;
      }
      face(prior,profile.at(-1)![2]);
    };
    const barrel:Ring[]=[
      [-.24-rise,.096,iron],[.035,.096,iron],[.049,.135,lip],[.125,.135,enamel],
      [.148,.103,red],[.6,.103,enamel],[.624,.122,lip],[.686,.122,red],
      [.738,.105,brass],[.781,.05,brass],[.809,.041,ochre],
    ];
    casting(low?6:8,barrel,(d,u,v)=>at(u,v,d+rise));
    const cap=(end:number,r:number):Ring[]=>[
      [.061,r*.83,lip],[end-.047,r*.83,red],[end-.033,r,ochre],[end-.015,r,brass],[end,r*.716,brass],
    ];
    casting(low?4:8,cap(.207,.078),(d,u,v)=>at(d,u,.478+rise+v));
    for(const side of [-1,1])casting(low?4:6,cap(.188,.056),(d,u,v)=>at(u,side*d,.493+rise+v));
    // The front coupling brings the centre of contact 36 mm forward.
    solids.push({x:root[0]+s*.036-village[0],z:village[1]-root[1]-c*.036,
      heading:angle,half:.171,halfWidth:.188});
  }
  if (street==='Tamarac fence'){
    // Mesh along the open part of the yard and boards behind the screen of trees.
    const run=(a:Point,b:Point,slats:boolean,start=false)=>{
      const dx=b[0]-a[0],dy=b[1]-a[1],distance=Math.hypot(dx,dy);
      const p=(s:number):Point=>[a[0]+s*dx,a[1]+s*dy];
      const count=Math.ceil(distance/2.73),h=slats ? 1.54 : 1.89;
      for(let j=0;j<count;j++){
        begin('fence');
        const u=j/count,v=(j+1)/count,x=p(u),y=p(v);
        for(const z of [.13,h-.076])panel(x,y,z,z+.061,iron);
        if(start && j===0)post(x,.05,h+.043,iron,'');
        post(y,.05,h+.043,iron,'');
        if(slats) {
          const slots=low ? 6 : 12;
          for(let i=0;i<slots;i++){
            const a=u+i*(v-u)/slots,b=u+(i+.91)*(v-u)/slots;
            panel(p(a),p(b),.04,h,[.236,.224,.197]);
          }
        } else if(!low){
          for(let i=0;i<5;i++){
            const l=p(u+i*(v-u)/5),r=p(u+(i+1)*(v-u)/5);
            panel(l,r,.16,.18,silver,h-.25);
            panel(r,l,.16,.18,silver,h-.25);
          }
        }
        const [e,n]=p((u+v)*.5);
        solids.push({x:e-village[0],z:village[1]-n,heading:Math.atan2(dx,dy),half:distance/count/2,halfWidth:.022});
      }
    };
    const corner=point(119.52,11.84),end=point(108.94,11.84);
    run(point(108.94,26.54),end,false,true);
    run(end,corner,false);
    run(corner,point(128.74,11.84),true);
    return;
  }
  if (street==='Provincial parking') {
    for(const [u,v] of [[-5.98,29.63],[-25.57,30.23],[-38.16,29.57]]){
      const here=(x:number,z:number)=>point(u+x,v+z);
      post(here(0,0),.036,1.69,iron,'sign');
      panel(here(-.206,-.046),here(.206,-.046),1.21,1.86,white);
      if(low)continue;
      // The upper panel has a barred P. The smaller plaque sits below it.
      const stroke=(x:number,y:number,s:number,t:number,width:number,tint:Tone,depth:number)=>{
        const r=width/(2*Math.hypot(s-x,t-y)),a=(t-y)*r,b=(x-s)*r;
        mark([here(x-a,depth),here(x+a,depth),here(s+a,depth),here(s-a,depth)],
          [y-b,y+b,t+b,t-b],tint);
      };
      stroke(.047,1.52,.047,1.756,.033,iron,-.067);
      stroke(.047,1.74,-.064,1.74,.031,iron,-.067);
      stroke(-.058,1.754,-.058,1.625,.031,iron,-.067);
      stroke(.047,1.64,-.066,1.64,.031,iron,-.067);
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
        stroke(.161*Math.cos(a),1.64+.161*Math.sin(a),.161*Math.cos(b),1.64+.161*Math.sin(b),.031,red,-.079);
      }
      stroke(.121,1.75,-.121,1.53,.029,red,-.096);
      for(const y of [1.29,1.36])panel(here(-.118,-.073),here(.118,-.073),y,y+.027,iron);
    }
    return;
  }
  if (street==='School service drive'){
    // Both points are in the school frame, perpendicular to the sloping edge.
    hydrant(point(-44.73,-71.91),point(-38.7,-68.4));
    for(const offset of [-64.31,-59.97,-56.74])post(point(-33.29,offset),.081,.94,[.054,.236,.218]);
    for(const [u,v] of [[-33.19,-74.42],[-27.34,-75.61],[-21.46,-72.06]]){
      post(point(u,v),.038,2.12,silver,'sign');
      panel(point(u-.209,v-.045),point(u+.209,v-.045),1.51,2.15,white);
      if(!low)panel(point(u-.159,v-.061),point(u+.159,v-.061),1.96,2.08,red);
    }
    // Three collection bins behind the white truck. The lids pitch
    // down towards the approach and the handles sit on the front.
    for(const u of [-41.51,-44.11,-46.74]){
      begin('bin');
      const body:Tone=[.064,.085,.094];
      const bin=(x:number,z:number)=>point(u+x,-53.06+z);
      const a=bin(-1.056,-.811),b=bin(1.056,-.811),c=bin(1.056,.811),d=bin(-1.056,.811);
      panel(a,b,-.31,1.31,body);panel(c,d,-.31,1.71,body);
      panel(b,c,-.44,1.31,body,.4);panel(a,d,-.44,1.31,body,.4);
      mark([a,b,c,d],[1.31,1.31,1.71,1.71],iron);
      panel(bin(-1.056,-.836),bin(1.056,-.836),1.23,1.34,iron);
      if(!low){
        panel(bin(-.34,-.842),bin(.34,-.842),.69,.96,silver);
        panel(bin(-.65,-.851),bin(.65,-.851),1.14,1.21,iron);
        mark([bin(-.05,-.81),bin(.05,-.81),bin(.05,.81),bin(-.05,.81)],[1.34,1.34,1.74,1.74],body);
      }
      const [x,y]=bin(0,0);
      solids.push({x:x-village[0],z:village[1]-y,heading:Math.atan2(b[0]-a[0],b[1]-a[1]),half:1.056,halfWidth:.85});
    }
    return;
  }
  if (street==='Crandall Drive') {
    hydrantAt(10.99,10.69);
    hydrantAt(183.65,4.68);
    label='Crandall hydrant marker';
    post(point(11.03,10.96),.032,1.9,[.89,.59,.06]);
    post(point(183.66,4.91),.032,1.9,[.89,.59,.06]);
    return;
  }
  if (street==='Pine Ridge Drive') {
    // Face the large coupling across the verge. The lower one stands
    // beyond the asphalt walk and the other two beyond the concrete.
    hydrant([628172.52,5053483.07],point(314.43,0));
    hydrant([628280.36,5053611.21],point(491.13,0));
    hydrant([628556.55,5053779.36],point(819.77,0));
    return;
  }
  if (street==='MacQuarrie Drive') {
    hydrant([628060.27,5053217.63],point(206.83,0));
    label='MacQuarrie hydrant marker';
    post([628060.11,5053217.45],.032,1.9,[.89,.59,.06]);
    return;
  }
  if (street==='Grants Crt') {
    hydrant([628072.65,5053107.42],point(67.98,-1.1));
    label='Grants hydrant marker';
    post([628072.79,5053107.25],.032,1.9,[.89,.59,.06]);
    return;
  }
  if (street==='Nova Crt') {
    hydrantAt(9.59,-8.21);
    return;
  }
  if (street==='Straitview Street') {
    hydrantAt(8.54,-6.37);
    hydrantAt(110.09,-8.39);
    return;
  }
  if (street==='Bourinot Drive') {
    hydrantAt(83.44,4.47);
    hydrantAt(164.09,-4.29);
    hydrantAt(240.94,-5.68);
    return;
  }
  if (street==='Ryans Road') {
    hydrantAt(125.41,4.54);
    label='Ryans hydrant marker';
    post(point(125.49,4.72),.032,1.89,[.89,.59,.06]);
    // The end posts are wider at the pavement than below the cap.
    label='Ryans concrete gate posts';
    for(const [m,off] of [[87.32,4.37],[92.18,4.21],[96.78,4.13]]){
      begin('post');
      const [e,n]=point(m,off);
      const ring=(r:number):Point[]=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>[e+x*r,n+y*r]);
      const base=ring(.256),top=ring(.118);
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        paint.push({street:label,station:m,baseEnd:265.18,colour:'white',
          points:[base[i],base[j],top[j],top[i]],heights:[-.19,-.19,1.21,1.21],tint:[.43,.41,.37]});
      }
      paint.push({street:label,station:m,baseEnd:265.18,colour:'white',points:top,
        heights:[1.21,1.21,1.21,1.21],tint:[.48,.46,.42]});
      solids.push({x:e-village[0],z:village[1]-n,heading:0,half:.256,halfWidth:.256});
    }
    return;
  }
  if (street==='Waye Crt') {
    hydrantAt(57.68,9.69);
    hydrant([628738.91,5052583.71],[628756.04,5052586.02]);
    post([628738.77,5052583.84],.032,1.82,[.94,.64,.085]);
    post(point(57.59,9.85),.032,1.77,[.94,.64,.085]);
    const postBox=point(18.2,-9.78);
    const [e,n]=postBox;
    post(postBox,.44,1.04,[.26,.31,.32],'box');
    panel([e-.47,n-.45],[e+.47,n-.45],.93,1.05,silver);
    return;
  }
  if (street==='Harold Street') {
    hydrantAt(145.63,9.27);
    hydrantAt(281.43,6.48);
    label='Harold hydrant marker';
    const tip=point(281.71,6.53);
    post(tip,.029,1.94,[.87,.64,.097]);
    for(const [i,[m,x]] of haroldLights.entries()){
      const a=point(m,x), [e,n]=point(m,0);
      const stay=i===1 ? undefined : point(m+(i===3 ? 2.18 : 1.96),x+(i===3 ? .84 : .31));
      lamps.push({east:a[0],north:a[1],height:8.64,kind:'timber',circuit:street,stay,
        road:Math.atan2(e-a[0],n-a[1])*180/Math.PI});
    }
    return;
  }
  if (street==='Charles MacLean Road') {
    hydrantAt(116.29,-7.11);
    hydrantAt(193.71,-6.72);
    label='Charles MacLean entrance';
    const cap=(q:Point[],h:number[],tint:Tone)=>paint.push({street:label,baseEnd:407,station:87.12,colour:'white',
      points:[...q].reverse(),heights:[...h].reverse(),tint});
    // Two low lanterns at the gravel drive. Their tapered caps and
    // translucent-looking panes read against the bank in daylight.
    for(const m of [83.37,91.51]){
      post(point(m,7.19),.064,1.24,iron,'lamp');
      const ring=(size:number)=>[point(m-size,7.19-size),point(m+size,7.19-size),
        point(m+size,7.19+size),point(m-size,7.19+size)];
      const rim=ring(.178),glass=ring(.127),peak=ring(.024);
      for(let k=0;k<4;k++){
        const j=(k+1)%4;
        panel(rim[k],rim[j],1.19,1.29,iron);
        panel(glass[k],glass[j],1.29,1.58,[.73,.68,.49]);
        panel(rim[k],rim[j],1.58,1.64,iron);
        cap([rim[k],rim[j],peak[j],peak[k]],[1.64,1.64,1.82,1.82],iron);
        if(!low)panel(rim[k],[(rim[k][0]*.93+rim[j][0]*.07),(rim[k][1]*.93+rim[j][1]*.07)],1.26,1.61,iron);
      }
    }
    // The old two-compartment wooden bin stands uphill of the north lamp.
    begin('bin');
    const box=[point(92.61,6.44),point(94.35,6.44),point(94.35,7.29),point(92.61,7.29)];
    for(let i=0;i<4;i++)panel(box[i],box[(i+1)%4],-.18,1.02,faceA);
    cap(box,[1.02,1.02,1.08,1.08],faceB);
    for(const m of [92.67,93.48,94.29])panel(point(m-.03,6.4),point(m+.03,6.4),.04,1.01,faceB);
    for(const m of [92.81,93.64])panel(point(m,6.37),point(m+.47,6.37),.88,.915,iron);
    const [a,b]=box,dx=b[0]-a[0],dy=b[1]-a[1],[e,n]=point(93.48,6.86);
    solids.push({x:e-village[0],z:village[1]-n,heading:Math.atan2(dx,dy),half:Math.hypot(dx,dy)/2,halfWidth:.46});
    return;
  }
  if (street==='Hillcrest Drive') return hydrantAt(14.4,-12.91);
  if (street==='Hilltop Drive') {
    hydrantAt(303.51,12.02);
    return hydrantAt(503.3,4.11);
  }
  if (street==='MacKenzie Crt') {
    hydrantAt(259.4,-8.41);
    return hoopAt(77.91,8.02);
  }
  if (street==='Davis Drive') return hydrantAt(163.47,-9.33);
  if(street==='Pinecrest Drive'){
    hydrantAt(147.75,7.09);
    // Black privacy mesh across the side lot and along the drive.
    const corner=point(145.47,-5.42);
    for(const b of [point(145.31,-19.57),point(154.2,-5.55)]) {
      begin('fence');
      const [x,n]=corner,dx=b[0]-x,dy=b[1]-n,d=Math.hypot(dx,dy);
      panel(corner,b,.02,1.42,iron);panel(corner,b,1.42,1.46,silver);
      solids.push({x:x+dx/2-village[0],z:village[1]-n-dy/2,heading:Math.atan2(dx,dy),half:d/2,halfWidth:.046});
      if(!low)for(let i=.07;i<d;i+=2.54){
        const e=x+i*dx/d,q=n+i*dy/d;
        panel([e-.044,q+.06],[e+.044,q-.06],-.05,1.56,silver);
      }
    }
    return;
  }
  const staff=point(128.51,-9.92);
  post(staff,.063,6.82,silver);
  const fly=(x:number):Point=>[staff[0]+x*.78,staff[1]-x*.63];
  // The upper flag has red ends and a maple leaf. The lower one
  // carries blue diagonals. Follow the slope of the hanging fabric.
  const flag=(a:number,b:number,y:number,t:number,c:Tone,z=0,drop=-.51)=>{
    for(const face of z===0?[0]:[-1,1]){
      const at=(x:number):Point=>[fly(x)[0]+face*z,fly(x)[1]+face*z];
      panel(at(a),at(b),y-.51*a,y+t-.51*a,c,(b-a)*drop);
    }
  };
  flag(0,.38,5.87,.79,red);flag(.38,1.14,5.87,.79,white);flag(1.14,1.52,5.87,.79,red);
  flag(.727,.798,5.95,.59,red,.018);
  for(const side of [-1,1]) {
    flag(.76+side*.032,.76+side*.161,6.1,.31,red,.018,.27*side-.51);
    flag(.76+side*.157,.76+side*.29,6.12,.22,red,.018,.86*side-.51);
  }
  const blue:Tone=[.038,.137,.58];
  flag(0,1.52,4.86,.79,white);
  flag(.02,1.5,4.86,.12,blue,.018,-.062);
  flag(.02,1.5,5.53,.12,blue,.018,-.958);
  flag(.69,.83,5.15,.21,[.86,.58,.073],.033);

  hoopAt(201.83,-6.67);
}

// Short grass beside the residential pavement. Distances run from
// the first survey point, with the two widths measured from the centre.
type LawnRun = [from: number, to: number, left: number, right: number];
const frontages: [name: string, length: number, points: number,
    start: Point, middle: Point, finish: Point, ...runs: LawnRun[]][] = [
  ['Maclaughlin Drive',286.85,72,[627248.71,5053173.84],[627341.90,5053063.89],[627424.91,5052948.14],
    [0,186,13,14],[186,245,12,7],[245,287,12,13]],
  ['Maclaughlin Drive',89.38,23,[627424.91,5052948.14],[627459.62,5052974.69],[627495.91,5053002.44],[0,90,12,12]],
  ['Maclaughlin Drive',74.42,19,[627424.91,5052948.14],[627445.44,5052918.32],[627467.11,5052886.84],[0,71,13,10]],
  ['Rose Street',285.85,72,[628442.51,5052015.04],[628499.08,5052146.40],[628560.61,5052274.34],
    [0,132,12,11],[132,286,13,13]],
  ['Macleod Ave',271.73,69,[628820.71,5052165.14],[628869.03,5052289.40],[628792.01,5052309.64],
    [0,185,10,11],[185,272,11,15]],
  ['Stirling Street',84.74,22,[628869.58,5052277.80],[628913.86,5052274.26],[628953.29,5052266.78],[0,85,11,10]],
  ['Cameron Crt',55.56,15,[628854.71,5052216.84],[628880.41,5052206.29],[628906.11,5052195.74],[0,56,10,11]],
  ['Langley Crt',124.55,32,[627983.21,5053310.54],[627930.72,5053273.43],[627881.51,5053238.64],[0,125,13,12]],
  // Leave the wooded entrance and the scrub above the White Birch bend.
  ['Chiavari Close',135.88,35,[628797.10,5053655.62],[628830.36,5053714.86],[628864.72,5053773.47],
    [46,107,14,14],[107,134,0,11]],
  ['White Birch Drive',164.63,42,[627603.41,5052645.50],[627667.88,5052607.94],[627735.08,5052654.64],
    [0,77,10,11],[77,116,0,13],[116,165,8,11]],
];

export function mowFrontages(roads: readonly Road[], mark: (east: number, north: number) => void) {
  for (const [name, length, count, a, mid, b, ...runs] of frontages) {
    const line = matchedStreet({
      name, ends: [a,b], surveyedLength: length, walks: [], drives: [], grates: [], crossings: [],
      junctionTrace: [[0,...a], [Math.floor(count/2),...mid], [count-1,...b]],
    }, roads);
    if (!line || line.pieces[0].kind !== 2 || line.pieces[0].halfWidth !== 3 ||
        Math.abs(line.end-length) > .05) continue;
    // Sample inside the existing two-metre grass grid. No changes to
    // the road, the tree clearance flags or the surface under the car.
    const {pts, along} = line;
    const at = (m: number): Point => {
      const s = Math.max(0, Math.min(line.end, m));
      let i = 1;
      while (along[i] < s) i++;
      const t = (s-along[i-1])/(along[i]-along[i-1]);
      const [e,n] = pts[i-1];
      return [e+t*(pts[i][0]-e), n+t*(pts[i][1]-n)];
    };
    for (const [from, to, left, right] of runs) {
      for (let m=from; m<to && m<line.end; m++) {
        // Use the tangent across the bend so adjacent rows meet on the outside.
        const [e,n] = at(m), p = at(m-2), q = at(m+2);
        const dx = q[0]-p[0], dy = q[1]-p[1], span = Math.hypot(dx,dy);
        if (span < .001) continue;
        for (let offset=-left; offset<=right; offset++) {
          if (Math.abs(offset)<3) continue;
          mark(e+dy*offset/span, n-dx*offset/span);
        }
      }
    }
  }
}
