import type { LotPaint } from './paved';
import type { Span } from './hawkesbury-poles';
import type { Point, Street } from './hawkesbury-survey';
import type { Road } from './roads';
import type { Site } from './terrain';
import type { ObservedRoadSign } from './road-signs';
import { edgesAt, type StreetField, type Profile } from './hawkesbury-road-field';
import { railwayRoad } from './railway-road';

type Match = { street:Street; pieces:Road[]; pts:Point[]; along:number[]; end:number };
type Project = (station:number,right:number)=>Point;
type Stripe = (a:number,b:number,l:number,r:number,colour:'white'|'yellow'|'tactile'|'concrete'|'curb',
  lift?:number,project?:Project)=>void;

const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const matches=(p:Point,q:Point)=>distance(p,q)<.031;
const ridge='Pine Ridge Drive', gravel='Crandall Road', entrance='Artie Reynolds Road';

// These are the original survey lines, including the two approaches
// which meet the ridge farther uphill on the ground.
const spine:Point[]=[
  [628079.11,5053209.34],[628082.15,5053211.95],[628085.19,5053214.55],[628088.23,5053217.16],
  [628091.27,5053219.76],[628094.32,5053222.37],[628097.36,5053224.97],[628100.4,5053227.57],
  [628103.46,5053230.16],[628106.55,5053232.71],[628109.68,5053235.2],[628112.85,5053237.63],
  [628116.07,5053240.01],[628119.3,5053242.37],[628122.52,5053244.75],[628125.67,5053247.21],
  [628128.72,5053249.78],[628131.63,5053252.49],[628134.39,5053255.36],[628137.01,5053258.36],
  [628139.5,5053261.48],[628141.85,5053264.7],[628144.02,5053268.04],[628145.99,5053271.49],
  [628147.76,5053275.05],[628149.36,5053278.7],[628150.82,5053282.42],[628152.12,5053286.19],
  [628153.24,5053290.01],[628154.16,5053293.88],[628154.86,5053297.8],[628155.31,5053301.74],
  [628155.47,5053305.7],[628155.34,5053309.66],[628154.95,5053313.61],[628154.37,5053317.56],
  [628153.69,5053321.5],[628152.95,5053325.43],[628152.19,5053329.37],[628151.42,5053333.3],
  [628150.65,5053337.23],[628149.88,5053341.16],[628149.11,5053345.09],[628148.34,5053349.02],
  [628147.57,5053352.94],[628146.78,5053356.87],[628145.97,5053360.79],[628145.11,5053364.7],
  [628144.22,5053368.6],[628143.32,5053372.5],[628142.45,5053376.41],[628141.68,5053380.33],
  [628141.02,5053384.27],[628140.5,5053388.23],[628140.13,5053392.21],[628139.91,5053396.19],
  [628139.85,5053400.19],[628139.94,5053404.18],[628140.19,5053408.17],[628140.56,5053412.15],
  [628141.04,5053416.12],[628141.61,5053420.08],[628142.27,5053424.03],[628143.0,5053427.96],
  [628143.83,5053431.87],[628144.77,5053435.76],[628145.84,5053439.61],[628147.06,5053443.41],
  [628148.43,5053447.16],[628149.93,5053450.86],[628151.53,5053454.53],[628153.2,5053458.17],
  [628154.93,5053461.78],[628156.7,5053465.37],[628158.51,5053468.94],[628160.34,5053472.5],
  [628162.17,5053476.06],[628163.99,5053479.63],[628165.79,5053483.2],[628167.51,5053486.81],
  [628169.14,5053490.46],[628170.67,5053494.16],[628172.12,5053497.88],[628173.53,5053501.63],
  [628174.93,5053505.38],[628176.32,5053509.14],[628177.7,5053512.9],[628179.09,5053516.66],
  [628180.47,5053520.41],[628181.86,5053524.17],[628183.24,5053527.93],[628184.63,5053531.69],
  [628186.01,5053535.44],[628188.46,5053538.57],[628190.91,5053541.7],[628193.36,5053544.83],
  [628195.76,5053548.0],[628198.12,5053551.2],[628200.45,5053554.41],[628202.78,5053557.63],
  [628205.14,5053560.82],[628207.59,5053563.93],[628210.16,5053566.93],[628212.89,5053569.79],
  [628215.77,5053572.51],[628218.78,5053575.08],[628221.89,5053577.54],[628225.06,5053579.92],
  [628228.28,5053582.25],[628231.52,5053584.55],[628234.78,5053586.83],[628238.03,5053589.11],
  [628241.29,5053591.39],[628244.54,5053593.67],[628247.8,5053595.95],[628251.06,5053598.23],
  [628254.31,5053600.51],[628257.57,5053602.79],[628260.83,5053605.07],[628264.08,5053607.35],
  [628267.34,5053609.62],[628270.62,5053611.87],[628273.92,5053614.05],[628277.3,5053616.11],
  [628280.77,5053617.97],[628284.36,5053619.59],[628288.05,5053620.97],[628291.81,5053622.18],
  [628295.64,5053623.22],[628299.51,5053624.1],[628303.41,5053624.88],[628307.31,5053625.64],
  [628311.25,5053626.34],[628315.2,5053627.04],[628319.14,5053627.74],[628323.08,5053628.44],
  [628327.02,5053629.14],[628330.96,5053629.86],[628334.9,5053630.59],[628338.83,5053631.35],
  [628342.75,5053632.17],[628346.65,5053633.05],[628350.53,5053634.02],[628354.39,5053635.07],
  [628358.23,5053636.21],[628362.03,5053637.45],[628365.79,5053638.81],[628369.49,5053640.3],
  [628373.13,5053641.94],[628376.7,5053643.73],[628380.21,5053645.65],[628383.65,5053647.68],
  [628387.03,5053649.81],[628390.36,5053652.03],[628393.64,5053654.32],[628396.87,5053656.68],
  [628400.07,5053659.08],[628403.24,5053661.53],[628406.39,5053664.01],[628409.51,5053666.51],
  [628412.61,5053669.04],[628415.71,5053671.58],[628418.81,5053674.12],[628421.9,5053676.67],
  [628424.99,5053679.21],[628428.07,5053681.77],[628431.15,5053684.33],[628434.22,5053686.9],
  [628437.28,5053689.48],[628440.32,5053692.08],[628443.36,5053694.69],[628446.4,5053697.3],
  [628449.44,5053699.91],[628452.47,5053702.52],[628455.5,5053705.14],[628458.54,5053707.75],
  [628461.57,5053710.36],[628464.61,5053712.98],[628467.64,5053715.59],[628470.68,5053718.2],
  [628473.71,5053720.81],[628476.75,5053723.42],[628479.79,5053726.03],[628482.84,5053728.63],
  [628485.89,5053731.22],[628488.95,5053733.8],[628492.02,5053736.37],[628495.09,5053738.94],
  [628498.17,5053741.51],[628501.24,5053744.07],[628504.32,5053746.63],[628507.39,5053749.2],
  [628510.47,5053751.76],[628513.55,5053754.32],[628516.62,5053756.89],[628519.7,5053759.45],
  [628522.78,5053762.01],[628525.86,5053764.57],[628528.94,5053767.13],[628532.03,5053769.68],
  [628535.13,5053772.21],[628538.23,5053774.74],[628541.35,5053777.26],[628544.46,5053779.77],
  [628547.58,5053782.28],[628550.7,5053784.8],[628553.82,5053787.31],[628556.93,5053789.83],
  [628560.03,5053792.36],[628563.12,5053794.91],[628566.19,5053797.48],[628569.25,5053800.06],
  [628572.3,5053802.65],[628575.35,5053805.25],[628578.4,5053807.84],[628581.45,5053810.44],
  [628584.5,5053813.04],[628587.55,5053815.64],[628592.12,5053819.53],
];
const crandall:Point[]=[
  [628186.01,5053535.44],[628184.88,5053539.28],[628183.75,5053543.12],[628182.61,5053546.95],
  [628181.48,5053550.79],[628180.32,5053554.62],[628179.14,5053558.44],[628177.88,5053562.23],
  [628176.52,5053565.98],[628175.04,5053569.69],[628173.45,5053573.35],[628171.75,5053576.97],
  [628169.94,5053580.53],[628168.02,5053584.02],[628165.96,5053587.44],[628163.79,5053590.79],
  [628161.52,5053594.07],[628159.22,5053597.33],[628156.93,5053600.61],[628154.71,5053603.92],
  [628152.53,5053607.28],
];
const reynolds:Point[]=[
  [628307.31,5053625.64],[628311.3,5053625.72],[628315.29,5053625.72],[628319.27,5053625.42],
  [628323.23,5053624.94],[628327.17,5053624.35],[628331.09,5053623.65],[628334.97,5053622.78],
  [628338.8,5053621.72],[628342.57,5053620.46],[628346.27,5053619.01],[628349.91,5053617.39],
  [628353.5,5053615.66],[628357.06,5053613.86],[628360.61,5053612.02],[628364.15,5053610.18],
  [628367.69,5053608.33],[628371.23,5053606.48],[628374.77,5053604.63],[628378.32,5053602.79],
  [628381.86,5053600.94],
];
const cumulative=(path:Point[])=>{
  const along=[0];
  for(let i=1;i<path.length;i++)along.push(along[i-1]+distance(path[i-1],path[i]));
  return along;
};

