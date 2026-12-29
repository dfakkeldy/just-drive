import type { ThroughLanes } from './through-lanes';
import type { Point, Side } from './hawkesbury-survey';

type Project = (station: number, offset: number) => Point;
type Band = (a: number, b: number, left: number, right: number, colour: 'white' | 'yellow',
  lift: number, project: Project) => void;
type Arrow = (m: number, offset: number, direction: Side, turn: Side | 0) => void;
type Run = [station: number, offset: number];

/** The centre of each turn lane moves independently of the mapped road axis. */
function markings(point: Project, band: Band) {
  function trace(path: Run[], broken = false, colour: 'white' | 'yellow' = 'white') {
    const first = path[0][0];
    for (let i=1; i<path.length; i++) {
      const [a, u] = path[i-1], [b, v] = path[i];
      const project = (m: number, x: number) => point(m, x + u + (v-u)*(m-a)/(b-a));
      if (!broken) band(a,b,-.067,.067,colour,0,project);
      else for (let m=first+Math.floor((a-first)/9)*9; m<b; m+=9) {
        if (m+3>a) band(Math.max(a,m), Math.min(b,m+3), -.064, .064, colour, 0, project);
      }
    }
  }
  function island(edges: [station: number, left: number, right: number][]) {
    trace(edges.map(([m,l]) => [m,l]), false, 'yellow');
    trace(edges.map(([m,,r]) => [m,r]), false, 'yellow');
    let i=1;
    for (let m=edges[0][0]+3; m<edges.at(-1)![0]-2; m+=6.1) {
      while (m>edges[i][0]) i++;
      const [a,l,r]=edges[i-1], [b,u,v]=edges[i], t=(m-a)/(b-a);
      const from=l+(u-l)*t, to=r+(v-r)*t;
      if (to-from<.28) continue;
      band(m-.35,m+.35,from,to,'yellow',0,(s,x) => point(s+.69*(x-(from+to)/2),x));
    }
  }
  return { trace, island };
}

// The western section meets the start of Reeves. Blend the last
// two-lane samples into the surveyed four lanes outside the town.
const westCentre: Run[] = [[1532.529,0],[1563.529,.46],[1596.529,.69],
  [1611.529,.7],[1644.529,.68],[1680.529,.7],[1695.529,1.04],[1721.529,1.49],[1736.529,1.71],[1758.529,1.46],
  [1776.529,1.08],[1794,.95],[1814,.65],[1833,.16],[1851,-.34],[1870,-.51],
  [1884,-.43],[1904,.24],[1937,.33],[1976,.38],[1996,.45],[2018,.65],[2030.16,.72]];

export function westernTrunk(point:Project,band:Band) {
  const {trace}=markings(point,band);
  for(const side of [-1,1]) {
    trace(westCentre.map(([m,x])=>[m,x+side*.115]),false,'yellow');
    const shoulder:Run[]=westCentre.map(([m,x])=>[m,x+side*(m<1540 ? 3.12 : m<1570 ? 5.28 : 7.31)]);
    // Leave an opening on the inland side at Charles MacLean.
    trace(side===-1 ? shoulder.slice(0,-1) : shoulder);
    trace(westCentre.slice(2).map(([m,x])=>[m,x+side*3.67]),true);
  }
}

export function westernLanes(length:number,forward:boolean):ThroughLanes {
  const lanes=westCentre.map(([m,x],i)=>[i===westCentre.length-1 ? length : m,1.75+x,1.75-x] as const);
  return forward ? lanes : lanes.reverse().map(([m,a,b])=>[length-m,b,a]);
}

