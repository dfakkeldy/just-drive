// Real-browser verification of seamless area crossings and Nova Scotia highway guide signs:
// 1. Drives across Highway 19 from Judique into Port Hood and captures the first settled arrival
//    pose, carried speed, live weather/clock, radio station, vehicle, open arrival gate and no title card.
// 2. Verifies the Just Drive host path (/judique?site=just -> /porthood with no area= query).
// 3. Drives to Mabou's Highway 19 crossing in Mail mode on desktop, phone portrait (390x844) and
//    phone landscape (844x390), verifying unclipped buttons, shift safety, vehicle=car preservation
//    over saved localStorage SxS, and real button click-through into Port Hood.
// 4. Captures evidence pictures of 3 named crossing signs (desktop HIGH + phone LOW) and asserts
//    each named sign is built and within PHONE_CAP draw calls and triangles.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cdp, cdpFetch, sleep } from './cdp.mjs';
import { PHONE_CAP } from './frame-budget-policy.mjs';
import { AREA_CROSSINGS } from '../web/src/area-crossings-data.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [, , out, firstUrl] = process.argv;
const origin = new URL(firstUrl).origin;
const port = process.env.CDP_PORT ?? '9471';
mkdirSync(out, { recursive: true });

function angleDiffDeg(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

async function openTab(width = 1280, height = 720, mobile = false) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl, { deadline: 180_000 });
  const { send } = c;
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile,
  });
  const readSafe = async (expression) => {
    try {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      return r.result?.result?.value;
    } catch {
      return undefined;
    }
  };
  const waitReady = async (expectedArea, timeoutMs = 120_000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const st = await readSafe(`(() => ({
        ready: document.documentElement?.dataset?.mmmReady === 'true',
        area: window.mmm?.area?.id ?? null,
        pending: window.mmm?.terrain?.pending ?? -1,
      }))()`);
      if (st?.ready && (!expectedArea || st.area === expectedArea)) return st;
      await sleep(200);
    }
    throw new Error(`Timed out waiting for ${expectedArea ?? 'page'} to settle`);
  };
  const shot = async (name) => {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${out}/${name}`, Buffer.from(res.result.data, 'base64'));
  };
  const close = async () => {
    try { await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`); }
    finally { c.close(); }
  };
  return { send, readSafe, waitReady, shot, close, c };
}

