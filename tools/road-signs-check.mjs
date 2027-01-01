import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { AREAS } from '../web/src/area.ts';
import { matchObservedSign, OBSERVED_ROAD_SIGNS, resolveObservedSigns, RoadSigns, signDimensions } from '../web/src/road-signs.ts';
import { Props } from '../web/src/props.ts';
import { RoadsideDamage } from '../web/src/areas/roadside-damage.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { BIKE_SPEC } from '../web/src/bike.ts';
import { Roads } from '../web/src/roads.ts';

const NEW_KINDS = ['no-entry', 'no-left-turn', 'crosswalk', 'crosswalk-ahead', 'school-zone', 'school-end', 'town-guide', 'highway-guide', 'bus-stop', 'island-board'];
const VALID_KINDS = new Set(['stop', 'yield', 'speed', 'warning', 'regulatory', 'arrow-left', 'arrow-right', 'arrow-both', 'chevron-left', 'chevron-right', 'hazard-left', 'hazard-right', 'street-name', 'guide', 'route', 'rail-crossbuck', ...NEW_KINDS]);
const VALID_SYMBOLS = new Set(['pavement-ends', 'fire-truck', 'curve-left', 'curve-right', 'turn-left', 'turn-right', 'winding', 'reverse-curve', 'hill', 'bump', 'narrow-road', 'narrow-bridge', 'one-lane-bridge', 'stop-ahead', 'yield-ahead', 'signal-ahead', 'side-road-left', 'side-road-right', 'crossroad', 't-junction', 'merge', 'dead-end', 'deer', 'moose', 'school', 'pedestrian', 'playground', 'truck', 'slippery', 'railway-ahead', 'checker', 'split']);
const ALLOWED_KEYS = new Set(['road', 'at', 'bearing', 'side', 'kind', 'text', 'symbol', 'exact', 'size', 'bottom', 'colour']);
// Pinned baselines from origin/main (133 older signs) and Reeves Street (23 exact signs in Point Tupper).
const OLD_COUNT = 133, OLD_133_SYNTH_HASH = '7b5e26f1e2ba3b81037eae31cfee8e2c5101112d6aec179d934f5a2f3fcb980f';
const OLD_133_LAND_HASH = 'd78d818ef9d917f69853f5a555be1d0b91087388d112de7dc9aaf47a1b1eac49', REEVES_23_HASH = '876cd17c3a8aff7dc36ccb32c5e6d69d17dec1a8331b1d77fa01d106c2856b50';

const rawJson = readFileSync('web/src/observed-road-signs.json', 'utf8');
const parsed = JSON.parse(rawJson);

