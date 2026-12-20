// Real browser verification and visual shots for the proposed Future Port Hastings roundabout & Trunk 4 overpass.
// RUN=port-hastings-future-browser.mjs VIEWS="future|area=cansocauseway&future=1&site=just&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1" tools/yard-shots.sh 1280 720
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { open, sleep } from './cdp.mjs';
import { PHONE_CAP } from './frame-budget-policy.mjs';

const [out, firstUrl] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const baseOrigin = new URL(firstUrl).origin;

async function waitForPage(p, predicateExpr, label) {
  for (let i = 0; i < 240; i++) {
    await sleep(250);
    try {
      const ok = await p.read(`(() => {
        if (document.readyState !== 'complete' || document.title !== 'settled') return false;
        if (typeof mmm === 'undefined') return false;
        return Boolean(${predicateExpr});
      })()`);
      if (ok) return;
    } catch {
      // Execution context resets briefly during full-page navigation; retry on next poll.
    }
  }
  throw Error(`Timed out waiting for page: ${label}`);
}

// 1. Verify present-day Port Hastings rotary default, click the switch into Future, reload, verify multiplayer off
//    while saved choice & room code stay intact, then click the switch back and verify multiplayer returns.
{
  const defaultUrl = `${baseOrigin}/?area=cansocauseway&site=just&weather=clear&date=2026-10-12&hour=14&title=1`;
  const p = await open(defaultUrl);
  try {
    // Seed a saved multiplayer choice and room code on present-day Port Hastings, then reload so multiplayer reads it.
    await p.read(`(() => {
      localStorage.setItem('mmm.mp', '1');
      localStorage.setItem('mmm.mp.room', 'abcd');
      localStorage.setItem('mmm.mp.at', String(Date.now()));
    })()`);
    await p.navigate(defaultUrl);

    const before = await p.read(`(() => ({
      hasFuture: !!mmm.futureInterchange,
      hasRotaryRoad: mmm.roads.roads.some(r => r.id === 38),
      titleFutureHref: document.getElementById('titleFuture')?.getAttribute('href') ?? null,
      settingChecked: document.querySelector('#futurePortHastingsSetting input')?.checked ?? null,
      hasMp: !!mmm.mp,
      mpOn: mmm.mp?.choice?.on ?? null,
      mpRoom: mmm.mp?.choice?.room ?? null,
    }))()`);
    assert.equal(before.hasFuture, false, 'present-day default has no futureInterchange');
    assert.equal(before.hasRotaryRoad, true, 'present-day rotary road 38 remains intact');
    assert.ok(before.titleFutureHref && before.titleFutureHref.includes('future=1'), 'title card links to future=1: ' + before.titleFutureHref);
    assert.equal(before.settingChecked, false, 'settings checkbox starts unchecked on present-day rotary');
    assert.equal(before.hasMp, true, 'present-day Port Hastings has multiplayer enabled');
    assert.equal(before.mpOn, true, 'present-day Port Hastings reads saved multiplayer On');
    assert.equal(before.mpRoom, 'abcd', 'present-day Port Hastings reads saved room code abcd');

    // Click the title card link to switch into Future Port Hastings and wait for real navigation/reload.
    await p.read(`(() => { document.getElementById('titleFuture').click(); })()`);
    await waitForPage(p, `location.search.includes('future=1') && !!mmm.futureInterchange`, 'Future Port Hastings after clicking #titleFuture');

    const inFuture = await p.read(`(() => ({
      href: location.href,
      hasFuture: !!mmm.futureInterchange,
      hasRotaryRoad: mmm.roads.roads.some(r => r.id === 38),
      hasNewRoundabout: mmm.roads.roads.some(r => r.id === 950001),
      settingChecked: document.querySelector('#futurePortHastingsSetting input')?.checked ?? null,
      hasMp: !!mmm.mp,
      mpControls: document.querySelectorAll('.mpControl').length,
      storedMp: localStorage.getItem('mmm.mp'),
      storedRoom: localStorage.getItem('mmm.mp.room'),
    }))()`);
    assert.equal(inFuture.hasFuture, true, 'clicking switch activates futureInterchange');
    assert.equal(inFuture.hasRotaryRoad, false, 'old rotary removed after switch');
    assert.equal(inFuture.hasNewRoundabout, true, 'new roundabout loaded after switch');
    assert.equal(inFuture.settingChecked, true, 'settings checkbox checked after switch');
    assert.equal(inFuture.hasMp, false, 'multiplayer disabled in Future Port Hastings');
    assert.equal(inFuture.mpControls, 0, 'no multiplayer controls mounted in Future Port Hastings');
    assert.equal(inFuture.storedMp, '1', 'saved multiplayer On choice preserved in localStorage');
    assert.equal(inFuture.storedRoom, 'abcd', 'saved room code preserved in localStorage');

    // Click the Settings checkbox to switch BACK to present-day Port Hastings and verify reload + multiplayer restored.
    await p.read(`(() => {
      const box = document.querySelector('#futurePortHastingsSetting input');
      box.click();
    })()`);
    await waitForPage(p, `!location.search.includes('future=1') && !mmm.futureInterchange`, 'present-day Port Hastings after clicking switch back');

    const back = await p.read(`(() => ({
      href: location.href,
      hasFuture: !!mmm.futureInterchange,
      hasRotaryRoad: mmm.roads.roads.some(r => r.id === 38),
      settingChecked: document.querySelector('#futurePortHastingsSetting input')?.checked ?? null,
      hasMp: !!mmm.mp,
      mpOn: mmm.mp?.choice?.on ?? null,
      mpRoom: mmm.mp?.choice?.room ?? null,
    }))()`);
    assert.equal(back.hasFuture, false, 'switch back clears futureInterchange');
    assert.equal(back.hasRotaryRoad, true, 'present-day rotary road 38 restored after switch back');
    assert.equal(back.settingChecked, false, 'settings checkbox unchecked after switch back');
    assert.equal(back.hasMp, true, 'multiplayer restored after switch back');
    assert.equal(back.mpOn, true, 'saved multiplayer On choice works again after switch back');
    assert.equal(back.mpRoom, 'abcd', 'saved room code abcd works again after switch back');

    // Clean up localStorage so later visits stay clean.
    await p.read(`(() => {
      localStorage.removeItem('mmm.mp');
      localStorage.removeItem('mmm.mp.room');
      localStorage.removeItem('mmm.mp.at');
    })()`);
    assert.deepEqual(p.errors, [], 'no errors across present-day <-> future toggle round-trip');
    console.log('PASS present-day default intact, switch -> reload -> switch-back & multiplayer preservation');
  } finally {
    await p.close();
  }
}