// Stations run uphill from MacQuarrie. Both paving seams and the trail move
// to the left of the land centre on the curve above the ball field.
const edges:Profile['edges']=[
  [0,-9.88,5.12],[5,-9.78,4.96],[7.65,-8.24,3.02],[10.82,-8.16,1.26],[15,-8.49,.4],[23,-8.68,.13],[31,-8.34,-.03],
  [42,-8.55,-.35],[49,-8.97,-.78],[56,-9.63,-1.28],[63,-10.04,-1.65],[68,-10.16,-1.69],
  [77,-9.8,-1.33],[84,-9.55,-1.19],[96,-9.12,-.75],[108,-8.35,-.04],
  [116,-7.76,.51],[123,-7.23,1.12],[132,-6.32,2.03],[141,-5.1,3.17],
  [150,-4.49,3.93],[156,-4.26,4.18],[167,-4.21,4.09],[180,-4.62,3.87],
  [192,-4.78,3.68],[202,-4.73,3.71],[213,-4.96,3.5],[223,-5.42,3.08],
  [238,-6.14,2.36],[253,-6.22,2.25],[269,-6.18,2.32],[281,-6.2,2.24],
  [291,-6.41,2.02],[303,-7.08,1.36],[312,-7.6,.83],[319,-7.82,.57],
  [326,-7.61,.79],[337,-7.12,1.28],[347,-6.6,1.83],[358,-5.76,2.74],
  [365,-5.11,3.25],[368,-5.18,3.32],[372,-5.62,2.89],[378,-6.59,1.88],
  [384,-7.43,1.19],[390,-7.88,1.25],[397,-7.93,1.76],[401,-7.76,2.25],
  [409,-6.94,2.7],[419,-6.16,3.24],[432,-6.22,3.27],[443,-6.24,3.18],
  [457,-6.41,2.98],[470,-6.47,2.84],[485,-6.56,2.83],[503,-6.79,2.59],
  [522,-6.55,2.81],[533,-6.5,2.87],[547,-6.12,3.21],[558,-5.7,3.74],
  [573,-5.42,4.11],[585,-5.56,3.94],[597,-5.74,3.62],[608,-6.23,3.09],
  [625,-6.84,2.52],[637,-6.98,2.34],[647,-6.97,2.34],[658,-6.91,2.43],
  [672,-6.77,2.61],[688,-6.47,2.97],[704,-6.34,3.09],[717,-6.22,3.15],
  [731,-6.04,3.35],[741,-5.98,3.42],[759,-5.96,3.49],[779,-5.9,3.58],
  [797,-5.84,3.62],[814,-5.82,3.71],[830,-5.89,3.59],[842,-5.85,3.81],
  [857,-5.57,3.85],[875,-5.18,4.08],
];

