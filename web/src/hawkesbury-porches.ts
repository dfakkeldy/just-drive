import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import { protectFront } from './hawkesbury-clapboard';
import { siteChecks } from './hawkesbury-court-roads';
import { fitsCrandall, grants } from './hawkesbury-crandall';
import { matchedStreet } from './hawkesbury-match';
import { houseElevation } from './hawkesbury-gables';
import { frameToMap } from './site-kit';

type Face=ReturnType<typeof houseElevation>;
type Side=-1|1;
type Pad={owner:number;east:number;north:number;heading:number;half:number;halfWidth:number};
type Cover=Parameters<typeof protectFront>[2];
type Home={
  pin:[east:number,north:number,bearing:number,length:number,width:number,eave:number,ridge:number,floor:number];
  side:Side;
  end?:boolean;
  wall:string;
  roof:string;
  upper?:[left:number,right:number,colour:string,edge:number,peak:number];
  lights:[centre:number,width:number,sill:number,height:number,panes:number,shutters?:boolean][];
  bays?:[centre:number,width:number,drop:number,left:number,right:number][];
  entry:[door:number,sill:number,grade:number,left:number,right:number];
  trim:'brown'|'white'|'iron'|'plain';
  open?:true;
  walk?:true;
};

// Read left to right from the court. The upstairs walls stop
// short of four garages. Only the roof below spans both.
const plans:Home[]=[
  {pin:[628062.14,5053161.14,143.98,18.37,9.87,5.52,7.25,24.36],side:1,
    wall:'#efece4',roof:'#777d82',upper:[-9.185,-.24,'#f2f1ec',2.88,3.91],
    lights:[[-6.52,2.63,1.1,1.28,3,true],[-6.47,2.2,3.61,1.27,2,true],[-2.94,1.58,3.61,1.27,2,true]],
    bays:[[1.93,2.63,.147,.069,.128],[5.18,2.63,.106,.129,.143]],
    entry:[-1.23,.31,.038,-2.37,-.24],trim:'plain',open:true},
  {pin:[628078.66,5053142.01,144.18,17.56,10.37,5.69,7.64,26.25],side:1,
    wall:'#efeee8',roof:'#484e57',upper:[-8.78,2.37,'#f4f3ed',2.83,3.85],
    lights:[[-5.22,3.36,1.02,1.51,3,true],[-6.37,1.61,3.84,1.24,2,true],[-2.67,1.61,3.84,1.24,2,true],[.87,1.68,3.84,1.24,2,true]],
    bays:[[5.14,4.93,.169,.187,.243]],entry:[-1.27,.26,-.329,-7.8,1.71],trim:'white'},
  {pin:[628095.32,5053123.08,171.61,14.52,13.4,3.01,4.85,27.34],side:1,
    wall:'#e9e6da',roof:'#787372',lights:[[1.08,2.42,.91,1.61,3],[4.85,1.87,1.16,1.27,2]],
    entry:[-1.04,.47,-.441,-1.94,-.14],trim:'iron'},
  {pin:[628085.31,5053095.54,54.22,21.11,10.62,3.1,5.12,27.97],side:-1,
    wall:'#cbb795',roof:'#79726a',lights:[[-6.56,2.86,1.01,1.34,3],[2.48,2.86,1.33,1.09,4,true],[7.44,2.87,.78,1.62,3,true]],
    entry:[-2.39,.245,-.41,-3.47,-1.33],trim:'iron',walk:true},
  {pin:[628054.81,5053092.46,16.77,12.76,11.66,5.46,7.06,27.43],side:1,end:true,
    wall:'#ba785e',roof:'#737670',upper:[.04,5.83,'#b7c5ac',2.84,3.71],
    lights:[[1.47,1.2,3.93,1.07,2,true],[4.28,1.18,3.93,1.07,2,true],[1.1,1.67,1.03,1.4,2]],
    bays:[[-1.66,2.58,.03,.06,.05]],entry:[3.4,.21,-.229,2.42,5.33],trim:'white'},
  {pin:[628038.45,5053110.47,144.28,16.56,9.91,5.65,7.16,26.95],side:-1,
    wall:'#a65245',roof:'#616466',upper:[-2.65,8.28,'#a24c43',2.72,3.69],
    lights:[[-.44,2.13,3.76,1.37,3],[2.67,.91,3.76,1.32,1],[5.88,2.14,3.76,1.37,3],
      [-.92,1.8,.82,1.43,2],[5.32,2.66,.82,1.43,3]],
    bays:[[-4.98,3.8,.523,.553,.512]],entry:[1.3,.223,-.439,.23,3.6],trim:'brown'},
];

