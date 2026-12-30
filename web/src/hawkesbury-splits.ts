import type { Building, Facade } from './buildings';
import { houseElevation } from './hawkesbury-gables';

// The front steps land on different grades even across one split-entry
// wall. Depths refer to the measured floor, before hill exaggeration.
type Front = [style:'bungalow' | 'butter' | 'cloud' | 'double' | 'landing' | 'loft' | 'pale' | 'short' | 'single' | 'slate' | 'snow' | 'steel' | 'store',east:number,north:number,angle:number,length:number,width:number,
  eave:number,ridge:number,floor:number,side:1|-1,source:Building['roof'],
  leftDrop:number,rightDrop:number,doorX:number,drop:number,secondX?:number,secondDrop?:number];

const fronts:Front[]=[
  ['store',628910.62,5052473.35,125,9.42,7.9,2.58,4.24,35.97,1,'gable',0.333,0.292,0,0.339],
  ['slate',628951.02,5052455.1,142,11.37,8.84,3.81,5.46,35.8,1,'gable',0.057,0.035,0,0.068],
  ['steel',628962.83,5052444.02,127,11.64,10.23,3.89,5.43,36.28,1,'gable',1.02,1.007,0,1.044],
  ['pale',628975.41,5052431.73,132,13.35,8.71,3.84,5.52,36.43,1,'gable',1.094,1.153,0,1.164],
  ['loft',628995.53,5052421.25,39,13.14,10.74,2.86,6.67,35.72,-1,'gable',0.047,0.443,0,0.061],
  ['snow',629004.45,5052407.13,132,12.88,8.69,3.77,5.62,34.93,1,'gable',0.057,0.032,0.04,0.053],
  ['double',629028.03,5052388.96,42,12.51,10.95,3.7,5.37,35.23,1,'gable',0.839,0.215,-5.07,0.933,5.07,0.203],
  ['double',629041.07,5052401.24,42,13.51,11.05,3.74,5.34,36.05,1,'shed',0.883,0.335,-5.33,1.062,5.31,0.279],
  ['double',629052.48,5052416.11,44,12.48,10.91,3.91,5.47,36.65,1,'shed',0.877,0.25,-5.04,0.888,5.04,0.197],
  ['double',629065.82,5052428.71,42,12.39,10.91,3.88,5.38,37.23,1,'gable',0.691,0.403,-4.97,0.808,4.91,0.249],
  ['bungalow',628974.9,5052379.74,129,11.72,7.66,3.02,4.3,33.54,-1,'gable',0.426,0.264,0.58,0.322],
  ['double',628988.12,5052367.54,134,14.09,10.41,3.64,5.35,32.79,-1,'gable',0.073,0.019,-5.72,0.211,5.72,0.083],
  ['double',629003.28,5052356.17,131,13.36,10.45,3.71,5.23,32.76,-1,'gable',0.08,0.098,-5.47,0.129,5.47,0.188],
  ['double',629019.31,5052343.81,103,12.44,11.07,3.76,5.39,33.35,-1,'gable',0.194,0.459,-5.04,0.086,5.04,0.687],
  ['landing',629039.63,5052343.48,77,12.58,11.18,3.79,5.17,34.31,-1,'gable',0.217,0.8,0,0.536],
  ['butter',629052.79,5052358.94,51,9.68,8.44,3.69,4.95,36.32,-1,'gable',1.182,1.398,0.1,1.297],
  ['butter',629065.36,5052372.37,45,9.78,8.56,3.72,4.98,37.5,-1,'shed',1.07,1.149,-0.38,1.136],
  ['single',629078.83,5052386.65,42,11.91,7.88,2.81,4.01,37.64,-1,'gable',0.044,0.034,-2.11,0.054],
  ['short',629090.1,5052399.63,40,11.44,7.71,2.76,3.97,37.92,-1,'gable',0.001,0.01,0.48,0.029],
  ['cloud',629103.21,5052411.89,42,9.94,8.85,3.91,5.46,38.47,-1,'gable',0.155,0.194,-0.14,0.148],
];

const white='#f5f2eb',stone='#bab7b0',cedar='#825f47',metal='#76716a';

