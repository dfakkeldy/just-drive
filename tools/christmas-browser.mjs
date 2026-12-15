// Browser proof & review pictures for the Christmas look (red/green beacon, Santa hat, house gallery, depot, loading bay).
// Usage: OUT="$PWD/data/work/christmas" RUN=christmas-browser.mjs VIEWS="xmas|x=1" tools/yard-shots.sh 1400 900
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open, sleep } from './cdp.mjs';
import { PHONE_CAP } from './frame-budget-policy.mjs';

const [out, first] = process.argv.slice(2);
const origin = new URL(first).origin;
mkdirSync(out, { recursive: true });

async function settle(page, holdCar = true) {
  for (let i = 0; i < 120; i++) {
    const ok = await page.read(`!!window.mmm && mmm.terrain?.pending === 0 && document.documentElement.dataset.mmmReady === 'true'`).catch(() => false);
    if (ok) break;
    await sleep(250);
  }
  if (holdCar) {
    await page.read(`(()=>{if(!mmm.vehicle)return false;const v=mmm.vehicle,u=v.update.bind(v);v.update=(dt,inp,...a)=>u(0,{throttle:0,steer:0,handbrake:true},...a);return true})()`).catch(() => {});
  }
  await sleep(900);
}

async function shot(page, name) {
  const file = join(out, `${name}.png`);
  await page.shot(file);
  console.log('SHOT', file);
}

async function measureFrame(page) {
  return page.read(`(async()=>{let calls=0,triangles=0;for(let i=0;i<3;i++){await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));const r=mmm.renderer.info.render;if(r.calls>calls){calls=r.calls;triangles=r.triangles;}}const broken=mmm.renderer.info.programs.filter(p=>p.diagnostics&&!p.diagnostics.runnable).map(p=>p.name);return {calls,triangles,broken}})()`);
}

