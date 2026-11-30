// Real-browser verification of seamless area crossings and Nova Scotia highway guide signs:
// 1. Drives across Highway 19 from Judique into Port Hood and asserts the new area loads at the
//    matching arrival point and heading with preserved vehicle/weather/time, open arrival gate and no title card.
// 2. Drives to Mabou's Highway 19 crossing in Mail mode and asserts the active mail shift is never
//    broken silently and offers "Continue in Just Drive".
// 3. Captures evidence pictures of 3 distinct crossing signs (desktop HIGH + phone LOW) and the
//    before/after crossing pair.
// Usage:
//   RUN=area-crossings-browser.mjs VIEWS="cross|area=judique&mode=explore&at=618335.9,5086783.3,21.2" tools/yard-shots.sh 1280 720
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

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
  if (mobile) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
  } else {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }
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
      await sleep(250);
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

// 1. Live crossing drive: Judique -> Port Hood on Highway 19 (preserving vehicle=sxs, weather=overcast, time=15:30).
{
  const tab = await openTab(1280, 720, false);
  try {
    const startUrl = `${origin}/?area=judique&mode=explore&vehicle=sxs&weather=overcast&playerDate=2026-10-10&playerTime=15:30&at=618335.9,5086783.3,21.2`;
    await tab.send('Page.navigate', { url: startUrl });
    await tab.waitReady('judique');

    const before = await tab.readSafe(`(() => {
      const { edge, vehicle, terrain, area, vehicleId } = window.mmm;
      const [ve, vn] = terrain.manifest.village;
      const gates = edge.gateSummary();
      const h19 = gates.find(g => g.to === 'porthood' && Math.hypot((g.wallX + ve) - 618353.3, (vn - g.wallZ) - 5086828.0) < 5);
      return {
        area: area.id,
        vehicleId,
        crossingCount: edge.crossingCount,
        openGateCount: edge.openGateCount,
        h19,
        e: vehicle.x + ve,
        n: vn - vehicle.z,
      };
    })()`);
    assert.equal(before.area, 'judique');
    assert.equal(before.vehicleId, 'sxs');
    assert.ok(before.crossingCount >= 8, `Judique crossingCount=${before.crossingCount}`);
    assert.ok(before.h19?.open && before.h19?.signBuilt && !before.h19?.barricadeBuilt, `Judique H19 gate state: ${JSON.stringify(before.h19)}`);
    await tab.shot('crossing-before.png');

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
      await sleep(150);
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
    assert.ok(Math.hypot(driveAt[0] - 618419.3, driveAt[1] - 5087090.0) < 3, `driveAt matches Port Hood H19 arrival: ${driveAt}`);
    assert.ok(angleDiffDeg(driveAt[2], 3.0) < 5, `driveAt heading matches Port Hood H19: ${driveAt[2]}`);

    await tab.waitReady('porthood');
    await sleep(600);
    const after = await tab.readSafe(`(() => {
      const { edge, vehicle, terrain, area, vehicleId } = window.mmm;
      const [ve, vn] = terrain.manifest.village;
      const e = vehicle.x + ve, n = vn - vehicle.z;
      const headingDeg = ((vehicle.heading * 180 / Math.PI) % 360 + 360) % 360;
      const h19South = edge.gateSummary().find(g => g.to === 'judique' && Math.hypot((g.wallX + ve) - 618418.2, (vn - g.wallZ) - 5087068.0) < 5);
      return {
        area: area.id,
        vehicleId,
        e, n,
        headingDeg,
        roadName: vehicle.roadName,
        atEdge: vehicle.atEdge,
        hasTitleCard: Boolean(document.getElementById('title')),
        h19South,
      };
    })()`);
    assert.equal(after.area, 'porthood', 'Port Hood loaded');
    assert.equal(after.vehicleId, 'sxs', 'SxS preserved after arrival');
    assert.equal(after.hasTitleCard, false, 'seamless crossing skips title card');
    assert.equal(after.roadName, 'Highway 19', `arrived on Highway 19 (got ${after.roadName})`);
    assert.equal(after.atEdge, false, 'arrival is inside playable bounds, not pinned at edge');
    // Allow forward roll from carried momentum while terrain settled, northward along Highway 19.
    assert.ok(Math.hypot(after.e - 618419.3, after.n - 5087090.0) < 120, `arrived near Port Hood H19 crossing: (${after.e.toFixed(1)}, ${after.n.toFixed(1)})`);
    assert.ok(after.n >= 5087085, `car stays north of Port Hood southern edge: N=${after.n.toFixed(1)}`);
    assert.ok(angleDiffDeg(after.headingDeg, 3.0) < 25, `heading aligned with Highway 19 north: ${after.headingDeg.toFixed(1)}°`);
    assert.ok(after.h19South?.open && !after.h19South?.barricadeBuilt, `Port Hood arrival gate is open: ${JSON.stringify(after.h19South)}`);

    await tab.shot('crossing-after.png');
    console.log(`PASS live crossing Judique -> Port Hood: arrived at (${after.e.toFixed(1)}, ${after.n.toFixed(1)}) hdg=${after.headingDeg.toFixed(1)}° road=${after.roadName} vehicle=${after.vehicleId}`);
  } finally {
    await tab.close();
  }
}

