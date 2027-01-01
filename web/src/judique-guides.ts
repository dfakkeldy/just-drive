// Highway 19, south to north. These are panel positions in EPSG:2961.
// Keep the different wordings on the two approaches. Small boards on either
// side of a turn are separate from the stop sign on the minor road.
import type { ObservedRoadSign } from './road-signs';

function panel(e: number, n: number, bearing: number, text: string,
    width: number, height: number, kind: ObservedRoadSign['kind'] = 'guide', bottom = 1.55): ObservedRoadSign {
  return { road: 'Highway 19', at: [e, n], bearing, side: 1, exact: true, kind, text, size: [width, height], bottom };
}

export const highway19Signs: readonly ObservedRoadSign[] = [
  { road: '', unnamedRoad: 815, at: [618098.45, 5071661.7], bearing: 345, side: 1, exact: true, kind: 'guide',
    text: "Christy's Look-Off\nCeilidh Coastal Trail", colour: 'white', size: [2.28, .93], bottom: .95 },
  panel(618163.9, 5071568, 337, 'Celtic Shores\nCoastal Trail\n← P', 1.55, 1.21, 'guide', 1.12),
  panel(618022.4, 5074093.9, 57, 'Chisholm-\nMacLean Rd. →', 2.16, .98),
  panel(618190.9, 5075579.1, 179, 'James MacDonald Rd. →', 2.78, .58),
  panel(617974.1, 5077480.7, 341, '← Walkers Cove Rd\n-\nCentennial Rd →', 2.54, 1.08, 'highway-guide'),
  panel(617836.4, 5077775.3, 155, '← Centennial Rd\n-\nWalkers Cove Rd →', 2.54, 1.08, 'highway-guide'),
  panel(617640.7, 5078307.1, 336, 'Judique', 2.34, 2.77, 'town-guide', .82),

  panel(617371.9, 5078744.5, 143, '90', .64, .88, 'speed'),
  panel(617366.9, 5078781.6, 325, 'Campbell Rd →', 1.96, .55),
  panel(617228.2, 5078955.9, 148, '← Campbell Rd', 1.96, .55),
  panel(617176.2, 5079133.7, 342, '← Baxters Cove', 2.09, .58),
  panel(617104.3, 5079374.3, 176, 'Baxters Cove →', 2.09, .58),
  panel(617066.5, 5080461.1, 18, 'MacLellan Rd. →', 2.12, .58),

  panel(617174.3, 5081154.4, 354, '← Keltic Dr\n-\nRiver Denys Rd →', 2.52, .99, 'highway-guide'),
  panel(617104.6, 5081545, 169, '← River Denys\nMtn Rd\n-\nKeltic Dr →', 2.22, 1.38, 'highway-guide'),
  panel(617116, 5081939.6, 358, '80', .64, .88, 'speed'),
  panel(617101.5, 5081950.2, 179, '60', .64, .88, 'speed'),
  panel(617101, 5082257.3, 190, '↑\n60', .64, .88, 'regulatory'),
  panel(617138.8, 5082339, 14, 'Port Hood 17\nMabou 28\nInverness 52', 2.32, 1.41),

  panel(617351.1, 5083096.4, 20, 'Hillsdale Rd. →', 2.09, .57),
  panel(617448, 5083420.6, 199, '← Hillsdale Rd.', 2.09, .57),
  // The southbound trail board stands beside the water, beyond the second gravel entrance.
  panel(617537.1, 5083693.15, 221, 'Celtic Shores\nCoastal Trail\nP →', 1.68, 1.65, 'guide', 1.23),
  panel(617883.2, 5084425.7, 10, '← Shore Rd', 1.8, .56),
  panel(617914.6, 5084733.5, 188, 'Shore Rd →', 1.8, .56),
  panel(617926.8, 5085567.3, 7, 'Rear Intervale Rd. →\nGlencoe →', 2.82, 1.03),
  panel(617939.7, 5085820.5, 186, '← Rear Intervale Rd.\n← Glencoe', 2.82, 1.03),
];

// The two approaches to each junction have their own sign position and wording.
const trunk = 'Highway 105';
function guide(e: number, n: number, bearing: number, text: string, w: number, h: number): ObservedRoadSign {
  return { road: trunk, at: [e, n], bearing, text, size: [w, h], exact: true, side: 1, kind: 'guide', bottom: 1.56 };
}
function bend(e: number, n: number, bearing: number, reverse = false): ObservedRoadSign {
  return { road: trunk, at: [e, n], bearing, side: -1, exact: true, kind: 'chevron-right',
    size: [.67, .88], bottom: 1.33, ...(reverse && { reverseChevron: true as const }) };
}

// Both westbound approaches have the same two-part destination board on
// the far shoulder. Shore faces east and lists different destinations.
function westbound(road: string, e: number, n: number, bearing: number): ObservedRoadSign {
  return { road, at: [e, n], bearing, side: 1, exact: true,
    kind: 'highway-guide', size: [2.43, 2.09], bottom: 2.1,
    text: '19 SOUTH\n← Judique\n← Canso Causeway\n-\n19 NORTH\nPort Hood →\nMargaree Forks →' };
}