// 1. Live crossing drive: Judique -> Port Hood on Highway 19 (preserving vehicle=sxs, weather=overcast, time=15:30, radio & carried speed).
{
  const tab = await openTab(1280, 720, false);
  try {
    const startUrl = `${origin}/?area=judique&mode=explore&vehicle=sxs&weather=overcast&playerDate=2026-10-10&playerTime=15:30&at=618335.9,5086783.3,21.2`;
    await tab.send('Page.navigate', { url: startUrl });
    await tab.waitReady('judique');

    // Wait briefly for radio manifest to finish loading if present, then tune to a distinct station to verify carry-over.
    await sleep(500);
    const before = await tab.readSafe(`(() => {
      const { edge, vehicle, terrain, area, vehicleId, radio } = window.mmm;
      let tunedBefore = null;
      if (radio) {
        const dials = (radio.stations ?? []).map(s => s.dial).filter(Boolean);
        const pick = dials.find(d => d !== radio.tunedDial) ?? radio.tunedDial ?? null;
        if (pick && pick !== radio.tunedDial) radio.tuneTemporarily(pick);
        tunedBefore = radio.tunedDial ?? null;
      }
      const [ve, vn] = terrain.manifest.village;
      const gates = edge.gateSummary();
      const h19 = gates.find(g => g.to === 'porthood' && Math.hypot((g.wallX + ve) - 618353.3, (vn - g.wallZ) - 5086828.0) < 5);
      // Sample 160 m past the Judique -> Port Hood line (outside Judique's mid edge) to prove fine neighbour terrain is drawn before crossing.
      const hRad = 21.2 * Math.PI / 180;
      const pastX = (618353.3 + Math.sin(hRad) * 160) - ve;
      const pastZ = vn - (5086828.0 + Math.cos(hRad) * 160);
      const beforeX = (618353.3 - Math.sin(hRad) * 5) - ve;
      const beforeZ = vn - (5086828.0 - Math.cos(hRad) * 5);
      const afterX = (618353.3 + Math.sin(hRad) * 5) - ve;
      const afterZ = vn - (5086828.0 + Math.cos(hRad) * 5);
      return {
        area: area.id,
        vehicleId,
        crossingCount: edge.crossingCount,
        openGateCount: edge.openGateCount,
        h19,
        drawnPast: terrain.drawnLevelAt(pastX, pastZ),
        expPast: terrain.expectedLevelAt(pastX, pastZ),
        hBefore: terrain.heightAt(beforeX, beforeZ),
        hAfter: terrain.heightAt(afterX, afterZ),
        radioDial: tunedBefore,
        e: vehicle.x + ve,
        n: vn - vehicle.z,
      };
    })()`);
    assert.equal(before.area, 'judique');
    assert.equal(before.vehicleId, 'sxs');
    assert.ok(before.crossingCount >= 8, `Judique crossingCount=${before.crossingCount}`);
    assert.ok(before.h19?.open && before.h19?.signBuilt && !before.h19?.barricadeBuilt, `Judique H19 gate state: ${JSON.stringify(before.h19)}`);
    assert.ok(
      before.drawnPast !== null && before.drawnPast >= 7,
      `Requirement A: Judique -> Port Hood H19 past-line terrain drawn at fine level >= 7 (got L${before.drawnPast}, exp L${before.expPast})`,
    );
    assert.ok(
      Number.isFinite(before.hBefore) && Number.isFinite(before.hAfter) && Math.abs(before.hBefore - before.hAfter) < 2.0,
      `Requirement A: smooth height across H19 line (before=${before.hBefore}, after=${before.hAfter})`,
    );
    await tab.shot('crossing-before.png');

    // Install a frame-0 document monitor BEFORE crossing so initial paints on the arrival document are never missed.
    await tab.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const mon = { bootVisibleFrames: 0, curtainMountedEarly: false, samples: 0 };
        window.__mmmCrossingMonitor = mon;
        const sample = () => {
          mon.samples++;
          const b = document.getElementById('boot');
          if (b && getComputedStyle(b).display !== 'none') mon.bootVisibleFrames++;
          if (document.getElementById('crossingCurtain')) mon.curtainMountedEarly = true;
        };
        document.addEventListener('DOMContentLoaded', sample, { once: true });
        const step = () => { sample(); if (mon.samples < 40) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      })()`,
    });

    // Hold ArrowUp to drive the real SxS under the PORT HOOD sign and across the Judique -> Port Hood line.
    await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
    let crossedHref = null;
    const crossDeadline = Date.now() + 25_000;
    while (Date.now() < crossDeadline) {
      const href = await tab.readSafe('location.href');
      if (typeof href === 'string' && href.includes('area=porthood')) {
        crossedHref = href;
        break;
      }
      await sleep(100);
    }
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 }).catch(() => {});
    assert.ok(crossedHref, 'driving across Judique Highway 19 must navigate into Port Hood');

    const arrivedUrl = new URL(crossedHref);
    assert.equal(arrivedUrl.searchParams.get('area'), 'porthood');
    assert.equal(arrivedUrl.searchParams.get('mode'), 'explore');
    assert.equal(arrivedUrl.searchParams.get('vehicle'), 'sxs', 'vehicle preserved across crossing');
    assert.equal(arrivedUrl.searchParams.get('weather'), 'overcast', 'weather preserved across crossing');
    assert.equal(arrivedUrl.searchParams.get('playerDate'), '2026-10-10', 'date preserved across crossing');
    assert.equal(arrivedUrl.searchParams.get('playerTime'), '15:30', 'time preserved across crossing');
    const driveAt = arrivedUrl.searchParams.get('driveAt')?.split(',').map(Number);
    assert.ok(driveAt && driveAt.length === 3 && driveAt.every(Number.isFinite), `valid driveAt: ${arrivedUrl.searchParams.get('driveAt')}`);
    const isShoreOverlap = driveAt[1] < 5086948;
    const expectedArrive = isShoreOverlap ? { e: 618355.65, n: 5086834.09, hdg: 21.6 } : { e: 618419.3, n: 5087090.0, hdg: 3.0 };
    assert.ok(Math.hypot(driveAt[0] - expectedArrive.e, driveAt[1] - expectedArrive.n) < 3, `driveAt matches Port Hood H19 arrival: ${driveAt}`);
    assert.ok(angleDiffDeg(driveAt[2], expectedArrive.hdg) < 5, `driveAt heading matches Port Hood H19: ${driveAt[2]}`);

    // Capture the FIRST revealed arrival pose and carried speed right as the crossing curtain releases (Requirement B):
    // Assert #boot dark loading screen is never shown, curtain holds until ground under car & road ahead are drawn,
    // and car does not drift/fall while held.
    let firstSettled = null;
    let bootVisibleCount = 0;
    let prematureReveal = null;
    const settleDeadline = Date.now() + 90_000;
    while (Date.now() < settleDeadline) {
      const snap = await tab.readSafe(`(() => {
        const bootEl = document.getElementById('boot');
        const bootVisible = Boolean(bootEl && getComputedStyle(bootEl).display !== 'none');
        const curtainEl = document.getElementById('crossingCurtain');
        const curtainVisible = Boolean(curtainEl && getComputedStyle(curtainEl).display !== 'none');
        const m = window.mmm;
        if (!m || m.area?.id !== 'porthood' || !m.vehicle || !m.terrain?.manifest) {
          return { booted: false, bootVisible, curtainVisible };
        }
        const { edge, vehicle, terrain, area, vehicleId, areaCrossings } = m;
        const [ve, vn] = terrain.manifest.village;
        const groundReady = terrain.surfaceAt(vehicle.x, vehicle.z)?.level !== undefined && !vehicle.awaitingGround;
        const drawnUnder = terrain.drawnLevelAt(vehicle.x, vehicle.z);
        const ux = Math.sin(vehicle.heading), uz = -Math.cos(vehicle.heading);
        const drawnAhead85 = terrain.drawnLevelAt(vehicle.x + ux * 85, vehicle.z + uz * 85);
        const drawnAhead150 = terrain.drawnLevelAt(vehicle.x + ux * 150, vehicle.z + uz * 150);
        const e = vehicle.x + ve, n = vn - vehicle.z;
        const headingDeg = ((vehicle.heading * 180 / Math.PI) % 360 + 360) % 360;
        const weatherSel = document.querySelector('#weatherSet select[aria-label="Weather"]');
        const dateInp = document.querySelector('#weatherSet input[type="date"]');
        const timeInp = document.querySelector('#weatherSet input[type="time"]');
        const phSouthN = terrain.manifest.mid[1];
        const gateRef = phSouthN <= 5082852 ? [617298.6, 5082972.0] : [618418.2, 5087068.0];
        const h19South = edge.gateSummary().find(g => g.to === 'judique' && Math.hypot((g.wallX + ve) - gateRef[0], (vn - g.wallZ) - gateRef[1]) < 5);
        return {
          booted: true,
          bootVisible,
          curtainVisible,
          groundReady,
          drawnUnder,
          drawnAhead85,
          drawnAhead150,
          carryPending: areaCrossings?.carriedSpeedPending ?? 0,
          speed: vehicle.speed,
          area: area.id,
          vehicleId,
          phSouthN,
          e, n,
          headingDeg,
          roadName: vehicle.roadName,
          atEdge: vehicle.atEdge,
          hasTitleCard: Boolean(document.getElementById('title')),
          liveWeather: weatherSel?.value ?? null,
          liveDate: dateInp?.value ?? null,
          liveTime: timeInp?.value?.slice(0, 5) ?? null,
          h19South,
        };
      })()`);
      if (snap?.bootVisible) bootVisibleCount++;
      if (snap?.booted && !snap.curtainVisible) {
        if (!snap.groundReady || snap.drawnUnder === null || snap.drawnUnder < 7 || snap.drawnAhead85 === null || snap.drawnAhead85 < 7) {
          prematureReveal = { drawnUnder: snap.drawnUnder, drawnAhead85: snap.drawnAhead85, drawnAhead150: snap.drawnAhead150, groundReady: snap.groundReady };
        }
        if (snap.groundReady && snap.carryPending === 0) {
          firstSettled = snap;
          break;
        }
      }
      await sleep(30);
    }
    const earlyMon = await tab.readSafe('window.__mmmCrossingMonitor ?? null');
    assert.ok(earlyMon && earlyMon.samples >= 1, `Requirement B: frame-0 crossing monitor recorded initial paints (${JSON.stringify(earlyMon)})`);
    assert.equal(earlyMon.bootVisibleFrames, 0, `Requirement B: #boot dark loading screen must never paint at frame 0 (seen ${earlyMon.bootVisibleFrames} frames)`);
    assert.equal(earlyMon.curtainMountedEarly, true, 'Requirement B: #crossingCurtain mounted before first paint on arrival');
    assert.equal(bootVisibleCount, 0, `Requirement B: #boot dark loading screen must never appear during crossing (seen ${bootVisibleCount} times)`);
    assert.equal(prematureReveal, null, `Requirement B: curtain must not reveal before fine ground & road ahead are drawn (${JSON.stringify(prematureReveal)})`);
    assert.ok(firstSettled, 'Port Hood arrival ground settled');
    assert.ok(firstSettled.drawnUnder >= 7 && firstSettled.drawnAhead85 >= 7 && firstSettled.drawnAhead150 >= 6, `Requirement B: revealed with fine ground under car (L${firstSettled.drawnUnder}) and road ahead (L${firstSettled.drawnAhead85}, L${firstSettled.drawnAhead150})`);
    assert.equal(firstSettled.area, 'porthood', 'Port Hood loaded');
    assert.equal(firstSettled.vehicleId, 'sxs', 'SxS preserved after arrival');
    assert.equal(firstSettled.hasTitleCard, false, 'seamless crossing skips title card');
    assert.equal(firstSettled.atEdge, false, 'arrival is inside playable bounds, not pinned at edge');
    assert.equal(firstSettled.liveWeather, 'overcast', `live weather UI reflects overcast (got ${firstSettled.liveWeather})`);
    assert.equal(firstSettled.liveDate, '2026-10-10', `live date UI reflects 2026-10-10 (got ${firstSettled.liveDate})`);
    assert.equal(firstSettled.liveTime, '15:30', `live time UI reflects 15:30 (got ${firstSettled.liveTime})`);
    assert.ok(firstSettled.speed > 2.0, `carried forward speed preserved on settled vehicle (settled=${firstSettled.speed.toFixed(1)} m/s)`);
    assert.equal(isShoreOverlap, firstSettled.phSouthN <= 5082852, 'Judique crossing matched served Port Hood southern mid bound');
    assert.ok(Math.hypot(firstSettled.e - expectedArrive.e, firstSettled.n - expectedArrive.n) < 18, `first settled pose within 18 m of Port Hood H19 arrival: (${firstSettled.e.toFixed(1)}, ${firstSettled.n.toFixed(1)})`);
    assert.ok(firstSettled.n >= (isShoreOverlap ? 5086830 : 5087085), `car stays north of arrival line: N=${firstSettled.n.toFixed(1)}`);
    assert.ok(angleDiffDeg(firstSettled.headingDeg, expectedArrive.hdg) < 12, `first settled heading aligned with Highway 19 north: ${firstSettled.headingDeg.toFixed(1)}°`);
    assert.ok(firstSettled.h19South?.open && !firstSettled.h19South?.barricadeBuilt, `Port Hood southern Highway 19 gate is open: ${JSON.stringify(firstSettled.h19South)}`);

    await tab.waitReady('porthood');
    // Verify live road name and radio dial preservation once settled.
    const afterFull = await tab.readSafe(`(() => ({
      roadName: window.mmm?.vehicle?.roadName ?? null,
      radioDial: window.mmm?.radio?.tunedDial ?? null,
    }))()`);
    assert.equal(afterFull.roadName, 'Highway 19', `arrived on Highway 19 (got ${afterFull.roadName})`);
    if (before.radioDial) {
      assert.equal(afterFull.radioDial, before.radioDial, `radio station preserved (${before.radioDial} -> ${afterFull.radioDial})`);
    }
    await tab.shot('crossing-after.png');
    console.log(`PASS live crossing Judique -> Port Hood: firstSettled=(${firstSettled.e.toFixed(1)}, ${firstSettled.n.toFixed(1)}) hdg=${firstSettled.headingDeg.toFixed(1)}° speed=${firstSettled.speed.toFixed(1)}m/s weather=${firstSettled.liveWeather} time=${firstSettled.liveTime} radio=${afterFull.radioDial ?? 'off'}`);

    // 1b. Production #boot carrier check (artifact/page.html inline script on a real #boot element):
    //     Proves #boot is hidden synchronously before first paint when mmm.crossing.frame is set,
    //     pre-boot errors remove the curtain and reveal #boot, and removing b.style.display='none' causes bootVisible > 0.
    const pageHtml = readFileSync(resolve(ROOT, 'artifact/page.html'), 'utf8');
    const bootDivMatch = pageHtml.match(/<div id="boot">[\s\S]*?<\/div><\/div>/);
    const inlineScriptMatch = pageHtml.match(/<script>\(\(\)=>\{try\{const r=sessionStorage\.getItem\('mmm\.crossing\.frame'\)[\s\S]*?<\/script>/);
    assert.ok(bootDivMatch && inlineScriptMatch, 'artifact/page.html contains #boot and inline crossing-curtain script');
    const carrierCheck = await tab.readSafe(`(() => {
      const runHarness = (scriptHtml, fireError) => {
        const frame = document.createElement('iframe');
        frame.src = '/?area=porthood&driveAt=618355.65,5086834.09,21.6';
        document.body.appendChild(frame);
        try {
          const doc = frame.contentDocument;
          sessionStorage.setItem('mmm.crossing.frame', JSON.stringify({
            to: 'porthood', title: 'Entering Port Hood', subtitle: 'Highway 19',
            img: 'data:image/jpeg;base64,AAAA', ts: Date.now(),
          }));
          doc.open();
          doc.write('<!doctype html><html><body>' + ${JSON.stringify(bootDivMatch[0])} + scriptHtml + '</body></html>');
          doc.close();
          const win = frame.contentWindow;
          const b = doc.getElementById('boot');
          const c = doc.getElementById('crossingCurtain');
          const bootVisibleBefore = Boolean(b && win.getComputedStyle(b).display !== 'none');
          const curtainMounted = Boolean(c && c.querySelector('img')?.getAttribute('src')?.startsWith('data:image/'));
          let bootVisibleAfterError = null;
          let curtainAfterError = null;
          if (fireError) {
            win.dispatchEvent(new Event('error'));
            bootVisibleAfterError = Boolean(b && win.getComputedStyle(b).display !== 'none');
            curtainAfterError = Boolean(doc.getElementById('crossingCurtain'));
          }
          return { bootVisibleBefore, curtainMounted, bootVisibleAfterError, curtainAfterError };
        } finally {
          sessionStorage.removeItem('mmm.crossing.frame');
          frame.remove();
        }
      };
      const prod = runHarness(${JSON.stringify(inlineScriptMatch[0])}, true);
      const mutantFlash = runHarness(${JSON.stringify(inlineScriptMatch[0].replace("b.style.display='none'", "void b"))}, false);
      return { prod, mutantFlash };
    })()`);
    assert.equal(carrierCheck.prod.bootVisibleBefore, false, 'Production #boot carrier hides #boot synchronously before first paint');
    assert.equal(carrierCheck.prod.curtainMounted, true, 'Production #boot carrier mounts #crossingCurtain with data:image/ snapshot');
    assert.equal(carrierCheck.prod.bootVisibleAfterError, true, 'Pre-boot startup error reveals #boot instead of hiding behind frozen curtain');
    assert.equal(carrierCheck.prod.curtainAfterError, false, 'Pre-boot startup error removes #crossingCurtain');
    assert.equal(carrierCheck.mutantFlash.bootVisibleBefore, true, 'Injected boot-flash mutant is detected as bootVisibleBefore=true');
    console.log('PASS production #boot carrier: #boot hidden before first paint, pre-boot error recovery works, boot-flash mutant caught');
  } finally {
    await tab.close();
  }
}

// 2. Just Drive host path (/judique?site=just -> /porthood with no area= or mode= query).
{
  const tab = await openTab(1280, 720, false);
  try {
    const justOrigin = origin.replace('://127.0.0.1:', '://localhost:');
    const startUrl = `${justOrigin}/judique?site=just&at=618335.9,5086783.3,21.2`;
    await tab.send('Page.navigate', { url: startUrl });
    await tab.waitReady('judique');
    await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
    let justHref = null;
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      const href = await tab.readSafe('location.href');
      if (typeof href === 'string' && new URL(href).pathname === '/porthood') {
        justHref = href;
        break;
      }
      await sleep(120);
    }
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 }).catch(() => {});
    assert.ok(justHref, 'Just Drive host crosses from /judique to /porthood');
    const u = new URL(justHref);
    assert.equal(u.pathname, '/porthood');
    assert.equal(u.searchParams.get('area'), null, 'Just Drive omits ?area=');
    assert.equal(u.searchParams.get('mode'), null, 'Just Drive omits ?mode=');
    assert.ok(u.searchParams.get('driveAt'), 'Just Drive sets driveAt');
    await tab.waitReady('porthood');
    console.log(`PASS Just Drive host crossing: /judique -> ${u.pathname}?${u.searchParams}`);
  } finally {
    await tab.close();
  }
}