function matches(b:Building,{pin:[e,n,az,l,w,top,cap,h]}:Home){
  return b.kind==='house' && !b.shape && b.buildingId===undefined && b.site?.id===b.id &&
    Math.hypot(b.x-e,b.y-n)<.035 && Math.abs(b.axisDeg-az)<.035 &&
    Math.abs(b.length-l)<.027 && Math.abs(b.width-w)<.027 &&
    Math.abs(b.eave-top)<.03 && Math.abs(b.ridge-cap)<.03 &&
    Math.abs((b.floorGround??b.ground)-h)<.035;
}
const white='#f8f7f0',iron='#383d42',brown='#af865f',stone='#a29d98';

function roof(b:Building,{upper,wall,roof}:Home,{f,box,at,panel,depth}:Face){
  f.wall=wall;
  f.roof=roof;
  f.fixedPlatform=true;
  f.footDepth=4.56;
  f.profile='hip';
  if(!upper)return;
  const [l,r,tint,edge,cap]=upper;
  const mid=(l+r)/2,width=r-l,back=-2*depth;
  box(mid,width,back,.032,edge-.042,b.eave,tint);
  const frontEdge=.302,backEdge=back-.302;
  box(mid,width+.13,backEdge+.02,frontEdge-.02,b.eave-.141,b.eave,white);
  const e=b.eave,h=b.ridge,a=l-.25,z=r+.25;
  // The end triangles and both slopes share the drip line. Starting
  // the gable at the wall instead leaves daylight below the roof.
  for(const u of [l,r]){
    f.sheets!.push([[at(u,backEdge,e),at(u,frontEdge,e),at(u,-depth+.002,h),at(u,-depth-.002,h)],tint]);
  }
  for(const d of [backEdge,frontEdge]){
    f.sheets!.push([[at(a,d,e),at(z,d,e),at(z,-depth,h),at(a,-depth,h)],roof],
      [[at(a,d,e-.119),at(z,d,e-.119),at(z,d,e),at(a,d,e)],white]);
  }
  for(const x of [l+.089,r-.089])panel(x,.15,edge,b.eave-.143,white,.081);
  // The upper walls can take a hit. Only the steps, rails and
  // concrete at the doors stay outside the destructible span.
  f.lowerRoof={eave:edge,ridge:cap,blocks:f.blocks!.splice(0),sheets:f.sheets!.splice(0)};
}

