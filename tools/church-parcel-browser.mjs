// Live browser verification and desktop + 390x844 phone pictures for the River Denys Mountain church SxS parcel mission.
// Run only through tools/yard-shots.sh (after admit.sh):
//   OUT=<dir> HUD=1 RUN=church-parcel-browser.mjs VIEWS="judique|area=judique&trip=church-parcel&weather=clear" tools/yard-shots.sh 1280 720
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cdp, cdpFetch, sleep, exitCheck } from './cdp.mjs';

const [runnerOut, firstUrl] = process.argv.slice(2);
const port = process.env.CDP_PORT;
const origin = new URL(firstUrl).origin;
const out = process.env.MMM_CHECK_OUT ? join(process.env.MMM_CHECK_OUT, 'evidence', 'church-parcel-browser') : runnerOut;
mkdirSync(out, { recursive: true });

const FORBIDDEN_JUST = /\b(mail|post|route|shift|carrier|delivery)\b/i;

async function waitReady(read, url, errors) {
  for (let i = 0; i < 240; i++) {
    await sleep(500);
    try {
      if (await read(`document.readyState === 'complete' && document.documentElement.dataset.mmmReady === 'true' && !!window.mmm`)) return;
    } catch { /* navigation reload in flight */ }
  }
  throw new Error(`page settled timeout: ${url} ${errors.join(' | ')}`);
}

