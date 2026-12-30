import type { Building,Facade } from './buildings';
import type { LotPaint } from './paved';
import type { Decals } from './port-hawkesbury';
import type { Point } from './hawkesbury-survey';
import type { Road } from './roads';
import { frameToMap } from './site-kit';
import { lettering } from './hawkesbury-letters';
import { openSite } from './hawkesbury-court-roads';
import { plazaBlock } from './hawkesbury-arcade';

const glass='#2f4147',metal='#48526a',red='#a33e35',brick='#946d53',white='#eeeae1';
const depth=2.48,length=10.45,top=6.54;
function wings(list:readonly Building[]) {
  const main=plazaBlock(list);
  if(!main)return;
  const one=(e:number,n:number,l:number,w:number,h:number,r:number,g:number)=>{
    const found=list.filter(b=>b.buildingId===main.id && b.id!==main.id && b.shape==='block' &&
      b.roof==='flat' && Math.hypot(b.x-e,b.y-n)<.025 && Math.abs(b.axisDeg-main.axisDeg)<.024 &&
      Math.abs(b.length-l)<.025 && Math.abs(b.width-w)<.025 &&
      Math.abs(b.eave-h)<.025 && Math.abs(b.ridge-r)<.025 && Math.abs((b.floorGround??b.ground)-g)<.025);
    return found.length===1 && list.filter(b=>b.id===found[0].id).length===1 ? found[0] : undefined;
  };
  const side=one(628376.54,5052772.15,34.87,23.98,4.42,4.51,39.8);
  const door=one(628374.31,5052755.56,24.91,7.99,5.2,6.4,39.78);
  const rear=one(628424.93,5052805.29,94.66,14.99,5.12,5.22,39.77);
  const loading=list.filter(b=>b.buildingId===main.id && b.shape==='block' && b.roof==='flat' &&
    Math.hypot(b.x-628330.55,b.y-5052732.38)<.025 && Math.abs(b.axisDeg-24.96)<.025 &&
    Math.abs(b.width-6.97)<.025 && Math.abs(b.length-48.96)<.025 &&
    Math.abs(b.eave-7.28)<.025 && Math.abs(b.ridge-7.79)<.025 &&
    Math.abs((b.floorGround??b.ground)-39.89)<.025);
  const food=list.filter(b=>b.buildingId===main.id && b.shape==='block' && b.roof==='flat' &&
    Math.hypot(b.x-628356.14,b.y-5052725.98)<.025 && Math.abs(b.axisDeg-24.96)<.025 &&
    Math.abs(b.width-44.84)<.025 && Math.abs(b.length-60.96)<.025 &&
    Math.abs(b.eave-7.32)<.025 && Math.abs(b.ridge-7.9)<.025 &&
    Math.abs(b.ground-39.65)<.025 && (b.floorGround===undefined || Math.abs(b.floorGround-39.91)<.025));
  return side && door && rear && loading.length===1 && food.length===1 &&
      food[0].id!==loading[0].id && list.filter(b=>b.id===food[0].id).length===1 &&
      list.filter(b=>b.id===loading[0].id).length===1 ?
    {main,side,door,rear,loading:loading[0],food:food[0]} : undefined;
}