const stripe:Point[]=[
  [7.78,-3.72],[15,-3.94],[26,-4.12],[35,-4.28],[45,-4.71],[53,-5.23],
  [62,-5.77],[67,-5.85],[78,-5.58],[86,-5.36],[96,-5.03],[107,-4.39],
  [117,-3.61],[128,-2.52],[141,-.88],[150,-.15],[153.24,-.02],
  [157.58,.04],[167,.01],[184,-.25],[198,-.31],[207,-.39],[217,-.86],
  [228,-1.49],[237,-1.83],[252,-1.94],[274,-1.95],[285,-2.02],[293,-2.43],
  [303,-3.05],[312,-3.42],[319,-3.56],[326,-3.37],[336,-2.83],[346,-2.32],
  [355,-1.67],[362,-.97],[368,-.32],[372,-.9],[378,-1.98],
];
function ridgeStreet(street:Street):Street {
  const centre:NonNullable<Street['centre']>=[];
  for(let i=1;i<stripe.length;i++){
    const [a,x]=stripe[i-1],[b,y]=stripe[i];
    if(a!==153.24)centre.push([a,b,x,y,true]);
  }
  return {
    ...street,centre,tangentDrives:true,replacesWalks:true,apronExtension:2.2,
    profile:{edges,leftOverlay:[173,399.83,.088],curbs:[[6,354],[359,867]],wear:[[15,125],[166,398],[406,804]]},
    walks:[
      [-1,'curb',[6.6,30.23],[399.17,868.93]],
      [1,'asphalt',[11.79,152.43],[159.14,389.14]],
      [1,'concrete',[152.43,159.14],[389.14,557.64],[577.25,825.04]],
      [1,'curb',[844.78,870.94]],
    ],
    drives:[
      [36.49,1,3.18,12.7,-.47,true],[99.58,1,8.67,21.64,.44,true],
      [160.92,-1,2.84,12.94,-.2,true],[200.11,-1,4.74,17.3,.66,true],
      [235.77,1,4.13,19,1.39],[247.52,-1,4.93,15.4,.56],
      [266,1,5.04,14.37,-.41],[263.97,-1,4.39,16.03,-1.4],
      [288.1,-1,5.13,15.86,1.7,true],[321.1,1,5.94,8.98,-.4,true],
      [340.64,1,5.28,20.71,-1.05,true],[416.72,1,4.42,22.1,-2.66],
      [437.66,1,4.91,20.3,2.99],[478.01,1,4.76,18.88,-2.24,true],
      [504.67,1,5.5,17.96,1.27,true],[602.18,-1,5.18,19.41,.89],
      [605.95,1,4.85,18,-2.81],[618.64,1,4.54,17.85,.19,true],
      [632.01,-1,4.19,16.82,-.73],[652.46,-1,5.73,18.21,.32],
      [653.98,1,6.08,16.99,.63,true],[679.33,-1,5.55,18.05,.31],
      [705.68,-1,6.87,18.5,-.41],[706.72,1,4.68,20.82,.92,true],
      [818.34,-1,6.67,18.2,-.22],
    ],
    grates:[[155.92,1],[228.83,1],[260.04,1],[311.05,1],[393.86,1],
      [478.59,1],[559.67,-1],[577.52,1],[775.91,1]],
    crossings:[155.55],
    rails:[[117.23,154.68,-1,7.01],[128.98,162.36,1,8.59],[740.25,778.41,-1,5.37],[742.49,786.27,1,8.11]],
    signs:[[152.96,1,'crosswalk',3.88],[166.45,-1,'crosswalk',4.85],[459.55,1,'speed',5.55,'50']],
    // Free-standing poles beside the concrete walk, including both
    // ends of the guardrail. Setbacks follow the fitted edge.
    lights:[[578.68,6.91],[610.77,6.76],[683.3,6.36],[749.97,6.64],[788.66,6.77],[815.78,7.38]],
    woods:[[39,114,-1,13.13,11],[32,53,1,10.5,7],[54,83,1,8.8,9],[114,149,-1,12.4,9],
      [123,153,1,13.89,8],[164,188,-1,12.91,10],[165,192,1,10.7,9],[300,346,-1,12.1,8],
      [348,374,-1,11.89,9],[347,386,1,12.49,10],[396,413,1,11.39,11],
      [402,577,-1,11.19,12],[512,554,1,9.51,9],[719,797,-1,12.3,11],[720,796,1,12.2,12]],
    trees:[[25,-12.82,8.97,3.41],[32,-11.65,7.25,2.54],[186,11.05,7.71,3.11],
      [238,-12.73,5,2.1],[290.9,9.8,4.51,1.88],[301,11.79,7.3,3.26],
      [315.88,13.61,9.8,3.41,true],[387,13.01,9.67,3.68],[392,12.41,7.32,2.44],
      [486.8,7.63,5.84,2.3,true],[504.82,12.79,8.4,3.41],[635.64,-11.22,7.7,2.93],
      [663,10.6,6.21,2.3],[684.5,9.41,5.35,2.33],[697.4,10.88,7.1,2.94],[722,9.4,6.1,2,true]],
  };
}

