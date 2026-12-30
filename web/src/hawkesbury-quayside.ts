import { armour, skirt } from './hawkesbury-riprap';
import type { Street, Point } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';
import type { CanopyRule } from './canopy-excludes';
import type { Lamp } from './street-lanterns';

// Water Street has an open waterfront walk west of the road, then a
// narrow return around a grass island. There is no centre stripe.
export const waterStreet:Street[]=[{
  name: 'Water Street',
  ends: [[627493.41, 5052551.34], [627681.15, 5052295.49]],
  surveyedLength: 324.45,
  junctionTrace: [
    [0, 627493.41, 5052551.34], [1, 627495.78, 5052548.11], [2, 627498.13, 5052544.87],
    [3, 627500.43, 5052541.58], [4, 627502.71, 5052538.28], [5, 627504.98, 5052534.98],
    [6, 627507.24, 5052531.67], [7, 627509.49, 5052528.35], [8, 627511.72, 5052525.02],
    [9, 627513.92, 5052521.67], [10, 627516.07, 5052518.29], [11, 627518.15, 5052514.87],
    [12, 627520.15, 5052511.4], [13, 627522.04, 5052507.88], [14, 627523.8, 5052504.29],
    [15, 627525.42, 5052500.63], [16, 627526.9, 5052496.92], [17, 627528.25, 5052493.15],
    [18, 627529.48, 5052489.35], [19, 627530.64, 5052485.51], [20, 627531.74, 5052481.66],
    [21, 627532.81, 5052477.79], [22, 627533.87, 5052473.93], [23, 627534.93, 5052470.06],
    [24, 627536.0, 5052466.2], [25, 627537.1, 5052462.35], [26, 627538.26, 5052458.51],
    [27, 627539.52, 5052454.72], [28, 627540.9, 5052450.96], [29, 627542.42, 5052447.27],
    [30, 627544.07, 5052443.63], [31, 627545.86, 5052440.05], [32, 627547.77, 5052436.53],
    [33, 627549.79, 5052433.08], [34, 627551.88, 5052429.66], [35, 627554.03, 5052426.28],
    [36, 627556.21, 5052422.92], [37, 627558.43, 5052419.58], [38, 627560.66, 5052416.25],
    [39, 627562.93, 5052412.94], [40, 627565.2, 5052409.64], [41, 627567.49, 5052406.35],
    [42, 627569.78, 5052403.06], [43, 627572.07, 5052399.77], [44, 627574.36, 5052396.48],
    [45, 627576.65, 5052393.19], [46, 627578.94, 5052389.9], [47, 627581.23, 5052386.61],
    [48, 627583.53, 5052383.33], [49, 627585.83, 5052380.04], [50, 627588.15, 5052376.78],
    [51, 627590.51, 5052373.54], [52, 627592.92, 5052370.35], [53, 627595.42, 5052367.22],
    [54, 627598.0, 5052364.15], [55, 627600.66, 5052361.16], [56, 627603.39, 5052358.24],
    [57, 627606.2, 5052355.38], [58, 627609.07, 5052352.59], [59, 627612.01, 5052349.87],
    [60, 627615.02, 5052347.23], [61, 627618.11, 5052344.69], [62, 627621.28, 5052342.26],
    [63, 627624.52, 5052339.91], [64, 627627.81, 5052337.62], [65, 627631.12, 5052335.36],
    [66, 627634.44, 5052333.11], [67, 627637.76, 5052330.87], [68, 627641.08, 5052328.62],
    [69, 627644.39, 5052326.36], [70, 627647.68, 5052324.07], [71, 627650.93, 5052321.74],
    [72, 627654.15, 5052319.34], [73, 627657.31, 5052316.88], [74, 627660.42, 5052314.37],
    [75, 627663.5, 5052311.8], [76, 627666.55, 5052309.2], [77, 627669.57, 5052306.57],
    [78, 627672.58, 5052303.92], [79, 627675.53, 5052301.21], [80, 627678.35, 5052298.37],
    [81, 627681.15, 5052295.49],
  ],
  tangentDrives: true,
  followEdges: true,
  profile:{
    edges:[[0,-5.11,5.32],[5.47,-3.6,3.48],[14,-3.45,2.94],[37,-3.4,2.91],
      [54,-3.16,3.1],[68,-2.87,3.48],[82,-2.91,3.44],[91,-2.63,3.73],
      [99,-2.68,3.81],[108,-2.5,3.89],[118,-2.22,4.15],[125,-2.59,3.79],
      [139,-2.87,3.53],[155,-3.08,3.31],[170,-3.15,3.26],
      [182,-3.06,3.32],[198,-2.44,4.03],[209,-1.74,4.79],
      [223,-1.51,5],[232,-1.92,4.55],[243,-2.52,3.86],
      [252,-3.18,3.28],[269,-3.99,2.41],[281,-4.05,2.43],
      [293,-3.84,2.65],[307,-3.12,3.28],[318,-2.39,4.04],[324.45,-3.36,4.57]],
    curbs:[],wear:[[5,323]],
  },
  walks:[],crossings:[],grates:[],drives:[],
  signs:[[33.1,1,'speed',4.28,'30'],[62.09,1,'warning',4.17,undefined,'narrow-road']],
  yards:[[1,324]],
  openings:[[1,70,-6,24],[70,103,-16,24],[103,208,-21,16],[208,316,-19,16],[316,324,-13,15]],
  poles:[[627650.917,5052329.371,278.28,-16.43],[627676.793,5052308.469,308.06,-12.26]],
  hedges:[[100.17,103.12,1,6.81,2.01],[239.15,242.8,-1,11.33,1.72]],
  yardTrees:[[130.71,-16.6,8.96,2.51,0,0x36533a],[132.79,-18.1,8.16,2.15,0,0x38583a],
    [152.64,-11.64,6.91,2.6,0,0x3a5c33]],
  trees:[[147.67,-16.16,7.32,3.23,true],
    [219.6,-15.28,3.01,1.66],[253.4,-15.41,3.3,1.37],
    [263.42,-12.39,5.23,1.68],[273.07,-14.31,4.32,1.69],
    [283.83,-11.84,5.38,1.66],[297.82,-12.34,6.78,2.46]],
}, {
  name: 'Water Street',
  ends: [[627681.15, 5052295.49], [627681.15, 5052295.49]],
  loopNext: [627683.19, 5052292.07],
  surveyedLength: 112.01,
  junctionTrace: [
    [0, 627681.15, 5052295.49], [1, 627683.19, 5052292.07], [2, 627685.16, 5052288.61],
    [3, 627686.89, 5052285.03], [4, 627688.52, 5052281.39], [5, 627690.16, 5052277.77],
    [6, 627691.84, 5052274.16], [7, 627693.61, 5052270.6], [8, 627695.54, 5052267.15],
    [9, 627697.69, 5052263.85], [10, 627700.1, 5052260.81], [11, 627702.81, 5052258.2],
    [12, 627705.81, 5052256.21], [13, 627708.97, 5052255.11], [14, 627712.02, 5052255.12],
    [15, 627714.56, 5052256.28], [16, 627716.18, 5052258.45], [17, 627716.65, 5052261.3],
    [18, 627715.97, 5052264.44], [19, 627714.33, 5052267.58], [20, 627712.01, 5052270.54],
    [21, 627709.28, 5052273.31], [22, 627706.31, 5052275.92], [23, 627703.23, 5052278.43],
    [24, 627700.09, 5052280.9], [25, 627696.94, 5052283.34], [26, 627693.79, 5052285.77],
    [27, 627690.63, 5052288.2], [28, 627687.47, 5052290.63], [29, 627684.31, 5052293.06],
    [30, 627681.15, 5052295.49],
  ],
  tangentDrives: true,
  followEdges: true,
  profile:{
    edges:[[0,-3.36,4.57],[5,-3.56,4.36],[13,-3.96,4.49],[17.6,-3.51,4.52],[22.3,-1.92,4.63],
      [32,-1.86,4.24],[42,-2.18,4.11],[50,-1.74,4.78],[56,-1.56,4.97],
      [61,-1.61,4.86],[67,-2.27,4.04],[75,-3.18,3.04],[84,-3.64,2.63],
      [93,-3.74,2.61],[97,-3.91,2.77],[103,-4.03,3.12],[112.01,-4.57,3.36]],
    curbs:[],wear:[[0,112.01]],
  },
  walks:[],crossings:[],grates:[],drives:[],
  yards:[[0,112]],
  openings:[[0,39,-12,12],[39,72,-14,23],[72,112,-14,17]],
  poles:[[627677.362,5052289.737,62.33,-6.84],[627694.442,5052293.09,89.71,11.13]],
  hedges:[[39.47,41.9,-1,7.21,1.05],[75,84,1,12.34,1.55]],
}];

