import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import { frameToMap } from './site-kit';
import { matchedStreet } from './hawkesbury-match';
import { westgate } from './hawkesbury-westgate';
import { openSite } from './hawkesbury-court-roads';

function fits(b:Building,x:number,y:number,az:number,l:number,w:number){
  return Math.hypot(b.x-x,b.y-y)<.04 && Math.abs(b.axisDeg-az)<.03 &&
    Math.abs(b.length-l)<.03 && Math.abs(b.width-w)<.03;
}
const oldHouse=(b:Building)=>!b.shape && b.buildingId===undefined && b.kind==='house' &&
  fits(b,626505.77,5054532.96,137,19.72,8.75) && Math.abs(b.ground-21.09)<.1;
const oldPorch=(b:Building)=>!b.shape && b.buildingId===undefined && b.kind==='house' &&
  fits(b,626521.4,5054511.47,63,18.17,11.73) && Math.abs(b.ground-20.65)<.1;
const porchHouse=(b:Building)=>!b.shape && b.buildingId===undefined && b.site?.id===b.id && oldPorch(b.site) &&
  fits(b,626518.28,5054508.47,63,14.02,9.14) && b.eave===2.77 && b.ridge===5.99 && b.floorGround===20.94;
const deckHouse=(b:Building)=>!b.shape && b.buildingId===undefined && b.site?.id===b.id && oldHouse(b.site) &&
  fits(b,626501.99,5054529.92,137,18.3,9.68) && b.floorGround===21.27 && b.eave===3.52 && b.ridge===6.02;

// The low garage is the base of the deck, not a second dwelling. Its
// ceiling meets the living floor. The concrete continues down to the drive.
const frame={e:626501.99,n:5054529.92,az:137};
const left=-9.12,right=-2.92,back=4.84,front=11.98;
const [east,north]=frameToMap(frame,(left+right)/2,(back+front)/2);

// Both additions have a low horizontal floor and their own contact box.
// Use the existing dwelling identity for delivery, removal and impact.
export function hillsideParts(list:readonly Building[],roads:readonly Road[],survey:readonly Building[],id:number) {
  const parts:Building[]=[];
  if(!Number.isSafeInteger(id+1) || !matchedStreet(westgate[0],roads))return parts;
  function add(check:(b:Building)=>boolean, original:(b:Building)=>boolean,
      l:number,r:number,s:number,t:number,bottom:number) {
    const homes=list.filter(check),sources=survey.filter(original);
    if(homes.length!==1 || sources.length!==1 || homes[0].id!==sources[0].id)return;
    const [home]=homes;
    const neighbours=[...list,...survey].filter(b=>b!==home && b!==sources[0]);
    const place={e:home.x,n:home.y,az:home.axisDeg};
    const [x,y]=frameToMap(place,(l+r)/2,(s+t)/2);
    if(neighbours.some(b=>b.id===home.id || b.buildingId===home.id || b.id===id) ||
      !openSite(roads,neighbours,x,y,place.az*Math.PI/180,(r-l)/2,(t-s)/2))return;
    const footprint=[[l,s],[r,s],[r,t],[l,t]].map(([a,b])=>frameToMap(place,a,b));
    parts.push({id:id++,buildingId:home.id,shape:'block',kind:'large',confidence:1,
      x,y,axisDeg:place.az,length:r-l,width:t-s,ground:home.floorGround!,
      foundationGround:bottom,roof:'flat',eave:.12,ridge:.12,footprint});
  }
  add(deckHouse,oldHouse,left,right,back,front,17.18);
  add(porchHouse,oldPorch,-8.69,-7.01,-3.35,3.35,19.72);
  return parts;
}

export function garageSill(list:readonly Building[]) {
  const wall=list.find(b=>b.shape==='block' && b.buildingId!==undefined && b.roof==='flat' &&
    b.eave===.12 && b.ground===21.27 && fits(b,east,north,frame.az,right-left,front-back));
  if(wall && list.some(b=>b.id===wall.buildingId && deckHouse(b))) {
    return [frameToMap(frame,left-.58,front-.08),frameToMap(frame,right+.23,front-.08)];
  }
}

