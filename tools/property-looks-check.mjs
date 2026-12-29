import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Buildings, applyBuildingFoundations, buildingAppearance, buildingSites, readBuildingStyles } from '../web/src/buildings.ts';
import { roofHeights } from '../web/src/drone.ts';
import { addedLookMailboxes, applyPropertyLookPack, applyPropertyLooks, areaPropertyLooks, filterGoneBuildings, filterGoneServiceDrops, goneMailboxIndices, mailboxBakeSignature, retiredMailboxBuildingIds } from '../web/src/property-looks.ts';
import { leanPropertyLooks } from '../web/property-looks-build.ts';
import { ChristmasDisplays } from '../web/src/christmas/display-builder.ts';
import { buildingAnchors } from '../web/src/christmas/placement.ts';
import { Mail } from '../web/src/mail.ts';
import { Props } from '../web/src/props.ts';
import { Roads } from '../web/src/roads.ts';
import { Route } from '../web/src/route.ts';
import { Ruts } from '../web/src/ruts.ts';
import { makeDay } from '../web/src/shift-rules.ts';
import { dailyPlan, drawCard, supplyFor } from '../web/src/daily-rules.ts';
import { placeYard } from '../web/src/yard-props-rules.ts';
import { AREA_MID_BOXES, buildingAnchorSeed, buildingFallbackHash, canonicalBuildingKind, harmonizeSharedBuildings, isSharedBuildingPosition } from '../web/src/shared-buildings.ts';
import { AREAS } from '../web/src/area.ts';
import { CANAL_ROUTE } from '../web/src/canal-route.ts';
import { AIRPORT } from '../web/src/airport-source.ts';
import { CausewaySite } from '../web/src/causeway-riprap.ts';
import { TROY_TRAILHEAD, TroyTrailheadSite } from '../web/src/troy-trailhead.ts';
import { MabouMainSite } from '../web/src/mabou-main-site.ts';
import { PorchSite } from '../web/src/porch-site.ts';
import { BlackstoneSite } from '../web/src/blackstone-site.ts';
import { BrookVillageSite } from '../web/src/brook-village-site.ts';
import { isHillsideBuilding, baxtersCoveBuildingArt, littleMabouBuildingArt, novemberFootprints } from '../web/src/november-buildings.ts';
import { PH_PLACES } from '../web/src/port-hawkesbury-site.ts';
import { PORT_HOOD_GAS_BUILDING } from '../web/src/porthood-gas-site.ts';
import { DEPOT_FRAME } from '../web/src/depot-site.ts';
import { SHOP as MARYVILLE_SHOP } from '../web/src/maryville-store-site.ts';
import { Home } from '../web/src/home.ts';
import { HomeSite } from '../web/src/home-site.ts';
import { JudiqueVillageSite } from '../web/src/judique-village-site.ts';
import { ChurchSite } from '../web/src/church-site.ts';
import { DrLaneSite } from '../web/src/drlane-site.ts';
import { drawnWithout } from '../web/src/place.ts';
import { chooseLotProps } from '../web/src/lot-props-rules.ts';

const sunDir = new THREE.Vector3(37, 24, 42).normalize();

// The published build leaves out the road and group names. The game must draw the same buildings without them.
{
  const folder = 'web/src/property-looks/';
  for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.json'))) {
    const source = fs.readFileSync(folder + file, 'utf8'), full = JSON.parse(source), lean = JSON.parse(leanPropertyLooks(source));
    const list = Object.entries(full.overrides).map(([id, { at }]) => ({
      id: Number(id), x: at[0], y: at[1], ground: 0, axisDeg: 0, length: 10, width: 8, eave: 3, ridge: 5, shape: 'gable', kind: 'shed',
    }));
    const drawn = applyPropertyLookPack(full, list);
    assert.ok(!list.length || drawn && Object.keys(drawn.styles).length + drawn.goneIds.size > 0, `${file}: no look was applied`);
    assert.deepEqual(applyPropertyLookPack(lean, list), drawn, `${file}: the published looks must draw the same buildings`);
    assert.ok(!('groups' in lean) && Object.values(lean.overrides).every((look) => !('group' in look) && !('road' in look)), `${file}: names left in the published looks`);
  }
  assert.match(fs.readFileSync('web/vite.artifact.config.ts', 'utf8'), /plugins:\[[^\]]*propertyLooksBuild\(\)/, 'the published build must use the lean looks');
}

// Exact 2D grid traversal (Amanatides & Woo) with per-axis target guards so corner endpoints and rounding never overshoot.
function visitCrossedGridCells(x0, z0, x1, z1, visit) {
  let cx = Math.floor(x0), cz = Math.floor(z0);
  const endX = Math.floor(x1), endZ = Math.floor(z1);
  visit(cx, cz);
  const dx = x1 - x0, dz = z1 - z0;
  const stepX = endX > cx ? 1 : endX < cx ? -1 : 0;
  const stepZ = endZ > cz ? 1 : endZ < cz ? -1 : 0;
  let tMaxX = stepX === 0 ? Infinity : ((stepX > 0 ? cx + 1 : cx) - x0) / dx;
  let tMaxZ = stepZ === 0 ? Infinity : ((stepZ > 0 ? cz + 1 : cz) - z0) / dz;
  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);
  while (cx !== endX || cz !== endZ) {
    if (cx === endX) tMaxX = Infinity;
    if (cz === endZ) tMaxZ = Infinity;
    if (tMaxX < tMaxZ) {
      cx += stepX;
      tMaxX = cx === endX ? Infinity : tMaxX + tDeltaX;
    } else if (tMaxZ < tMaxX) {
      cz += stepZ;
      tMaxZ = cz === endZ ? Infinity : tMaxZ + tDeltaZ;
    } else {
      if (cx !== endX) {
        cx += stepX;
        tMaxX = cx === endX ? Infinity : tMaxX + tDeltaX;
      }
      if (cz !== endZ) {
        cz += stepZ;
        tMaxZ = cz === endZ ? Infinity : tMaxZ + tDeltaZ;
      }
    }
    visit(cx, cz);
  }
}

// Regression cases for visitCrossedGridCells: corner endpoints and rounding ties must terminate without overshooting.
{
  const trace = (x0, z0, x1, z1) => {
    const out = [];
    visitCrossedGridCells(x0, z0, x1, z1, (cx, cz) => out.push(`${cx},${cz}`));
    return out;
  };
  assert.deepEqual(trace(0.5, 1.5, 1, 1), ['0,1', '1,1'], 'corner endpoint with cz===endZ must not step into row 0');
  assert.deepEqual(trace(0.5, 0.5, 1, 1), ['0,0', '1,1'], 'exact diagonal corner endpoint terminates cleanly');
  assert.deepEqual(trace(0.9, 0.2, 1.9999999999999998, 2.2), ['0,0', '1,0', '1,1', '1,2'],
    'axis reaching target early under rounding stays disabled while the other axis completes');
  assert.deepEqual(trace(0.9999999999999999, 0.2, 1.0, 2.2), ['0,0', '0,1', '0,2', '1,2'],
    'segment ending on x=1 vertical boundary finishes cleanly at (1,2)');
  assert.deepEqual(trace(0.2, 1.0000000000000002, 2.2, 1.0), ['0,1', '1,1', '2,1'],
    'negative tiny dz onto cell boundary never overshoots target row');
}
const DEFAULT_STYLE = {
  wall: '#dcd8ce', roof: '#3d4043', trim: '#f0eee7', roofMaterial: 'shingle',
  entrance: 'none', front: { end: false, side: 1 }, chimney: false, dormer: false,
  shutters: false, satelliteDish: false, skirting: false, silo: false,
};