type Projection=(m:number,x:number)=>Point;
type Line=[m:number,inner:number,outer:number];

// A strip over the bank can cut through a crest between its corners.
// Split at the east, south and diagonal edges of the two-metre ground
// triangles. The four-metre mesh has the same edges at every other cut.
export function drape(strip:Point[],origin:readonly number[]){
  let pieces=[strip];
  for(const axis of [(p:Point)=>p[0]-origin[0],(p:Point)=>origin[1]-p[1],
      (p:Point)=>p[0]-origin[0]+origin[1]-p[1]]){
    const positions=strip.map(axis),end=Math.max(...positions);
    for(let cut=2*Math.ceil(Math.min(...positions)/2);cut<end;cut+=2){
      pieces=pieces.flatMap(ring=>{
        const left:Point[]=[],right:Point[]=[];
        // A cut within two millimetres of a vertex runs through that
        // vertex on both strips, avoiding almost zero-area triangles.
        const side=(p:Point)=>Math.abs(axis(p)-cut)<.002 ? 0 : axis(p)-cut;
        let a=ring.at(-1)!,da=side(a);
        for(const b of ring){
          const db=side(b);
          if(da*db<0){
            const t=da/(da-db);
            const p:Point=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
            left.push(p);right.push(p);
          }
          if(db<=0)left.push(b);
          if(db>=0)right.push(b);
          a=b;da=db;
        }
        return [left,right].filter(piece=>piece.length>=3);
      });
    }
  }
  return pieces;
}

