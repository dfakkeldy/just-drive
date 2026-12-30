import { schoolFace } from './hawkesbury-crosshall';
import { lettering } from './hawkesbury-letters';
import type { Building } from './buildings';
import type { Kit } from './port-hawkesbury';
import { frameToMap, v } from './site-kit';

// Fit each front to the same walls that the player sees. The centres, sizes
// and bearings distinguish nearby shops, even if a later bake changes IDs.
// Turn the long axis to put the street on the positive z side of the frame.
type Front = [east: number, north: number, length: number, width: number, bearing: number, turn: number, eave?: number];
const fronts = {
  clinic: [627881.39, 5053037.93, 20.18, 16.83, 146, 180],
  sandwich: [627937.77, 5052965.64, 16.4, 11.28, 53, -90],
  office: [628016.27, 5052975.29, 26.83, 17.75, 142, 0],
  workshop: [627994.4, 5052888.29, 33.05, 21.74, 55, -90],
  pizza: [628019.11, 5052864.68, 18.99, 17.77, 53, -90],
  sunroom: [628037.7, 5052828.54, 27.02, 14.19, 55, -90],
  hall: [628054.13, 5052793.74, 25.35, 14.27, 145, 180],
  chapel: [628092.17, 5052765.58, 21.12, 10.49, 50, -90],
  lowOffice: [628378.94, 5052611.46, 23.82, 20.71, 26, -90],
} satisfies Record<string, Front>;
const church = {
  centre: [628190.52, 5052561.17, 29.54, 21.5, 114, 180],
  brick: [628323.56, 5052501.23, 25.34, 13.95, 115, 180],
  portico: [628343.82, 5052550.25, 22.27, 16.6, 115, 0],
  greenCross: [628778.4, 5052342.3, 22.03, 11.77, 26, 90],
} satisfies Record<string, Front>;
const townBlocks = {
  courthouse: [627957.68,5052319.89,47.18,28.68,40,0,10.62],
  cafe: [628152.08,5052701.47,24.86,11.29,25,180,4.87],
  brownOffice: [628098.75,5052670.25,16.56,11.61,45,180,3.45],
} satisfies Record<string, Front>;
const hiram = {
  fireHall:[627921.54,5052784.57,28.16,20.45,145.53,180,8.62],
  pillars:[627699.92,5053103.34,18.76,10.2,141,180,5.26],
  whiteFlats:[627793,5053066.25,26,14.71,143,0,7.87],
  greyFlats:[627831.45,5053087.83,23.42,18.8,56,0,8.01],
  nearPair:[627981.28,5052792.37,15.31,10.14,144,0,5.54],
  farPair:[627993,5052776.01,15.16,9.61,146,0,5.54],
} satisfies Record<string, Front>;
const neighbourhood = {
  meetingHall: [627937.16, 5052470.16, 30.24, 29.28, 45, 90, 6.15],
  blueHouse: [628241, 5052285, 10, 8, 90, 0, 2.86],
  pairedOne: [628292.68, 5052266.66, 13.39, 11.85, 114, 0, 4.8],
  pairedTwo: [628305.27, 5052257.3, 13.92, 12.76, 119, 0, 4.8],
  pairedThree: [628327.88, 5052247.74, 18.62, 8.22, 116, 0, 5],
  balconies: [628301.35, 5052211.31, 26.22, 15.77, 117, 180, 8.3],
  blueOffice: [628326.78, 5052988.63, 19.91, 15.97, 121, 180, 5.37],
} satisfies Record<string, Front>;
const pale = 0xebece5, ink = 0x33383a, grey = 0x747b80, red = 0x9b4037, glass = 0x476170;
export function reevesFronts(k: Kit, walls: readonly Building[], exag: number, sea: number, observe?: (building: Building) => void) {
  return drawFronts(fronts, k, walls, exag, sea, observe);
}
export function churchFronts(k: Kit, walls: readonly Building[], exag: number, sea: number, observe?: (building: Building) => void) {
  return drawFronts(church, k, walls, exag, sea, observe);
}
export function blockFronts(k: Kit, walls: readonly Building[], exag: number, sea: number, observe?: (building: Building) => void) {
  return drawFronts(townBlocks,k,walls,exag,sea,observe);
}
export function hiramFronts(k:Kit,walls:readonly Building[],exag:number,sea:number,observe?:(b:Building)=>void) {
  return drawFronts(hiram,k,walls,exag,sea,observe);
}
export function neighbourhoodFronts(k: Kit, walls: readonly Building[], exag: number, sea: number, observe?: (building: Building) => void) {
  return drawFronts(neighbourhood, k, walls, exag, sea, observe);
}
/** The long glazed side of the hall faces the parking bays. At the
 * far end of the drive the school's two teaching wings meet at a corner. */
