import type { Building, Facade } from './buildings';

type Side = -1 | 1;
type Colour = string | null;
type Corner = [number,number,number];
// The first five measurements pin a wall to its footprint. Eave and
// ridge changes also invalidate the dormers and projecting roofs.
type Elevation = [name:string, east:number, north:number, axis:number, length:number,
  width:number, eave:number, ridge:number, front:Side, end?:boolean];
const houses:Elevation[]=[
  ['brick',628858.67,5052587.15,160.92,21.98,9.89,2.7,5.35,1],
  ['porch',628847.54,5052613.63,145.28,14.26,9.11,5.24,6.74,1],
  ['white',628827.29,5052629.28,94.48,16.62,9.29,4.86,6.13,1],
  ['olive',628799.32,5052624.97,69.97,14.7,9.57,2.91,5.6,1],
  ['steps',628783.76,5052618.94,69.69,13.41,9.77,4.71,6.87,1],
  ['round',628770.45,5052618.65,155,14.93,9.6,5.25,6.74,1,true],
  ['bay',628761.11,5052619.23,65,6.83,5.97,3,5,1],
  ['single',628741.45,5052612.27,53.21,10.99,8.61,3,6.59,1],
  ['hip',628728.49,5052588.01,356.69,14.84,9.54,3.43,5.56,1],
  ['spruce',628736.84,5052565.53,133.14,16.21,8.74,4.23,5.95,-1],
  ['double',628821.24,5052568.84,159.54,15.07,10.76,4.92,6.91,-1],
  ['cape',628816.45,5052585.95,160.52,16.91,8.47,3.14,6.89,-1],
  ['stone',628788.73,5052576.98,70.93,18.87,8.76,2.69,6.94,-1],
];

const trim='#f6f4ec', roof='#444042', dark='#464850', frame='#cfcaca';
const charcoal='#373a42', grey='#b7b5b0', stone='#827469';