// 3. Mail mode safety + explicit Continue in Just Drive click-through (desktop + phone portrait + phone landscape).
async function checkMailModePrompt(label, width, height, mobile, clickThrough) {
  const tab = await openTab(width, height, mobile);
  try {
    // Seed a saved Explore ride ('sxs') in localStorage to prove Mail exit keeps vehicle=car instead of switching to SxS.
    const mailUrl = `${origin}/?mode=mail&at=616232.8,5096533.6,234.1${mobile ? '&q=low&touch=1' : ''}`;
    await tab.send('Page.navigate', { url: mailUrl });
    await tab.waitReady('mabou');
    await tab.readSafe(`(() => { try { localStorage.setItem('mmm.vehicle', 'sxs'); } catch {} return true; })()`);

    // Drive up to the Mabou Highway 19 border barricade.
    await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
    await sleep(2200);
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
    await sleep(450);

    const state = await tab.readSafe(`(() => {
      const { edge, area, gameMode, terrain } = window.mmm;
      const [ve, vn] = terrain.manifest.village;
      const h19 = edge.gateSummary().find(g => g.to === 'porthood' && Math.hypot((g.wallX + ve) - 616196.0, (vn - g.wallZ) - 5096506.6) < 5);
      const prompt = document.getElementById('crossingPrompt');
      const btn = document.getElementById('crossingContinueButton');
      const hint = document.getElementById('phoneHint');
      const rect = btn?.getBoundingClientRect();
      const hintRect = hint?.getBoundingClientRect();
      const hintOverflow = hint ? getComputedStyle(hint).overflowY : null;
      const cx = rect ? rect.left + rect.width / 2 : -1;
      const cy = rect ? rect.top + rect.height / 2 : -1;
      const topEl = rect && rect.width > 0 && rect.height > 0 ? document.elementFromPoint(cx, cy) : null;
      return {
        area: area.id,
        gameMode,
        h19,
        promptVisible: Boolean(prompt && !prompt.hidden),
        promptText: prompt?.textContent ?? '',
        buttonText: btn?.textContent ?? '',
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        rect: rect ? { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } : null,
        hintRect: hintRect ? { top: hintRect.top, bottom: hintRect.bottom } : null,
        hintOverflow,
        hitSelf: Boolean(topEl && (topEl === btn || btn?.contains(topEl))),
      };
    })()`);

    assert.equal(state.area, 'mabou', `${label}: Mail mode stayed in Mabou`);
    assert.equal(state.gameMode, 'mail');
    assert.ok(state.h19 && !state.h19.open && state.h19.signBuilt && state.h19.barricadeBuilt, `${label}: barricade stays closed behind guide sign`);
    assert.equal(state.promptVisible, true, `${label}: crossing prompt visible`);
    assert.match(state.promptText, /Route ends here/i);
    assert.equal(state.buttonText, 'Continue in Just Drive');
    assert.ok(state.rect, `${label}: Continue button has layout rect`);
    assert.ok(state.rect.height >= 40, `${label}: Continue button height ${state.rect.height} >= 40`);
    assert.ok(
      state.rect.top >= 0 && state.rect.left >= 0 && state.rect.bottom <= state.innerHeight && state.rect.right <= state.innerWidth,
      `${label}: Continue button inside viewport (${JSON.stringify(state.rect)} vs ${state.innerWidth}x${state.innerHeight})`,
    );
    if (mobile && state.hintOverflow === 'hidden' && state.hintRect) {
      assert.ok(state.rect.bottom <= state.hintRect.bottom + 1, `${label}: Continue button not clipped by #phoneHint`);
    }
    assert.equal(state.hitSelf, true, `${label}: Continue button unobstructed at its centre`);

    if (label === 'desktop') await tab.shot('mail-mode-sign.png');

    if (clickThrough) {
      const cx = state.rect.left + state.rect.width / 2;
      const cy = state.rect.top + state.rect.height / 2;
      await tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
      await tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
      let nextHref = null;
      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        const href = await tab.readSafe('location.href');
        if (typeof href === 'string' && href.includes('area=porthood')) {
          nextHref = href;
          break;
        }
        await sleep(120);
      }
      assert.ok(nextHref, `${label}: clicking Continue in Just Drive navigates to Port Hood`);
      const u = new URL(nextHref);
      assert.equal(u.searchParams.get('area'), 'porthood');
      assert.equal(u.searchParams.get('mode'), 'explore');
      assert.equal(u.searchParams.get('vehicle'), 'car', `${label}: Mail exit keeps vehicle=car despite saved SxS`);
      await tab.waitReady('porthood');
      const arrived = await tab.readSafe('({ area: window.mmm?.area?.id, vehicleId: window.mmm?.vehicleId, hasTitle: Boolean(document.getElementById("title")) })');
      assert.equal(arrived.area, 'porthood');
      assert.equal(arrived.vehicleId, 'car', `${label}: Port Hood booted with Mail car, not saved SxS`);
      assert.equal(arrived.hasTitle, false, `${label}: Continue in Just Drive skips title card`);
    }
    console.log(`PASS Mail mode prompt (${label} ${width}x${height}): unclipped button height=${state.rect.height.toFixed(0)}px${clickThrough ? ', clicked through -> Port Hood (vehicle=car)' : ''}`);
  } finally {
    await tab.close();
  }
}