// 1. Unit tests for new BuildingStyle fields (shed roof, storeys, dormers, attachedGarage, wing safety)
{
  const village = [0, 0];
  const baseHouse = {
    id: 1, x: 0, y: 0, ground: 10, axisDeg: 0, length: 14, width: 8, eave: 5.4, ridge: 8.2,
    footprint: [[-4, -7], [4, -7], [4, 7], [-4, 7]], roof: 'gable', kind: 'house', confidence: 0.9,
  };

  // Strict readBuildingStyles validation: accept valid new fields, reject coerced arrays and bad ranges
  const valid = readBuildingStyles({
    version: 1,
    styles: {
      '1': { ...DEFAULT_STYLE, roofShape: 'shed', storeys: 2, dormer: true, dormers: 2,
        attachedGarage: { end: false, side: 1, offset: 3.2, width: 2.8, doors: 1, door: '#e5e3db' } },
    },
  });
  assert.equal(valid['1'].roofShape, 'shed');
  assert.equal(valid['1'].storeys, 2);
  assert.equal(valid['1'].dormers, 2);
  assert.throws(() => readBuildingStyles({ version: 1, styles: { '1': { ...DEFAULT_STYLE, roofShape: ['shed'] } } }));
  assert.throws(() => readBuildingStyles({ version: 1, styles: { '1': { ...DEFAULT_STYLE, entrance: ['none'] } } }));
  assert.throws(() => readBuildingStyles({ version: 1, styles: { '1': { ...DEFAULT_STYLE, storeys: 4 } } }));
  assert.throws(() => readBuildingStyles({ version: 1, styles: { '1': { ...DEFAULT_STYLE, dormers: 4 } } }));
  assert.throws(() => readBuildingStyles({ version: 1, styles: { '1': { ...DEFAULT_STYLE, attachedGarage: { end: false, side: 2 } } } }));

  // Shed roof shape + outward normals in wall-shadows mode
  const plain = new Buildings([baseHouse], village, 1, 0, { '1': DEFAULT_STYLE });
  // On dense streets, retain all nearby geometry. Beyond ten cells the
  // trim can disappear. Restoring it must preserve all original indices.
  const streamed = new Buildings([baseHouse], village, 1, 0, { '1': DEFAULT_STYLE },
    undefined, undefined, undefined, 10);
  const sg=streamed.mesh.geometry;
  assert.deepEqual(sg.attributes.position.array, plain.mesh.geometry.attributes.position.array);
  const facing = new THREE.PerspectiveCamera();
  const visible = x => {
    facing.position.x=x;
    facing.updateMatrixWorld();
    streamed.mesh.onBeforeRender(null, null, facing);
    return sg.index.array.slice(0,sg.drawRange.count);
  };
  const close=visible(0);
  assert.equal(close.length,sg.attributes.position.count);
  assert.deepEqual(visible(128*10+127),close);
  const distant=visible(128*11);
  assert.ok(distant.length>0 && distant.length<close.length);
  assert.ok(distant.every((v,i)=>!i||v>distant[i-1]));
  assert.deepEqual(visible(0), close);
  streamed.mesh.geometry.dispose(); streamed.mesh.material.dispose();
  const miniHome = {end:1,panes:3,door:-.34,skirt:'#edeae3'};
  const cottage = { ...DEFAULT_STYLE, miniHome, skirting:true, storeys:1, roofShape:'gable',
    entrance:'deck', front:{end:false,side:-1} };
  for (const part of [{end:0},{panes:-1},{panes:1.5},{panes:4},{door:NaN},{door:.8},{skirt:'tan'}])
    assert.throws(()=>readBuildingStyles({version:1,styles:{'1':{...cottage,miniHome:{...miniHome,...part}}}}));
  const trailerSite={...baseHouse,eave:3.16,ridge:3.87,width:4.42,length:18};
  const range=new Map();
  const yardHome=new Buildings([trailerSite],village,1,0,{'1':cottage},undefined,undefined,range);
  const blankEnd=new Buildings([trailerSite],village,1,0,{'1':{...cottage,miniHome:{...miniHome,panes:0}}});
  assert.ok(yardHome.triangles>blankEnd.triangles,'fitted picture window faces the gable');
  assert.deepEqual(range.get(trailerSite),{first:0,end:yardHome.mesh.geometry.attributes.position.count,base:10});
  assert.equal(yardHome.clear.length,1);
  for(const b of [yardHome,blankEnd]){
    assert.ok(b.mesh.geometry.attributes.position.array.every(Number.isFinite));
    b.mesh.geometry.dispose();b.mesh.material.dispose();
  }
  const withShed = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, roofShape: 'shed' } });
  assert.notEqual(withShed.triangles, plain.triangles, 'shed roofShape changes geometry');
  const shedShadow = new Buildings([baseHouse], village, 1, 0,
    buildingAppearance('wall-shadows', false, sunDir, { '1': { ...DEFAULT_STYLE, roofShape: 'shed' } }));
  const sp = shedShadow.mesh.geometry.getAttribute('position');
  const sn = shedShadow.mesh.geometry.getAttribute('normal');
  const sc = shedShadow.mesh.geometry.getAttribute('closedWall');
  let shedClosedEnds = 0;
  for (let i = 0; i < sp.count; i += 3) {
    if (sc.getX(i) > 0 && Math.abs(sn.getY(i)) < 0.001) {
      assert.ok(sp.getX(i) * sn.getX(i) + sp.getZ(i) * sn.getZ(i) > 0, 'closed shed wall/end faces outward');
      if (Math.abs(Math.abs(sp.getZ(i)) - 7) < 0.01 && Math.abs(Math.abs(sp.getZ(i + 1)) - 7) < 0.01 && Math.abs(Math.abs(sp.getZ(i + 2)) - 7) < 0.01 &&
          Math.max(sp.getY(i), sp.getY(i + 1), sp.getY(i + 2)) > 16) {
        shedClosedEnds++;
      }
    }
  }
  assert.equal(shedClosedEnds, 2, 'both shed roof end triangles face outward and participate in closedWall');

  // Dormers scaling
  const d1 = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, dormer: true, dormers: 1 } });
  const d2 = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, dormer: true, dormers: 2 } });
  const d3 = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, dormer: true, dormers: 3 } });
  assert.ok(d1.triangles > plain.triangles && d2.triangles > d1.triangles && d3.triangles > d2.triangles, '1, 2 and 3 dormers scale cleanly');

  // Storeys on both long-wall and end-wall front faces
  const oneStorey = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, storeys: 1 } });
  const twoStorey = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, storeys: 2 } });
  assert.ok(twoStorey.triangles > oneStorey.triangles, 'storeys override changes long-wall window rows');
  const endOne = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, front: { end: true, side: 1 }, storeys: 1 } });
  const endTwo = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, front: { end: true, side: 1 }, storeys: 2 } });
  assert.ok(endTwo.triangles > endOne.triangles, 'storeys override adds upper row on road-facing gable end');
  const tallHouse = { ...baseHouse, eave: 7.5, ridge: 7.6, roof: 'flat' };
  const endThree = new Buildings([tallHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, front: { end: true, side: 1 }, roofShape: 'flat', storeys: 3 } });
  const endThreeAsTwo = new Buildings([tallHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, front: { end: true, side: 1 }, roofShape: 'flat', storeys: 2 } });
  assert.ok(endThree.triangles > endThreeAsTwo.triangles, 'storeys: 3 adds windows on tall house');
  // Verify the road-facing end wall itself carries three distinct window-row heights for storeys: 3
  // and only two for storeys: 2 — fails if the end-wall loop is removed.
  const endWallRowCount = (mesh) => {
    const endFaceZ = village[1] - tallHouse.y - tallHouse.length / 2;
    const baseX = tallHouse.x - village[0];
    const posAttr = mesh.geometry.getAttribute('position');
    // Collect distinct glass-pane heights (opening() draws at wall + 0.05..0.06, off the wall corners).
    const ys = [];
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i), z = posAttr.getZ(i), y = posAttr.getY(i) - tallHouse.ground;
      if (Math.abs(z - endFaceZ) > 0.045 && Math.abs(z - endFaceZ) < 0.075 && Math.abs(x - baseX) < tallHouse.width / 2 - 0.1 && Math.abs(x - baseX) > 0.8 && y > 0.5 && y < tallHouse.eave - 0.3) {
        ys.push(y);
      }
    }
    ys.sort((a, b) => a - b);
    const clusters = [];
    for (const y of ys) if (!clusters.length || y - clusters[clusters.length - 1] > 1.3) clusters.push(y);
    return clusters.length;
  };
  assert.equal(endWallRowCount(endThree.mesh), 3, 'storeys: 3 must draw three distinct window rows on the selected end wall');
  assert.equal(endWallRowCount(endThreeAsTwo.mesh), 2, 'storeys: 2 draws only two window rows on the selected end wall');

  // Attached garage: finite geometry, zero coplanar overlap with front door even when centred at doorU
  const narrowGarageHouse = { ...baseHouse, length: 9.4, width: 8.8 };
  const withGarage = new Buildings([narrowGarageHouse], village, 1, 0, {
    '1': { ...DEFAULT_STYLE, front: { end: false, side: 1 }, attachedGarage: { end: false, side: 1, offset: 0, width: 2.8, doors: 1 } },
  });
  assert.ok([...withGarage.mesh.geometry.getAttribute('position').array].every(Number.isFinite));
  // Check door and garage panels at offset 0.05 on side=+1 do not overlap horizontally (along z = -u)
  const gp = withGarage.mesh.geometry.getAttribute('position');
  const panelsAtFront = [];
  for (let i = 0; i < gp.count; i += 6) {
    const xs = [0, 1, 2, 3, 4, 5].map(k => gp.getX(i + k));
    const ys = [0, 1, 2, 3, 4, 5].map(k => gp.getY(i + k));
    const zs = [0, 1, 2, 3, 4, 5].map(k => gp.getZ(i + k));
    if (xs.every(x => Math.abs(x - (4.4 + 0.05)) < 0.002) && Math.min(...ys) < 10.5 && Math.max(...ys) > 11.5) {
      panelsAtFront.push([Math.min(...zs), Math.max(...zs)]);
    }
  }
  assert.ok(panelsAtFront.length >= 2, 'both garage door and shifted entry door fit on 9.4m wall');
  for (let a = 0; a < panelsAtFront.length; a++) {
    for (let b = a + 1; b < panelsAtFront.length; b++) {
      const overlap = Math.min(panelsAtFront[a][1], panelsAtFront[b][1]) - Math.max(panelsAtFront[a][0], panelsAtFront[b][0]);
      assert.ok(overlap <= 0.001, `front door and garage panels must not overlap (overlap=${overlap})`);
    }
  }

  // Porch must follow showDoor (no porch when 4 m wall drops door) and stay clear of garage on 9.4 m wall
  const tightGarageHouse = { ...baseHouse, length: 4.0, width: 6.0 };
  const tightPlain = new Buildings([tightGarageHouse], village, 1, 0, {
    '1': { ...DEFAULT_STYLE, front: { end: false, side: 1 }, entrance: 'none', attachedGarage: { end: false, side: 1, offset: 0, width: 2.6, doors: 1 } },
  });
  const tightPorch = new Buildings([tightGarageHouse], village, 1, 0, {
    '1': { ...DEFAULT_STYLE, front: { end: false, side: 1 }, entrance: 'front porch', attachedGarage: { end: false, side: 1, offset: 0, width: 2.6, doors: 1 } },
  });
  assert.deepEqual(tightPorch.mesh.geometry.getAttribute('position').array, tightPlain.mesh.geometry.getAttribute('position').array,
    'omitted entry door must also omit its porch so the porch cannot span the garage');

  const porchGarage = new Buildings([narrowGarageHouse], village, 1, 0, {
    '1': { ...DEFAULT_STYLE, front: { end: false, side: 1 }, entrance: 'front porch', attachedGarage: { end: false, side: 1, offset: 1.5, width: 2.6, doors: 1 } },
  });
  // Verify no porch vertex (x > 4.4 + 0.15) enters the garage opening span (u in [0.2, 2.8], i.e. z in [-2.8, -0.2])
  const pgp = porchGarage.mesh.geometry.getAttribute('position');
  for (let i = 0; i < pgp.count; i++) {
    const x = pgp.getX(i), z = pgp.getZ(i);
    if (x > 4.4 + 0.15) {
      assert.ok(z >= -0.06 || z <= -2.94, `porch vertex extends in front of garage opening at z=${z}`);
    }
  }

  // Wrap-around porch must omit its return when a garage sits on the adjacent end wall (end=true, side=-1)
  const wrapWithEndGarage = new Buildings([narrowGarageHouse], village, 1, 0, {
    '1': { ...DEFAULT_STYLE, front: { end: false, side: 1 }, entrance: 'wrap-around', attachedGarage: { end: true, side: -1, offset: 0, width: 2.6, doors: 1 } },
  });
  const wgp = wrapWithEndGarage.mesh.geometry.getAttribute('position');
  for (let i = 0; i < wgp.count; i++) {
    // End wall side=-1 is at u = -L = -4.7 (z = +4.7); return box would extend to z = +6.5.
    assert.ok(wgp.getZ(i) <= 4.7 + 0.55, `wrap-around return blocks adjacent end-wall garage at z=${wgp.getZ(i)}`);
  }

  // Tall stepped-shed deck with clipped span must keep every post clear of the front garage opening
  const steppedDeckGarage = new Buildings([narrowGarageHouse], village, 1, 0, {
    '1': {
      ...DEFAULT_STYLE, roofShape: 'shed', steppedShed: true, windowWall: true, front: { end: false, side: 1 }, entrance: 'deck',
      attachedGarage: { end: false, side: 1, offset: -1.5, width: 2.6, doors: 1 },
    },
  });
  const sdgp = steppedDeckGarage.mesh.geometry.getAttribute('position');
  // Garage opening sits at u in [-2.8, -0.2] (z in [0.2, 2.8]); clipped deck is on the +u side (z <= 0.06).
  for (let i = 0; i < sdgp.count; i++) {
    if (sdgp.getX(i) > 4.4 + 0.15) {
      assert.ok(sdgp.getZ(i) <= 0.06 || sdgp.getZ(i) >= 2.94,
        `stepped-shed deck post/rail enters front garage opening at z=${sdgp.getZ(i)}`);
    }
  }

  // Gambrel lower roof panels must pass through the wall top at v = ±W with zero gap, and fascia must match overhang height
  const gambrel = new Buildings([baseHouse], village, 1, 0, {
    '1': { ...DEFAULT_STYLE, roofShape: 'gambrel' },
  });
  const gPos = gambrel.mesh.geometry.getAttribute('position');
  const gW = baseHouse.width / 2, gOver = 0.30, gE = baseHouse.eave, gR = baseHouse.ridge;
  const gBend = gW * 0.62, gH = gE + (gR - gE) * 0.72, gDrop = gOver * (gH - gE) / (gW - gBend);
  const lowSides = new Set(), fasciaSides = new Set();
  for (let i = 0; i < gPos.count; i += 3) {
    const xs = [0, 1, 2].map(k => gPos.getX(i + k));
    const ys = [0, 1, 2].map(k => gPos.getY(i + k));
    const side = Math.sign(xs[0]);
    if (side !== 0 && xs.every(x => Math.sign(x) === side)) {
      const absXs = xs.map(Math.abs);
      if (absXs.some(a => Math.abs(a - gBend) < 0.01) && absXs.some(a => Math.abs(a - (gW + gOver)) < 0.01)) {
        lowSides.add(side);
        for (let k = 0; k < 3; k++) {
          const yRel = ys[k] - baseHouse.ground;
          const expected = gE + (gW - absXs[k]) * (gH - gE) / (gW - gBend);
          assert.ok(Math.abs(yRel - expected) < 1e-4,
            `gambrel lower roof vertex at |v|=${absXs[k].toFixed(3)} has y=${yRel.toFixed(4)} != ${expected.toFixed(4)}`);
        }
      }
      if (absXs.every(a => Math.abs(a - (gW + gOver + 0.01)) < 0.002)) {
        fasciaSides.add(side);
        const top = Math.max(...ys) - baseHouse.ground;
        assert.ok(Math.abs(top - (gE - gDrop)) < 1e-4, `gambrel fascia top ${top.toFixed(4)} != eave edge ${(gE - gDrop).toFixed(4)}`);
      }
    }
  }
  assert.equal(lowSides.size, 2, 'gambrel must emit lower roof panels on both sides');
  assert.equal(fasciaSides.size, 2, 'gambrel must emit eave fascia boards on both sides');

  // Hip roof must extend over eaves/ends cleanly and align with side fascia
  const hipB = { ...baseHouse, length: 15.1, width: 12.3, eave: 3.07, ridge: 5.84 };
  const hipMesh = new Buildings([hipB], village, 1, 0, { '1': { ...DEFAULT_STYLE, roofShape: 'hip' } });
  const hPos = hipMesh.mesh.geometry.getAttribute('position');
  const hL = hipB.length / 2, hW = hipB.width / 2, hOver = 0.30, hE = hipB.eave, hR = hipB.ridge;
  const hInset = Math.min(hL * 0.55, hW), hDrop = hOver * (hR - hE) / hW, hLe = hL + hOver * hInset / hW, hWe = hW + hOver;
  let hipSideVerts = 0, hipEndVerts = 0, hipFasciaSides = new Set();
  for (let i = 0; i < hPos.count; i += 3) {
    const xs = [0, 1, 2].map(k => hPos.getX(i + k));
    const ys = [0, 1, 2].map(k => hPos.getY(i + k) - hipB.ground);
    const zs = [0, 1, 2].map(k => hPos.getZ(i + k));
    if (xs.some(x => Math.abs(Math.abs(x) - hWe) < 1e-4) && ys.some(y => Math.abs(y - hR) < 1e-4)) {
      for (let k = 0; k < 3; k++) {
        if (Math.abs(Math.abs(xs[k]) - hWe) < 1e-4) {
          assert.ok(Math.abs(ys[k] - (hE - hDrop)) < 1e-4, `hip eave height ${ys[k].toFixed(4)} != ${(hE - hDrop).toFixed(4)}`);
          hipSideVerts++;
        }
        if (Math.abs(Math.abs(zs[k]) - hLe) < 1e-4) hipEndVerts++;
      }
    }
    if (xs.every(x => Math.abs(Math.abs(x) - (hWe + 0.01)) < 0.002)) {
      hipFasciaSides.add(Math.sign(xs[0]));
      assert.ok(Math.max(...zs.map(Math.abs)) <= hLe + 1e-4, 'hip fascia must stop at hip corner');
      assert.ok(Math.abs(Math.max(...ys) - (hE - hDrop)) < 1e-4, 'hip fascia top must match hip eave height');
    }
  }
  assert.ok(hipSideVerts > 0 && hipEndVerts > 0, 'hip roof must emit overhang vertices on sides and ends');
  assert.equal(hipFasciaSides.size, 2, 'hip roof must emit aligned fascia on both sides');

  // Dormer rear roof vertices must reach or sit inside the main roof slope (no rear gable opening)
  const dormB = { ...baseHouse, length: 15.7, width: 10.8, eave: 3.13, ridge: 7.05 };
  const dormMesh = new Buildings([dormB], village, 1, 0, { '1': { ...DEFAULT_STYLE, dormer: true, front: { end: false, side: 1 } } });
  const dPos = dormMesh.mesh.geometry.getAttribute('position');
  const dW = dormB.width / 2, dE = dormB.eave, dR = dormB.ridge;
  const dV = dW * 0.58, dY = dR - (dR - dE) * 0.58, dTop = Math.min(dR - 0.32, dY + 1.25), dPeak = Math.min(dR, dTop + 0.4);
  let dormerRearPeakHits = 0;
  for (let i = 0; i < dPos.count; i += 3) {
    const xs = [0, 1, 2].map(k => dPos.getX(i + k));
    const ys = [0, 1, 2].map(k => dPos.getY(i + k) - dormB.ground);
    if (ys.some(y => Math.abs(y - dPeak) < 1e-4) && xs.some(x => x < dV - 0.1)) {
      for (let k = 0; k < 3; k++) {
        if (xs[k] < dV - 0.1) {
          const mainRoofY = dR - (dR - dE) * Math.abs(xs[k]) / dW;
          assert.ok(ys[k] <= mainRoofY + 1e-4, `dormer rear vertex at v=${xs[k].toFixed(3)} sits above main roof (${ys[k].toFixed(3)} > ${mainRoofY.toFixed(3)})`);
          if (Math.abs(ys[k] - dPeak) < 1e-4) dormerRearPeakHits++;
        }
      }
    }
  }
  assert.ok(dormerRearPeakHits >= 2, 'dormer must emit rear roof vertices meeting the main roof slope');

  // Gambrel roof dormers must sit on the lower, steeper slope (not sunk behind it, not floating above it),
  // expose positive-height windows, and meet the roof at the rear.
  for (const [label, gHouse, gStyle] of [
    ['gambrel 2-dormer (Granville shape)', { ...baseHouse, length: 13.68, width: 7.34, eave: 3.0, ridge: 6.2 }, { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: true, dormers: 2, front: { end: true, side: -1 } }],
    ['gambrel 2-dormer (side 1)', { ...baseHouse, length: 13.68, width: 7.34, eave: 3.0, ridge: 6.2 }, { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: true, dormers: 2, front: { end: false, side: 1 } }],
    ['gambrel narrow 1-dormer', { ...baseHouse, length: 8.5, width: 4.5, eave: 2.8, ridge: 5.4 }, { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: true, dormers: 1, front: { end: false, side: -1 } }],
    ['gambrel wide 3-dormer', { ...baseHouse, length: 16.0, width: 14.0, eave: 3.2, ridge: 8.0 }, { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: true, dormers: 3, front: { end: false, side: 1 } }],
    ['gambrel tall 2-dormer', { ...baseHouse, length: 13.0, width: 8.0, eave: 3.0, ridge: 9.0 }, { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: true, dormers: 2, front: { end: false, side: 1 } }],
    ['gambrel low-pitch (top past knuckle)', { ...baseHouse, length: 12.0, width: 8.0, eave: 3.0, ridge: 4.6 }, { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: true, dormers: 1, front: { end: false, side: 1 } }],
    ['gambrel near-boundary rise', { ...baseHouse, length: 10.0, width: 7.0, eave: 3.0, ridge: 4.0 }, { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: true, dormers: 1, front: { end: false, side: -1 } }],
  ]) {
    const gMesh = new Buildings([gHouse], village, 1, 0, { '1': gStyle });
    const gPos = gMesh.mesh.geometry.getAttribute('position');
    const gCol = gMesh.mesh.geometry.getAttribute('color');
    const gW = gHouse.width / 2, gE = gHouse.eave, gR = gHouse.ridge;
    const gBend = gW * 0.62, gH = gE + (gR - gE) * 0.72;
    const side = gStyle.front.side;
    const gRoofY = (absV) => absV >= gBend
      ? gE + (gH - gE) * (gW - absV) / (gW - gBend)
      : gH + (gR - gH) * (gBend - absV) / gBend;
    const gRoofV = (z) => z >= gH
      ? gBend * Math.max(0, gR - z) / (gR - gH)
      : gBend + (gW - gBend) * Math.max(0, gH - z) / (gH - gE);
    // Locate emitted dormer front faces directly from the mesh (triangles above the main eave on the lower slope)
    const gPlain = new Buildings([gHouse], village, 1, 0, { '1': { ...gStyle, dormer: false, dormers: undefined } });
    const plainVerts = gPlain.mesh.geometry.getAttribute('position').count;
    assert.ok(gPos.count > plainVerts, `${label}: dormer must emit additional triangles`);
    let bodyFrontTris = 0, frontGableHits = 0, frontGlassTris = 0, rearPeakHits = 0;
    let bodyMinY = Infinity, bodyMaxY = -Infinity, glassMinY = Infinity, glassMaxY = -Infinity;
    // Find the outermost emitted dormer wall plane on the lower slope (distinguishing the front wall from the box's back face).
    let frontAbsV = -Infinity;
    for (let i = plainVerts; i < gPos.count; i += 3) {
      const xs = [0, 1, 2].map(k => gPos.getX(i + k));
      const zs = [0, 1, 2].map(k => gPos.getZ(i + k));
      if (Math.abs(xs[0] - xs[1]) < 1e-4 && Math.abs(xs[0] - xs[2]) < 1e-4 && Math.abs(Math.max(...zs) - Math.min(...zs) - 1.8) < 0.05) {
        const sx = side * xs[0];
        if (sx > gBend && sx < gW) frontAbsV = Math.max(frontAbsV, sx);
      }
    }
    assert.ok(frontAbsV > gBend && frontAbsV < gW, `${label}: emitted dormer body must sit on lower slope`);
    for (let i = plainVerts; i < gPos.count; i += 3) {
      const xs = [0, 1, 2].map(k => gPos.getX(i + k));
      const ys = [0, 1, 2].map(k => gPos.getY(i + k) - gHouse.ground);
      const zs = [0, 1, 2].map(k => gPos.getZ(i + k));
      const sameX = Math.abs(xs[0] - xs[1]) < 1e-4 && Math.abs(xs[0] - xs[2]) < 1e-4;
      const sx = side * xs[0];
      if (sameX && Math.abs(sx - (frontAbsV + 0.05)) < 1e-3) {
        const rCol = gCol.getX(i), gC = gCol.getY(i), bCol = gCol.getZ(i);
        const isGlass = Math.abs(rCol - 0.065) < 0.02 && Math.abs(gC - 0.105) < 0.02 && Math.abs(bCol - 0.13) < 0.02;
        if (isGlass) {
          const minY = Math.min(...ys), maxY = Math.max(...ys);
          frontGlassTris++;
          glassMinY = Math.min(glassMinY, minY);
          glassMaxY = Math.max(glassMaxY, maxY);
          // Positive triangle area (non-degenerate, non-inverted) and strictly outside lower slope
          const zSpan = Math.max(...zs) - Math.min(...zs);
          assert.ok(maxY - minY >= 0.05 && zSpan > 0.5, `${label}: glass triangle must have positive height (${(maxY - minY).toFixed(4)})`);
          for (const y of ys) assert.ok(sx > gRoofV(y) + 0.03, `${label}: dormer glass sits inside lower slope at y=${y.toFixed(3)}`);
        }
      } else if (sameX && Math.abs(sx - frontAbsV) < 1e-3) {
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        if (Math.abs(Math.max(...zs) - Math.min(...zs) - 1.8) < 0.05) {
          bodyFrontTris++;
          bodyMinY = Math.min(bodyMinY, minY);
          bodyMaxY = Math.max(bodyMaxY, maxY);
        } else if (Math.abs(Math.max(...zs) - Math.min(...zs) - 2.0) < 0.05) {
          frontGableHits++;
          for (const y of ys) assert.ok(sx > gRoofV(y) + 0.05, `${label}: dormer gable sits inside roof at y=${y.toFixed(3)}`);
        }
      }
      // Rear dormer roof vertices must sit on or inside the main gambrel roof slope
      if (xs.some(x => side * x < frontAbsV - 0.1) && ys.some(y => y > gE + 0.5)) {
        for (let k = 0; k < 3; k++) {
          if (side * xs[k] < frontAbsV - 0.1) {
            const mainY = gRoofY(Math.abs(xs[k]));
            assert.ok(ys[k] <= mainY + 1e-4, `${label}: dormer rear vertex at v=${xs[k].toFixed(3)} sits above gambrel roof (${ys[k].toFixed(3)} > ${mainY.toFixed(3)})`);
            if (ys[k] >= bodyMaxY + 0.1) rearPeakHits++;
          }
        }
      }
    }
    const want = gStyle.dormers ?? 1;
    const roofAtFront = gRoofY(frontAbsV);
    assert.ok(bodyMinY <= roofAtFront - 0.05, `${label}: emitted dormer body bottom (${bodyMinY.toFixed(3)}) floats above lower slope (${roofAtFront.toFixed(3)})`);
    assert.ok(bodyMaxY >= roofAtFront + 0.45, `${label}: emitted dormer body top (${bodyMaxY.toFixed(3)}) does not rise clear of lower slope (${roofAtFront.toFixed(3)})`);
    assert.ok(glassMaxY - glassMinY >= 0.05, `${label}: emitted dormer glass height must be positive`);
    assert.equal(bodyFrontTris, want * 2, `${label}: expected ${want * 2} emitted dormer front wall triangles`);
    assert.equal(frontGableHits, want, `${label}: expected ${want} emitted dormer front gables on lower slope`);
    assert.equal(frontGlassTris, want * 2, `${label}: expected ${want * 2} emitted dormer glass triangles outside lower slope`);
    assert.ok(rearPeakHits >= want * 2, `${label}: emitted dormer rear roof must meet main gambrel slope`);
  }

  // Shallow gambrel roofs without enough headroom suppress dormers rather than emitting inverted or zero-area windows.
  for (const shallowRidge of [3.6, 3.89]) {
    const shallow = { ...baseHouse, length: 12.0, width: 7.34, eave: 3.0, ridge: shallowRidge };
    const off = new Buildings([shallow], village, 1, 0, { '1': { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: false } });
    const on = new Buildings([shallow], village, 1, 0, { '1': { ...DEFAULT_STYLE, roofShape: 'gambrel', dormer: true, dormers: 2 } });
    assert.deepEqual(Array.from(on.mesh.geometry.getAttribute('position').array), Array.from(off.mesh.geometry.getAttribute('position').array),
      `shallow gambrel (ridge=${shallowRidge}) suppresses degenerate dormers`);
  }

  // Non-gambrel roofs: hip, shed, and flat emit identical geometry attributes with dormer on/off; gable keeps 0.58*W placement.
  for (const roofShape of ['hip', 'shed', 'flat']) {
    const off = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, roofShape, dormer: false } });
    const on = new Buildings([baseHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, roofShape, dormer: true, dormers: 2 } });
    for (const attr of ['position', 'normal', 'color']) {
      assert.deepEqual(Array.from(on.mesh.geometry.getAttribute(attr).array), Array.from(off.mesh.geometry.getAttribute(attr).array),
        `${roofShape} roof keeps identical ${attr} buffer when dormer is set`);
    }
  }
  {
    const gPlain = new Buildings([dormB], village, 1, 0, { '1': { ...DEFAULT_STYLE, dormer: false, front: { end: false, side: 1 } } });
    const baseCount = gPlain.mesh.geometry.getAttribute('position').count;
    let gableFrontBody = 0;
    for (let i = baseCount; i < dPos.count; i += 3) {
      const xs = [0, 1, 2].map(k => dPos.getX(i + k));
      const ys = [0, 1, 2].map(k => dPos.getY(i + k) - dormB.ground);
      if (xs.every(x => Math.abs(x - dV) < 1e-4) && Math.abs(Math.min(...ys) - (dY - 0.15)) < 1e-4 && Math.abs(Math.max(...ys) - dTop) < 1e-4) gableFrontBody++;
    }
    assert.equal(gableFrontBody, 2, 'gable roof dormer front body stays at 0.58*W and r - 0.58*(r - e)');
  }

  // Roll-up door slats must stay in nearPaint on LOW so far phone draws do not pay for 19 mm strips
  const shedBase = { ...baseHouse, kind: 'shed', length: 10, width: 8, eave: 2.8, ridge: 4.2 };
  const sun = new THREE.Vector3(-0.7, 0.5, 0.5).normalize();
  const shedPlain = new Buildings([shedBase], village, 1, 0, buildingAppearance('wall-shadows', true, sun, { '1': DEFAULT_STYLE }));
  const shedRoll = new Buildings([shedBase], village, 1, 0, buildingAppearance('wall-shadows', true, sun, { '1': { ...DEFAULT_STYLE, rollUpDoor: true } }));
  const farCam = new THREE.PerspectiveCamera();
  farCam.position.set(5000, 10, 5000);
  farCam.updateMatrixWorld();
  shedPlain.mesh.onBeforeRender(null, null, farCam);
  shedRoll.mesh.onBeforeRender(null, null, farCam);
  assert.equal(shedRoll.mesh.geometry.drawRange.count, shedPlain.mesh.geometry.drawRange.count, 'roll-up door slats must not grow LOW far drawRange');

  // A row of roll-up doors: every extra door adds the same far triangles, and none reaches past its wall.
  const bays = [1, 2, 3, 4, 5].map((n) => {
    const row = new Buildings([shedBase], village, 1, 0, buildingAppearance('wall-shadows', true, sun,
      { '1': { ...DEFAULT_STYLE, rollUpDoor: true, ...(n > 1 ? { rollUpDoors: n } : {}) } }));
    row.mesh.onBeforeRender(null, null, farCam);
    return row.mesh.geometry;
  });
  const farCounts = bays.map((g) => g.drawRange.count);
  assert.equal(farCounts[0], shedRoll.mesh.geometry.drawRange.count, 'one roll-up door draws as before');
  const perDoor = farCounts[1] - farCounts[0];
  assert.ok(perDoor > 0, 'a second roll-up door must be drawn');
  farCounts.slice(1).forEach((count, i) => assert.equal(count - farCounts[i], perDoor, `door ${i + 2} must add one door`));
  // What is painted on the front wall (3 to 7 cm proud of it) must end where the wall ends, on short walls too.
  const onWall = (building, look) => {
    const at = new Buildings([building], village, 1, 0, { '1': { ...DEFAULT_STYLE, ...look } }).mesh.geometry.getAttribute('position');
    let painted = 0;
    for (let i = 0; i < at.count; i++) {
      const out = at.getX(i) - building.width / 2, y = at.getY(i) - building.ground;
      if (out < 0.03 || out > 0.07 || y > building.eave - 0.3) continue;
      painted++;
      assert.ok(Math.abs(at.getZ(i)) <= building.length / 2 + 1e-3, `painted past the wall: ${JSON.stringify(look)} on ${building.length} m`);
    }
    assert.ok(painted > 0, 'nothing is painted on the front wall');
    return at.array;
  };
  for (const length of [2, 4, 5, 6, 7.5, 10]) {
    const rows = [1, 2, 3, 4, 5].map((n) => onWall({ ...shedBase, length }, { rollUpDoor: true, ...(n > 1 ? { rollUpDoors: n } : {}) }));
    const fits = Math.max(1, Math.min(5, Math.floor(length / 1.5)));
    for (let n = fits; n < 5; n++) assert.deepEqual(rows[n], rows[fits - 1], `${length} m has room for ${fits} doors`);
  }
  for (const length of [5, 6, 8, 12, 20]) for (const shutters of [false, true]) {
    const large = { ...shedBase, kind: 'large', length };
    const rows = [2, 3, 4, 5, 6].map((windowColumns) => onWall(large, { shutters, windowColumns }));
    const fits = Math.min(6, Math.floor(length / 2.3));
    for (let n = Math.max(2, fits); n < 6; n++) assert.deepEqual(rows[n - 1], rows[Math.max(2, fits) - 2], `${length} m has room for ${fits} windows`);
  }
  // The small panes in a row of doors leave the far phone drawing with the slats.
  const farPanes = [false, true].map((doorWindows) => {
    const row = new Buildings([shedBase], village, 1, 0, buildingAppearance('wall-shadows', true, sun, { '1': { ...DEFAULT_STYLE, rollUpDoor: true, rollUpDoors: 5, doorWindows } }));
    row.mesh.onBeforeRender(null, null, farCam);
    return row.mesh.geometry.drawRange.count;
  });
  assert.equal(farPanes[1], farPanes[0], 'panes in a row of doors must not grow LOW far drawRange');

  for (const bad of [{ rollUpDoor: true, rollUpDoors: 1 }, { rollUpDoor: true, rollUpDoors: 6 }, { rollUpDoor: true, rollUpDoors: 2.5 }, { rollUpDoors: 2 }]) {
    assert.throws(() => readBuildingStyles({ version: 1, styles: { '1': { ...DEFAULT_STYLE, ...bad } } }));
  }

  // windowColumns: fewer windows on the long walls, the same walls and roof, and only whole numbers from 2 to 6.
  const longHouse = { ...baseHouse, length: 24 };
  const windows = [undefined, 5, 4, 3, 2].map((n) => new Buildings([longHouse], village, 1, 0,
    { '1': { ...DEFAULT_STYLE, ...(n ? { windowColumns: n } : {}) } }));
  windows.slice(1).forEach((w, i) => assert.ok(w.triangles < windows[i].triangles, 'fewer window columns must draw fewer triangles'));
  for (const w of windows) {
    w.mesh.geometry.computeBoundingBox(); windows[0].mesh.geometry.computeBoundingBox();
    assert.deepEqual(w.mesh.geometry.boundingBox, windows[0].mesh.geometry.boundingBox, 'windowColumns must not change the walls or the roof');
  }
  for (const bad of [0, 1, 7, 2.5, '3']) {
    assert.throws(() => readBuildingStyles({ version: 1, styles: { '1': { ...DEFAULT_STYLE, windowColumns: bad } } }));
  }

  // Christmas lights hang on the window anchors of placement.ts. Each anchor must sit on glass that buildings.ts draws,
  // and the long walls must have as many anchors as panes. So the two copies of the window rule cannot drift apart.
  const glassAt = (mesh, w, along) => {
    const from = new THREE.Vector3(w.center.x + w.normal.x + w.right.x * along, w.center.y + w.height * 0.2, w.center.z + w.normal.z + w.right.z * along);
    const hit = new THREE.Raycaster(from, new THREE.Vector3(-w.normal.x, 0, -w.normal.z), 0, 1.5).intersectObject(mesh)[0];
    const c = hit && mesh.geometry.getAttribute('color');
    return !!c && [0.065, 0.105, 0.13].every((v, i) => Math.abs(c.array[hit.face.a * c.itemSize + i] / (c.array instanceof Float32Array ? 1 : 255) - v) < 0.01);
  };
  for (const [n, extra, house = longHouse] of [
    [undefined, {}], [undefined, {}, baseHouse], [2, {}], [3, {}], [4, {}], [5, {}], [6, {}], [3, {}, { ...longHouse, axisDeg: 37 }],
    [3, { storeys: 1 }], [4, { front: { end: true, side: 1 } }], [3, { entrance: 'front porch' }],
    [3, { attachedGarage: { end: false, side: 1, offset: 6, width: 2.8, doors: 2 } }],
    // A look that asks for a shop front but is too low for one is drawn as a plain house.
    [3, { storefront: true, front: { end: true, side: 1 } }, { ...longHouse, eave: 2.7, ridge: 4 }],
  ]) {
    const style = { ...DEFAULT_STYLE, ...extra, ...(n ? { windowColumns: n } : {}) };
    const { mesh } = new Buildings([house], village, 1, 0, { '1': style });
    mesh.updateMatrixWorld(true);
    const anchors = buildingAnchors(house, style, village, 1, 0).windows;
    const name = JSON.stringify({ windowColumns: n, ...extra });
    assert.ok(anchors.length > 4, `no window anchors for ${name}`);
    for (const w of anchors) assert.ok(glassAt(mesh, w, w.width * 0.25) && glassAt(mesh, w, -w.width * 0.25), `a Christmas window is on blank wall for ${name}`);
    if (!extra.attachedGarage && !extra.storeys && !extra.storefront) {
      const columns = n ?? Math.floor((house.length - 1.5) / 2.7), away = anchors.filter((w) => w.face === (style.front.end ? 'left' : 'back'));
      assert.equal(away.length, columns * 2, `a drawn window has no Christmas anchor for ${name}`);
    }
  }
  // A shop front keeps its own windows: windowColumns moves neither the panes nor the anchors.
  const shopHouse = { ...longHouse, width: 10 }, shop = { ...DEFAULT_STYLE, storefront: true, front: { end: true, side: 1 } };
  for (const read of [(s) => [...new Buildings([shopHouse], village, 1, 0, { '1': s }).mesh.geometry.getAttribute('position').array], (s) => buildingAnchors(shopHouse, s, village, 1, 0).windows]) {
    assert.deepEqual(read({ ...shop, windowColumns: 3 }), read(shop), 'a shop front must not take windowColumns');
  }

  // Subsidiary wing must ignore dormers, attachedGarage, and storefront
  const subWing = { ...baseHouse, id: 99, buildingId: 1 };
  const wingOff = new Buildings([subWing], village, 1, 0, { '1': { ...DEFAULT_STYLE, front: { end: true, side: 1 } } });
  const wingOn = new Buildings([subWing], village, 1, 0, {
    '1': { ...DEFAULT_STYLE, front: { end: true, side: 1 }, dormer: true, dormers: 3, attachedGarage: { end: false, side: 1, doors: 2 }, storefront: true },
  });
  assert.deepEqual(wingOn.mesh.geometry.getAttribute('position').array, wingOff.mesh.geometry.getAttribute('position').array);

  // Storefront boomtown false-front: strict validation, finite geometry capped at ridge, outward normals & closedWall on both sides, grounded step on slope, nearPaint LOD safety
  const sfValid = readBuildingStyles({
    version: 1,
    styles: { '1': { ...DEFAULT_STYLE, front: { end: true, side: 1 }, storefront: true } },
  });
  assert.equal(sfValid['1'].storefront, true);
  assert.throws(() => readBuildingStyles({ version: 1, styles: { '1': { ...DEFAULT_STYLE, storefront: 'yes' } } }));
  const sfHouse = { ...baseHouse, length: 13.02, width: 10.19, eave: 4.5, ridge: 7.15, floorGround: 10.79, foundationGround: 9.6 };
  const sfL = sfHouse.length / 2;
  for (const sfSide of [1, -1]) {
    const sfStyle = { ...DEFAULT_STYLE, front: { end: true, side: sfSide }, door: '#e42a2a', storefront: true, storeys: 1 };
    const sfMesh = new Buildings([sfHouse], village, 1, 0, buildingAppearance('wall-shadows', false, sunDir, { '1': sfStyle }));
    const sfPos = sfMesh.mesh.geometry.getAttribute('position');
    const sfNorm = sfMesh.mesh.geometry.getAttribute('normal');
    const sfClosed = sfMesh.mesh.geometry.getAttribute('closedWall');
    assert.ok([...sfPos.array].every(Number.isFinite), `storefront side=${sfSide} vertices finite`);
    let maxY = -Infinity, parapetClosedFrontTris = 0, fasciaTris = 0, stepFrontTris = 0, minStepY = Infinity;
    const expectedUOutZ = -sfSide; // axisDeg=0 => +u is -z
    for (let i = 0; i < sfPos.count; i += 3) {
      const zs = [sfPos.getZ(i), sfPos.getZ(i + 1), sfPos.getZ(i + 2)];
      const ys = [sfPos.getY(i), sfPos.getY(i + 1), sfPos.getY(i + 2)];
      const nz = sfNorm.getZ(i), ny = sfNorm.getY(i);
      for (const y of ys) maxY = Math.max(maxY, y);
      // Parapet front wall at z = -sfSide * sfL, y > floorGround + eave: must be in closedWall with outward normal
      if (zs.every((z) => Math.abs(z - (-sfSide * sfL)) < 1e-3) && Math.min(...ys) >= sfHouse.floorGround + sfHouse.eave - 1e-3 && Math.abs(ny) < 0.01) {
        assert.ok(sfClosed.getX(i) > 0, `storefront side=${sfSide} parapet front must participate in closedWall`);
        assert.ok(nz * expectedUOutZ > 0.99, `storefront side=${sfSide} parapet front normal must point outward (nz=${nz})`);
        parapetClosedFrontTris++;
      }
      // Canopy front fascia at z = -sfSide * (sfL + 1.05): must point outward
      if (zs.every((z) => Math.abs(z - (-sfSide * (sfL + 1.05))) < 1e-3) && Math.abs(ny) < 0.01) {
        assert.ok(nz * expectedUOutZ > 0.99, `storefront side=${sfSide} canopy fascia normal must point outward (nz=${nz})`);
        fasciaTris++;
      }
      // Entry step riser at z = -sfSide * (sfL + 0.55): must point outward and reach below foundationGround
      if (zs.every((z) => Math.abs(z - (-sfSide * (sfL + 0.55))) < 1e-3) && Math.abs(ny) < 0.01) {
        assert.ok(nz * expectedUOutZ > 0.99, `storefront side=${sfSide} entry step riser normal must point outward (nz=${nz})`);
        stepFrontTris++;
        minStepY = Math.min(minStepY, ...ys);
      }
    }
    assert.ok(maxY <= sfHouse.floorGround + sfHouse.ridge + 1e-4, `storefront side=${sfSide} must not exceed measured ridge (${maxY} > ${sfHouse.floorGround + sfHouse.ridge})`);
    assert.ok(parapetClosedFrontTris >= 4, `storefront side=${sfSide} expected parapet+crown closedWall front tris, got ${parapetClosedFrontTris}`);
    assert.equal(fasciaTris, 2, `storefront side=${sfSide} expected 2 outward canopy fascia tris, got ${fasciaTris}`);
    assert.equal(stepFrontTris, 2, `storefront side=${sfSide} expected 2 outward entry step riser tris, got ${stepFrontTris}`);
    assert.ok(minStepY <= sfHouse.foundationGround - 0.09, `storefront side=${sfSide} entry step must ground below foundationGround (${minStepY} > ${sfHouse.foundationGround})`);
    const sfPlain = new Buildings([sfHouse], village, 1, 0, { '1': { ...DEFAULT_STYLE, front: { end: true, side: sfSide } } });
    assert.notEqual(sfMesh.triangles, sfPlain.triangles, `storefront side=${sfSide} changes geometry`);
    sfMesh.mesh.geometry.dispose(); sfMesh.mesh.material.dispose();
    sfPlain.mesh.geometry.dispose(); sfPlain.mesh.material.dispose();
  }
  const sfLow = new Buildings([sfHouse], village, 1, 0, buildingAppearance('wall-shadows', true, sunDir, {
    '1': { ...DEFAULT_STYLE, front: { end: true, side: 1 }, door: '#e42a2a', storefront: true, storeys: 1 },
  }));
  const sfNearCam = new THREE.PerspectiveCamera();
  sfNearCam.position.set(0, 10, 0);
  sfNearCam.updateMatrixWorld();
  sfLow.mesh.onBeforeRender(null, null, sfNearCam);
  const sfNearCount = sfLow.mesh.geometry.drawRange.count;
  sfLow.mesh.onBeforeRender(null, null, farCam);
  const sfFarCount = sfLow.mesh.geometry.drawRange.count;
  assert.ok(sfFarCount < sfNearCount, 'storefront mullions and door lites drop out in LOW far drawRange');
  sfLow.mesh.geometry.dispose(); sfLow.mesh.material.dispose();
  // Sloped small steps: both inner landing and outer tread must extend down to foundationGround even at exag=3.
  const slopedStepHouse = { ...baseHouse, floorGround: 10.43, foundationGround: 9.8 };
  const slopedStepMesh = new Buildings([slopedStepHouse], village, 3, -0.2, {
    '1': { ...DEFAULT_STYLE, entrance: 'small steps', front: { end: false, side: -1 } },
  });
  const stPos = slopedStepMesh.mesh.geometry.getAttribute('position');
  const outerTreadX = -(slopedStepHouse.width / 2 + 0.85 + 0.35);
  const expectedFootY = -0.2 + (slopedStepHouse.foundationGround - (-0.2)) * 3 - 0.1;
  let outerMinY = Infinity, outerVerts = 0;
  for (let i = 0; i < stPos.count; i++) {
    if (Math.abs(stPos.getX(i) - outerTreadX) < 0.25) {
      outerMinY = Math.min(outerMinY, stPos.getY(i));
      outerVerts++;
    }
  }
  assert.ok(outerVerts > 0 && outerMinY <= expectedFootY + 1e-3,
    `sloped outer step tread must reach foundationGround at exag=3 (${outerMinY} > ${expectedFootY})`);
  slopedStepMesh.mesh.geometry.dispose();
  slopedStepMesh.mesh.material.dispose();

  // Position-anchored rebake protection: far move refused, closer anchor beats reused ID, ambiguous ties and contested claims refused order-independently
  const shifted = [{ ...baseHouse, id: 1622, x: 500000, y: 5000000 }];
  assert.equal(applyPropertyLooks('mabou', shifted, {}), null, 'override refuses to attach when building moved > 4 m');
  const movedId = [{ ...baseHouse, id: 99999, x: 624455.9, y: 5103425.6, eave: 2.7, ridge: 5.6 }];
  const byPos = applyPropertyLooks('mabou', movedId, {});
  assert.ok(byPos && byPos.styles['99999'] && byPos.roofBoxes.length === 1 && byPos.roofBoxes[0].ridge === 7.4,
    'position anchor follows a rebaked ID and emits raised drone roofBox');
  // Reused ID 3 m away must lose to a new ID exactly at the anchor
  const reusedVsExact = [
    { ...baseHouse, id: 1622, x: 624458.9, y: 5103425.6 },
    { ...baseHouse, id: 88888, x: 624455.9, y: 5103425.6 },
  ];
  const exactWin = applyPropertyLooks('mabou', reusedVsExact, {});
  assert.ok(exactWin && exactWin.styles['88888'] && !exactWin.styles['1622'], 'exact anchor match beats a reused ID 3 m away');
  // Equidistant candidates (both 2 m away) must be rejected as ambiguous in both input orders
  const tieA = [
    { ...baseHouse, id: 77771, x: 624453.9, y: 5103425.6 },
    { ...baseHouse, id: 77772, x: 624457.9, y: 5103425.6 },
  ];
  assert.equal(applyPropertyLooks('mabou', tieA, {}), null, 'ambiguous equidistant candidates refused');
  assert.equal(applyPropertyLooks('mabou', [...tieA].reverse(), {}), null, 'ambiguous equidistant candidates refused regardless of order');
  // Contested duplicate claim: two overrides claiming the same building must both be rejected regardless of order
  const contestedBuilding = [{ ...baseHouse, id: 55555, x: 624455.9, y: 5103425.6 }];
  const contestedPackA = {
    version: 1, area: 'test', groups: { g: { label: 'G', roads: ['Highway 19'] } },
    overrides: {
      '1': { group: 'g', road: 'Highway 19', at: [624457.9, 5103425.6], wall: '#992222', ridge: 9.5 },
      '2': { group: 'g', road: 'Highway 19', at: [624455.9, 5103425.6], wall: '#225599' },
    },
  };
  const contestedPackB = {
    ...contestedPackA,
    overrides: { '1': contestedPackA.overrides['2'], '2': contestedPackA.overrides['1'] },
  };
  assert.equal(applyPropertyLookPack(contestedPackA, contestedBuilding, {}), null, 'contested building rejects all claims (farther listed first)');
  assert.equal(applyPropertyLookPack(contestedPackB, contestedBuilding, {}), null, 'contested building rejects all claims (exact listed first)');

  for (const m of [plain, withShed, shedShadow, d1, d2, d3, oneStorey, twoStorey, endOne, endTwo, withGarage, tightPlain, tightPorch, porchGarage, wrapWithEndGarage, steppedDeckGarage, gambrel, wingOff, wingOn]) {
    m.mesh.geometry.dispose();
    m.mesh.material.dispose();
  }
}