export function campusFronts(k:Kit, walls:readonly Building[], exag:number, sea:number, observe:(b:Building)=>void) {
  const find=(e:number,n:number,l:number,w:number,a:number,h:number)=>{
    const matches=walls.filter(wall=>{
      const b=schoolFace(wall) ?? wall;
      return b.shape==='block' && b.buildingId!==undefined &&
        Math.hypot(b.x-e,b.y-n)<.15 && Math.abs(b.length-l)<.06 && Math.abs(b.width-w)<.06 &&
        Math.abs(b.axisDeg-a)<.08 && Math.abs(b.eave-h)<.06;
    });
    if (matches.length!==1 || !Number.isFinite((matches[0].floorGround??matches[0].ground)+exag+sea)) return;
    return matches[0];
  };
  const frame=(b:Building,turn:number)=>{
    const az=b.axisDeg+turn;
    const [e,n]=frameToMap({e:b.x,n:b.y,az},0,(turn%180 ? b.length : b.width)/2);
    k.atFloor({e,n,az},sea+((b.floorGround??b.ground)-sea)*exag);
  };
  const panel=(a:number,b:number,y:number,h:number,d:number,ink:number)=>{
    k.facet([v(a,y,d),v(b,y,d),v(b,y+h,d),v(a,y+h,d)],ink);
  };
  const hall=find(628260.37,5052788.51,70.76,10.99,25.74,7.98);
  if(hall) {
    observe(hall);frame(hall,180);
    panel(-35.27,35.27,0,7.92,.11,0xa17f66);
    panel(-35.27,35.27,6.07,1.87,.148,0xb03f36);
    for(let i=0;i<4;i++)panel(-35.27,35.27,1.3+i*1.18,.116,.136,0x895243);
    for (let i=0;i<12;i++){
      const x=-31.59+i*5.84;
      panel(x-1.75,x+1.75,.38,5.53,.157,0x416371);
      panel(x-1.75,x+1.75,3.27,1.22,.171,0x65838a);
      panel(x-.062,x+.062,.38,5.53,.184,0xcebaa1);
      panel(x-1.75,x+1.75,3.12,.112,.188,0xb9af9e);
      if (!k.low) panel(x-2.18,x-1.94,0,6.05,.191,0x94473c);
    }
  }
  const gym=find(628312.08,5052883.21,90.08,42.58,177.74,8.65);
  const classrooms=find(628268.09,5052905.74,43.57,41.58,87.74,8.7);
  if(!gym || !classrooms || gym.buildingId!==classrooms.buildingId) return;
  const wing=(a:number,b:number,y:number)=>{
    panel(a,b,0,y,.118,0xd2c7ae);
    panel(a+1.44,b-1.44,.29,y-.4,.14,0xac4236);
    for (const u of [1.32,5.26]) {
      panel(a+1.68,b-1.68,u,1.59,.156,0x2f424a);
      panel(a+1.68,b-1.68,u+.62,.88,.173,0x819398);
      const n=Math.max(1,Math.round((b-a-3.36)/2.28));
      for(let i=1;i<n;i++) {
        const x=a+1.68+i*(b-a-3.36)/n;
        panel(x-.067,x+.067,u,1.59,.181,0x813c36);
      }
    }
    panel(a,b,y-.23,.21,.17,0xa39b8e);
  };
  observe(gym);frame(gym,0);
  // The other 42 m of this face is inside the adjoining wing.
  const shift=(90.08-gym.length)/2;
  wing(-3.02-shift,44.92-shift,gym.eave-.08);
  observe(classrooms);frame(classrooms,0);
  wing(-21.65,21.4,classrooms.eave-.08);
  frame(classrooms,90);
  wing(-20.67,20.68,classrooms.eave-.08);
}
function drawFronts(spec: Record<string, Front>, k: Kit, walls: readonly Building[], exag: number,
  sea: number, observe?: (building: Building) => void) {
  // Floor heights come from the same companion file as the building mesh.
  // All trim stays close to the existing wall and within the roof overhang.
  const panel = (x: number, y: number, w: number, h: number, d: number, colour: number) => {
    const a = x - w / 2, b = x + w / 2, c = y + h;
    k.facet([v(a, y, d), v(b, y, d), v(b, c, d), v(a, c, d)], colour);
  };
  const skin = (width: number, h: number, colour: number) => {
    panel(0, 0, width, h, .105, colour);
    for (const a of [-width / 2, width / 2]) k.facet([v(a, 0, 0), v(a, 0, .105), v(a, h, .105), v(a, h, 0)], colour);
  };
  const light = (x: number, bottom: number, width: number, top: number, trim = pale) => {
    panel(x, bottom - .065, width + .13, top - bottom + .13, .155, trim);
    panel(x, bottom, width, top - bottom, .18, glass);
    if (k.low) return;
    panel(x, (top + bottom) / 2, width, (top - bottom) / 2, .21, 0x849aa0);
    panel(x, (top + bottom) / 2, width, .052, .24, trim);
    if (width > 1.5) panel(x, bottom, .045, top - bottom, .25, trim);
  };
  const entrance = (x: number, w = 1.18) => {
    panel(x, 0, w + .18, 2.25, .15, pale);
    panel(x, 0, w, 2.17, .18, ink);
    panel(x, .28, w - .19, 1.76, .215, glass);
    if (w >= 1.6) panel(x, 0, .085, 2.17, .24, pale);
    if (!k.low) panel(x + w * .27, .94, .07, .38, .245, pale);
  };
  const drawn: string[] = [];
  for (const [name, [x, y, length, width, bearing, turn, eave]] of Object.entries(spec)) {
    const matches = walls.filter(b => !b.shape && b.buildingId === undefined && Math.hypot(b.x - x, b.y - y) < .2
      && Math.abs(length - b.length) < .08 && Math.abs(width - b.width) < .08 && Math.abs(b.axisDeg - bearing) < .1);
    if (matches.length !== 1) continue;
    const b = matches[0], end = Math.abs(turn) === 90, w = end ? b.width : b.length;
    const az = b.axisDeg + turn;
    const [e, n] = frameToMap({ e: b.x, n: b.y, az }, 0, (end ? b.length : b.width) / 2);
    const h = b.eave - .05, floor = b.floorGround ?? b.ground;
    if (!Number.isFinite(h + floor + sea + exag) || h < 2.5) continue;
    if (eave!==undefined && Math.abs(b.eave-eave)>.08) continue;
    if ((name === 'centre' && Math.abs(h - 7.27) > .12) ||
        (name === 'brick' && Math.abs(h - 10.39) > .12) ||
        (name === 'portico' && Math.abs(h - 3.18) > .12) ||
        (name === 'greenCross' && Math.abs(h - 5.3) > .12)) continue;
    observe?.(b);
    k.atFloor({ e, n, az }, sea + (floor - sea) * exag);
    drawn.push(name);
    if (name==='fireHall') {
      // Four glazed overhead doors and a separate entrance on Hiram.
      // Keep the piers between doors visible from the end of the block.
      const brick=0x6d5145, ivory=0xe6e4da, steel=0xa7a6a0, dark=0x292525;
      skin(w,h,brick);
      panel(-2.61,3.53,21.13,4.77,.121,ivory);
      panel(0,h-.24,w,.24,.165,steel);
      panel(-2.61,3.53,21.3,.13,.151,steel);
      for(const x of [-10.52,-5.28,-.04,5.2]){
        panel(x,.01,4.84,3.49,.135,dark);
        panel(x,.05,4.57,3.35,.151,ivory);
        panel(x,.91,4.46,2.39,.164,0x394449);
        for(const u of [-1.11,0,1.11])panel(x+u,.91,.087,2.39,.181,steel);
        for(const y of [1.49,2.08,2.67])panel(x,y,4.51,.078,.192,steel);
        if(!k.low){
          for(const y of [.45,.86])panel(x,y,4.55,.046,.186,steel);
          panel(x,2.11,4.42,.55,.17,0x627477);
        }
        for(const u of [-1.81,-.63,.63,1.81]) {
          panel(x+u,5.53,1.02,1.61,.151,glass);
          panel(x+u,6.17,1.06,.06,.176,ivory);
          if(!k.low)panel(x+u,6.23,1.02,.89,.168,0x7c8993);
        }
      }
      lettering('PORT HAWKESBURY FIRE DEPT',15.78,.5,.082,points=>
        k.facet(points.map(([u,y])=>v(-2.63+u,4.24+y,.182)),0x953b35));
      panel(10.77,3.46,4.11,4.86,.127,ivory);
      light(10.77,3.76,1.91,5.09);
      panel(10.77,.02,4.07,2.96,.134,dark);
      entrance(10.77,2.18);
      panel(10.77,2.87,4.88,.62,.271,ivory);
      for(const x of [8.66,12.89])panel(x,0,.17,2.89,.233,steel);
      if(!k.low)for(const x of [-13.77,8.31,13.35])panel(x,0,.133,h-.24,.171,0xbdbeba);
    } else if(name==='whiteFlats' || name==='greyFlats') {
      const greyBlock=name==='greyFlats', finish=greyBlock?0x909496:0xe3e4e0;
      skin(w,h,finish);
      panel(0,h-.16,w,.16,.173,pale);
      for(const row of [0,1,2]) {
        const y=.46+row*2.53;
        for(const x of [-w*.38,w*.38])light(x,y,greyBlock?1.34:2.18,y+1.25);
        for(const x of [-w*.175,w*.175]){
          light(x,y,2.25,y+1.64);
          if(greyBlock && row){
            panel(x,y-.27,3.48,.17,.28,ink);
            panel(x,y+.69,3.48,.094,.29,ink);
            for(let j=-2;j<=2;j++)panel(x+j*.78,y-.22,.061,.94,.305,ink);
          }
        }
      }
      entrance(0,1.46);
      panel(0,2.28,3.51,.14,.22,pale);
      k.facet([v(-1.87,2.42,.221),v(1.87,2.42,.221),v(0,3.05,.221)],grey);
    } else if(name==='nearPair' || name==='farPair') {
      skin(w,h,0xeadfce);
      panel(0,.01,w,2.74,.124,0x77564b);
      for(const side of [-1,1]){
        entrance(side*5.82);
        light(side*2.22,.86,2.81,2.1);
        light(side*2.22,3.52,2.81,4.81);
        light(side*5.82,3.52,1.34,4.81);
      }
    } else if(name==='pillars') {
      skin(w,h,pale);
      for(const side of [-1,1]){
        for(const x of [4.61,7.08]){
          light(side*x,.52,1.54,1.68,grey);
          light(side*x,3.31,1.54,4.75,grey);
        }
        for(const x of [2.94,8.66])panel(side*x,0,.19,h,.235,0xf9f8f4);
      }
      entrance(0,1.36);
      light(0,3.61,1.39,4.67);
    } else if (name === 'courthouse') {
      // The lobby is five metres left of the centre of the cream facade.
      const stone=0xe6e3d6, blue=0x345785, window=0x537898, reflection=0x84abc4;
      skin(w,h,stone);
      panel(0,h-.18,w,.18,.122,blue);
      panel(-5.24,0,18.44,h+.83,.142,0xeae7da);
      panel(-5.24,h+.66,18.46,.17,.157,blue);
      panel(-5.24,.02,7.74,8.79,.165,0x314652);
      panel(-5.24,.17,7.34,8.43,.172,window);
      for (let i=-2;i<=2;i++) {
        const x=-5.24+i*1.45;
        panel(x,3.24,1.32,2.5,.177,i%2===0?reflection:0x658ba9);
        panel(x+.7,.17,.079,8.43,.193,blue);
      }
      for (const y of [3.08,5.74]) panel(-5.24,y,7.45,.125,.195,blue);
      for(const side of [-1,1]) {
        for (const x of [10.2,13.02]) {
          const centre=-5.24+side*x;
          panel(centre,.89,2.04,7.02,.169,window);
          panel(centre,3.58,2.04,2.27,.179,reflection);
          panel(centre,.89,.075,7.02,.19,blue);
        }
      }
      for(const x of [11.46,16.37,21.28]) {
        panel(x,1.17,4.18,2.42,.139,blue);
        panel(x,1.25,3.99,2.18,.148,reflection);
        panel(x,2.39,4.16,.093,.163,blue);
        for(const u of [-1,1]) {
          panel(x+u*.72,1.19,.069,2.32,.162,blue);
          panel(x+u*1.32,5.62,1.18,1.57,.148,window);
        }
      }
      lettering('COURTHOUSE',5.94,.66,.069,points=>
        k.facet(points.map(([x,y])=>v(-5.24+x,9.57+y,.2)),0x878986));
      // Blue vestibule framing and a glazed triangular canopy.
      panel(-5.24,0,5.02,3.99,.222,blue);
      panel(-5.24,.07,4.74,3.69,.236,window);
      panel(-5.24,.04,2.49,2.41,.251,pale);
      for (const x of [-5.82,-4.66]) panel(x,.22,1.03,2.09,.26,0x304e5e);
      k.facet([v(-7.88,3.86,.28),v(-2.6,3.86,.28),v(-5.24,5.09,.28)],blue);
      k.facet([v(-7.34,3.99,.29),v(-3.14,3.99,.29),v(-5.24,4.86,.29)],reflection);
    } else if (name === 'cafe') {
      // Two raised stone bays flank the striped awnings. The shop name
      // uses simple red strokes drawn here like the other raised letters.
      skin(w,h,0x6d5141);
      for (const [x, span, height] of [[-8.12,8.46,5.55],[2.21,4.16,5.23]]) {
        panel(x,0,span,height,.133,0xa59080);
        panel(x,height-.12,span+.13,.14,.166,0x54423a);
        panel(x,3.11,span-.38,.155,.197,pale);
      }
      entrance(-10.66,1.42);
      for (const [x, span] of [[-8.24,2.52],[-5.61,2.21],[-1.8,3.12],[2.22,3.36]]) {
        panel(x,.38,span,2.52,.153,pale);
        panel(x,.48,span-.16,2.31,.17,glass);
        panel(x,2.03,span,.087,.189,pale);
        for (const side of [-1,1]) panel(x+side*span/6,.48,.069,2.31,.193,pale);
      }
      for (const x of [-1.81,2.21]) {
        panel(x,2.73,3.82,.77,.21,0x392f30);
        for (let i=-2;i<=2;i++) panel(x+i*.749,2.73,.36,.77,.226,0xb53a35);
      }
      lettering('TIM HORTONS',6.91,.83,.117,points=>
        k.facet(points.map(([x,y])=>v(-8.12+x,3.89+y,.193)),0xb72f2e));
    } else if (name === 'brownOffice') {
      skin(w,h,0x504d4c);
      panel(0,h-.18,w,.18,.14,0xe7e6df);
      panel(.18,.05,1.29,2.36,.147,pale);
      panel(.18,.15,1.08,2.18,.166,ink);
      panel(.18,.81,.77,1.32,.184,glass);
      for (const x of [-5.5,-2.32,2.23,5.15]) {
        panel(x,.93,1.49,1.49,.13,pale);
        panel(x,1.02,1.33,1.3,.17,glass);
      }
      panel(-3.92,1.41,1.46,.65,.18,0x2e3033);
    } else if (name === 'meetingHall') {
      skin(w,h,0xaa906e);
      panel(0,.12,w*.56,h-.25,.14,ink);
      for (let i=-5;i<=5;i++) {
        panel(i*1.39,3.23,1.28,2.59,.18,pale);
        panel(i*1.39,3.32,1.1,2.4,.2,glass);
      }
      entrance(-3.16,1.92);
      panel(.52,2.63,w*.51,.27,.25,ink);
    } else if (name === 'blueHouse') {
      skin(w,h,0x6585a0);
      panel(2.41,.01,3.31,h-.12,.139,0xe4e7db);
      entrance(2.28);
      light(-1.46,1.08,1.38,2.07);
      panel(2.4,h-.19,3.48,.19,.26,pale);
    } else if (name.startsWith('paired')) {
      // Keep the timber decks on the rear. The two street doors sit
      // beneath a common roof between matching window bays.
      skin(w,h,name==='pairedThree'?0x9a9ea1:0x89898d);
      panel(0,.05,w,1.35,.128,0x716a63);
      panel(0,.06,4.45,h-.08,.136,0x63676b);
      for (const s of [-1,1]) {
        const u = s*w*.31;
        panel(u,.3,1.74,.81,.152,pale);
        panel(u,.4,1.54,.61,.178,glass);
        panel(u,1.91,2.46,1.91,.154,pale);
        panel(u,2.03,2.16,1.66,.175,glass);
        if (!k.low) panel(u,2.03,.055,1.65,.205,pale);
        panel(s*.96,.12,1.37,2.17,.177,0xf0eee7);
        panel(s*1.32,.33,.24,1.72,.19,ink);
      }
      panel(0,2.29,4.5,.16,.232,pale);
      k.facet([v(-2.42,h-.09,.14),v(2.42,h-.09,.14),v(0,h+1.06,.14)],0x89898c);
    } else if (name==='balconies') {
      skin(w,h,0xb09c78);
      entrance(0,1.45);
      for (const side of [-1,1]) {
        const u = side*4.56;
        panel(u-2,.04,.12,h-.18,.25,ink);
        panel(u+2,.04,.12,h-.18,.25,ink);
        for (let j=0;j<3;j++) {
          const level=.08+j*2.68;
          panel(side*10.02,level+.84,1.18,1.36,.15,glass);
          panel(u,level+.23,3.27,2.06,.143,glass);
          panel(u,level,4.14,.16,.28,0x615a51);
          panel(u,level+.96,4.1,.088,.282,ink);
          if (!k.low) for(const i of [-1,0,1])panel(u+i,level+.13,.073,.86,.283,ink);
        }
      }
    } else if (name==='blueOffice') {
      skin(w,h,0x53678b);
      panel(-4.72,.08,9.41,2.55,.134,glass);
      for (const x of [-9,-6.19,-3.38,-.56]) panel(x,.06,.17,2.7,.243,pale);
      panel(-4.72,2.64,10.11,.37,.253,pale);
      for (const x of [-7.1,-4.6,-2.1]) panel(x,3.43,1.32,1.34,.156,glass);
      for (const x of [1.68,4.67,7.65]) {
        panel(x,1.12,1.89,1.5,.157,pale);
        panel(x,1.21,1.71,1.32,.188,glass);
      }
      k.facet([v(-7.35,2.99,.251),v(-2.11,2.99,.251),v(-4.72,4.03,.251)],pale);
    } else if (name === 'greenCross') {
      // The long side faces the side road. The cross is on the end wall.
      skin(w, h, 0xf1f1ed);
      panel(-.46, 1.43, .29, 3.86, .198, 0x466847);
      panel(-.46, 3.83, 2.48, .31, .198, 0x466847);
      panel(-1.86, .23, 1.1, .86, .195, 0xb8b7b1);
      if (!k.low) {
        panel(-1.86, .34, .68, .59, .215, 0x767c79);
        panel(-.86, .42, .056, 1.73, .151, 0x888c8a);
        panel(.23, .93, 1.17, .38, .165, pale);
      }
    } else if (name === 'centre') {
      skin(w, h, 0xae9571);
      panel(0, h - .23, w, .23, .147, 0x406b66);
      for (const side of [-1, 1]) for (const u of [4.59, 8.18, 11.76]) {
        panel(side * u, .04, 1.17, h - .28, .132, 0x574d46);
        for (const y of [.99, 4.19]) light(side * u, y, .92, y + 1.79, grey);
      }
      entrance(0, 2.72);
      for (const u of [-1.85, 1.85]) light(u, .14, .71, 2.2);
      panel(0, 2.27, 6.24, .53, .28, 0x414450);
      panel(0, 3.18, 4.23, 3.94, .16, 0x414450);
      panel(0, 3.77, 2.39, .105, .198, pale);
      panel(0, 4.05, 3.07, .132, .198, pale);
    } else if (name === 'brick') {
      // Basement lights sit just above the lawn. The narrow glazed stair
      // and the two white uprights run all the way up to the flat roof.
      skin(w, h, 0x795348);
      panel(0, h - .18, w + .23, .18, .132, pale);
      panel(0, 0, 2.28, h - .18, .136, 0x252632);
      for (const side of [-1, 1]) {
        for (const [u, span] of [[2.03, .88], [5.54, 2.36]]) {
          panel(side * u, 0, span, h - .18, .132, 0xd9d7d2);
          for (const y of [.34, 2.74, 5.58, 8.39]) {
            const height = y < 1 ? .69 : 1.22;
            panel(side * u, y, span - .18, height, .168, glass);
            if (!k.low && span > 1) panel(side * u, y, .066, height, .203, pale);
          }
        }
        light(side * 11.27, .28, .86, 1.02);
      }
      for (let j = 0; j < 6; j++) panel(-.925 + .37 * j, 2.56, .21, h - 3.2, .162, glass);
      entrance(0, 1.74);
      panel(0, 2.23, 2.78, .23, .268, grey);
    } else if (name === 'portico') {
      skin(w, h, 0xe3decd);
      for (const u of [-9.45, -4.5, 3.94, 5.62, 7.3]) light(u, .9, 1.45, 2.14);
      entrance(-1.08, 1.28);
      light(.67, .83, 1.15, 2.12);
      for (const u of [-2.44, 1.87]) panel(u, .01, .2, 2.6, .26, pale);
      const apex = v(-.29, h + .62, .27);
      k.facet([v(-2.86, 2.58, .27), v(2.28, 2.58, .27), apex], pale);
      panel(-.29, 2.82, .5, .44, .289, 0x517486);
    } else if (name === 'office') {
      // Two rows of windows in tall dark bays. The recessed entry occupies the third bay.
      skin(w, h, 0xc7ab80);
      for (let i = 0; i < 9; i++) {
        const u = (i - 4) * 2.96;
        panel(u, 0, 1.32, h, .128, 0x393533);
        light(u, 4.27, 1.09, 6.42, ink);
        if (i !== 2) light(u, 1.16, 1.09, 2.88, ink);
        else { entrance(u, 1.75); panel(u, 2.4, 3.18, .42, .245, ink); }
      }
      for (const u of [-9.1, 2.25, 7.42]) panel(u, 3.1, 3.56, .58, .195, u < 0 ? pale : ink);
      panel(0, h - .56, w + .25, .56, .26, 0x444546);
      if (!k.low) for (let j = 0; j < 42; j++) panel(-13 + .63 * j, h - .55 + (j % 3) * .16, .49, .123, .29, j % 4 ? 0x61625f : 0x949490);
    } else if (name === 'sandwich') {
      skin(w, h, 0x795f4e);
      panel(0, .04, w * .84, h - .25, .125, ink);
      entrance(.35, 1.64);
      for (const u of [-3.21, -1.38, 2.13, 3.92]) light(u, .32, 1.54, 2.26, ink);
      panel(0, h - .29, w + .3, .28, .24, 0x285444);
    } else if (name === 'pizza') {
      skin(w, h, 0x383e47);
      for (const u of [-6.5, -3.64, -.78, 4.26, 7.12]) light(u, .41, 2.52, 2.37);
      entrance(1.74, 1.72);
      panel(0, 2.57, w + .12, .14, .27, pale);
      panel(0, 2.71, w + .12, 1.68, .265, 0x565963);
      panel(0, 2.73, 6.8, .18, .305, red);
      panel(0, 4.39, w + .22, .09, .277, grey);
    } else if (name === 'sunroom') {
      skin(w, h, 0x8a7965);
      const step = (w - .6) / 10;
      for (let i = 0; i < 10; i++) light((i - 4.5) * step, .33, step - .13, 2.22);
      panel(0, 2.45, w + .18, .54, .24, red);
      panel(0, 2.26, w + .27, .17, .265, pale);
      if (!k.low) for (let i = 0; i < 3; i++) panel(0, 2.6 + i * .14, w, .026, .28, 0x773831);
    } else if (name === 'chapel') {
      skin(w, h, pale);
      entrance(0, 1.87);
      panel(0, 2.43, 2.8, .16, .24, grey);
      panel(0, 2.81, .17, 1.96, .15, ink);
      panel(0, 4.03, 1.25, .16, .18, ink);
      for (const side of [-1, 1]) panel(side * 2.9, .35, .16, 1.7, .145, 0xbcbfb7);
    } else if (name === 'hall') {
      skin(w, h, pale);
      panel(-9, .06, 4.15, 3.39, .14, 0x959999);
      if (!k.low) for (let i = 1; i < 9; i++) panel(-9, i * .38, 4.15, .036, .175, grey);
      entrance(-5.6);
      for (const u of [-2, 1.1, 4.19]) light(u, 1.3, 2.03, 2.48);
      panel(8.5, 2.07, 4.27, .83, .18, 0xc6cac5);
    } else if (name === 'clinic') {
      skin(w, h, 0xa9957e);
      entrance(0, 1.55);
      for (const u of [-7.12, -4.5, 0, 4.5, 7.12]) {
        light(u, 2.78, u === 0 ? 2.46 : 1.56, 4.05);
        if (u !== 0) light(u, .5, 1.56, 1.67);
      }
    } else if (name === 'workshop') {
      skin(w, h, 0x536c83);
      entrance(-4.4); entrance(.63);
      for (const u of [-3.34, -.53, 2.15]) light(u, 2.72, 1.63, 3.45);
      panel(-1.36, h - .16, 11.8, .16, .24, pale);
    } else {
      skin(w, h, 0xc5b49f);
      entrance(-1.45, 1.73);
      for (const u of [-7.79, -4.91, 1.47, 4.31, 7.34]) light(u, .95, 2.22, 2.22, ink);
      panel(0, 2.61, w, .46, .23, pale);
    }
  }
  return drawn;
}
