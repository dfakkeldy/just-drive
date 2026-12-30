import type { Building, Facade } from './buildings';

type Side = -1 | 1;
type Opening = [centre:number, width:number, sill:number, height:number, panes?:number];
type Plan = {
  box:[east:number,north:number,axis:number,length:number,width:number,eave:number,ridge:number];
  face:Side;
  door:number;
  glass:Opening[];
  stack?:Side;
  skirt?:string;
  shutters?:string;
  landing?:[left:number,right:number,colour:string,exit:Side];
  wall?:'split'|'cream';
};

const trim='#f6f4ec', brick='#874936', rail='#76543c', weathered='#b5a18a', charcoal='#443b35';

// Window and door centres run left to right as seen from the street.
// Each measured front stays with its wall, even if the survey IDs change.
const plans:Plan[]=[
  {box:[628613.53,5052721.51,117,12.65,9.05,3.12,4.41],face:1,door:-1.43,stack:-1,
    glass:[[-3.7,3.15,.84,1.61,4],[1.53,1.53,1.41,.91],[4.14,1.48,1.41,.91]]},
  {box:[628635.33,5052713.75,115,12.09,8.44,3,5],face:1,door:-.81,stack:-1,
    glass:[[-3.13,2.86,.69,1.69,3],[1.83,1.09,1.42,.8],[4.4,1.25,1.42,.8]]},
  {box:[628669.7,5052696.87,117,12.67,12.62,3.09,4.66],face:1,door:-.71,skirt:'#495470',stack:-1,
    glass:[[-3.05,2.98,.74,1.64,3],[2.17,1.42,1.43,.9],[4.59,1.49,1.43,.9]]},
  {box:[628695.58,5052687.82,105.32,13.53,11.65,3.17,4.56],face:1,door:.2,stack:-1,
    landing:[-1.85,4.45,'#765247',1],glass:[[-3.62,4.27,.44,2.04,5],[2.74,2.73,.88,1.5,3],[5.13,1.31,1.24,1.13]]},
  {box:[628813.12,5052719.96,69.17,11.73,8.36,3.07,4.61],face:1,door:-1.37,stack:-1,
    landing:[-2.61,1.42,charcoal,1],glass:[[-3.81,2.74,.56,1.78,3],[1.58,1.17,1.58,.71],[4.02,1.48,1.58,.71]]},
  {box:[628830.56,5052726.98,69.98,11.73,8.64,2.93,4.7],face:1,door:-1.45,stack:-1,
    landing:[-4.94,.98,'#c28e54',1],shutters:'#854039',glass:[[-3.63,2.59,.52,1.75,3],[1.65,1.27,1.51,.82],[4.1,1.34,1.51,.82]]},
  {box:[628848.45,5052734.25,70.12,11.85,8.63,2.94,4.67],face:1,door:-1.45,stack:-1,
    landing:[-2.42,4.86,weathered,-1],glass:[[-3.87,2.66,.54,1.76,3],[1.88,1.14,1.51,.85],[4.02,1.33,1.51,.85]]},
  {box:[628868.48,5052740.68,70.28,13.13,8.67,2.67,4.88],face:1,door:.46,stack:1,
    landing:[-1.88,2.97,weathered,-1],glass:[[-4.16,1.57,1.3,.92],[-2.29,.67,1.3,.92,1],[3.69,2.52,.42,1.77,3]]},
  {box:[628746.1,5052645.74,68,11.2,10.66,2.62,4.54],face:-1,door:-1.83,stack:-1,
    glass:[[-3.91,2.17,.59,1.61,3],[.85,1.49,1.32,.87],[3.53,1.36,1.32,.87]]},
  {box:[628763.05,5052651.66,68.74,10.68,8.64,3.15,4.55],face:-1,door:-.43,
    landing:[-2.3,2.58,'#85513b',-1],glass:[[-2.99,2.38,.83,1.69,3],[2.87,1.58,1.27,1.09]]},
  {box:[628780.73,5052660.26,68.87,11.92,8.74,2.62,4.71],face:-1,door:-1.07,stack:-1,
    landing:[-2.37,1.51,rail,-1],glass:[[-3.53,2.81,.72,1.51,3],[1.36,1.43,1.35,.87],[4.21,1.43,1.35,.87]]},
  {box:[628836.35,5052683.28,69.54,11.87,8.55,3.01,4.66],face:-1,door:-1.35,stack:-1,shutters:'#303f56',
    glass:[[-3.68,3.01,.66,1.59,3],[1.52,1.27,1.42,.82],[4.08,1.45,1.42,.82]]},
  {box:[628855.15,5052691.07,69.56,13.72,8.72,3,5],face:-1,door:-.72,stack:1,wall:'cream',
    glass:[[-4.71,1.34,.91,1.31,1],[-2.24,1.42,1.31,.94],[3.52,3.46,.71,1.63,3]]},
  {box:[628873.83,5052696.97,69.93,13.95,8.61,4.31,5.68],face:-1,door:.08,wall:'split',stack:-1,
    glass:[[-5.03,1.71,3,.94],[-2.05,1.02,3.02,.9,1],[-5.03,1.71,.4,.61],[-2.05,1.02,.4,.63],
      [4.48,3.26,2.42,1.56,4],[3.53,1.46,.39,.68],[5.31,1.46,.39,.68]]},
  {box:[628891.36,5052703.04,69.62,13.64,8.92,2.7,5.18],face:-1,door:-1.06,
    landing:[-4.32,6.22,'#756456',-1],glass:[[-5.1,2.57,.43,1.76,3],[1.43,1.43,1.33,.81],[4.33,1.46,1.33,.81]]},
];