await checkMailModePrompt('desktop', 1280, 720, false, true);
await checkMailModePrompt('phone-portrait', 390, 844, true, true);
await checkMailModePrompt('phone-landscape', 844, 390, true, true);

// 4. Evidence pictures of 4 named crossing signs on desktop HIGH and phone LOW (390x844, q=low&touch=1) + PHONE_CAP draw/triangle verification + past-line fine terrain check (including cross-origin south edge).
const signViews = [
  {
    id: 'sign-1-judique-porthood',
    area: 'judique',
    to: 'porthood',
    gateE: 618353.3,
    gateN: 5086828.0,
    gateHeading: 21.2,
    minPastLevel: 6,
    query: 'area=judique&mode=explore&at=618335.9,5086783.3,21.2',
  },
  {
    id: 'sign-2-porthood-mabou',
    area: 'porthood',
    to: 'mabou',
    gateE: 620052.1,
    gateN: 5098187.0,
    gateHeading: 57.3,
    minPastLevel: 6,
    query: 'area=porthood&mode=explore&at=620013.4,5098162.0,57.3',
  },
  {
    id: 'sign-3-pointtupper-canso',
    area: 'pointtupper',
    to: 'cansocauseway',
    gateE: 621633.9,
    gateN: 5060208.1,
    gateHeading: 332.5,
    minPastLevel: 6,
    query: 'area=pointtupper&mode=explore&at=621657.8,5060161.2,332.5',
  },
  {
    id: 'sign-4-judique-canso-south',
    area: 'judique',
    to: 'cansocauseway',
    gateE: 618558.5,
    gateN: 5070684.0,
    gateHeading: 176.7,
    minPastLevel: 6,
    query: 'area=judique&mode=explore&at=618555.0,5070743.9,176.7',
  },
  {
    id: 'sign-5-porthood-glencoe',
    area: 'porthood',
    to: 'glencoe',
    gateE: 620052.0,
    gateN: 5091692.3,
    gateHeading: 146.1,
    minPastLevel: 6,
    query: 'area=porthood&mode=explore&at=620036.3,5091717.8,152.8',
  },
];

