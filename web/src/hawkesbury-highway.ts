import type { ThroughLanes } from './through-lanes';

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
