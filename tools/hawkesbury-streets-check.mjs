import { targetOf } from '../web/src/areas/destructible.ts';
import { mowFrontages } from '../web/src/hawkesbury-verges.ts';
import { townCentreLot } from '../web/src/hawkesbury-townlot.ts';
import { bakeParked } from '../web/src/parked.ts';
import { ensureSnowHeight } from '../web/src/weather-surfaces.ts';
import { sydneyApron, westSydneyMatch } from '../web/src/hawkesbury-sydneywest.ts';
import { drawPartsDisplay } from '../web/src/hawkesbury-motorvan.ts';
import { pushOut } from '../web/src/parked.ts';
import { YardProps } from '../web/src/yard-props.ts';
import { gardenTrees } from '../web/src/hawkesbury-gardens.ts';
import { openSite, siteChecks } from '../web/src/hawkesbury-court-roads.ts';
import { drawFleet,haulageYard } from '../web/src/hawkesbury-haulage.ts';
import { schoolParking } from '../web/src/hawkesbury-dropoff.ts';
import { busWalk } from '../web/src/hawkesbury-buswalk.ts';
import { schoolDrive } from '../web/src/hawkesbury-tamarac.ts';
import { tamaracSchool } from '../web/src/hawkesbury-tamarac.ts';
import { officeParking } from '../web/src/hawkesbury-civiclot.ts';
import { schoolYard } from '../web/src/hawkesbury-schoolyard.ts';
import { parkedSolid } from '../web/src/parked.ts';
import { schoolRear } from '../web/src/hawkesbury-crosshall.ts';
import { shopGrounds } from '../web/src/hawkesbury-thicket.ts';
import { FORWARD_TURN_COS } from '../web/src/tour-rules.ts';
import { paintPath } from '../web/src/hawkesbury-paint-path.ts';
import { partsShop } from '../web/src/hawkesbury-workshop.ts';
import { provincialWalks } from '../web/src/hawkesbury-forecourt.ts';
import { weatherTerrainFragment } from '../web/src/weather-surfaces.ts';
import { weatherSettings } from '../web/src/weather.ts';
import { summerCanopy, summerFoliage, summerGround } from '../web/src/hawkesbury-summer.ts';
import { provincialShaft } from '../web/src/hawkesbury-provincial.ts';
import { fitLaneways } from '../web/src/hawkesbury-laneways.ts';
import { marketCorner, marketWalk } from '../web/src/hawkesbury-market.ts';
import { isDryGround, isSurfaceWet } from '../web/src/water-bounds.ts';
import { harbourDeck } from '../web/src/hawkesbury-moorings.ts';
import { WHARF_SOURCES } from '../web/src/wharf-source.ts';
import { Trees } from '../web/src/trees.ts';
import { Vehicle as RecoveryVehicle } from '../web/src/vehicle.ts';
import { roadStarts, placeAtStart } from '../web/src/start-here.ts';
import { Paved } from '../web/src/paved.ts';
import { centreFrame } from '../web/src/hawkesbury-building-centre.ts';
import { yardFixtures } from '../web/src/hawkesbury-storefront.ts';
import { frameToMap as yardPoint } from '../web/src/site-kit.ts';
import { RoadsideDamage } from '../web/src/areas/roadside-damage.ts';
import { TRAILER_SPEC } from '../web/src/trailer.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { mergeGeometries } from '../web/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';
import { harmonizeSharedBuildings } from '../web/src/shared-buildings.ts';
import { Buildings, applyBuildingFoundations, readBuildingStyles } from '../web/src/buildings.ts';
import { BuildingSolids, clearBuildingsForRoads } from '../web/src/building-solids.ts';
import { TradeBuildings } from '../web/src/hawkesbury-trades.ts';
import { CrashSites } from '../web/src/areas/crash-sites.ts';
import { CrashDrive } from '../web/src/gameplay/crash-drive.ts';
import { buildGT, GT_SPEC } from '../web/src/gameplay/gt.ts';
import { ParkFixtures } from '../web/src/hawkesbury-park-fixtures.ts';
import { Decals, PortHawkesbury } from '../web/src/port-hawkesbury.ts';
import { streets as regularStreets } from '../web/src/hawkesbury-survey.ts';
import { courts } from '../web/src/hawkesbury-courts.ts';
import { fitCourts } from '../web/src/hawkesbury-court-roads.ts';
const surveyStreets=[...regularStreets,...courts];
import { hiramFronts } from '../web/src/hawkesbury-shopfronts.ts';
import { townStreets } from '../web/src/hawkesbury-streets.ts';
import { artTags } from '../web/src/art-tags.ts';
import { STYLES } from '../web/src/art-styles.ts';
import { restyle } from '../web/src/art-style.ts';
import { edgesAt, StreetField } from '../web/src/hawkesbury-road-field.ts';
import { terrainPixels } from '../web/src/terrain-png.ts';
import { paintSiteSurface, drawnRoadBytes, Terrain } from '../web/src/terrain.ts';
import { Grass } from '../web/src/grass.ts';
import { GROUND_COLOR, TERRAIN_FRAG } from '../web/src/shaders.ts';
import { pavedGroundShader } from '../web/src/paved-shader.ts';
import { northJunctions, northLanes } from '../web/src/hawkesbury-reeves-north.ts';
import { buildTourGraph, TourPlanner, projectOnEdge, tourLaneOffset } from '../web/src/tour-rules.ts';
import { railAccess } from '../web/src/guardrail-access.ts';
import { laneAt } from '../web/src/through-lanes.ts';
import { railOffset, railPoint, planRails, roadLength } from '../web/src/guardrail-rules.ts';
import { BIKE_SPEC } from '../web/src/bike.ts';
import { roofHeights } from '../web/src/drone.ts';
import { Props, splitRoadLines } from '../web/src/props.ts';
import { inside as inCemetery } from '../web/src/cemetery-rules.ts';
import { gunzipSync } from 'node:zlib';
import { Roads } from '../web/src/roads.ts';
import { BRIDGE_CROSSINGS } from '../web/src/bridge-crossings.ts';
import { placementDeckReference } from '../web/src/vehicle.ts';
import { signalStopDistance } from '../web/src/traffic-signal-rules.ts';
import { TrafficSignals } from '../web/src/traffic-signals.ts';
import { SceneRoad } from '../web/src/road-scene-rules.ts';
import { AmbientTraffic } from '../web/src/ambient-traffic.ts';
import { applyPropertyLookPack, filterGoneServiceDrops } from '../web/src/property-looks-apply.ts';
import { StreetLanterns } from '../web/src/street-lanterns.ts';
import { Sidewalks } from '../web/src/sidewalks.ts';
import { readWalkPlan, restoreSelectedWalk } from '../web/src/sidewalks-cache.ts';
import { RoadPaint } from '../web/src/road-paint.ts';
import { campusFronts, churchFronts, neighbourhoodFronts, blockFronts, reevesFronts } from '../web/src/hawkesbury-shopfronts.ts';
import { Kit } from '../web/src/site-kit.ts';
import { RoadSigns, resolveObservedSigns, OBSERVED_ROAD_SIGNS } from '../web/src/road-signs.ts';
import { aimDrops, PortHawkesburySite, PH_ITEMS, GARAGE_APRON } from '../web/src/port-hawkesbury-site.ts';
import { waterfrontHouses } from '../web/src/hawkesbury-waterfront-data.ts';
import { paintFronts } from '../web/src/hawkesbury-industrial.ts';
import { granvilleFronts } from '../web/src/hawkesbury-granville-fronts.ts';
import { reevesBend } from '../web/src/hawkesbury-reeves-bend.ts';
import { sydneyCorner } from '../web/src/hawkesbury-sydney.ts';
import { granvilleHouses } from '../web/src/hawkesbury-waterfront.ts';

import { throughLanes } from '../web/src/hawkesbury-highway.ts';
import { buildTourGraph as laneGraph, TourPlanner as LaneDriver } from '../web/src/tour-rules.ts';

// A straight route and a left turn share the junction. Through cars
// leave on the outside. Drivers turning from town take the inside lane.
// The survey can be stored in either direction and split by side streets.
for (const reverse of [false,true]) {
  const end=677.637;
  const segment=(id,name,kind,pts,reverse=false) => {
    const length=Math.hypot(pts[0][0]-pts.at(-1)[0], pts[0][1]-pts.at(-1)[1]);
    return {id,name,kind,bridge:false,halfWidth:3.6,pts:reverse?[...pts].reverse():pts,
      throughLanes:throughLanes(name,length,!reverse), turnLanes:throughLanes(name,length,!reverse,true)};
  };
  const trunk=segment(91,'Highway 4',1,Array.from({length:551},(_,i)=>[0,-4*i]),reverse);
  const west=segment(238,'Reeves Street',1,[[-140,0],[-40,0],[-8,0],[0,0]]);
  const south=segment(105,'Industrial Park Road',2,[[0,end],[0,160],[0,40],[0,0]]);
  const mall=segment(174,'Paint Street',2,[[90,-1086],[0,-1086]]);
  const side=segment(172,'Side Street',2,[[0,-58],[150,-58]]);
  const roads=[west,trunk,south,mall,side];
  const graph=laneGraph(roads), driver=new LaneDriver(graph);
  const route=graph.edges.find(r=>r.roadId===91 && Math.abs(r.pts[0][1])<.01);
  const measure=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  for (const incoming of [105,238]) {
    const edge=graph.edges.find(r=>r.roadId===incoming && r.to===route.from);
    driver.setEdge(edge.id,edge.length-12);
    driver.nextEdge=route.id;
    if (incoming===105) {
      for (const [m,x] of [[591.6,6.25],[613.4,6.6],[637.42,6.87],[659,7.11]]) {
        assert.ok(Math.abs(driver.sampleChain(m,1,{}).x-x)<.01,'follow the straight arrow');
      }
    }
    const before=driver.sampleChain(edge.length-.01,1,{});
    const after=driver.sampleChain(edge.length+.01,1,{});
    assert.ok(measure(before,after)<.13,'continuous target at the junction');
    const expected=incoming===105 ? 7.1 : 3.18;
    const peek=driver.sampleChain(edge.length+11,1,{});
    assert.ok(Math.abs(peek.x-expected)<.01);
    driver.setEdge(route.id,.01);
    assert.ok(measure(after,driver.sampleChain(.01,1,{}))<.01,'same turn on both sides of handoff');
    const onward=graph.edges.find(r=>r.roadId===91 && r.from===route.to && r.id!==route.twin);
    const branch=graph.edges.find(r=>r.roadId===side.id && r.from===route.to);
    driver.nextEdge=branch.id;
    assert.ok(measure(peek,driver.sampleChain(11,1,{}))<.01,'the side street does not select a turn from town');
    driver.nextEdge=onward.id;
    const last=driver.sampleChain(57.99,1,{}), crossing=driver.sampleChain(58.01,1,{});
    assert.ok(Math.abs(last.x-(incoming===105 ? 6.54 : 2.62))<.01 && measure(last,crossing)<.04,
      'keep the selected lane across the side street');
    driver.setEdge(onward.id,.01);
    assert.ok(measure(driver.sampleChain(.01,1,{}),crossing)<.01);
    assert.ok(Math.abs(driver.sampleChain(68.01,1,{}).x-1.72)<.01,'the two profiles meet');
  }
  // Industrial Park is a local road. The two highways form the ambient
  // chain. The centre vertex belongs to the preceding piece at this join.
  for (const points of [trunk.pts,[[0,0],[0,-2200]],[[0,0],[0,-830],[0,-2200]]]) {
    const highway=points===trunk.pts ? trunk : segment(91,'Highway 4',1,points,reverse);
    for (const chain of [[west,highway],[highway,west]]) {
      const traffic=new AmbientTraffic({roads:chain},{heightAt:()=>0},false);
      const incoming=traffic.paths.find(p=>p.points[0][0]===-140);
      const entry=incoming.alongAt(0,0), probe={};
      const point=m=>{const out={};incoming.at(entry+m,1.65,out);return out;};
      assert.ok(measure(point(-.01),point(.01))<.1,'ambient turn joins smoothly');
      assert.ok(Math.abs(point(11).x-3.18)<.01);
      const back=traffic.paths.find(p=>p!==incoming);
      back.at(back.alongAt(0,-1034),1.65,probe);
      assert.ok(Math.abs(probe.x+6.76)<.02,'opposing traffic clears the left-turn pocket');
    }
    for (const gap of [-2,2]) {
      // The road join drops the Highway 4 endpoint. Measurements from
      // the first retained vertex onward still belong to Highway 4.
      const offset={...west,pts:west.pts.map(([x])=>[x,gap])};
      const shifted=new AmbientTraffic({roads:[offset,highway]},{heightAt:()=>0},false);
      const path=shifted.paths.find(p=>p.points[0][0]===-140);
      for (const [m,x] of [[11,3.18],[885,.81]]) {
        const out={};
        path.at(path.alongAt(0,-m),1.65,out);
        assert.ok(Math.abs(out.x-x)<.01,'the shifted join keeps the survey origin');
      }
    }
  }
}

// A moving car can cut a visible shop door. Exercise the normal crash code
// on a single building, without the map pack or a WebGL context.
{
  const village=[627937.77,5052965.64], length=16.4, width=11.28;
  const shop={id:547,kind:'large',roof:'gable',eave:4,ridge:5,
    x:village[0],y:village[1],ground:0,axisDeg:53,length,width,nearRoad:0,roadDist:16};
  const heading=shop.axisDeg*Math.PI/180, dx=Math.cos(heading), dz=Math.sin(heading);
  shop.footprint=[[1,-1],[-1,-1],[-1,1],[1,1]].map(([i,j])=>[
    shop.x+i*length*dz/2+j*width*dx/2,shop.y+i*length*dx/2-j*width*dz/2]);
  const list=[shop], spans=new Map();
  const batch=new Buildings(list,village,1,0,{},undefined,undefined,spans);
  const district=new PortHawkesbury(new PortHawkesburySite(village),{exag:1,seaLevel:0},true,[],list,list);
  const facing=district.facings.get(shop.id);
  assert.ok(facing && facing.end-facing.first>15);
  const panel=facing.mesh, base=panel.geometry.attributes.position.array.slice();
  function hits(mesh) {
    mesh.updateMatrixWorld(true);
    const p=new THREE.Vector3(dz*(length/2+1.45),1.1,-dx*(length/2+1.45));
    return new THREE.Raycaster(p,new THREE.Vector3(-dz,0,dx),0,2.05).intersectObject(mesh,true).length;
  }
  assert.ok(hits(batch.mesh)>0 && hits(panel)>0);
  const nose=Math.max(...GT_SPEC.envelope.circles)+GT_SPEC.envelope.radius, d=length/2+nose-.12;
  const v={x:dz*d,z:-dx*d,y:0,heading:heading+Math.PI,vx:-dz*28,vz:dx*28,
    speed:28,spec:GT_SPEC,crashDrive:{},onSolidImpact(){}};
  const grid=new BuildingSolids(list,village);
  const broken=new CrashSites(batch,list,village,spans,grid,()=>v,()=>{},true,district.facings);
  grid.resolveSolids(v);
  assert.equal(broken.count,1);
  assert.equal(hits(batch.mesh),0);
  assert.equal(hits(panel),0,'the new storefront must open with its building');
  // The next lot is appended to this shared mesh while the breach is live.
  const old=panel.geometry, added=old.clone();
  added.translate(90,0,0);
  panel.geometry=mergeGeometries([old,added]);
  old.dispose();
  const tail=added.attributes.position.array.slice();
  added.dispose();
  assert.equal(hits(panel),0);
  const close=v.x;
  v.x=600;broken.draw();
  assert.ok(hits(panel)>0,'distant view rejoins its shared mesh');
  v.x=close;broken.draw();
  assert.equal(hits(panel),0,'the opening reappears on return');
  broken.reset();
  assert.deepEqual(panel.geometry.attributes.position.array.slice(0,base.length),base);
  assert.deepEqual(panel.geometry.attributes.position.array.slice(base.length),tail);
  assert.ok(hits(panel)>0 && hits(batch.mesh)>0);
  assert.equal(panel.children.length,0);
  console.log('PASS storefront breach, merged mesh, culling, return and repair');
}

// Keep the warehouse wings on the same rendering and smash path as a
// standard property. These checks also run without the local land pack.
{
  const site=new TradeBuildings(),v=[629359.52,5052533.39];
  const base={id:2931,kind:'large',x:v[0],y:v[1],length:43.66,width:30.26,axisDeg:142,ground:44.16,eave:7.54,ridge:7.85,roof:'flat'};
  const road={halfWidth:4,pts:[[629359,5052470],[629400,5052470]]};
  const complete=(list,roads=[road])=>site.complete(list,roads,list);
  const [kept,wing]=complete([base]);
  assert.equal(kept,base);
  assert.equal(wing.buildingId,base.id);
  assert.equal(wing.id,2932);
  assert.equal(wing.width,33.7);
  assert.equal(wing.length,16.49);
  for(const test of [[{...base,width:30}],[{...base,ground:40}],[{...base,x:base.x+.31}],
      [base,{...base,id:2932}],[base,wing],[base,{...wing,buildingId:undefined}]]){
    assert.deepEqual(complete(test),test);
  }
  const crossing={halfWidth:2.1,pts:[[629379,5052470],[629379,5052550]]};
  assert.deepEqual(complete([base],[crossing]),[base]);
  for(const low of [true,false]) {
    const [,b]=complete([base]),list=[b],spans=new Map();
    const faces=site.fronts(list,low);
    assert.equal(faces.get(b).panels.filter(p=>p[0] && p[1]===1 && p[6]===null).length,20);
    assert.equal(faces.get(b).profile,'gable');
    const angle=b.axisDeg*Math.PI/180, dx=Math.sin(angle), dz=-Math.cos(angle);
    const village=[b.x,b.y],finish=low?10:undefined;
    const batch=new Buildings(list,village,1,0,{},undefined,{value:.2},spans,finish,faces);
    const basePos=batch.mesh.geometry.attributes.position.array.slice();
    assert.equal(spans.get(b).end,basePos.length/3);
    const nose=Math.max(...GT_SPEC.envelope.circles)+GT_SPEC.envelope.radius, d=b.length/2+nose-.12;
    const car={x:dx*d,z:dz*d,y:b.ground,heading:angle+Math.PI,vx:-dx*28,vz:-dz*28,
      speed:28,spec:GT_SPEC,crashDrive:{},onSolidImpact(){}};
    const grid=new BuildingSolids(list,village);
    const crash=new CrashSites(batch,list,village,spans,grid,()=>car,()=>{},true);
    const hits=()=>{
      const p=new THREE.Vector3(dx*(b.length/2+1.3),b.ground+.51,dz*(b.length/2+1.3));
      return new THREE.Raycaster(p,new THREE.Vector3(-dx,0,-dz),0,2.05).intersectObject(batch.mesh,true).length;
    };
    assert.ok(hits()>1,'cladding and end wall');
    grid.resolveSolids(car);
    assert.equal(crash.count,1);
    assert.equal(hits(),0,'end wall and base cladding open together');
    crash.reset();
    assert.deepEqual(batch.mesh.geometry.attributes.position.array,basePos);
    assert.ok(hits()>1);
    batch.mesh.geometry.dispose();batch.mesh.material.dispose();
  }
}

const field = new StreetField([100, 200]);
const profile = { edges: [[0, -4, 6], [16, -5, 7], [32, -4, 6]], curbs: [[3, 29]], wear: [[10, 25]] };
field.add([[100, 200], [100, 216], [100, 232]], [0, 16, 32], profile, 1);
assert.equal(field.height(-3, -4, 6.5), 6.5);
assert.deepEqual(edgesAt(profile, 8), [-4.5, 6.5]);
assert.equal(field.surface(0, 30), null);
assert.equal(field.surface(12, -13), null);
assert.ok(field.affectsTile(-256, -256, 256));
assert.equal(field.affectsTile(64, -64, 32), false);
assert.equal(field.surface(4, -16).curb, false);
field.drawCurbs = true;
const inside = field.surface(4, -16);
assert.equal(inside.half, 6);
assert.equal(inside.signedDist, 3);
assert.equal(field.surface(-2, -16).signedDist, -3);
assert.equal(inside.curb, true);
assert.equal(inside.wornAsphalt, true);
assert.ok(field.excludesTree(106.9, 216));
assert.ok(!field.excludesTree(107.25, 216), 'keep roots outside the asphalt');
assert.ok(!field.excludesTree(100, 239), 'keep trees past the end of the road');
const bytes = new Uint8ClampedArray([128, 60, 2, 0]);
paintSiteSurface(bytes, 0, inside, 128, .1, .05);
assert.deepEqual([...bytes], [158, 120, 130, 0]);
assert.equal(drawnRoadBytes(bytes)[2], 142);
assert.equal(drawnRoadBytes(bytes, new Uint8Array([1]))[2] & 15, 0);
assert.equal(bytes[2] & 15, 2, 'paving appearance never changes tyre contact');
const block = new Uint8ClampedArray(16);
const slice = block.subarray(4, 12);
paintSiteSurface(slice, 0, inside, 128, .1, .05);
assert.equal(drawnRoadBytes(block)[6], 142);
assert.equal(drawnRoadBytes(slice)[2], 142);
paintSiteSurface(slice, 0, { ...inside, curb: false }, 128, .1, .05);
assert.equal(drawnRoadBytes(block)[6], 130, 'later uncurbed junction wins');
assert.equal(drawnRoadBytes(block).buffer, block.buffer);
for (const flags of [0, 1, 3, 4, 5, 18, 66, 130]) {
  const untouched = new Uint8Array([128, 60, flags, 0]);
  assert.equal(drawnRoadBytes(untouched)[2], flags);
}
// The display copy carries a tone only for the street sample that won.
{
  const source=new Uint8ClampedArray(16);
  const lane=source.subarray(4,12), deckMask=Uint8Array.of(1,0);
  lane.set([128,60,2,255,128,72,1,255]);
  const paved={...inside,asphaltTone:.15};
  paintSiteSurface(lane,0,paved,128,.1,.05);
  const base=[158,120,130,255,128,72,1,255];
  assert.deepEqual([...lane],base);
  assert.deepEqual([...drawnRoadBytes(lane,undefined,true)],[158,120,142,38,128,72,1,255]);
  assert.equal(drawnRoadBytes(source,undefined,true)[7],38,'offset within the underlying buffer');
  assert.deepEqual([...drawnRoadBytes(lane,deckMask,true)],[158,120,128,255,128,72,1,255]);
  assert.equal(drawnRoadBytes(lane)[3],255,'keep the fourth channel for sites that use it');
  assert.deepEqual([...lane],base,'keep road flags and driving distances');
  paintSiteSurface(lane,4,paved,128,.1,.05);
  assert.equal(drawnRoadBytes(lane,undefined,true)[7],255,'do not paint over a through road');
  paintSiteSurface(lane,0,{...paved,kind:1,plainPaint:true,curb:false},128,.1,.05);
  assert.deepEqual([...drawnRoadBytes(lane,undefined,true).slice(0,4)],[158,120,65,38]);
  paintSiteSurface(lane,0,{...paved,kind:3,curb:false},128,.1,.05);
  assert.equal(drawnRoadBytes(lane,undefined,true)[3],38,'the through road keeps its own tone');
  paintSiteSurface(lane,0,{...paved,kind:3,curb:undefined},128,.1,.05);
  assert.deepEqual([...drawnRoadBytes(lane,undefined,true).slice(0,4)],[158,120,3,255]);
  for(const value of [undefined,0,NaN,-1,.21]){
    paintSiteSurface(lane,0,{...paved,curb:false,asphaltTone:value},128,.1,.05);
    assert.equal(drawnRoadBytes(lane,undefined,true).buffer,source.buffer);
  }
  for(const wet of [false,true])for(const pavement of [true,false]){
    const terrain=weatherTerrainFragment(summerCanopy(TERRAIN_FRAG),false,wet);
    const mat={fragmentShader:pavement?pavedGroundShader(terrain):terrain};
    field.applyGround(mat);
    const s=mat.fragmentShader, at=s.indexOf('pavementTone > 0.03');
    assert.ok(at>s.indexOf('vec3 asphalt =') && at<s.indexOf('vec3 surface = asphalt;'));
    assert.ok(s.indexOf('pothole(p, density)')>at && s.indexOf('surface = mix(surface, vec3(0.550, 0.400')>at);
    assert.ok(s.slice(0,at).includes('#if !defined(SITE_GRAVEL) && !defined(CAUSEWAY_RIPRAP)'));
  }
}
const startup=readFileSync('web/src/main.ts','utf8');
const foliage=startup.indexOf('const autumn =');
const canopy=startup.indexOf('summerLeaves: autumn && summerLeaves');
for(const pin of ["crownTest.lobed = params.get('crowns')","treeLook.leafy = params.get('leaves')"]){
  const chosen=startup.indexOf(pin);
  assert.ok(chosen>=0 && chosen<foliage && foliage<canopy,'apply tree selections before the first tile');
}
assert.ok(startup.includes("(!!hawkesburySite || AREA.id === 'judique') && summerFoliage(monthNumber, weather.season)"));
for(const [query,expected] of [['',true],['&season=off',false],['&season=winter',false]]){
  const params=new URLSearchParams('playerDate=2026-07-15&playerTime=12:00'+query);
  const weather=weatherSettings(params,{modern:true});
  assert.equal(summerFoliage(+weather.date.slice(5,7),weather.season),expected,'July '+weather.season);
}
for(const month of [5,6,9,10])assert.equal(summerFoliage(month,'date'),month===6 || month===9);
// The alternate styles infer stripes from the brightness of the road.
// Let their own asphalt reach that threshold test, even at the lights.
{
  const junction=new StreetField([628151.016,5052750.5]);
  junction.reevesJunction=[629035.91,5052262.14];
  junction.infield=[32.1,-63.6];
  const saved=artTags.on;
  try{
    for(const style of Object.values(STYLES))for(const wet of [false,true])for(const paved of [false,true]){
      const base=weatherTerrainFragment(summerCanopy(TERRAIN_FRAG),false,wet);
      const shader={fragmentShader:paved?pavedGroundShader(base):base};
      artTags.on=true;
      junction.applyGround(shader);
      const painted=restyle(shader.fragmentShader,style);
      assert.ok(!painted.includes('pavementTone') && !painted.includes('atLights('));
      assert.ok(painted.includes(style.tubs?'vec2 outward = artWay(':style.map?'vec2 away = artWay(':'mark = smoothstep(0.14, 0.34, most)'));
      assert.ok(painted.includes('if (curb) shoulder = 0.0;'),'retain the surveyed verge');
      assert.ok(painted.includes('vec2(32.10, -63.60)) < 33.0) sand *= vec3(0.41, 0.45, 0.51);'),
        'keep the playing surface in every style');
      if(style.clay)assert.ok(painted.includes('artStripe = mark * onRoad'));
    }
  }finally{artTags.on=saved;}
}

const green=summerCanopy(TERRAIN_FRAG);
assert.notEqual(green,TERRAIN_FRAG);
assert.equal(summerCanopy(TERRAIN_FRAG),green);
for(const active of [true,false])for(const wet of [true,false]){
  const uniforms=wet?{rainWet:{value:.2}}:{};
  const mat={fragmentShader:TERRAIN_FRAG};
  Terrain.prototype.applyWeather.call({summerLeaves:active,uniforms},mat);
  assert.equal(mat.fragmentShader,weatherTerrainFragment(active ? summerGround(green) : TERRAIN_FRAG,false,wet));
  assert.equal(pavedGroundShader(mat.fragmentShader).includes('vec3(0.0380, 0.0671, 0.0495)'),active);
}
assert.throws(()=>summerCanopy(TERRAIN_FRAG.replace('vec3 FAR_RED =','vec3 noRed =')));
assert.throws(()=>summerCanopy(TERRAIN_FRAG+'\nvec3 brown = vec3(0.0);'));
const golden=source=>source.split('\n').filter(line=>line.includes('vec3 FAR_RED =') || line.includes('vec3 FAR_YELLOW ='));
assert.equal(golden(green).length,2);
for(const line of golden(green)){
  const [,r,g,b]=line.match(/ = vec3\(([.0-9]+), ([.0-9]+), ([.0-9]+)\)/).map(Number);
  assert.ok(g>r && g>b,'the far hardwoods stay green in summer');
}
const original=TERRAIN_FRAG.split('\n');
assert.equal(green.split('\n').filter((line,i)=>line!==original[i]).length,6);
// Check the actual near and distant blade materials against the ground below.
for(const active of [true,false]){
  const prior=globalThis.document;
  globalThis.document={getElementById:()=>null};
  let grass;
  try{
    grass=new Grass({summerLeaves:active,uniforms:{grassFocus:{value:new THREE.Vector3()}}},'0');
  }finally{
    if(prior===undefined)delete globalThis.document;else globalThis.document=prior;
  }
  const ground=active?summerGround(GROUND_COLOR):GROUND_COLOR;
  const terrain=active?summerGround(green):TERRAIN_FRAG;
  assert.ok(terrain.includes(ground));
  const use=ground.match(/bool summerGrassClass\(float cls\) \{\s*return ([^;]+);/);
  if(active){
    assert.ok(use && ground.includes('if (summerGrassClass(cls))'));
    const eligible=new Function('cls','return '+use[1]);
    for(let cls=0;cls<=13;cls++)assert.equal(eligible(cls),[0,2,3,5,11,13].includes(cls),'summer class '+cls);
  }else assert.equal(use,null);
  assert.equal(ground.includes('albedo *= vec3(0.58, 0.575, 0.86)'),active);
  assert.equal(terrain.includes('vec3 lawn = vec3(0.58, 0.575, 0.86) * mix('),active);
  for(const mat of [grass.material,grass.nearMaterial]){
    assert.ok(mat.vertexShader.includes(ground));
    assert.equal(mat.defines.SUMMER_GRASS===1,active);
    assert.ok(mat.fragmentShader.includes('#ifdef SUMMER_GRASS'));
    assert.ok(mat.vertexShader.includes('vSummerGrass = summerGrassClass(shape.w) ? 1.0 : 0.0;'));
    assert.match(mat.fragmentShader,/if \(vSummerGrass > 0.5\) \{[\s\S]*vDry \* 0.38[\s\S]*\} else\s*#endif\s*\{[\s\S]*vDry \* 0.65/);
    mat.dispose();
  }
  grass.geometry.dispose();
}
for (const source of [TERRAIN_FRAG, pavedGroundShader(TERRAIN_FRAG), green, pavedGroundShader(green)]) {
  const mat = { fragmentShader: source };
  field.applyGround(mat);
  assert.match(mat.fragmentShader, /bool curb = rkind == 14\.0 \|\| rkind == 15\.0;/);
  assert.match(mat.fragmentShader, /if \(curb\) rkind = 16\.0 - rkind;/);
  assert.match(mat.fragmentShader, /if \(curb\) shoulder = 0\.0;/);
  assert.match(mat.fragmentShader,/0.003, 0.013, min\(edge.x, edge.y\)/);
  assert.match(mat.fragmentShader,/asphalt \* 0.66, crack/);
  const start = mat.fragmentShader.indexOf('if (curb) rkind');
  assert.ok(start < mat.fragmentShader.indexOf('float paved = step(rkind'));
}
// Fine road tiles need a whole shoulder's worth of extra samples to
// avoid stopping the gravel at the nearest texel. Tree queries stay tight.
assert.equal(field.surface(10,-16),null);
assert.equal(field.surface(10,-16,0,8)?.kind,2);
assert.equal(field.surface(11,-16,0,8),null);
assert.equal(field.surface(11,-16,0,7)?.kind,2);
assert.equal(field.surface(12,-16,0,7),null);

// A partial rebake must leave a loop intact. Exercise the matching
// contract even in clean-clone CI without installed road data.
{
  const original=[[80,80],[100,85],[121,91]];
  const centreline=[[80,80],[99,85],[122,92]];
  const template={name:'Test row',original,originalLength:Math.hypot(20,5)+Math.hypot(21,6),centreline};
  const raw={id:10,name:'Test row',pts:original,halfWidth:1.5,kind:4,bridge:false};
  const fit=fitCourts([raw],[template]);
  assert.deepEqual(fit.get(10),{...raw,kind:2,pts:centreline});
  assert.deepEqual(fitCourts([{...raw,pts:[...original].reverse()}],[template]).get(10).pts,
    [...centreline].reverse());
  assert.equal(raw.kind,4);
  assert.equal(fitCourts([raw,raw],[template]),undefined);
  assert.equal(fitCourts([raw],[template,{...template,name:'Missing'}]),undefined);
  assert.equal(fitCourts([raw,{...raw,name:'Other'}],[template]),undefined);
  for(const patch of [{kind:2},{bridge:true},{halfWidth:2},{pts:[original[0],original[2]]},
     {pts:[original[0],[100,75],original[2]]},{pts:[original[0],[88,92],original[1],original[2]]}])
    assert.equal(fitCourts([{...raw,...patch}],[template]),undefined);
}
const first = [628079.11, 5053209.34], last = [628592.12, 5053819.53];
const a = [628186.01, 5053535.44], b = [628307.31, 5053625.64];
const pine = [[first, [628140, 5053331], [628125, 5053489], a], [a, [628242,5053589], b],
  [b, [628428, 5053621], [628558,5053790], last]].map((pts, id) => ({
    id, name: 'Pine Ridge Drive', kind: id === 1 ? 3 : 2, pts, halfWidth: id === 1 ? 2.6 : 3, bridge: false,
  }));
const build = (roads, low = false) => townStreets(roads, first, low, [591500, 5103332]);
assert.equal(build([]).surfaces.length, 0);
assert.equal(build([...pine, pine[1]]).surfaces.length, 0, 'ambiguous road match');
assert.equal(build(pine.slice(1)).surfaces.length, 0, 'missing first piece');
assert.equal(build(pine.map(p => ({ ...p, name: 'Other' }))).surfaces.length, 0);
assert.equal(build(pine.map(p => ({ ...p, bridge: true }))).surfaces.length, 0);
const shortenedSpruce = build([{ id:252, name:'Spruce Street', kind:2, halfWidth:3, bridge:false,
  pts:[[628562.4,5053794.21],[629097.31,5053808.54]] }]);
assert.equal(shortenedSpruce.signs.length,0,'changed bend must not place the warning at the end');
assert.ok(!shortenedSpruce.buriedServices.has(252));
const forward = build(pine), reversed = pine.map(p => ({ ...p, pts: [...p.pts].reverse() }));
assert.deepEqual([...forward.buriedServices],[pine[2].id],'keep overhead poles on the lower two sections');
assert.ok(forward.surfaces.length > 0 && forward.lots.length > 0);
const reverse = build(reversed);
assert.deepEqual(reverse.surfaces, forward.surfaces);
assert.deepEqual(reverse.lots, forward.lots);
reverse.applyToRoads(reversed);
assert.equal(railOffset(reversed[0], -1), -5.85);
const onRoad = [...pine];
forward.applyToRoads(onRoad);
const firstPass = structuredClone(onRoad);
forward.applyToRoads(onRoad);
assert.deepEqual(onRoad, firstPass, 'refreshes never double the guardrails');
assert.equal(railOffset(onRoad[0], 1), 5.85);
assert.equal(railOffset(pine[0], 1), 4.2);
assert.equal(pine[0].guardrailRuns, undefined);
assert.equal(forward.sites[0].surface(a[0] - first[0], first[1] - a[1]).paveGravel, true);
assert.ok(build(pine, true).surfaces.length < forward.surfaces.length);
// Sample the actual lower door mesh, installed level-eight height triangles
// and the two-metre paved class cells. The wall footprint alone misses
// garage doors placed over a basement or around the corner from a drive.
function checkNorthApproach(data,kit,roads,village,origin,low) {
  const close=(p,q,d=.2)=>Math.hypot(p.x-q.x,p.z-q.z)<d;
  const primary=roads.roads.find(r=>r.id===235), d=primary.throughLanes.at(-1)[0];
  assert.ok(Math.abs(d-1536.07)<.01);
  // The game uses the same section in both renderers. Don't paint the
  // old double yellow underneath a pocket or an open junction.
  const at=(m,x=0)=>railPoint(primary,m,x);
  const stripes=kit.surfaces.filter(p=>p.street==='Reeves Street' && p.baseEnd===d && p.station>663);
  for (const m of [781,884,1027,1129,1314,1400,1508]) {
    const p=at(m);
    assert.ok(kit.streetFinish.surface(p.x,p.z).plainPaint);
  }
  for (const m of [846,867,888,941,963,989,1241,1281,1312,1404,1453,1473]) {
    const arrows=stripes.filter(p=>p.station===m && p.tint?.[0]===.94 && p.lift===undefined);
    assert.equal(arrows.length,m<1400 ? 5 : 6,'turn arrow at '+m);
    // RoadPaint fans from the first point. A crossed elbow loses a
    // triangle after back-face culling, even if the total area is positive.
    for (const {points} of arrows) for(let i=2;i<points.length;i++) {
      const [[e,n]]=points, [x,y]=points[i-1], [u,v]=points[i];
      assert.ok((x-e)*(v-n)>(y-n)*(u-e)+1e-5);
    }
  }
  const yellow=stripes.filter(p=>p.tint?.[0]===.83);
  assert.ok(yellow.length>375);
  for(const [a,b] of [[906,931],[1333,1355],[1497,1519]]) {
    assert.equal(yellow.some(p=>p.station>=a && p.station<=b),false);
  }
  const check=network=>{
    const world=network.roads, route=world.find(r=>r.id===235);
    const traffic=new AmbientTraffic(network,{heightAt:()=>3},low);
    const tracks=traffic.paths.filter(p=>p.points.includes(route.pts[250]));
    assert.equal(tracks.length,2);
    const graph=buildTourGraph(world), driver=new TourPlanner(graph);
    const rev=route.pts[0][0]!==primary.pts[0][0];
    for(const back of [false,true]){
      const track=tracks.find(p=>(p.points.indexOf(route.pts[250])>p.points.indexOf(route.pts[251]))===(back!==rev));
      for(const [m,to,from] of [[750,4.55,-2.51],[822,4.16,-2.94],[1000,4.9,-2.29],[1146,4.76,-2.1],
          [1290,5.13,-1.92],[1389,5.88,-1.31],[1448,1.81,-1.82]]) {
        const aim=at(m,back ? from : to), centre=at(m), q={};
        track.at(track.alongAt(centre.x,centre.z),1.65,q);
        assert.ok(close(q,aim),'ambient traffic at '+m);
        const edge=graph.edges.find(e=>e.roadId===235 && (e.id>e.twin)===(back!==rev)
          && projectOnEdge(e,centre.x,centre.z,{}).dist<.07);
        const s=projectOnEdge(edge,centre.x,centre.z,{}).s;
        driver.setEdge(edge.id,s);
        driver.nextEdge=graph.nodes[edge.to].outEdges.find(id=>graph.edges[id].roadId===235 && id!==edge.twin);
        assert.ok(driver.nextEdge!==undefined && close(driver.sampleChain(s,1,{}),aim),'straight tour at '+m);
      }
    }
    let turns=0;
    for (const e of graph.edges) {
      for (const id of graph.nodes[e.to].outEdges) {
        const n=graph.edges[id];
        if (e.roadId!==235 && n.roadId!==235 || e.roadId===n.roadId ||
            ![55,139,38,240,98].includes(e.roadId===235?n.roadId:e.roadId))continue;
        driver.setEdge(e.id,0);driver.nextEdge=n.id;
        const left=driver.sampleChain(e.length-.03,1,{});
        const right=driver.sampleChain(e.length+.03,1,{});
        assert.ok(close(left,right,.1),'no jump across '+e.roadName+' to '+n.roadName);
        if(e.roadId===235 && (e.id>e.twin)===rev && n.roadId===139){
          const p=at(1312);
          assert.ok(close(driver.sampleChain(projectOnEdge(e,p.x,p.z,{}).s,1,{}),at(1312,1.78)));
        }
        if(e.roadId===235 && (e.id>e.twin)!==rev && n.roadId===38){
          const p=at(963);
          assert.ok(close(driver.sampleChain(projectOnEdge(e,p.x,p.z,{}).s,1,{}),at(963,1.04)));
        }
        const targetAt=(m,x)=>{
          const p=at(m);
          const t=projectOnEdge(e,p.x,p.z,{});
          assert.ok(t.dist<.05 && close(driver.sampleChain(t.s,1,{}),at(m,x)),'turn from the outside lane at '+m);
        };
        if(e.roadId===235 && (e.id>e.twin)!==rev && n.roadId===98) targetAt(582,-5.7);
        if(e.roadId===235 && (e.id>e.twin)!==rev && n.roadId===139) targetAt(1375,-4.74);
        if(e.roadId===235 && (e.id>e.twin)===rev && n.roadId===55) {
          targetAt(1404,5.88);targetAt(1453,5.35);targetAt(1473,5.13);targetAt(1488,5.12);
          const bend=driver.sampleChain(e.length-16,1,{});
          const offset=projectOnEdge(e,bend.x,bend.z,{}).side;
          assert.ok(offset>5 && offset<5.46,'curve begins inside the right-turn lane');
        }
        driver.setEdge(n.id,.03);
        assert.ok(close(driver.sampleChain(.03,1,{}),right,.001));
        turns++;
      }
    }
    assert.equal(turns,18);

    // Exercise real steering targets and natural branch selection
    // through short splits, long splits and two cuts in one pocket.
    const length=1536.07, station=1344.1;
    const line=(id,name,pts)=>({id,name,kind:2,halfWidth:3,pts});
    const main={...line(235,'Reeves Street',rev?[[length,0],[0,0]]:[[0,0],[length,0]]),
      kind:1,halfWidth:3.6,throughLanes:northLanes(length,!rev),sideJunctions:northJunctions(length,!rev)};
    for (const splits of [[1270],[1326],[1361],[1270,1326]]) {
      const back=splits[0]>station;
      const parts=buildTourGraph([main,...splits.map((x,i)=>line(9007+i,'Side road',[[x,0],[x,50]])),
        line(139,'Macmaster Road',[[station,0],[station,-110]])],[{id:1,kind:'house',x:station,z:-85}]);
      const start=parts.edges.find(e=>e.roadId===235 && (e.id>e.twin)===(rev!==back)
        && Math.abs(e.pts.at(-1)[0]-splits[0])<.1);
      const car={wheelbase:2.7,halfWidth:1,maxSteer:.6,gripLock:.9,cornering:1,surfaceName:'pavement',speed:14};
      const d=new TourPlanner(parts);
      d.setEdge(start.id,0);
      if(!back) assert.ok(Math.abs(d.sampleChain(1281,1,{}).z-1.62)<.05,'inside stripe before solid line');
      for(const cut of splits){
        const e=parts.edges[d.currentEdge];
        assert.ok(Math.abs(e.pts.at(-1)[0]-cut)<.1);
        let last;
        for(const delta of [-3.50001,-3.49999,-.002,.002]) {
          const pose=d.sampleChain(e.length+delta,1,{});
          const cmd=d.stepControl({...car,...pose},Infinity,{});
          if(last && Math.abs(last.delta-delta)<.01) {
            assert.ok(close(last.target,d.tgt,.02),'steering target at '+cut);
            assert.ok(Math.abs(cmd.steer-last.cmd.steer)<.01 && Math.abs(cmd.targetSpeed-last.cmd.targetSpeed)<.02);
          }
          last={delta,cmd,target:{...d.tgt}};
        }
      }
      assert.equal(parts.edges[d.nextEdge].roadId,139);
    }

  };
  check(roads);
  const reverse=data.roads.map(r=>[235,240].includes(r.id)?{...r,pts:[...r.pts].reverse()}:r);
  const back=townStreets(reverse,village,low,origin);
  back.applyToRoads(reverse);
  check(new Roads({...data,roads:reverse},village,{heightAt:()=>3,cartRoads:false}));
  const changed=data.roads.map(r=>r.id===235?{...r,pts:r.pts.map(([x,y],j)=>[x+(j===230 ? .19 : 0),y])}:r);
  townStreets(changed,village,low,origin).applyToRoads(changed);
  assert.equal(changed.find(r=>r.id===235).throughLanes,undefined);
}


function checkGranvilleLink(source,roads,kit,terrain,village,origin,low) {
  const barriers=kit.barriers;
  assert.ok(barriers);
  const checkRoute=network=>{
    const world=network.roads;
    const byId=id=>world.find(r=>r.id===id);
    const graph=buildTourGraph(world);
    const toBridge=graph.edges.filter(e=>e.roadId===55);
    assert.equal(toBridge.length,2);
    const driver=new TourPlanner(graph);
    for (const route of toBridge) {
      const out=route.id<route.twin;
      const exits=graph.nodes[route.to].outEdges.filter(i=>i!==route.twin).map(i=>graph.edges[i].roadId);
      assert.deepEqual(exits,out?[235,235]:[49]);
      const bridge=byId(out?58:56);
      assert.ok(bridge.bridge);
      const lane=new SceneRoad(bridge.pts,0,1);
      for(let m=1;m<28;m+=.5){
        const centre={};
        lane.at(m,0,centre);
        const p=projectOnEdge(route,centre.x,centre.z,{});
        const goal=driver.jump(route.id,p.s,1);
        assert.ok(Math.hypot(goal.x-centre.x,goal.z-centre.z)<.38,'keep each direction on its own deck');
      }
    }
    assert.ok(!graph.edges.some(e=>[50,51,52,53,54,56,57,58].includes(e.roadId)));
    const side=graph.edges.filter(e=>e.roadId===38);
    assert.equal(side.length,4,'keep both segments at Tupper Court');
    const links=side.flatMap(e=>graph.nodes[e.to].outEdges.map(i=>graph.edges[i].roadId));
    assert.equal(links.filter(id=>id===235).length,2,'one open junction with Reeves');
    const at=byId(38);
    const near=Math.min(...at.pts.map(([x,z])=>Math.hypot(x+village[0]-627447.31,village[1]-z-5053513.54)));
    assert.ok(near>19 && near<22,'leave room at the closed end');
    assert.equal(byId(38).pts.length,112);

    // Public starts use the traffic direction of each deck. Reversing
    // its source points must not reverse the allowed direction.
    for(const [id,angle] of [[55,56],[58,57],[56,237],[51,236],[54,228]]) {
      const road=byId(id), [x,z]=road.pts[Math.floor(road.pts.length/2)];
      const choices=roadStarts({e:x+village[0],n:village[1]-z},village,world);
      assert.ok(choices[0].directed && choices[0].distance<.02);
      assert.ok(Math.cos(choices[0].heading-angle*Math.PI/180)>.975);
      const blocked={x:0,z:0,heading:0,placementGuard:p=>{p.heading+=Math.PI;return true;},
        restart(x,z,heading){
          const pose={x,z,heading};
          if(this.placementGuard(pose))Object.assign(this,pose);
        }};
      assert.equal(placeAtStart(blocked,choices[0]),false,'a guard cannot reverse a one-way start');
      assert.equal(blocked.x,0);
    }
    for (const id of [50,52,53,57]) {
      const road=byId(id), [x,z]=road.pts[Math.floor(road.pts.length/2)];
      assert.deepEqual(roadStarts({e:x+village[0],n:village[1]-z},village,[road]),[]);
      const candidates=roadStarts({e:x+village[0],n:village[1]-z},village,world);
      assert.ok(candidates.length && candidates.every(p=>network.nearest(p.x,p.z,.1,r=>r.startDirection!==0)));
      const car=new RecoveryVehicle({root:new THREE.Group()},terrain,network,0);
      car.x=x;car.z=z;
      let targets=0;
      car.tryDryPlace=(x,z)=>{
        assert.ok(network.nearest(x,z,.1,r=>r.startDirection===undefined && !r.bridge));
        return ++targets===2;
      };
      car.respawn();
      assert.equal(targets,2,'nearest and wider fallback both avoid the closed pieces');
    }
  };
  checkRoute(roads);
  const flip=source.roads.map(r=>[38,49,50,51,52,53,54,55,56,57,58,235].includes(r.id)?{...r,pts:[...r.pts].reverse()}:r);
  const back=townStreets(flip,village,low,origin);
  assert.ok(back.barriers);
  back.applyToRoads(flip);
  checkRoute(new Roads({...source,roads:flip},village,terrain));
  for(const id of [38,50,53,56,58,235]){
    const added=source.roads.find(r=>r.id===id);
    for(const changed of [source.roads.filter(r=>r!==added),[...source.roads,{...added,id:9977}]]){
      assert.equal(townStreets(changed,village,low,origin).barriers,undefined,'missing or ambiguous approach '+id);
    }
  }

  const changed=(id,update)=>source.roads.map(r=>r.id===id?{...r,...update(r)}:r);
  const at=id=>source.roads.find(r=>r.id===id);
  for(const list of [
    [...source.roads,{...at(50),id:9977,pts:[[627482.1,5053380.33],[627498.19,5053395.24]]}],
    changed(58,r=>({deckSection:{axis:r.pts.map(([x,y],i)=>[x+2.8*Math.sin(i*Math.PI/7),y-4.2*Math.sin(i*Math.PI/7)])}})),
    changed(53,r=>({pts:r.pts.map(([x,y],i)=>[x+(i===11?1:0),y])})),
    changed(38,r=>({openRange:[5,r.pts.length]})),
  ]) {
    const stale=townStreets(list,village,low,origin);
    assert.equal(stale.barriers,undefined);
    const copy=list.slice();stale.applyToRoads(copy);
    // A stale Granville link cannot change the separate right turns at Reeves.
    assert.ok(copy.every(r=>!r.tourRoute));
    for(const r of copy)assert.equal(r.startDirection,[237,239].includes(r.id)?1:undefined);
  }
  const x=627429.36, y=5053504.61;
  const shed={x,y,length:3,width:3};
  assert.equal(townStreets(source.roads,village,low,origin,[shed]).barriers,undefined);
  const lane={id:9014,kind:4,halfWidth:1.5,name:null,pts:[[x-14,y],[x,y]]};
  assert.equal(townStreets([...source.roads,lane],village,low,origin).barriers,undefined);
  const deck={builtDeckHeight:(x,z)=>5+.017*x+.006*z};
  const look={x:627446-village[0],z:village[1]-5053430};
  barriers.update(look,{heightAt:()=>null},{builtDeckHeight:()=>null},0);
  assert.equal(barriers.group.visible,false);
  barriers.update(look,terrain,deck,0);
  assert.equal(barriers.group.visible,true);
  assert.equal(barriers.lenses.visible,true);
  assert.equal(barriers.lenses.count,3);
  barriers.group.updateMatrixWorld(true);
  const bar=barriers.bar.geometry.attributes.position;
  assert.equal(bar.count,26);
  for(let i=0;i<bar.count;i++) {
    const h=bar.getY(i)-deck.builtDeckHeight(bar.getX(i),bar.getZ(i));
    assert.ok(h>.0319 && h<.0321);
    assert.ok(barriers.bar.geometry.attributes.normal.getY(i)>.99);
  }
  const scene=new PortHawkesburySite(village);
  scene.streetWalls=kit.walls;
  const model=new PortHawkesbury(scene,{exag:1,seaLevel:0},low,[],[],[]);
  assert.equal(barriers.posts.length,15);
  for(const [i,p] of barriers.posts.entries()) {
    assert.ok(kit.walls.includes(p));
    const [x,z]=[p.x,p.z], normal=new THREE.Vector3(Math.cos(p.heading),0,Math.sin(p.heading));
    const along=new THREE.Vector3(Math.sin(p.heading),0,-Math.cos(p.heading));
    if(i<14)for (const m of [-.82,0,.82]){
      const start=new THREE.Vector3(x,3.44,z).addScaledVector(along,m*p.half).addScaledVector(normal,1.1);
      const ray=new THREE.Raycaster(start,normal.clone().negate(),0,1.24);
      assert.ok(ray.intersectObject(barriers.group,true).length,'concrete at the contact '+i+' '+m);
    }
    for (const side of [-1,1]) {
      const start=new THREE.Vector3(x,3,z).addScaledVector(normal,side*(CAR_SPEC.halfLength+p.halfWidth-.31));
      const car={x:start.x,z:start.z,y:3,heading:p.heading-side*Math.PI/2,speed:4,
        vx:-4*side*normal.x,vz:-4*side*normal.z};
      model.resolveSolids(car);
      assert.ok(Math.hypot(car.x-start.x,car.z-start.z)>.27,'approach blocked at '+i+' from '+side);
    }
  }
  const original=barriers.batches.map(r=>r.mesh);
  barriers.update(look,terrain,deck,510);
  assert.ok(!barriers.lenses.visible);
  assert.ok(barriers.batches.every((r,i)=>r.mesh===original[i]));
  barriers.update(look,{heightAt:()=>4},deck,955);
  assert.ok(barriers.batches.every((r,i)=>r.mesh!==original[i]));
  barriers.update({x:0,z:0},terrain,deck,0);
  assert.ok(!barriers.group.visible);
}


async function checkIslandDoors(land,load,village,roads,walls,styles,place) {
  const manifest=load('manifest'),{origin}=manifest;
  const kit=townStreets(roads,village,false,origin,walls,{styles,houses:place.waterfront});
  const roadsOut=townStreets([],village,false,origin,walls,{styles,houses:place.waterfront});
  const noDoors=townStreets(roads,village,false,origin,walls,{styles:{},houses:[]});
  assert.equal(roadsOut.sites.filter(s=>s.contactMesh && s.roadPaint).length,0,'grade only with a surveyed drive');
  assert.equal(kit.sites.length-noDoors.sites.length,22,'match all built garage approaches');
  // Reject stale interior points along with the mail and driveway grades.
  const davis=roads.find(r=>r.id===30);
  const prior=load('props').mailboxes;
  for (const pts of [davis.pts.map((p,i)=>i===15?davis.pts[14]:p),
    davis.pts.map(([x,y],i)=>{
      const offset=i>2 && i<39 ? 2*Math.sin(Math.PI*(i-2)/37) : 0;
      return [x-.93358*offset,y-.35835*offset];
    })]) {
    const broken=townStreets([{...davis,pts}],village,false,origin,walls,{styles,houses:place.waterfront});
    assert.equal(broken.streetFinish,null);
    assert.equal(broken.moveMail(prior),prior);
    assert.ok(!broken.sites.some(s=>s.contactMesh && s.roadPaint));
  }
  const index=load('paved/index'),tiles=new Map(),cover=new Map();
  const paving=new Paved(index,'',village,()=>0,kit.lots);
  function lot(e,n) {
    const i=Math.floor((e-index.origin[0])/2),j=Math.floor((index.origin[1]-n)/2);
    const name=Math.floor(i/128)+'_'+Math.floor(j/128)+'.r8';
    if(!cover.has(name)) {
      const bytes=index.tiles.includes(name)?readFileSync(land+'/paved/'+name):new Uint8Array(128**2);
      assert.equal(bytes.length,128**2);
      cover.set(name,paving.correct(bytes,name));
    }
    return cover.get(name)[j%128*128+i%128];
  }
  async function ground(e,n) {
    const x=e-origin[0],z=origin[1]-n,i=Math.floor(x/256),j=Math.floor(z/256);
    const key=i+'_'+j;
    if(!tiles.has(key)) {
      const decode=f=>terrainPixels(new Blob([readFileSync(land+'/8/'+key+f+'.png')]));
      tiles.set(key,[await decode(''),await decode('.r')]);
    }
    const [field,road]=tiles.get(key),a=2*Math.floor(x%256/2),b=2*Math.floor(z%256/2);
    function height(c,r) {
      const k=4*((b+r)*257+a+c);
      const X=origin[0]-village[0]+256*i+a+c,Z=village[1]-origin[1]+256*j+b+r;
      let value=(field[k]*256+field[k+1])*.01-100;
      const kind=road[k+2]&15;
      for(const site of kit.sites) {
        if(X<site.box[0] || X>site.box[2] || Z<site.box[1] || Z>site.box[3])continue;
        if(site.preserveRoads && kind && kind<=5 && Math.abs(road[k]-128)*.1<road[k+1]*.05+6)continue;
        value=site.height(X,Z,value,8);
      }
      return value;
    }
    const u=(x%256-a)/2,v=(z%256-b)/2;
    return u+v<=1?height(0,0)*(1-u-v)+height(2,0)*u+height(0,2)*v:
      height(2,2)*(u+v-1)+height(0,2)*(1-u)+height(2,0)*(1-v);
  }
  async function door(id,x,n,y,dx,dn,w) {
    const gaps=[];
    for(const k of [-.49,0,.49]) {
      const e0=x+k*dn*w,n0=n-k*dx*w;
      gaps.push(y-1.5*await ground(e0,n0));
    }
    assert.ok(gaps.every(g=>g>=-.015 && g<.21),'sill at '+id+' over grade '+gaps);
    // The approach bends on longer drives. Check both sides of
    // each entrance and the area a car will occupy against the door.
    for(const d of [.25,1.25,2.25,3.25,4.25]) {
      for(const k of [-.28,0,.28]) {
        const surface=lot(x+dx*d+dn*k*w,n+dn*d-dx*k*w);
        assert.ok(surface===1 || surface===2,'unconnected garage at '+[id,k,d]);
      }
    }
  }
  const prev=globalThis.window;globalThis.window={DecompressionStream};
  try {
    for(const id of [1475,1479,1480,1481,1484,1485,1499,1500,1502,1508,
        1522,1538,1539,1542,1543,1550,1564,1571,1581,1585]) {
      const b=walls.find(q=>q.id===id),g=styles[id].attachedGarage;
      const y=1.5*(b.floorGround??b.ground)+.12, heading=(b.axisDeg+(g.end?0:90))*Math.PI/180;
      const geometry=new Buildings([b],village,1.5,0,styles).mesh.geometry;
      const pos=geometry.attributes.position,feet=[];
      for(let i=0;i<pos.count;i++)if(Math.abs(pos.getY(i)-y)<.0001)feet.push([pos.getX(i),pos.getZ(i)]);
      assert.equal(feet.length,3*g.doors,'sill count '+id);
      for(let i=0;i<feet.length;i+=3) {
        const p=feet[i],q=feet[i+1];
        await door(id,village[0]+(p[0]+q[0])/2,village[1]-(p[1]+q[1])/2,y,
          g.side*Math.sin(heading),g.side*Math.cos(heading),g.width);
      }
      geometry.dispose();
    }
    const h=place.waterfront.find(h=>h.style==='maclean');
    const [e,n]=yardPoint(h,-3.72,7.28),a=h.az*Math.PI/180;
    await door('infill',e,n,h.floor*1.5+.09,Math.cos(a),-Math.sin(a),6.48);
    const garage=place.waterfront.find(h=>h.style==='doubleGarage');
    const az=garage.az*Math.PI/180;
    for (const side of [-1,1]) {
      const [east,north]=yardPoint(garage,side*1.8,4.63);
      await door('garage',east,north,garage.floor*1.5+.04,Math.cos(az),-Math.sin(az),3.07);
    }
  } finally {
    if(prev===undefined)delete globalThis.window;else globalThis.window=prev;
    paving.texture.dispose();
  }
}

function checkTamarac(site,faces,roads,village,survey,styles,fronts,low,scale){
  const campus=site.trades.campusWalls(faces);
  assert.equal(campus.length,14);
  const [core,west,east,short]=campus;
  const [upper,lower,door,turn,tail]=campus.slice(9);
  const original=survey.filter(b=>b.buildingId===core.id);
  assert.equal(original.length,9);
  assert.ok(campus.every(b=>b.buildingId===core.id));
  assert.equal(new Set(campus.map(b=>b.id)).size,14);
  const panes=b=>fronts.get(b).panels.filter(p=>p[6]===null);
  assert.equal(panes(west).length,26);
  assert.equal(panes(short).length,4);
  assert.equal(panes(door).length,21);
  assert.equal(panes(upper).length,18);
  for(const b of campus)for(const [end,,a,c,h,k] of fronts.get(b)?.panels??[]){
    assert.ok(a<c && h<k && Math.max(Math.abs(a),Math.abs(c))<=(end?b.width:b.length)/2+.001);
    assert.ok(k<=b.ridge+.001,'wall details below the roof edge');
  }
  const spans=new Map();
  const mesh=new Buildings(campus,village,scale,0,styles,undefined,{value:.5},spans,low?10:undefined,fronts);
  const grid=new BuildingSolids(campus,village);
  assert.equal(spans.size,14);
  assert.equal(grid.solids.length,14);
  assert.ok(mesh.triangles<(low?1280:1850));
  const roof=roofHeights(original.concat(site.trades.porchRoofs),village,scale,0);
  const pos=mesh.mesh.geometry.attributes.position;
  const raw=pos.array.slice();
  for(let i=0;i<pos.count;i++)assert.ok(roof(pos.getX(i),pos.getZ(i))>=pos.getY(i)-.002);
  const vRay=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  for(const [x,y] of [[629316.16,5053451.95],[629316.1,5053452.23],[629316.02,5053451.81]]){
    vRay.ray.origin.set(x-village[0],200,village[1]-y);
    assert.ok(vRay.intersectObject(mesh.mesh,false).length,'join the entrance roof to the angled return');
  }
  const mark=spans.get(door).recess;
  assert.equal(mark.depth,1.86);
  const at=(b,u,v)=>yardPoint({e:b.x,n:b.y,az:b.axisDeg},u,v);
  const angle=door.axisDeg*Math.PI/180;
  for(const u of [-4.32,-1.44,0,1.44,4.32]){
    const [e,n]=at(door,u-.42,door.width/2+2);
    const ray=new THREE.Raycaster(new THREE.Vector3(e-village[0],door.ground*scale+1.49,village[1]-n),
      new THREE.Vector3(-Math.cos(angle),0,-Math.sin(angle)));
    const hits=ray.intersectObject(mesh.mesh,false);
    assert.ok(Math.abs(hits[0].distance-(2+mark.depth-.081))<.004,'glass clear of the older wing');
  }
  // The long angled wall meets the upper classroom block beside its
  // last pair of windows. Check both edges of every pane for overlap.
  for(const b of campus)if(fronts.has(b))for(const [end,sign,a,c,y,z,,offset] of panes(b)){
    const yaw=b.axisDeg*Math.PI/180+(end?0:Math.PI/2);
    const dir=new THREE.Vector3(-sign*Math.sin(yaw),0,sign*Math.cos(yaw));
    for(const t of [.08,.92]){
      const along=a+t*(c-a),out=sign*((end?b.length:b.width)/2+offset+2);
      const [e,n]=at(b,end?out:along,end?along:out);
      const start=new THREE.Vector3(e-village[0],(b.floorGround??b.ground)*scale+(y+z)/2,village[1]-n);
      const hit=new THREE.Raycaster(start,dir).intersectObject(mesh.mesh,false);
      assert.ok(hit.length && Math.abs(hit[0].distance-2)<.004,'window hidden at '+b.id+' '+a+' '+t+' '+hit[0]?.distance);
    }
  }
  if(scale===1){
    const model=new PortHawkesbury(site,{exag:1,seaLevel:0},low,[],survey,faces);
    const front=Math.max(...GT_SPEC.envelope.circles)+GT_SPEC.envelope.radius;
    for(const [b,side,end] of [[upper,-1,false],[lower,-1,false],[door,1,false],[turn,1,true],
      [tail,-1,true],[west,-1,false],[short,1,true]]){
      const sideGap=front-.141;
      const [x,y]=at(b,end?side*(b.length/2+sideGap):0,end?0:side*(b.width/2+sideGap));
      const heading=b.axisDeg*Math.PI/180+(end?0:Math.PI/2)+(side===1?Math.PI:0);
      const dto={x:x-village[0],z:village[1]-y,y:b.floorGround??b.ground,heading,spec:GT_SPEC,
        speed:28,vx:28*Math.sin(heading),vz:-28*Math.cos(heading),onSolidImpact(){}};
      const car={...dto};
      model.resolveSolids(car);
      assert.ok(Math.abs(Math.hypot(car.x-dto.x,car.z-dto.z)-.141)<.003,'school wall contact '+b.id);
      const vehicle={...dto,crashDrive:{displace(){return false;}}},owners=[];
      const smash=new CrashSites(mesh,campus,village,spans,grid,()=>vehicle,()=>{},false);
      smash.onBreach=n=>owners.push(n);
      model.resolveSolids(vehicle);
      grid.resolveSolids(vehicle);
      assert.deepEqual(owners,[core.id]);
      smash.reset();
      assert.deepEqual(pos.array,raw);
    }
    if(!low){
      assert.ok(tamaracSchool(original,original,roads));
      assert.equal(tamaracSchool(faces,survey,roads),undefined);
      for(const item of campus){
        assert.equal(site.trades.campusWalls(faces.filter(b=>b!==item)).length,0);
      }
      const across={id:94621,kind:4,halfWidth:1.6,pts:[at(door,-7,0),at(door,7,0)]};
      assert.equal(tamaracSchool(original,original,roads.concat(across)),undefined);
      const shed={...door,id:99123,buildingId:undefined,width:3,length:4};
      for(const q of [original.slice(1),original.concat(west),original.concat(shed),
        original.map(b=>b.id===east.id?{...b,ridge:b.ridge+.315}:b)]){
        assert.equal(tamaracSchool(q,original,roads),undefined);
        assert.equal(tamaracSchool(original,q,roads),undefined);
      }
      const temp=new TradeBuildings(),rows=temp.complete(original,roads,original);
      assert.equal(temp.campusWalls(rows).length,14);
      temp.complete([],roads,original);
      assert.equal(temp.campusWalls(rows).length,0);
    }
  }
  mesh.mesh.geometry.dispose();
  mesh.mesh.material.dispose();
}

function checkOfficeLot(faces,roads,village,origin,low){
  const survey=(list,source)=>{
    const lots=[],paint=[],cars=[],lamps=[],trees=[],posts=[],mown=[];
    officeParking(source,list,village,origin,low,lots,paint,cars,lamps,trees,posts,(e,n)=>mown.push([e,n]));
    return {lots,paint,cars,lamps,trees,posts,mown};
  };
  const lot=survey(faces,roads);
  assert.deepEqual(lot.cars.map(row=>row.length),[10,7,7,5,5,6,6,4]);
  assert.equal(lot.lamps.length,5);
  assert.equal(lot.trees.length,4);
  assert.equal(lot.posts.length,3);
  const set=townStreets(roads,village,low,origin,faces);
  assert.ok(lot.paint.every(p=>p.points.length>=3 && p.points.flat().every(Number.isFinite)));
  assert.ok(lot.trees.every(p=>set.planting.some(b=>p.x===b.x && p.z===b.z)));
  assert.ok(lot.lamps.every(p=>set.lamps.some(b=>p.east===b.east && p.north===b.north)));
  assert.ok(lot.mown.every(p=>set.lawnAt(...p)));
  assert.deepEqual(set.surfaces.filter(s=>s.street==='Office stalls'),lot.paint.filter(s=>s.street==='Office stalls'));
  const paving=new Paved({version:1,epsg:2961,area:'pointtupper',origin,tileMetres:256,resolution:2,
    side:128,tiles:[]},'',village,()=>0,lot.lots);
  const paved=([e,n])=>{
    const x=Math.floor((e-origin[0])/2),z=Math.floor((origin[1]-n)/2);
    const bytes=paving.local.get(Math.floor(x/128)+'_'+Math.floor(z/128)+'.r8');
    return bytes?.[z%128*128+x%128]===1;
  };
  let blue=0,lines=0;
  for(const {street,points} of lot.paint){
    if(street==='Provincial parking fixtures')continue;
    const area=points.reduce((q,[x,y],i)=>{
      const [u,v]=points[(i+1)%points.length];
      return q+((x-village[0])*(v-village[1])-(u-village[0])*(y-village[1]))/2;
    },0);
    assert.ok(area>0,'face up after cutting on the terrain grid');
    if(street==='Office access')blue+=area;
    if(street==='Office stalls')lines+=area;
    if(street==='Office connector')continue;
    for(const [i,[x,y]] of points.entries()){
      const [u,v]=points[(i+1)%points.length];
      for(let j=0;j<=8;j++)assert.ok(paved([x+(u-x)*j/8,y+(v-y)*j/8]),'paint on pavement');
    }
  }
  assert.ok(Math.abs(blue-8*1.78*1.7)<.001);
  assert.ok(Math.abs(lines-115.322)<.001);
  const cars=lot.cars.flat().map(parkedSolid);
  const objects=[...lot.posts,...lot.trees,...lot.lamps.map(p=>({x:p.east-village[0],z:village[1]-p.north}))];
  for(const [i,car] of cars.entries()){
    const frame={e:car.x+village[0],n:village[1]-car.z,az:car.heading*180/Math.PI};
    for(const x of [-1,1])for(const z of [-1,1])assert.ok(paved(yardPoint(frame,x*car.half,z*car.halfWidth)));
    const c=Math.cos(car.heading),s=Math.sin(car.heading);
    for(const item of cars.slice(0,i).concat(objects)){
      const x=car.x-item.x,z=car.z-item.z;
      assert.ok(Math.abs(s*x-c*z)>car.half+(item.half??.27)+.12 ||
        Math.abs(c*x+s*z)>car.halfWidth+(item.halfWidth??.27)+.12,'free of posts, trunks and other cars');
    }
  }
  paving.texture.dispose();
  if(low)return;
  const road=roads.find(q=>q.id===386);
  const next={...road,id:99990,pts:[[628184,5053008],[628213,5052988]]};
  const wall={...faces[0],id:99993,x:628191,y:5053000,width:12,length:9};
  const [x,y]=yardPoint({e:628257.97,n:5053010.49,az:143},-13,29.25);
  const obstruction={...wall,x,y,width:1.8,length:1.8,axisDeg:143};
  for(const q of [survey(faces.concat(obstruction),roads),survey(faces.filter(b=>b.id!==84),roads),survey(faces.map(b=>({...b})),roads),
    survey(faces,roads.concat(next)),survey(faces.concat(wall),roads)])for(const values of Object.values(q)){
    assert.equal(values.length,0,'leave a changed lot alone');
  }
  const clipped=townStreets(roads.filter(r=>r!==road),village,false,origin,faces);
  assert.ok(!clipped.surfaces.some(p=>p.street==='Office stalls'));
}

function checkServiceYard(roads,buildings,village,origin,low){
  function make(lines,list){
    const walls=[],lots=[],bays=[],paint=[],mown=[];
    fitLaneways(lines,new StreetField(village),[],[],[],[],id=>
      schoolYard(lines,list,id,village,origin,low,paint,lots,bays,walls,[],(e,n)=>mown.push([e,n])));
    return {walls,lots,bays,paint,mown};
  }
  const plan=make(roads,buildings);
  assert.equal(plan.lots.length,6);
  assert.equal(plan.bays.length,1);
  assert.equal(plan.bays[0].length,5);
  assert.equal(plan.walls.length,10);
  // This apron is laid out in the school's frame. Project the
  // large hose coupling into the asphalt beyond the gravel lip.
  const valves=plan.walls.filter(p=>p.half===.171 && p.halfWidth===.188);
  assert.equal(valves.length,1);
  const [valve]=valves;
  const ahead=[valve.x+village[0]+5*Math.sin(valve.heading),village[1]-valve.z+5*Math.cos(valve.heading)];
  const drive=plan.lots[1];
  assert.ok(drive.surface===1 && inCemetery(ahead,[...drive.ring,drive.ring[0]]),'service hydrant faces the asphalt');
  const part=name=>plan.paint.filter(p=>p.street===name);
  const area=pts=>pts.reduce((s,[x,y],i)=>{
    const [e,n]=pts[(i+1)%pts.length];
    return s+((x-village[0])*(n-village[1])-(e-village[0])*(y-village[1]))/2;
  },0);
  for(const [label,expect] of [['School walk',122.5176],['School curbs',19.6987],['School bays',11.1592]]){
    const ground=part(label);
    assert.ok(ground.every(p=>area(p.points)>0));
    assert.ok(Math.abs(ground.reduce((a,p)=>a+area(p.points),0)-expect)<.001,label);
  }
  assert.equal(part('School panels').length>0,!low);
  const kit=townStreets(roads,village,low,origin,buildings);
  assert.deepEqual(kit.surfaces.filter(p=>p.street==='School walk'),part('School walk'));
  assert.ok(kit.bays.some(row=>row.length===5 && row[0].x===plan.bays[0][0].x));
  assert.ok(plan.mown.every(p=>kit.lawnAt(...p)));
  const grid=new Paved({version:1,epsg:2961,area:'pointtupper',origin,tileMetres:256,resolution:2,
    side:128,tiles:[]},'',village,()=>0,plan.lots);
  function hard([e,n]){
    const i=Math.floor((e-origin[0])/2),j=Math.floor((origin[1]-n)/2);
    return grid.local.get(Math.floor(i/128)+'_'+Math.floor(j/128)+'.r8')?.[j%128*128+i%128]===1;
  }
  for(const {points} of part('School bays'))for(const [i,[x,y]]of points.entries()){
    const [a,b]=points[(i+1)%points.length];
    for(let t=0;t<=32;t++)assert.ok(hard([x+(a-x)*t/32,y+(b-y)*t/32]),'park on the apron');
  }
  const occupied=plan.bays[0].map(parkedSolid);
  for(const [index,box] of occupied.entries()){
    const frame={e:box.x+village[0],n:village[1]-box.z,az:box.heading*180/Math.PI};
    for(const u of [-1,1])for(const v of [-1,1])assert.ok(hard(yardPoint(frame,box.half*u,box.halfWidth*v)));
    for(const other of plan.walls.concat(occupied.slice(0,index))){
      const c=Math.cos(box.heading),s=Math.sin(box.heading);
      const x=other.x-box.x,z=other.z-box.z;
      const a=Math.abs(Math.cos(other.heading-box.heading)),b=Math.abs(Math.sin(other.heading-box.heading));
      assert.ok(Math.abs(s*x-c*z)>box.half+a*other.half+b*other.halfWidth+.2 ||
        Math.abs(c*x+s*z)>box.halfWidth+a*other.halfWidth+b*other.half+.2,'clear the posts and adjacent cars');
    }
  }
  const road=roads.find(r=>r.id===386);
  for(const item of occupied.concat(plan.walls)){
    const hit=kit.streetFinish.surface(item.x,item.z);
    assert.ok(!hit || hit.dist>hit.half+Math.hypot(item.half,item.halfWidth),'keep out of traffic');
  }
  grid.texture.dispose();
  if(low)return;
  assert.deepEqual(make(roads.map(r=>r===road?{...r,pts:[...r.pts].reverse()}:r),buildings),plan);
  const closed={...road,id:1e6,pts:[[628267,5052945],[628271,5052942]]};
  const stale=buildings.filter(b=>b.id!==65);
  const box={...stale[0],x:628270,y:5052944,length:3,width:3,id:99999};
  for(const before of [make(roads,stale),make(roads.filter(r=>r!==road),buildings),
    make(roads,buildings.concat(box)),make([...roads,closed],buildings)]){
    for(const rows of Object.values(before))assert.equal(rows.length,0,'do not leave drive details on a changed site');
  }
}

function checkSchoolRear(site,faces,roads,village,survey,styles,fronts,low,scale){
  const trades=site.trades;
  const walls=trades.rearWalls(faces);
  assert.equal(walls.length,11);
  const [gym,west,east,...section]=walls;
  assert.equal(section.length,8);
  const [high,header,slope,door,shed]=section;
  const group=faces.filter(b=>b.buildingId===high.buildingId);
  const original=survey.filter(b=>b.buildingId===high.buildingId);
  assert.ok(group.every(b=>walls.includes(b)));
  assert.equal(group.length,11);
  assert.equal(original.length,3);
  assert.equal(new Set(group.map(b=>b.id)).size,group.length);
  assert.equal(gym.length,48.5);
  assert.ok(original.filter(b=>!trades.keepRoof(b)).length===2);
  assert.equal(fronts.get(slope).profile,'shed');
  assert.equal(fronts.get(door).panels.filter(p=>p[6]===null).length,12);
  assert.equal(fronts.get(slope).panels.filter(p=>p[6]===null).length,5);
  assert.equal(fronts.get(shed).profile,'gable');
  const grid=new BuildingSolids(group,village),spans=new Map();
  const batch=new Buildings(group,village,scale,0,styles,undefined,{value:.5},spans,low?10:undefined,fronts);
  assert.equal(grid.solids.length,group.length);
  assert.equal(spans.size,group.length);
  assert.ok(batch.triangles<(low?550:810));
  const pos=batch.mesh.geometry.attributes.position;
  assert.ok(pos.array.every(Number.isFinite));
  const drone=roofHeights(trades.porchRoofs.concat(original.filter(b=>trades.keepRoof(b))),village,scale,0);
  for(let j=0;j<pos.count;j++){
    assert.ok(drone(pos.getX(j),pos.getZ(j))+.003>=pos.getY(j),'clear the stepped roof and raised glass');
  }
  const along=(b,u,v)=>yardPoint({e:b.x,n:b.y,az:b.axisDeg},u,v);
  const probe=(b,u,v)=>{
    const [x,y]=along(b,u,v);
    return new THREE.Raycaster(new THREE.Vector3(x-village[0],160,village[1]-y),new THREE.Vector3(0,-1,0))
      .intersectObject(batch.mesh,false)[0].point.y;
  };
  assert.ok(Math.abs(probe(slope,1.2,-2.27)-probe(slope,1.2,2.27)+4.54*3.35/slope.width)<.035,
    'roof falls towards the service drive');
  for(const block of [gym,high,section[5],section[6],section[7]]){
    assert.ok(Math.abs(probe(block,1.4,.74)-(block.floorGround??block.ground)*scale-block.ridge)<.015);
  }
  if(scale===1){
    const model=new PortHawkesbury(site,{exag:1,seaLevel:0},low,[],survey,faces);
    const nose=Math.max(...GT_SPEC.envelope.circles)+GT_SPEC.envelope.radius;
    for(const b of [high,slope,door,shed,east,west,gym]){
      const d=b.width/2+nose-.12;
      const [x,y]=b===gym ? along(b,b.length/2+nose-.12,0) :
        along(b,b===east ? 10 : 0,b===west ? d : -d);
      const heading=b.axisDeg*Math.PI/180+(b===gym ? Math.PI : b===west ? -Math.PI/2 : Math.PI/2);
      const v={x:x-village[0],z:village[1]-y,y:b.ground,heading,vx:28*Math.sin(heading),
        vz:-28*Math.cos(heading),speed:28,spec:GT_SPEC,onSolidImpact(){}};
      const car={...v};
      model.resolveSolids(car);
      assert.ok(Math.abs(Math.hypot(car.x-v.x,car.z-v.z)-.12)<.003,'normal contact follows the facade');
      const through={...v,crashDrive:{displace(){return false;}}},owners=[];
      const crash=new CrashSites(batch,group,village,spans,grid,()=>through,()=>{},false);
      crash.onBreach=id=>owners.push(id);
      model.resolveSolids(through);
      grid.resolveSolids(through);
      assert.deepEqual(owners,[gym.id]);
      crash.reset();
    }
    if(!low){
      const [g,w,e]=original;
      const missing=faces.filter(b=>b!==slope);
      assert.equal(trades.rearWalls(missing).length,0);
      const changed=new TradeBuildings();
      const refit=changed.complete(original,roads,original);
      assert.equal(changed.rearWalls(refit).length,11);
      for(const row of [[g,w],[g,w,e,w],[g,{...w,axisDeg:w.axisDeg+1},e],[g,w,{...e,ridge:e.ridge-.2}],
        [g,w,e,{...door,id:99999,buildingId:undefined}],[g,w,e,{...g,id:99998,x:g.x-150}]]){
        assert.equal(schoolRear(row,original,roads),undefined);
        assert.equal(schoolRear(original,row,roads),undefined);
      }
      const lane={kind:4,halfWidth:1.6,pts:[along(slope,-20,0),along(slope,20,0)]};
      assert.equal(schoolRear(original,original,[...roads,lane]),undefined);
      changed.complete([],[],[]);
      assert.equal(changed.rearWalls(refit).length,0);
      assert.ok(original.every(b=>changed.keepRoof(b)));
    }
  }
  batch.mesh.geometry.dispose();
  batch.mesh.material.dispose();
}

// A tree near the middle of a long road or lot can be close to
// its edge even though all the input vertices are a long way off.
function checkPlantingEdges(){
  const village=[680000,5000000];
  const at=(x,z)=>[village[0]+x,village[1]-z];
  const field=new StreetField(village);
  const places=[0,2.71,2.73,5.47,5.49,55,101.53].map((z,i)=>({x:0,z,radius:1,seed:i}));
  const ids=(roads,lots)=>gardenTrees(places,village,field,roads,lots,[]).map(t=>t.seed);
  const p=[at(-800,0),at(800,0)];
  const ring=[at(-400,6),at(400,6),at(400,101),at(-400,101)];
  for(const pts of [p,[...p].reverse()]){
    const road={pts,halfWidth:2};
    assert.deepEqual(ids([road],[]),[2,3,4,5,6]);
    const lot={surface:1,ring};
    assert.deepEqual(ids([road],[lot]),[2,3,6]);
    assert.deepEqual(ids([road],[{...lot,surface:0}]),[2,3,4,5,6]);
    assert.equal(openSite([road],[],...at(0,1),1.04,3,2),false);
    assert.equal(openSite([road],[],...at(0,8),1.04,3,2),true);
  }
  // A wide building can reach across the rotated corner.
  const wall={x:village[0]+24,y:village[1],length:20,width:1};
  assert.equal(openSite([], [wall], ...at(0,0),Math.PI/4,7,7),false);
  wall.x++;
  assert.equal(openSite([], [wall], ...at(0,0),Math.PI/4,7,7),true);
  // Keep the full site test as a reference. The middle of a road can
  // approach the building even when neither end is near the lot.
  const traces=[
    {pts:[at(-26,28),at(-5,8),at(13,3),at(50,61)],halfWidth:1.6},
    {pts:[at(-15,-34),at(64,-19)],halfWidth:0},
    {pts:[at(9,-125),at(9,122)],halfWidth:3.05},
    {pts:[at(67,4),at(72,52)],halfWidth:10.5},
    {pts:[at(45,52),at(45,52)],halfWidth:2},
  ];
  for(const rows of [traces,traces.map(t=>({...t,pts:[...t.pts].reverse()}))]){
    const fits=siteChecks(rows);
    for(let i=0;i<192;i++){
      const args=[i%3?[wall]:[],...at(-33+(i*17)%119,-37+(i*31)%90),.512*i,1+i%6,.34+i%7];
      assert.equal(fits(...args),openSite(rows,...args));
    }
    const edge=siteChecks([rows[3]]);
    assert.equal(edge([], ...at(56,4),0,.15,.15),false);
    assert.equal(edge([], ...at(55.6,4),0,.15,.15),true);
  }
  // Rebuild bounds when the same list moves a road onto the site.
  const revised=[{pts:[at(-12,70),at(12,70)],halfWidth:1}];
  assert.ok(siteChecks(revised)([],...at(0,0),0,1,1));
  for(const p of revised[0].pts)p[1]=village[1];
  assert.ok(!siteChecks(revised)([],...at(0,0),0,1,1));
  const moving={halfWidth:1,pts:[at(-70,20),at(0,30),at(70,20)]};
  assert.deepEqual(ids([moving],[]),[0,1,2,3,4,5,6]);
  moving.pts[1]=at(0,0);
  assert.deepEqual(ids([moving],[]),[1,2,3,4,5,6],'remeasure after a road moves');
  assert.deepEqual(ids([],[{surface:1,ring:[]}]),[0,1,2,3,4,5,6]);
}
checkPlantingEdges();

function checkMotorWindows(faces,village,low){
  const garage=faces.find(b=>b.id===28);
  assert.equal(garage.eave,4.49);
  assert.equal(garage.ridge,7.09);
  for(const scale of [1,1.5,3]){
    const k=new Kit(low,village,()=>assert.fail('shop front uses the wall floor'),true,low);
    const ids=[];
    assert.equal(paintFronts(k,[garage],scale,0,b=>ids.push(b.id)),1);
    assert.deepEqual(ids,[28]);
    const batch=k.parts.get(null),g=mergeGeometries(batch);
    const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true}));
    const pos=g.getAttribute('position'),tint=g.getAttribute('color');
    const triangle=g.getIndex()?.count/3 || pos.count/3;
    assert.ok(triangle<(low ? 205 : 330));
    const az=garage.axisDeg*Math.PI/180,c=Math.cos(az),s=Math.sin(az);
    const base=garage.floorGround*scale;
    const clearance=roofHeights([garage],village,scale,0);
    for(let i=0;i<pos.count;i++){
      const e=pos.getX(i)+village[0]-garage.x,n=village[1]-pos.getZ(i)-garage.y;
      const offset=Math.abs(e*c-n*s),dist=e*s+n*c;
      const roof=garage.ridge-(garage.ridge-garage.eave)*offset/(garage.width/2);
      assert.ok(offset<garage.width/2+.01 && Math.abs(dist-garage.length/2)<1,'stay inside the front wall and canopy');
      assert.ok(clearance(pos.getX(i),pos.getZ(i))>=pos.getY(i),'the canopy stays under the drone roof');
      assert.ok(pos.getY(i)<base+roof+.005,'all the lettering fits under the gable');
    }
    const ray=new THREE.Raycaster();
    function colour(u,y){
      const [e,n]=yardPoint({e:garage.x,n:garage.y,az:garage.axisDeg},garage.length/2+1.81,-u);
      ray.set(new THREE.Vector3(e-village[0],base+y,village[1]-n),new THREE.Vector3(-s,0,c));
      const first=ray.intersectObject(mesh,false)[0];
      assert.ok(first,'front panel at '+[u,y]);
      return new THREE.Color().fromBufferAttribute(tint,first.face.a).getHex();
    }
    for(const x of [-5.44,-.58,3.11,3.99,4.64])assert.equal(colour(x,1.17),0x46555d);
    assert.equal(colour(-3.26,.67),0xe5e3d9);
    assert.equal(colour(.5,1.47),0xab373a);
    assert.equal(colour(1.36,4.28),0x37364b);
    assert.equal(colour(-2.408,4.73),0xe5e3d9,'white stroke above the canopy');
    for(const item of batch)item.dispose();
    g.dispose();mesh.material.dispose();
  }
}

function checkTownCentre(roads,faces,village,origin,kit) {
  const build=(walls,lines=roads)=>{
    const lots=[],paint=[],bays=[],lamps=[],mown=[];
    townCentreLot(lines,259,walls,village,origin,lots,paint,bays,lamps,(x,y)=>mown.push([x,y]),
      lot=>lots.push({...lot,driveway:true}));
    return {lots,paint,bays,lamps,mown};
  };
  const mall=faces.find(b=>b.id===39);
  const {lots,paint,bays,lamps,mown}=build(faces);
  assert.deepEqual(bays.map(q=>q.length),[1,3,3,2,1]);
  assert.equal(lamps.length,1);
  assert.equal(lots.length,4);
  assert.ok(paint.length>240 && paint.length<360 && mown.length>1000);
  assert.deepEqual(kit.surfaces.filter(p=>p.street==='Town Centre'),paint);
  assert.deepEqual(lots.map(q=>[q.surface,!!q.driveway]),[[1,true],[1,true],[0,false],[0,false]]);
  const local=lot=>lot.ring.map(([e,n])=>[e-village[0],village[1]-n]);
  assert.deepEqual(kit.lots.filter(q=>q.driveway).map(local),kit.driveways);
  for(const lot of lots.slice(0,2))assert.ok(kit.driveways.some(ring=>
    ring.length===lot.ring.length && local(lot).every(([x,z],i)=>ring[i][0]===x && ring[i][1]===z)),
    'yard props must clear both Town Centre entrances');
  for(const row of bays)assert.ok(kit.bays.some(p=>p[0].x===row[0].x && p[0].z===row[0].z));
  const land='data/baked/areas/pointtupper/paved/',tiles=new Map();
  const index=JSON.parse(readFileSync(land+'index.json'));
  const layer=new Paved(index,'',village,()=>0,lots);
  function cover(e,n){
    const x=Math.floor((e-index.origin[0])/2),z=Math.floor((index.origin[1]-n)/2);
    const key=Math.floor(x/128)+'_'+Math.floor(z/128)+'.r8';
    if(!tiles.has(key))tiles.set(key,layer.correct(readFileSync(land+key),key));
    return tiles.get(key)[128*(z%128)+x%128];
  }
  for(const p of bays.flat()){
    const q=parkedSolid(p),s=Math.sin(p.heading),c=Math.cos(p.heading);
    const track=p.type===1 ? .84 : .79;
    for(const side of [-track,track])for(const axle of (p.type===1?[1.5,-1.45]:[1.4,-1.35])){
      const x=p.x+s*axle+c*side,z=p.z-c*axle+s*side;
      assert.equal(cover(x+village[0],village[1]-z),1,'parked wheels on asphalt');
      const field=kit.streetFinish.surface(x,z);
      assert.ok(!field||field.dist>field.half+1);
    }
    for(const other of bays.flat()){
      if(other===p)continue;
      const dx=other.x-p.x,dz=other.z-p.z,r=parkedSolid(other);
      assert.ok(Math.abs(s*dx-c*dz)>q.half+r.half || Math.abs(c*dx+s*dz)>q.halfWidth+r.halfWidth);
    }
  }
  const frame={e:mall.x,n:mall.y,az:mall.axisDeg};
  const at=(u,v)=>yardPoint(frame,-mall.length/2-v,u);
  const [x0,y0]=at(7.355,6.02),white=bays[0][0];
  assert.ok(Math.hypot(white.x+village[0]-x0,village[1]-white.z-y0)<.01,'white SUV on the level bay');
  for(const mid of [-20.28,12.22])for(const side of [-1,1]){
    let joined=false;
    for(let v=9;v<=34;v+=.1){
      const [e,n]=at(mid+side*CAR_SPEC.track/2,v),edge=kit.streetFinish.surface(e-village[0],village[1]-n);
      if(edge && edge.dist<=edge.half){
        assert.ok(v>(mid<0?20:28));
        joined=true;
        break;
      }
      assert.equal(cover(e,n),1,'both tyre paths reach Sydney at '+[mid,side,v]);
    }
    assert.ok(joined);
  }
  assert.equal(cover(...at(-3,24.65)),0,'grass on the lip of the lot');
  layer.texture.dispose();
  const rest=faces.filter(q=>q!==mall);
  const [x,y]=at(-4,10),[a,b]=at(12.22,26.5),[u,v]=at(-20.28,20.74);
  for(const change of [build([]),build(rest),build(faces.concat(mall)),build(rest.concat({...mall,width:32.8})),
      build(faces.concat({...mall,id:9876,x,y,length:3,width:3})),
      ...[[a,b],[u,v]].flatMap(([x,y])=>[
        build(faces.concat({...mall,id:9876,x,y,length:3,width:3})),
        build(faces,roads.concat({id:9876,pts:[[x-.7,y],[x+.7,y]],halfWidth:2}))]),
      build(faces,roads.concat({pts:[[x-40,y],[x+40,y]],halfWidth:3}))]){
    assert.ok(Object.values(change).every(q=>!q.length),'a changed site gets no partial parking layout');
  }
}

function checkHaulage(roads,faces,village,origin,low,kit){
  const create=(list=roads,blocks=faces)=>{
    const lots=[],bars=[],bays=[],lights=[],lawn=[];
    const fleet=haulageYard(list,blocks,village,lots,bays,bars,lights,(e,n)=>lawn.push([e,n]));
    return {lots,bars,bays,lights,lawn,fleet};
  };
  const {lots,bars,bays,lights,lawn,fleet}=create();
  assert.equal(fleet.length,8);
  assert.equal(fleet,kit.fleet);
  // Nine parked vehicles share the existing east vehicle mesh. There
  // is only one copy of each body, and the shop sign stays on the wall.
  for(const winter of [true,false]){
    const site=new PortHawkesburySite(village);
    site.fleet=fleet;
    site.streetWalls=kit.walls;
    site.partsDisplay=kit.partsDisplay;
    assert.ok(site.partsDisplay?.sign);
    const terrain={exag:1,seaLevel:0,uniforms:winter?{winterCover:{value:.63}}:{}};
    const town=new PortHawkesbury(site,terrain,low,[],[],[]);
    const cluster=town.clusters.get('east'),mesh=cluster.vehicles;
    const yard=town.yardVehicles,count=yard.attributes.position.count;
    assert.ok(count/3>3000 && count/3<=(low?3500:9300));
    assert.equal(town.wallTriangles,76,'the fixed shop sign');
    assert.equal(town.triangles,town.wallTriangles);
    const b=yard.boundingSphere,{x,z}=b.center;
    const reach=b.radius+(low?350:600);
    const show=d=>town.showNear('east',{x:x+d,z});
    const triangleCount=()=>mesh.geometry.attributes.position?.count??0;
    const before=town.solids.length;
    const van=site.partsDisplay.van;
    const checkContacts=()=>{
      assert.equal(site.streetWalls,kit.walls);
      for(const [e,n] of [[fleet[0][1],fleet[0][2]],[van.e,van.n]]){
        const x=e-village[0],z=village[1]-n;
        const wall=site.streetWalls.find(p=>Math.hypot(x-p.x,z-p.z)<.02);
        assert.ok(wall);
        const body={x:x+.21*Math.cos(wall.heading),z:z+.21*Math.sin(wall.heading),
          heading:wall.heading,speed:0,vx:0,vz:0};
        const clear={...body};
        site.streetWalls=kit.walls.filter(p=>p!==wall);
        town.resolveSolids(clear);
        site.streetWalls=kit.walls;
        assert.deepEqual(clear,body,'no neighbouring body at the test position');
        town.resolveSolids(body);
        assert.ok(Math.hypot(body.x-clear.x,body.z-clear.z)>.6,'solid at the truck and van');
      }
    };
    show(0);
    checkContacts();
    assert.ok(mesh.visible && mesh.castShadow && mesh.receiveShadow);
    assert.equal(triangleCount(),count);
    assert.equal(mesh.geometry.hasAttribute('snowHeight'),winter);
    assert.deepEqual(mesh.geometry.attributes.position.array,yard.attributes.position.array);
    const first=mesh.geometry;
    let retired=0;first.addEventListener('dispose',()=>retired++);
    show(reach+38);
    assert.equal(mesh.geometry,first,'no rebuild when hovering near the limit');
    show(reach+55);
    checkContacts();
    assert.equal(retired,1);
    assert.ok(!mesh.visible && !mesh.castShadow && !mesh.receiveShadow);
    show(reach+4);
    assert.ok(!mesh.visible);
    show(reach-1);
    checkContacts();
    assert.equal(triangleCount(),count);
    if(low){
      const car=bakeParked([{x:x+2,z,heading:0,type:0,colour:0x191a1b}],()=>2);
      if(winter)ensureSnowHeight(car);
      town.boxes.set('eastNorth',[x-2,z-2,x+2,z+2]);
      town.built.set('eastNorth',{vehicles:car});
      show(0);
      assert.equal(triangleCount(),count+car.attributes.position.count,'parked cars and trucks share the draw');
      car.dispose();
    }
    assert.equal(town.solids.length,before,'changing the view does not duplicate contacts');
    yard.dispose();
    town.group.traverse(o=>o.geometry?.dispose());
  }

  assert.deepEqual(fleet.slice(0,3).map(q=>q[0]),['silver','lime','white']);
  assert.equal(bars.length,fleet.length);
  assert.equal(lights.length,1);
  assert.equal(bays.flat().length,1);
  assert.ok(lawn.every(q=>kit.lawnAt(...q)));
  const paving=new Paved({version:1,epsg:2961,area:'pointtupper',origin,tileMetres:256,resolution:2,
    side:128,tiles:[]},'',village,()=>0,lots);
  const rings=[];
  for(const [i,[kind,e,n,az,length,,wheels]] of fleet.entries()){
    const m={e,n,az};
    const s=Math.sin(az*Math.PI/180),c=Math.cos(az*Math.PI/180);
    const contact=bars[i];
    assert.deepEqual(contact,{x:e-village[0],z:village[1]-n,heading:az*Math.PI/180,half:length/2,halfWidth:1.29});
    assert.ok(kit.walls.some(p=>p.x===contact.x && p.z===contact.z && p.heading===contact.heading));
    const ring=bounds({x:e,y:n,axisDeg:az,length,width:contact.halfWidth*2});
    assert.ok(!rings.some(q=>overlap(q,ring)),'leave a gap between the trucks');
    rings.push(ring);
    const gap=(x,z,r)=>{
      const dx=x-contact.x,dz=z-contact.z;
      return Math.hypot(Math.max(0,Math.abs(dx*s-dz*c)-contact.half),Math.max(0,Math.abs(dx*c+dz*s)-contact.halfWidth))>r;
    };
    for(const p of kit.planting)assert.ok(gap(p.x,p.z,p.radius+.09));
    for(const p of kit.lamps)assert.ok(gap(p.east-village[0],village[1]-p.north,.35));
    for(const p of kit.bays.flat())assert.ok(gap(p.x,p.z,2.81));
    const axles=[length/2-1.54,1.38-length/2,2.82-length/2];
    assert.equal(wheels.length,kind==='short'?2:3);
    for(const [j] of wheels.entries())for(const z of [-.99,.99]){
      const [x,y]=yardPoint(m,axles[j],z);
      const u=Math.floor((x-origin[0])/2),v=Math.floor((origin[1]-y)/2);
      const tile=paving.local.get(Math.floor(u/128)+'_'+Math.floor(v/128)+'.r8');
      assert.equal(tile?.[v%128*128+u%128],2,'each tyre sits on the gravel apron');
    }
    for(const scale of [1,1.5,3]){
      const sea=-.2,detail=new Kit(low,village,()=>0,true,low);
      drawFleet(detail,[fleet[i]],scale,sea);
      const taps=wheels.map(()=>[Infinity,Infinity]);
      for(const mesh of detail.parts.get(null)){
        const p=mesh.attributes.position;
        assert.equal(mesh.attributes.snowHeight.count,p.count);
        for(let k=0;k<p.count;k++){
          const dx=p.getX(k)-contact.x,dz=p.getZ(k)-contact.z;
          const x=dx*s-dz*c,z=dx*c+dz*s;
          assert.ok(Math.abs(x)<=contact.half+.12 && Math.abs(z)<=contact.halfWidth+.035,'body within parking space');
          for(let j=0;j<taps.length;j++)if(Math.abs(x-axles[j])<.016 && Math.abs(Math.abs(z)-.99)<.28){
            const side=z<0?0:1;
            taps[j][side]=Math.min(taps[j][side],p.getY(k));
          }
        }
        mesh.dispose();
      }
      for(const [j,ends] of taps.entries())for(const [k,y] of ends.entries()){
        assert.ok(Math.abs(y-(sea+(wheels[j][k]-sea)*scale-.01))<.001,'tyre meets its own side of the axle');
      }
    }
  }
  paving.texture.dispose();
  if(low)return;
  const [,,n]=fleet[0],e=fleet[0][1];
  const wall={...faces[0],x:e,y:n,width:2,length:2,id:90003};
  const road={...roads[0],pts:[[e-3,n-3],[e+3,n+3]],id:90005,name:null};
  const [x,y]=yardPoint({e:629263.33,n:5052324.84,az:38.66},45,32);
  const edge={...wall,x,y};
  const turn={...road,pts:[[x-2,y+1],[x+1,y+2]]};
  for(const q of [create(roads,faces.concat(wall)),create(roads.concat(road)),
      create(roads,faces.concat(edge)),create(roads.concat(turn)),create(roads,faces.map(p=>({...p}))),
      create(roads,faces.filter(p=>p.id!==28))]){
    assert.ok(!q.fleet && !q.lots.length && !q.bars.length && !q.lights.length && !q.bays.length && !q.lawn.length);
  }
  assert.ok(!townStreets(roads.filter(p=>p.id!==281),village,false,origin,faces).fleet);
}

function checkShopYard(roads,walls,village,origin,low,shop,store) {
  const measure=(source,list)=>{
    const lots=[],paint=[],rows=[],plants=[],mown=[];
    const lamps=[],solids=[];
    let parts;
    fitLaneways(source,new StreetField(village),[],[],[],lamps,undefined,side=>{
      parts=shopGrounds(side,source,list,village,origin,lots,paint,rows,plants,(e,n)=>mown.push([e,n]),solids);
    });
    return {lots,paint,rows,plants,mown,lamps,solids,parts};
  };
  const plan=measure(roads,walls);
  assert.equal(plan.lots.length,1);
  assert.equal(plan.plants.length,162);
  assert.equal(plan.rows.length,1);
  assert.equal(plan.rows[0].length,1);
  assert.equal(plan.solids.length,4);
  assert.ok(plan.parts?.sign);
  const size=points=>points.reduce((total,[x,y],i)=>{
    const [e,n]=points[(i+1)%points.length];
    return total+((x-shop.x)*(n-shop.y)-(e-shop.x)*(y-shop.y))/2;
  },0);
  assert.ok(plan.paint.every(p=>size(p.points)>0));
  for(const [colour,target] of [['white',7*.112*Math.hypot(4.91,2.42)],['yellow',5*.21*1.91]]){
    const area=plan.paint.reduce((a,p)=>a+(p.colour===colour?size(p.points):0),0);
    assert.ok(Math.abs(area-target)<.002,'the stall stripes remain continuous');
  }
  const kit=townStreets(roads,village,low,origin,walls);
  assert.deepEqual(kit.surfaces.filter(s=>s.street==='Auto parts stalls'),plan.paint);
  assert.deepEqual(kit.bays.at(-1),plan.rows[0]);
  checkHaulage(roads,walls,village,origin,low,kit);
  checkTownCentre(roads,walls,village,origin,kit);
  checkMotorWindows(walls,village,low);
  assert.deepEqual(kit.partsDisplay,plan.parts);
  const {van,sign}=plan.parts;
  const [body,board,...posts]=plan.solids;
  const frame={e:shop.x,n:shop.y,az:shop.axisDeg};
  const [e,n]=yardPoint(frame,23.19,11.755),[se,sn]=yardPoint(frame,32.85,16.78);
  assert.ok(Math.hypot(van.e-e,van.n-n)<.001,'second stall beside the white car');
  assert.ok(Math.hypot(sign.e-se,sign.n-sn)<.001 && Math.abs(sign.az-34.31)<.01);
  assert.ok(Math.hypot(board.x+village[0]-sign.e,village[1]-board.z-sign.n)<.001);
  const nose=Math.max(...CAR_SPEC.envelope.circles)+CAR_SPEC.envelope.radius;
  for(const direction of [-1,1]){
    const heading=sign.az*Math.PI/180+direction*Math.PI/2;
    const x=Math.sin(heading),z=-Math.cos(heading);
    const drive={x:board.x-x*nose,z:board.z-z*nose,vx:x*3,vz:z*3,heading,speed:3,spec:CAR_SPEC};
    assert.equal(pushOut({...drive},posts,true),0,'a centred car clears both posts');
    assert.ok(pushOut(drive,plan.solids,true)>2.99 && Math.abs(drive.speed)<.001,
      'stop a car before its roof enters the low board');
  }
  assert.ok(plan.solids.every(s=>kit.walls.some(p=>p.x===s.x && p.z===s.z)));
  assert.ok(Math.abs(body.half-2.881)<.001 && Math.abs(body.halfWidth-1.056)<.001);
  for(const [i,dir] of [-1,1].entries()){
    const [x,y]=yardPoint(sign,dir*1.178,0);
    assert.ok(Math.hypot(posts[i].x+village[0]-x,village[1]-posts[i].z-y)<.001);
    for(const light of plan.lamps)assert.ok(Math.hypot(light.east-x,light.north-y)>.46);
  }
  for(const scale of [1,1.5,3]){
    const k=new Kit(low,village,()=>assert.fail('use surveyed floor'),true,low);
    drawPartsDisplay(k,plan.parts,scale,0);
    let triangles=0;
    const axles=[[-1.8,43.035,42.993],[1.84,42.990,42.945]],bottom=[Infinity,Infinity,Infinity,Infinity];
    const sn=Math.sin(body.heading),cs=Math.cos(body.heading);
    for(const g of k.parts.get(null)){
      const pos=g.attributes.position;
      triangles+=pos.count/3;
      assert.equal(pos.count,g.attributes.snowHeight.count);
      for(let i=0;i<pos.count;i++){
        const dx=pos.getX(i)-body.x,dz=pos.getZ(i)-body.z;
        const x=dx*sn-dz*cs,z=dx*cs+dz*sn;
        if(Math.hypot(dx,dz)>5){
          assert.ok(Math.hypot(pos.getX(i)-sign.e+village[0],pos.getZ(i)+sign.n-village[1])<1.36,'keep the sign together');
          continue;
        }
        assert.ok(Math.abs(x)<=body.half+.02 && Math.abs(z)<body.halfWidth+.036);
        for(const [j,[axle]] of axles.entries())if(Math.abs(axle-x)<.02 && Math.abs(Math.abs(z)-.91)<.17){
          const slot=2*j+(z>0?1:0);
          bottom[slot]=Math.min(bottom[slot],pos.getY(i));
        }
      }
      g.dispose();
    }
    assert.ok(triangles<(low?485:720));
    for(const [i,h] of [43.035,42.993,42.990,42.945].entries())assert.ok(Math.abs(bottom[i]-h*scale+.009)<.001);
  }
  const bay=plan.lots[0].ring;
  const car=plan.rows[0][0];
  assert.equal(car.type,0);
  assert.equal(car.colour,0xe8e8e5);
  assert.ok(Math.cos(car.heading-body.heading)>.9999);
  const left=yardPoint({e:shop.x,n:shop.y,az:shop.axisDeg},20.25,11.755);
  assert.ok(Math.hypot(car.x+village[0]-left[0],village[1]-car.z-left[1])<.001,'the white car is nearest the container');
  const separation=Math.abs((body.x-car.x)*Math.cos(car.heading)+(body.z-car.z)*Math.sin(car.heading));
  assert.ok(separation>body.halfWidth+parkedSolid(car).halfWidth+.46);
  for(const u of [-body.half,body.half])for(const z of [-body.halfWidth,body.halfWidth])
    assert.ok(inCemetery(yardPoint(van,u,z),bay.concat([bay[0]])),'van inside the second space');
  const paved=new Paved({version:1,epsg:2961,area:'pointtupper',origin,tileMetres:256,resolution:2,
    side:128,tiles:[]},'',village,()=>0,plan.lots);
  for(const strip of plan.paint)for(const [j,pt] of strip.points.entries()){
    assert.ok(inCemetery(pt,bay.concat([bay[0]])),'each stripe lies fully on the shop lot');
    const next=strip.points[(j+1)%strip.points.length];
    for(let i=0;i<=16;i++){
      const e=pt[0]+(next[0]-pt[0])*i/16,n=pt[1]+(next[1]-pt[1])*i/16;
      const u=Math.floor((e-origin[0])/2),v=Math.floor((origin[1]-n)/2);
      const tile=paved.local.get(Math.floor(u/128)+'_'+Math.floor(v/128)+'.r8');
      assert.equal(tile?.[v%128*128+u%128],1,'the paving grid also covers the ends of the stripes');
    }
  }
  paved.texture.dispose();
  for(const tree of plan.plants){
    assert.ok(kit.planting.some(t=>t.x===tree.x && t.z===tree.z));
    for(const l of plan.lamps){
      assert.ok(Math.hypot(tree.x+village[0]-l.east,village[1]-tree.z-l.north)>tree.radius+.36);
    }
  }
  for(const p of plan.rows[0]){
    const {heading,x,z}=p;
    const a=Math.sin(heading),b=Math.cos(heading);
    for(const s of [-1,1])for(const t of [-1,1]){
      const point=[x+village[0]+s*a*2.35+t*b*.95,village[1]-z+s*b*2.35-t*a*.95];
      assert.ok(inCemetery(point,bay.concat([bay[0]])),'corners inside the asphalt');
    }
    assert.ok(Math.abs((body.x-x)*b+(body.z-z)*a)>2.45,'leave room to open a door');
  }
  if(low)return;
  const changed=roads.map(r=>r.id===281?{...r,pts:r.pts.slice().reverse()}:r);
  assert.deepEqual(measure(changed,walls),plan);
  const omitted=measure(roads.filter(r=>r.id!==281),walls);
  assert.ok(!omitted.plants.length && !omitted.rows.length && !omitted.paint.length);
  const [x,y]=yardPoint({e:shop.x,n:shop.y,az:shop.axisDeg},24,9);
  const blocked={...shop,x,y,id:8080,length:3,width:3};
  for(const next of [walls.filter(p=>p!==store),walls.filter(p=>p!==shop),walls.concat(store),walls.concat(blocked)]){
    const q=measure(roads,next);
    assert.ok(!q.parts && !q.solids.length && !q.rows.length && !q.lots.length && !q.paint.length,'no lot without both pieces or on another building');
  }
}

function checkDropoff(faces,roads,village,origin,low){
  const inspect=(list=faces,source=roads)=>{
    const lots=[],paint=[],bays=[],signs=[],trees=[],mown=[];
    let supports;
    fitLaneways(source,new StreetField(village),[],[],[],[],undefined,undefined,(entry,bus)=>{
      supports=schoolParking(entry,bus,source,list,village,origin,low,lots,paint,bays,signs,trees,(e,n)=>mown.push([e,n]));
    });
    return {lots,paint,bays,signs,trees,mown,supports};
  };
  const lot=inspect(),kit=townStreets(roads,village,low,origin,faces);
  assert.deepEqual(lot.bays.map(row=>row.length),[6]);
  assert.equal(lot.trees.length,5);
  assert.ok(lot.mown.every(([e,n])=>kit.lawnAt(e,n)));
  assert.ok(lot.trees.every(t=>kit.planting.some(q=>t.x===q.x && t.z===q.z)));
  assert.ok(kit.bays.some(row=>row.length===6 && row[0].x===lot.bays[0][0].x));
  assert.deepEqual(kit.surfaces.filter(p=>['Tamarac stalls','Tamarac hatching','Tamarac access','Tamarac walk'].includes(p.street)),lot.paint);
  const fitted=roads.filter(r=>r.id===356);
  kit.applyToRoads(fitted);
  const net=new Roads({roads:fitted},village,{heightAt:()=>3,cartRoads:false});
  const sign=resolveObservedSigns(net.roads,village,true,lot.signs);
  assert.equal(sign.length,1);
  assert.equal(sign[0].roadId,356);
  assert.equal(sign[0].entry.kind,'stop');
  assert.ok(Math.abs(sign[0].yaw+6.3*Math.PI/180)<.001,'face drivers leaving the car park');

  const posts=lot.supports([],[],()=>false);
  assert.deepEqual(posts.map(p=>[p.road,p.transformer]),[[356,false],[676,true]]);
  const all=kit.addSupports([],[],()=>false);
  assert.ok(posts.every(p=>all.some(q=>p.x===q.x && p.y===q.y)));
  assert.deepEqual(lot.supports(posts,[],()=>false),posts);
  assert.deepEqual(lot.supports([],[],()=>true),[]);
  const [a,b]=posts;
  const actual=(poles,serviceDrops=[])=>new Props({serviceDrops,crs:'EPSG:2961',mailboxes:[],communityBoxes:[],poles},village,
    {cartRoads:false,low,exag:1,seaLevel:0,heightAt:()=>3,surfaceAt:()=>({level:3})});
  const placed=actual(posts);
  for(const [i,h] of [9.73,10.31].entries()){
    assert.ok(Math.abs(placed.poleSites[i].height-h)<.001);
    const part=placed.pole(i).find(p=>p.shape==='pole');
    const stem=placed.templates.get('pole').attributes.position;
    let top=-Infinity;
    for(let j=0;j<stem.count;j++){
      const point=new THREE.Vector3().fromBufferAttribute(stem,j).applyMatrix4(part.matrix);
      top=Math.max(top,point.y);
    }
    assert.ok(Math.abs(top-h)<.001,'drawn pole reaches the measured height');
  }
  const parts=placed.pole(1);
  const y=part=>part.matrix.elements[13],half=part=>part.matrix.elements[5]/2;
  const [can,lid]=parts.filter(p=>p.key==='transformer');
  const pins=parts.filter(p=>p.key==='insulator');
  const lower=pins.find(p=>y(p)<8),arm=parts.find(p=>p.key==='crossarm' && y(p)>8);
  assert.ok(y(lower)+half(lower)<y(can)-half(can),'transformer clears the lower insulator');
  assert.ok(y(lid)>y(can) && y(lid)-half(lid)<=y(can)+half(can) && y(lid)+half(lid)<y(arm)-half(arm));
  const lit=actual([{...a,light:true}]);
  const lights=lit.pole(0).filter(p=>p.key==='lamp');
  assert.ok(lights.length===2 && Math.abs(y(lights[1])-(7.82+a.extension))<.001);
  for(const mesh of lit.templates.values())mesh.dispose();
  assert.ok([...placed.cells.values()].every(c=>!c.wires.length),'separate overhead feeds');
  assert.equal(actual([{...a,extension:undefined}]).poleSites[0].height,9.5);
  for(const extension of [NaN,-.1,'1'])assert.throws(()=>actual([{...a,extension}]),/Invalid/);
  const orphan={road:356,n:0,building:99,x:a.x+8,y:a.y+11,height:5,ground:null,groundX:a.x+7,groundY:a.y+11};
  assert.ok([...actual(posts,[orphan]).cells.values()].every(c=>!c.wires.length),'unmatched drop stays unconnected');
  for(const mesh of placed.templates.values())mesh.dispose();
  assert.deepEqual(lot.supports([], [{index:0,to:[b.x,b.y]}],()=>false),[a]);
  for(const p of posts)for(const t of kit.planting){
    assert.ok(Math.hypot(p.x-village[0]-t.x,village[1]-p.y-t.z)>t.radius+.21,'posts clear the shrubs');
  }
  const paving=new Paved({version:1,epsg:2961,area:'pointtupper',origin,tileMetres:256,resolution:2,
    side:128,tiles:[]},'',village,()=>0,lot.lots);
  const paved=([e,n])=>{
    const x=Math.floor((e-origin[0])/2),z=Math.floor((origin[1]-n)/2);
    const bytes=paving.local.get(Math.floor(x/128)+'_'+Math.floor(z/128)+'.r8');
    return bytes?.[z%128*128+x%128]===1;
  };
  const area=new Map();
  for(const {street,points} of lot.paint){
    let total=0;
    for(const [i,[x,y]] of points.entries()){
      const [u,v]=points[(i+1)%points.length];
      total+=((x-village[0])*(v-village[1])-(u-village[0])*(y-village[1]))*.5;
      if(street==='Tamarac walk')continue;
      for(let j=0;j<=8;j++)assert.ok(paved([x+(u-x)*j/8,y+(v-y)*j/8]),'paint stays on asphalt');
    }
    assert.ok(total>0);
    area.set(street,(area.get(street)??0)+total);
  }
  assert.ok(Math.abs(area.get('Tamarac stalls')-45.5023)<.001);
  assert.ok(Math.abs(area.get('Tamarac hatching')-(low?19.1714:29.6618))<.001);
  assert.ok(Math.abs(area.get('Tamarac access')-2.1176)<.001);
  for(const t of lot.trees)assert.ok(!paved([village[0]+t.x,village[1]-t.z]),'plant in the islands');
  const cars=lot.bays.flat().map(parkedSolid);
  for(const [i,car] of cars.entries()){
    const at={e:car.x+village[0],n:village[1]-car.z,az:car.heading*180/Math.PI};
    for(const x of [-1,1])for(const z of [-1,1])assert.ok(paved(yardPoint(at,x*car.half,z*car.halfWidth)));
    const c=Math.cos(car.heading),s=Math.sin(car.heading);
    for(const item of cars.slice(0,i)){
      const x=car.x-item.x,z=car.z-item.z;
      assert.ok(Math.abs(s*x-c*z)>car.half+item.half+.15 ||
        Math.abs(c*x+s*z)>car.halfWidth+item.halfWidth+.15,'separate spaces');
    }
  }
  paving.texture.dispose();
  if(low)return;
  const moved=roads.map(r=>[356,676].includes(r.id)?{...r,pts:[...r.pts].reverse()}:r);
  const reverse=inspect(faces,moved);
  for(const k of ['paint','bays','signs','lots','trees'])assert.deepEqual(lot[k],reverse[k]);
  const wall={...faces[0],id:98173,x:b.x,y:b.y,width:3,length:3};
  const east=schoolDrive(faces)[2];
  const [x,y0]=yardPoint({e:east.x,n:east.y,az:east.axisDeg},6.32,-33.26);
  const fringe={...wall,x,y:y0,width:1,length:3,axisDeg:east.axisDeg};
  for(const q of [inspect(faces.concat(wall)),inspect(faces.concat(fringe)),inspect(faces.map(p=>({...p}))),
      inspect(faces,roads.filter(p=>p.id!==356)),inspect(faces,roads.filter(p=>p.id!==676))]){
    assert.equal(q.supports,undefined);
    assert.ok(!q.paint.length && !q.lots.length && !q.trees.length && !q.bays.length && !q.signs.length && !q.mown.length);
  }
}

function checkBusWalk(faces,roads,village,origin,low){
  const group=schoolDrive(faces);
  assert.equal(group.length,14);
  const make=(list=roads,parts=faces)=>{
    const plants=[],walls=[],paint=[],lamps=[],mown=[];
    let lane,loop;
    fitLaneways(list,new StreetField(village),[],[],[],[],undefined,undefined,(entry,bus)=>{
      lane=entry;loop=bus;
      busWalk(entry,bus,list,parts,village,origin,low,paint,plants,walls,lamps,(e,n,mow)=>{if(mow)mown.push([e,n]);});
    });
    return {lane,loop,plants,walls,paint,lamps,mown};
  };
  const raw=make(),{lane,loop}=raw;
  assert.equal(lane.id,356);
  assert.equal(loop.id,676);
  const slabs=raw.paint.filter(p=>p.street==='Bus loop walk');
  const curbs=raw.paint.filter(p=>p.street==='Bus loop curb');
  assert.ok(curbs.length>440);
  let length=0;
  for(const {points:[a,b,c,d],heights:[bottom,end,z,y]} of curbs){
    assert.equal(a,d);
    assert.equal(b,c);
    assert.ok(bottom<0 && end<0 && z>0 && y>0);
    length+=Math.hypot(a[0]-b[0],a[1]-b[1]);
    for(const [p,h] of [[a,y],[b,z]]){
      const [x,n]=lane.point(77.82,5.82),dist=Math.hypot(p[0]-x,p[1]-n);
      if(dist<.97)assert.ok(h<.043,'drop at the crossing');
    }
  }
  assert.ok(length>430 && length<463);
  const joints=raw.paint.filter(p=>p.street==='Bus loop joint');
  const area=points=>points.reduce((sum,[x,y],i)=>{
    const [a,b]=points[(i+1)%points.length];
    return sum+((x-village[0])*(b-village[1])-(a-village[0])*(y-village[1]))*.5;
  },0);
  const covers=([e,n])=>slabs.some(({points})=>points.every(([x,y],i)=>{
    const [a,b]=points[(i+1)%points.length];
    return (a-x)*(n-y)-(b-y)*(e-x)>=-1e-8;
  }));
  const total=slabs.reduce((m,p)=>m+area(p.points),0);
  assert.ok(total>550.1 && total<550.45);
  assert.equal(joints.length>0,!low);
  for(const p of [...slabs,...joints])assert.ok(area(p.points)>.000001,'concrete faces up');
  for(const [a,places] of [[lane,[76,79,98,110,125,142,155,167]],[loop,[9,24,38,45,63,77,83,121,134]]]){
    for(const m of places){
      assert.ok(covers(a.point(m,a.edge(m)+.93)),'walking line follows the kerb');
      assert.ok(!covers(a.point(m,0)),'centre of the lane stays clear');
    }
  }
  for(const m of [84,87,91,94])assert.ok(!covers(lane.point(m,lane.edge(m)+.68)),'driveway opening');
  assert.equal(raw.lamps.length,1);
  assert.equal(raw.walls.length,29);
  assert.equal(raw.plants.length,166);
  for(const p of raw.plants)assert.ok(!covers([p.x+village[0],village[1]-p.z]));
  for(const axis of [lane.id,loop.id]){
    const flip=roads.map(r=>r.id===axis?{...r,pts:[...r.pts].reverse()}:r);
    const reverse=make(flip);
    for(const key of ['walls','paint','lamps','plants'])assert.deepEqual(reverse[key],raw[key]);
    const stale=make(roads.map(r=>r.id===axis?{...r,halfWidth:2.3}:r));
    assert.ok(!stale.paint.length && !stale.walls.length && !stale.plants.length);
  }
  const [x,y]=lane.point(122,5);
  const added={...group[0],id:9100,x,y,width:2,length:2};
  for(const parts of [faces.filter(p=>p!==group[0]),faces.concat(group[1]),faces.concat(added),
      faces.map(b=>b===group[10]?{...b}:b)]){
    const q=make(roads,parts);
    assert.ok(!q.paint.length && !q.walls.length && !q.plants.length && !q.mown.length && !q.lamps.length);
  }
  const crossing={...roads[0],id:97301,halfWidth:2.4,name:null,pts:[[x-320,y],[x+320,y]]};
  const blocked=make(roads.concat(crossing));
  assert.ok(!blocked.paint.length && !blocked.plants.length,'a long crossing still blocks the walk');
  const plan=townStreets(roads,village,low,origin,faces);
  assert.ok(raw.plants.every(p=>plan.planting.some(t=>t.x===p.x && t.z===p.z)));
  assert.ok(raw.mown.every(([x,y])=>plan.lawnAt(x,y)));
  assert.deepEqual(plan.surfaces.filter(p=>p.street==='Bus loop walk'),slabs);
}

function checkProvincialWalks(faces,roads,village,origin,low){
  const make=(walls,list=roads)=>{
    const grass=[],paint=[],lights=[],trees=[];
    provincialWalks(list,walls,village,origin,low,(e,n)=>grass.push([e,n]),paint,lights,trees);
    return {grass,paint,lights,trees};
  };
  const raw=make(faces);
  assert.ok(raw.grass.length>1000);
  assert.equal(raw.lights.length,4);
  assert.equal(raw.trees.length,13);
  const walk=raw.paint.filter(p=>p.street==='Provincial walk');
  const beds=raw.paint.filter(p=>p.street==='Lamp bed');
  assert.equal(beds.length,4*(low?24:56));
  assert.equal(walk.some(p=>p.lift>.06),!low);
  const area=points=>points.reduce((sum,[x,y],j)=>{
    const [e,n]=points[(j+1)%points.length];
    return sum+(x-village[0])*(n-village[1])-(e-village[0])*(y-village[1]);
  },0)*.5;
  const slabs=walk.filter(p=>p.lift===.052);
  assert.ok(slabs.length>60);
  const total=slabs.reduce((m,p)=>m+area(p.points),0);
  assert.ok(total>101 && total<101.15,'area of the six measured walks');
  assert.ok(walk.every(p=>p.lift===.052 || p.lift===.061));
  const door=faces.find(q=>q.id===84);
  for(const depth of [11.01,11.79,12.55]){
    const [e,n]=yardPoint({e:door.x,n:door.y,az:door.axisDeg},-9.42,depth);
    assert.ok(slabs.some(({points})=>points.every(([x,y],j)=>{
      const [u,v]=points[(j+1)%points.length];
      return (u-x)*(n-y)-(v-y)*(e-x)>=-1e-8;
    })),'reach the open end of the slope between its rails');
  }
  for(const p of walk)assert.ok(area(p.points)>0,'concrete faces up');
  for(const l of raw.lights){
    assert.equal(l.kind,'plain-lantern');
    assert.ok(beds.some(p=>p.levelAt[0]===l.east && p.levelAt[1]===l.north));
  }
  const same=(plan)=>{
    const list=plan.surfaces.filter(p=>p.street==='Provincial walk' || p.street==='Lamp bed');
    assert.deepEqual(list,raw.paint);
    assert.ok(raw.grass.every(([e,n])=>plan.lawnAt(e,n)));
    for(const v of [9.12,9.76,10.4]){
      assert.ok(plan.lawnAt(...yardPoint({e:door.x,n:door.y,az:door.axisDeg},38.41,v)),'clear the end of the side path');
    }
    assert.ok(!plan.lawnAt(...yardPoint({e:door.x,n:door.y,az:door.axisDeg},36,14)),'leave the far corner alone');
    for(const tree of raw.trees)assert.ok(plan.planting.some(t=>t.x===tree.x && t.z===tree.z));
  };
  same(townStreets(roads,village,low,origin,faces));
  const flip=roads.map(r=>r.id===386?{...r,pts:[...r.pts].reverse()}:r);
  same(townStreets(flip,village,low,origin,faces));
  const drift=roads.map(r=>r.id===386?{...r,halfWidth:2.6}:r);
  assert.ok(!townStreets(drift,village,low,origin,faces).surfaces.some(p=>p.street==='Provincial walk' || p.street==='Lamp bed'));
  const hall=faces.find(b=>b.id===84);
  const point=(u,v)=>yardPoint({e:hall.x,n:hall.y,az:hall.axisDeg},u,v);
  const [x,y]=point(-8,15);
  const lift=faces.find(b=>b.buildingId===hall.id);
  const [u,v]=point(-12,9.9);
  const blocked=provincialShaft([hall],[hall,{...hall,id:8003,x:u,y:v,length:1.5,width:1.5}],roads);
  assert.equal(blocked.steps.length,0);
  for(const q of [make([hall,blocked.shaft]),make([hall,{...lift}]),make([hall,{...lift,shape:'tank'}]),
      make(faces.filter(p=>p!==hall)),make(faces.filter(p=>p.buildingId!==hall.id)),
      make(faces.concat(hall)),make(faces.concat({...hall,id:8000,x,y,length:5,width:5})),
      make(faces,roads.concat({halfWidth:1.5,pts:[point(-10,17),point(18,17)]}))]){
    assert.deepEqual(q,{grass:[],lights:[],trees:[],paint:[]});
  }
}

function checkFieldHouse(faces,survey,roads,village,styles,fronts,low,scale){
  const roof=survey.find(b=>b.id===2549),b=faces.find(b=>b.id===roof.id);
  assert.ok(roof && b && b!==roof && b.site?.id===roof.id);
  assert.deepEqual([roof.length,roof.width,b.length,b.width],[14.74,11.04,12.9,7.44]);
  const map=(u,v)=>yardPoint({e:b.x,n:b.y,az:b.axisDeg},u,v);
  const front=fronts.get(b),grid=new BuildingSolids([b],village);
  assert.equal(grid.solids.length,1);
  const wall=grid.solids[0];
  assert.deepEqual([wall.half,wall.halfWidth],[6.45,3.72]);
  assert.ok(front && front.lowerRoof && front.lowerRoof.sheets.length===(low ? 12 : 54));
  assert.equal(front.panels.filter(p=>p[6]==='#4c94e4').length,1);
  assert.equal(front.panels.filter(p=>p[6]==='#b6b59f').length,2);
  const level=(b.floorGround??b.ground)*scale;
  const tops=roofHeights([roof],village,scale,0);
  for(const [points]of front.lowerRoof.sheets){
    for(const [u,v,h]of points){
      const [x,y]=map(u,v);
      assert.ok(tops(x-village[0],village[1]-y)>=level+h,'aerial clearance over the counter');
    }
  }
  const ranges=new Map();
  const batch=new Buildings([b],village,scale,0,styles,undefined,{value:.4},ranges,low?10:undefined,fronts);
  assert.ok(batch.mesh.geometry.attributes.position.array.every(Number.isFinite));
  const span=ranges.get(b);
  assert.equal(span.base,level);
  assert.equal(span.end,batch.mesh.geometry.attributes.position.count);
  const a=b.axisDeg*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
  function ray(u,v,y,dx,dy,dz){
    const [e,n]=map(u,v);
    const origin=new THREE.Vector3(e-village[0],level+y,village[1]-n);
    const caster=new THREE.Raycaster(origin,new THREE.Vector3(dx,dy,dz));
    return caster.intersectObject(batch.mesh,false)[0]?.distance;
  }
  for(const x of [-2.78,2.69]){
    assert.ok(Math.abs(ray(-8.45,x,.41,s,0,-c)-1.927)<.005,'west door');
  }
  assert.ok(Math.abs(ray(3.29,-6.72,1.32,c,0,s)-2.938)<.005,'counter shutter');
  assert.ok(ray(2,-5,6,0,-1,0)<3.45,'roof over the counter');
  assert.ok(ray(2,-5,1,c,0,s)>1.16,'no wall under the eave');
  batch.mesh.geometry.dispose();batch.mesh.material.dispose();
  if(!low || scale!==1)return;
  const trial=new TradeBuildings();
  const draw=(list,source=survey,lines=roads)=>{
    const fitted=trial.complete(list,lines,source);
    return fitted.find(p=>p.id===roof.id);
  };
  assert.ok(draw([roof])?.site);
  const now=draw([roof]);
  assert.ok(trial.fronts([now],true).has(now));
  assert.equal(trial.fronts([{...now,width:now.width-.5}],true).size,0);
  for(const change of [{x:roof.x+.25},{y:roof.y-.22},{axisDeg:99},{kind:'house'},
      {width:11.4},{length:14.64},{eave:2.96},{ridge:5},{ground:15.6},
      {floorGround:16},{footprint:roof.footprint.slice(1)},{site:roof},{shape:'block'},{roof:'flat'},{buildingId:roof.id}]){
    const other={...roof,...change};
    assert.equal(draw([other]),other);
    assert.equal(draw([roof],[other]),roof);
  }
  assert.equal(draw([roof,roof]),roof);
  const wing={...roof,id:-776,buildingId:roof.id,x:roof.x+100};
  assert.equal(draw([roof,wing]),roof);
  assert.equal(draw([roof],[roof,wing]),roof);
  assert.equal(draw([roof],[roof,roof]),roof);
  assert.equal(draw([roof],[roof,{...roof,id:9212,x:roof.x+6,width:2,length:2}]),roof);
  const cut=[map(-20,-5),map(20,-5)],safe=[map(-20,-20),map(20,-20)];
  const spur={id:9915,name:'New track',kind:4,halfWidth:1.4,pts:cut};
  for(const extra of [spur,{...spur,pts:safe,tourRoute:{pts:cut}}]){
    assert.equal(draw([roof],survey,roads.concat(extra)),roof);
  }
  assert.equal(trial.fronts([now],true).size,0);
}

function checkHillside(site,faces,roads,village,survey,styles,origin) {
  const additions=site.trades.outsideRoofs;
  assert.equal(additions.length,9);
  const deck=faces.find(b=>b.buildingId===440), step=faces.find(b=>b.buildingId===437);
  assert.ok(deck && step && deck.id!==step.id && deck.length>6.1 && step.length>1.6);
  const houses=faces.filter(b=>[437,438,439,440,442].includes(b.id));
  const home=houses.find(b=>b.id===440);
  assert.equal(houses.length,5);
  assert.equal(home.floorGround,deck.ground);
  const grid=new BuildingSolids([deck,step],village);
  assert.equal(grid.solids.length,2);
  for (const [i,item] of [deck,step].entries()){
    assert.ok(Math.abs(grid.solids[i].half*2-item.length)<.001);
    assert.ok(Math.abs(grid.solids[i].halfWidth*2-item.width)<.001);
  }
  const driveway=townStreets(roads,village,true,origin,faces).lots.find(q=>q.driveway &&
    Math.hypot(q.ring[0][0]-626477.11,q.ring[0][1]-5054515.13)<.05);
  assert.equal(driveway?.surface,2);
  const a=deck.axisDeg*Math.PI/180;
  for(const [x,y] of driveway.ring.slice(2)){
    const reach=(x-deck.x)*Math.cos(a)-(y-deck.y)*Math.sin(a);
    assert.ok(Math.abs(reach-deck.width/2+.08)<.002,'gravel meets the threshold');
  }
  for(const scale of [1,1.5,3])for(const low of [true,false]){
    if(scale===1)checkProvincialWalks(faces,roads,village,origin,low);
    if(scale===1)checkBusWalk(faces,roads,village,origin,low);
    if(scale===1)checkDropoff(faces,roads,village,origin,low);
    if(scale===1)checkServiceYard(roads,faces,village,origin,low);
    if(scale===1)checkOfficeLot(faces,roads,village,origin,low);
    const fronts=site.trades.fronts(faces,low,scale);
    checkFieldHouse(faces,survey,roads,village,styles,fronts,low,scale);
    assert.equal(fronts.size,162,'field house, shops, hillside, Waye, Ryans, Bourinot, waterfront, plaza, public buildings, Straitview, Nova Court and Grants');
    checkSchoolRear(site,faces,roads,village,survey,styles,fronts,low,scale);
    checkTamarac(site,faces,roads,village,survey,styles,fronts,low,scale);
    {
      const shop=faces.find(b=>b.id===211);
      const containers=faces.filter(b=>b.buildingId===shop.id);
      assert.equal(containers.length,1);
      const [store]=containers;
      assert.ok(!survey.some(b=>b.id===store.id));
      const group=[shop,store],wall=fronts.get(shop);
      assert.equal(wall.panels.filter(p=>p[6]===null).length,3,'two windows and the entrance');
      assert.ok(wall.panels.filter(p=>p[6]===null).every(p=>p[0] && p[1]===1),'the side is blind');
      assert.ok(wall.strokes.length>10 && fronts.get(store).panels.length>=20);
      assert.ok(wall.strokes.some(([end,side,ps,colour])=>end && side===1 && colour==='#ecb542' &&
        inCemetery([2.306,3.3165],ps.concat([ps[0]]))),'gold parts lettering above the shop');
      const pos=(a,b)=>yardPoint({e:shop.x,n:shop.y,az:shop.axisDeg},a,b);
      const roof=roofHeights(site.trades.porchRoofs,village,scale,0);
      const [e,n]=pos(9.02,12.11);
      assert.ok(Math.abs(roof(e-village[0],village[1]-n)-store.ground*scale-store.ridge)<.003);
      const grid=new BuildingSolids(group,village),spans=new Map();
      assert.equal(grid.solids.length,2);
      const batch=new Buildings(group,village,scale,0,styles,undefined,undefined,spans,low?10:undefined,fronts);
      const angle=shop.axisDeg*Math.PI/180,dx=Math.sin(angle),dz=-Math.cos(angle);
      for(const [offset,y,distance] of [[4.86,.4,1.846],[6.18,1.34,1.859],[2.83,1.44,1.859],[-5,1.1,1.958]]){
        const [east,north]=pos(shop.length/2+2,offset);
        const r=new THREE.Raycaster(new THREE.Vector3(east-village[0],shop.floorGround*scale+y,village[1]-north),
          new THREE.Vector3(-dx,0,-dz));
        assert.ok(Math.abs(r.intersectObject(batch.mesh,false)[0].distance-distance)<.004,'the trim leaves the shop glass clear');
      }
      if(scale===1){
        checkShopYard(roads,faces,village,origin,low,shop,store);
        const before=faces.filter(b=>b!==store);
        const model=new PortHawkesbury(site,{exag:1,seaLevel:0},true,[],survey,faces);
        const nose=Math.max(...GT_SPEC.envelope.circles)+GT_SPEC.envelope.radius;
        for(const b of group){
          const [x,y]=yardPoint({e:b.x,n:b.y,az:b.axisDeg},b.length/2+nose-.12,0);
          const v={x:x-village[0],z:village[1]-y,y:b.floorGround??b.ground,
            heading:angle+Math.PI,vx:-28*dx,vz:-28*dz,speed:28,spec:GT_SPEC,onSolidImpact(){}};
          const car={...v};
          model.resolveSolids(car);
          assert.ok(Math.abs(Math.hypot(car.x-v.x,car.z-v.z)-.12)<.003,'meet the end wall');
          const through={...v,crashDrive:{displace(){return false;}}};
          const broken=new CrashSites(batch,group,village,spans,grid,()=>through,()=>{},false);
          const owners=[];
          broken.onBreach=id=>owners.push(id);
          model.resolveSolids(through);
          grid.resolveSolids(through);
          assert.deepEqual(owners,[shop.id]);
          broken.reset();
        }
        assert.equal(site.trades.partsWalls(before).length,0);
        assert.equal(site.trades.partsWalls([store]).length,0);
        assert.ok(partsShop(before,survey,roads));
        assert.equal(partsShop(faces,survey,roads),undefined,'duplicate store');
        const [x,y]=pos(9,12);
        const stale={...shop,id:8011,x,y,width:3,length:3};
        assert.equal(partsShop(before,survey.concat(stale),roads),undefined,'blocked survey');
        assert.equal(partsShop(before.concat(stale),survey,roads),undefined,'blocked lot');
        for(const patch of [{kind:'shed'},{x:shop.x+1},{width:19},{axisDeg:39},{floorGround:45},{eave:3.5}]){
          const changed=list=>list.map(b=>b.id===shop.id?{...b,...patch}:b);
          assert.equal(partsShop(changed(before),survey,roads),undefined,'changed shop');
          assert.equal(partsShop(before,changed(survey),roads),undefined,'changed source');
        }
        for(const v of [10,-10]){
          const route={kind:2,halfWidth:3,pts:[pos(-19,v),pos(19,v)]};
          assert.equal(partsShop(before,survey,roads.concat(route)),undefined,'new road by the shop');
        }
      }
      batch.mesh.geometry.dispose();
      batch.mesh.material.dispose();
    }
    {
      const hall=faces.find(b=>b.id===84);
      const wings=faces.filter(b=>b.buildingId===hall.id);
      assert.equal(wings.length,1);
      const [shaft]=wings;
      assert.ok(shaft.id!==hall.id && !survey.some(b=>b.id===shaft.id));
      const face=fronts.get(hall);
      assert.equal(face.panels.filter(p=>p[6]===null && p[7]>.5 && p[7]<.6).length,37);
      assert.equal(face.panels.filter(p=>!p[0] && p[1]===1 && p[6]===null && p[4]<0).length,18);
      assert.ok(face.wall!==fronts.get(shaft).wall);
      const plan=roofHeights(site.trades.porchRoofs,village,scale,0);
      const at=(u,d)=>yardPoint({e:hall.x,n:hall.y,az:hall.axisDeg},u,d);
      const [east,north]=at(-1.78,-hall.width/2-shaft.width+.04);
      assert.ok(Math.abs(plan(east-village[0],village[1]-north)-shaft.ground*scale-shaft.ridge)<.002);
      const steps=site.trades.provincialSteps(faces);
      assert.equal(steps.length,4);
      assert.equal(site.trades.provincialSteps([hall]).length,0);
      const decks=face.blocks.filter(([l,r,z,w])=>l===-2.27 && r===.53 && z>=9.4 && w-z>.2);
      assert.equal(decks.length,11);
      for(let i=1;i<decks.length;i++){
        assert.ok(decks[i][5]<decks[i-1][5] && Math.abs(decks[i][2]-decks[i-1][3])<.0001);
      }
      assert.ok(Math.abs(decks.at(-1)[3]-12.59)<.0001);
      const lips=face.blocks.filter(([l,r,z,w])=>l===-2.27+.012 && r===.53-.012 && w-z<.051);
      assert.equal(lips.length,low ? 0 : 11,'inset treads do not compete with the sides of the steps');
      const stairPosts=face.blocks.filter(([l,r,z,w,lo,hi])=>l> -2.27 && r<.53 && z>=9.37 && w<12.62 && hi-lo>1 && r-l<.065);
      assert.ok(stairPosts.length>=9);
      for(const [,,,d,y] of stairPosts){
        const tread=decks.find(q=>q[2]<=d-.028 && q[3]>d-.028);
        assert.ok(tread && y<=tread[5],'embed each stair post in the concrete');
      }
      const ramp=face.sheets.filter(([q,c])=>c==='#c8c4bb' && q[0][2]!==q[2][2]).map(([q])=>q);
      assert.equal(ramp.length,3);
      assert.equal(ramp[0][0][2],ramp[1][0][2]);
      assert.equal(ramp[1][2][2],ramp[2][2][2]);
      for(const [u,d,top] of [[-13,9.8,1.63],[-9.36,12.54,1.38],[-1.4,12.55,2.207],[3.48,11.77,1]]){
        const [e,n]=at(u,d);
        assert.ok(plan(e-village[0],village[1]-n)>=hall.floorGround*scale+top,'the drone clears the ramp rails');
      }
      const solids=new BuildingSolids([hall,shaft],village);
      assert.equal(solids.solids.length,2);
      assert.ok(Math.abs(solids.solids[1].halfWidth*2-2.81)<.001);
      const spans=new Map();
      const batch=new Buildings([hall,shaft],village,scale,0,styles,undefined,undefined,spans,low?10:undefined,fronts);
      const az=hall.axisDeg*Math.PI/180;
      for(const side of [-1,1]){
        const panes=face.panels.filter(p=>!p[0] && p[1]===side && p[6]===null && p[7]>.5 && p[7]<.6);
        assert.equal(panes.length,side<0?19:18);
        for(const [,,left,right,y] of panes){
          const [x,n]=at((left+right)/2,side*(hall.width/2+1.5));
          const ray=new THREE.Raycaster(new THREE.Vector3(x-village[0],hall.floorGround*scale+y+.27,village[1]-n),
            new THREE.Vector3(-side*Math.cos(az),0,-side*Math.sin(az)));
          const depth=ray.intersectObject(batch.mesh,false)[0]?.distance;
          assert.ok(Math.abs(depth-.992)<.002,'each dormer pane clears the roof and the lift');
        }
      }
      const [u,v]=at(11.61,-hall.width/2-1.5);
      const pipe=new THREE.Raycaster(new THREE.Vector3(u-village[0],hall.floorGround*scale+2.65,village[1]-v),
        new THREE.Vector3(Math.cos(az),0,Math.sin(az)));
      assert.ok(Math.abs(pipe.intersectObject(batch.mesh,false)[0].distance-1.364)<.001,'keep rain pipes between the windows');
      if(scale===1){
        const pair=[hall,shaft];
        const district=new PortHawkesbury(site,{exag:scale,seaLevel:0},true,[],survey,faces);
        let car;
        const hits=[],opened=[];
        const crash=new CrashSites(batch,pair,village,spans,solids,()=>car,(_point,_speed,through)=>opened.push(through),false);
        crash.onBreach=id=>hits.push(id);
        const nose=Math.max(...GT_SPEC.envelope.circles)+GT_SPEC.envelope.radius;
        for(const [b,side] of [[hall,1],[shaft,-1]]){
          const dx=side*Math.cos(az),dz=side*Math.sin(az);
          const d=b.width/2+nose-.14;
          const [x,y]=yardPoint({e:b.x,n:b.y,az:b.axisDeg},b===hall ? 16 : 0,side*d);
          const start={x:x-village[0],z:village[1]-y,y:b.floorGround??b.ground,spec:GT_SPEC,
            heading:az-side*Math.PI/2,speed:28,vx:-28*dx,vz:-28*dz,onSolidImpact(){}};
          car={...start};
          district.resolveSolids(car);
          assert.ok(Math.abs(Math.hypot(car.x-start.x,car.z-start.z)-.14)<.006,'ordinary traffic meets each wall');
          car={...start,crashDrive:{displace(){return false;}}};
          district.resolveSolids(car);
          assert.equal(car.x,start.x);
          assert.equal(car.z,start.z);
          solids.resolveSolids(car);
          assert.equal(crash.count,1);
        }
        assert.deepEqual(opened,[true,true],'both walls can break');
        assert.deepEqual(hits,[hall.id],'one property in Smash');
        crash.reset();
        const dx=Math.cos(az),dz=Math.sin(az);
        const noseAt=(d)=>{
          const [x,y]=at(-.87,hall.width/2+nose+d);
          return {x:x-village[0],z:village[1]-y,y:hall.floorGround,spec:GT_SPEC,
            heading:az-Math.PI/2,speed:28,vx:-28*dx,vz:-28*dz,onSolidImpact(){}};
        };
        for(const [u,d] of [[-.87,12.59],[-8.65,12.59],[-12.46,10.99],[2.92,11.94]]){
          const [x,y]=at(u,d+nose-.2);
          for(const smash of [false,true]){
            car={...noseAt(0),x:x-village[0],z:village[1]-y};
            if(smash)car.crashDrive={displace(){return false;}};
            district.resolveSolids(car);
            assert.ok(Math.abs(Math.hypot(car.x-x+village[0],car.z+y-village[1])-.2)<.006,'concrete stays solid');
          }
        }
        const start=noseAt(12.59-hall.width/2-.2);
        car={...start};
        district.resolveSolids(car);
        assert.ok(Math.abs(Math.hypot(car.x-start.x,car.z-start.z)-.2)<.006,'the bottom step stops the car');
        // From inside, breach the wall at speed. The cutter should
        // open the sill and leave the cast concrete beyond it intact.
        const [doorE,doorN]=at(-.87,4.7);
        car={x:doorE-village[0],z:village[1]-doorN,y:hall.floorGround,spec:GT_SPEC,
          heading:az+Math.PI/2,speed:28,vx:28*dx,vz:28*dz,onSolidImpact(){},crashDrive:{displace(){return false;}}};
        for(let i=0;i<4 && !crash.count;i++){
          car.x+=car.vx/120;
          car.z+=car.vz/120;
          district.resolveSolids(car);
          solids.resolveSolids(car);
        }
        assert.equal(crash.count,1);
        const [a,b]=at(-.645,7.951);
        const down=new THREE.Raycaster(new THREE.Vector3(a-village[0],hall.floorGround+1.5,village[1]-b),
          new THREE.Vector3(0,-1,0));
        const deck=down.intersectObject(batch.mesh,true)[0]?.distance;
        assert.ok(Math.abs(deck-.293)<.002,'door breach leaves concrete under the landing contact');
        const [x,y]=at(-.42,hall.width/2+2.5);
        const ray=new THREE.Raycaster(new THREE.Vector3(x-village[0],hall.floorGround+1.663,village[1]-y),
          new THREE.Vector3(-dx,0,-dz));
        assert.ok(ray.intersectObject(batch.mesh,false)[0].distance>16.2,'no buried gable across the opening');
        crash.reset();
      }
      batch.mesh.geometry.dispose();
      batch.mesh.material.dispose();
      if(low && scale===1){
        const before=faces.filter(b=>b!==shaft);
        assert.ok(provincialShaft(before,survey,roads));
        assert.equal(provincialShaft(faces,survey,roads),undefined);
        for(const patch of [{y:hall.y+1},{floorGround:undefined},{axisDeg:121},{eave:7},{id:10},{width:14.4}]){
          const change=list=>list.map(b=>b.id===hall.id?{...b,...patch}:b);
          assert.equal(provincialShaft(change(before),survey,roads),undefined);
          assert.equal(provincialShaft(before,change(survey),roads),undefined);
        }
        assert.equal(provincialShaft(before,survey.concat(hall),roads),undefined);
        assert.equal(provincialShaft(before,[],roads),undefined);
        const turn={kind:4,halfWidth:1.5,pts:[at(-14,11.43),at(-10,11.43)]};
        assert.equal(provincialShaft(before,survey,roads.concat(turn)).steps.length,0,'omit the entire ramp for a later driveway');
        const road={halfWidth:1.5,pts:[at(-8,-9),at(10,-9)]};
        assert.equal(provincialShaft(before,survey,roads.concat(road)),undefined);
        assert.equal(site.trades.provincialWalls(before).length,0);
        assert.equal(site.trades.provincialWalls(faces.filter(b=>b!==hall)).length,0);
        for(const [u,w,d] of [[-28,28,8],[17,23,-7.8],[-2,3,10.16]]){
          const cut={kind:3,halfWidth:2.6,pts:[at(u,d),at(w,d)]};
          assert.equal(provincialShaft(before,survey,roads.concat(cut)),undefined,'a road cut would leave a detached lift');
        }
      }
    }
    {
      const mall=faces.find(b=>b.id===37);
      const row=fronts.get(mall);
      const pieces=faces.filter(b=>b.buildingId===mall.id);
      const corner=pieces.find(b=>Math.abs(b.axisDeg-69.96)<.03);
      assert.ok(corner && corner.id!==mall.id && !survey.some(b=>b.id===corner.id));
      assert.equal(pieces.length,8);
      const cornerFront=fronts.get(corner);
      assert.equal(fronts.get(pieces.find(b=>b.id===3180)).panels.filter(p=>p[6]===null).length,8);
      assert.equal(fronts.get(pieces.find(b=>b.id===3183)).panels.filter(p=>p[6]===null).length,3);
      const dock=fronts.get(pieces.find(b=>b.id===3181));
      assert.equal(dock.panels.filter(p=>p[0] && p[1]===-1 && p[6]==='#c6b89b').length,2);
      assert.equal(cornerFront.panels.filter(p=>p[6]===null).length,4);
      const joined=roofHeights(site.trades.porchRoofs,village,scale,0);
      const [roofE,roofN]=yardPoint({e:corner.x,n:corner.y,az:corner.axisDeg},0,-5.7);
      assert.ok(Math.abs(joined(roofE-village[0],village[1]-roofN)-corner.ground*scale-corner.ridge)<.002);
      const perimeter=new BuildingSolids(pieces,village);
      assert.equal(perimeter.solids.length,pieces.length);
      if(low && scale===1){
        const off=[];
        marketWalk(survey,()=>false,{quad(){off.push(1);}},low);
        assert.equal(off.length,0,'no market walk over missing tiles');
        for(const quality of [true,false]){
          let emitted=0;
          marketWalk(survey,([e])=>e>=628364,{quad(points){
            assert.ok(points.every(([e])=>e>=628364),'a missing tile behind the curb breaks the slab');
            emitted++;
          }},quality);
          assert.ok(emitted>30,'keep the rest of the market walk');
        }
        const colour=new Set();
        marketWalk(survey,()=>true,{quad(points,c){assert.equal(points.length,4);colour.add(c);}},low);
        assert.equal(colour.size,2);
        const blocks=site.trades.shopWalls(faces);
        assert.equal(blocks.length,5);
        assert.equal(site.trades.shopWalls(faces.filter(b=>b!==corner)).length,0);
        const before=faces.filter(b=>b!==corner);
        const old=marketCorner(before,survey,roads);
        assert.ok(old && old.corner.buildingId===mall.id);
        assert.equal(marketCorner(faces,survey,roads),undefined,'a second entrance would overlap');
        assert.equal(marketCorner(before.filter(b=>b.id!==3180),survey,roads),undefined,'need both wings');
        assert.equal(marketCorner(before,survey.concat([mall]),roads),undefined,'ambiguous mall');
        const duplicate=list=>list.map(b=>b.id===3181?{...b,id:3178}:b);
        assert.equal(marketCorner(duplicate(before),duplicate(survey),roads),undefined,'separate dock and market');
        for(const id of [3178,3181]){
          const lifted=before.map(b=>b.id===id ? {...b,floorGround:50} : b);
          assert.equal(marketCorner(lifted,survey,roads),undefined,'keep missing or changed wings clear');
        }
        // A change behind the shop can suppress the corner. The
        // arcade posts must never outlive the contacts of the row.
        const verifyArcade=(list,expected)=>{
          const trial=new TradeBuildings();
          const live=trial.complete(list,roads,survey);
          const lit=trial.fronts(live,low,scale);
          const present=live.find(b=>b.id===mall.id);
          const fitted=!!lit.get(present)?.arcade;
          assert.equal(fitted,expected);
          assert.equal(fitted,trial.shopWalls(live).includes(present));
          if(expected){
            const trimmed=live.filter(b=>b.buildingId!==mall.id || Math.abs(b.axisDeg-69.96)>.03);
            assert.equal(trial.shopWalls(trimmed).length,0);
            assert.ok(!trial.fronts(trimmed,low,scale).get(present)?.arcade);
            assert.ok(trial.fronts(live,low,scale).get(present)?.arcade);
          }
        };
        verifyArcade(before,true);
        verifyArcade(before.map(b=>b.id===3181?{...b,floorGround:50}:b),false);
        const street={halfWidth:1.5,pts:[[corner.x-15,corner.y],[corner.x+15,corner.y]]};
        assert.equal(marketCorner(before,survey,roads.concat([street])),undefined,'keep a later street clear');
      }
      assert.equal(row.arcade.depth,2.71);
      assert.equal(row.blocks.filter(([l,r])=>r-l<.13).length,36);
      assert.ok(row.panels.filter(p=>p[6]===null && p[7]<-2.5).length>=30);
      assert.equal(row.panels.filter(p=>p[6]===null && p[4]>mall.eave).length,16);
      const plan=roofHeights(site.trades.porchRoofs,village,scale,0);
      const point=(u,w)=>yardPoint({e:mall.x,n:mall.y,az:mall.axisDeg},u,w);
      const [mx,my]=point(33,9);
      assert.ok(Math.abs(plan(mx-village[0],village[1]-my)-mall.ground*scale-7.492)<.002);
      const spans=new Map();
      const body=new Buildings([mall],village,scale,0,{styles,study:'wall-shadows',low},
        undefined,{value:.3},spans,low?10:undefined,fronts);
      const buffer=body.mesh.geometry.attributes;
      assert.equal(spans.get(mall).end,buffer.position.count);
      for(const key of ['position','snowHeight'])assert.ok(buffer[key].array.every(Number.isFinite));
      assert.ok(body.triangles<(low ? 1400 : 3200),'plaza cost '+body.triangles);
      const az=mall.axisDeg*Math.PI/180;
      const [x,n]=point(-3.53,mall.width/2+1);
      const ray=new THREE.Raycaster(new THREE.Vector3(x-village[0],mall.ground*scale+1.49,village[1]-n),
        new THREE.Vector3(-Math.cos(az),0,-Math.sin(az)));
      const contact=ray.intersectObject(body.mesh,false)[0]?.distance;
      assert.ok(contact>3.59 && contact<3.74,'glass behind the footway '+contact);
      ray.ray.origin.y=mall.ground*scale+3.75;
      assert.ok(ray.intersectObject(body.mesh,false)[0].distance<1,'fascia over the footway');
      const [officeE,officeN]=point(20.62,mall.width/2+1);
      ray.ray.origin.set(officeE-village[0],mall.ground*scale+5.84,village[1]-officeN);
      const upstairs=ray.intersectObject(body.mesh,false)[0]?.distance;
      assert.ok(upstairs>3.59 && upstairs<3.66,'the upper panes are visible behind the sign '+upstairs);
      const original=buffer.position.array.slice();
      for(const u of [-3.53,row.arcade.left+17*(row.arcade.right-row.arcade.left)/37,77.3]){
        const nose=Math.max(...GT_SPEC.envelope.circles)+GT_SPEC.envelope.radius;
        const [cx,cn]=point(u,mall.width/2+nose-.12);
        const car={x:cx-village[0],z:village[1]-cn,y:mall.ground*scale,heading:az-Math.PI/2,
          vx:-28*Math.cos(az),vz:-28*Math.sin(az),speed:28,spec:GT_SPEC,crashDrive:{},onSolidImpact(){}};
        const grid=new BuildingSolids([mall],village);
        const impact=new CrashSites(body,[mall],village,spans,grid,()=>car,()=>{},true);
        const [pe,pn]=point(u,mall.width/2+1);
        ray.ray.origin.set(pe-village[0],car.y+1.49,village[1]-pn);
        ray.far=4.1;
        const glass=()=>ray.intersectObject(body.mesh,true).length;
        assert.ok(glass()>0);
        grid.resolveSolids(car);
        assert.equal(impact.count,1);
        assert.equal(glass(),0,'arcade glass and inner wall open with the posts');
        impact.reset();
        assert.ok(glass()>0);
        assert.deepEqual(buffer.position.array,original);
      }
      // Exercise the cutter alone at glancing angles. The last
      // approach starts in the car park with all eight pieces present.
      for(const [u,turn,full] of [[-3.53,33],[row.arcade.left-.5,33],[row.arcade.right+.5,-33],[-54,0,true]]){
        const ground=mall.ground*scale,dt=1/120;
        const terrain={withContactHeight:(_,f)=>f(),heightAt:()=>ground,
          surfaceAt:()=>({ground,level:8,roadDist:0,halfWidth:7,kind:2,paved:true})};
        const roads={roads:[],nearest:()=>null,deckHeight:()=>null};
        const prior=globalThis.document;
        globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
        let car;
        try { car=new RecoveryVehicle(buildGT(low),terrain,roads,0,GT_SPEC); }
        finally { if(prior)globalThis.document=prior;else delete globalThis.document; }
        const theta=turn*Math.PI/180,heading=az-Math.PI/2+theta;
        const [e,n]=point(u-5*Math.tan(theta),mall.width/2+5);
        assert.ok(car.restart(e-village[0],village[1]-n,heading));
        car.assist=0;
        car.vx=28*Math.sin(heading);car.vz=-28*Math.cos(heading);car.speed=28;
        const scene=new THREE.Scene();
        const drive=car.crashDrive=new CrashDrive(car,scene,low,false,false,()=>ground);
        const list=full ? pieces : [mall];
        const ranges=full ? new Map() : spans;
        const group=full ? new Buildings(list,village,scale,0,styles,undefined,{value:.3},ranges,
          low?10:undefined,fronts) : body;
        const saved=full ? group.mesh.geometry.attributes.position.array.slice() : original;
        const grid=new BuildingSolids(list,village);
        const probe={x:car.x,z:car.z,heading,vx:0,vz:0,speed:0,spec:GT_SPEC};
        grid.resolveSolids(probe);
        assert.equal(Math.hypot(probe.x-car.x,probe.z-car.z),0,'clear start');
        const crash=new CrashSites(group,list,village,ranges,grid,()=>car,drive.hit,true);
        const coast={throttle:0,steer:0,handbrake:false};
        let crossed=false;
        for(let i=0;i<85;i++){
          const last=new THREE.Vector3(car.x,ground+1.08,car.z);
          car.update(dt,coast);grid.resolveSolids(car);drive.step(dt);
          const step=new THREE.Vector3(car.x,ground+1.08,car.z).sub(last);
          if(crash.count && step.length()>.0001){
            const segment=new THREE.Raycaster(last,step.clone().normalize(),0,step.length());
            assert.equal(segment.intersectObject(group.mesh,true).length,0,'continuous passage through the opening');
          }
          const x=car.x+village[0]-mall.x,z=car.z-village[1]+mall.y;
          const at=x*Math.sin(az)-z*Math.cos(az),d=x*Math.cos(az)+z*Math.sin(az);
          if(d>mall.width/2-row.arcade.depth+.055)continue;
          assert.ok(at>row.arcade.left && at<row.arcade.right,'travels behind the covered walk');
          ray.ray.origin.set(car.x,ground+1.08,car.z);
          ray.ray.origin.addScaledVector(ray.ray.direction,d-mall.width/2-1);
          ray.far=4.1;
          assert.equal(ray.intersectObject(group.mesh,true).length,0,'no intact glass behind the posts');
          crossed=true;break;
        }
        assert.ok(crossed && crash.count===1,'GT reaches the shop interior');
        crash.reset();
        assert.deepEqual(group.mesh.geometry.attributes.position.array,saved);
        if(full){group.mesh.geometry.dispose();group.mesh.material.dispose();}
      }
      body.mesh.geometry.dispose();body.mesh.material.dispose();
      const extra=new TradeBuildings();
      for(const change of [{axisDeg:115.1},{floorGround:40},{width:29.7},{shape:undefined},{buildingId:16}]){
        assert.equal(extra.fronts([{...mall,...change}],low,scale).size,0);
        assert.equal(extra.porchRoofs.length,0);
      }
      assert.equal(extra.fronts([mall,{...mall}],low,scale).size,0);
    }
    {
      const [station,office,hall,store]=[686,687,749,750].map(id=>faces.find(b=>b.id===id));
      const fitted=[station,office,hall,store];
      const platform=fronts.get(station);
      assert.deepEqual(platform.hipCover,[13.095,5.505]);
      assert.ok(station.length<20 && station.width<8.5);
      assert.ok(fronts.get(office).sheets.length>5);
      assert.equal(fronts.get(hall).wall,'#ece5d6');
      assert.ok(fronts.get(store).panels.some(([end,sign,l,r])=>end && sign===-1 && r-l>3.75));
      const stationRoof=roofHeights(site.trades.porchRoofs,village,scale,0);
      const slab=platform.blocks.find(([a,b])=>b-a>26 && b-a<26.31);
      assert.ok(slab && slab[5]>.16);
      const sides=new BuildingSolids(fitted,village);
      assert.equal(sides.solids.length,4);
      assert.ok(sides.solids[0].half<10);
      const map=(b,x,z)=>yardPoint({e:b.x,n:b.y,az:b.axisDeg},x,z);
      const eaves=platform.blocks.find(([a,b])=>Math.abs(b-a-26.62)<.001);
      for(const run of [eaves[1]-7.59,eaves[3]]){
        const height=station.ridge-run*(station.ridge-station.eave)/5.505;
        assert.ok(eaves[5]>=height && eaves[5]-height<.02,'no daylight under the edge of the hip');
      }
      const postsAt=gone=>site.trades.waterObstacles(village,new Set(gone));
      const fixtures=postsAt([]);
      assert.equal(fixtures.length,25,'posts, planters, railing, wooden enclosure and three stacks');
      assert.equal(postsAt([station.id]).length,9);
      assert.equal(postsAt([office.id]).length,20);
      assert.equal(postsAt(fitted.map(b=>b.id)).length,0);
      const atPost=(b,u,v,turn=0)=>{
        const [e,n]=map(b,u,v);
        return {x:e-village[0],z:village[1]-n,heading:(b.axisDeg+turn)*Math.PI/180,vx:0,vz:0,speed:0};
      };
      const place=new PortHawkesburySite(village);
      place.streetWalls=fixtures;
      const waterfront=new PortHawkesbury(place,{exag:scale,seaLevel:0},true,[],[],[]);
      const moved=car=>{
        const {x,z}=car;
        waterfront.resolveSolids(car);
        return Math.hypot(x-car.x,z-car.z);
      };
      for(const [b,total] of [[station,14],[office,4]]){
        const columns=fronts.get(b).blocks.filter(([a,d,l,r,y,h])=>d-a<.21 && r-l<.21 && h-y>2.2 && y>0);
        assert.equal(columns.length,total);
        for(const [a,d,l,r] of columns){
          const car=atPost(b,(a+d)/2,(l+r)/2,Math.abs(a)>11?90:0);
          const matches=fixtures.filter(p=>Math.hypot(car.x-p.x,car.z-p.z)<.001);
          assert.equal(matches.length,1,'one contact for each drawn pillar');
          const p=matches[0];
          assert.ok(Math.abs(p.half*2-(d-a))<.001 && Math.abs(p.halfWidth*2-(r-l))<.001);
          assert.ok(Math.abs(p.heading-b.axisDeg*Math.PI/180)<1e-6);
          assert.ok(moved(car)>.85,'do not drive through a post');
        }
      }
      for(const car of [atPost(station,12.75,2.62,90),atPost(station,-12.75,-2.63,90),atPost(office,1.24,6.93,90)]){
        const {x,z}=car;
        sides.resolveSolids(car);
        assert.ok(Math.hypot(x-car.x,z-car.z)<.001 && moved(car)===0,'leave the spaces between columns open');
      }
      assert.match(readFileSync('web/src/main.ts','utf8'),/hawkesburySite\.streetWalls\s*=\s*hawkesburySite\.streetContacts\(townStreets\.walls,\s*shops,\s*solidGoneIds\)/);
      const steps=site.trades.stepObstacles(village,new Set());
      const contacts=place.streetContacts(sides.solids,site.trades,new Set());
      assert.deepEqual(contacts,[...sides.solids,...fixtures,...steps]);
      const post=contacts[sides.solids.length];
      const support=targetOf(post);
      assert.ok(support);
      support.setDown(true);
      const probe={...post,vx:0,vz:0,speed:0};
      pushOut(probe,[post],true);
      assert.equal(probe.x,post.x);
      assert.equal(probe.z,post.z);
      support.setDown(false);
      pushOut(probe,[post],true);
      assert.ok(Math.hypot(probe.x-post.x,probe.z-post.z)>0);

      for(const sign of [-1,1]){
        const [x,n]=map(station,12.74*sign,5.275);
        assert.ok(stationRoof(x-village[0],village[1]-n)>station.ground*scale+2.95,'open station ends have a roof');
        const [e,y]=map(store,store.length/2,sign*store.width/2);
        const a=hall.axisDeg*Math.PI/180;
        assert.ok((e-hall.x)*Math.sin(a)+(y-hall.y)*Math.cos(a) < -hall.length/2-.4,
          'separate the boat shed from the hall');
      }
      const spans=new Map(),model=new Buildings(fitted,village,scale,0,styles,undefined,{value:.5},spans,low?10:undefined,fronts);
      const pos=model.mesh.geometry.attributes.position;
      assert.equal(spans.size,4);
      assert.ok(Number.isFinite(model.triangles) && model.triangles<2600);
      for(const x of pos.array)assert.ok(Number.isFinite(x));
      const [x,n]=map(station,-11.553,0);
      const underneath=new THREE.Vector3(x-village[0],(station.floorGround??station.ground)*scale+1.36,village[1]-n);
      const ray=new THREE.Raycaster(underneath,new THREE.Vector3(0,1,0),0,7);
      const expected=station.ridge-(11.553-7.59)*(station.ridge-station.eave)/5.505-1.36;
      assert.ok(ray.intersectObject(model.mesh,false).some(hit=>Math.abs(hit.distance-expected)<.003),
        'the pitched roof covers the open platform');
      const frame=fronts.get(office).blocks;
      const posts=frame.filter(([a,c,,,bottom,top])=>Math.abs(c-a-.137)<.001 && bottom>0 && top>2.75);
      assert.equal(posts.length,4);
      for(const [a,b,c,d,,h] of posts){
        assert.ok(frame.some(([lo,hi,rear,front,bottom,top])=>lo<a && hi>b && rear<c && front>d &&
          bottom<h && top>h && rear<office.width/2 && front>office.width/2+3),
        'both posts bear on a beam reaching the front lintel');
      }
      // The car clears the piers on its way through the gallery wall.
      // The opening crosses a post in plan. Its geometry must stay solid.
      const nearOffice=(u,v)=>atPost(office,u,v,-90);
      const base=spans.get(office).base;
      const car={...nearOffice(3.30,6.30),y:base,spec:CAR_SPEC,speed:16,
        crashDrive:{displace(){return false;}},onSolidImpact(){}};
      const dx=Math.sin(car.heading),dz=-Math.cos(car.heading);
      car.vx=16*dx;
      car.vz=16*dz;
      const wreck=new CrashSites(model,fitted,village,spans,sides,()=>car,()=>{},true);
      const look=(u,range)=>{
        const {x,z}=nearOffice(u,4.96);
        const eye=new THREE.Vector3(x,base+1.31,z);
        const ray=new THREE.Raycaster(eye,new THREE.Vector3(dx,0,dz),0,range);
        return ray.intersectObject(model.mesh,true).length>0;
      };
      assert.ok(look(3.30,1.23) && look(4.68,.72));
      assert.equal(moved({...car}),0);
      sides.resolveSolids(car);
      assert.equal(wreck.count,1);
      assert.ok(!look(3.30,1.23),'the wall opens');
      assert.ok(look(4.68,.72),'the solid rear post remains visible');
      assert.ok(moved(nearOffice(4.20,4.46))>.4);
      wreck.reset();
      assert.ok(look(3.30,1.23) && look(4.68,.72));
      model.mesh.geometry.dispose();model.mesh.material.dispose();
    }
    const door=fronts.get(deck).panels.find(p=>p[3]-p[2]>3.34 && p[3]-p[2]<3.36 && p[6]==='#f7f5ed');
    assert.ok(door && Math.abs(deck.ground*scale+door[4]-17.66*scale)<.001,'garage door stays down at the lower drive');
    const porch=fronts.get(houses.find(b=>b.id===437));
    assert.equal(porch.sheets.length,2,'both roof slopes');
    assert.equal(porch.blocks.filter(q=>q[4]===.12 && q[5]>2).length,2,'open posts');
    const roof=roofHeights(additions,village,scale,0);
    for(const b of [step,deck])assert.ok(Math.abs(roof(b.x-village[0],village[1]-b.y)-
      (b.ground*scale+(b===deck ? 1.19 : 4.58)))<.001);
    const spans=new Map();
    const batch=new Buildings([...houses,step,deck],village,scale,0,styles,undefined,{value:.5},spans,low?10:undefined,fronts);
    assert.equal(spans.size,7);
    for(const k of ['position','snowHeight'])assert.ok(batch.mesh.geometry.attributes[k].array.every(Number.isFinite));
    assert.ok(batch.triangles<(low?1400:2200),'hillside count '+batch.triangles);
    const pos=new THREE.Vector3(deck.x-village[0]+(deck.width/2+2)*Math.cos(a)-.93*Math.sin(a),
      17.66*scale+1.03,village[1]-deck.y+(deck.width/2+2)*Math.sin(a)+.93*Math.cos(a));
    const ray=new THREE.Raycaster(pos,new THREE.Vector3(-Math.cos(a),0,-Math.sin(a)),0,2.1);
    const first=ray.intersectObject(batch.mesh,false)[0];
    assert.ok(first && Math.abs(first.distance-1.907)<.003,'overhead door on the downhill wall '+first?.distance);
    batch.mesh.geometry.dispose();batch.mesh.material.dispose();
  }
  for(const id of [686,687,749,750]){
    const src=survey.find(b=>b.id===id),kind=id===749?'large':id===750?'shed':'house',b={...src,kind};
    const build=(list,old,axis=roads)=>{
      const trades=new TradeBuildings(),after=trades.complete(list,axis,old),styles=trades.fronts(after,true);
      return {after,count:styles.size};
    };
    assert.equal(build([b],[src]).count,1);
    if(id===686 || id===687){
      const front={e:b.x,n:b.y,az:b.axisDeg};
      const through={...roads[0],id:99991,kind:2,halfWidth:3,name:'New road',
        pts:[-20,20].map(u=>yardPoint(front,u,b.width/2+2))};
      assert.equal(build([b],[src],[...roads,through]).count,0,'check the full platform');
      const revised={...b,ground:b.ground-.2,floorGround:b.ground};
      const test=new TradeBuildings(),drawing=test.complete([revised],roads,[revised]);
      assert.equal(test.fronts(drawing,false,3).size,1);
      assert.equal(test.porchRoofs.at(-1).ground,b.ground,'match the floor above a bank');
    }
    for(const [list,old] of [[[b,b],[src]],[[b],[src,src]],[[b],[{...src,ground:src.ground+.14}]],
        [[{...b,roof:'flat'}],[src]],[[{...b,width:b.width+.051}],[src]],[[b,{...b,id:9903,buildingId:b.id,x:b.x+18}],[src]]]){
      const {after,count}=build(list,old);
      assert.deepEqual(after,list);
      assert.equal(count,0,'leave stale or split waterside buildings alone');
    }
  }
  const original=survey.find(b=>b.id===440),road=roads.find(r=>r.id===19);
  const build=(drawing,old,axis)=>{
    const rows=new TradeBuildings();
    const all=rows.complete(drawing,axis,old);
    const parts=all.filter(b=>b.buildingId===440);
    const fitted=rows.fronts(all,false,1).get(home);
    assert.equal(!!fitted,!!parts.length,'a slider must not open over a missing deck');
    if(parts.length){
      assert.ok(fitted.panels.some(p=>p[6]===null && p[3]-p[2]>2.9));
      assert.ok(!rows.fronts(drawing,false,1).has(home),'the drawing must include the platform');
    }
    return parts;
  };
  assert.equal(build([home],[original],[road]).length,1);
  assert.equal(build([home],[original],[{...road,id:-1,pts:[...road.pts].reverse()}]).length,1);
  for(const [d,o,axis]of [[[home],[original],[]],[[home],[original],[{...road,pts:road.pts.map(([x,y],j)=>[j===24?x+.2:x,y])}]],
    [[home],[{...original,x:original.x+.3}],[road]],[[home,home],[original],[road]],
    [[home],[original,{...original,id:-1,x:deck.x,y:deck.y}],[road]]]){
    assert.equal(build(d,o,axis).length,0,'a new survey supersedes the garage');
  }
}

// Exercise the same rendered box, floor and wire datum as the game. Roof
// heights are in metres above the floor even when hills are exaggerated.
const bounds=b=>{
  const a=b.axisDeg*Math.PI/180, u=Math.sin(a), v=Math.cos(a);
  return [[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j])=>[
    b.x+(i*u*b.length+j*v*b.width)/2,b.y+(i*v*b.length-j*u*b.width)/2]);
};
const overlap=(a,b)=>[a,b].every(ring=>ring.every(([x,y],j)=>{
  const [e,n]=ring[(j+1)%ring.length];
  const project=([u,v])=>(u-x)*(n-y)-(v-y)*(e-x);
  const p=a.map(project), q=b.map(project);
  return Math.max(...p)>=Math.min(...q) && Math.max(...q)>=Math.min(...p);
}));

function checkLandings(roads,buildings,village,low){
  const approach=roads.find(r=>r.id===132);
  const make=(sources,axis=roads,list=buildings,scale=1)=>
    harbourDeck(sources,village,-.2,scale,low,axis,list);
  const piers=WHARF_SOURCES.filter(q=>q.name==='Port Hawkesbury waterfront');
  assert.equal(piers.length,2);
  for(const changed of [[],[piers[0]],[piers[1]],[...piers,piers[1]],
      [piers[0],{...piers[1],outline:piers[1].outline.map(([e,n],i)=>i===30?[e+.1,n]:[e,n])}]])
    assert.equal(make(changed),undefined);
  const future={...approach,id:86447,name:'New access',pts:[[627441,5052447],[627446,5052401]]};
  for(const lines of [roads.filter(r=>r!==approach),[...roads,approach],[...roads,future]])
    assert.equal(make(piers,lines),undefined);
  const cross={...future,pts:[[627465,5052422],[627480,5052433.1]]};
  assert.equal(make(piers,[...roads,cross]),undefined);
  const filled={...buildings[0],x:627465,y:5052422,width:3,length:4};
  assert.equal(make(piers,roads,[...buildings,filled]),undefined);
  const replacement={...buildings[0],x:627467,y:5052444,width:3,length:4};
  assert.equal(make(piers,roads,[...buildings,replacement]),undefined);
  for(const grade of [1,1.5,3]){
    const {geometry,site,roofs}=make(piers,roads,buildings,grade);
    assert.ok(geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(geometry.attributes.position.count/3<(low ? 4300 : 7050));
    assert.equal(roofs.length,4);
    assert.deepEqual(roofs.map(b=>b.ground),[-.2,-.2,-.2,-.2]);
    const protection=roofHeights(roofs,village,grade,-.2);
    const vertices=geometry.attributes.position;
    for(const [i,boat] of roofs.entries()){
      const heading=boat.axisDeg*Math.PI/180,c=Math.cos(heading),s=Math.sin(heading);
      const x=boat.x-village[0],z=village[1]-boat.y;
      assert.equal(site.groundHeight(x,z),null,'keep water between the pontoons');
      let high=-Infinity,bottom=Infinity,seen=0;
      for(let j=0;j<vertices.count;j++){
        const dx=vertices.getX(j)-x,dz=vertices.getZ(j)-z;
        if(Math.abs(dx*s-dz*c)>boat.length/2+.31 || Math.abs(dx*c+dz*s)>boat.width/2+.41)continue;
        const h=vertices.getY(j);
        assert.ok(protection(x+dx,z+dz)>=h,'drone clears the mast and boom');
        high=Math.max(h,high);bottom=Math.min(h,bottom);seen++;
      }
      assert.ok(seen>300 && bottom<-.26 && high>(i<2?4.93:12),'waterline and rig '+i);
      assert.ok(Math.abs(high-(boat.ground+boat.ridge-.045))<.001);
    }
    const berth=roofs[2];
    const shed={...buildings[0],x:berth.x,y:berth.y,width:.4,length:.4};
    const vacant=make(piers,roads,[...buildings,shed],grade);
    assert.equal(vacant.roofs.length,3,'yield the berth to a replacement building');
    assert.ok(!vacant.roofs.some(b=>b.x===berth.x));
    vacant.geometry.dispose();
    const map=(e,n)=>[e-village[0],village[1]-n];
    assert.equal(site.height(...map(627475,5052444),.51),-.56);
    assert.equal(site.height(...map(627475,5052444),-.74),-.74);
    assert.equal(site.height(...map(627475,5052444),1.72),1.72);
    assert.equal(site.height(...map(627502,5052464),.51),.51);
    assert.equal(site.groundHeight(...map(627449,5052467)),null,'open harbour');
    const tile={level:8,x0:site.box[0]-1,z0:site.box[1]-1,size:256,
      ground:new Float32Array(257*257).fill(-.7),canopy:new Float32Array(257*257)};
    const marine=Object.assign(Object.create(Terrain.prototype),{
      sites:[site],eraDeckSites:[],eraContactSites:[],find:()=>tile,seaLevel:-.2,
      roadCuts:{land:(_x,_z,h)=>h},groundClassAt:()=>0,waterLevelAt:()=>null});
    for(const [e,n,dry] of [[627465.365,5052442.645,true],[627475.57,5052410.32,true],
      [627391,5052485.5,true],[627449,5052467,false]]){
      const [x,z]=map(e,n),h=site.groundHeight(x,z);
      const surface=marine.surfaceAt(x,z,h??-.7);
      const fields={surface,ground:surface.ground,seaLevel:-.2,coverClass:4};
      assert.equal(!!surface.deck,dry,'only a mapped landing is dry at '+[e,n]);
      assert.equal(isDryGround(fields),dry);
      assert.equal(isSurfaceWet({...fields,canopy:surface.canopy,onDeck:!!surface.deck,
        onRoad:false,y:surface.ground}),!dry);
    }
    const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial());
    const verify=(e,n)=>{
      const [x,z]=map(e,n),h=site.groundHeight(x,z);
      assert.ok(h>0,'deck contact at '+[e,n]);
      const ray=new THREE.Raycaster(new THREE.Vector3(x,16,z),new THREE.Vector3(0,-1,0));
      const [first]=ray.intersectObject(mesh,false);
      assert.ok(first && Math.abs(first.point.y-h)<.022,'top of deck at wheel height '+[e,n]);
    };
    const [px,pz]=map(627377.605,5052454.1);
    const outside=new THREE.Vector3(15.94,0,-23.56).normalize();
    const aim=new THREE.Vector3(px,.25,pz);
    const wall=new THREE.Raycaster(aim.addScaledVector(outside,1),outside.negate(),0,1.2);
    assert.ok(wall.intersectObject(mesh,false).length,'close the harbour side of the breakwater');
    const length=Math.hypot(59.35,44.47);
    verify(627495.04-593.5/length,5052464.88-444.7/length);
    for(const [a,b] of [[[627373.5,5052448.8],[627359.4,5052462.07]],
      [[627359.4,5052462.07],[627462.02,5052532.64]],
      [[627495.04,5052464.88],[627435.69,5052420.41]],
      [[627435.69,5052420.41],[627454.54,5052394.8]],
      [[627454.54,5052394.8],[627496.6,5052425.84]]]){
      for(let i=1;i<41;i++)verify(a[0]+(b[0]-a[0])*i/41,a[1]+(b[1]-a[1])*i/41);
    }
    for(const road of roads)for(const [x,y] of road.pts)
      if(x>627330 && x<627525 && y>5052370 && y<5052550)
        assert.equal(site.groundHeight(...map(x,y)),null,'no change to nearby roads');
    const reversed=make(piers,roads.map(r=>r===approach?{...r,pts:[...r.pts].reverse()}:r),buildings,grade);
    assert.deepEqual(reversed.geometry.attributes.position.array,geometry.attributes.position.array);
    reversed.geometry.dispose();geometry.dispose();mesh.material.dispose();
  }
}

function checkHydrants(scene,village,low,school=false) {
  const pieces=scene.surfaces.filter(p=>p.street.endsWith(' hydrant'));
  const roots=new Map();
  for(const p of pieces){
    assert.ok(p.levelAt?.every(Number.isFinite));
    const key=p.levelAt.join(',');
    if(!roots.has(key))roots.set(key,[]);
    roots.get(key).push(p);
  }
  const expected=new Map([
    ['Pine Ridge Drive',3],['MacQuarrie Drive',1],
    ['Crandall Drive',2],['Grants Crt',1],
    ['Pinecrest Drive',1],['Hillcrest Drive',1],['Hilltop Drive',2],['MacKenzie Crt',1],
    ['Davis Drive',1],['Charles MacLean Road',2],['Harold Street',2],['Ryans Road',1],
    ['Bourinot Drive',3],['Straitview Street',2],['Nova Crt',1],['Waye Crt',2],
  ]);
  if(school)expected.set('School service drive',1);
  let raised=0;
  const hardware=scene.walls.filter(s=>s.half===.171 && s.halfWidth===.188);
  assert.equal(hardware.length,roots.size);
  const found=new Set();
  for(const row of roots.values()){
    const [e,n]=row[0].levelAt,x=e-village[0],z=village[1]-n;
    const name=row[0].street.slice(0,-8);
    assert.ok(expected.has(name));
    expected.set(name,expected.get(name)-1);
    const hits=hardware.filter(s=>Math.hypot(x-s.x,z-s.z)<.04);
    assert.equal(hits.length,1);
    const [solid]=hits;
    found.add(solid);
    const s=Math.sin(solid.heading),c=Math.cos(solid.heading);
    const edges=new Map(),along=[],across=[];
    const all=row.flatMap(p=>p.heights);
    const tall=name==='Straitview Street' && Math.hypot(e-627459.38,n-5053232.52)<.04;
    if(tall)raised++;
    assert.ok(Math.abs(Math.min(...all)+.24)<1e-6 && Math.abs(Math.max(...all)-(tall?1.047:.809))<1e-6);
    // Each solid has a base flange, two side caps and a larger outlet.
    assert.equal(row.length,low?116:168);
    for(const p of row){
      assert.equal(p.street,row[0].street);
      assert.equal(p.points.length,p.heights.length);
      assert.ok(p.tint.every(v=>v>=0 && v<=1) && p.heights.every(Number.isFinite));
      const pts=p.points.map(([a,b],i)=>{
        const dx=a-village[0]-solid.x,dz=village[1]-b-solid.z;
        along.push(dx*s-dz*c);
        across.push(dx*c+dz*s);
        return new THREE.Vector3(a-e,p.heights[i],n-b);
      });
      const key=v=>v.toArray().join(',');
      for(let i=0;i<pts.length;i++){
        const a=key(pts[i]),b=key(pts[(i+1)%pts.length]);
        const edge=[a,b].sort().join(':');
        const dir=edges.get(edge)??[];
        dir.push(a<b?1:-1);
        edges.set(edge,dir);
      }
      for(let i=2;i<pts.length;i++)
        assert.ok(new THREE.Triangle(pts[0],pts[i-1],pts[i]).getArea()>1e-6,'no empty faces');
    }
    assert.ok([...edges.values()].every(q=>q.length===2 && q[0]===-q[1]),'close every rim');
    for(const [a,r]of [[along,solid.half],[across,solid.halfWidth]])
      assert.ok(Math.abs(Math.max(...a)-r)<1e-5 && Math.abs(Math.min(...a)+r)<1e-5);
    const layer=new RoadPaint([],'blank',village,low,'today',row);
    assert.equal(layer.group.children.length,1);
    const [mesh]=layer.group.children;
    for(const factor of [1,1.5,3]){
      let probes=0;
      layer.update({drawnOver:()=>String(factor),meshHeightAt:(a,b)=>{
        probes++;
        return factor*(2+.171*(a-x)-.24*(b-z));
      }},new THREE.Vector3(x,0,z));
      assert.ok(mesh.visible);
      assert.equal(probes,1);
      const pos=mesh.geometry.attributes.position;
      assert.equal(pos.count,all.length);
      for(let i=0;i<pos.count;i++)assert.ok(Math.abs(pos.getY(i)-factor*2-.028-all[i])<1e-5);
    }
    layer.dispose();
    for(const t of [-1,1]){
      const at=d=>({x:solid.x+t*d*s,z:solid.z-t*d*c,y:0,heading:solid.heading+(t===1?Math.PI:0),
        vx:-8*t*s,vz:8*t*c,speed:8,spec:CAR_SPEC});
      assert.equal(pushOut(at(solid.half+2.33),[solid],true),0);
      assert.ok(pushOut(at(solid.half+2.21),[solid],true)>7.9);
    }
  }
  assert.equal(raised,1);
  assert.equal(found.size,hardware.length);
  assert.ok([...expected.values()].every(count=>count===0));
  return new Set(pieces);
}

function checkHillFronts(site,faces,roads,village,kit,styles){
  const ids=[1258,1260,1261,1268,1269,1272,1330,1331,1332,1333,1334,1335];
  const row=ids.map(id=>faces.find(b=>b.id===id));
  assert.ok(row.every(b=>b?.site?.id===b.id));
  const list=site.trades;
  const drives=kit.lots.filter(p=>p.driveway && Math.hypot(p.ring[0][0]-627483,p.ring[0][1]-5053189)<130);
  const base=house=>house.floorGround??house.ground;
  // A separate set keeps the stale fixtures from retiring the
  // detached houses in the main scene. Change one field at a time.
  const fixture=new TradeBuildings();
  fixture.complete([],roads,row);
  assert.equal(fixture.fronts(row,true,1).size,12);
  // The two lawns are open in front of the measured stairs. Remove
  // whole generated fence runs, including their separate end posts.
  const yard=[
    [1257,'railFence'],[1331,'railFence'],[1331,'railFence'],[1331,'clothesline'],
    [1331,'garbageBin'],[1333,'picketFence'],[1333,'woodpile'],[1333,'recyclingBin'],
    [1333,'whirligig'],[1332,'picketFence'],[1335,'railFence'],
  ].map(([owner,kind],id)=>Object.freeze({owner,kind,id,x:10+id,z:33,yaw:id*.071,
    daily:kind.endsWith('Bin'),end:id===2 || id===5,look:(id+1)/15}));
  const expected=yard.filter(p=>![1,2,5].includes(p.id)).map((p,id)=>p.id===id?p:{...p,id,scatterSeed:p.id});
  assert.deepEqual(fixture.openLawns(yard),expected);
  assert.deepEqual(fixture.openLawns(expected),expected);
  // Indexing must stay dense without changing how later props break.
  const hit=(layout,id,low)=>{
    const scene=new YardProps(layout,{},low);
    const prop=scene.live[id];
    prop.y=3;
    scene.breakProp(prop,13,7,-4,false);
    assert.ok(prop.broken && prop.pieces.length);
    const pieces=prop.pieces.map(({x,y,z,vx,vy,vz,wx,wy,wz})=>[x,y,z,vx,vy,vz,wx,wy,wz]);
    for(const mesh of scene.group.children){
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    return pieces;
  };
  for(const low of [true,false]){
    const after=fixture.openLawns(yard);
    for(const [before,id]of [[4,2],[6,3],[9,6]])
      assert.deepEqual(hit(after,id,low),hit(yard,before,low),'preserve the pieces after a hit');
  }
  const plain=new TradeBuildings();
  assert.equal(plain.openLawns(yard),yard);
  assert.deepEqual(yard.map(p=>p.id),yard.map((_,i)=>i));
  const owner=row.find(b=>b.id===1331);
  const duplicate={...owner,x:owner.x+129};
  plain.complete([],roads,[owner,duplicate]);
  plain.fronts([owner,duplicate],true);
  assert.equal(plain.openLawns(yard),yard,'a reused id cannot suppress a fence elsewhere');
  for(const change of [
    b=>({x:b.x+.18}),b=>({width:b.width-.081}),b=>({floorGround:base(b)+.16}),
    b=>({ridge:b.ridge+.2}),b=>({buildingId:b.id}),b=>({site:{...b.site,id:-1}}),
    b=>({axisDeg:b.axisDeg+.11}),b=>({eave:b.eave+.13}),b=>({length:b.length+.11}),
  ]){
    const stale=row.map(b=>({...b,...change(b)}));
    const bare=fixture.fronts(stale,true,1);
    for(const b of stale)assert.ok(!bare.has(b));
    assert.equal(fixture.stepObstacles(village,new Set()).length,0);
    assert.equal(fixture.hill.cover.length,0);
    assert.equal(fixture.openLawns(yard),yard);
  }
  let normal;
  for(const scale of [1,1.5,3])for(const low of [true,false]){
    const fronts=list.fronts(faces,low,scale);
    const steps=list.stepObstacles(village,new Set([...novaBuildings,...grantsBuildings]));
    assert.deepEqual(list.openLawns(yard),expected);
    assert.equal(steps.length,22,'eleven landings and their steps');
    assert.deepEqual(steps,normal??=steps,'hold the contact fixed on the bank');
    assert.deepEqual(list.stepObstacles(village,new Set([...ids,...novaBuildings,...grantsBuildings])),[]);
    assert.equal(list.stepObstacles(village,new Set([1268,...novaBuildings,...grantsBuildings])).length,20);
    assert.ok(list.hill.cover.length>=45);
    const drone=roofHeights(row.concat(list.porchRoofs),village,scale,0);
    for(const b of row){
      const f=fronts.get(b);
      assert.ok(f?.fixedPlatform && f.panels.some(p=>p[6]===null && !p[0]));
      const spot={e:b.x,n:b.y,az:b.axisDeg};
      const obstacles=list.hill.steps.filter(p=>p.owner===b.id);
      assert.equal(obstacles.length,b.id===1332 ? 0 : 2);
      if(b.id===1268 || b.id===1331){
        const side=b.id===1268 ? -1 : 1;
        const [l,r]=b.id===1268 ? [-4.25,1.43] : [-1.18,1.88];
        const across=f.blocks.filter(([,,p,q,y,h])=>Math.abs((p+q)/2-side*(b.width/2+.84))<.8 &&
          y>=.14 && h>.9 && Math.min(Math.abs(p),Math.abs(q))<b.width/2+1.45);
        assert.ok(across.length>6);
        for(const [a,z] of across)assert.ok(Math.min(Math.abs((a+z)*side/2-l),Math.abs((a+z)*side/2-r))<.1,
          'keep the route from the landing across the deck open');
      }
      for(const [end,,a,c,d,e] of f.panels){
        const half=(end?b.width:b.length)/2;
        assert.ok(a<c && d<e && Math.max(-a,c)<=half+.001 && e<=b.eave+.001,'opening on the wall');
      }
      const checkRoof=([u,v,h])=>{
        const [x,y]=yardPoint(spot,u,v);
        assert.ok(drone(x-village[0],village[1]-y)>=base(b)*scale+h-.001,'drone floor at '+[b.id,u,v,h]);
      };
      for(const [a,c,d,e,l,r] of f.blocks){
        assert.ok(a<c && d<e && l<r);
        for(const u of [a,c])for(const v of [d,e]){
          checkRoof([u,v,r]);
          if(l>=0)continue;
          const pos=yardPoint(spot,u,v);
          assert.ok(!drives.some(p=>inCemetery(pos,[...p.ring,p.ring[0]])));
          assert.ok(obstacles.some(({east,north,heading,half,halfWidth})=>{
            const x=pos[0]-east,y=pos[1]-north,s=Math.sin(heading),k=Math.cos(heading);
            return Math.abs(x*s+y*k)<=half+.001 && Math.abs(x*k-y*s)<=halfWidth+.051;
          }),'contact at the landing and tread corners');
        }
      }
      for(const [corners] of f.sheets)for(const pt of corners)checkRoof(pt);
    }
    for(const o of steps)for(const side of [-1,1]){
      const u=side*Math.cos(o.heading),v=side*Math.sin(o.heading);
      const at=d=>({x:o.x+u*d,z:o.z+v*d,y:0,heading:o.heading-side*Math.PI/2,
        vx:-8*u,vz:-8*v,speed:8,spec:CAR_SPEC});
      const free=at(o.halfWidth+2.33);
      assert.equal(pushOut(free,[o],true),0);
      const car=at(o.halfWidth+2.21);
      assert.ok(pushOut(car,[o],true)>7.9);
      assert.ok(Math.hypot(car.x-o.x,car.z-o.z)>=o.halfWidth+2.299,'meet the drawn edge of the step');
    }
    const spans=new Map();
    const model=new Buildings(row,village,scale,0,styles,undefined,undefined,spans,low?10:undefined,fronts);
    const g=model.mesh.geometry;
    assert.ok(model.triangles>1800 && model.triangles<11000);
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    for(let i=0;i<row.length;i++){
      const last=spans.get(row[i]).end;
      assert.ok(last<(i+1===row.length ? g.attributes.position.count : spans.get(row[i+1]).first),
        'leave masonry and steps in place when the wall breaks');
    }
    model.mesh.geometry.dispose();model.mesh.material.dispose();
  }
  // A crossing road or a new bay can invalidate just one flight.
  const [b]=row;
  const pad=list.hill.steps.find(p=>p.owner===b.id);
  const branch={...roads[0],name:'Branch',id:99999,halfWidth:3,
    pts:[[pad.east-5,pad.north],[pad.east+5,pad.north]]};
  const test=new TradeBuildings();
  test.complete([],roads.concat(branch),row);
  assert.ok(!test.fronts(row,false,1).has(b),'leave a new entrance clear');
  assert.ok(!test.hill.steps.some(s=>s.owner===b.id));
  test.complete([],roads,row);
  assert.ok(test.fronts(row,false,1).has(b));
  const bay={...b,id:9900,x:pad.east,y:pad.north,length:1,width:1};
  assert.ok(!test.fronts(row.concat(bay),false,1).has(b));
  assert.ok(!test.hill.steps.some(s=>s.owner===b.id));
  const porch=row.find(h=>h.id===1272);
  const spot={e:porch.x,n:porch.y,az:porch.axisDeg};
  for(const [u,v,show] of [[-4.5,-.8,false],[-7.72,-.8,true],[-4.5,-3.3,true]]){
    const [x,y]=yardPoint(spot,u,v-porch.width/2);
    const block={...bay,x,y};
    assert.equal(test.fronts([porch,block],false,1).has(porch),show,'clear the full canopy');
    assert.equal(test.stepObstacles(village,new Set()).length,show ? 2 : 0);
    assert.equal(test.hill.cover.length>0,show);
  }
  test.complete([],[],row);
  assert.equal(test.stepObstacles(village,new Set()).length,0);
  assert.equal(test.hill.cover.length,0);
  assert.equal(test.openLawns(yard),yard);
}

const novaBuildings=[1233,1234,1249,1235,1237,1241,1238,1242];
function checkCourtPairs(site,faces,roads,village,kit,styles){
  const row=novaBuildings.map(id=>faces.find(b=>b.id===id));
  const fixture=new TradeBuildings();
  fixture.complete([],roads,row);
  assert.equal(fixture.fronts(row,false,1).size,row.length);
  const base=b=>b.floorGround??b.ground;
  for(const bad of [
    b=>({x:b.x+.17}),b=>({y:b.y+.12}),b=>({axisDeg:b.axisDeg+.21}),
    b=>({width:b.width-.12}),b=>({length:b.length+.12}),
    b=>({floorGround:base(b)+.12}),b=>({eave:b.eave+.12}),b=>({ridge:b.ridge-.12}),
    b=>({buildingId:b.id}),b=>({site:{...b.site,id:-1}}),()=>({kind:'large'}),
  ]){
    const stale=row.map(b=>({...b,...bad(b)}));
    assert.equal(fixture.fronts(stale,true,1).size,0);
    assert.deepEqual(fixture.stepObstacles(village,new Set()),[]);
    assert.equal(fixture.pairs.cover.length,0);
  }
  const list=site.trades;
  const drives=kit.lots.filter(p=>p.driveway && Math.hypot(p.ring[0][0]-627719,p.ring[0][1]-5052799)<98);
  assert.ok(drives.length>8);
  let normal;
  for(const scale of [1,1.5,3])for(const low of [true,false]){
    const fronts=list.fronts(faces,low,scale);
    const hills=new Set([...grantsBuildings,...list.hill.steps.map(p=>p.owner)]);
    const steps=list.stepObstacles(village,hills);
    assert.ok(list.pairs.cover.length>=15 && list.pairs.cover.length<=24);
    assert.equal(steps.length,24,'twelve landings and twelve flights');
    assert.deepEqual(steps,normal??=steps,'keep the same footprints on the slope');
    assert.equal(list.stepObstacles(village,new Set([...hills,1237])).length,20);
    assert.deepEqual(list.stepObstacles(village,new Set([...hills,...novaBuildings])),[]);
    assert.equal(list.stepObstacles(village,new Set(grantsBuildings)).length,46);
    assert.equal(list.stepObstacles(village,new Set()).length,71);
    const drone=roofHeights(row.concat(list.porchRoofs),village,scale,0);
    for(const b of row){
      const f=fronts.get(b),garage=b.id===1242;
      assert.ok(f && f.panels.some(p=>p[6]===null && !p[0]));
      const spot={e:b.x,n:b.y,az:b.axisDeg};
      const contacts=list.pairs.steps.filter(p=>p.owner===b.id);
      const solo=b.id===1233 || b.id===1235;
      assert.equal(contacts.length,garage ? 0 : solo ? 2 : 4);
      if(garage){
        assert.equal(b.ridge,4.47);
        assert.ok(f.blocks.every(([,,z])=>Math.abs(z+b.width/2)>.012),'recess the upper rear wall');

        const high=f.blocks.find(([l,r,,,y,h])=>l<-10 && r< -3 && y>2 && h>5);
        assert.ok(high,'upper storey only over the garage');
        assert.ok(f.panels.some(([end,,l,r,y,h,c])=>!end && r-l>3 && l< -7 && y<0 && h>2 && c));
      }else{
        assert.ok(f.fixedPlatform);
        const bases=f.blocks.filter(p=>p[4]<-scale);
        const caps=f.blocks.filter(p=>p[6]==='#d2a87b' && p[1]-p[0]>1 && p[3]-p[2]>.24);
        assert.equal(caps.length,low?0:bases.length);
        for(const [i,[l,r,a,z,y,h]] of caps.entries()){
          const body=bases[i];
          assert.ok(Math.abs(body[0]-l)<.001 && Math.abs(body[1]-r)<.001 && Math.abs(body[2]-a)<.002 &&
            Math.abs(body[3]-z)<.001 && y===body[5] && h>y,'cap ends flush on its riser');
        }

        const doors=f.panels.filter(([end,,,,y,h,c,offset])=>!end && c===null && offset===.114 && y>1 && h>2);
        assert.equal(doors.length,solo?1:2);
        for(const [,,l,r]of doors)assert.ok(f.blocks.some(([a,z,,,y])=>y<0 && a<l && z>r),'landing at each door');
        for(const [end,,a,z,y,h] of f.panels) {
          const span=end ? b.width/2 : b.length/2;
          assert.ok(a<z && y<h && Math.max(-a,z)<=span+.001 && h<=b.eave+.001,'keep openings inside the wall');
        }
      }
      const overhead=([u,v,h])=>{
        const [x,y]=yardPoint(spot,u,v);
        assert.ok(drone(x-village[0],village[1]-y)>=base(b)*scale+h-.001,'camera floor at '+[b.id,u,v,h]);
      };
      for(const [l,r,a,z,y,h]of f.blocks){
        assert.ok(l<r && a<z && y<h);
        for(const u of [l,r])for(const v of [a,z]){
          overhead([u,v,h]);
          if(y> -1)continue;
          const pos=yardPoint(spot,u,v);
          assert.ok(!drives.some(p=>inCemetery(pos,[...p.ring,p.ring[0]])),'leave driveway clear at '+b.id);
          assert.ok(contacts.some(({east,north,heading,half,halfWidth})=>{
            const x=pos[0]-east,n=pos[1]-north,s=Math.sin(heading),c=Math.cos(heading);
            return Math.abs(x*s+n*c)<=half+.001 && Math.abs(x*c-n*s)<=halfWidth+.023;
          }),'contact under each step');
        }
      }
      for(const [face]of f.sheets)for(const pt of face)overhead(pt);
    }
    for(const o of steps)for(const side of [-1,1]){
      const u=side*Math.cos(o.heading),v=side*Math.sin(o.heading);
      const at=d=>({x:o.x+u*d,z:o.z+v*d,y:0,heading:o.heading-side*Math.PI/2,
        vx:-8*u,vz:-8*v,speed:8,spec:CAR_SPEC});
      assert.equal(pushOut(at(o.halfWidth+2.33),[o],true),0);
      const car=at(o.halfWidth+2.21);
      assert.ok(pushOut(car,[o],true)>7.9);
      assert.ok(Math.hypot(car.x-o.x,car.z-o.z)>=o.halfWidth+2.299);
    }
    const spans=new Map();
    const model=new Buildings(row,village,scale,0,styles,undefined,undefined,spans,low?10:undefined,fronts);
    const g=model.mesh.geometry;
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    assert.ok(model.triangles>1700 && model.triangles<(low?5400:12500));
    for(let i=0;i<row.length-1;i++)
      assert.ok(spans.get(row[i]).end<spans.get(row[i+1]).first,'the landing stays solid after a wall strike');
    g.dispose();model.mesh.material.dispose();
  }
  // A short new wing between the doors intersects the skirt but misses
  // both stair pads. The same wall clears it farther into the garden.
  for(const b of [row[1],row[4]]){
    const spot={e:b.x,n:b.y,az:b.axisDeg},side=b.id===1234?-1:1;
    for(const [d,expect]of [[.6,false],[5.21,true]]){
      const [x,y]=yardPoint(spot,0,side*(b.width/2+d));
      const middle={...b,id:9902,x,y,length:3,width:1,eave:3,ridge:3.36};
      const fit=fixture.fronts([b,middle],false);
      assert.equal(fit.has(b),expect,'guard the continuous strip across both doors at '+b.id);
      assert.equal(fixture.pairs.steps.length,expect?4:0);
      assert.equal(fixture.pairs.cover.length>0,expect);
    }
  }
  // A new wing can clear the stairs and the original eave but
  // still meet part of a canopy or the raised garage fascia.
  for(const [b,u,d]of [[row[3],2.34,.6],[row[7],-7.31,.84]]){
    const spot={e:b.x,n:b.y,az:b.axisDeg};
    for(const low of [true,false])for(const [gap,show]of [[d,false],[5.19,true]]){
      const [x,y]=yardPoint(spot,u,b.width/2+gap);
      const wing={...b,id:9922,x,y,length:3,width:1,eave:6,ridge:6.4};
      assert.equal(fixture.fronts([b,wing],low).has(b),show,'clear the upper projection at '+b.id);
      assert.equal(fixture.pairs.cover.length>0,show);
      assert.equal(fixture.pairs.steps.length,show && b.id===1235 ? 2 : 0);
    }
  }
  for(const [u,d]of [[-11.41,0],[11.41,0],[0,-5.94]]){
    const b=row[7],spot={e:b.x,n:b.y,az:b.axisDeg};
    const [x,y]=yardPoint(spot,u,d);
    const wing={...b,id:9923,x,y,length:1,width:1};
    assert.ok(!fixture.fronts([b,wing],true).has(b));
    assert.equal(fixture.pairs.cover.length,0);
  }
  const b=row[1],pad=list.pairs.steps.find(p=>p.owner===b.id);
  const wing={...b,id:9900,x:pad.east,y:pad.north,length:1,width:1};
  assert.ok(!fixture.fronts([b,wing],true).has(b));
  assert.equal(fixture.pairs.steps.length,0);
  assert.equal(fixture.fronts([b,{...b}],true).size,0);
  const branch={...roads[0],id:99998,name:'Side road',halfWidth:3,
    pts:[[pad.east-5,pad.north],[pad.east+5,pad.north]]};
  fixture.complete([],roads.concat(branch),row);
  assert.ok(!fixture.fronts(row,true).has(b));
  assert.ok(!fixture.pairs.steps.some(s=>s.owner===b.id));
  fixture.complete([],roads,row);
  assert.ok(fixture.fronts(row,true).has(b));
  fixture.complete([],roads.filter(r=>r.id!==163),row);
  assert.equal(fixture.fronts(row,true).size,0);
  assert.equal(fixture.pairs.cover.length,0);
  assert.equal(fixture.stepObstacles(village,new Set()).length,0);
}

const grantsBuildings=[1406,1400,1399,1404,1403,1415];

function checkGrantsPorches(site,faces,roads,village,kit,styles){
  const row=grantsBuildings.map(id=>faces.find(b=>b.id===id));
  const base=b=>b.floorGround??b.ground;
  const fixture=new TradeBuildings();
  const local=roads.filter(r=>[27,48,131,132,177].includes(r.id));
  fixture.complete([],local,row);
  assert.equal(fixture.fronts(row,false).size,6);
  for(const change of [
    b=>({x:b.x+.18}),b=>({y:b.y-.19}),b=>({length:b.length+.17}),b=>({width:b.width-.22}),
    b=>({axisDeg:b.axisDeg+.12}),b=>({floorGround:base(b)+.1}),b=>({eave:b.eave+.11}),
    b=>({ridge:b.ridge-.12}),b=>({site:{...b.site,id:0}}),()=>({kind:'barn'}),()=>({buildingId:345}),
  ]){
    const stale=row.map(b=>({...b,...change(b)}));
    assert.equal(fixture.fronts(stale,true).size,0);
    assert.equal(fixture.stepObstacles(village,new Set()).length,0);
    assert.equal(fixture.grants.cover.length,0);
    assert.equal(fixture.grants.unfenced.size,0);
  }
  const homes=site.trades;
  const drives=kit.lots.filter(p=>p.driveway && Math.hypot(p.ring[0][0]-628065,p.ring[0][1]-5053117)<79);
  assert.ok(drives.length>=7);
  let first;
  for(const scale of [1,1.5,3])for(const low of [true,false]){
    const fronts=homes.fronts(faces,low,scale);
    assert.deepEqual([...homes.grants.unfenced],[1406]);
    const others=[...homes.hill.steps,...homes.pairs.steps].map(p=>p.owner);
    const contacts=homes.stepObstacles(village,new Set(others));
    assert.equal(contacts.length,25);
    assert.deepEqual(contacts,first??=contacts);
    assert.deepEqual(homes.stepObstacles(village,new Set([...others,...grantsBuildings])),[]);
    assert.equal(homes.stepObstacles(village,new Set([...others,1403])).length,23);
    const drone=roofHeights(row.concat(homes.grants.cover),village,scale,0);
    for(const [i,b]of row.entries()){
      const f=fronts.get(b),landing=contacts[i*2],flight=contacts[i*2+1];
      const frame={e:b.x,n:b.y,az:b.axisDeg};
      assert.ok(f?.fixedPlatform && f.panels.some(p=>p[6]===null));
      assert.equal(!!f.lowerRoof,[1406,1400,1403,1415].includes(b.id));
      if(f.lowerRoof){
        assert.ok(f.lowerRoof.eave>=2.6 && f.lowerRoof.ridge<b.eave);
        const hi=f.lowerRoof.blocks.find(v=>v[5]===b.eave && v[4]<3);
        assert.ok(hi);
        const end=b.id===1403;
        const width=end?b.width:b.length;
        // Both edges of each gable must meet the roofing sheets,
        // including the rear eave and the rotated end house.
        const along=pt=>pt[end?0:1];
        const upper=f.lowerRoof.sheets.map(([corners])=>corners);
        const peaks=upper.filter(z=>z[2][2]===b.ridge && z[3][2]===b.ridge);
        assert.equal(peaks.length,4);
        const slopes=peaks.filter(z=>Math.abs(along(z[0])-along(z[1]))<.01);
        const ends=peaks.filter(z=>!slopes.includes(z));
        assert.equal(slopes.length,2);
        const edges=slopes.map(z=>along(z[0])).sort((a,b)=>a-b);
        for(const face of ends){
          assert.deepEqual(face.slice(0,2).map(along).sort((a,b)=>a-b),edges);
          assert.equal(face[0][2],b.eave);
          assert.equal(face[1][2],b.eave);
          assert.ok(Math.abs(along(face[2])+along(face[3]))<.0001);
        }
        const [l,r]=end?hi.slice(2,4):hi;
        assert.ok(r-l<width-2 && r-l>width*.41);
        const bays=f.panels.filter(p=>p[6]==='#ddded9');
        assert.equal(bays.length,b.id===1406?2:1);
        for(const [onEnd,side,a,z,,h] of bays){
          assert.equal(onEnd,end);
          assert.ok(h<f.lowerRoof.eave && a<z);
          assert.ok(r<=a || z<=l,'no upper wall above the garage on '+b.id);
          for(const u of [a+.36,(a+z)/2,z-.36]){
            const centre=yardPoint(frame,...(end?[side*(b.length/2+.63),u]:[u,(b.width/2+.63)*side]));
            assert.ok(drives.some(p=>inCemetery(centre,[...p.ring,p.ring[0]])),
              'connect the apron to its own drive at '+b.id);
          }
        }
      }
      const under=(u,v,h)=>{
        const [x,y]=yardPoint(frame,u,v);
        const p=x-village[0],q=village[1]-y;
        assert.ok(drone(p,q)>=base(b)*scale+h-.001,'flight clearance '+[b.id,u,v,h]);
        return [x,y,p,q];
      };
      for(const [l,r,a,z,y,h]of f.blocks){
        assert.ok(l<r && a<z && y<h);
        for(const u of [l,r])for(const v of [a,z]){
          const [x,n,e,s]=under(u,v,h);
          if(Math.abs(y+1.42*scale)>.001)continue;
          assert.ok(!drives.some(p=>inCemetery([x,n],[...p.ring,p.ring[0]])),'keep each stair off the drive');
          assert.ok([landing,flight].some(o=>{
            const dx=e-o.x,dz=s-o.z,t=Math.sin(o.heading),c=Math.cos(o.heading);
            return Math.abs(dx*t-dz*c)<=o.half+.014 && Math.abs(dx*c+dz*t)<=o.halfWidth+.014;
          }),'landing and stair collisions at '+b.id);
        }
      }
      for(const [corners]of [...f.sheets,...f.lowerRoof?.sheets??[]])for(const pt of corners)under(...pt);
      for(const [l,r,a,z,y,h]of f.lowerRoof?.blocks??[]){
        assert.ok(l<r && a<z && y<h);
        for(const u of [l,r])for(const v of [a,z])under(u,v,h);
      }
      for(const [end,,l,r,y,h] of f.panels){
        const half=(end?b.width:b.length)/2;
        assert.ok(l<r && y<h && Math.max(-l,r)<=half+.001 && h<=b.eave+.001,'opening limits at '+b.id);
      }
    }
    for(const o of contacts)for(const side of [-1,1]){
      const u=side*Math.cos(o.heading),v=side*Math.sin(o.heading);
      const at=d=>({x:o.x+u*d,z:o.z+v*d,y:0,heading:o.heading-side*Math.PI/2,
        vx:-8*u,vz:-8*v,speed:8,spec:CAR_SPEC});
      assert.equal(pushOut(at(o.halfWidth+2.33),[o],true),0);
      const car=at(o.halfWidth+2.21);
      assert.ok(pushOut(car,[o],true)>7.9);
      assert.ok(Math.hypot(car.x-o.x,car.z-o.z)>=o.halfWidth+2.299);
    }
    const spans=new Map();
    const model=new Buildings(row,village,scale,0,styles,undefined,undefined,spans,low?10:undefined,fronts);
    const g=model.mesh.geometry;
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    for(const b of row){
      const {first,end}=spans.get(b);
      const heights=[];
      for(let j=first;j<end;j++)heights.push(g.attributes.position.getY(j)-base(b)*scale);
      assert.ok(Math.abs(Math.max(...heights)-b.ridge)<.01,'upper roof follows the wall batch');
    }
    if(low){
      const camera=new THREE.PerspectiveCamera();
      const move=x=>{
        camera.position.set(x,65,-70);
        camera.updateMatrixWorld();
        model.mesh.onBeforeRender(null,null,camera);
        return g.index.array.subarray(0,g.drawRange.count);
      };
      assert.equal(move(0).length,g.attributes.position.count);
      const far=move(3520);
      assert.ok(far.length<g.attributes.position.count);
      for(const b of row){
        const {first,end}=spans.get(b);
        let peak=-Infinity;
        for(const k of far)if(k>=first && k<end)peak=Math.max(peak,g.attributes.position.getY(k));
        assert.ok(Math.abs(peak-base(b)*scale-b.ridge)<.01,'keep both floors from a distance');
      }
      assert.equal(move(0).length,g.attributes.position.count);
    }
    assert.ok(model.triangles>900 && model.triangles<(low?4400:6500));
    for(let i=0;i<row.length-1;i++)assert.ok(spans.get(row[i]).end<spans.get(row[i+1]).first);
    g.dispose();model.mesh.material.dispose();
  }
  for(const b of row){
    assert.ok(fixture.fronts([b],true).has(b));
    const pad=fixture.grants.steps[0];
    const wing={...b,id:9901,x:pad.east,y:pad.north,length:1,width:1};
    assert.ok(!fixture.fronts([b,wing],true).has(b));
    assert.equal(fixture.grants.steps.length,0);
    assert.equal(fixture.grants.cover.length,0);
    const twin={...b};
    assert.equal(fixture.fronts([b,twin],true).size,0);
  }
  const posts=[{id:0,owner:1406,kind:'railFence'},{id:1,owner:1406,kind:'bin'},
    {id:2,owner:1400,kind:'railFence'}];
  fixture.fronts(row,false);
  assert.deepEqual(fixture.openLawns(posts),[{...posts[1],id:0,scatterSeed:1},{...posts[2],id:1,scatterSeed:2}]);
  for(const alias of [{},{id:9881,buildingId:1406}]){
    const sibling={...row[0],x:row[0].x+129,...alias};
    assert.ok(fixture.fronts([...row,sibling],true).has(row[0]));
    assert.equal(fixture.openLawns(posts),posts,'never remove a fence on a reused ID');
  }
  fixture.complete([],local.filter(r=>r.id!==48),row);
  assert.equal(fixture.grants.cover.length,0);
  assert.equal(fixture.fronts(row,false).size,0);
  assert.equal(fixture.stepObstacles(village,new Set()).length,0);
  assert.equal(fixture.openLawns(posts),posts);
}

function checkEndWalk(site,faces,roads,village,kit,styles){
  const garage=faces.find(b=>b.x===628075.95 && b.y===5053079.4);
  const owner=faces.find(b=>b.id===1404),circle=[628065.45,5053116.84];
  assert.ok(garage && garage.shape==='block' && garage.roof==='gable');
  assert.ok(!garage.site && !garage.buildingId && Number.isSafeInteger(garage.id));
  assert.deepEqual(faces.filter(b=>b.id===garage.id),[garage]);
  const bays=kit.lots.filter(p=>p.driveway &&
    p.ring.some(([e,n])=>Math.hypot(e-garage.x,n-garage.y)<5.23));
  assert.equal(bays.length,1);
  const lane=bays[0],spot={e:garage.x,n:garage.y,az:garage.axisDeg};
  const oneIn=(p,ring)=>inCemetery(p,[...ring,ring[0]]);
  for(const x of [-2.78,-1.54,0,1.54,2.78])
    assert.ok(oneIn(yardPoint(spot,-garage.length/2-.29,x),lane.ring),'reach the garage');
  assert.equal(kit.lots.filter(p=>p!==lane && p.driveway &&
    lane.ring.slice(0,2).every(([x,y])=>p.ring.some(([e,n])=>e===x && n===y))).length,1);
  assert.ok(site.trades.detached.includes(garage),'keep parked vehicles and breakable props out of the shed');
  assert.ok(!site.trades.roofs.includes(garage),'one copy in the drone layer');
  assert.ok(site.trades.outsideRoofs.includes(garage));
  const grid=new BuildingSolids([garage],village);
  assert.equal(grid.solids.length,1);
  const fixture=new TradeBuildings();
  const local=roads.filter(r=>[27,48,131,132,177].includes(r.id));
  const original=faces.filter(b=>b!==garage);
  const fit=(lines,walls,survey=walls)=>fixture.complete(walls,lines,survey).filter(
    b=>Math.hypot(b.x-garage.x,b.y-garage.y)<.1 && !walls.includes(b));
  const [first]=fit(local,[owner]);
  assert.ok(first && fixture.detached.includes(first));
  assert.ok(!fixture.shopFronts([owner,first],true).has(first));
  assert.ok(fixture.fronts([owner,first],true).has(first));
  const moved={...first,x:first.x+.7};
  assert.ok(!fixture.fronts([owner,moved],true).has(moved));
  assert.ok(!fixture.detached.includes(first));
  assert.equal(fit(local,[owner]).length,1);
  assert.ok(fixture.fronts([owner],true).has(owner));
  const path=fixture.grants.steps;
  assert.equal(path.length,15);
  assert.equal(fit(local.map(r=>({...r,pts:[...r.pts].reverse()})),[owner]).length,1);
  assert.ok(fixture.fronts([owner],true).has(owner));
  assert.deepEqual(fixture.grants.steps,path,'keep the complete walk if the road reverses');
  assert.equal(fit(local.slice(1),[owner]).length,0);
  assert.equal(fit(local,[owner,{...owner}]).length,0);
  assert.equal(fit(local,[{...owner,x:owner.x+.15}]).length,0);
  assert.equal(fit(local,[{...owner,site:undefined}]).length,0);
  assert.equal(fit(local,[owner,garage]).length,0);
  assert.equal(fit(local,[owner],[garage]).length,0);
  for(const [u,v]of [[0,.22],[-7,-2.13],[-16,.02]]){
    const [x,y]=yardPoint(spot,u,v);
    const annex={...garage,id:7780,x,y,width:.6,length:.8};
    assert.equal(fit(local,[owner,annex]).length,0);
    assert.equal(fit(local,[owner],[annex]).length,0);
    const road={...local[0],id:7769,name:'New road',pts:[[x-2,y],[x+2,y]]};
    assert.equal(fit(local.concat(road),[owner]).length,0);
  }
  const home={e:owner.x,n:owner.y,az:owner.axisDeg};
  let prev;
  for(const low of [true,false])for(const scale of [1,1.5,3]){
    const fronts=site.trades.fronts(faces,low,scale);
    const depot=fronts.get(garage);
    // Keep the garage within the same budget as the six houses
    // on the court. It is outside the commercial frontage batch.
    const group=faces.filter(b=>grantsBuildings.includes(b.id) || b===garage);
    assert.equal(group.length,7);
    const block=new Buildings(group,village,scale,0,styles,undefined,{value:.5},undefined,low?10:undefined,fronts);
    assert.ok(block.triangles<(low?4400:6500));
    for(const name of ['position','snowHeight'])assert.ok(block.mesh.geometry.getAttribute(name).array.every(Number.isFinite));
    block.mesh.geometry.dispose();block.mesh.material.dispose();
    assert.equal(depot.panels.filter(([end,side,l,r,,,colour])=>end && side===-1 && colour==='#f1f0ec' && Math.abs(r-l-2.78)<.001).length,2);
    const pads=site.trades.grants.steps.filter(p=>p.owner===owner.id).slice(2);
    assert.equal(pads.length,13);
    assert.deepEqual(pads,prev??=pads);
    for(const p of pads)for(const a of [-1,1])for(const z of [-1,1]){
      const [e,n]=yardPoint({e:p.east,n:p.north,az:p.heading*180/Math.PI},p.half*a,p.halfWidth*z);
      assert.ok(Math.hypot(e-circle[0],n-circle[1])>11.46,'leave the turning circle clear');
      assert.ok(Math.hypot(e-628072.65,n-5053107.42)>1,'clear the hydrant');
    }
    const tops=fronts.get(owner).sheets.filter(([,c])=>c==='#c5c2bd' || c==='#b9b7b2');
    assert.ok(tops.length>=pads.length);
    for(const [i,[corners]]of tops.entries()){
      if(i){
        const previous=tops[i-1][0];
        for(const j of [0,1])for(const axis of [0,1])
          assert.ok(Math.abs(corners[j][axis]-previous[3-j][axis])<.001);
        const drop=previous[0][2]-corners[0][2];
        assert.ok(drop>0 && drop<.206);
      }
      for(const [u,v]of corners){
        const [x,y]=yardPoint(home,u,v);
        assert.ok(pads.some(p=>{
          const e=x-p.east,n=y-p.north,a=Math.sin(p.heading),b=Math.cos(p.heading);
          return Math.abs(e*a+n*b)<p.half+.001 && Math.abs(e*b-n*a)<p.halfWidth+.001;
        }),'solid under each corner');
      }
    }
    assert.equal(site.trades.stepObstacles(village,new Set([1404])).length,56);
    const top=roofHeights(site.trades.outsideRoofs,village,scale,0);
    assert.ok(top(garage.x-village[0],village[1]-garage.y)>=garage.ground*scale+garage.ridge-.001);
  }
  const crossing=yardPoint(home,-1.5,-owner.width/2-8.23);
  const newWing={...owner,id:8383,length:.56,width:.37,x:crossing[0],y:crossing[1]};
  fixture.complete([],local,[owner]);
  assert.ok(fixture.fronts([owner,newWing],true).has(owner));
  assert.equal(fixture.grants.steps.length,2);
  fixture.complete([],local,original);
  assert.equal(fixture.grants.steps.length,0);
}

async function checkServiceDrops(land, load, village, roads, pack, kit) {
  const source = readFileSync(land + '/buildings.json','utf8');
  const {buildings} = JSON.parse(source);
  await applyBuildingFoundations(buildings, source, load('building-foundations'));
  const base = readBuildingStyles(load('building-styles'));
  const site = new PortHawkesburySite(village);
  const active = applyPropertyLookPack(pack, site.fitRoofs(site.buildings(buildings)), base);
  const styles = {...base, ...active.styles};
  const shared = harmonizeSharedBuildings(active.buildings, styles, roads, new Set(Object.keys(active.styles)));
  const complete=site.trades.complete(shared?.buildings ?? active.buildings,roads,buildings);
  const faces = clearBuildingsForRoads(complete, village, roads);
  for(const low of [true,false])checkLandings(roads,faces,village,low);
  checkHillFronts(site,faces,roads,village,kit,shared?.styles??styles);
  checkCourtPairs(site,faces,roads,village,kit,shared?.styles??styles);
  checkGrantsPorches(site,faces,roads,village,kit,shared?.styles??styles);
  await checkIslandDoors(land,load,village,roads,faces,shared?.styles ?? styles,site);
  const homes=[608,609,610,613,614,615,616,637,638,643,644,650,651,652,653]
    .map(id=>faces.find(b=>b.id===id));
  assert.ok(homes.every(b=>b?.kind==='house' && !b.shape));
  const corner=homes.at(-1);
  const drives=kit.lots.filter(p=>p.driveway);
  assert.ok(drives.some(p=>p.surface===2 && p.ring.some(([x,y])=>Math.hypot(x-628878,y-5052747.2)<.1)));
  for(const a of drives)assert.ok(!inCemetery([corner.x,corner.y],[...a.ring,a.ring[0]]));
  for(const low of [true,false])for(const grade of [1,1.5,3]){
    const fronts=site.trades.fronts(faces,low,grade);
    const top=fronts.get(corner);
    assert.ok(top.blocks.some(([a,b,d,e])=>e>corner.width/2+1.7 && b-a>4),'deck faces Harold');
    assert.ok(fronts.get(homes[4]).panels.some(p=>p[6]==='#e4cf9b' && p[0]===false));
    assert.equal(fronts.get(homes[5]).panels.filter(p=>p[6]===null && !p[0] && p[4]<.55 && p[5]<1.15).length,4);
    const hip=homes.find(b=>b.id===613);
    const chimney=fronts.get(hip).blocks.find(b=>b[6]==='#874936');
    const shellSpans=new Map();
    const shell=new Buildings([hip],village,grade,0,shared?.styles??styles,undefined,undefined,
      shellSpans,undefined,new Map([[hip,{panels:[],strokes:[]}]]));
    shell.mesh.material.side=THREE.DoubleSide;
    const bottom=shellSpans.get(hip).base;
    const az=hip.axisDeg*Math.PI/180;
    for(const u of chimney.slice(0,2))for(const v of chimney.slice(2,4)){
      const p=new THREE.Vector3(hip.x-village[0]+u*Math.sin(az)+v*Math.cos(az),bottom+chimney[5],
        village[1]-hip.y-u*Math.cos(az)+v*Math.sin(az));
      const ray=new THREE.Raycaster(p,new THREE.Vector3(0,-1,0),0,chimney[5]-chimney[4]);
      const hit=ray.intersectObject(shell.mesh,false)[0];
      assert.ok(hit && hit.point.y>bottom+hip.eave,'chimney must meet the hip at all four corners');
    }
    shell.mesh.geometry.dispose();
    shell.mesh.material.dispose();
    for(const b of homes){
      const front=fronts.get(b);
      assert.ok(front && front.panels.some(p=>p[6]===null && !p[0]));
      for(const [end,,a,c,d,e] of front.panels){
        const half=(end?b.width:b.length)/2;
        assert.ok(a<c && d<e && Math.max(-a,c)<=half+.001 && e<=b.eave+.001,'window or trim outside wall '+b.id);
      }
      for(const [u,v,x,y,h,t] of front.blocks){
        assert.ok(u<v && x<y && h<t && t<=b.ridge+1);
        if(h<0)assert.ok(h<=-.79*grade,'support reaches below lower corner');
      }
    }
    const spans=new Map();
    const batch=new Buildings(homes,village,grade,0,shared?.styles??styles,undefined,{value:.5},spans,low?10:undefined,fronts);
    assert.equal(spans.size,15);
    assert.ok(batch.triangles<(low?2950:4030));
    assert.ok(batch.mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(batch.mesh.geometry.attributes.snowHeight.array.every(Number.isFinite));
    batch.mesh.geometry.dispose();
    batch.mesh.material.dispose();
  }
  const stale=homes.map(h=>({...h,eave:h.eave+.19}));
  const generic=site.trades.fronts(faces.concat(stale),false);
  assert.ok(stale.every(b=>!generic.has(b)),'changed walls use the regular finish');
  const court=[584,585,586,587,588,589,590,591,592,596,597,598,3089]
    .map(i=>faces.find(b=>b.id===i));
  assert.ok(court.every(b=>b?.kind==='house' && !b.shape));
  // The precise root uses its own two-metre cell. A survey point
  // next to it must still be suppressed across a cell or tile edge.
  {
    const base={manifest:{origin:[0,0],village:[0,0]},surfaceAt:()=>({level:8}),
      low:true,groundClassAt:()=>0,clear:[],heightAt:()=>3};
    const plant={x:12.031,z:20.2,yard:true,seed:31,kind:1,radius:2.6,height:6,colour:0x766046};
    const fine=(mask,trees,returns=[],terrain=base)=>{
      const layer=new Trees(['0_0','1_0'],'',terrain,false,undefined,false,undefined,undefined,trees);
      const points=new DataView(new ArrayBuffer(8*returns.length));
      for(const [i,x] of returns.entries()){
        points.setUint16(i*8,Math.round(x*256),true);
        points.setUint16(i*8+2,Math.round(20.2*256),true);
        points.setUint8(i*8+4,30);points.setUint8(i*8+5,26);
        points.setUint8(i*8+6,1);points.setUint8(i*8+7,123);
      }
      layer.pavedMasks.set('0_0',mask);
      layer.plant('0_0',points);
      const tile=layer.tiles.get('0_0'),count=tile.meshes.reduce((n,m)=>n+m.count,0);
      for(const mesh of tile.meshes)mesh.dispose();
      for(const g of layer.shapes)g.dispose();
      for(const m of [layer.material,layer.nearMaterial,layer.farMaterial])m.dispose();
      return count;
    };
    const mask=new Uint8Array(128*128),cell=10*128+6;
    assert.equal(fine(null,[plant],[11.95,14.12]),2,'one trunk beside the return in the adjacent cell');
    assert.equal(fine(null,[{...plant,x:256.03}],[255.95,253.84]),1,'a return just across the tile seam');
    mask[cell-1]=1;
    assert.equal(fine(mask,[plant]),1,'allow neighbouring pavement');
    mask[cell]=2;
    assert.equal(fine(mask,[plant]),0,'no plant on gravel');
    mask.fill(1);
    assert.equal(fine(mask,[plant]),0,'no plant on a paved pad');
    assert.equal(fine(null,[plant],[],{...base,groundClassAt:()=>6}),0);
    assert.equal(fine(null,[plant],[],{...base,sidewalks:{vegetationAt:()=>true}}),0);
    assert.equal(fine(mask,[{...plant,kind:4,yard:undefined}]),1,'keep existing hedge placement');
  }
  // The roadside banks survive even when the shop street is absent.
  // Count the home gardens separately in both versions of that test.
  const {reevesBanks}=await import('../web/src/hawkesbury-turns.ts');
  const planned=[];
  reevesBanks(planned,village);
  const positions=new Set(planned.map(p=>[p.x,p.z].join(',')));
  const bank=p=>positions.has([p.x,p.z].join(','));
  const {millBanks}=await import('../web/src/hawkesbury-tupper.ts');
  const mill=[];
  millBanks(mill,village);
  const banks=new Set(mill.map(t=>[t.x,t.z].join(',')));
  const {hillGardens}=await import('../web/src/hawkesbury-straitview.ts');
  const hillside=[];
  hillGardens(hillside,village);
  const registered=new Set(hillside.map(p=>[p.x,p.z].join(',')));
  const hill=p=>registered.has([p.x,p.z].join(','));
  assert.equal(registered.size,186);
  assert.ok(hillside.every(t=>t.yard && [0,1,4].includes(t.kind) && t.height>0 && t.radius>0));
  {
    const origin=load('manifest').origin;
    const lanes=roads.filter(r=>r.name==='Straitview Street'||r.name==='Prince Street');
    const grow=(paths,walls=faces)=>townStreets(paths,village,false,origin,walls).planting.filter(hill);
    const stand=grow(lanes);
    assert.deepEqual(stand,hillside,'keep the gap at the end and the trees on both sides');
    assert.deepEqual(grow(lanes.map(r=>({...r,pts:[...r.pts].reverse()}))),stand);
    for(const road of lanes)assert.equal(grow([road]).length,0,'both parts of the junction must fit');
    const tree=stand[0],e=tree.x+village[0],n=village[1]-tree.z;
    const wall={...faces[0],x:e,y:n,length:4,width:2,axisDeg:31};
    assert.ok(!grow(lanes,faces.concat(wall)).some(t=>t.x===tree.x && t.z===tree.z));
    const path={...lanes[0],name:'New road',id:8888,pts:[[e-2,n],[e+2,n]]};
    assert.ok(!grow(lanes.concat(path)).some(t=>t.x===tree.x && t.z===tree.z));
    const tail=lanes.find(r=>r.name==='Straitview Street').pts.at(-1);
    const end=stand.filter(t=>Math.hypot(t.x+village[0]-tail[0],village[1]-t.z-tail[1])<44);
    assert.ok(end.filter(t=>t.kind===0 && t.height>=6).length>30);
    for(const p of stand){
      const point=[p.x+village[0],village[1]-p.z];
      for(const drive of drives)assert.ok(!inCemetery(point,[...drive.ring,drive.ring[0]]));
    }
  }
  const {courtGardens}=await import('../web/src/hawkesbury-nova.ts');
  const novaPlants=[];
  courtGardens(novaPlants,village);
  const pegs=new Set(novaPlants.map(t=>[t.x,t.z].join(',')));
  const courtTree=p=>pegs.has([p.x,p.z].join(','));
  assert.equal(pegs.size,229);
  assert.equal(novaPlants.length,pegs.size,'one tree per position on Nova Court');
  {
    const lanes=roads.filter(r=>r.id===163 || r.id===132);
    const grow=(paths,walls=faces)=>townStreets(paths,village,false,load('manifest').origin,walls)
      .planting.filter(courtTree);
    assert.deepEqual(grow(lanes),novaPlants);
    assert.deepEqual(grow(lanes.map(r=>({...r,pts:[...r.pts].reverse()}))),novaPlants);
    for(const r of lanes)assert.equal(grow([r]).length,0);
    const tall=novaPlants.filter(t=>t.height>6.3 && t.kind!==4);
    assert.ok(tall.length>=24);
    for(const p of novaPlants){
      assert.ok(p.yard && p.radius>0 && p.height>0 && [0,1,4].includes(p.kind));
      const pos=[p.x+village[0],village[1]-p.z];
      for(const drive of drives)assert.ok(!inCemetery(pos,[...drive.ring,drive.ring[0]]));
    }
    const t=novaPlants.find(p=>p.height>5 && p.kind===1),x=t.x+village[0],y=village[1]-t.z;
    const wing={...faces[0],x,y,length:5,width:4,axisDeg:46};
    const cut={...lanes[0],id:9998,name:'New road',pts:[[x-3,y],[x+3,y]]};
    const same=p=>p.x===t.x && p.z===t.z;
    assert.ok(!grow(lanes,faces.concat(wing)).some(same));
    assert.ok(!grow(lanes.concat(cut)).some(same));
  }
  const {bendGardens}=await import('../web/src/hawkesbury-crandall.ts');
  const besideBend=[];
  bendGardens(besideBend,village);
  const positionsOnBend=new Set(besideBend.map(t=>[t.x,t.z].join(',')));
  const bendTree=t=>positionsOnBend.has([t.x,t.z].join(','));
  assert.equal(positionsOnBend.size,158);
  assert.equal(besideBend.length,positionsOnBend.size);
  for(const t of besideBend){
    assert.ok(t.yard && [0,1,4].includes(t.kind) && t.height>0 && t.radius>0);
    const pos=[t.x+village[0],village[1]-t.z];
    for(const d of drives)assert.ok(!inCemetery(pos,[...d.ring,d.ring[0]]));
  }
  const {ridgeBrush}=await import('../web/src/hawkesbury-understory.ts');
  const brush=[];
  ridgeBrush(brush,village);
  const clumpSites=new Set(brush.map(t=>[t.x,t.z].join(',')));
  const clump=t=>clumpSites.has([t.x,t.z].join(','));
  function gardens(area){
    assert.deepEqual(area.planting.filter(clump),brush);
    const all=area.planting.slice(area.hedges.length);
    assert.deepEqual(all.filter(bendTree),besideBend);
    const roots=all.filter(bank);
    assert.deepEqual(all.filter(hill),hillside);
    assert.deepEqual(all.filter(courtTree),novaPlants);
    assert.equal(roots.length,441);
    assert.equal(new Set(roots.map(p=>[p.x,p.z].join(','))).size,positions.size);
    const woods=all.filter(p=>banks.has([p.x,p.z].join(',')));
    assert.equal(woods.length,421);
    return all.filter(p=>!clump(p) && !bendTree(p) && !courtTree(p) && !hill(p) && !bank(p) && !banks.has([p.x,p.z].join(',')));
  }
  for(const low of [true,false]){
    const fitted=townStreets(roads,village,low,load('manifest').origin,faces,
      {styles:shared?.styles??styles,houses:site.waterfront});
    checkHydrants(fitted,village,low,true);
    if(!low)checkEndWalk(site,faces,roads,village,fitted,shared?.styles??styles);
    const visible=fitted.planting.filter(bank);
    assert.deepEqual(fitted.planting.filter(hill),hillside);
    assert.deepEqual(fitted.planting.filter(courtTree),novaPlants);
    assert.deepEqual(fitted.planting.filter(bendTree),besideBend);
    assert.deepEqual(fitted.planting.filter(clump),brush);
    for(const p of besideBend)assert.ok(!fitted.streetFinish.excludesTree(p.x+village[0],village[1]-p.z));
    for(const p of novaPlants)assert.ok(!fitted.streetFinish.excludesTree(p.x+village[0],village[1]-p.z));
    for(const p of hillside)assert.ok(!fitted.streetFinish.excludesTree(p.x+village[0],village[1]-p.z));
    assert.equal(visible.length,422,'keep the banks outside buildings and drives');
    for(const p of visible)assert.ok(!fitted.streetFinish.excludesTree(p.x+village[0],village[1]-p.z));
  }
  const ryans=dataForGardens();
  function dataForGardens(){
    const roadsHere=roads.filter(r=>r.name==='Ryans Road');
    const area=townStreets(roadsHere,village,false,load('manifest').origin,faces);
    assert.equal(area.planting.length-area.hedges.length,10);
    const withoutShop=townStreets(roads.filter(r=>r.id!==281),village,false,load('manifest').origin);
    const rest=gardens(withoutShop);
    // Keep the earlier twenty trees when adding the seventeen side-street trees.
    const otherGardens=gardens(townStreets(roads.filter(r=>r.id!==281 &&
      ![12,20,21,114,138,243].includes(r.id)),village,false,load('manifest').origin));
    assert.equal(otherGardens.length,20);
    assert.ok(otherGardens.every(p=>rest.some(t=>p.x===t.x && p.z===t.z)));
    assert.equal(rest.length,37);
    const full=gardens(kit);
    assert.equal(full.length,rest.length+162);
    assert.ok(rest.every(p=>full.some(q=>p.x===q.x && p.z===q.z)),'keep all other garden trees');
    const trees=area.planting.slice(area.hedges.length);
    for(const {x,z} of trees){
      const pos=[x+village[0],village[1]-z];
      for(const {ring} of drives)assert.ok(!inCemetery(pos,[...ring,ring[0]]),'driveway free of garden trees');
      const edge=kit.streetFinish.surface(x,z);
      assert.ok(!edge || edge.dist>edge.half+.8);
    }
    const pine=trees.find(p=>p.kind===0 && p.height>8);
    assert.ok(pine);
    const e=pine.x+village[0],n=village[1]-pine.z;
    const cover={...faces[0],x:e,y:n,axisDeg:47,length:3,width:2};
    const branch={...roadsHere[0],name:'Added road',id:999,pts:[[e-1,n],[e+1,n]]};
    const visible=(lines,walls)=>townStreets(lines,village,false,load('manifest').origin,walls).planting
      .some(p=>Math.hypot(p.x-pine.x,p.z-pine.z)<.1);
    assert.ok(visible(roadsHere,faces));
    assert.ok(!visible(roadsHere,[...faces,cover]));
    assert.ok(!visible([...roadsHere,branch],faces));
    return area;
  }
  assert.ok(ryans.planting.some(p=>p.colour===0x5b3035));
  const weathered=court.find(b=>b.id===598);
  for(const low of [true,false])for(const grade of [1,1.5,3]){
    const set=site.trades.fronts(faces,low,grade);
    const target=id=>set.get(court.find(b=>b.id===id));
    assert.equal(target(589).strokes.length,low?20:40,'circular vent in the projecting gable');
    const vents=target(589).strokes.flatMap(s=>s[2].map(p=>p[0]));
    const window=target(589).panels.find(p=>p[0] && p[6]===null && p[3]-p[2]>3);
    assert.ok(Math.abs(Math.max(...vents)+Math.min(...vents)-window[2]-window[3])<.001,
      'the vent sits above the three-part window');
    const posts=target(596).blocks.filter(([a,b,x,y,h,t])=>h===.96 && t===3.24);
    assert.equal(posts.length,2);
    for(const [l,r,d,v,h] of posts)assert.ok(target(596).blocks.some(([a,b,x,y,base,t])=>
      a<=l && b>=r && x<=d && y>=v && base<h && t>=h),'portico post rests on the landing');
    for(const [id,walls] of [[585,3.012],[588,2.882],[587,2.91],[591,3.43]]) {
      const canopies=target(id).sheets.filter(([corners,paint])=>paint==='#444042' && corners[0][2]===corners[1][2] &&
        corners[0][2]>corners[2][2] && Math.abs(corners[0][0]-corners[1][0])>3);
      assert.equal(canopies.length,id===588?2:1);
      for(const [corners] of canopies)assert.ok(corners[0][2]<walls,'canopy below eaves and trim '+id);
    }
    for(const id of [584,586]){
      const ends=target(id).sheets.filter(([p])=>p.every(a=>a[1]===p[0][1]) &&
        p[2][2]-p[0][2]>.5 && Math.abs(p[3][0]-p[2][0])<.01);
      assert.equal(ends.length,2,'both ends of a projecting gable are closed');
      assert.ok(Math.abs(ends[0][0][0][1]-ends[1][0][0][1])>3);
      // Sample both sloping joints. A raised tile can leave a slit
      // above a complete rear wall even when both ends are present.
      const [l,r,peak]=ends[1][0],middle=(l[0]+r[0])/2;
      const edges=target(id).sheets.filter(([p])=>p.every(a=>a[1]===l[1]) &&
        Math.abs(p[0][0]-p[3][0])<.001 && Math.abs(p[1][0]-p[2][0])<.001);
      assert.equal(edges.length,2,'both back edges have fascia');
      for(const [[a,b,c,d]] of edges){
        assert.ok(target(id).sheets.some(([p])=>p[2][1]!==a[1] &&
          p[0].every((x,i)=>x===a[i]) && p[1].every((x,i)=>x===b[i])),'fascia meets the roof');
        for(const t of [0,.25,.5,.75,1]){
          const t0=t*(r[0]-middle)/Math.abs(c[0]-middle);
          const top=peak[2]*(1-t)+l[2]*t;
          assert.ok(d[2]*(1-t0)+c[2]*t0<=top && a[2]*(1-t0)+b[2]*t0>=top,'close the rear slope');
        }
      }
    }
    assert.ok(target(590).panels.some(p=>p[0] && p[1]===1 && p[4]<.1 && p[5]>2),'entry on side wall');
    for(const [id,n] of [[590,1],[597,2],[598,2]]){
      const lights=target(id).panels.filter(p=>p[6]===null && p[7]<0);
      assert.equal(lights.length,n,'dormer glazing '+id);
      const house=court.find(b=>b.id===id);
      for(const [end,,l,r,y,h,,offset] of lights){
        assert.ok(!end && y>house.eave-offset*(house.ridge-house.eave)/(house.width/2) &&
          h<house.ridge && r-l>1,'dormer window clears the slope');
      }
    }
    for(const b of court){
      const f=set.get(b);
      assert.ok(f && f.panels.some(p=>p[6]===null),'front glazing '+b.id);
      for(const [end,,l,r,y,h,,offset] of f.panels){
        const half=(end?b.width:b.length)/2;
        assert.ok(l<r && y<h && l>=-half-.005 && r<=half+.005 && h<b.ridge &&
          Number.isFinite(offset),'window or trim fits '+b.id);
      }
      for(const [u,v,x,y,h,t] of f.blocks){
        assert.ok(u<v && x<y && h<t && t<=b.ridge+1.1,'box dimensions '+b.id);
      }
      for(const [corners] of f.sheets){
        assert.equal(corners.length,4);
        assert.ok(corners.flat().every(Number.isFinite));
      }
    }
    for(const id of [584,588,590,596,597,598]){
      const b=court.find(b=>b.id===id),az=b.axisDeg*Math.PI/180;
      const sill=target(id).blocks.filter(a=>a[6]==='#8c8883');
      assert.equal(sill.length,id===596 || id===598 ? 2 : 1,'garage bays '+id);
      for(const [l,r,a,c,base] of sill){
        assert.ok(base<=-grade && r-l>2.6);
        const d=Math.abs(a)>Math.abs(c)?a:c;
        const apron=target(id).sheets.find(([p,colour])=>colour==='#a5a099' &&
          Math.abs((p[0][0]+p[1][0])-(l+r))<.01)?.[0];
        assert.ok(apron && apron[0][2]===apron[1][2] && Math.abs(apron[2][1]-d)<.01);
        const floor=apron[0][2], top=target(id).panels.find(p=>p[6]==='#dadbd9' &&
          Math.abs(p[2]+p[3]-l-r)<.01);
        assert.ok(top && Math.abs(top[4]-floor-.022)<.001,'garage reaches apron '+id);
        if(id===596)assert.ok(floor<-.51*grade+.05,'twin garage follows the lower drive');
        if(id===584)assert.ok(floor<-.41*grade+.05,'garage follows the lower drive');
        for(const u of [l+.29,(l+r)/2,r-.29]){
          const p=[b.x+u*Math.sin(az)+d*Math.cos(az),b.y+u*Math.cos(az)-d*Math.sin(az)];
          assert.ok(drives.some(f=>inCemetery(p,[...f.ring,f.ring[0]])),'drive meets the sill '+id);
        }
      }
    }
    const spans=new Map();
    const batch=new Buildings(court,village,grade,0,shared?.styles??styles,undefined,{value:.5},spans,low?10:undefined,set);
    assert.equal(spans.size,court.length);
    assert.ok(batch.triangles<5200,'court triangles '+batch.triangles);
    for(const a of ['position','snowHeight'])assert.ok(batch.mesh.geometry.attributes[a].array.every(Number.isFinite));
    batch.mesh.geometry.dispose();
    batch.mesh.material.dispose();
  }
  const wrong=[{...weathered,axisDeg:weathered.axisDeg+.1},{...weathered,x:weathered.x+.12},
    {...weathered,eave:weathered.eave+.28},{...weathered,buildingId:weathered.id}];
  const fallback=site.trades.fronts(faces.concat(wrong),false);
  assert.ok(wrong.every(b=>!fallback.has(b)),'keep the regular front if the walls change');
  {
    const row=faces.filter(b=>[569,570,571,572,574,575,576,577].includes(b.id));
    assert.equal(row.length,8);
    const trades=new TradeBuildings();
    const alt=row.find(b=>b.id===576);
    const changed=[{...alt,roof:'shed'},{...alt,axisDeg:alt.axisDeg+.5},{...alt,floorGround:alt.ground-.9},
      {...alt,site:undefined},{...alt,length:alt.length+1},{...alt,buildingId:alt.id}];
    assert.equal(trades.fronts(changed,false).size,0,'leave an unmatched roof alone');
    for(const low of [true,false])for(const grade of [1,1.5,3]){
      const view=trades.fronts(row,low,grade);
      assert.equal(view.size,8);
      const floor=roofHeights(row.concat(trades.porchRoofs),village,grade,0);
      const clearance=(b,u,v,h)=>{
        const [east,north]=yardPoint({e:b.x,n:b.y,az:b.axisDeg},u,v);
        assert.ok(floor(east-village[0],village[1]-north)>=(b.floorGround??b.ground)*grade+h-.001,
          'drone reaches the front of '+b.id+' at '+[u,v,h]);
      };
      const find=id=>row.find(b=>b.id===id);
      clearance(find(571),2.43,-9.59/2-1.25,2.33);
      clearance(find(572),10.7/2+1.12,.93,2.42);
      clearance(find(576),-11.89/2-1.35,2.4,2.33);
      for(const [b,wall] of view){
        for(const [l,r,p,q,,h] of wall.blocks)
          for(const u of [l,r])for(const v of [p,q])clearance(b,u,v,h);
        for(const [corners] of wall.sheets)for(const corner of corners)clearance(b,...corner);
      }
      const noWhite=trades.fronts(row.filter(b=>b.id!==571),low,grade);
      assert.equal(noWhite.size,7);
      const fresh=roofHeights(trades.porchRoofs,village,grade,0),former=find(571);
      const [e0,n0]=yardPoint({e:former.x,n:former.y,az:former.axisDeg},2.43,-6.045);
      assert.equal(fresh(e0-village[0],village[1]-n0),-Infinity,'clear a retired bay on a second pass');

      for(const [b,f] of view){
        assert.ok(f.panels.some(p=>p[6]===null));
        for(const [end,,a,c,l,h,,d] of f.panels){
          const span=(end?b.width:b.length)/2;
          assert.ok(a<c && a>=-span-.001 && c<=span+.001 && l<h && h<b.ridge && Number.isFinite(d),
            'opening fits the wall '+b.id);
        }
        for(const [l,u,v,k,a,c] of f.blocks)assert.ok(l<u && v<k && a<c && c<=b.ridge+1.1);
        for(const [corners] of f.sheets)assert.ok(corners.length===4 && corners.flat().every(Number.isFinite));
      }
      for(const id of [570,575]){
        const b=row.find(x=>x.id===id),f=view.get(b),angle=b.axisDeg*Math.PI/180;
        const doors=f.panels.filter(p=>p[6]==='#dadbd9');
        assert.equal(doors.length,2);
        const aprons=f.sheets.filter(s=>s[1]==='#a5a099');
        assert.equal(aprons.length,2);
        for(const [corners] of aprons){
          const [[x,,y],[z]]=corners;
          assert.ok(doors.some(p=>Math.abs(p[2]+p[3]-x-z)<.001 && Math.abs(p[4]-y-.022)<.001),
            'door meets its own apron');
          if(id===575)assert.ok(y<.05-.65*grade,'garage opens onto the lower drive');
          const [a,v]=corners[2],[c]=corners[3];
          for(const u of [a-.295,(a+c)/2,c+.295]){
            const p=[b.x+u*Math.sin(angle)+v*Math.cos(angle),b.y+u*Math.cos(angle)-v*Math.sin(angle)];
            assert.ok(drives.some(f=>inCemetery(p,[...f.ring,f.ring[0]])),'paved to the entrance '+id);
          }
        }
      }
      for(const id of [569,574,576])assert.equal(view.get(row.find(b=>b.id===id)).profile,'gable');
      const white=row.find(b=>b.id===571),porch=view.get(white).blocks;
      const [left,right,inner,outer,threshold,lintel]=porch.find(p=>p[6]==='#61514f');
      const [start,stop,back,edge,,height]=porch.find(p=>p[6]==='#918073');
      assert.ok(right-left<.1 && outer-inner>1 && lintel-threshold>1.82);
      assert.ok(start<left && right<stop && back<inner && outer<edge && height===threshold,
        'door opens onto the deck on the short side of the bay');
      const rail=porch.find(p=>p[6]==='#695142' && p[1]-p[0]>4);
      assert.ok(rail[3]<inner-.06 && rail[2]>back,'rail clears the doorway and stays over the deck');
      const side=view.get(alt),ramp=side.blocks.filter(p=>p[2]>alt.width/2-.09 && p[5]<.102);
      assert.ok(ramp.length>=4 && ramp.at(-1)[5]<-.6*grade,'steps down to the side drive');
      const canopy=side.sheets.filter(([p])=>p.some(([u])=>u<-alt.length/2-1.4));
      assert.equal(canopy.length,3);
      for(const [p] of canopy)assert.ok(p.every(c=>c[2]<2.56),'flashing below the blue eave');
      const spans=new Map();
      const homes=new Buildings(row,village,grade,0,shared?.styles??styles,undefined,{value:.5},spans,low?10:undefined,view);
      assert.equal(spans.size,8);
      assert.ok(homes.triangles<3250,'Ryans front triangles '+homes.triangles);
      for(const a of ['position','snowHeight'])assert.ok(homes.mesh.geometry.attributes[a].array.every(Number.isFinite));
      homes.mesh.geometry.dispose();
      homes.mesh.material.dispose();
    }
  }
  {
    const detached=site.trades.outsideRoofs.filter(h=>h.buildingId===undefined);
    assert.equal(detached.length,7);
    assert.deepEqual(detached,site.trades.detached);
    const booths=detached.filter(b=>b.x<628000);
    assert.equal(booths.length,2);
    assert.ok(booths.every(b=>faces.includes(b) && b.kind==='shed' &&
      b.length===4.84 && b.width===3.64 && !buildings.some(source=>source.id===b.id)));
    assert.equal(new Set(booths.map(b=>b.id)).size,2);
    const stands=new BuildingSolids(booths,village);
    assert.equal(stands.solids.length,2);
    for(const booth of booths)for(const b of faces)if(b!==booth)
      assert.ok(!overlap(bounds(b),bounds(booth)),'leave clear space beside the booths');
    const kioskTest=(lines,survey)=>{
      const trades=new TradeBuildings();
      return trades.complete(shared?.buildings??active.buildings,lines,survey)
        .filter(b=>booths.some(h=>h.x===b.x && h.y===b.y));
    };
    const water=roads.filter(r=>r.name==='Water Street');
    const reverse=roads.map(r=>water.includes(r)?{...r,pts:[...r.pts].reverse()}:r);
    assert.deepEqual(kioskTest(reverse,buildings),booths);
    for(const road of water){
      assert.equal(kioskTest(roads.filter(r=>r!==road),buildings).length,0);
      for(const change of [{kind:3},{halfWidth:3.2},{washboard:true},
          {pts:road.pts.map(([x,n],j)=>j===6?[x+.3,n]:[x,n])}]){
        assert.equal(kioskTest(roads.map(r=>r===road?{...r,...change}:r),buildings).length,0);
      }
    }
    for(const b of booths){
      const extra={...b,id:99875,x:b.x+.14};
      const left=kioskTest(roads,[...buildings,extra]);
      assert.equal(left.length,1);
      assert.ok(!left.some(stand=>stand.x===b.x));
      const through={...water[0],id:99879,name:'Survey road',halfWidth:1.15,
        pts:[yardPoint({e:b.x,n:b.y,az:b.axisDeg},3.88,-2),yardPoint({e:b.x,n:b.y,az:b.axisDeg},3.88,2)]};
      assert.ok(!kioskTest([...roads,through],buildings).some(stand=>stand.x===b.x),'check canopy');
    }
    const tabletops=view=>view.surfaces.filter(p=>p.street==='Water Street tables' && p.lift===.759);
    for(const low of [false,true]){
      const view=townStreets(water,village,low,load('manifest').origin,faces);
      assert.equal(view.planting.filter(t=>t.yard).length,3);
      const tops=tabletops(view);
      const contacts=view.walls.filter(b=>b.half===.946 && b.halfWidth===.846);
      const columns=list=>list.walls.filter(b=>Math.abs(b.half-.0475)<1e-6 && b.halfWidth===.0485);
      const posts=columns(view);
      assert.equal(posts.length,4);
      for(const b of booths)for(const z of [-1.82,1.82]){
        const [e,n]=yardPoint({e:b.x,n:b.y,az:b.axisDeg},3.7775,z);
        assert.equal(posts.filter(p=>Math.hypot(p.x+village[0]-e,village[1]-p.z-n)<.001).length,1);
      }
      assert.equal(tops.length,4);
      assert.equal(contacts.length,4);
      for(const [i,t] of tops.entries()){
        const x=t.points.reduce((n,p)=>n+p[0]/4,0),y=t.points.reduce((n,p)=>n+p[1]/4,0);
        assert.ok(Math.hypot(x-village[0]-contacts[i].x,village[1]-y-contacts[i].z)<.001);
      }
      const missing=faces.filter(b=>b!==booths[0]);
      const kept=townStreets(water,village,low,load('manifest').origin,missing);
      assert.equal(tabletops(kept).length,0);
      assert.equal(columns(kept).length,2);
      for(const grade of [1,1.5,3]){
        const all=site.trades.fronts(faces,low,grade);
        const roof=roofHeights(site.trades.porchRoofs,village,grade,0);
        assert.deepEqual(booths.map(b=>all.get(b).wall),['#35d9e2','#ffe067']);
        const geometry=new Buildings(booths,village,grade,0,{},undefined,{value:0},undefined,
          low?10:undefined,all);
        assert.ok(geometry.triangles>200 && geometry.triangles<650);
        const vertices=geometry.mesh.geometry.attributes.position;
        for(let i=0;i<vertices.count;i++)assert.ok(vertices.getY(i)>grade*.9,'no kiosk walls through the harbour');
        assert.ok(geometry.mesh.geometry.attributes.position.array.every(Number.isFinite));
        for(const b of booths){
          const [e,n]=yardPoint({e:b.x,n:b.y,az:b.axisDeg},3.91,1.942);
          assert.ok(roof(e-village[0],village[1]-n)>b.ground*grade+b.ridge,
            'projecting gable clears the drone');
        }
        geometry.mesh.geometry.dispose();geometry.mesh.material.dispose();
      }
    }
    const extras=detached.filter(b=>b.x>628000 && b.x!==628075.95);
    assert.equal(extras.length,4);
    const houses=extras.filter(b=>b.kind==='house'),shed=extras.find(b=>b.kind==='shed');
    assert.equal(houses.length,3);
    assert.ok(shed && extras.every(b=>faces.includes(b) && !buildings.some(t=>t.id===b.id)));
    const grey=faces.find(h=>h.id===548),row=[...extras,grey];
    const grid=new BuildingSolids(extras,village);
    assert.equal(grid.solids.length,4);
    for(const [i,b] of extras.entries()){
      assert.ok(Math.abs(grid.solids[i].half*2-b.length)<.001);
      assert.ok(Math.abs(grid.solids[i].halfWidth*2-b.width)<.001);
      for(const h of faces){
        if(h===b || Math.hypot(h.x-b.x,h.y-b.y)>50+h.length+h.width)continue;
        assert.ok(!overlap(bounds(b),bounds(h)),'separate roof at '+b.x);
      }
      for(const {ring} of drives){
        if(Math.abs(ring[0][0]-b.x)<65)assert.ok(!overlap(ring,bounds(b)),'clear driveway at '+b.x);
      }
    }
    const onDrive=(b,u,v)=>{
      const xy=yardPoint({e:b.x,n:b.y,az:b.axisDeg},u,v);
      return drives.some(s=>inCemetery(xy,[...s.ring,s.ring[0]]));
    };
    const add=(roadsHere,survey)=>new TradeBuildings().complete(shared?.buildings??active.buildings,roadsHere,survey)
      .filter(b=>extras.some(h=>b.x===h.x && b.y===h.y));
    const lane=roads.find(r=>r.name==='Bourinot Drive');
    assert.equal(add(roads.map(r=>r!==lane?r:{...r,pts:[...r.pts].reverse()}),buildings).length,4);
    for(const r of [{...lane,washboard:true},{...lane,halfWidth:3.2},{...lane,kind:3},
      {...lane,pts:lane.pts.map(([e,n],i)=>i===27?[e+.16,n]:[e,n])}]){
      const extra=add(roads.map(o=>o===lane?r:o),buildings);
      assert.equal(extra.length,1);
      assert.equal(extra[0].kind,'shed');
    }
    assert.equal(add(roads.filter(r=>r.name!=='Waye Crt'),buildings).length,3);
    for(const b of extras){
      const replacement={...b,id:99999,length:5,width:5};
      const view=add(roads,[...buildings,replacement]);
      assert.ok(!view.some(h=>h.x===b.x && h.y===b.y),'new land takes precedence');
      const through={...lane,id:99999,name:'Future road',pts:[[b.x-17,b.y],[b.x+17,b.y]]};
      assert.ok(!add([...roads,through],buildings).some(h=>h.x===b.x && h.y===b.y),'new road takes precedence');
    }
    const greySite={e:grey.x,n:grey.y,az:grey.axisDeg};
    for(const u of [-6.75,6.75]){
      const [x,y]=yardPoint(greySite,u,-grey.width/2-1.8);
      const future={...shed,id:9999,x,y,length:.8,width:.8};
      const test=new TradeBuildings();
      const filled=test.complete(shared?.buildings??active.buildings,roads,[...buildings,future]);
      const kept=filled.find(b=>b.id===grey.id);
      assert.ok(kept && !test.fronts(filled,false).has(kept),'use the regular wall at an occupied porch');
    }
    {
      const cut={...lane,id:9999,name:'Behind the house',kind:2,halfWidth:3,
        pts:[yardPoint(greySite,-10,7),yardPoint(greySite,10,7)]};
      const revised=[...roads,cut],test=new TradeBuildings();
      const filled=test.complete(shared?.buildings??active.buildings,revised,buildings);
      const trimmed=clearBuildingsForRoads(filled,village,revised);
      const after=trimmed.find(b=>b.id===grey.id);
      assert.ok(after && after.width<grey.width-.1);
      assert.ok(!test.fronts(trimmed,false).has(after));
      const roof=roofHeights(test.porchRoofs,village,1,0);
      const [x,y]=yardPoint(greySite,6.75,-grey.width/2-1.8);
      assert.equal(roof(x-village[0],village[1]-y),-Infinity,'drop drone floors for removed porches');
    }
    assert.equal(site.trades.porchRoofs.length-site.trades.ryans.length-site.trades.hill.cover.length-site.trades.pairs.cover.length-site.trades.grants.cover.length,42);
    for(const low of [false,true])for(const grade of [1,1.5,3]){
      const view=site.trades.fronts(faces,low,grade);
      assert.equal(view.get(shed)?.profile,'gambrel');
      assert.equal(view.get(houses[0]).sheets.filter(([p])=>p.every(a=>a[2]>6)).length,low?24:48);
      const cream=houses[0],porch=view.get(cream);
      const walk=porch.sheets.filter(a=>a[1]==='#b8b3a5').map(([p])=>p);
      assert.equal(walk.length,3);
      const lastStep=porch.blocks.filter(b=>b[6]==='#a19b91').at(-1);
      assert.ok(Math.abs(lastStep[1]-walk[2][0][0])<.002);
      for(const v of [1,2])assert.ok(Math.abs(walk[v-1][2][1]-walk[v][3][1])<.002 &&
        Math.abs(walk[v-1][2][2]-walk[v][3][2])<.002,'walk has no gap');
      for(const r of [walk[0][0],walk[0][3]])assert.ok(onDrive(cream,r[0],r[1]),'walk meets drive');
      const drone=roofHeights(site.trades.porchRoofs,village,grade,0);
      const probe=(b,u,v,h)=>{
        const [x,y]=yardPoint({e:b.x,n:b.y,az:b.axisDeg},u,v);
        assert.ok(drone(x-village[0],village[1]-y)>=(b.floorGround??b.ground)*grade+h-.002);
      };
      probe(cream,cream.length/2+1.14,1.89,6.42);
      probe(cream,cream.length/2+1.45,-2.01,2.77);
      for(const b of [houses[1],houses[2],grey]){
        const f=view.get(b);
        assert.equal(f.profile,'gable');
        assert.equal(f.panels.filter(p=>p[6]===null && p[7]===.123).length,2,'two doors');
        assert.equal(f.blocks.filter(a=>a[5]-a[4]>3 && a[1]-a[0]<.16).length,4,'four open porch posts');
        assert.equal(f.sheets.length,14);
        const glass=f.panels.filter(p=>p[6]===null && p[7]===.123);
        for(const [, ,l,r] of glass){
          const centre=(l+r)/2;
          for(const d of [2.33,2.72,3.21])assert.ok(onDrive(b,centre,-b.width/2-d),'step meets the drive');
        }
        const end=b===grey?6.75:4.61, peak=b===grey?3.84:3.78;
        for(const x of [-end,end])probe(b,x,-b.width/2-1.8,peak);
        for(let i=0;i<14;i+=7){
          const [[a,d]]=f.sheets[i],[[left,right,top]]=f.sheets[i+6];
          const cap=f.blocks.find(b=>b[1]-b[0]>5.7 && b[3]-b[2]>1.9 && b[6]==='#f4f1e6' &&
            Math.abs((b[0]+b[1])/2-top[0])<.01);
          assert.ok(cap && cap[5]>=left[2]-.001 && Math.abs(a[2]-top[2])<.001);
          for(const p of [left,right])assert.ok(Math.abs(p[2]-a[2]-(d[2]-a[2])*Math.abs((p[0]-a[0])/(d[0]-a[0])))<.001);
        }
      }
      const spans=new Map();
      const mesh=new Buildings(row,village,grade,0,shared?.styles??styles,undefined,{value:.5},spans,low?10:undefined,view);
      assert.equal(spans.size,5);
      assert.ok(mesh.triangles<2250,'bay triangles '+mesh.triangles);
      for(const a of ['position','snowHeight'])assert.ok(mesh.mesh.geometry.attributes[a].array.every(Number.isFinite));
      mesh.mesh.geometry.dispose();
      mesh.mesh.material.dispose();
    }
  }
  {
    const ids=[549,550,551,552,553,554,555,556,557,558,560,561,562,563,564,565,566,567,568,573];
    const row=faces.filter(b=>ids.includes(b.id));
    assert.equal(row.length,20);
    const trades=new TradeBuildings();
    const changed=row.flatMap(b=>[{...b,x:b.x+.14},{...b,axisDeg:b.axisDeg+.12},
      {...b,length:b.length+.18},{...b,site:undefined},{...b,roof:'flat'},
      {...b,buildingId:b.id},{...b,floorGround:b.ground+4}]);
    assert.equal(trades.fronts(changed,false).size,0,'leave changed and split houses alone');
    for(const low of [true,false])for(const grade of [1,1.5,3]){
      const view=trades.fronts(row,low,grade);
      assert.equal(view.size,20);
      const at=id=>view.get(row.find(b=>b.id===id));
      for(const [b,f] of view){
        assert.ok(f.profile==='gable');
        for(const [a,c,e,g,h,y] of f.blocks)assert.ok(a<c && e<g && h<y && y<b.ridge+.94,'steps at '+b.id);
        for(const [end,,a,c,y,h,,d] of f.panels){
          const half=(end?b.width:b.length)/2;
          assert.ok(a>=-half-.001 && c<=half+.001 && y<h && a<c && Number.isFinite(d) && h<b.ridge,
            'opening inside the wall '+b.id);
        }
        if(b.id===573 || b.id===565)continue;
        const doors=f.panels.filter(a=>a[7]===.099);
        const paired=[550,551,552,560,561,562,563].includes(b.id);
        assert.equal(doors.length,paired?2:1,'ground entrances '+b.id);
        if(paired){
          assert.ok(doors[0][2]*doors[1][2]<0);
          assert.equal(f.panels.filter(p=>p[6]===null && !p[0] && p[7]===.078 && p[5]-p[4]<.63).length,2);
        }
        for(const [end,side,l,r,y] of doors){
          assert.ok(!end && f.blocks.some(([a,c,v,w,,top])=>Math.abs(a+c-l-r)<.002 &&
            Math.abs(y-top)<.001 && side*(side>0?w:v)>b.width/2+.6),'landing at door '+b.id);
        }
      }
      for(const id of [554,555,566,567]){
        const d=at(id).panels.find(p=>p[7]===.099);
        assert.ok(d[4]<.22-grade,'do not put a floating door at '+id);
      }
      const high=at(565),loft=row.find(b=>b.id===565);
      const floor=roofHeights(trades.porchRoofs,village,grade,0);
      assert.equal(trades.porchRoofs.length,4);
      for(const id of [553,557]){
        const home=row.find(b=>b.id===id);
        for(const [a,c,x,z,,top] of at(id).blocks)for(const v of [x,z]){
          if(Math.abs(v)<=home.width/2+1)continue;
          for(const u of [a,c]){
            const [e,n]=yardPoint({e:home.x,n:home.y,az:home.axisDeg},u,v);
            assert.ok(floor(e-village[0],village[1]-n)>=(home.floorGround??home.ground)*grade+top-.001);
          }
        }
      }
      for(const [d,w,y] of [[1.009,2.018,4.077],[1.886,3.14,1.277]])for(const offset of [-w,0,w]){
        const [x,n]=yardPoint({e:loft.x,n:loft.y,az:loft.axisDeg},-loft.length/2-d,offset);
        assert.ok(floor(x-village[0],village[1]-n)>=(loft.floorGround??loft.ground)*grade+y-.001,
          'drone above the projecting handrails');
      }
      assert.equal(high.panels.filter(p=>p[6]===null && p[7]===.09).length,4);
      assert.ok(high.blocks.some(([,,v,w,,h])=>v<-3.4 && w<-3.2 && h<.185),'loft steps at the open end');
      assert.equal(at(573).panels.filter(p=>p[7]===.064).length,13,'timber shed doors');
      const spans=new Map();
      const mesh=new Buildings(row,village,grade,0,shared?.styles??styles,undefined,{value:.5},spans,low?10:undefined,view);
      assert.equal(spans.size,20);
      assert.ok(mesh.triangles<6000,'split-entry triangles '+mesh.triangles);
      for(const name of ['position','snowHeight'])assert.ok(mesh.mesh.geometry.attributes[name].array.every(Number.isFinite));
      mesh.mesh.geometry.dispose();
      mesh.mesh.material.dispose();
    }
  }
  const fronts=site.trades.shopFronts(faces,false);
  assert.equal(fronts.size,30);
  checkHillside(site,faces,roads,village,buildings,shared?.styles ?? styles,load('manifest').origin);
  const loft=fronts.get(faces.find(b=>b.id===2998));
  assert.ok(loft.panels.some(([end,side,,,bottom,,colour])=>end && side===1 && bottom>4.7 && colour===null));
  assert.ok(loft.panels.some(([end,side,x,y,bottom,top,colour])=>
    end && side===1 && y-x>1.2 && bottom<.05 && top>2 && colour==='#f2e9d7'));
  const served=site.trades.roofs, slab=served.find(b=>b.id===1529);
  assert.ok(slab && slab.site?.length===92.61 && slab.length===50.17 && slab.roof==='flat');
  const rail=site.trades.rail;
  assert.ok(rail && rail.ridge===1.53 && rail.width===slab.width);
  assert.equal(served.length,12);
  assert.equal(complete.filter(b=>b.buildingId===1529).length,7);
  assert.ok(complete.every(b=>b.id!==1529 || b===slab));
  assert.ok(served.every(b=>faces.includes(b)));
  assert.deepEqual(buildings.filter(b=>!site.trades.keepRoof(b)).map(b=>b.id),[65,1529,3194]);
  assert.equal(complete.find(b=>b.id===1529).site.id,1529);
  assert.equal([...fronts.keys()].filter(b=>b.buildingId===1529).length,7);
  const backShop=served.find(b=>Math.hypot(b.x-626765.34,b.y-5054243.64)<.02);
  assert.equal(backShop?.axisDeg,238);
  const wing=served.find(b=>b.buildingId===1529 && Math.abs(b.width-5.7)<.001);
  assert.equal(fronts.get(wing).strokes.length,8);
  for (const scale of [1,1.5,3]) {
    const clearance=roofHeights([...served,rail],village,scale,0);
    for(const item of [slab,rail,backShop,wing]){
      assert.ok(Math.abs(clearance(item.x-village[0],village[1]-item.y)-
        (item.ground*scale+item.ridge))<.002,'clearance above '+item.x);
    }
  }
  const anchor=buildings.find(b=>b.id===1529);
  const access=roads.find(r=>r.id===928);
  const countYard=walls=>{
    const k=townStreets(roads,village,false,load('manifest').origin,walls);
    return k.lots.filter(lot=>lot.surface===1 &&
      lot.ring.every(([e,n])=>Math.hypot(e-626746.5,n-5054157.1)<98)).length;
  };
  assert.equal(countYard(faces),12,'both approaches reach their service courts');
  assert.equal(countYard(faces.map(b=>b===slab?{...b,x:b.x+.17}:b)),3);
  assert.equal(countYard(faces.filter(b=>b!==slab)),3);
  assert.equal(countYard(faces.map(b=>b===slab?{...b,site:undefined}:b)),3);
  for(const [candidate,neighbours,network] of [
    [{...anchor,buildingId:1529},[],roads],
    [{...anchor,ground:19},[],roads],
    [anchor,[{...anchor,id:6000,buildingId:1529,x:626811}],roads],
    [anchor,[{...anchor,id:6000,x:backShop.x,y:backShop.y}],roads],
    [anchor,[],roads.filter(r=>r!==access)],
    [anchor,[],roads.filter(r=>r.id!==235)],
    [anchor,[],roads.map(r=>r.id===235 ? {...r,pts:r.pts.map(([x,y],i)=>i===135?[x+.12,y]:[x,y])} : r)],
    [anchor,[],roads.map(r=>r===access?{...r,halfWidth:1.56}:r)],
    [anchor,[],roads.map(r=>r===access?{...r,pts:r.pts.map(([x,y],i)=>i===6?[x+.12,y]:[x,y])}:r)],
    [anchor,[],[...roads,{...access,pts:access.pts.slice().reverse()}]],
    [anchor,[],[...roads,{...access,id:-220,pts:[[626760,5054244],[626777,5054244]]}]],
  ]) {
    const legacy=new TradeBuildings(),fixture=[candidate,...neighbours];
    assert.equal(legacy.complete(fixture,network,fixture)[0],candidate);
    assert.ok(legacy.keepRoof(candidate) && !legacy.rail);
  }
  assert.equal(new Set(faces.map(b=>b.id)).size,faces.length);
  assert.equal(fronts.get(faces.find(b=>b.id===180))?.panels.filter(p=>p[0] && p[6]===null).length,17);
  for(const [b,f] of fronts) {
    for(const [end,,lo,hi,bot,top] of f.panels){
      const railPiece=b===slab && end && top>slab.ridge;
      if(railPiece)assert.ok(bot>=.33 && top<=rail.ridge && (hi-lo<=.065 || top-bot<.057));
      assert.ok(bot<top && top<=(railPiece ? rail.ridge : b.ridge) && lo<hi && Math.max(-lo,hi)<=(end ? b.width : b.length)/2+.012,'shop '+b.id);
    }
    for(const [, ,points] of f.strokes) {
      assert.equal(points.length,4);
      assert.ok(points.every(p=>p.every(Number.isFinite)));
    }
  }
  for(const low of [true,false]) {
    const visible=site.trades.shopFronts(faces,low);
    const spans=new Map();
    const batch=new Buildings([...visible.keys()],village,1,0,shared?.styles ?? styles,undefined,{value:.5},spans,low?10:undefined,visible);
    const dealer=faces.find(b=>b.id===1988);
    const a=dealer.axisDeg*Math.PI/180,d=dealer.length/2+2;
    const sx=Math.sin(a),cz=Math.cos(a),side=-7.2;
    const from=new THREE.Vector3(dealer.x-village[0]-d*sx+side*cz,spans.get(dealer).base+1.5,
      village[1]-dealer.y+d*cz+side*sx);
    const enter=new THREE.Raycaster(from,new THREE.Vector3(sx,0,-cz),0,2.1);
    const first=enter.intersectObject(batch.mesh,false)[0];
    assert.ok(first && Math.abs(first.distance-1.851)<.002,'door glass in front of the red pylon');
    assert.equal(spans.size,visible.size);
    assert.ok(batch.triangles<=(low?3800:5200));
    assert.ok(batch.mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(batch.mesh.geometry.attributes.snowHeight.array.every(Number.isFinite));
    batch.mesh.geometry.dispose();batch.mesh.material.dispose();
  }
  const roofs = site.dropRoofs(faces, buildings, active.styles);
  assert.equal(site.dropRoofs(faces, buildings).size, 0, 'no look adjustments when looks are off');
  const props = load('props');
  const fixes = kit.movePoles(props.poles);
  const supports = kit.addSupports(props.poles, fixes, () => false);
  const connections = aimDrops(props.serviceDrops).map(d=>site.fitDrop(d,roofs));
  const fitted = kit.serviceLines(connections, supports, fixes, faces, () => false);
  checkCrandallWires({...props,poles:supports,serviceDrops:fitted},village,fixes);
  const routed = new Map(fitted.filter((d,i)=>d!==connections[i]).map(d=>[d.building,d]));
  const corners=[[1364,114,1],[1371,131,6],[1373,131,6],[1379,131,4]];
  const granville=[[1144,32+2/3,4],[1145,33,16],[1146,33,12]];
  assert.equal(routed.size,88+corners.length+granville.length);
  for(const [id,n,limit] of granville){
    const d=routed.get(id);
    assert.deepEqual([d?.road,d?.n],[49,n]);
    const post=supports.find(p=>p.road===49 && p.n===n);
    const [e,y]=fixes.find(p=>p.index===supports.indexOf(post))?.to ?? [post.x,post.y];
    assert.ok(Math.hypot(e-d.x,y-d.y)<limit,'short service from the Granville verge');
    const old=connections.find(a=>a.building===id);
    const skip=(x,z)=>Math.hypot(x-e,z-y)<.1;
    assert.equal(kit.serviceLines([old],supports,fixes,faces,skip)[0],old,'keep the original if the pole is hidden');
  }
  for(const [id,road,n] of corners){
    const d=routed.get(id);
    assert.deepEqual([d?.road,d?.n],[road,n]);
    assert.ok(d.height<=faces.find(b=>b.id===id).eave-.47);
  }
  assert.deepEqual([routed.get(1408)?.road,routed.get(1408)?.n],[131,2]);
  for(const [id,n] of [
    [1400,5],[1406,6],[1410,6],[1411,5],[1412,5],
    [1416,4],[1418,3],[1421,3],[1427,0.5],[1428,0.5],
  ]){
    const drop=routed.get(id);
    assert.deepEqual([drop?.road,drop?.n],[27,n]);
    assert.ok(drop.height<=faces.find(b=>b.id===id).eave-.47);
  }
  const terrace=connections.find(d=>d.building===1243);
  const duplex=faces.find(b=>b.id===1243);
  for(const change of [{buildingId:9},{x:duplex.x+1},{width:duplex.width+.14},{axisDeg:152}]){
    const stale=faces.map(p=>p===duplex?{...p,...change}:p);
    assert.equal(kit.serviceLines([terrace],supports,fixes,stale,()=>false)[0],terrace);
  }
  for(const [id,road,n] of [[1233,132,5],[1235,132,6],[1241,163,0],[1243,186,16]]){
    const drop=routed.get(id);
    assert.deepEqual([drop?.road,drop?.n],[road,n]);
    assert.ok(drop.height<=faces.find(b=>b.id===id).eave-.49);
  }
  for(const id of [1321,1322,1328])assert.equal(routed.get(id)?.road,186);
  for(const [id,index] of [[1256,5],[1257,6]]){
    const d=routed.get(id);
    assert.deepEqual([d?.road,d?.n],[186,index],'the corner service runs from Prince');
  }
  for(const id of [1258,1330])
    assert.ok(routed.get(id).height<=faces.find(b=>b.id===id).eave-.45,'clear the trim at the corner');
  for(const [id,n] of [[1261,0.5],[1268,0.5],[1269,0.5],[1331,0.0],[1332,0.5],[1333,0.5],[1334,0.5]]){
    const d=routed.get(id);
    assert.deepEqual([d?.road,d?.n],[257,n]);
    assert.ok(supports.some(p=>p.road===257 && p.n===n));
  }
  for(const [id,road,n] of [[1124,241,3],[1131,241,2],[1136,49,31],[1106,259,8],
      [1126,259,3],[1086,5,8.5],[1087,5,8.5],[1089,5,8.5]]){
    const d=routed.get(id);
    assert.deepEqual([d?.road,d?.n],[road,n],'clear the next roof on the lower approaches '+id);
    assert.ok(supports.some(p=>p.road===road && p.n===n));
  }
  assert.equal(routed.get(568).road,9);
  assert.equal(routed.get(568).n,1);
  assert.ok(Math.abs(routed.get(568).height-3.39)<.001,'below the fascia on the bend');
  const nearCorner=fitted.find(d=>d.building===576);
  assert.ok(Math.hypot(nearCorner.x-628946.29,nearCorner.y-5052511.56)<.02,'do not run across the porch');
  assert.deepEqual([routed.get(569).road,routed.get(569).n],[244,4],'short line from Ryans');
  assert.deepEqual([routed.get(577).road,routed.get(577).n],[260,3],'the corner house uses the Sydney pole');
  // The two connections behind Harold share the rear Summit post.
  assert.ok(Math.abs(routed.get(652).height-2.52)<.001);
  for(const id of [651,652]){
    const lead=fitted.find(d=>d.building===id);
    assert.equal(lead.road,258);
    assert.equal(lead.n,5);
    assert.ok(lead.y>faces.find(q=>q.id===id).y+1.9);
  }
  assert.equal(routed.get(437)?.n,2);
  assert.equal(routed.get(438)?.n,0);
  assert.deepEqual(kit.serviceLines(fitted,supports,fixes,faces,()=>false),fitted);
  assert.deepEqual(kit.serviceLines(connections,supports,fixes,faces,()=>true),connections);
  const changed = connections.map(d=>({...d,groundX:d.groundX+10}));
  assert.deepEqual(kit.serviceLines(changed,supports,fixes,faces,()=>false),changed);
  const affected = new Set([326,337,708,719,733,744,1112,1235,1259,1262,1266,1267,1271,1279,1285,1297,1391,2456,2488]);
  const tri = new THREE.Triangle(), nearest = new THREE.Vector3();
  let checked = 0;
  const servedFronts=new Map([1,1.5,3].map(scale=>[scale,site.trades.fronts(faces,false,scale)]));
  for (const original of load('props').serviceDrops) {
    const replacement = routed.get(original.building);
    const b = roofs.get(original.building)?.drawn ?? (replacement && faces.find(q=>q.id===original.building));
    if (!b) continue;
    const d = replacement ?? site.fitDrop(original, roofs);
    if (affected.has(b.id)) {
      assert.notEqual(d, original);
      affected.delete(b.id);
    }
    const elsewhere = {...original, groundX:original.groundX + 30};
    assert.equal(site.fitDrop(elsewhere,roofs), elsewhere, 'a reused ID cannot change another connection');
    const fixed = {...original, ground:null};
    assert.equal(site.fitDrop(fixed,roofs), fixed, 'keep hand-built connections');
    for (const scale of [1, 1.5, 3]) {
      const geometry = new Buildings([b], village, scale, 0, shared?.styles ?? styles, undefined, undefined, undefined, undefined, servedFronts.get(scale)).mesh.geometry;
      const pos = geometry.attributes.position;
      const end = new THREE.Vector3(d.x - village[0], d.ground * scale + d.height, village[1] - d.y);
      let gap = Infinity;
      for (let i = 0; i < pos.count; i += 3) {
        tri.a.fromBufferAttribute(pos,i);
        tri.b.fromBufferAttribute(pos,i+1);
        tri.c.fromBufferAttribute(pos,i+2);
        gap = Math.min(gap, tri.closestPointToPoint(end, nearest).distanceTo(end));
      }
      geometry.dispose();
      assert.ok(gap < .02, 'wire misses building ' + b.id + ' by ' + gap + ' m at scale ' + scale);
    }
    checked++;
  }
  assert.equal(affected.size, 0);
  // Exercise the complete sagging strands at three settings, with the
  // ground samples under the two poles at each of the tight roof corners.
  for (const [road,n,id,y1,y2] of [[5,1,1176,25.822,25.017],[5,6,2859,20.685,21.996],
      [186,14,1294,36.22,38.509]]) {
    const pair = [n,n+1].map(k=>props.poles.find(p=>p.road===road && p.n===k));
    const moves = kit.movePoles(pair);
    assert.equal(moves.length,2);
    const b=faces.find(h=>h.id===id);
    for (const scale of [1,1.5,3]) {
      const terrain = {exag:scale,seaLevel:0,surfaceAt:()=>({level:8}),
        heightAt:(x,z)=>scale*(Math.abs(x+village[0]-moves[0].to[0])<1?y1:y2)};
      const line = new Props({ ...props, poles:pair, mailboxes:[], communityBoxes:[], serviceDrops:[] },
        village,terrain,undefined,moves);
      const cell = [...line.cells.values()].find(c=>c.wires.length);
      assert.ok(cell, 'keep both ends of span on road '+road);
      cell.group=new THREE.Group();
      line.updateWires(cell);
      const [wire]=cell.wires;
      assert.equal(wire.vertices.length,240);
      const mesh=new Buildings([b],village,scale,0,shared?.styles ?? styles).mesh;
      const ray=new THREE.Raycaster(), a=new THREE.Vector3(), dir=new THREE.Vector3();
      for (let i=0; i<wire.vertices.length; i+=6) {
        a.fromArray(wire.vertices,i);
        dir.fromArray(wire.vertices,i+3).sub(a);
        ray.far=dir.length();
        ray.set(a,dir.normalize());
        assert.equal(ray.intersectObject(mesh,false).length,0,'wire crosses '+id+' at scale '+scale);
      }
      mesh.geometry.dispose();
      cell.line?.geometry.dispose();
    }
  }
  assert.ok(checked > 500);
  console.log('Checked', checked, 'electrical connections at three hill settings');
}

// Use the actual wire vertices. A flipped head at a bend can swap the
// two outer wires halfway across the road even when the pole sites fit.
function checkCrandallWires(data,village,moves){
  const land={low:false,cartRoads:false,exag:1,seaLevel:0,heightAt:()=>6,surfaceAt:()=>({level:8})};
  const poles=new Props(data,village,land,undefined,moves);
  const tips=poles.poleSites;
  const head=poles.data.poles;
  const gap=(a,b,p)=>{
    const seg=new THREE.Line3(a,b);
    return seg.closestPointToPoint(p,true,new THREE.Vector3()).distanceTo(p);
  };
  const point=(v,j)=>new THREE.Vector3(v[j],0,v[j+2]);
  const tops=[];
  let drops=0,spans=0,lamps=0;
  for(const cell of poles.cells.values()){
    const wires=cell.wires.filter(w=>head[w.a].road===27);
    if(!wires.length)continue;
    cell.group=new THREE.Group();
    poles.updateWires(cell);
    for(const {a,b,vertices:v,drop} of wires){
      const starts=drop ? [0] : [0,120,180];
      assert.equal(v.length,drop?60:240);
      if(drop)drops++;
      else{
        spans++;
        assert.equal(head[b].road,27);
        for(const start of [0,60,120])tops.push([a,b,start,point(v,start),point(v,start+57)]);
      }
      for(const i of drop?[a]:[a,b]){
        const tip=new THREE.Vector3(tips[i].x,0,tips[i].z);
        for(const start of starts)for(let j=start;j<start+60;j+=6)
          assert.ok(gap(point(v,j),point(v,j+3),tip)>.123,'keep the lead off the Crandall pole');
      }
    }
    cell.line?.geometry.dispose();
  }
  assert.deepEqual([spans,drops],[7,24]);
  for(const [a,b,i,p,q] of tops)for(const [c,d,j,r,s] of tops){
    if(i===j){
      if(b===c)assert.ok(q.distanceTo(r)<.002);
      continue;
    }
    if(a!==c && b!==c)continue;
    assert.ok(Math.min(gap(p,q,r),gap(p,q,s),gap(r,s,p),gap(r,s,q))>.45);
    const side=(u,v,t)=>(t.x-u.x)*(v.z-u.z)-(t.z-u.z)*(v.x-u.x);
    assert.ok(side(p,q,r)*side(p,q,s)>=0 || side(r,s,p)*side(r,s,q)>=0);
  }
  for(const [i,post]of head.entries()){
    if(post.road!==27)continue;
    const parts=poles.pole(i);
    const at=part=>{
      const pose=new THREE.Matrix4().makeRotationY(Math.PI-post.heading*Math.PI/180);
      return new THREE.Vector3().setFromMatrixPosition(pose.multiply(part.matrix));
    };
    const wire=post.wireHeading*Math.PI/180;
    const pins=parts.filter(p=>p.key==='insulator').map(at);
    for(const [k,d] of [[0,-.85],[1,0],[2,.85],[3,.38]]){
      const {x,z}=pins[k];
      assert.ok(Math.hypot(x+d*Math.cos(wire),z+d*Math.sin(wire))<.001,'conductors meet each pin');
    }
    const light=parts.filter(p=>p.key==='lamp');
    assert.equal(light.length,post.light?2:0);
    if(!post.light)continue;
    lamps++;
    const aim=post.heading*Math.PI/180,bulb=at(light[1]);
    assert.ok(Math.hypot(bulb.x-1.5*Math.sin(aim),bulb.z+1.5*Math.cos(aim))<.001);
  }
  assert.equal(lamps,5);
}

function checkFeeder(data,village,low,moves,quiet,buried,town) {
  const land={low,cartRoads:false,exag:1,seaLevel:0,heightAt:()=>6,surfaceAt:()=>({level:8})};
  const build=(plan=moves,keepOut=quiet,pack=data)=>
    new Props(pack,village,land,keepOut,plan,new Map(),buried);
  const count=mesh=>mesh.data.poles.filter(p=>p.road<0).length;
  const p=build(), sites=p.poleSites;
  assert.equal(count(p),town ? 28 : 24);
  assert.equal(p.railObstacles.length,p.activeMail.length+p.sites.length+sites.length);
  // The rising end fittings, damage cutoff and terrain probe at the
  // end of the falling pole all follow the actual length of the trunk.
  for(const height of town ? [9.5,10.58,11.08] : [9.5,10.58]){
    const post=sites.find(s=>Math.abs(s.height-height)<.001);
    assert.ok(post);
    let strikes=0, probe=0;
    const impact={heightAt:(x,z)=>{probe=Math.max(probe,Math.hypot(x-post.x,z-post.z));return 6;}};
    const damage=new RoadsideDamage(impact,null,{poleSites:[post],sites:[],tip(){}},null,null,{smash:()=>strikes++});
    const car={x:post.x,z:post.z+2.37,y:6+height+.25,heading:0,vx:0,vz:-13,speed:13,spec:CAR_SPEC};
    damage.step(1/60,car);
    assert.equal(strikes,0);
    car.y=6+height-.08;
    damage.step(1/60,car);
    assert.equal(strikes,1);
    assert.ok(Math.abs(probe-height)<.0001);
  }
  if(town){
    const incoming=new Map(),outgoing=new Map();
    let links=0;
    for(const cell of p.cells.values()){
      const run=cell.wires.filter(({a,b})=>b!==undefined && p.data.poles[a].road===259 && p.data.poles[a].n>=9);
      if(!run.length)continue;
      cell.group=new THREE.Group();p.updateWires(cell);
      for(const {a,b,vertices:v} of run){
        assert.equal(v.length,240);
        incoming.set(b,v);
        outgoing.set(a,v);
        // The centre strand meets the top insulator. The two outer
        // strands and the lower lead must both miss the trunk.
        for(const pole of [sites[a],sites[b]])for(const start of [0,120,180]){
          for(let j=start;j<start+60;j+=6){
            const dx=v[j+3]-v[j],dz=v[j+5]-v[j+2],x=pole.x-v[j],z=pole.z-v[j+2];
            const t=Math.max(0,Math.min(1,(x*dx+z*dz)/(dx*dx+dz*dz)));
            assert.ok(Math.hypot(x-dx*t,z-dz*t)>.123,'clear the pole on Sydney Road');
          }
        }
        links++;
      }
      cell.line?.geometry.dispose();
    }
    assert.equal(links,5);
    // In plan each top strand is straight. Test every segment from
    // one crossarm to the next even where the two spans turn sharply.
    const end=(v,i)=>new THREE.Vector3(v[i],0,v[i+2]);
    const top=(v,i)=>new THREE.Line3(end(v,i),end(v,i+57));
    const distance=(s,p)=>s.closestPointToPoint(p,true,new THREE.Vector3()).distanceTo(p);
    const side=({start:a,end:b},p)=>(p.x-a.x)*(b.z-a.z)-(p.z-a.z)*(b.x-a.x);
    let bends=0;
    for(const [i,v] of incoming){
      const next=outgoing.get(i);
      if(!next)continue;
      bends++;
      for(const a of [0,60,120])for(const b of [0,60,120]){
        const u=top(v,a),w=top(next,b);
        if(a===b){
          assert.ok(u.end.distanceTo(w.start)<.002,'the same conductor keeps its own insulator');
          continue;
        }
        const cross=(s,t)=>side(s,t.start)*side(s,t.end)<0;
        assert.ok(!cross(u,w) || !cross(w,u),'two wires cross beside the pole');
        assert.ok(Math.min(distance(u,w.start),distance(u,w.end),distance(w,u.start),distance(w,u.end))>.45,
          'adjacent conductors stay apart around the corner');
      }
    }
    assert.equal(bends,4);
  }
  const seen=new Set();let spans=0;
  for(const cell of p.cells.values()){
    const links=cell.wires.filter(w=>p.data.poles[w.a].road<0 ||
      w.b!==undefined && p.data.poles[w.b].road<0);
    if(!links.length)continue;
    cell.group=new THREE.Group();p.updateWires(cell);
    for(const w of links) {
      assert.ok(w.b!==undefined && !w.drop);
      const a=sites[w.a],b=sites[w.b], v=w.vertices;
      assert.equal(v.length,240);
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<80);
      for(let j=0;j<60;j+=3)assert.ok(Math.hypot(v[j]-v[j+120],v[j+2]-v[j+122])>1);
      for(const [id,k] of [[w.a,0],[w.b,57]]) {
        const h=6+(p.data.poles[id].extension??0);
        assert.ok(Math.abs(v[k+61]-h-8.92)<.001 && Math.abs(v[k+181]-h-6.71)<.001);
        seen.add(id);
      }
      spans++;
    }
    cell.line?.geometry.dispose();
  }
  assert.equal(spans,town ? 29 : 23);
  assert.equal(seen.size,town ? 31 : 24);
  const west=(e,n)=>Math.hypot(e-626426,n-5054929)<16 || quiet(e,n);
  assert.equal(count(build(moves,west)),town ? 5 : 0,'never reconnect across an excluded pole');
  if(town) {
    assert.equal(count(build([])),0,'unmatched roadside pole moves');
    const extra={...data.poles[0],road:8123,x:626531.891,y:5054688.328};
    assert.equal(count(build(moves,quiet,{...data,poles:[...data.poles,extra]})),0,'duplicate junction');
    assert.equal(p.data.poles.filter(p=>p.extension && p.road===98).length,2);
    assert.ok(!data.poles.some(p=>p.extension),'leave original pole records intact');
  }
}

function checkReynoldsExit(kit,props,village) {
  // A pole on the Reynolds verge used to block the restaurant exit.
  const restaurant = props.poleSites[props.data.poles.findIndex(p=>p.road===242 && p.n===4)];
  assert.ok(restaurant && Math.hypot(restaurant.x+village[0]-628537.88,
    village[1]-restaurant.z-5052634.56)<.4, 'Reynolds pole belongs on the lawn south of the exit');
  const local=([e,n])=>[(e-628539)*.906308-(n-5052654)*.422618,
    -(e-628539)*.422618-(n-5052654)*.906308];
  const beds=kit.hedges.filter(p=>{
    const [x,z]=local([p.x+village[0],village[1]-p.z]);
    return x>5.5 && x<9 && z>18 && z<44;
  });
  assert.equal(beds.length,42);
  assert.ok(beds.every(p=>p.height<1),'low shrubs keep the pickup windows in view');
  const paint=kit.surfaces.filter(s=>s.street==='Reynolds Street' && s.baseEnd===50);
  const heads=paint.filter(p=>p.points.length===3 && !p.levelAt).map(p=>p.points.map(local));
  assert.equal(heads.length,4);
  for (const [[x],[tip,z]] of heads) {
    assert.ok(z < -12 ? tip>x : Math.abs(z)<3 && tip<x, 'separate the entrance and exit arrows');
  }
  const tank=kit.surfaces.find(p=>p.street==='Reynolds island' && p.levelAt && p.heights?.some(h=>h>7));
  assert.ok(tank);
  const pad=kit.surfaces.find(p=>p.levelAt===tank.levelAt && p.heights?.every(h=>h===.09));
  assert.ok(pad && pad.points.length===4);
  for (const corner of pad.points) {
    const lot=kit.lots.findLast(p=>inCemetery(corner,[...p.ring,p.ring[0]]));
    assert.equal(lot?.surface,2,'the entire pad stands on the gravel island');
  }
  const [x,z]=local(tank.levelAt);
  assert.ok(Math.abs(x-24.65)<.1 && Math.abs(z+6.1)<.1);
  for (const [across,material] of [[0,1],[-6.1,2],[-15.5,1]]) {
    const at=[628539+x*.906308-across*.422618,5052654-x*.422618-across*.906308];
    const last=kit.lots.findLast(p=>inCemetery(at,[...p.ring,p.ring[0]]));
    assert.equal(last?.surface,material,'asphalt on either side of the gravel island');
  }
}

function checkSupports(kit, load, village, terrain, low, roads) {
  const data = load('props'), original = data.poles;
  const cemeteries = load('cemeteries').cemeteries;
  const quiet = (e,n) => cemeteries.some(c=>inCemetery([e,n],c.ring));
  const buried = kit.excludesPole;
  const skip = (e,n,id) => quiet(e,n) || buried(e,n,id);
  const name = low ? 'sidewalks-low' : 'sidewalks-desktop';
  const plan = JSON.parse(gunzipSync(Buffer.from(load(name).payload,'base64')));
  const moves = kit.movePoles(original,(plan.plan ?? plan.plans[0]).poleMoves);
  const poles = kit.addSupports(original,moves,skip);
  const added = poles.slice(original.length);
  const mounted=kit.signs.filter(p=>p.onPole);
  assert.equal(mounted.length,2);
  const stop=mounted.find(p=>p.kind==='stop');
  assert.ok(stop && stop.road==='MacQuarrie Drive' && stop.poleRoad===177 && stop.plaque==='4-WAY');
  const corner=original.findIndex(p=>p.road===177 && p.n===0);
  const hold=moves.find(p=>p.index===corner);
  assert.ok(hold && Math.hypot(hold.to[0]-stop.at[0],hold.to[1]-stop.at[1])<.025);
  assert.ok(!skip(hold.to[0],hold.to[1],177));
  const warning=mounted.filter(p=>p.kind==='warning');
  assert.equal(warning.length,1);
  assert.equal(warning[0].road,'MacSween Street');
  assert.equal(warning[0].text,'DANGEROUS\nINTERSECTION');
  const postIndex=original.findIndex(p=>p.road===132 && p.n===5);
  const moved=moves.find(p=>p.index===postIndex);
  assert.ok(moved && Math.hypot(moved.to[0]-warning[0].at[0],moved.to[1]-warning[0].at[1])<.025);
  assert.ok(!skip(moved.to[0],moved.to[1],132));
  const hill=added.filter(p=>p.road===257);
  const bend=added.filter(p=>p.road===27);
  const ridge=added.filter(p=>p.road===177 || p.road===131 || p.road===1);
  assert.deepEqual(ridge.map(p=>[p.road,p.n]),[[1,.5],[177,.5],[131,2.5]]);
  assert.equal(added.length-hill.length-bend.length-ridge.length,67);
  assert.deepEqual(bend.map(p=>[p.n,p.light,p.transformer]),[[.5,true,true]]);
  assert.deepEqual(hill.map(p=>p.n),[.5]);
  assert.deepEqual(added.filter(p=>p.road===259).map(p=>p.n),[10.25,10.5,10.75]);
  assert.deepEqual(added.filter(p=>p.road===9).map(p=>p.n),[.5,1.5,2.5,3.5]);
  assert.equal(added.filter(p=>p.road===38).length,10);
  assert.deepEqual(added.filter(p=>p.road===104).map(p=>p.n),[-5,-4,-3,-2,-1]);
  const heads=[
    [274,274,false,false],[250,250,false,true],[224.3,315,true,true],[90.9,2,true,false],
    [324.8,10,true,false],[46,46,false,false],[325,103,true,true],
  ];
  const expected=original.map(p=>{
    if(p.road!==27)return p;
    const [heading,wireHeading,light,transformer]=heads[p.n];
    return {...p,heading,wireHeading,light,transformer};
  });
  assert.deepEqual(poles.slice(0,original.length),expected);
  assert.deepEqual(original,load('props').poles,'the installed data stays intact');
  assert.deepEqual(kit.addSupports(original,[],skip),original);
  assert.deepEqual(kit.addSupports(original,moves,()=>true),original);
  assert.deepEqual(kit.addSupports(poles,moves,skip),poles,'never duplicate supports');
  assert.equal(kit.addSupports(original,[],skip).length,original.length,'unmatched ends stay clear');
  assert.equal(kit.addSupports(original,moves,()=>true).length,original.length);
  checkFeeder({...data,poles},village,low,moves,quiet,buried,true);
  const canso='data/baked/areas/cansocauseway/';
  if(existsSync(canso+'props.json')) {
    const read=name=>JSON.parse(readFileSync(canso+name+'.json','utf8'));
    const cem=read('cemeteries').cemeteries;
    checkFeeder(read('props'),read('manifest').village,low,[],(x,y)=>cem.some(c=>inCemetery([x,y],c.ring)),undefined,false);
  }
  const props = new Props({...data,poles},village,terrain,quiet,moves,splitRoadLines(roads),buried);
  const network=new Roads(roads,village,terrain);
  const warningSigns=new RoadSigns(network,terrain,village,low,true,warning,props);
  assert.equal(warningSigns.placed.length,1);
  const [diamond]=warningSigns.placed;
  assert.equal(diamond.entry.side,1);
  assert.equal(diamond.roadId,132);
  assert.ok(diamond.poleIndex>=0);
  const peg=props.poleSites[diamond.poleIndex];
  assert.deepEqual([diamond.x,diamond.z],[peg.x,peg.z]);
  warningSigns.dispose();
  const cornerSign=new RoadSigns(network,terrain,village,low,true,[stop],props);
  assert.equal(cornerSign.placed.length,1);
  const [board]=cornerSign.placed;
  assert.equal(board.roadId,131);
  assert.ok(board.poleIndex>=0);
  assert.equal(props.data.poles[board.poleIndex].road,177,'the post belongs to the side street');
  cornerSign.dispose();
  const wires = [...props.cells.values()].flatMap(c=>c.wires);
  const visible = props.poleSites;
  checkReynoldsExit(kit,props,village);
  // A pole can clear the surveyed curb and still land in the side street.
  const transformer = visible[props.data.poles.findIndex(p=>p.road===160 && p.n===13)];
  assert.ok(transformer);
  const entry = network.nearest(transformer.x,transformer.z,6,r=>r.name==='White Birch Drive');
  assert.ok(entry && entry.dist>entry.road.halfWidth+.75,'keep the Napean pole out of White Birch Drive');
  const verge = kit.streetFinish.surface(transformer.x,transformer.z);
  assert.ok(!verge || verge.dist>verge.half+.35,'keep the transformer behind the Napean curb');
  assert.ok(added.some(p=>p.road===160 && p.n===13.5),'keep the next Napean support connected');
  for (const p of added) {
    const i = visible.findIndex(q=>Math.hypot(q.x+village[0]-p.x,village[1]-q.z-p.y)<.02);
    assert.ok(i>=0 && !skip(p.x,p.y,p.road));
    const edge = kit.streetFinish.surface(visible[i].x,visible[i].z);
    assert.ok(!edge || edge.dist > edge.half+.35,'keep support off the road at '+p.x);
    const joined = wires.filter(w=>w.a===i || w.b===i);
    assert.equal(joined.length,p.road===104 && p.n===-5 ? 1 : 2,'connect the surveyed run at '+p.x);
    assert.ok(joined.every(w=>w.b!==undefined && !w.drop),'no service drop can change poles');
  }
  return poles;
}

function checkFrontages(kit, village, poles, buildings, fixed) {
  const obstacles = [...kit.walls,...fixed];
  const moved = new Map(kit.movePoles(poles).map(q=>[q.index,q.to]));
  const offset = (e,n,x,y) => Math.hypot(e-x,n-y);
  // The verge moves must keep the span past the side street within the
  // 80 m limit that Props uses when it joins neighbouring poles.
  const prince = [[627699.486,5052953.073],[627738.169,5052900.864]].map(([x,y]) => {
    const i = poles.findIndex(p=>offset(p.x,p.y,x,y)<.05);
    assert.ok(moved.has(i));
    return moved.get(i);
  });
  assert.ok(offset(...prince[0],...prince[1])<=80, 'Prince Street wire reaches the next pole');
  for (const [i,pole] of poles.entries()) {
    if (kit.buriedServices.has(pole.road)) continue;
    const [e,n] = moved.get(i) ?? [pole.x,pole.y];
    if (offset(e,n,628100,5052900)>3000) continue;
    obstacles.push({x:e-village[0],z:village[1]-n,half:.14,halfWidth:.14,heading:0});
    if (!moved.has(i) && Number.isInteger(pole.n)) continue;
    for (const b of buildings) {
      const u=e-b.x, v=n-b.y;
      if (Math.abs(u)+Math.abs(v)>b.length+b.width+1) continue;
      const a=b.axisDeg*Math.PI/180, s=Math.sin(a), c=Math.cos(a);
      const gap=Math.hypot(Math.max(0,Math.abs(u*s+v*c)-b.length/2), Math.max(0,Math.abs(u*c-v*s)-b.width/2));
      assert.ok(gap>.23,'pole '+i+' inside building '+b.id);
    }
  }
  // Use the actual apron polygons. Leave room for the car through the
  // verge, including the landing approach next to the rail cabinet.
  const mid = ([x,y],[u,v])=>[(x+u)/2,(y+v)/2];
  const approaches = [[627278.25,5053202.5],[628519.68,5052297.74],[628713.74,5052217.43],
    [628804.94,5052178.09],[627495.32,5052557.95],[627501.66,5053001.22],[627559.93,5052895.13]];
  for (const [e,n] of approaches) {
    const matches = kit.lots.filter(q=>q.ring.length===4 && offset(e,n,...mid(...q.ring))<.04);
    assert.equal(matches.length,1,'driveway at '+e);
    const [a,b,c,d] = matches[0].ring;
    const [x,y] = mid(a,b),[u,v] = mid(c,d),length=offset(x,y,u,v);
    for(let m=0;m<=Math.min(9,length);m+=.2){
      const cx=x+(u-x)*m/length-village[0], cz=village[1]-y-(v-y)*m/length;
      for(const q of obstacles) {
        const dx=cx-q.x,dz=cz-q.z;
        if (Math.abs(dx)+Math.abs(dz)>2*(q.half+q.halfWidth+1))continue;
        const s=Math.sin(q.heading),c=Math.cos(q.heading);
        const dist=Math.hypot(Math.max(0,Math.abs(dx*s-dz*c)-q.half),Math.max(0,Math.abs(dx*c+dz*s)-q.halfWidth));
        assert.ok(dist>1.04,'blocked driveway at '+e+', '+n+' near '+m+' m');
      }
    }
  }
}

// Parking on the two slopes must wait for both wheels to have ground.
// It shares the west cluster, even before the big car parks are ready.
for (const low of [true,false]) {
  const village=[628150,5052750], site=new PortHawkesburySite(village);
  const shop={id:10001,kind:'large',roof:'flat',eave:4.87,ridge:4.87,
    x:628152.08,y:5052701.47,ground:0,axisDeg:25,length:24.86,width:11.29};
  const cars=[0,1,2,3].map(i=>({x:4+i*3,z:6,heading:0,type:i%3,colour:0x595960}));
  site.bays=[cars];
  let loaded=false;
  const terrain={exag:1,seaLevel:0,levelAt:()=>8,
    constructionHeightAt:(x,z)=>!loaded && z>7 ? null : .04*z};
  const scene=new PortHawkesbury(site,terrain,low,[],[shop],[shop]);
  const cluster=scene.clusters.get('west');
  const show=x=>scene.showNear('west',{x,z:0});
  const start=scene.solids.length;
  const count=low?2:4;
  show(0);
  assert.equal(scene.solids.length,start);
  assert.equal(cluster.parked,null);
  assert.ok(!cluster.vehicles.visible);
  loaded=true;
  show(0);
  assert.equal(scene.solids.length,start+count);
  const visible=()=>low ? cluster.vehicles.visible : !!cluster.parked?.group.visible;
  assert.ok(visible());
  const poses=low ? cluster.vehicles.geometry.attributes.position.count : cluster.parked.list.length;
  if (low) assert.ok(poses>0);
  else assert.equal(poses,count);
  show(925);
  assert.ok(!visible());
  show(0);
  assert.ok(visible());
  assert.equal(scene.solids.length,start+count,'returning does not double the contacts');
  const near=scene.solids.slice(-count);
  assert.ok(near.every(s=>s.z===6));
}

// Use a pair of fence runs to exercise loading, contacts and the two
// detail ranges even in a clean checkout without the land files.
for (const low of [true, false]) {
  const village = [628150,5052750], terrain = {heightAt:()=>3};
  const close = new THREE.Vector3(628650-village[0],0,village[1]-5052925);
  // Each section comes into view and acquires collision at the same time.
  // One missing probe must not hide an unrelated fence on a loaded tile.
  const pair = new ParkFixtures(village,low);
  for (const e of [628600,628700]) pair.fence([e-8,5052900],[e+8,5052900],2,4,0x434849);
  function hitsFence(e) {
    const z=village[1]-5052900+.52;
    const v={x:e-village[0],z,y:0,heading:Math.PI/2,vx:0,vz:-3,speed:3};
    pair.resolveSolids(v);
    return Math.abs(v.z-z)>.15;
  }
  assert.ok(!hitsFence(628600)&&!hitsFence(628700));
  pair.update(close,{heightAt:x=>x+village[0]>628703 ? null : 3},0);
  assert.ok(pair.group.visible && hitsFence(628600)&&!hitsFence(628700));
  const loaded = pair.group.children[0].geometry.attributes.position;
  assert.ok(loaded.count && new THREE.Box3().setFromBufferAttribute(loaded).max.x+village[0]<628610);
  pair.update(close,terrain,510);
  assert.ok(hitsFence(628600)&&hitsFence(628700));
  assert.equal(pair.group.children[0].geometry.attributes.position.count,2*loaded.count);
  const [frame,net] = pair.group.children;
  const outside = new THREE.Vector3(628358-village[0],0,village[1]-5052900);
  pair.update(outside,terrain,520);
  assert.ok(pair.group.visible && frame.visible && !net.visible && hitsFence(628600));
  // A change in range takes effect even between ground probes. This
  // point is near the west end, more than 225 m from the park centre.
  pair.update(new THREE.Vector3(628477-village[0],0,village[1]-5052900),terrain,540);
  assert.ok(frame.visible && net.visible && hitsFence(628700));
  pair.update(outside,terrain,560);
  assert.ok(!net.visible);
  pair.update(new THREE.Vector3(628412-village[0],0,village[1]-5052900),terrain,580);
  assert.equal(net.visible,!low,'at 180 m only desktop resolves the net');
  assert.ok(pair.group.visible && frame.visible && hitsFence(628600) && hitsFence(628700));
}

// Check both levels without the local land pack. The game road has a
// short bridge flag. The bank-to-bank span crosses the complete cut,
// and its new paint belongs on top rather than at railway elevation.
{
  const village=[100,100], deck={id:2,name:'Overpass',bridge:true,kind:2,halfWidth:8.27,pts:[[100,94],[100,106]]};
  const rail={id:3,name:'Railroad',bridge:false,kind:5,halfWidth:2,pts:[[40,100],[160,100]]};
  const road=(id,pts)=>({...deck,id,bridge:false,halfWidth:3,pts});
  const source=[road(1,[[100,0],[100,94]]),deck,road(4,[[100,106],[100,200]]),rail];
  for (const exag of [1,1.5,3]) {
    const heightAt=(_x,z)=>exag*Math.min(8,Math.abs(z)*.4);
    const terrain={manifest:{area:{id:'test'},village},exag,heightAt,seaLevel:0,
      surfaceAt:(x,z)=>({level:8,height:heightAt(x,z),kind:2})};
    const section={first:deck.pts[0],last:deck.pts[1],halfWidth:8.27,
      axis:[[100,76],[100,100],[100,124]],extensions:[1,4],approachLimits:[30,30],
      lines:[[-12,55,4.2,4.2,.14,false],[0,48,-.26,-.26,.14,true]]};
    const roads=new Roads({roads:source.map(p=>p===deck?{...p,deckSection:section}:p)},village,terrain);
    const span=roads.modern.spans[0];
    assert.equal(span.length,48);
    for (const x of [-7,-4,0,4,7]) for(const z of [-23,-11,0,11,23]) {
      const y=roads.deckHeight(x,z);
      assert.ok(y>=8*exag && y<8*exag+.3,'same paved deck across all lanes');
    }
    assert.equal(roads.nameAt(0,0,roads.deckHeight(0,0)),'Overpass');
    assert.equal(roads.nameAt(0,0,heightAt(0,0)),'Railroad');
    assert.equal(roads.deckHeight(9,0),null);
    for(const [z,id] of [[11,1],[-11,4]]) {
      assert.equal(roads.nearest(0,z).road.id,id);
      assert.equal(placementDeckReference(roads,0,z),roads.deckHeight(0,z));
      assert.equal(roads.roadDeckHeight(0,z,id),roads.deckHeight(0,z));
    }
    assert.equal(roads.roadDeckHeight(0,0,3),null);
    const rails=roads.guardrails;
    for(const side of [-1,1]) {
      const pose={x:side*(span.width-.4),z:0,heading:0,speed:0,vx:0,vz:0,spec:CAR_SPEC};
      const below={...pose,y:0}, above={...pose,y:8*exag+.06};
      assert.ok(rails.allowsBridge(below) && !rails.allowsBridge(above));
      rails.block(below,0);
      assert.equal(below.x,pose.x,'train level stays clear');
      rails.block(above,0);
      assert.ok(Math.abs(above.x)<span.width-1 && rails.allowsBridge(above),'hold a car against a parapet');
      const spec={...CAR_SPEC,halfLength:TRAILER_SPEC.halfLength,halfWidth:TRAILER_SPEC.halfWidth,
        height:2.5,envelope:TRAILER_SPEC.envelope};
      const trailer={...pose,y:above.y,spec};
      assert.ok(!rails.allowsBridge(trailer));
      rails.blockBridge(trailer,0);
      assert.ok(rails.allowsBridge(trailer));
      const cap={...pose,x:side*(span.width-.18),y:above.y,z:side*(24.015+5.01),spec};
      assert.ok(rails.allowsBridge({...cap,y:0}));
      assert.ok(!rails.allowsBridge(cap),'the end circle reaches the parapet before the trailer does');
      rails.blockBridge(cap,0);
      assert.ok(Math.abs(cap.z)>29.12 && rails.allowsBridge(cap));
    }
    const {position,color}=span.geometry.attributes;
    let paint=0;
    for(let i=0;i<color.count;i++) if(color.getX(i)>.75) {
      assert.ok(position.getY(i)>8*exag && position.getY(i)<8*exag+.35);
      paint++;
    }
    assert.ok(paint>=96*3,'deck and approach markings follow the solved surface');
    assert.deepEqual(source[1].pts,[[100,94],[100,106]]);
    span.geometry.dispose();
  }
}

// Parking paint keeps its drape on crowned and banked pavement. The
// six original samples on each edge are still checked on flat ground.
{
  const site=new PortHawkesburySite([0,0]);
  const test=(ground,step=1.5)=>{
    const d=new Decals(site,ground,step);
    d.line([0,0],[9,0],.12,0xffffff);
    const mesh=d.geometry(), count=mesh.attributes.position.count;
    const p=mesh.attributes.position;
    for(let i=0;i<count;i+=3){
      const ax=p.getX(i), ay=p.getY(i), az=p.getZ(i);
      const bx=p.getX(i+1), by=p.getY(i+1), bz=p.getZ(i+1);
      const dx=p.getX(i+2), dy=p.getY(i+2), dz=p.getZ(i+2);
      assert.ok((bz-az)*(dx-ax)>(bx-ax)*(dz-az),'upward parking paint');
      assert.ok(Math.abs(ay-ground(ax,az)-.05)<.00001,'same height at each retained corner');
      assert.ok(Number.isFinite(by+dy));
    }
    mesh.dispose();return count;
  };
  assert.equal(test((x,z)=>3+.07*x+.02*z),12,'two long quads on a slope');
  assert.equal(test((x,z)=>x%3===0?0:.13),36,'retain each crest');
  assert.equal(test((x,z)=>z<0?0:x%3===0?.2:.04),36,'inspect the opposite edge');
  assert.equal(test(()=>0,3),18,'unchanged low detail spacing');
}

// Apply the installed road bytes in the same order as the tile builder, then
// use the game's bilinear tyre query. Raw geometry alone misses old pavement.
async function checkCourtPavement(land,manifest,field,roads,lamps,level,sites=[field],survey) {
  const {origin,village,roads:{encoding:enc}}=manifest;
  const [e,n]=village, dx=e-origin[0],dz=origin[1]-n;
  const spacing=2**(8-level),size=256*spacing,blank=new Float32Array(257*257);
  const id=(x,z)=>Math.floor((dx+x)/size)+'_'+Math.floor((dz+z)/size);
  const tiles=new Map(), oldWindow=globalThis.window;
  try {
    globalThis.window={DecompressionStream};
    for(const road of roads)for(const [east,north] of road.pts)for(const a of [-10,10])for(const b of [-10,10]) {
      const key=id(east-e+a,n-north+b);
      if(tiles.has(key))continue;
      const [i,j]=key.split('_').map(Number),x0=i*size-dx,z0=j*size-dz;
      const bytes=readFileSync(land+'/'+level+'/'+key+'.r.png');
      const road=await terrainPixels(new Blob([bytes]));
      for(let v=0;v<=256;v++)for(let u=0;u<=256;u++) {
        const x=x0+u*spacing,z=z0+v*spacing;
        for(const site of sites) {
          if(x<site.box[0]||x>site.box[2]||z<site.box[1]||z>site.box[3])continue;
          const surface=site.surface(x,z,0,level);
          if(surface)paintSiteSurface(road,4*(v*257+u),surface,enc.zero,enc.distance,enc.halfWidth);
        }
      }
      tiles.set(key,{level,x0,z0,size,road,ground:blank,canopy:blank});
    }
  } finally {
    if(oldWindow===undefined)delete globalThis.window;
    else globalThis.window=oldWindow;
  }
  const query={manifest,zero:enc.zero,find:(x,z)=>tiles.get(id(x,z)),surveying:true,
    waterLevelAt:()=>null,withDeck:(_x,_z,g)=>g,groundClassAt:()=>0};
  function clearance(east,north,onReeves=false) {
    const surface=Terrain.prototype.surfaceAt.call(query,east-e,n-north);
    assert.ok(surface.kind===2 || (onReeves && surface.kind===1),'paved street sample at '+[east,north]);
    return surface.halfWidth-surface.roadDist;
  }
  if(survey)return survey(clearance,(x,z)=>Terrain.prototype.surfaceAt.call(query,x-e,n-z));
  for(const {pts,halfWidth,name,id} of roads) {
    const lane=tourLaneOffset(halfWidth,CAR_SPEC.halfWidth),track=CAR_SPEC.track/2;
    for(let j=1;j<pts.length;j++) {
      const [x,y]=pts[j-1],u=pts[j][0]-x,v=pts[j][1]-y,len=Math.hypot(u,v);
      for(let i=0;i<=32;i++)for(const d of [0,lane-track,lane+track,track-lane,-lane-track]) {
        const meetsHighway=(id===323 && name===null && j<=3) || (name==='Paint Street' && (j<=5 || j>=pts.length-5)) ||
          (name==='Embree Island Road' && (j<=4 || j>=pts.length-4)) ||
          ((name==='Macmaster Road' || name==='Hillcrest Drive') && j<=4);
        const gap=clearance(x+u*i/32+d*v/len,y+v*i/32-d*u/len,meetsHighway);
        assert.ok(gap>(name==='Macmaster Road' ? .27 : .38),name+' level '+level+' wheel clearance '+gap);
      }
    }
  }
  if(roads.length===4 && roads.filter(r=>r.name==='Pine Ridge Drive').length===3){
    for(const [x,y]of ridgeHydrants){
      const g=Terrain.prototype.surfaceAt.call(query,x-e,n-y);
      assert.ok(g.roadDist-g.halfWidth>.85,'hydrant beyond curb '+[x,y]);
    }
    assert.ok(clearance(628352.47,5053616.59)<-.55,'new verge outside Artie Reynolds');
    assert.ok(clearance(628358.98,5053626.27)<-.7,'clear the stop on the opposite side');
    return;
  }
  if(roads.length===1 && roads[0].name==='Paint Street')return;
  if(roads.length===7 && roads.every(r=>r.name===null && r.kind===4)){
    // Pave the full track, including the transition into the shopping centre.
    assert.ok(clearance(629753.7,5052703.5)>.7,'asphalt across the join into the parking aisle');
    assert.ok(clearance(629755.05,5052703.66)>.7,'left tyre at the end of the lane');
    assert.ok(clearance(629727.13,5052674.37)>2.2,'shopping lane between the two fronts');
    assert.ok(clearance(628242.57,5053046.01)>.49,'bend behind the provincial building');
    assert.ok(clearance(629268.78,5053523.51)>.87,'west end of the school road');
    assert.ok(clearance(629228.72,5052276.72)>.68,'south end behind the workshops');
    return;
  }
  if(roads.some(r=>r.name==='Ryans Road' || r.name==='Water Street'))return;
  if(roads.some(r=>r.name==='Grants Crt')){
    for(let i=0;i<180;i++){
      const angle=i*Math.PI/90;
      const at=r=>clearance(628065.45+r*Math.cos(angle),5053116.84+r*Math.sin(angle));
      assert.ok(at(9)>.51,'continuous pavement inside the round head');
    }
    return;
  }
  if(roads.some(r=>r.name==='Waye Crt')){
    for(let i=0;i<360;i++){
      const t=i*Math.PI/180;
      const gap=r=>clearance(628756.04+r*Math.cos(t),5052586.02+r*Math.sin(t));
      assert.ok(gap(3)<-.78 && gap(5)>.72 && gap(12.3)>.69,'preserve the circular grass island');
    }
    // Reading a signed sample from the approach next to an
    // unsigned sample on the loop used to put asphalt on the lawn.
    for(const [a,b] of [[628779,5052586],[628779.1,5052587.5],[628765,5052570.25],[628820.5,5052599.1]]){
      const sample=Terrain.prototype.surfaceAt.call(query,a-e,n-b);
      assert.ok(!sample.kind || sample.roadDist>sample.halfWidth+1,'outside Waye curb at '+[a,b]);
    }
    assert.ok(clearance(628856.4,5052559.65)>.25,'through road keeps its shoulder at Waye');
    return;
  }
  if(roads.some(r=>r.name==='Hilltop Drive')) {
    assert.ok(clearance(626912.763,5054821.112)<-.92,'former gravel road inside the new verge');
    assert.ok(clearance(626957.42,5054815.12)>8.5);
    assert.ok(clearance(626664.62,5054654.81)>8.5);
    // On the 5.2 m section, only the original signed gravel sample
    // should give way. The adjacent street keeps its own surface.
    const margin=field.surface(626912-e,n-5054822,0,level);
    for(const rgba of [[140,52,2,255],[140,60,3,255],[116,52,3,255],[140,52,19,255],[140,52,131,255]]) {
      const bytes=new Uint8ClampedArray(rgba);
      paintSiteSurface(bytes,0,margin,enc.zero,enc.distance,enc.halfWidth);
      assert.deepEqual([...bytes],rgba);
    }
    const original=new Uint8ClampedArray([140,52,3,255]);
    paintSiteSurface(original,0,margin,enc.zero,enc.distance,enc.halfWidth);
    assert.equal(original[2]&15,2);
    assert.ok((original[0]-enc.zero)*enc.distance>original[1]*enc.halfWidth);
    return;
  }
  if(!lamps) {
    assert.ok(clearance(627753,5053537)>8.5,'paved bulb beyond the end of the mapped crescent');
    assert.ok(clearance(627246,5053632)>6.2,'paved Tupper head');
    // Check each circle out to one metre from the rim, including
    // the points where the old street meets the turning area.
    for (const [x,y,r] of [[627245.95,5053631.86,7.48],[627753.31,5053536.44,12.81]]) {
      for (let i=0; i<90; i++)for(let j=1;j<=16;j++) {
        const a=2*Math.PI*i/90, d=(r-1)*j/16;
        assert.ok(clearance(x+d*Math.sin(a),y+d*Math.cos(a))>0,'gap in the circle at '+[x,y,i,j]);
      }
    }
    return;
  }
  for(const p of lamps)assert.ok(clearance(p.east,p.north)<-.58,'lamp on asphalt '+JSON.stringify(p));
  assert.ok(clearance(629612,5053286)<-1.1,'Birchwood island');
  assert.ok(clearance(629711,5053354)<-1.1,'Elm island');
  assert.ok(clearance(629614,5053282)<-4,'no old gravel shoulder through the grass');
  const shoulder=field.surface(629614-e,n-5053282,0,level);
  assert.ok(shoulder.matchBakedOnly);
  for(const rgba of [[169,60,3,255],[169,63,2,255],[168,60,2,255],[169,60,18,255],[255,0,0,255]]) {
    const bytes=new Uint8ClampedArray(rgba);
    paintSiteSurface(bytes,0,shoulder,enc.zero,enc.distance,enc.halfWidth);
    assert.deepEqual([...bytes],rgba);
  }
  const shifted=field.surface(629612-e,n-5053286,0,level);
  // Even at an exact match, retain bridge, highway, gravel, other
  // width and unrelated or oppositely signed street samples.
  for(const rgba of [[132,60,18,255],[132,60,1,255],[132,60,3,255],[132,58,2,255],[124,60,2,255]]) {
    const bytes=new Uint8ClampedArray(rgba);
    paintSiteSurface(bytes,0,shifted,enc.zero,enc.distance,enc.halfWidth);
    assert.deepEqual([...bytes],rgba);
  }
}

function checkWilson(kit,data,village,low,origin) {
  const verify=(fit,rows)=>{
    const edits=rows.slice();
    fit.applyToRoads(edits);
    const net=new Roads({...data,roads:edits},village,{heightAt:()=>3,cartRoads:false});
    const entries=fit.withRoadSigns(OBSERVED_ROAD_SIGNS);
    const stops=resolveObservedSigns(net.roads,village,true,entries).filter(s=>s.entry.kind==='stop');
    const named=net.roads.find(r=>r.id===277);
    const access=net.roads.find(r=>r.id===928);
    for(const r of [access,named]){
      const placed=stops.filter(s=>s.roadId===r.id);
      assert.equal(placed.length,1);
      const {x,z}=placed[0], asphalt=fit.streetFinish.surface(x,z);
      assert.ok(!asphalt || asphalt.dist>asphalt.half+.5);
      assert.equal(r.kind,4,'keep the track out of ordinary traffic');
    }
    assert.equal(access.name,null);
    const bare=stops.find(s=>s.roadId===928).entry;
    for(const missing of [net.roads.filter(r=>r!==access),[...net.roads,access],[{...access,name:'Reeves Street'}]]){
      assert.equal(resolveObservedSigns(missing,village,true,[bare]).length,0);
    }
    assert.equal(resolveObservedSigns(net.roads,village,false,[bare]).length,0);
    assert.equal(resolveObservedSigns(net.roads,village,true,[{...bare,exact:false}]).length,0);
    assert.equal(fit.surfaces.filter(q=>q.street==='Reeves access gates').length,80);
    for(const [e,n] of [[626664.72,5054233.73],[626701.19,5054261.32],[626669.84,5054200.75],
        [626694.99,5054213.76],[626716.17,5054223.54],[626725.03,5054227.05]]){
      const x=e-village[0], z=village[1]-n;
      const h=fit.streetFinish.surface(x,z);
      assert.ok(h && h.kind===2 && h.half-h.dist>1.2,'lane at '+[e,n]);
    }
    const [e,n]=data.roads.find(r=>r.id===277).pts[49];
    assert.equal(fit.streetFinish.surface(e-village[0],village[1]-n),null,'leave Wilson beyond the bend alone');
    for(const [e,n] of [[626664.72,5054233.73],[626668.42,5054232.07]]){
      assert.equal(net.nameAt(e-village[0],village[1]-n),'Wilson Drive');
    }
    // The signed road texture may only clear the old track on its own side.
    const test={kind:2,half:3.25,dist:4,curb:false,replaceRoad:true,matchBakedOnly:true,
      signedDist:4,bakedStreetKind:4,bakedStreetDistance:-1.3};
    for(const [delta,half,flags] of [[-13,30,4],[13,30,4],[-13,31,4],[-13,30,3],[-13,30,36]]){
      const bytes=new Uint8Array([128+delta,half,flags,0]),before=bytes.slice();
      paintSiteSurface(bytes,0,test,128,.1,.05);
      if(delta===-13 && half===30 && flags===4)assert.equal(bytes[2],2);
      else assert.deepEqual(bytes,before);
    }
  };
  verify(kit,data.roads);
  const ids=[277,928];
  const rev=data.roads.map(r=>ids.includes(r.id)?{...r,pts:[...r.pts].reverse()}:r);
  verify(townStreets(rev,village,low,origin),rev);
  const lane=data.roads.find(r=>r.id===928);
  for(const variation of [{name:'new'},{kind:2},{halfWidth:1.56},{washboard:true},
      {pts:lane.pts.map(([x,y],i)=>i===6?[x+.12,y]:[x,y])}]) {
    const old=data.roads.map(r=>r===lane ? {...r,...variation}:r);
    const plan=townStreets(old,village,low,origin);plan.applyToRoads(old);
    assert.ok(!plan.signs.some(q=>q.unnamedRoad===928 || q.road==='Wilson Drive'));
    assert.ok(!plan.surfaces.some(q=>q.street==='Reeves access gates'));
    assert.equal(old.find(r=>r.id===277).railEdges,undefined);
  }
}

async function checkSideStreets(kit,data,load,village,low,origin) {
  const ids=new Set([12,20,21,114,134,135,136,137,138,243,256]);
  const rows=data.roads.filter(r=>ids.has(r.id)),lines=data.roads.slice();
  assert.equal(rows.length,ids.size);
  const original=structuredClone(rows);
  kit.applyToRoads(lines);
  const route=id=>lines.find(r=>r.id===id);
  assert.deepEqual(original,rows);
  for(const r of rows) {
    const out=route(r.id);
    assert.equal(out.kind,2,r.name+' is paved');
    for(const i of [0,-1]){
      if(r.id===20 && i===-1 || r.id===21 && i===0)continue;
      assert.deepEqual(out.pts.at(i),r.pts.at(i));
    }
  }
  assert.deepEqual(route(20).pts.at(-1),route(21).pts[0]);
  assert.ok([12,135,138,243].every(id=>route(id).throughLanes?.length>4));
  const [e,n]=village,level=low?7:8;
  const world=lines.map(r=>({...r,pts:r.pts.map(([x,y])=>[x-e,n-y])}));
  const graph=buildTourGraph(world),driver=new TourPlanner(graph);
  const edges=graph.edges.filter(q=>ids.has(q.roadId));
  assert.equal(new Set(edges.map(q=>q.roadId)).size,ids.size);
  await checkCourtPavement('data/baked/areas/pointtupper',load('manifest'),kit.streetFinish,
    rows,null,level,kit.sites,clearance=>{
      for(const edge of edges) {
        driver.setEdge(edge.id,0);
        for(let j=0;j<=Math.ceil(edge.length*10);j++){
          const m=Math.min(j/10,edge.length);
          const p=driver.sampleChain(m,CAR_SPEC.halfWidth,{});
          const c=Math.cos(p.heading),s=Math.sin(p.heading);
          if(!(clearance(e+p.x,n-p.z,true)>0))assert.fail(edge.roadName+' centre at '+m);
          for(const f of [-CAR_SPEC.wheelbase/2,CAR_SPEC.wheelbase/2])for(const w of [-CAR_SPEC.track/2,CAR_SPEC.track/2]){
            const gap=clearance(e+p.x+f*s+w*c,n-p.z+f*c-w*s,true);
            if(!(gap>0))assert.fail(edge.roadName+' wheel at '+[m,level,gap]);
          }
        }
      }
      // Check the paved width across the two round ends, off the mapped lines.
      for(const [x,y,radius] of [[628873,5053788.8,11.4],[627889,5053243,9.2]]) {
        for(let i=0;i<24;i++){
          const a=i*Math.PI/12;
          assert.ok(clearance(x+radius*Math.cos(a),y+radius*Math.sin(a))>0,'turning area at '+[x,y]);
        }
      }
    });
  const only=townStreets(rows,village,low,origin);
  const stops=only.signs.filter(q=>q.kind==='stop');
  assert.equal(stops.length,7);
  for(const p of stops) {
    assert.ok(!only.lots.some(l=>l.driveway && inCemetery(p.at,[...l.ring,l.ring[0]])));
    const t=only.streetFinish.surface(p.at[0]-e,n-p.at[1]);
    assert.ok(!t || t.dist>t.half,'sign outside the pavement on '+p.road);
  }
  for(const [name,stations] of [
    ['Rose Street',[5.23,7.73,9.32,277.01,277.73,280.23]],['Maclaughlin Drive',[7.41,8.01,78.45]],
    ['Chiavari Close',[9.17]],['Maclean Crt',[12.35]],['Macleod Ave',[8.12]],
  ]) for(const m of stations) {
    assert.ok(only.surfaces.some(q=>q.street===name && q.tint?.[0]===.94 && Math.abs(q.station-m)<.001),
      name+' white paint at '+m);
  }
  for(const [m,count] of [[6.48,4],[278.98,5]]){
    const bars=only.surfaces.filter(q=>q.street==='Rose Street' && q.tint?.[0]===.94 && Math.abs(q.station-m)<1.1);
    assert.equal(bars.length,low?count:2*count,'diagonal hatch strokes at '+m);
  }
  const backwards=rows.map(r=>({...r,pts:[...r.pts].reverse()}));
  const reverse=townStreets(backwards,village,low,origin);
  assert.deepEqual(reverse.signs,only.signs);
  assert.deepEqual(reverse.driveways,only.driveways);
  const branch=rows.find(r=>r.id===21);
  const first=rows.find(r=>r.id===20);
  for(const change of [{kind:2},{halfWidth:3},{washboard:true},{tourRoute:false},
      {openRange:[0,2]},{pts:branch.pts.map(([e,n],i)=>i===4?[e+.12,n]:[e,n])}]){
    const pair=[first,{...branch,...change}];
    const result=townStreets(pair,village,low,origin);
    result.applyToRoads(pair);
    assert.equal(pair[0],first);
    assert.equal(result.streetFinish,null);
    assert.equal(result.lots.length,0);
  }
}

async function checkResidential(kit,data,load,village,low,origin){
  const ids=[25,103,110,125,133,165];
  const raw=data.roads.filter(r=>ids.includes(r.id)),source=structuredClone(raw);
  const reversed=raw.map(r=>({...r,pts:[...r.pts].reverse()}));
  const other=reversed.slice(),lines=data.roads.slice();
  townStreets(reversed,village,low,origin).applyToRoads(other);
  kit.applyToRoads(lines);
  assert.equal(raw.length,ids.length);
  assert.deepEqual(raw,source);
  const through=lines.filter(r=>ids.includes(r.id));
  const [e,n]=village,track=CAR_SPEC.track/2,level=low?7:8;
  // Near these edges the old 6 m road was still visible in alternating
  // texels. Only replace samples from that road with its original offset.
  for(const [id,i,side] of [[175,11,1],[175,14,-1],[175,148,1],[133,15,1],[68,40,-1],[68,76,1]]){
    const {pts}=data.roads.find(r=>r.id===id);
    const [x,y]=pts[i],[u,v]=pts[i+1],d=2.7*side/Math.hypot(u-x,v-y);
    const hit=kit.streetFinish.surface((x+u)/2+(v-y)*d-e,n-(y+v)/2+(u-x)*d,0,level);
    assert.ok(hit?.kind===2 && hit.dist>hit.half,'outside the surveyed edge on road '+id);
    for(const [delta,width,flags] of [[0,60,2],[2,60,2],[0,59,2],[0,60,3],[0,60,18]]){
      const bytes=new Uint8Array([128+27*side+delta, width, flags, 0]),old=bytes.slice();
      paintSiteSurface(bytes,0,hit,128,.1,.05);
      if(delta || width!==60 || flags!==2)assert.deepEqual(bytes,old);
      else{
        assert.ok(Math.abs(bytes[0]-128)*.1>bytes[1]*.05,'clear the original edge on road '+id);
        assert.equal(drawnRoadBytes(bytes,undefined,true)[3],Math.round(hit.asphaltTone*255));
      }
    }
  }
  const world=lines.map(r=>({...r,pts:r.pts.map(([x,y])=>[x-e,n-y])}));
  const graph=buildTourGraph(world),driver=new TourPlanner(graph);
  const philpott=lines.find(r=>r.id===175),original=data.roads.find(r=>r.id===175);
  assert.equal(philpott.pts,original.pts);
  const opposite=[{...original,pts:[...philpott.pts].reverse()}];
  townStreets(opposite,village,low,origin).applyToRoads(opposite);
  const run=roadLength(philpott),lanes=philpott.throughLanes;
  assert.ok(lanes && lanes.every(([,f,b])=>f+b>=1.95-1e-6));
  for(const [m,f,b] of lanes){
    assert.ok(Math.abs(f-laneAt(opposite[0].throughLanes,run-m,true))<.0001);
    assert.ok(Math.abs(b-laneAt(opposite[0].throughLanes,run-m,false))<.0001);
  }
  assert.deepEqual(philpott.sideJunctions,[{station:run,roads:['Reeves Street']}]);
  const stop=kit.signs.find(t=>t.road==='Philpott Street' && t.kind==='stop' && t.at[0]>627870);
  assert.ok(stop && Math.hypot(stop.at[0]-627880.8,stop.at[1]-5053085.25)<.75);
  // Both sides of each curb and the outside of the concrete walk meet.
  for(const [x,y] of [[627876.1762,5053100.606],[627875.9582,5053100.4302],
      [627887.5884,5053085.8272],[627887.3632,5053085.6608],[627886.0765,5053084.7098]]){
    for(const name of ['Philpott Street','Reeves Street']){
      assert.ok(kit.surfaces.some(t=>t.street===name && t.lift>=.05 &&
        t.points.some(([e,n])=>Math.hypot(e-x,n-y)<.001)),'curb return on '+name);
    }
  }
  assert.equal(opposite[0].sideJunctions,undefined);
  const around=data.roads.filter(r=>r.name==='Reeves Street' || r.id===175);
  const checkTurn=roads=>{
    const current=roads.slice();
    townStreets(roads,village,low,origin).applyToRoads(current);
    return current.find(r=>r.id===175).sideJunctions;
  };
  assert.deepEqual(checkTurn(around.map(r=>r.id===175||r.id===236 ?
    {...r,pts:[...r.pts].reverse()} : r)),[{station:0,roads:['Reeves Street']}]);
  for(const [id,index]of [[175,158],[236,115]]){
    const changed=structuredClone(around);
    changed.find(r=>r.id===id).pts[index][0]+=.09;
    assert.equal(checkTurn(changed),undefined);
  }
  const legs=graph.edges.filter(t=>t.roadId===philpott.id);
  assert.equal(legs.length,2);
  await checkCourtPavement('data/baked/areas/pointtupper',load('manifest'),kit.streetFinish,
    [...through,philpott],null,level,kit.sites,clearance=>{
    // All four turns cross the field boundary. Check for a gap in the
    // steering line as well as for loss of pavement on the inside wheel.
    const arrival=legs.find(t=>t.id<t.twin);
    const exits=graph.nodes[arrival.to].outEdges.map(i=>graph.edges[i]).filter(q=>q.roadId===236);
    assert.equal(exits.length,2);
    for(const exit of exits)for(const [edge,next] of [
      [arrival,exit.id],[graph.edges[exit.twin],arrival.twin],
    ]){
      driver.setEdge(edge.id,0);
      driver.nextEdge=next;
      let previous;
      for(let i=-180;i<=180;i++){
        const p=driver.sampleChain(edge.length+i/10,CAR_SPEC.halfWidth,{});
        if(previous)assert.ok(Math.hypot(previous.x-p.x,previous.z-p.z)<.25,'continuous turn at Reeves');
        previous=p;
        const c=Math.cos(p.heading),s=Math.sin(p.heading);
        assert.ok(clearance(e+p.x,n-p.z,true)>.45);
        for(const f of [-CAR_SPEC.wheelbase/2,CAR_SPEC.wheelbase/2])for(const w of [-track,track]){
          assert.ok(clearance(e+p.x+f*s+w*c,n-p.z+f*c-w*s,true)>.5,'inside curb at Reeves');
        }
      }
    }
    // Test the centre used for handling, then all four wheels. A coarser
    // sweep missed the reverse tour clipping the verge near the railway.
    for(const edge of legs){
      driver.setEdge(edge.id,0);
      for(let i=0;i<=Math.ceil(edge.length*100);i++){
        const m=Math.min(i/100,edge.length);
        const p=driver.sampleChain(m,CAR_SPEC.halfWidth,{});
        const c=Math.cos(p.heading),s=Math.sin(p.heading);
        // The signed distance switches to Reeves at the join. Retain
        // at least 8 cm of the 40 cm contact allowance there.
        const atReeves=(edge.id>edge.twin ? m : edge.length-m)<9;
        const minimum=atReeves ? -.32 : .08;
        if(!(clearance(e+p.x,n-p.z,true)>minimum))assert.fail('Philpott centre at '+[edge.id,m,level]);
        for(const along of [-CAR_SPEC.wheelbase/2,CAR_SPEC.wheelbase/2])for(const side of [-track,track]){
          const margin=clearance(e+p.x+along*s+side*c,n-p.z+along*c-side*s,true);
          if(!(margin>minimum))assert.fail('Philpott wheel at '+[edge.id,m,level,margin]);
        }
      }
    }
    for(const [i,r] of through.entries()){
      const {id,pts,throughLanes:lanes}=r,length=roadLength(r);
      assert.equal(pts,raw[i].pts,'retain the original street junctions');
      assert.ok(lanes && lanes.length>8 && lanes[0][0]===0 && lanes.at(-1)[0]===length);
      assert.ok(lanes.every(([m,f,b],j)=>f+b>3.33 && f+b<=4.001 && (!j || m>lanes[j-1][0])));
      let start=0;
      for(let j=1;j<pts.length;j++){
        const [x,y]=pts[j-1],u=pts[j][0]-x,v=pts[j][1]-y,len=Math.hypot(u,v);
        for(let k=0;k<=32;k++){
          const m=start+len*k/32,f=laneAt(lanes,m,false),b=laneAt(lanes,m,true);
          assert.ok(Math.abs(f-laneAt(other[i].throughLanes,length-m,true))<.0001);
          assert.ok(Math.abs(b-laneAt(other[i].throughLanes,length-m,false))<.0001);
          for(const offset of [f,f-track,f+track,-b,-b-track,-b+track]){
            const margin=clearance(x+u*k/32+v*offset/len,y+v*k/32-u*offset/len,true);
            const joint=id===103 && m>139 && m<142;
            assert.ok(margin>(joint ? .50 : 0),r.name+' survey at '+m+' level '+level);
          }
        }
        start+=len;
      }
      for(const reverse of [true,false]){
        const links=graph.edges.filter(a=>a.roadId===id && (a.id>a.twin)===reverse);
        assert.ok(links.length>0);
        for(const leg of links){
          const m=leg.length*.45,p={};
          driver.setEdge(leg.id,m);
          const aim=driver.sampleChain(m,CAR_SPEC.halfWidth,p);
          const q=projectOnEdge(leg,aim.x,aim.z,{});
          assert.ok(Math.abs(q.side-leg.throughLane(m))<.08,'tour follows both halves of '+r.name);
        }
      }
    }
  });
  if(!low)return;
  const old=raw.find(r=>r.id===133);
  for(const change of [{pts:[...old.pts.slice(0,5),...old.pts.slice(6)]},{kind:3},{halfWidth:3.3},{railway:true},
      {tags:{railway:true}},{tourRoute:false},{openRange:[1,8]},{startDirection:1},{washboard:true},
      {throughLanes:[[0,1,1],[428,1,1]]},{turnLanes:[[0,1,1],[428,1,1]]},{sideJunctions:[]}]){
    const entry={...old,...change},out=[entry];
    townStreets([entry],village,low,origin).applyToRoads(out);
    assert.equal(out[0].throughLanes,entry.throughLanes,'keep changed or restricted route');
  }
  const copy=[old,{...old,id:3637}];
  townStreets(copy,village,low,origin).applyToRoads(copy);
  assert.ok(copy.every(r=>!r.throughLanes));
}

async function checkHenry(kit,data,load,village,low,origin){
  const {applyObservedGuardrails}=await import('../web/src/observed-guardrails.ts');
  const original=data.roads.find(r=>r.id===65);
  const {millBanks}=await import('../web/src/hawkesbury-tupper.ts');
  const trees=[];
  millBanks(trees,village);
  const places=new Map(trees.map(p=>[[p.x,p.z].join(','),p]));
  const alongMill=p=>places.has([p.x,p.z].join(','));
  const roadside=kit.planting.filter(alongMill);
  assert.equal(places.size,421);
  assert.deepEqual(roadside,trees);
  assert.equal(roadside.filter(t=>t.kind===4).length,275);
  assert.equal(roadside.filter(t=>t.kind===0).length,54);
  for(const t of roadside){
    const e=t.x+village[0],n=village[1]-t.z;
    assert.ok(t.yard && t.height>2 && t.height<14);
    assert.ok(!kit.streetFinish.excludesTree(e,n));
    const a=282*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
    const x=e-original.pts[0][0],y=n-original.pts[0][1];
    const m=x*s+y*c,d=x*c-y*s;
    assert.ok(d<0 || m<54 || m>100,'keep the view across the strait');
    assert.ok(!kit.signs.some(b=>Math.hypot(b.at[0]-e,b.at[1]-n)<t.radius+1.45));
  }

  const terrain={heightAt:()=>28,cartRoads:false};
  const points=kit.surfaces.filter(q=>q.street===original.name);
  assert.ok(points.length>330 && points.filter(q=>q.colour==='yellow').length>=194);
  const bar=points.find(q=>q.station===12.5);
  const size=([x,z],[e,n])=>Math.hypot(x-e,z-n);
  assert.ok(size(bar.points[0],bar.points[1])>.44 && size(bar.points[1],bar.points[2])>6);
  const posts=load('props'),moves=kit.movePoles(posts.poles);
  const pole=n=>moves.find(m=>posts.poles[m.index].road===original.id && posts.poles[m.index].n===n);
  assert.ok(pole(0)&&pole(1)&&pole(2)&&pole(3)&&!pole(4));
  for(const i of [0,1,2,3])assert.ok(!kit.streetFinish.excludesTree(...pole(i).to),'pole outside the turn');
  const props=new Props(posts,village,terrain,undefined,moves);
  const fit=(part,roads)=>{
    const lines=applyObservedGuardrails(roads,true);
    part.applyToRoads(lines);
    const network=new Roads({...data,roads:lines},village,terrain);
    const road=network.roads.find(q=>q.id===original.id);
    return {network,road};
  };
  const {network,road}=fit(kit,data.roads);
  const signs=resolveObservedSigns(network.roads,village,true,kit.withRoadSigns(OBSERVED_ROAD_SIGNS));
  for(const post of signs){
    if(post.roadId!==65 && post.roadId!==107 && post.roadId!==187)continue;
    const reach=post.entry.plaque==='← STRAIT SUPPLIES' ? .795 : post.width/2;
    for(const t of roadside)assert.ok(Math.hypot(t.x-post.x,t.z-post.z)>t.radius+reach+.5,
      'the planting clears the fitted signs, including the stop and speed limit');
  }
  const blue=signs.find(q=>q.entry.colour==='blue' && q.entry.text?.startsWith('Point Tupper'));
  const industry=signs.find(q=>q.entry.text?.includes('NSPI Power Plant'));
  assert.ok(blue?.roadId===65 && blue.width>3 && blue.twoPost && industry?.roadId===107);
  const marker=signs.find(q=>q.entry.text==='Henry Paint St');
  assert.equal(marker?.roadId,65);
  assert.ok(!marker.twoPost && Math.cos(marker.yaw)>.9,'green blade faces the junction');
  const mill=signs.find(q=>q.entry.text==='Port Hawkesbury\n← Paper');
  assert.ok(mill?.roadId===65 && !mill.twoPost && mill.entry.plaque==='← STRAIT SUPPLIES');
  for(const [label,m,d] of [['50',54.6,5.42],['NO\nENGINE\nBRAKING',96.35,5.07]]){
    const q=signs.find(s=>s.roadId===65 && s.entry.text===label),p=railPoint(road,m,d);
    assert.ok(q && Math.hypot(p.x-q.x,p.z-q.z)<.05,'right post for '+label);
  }
  assert.ok(signs.some(s=>s.roadId===65 && s.entry.kind==='speed' && s.entry.text==='50' && s.entry.exact));
  const rails=(road,net,a,b)=>{
    const ground=()=>28;
    return planRails(road,ground,railAccess(net,ground,village,true,props.railObstacles),a,b);
  };
  const beams=rails(road,network,0,244).filter(s=>s.side===1);
  assert.ok(beams.some(q=>q.a.along<18)&&beams.some(q=>q.a.along>187&&q.b.along<214));
  assert.ok(!beams.some(q=>q.a.along<181&&q.b.along>174),'opening beside the direction board');
  for(const {a,b} of beams)for(const sign of signs.filter(s=>s.roadId===65))
    for(const p of [a,b])assert.ok(Math.hypot(p.x-sign.x,p.z-sign.z)>(sign===mill ? .795:sign.width/2)+.5);
  const length=roadLength(road);
  const flipped=data.roads.map(r=>r===original?{...r,pts:[...r.pts].reverse()}:r);
  const reverse=townStreets(flipped,village,low,origin);
  const back=fit(reverse,flipped);
  assert.ok(rails(back.road,back.network,length-244,length).some(q=>q.side===-1 && length-q.a.along<22));
  assert.deepEqual(points,reverse.surfaces.filter(q=>q.street===original.name));
  assert.deepEqual(reverse.planting.filter(alongMill),trees);
  assert.equal(laneAt(road.throughLanes,263,false),undefined,'no change beyond the junction');
  for(const [m,yellow] of [[42,-2.47],[99,-1.8],[147,-.24],[188,2.11],[198,2.49]]){
    const a=laneAt(road.throughLanes,m,false),b=laneAt(road.throughLanes,m,true);
    assert.ok(Math.abs((a-b)/2-yellow)<.06 && a+b>3.8);
    assert.ok(Math.abs(a-laneAt(back.road.throughLanes,length-m,true))<.001);
    assert.ok(Math.abs(b-laneAt(back.road.throughLanes,length-m,false))<.001);
    assert.ok(Math.abs(railOffset(road,1,m)+railOffset(back.road,-1,length-m))<.001);
  }
  await checkCourtPavement('data/baked/areas/pointtupper',load('manifest'),kit.streetFinish,
    [{pts:original.pts.slice(0,66)}],null,low?7:8,kit.sites,clearance=>{
      for(let m=0;m<260;m+=.13)for(const rev of [true,false]){
        const offset=(rev?-1:1)*(laneAt(road.throughLanes,m,rev)??1.44);
        for(const edge of [0,-.95,.95]){
          const {x,z}=railPoint(road,m,offset+edge);
          assert.ok(clearance(x+village[0],village[1]-z,true)>.41,'drive through the flared join at '+m);
        }
      }
    });
  if(!low)return;
  const control=townStreets(data.roads.filter(r=>r.id!==187),village,low,origin);
  assert.ok(!control.surfaces.some(q=>q.street===original.name));
  const changed=patch=>data.roads.map(r=>r===original?{...r,...patch}:r);
  const drift=original.pts.map(([x,y],i)=>i===37?[x+.6,y+.9]:[x,y]);
  for(const input of [[...data.roads,{...original,id:93212}],changed({pts:drift}),
      changed({bridge:true}),changed({openRange:[3,4]}),changed({throughLanes:[[0,1,1],[210,1,1]]})]){
    const stale=townStreets(input,village,true,origin);
    assert.ok(!stale.signs.some(q=>q.text?.startsWith('Point Tupper')));
    assert.ok(!stale.planting.some(alongMill));
    assert.ok(!stale.surfaces.some(q=>q.street===original.name));
  }
}

function checkSydneyTrail(data,kit,village,low,origin,upper,crossings,stubInput){
  // The shared path continues to Pinecrest, but the vehicle road ends
  // at the last apron. Check the fitted route, starts and recovery.
  assert.deepEqual(upper.openRange,[0,174]);
  assert.deepEqual(upper.pts[173],[629336.11,5052634.64]);
  const stub=crossings.roads.find(r=>r.id===upper.id);
  assert.equal(stub.halfWidth,3);
  assert.deepEqual(stub.pts,upper.pts.slice(0,174).map(([e,n])=>[e-village[0],village[1]-n]));
  const localNetwork=crossings.roads.filter(r=>r.id===upper.id || ['Pinecrest Drive','Hemlock Drive'].includes(r.name));
  const junctionGraph=buildTourGraph(localNetwork);
  const leg=junctionGraph.edges.find(e=>e.roadId===upper.id);
  assert.ok(leg && Math.abs(leg.length-661.03)<.02);
  assert.deepEqual(junctionGraph.nodes[leg.to].outEdges,[leg.twin]);
  assert.ok(junctionGraph.nodes.some(v=>v.outEdges.length===2 && v.outEdges.every(i=>junctionGraph.edges[i].roadId!==upper.id)));
  for (const i of [170,277]) {
    const [e,n]=upper.pts[i];
    const bank=kit.hedges.filter(t=>t.yard && Math.hypot(t.x+village[0]-e,village[1]-t.z-n)<20);
    assert.ok(bank.length>=8 && bank.every(t=>!kit.streetFinish.excludesTree(t.x+village[0],village[1]-t.z)));
  }
  for (const [i,open] of [[120,true],[171,true],[173,true],[185,false],[234,false],[276,false]]) {
    const [e,n]=upper.pts[i];
    assert.equal(!!crossings.nearest(e-village[0],village[1]-n,3,r=>r.id===upper.id),open);
    assert.equal(roadStarts({e,n},village,[stub])[0].distance<.1,open);
  }
  for (const level of [7,8]) for (let i=175;i<=279;i++) {
    const [e,n]=upper.pts[i],field=kit.streetFinish;
    const q=field.surface(e-village[0],village[1]-n,3,level);
    assert.ok(q?.kind===2 && Math.abs(q.half-1.5)<.001,'three metre path '+i);
    const original=new Uint8ClampedArray([128,60,2,0]);
    paintSiteSurface(original,0,q,128,.1,.05);
    assert.equal(original[1],30,'retire the old full width '+i);
    const trunk=new Uint8ClampedArray([128,72,1,0]);
    paintSiteSurface(trunk,0,q,128,.1,.05);
    assert.deepEqual([...trunk],[128,72,1,0],'keep the adjacent highway');
  }
  for(const change of [
    {pts:stubInput.pts.map((p,i)=>i===202?[p[0]+.09,p[1]]:p)},
    {halfWidth:3.3},{washboard:true},{tourRoute:false},{openRange:[10,26]},
  ]){
    const lines=data.roads.map(r=>r===stubInput?{...r,...change}:r);
    const fallback=townStreets(lines,village,low,origin);
    fallback.applyToRoads(lines);
    assert.deepEqual(lines.find(r=>r.id===stubInput.id).openRange,change.openRange);
    const [e,n]=stubInput.pts[231];
    assert.equal(fallback.streetFinish.surface(e-village[0],village[1]-n),null);
  }
  const branch={...stubInput,id:9010,name:'New junction',pts:[stubInput.pts[213],[629480,5052750]]};
  // The endpoint of Sydney would snap to this parallel road 7.72 m away.
  // Neither end of the other road is near the path.
  const parallel=[[629300,5052660],[629320,5052640.45],[629352,5052644.36],[629375,5052667]];
  const far=[[629272,5052410],[629250,5052415]];
  for(const other of [branch, {...branch,pts:parallel}, {...branch,pts:far,tourRoute:{pts:parallel}},
      {...branch,pts:[...far,...parallel,...far],openRange:[2,6]}]){
    const joined=[...data.roads,other];
    townStreets(joined,village,low,origin).applyToRoads(joined);
    assert.equal(joined.find(r=>r.id===upper.id).openRange,undefined);
  }
}

async function checkSydneyApproach(kit,data,load,village,low,origin){
  const roads=data.roads,raw=[259,241].map(id=>roads.find(r=>r.id===id));
  const start=sydneyCorner(roads,village).updated;
  const pair=[start,raw[1]],drawn=raw.slice(),saved=structuredClone(raw);
  kit.applyToRoads(drawn);
  assert.deepEqual(raw,saved);
  assert.ok(kit.recreation,'lower Reynolds is separate from the street at the diamond');
  const stripes=kit.surfaces.filter(p=>p.street==='Sydney Road' && p.lift===.029);
  assert.equal(stripes.length,low?42:84);
  assert.equal(kit.signs.filter(s=>s.road==='Sydney Road' && s.kind==='crosswalk').length,8);
  assert.ok(westSydneyMatch(drawn),'recognize the same two roads on a second pass');
  const flipped=pair.map(r=>({...r,pts:[...r.pts].reverse()}));
  const back=flipped.slice();
  townStreets(flipped,village,low,origin).applyToRoads(back);
  const track=CAR_SPEC.track/2,level=low?7:8;
  await checkCourtPavement('data/baked/areas/pointtupper',load('manifest'),kit.streetFinish,
    drawn,null,level,kit.sites,clearance=>{
      // The old three-metre shoulder can survive under the narrowed
      // edge. Exercise both shoulders independently of the tour line.
      assert.ok(clearance(628610.6,5052422.4)>.44);
      assert.ok(clearance(628615.1,5052427.7)>.52);
      assert.ok(clearance(628353.6,5052248.4)>.57);
      assert.ok(clearance(628347.1,5052233.7)>.53);
      assert.ok(clearance(628674.852,5052488.978,true)>.18);
      for(const [i,{name,pts,halfWidth,throughLanes:lanes}] of drawn.entries()){
        assert.deepEqual(pts,pair[i].pts);
        assert.equal(halfWidth,3);
        assert.ok(lanes.length>20 && lanes.every(([s],j)=>!j || s>lanes[j-1][0]));
        const length=lanes.at(-1)[0];
        let start=0;
        for(let j=1;j<pts.length;j++){
          const [x,y]=pts[j-1],u=pts[j][0]-x,v=pts[j][1]-y,len=Math.hypot(u,v);
          for(let k=0;k<=32;k++){
            const m=start+len*k/32,f=laneAt(lanes,m,false),r=laneAt(lanes,m,true);
            assert.ok(Math.abs(f-laneAt(back[i].throughLanes,length-m,true))<.0001);
            assert.ok(Math.abs(r-laneAt(back[i].throughLanes,length-m,false))<.0001);
            for(const d of [0,f-track,f+track,-r-track,-r+track]){
              const x0=x+u*k/32+v*d/len,y0=y+v*k/32-u*d/len;
              assert.ok(clearance(x0,y0,i===0 && m>641)>.38,name+' wheel at '+m+' on level '+level);
            }
          }
          start+=len;
        }
        assert.equal(start,length);
      }
    });
  if(!low)return;
  for(const [i,road] of pair.entries()){
    const pts=structuredClone(road.pts);
    pts[pts.length-3][0]+=.12;
    for(const patch of [{pts},{halfWidth:3.1},{bridge:true},{railway:true},{tags:{railway:'rail'}},
        {openRange:[1,7]},{taper:[3,4]},{washboard:true},{kind:3},{pavement:'worn'},{tourRoute:false},
        {throughLanes:[[0,1.5,1.5]]},{turnLanes:[[0,1.5,1.5]]},{sideJunctions:[]}]){
      const changed=pair.slice();changed[i]={...road,...patch};
      assert.equal(westSydneyMatch(changed),undefined,'changed survey '+JSON.stringify(Object.keys(patch)));
    }
    assert.equal(westSydneyMatch([...pair,road]),undefined);
    assert.equal(westSydneyMatch([...pair,{...road,name:null}]),undefined);
  }
  const main=roads.find(r=>r.id===1530),reverse={...main,pts:[...main.pts].reverse()};
  const ramp=r=>sydneyApron([r],village);
  const corner=f=>f.surface(628668-village[0],village[1]-5052494,0,level);
  assert.ok(corner(ramp(main))?.plainPaint);
  assert.deepEqual(corner(ramp(main)),corner(ramp(reverse)));
  assert.equal(ramp(main).surface(628671-village[0],village[1]-5052501,0,level),null);
  const pts=structuredClone(main.pts);pts[75][0]+=.06;
  for(const patch of [{pts},{kind:2},{taper:[3,4]},{halfWidth:8},{bridge:true},{correction:undefined},
      {pavement:'worn'},{openRange:[1,4]}])assert.equal(ramp({...main,...patch}),undefined);
  assert.equal(sydneyApron([main,reverse],village),undefined);
}

async function checkPaintLine(kit,data,load,village,low,origin){
  const road=data.roads.find(r=>r.id===174),line=[road],raw=structuredClone(road);
  kit.applyToRoads(line);
  const [drawn]=line;
  assert.deepEqual(road,raw);
  assert.deepEqual(drawn.pts.slice(0,2),road.pts.slice(0,2));
  const survey=surveyStreets.find(s=>s.name===road.name);
  const {profile}=survey;
  const length=[0],gap=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  for(let i=1;i<road.pts.length;i++)length.push(length[i-1]+gap(road.pts[i],road.pts[i-1]));
  const changed=(i)=>gap(road.pts[i],drawn.pts[i]);
  assert.ok(changed(6)>2.96 && changed(110)>1.58);
  for(const [i,m] of length.entries()){
    if(!m || (m>=79 && m<=350) || m>=557)assert.equal(changed(i),0,'keep the junctions and turn pockets');
  }
  await checkCourtPavement('data/baked/areas/pointtupper',load('manifest'),kit.streetFinish,
    line,null,low?7:8,kit.sites);
  const reverse=data.roads.map(r=>r===road?{...r,pts:[...r.pts].reverse()}:r);
  const back=[reverse.find(r=>r.id===174)];
  townStreets(reverse,village,low,origin).applyToRoads(back);
  assert.deepEqual(back[0].pts.slice().reverse(),drawn.pts);
  if(!low)return;
  const turns=list=>{
    const graph=buildTourGraph(list.map(r=>({...r,pts:r.pts.map(([x,y])=>[x-village[0],village[1]-y])})));
    const paintEdges=graph.edges.filter(e=>e.roadId===174);
    return paintEdges.map(e=>{
      const allowed=(a,b)=>a.twin!==b.id && Math.cos(b.startHeading-a.endHeading)>=FORWARD_TURN_COS;
      const incoming=graph.edges.filter(p=>p.to===e.from && allowed(p,e)).map(p=>p.id);
      const outgoing=graph.nodes[e.to].outEdges.filter(i=>allowed(e,graph.edges[i]));
      return [e.from,e.to,e.inCycle,e.pts[0],e.pts.at(-1),incoming,outgoing];
    });
  };
  const before=turns(data.roads);
  assert.ok(before.length>4);
  assert.deepEqual(turns(data.roads.map(r=>r===road?drawn:r)),before,'same connections at both ends and side roads');
  for(const patch of [{bridge:true},{railway:'rail'},{tags:{railway:true}},{kind:3},{halfWidth:3.1},
       {taper:[0,10]},{openRange:[1,301]},{correction:'width'},{pavement:'gravel'},{washboard:true},
       {pts:road.pts.map(([x,y],i)=>i===91?[x+.21,y]:[x,y])}]){
    const drift={...road,...patch};
    assert.equal(paintPath([drift],drift,length,profile),undefined);
  }
  assert.equal(paintPath([road,road],road,length,profile),undefined);
  const spur={id:1887,kind:2,halfWidth:3,pts:[[629215.686,5052417.67],[629199.719,5052389.938]]};
  assert.equal(paintPath(data.roads.concat(spur),road,length,profile),undefined,'a spur across the old shoulder');
  assert.equal(paintPath(data.roads.concat({...spur,pts:spur.pts.slice().reverse()}),road,length,profile),undefined);
  for(const pts of [[],[[625000,5052525]],[[625000,5052525],[625025,5052550]]]){
    const alternate={...spur,pts,tourRoute:{pts:spur.pts}};
    assert.equal(paintPath(data.roads.concat(alternate),road,length,profile),undefined,'honour alternate routes');
  }
  for(const i of [7,108,129]){
    const [x,y]=drawn.pts[i];
    const extra={id:1888,pts:[[x,y],[x+3,y+16]]};
    assert.equal(paintPath(data.roads.concat(extra),road,length,profile),undefined,'new junction on the bend');
  }
}

const ridgeHydrants=[[628172.52,5053483.07],[628280.36,5053611.21],[628556.55,5053779.36],[628060.27,5053217.63]];
async function checkPineRidge(kit,data,load,village,low,origin){
  const ids=[177,178,176,28,1,131];
  const list=ids.map(id=>data.roads.find(r=>r.id===id));
  const prior=structuredClone(list),drawn=list.slice();
  kit.applyToRoads(drawn);
  assert.deepEqual(list,prior,'preserve the source field');
  assert.ok(drawn.slice(0,3).every(r=>r.kind===2 && r.halfWidth>3.72));
  assert.deepEqual(drawn[0].pts.at(-1),drawn[1].pts[0]);
  assert.deepEqual(drawn[1].pts.at(-1),drawn[2].pts[0]);
  const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  assert.ok(gap(drawn[0].pts[16],list[0].pts[16])>5.5);
  assert.ok(gap(drawn[3].pts[0],[628195.42,5053553.15])<.2);
  assert.ok(gap(drawn[4].pts[0],[628350.97,5053634.79])<.2);
  for(const i of [3,4]){
    assert.ok(gap(list[i].pts[0],drawn[i].pts[0])>(i===3?18:43));
    assert.deepEqual(drawn[i].pts.slice(-20),prior[i].pts.slice(-20));
  }
  const signs=kit.signs.filter(s=>ids.some((_,i)=>s.road===list[i].name));
  const post=signs.find(s=>s.road==='Artie Reynolds Road' && s.kind==='regulatory');
  assert.deepEqual([post.text,post.colour],['NO\nEXIT','yellow']);
  const track=data.roads.find(r=>r.id===610);
  assert.ok(track && track.kind===4);
  const diamonds=scene=>scene.lamps.filter(p=>p.kind==='diamond');
  const fresh=diamonds(kit);
  assert.equal(fresh.length,6);
  const rows=[[254.18,254.11],[283.6,247.61],[307.21,261.27],[314.23,290.23],[279.32,329.24],[233.82,304.28]];
  for(const [i,[e,n]] of rows.entries()){
    const p=fresh[i];
    assert.ok(gap([p.east,p.north],[628000+e,5053000+n])<.01);
    for(let j=1;j<track.pts.length;j++){
      const [x,y]=track.pts[j-1],[u,v]=track.pts[j],a=u-x,b=v-y;
      const k=Math.max(0,Math.min(1,((p.east-x)*a+(p.north-y)*b)/(a*a+b*b)));
      assert.ok(Math.hypot(p.east-x-a*k,p.north-y-b*k)>track.halfWidth+1.34,'truck clears floodlight');
    }
    // A terrain return at a pole is not another spruce.
    const x=p.east-origin[0],z=origin[1]-p.north;
    const a=Math.floor(x/256),b=Math.floor(z/256);
    const hit=new DataView(new ArrayBuffer(8));
    hit.setUint16(0,(x-a*256)*256,true);
    hit.setUint16(2,(z-b*256)*256,true);
    hit.setUint32(4,0x1f0c213e,true);
    const tile=kit.addTrees(a+'_'+b,hit);
    for(let j=0;j<tile.byteLength;j+=8){
      assert.ok(Math.hypot(x-a*256-tile.getUint16(j,true)/256,
        z-b*256-tile.getUint16(j+2,true)/256)>1.31);
    }
  }
  for(const night of [true,false]){
    const sets=StreetLanterns.clusters(fresh,village,{heightAt:()=>11},night,low);
    for(const set of sets){
      set.update(set.lamps[0]);
      assert.ok(set.group.visible && set.group.children.length===(night ? 2 : 1));
      for(const [i,pole]of set.lamps.entries()){
        assert.equal(pole.y,11);
        assert.ok(pole.postHeight>15 && pole.postHeight<17);
        const heights=()=>set.batches.map(batch=>{
          let h=-Infinity;
          for(let j=batch.ranges[i];j<batch.ranges[i+1];j++)h=Math.max(h,batch.position.getY(j));
          return h-11;
        });
        const tops=heights();
        for(const h of tops)assert.ok(Math.abs(h-pole.postHeight)<.38);
        set.tip(i,{dx:1,dz:0,angle:1.42});
        assert.ok(heights().every(h=>h<4));
        set.tip(i);
        assert.deepEqual(heights(),tops);
      }
      set.dispose();
    }
  }
  if(low){
    const lane=[[628260,5053247.6],[628313,5053247.6]];
    const off=[[628260,5053225],[628313,5053225]];
    for(const [pts,tour] of [[lane,off],[off,lane]]){
      const road={...track,id:-45,pts,tourRoute:{pts:tour}};
      const moved=townStreets(list.concat(road),village,low,origin);
      assert.equal(diamonds(moved).length,5);
      assert.ok(!diamonds(moved).some(l=>l.east===fresh[1].east));
    }
    const wall={x:fresh[1].east,y:fresh[1].north,length:4,width:3,axisDeg:70,id:5893};
    const cover=townStreets(list,village,low,origin,[wall]);
    assert.equal(diamonds(cover).length,5);
  }
  const {TRUCK_SPEC}=await import('../web/src/truck.ts');
  const diamond=kit.diamond;
  assert.ok(diamond && !diamond.group.visible);
  const near=new THREE.Vector3(628174-village[0],0,village[1]-5053281);
  const far=new THREE.Vector3(near.x+680,0,near.z);
  const move=(e,n,bearing,spec=CAR_SPEC)=>{
    const car={x:e-village[0],z:village[1]-n,heading:bearing,speed:2,vx:2,vz:0,spec};
    diamond.resolveSolids(car);
    return Math.hypot(car.x+village[0]-e,village[1]-n-car.z);
  };
  const hit=()=>move(628269,5053324.98,Math.PI/2);
  assert.equal(hit(),0);
  diamond.update(near,{heightAt:()=>null},0);
  assert.ok(!diamond.group.visible);
  const partial={heightAt:x=>x+village[0]>628241 ? null : 3};
  diamond.update(near,partial,600);
  assert.ok(diamond.group.visible && diamond.contacts.length>=2 && diamond.contacts.length<20);
  assert.equal(hit(),0);
  assert.ok(move(628228,5053273,0)>.3);
  const grade={heightAt:(x,z)=>18+.011*x-.02*z};
  diamond.update(near,grade,1200);
  assert.equal(diamond.contacts.length,22);
  for(const [e,n] of [[628240,5053256.87],[628237.69,5053251.1]]){
    assert.ok(move(e,n,1.95)>.3,'contact along the open leaf');
  }
  assert.equal(diamond.group.children.length,2);
  const [rails,mesh]=diamond.group.children;
  const tri=rails.geometry.attributes.position.count/3;
  assert.ok(mesh.visible && tri>900 && tri<3600,'field rails '+tri);
  const start=mesh.geometry.attributes.position;
  assert.ok(start.count>320 && start.array.every(Number.isFinite));
  assert.ok(Math.abs(start.getY(0)-grade.heightAt(start.getX(0),start.getZ(0))-.035)<.003);
  assert.ok(hit()>.3);
  // Keep the opening at the lot big enough for a car and the
  // entire access track clear for a truck with its trailer.
  const centre=[628228.42,5053281.28],heading=Math.atan2(2.56,-1.4);
  for(let i=-4;i<=4;i++)assert.ok(move(centre[0]+i*Math.sin(heading),
    centre[1]+i*Math.cos(heading),heading)<.001);
  for(const q of diamond.contacts)for(const lamp of fresh){
    const dx=lamp.east-village[0]-q.x,dz=village[1]-lamp.north-q.z;
    const a=Math.sin(q.heading),b=Math.cos(q.heading);
    assert.ok(Math.hypot(Math.max(Math.abs(dx*a-dz*b)-q.half,0),Math.abs(dx*b+dz*a))>.53);
  }
  for(let i=16;i<50;i++){
    const [x,y]=track.pts[i-1],[e,n]=track.pts[i];
    const az=Math.atan2(e-x,n-y);
    for(let j=0;j<8;j++)for(const kind of [GT_SPEC,TRUCK_SPEC,TRAILER_SPEC]){
      assert.ok(move(x+j*(e-x)/8,y+j*(n-y)/8,az,kind)<.001,'access track stays open');
    }
  }
  diamond.update(far,grade,1250);
  assert.ok(!diamond.group.visible);
  diamond.update(near,{heightAt:()=>12},1300);
  assert.equal(diamond.contacts.length,22);
  assert.ok(diamond.group.visible && mesh.visible && mesh.geometry.attributes.position!==start);
  assert.ok(Math.abs(mesh.geometry.attributes.position.getY(0)-12.035)<.002);
  for(const o of diamond.group.children){o.geometry.dispose();o.material.map?.dispose();o.material.dispose();}
  if(low){
    const entrance=(r,extra=[],walls=[])=>{
      const group=townStreets(list.concat(r,extra),village,low,origin,walls).diamond;
      if(!group)return 0;
      group.update(near,grade,0);
      const count=group.contacts.length;
      for(const o of group.group.children){o.geometry.dispose();o.material.map?.dispose();o.material.dispose();}
      return count;
    };
    assert.equal(entrance({...track,pts:[...track.pts].reverse()}),22);
    for(const change of [{kind:2},{bridge:true},{openRange:[30,121]},{tags:{railway:'rail'}},
      {railway:true},{washboard:true},{halfWidth:1.8},{tourRoute:{pts:track.pts}},
      {pts:track.pts.map(([e,n],i)=>[e,n+(i===24?.1:0)])}]){
      assert.ok(entrance({...track,...change})<=20,'no gates on a changed or closed track');
    }
    assert.equal(entrance(track,[track]),20);
    assert.equal(entrance(track,[],[{x:628238,y:5053251,id:77,width:1,length:2,axisDeg:105}]),20);
    const spur={kind:4,halfWidth:1,id:876,pts:[[628236,5053246],[628238,5053251]]};
    assert.equal(entrance(track,[spur]),20);
    assert.equal(entrance(track,[{...spur,pts:[],tourRoute:{pts:spur.pts}}]),20);
    const across=[[628235,5053160],[628235,5053510]],clear=[[628440,5053160],[628440,5053510]];
    const rows=[...list,track];
    for(const [pts,tour]of [[across,clear],[clear,across]]){
      const lane={...track,id:9931,pts,tourRoute:{pts:tour}};
      assert.equal(townStreets(rows.concat(lane),village,low,origin).diamond,undefined);
    }
    assert.equal(townStreets(rows,village,low,origin,[{id:33,x:628283,y:5053325,
      length:3,width:4,axisDeg:30}]).diamond,undefined);
  }
  const trailParts=scene=>scene.lots.filter(p=>p.surface===2 && !p.driveway && p.ring.length===4 &&
    p.ring.every(([e,n])=>e>628095 && e<628141 && n>5053326 && n<5053342)).map(p=>p.ring);
  const trail=trailParts(kit);
  const waymarks=kit.surfaces.filter(p=>p.street==='Hemlock Trail fixtures');
  assert.equal(trail.length,11);
  assert.equal(waymarks.length,low ? 45 : 75);
  const roots=[[628118.85,5053315.85],[628114.28,5053327.47]];
  for(const target of roots){
    const posts=kit.walls.filter(w=>gap([w.x+village[0],village[1]-w.z],target)<.01);
    assert.equal(posts.length,1);
    const [wall]=posts;
    const pieces=waymarks.filter(p=>gap(p.levelAt,target)<.001);
    assert.ok(pieces.length>0);
    const along=Math.sin(wall.heading),across=Math.cos(wall.heading);
    for(const s of pieces)for(const [x,n]of s.points){
      const a=x-target[0],b=n-target[1];
      assert.ok(Math.abs(a*along+b*across)<=wall.half+.001 && Math.abs(a*across-b*along)<=wall.halfWidth+.001);
    }
  }
  const lots=kit.lots.filter(l=>l.surface===2);
  for(const [i,points]of trail.entries()){
    const [a,b,c,d]=points;
    const tri=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(r[0]-p[0])*(q[1]-p[1]);
    assert.ok(tri(a,b,c)>.001 && tri(a,c,d)>.001);
    assert.ok(gap(a,b)>2.2);
    assert.ok(kit.lawnAt((a[0]+c[0])/2,(a[1]+c[1])/2));
    if(i)assert.deepEqual(points.slice(0,2),trail[i-1].slice(2,4).reverse());
  }
  assert.ok(inCemetery([628137.99,5053336.03],[...trail[0],trail[0][0]]));
  assert.ok(lots.some(p=>p.driveway && inCemetery([628137.99,5053336.03],[...p.ring,p.ring[0]])));
  assert.ok(lots.some(p=>inCemetery([628127.04,5053338.28],[...p.ring,p.ring[0]])));
  const index=load('paved/index');
  const pathLayer=new Paved(index,'',village,()=>0,kit.lots),masks=new Map();
  const gravel=(e,n)=>{
    const x=Math.floor((e-index.origin[0])/2),z=Math.floor((index.origin[1]-n)/2);
    const name=Math.floor(x/128)+'_'+Math.floor(z/128)+'.r8';
    if(!masks.has(name))masks.set(name,index.tiles.includes(name) ?
      pathLayer.correct(readFileSync(land+'/paved/'+name),name) : pathLayer.local.get(name));
    return masks.get(name)[128*(z%128)+x%128];
  };
  for(const [a,b,c,d]of trail)for(let i=1;i<40;i++){
    const t=i/40;
    const at=k=>((a[k]+b[k])*(1-t)+(c[k]+d[k])*t)*.5;
    if(at(0)>628099)assert.equal(gravel(at(0),at(1)),2,'continuous footpath '+[at(0),at(1)]);
  }
  const localStone=(scene,source=pavedGroundShader(TERRAIN_FRAG))=>{
    const mat={fragmentShader:source};
    scene.streetFinish?.applyGround(mat);
    const s=mat.fragmentShader,lot=s.indexOf('vec2 diamondLot =');
    const at=s.indexOf('vec3 pavedLotGravel(vec2 p) {');
    const a=s.indexOf('float onCrandall ='),b=s.indexOf('float onArtie =');
    const gravel=s.indexOf('if (rkind == 3.0) {');
    const shoulder=s.indexOf('shoulder *= 1.0-lotGravel;');
    assert.equal(shoulder>=0,lot>=0);
    if(shoulder>=0){
      assert.ok(shoulder>s.indexOf('float lotGravel=0.0'));
      assert.ok(shoulder<s.indexOf('albedo = mix(albedo, gravel, shoulder'));
    }
    return [at>=0 && lot>at && lot<s.indexOf('}',at),
      gravel>0 && a>gravel && b>a && b<s.indexOf('}',gravel) && b<s.indexOf('vec3 surface = asphalt;')];
  };
  assert.deepEqual(localStone(kit),[true,true]);
  assert.deepEqual(localStone(kit,TERRAIN_FRAG),[false,true]);
  const {artTags:style}=await import('../web/src/art-tags.ts');
  const previous=style.on;
  try{
    style.on=true;
    assert.deepEqual(localStone(kit),[false,false]);
  }finally{style.on=previous;}
  assert.equal(gravel(628193,5053284),2);
  pathLayer.texture.dispose();
  const packed=(field,source=pavedGroundShader(TERRAIN_FRAG))=>{
    const mat={fragmentShader:source};
    field.applyGround(mat);
    const fragment=mat.fragmentShader;
    const off=fragment.indexOf('vec2 pathOffset =');
    const start=fragment.indexOf('vec3 pavedLotGravel(vec2 p) {');
    return start>=0 && off>start && off<fragment.indexOf('}',start) &&
      fragment.indexOf('smoothstep(1.0,12.0,pathOffset.x)',off)>off;
  };
  assert.ok(packed(kit.streetFinish));
  assert.ok(!packed(kit.streetFinish,TERRAIN_FRAG));
  const bare=townStreets(list,village,low,origin);
  assert.deepEqual(trailParts(bare),trail);
  const {ridgeBrush}=await import('../web/src/hawkesbury-understory.ts');
  const clumps=[];
  ridgeBrush(clumps,village);
  const spot=t=>[t.x,t.z].join(','),keyed=new Set(clumps.map(spot));
  const woodEdge=scene=>scene.planting.filter(t=>keyed.has(spot(t)));
  assert.equal(keyed.size,1094);
  const young=clumps.filter(t=>t.kind===1);
  assert.equal(young.length,1);
  assert.ok(young[0].height<2.5 && gap([young[0].x+village[0],village[1]-young[0].z],[628172.49,5053295.3])<.01);
  assert.ok(!clumps.some(t=>gap([t.x+village[0],village[1]-t.z],[628161.7,5053281.6])<1.3),
    'open verge in front of the park board');
  assert.equal(clumps.length,keyed.size);
  assert.deepEqual(woodEdge(kit),clumps);
  assert.deepEqual(woodEdge(bare),clumps);
  assert.equal(clumps.filter(t=>t.kind===0).length,188);
  const hill=clumps.filter(t=>t.x+village[0]>628161 && t.x+village[0]<628310 &&
    village[1]-t.z<5053244 && village[1]-t.z>5053200);
  assert.ok(hill.length>120 && hill.some(t=>t.kind===0 && t.height>9));
  // Check both sides of the field, including the bend past the lamps.
  for(const tree of clumps){
    const p=[tree.x+village[0],village[1]-tree.z];
    if(p[0]<628161 || p[0]>628360 || p[1]>5053354 || p[1]<5053190)continue;
    for(const l of fresh)assert.ok(gap(p,[l.east,l.north])>tree.radius+.55);
    for(let i=1;i<track.pts.length;i++){
      const a=track.pts[i-1],b=track.pts[i];
      const x=b[0]-a[0],y=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y || 1)));
      assert.ok(gap(p,[a[0]+x*t,a[1]+y*t])>tree.radius+track.halfWidth+.4,'open track');
    }
  }
  for(const p of clumps){
    const pos=[p.x+village[0],village[1]-p.z];
    assert.ok(p.yard && (p===young[0] || (p.kind===0 || p.kind===4) && p.height>1.3 && p.radius>1));
    assert.ok(!kit.streetFinish.excludesTree(...pos));
    for(const target of roots)assert.ok(gap(pos,target)>p.radius+.2);
    for(const s of signs)assert.ok(gap(pos,s.at)>p.radius+.2);
    for(const ring of trail)assert.ok(!inCemetery(pos,[...ring,ring[0]]));
  }
  if(low){
    // A new building or spur takes priority over its affected trees.
    const tree=clumps.find(t=>t.kind===4 && t.height>3);
    const x=tree.x+village[0],y=village[1]-tree.z;
    const cut=[[x-3,y],[x+3,y]],away=[[x-3,y+9],[x+3,y+9]];
    const wing={id:7373,x,y,axisDeg:32,length:5,width:4};
    const road={id:8268,name:'New lane',kind:2,pts:cut,halfWidth:2.4};
    for(const trial of [townStreets(list,village,low,origin,[wing]),
       townStreets([...list,road],village,low,origin),
       townStreets([...list,{...road,pts:away,tourRoute:{pts:cut}}],village,low,origin)]){
      const remaining=woodEdge(trial);
      assert.ok(remaining.length>0 && !remaining.some(p=>spot(p)===spot(tree)));
    }
  }
  if(low){
    const crossing=[[628118.85,5053260],[628118.85,5053360]];
    const other=[[628085,5053260],[628085,5053360]];
    const spur={id:3120,kind:2,halfWidth:2.8,name:'Spur'};
    for(const [pts,detour]of [[crossing,other],[other,crossing]]){
      const cut=townStreets([...list,{...spur,pts,tourRoute:{pts:detour}}],village,low,origin);
      assert.ok(!packed(cut.streetFinish));
      assert.ok(!trailParts(cut).length && !cut.surfaces.some(p=>p.street==='Hemlock Trail fixtures'));
      assert.ok(!cut.walls.some(w=>roots.some(q=>gap([w.x+village[0],village[1]-w.z],q)<.01)));
      assert.ok(!cut.lawnAt(...roots[0]),'no clearing for a new road or tour');
    }
    const away=townStreets([...list,{...spur,pts:other,tourRoute:false}],village,low,origin);
    assert.deepEqual(trailParts(away),trail);
  }
  // A stale return and the former planted row next to the parking
  // area would hide the counter. Check both kinds of tree records.
  {
    const e=628165,n=5053295,x=e-origin[0],z=origin[1]-n;
    const i=Math.floor(x/256),j=Math.floor(z/256);
    const data=new DataView(new ArrayBuffer(8));
    data.setUint16(0,(x-256*i)*256,true);
    data.setUint16(2,(z-256*j)*256,true);
    const result=kit.addTrees(i+'_'+j,data);
    for(let q=0;q<result.byteLength;q+=8){
      const a=origin[0]+256*i+result.getUint16(q,true)/256;
      const b=origin[1]-256*j-result.getUint16(q+2,true)/256;
      assert.ok(a<628162 || a>628180 || b<5053293 || b>5053314);
    }
  }
  // The seat straddles two 2 m cells. A tree in either cell must
  // disappear. A third, clear of both the post and bench, stays.
  const samples=[[628118.85,5053315.85],[628118.57,5053316.26],[628112,5053318]];
  const ti=Math.floor((samples[0][0]-origin[0])/256),tj=Math.floor((origin[1]-samples[0][1])/256);
  const records=new DataView(new ArrayBuffer(samples.length*8));
  for(const [i,[x,y]]of samples.entries()){
    records.setUint16(i*8,(x-origin[0]-ti*256)*256,true);
    records.setUint16(i*8+2,(origin[1]-y-tj*256)*256,true);
    records.setUint32(i*8+4,0x09872d24+i,true);
  }
  const retained=kit.addTrees(ti+'_'+tj,records);
  assert.ok(retained.byteLength>=8);
  assert.equal(retained.getUint32(4,true),0x09872d26,'only the tree beyond the seat survives');
  const timber=signs.filter(s=>s.parkBoard);
  assert.deepEqual(timber.map(s=>s.parkBoard),['baseball','trail']);
  assert.deepEqual(timber.map(s=>s.at),[[628160.83,5053284.34],[628127.04,5053338.28]]);
  const local=drawn.map(r=>({...r,pts:r.pts.map(([e,n])=>[e-village[0],village[1]-n])}));
  const park=resolveObservedSigns(local,village,true,timber);
  assert.equal(park.length,2);
  for(const p of park)assert.ok(p.frame && Math.hypot(p.x-p.cx,p.z-p.cz)>9);
  assert.equal(resolveObservedSigns(local,village,false,timber).length,0);
  const warning=signs.filter(s=>s.road==='Crandall Road' && s.symbol==='pavement-ends');
  assert.equal(warning.length,1);
  assert.equal(warning[0].plaque,'DRIVE\nSLOWLY\nWE LOVE OUR\nCHILDREN');
  assert.equal(warning[0].bearing,318);
  for(const target of [[628364.85,5053630.03],[628394.53,5053646.69],[628451.08,5053693.12],
      [628502.26,5053735.69],[628532.17,5053760.23],[628553.57,5053776.73]]) {
    const lights=kit.lamps.filter(p=>p.kind==='straight' && gap([p.east,p.north],target)<.16);
    assert.equal(lights.length,1,'ridge light '+target);
    const {east,north}=lights[0];
    assert.ok(!kit.lots.some(q=>q.surface && inCemetery([east,north],[...q.ring,q.ring[0]])));
  }
  const fittings=kit.surfaces.filter(p=>p.street==='MacQuarrie hydrant marker');
  assert.ok(fittings.length===8 && fittings.every(p=>p.points.every(q=>gap(q,[628060.11,5053217.45])<.05)));
  const stops=signs.filter(s=>s.kind==='stop');
  assert.equal(stops.filter(p=>p.plaque==='2-WAY').length,2);
  assert.equal(stops.filter(p=>p.plaque==='4-WAY').length,2);
  assert.equal(stops.filter(p=>p.plaque==='4 WAY').length,1);
  assert.deepEqual(stops.find(p=>p.road==='Artie Reynolds Road').streetBlades,[['ARTIE REYNOLDS RD',165]]);
  const fitted=drawn.slice();
  kit.applyToRoads(fitted);
  assert.deepEqual(fitted,drawn,'refitting does not add more guardrails');
  const through=[...drawn.slice(0,3),drawn[5]];
  for(const point of ridgeHydrants){
    assert.ok(kit.surfaces.some(s=>s.street.endsWith(' hydrant') && gap(point,s.levelAt)<.01));
    assert.ok(!kit.lots.some(q=>q.surface && inCemetery(point,[...q.ring,q.ring[0]])),'outside the walk');
  }
  // Check both a stale return under the lamp and the generated
  // trees on Crandall. Both pass through the normal tile filter.
  for(const [e,n,r,stale] of [[628365,5053630,.6,true],[...warning[0].at,2.5,false]]){
    const x=e-origin[0],z=origin[1]-n,i=Math.floor(x/256),j=Math.floor(z/256);
    const sample=new DataView(new ArrayBuffer(stale?16:0));
    if(sample.byteLength){
      sample.setUint16(0,(x-256*i)*256,true);
      sample.setUint16(2,(z-256*j)*256,true);
      sample.setUint16(8,(628384-origin[0]-256*i)*256,true);
      sample.setUint16(10,(origin[1]-5053607-256*j)*256,true);
      sample.setUint32(12,0x08930713,true);
    }
    const view=kit.addTrees(i+'_'+j,sample);
    assert.ok(view.byteLength>0);
    if(stale)assert.equal(view.getUint32(4,true),0x08930713,'keep the tree beyond the lamp');
    for(let q=0;q<view.byteLength;q+=8){
      const dx=i*256+view.getUint16(q,true)/256-x,dz=j*256+view.getUint16(q+2,true)/256-z;
      assert.ok(Math.hypot(dx,dz)>r,'keep the lamp and marker clear');
      if(!stale){
        // From the intersection and from the uphill side, keep the
        // first trees clear of the line to the pavement warning.
        for(const [x,y] of [[628199.35,5053554.5],[628205.75,5053562]]){
          const u=x-e,v=n-y,t=Math.min(1,Math.max(0,(dx*u+dz*v)/(u*u+v*v)));
          assert.ok(Math.hypot(dx-u*t,dz-v*t)>1.12,'open view of the warning');
        }
      }
    }
  }
  await checkCourtPavement(land,load('manifest'),kit.streetFinish,through,null,low?7:8,kit.sites);
  for(const p of drawn.slice(3,5)){
    const end=p.id===1 ? 10 : 13,seal=p.id===1 ? 23.94 : 31.94;
    await checkCourtPavement(land,load('manifest'),kit.streetFinish,[{...p,pts:p.pts.slice(0,end)}],
      null,low?7:8,kit.sites,(clearance,ground)=>{
        if(p.id===1)assert.ok(clearance(...post.at)<-.55,'No Exit stays beyond the road edge');
        if(p.id===28){
          const shoulder=ground(...warning[0].at);
          assert.ok((shoulder.kind===2 || shoulder.kind===3) && shoulder.roadDist-shoulder.halfWidth>.45,
            'end-of-pavement marker beyond the shoulder');
          const bars=kit.surfaces.filter(row=>row.street==='Pine Ridge Drive' && row.station>385.26 &&
            row.station<388.76 && row.lift===0 && row.tint?.[0]===.94);
          assert.equal(bars.length,low?1:2);
          for(const bar of bars)for(const corner of bar.points)
            assert.ok(clearance(...corner)>.13,'Crandall stop bar inside road');
          const drive=kit.lots.find(q=>q.driveway && gap(q.ring[2],[628138.755,5053555.337])<.02);
          assert.ok(drive && gap(drive.ring[3],[628140.12,5053551.97])<.02);
          const [a,b]=drive.ring;
          for(let j=0;j<=24;j++)assert.ok(clearance(a[0]+(b[0]-a[0])*j/24,a[1]+(b[1]-a[1])*j/24)>.7,
            'the whole driveway mouth reaches pavement');
          assert.ok(kit.driveways.some(q=>drive.ring.every(([x,y],i)=>
            gap(q[i],[x-village[0],village[1]-y])<.001)),'keep the full path clear of yard props');
        }
        // Check both sides of the change to gravel, including the
        // full 2 m texel where the material changes.
        let along=0;
        for(let i=1;i<end;i++){
          const [x,y]=p.pts[i-1],u=p.pts[i][0]-x,v=p.pts[i][1]-y,len=Math.hypot(u,v);
          for(let j=0;j<=20;j++)for(const d of [-2.14,0,2.14]){
            const q=ground(x+u*j/20+v*d/len,y+v*j/20-u*d/len),s=along+len*j/20;
            assert.ok(q.kind===2 || q.kind===3);
            assert.ok(q.halfWidth-q.roadDist>.45,'tyres inside the approach');
            if(Math.abs(s-seal)>1.6)assert.equal(q.kind,s<seal?2:3,p.name+' approach at '+s);
          }
          along+=len;
        }
        assert.ok(along>seal+6);
      });
  }
  const original=RoadPaint.forArea([list[0]],'pointtupper',village,low,'today');
  assert.ok(original?.group.children.length);
  original.dispose();
  assert.equal(RoadPaint.forArea([list[0]],'pointtupper',village,low,'today',[],undefined,undefined,kit.replacedLines),null);
  if(!low)return;
  const reversed=list.map(r=>({...r,pts:[...r.pts].reverse()}));
  const backward=townStreets(reversed,village,low,origin);
  const back=reversed.slice();
  backward.applyToRoads(back);
  for(const [i,r]of back.entries())assert.deepEqual(r.pts.slice().reverse(),drawn[i].pts);
  for(const trial of [
    list.map(r=>r.id!==131?r:{...r,pts:r.pts.map(([x,y],i)=>[x+(i===15?7:0),y])}),
    list.filter(r=>r.id!==28),list.concat({...list[0],name:'Other'}),
    list.concat({id:1835,kind:2,name:'Spur',halfWidth:3,pts:[[628347,5053685],[628347,5053589]]}),
    ...[1,28,177,178,176,131].map(id=>list.map(r=>r.id!==id?r:{...r,washboard:true})),
    list.map(r=>r.id!==1?r:{...r,pts:r.pts.map(([x,y],i)=>[x,y+(i===15?.43:0)])}),
  ]){
    const old=townStreets(trial,village,low,origin);
    assert.equal(old.replacedLines.size,0,'keep the earlier overlay on an unmatched junction');
    assert.equal(old.diamond,undefined);
    assert.equal(trailParts(old).length,0);
    assert.equal(woodEdge(old).length,0);
    assert.deepEqual(localStone(old),[false,false]);
    assert.ok(!old.signs.some(s=>s.parkBoard || s.road==='Artie Reynolds Road' ||
      s.road==='Crandall Road' && s.symbol==='pavement-ends'));
    assert.ok(!old.surfaces.some(s=>['Pine Ridge Drive hydrant','MacQuarrie Drive hydrant',
      'MacQuarrie hydrant marker'].includes(s.street)));
  }
}

// The tracks past the Civic Centre drive are the curbed return loop at the
// school and the lanes to its visitor parking. Read them with the tyre query
// on the installed road bytes. Lot paint over a track only changes the picture.
async function checkCivicLanes(kit,data,load,village,low,origin) {
  const ids=[745,815,814,714,851], level=low?7:8;
  const source=ids.map(id=>data.roads.find(r=>r.id===id)), before=JSON.stringify(source);
  const drawn=source.slice();
  kit.applyToRoads(drawn);
  assert.equal(JSON.stringify(source),before,'keep the original traces for the land pass');
  for(const [i,r] of drawn.entries()) {
    assert.deepEqual([r.id,r.kind,r.name],[ids[i],4,null],'retain the access class in the route graph');
    assert.deepEqual([r.pts[0],r.pts.at(-1)],[source[i].pts[0],source[i].pts.at(-1)],'keep the joins');
    assert.equal(r.pts.length,source[i].pts.length);
  }
  // Stop short of the dead end, where the last of track 851 is on the lawn.
  const paved=r=>r.id===851 ? r.pts.slice(0,9) : r.pts;
  const wheels=CAR_SPEC.track/2;
  const along=(pts,test)=>{
    for(let j=1;j<pts.length;j++) {
      const [x,y]=pts[j-1],u=pts[j][0]-x,v=pts[j][1]-y,len=Math.hypot(u,v);
      for(let i=0;i<8;i++)for(const d of [-wheels,wheels])test(x+u*i/8+d*v/len,y+v*i/8-d*u/len);
    }
  };
  await checkCourtPavement(land,load('manifest'),kit.streetFinish,source.concat(drawn),null,level,kit.sites,(clearance,surface)=>{
    for(const r of drawn)along(paved(r),(x,y)=>assert.ok(clearance(x,y)>.3,`asphalt under both wheels on ${r.id} at ${[x,y]}`));
    // Outer lane of the loop, where a ring of bare track used to run.
    for(const [x,y] of [[628265,5052839],[628283.4,5052857],[628264,5052876.4]])
      assert.ok(clearance(x,y)>.3,'the asphalt reaches the outside curb at '+[x,y]);
    for(const x of [628190.9,628192.5])assert.ok(clearance(x,5052840.2)>.2,'no bare cap on the track in the near lot');
    const open=(x,y)=>{const s=surface(x,y);return !s.kind || s.roadDist>s.halfWidth+.4;};
    for(const [x,y] of [[628258,5052856],[628270,5052858],[628248,5052856]])assert.ok(open(x,y),'grass island at '+[x,y]);
    for(const [x,y] of [[628210,5052903],[628195.5,5052881],[628192,5052875]])
      assert.ok(open(x,y),'leave the grass beside the lane and the walk unpaved at '+[x,y]);
    assert.equal(surface(628203.9,5052937).kind,4,'leave the dead end past the crossing as a track');
  });
  // The service drive on the east side climbs from Reeves to the rear bays.
  const service=[883,759].map(id=>data.roads.find(r=>r.id===id)),lane=service.slice();
  kit.applyToRoads(lane);
  for(const [i,r] of lane.entries())
    assert.deepEqual([r.id,r.kind,r.name,r.pts[0],r.pts.at(-1)],[service[i].id,4,null,service[i].pts[0],service[i].pts.at(-1)]);
  await checkCourtPavement(land,load('manifest'),kit.streetFinish,service.concat(lane),null,level,kit.sites,clearance=>{
    // Track 883 ends against the wall, beside its lane. Track 759 crosses the
    // edge of Reeves, where the samples of both roads blend. Use the margin
    // the vehicle itself allows there.
    for(const r of lane)along(r.id===883 ? r.pts.slice(0,-1) : r.pts,(x,y)=>assert.ok(clearance(x,y,r.id===759)>(r.id===759 ? -.4 : .3),`asphalt under both wheels on ${r.id} at ${[x,y]}`));
  });
  // No slab of the installed walk is left across the mouth of that drive.
  const pack=JSON.parse(gunzipSync(Buffer.from(load(low?'sidewalks-low':'sidewalks-desktop').payload,'base64')));
  const walk=readWalkPlan(low?restoreSelectedWalk(pack):pack,low);
  const cut=openings=>{const m={plan:walk,replaced:new Set()};Sidewalks.prototype.replaceAlong.call(m,kit.replacedWalks,openings);return m.replaced;};
  const gone=cut(kit.walkOpenings),rest=cut(kit.walkOpenings.slice(0,-1));
  const across=skip=>walk.pieces.filter(({a,b},i)=>!skip.has(i) && Math.hypot(a.inner[0]-628286,a.inner[1]-5052692)<25 &&
    [0,.25,.5,.75,1].some(t=>{
      const x=a.inner[0]+(b.inner[0]-a.inner[0])*t,y=a.inner[1]+(b.inner[1]-a.inner[1])*t;
      const s=kit.streetFinish.surface(x-village[0],village[1]-y);
      return s && s.kind===2 && s.dist<s.half-.6;
    })).length;
  assert.ok(across(rest)>0,'the old walk reaches the wider mouth');
  assert.equal(across(gone),0,'open the walk at the service drive');
  assert.equal([...gone].filter(i=>!rest.has(i)).length,2,'keep the rest of the walk on Reeves');
  // Both layers agree on the island. Its lamp is out of the traffic.
  const index=load('paved/index');
  const layer=(k,x,y)=>{
    let hit=0;
    for(const {surface,ring} of k.lots) {
      let inside=false;
      for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
        const [a,b]=ring[i],[c,d]=ring[j];
        if((b>y)!==(d>y) && x<a+(y-b)*(c-a)/(d-b))inside=!inside;
      }
      if(inside)hit=surface;
    }
    return hit;
  };
  assert.equal(index.version,1);
  for(const [x,y] of [[628258,5052856],[628270,5052858],[628251,5052850]])assert.equal(layer(kit,x,y),0,'no lot over the island');
  assert.equal(layer(kit,628256,5052834.5),0,'the bank below the loop stays grass');
  // Parking beside the visitor lane and behind the Civic Centre.
  const bays=[[628222,5052900],[628220,5052922],[628180,5052905],[628176,5052875],[628187,5052852],
    [628330,5052775],[628336,5052815],[628352,5052833],[628318,5052821]];
  for(const [x,y] of bays)assert.equal(layer(kit,x,y),1,'asphalt parking at '+[x,y]);
  for(const [x,y] of [[628210,5052903],[628192,5052875],[628192.5,5052913.5],[628236.5,5052905],[628325,5052838],[628312.5,5052818.5]])
    assert.equal(layer(kit,x,y),0,'keep the island, walks and banks open at '+[x,y]);
  const post=kit.lamps.filter(l=>l.road===133.4 && Math.hypot(l.east-628258,l.north-5052854)<16);
  assert.equal(post.length,1);
  const near=kit.streetFinish.surface(post[0].east-village[0],village[1]-post[0].north);
  assert.ok(!near || near.dist>near.half+.5,'island lamp clear of the lane');
  // Past the pavement the route keeps to its own track.
  assert.deepEqual(drawn[4].pts.slice(9),source[4].pts.slice(9));
  // A moved or reclassified track leaves all five as they were.
  const fit=roads=>{
    let loop=false;
    const lots=[];
    const lanes=fitLaneways(roads,new StreetField(village),lots,[],[],[],undefined,undefined,undefined,undefined,()=>{loop=true;});
    return {loop,lanes,lots:lots.filter(l=>l.ring.every(([x,y])=>x>628160 && x<628370 && y>5052750 && y<5052940)),fitted:ids.filter(id=>lanes.has(id))};
  };
  const swap=(id,patch)=>data.roads.map(r=>r.id===id?{...r,...patch(r)}:r);
  const whole=fit(data.roads);
  assert.ok(whole.loop);
  assert.deepEqual(whole.fitted,ids);
  const nudge=r=>({pts:r.pts.map(([x,y],i)=>i===r.pts.length-3?[x+.075,y]:[x,y])});
  for(const id of ids)for(const patch of [nudge,()=>({kind:2}),()=>({name:'new'}),()=>({washboard:true})]) {
    const stale=fit(swap(id,patch));
    assert.ok(!stale.loop);
    assert.deepEqual(stale.fitted,[],'stale survey at '+id);
  }
  for(const patch of [nudge,()=>({bridge:true})])assert.deepEqual(fit(swap(862,patch)).fitted,[],'the drive must still lead here');
  assert.equal(whole.lots.length,4);
  assert.equal(fit(swap(814,nudge)).lots.length,1,'no parking without its lane');
  for(const id of [883,759]) {
    const stale=fit(swap(id,nudge));
    assert.deepEqual(stale.fitted,ids,'the two sides of the building are separate');
    assert.ok(!stale.lanes.has(883) && !stale.lanes.has(759));
    assert.equal(stale.lots.length,3);
  }
  const back=fit(data.roads.map(r=>ids.concat(883,759).includes(r.id)?{...r,pts:[...r.pts].reverse()}:r));
  for(const r of drawn.concat(lane)) {
    const lane=back.lanes.get(r.id);
    assert.equal(lane.half,r.halfWidth);
    for(const [j,[x,y]] of [...lane.pts].reverse().entries())
      assert.ok(Math.hypot(x-r.pts[j][0],y-r.pts[j][1])<1e-6,'same lane from either end');
  }
  // Without the lanes the drive still ends in the ring drawn for it.
  if(low) {
    const old=townStreets(swap(745,()=>({washboard:true})),village,low,origin);
    assert.ok(old.lamps.some(l=>l.road===133.4),'the entrance itself still matches');
    assert.equal(layer(old,628256,5052834.5),1,'keep the drawn ring when the loop does not match');
  }
}

async function checkUpperRoads(kit,data,load,village,low,origin) {
  await checkPineRidge(kit,data,load,village,low,origin);
  checkWilson(kit,data,village,low,origin);
  await checkPaintLine(kit,data,load,village,low,origin);
  await checkResidential(kit,data,load,village,low,origin);
  await checkSideStreets(kit,data,load,village,low,origin);
  await checkHenry(kit,data,load,village,low,origin);
  await checkSydneyApproach(kit,data,load,village,low,origin);
  await checkCivicLanes(kit,data,load,village,low,origin);
  const accessIds=[386,758,356,676,281,716,323];
  const access=data.roads.filter(r=>accessIds.includes(r.id));
  assert.ok(access.length===7 && access.every(r=>r.kind===4 && r.halfWidth===1.5));
  const original=JSON.stringify(access);
  const drawn=access.slice();
  kit.applyToRoads(drawn);
  assert.equal(JSON.stringify(access),original,'keep original access traces for the land pass');
  const planned=new Map([[386,3.22],[758,2.14],[356,3.42],[676,2.91],[281,3.1],[716,3.65],[323,3.24]]);
  for(const r of drawn){
    const before=access.find(p=>p.id===r.id);
    assert.equal(r.halfWidth,planned.get(r.id));
    assert.equal(r.kind,4,'retain the access class in the route graph');
    assert.deepEqual([r.pts[0],r.pts.at(-1)],[before.pts[0],before.pts.at(-1)]);
    for(let i=1;i<r.pts.length;i++){
      assert.ok(Math.hypot(r.pts[i][0]-r.pts[i-1][0],r.pts[i][1]-r.pts[i-1][1])>2.4);
    }
  }
  await checkCourtPavement(land,load('manifest'),kit.streetFinish,drawn,null,low?7:8,kit.sites);
  const fit=roads=>{
    const lots=[],paint=[],signs=[],lamps=[];
    const pieces=fitLaneways(roads,new StreetField(village),lots,paint,signs,lamps);
    return {pieces,lots,paint,signs,lamps};
  };
  // Paint Street crosses the commercial lane at a skew. Keep
  // both wires on the grassy plots, including the outer shoulder.
  const poles=load('props').poles,workshop=drawn.find(r=>r.id===281);
  const moves=kit.movePoles(poles);
  for(const [peg,e,n] of [[1,629261.42,5052387.52],[2,629311.83,5052354.15]]){
    const i=poles.findIndex(p=>p.road===174 && p.n===peg);
    const move=moves.find(p=>p.index===i);
    assert.ok(move && Math.hypot(move.to[0]-e,move.to[1]-n)<.075);
    assert.ok(workshop.pts.every(([x,y])=>Math.hypot(x-e,y-n)>19));
  }
  const complete=fit(data.roads);
  assert.equal(complete.pieces.size,14);
  assert.equal(complete.lamps.length,6);
  assert.equal(complete.signs.length,4);
  assert.deepEqual(complete.signs.map(q=>q.unnamedRoad).sort(),[281,323,356,716]);
  assert.equal(complete.paint.length,80);
  const institute=complete.signs.find(q=>q.unnamedRoad===323);
  assert.ok(institute.exact && institute.kind==='guide' && institute.colour==='blue');
  assert.equal(institute.text,'NSCC\nStrait Area Campus\nNautical Institute');
  const [x,y]=institute.at;
  assert.ok(Math.hypot(x-627083.11,y-5053765.95)<.04 && Math.abs(institute.bearing-113)<1);
  assert.ok(kit.lawnAt(x,y),'keep the sign visible on the open bank');
  assert.equal(kit.hedges.filter(s=>Math.hypot(s.x+village[0]-x,village[1]-s.z-y)<3.5).length,9);
  const light=complete.lamps.find(l=>l.road===293.4);
  const edge=kit.streetFinish.surface(light.east-village[0],village[1]-light.north);
  assert.ok(!edge || edge.dist>edge.half+1.5,'lamp inside the verge');
  assert.equal(complete.paint.filter(p=>p.street==='Access road 323').length,20);
  // The near junction still matches when a survey point down Reeves moves.
  // Do not detach the access from the original, narrower highway.
  const changedTrunk=data.roads.map(r=>r.id!==235?r:{...r,
    pts:r.pts.map(([e,n],i)=>[e+(i===249?.075:0),n])});
  const staleCampus=townStreets(changedTrunk,village,low,origin),staleLines=changedTrunk.slice();
  staleCampus.applyToRoads(staleLines);
  assert.equal(staleLines.find(r=>r.id===235).halfWidth,3.6);
  assert.deepEqual(staleLines.find(r=>r.id===323),access.find(r=>r.id===323));
  assert.ok(!staleCampus.signs.some(s=>s.unnamedRoad===323));
  assert.ok(!staleCampus.lamps.some(s=>s.road===293.4));
  assert.ok(!staleCampus.surfaces.some(s=>s.street==='Access road 323'));
  assert.ok(!staleCampus.hedges.some(s=>Math.hypot(s.x+village[0]-x,village[1]-s.z-y)<3.5));
  const plazaStop=complete.signs.find(q=>q.unnamedRoad===716);
  assert.ok(plazaStop.exact && plazaStop.bearing>229 && plazaStop.bearing<232);
  const [e,n]=plazaStop.at;
  const approach=kit.streetFinish.surface(e-village[0],village[1]-n);
  assert.ok(!approach || approach.dist>approach.half+.4,'stop post off the shopping lane');
  const bar=complete.paint.filter(p=>p.street==='Access road 716');
  assert.equal(bar.length,1);
  assert.ok(bar[0].points.every(([x,y])=>(x-629697.61)*.639-(y-5052652.64)*.77<-.5),
    'stop line on the outbound half only');
  assert.equal(new Set(complete.paint.map(p=>p.street)).size,5,'a separate paint group for each lane');
  const nonRail=fit(data.roads.map(r=>({...r,railway:'no'})));
  assert.equal(nonRail.pieces.size,14);
  const flipped=fit(data.roads.map(r=>({...r,pts:[...r.pts].reverse()})));
  assert.equal(flipped.pieces.size,14);
  for(const r of drawn)assert.deepEqual([...flipped.pieces.get(r.id).pts].reverse(),r.pts);
  for(const key of ['paint','signs','lamps','lots'])assert.deepEqual(flipped[key],complete[key]);
  for(const item of access){
    for(const patch of [{name:'new'},{bridge:true},{kind:2},{washboard:true},{halfWidth:1.9},
        {pavement:'gravel'},{correction:'width:access'},{taper:[1,2]},
        {openRange:[0,12]},{railway:'rail'},{tags:{railway:true}},
        {pts:item.pts.map(([x,y],i)=>i===12?[x+.075,y]:[x,y])}]){
      const updated=data.roads.map(r=>r===item?{...r,...patch}:r);
      assert.ok(!fit(updated).pieces.has(item.id),'stale access '+item.id);
    }
    for(const variant of [{},{kind:3},{washboard:true},{bridge:true}]){
      const duplicate={...item,...variant,id:9009,pts:[...item.pts].reverse()};
      assert.ok(!fit(data.roads.concat([duplicate])).pieces.has(item.id));
    }
    assert.ok(!fit(data.roads.concat([{...item,name:'other'}])).pieces.has(item.id));
  }
  for(const [id,omit] of [[129,[386,758]],[130,[386,758]],[132,[386,758]],[261,[356,676]],[174,[281]],[124,[716]],[235,[323]],[38,[323]]]){
    const source=data.roads.find(p=>p.id===id);
    for(const altered of [data.roads.filter(p=>p.id!==id),data.roads.concat([{...source,id:9009,bridge:true}]),
        ...[{correction:'width:access'},{openRange:[0,12]},{railway:true},{tags:{railway:'rail'}}].map(patch=>
          data.roads.map(p=>p===source?{...p,...patch}:p))]){
      const stale=fit(altered);
      for(const key of omit)assert.ok(!stale.pieces.has(key));
      if(omit.includes(323)){
        assert.ok(!stale.signs.some(p=>p.unnamedRoad===323));
        assert.ok(!stale.lamps.some(p=>p.road===293.4));
        assert.ok(!stale.paint.some(p=>p.street==='Access road 323'));
      }
    }
  }
  const lined=data.roads.slice();kit.applyToRoads(lined);
  const street=id=>lined.find(r=>r.id===id);
  const hill=street(19), west=street(96), end=roadLength(west);
  assert.ok(kit.signs.find(s=>s.road===hill.name && s.symbol==='school-bus-ahead' && s.plaque==='100 m'));
  assert.ok(kit.signs.find(s=>s.road===hill.name && s.kind==='stop'));
  assert.ok(kit.signs.find(s=>s.road===hill.name && s.text==='Hill Top →'));
  assert.equal(railOffset(hill,-1),-5.69);
  assert.ok(roadLength(hill)>1300);
  assert.equal(railOffset(west,1,811),west.halfWidth+1.2);
  assert.ok(railOffset(west,1,1840)>9.4);
  const drive=(lines,reverse)=>{
    const ground=()=>3, heightAt=low ? ground : (x,z)=>85+.032*x+.023*z;
    const net=new Roads({...data,roads:lines},village,{heightAt,cartRoads:false,exag:1,low,
      manifest:{village},seaLevel:-500,dataRevision:1,surfaceAt:(x,z)=>({level:8,ground:heightAt(x,z)})});
    const r=net.roads.find(v=>v.id===96),town=net.roads.find(v=>v.id===235);
    const access=railAccess(net,ground,village);
    const spans=planRails(r,ground,access);
    assert.ok(spans.length>200 && spans.every(p=>p.side===(reverse?-1:1)));
    assert.ok(reverse ? spans[0].a.along===0 : Math.abs(spans.at(-1).b.along-end)<.01);
    const join=railPoint(r,reverse?0:end,railOffset(r,reverse?-1:1,reverse?0:end));
    const next=planRails(town,ground,access).some(p=>[p.a,p.b].some(q=>Math.hypot(join.x-q.x,join.z-q.z)<.001));
    assert.ok(next,'water side guardrail meets Reeves');
    // Build the beams as well. An ordinary terminal would still bend
    // down to the soil at the joint, or step at a sloping shoulder.
    const rails=net.guardrails;
    for(let i=0;i<1000;i++){
      rails.update(join);
      if(!rails.audit.pending)break;
    }
    assert.equal(rails.audit.pending,0);
    const heights=[];
    for(const chunk of rails.chunks) for(const beam of chunk.built??[]) {
      for(const [x,z,y,fall] of [[beam.ax,beam.az,beam.ya,beam.startFall],[beam.bx,beam.bz,beam.yb,beam.endFall]]){
        if(Math.hypot(x-join.x,z-join.z)>.001)continue;
        assert.equal(fall,0);
        heights.push(y);
      }
    }
    assert.equal(heights.length,2);
    assert.ok(Math.abs(heights[0]-heights[1])<.0001);
    assert.ok(rails.planning.turnDown(r,reverse ? -1 : 1,reverse ? end-1617 : 1617)>.1);
    for(const mesh of rails.group.children)mesh.geometry.dispose();
    assert.ok(planRails(net.roads.find(v=>v.id===19),ground,access).length>18);
    for(let m=1600;m<2020;m+=2) for (const side of [-1,1]) {
      const s=reverse ? end-m : m;
      const q=railPoint(r,s,side*(laneAt(r.throughLanes,s,side<0)+3.7));
      assert.equal(net.nameAt(q.x,q.z),r.name,'outside lane at '+m);
    }
    const off=railPoint(r,reverse?end-1840:1840,reverse?-12:12);
    assert.notEqual(net.nameAt(off.x,off.z),r.name);
    // A genuine branch at the same position must break the run.
    const first=r.pts[reverse?0:r.pts.length-1];
    const arm={...r,id:-811,name:'Access',pts:[first,[join.x,join.z]],railContinuation:undefined};
    const junction={forEachNearbySegment:(x,z,d,visit)=>visit(arm,0)};
    assert.equal(railAccess(junction,ground)(r,join),true);
  };
  drive(lined,false);
  // Each direction keeps its own lane across the name change.
  for(const reverse of [false,true]){
    const near=laneAt(west.throughLanes,end,reverse), next=laneAt(street(235).throughLanes,0,reverse);
    assert.ok(Math.abs(near-next)<.01);
    for(let m=1600;m<end;m+=2){
      const x=laneAt(west.throughLanes,m,reverse)*(reverse?-1:1);
      for(const dx of [-.89,.89,-.89+(reverse?-3.7:3.7),.89+(reverse?-3.7:3.7)]){
        assert.ok(x+dx < west.railEdges.at(m,1)-.6 && x+dx > west.railEdges.at(m,-1)+.6);
      }
    }
  }
  assert.ok(!west.turnLanes && street(91).turnLanes);
  const before=data.roads.filter(r=>[19,96].includes(r.id));
  const flip=data.roads.map(r=>[19,96,235].includes(r.id) ? {...r,pts:[...r.pts].reverse()} : r);
  townStreets(flip,village,low,origin).applyToRoads(flip);
  const back=flip.find(r=>r.id===96);
  drive(flip,true);
  const bend=data.roads.map(r=>r.id!==235 ? r : {
    ...r,pts:r.pts.map(([x,y],i)=>[x+(i===1 ? .45 : 0),y]),
  });
  townStreets(bend,village,low,origin).applyToRoads(bend);
  assert.equal(bend.find(r=>r.id===96).railContinuation,undefined);
  // Keep the measured terminal inside the flare if the very start of
  // Highway 4 changes length but all the town end vertices stay put.
  const longer=data.roads.map(r=>r.id!==96 ? r : {...r,pts:r.pts.map(([x,y],i)=>
    i===32 ? [x+.23,y+.37] : [x,y])});
  assert.ok(roadLength(longer.find(r=>r.id===96))>end+.01);
  townStreets(longer,village,low,origin).applyToRoads(longer);
  for(const id of [96,235])assert.equal(longer.find(r=>r.id===id).railContinuation,undefined);
  for(const s of [1633,1771,1864,2026]) {
    assert.ok(Math.abs(railOffset(west,1,s)+railOffset(back,-1,end-s))<.001);
    assert.ok(Math.abs(laneAt(west.throughLanes,s,true)-laneAt(back.throughLanes,end-s,false))<.001);
  }
  const stale=before.map(r=>({...r,pts:r.pts.map(([x,y],i)=>i===r.pts.length-1?[x,y+1.3]:[x,y])}));
  const old=townStreets(stale,village,low,origin);
  old.applyToRoads(stale);
  assert.ok(stale.every(r=>!r.guardrailRuns && !r.throughLanes));
  assert.ok(!old.signs.some(q=>q.road===hill.name || q.road===west.name));
  const upper=[30,47,98,101,102,126,127].map(street);
  await checkCourtPavement(land,load('manifest'),kit.streetFinish,upper,null,low ? 7 : 8,kit.sites);
  for(const id of [30,47,98,101,102,126,127]) {
    const r=street(id);
    assert.equal(r.kind,2,r.name);
    assert.ok(r.halfWidth>2.8 && r.halfWidth<3.8);
    for(const [e,n] of r.pts.slice(4,-4)) {
      const s=kit.streetFinish.surface(e-village[0],village[1]-n);
      assert.ok(s && s.kind===2 && s.half-s.dist>1.2,r.name+' centre inside asphalt at '+[e,n]);
    }
  }
  for(const [name,count] of [['Hillcrest Drive',1],['Hilltop Drive',1],['MacKenzie Crt',1],
      ['Davis Drive',1],['Grant Street',2]]) {
    assert.equal(kit.signs.filter(q=>q.road===name && q.kind==='stop').length,count);
  }
  const box=kit.signs.find(q=>q.road==='Hillcrest Drive' && q.text==='NO\nEXIT');
  assert.ok(box?.plaque.includes('DRIVE\nSLOWLY'));
  // The raw boxes are followed by the new targets at restored houses.
  const extra=[[626552.573,5054658.626],[626565.803,5054649.8],[626661.916,5054656.646],
    [626670.364,5054649.194],[626740.894,5054833.633],[626788.787,5054838.918]].map(([x,y])=>({x,y,group:null}));
  const src=Object.freeze([...load('props').mailboxes,...extra].map(b=>Object.freeze(b)));
  const fixed=kit.moveMail(src), shifts=new Map();
  assert.equal(fixed.length,src.length);
  assert.equal(fixed.filter((b,i)=>b!==src[i]).length,40);
  for(const [i,x,y] of [[33,626493.647,5054493.19],[34,626479.336,5054514.912],[35,626449.043,5054559.88]]) {
    assert.ok(Math.hypot(fixed[i].x-x,fixed[i].y-y)<.002);
    assert.equal(old.moveMail([src[i]])[0],src[i]);
  }
  for(let i=0;i<fixed.length;i++) {
    const b=fixed[i], old=src[i];
    assert.deepEqual({...b,x:old.x,y:old.y},old,'retain customer '+i);
    if (b.group!==null) {
      const shift=[b.x-old.x,b.y-old.y].map(m=>m.toFixed(3));
      if(shifts.has(b.group))assert.deepEqual(shift,shifts.get(b.group),'keep one frame');
      shifts.set(b.group,shift);
    }
    if(b===old)continue;
    const s=kit.streetFinish.surface(b.x-village[0],village[1]-b.y);
    assert.ok(!s || s.dist>s.half+.7,'post in a lane '+i);
    assert.ok(!kit.lots.some(l=>inCemetery([b.x,b.y],[...l.ring,l.ring[0]])),'post on a drive '+i);
  }
  assert.equal(kit.moveMail(fixed),fixed);
  assert.equal(kit.moveMail(src,()=>true),src);
  const rack=src.filter(b=>b.group===83);
  assert.equal(rack.length,5);
  assert.notEqual(kit.moveMail(rack),rack);
  for(const stale of [rack.slice(1),[...rack,rack[0]],rack.map((b,i)=>i?b:{...b,x:b.x+.4}),
    rack.map((b,i)=>i?b:{...b,group:null})])assert.equal(kit.moveMail(stale),stale);
  const drift=data.roads.map(r=>r.id===127?{...r,pts:r.pts.slice(1)}:r);
  const ignored=townStreets(drift,village,low,origin);
  assert.equal(ignored.moveMail(rack),rack);
  ignored.applyToRoads(drift);
  assert.equal(drift.find(r=>r.id===127).kind,3);
}

const land = 'data/baked/areas/pointtupper';
if (existsSync(land + '/roads.json')) {
  const load = name => JSON.parse(readFileSync(land + '/' + name + '.json', 'utf8'));
  const { village, origin } = load('manifest'), data = load('roads');
  const terrain = { heightAt: () => 3, cartRoads: false };
  for (const low of [true, false]) {
    const kit = townStreets(data.roads, village, low, origin);
    const hydrants=checkHydrants(kit,village,low);
    // The verge pass only clips tall grass. Keep the wooded entrance,
    // far side of the ditch and all tree records independent of it.
    for (const p of [[627333.88,5053063.04],[627463.86,5052969.12],[627439.68,5052914.35],
        [628503.02,5052139.37],[628875.99,5052290.1],[627667.47,5052599.92],[628828.36,5053725.3],
        [627929.96,5053281.46],[628909.22,5052267.65],[628877.76,5052199.81]]) {
      assert.equal(kit.lawnAt(...p),!low,'short grass at '+p);
    }
    // These four cells used to make a strip of long grass across the Macleod bend.
    for (let n=5052357;n<=5052363;n+=2)
      assert.equal(kit.lawnAt(628821,n),!low,'outside of Macleod bend');
    assert.ok(!kit.lawnAt(628801.47,5053678.55) && !kit.lawnAt(628851.71,5053765.12));
    if (!low) {
      const road=data.roads.find(r=>r.name==='Cameron Crt');
      const cells=list=>{
        const result=new Set();
        mowFrontages(list,(e,n)=>result.add(Math.floor(e/2)+','+Math.floor(n/2)));
        return result;
      };
      const cut=cells([road]);
      assert.ok(cut.size>150);
      assert.deepEqual(cells([{...road,pts:[...road.pts].reverse()}]),cut);
      const changed=road.pts.map(p=>[...p]);
      changed[7][0]+=1;
      for (const list of [[road,road],[{...road,pts:changed}],[{...road,bridge:true}],
          [{...road,kind:3}],[{...road,halfWidth:4}],[{...road,name:'Elsewhere'}]]) {
        assert.equal(cells(list).size,0,'ignore an unverified verge');
      }
    }
    // A verge can be mown independently of retaining or clearing tree roots.
    // The planted trees follow the retained survey records in each tile.
    for (const [e,n,mown,clear] of [
      [627083.11,5053765.95,true,true], // Keep the entrance sign clear.
      [628688.25,5052529.125,false,false],[628708.25,5052529.125,false,true],
      [628742.25,5052579.125,true,true],[628756.25,5052533.125,true,false],
    ]) {
      const x=e-origin[0],z=origin[1]-n,i=Math.floor(x/256),j=Math.floor(z/256);
      const root=new DataView(new ArrayBuffer(24),8,8);
      root.setUint16(0,(x-256*i)*256,true);
      root.setUint16(2,(z-256*j)*256,true);
      root.setUint32(4,0xa1b9b7c2,true);
      assert.equal(kit.lawnAt(e,n),mown);
      const trees=kit.addTrees(i+'_'+j,root);
      assert.equal(trees.byteLength>0 && trees.getUint32(4,true)===0xa1b9b7c2,!clear);
      assert.equal(root.getUint32(4,true),0xa1b9b7c2);
    }
    // A pad replaces the approach where its rim is farther from the
    // car. Check the last painted sample, including the display copy.
    const drawnTone=(east,north)=>{
      const x=east-village[0],z=village[1]-north;
      const bytes=Uint8ClampedArray.of(255,0,0,255);
      for(const site of kit.sites){
        if(x<site.box[0] || x>site.box[2] || z<site.box[1] || z>site.box[3])continue;
        const sample=site.surface(x,z,0,low?7:8);
        if(sample)paintSiteSurface(bytes,0,sample,128,.1,.05);
      }
      return drawnRoadBytes(bytes,undefined,true)[3];
    };
    for(const [e,n,tone] of [
      [627962.91,5053337.91,.067],[627753.31,5053536.44,.128],[627245.95,5053631.86,.09],
      [627039.97,5053902.65,.168],[626957.42,5054815.12,.168],[626664.62,5054654.82,.168],
    ])assert.equal(drawnTone(e,n),Math.round(255*tone),'turning pad at '+[e,n]);
    {
      const lane=data.roads.find(r=>r.name==='Straitview Street');
      const cross=data.roads.find(r=>r.name==='Prince Street');
      const build=list=>townStreets(list,village,low,origin);
      const marker=layer=>layer.signs.filter(p=>p.road===lane.name && p.kind==='stop');
      assert.equal(marker(kit).length,1);
      const stop=marker(kit)[0];
      assert.deepEqual(stop.streetBlades,[['STRAITVIEW ST',148.8],['PRINCE ST',81.8]]);
      assert.equal(stop.backNoExit,true);
      assert.equal(kit.surfaces.filter(p=>p.street==='Straitview Street hydrant').length,2*(low?116:168));
      const positions=kit.movePoles(load('props').poles);
      const local=[lane,cross];
      const fitting=build(local);
      assert.deepEqual(marker(fitting),[stop]);
      assert.deepEqual(marker(build([{...lane,pts:[...lane.pts].reverse()},cross])),[stop]);
      for(const change of [{halfWidth:3.2},{openRange:[0,12]},{startDirection:-1},{washboard:true},{railway:true},
          {pts:lane.pts.map(([e,n],i)=>i===11 ? [e+.45,n] : [e,n])}]){
        const old=build([{...lane,...change},cross]);
        assert.ok(!marker(old).length && !old.surfaces.some(p=>p.street===lane.name));
      }
      assert.equal(marker(build([lane])).length,0);
      assert.deepEqual(marker(build([lane,{...cross,pts:[...cross.pts].reverse()}])),[stop]);
      assert.equal(marker(build([...local,{...cross,name:'Bend'}])).length,0);
      for(const change of [{pts:[cross.pts[64]]},{pavement:'gravel'},{throughLanes:[]},
          {deckSection:{}},{turnLanes:[]},{sideJunctions:[]},{correction:'replaced'},
          {pts:cross.pts.map(([x,y],i)=>i===65 ? [x,y+.25] : [x,y])}]){
        const old=build([lane,{...cross,...change}]);
        assert.equal(marker(old).length,0);
        assert.ok(!old.surfaces.some(p=>p.street===lane.name));
      }
      assert.equal(marker(build([...local,{...lane,id:6969}])).length,0);
      const tail=lane.pts.at(-1),penult=lane.pts.at(-2);
      const az=Math.atan2(tail[0]-penult[0],tail[1]-penult[1]);
      const at=(d,x)=>[tail[0]+d*Math.sin(az)+x*Math.cos(az),tail[1]+d*Math.cos(az)-x*Math.sin(az)];
      const sideDrive=(layer,m,x)=>layer.lots.some(p=>p.driveway && p.surface===1 &&
        inCemetery(at(m-117.77,x),[...p.ring,p.ring[0]]));
      for(let m=2; m<=20; m++)assert.ok(sideDrive(fitting,m,9.05),'reach the end of the corner drive');
      assert.ok(!sideDrive(fitting,16,11.21) && !sideDrive(fitting,22.4,9.05));
      assert.ok(!sideDrive(build([cross]),12,9.05));
      const spread={name:'Service lane',id:6969,pts:[at(5,-12),at(5,15)],kind:2,halfWidth:3};
      assert.ok(!marker(build([...local,spread])).length,'the closed end needs clear ground');
      const updated=local.slice();
      fitting.applyToRoads(updated);
      const hill=updated.find(p=>p.id===lane.id);
      assert.deepEqual(hill.pts.at(-1),tail,'keep the end of the route');
      assert.deepEqual(hill.pts[0],lane.pts[0]);
      fitting.streetFinish.drawCurbs=true;
      const surface=(d,x)=>{
        const [e,n]=at(d,x);
        return fitting.streetFinish.surface(e-village[0],village[1]-n,0,low?7:8);
      };
      for(const x of [-4.16,-1,1,3.51]){
        const p=surface(6.42,x);
        assert.ok(p && p.kind===2 && p.dist<p.half && p.curb,'square paved end');
      }
      assert.equal(surface(11,0),null,'leave the woods beyond the drive');
      const [e,n]=at(.24,-11.6);
      assert.ok(fitting.hedges.some(p=>Math.hypot(p.x+village[0]-e,village[1]-p.z-n)<.6),
        'keep the last low hedge by the square end');
      const poles=load('props').poles;
      const shifts=positions.filter(u=>poles[u.index].road===lane.id);
      assert.equal(shifts.length,2);
      const extra=fitting.addSupports(poles,fitting.movePoles(poles),()=>false).slice(poles.length);
      assert.equal(extra.filter(p=>p.road===lane.id).length,1);
      assert.equal(fitting.surfaces.filter(p=>p.street===lane.name && p.lift===.05).length>15,true);
    }
    {
      const lane=data.roads.find(r=>r.name==='Nova Crt');
      const main=data.roads.find(r=>r.name==='MacSween Street');
      const shape=lines=>townStreets(lines,village,low,origin);
      const select=z=>z.signs.filter(p=>p.road===lane.name);
      const final=select(kit);
      assert.equal(final.length,1);
      const stop=final[0];
      assert.equal(stop.kind,'stop');
      assert.deepEqual(stop.streetBlades,[['NOVA CRT',322.54]]);
      assert.ok(Math.hypot(stop.at[0]-627739.89,stop.at[1]-5052752.71)<.04);
      const direct=shape([lane,main]);
      assert.equal(direct.replacedWalks.size,1);
      assert.deepEqual(select(direct),final);
      assert.ok(!select(shape([lane])).length);
      for(const bad of [{washboard:true},{railway:true},{openRange:[2,18]},{turnLanes:[]},
          {pts:lane.pts.map(([x,y],i)=>i===18 ? [x+.24,y] : [x,y])}])
        assert.ok(!select(shape([{...lane,...bad},main])).length);
      for(const bad of [{deckSection:{}},{pavement:'gravel'},{halfWidth:4},
          {pts:main.pts.map(([x,y],i)=>i===88 ? [x,y+.23] : [x,y])}])
        assert.ok(!select(shape([lane,{...main,...bad}])).length);
      assert.ok(!select(shape([lane,main,{...main,id:8991}])).length);
      const reversed=shape([lane,main].map(r=>({...r,pts:[...r.pts].reverse()})));
      assert.deepEqual(select(reversed),final);
      assert.deepEqual(direct.lots.filter(p=>p.driveway),reversed.lots.filter(p=>p.driveway));
      const end=lane.pts.at(-1),prev=lane.pts.at(-2),a=Math.atan2(end[0]-prev[0],end[1]-prev[1]);
      const at=(m,x)=>[end[0]+m*Math.sin(a)+x*Math.cos(a),end[1]+m*Math.cos(a)-x*Math.sin(a)];
      const stale={...lane,id:9898,name:'Cross road',pts:[at(-4,-19),at(-4,-9)]};
      assert.ok(!select(shape([lane,main,stale])).length);
      for(const layer of [kit,direct,reversed]){
        const surface=(m,x)=>{
          const [e,n]=at(m,x);
          return layer.streetFinish.surface(e-village[0],village[1]-n,0,low?7:8);
        };
        for(const [m,x] of [[-2.57,-10.13],[2.18,2.43],[-12.5,-3.96]]){
          const hit=surface(m,x);
          assert.ok(hit && hit.kind===2 && hit.dist<hit.half,'turning pad at '+[m,x]);
        }
        assert.ok(!surface(6,0),'end the asphalt before the garage');
        const garage=at(9.67,-.61);
        assert.ok(layer.lots.some(p=>p.driveway && p.surface===2 && inCemetery(garage,[...p.ring,p.ring[0]])));
        const poles=load('props').poles;
        const [moved]=layer.movePoles(poles).filter(p=>poles[p.index].road===lane.id);
        assert.ok(Math.hypot(moved.to[0]-627684.19,moved.to[1]-5052819.61)<.04);
        assert.ok(layer.walls.some(q=>q.half===.171 && q.halfWidth===.188 &&
          Math.hypot(q.x+village[0]-Math.sin(q.heading)*.036-627739.36,
            village[1]-q.z-Math.cos(q.heading)*.036-5052750.86)<.04));
      }
    }
    {
      const streets=['Crandall Drive','Grants Crt'];
      const signed=z=>z.signs.filter(p=>streets.includes(p.road));
      const face=signed(kit);
      assert.equal(face.length,5);
      const stops=face.filter(p=>p.kind==='stop');
      assert.deepEqual(stops.map(s=>s.streetBlades.map(([text])=>text)),[
        ['MACSWEEN ST','CRANDALL DR'],['CRANDALL DR'],['CRANDALL DR','GRANTS CRT']]);
      assert.deepEqual(stops.map(s=>s.plaque),[undefined,'4-WAY',undefined]);
      for(const [i,x,y] of [[0,628073.54,5052993.25],[1,628076.16,5053201.69],[2,628035.99,5053169.23]]){
        const {at:[e,n]}=stops[i];
        assert.ok(Math.hypot(e-x,n-y)<.15);
      }
      assert.equal(face.filter(p=>p.symbol==='playground' && p.colour==='yellow').length,2);
      const lamp=kit.lamps.filter(p=>Math.hypot(p.east-628055.05,p.north-5053109.49)<.1);
      assert.equal(lamp.length,1);
      assert.equal(lamp[0].kind,'curved');
      const local=data.roads.filter(r=>[27,48,132,131,177].includes(r.id));
      const shape=(lines,walls=[])=>townStreets(lines,village,low,origin,walls);
      const extra=shape(local);
      assert.deepEqual(signed(extra),face);
      const lanes=local.filter(r=>streets.includes(r.name));
      const copy=[...lanes];
      extra.applyToRoads(copy);
      const court=copy.find(p=>p.name==='Grants Crt');
      const bend=copy.find(p=>p.name==='Crandall Drive');
      assert.deepEqual(bend.pts.at(0),lanes.find(p=>p.id===27).pts.at(0));
      assert.deepEqual(bend.pts.at(-1),lanes.find(p=>p.id===27).pts.at(-1));
      // The court ties into the segment between these two vertices.
      assert.deepEqual(bend.pts.slice(64,66),lanes.find(p=>p.id===27).pts.slice(64,66));
      assert.deepEqual(court.pts[0],lanes.find(p=>p.id===48).pts[0]);
      assert.ok(Math.hypot(court.pts.at(-1)[0]-628065.45,court.pts.at(-1)[1]-5053116.84)<8.5);
      const reversed=local.map(r=>({...r,pts:[...r.pts].reverse()}));
      const opposite=shape(reversed),back=reversed.filter(r=>streets.includes(r.name));
      opposite.applyToRoads(back);
      assert.deepEqual(back.map(r=>[...r.pts].reverse()),copy.map(r=>r.pts));
      assert.deepEqual(signed(opposite),face);
      assert.deepEqual(opposite.driveways,extra.driveways);
      const {bendGardens}=await import('../web/src/hawkesbury-crandall.ts');
      const planned=[];
      bendGardens(planned,village);
      const pegs=new Set(planned.map(t=>[t.x,t.z].join(',')));
      const alongBend=k=>k.planting.filter(p=>pegs.has([p.x,p.z].join(',')));
      assert.deepEqual(alongBend(extra),planned);
      assert.deepEqual(alongBend(opposite),planned);
      const tree=planned.find(p=>p.height>6 && p.kind===1);
      const x=tree.x+village[0],y=village[1]-tree.z;
      const wing={id:7099,x,y,length:6,width:4,axisDeg:27};
      const cut={...local[0],id:9998,name:'New road',pts:[[x-3,y],[x+3,y]]};
      for(const blocked of [shape(local,[wing]),shape(local.concat(cut))]){
        const left=alongBend(blocked);
        assert.ok(left.length>0 && left.every(p=>p.x!==tree.x || p.z!==tree.z));
      }
      for(const lane of local){
        const incomplete=shape(local.filter(r=>r!==lane));
        assert.equal(signed(incomplete).length,0);
        assert.equal(alongBend(incomplete).length,0);
        const altered=change=>local.map(r=>r===lane?{...r,...change}:r);
        for(const bad of [{kind:4},{halfWidth:3.11},{washboard:true},{tags:{railway:'rail'}},
            {openRange:[1,4]},{tourRoute:false},{turnLanes:[]},{bridge:true}]){
          assert.equal(signed(shape(altered(bad))).length,0);
        }
        assert.equal(signed(shape([...local,{...lane,id:9999}])).length,0);
      }
      const [drive]=lanes.filter(r=>r.id===27);
      const changed={...drive,pts:drive.pts.map(([x,y],i)=>i===64 ? [x+.2,y] : [x,y])};
      assert.equal(signed(shape(local.map(r=>r===drive?changed:r))).length,0);
      const annex={id:7007,x:628069,y:5053110,length:8,width:6,axisDeg:135};
      assert.equal(signed(shape(local,[annex])).length,0);
      const branch={...drive,id:7008,name:'New road',pts:[[628062,5053121],[628078,5053110]]};
      assert.equal(signed(shape(local.concat(branch))).length,0);
      for(const level of [7,8])await checkCourtPavement(land,load('manifest'),kit.streetFinish,copy,null,level,kit.sites);
    }
    await checkUpperRoads(kit,data,load,village,low,origin);
    assert.ok(kit.driveways.length>1200);
    assert.deepEqual(kit.lots.filter(q=>q.driveway).map(q=>q.ring.map(([e,n])=>[e-village[0],village[1]-n])),
      kit.driveways,'every fitted drive must be drawn with its surveyed edges');
    for(const [a,b,c,d] of kit.driveways) {
      // Access runs must not cross themselves at an inside bend.
      const side=([x,z],[u,v],[i,j])=>(u-x)*(j-z)-(v-z)*(i-x);
      const cross=(a,b,c,d)=>side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0;
      assert.ok(!cross(a,b,c,d) && !cross(a,d,b,c),'folded driveway at '+a);
    }
    assert.ok(kit.hedges.length>140 && kit.hedges.every(p=>p.kind===4 && p.height>0 && p.radius<1.2));
    for(const p of kit.hedges) {
      const surface=kit.streetFinish.surface(p.x,p.z);
      assert.ok(!surface || surface.dist>surface.half+.4,'keep hedge roots out of the lane');
      const root=[p.x+village[0],village[1]-p.z];
      assert.ok(!kit.lots.some(lot=>inCemetery(root,[...lot.ring,lot.ring[0]])), 'clear hedge roots from drives at '+root);
    }
    const yardGate=kit.gate;
    assert.ok(yardGate && !yardGate.group.visible);
    const nearGate={...yardGate.centre,speed:0};
    const approachYard={...nearGate,z:nearGate.z+17};
    const emptyYard={...nearGate,z:nearGate.z+400};
    yardGate.update(approachYard,approachYard,{heightAt:()=>null},100);
    assert.ok(!yardGate.group.visible);
    const sloping={heightAt:(x,z)=>3+(z-nearGate.z)*.07};
    yardGate.update(approachYard,approachYard,sloping,200);
    assert.ok(yardGate.group.visible);
    const gateParts=yardGate.group.children;
    assert.equal(gateParts.length,3);
    const [,leftGate,rightGate]=gateParts;
    const closed=()=>leftGate.rotation.y===0 && rightGate.rotation.y===0;
    assert.ok(closed());
    const leftHinge=leftGate.position.clone(),rightHinge=rightGate.position.clone();
    assert.ok(Math.abs(leftHinge.y-rightHinge.y)>.05);
    const boardCount=gateParts.reduce((t,q)=>t+q.children[0].geometry.attributes.position.count/3,0);
    assert.ok(boardCount>200 && boardCount<600,'simple gate geometry '+boardCount);
    yardGate.update(nearGate,{...nearGate,speed:20},sloping,260);
    assert.ok(leftGate.rotation.y>1.55 && rightGate.rotation.y< -1.55,'never trap a vehicle');
    assert.ok(leftHinge.equals(leftGate.position) && rightHinge.equals(rightGate.position));
    yardGate.update(nearGate,emptyYard,sloping,1910);
    assert.ok(closed());
    yardGate.traffic=[{active:true,solid:nearGate,speed:6}];
    yardGate.update(approachYard,emptyYard,sloping,1980);
    assert.ok(leftGate.rotation.y>1.55,'traffic has room');
    yardGate.traffic=[];
    yardGate.update(emptyYard,emptyYard,sloping,1990);
    assert.ok(!yardGate.group.visible);
    const trainingRoad=data.roads.find(r=>r.name==='Unity Drive');
    const changedApproach={...trainingRoad,id:-11,name:null,pts:[[629610,5052120],[629615,5052195]]};
    assert.equal(townStreets([trainingRoad,changedApproach],village,low,origin).gate,undefined);
    const backToFront={...trainingRoad,pts:[...trainingRoad.pts].reverse()};
    const reverseGate=townStreets([backToFront],village,low,origin).gate;
    assert.ok(Math.hypot(reverseGate.centre.x-nearGate.x,reverseGate.centre.z-nearGate.z)<.035);
    const slidePast={...nearGate,z:nearGate.z+37,speed:24};
    yardGate.update(slidePast,emptyYard,sloping,6000);
    yardGate.update(slidePast,emptyYard,sloping,7600);
    assert.ok(closed());
    yardGate.update(slidePast,slidePast,sloping,7990);
    assert.ok(leftGate.rotation.y>.01 && leftGate.rotation.y<1.56,'approach opens the leaves progressively');
    yardGate.update(slidePast,{...nearGate,speed:0},sloping,8010);
    assert.ok(leftGate.rotation.y>1.56);
    // A normal braking approach to the last view must give the
    // same closed gate as starting there. Keep it open for a trailer.
    for(let frame=0;frame<=360;frame++) {
      const t=Math.min(frame/60,2);
      const stop={...nearGate,speed:12-6*t,z:nearGate.z+29-12*t+3*t*t};
      yardGate.update(stop,stop,sloping,9000+frame*1000/60);
    }
    assert.ok(closed(),'stopped on the approach');
    const localDriver=[];
    yardGate.others=approach=>{for(const car of localDriver)approach(car,car.speed);};
    localDriver.push(nearGate);
    yardGate.update(approachYard,emptyYard,sloping,15100);
    assert.ok(leftGate.rotation.y>1.56,'Point Tupper driver without ambient traffic');
    localDriver.length=0;
    yardGate.trailer=()=>({...nearGate,vehicle:approachYard});
    yardGate.update(approachYard,approachYard,sloping,17400);
    assert.ok(leftGate.rotation.y>1.56,'trailer axle stays clear');
    yardGate.trailer=()=>null;
    yardGate.update(approachYard,approachYard,sloping,20200);
    assert.ok(closed());
    for(const name of ['Unity Drive','MacIntosh Ave','MacInnis Road']){
      const old=data.roads.find(r=>r.name===name);
      const a=old.pts[0],b=old.pts.at(-1);
      const changed=name==='MacIntosh Ave'?[a,b]:[a,[a[0]-17,a[1]-19],b];
      for(const pts of [changed,[...changed].reverse()]){
        const diverted=data.roads.map(r=>r!==old?r:{...r,pts});
        const partial=townStreets(diverted,village,low,origin);
        assert.ok(partial.signs.every(s=>s.road!==name),'changed land omits measured stops on '+name);
        assert.ok(!partial.replacedWalks.has(old.id));
        if(name==='Unity Drive')assert.equal(partial.gate,undefined);
        const posts=load('props').poles;
        assert.ok(!partial.movePoles(posts).some(move=>posts[move.index].road===old.id),
          'do not push poles into an adjoining road');
      }
    }
    const parkedTruck={...nearGate,z:nearGate.z+3};
    const parkedAxle={...nearGate,z:nearGate.z+12,vehicle:parkedTruck};
    yardGate.trailer=()=>parkedAxle;
    yardGate.update(approachYard,approachYard,sloping,21500);
    yardGate.update(approachYard,approachYard,sloping,25200);
    assert.ok(leftGate.rotation.y>1.56,'parked truck holds the gate while riding the bike');
    parkedTruck.z+=16;
    parkedAxle.z+=16;
    const farBike={...nearGate,z:nearGate.z+100,speed:12};
    yardGate.update(approachYard,farBike,sloping,28500);
    yardGate.update(approachYard,farBike,sloping,29800);
    assert.ok(closed(),'a distant bike cannot give the parked rig its speed');
    const avenue=data.roads.find(r=>r.name==='MacIntosh Ave');
    const crossRoad=data.roads.find(r=>r.name==='MacInnis Road');
    for(const corner of [[629693.22,5052648.42],[629691.7,5052650.64]]) {
      const variant=avenue.pts.with(-2,corner);
      for (const pts of [variant,[...variant].reverse()]) {
        const changed=townStreets([crossRoad,{...avenue,pts}],village,low,origin);
        const poles=load('props').poles;
        assert.ok(!changed.movePoles(poles).some(m=>poles[m.index].road===avenue.id),
          'a changed last heading omits the pole relocation');
        assert.ok(!changed.signs.some(q=>q.road===avenue.name),'omit the offset stop too');
        assert.equal(changed.signs.filter(q=>q.road===crossRoad.name).length,2);
      }
    }
    const reverseAvenue=townStreets([{...avenue,pts:[...avenue.pts].reverse()}],village,low,origin);
    assert.equal(reverseAvenue.signs.filter(q=>q.road===avenue.name).length,2);
    const missingTrade=townStreets(data.roads.filter(r=>r.name!=='Unity Drive'),village,low,origin);
    assert.equal(missingTrade.gate,undefined);
    for(const road of ['MacInnis Road','MacIntosh Ave']){
      assert.equal(kit.signs.filter(q=>q.road===road && q.kind==='stop').length,2);
      const s=data.roads.find(q=>q.name===road);
      const row=s.pts[Math.floor(s.pts.length/2)];
      const mid=kit.streetFinish.surface(row[0]-village[0],village[1]-row[1]);
      assert.ok(mid.half>3.93 && mid.kind===2,'broad industrial street');
    }
    const arrow=kit.signs.find(s=>s.road==='Spruce Street' && s.symbol==='turn-right');
    assert.equal(arrow?.plaque,'DO NOT\nLITTER');
    const tip = [627962.92-village[0],village[1]-5053337.89];
    const atTip = q => q.surface(tip[0],tip[1]-10)?.kind===2 && q.surface(tip[0],tip[1]-16)===null;
    const circle = kit.sites.find(atTip);
    assert.ok(circle);
    const xTip=(circle.box[0]+circle.box[2])/2, zTip=(circle.box[1]+circle.box[3])/2;
    assert.ok(Math.hypot(xTip-tip[0], zTip-tip[1])<.03, 'centre matches the survey within 3 cm');
    const rim = circle.surface(xTip,zTip-11.94);
    assert.ok(Math.abs(rim.dist-rim.half)<1e-6 && rim.dist<11.5, 'the turning circle reaches the curb');
    const landMaterial={fragmentShader:pavedGroundShader(TERRAIN_FRAG)};
    kit.streetFinish.applyGround(landMaterial);
    assert.ok(landMaterial.fragmentShader.includes('sand *= vec3(0.41'));
    const shortened = data.roads.filter(r=>r.name!=='MacQuarrie Drive');
    const withoutTip = townStreets(shortened,village,low,origin);
    assert.ok(!withoutTip.sites.some(atTip));
    const park = kit.recreation;
    const paint = kit.surfaces.filter(s=>s.street==='MacQuarrie Drive Extension' && s.station===451.27 && s.lift===.026);
    assert.equal(paint.length,6);
    assert.equal(new Set(paint.map(s=>s.tint.join(','))).size,6);
    assert.ok(park);
    const sample = (e,n) => park.site.surface(e-village[0],village[1]-n);
    assert.equal(sample(628571,5052997)?.kind,9, 'tennis surface');
    assert.equal(sample(628654,5052933)?.kind,12, 'lawn under the concrete rim');
    assert.equal(sample(628721,5052864)?.kind,10,'infield');
    assert.equal(sample(628817,5052883)?.kind,12,'soccer pitch');
    assert.equal(sample(628716,5052838)?.kind,12,'grass on the foul side of third base');
    assert.equal(sample(628719,5052855)?.kind,10,'pitching plate');
    assert.equal(sample(628728,5052839)?.kind,10,'home plate');
    assert.equal(sample(628740,5052865)?.kind,12,'grass on the foul side of first base');
    assert.equal(sample(628770,5053000),null,'wood outside the park');
    const noPark=townStreets(data.roads.filter(r=>r.name!=='Summit Drive'),village,low,origin);
    assert.equal(noPark.recreation,undefined);
    assert.equal(noPark.streetFinish.infield,undefined);
    const otherEntry=data.roads.map(r => r.name==='MacQuarrie Drive Extension' && r.kind===3 ?
      {...r,pts:[[628537.2,5053004.2],[628572.03,5052996.99],[628604.91,5052792.14]]} : r);
    assert.equal(townStreets(otherEntry,village,low,origin).recreation,undefined);
    const throughCourt=data.roads.map(r => r.name==='MacQuarrie Drive Extension' && r.kind===3 ?
      {...r,pts:[r.pts[0],[628572.03,5052996.99],r.pts.at(-1)]} : r);
    assert.equal(townStreets(throughCourt,village,low,origin).recreation,undefined);
    const acrossDiamond = data.roads.map(r => r.name==='Summit Drive' ?
      {...r,pts:[[628604.91,5052792.14],[628728,5052850.7],[628894.11,5052730.54]]} : r);
    assert.equal(townStreets(acrossDiamond,village,low,origin).recreation,undefined,
      'even with the same endpoints and length, keep a shifted road clear');
    const [firstEnd, bend, lastEnd] = surveyStreets.find(s => s.name==='MacQuarrie Drive Extension').ends;
    const shifted = data.roads.map(r => r.name==='MacQuarrie Drive Extension' ?
      {...r,pts:r.kind===3 ? [bend,[628430,5052955],[628522,5052935],[628613,5052900],lastEnd] : [firstEnd,bend]} : r);
    assert.equal(townStreets(shifted,village,low,origin).recreation,undefined,
      'same-length detour through the fence on the park side of the extension');
    const features = park.fixtures;
    const close = new THREE.Vector3(628650-village[0],0,village[1]-5052925);
    const far = close.clone().add(new THREE.Vector3(920,0,0));
    features.update(far,terrain);assert.equal(features.group.children.length,0);
    features.update(close,terrain);assert.ok(features.group.visible);
    assert.equal(features.group.children.length,2);
    const northCorner = village[1]-5052912.84210;
    const rider = { x:628647.38696-village[0], z:northCorner, y:3, heading:Math.PI,
      speed:1, vx:0, vz:1, spec:BIKE_SPEC };
    features.resolveSolids(rider);
    assert.ok(northCorner-rider.z>.2,'a bike touches the north corner of the rotated shelter');
    const [body,wire]=features.group.children.map(g=>g.geometry);
    for (const g of [body,wire]) {
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      g.computeBoundingBox();
      assert.ok(g.boundingBox.min.y>2.7 && g.boundingBox.max.y>5 && g.boundingBox.max.y<10);
    }
    const total=(body.attributes.position.count+wire.attributes.position.count)/3;
    console.log('Community Park',low?'phone':'desktop',total,'triangles');
    assert.ok(total<10000);
    features.update(far,terrain);assert.ok(!features.group.visible);
    features.update(close,{heightAt:()=>5});
    assert.ok(Math.abs(features.group.children[0].geometry.attributes.position.getY(0)-body.attributes.position.getY(0)-2)<.001);
    const walls = load('buildings').buildings;
    const place = new PortHawkesburySite(village);
    const pack = JSON.parse(readFileSync('web/src/property-looks/pointtupper.json','utf8'));
    if (!low) await checkServiceDrops(land,load,village,data.roads,pack,kit);
    const styled = applyPropertyLookPack(pack, walls);
    const services = load('props').serviceDrops;
    const serving = filterGoneServiceDrops(services, styled.goneIds);
    for (const id of [839,1058,1062,685,2912]) {
      assert.ok(services.some(s=>s.building===id) && !serving.some(s=>s.building===id));
      assert.ok(styled.goneIds.has(id) && !styled.buildings.some(b=>b.id===id), 'keep the vacant site clear');
    }
    assert.ok(serving.some(s=>s.building===1056),'keep the adjacent house connected');
    for(const street of surveyStreets.filter(r=>r.pairs?.length)) {
      for(const [m, gap, skew = 0] of street.pairs) {
        for(const station of [m - gap / 2, m + gap / 2]) {
          const lines=kit.surfaces.filter(s=>s.street===street.name&&Math.abs(s.station-station)<1e-4);
          assert.ok(lines.length,street.name+' crossing at '+station);
          if (skew) {
            const [[e,n],,,[x,y]]=lines[0].points;
            assert.ok(Math.hypot(e-x,n-y)>Math.abs(skew), 'oblique crossing spans the pavement');
          }
        }
      }
    }
    const before = [place.clear.length, place.solids.length];
    const fitted = place.fitRoofs(walls);
    const supported = checkSupports(kit,load,village,terrain,low,data);
    checkFrontages(kit,village,supported,
      clearBuildingsForRoads(fitted.filter(b=>!styled.goneIds.has(b.id)), village, data.roads), place.solids);
    // Check the whole drive, not only the opening onto the street.
    // The street layout emits Queen's walkway before the 105 aprons.
    const rows=data.roads.filter(r=>courts.some(c=>c.name===r.name));
    const courtPlan=townStreets(rows,village,low,origin);
    const access=courtPlan.lots.slice(0,-3);
    assert.deepEqual(courtPlan.lots.slice(-3).map(p=>p.surface),[2,1,2]);
    const island=courtPlan.play;
    const nearIsland=new THREE.Vector3(629105-village[0],0,village[1]-5052192);
    assert.ok(island);
    assert.equal(townStreets(rows.filter(r=>r.name!=='Gillis Cres'),village,low,origin).play,undefined);
    island.update(nearIsland,{heightAt:()=>null},0);
    assert.equal(island.group.children.length,0);
    island.update(nearIsland,terrain,550);
    assert.ok(island.group.visible && island.group.children.length===2);
    const gear=island.group.children.map(x=>x.geometry);
    const cost=gear.reduce((a,g)=>a+g.attributes.position.count/3,0);
    assert.ok(cost>550 && cost<1600);
    for(const part of gear) {
      const p=part.attributes.position;
      assert.ok(p.count>0 && p.array.every(Number.isFinite));
      for(let i=0;i<p.count;i++) {
        const edge=kit.streetFinish.surface(p.getX(i),p.getZ(i));
        assert.ok(!edge || edge.dist>edge.half+.24,'playground clears the street at '+
          [p.getX(i)+village[0],village[1]-p.getZ(i)]);
      }
    }
    const bikeAtBench={x:629095.93-village[0],z:village[1]-5052198.03,y:0,vx:0,vz:0,speed:0,heading:0};
    const beforeSeat=[bikeAtBench.x,bikeAtBench.z];
    island.resolveSolids(bikeAtBench);
    assert.ok(Math.hypot(bikeAtBench.x-beforeSeat[0],bikeAtBench.z-beforeSeat[1])>.15);
    const binX=629102.07-village[0], binZ=village[1]-5052149.31;
    for(const spec of [undefined,BIKE_SPEC]) {
      const car={x:binX,z:binZ,y:0,heading:0,speed:0,vx:0,vz:0,spec};
      island.resolveSolids(car);
      assert.ok(Math.hypot(car.x-binX,car.z-binZ)>1,'Trainor bin outside the island');
    }
    island.update(close,terrain,1080);
    assert.ok(!island.group.visible);
    island.update(nearIsland,{heightAt:()=>6},1640);
    assert.ok(island.group.visible);
    assert.ok(Math.abs(island.group.children[0].geometry.attributes.position.getY(0)-gear[0].attributes.position.getY(0)-3)<.001);
    console.log('Gillis fixtures',low?'phone':'desktop',cost,'triangles');
    const expected=courts.reduce((n,c)=>n+c.drives.length,0);
    assert.equal(expected,105);
    assert.equal(access.length,expected+7);
    const built=clearBuildingsForRoads(fitted.filter(b=>!styled.goneIds.has(b.id)),village,data.roads);
    // Follow Harold in either file order. Keep both joins and the one
    // concrete walk on the Summit-bound side of the bend.
    const harold=data.roads.find(r=>r.id===61);
    const local=pts=>townStreets([{...harold,pts}],village,low,origin);
    const front=local(harold.pts), back=local([...harold.pts].reverse());
    const street=front.surfaces.filter(s=>s.street==='Harold Street');
    const lamps=front.lamps.filter(l=>l.kind==='timber');
    assert.equal(lamps.length,4);
    assert.deepEqual(lamps,back.lamps.filter(l=>l.kind==='timber'));
    const stake=front.surfaces.filter(s=>s.street==='Harold hydrant marker');
    assert.equal(stake.length,8);
    assert.ok(stake.every(p=>Math.min(...p.heights)<0));
    for(const night of [false,true]){
      let grade=0;
      const ground={heightAt:x=>grade+x*.002};
      const chains=StreetLanterns.clusters(lamps,village,ground,night,low);
      assert.equal(chains.length,1);
      const run=chains[0];
      run.update(run.lamps[1]);
      assert.equal(run.group.children.length,night?2:1);
      const position=run.group.children[0].geometry.attributes.position;
      const check=(down=[])=>{
        assert.deepEqual(run.leads.filter(w=>w.b!==undefined).map(w=>[w.a,w.b]),[[0,1],[1,2],[2,3]]);
        assert.deepEqual(run.leads.filter(w=>w.anchor).map(w=>w.a),[0,2,3]);
        for(const {a,b,first,end} of run.leads){
          const hidden=down.includes(a)||down.includes(b);
          for(let i=first;i<end;i++){
            const y=position.getY(i);
            assert.ok(hidden ? y<-85 : y>grade-.25 && y<grade+10,'a wire follows both anchors');
          }
        }
      };
      check();
      const tilt={dx:1,dz:0,angle:1.35};
      run.tip(2,tilt);check([2]);
      run.tip(1,tilt);check([1,2]);
      grade=12;
      run.nextGround=0;
      run.update(run.lamps[1]);check([1,2]);
      run.tip(2);check([1]);
      run.tip(1);check();
      run.dispose();
    }
    assert.equal(front.walls.filter(q=>q.half===.171 && q.halfWidth===.188).length,2);
    assert.ok(front.excludesPole(628578.7,5052705.866,harold.id));
    const walk=street.filter(s=>s.lift===.05);
    assert.ok(walk.length>80);
    const m=walk.find(s=>s.station>201 && s.station<209);
    const [a,,,b]=m.points;
    assert.ok(a[1]<b[1] && Math.abs(Math.hypot(a[0]-b[0],a[1]-b[1])-1.6)<.001);
    const haroldLine=[harold];front.applyToRoads(haroldLine);
    assert.deepEqual(haroldLine[0].pts[0],harold.pts[0]);
    assert.deepEqual(haroldLine[0].pts.at(-1),harold.pts.at(-1));
    assert.notDeepEqual(haroldLine[0].pts[54],harold.pts[54]);
    const changed=local(harold.pts.map(([e,n],i)=>i===49?[e+.17,n]:[e,n]));
    assert.ok(!changed.excludesPole(628578.7,5052705.866,harold.id));
    assert.ok(!changed.lamps.some(l=>l.kind==='timber'));
    assert.ok(!changed.surfaces.some(s=>s.street.startsWith('Harold')));
    const haroldDrives=front.lots.filter(l=>l.driveway);
    assert.equal(haroldDrives.length,23);
    assert.deepEqual(back.lots.filter(l=>l.driveway),haroldDrives);
    for(const {east:e,north:n} of lamps) {
      const root=front.streetFinish.surface(e-village[0],village[1]-n);
      assert.ok(!root || root.dist>root.half+.4);
      assert.ok(!front.lots.some(q=>inCemetery([e,n],[...q.ring,q.ring[0]])));
    }
    {
      const line=data.roads.find(r=>r.id===271),loop=data.roads.find(r=>r.id===272);
      const build=lines=>townStreets(lines,village,low,origin);
      const both=[line,loop],normal=build(both);
      const back=both.map(r=>({...r,pts:[...r.pts].reverse()}));
      const reverse=build(back);
      assert.equal(normal.lamps.length,13);
      assert.deepEqual(normal.lamps,reverse.lamps);
      assert.deepEqual(normal.surfaces,reverse.surfaces);
      assert.deepEqual(normal.lots,reverse.lots);
      assert.equal(normal.signs.find(s=>s.kind==='speed')?.text,'30');
      assert.equal(normal.signs.find(s=>s.symbol==='narrow-road')?.plaque,'NO\nEXIT');
      for(const [e,n] of [[627596,5052350],[627596,5052352],[627595.99,5052350],[627596.01,5052352]]){
        assert.ok(normal.walkCanopy.test(e,n));
        assert.ok(reverse.walkCanopy.test(e,n));
      }
      assert.ok(!normal.walkCanopy.test(627615,5052374),'leave the rail bank alone');
      for(const night of [false,true]){
        const lamp=normal.lamps[0];
        const [run]=StreetLanterns.clusters([lamp],village,{heightAt:()=>0},night,low);
        const centre=run.lamps[0];
        run.update(centre);
        const p=run.group.children[0].geometry.attributes.position;
        let high=-Infinity,foot=0,head=0;
        for(let i=0;i<p.count;i++){
          const y=p.getY(i),r=Math.hypot(p.getX(i)-centre.x,p.getZ(i)-centre.z);
          high=Math.max(high,y);
          if(y<.18)foot=Math.max(foot,r);
          if(y>lamp.height-.61 && y<lamp.height-.31)head++;
        }
        assert.ok(Math.abs(high-lamp.height)<.001 && foot>.22 && head>=12,
          'short lantern shaft and brackets below the cap');
        run.dispose();
      }
      const platforms=normal.surfaces.filter(p=>p.street==='Water Street outlooks');
      assert.deepEqual(platforms,kit.surfaces.filter(p=>p.street==='Water Street outlooks'));
      const seats=normal.walls.filter(b=>b.half===.437 && b.halfWidth===.601);
      assert.equal(seats.length,6);
      for(const station of [227.4,41.46]){
        const pieces=platforms.filter(p=>p.station===station);
        assert.ok(pieces.length>100 && pieces.length<250);
        const [e,n]=pieces[0].levelAt;
        const x=e-village[0],z=village[1]-n;
        assert.ok(pieces.every(p=>p.levelAt[0]===e && p.levelAt[1]===n));
        const layer=new RoadPaint([],'blank',village,low,'today',pieces);
        assert.equal(layer.group.children.length,1);
        const mesh=layer.group.children[0];
        for(const factor of [1,1.5,3]){
          let probes=0;
          layer.update({drawnOver:()=>String(factor),meshHeightAt:(a,b)=>{
            probes++;
            return factor*(1.51+.42*(a-x)-.155*(b-z));
          }},new THREE.Vector3(x,0,z));
          assert.ok(mesh.visible);
          assert.equal(probes,1,'one ground sample for each rigid lookout');
          const pos=mesh.geometry.attributes.position;
          const expected=pieces.flatMap(p=>p.heights);
          assert.equal(pos.count,expected.length);
          for(let i=0;i<pos.count;i++)
            assert.ok(Math.abs(pos.getY(i)-expected[i]-factor*1.51-.028)<1e-5,'keep chairs level');
        }
        layer.dispose();
        const obstruction={...line,id:90121,name:'New road',halfWidth:1.6,pts:[[e-3,n],[e+3,n]]};
        const which=(view,m)=>view.surfaces.some(p=>p.street==='Water Street' && p.lift===.303 &&
          (m===227.4 ? p.station>224.55 && p.station<231.12 : p.station>39.4 && p.station<44.31));
        const other=station===227.4 ? 41.46 : 227.4;
        const changed=build([...both,obstruction]);
        assert.ok(!which(normal,station) && which(changed,station) && !which(changed,other));
        const [u,v]=yardPoint({e,n,az:station===227.4?135.42:133.84},0,2.5);
        const shed={x:u,y:v,width:1,length:1,axisDeg:0};
        const blocked=townStreets(both,village,low,origin,[shed]);
        assert.ok(which(blocked,station) && !which(blocked,other),'uncut edge beside a missing platform');
        assert.ok(!changed.surfaces.some(p=>p.street==='Water Street outlooks'&&p.station===station));
        assert.equal(changed.walls.filter(b=>b.half===.437 && b.halfWidth===.601).length,3);
      }
      const arms=normal.surfaces.filter(p=>p.street==='Water Street stone');
      assert.equal(arms.length,low ? 1540 : 3696);
      assert.ok(arms.every(p=>p.heights.every(y=>Number.isFinite(y) && y<.555) &&
        !(p.station>=224.55 && p.station<231.12) && !(p.station>=39.4 && p.station<44.31)),
        'clear both seating bays');
      const boxes=normal.walls.filter(p=>p.half===.676);
      assert.equal(boxes.length,5);
      assert.equal(normal.walls.filter(p=>p.half===.11 && p.halfWidth===.524).length,1);
      for(const box of boxes)for(const side of [-1,1])for(const end of [-1,1]){
        const u=box.half*end,v=side*box.halfWidth,c=Math.cos(box.heading),s=Math.sin(box.heading);
        const edge=kit.streetFinish.surface(box.x+u*s+v*c,box.z-u*c+v*s);
        assert.ok(!edge || edge.dist>edge.half+.38,'flower tubs outside the traffic lane');
      }
      const b=boxes[0],occupied=townStreets(both,village,low,origin,[
        {x:b.x+village[0],y:village[1]-b.z,width:.51,length:.41,axisDeg:0}]);
      assert.equal(occupied.walls.filter(p=>p.half===.676).length,4);
      assert.ok(!occupied.surfaces.some(p=>p.levelAt &&
        Math.hypot(p.levelAt[0]-b.x-village[0],p.levelAt[1]+b.z-village[1])<.001));
      const path=normal.surfaces.filter(p=>p.lift===.032);
      for(const {points} of path)for(const [e,n] of points){
        const a=origin[0]+4*Math.floor((e-origin[0])/4),b=origin[1]+4*Math.floor((n-origin[1])/4);
        for(const x of [a,a+2,a+4])for(const y of [b,b+2,b+4])assert.ok(normal.walkCanopy.test(x,y));
      }
      const boundary=new Map();
      let area=0;
      const key=([e,n])=>[Math.round((e-origin[0])*1e5),Math.round((n-origin[1])*1e5)].join(',');
      for(const {points} of path){
        for(const axis of [([e])=>e-origin[0],([,n])=>origin[1]-n,([e,n])=>e-origin[0]+origin[1]-n]){
          const values=points.map(axis);
          assert.ok(2*Math.ceil((Math.min(...values)+.0021)/2)>=Math.max(...values)-.0021,
            'follow each shoreline triangle');
        }
        const [x,y]=points[0];
        for(let i=0;i<points.length;i++){
          const a=points[i],b=points[(i+1)%points.length];
          const twice=(a[0]-x)*(b[1]-y)-(b[0]-x)*(a[1]-y);
          assert.ok(twice>=-1e-7,'upward waterfront panels');
          area+=twice/2;
          const edge=[key(a),key(b)].sort().join(' ');
          boundary.set(edge,(boundary.get(edge)??0)+1);
        }
      }
      assert.ok(area>800 && area<835,'promenade square metres '+area);
      // Any crack between two strips would add two more outside edges.
      const rim=[...boundary].filter(([,count])=>count===1).map(([s])=>s.split(' '));
      const edges=new Map();
      for(const [a,b] of rim)for(const [p,q] of [[a,b],[b,a]])edges.set(p,[...edges.get(p)??[],q]);
      let prev=null,current=rim[0][0],steps=0;
      do{
        const options=edges.get(current);
        assert.equal(options.length,2);
        [prev,current]=[current,options.find(p=>p!==prev)];
        steps++;
      }while(current!==rim[0][0] && steps<=rim.length);
      assert.equal(steps,rim.length,'one continuous shoreline walk');
      for(const l of normal.lamps){
        const f=normal.streetFinish.surface(l.east-village[0],village[1]-l.north);
        assert.ok(!f || f.dist>f.half+.62,'clear the road '+l.east);
      }
      const moved=normal.movePoles(load('props').poles);
      assert.deepEqual(moved,reverse.movePoles(load('props').poles));
      assert.equal(moved.length,4);
      const peg={x:627677.362,y:5052289.737,road:loop.id};
      const foreign={...peg,road:777};
      assert.equal(normal.movePoles([peg]).length,1);
      assert.deepEqual(normal.movePoles([foreign]),[]);
      assert.deepEqual(normal.movePoles([peg,{...peg,x:peg.x+.02}]),[]);
      assert.deepEqual(normal.movePoles([{...peg,y:peg.y+.022}]),[]);
      assert.deepEqual(normal.movePoles([foreign,peg]).map(p=>p.index),[1]);
      const original=load('props').poles;
      for(const [i,p] of moved.entries()){
        assert.ok([line.id,loop.id].includes(original[p.index].road));
        const [e,n]=p.to;
        const field=normal.streetFinish.surface(e-village[0],village[1]-n);
        assert.ok(!field || field.dist>field.half+.53,'keep poles off the road');
        for(const other of moved.slice(i+1))
          assert.ok(Math.hypot(e-other.to[0],n-other.to[1])>10,'separate both loop poles');
      }
      assert.ok(normal.excludesPole(627564.603,5052421.505,line.id));
      assert.ok(!normal.excludesPole(627564.71,5052421.505,line.id));
      assert.ok(!normal.excludesPole(627650.917,5052329.371,line.id));
      normal.applyToRoads(both);
      reverse.applyToRoads(back);
      for(let i=0;i<2;i++)assert.deepEqual(both[i].pts,[...back[i].pts].reverse());
      assert.deepEqual(both[0].pts.at(-1),both[1].pts[0]);
      assert.deepEqual(both[1].pts.at(-1),both[1].pts[0]);
      for(const level of [7,8])await checkCourtPavement(land,load('manifest'),kit.streetFinish,both,null,level,kit.sites);
      const slide=(r,x0,x1)=>({...r,pts:r.pts.map(([x,y],i)=>
        [i===0?x+x0:i===r.pts.length-1?x+x1:x,y])});
      const joinFirst=line.pts[0][0]===loop.pts[0][0];
      const shift=joinFirst ? slide(line,-.03,0) : slide(line,0,-.03);
      for(const altered of [[shift,slide(loop,.03,.03)],[line,slide(loop,.018,0)],
        [line,slide(loop,0,-.018)],[line],[loop],[line,loop,loop],[line,{...loop,kind:3}],
        [line,{...loop,halfWidth:4}],[line,{...loop,bridge:true}],[line,{...loop,washboard:true}],
        [line,{...loop,id:line.id}],[{...line,pts:line.pts.map(([x,y],i)=>i===18?[x+.24,y]:[x,y])},loop]]){
        const view=build(altered),source=[...altered];
        assert.equal(view.walkCanopy,null);
        assert.equal(view.surfaces.length+view.lamps.length+view.signs.length+view.lots.length,0);
        assert.ok(!view.excludesPole(627564.603,5052421.505,line.id));
        view.applyToRoads(altered);
        assert.deepEqual(altered,source);
      }
    }
    const bourinotDrives=await (async()=>{
      const r=data.roads.find(o=>o.id===9);
      assert.equal(r.name,'Bourinot Drive');
      const [a,b]=[r,{...r,pts:[...r.pts].reverse()}].map(item=>{
        const list=[item],view=townStreets(list,village,low,origin);
        view.applyToRoads(list);
        return {road:list[0],view,drives:view.lots.filter(p=>p.driveway)};
      });
      assert.deepEqual(a.road.pts,[...b.road.pts].reverse());
      assert.deepEqual(a.drives,b.drives);
      assert.equal(a.drives.length,31);
      assert.equal(a.drives.filter(p=>p.surface===2).length,23);
      assert.equal(a.view.walls.filter(w=>w.half===.171 && w.halfWidth===.188).length,3);
      assert.equal(a.view.signs.filter(q=>q.kind==='warning').length,1);
      assert.equal(a.view.signs.filter(q=>q.kind==='regulatory').length,1);
      const main=[r,data.roads.find(o=>o.id===244)];
      kit.applyToRoads(main);
      assert.deepEqual(main[0].pts,a.road.pts);
      assert.deepEqual(main[0].pts[0],r.pts[0]);
      assert.deepEqual(main[0].pts.at(-1),r.pts.at(-1));
      assert.deepEqual(main[0].pts.at(-1),main[1].pts.at(-1));
      assert.notDeepEqual(main[0].pts[10],r.pts[10]);
      for(const level of [7,8])await checkCourtPavement(land,load('manifest'),kit.streetFinish,main,null,level,kit.sites);
      const planted=a.view.planting.filter(t=>t.yard);
      assert.equal(planted.length,7);
      for(const {x,z} of planted){
        assert.ok(!a.drives.some(f=>inCemetery([x+village[0],village[1]-z],[...f.ring,f.ring[0]])));
      }
      const finish=entry=>entry.view.surfaces.filter(p=>p.street==='Bourinot Drive concrete');
      const panels=finish(a);
      assert.deepEqual(panels,finish(b));
      assert.deepEqual([...new Set(panels.map(p=>p.station))],[56.62,63.22,70.83,79.69,88.78,105.99,119.45]);
      assert.ok(panels.length>55 && panels.length<650);
      for(const slab of panels){
        assert.equal(slab.points.length,4);
        assert.ok(a.drives.some(f=>{
          if(f.surface!==1)return false;
          const p=slab.points.reduce(([x,y],[e,n])=>[x+e/4,y+n/4],[0,0]);
          return inCemetery(p,[...f.ring,f.ring[0]]);
        }),'lay concrete only on a paved entrance');
      }
      const poles=load('props').poles;
      const moved=a.view.movePoles(poles);
      assert.deepEqual(b.view.movePoles(poles),moved);
      const old=poles.filter(p=>p.road===9);
      const extra=a.view.addSupports(poles,moved,()=>false).slice(poles.length);
      const roots=[...moved.map(({to})=>to),...extra.map(({x,y})=>[x,y])];
      assert.equal(old.length,5);
      assert.equal(roots.length,9);
      // Axis follows the two adjacent anchors. This keeps the
      // non-central strands away from the trunk on both sides.
      for(const post of extra){
        const root=n=>moved.find(m=>poles[m.index].road===9 && poles[m.index].n===n).to;
        const [x,y]=root(Math.floor(post.n)),[u,v]=root(Math.ceil(post.n));
        const turn=post.heading*Math.PI/180;
        assert.ok(Math.hypot(u-x,v-y)>20);
        assert.ok(Math.abs((u-x)*Math.cos(turn)-(v-y)*Math.sin(turn))<.001);
      }
      for(const [e,n] of roots){
        assert.ok(!a.drives.some(f=>inCemetery([e,n],[...f.ring,f.ring[0]])));
        const pavement=kit.streetFinish.surface(e-village[0],village[1]-n);
        assert.ok(!pavement || pavement.dist>pavement.half+.35);
      }
      for(const list of [[r,r],[r,{...r,name:'Another road'}],[{...r,kind:3}],[{...r,washboard:true}],
          [{...r,halfWidth:3.1}],[{...r,bridge:true}],[{...r,pts:r.pts.map(([x,y],i)=>i===49?[x-.25,y]:[x,y])}]]){
        const old=[...list],empty=townStreets(list,village,low,origin);
        empty.applyToRoads(list);
        assert.deepEqual(list,old);
        assert.equal(empty.walls.length,0);
        assert.equal(empty.lots.filter(p=>p.driveway).length,0);
        assert.deepEqual(empty.movePoles(poles),[]);
      }
      return a.drives;
    })();
    const ryansDrives=await (async()=>{
      const r=data.roads.find(p=>p.id===244);
      assert.equal(r.name,'Ryans Road');
      const [normal,reverse]=[r,{...r,pts:[...r.pts].reverse()}].map(p=>{
        const roads=[p],street=townStreets(roads,village,low,origin);
        street.applyToRoads(roads);
        return {road:roads[0],street,aprons:street.lots.filter(q=>q.driveway)};
      });
      assert.deepEqual(normal.road.pts,[...reverse.road.pts].reverse());
      assert.deepEqual(normal.aprons,reverse.aprons);
      assert.equal(normal.aprons.length,16);
      assert.equal(normal.aprons.filter(p=>p.surface===2).length,9);
      assert.equal(normal.street.signs.filter(q=>q.kind==='stop').length,1);
      const concrete=normal.street.surfaces.filter(p=>p.street==='Ryans concrete gate posts');
      assert.equal(concrete.length,15);
      for(const piece of concrete) {
        const [a,b,c,d]=piece.points;
        const width=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
        const cap=piece.heights.every(h=>h===1.21);
        assert.ok(Math.abs(width(a,b)-(cap ? .236 : .512))<.001 && Math.abs(width(c,d)-.236)<.001);
        if(!cap)assert.deepEqual(piece.heights,[-.19,-.19,1.21,1.21]);
      }
      const posts=normal.street.walls.filter(w=>w.half===.256);
      assert.equal(posts.length,3,'concrete posts around the front path');
      const shop=bounds({axisDeg:250,length:25.04,width:15.34,x:628844.07,y:5052526.04});
      for(const {ring} of normal.aprons){
        assert.ok(!overlap(ring,shop),'side road stays clear of the Sydney office');
        for(const post of normal.street.walls)assert.ok(!overlap(ring,bounds({axisDeg:post.heading*180/Math.PI,
          length:post.half*2,width:post.halfWidth*2,x:post.x+village[0],y:village[1]-post.z})),'clear Ryans entrance');
      }
      const lines=[r];
      kit.applyToRoads(lines);
      assert.deepEqual(lines[0].pts[0],r.pts[0]);
      assert.deepEqual(lines[0].pts.at(-1),r.pts.at(-1));
      assert.deepEqual(lines[0].pts[27],r.pts[27],'keep the Bourinot turn connected');
      for(const level of [7,8])await checkCourtPavement(land,load('manifest'),kit.streetFinish,lines,null,level,kit.sites);
      for(const id of [570,575]){
        const b=built.find(h=>h.id===id),door=pack.overrides[id].attachedGarage;
        assert.ok(!door.end && door.doors===2);
        const az=b.axisDeg*Math.PI/180,u=Math.sin(az),v=Math.cos(az);
        for(const sign of [-1,1])for(const side of [-1,0,1])for(const d of [.25,1.25,3.25]){
          const x=door.offset+sign*(door.width/2+.16)+side*(door.width/2-.23);
          const y=door.side*(b.width/2+d),point=[b.x+x*u+y*v,b.y+x*v-y*u];
          assert.ok(normal.aprons.some(a=>inCemetery(point,[...a.ring,a.ring[0]])),'entrance across both doors '+id);
        }
      }
      for(const list of [[r,r],[r,{...r,name:'Other road'}],[{...r,kind:3}],[{...r,halfWidth:4}],
          [{...r,washboard:true}],[{...r,bridge:true}],[{...r,pts:r.pts.map(([e,n],i)=>i===20?[e+.25,n]:[e,n])}]]){
        const initial=list.slice();
        const changed=townStreets(list,village,low,origin);
        assert.equal(changed.lots.filter(p=>p.driveway).length,0);
        assert.equal(changed.walls.length,0);
        changed.applyToRoads(list);
        assert.deepEqual(list,initial,'do not move a changed road or a reused road ID');
      }
      return normal.aprons;
    })();
    const wayeDrives=await (async()=>{
      const waye=data.roads.filter(o=>o.name==='Waye Crt');
      const turnBack=waye.find(q=>q.id===274);
      assert.equal(waye.length,2);
      const shaped=waye.slice();
      kit.applyToRoads(shaped);
      const ring=shaped.find(q=>q.id===274),approach=shaped.find(q=>q.id===273);
      assert.deepEqual(ring.pts[0],approach.pts.at(-1));
      assert.deepEqual(ring.pts.at(-1),ring.pts[0]);
      assert.equal(turnBack.pts.length,19);
      assert.equal(ring.pts.length,37);
      const centre=[628756.04,5052586.02];
      const lampsHere=kit.lamps.filter(q=>q.kind==='capped');
      assert.equal(lampsHere.length,3);
      // A jump over a short cap must clear it. The taller wooden
      // shaft still takes the same hit near the top and falls uphill.
      for(const light of [lampsHere[0],kit.lamps.find(l=>l.kind==='timber' && l.circuit)]){
        for(const night of [false,true]){
          const base=6,terrain={heightAt:(_x,z)=>base+(z-anchor)*.11};
          const anchor=village[1]-light.north;
          const [group]=StreetLanterns.clusters([light],village,terrain,night,low);
          const pole=group.lamps[0];
          group.update(pole);
          let hits=0;
          const damage=new RoadsideDamage(terrain,null,null,null,[group],{smash:()=>hits++});
          const car={x:pole.x,z:pole.z-2.37,y:base+light.height+.36,heading:0,
            vx:0,vz:16,speed:16,spec:CAR_SPEC};
          damage.step(1/60,car);
          assert.equal(hits,0,'clear the '+light.height+' m post');
          car.y=base+light.height-.04;
          damage.step(1/60,car);
          assert.equal(hits,1,'strike the '+light.height+' m post');
          const fall=group.fallen.get(0).tilt;
          assert.ok(Math.abs(fall.duration-(.27+light.height*.044))<.0001);
          assert.ok(Math.abs(fall.rest-(Math.PI/2-.11-.1/light.height))<.0001);
          damage.reset();
          assert.equal(group.fallen.size,0);
          group.dispose();
        }
      }
      assert.equal(lampsHere.filter(p=>Math.hypot(p.east-centre[0],p.north-centre[1])<1).length,1);
      assert.ok(!kit.buriedServices.has(273) && kit.buriedServices.has(274));
      assert.ok(kit.excludesPole(628785.126,5052605.23,273));
      assert.ok(!kit.excludesPole(628854.168,5052566.336,273));
      assert.ok(!kit.excludesPole(628785.126,5052605.23,2740));
      const pole={road:273,x:628854.168,y:5052566.336};
      const [[e,n]]=kit.movePoles([pole]).map(p=>p.to);
      assert.ok(Math.hypot(e-628838.78,n-5052563.12)<.044);
      const measure=(e,n)=>kit.streetFinish.surface(e-village[0],village[1]-n);
      const margin=(a,r)=>{ const s=measure(centre[0]+r*Math.sin(a),centre[1]+r*Math.cos(a));return s.half-s.dist; };
      for(let j=0;j<180;j++) {
        const a=j*Math.PI/90;
        assert.ok(margin(a,3)<-1 && margin(a,5)>.8 && margin(a,12)>.97,'curb, green and lane');
      }
      for(const [ea,no] of ring.pts)assert.ok(Math.hypot(ea-centre[0],no-centre[1])>8.38);
      for(const level of [7,8])await checkCourtPavement(land,load('manifest'),kit.streetFinish,shaped,null,level,kit.sites);
      const single=townStreets(waye,village,low,origin);
      const rev=waye.map(q=>({...q,pts:[...q.pts].reverse()}));
      const mirrored=townStreets(rev,village,low,origin);
      mirrored.applyToRoads(rev);
      assert.deepEqual(shaped.map(q=>q.pts),rev.map(q=>[...q.pts].reverse()));
      assert.deepEqual(single.lots.filter(p=>p.driveway),mirrored.lots.filter(p=>p.driveway));
      for(const group of [waye.slice(1), [...waye,turnBack],
          waye.map(q=>q.id!==273?q:{...q,halfWidth:3.02}),
          waye.map(q=>q.id!==274?q:{...q,pts:q.pts.map(([x,y],i)=>i===12?[x+.2,y]:[x,y])}),
          [...waye,{...turnBack,id:9000,name:'Other',pts:[[628731,5052586],[628786,5052586]]}]]){
        const stale=townStreets(group,village,low,origin);
        assert.ok(!stale.lamps.some(q=>q.kind==='capped') && !stale.streetFinish?.turningRing);
        assert.ok(!stale.buriedServices.has(273) && !stale.buriedServices.has(274));
      }
      const driveways=single.lots.filter(p=>p.driveway);
      assert.equal(driveways.length,14);
      const concrete=kit.surfaces.filter(q=>q.street==='Waye Crt concrete');
      assert.ok(concrete.length>12 && concrete.every(s=>s.station===99.25));
      for(const {points} of concrete){
        const p=points.reduce(([x,y],[e,n])=>[x+e/4,y+n/4],[0,0]);
        assert.ok(driveways.some(l=>l.surface===1 && inCemetery(p,[...l.ring,l.ring[0]])));
      }
      const posts=[...lampsHere.map(p=>[p.east,p.north]),...single.walls.map(p=>[p.x+village[0],village[1]-p.z]),[e,n]];
      for(const post of posts)for(const {ring} of driveways)assert.ok(!inCemetery(post,[...ring,ring[0]]),'clear Waye approach at '+post);
      // The two hose outlets point towards the approach and the island.
      const outlets=[[628831.66,5052611.31,628826.39,5052603.17],[628738.91,5052583.71,...centre]];
      assert.equal(single.walls.length,5);
      for(const w of single.walls){
        const x=w.x+village[0],y=village[1]-w.z;
        if(w.half===.171 && w.halfWidth===.188){
          const i=outlets.findIndex(([a,b])=>Math.hypot(a-x,b-y)<.05);
          assert.ok(i>=0);
          const [[a,b,e,n]]=outlets.splice(i,1);
          assert.ok(Math.abs(w.heading-Math.atan2(e-a,n-b))<.002);
        }else assert.equal(w.heading,0);
        const base=bounds({x,y,axisDeg:w.heading*180/Math.PI,length:w.half*2,width:w.halfWidth*2});
        for(const {ring} of driveways)assert.ok(!overlap(base,ring),'clear the entire post or hydrant');
      }
      assert.equal(outlets.length,0);
      const house=built.find(b=>b.id===590),door=pack.overrides[590].attachedGarage;
      assert.ok(!door.end && door.side===1);
      const az=house.axisDeg*Math.PI/180,u=Math.sin(az),v=Math.cos(az);
      for(const shift of [-1.32,0,1.32])for(const distance of [.25,1.25,2.25,3.25,4.25]){
        const a=door.offset+shift,b=house.width/2+distance;
        const xy=[house.x+a*u+b*v,house.y+a*v-b*u];
        assert.ok(driveways.some(p=>inCemetery(xy,[...p.ring,p.ring[0]])),'paving to the garage at '+xy);
      }
      return driveways;
    })();
    for(const {ring} of access.slice(7).concat(haroldDrives,wayeDrives,ryansDrives,bourinotDrives)) {
      assert.equal(ring.length,4);
      const corners=ring.map(([x,y],i)=>{
        const [e,n]=ring[(i+1)%4], [u,v]=ring[(i+2)%4];
        return Math.sign((e-x)*(v-y)-(n-y)*(u-x));
      });
      assert.ok(corners[0] && corners.every(c=>c===corners[0]),'unfolded driveway');
      for(const b of built) {
        if(Math.abs(ring[0][0]-b.x)>95+b.length || Math.abs(ring[0][1]-b.y)>95+b.width)continue;
        assert.ok(!overlap(ring,bounds(b)),'keep the drive clear of building '+b.id);
      }
    }
    // The rendered landings project beyond the wall, sometimes on
    // the side of the home that runs parallel to the whole driveway.
    const dressed=applyPropertyLookPack(pack,fitted);
    for(const id of [600,601,602,603,605,606,607,637,649]){
      assert.equal(walls.find(w=>w.id===id).kind,'shed');
      assert.equal(dressed.buildings.find(w=>w.id===id).kind,'house');
      assert.equal(dressed.styles[id].front.side,id>=637?1:-1);
    }
    const mini=Object.entries(dressed.styles).filter(([,v])=>v.miniHome);
    assert.equal(mini.length,85);
    let entrances=0;
    for(const [id,style] of mini) {
      const b=dressed.buildings.find(b=>b.id===Number(id));
      assert.ok(b && !b.shape && b.buildingId===undefined && b.length>=10 && b.width>=3.3,
        'fitted mini-home panels match the surveyed shell of '+id);
      if(style.entrance!=='small steps' && style.entrance!=='deck')continue;
      const mesh=new Buildings([b],village,1,0,dressed.styles).mesh;
      const p=mesh.geometry.attributes.position;
      const y=b.floorGround??b.ground;
      let tops=0;
      for(let i=0;i<p.count;i+=3) {
        const h=p.getY(i)-y;
        if(![.2,.4,.6].some(t=>Math.abs(h-t)<1e-4) ||
           p.getY(i+1)!==p.getY(i) || p.getY(i+2)!==p.getY(i))continue;
        const tri=[i,i+1,i+2].map(n=>[village[0]+p.getX(n),village[1]-p.getZ(n)]);
        for(const {ring} of access.slice(7))assert.ok(!overlap(ring,tri),'drive runs into steps at '+id);
        tops++;
      }
      assert.equal(tops,6,'three tread surfaces at '+id);
      mesh.geometry.dispose(); mesh.material.dispose();
      entrances++;
    }
    assert.equal(entrances,22);
    const sideRoads=data.roads.filter(r=>[12,20,21,114,134,135,136,137,138,243,256].includes(r.id));
    const cuts=townStreets(sideRoads,village,low,origin).lots.filter(l=>l.driveway);
    assert.equal(cuts.length,73);
    const boxes=[...built,...place.roofBoxes()];
    for(const {ring} of cuts)for(const b of boxes) {
      if(Math.abs(ring[0][0]-b.x)>95+b.length || Math.abs(ring[0][1]-b.y)>95+b.width)continue;
      assert.ok(!overlap(bounds(b),ring),'side driveway enters a building near '+ring[0]);
    }
    const spots = place.waterfront;
    assert.equal(spots.length,17);
    {
      const close=spots.find(h=>h.style==='chiavari');
      assert.ok(close);
      for(const id of [1473,1474])assert.ok(!waterfrontHouses(walls.filter(b=>b.id!==id)).some(h=>h.style==='chiavari'));
      const fill={x:close.e,y:close.n,length:18,width:13,axisDeg:30};
      assert.ok(!waterfrontHouses([...walls,fill]).some(h=>h.style==='chiavari'));
      const twinBays=new Kit(low,village,()=>assert.fail('fixed survey floor'),true,low);
      granvilleHouses(twinBays,[close],1,0);
      const slices=twinBays.parts.get(null);
      const faces=slices.reduce((n,g)=>n+g.attributes.position.count/3,0);
      assert.ok(faces>100 && faces<300);
      // A wall across the porch used to hide the door, pane and steps.
      // Cast from the driveway and check the first surface at each height.
      const mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
      const parts=slices.map(g=>new THREE.Mesh(g,mat));
      const [east,north]=yardPoint(close,-1.5,20),a=close.az*Math.PI/180;
      for(const [height,z] of [[.1,6.255],[1.55,4.67],[2.53,4.71],[4.65,4.66]]){
        const eye=new THREE.Vector3(east-village[0],close.floor+height,village[1]-north);
        const ray=new THREE.Raycaster(eye,new THREE.Vector3(-Math.cos(a),0,-Math.sin(a)),0,20);
        const hit=ray.intersectObjects(parts,false)[0];
        assert.ok(hit && Math.abs(20-hit.distance-z)<.001,'Chiavari entrance at '+height);
      }
      mat.dispose();
      for (const g of slices) {
        assert.ok(g.attributes.position.array.every(Number.isFinite));
        g.dispose();
      }
    }
    const shoreHomes=spots.filter(h=>['maclean','tupper','doubleGarage'].includes(h.style));
    assert.ok(!waterfrontHouses(walls.filter(b=>b.id!==1490)).some(h=>h.style==='doubleGarage'));
    const garage=shoreHomes.find(h=>h.style==='doubleGarage');
    assert.ok(garage);
    const garagePin={x:garage.e,y:garage.n,axisDeg:garage.az,length:7.82,width:9.1};
    assert.ok(!waterfrontHouses([...walls,garagePin]).some(h=>h.style==='doubleGarage'));
    assert.deepEqual(shoreHomes.map(h=>h.style),['maclean','tupper','doubleGarage']);
    assert.ok(!waterfrontHouses(walls.filter(b=>b.id!==1491)).some(h=>h.style==='maclean'));
    assert.ok(!waterfrontHouses(walls.filter(b=>b.id!==1500)).some(h=>h.style==='tupper'));
    for (const changed of [walls.filter(b=>b.id!==1491),[...walls,{...garagePin,id:-120}]]) {
      const site=new PortHawkesburySite(village);
      const original=changed.find(b=>b.id===1490);
      assert.equal(site.fitRoofs(changed).find(b=>b.id===1490),original,'keep the full house without a garage fit');
      assert.ok(!site.waterfront.some(h=>h.style==='doubleGarage'));
    }
    const spruce=spots.filter(h=>['spruce','aspen','garden'].includes(h.style));
    assert.deepEqual(spruce.map(h=>h.style),['spruce','aspen','garden']);
    assert.ok(!waterfrontHouses(walls.filter(b=>b.id!==1458)).some(h=>h.style==='spruce'));
    assert.ok(!waterfrontHouses(walls.filter(b=>b.id!==1459)).some(h=>h.style==='aspen' || h.style==='garden'));
    const office = spots.filter(h=>h.style==='office');
    assert.equal(office.length,1);
    assert.ok(!waterfrontHouses(walls.filter(b=>b.id!==394)).some(h=>h.style==='office'));
    assert.ok(!waterfrontHouses(walls.filter(b=>b.id!==596)).some(h=>h.style==='office'));
    const block = spots.filter(h=>h.style==='flats');
    assert.equal(block.length,1);
    const court = place.court;
    assert.ok(court);
    const pad = place.world(block[0].e,block[0].n);
    assert.ok(Math.abs(court.height(pad.x,pad.z,21)-(block[0].floor-.053))<.001);
    assert.equal(court.surface(pad.x,pad.z).kind,8);
    const lane = place.world(628438,5052952.1);
    assert.equal(court.surface(lane.x,lane.z),null);
    assert.equal(court.height(lane.x,lane.z,30),30);
    assert.equal(court.contactMesh(lane.x,lane.z),0);
    const changedBlock = new PortHawkesburySite(village);
    changedBlock.fitRoofs(walls.filter(b=>b.id!==84));
    assert.equal(changedBlock.court,undefined);
    const flatX=628433.5033-village[0], flatZ=village[1]-5052929.2483;
    assert.equal(roofHeights(changedBlock.roofBoxes(),village,1,0)(flatX,flatZ),-Infinity);
    for (const scale of [1,1.5,3]) {
      const height=roofHeights(place.roofBoxes(),village,scale,0);
      assert.ok(Math.abs(height(flatX,flatZ)-(37.54*scale+12.34))<.001);
      assert.ok(Math.abs(height(627907.8035-village[0],village[1]-5052464.5969)-(25.92*scale+10.06))<.001);
    }
    assert.equal(waterfrontHouses(walls.filter(b=>b.id!==84)).length,16,'skip the new flats on a changed block');
    assert.equal(spots.filter(h=>h.style==='tower').length,1);
    assert.equal(waterfrontHouses(walls.filter(b=>b.id!==141)).length, 16,'no freestanding tower without the church');
    assert.equal(spots.filter(h=>h.style==='birch').length,1);
    assert.equal(waterfrontHouses(walls.filter(b=>b.id!==719)).length, 16);
    assert.deepEqual(spots.slice(-2).map(b=>b.style),['pier','utility']);
    assert.equal(waterfrontHouses(walls.filter(b=>b.id!==2456)).length, 15, 'leave the shore alone without a match');
    assert.equal(place.clear.length, before[0] + 35);
    assert.ok(place.solids.length > before[1]);
    assert.equal(waterfrontHouses([]).length, 0);
    const newBoxes = spots.map(h => ({ x:h.e, y:h.n, axisDeg:h.az, length:8, width:6 }));
    assert.equal(waterfrontHouses([...walls,...newBoxes]).length, 0, 'skip a later mapped roof');
    assert.equal(waterfrontHouses([...walls,newBoxes[0]]).length, 16);
    // Sample the actual roof corners, eaves and projections of every infill.
    const clearance=roofHeights(place.roofBoxes(),village,1.5,-.2);
    for (const h of spots) {
      const mesh = new Kit(low,village,()=>assert.fail('fixed roof'),true,low);
      granvilleHouses(mesh,[h],1.5,-.2);
      for (const part of mesh.parts.get(null)) {
        const pos=part.attributes.position;
        for (let i=0;i<pos.count;i++) {
          // The poured entrance pad extends beyond the apartment roof at grade.
          if (pos.getY(i)<=-.2+(h.floor+.2)*1.5+.04) continue;
          assert.ok(pos.getY(i)<=clearance(pos.getX(i),pos.getZ(i))+.001, h.style+' drone clearance at '+pos.getY(i));
        }
        part.dispose();
      }
    }
    const seats = new Kit(low, village, () => assert.fail('fixed survey floors'), true, low);
    const apartments = new Kit(low, village, () => assert.fail('fixed apartment floor'), true, low);
    granvilleHouses(apartments,block,1.5,-.2);
    assert.deepEqual([...apartments.parts.keys()],[null]);
    const buildingParts = apartments.parts.get(null);
    const apartmentTriangles = buildingParts.reduce((total,g)=>total+g.attributes.position.count/3,0);
    console.log('MacQuarrie apartment',apartmentTriangles,'triangles');
    assert.ok(apartmentTriangles<(low ? 600 : 1000));
    for(const shape of buildingParts) {
      assert.ok(shape.attributes.position.array.every(Number.isFinite));
      shape.dispose();
    }
    const agency = new Kit(low, village, () => assert.fail('fixed office floor'), true, low);
    granvilleHouses(agency, office, 1.5, -.2);
    assert.deepEqual([...agency.parts.keys()],[null]);
    const officeParts = agency.parts.get(null);
    assert.ok(officeParts.reduce((total,g)=>total+g.attributes.position.count/3,0)<200);
    for (const shape of officeParts) {
      assert.ok(shape.attributes.position.array.every(Number.isFinite));
      shape.dispose();
    }
    const homes = new Kit(low,village,()=>assert.fail('fixed Spruce floors'),true,low);
    granvilleHouses(homes,spruce,1.5,-.2);
    const parts=homes.parts.get(null), triangles=parts.reduce((sum,g)=>sum+g.attributes.position.count/3,0);
    assert.ok(triangles>100 && triangles<(low?460:935),'Spruce houses '+triangles+' triangles');
    for(const g of parts)g.dispose();
    const returns = new Kit(low,village,()=>assert.fail('fixed return floors'),true,low);
    granvilleHouses(returns,shoreHomes,1.5,-.2);
    assert.deepEqual([...returns.parts.keys()],[null]);
    const extra=returns.parts.get(null);
    const shoreTriangles=extra.reduce((sum,g)=>sum+g.attributes.position.count/3,0);
    assert.ok(shoreTriangles>120 && shoreTriangles<(low?340:520),'Maclean and Tupper roofs '+shoreTriangles+' triangles');
    for(const g of extra)g.dispose();
    granvilleHouses(seats, spots.filter(h=>!shoreHomes.includes(h) && h.style!=='chiavari' && h.style!=='flats' && h.style!=='office' && !spruce.includes(h)), 1.5, -.2);
    assert.deepEqual([...seats.parts.keys()], [null]);
    const shapes = seats.parts.get(null);
    const houseTriangles=shapes.reduce((total,g) => total + g.attributes.position.count / 3, 0);
    console.log('five houses, church tower and two pier sheds', houseTriangles, 'triangles');
    assert.ok(houseTriangles < (low ? 1300 : 1900));
    for (const g of shapes) {
      for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite));
      g.dispose();
    }
    for (const h of spots) {
      const c = place.world(h.e,h.n);
      assert.ok(Math.hypot(c.x-place.centre.x,c.z-place.centre.z) < place.reach);
      assert.ok(place.clear.some(([x,z,u,v]) => c.x>x && c.x<u && c.z>z && c.z<v));
    }
    assert.equal(kit.lamps.filter(l => l.kind==='plain-lantern').length,26);
    const roadCentre = data.roads.find(r => r.id===49).pts;
    const world = new SceneRoad(roadCentre.map(([e,n]) => [e-village[0],village[1]-n]),0,1);
    for (const m of [32, 128, 276, 597, 797, 920, 1071]) {
      const pose = {};
      world.at(m, 0, pose);
      const hit = kit.streetFinish.surface(pose.x,pose.z);
      assert.ok(hit && hit.kind===2 && hit.half>3.65);
    }
    const signs = kit.signs.filter(s=>s.road==='Granville Street' && s.kind==='stop');
    assert.ok(signs.length>=2);
    const fronts = new Kit(low,village,()=>assert.fail('use the building floor'),true,low);
    const styles=pack.overrides;
    const faces=clearBuildingsForRoads(fitted,village,data.roads).map(w=>({ ...w,eave:styles[w.id]?.eave??w.eave,ridge:styles[w.id]?.ridge??w.ridge }));
    const names=granvilleFronts(fronts,faces,2,-.2);
    assert.deepEqual(names,['veranda','apartment','green','bank','inn','hall','red','blue','whitePorch','yellow','paleBlue','whiteShutters','twinGables','blueShed']);
    assert.deepEqual([...fronts.parts.keys()],[null]);
    for (const g of fronts.parts.get(null)) {
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      assert.ok(g.attributes.snowHeight.array.every(Number.isFinite));
      g.dispose();
    }
    // Both Granville bungalows have three shuttered windows on the ground floor.
    for (const [id,name] of [[1148,'paleBlue'],[1149,'whiteShutters']]) {
      const house=faces.find(b=>b.id===id);
      const trim=new Kit(low,village,()=>assert.fail('use the bungalow floor'),true,low);
      assert.deepEqual(granvilleFronts(trim,[house],2,-.2),[name]);
      let panes=0;
      for (const g of trim.parts.get(null)) {
        g.computeBoundingBox();
        const {min,max}=g.boundingBox;
        assert.ok(max.y-trim.base<house.eave,name+' trim above eaves');
        if (new THREE.Color().fromBufferAttribute(g.getAttribute('color'),0).getHex()===0x536b74) {
          assert.ok(min.y-trim.base>.65 && max.y-trim.base<2.55,name+' ground floor window');
          panes++;
        }
        g.dispose();
      }
      assert.equal(panes,3,name+' windows');
    }
    const east = new Kit(low,village,()=>assert.fail('use surveyed floors'),true,low);
    assert.equal(paintFronts(east,faces,1.5,-.2),7);
    assert.deepEqual([...east.parts.keys()],[null]);
    for (const g of east.parts.get(null)) {
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      assert.ok(g.attributes.snowHeight.array.every(Number.isFinite));
      g.dispose();
    }
    const omitted = new Kit(low,village,()=>0);
    assert.deepEqual(granvilleFronts(omitted,faces.map(b=>({...b,x:b.x+3})),1,0),[]);
    assert.equal(paintFronts(omitted,faces.map(b=>({...b,axisDeg:b.axisDeg+1})),1,0),0);
    assert.equal(omitted.parts.size,0);
    const houses = new Kit(low, village, () => assert.fail('fixed Church Street floors'), true, low);
    const ids = [];
    assert.deepEqual(churchFronts(houses,faces,1.5,-.2,b => ids.push(b.id)),['centre','brick','portico','greenCross']);
    assert.deepEqual(ids,[324,405,1207,213]);
    assert.deepEqual([...houses.parts.keys()],[null]);
    const frontsOnChurch = houses.parts.get(null);
    const churchTris = frontsOnChurch.reduce((n,g)=>n+g.attributes.position.count/3,0);
    assert.ok(churchTris>120 && churchTris<=(low ? 270 : 370));
    for(const g of frontsOnChurch){
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      g.dispose();
    }
    assert.deepEqual(churchFronts(omitted,faces.map(b=>({...b,eave:b.eave+1})),1,0),[]);
    assert.deepEqual(churchFronts(omitted,[...faces,...faces],1,0),[]);
    assert.deepEqual(churchFronts(omitted,faces.map(b=>({...b,axisDeg:b.axisDeg+1})),1,0),[]);
    assert.equal(omitted.parts.size,0);
    const campus = new Kit(low,village,()=>assert.fail('use the building floor'),true,low);
    const wings=[];
    campusFronts(campus,faces,1.5,-.2,b=>wings.push(b.id));
    assert.deepEqual(wings,[3275,65,3194]);
    const campusPanels=campus.parts.get(null);
    assert.ok(campusPanels.reduce((n,p)=>n+p.attributes.position.count/3,0)<440);
    for (const p of campusPanels) { assert.ok(p.attributes.position.array.every(Number.isFinite));p.dispose(); }
    campusFronts(omitted,[...faces,...faces],1,0,()=>assert.fail('ambiguous campus'));
    campusFronts(omitted,faces.filter(b=>b.id!==65 && b.id!==3275),1,0,()=>assert.fail('missing wing'));
    const shops = new Kit(low,village,()=>assert.fail('anchored fronts'),true,low);
    const civic = faces.find(b=>b.id===771);
    assert.deepEqual(blockFronts(shops,faces.filter(b=>b!==civic),1.5,-.2),['cafe','brownOffice']);
    const courthouse = new Kit(low,village,()=>assert.fail('anchored lobby'),true,low);
    assert.deepEqual(blockFronts(courthouse,[civic],1.5,-.2),['courthouse']);
    const lobby = courthouse.parts.get(null);
    const lobbyTriangles=lobby.reduce((n,g)=>n+g.attributes.position.count/3,0);
    assert.ok(lobbyTriangles>160 && lobbyTriangles<230,'windows and stone lettering use '+lobbyTriangles+' triangles');
    for (const g of lobby) {
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      g.dispose();
    }
    assert.deepEqual(blockFronts(omitted,[...faces,...faces],1.5,-.2),[]);
    const surveyedLots = townStreets(data.roads,village,low,origin,faces);
    const standing=faces.filter(b=>!styled.goneIds.has(b.buildingId??b.id));
    const occupied = townStreets(data.roads,village,low,origin,standing);
    // Some lot corrections only load with their shops. Check the
    // planting against the complete ground layer, too.
    for(const p of occupied.hedges) {
      const root=[p.x+village[0],village[1]-p.z];
      assert.ok(!occupied.lots.some(lot=>inCemetery(root,[...lot.ring,lot.ring[0]])),
        'keep shop parking clear of hedges at '+root);
    }
    const shopRows=[38,6,6,8,2,2,2,24];
    assert.deepEqual(occupied.bays.map(row=>row.length),[8,10,6,...shopRows,12,13,1,3,3,2,1]);
    assert.deepEqual(surveyedLots.bays.map(row=>row.length),[10,6,...shopRows,12,13,1,3,3,2,1]);
    assert.deepEqual(kit.bays.map(row=>row.length),[10]);
    const unityRow=standing.find(b=>b.id===144);
    const withoutShed=standing.filter(b=>b!==unityRow);
    assert.equal(townStreets([trainingRoad],village,low,origin,withoutShed).bays.length,0);
    const extraUnit={...unityRow,x:629576,y:5052222,width:10,length:12,id:9001};
    assert.equal(townStreets([trainingRoad],village,low,origin,[...standing,extraUnit]).bays.length,0);
    const stock=occupied.stock;
    assert.equal(stock?.length,30);
    assert.equal(stock.filter(q=>q.kind==='trailer').length,4);
    assert.equal(kit.stock,undefined);
    assert.ok(occupied.play);
    assert.equal(surveyedLots.play,undefined,'leave out the bin if the former building is present');
    // Keep all parts of an object together if the surveyed land changes.
    const newRoad={...rows[0],id:-81,name:'New lane',pts:[[629059,5052017],[629184,5051984]]};
    const changedYard=townStreets([...data.roads,newRoad],village,low,origin,standing);
    assert.equal(changedYard.stock,undefined);
    assert.ok(changedYard.play);
    const infill={...faces[0],id:-53,x:629095,y:5052186,length:4,width:5};
    assert.equal(townStreets(rows,village,low,origin,[infill]).play,undefined);
    assert.equal(townStreets(rows,village,low,origin,
      [...faces,{...infill,x:629157,y:5051988}]).stock,undefined);
    for(const [e,n] of [[628995.43,5052075.75],[628998.1,5052064.68],[628999.58,5051985.66],
        [629014.15,5052022.73],[629064.58,5051999.62],[629113.84,5051975.8],
        [629163.11,5051952.33],[629213.04,5051927.87]]) {
      assert.equal(occupied.lamps.filter(p=>Math.hypot(p.east-e,p.north-n)<.05).length,1,
        'keep the measured yard lamp at '+[e,n]);
    }
    const atEntrance=plan=>plan.lamps.some(p=>p.east===628995.43 && p.north===5052075.75);
    assert.ok(atEntrance(occupied));
    assert.ok(!atEntrance(townStreets(rows,village,low,origin,
      [...standing,{...infill,x:628995.43,y:5052075.75}])));
    const entranceLane={...newRoad,pts:[[628993,5052073],[628998,5052078]]};
    const entrancePlan=townStreets([...rows,entranceLane],village,low,origin,standing);
    assert.ok(entrancePlan.stock && !atEntrance(entrancePlan));
    const materials=new Kit(low,village,()=>assert.fail('use surveyed slab heights'),true,low);
    yardFixtures(materials,stock,1.5,-.2);
    const frames=materials.parts.get(null);
    const addedTris=frames.reduce((t,g)=>t+g.attributes.position.count/3,0);
    assert.ok(addedTris>650 && addedTris<2100);
    assert.equal(materials.parts.size,1);
    for (const g of frames) {
      for (const attribute of Object.values(g.attributes))assert.ok(attribute.array.every(Number.isFinite));
      g.dispose();
    }
    const footprints=[];
    for(const {kind,x,z,width,depth} of stock) {
      if(kind==='board')continue;
      const [e,n]=yardPoint(centreFrame,x,z);
      const wall=occupied.walls.find(w=>Math.hypot(w.x+village[0]-e,village[1]-w.z-n)<.005);
      assert.deepEqual([wall?.half,wall?.halfWidth],[width/2,depth/2]);
      const footprint=bounds({x:e,y:n,length:width,width:depth,axisDeg:centreFrame.az});
      for(const other of footprints)assert.ok(!overlap(footprint,other),'separate yard storage');
      for(const b of built) {
        if(Math.hypot(e-b.x,n-b.y)>Math.hypot(b.length,b.width)/2+12)continue;
        assert.ok(!overlap(footprint,bounds(b)),'storage clears building '+b.id);
      }
      footprints.push(footprint);
    }
    const markers=occupied.surfaces.filter(s=>s.street==='Dealer signs');
    assert.ok(markers.length>60);
    for (const m of markers) {
      assert.equal(m.heights.length,m.points.length);
      assert.ok(m.heights.every(Number.isFinite));
    }
    const signFeet=[];
    for(const [x,y,count] of [[629717.91,5052652.4,1],[629639.88,5052701.75,2],[629691.9,5052636.44,1]]) {
      const bases=occupied.walls.filter(w=>Math.hypot(w.x+village[0]-x,village[1]-w.z-y)<1.37);
      assert.equal(bases.length,count);
      for(const w of bases) signFeet.push(bounds({x:w.x+village[0],y:village[1]-w.z,length:2*w.half,width:2*w.halfWidth,axisDeg:w.heading*180/Math.PI}));
    }
    const sales=occupied.bays.slice(3,3+shopRows.length).flat();
    assert.equal(sales.length,88);
    const vehicles=[];
    for(const car of sales) {
      const [length,width]=[[4.5,1.8],[4.7,1.9],[5.7,2]][car.type];
      const x=car.x+village[0],y=village[1]-car.z;
      const footprint=bounds({x,y,length,width,axisDeg:car.heading*180/Math.PI});
      for(const other of signFeet.concat(vehicles))assert.ok(!overlap(footprint,other),'keep stalls clear of signs and cars');
      for(const b of built) {
        if(Math.hypot(x-b.x,y-b.y)>Math.hypot(b.length,b.width)/2+7)continue;
        assert.ok(!overlap(footprint,bounds(b)),'display rows clear of building '+b.id);
      }
      vehicles.push(footprint);
    }
    assert.equal(occupied.surfaces.filter(s=>s.street==='Building Centre').length,249);
    for (const car of occupied.bays.flat()) {
      assert.ok([0,1,2].includes(car.type));
      const edge=occupied.streetFinish.surface(car.x,car.z);
      assert.ok(!edge || edge.dist-edge.half>3,'visitor car clear of street');
    }
    const depot = (plan,street)=> plan.surfaces.filter(r=>r.street===street && r.heights?.some(y=>y>3));
    assert.equal(depot(surveyedLots,'Pitt Street').length,0,'skip the drive-through when an old roof still covers it');
    for(const name of ['Kennedy Street','Pitt Street']) {
      assert.ok(depot(occupied,name).length>3);
      assert.equal(depot(kit,name).length,0,'no freestanding fixtures when the building is absent');
    }
    for (const wall of occupied.walls) {
      const known=kit.walls.some(w=>w.x===wall.x && w.z===wall.z);
      if (known) continue;
      const edge=occupied.streetFinish.surface(wall.x,wall.z);
      assert.ok(!edge || edge.dist-edge.half>.6, 'new fixture by an intersection '+wall.x);
    }
    // An approach along the long axis used to miss the short end
    // because the broad phase used only the rectangle's shorter half.
    const lotSite=new PortHawkesburySite(village);
    lotSite.streetWalls=occupied.walls;
    const model=new PortHawkesbury(lotSite,{exag:1,seaLevel:0},low,[],[],[]);
    const [yardE,yardN]=yardPoint(centreFrame,-130,7.4);
    const angle=centreFrame.az*Math.PI/180;
    for(const spec of [undefined,BIKE_SPEC])for(const side of [-1,1]) {
      const x=yardE-village[0]+side*5.75*Math.cos(angle);
      const z=village[1]-yardN+side*5.75*Math.sin(angle);
      const car={x,z,y:0,heading:angle-side*Math.PI/2,speed:0,vx:0,vz:0,spec};
      model.resolveSolids(car);
      assert.ok(Math.hypot(car.x-x,car.z-z)>1,'both ends of the long stack stop the vehicle');
    }
    // Drive through the gap under the sign. The poles must stop the car.
    for(const offset of [-2.49,0,2.49]) {
      const [e,n]=yardPoint(centreFrame,-158.73+offset,14.01);
      const x=e-village[0],z=village[1]-n;
      const car={x,z,y:0,heading:angle+Math.PI/2,speed:0,vx:0,vz:0};
      model.resolveSolids(car);
      assert.equal(Math.hypot(car.x-x,car.z-z)>.1,offset!==0);
    }
    const centreScene=new PortHawkesbury(lotSite,{exag:1,seaLevel:0},low,[],[],standing);
    const [bodyOfShop,porchOfShop]=standing.filter(b=>b.buildingId===119);
    for(const shop of [bodyOfShop,porchOfShop]){
      const x=shop.x-village[0],z=village[1]-shop.y;
      for(const smash of [true,false]){
        const car={x,z,y:0,heading:angle,speed:0,vx:0,vz:0,crashDrive:smash?{displace:()=>false}:undefined};
        centreScene.resolveSolids(car);
        assert.equal(Math.hypot(car.x-x,car.z-z)>1,!smash,'only the damage system handles an active breach');
      }
    }
    const long=295*Math.PI/180, dx=Math.sin(long), dz=-Math.cos(long);
    const middleX=628152.08-village[0]- .09*dz+24.18*dx;
    const middleZ=village[1]-5052701.47+ .09*dx+24.18*dz;
    for (const [spec,d] of [[BIKE_SPEC,3],[undefined,4.35]]) for (const sign of [-1,1]) {
      const x=middleX+sign*d*dx, z=middleZ+sign*d*dz;
      const car={x,z,y:0,heading:long+(sign>0 ? Math.PI:0),speed:4,vx:-sign*4*dx,vz:-sign*4*dz,spec};
      model.resolveSolids(car);
      assert.ok(sign*((car.x-x)*dx+(car.z-z)*dz)>.45,'clear the short end of the parking island');
      assert.ok(Math.abs(car.speed)<.1,'end-on contact stops the vehicle');
    }
    // A lamp is a breakable roadside prop. Exercise the same static
    // contact and roadside hit order as the drive before resetting it.
    const visitLights=occupied.lamps.filter(l=>[6.3,7.68,8.43].includes(l.height));
    assert.equal(visitLights.length,14);
    for (const light of visitLights) {
      const [cluster]=StreetLanterns.clusters([light],village,terrain,true,low);
      const pole=cluster.lamps[0];
      cluster.update(pole);
      let hits=0;
      const damage=new RoadsideDamage(terrain,null,null,null,cluster,{smash:()=>hits++});
      const heading=(light.height===6.3?43.4:light.height===7.68?205:40)*Math.PI/180;
      const u=Math.sin(heading),w=-Math.cos(heading);
      const car={x:pole.x-2.37*u,z:pole.z-2.37*w,y:3,heading,vx:16*u,vz:16*w,speed:16,spec:CAR_SPEC};
      model.resolveSolids(car);
      damage.step(1/60,car);
      assert.equal(hits,1,'parking lot lamp should tip at '+light.east);
      assert.ok(cluster.fallen.has(0));
      damage.reset();
      assert.equal(cluster.fallen.size,0);
      cluster.dispose();
    }
    const cafePieces=shops.parts.get(null);
    const shopTriangles=cafePieces.reduce((n,g)=>n+g.attributes.position.count/3,0);
    assert.ok(shopTriangles>140 && shopTriangles<200, 'fixed shops use '+shopTriangles+' triangles');
    for(const g of cafePieces){
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      g.dispose();
    }
    const station = new Kit(low,village,()=>assert.fail('Hiram wall floors'),true,low), fittedIds=[];
    const fittedHiram = hiramFronts(station,faces,1.5,-.2,b=>fittedIds.push(b.id));
    assert.deepEqual(fittedHiram,['fireHall','pillars','whiteFlats','greyFlats','nearPair','farPair']);
    assert.deepEqual(fittedIds,[11,1318,1341,853,1226,1225]);
    assert.deepEqual(hiramFronts(omitted,[...faces,...faces],1,0),[]);
    const fireParts=station.parts.get(null);
    const fireTriangles=fireParts.reduce((n,g)=>n+g.attributes.position.count/3,0);
    assert.ok(fireTriangles>350 && fireTriangles<(low?920:1520),'Hiram fronts '+fireTriangles+' triangles');
    for(const g of fireParts){assert.ok(g.attributes.position.array.every(Number.isFinite));g.dispose();}
    const streetside = new Kit(low, village, () => assert.fail('anchored fronts'), true, low);
    const attached = [];
    neighbourhoodFronts(streetside, faces, 1.5, -.2, b=>attached.push(b.id));
    assert.deepEqual(attached, [141,1193,1126,1127,1128,1130,2491]);
    const finishes=streetside.parts.get(null);
    assert.ok(finishes.reduce((n,g)=>n+g.attributes.position.count/3,0)<480);
    for (const g of finishes) {
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      g.dispose();
    }
    assert.deepEqual(neighbourhoodFronts(omitted,faces.map(b=>({...b,eave:b.eave+1})),1,0),[]);
    const panels = new Kit(low, village, () => assert.fail('fronts use the survey floor'), true, low);
    const drawn = reevesFronts(panels, faces, 1.5, -.2);
    assert.equal(drawn.length, 9);
    assert.deepEqual([...panels.parts.keys()], [null], 'share the existing west colour mesh');
    const meshes = panels.parts.get(null);
    assert.ok(meshes.reduce((n, g) => n + g.attributes.position.count / 3, 0) < (low ? 460 : 840));
    for (const g of meshes) {
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      assert.ok(g.attributes.snowHeight.array.every(Number.isFinite));
      g.dispose();
    }
    const moved = new Kit(low, village, () => 0);
    assert.deepEqual(reevesFronts(moved, walls.map(w => ({ ...w, width: w.width + .7 })), 1, 0), []);
    assert.equal(moved.parts.size, 0);
    const roadLines = [...data.roads];
    kit.applyToRoads(roadLines);
    assert.equal(courts.length,11);
    for(const court of courts){
      const road=roadLines.find(r=>r.name===court.name);
      const prior=data.roads.find(r=>r.id===road.id);
      assert.equal(prior.kind,4);
      assert.equal(road.kind,2);
      assert.deepEqual(road.pts,court.centreline);
      assert.ok(road.halfWidth>2.5 && road.halfWidth<4.3,court.name+' width');
      for(let j=1;j<road.pts.length-1;j++){
        const [e,n]=road.pts[j];
        const patch=kit.streetFinish.surface(e-village[0],village[1]-n);
        assert.ok(patch?.kind===2 && patch.dist<.75 && patch.half>2.5,court.name+' contact '+j);
      }
    }
    const missed=data.roads.filter(r=>r.name!=='Gillis Cres');
    const missing=townStreets(missed,village,low,origin);
    const oldLines=[...missed];missing.applyToRoads(oldLines);
    assert.ok(!missing.signs.some(s=>courts.some(c=>c.name===s.road)));
    assert.ok(oldLines.filter(r=>courts.some(c=>c.name===r.name)).every(r=>r.kind===4));
    const surveyed=roadLines.filter(r=>courts.some(c=>c.name===r.name));
    const extension=surveyed.find(r=>r.name==='Queen Street Extension');
    assert.deepEqual(surveyed.find(r=>r.name==='Trainor Drive').pts[0],extension.pts.at(-1));
    for (const lane of surveyed) {
      const nodes=surveyed.filter(r=>r!==lane).flatMap(r=>r.pts);
      assert.ok([lane.pts[0],lane.pts.at(-1)].some(p=>nodes.some(q=>p[0]===q[0]&&p[1]===q[1])),
        lane.name+' joins a lane at a common vertex');
    }
    const carry=roadLines.filter(r=>r.deckSection);
    assert.deepEqual(carry.map(r=>r.id).sort(),[106,107]);
    const bridgeLand={...terrain,manifest:load('manifest'),exag:1,seaLevel:0,
      surfaceAt:()=>({level:8,height:3,kind:2}),paved:{streetFinish:kit.streetFinish}};
    const crossings=new Roads({...data,roads:roadLines},village,bridgeLand);
    for(const [east,north] of [[628422.09,5051628.63],[628529.84,5051787.71]]) {
      const bed=kit.streetFinish.surface(east-village[0],village[1]-north);
      assert.ok(bed && bed.dist<.3 && bed.half===2.6 && bed.kind===3,'gravel under each paved deck');
      const bytes=new Uint8ClampedArray([128,72,2,0]);
      paintSiteSurface(bytes,0,bed,128,.1,.05);
      assert.deepEqual(Array.from(bytes.slice(1,3)),[52,3]);
    }
    // The two extensions use their own flare widths rather than the
    // fixed width of the long road they join.
    const name=(east,north)=>crossings.nameAt(east-village[0],village[1]-north);
    for (const [inner,outer] of [
      [[628416.5,5051574],[628421.5,5051574]],
      [[628478.91,5051749.87],[628476.62,5051751.81]],
      [[628608.07,5051860.75],[628606.24,5051863.12]],
    ]) {
      assert.equal(name(...inner),'Industrial Park Road','inside the flared approach');
      assert.equal(name(...outer),null,'outside the flared approach');
    }
    const checkAsphalt=span=>{
      // The mesh extends onto both banks. Stripes, rails and the sides
      // stay in their own colours on the entire span.
      const brush=span.geometry.getAttribute('approach');
      const limit=span.triangleDeck.length*3, counts=[0,0,0];
      assert.ok(brush.count>limit);
      for(let i=0;i<brush.count;i++){
        if(i>=limit){assert.equal(brush.getX(i),0);continue;}
        assert.equal(brush.getX(i),2,'the surveyed asphalt continues across the railway');
        assert.ok(Math.abs(brush.getW(i)-.143)<1e-6 && Math.abs(brush.getZ(i)-span.width)<.001);
        counts[span.triangleDeck[Math.floor(i/3)]]++;
      }
      assert.ok(counts.every(n=>n>0));
    };
    const decks=crossings.modern.spans.filter(span=>span.road.deckSection);
    assert.equal(decks.length,2);
    for(const span of decks) {
      const west=span.road.sourceRoad===107, midpoint=crossings.modern.at(span,span.length/2);
      assert.ok(Math.abs(span.length-(west?67:55))<.01);
      assert.ok(span.width>8.5 && span.road.deckSection.lines.some(l=>l[5]));
      for (const side of [-7,-2,2,7]) {
        const x=midpoint.x+midpoint.nx*side,z=midpoint.z+midpoint.nz*side;
        assert.ok(crossings.deckHeight(x,z)>3,'outside lane remains on top at a railway crossing');
      }
      assert.ok(span.start && span.end);
      checkAsphalt(span);
      span.geometry.dispose();
    }
    // Neither a disabled or missing paving pack nor a style with its
    // own lane colours should change the deck alone.
    for(const [paved,styled]of [[null,false],[{},false],[bridgeLand.paved,true]]){
      const saved=artTags.on;
      try{
        artTags.on=styled;
        const base=new Roads({...data,roads:roadLines},village,{...bridgeLand,paved});
        const normal=base.modern.spans.filter(span=>span.road.deckSection);
        assert.equal(normal.length,2);
        for(const span of normal){
          const p=base.modern.at(span,span.length/2);
          assert.ok(base.deckHeight(p.x,p.z)>3);
          const brush=span.geometry.getAttribute('approach');
          for(let j=0;j<span.triangleDeck.length*3;j++)assert.notEqual(brush.getX(j),2);
          span.geometry.dispose();
        }
      }finally{artTags.on=saved;}
    }
    const west=BRIDGE_CROSSINGS.find(c=>c.area==='pointtupper' && c.road===107);
    const explicit={...west,bridge:true,id:-1000000,washboard:false};
    for (const match of [true,false]) {
      const baked=match?explicit:{...explicit,pts:explicit.pts.slice(1)};
      const withSpan=new Roads({roads:roadLines,bridgeSpans:[baked]},village,bridgeLand);
      const carried=withSpan.modern.spans.filter(span=>span.road.sourceRoad===107);
      assert.equal(carried.length,1);
      const span=carried[0], p=withSpan.modern.at(span,span.length/2);
      assert.equal(!!span.road.deckSection,match);
      if(match){
        assert.ok(Math.abs(span.length-67)<.01);
        for(const side of [-7,7])assert.ok(withSpan.deckHeight(p.x+p.nx*side,p.z+p.nz*side)>3);
        checkAsphalt(span);
        span.geometry.dispose();
      }else assert.equal(span.road.halfWidth,explicit.halfWidth);
    }
    assert.equal(roadLines.find(r=>r.id===107).halfWidth,3.6,'do not widen the road all the way to Point Tupper');
    for(const change of [r=>r.id===104?{...r,bridge:true}:r,r=>r.id===106?{...r,pts:r.pts.slice(1)}:r]) {
      const revised=data.roads.map(change), safe=townStreets(revised,village,low,origin);
      safe.applyToRoads(revised);
      assert.ok(!revised.some(r=>r.deckSection),'recheck a changed bridge before widening');
    }

    const junction = sydneyCorner(data.roads,village);
    assert.ok(junction);
    const sydney = roadLines.find(r=>r.id===junction.updated.id);
    assert.deepEqual(sydney.pts[0], [628175.98,5052130.08]);
    assert.ok(roadCentre.some(p => p[0]===sydney.pts[0][0] && p[1]===sydney.pts[0][1]));
    assert.deepEqual(data.roads.find(r=>r.id===sydney.id).pts[0],[628128.21,5052137.24]);
    assert.deepEqual(sydney.pts.slice(17),junction.road.pts.slice(25));
    assert.equal(sydneyCorner(roadLines,village),undefined,'leave a newer junction intact');
    assert.equal(sydneyCorner([...data.roads,junction.road], village),undefined);
    const prior={kind:'stop',road:'Granville Street',at:[628119.58,5052138.57],bearing:98,side:1};
    assert.deepEqual(kit.withRoadSigns([prior])[0].at,[628161.38,5052128]);
    const revised = townStreets(roadLines,village,low,origin);
    assert.deepEqual(revised.withRoadSigns([prior])[0].at,[628161.38,5052128]);
    const noSydney = townStreets(roadLines.filter(r=>r.name!=='Sydney Road'),village,low,origin);
    const reversed = townStreets(data.roads.map(r=>r.name==='Sydney Road'?{...r,pts:[...r.pts].reverse()}:r),village,low,origin);
    function junctionStops(plan) {
      return plan.surfaces.filter(p=>p.street==='Granville Street' &&
        [1684.6,1709].some(m=>Math.abs(p.station-m)<.01)).length;
    }
    for (const plan of [kit,revised]) assert.equal(junctionStops(plan),2);
    for (const plan of [noSydney,reversed]) {
      assert.equal(junctionStops(plan),0,'no paint for an unmatched approach');
      const remaining=plan.signs.filter(s=>s.road==='Granville Street'&&s.kind==='stop');
      // Only a raw pair of bridge approaches activates the north stop.
      // Compare each case to its own land with the Sydney arm present.
      const before=plan===noSydney ? revised.signs.filter(s=>s.road==='Granville Street'&&s.kind==='stop') : signs;
      assert.equal(remaining.length,before.length-1);
      assert.deepEqual(remaining,before.filter(s=>Math.hypot(s.at[0]-628175.98,s.at[1]-5052130.08)>24));
      assert.deepEqual(plan.withRoadSigns([prior])[0].at,[628118.92,5052133.44]);
    }
    const absent = townStreets(roadLines.filter(r=>r.name!=='Granville Street'),village,low,origin);
    assert.equal(absent.withRoadSigns([prior])[0],prior);
    const sydneyStops=kit.signs.filter(q=>q.road==='Sydney Road' && q.kind==='stop');
    assert.equal(sydneyStops.length,2);
    assert.equal(sydneyStops.filter(q=>q.at[0]<628200).length,1);
    const newBend = reevesBend(data.roads,village);
    assert.ok(newBend);
    const upper = roadLines.find(r=>r.id===newBend.road.id);
    assert.deepEqual(upper.pts[0],[628729.5,5052474.5]);
    assert.ok(newBend.reeves.pts.includes(upper.pts[0]));
    assert.deepEqual(upper.pts.slice(30),newBend.road.pts.slice(28));
    checkSydneyTrail(data,kit,village,low,origin,upper,crossings,newBend.road);
    assert.equal(reevesBend([...data.roads,newBend.road],village),undefined);
    assert.equal(reevesBend(roadLines,village),undefined);
    for(const pts of [upper.pts,[...upper.pts].reverse()]) {
      const mixed = [...data.roads,{...upper,id:9001,pts}];
      assert.equal(reevesBend(mixed,village),undefined,'keep existing Sydney cut');
      const plan = townStreets(mixed,village,low,origin);
      const original = mixed.find(r=>r.id===newBend.road.id);
      plan.applyToRoads(mixed);
      assert.deepEqual(mixed.find(r=>r.id===original.id).pts,original.pts);
      assert.equal(plan.walkOpenings.length,3);
    }
    assert.equal(reevesBend(data.roads.filter(r=>r!==newBend.reeves),village),undefined);
    assert.equal(newBend.clearing.surface(628709-village[0],village[1]-5052501)?.kind,0);
    assert.equal(newBend.clearing.surface(628689.15-village[0],village[1]-5052493.56),null);
    for (const [e,n] of upper.pts.slice(4,36)) {
      const f=kit.streetFinish.surface(e-village[0],village[1]-n);
      assert.ok(f?.kind===2 && f.dist<f.half-1.4,'curved Sydney lane');
    }
    const highway=roadLines.find(r=>r.id===91);
    const bypass=roadLines.find(r=>r.id===73);
    for (const side of [-1,1]) {
      assert.ok(Math.abs(railOffset(highway,side,530))>10.5);
      assert.ok(Math.abs(railOffset(highway,side,1210))>8.4);
      assert.equal(railOffset(highway,side,2300),railOffset(data.roads.find(r=>r.id===91),side));
      assert.equal(railOffset(bypass,side,1550),railOffset(data.roads.find(r=>r.id===73),side));
      assert.ok(Math.abs(railOffset(bypass,side,3321))>7.5);
    }
    assert.ok(kit.excludesPole(630145,5052762,bypass.id));
    assert.ok(!kit.excludesPole(630145,5052762,highway.id));
    assert.ok(!kit.excludesPole(630100,5051901,bypass.id));
    assert.ok(kit.buriedServices.has(68));
    assert.equal(junction.clearing.surface(628163.13-village[0],village[1]-5052144.04)?.kind,0);
    assert.equal(junction.clearing.surface(628220-village[0],village[1]-5052163),null);
    const margin = ([e,n]) => {
      const hit = kit.streetFinish.surface(e-village[0],village[1]-n);
      return hit ? hit.dist-hit.half : Infinity;
    };
    for(const id of [1136,762,664,665,1294,2913,1176,2946]) {
      const b=faces.find(f=>f.id===id),old=walls.find(f=>f.id===id);
      assert.equal(b.site.x,old.x);
      assert.equal(b.site.y,old.y);
      for (const [e,n] of b.footprint) assert.ok(margin([e,n])>=1.1,'building '+id+' over the curb');
    }
    const bank = faces.find(f=>f.id===664);
    const bankKit = new Kit(low,village,()=>0);
    assert.deepEqual(granvilleFronts(bankKit,[bank],1.5,-.2),['bank']);
    for(const g of bankKit.parts.get(null)){
      const p=g.attributes.position;
      for(let i=0;i<p.count;i++) assert.ok(margin([p.getX(i)+village[0],village[1]-p.getZ(i)])>=.6,'bank overhang');
      g.dispose();
    }
    for (const lamp of PH_ITEMS.garageLamps) assert.ok(margin(lamp)>.55,'lamp in the new Sydney approach');
    for (const ring of GARAGE_APRON) for (let i=0;i<ring.length;i++) {
      const a=ring[i],b=ring[(i+1)%ring.length];
      for(let j=0;j<=20;j++) assert.ok(margin([a[0]+(b[0]-a[0])*j/20,a[1]+(b[1]-a[1])*j/20])>-.01,'apron in the lane');
    }
    for (const [e,n] of sydney.pts.slice(0,20)) {
      const f=kit.streetFinish.surface(e-village[0],village[1]-n);
      assert.ok(f?.kind===2 && f.dist < f.half-.8,'road surface follows the full turn');
    }
    const [opening,northWalk,upperWalk] = kit.walkOpenings;
    assert.equal(kit.walkOpenings.length,4);
    const walks = load(low ? 'sidewalks-low' : 'sidewalks-desktop');
    const cached = JSON.parse(gunzipSync(Buffer.from(walks.payload,'base64')));
    const plan = readWalkPlan(low ? restoreSelectedWalk(cached) : cached, low);
    const mask = { plan, replaced:new Set() };
    Sidewalks.prototype.replaceAlong.call(mask,kit.replacedWalks);
    const fullRuns = new Set(mask.replaced);
    Sidewalks.prototype.replaceAlong.call(mask,kit.replacedWalks,[opening]);
    const cleared = [...mask.replaced].filter(i=>!fullRuns.has(i));
    assert.equal(cleared.length,6,'open both sides of the original crossing');
    for (const i of cleared) {
      const {a,b} = plan.pieces[i];
      assert.equal(a.road.id,opening.road);
      assert.equal(b.road.id,opening.road);
      for(const side of [a,b]) assert.ok(Math.hypot(side.inner[0]-628142.2,side.inner[1]-5052746.6)<14);
    }
    const south = new Set(mask.replaced);
    Sidewalks.prototype.replaceAlong.call(mask,kit.replacedWalks,[opening,northWalk]);
    const north = [...mask.replaced].filter(i=>!south.has(i));
    assert.equal(north.length,6,'two new curb returns on the campus side');
    for(const i of north) {
      const {a,b} = plan.pieces[i];
      assert.equal(a.road.id,northWalk.road);
      assert.ok([a,b].every(q=>Math.hypot(q.inner[0]-northWalk.centre[0],q.inner[1]-northWalk.centre[1])<15));
    }
    const pittMask = new Set(mask.replaced);
    Sidewalks.prototype.replaceAlong.call(mask,kit.replacedWalks,[opening,northWalk,upperWalk]);
    const upperCut = [...mask.replaced].filter(i=>!pittMask.has(i));
    assert.equal(upperCut.length,2,'clear the crossing at the new Sydney bend');
    for(const i of upperCut) {
      const {a,b}=plan.pieces[i];
      assert.ok([a,b].every(p=>p.road.id===upperWalk.road &&
        Math.hypot(p.inner[0]-upperWalk.centre[0],p.inner[1]-upperWalk.centre[1])<13));
    }
    const priorWalks=new Set(kit.replacedWalks);
    for(const id of [176,177,178])assert.ok(priorWalks.delete(id),'replace the original Pine Ridge walk '+id);
    assert.equal(priorWalks.size,12,'the Reeves approach, seven transitions and four other residential streets');
    assert.deepEqual([...kit.replacedLines],['Pine Ridge Drive']);
    const newWalks=roadLines.filter(r=>kit.replacedWalks.has(r.id));
    const reevesWalks=newWalks.filter(r=>r.name==='Reeves Street');
    assert.deepEqual(reevesWalks.map(r=>r.id).sort((a,b)=>a-b),[236,1523,1524,1525,1526,1527,1528,1529]);
    const novaWalks=newWalks.filter(r=>r.name==='Nova Crt');
    assert.equal(novaWalks.length,1);
    assert.ok(!novaWalks[0].taper && novaWalks[0].halfWidth>4.2 && novaWalks[0].halfWidth<4.6);
    const hillWalks=newWalks.filter(r=>r.name==='Straitview Street');
    assert.equal(hillWalks.length,1);
    assert.ok(!hillWalks[0].taper && Math.abs(hillWalks[0].halfWidth-4.225)<.001);
    assert.equal(kit.lamps.filter(l => l.kind === 'crossing').length, 4);
    assert.equal(kit.lamps.filter(l => l.kind === 'pennants').length, 5);
    for (const road of reevesWalks) {
      assert.ok(road.halfWidth >= 7.4 && !road.taper);
    }
    // The two ends of a court loop coincide, but its island is not
    // symmetric. Verify both input directions and both traffic lanes.
    const shoreIds = [38,267,139,108,109];
    const islandRoads=shoreIds.map(id=>data.roads.find(r=>r.id===id));
    const fittedIsland=islandRoads.slice();
    kit.applyToRoads(fittedIsland);
    const [embree,tupper,macmaster,crescent,stub]=fittedIsland;
    assert.equal(kit.signs.filter(s=>s.road==='Embree Island Road' && s.symbol==='playground').length,1);
    assert.equal(stub.kind,2);
    assert.equal(islandRoads.at(-1).kind,3,'do not mutate the surveyed road');
    assert.deepEqual(crescent.pts.at(-1),stub.pts[0]);
    assert.deepEqual(embree.pts[62],islandRoads[0].pts[62]);
    assert.ok(Math.hypot(embree.pts[62][0]-tupper.pts[0][0],embree.pts[62][1]-tupper.pts[0][1])<.2);
    assert.deepEqual(macmaster.pts[14],islandRoads[2].pts[14]);
    for(const level of [7,8]) {
      await checkCourtPavement(land,load('manifest'),kit.streetFinish,fittedIsland,null,level,kit.sites);
    }
    for (const ids of [[38,108],[267,139,109],[108,109]]) {
      const back=islandRoads.map(r=>ids.includes(r.id)?{...r,pts:[...r.pts].reverse()}:r);
      const sample=townStreets(back,village,low,origin);
      sample.applyToRoads(back);
      back.forEach((r,i)=>{
        const target=fittedIsland[i];
        assert.deepEqual(r.pts,ids.includes(r.id)?[...target.pts].reverse():target.pts);
        assert.equal(r.kind,target.kind);
      });
    }
    const revisedStub=islandRoads.slice(3).map(r=>r.id===108 ? {...r,pts:r.pts.slice(0,-1)} : r);
    const unfit=revisedStub.slice();
    townStreets(revisedStub,village,low,origin).applyToRoads(unfit);
    assert.deepEqual(unfit,revisedStub,'recheck the two-piece road if the junction changes');

    for(const id of [108,109])for(const reverse of [false,true]) {
      const drift=islandRoads.slice(3).map(r=>{
        const pts=r.pts.slice();
        if(id===r.id) {
          const i=id===108?pts.length-1:0;
          pts[i]=[pts[i][0],pts[i][1]+.95];
        }
        return {...r,pts:reverse ? pts.reverse() : pts};
      });
      const unchanged=drift.slice();
      townStreets(drift,village,low,origin).applyToRoads(unchanged);
      assert.deepEqual(unchanged,drift,'leave a disconnected stub alone in both directions');
    }

    const eastIds=new Set([7,8,15,16,36,37,64,179]);
    const suburb=data.roads.filter(r=>eastIds.has(r.id));
    assert.equal(suburb.length,eastIds.size);
    const directions=new Map();
    for(const reverse of [false,true]) {
      const input=suburb.map(r=>({...r,pts:reverse ? [...r.pts].reverse() : r.pts}));
      const fitted=townStreets(input,village,low,origin);
      const roads=input.slice();fitted.applyToRoads(roads);
      assert.deepEqual(fitted.buriedServices,eastIds);
      assert.equal(fitted.lamps.length,22);
      if(!reverse)for(const level of [7,8]) {
        await checkCourtPavement(land,load('manifest'),kit.streetFinish,roads,fitted.lamps,level);
      }
      for(const patch of fitted.surfaces.filter(s=>s.lift===.06)) {
        const [e,n]=patch.points.reduce(([u,v],[x,y])=>[u+x/4,v+y/4],[0,0]);
        const f=kit.streetFinish.surface(e-village[0],village[1]-n);
        assert.ok(!f || f.half-f.dist<.23,patch.street+' curb across lane at '+patch.station);
      }
      assert.equal(fitted.signs.filter(s=>s.road==='Elm Crt' && s.kind==='yield').length,1);
      const bicycle=fitted.signs.filter(s=>s.road==='Pinecrest Drive' && s.kind==='warning');
      assert.deepEqual(bicycle.map(s=>[s.symbol,s.plaque]),[['cycle-crossing','CROSSING'],['share-road','NEW']]);
      for(const [i,road] of roads.entries()) {
        const pts=road.pts;
        assert.deepEqual([pts[0],pts.at(-1)],[input[i].pts[0],input[i].pts.at(-1)]);
        if(reverse)assert.deepEqual([...pts].reverse(),directions.get(road.id));
        else directions.set(road.id,pts);
        for(let j=1;j<pts.length;j++){
          const [x,y]=pts[j-1],[u,v]=pts[j],len=Math.hypot(u-x,v-y);
          assert.ok(len>.1,'traffic segment collapsed');
        }
      }
    }
    const changedLoops=suburb.filter(r=>[7,16,37].includes(r.id)).map(r=>{
      const [e,n]=r.pts[7];
      return {...r,pts:r.pts.with(7,[e+.26,n])};
    });
    const extended=changedLoops.map(({id})=>{
      const road=suburb.find(r=>r.id===id);
      const [x,y]=road.pts.at(-1);
      return {...road,pts:[...road.pts,[x+.42,y]]};
    });
    assert.equal(townStreets(extended,village,low,origin).buriedServices.size,0,'reject an additional segment');
    const stale=townStreets(changedLoops,village,low,origin);
    assert.equal(stale.buriedServices.size,0,'preserve changed loops');
    const raw=changedLoops.slice();stale.applyToRoads(raw);
    assert.deepEqual(raw,changedLoops);
    const oak = roadLines.find(p => p.name === 'Oak Cres' && kit.buriedServices.has(p.id));
    assert.ok(oak && oak.halfWidth > 4, 'Oak Crescent and its split property lights');
    const tam = roadLines.find(p => p.name === 'Tamarac Drive' && kit.buriedServices.has(p.id));
    assert.ok(tam?.guardrailRuns.length >= 2);
    for (const [x, y] of [oak.pts[25], tam.pts[30]]) {
      assert.ok(kit.lawnAt(x, y));
      const f = kit.streetFinish.surface(x - village[0], village[1] - y);
      assert.ok(f && f.kind === 2 && f.half > 4 && f.dist < 2.5);
    }
    for (const street of surveyStreets) {
      for (const [a,b] of street.fences ?? []) {
        assert.ok(kit.surfaces.some(p=>p.fencePost&&p.street===street.name&&p.station>=a&&p.station<=b),
          street.name+' missing fence '+a);
      }
    }
    const rail = lines=>lines.surfaces.filter(s=>s.street==='Railroad');
    const railPaint = rail(kit);
    assert.ok(railPaint.length>500);
    const timber=railPaint.filter(p=>p.lift===.024);
    assert.equal(timber.length,30,'boards across the full pier road');
    const heads=railPaint.filter(p=>p.lift===.056);
    const half=heads.length/2;
    assert.ok(Number.isInteger(half));
    const [x,z]=heads[0].points[0], [u,w]=heads[half].points[3];
    assert.ok(Math.abs(Math.hypot(x-u,z-w)-1.434)<.001,'clear rail gauge');
    const noTrack = townStreets(data.roads.filter(r=>r.name!=='Railroad'),village,low,origin);
    assert.equal(rail(noTrack).length,0,'skip a missing track');
    const missingStreet = townStreets(data.roads.filter(r=>r.name!=='MacSween Street'),village,low,origin);
    assert.equal(rail(missingStreet).length,0,'skip a missing pier road');
    const turn = name => data.roads.map(r => r.name===name ? {...r,pts:[...r.pts].reverse()} : r);
    for (const name of ['MacSween Street','Railroad']) {
      const other = townStreets(turn(name),village,low,origin);
      assert.deepEqual(rail(other),railPaint,'reversing '+name+' preserves the track');
    }
    const movedCrossing = name => townStreets(data.roads.map(r => r.name!==name ? r : {...r,pts:r.pts.map(([x,n],i) =>
      (name==='MacSween Street' ? i>=4 && i<=17 : n>5052630 && n<5052644) ? [x,n+18] : [x,n])}),village,low,origin);
    const zinc = plan => plan.surfaces.filter(q=>q.street==='Pier parking');
    assert.equal(zinc(kit).filter(p=>p.heights[0]===.44).length,12,'six beam sections, both sides');
    const barrier = kit.walls.find(q => Math.hypot(q.x+village[0]-627482.855,village[1]-q.z-5052556.71)<.01);
    assert.ok(barrier && barrier.half>5.5 && barrier.half<5.6, 'the landing rail is solid');
    const beam = new RoadPaint([], 'blank', village, low, 'today', zinc(kit));
    const axis = new THREE.Vector3(Math.sin(barrier.heading),0,-Math.cos(barrier.heading));
    const across = new THREE.Vector3(-axis.z,0,axis.x);
    const centre = new THREE.Vector3(barrier.x,0,barrier.z);
    beam.update({drawnOver:()=> 'flat', meshHeightAt:()=>0},centre);
    beam.group.updateMatrixWorld();
    // A ray must meet the outside surface before it reaches the centre.
    for (const side of [-1,1]) {
      for (const [along,height,normal,depth] of [[.9,.61,across,.103],[0,.25,across,.058],
        [barrier.half*side,.25,axis,.064]]) {
        const origin = centre.clone().addScaledVector(axis,along).addScaledVector(normal,side);
        origin.y = height;
        const ray = new THREE.Raycaster(origin,normal.clone().multiplyScalar(-side));
        const [hit] = ray.intersectObject(beam.group,true);
        assert.ok(hit && Math.abs(hit.distance-(1-depth))<.001, 'outward face of the barrier at '+along);
      }
    }
    beam.dispose();
    for (const changed of [noTrack, missingStreet, movedCrossing('MacSween Street'), movedCrossing('Railroad')]) {
      assert.equal(rail(changed).length + zinc(changed).length,0,'leave moved crossings alone');
      const original = OBSERVED_ROAD_SIGNS.filter(s=>s.road==='MacSween Street');
      const known = changed.withRoadSigns(original);
      for (const sign of original) assert.ok(known.includes(sign), 'keep the original pier sign');
    }
    assert.equal(kit.surfaces.filter(q=>q.street==='Fire station mast').length,28);
    assert.ok(kit.walls.some(w=>Math.hypot(w.x+village[0]-627927.4,village[1]-w.z-5052803.28)<.01));
    assert.equal(kit.surfaces.filter(q=>q.street==='Reynolds island').length,low?33:45);
    assert.equal(kit.surfaces.filter(q=>q.street==='Hemlock Drive fixtures').length,low?78:102);
    assert.equal(kit.surfaces.filter(q=>q.street==='Pinecrest Drive fixtures').length,low?8:28);
    const barrierSides=kit.surfaces.filter(q=>q.street==='Paint Street' && q.station===284 && q.heights?.includes(-.36));
    assert.equal(barrierSides.length, 13*4, 'thirteen blocks separate the grass and the forecourt');
    for (const [i, shape] of kit.surfaces.entries()) {
      const pts = shape.points;
      assert.ok(pts.length >= 3 && pts.every(p => p.length === 2 && p.every(Number.isFinite)));
      if(hydrants.has(shape))continue;
      const [x,y] = pts[0];
      const area = pts.slice(1).reduce((v, [a,b], j) => v + (pts[j][0]-x)*(b-y) - (pts[j][1]-y)*(a-x), 0);
      if (shape.heights && Math.abs(area) < .000001) {
        assert.ok(shape.heights.length === 4 && shape.heights.every(Number.isFinite));
        assert.ok(Math.max(...shape.heights) > Math.min(...shape.heights));
        const span = Math.hypot(pts[2][0] - x, pts[2][1] - y);
        if (shape.fencePost) {
          assert.ok(surveyStreets.some(street=>street.name===shape.street &&
            street.fences?.some(([a,b])=>shape.station>=a && shape.station<=b)), 'post belongs to a measured run');
          const height=shape.street==='Tupper Crt' ? 1.83 : 1.1;
          assert.ok(span >= .115 && span < .16 && Math.abs(Math.max(...shape.heights) - height) < .01);
        } else if (shape.street==='Tupper Crt' && shape.heights.includes(1.76)) {
          const seam=shape.heights.includes(-.06);
          assert.ok(seam ? (!low && span>.014 && span<.1) : span>2.5 && span<3.9,'timber fence');
        } else if (shape.street==='J D Maclean Cres' && shape.heights.includes(.99)) {
          assert.ok(shape.heights.includes(.054) && span>.033 && span<.061,'ironwork');
        } else if (shape.street === 'Sydney corner') {
          assert.ok(low ? span>1.12 && span<1.17 : span>.126 && span<.138);
          assert.ok(shape.heights.includes(1.44) || shape.heights.includes(1.54));
        } else if (shape.street === 'Pier parking') {
          const post = shape.heights.includes(-.17);
          assert.ok(post ? span>.11 && span<.14 : span>1.8 && span<1.9);
          assert.equal(Math.max(...shape.heights),post ? .78 : .74);
        } else if (shape.street === 'Paint Street' && shape.station===284) {
          assert.ok([.21,.33,.35,.54,2.95,3.66,3.94].some(v=>Math.abs(v-span)<1e-5));
          assert.ok([.78,3.56,5.77,5.82].includes(Math.max(...shape.heights)));
        } else if (shape.street==='Reynolds island') {
          assert.ok(shape.levelAt);
          const [bottom, ,top]=shape.heights;
          assert.deepEqual(shape.heights,[bottom,bottom,top,top]);
          if (top===.09) assert.ok(bottom===-.25 && [2.68,2.36].some(w=>Math.abs(span-w)<.001));
          else if (top===1.03) assert.ok(bottom===.09 && Math.abs(span-.108)<.001);
          else assert.ok(bottom===.09 && top===7.37 && Math.abs(span-1.26*Math.sin(Math.PI/(low?8:14)))<.001);
        } else if (shape.street==='Fire station mast') {
          assert.ok(span>.12 && span<3.7 && Math.max(...shape.heights)<=10.37);
        } else if (shape.street==='Civic Centre') {
          const high=Math.max(...shape.heights);
          if (high>5.07 && high<5.57) assert.ok(span>.04 && span<.37,'letter stroke on the school board');
          else assert.ok([[.153,2.21],[2.94,5.86],[2.65,4.37]].some(([w,h])=>Math.abs(w-span)<1e-5 && high===h));
        } else if(shape.street==='Hemlock Drive fixtures'){
          assert.ok(span>.02 && span<1.53 && Math.max(...shape.heights)<=6.82,'flagstaff and hoop');
        } else if (['Hillcrest Drive fixtures','Hilltop Drive fixtures','MacKenzie Crt fixtures','Davis Drive fixtures'].includes(shape.street)) {
          assert.ok(span>.02 && span<1.34 && Math.max(...shape.heights)<=3.68,'valves and portable hoop');
        } else if(['Crandall hydrant marker','Grants hydrant marker','MacQuarrie hydrant marker'].includes(shape.street)){
          assert.ok(Math.abs(span-.064)<.001 && Math.max(...shape.heights)===1.9);
        } else if(shape.street==='Ryans hydrant marker'){
          assert.ok(Math.abs(span-.064)<.001 && Math.max(...shape.heights)===1.89);
        } else if(shape.street==='Waye Crt fixtures'){
          assert.ok(span>.063 && span<.95 && Math.max(...shape.heights)<=1.82);
        } else if(shape.street==='Harold hydrant marker'){
          assert.ok(span>.057 && span<.059 && Math.max(...shape.heights)===1.94);
        } else if (shape.street==='Charles MacLean entrance') {
          assert.ok(span>.021 && span<2.04 && Math.max(...shape.heights)<=1.82,'lanterns and wood bin');
        } else if (shape.street==='Water Street edging') {
          assert.ok(span>.0019 && span<2.9 && Math.max(...shape.heights)<=2.704);
        } else if (shape.street==='Water Street outlooks') {
          assert.ok(shape.levelAt && span>.059 && span<5.6 && Math.max(...shape.heights)<2.9);
        } else if (shape.street==='Hemlock Trail fixtures') {
          assert.ok(shape.levelAt && span>.006 && span<1.93 && Math.max(...shape.heights)<=1.95);
        } else if (shape.street==='Water Street tables') {
          assert.ok(span>.087 && span<1.88 && Math.max(...shape.heights)<.76);
        } else if (shape.street==='Wilson Drive fixtures') {
          assert.ok(span>.039 && span<1.6 && Math.max(...shape.heights)<=2.65);
        } else if (shape.street==='Reeves access gates') {
          assert.ok(span>.055 && span<=4.21 && Math.max(...shape.heights)<=1.14);
        } else if(shape.street==='Pinecrest Drive fixtures'){
          assert.ok(span>.13 && span<14.17 && Math.max(...shape.heights)<=1.56,'privacy fence');
        } else assert.ok(span >= .8);
        continue;
      }
      assert.ok(area > .000001, shape.street + ' upward paint at ' + shape.station + ', piece ' + i + ' area ' + area);
    }
    for (const [east, north] of [[629810,5053041], [627317,5053673], [627896,5053096]]) {
      assert.ok(kit.streetFinish.excludesTree(east, north), 'keep existing roots out of the widened lanes');
    }
    // Re-lay the highest courses over a bank as the Hill slider moves.
    for (const station of [1198, 1228]) {
      const cap = kit.surfaces.find(s => s.foot && s.station === station && s.heights.every((h, i) => h === s.foot[i].top));
      assert.ok(cap);
      const face = cap.foot[0].face;
      const camera = { x: face[0] - village[0], z: village[1] - face[1] };
      const layer = new RoadPaint([], 'blank', village, low, 'today', [cap]);
      for (const factor of [1, 1.5, 3, 1]) {
        const foot = 5.13 * factor, bank = 6.97 * factor;
        layer.update({ drawnOver: () => String(factor), meshHeightAt: (x, z) =>
          cap.foot.some(t => Math.hypot(x - t.road[0] + village[0], z + t.road[1] - village[1]) < .1) ? foot : bank }, camera);
        const at = layer.group.children[0].geometry.getAttribute('position');
        for (let i = 0; i < at.count; i++) {
          assert.ok(at.getY(i) > bank, 'a buried wall cannot stop the car');
          const expected = Math.max(bank + .32, foot + cap.foot[i].top) + .028;
          assert.ok(Math.abs(at.getY(i) - expected) < .001, 'height follows the current ground on each rebuild');
        }
      }
      layer.dispose();
    }
    const list = StreetLanterns.clusters(kit.lamps, village, terrain, true, low);
    assert.ok(list.length && kit.lamps.length >= 30);
    assert.equal(list.reduce((total, c) => total + c.lamps.length, 0), kit.lamps.length);
    for (const c of list) {
      c.update(c.lamps[0]);
      assert.ok(c.group.visible && c.lamps[0].y === 3);
      c.dispose();
    }
    const roads = new Roads({ ...data, roads: roadLines }, village, terrain);
    checkGranvilleLink(data,roads,kit,terrain,village,origin,low);
    checkNorthApproach(data,kit,roads,village,origin,low);
    for (const plan of [kit,revised,noSydney,reversed]) {
      const signsInTown = resolveObservedSigns(roads.roads,village,true,plan.withRoadSigns(OBSERVED_ROAD_SIGNS));
      for (const q of signsInTown.filter(q=>['Embree Island Road','Tupper Crt','Macmaster Road','Hemlock Drive','Pinecrest Drive','Cedar Crt','Elm Crt','Birchwood Crt','Embree Street','Hiram Street','Philpott Street','Spruce Street','Industrial Park Road','Highway 4','Highway 104','Highway 104 EB Exit 43 On Ramp','Crandall Road','Granville Street','Sydney Road','Prince Street','Queen Street','MacSween Street','Napean Street','Church Street','Bernard Street','MacQuarrie Drive Extension','Reynolds Street','MacQuarrie Drive','Summit Drive','Pitt Street','Straitview Street','Nova Crt'].includes(q.entry.road))) {
        const edge=plan.streetFinish.surface(q.x,q.z);
        const gap=edge ? edge.dist-edge.half : Infinity;
        assert.ok(gap >= .23, 'sign inside measured street '+JSON.stringify(q.entry)+' margin '+gap);
      }
      const boards=signsInTown.filter(q=>q.entry.road==='Industrial Park Road' && q.entry.exact);
      const guide=boards.find(q=>q.entry.kind==='guide'), checker=boards.find(q=>q.entry.symbol==='checker');
      assert.ok(guide && checker && guide.bottomY>checker.bottomY+checker.height);
      assert.ok(Math.hypot(guide.x-checker.x,guide.z-checker.z)>.8);
      assert.equal(signsInTown.some(q=>q.entry.at[0]===627238.35), false, 'old stop in the lane near the gazebo');
    }
    const signals = TrafficSignals.forArea('pointtupper', village, roads, terrain, false, kit.signals);
    assert.equal(signals.stops.length, 15);
    const exit=signals.stops.find(s=>s.junction.id==='reeves-pitt' && s.phase===1 && s.dx>0);
    assert.ok(exit);
    const fromDrive=t=>signalStopDistance(signals.stops,t,exit.x+exit.dx*16,exit.z+exit.dz*16,-exit.dx,-exit.dz);
    assert.ok(Math.abs(fromDrive(0)-16)<.015);
    assert.equal(fromDrive(34),Infinity);
    assert.equal(kit.surfaces.filter(s=>s.street==='Civic Centre'&&s.lift===.027).length,6);
    const withoutEntrance=townStreets(data.roads.filter(r=>r.id!==862),village,low,origin);
    assert.ok(!withoutEntrance.signals.get('reeves-pitt').exit);
    assert.ok(!withoutEntrance.surfaces.some(s=>s.street==='Civic Centre'));
    const fallback=new TrafficSignals('pointtupper',village,roads,terrain,false,withoutEntrance.signals);
    assert.equal(fallback.stops.length,14,'preserve all road approaches without the civic link');
    const pitt = signals.stops.find(s=>s.junction.id==='reeves-pitt' && s.phase===1);
    assert.ok(pitt.turn);
    for(const lane of [pitt,pitt.turn]) {
      const gap=(seconds,t)=>signalStopDistance([pitt],seconds,lane.x+t*lane.dx,lane.z+t*lane.dz,-lane.dx,-lane.dz);
      assert.ok(Math.abs(gap(4,14)-14)<.01);
      assert.equal(gap(33,14),Infinity);
      assert.equal(gap(4,-.6),Infinity);
    }
    const outer=pitt.turn;
    assert.ok((pitt.x-outer.x)*pitt.dx+(pitt.z-outer.z)*pitt.dz>3.5);
    assert.ok(!townStreets(data.roads.filter(r=>r.name!=='Pitt Street'),village,low,origin).signals.has('reeves-pitt'));
    {
      // The two right turns at the end of Reeves each have one lane.
      // Use the same obstacle positions the rail planner receives after
      // a cosmetic pole move. Both curves must survive the access test.
      const drive=load('props'), ground=()=>30;
      const props=new Props(drive,village,terrain,undefined,kit.movePoles(drive.poles));
      const check=railAccess(roads,ground,village,true,props.railObstacles);
      const signs=kit.withRoadSigns(OBSERVED_ROAD_SIGNS);
      const near=signs.filter(s=>s.road==='Reeves Street' &&
        Math.hypot(s.at[0]-629035.91,s.at[1]-5052262.14)<43);
      assert.equal(near.filter(s=>s.kind==='no-entry').length,2);
      assert.equal(near.filter(s=>s.kind==='yield').length,1);
      const walk=kit.surfaces.filter(t=>t.street==='Reeves Street' && t.baseEnd===61 &&
        t.heights && t.heights.every(h=>h>0));
      assert.ok(walk.length>=34 && Math.abs(Math.min(...walk.at(-1).heights)-.021)<1e-8,'concrete descends to the crossing');
      const at=([e,n])=>({x:e-village[0],z:village[1]-n});
      // RoadPaint culls backs. Both vertical faces of each panel
      // must face away from its centre, including the sloped last panel.
      for(const slab of walk){
        const sides=kit.surfaces.slice(kit.surfaces.indexOf(slab)+1,kit.surfaces.indexOf(slab)+3);
        const centre=slab.points.map(at).reduce((p,q)=>({x:p.x+q.x/4,z:p.z+q.z/4}),{x:0,z:0});
        for(const [i,wall] of sides.entries()){
          const j=i*2;
          assert.deepEqual(wall.points,[j+1,j,j,j+1].map(k=>slab.points[k]));
          assert.deepEqual(wall.heights,[slab.heights[j+1],slab.heights[j],-.12,-.12]);
          const [p,q,r]=wall.points.map((pt,k)=>{
            const {x,z}=at(pt);
            return new THREE.Vector3(x,wall.heights[k],z);
          });
          const normal=new THREE.Triangle(p,q,r).getNormal(new THREE.Vector3());
          assert.ok(normal.x*(p.x-centre.x)+normal.z*(p.z-centre.z)>.69,'visible outside curb face');
        }
      }
      const edge=walk.flatMap(q=>q.points.map(at));
      const posts=near.map(s=>at(s.at));
      for(const [id,count,length] of [[237,29,53.42],[239,16,29]]) {
        const r=roads.roads.find(q=>q.id===id);
        assert.equal(r.startDirection,1);
        const a=r.pts[5],b=r.pts[6];
        const choices=roadStarts({e:(a[0]+b[0])/2+village[0],n:village[1]-(a[1]+b[1])/2},village,[r]);
        assert.ok(choices[0]?.directed && choices[0].distance<.01);
        assert.ok(Math.cos(choices[0].heading-Math.atan2(b[0]-a[0],a[1]-b[1]))>.999,'start with the one-way flow');
        const spans=planRails(r,ground,check);
        assert.equal(spans.length,count,'whole measured rail on '+id);
        let distance=0;
        for(const [i,{a,b,side}] of spans.entries()){
          assert.equal(side,1);
          if(i)assert.equal(a.along,spans[i-1].b.along);
          const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
          assert.ok(len>.64 && len<2.3);
          distance+=len;
          const gap=p=>{
            const x=p.x-a.x,z=p.z-a.z;
            const t=Math.max(0,Math.min(1,(x*dx+z*dz)/(len*len)));
            return Math.hypot(x-t*dx,z-t*dz);
          };
          assert.ok(posts.every(p=>gap(p)>.3),'keep the road sign posts out of the steel');
          assert.ok(edge.every(p=>gap(p)>.21),'keep the walk in front of the rail');
        }
        assert.ok(Math.abs(distance-length)<.07);
      }
      const raw=data.roads.filter(r=>[91,105,237,238,239].includes(r.id));
      const build=lines=>{
        const layer=townStreets(lines,village,low,origin);
        const copy=lines.slice();
        layer.applyToRoads(copy);
        const spans=()=>copy.filter(r=>r.id===237 || r.id===239).flatMap(r=>r.guardrailRuns??[]);
        const once=spans();
        layer.applyToRoads(copy);
        assert.deepEqual(spans(),once,'refresh keeps one rail per turn');
        if(!once.length)assert.deepEqual(copy.map(r=>r.startDirection),lines.map(r=>r.startDirection));
        return once.length;
      };
      assert.equal(build(raw),2);
      for(const r of raw){
        assert.equal(build(raw.filter(p=>p!==r)),0,'keep the original ground if a leg is missing');
        if(![237,238,239].includes(r.id))continue;
        const replace=patch=>raw.map(p=>p===r?{...r,...patch}:p);
        assert.equal(build(replace({pts:r.pts.map(([e,n],i)=>i===4?[e+.14,n]:[e,n])})),0);
        assert.equal(build(replace({halfWidth:4})),0);
        assert.equal(build([...raw,{...r,id:9987}]),0);
        const back=[...r.pts].reverse();
        assert.equal(build([{...r,id:9987,pts:back},...raw]),0,'opposite start on a duplicate line');
        assert.equal(build([...raw,{...r,id:9987,pts:back}]),0);
        assert.equal(build(replace({pts:back})),0);
        for(const startDirection of [-1,0])assert.equal(build(replace({startDirection})),0);
        assert.equal(build(replace({startDirection:1})),r.id===238 ? 0 : 2);
        assert.equal(build(replace({openRange:[1,r.pts.length-1]})),0);
        assert.equal(build(replace({railway:true})),0);
        assert.equal(build(replace({tags:{railway:'rail'}})),0);
        assert.equal(build(replace({railway:'no'})),2);
      }
    }
    {
      // Test the individual one-lane pieces as well as the full width
      // immediately uphill. The old taper pinched the two outside lanes.
      const inlet=roadLines.find(r=>r.id===1530);
      const throat=roadLines.filter(r=>r.id>=1531 && r.id<=1537);
      const local=(x,z)=>yardPoint({e:629035.91,n:5052262.14,az:42},x,z);
      const mapped=([x,z])=>({x:x-village[0],z:village[1]-z});
      // The straight has the shop segment's original 7.55 m half-width.
      // The approach takes over at 156 m, just before the road widens.
      const straight=mapped(local(0,-157));
      assert.equal(kit.streetFinish.surface(straight.x,straight.z,0,low?7:8),null);
      for(const station of [-156,-154,-110,-58,-31])
        assert.equal(drawnTone(...local(0,station)),Math.round(255*.141),'Reeves approach at '+station);
      const lights=mapped(local(0,0));
      for(const wet of [true,false])for(const paved of [true,false]){
        const ground=weatherTerrainFragment(summerCanopy(TERRAIN_FRAG),false,wet);
        const source=paved?pavedGroundShader(ground):ground;
        const mat={fragmentShader:source};
        kit.streetFinish.applyGround(mat);
        const code=mat.fragmentShader;
        assert.equal(code.split('vec3 atLights(').length,2);
        assert.ok(code.includes('rflags == 65.0 && abs(rhalf - 7.55) < 0.02'));
        assert.ok(code.includes('vec2 a = p - vec2('+lights.x.toFixed(2)+', '+lights.z.toFixed(2)+');'));
        const tint=code.indexOf('if (rkind <= 2.0) asphalt = atLights(');
        assert.ok(tint>code.indexOf('vec3 atLights(') && tint<code.indexOf('vec3 surface = asphalt;'));
        assert.equal(code.includes('return atLights(p, road*1.045, speck);'),paved);
        assert.ok(code.indexOf('pothole(p, density)')>tint);
        if(paved){
          const drift={fragmentShader:source.replace('return road*1.045;','return road;')};
          kit.streetFinish.applyGround(drift);
          assert.ok(!drift.fragmentShader.includes('atLights('),'skip both parts if the infill shader changes');
        }
      }
      const missingLeg=townStreets(data.roads.filter(r=>r.id!==238),village,low,origin);
      const originalRoad={fragmentShader:pavedGroundShader(TERRAIN_FRAG)};
      missingLeg.streetFinish.applyGround(originalRoad);
      assert.ok(!originalRoad.fragmentShader.includes('atLights('),'no grey patch without the junction');
      assert.ok(!originalRoad.fragmentShader.includes('vec2 shop ='),'do not infer the shop segment from its width alone');
      const entry=kit.surfaces.filter(s=>s.street==='Reeves approach');
      assert.equal(entry.filter(s=>s.worn).length,48,'four rows of three arrows');
      const slabs=entry.filter(s=>s.heights?.every(h=>h>0));
      assert.ok(slabs.length>=78);
      const curb=kit.surfaces.find(s=>s.street==='Reeves Street' && s.baseEnd===61 && s.heights?.every(h=>h>0));
      for(const [a,b] of [[slabs.at(-1).points[1],curb.points[0]],[slabs.at(-1).points[2],curb.points[3]]])
        assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<.002,'continuous concrete at the ramp');
      const installed=JSON.parse(gunzipSync(Buffer.from(load(low?'sidewalks-low':'sidewalks-desktop').payload,'base64')));
      const end=(installed.plan??installed.plans[0]).pieces.find(p=>p[3]===1530 && Math.abs(p.at(-1)-1182.21)<.01);
      for(const [a,k] of [[slabs[0].points[0],-4],[slabs[0].points[3],-6]])
        assert.ok(Math.hypot(a[0]-end.at(k),a[1]-end.at(k+1))<.002,'meet the installed walkway');
      const field=kit.streetFinish;
      for(const p of slabs)for(const [e,n] of p.points)
        assert.ok(field.excludesTree(e,n) && kit.lawnAt(e,n),'keep every corner clear of grass and tree roots');
      for(const [x,z] of [[-13.41,-76.82],[-13.22,-85.84],[-12.73,-91.19],[-13.75,-110.45]])
        assert.ok(field.excludesTree(...local(x,z)),'no replanted tree on the slab');
      assert.ok(!field.excludesTree(...local(-18,-80)),'keep trees on the bank');
      const beam=roads.roads.find(r=>r.id===1530);
      const steel=planRails(beam,()=>30,railAccess(roads,()=>30,village)).filter(s=>s.side===1 && s.b.along>908);
      assert.equal(steel.length,39);
      for(const {a,b} of steel){
        const x=b.x-a.x,z=b.z-a.z;
        for(const q of slabs)for(const point of q.points){
          const p=mapped(point), u=p.x-a.x,w=p.z-a.z, t=Math.max(0,Math.min(1,(u*x+w*z)/(x*x+z*z)));
          assert.ok(Math.hypot(u-t*x,w-t*z)>.38,'rail behind the concrete');
        }
      }
      assert.equal(railOffset(beam,1,530),beam.halfWidth+1.2);
      assert.ok(kit.replacedEnd && Math.abs(kit.replacedEnd.baseEnd-roadLength(beam))<.01);
      const count=finish=>{
        const layer=RoadPaint.forArea(data.roads,'pointtupper',village,low,'today',[],undefined,finish);
        const n=layer.chunks.reduce((sum,c)=>sum+c.mesh.geometry.attributes.position.count,0);
        layer.dispose();return n;
      };
      const initial=count();
      assert.equal(initial-count(kit.replacedEnd),low ? 128 : 256,'remove only the four obsolete taper lines');
      assert.equal(initial,count({...kit.replacedEnd,baseEnd:942}));
      assert.equal(initial,count({...kit.replacedEnd,street:'Highway 4'}));
      const sample=[...throat,{pts:inlet.pts.slice(-13)}];
      await checkCourtPavement(land,load('manifest'),kit.streetFinish,sample,null,low?7:8,kit.sites,clearance=>{
        for(let y=-56;y<=-42;y+=.125)for(const middle of [-9.22,-5.68,-2.08,4.85,8.07]){
          for(const d of [-1.03,0,1.03])
            assert.ok(clearance(...local(middle+d,y),true)>.18,'all lanes cross the taper on pavement');
        }
      });
      const pieces=data.roads.filter(r=>[91,105,237,238,239].includes(r.id)||r.id>=1530&&r.id<=1537);
      const fits=ls=>townStreets(ls,village,low,origin).replacedEnd;
      assert.deepEqual(fits(pieces),kit.replacedEnd);
      const wide=pieces.find(r=>r.id===1530);
      for(const pts of [[...wide.pts].reverse(),wide.pts.map(([x,y])=>[x+.12,y])]){
        const test=[...pieces,{...wide,id:6814,pts}];
        const plan=townStreets(test,village,low,origin);
        assert.equal(plan.streetFinish?.walkClear,undefined,'keep the old ground');
        assert.equal(plan.replacedEnd,undefined,'no arrival without a unique active Reeves profile');
        assert.ok(!plan.surfaces.some(s=>s.street==='Reeves approach'));
        plan.applyToRoads(test);
        assert.equal(test.find(r=>r.id===wide.id).railEdges,undefined,'no detached shoulder');
      }
      for(const moved of pieces){
        assert.equal(fits(pieces.filter(p=>p!==moved)),undefined,'missing approach '+moved.id);
        if(moved.id<1530)continue;
        assert.equal(fits([...pieces,{...moved,id:6101}]),undefined,'ambiguous approach');
        const replace=patch=>pieces.map(p=>p===moved?{...p,...patch}:p);
        for(const patch of [{openRange:[0,moved===wide?110:1]},{startDirection:0},{startDirection:1},
            {startDirection:-1},{railway:true},{tags:{railway:'rail'}}]){
          const list=replace(patch), layer=townStreets(list,village,low,origin);
          assert.equal(layer.replacedEnd,undefined);
          assert.equal(layer.streetFinish.walkClear,undefined);
          assert.ok(!layer.surfaces.some(s=>s.street==='Reeves approach'));
          layer.applyToRoads(list);
          assert.equal(list.find(r=>r.id===wide.id).railEdges,undefined,'no guardrail past a closed section');
        }
        assert.deepEqual(fits(replace({tags:{railway:'false'}})),kit.replacedEnd);
        const changed=pieces.map(p=>p!==moved ? p : {...p,pts:p.pts.map(([x,z],i)=>
          i===p.pts.length-1?[x+.12,z]:[x,z])});
        assert.equal(fits(changed),undefined,'moved join');
      }
    }
    {
      const {reevesBanks}=await import('../web/src/hawkesbury-turns.ts');
      const planned=[];
      reevesBanks(planned,village);
      const ids=new Set(planned.map(p=>[p.x,p.z].join(',')));
      const local=q=>ids.has([q.x,q.z].join(','));
      const bank=kit.planting.filter(local);
      assert.ok(bank.length>410 && bank.length<=445,'two inside bends and the downhill tree line');
      assert.ok(bank.filter(p=>p.kind===4).length>196 && bank.filter(p=>p.kind===0).length>85);
      assert.ok(bank.filter(p=>p.height>9.5).length>=18,'tall canopy beyond the alders');
      const bare=townStreets(data.roads.filter(r=>r.id!==238),village,low,origin);
      assert.ok(!bare.planting.some(local),'no brush if a turn has moved');
      const drive=load('props'),ground=()=>30;
      const props=new Props(drive,village,terrain,undefined,kit.movePoles(drive.poles));
      const anchors=props.poleSites.filter(p=>Math.hypot(p.x+village[0]-629035.91,village[1]-p.z-5052262.14)<175);
      // Match the load order of the measured steel and the town additions.
      const {applyObservedGuardrails}=await import('../web/src/observed-guardrails.ts');
      const lines=applyObservedGuardrails(data.roads,true);
      kit.applyToRoads(lines);
      const net=new Roads({...data,roads:lines},village,terrain);
      const access=railAccess(net,ground,village,true,props.railObstacles);
      const spans=net.roads.filter(r=>[91,105,1530,237,239].includes(r.id)).flatMap(r=>
        planRails(r,ground,access,r.id===105?560:r.id===1530?840:0,r.id===91?110:roadLength(r)));
      assert.ok(spans.length>180);
      for(const [i,p] of bank.entries()){
        assert.ok(p.yard && !kit.streetFinish.excludesTree(p.x+village[0],village[1]-p.z));
        for(let j=0;j<i;j++){
          const q=bank[j];
          assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>(p.kind===4||q.kind===4?1.249:1.849),'space between trunks');
        }
        for(const q of anchors)assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>p.radius+.27,'space for the pole');
        for(const {a,b} of spans){
          const dx=b.x-a.x,dz=b.z-a.z,x=p.x-a.x,z=p.z-a.z;
          const t=Math.min(1,Math.max(0,(dx*x+dz*z)/(dx*dx+dz*dz)));
          assert.ok(Math.hypot(x-t*dx,z-t*dz)>p.radius+.21,'space behind the rail');
        }
      }
    }
    const trunk = signals.stops.filter(s=>s.junction.id==='reeves-trunk4');
    assert.equal(trunk.length,3);
    const fromTown=trunk.find(s=>s.phase===0);
    assert.ok(fromTown.turn);
    for (const lane of [fromTown,fromTown.turn]) {
      const at = (t,m)=>signalStopDistance(trunk,t,lane.x+m*lane.dx,lane.z+m*lane.dz,-lane.dx,-lane.dz);
      assert.ok(Math.abs(at(0,14)-14)<.04);
      assert.equal(at(25,14),Infinity);
      assert.equal(at(0,-.6),Infinity);
    }
    for (const [id,station,side,direction] of [[105,664.34,2.61,1],[105,664.34,6.96,1],[91,11.21,-.69,-1]]) {
      const road=roads.roads.find(r=>r.id===id);
      const at=railPoint(road,station-direction*13,side);
      const gap = t=>signalStopDistance(trunk,t,at.x,at.z,direction*Math.sin(at.heading),-direction*Math.cos(at.heading));
      assert.ok(Math.abs(gap(25)-13)<.6);
      assert.equal(gap(0),Infinity);
    }
    for (const id of [238,91,105]) {
      const missing=townStreets(data.roads.filter(r=>r.id!==id),village,low,origin);
      assert.ok(!missing.signals.has('reeves-trunk4'));
      for(const [road,station] of [['Highway 4',11.21],['Industrial Park Road',664.34]]) {
        const drawn = plan=>plan.surfaces.some(p=>p.street===road && Math.abs(p.station-station)<.01);
        assert.ok(drawn(kit));
        assert.equal(drawn(missing),false,'no measured bar with fallback signals');
      }
    }
    const posts=signals.mounts.filter(m=>m.pole.heads[0].junction.id==='reeves-trunk4');
    assert.equal(posts.length,4);
    for (const { pole } of posts) {
      const f=kit.streetFinish.surface(pole.x,pole.z);
      assert.ok(!f || f.dist>=f.half+.21,'signal in a traffic lane '+JSON.stringify([pole.x,pole.z,f]));
    }
    const bars = signals.stops.filter(s => s.junction.id === 'paint-tamarac-trunk4');
    assert.equal(bars.length, 4);
    for (const [id, station, offsets, dir, red, green] of [
      [91, 1064, [1, 6.5], 1, 25, 0], [91, 1103, [-2, -7], -1, 25, 0],
      [174, 1489, [-1.39, -.77, .92, 3.41, 4.2], 1, 0, 25], [261, 16, [-3.2, -6.4], -1, 0, 25],
    ]) {
      const line = roads.roads.find(r => r.id === id);
      for (const offset of offsets) for (const gap of [10, 30, 50]) {
        const pos = railPoint(line, station - dir * gap, offset);
        const at = seconds => signalStopDistance(bars, seconds, pos.x, pos.z, dir * Math.sin(pos.heading), -dir * Math.cos(pos.heading));
        assert.ok(Math.abs(at(red) - gap) < 1.4, 'red distance on '+id+' at '+gap+' offset '+offset+' was '+at(red));
        assert.equal(at(green), Infinity);
      }
    }
    // A normal highway car must honour the bars as well as the AI driver.
    const path = new SceneRoad(roads.roads.find(r => r.id === 91).pts, 0, 1);
    const ambient = new AmbientTraffic(roads, terrain, low);
    const car = ambient.cars[0];
    function startAt(station) {
      Object.assign(car, { active: true, speed: 12, along: station, path, side: 1.65, passing: false, held: 0 });
      path.at(station, car.side, car.solid);
    }
    ambient.signals = signals;
    const player = { x: 0, z: 0, speed: 0 };
    const advance = (seconds, ticks, check = null) => {
      for (let i = 0; i < ticks; i++) {
        signals.seconds = seconds + i / 120;
        ambient.step(1 / 120, player);
        if (check) check();
      }
    };
    startAt(1034);
    advance(25, 1200);
    assert.ok(car.speed < .01 && Math.abs(car.along - 1061) < .15, 'stop before the Trunk 4 bar');
    advance(44, 480);
    assert.ok(car.along > 1067 && car.speed > 5, 'move through on green');
    startAt(1020);
    path.at(1055, 1.65, player);
    advance(25, 1560, () => assert.equal(car.passing, false, 'no overtaking a queue at the red light'));
    assert.ok(car.along < 1045 && car.speed < .1);
    // Sample the actual connected traffic paths, including reversed and
    // split pieces. The inner turning lane cannot carry oncoming cars.
    const route=roads.roads.find(r=>r.id===91);
    const paths=ambient.paths.filter(p=>p.points.includes(route.pts[250]));
    assert.equal(paths.length,2);
    const graph=buildTourGraph(roads.roads.filter(r=>[91,174,261].includes(r.id)));
    const planner=new TourPlanner(graph);
    const inLane=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)<.14;
    for (const back of [false,true]) {
      const travel=paths.find(p=>(p.points.indexOf(route.pts[250])>p.points.indexOf(route.pts[251]))===back);
      const origin=travel.alongAt(...route.pts[0]);
      const at=m=>origin+(back ? -m : m);
      for (const [m,f,r] of [[907,1.06,-6.69],[1034,.66,-6.76],[1131,1.03,-6.7],[1229,1.36,-6.21],[1508,2.35,-5.45],[2123,1.65,-1.65]]) {
        const expected=railPoint(route,m,back ? r : f), current={};
        travel.at(at(m),1.65,current);
        assert.ok(inLane(expected,current),'through lane at '+m+' reverse '+back);
        if (m>1884) continue;
        const centre=railPoint(route,m,0);
        const edge=graph.edges.find(e=>e.roadId===route.id && (e.id>e.twin)===back &&
          projectOnEdge(e,centre.x,centre.z,{}).dist<.06);
        assert.ok(edge);
        const sample=projectOnEdge(edge,centre.x,centre.z,{});
        const planned=planner.jump(edge.id,sample.s,1);
        assert.ok(inLane(expected,planned),'tour follows through lane at '+m);
      }
      const bar=back ? 1103 : 1064;
      Object.assign(car,{path:travel,speed:12,side:1.65,along:at(bar+(back ? 30 : -30)),active:true,held:0,passing:false});
      travel.at(car.along,car.side,car.solid);
      player.x=0; player.z=0;
      advance(25,1200);
      assert.ok(car.speed<.01 && Math.abs(at(bar)-car.along-3)<.17,'take the measured stop on the through path');
      advance(44,480);
      assert.ok(car.along>at(bar)+3 && car.speed>5,'through car moves again');
    }
    // The industrial road's outer lane continues straight past each
    // left arrow, then meets the outside lane of Trunk 4 without a jump.
    const joinedGraph=buildTourGraph(roads.roads.filter(r=>r.id===91 || r.id===105));
    const tour=new TourPlanner(joinedGraph);
    const arriving=joinedGraph.edges.find(e=>e.roadId===105 && e.id<e.twin);
    const onward=joinedGraph.edges.find(e=>e.roadId===91 && e.id<e.twin);
    assert.equal(arriving.to,onward.from);
    tour.setEdge(arriving.id,0);
    assert.equal(tour.nextEdge,onward.id);
    const industry=roads.roads.find(r=>r.id===105);
    for (const [m,x] of [[591.6,6.25],[613.4,6.6],[637.42,6.87],[659,7.11]]) {
      assert.ok(inLane(tour.sampleChain(m,1,{}),railPoint(industry,m,x)),'tour follows the through arrow at '+m);
    }
    const join=arriving.length;
    const left=tour.sampleChain(join-.01,1,{}), right=tour.sampleChain(join+.01,1,{});
    assert.ok(Math.hypot(left.x-right.x,left.z-right.z)<.26,'no step in the tour target at Reeves');
    const townPath=paths.find(p=>p.points.indexOf(route.pts[250])<p.points.indexOf(route.pts[251]));
    const entry={};
    townPath.at(townPath.alongAt(...route.pts[0])+11,1.65,entry);
    assert.ok(inLane(railPoint(route,11,3.18),entry),'left turn from town takes the inner lane');
    for (const m of [1458.6,1482.3]) {
      const arrows=kit.surfaces.filter(q=>q.street==='Paint Street' && Math.abs(q.station-m)<.54 && q.colour==='white');
      assert.ok(arrows.length>=10, 'paired left and through/right markings are missing');
    }
    const stops = kit.surfaces.filter(s => s.street === 'Tamarac Drive' && s.station > 15 && s.station < 16.9
      && Math.hypot(s.points[0][0] - s.points.at(-1)[0], s.points[0][1] - s.points.at(-1)[1]) > 5);
    assert.equal(stops.length, 1, 'one stop bar across Tamarac');
    const corner = signals.mounts.filter(m => m.pole.heads[0].junction.id === 'paint-tamarac-trunk4');
    assert.equal(corner.filter(m => m.pole.arm).length, 4);
    const tris = signals.group.children.reduce((total, m) => total + m.count * (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
    assert.ok(tris <= 4500, 'signal triangle cap, got ' + tris);
    assert.equal(TrafficSignals.forArea('pointtupper', village, roads, terrain, true, kit.signals), null);
    assert.equal(RoadPaint.forArea(roadLines, 'pointtupper', village, low, '1884', kit.surfaces), null);
    console.log('PASS', low ? 'low' : 'normal', kit.lots.length, 'aprons and walks,', kit.lamps.length, 'lamps,', kit.surfaces.length, 'paint pieces,', tris, 'signal triangles');
  }
}
console.log('PASS street profiles, contact bytes, shader composition and anchored geometry');