const trim='#f7f5ed', shadow='#4b4f55', wood='#a88b68';
export function hillsideFronts(list:readonly Building[],parts:readonly Building[],
    fronts:Map<Building,Facade>,low:boolean,exag:number){
  const garage=parts.find(p=>p.axisDeg===137), step=parts.find(p=>p.axisDeg===63);
  for(const b of list){
    if(b===step){
      fronts.set(b,{profile:'flat',wall:'#948677',roof:'#a19789',panels:[],strokes:[]});
      continue;
    }
    const porch=porchHouse(b) && step?.buildingId===b.id && list.includes(step);
    const deck=deckHouse(b) && garage?.buildingId===b.id && list.includes(garage);
    const shed=b.site?.id===b.id && fits(b,626489.58,5054467.32,335.24,7.01,3.82) && b.eave===2.85;
    const backGarage=b.kind==='shed' && !b.shape && fits(b,626533.33,5054539.38,37,10.25,10.14) && b.eave===2.67;
    const cottage=b.kind==='house' && !b.shape && fits(b,626527.54,5054489.58,161,21.37,7.96) && b.eave===2.67;
    if(b!==garage && !porch && !deck && !shed && !backGarage && !cottage)continue;
    const f:Facade={panels:[],strokes:[],blocks:[],sheets:[]};
    const u=b.length/2,v=b.width/2;
    const panel=(end:boolean,sign:-1|1,x:number,h:number,w:number,t:number,colour:string|null,d=.045)=>
      f.panels.push([end,sign,x-w/2,x+w/2,h,h+t,colour,d]);
    const block=(a:number,c:number,d:number,g:number,lo:number,hi:number,colour:string)=>
      f.blocks!.push([a,c,d,g,lo,hi,colour]);
    const sash=(end:boolean,sign:-1|1,x:number,h:number,w:number,t:number)=>{
      panel(end,sign,x,h-.095,w+.19,t+.19,trim);
      panel(end,sign,x,h,w,t,null,.065);
      panel(end,sign,x,h,.065,t,trim,.082);
      if(!low)panel(end,sign,x,h+.59*t,w,.044,trim,.084);
    };
    if(porch){
      // The white triangular porch projects from the downhill gable.
      f.profile='gable';
      const a=-u-1.68,c=-u+.035;
      block(a-.36,a,-2.65,-.67,-.93,-.08,'#918b83');
      for(const z of [-3.14,3.14])block(a+.035,a+.20,z-.08,z+.08,.12,2.62,trim);
      block(a,c,-3.36,3.36,2.55,2.72,trim);
      for(const edge of [-3.49,3.49]){
        const end=edge>0;
        const q:[number,number,number][]=[[a-.13,0,4.58],[a-.13,edge,2.72],[c,edge,2.72],[c,0,4.58]];
        f.sheets!.push([end?q:q.reverse(),'#66656a']);
      }
      f.strokes.push([true,-1,[[-3.38,2.7],[3.38,2.7],[.04,4.53],[-.04,4.53]],trim,1.69]);
      for(const t of [-2.94,2.94])sash(true,-1,t,.87,1.05,1.36);
      sash(true,-1,.47,.86,1.67,1.46);
      panel(true,-1,-1.56,.12,1.2,2.3,trim);
      panel(true,-1,-1.56,.12,1,2.16,'#26344a',.074);
      panel(true,-1,-1.56,1.55,.58,.48,null,.095);
      panel(true,-1,0,3.35,.69,.46,shadow,1.71);
      if(!low)for(let j=0;j<4;j++)panel(true,-1,0,3.38+j*.118,.68,.045,trim,1.73);
      for(const side of [-1,1] as const)for(const x of [-4.38,.09,4.53])sash(false,side,x,.83,1.23,1.27);
      for(const z of [-1.94,1.94])sash(true,1,z,.84,1.12,1.26);
    }else if(deck){
      f.profile='gable';
      panel(false,1,-6.08,.13,3.17,2.36,trim);
      panel(false,1,-6.08,.23,2.96,2.16,null,.065);
      panel(false,1,-6.08,.21,.095,2.2,trim,.085);
      for(const x of [-2.55,1.04,4.18,7.27])sash(false,1,x,1,1.62,1.51);
      for(const end of [-1,1] as const)for(const z of [-2.22,2.22])sash(true,end,z,1.02,1.45,1.41);
      for(const x of [-6.4,-2.17,2.01,6.61])sash(false,-1,x,1.16,1.22,1.22);
    }else if(b===garage){
      f.wall='#958f84';f.roof=wood;f.profile='flat';
      const curb=-3.61*exag;
      // Keep the door on the lower pad when hill exaggeration changes.
      const door=(x:number,h:number,w:number,t:number)=>{
        panel(false,1,x,h-.08,w+.24,t+.2,shadow,.051);
        panel(false,1,x,h,w,t,trim,.093);
        if(!low)for(let y=.43;y<t-.1;y+=.45)panel(false,1,x,h+y,w,.038,'#bab8b4',.135);
      };
      door(-.93,curb,3.35,2.59);
      door(1.9,curb+.45*exag,1.04,2.17);
      // Mitred upper corners where the stone meets the overhead door.
      for (const side of [-1,1]){
        const a=-.93+side*1.675,h=curb+2.59;
        f.strokes.push([false,1,[[a,h-.34],[a,h],[a-side*.35,h],[a-side*.23,h-.13]],'#766f63',.152]);
      }
      for(const x of [-2.86,1]) {
        panel(false,1,x,curb+2.01,.21,.36,'#252a2d',.098);
        panel(false,1,x,curb+2.10,.12,.18,'#ece5c7',.119);
      }
      // Posts and glass are open toward the sliding door at the back.
      for(const side of [-1,1]){
        const z=side*(v-.08);
        if(side===1)block(-u,u,z-.06,z+.06,1.08,1.19,wood);
        for(const x of side===1 ? [-u+.095,0,u-.095] : [-u+.095,u-.095])block(x-.064,x+.064,z-.06,z+.06,.12,1.09,wood);
        const x=side*(u-.08);
        block(x-.06,x+.06,-v,v,1.08,1.19,wood);
        block(x-.065,x+.065,-.07,.07,.12,1.09,wood);
      }
      if(!low){
        // Offset courses across the exposed foundation, with short returns on both ends.
        for(let row=0;curb+.31+row*.43<.02;row++) {
          const h=curb+.31+.43*row;
          panel(false,1,0,h,b.length,.043,'#6f6863',.021);
          for(let x=-u+.42+(row%2)*.5;x<u-.05;x+=1.17)
            panel(false,1,x,h-.37,.035,.38,'#756f69',.021);
          for(const side of [-1,1] as const)panel(true,side,0,h,b.width,.038,'#746c63',.039);
        }
        for(const x of [-1.48,1.48])panel(false,1,x,.24,2.8,.79,'#859595',-.076);
      }
    }else if(cottage){
      f.profile='gable';f.wall='#e6e3da';f.roof='#697580';
      block(3.55,4.34,-.66,.14,4.32,5.91,'#914f39');
      block(3.48,4.41,-.72,.2,5.91,6.01,'#8a8078');
      for(const x of [-8.29,-5.64,1.17,5.87,8.44])sash(false,1,x,.9,1.39,1.25);
      panel(false,1,-2.23,.03,1.26,2.21,trim);
      panel(false,1,-2.23,.06,1.02,2.1,'#687582',.072);
      panel(false,1,-2.23,1.23,.7,.7,null,.101);
      for(const side of [-1,1] as const){
        sash(true,side,-1.89,.93,1.22,1.22);
        sash(true,side,1.89,.93,1.22,1.22);
      }
      for(let i=0;i<5;i++){
        const p=(k:number,r:number):[number,number]=>[3.54+r*Math.sin(k*Math.PI/5),1.99+r*Math.cos(k*Math.PI/5)];
        f.strokes.push([false,1,[p(2*i-1,.165),p(2*i,.46),p(2*i+1,.165),[3.54,1.99]],'#713e33',.069]);
      }
    }else if(shed){
      f.wall='#b2a18a';f.roof='#544f49';
      panel(false,1,-1.09,-.1,1.26,2.42,'#766954');
      panel(false,1,-1.09,-.09,1.09,2.28,'#55575b',.069);
      for(const x of [-2.29,1.95]){
        panel(false,1,x,1.37,.31,.42,trim);
        if(!low)for(let j=0;j<3;j++)panel(false,1,x,1.46+j*.095,.18,.022,'#797678',.079);
      }
      for(const side of [-1,1] as const){
        panel(false,side,0,2.66,b.length,.18,'#806752');
        panel(false,1,side*(u-.072),-.11,.13,2.83,'#796750',.061);
      }
    }else{
      f.profile='gable';
      panel(true,-1,0,-.25,8.12,2.82,trim);
      panel(true,-1,0,-.19,7.84,2.61,'#a5a39e',.073);
      if(!low)for(let j=0;j<5;j++)panel(true,-1,0,.23+.45*j,7.84,.038,'#6d6c6a',.131);
      for(const side of [-1,1] as const)sash(false,side,0,1.03,1.18,.83);
    }
    fronts.set(b,f);
  }
}
