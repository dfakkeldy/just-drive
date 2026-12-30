import type { Building, Facade } from './buildings';
import { frameToMap } from './site-kit';
import { lettering } from './hawkesbury-letters';

const cream='#ddd9c9', trim='#eeeae1', bay='#282e36', brick='#ab8d6d';
const yellow='#edc94d', green='#204b37', rust='#9d3832', red='#ad3330', blue='#345797';
const left=-55.91, right=55.54, depth=2.71, height=2.91, floor=.169;
const upstairs=[19.57,55.37,1.34,7.492] as const;

// Left to right from the lot. The original envelope follows the
// colonnade. Keep it solid at the posts and set the doors back inside.
const units:[end:number,band:string,sign:string,ink:string,door:number][]=[
  [-30.63,green,'DOLLARAMA',yellow,.79],
  [-19.14,cream,'DOOLYS',red,.32],
  [-13.54,cream,'',bay,.064],
  [-7.26,rust,'BUMPER TO BUMPER',trim,.80],
  [-.69,bay,'PIZZA HUT',trim,.18],
  [6.32,trim,'BARBER SHOP',blue,.82],
  [15.92,'#c1c6d3','',bay,.2],
  [21.86,cream,'RAD TATTOOS',red,.78],
  [28.67,bay,'FLEUR DE LIS',trim,.55],
  [33.31,cream,'COLINDALE',bay,.25],
  [38.21,blue,'BELTONE',trim,.69],
  [45.18,blue,'VOGUE OPTICAL',trim,.32],
  [right,red,'SCOTIABANK',trim,.53],
];

export function plazaBlock(list:readonly Building[]){
  const root=list.filter(b=>b.shape==='block' && b.buildingId===b.id && b.kind==='large' &&
    b.roof==='flat' && Math.hypot(b.x-628463.11,b.y-5052762.17)<.025 &&
    Math.abs(b.length-200.27)<.025 && Math.abs(b.width-30.98)<.025 &&
    Math.abs(b.axisDeg-114.96)<.025 && Math.abs(b.eave-4.78)<.025 && Math.abs(b.ridge-5.98)<.025 &&
    Math.abs((b.floorGround??b.ground)-39.79)<.025);
  if(root.length===1 && list.filter(p=>p.id===root[0].id).length===1)return root[0];
}