// 1. Check privacy and schema for the original survey and the full runtime list.
assert.equal(parsed.provenance, 'from dash-cam footage, approximate position', 'provenance must use approved public wording');
assert.ok(Array.isArray(parsed.signs) && parsed.signs.length > 0, 'observed road signs must be non-empty');
assert.deepEqual(OBSERVED_ROAD_SIGNS.slice(0, parsed.signs.length), parsed.signs, 'the original catalogue stays in order');
const allRecords = JSON.stringify(OBSERVED_ROAD_SIGNS);
for (const banned of [/GRMN/i, /\bNB\d{3}/, /\.(jpg|jpeg|png)\b/i, /\b\d{2}:\d{2}\b/, /202\d-\d{2}-\d{2}/, /\/Users\//, /reference\//, /data\/work\//]) {
  assert.doesNotMatch(rawJson, banned, `public data must not contain private pattern ${banned}`);
  assert.doesNotMatch(allRecords, banned, `runtime records must not contain private pattern ${banned}`);
}
for (let i = 0; i < OBSERVED_ROAD_SIGNS.length; i++) {
  const s = OBSERVED_ROAD_SIGNS[i];
  for (const k of Object.keys(s)) assert.ok(ALLOWED_KEYS.has(k), `sign ${i} unexpected key ${k}`);
  assert.ok(typeof s.road === 'string' && s.road.length > 0, `sign ${i} road name`);
  assert.ok(Array.isArray(s.at) && s.at.length === 2 && s.at.every(Number.isFinite), `sign ${i} at`);
  assert.ok(typeof s.bearing === 'number' && Number.isFinite(s.bearing) && s.bearing >= 0 && s.bearing < 360, `sign ${i} bearing`);
  assert.ok(s.side === -1 || s.side === 1, `sign ${i} side`);
  assert.ok(VALID_KINDS.has(s.kind), `sign ${i} valid kind ${s.kind}`);
  if (s.text !== undefined) {
    assert.ok(typeof s.text === 'string' && s.text.length > 0, `sign ${i} text`);
    assert.doesNotMatch(s.text, /^\s*\d{3,5}\s+[A-Za-z]/, `sign ${i} must not contain civic address`);
  }
  if (s.symbol !== undefined) assert.ok(s.kind === 'warning' && VALID_SYMBOLS.has(s.symbol), `sign ${i} symbol`);
  if (s.exact !== undefined) assert.equal(s.exact, true, `sign ${i} exact`);
  if (s.size !== undefined) assert.ok(Array.isArray(s.size) && s.size.length === 2 && s.size.every(n => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 10), `sign ${i} size`);
  if (s.bottom !== undefined) assert.ok(typeof s.bottom === 'number' && Number.isFinite(s.bottom) && s.bottom >= 0 && s.bottom < 10, `sign ${i} bottom`);
  if (s.colour !== undefined) assert.ok(s.kind === 'street-name' && s.colour === 'blue', `sign ${i} colour only blue on street-name`);
}

// Two separate exits from the Keltic loop. The Lauchlin junction farther east
// already has a sign in the original survey.
const judiqueStops = OBSERVED_ROAD_SIGNS.filter(s => s.exact && s.kind === 'stop'
  && ['Keltic Drive', 'Lauchlin Drive', 'Hillsdale Road'].includes(s.road));
assert.deepEqual(judiqueStops.map(s => s.road).sort(),
  ['Hillsdale Road', 'Keltic Drive', 'Keltic Drive', 'Lauchlin Drive']);
assert.equal(new Set(judiqueStops.map(s => s.at.join(','))).size, 4, 'four distinct stop positions');

// 2. Synthetic tests: direction invariance (straight + corner tie), 1884 gating, side & facing vector verification, and perpendicular rejection.
{
  const village = [100, 1100];
  const entry = { road: 'Test Road', at: [100, 1050], bearing: 0, side: 1, kind: 'stop' };
  const northRoad = { id: 1, name: 'Test Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[0, 100], [0, 0]] };
  const southRoad = { id: 2, name: 'Test Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[0, 0], [0, 100]] };
  const eastRoad = { id: 3, name: 'Test Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[-50, 50], [50, 50]] };

  const mN = matchObservedSign(northRoad, entry, village);
  const mS = matchObservedSign(southRoad, entry, village);
  assert.ok(mN && mS, 'matches both forward and reversed road polylines');
  assert.ok(Math.abs(mN.x - mS.x) < 1e-6 && Math.abs(mN.z - mS.z) < 1e-6, 'exact same world position regardless of polyline direction');
  assert.ok(Math.abs(mN.yaw - mS.yaw) < 1e-6, 'exact same facing yaw regardless of polyline direction');
  assert.ok(mN.x > 3.5, `right shoulder of northbound road is East (got x=${mN.x.toFixed(2)})`);
  assert.ok(Math.cos(mN.yaw) > 0.99 && Math.abs(Math.sin(mN.yaw)) < 0.01, `sign faces South toward northbound traffic (yaw=${mN.yaw.toFixed(3)})`);

  // Corner tie regression: 45-degree bearing right at a 90-degree vertex must stay invariant when polyline reverses.
  const cornerEntry = { road: 'Corner Road', at: [100, 1100], bearing: 45, side: 1, kind: 'warning', symbol: 'curve-right' };
  const cornerFwd = { id: 4, name: 'Corner Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[0, 10], [0, 0], [10, 0]] };
  const cornerRev = { id: 5, name: 'Corner Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[10, 0], [0, 0], [0, 10]] };
  const cF = matchObservedSign(cornerFwd, cornerEntry, village);
  const cR = matchObservedSign(cornerRev, cornerEntry, village);
  assert.ok(cF && cR, 'corner sign matches both directions');
  assert.ok(Math.abs(cF.x - cR.x) < 1e-6 && Math.abs(cF.z - cR.z) < 1e-6, `corner position invariant (got (${cF.x},${cF.z}) vs (${cR.x},${cR.z}))`);
  assert.ok(Math.abs(cF.yaw - cR.yaw) < 1e-6, `corner yaw invariant (got ${cF.yaw} vs ${cR.yaw})`);

  assert.equal(matchObservedSign(eastRoad, entry, village), null, 'perpendicular road is rejected');
  assert.equal(resolveObservedSigns([northRoad], village, false, [entry]).length, 0, '1884 era has no modern road signs');
  assert.equal(resolveObservedSigns([northRoad], village, true, [entry]).length, 1, 'modern era resolves sign');

  // Exact placement (40 m rule, bridge rule, no bearing check, size/bottom, two posts >= 1.35 m, island pair, 1884 & wrong road).
  const bridgeRoad = { id: 6, name: 'Exact Road', kind: 1, halfWidth: 3.6, bridge: true, pts: [[0, 100], [0, -100]] };
  const exactRoad = { id: 7, name: 'Exact Road', kind: 1, halfWidth: 3.6, bridge: false, pts: [[0, 100], [0, -100]] };
  const exE = { road: 'Exact Road', at: [139, 1050], bearing: 88.3, side: -1, exact: true, kind: 'no-entry', size: [0.6, 0.75], bottom: 1.5 };
  const mEx = matchObservedSign(exactRoad, exE, village), r88 = 88.3 * Math.PI / 180;
  assert.ok(mEx && Math.abs(mEx.x - 39) < 1e-6 && Math.abs(mEx.z - 50) < 1e-6 && Math.abs(Math.sin(mEx.yaw) + Math.sin(r88)) < 1e-6 && Math.abs(Math.cos(mEx.yaw) - Math.cos(r88)) < 1e-6, 'exact place & facing');
  assert.ok(mEx.width === 0.6 && mEx.height === 0.75 && mEx.bottomY === 1.5 && !mEx.twoPost, 'size/bottom override');
  assert.equal(matchObservedSign(exactRoad, { ...exE, at: [141, 1050] }, village), null, 'exact > 40 m rejected');
  assert.equal(matchObservedSign(exactRoad, { ...exE, exact: undefined, at: [120, 1050], bearing: 0 }, village), null, 'non-exact > 15 m rejected');
  assert.equal(matchObservedSign(bridgeRoad, { ...exE, at: [105, 1050] }, village), null, 'exact on bridge rejected');
  assert.ok(resolveObservedSigns([northRoad], village, true, [exE]).length === 0 && resolveObservedSigns([exactRoad], village, false, [exE]).length === 0, 'wrong road & 1884 rejected');
  assert.ok(signDimensions({ ...exE, size: [1.35, 1], bottom: 2.2 }).twoPost && !signDimensions({ ...exE, size: [1.34, 1], bottom: 2.2 }).twoPost && signDimensions({ road: 'R', at: [0, 0], bearing: 0, side: 1, kind: 'arrow-left' }).twoPost, 'two posts >= 1.35 m & arrow-left');
  for (const kind of NEW_KINDS) { const d = signDimensions({ road: 'R', at: [0, 0], bearing: 0, side: 1, kind }); assert.ok(d.width > 0 && d.height > 0 && d.bottomY >= 0 && typeof d.twoPost === 'boolean', `${kind} dims`); }
  const pair = resolveObservedSigns([exactRoad], village, true, [
    { road: 'Exact Road', at: [108, 1050], bearing: 131, side: 1, exact: true, kind: 'warning', symbol: 'split', size: [0.85, 0.85], bottom: 1.55 },
    { road: 'Exact Road', at: [108, 1050], bearing: 131, side: 1, exact: true, kind: 'island-board', size: [0.85, 0.6], bottom: 0.9 },
  ]);
  assert.ok(pair.length === 2 && Math.abs(pair[0].x - pair[1].x) < 1e-6 && Math.abs(pair[0].z - pair[1].z) < 1e-6, 'both island-sign parts kept');
}

// 3. RoadSigns lifecycle test: spatial cell culling, shaped FrontSide + backplate, bridgeRevision re-grounding, out-of-range disposal.
{
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => null,
    }),
  };
  try {
    let groundY = 10;
    let bridgeRev = 0;
    const mockTerrain = {
      dataRevision: 1, cartRoads: false, low: false, exag: 1, seaLevel: 0,
      heightAt: () => groundY,
    };
    const mockRoads = {
      roads: [
        { id: 1, name: 'Near Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[0, 100], [0, -100]] },
        { id: 2, name: 'Far Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[3000, 100], [3000, -100]] },
      ],
      get bridgeRevision() { return bridgeRev; },
    };
    const village = [1000, 2000];
    const testEntries = [
      { road: 'Near Road', at: [1000, 2000], bearing: 0, side: 1, kind: 'stop' },
      { road: 'Far Road', at: [4000, 2000], bearing: 0, side: 1, kind: 'warning', symbol: 'curve-right' },
    ];
    const rs = new RoadSigns(mockRoads, mockTerrain, village, false, true, testEntries);
    assert.equal(rs.placed.length, 2, 'placed both near and far signs');
    assert.equal(rs.group.children.length, 0, 'zero GPU meshes before entering cull range');

    // Out of range: stays completely unbuilt.
    rs.update(new THREE.Vector3(1500, 20, 0));
    assert.equal(rs.group.children.length, 0, 'stays unbuilt out of range');

    rs.update(new THREE.Vector3(0, 20, 0));
    assert.equal(rs.group.children.length, 1, 'one mesh for the near cell only');
    const [mesh] = rs.group.children, pos = mesh.geometry.attributes.position;
    assert.ok(mesh.frustumCulled && mesh.material.side === THREE.FrontSide, 'culled, no mirrored back');
    assert.equal(pos.count, 32, '20 post, 8 back and 4 face vertices');
    assert.equal(mesh.geometry.index.count, 18 * 3, '10 post, 6 back and 2 face triangles');
    // Verify shaped backplate triangles wind outward along -Z and intercept a rear-facing ray for every shaped sign kind.
    for (const kind of ['stop', 'yield', 'warning', 'rail-crossbuck']) {
      const probe = new RoadSigns(mockRoads, mockTerrain, village, false, true, [
        { road: 'Near Road', at: [1000, 2000], bearing: 0, side: 1, kind },
      ]);
      probe.update(new THREE.Vector3(0, 20, 0));
      const pm = probe.group.children[0];
      const g = pm.geometry, pos = g.attributes.position, norm = g.attributes.normal;
      let agree = 0, oppose = 0;
      for (let i = 0; i < g.index.count; i += 3) {
        const i0 = g.index.getX(i), i1 = g.index.getX(i + 1), i2 = g.index.getX(i + 2);
        if (i0 < 20 || i0 >= pos.count - 4) continue;
        const a = new THREE.Vector3().fromBufferAttribute(pos, i0);
        const b = new THREE.Vector3().fromBufferAttribute(pos, i1);
        const c = new THREE.Vector3().fromBufferAttribute(pos, i2);
        const cross = b.sub(a).cross(c.sub(a));
        const n = new THREE.Vector3().fromBufferAttribute(norm, i0);
        if (cross.dot(n) > 0) agree++; else oppose++;
      }
      assert.ok(agree > 0 && oppose === 0, `${kind} backplate triangles must align with -Z normal (agree=${agree}, oppose=${oppose})`);
      probe.group.updateMatrixWorld(true);
      const s = probe.placed[0];
      const ray = new THREE.Raycaster(new THREE.Vector3(s.x + 0.08, groundY + s.bottomY + s.height * 0.5 + 0.05, s.z - 2), new THREE.Vector3(0, 0, 1));
      assert.ok(ray.intersectObject(pm).length > 0, `${kind} backplate must be visible from behind`);
      probe.dispose();
    }
    const paired = new RoadSigns(mockRoads, mockTerrain, village, false, true, [
      { ...testEntries[0], kind:'warning', symbol:'turn-right', plaque:'DO NOT\nLITTER' },
    ]);
    const near=new THREE.Vector3(0,20,0);
    paired.update(near);
    const post = paired.placed[0];
    const heights = () => {
      const a=paired.group.children[0].geometry.attributes.position;
      assert.ok(a.count === 36, 'post, warning and plaque '+a.count);
      return Array.from({length:a.count},(_,i)=>a.getY(i));
    };
    const upright = heights();
    const down = {dx:1,dz:0,angle:Math.PI/2};
    const checkPose = expected => heights().forEach((y,i)=>assert.ok(Math.abs(y-expected[i])<1e-5));
    paired.tip(post,down);
    const fallen = heights();
    assert.ok(fallen.slice(-4).every((y,i)=>y < upright.at(i-4)-.35),'plaque follows the warning');
    paired.update(new THREE.Vector3(1500,20,0));
    assert.equal(paired.group.children.length,0);
    paired.update(near);
    checkPose(fallen);
    paired.tip(post);
    checkPose(upright);
    paired.dispose();
    for(const low of [true,false]){
      const postEntry={...testEntries[0],kind:'stop',backNoExit:true,streetBlades:[['STRAITVIEW ST',149],['PRINCE ST',82]]};
      const cross=new RoadSigns(mockRoads,mockTerrain,village,low,true,[postEntry]);
      cross.update(near);
      assert.equal(cross.placed.length,1,'only the original stop takes a hit');
      const [owner]=cross.placed;
      const bladeHeights=()=>{
        const {position,normal}=cross.group.children[0].geometry.attributes;
        // One stop with a No Exit back and two double-sided names. No extra posts.
        assert.equal(position.count,32+5*24);
        const face=i=>32+24*(i+1)+20;
        if(!cross.fallen.has(owner))assert.ok(Math.abs(normal.getZ(55)+normal.getZ(31))<1e-5);
        if(!cross.fallen.has(owner))for(let j=0;j<4;j++){
          const k=face(j);
          const theta=-(postEntry.streetBlades[j>>1][1]+(j%2?90:-90))*Math.PI/180;
          assert.ok(Math.abs(normal.getX(k)-Math.sin(theta))<1e-5 && Math.abs(normal.getZ(k)-Math.cos(theta))<1e-5);
          assert.ok(position.getY(k)>position.getY(31));
          if(j>=2)assert.ok(position.getY(k)>position.getY(face(j-2)+2));
        }
        return Array.from({length:position.count},(_,i)=>position.getY(i));
      };
      const up=bladeHeights();
      const top=Math.max(...up)-groundY;
      assert.ok(Math.abs(top-3.076)<.001);
      let hits=0,reach=0;
      const terrain={heightAt:(x,z)=>{
        reach=Math.max(reach,Math.hypot(x-owner.x,z-owner.z));
        return groundY;
      }};
      const damage=new RoadsideDamage(terrain,null,null,cross,null,{smash:()=>hits++});
      const car={x:owner.x,z:owner.z+2.37,y:groundY+top+.25,heading:0,vx:0,vz:-13,speed:13,spec:CAR_SPEC};
      damage.step(1/60,car);
      assert.equal(hits,0);
      car.y=groundY+top-.09;
      damage.step(1/60,car);
      assert.equal(hits,1,'contact at the upper street name');
      assert.ok(Math.abs(reach-top)<.001,'check the ground at the tip of the assembly');
      damage.reset();
      assert.deepEqual(bladeHeights(),up);
      cross.tip(owner,down);
      const tipped=bladeHeights();
      assert.ok(tipped.slice(32).every((y,i)=>y<up[32+i]-.8));
      cross.update(new THREE.Vector3(1500,20,0));
      cross.update(near);
      assert.deepEqual(bladeHeights(),tipped,'both street names fall with the stop');
      cross.tip(owner);
      assert.deepEqual(bladeHeights(),up);
      cross.dispose();
      const lone=new RoadSigns(mockRoads,mockTerrain,village,low,true,[
        {...testEntries[0],kind:'stop',streetBlades:[['NOVA CRT',322.54]]}]);
      lone.update(near);
      assert.equal(lone.placed.length,1);
      const points=lone.group.children[0].geometry.attributes.position;
      assert.equal(points.count,32+2*24);
      const topName=Math.max(...Array.from({length:points.count},(_,i)=>points.getY(i)))-groundY;
      assert.ok(Math.abs(topName-2.81)<.001 && Math.abs(lone.placed[0].assembledHeight-topName)<.001);
      lone.dispose();
      const warning={...testEntries[0],kind:'warning',onPole:true,exact:true,at:[1003,2000],
        text:'DANGEROUS\nINTERSECTION',size:[.63,.63],bottom:1.83};
      const mount={x:1003,y:2000,n:4,road:1,heading:0,light:false,transformer:false};
      let level=5, height=groundY;
      const poleTerrain={...mockTerrain,low,surfaceAt:()=>({level}),heightAt:()=>height};
      const hardware=(poles,skip,moves)=>new Props({crs:'EPSG:2961',poles,
        mailboxes:[],communityBoxes:[],serviceDrops:[]},village,poleTerrain,skip,moves);
      const bind=p=>new RoadSigns(mockRoads,mockTerrain,village,low,true,[warning],p);
      for(const posts of [null,hardware([]),hardware([mount,mount]),
          hardware([{...mount,road:2}]),hardware([{...mount,x:1003.05}]),hardware([mount],()=>true)]){
        const empty=bind(posts);
        assert.equal(empty.placed.length,0);
        empty.dispose();
      }
      const poles=hardware([{...mount,x:1001},{...mount,x:1006}],e=>e===1001,
        [{index:1,from:[1006,2000],to:[1003,2000]}]);
      const mounted=bind(poles);
      assert.equal(mounted.placed.length,1);
      const [board]=mounted.placed;
      assert.equal(board.poleIndex,0);
      mounted.update(near);
      const sample=()=>{
        const p=mounted.group.children[0].geometry.attributes.position;
        assert.equal(p.count,8,'the pole carries the diamond without a separate metal post');
        return Array.from({length:p.count},(_,i)=>[p.getX(i),p.getY(i),p.getZ(i)]);
      };
      const camera=new THREE.PerspectiveCamera();
      // Normal frames paint signs first. Held frames may only update the posts.
      const step=(held=false)=>{
        if(!held)mounted.update(near);
        poles.nextUpdate=0;
        poles.update(camera);
      };
      const invisible=()=>sample().every(([,y])=>y< -100);
      assert.ok(invisible(),'do not draw a plaque before the pole arrives');
      step();
      assert.ok(invisible(),'the coarse horizon cannot ground a pole');
      level=7;
      mounted.update(near);
      assert.ok(invisible(),'wait for the actual painted post');
      step();
      const start=sample();
      height=groundY+1;
      step();
      assert.deepEqual(sample(),start,'the support retains its height at the same detail level');
      const post=[...poles.cells.values()].flatMap(c=>c.pending)
        .find(p=>p.position===poles.poles[0]).slots.find(s=>s.mesh.name==='pole');
      const matrix=()=>{
        const result=new THREE.Matrix4();
        post.mesh.getMatrixAt(post.index,result);
        return result;
      };
      const local=matrix().invert();
      const pins=start.map(p=>new THREE.Vector3(...p).applyMatrix4(local));
      const attached=()=>{
        const pose=matrix();
        for(const [i,p] of sample().entries()){
          const expected=pins[i].clone().applyMatrix4(pose);
          assert.ok(expected.distanceTo(new THREE.Vector3(...p))<1e-5,'same post and board pivot');
        }
      };
      assert.ok(start.every(([,y,z])=>y>groundY+1.8 && z>.12 && z<.15));
      let bumps=0;
      const strike=new RoadsideDamage(mockTerrain,null,poles,mounted,null,{smash:()=>bumps++});
      const carAtPole={x:board.x,z:board.z+2.32,y:groundY,heading:0,vx:0,vz:-14,speed:14,spec:CAR_SPEC};
      strike.step(1/60,carAtPole);
      assert.equal(bumps,1);
      assert.ok(poles.fallen.has(poles.poles[0]) && mounted.fallen.has(board));
      strike.step(.12,carAtPole);
      strike.draw();
      attached();
      level=8;
      step(true);
      attached();
      strike.step(2,carAtPole);
      strike.draw();
      attached();
      const tippedBoard=sample();
      assert.ok(tippedBoard.every(([,y])=>y<height+.3));
      mounted.update(new THREE.Vector3(1500,20,0));mounted.update(near);
      assert.deepEqual(sample(),tippedBoard);
      camera.position.set(2300,0,0);
      step();
      assert.ok(invisible());
      strike.reset();
      assert.equal(poles.fallen.size,0);
      camera.position.set(0,0,0);
      step();
      attached();
      for(const [i,p] of sample().entries())assert.ok(Math.abs(p[1]-start[i][1]-1)<1e-5);
      camera.position.set(2300,0,0);
      step(true);
      assert.ok(invisible());
      camera.position.set(0,0,0);
      step(true);
      attached();
      mounted.dispose();
      step(true);
      assert.equal(mounted.group.children.length,0);
    }

    const before = Array.from({ length: pos.count }, (_, i) => pos.getY(i));
    assert.ok(mesh.geometry.boundingSphere, 'initial sign bounds');
    const centerY = mesh.geometry.boundingSphere.center.y;
    for (const delta of [4.5, -2]) {
      const version = pos.version;
      groundY = 10 + delta;
      if (delta > 0) bridgeRev++; else mockTerrain.dataRevision++;
      rs.update(new THREE.Vector3(0, 20, 0));
      assert.ok(pos.version > version, 'refit marks positions for upload');
      assert.ok(Math.abs(mesh.geometry.boundingSphere.center.y - centerY - delta) < 1e-4, 'bounds follow refit');
      before.forEach((y, i) => assert.ok(Math.abs(pos.getY(i) - y - delta) < 1e-4, `refit vertex ${i}`));
    }

    // Leave cull range: disposes cell and shared atlas/materials back to zero children.
    rs.update(new THREE.Vector3(1500, 20, 0));
    assert.equal(rs.group.children.length, 0, 'disposed back to zero GPU children out of range');
    assert.equal(rs.group.visible, false, 'hidden out of range');
    rs.update(new THREE.Vector3(0, 20, 0));
    assert.ok(rs.group.children.length === 1 && rs.group.children[0].material.map !== mesh.material.map, 'rebuild atlas on return');
    rs.dispose();
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
}

// 3b. Canvas stub, new faces/colours/text/tile bounds, backs <= faces, two-post & shared material checks, and 133-sign baseline.
{
  const NAMED = { white: [255, 255, 255], black: [0, 0, 0], red: [255, 0, 0], yellow: [255, 255, 0], green: [0, 128, 0], blue: [0, 0, 255], teal: [0, 128, 128] };
  const rgb = s => { const t = String(s ?? '').trim().toLowerCase(); let m; if (NAMED[t]) return NAMED[t]; if ((m = /^#([0-9a-f]{3})$/.exec(t))) return [...m[1]].map(h => parseInt(h + h, 16)); if ((m = /^#([0-9a-f]{6})$/.exec(t))) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); return (m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(t)) ? [+m[1], +m[2], +m[3]] : null; };
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const COL = {
    white: c => c[0] >= 210 && c[1] >= 210 && c[2] >= 210, black: c => c[0] <= 55 && c[1] <= 55 && c[2] <= 55,
    red: c => c[0] >= 150 && c[1] <= 70 && c[2] <= 70, yellow: c => c[0] >= 190 && c[1] >= 140 && c[2] <= 70 && c[0] >= c[1] + 25,
    yGreen: c => c[1] >= 180 && c[0] >= 140 && c[2] <= 90 && c[1] >= c[0] - 15, green: c => c[1] >= 75 && c[1] <= 165 && c[0] <= 60 && c[2] <= 100 && c[1] > c[0] + 40 && c[1] > c[2] + 15,
    streetBlue: c => d3(c, [29, 63, 115]) <= 45 && c[2] > c[1] && c[2] > c[0] + 35, darkBlue: c => c[0] <= 65 && c[1] <= 95 && c[2] >= 60 && c[2] <= 155 && c[2] > c[1] && c[2] > c[0] + 20,
    townBlue: c => d3(c, [27, 51, 80]) <= 45 && c[2] > c[1] && c[2] > c[0] + 20, teal: c => c[1] >= 100 && c[2] >= 100 && Math.max(c[1], c[2]) - c[0] >= 25 && c[2] >= c[1] * 0.65 && c[1] >= c[2] * 0.65,
  };
  const clipBox = (a, b) => (a && b && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1])
    ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] : null;
  // The part of Path2D that signs use: a copy, the plain calls, and SVG text with M, L, H, V, Q, C and Z.
  class Path2DStub {
    calls = [];
    constructor(from) {
      if (from instanceof Path2DStub) { this.calls = [...from.calls]; return; }
      let x = 0, y = 0;
      for (const [, op, rest] of (from ?? '').matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
        const v = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number), size = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, Z: 0 }[op];
        assert.ok(size !== undefined && (size ? v.length && v.length % size === 0 : !v.length), `Path2D text: ${op}${rest}`);
        for (let i = 0; i < v.length; i += size) {
          const a = v.slice(i, i + size), full = op === 'H' ? [a[0], y] : op === 'V' ? [x, a[0]] : a;
          [x, y] = full.slice(-2);
          this.calls.push([{ M: 'moveTo', Q: 'quadraticCurveTo', C: 'bezierCurveTo' }[op] ?? 'lineTo', ...full]);
        }
      }
    }
    moveTo(...v) { this.calls.push(['moveTo', ...v]); }
    lineTo(...v) { this.calls.push(['lineTo', ...v]); }
    closePath() {}
  }
  globalThis.Path2D ??= Path2DStub;
  const makeRec = () => {
    const canvases = [];
    const createElement = () => {
      const ops = [], stack = [];
      let m = [1, 0, 0, 1, 0, 0], clip = [-1e9, -1e9, 1e9, 1e9], pb = null, cur = [0, 0];
      const pt = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      const add = (x, y) => { const [tx, ty] = pt(x, y); pb = pb ? [Math.min(pb[0], tx), Math.min(pb[1], ty), Math.max(pb[2], tx), Math.max(pb[3], ty)] : [tx, ty, tx, ty]; cur = [x, y]; };
      const rBox = (x, y, w, h) => { const p = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => pt(a, b)); return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]; };
      const mul = (a, b, c, d, e, f) => { m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
      const push = (kind, col, box, ex) => { const b = clipBox(box, clip); if (b) ops.push({ kind, rgb: rgb(col), box: b, ...ex }); };
      const curve = (x, y, rx, ry, rot, a0, a1, ccw) => {
        let sw = a1 - a0; if (Math.abs(sw) >= Math.PI * 2 - 1e-6) sw = Math.PI * 2; else if (ccw) while (sw >= 0) sw -= Math.PI * 2; else while (sw <= 0) sw += Math.PI * 2;
        for (let i = 0, cr = Math.cos(rot), sr = Math.sin(rot); i <= 16; i++) { const a = a0 + sw * i / 16, lx = Math.cos(a) * rx, ly = Math.sin(a) * ry; add(x + lx * cr - ly * sr, y + lx * sr + ly * cr); }
      };
      const fpx = () => parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? '12');
      const txt = (col, t, x, y, maxWidth) => { const [tx, ty] = pt(x, y); push('text', col, [tx, ty, tx, ty], { text: String(t), fontPx: fpx() * Math.hypot(m[2], m[3]), textAlign: ctx.textAlign, lx: tx, maxWidth }); };
      // Painting a Path2D leaves the canvas's own path alone.
      const withPath = (path, paint) => { if (!path) return paint(); const was = [pb, cur]; pb = null; for (const [name, ...v] of path.calls) ctx[name](...v); paint(); [pb, cur] = was; };
      const ctx = {
        fillStyle: '#000', strokeStyle: '#000', font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1,
        save() { stack.push({ m: [...m], clip: [...clip], p: { fillStyle: ctx.fillStyle, strokeStyle: ctx.strokeStyle, font: ctx.font, textAlign: ctx.textAlign, lineWidth: ctx.lineWidth } }); },
        restore() { const s = stack.pop(); if (s) { m = s.m; clip = s.clip; Object.assign(ctx, s.p); } },
        translate(x, y) { mul(1, 0, 0, 1, x, y); }, scale(x, y) { mul(x, 0, 0, y, 0, 0); }, rotate(a) { mul(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0); },
        transform: mul, setTransform(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) { m = [a, b, c, d, e, f]; }, resetTransform() { m = [1, 0, 0, 1, 0, 0]; },
        setLineDash() {}, getLineDash() { return []; }, beginPath() { pb = null; }, closePath() {}, moveTo: add, lineTo: add, arcTo(a, b, c, d) { add(a, b); add(c, d); },
        quadraticCurveTo(cx, cy, x, y) { const [x0, y0] = cur; for (const t of [0.25, 0.5, 0.75, 1]) { const u = 1 - t; add(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y); } },
        bezierCurveTo(a, b, c, d, x, y) { const [x0, y0] = cur; for (const t of [0.25, 0.5, 0.75, 1]) { const u = 1 - t; add(u ** 3 * x0 + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * x, u ** 3 * y0 + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * y); } },
        arc(x, y, r, a0, a1, ccw = false) { curve(x, y, r, r, 0, a0, a1, ccw); }, ellipse: curve,
        rect(x, y, w, h) { add(x, y); add(x + w, y); add(x + w, y + h); add(x, y + h); }, roundRect(x, y, w, h) { ctx.rect(x, y, w, h); },
        clip() { if (pb) clip = clipBox(clip, pb) ?? [0, 0, 0, 0]; }, clearRect() {},
        fill(path) { withPath(path, () => { if (pb) push('fill', ctx.fillStyle, pb); }); }, stroke(path) { withPath(path, () => { if (pb) push('stroke', ctx.strokeStyle, pb); }); },
        fillRect(x, y, w, h) { push('fillRect', ctx.fillStyle, rBox(x, y, w, h), { style: ctx.fillStyle }); }, strokeRect(x, y, w, h) { push('strokeRect', ctx.strokeStyle, rBox(x, y, w, h)); },
        fillText(t, x, y, maxWidth) { txt(ctx.fillStyle, t, x, y, maxWidth); }, strokeText(t, x, y) { txt(ctx.strokeStyle, t, x, y); }, measureText(t) { return { width: String(t).length * fpx() * 0.6 }; },
      };
      const c = { width: 0, height: 0, ops, stack, getContext: () => ctx }; canvases.push(c); return c;
    };
    return { canvases, createElement };
  };

  const prevDoc = globalThis.document, mockTerrain = { dataRevision: 1, cartRoads: false, low: false, exag: 1, seaLevel: 0, heightAt: () => 10 };
  const baseRoad = { id: 1, name: 'Reeves Street', kind: 1, halfWidth: 3.6, bridge: false, pts: [[0, 100], [0, -100]] };
  const probe = entry => {
    const rec = makeRec(); globalThis.document = { createElement: rec.createElement };
    const testRoad = entry.road ? { ...baseRoad, name: entry.road } : baseRoad;
    const rs = new RoadSigns({ roads: [testRoad], bridgeRevision: 0 }, mockTerrain, [1000, 2000], false, true, [{ road: testRoad.name, at: [1008, 2000], bearing: 0, side: 1, exact: true, ...entry }]);
    rs.update(new THREE.Vector3(0, 20, 0));
    const [pm] = rs.group.children, c = rec.canvases[0], patch = c.ops.pop();
    assert.ok(rs.group.children.length === 1 && pm.material.vertexColors && pm.material.map && c.stack.length === 0 && c.ops.length > 0, `${entry.kind}: canvas/mesh`);
    assert.deepEqual([c.width, c.height, patch.kind, patch.style, patch.box], [320, 160, 'fillRect', '#ffffff', [192, 32, 288, 128]]);
    for (const op of c.ops) assert.ok(op.box[0] >= -2 && op.box[1] >= -2 && op.box[2] <= 162 && op.box[3] <= 162, `${entry.kind}: draw inside tile`);
    const s = rs.placed[0], hw = s.width * 0.5, topY = s.bottomY + s.height;
    const { position: pp, normal: pn, color: pc, uv } = pm.geometry.attributes;
    const face = pp.count - 4;
    for (let i = face; i < pp.count; i++) {
      assert.deepEqual([pc.getX(i), pc.getY(i), pc.getZ(i)], [1, 1, 1], 'white face vertex');
      assert.ok(uv.getX(i) > 0 && uv.getX(i) < 0.5 && uv.getY(i) > 0 && uv.getY(i) < 1, 'face inside tile');
    }
    let fz = 0, fMinY = Infinity, fMaxY = -Infinity, fMinX = Infinity, fMaxX = -Infinity, leftLeg = false, rightLeg = false, midLeg = false;
    for (let i = face; i < pp.count; i++) { fz = pp.getZ(i) - s.z; fMinY = Math.min(fMinY, pp.getY(i) - 10); fMaxY = Math.max(fMaxY, pp.getY(i) - 10); fMinX = Math.min(fMinX, pp.getX(i) - s.x); fMaxX = Math.max(fMaxX, pp.getX(i) - s.x); }
    assert.ok(Math.abs(fMinY - s.bottomY) < 1e-3 && Math.abs(fMaxY - topY) < 1e-3 && Math.abs(fMaxX - fMinX - s.width) < 1e-3, `${entry.kind}: face size/bottom`);
    for (let i = 0; i < face; i++) {
      // The white patch spans 6 x 6 texels at mip 4.
      assert.deepEqual([uv.getX(i), uv.getY(i)], [0.75, 0.5], 'post UV at white patch centre');
      const lx = pp.getX(i) - s.x, ly = pp.getY(i) - 10, lz = pp.getZ(i) - s.z, r = pc.getX(i), g = pc.getY(i), b = pc.getZ(i);
      assert.ok(lz < fz - 1e-4 && Math.abs(lx) <= hw + 1e-3 && ly <= topY + 1e-3 && Math.abs(r - g) < 0.08 && Math.abs(g - b) < 0.08 && r > 0.25 && r < 0.75, `${entry.kind}: grey back <= face`);
      assert.deepEqual([r, g, b], (lz < -0.019 ? [0.42, 0.44, 0.45] : [0.48, 0.50, 0.51]).map(Math.fround), 'linear metal colour');
      if (ly < s.bottomY - 0.05) { if (lx < -0.15) leftLeg = true; else if (lx > 0.15) rightLeg = true; else if (Math.abs(lx) < 0.08) midLeg = true; }
      if (lz > -0.019 || (!s.twoPost && Math.abs(lx) > 0.05)) assert.ok(ly >= s.bottomY - 1e-3, `${entry.kind}: back not below face`);
    }
    for (let i = 0; i < pm.geometry.index.count; i += 3) {
      const i0 = pm.geometry.index.getX(i), a = new THREE.Vector3().fromBufferAttribute(pp, i0);
      const cr = new THREE.Vector3().fromBufferAttribute(pp, pm.geometry.index.getX(i + 1)).sub(a).cross(new THREE.Vector3().fromBufferAttribute(pp, pm.geometry.index.getX(i + 2)).sub(a));
      if (cr.lengthSq() > 1e-12) assert.ok(cr.dot(new THREE.Vector3().fromBufferAttribute(pn, i0)) > 0, `${entry.kind}: winding`);
    }
    rs.group.updateMatrixWorld(true);
    const hit = (lx, ly) => new THREE.Raycaster(new THREE.Vector3(s.x + lx, 10 + ly, s.z - 2), new THREE.Vector3(0, 0, 1)).intersectObject(pm).length > 0;
    assert.ok((leftLeg && rightLeg && !midLeg) === s.twoPost && hit(Math.min(0.12, hw * 0.55), s.bottomY + s.height * 0.5), `${entry.kind}: posts & back ray`);
    // Probe inside the painted 95% of the tile, so a plain rectangular back fails on every shaped sign.
    const hh = s.height * 0.5, mid = s.bottomY + hh, at = (u, v) => hit(u * hw, mid + v * hh);
    if (entry.kind === 'school-zone') assert.ok(!at(-0.9, 0.9) && !at(0.9, 0.9) && at(0.9, -0.9) && at(-0.9, 0.5), 'school-zone: pointed back');
    else if (entry.kind === 'bus-stop') {
      const r = 0.95 * hw, cy = topY - 0.05 * hh - r;
      for (const a of [20, 45, 70, 110, 135, 160]) {
        const c = Math.cos(a * Math.PI / 180), n = Math.sin(a * Math.PI / 180);
        assert.ok(hit(0.9 * r * c, cy + 0.9 * r * n) && !hit(1.05 * r * c, cy + 1.05 * r * n), `bus-stop: round back at ${a} degrees`);
      }
      assert.ok(!hit(0, topY - 0.03 * hh), 'bus-stop: post below the back');
    } else if (entry.kind === 'town-guide') {
      // The painted wave: x = 0, 35, 65, 100 and dip = 5, -6, 13, 3 (% of the sign).
      const b = (t, p) => p[0] * (1 - t) ** 3 + 3 * p[1] * (1 - t) ** 2 * t + 3 * p[2] * (1 - t) * t * t + p[3] * t ** 3;
      for (const t of [0.04, 0.2, 0.35, 0.5, 0.65, 0.8, 0.96]) {
        const u = 0.95 * (2 * b(t, [0, 0.35, 0.65, 1]) - 1), v = 0.95 * (1 - 2 * b(t, [0.05, -0.06, 0.13, 0.03]));
        assert.ok(at(u, v - 0.025) && !at(u, v + 0.015), `town-guide: back follows the wave at ${t}`);
      }
    } else if (entry.size && !['stop', 'yield', 'warning', 'rail-crossbuck'].includes(entry.kind)) assert.ok(at(0.9, 0.9) && at(-0.9, 0.9), `${entry.kind}: square back`);
    rs.dispose(); return { ops: c.ops, texts: c.ops.filter(o => o.kind === 'text'), w: 160 };
  };

  try {
    const hasCol = (r, k) => r.ops.some(o => o.rgb && COL[k](o.rgb));
    const cases = [
      [{ kind: 'no-entry', size: [0.6, 0.75], bottom: 1.5 }, ['white', 'red'], []], [{ kind: 'no-left-turn', size: [0.6, 0.9], bottom: 1.7 }, ['white', 'black', 'red'], []],
      [{ kind: 'crosswalk', size: [0.6, 0.75], bottom: 2.0 }, ['white', 'black'], []], [{ kind: 'crosswalk-ahead', size: [0.6, 1.25], bottom: 1.7 }, ['white', 'black'], ['PEDESTRIAN']],
      [{ kind: 'school-zone', size: [0.75, 1.5], bottom: 1.0, text: '30' }, ['yGreen', 'black', 'white'], ['30', 'km/h']], [{ kind: 'school-end', size: [0.75, 0.45], bottom: 2.1 }, ['yGreen', 'black'], ['END', 'SCHOOL', 'AREA']],
      [{ kind: 'town-guide', size: [1.15, 1.9], bottom: 1.3, text: '→ CIVIC CENTRE\n→ SAERC\n← WATERFRONT' }, ['townBlue', 'teal', 'white'], ['CIVIC CENTRE', 'SAERC', 'WATERFRONT']],
      [{ kind: 'highway-guide', size: [2.4, 2.2], bottom: 1.0, text: '4 EAST TO 104\n← Sydney\n← St. Peters\n-\nPoint Tupper →\nRight Lane' }, ['green', 'white'], ['4 EAST TO 104', 'Sydney', 'St. Peters', 'Point Tupper', 'Right Lane']],
      [{ kind: 'bus-stop', size: [0.42, 1.5], bottom: 0.9 }, ['yGreen', 'black', 'darkBlue'], []], [{ kind: 'island-board', size: [0.85, 0.6], bottom: 0.9 }, ['yellow', 'black'], []],
      [{ kind: 'warning', symbol: 'split', size: [0.85, 0.85], bottom: 1.55 }, ['yellow', 'black'], []], [{ kind: 'street-name', size: [0.95, 0.22], bottom: 2.55, text: 'SYDNEY RD', colour: 'blue' }, ['streetBlue', 'white'], ['SYDNEY RD']],
    ];
    const res = new Map();
    for (const [entry, cols, words] of cases) {
      const r = probe(entry); res.set(`${entry.kind}|${entry.symbol ?? ''}|${entry.colour ?? ''}`, r);
      for (const col of cols) assert.ok(hasCol(r, col), `${entry.kind} must paint ${col}`);
      const txt = r.texts.map(t => t.text).join(' ').toLowerCase();
      for (const w of words) assert.ok(txt.includes(w.toLowerCase()), `${entry.kind} must draw "${w}"`);
    }
    for (const kind of ['bus-stop', 'town-guide']) probe({ kind, text: 'TEST' });   // the shape follows the kind, with or without a measured size
    assert.ok(res.get('bus-stop||').texts.length === 0 && res.get('school-end||').texts.length >= 2, 'bus-stop no words; school-end 2 lines');
    assert.ok(probe({ kind: 'crosswalk', size: [0.6, 0.8], bottom: 1.7, text: '2' }).ops.length > res.get('crosswalk||').ops.length, 'crosswalk "2" two figures');
    for (const rows of [['EXIT 2','← West Bay Rd.','← Cleveland'], ['EXIT 2','West Bay Rd. →','Cleveland →']]) {
      const exit=probe({road:'Highway 105',kind:'guide',size:[2.52,1.54],text:rows.join('\n')});
      assert.deepEqual(exit.texts.map(t=>t.text),rows);
      assert.ok(['green','yellow','white','black'].every(c=>hasCol(exit,c)));
      assert.ok(COL.black(exit.texts[0].rgb) && exit.texts.slice(1).every(t=>COL.white(t.rgb)));
      assert.ok(exit.texts[0].box[1]<exit.texts[1].box[1] && exit.texts[1].box[1]<exit.texts[2].box[1]);
    }
    {
      const rec=makeRec();
      globalThis.document={createElement:rec.createElement};
      const entry={kind:'chevron-right',road:'Highway 105',bearing:0,side:-1,at:[992,2000],
        size:[.67,.88],exact:true,reverseChevron:true};
      const pair=new RoadSigns({roads:[{...baseRoad,name:entry.road}],bridgeRevision:0},mockTerrain,[1000,2000],false,true,[entry]);
      pair.update(new THREE.Vector3(0,20,0));
      const {position,normal,uv}=pair.group.children[0].geometry.attributes;
      const front=position.count-8,back=position.count-4;
      assert.equal(pair.placed.length,1,'one support on the outside of the curve');
      assert.ok(normal.getZ(front)>.99 && normal.getZ(back)<-.99);
      assert.notEqual(uv.getX(front),uv.getX(back),'opposite chevrons use separate tiles');
      assert.ok(position.getZ(back)<Math.min(...Array.from({length:front},(_,i)=>position.getZ(i))),
        'the reverse arrow is in front of the post');
      pair.dispose();
    }
    const labels=['↑  EVERWIND Terminals','Georgia Pacific Terminal  →','PORT HAWKESBURY PAPER  →'];
    const greenBoard=probe({kind:'guide',size:[3.34,2.49],text:labels.join('\n')});
    assert.deepEqual(greenBoard.texts.map(t=>t.text),labels);
    for(const word of greenBoard.texts){
      assert.ok(word.maxWidth>0 && word.lx-word.maxWidth/2>=14 && word.lx+word.maxWidth/2<=146,
        'leave room for the border and arrows on the industrial guide');
    }
    {
      const rec=makeRec();
      globalThis.document={createElement:rec.createElement};
      const blades=new RoadSigns({roads:[baseRoad],bridgeRevision:0},mockTerrain,[1000,2000],false,true,[
        {road:'Reeves Street',at:[1008,2000],bearing:0,side:1,kind:'stop',exact:true,
          backNoExit:true,streetBlades:[['STRAITVIEW ST',149],['PRINCE ST',82]]}]);
      blades.update(new THREE.Vector3(0,20,0));
      const ops=rec.canvases[0].ops;
      for(const name of ['STRAITVIEW ST','PRINCE ST']){
        const names=ops.filter(o=>o.kind==='text' && o.text===name);
        assert.equal(names.length,1,'share the text tile on both faces');
        assert.ok(names[0].maxWidth>0 && names[0].maxWidth<=130);
      }
      assert.ok(hasCol({ops},'streetBlue'));
      assert.deepEqual(ops.filter(o=>o.kind==='text' && (o.text==='NO' || o.text==='EXIT'))
        .map(o=>o.text),['NO','EXIT']);
      blades.dispose();
    }
    for(const plate of ['4-WAY','4 WAY','2-WAY']){
      const rec=makeRec();
      globalThis.document={createElement:rec.createElement};
      const signs=new RoadSigns({roads:[baseRoad],bridgeRevision:0},mockTerrain,[1000,2000],false,true,[
        {road:'Reeves Street',at:[1008,2000],bearing:0,side:1,kind:'stop',exact:true,
          plaque:plate,streetBlades:[['CRANDALL DR',55]]}]);
      signs.update(new THREE.Vector3(0,20,0));
      const ops=rec.canvases[0].ops;
      assert.equal(signs.placed.length,1);
      assert.deepEqual(ops.filter(p=>p.kind==='text').map(p=>p.text),['STOP',plate,'CRANDALL DR']);
      const label=ops.find(p=>p.text===plate);
      const cx=(label.box[0]+label.box[2])/2,cy=(label.box[1]+label.box[3])/2;
      assert.ok(COL.white(label.rgb) && ops.some(p=>p.rgb && COL.red(p.rgb) &&
        p.box[0]<cx && p.box[2]>cx && p.box[1]<cy && p.box[3]>cy));
      signs.dispose();
    }
    for (const low of [false,true]) for (const [symbol,number] of [['turn-right','50'],['reverse-left','45']]) {
      const rec=makeRec(), road={...baseRoad,name:'Gussieville Road'};
      globalThis.document={createElement:rec.createElement};
      const signs=new RoadSigns({roads:[road],bridgeRevision:0},mockTerrain,[1000,2000],low,true,[
        {road:road.name,at:[1008,2000],bearing:0,side:1,kind:'warning',exact:true,symbol,colour:'yellow',plaque:number+' km/h'}]);
      signs.update(new THREE.Vector3(0,20,0));
      assert.equal(signs.placed.length,1,'the advisory shares the warning post');
      const ops=rec.canvases[0].ops, labels=ops.filter(p=>p.kind==='text');
      assert.deepEqual(labels.map(p=>p.text),[number,'km/h']);
      assert.ok(labels[0].box[1]<labels[1].box[1] && labels[0].fontPx>labels[1].fontPx,'large number above the unit');
      const [x,y]=labels[0].box;
      assert.ok(ops.some(p=>p.rgb && COL.yellow(p.rgb) && p.box[0]<x && p.box[2]>x && p.box[1]<y && p.box[3]>y),
        'the advisory has a yellow face');
      signs.dispose();
    }
    {
      const panel=probe({kind:'regulatory',size:[.49,.56],colour:'yellow',text:'NO\nEXIT'});
      assert.deepEqual(panel.texts.map(p=>p.text),['NO','EXIT']);
      assert.ok(hasCol(panel,'yellow'));
    }
    {
      const warning=probe({kind:'warning',text:'DANGEROUS\nINTERSECTION'});
      assert.ok(hasCol(warning,'yellow'));
      assert.deepEqual(warning.texts.map(p=>p.text),['DANGEROUS','INTERSECTION']);
    }
    for(const low of [true,false]){
      const rec=makeRec();
      globalThis.document={createElement:rec.createElement};
      const entry={road:'Reeves Street',at:[1008,2000],bearing:0,side:-1,kind:'guide',exact:true,
        size:[4.03,3.94],bottom:2.12,colour:'blue',text:'NSCC\nStrait Area Campus\nNautical Institute'};
      const sign=new RoadSigns({roads:[baseRoad],bridgeRevision:0},mockTerrain,[1000,2000],low,true,[entry]);
      sign.update(new THREE.Vector3(0,20,0));
      assert.equal(sign.placed.length,1);
      assert.equal(sign.placed[0].twoPost,true);
      const ops=rec.canvases[0].ops;
      assert.deepEqual(ops.filter(o=>o.kind==='text').map(o=>o.text),
        ['nscc','Strait Area Campus','Nautical Institute']);
      const {normal,position,uv}=sign.group.children[0].geometry.attributes;
      const owner=sign.placed[0],last=position.count-4;
      const foot=Array.from({length:last-4},(_,i)=>Math.abs(position.getX(i)-owner.x));
      assert.ok(Math.min(...foot)>owner.width/2-.01,'neither post obscures the rear display');
      assert.ok(Math.abs(Math.max(...foot)-owner.frame.halfWidth)<.001,'post and collision footprint agree');
      for(const j of [last-4,last]){
        assert.equal(normal.getZ(j),j===last ? -1 : 1);
        assert.ok(uv.getX(j)<uv.getX(j+1));
        assert.ok((position.getX(j+1)-position.getX(j))*normal.getZ(j)>4);
      }
      sign.dispose();
    }
    const blueBoard=probe({kind:'guide',size:[3.18,1.61],colour:'blue',text:'Point Tupper\nHeavy Industrial Park'});
    for(const name of ['Point','Tupper','Heavy','Industrial','Park'])
      assert.ok(blueBoard.texts.some(t=>t.text===name),'industrial park board '+name);
    {
      const millEntry={kind:'guide',size:[1.08,.52],bottom:1.83,
        text:'Port Hawkesbury\n← Paper',plaque:'← STRAIT SUPPLIES'};
      const rec=makeRec();
      globalThis.document={createElement:rec.createElement};
      const mill=new RoadSigns({roads:[baseRoad],bridgeRevision:0},mockTerrain,[1000,2000],false,true,
        [{...millEntry,road:'Reeves Street',at:[1008,2000],bearing:0,side:1,exact:true}]);
      mill.update(new THREE.Vector3(0,20,0));
      const guide=mill.placed[0], pos=mill.group.children[0].geometry.attributes.position;
      assert.equal(guide.twoPost,false,'the two green panels use a single centre post');
      const foot=Array.from({length:pos.count},(_,i)=>i).filter(i=>pos.getY(i)<10);
      assert.ok(foot.length && foot.every(i=>Math.abs(pos.getX(i)-guide.x)<.04));
      const bottom=pos.count-4;
      assert.ok(pos.getX(bottom)<guide.x-.76 && pos.getX(bottom+1)>guide.x+.76,
        'the wider plate spans the post');
      assert.ok(pos.getY(bottom)>11 && pos.getY(bottom+2)<10+guide.bottomY);
      const panels=rec.canvases[0].ops;
      assert.deepEqual(panels.filter(o=>o.kind==='text').map(o=>o.text),['Port Hawkesbury','← Paper','← STRAIT SUPPLIES']);
      for(const left of [0,160]){
        const tile=panels.filter(o=>o.box[0]>=left && o.box[2]<=left+160 && o.box[3]<=160);
        assert.ok(hasCol({ops:tile},'green') && hasCol({ops:tile},'white'));
        for(const t of tile.filter(o=>o.kind==='text'))assert.ok(t.maxWidth<=130 && t.maxWidth>0);
      }
      mill.dispose();
    }
    {
      const rec=makeRec();
      globalThis.document={createElement:rec.createElement};
      const reminder=new RoadSigns({roads:[baseRoad],bridgeRevision:0},mockTerrain,[1000,2000],false,true,
        [{road:'Reeves Street',at:[1008,2000],bearing:0,side:1,exact:true,
          kind:'warning',symbol:'pavement-ends',bottom:1.53,size:[.93,.93],plaque:'DRIVE\nSLOWLY\nWE LOVE OUR\nCHILDREN'}]);
      reminder.update(new THREE.Vector3(0,20,0));
      const sign=reminder.placed[0], pos=reminder.group.children[0].geometry.attributes.position;
      assert.equal(reminder.placed.length,1);
      const corner=pos.count-4;
      assert.ok(Math.abs(pos.getX(corner)-sign.x+.28)<.001 && Math.abs(pos.getX(corner+1)-sign.x-.28)<.001);
      assert.ok(Math.abs(pos.getY(corner)-10.91)<.001 && Math.abs(pos.getY(corner+2)-11.47)<.001);
      const board=rec.canvases[0].ops.filter(o=>o.box[0]>=160 && o.box[2]<=320 && o.box[3]<=160);
      assert.ok(hasCol({ops:board},'green') && hasCol({ops:board},'white'));
      assert.deepEqual(board.filter(o=>o.kind==='text').map(o=>o.text),['DRIVE','SLOWLY','WE LOVE OUR','CHILDREN']);
      reminder.dispose();
    }
    for(const low of [true,false])for(const trail of [true,false]){
      const rec=makeRec();
      globalThis.document={createElement:rec.createElement};
      const text=trail?'Hemlock Trail':"Oaklee's Baseball Field";
      const entry={road:'Reeves Street',kind:'guide',at:[1008,2000],bearing:0,side:1,exact:true,text,
        parkBoard:trail?'trail':'baseball',size:trail?[1.71,1.28]:[2.34,1.46],bottom:trail?1.11:1.56};
      const board=new RoadSigns({roads:[baseRoad],bridgeRevision:0},mockTerrain,[1000,2000],low,true,[entry]);
      const near=new THREE.Vector3(0,20,0);
      board.update(near);
      const owner=board.placed[0], frame=owner.frame;
      assert.equal(board.placed.length,1);
      const ops=rec.canvases[0].ops;
      assert.deepEqual(ops.filter(p=>p.kind==='text').map(p=>p.text),[text]);
      assert.ok(ops.filter(p=>p.box[0]<160).length>15);
      const verts=()=>board.group.children[0].geometry.attributes;
      const {position:p,normal,uv}=verts();
      const extent=(axis,o)=>Math.max(...Array.from({length:p.count},(_,j)=>Math.abs(p.getComponent(j,axis)-o)));
      assert.ok(Math.abs(extent(0,owner.x)-frame.halfWidth)<.001);
      assert.ok(Math.abs(extent(2,owner.z)-frame.half)<.001);
      assert.ok(Math.abs(extent(1,10)-owner.assembledHeight)<.001);
      if(!trail){
        const a=p.count-8,b=p.count-4;
        assert.equal(normal.getZ(a),1);
        assert.equal(normal.getZ(b),-1);
        assert.ok(p.getX(a)<p.getX(a+1) && p.getX(b)>p.getX(b+1));
        assert.ok(uv.getX(a)<uv.getX(a+1) && uv.getX(b)<uv.getX(b+1));
      }
      const heights=()=>Array.from(verts().position.array).filter((_,i)=>i%3===1);
      const rest=heights();
      let hits=0;
      const contact=new RoadsideDamage(mockTerrain,null,null,board,null,{smash:()=>hits++});
      const car={x:owner.x+frame.halfWidth+.18,z:owner.z+2.26,y:10,heading:0,vx:0,vz:-13,speed:13,spec:CAR_SPEC};
      contact.step(1/60,car);
      assert.equal(hits,1,'impact on the frame outside the panel');
      if(!trail){
        // The outer post is in reach of the bike even with the bike
        // centre more than two metres from the centre of the board.
        const angled=new RoadSigns({roads:[baseRoad],bridgeRevision:0},mockTerrain,[1000,2000],low,true,
          [{...entry,bearing:18.43}]);
        angled.update(near);
        const post=angled.placed[0],dx=Math.sin(-post.yaw),dz=Math.cos(post.yaw);
        const bike={x:post.x+2.1,z:post.z+.342,y:10,heading:-Math.PI/2,vx:-1,vz:0,speed:1,spec:BIKE_SPEC};
        const gap=()=>Math.min(...BIKE_SPEC.envelope.circles.map(offset=>{
          const x=bike.x-post.x-offset,z=bike.z-post.z;
          return Math.hypot(Math.max(0,Math.abs(x*dx-z*dz)-frame.half),
            Math.max(0,Math.abs(x*dz+z*dx)-frame.halfWidth))-BIKE_SPEC.envelope.radius;
        }));
        const bump=new RoadsideDamage(mockTerrain,null,null,angled,null,{smash:()=>assert.fail('slow bump')});
        assert.ok(gap()<-.45);
        bump.step(1/120,bike);
        assert.ok(gap()>-1e-6,'clear the outside post at low speed, remaining gap '+gap());
        assert.equal(angled.fallen.size,0);
        angled.dispose();
      }
      contact.reset();
      board.tip(owner,{dx:0,dz:1,angle:Math.PI/2});
      const flat=heights();
      assert.ok(flat.every(y=>Math.abs(y-10)<.28));
      board.update(new THREE.Vector3(1500,20,0));
      board.update(near);
      assert.deepEqual(heights(),flat);
      board.tip(owner);
      assert.deepEqual(heights(),rest);
      board.dispose();
      const brakes=probe({kind:'regulatory',size:[.62,.91],bottom:1.75,text:'NO\nENGINE\nBRAKING'});
      assert.deepEqual(brakes.texts.map(t=>t.text),['NO','ENGINE','BRAKING']);
      assert.ok(brakes.ops.some(o=>o.kind==='fillRect' && o.box[1]<50 && COL.black(o.rgb)),'truck over the words');
    }
    const hg = res.get('highway-guide||'), hgR = hg.texts.find(t => t.text.includes('4 EAST TO 104')), hgL = hg.texts.find(t => t.text.includes('Sydney')), hgRt = hg.texts.find(t => t.text.includes('Point Tupper'));
    assert.ok(!hg.texts.some(t => t.text.trim() === '-') && hgR.fontPx < hgL.fontPx && (hgL.textAlign === 'left' || hgL.textAlign === 'start' || hgL.lx < hg.w * 0.48) && (hgRt.textAlign === 'right' || hgRt.textAlign === 'end' || hgRt.lx > hgL.lx + 2), 'highway-guide divider/size/alignment');
    assert.notEqual(res.get('warning|split|').ops.length, probe({ kind: 'warning', size: [0.85, 0.85], bottom: 1.55 }).ops.length, 'warning split differs from default !');
    for (const e of [{ kind: 'street-name', size: [0.95, 0.22], bottom: 2.55, text: 'SYDNEY RD' }, { kind: 'guide', size: [1.5, 0.8], bottom: 1.75, text: 'TEST', colour: 'blue' }]) {
      const r = probe(e); assert.ok(hasCol(r, 'green') && !hasCol(r, 'streetBlue'), `blue only on blue street-name (${e.kind})`);
    }
    // A split warning and the island board under it stand on one post, with a back plate each.
    {
      globalThis.document = { createElement: makeRec().createElement };
      const spot = { road: 'Reeves Street', at: [1008, 2000], bearing: 0, side: 1, exact: true };
      const parts = [{ ...spot, kind: 'warning', symbol: 'split', size: [0.85, 0.85], bottom: 1.55 }, { ...spot, kind: 'island-board', size: [0.85, 0.6], bottom: 0.9 }];
      const shape = list => {
        const rs = new RoadSigns({ roads: [baseRoad], bridgeRevision: 0 }, mockTerrain, [1000, 2000], false, true, list);
        rs.update(new THREE.Vector3(0, 20, 0));
        const p = rs.group.children.find(m => m.material.vertexColors).geometry.attributes.position;
        let feet = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) < 10) feet++;
        const n = { signs: rs.placed.length, feet, plates: p.count - 4 * rs.placed.length };
        rs.dispose(); return n;
      };
      const pair = shape(parts), warn = shape([parts[0]]), board = shape([parts[1]]);
      assert.equal(pair.signs, 2, 'both signs stand at the island');
      assert.ok(warn.feet > 0 && board.feet === warn.feet && pair.feet === warn.feet, `one post for the pair (${pair.feet} foot corners, one post has ${warn.feet})`);
      assert.equal(pair.plates, warn.plates + 4, 'the board keeps its own back plate');
      assert.ok(shape([{ ...parts[0], symbol: undefined }, parts[1]]).feet === warn.feet * 2, 'only a split warning lends its post');
    }
    function faceUvs(mesh) {
      const { uv, color } = mesh.geometry.attributes, values = [];
      for (let i = 0; i < uv.count; i++) if (color.getX(i) === 1) values.push(uv.getX(i), uv.getY(i));
      return new THREE.Float32BufferAttribute(values, 2);
    }
    const rec = makeRec(); globalThis.document = { createElement: rec.createElement };
    const rA = { id: 1, name: 'Reeves Street', kind: 1, halfWidth: 3.6, bridge: false, pts: [[495, 50], [495, -50]] }, rB = { id: 2, name: 'Reeves Street', kind: 1, halfWidth: 3.6, bridge: false, pts: [[525, 50], [525, -50]] };
    const multi = [...cases.map(([e], i) => ({ road: 'Reeves Street', at: [1485 + (i % 4) * 5, 2000 - Math.floor(i / 4) * 5], bearing: 0, side: 1, exact: true, ...e })), { road: 'Reeves Street', at: [1525, 2000], bearing: 0, side: 1, exact: true, kind: 'street-name', size: [0.95, 0.22], bottom: 2.55, text: 'SYDNEY RD' }];
    // Fill the last row so signs border the patch above and to the left.
    multi.push({ ...multi.at(-1), at: [1525, 1990], text: 'A' }, { ...multi.at(-1), at: [1525, 1980], text: 'B' });
    const mrs = new RoadSigns({ roads: [rA, rB], bridgeRevision: 0 }, mockTerrain, [1000, 2000], false, true, multi);
    assert.equal(mrs.group.children.length, 0, 'lazy: unbuilt before range'); mrs.update(new THREE.Vector3(512, 20, 0));
    const mats = new Set(mrs.group.children.map(m => m.material)), atlas = rec.canvases[0], rects = [], uvKeys = new Set();
    const [mat] = mats;
    assert.ok(mrs.group.children.length === 2 && mats.size === 1 && mat.type === 'MeshLambertMaterial' && mat.vertexColors && mat.map.anisotropy === 4 && mat.alphaTest === 0.5, 'one mesh per cell, shared atlas material');
    for (const fm of mrs.group.children) {
      const uv = faceUvs(fm), { color, uv: all } = fm.geometry.attributes;
      for (let i = 0; i < all.count; i++) if (color.getX(i) !== 1) {
        assert.ok(Math.abs(all.getX(i) * atlas.width - (atlas.width - 80)) < 1e-4 &&
          Math.abs(all.getY(i) * atlas.height - 80) < 1e-4, 'post UV at white patch centre');
      }
      for (let i = 0; i < uv.count; i += 4) {
        const u0 = uv.getX(i), v0 = uv.getY(i), u1 = uv.getX(i + 2), v1 = uv.getY(i + 2), k = `${u0.toFixed(4)},${v0.toFixed(4)},${u1.toFixed(4)},${v1.toFixed(4)}`;
        if (!uvKeys.has(k)) { uvKeys.add(k); rects.push([u0 * atlas.width + 1, (1 - v1) * atlas.height + 1, u1 * atlas.width - 1, (1 - v0) * atlas.height - 1]); }
      }
    }
    assert.equal(uvKeys.size, multi.length, 'blue and green street-name get distinct tiles');
    const patch = atlas.ops.at(-1), { width, height } = atlas;
    assert.deepEqual([patch.kind, patch.style, patch.box],
      ['fillRect', '#ffffff', [width - 128, height - 128, width - 32, height - 32]], '32 px white patch inset');
    for (let mip = 1; mip <= 4; mip++) {
      const reach = 2 * (1 << mip);
      // Undo the one-pixel trim used by the paint overlap check.
      for (const [l, t, r, b] of rects) {
        assert.ok(!clipBox(patch.box, [l - 1 - reach, t - 1 - reach, r + 1 + reach, b + 1 + reach]), `white patch clear at mip ${mip}`);
      }
    }
    rects.push(patch.box);
    for (const op of atlas.ops) assert.ok(rects.filter(tr => clipBox(op.box, tr)).length <= 1, 'no draw bleeds across tiles');
    mrs.update(new THREE.Vector3(5000, 20, 0));
    assert.ok(mrs.group.children.length === 0 && !mrs.group.visible && new RoadSigns({ roads: [rA], bridgeRevision: 0 }, { ...mockTerrain, cartRoads: true }, [1000, 2000], false, true, multi).placed.length === 0, 'cleanup & 1884 cartRoads');
    mrs.dispose();
    const empty = new RoadSigns({ roads: [], bridgeRevision: 0 }, mockTerrain, [0, 0], false, true, multi);
    empty.update(new THREE.Vector3());
    assert.ok(!empty.group.children.length && !empty.material && !empty.atlas && rec.canvases.length === 1, 'no resources without signs');
    // Pinned 133 older signs: place, yaw, size, twoPost and runtime tile-key grouping vs origin/main.
    globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
    const old133 = OBSERVED_ROAD_SIGNS.slice(0, OLD_COUNT), sRoads = [], sEntries = [], mLines = [];
    for (let i = 0; i < old133.length; i++) {
      const e = old133[i], rad = e.bearing * Math.PI / 180, ux = Math.sin(rad), uz = -Math.cos(rad), gx = 20 + (i % 12) * 12, gz = 20 + Math.floor(i / 12) * 12;
      const m = matchObservedSign({ id: i + 1, name: e.road, kind: 2, halfWidth: 3.0, bridge: false, pts: [[-ux * 10, -uz * 10], [ux * 10, uz * 10]] }, e, e.at);
      assert.ok(m, `old sign ${i} matches`); mLines.push(`${m.x.toFixed(4)}|${m.z.toFixed(4)}|${m.yaw.toFixed(6)}|${m.width.toFixed(4)}|${m.height.toFixed(4)}|${m.bottomY.toFixed(4)}|${m.twoPost ? 1 : 0}`);
      sRoads.push({ id: i + 1, name: e.road, kind: 2, halfWidth: 3.0, bridge: false, pts: [[gx, gz + 4], [gx, gz - 4]] }); sEntries.push({ ...e, at: [gx, -gz], bearing: 0 });
    }
    const oldRs = new RoadSigns({ roads: sRoads, bridgeRevision: 0 }, mockTerrain, [0, 0], false, true, sEntries); oldRs.update(new THREE.Vector3(80, 20, 80));
    const oldUv = faceUvs(oldRs.group.children[0]), oldUvMap = new Map();
    assert.equal(createHash('sha256').update(mLines.map((l, i) => {
      const k = `${oldUv.getX(i * 4).toFixed(4)},${oldUv.getY(i * 4).toFixed(4)},${oldUv.getX(i * 4 + 2).toFixed(4)},${oldUv.getY(i * 4 + 2).toFixed(4)}`;
      if (!oldUvMap.has(k)) oldUvMap.set(k, oldUvMap.size); return `${l}|${oldUvMap.get(k)}`;
    }).join('\n')).digest('hex'), OLD_133_SYNTH_HASH, '133 older signs unchanged in place, yaw, size and tile key vs origin/main');
    oldRs.dispose();
  } finally { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; }
}
console.log(`PASS synthetic, privacy, corner-invariance, lifecycle and 1884 checks (${OBSERVED_ROAD_SIGNS.length} entries)`);

// 4. Real baked-land verification across all six areas when --land is passed.
if (process.argv.includes('--land')) {
  const flatTerrain = { dataRevision: 1, cartRoads: false, low: false, exag: 1, seaLevel: 0, heightAt: () => 20, meshHeightAt: () => 20, surfaceAt: () => ({ ground: 20, level: 8, canopy: 0 }) };
  const areaNets = AREAS.map(area => {
    const manifest = JSON.parse(readFileSync(`data/baked/${area.base}/manifest.json`, 'utf8'));
    const roadData = JSON.parse(readFileSync(`data/baked/${area.base}/roads.json`, 'utf8'));
    const net = new Roads(roadData, manifest.village, flatTerrain);
    return { area, village: manifest.village, net };
  });

  let totalMatches = 0, overlapSigns = 0;
  for (let i = 0; i < OBSERVED_ROAD_SIGNS.length; i++) {
    const entry = OBSERVED_ROAD_SIGNS[i];
    let areasMatched = 0;
    for (const { area, village, net } of areaNets) {
      const hits = resolveObservedSigns(net.roads, village, true, [entry]);
      if (!hits.length) continue;
      areasMatched++;
      for (const h of hits) {
        const own = net.roads.find(r => r.id === h.roadId);
        assert.ok(own, `${area.id} sign ${i}: matched road ${h.roadId} exists`);
        const distFromCentre = Math.hypot(h.x - h.cx, h.z - h.cz);
        assert.ok(distFromCentre >= own.halfWidth + 0.5, `${area.id} sign ${i} (${entry.road}): too close to lane (${distFromCentre.toFixed(2)} m)`);
        assert.ok(!net.bridgeDeck?.(h.x, h.z, 0.2), `${area.id} sign ${i} (${entry.road}): overlaps bridge deck`);
        totalMatches++;
      }
    }
    assert.ok(areasMatched > 0, `sign ${i} (${entry.road} at ${entry.at}) matched no baked area`);
    if (areasMatched > 1) overlapSigns++;
  }

  // Pin all 133 older signs across all areas vs origin/main, and exact places/facing/sizes of all 23 Reeves Street signs in Point Tupper only.
  const oldLand = [], reevesRows = [];
  for (const { area, village, net } of areaNets) {
    for (const h of resolveObservedSigns(net.roads, village, true, OBSERVED_ROAD_SIGNS.slice(0, OLD_COUNT))) {
      oldLand.push(`${area.id}|${h.x.toFixed(4)}|${h.z.toFixed(4)}|${h.yaw.toFixed(6)}|${h.width.toFixed(4)}|${h.height.toFixed(4)}|${h.bottomY.toFixed(4)}|${h.twoPost ? 1 : 0}`);
    }
    const reevesHits = resolveObservedSigns(net.roads, village, true, OBSERVED_ROAD_SIGNS).filter(h => h.entry.road === 'Reeves Street');
    if (area.id !== 'pointtupper') { assert.equal(reevesHits.length, 0, `${area.id} has no Reeves Street signs`); continue; }
    assert.equal(reevesHits.length, 23, 'Point Tupper resolves all 23 Reeves Street signs including both island parts');
    reevesHits.forEach((h, j) => reevesRows.push(`${OLD_COUNT + j}|${h.x.toFixed(4)}|${h.z.toFixed(4)}|${Math.sin(h.yaw).toFixed(5)}|${Math.cos(h.yaw).toFixed(5)}|${h.width.toFixed(4)}|${h.height.toFixed(4)}|${h.bottomY.toFixed(4)}|${h.twoPost ? 1 : 0}`));
    const prevDoc = globalThis.document, canvases = [];
    globalThis.document = { createElement: () => { const c = { width: 0, height: 0, getContext: () => null }; canvases.push(c); return c; } };
    try { const rs = new RoadSigns(net, flatTerrain, village, false, true, OBSERVED_ROAD_SIGNS); rs.update(new THREE.Vector3(0, 20, 0)); assert.ok(canvases.length === 1 && canvases[0].width <= 1280 && canvases[0].height <= 1280, 'Point Tupper atlas <= 1280'); console.log('Point Tupper atlas', canvases[0].width, canvases[0].height); rs.dispose(); }
    finally { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; }
  }
  assert.equal(createHash('sha256').update(oldLand.join('\n')).digest('hex'), OLD_133_LAND_HASH, '133 older signs unchanged across baked areas vs origin/main');
  assert.equal(createHash('sha256').update(reevesRows.join('\n')).digest('hex'), REEVES_23_HASH, 'all 23 Reeves Street signs exact place, facing, size, bottom and posts');
  console.log(`PASS real baked land: ${OBSERVED_ROAD_SIGNS.length} entries, ${totalMatches} area matches (${overlapSigns} overlapping across areas)`);
}
