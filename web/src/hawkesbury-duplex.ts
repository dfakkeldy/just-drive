import type { Building, Facade } from './buildings';
import { protectFront } from './hawkesbury-clapboard';
import { siteChecks } from './hawkesbury-court-roads';
import { houseElevation } from './hawkesbury-gables';
import { matchedStreet } from './hawkesbury-match';
import { fitsNova, nova } from './hawkesbury-nova';
import type { Road } from './roads';
import { frameToMap } from './site-kit';

type Step={owner:number;east:number;north:number;heading:number;half:number;halfWidth:number};
type Cover=Parameters<typeof protectFront>[2];
type Wall={
  fit:[e:number,n:number,az:number,length:number,width:number,eave:number,ridge:number,floor:number];
  side:1|-1;
  design:'bungalow'|'metal'|'course'|'hood'|'garage';
  shade:string;
  tile:string;
  doors:[centre:number,bank:number][];
  sill:number;
};
// The west pairs have a band of siding over both doors. Across the
// street a dark skirt under the upper windows joins two small gables.
const plans:Wall[]=[
  {fit:[627720.66,5052753.86,142.9,12.13,9.08,3.28,5.01,37.6],side:-1,design:'bungalow',
    shade:'#dfdeda',tile:'#75767b',doors:[[1.19,.103]],sill:.51},
  {fit:[627707.96,5052768.9,142.65,13.12,9.63,5.07,7.43,37.63],side:-1,design:'course',
    shade:'#d3c7ae',tile:'#88756a',doors:[[-4.31,.127],[4.31,.073]],sill:.44},
  {fit:[627695.47,5052785.09,142.7,13.4,9.81,4.56,7.46,37.41],side:-1,design:'course',
    shade:'#e9e8e2',tile:'#85756b',doors:[[-4.48,.119],[4.48,.123]],sill:.47},
  {fit:[627754.69,5052776.07,146.8,10.73,9.49,3.49,6.87,39.26],side:1,design:'metal',
    shade:'#8e9081',tile:'#706e69',doors:[[-.71,.235]],sill:.36},
  {fit:[627741.33,5052794.59,143.5,12.48,9.35,4.95,7.49,38.97],side:1,design:'hood',
    shade:'#eeeee9',tile:'#3a393b',doors:[[-4.19,.256],[4.19,.234]],sill:.35},
  {fit:[627729.29,5052810.24,142.6,12.7,9.38,5.37,7.38,38.46],side:1,design:'hood',
    shade:'#d3d6d4',tile:'#38363b',doors:[[-4.23,.337],[4.23,.332]],sill:.32},
  {fit:[627716.98,5052826.22,142.77,13.43,9.54,4.69,7.36,37.88],side:1,design:'hood',
    shade:'#c8bbab',tile:'#71645c',doors:[[-4.51,.46],[4.51,.397]],sill:.26},
  {fit:[627691.17,5052836.76,53.18,21.81,10.56,3.08,4.47,37.43],side:1,design:'garage',
    shade:'#e5e5df',tile:'#686964',doors:[],sill:0},
];
const trim='#faf7f0',cedar='#d2a87b',oak='#b2845c';
type WallKit=ReturnType<typeof houseElevation>;

function match(b:Building,{fit:[x,y,a,l,w,e,r,h]}:Wall) {
  return b.kind==='house' && !b.shape && b.site?.id===b.id && b.buildingId===undefined &&
    Math.hypot(b.x-x,b.y-y)<.04 && Math.abs(b.axisDeg-a)<.035 && Math.abs(b.length-l)<.03 &&
    Math.abs(b.width-w)<.03 && Math.abs(b.eave-e)<.03 && Math.abs(b.ridge-r)<.03 &&
    Math.abs((b.floorGround??b.ground)-h)<.035;
}

