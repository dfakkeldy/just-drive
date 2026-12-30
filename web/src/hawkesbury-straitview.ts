import type { Building } from './buildings';
import { matchedStreet } from './hawkesbury-match';
import { townCentre } from './hawkesbury-town-centre';
import { openSite } from './hawkesbury-court-roads';
import type { Point, Street } from './hawkesbury-survey';
import { railwayRoad } from './railway-road';
import type { Road } from './roads';

// A steep, unmarked street with one uphill sidewalk and a square end.
export const straitview:Street={
  name: 'Straitview Street',
  ends: [[627449.51, 5053236.54], [627510.41, 5053135.74]],
  surveyedLength: 117.77,
  junctionTrace: [
    [0, 627449.51, 5053236.54], [1, 627451.57, 5053233.13], [2, 627453.64, 5053229.71],
    [3, 627455.7, 5053226.29], [4, 627457.77, 5053222.88], [5, 627459.83, 5053219.46],
    [6, 627461.9, 5053216.04], [7, 627463.96, 5053212.62], [8, 627466.03, 5053209.21],
    [9, 627468.09, 5053205.79], [10, 627470.15, 5053202.37], [11, 627472.22, 5053198.96],
    [12, 627474.28, 5053195.54], [13, 627476.35, 5053192.12], [14, 627478.41, 5053188.71],
    [15, 627480.48, 5053185.29], [16, 627482.54, 5053181.87], [17, 627484.6, 5053178.45],
    [18, 627486.67, 5053175.04], [19, 627488.73, 5053171.62], [20, 627490.8, 5053168.2],
    [21, 627492.86, 5053164.79], [22, 627494.93, 5053161.37], [23, 627496.99, 5053157.95],
    [24, 627499.06, 5053154.54], [25, 627501.12, 5053151.12], [26, 627503.18, 5053147.7],
    [27, 627505.25, 5053144.29], [28, 627507.31, 5053140.87], [29, 627510.41, 5053135.74],
  ],
  tangentDrives: true,
  followEdges: true,
  // The last concrete crossing and black drive sit beyond the last
  // road vertex. The route itself still stops on that vertex.
  apronExtension: 8.64,
  replacesWalks: true,
  profile: {
    edges: [[0,-6.54,7.09],[4.25,-5.31,5.79],[6.72,-4.15,5.29],[12,-4.16,5.1],
      [20,-4.12,5.05],[33,-4.06,4.94],[45,-4.16,4.82],[60,-4.02,4.66],
      [75,-4.23,4.28],[89,-4.34,4.11],[99,-4.42,4.05],[111,-4.58,3.99],
      [117.77,-4.67,3.94],[124.82,-4.68,3.92]],
    curbs:[[6.37,124.82]], wear:[[8.16,75.86]],
  },
  walks:[[-1,'curb',[7.08,53.46],[57.82,67.14],[73.48,86.96],[92.13,104.16],[108.38,119.3]],
    [1,'concrete',[4.31,124.52]]],
  grates:[[7.93,-1],[9.25,1],[56.91,1],[117.42,1]],
  crossings:[],
  drives:[
    [55.58,-1,3.18,19.22,-.09],[71.18,-1,3.65,20.08,.89,true],
    [88.91,-1,3.97,19.6,-.04],[106.29,-1,3.38,18.46,.24],
    [122.12,-1,4.64,18.86,1.68],
    [49.22,1,3.11,20.63,.94,true],[67.11,1,3.42,19.38,.09],
    [84.11,1,3.49,18.74,-.17,true],[101.86,1,3.13,19.39,.62],
    [122.31,1,4.61,22.08,2.68,true],
  ],
  concreteDrives:[55.58],
  poles:[[627450.414,5053223.051,38.95,-4.94],[627488.162,5053160.578,126.37,-5.49]],
  yards:[[3.5,123.9]],
  openings:[[6,71,-16.5,7.18],[36,119,7,16],[68,124,-17,7]],
  trees:[[9.76,-14.82,10.92,5.41],[35.01,-10.65,6.89,2.81],[45.42,-13.62,3.1,1.17],
    [50.72,-8.91,5.22,2.05],[24.77,8.53,6.4,3.26],[29.26,9.14,7.47,3.18],
    [33.11,9.36,4.41,2.38],[41.86,8.26,3.78,1.22],[92.43,8.67,11.7,5.6],
    [99.38,7.57,3.98,1.69],[114.72,9.07,4.36,1.75]],
  hedges:[[22.1,35.23,1,7.86,2.2],[109.58,111.66,-1,11.82,1.08],[112.65,118.52,-1,11.47,.93]],
};

// Check the adjoining curb and the space beyond the end before
// fitting a stop, its crossing and the square paved end of the street.
export function fitsStraitview(lines:readonly Road[],lane:Road,pts:Point[],buildings:readonly Building[]) {
  const plain=(r:Road)=>r.kind===2 && r.halfWidth===3 && !r.bridge && !r.washboard && !r.taper &&
    !r.openRange && !r.deckSection && !r.throughLanes && !r.turnLanes && !r.sideJunctions &&
    r.startDirection===undefined && r.tourRoute===undefined && !railwayRoad(r) &&
    lines.filter(p=>p.id===r.id).length===1;
  if(!plain(lane))return false;
  const survey=townCentre.find(r=>r.name==='Prince Street');
  const prince=survey && matchedStreet(survey,lines);
  if(!prince || prince.pieces.length!==1 || !plain(prince.pieces[0]) ||
      prince.pts.length!==305 || Math.abs(prince.along[64]-255.697)>.038)return false;
  const curb:Point[]=[
    [627434.2,5053237.15],[627438.2,5053237.09],[627442.18,5053237.15],
    [627446.15,5053237.41],[627450.07,5053237.93],[627453.92,5053238.77],
    [627457.69,5053239.93],[627461.37,5053241.4],[627464.97,5053243.1],
  ];
  if(!curb.every(([x,y],i)=>Math.hypot(prince.pts[60+i][0]-x,prince.pts[60+i][1]-y)<.031))return false;
  const a=pts.at(-2)!, b=pts.at(-1)!;
  const heading=Math.atan2(b[0]-a[0],b[1]-a[1]);
  return openSite(lines.filter(r=>r.id!==lane.id),buildings,
    b[0]+3.6*Math.sin(heading),b[1]+3.6*Math.cos(heading),heading,3.67,4.65);
}