// 1b. Gone buildings: leaves nothing behind (mesh, wings, clear boxes, roof collision, Christmas lights/display,
// lawn, ruts, lot props, yard props, roof-animal candidates, service drops, mailboxes) and preserves all other mail stops.
{
  const village = [617000, 5081000];
  const mkFoot = (cx, cy, l = 12, w = 8) => [[cx - w / 2, cy - l / 2], [cx + w / 2, cy - l / 2], [cx + w / 2, cy + l / 2], [cx - w / 2, cy + l / 2]];
  // House 10 (winged: primary 10 + wing 11) is marked gone; House 20 and House 30 stay live.
  // House 10 is also a valid roofcat candidate (house, gable, ridge < 6, length < 18, within 24 m of public road).
  const goneSite = {
    id: 10, x: 617020, y: 5081060, ground: 10, axisDeg: 0, length: 12, width: 8, eave: 2.8, ridge: 4.8,
    footprint: mkFoot(617020, 5081060, 12, 8), roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
  };
  const gonePrimary = { ...goneSite, id: 10, buildingId: 10, site: goneSite };
  const goneWing = {
    id: 11, buildingId: 10, x: 617026, y: 5081062, ground: 10, axisDeg: 90, length: 6, width: 5, eave: 2.6, ridge: 4.1,
    footprint: mkFoot(617026, 5081062, 6, 5), roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
  };
  const liveHouseA = {
    id: 20, x: 617020, y: 5081180, ground: 10, axisDeg: 0, length: 14, width: 9, eave: 2.8, ridge: 5.2,
    footprint: mkFoot(617020, 5081180, 14, 9), roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
  };
  const liveHouseB = {
    id: 30, x: 616982, y: 5081065, ground: 10, axisDeg: 0, length: 13, width: 8, eave: 2.8, ridge: 5.0,
    footprint: mkFoot(616982, 5081065, 13, 8), roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
  };
  // Gone barn 40 shares a 2-box wooden frame with live house 50 across the highway.
  const goneBarn = {
    id: 40, x: 617024, y: 5081320, ground: 10, axisDeg: 0, length: 18, width: 12, eave: 3.0, ridge: 6.2,
    footprint: mkFoot(617024, 5081320, 18, 12), roof: 'gable', kind: 'barn', confidence: 0.9, nearRoad: 1,
  };
  const liveHouseC = {
    id: 50, x: 616976, y: 5081330, ground: 10, axisDeg: 0, length: 13, width: 9, eave: 2.8, ridge: 5.1,
    footprint: mkFoot(616976, 5081330, 13, 9), roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
  };
  const allBuildings = [gonePrimary, goneWing, liveHouseA, liveHouseB, goneBarn, liveHouseC];
  const gonePack = {
    version: 1, area: 'judique', groups: { g: { label: 'G', roads: ['Highway 19'] } },
    overrides: {
      '10': { group: 'g', road: 'Highway 19', at: [617020, 5081060], gone: true },
      '40': { group: 'g', road: 'Highway 19', at: [617024, 5081320], gone: true },
    },
  };
  const applied = applyPropertyLookPack(gonePack, allBuildings, { '10': DEFAULT_STYLE, '20': DEFAULT_STYLE });
  assert.ok(applied, 'gone-only pack applies cleanly');
  assert.deepEqual([...applied.goneIds].sort((a, b) => a - b), [10, 40], 'goneIds captures matched gone primaries');
  assert.equal(applied.styles['10'], undefined, 'gone building receives no style entry');
  assert.equal(applied.roofBoxes.length, 0, 'gone building emits no roofBox');
  // Primary AND wing must both be gone.
  const remainingIds = applied.buildings.map((b) => b.id);
  assert.ok(!remainingIds.includes(10) && !remainingIds.includes(11) && !remainingIds.includes(40),
    `gone primaries and wings removed from applied.buildings (got ${remainingIds})`);
  const activeList = filterGoneBuildings(allBuildings, applied.goneIds);
  const activeProps = filterGoneBuildings(buildingSites(allBuildings), applied.goneIds);
  assert.deepEqual(activeList.map((b) => b.id), [20, 30, 50]);
  assert.deepEqual(activeProps.map((b) => b.id), [20, 30, 50]);

  // 1) Mesh & clear boxes: building only the gone primary + wing after apply must emit 0 triangles and 0 clear boxes.
  const onlyGoneApplied = applyPropertyLookPack(gonePack, [gonePrimary, goneWing], { '10': DEFAULT_STYLE });
  const onlyGoneMesh = new Buildings(onlyGoneApplied.buildings, village, 1, 0, onlyGoneApplied.styles);
  assert.equal(onlyGoneMesh.triangles, 0, 'gone building + wing draws zero triangles');
  assert.equal(onlyGoneMesh.clear.length, 0, 'gone building + wing leaves zero clear/occluder boxes');
  onlyGoneMesh.mesh.geometry.dispose();
  onlyGoneMesh.mesh.material.dispose();
  // Negative control: leaking the wing leaves geometry and clear boxes behind.
  const leakedWingMesh = new Buildings([goneWing], village, 1, 0, {});
  assert.ok(leakedWingMesh.triangles > 0 && leakedWingMesh.clear.length > 0, 'control: leaked wing leaves mesh + clear boxes');
  leakedWingMesh.mesh.geometry.dispose();
  leakedWingMesh.mesh.material.dispose();

  // 2) Roof collision (drone floor): -Infinity over gone primary and wing; finite if leaked.
  const activeRoofAt = roofHeights(activeList, village, 1, 0);
  const leakedRoofAt = roofHeights(allBuildings, village, 1, 0);
  assert.equal(activeRoofAt(goneSite.x - village[0], village[1] - goneSite.y), -Infinity, 'no drone roof collision over gone primary');
  assert.equal(activeRoofAt(goneWing.x - village[0], village[1] - goneWing.y), -Infinity, 'no drone roof collision over gone wing');
  assert.ok(Number.isFinite(leakedRoofAt(goneWing.x - village[0], village[1] - goneWing.y)), 'control: leaked wing has finite roof collision');

  // 3) Christmas display & lights: zero decorated houses and zero light pools for a gone building (even if targeted by galleryHouse).
  const xmasGone = new ChristmasDisplays({
    area: 'judique',
    buildings: onlyGoneApplied.buildings,
    styles: onlyGoneApplied.styles,
    village,
    exag: 1,
    seaLevel: 0,
    low: false,
    nightLevel: 1,
    groundAt: () => 10,
    galleryHouse: 10,
  });
  assert.equal(xmasGone.houses.length, 0, 'gone building receives no Christmas display');
  assert.equal(xmasGone.lightPools.length, 0, 'gone building leaves no Christmas light pools');
  assert.equal(xmasGone.showcaseLightPools.length, 0, 'gone building leaves no showcase light pools');
  const xmasControl = new ChristmasDisplays({
    area: 'judique',
    buildings: [gonePrimary, goneWing],
    styles: { '10': DEFAULT_STYLE },
    village,
    exag: 1,
    seaLevel: 0,
    low: false,
    nightLevel: 1,
    groundAt: () => 10,
    galleryHouse: 10,
  });
  assert.ok(xmasControl.houses.length > 0 && xmasControl.lightPools.length > 0, 'control: non-gone house gets Christmas display & lights');

  // 4) Lot props & yard props: zero props owned by gone houses or barns.
  const synthRoadsRaw = [
    { id: 1, name: 'Highway 19', kind: 1, halfWidth: 3.5, bridge: false, pts: [[617000, 5081000], [617000, 5081450]] },
  ];
  const synthRoadsWorld = synthRoadsRaw.map((r) => ({
    ...r,
    pts: r.pts.map(([e, n]) => [e - village[0], village[1] - n]),
  }));
  const lotPropsAfter = chooseLotProps({
    houses: activeProps.filter((b) => b.kind === 'house').map((b) => ({
      id: b.id, x: b.x - village[0], z: village[1] - b.y, axis: 0, length: b.length, width: b.width,
      footprint: b.footprint.map(([e, n]) => [e - village[0], village[1] - n]),
    })),
    buildings: activeList.map((b) => ({ id: b.buildingId ?? b.id, footprint: b.footprint.map(([e, n]) => [e - village[0], village[1] - n]) })),
    roads: synthRoadsWorld,
    obstacles: [],
    excluded: [],
  });
  assert.ok(lotPropsAfter.every((p) => p.house !== 10 && p.house !== 40), 'no lot props at gone buildings');
  const yardAfter = placeYard({
    buildings: activeProps.map((b) => ({ id: b.id, x: b.x - village[0], z: village[1] - b.y, kind: b.kind, axis: 0, length: b.length, width: b.width })),
    mailboxes: [],
    publicRoad: (x, z, reach) => (Math.abs(x) <= reach ? { dist: Math.abs(x), x: 0, z, heading: 0, halfWidth: 3.5 } : null),
    anyRoad: (x, z, reach) => (Math.abs(x) <= reach ? { dist: Math.abs(x), x: 0, z, heading: 0, halfWidth: 3.5 } : null),
    place: () => 'route',
    excluded: [],
  });
  assert.ok(yardAfter.every((p) => p.owner !== 10 && p.owner !== 40), 'no yard props or bales at gone buildings');

  // 5) Lawn ruts & Mail lawn-delivery detection: driving or dropping mail on grass at the gone house leaves no ruts and no lawn delivery.
  const flatTerrain = {
    low: false, exag: 1, seaLevel: 0,
    manifest: { size: 16384, origin: [609000, 5089000], village },
    heightAt: () => 10,
    surfaceAt: (x) => ({ level: 8, canopy: 0, roadDist: Math.abs(x), halfWidth: 3.5, kind: 0, deck: false, water: false, mineral: false, lotAsphalt: false }),
    paved: null,
  };
  let goneRutHits = 0, controlRutHits = 0;
  const rutsAfter = new Ruts(flatTerrain, activeProps, village, false, () => { goneRutHits++; });
  const rutsControl = new Ruts(flatTerrain, buildingSites([gonePrimary]), village, false, () => { controlRutHits++; });
  const gx = goneSite.x - village[0] + 2, gz = village[1] - goneSite.y;
  for (let step = 0; step < 8; step++) {
    const carState = { x: gx, z: gz - step * 1.0, y: 10, vx: 0, vz: -4, heading: 0, airborne: false, spec: { locomotion: 'wheels' } };
    rutsAfter.update(carState, step);
    rutsControl.update(carState, step);
  }
  assert.equal(rutsAfter.count, 0, 'no tyre ruts drawn on grass at gone house');
  assert.equal(goneRutHits, 0, 'no lawnDamage complaint at gone house');
  assert.ok(rutsControl.count > 0 && controlRutHits > 0, 'control: non-gone house records ruts and lawnDamage');
  const mailAfter = new Mail(flatTerrain, null, activeProps, village, false);
  const mailControl = new Mail(flatTerrain, null, buildingSites([gonePrimary]), village, false);
  // Access private miss() via a landed piece at goneSite's grass edge (617030, 5081060 — >45 m from liveHouseB at 616982).
  mailAfter['miss']({ x: 30, y: 10, z: -60, kind: 0 });
  mailControl['miss']({ x: 30, y: 10, z: -60, kind: 0 });
  assert.equal(mailAfter.lawn, 0, 'missed mail at gone house is not a lawn delivery');
  assert.equal(mailAfter.ditch, 1, 'missed mail at gone house counts as ditch');
  assert.equal(mailControl.lawn, 1, 'control: missed mail at non-gone house counts as lawn delivery');

  // 6) Roof-animal candidates: gone primary + wing excluded from roofBuildings.
  const roofCands = activeList.filter((b) => (b.buildingId === undefined || b.buildingId === b.id) && (b.kind === 'shed' || b.kind === 'house') && b.roof === 'gable' && b.ridge < 6 && b.length < 18);
  assert.ok(!roofCands.some((b) => b.id === 10 || b.id === 11), 'no roof-animal candidate on gone house or its wing');

  // 7) Service drops: drops for gone buildings are removed while live buildings keep theirs.
  const dropsAfter = filterGoneServiceDrops([
    { building: 10, road: 1, n: 0, x: 617020, y: 5081060, height: 4, ground: 10, groundX: 617020, groundY: 5081060 },
    { building: 20, road: 1, n: 1, x: 617020, y: 5081180, height: 4, ground: 10, groundX: 617020, groundY: 5081180 },
  ], applied.goneIds);
  assert.deepEqual(dropsAfter.map((d) => d.building), [20], 'service drop removed for gone building only');

  // 8) Mailboxes, routes, daily draws and shared-frame retirement: same stops and order less removed, zero drift for other stops.
  const rawPropsFixture = {
    crs: 'EPSG:2961',
    mailboxes: [
      { x: 617005.5, y: 5081060, heading: 270, style: 0, tilt: 0, group: null, parcelBox: false }, // 0: gone house 10
      { x: 616994.5, y: 5081065, heading: 90, style: 1, tilt: 0, group: null, parcelBox: false },  // 1: live house 30
      { x: 617005.5, y: 5081180, heading: 270, style: 2, tilt: 0, group: null, parcelBox: false }, // 2: live house 20
      { x: 617005.5, y: 5081320, heading: 270, style: 3, tilt: 0, group: 9, parcelBox: false },    // 3: shared frame (gone barn 40)
      { x: 617005.5, y: 5081320.6, heading: 270, style: 4, tilt: 0, group: 9, parcelBox: false },  // 4: shared frame (live house 50)
    ],
    communityBoxes: [],
    poles: [],
    serviceDrops: [],
  };
  const retired = goneMailboxIndices(buildingSites(allBuildings), applied.goneIds, rawPropsFixture.mailboxes, synthRoadsRaw);
  assert.deepEqual([...retired].sort((a, b) => a - b), [0, 3], 'retires gone house single box (0) and one slot of shared frame (3)');
  // Swapped-order shared frame regression: gone barn 40 is geometrically closer to slot 3 (y=5081320),
  // but bake seeds pin slot 3 to live house 50 and slot 4 to gone barn 40 — must retire slot 4 and preserve slot 3.
  const sigLive50 = mailboxBakeSignature(liveHouseC.x, liveHouseC.y, true);
  const sigGone40 = mailboxBakeSignature(goneBarn.x, goneBarn.y, true);
  const swappedFrameBoxes = [
    ...rawPropsFixture.mailboxes.slice(0, 3),
    { x: 617005.5, y: 5081320, heading: 270, ...sigLive50, group: 9 },    // 3: closer to gone barn 40, owned by live house 50
    { x: 617005.5, y: 5081320.6, heading: 270, ...sigGone40, group: 9 },  // 4: farther from gone barn 40, owned by gone barn 40
  ];
  const retiredSwapped = goneMailboxIndices(buildingSites(allBuildings), applied.goneIds, swappedFrameBoxes, synthRoadsRaw);
  assert.deepEqual([...retiredSwapped].sort((a, b) => a - b), [0, 4], 'bake-seed ownership retires gone slot (4) and never removes live neighbour slot (3)');
  // Regression 1: signature collision + >350 m opposite-side co-owner in one shared frame must retire only the gone owner's slot.
  {
    const colRoad = [{ id: 7, kind: 1, pts: [[617000, 5080900], [617000, 5081200]] }];
    const liveOpp = { ...liveHouseC, id: 101, buildingId: undefined, x: 616789, y: 5081002 }; // 442 m west across road; lower s (102) -> slot 0
    const goneOpp = { ...gonePrimary, id: 102, buildingId: undefined, x: 617231, y: 5081016 }; // 442 m east across road; higher s (116) -> slot 1
    const sigLive = mailboxBakeSignature(liveOpp.x, liveOpp.y, true);
    const sigGone = mailboxBakeSignature(goneOpp.x, goneOpp.y, true);
    assert.deepEqual(sigLive, sigGone, 'fixture pair shares identical Python bake signature');
    const colBoxes = [
      { x: 617005.5, y: 5081008.7, heading: 270, ...sigLive, group: 5 },
      { x: 617005.5, y: 5081009.3, heading: 270, ...sigGone, group: 5 },
    ];
    const colRetired = goneMailboxIndices([liveOpp, goneOpp], new Set([102]), colBoxes, colRoad, 'judique');
    assert.deepEqual([...colRetired], [1], 'colliding signature + >350 m opposite-side co-owner retires only gone slot [1]');
  }
  // Regression 2: Mabou ID-seeded bake orders tied shared-frame slots by (s, id), not UTM coordinates.
  {
    const mabouRoad = [{ id: 8, kind: 1, pts: [[625000, 5099900], [625000, 5100100]] }];
    const goneM1 = { ...gonePrimary, id: 1, buildingId: undefined, x: 625020, y: 5100000 }; // s=100, id=1 -> slot 0 despite higher x
    const liveM2 = { ...liveHouseC, id: 2, buildingId: undefined, x: 624980, y: 5100000 };  // s=100, id=2 -> slot 1 despite lower x
    const mabouBoxes = [
      { x: 625005.5, y: 5099999.7, heading: 270, style: 0, tilt: 0, parcelBox: false, group: 3 },
      { x: 625005.5, y: 5100000.3, heading: 270, style: 0, tilt: 0, parcelBox: false, group: 3 },
    ];
    const mabouRetired = goneMailboxIndices([goneM1, liveM2], new Set([1]), mabouBoxes, mabouRoad, 'mabou');
    assert.deepEqual([...mabouRetired], [0], 'Mabou (s, id) tie-break retires gone id=1 slot [0] and keeps live id=2 slot [1]');
  }
  const synthRoads = new Roads({ roads: synthRoadsRaw }, village, flatTerrain);
  const propsBefore = new Props(rawPropsFixture, village, flatTerrain);
  const propsAfter = new Props(rawPropsFixture, village, flatTerrain, undefined, [], new Map(), undefined, retired);
  assert.equal(propsAfter.totalCustomers, propsBefore.totalCustomers - 2, 'totalCustomers drops by exact retired count');
  assert.equal(propsAfter.activeMail.length, propsBefore.mail.length - 2, 'activeMail excludes retired boxes');
  assert.equal(propsAfter.railObstacles.length, propsBefore.railObstacles.length - 2, 'railObstacles excludes retired boxes');
  assert.equal(propsAfter.nearestMailbox(5.5, -60, 5), null, 'nearestMailbox ignores retired box 0');
  assert.equal(propsAfter.mailAim(0), null, 'mailAim returns null for retired box 0');
  assert.equal(propsAfter.serve(0), 0, 'serve ignores retired box 0');
  assert.equal(propsAfter.knockMailbox(0, 1, 0), 0, 'knockMailbox ignores retired box 0');
  const routeBefore = new Route(synthRoads, propsBefore, true, 'judique');
  const routeAfter = new Route(synthRoads, propsAfter, true, 'judique');
  for (let r = 0; r < routeBefore.runs.length; r++) {
    const beforeIds = routeBefore.runs[r].stops.map((s) => s.index);
    const afterIds = routeAfter.runs[r].stops.map((s) => s.index);
    assert.deepEqual(afterIds, beforeIds.filter((i) => !retired.has(i)), `run ${r} keeps exact stops and order less retired`);
  }
  for (let day = 1; day <= 32; day++) {
    for (const christmas of [false, true]) {
      const rB = routeBefore.forDay(day), rA = routeAfter.forDay(day);
      const dB = makeDay(day, propsBefore.mail.length, { ...rB, allRural: routeBefore.rural, downCandidates: routeBefore.downCandidates }, false, [], christmas);
      const dA = makeDay(day, propsAfter.mail.length, {
        ...rA, allRural: routeAfter.rural, downCandidates: routeAfter.downCandidates,
        seedRural: rA.seedRural ?? rA.rural, seedAllRural: routeAfter.seedRural, seedDownCandidates: routeAfter.seedDownCandidates,
      }, false, [], christmas);
      for (let i = 0; i < propsBefore.mail.length; i++) {
        if (retired.has(i)) {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [0, false, false, false], `retired box ${i} has no mail on day ${day}`);
        } else {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [dB.pieces[i], dB.stuffed[i], dB.down[i], dB.flags[i]],
            `live box ${i} unchanged on day ${day} (christmas=${christmas})`);
        }
      }
    }
  }
  // Daily plan & bingo card are unaffected by gone houses as long as houses remain.
  const planA = dailyPlan('2026-12-12', 'mabou');
  const cardBefore = drawCard(planA.seed, supplyFor(planA, { boxes: true, lawns: true, relief: true, painter: true, fish: true }));
  const cardAfter = drawCard(planA.seed, supplyFor(planA, { boxes: propsAfter.activeMail.length > 0, lawns: activeProps.some((b) => b.kind === 'house'), relief: true, painter: true, fish: true }));
  assert.deepEqual(cardAfter, cardBefore, 'daily bingo card unchanged');

  // Multi-block buildings accept style colours across all blocks without mutating surveyed geometry; tanks are ignored.
  {
    const blockPrim = {
      id: 50, buildingId: 50, x: 0, y: 0, ground: 10, axisDeg: 0, length: 40, width: 20, eave: 6, ridge: 6.5,
      footprint: [[-10, -20], [10, -20], [10, 20], [-10, 20]], roof: 'flat', kind: 'large', confidence: 0.9, shape: 'block',
    };
    const blockWing = { ...blockPrim, id: 51, buildingId: 50, x: 18, y: 0, length: 16, width: 12, eave: 8, ridge: 8.5 };
    const tank = {
      id: 60, x: 80, y: 0, ground: 10, axisDeg: 0, length: 40, width: 40, eave: 14, ridge: 16,
      footprint: [[60, -20], [100, -20], [100, 20], [60, 20]], roof: 'gable', kind: 'large', confidence: 0.9, shape: 'tank',
    };
    const pack = {
      version: 1, area: 'test', groups: { g: { label: 'G', roads: ['Paint Street'] } },
      overrides: {
        '50': { group: 'g', road: 'Paint Street', at: [0, 0], kind: 'house', eave: 12, ridge: 15, wall: '#b2b8bc', roof: '#70767b', trim: '#34725a', roofMaterial: 'shingle' },
        '60': { group: 'g', road: 'Paint Street', at: [80, 0], wall: '#222222', roof: '#333333', trim: '#444444', roofMaterial: 'metal' },
      },
    };
    const res = applyPropertyLookPack(pack, [blockPrim, blockWing, tank]);
    assert.ok(res, 'block override matches primary block');
    assert.equal(res.styles['50']?.wall, '#b2b8bc', 'block primary receives wall override');
    assert.equal(res.styles['60'], undefined, 'storage tank never receives a property look override');
    assert.equal(res.buildings[0].kind, 'large', 'block building keeps surveyed kind');
    assert.equal(res.buildings[0].eave, 6, 'block building keeps surveyed eave');
    assert.equal(res.buildings[0].ridge, 6.5, 'block building keeps surveyed ridge');
    assert.equal(res.roofBoxes.length, 0, 'block building emits no roofBox');
  }
  // 9) ?looks=0 wiring guard in web/src/main.ts: looks=0 skips applyPropertyLooks so goneIds stays empty,
  // and propertyLooks.buildings feeds buildingList/properties as the single source of truth for building kinds.
  const mainText = fs.readFileSync('web/src/main.ts', 'utf8');
  assert.match(mainText, /params\.get\('looks'\)\s*!==\s*'0'[\s\S]{0,120}applyPropertyLooks/, 'main.ts gates applyPropertyLooks on ?looks=0');
  assert.match(mainText, /const goneIds\s*=\s*propertyLooks\?\.goneIds\s*\?\?\s*new Set/, 'main.ts leaves goneIds empty when ?looks=0');
  assert.match(mainText, /const buildingList:\s*Building\[\]\s*\|\s*null\s*=\s*propertyLooks\s*\?\s*propertyLooks\.buildings\s*:\s*surveyedActive;/, 'main.ts feeds propertyLooks.buildings into buildingList as single source of truth');
  assert.match(mainText, /const properties\s*=\s*buildingSites\(buildingList\s*\?\?\s*\[\]\);/, 'main.ts derives properties from look-updated buildingList');
  assert.match(mainText, /filterGoneServiceDrops\(/, 'main.ts filters gone service drops');
  assert.match(mainText, /retiredMailboxBuildingIds\(/, 'main.ts retires demoted and gone building mailboxes');
  assert.match(mainText, /goneMailboxIndices\(/, 'main.ts retires gone mailboxes');
  assert.match(mainText, /addedLookMailboxes\(/, 'main.ts adds runtime mailboxes for newly look-eligible houses');
  assert.match(mainText, /const keptIds\s*=\s*new Set\(\(drawnBuildings\s*\?\?\s*\[\]\)\.map\(b\s*=>\s*b\.id\)\);/, 'main.ts matches extraRoofAt exclusions by building ID');
  assert.match(mainText, /!goneIds\.has\(b\.buildingId\s*\?\?\s*b\.id\)/, 'main.ts excludes gone buildings from extraRoofAt');

  // 9b) Synthetic look kind override suite (runs without baked land):
  // - Winged shed -> house propagates kind into b.site so buildingSites() sees kind === 'house'.
  // - Shed -> house gets lawn ruts, lawn mail, yard props and an invented rural mailbox on the public road.
  // - Reverse house -> shed / large / nearby barn loses lawn ruts, lawn mail, yard props and retires its baked mailbox.
  {
    const mkFootK = (cx, cy, len = 12, wid = 8) => [[cx - wid / 2, cy - len / 2], [cx + wid / 2, cy - len / 2], [cx + wid / 2, cy + len / 2], [cx - wid / 2, cy + len / 2]];
    const kVillage = [617000, 5081000];
    const wingedSite = {
      id: 700, x: 617025, y: 5083100, ground: 12, axisDeg: 0, length: 14, width: 9, eave: 2.5, ridge: 4.2,
      footprint: mkFootK(617025, 5083100, 14, 9), roof: 'gable', kind: 'shed', confidence: 0.9, nearRoad: 1,
    };
    const wingedPrimary = { ...wingedSite, buildingId: 700, site: wingedSite };
    const wingedPart = { ...wingedSite, id: 701, buildingId: 700, x: 617033, y: 5083100, length: 6, width: 5, footprint: mkFootK(617033, 5083100, 6, 5) };
    const promotedShed = {
      id: 710, x: 617025, y: 5083300, ground: 12, axisDeg: 0, length: 12, width: 8, eave: 2.4, ridge: 4.1,
      footprint: mkFootK(617025, 5083300), roof: 'gable', kind: 'shed', confidence: 0.9, nearRoad: 1,
    };
    const demotedHouse = {
      id: 720, x: 617025, y: 5083500, ground: 12, axisDeg: 0, length: 12, width: 8, eave: 3.4, ridge: 5.5,
      footprint: mkFootK(617025, 5083500), roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
    };
    const keepHouse = {
      id: 730, x: 616975, y: 5083500, ground: 12, axisDeg: 0, length: 12, width: 8, eave: 3.4, ridge: 5.5,
      footprint: mkFootK(616975, 5083500), roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
    };
    const kList = [wingedPrimary, wingedPart, promotedShed, demotedHouse, keepHouse];
    const kPack = {
      version: 1,
      area: 'test',
      groups: { g: { label: 'Test', roads: ['Shore Road'] } },
      overrides: {
        '700': { group: 'g', road: 'Shore Road', at: [617025, 5083100], kind: 'house', wall: '#e9dfc2' },
        '710': { group: 'g', road: 'Shore Road', at: [617025, 5083300], kind: 'house', wall: '#e9dfc2' },
        '720': { group: 'g', road: 'Shore Road', at: [617025, 5083500], kind: 'shed', wall: '#8a8d8f' },
      },
    };
    const kApplied = applyPropertyLookPack(kPack, kList);
    assert.ok(kApplied, 'look kind pack applied');
    assert.deepEqual([...kApplied.kindOverrideIds].sort((a, b) => a - b), [700, 710, 720], 'kindOverrideIds tracks all look kind overrides');
    const kRawSites = buildingSites(kList);
    const kSites = buildingSites(kApplied.buildings);
    assert.equal(kSites.find((b) => b.id === 700)?.kind, 'house', 'winged shed -> house propagates kind into buildingSites()');
    assert.equal(kSites.find((b) => b.id === 710)?.kind, 'house', 'plain shed -> house propagates kind into buildingSites()');
    assert.equal(kSites.find((b) => b.id === 720)?.kind, 'shed', 'reverse house -> shed propagates kind into buildingSites()');

    const kFlatTerrain = {
      low: false, exag: 1, seaLevel: 0,
      manifest: { size: 16384, origin: [609000, 5089000], village: kVillage },
      heightAt: () => 12,
      surfaceAt: (x) => ({ level: 8, canopy: 0, roadDist: Math.abs(x), halfWidth: 3.5, kind: 0, deck: false, water: false, mineral: false, lotAsphalt: false }),
      paved: null,
    };
    const driveLawn = (buildings, worldX, worldZ) => {
      const hits = [];
      const r = new Ruts(kFlatTerrain, buildings, kVillage, false, (id) => hits.push(id));
      for (let step = 0; step < 8; step++) {
        r.update({ x: worldX, z: worldZ - step * 1.0, y: 12, vx: 0, vz: -4, heading: 0, airborne: false, spec: { locomotion: 'wheels' } }, step);
      }
      return { count: r.count, hits };
    };
    const dropMail = (buildings, worldX, worldZ) => {
      const m = new Mail(kFlatTerrain, null, buildings, kVillage, false);
      m['miss']({ x: worldX, y: 12, z: worldZ, kind: 0 });
      return { lawn: m.lawn, ditch: m.ditch };
    };
    // Promoted shed 710 at (25, -2300) gets lawn ruts + lawn mail only after look kinds apply.
    assert.equal(driveLawn(kRawSites, 30, -2300).count, 0, 'control: baked shed 710 gets 0 ruts');
    assert.deepEqual(dropMail(kRawSites, 30, -2300), { lawn: 0, ditch: 1 }, 'control: baked shed 710 gets ditch mail');
    assert.ok(driveLawn(kSites, 30, -2300).hits.includes(710), 'look-promoted house 710 gets lawn ruts and complaint');
    assert.deepEqual(dropMail(kSites, 30, -2300), { lawn: 1, ditch: 0 }, 'look-promoted house 710 gets lawn mail');
    // Winged promoted shed 700 at (25, -2100) also gets lawn ruts + lawn mail.
    assert.ok(driveLawn(kSites, 30, -2100).hits.includes(700), 'winged look-promoted house 700 gets lawn ruts');
    assert.deepEqual(dropMail(kSites, 30, -2100), { lawn: 1, ditch: 0 }, 'winged look-promoted house 700 gets lawn mail');
    // Reverse demoted house 720 at (25, -2500) loses lawn ruts + lawn mail (while opposite keepHouse 730 at -25 is 55 m away).
    assert.ok(driveLawn(kRawSites, 30, -2500).hits.includes(720), 'control: baked house 720 gets ruts');
    assert.equal(driveLawn(kSites, 30, -2500).count, 0, 'demoted shed 720 gets 0 ruts');
    assert.deepEqual(dropMail(kSites, 30, -2500), { lawn: 0, ditch: 1 }, 'demoted shed 720 gets ditch mail');

    // Mailboxes: demoted house 720 retires its baked mailbox (without touching neighbour 730); promoted 700 and 710 gain invented boxes.
    const kRoads = [{ id: 1, name: 'Shore Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[617000, 5083000], [617000, 5083600]] }];
    const sig720 = mailboxBakeSignature(demotedHouse.x, demotedHouse.y, false);
    const sig730 = mailboxBakeSignature(keepHouse.x, keepHouse.y, false);
    const kBakedBoxes = [
      { x: 617004.6, y: 5083502.5, heading: 270, ...sig720, group: null },
      { x: 616995.4, y: 5083502.5, heading: 90, ...sig730, group: null },
    ];
    const kRetIds = retiredMailboxBuildingIds(kRawSites, kSites, kApplied.goneIds, kApplied.kindOverrideIds, 'judique');
    assert.deepEqual([...kRetIds], [720], 'retiredMailboxBuildingIds selects demoted house 720');
    const kRetIdx = goneMailboxIndices(kRawSites, kRetIds, kBakedBoxes, kRoads, 'judique');
    assert.deepEqual([...kRetIdx], [0], 'demoted house 720 retires baked box 0 and keeps neighbour box 1');
    const kAdded = addedLookMailboxes({
      areaId: 'judique', village: kVillage, rawProperties: kRawSites, activeProperties: kSites,
      allBuildings: kApplied.buildings, kindOverrideIds: kApplied.kindOverrideIds,
      existingMailboxes: kBakedBoxes, retiredIndices: kRetIdx, communityBoxes: [], roads: kRoads,
    });
    assert.equal(kAdded.length, 2, 'promoted winged house 700 and shed 710 each gain an invented rural mailbox');
    assert.ok(kAdded.every((m) => Math.abs(m.x - 617004.6) < 0.05 && m.group === null), 'new mailboxes stand on house-side road shoulder');

    // Newly standalone barns: a barn with no override of its own becomes eligible when its only nearby house (< 60 m) is demoted or marked gone.
    const barnRaw = {
      id: 800, x: 617025, y: 5083100, ground: 10, axisDeg: 0, length: 16, width: 10, eave: 3.0, ridge: 6.2,
      footprint: mkFoot(617025, 5083100, 16, 10), roof: 'gable', kind: 'barn', confidence: 0.9, nearRoad: 1,
    };
    const nearHouse = {
      id: 810, x: 617025, y: 5083145, ground: 10, axisDeg: 0, length: 12, width: 8, eave: 2.8, ridge: 5.0,
      footprint: mkFoot(617025, 5083145, 12, 8), roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
    };
    const barnDemotePack = {
      version: 1, area: 'judique', groups: { g: { label: 'G', roads: ['Shore Road'] } },
      overrides: { '810': { group: 'g', road: 'Shore Road', at: [617025, 5083145], kind: 'shed' } },
    };
    const barnDemoteRes = applyPropertyLookPack(barnDemotePack, [barnRaw, nearHouse], {});
    const barnDemoteAdded = addedLookMailboxes({
      areaId: 'judique', village: kVillage, rawProperties: [barnRaw, nearHouse],
      activeProperties: buildingSites(barnDemoteRes.buildings), allBuildings: barnDemoteRes.buildings,
      kindOverrideIds: barnDemoteRes.kindOverrideIds, existingMailboxes: [], communityBoxes: [], roads: kRoads,
    });
    assert.equal(barnDemoteAdded.length, 1, 'barn uncovered by demoting its nearby house gains a mailbox without its own override');
    const barnGonePack = {
      version: 1, area: 'judique', groups: { g: { label: 'G', roads: ['Shore Road'] } },
      overrides: { '810': { group: 'g', road: 'Shore Road', at: [617025, 5083145], gone: true } },
    };
    const barnGoneRes = applyPropertyLookPack(barnGonePack, [barnRaw, nearHouse], {});
    const barnGoneAdded = addedLookMailboxes({
      areaId: 'judique', village: kVillage, rawProperties: [barnRaw, nearHouse],
      activeProperties: buildingSites(barnGoneRes.buildings), allBuildings: barnGoneRes.buildings,
      kindOverrideIds: barnGoneRes.kindOverrideIds, existingMailboxes: [], communityBoxes: [], roads: kRoads,
    });
    assert.equal(barnGoneAdded.length, 1, 'barn uncovered by marking its nearby house gone gains a mailbox even with empty kindOverrideIds');

    // Placement safety: bounds and shoulder water veto reject out-of-bounds or underwater shoulders.
    const oobAdded = addedLookMailboxes({
      areaId: 'judique', village: kVillage, rawProperties: [barnRaw, nearHouse],
      activeProperties: buildingSites(barnDemoteRes.buildings), allBuildings: barnDemoteRes.buildings,
      kindOverrideIds: barnDemoteRes.kindOverrideIds, existingMailboxes: [], communityBoxes: [], roads: kRoads,
      bounds: [616000, 5080000, 617000, 5083000],
    });
    assert.equal(oobAdded.length, 0, 'bounds veto rejects mailboxes outside area mid box');
    const wetAdded = addedLookMailboxes({
      areaId: 'judique', village: kVillage, rawProperties: [barnRaw, nearHouse],
      activeProperties: buildingSites(barnDemoteRes.buildings), allBuildings: barnDemoteRes.buildings,
      kindOverrideIds: barnDemoteRes.kindOverrideIds, existingMailboxes: [], communityBoxes: [], roads: kRoads,
      groundAt: () => -0.5,
    });
    assert.equal(wetAdded.length, 0, 'groundAt water veto rejects underwater shoulders (<= -0.2 m)');
  }

  // 10) Block-shaped large buildings receive look overrides while storage tanks stay skipped.
  const blockPrimary = {
    id: 60, x: 617100, y: 5081100, ground: 10, axisDeg: 0, length: 40, width: 30, eave: 5.5, ridge: 6.5,
    footprint: mkFoot(617100, 5081100, 40, 30), roof: 'flat', kind: 'large', confidence: 0.9, nearRoad: 1, shape: 'block', buildingId: 60,
  };
  const blockWing = {
    id: 61, buildingId: 60, x: 617120, y: 5081110, ground: 10, axisDeg: 0, length: 20, width: 12, eave: 4.5, ridge: 5.0,
    footprint: mkFoot(617120, 5081110, 20, 12), roof: 'flat', kind: 'large', confidence: 0.9, nearRoad: 1, shape: 'block',
  };
  const tankShape = {
    id: 62, x: 617200, y: 5081100, ground: 10, axisDeg: 0, length: 12, width: 12, eave: 8.0, ridge: 9.0,
    footprint: mkFoot(617200, 5081100, 12, 12), roof: 'flat', kind: 'large', confidence: 0.9, nearRoad: 1, shape: 'tank',
  };
  const shapePack = {
    version: 1, area: 'porthood', groups: { g: { label: 'G', roads: ['Highway 19'] } },
    overrides: {
      '60': { group: 'g', road: 'Highway 19', at: [617100, 5081100], wall: '#c4c7c9', roof: '#5e6367', trim: '#a62d30', roofMaterial: 'metal', metalCladding: true },
      '62': { group: 'g', road: 'Highway 19', at: [617200, 5081100], wall: '#ff0000' },
    },
  };
  const shapeApplied = applyPropertyLookPack(shapePack, [blockPrimary, blockWing, tankShape], {});
  assert.ok(shapeApplied && shapeApplied.styles['60']?.wall === '#c4c7c9', 'block-shaped building receives property-look override');
  assert.equal(shapeApplied.styles['62'], undefined, 'tank-shaped structure stays excluded from property-look overrides');
}

// 2. Clean-clone pack validation (runs in CI without data/)
const mabouPack = areaPropertyLooks('mabou');
assert.ok(mabouPack && mabouPack.version === 1 && mabouPack.area === 'mabou');
const ALLOWED_PACK_KEYS = new Set(['version', 'area', 'groups', 'overrides']);
const ALLOWED_GROUP_KEYS = new Set(['label', 'roads']);
const ALLOWED_OVERRIDE_KEYS = new Set([
  'group', 'road', 'at', 'kind', 'eave', 'ridge', 'gone',
  'wall', 'roof', 'trim', 'roofMaterial', 'entrance', 'chimney', 'dormer', 'shutters',
  'satelliteDish', 'skirting', 'silo', 'door', 'rollUpDoor', 'rollUpDoors', 'windowColumns', 'boardAndBatten', 'metalCladding',
  'miniHome', 'bareEnd', 'barnDoors', 'solarSide', 'steppedShed', 'windowWall', 'doorWindows',
  'roofShape', 'front', 'siloPosition', 'storeys', 'dormers', 'attachedGarage', 'storefront',
]);
const ALLOWED_GONE_KEYS = new Set(['group', 'road', 'at', 'gone']);
const ALLOWED_BARE_END_KEYS = new Set(['side', 'wall']);
const ALLOWED_FRONT_KEYS = new Set(['end', 'side']);
const ALLOWED_GARAGE_KEYS = new Set(['end', 'side', 'offset', 'width', 'doors', 'door']);
const ALLOWED_SILO_POSITION_KEYS = new Set(['u', 'v', 'diameter', 'height']);
const assertAllowedKeys = (obj, allowed, ctx) => {
  assert.ok(obj && typeof obj === 'object' && !Array.isArray(obj), `${ctx} must be an object`);
  for (const key of Object.keys(obj)) assert.ok(allowed.has(key), `unexpected key "${key}" in ${ctx}`);
};
const VALID_KINDS = new Set(['house', 'barn', 'shed', 'large']);
function validatePack(pack) {
  assertAllowedKeys(pack, ALLOWED_PACK_KEYS, 'pack');
  for (const [gId, g] of Object.entries(pack.groups)) {
    assertAllowedKeys(g, ALLOWED_GROUP_KEYS, `group ${gId}`);
    assert.ok(typeof g.label === 'string' && g.label.length > 0, `invalid label for group ${gId}`);
    assert.ok(Array.isArray(g.roads) && g.roads.length > 0 && g.roads.every((r) => typeof r === 'string' && r.length > 0), `invalid roads for group ${gId}`);
  }
  const rawText = JSON.stringify(pack);
  assert.doesNotMatch(rawText, /\b\d{1,5}\s+[A-Z][a-z]+\s+(Road|Rd|Street|St|Lane|Ln|Drive|Dr|Avenue|Ave|Highway|Hwy)\b/, 'no civic addresses in property-looks data');
  const merged = {};
  for (const [id, ov] of Object.entries(pack.overrides)) {
    assertAllowedKeys(ov, ALLOWED_OVERRIDE_KEYS, `override ${id}`);
    if (ov.bareEnd !== undefined) assertAllowedKeys(ov.bareEnd, ALLOWED_BARE_END_KEYS, `override ${id}.bareEnd`);
    if (ov.front !== undefined) assertAllowedKeys(ov.front, ALLOWED_FRONT_KEYS, `override ${id}.front`);
    if (ov.attachedGarage !== undefined) assertAllowedKeys(ov.attachedGarage, ALLOWED_GARAGE_KEYS, `override ${id}.attachedGarage`);
    if (ov.miniHome !== undefined){
      assertAllowedKeys(ov.miniHome,new Set(['end','panes','door','skirt']),`override ${id}.miniHome`);
      assert.equal(ov.kind,'house');
      assert.equal(ov.storeys,1);
      assert.ok(ov.skirting && ['gable','flat'].includes(ov.roofShape));
    }
    if (ov.siloPosition !== undefined) assertAllowedKeys(ov.siloPosition, ALLOWED_SILO_POSITION_KEYS, `override ${id}.siloPosition`);
    assert.match(id, /^\d+$/, `numeric building id ${id}`);
    assert.ok(ov.group in pack.groups, `unknown group ${ov.group} for building ${id}`);
    assert.ok(typeof ov.road === 'string' && ov.road.length > 0, `missing road for building ${id}`);
    assert.ok(pack.groups[ov.group].roads.includes(ov.road), `road ${ov.road} not listed in group ${ov.group} for building ${id}`);
    assert.ok(Array.isArray(ov.at) && ov.at.length === 2 && ov.at.every((v) => typeof v === 'number' && Number.isFinite(v)), `invalid at coords for ${id}`);
    if (ov.gone !== undefined) {
      assert.strictEqual(ov.gone, true, `gone must be true for ${id}`);
      assertAllowedKeys(ov, ALLOWED_GONE_KEYS, `gone override ${id}`);
      continue;
    }
    if (ov.kind !== undefined) assert.ok(VALID_KINDS.has(ov.kind), `invalid kind ${ov.kind} for ${id}`);
    if (ov.eave !== undefined) assert.ok(typeof ov.eave === 'number' && Number.isFinite(ov.eave) && ov.eave > 1 && ov.eave < 25, `invalid eave for ${id}`);
    if (ov.ridge !== undefined) assert.ok(typeof ov.ridge === 'number' && Number.isFinite(ov.ridge) && ov.ridge > 1.5 && ov.ridge < 35, `invalid ridge for ${id}`);
    if (ov.eave !== undefined && ov.ridge !== undefined) assert.ok(ov.ridge > ov.eave, `ridge must exceed eave for ${id}`);
    if (ov.dormer) assert.ok(!ov.roofShape || ov.roofShape === 'gable' || ov.roofShape === 'gambrel', `dormer incompatible with roofShape=${ov.roofShape} for ${id}`);
    const { group: _g, road: _r, at: _a, kind: _k, eave: _e, ridge: _ri, ...styleFields } = ov;
    merged[id] = { ...DEFAULT_STYLE, ...styleFields };
  }
  readBuildingStyles({ version: 1, styles: merged });
}
validatePack(mabouPack);
const pointPack = areaPropertyLooks('pointtupper');
assert.ok(pointPack && pointPack.version === 1 && pointPack.area === 'pointtupper');
validatePack(pointPack);
const porthoodPack = areaPropertyLooks('porthood');
assert.ok(porthoodPack && porthoodPack.version === 1 && porthoodPack.area === 'porthood');
validatePack(porthoodPack);
const judiquePack = areaPropertyLooks('judique');
assert.ok(judiquePack && judiquePack.version === 1 && judiquePack.area === 'judique');
validatePack(judiquePack);
const cansoPack = areaPropertyLooks('cansocauseway');
assert.ok(cansoPack && cansoPack.version === 1 && cansoPack.area === 'cansocauseway');
validatePack(cansoPack);
const westbayPack = areaPropertyLooks('westbay');
assert.ok(westbayPack && westbayPack.version === 1 && westbayPack.area === 'westbay');
validatePack(westbayPack);
const glencoePack = areaPropertyLooks('glencoe');
assert.ok(glencoePack && glencoePack.version === 1 && glencoePack.area === 'glencoe');
validatePack(glencoePack);

// Cross-area clean-clone parity: whenever two packs anchor the same real building (within 1.0 m), their look fields must match,
// and every overlapping area pair must retain its shared building membership (so deletions fail CI too).
const EXPECTED_SHARED_MIN = {
  'cansocauseway:judique': 9,
  'cansocauseway:pointtupper': 183,
  'judique:porthood': 42,
  'mabou:porthood': 90,
  'pointtupper:westbay': 2,
};
const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
function lookOnlyFields(ov) {
  const { group: _g, road: _r, at: _a, ...rest } = ov;
  return rest;
}
function checkCrossAreaPackParity(packs) {
  const entries = [];
  const presentAreas = new Set();
  for (const pack of packs) {
    presentAreas.add(pack.area);
    for (const [id, ov] of Object.entries(pack.overrides)) {
      entries.push({ area: pack.area, id, at: ov.at, look: lookOnlyFields(ov) });
    }
  }
  const counts = new Map();
  let sharedPairs = 0;
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (entries[i].area === entries[j].area) continue;
      const dist = Math.hypot(entries[i].at[0] - entries[j].at[0], entries[i].at[1] - entries[j].at[1]);
      if (dist <= 1.0) {
        sharedPairs++;
        const pk = pairKey(entries[i].area, entries[j].area);
        counts.set(pk, (counts.get(pk) ?? 0) + 1);
        assert.deepEqual(entries[i].look, entries[j].look,
          `shared building look mismatch between ${entries[i].area}:${entries[i].id} and ${entries[j].area}:${entries[j].id} (dist=${dist.toFixed(2)} m)`);
      }
    }
  }
  // Every gone entry whose UTM anchor lies inside another present pack's mid box must also be marked gone there.
  for (const e of entries) {
    if (!e.look.gone) continue;
    for (const area of presentAreas) {
      if (area === e.area) continue;
      const mid = AREA_MID_BOXES[area];
      if (!mid) continue;
      if (e.at[0] >= mid[0] && e.at[0] <= mid[2] && e.at[1] >= mid[1] && e.at[1] <= mid[3]) {
        const twin = entries.find((other) => other.area === area && Math.hypot(other.at[0] - e.at[0], other.at[1] - e.at[1]) <= 1.0);
        assert.ok(twin && twin.look.gone === true,
          `missing gone twin in ${area} for ${e.area}:${e.id} at [${e.at[0]}, ${e.at[1]}]`);
      }
    }
  }
  for (const [pk, minCount] of Object.entries(EXPECTED_SHARED_MIN)) {
    const [a, b] = pk.split(':');
    if (presentAreas.has(a) && presentAreas.has(b)) {
      const actual = counts.get(pk) ?? 0;
      assert.ok(actual >= minCount, `shared override membership dropped for ${pk}: ${actual} < ${minCount}`);
    }
  }
  return sharedPairs;
}
const ALL_PACKS = [mabouPack, pointPack, porthoodPack, judiquePack, cansoPack, westbayPack, glencoePack];
checkCrossAreaPackParity(ALL_PACKS);
// Self-tests: cross-area parity check must reject both a mutated look and a deleted shared override.
assert.throws(() => checkCrossAreaPackParity([
  cansoPack,
  { ...pointPack, overrides: { ...pointPack.overrides, '503': { ...pointPack.overrides['503'], door: '#000000' } } },
]), /shared building look mismatch/);
assert.throws(() => checkCrossAreaPackParity([
  pointPack,
  { ...westbayPack, overrides: {} },
]), /shared override membership dropped for pointtupper:westbay/);
// Self-tests for gone rules: a gone entry must have no colours/style fields, gone must be true, and overlapping areas must agree.
assert.throws(() => validatePack({
  version: 1, area: 'test', groups: { g: { label: 'G', roads: ['Highway 19'] } },
  overrides: { '1': { group: 'g', road: 'Highway 19', at: [0, 0], gone: true, wall: '#ffffff' } },
}), /unexpected key "wall"/);
assert.throws(() => validatePack({
  version: 1, area: 'test', groups: { g: { label: 'G', roads: ['Highway 19'] } },
  overrides: { '1': { group: 'g', road: 'Highway 19', at: [0, 0], gone: true, kind: 'house' } },
}), /unexpected key "kind"/);
assert.throws(() => validatePack({
  version: 1, area: 'test', groups: { g: { label: 'G', roads: ['Highway 19'] } },
  overrides: { '1': { group: 'g', road: 'Highway 19', at: [0, 0], gone: false } },
}), /gone must be true/);
assert.throws(() => checkCrossAreaPackParity([
  cansoPack,
  { ...pointPack, overrides: { ...pointPack.overrides, '503': { group: pointPack.overrides['503'].group, road: pointPack.overrides['503'].road, at: pointPack.overrides['503'].at, gone: true } } },
]), /shared building look mismatch/);
// Deleting a gone twin from an overlapping area (e.g., removing porthood:1879 while judique:148 is gone) must fail clean-clone CI.
{
  const { '1879': _omit1879, ...phWithout1879 } = porthoodPack.overrides;
  assert.throws(() => checkCrossAreaPackParity([
    judiquePack,
    { ...porthoodPack, overrides: phWithout1879 },
  ]), /missing gone twin in porthood for judique:148/);
}

// 2b. Clean-clone checks for Items 1, 2, and 4 (un-overridden UTM style seed, canonical village kind, hand-built site coverage).
{
  const ptRoad = [{ id: 1, pts: [[624520, 5056320], [624520, 5056360]] }];
  const bCanso = {
    id: 362, x: 624504.8, y: 5056329.7, ground: 52.1, axisDeg: 55, length: 26.02, width: 11.14, eave: 3.1, ridge: 5.8,
    footprint: [[624495, 5056320], [624515, 5056320], [624515, 5056340], [624495, 5056340]], roof: 'gable', kind: 'house', confidence: 0.9, nearRoad: 1,
  };
  const bPoint = { ...bCanso, id: 1859, kind: 'barn' };
  const bLarge = { ...bCanso, id: 110, x: 624523.8, y: 5056414.8, length: 39.87, width: 24.11, ridge: 6.9, kind: 'barn' };
  const bRuralBarn = { ...bCanso, id: 500, x: 635000.0, y: 5065000.0, length: 26.0, width: 12.0, ridge: 7.5, kind: 'barn' };
  const bWing = { ...bPoint, id: 1860, buildingId: 1859 };
  assert.equal(canonicalBuildingKind(bPoint), 'house', 'Port Hastings barn upgrades to house');
  assert.equal(canonicalBuildingKind(bLarge), 'large', 'Port Hastings >300 m2 barn upgrades to large');
  assert.equal(canonicalBuildingKind(bRuralBarn), 'barn', 'rural barn outside all villages stays barn');
  const hA = harmonizeSharedBuildings([bCanso], { '362': { ...DEFAULT_STYLE, wall: '#111111' } }, ptRoad);
  const hB = harmonizeSharedBuildings([bPoint, bWing], { '1859': { ...DEFAULT_STYLE, wall: '#eeeeee' } }, ptRoad);
  assert.equal(hB.buildings[0].kind, 'house', 'primary building inherits canonical house kind');
  assert.equal(hB.buildings[1].kind, 'house', 'split wing inherits primary canonical kind');
  assert.deepEqual(hA.styles['362'], hB.styles['1859'], 'un-overridden shared buildings match regardless of per-area id or baked style');
  // Protected shed keeps legacy id-based fallback door side in Buildings mesh geometry (e.g. Canso 62 / Point Tupper 455),
  // while un-overridden shared sheds get an explicit UTM-seeded front so both areas render identically.
  const bProtShedA = { ...bCanso, id: 62, x: 623528, y: 5056289, axisDeg: 0, length: 8, width: 6, eave: 2.8, ridge: 4.0, kind: 'shed' };
  const bProtShedB = { ...bProtShedA, id: 455 };
  const { front: _omitFront, ...baseNoFront } = DEFAULT_STYLE;
  const protShedStyle = { ...baseNoFront, wall: '#3d6d8c', roof: '#c5ccd0', trim: '#e7eef2', door: '#e8e7e0' };
  const hProtShedA = harmonizeSharedBuildings([bProtShedA], { '62': protShedStyle }, ptRoad, new Set(['62']));
  const hProtShedB = harmonizeSharedBuildings([bProtShedB], { '455': protShedStyle }, ptRoad, new Set(['455']));
  assert.equal(hProtShedA.styles['62'].front, undefined, 'protected shed keeps implicit legacy front');
  const meshProtA = new Buildings(hProtShedA.buildings, [623528, 5056289], 1, 0, hProtShedA.styles);
  const meshProtB = new Buildings(hProtShedB.buildings, [623528, 5056289], 1, 0, hProtShedB.styles);
  const meshRefSidePos = new Buildings([bProtShedA], [623528, 5056289], 1, 0, { '62': { ...protShedStyle, front: { end: true, side: 1 } } });
  assert.deepEqual(meshProtA.mesh.geometry.getAttribute('position').array, meshRefSidePos.mesh.geometry.getAttribute('position').array,
    'protected shed 62 preserves legacy side=+1 door geometry');
  assert.deepEqual(meshProtB.mesh.geometry.getAttribute('position').array, meshRefSidePos.mesh.geometry.getAttribute('position').array,
    'protected shed 455 preserves legacy side=+1 door geometry');
  meshProtA.mesh.geometry.dispose(); meshProtA.mesh.material.dispose();
  meshProtB.mesh.geometry.dispose(); meshProtB.mesh.material.dispose();
  meshRefSidePos.mesh.geometry.dispose(); meshRefSidePos.mesh.material.dispose();
  const hUnovShedA = harmonizeSharedBuildings([bProtShedA], {}, ptRoad);
  const hUnovShedB = harmonizeSharedBuildings([bProtShedB], {}, ptRoad);
  assert.ok(hUnovShedA.styles['62'].front && hUnovShedB.styles['455'].front, 'un-overridden shared shed sets explicit UTM front');
  assert.deepEqual(hUnovShedA.styles['62'], hUnovShedB.styles['455'], 'un-overridden shared sheds match across areas');
  assert.notEqual(buildingAnchorSeed(624504.8, 5056329.7), buildingAnchorSeed(624604.8, 5056329.7), 'different UTM anchors produce different seeds');
  // Protected override and baked landmark must never be overwritten by harmonizeSharedBuildings,
  // including explicit kind:'barn' overrides inside a village or with ridge < 4.5 m (e.g. Mabou 1188/1370/1665).
  const protStyle = { ...DEFAULT_STYLE, wall: '#4f6880', storefront: true };
  const hProt = harmonizeSharedBuildings([bCanso], { '362': protStyle }, ptRoad, new Set(['362']));
  assert.deepEqual(hProt.styles['362'], protStyle, 'protected override stays intact');
  const shortBarn = { ...bPoint, id: 1188, ridge: 4.1, kind: 'barn' };
  const villageBarn = { ...bPoint, id: 1665, kind: 'barn' };
  assert.equal(canonicalBuildingKind(shortBarn), 'barn', 'canonicalBuildingKind never downgrades a short barn to shed');
  const hProtKinds = harmonizeSharedBuildings([shortBarn, villageBarn], {
    '1188': { ...DEFAULT_STYLE, barnDoors: 2 },
    '1665': { ...DEFAULT_STYLE },
  }, ptRoad, new Set(['1188', '1665']));
  assert.equal(hProtKinds.buildings[0].kind, 'barn', 'protected short barn keeps kind=barn');
  assert.equal(hProtKinds.buildings[1].kind, 'barn', 'protected village barn keeps kind=barn');
  const lmStyle = { ...DEFAULT_STYLE, wall: '#7f8c4a', observedStoreys: 2 };
  const hLm = harmonizeSharedBuildings([bPoint], { '1859': lmStyle }, ptRoad);
  assert.deepEqual(hLm.styles['1859'], lmStyle, 'baked landmark style stays intact');
  assert.equal(hLm.buildings[0].kind, 'barn', 'baked landmark kind stays intact');
  // Non-overlap building keeps its baked style untouched.
  const ruralStyle = { ...DEFAULT_STYLE, wall: '#914d3d' };
  assert.equal(isSharedBuildingPosition(bRuralBarn.x, bRuralBarn.y), false);
  const hRural = harmonizeSharedBuildings([bRuralBarn], { '500': ruralStyle }, ptRoad);
  assert.deepEqual(hRural.styles['500'], ruralStyle, 'non-overlap building keeps baked style');
  // Slope safety: a raised foundation must never receive a generated porch, deck, or steps (including on split-wing primaries).
  const bSlope337 = {
    ...bCanso, id: 337, x: 621147.0, y: 5057106.7, ground: 5.76, floorGround: 7.47, foundationGround: 5.0,
    axisDeg: 154, length: 15.2, width: 9.87,
  };
  const bFlat337 = { ...bSlope337, floorGround: undefined, foundationGround: undefined };
  const hFlat337 = harmonizeSharedBuildings([bFlat337], {}, ptRoad);
  assert.notEqual(hFlat337.styles['337'].entrance, 'none', 'flat fixture at 621147, 5057107 rolls a non-none entrance');
  const hSlope337 = harmonizeSharedBuildings([bSlope337], {}, ptRoad);
  assert.equal(hSlope337.styles['337'].entrance, 'none', 'raised foundation suppresses generated shared entrance');
  const bSplitSlope = { ...bSlope337, site: { ...bFlat337 } };
  const hSplitSlope = harmonizeSharedBuildings([bSplitSlope], {}, ptRoad);
  assert.equal(hSplitSlope.styles['337'].entrance, 'none', 'split-wing primary with floorGround suppresses generated shared entrance');

  // Item 4: every area whose mid box covers a hand-built site must enable that site.
  const coversPt = (mid, e, n) => e >= mid[0] && e <= mid[2] && n >= mid[1] && n <= mid[3];
  const airportCenter = [
    (AIRPORT.runway.ends[0][0] + AIRPORT.runway.ends[1][0]) * 0.5,
    (AIRPORT.runway.ends[0][1] + AIRPORT.runway.ends[1][1]) * 0.5,
  ];
  const synthHw = [
    { id: 33, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: false, pts: [[622280, 5055560], [623100, 5055680], [623624, 5056078]] },
    { id: 35, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: true, pts: [[623624, 5056078], [623711, 5056108]] },
  ];
  function checkAreaSiteCoverage(areaList) {
    for (const a of areaList) {
      if (a.id === 'fixture') continue;
      const mid = AREA_MID_BOXES[a.id];
      assert.ok(mid, `AREA_MID_BOXES missing entry for ${a.id}`);
      const wantCanal = coversPt(mid, CANAL_ROUTE.east, CANAL_ROUTE.north);
      assert.equal(a.canal, wantCanal, `AREA.canal mismatch for ${a.id}: expected ${wantCanal}`);
      assert.equal(!!CausewaySite.forArea(a.id, synthHw, [0, 0]), wantCanal, `CausewaySite mismatch for ${a.id}`);
      const wantAirport = coversPt(mid, airportCenter[0], airportCenter[1]);
      assert.equal(a.airport, wantAirport, `AREA.airport mismatch for ${a.id}: expected ${wantAirport}`);
      const wantTroy = coversPt(mid, TROY_TRAILHEAD.lotCenter[0], TROY_TRAILHEAD.lotCenter[1]);
      assert.equal(!!TroyTrailheadSite.forArea(a.id, [0, 0], mid), wantTroy, `TroyTrailheadSite mismatch for ${a.id}`);
    }
  }
  checkAreaSiteCoverage(AREAS);
  // Self-tests: dropping canal in pointtupper or airport in cansocauseway must fail.
  assert.throws(() => checkAreaSiteCoverage(AREAS.map((a) => a.id === 'pointtupper' ? { ...a, canal: false } : a)), /AREA\.canal mismatch for pointtupper/);
  assert.throws(() => checkAreaSiteCoverage(AREAS.map((a) => a.id === 'cansocauseway' ? { ...a, airport: false } : a)), /AREA\.airport mismatch for cansocauseway/);
  // Verify main.ts distance-culls canal.group and keeps canal.drivers wired alongside Point Tupper AI.
  const mainSrc = fs.readFileSync('web/src/main.ts', 'utf8');
  assert.match(mainSrc, /canal\.group\.visible\s*=\s*Math\.hypot\(camera\.position\.x\s*-\s*canal\.centre\.x/, 'main.ts distance-culls canal.group');
  assert.match(mainSrc, /if\s*\(canal\)\s*ambientTraffic\.extraOthers\s*=\s*aiDriver\.onRoad/, 'main.ts preserves canal.drivers when aiDriver is active');
  assert.match(mainSrc, /TroyTrailheadSite\.forArea\(AREA\.id,\s*manifest\.village,\s*manifest\.mid\)/, 'main.ts gates TroyTrailheadSite by manifest.mid');
}

function structuralBaseline(list, styles, pack) {
  // Apply only surveyed geometry corrections (kind, eave, ridge, storeys) while keeping gone buildings in the baseline.
  // Fixing misclassified windowless barns/sheds into houses adds real windows; styling extras still must add <= 0 tris.
  const bOut = list.map((b) => {
    const id = String(b.buildingId ?? b.id);
    const ov = pack.overrides[id];
    if (!ov || ov.gone) return b;
    const next = { ...b };
    if (ov.kind !== undefined && b.shape !== 'block') next.kind = ov.kind;
    if (ov.eave !== undefined && b.shape !== 'block' && (b.buildingId === undefined || b.buildingId === b.id)) next.eave = ov.eave;
    if (ov.ridge !== undefined && b.shape !== 'block' && (b.buildingId === undefined || b.buildingId === b.id)) next.ridge = ov.ridge;
    return next;
  });
  const sOut = { ...styles };
  for (const [id, ov] of Object.entries(pack.overrides)) {
    if (ov.gone || ov.storeys === undefined || !sOut[id]) continue;
    sOut[id] = { ...sOut[id], storeys: ov.storeys };
  }
  return { buildings: bOut, styles: sOut };
}

const styleHash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function assertSlopeSafe(areaLabel, id, ov, site, bakedStyle, rise) {
  if (rise < 0.5) return;
  const bakedEntrance = bakedStyle?.entrance ?? 'none';
  const effKind = ov.kind ?? site.kind;
  const effEntrance = ov.entrance ?? bakedEntrance;
  const bakedFront = bakedStyle?.front ?? (site.kind === 'house'
    ? { end: false, side: styleHash(Number(id) + 2) > 0.5 ? 1 : -1 }
    : undefined);
  if (ov.entrance !== undefined && ov.entrance !== 'none' && ov.entrance !== bakedEntrance) {
    assert.fail(`${areaLabel} building ${id} adds raised entrance "${ov.entrance}" on a ${rise.toFixed(2)} m slope`);
  }
  if (ov.front !== undefined) {
    if (bakedFront !== undefined) {
      assert.deepEqual(ov.front, bakedFront, `${areaLabel} building ${id} moves its baked door wall on a ${rise.toFixed(2)} m slope`);
    } else if (effEntrance !== 'none' || ov.storefront) {
      assert.fail(`${areaLabel} building ${id} sets front with raised/storefront entrance on a ${rise.toFixed(2)} m slope without baked front`);
    }
  }
  if (ov.storefront && bakedFront !== undefined && ov.front !== undefined) {
    assert.deepEqual(ov.front, bakedFront, `${areaLabel} building ${id} storefront step must stay on baked front wall on a ${rise.toFixed(2)} m slope`);
  }
  if (ov.kind !== undefined && ov.kind !== site.kind) {
    // Allow non-porched kinds (barn/shed/large) or house with explicit entrance:'none' (no floating porch/steps).
    if (effKind === 'house' && effEntrance !== 'none') {
      assert.fail(`${areaLabel} building ${id} changes kind to house with raised entrance on a ${rise.toFixed(2)} m slope`);
    }
  }
}
// Verify nested allowlists reject extra fields on bareEnd and siloPosition
assert.throws(() => validatePack({
  version: 1, area: 'test', groups: { g: { label: 'G', roads: ['Highway 19'] } },
  overrides: { '1': { group: 'g', road: 'Highway 19', at: [0, 0], bareEnd: { side: 1, wall: '#cccccc', extra: 'x' } } },
}), /unexpected key "extra"/);
assert.throws(() => validatePack({
  version: 1, area: 'test', groups: { g: { label: 'G', roads: ['Highway 19'] } },
  overrides: { '1': { group: 'g', road: 'Highway 19', at: [0, 0], silo: true, siloPosition: { u: 0, v: 0, diameter: 4, height: 8, extra: 'x' } } },
}), /unexpected key "extra"/);

// 3. Land-backed validation & triangle budget check when data/baked/terrain is present
const terrainDir = 'data/baked/terrain';
if (fs.existsSync(`${terrainDir}/manifest.json`)) {
  const read = (f) => JSON.parse(fs.readFileSync(`${terrainDir}/${f}`, 'utf8'));
  const manifest = read('manifest.json');
  const rawBuildings = read('buildings.json').buildings;
  const bakedStyles = readBuildingStyles(read('building-styles.json'));
  const roads = read('roads.json').roads;
  const roadById = new Map(roads.map((r) => [r.id, r.name || '(unnamed)']));

  const sites = buildingSites(rawBuildings);
  const siteById = new Map(sites.map((b) => [String(b.id), b]));
  const mabouSite = new MabouMainSite(manifest.village);
  const handReplaced = new Set([
    ...[...mabouSite.replaced(rawBuildings)].map(String),
    String(PorchSite.find(rawBuildings)?.id ?? ''),
    String(BlackstoneSite.find(rawBuildings)?.id ?? ''),
    ...rawBuildings.filter(isHillsideBuilding).map((b) => String(b.id)),
  ]);

  const applied = applyPropertyLooks('mabou', rawBuildings, bakedStyles);
  const overrideCount = Object.keys(mabouPack.overrides).length;
  assert.ok(applied && Object.keys(applied.styles).length + applied.goneIds.size === overrideCount, 'every override matched its anchored property');
  readBuildingStyles({ version: 1, styles: applied.styles });

  for (const [id, ov] of Object.entries(mabouPack.overrides)) {
    const site = siteById.get(id);
    assert.ok(site, `building ${id} is not a Mabou property site`);
    assert.ok(!handReplaced.has(id), `building ${id} is already hand-built and must not be overridden`);
    const dist = Math.hypot(site.x - ov.at[0], site.y - ov.at[1]);
    assert.ok(dist <= 0.5, `building ${id} anchor off by ${dist.toFixed(2)} m`);
    const actualRoad = roadById.get(site.nearRoad) ?? '(unnamed)';
    assert.equal(ov.road, actualRoad, `building ${id} road mismatch: ${ov.road} vs ${actualRoad}`);
    // Verify dormers actually render on the effective roof shape (survey roof overridden if shed/flat)
    if (ov.dormer) {
      const effShape = ov.roofShape ?? site.roof;
      assert.ok(effShape === 'gable' || effShape === 'gambrel', `building ${id} requests dormer on ${effShape} roof`);
    }
  }

  // Exact triangle budget check against the pre-property-looks main baseline (normal + wall-shadows desktop + 7 phone views)
  const MAIN_NORMAL_TRIS = 192640;
  const MAIN_DESKTOP_TRIS = 192640;
  const MAIN_PHONE_TRIS = {
    'village-start': 56258,
    'harbour-water': 49644,
    'mines-lookoff-south': 49862,
    'works-yard': 49780,
    'highway19-far-land': 58452,
    'animal-home': 49862,
    'new-player-start': 57794,
  };
  const porchBox = PorchSite.find(rawBuildings);
  const blackstoneBox = BlackstoneSite.find(rawBuildings);
  const brookVillageBoxes = BrookVillageSite.find(rawBuildings);
  const afterBuildings = mabouSite.drawn(applied.buildings.filter((b) =>
    b !== porchBox && b !== blackstoneBox && b !== brookVillageBoxes?.store && b !== brookVillageBoxes?.church && !isHillsideBuilding(b)));
  const afterStyles = { ...bakedStyles, ...applied.styles };

  const nextNormal = new Buildings(afterBuildings, manifest.village, 1.5, -0.2, afterStyles);
  assert.ok(nextNormal.triangles <= MAIN_NORMAL_TRIS,
    `normal Buildings triangles exceeded main baseline: ${nextNormal.triangles} > ${MAIN_NORMAL_TRIS}`);

  const nextDesk = new Buildings(afterBuildings, manifest.village, 1.5, -0.2, buildingAppearance('wall-shadows', false, sunDir, afterStyles));
  assert.ok(nextDesk.triangles <= MAIN_DESKTOP_TRIS,
    `desktop Buildings triangles exceeded main baseline: ${nextDesk.triangles} > ${MAIN_DESKTOP_TRIS}`);

  const nextLow = new Buildings(afterBuildings, manifest.village, 1.5, -0.2, buildingAppearance('wall-shadows', true, sunDir, afterStyles));
  const mabouCams = [
    ['village-start', 624230, 5103300],
    ['harbour-water', 619062.3, 5104643.4],
    ['mines-lookoff-south', 618976, 5109274],
    ['works-yard', 620525.2, 5099315.9],
    ['highway19-far-land', 624467.1, 5103372.3],
    ['animal-home', 619012, 5109310],
    ['new-player-start', manifest.village[0], manifest.village[1]],
  ];
  const cam = new THREE.PerspectiveCamera();
  for (const [name, east, north] of mabouCams) {
    cam.position.set(east - manifest.village[0], 10, manifest.village[1] - north);
    cam.updateMatrixWorld();
    nextLow.mesh.onBeforeRender(null, null, cam);
    const nTris = nextLow.mesh.geometry.drawRange.count / 3;
    const cap = MAIN_PHONE_TRIS[name];
    assert.ok(nTris <= cap,
      `phone ${name} Buildings triangles exceeded main baseline: ${nTris} > ${cap}`);
  }
  // Land-backed Mabou mail invariance check when gone buildings exist: same stops & order less retired, zero drift on remaining stops across normal and Christmas shifts.
  if (applied.goneIds.size > 0 && fs.existsSync(`${terrainDir}/props.json`)) {
    const mPropsRaw = read('props.json');
    const mFlat = { low: false, exag: 1, seaLevel: 0, heightAt: () => 10, surfaceAt: () => ({ level: 8 }) };
    const mRoadsNet = new Roads({ roads }, manifest.village, mFlat);
    const mRetired = goneMailboxIndices(sites, applied.goneIds, mPropsRaw.mailboxes, roads, 'mabou');
    const mpBefore = new Props(mPropsRaw, manifest.village, mFlat);
    const mpAfter = new Props(mPropsRaw, manifest.village, mFlat, undefined, [], new Map(), undefined, mRetired);
    const mrBefore = new Route(mRoadsNet, mpBefore, true, 'mabou');
    const mrAfter = new Route(mRoadsNet, mpAfter, true, 'mabou');
    for (let r = 0; r < mrBefore.runs.length; r++) {
      assert.deepEqual(
        mrAfter.runs[r].stops.map((s) => s.index),
        mrBefore.runs[r].stops.map((s) => s.index).filter((i) => !mRetired.has(i)),
        `Mabou run ${r} keeps exact stops and order less retired`,
      );
    }
    for (let day = 1; day <= 28; day++) {
      for (const christmas of [false, true]) {
        const rB = mrBefore.forDay(day), rA = mrAfter.forDay(day);
        const dB = makeDay(day, mpBefore.mail.length, { ...rB, allRural: mrBefore.rural, downCandidates: mrBefore.downCandidates }, false, [], christmas);
        const dA = makeDay(day, mpAfter.mail.length, {
          ...rA, allRural: mrAfter.rural, downCandidates: mrAfter.downCandidates,
          seedRural: rA.seedRural ?? rA.rural, seedAllRural: mrAfter.seedRural, seedDownCandidates: mrAfter.seedDownCandidates,
        }, false, [], christmas);
        for (let i = 0; i < mpBefore.mail.length; i++) {
          if (mRetired.has(i)) {
            assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [0, false, false, false]);
          } else {
            assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [dB.pieces[i], dB.stuffed[i], dB.down[i], dB.flags[i]],
              `Mabou live mailbox ${i} changed on day ${day} (christmas=${christmas})`);
          }
        }
      }
    }
    console.log(`PASS property-looks mabou mail invariance: ${applied.goneIds.size} gone buildings retired ${mRetired.size} mailboxes with zero drift on remaining stops`);
  }
  console.log(`PASS property-looks: ${overrideCount} Mabou overrides; normal tris ${nextNormal.triangles} <= ${MAIN_NORMAL_TRIS}; wall-shadows desktop ${nextDesk.triangles} <= ${MAIN_DESKTOP_TRIS}; drone roofBoxes=${applied.roofBoxes.length}; all 7 phone views <= baseline`);
  for (const m of [nextNormal, nextDesk, nextLow]) {
    m.mesh.geometry.dispose();
    m.mesh.material.dispose();
  }
} else {
  console.log(`PASS property-looks (no land data): ${Object.keys(mabouPack.overrides).length} Mabou overrides validated; ${Object.keys(pointPack.overrides).length} Point Tupper overrides validated; ${Object.keys(porthoodPack.overrides).length} Port Hood overrides validated; ${Object.keys(judiquePack.overrides).length} Judique overrides validated; ${Object.keys(glencoePack.overrides).length} Glencoe overrides validated`);
}

// 4. Point Tupper: Granville Street looks must match their anchors and must not add triangles.
const pointTerrain = 'data/baked/areas/pointtupper';
if (fs.existsSync(`${pointTerrain}/manifest.json`) && fs.existsSync(`${pointTerrain}/buildings.json`)) {
  const readPt = (f) => JSON.parse(fs.readFileSync(`${pointTerrain}/${f}`, 'utf8'));
  const pointManifest = readPt('manifest.json');
  const pointBuildings = readPt('buildings.json').buildings;
  const pointBaked = readBuildingStyles(readPt('building-styles.json'));
  const pointRoads = readPt('roads.json').roads;
  const pointRoadById = new Map(pointRoads.map((r) => [r.id, r.name || '(unnamed)']));
  const pointSites = buildingSites(pointBuildings);
  const pointSiteById = new Map(pointSites.map((b) => [String(b.id), b]));
  const handSpots = Object.values(PH_PLACES).flatMap((place) => place.replaces);
  const rises = new Map();
  if (fs.existsSync(`${pointTerrain}/building-foundations.json`)) {
    const packed = readPt('building-foundations.json');
    const bytes = Buffer.from(packed.rows, 'base64');
    let id = 0;
    for (let offset = 0; offset + 8 <= bytes.length; offset += 8) {
      id += bytes.readUInt32LE(offset);
      rises.set(id, bytes.readUInt16LE(offset + 4) / 100);
    }
  }
  const pointApplied = applyPropertyLooks('pointtupper', pointBuildings, pointBaked);
  const pointCount = Object.keys(pointPack.overrides).length;
  assert.ok(pointApplied && Object.keys(pointApplied.styles).length + pointApplied.goneIds.size === pointCount, 'every Point Tupper override matched its anchored property');
  readBuildingStyles({ version: 1, styles: pointApplied.styles });
  for (const [id, ov] of Object.entries(pointPack.overrides)) {
    const site = pointSiteById.get(id);
    assert.ok(site, `building ${id} is not a Point Tupper property site`);
    const dist = Math.hypot(site.x - ov.at[0], site.y - ov.at[1]);
    assert.ok(dist <= 0.5, `building ${id} anchor off by ${dist.toFixed(2)} m`);
    const actualRoad = pointRoadById.get(site.nearRoad) ?? '(unnamed)';
    assert.equal(ov.road, actualRoad, `building ${id} road mismatch: ${ov.road} vs ${actualRoad}`);
    assert.ok(!handSpots.some(([x, y]) => Math.hypot(site.x - x, site.y - y) < 8), `building ${id} is already hand-built`);
    // A raised floor means a new entrance, a moved door, or a porched kind change would sit above the slope.
    assertSlopeSafe('pointtupper', id, ov, site, pointBaked[id], rises.get(Number(id)) ?? 0);
    if (ov.dormer) {
      const effShape = ov.roofShape ?? site.roof;
      assert.ok(effShape === 'gable' || effShape === 'gambrel', `building ${id} requests dormer on ${effShape} roof`);
    }
  }
  const pointAfterStyles = { ...pointBaked, ...pointApplied.styles };
  const pointAfterBuildings = pointApplied.buildings;
  const ptStruct = structuralBaseline(pointBuildings, pointBaked, pointPack);
  const countMesh = (list, styles) => new Buildings(list, pointManifest.village, 1.5, -0.2, styles);
  const beforeNormal = countMesh(ptStruct.buildings, ptStruct.styles);
  const afterNormal = countMesh(pointAfterBuildings, pointAfterStyles);
  assert.ok(afterNormal.triangles <= beforeNormal.triangles,
    `Point Tupper normal triangles grew: ${afterNormal.triangles} > ${beforeNormal.triangles}`);
  const beforeDesk = countMesh(ptStruct.buildings, buildingAppearance('wall-shadows', false, sunDir, ptStruct.styles));
  const afterDesk = countMesh(pointAfterBuildings, buildingAppearance('wall-shadows', false, sunDir, pointAfterStyles));
  assert.ok(afterDesk.triangles <= beforeDesk.triangles,
    `Point Tupper desktop triangles grew: ${afterDesk.triangles} > ${beforeDesk.triangles}`);
  const beforeLow = countMesh(ptStruct.buildings, buildingAppearance('wall-shadows', true, sunDir, ptStruct.styles));
  const afterLow = countMesh(pointAfterBuildings, buildingAppearance('wall-shadows', true, sunDir, pointAfterStyles));
  // A kind change rewrites the building the mesh is built from. Counting the original list would hide that growth.
  const kindPack = {
    ...pointPack,
    overrides: { ...pointPack.overrides, '2197': { ...pointPack.overrides['2197'], kind: 'house' } },
  };
  const kindApplied = applyPropertyLookPack(kindPack, pointBuildings, pointBaked);
  const kindMesh = countMesh(kindApplied.buildings, { ...pointBaked, ...kindApplied.styles });
  assert.ok(kindMesh.triangles > afterNormal.triangles,
    `kind change on 2197 must be counted: ${kindMesh.triangles} vs ${afterNormal.triangles}`);
  kindMesh.mesh.geometry.dispose();
  kindMesh.mesh.material.dispose();
  const ptCell = 128;
  const ptCells = new Map([
    ['granville-north', [627520 - pointManifest.village[0], pointManifest.village[1] - 5053050]],
    ['granville-mid', [627980 - pointManifest.village[0], pointManifest.village[1] - 5052500]],
    ['granville-south', [628420 - pointManifest.village[0], pointManifest.village[1] - 5052050]],
  ]);
  for (const ov of Object.values(pointPack.overrides)) {
    const gx = Math.floor((ov.at[0] - pointManifest.village[0]) / ptCell);
    const gz = Math.floor((pointManifest.village[1] - ov.at[1]) / ptCell);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const key = `${gx + dx},${gz + dz}`;
        if (!ptCells.has(key)) ptCells.set(key, [(gx + dx + 0.5) * ptCell, (gz + dz + 0.5) * ptCell]);
      }
    }
  }
  const pointCam = new THREE.PerspectiveCamera();
  for (const [name, [wx, wz]] of ptCells) {
    pointCam.position.set(wx, 10, wz);
    pointCam.updateMatrixWorld();
    beforeLow.mesh.onBeforeRender(null, null, pointCam);
    const beforeTris = beforeLow.mesh.geometry.drawRange.count / 3;
    afterLow.mesh.onBeforeRender(null, null, pointCam);
    const afterTris = afterLow.mesh.geometry.drawRange.count / 3;
    assert.ok(afterTris <= beforeTris, `Point Tupper phone ${name} grew: ${afterTris} > ${beforeTris}`);
  }
  if (pointApplied.goneIds.size > 0 && fs.existsSync(`${pointTerrain}/props.json`)) {
    const ptPropsRaw = readPt('props.json');
    const ptFlat = { low: false, exag: 1, seaLevel: 0, heightAt: () => 10, surfaceAt: () => ({ level: 8 }) };
    const ptRoadsNet = new Roads({ roads: pointRoads }, pointManifest.village, ptFlat);
    const ptRetired = goneMailboxIndices(pointSites, pointApplied.goneIds, ptPropsRaw.mailboxes, pointRoads, 'pointtupper');
    // Exact Point Tupper ownership check: 2881->140, 162->143, 46->174, 1801->190, 76->310.
    assert.deepEqual([...ptRetired].sort((a, b) => a - b), [140, 143, 174, 190, 310],
      `Point Tupper retired mailboxes must match exact bake ownership [140, 143, 174, 190, 310], got [${[...ptRetired].sort((a, b) => a - b).join(', ')}]`);
    const ppBefore = new Props(ptPropsRaw, pointManifest.village, ptFlat);
    const ppAfter = new Props(ptPropsRaw, pointManifest.village, ptFlat, undefined, [], new Map(), undefined, ptRetired);
    const prBefore = new Route(ptRoadsNet, ppBefore, true, 'pointtupper');
    const prAfter = new Route(ptRoadsNet, ppAfter, true, 'pointtupper');
    for (let r = 0; r < prBefore.runs.length; r++) {
      assert.deepEqual(
        prAfter.runs[r].stops.map((s) => s.index),
        prBefore.runs[r].stops.map((s) => s.index).filter((i) => !ptRetired.has(i)),
        `Point Tupper run ${r} keeps exact stops and order less retired`,
      );
    }
    for (let day = 1; day <= 14; day++) {
      const rB = prBefore.forDay(day), rA = prAfter.forDay(day);
      const dB = makeDay(day, ppBefore.mail.length, { ...rB, allRural: prBefore.rural, downCandidates: prBefore.downCandidates });
      const dA = makeDay(day, ppAfter.mail.length, {
        ...rA, allRural: prAfter.rural, downCandidates: prAfter.downCandidates,
        seedRural: rA.seedRural ?? rA.rural, seedAllRural: prAfter.seedRural, seedDownCandidates: prAfter.seedDownCandidates,
      });
      for (let i = 0; i < ppBefore.mail.length; i++) {
        if (ptRetired.has(i)) {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [0, false, false, false]);
        } else {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [dB.pieces[i], dB.stuffed[i], dB.down[i], dB.flags[i]],
            `Point Tupper live mailbox ${i} changed on day ${day}`);
        }
      }
    }
    console.log(`PASS property-looks pointtupper mail invariance: ${pointApplied.goneIds.size} gone buildings retired ${ptRetired.size} mailboxes with zero drift on remaining stops`);
  }
  console.log(`PASS property-looks pointtupper: ${pointCount} overrides; normal ${afterNormal.triangles} <= ${beforeNormal.triangles}; desktop ${afterDesk.triangles} <= ${beforeDesk.triangles}; all ${ptCells.size} phone cells did not grow`);
  for (const mesh of [beforeNormal, afterNormal, beforeDesk, afterDesk, beforeLow, afterLow]) {
    mesh.mesh.geometry.dispose();
    mesh.mesh.material.dispose();
  }
}