// Retire only samples belonging to the old gravel approach. The distance,
// flags and half width checked in paintSiteSurface leave other roads intact.
function oldGravel(pts:Point[],village:readonly [number,number],forward:boolean):Site {
  const path=pts.map(([e,n]):Point=>[e-village[0],village[1]-n]);
  const xx=path.map(p=>p[0]),zz=path.map(p=>p[1]);
  return {
    box:[Math.min(...xx)-8,Math.min(...zz)-8,Math.max(...xx)+8,Math.max(...zz)+8],
    maxTexel:2,roadField:false,roadPaint:true,height:(_x,_z,y)=>y,
    surface(x,z,_y,level){
      if(level===undefined)return null;
      let closest=64,signed=0;
      for(let i=1;i<path.length;i++){
        const [u,v]=path[i-1],a=path[i][0]-u,b=path[i][1]-v;
        const t=Math.max(0,Math.min(1,((x-u)*a+(z-v)*b)/(a*a+b*b)));
        const d=(x-u-t*a)**2+(z-v-t*b)**2;
        if(d<closest){
          closest=d;
          signed=Math.sign((z-v)*a-(x-u)*b)*(forward?1:-1);
        }
      }
      if(closest>=64)return null;
      return {kind:0,half:0,dist:Math.sqrt(closest),curb:false,replaceRoad:true,
        matchBakedOnly:true,bakedStreetKind:3,bakedStreetDistance:signed*Math.sqrt(closest)};
    },
  };
}