function siding(b:Building,p:Home,k:Face,low:boolean,scale:number){
  const {f,box,panel,glass,span,depth}=k;
  const top=p.upper?.[3]??b.eave;
  const bottom=-2.87*scale;
  if(!p.upper && span<8)k.gable(-1.87,9.91,.034,-3.53,2.71,2.98,4.58,'#ede9dd',p.roof);
  panel(0,span*2,bottom,.062,stone,.019);
  panel(0,span*2,top-.123,top,white,.071);
  const rear=p.side===1?-1:1;
  for(const s of [-1,1] as const){
    panel(s*(span-.063),.126,.058,top-.124,white,.058);
    f.panels.push([!p.end,s,-depth,depth,bottom,.056,'#a09d97',.025],
      [!p.end,s,-depth,depth,top-.137,top,white,.04]);
    const pos=s===1 ? .96 : -1.57;
    f.panels.push([!p.end,s,pos-.77,pos+.77,.94,2.23,white,.049],
      [!p.end,s,pos-.689,pos+.689,1.02,2.15,null,.065]);
    const u=s*span*.47;
    f.panels.push([!!p.end,rear,u-.94,u+.94,.92,2.38,white,.066],
      [!!p.end,rear,u-.85,u+.85,1.01,2.29,null,.087]);
  }
  if(p.upper){
    const [l,r]=p.upper;
    for(const a of [.25,.75]){
      const x=(p.end?-p.side:p.side)*(l+(r-l)*a);
      f.panels.push([!!p.end,rear,x-.69,x+.69,3.76,5.05,white,.056],
        [!!p.end,rear,x-.603,x+.603,3.85,4.97,null,.08]);
    }
  }
  if(p.open)panel(-4.79,2*span-9.58,.063,top-.124,'#a16a50',.045);
  if(!p.upper && p.trim==='iron' && span<8)panel(4.87,4.62,.063,top-.126,'#995640',.042);
  if(p.trim==='brown'){
    panel(-5.386,5.47,bottom,top-.124,'#9e8e85',.047);
    if(!low)for(let y=.18;y<2.49;y+=.18)panel(-5.386,5.47,y,y+.015,'#b8a59a',.06);
  }
  for(const [x,w,y,h,n,shutters] of p.lights){
    const d=y>top ? .096 : .079;
    glass(x,w,y,h,n,d);
    if(!low){
      panel(x,w-.037,y+h*.68,y+h-.009,'#a9aaa7',d+.038);
      if(n>1)for(const s of [-1,1])panel(x+s*w*.43,w*.137,y+.014,y+h-.01,'#858580',d+.04);
    }
    if(shutters)for(const s of [-1,1])
      panel(x+s*(w/2+.202),.23,y-.096,y+h+.086,p.upper?iron:white,d+.03);
  }
  if(!low && p.bays){
    for(const [x,w]of p.bays)for(const s of [-1,1]){
      const u=x+s*(w/2+.237);
      panel(u,.077,1.61,1.916,iron,.153);
      panel(u,.163,1.67,1.883,'#e5d4ab',.179);
    }
  }
  const [door,sill]=p.entry;
  panel(door,1.24,sill-.06,sill+2.154,white,.089);
  panel(door,1.055,sill,sill+2.09,p.trim==='iron'?iron:white,.116);
  panel(door,.74,sill+.79,sill+1.951,null,.134);
  if(!low){
    panel(door,.054,sill+.79,sill+1.951,white,.149);
    for(const y of [1.18,1.59])panel(door,.74,sill+y,sill+y+.045,white,.15);
    panel(door+.43,.083,sill+.88,sill+.978,'#a4824d',.142);
  }
  for(const [x,w,drop,lo,hi] of p.bays??[]){
    const z=.034-drop*scale;
    // The garage and apron share a sill. Meet the bank separately
    // at each side so neither corner hangs above the drive.
    const a=x-w/2-.116,r=x+w/2+.116;
    const left=.021-lo*scale,right=.021-hi*scale;
    const floor=Math.min(z,left,right)-.25;
    box(x,w+.232,-.066,.74,bottom,floor,'#83807a');
    f.sheets!.push([[k.at(a,0,z),k.at(r,0,z),k.at(r,.74,right),k.at(a,.74,left)],'#adaaa2'],
      [[k.at(a,.74,floor),k.at(r,.74,floor),k.at(r,.74,right),k.at(a,.74,left)],stone]);
    for(const [u,y]of [[a,left],[r,right]])
      f.sheets!.push([[k.at(u,0,floor),k.at(u,.74,floor),k.at(u,.74,y),k.at(u,0,z)],stone]);
    panel(x,w+.23,z,z+2.37,white,.086);
    panel(x,w,z+.024,z+2.24,'#ddded9',.117);
    for(let j=1;j<5;j++)panel(x,w,z+.442*j,z+.442*j+.036,'#b1b2ad',.134);
    if(p.open)for(let j=0;j<4;j++){
      const u=x+(j-1.5)*.548;
      panel(u,.453,z+1.53,z+1.83,null,.154);
      if(!low){
        panel(u,.453,z+1.663,z+1.699,white,.171);
        panel(u,.042,z+1.53,z+1.83,white,.177);
      }
    }
  }
}