// 2. Verify Future Port Hastings interchange in real WebGL + real vehicle physics (desktop).
{
  const futureUrl = `${baseOrigin}/?area=cansocauseway&future=1&site=just&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1&trafficCheck=1`;
  const p = await open(futureUrl);
  try {
    let settled = false;
    for (let i = 0; i < 160; i++) {
      await sleep(250);
      settled = await p.read(`(() => {
        const m = mmm;
        if (!m?.futureInterchange || m.terrain.pending > 0) return false;
        const [ve, vn] = m.terrain.manifest.village;
        return m.terrain.levelAt(624266.7 - ve, vn - 5056101.5) >= 7
          && m.terrain.levelAt(624414.0 - ve, vn - 5055967.0) >= 7;
      })()`);
      if (settled) break;
    }
    assert.ok(settled, 'Future Port Hastings fine terrain settled');

    await p.read(`(() => { mmm.futureInterchange.update(0); })()`);
    await sleep(300);

    const state = await p.read(`(() => {
      const m = mmm;
      return {
        hasOldRotary: m.roads.roads.some(r => r.id === 38),
        hasNewRoundabout: m.roads.roads.some(r => r.id === 950001),
        hasSwingBridge: m.roads.roads.some(r => r.id === 35 && r.bridge),
        hasMp: !!m.mp,
        settingChecked: document.querySelector('#futurePortHastingsSetting input')?.checked ?? null,
        placesIds: m.places?.places.map(pl => pl.id) ?? [],
        trafficPathCount: m.ambientTraffic?.paths?.length ?? 0,
        trafficExtraOthers: m.ambientTraffic?.extraOthers === m.futureInterchange?.signalDrivers,
        calls: m.renderer.info.render.calls,
        tris: m.renderer.info.render.triangles,
        cam: [m.camera.position.x, m.camera.position.y, m.camera.position.z],
      };
    })()`);
    assert.equal(state.hasOldRotary, false, 'old rotary removed in future mode');
    assert.equal(state.hasNewRoundabout, true, 'new roundabout present in future mode');
    assert.equal(state.hasSwingBridge, true, 'Canso Canal swing bridge kept intact');
    assert.equal(state.hasMp, false, 'multiplayer disabled in future mode');
    assert.equal(state.settingChecked, true, 'settings checkbox checked in future mode');
    assert.ok(state.placesIds.includes('future-roundabout'), 'Places menu has future-roundabout');
    assert.ok(state.placesIds.includes('future-overpass'), 'Places menu has future-overpass');
    assert.ok(!state.placesIds.includes('visitor-centre'), 'demolished visitor-centre removed from Places');
    assert.ok(state.trafficPathCount >= 4, 'ambient traffic built continuous highway paths');
    assert.equal(state.trafficExtraOthers, true, 'ambient traffic wired to futureInterchange.signalDrivers');
    console.log(`INFO future desktop calls=${state.calls} tris=${state.tris} cam=${JSON.stringify(state.cam)}`);

    const waitFrames = async () => {
      await p.read(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      await sleep(250);
    };

    const snapCar = async (e, n, headingDeg, name, canalSec = 0, yHint = null) => {
      await p.read(`(() => {
        const m = mmm, [ve, vn] = m.terrain.manifest.village;
        if (m.canal) m.canal.seconds = ${canalSec};
        m.futureInterchange.update(${canalSec});
        if (${yHint !== null}) m.vehicle.place(${e} - ve, vn - ${n}, ${headingDeg} * Math.PI / 180, ${yHint});
        else m.vehicle.place(${e} - ve, vn - ${n}, ${headingDeg} * Math.PI / 180);
        m.vehicle.vx = m.vehicle.vz = m.vehicle.speed = 0;
        m.driveVehicle(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: true });
        m.chase(10);
      })()`);
      await waitFrames();
      await p.shot(`${out}/${name}`);
    };

    // Shot 1: Approaching modern roundabout from Highway 104 EB
    await snapCar(624178, 5056082, 80, '01-roundabout-approach.png', 0);

    // Real vehicle drive OVER the Highway 105 overpass bridge!
    const overResult = await p.read(`(() => {
      const m = mmm, v = m.vehicle, [ve, vn] = m.terrain.manifest.village;
      v.damageActive = false;
      const bearing = Math.atan2(624436 - 624392, 5055962 - 5055972);
      const startE = 624392 - Math.sin(bearing) * 18;
      const startN = 5055972 - Math.cos(bearing) * 18;
      v.place(startE - ve, vn - startN, bearing);
      let minBridgeY = Infinity, maxBridgeY = -Infinity, onDeckSteps = 0, maxSunk = 0;
      for (let i = 0; i < 1200; i++) {
        m.driveVehicle(1 / 120, { throttle: 0.55, brake: 0, steer: 0, handbrake: false });
        maxSunk = Math.max(maxSunk, v.sunk);
        const curE = v.x + ve;
        if (curE >= 624396 && curE <= 624432) {
          onDeckSteps++;
          minBridgeY = Math.min(minBridgeY, v.y);
          maxBridgeY = Math.max(maxBridgeY, v.y);
        }
        if (curE > 624455) break;
      }
      return { endE: v.x + ve, endN: vn - v.z, endY: v.y, minBridgeY, maxBridgeY, onDeckSteps, maxSunk };
    })()`);
    console.log('OVERPASS DRIVE:', JSON.stringify(overResult));
    assert.ok(overResult.endE > 624450, 'car drove cleanly across the Highway 105 overpass bridge');
    assert.ok(overResult.onDeckSteps > 30, 'car traversed the bridge deck span');
    assert.ok(overResult.minBridgeY > 36.0 && overResult.maxBridgeY < 39.5, 'car remained smoothly at bridge deck elevation');
    assert.equal(overResult.maxSunk, 0, 'car never sank');

    // Shot 2: Driving OVER the Highway 105 overpass bridge deck
    await snapCar(624398, 5055970.5, 103, '02-overpass-deck.png', 0, 37.5);

    // Real vehicle drive UNDERNEATH the Highway 105 overpass on Trunk 4 NB!
    const underResult = await p.read(`(() => {
      const m = mmm, v = m.vehicle, [ve, vn] = m.terrain.manifest.village;
      v.damageActive = false;
      const bearing = Math.atan2(624405.5 - 624417.5, 5056011.6 - 5055946.0);
      v.place(624420.5 - ve, vn - 5055934.0, bearing);
      let minUnderY = Infinity, maxUnderY = -Infinity, underSteps = 0;
      for (let i = 0; i < 1200; i++) {
        m.driveVehicle(1 / 120, { throttle: 0.55, brake: 0, steer: 0, handbrake: false });
        const curN = vn - v.z;
        if (curN >= 5055956 && curN <= 5055978) {
          underSteps++;
          minUnderY = Math.min(minUnderY, v.y);
          maxUnderY = Math.max(maxUnderY, v.y);
        }
        if (curN > 5056005) break;
      }
      return { endE: v.x + ve, endN: vn - v.z, minUnderY, maxUnderY, underSteps };
    })()`);
    console.log('UNDERPASS DRIVE:', JSON.stringify(underResult));
    assert.ok(underResult.endN > 5056000, 'car drove cleanly underneath the overpass bridge on Trunk 4');
    assert.ok(underResult.underSteps > 15, 'car passed through the underpass portal');
    assert.ok(underResult.maxUnderY < 31.5 && underResult.minUnderY > 26.5, 'car stayed strictly on Trunk 4 underpass');
    assert.ok(overResult.minBridgeY - underResult.maxUnderY > 6.0, 'clear >6 m vertical separation');

    // Shot 3: Trunk 4 NB looking straight at the swing-bridge signal (RED during canal closure!) and overpass underpass
    await snapCar(624448, 5055903, 326, '03-trunk4-underpass.png', 25);

    // Shot 4: Concrete-median bypass lane (Trunk 4 -> Trunk 19) passing NE of roundabout
    await snapCar(624355, 5056090, 314, '04-bypass-median.png', 0);

    // Shot 5: Expanded 2-lane westbound Highway 104 storage heading toward Canso Causeway swing bridge
    await snapCar(624090, 5056087, 290, '05-hwy104-storage.png', 0);

    // Shot 6: Demolished former Visitor Information Centre regraded site
    await snapCar(624296, 5056018, 315, '06-demolished-vic-site.png', 0);

    // Shot 7: High aerial overview matching NS Public Works V2 rendering perspective via ?cam=
    const aerialUrl = `${baseOrigin}/?area=cansocauseway&future=1&site=just&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=0&cam=624320,5055795,215,3,-38`;
    const aerial = await open(aerialUrl);
    try {
      await sleep(1200);
      await aerial.shot(`${out}/07-aerial-overview.png`);
      assert.deepEqual(aerial.errors, [], 'aerial overview has zero errors');
    } finally {
      await aerial.close();
    }

    assert.deepEqual(p.errors, [], 'zero uncaught browser errors in Future Port Hastings');
    console.log('PASS port-hastings-future desktop browser verification');
  } finally {
    await p.close();
  }
}

// 3. Verify phone / LOW detail budget stays within PHONE_CAP.
{
  const phoneUrl = `${baseOrigin}/?area=cansocauseway&future=1&site=just&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1&q=low&touch=1`;
  const phone = await open(phoneUrl);
  try {
    await phone.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(600);
    const counts = await phone.read(`(() => ({
      low: mmm.low,
      calls: mmm.renderer.info.render.calls,
      tris: mmm.renderer.info.render.triangles,
    }))()`);
    console.log('INFO future phone counts:', JSON.stringify(counts), 'PHONE_CAP:', JSON.stringify(PHONE_CAP));
    assert.equal(counts.low, true, 'phone runs LOW detail');
    assert.ok(counts.calls > 0 && counts.calls <= PHONE_CAP.calls, `phone calls ${counts.calls} <= ${PHONE_CAP.calls}`);
    assert.ok(counts.tris > 0 && counts.tris <= PHONE_CAP.triangles, `phone tris ${counts.tris} <= ${PHONE_CAP.triangles}`);
    assert.deepEqual(phone.errors, [], 'phone session has zero errors');
    console.log('PASS port-hastings-future phone budget');
  } finally {
    await phone.close();
  }
}