// Measured fronts share the same axes, window reveals, garage sills and roof joints.
export function houseElevation(b:Building,side:Side,end:boolean,low:boolean,exag:number) {
    const f:Facade={blocks:[],sheets:[],panels:[],strokes:[]};
    // x increases to the right when viewed from the road. Positive
    // depth projects towards the viewer from the measured wall.
    const span=(end?b.width:b.length)/2, depth=(end?b.length:b.width)/2;
    const foot=-1.15*Math.max(1,exag);
    const at=(x:number,d:number,y:number):Corner=>end ? [side*(depth+d),-side*x,y] : [side*x,side*(depth+d),y];
    const panel=(x:number,w:number,bot:number,top:number,c:Colour,offset=.05)=>{
      const u=(end?-side:side)*x;
      f.panels.push([end,side,u-w/2,u+w/2,bot,top,c,offset]);
    };
    const box=(x:number,w:number,back:number,front:number,bot:number,top:number,c:string)=>{
      const [a,v]=at(x-w/2,back,bot),[d,z]=at(x+w/2,front,top);
      f.blocks!.push([Math.min(a,d),Math.max(a,d),Math.min(v,z),Math.max(v,z),bot,top,c]);
    };
    const glass=(x:number,w:number,y:number,h:number,panes=2,d=.052,shutter=false)=>{
      panel(x,w+.155,y-.078,y+h+.078,trim,d);
      panel(x,w,y,y+h,null,d+.026);
      for(let i=1;i<panes;i++)panel(x+w*(i/panes-.5),.078,y,y+h,trim,d+.049);
      if(!low && h>1.01)panel(x,w,y+h*.54,y+h*.54+.042,frame,d+.061);
      if(shutter)for(const s of [-1,1] as const)panel(x+s*(w/2+.253),.31,y-.055,y+h+.056,charcoal,d+.019);
    };
    const entry=(x:number,y=.21,colour=trim,width=1.47)=>{
      panel(x,1.2,y-.06,y+2.13,trim,.093);
      panel(x,1.02,y,y+2.04,colour,.12);
      panel(x,.62,y+1.01,y+1.89,null,.14);
      if(!low)panel(x+.411,.064,y+.91,y+1.04,dark,.15);
      const n=Math.max(1,Math.round(y/.196));
      for(let i=0;i<n;i++)box(x,width,-.01,.55+(n-i)*.295,foot,y*(i+1)/n,grey);
    };
    // Each opening starts at the drive instead of the raised house floor.
    // The left and right ends of the apron follow the measured slope.
    const garage=(x:number,w:number,drop:number,left:number,right:number,lights=false)=>{
      const sill=.048-drop*exag,lo=.01-left*exag,hi=.01-right*exag;
      const a=x-w/2-.087,b=x+w/2+.087;
      const plinth=Math.min(sill,lo,hi)-.026;
      box(x,w+.174,-.035,.84,foot,plinth,'#8c8883');
      f.sheets!.push([[at(a,0,sill),at(b,0,sill),at(b,.84,hi),at(a,.84,lo)],'#a5a099'],
        [[at(a,.84,lo),at(b,.84,hi),at(b,.84,plinth),at(a,.84,plinth)],'#8c8883']);
      for(const [edge,height] of [[a,lo],[b,hi]]){
        f.sheets!.push([[at(edge,0,sill),at(edge,.84,height),at(edge,.84,plinth),
          at(edge,0,plinth)],'#8c8883']);
      }
      panel(x,w+.22,sill-.006,sill+2.31,trim,.048);
      panel(x,w,sill+.022,sill+2.18,'#dadbd9',.078);
      for(let i=1;i<5;i++)panel(x,w,sill+i*.435,sill+.031+i*.435,'#aaa9a7',.092);
      if(lights)for(const i of [-1,0,1])panel(x+i*w*.298,w*.226,sill+1.8,sill+2.075,null,.107);
    };
    // The roof continues under a dormer. Sink the cheek walls into
    // that slope and run the short ridge back until they intersect.
    const gable=(x:number,w:number,d:number,start:number,bottom:number,eave:number,
                 peak:number,siding:string,tile=roof)=>{
      box(x,w,start,d,bottom,eave,siding);
      const p=(u:number,v:number,h:number)=>at(x+u,v,h);
      const face=(l:number,r:number,b:number,t:number,v:number,c:string)=>{
        f.sheets!.push([[p(l,v,b),p(r,v,b),p(.002,v,t),p(-.002,v,t)],c]);
      };
      // The two projecting wings rise above the main roof. Close
      // their back as well as the face beneath the front fascia.
      face(-w/2,w/2,eave,peak+.051,d+.006,siding);
      face(-w/2,w/2,eave,peak+.068,start,siding);
      for(const s of [-1,1] as const){
        const a=s*(w/2+.142),y=eave-.142*(peak-eave)/(w/2);
        f.sheets!.push([[p(0,start,peak+.08),p(a,start,y+.08),p(a,d+.157,y+.08),p(0,d+.157,peak+.08)],tile],
          [[p(0,d+.157,peak+.08),p(a,d+.157,y+.08),p(a,d+.157,y-.044),p(0,d+.157,peak-.044)],trim],
          [[p(0,start,peak+.08),p(a,start,y+.08),p(a,start,y-.044),p(0,start,peak-.044)],siding],
          [[p(a,start,y-.044),p(a,d+.157,y-.044),p(a,d+.157,y+.08),p(a,start,y+.08)],trim]);
      }
    };
    const dormer=(x:number,w:number)=>{
      const r=b.ridge-b.eave,d=-depth*.245,base=b.eave+.245*r;
      const sill=base+.13,eave=sill+1.38,peak=eave+.72;
      const start=-depth*Math.min(.97,(peak+.12-b.eave)/r);
      gable(x,w,d,start,base-.12,eave,peak,trim);
      glass(x,w-.38,sill,1.21,2,d+.036);
    };
    const roofEdge=(x:number,w:number,y:number,reach:number)=>{
      box(x,w,-.07,reach,y-.14,y,trim);
      // Keep the flashing below the upper sills and the main eaves.
      for(const edge of [x-w/2,x+w/2]){
        f.sheets!.push([[at(edge,-.07,y-.01),at(edge,-.07,y+.2),
          at(edge,reach,y),at(edge,reach,y-.01)],trim]);
      }
      f.sheets!.push([[at(x-w/2,-.07,y+.2),at(x+w/2,-.07,y+.2),
        at(x+w/2,reach,y),at(x-w/2,reach,y)],roof]);
    };
    return {f,span,depth,foot,at,panel,box,glass,entry,garage,gable,dormer,roofEdge};
}

