import type { Point, Side } from './hawkesbury-survey';
import type { ThroughLanes, SideJunction } from './through-lanes';

type Band = (a: number, b: number, left: number, right: number, colour: 'white' | 'yellow',
  lift: number, project: (m: number, offset: number) => Point) => void;
type Arrow = (station: number, offset: number, travel: Side, turn: Side | 0, through?: boolean) => void;
type Stripe = [metres: number, offset: number][];

// At the pond the two inside lanes alternate between striped islands
// and left turns. Positive offsets face town, negative offsets face the causeway.
export function northMarkings(point: (m: number, right: number) => Point, band: Band, arrow: Arrow) {
  function line(a: number, b: number, from: number, to: number, colour: 'yellow' | 'white', width = .125) {
    band(a, b, -width/2, width/2, colour, 0, (m, off) => point(m, off + from + (m-a)*(to-from)/(b-a)));
  }
  function stripe(path: Stripe, dash = false) {
    const base = path[0][0];
    for (let i=1; i<path.length; i++) {
      const [a, x] = path[i-1], [b, y] = path[i];
      if (!dash) { line(a,b,x,y,'white'); continue; }
      const offset = (s: number) => x+(s-a)*(y-x)/(b-a);
      for (let m=base + 9*Math.floor((a-base)/9); m<b; m+=9) {
        const start=Math.max(a,m), end=Math.min(b,m+3);
        if (end>start) line(start,end,offset(start),offset(end),'white');
      }
    }
  }

  // Shoulders. Leave the mouths open at the four junctions.
  stripe([[663,-7.96],[770,-7.82],[853,-7.73],[906,-7.46]]);
  stripe([[932,-7.32],[1002,-7.42],[1106,-7.44],[1240,-7.2],[1333,-6.73]]);
  stripe([[1356,-6.37],[1416,-6.85],[1475,-7.38],[1536,-7.27]]);
  stripe([[663,8.71],[733,7.25],[812,6.34],[905,6.18]]);
  stripe([[932,6.28],[1040,6.77],[1177,6.48],[1283,6.94],[1366,7.91]]);
  stripe([[1389,7.94],[1424,7.67],[1498,6.86]]);
  stripe([[1520,7.02],[1536,7.27]]);

  // The third column is the opposite edge of the yellow island.
  const yellow = [
    [663,.51,.77],[698,-.16,.10],[731,-.74,1.86],[777,-1.16,2.05],
    [825,-1.36,1.96],[838,-1.42,1.98],
    [838,-1.42,-1.16],[905,-1.54,-1.28],
    [932,2.52,2.78],[996,2.94,3.2],[1057,3.07,3.33],[1096,3.02,3.28],
    [1129,-.42,-.16],[1145,-.51,2.87],[1196,-.48,2.99],[1217,-.40,3.02],
    [1217,-.40,-.14],[1283,-.3,-.04],[1332,.16,.42],
    [1356,.68,4.04],[1388,.48,3.43],[1425,.23,.52],[1460,-.23,.03],
    [1496,-.28,-.02],[1520,-.13,.13],[1536,-.13,.13],
  ];
  for (let i=1; i<yellow.length; i++) {
    const [a,l,r]=yellow[i-1], [b,x,y]=yellow[i];
    if (a===b || b===932 || b===1356 || b===1520) continue;
    line(a,b,l,x,'yellow');
    line(a,b,r,y,'yellow');
  }
  function offsets(m: number) {
    const i=yellow.findIndex(([s])=>s>=m);
    const [a,l,r]=yellow[i-1], [b,x,y]=yellow[i];
    return [l+(x-l)*(m-a)/(b-a),r+(y-r)*(m-a)/(b-a)];
  }
  for (const [a,b] of [[714,833],[1137,1214],[1357,1411]]) {
    for (let m=a; m<b; m+=7.6) {
      const l=offsets(m), r=offsets(m+1.84);
      line(m,m+1.84,l[0]+.1,r[1]-.1,'yellow',.44);
    }
  }

  // Continuous separators beside short turn pockets. The lane from the
  // causeway becomes a shared straight and right turn at the bridge.
  stripe([[663,-3.5],[750,-4.08],[840,-4.57],[906,-4.50]],true);
  stripe([[663,3.55],[695,3.55]]);
  stripe([[838,1.98],[874,1.99]],true);
  stripe([[874,1.99],[905,1.97]]);
  stripe([[932,-4.23],[1030,-3.95],[1130,-3.84],[1250,-3.76],[1335,-3.27]],true);
  stripe([[932,-.82],[971,-.64]]);
  stripe([[971,-.64],[1057,-.44],[1096,-.42]],true);
  stripe([[1217,3.02],[1281,3.2]],true);
  stripe([[1281,3.2],[1332,3.6]]);
  stripe([[1356,-2.85],[1435,-3.33],[1536,-3.62]],true);
  stripe([[1395,3.98],[1456,3.46]],true);
  stripe([[1456,3.46],[1497,3.36]]);
  stripe([[1520,3.5],[1536,3.62]],true);

  for (const m of [846,867,888]) arrow(m,.37,1,-1);
  for (const m of [941,963,989]) arrow(m,1.04,-1,-1);
  for (const m of [1241,1281,1312]) arrow(m,m===1312 ? 1.8 : 1.57,1,-1);
  for (const [m,x] of [[1404,5.88],[1453,5.35],[1473,5.13]]) arrow(m,x,1,1,true);
}

// Pick the through lanes on each side of the changing divider. Return
// to the inside lane before the approach to the next bridge.
export function northLanes(length: number, forward: boolean): ThroughLanes {
  const lanes: ThroughLanes = [
    [0,2.47,1.03],[234,2.47,1.03],[410,2.3,1.2],[559,1.8,1.8],[626,5.68,1.8],[692,5.86,1.84],
    [750,4.55,2.51],[822,4.16,2.94],[920,4.15,3.02],[1000,4.9,2.29],
    [1096,4.95,2.11],[1146,4.76,2.1],[1217,4.64,2.04],[1290,5.13,1.92],
    [1344,5.72,1.48],[1389,5.88,1.31],[1400,5.36,1.38],[1448,1.81,1.82],
    [1498,1.59,1.87],[length,1.65,1.65],
  ];
  return forward ? lanes : [...lanes].reverse().map(([m,a,b])=>[length-m,b,a]);
}

export function northJunctions(length: number, forward: boolean): SideJunction[] {
  const junctions: SideJunction[] = [
    { station:542.77, roads:['Hillcrest Drive'], approach:[
      [540,1.8,5.87],[582,3.14,5.7],[643,5.74,1.8],
    ] },
    { station:920.1, roads:['Embree Island Road'], approach:[
      [910,4.12,-.89],[958,4.12,-1.03],[982,4.34,-1.07],[1042,4.91,2.20],
    ] },
    { station:1344.1, roads:['Macmaster Road'], approach:[
      [1216,4.64,2.04],[1273,1.58,1.96],[1336,1.9,4.77],[1375,5.81,4.74],
      [1398,5.55,4.89],[1460,1.76,1.83],
    ] },
    // Continue in the shared outside lane past all three arrows.
    { station:1508.1, roads:['Granville Street'], approach:[
      [1389,5.88,1.31],[1404,5.88,1.4],[1453,5.35,1.82],[1473,5.13,1.85],
      [1498,5.11,1.87],[1515,5.14,1.79],
    ] },
  ];
  return forward ? junctions : junctions.map(({station,roads,approach}) => ({
    station:length-station,roads,approach:approach && [...approach].reverse().map(([m,f,r])=>[length-m,r,f]),
  }));
}