function stairs(p:Home,k:Face,low:boolean,scale:number){
  const [x,sill,bank,l,r]=p.entry;
  const {box,f,at}=k;
  const flat=r-l<2.6?1.06:1.4;
  const run=.27*Math.max(1,Math.ceil((sill-bank)/.184)-1);
  const count=Math.max(1,Math.ceil((sill-bank*scale)/.201)-1);
  const end=flat+run,depth=run/count,step=(sill-bank*scale)/(count+1);
  const material=p.trim==='brown'?brown:'#bcb9b5';
  const foot=-1.42*scale;
  box((l+r)/2,r-l,-.01,flat,foot,sill,material);
  for(let j=0;j<count;j++){
    const y=sill-(j+1)*step,z=flat+j*depth;
    box(x,1.7,z,z+depth,foot,y,material);
    if(!low)box(x,1.7,z+depth-.056,z+depth,y-.017,y+.006,'#8e8c88');
  }
  if(p.trim!=='plain'){
    const tint=p.trim==='iron'?iron:white;
    const rail=sill+.887;
    for(const side of [-1,1]){
      const edge=x+side*.794;
      for(let j=0;j<=count;j++){
        const z=j===0?flat-.05:flat+j*depth-.052,level=sill-j*step;
        box(edge,.077,z-.036,z+.036,level-.012,level+.912,tint);
      }
      for(const u of [edge-.046,edge+.046])
        f.sheets!.push([[at(u,flat-.098,rail),at(u,flat-.098,rail+.072),
          at(u,end-.006,rail-count*step+.072),at(u,end-.006,rail-count*step)],tint]);
      f.sheets!.push([[at(edge-.046,flat-.098,rail+.072),at(edge+.046,flat-.098,rail+.072),
        at(edge+.046,end-.006,rail-count*step+.072),at(edge-.046,end-.006,rail-count*step+.072)],tint]);
      const u=side===1?r-.091:l+.091;
      if((u-edge)*side<.29)continue;
      const w=Math.abs(u-edge);
      box((u+edge)/2,w,flat-.097,flat-.02,rail-.06,rail+.024,tint);
      const n=Math.ceil(w/(low ? .47 : .177));
      for(let i=0;i<=n;i++)box(edge+(u-edge)*i/n,.048,flat-.091,flat-.033,sill,rail,tint);
    }
  }
  const portico=r-l>2.6;
  if(portico){
    const h=2.666;
    for(const u of [l+.131,r-.131]){
      box(u,.131,flat-.224,flat-.075,sill,h,white);
      if(!low)for(const y of [sill,2.5])box(u,.19,flat-.246,flat-.061,y,y+.16,white);
    }
    box((l+r)/2,r-l+.12,-.052,flat+.072,h-.126,h,white);
    f.sheets!.push([[at(l-.069,flat+.08,h),at(r+.069,flat+.08,h),
      at(r+.069,-.18,h+.37),at(l-.069,-.18,h+.37)],p.roof]);
    for(const u of [l-.069,r+.069])
      f.sheets!.push([[at(u,flat+.075,h),at(u,flat+.071,h),at(u,-.18,h+.37),at(u,-.18,h)],white]);
  }
  return {x,l,r,flat,end};
}

// Separate slabs descend from the landing beside the end hydrant.
// The offset and the fall of each section are in the house frame.
// The first two columns locate the centre, the next two its edge.
const curve:[x:number,out:number,dx:number,dz:number,drop:number][]=[
  [-2.39,1.87,.532,0,.39],[-2.39,2.69,.532,-.135,.402],
  [-2.06,3.3,.391,-.395,.41],[-.7,4.02,.226,-.482,.433],
  [.42,4.48,.256,-.47,.491],[1.21,5.03,.419,-.357,.589],
  [1.57,5.78,.523,-.139,.723],[1.64,6.75,.536,.035,.901],
  [1.46,7.63,.526,.085,1.056],[1.36,8.48,.531,.041,1.241],
  [1.33,9.3,.534,-.038,1.431],[1.5,10.24,.523,-.097,1.625],
  [1.67,11.14,.527,-.075,1.766],[1.76,12.07,.53,-.051,1.884],
];