// 5. Port Hood: looks must match their anchors, respect slopes and hand-built sites, and must not add triangles.
const phTerrain = 'data/baked/areas/porthood';
if (fs.existsSync(`${phTerrain}/manifest.json`) && fs.existsSync(`${phTerrain}/buildings.json`)) {
  const readPh = (f) => JSON.parse(fs.readFileSync(`${phTerrain}/${f}`, 'utf8'));
  const phManifest = readPh('manifest.json');
  const phBuildingsRaw = fs.readFileSync(`${phTerrain}/buildings.json`, 'utf8');
  const phBuildings = JSON.parse(phBuildingsRaw).buildings;
  if (fs.existsSync(`${phTerrain}/building-foundations.json`)) {
    const phFoundations = readPh('building-foundations.json');
    await applyBuildingFoundations(phBuildings, phBuildingsRaw, phFoundations);
    assert.ok(phBuildings.some((b) => b.floorGround !== undefined),
      'Port Hood building-foundations.json must match buildings.json hash and decode cleanly');
  }
  const phBaked = readBuildingStyles(readPh('building-styles.json'));
  const phRoads = readPh('roads.json').roads;
  const phRoadById = new Map(phRoads.map((r) => [r.id, r.name || '(unnamed)']));
  const phSites = buildingSites(phBuildings);
  const phSiteById = new Map(phSites.map((b) => [String(b.id), b]));
  const phRiseById = new Map();
  for (const b of phBuildings) {
    if ((b.buildingId ?? b.id) !== b.id) continue;
    phRiseById.set(String(b.id), (b.floorGround ?? b.ground) - b.ground);
  }
  const littleMabouArt = littleMabouBuildingArt(phBuildings);
  const littleMabouIds = new Set(Object.keys(littleMabouArt.styles));
  const phHandIds = new Set([String(PORT_HOOD_GAS_BUILDING), ...littleMabouIds]);
  const phHandSpots = [
    [DEPOT_FRAME.e, DEPOT_FRAME.n],
    [MARYVILLE_SHOP.e, MARYVILLE_SHOP.n],
    ...novemberFootprints.porthood.map((m) => [m.x, m.y]),
  ];
  const phBaseDrawn = littleMabouArt.buildings.filter((b) => b.id !== PORT_HOOD_GAS_BUILDING);
  const phBaseStyles = { ...phBaked, ...littleMabouArt.styles };
  const phHasSouthOverlap = phManifest.mid[1] < 5086948;
  const phActiveEntries = Object.entries(porthoodPack.overrides).filter(([, ov]) =>
    phHasSouthOverlap || !(ov.group === 'shore-road-south-overlap' && ov.at[1] < phManifest.mid[1]));
  const phApplied = applyPropertyLooks('porthood', phBaseDrawn, phBaked);
  const phCount = phActiveEntries.length;
  assert.ok(phApplied && Object.keys(phApplied.styles).length + phApplied.goneIds.size === phCount,
    `every active Port Hood override matched its anchored property (${Object.keys(phApplied?.styles ?? {}).length + (phApplied?.goneIds.size ?? 0)} vs ${phCount})`);
  readBuildingStyles({ version: 1, styles: phApplied.styles });
  for (const [id, ov] of phActiveEntries) {
    const site = phSiteById.get(id);
    assert.ok(site, `building ${id} is not a Port Hood property site`);
    const dist = Math.hypot(site.x - ov.at[0], site.y - ov.at[1]);
    assert.ok(dist <= 0.5, `building ${id} anchor off by ${dist.toFixed(2)} m`);
    const actualRoad = phRoadById.get(site.nearRoad) ?? '(unnamed)';
    assert.equal(ov.road, actualRoad, `building ${id} road mismatch: ${ov.road} vs ${actualRoad}`);
    assert.ok(!phHandIds.has(id), `building ${id} is hand-built or custom-styled in Port Hood`);
    assert.ok(!phHandSpots.some(([x, y]) => Math.hypot(site.x - x, site.y - y) < 8), `building ${id} is already hand-built`);
    assertSlopeSafe('porthood', id, ov, site, phBaked[id], phRiseById.get(id) ?? 0);
    if (ov.dormer) {
      const effShape = ov.roofShape ?? site.roof;
      assert.ok(effShape === 'gable' || effShape === 'gambrel', `building ${id} requests dormer on ${effShape} roof`);
    }
  }
  const phAfterStyles = { ...phBaked, ...phApplied.styles, ...littleMabouArt.styles };
  const phAfterBuildings = phApplied.buildings;
  const countPhMesh = (list, styles) => new Buildings(list, phManifest.village, 1.5, -0.2, styles);
  const phBeforeNormal = countPhMesh(phBaseDrawn, phBaseStyles);
  const phAfterNormal = countPhMesh(phAfterBuildings, phAfterStyles);
  assert.ok(phAfterNormal.triangles <= phBeforeNormal.triangles,
    `Port Hood normal triangles grew: ${phAfterNormal.triangles} > ${phBeforeNormal.triangles}`);
  const phBeforeDesk = countPhMesh(phBaseDrawn, buildingAppearance('wall-shadows', false, sunDir, phBaseStyles));
  const phAfterDesk = countPhMesh(phAfterBuildings, buildingAppearance('wall-shadows', false, sunDir, phAfterStyles));
  assert.ok(phAfterDesk.triangles <= phBeforeDesk.triangles,
    `Port Hood desktop triangles grew: ${phAfterDesk.triangles} > ${phBeforeDesk.triangles}`);
  const phStruct = structuralBaseline(phBaseDrawn, phBaseStyles, porthoodPack);
  const phStructNormal = countPhMesh(phStruct.buildings, phStruct.styles);
  assert.ok(phAfterNormal.triangles <= phStructNormal.triangles,
    `Port Hood styling extras grew normal triangles over structural baseline: ${phAfterNormal.triangles} > ${phStructNormal.triangles}`);
  phStructNormal.mesh.geometry.dispose();
  phStructNormal.mesh.material.dispose();
  const phBaseLow = countPhMesh(phBaseDrawn, buildingAppearance('wall-shadows', true, sunDir, phBaseStyles));
  const phBeforeLow = countPhMesh(phStruct.buildings, buildingAppearance('wall-shadows', true, sunDir, phStruct.styles));
  const phAfterLow = countPhMesh(phAfterBuildings, buildingAppearance('wall-shadows', true, sunDir, phAfterStyles));
  const phCams = [
    ['porthood-village', phManifest.village[0], phManifest.village[1]],
    ['porthood-hwy19-south', 617000, 5089500],
    ['porthood-hwy19-mid', 614200, 5094500],
    ['porthood-hwy19-north', 617500, 5097000],
  ];
  // Sweep every 128 m facade-streaming grid cell crossed by any road covered in porthood.json (exact grid traversal).
  const FACADE_CELL = 128;
  const coveredRoads = new Set(Object.values(porthoodPack.overrides).map((ov) => ov.road));
  const seenCells = new Set();
  const addCell = (cx, cz) => {
    const key = `${cx},${cz}`;
    if (seenCells.has(key)) return;
    seenCells.add(key);
    phCams.push([`cell-${key}`, phManifest.village[0] + (cx + 0.5) * FACADE_CELL, phManifest.village[1] - (cz + 0.5) * FACADE_CELL]);
  };
  for (const r of phRoads) {
    if (!coveredRoads.has(r.name || '(unnamed)')) continue;
    const pts = r.pts ?? [];
    for (let i = 0; i < pts.length; i++) {
      const x0 = (pts[i][0] - phManifest.village[0]) / FACADE_CELL;
      const z0 = (phManifest.village[1] - pts[i][1]) / FACADE_CELL;
      if (i + 1 >= pts.length) {
        addCell(Math.floor(x0), Math.floor(z0));
        continue;
      }
      const x1 = (pts[i + 1][0] - phManifest.village[0]) / FACADE_CELL;
      const z1 = (phManifest.village[1] - pts[i + 1][1]) / FACADE_CELL;
      visitCrossedGridCells(x0, z0, x1, z1, addCell);
    }
  }
  const phCam = new THREE.PerspectiveCamera();
  for (const [name, east, north] of phCams) {
    phCam.position.set(east - phManifest.village[0], 10, phManifest.village[1] - north);
    phCam.updateMatrixWorld();
    phBaseLow.mesh.onBeforeRender(null, null, phCam);
    const baseTris = phBaseLow.mesh.geometry.drawRange.count / 3;
    phBeforeLow.mesh.onBeforeRender(null, null, phCam);
    const beforeTris = phBeforeLow.mesh.geometry.drawRange.count / 3;
    phAfterLow.mesh.onBeforeRender(null, null, phCam);
    const afterTris = phAfterLow.mesh.geometry.drawRange.count / 3;
    assert.ok(afterTris <= baseTris, `Port Hood phone ${name} grew over baked baseline: ${afterTris} > ${baseTris}`);
    assert.ok(afterTris <= beforeTris, `Port Hood phone ${name} grew: ${afterTris} > ${beforeTris}`);
  }
  // Land-backed Port Hood mail invariance check when gone buildings exist: same stops & order less retired, zero drift on all other stops.
  if (phApplied.goneIds.size > 0 && fs.existsSync(`${phTerrain}/props.json`)) {
    const phPropsRaw = readPh('props.json');
    const phFlat = { low: false, exag: 1, seaLevel: 0, heightAt: () => 10, surfaceAt: () => ({ level: 8 }) };
    const phRoadsNet = new Roads({ roads: phRoads }, phManifest.village, phFlat);
    const phRetired = goneMailboxIndices(phSites, phApplied.goneIds, phPropsRaw.mailboxes, phRoads, 'porthood');
    const phpBefore = new Props(phPropsRaw, phManifest.village, phFlat);
    const phpAfter = new Props(phPropsRaw, phManifest.village, phFlat, undefined, [], new Map(), undefined, phRetired);
    const phrBefore = new Route(phRoadsNet, phpBefore, true, 'porthood');
    const phrAfter = new Route(phRoadsNet, phpAfter, true, 'porthood');
    for (let r = 0; r < phrBefore.runs.length; r++) {
      assert.deepEqual(
        phrAfter.runs[r].stops.map((s) => s.index),
        phrBefore.runs[r].stops.map((s) => s.index).filter((i) => !phRetired.has(i)),
        `Port Hood run ${r} keeps exact stops and order less retired`,
      );
    }
    for (let day = 1; day <= 28; day++) {
      const rB = phrBefore.forDay(day), rA = phrAfter.forDay(day);
      const dB = makeDay(day, phpBefore.mail.length, { ...rB, allRural: phrBefore.rural, downCandidates: phrBefore.downCandidates });
      const dA = makeDay(day, phpAfter.mail.length, {
        ...rA, allRural: phrAfter.rural, downCandidates: phrAfter.downCandidates,
        seedRural: rA.seedRural ?? rA.rural, seedAllRural: phrAfter.seedRural, seedDownCandidates: phrAfter.seedDownCandidates,
      });
      for (let i = 0; i < phpBefore.mail.length; i++) {
        if (phRetired.has(i)) {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [0, false, false, false]);
        } else {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [dB.pieces[i], dB.stuffed[i], dB.down[i], dB.flags[i]],
            `Port Hood live mailbox ${i} changed on day ${day}`);
        }
      }
    }
    console.log(`PASS property-looks porthood mail invariance: ${phApplied.goneIds.size} gone buildings retired ${phRetired.size} mailboxes with zero drift on remaining stops`);
  }
  console.log(`PASS property-looks porthood: ${phCount} overrides; normal ${phAfterNormal.triangles} <= ${phBeforeNormal.triangles}; desktop ${phAfterDesk.triangles} <= ${phBeforeDesk.triangles}; all ${phCams.length} phone cells did not grow`);
  for (const mesh of [phBeforeNormal, phAfterNormal, phBeforeDesk, phAfterDesk, phBaseLow, phBeforeLow, phAfterLow]) {
    mesh.mesh.geometry.dispose();
    mesh.mesh.material.dispose();
  }
}