let page = null;
const receipts = [];
try {
  // 1. Off-season zero-cost check (October default): zero Christmas objects, draw calls, or display-kit module fetches (including Port Hood).
  page = await open(`${origin}/?hud=0&radio=0&hour=16.75&q=high`);
  await settle(page);
  const off = await page.read(`(()=>({active:mmm.christmas.settings.active,displays:mmm.christmas.displays===null,car:mmm.christmas.car===null,named:!!mmm.scene.getObjectByName('christmas-displays')}))()`);
  assert.deepEqual(off, { active: false, displays: true, car: true, named: false }, 'off-season builds zero Christmas objects');
  // Port Hood off-season must never fetch display-builder, depot-decor, placement, or car topper modules.
  await page.navigate(`${origin}/?area=porthood&xmas=0&hud=0&radio=0&hour=16.75&q=low&touch=1`);
  await settle(page);
  const phOffResources = await page.read(`performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/christmas\\/(display-builder|depot-decor|placement|presets|car|gallery|bull)/.test(n))`);
  assert.deepEqual(phOffResources, [], `Port Hood off-season must not fetch display kit modules: ${JSON.stringify(phOffResources)}`);
  console.log('OK off-season zero-cost & Port Hood zero-fetch verified');

  // 2. Desktop & Phone: red/green beacon & Santa hat, day and dusk, chase and seat, plus night house gallery!
  const CASES = [
    // Gallery night shots of Mabou Highway 19 house #104 (jolly-yard: multicolour eaves, snowman, candy-cane path lights)
    { id: 'gallery-night-chase-beacon', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=chase&carTopper=beacon&hud=0&radio=0&q=high', expectNight: true, expectHat: false, expectGallery: 104 },
    { id: 'gallery-night-seat-beacon', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=seat&carTopper=beacon&hud=0&radio=0&q=high', expectNight: true, expectHat: false, expectGallery: 104 },
    // Two-storey porch house #1666 on Highway 19 (village-festive: red & green chase eaves, wreath, garland) at dusk with Santa hat (chase + seat)
    { id: 'dusk-chase-hat', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=1666&view=chase&carTopper=hat&playerDate=2026-12-20&playerTime=16:50&hud=0&radio=0&q=high', expectNight: true, expectHat: true, expectGallery: 1666 },
    { id: 'dusk-seat-hat', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=1666&view=seat&carTopper=hat&playerDate=2026-12-20&playerTime=16:50&hud=0&radio=0&q=high', expectNight: true, expectHat: true, expectGallery: 1666 },
    // Day chase & seat views with Santa hat and red/green beacon (including forced code-car fallback seat clearance)
    { id: 'day-chase-hat', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=chase&carTopper=hat&hour=14&hud=0&radio=0&q=high', expectNight: false, expectHat: true, expectGallery: 104 },
    { id: 'day-chase-beacon', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=chase&carTopper=beacon&hour=14&hud=0&radio=0&q=high', expectNight: false, expectHat: false, expectGallery: 104 },
    { id: 'day-seat-hat', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=seat&carTopper=hat&hour=14&hud=0&radio=0&q=high', expectNight: false, expectHat: true, expectGallery: 104 },
    { id: 'day-seat-hat-code-car', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=seat&car=code&carTopper=hat&hour=14&hud=0&radio=0&q=high', expectNight: false, expectHat: true, expectGallery: 104, skipShot: true },
    // Phone LOW preset night gallery (chase + seat)
    { id: 'phone-night-chase-hat', w: 844, h: 390, query: 'xmas=gallery&area=mabou&house=104&view=chase&carTopper=hat&hud=0&radio=0&q=low&touch=1&res=1', expectNight: true, expectHat: true, expectGallery: 104, phone: true },
    { id: 'phone-night-seat-beacon', w: 844, h: 390, query: 'xmas=gallery&area=mabou&house=104&view=seat&carTopper=beacon&hud=0&radio=0&q=low&touch=1&res=1', expectNight: true, expectHat: false, expectGallery: 104, phone: true },
  ];

  for (const c of CASES) {
    await page.send('Emulation.setDeviceMetricsOverride', { width: c.w, height: c.h, deviceScaleFactor: 1, mobile: !!c.phone });
    await page.navigate(`${origin}/?${c.query}`);
    await settle(page);
    const state = await page.read(`(()=>{
      const x=mmm.christmas, d=x.displays;
      const hat=mmm.scene.getObjectByName('Christmas Santa hat');
      const beacon=mmm.vehicle?.car?.beacon;
      return {
        active: x.settings.active,
        gallery: x.gallery?.buildingId ?? null,
        houses: d?.houses.length ?? 0,
        drawCalls: d?.drawCalls ?? 0,
        bulbs: d?.totalBulbs ?? 0,
        triangles: d?.totalTriangles ?? 0,
        violations: d?.violations ?? [],
        hatVisible: !!hat?.visible,
        beaconVisible: !!beacon?.visible,
        beaconEmissive: beacon?.material?.emissive?.getHex() ?? null,
        hasNight: !!mmm.night,
      };
    })()`);
    const frame = await measureFrame(page);
    assert.equal(state.active, true, `${c.id}: Christmas active`);
    assert.deepEqual(state.violations, [], `${c.id}: zero display budget violations`);
    assert.ok(state.drawCalls >= 1 && state.drawCalls <= 4, `${c.id}: display draw calls ${state.drawCalls}`);
    assert.ok(state.houses >= 10, `${c.id}: decorated houses ${state.houses}`);
    assert.equal(state.hatVisible, c.expectHat, `${c.id}: hat visibility`);
    assert.equal(state.beaconVisible, !c.expectHat, `${c.id}: beacon visibility`);
    assert.equal(state.hasNight, c.expectNight, `${c.id}: night state`);
    if (c.expectGallery) assert.equal(state.gallery, c.expectGallery, `${c.id}: framed requested house ${c.expectGallery}`);
    assert.deepEqual(frame.broken, [], `${c.id}: all shaders compiled cleanly`);
    if (!c.expectHat && c.id === 'gallery-night-chase-beacon') {
      // Poll across a full cycle and require BOTH red and green states in the live browser render.
      let sawRed = false, sawGreen = false;
      for (let i = 0; i < 18 && !(sawRed && sawGreen); i++) {
        const rgb = await page.read(`(()=>{const c=mmm.vehicle.car.beacon.material.emissive;return [c.r,c.g,c.b]})()`);
        if (rgb[0] > rgb[1] + 0.25) sawRed = true;
        if (rgb[1] > rgb[0] + 0.25) sawGreen = true;
        if (!(sawRed && sawGreen)) await sleep(120);
      }
      assert.ok(sawRed && sawGreen, `beacon must alternate both red and green (sawRed=${sawRed}, sawGreen=${sawGreen})`);
    }
    if (!c.skipShot) await shot(page, c.id);
    receipts.push({ id: c.id, ...state, ...frame });
  }

  // 2b. Paired phone frame budget check in Mabou village-start AND Port Hood (including decorated depot):
  // Christmas ON vs OFF stays under PHONE_CAP and adds <= 5 draws!
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  for (const spot of [
    { id: 'phone-village-paired', q: 'cam=624230,5103300,4,325,-8,58&camground=1&hour=16.75&exag=1.5&hud=1&shadows=1&res=1&q=low&touch=1&radio=0' },
    { id: 'phone-porthood-paired', q: 'area=porthood&at=613985,5096008,318&hour=16.75&exag=1.5&hud=1&shadows=1&res=1&q=low&touch=1&radio=0' },
  ]) {
    await page.navigate(`${origin}/?${spot.q}&xmas=0`);
    await settle(page);
    const phoneOff = await measureFrame(page);
    await page.navigate(`${origin}/?${spot.q}&xmas=1&carTopper=hat`);
    await settle(page);
    const phoneOn = await measureFrame(page);
    const disp = await page.read(`(()=>({draws:mmm.christmas.displays?.drawCalls??0,violations:mmm.christmas.displays?.violations??[]}))()`);
    const deltaCalls = phoneOn.calls - phoneOff.calls;
    const deltaTris = phoneOn.triangles - phoneOff.triangles;
    assert.deepEqual(disp.violations, [], `${spot.id}: zero display budget violations`);
    assert.ok(disp.draws <= 4, `${spot.id}: display draw calls ${disp.draws} <= 4`);
    assert.ok(deltaCalls <= 5, `${spot.id}: phone Christmas draw delta ${deltaCalls} <= 5 (off=${phoneOff.calls}, on=${phoneOn.calls})`);
    assert.ok(deltaTris <= 25000, `${spot.id}: phone Christmas triangle delta ${deltaTris} <= 25000`);
    assert.ok(phoneOn.calls <= PHONE_CAP.calls, `${spot.id}: phone Christmas calls ${phoneOn.calls} <= ${PHONE_CAP.calls}`);
    assert.ok(phoneOn.triangles <= PHONE_CAP.triangles, `${spot.id}: phone Christmas tris ${phoneOn.triangles} <= ${PHONE_CAP.triangles}`);
    receipts.push({ id: spot.id, off: phoneOff, on: phoneOn, deltaCalls, deltaTris, disp });
    console.log(`OK ${spot.id}: calls ${phoneOff.calls} -> ${phoneOn.calls} (+${deltaCalls}), tris +${deltaTris}, displayDraws=${disp.draws}`);
  }
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });

  // 2c. Highland bull Santa hat + guardrail Christmas lights on Mabou Mines Road:
  // off-season zero cost, 1884 off, dusk ON (desktop 1400x900 + phone 390x844 paired budget), head tracking & seated lights.
  const bullSpot = 'area=mabou&at=618986.8,5109246.2,339&view=chase&playerDate=2026-12-20&playerTime=16:50&exag=1.5&hud=0&shadows=1&radio=0';
  const settleBull = async (expectActive, label = 'bull') => {
    await settle(page);
    let settled = false;
    for (let i = 0; i < 120; i++) {
      const ok = await page.read(`(()=>{
        mmm.roads?.guardrails?.update(mmm.camera.position);
        const bull = mmm.animals?.residents?.find(r => r.kind === 'bull');
        const hasBull = !!bull?.rig && bull.rig.shoulder === 1.12;
        const railsDone = !mmm.roads?.guardrails?.audit?.pending;
        if (!hasBull || !railsDone) return false;
        if (!${expectActive}) return true;
        const pts = mmm.scene.getObjectByName('christmas-bulbs');
        if (!pts) return false;
        const pos = pts.geometry.getAttribute('position');
        const bx = bull.home.x, bz = bull.home.z;
        let nearSeated = 0;
        for (let k = 0; k < pos.count; k++) {
          if (Math.hypot(pos.getX(k) - bx, pos.getZ(k) - bz) < 40 && pos.getY(k) > 40) nearSeated++;
        }
        const hatOk = !!mmm.scene.getObjectByName('Christmas bull Santa hat') || !!(mmm.christmas?.bull?.attached && mmm.christmas?.bull?.mergedIntoHead);
        return nearSeated >= 55 && hatOk;
      })()`).catch(() => false);
      if (ok) { settled = true; break; }
      await sleep(250);
    }
    assert.ok(settled, `${label}: timed out waiting for Blender bull GLB, planned guardrails and seated lights`);
    await sleep(600);
  };

  const inspectBullRail = async () => page.read(`(()=>{
    const r = mmm.animals.residents.find(a => a.kind === 'bull');
    const hat = mmm.scene.getObjectByName('Christmas bull Santa hat');
    const g = mmm.roads.guardrails;
    const pts = mmm.scene.getObjectByName('christmas-bulbs');
    const pos = pts?.geometry?.getAttribute('position');
    // Extract actual rendered W-beam top-edge segments directly from visible Guardrails BufferGeometry (rail.y===0.156, 0<=rail.z<1).
    const topSegs = [];
    if (g) {
      for (const c of g.chunks) {
        if (!c.mesh?.visible || Math.hypot(c.x - r.home.x, c.z - r.home.z) > 250) continue;
        const geo = c.mesh.geometry;
        const gp = geo.getAttribute('position');
        const gr = geo.getAttribute('rail');
        const idx = geo.getIndex();
        if (!gp || !gr || !idx) continue;
        const isTop = i => gr.getZ(i) >= 0 && gr.getZ(i) < 1 && Math.abs(gr.getY(i) - 0.156) < 1e-4;
        const added = new Set();
        for (let t = 0; t < idx.count; t += 3) {
          const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
          for (let e = 0; e < 3; e++) {
            const a = tri[e], b = tri[(e + 1) % 3];
            if (!isTop(a) || !isTop(b)) continue;
            const lo = Math.min(a, b), hi = Math.max(a, b), ek = lo + ':' + hi;
            if (added.has(ek)) continue;
            added.add(ek);
            topSegs.push([gp.getX(a), gp.getY(a), gp.getZ(a), gp.getX(b), gp.getY(b), gp.getZ(b)]);
          }
        }
      }
    }
    const seen = new Set();
    let nearSeated = 0, duplicates = 0, maxVertErr = 0, maxHorizErr = 0, missingRail = 0;
    if (pos && r) {
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
        if (Math.hypot(x - r.home.x, z - r.home.z) >= 40 || y <= 40) continue;
        nearSeated++;
        const key = x.toFixed(3) + ',' + y.toFixed(3) + ',' + z.toFixed(3);
        if (seen.has(key)) duplicates++; else seen.add(key);
        let bestH = Infinity, bestTopY = NaN;
        for (let s = 0; s < topSegs.length; s++) {
          const seg = topSegs[s];
          const dx = seg[3] - seg[0], dz = seg[5] - seg[2], len2 = dx * dx + dz * dz;
          const u = len2 > 1e-9 ? Math.max(0, Math.min(1, ((x - seg[0]) * dx + (z - seg[2]) * dz) / len2)) : 0;
          const sx = seg[0] + dx * u, sy = seg[1] + (seg[4] - seg[1]) * u, sz = seg[2] + dz * u;
          const hDist = Math.hypot(x - sx, z - sz);
          if (hDist < bestH) { bestH = hDist; bestTopY = sy; }
        }
        if (!Number.isFinite(bestTopY) || bestH > 1.0) { missingRail++; continue; }
        const dy = y - bestTopY;
        const vertErr = dy > 0.06 ? dy - 0.06 : dy < -0.15 ? -0.15 - dy : 0;
        if (vertErr > maxVertErr) maxVertErr = vertErr;
        if (bestH > maxHorizErr) maxHorizErr = bestH;
      }
    }
    let bullDraws = 0;
    r?.rig?.root.traverse(n => { if (n.isMesh && n.visible) bullDraws++; });
    const mergedHat = !!(mmm.christmas?.bull?.attached && mmm.christmas?.bull?.mergedIntoHead);
    const scarfAttached = !!mmm.christmas?.bull?.scarfAttached;
    const scarfMerged = !!mmm.christmas?.bull?.mergedIntoTorso;
    const scarfObj = mmm.scene.getObjectByName('Christmas bull red scarf');
    const scarfBounds = mmm.christmas?.bull?.scarfWorldBounds;
    return {
      active: mmm.christmas.settings.active,
      blenderBull: r?.rig?.shoulder === 1.12,
      hatVisible: !!hat?.visible || mergedHat,
      hatOnHead: (!!r?.rig && hat?.parent === r.rig.head) || mergedHat,
      hatMergedIntoHead: mergedHat,
      scarfAttached,
      scarfMergedIntoTorso: scarfMerged,
      scarfOnBody: (!!r?.rig && scarfObj?.parent === r.rig.body) || scarfMerged,
      scarfBoundsHeight: scarfBounds && !scarfBounds.isEmpty() ? scarfBounds.max.y - scarfBounds.min.y : 0,
      bullDraws,
      topSegCount: topSegs.length,
      nearSeated,
      duplicates,
      missingRail,
      maxVertErr,
      maxHorizErr,
      draws: mmm.christmas.displays?.drawCalls ?? 0,
      violations: mmm.christmas.displays?.violations ?? [],
    };
  })()`);

  // Desktop before (off-season via christmas=0) & after (christmas=1)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.navigate(`${origin}/?${bullSpot}&christmas=0&q=high`);
  await settleBull(false, 'bull-dusk-desktop-before');
  const bullOff = await page.read(`(()=>({
    active: mmm.christmas.settings.active,
    bullNull: mmm.christmas.bull === null,
    dispNull: mmm.christmas.displays === null,
    hat: !!mmm.scene.getObjectByName('Christmas bull Santa hat'),
    scarf: !!mmm.scene.getObjectByName('Christmas bull red scarf'),
    fetched: performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/christmas\\/(display-builder|depot-decor|placement|presets|car|gallery|bull)/.test(n)),
  }))()`);
  assert.deepEqual(bullOff, { active: false, bullNull: true, dispNull: true, hat: false, scarf: false, fetched: [] }, 'bull off-season has zero hat, scarf, lights or fetches');
  await shot(page, 'bull-dusk-desktop-before');

  await page.navigate(`${origin}/?${bullSpot}&christmas=1&q=high`);
  await settleBull(true, 'bull-dusk-desktop-after');
  const bullOnDesktop = await inspectBullRail();
  const bullTrack = await page.read(`(()=>{
    const r = mmm.animals.residents.find(a => a.kind === 'bull');
    const hat = mmm.scene.getObjectByName('Christmas bull Santa hat');
    const v = mmm.vehicle, c = mmm.camera, fx = Math.sin(r.spot.heading), fz = -Math.cos(r.spot.heading);
    const save = { x: v.x, z: v.z };
    v.x = r.spot.x - fx * 14; v.z = r.spot.z - fz * 14;
    for (let i = 0; i < 80; i++) mmm.animals.update(0.05, v, c);
    r.rig.root.updateMatrixWorld(true);
    const h1 = hat.getWorldPosition(r.rig.root.position.clone()).toArray();
    const ry1 = r.rig.head.rotation.y;
    v.x = r.spot.x + fx * 14; v.z = r.spot.z + fz * 14;
    for (let i = 0; i < 80; i++) mmm.animals.update(0.05, v, c);
    r.rig.root.updateMatrixWorld(true);
    const h2 = hat.getWorldPosition(r.rig.root.position.clone()).toArray();
    const ry2 = r.rig.head.rotation.y;
    v.x = save.x; v.z = save.z;
    for (let i = 0; i < 80; i++) mmm.animals.update(0.05, v, c);
    r.rig.root.updateMatrixWorld(true);
    return { headTurn: Math.abs(ry2 - ry1), hatMove: Math.hypot(h2[0] - h1[0], h2[1] - h1[1], h2[2] - h1[2]) };
  })()`);
  const bullFrameDesktop = await measureFrame(page);
  assert.equal(bullOnDesktop.active, true, 'bull dusk desktop Christmas active');
  assert.equal(bullOnDesktop.blenderBull, true, 'bull dusk desktop Blender GLB loaded');
  assert.equal(bullOnDesktop.hatVisible, true, 'bull Santa hat visible');
  assert.equal(bullOnDesktop.hatOnHead, true, 'bull Santa hat attached to bull head');
  assert.equal(bullOnDesktop.scarfAttached, true, 'bull red scarf attached on desktop');
  assert.equal(bullOnDesktop.scarfMergedIntoTorso, true, 'bull red scarf merged into rig.torso on desktop (+0 draw calls)');
  assert.equal(bullOnDesktop.scarfOnBody, true, 'bull red scarf anchored on rig.body');
  assert.ok(bullOnDesktop.scarfBoundsHeight > 0.55 && bullOnDesktop.scarfBoundsHeight < 1.05, `desktop bull scarf spans neck and hanging end (${bullOnDesktop.scarfBoundsHeight.toFixed(2)} m)`);
  assert.ok(bullOnDesktop.nearSeated >= 80, `desktop bull guardrail lights seated (${bullOnDesktop.nearSeated})`);
  assert.equal(bullOnDesktop.duplicates, 0, 'desktop bull guardrail has zero duplicate post bulbs');
  assert.equal(bullOnDesktop.missingRail, 0, 'desktop bull guardrail lights sit strictly on planned rail');
  assert.equal(bullOnDesktop.maxVertErr, 0, `desktop bull guardrail lights hug rail top vertically (err=${bullOnDesktop.maxVertErr})`);
  assert.ok(bullOnDesktop.maxHorizErr <= 0.12, `desktop bull guardrail lights hug rail horizontally (err=${bullOnDesktop.maxHorizErr.toFixed(3)})`);
  assert.ok(bullTrack.headTurn > 0.8 && bullTrack.hatMove > 0.08, `bull Santa hat tracks head (turn=${bullTrack.headTurn.toFixed(2)}, move=${bullTrack.hatMove.toFixed(3)})`);
  assert.deepEqual(bullOnDesktop.violations, [], 'bull dusk desktop zero budget violations');
  assert.ok(bullOnDesktop.draws <= 4, `bull dusk desktop display draws ${bullOnDesktop.draws} <= 4`);
  assert.deepEqual(bullFrameDesktop.broken, [], 'bull dusk desktop all shaders compile');
  await shot(page, 'bull-dusk-desktop-after');
  receipts.push({ id: 'bull-dusk-desktop', ...bullOnDesktop, ...bullTrack, ...bullFrameDesktop });

  // 1884 era: Christmas bull hat and guardrail lights must stay off with zero Christmas kit fetches even with ?christmas=1
  await page.navigate(`${origin}/?area=mabou&era=1884&christmas=1&hud=0&radio=0&q=low`);
  await settle(page);
  const bull1884 = await page.read(`(()=>({
    active: mmm.christmas.settings.active,
    bullNull: mmm.christmas.bull === null,
    dispNull: mmm.christmas.displays === null,
    hat: !!mmm.scene.getObjectByName('Christmas bull Santa hat'),
    scarf: !!mmm.scene.getObjectByName('Christmas bull red scarf'),
    fetched: performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/christmas\\/(display-builder|depot-decor|placement|presets|car|gallery|bull)/.test(n)),
  }))()`);
  assert.deepEqual(bull1884, { active: false, bullNull: true, dispNull: true, hat: false, scarf: false, fetched: [] }, '1884 disables Christmas bull hat, scarf, lights and kit fetches');
  receipts.push({ id: 'bull-1884-off', ...bull1884 });

  // Phone 390x844 paired budget & before/after shots at Mabou Mines bull
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await page.navigate(`${origin}/?${bullSpot}&christmas=0&q=low&touch=1&res=1`);
  await settleBull(false, 'bull-dusk-phone-before');
  const bullPhoneOff = await measureFrame(page);
  await shot(page, 'bull-dusk-phone-before');

  await page.navigate(`${origin}/?${bullSpot}&christmas=1&q=low&touch=1&res=1`);
  await settleBull(true, 'bull-dusk-phone-after');
  const bullPhoneOn = await measureFrame(page);
  const bullPhoneDisp = await inspectBullRail();
  const bullPhoneDeltaCalls = bullPhoneOn.calls - bullPhoneOff.calls;
  const bullPhoneDeltaTris = bullPhoneOn.triangles - bullPhoneOff.triangles;
  assert.equal(bullPhoneDisp.blenderBull, true, 'phone bull Blender GLB loaded');
  assert.equal(bullPhoneDisp.hatVisible, true, 'phone bull Santa hat visible');
  assert.equal(bullPhoneDisp.hatOnHead, true, 'phone bull Santa hat attached to bull head');
  assert.equal(bullPhoneDisp.hatMergedIntoHead, true, 'phone LOW merges bull Santa hat directly into head_mesh (+0 draw calls)');
  assert.equal(bullPhoneDisp.scarfAttached, true, 'phone bull red scarf attached');
  assert.equal(bullPhoneDisp.scarfMergedIntoTorso, true, 'phone LOW merges bull red scarf directly into torso (+0 draw calls)');
  assert.equal(bullPhoneDisp.bullDraws, 2, `phone LOW bull stays 2 draws with hat and scarf merged (got ${bullPhoneDisp.bullDraws})`);
  assert.ok(bullPhoneDisp.nearSeated >= 55, `phone bull guardrail lights seated (${bullPhoneDisp.nearSeated})`);
  assert.equal(bullPhoneDisp.duplicates, 0, 'phone bull guardrail has zero duplicate post bulbs');
  assert.equal(bullPhoneDisp.missingRail, 0, 'phone bull guardrail lights sit strictly on planned rail');
  assert.equal(bullPhoneDisp.maxVertErr, 0, `phone bull guardrail lights hug rail top vertically (err=${bullPhoneDisp.maxVertErr})`);
  assert.ok(bullPhoneDisp.maxHorizErr <= 0.12, `phone bull guardrail lights hug rail horizontally (err=${bullPhoneDisp.maxHorizErr.toFixed(3)})`);
  assert.deepEqual(bullPhoneDisp.violations, [], 'phone bull zero display budget violations');
  assert.ok(bullPhoneDisp.draws <= 4, `phone bull display draws ${bullPhoneDisp.draws} <= 4`);
  assert.ok(bullPhoneDeltaCalls <= 4, `phone bull Christmas draw delta ${bullPhoneDeltaCalls} <= 4 (off=${bullPhoneOff.calls}, on=${bullPhoneOn.calls})`);
  assert.ok(bullPhoneDeltaTris <= 25000, `phone bull Christmas triangle delta ${bullPhoneDeltaTris} <= 25000`);
  assert.ok(bullPhoneOn.calls <= PHONE_CAP.calls, `phone bull calls ${bullPhoneOn.calls} <= ${PHONE_CAP.calls}`);
  assert.ok(bullPhoneOn.triangles <= PHONE_CAP.triangles, `phone bull tris ${bullPhoneOn.triangles} <= ${PHONE_CAP.triangles}`);
  assert.deepEqual(bullPhoneOn.broken, [], 'phone bull shaders compile');
  await shot(page, 'bull-dusk-phone-after');
  // Verify on phone LOW that when the camera moves beyond LOW rail draw distance (~260 m, still < 320 m bulb shader range),
  // the rail mesh culls AND the guardrail Christmas lights hide so they never float without a rail.
  const phoneCull = await page.read(`(()=>{
    const r = mmm.animals.residents.find(a => a.kind === 'bull');
    const farCam = mmm.camera.position.clone().set(r.home.x + 280, mmm.camera.position.y, r.home.z);
    mmm.roads.guardrails.update(farCam);
    mmm.christmas.displays.update(0.1, 844, 1, mmm.terrain, farCam);
    const visibleRailChunks = mmm.roads.guardrails.chunks.filter(c => c.mesh?.visible && Math.hypot(c.x - r.home.x, c.z - r.home.z) < 200).length;
    const pos = mmm.scene.getObjectByName('christmas-bulbs')?.geometry?.getAttribute('position');
    let visibleBulbs = 0;
    if (pos) {
      for (let k = 0; k < pos.count; k++) {
        if (Math.hypot(pos.getX(k) - r.home.x, pos.getZ(k) - r.home.z) < 40 && pos.getY(k) > 40) visibleBulbs++;
      }
    }
    return { visibleRailChunks, visibleBulbs };
  })()`);
  assert.deepEqual(phoneCull, { visibleRailChunks: 0, visibleBulbs: 0 }, 'phone LOW hides guardrail bulbs when supporting rail chunk culls');
  receipts.push({ id: 'bull-dusk-phone-paired', off: bullPhoneOff, on: bullPhoneOn, deltaCalls: bullPhoneDeltaCalls, deltaTris: bullPhoneDeltaTris, disp: bullPhoneDisp, phoneCull });
  console.log(`OK bull-dusk-phone-paired: calls ${bullPhoneOff.calls} -> ${bullPhoneOn.calls} (+${bullPhoneDeltaCalls}), tris +${bullPhoneDeltaTris}, displayDraws=${bullPhoneDisp.draws}`);
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });

  // 2c. Easel view (?trip=paint-bull&christmas=1): bull wears the merged red scarf while painting
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await page.navigate(`${origin}/mabou?mode=explore&trip=paint-bull&vehicle=car&christmas=1&date=2026-12-20&hour=14&weather=clear&radio=0&run=1&q=high`);
  await settle(page, false);
  for (let i = 0; i < 80; i++) {
    const ready = await page.read(`!!mmm.animals?.bullPosition?.loaded && !!mmm.bullPaint?.busy && !document.getElementById('bullPaintModal')?.hidden`).catch(() => false);
    if (ready) break;
    await sleep(250);
  }
  const bullEasel = await page.read(`(()=>({
    active: mmm.christmas?.settings?.active ?? false,
    easelOpen: !document.getElementById('bullPaintModal')?.hidden,
    scarfAttached: !!mmm.christmas?.bull?.scarfAttached,
    scarfMergedIntoTorso: !!mmm.christmas?.bull?.mergedIntoTorso,
    hatAttached: !!mmm.christmas?.bull?.attached,
  }))()`);
  assert.deepEqual(bullEasel, {
    active: true,
    easelOpen: true,
    scarfAttached: true,
    scarfMergedIntoTorso: true,
    hatAttached: true,
  }, 'easel view (?trip=paint-bull&christmas=1) renders bull with hat and merged red scarf');
  receipts.push({ id: 'bull-easel-christmas', ...bullEasel });

  // 3. Loading bay parcel rush & settings topper live switch
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.navigate(`${origin}/?xmas=1&interior=depot-loading&radio=0&q=high`);
  await settle(page, false);
  const bay = await page.read(`(()=>{
    const tag=document.querySelector('#depotPanel .depotTag')?.textContent ?? '';
    const speech=document.querySelector('#depotPanel .depotSpeech')?.textContent ?? '';
    return { tag, speech };
  })()`);
  assert.match(bay.tag, /0\/(1[0-4]) LOADED/, `Christmas bay holds 10-14 bundles: ${bay.tag}`);
  assert.match(bay.speech, /Christmas|December/i, `Boss line mentions Christmas rush: ${bay.speech}`);
  await shot(page, 'depot-loading-christmas');
  receipts.push({ id: 'depot-loading-christmas', ...bay });

  // Verify live roof topper switch inside Settings (#christmasSet)
  await page.navigate(`${origin}/?xmas=1&hour=14&hud=1&radio=0&q=high`);
  await settle(page);
  const toggled = await page.read(`(()=>{
    const sel=document.querySelector('#christmasSet [aria-label="Mail car roof"]');
    if(!sel) return null;
    sel.value='hat'; sel.dispatchEvent(new Event('change'));
    const hatOn=!!mmm.scene.getObjectByName('Christmas Santa hat')?.visible;
    sel.value='beacon'; sel.dispatchEvent(new Event('change'));
    const hatOff=!!mmm.scene.getObjectByName('Christmas Santa hat')?.visible;
    return { hatOn, hatOff };
  })()`);
  assert.deepEqual(toggled, { hatOn: true, hatOff: false }, 'Settings roof topper switches live');

  // 4. Showcase tour (?tour=showcase) in WebGL: mounts showcase tour with all 10 Mabou showcase houses registered
  await page.navigate(`${origin}/?tour=showcase&area=mabou&playerDate=2026-12-20&playerTime=20:30&radio=0&q=high`);
  await settle(page, false);
  const scTour = await page.read(`(()=>({
    kind: mmm.tour?.stats?.kind ?? null,
    showcaseTotal: mmm.tour?.stats?.showcaseTotal ?? 0,
    xmasActive: mmm.christmas?.settings?.active ?? false,
    showcaseCount: mmm.christmas?.displays?.showcaseCount ?? 0,
    drawCalls: mmm.christmas?.displays?.drawCalls ?? 0,
    violations: mmm.christmas?.displays?.violations ?? [],
  }))()`);
  assert.equal(scTour.kind, 'showcase', 'showcase tour active');
  assert.equal(scTour.showcaseTotal, 10, 'Mabou showcase tour tracks all 10 showcase houses');
  assert.equal(scTour.xmasActive, true, 'showcase tour enables Christmas');
  assert.equal(scTour.showcaseCount, 10, 'Mabou ChristmasDisplays tracks all 10 showcase houses');
  assert.ok(scTour.drawCalls <= 4, `showcase tour display draws ${scTour.drawCalls} <= 4`);
  assert.deepEqual(scTour.violations, [], `showcase tour zero budget violations: ${JSON.stringify(scTour.violations)}`);
  receipts.push({ id: 'showcase-tour', ...scTour });

  // 5. Showcase comparison page (/showcase/): static HTML page, starts blind, then reveals 27 cards and 9x3 matrix
  await page.send('Page.navigate', { url: `${origin}/showcase/` });
  for (let i = 0; i < 40; i++) {
    const ready = await page.read(`document.readyState === 'complete' && document.querySelectorAll('#stage .card').length === 27`).catch(() => false);
    if (ready) break;
    await sleep(150);
  }
  const scState = await page.read(`(()=>{
    const cards=document.querySelectorAll('#stage .card').length;
    const modeBefore=document.getElementById('modePill')?.textContent?.trim();
    const matrixDisabledBefore=document.getElementById('viewMatrix')?.disabled;
    const firstTitleBlind=document.querySelector('#stage .card .title')?.textContent?.trim();
    document.getElementById('revealAll')?.click();
    const modeAfter=document.getElementById('modePill')?.textContent?.trim();
    const matrixDisabledAfter=document.getElementById('viewMatrix')?.disabled;
    const firstTitleRevealed=document.querySelector('#stage .card .title')?.textContent?.trim();
    document.getElementById('viewMatrix')?.click();
    const matrixRows=document.querySelectorAll('#stage .mrow').length;
    return { cards, modeBefore, matrixDisabledBefore, firstTitleBlind, modeAfter, matrixDisabledAfter, firstTitleRevealed, matrixRows };
  })()`);
  assert.equal(scState.cards, 27, 'comparison page renders all 27 houses');
  assert.equal(scState.modeBefore, 'Blind mode', 'comparison page starts in blind mode');
  assert.equal(scState.matrixDisabledBefore, true, 'matrix locked while blind');
  assert.match(scState.firstTitleBlind, /^House #1$/, `blind card hides model (${scState.firstTitleBlind})`);
  assert.equal(scState.modeAfter, 'Revealed', 'reveal button switches to Revealed');
  assert.equal(scState.matrixDisabledAfter, false, 'matrix unlocked after reveal');
  assert.notEqual(scState.firstTitleRevealed, scState.firstTitleBlind, 'revealed card uncovers model & effort');
  assert.equal(scState.matrixRows, 9, '9x3 matrix shows all 9 models');
  receipts.push({ id: 'showcase-page', ...scState });

  // 5b. On 127.0.0.1, ?site=just stays Mail brand (matching web/src/site.ts); on localhost, /showcase?site=just
  // redirects to /showcase/?site=just, emits Just Drive path links, and following the Port Hood link opens Port Hood.
  await page.send('Page.navigate', { url: `${origin}/showcase/?site=just` });
  for (let i = 0; i < 40; i++) {
    const ready = await page.read(`document.readyState === 'complete' && location.pathname === '/showcase/' && location.search === '?site=just' && document.querySelectorAll('#stage .card').length === 27`).catch(() => false);
    if (ready) break;
    await sleep(150);
  }
  const loopbackPhTour = await page.read(`document.querySelector('[data-tour-area="porthood"]')?.getAttribute('href') ?? ''`);
  assert.match(loopbackPhTour, /^\/\?area=porthood&.*tour=showcase/, `127.0.0.1 ?site=just stays Mail brand (${loopbackPhTour})`);

  const localPort = new URL(origin).port;
  const localhostOrigin = `http://localhost:${localPort}`;
  await page.send('Page.navigate', { url: `${localhostOrigin}/showcase?site=just` });
  for (let i = 0; i < 40; i++) {
    const ready = await page.read(`document.readyState === 'complete' && location.hostname === 'localhost' && location.pathname === '/showcase/' && document.querySelectorAll('#stage .card').length === 27`).catch(() => false);
    if (ready) break;
    await sleep(150);
  }
  const justLinks = await page.read(`(()=>({
    pathname: location.pathname,
    phTour: document.querySelector('[data-tour-area="porthood"]')?.getAttribute('href') ?? '',
    judTour: document.querySelector('[data-tour-area="judique"]')?.getAttribute('href') ?? '',
    cardDrive: document.querySelector('#stage .card[data-slug^="porthood-"] .actions a')?.getAttribute('href') ?? '',
  }))()`);
  assert.equal(justLinks.pathname, '/showcase/', 'slashless /showcase redirects to /showcase/');
  assert.match(justLinks.phTour, /^\/porthood\?.*tour=showcase.*site=just/, `Just Drive Port Hood tour uses path (${justLinks.phTour})`);
  assert.match(justLinks.judTour, /^\/judique\?.*tour=showcase.*site=just/, `Just Drive Judique tour uses path (${justLinks.judTour})`);
  assert.match(justLinks.cardDrive, /^\/porthood\?.*xmas=gallery.*house=\d+.*site=just/, `Just Drive card link uses path (${justLinks.cardDrive})`);
  // Follow the Port Hood card gallery link on localhost ?site=just and confirm Just Drive loads Port Hood and frames that house.
  // Just Drive keeps its brand title rather than setting document.title='settled', so wait on dataset.mmmReady.
  const targetHouse = Number(new URLSearchParams(justLinks.cardDrive.split('?')[1]).get('house'));
  await page.send('Page.navigate', { url: `${localhostOrigin}${justLinks.cardDrive}&radio=0&q=low` });
  for (let i = 0; i < 160; i++) {
    const ready = await page.read(`location.hostname === 'localhost' && location.pathname === '/porthood' && document.documentElement.dataset.mmmReady === 'true' && !!window.mmm && mmm.terrain?.pending === 0`).catch(() => false);
    if (ready) break;
    await sleep(250);
  }
  await sleep(600);
  const followed = await page.read(`(()=>({
    ready: document.documentElement.dataset.mmmReady === 'true',
    pathname: location.pathname,
    title: document.title,
    active: mmm.christmas?.settings?.active ?? false,
    gallery: mmm.christmas?.gallery?.buildingId ?? null,
    showcaseCount: mmm.christmas?.displays?.showcaseCount ?? 0,
  }))()`);
  assert.equal(followed.ready, true, 'followed Just Drive link reached mmmReady');
  assert.equal(followed.pathname, '/porthood', 'followed Just Drive link stays on /porthood');
  assert.match(followed.title, /Just Drive/i, `followed Just Drive link runs Just Drive (${followed.title})`);
  assert.equal(followed.active, true, 'followed Just Drive link activates Christmas');
  assert.equal(followed.gallery, targetHouse, `followed Just Drive link frames Port Hood house ${targetHouse}`);
  assert.equal(followed.showcaseCount, 10, 'Port Hood showcase houses registered');
  receipts.push({ id: 'showcase-just-links', loopbackPhTour, ...justLinks, followed });

  writeFileSync(join(out, 'receipts.json'), JSON.stringify(receipts, null, 2));
  console.log(`PASS christmas-browser: ${receipts.length} scenes verified, all within phone and desktop budgets.`);
} finally {
  if (page) await page.close().catch(() => {});
}