function ordinary(r:Road,kind:2|3){
  return r.kind===kind && r.halfWidth===(kind===2?3:2.6) && !r.bridge && !r.taper && !r.correction &&
    !r.washboard && !r.pavement && !railwayRoad(r) && !r.openRange && !r.deckSection &&
    !r.throughLanes && !r.turnLanes && !r.sideJunctions && r.tourRoute===undefined &&
    r.startDirection===undefined;
}
function approach(roads:readonly Road[],name:string,trace:Point[],length:number){
  const choices=roads.filter(r=>r.name===name && r.pts.length>=2 &&
    (distance(r.pts[0],trace[0])<1 || distance(r.pts.at(-1)!,trace[0])<1));
  if(choices.length!==1)return;
  const road=choices[0];
  if(!ordinary(road,3) || road.pts.length!==length)return;
  const forward=matches(road.pts[0],trace[0]);
  const pts=forward?road.pts:[...road.pts].reverse();
  if(!trace.every((p,i)=>matches(p,pts[i])))return;
  return {road,pts,forward};
}

// Keep the three original road IDs. The gravel side roads used to split
// away from Pine Ridge well before their actual openings.
export function pineRidge(roads:readonly Road[],match:Match|undefined,cross:Match|undefined){
  if(!match || match.street.name!==ridge || match.pts.length!==spine.length ||
      match.pieces.length!==3 || roads.filter(r=>r.name===ridge).length!==3 ||
      !match.pts.every((p,i)=>matches(p,spine[i])))return;
  const spur=approach(roads,gravel,crandall,1423);
  const side=approach(roads,entrance,reynolds,45);
  if(!spur || !side)return;
  const [first,middle,last]=match.pieces;
  if(!ordinary(first,2) || !ordinary(middle,3) || !ordinary(last,2) ||
      first.pts.length!==93 || middle.pts.length!==40 || last.pts.length!==88 ||
      !matches(middle.pts[0],spine[92]) || !matches(last.pts[0],spine[131]))return;
  const owned=[first,middle,last,spur.road,side.road];
  if(new Set(owned.map(r=>r.id)).size!==owned.length ||
      owned.some(r=>roads.filter(t=>t.id===r.id).length!==1))return;
  const corners:Point[]=[
  [628214.51,5053081.94],[628212.28,5053085.26],[628210.06,5053088.58],[628207.83,5053091.9],
  [628205.6,5053095.22],[628203.35,5053098.52],[628201.06,5053101.79],[628198.7,5053105.0],
  [628196.24,5053108.14],[628193.69,5053111.21],[628191.07,5053114.22],[628188.41,5053117.21],
  [628185.74,5053120.18],[628183.04,5053123.13],[628180.31,5053126.04],[628177.53,5053128.91],
  [628174.69,5053131.72],[628171.8,5053134.48],[628168.88,5053137.2],[628165.94,5053139.91],
  [628162.99,5053142.6],[628160.01,5053145.27],[628157.0,5053147.9],[628153.96,5053150.48],
  [628150.88,5053153.02],[628147.76,5053155.53],[628144.63,5053158.01],[628141.49,5053160.48],
  [628138.34,5053162.95],[628135.2,5053165.42],[628132.05,5053167.88],[628128.9,5053170.35],
  [628125.76,5053172.81],[628122.61,5053175.27],[628119.46,5053177.74],[628116.32,5053180.2],
  [628113.17,5053182.67],[628110.02,5053185.13],[628106.88,5053187.6],[628103.73,5053190.06],
  [628100.58,5053192.53],[628097.44,5053194.99],[628094.29,5053197.46],[628091.14,5053199.92],
  [628088.0,5053202.39],[628084.86,5053204.87],[628081.74,5053207.36],[628078.63,5053209.87],
  [628075.54,5053212.4],[628072.47,5053214.96],[628069.4,5053217.53],[628066.34,5053220.1],
  [628063.29,5053222.68],[628060.23,5053225.25],[628057.18,5053227.83],[628054.12,5053230.4],
  [628051.06,5053232.98],[628048.01,5053235.56],[628044.96,5053238.15],[628041.92,5053240.74],
  [628038.9,5053243.35],[628035.89,5053245.98],[628032.9,5053248.64],[628029.95,5053251.33],
  [628027.05,5053254.07],[628024.2,5053256.88],[628021.43,5053259.74],[628018.71,5053262.68],
  [628016.07,5053265.67],[628013.5,5053268.72],[628011.01,5053271.84],[628008.59,5053275.01],
  [628006.22,5053278.23],[628003.88,5053281.47],[628001.56,5053284.72],[627999.24,5053287.98],
  [627996.92,5053291.24],[627994.61,5053294.5],[627992.29,5053297.76],[627989.98,5053301.02],
  [627987.67,5053304.28],[627985.37,5053307.55],[627983.08,5053310.82],[627980.8,5053314.11],
  [627978.54,5053317.4],[627976.27,5053320.7],[627974.02,5053323.99],[627971.76,5053327.29],
  [627969.5,5053330.59],[627967.25,5053333.89],[627964.99,5053337.19],[627961.61,5053342.14],
  ];
  if(!cross || cross.street.name!=='MacQuarrie Drive' || !cross.street.profile ||
      cross.pieces.length!==1 || !ordinary(cross.pieces[0],2) || cross.pts.length!==92 ||
      roads.filter(r=>r.id===cross.pieces[0].id).length!==1 ||
      !corners.every((p,i)=>matches(cross.pts[i],p)))return;
  // A new branch crossing either old gravel line needs its own survey.
  // Also catch a long segment that spans the opening without a node there.
  for(const r of roads)if(!owned.some(q=>q.id===r.id)){
    const touches=(path:Point[])=>{
      for(let i=1;i<path.length;i++){
        const [x,y]=path[i-1],[e,n]=path[i];
        if(Math.max(x,e)<628128 || Math.min(x,e)>628401 ||
            Math.max(y,n)<5053520 || Math.min(y,n)>5053675)continue;
        const a=e-x,b=n-y;
        const near=(u:number,v:number,radius:number)=>{
          const t=Math.min(1,Math.max(0,((u-x)*a+(v-y)*b)/Math.max(.0001,a*a+b*b)));
          return Math.hypot(x+a*t-u,y+b*t-v)<radius;
        };
        if(near(628184,5053558,33) || near(628164,5053581,22) || near(628346,5053623,50))return true;
      }
      return false;
    };
    if(touches(r.pts) || r.tourRoute && touches(r.tourRoute.pts))return;
  }
  const street=ridgeStreet(match.street);
  const main=cross.pieces[0];
  const {pts:survey,along,pieces}=match;
  const east=side,west=spur;
  const pavementEnd:Point=[628178.59,5053579.97];
  const mac:Street={
    ...cross.street,
    profile:{...cross.street.profile,edges:[
      ...cross.street.profile.edges.filter(([m])=>m<115),
      [151,-4.97,5.75],[173,-4.79,6.11],[179,-5.19,6.52],[184,-5.48,7.16],
      [191,-5.65,7.58],[197,-5.26,6.46],[202,-4.58,5.87],[216,-4.64,5.53],
      [232,-4.91,5.44],[245,-5.18,5.31],[258,-5.4,5.01],
      ...cross.street.profile.edges.filter(([m])=>m>270),
    ]},
    signs:[[10.89,-1,'stop',3.99]],bars:[[10.15,-1]],
  };

  function install(point:Project,village:readonly [number,number],field:StreetField,
    sites:Site[],centres:Map<number,Point[]>,signs:ObservedRoadSign[],band:Stripe,
    move:[number,Point,Point][],spans:Span[],lots:LotPaint[]){
    move.push(
      [first.id,[628092.258,5053212.447],[628090.16,5053209.57]],
      [first.id,[628147.621,5053262.202],[628164.17,5053285.08]],
      [first.id,[628158.591,5053328.919],[628158.75,5053340.19]],
      [first.id,[628146.366,5053392.109],[628150.33,5053403.33]],
      [first.id,[628157.321,5053452.284],[628154.78,5053447.29]],
      [first.id,[628187.684,5053522.043],[628179.23,5053496.49]],
      [middle.id,[628188.781,5053548.391],[628201.83,5053542.5]],
      [middle.id,[628242.575,5053599.373],[628224,5053588.94]],
      [middle.id,[628294.042,5053628.796],[628276.97,5053625.1]],
      [east.road.id,[628310.193,5053631.499],[628310.59,5053638.01]],
      [east.road.id,[628389.201,5053603.648],[628389.201,5053603.648]],
      [main.id,[628104.482,5053181.598],[628125.78,5053180.88]],
      [main.id,[628061.777,5053232.062],[628053.23,5053224.04]],
      [main.id,[628005.897,5053268.32],[628019.42,5053271.46]]);

    // Keep the long line past the ball field connected. The lower
    // support stands inside the alders, so its setback is approximate.
    spans.push({
      from:{source:[628310.193,5053631.499],position:[628310.59,5053638.01]},
      to:{source:[628389.201,5053603.648],position:[628389.201,5053603.648]},
      supports:[{x:628337.19,y:5053621.89,heading:117,light:false,transformer:false}],
    },{
      from:{source:[628092.258,5053212.447],position:[628090.16,5053209.57]},
      to:{source:[628147.621,5053262.202],position:[628164.17,5053285.08]},
      supports:[{x:628126.58,y:5053239.74,heading:47,light:false,transformer:false}],
    },{
      from:{source:[628104.482,5053181.598],position:[628125.78,5053180.88]},
      to:{source:[628061.777,5053232.062],position:[628053.23,5053224.04]},
      supports:[{x:628110.11,y:5053193.98,heading:307,light:false,transformer:false}],
    });
    const centre=(s:number)=>{
      const [left,right]=edgesAt(street.profile!,s);
      return point(s,(left+right)/2);
    };
    // Preserve the shared node on MacQuarrie. Both changes of road ID
    // uphill fall within continuous pavement, so keep the offset there.
    const pts=along.map((s,i)=>i===0 || i===spine.length-1 ? survey[i] : centre(s));
    let start=0;
    for(const road of pieces){
      const path=pts.slice(start,start+road.pts.length);
      centres.set(road.id,roads.includes(road)?path:path.reverse());
      start+=road.pts.length-1;
    }
    function join(link:NonNullable<typeof spur>,prefix:Point[],at:number,shoulder:number,seal:number){
      const path=[...prefix,...link.pts.slice(at)];
      const local=path.slice(0,prefix.length+4),along=cumulative(local);
      sites.push(oldGravel(link.pts.slice(0,at+1),village,link.forward));
      centres.set(link.road.id,link.forward?path:path.reverse());
      const finish=along.at(-1)!;
      const width:Profile['edges']=[[0,-7,7],[5,-6.92,6.92],[9,-4.82,4.82],
        [13,-shoulder,shoulder],[seal,-shoulder,shoulder]];
      field.add(local,along,{edges:width,curbs:[],wear:[[1,seal]],asphaltTone:.104},link.forward?1:-1);
      field.add(local,along,{edges:[[seal,-shoulder,shoulder],[finish,-2.6,2.6]],
        curbs:[],wear:[],trackBed:true},link.forward?1:-1);
    }
    join(west,[centre(387.55),point(387.75,-7.36),point(388.04,-11.5),point(388.37,-15.02),
      point(388.94,-18.83),point(390.04,-22.4),[628179.47,5053569.24],[628177.16,5053573.2],
      [628174.86,5053577.25],[628172.24,5053581.66],[628169.9,5053585.17],
      [628167.4,5053588.42],[628164.61,5053591.29]],16,3.68,31.94);
    join(east,[centre(567.06),point(567.09,3.86),point(567.01,7.3),point(567.18,11.54),
      point(567.94,15.21),point(568.85,17.92),point(570.79,22.19),point(573,25.89)],16,3.72,23.94);

    // The mapped gravel tracks diverged early. Restore the two grass
    // banks under their old asphalt footprints as well as the tyre field.
    function ground(surface:0|1,shape:Point[]){
      lots.push({surface,ring:shape.map(([m,x])=>point(m,x))});
    }
    ground(0,[[509,2.5],[558.3,3.1],[561.5,9.11],[562.17,19.9],[550,16.37],[531,12.19],[519,7.6]]);
    ground(0,[[361,-3.1],[365,-15.17],[375.51,-23.5],[385.07,-23.61],[382.62,-10.68],[380.56,-4.2]]);
    // Tangent returns around the paired lines. The concrete ramps
    // flatten into the asphalt. Both tactile strips stop inside them.
    ground(1,[[556.02,2.4],[579.47,2.41],[576.88,4.42],[573.61,5.96],[571.32,8.44],
      [570.76,11],[563.39,11],[562.06,7.24],[559.62,5.15],[557.14,4.21]]);
    function ramp(a:Point,b:Point,c:Point,d:Point,sign:number){
      function pos(t:number):Point{
        const u=1-t;
        return [a[0]*u*u*u+3*b[0]*u*u*t+3*c[0]*u*t*t+d[0]*t*t*t,
          a[1]*u*u*u+3*b[1]*u*u*t+3*c[1]*u*t*t+d[1]*t*t*t];
      }
      const edge=(s:number,w:number)=>{
        const t=(s-a[0])/(d[0]-a[0]),p=pos(t),q=pos(t-.001),r=pos(t+.001);
        const k=sign*w/distance(q,r);
        return point(p[0]+(q[1]-r[1])*k,p[1]+(r[0]-q[0])*k);
      };
      // Trace both returns in increasing street order so the
      // concrete surface and the tactile panels face upward.
      const at=(i:number)=>a[0]+(d[0]-a[0])*i/10;
      for(let i=0;i<10;i++){
        const from=Math.min(at(i),at(i+1)),to=Math.max(at(i),at(i+1));
        band(from,to,0,.25,'curb',.047,edge);
        if(i<7)band(from,to,.25,2.43,'concrete',.036,edge);
        if(i>=3 && i<6)band(from,to,.38,.98,'tactile',.064,edge);
      }
    }
    ramp([557.64,3.72],[561.41,3.87],[563.05,7.41],[563.4,12.81],1);
    ramp([577.25,4.06],[573.94,4.1],[571.47,7.88],[571.43,12.21],-1);
    const at=(s:number,r:number)=>point(s,r);
    // Stop bands and the two walking lines across the side road.
    band(7.45,7.92,-7.93,-3.68,'white',0,(s,d)=>at(s+.087*(d+6),d));
    band(399.37,399.91,-7.78,-3.18,'white',0,(s,d)=>at(s-.14*(d+5.48),d));
    band(385.26,388.76,-18.53,-18.01,'white',0,(s,d)=>at(s,d+.12*(s-386.26)));
    band(566.98,571.53,8.04,8.59,'white',0,(s,d)=>at(s,d+.051*(s-569.12)));
    for(const [a,b,x] of [[558.82,574.8,4.46],[560.75,573.04,6.16]])
      band(a,b,x-.094,x+.094,'white',0,(s,d)=>at(s,d+.051*(s-566.95)));
    band(566.94,567.05,8.18,11.54,'yellow',0,(s,d)=>at(s+.051*(d-8.18),d));
    band(567.11,567.22,11.54,15.21,'yellow',0,(s,d)=>at(s+.207*(d-11.54),d));
    band(567.87,567.98,15.21,18.32,'yellow',0,(s,d)=>at(s+.34*(d-15.21),d));
    signs.push(
      {road:ridge,kind:'guide',at:[628160.83,5053284.34],side:1,exact:true,bearing:18.43,
        parkBoard:'baseball',size:[2.34,1.46],bottom:1.56,text:"Oaklee's Baseball Field"},
      {road:ridge,kind:'guide',at:[628127.04,5053338.28],side:-1,exact:true,bearing:321.88,
        parkBoard:'trail',size:[1.71,1.28],bottom:1.11,text:'Hemlock Trail'},
      {road:mac.name,kind:'stop',at:[628090.16,5053209.57],side:1,exact:true,
        bearing:308,plaque:'4-WAY',onPole:true,poleRoad:first.id},
      {road:mac.name,kind:'stop',at:[628065.26,5053213.35],side:1,exact:true,bearing:128,plaque:'4-WAY'},
      {road:ridge,kind:'stop',at:[628079.18,5053221.27],side:1,exact:true,bearing:229,plaque:'4 WAY'},
      {road:ridge,kind:'stop',at:[628197.52,5053567.95],side:1,exact:true,bearing:217,
        plaque:'2-WAY',streetBlades:[['PINE RIDGE DR',37]]},
      {road:gravel,kind:'stop',at:[628183.07,5053555.72],side:1,exact:true,bearing:132,
        plaque:'2-WAY',streetBlades:[['CRANDALL RD',312]]},
      {road:gravel,kind:'warning',at:pavementEnd,side:1,exact:true,
        bearing:318,symbol:'pavement-ends',bottom:1.53,size:[.93,.93],
        plaque:'DRIVE\nSLOWLY\nWE LOVE OUR\nCHILDREN'},
      {road:entrance,kind:'stop',at:[628358.98,5053626.27],side:1,exact:true,bearing:345,
        streetBlades:[['ARTIE REYNOLDS RD',165]]},
      {road:entrance,kind:'regulatory',at:[628352.47,5053616.59],side:1,exact:true,
        bearing:157,text:'NO\nEXIT',colour:'yellow',size:[.49,.56]});
  }
  return {street,mac,install,crandallRoad:west.road.id,pavementEnd};
}