// 6. Judique: Highway 19 and road looks must match their anchors, avoid hand-built sites, and must not add triangles.
const judiqueTerrain = 'data/baked/areas/judique';
if (fs.existsSync(`${judiqueTerrain}/manifest.json`) && fs.existsSync(`${judiqueTerrain}/buildings.json`)) {
  const readJ = (f) => JSON.parse(fs.readFileSync(`${judiqueTerrain}/${f}`, 'utf8'));
  const judiqueManifest = readJ('manifest.json');
  const judiqueRawText = fs.readFileSync(`${judiqueTerrain}/buildings.json`, 'utf8');
  const judiqueRaw = JSON.parse(judiqueRawText).buildings;
  const jRises = new Map();
  if (fs.existsSync(`${judiqueTerrain}/building-foundations.json`)) {
    const packed = readJ('building-foundations.json');
    await applyBuildingFoundations(judiqueRaw, judiqueRawText, packed);
    const bytes = Buffer.from(packed.rows, 'base64');
    let id = 0;
    for (let offset = 0; offset + 8 <= bytes.length; offset += 8) {
      id += bytes.readUInt32LE(offset);
      jRises.set(id, bytes.readUInt16LE(offset + 4) / 100);
    }
  }
  const judiqueBaked = readBuildingStyles(readJ('building-styles.json'));
  const judiqueRoads = readJ('roads.json').roads;
  const judiqueRoadById = new Map(judiqueRoads.map((r) => [r.id, r.name || '(unnamed)']));
  const homeSite = new HomeSite(judiqueManifest.village);
  const churchSite = new ChurchSite(judiqueManifest.village);
  const villageSite = new JudiqueVillageSite(judiqueManifest.village);
  // Mirror web/src/main.ts site filter order: Home -> Church -> JudiqueVillage -> drawnWithout(DrLane) -> Baxters Cove art.
  const judiquePlaced = villageSite.buildings(churchSite.buildings(Home.buildings(judiqueRaw, homeSite, judiqueManifest.village)));
  const judiqueDrawn = drawnWithout(judiquePlaced, DrLaneSite.find(judiquePlaced));
  const drawnIds = new Set(judiqueDrawn.map((b) => String(b.buildingId ?? b.id)));
  const coveArt = baxtersCoveBuildingArt(judiqueDrawn);
  const coveIds = new Set(Object.keys(coveArt.styles));
  const judiqueSites = buildingSites(judiqueRaw);
  const judiqueSiteById = new Map(judiqueSites.map((b) => [String(b.id), b]));
  const judiqueApplied = applyPropertyLooks('judique', coveArt.buildings, judiqueBaked);
  const judiqueCount = Object.keys(judiquePack.overrides).length;
  assert.ok(judiqueApplied && Object.keys(judiqueApplied.styles).length + judiqueApplied.goneIds.size === judiqueCount, 'every Judique override matched its anchored property');
  readBuildingStyles({ version: 1, styles: judiqueApplied.styles });
  for (const [id, ov] of Object.entries(judiquePack.overrides)) {
    const site = judiqueSiteById.get(id);
    assert.ok(site, `building ${id} is not a Judique property site`);
    assert.ok(drawnIds.has(id), `building ${id} is already hand-built and must not be overridden`);
    assert.ok(!coveIds.has(id), `building ${id} is already styled by baxtersCoveBuildingArt`);
    const dist = Math.hypot(site.x - ov.at[0], site.y - ov.at[1]);
    assert.ok(dist <= 0.5, `building ${id} anchor off by ${dist.toFixed(2)} m`);
    const actualRoad = judiqueRoadById.get(site.nearRoad) ?? '(unnamed)';
    assert.equal(ov.road, actualRoad, `building ${id} road mismatch: ${ov.road} vs ${actualRoad}`);
    assertSlopeSafe('judique', id, ov, site, judiqueBaked[id], jRises.get(Number(id)) ?? 0);
    if (ov.dormer) {
      const effShape = ov.roofShape ?? site.roof;
      assert.ok(effShape === 'gable' || effShape === 'gambrel', `building ${id} requests dormer on ${effShape} roof`);
    }
  }
  const beforeStyles = { ...judiqueBaked, ...coveArt.styles };
  const afterStyles = { ...judiqueBaked, ...judiqueApplied.styles, ...coveArt.styles };
  const jStruct = structuralBaseline(coveArt.buildings, beforeStyles, judiquePack);
  // Resolve the full property list above for mail. The generic facade batches omit hand-built fronts.
  const countJ = (list, styles) => new Buildings(villageSite.buildings(list, true), judiqueManifest.village, 1.5, -0.2, styles);
  const beforeNormal = countJ(jStruct.buildings, jStruct.styles);
  const afterNormal = countJ(judiqueApplied.buildings, afterStyles);
  assert.ok(afterNormal.triangles <= beforeNormal.triangles,
    `Judique normal triangles grew: ${afterNormal.triangles} > ${beforeNormal.triangles}`);
  assert.ok(afterNormal.triangles <= 120000,
    `Judique normal triangles exceeded area ceiling: ${afterNormal.triangles} > 120000`);
  const beforeDesk = countJ(jStruct.buildings, buildingAppearance('wall-shadows', false, sunDir, jStruct.styles));
  const afterDesk = countJ(judiqueApplied.buildings, buildingAppearance('wall-shadows', false, sunDir, afterStyles));
  assert.ok(afterDesk.triangles <= beforeDesk.triangles,
    `Judique desktop triangles grew: ${afterDesk.triangles} > ${beforeDesk.triangles}`);
  const beforeLow = countJ(jStruct.buildings, buildingAppearance('wall-shadows', true, sunDir, jStruct.styles));
  const afterLow = countJ(judiqueApplied.buildings, buildingAppearance('wall-shadows', true, sunDir, afterStyles));
  // Check every 128 m facade cell within 2 cells of every overridden building, plus the village start.
  const jCell = 128;
  const jCells = new Map([['judique-start', [0, 0]]]);
  for (const ov of Object.values(judiquePack.overrides)) {
    const gx = Math.floor((ov.at[0] - judiqueManifest.village[0]) / jCell);
    const gz = Math.floor((judiqueManifest.village[1] - ov.at[1]) / jCell);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const key = `${gx + dx},${gz + dz}`;
        if (!jCells.has(key)) jCells.set(key, [(gx + dx + 0.5) * jCell, (gz + dz + 0.5) * jCell]);
      }
    }
  }
  const jCam = new THREE.PerspectiveCamera();
  for (const [name, [wx, wz]] of jCells) {
    jCam.position.set(wx, 10, wz);
    jCam.updateMatrixWorld();
    beforeLow.mesh.onBeforeRender(null, null, jCam);
    const beforeTris = beforeLow.mesh.geometry.drawRange.count / 3;
    afterLow.mesh.onBeforeRender(null, null, jCam);
    const afterTris = afterLow.mesh.geometry.drawRange.count / 3;
    assert.ok(afterTris <= beforeTris, `Judique phone cell ${name} grew: ${afterTris} > ${beforeTris}`);
    assert.ok(afterTris <= 42000, `Judique phone cell ${name} exceeded phone cell ceiling: ${afterTris} > 42000`);
  }
  // Land-backed Judique mail invariance check when gone buildings exist: same stops & order less retired, zero drift on all other stops.
  if (judiqueApplied.goneIds.size > 0 && fs.existsSync(`${judiqueTerrain}/props.json`)) {
    const jPropsRaw = readJ('props.json');
    const jFlat = { low: false, exag: 1, seaLevel: 0, heightAt: () => 10, surfaceAt: () => ({ level: 8 }) };
    const jRoadsNet = new Roads({ roads: judiqueRoads }, judiqueManifest.village, jFlat);
    const jRetired = goneMailboxIndices(judiqueSites, judiqueApplied.goneIds, jPropsRaw.mailboxes, judiqueRoads);
    // Exact Judique ownership check: 148->119, 1052->133 (NOT 132 which belongs to live 681), 407->292.
    assert.deepEqual([...jRetired].sort((a, b) => a - b), [119, 133, 292],
      `Judique retired mailboxes must match exact bake ownership [119, 133, 292], got [${[...jRetired].sort((a, b) => a - b).join(', ')}]`);
    assert.ok(!jRetired.has(132), 'live building 681 mailbox (132) in shared frame 27 must remain active');
    const jpBefore = new Props(jPropsRaw, judiqueManifest.village, jFlat);
    const jpAfter = new Props(jPropsRaw, judiqueManifest.village, jFlat, undefined, [], new Map(), undefined, jRetired);
    const jrBefore = new Route(jRoadsNet, jpBefore, true, 'judique');
    const jrAfter = new Route(jRoadsNet, jpAfter, true, 'judique');
    for (let r = 0; r < jrBefore.runs.length; r++) {
      assert.deepEqual(
        jrAfter.runs[r].stops.map((s) => s.index),
        jrBefore.runs[r].stops.map((s) => s.index).filter((i) => !jRetired.has(i)),
        `Judique run ${r} keeps exact stops and order less retired`,
      );
    }
    for (let day = 1; day <= 28; day++) {
      const rB = jrBefore.forDay(day), rA = jrAfter.forDay(day);
      const dB = makeDay(day, jpBefore.mail.length, { ...rB, allRural: jrBefore.rural, downCandidates: jrBefore.downCandidates });
      const dA = makeDay(day, jpAfter.mail.length, {
        ...rA, allRural: jrAfter.rural, downCandidates: jrAfter.downCandidates,
        seedRural: rA.seedRural ?? rA.rural, seedAllRural: jrAfter.seedRural, seedDownCandidates: jrAfter.seedDownCandidates,
      });
      for (let i = 0; i < jpBefore.mail.length; i++) {
        if (jRetired.has(i)) {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [0, false, false, false]);
        } else {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [dB.pieces[i], dB.stuffed[i], dB.down[i], dB.flags[i]],
            `Judique live mailbox ${i} changed on day ${day}`);
        }
      }
    }
    console.log(`PASS property-looks judique mail invariance: ${judiqueApplied.goneIds.size} gone buildings retired ${jRetired.size} mailboxes with zero drift on remaining stops`);

    // Land-backed Judique Shore Road look-kind proof: building 129 (baked shed -> look house) gains lawn ruts,
    // lawn mail and a Shore Road mail stop; reverse building 91 (baked house -> look shed) loses them.
    {
      const jLookBuildings = applyPropertyLooks('judique', judiqueRaw, judiqueBaked);
      assert.ok(jLookBuildings, 'Judique property looks apply to raw buildings');
      const jLookSites = buildingSites(jLookBuildings.buildings);
      const raw129 = judiqueSites.find((b) => b.id === 129);
      const look129 = jLookSites.find((b) => b.id === 129);
      const raw91 = judiqueSites.find((b) => b.id === 91);
      const look91 = jLookSites.find((b) => b.id === 91);
      assert.equal(raw129?.kind, 'shed', 'Judique 129 baked kind is shed');
      assert.equal(look129?.kind, 'house', 'Judique 129 look kind is house');
      assert.equal(raw91?.kind, 'house', 'Judique 91 baked kind is house');
      assert.equal(look91?.kind, 'shed', 'Judique 91 look kind is shed');

      const jLawnTerrain = {
        low: false, exag: 1, seaLevel: 0,
        manifest: judiqueManifest,
        heightAt: () => 6,
        surfaceAt: () => ({ level: 8, canopy: 0, roadDist: 20, halfWidth: 3, kind: 0, deck: false, water: false, mineral: false, lotAsphalt: false }),
        paved: null,
      };
      const wx129 = look129.x - judiqueManifest.village[0], wz129 = judiqueManifest.village[1] - look129.y;
      const wx91 = look91.x - judiqueManifest.village[0], wz91 = judiqueManifest.village[1] - look91.y;
      const runRutsAt = (list, wx, wz) => {
        const hits = [];
        const r = new Ruts(jLawnTerrain, list, judiqueManifest.village, false, (id) => hits.push(id));
        for (let step = 0; step < 8; step++) {
          r.update({ x: wx + 8, z: wz - step * 1.0, y: 6, vx: 0, vz: -4, heading: 0, airborne: false, spec: { locomotion: 'wheels' } }, step);
        }
        return { count: r.count, hits };
      };
      const runMailAt = (list, wx, wz) => {
        const m = new Mail(jLawnTerrain, null, list, judiqueManifest.village, false);
        m['miss']({ x: wx + 8, y: 6, z: wz, kind: 0 });
        return { lawn: m.lawn, ditch: m.ditch };
      };
      assert.equal(runRutsAt(judiqueSites, wx129, wz129).hits.includes(129), false, 'control: baked Judique 129 gets no lawn ruts');
      assert.equal(runMailAt(judiqueSites, wx129, wz129).lawn, 0, 'control: baked Judique 129 gets no lawn mail');
      assert.equal(runRutsAt(jLookSites, wx129, wz129).hits.includes(129), true, 'Judique 129 gets lawn ruts after look kind');
      assert.equal(runMailAt(jLookSites, wx129, wz129).lawn, 1, 'Judique 129 gets lawn mail after look kind');
      assert.equal(runRutsAt(judiqueSites, wx91, wz91).hits.includes(91), true, 'control: baked Judique 91 gets lawn ruts');
      assert.equal(runRutsAt(jLookSites, wx91, wz91).hits.includes(91), false, 'demoted Judique 91 gets no lawn ruts');
      assert.equal(runMailAt([raw91], wx91, wz91).lawn, 1, 'control: baked Judique 91 gets lawn mail');
      assert.equal(runMailAt([look91], wx91, wz91).lawn, 0, 'demoted Judique 91 gets no lawn mail');

      const jRetIds = retiredMailboxBuildingIds(judiqueSites, jLookSites, jLookBuildings.goneIds, jLookBuildings.kindOverrideIds, 'judique');
      assert.ok(jRetIds.has(91), 'demoted Shore Road building 91 is retired');
      const jRetAll = goneMailboxIndices(judiqueSites, jRetIds, jPropsRaw.mailboxes, judiqueRoads, 'judique');
      const jAdded = addedLookMailboxes({
        areaId: 'judique', village: judiqueManifest.village, rawProperties: judiqueSites, activeProperties: jLookSites,
        allBuildings: jLookBuildings.buildings, kindOverrideIds: jLookBuildings.kindOverrideIds,
        existingMailboxes: jPropsRaw.mailboxes, retiredIndices: jRetAll,
        communityBoxes: jPropsRaw.communityBoxes ?? [], roads: judiqueRoads, bounds: judiqueManifest.mid,
      });
      const box129IdxOffset = jAdded.findIndex((m) => Math.hypot(m.x - look129.x, m.y - look129.y) < 45);
      assert.ok(box129IdxOffset >= 0, 'Judique 129 gains an invented mailbox on Shore Road');
      const jpFull = new Props({ ...jPropsRaw, mailboxes: [...jPropsRaw.mailboxes, ...jAdded] }, judiqueManifest.village, jFlat, undefined, [], new Map(), undefined, jRetAll);
      const jrFull = new Route(jRoadsNet, jpFull, true, 'judique');
      const stop129 = jrFull.members.get(jPropsRaw.mailboxes.length + box129IdxOffset);
      assert.equal(stop129?.hit.road.name, 'Shore Road', 'Judique 129 mailbox is a Shore Road mail stop');
      assert.ok(jrFull.forDay(1).stops.some((s) => s.index === stop129.index), 'Judique 129 mailbox is served on Run 1');
      for (const run of jrFull.runs) {
        assert.ok(run.start && run.stops.length > 0, `Judique ${run.name} keeps start and stops`);
        assert.ok(run.stops.every((s) => !jRetAll.has(s.index)), `Judique ${run.name} serves no retired stop`);
      }
      console.log(`PASS property-looks judique kind-aware mail: building 129 gets lawn ruts, lawn mail and Shore Road stop ${stop129.index}; ${jAdded.length} added, ${jRetAll.size} retired`);
    }
  }
  console.log(`PASS property-looks judique: ${judiqueCount} overrides; normal ${afterNormal.triangles} <= ${beforeNormal.triangles}; desktop ${afterDesk.triangles} <= ${beforeDesk.triangles}; all ${jCells.size} phone cells did not grow`);
  for (const mesh of [beforeNormal, afterNormal, beforeDesk, afterDesk, beforeLow, afterLow]) {
    mesh.mesh.geometry.dispose();
    mesh.mesh.material.dispose();
  }
}