export function splitFronts(list:readonly Building[],views:Map<Building,Facade>,low:boolean,exag:number){
  const lofts:Pick<Building,'x'|'y'|'axisDeg'|'ground'|'length'|'width'|'eave'|'ridge'>[]=[];
  for(const b of list){
    if(b.x<628906 || b.x>629104 || b.y<5052340 || b.y>5052476 ||
        b.shape || b.buildingId!==undefined || b.site?.id!==b.id || views.has(b))continue;
    const row=fronts.find(([,x,y,a,l,w,e,h,f,,roof])=>b.roof===roof &&
      Math.hypot(b.x-x,b.y-y)<.035 && Math.abs(b.axisDeg-a)<.03 && Math.abs(b.length-l)<.03 &&
      Math.abs(b.width-w)<.03 && Math.abs(b.eave-e)<.03 && Math.abs(b.ridge-h)<.03 &&
      Math.abs((b.floorGround??b.ground)-f)<.03);
    if(!row)continue;
    const [style,,,,,,,,,side,,left,right,first,fall,second,rise]=row;
    if(b.kind!==(style==='store'?'shed':'house'))continue;
    const end=style==='store' || style==='loft';
    const {f,depth,span,box,panel,glass}=houseElevation(b,side,end,low,exag);
    f.profile='gable';
    const base=-1.83*exag;
    const rear=side===1?-1:1;
    const coverSteps=(width:number,reach:number,top:number)=>{
      const a=b.axisDeg*Math.PI/180,u=side*first,v=side*(depth+reach/2);
      lofts.push({x:b.x+u*Math.sin(a)+v*Math.cos(a),y:b.y+u*Math.cos(a)-v*Math.sin(a),
        axisDeg:b.axisDeg,ground:(b.floorGround??b.ground)-fall,length:width,width:reach,eave:top,ridge:top});
    };
    const strip=(x:number,w:number,top:number,colour=stone)=>{
      panel(x,w,base,top,colour,.023);
      panel(x,w,top,top+.065,white,.067);
    };
    const door=(x:number,drop:number,tint:string,high=.142)=>{
      const h=high-drop*exag;
      panel(x,1.287,h-.025,h+2.175,white,.079);
      panel(x,1.068,h,h+2.078,tint,.099);
      panel(x,.698,h+1.047,h+1.892,null,.129);
      if(!low)panel(x+.438,.073,h+.937,h+1.046,metal,.155);
      box(x,1.47,-.018,.613,base,h,'#aaa597');
      const n=Math.ceil(high/.181);
      for(let j=1;j<n;j++)box(x,1.47,.613+(j-1)*.291,.613+j*.291,base,h-high*j/n,stone);
      return h;
    };
    const rail=(x:number,w:number,d:number,y:number)=>{
      const count=Math.ceil(w/(low ? .32 : .182));
      for(let j=0;j<=count;j++){
        const u=x+w*(j/count-.5),r=j===0||j===count ? .07 : .034;
        box(u,r*2,d-r,d+r,y-.02,y+1.026,cedar);
      }
      box(x,w+.157,d-.088,d+.088,y+.986,y+1.094,'#70513e');
    };

    if(style==='store'){
      // Weathered double timber doors on the small gable beside the bend.
      f.wall='#967967'; f.roof='#6d5d56';
      panel(0,6.82,-.36*exag,2.364,'#6e5c4c',.044);
      for(let i=-6;i<=6;i++)panel(i*.51,.49,-.334*exag,2.225,
        i%3===0?'#8c8172':i%3===1?'#8f796c':'#928377',.064);
      for(const x of [-3.384,0,3.384])panel(x,.108,-.34*exag,2.43,'#665b4e',.108);
      panel(0,7.39,2.292,2.461,'#625543',.12);
      box(0,6.98,-.04,.4,base,.035-fall*exag,'#8a8077');
      views.set(b,f);
      continue;
    }

    // The entrance faces use their own side of the road. Keep the
    // exposed basement and upstairs glass separate along the slope.
    for(const s of [-1,1] as const){
      panel(s*(span-.076),.149,0,b.eave,white,.059);
      const small=style==='single'||style==='short'||style==='bungalow';
      const top=small?1.896:b.eave-.81;
      f.panels.push([!end,s,-1.017,.34,top-.95,top,white,.04],[!end,s,-.935,.26,top-.86,top-.08,null,.07]);
      if(!small)f.panels.push([!end,s,-1.21,.65,.089,.75,white,.045],[!end,s,-1.117,.56,.17,.671,null,.068]);
      if(!low)for(const u of [1.58,span-1.27])
        f.panels.push([end,rear,s*u-.58,s*u+.58,b.eave-1.77,b.eave-.67,null,.046]);
    }

    if(style==='loft'){
      f.wall='#ede9df';f.roof='#4c4846';
      // The drone must clear the upper handrail and the wider deck.
      const a=b.axisDeg*Math.PI/180;
      for(const [width,reach,top] of [[4.07,1.01,4.077],[6.42,1.89,1.277]]){
        const u=side*(depth+reach/2);
        lofts.push({x:b.x+u*Math.sin(a),y:b.y+u*Math.cos(a),axisDeg:b.axisDeg,
          ground:b.floorGround??b.ground,length:reach,width,eave:top,ridge:top});
      }
      // Two separate decks on the steep front gable.
      for(const [y,w,d] of [[.183,6.42,1.86],[2.983,4.07,.983]]){
        box(0,w,-.05,d,y-.176,y,cedar);
        rail(0,w-.17,d-.062,y);
        for(const s of [-1,1]){
          if(y<1 && s<0)continue;
          const u=s*(w/2-.087);
          box(u,.157,-.015,d,y+.983,y+1.094,cedar);
          for(let j=.22;j<d-.12;j+=.21)box(u,.081,j,j+.079,y-.01,y+1.017,cedar);
        }
        panel(0,1.99,y,y+2.056,white,.068);
        for(const x of [-.45,.45])panel(x,.787,y+.146,y+1.939,null,.09);
      }
      for(const x of [-3.09,0,3.09])box(x,.189,1.59,1.803,base,.031,'#665044');
      for(const x of [-1.85,1.85])box(x,.132,.77,.93,.175,2.851,cedar);
      // The low deck opens on the uphill end. The downhill railing
      // stays continuous above the bank and the neighbouring drive.
      const descent=.183+.088*exag,n=Math.ceil(descent/.167);
      for(let j=1;j<n;j++)box(-3.21-(j-.5)*.274,.274,.202,1.597,base,.183-descent*j/n,cedar);
    } else if(style==='double'){
      // Seven paired dwellings have an entry at each outside corner.
      const landing=side>0,step=landing ? .25 : 0;
      for(const s of [-1,1]){
        const fallAtWindow=s<0 ? left : right;
        const x=s*2.037;
        const band=1.135-fallAtWindow*exag*.55+s*step;
        strip(s*span*.5,span,band);
        const y=.27-fallAtWindow*exag;
        glass(x,2.018,y,.6,2);
        glass(x,2.391,b.eave-1.975+s*step,1.407,2);
        const edge=s<0 ? first : second!,drop=s<0 ? fall : rise!;
        door(edge,drop,landing?'#d8d8d4':'#dedcd7');
        const pipeX=s*.167;
        box(pipeX,.091,.031,.181,band-.32,band+.27,metal);
        box(pipeX,.058,.069,.136,band+.23,b.eave+.01,metal);
      }
      if(b.x<629065){
        box(.156,.647,-depth-.46,-depth+.42,b.eave-.03,b.ridge+.68,'#846859');
        box(.156,.74,-depth-.51,-depth+.47,b.ridge+.645,b.ridge+.779,'#5f5b54');
      }
    } else if(style==='single' || style==='short' || style==='bungalow'){
      const covered=style==='short',rightWindow=style==='single'?2.17:3.233;
      strip(0,span*2,.2);
      const y=door(first,fall,covered?'#efece5':'#dfd9ce',covered ? .446 : .161);
      glass(rightWindow,covered?2.43:1.53,.859,1.239,2);
      if(style!=='single')glass(-2.86,2.07,.916,1.151,2);
      if(covered){
        coverSteps(2.62,1.94,1.436);
        box(first,2.616,-.06,1.404,base,y+.004,cedar);
        for(const s of [-1,1]){
          const x=first+s*1.21;
          box(x,.129,1.217,1.346,y-.06,y+.93,cedar);
          box(x,.127,.11,1.366,y+.868,y+.99,cedar);
        }
        for(let j=0;j<2;j++)box(first,1.84,1.404+j*.268,1.672+j*.268,base,y-.157*(j+1),cedar);
      }
    } else {
      const shade=style==='slate'?'#797977':style==='steel'?'#667680':style==='butter'?'#e7e2d2':
        style==='snow'?'#efede5':style==='cloud'?'#b4c3ce':'#dfddd3';
      f.wall=shade;
      const trim=style==='steel'||style==='slate'?white:'#eeeae4';
      if(style==='landing')coverSteps(1.47,1.195,.402);
      const h=door(first,fall,style==='cloud'?'#829eb5':trim,style==='landing' ? .402 : .217);
      for(const s of [-1,1]){
        const half=(span-.89-s*first)/2;
        const level=s<0?left:right;
        const lip=1.216-level*exag*.47,edge=first+s*(half+.89);
        const x=edge-s*.48;
        const width=s===1?2.012:style==='snow' ? .849 : 1.434;
        strip(edge,2*half,lip-.028,style==='steel'||style==='slate'?shade:stone);
        box(edge,2*half,-.035,.232,lip,b.eave-.096,shade);
        panel(edge,half*2,lip,lip+.066,trim,.245);
        for(const dir of [-1,1])panel(edge+dir*(half-.064),.122,lip,b.eave-.067,trim,.254);
        glass(x,width,b.eave-1.984,1.402,s===1?2:1,.282);
        glass(x,s===1?1.722:1.156,.31-level*exag,.632,2);
      }
      if(style==='slate' || style==='steel'){
        panel(first,.947,h+2.213,b.eave-.107,shade,.032);
        panel(first-.784,.131,h-.08,b.eave-.084,white,.053);
        panel(first+.784,.131,h-.08,b.eave-.084,white,.053);
      }
    }
    views.set(b,f);
  }
  return lofts;
}