export function trunkFour(point: Project, band: Band, arrow: Arrow) {
  const { trace, island } = markings(point,band);
  // From the Reeves slip road past the equipment yards to MacInnis.
  trace([[34,-6.44],[100,-7.31],[178,-8.19],[295,-8.54],[418,-7.85],[548,-7.36],[650,-8.41],[743,-9.29],[818,-9.58],[903,-8.21],[1029,-8.68]]);
  trace([[8,9.48],[63,8.51],[127,7.56],[223,6.53]]);
  trace([[248,6.48],[315,6.45],[462,7.37],[548,7.81],[646,6.54],[696,6.48],[757,5.28],[775,5.28]]);
  trace([[796,5.27],[905,6.77],[944,6.24]]);
  trace([[966,6.21],[1064,6.32]]);
  trace([[11.32,-2.36],[64,-2.97]]);
  trace([[64,-2.97],[195,-4.53],[320,-4.84],[432,-4.02],[543,-3.71],[621,-4.68],[690,-4.72],[748,-5.86],[860,-5.14]],true);
  trace([[10,5.03],[62,4.5]]);
  trace([[62,4.5],[153,3.34],[219,2.84]],true);
  trace([[249,2.81],[329,2.62],[463,3.51],[541,3.88],[628,2.89],[691,2.78],[763,1.47]],true);
  trace([[797,1.54],[906,2.86],[943,2.16],[1044,2.48]],true);
  for (const [m,x] of [[18,-.45],[41,-.69],[63,-1.02],[91,-1.64],[119,-2.01]]) arrow(m,x,-1,0);
  // The single downhill lane skirts a yellow island. Its eastern tip
  // opens into the turn pocket for Tamarac.
  island([[861,-1.94,-1.72],[875,-2.63,-1.37],[907,-4.87,-.76],[927,-5.18,-.9],
    [957,-5.13,-2.62],[989,-4.9,-4.02],[1002,-4.87,-4.65]]);
  trace([[998,-.96],[1034,-1.06],[1063.65,-1.13]],true);
  trace([[1044,2.48],[1063.65,2.54]]);
  for (const m of [1018.6,1058.5]) arrow(m,-3,1,-1);
  arrow(1058, .68, 1, 0);
  // East of the lights. The westbound turn pocket ends at the first
  // hatch. A separate turning lane faces the service entrances.
  trace([[1104,-8.79],[1202,-8.22],[1342,-7.81],[1456,-7.36],[1614,-7.49],[1704,-8.93],[1779,-8.59]]);
  trace([[1103,6.07],[1180,6.59],[1235,6.57],[1347,6.45]]);
  trace([[1377,6.44],[1474,7.46],[1622,6.42],[1731,5.53]]);
  trace([[1104,-5.08],[1163,-4.74]],true);
  trace([[1103.6,2.7],[1262,3.09],[1372,3.04],[1416,2.69],[1510,4.13],[1622,3.43],[1704,1.99],[1779,2.11]],true);
  for (const m of [1106,1131,1160]) arrow(m,-2.92,-1,-1);
  island([[1165,-.95,-.73],[1194,-2.1,-.66],[1229,-4.1,-.6],[1278,-4.26,-.66],[1280,-4.2,-.71]]);
  trace([[1280,-4.3],[1375,-4.31],[1416,-4.74]],true);
  for (const m of [1296,1319,1347,1378,1409]) arrow(m,-2.61,-1,-1);
  island([[1416,-1.15,-.93],[1445,-1.91,-.52],[1479,-3.04,.27],[1508,-3.32,.61],
    [1553,-2.32,.47],[1591,-1.2,.14],[1629,-.78,-.56]]);
  trace([[1641,-4.1],[1704,-5.2],[1779,-4.84]],true);
  // Blend back into the unmodified road beyond the exit ramp.
  trace([[1779,-1.71],[1884,0]],false,'yellow');
  trace([[1779,-8.59],[1884,-3.29]]);
  trace([[1780,5.79],[1884,3.29]]);
}

// The land line begins south of the town boundary. All distances in this
// drawing follow the road from the southern edge of the surveyed stretch.
export function oneOhFour(point: Project, band: Band) {
  const from = 2600.65;
  const { trace } = markings((s,x) => point(s+from,x), (a,b,l,r,c,y,project) =>
    band(a+from,b+from,l,r,c,y,(s,x) => project(s-from,x)));
  trace([[-43,0],[0,-1.69]], false, 'yellow');
  trace([[-43,-3.39],[0,-5.23],[75,-5.27],[158,-4.81],[252,-3.53],[318,-5.53],[370,-5.83],
    [492,-4.09],[681,-3.77],[742,-3.81],[780,-5.32],[813,-6.53],[851,-8.68]]);
  trace([[-43,3.39],[0,2.08],[95,2.03],[193,3.09],[256,3.93],[318,1.94],[363,1.67],[492,3.19],
    [690,3.53],[872,3.46],[936,3.63],[990,3.22],[1075,4.04],[1146,3.65],[1191,3.38]]);
  for (let s=744; s<858; s+=6.08) band(s+from,s+from+3,-3.81,-3.64,'white',0,point);
  trace([[859,-3.77],[910,-3.75],[966,-4.31],[1012,-4.08],[1078,-3.41],[1146,-3.93],[1191,-3.36]]);
  trace([[1146,-.27],[1191,0]], false, 'yellow');
}

export function exitRamp(point: Project, band: Band) {
  const { trace } = markings(point,band);
  // Yellow follows the inside shoulder. It becomes a white merge line
  // where the grass separating the ramp from the through road ends.
  trace([[8,-8.45],[13,-7.21],[20,-5.91],[32,-4.97],[55,-4.46],[94,-2.38],[133,-1.63],
    [171,-2.22],[211,-3.94],[254,-4.37],[309,-4.3],[342,-4.92],[401,-4.2],[465,-2.78],
    [513,-2.48],[564,-3.31],[605,-3.04]],false,'yellow');
  trace([[605,-3.04],[638,-2.46],[655,-2.07],[672,-.52]]);
  trace([[9,9.42],[15,4.74],[21,2.47],[31,.81],[57,1.54],[96,3.56],[133,4.58],[171,3.98],[212,1.87],
    [254,1.42],[318,1.19],[365,.65],[398,1.19],[463,3.05],[504,3.31],[554,2.24],[614,2.18],[640,2.82],
    [667,4.33],[686,6.42]]);
}