{
  const desk = await openTab(1280, 720, false);
  try {
    for (const v of signViews) {
      await desk.send('Page.navigate', { url: `${origin}/?${v.query}` });
      await desk.waitReady(v.area);
      const st = await desk.readSafe(`(() => {
        const [ve, vn] = window.mmm.terrain.manifest.village;
        const gate = window.mmm.edge.gateSummary().find(g => g.to === ${JSON.stringify(v.to)} && Math.hypot((g.wallX + ve) - ${v.gateE}, (vn - g.wallZ) - ${v.gateN}) < 10) ?? null;
        const h = ${v.gateHeading} * Math.PI / 180;
        const px = (${v.gateE} + Math.sin(h) * 160) - ve;
        const pz = vn - (${v.gateN} + Math.cos(h) * 160);
        return {
          gate,
          drawnPast: window.mmm.terrain.drawnLevelAt(px, pz),
          expPast: window.mmm.terrain.expectedLevelAt(px, pz),
        };
      })()`);
      assert.ok(st.gate?.signBuilt && st.gate?.open && !st.gate?.barricadeBuilt, `${v.id} desktop: named guide sign built & open (${JSON.stringify(st.gate)})`);
      assert.ok(st.drawnPast !== null && st.drawnPast >= v.minPastLevel, `${v.id} desktop: past-line terrain drawn at L${st.drawnPast} >= L${v.minPastLevel} (exp L${st.expPast})`);
      await desk.shot(`${v.id}-desktop.png`);
    }
  } finally {
    await desk.close();
  }
}
{
  const phone = await openTab(390, 844, true);
  try {
    for (const v of signViews) {
      await phone.send('Page.navigate', { url: `${origin}/?${v.query}&q=low&touch=1` });
      await phone.waitReady(v.area);
      const st = await phone.readSafe(`(() => {
        const [ve, vn] = window.mmm.terrain.manifest.village;
        const gate = window.mmm.edge.gateSummary().find(g => g.to === ${JSON.stringify(v.to)} && Math.hypot((g.wallX + ve) - ${v.gateE}, (vn - g.wallZ) - ${v.gateN}) < 10) ?? null;
        const info = window.mmm.renderer?.info?.render;
        const h = ${v.gateHeading} * Math.PI / 180;
        const px = (${v.gateE} + Math.sin(h) * 160) - ve;
        const pz = vn - (${v.gateN} + Math.cos(h) * 160);
        return {
          low: window.mmm.low,
          gate,
          drawnPast: window.mmm.terrain.drawnLevelAt(px, pz),
          expPast: window.mmm.terrain.expectedLevelAt(px, pz),
          calls: info?.calls ?? -1,
          triangles: info?.triangles ?? -1,
        };
      })()`);
      assert.equal(st.low, true, `${v.id} phone: LOW quality active`);
      assert.ok(st.gate?.signBuilt && st.gate?.open && !st.gate?.barricadeBuilt, `${v.id} phone LOW: named guide sign built & open`);
      assert.ok(st.drawnPast !== null && st.drawnPast >= v.minPastLevel, `${v.id} phone LOW: past-line terrain drawn at L${st.drawnPast} >= L${v.minPastLevel} (exp L${st.expPast})`);
      assert.ok(st.calls > 0 && st.calls <= PHONE_CAP.calls, `${v.id} phone LOW calls=${st.calls} <= ${PHONE_CAP.calls}`);
      assert.ok(st.triangles > 0 && st.triangles <= PHONE_CAP.triangles, `${v.id} phone LOW triangles=${st.triangles} <= ${PHONE_CAP.triangles}`);
      await phone.shot(`${v.id}-phone-low.png`);
      console.log(`PASS ${v.id} phone LOW: signBuilt=true drawnPast=L${st.drawnPast} calls=${st.calls}/${PHONE_CAP.calls} triangles=${st.triangles}/${PHONE_CAP.triangles}`);
    }
  } finally {
    await phone.close();
  }
}