// A single garage door below a second floor on the left. The roof
// over the rest of the house stays down at bungalow height.
function upperGarage({f,at,span,depth,panel,glass,box}:WallKit,scale:number,low:boolean){
  const x=-7.31,w=6.99,top=5.57,ridge=6.32,wall='#eaeae7',roof='#606061';
  const sill=-.205*scale;
  panel(x,w,-1.5*scale,2.71,'#a69984',.042);
  panel(x,3.39,sill-.08,2.34,trim,.084);
  panel(x,3.18,sill,2.22,'#d8d5cf',.101);
  for(let i=1;i<5;i++)panel(x,3.18,sill+(2.22-sill)*i/5-.022,sill+(2.22-sill)*i/5+.022,'#aaa9a5',.123);
  glass(x+2.56,.64,.78,1.26,1,.079);
  glass(.14,2.73,.97,1.43,3);
  glass(7.23,2.71,.97,1.43,3);
  panel(3.82,1.11,-.047,2.32,trim,.065);
  panel(3.82,.724,.93,2.11,null,.081);
  const left=-span+.043,right=x+w/2,back=-2*depth+.046;
  box((left+right)/2,right-left,back,.151,2.63,top,wall);
  box((left+right)/2,right-left+.18,-.042,.224,top-.147,top,trim);
  for(const i of [-1,1])glass(x+i*1.63,.94,4.03,1.083,1,.17);
  for(const u of [left,right]) {
    f.sheets!.push([[at(u,back,top),at(u,.151,top),at(u,-depth+.002,ridge),at(u,-depth-.002,ridge)],wall]);
  }
  for(const d of [back-.21,.37]){
    const end=top-.018;
    f.sheets!.push([[at(left-.19,d,end),at(right+.19,d,end),at(right+.19,-depth,ridge),at(left-.19,-depth,ridge)],roof],
      [[at(left-.19,d,end),at(right+.19,d,end),at(right+.19,d,end-.113),at(left-.19,d,end-.113)],trim]);
  }
  if(!low)for(const a of [left+.082,right-.082])panel(a,.12,2.71,top-.14,trim,.185);
}

function paintHouse(b:Building,plan:Wall,k:WallKit,low:boolean,scale:number){
  const {f,at,span,depth,panel,box,gable}=k;
  // Thin curtains at the edges and a partly lowered blind leave the
  // centre as glass, with the same pane material as other houses.
  const glass=(x:number,w:number,y:number,h:number,panes:number,d=.068)=>{
    k.glass(x,w,y,h,panes,d);
    const fall=(plan.side<0 ? .43 : .62)*h;
    panel(x,w-.051,y+h-fall,y+h-.017,x<0?'#a5a9a7':'#aeb1af',d+.039);
    if(!low && panes>1)for(const s of [-1,1])
      panel(x+s*w*.421,w*.149,y+.04,y+h-fall,'#838887',d+.036);
  };
  const {design,shade,tile,side,doors,sill}=plan;
  const hood=design==='hood',pair=hood || design==='course',metal=design==='metal';
  f.profile='gable';
  f.wall=shade;
  f.roof=tile;
  panel(0,2*span,-1.55*scale,.072,'#93918c',.018);
  panel(0,2*span,b.eave-.134,b.eave,trim,.106);
  const rear=side===1?-1:1;
  for(const s of [-1,1] as const){
    panel(s*(span-.061),.122,.072,b.eave-.132,trim,.064);
    f.panels.push([true,s,-depth,depth,-1.55*scale,.072,'#9e9c98',.026],
      [true,s,-depth,depth,b.eave-.108,b.eave,trim,.049]);
    const window=(u:number,y:number,h:number,w:number)=>{
      f.panels.push([true,s,u-w/2-.064,u+w/2+.064,y-.061,y+h+.061,trim,.043],
        [true,s,u-w/2,u+w/2,y,y+h,null,.067]);
    };
    window(1.78,1.26,1.02,1.19);
    if(pair)window(-.21,3.28,.996,.757);
    if(!low || pair)f.panels.push([false,rear,s*2.64-.67,s*2.64+.67,1.24,2.32,null,.047]);
    if(pair)f.panels.push([false,rear,s*2.64-.73,s*2.64+.73,3.27,4.36,null,.047]);
  }
  if(pair){
    const base=hood ? '#b59474' : '#b78b6a';
    panel(0,span*2-.057,.069,2.72,base,.031);
    if(!low){
      for(let j=0;j<16;j++){
        const y=.15+j*.16;
        panel(0,span*2-.12,y,y+.028,'#c5a68b',.049);
        if(j<5 || j>13)for(let x=-span+.28+(j%2)*.259;x<span-.096;x+=.52)
          panel(x,.022,y+.028,y+.16,'#c4a487',.049);
      }
      for(let y=2.88;y<b.eave-.164;y+=.192)
        panel(0,span*2-.16,y,y+.033,hood?'#d4d1cc':'#c6bbaa',.048);
    }
    // Two picture windows between the doors, with paired and
    // single upper lights spaced to the edges of the entrances.
    for(const s of [-1,1] as const){
      glass(s*1.64,2.09,1.015,1.32,hood?2:3,.068);
      const y=b.eave-1.563;
      glass(s*1.71,1.91,y,1.08,2,.079);
      glass(s*4.21,.794,y,1.08,1,.079);
    }
    const brim=hood ? .71 : .288;
    const fascia=hood ? 2.645 : 2.712;
    box(0,2*span+.047,-.032,brim,fascia-.122,fascia,trim);
    const high=Math.min(b.eave-1.674,hood ? 3.084 : 3.117);
    if(hood){
      f.sheets!.push([[at(-span,.005,high),at(span,.005,high),at(span,brim,fascia),at(-span,brim,fascia)],tile]);
      for(const s of [-1,1])
        f.sheets!.push([[at(s*span,0,fascia),at(s*span,brim,fascia),at(s*span,.004,high),at(s*span,0,high)],trim]);
      for(const [x]of doors)gable(x,2.528,1.045,-.08,2.526,2.647,3.008,trim,tile);
    }else{
      box(0,2*span-.042,-.014,brim-.024,fascia,high,shade);
      for(let y=fascia+.08;y<high-.02;y+=.151)panel(0,2*span-.051,y,y+.026,'#b1a997',brim-.007);
    }
  }else{
    if(metal){
      glass(-3.59,1.725,1.11,1.495,3);
      glass(2.776,1.68,1.43,1.058,2);
      box(-.71,3.19,-.044,.69,2.665,2.777,tile);
    }else{
      glass(-2.56,2.651,.953,1.684,3);
      glass(3.874,1.11,1.637,.774,1);
    }
    const stack=-span+.578,y=b.ridge+.68;
    box(stack,.598,-depth-.38,-depth+.38,b.eave-.027,y,'#90644b');
    box(stack,.677,-depth-.419,-depth+.419,y,y+.095,'#b3aea8');
    if(!low)for(let x=-span+.24;x<span-.048;x+=.418){
      const h=b.eave-.16*(b.ridge-b.eave)/depth;
      f.sheets!.push([[at(x,.16,h+.029),at(x+.044,.16,h+.029),at(x+.044,-depth+.16,b.ridge-.013),at(x,-depth+.16,b.ridge-.013)],'#605f5c']);
    }
  }
  for(const [x]of doors){
    panel(x,1.19,sill-.026,sill+2.083,trim,.074);
    panel(x,1.012,sill,sill+2.011,metal?'#373436':'#edece6',.093);
    panel(x,.651,sill+.916,sill+1.811,null,.114);
    if(!metal)panel(x,.614,sill+1.385,sill+1.794,'#99a2a5',.126);
    if(!hood && pair){
      panel(x-.714,.302,sill,sill+2.054,trim,.089);
      panel(x-.714,.169,sill+.227,sill+1.888,null,.114);
    }
    if(!low){
      panel(x+.402,.067,sill+.923,sill+1.04,'#927450',.129);
      panel(x,.659,sill+1.324,sill+1.359,trim,.137);
    }
  }
}