// Follow the shoreline in short chords. The promenade is separate
// from the road even where the drive and path are only a verge apart.
function promenade(pts:Line[],road:Projection,name:string,end:number,origin:readonly number[],
    paint:PaintShape[],lanterns:Lamp[],opening:boolean,low:boolean,places:readonly number[]) {
  // A single normal joins the walk across the kink between the
  // main road and the turning loop. Blend from both surveys.
  const join=pts[0][0]===0 ? 0 : pts.at(-1)![0];
  const [,e0,n0]=waterStreet[0].junctionTrace!.at(-2)!;
  const [,e1,n1]=waterStreet[1].junctionTrace![1];
  const [east,north]=waterStreet[1].ends[0];
  const distance=Math.hypot(e1-e0,n1-n0);
  const point=(m:number,x:number):Point=>{
    const gap=Math.abs(join-m);
    if(gap>=7.3)return road(m,x);
    const a=east+(n1-n0)*x/distance,b=north-(e1-e0)*x/distance;
    if(gap<1e-6)return [a,b];
    const [e,n]=road(m,x),[u,v]=road(join,x),weight=1-gap/7.3;
    return [e+(a-u)*weight,n+(b-v)*weight];
  };
  for(let i=1;i<pts.length;i++){
    const [a,l,r]=pts[i-1],[b,u,v]=pts[i];
    const at=(s:number,fraction:number)=>{
      const t=(s-a)/(b-a);
      return l*(1-t)+u*t+((r-l)*(1-t)+(v-u)*t)*fraction;
    };
    const platform=opening && (join===0 ? a>=39.4 && a<44.31 : a>=224.55 && a<231.12);
    if(!platform)armour(point,a,b,s=>at(s,1),paint,low);
    const count=Math.ceil((b-a)/3.4);
    for(let j=0;j<count;j++){
      const m=a+(b-a)*j/count,n=a+(b-a)*(j+1)/count;
      for(const edge of [false,true]){
        if(edge && platform)continue;
        const xy=(s:number,f:number)=>point(s,edge ? at(s,1)+.19*f : at(s,f));
        const panel=[xy(m,1),xy(n,1),xy(n,0),xy(m,0)];
        for(const points of drape(panel,origin)){
          if(edge)skirt(points,panel,(m+n)/2,paint);
          paint.push({street:name,station:(m+n)/2,baseEnd:end,colour:'white',points,
            tint:edge?[.319,.26,.176]:[.119,.126,.13],lift:edge ? .303 : .032});
        }
      }
    }
    for(const m of places)if(m>a && m<=b){
      const [east,north]=point(m,at(m,0)-.52);
      lanterns.push({kind:'plain-lantern',east,north,height:4.72,road:0});
    }
  }
}