console.log('PASS area-crossings-browser: live crossing + curtain (B), past-line continuity (A), Just Drive host, Mail desktop/phone portrait+landscape click-through, and 5 named signs within PHONE_CAP');

// 5. Glencoe seamless crossings: drive every public crossing road across the line in both directions,
//    on both desktop (1280x720) and a phone-shaped window (390x844, q=low&touch=1).
const glencoeCrossings = AREA_CROSSINGS.filter((c) => c.from === 'glencoe' || c.to === 'glencoe');
assert.equal(glencoeCrossings.length, 16, `expected 16 two-way Glencoe crossings, got ${glencoeCrossings.length}`);

async function driveGlencoeCrossings(label, width, height, mobile) {
  const tab = await openTab(width, height, mobile);
  try {
    for (const c of glencoeCrossings) {
      // Start at the guide sign 15 m before the gate, aimed straight toward the gate along the road.
      const startHdg = (((Math.atan2(c.gateE - c.signE, c.gateN - c.signN) * 180) / Math.PI) % 360 + 360) % 360;
      const startUrl = `${origin}/?area=${c.from}&mode=explore&at=${c.signE.toFixed(1)},${c.signN.toFixed(1)},${startHdg.toFixed(1)}${mobile ? '&q=low&touch=1' : ''}`;
      await tab.send('Page.navigate', { url: startUrl });
      await tab.waitReady(c.from);

      const gate = await tab.readSafe(`(() => {
        const { edge, terrain } = window.mmm;
        const [ve, vn] = terrain.manifest.village;
        return edge.gateSummary().find(g => g.to === ${JSON.stringify(c.to)} && Math.hypot((g.wallX + ve) - ${c.gateE}, (vn - g.wallZ) - ${c.gateN}) < 5) ?? null;
      })()`);
      assert.ok(gate?.open && gate?.signBuilt && !gate?.barricadeBuilt, `${label} ${c.from}->${c.to} (${c.road}): open gate required (${JSON.stringify(gate)})`);

      await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
      let crossedHref = null;
      const crossDeadline = Date.now() + 25_000;
      while (Date.now() < crossDeadline) {
        const href = await tab.readSafe('location.href');
        if (typeof href === 'string' && href.includes(`area=${c.to}`)) {
          crossedHref = href;
          break;
        }
        await sleep(100);
      }
      await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 }).catch(() => {});
      assert.ok(crossedHref, `${label}: driving ${c.road} (${c.from} -> ${c.to}) must navigate into ${c.to}`);

      const arrivedUrl = new URL(crossedHref);
      assert.equal(arrivedUrl.searchParams.get('area'), c.to);
      assert.equal(arrivedUrl.searchParams.get('mode'), 'explore');
      const driveAt = arrivedUrl.searchParams.get('driveAt')?.split(',').map(Number);
      assert.ok(driveAt && driveAt.length === 3 && driveAt.every(Number.isFinite), `${label} ${c.road}: valid driveAt`);
      assert.ok(Math.hypot(driveAt[0] - c.arriveE, driveAt[1] - c.arriveN) < 3, `${label} ${c.road}: driveAt matches arrival (${driveAt} vs ${c.arriveE},${c.arriveN})`);
      assert.ok(angleDiffDeg(driveAt[2], c.arriveHeading) < 5, `${label} ${c.road}: driveAt heading matches (${driveAt[2]} vs ${c.arriveHeading})`);

      let firstSettled = null;
      const settleDeadline = Date.now() + 90_000;
      while (Date.now() < settleDeadline) {
        const snap = await tab.readSafe(`(() => {
          const m = window.mmm;
          if (!m || m.area?.id !== ${JSON.stringify(c.to)} || !m.vehicle || !m.terrain?.manifest) return null;
          const { vehicle, terrain, area, areaCrossings } = m;
          const [ve, vn] = terrain.manifest.village;
          const groundReady = terrain.surfaceAt(vehicle.x, vehicle.z)?.level !== undefined && !vehicle.awaitingGround;
          return {
            groundReady,
            carryPending: areaCrossings?.carriedSpeedPending ?? 0,
            curtainActive: Boolean(m.crossingCurtainActive?.()),
            speed: vehicle.speed,
            area: area.id,
            e: vehicle.x + ve,
            n: vn - vehicle.z,
            atEdge: vehicle.atEdge,
            hasTitleCard: Boolean(document.getElementById('title')),
          };
        })()`);
        if (snap && snap.groundReady && snap.carryPending === 0 && !snap.curtainActive) {
          firstSettled = snap;
          break;
        }
        await sleep(50);
      }
      assert.ok(firstSettled, `${label} ${c.from}->${c.to} (${c.road}): arrival ground settled and curtain dismissed`);
      assert.equal(firstSettled.area, c.to);
      assert.equal(firstSettled.hasTitleCard, false, `${label} ${c.road}: no title card on crossing`);
      assert.equal(firstSettled.atEdge, false, `${label} ${c.road}: landed inside playable bounds`);
      assert.ok(firstSettled.speed > 1.0, `${label} ${c.road}: carried speed ${firstSettled.speed.toFixed(1)} m/s`);
      assert.ok(Math.hypot(firstSettled.e - c.arriveE, firstSettled.n - c.arriveN) < 25, `${label} ${c.road}: settled near arrival (${firstSettled.e.toFixed(1)}, ${firstSettled.n.toFixed(1)})`);
      console.log(`PASS ${label} ${c.from}->${c.to} (${c.road}): speed=${firstSettled.speed.toFixed(1)}m/s at=(${firstSettled.e.toFixed(1)},${firstSettled.n.toFixed(1)})`);
    }
  } finally {
    await tab.close();
  }
}

await driveGlencoeCrossings('glencoe-desktop', 1280, 720, false);
await driveGlencoeCrossings('glencoe-phone', 390, 844, true);
console.log('PASS area-crossings-browser Glencoe: all 16 two-way crossings driven on desktop (1280x720) and phone (390x844, q=low&touch=1)');
