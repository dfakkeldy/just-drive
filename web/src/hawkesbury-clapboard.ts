import type { Building, Facade } from './buildings';
import { houseElevation } from './hawkesbury-gables';

type House = [name:string,x:number,y:number,bearing:number,length:number,width:number,
  eave:number,ridge:number,floor:number,front:1|-1,end:boolean];
const walls:House[]=[
  ['shutters',628899.11,5052550.94,125.55,13.28,9.72,3.16,4.74,38.41,1,false],
  ['blue',628952.23,5052514.99,30.04,11.89,6.84,2.67,5.43,39.65,-1,true],
  ['garage',628993.72,5052501.66,114.13,27.23,10.69,3.26,4.99,40.85,1,false],
  ['corner',628927.27,5052494.06,22.48,11.91,10.58,4.24,6.96,37.93,1,true],
  ['pines',628980.36,5052467.31,21.2,10.7,9.42,5.08,6.87,39.32,1,true],
  ['white',629004.53,5052456.17,114.95,10.35,9.59,5.17,7.31,39.29,-1,false],
  ['twin',629021.19,5052447.64,112.53,8.58,7.92,2.94,4.51,39.21,-1,false],
  ['high',629035.26,5052443.42,22.43,10.82,8.46,4.94,7.12,38.25,1,true],
];

const trim='#f2f0e9',brown='#695142';
type Cover=Pick<Building,'x'|'y'|'axisDeg'|'ground'|'length'|'width'|'eave'|'ridge'>;

// The drone gives the main roof a metre of clearance on every side.
// Only parts outside that box or higher than the ridge need a second
// floor. Work in the same rotated coordinates as the finished wall.
export function protectFront(b:Building,face:Facade,out:Cover[]){
  const a=b.axisDeg*Math.PI/180;
  const boxes:[number,number,number,number,number][]=[];
  const cover=(l:number,r:number,p:number,q:number,h:number)=>{
    if(l> -b.length/2-1 && r<b.length/2+1 && p> -b.width/2-1 && q<b.width/2+1 &&
        h<=Math.max(b.ridge,b.eave))return;
    boxes.push([l,r,p,q,h]);
  };
  for(const [l,r,p,q,,h] of face.blocks??[])cover(l,r,p,q,h);
  for(const [corners] of face.sheets??[]){
    const x=corners.map(c=>c[0]),z=corners.map(c=>c[1]);
    cover(Math.min(...x),Math.max(...x),Math.min(...z),Math.max(...z),Math.max(...corners.map(c=>c[2])));
  }
  // High faces first so the cap can cover the trim and steps below it.
  const placed:typeof boxes=[];
  for(const [l,r,p,q,h] of boxes.sort((x,y)=>y[4]-x[4])){
    if(placed.some(([x,y,z,w])=>x-1<l && y+1>r && z-1<p && w+1>q))continue;
    const u=(l+r)/2,v=(p+q)/2;
    out.push({x:b.x+u*Math.sin(a)+v*Math.cos(a),y:b.y+u*Math.cos(a)-v*Math.sin(a),
      axisDeg:b.axisDeg,ground:b.floorGround??b.ground,length:r-l,width:q-p,eave:h,ridge:h});
    placed.push([l,r,p,q,h]);
  }
}

