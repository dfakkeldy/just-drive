import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import { openSite } from './hawkesbury-court-roads';
import { houseElevation } from './hawkesbury-gables';
import { frameToMap } from './site-kit';

type Style='station'|'gallery'|'hall'|'boathouse';
type Roof=[name:Style,e:number,n:number,az:number,l:number,w:number,g:number,
  eave:number,ridge:number,kind:Building['kind']];
const roofs:Roof[]=[
  ['station',627592.37,5052403.65,143,26.19,11.01,2.64,3.1,6.28,'house'],
  ['gallery',627555.86,5052451.72,142,17.58,10.09,2.66,2.83,5.06,'house'],
  ['hall',627511.83,5052498.45,148,19.82,12.74,2.55,3.99,8.87,'large'],
  ['boathouse',627506.34,5052511.03,143,14.49,7.46,2.53,2.79,5.71,'shed'],
];

function shelter(b:Building,style:Style) {
  const [length,width,u,v,ridge]=style==='station' ? [26.91,11.73,0,0,b.ridge] :
    style==='gallery' ? [16.46,11.94,0,1.347,5.16] :
    style==='hall' ? [3.27,1.68,-7.83,-b.width/2-.69,2.04] : [6.38,1.78,.94,-b.width/2-.75,1.06];
  const [x,y]=frameToMap({e:b.x,n:b.y,az:b.axisDeg},u,v);
  return {x,y,axisDeg:b.axisDeg,ground:b.floorGround??b.ground,length,width,eave:ridge,ridge};
}

// The station and the visitors' building have open galleries within
// their roof outlines. The low boat shed ends before the high gable.
// Keep the survey and the customer, drawing only the enclosed walls.
export function waterBuildings(list:readonly Building[],survey:readonly Building[],roads:readonly Road[]){
  const styles=new Map<Building,Style>();
  const replacement=new Map<Building,Building>();
  for(const [style,x,y,az,l,w,g,eave,ridge,kind] of roofs){
    const matches=(b:Building)=>!b.shape && !b.site && b.buildingId===undefined &&
      b.roof==='gable' && Math.hypot(b.x-x,b.y-y)<.025 && Math.abs(b.axisDeg-az)<.025 &&
      Math.abs(b.length-l)<.025 && Math.abs(b.width-w)<.025 && Math.abs(b.eave-eave)<.025 &&
      Math.abs(b.ridge-ridge)<.025 && Math.abs((b.floorGround??b.ground)-g)<.025;
    const before=survey.filter(matches),after=list.filter(matches);
    if(before.length!==1 || after.length!==1 || before[0].kind!=='house' || after[0].kind!==kind ||
        before[0].id!==after[0].id)continue;
    const b=after[0],part=(q:Building)=>q.id===b.id || q.buildingId===b.id;
    if(list.filter(part).length!==1 || survey.filter(part).length!==1)continue;

    const [length,width,dx,dz]=style==='station' ? [19.53,8.43,0,0]
      : style==='gallery' ? [15.63,8.04,.13,-.82] : [10.03,7.46,-2.23,0];
    const toMap=(u:number,v:number)=>frameToMap({e:b.x,n:b.y,az:b.axisDeg},u+dx,v+dz);
    const [e,n]=toMap(0,0);
    const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>toMap(u*length/2,v*width/2));
    const shell=style==='hall' ? b : {...b,x:e,y:n,length,width,footprint};
    const roof=shelter(shell,style);
    // The road trimmer only sees the enclosed wall. Check the roof
    // edge before admitting a smaller body below the overhang.
    const neighbours=style==='station' || style==='gallery' ?
      [...list,...survey].filter(o=>o.id!==b.id) : [];
    if(!openSite(roads,neighbours,roof.x,roof.y,az*Math.PI/180,roof.length/2,roof.width/2))continue;
    replacement.set(b,shell);
    styles.set(shell,style);
  }
  return {styles,buildings:list.map(b=>replacement.get(b)??b)};
}

const white='#f6f5e9',bronze='#76644e',grey='#7c7774',beam='#e8e0ce';
type Corner=[number,number,number];

export interface WaterObstacle {
  owner:number; east:number; north:number; heading:number; half:number; halfWidth:number;
}