async function openPage(url, width, height, phone) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl, { deadline: 180000 });
  const read = async expression => {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result.result.value;
  };
  const close = async () => { try { await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`); } finally { c.close(); } };
  try {
    await c.send('Page.enable');
    await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone });
    if (phone) await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: "try{localStorage.clear()}catch{}" });
    await c.send('Page.navigate', { url });
    await waitReady(read, url, c.errors);
    c.assertHealthy();
  } catch (error) { await close(); throw error; }
  const shot = async name => {
    const r = await c.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64'));
  };
  return { read, send: c.send, close, shot, errors: c.errors, assertHealthy: c.assertHealthy };
}

async function quiet(page) {
  for (let i = 0; i < 120 && await page.read('mmm.terrain.pending > 0'); i++) await sleep(200);
  await sleep(700);
}

async function startFromTitle(page) {
  const hasTitle = await page.read(`!!document.getElementById('titleStart') && !document.getElementById('title')?.hidden`);
  if (hasTitle) {
    await page.read(`document.getElementById('titleStart').click()`);
    await sleep(450);
  }
}

async function assertJustTextClean(page, label) {
  const text = await page.read(`(()=>{
    const o = document.getElementById('titleOtherGame');
    let b = document.body.innerText;
    if (o && o.innerText) b = b.replace(o.innerText, '');
    return b;
  })()`);
  assert.doesNotMatch(text, FORBIDDEN_JUST, `${label}: Just Drive text stays free of mail words`);
}

const justOrigin = origin.replace('127.0.0.1', 'localhost');

// 1. Mabou isolation: never loads church-parcel.ts and never instantiates churchParcel.
{
  const p = await openPage(`${origin}/?x=1&q=low&weather=clear`, 1280, 720, false);
  try {
    assert.equal(await p.read('mmm.churchParcel'), null, 'Mabou has no churchParcel instance');
    assert.equal(
      await p.read(`performance.getEntriesByType('resource').filter(e => /\\/src\\/church-parcel\\.ts/.test(e.name)).length`),
      0,
      'Mabou never fetches church-parcel.ts',
    );
    console.log('PASS Mabou isolation (no churchParcel instance or module load)');
  } finally { await p.close(); }
}

// 2. Desktop (1280x720): Start via ?trip=church-parcel, Places click, Climb, Delivery, Water Escape dismiss, Start Over.
{
  const startUrl = `${justOrigin}/judique?site=just&trip=church-parcel&q=high&weather=clear`;
  const p = await openPage(startUrl, 1280, 720, false);
  try {
    await assertJustTextClean(p, 'desktop title');
    await startFromTitle(p);
    await quiet(p);
    const startState = await p.read(`({
      area: mmm.area.id,
      vehicle: mmm.vehicleId,
      active: mmm.churchParcel?.active,
      carriedVisible: !!mmm.churchParcel?.carriedMesh?.visible,
      hudHidden: document.getElementById('churchParcelHud')?.hidden,
      hudText: document.getElementById('churchParcelHud')?.textContent ?? '',
    })`);
    assert.equal(startState.area, 'judique');
    assert.equal(startState.vehicle, 'sxs');
    assert.equal(startState.active, true);
    assert.equal(startState.carriedVisible, true, '3D parcel attached to SxS rear rack');
    assert.equal(startState.hudHidden, false, 'mission HUD visible');
    assert.match(startState.hudText, /River Denys Road/, 'HUD guides onto River Denys Road');
    await assertJustTextClean(p, 'desktop start HUD');
    await p.shot('start-desktop');

    // Trigger water soft-fail and verify Escape dismisses cleanly without teleporting back to store.
    const posBeforeWater = await p.read(`({ x: mmm.vehicle.x, z: mmm.vehicle.z })`);
    await p.read(`(()=>{
      mmm.vehicle.x += 120;
      mmm.churchParcel.update(0.05, { x: mmm.vehicle.x, z: mmm.vehicle.z, speed: 0, vy: 0, airborne: false, sunk: 1 }, mmm.vehicleId, true, 'keyboard');
    })()`);
    for (let i = 0; i < 20 && !await p.read('mmm.churchParcel?.modalBusy'); i++) await sleep(100);
    assert.equal(await p.read(`document.getElementById('churchParcelTitle')?.textContent`), 'The hymnals took a swim', 'water soft-fail card opens');
    await p.read(`document.getElementById('churchParcelModal').dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))`);
    await sleep(250);
    const afterEsc = await p.read(`({ modalBusy: mmm.churchParcel.modalBusy, active: mmm.churchParcel.active, dx: Math.abs(mmm.vehicle.x - (${posBeforeWater.x} + 120)) })`);
    assert.equal(afterEsc.modalBusy, false, 'Escape closes water modal');
    assert.equal(afterEsc.active, false, 'Escape cancels mission');
    assert.ok(afterEsc.dx < 5, `Escape dismisses in place without teleporting (dx=${afterEsc.dx})`);

    // Click "Parcel to the mountain church" inside the real Places dialog in Judique.
    await p.read(`document.getElementById('placesButton').click()`);
    await sleep(250);
    await p.read(`document.querySelector('#placesList [data-place="church-parcel"]').click()`);
    await sleep(450);
    const afterPlaces = await p.read(`({ active: mmm.churchParcel?.active, carried: !!mmm.churchParcel?.carriedMesh?.visible, panelHidden: document.getElementById('placesPanel')?.hidden })`);
    assert.deepEqual(afterPlaces, { active: true, carried: true, panelHidden: true }, 'Places mission click restarts mission in SxS');
    console.log('PASS desktop start, water Escape dismiss & Places click:', startState.hudText);
  } finally { await p.close(); }

  // Climb on River Denys Road rough mountain track + Delivery at church steps.
  const climbUrl = `${justOrigin}/judique?site=just&trip=church-parcel-climb&q=high&weather=clear`;
  const climb = await openPage(climbUrl, 1280, 720, false);
  try {
    await startFromTitle(climb);
    await quiet(climb);
    await climb.read(`(()=>{
      const v = mmm.vehicle;
      for (let i = 0; i < 60; i++) mmm.terrain.withGroundContact(v, () => v.update(1/60, { throttle: 0.75, steer: 0, handbrake: false }));
    })()`);
    await sleep(450);
    const climbState = await climb.read(`({
      active: mmm.churchParcel?.active,
      carriedVisible: !!mmm.churchParcel?.carriedMesh?.visible,
      hudText: document.getElementById('churchParcelHud')?.textContent ?? '',
      remaining: Number(document.getElementById('churchParcelHud')?.dataset.remaining ?? -1),
    })`);
    assert.equal(climbState.active, true);
    assert.equal(climbState.carriedVisible, true);
    assert.ok(climbState.remaining > 3500 && climbState.remaining < 4600, `climb remaining ~4.2 km (${climbState.remaining})`);
    await assertJustTextClean(climb, 'desktop climb HUD');
    await climb.shot('climb-desktop');

    // Move SxS to the church gravel lot beside the tower steps (mark non-recordable so test jump does not claim a 0:01 best).
    await climb.read(`(()=>{
      mmm.churchParcel.state.recordable = false;
      const c = mmm.church.site.world(8.5, 9.5);
      mmm.vehicle.place(c.x, c.z, 2.35);
      mmm.vehicle.vx = mmm.vehicle.vz = mmm.vehicle.speed = 0;
    })()`);
    for (let i = 0; i < 120 && !await climb.read('mmm.church?.triangles > 0'); i++) await sleep(250);
    await quiet(climb);
    for (let i = 0; i < 40 && !await climb.read('mmm.churchParcel?.modalBusy'); i++) await sleep(150);
    const deliveryState = await climb.read(`({
      modalBusy: !!mmm.churchParcel?.modalBusy,
      title: document.getElementById('churchParcelTitle')?.textContent ?? '',
      cardText: document.getElementById('churchParcelCard')?.innerText ?? '',
      carriedVisible: !!mmm.churchParcel?.carriedMesh?.visible,
      droppedVisible: !!mmm.churchParcel?.droppedMesh?.visible,
    })`);
    assert.equal(deliveryState.modalBusy, true, 'delivery completion card opened');
    assert.equal(deliveryState.title, 'Parcel at the mountain church');
    assert.equal(deliveryState.carriedVisible, false, 'parcel detached from SxS on delivery');
    assert.equal(deliveryState.droppedVisible, true, 'delivered parcel visible beside church steps');
    assert.doesNotMatch(deliveryState.cardText, /New best/, 'non-recordable jump omits New best');
    await assertJustTextClean(climb, 'desktop delivery card');
    await climb.shot('delivery-desktop');

    await climb.read(`document.getElementById('churchParcelPrimary').click()`);
    await sleep(350);
    assert.equal(await climb.read('mmm.churchParcel.modalBusy'), false, 'Keep exploring closes modal');
    assert.equal(await climb.read('mmm.churchParcel.droppedMesh.visible'), true, 'delivered parcel stays by steps');
    console.log('PASS desktop climb & delivery:', deliveryState.title);
  } finally { await climb.close(); }

  // In-place mission start (no initial ?trip=) -> Settings Weather Apply reloads with driveAt AND keeps parcel active (non-recordable).
  const inPlaceWeather = await openPage(`${justOrigin}/judique?site=just&vehicle=sxs&q=low&weather=clear`, 1280, 720, false);
  try {
    await startFromTitle(inPlaceWeather);
    await quiet(inPlaceWeather);
    assert.equal(await inPlaceWeather.read('mmm.churchParcel?.active'), false, 'plain SxS visit starts idle');
    await inPlaceWeather.read(`(()=>{
      document.getElementById('placesButton').click();
      const btn = [...document.querySelectorAll('#placesPanel button')].find(b => /Parcel to the mountain church/i.test(b.textContent || ''));
      if (!btn) throw new Error('church parcel Places button missing');
      btn.click();
    })()`);
    await sleep(350);
    const beforeReload = await inPlaceWeather.read(`(()=>{
      const v = mmm.terrain.manifest.village;
      mmm.vehicle.place(627698.7 - v[0], v[1] - 5080191.29, 1.13);
      mmm.vehicle.vx = mmm.vehicle.vz = mmm.vehicle.speed = 0;
      return { active: mmm.churchParcel?.active, search: location.search };
    })()`);
    assert.equal(beforeReload.active, true, 'in-place Places start activates parcel');
    assert.match(beforeReload.search, /trip=church-parcel/, 'in-place start syncs trip=church-parcel to URL');
    // Trigger real Settings -> Weather -> Apply reload.
    await inPlaceWeather.read(`(()=>{
      document.getElementById('gear').click();
      const ws = document.getElementById('weatherSet');
      ws.open = true;
      const sel = ws.querySelector('select');
      sel.value = 'overcast';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      ws.querySelector('form').requestSubmit();
    })()`);
    await sleep(800);
    await waitReady(inPlaceWeather.read, 'weather-apply reload', inPlaceWeather.errors);
    await startFromTitle(inPlaceWeather);
    await quiet(inPlaceWeather);
    const dState = await inPlaceWeather.read(`({
      active: mmm.churchParcel?.active,
      recordable: mmm.churchParcel?.state?.recordable,
      weather: new URLSearchParams(location.search).get('weather'),
      e: mmm.vehicle.x + mmm.terrain.manifest.village[0],
      n: mmm.terrain.manifest.village[1] - mmm.vehicle.z,
    })`);
    assert.equal(dState.active, true, 'Weather Apply reload keeps in-place mission active');
    assert.equal(dState.recordable, false, 'Weather Apply reload excludes run from best-time record');
    assert.equal(dState.weather, 'overcast', 'Weather Apply applied new weather');
    assert.ok(Math.hypot(dState.e - 627698.7, dState.n - 5080191.29) < 25, `Weather Apply preserved position (${dState.e.toFixed(1)}, ${dState.n.toFixed(1)})`);
    console.log('PASS in-place start -> Weather Apply reload preserves parcel and position');
  } finally { await inPlaceWeather.close(); }

  // Store counter pickup in Judique mail mode: failed Enter never ends shift, controller Y picks up & swaps to SxS,
  // 18:00 closing time holds while carrying, controller B closes modal safely, Start Over resets.
  const mailStore = await openPage(`${origin}/?area=judique&mode=mail&vehicle=car&q=low&weather=clear`, 1280, 720, false);
  try {
    await startFromTitle(mailStore);
    await sleep(400);
    // Normal mail shift starts in the loading bay; exit it as a player does before driving to the Judique store.
    await mailStore.read(`(()=>{ if (mmm.interiors?.busy) mmm.interiors.closeForDay(); })()`);
    await quiet(mailStore);
    await mailStore.read(`(()=>{
      const v = mmm.terrain.manifest.village;
      mmm.vehicle.placeAt(617127.24 - v[0], v[1] - 5081475.06, 3.0);
      mmm.vehicle.vx = mmm.vehicle.vz = mmm.vehicle.speed = 0;
    })()`);
    await quiet(mailStore);
    // In Judique mail mode the store counter door prompt shows first (one at a time); dismissing it reveals the parcel card.
    for (let i = 0; i < 30 && !await mailStore.read("!!document.getElementById('doorPrompt') && !document.getElementById('doorPrompt').hidden"); i++) await sleep(150);
    assert.equal(await mailStore.read('!!mmm.churchParcel?.promptVisible'), false, 'parcel prompt stays hidden while store counter prompt is shown in mail mode');
    await mailStore.read("document.querySelector('#doorPrompt .doorDismiss')?.click()");
    for (let i = 0; i < 30 && !await mailStore.read('mmm.churchParcel?.promptVisible'); i++) await sleep(150);
    assert.equal(await mailStore.read('mmm.gameMode'), 'mail', 'booted in Judique mail mode');
    const mailPromptInfo = await mailStore.read(`({ promptVisible: !!mmm.churchParcel?.promptVisible, phase: mmm.churchParcel?.state?.phase, dismissed: mmm.churchParcel?.state?.pickupDismissed, ride: mmm.vehicleId, airborne: mmm.vehicle.airborne, sunk: mmm.vehicle.sunk, speed: mmm.vehicle.speed, ended: mmm.shift?.ended, interiors: mmm.interiors?.busy })`);
    assert.equal(mailPromptInfo.promptVisible, true, `store pickup prompt shows in Judique mail mode: ${JSON.stringify(mailPromptInfo)}`);
    // Simulate a blocked swap (airborne): pressing Enter must NOT end the mail shift.
    await mailStore.read(`(()=>{ mmm.vehicle.airborne = true; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', bubbles: true })); })()`);
    await sleep(200);
    assert.equal(await mailStore.read('mmm.shift.ended'), false, 'Enter on pickup prompt never falls through to shift.end()');
    // Controller Y (button 3) triggers pickup & swaps in-place to SxS.
    await mailStore.read(`(()=>{
      mmm.vehicle.airborne = false;
      const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
      window.__padButtons = buttons;
      const pad = { connected: true, index: 0, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] });
      window.dispatchEvent(new Event('gamepadconnected'));
    })()`);
    await sleep(100);
    await mailStore.read(`(()=>{ window.__padButtons[3].pressed = true; window.__padButtons[3].value = 1; })()`);
    await sleep(250);
    await mailStore.read(`(()=>{ window.__padButtons[3].pressed = false; window.__padButtons[3].value = 0; })()`);
    await sleep(300);
    const afterMailTake = await mailStore.read(`({ vehicle: mmm.vehicleId, active: mmm.churchParcel?.active, carried: !!mmm.churchParcel?.carriedMesh?.visible })`);
    assert.deepEqual(afterMailTake, { vehicle: 'sxs', active: true, carried: true }, 'controller Y pickup in Judique mail mode swaps in-place to SxS');
    // Closing time (18:00) must NOT cut off the mission while carrying, yet Shift.update still ticks photoCooldown/HUD/ruts.
    await mailStore.read(`(()=>{ mmm.shift.elapsed = mmm.shift.duration - 0.15; mmm.shift.photoCooldown = 0.25; })()`);
    await sleep(600);
    const clockHold = await mailStore.read(`({ ended: mmm.shift.ended, elapsed: mmm.shift.elapsed, duration: mmm.shift.duration, photoCooldown: mmm.shift.photoCooldown })`);
    assert.equal(clockHold.ended, false, 'mail shift closing time does not cut off active mountain church mission');
    assert.ok(clockHold.elapsed < clockHold.duration, `shift clock held below duration (${clockHold.elapsed} < ${clockHold.duration})`);
    assert.equal(clockHold.photoCooldown, 0, 'Shift.update keeps ticking photoCooldown while clockHold is active');
    // Controller B (button 1) safely dismisses #churchParcelModal without teleporting.
    const posBeforeBack = await mailStore.read(`({ x: mmm.vehicle.x, z: mmm.vehicle.z })`);
    await mailStore.read(`(()=>{
      mmm.churchParcel.update(0.05, { x: mmm.vehicle.x, z: mmm.vehicle.z, speed: 0, vy: 0, airborne: false, sunk: 1, surfaceName: 'water' }, mmm.vehicleId, true, 'gamepad');
    })()`);
    assert.equal(await mailStore.read('mmm.churchParcel.modalBusy'), true, 'water modal opened before gamepad Back check');
    await mailStore.read(`(()=>{ window.__padButtons[1].pressed = true; window.__padButtons[1].value = 1; })()`);
    await sleep(250);
    await mailStore.read(`(()=>{ window.__padButtons[1].pressed = false; window.__padButtons[1].value = 0; })()`);
    await sleep(150);
    const afterBack = await mailStore.read(`({ modalBusy: mmm.churchParcel.modalBusy, x: mmm.vehicle.x, z: mmm.vehicle.z })`);
    assert.equal(afterBack.modalBusy, false, 'controller B closes churchParcelModal');
    assert.ok(Math.hypot(afterBack.x - posBeforeBack.x, afterBack.z - posBeforeBack.z) < 2, 'controller B dismisses without teleporting');
    // Re-start carry, move halfway up River Denys Road, apply Weather in mail mode -> keeps position & parcel active; then Start Over resets.
    await mailStore.read(`(()=>{
      mmm.churchParcel.beginCarry('store', true);
      const v = mmm.terrain.manifest.village;
      mmm.vehicle.place(627698.7 - v[0], v[1] - 5080191.29, 1.13);
      mmm.vehicle.vx = mmm.vehicle.vz = mmm.vehicle.speed = 0;
      document.getElementById('gear').click();
      const ws = document.getElementById('weatherSet');
      ws.open = true;
      const sel = ws.querySelector('select');
      sel.value = 'overcast';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      ws.querySelector('form').requestSubmit();
    })()`);
    await sleep(800);
    await waitReady(mailStore.read, 'mail-mode weather-apply reload', mailStore.errors);
    await startFromTitle(mailStore);
    await quiet(mailStore);
    const afterMailWeather = await mailStore.read(`({
      mode: mmm.gameMode,
      vehicle: mmm.vehicleId,
      active: mmm.churchParcel?.active,
      recordable: mmm.churchParcel?.state?.recordable,
      interiors: !!mmm.interiors?.busy,
      e: mmm.vehicle.x + mmm.terrain.manifest.village[0],
      n: mmm.terrain.manifest.village[1] - mmm.vehicle.z,
    })`);
    assert.equal(afterMailWeather.mode, 'mail', 'mail-mode Weather Apply stays in mail mode');
    assert.equal(afterMailWeather.vehicle, 'sxs', 'mail-mode Weather Apply keeps SxS');
    assert.equal(afterMailWeather.active, true, 'mail-mode Weather Apply keeps parcel active');
    assert.equal(afterMailWeather.recordable, false, 'mail-mode Weather Apply marks run non-recordable');
    assert.equal(afterMailWeather.interiors, false, 'mail-mode Weather Apply with active church parcel skips depot auto-load');
    assert.ok(Math.hypot(afterMailWeather.e - 627698.7, afterMailWeather.n - 5080191.29) < 25, `mail-mode Weather Apply preserved position (${afterMailWeather.e.toFixed(1)}, ${afterMailWeather.n.toFixed(1)})`);
    await mailStore.read(`document.getElementById('startOver').click()`);
    await sleep(300);
    assert.equal(await mailStore.read('mmm.churchParcel.active'), false, 'Start Over resets active mission');
    assert.doesNotMatch(await mailStore.read('location.search'), /trip=church-parcel/, 'Start Over clears synced trip param');
    console.log('PASS Judique mail mode controller Y/B, clockHold+photoCooldown, Weather Apply & Start Over reset');
  } finally { await mailStore.close(); }
}