// Small trail posts by Cameron's Pond. The pond name is on the east
// bank of the creek, overlooking the north end of the timber walk.
const flyer = 'Judique Flyer Trail';
export const inlandSigns: readonly ObservedRoadSign[] = [
  { road: flyer, roadPart: 998, at: [617483.78,5083670.48], bearing: 26, side: 1, exact: true,
    kind: 'guide', text: "CAMERON'S\nPOND", singlePost: true, colour: 'blue', size: [.71,.32], bottom: 2.53 },
  { road: flyer, roadPart: 998, at: [617501.29,5083717.01], bearing: 207, side: 1, exact: true,
    kind: 'warning', symbol: 'narrow-bridge', plaque: 'BARRICADE\nAHEAD', colour: 'yellow', size: [.44,.44], bottom: 1.32 },
  { road: flyer, roadPart: 998, at: [617506.55,5083714.41], bearing: 207, side: -1, exact: true,
    kind: 'guide', text: 'TRAIL', singlePost: true, colour: 'blue', size: [.31,.27], bottom: .98 },
  { road: flyer, roadPart: 998, at: [617541.03,5083780.73], bearing: 27, side: 1, exact: true,
    kind: 'guide', text: 'Port Hood ↑\nMabou ↑\nInverness ↑\nJudique Flyer Trail', size: [1.36,1.41], bottom: .55 },
  { road: flyer, roadPart: 1000, at: [617456.53,5083614.97], bearing: 208, side: -1, exact: true,
    kind: 'warning', symbol: 'winding', plaque: 'SLOW', colour: 'yellow', size: [.42,.42], bottom: 1.38 },
  { road: flyer, roadPart: 1000, at: [617406.05,5083563.54], bearing: 194, side: 1, exact: true,
    kind: 'guide', text: 'SLOW', colour: 'yellow', singlePost: true, size: [.38,.32], bottom: 1.21 },
  { road: flyer, roadPart: 1000, at: [617391.88,5083491.01], bearing: 207, side: -1, exact: true,
    kind: 'warning', symbol: 'narrow-bridge', size: [.41,.41], bottom: 1.51 },
  { road: 'Moidart Road', at: [630727.73, 5071209.77], bearing: 350, side: 1, exact: true, kind: 'stop' },
  { road: 'Maple Brook Road', at: [630839.49, 5071201.68], bearing: 232, side: 1, exact: true, kind: 'stop' },
  { road: 'Riverside Road', at: [630375.9, 5071308.72], bearing: 258, side: 1, exact: true, kind: 'stop' },
  { road: 'Riverside Road', at: [630346.65, 5071292.78], bearing: 258, side: 1, exact: true, kind: 'highway-guide',
    text: '105 WEST\n← Port Hawkesbury\n-\n105 EAST\nWhycocomagh →', size: [3.02, 2.1], bottom: .99 },
  { road: 'Riverside Road', at: [630548.72, 5071277.64], bearing: 286, side: 1, exact: true, kind: 'warning',
    symbol: 'stop-ahead', colour: 'yellow' },
  { road: 'Riverside Road', at: [630735.36, 5071211.33], bearing: 109, side: 1, exact: true,
    kind: 'guide', text: '← Maple Brook Rd', singlePost: true, size: [1.73, .39], bottom: 1.31 },
  { road: 'Riverside Road', roadPart: 102, at: [630888.8, 5071174.5], bearing: 299, side: 1, exact: true,
    kind: 'guide', text: 'Maple Brook Rd →', singlePost: true, size: [1.73, .39], bottom: 1.31 },
  { road: 'Riverside Road', at: [630706.32, 5071221.57], bearing: 287, side: -1, exact: true,
    kind: 'guide', text: 'Moidart Rd', singlePost: true, size: [1.28, .34], bottom: 1.38 },
  { road: 'Gussieville Road', roadPart: 30, at: [618708.96, 5086105.4], bearing: 317, side: 1, exact: true, kind: 'stop' },
  { road: 'Hillsdale Road', roadPart: 51, at: [619283.31, 5083849.86], bearing: 276, side: 1, exact: true, kind: 'stop' },
  { road: 'Glendale Mountain Road', at: [628861.81, 5074889.67], bearing: 159, side: 1, exact: true, kind: 'warning',
    symbol: 'uneven-road', colour: 'orange' },
  { road: 'Gussieville Road', roadPart: 29, at: [619201.8, 5084676], bearing: 355, side: 1, exact: true,
    kind: 'warning', symbol: 'turn-right', colour: 'yellow', plaque: '50 km/h' },
  { road: 'Gussieville Road', roadPart: 29, at: [619213.81, 5084879.98], bearing: 24, side: 1, exact: true,
    kind: 'warning', symbol: 'pavement-ends' },
  { road: 'Gussieville Road', roadPart: 30, at: [619220.72, 5084917.64], bearing: 204, side: 1, exact: true,
    kind: 'warning', symbol: 'reverse-left', colour: 'yellow', plaque: '45 km/h' },
  westbound('Hillsdale Road', 617387.8, 5083251.27, 292),
  { road: 'Rear Intervale Road', at: [618764.7, 5086173.75], bearing: 222, side: 1, exact: true,
    kind: 'guide', text: '← Gussieville Rd', singlePost: true, size: [1.76, .4], bottom: 1.28 },
  { road: 'Rear Intervale Road', roadPart: 91, at: [619399.78, 5086724.89], bearing: 63, side: 1, exact: true,
    kind: 'warning', symbol: 'curve-left', colour: 'yellow', size: [.82, .82] },
  westbound('Rear Intervale Road', 617928.4, 5085742.9, 262),
  guide(630393.1, 5071104.1, 359, 'EXIT 2\nWest Bay Rd. →\nCleveland →', 2.52, 1.54),
  guide(630390.6, 5071172.7, 354, 'Riverside Rd. →', 2.66, .74),
  guide(630266, 5071479, 146, 'EXIT 2\n← West Bay Rd.\n← Cleveland', 2.52, 1.54),
  guide(630294.8, 5071430.6, 151, '← Riverside Rd.', 2.66, .74),
  guide(629725.7, 5072194.5, 335, 'Glendale\nGleann Dail', 1.25, .77),
  guide(629509.9, 5073789.7, 1, '← Glendale Mtn. Rd.', 3.12, .73),
  guide(629634.9, 5074059.7, 233, 'Glendale Mtn. Rd. →', 3.12, .73),
  { road: trunk, at: [629655.4, 5074074.8], bearing: 235, side: 1, exact: true,
    kind: 'warning', symbol: 'side-road-right', size: [1.16, 1.16] },
  bend(629495.3, 5073755.6, 358), bend(629499.6, 5073832.9, 10, true),
  bend(629521, 5073908.3, 22, true), bend(629561.2, 5073983.7, 35),
  bend(629621.1, 5074047.7, 50, true),
  guide(630162.9, 5074293.4, 62, '← Cameron Mtn. Rd.\n← MacInnis Rd.', 3.36, 1.13),
  guide(630347.4, 5074436.8, 233, 'Cameron Mtn. Rd. →\nMacInnis Rd. →', 3.36, 1.13),
  guide(631225.6, 5076151, 29, '← River Denys Mtn. Rd.', 3.28, .72),
  { road: trunk, at: [632198, 5077150.8], bearing: 56, side: 1, exact: true,
    kind: 'warning', symbol: 'right-lane-ends', size: [1.26, 1.26] },
  { road: 'Chisholm-MacLean Road', at: [618246.9, 5074167], bearing: 262, side: 1, exact: true, kind: 'warning',
    symbol: 'stop-ahead', colour: 'yellow' },
  { road: 'Chisholm-MacLean Road', at: [618106.7, 5074153.8], bearing: 318, side: 1, exact: true, kind: 'stop' },
];