// 2. Mail mode safety: Mabou Highway 19 -> Port Hood never breaks an active mail shift silently.
{
  const tab = await openTab(1280, 720, false);
  try {
    const mailUrl = `${origin}/?mode=mail&at=616232.8,5096533.6,234.1`;
    await tab.send('Page.navigate', { url: mailUrl });
    await tab.waitReady('mabou');

    await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
    await sleep(2200);
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
    await sleep(500);

    const mailState = await tab.readSafe(`(() => {
      const { edge, area, gameMode, terrain } = window.mmm;
      const [ve, vn] = terrain.manifest.village;
      const h19 = edge.gateSummary().find(g => g.to === 'porthood' && Math.hypot((g.wallX + ve) - 616196.0, (vn - g.wallZ) - 5096506.6) < 5);
      const prompt = document.getElementById('crossingPrompt');
      const btn = document.getElementById('crossingContinueButton');
      return {
        area: area.id,
        gameMode,
        h19,
        promptVisible: Boolean(prompt && !prompt.hidden),
        promptText: prompt?.textContent ?? '',
        buttonText: btn?.textContent ?? '',
      };
    })()`);
    assert.equal(mailState.area, 'mabou', 'Mail mode stayed in Mabou (did not break shift silently)');
    assert.equal(mailState.gameMode, 'mail');
    assert.ok(mailState.h19 && !mailState.h19.open && mailState.h19.signBuilt && mailState.h19.barricadeBuilt, `Mail mode keeps barricade behind guide sign: ${JSON.stringify(mailState.h19)}`);
    assert.equal(mailState.promptVisible, true, 'Mail mode offers crossing prompt');
    assert.match(mailState.promptText, /Route ends here/i);
    assert.equal(mailState.buttonText, 'Continue in Just Drive');
    await tab.shot('mail-mode-sign.png');
    console.log('PASS Mail mode route-end sign and explicit Continue in Just Drive prompt');
  } finally {
    await tab.close();
  }
}

// 3. Evidence pictures of 3 crossing signs on desktop HIGH and phone LOW (390x844, q=low&touch=1).
const signViews = [
  {
    id: 'sign-1-judique-porthood',
    area: 'judique',
    query: 'area=judique&mode=explore&at=618335.9,5086783.3,21.2',
  },
  {
    id: 'sign-2-porthood-mabou',
    area: 'porthood',
    query: 'area=porthood&mode=explore&at=620013.4,5098162.0,57.3',
  },
  {
    id: 'sign-3-pointtupper-canso',
    area: 'pointtupper',
    query: 'area=pointtupper&mode=explore&at=621657.8,5060161.2,332.5',
  },
];

// Capture all 3 signs in clear daylight on Desktop HIGH (1280x720) and Phone LOW (390x844, q=low&touch=1).
{
  const desk = await openTab(1280, 720, false);
  try {
    for (const v of signViews) {
      await desk.send('Page.navigate', { url: `${origin}/?${v.query}` });
      await desk.waitReady(v.area);
      const built = await desk.readSafe('window.mmm.edge.gateSummary().filter(g => g.signBuilt).length');
      assert.ok(built >= 1, `${v.id} desktop: guide sign built`);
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
      const st = await phone.readSafe('({ low: window.mmm.low, built: window.mmm.edge.gateSummary().filter(g => g.signBuilt).length })');
      assert.equal(st.low, true, `${v.id} phone: LOW quality active`);
      assert.ok(st.built >= 1, `${v.id} phone LOW: guide sign built`);
      await phone.shot(`${v.id}-phone-low.png`);
    }
  } finally {
    await phone.close();
  }
}

console.log('PASS area-crossings-browser: live crossing, Mail mode safety, and 3 signs (desktop HIGH + phone LOW)');