// Each pair has two independent wooden landings. Map and register
// their contacts before adding any part of the fitted elevation.
function flights(b:Building,plan:Wall){
  const broad=plan.design==='hood',deck=plan.design==='bungalow';
  const angle=b.axisDeg*Math.PI/180;
  const frame={e:b.x,n:b.y,az:b.axisDeg},side=plan.side;
  const solid=(x:number,w:number,start:number,end:number):Step=>{
    const [east,north]=frameToMap(frame,x*side,side*(b.width/2+(start+end)/2));
    return {owner:b.id,east,north,heading:angle,half:w/2,halfWidth:(end-start)/2};
  };
  return plan.doors.map(([x,bank])=>{
    const landing=deck ? .906 : broad ? 1.424 : 1.192;
    const pad=deck?x+.49:x,w=deck?2.647:broad?2.508:2.286;
    const width=deck?1.33:broad?2.367:1.869;
    const count=Math.ceil((bank+plan.sill)/.18);
    const end=landing+count*.27;
    return {x,bank,pad,w,width,landing,count,end,
      contacts:[solid(pad,w,0,landing),solid(x,width,landing,end)]};
  });
}

function stairs(p:ReturnType<typeof flights>[number],k:WallKit,sill:number,scale:number,low:boolean){
  const {box,at,f}=k,{x,bank,pad,w,width,landing,count,end}=p;
  const rise=(sill+bank*scale)/(count+1),bottom=-1.49*scale;
  box(pad,w,-.021,landing,bottom,low?sill:sill-.087,oak);
  if(!low)box(pad,w,-.021,landing,sill-.087,sill+.006,cedar);
  for(let i=1;i<=count;i++){
    const front=landing+i*.27,y=sill-i*rise;
    box(x,width,front-.27,front,bottom,low?y:y-.061,oak);
    if(!low)box(x,width,front-.27,front,y-.061,y+.005,cedar);
  }
  const rail=(a:number,z:number,start:number,stop:number,height:number)=>{
    box((a+z)/2,z-a,start,stop,height-.083,height,cedar);
    const n=Math.max(1,Math.round(Math.hypot(a-z,start-stop)/(low ? .36 : .163)));
    for(let i=0;i<=n;i++){
      const u=a+.034+(z-a-.068)*i/n,d=start+.034+(stop-start-.068)*i/n;
      box(u,.064,d-.032,d+.032,sill-.023,height-.048,cedar);
    }
  };
  for(const s of [-1,1]){
    const post=x+s*(width/2-.069),edge=pad+s*(w/2-.064),y=sill+.919;
    rail(edge-.053,edge+.053,0,landing-.037,y);
    if(Math.abs(post-edge)>.12)
      rail(Math.min(post,edge)-.036,Math.max(post,edge)+.036,landing-.134,landing-.037,y);
    const a=landing-.078,b=end-.062,h=y-count*rise;
    for(const dx of [-.041,.041]){
      const pt=(v:number,top:number)=>at(post+dx,v,top);
      f.sheets!.push([[pt(a,y),pt(b,h),pt(b,h-.091),pt(a,y-.091)],cedar]);
    }
    for(const dh of [0,-.091]){
      const pt=(dx:number,v:number,top:number)=>at(post+dx,v,top+dh);
      f.sheets!.push([[pt(-.041,a,y),pt(-.041,b,h),pt(.041,b,h),pt(.041,a,y)],cedar]);
    }
    const n=low?count:count*2;
    for(let i=0;i<=n;i++){
      const d=a+(b-a)*i/n,u=y+(h-y)*i/n;
      const floor=sill-Math.max(0,Math.ceil((d-landing)/.27))*rise;
      box(post,.072,d-.037,d+.037,floor-.01,u-.039,cedar);
    }
  }
}