// The red entrance cuts diagonally across the inside corner of the L.
// Give the glass a real contact wall and share the mall's damage owner.
export function marketCorner(list:readonly Building[],survey:readonly Building[],roads:readonly Road[]){
  const a=wings(list),s=wings(survey);
  if(!a || !s || a.main.id!==s.main.id || a.side.id!==s.side.id ||
      a.rear.id!==s.rear.id || a.door.id!==s.door.id || a.food.id!==s.food.id || a.loading.id!==s.loading.id)return;
  const {main}=a,axisDeg=main.axisDeg-45;
  const frame={e:main.x,n:main.y,az:main.axisDeg};
  const [x,y]=frameToMap(frame,-60.7,20.06);
  const walls=list.concat(survey);
  const id=walls.reduce((k,b)=>Math.max(k,b.id,b.buildingId??0),0)+1;
  const other=walls.filter(b=>![a.main,a.side,a.rear,s.main,s.side,s.rear].includes(b));
  if(!roads.length || !Number.isSafeInteger(id) || !openSite(roads,other,x,y,axisDeg*Math.PI/180,length/2,3.5))return;
  const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,z])=>
    frameToMap({e:x,n:y,az:axisDeg},u*length/2,z*depth/2));
  const corner:Building={id,buildingId:main.id,x,y,ground:main.floorGround??main.ground,
    length,width:depth,axisDeg,kind:'large',roof:'flat',shape:'block',
    eave:top-.16,ridge:top,footprint,confidence:1};
  return {...a,corner};
}

export function marketFronts(list:readonly Building[],market:ReturnType<typeof marketCorner>,
    fronts:Map<Building,Facade>,low:boolean){
  if(!market || !Object.values(market).every(p=>list.includes(p)))return [];
  const {side,door,corner}=market;
  function shop(b:Building) {
    const end=b!==corner;
    const out:Facade={panels:[],strokes:[],blocks:[],sheets:[],wall:brick,roof:'#77797b'};
    const strip=(u:number,w:number,y:number,h:number,tint:string|null,d:number)=>{
      const x=end ? -u : u;
      out.panels.push([end,1,x-w/2,x+w/2,y,h,tint,d]);
    };
    const doors=(at:number,n:number,w:number)=>{
      strip(at,w+.24,0,2.31,white,.031);
      for(let i=0;i<n;i++){
        const x=at-w/2+w*(i+.5)/n;
        strip(x,w/n-.066,.097,2.222,null,.061);
        if(!low){
          strip(x,w/n-.064,1.034,1.114,white,.09);
          strip(x,w/n-.064,1.82,1.868,'#b8bdc0',.09);
        }
      }
    };
    if(!end){
      strip(0,length,2.65,top-.094,red,.038);
      strip(0,length,top-.094,top,'#753533',.057);
      if(!low)for(let i=0;i<34;i++)strip(-5.05+.305*i,.038,2.65,top-.11,'#893732',.066);
      lettering('HART',5.18,1.372,.228,ps=>{
        out.strokes.push([false,1,ps.map(([u,v])=>[u-.93,v+3.646]),white,.113]);
      });
      doors(-2.145,2,1.68);doors(-.16,2,1.68);
      for(const x of [-3.99,1.69,3.81]){
        strip(x,1.045,.19,2.33,red,.03);
        for(const y of [.29,1.32])strip(x,.88,y,y+.85,glass,.067);
      }
      // The triangular infill behind the portal meets both older walls.
      const half=length/2;
      out.sheets!.push([[[-half,-depth/2,4.35],[half,-depth/2,4.35],[.04,-6.49,4.35],[-.04,-6.49,4.35]],'#747577']);
      for(const sign of [-1,1] as const){
        out.panels.push([true,sign,-depth/2,depth/2,2.65,top-.1,red,.025]);
      }
    }else{
      // The blue-grey sloping awning wraps onto the short return.
      const a=b===side ? -11.988 : -3.981,c=b===side ? 4.125 : 3.981;
      const front=b.length/2;
      const lip=front+.776;
      out.blocks!.push([front-.08,lip,-c,-a,2.63,3.72,metal]);
      out.sheets!.push([[[lip,-a,3.72],[lip,-c,3.72],[front-.04,-c,4.42],[front-.04,-a,4.42]],'#687188']);
      if(b===side){
        doors(-2.34,4,4.62);
        doors(-8.91,4,4.18);
        strip(-1.2,4.64,2.863,4.02,white,.821);
        lettering('NSLC',3.75,.682,.126,ps=>{
          out.strokes.push([true,1,ps.map(([u,v])=>[1.2-u,3.124+v]),'#354886',.874]);
        });
      }else{
        doors(.164,3,3.615);
        strip(.03,7.9,5.75,5.94,'#cfb18d',.039);
      }
    }
    fronts.set(b,out);
  }
  for(const b of [corner,side,door])shop(b);
  // The trucks back up to two dock doors on the short west wing.
  const loading=market.loading;
  const docks:Facade={panels:[],strokes:[],wall:'#aa5933',roof:'#858588'};
  for(const y of [3.71,5.63,7.57])docks.panels.push([true,-1,-3.469,3.469,y,y+.192,'#dfc69d',.034]);
  for(const u of [-1.55,1.55]){
    docks.panels.push([true,-1,u-1.48,u+1.48,-.66,3.12,'#3c3735',.046],
      [true,-1,u-1.205,u+1.205,.615,2.76,'#c6b89b',.081],
      [true,-1,u-.51,u+.51,2.14,2.29,'#59595b',.115]);
    if(!low)for(let i=0;i<5;i++){
      const y=.9+i*.313;
      docks.panels.push([true,-1,u-1.2,u+1.2,y,y+.024,'#9b917e',.14]);
    }
  }
  fronts.set(loading,docks);
  const [x,y]=frameToMap({e:corner.x,n:corner.y,az:corner.axisDeg},0,-2.63);
  return [{x,y,ground:corner.ground,length,width:7.8,axisDeg:corner.axisDeg,eave:top,ridge:top}];
}