// 7. Canso Causeway: Highway 19 and road looks must match their anchors, respect slopes, and must not add triangles.
const cansoTerrain = 'data/baked/areas/cansocauseway';
if (fs.existsSync(`${cansoTerrain}/manifest.json`) && fs.existsSync(`${cansoTerrain}/buildings.json`)) {
  const readC = (f) => JSON.parse(fs.readFileSync(`${cansoTerrain}/${f}`, 'utf8'));
  const cansoManifest = readC('manifest.json');
  const cansoRawText = fs.readFileSync(`${cansoTerrain}/buildings.json`, 'utf8');
  const cansoRaw = JSON.parse(cansoRawText).buildings;
  const cRises = new Map();
  if (fs.existsSync(`${cansoTerrain}/building-foundations.json`)) {
    const packed = readC('building-foundations.json');
    await applyBuildingFoundations(cansoRaw, cansoRawText, packed);
    assert.ok(cansoRaw.some((b) => b.floorGround !== undefined),
      'Canso Causeway building-foundations.json must match buildings.json hash and decode cleanly');
    const bytes = Buffer.from(packed.rows, 'base64');
    let id = 0;
    for (let offset = 0; offset + 8 <= bytes.length; offset += 8) {
      id += bytes.readUInt32LE(offset);
      cRises.set(id, bytes.readUInt16LE(offset + 4) / 100);
    }
  }
  const cansoBaked = readBuildingStyles(readC('building-styles.json'));
  const cansoRoads = readC('roads.json').roads;
  const cansoRoadById = new Map(cansoRoads.map((r) => [r.id, r.name || '(unnamed)']));
  const cansoSites = buildingSites(cansoRaw);
  const cansoSiteById = new Map(cansoSites.map((b) => [String(b.id), b]));
  const cansoApplied = applyPropertyLooks('cansocauseway', cansoRaw, cansoBaked);
  const cansoCount = Object.keys(cansoPack.overrides).length;
  assert.ok(cansoApplied && Object.keys(cansoApplied.styles).length + cansoApplied.goneIds.size === cansoCount,
    'every Canso Causeway override matched its anchored property');
  readBuildingStyles({ version: 1, styles: cansoApplied.styles });
  for (const [id, ov] of Object.entries(cansoPack.overrides)) {
    const site = cansoSiteById.get(id);
    assert.ok(site, `building ${id} is not a Canso Causeway property site`);
    const dist = Math.hypot(site.x - ov.at[0], site.y - ov.at[1]);
    assert.ok(dist <= 0.5, `building ${id} anchor off by ${dist.toFixed(2)} m`);
    const actualRoad = cansoRoadById.get(site.nearRoad) ?? '(unnamed)';
    assert.equal(ov.road, actualRoad, `building ${id} road mismatch: ${ov.road} vs ${actualRoad}`);
    assertSlopeSafe('cansocauseway', id, ov, site, cansoBaked[id], cRises.get(Number(id)) ?? 0);
    if (ov.dormer) {
      const effShape = ov.roofShape ?? site.roof;
      assert.ok(effShape === 'gable' || effShape === 'gambrel', `building ${id} requests dormer on ${effShape} roof`);
    }
  }
  const cAfterStyles = { ...cansoBaked, ...cansoApplied.styles };
  const cStruct = structuralBaseline(cansoRaw, cansoBaked, cansoPack);
  const countC = (list, styles) => new Buildings(list, cansoManifest.village, 1.5, -0.2, styles);
  const cBeforeNormal = countC(cStruct.buildings, cStruct.styles);
  const cAfterNormal = countC(cansoApplied.buildings, cAfterStyles);
  assert.ok(cAfterNormal.triangles <= cBeforeNormal.triangles,
    `Canso Causeway normal triangles grew: ${cAfterNormal.triangles} > ${cBeforeNormal.triangles}`);
  const cBeforeDesk = countC(cStruct.buildings, buildingAppearance('wall-shadows', false, sunDir, cStruct.styles));
  const cAfterDesk = countC(cansoApplied.buildings, buildingAppearance('wall-shadows', false, sunDir, cAfterStyles));
  assert.ok(cAfterDesk.triangles <= cBeforeDesk.triangles,
    `Canso Causeway desktop triangles grew: ${cAfterDesk.triangles} > ${cBeforeDesk.triangles}`);
  const cBeforeLow = countC(cStruct.buildings, buildingAppearance('wall-shadows', true, sunDir, cStruct.styles));
  const cAfterLow = countC(cansoApplied.buildings, buildingAppearance('wall-shadows', true, sunDir, cAfterStyles));
  const cCell = 128;
  const cCells = new Map([['cansocauseway-start', [0, 0]]]);
  for (const ov of Object.values(cansoPack.overrides)) {
    const gx = Math.floor((ov.at[0] - cansoManifest.village[0]) / cCell);
    const gz = Math.floor((cansoManifest.village[1] - ov.at[1]) / cCell);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const key = `${gx + dx},${gz + dz}`;
        if (!cCells.has(key)) cCells.set(key, [(gx + dx + 0.5) * cCell, (gz + dz + 0.5) * cCell]);
      }
    }
  }
  const cCam = new THREE.PerspectiveCamera();
  for (const [name, [wx, wz]] of cCells) {
    cCam.position.set(wx, 10, wz);
    cCam.updateMatrixWorld();
    cBeforeLow.mesh.onBeforeRender(null, null, cCam);
    const beforeTris = cBeforeLow.mesh.geometry.drawRange.count / 3;
    cAfterLow.mesh.onBeforeRender(null, null, cCam);
    const afterTris = cAfterLow.mesh.geometry.drawRange.count / 3;
    assert.ok(afterTris <= beforeTris, `Canso Causeway phone cell ${name} grew: ${afterTris} > ${beforeTris}`);
  }
  if (cansoApplied.goneIds.size > 0 && fs.existsSync(`${cansoTerrain}/props.json`)) {
    const cPropsRaw = readC('props.json');
    const cFlat = { low: false, exag: 1, seaLevel: 0, heightAt: () => 10, surfaceAt: () => ({ level: 8 }) };
    const cRoadsNet = new Roads({ roads: cansoRoads }, cansoManifest.village, cFlat);
    const cRetired = goneMailboxIndices(cansoSites, cansoApplied.goneIds, cPropsRaw.mailboxes, cansoRoads, 'cansocauseway');
    // Exact Canso Causeway ownership check: 12->102, 304->118, 1159->218, 1203->285, 1177->323, 1182->324, 19->356, 253->401.
    assert.deepEqual([...cRetired].sort((a, b) => a - b), [102, 118, 218, 285, 323, 324, 356, 401],
      `Canso Causeway retired mailboxes must match exact bake ownership [102, 118, 218, 285, 323, 324, 356, 401], got [${[...cRetired].sort((a, b) => a - b).join(', ')}]`);
    const cpBefore = new Props(cPropsRaw, cansoManifest.village, cFlat);
    const cpAfter = new Props(cPropsRaw, cansoManifest.village, cFlat, undefined, [], new Map(), undefined, cRetired);
    const crBefore = new Route(cRoadsNet, cpBefore, true, 'cansocauseway');
    const crAfter = new Route(cRoadsNet, cpAfter, true, 'cansocauseway');
    for (let r = 0; r < crBefore.runs.length; r++) {
      assert.deepEqual(
        crAfter.runs[r].stops.map((s) => s.index),
        crBefore.runs[r].stops.map((s) => s.index).filter((i) => !cRetired.has(i)),
        `Canso Causeway run ${r} keeps exact stops and order less retired`,
      );
    }
    for (let day = 1; day <= 14; day++) {
      const rB = crBefore.forDay(day), rA = crAfter.forDay(day);
      const dB = makeDay(day, cpBefore.mail.length, { ...rB, allRural: crBefore.rural, downCandidates: crBefore.downCandidates });
      const dA = makeDay(day, cpAfter.mail.length, {
        ...rA, allRural: crAfter.rural, downCandidates: crAfter.downCandidates,
        seedRural: rA.seedRural ?? rA.rural, seedAllRural: crAfter.seedRural, seedDownCandidates: crAfter.seedDownCandidates,
      });
      for (let i = 0; i < cpBefore.mail.length; i++) {
        if (cRetired.has(i)) {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [0, false, false, false]);
        } else {
          assert.deepEqual([dA.pieces[i], dA.stuffed[i], dA.down[i], dA.flags[i]], [dB.pieces[i], dB.stuffed[i], dB.down[i], dB.flags[i]],
            `Canso Causeway live mailbox ${i} changed on day ${day}`);
        }
      }
    }
    console.log(`PASS property-looks cansocauseway mail invariance: ${cansoApplied.goneIds.size} gone buildings retired ${cRetired.size} mailboxes with zero drift on remaining stops`);
  }
  console.log(`PASS property-looks cansocauseway: ${cansoCount} overrides; normal ${cAfterNormal.triangles} <= ${cBeforeNormal.triangles}; desktop ${cAfterDesk.triangles} <= ${cBeforeDesk.triangles}; all ${cCells.size} phone cells did not grow`);
  for (const mesh of [cBeforeNormal, cAfterNormal, cBeforeDesk, cAfterDesk, cBeforeLow, cAfterLow]) {
    mesh.mesh.geometry.dispose();
    mesh.mesh.material.dispose();
  }
}