export function courtPairs(list:readonly Building[],fronts:Map<Building,Facade>,
    low:boolean,scale:number,roads:readonly Road[]){
  const steps:Step[]=[],cover:Cover=[];
  const lane=matchedStreet(nova,roads)?.pieces[0];
  if(!lane || !fitsNova(roads,lane,list))return {steps,cover};
  const available=siteChecks(roads);
  const near=list.filter(b=>b.x>627687 && b.x<627758 && b.y>5052750 && b.y<5052840);
  for(const plan of plans){
    const row=near.filter(b=>match(b,plan));
    if(row.length!==1)continue;
    const [b]=row;
    if(fronts.has(b))continue;
    const pads=flights(b,plan);
    const others=list.filter(t=>t!==b);
    if(pads.some(p=>p.contacts.some(t=>
      !available(others,t.east,t.north,t.heading,t.half,t.halfWidth))))continue;
    const k=houseElevation(b,plan.side,false,low,scale);
    if(plan.design==='garage'){
      k.f.profile='gable';
      k.f.roof=plan.tile;
      k.f.wall=plan.shade;
      upperGarage(k,scale,low);
    }else{
      k.f.fixedPlatform=true;
      paintHouse(b,plan,k,low,scale);
    }
    // Measure the fitted assemblies themselves. The garage has no
    // landing. The metal hood and the small gables exceed their pads.
    // Keep the same clear strip on the two detail settings.
    const frame={e:b.x,n:b.y,az:b.axisDeg};
    // Include the ordinary gable overhang even on the plain bungalow.
    let extent=b.length/2+.3,front=b.width/2+.3,back=front;
    const include=(u:number,v:number)=>{
      extent=Math.max(extent,Math.abs(u));
      front=Math.max(front,plan.side*v);
      back=Math.max(back,-plan.side*v);
    };
    for(const [l,r,a,z]of k.f.blocks!){
      include(l,a);include(r,z);
    }
    for(const [quad]of k.f.sheets!)for(const [u,v]of quad)include(u,v);
    const clear=(edge:number,direction:number)=>{
      const reach=edge-b.width/2;
      const [e,n]=frameToMap(frame,0,direction*(edge-reach/2));
      return available(others,e,n,b.axisDeg*Math.PI/180,extent,reach/2);
    };
    const clearEnd=(end:number)=>{
      const reach=extent-b.length/2;
      const [e,n]=frameToMap(frame,end*(extent-reach/2),plan.side*(front-back)/2);
      return available(others,e,n,b.axisDeg*Math.PI/180,reach/2,(front+back)/2);
    };
    if(!clear(front,plan.side) || !clear(back,-plan.side) || !clearEnd(-1) || !clearEnd(1))continue;
    // The little hoods and the stairs share the same footprint.
    if(plan.design!=='hood')protectFront(b,k.f,cover);
    for(const pad of pads){
      stairs(pad,k,plan.sill,scale,low);
      steps.push(...pad.contacts);
      // One clearance box contains the slats, handrails and treads,
      // even where the landing extends sideways beyond the door.
      const [x,y]=frameToMap({e:b.x,n:b.y,az:b.axisDeg},plan.side*pad.pad,plan.side*(b.width+pad.end)/2);
      const h=plan.design==='hood'?3.09:plan.sill+.92;
      cover.push({x,y,axisDeg:b.axisDeg,length:pad.w,width:pad.end,ground:b.floorGround??b.ground,
        eave:h,ridge:h});
    }
    fronts.set(b,k.f);
  }
  return {steps,cover};
}
