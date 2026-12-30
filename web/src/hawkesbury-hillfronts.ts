import type { Road } from './roads';
import { siteChecks } from './hawkesbury-court-roads';
import type { Building, Facade } from './buildings';
import { houseElevation } from './hawkesbury-gables';
import { protectFront } from './hawkesbury-clapboard';
import { frameToMap } from './site-kit';

type Window=[centre:number,width:number,sill:number,height:number,lights:number];
type Side=-1|1;
type Front={
  fit:[east:number,north:number,az:number,length:number,width:number,eave:number,ridge:number,floor:number];
  side:Side;
  door:[centre:number,tint:string,bank:number];
  windows:Window[];
  stack?:Side;
  shutters?:string;
  canopy?:[centre:number,width:number];
  deck?:[left:number,right:number];
  plain?:Side;
  threshold?:boolean;
  porch?:boolean;
  openLawn?:true;
};

const white='#f8f6f1',green='#435348',brick='#975d47',wood='#ae8054';
// Window positions run left to right from the opposite curb.
// The two corner houses face Prince. Their gables face the hill.
const plans:Front[]=[
  {fit:[627443.64,5053214.55,62,10.68,10.13,2.98,4.62,11.99],side:-1,plain:1,
    door:[.51,'#e8e5da',.438],canopy:[.57,2.61],shutters:green,
    windows:[[-3.88,1.42,.84,1.47,2],[-1.58,1.38,.84,1.47,2],[3.29,3.07,.52,1.86,4]]},
  {fit:[627476.99,5053227.23,59,11.47,9.55,3,5,12.34],side:-1,plain:-1,
    door:[-1.24,'#ded9c4',.465],shutters:'#464d58',
    windows:[[-3.64,2.21,.86,1.49,3],[1.48,1.54,.89,1.44,2],[3.91,1.56,.89,1.44,2]]},
  {fit:[627492.34,5053207.42,149.4,11.79,9.39,3.65,5.91,17.7],side:1,openLawn:true,stack:-1,
    door:[.33,'#d5b16a',1.09],deck:[-1.18,1.88],
    windows:[[-3.36,3.04,.7,1.74,3],[2.82,1.32,1.49,.94,2],[4.88,1.26,1.49,.94,2]]},
  {fit:[627500.02,5053192.81,149.5,11.55,9.1,2.75,4.9,19.51],side:1,stack:-1,threshold:true,
    door:[-.06,'#ebebdf',.69],canopy:[-.06,2.4],
    windows:[[-3.24,3.18,.71,1.63,3],[2.18,1.31,.94,1.4,1],[4.38,1.26,.94,1.4,1]]},
  {fit:[627508.46,5053178.51,149,11.77,9.12,2.76,4.7,21.75],side:1,openLawn:true,stack:-1,
    door:[-.71,'#f5f3e8',.651],
    windows:[[-3.49,2.91,.54,1.84,4],[2.16,1.25,1.33,1.05,2],[4.37,1.24,1.33,1.05,2]]},
  {fit:[627517.98,5053163.8,149,12.09,9.12,2.85,4.8,23.63],side:1,stack:-1,shutters:'#494242',
    door:[-.49,'#f6f4e8',.776],canopy:[-.49,2.89],
    windows:[[-3.65,2.73,.67,1.72,3],[2.03,1.73,.95,1.38,2],[4.46,1.72,.95,1.38,2]]},
  {fit:[627527.49,5053149.75,148,11.84,9.12,3.08,4.85,25.17],side:1,stack:-1,shutters:'#614d49',
    door:[-.62,'#f6f5eb',.137],canopy:[-.62,2.83],
    windows:[[-3.71,2.95,.64,1.75,4],[1.74,1.73,.93,1.42,2],[4.09,1.38,.93,1.42,2]]},
  {fit:[627453.6,5053191.15,149.5,11.4,9.44,2.84,4.72,16.43],side:-1,stack:1,shutters:'#804d42',
    door:[-.07,'#e6e6dc',.66],
    windows:[[-4.06,1.34,1.1,1.22,2],[-2.1,1.19,1.1,1.22,2],[3.09,3.25,.59,1.74,3]]},
  {fit:[627462.87,5053176.13,149,11.45,9.21,3,5,19.12],side:-1,stack:1,shutters:'#557264',
    door:[1.26,'#735448',1.064],
    windows:[[-3.91,1.64,1.23,1.05,2],[-1.23,1.72,1.23,1.05,2],[3.86,2.53,.63,1.67,3]]},
  {fit:[627471.98,5053162.13,148,11.1,8.8,3.14,4.83,21],side:-1,stack:1,
    door:[.21,'#705247',.567],deck:[-4.25,1.43],canopy:[.23,3.15],
    windows:[[-4.11,1.45,.86,1.56,1],[-1.98,1.42,.86,1.56,1],[3.34,3.01,.68,1.79,3]]},
  {fit:[627480.42,5053147.09,148.5,11.87,8.69,4,6.98,23.27],side:-1,stack:1,
    door:[-.72,'#e7e5d7',.62],canopy:[-.72,3.25],
    windows:[[-4.11,1.48,1.07,1.53,2],[-2.12,1.07,1.07,1.53,1],[3.15,3.53,.76,1.96,4]]},
  {fit:[627490.69,5053128.51,149.1,12.46,10.37,3.62,4.75,24.91],side:-1,stack:1,
    door:[-.54,'#72473e',.366],canopy:[2.21,7.43],shutters:'#393945',porch:true,
    windows:[[-4.59,1.67,.93,1.49,2],[-2.55,1.31,.93,1.49,2],[3.15,3.46,.46,2.09,4]]},
];