export function plazaFront(list:readonly Building[],fronts:Map<Building,Facade>,low:boolean){
  const b=plazaBlock(list);
  if(!b || fronts.has(b))return [];
  const f:Facade={panels:[],strokes:[],blocks:[],sheets:[],wall:brick,roof:'#858588',
    arcade:{left,right,depth,height}};
  const z=b.width/2;
  const panel=(a:number,c:number,l:number,h:number,colour:string|null,d:number)=>
    f.panels.push([false,1,a,c,l,h,colour,d]);
  const label=(word:string,x:number,y:number,w:number,h:number,ink:string,d=.14)=>{
    lettering(word,w,h,Math.min(h*.156,.19*w/word.length),points=>{
      f.strokes.push([false,1,points.map(([dx,dy])=>[x+dx,y+dy]),ink,d]);
    });
  };
  // Shallow, yellow-edged concrete walk. The inner edge runs into the wall.
  f.blocks!.push([left+.01,right-.01,z-depth-.12,z+.109,-.61,floor,'#a49d90']);
  panel(left,right,.038,floor,yellow,.125);
  const bays=37;
  for(let i=1;i<bays;i++){
    const x=left+i*(right-left)/bays;
    f.blocks!.push([x-.056,x+.056,z-.185,z-.073,floor-.03,height+.028,cream]);
  }
  panel(left,right,4.344,b.eave,'#d4cdbb',.027);
  panel(-30.63,right,b.eave-.101,b.eave,trim,.068);
  panel(-30.63,19.57,b.eave,b.ridge,'#acb0b0',-depth+.028);
  // The curb is visible from above as well as from the parking bays.
  f.sheets!.push([[[left,z-.018,floor+.015],[left,z+.112,floor+.015],
    [right,z+.112,floor+.015],[right,z-.018,floor+.015]],yellow]);
  let a=left;
  for(const [c,band,sign,ink,ratio] of units){
    const width=c-a,mid=(a+c)/2,big=width>20;
    const door=Math.min(c-1.18,Math.max(a+1.18,a+ratio*width));
    const r=big || sign==='SCOTIABANK' ? .95 : .56;
    const light=sign==='RAD TATTOOS'||sign==='FLEUR DE LIS';
    const plate=['PIZZA HUT','BARBER SHOP','RAD TATTOOS','FLEUR DE LIS','COLINDALE','BELTONE','VOGUE OPTICAL'].includes(sign);
    const cladding=plate && sign!=='FLEUR DE LIS' ? cream : band;
    panel(a,c,height,4.35,cladding,.041);
    if(big){
      panel(a,c,3.39,3.61,yellow,.069);
      f.blocks!.push([a,c,z-.172,z+.076,4.344,5.913,green]);
    }
    if(plate){
      const double=sign==='COLINDALE' || sign==='BELTONE';
      const backing=sign==='COLINDALE'||sign==='RAD TATTOOS' ? trim : band;
      const l=a+(sign==='BELTONE' ? 0 : .32),end=c-(sign==='COLINDALE' ? 0 : .32);
      panel(l,end,3.087,4.156,backing,.093);
      if(!low && double)panel(l,end,3.087,3.117,'#4a4b58',.109);
    }
    if(sign && (!low || width>9)) {
      const h=big ? 1.14 : Math.min(plate ? .534 : .669,width*.081,1.19*width/sign.length);
      label(sign,mid,(big?5.12:3.64)-h/2,Math.min(.84*width,sign.length*h*1.72),h,ink);
    }
    if(!low && (cladding===cream || !sign)){
      for(const y of [3.04,4.18])panel(a,c,y,y+.029,'#b2aea3',.073);
    }
    if(!low && (a>=21.86 || (a>=-30.63 && a < -13.54))){
      for(let u=a+.214;u<c-.14;u+=.256)panel(u,u+.036,height,4.321,'#aba798',.057);
    }
    // The shop glazing and paired doors live on the recessed plane.
    const base=light ? .59 : .35;
    for(const [l,t] of [[a+.2,door-r-.095],[door+r+.095,c-.2]]){
      if(t-l<.55)continue;
      const count=Math.ceil((t-l)/(low?2.9:1.55));
      panel(l,t,base,2.713,cream,-depth+.028);
      for(let i=0;i<count;i++){
        const x=l+i*(t-l)/count;
        panel(x+.047,x+(t-l)/count-.047,base+.063,2.639,sign ? null : '#9ea2a4',-depth+.062);
      }
      if(!low)panel(l,t,2.21,2.28,cream,-depth+.098);
    }
    panel(door-r-.076,door+r+.076,floor,2.73,trim,-depth+.036);
    panel(door-r,door+r,floor,2.63,null,-depth+.07);
    if(r>.6)panel(door-.049,door+.049,floor,2.63,trim,-depth+.102);
    if(!low){
      panel(door-r,door+r,2.31,2.38,trim,-depth+.121);
      panel(door+r-.164,door+r-.104,1.014,1.413,cream,-depth+.111);
    }
    a=c;
  }
  // The red pharmacy sign and glass stand past the end of the canopy.
  panel(right,70.44,2.88,5.96,'#84838b',.042);
  panel(70.44,99.72,2.86,5.96,'#c4c4c6',.044);
  panel(70.54,96.51,3.12,5.49,red,.075);
  label('SHOPPERS DRUG MART',83.525,3.691,21.16,1.20,trim);
  panel(71.03,98.72,.13,2.81,trim,.071);
  for(let i=0;i<16;i++)panel(71.12+i*1.72,72.73+i*1.72,.29,2.69,null,.105);

  // The second storey steps back behind the fascia over the bank.
  const [lo,hi,rear,top]=upstairs,front=z-depth;
  f.blocks!.push([lo,hi,rear,front,b.ridge-.076,top,'#c8bca5']);
  const d=-depth;
  // Light spandrels separate the upper windows.
  for(let i=0;i<16;i++){
    const x=lo+1.07+i*2.235;
    panel(x-.87,x+.87,b.eave+.024,top-.465,trim,d+.05);
    panel(x-.73,x+.36,b.eave+.125,top-.56,null,d+.087);
    if(!low)panel(x-.73,x+.36,b.eave+.538,b.eave+.615,'#a49f91',d+.123);
  }
  panel(lo,hi,b.eave,b.ridge+.01,'#c8bca5',d+.021);
  panel(lo,hi,top-.106,top,trim,d+.063);
  // A narrow door in the metal-clad return.
  panel(62.79,64.89,-.09,2.71,'#c8c4bb',.044);
  panel(63,64.68,-.09,2.55,'#747777',.079);
  panel(63.13,64.55,.76,2.39,null,.118);
  fronts.set(b,f);
  const [x,y]=frameToMap({e:b.x,n:b.y,az:b.axisDeg},(lo+hi)/2,(rear+front)/2);
  return [{x,y,ground:b.floorGround??b.ground,axisDeg:b.axisDeg,length:hi-lo,width:front-rear,eave:top,ridge:top}];
}
