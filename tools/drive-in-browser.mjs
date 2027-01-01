// Real browser verification and visual captures for the invented drive-in cinemas (Mabou + Port Hawkesbury).
// RUN=drive-in-browser.mjs VIEWS="drivein|mode=explore&drivein=1&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1" tools/yard-shots.sh 1280 720
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cdp, cdpFetch, sleep, waitForSettled } from './cdp.mjs';
import { DRIVE_IN_LOT, DRIVE_IN_SITES, driveInLocalToEpsg, driveInScreenHeading } from '../web/src/drive-in-rules.ts';

const [out, firstUrl] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const parsedFirst = new URL(firstUrl);
const baseOrigin = parsedFirst.origin;
// readSite() recognizes ?site=just on localhost (matching tools/just-drive-check.mjs).
const justOrigin = `${parsedFirst.protocol}//localhost:${parsedFirst.port}`;
const captureClip = process.env.DRIVE_IN_CLIP === '1';

async function trustedClick(p, selector) {
  const rect = await p.read(`document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect()?.toJSON() ?? null`);
  assert.ok(rect && rect.width > 0 && rect.height > 0, `visible button for click: ${selector}`);
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

const mabouSpec = DRIVE_IN_SITES.find(s => s.area === 'mabou');
const straitSpec = DRIVE_IN_SITES.find(s => s.area === 'pointtupper');
const deg = rad => (rad * 180) / Math.PI;

function bayAt(spec, u = -4.5, v = DRIVE_IN_LOT.rowsV[1]) {
  const p = driveInLocalToEpsg(spec, u, v);
  return `${p.e.toFixed(1)},${p.n.toFixed(1)},${deg(driveInScreenHeading(spec)).toFixed(1)}`;
}

async function waitForPage(p, predicateExpr, label, timeoutSteps = 200) {
  for (let i = 0; i < timeoutSteps; i++) {
    await sleep(250);
    try {
      const ok = await p.read(`(() => {
        if (document.readyState !== 'complete') return false;
        if (typeof mmm === 'undefined') return false;
        return Boolean(${predicateExpr});
      })()`);
      if (ok) return;
    } catch {
      // Context reset during navigation.
    }
  }
  throw Error(`Timed out waiting for page: ${label}`);
}

async function openTracked(url, { settle = true } = {}) {
  const port = process.env.CDP_PORT ?? '9471';
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const requests = [];
  let c;
  const close = async () => {
    try { await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`); }
    finally { c?.close(); }
  };
  try {
    c = await cdp(tab.webSocketDebuggerUrl, {
      deadline: 180000,
      onEvent(msg) {
        if (msg.method === 'Network.requestWillBeSent' && msg.params?.request?.url) {
          requests.push(msg.params.request.url);
        }
      },
    });
    const { send, errors } = c;
    const read = async expression => {
      const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      assert.ok(!response.error, JSON.stringify(response.error));
      return response.result.result.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'performance.setResourceTimingBufferSize(10000)' });
    const load = async next => {
      requests.length = 0;
      await send('Page.navigate', { url: next });
      const ready = await waitForSettled(read, next);
      assert.ok(ready, 'page settled: ' + errors.join(' | '));
      c.assertHealthy();
    };
    const shot = async file => {
      const m = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(m.result.data, 'base64'));
    };
    if (settle) await load(url);
    return { send, read, navigate: load, close, shot, errors, requests };
  } catch (error) { await close().catch(() => {}); throw error; }
}

// 1. Default published state (zero start-up chunk/video load far from lot), ?drivein=0 disable flag, and 1884 exclusion.
{
  const p = await openTracked(`${baseOrigin}/?mode=explore&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1`);
  try {
    await waitForPage(p, `document.title === 'settled'`, 'default Mabou settled');
    const def = await p.read(`(() => ({
      hasDriveIn: !!mmm.driveIn,
      hasPanel: !!document.getElementById('driveInPanel'),
      places: [...document.querySelectorAll('#placesList button')].map(b => b.dataset.place),
    }))()`);
    const defVideoReqs = p.requests.filter(u => u.includes('/video/') || u.includes('drive-in.ts'));
    assert.equal(def.hasDriveIn, false, 'drive-in 3D chunk stays unbuilt when 4.4 km away at village start');
    assert.equal(def.hasPanel, false, 'no #driveInPanel mounted at village start');
    assert.deepEqual(defVideoReqs, [], 'zero video/chunk requests at village start even when offered by default');
    assert.equal(def.places.includes('mabou-drive-in'), true, 'default page registers Mabou Starlight Drive-In in Places');

    // ?drivein=0 disables drive-in completely.
    await p.navigate(`${baseOrigin}/?mode=explore&drivein=0&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1`);
    await waitForPage(p, `document.title === 'settled'`, 'Mabou village with ?drivein=0');
    const off = await p.read(`(() => ({
      hasDriveIn: !!mmm.driveIn,
      places: [...document.querySelectorAll('#placesList button')].map(b => b.dataset.place),
    }))()`);
    assert.equal(off.hasDriveIn, false, '?drivein=0 disables drive-in');
    assert.equal(off.places.includes('mabou-drive-in'), false, '?drivein=0 hides drive-in from Places');

    // Kept out of 1884 even with ?drivein=1.
    await p.navigate(`${baseOrigin}/?era=1884&mode=explore&drivein=1&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1`);
    await waitForPage(p, `document.title === 'settled'`, '1884 Mabou with ?drivein=1');
    const era = await p.read(`(() => ({
      hasDriveIn: !!mmm.driveIn,
      places: [...document.querySelectorAll('#placesList button')].map(b => b.dataset.place),
    }))()`);
    assert.equal(era.hasDriveIn, false, 'drive-in stays out of 1884');
    assert.equal(era.places.includes('mabou-drive-in'), false, 'drive-in Places entry stays out of 1884');
    console.log('PASS isolation: zero start-up load at village, ?drivein=0 disable flag, and 1884 exclusion');
  } finally {
    await p.close();
  }
}

// 2. Mabou Starlight Drive-In: Day, Road view, Dusk, Art Style, Video Playback + Radio Handoff + Screen View (Desktop & Portrait Phone)
{
  const atMabou = bayAt(mabouSpec, -4.5, DRIVE_IN_LOT.rowsV[1]);
  const dayUrl = `${baseOrigin}/?mode=explore&drivein=1&at=${atMabou}&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=1&demo=1`;
  const p = await openTracked(dayUrl);
  try {
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().visible && mmm.driveIn.snapshot().inLot`, 'Mabou drive-in day');
    // Wait for lazy videos.json manifest (no MP4 yet!) — requires data/video/out/videos.json
    await waitForPage(p, `mmm.driveIn.snapshot().films.length >= 3`, 'Mabou drive-in manifest');

    const beforePlay = await p.read(`(() => ({
      snap: mmm.driveIn.snapshot(),
    }))()`);
    const chunkReqs = p.requests.filter(u => u.includes('drive-in.ts'));
    const manifestReqs = p.requests.filter(u => u.includes('/video/videos.json'));
    const beforeMp4Reqs = p.requests.filter(u => u.includes('.mp4'));
    assert.equal(beforePlay.snap.visible, true, 'Mabou drive-in visible in lot');
    assert.equal(beforePlay.snap.inLot, true, 'car detected in viewing lot');
    assert.equal(beforePlay.snap.panelHidden, false, 'drive-in control panel visible in lot');
    assert.equal(beforePlay.snap.playsInline, true, 'video.playsInline set for iOS Safari');
    assert.equal(beforePlay.snap.hasPlaysInlineAttr, true, 'playsinline attribute set');
    assert.equal(beforePlay.snap.hasWebkitPlaysInlineAttr, true, 'webkit-playsinline attribute set');
    assert.ok(beforePlay.snap.films.length >= 3, 'Mabou drive-in loads all 3 films');
    assert.ok(chunkReqs.length >= 1, 'positive control: lazy drive-in.ts module appears in CDP network log near lot');
    assert.ok(manifestReqs.length >= 1, 'positive control: videos.json appears in CDP network log inside lot');
    assert.deepEqual(beforeMp4Reqs, [], 'ZERO .mp4 downloads before player chooses a film');

    // Day shot from parked car facing screen
    await p.shot(join(out, 'mabou-day.png'));

    // Roadside shot from Highway 19 looking toward the drive-in & big screen
    const roadCam = driveInLocalToEpsg(mabouSpec, -55, DRIVE_IN_LOT.highwayV);
    const screenPt = driveInLocalToEpsg(mabouSpec, 0, DRIVE_IN_LOT.screenV);
    const roadYaw = (Math.atan2(screenPt.e - roadCam.e, screenPt.n - roadCam.n) * 180) / Math.PI;
    await p.navigate(`${baseOrigin}/?mode=explore&drivein=1&at=${atMabou}&cam=${roadCam.e.toFixed(1)},${roadCam.n.toFixed(1)},4.2,${roadYaw.toFixed(1)},-2,55&camground=1&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=0`);
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().visible`, 'Mabou road view');
    await sleep(300);
    await p.shot(join(out, 'mabou-road.png'));

    // Art style compatibility check (?style=poster)
    await p.navigate(`${baseOrigin}/?mode=explore&drivein=1&style=poster&at=${atMabou}&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=0&demo=1`);
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().visible`, 'Mabou poster style');
    await sleep(300);
    await p.shot(join(out, 'mabou-poster.png'));

    // Dusk shot (hour=18.85, twilight with warm lights glowing!) + live film playback + radio handoff!
    const duskUrl = `${baseOrigin}/?mode=explore&drivein=1&at=${atMabou}&weather=clear&date=2026-10-12&hour=18.85&night=1&exag=1.5&hud=1&demo=1`;
    await p.navigate(duskUrl);
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().visible && mmm.driveIn.snapshot().inLot`, 'Mabou drive-in dusk');
    await waitForPage(p, `mmm.driveIn.snapshot().films.length >= 3`, 'Mabou dusk manifest');
    await sleep(300);
    await p.shot(join(out, 'mabou-dusk.png'));

    // Start car radio with a real trusted click on #radio if available, verify not held before Play.
    const hasRadioChip = await p.read(`Boolean(document.getElementById('radio') && mmm.radio)`);
    if (hasRadioChip) {
      const radioOff = await p.read(`mmm.radio.station < 0`);
      if (radioOff) await trustedClick(p, '#radio');
      await sleep(500);
      const radioBefore = await p.read(`(() => ({
        station: mmm.radio.station,
        held: mmm.radio.held,
        audible: mmm.radio.audible,
      }))()`);
      assert.ok(radioBefore.station >= 0, 'car radio is tuned to a station before Play');
      assert.equal(radioBefore.held, false, 'car radio is not held before Play');
    }

    // Click Play via real trusted mouse click, verify unmuted inline playback, focus blur & radio hold.
    await trustedClick(p, '#driveInPanel .diPlay');
    await waitForPage(p, `mmm.driveIn.snapshot().playing && mmm.driveIn.snapshot().readyState >= 2`, 'Mabou video playing', 120);
    // Let video play slightly so an interesting frame is on the big screen
    await p.read(`(() => { const v = document.querySelector('video'); if (v && Number.isFinite(v.duration) && v.duration > 30) v.currentTime = 24; })()`);
    await sleep(1200);

    const playingState = await p.read(`(() => ({
      snap: mmm.driveIn.snapshot(),
      panelHasFocus: document.getElementById('driveInPanel').contains(document.activeElement),
      radioHeld: mmm.radio ? mmm.radio.held : null,
      radioAudible: mmm.radio ? mmm.radio.audible : null,
      radioPaused: mmm.radio ? mmm.radio.audio.paused : null,
    }))()`);
    const playMp4Reqs = p.requests.filter(u => u.includes('.mp4'));
    assert.equal(playingState.snap.playing, true, 'film is playing');
    assert.equal(playingState.snap.muted, false, 'film plays unmuted inside a real tap/click gesture');
    assert.equal(playingState.panelHasFocus, false, 'pointer click blurs panel button so Space still brakes');
    assert.ok(playingState.snap.videoSrc.endsWith('.mp4'), 'video src loaded on demand');
    assert.ok(playMp4Reqs.length >= 1, 'positive control: .mp4 request appears in CDP network log after Play');
    assert.ok(playingState.snap.currentTime > 0, 'video currentTime advancing');
    if (playingState.radioHeld !== null) {
      assert.equal(playingState.radioHeld, true, 'car radio externalHold activates while film plays');
      assert.equal(playingState.radioAudible, false, 'car radio yields while film plays');
      assert.equal(playingState.radioPaused, true, 'car radio audio pauses while film plays');
    }

    await trustedClick(p, '#driveInPanel .saveSong');
    assert.equal(await p.read(`JSON.parse(localStorage.getItem('mmm.playlists')).inbox[0]`), 'word-is-bond.mp3');
    assert.equal(await p.read('mmm.driveIn.snapshot().playing'), true, 'saving the soundtrack keeps the film playing');

    // Shot of film playing at dusk with the car parked in front!
    await p.shot(join(out, 'mabou-playing-dusk.png'));

    // Optional short clip capture of the film playing on the big screen with the car parked in front!
    if (captureClip) {
      const clipFrames = join(out, '_clip_frames');
      rmSync(clipFrames, { recursive: true, force: true });
      mkdirSync(clipFrames, { recursive: true });
      // Capture 45 frames (~4.5 seconds at 10 fps)
      for (let i = 0; i < 45; i++) {
        const res = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
        writeFileSync(join(clipFrames, `f${String(i).padStart(3, '0')}.jpg`), Buffer.from(res.result.data, 'base64'));
        await sleep(85);
      }
      execFileSync('ffmpeg', [
        '-y', '-v', 'error', '-framerate', '10',
        '-i', join(clipFrames, 'f%03d.jpg'),
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-movflags', '+faststart',
        join(out, 'drive-in-clip.mp4'),
      ]);
      rmSync(clipFrames, { recursive: true, force: true });
    }

    // Keyboard Enter from car view while playing opens Screen View WITHOUT stopping the film
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 });
    await sleep(350);
    const svDesktop = await p.read(`(() => ({
      snap: mmm.driveIn.snapshot(),
      bodyClass: document.body.classList.contains('driveInView'),
      panelRect: document.getElementById('driveInPanel').getBoundingClientRect().toJSON(),
    }))()`);
    assert.equal(svDesktop.snap.screenView, true, 'Enter from car view opens Screen View');
    assert.equal(svDesktop.snap.playing, true, 'Enter from car view keeps film playing');
    assert.equal(svDesktop.bodyClass, true, 'body.driveInView set');
    assert.ok(svDesktop.panelRect.height < 180, 'control bar stays compact on desktop');
    await p.shot(join(out, 'mabou-screen-desktop.png'));

    // Portrait Phone Screen View (390x844)
    await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await p.read(`(() => { document.body.classList.add('tcOn'); window.dispatchEvent(new Event('resize')); })()`);
    await sleep(400);
    const svPhone = await p.read(`(() => {
      const panel = document.getElementById('driveInPanel').getBoundingClientRect();
      const btns = [...document.querySelectorAll('#driveInPanel button:not([hidden])')].map(b => b.getBoundingClientRect());
      return {
        panelBottom: panel.bottom,
        panelTop: panel.top,
        panelRight: panel.right,
        minTouchH: Math.min(...btns.map(b => b.height)),
      };
    })()`);
    assert.ok(svPhone.panelBottom <= 845 && svPhone.panelRight <= 391, 'phone Screen View panel fits 390x844 viewport');
    assert.ok(svPhone.minTouchH >= 40, `phone buttons maintain touch target height (got ${svPhone.minTouchH})`);
    await p.shot(join(out, 'mabou-screen-phone.png'));

    // Next film switches track cleanly
    const firstId = playingState.snap.activeFilm;
    await p.read(`(() => { document.querySelector('#driveInPanel .diNext').click(); })()`);
    await sleep(500);
    const afterNext = await p.read(`mmm.driveIn.snapshot()`);
    assert.notEqual(afterNext.activeFilm, firstId, 'Next button advances to another film');

    await trustedClick(p, '#driveInPanel .saveSong');
    assert.equal(await p.read(`JSON.parse(localStorage.getItem('mmm.playlists')).inbox[0]`), 'put-it-in-writing-2.mp3', 'the exact recording used by the film');

    // External OS pause (e.g. phone call / AirPods removed) stops playback and releases radio hold
    await p.read(`(() => { document.querySelector('video').pause(); })()`);
    await sleep(250);
    const afterExtPause = await p.read(`(() => ({
      snap: mmm.driveIn.snapshot(),
      radioHeld: mmm.radio ? mmm.radio.held : null,
    }))()`);
    assert.equal(afterExtPause.snap.playing, false, 'external video pause clears playing state');
    assert.equal(afterExtPause.snap.videoSrc, '', 'external video pause releases video src');
    if (afterExtPause.radioHeld !== null) {
      assert.equal(afterExtPause.radioHeld, false, 'external video pause releases radio hold');
    }

    // Play again then Stop cleanly (also proves VideoTexture reuse after Stop)
    await trustedClick(p, '#driveInPanel .diPlay');
    await waitForPage(p, `mmm.driveIn.snapshot().playing && mmm.driveIn.snapshot().readyState >= 2`, 'Mabou replay after pause', 120);
    await p.read(`(() => { document.querySelector('#driveInPanel .diStop').click(); })()`);
    await sleep(300);
    const afterStop = await p.read(`(() => ({
      snap: mmm.driveIn.snapshot(),
      radioHeld: mmm.radio ? mmm.radio.held : null,
    }))()`);
    assert.equal(afterStop.snap.playing, false, 'Stop ends film playback');
    assert.equal(afterStop.snap.videoSrc, '', 'Stop clears video src');
    if (afterStop.radioHeld !== null) {
      assert.equal(afterStop.radioHeld, false, 'car radio comes back after Stop');
    }
    console.log('PASS Mabou playback, iOS inline attributes, radio hold/resume, external pause, Enter/Next/Stop, desktop & portrait phone Screen View');
  } finally {
    await p.close();
  }
}

// 3. Strait Starlight Drive-In (Port Hawkesbury / Point Tupper) — Day, Dusk & Just Drive brand filter
{
  const atStrait = bayAt(straitSpec, -4.5, DRIVE_IN_LOT.rowsV[1]);
  const dayUrl = `${baseOrigin}/?area=pointtupper&mode=explore&drivein=1&at=${atStrait}&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=1&demo=1`;
  const p = await openTracked(dayUrl);
  try {
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().visible && mmm.driveIn.snapshot().inLot`, 'Strait drive-in day');
    await waitForPage(p, `mmm.driveIn.snapshot().films.length >= 3`, 'Strait drive-in manifest');

    const straitState = await p.read(`mmm.driveIn.snapshot()`);
    assert.equal(straitState.siteId, 'strait-drive-in', 'Port Hawkesbury site loaded');
    await sleep(300);
    await p.shot(join(out, 'strait-day.png'));

    // Dusk at Strait Starlight Drive-In
    const duskUrl = `${baseOrigin}/?area=pointtupper&mode=explore&drivein=1&at=${atStrait}&weather=clear&date=2026-10-12&hour=18.85&night=1&exag=1.5&hud=1&demo=1`;
    await p.navigate(duskUrl);
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().visible && mmm.driveIn.snapshot().inLot`, 'Strait drive-in dusk');
    await sleep(300);
    await p.shot(join(out, 'strait-dusk.png'));

    // Just Drive brand (?site=just on localhost): keeps named document.title, signals readiness via dataset.mmmReady,
    // and includes the owner-approved 5-film playlist.
    const justUrl = `${justOrigin}/pointtupper?site=just&drivein=1&at=${atStrait}&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=1&demo=1`;
    await p.send('Page.navigate', { url: justUrl });
    await waitForPage(p, `document.documentElement.dataset.mmmReady === 'true' && !!mmm.driveIn && mmm.driveIn.snapshot().inLot && mmm.driveIn.snapshot().films.length >= 5`, 'Just Drive Strait manifest');
    const justState = await p.read(`mmm.driveIn.snapshot()`);
    assert.equal(justState.siteId, 'strait-drive-in', 'Just Drive loads Port Hawkesbury site');
    assert.ok(justState.films.length >= 5, 'Just Drive loads all 5 approved films');
    assert.equal(justState.films.includes('where-two-rivers-meet-beat'), true, 'Just Drive includes approved where-two-rivers-meet-beat');
    console.log('PASS Strait Starlight Drive-In day/dusk & Just Drive 5-film manifest');
  } finally {
    await p.close();
  }
}

// 4. Judique Shore Road Drive-In: 24/7 loop playback & automatic car radio tuning
{
  const shoreSpec = DRIVE_IN_SITES.find(s => s.id === 'judique-shore-drive-in');
  assert.ok(shoreSpec, 'judique-shore-drive-in must exist');
  const atShore = bayAt(shoreSpec, -4.5, DRIVE_IN_LOT.rowsV[1]);
  const url = `${baseOrigin}/?area=judique&mode=explore&drivein=1&at=${atShore}&weather=clear&date=2026-10-12&hour=18.85&night=1&exag=1.5&hud=1&demo=1`;
  const p = await openTracked(url, { settle: false });
  try {
    // Force the film to win the race against the catalogue. The car must yield even on a slow load.
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      // Earlier film checks saved two songs. A duplicate correctly keeps its old inbox position.
      localStorage.removeItem('mmm.playlists');
      const original = window.fetch;
      window.fetch = async (...args) => {
        if (String(args[0]).endsWith('/radio.json')) {
          while (!window.mmm?.driveIn?.snapshot().playing) await new Promise(r => setTimeout(r, 50));
          window.startedBeforeRadio = true;
        }
        return original(...args);
      };` });
    await p.navigate(url);
    await waitForPage(p, `window.startedBeforeRadio && !!mmm.radio && mmm.driveIn.snapshot().visible && mmm.driveIn.snapshot().inLot && mmm.driveIn.snapshot().films.length >= 5`, 'Judique Shore Road drive-in');
    await waitForPage(p, `mmm.driveIn.snapshot().playing && mmm.driveIn.snapshot().radioTuned && mmm.driveIn.snapshot().readyState >= 2`, 'Judique 24/7 loop auto-play, media ready and radio auto-tune', 120);
    await sleep(600);
    const state = await p.read(`(() => ({
      snap: mmm.driveIn.snapshot(),
      radioDial: document.querySelector('#radio b')?.textContent ?? '',
      radioSong: document.querySelector('#radio span')?.textContent ?? '',
      places: [...document.querySelectorAll('#placesList button')].map(b => b.dataset.place),
    }))()`);
    const shoreMp4Reqs = p.requests.filter(u => u.includes('.mp4'));
    assert.equal(state.snap.siteId, 'judique-shore-drive-in', 'Shore Road Drive-In loaded');
    assert.equal(state.snap.playback, 'loop', 'Shore Road Drive-In uses 24/7 loop mode');
    assert.equal(state.snap.playing, true, '24/7 loop starts automatically on drive-up');
    assert.equal(state.snap.radioTuned, true, 'car radio auto-tunes on drive-up');
    assert.ok(state.snap.readyState >= 2, '24/7 loop video decoded frame ready');
    assert.ok(state.snap.currentTime > 0, '24/7 loop video advancing');
    assert.ok(shoreMp4Reqs.length >= 1, 'positive control: .mp4 fetched for 24/7 loop');
    assert.equal(state.places.includes('judique-shore-drive-in'), true, 'Places lists Shore Road Drive-In');
    assert.equal(state.places.includes('judique-chisholm-drive-in'), true, 'Places lists Chisholm-MacLean Drive-In');
    assert.ok(state.radioDial.includes('99.3'), `radio chip shows 99.3 (got ${state.radioDial})`);
    assert.ok(await p.read('mmm.radio.held && mmm.radio.audio.paused'), 'late radio stays silent under the film');
    await trustedClick(p, '#radio .saveSong');
    assert.equal(await p.read("JSON.parse(localStorage.getItem('mmm.playlists')).inbox[0]"),
      (state.snap.activeFilm === 'put-it-in-writing' ? 'put-it-in-writing-2' : state.snap.activeFilm) + '.mp3');
    await p.shot(join(out, 'judique-shore-loop.png'));

    // Verify Stop stays stopped on a 24/7 loop site (does not immediately restart at 60 Hz)
    await p.read(`(() => { document.querySelector('#driveInPanel .diStop').click(); })()`);
    await sleep(450);
    const afterLoopStop = await p.read(`mmm.driveIn.snapshot()`);
    assert.equal(afterLoopStop.playing, false, 'Stop stays stopped on a 24/7 loop site');
    assert.equal(afterLoopStop.userStopped, true, 'userStopped latches on manual Stop');
    assert.equal(afterLoopStop.radioTuned, false, 'Stop releases auto-tuned radio');
    console.log('PASS Judique Shore Road Drive-In: 24/7 auto-loop, media playback, Stop latch, auto-tuned radio (99.3), and both Judique Places entries');

    // Chisholm-MacLean Drive-In: verify second Judique theatre in the same area loads, auto-loops & tunes 99.5
    const chisholmSpec = DRIVE_IN_SITES.find(s => s.id === 'judique-chisholm-drive-in');
    assert.ok(chisholmSpec, 'judique-chisholm-drive-in must exist');
    const atChisholm = bayAt(chisholmSpec, -4.5, DRIVE_IN_LOT.rowsV[1]);
    await p.navigate(`${baseOrigin}/?area=judique&mode=explore&drivein=1&at=${atChisholm}&weather=clear&date=2026-10-12&hour=18.85&night=1&exag=1.5&hud=1&demo=1`);
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().siteId === 'judique-chisholm-drive-in' && mmm.driveIn.snapshot().playing && mmm.driveIn.snapshot().radioTuned && mmm.driveIn.snapshot().readyState >= 2`, 'Judique Chisholm-MacLean drive-in loop', 120);
    await sleep(600);
    const cmState = await p.read(`(() => ({
      snap: mmm.driveIn.snapshot(),
      radioDial: document.querySelector('#radio b')?.textContent ?? '',
    }))()`);
    assert.ok(cmState.snap.currentTime > 0, 'Chisholm loop video advancing');
    assert.ok(cmState.radioDial.includes('99.5'), `Chisholm radio chip shows 99.5 (got ${cmState.radioDial})`);
    await p.shot(join(out, 'judique-chisholm-loop.png'));
    console.log('PASS Judique Chisholm-MacLean Drive-In: 24/7 auto-loop, media playback, and auto-tuned radio (99.5)');
  } finally {
    await p.close();
  }
}

// 5. Drive with others: a saved "On" from an earlier visit must not switch the drive-in off (each driver watches their
// own film). The phone shows nothing about an empty room, so the player cannot tell why a film does not start.
{
  const spec = DRIVE_IN_SITES.find(s => s.id === 'judique-chisholm-drive-in');
  const at = bayAt(spec);
  const url = `${justOrigin}/judique?site=just&at=${at}&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=1&demo=1`;
  const p = await openTracked('about:blank', { settle: false });
  try {
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('mmm.mp', '1'); localStorage.setItem('mmm.mp.room', 'test'); } catch {}` });
    const inLot = `document.documentElement.dataset.mmmReady === 'true' && !!mmm.driveIn && mmm.driveIn.snapshot().siteId === 'judique-chisholm-drive-in' && mmm.driveIn.snapshot().visible && mmm.driveIn.inLot(mmm.vehicle)`;
    const looping = `mmm.driveIn.snapshot().playing && mmm.driveIn.snapshot().radioTuned && mmm.driveIn.snapshot().readyState >= 2`;
    const overlap = `(() => {
      const box = id => { const e = document.getElementById(id); return e && e.offsetParent !== null || e && getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none' ? e.getBoundingClientRect() : null; };
      const a = box('driveInPanel'), b = box('mpCards');
      if (!a || !b || !b.width || !b.height) return 0;
      return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    })()`;
    for (const [label, width, height, touch] of [['phone', 390, 844, true], ['desktop', 1280, 720, false]]) {
      await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: touch ? 2 : 1, mobile: touch });
      await p.send('Emulation.setTouchEmulationEnabled', { enabled: touch });
      await p.send('Page.navigate', { url: `${url}&case=${label}` });
      await waitForPage(p, inLot, `Judique room ${label}: car in the lot`);
      // Positive control: without this the case would pass on a page that has no room at all.
      const room = await p.read(`({ mp: !!mmm.mp, on: mmm.mp?.choice.on, room: mmm.mp?.choice.room })`);
      assert.deepEqual(room, { mp: true, on: true, room: 'test' }, `${label}: Drive with others is on from the saved choice`);
      await waitForPage(p, looping, `Judique room ${label}: the loop starts with Drive with others on`, 60);
      const state = await p.read(`({ snap: mmm.driveIn.snapshot(), dial: document.querySelector('#radio b')?.textContent ?? '' })`);
      assert.equal(state.snap.panelHidden, false, `${label}: film controls show in a room`);
      assert.ok(state.dial.includes('99.5'), `${label}: radio auto-tunes in a room (got ${state.dial})`);
      await sleep(700);
      if (touch) {
        // The countdown and the final scores of a room game show where the film controls are.
        for (const mark of ['class="roomCountdown"', 'id="gameResults"']) {
          const shown = await p.read(`(() => {
            const panel = document.getElementById('driveInPanel'), count = () => panel.getClientRects().length;
            const probe = document.createRange().createContextualFragment('<div ${mark}>5</div>').firstElementChild;
            document.body.append(probe); const during = count(); probe.remove(); return { during, after: count() };
          })()`);
          assert.deepEqual(shown, { during: 0, after: 1 }, `phone: film controls give way to ${mark} and come back`);
        }
      } else {
        const cards = await p.read(`document.getElementById('mpCards')?.getBoundingClientRect().height ?? 0`);
        assert.ok(cards >= 44, `desktop: room cards are on the page (height ${cards})`);
      }
      assert.equal(await p.read(overlap), 0, `${label}: film controls and room cards do not cover each other`);
      await p.shot(join(out, `judique-room-${label}.png`));
      await p.read(`document.querySelector('#driveInPanel .diView').click()`);
      await sleep(700);
      assert.equal(await p.read(`mmm.driveIn.snapshot().screenView && mmm.driveIn.snapshot().playing`), true, `${label}: Screen View works in a room`);
      assert.equal(await p.read(`(document.getElementById('mpCards')?.getClientRects().length ?? 0)`), 0, `${label}: Screen View hides the room cards`);
      await p.shot(join(out, `judique-room-${label}-screen.png`));
    }
    console.log('PASS Judique with Drive with others on: loop, controls, radio and Screen View on phone and desktop');
  } finally {
    await p.close();
  }
}

console.log(`PASS drive-in-browser (artifacts in ${out}${captureClip && existsSync(join(out, 'drive-in-clip.mp4')) ? ', including drive-in-clip.mp4' : ''})`);