function walkDown(b:Building,k:Face,roads:readonly Road[],others:readonly Building[],
    contacts:Pad[],scale:number){
  // The original court centre reaches the outside lip of the
  // circle. The full matched circle protects the bottom two steps.
  const court=matchedStreet(grants,roads)?.pieces[0];
  if(!court)return;
  const available=siteChecks(roads.filter(r=>r.id!==court.id));
  const frame={e:b.x,n:b.y,az:b.axisDeg};
  const pads:Pad[]=[];
  const sheets:NonNullable<Facade['sheets']>=[];
  for(let i=1;i<curve.length;i++){
    const [x,d,u,v,h]=curve[i-1],[a,z,s,t,r]=curve[i];
    const dx=a-x,dz=z-d,len=Math.hypot(dx,dz);
    const along=Math.max(Math.abs(dx*u+dz*v),Math.abs(dx*s+dz*t))/len;
    const across=Math.max(Math.abs(dz*u-dx*v),Math.abs(dz*s-dx*t))/len;
    const [east,north]=frameToMap(frame,-(a+x)/2,-k.depth-(z+d)/2);
    const heading=b.axisDeg*Math.PI/180-Math.atan2(dx,dz);
    const half=across+.006,halfWidth=len/2+along+.006;
    if(!available(others,east,north,heading,half,halfWidth))return;
    pads.push({owner:b.id,east,north,heading,half,halfWidth});
    const pieces=Math.ceil((r-h)*scale/.204);
    for(let j=0;j<pieces;j++){
      const mix=(side:number,end:number,level:number)=>{
        const amount=(j+end)/pieces;
        return k.at(x+dx*amount+side*(u+(s-u)*amount),d+dz*amount+side*(v+(t-v)*amount),level);
      };
      const y=.038-(h+(r-h)*j/pieces)*scale;
      const bottom=-scale*(r+.426);
      const top=[mix(-1,0,y),mix(1,0,y),mix(1,1,y),mix(-1,1,y)];
      sheets.push([top,i%2?'#b9b7b2':'#c5c2bd']);
      sheets.push([[top[2],top[3],mix(-1,1,bottom),mix(1,1,bottom)],'#868480']);
      for(const side of [-1,1])
        sheets.push([[mix(side,0,y),mix(side,1,y),mix(side,1,bottom),mix(side,0,bottom)],'#99958d']);
    }
  }
  contacts.push(...pads);
  k.f.sheets!.push(...sheets);
}

export function grantsPorches(list:readonly Building[],fronts:Map<Building,Facade>,low:boolean,scale:number,roads:readonly Road[]){
  const steps:Pad[]=[],path:Pad[]=[],cover:Cover=[],unfenced=new Set<number>();
  if(!fitsCrandall(roads,list))return {steps,cover,unfenced};
  const available=siteChecks(roads);
  const nearby=list.filter(b=>b.x>628037 && b.x<628096 && b.y>5053092 && b.y<5053162);
  for(const p of plans){
    const row=nearby.filter(b=>matches(b,p));
    if(row.length!==1)continue;
    const [b]=row;
    if(fronts.has(b))continue;
    const k=houseElevation(b,p.side,!!p.end,low,scale);
    const frame={e:b.x,n:b.y,az:b.axisDeg};
    const angle=(b.axisDeg+(p.end?-90:0))*Math.PI/180;
    const {span,depth}=k;
    const zone=(l:number,r:number,a:number,z:number):Pad=>{
      const [u,v]=k.at((l+r)/2,(a+z)/2,0);
      const [east,north]=frameToMap(frame,u,v);
      return {owner:b.id,east,north,heading:angle,half:(r-l)/2,halfWidth:(z-a)/2};
    };
    const others=list.filter(h=>h!==b);
    const clear=({east,north,heading,half,halfWidth}:Pad)=>
      available(others,east,north,heading,half,halfWidth);
    // Leave the new siding, drip edges and sloping garage lips
    // off a replacement building or a road crossing the lot.
    const apron=p.bays?.length ? .76 : .34;
    if(!clear(zone(-span-.27,span+.27,0,apron)) ||
        !clear(zone(-span-.27,span+.27,-2*depth-.32,-2*depth)) ||
        !clear(zone(-span-.32,-span,-2*depth,0)) ||
        !clear(zone(span,span+.32,-2*depth,0)))continue;
    roof(b,p,k);
    siding(b,p,k,low,scale);
    const {x,l,r,flat,end}=stairs(p,k,low,scale);
    const landing=zone(l,r,0,flat),flight=zone(x-.85,x+.85,flat,end);
    if(!clear(zone(l-.082,r+.082,0,flat+.09)) || !clear(flight))continue;
    steps.push(landing,flight);
    if(p.walk)walkDown(b,k,roads,others,path,scale);
    protectFront(b,k.f,cover);
    if(p.open && !others.some(t=>t.id===b.id || t.buildingId===b.id))unfenced.add(b.id);
    fronts.set(b,k.f);
  }
  steps.push(...path);
  return {steps,cover,unfenced};
}