type Step = {owner:number;east:number;north:number;heading:number;half:number;halfWidth:number};
type Cover=Parameters<typeof protectFront>[2];

function sameWall(b:Building,row:Front){
  const [x,y,a,l,w,e,r,floor]=row.fit;
  return Math.hypot(b.x-x,b.y-y)<.04 && Math.abs(b.axisDeg-a)<.04 && Math.abs(b.length-l)<.03 &&
    Math.abs(b.width-w)<.03 && Math.abs(b.eave-e)<.03 && Math.abs(b.ridge-r)<.03 &&
    Math.abs((b.floorGround??b.ground)-floor)<.035 && b.site?.id===b.id &&
    b.kind==='house' && !b.shape && b.buildingId===undefined;
}

// Keep the treads and the deck at the same map coordinates as the bank
// steepens. The wall, chimney, landing and rails all follow one floor.
export function hillFronts(list:readonly Building[],fronts:Map<Building,Facade>,
    low:boolean,scale:number,roads:readonly Road[]){
  const steps:Step[]=[],cover:Cover=[];
  const unfenced=new Set<number>();
  if(!roads.length)return {steps,cover,unfenced};
  const available=siteChecks(roads);
  const near=list.filter(b=>b.x>627440 && b.x<627530 && b.y>5053125 && b.y<5053231);
  for(const row of plans){
    const match=near.filter(b=>sameWall(b,row));
    if(match.length!==1)continue;
    const b=match[0],side=row.side;
    if(fronts.has(b))continue;
    const {f,span,depth,panel,box,at,glass,gable}=houseElevation(b,side,false,low,scale);
    const [door,tint,bank]=row.door;
    const foot=-Math.max(1.65,bank+.86)*scale;
    const landing=row.deck ? 1.69 : row.porch ? 1.32 : .84;
    const [left,right]=row.deck ?? (row.porch ? [-1.49,1.27] : [door-.93,door+.93]);
    const treads=Math.ceil((bank+.14)/.182);
    const end=landing+treads*.268;
    const rails=row.porch ? wood : row.deck ? '#947553' : white;
    const frame={e:b.x,n:b.y,az:b.axisDeg}, angle=b.axisDeg*Math.PI/180;
    const others=list.filter(t=>t!==b);
    const clear=(x:number,w:number,d:number)=>{
      const [e,n]=frameToMap(frame,side*x,side*(depth+d/2));
      return available(others,e,n,angle,w/2,d/2);
    };
    // A wide gable can reach over a new bay well past the landing.
    if(!clear((left+right)/2,right-left,end+.011))continue;
    const reach=row.porch ? 1.24 : .67;
    if(row.canopy && !clear(row.canopy[0],row.canopy[1]+.284,reach+.157))continue;
    f.fixedPlatform=true;
    f.profile=row.porch ? 'hip' : 'gable';
    const skirting=row.threshold ? '#52545a' : '#b3afaa';
    panel(0,span*2,-2.52*scale,.099,skirting,.018);
    if(bank>.85){
      panel(2.76,1.16,-.67,-.19,white,.039);
      panel(2.76,.986,-.59,-.267,null,.066);
    }
    panel(0,span*2,b.eave-.147,b.eave,white,.067);
    for(const s of [-1,1] as const){
      panel(s*(span-.054),.108,.1,b.eave-.147,white,.044);
      f.panels.push([true,s,-depth,depth,-2.51*scale,.099,'#a7a69e',.018],
        [true,s,-depth,depth,b.eave-.116,b.eave,white,.091]);
      if(s===row.plain){
        // The panel below the ridge is white on both corner gables.
        f.strokes.push([true,s,[[-depth,b.eave],[depth,b.eave],[.003,b.ridge],[-.003,b.ridge]],white,.035]);
        for(const d of [-1,1]){
          const x=d*depth;
          f.strokes.push([true,s,[[0,b.ridge],[x,b.eave],[x,b.eave-.101],[0,b.ridge-.101]],'#d2d0c8',.051]);
        }
        if(s===-1)f.panels.push([true,s,-1.27,-.12,-.58,-.13,white,.049],
          [true,s,-1.19,-.2,-.51,-.21,null,.076]);
      }else {
        const x=s===row.stack ? -2.48 : 1.56;
        f.panels.push([true,s,x-.72,x+.72,1.021,2.36,white,.058],
          [true,s,x-.63,x+.63,1.12,2.26,null,.082]);
      }
      f.panels.push([false,side===1?-1:1,s*2.76-.76,s*2.76+.76,1.09,2.34,null,.046]);
    }
    for(const [x,w,y,h,count] of row.windows){
      glass(x,w,y,h,count);
      if(row.shutters)for(const s of [-1,1])
        panel(x+s*(w/2+.212),.238,y-.068,y+h+.068,row.shutters,.083);
    }
    const sill=.144;
    panel(door,1.21,.082,2.34,white,.064);
    panel(door,1.03,sill,2.256,tint,.087);
    panel(door,.71,1.097,2.058,null,.106);
    if(!low){
      panel(door,.711,1.51,1.557,white,.131);
      panel(door+.418,.066,1.032,1.123,'#8a743e',.12);
    }
    if(row.stack){
      const x=row.stack*(span-.51),top=b.ridge+.63;
      box(x,.598,-depth-.4,-depth+.38,b.eave-.21,top,brick);
      box(x,.721,-depth-.47,-depth+.45,top,top+.13,'#aaa697');
    }
    if(row.canopy){
      const [x,w]=row.canopy,y=Math.min(b.eave,2.77),peak=y+(row.porch?1.09:.61);
      gable(x,w,reach,-1.18,y-.13,y,peak,white,row.porch?'#716a60':'#66625f');
    }
    // The dark bungalow has a sill without an outside flight.
    if(row.threshold)panel(door,1.31,.044,.136,'#a7a7a4',.161);
    else {
      const material=row.deck || row.porch ? wood : '#c6c2b8';
      const solid=(a:number,z:number,start:number,finish:number)=>{
        const [u,v]=at((a+z)/2,(start+finish)/2,0);
        const [east,north]=frameToMap(frame,u,v);
        steps.push({east,north,owner:b.id,heading:angle,half:(z-a)/2,halfWidth:(finish-start)/2});
      };
      box((left+right)/2,right-left,-.05,landing,foot,sill,material);
      const l=door-.852,r=door+.852;
      const rise=(sill+bank*scale)/(treads+1);
      for(let i=0;i<treads;i++){
        const a=landing+i*.268,y=sill-(i+1)*rise;
        box(door,r-l,a,a+.268,foot,y,material);
        if(!low)box(door,r-l+.028,a+.228,a+.278,y-.052,y+.003,'#958b7d');
      }
      solid(left,right,0,landing);
      solid(l-.014,r+.014,landing,end+.01);
      if(!row.porch)for(const s of [-1,1]){
        const x=door+s*.779,y=sill+.946;
        const base=sill-rise*treads;
        const back=landing-.062,front=end-.06;
        for(let k=0;k<=treads;k++){
          if(k!==0 && k!==treads && (low || k%2))continue;
          const d=back+(front-back)*k/treads,h=sill-k*rise;
          box(x,.09,d-.043,d+.043,h-.036,h+.946,rails);
        }
        for(const dx of [-.043,.043]){
          const p=(d:number,h:number)=>at(x+dx,d,h);
          f.sheets!.push([[p(back,y),p(front,base+.946),p(front,base+.873),p(back,y-.073)],rails]);
        }
        for(const dh of [0,-.073]){
          const q=(dx:number,d:number,top:number)=>at(x+dx,d,top+dh);
          f.sheets!.push([[q(-.043,back,y),q(-.043,front,base+.946),
            q(.043,front,base+.946),q(.043,back,y)],rails]);
        }
        // Rail the outside of a wide deck so both wings stay open
        // from the landing at the top of the stairs.
        const edge=row.deck ? (s<0 ? left+.063 : right-.063) : x;
        box(edge,.087,.04,landing-.05,y-.073,y,rails);
        if(row.deck){
          const n=low ? 4 : 7;
          for(let i=0;i<n;i++){
            const d=.055+(landing-.166)*i/n;
            box(edge,.074,d-.035,d+.035,sill,y-.064,rails);
          }
        }
      }
      if(row.deck)for(const [a,z] of [[left,l+.078],[r-.078,right]]){
        if(z-a<.116)continue;
        const n=Math.max(1,Math.round((z-a)/(low ? .48 : .243)));
        box((a+z)/2,z-a,landing-.114,landing-.012,sill+.874,sill+.957,rails);
        for(let j=0;j<=n;j++)box(a+.052+(z-a-.104)*j/n,.072,landing-.094,landing-.021,sill,sill+.89,rails);
      }
      if(row.porch){
        box(-1.324,.132,1.051,1.183,.139,2.69,white);
        box(.96,.143,1.051,1.183,.139,2.69,white);
      }
    }
    fronts.set(b,f);
    if(row.openLawn && !list.some(t=>t!==b && (t.id===b.id || t.buildingId===b.id)))
      unfenced.add(b.id);
    protectFront(b,f,cover);
  }
  return {steps,cover,unfenced};
}
