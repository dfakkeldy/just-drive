import type { Building } from './buildings';
import { matchedStreet } from './hawkesbury-match';
import { townCentre } from './hawkesbury-town-centre';
import { openSite } from './hawkesbury-court-roads';
import type { Point, Street } from './hawkesbury-survey';
import { railwayRoad } from './railway-road';
import type { Road } from './roads';

export const nova:Street={
  name: 'Nova Crt',
  ends: [[627751.71, 5052748.24], [627697.41, 5052819.14]],
  surveyedLength: 89.3,
  junctionTrace: [
    [0, 627751.71, 5052748.24], [1, 627749.3, 5052751.39], [2, 627746.88, 5052754.55],
    [3, 627744.47, 5052757.7], [4, 627742.06, 5052760.85], [5, 627739.64, 5052764.0],
    [6, 627737.23, 5052767.15], [7, 627734.82, 5052770.3], [8, 627732.4, 5052773.45],
    [9, 627729.99, 5052776.6], [10, 627727.58, 5052779.75], [11, 627725.16, 5052782.91],
    [12, 627722.75, 5052786.06], [13, 627720.34, 5052789.21], [14, 627717.92, 5052792.36],
    [15, 627715.51, 5052795.51], [16, 627713.1, 5052798.66], [17, 627710.68, 5052801.81],
    [18, 627708.27, 5052804.96], [19, 627705.86, 5052808.11], [20, 627703.44, 5052811.27],
    [21, 627701.03, 5052814.42], [22, 627697.41, 5052819.14],
  ],
  tangentDrives: true,
  followEdges: true,
  // The left curb swings outward to a triangular turning pad. The
  // straight sidewalk on the other side ends at a gravel drive.
  apronExtension:13.55, replacesWalks:true, vergeWidth:.78,
  profile:{
    edges:[[0,-5.87,5.6],[7.52,-7.05,5.83],[9.74,-6.09,4.53],[12.57,-5.47,3.94],
      [21,-5.21,3.83],[32,-5.04,3.87],[44,-4.84,3.96],[53,-4.74,4.02],
      [67,-4.69,4.14],[76.23,-4.54,4.2],[77.4,-4.76,4.19],
      [80.6,-8.64,4.22],[83.38,-10.38,4.24],[86.62,-11.62,4.26],
      [88.67,-11.68,4.24],[89.57,-9.31,4.19],[90.04,-5.71,4.17],
      [91.5,-3.59,4.08],[93.42,-2.04,3.98]],
    curbs:[[9.2,92.39]], wear:[[10.73,80.85]],
  },
  walks:[[-1,'curb',[8.42,11.21],[16.79,33.04],[36.94,50.42],[57.06,70.32],[74.4,88.76]],
    [1,'boulevard',[8.76,92.44]]],
  grates:[[37.57,-1],[48.39,-1],[65.81,1],[75.15,1]],
  crossings:[],
  drives:[
    [13.87,-1,3.28,21.37,.22],[34.87,-1,2.94,19.68,-.6],
    [51.82,-1,2.57,20.73,.12],[54.49,-1,2.59,21.46,.05],
    [72.56,-1,2.91,25.07,.44],
    [34.1,1,2.98,25.04,-.22],[51.75,1,2.85,26.51,.07,true],
    [54.78,1,2.37,23.43,-.34],[71.52,1,2.91,24.46,.14,true],
    [74.38,1,2.38,22.39,-.21],
  ],
  poles:[[627704.949,5052819.497,97.72,-10.21]],
  yards:[[7,94.63]],
  openings:[[9,83,-11.2,14.02],[82,96,-10.7,9.3]],
  trees:[[10.07,-14.22,9.6,3.04,true],[30.49,-21.84,10.15,4.2],
    [38.94,-8.06,5.7,2.54],[48.07,-9.73,6.85,2.83],[69.36,-7.43,7.03,3.07],
    [83.82,10.71,8.94,4.08],[14.2,11.25,5.23,2.94]],
};

// Only join the crossing at its surveyed position on MacSween.
export function fitsNova(roads:readonly Road[],lane:Road,walls:readonly Building[]){
  const plain=(r:Road)=>r.kind===2 && r.halfWidth===3 && !r.bridge && !r.washboard &&
    !railwayRoad(r) && !r.deckSection && !r.openRange && !r.taper && !r.turnLanes &&
    !r.throughLanes && !r.sideJunctions && r.startDirection===undefined && r.tourRoute===undefined &&
    roads.filter(p=>p.id===r.id).length===1;
  if(!plain(lane))return false;
  const survey=townCentre.find(s=>s.name==='MacSween Street');
  const main=survey && matchedStreet(survey,roads);
  if(!main || main.pieces.length!==1 || !plain(main.pieces[0]) || main.pts.length!==256 ||
      Math.abs(main.along[88]-351.985)>.035)return false;
  const trace:Point[]=[
    [627740.71,5052740.78],[627744.02,5052743.04],[627747.32,5052745.3],
    [627750.62,5052747.57],[627753.91,5052749.85],[627757.2,5052752.13],[627760.48,5052754.43],
  ];
  if(!trace.every(([x,y],i)=>Math.hypot(main.pts[85+i][0]-x,main.pts[85+i][1]-y)<.031))return false;
  const others=roads.filter(r=>r.id!==lane.id);
  const a=lane.pts.at(-1)!,b=lane.pts.at(-2)!;
  const az=Math.atan2(a[0]-b[0],a[1]-b[1]);
  function clear(m:number,r:number,length:number,depth:number){
    return openSite(others,walls,a[0]+m*Math.sin(az)+r*Math.cos(az),
      a[1]+m*Math.cos(az)-r*Math.sin(az),az,length,depth);
  }
  return clear(2.09,.08,2.48,4.18) && clear(-4.43,-7.27,4.94,4.67);
}