export function harbourEdge(street:Street,point:Projection,end:number,
    origin:readonly number[],paint:PaintShape[],lots:LotPaint[],lamps:Lamp[],opening:boolean,low:boolean){
  if(street===waterStreet[0]){
    promenade([[84.45,18.24,21.05],[88,17.26,20.07],[95,14.65,17.46],[102,11.84,14.65],
      [105.32,11.36,14.17],[108,9.56,12.37],[116.7,8.05,10.82],[127,6.64,9.43],
      [140,5.93,8.75],[157,5.64,8.46],[183,5.78,8.6],[198,6.45,9.27],
      [219,8.12,10.94],[224.55,8.17,10.99],[231.12,8.24,11.06],[232,8.25,11.07],[246,7.29,10.11],[262,5.35,8.17],
      [281,5,7.82],[296,5.35,8.17],[306,5.96,8.78],[318,7.23,10.05],[324.45,7.62,10.44]],
      point,street.name,end,origin,paint,lamps,opening,low,[86.23,105.21,126.56,148.51,171.04,194.68,216.63,238.31,259.8,282.91,305.8]);
    // The marina apron continues between the grey utility hut and
    // the two pale gables, all the way to the public wharf.
    lots.push({surface:2,ring:[[627488.51,5052532.08],[627500.13,5052528.25],
      [627495.12,5052511.19],[627494.42,5052501.39],[627499.61,5052487.77],
      [627505.13,5052482.14],[627511.88,5052478.44],[627523.82,5052472.12],[627510.21,5052469.26],
      [627496.21,5052466.32],[627453.53,5052507.82],[627464.38,5052515.41],[627475.09,5052521.91]]});
    for(const [a,b,l,r,kind] of [
      [5.21,31.42,3,18.26,2],[68.45,96.52,2.5,15.9,1],[84.41,99.13,3,9.7,1],
      [77.16,105.68,-2.26,-13.83,1],[105.68,123.49,-1.76,-8.62,1],
      [134.11,150.57,-2.57,-12.21,2],[154.97,200.19,-2.11,-13.49,2],
      [195.95,214.16,-1.15,-21.84,2],
    ] as const){
      for(let m=a;m<b;m+=5){
        const n=Math.min(m+5,b);
        lots.push({surface:kind,ring:[point(m,l),point(n,l),point(n,r),point(m,r)]});
      }
    }
  } else if(street===waterStreet[1]){
    promenade([[0,7.62,10.44],[8,7.84,10.66],[19,7.52,10.34],[31,7.22,10.04],
      [39.4,7.78,10.6],[44.31,7.99,10.81],[45,8.02,10.84]],point,street.name,end,origin,paint,lamps,opening,low,[10.21,31.36]);
    // The outer return opens directly onto the warehouse's gravel lot.
    lots.push({surface:2,ring:[[627697.73,5052259.17],[627708.41,5052254.61],
      [627716.38,5052261.1],[627721.63,5052278.12],[627746.29,5052252.43],
      [627711.1,5052227.25],[627694.84,5052250.54]]});
  }
}

// The reference views look straight across the open walkway and the
// rail fence. Only retire these inferred positions on the matching roads.
export function openVerge(e:number,n:number,road:number,water:number){
  if(road===water)return Math.hypot(e-627505.498,n-5052545.151)<.021 ||
    Math.hypot(e-627539.025,n-5052478.57)<.021 || Math.hypot(e-627564.603,n-5052421.505)<.021 ||
    Math.hypot(e-627601.913,n-5052369.13)<.021;
  return (road===192 && Math.hypot(e-627516.463,n-5052526.7)<.021) ||
    (road===203 && Math.hypot(e-627524.872,n-5052514.314)<.021);
}

// A tile can average the tree tops over the bank while the next tile
// draws bare ground at their shared vertex. Clear only the narrow band
// under and beside the walk, including corners used at both land levels.
export function promenadeCanopy(paint:readonly PaintShape[],[ox,oy]:readonly number[]):CanopyRule {
  const cells=new Set<number>();
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const p of paint)if(p.street==='Water Street')for(const [e,n] of p.points){
    const a=2*Math.floor((e-ox)/4),b=2*Math.floor((n-oy)/4);
    // The four outer corners support the coarser mesh. Include its
    // edge midpoints and centre for the finer mesh.
    for(let i=a;i<=a+2;i++)for(let j=b;j<=b+2;j++)cells.add(i*65536+j);
    x0=Math.min(x0,ox+2*a-1);x1=Math.max(x1,ox+2*a+5);
    y0=Math.min(y0,oy+2*b-1);y1=Math.max(y1,oy+2*b+5);
  }
  return {boxes:[[x0,y0,x1,y1]],test:(e,n)=>e>=x0 && e<x1 && n>=y0 && n<y1 &&
    cells.has(Math.round((e-ox)/2)*65536+Math.round((n-oy)/2))};
}