export function bungalowFronts(list:readonly Building[],fronts:Map<Building,Facade>,low:boolean,exag:number) {
  for(const b of list) {
    if(b.kind!=='house' || b.buildingId!==undefined || b.shape || fronts.has(b)
        || b.x<628600 || b.x>628910 || b.y<5052630 || b.y>5052750)continue;
    const row=plans.find(({box:[x,y,angle,l,w,h,r]})=>Math.hypot(b.x-x,b.y-y)<.045 &&
      Math.abs(angle-b.axisDeg)<.05 && Math.abs(l-b.length)<.035 && Math.abs(w-b.width)<.035 &&
      Math.abs(b.eave-h)<.035 && Math.abs(b.ridge-r)<.035);
    if(!row)continue;
    const f:Facade={panels:[],strokes:[],blocks:[]};
    // Project the skirt below the lowest corner, including at 3x relief.
    const foot=-.8*Math.max(1,exag);
    const sign=row.face,U=b.length/2,V=b.width/2;
    const panel=(x:number,y:number,w:number,h:number,c:string|null,lift=.05)=>
      f.panels.push([false,sign,sign*x-w/2,sign*x+w/2,y,y+h,c,lift]);
    const block=(l:number,r:number,start:number,end:number,y:number,top:number,c:string)=>{
      const [u,v]=sign>0?[l,r]:[-r,-l];
      const [a,d]=sign>0?[start,end]:[-end,-start];
      f.blocks!.push([u,v,a,d,y,top,c]);
    };
    const slit=(x:number,y:number,w:number,h:number,n:number)=>{
      panel(x,y-.076,w+.152,h+.152,trim,.057);
      panel(x,y,w,h,null,.082);
      for(let j=1;j<n;j++)panel(x+w*(j/n-.5),y,.058,h,trim,.11);
      if(!low && h>1.3)panel(x,y+h*.65,w,.038,trim,.113);
    };
    // The pale siding wraps only the entrance half of this house.
    if(row.wall==='cream'){
      panel(-U/2,0,U,b.eave,'#e4cf9b',.024);
      f.panels.push([true,1,-V,V,0,b.eave,'#e4cf9b',.024]);
    }
    const split=row.wall==='split';
    if(split){
      panel(4.45,1.24,3.86,2.97,trim,.028);
      panel(0,1.76,2.12,.69,trim,.028);
      for(const x of [-.84,1])slit(x,.77,.29,1.52,1);
    }else panel(0,-.72,2*U,1.04,row.skirt??'#b9b7ae',.02);
    for(const dir of [-1,1] as const) {
      panel(dir*(U-.067),0,.134,b.eave,trim,.038);
      for(const x of [-2.43,1.79]){
        const bottom=split?2.78:1.21;
        f.panels.push([true,dir,x-.68,x+.68,bottom,bottom+.99,trim,.042],
          [true,dir,x-.6,x+.60,bottom+.08,bottom+.91,null,.066]);
      }
      if(!low)for(const x of [1.75,4.16]){
        f.panels.push([false,sign===1?-1:1,x*dir-.55,x*dir+.55,1.12,2.12,null,.051]);
      }
    }
    for(const [x,w,y,h,n=2] of row.glass){
      slit(x,y,w,h,n);
      if(row.shutters && w<2)for(const d of [-1,1])panel(x+d*(w/2+.21),y-.063,.246,h+.127,row.shutters,.054);
    }
    const door=row.door;
    panel(door,.18,1.13,2.22,trim,.079);
    panel(door,.2,.946,2.12,split?'#dfcda1':'#e6e2d5',.105);
    panel(door,1.07,.724,1.12,null,.14);
    if(!low)panel(door,1.74,.724,.044,trim,.156);
    if(row.stack){
      const x=row.stack*(U-.56);
      // A hip drops toward the end wall. Start below the eave so
      // the whole chimney base sits inside either roof.
      block(x-.302,x+.302,-.32,.32,b.eave-.08,b.ridge+.69,brick);
      block(x-.366,x+.366,-.37,.37,b.ridge+.69,b.ridge+.81,'#716b65');
    }
    if(row.landing){
      const [l,r,tint,exit]=row.landing;
      block(l,r,V-.02,V+1.73,foot,.22,tint);
      block(l,r,V+1.57,V+1.7,1.14,1.23,tint);
      const count=Math.ceil((r-l)/(low ? .98 : .37));
      for(let i=0;i<=count;i++){
        const x=l+.064+(r-l-.128)*i/count;
        block(x-.042,x+.042,V+1.601,V+1.672,.2,1.15,tint);
      }
      const side=exit===-1?r-.07:l+.07;
      block(side-.057,side+.057,V,V+1.67,1.14,1.23,tint);
      const edge=exit===-1?l:r;
      for(let i=0;i<3;i++){
        const x=edge+exit*(.146+i*.292);
        block(x-.146,x+.146,V+.17,V+1.53,foot,.06-i*.16,tint);
      }
    }else{
      block(door-.92,door+.92,V-.03,V+.86,foot,.19,'#989790');
      block(door-.92,door+.92,V+.86,V+1.15,foot,.01,'#898a85');
      if(!split)for(const d of [-1,1]) {
        const x=door+.83*d;
        block(x-.047,x+.047,V+.75,V+.84,.1,.94,rail);
        block(x-.048,x+.048,V,V+.84,.94,1.02,rail);
      }
    }
    fronts.set(b,f);
  }
}
