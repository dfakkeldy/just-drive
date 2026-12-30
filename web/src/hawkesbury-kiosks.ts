import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import type { PaintShape } from './road-paint-rules';
import type { Solid } from './parked';
import type { Point } from './hawkesbury-survey';
import { frameToMap } from './site-kit';
import { houseElevation } from './hawkesbury-gables';
import { openSite } from './hawkesbury-court-roads';
import { matchedStreet } from './hawkesbury-match';
import { waterStreet } from './hawkesbury-quayside';

// Two small timber booths between the visitor centre and the platform.
// The November drive shows a bare side wall and an open gap between them.
const huts=[
  {e:627560.23,n:5052433.92,az:237.5,floor:2.425,cyan:true},
  {e:627565.65,n:5052426.16,az:236,floor:2.397,cyan:false},
];
const length=4.84,width=3.64,eave=2.47,ridge=3.238;
const reach=1.389,postFront=reach+.016,postBack=reach-.079,postWidth=.097;
const projection=(b:Building)=>{
  const [x,y]=frameToMap({e:b.x,n:b.y,az:b.axisDeg},.696,0);
  return {x,y,ground:b.ground,axisDeg:b.axisDeg,length:6.69,width:4.23,eave,ridge:ridge+.13};
};

export function harbourKiosks(buildings:readonly Building[],roads:readonly Road[],survey:readonly Building[]){
  const cabins=new Map<Building,boolean>();
  const [line,loop]=waterStreet.map(s=>matchedStreet(s,roads));
  if(!line || !loop || ![line,loop].every(({pieces:[r]})=>r.kind===2 && r.halfWidth===3 &&
    !r.washboard && roads.filter(p=>p.id===r.id).length===1))return cabins;
  const ends=[line.pts.at(-1)!,loop.pts[0],loop.pts.at(-1)!];
  if(ends.some(p=>ends.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>.001)))return cabins;
  const walls=[...buildings,...survey];
  let id=walls.reduce((n,b)=>Math.max(n,b.id,b.buildingId??0),0);
  if(!Number.isSafeInteger(id+huts.length))return cabins;
  for(const h of huts){
    const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>frameToMap(h,u*length/2,v*width/2));
    const b:Building={id:++id,x:h.e,y:h.n,axisDeg:h.az,ground:h.floor,length,width,eave,ridge,
      footprint,confidence:1,roof:'gable',kind:'shed',shape:'block'};
    const p=projection(b);
    if(openSite(roads,walls,p.x,p.y,h.az*Math.PI/180,p.length/2,p.width/2))cabins.set(b,h.cyan);
  }
  return cabins;
}

const trim='#fffcef',metal='#909697',door='#f7f5ee';
export function kioskFronts(list:readonly Building[],cabins:Map<Building,boolean>,
    fronts:Map<Building,Facade>,low:boolean,scale:number){
  const cover=[];
  for(const [b,cyan] of cabins){
    if(!list.includes(b)){cabins.delete(b);continue;}
    const {f,panel,box,at,foot,glass,span}=houseElevation(b,1,true,low,scale);
    // The deep default block walls show through the far side of the
    // bank in the low-detail water view. End at the foot of the deck.
    f.footDepth=-foot;
    f.wall=cyan?'#35d9e2':'#ffe067';f.roof=metal;
    const deck=.135;
    box(0,width+.112,-.014,reach+.028,foot,deck,'#b28d63');
    for(const sign of [-1,1] as const){
      const dx=sign*span;
      box(dx,.097,-.016,reach+.056,2.308,2.477,trim);
      box(dx,postWidth,postBack,postFront,deck,2.377,trim);
      box(dx,.117,-length-.02,.044,2.353,eave+.002,trim);
      for(const d of [-length,0])box(dx,.086,d-.041,d+.043,foot,2.39,trim);
      const slope=(x:number)=>ridge+.083-Math.abs(x)*(ridge-eave)/span;
      const edge=sign*(span+.145),y=slope(edge),tip=slope(0);
      f.sheets!.push([[at(0,-length-.12,tip),at(edge,-length-.12,y),
        at(edge,reach+.146,y),at(0,reach+.146,tip)],metal],
        [[at(0,-length-.12,tip),at(edge,-length-.12,y),at(edge,-length-.12,y-.13),at(0,-length-.12,tip-.13)],trim],
        [[at(0,reach+.146,tip),at(edge,reach+.146,y),at(edge,reach+.146,y-.13),at(0,reach+.146,tip-.13)],trim],
        [[at(edge,-length-.12,y),at(edge,reach+.146,y),at(edge,reach+.146,y-.13),at(edge,-length-.12,y-.13)],trim]);
      if(!low){
        // The ridges run down each slope to the eave.
        for(let i=0;i<10;i++){
          const d=-length+.36+i*.659;
          f.sheets!.push([[at(0,d,tip+.025),at(edge,d,y+.025),
            at(edge,d+.048,y+.025),at(0,d+.048,tip+.025)],'#b4bbb9']);
        }
        for(let i=0;i<11;i++){
          const h=.217+i*.189;
          f.panels.push([false,sign,-length/2+.057,length/2-.059,h,h+.031,
            cyan?'#31c5d0':'#f0d067',.012]);
        }
      }
    }
    box(0,width+.1,reach-.02,reach+.06,2.332,2.434,trim);
    if(cyan){
      panel(0,1.973,deck,2.205,trim);
      for(const x of [-.462,.462]){
        panel(x,.902,deck,2.119,door,.083);
        glass(x,.674,1.111,.865,1,.092);
        panel(x,.674,1.607,1.668,trim,.142);
        panel(x*.2,.069,1.004,1.085,'#625e57',.153);
      }
      panel(.015,.028,deck,2.11,'#8a8880',.124);
      for(const x of [-.581,.581])panel(x,.77,2.209,2.331,'#255355',.086);
      panel(1.332,.25,1.35,1.684,'#234047',.082);
    }else{
      panel(.83,1.117,deck,2.2,trim);
      panel(.83,.977,deck,2.123,door,.085);
      glass(.83,.61,1.17,.724,1,.098);
      glass(-.779,1.174,.981,1.086,2);
      panel(-.779,1.132,1.025,2.021,'#dfd9b5',.141);
      panel(-.779,.058,1.025,2.021,trim,.181);
      box(-.779,1.36,.062,.325,.837,.947,trim);
    }
    fronts.set(b,f);
    cover.push(projection(b));
  }
  return cover;
}