export function ryansFronts(list:readonly Building[],fronts:Map<Building,Facade>,low:boolean,exag:number){
  const roofs:Cover[]=[];
  for(const b of list){
    if(b.x<628895 || b.x>629041 || b.y<5052438 || b.y>5052555 || b.shape ||
        b.kind!=='house' || b.buildingId!==undefined || b.site?.id!==b.id || fronts.has(b))continue;
    const row=walls.find(([,x,y,a,l,w,h,r,floor])=>Math.hypot(b.x-x,b.y-y)<.042 &&
      Math.abs(b.axisDeg-a)<.04 && Math.abs(b.length-l)<.03 && Math.abs(b.width-w)<.03 &&
      Math.abs(b.eave-h)<.03 && Math.abs(b.ridge-r)<.03 && Math.abs((b.floorGround??b.ground)-floor)<.035);
    if(!row)continue;
    const [name,,,,,,,,,side,end]=row;
    const {f,span,foot,at,panel,box,glass,entry,garage,gable,roofEdge}=houseElevation(b,side,end,low,exag);
    if(end && name!=='pines'){
      if(b.roof!=='gable')continue;
      f.profile='gable';
      for(const dir of [-1,1]){
        const x=dir*(span+.247),y=b.eave-(b.ridge-b.eave)*.247/span;
        f.sheets!.push([[at(0,.307,b.ridge+.032),at(x,.307,y+.032),
          at(x,.307,y-.136),at(0,.307,b.ridge-.136)],trim]);
      }
    }
    const shutter=(x:number,w:number,y:number,h:number,c:string,lift=.104)=>{
      for(const dir of [-1,1])panel(x+dir*(w/2+.253),.294,y-.082,y+h+.082,c,lift);
    };
    const opposite=side===1?-1:1;
    // A shallow hip over an enclosed bay. The little ridge stays behind
    // the flashing so the roof falls away from the upper-storey window.
    const bay=(x:number,w:number,d:number,y:number,c:string,tile:string)=>{
      box(x,w,-.065,d,foot,y,c);
      box(x,w+.25,-.09,d+.15,y-.05,y+.09,trim);
      const left=x-w/2-.125,right=x+w/2+.125;
      const a=at(left,d+.15,y+.09),b=at(right,d+.15,y+.09);
      const h=at(x-.021,-.09,y+.658),j=at(x+.021,-.09,y+.658);
      f.sheets!.push([[a,b,j,h],tile]);
      for(const [u,corner,peak] of [[left,a,h],[right,b,j]] as const){
        f.sheets!.push([[at(u,-.09,y+.09),corner,peak,at(u+(x-u)*.16,-.09,y+.181)],tile]);
      }
    };
    panel(0,span*2,foot,.174,'#b4b0a4',.019);
    for(const dir of [-1,1] as const){
      panel(dir*(span-.063),.126,0,b.eave,trim,.039);
      for(const x of [-1.93,1.94]){
        f.panels.push([!end,dir,x-.72,x+.72,.9,2.28,trim,.052],
          [!end,dir,x-.61,x+.61,1.01,2.167,null,.078]);
        if(b.eave>4.65)f.panels.push([!end,dir,x-.53,x+.53,3.15,4.32,null,.07]);
      }
      if(!low)f.panels.push([end,opposite,dir*1.92-.61,dir*1.92+.61,1.05,2.27,null,.046]);
    }
    switch(name){
      case 'shutters': {
        const blue='#7792ae';
        gable(3.14,6.42,.55,-2.28,foot,2.92,4.2,'#e4dbb8','#695546');
        for(const x of [1.63,4.61]){
          glass(x,1.36,1.16,1.16,2,.606);
          shutter(x,1.36,1.16,1.16,blue,.654);
        }
        glass(-4.19,3.39,.69,1.66,4);
        shutter(-4.19,3.39,.69,1.66,blue);
        panel(-1.24,1.22,.46,2.64,trim,.093);
        panel(-1.24,1.02,.51,2.55,'#ecf1f4',.12);
        panel(-1.24,.62,1.52,2.4,null,.14);
        box(-1.24,2.03,-.05,1.01,foot,.514,brown);
        for(let j=0;j<Math.ceil((.51+.22*exag)/.18);j++){
          box(-1.24,1.81,1.01+j*.253,1.263+j*.253,foot,.51-.177*(j+1),brown);
        }
        for(const x of [-2.14,-.35]){
          box(x,.124,.73,.86,.49,1.49,brown);
          box(x,.131,-.03,.89,1.4,1.51,brown);
          for(let j=1;j<5;j++)box(x,.054,.14*j,.14*j+.071,.48,1.43,brown);
        }
        box(-span+.12,.71,-5.32,-4.49,foot,5.48,'#824839');
        box(-span+.12,.82,-5.38,-4.44,5.46,5.63,'#634e40');
        break;
      }
      case 'blue': {
        // The lane climbs toward the house. Steps turn onto the
        // right-hand drive, leaving the short front bank intact.
        gable(-.79,4.93,.49,-.34,foot,2.52,3.22,'#ced6dc');
        glass(-1.04,1.236,1.02,1.09,2,.55);
        shutter(-1.04,1.236,1.02,1.09,trim,.585);
        panel(2.53,1.14,.05,2.16,trim,.059);
        panel(2.53,.964,.139,2.1,'#dbdfdf',.092);
        panel(2.53,.49,1.28,1.91,null,.122);
        box(2.53,1.61,-.11,1.26,foot,.108,trim);
        for(let j=0;j<5;j++)box(1.793+j*.364,.064,1.16,1.24,.1,.94,trim);
        box(2.53,1.565,1.13,1.27,.9,.98,trim);
        // The roof fits below the eave. Keep the service on the other corner.
        roofEdge(2.39,2.11,2.33,1.41);
        const count=Math.ceil((.1+.68*exag)/.185);
        for(let i=1;i<=count;i++){
          box(3.335+(i-.5)*.266,.266,.08,1.24,foot,.108-i*(.1+.66*exag)/count,trim);
        }
        box(3.215,.127,1.07,1.21,.1,2.26,trim);
        break;
      }
      case 'garage': {
        // The two overhead bays reach a lower, shared paved apron.
        const floor=.08-.69*exag;
        garage(2.195,3.35,.659,.674,.705,true);
        garage(5.865,3.35,.67,.708,.697,true);
        panel(9.14,1.24,floor-.01,floor+2.19,trim,.054);
        panel(9.14,.987,floor+.04,floor+2.105,'#d5d3cb',.078);
        glass(11.58,1.34,floor+.91,1.18);
        glass(-10.23,3.69,.63,1.78,4,.052,true);
        glass(-5.7,1.83,.82,1.53,2,.052,true);
        entry(-1.85,.12);
        const stairs=Math.ceil((.6*exag+.12)/.185);
        for(let j=0;j<stairs;j++){
          const h=.12-(j+1)*(.614*exag+.12)/stairs;
          box(-1.85,1.89,.845+j*.259,1.104+j*.259,foot,h,'#ac784e');
        }
        break;
      }
      case 'corner':
        panel(0,2*span,-.33,.45,'#aca99e',.021);
        gable(.11,9.99,.67,-.18,2.41,2.48,3.38,'#aaa69f');
        glass(-1.61,1.14,3.62,1.52,1);
        glass(1.63,1.14,3.62,1.52,1);
        entry(-2.83,.18);
        glass(.92,3.81,.62,1.52,4);
        break;
      case 'pines':
        bay(-.93,5.85,1.17,2.42,'#b3b2b3','#595659');
        glass(-1.12,1.63,1.04,1.13,2,1.228,true);
        glass(-1.14,1.63,3.24,1.11,2,.069,true);
        entry(3.32,.63);
        roofEdge(3.32,2.39,2.943,1.21);
        for(const x of [2.35,4.29])box(x,.13,.91,1.05,foot,2.88,trim);
        break;
      case 'white':
        for(const x of [-2.69,2.88]){
          glass(x,1.58,3.21,1.39,1,.064);
          shutter(x,1.58,3.21,1.39,'#583d3d');
        }
        bay(-2.43,4.28,1.39,2.33,'#eeeae5','#474650');
        glass(-2.43,1.65,.756,1.28,1,1.448);
        shutter(-2.43,1.65,.756,1.28,'#583d3d',1.484);
        glass(2.64,2.41,.8,1.57,3,.064);
        shutter(2.64,2.41,.8,1.57,'#583d3d');
        // The door is on the bay's short return, facing the deck.
        box(-.27,.067,.06,1.29,.32,2.297,trim);
        box(-.217,.063,.158,1.176,.33,2.219,'#61514f');
        box(-.183,.036,.271,1.042,1.19,2.124,'#34414b');
        box(2.18,4.95,-.012,1.49,foot,.33,'#918073');
        for(let j=1;j<=Math.ceil((.33+.23*exag)/.178);j++)
          box(4.655+(j-.5)*.265,.265,.07,1.45,foot,.33-j*.172,brown);
        box(2.18,4.95,1.346,1.482,1.28,1.36,brown);
        for(let i=0;i<=18;i++)box(-.21+i*.266,.063,1.385,1.45,.31,1.32,brown);
        break;
      case 'twin':
        garage(-1.685,2.83,.059,.221,.036,true);
        garage(1.465,2.83,.04,.046,.035,true);
        break;
      case 'high':
        glass(.04,.91,5.37,.87);
        for(const x of [-1.52,1.59])glass(x,1.13,3.26,1.54,1);
        glass(.79,2.96,.87,1.72,3);
        entry(-2.53,.41,'#a6a4a0');
        break;
    }
    fronts.set(b,f);
    protectFront(b,f,roofs);
  }
  return roofs;
}