// The broad shoulder narrows into the crossing at Queen. From there the
// inner lane turns onto Reeves and the outer one continues to Trunk 4.
export function industrialApproach(point: Project, band: Band, arrow: Arrow, fromBridge=false) {
  const { trace } = markings(point,band);
  if (!fromBridge) trace([[48,-3.12],[108,-7.8],[127,-7.69]]);
  else trace([[108,-7.8],[127,-7.69]]);
  trace([[154,-7.65],[222,-8.76],[291,-8.29],[338,-8.6],[385,-7.62],[448,-8.26],[483,-8.17]]);
  trace(fromBridge ? [[108,7.04],[127,7.19]] : [[48,3.11],[108,7.04],[127,7.19]]);
  trace([[158,7.06],[229,6.24],[273,6.32],[334,6.38],[386,7.13],[424,6.87],[484,6.78]]);
  trace([[117,-4],[134,-3.92]],true);
  trace([[154,-4.09],[229,-5.11],[321,-4.78],[392,-4.23],[482,-4.41]],true);
  trace([[117,3.15],[134,3.36]],true);
  trace([[154,3.25],[226,2.41],[314,2.53],[392,3.41],[479,3.02]],true);
  trace([[506,-7.9],[553,-7.12],[593,-6.87],[635,-6.34]]);
  trace([[505,6.97],[552,7.39],[592,8.27],[663.95,9.08]]);
  trace([[505,-4.25],[580,-3.25],[600,-3.25]],true);
  trace([[600,-3.25],[664,-2.31]]);
  trace([[505,3.38],[555,3.85],[611,4.62]],true);
  trace([[611,4.62],[663.95,5.11]]);
  for (const [s,turn,through] of [[591.6,2.18,6.25],[613.4,2.49,6.6],[637.42,2.98,6.87],[659,3.09,7.11]]) {
    arrow(s,turn,1,-1);
    arrow(s,through,1,0);
  }
}

// Lane centres for through traffic. Offsets are positive on the driver's
// right. At the mall the westbound lane bends around the end of each
// island while the other direction stays beside the turning pocket.
const trunkLanes: ThroughLanes = [
  [0,6.76,.51], [11,7.1,.58], [58,6.54,1.06], [72,6.25,1.36],
  [126,1.72,1.97], [221,.86,2.85],
  [315,.74,2.95], [429,1.55,2.21], [548,1.83,1.84], [631,.92,2.88], [696,.81,2.94],
  [758,-.29,4.1], [818,-.29,4.04], [859,.16,4.19], [885,.81,5.91], [907,1.06,6.69],
  [944,.66,6.94], [1000,.66,6.76], [1064,.65,6.76], [1103,.92,6.8], [1164,1.16,6.58],
  [1229,1.36,6.21], [1281,1.21,6.12], [1397,.92,6.17], [1445,1.59,5.42], [1508,2.35,5.45],
  [1570,2.09,4.91], [1629,1.44,4.08], [1672,.43,3.31], [1779,.19,3.56], [1884,1.65,1.65],
];
const bypassLanes: ThroughLanes = [
  [2557.65,1.65,1.65], [2600.65,.17,3.46], [2701,.11,3.55], [2785,1.23,2.44],
  [2855,2.12,1.55], [2920,.31,3.34], [2976,-.24,3.91], [3092,1.34,2.32],
  [3290,1.55,2.1], [3470,1.6,2.07], [3534,1.46,2.19], [3590,1.17,2.49],
  [3675,2.02,1.64], [3746,1.57,2.1], [3791.65,1.65,1.65],
];
const industrialLanes: ThroughLanes = [
  [0,1.65,1.65], [109,1.5,2.21], [225,.66,3.13], [315,.82,2.92], [386,1.42,2.16],
  [487,1.25,2.37], [523,1.56,1.92], [535,1.71,1.87], [581,6.13,1.44],
  [591.6,6.25,1.45], [613.4,6.6,1.21], [637.42,6.87,.89], [659,7.11,.66],
  [665,7.02,.58], [677.64,6.76,.51],
];
// Traffic turning left from Reeves enters the inside lane. A tour coming
// straight from Industrial Park continues in the outside lane instead.
const turnFromTown: ThroughLanes = [
  [0,1.65,1.65], [11,3.18,.58], [58,2.62,1.06], [110,1.83,1.88], [126,1.72,1.97],
];
export function throughLanes(name: string, length: number, forward: boolean, turn = false): ThroughLanes | undefined {
  if (turn && name!=='Highway 4') return;
  const lanes = turn ? turnFromTown : name==='Highway 4' ? trunkLanes : name==='Highway 104' ? bypassLanes :
    name==='Industrial Park Road' ? industrialLanes : undefined;
  return lanes && !forward ? [...lanes].reverse().map(([m,a,b]) => [length-m,b,a] as const) : lanes;
}
