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
  // 1. Off-season zero-cost check (October default): zero Christmas objects or draw calls.
  page = await open(`${origin}/?hud=0&radio=0&hour=16.75&q=high`);
  await settle(page);
  const off = await page.read(`(()=>({active:mmm.christmas.settings.active,displays:mmm.christmas.displays===null,car:mmm.christmas.car===null,named:!!mmm.scene.getObjectByName('christmas-displays')}))()`);
  assert.deepEqual(off, { active: false, displays: true, car: true, named: false }, 'off-season builds zero Christmas objects');
  console.log('OK off-season zero-cost verified');

  // 2. Desktop & Phone: red/green beacon & Santa hat, day and dusk, chase and seat, plus night house gallery!
  const CASES = [
    // Gallery night shots of Mabou Highway 19 house #104 (jolly-yard: multicolour eaves, snowman, candy-cane path lights)
    { id: 'gallery-night-chase-beacon', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=chase&carTopper=beacon&hud=0&radio=0&q=high', expectNight: true, expectHat: false, expectGallery: 104 },
    { id: 'gallery-night-seat-beacon', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=seat&carTopper=beacon&hud=0&radio=0&q=high', expectNight: true, expectHat: false, expectGallery: 104 },
    // Porch house #108 (village-festive: red & green chase eaves, wreath, garland) at dusk with Santa hat (chase + seat)
    { id: 'dusk-chase-hat', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=108&view=chase&carTopper=hat&playerDate=2026-12-20&playerTime=16:50&hud=0&radio=0&q=high', expectNight: true, expectHat: true, expectGallery: 108 },
    { id: 'dusk-seat-hat', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=108&view=seat&carTopper=hat&playerDate=2026-12-20&playerTime=16:50&hud=0&radio=0&q=high', expectNight: true, expectHat: true, expectGallery: 108 },
    // Day chase & seat views with Santa hat and red/green beacon
    { id: 'day-chase-hat', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=chase&carTopper=hat&hour=14&hud=0&radio=0&q=high', expectNight: false, expectHat: true, expectGallery: 104 },
    { id: 'day-chase-beacon', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=chase&carTopper=beacon&hour=14&hud=0&radio=0&q=high', expectNight: false, expectHat: false, expectGallery: 104 },
    { id: 'day-seat-hat', w: 1400, h: 900, query: 'xmas=gallery&area=mabou&house=104&view=seat&carTopper=hat&hour=14&hud=0&radio=0&q=high', expectNight: false, expectHat: true, expectGallery: 104 },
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
      // Confirm red/green alternation over 700 ms in live browser render.
      const colA = state.beaconEmissive;
      await sleep(700);
      const colB = await page.read(`mmm.vehicle.car.beacon.material.emissive.getHex()`);
      assert.notEqual(colA, colB, `beacon alternated colour (${colA?.toString(16)} -> ${colB?.toString(16)})`);
    }
    await shot(page, c.id);
    receipts.push({ id: c.id, ...state, ...frame });
  }

  // 2b. Paired phone frame budget check at village-start: Christmas ON vs OFF stays under PHONE_CAP and adds <= 5 draws!
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await page.navigate(`${origin}/?cam=624230,5103300,4,325,-8,58&camground=1&hour=16.75&exag=1.5&hud=1&shadows=1&res=1&q=low&touch=1&radio=0&xmas=0`);
  await settle(page);
  const phoneOff = await measureFrame(page);
  await page.navigate(`${origin}/?cam=624230,5103300,4,325,-8,58&camground=1&hour=16.75&exag=1.5&hud=1&shadows=1&res=1&q=low&touch=1&radio=0&xmas=1&carTopper=hat`);
  await settle(page);
  const phoneOn = await measureFrame(page);
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  const deltaCalls = phoneOn.calls - phoneOff.calls;
  const deltaTris = phoneOn.triangles - phoneOff.triangles;
  assert.ok(deltaCalls <= 5, `phone Christmas draw delta ${deltaCalls} <= 5 (off=${phoneOff.calls}, on=${phoneOn.calls})`);
  assert.ok(deltaTris <= 25000, `phone Christmas triangle delta ${deltaTris} <= 25000`);
  assert.ok(phoneOn.calls <= PHONE_CAP.calls, `village-start phone Christmas calls ${phoneOn.calls} <= ${PHONE_CAP.calls}`);
  assert.ok(phoneOn.triangles <= PHONE_CAP.triangles, `village-start phone Christmas tris ${phoneOn.triangles} <= ${PHONE_CAP.triangles}`);
  receipts.push({ id: 'phone-village-paired', off: phoneOff, on: phoneOn, deltaCalls, deltaTris });
  console.log(`OK phone village paired budget: calls ${phoneOff.calls} -> ${phoneOn.calls} (+${deltaCalls}), tris +${deltaTris}`);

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

  writeFileSync(join(out, 'receipts.json'), JSON.stringify(receipts, null, 2));
  console.log(`PASS christmas-browser: ${receipts.length} scenes verified, all within phone and desktop budgets.`);
} finally {
  if (page) await page.close().catch(() => {});
}