// 3. Phone (390x844, touch=1, q=low): Start, Climb, Delivery + HUD overlap check.
{
  const startPhone = await openPage(`${justOrigin}/judique?site=just&trip=church-parcel&touch=1&q=low&weather=clear`, 390, 844, true);
  try {
    await assertJustTextClean(startPhone, 'phone title');
    await startFromTitle(startPhone);
    await quiet(startPhone);
    const layout = await startPhone.read(`(()=>{
      const h = document.getElementById('churchParcelHud');
      const r = h.getBoundingClientRect();
      const ids = ['hud','miniMap','placesButton','gear','tcTrack','tcGo','tcBrake'];
      const overlap = ids.filter(id => {
        const e = document.getElementById(id);
        if (!e || e.hidden) return false;
        const b = e.getBoundingClientRect();
        if (b.width <= 0 || b.height <= 0) return false;
        return r.left < b.right - 1 && r.right > b.left + 1 && r.top < b.bottom - 1 && r.bottom > b.top + 1;
      });
      return {
        hidden: h.hidden,
        parent: h.parentElement?.id,
        fits: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 && r.width > 0 && r.height > 0,
        overlap,
        text: h.textContent,
      };
    })()`);
    assert.equal(layout.hidden, false, 'phone mission HUD visible');
    assert.equal(layout.parent, 'phoneStatus', 'phone mission HUD mounts inside #phoneStatus');
    assert.equal(layout.fits, true, `phone HUD fits viewport: ${JSON.stringify(layout)}`);
    assert.deepEqual(layout.overlap, [], `phone HUD overlaps no controls: ${JSON.stringify(layout)}`);
    await startPhone.shot('start-phone');
    console.log('PASS phone start 390x844:', layout.text);
  } finally { await startPhone.close(); }

  const climbPhone = await openPage(`${justOrigin}/judique?site=just&trip=church-parcel-climb&touch=1&q=low&weather=clear`, 390, 844, true);
  try {
    await startFromTitle(climbPhone);
    await quiet(climbPhone);
    await climbPhone.shot('climb-phone');

    await climbPhone.read(`(()=>{
      mmm.churchParcel.state.recordable = false;
      const c = mmm.church.site.world(8.5, 9.5);
      mmm.vehicle.place(c.x, c.z, 2.35);
      mmm.vehicle.vx = mmm.vehicle.vz = mmm.vehicle.speed = 0;
    })()`);
    for (let i = 0; i < 120 && !await climbPhone.read('mmm.church?.triangles > 0'); i++) await sleep(250);
    await quiet(climbPhone);
    for (let i = 0; i < 40 && !await climbPhone.read('mmm.churchParcel?.modalBusy'); i++) await sleep(150);
    const modalFit = await climbPhone.read(`(()=>{
      const c = document.getElementById('churchParcelCard').getBoundingClientRect();
      const b = document.getElementById('churchParcelPrimary').getBoundingClientRect();
      return { fits: c.left >= 0 && c.right <= innerWidth + 1 && c.top >= 0 && c.bottom <= innerHeight + 1, btnH: b.height };
    })()`);
    assert.equal(modalFit.fits, true, `phone delivery card fits 390x844: ${JSON.stringify(modalFit)}`);
    assert.ok(modalFit.btnH >= 44, `phone primary button >= 44 px (${modalFit.btnH})`);
    await climbPhone.shot('delivery-phone');
    console.log('PASS phone climb + delivery 390x844');
  } finally { await climbPhone.close(); }
}

exitCheck();