const tables=[
  [627555.76,5052438.18,142.2,130.77],[627559.14,5052439.83,145,131.08],
  [627562.05,5052430.73,54,140.75],[627563.36,5052428.83,52,143.11],
];

// The blue picnic tables have two open ends. The top, benches and
// braces use the same terrain samples and local axes as the car contact.
export function kioskFixtures(buildings:readonly Building[],roads:readonly Road[],
    village:readonly number[],paint:PaintShape[],walls:Solid[],low:boolean){
  const isHut=(b:Building)=>b.shape==='block' && b.kind==='shed' && b.length===length &&
    b.width===width && b.ridge===ridge && b.eave===eave && b.roof==='gable' &&
    huts.some(h=>h.e===b.x && h.n===b.y && h.az===b.axisDeg && b.ground===h.floor);
  const stands=buildings.filter(isHut);
  for(const b of stands){
    const frame={e:b.x,n:b.y,az:b.axisDeg};
    for(const side of [-1,1]){
      const [e,n]=frameToMap(frame,(length+postBack+postFront)/2,side*width/2);
      walls.push({x:e-village[0],z:village[1]-n,heading:b.axisDeg*Math.PI/180,
        half:(postFront-postBack)/2,halfWidth:postWidth/2});
    }
  }
  if(stands.length!==2)return;
  const neighbours=buildings.filter(b=>!isHut(b));
  const tint=[.021,.145,.357] as const,cut=[.025,.087,.237] as const;
  for(const [e,n,az,station] of tables){
    const heading=az*Math.PI/180;
    if(!openSite(roads,neighbours,e,n,heading,.946,.846))continue;
    walls.push({x:e-village[0],z:village[1]-n,heading,half:.946,halfWidth:.846});
    const at=(u:number,v:number):Point=>frameToMap({e,n,az},u,v);
    function board(p:Point,q:Point,bottom:number,top:number){
      for(const [a,b] of [[p,q],[q,p]])paint.push({street:'Water Street tables',baseEnd:324.45,station,
        colour:'white',tint:cut,points:[a,b,b,a],heights:[bottom,bottom,top,top]});
    }
    for(const [v,w,y] of [[0,.342,.759],[-.687,.141,.42],[.687,.141,.42]]){
      const a=at(-.936,v+w),b=at(.936,v+w),c=at(.936,v-w),d=at(-.936,v-w);
      paint.push({street:'Water Street tables',baseEnd:324.45,station,colour:'white',tint,points:[a,b,c,d],lift:y});
      board(a,b,y-.064,y);board(c,d,y-.064,y);
      if(!low){board(b,c,y-.064,y);board(d,a,y-.064,y);}
    }
    for(const u of [-.645,.645]){
      board(at(u,-.808),at(u,.808),.274,.369);
      for(const side of [-1,1]){
        const v=side*.273;
        board(at(u-.044,v),at(u+.044,v),-.052,.725);
        if(!low)board(at(u,v-.061),at(u,v+.061),-.052,.725);
      }
    }
  }
}