export function waterFronts(list:readonly Building[],styles:ReadonlyMap<Building,Style>,
    fronts:Map<Building,Facade>,low:boolean,scale:number,obstacles:WaterObstacle[]){
  const cover:Pick<Building,'x'|'y'|'axisDeg'|'ground'|'length'|'width'|'eave'|'ridge'>[]=[];
  for(const b of list){
    const style=styles.get(b);
    if(!style || fronts.has(b))continue;
    const hall=style==='hall',shed=style==='boathouse';
    const {f,panel,box,span,depth,foot,at,glass}=houseElevation(b,hall||shed?-1:1,shed,low,scale);
    // Place a contact at the drawn block, leaving the rest of the platform open.
    function obstacle(a:number,d:number,l:number,r:number){
      const [east,north]=frameToMap({e:b.x,n:b.y,az:b.axisDeg},(a+d)/2,(l+r)/2);
      obstacles.push({owner:b.buildingId??b.id,east,north,heading:b.axisDeg*Math.PI/180,
        half:(d-a)/2,halfWidth:(r-l)/2});
    }
    function solidBox(...args:Parameters<typeof box>){
      box(...args);
      const [a,d,l,r]=f.blocks!.at(-1)!;
      obstacle(a,d,l,r);
    }
    cover.push(shelter(b,style));
    f.fixedPlatform=true;
    if(style==='station'){
      f.profile='hip';
      f.hipCover=[13.095,5.505];
      f.wall='#b84e3b';f.roof='#656571';
      const deck=.15+.093*scale;
      // The soffit meets the hip just inside the drip edge on all four sides.
      const top=b.eave-.195*(b.ridge-b.eave)/5.505;
      box(0,26.24,-depth-5.57,5.57-depth,foot,deck,'#907357');
      box(0,26.62,-depth-5.71,5.71-depth,top-.124,top,beam);
      for(const side of [-1,1]){
        for(const x of [-12.75,-7.74,-2.67,2.67,7.74,12.75])
          solidBox(x,.19,side*5.27-depth-.095,side*5.27-depth+.095,deck,top-.111,white);
        solidBox(side*12.75,.19,-depth-.095,-depth+.095,deck,top-.111,white);
        // Two narrow roof lights on each end slope.
        if(!low)for(const distance of [9.14,10.96]){
          const row=(x:number,z:number):Corner=>[side*x,z,b.ridge+.07-
            (x-7.59)*(b.ridge-b.eave)/5.505];
          f.sheets!.push([[row(distance,-.77),row(distance,.77),row(distance+.71,.77),row(distance+.71,-.77)],'#849199']);
        }
      }
      // The two shallow skylights face the water.
      for(const x of [-2.18,1.4]){
        const slope=(u:number,z:number,h:number):Corner=>[x+u,z,b.ridge+h-z*(b.ridge-b.eave)/5.505];
        for(const [w,t,d,h,colour] of [[.527,.685,1.59,.072,'#33373e'],[.456,.769,1.528,.11,'#878b92']] as const)
          f.sheets!.push([[slope(-w,t,h),slope(w,t,h),slope(w,d,h),slope(-w,d,h)],colour]);
      }
      // The main double entrance, transom, ticket-office windows
      // and the narrower end door all sit behind the column line.
      const door=(x:number,w:number)=>{
        panel(x,w+.165,deck,deck+2.215,white,.048);
        panel(x,w,deck,deck+2.14,'#928f9a',.069);
        glass(x,w-.255,deck+.33,1.592,2,.084);
        if(!low)panel(x,w-.25,deck+1.15,deck+1.19,white,.173);
      };
      door(-5.76,1.91);door(7.53,1.02);
      for(const x of [-3.51,-1.66,.25,2.08,5.78,8.86]){
        glass(x,x<3?1.02:.8,deck+.763,1.335,2);
        if(!low)panel(x,.994,deck+1.73,deck+1.77,white,.146);
      }
      for(const x of [-1.34,1.38]){
        solidBox(x,2.14,.5,1.125,deck,deck+.43,'#694b3c');
        for(let i=0;i<3;i++)box(x,2.18,1.125,1.17,deck+.045+.16*i,deck+.121+.16*i,grey);
        box(x,2.04,.55,1.1,deck+.435,deck+.56,'#597138');
        if(!low)for(let i=0;i<5;i++)box(x+.39*(i-2),.17,.68,1.02,deck+.556,deck+.67,i%2?'#ecad53':'#c43849');
      }
      for(const s of [-1,1] as const){
        f.panels.push([true,s,-.69,.69,deck,deck+2.2,white,.051],[true,s,-.561,.561,deck,deck+2.1,'#8e8892',.077]);
        for(const x of [-6.25,-1.3,3.35,7.65])if(s===-1)
          f.panels.push([false,s,x-.5,x+.5,deck+.8,deck+2.09,null,.036]);
      }
    }else if(style==='gallery'){
      f.wall='#67696d';f.roof='#686975';f.profile='gable';
      const deck=.132+.065*scale;
      const x=1.25,reach=3.14,outer=3.79;
      box(x,7.34,-.04,reach-.12,foot,deck,'#927963');
      for(const sign of [-1,1]){
        const u=x+sign*3.43;
        for(const d of [.44,reach-.28])solidBox(u,.137,d-.072,d+.072,deck,2.803,beam);
        // Bear on both columns and meet the lintel behind the fascia.
        box(u,.181,-.03,reach-.074,2.747,2.94,grey);
        const eave=(i:number)=>4.977-(i-x)*sign*.575;
        const a=u-sign*.082,b=u+sign*.082;
        f.sheets!.push([[at(a,-.02,2.889),at(a,reach-.113,2.889),
          at(a,reach-.113,eave(a)),at(a,-.02,eave(a))],grey],
          [[at(b,-.02,2.889),at(b,reach-.113,2.889),
          at(b,reach-.113,eave(b)),at(b,-.02,eave(b))],grey]);
      }
      const corner=(u:number,d:number):Corner=>at(x+u,d,4.977-Math.abs(u)*.575);
      for(const side of [-outer,outer]){
        const a=corner(0,-3.96),c=corner(0,reach),r=corner(side,reach),z=corner(side,-.33);
        f.sheets!.push([[a,c,r,z],f.roof],[[c,r,at(x+side,reach,r[2]-.135),at(x,reach,c[2]-.135)],white]);
      }
      f.sheets!.push([[at(x-3.65,reach-.058,2.77),at(x+3.65,reach-.058,2.77),
        at(x+.003,reach-.058,4.89),at(x-.003,reach-.058,4.89)],f.wall]);
      box(x,7.317,reach-.15,reach-.027,2.67,2.797,f.wall);
      box(x,.93,reach-.021,reach+.012,3.22,3.58,beam);
      for(const [l,r] of [[-span-.25,x-3.44],[x+3.44,span+.25]])
        box((l+r)/2,r-l,.255,.308,2.554,2.67,'#dfa933');
      for(const u of [-1.37,4.14])panel(u,1.17,deck,deck+2.06,white,.067);
      glass(1.42,3.434,deck+.86,1.33,4);
      glass(-5.95,1.48,deck+.88,1.343,2);
      glass(6.57,1.08,deck+.83,1.34,2);
      // The short west end has a small window beside the ramp.
      f.panels.push([true,-1,1.13,2.43,.838,2.066,white,.051],[true,-1,1.222,2.347,.927,1.985,null,.084],
        [true,-1,1.737,1.794,.912,1.99,white,.136]);
      const rise=(u:number)=>deck+(deck+.119*scale)*(u+2.24)/5.38;
      const palette='#998873';
      // Handrail and sloping access at the rail end.
      const left=-7.62,right=-2.24;
      const p=(u:number,d:number,h:number)=>at(u,d,rise(u)+h);
      f.sheets!.push([[p(left,.01,0),p(right,.01,0),p(right,1.44,0),p(left,1.44,0)],palette]);
      const strip=(d:number,y:number)=>f.sheets!.push([[p(left,d,y),p(right,d,y),p(right,d,y+.069),p(left,d,y+.069)],grey]);
      obstacle(left-.0305,right+.0305,depth+1.375,depth+1.44);
      strip(1.44,-.065);strip(1.44,.922);strip(1.44,.112);
      for(let i=0;i<=(low?9:31);i++){
        const u=left+(right-left)*i/(low?9:31);
        box(u,.061,1.375,1.433,rise(u)-.02,rise(u)+.956,grey);
      }
    }else if(hall){
      f.profile='gable';f.roof='#5e5751';f.wall='#ece5d6';
      for(const x of [-6.25,-1.02,4.38]){
        glass(x,1.18,1.49,1.13,3);
        if(!low)panel(x,1.19,1.852,1.902,white,.142);
      }
      f.panels.push([true,-1,1.98,2.65,4.98,5.56,null,.041]);
      // A short wooden enclosure alongside the joint of the two roofs.
      solidBox(7.83,3.05,.01,1.414,foot,1.941,'#a3967e');
      if(!low)for(let i=1;i<7;i++)box(7.83,3.04,1.414,1.436,i*.27,i*.27+.031,bronze);
    }else{
      f.profile='gable';f.roof='#5a514a';f.wall='#e9e1d0';
      panel(.23,4.072,foot,2.59,white);
      panel(.23,3.77,-.23,2.418,'#dfdad0',.067);
      for(let i=1;i<=5;i++)panel(.23,3.72,i*.392,i*.392+.03,'#b0aca5',.098);
      for(let i=0;i<5;i++)panel(0,1.15,3.49+i*.153,3.568+i*.153,'#4c5356',.07);
      // The stack of timber floats is low enough to see the blank wall behind.
      for(let i=0;i<3;i++){
        const d=-depth+2.06*i-3;
        solidBox(-span-.773,1.283,d-1.01,d+.984,foot,.397,'#887d6b');
        for(const h of [.397,.541]){
          box(-span-.773,1.297,d-1.004,d+.991,h,h+.098,'#b9bab8');
          if(!low)for(const j of [-1,1])box(-span-.773,.14,d+j*.69-.054,d+j*.69+.054,h+.098,h+.144,bronze);
          else box(-span-.773,1.21,d-.82,d+.83,h+.098,h+.144,bronze);
        }
      }
    }
    fronts.set(b,f);
  }
  return cover;
}