// The public walk follows the north wall, bends round the entrance
// and flares at the grocery doors. It slopes down to a yellow edge.
const walk=[
  [22.86,-62.58],[39.46,-62.58],[44.64,-61.5],[47.48,-56.16],
  [79.15,-56.16],[81.3,-54.42],[87.94,-54.42],[89.42,-56.29],[108.42,-56.29],
];
function onLot(walls:readonly Building[]){
  const b=wings(walls)?.main;
  if(!b)return;
  const frame={e:b.x,n:b.y,az:b.axisDeg};
  return (x:number,z:number):Point=>frameToMap(frame,x,z);
}

export function marketApron(walls:readonly Building[],lots:LotPaint[]){
  const p=onLot(walls);
  if(!p)return;
  lots.push({surface:1,ring:[p(-68.3,19.5),p(-48,19.5),p(-48,111.57),p(-62.56,111.57),
    p(-62.56,50.04),p(-68.3,50.04)]});
}

// Each tile has 2 m cells. A diagonal crossing stripe can span a
// missing cell without a corner in it. Test the whole bounding box.
export function coversMark(points:Point[],paved:(p:Point)=>boolean){
  const east=points.map(p=>Math.floor(p[0]/2)),north=points.map(p=>Math.floor(p[1]/2));
  for(let e=Math.min(...east);e<=Math.max(...east);e++){
    for(let n=Math.min(...north);n<=Math.max(...north);n++)if(!paved([2*e+1,2*n+1]))return false;
  }
  return points.every(paved);
}

export function marketWalk(walls:readonly Building[],paved:(p:Point)=>boolean,d:Decals,low:boolean){
  const at=onLot(walls);
  if(!at)return;
  for(let i=1;i<walk.length;i++){
    const [a,x]=walk[i-1],[b,y]=walk[i];
    const back=a>=47.48 ? -59.56 : -65.56;
    const count=Math.ceil((b-a)/(low ? 2.5 : 1.35));
    for(let j=0;j<count;j++){
      const corner=(k:number,u:number)=>at(x+(y-x)*k/count-u,a+(b-a)*k/count);
      const start=corner(j,0),end=corner(j+1,0);
      const slab=[at(back,a+(b-a)*j/count),start,end,at(back,a+(b-a)*(j+1)/count)];
      if(!coversMark(slab,paved))continue;
      d.quad(slab,0xb0a69b,.067,low ? 2.8 : 1.44);
      d.quad([corner(j,.18),start,end,corner(j+1,.18)],0xe2b630,.086,1.5);
    }
  }
}