// 8. West Bay: shared-building overrides must match their anchors and must not add triangles.
const wbTerrain = 'data/baked/areas/westbay';
if (fs.existsSync(`${wbTerrain}/manifest.json`) && fs.existsSync(`${wbTerrain}/buildings.json`)) {
  const readW = (f) => JSON.parse(fs.readFileSync(`${wbTerrain}/${f}`, 'utf8'));
  const wbManifest = readW('manifest.json');
  const wbRaw = readW('buildings.json').buildings;
  const wbBaked = readBuildingStyles(readW('building-styles.json'));
  const wbRoads = readW('roads.json').roads;
  const wbRoadById = new Map(wbRoads.map((r) => [r.id, r.name || '(unnamed)']));
  const wbSites = buildingSites(wbRaw);
  const wbSiteById = new Map(wbSites.map((b) => [String(b.id), b]));
  const wbApplied = applyPropertyLooks('westbay', wbRaw, wbBaked);
  const wbCount = Object.keys(westbayPack.overrides).length;
  assert.ok(wbApplied && Object.keys(wbApplied.styles).length + wbApplied.goneIds.size === wbCount, 'every West Bay override matched its anchored property');
  readBuildingStyles({ version: 1, styles: wbApplied.styles });
  for (const [id, ov] of Object.entries(westbayPack.overrides)) {
    const site = wbSiteById.get(id);
    assert.ok(site, `building ${id} is not a West Bay property site`);
    const dist = Math.hypot(site.x - ov.at[0], site.y - ov.at[1]);
    assert.ok(dist <= 0.5, `building ${id} anchor off by ${dist.toFixed(2)} m`);
    const actualRoad = wbRoadById.get(site.nearRoad) ?? '(unnamed)';
    assert.equal(ov.road, actualRoad, `building ${id} road mismatch: ${ov.road} vs ${actualRoad}`);
  }
  const wbAfterStyles = { ...wbBaked, ...wbApplied.styles };
  const countW = (list, styles) => new Buildings(list, wbManifest.village, 1.5, -0.2, styles);
  const wbBefore = countW(wbRaw, wbBaked);
  const wbAfter = countW(wbApplied.buildings, wbAfterStyles);
  // Building 412 had no baked style in westbay/building-styles.json while its Point Tupper twin 3586 did;
  // applying the shared large-building style adds only its 52 window/door triangles.
  assert.ok(wbAfter.triangles <= wbBefore.triangles + 60, `West Bay normal triangles grew too much: ${wbAfter.triangles} > ${wbBefore.triangles} + 60`);
  console.log(`PASS property-looks westbay: ${wbCount} overrides; normal ${wbAfter.triangles} <= ${wbBefore.triangles + 60}`);
  for (const mesh of [wbBefore, wbAfter]) {
    mesh.mesh.geometry.dispose();
    mesh.mesh.material.dispose();
  }
}