// The trail cuts Shore Road at an angle. The village welcome board stands between the two paths.
const shore = 'Shore Road';
export const shoreSigns: readonly ObservedRoadSign[] = [
  { road: shore, at: [616742.8, 5084836.8], bearing: 90, side: 1, exact: true, kind: 'warning',
    symbol: 'trail-crossing', plaque: 'TRAIL\nCROSSING', colour: 'yellow' },
  { road: shore, at: [617049.5, 5084789.5], bearing: 296, side: 1, exact: true, kind: 'warning',
    symbol: 'trail-crossing', plaque: 'TRAIL\nCROSSING', colour: 'yellow' },
  { road: shore, at: [616924.8, 5084831.7], bearing: 109, side: 1, exact: true, kind: 'town-guide',
    text: 'Welcome to Judique', size: [1.94, 2.46], bottom: .6 },
  { road: shore, at: [617570.9, 5084629.4], bearing: 107, side: 1, exact: true, kind: 'regulatory',
    text: 'MAXIMUM\n15\ntonnes', size: [.62, .91] },
  { road: shore, at: [617688.4, 5084615.1], bearing: 276, side: 1, exact: true, kind: 'regulatory',
    text: 'MAXIMUM\n15\ntonnes', size: [.62, .91] },
  { road: shore, at: [617645.43, 5084617.39], bearing: 100, side: -1, kind: 'hazard-left' },
  { road: shore, at: [617645.43, 5084617.39], bearing: 100, side: 1, kind: 'hazard-right' },
  { road: shore, at: [617665.14, 5084613.78], bearing: 282, side: -1, kind: 'hazard-left' },
  { road: shore, at: [617665.14, 5084613.78], bearing: 282, side: 1, kind: 'hazard-right' },
  { road: shore, at: [617888.2, 5084566.6], bearing: 106, side: 1, exact: true, kind: 'stop' },
  { road: shore, at: [617905.7, 5084568.4], bearing: 101, side: 1, exact: true, kind: 'highway-guide',
    text: '19 NORTH\n← Port Hood\n← Mabou\n← Margaree Forks\n-\n19 SOUTH\nJudique →\nCanso Causeway →',
    size: [2.61, 2.48], bottom: 1.34 },
];