export function courtFronts(list:readonly Building[],fronts:Map<Building,Facade>,low:boolean,exag:number){
  for(const b of list) {
    if(b.kind!=='house' || b.shape || fronts.has(b) ||
       b.x<628725 || b.x>628861 || b.y<5052563 || b.y>5052632)continue;
    const row=houses.find(([,x,y,angle,l,w,h,r])=>Math.hypot(b.x-x,b.y-y)<.045 &&
      Math.abs(angle-b.axisDeg)<.05 && Math.abs(l-b.length)<.035 && Math.abs(w-b.width)<.035 &&
      Math.abs(b.eave-h)<.035 && Math.abs(b.ridge-r)<.035);
    if(!row)continue;
    const name=row[0],side=row[8],end=!!row[9],wing=name==='round' || name==='bay';
    if(wing!==(b.buildingId!==undefined))continue;
    const {f,span,depth,foot,panel,box,glass,entry,garage,gable,dormer,roofEdge}=houseElevation(b,side,end,low,exag);
    panel(0,span*2,-.74,.31,grey,.022);
    for(const s of [-1,1] as const){
      panel(s*(span-.073),.146,0,b.eave,trim,.037);
      if(wing)continue;
      for(const x of [-1.83,1.89]){
        const y=name==='spruce'?2.39:1.16;
        f.panels.push([true,s,x-.68,x+.68,y,y+1.08,trim,.046],[true,s,x-.594,x+.594,y+.08,y+1,null,.075]);
      }
      if(!low)for(const x of [1.85,span-1.52]){
        f.panels.push([false,side===1?-1:1,x*s-.63,x*s+.63,1.12,2.26,null,.052]);
      }
    }
    switch(name){
      case 'brick': {
        const soot='#693f36';
        panel(1.24,17.91,-.72,.59,soot,.035);
        // Split entry on the uphill side. Only that wing has a front gable.
        gable(-7.09,7.48,.52,-3.75,.02,4.33,5.55,'#a3a0a4');
        for(const x of [-8.92,-5.39]){
          glass(x,1.58,2.31,1.27,2,.562,true);
          glass(x,1.52,.42,.67,2,.561);
        }
        entry(-2.57,.32,frame);
        glass(1.66,3.84,.62,1.67,4,.058,true);
        garage(7.31,3.22,.42,.48,.55);
        box(4.91,.72,-4.66,-3.95,2.65,6.17,soot);
        box(4.91,.8,-4.73,-3.88,6.17,6.29,grey);
        break;
      }
      case 'porch':
        for(const x of [-5,-.98,3.11])glass(x,1.68,3.09,1.52,2,.058,true);
        entry(.99,.39,'#b2af9f');
        glass(-3.12,2.83,.75,1.57,3);
        glass(4.48,2.32,.68,1.74,3,.058,true);
        roofEdge(-1.54,10.37,2.79,1.52);
        box(-1.54,10.37,-.02,1.48,foot,.245,'#836453');
        for(const x of [-6.39,-3.3,-.23,3.27])box(x,.131,1.05,1.21,.245,2.72,'#784537');
        box(-3.4,6.11,1.12,1.2,1.12,1.23,'#774838');
        for(let i=0;i<=12;i++)box(-6.36+i*.5,.084,1.12,1.2,.242,1.14,trim);
        break;
      case 'white':
        gable(-3.38,9.48,.27,-3.12,1.8,4.73,6.08,trim);
        for(const x of [-5.53,-1.31]){
          glass(x,1.95,2.62,1.46,3,.295,true);
          glass(x,1.96,.49,.84,2);
        }
        entry(2.42,.3);
        glass(5.74,3.55,.89,1.57,4);
        roofEdge(4.91,6.84,2.84,.81);
        panel(-3.38,9.49,-.36,1.81,'#787474',.038);
        break;
      case 'olive':
        entry(.53,.17,'#985543');
        glass(-4.12,3.71,.86,1.51,4,.053,true);
        glass(3.21,1.31,.91,1.41,2);
        glass(5.81,1.33,.91,1.41,2);
        roofEdge(2.94,8.37,2.62,.62);
        break;
      case 'steps':
        garage(-4.73,3.08,.04,.12,.07);
        entry(2.59,.39);
        glass(-.92,2.54,.76,1.62,3);
        glass(5.1,1.38,.79,1.52);
        for(const x of [-4.22,.15,4.36])glass(x,1.67,2.96,1.33);
        roofEdge(-4.45,4.62,2.62,1);
        roofEdge(2.12,8.99,2.61,1.44);
        box(2.22,8.82,-.03,1.45,foot,.26,grey);
        for(const x of [-1.95,1.41,3.53,6.41])box(x,.145,1.18,1.35,.251,2.57,trim);
        for(const [lo,hi] of [[-1.92,1.4],[3.53,6.42]]){
          box((lo+hi)/2,hi-lo,1.19,1.31,1.08,1.19,trim);
          const n=low?4:10;
          for(let j=1;j<n;j++)box(lo+(hi-lo)*j/n,.066,1.22,1.29,.26,1.11,trim);
        }
        break;
      case 'round': {
        // The ochre front projects from a pair of joined roof blocks.
        // The white circular vent is above the broad three-part window.
        gable(1.02,7.16,.56,-.57,foot,3.21,5.02,'#a19383','#615147');
        glass(1.02,3.36,.69,1.78,3,.596);
        const count=low?10:20;
        const on=(i:number,r:number):[number,number]=>[-1.02-r*Math.cos(i*2*Math.PI/count),4.06+r*Math.sin(i*2*Math.PI/count)];
        for(let i=0;i<count;i++){
          f.strokes.push([true,1,[on(i,.392),on(i+1,.392),on(i+1,.315),on(i,.315)],trim,.62],
            [true,1,[on(i,.316),on(i+1,.316),on(i+1,.001),on(i,.001)],'#b9afa0',.602]);
        }
        entry(-3.56,.2);
        glass(-3.61,1.04,3.36,1.49,2);
        f.panels.push([false,1,-3.48,-2.15,.78,2.2,null,.066]);
        break;
      }
      case 'bay':
        glass(-.06,2.98,.75,1.68,3);
        f.panels.push([true,-1,-.85,.85,.83,2.11,null,.061]);
        break;
      case 'single':
        garage(3.05,2.9,-.05,-.02,0,true);
        // The street wall has only the garage and one window. Keep
        // a side entry on the drive instead of adding a front door.
        f.panels.push([true,1,-.64,.64,.05,2.29,trim,.062],
          [true,1,-.51,.51,.07,2.18,grey,.092],[true,1,-.27,.27,1.06,2.02,null,.118]);
        box(span+.44,.97,-depth-.78,-depth+.78,foot,.089,grey);
        glass(-1.84,1.46,1.13,1.39,2,.054,true);
        dormer(.37,1.85);
        break;
      case 'hip':
        entry(1.72,.61);
        glass(-4.21,2.42,.92,1.66,3,.052,true);
        glass(-.85,1.51,1.08,1.49,2);
        glass(4.73,2.98,.86,1.74,4,.053,true);
        roofEdge(2.16,3.62,2.91,.91);
        break;
      case 'spruce':
        for(const x of [-5.66,-2.27,4.96]){
          glass(x,1.81,2.41,1.26,2,.058,true);
          glass(x,1.82,.41,.66,2);
        }
        entry(1.44,1.14);
        break;
      case 'double':
        garage(-5.65,2.64,.54,.58,.56);
        garage(-2.69,2.64,.52,.55,.53);
        glass(-5.63,1.91,3.06,1.44,3);
        glass(-1.98,1.62,3.08,1.38);
        entry(.97,.98,'#9f9685',1.91);
        gable(.97,1.96,.89,-.06,3.16,3.3,4.11,trim);
        for(const x of [.146,1.8])box(x,.124,.62,.77,.96,3.24,trim);
        for(const x of [3.29,5.17,6.59]){
          glass(x,1.02,2.97,1.55,1);
          glass(x,.92,.56,1.18,1);
        }
        break;
      case 'cape':
        garage(-5.79,3.2,.16,.33,.17);
        entry(3.05,.53);
        for(const x of [.17,5.85]){
          glass(x,2.64,.92,1.74,3,.06,true);
          dormer(x,1.67);
        }
        break;
      case 'stone':
        panel(0,span*2,-.57,2.56,'#8c8277',.024);
        if(!low)for(let j=0;j<13;j++)panel(3.73,10.74,.088+j*.189,.109+j*.189,stone,.031);
        garage(-7.065,2.67,.03,.11,.02,true);
        garage(-4.075,2.67,0,.01,-.01,true);
        entry(2.85,.16,grey);
        for(const x of [-.39,1.34,5.12,7.08])glass(x,1.07,.69,1.58,1);
        for(const x of [.22,6.38])dormer(x,1.93);
        break;
    }
    fronts.set(b,f);
  }
}