// 8b. Glencoe: overrides must match their anchors, roads, slopes and desktop/phone triangle budgets.
const glTerrain = 'data/baked/areas/glencoe';
if (fs.existsSync(`${glTerrain}/manifest.json`) && fs.existsSync(`${glTerrain}/buildings.json`)) {
  const readGl = (f) => JSON.parse(fs.readFileSync(`${glTerrain}/${f}`, 'utf8'));
  const glManifest = readGl('manifest.json');
  const glRaw = readGl('buildings.json').buildings;
  const glBaked = readBuildingStyles(readGl('building-styles.json'));
  const glRoads = readGl('roads.json').roads;
  const glRoadById = new Map(glRoads.map((r) => [r.id, r.name || '(unnamed)']));
  const glSites = buildingSites(glRaw);
  const glSiteById = new Map(glSites.map((b) => [String(b.id), b]));
  const glRises = new Map();
  if (fs.existsSync(`${glTerrain}/building-foundations.json`)) {
    const packed = readGl('building-foundations.json');
    const bytes = Buffer.from(packed.rows, 'base64');
    let id = 0;
    for (let offset = 0; offset + 8 <= bytes.length; offset += 8) {
      id += bytes.readUInt32LE(offset);
      glRises.set(id, bytes.readUInt16LE(offset + 4) / 100);
    }
  }
  const validateGlencoeLand = (pack) => {
    const applied = applyPropertyLookPack(pack, glRaw, glBaked);
    const count = Object.keys(pack.overrides).length;
    assert.ok(applied && Object.keys(applied.styles).length + applied.goneIds.size === count,
      'every Glencoe override matched its anchored property');
    readBuildingStyles({ version: 1, styles: applied.styles });
    for (const [id, ov] of Object.entries(pack.overrides)) {
      const site = glSiteById.get(id);
      assert.ok(site, `building ${id} is not a Glencoe property site`);
      const dist = Math.hypot(site.x - ov.at[0], site.y - ov.at[1]);
      assert.ok(dist <= 0.5, `building ${id} anchor off by ${dist.toFixed(2)} m`);
      const actualRoad = glRoadById.get(site.nearRoad) ?? '(unnamed)';
      assert.equal(ov.road, actualRoad, `building ${id} road mismatch: ${ov.road} vs ${actualRoad}`);
      assertSlopeSafe('glencoe', id, ov, site, glBaked[id], glRises.get(Number(id)) ?? 0);
      if (ov.dormer) {
        const effShape = ov.roofShape ?? site.roof;
        assert.ok(effShape === 'gable' || effShape === 'gambrel', `building ${id} requests dormer on ${effShape} roof`);
      }
    }
    return applied;
  };
  const glApplied = validateGlencoeLand(glencoePack);
  const glCount = Object.keys(glencoePack.overrides).length;
  // Regression check: moving a Glencoe override anchor by 1000 m must be rejected.
  const firstGlId = Object.keys(glencoePack.overrides)[0];
  if (firstGlId) {
    const firstOv = glencoePack.overrides[firstGlId];
    const drifted = {
      ...glencoePack,
      overrides: {
        ...glencoePack.overrides,
        [firstGlId]: { ...firstOv, at: [firstOv.at[0] + 1000, firstOv.at[1]] },
      },
    };
    assert.throws(() => validateGlencoeLand(drifted), /matched its anchored property|anchor off/);
  }
  const glAfterStyles = { ...glBaked, ...glApplied.styles };
  const glStruct = structuralBaseline(glRaw, glBaked, glencoePack);
  const countGl = (list, styles) => new Buildings(list, glManifest.village, 1.5, -0.2, styles);
  const glBeforeNormal = countGl(glStruct.buildings, glStruct.styles);
  const glAfterNormal = countGl(glApplied.buildings, glAfterStyles);
  assert.ok(glAfterNormal.triangles <= glBeforeNormal.triangles,
    `Glencoe normal triangles grew: ${glAfterNormal.triangles} > ${glBeforeNormal.triangles}`);
  const glBeforeDesk = countGl(glStruct.buildings, buildingAppearance('wall-shadows', false, sunDir, glStruct.styles));
  const glAfterDesk = countGl(glApplied.buildings, buildingAppearance('wall-shadows', false, sunDir, glAfterStyles));
  assert.ok(glAfterDesk.triangles <= glBeforeDesk.triangles,
    `Glencoe desktop triangles grew: ${glAfterDesk.triangles} > ${glBeforeDesk.triangles}`);
  const glBeforeLow = countGl(glStruct.buildings, buildingAppearance('wall-shadows', true, sunDir, glStruct.styles));
  const glAfterLow = countGl(glApplied.buildings, buildingAppearance('wall-shadows', true, sunDir, glAfterStyles));
  const glCell = 128;
  const glCells = new Map();
  for (const ov of Object.values(glencoePack.overrides)) {
    const gx = Math.floor((ov.at[0] - glManifest.village[0]) / glCell);
    const gz = Math.floor((glManifest.village[1] - ov.at[1]) / glCell);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const key = `${gx + dx},${gz + dz}`;
        if (!glCells.has(key)) glCells.set(key, [(gx + dx + 0.5) * glCell, (gz + dz + 0.5) * glCell]);
      }
    }
  }
  const glCam = new THREE.PerspectiveCamera();
  for (const [name, [wx, wz]] of glCells) {
    glCam.position.set(wx, 10, wz);
    glCam.updateMatrixWorld();
    glBeforeLow.mesh.onBeforeRender(null, null, glCam);
    const beforeTris = glBeforeLow.mesh.geometry.drawRange.count / 3;
    glAfterLow.mesh.onBeforeRender(null, null, glCam);
    const afterTris = glAfterLow.mesh.geometry.drawRange.count / 3;
    assert.ok(afterTris <= beforeTris, `Glencoe phone ${name} grew: ${afterTris} > ${beforeTris}`);
  }
  console.log(`PASS property-looks glencoe: ${glCount} overrides; normal ${glAfterNormal.triangles} <= ${glBeforeNormal.triangles}; desktop ${glAfterDesk.triangles} <= ${glBeforeDesk.triangles}; all ${glCells.size} phone cells did not grow`);
  for (const mesh of [glBeforeNormal, glAfterNormal, glBeforeDesk, glAfterDesk, glBeforeLow, glAfterLow]) {
    mesh.mesh.geometry.dispose();
    mesh.mesh.material.dispose();
  }
}

// 9. Cross-area land-backed parity: whenever two areas draw the same real building (within 1.0 m),
// both overridden and un-overridden buildings must produce the exact same effective style and kind.
// (Per-area foundation floorGround stays bound to each area's local terrain mesh and building-foundations.json.)
{
  const EXPECTED_UNOVERRIDDEN_MIN = {
    'mabou:porthood': 78,
    'cansocauseway:judique': 20,
    'judique:westbay': 125,
    // A Reeves Street outbuilding now has an observed look in both packs.
    // Keep every one of the 597 paired sites under test.
    'cansocauseway:pointtupper': 597 - EXPECTED_SHARED_MIN['cansocauseway:pointtupper'],
    'pointtupper:westbay': 94,
  };
  const areaDirs = [
    ['mabou', 'data/baked/terrain'],
    ['porthood', 'data/baked/areas/porthood'],
    ['judique', 'data/baked/areas/judique'],
    ['cansocauseway', 'data/baked/areas/cansocauseway'],
    ['pointtupper', 'data/baked/areas/pointtupper'],
    ['westbay', 'data/baked/areas/westbay'],
  ];
  const loaded = [];
  for (const [area, dir] of areaDirs) {
    if (!fs.existsSync(`${dir}/buildings.json`) || !fs.existsSync(`${dir}/building-styles.json`)) continue;
    const rawText = fs.readFileSync(`${dir}/buildings.json`, 'utf8');
    const raw = JSON.parse(rawText).buildings;
    if (fs.existsSync(`${dir}/building-foundations.json`)) {
      await applyBuildingFoundations(raw, rawText, JSON.parse(fs.readFileSync(`${dir}/building-foundations.json`, 'utf8')));
    }
    const roads = JSON.parse(fs.readFileSync(`${dir}/roads.json`, 'utf8')).roads;
    const baked = readBuildingStyles(JSON.parse(fs.readFileSync(`${dir}/building-styles.json`, 'utf8')));
    const applied = applyPropertyLooks(area, raw, baked);
    const pack = areaPropertyLooks(area);
    const mergedStyles = { ...baked, ...(applied?.styles ?? {}) };
    const protectedIds = new Set(Object.keys(applied?.styles ?? {}));
    const harmonized = harmonizeSharedBuildings(applied?.buildings ?? raw, mergedStyles, roads, protectedIds);
    const primById = new Map();
    for (const b of harmonized.buildings) {
      if (b.shape === 'tank' || (b.buildingId ?? b.id) !== b.id) continue;
      primById.set(String(b.id), b);
    }
    // Final harmonized slope safety with foundations applied: no un-overridden shared building on a >= 0.5 m
    // raised foundation may carry a generated porch, deck, or steps.
    for (const [id, b] of primById) {
      if (protectedIds.has(id)) continue;
      const site = b.site ?? b;
      if (!isSharedBuildingPosition(site.x, site.y)) continue;
      const rise = (b.floorGround ?? site.floorGround ?? b.ground) - b.ground;
      if (rise < 0.5) continue;
      const st = harmonized.styles[id];
      const existing = baked[id];
      if (existing && (existing.observedStoreys !== undefined || existing.silo)) continue;
      assert.equal(st?.entrance ?? 'none', 'none',
        `harmonized shared building ${area}:${id} has entrance "${st?.entrance}" on a ${rise.toFixed(2)} m raised foundation`);
    }
    const manifest = JSON.parse(fs.readFileSync(`${dir}/manifest.json`, 'utf8'));
    const [VE, VN] = manifest.village;
    const propsData = fs.existsSync(`${dir}/props.json`) ? JSON.parse(fs.readFileSync(`${dir}/props.json`, 'utf8')) : null;
    const effKind = new Map();
    for (const [id, b] of primById) effKind.set(Number(id), b.kind);
    const sites = buildingSites(raw);
    const goneIds = applied?.goneIds ?? new Set();
    const activeSites = filterGoneBuildings(sites, goneIds);
    const activeRaw = filterGoneBuildings(raw, goneIds);
    const kindOverrideIds = applied?.kindOverrideIds ?? new Set();
    const activeLookSites = buildingSites(applied ? applied.buildings : activeRaw);
    const retiredAllIds = retiredMailboxBuildingIds(sites, activeLookSites, goneIds, kindOverrideIds, area);
    const retiredBoxes = propsData && retiredAllIds.size
      ? goneMailboxIndices(sites, retiredAllIds, propsData.mailboxes, roads, area)
      : new Set();
    const addedBoxes = propsData && applied
      ? addedLookMailboxes({
        areaId: area, village: manifest.village, rawProperties: sites, activeProperties: activeLookSites,
        allBuildings: applied.buildings, kindOverrideIds, existingMailboxes: propsData.mailboxes,
        retiredIndices: retiredBoxes, communityBoxes: propsData.communityBoxes ?? [],
        roads, bounds: manifest.mid,
      })
      : [];
    if (manifest.mid) {
      const [xmin, ymin, xmax, ymax] = manifest.mid;
      for (const m of addedBoxes) {
        assert.ok(m.x >= xmin && m.x <= xmax && m.y >= ymin && m.y <= ymax,
          `added look mailbox in ${area} at [${m.x}, ${m.y}] must stay inside mid bounds`);
      }
    }
    const lotProps = chooseLotProps({
      houses: activeSites.filter((b) => (effKind.get(b.id) ?? b.kind) === 'house').map((b) => ({
        id: b.buildingId ?? b.id,
        ...(isSharedBuildingPosition(b.x, b.y) ? { seedId: buildingAnchorSeed(b.x, b.y, 73) } : {}),
        x: b.x - VE, z: VN - b.y, axis: b.axisDeg * Math.PI / 180,
        length: b.length, width: b.width,
        footprint: b.footprint.map(([e, n]) => [e - VE, VN - n]),
      })),
      buildings: activeRaw.map((b) => ({
        id: b.buildingId ?? b.id,
        footprint: b.footprint.map(([e, n]) => [e - VE, VN - n]),
      })),
      roads: roads.map((r) => ({ kind: r.kind, halfWidth: r.halfWidth, pts: r.pts.map(([e, n]) => [e - VE, VN - n]) })),
      obstacles: propsData
        ? [...propsData.poles, ...propsData.mailboxes.filter((_, idx) => !retiredBoxes.has(idx)), ...propsData.communityBoxes].map((p) => [p.x - VE, VN - p.y])
        : [],
      excluded: [],
    });
    const lotByHouse = new Map();
    for (const p of lotProps) {
      const rec = { kind: p.kind, e: VE + p.x, n: VN - p.z, heading: p.heading, tone: p.tone };
      const arr = lotByHouse.get(String(p.house));
      if (arr) arr.push(rec); else lotByHouse.set(String(p.house), [rec]);
    }
    loaded.push({ area, mid: manifest.mid, sites, primById, styles: harmonized.styles, overrides: pack?.overrides ?? {}, goneIds, lotByHouse, addedBoxes });
  }
  const linearColor = (hex) => {
    const c = new THREE.Color(hex);
    return [Math.round(c.r * 1e4) / 1e4, Math.round(c.g * 1e4) / 1e4, Math.round(c.b * 1e4) / 1e4];
  };
  const effectiveLook = (entry, id) => {
    const b = entry.primById.get(id);
    const site = b.site ?? b;
    const s = entry.styles[id] ?? DEFAULT_STYLE;
    const clean = { ...s };
    delete clean.wallName;
    delete clean.roofName;
    delete clean.matchedHouse;
    const numId = Number(id);
    const resolvedFront = s.front ?? (
      b.kind === 'house' ? { end: false, side: styleHash(numId + 2) > 0.5 ? 1 : -1 }
      : b.kind === 'barn' ? { end: true, side: 1 }
      : b.kind === 'large' ? null
      : { end: true, side: styleHash(numId + 1) > 0.5 ? 1 : -1 }
    );
    const resolvedDoorRgb = s.door ? linearColor(s.door) : (
      b.kind === 'house' ? (styleHash(numId + 3) > 0.5 ? [0.17, 0.22, 0.20] : [0.29, 0.12, 0.09]) : null
    );
    return {
      ...clean,
      front: resolvedFront,
      door: resolvedDoorRgb,
      _sidingSide: s.front?.side ?? 1,
      _kind: b.kind,
      _roofShape: s.roofShape ?? b.roof,
      _eave: b.eave,
      _ridge: b.ridge,
    };
  };
  const assertSharedLotPropPose = (A, B, sa, sb, pa, pb) => {
    const idA = String(sa.id), idB = String(sb.id);
    const dPos = Math.hypot(pa.e - pb.e, pa.n - pb.n);
    const dHead = Math.abs(Math.atan2(Math.sin(pa.heading - pb.heading), Math.cos(pa.heading - pb.heading)));
    if (dPos <= 0.15 && dHead <= 0.02) return;
    // Scoped exception for Troy Drive shared house cansocauseway:795 <-> pointtupper:3702, where the two
    // baked area surveys disagree on an adjacent building within 35 m (cansocauseway:793 vs pointtupper:3700).
    // Both poses must still lie on the house's own lot (<= 20 m from house centre) and within 22 m of each other.
    const isTroySurveySeam = (A.area === 'cansocauseway' && B.area === 'pointtupper' && idA === '795' && idB === '3702')
      || (A.area === 'pointtupper' && B.area === 'cansocauseway' && idA === '3702' && idB === '795');
    if (isTroySurveySeam) {
      const nearA = A.sites.filter((s) => !A.goneIds.has(s.id) && Math.hypot(s.x - sa.x, s.y - sa.y) <= 35);
      const nearB = B.sites.filter((s) => !B.goneIds.has(s.id) && Math.hypot(s.x - sb.x, s.y - sb.y) <= 35);
      const neighbourDisagrees = nearA.some((na) => !nearB.some((nb) => Math.hypot(na.x - nb.x, na.y - nb.y) <= 1.0))
        || nearB.some((nb) => !nearA.some((na) => Math.hypot(na.x - nb.x, na.y - nb.y) <= 1.0));
      const distA = Math.hypot(pa.e - sa.x, pa.n - sa.y);
      const distB = Math.hypot(pb.e - sb.x, pb.n - sb.y);
      assert.ok(neighbourDisagrees && distA <= 20 && distB <= 20 && dPos <= 22 && Number.isFinite(dHead),
        `shared lot prop pose out of bounds for ${A.area}:${idA} <-> ${B.area}:${idB}: distA=${distA.toFixed(2)} m, distB=${distB.toFixed(2)} m, dPos=${dPos.toFixed(3)} m`);
      return;
    }
    assert.fail(`shared lot prop pose mismatch for ${A.area}:${idA} <-> ${B.area}:${idB}: dPos=${dPos.toFixed(3)} m, dHead=${dHead.toFixed(3)} rad`);
  };
  let checkedOverridden = 0;
  let checkedUnoverridden = 0;
  for (let i = 0; i < loaded.length; i++) {
    for (let j = i + 1; j < loaded.length; j++) {
      const A = loaded[i], B = loaded[j];
      const grid = new Map();
      for (const s of B.sites) {
        const key = `${Math.floor(s.x / 10)},${Math.floor(s.y / 10)}`;
        const bucket = grid.get(key);
        if (bucket) bucket.push(s);
        else grid.set(key, [s]);
      }
      let pairOverridden = 0;
      let pairUnoverridden = 0;
      for (const sa of A.sites) {
        const gx = Math.floor(sa.x / 10), gy = Math.floor(sa.y / 10);
        let best = null, bestD = 1.0;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            for (const sb of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
              const d = Math.hypot(sa.x - sb.x, sa.y - sb.y);
              if (d <= bestD) { bestD = d; best = sb; }
            }
          }
        }
        if (!best) continue;
        const idA = String(sa.id), idB = String(best.id);
        const hasA = idA in A.overrides, hasB = idB in B.overrides;
        if (hasA || hasB) {
          assert.ok(hasA && hasB,
            `shared building at [${sa.x.toFixed(1)}, ${sa.y.toFixed(1)}] overridden in ${hasA ? A.area : B.area} (${hasA ? idA : idB}) but missing in ${hasA ? B.area : A.area} (${hasA ? idB : idA})`);
          pairOverridden++;
          checkedOverridden++;
        } else {
          pairUnoverridden++;
          checkedUnoverridden++;
        }
        const goneA = A.goneIds.has(sa.id), goneB = B.goneIds.has(best.id);
        if (goneA || goneB) {
          assert.ok(goneA && goneB, `gone mismatch for shared building ${A.area}:${idA} <-> ${B.area}:${idB}`);
          assert.equal(A.primById.get(idA), undefined, `gone building ${A.area}:${idA} must not remain in primById`);
          assert.equal(B.primById.get(idB), undefined, `gone building ${B.area}:${idB} must not remain in primById`);
          assert.equal((A.lotByHouse.get(idA) ?? []).length, 0, `gone building ${A.area}:${idA} must have no lot props`);
          assert.equal((B.lotByHouse.get(idB) ?? []).length, 0, `gone building ${B.area}:${idB} must have no lot props`);
          continue;
        }
        assert.deepEqual(effectiveLook(A, idA), effectiveLook(B, idB),
          `effective look mismatch for shared building ${A.area}:${idA} <-> ${B.area}:${idB}`);
        const lpA = A.lotByHouse.get(idA) ?? [];
        const lpB = B.lotByHouse.get(idB) ?? [];
        assert.equal(lpA.length, lpB.length,
          `shared lot prop count mismatch for ${A.area}:${idA} (${lpA.length}) <-> ${B.area}:${idB} (${lpB.length})`);
        for (let k = 0; k < lpA.length; k++) {
          assert.equal(lpA[k].kind, lpB[k].kind, `shared lot prop kind mismatch for ${A.area}:${idA} <-> ${B.area}:${idB}`);
          assert.ok(Math.abs(lpA[k].tone - lpB[k].tone) < 1e-6, `shared lot prop tone mismatch for ${A.area}:${idA} <-> ${B.area}:${idB}`);
          assertSharedLotPropPose(A, B, sa, best, lpA[k], lpB[k]);
        }
      }
      const pk = pairKey(A.area, B.area);
      const areasOverlap = Math.max(A.mid[0], B.mid[0]) < Math.min(A.mid[2], B.mid[2])
        && Math.max(A.mid[1], B.mid[1]) < Math.min(A.mid[3], B.mid[3]);
      if (pk in EXPECTED_SHARED_MIN && (pk !== 'judique:porthood' || areasOverlap)) {
        assert.ok(pairOverridden >= EXPECTED_SHARED_MIN[pk],
          `land-backed shared pair count dropped for ${pk}: ${pairOverridden} < ${EXPECTED_SHARED_MIN[pk]}`);
      }
      if (pk === 'judique:porthood' && areasOverlap) {
        assert.ok(pairUnoverridden >= 84,
          `land-backed un-overridden shared pair count dropped for ${pk}: ${pairUnoverridden} < 84`);
      }
      if (pk in EXPECTED_UNOVERRIDDEN_MIN) {
        assert.ok(pairUnoverridden >= EXPECTED_UNOVERRIDDEN_MIN[pk],
          `land-backed un-overridden shared pair count dropped for ${pk}: ${pairUnoverridden} < ${EXPECTED_UNOVERRIDDEN_MIN[pk]}`);
      }
    }
  }
  if (loaded.length >= 2) {
    if (loaded.length === areaDirs.length) {
      assert.ok(checkedUnoverridden >= 750, `expected >= 750 un-overridden shared buildings checked, got ${checkedUnoverridden}`);
    }
    // Verify Mabou's explicit kind:'barn' overrides (1370 short barn, 1665 village barn) are preserved after harmonizeSharedBuildings.
    const mb = loaded.find((x) => x.area === 'mabou');
    if (mb) {
      for (const bid of ['1370', '1665']) {
        assert.equal(mb.primById.get(bid)?.kind, 'barn', `Mabou building ${bid} must keep its overridden kind=barn`);
      }
    }
    // Verify shared added mailboxes match style/tilt/parcelBox across overlapping areas (including Mabou <-> Port Hood).
    const ph = loaded.find((x) => x.area === 'porthood');
    if (mb && ph && mb.mid && ph.mid) {
      const ox0 = Math.max(mb.mid[0], ph.mid[0]), oy0 = Math.max(mb.mid[1], ph.mid[1]);
      const ox1 = Math.min(mb.mid[2], ph.mid[2]), oy1 = Math.min(mb.mid[3], ph.mid[3]);
      const inOv = (m) => m.x >= ox0 && m.x <= ox1 && m.y >= oy0 && m.y <= oy1;
      const mbOv = mb.addedBoxes.filter(inOv);
      const phOv = ph.addedBoxes.filter(inOv);
      assert.ok(mbOv.length >= 20 && mbOv.length === phOv.length,
        `Mabou/Port Hood overlap added mailbox count mismatch: mabou=${mbOv.length}, porthood=${phOv.length}`);
      for (const ma of mbOv) {
        const match = phOv.find((mp) => Math.hypot(ma.x - mp.x, ma.y - mp.y) < 10);
        assert.ok(match, `Mabou overlap mailbox at [${ma.x}, ${ma.y}] missing in Port Hood`);
        assert.deepEqual(
          { style: ma.style, tilt: ma.tilt, parcelBox: ma.parcelBox },
          { style: match.style, tilt: match.tilt, parcelBox: match.parcelBox },
          `Mabou/Port Hood overlap mailbox signature mismatch at [${ma.x}, ${ma.y}]`,
        );
      }
    }
    // Land-backed mutation self-tests: catch override drift, un-overridden style drift, kind drift, and West Bay seam drift.
    const cc = loaded.find((x) => x.area === 'cansocauseway');
    const pt = loaded.find((x) => x.area === 'pointtupper');
    const wb = loaded.find((x) => x.area === 'westbay');
    if (cc && pt) {
      assert.deepEqual(effectiveLook(cc, '114'), effectiveLook(pt, '503'), 'Port Hastings shop 114/503 effective looks must match');
      const mutatedPt = { ...pt, styles: { ...pt.styles, '503': { ...pt.styles['503'], entrance: 'deck' } } };
      assert.throws(() => assert.deepEqual(effectiveLook(cc, '114'), effectiveLook(mutatedPt, '503')));
      assert.deepEqual(effectiveLook(cc, '362'), effectiveLook(pt, '1859'), 'Port Hastings un-overridden 362/1859 must match');
      assert.equal(effectiveLook(pt, '1859')._kind, 'house', 'Port Hastings pointtupper:1859 upgraded from barn to house');
      const mutatedKind = { ...pt, primById: new Map([...pt.primById, ['1859', { ...pt.primById.get('1859'), kind: 'barn' }]]) };
      assert.throws(() => assert.deepEqual(effectiveLook(cc, '362'), effectiveLook(mutatedKind, '1859')));
      // Mutation control: even on the Troy Drive survey seam (795/3702), arbitrary lot-prop displacement must be rejected.
      const site795 = cc.sites.find((s) => s.id === 795);
      const site3702 = pt.sites.find((s) => s.id === 3702);
      const prop795 = (cc.lotByHouse.get('795') ?? [])[0];
      const prop3702 = (pt.lotByHouse.get('3702') ?? [])[0];
      assert.ok(site795 && site3702 && prop795 && prop3702, 'Troy Drive seam 795/3702 lot prop fixture exists');
      assert.throws(() => assertSharedLotPropPose(cc, pt, site795, site3702, { ...prop795, e: prop795.e + 1000 }, prop3702),
        /shared lot prop pose out of bounds/);
      assert.throws(() => assertSharedLotPropPose(cc, pt, site795, site3702, { ...prop795, e: prop795.e + 30 }, prop3702),
        /shared lot prop pose out of bounds/);
    }
    if (wb && pt) {
      assert.deepEqual(effectiveLook(wb, '354'), effectiveLook(pt, '3361'), 'West Bay / Point Tupper seam house 354/3361 must match');
      const mutatedWb = { ...wb, styles: { ...wb.styles, '354': { ...wb.styles['354'], roof: '#000000' } } };
      assert.throws(() => assert.deepEqual(effectiveLook(mutatedWb, '354'), effectiveLook(pt, '3361')));
    }
    console.log(`PASS property-looks cross-area parity: ${checkedOverridden} overridden + ${checkedUnoverridden} un-overridden shared buildings match identically across ${loaded.length} areas`);
  }
}
