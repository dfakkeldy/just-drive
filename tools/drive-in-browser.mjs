// Real browser verification and visual captures for the invented drive-in cinemas (Mabou + Port Hawkesbury).
// RUN=drive-in-browser.mjs VIEWS="drivein|mode=explore&drivein=1&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1" tools/yard-shots.sh 1280 720
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open, sleep } from './cdp.mjs';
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

async function trackRequests(p) {
  const urls = [];
  const origSend = p.send.bind(p);
  await origSend('Network.enable');
  return urls;
}

// 1. Default hidden isolation (no ?drivein=1) + zero pre-download with ?drivein=1 far from lot + 1884 exclusion.
{
  const p = await open(`${baseOrigin}/?mode=explore&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1`);
  try {
    await waitForPage(p, `document.title === 'settled'`, 'default Mabou settled');
    const def = await p.read(`(() => ({
      hasDriveIn: !!mmm.driveIn,
      hasPanel: !!document.getElementById('driveInPanel'),
      videoResources: performance.getEntriesByType('resource').map(r => r.name).filter(u => u.includes('/video/') || u.includes('drive-in.ts')),
      places: [...document.querySelectorAll('#placesList button')].map(b => b.dataset.place),
    }))()`);
    assert.equal(def.hasDriveIn, false, 'default page has no driveIn while DRIVE_IN_OFFERED is false');
    assert.equal(def.hasPanel, false, 'default page mounts no #driveInPanel');
    assert.deepEqual(def.videoResources, [], 'default page loads no video or drive-in chunk');
    assert.equal(def.places.includes('mabou-drive-in'), false, 'default page hides drive-in from Places');

    // With ?drivein=1 at Mabou village (4.4 km away): still ZERO drive-in 3D chunk, ZERO videos.json, ZERO .mp4!
    await p.navigate(`${baseOrigin}/?mode=explore&drivein=1&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1`);
    await waitForPage(p, `document.title === 'settled'`, 'Mabou village with ?drivein=1');
    const far = await p.read(`(() => ({
      hasDriveIn: !!mmm.driveIn,
      videoResources: performance.getEntriesByType('resource').map(r => r.name).filter(u => u.includes('/video/') || u.includes('drive-in.ts')),
      places: [...document.querySelectorAll('#placesList button')].map(b => b.dataset.place),
    }))()`);
    assert.equal(far.hasDriveIn, false, 'drive-in 3D chunk stays unbuilt when 4.4 km away at village start');
    assert.deepEqual(far.videoResources, [], 'zero video/chunk requests at village start even with ?drivein=1');
    assert.equal(far.places.includes('mabou-drive-in'), true, '?drivein=1 registers Mabou Starlight Drive-In in Places');

    // Kept out of 1884 even with ?drivein=1.
    await p.navigate(`${baseOrigin}/?era=1884&mode=explore&drivein=1&weather=clear&date=2026-10-12&hour=14&exag=1.5&demo=1`);
    await waitForPage(p, `document.title === 'settled'`, '1884 Mabou with ?drivein=1');
    const era = await p.read(`(() => ({
      hasDriveIn: !!mmm.driveIn,
      places: [...document.querySelectorAll('#placesList button')].map(b => b.dataset.place),
    }))()`);
    assert.equal(era.hasDriveIn, false, 'drive-in stays out of 1884');
    assert.equal(era.places.includes('mabou-drive-in'), false, 'drive-in Places entry stays out of 1884');
    console.log('PASS isolation: hidden default, zero start-up load at village, and 1884 exclusion');
  } finally {
    await p.close();
  }
}

// 2. Mabou Starlight Drive-In: Day, Road view, Dusk, Art Style, Video Playback + Radio Handoff + Screen View (Desktop & Portrait Phone)
{
  const atMabou = bayAt(mabouSpec, -4.5, DRIVE_IN_LOT.rowsV[1]);
  const dayUrl = `${baseOrigin}/?mode=explore&drivein=1&at=${atMabou}&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=1&demo=1`;
  const p = await open(dayUrl);
  try {
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().visible && mmm.driveIn.snapshot().inLot`, 'Mabou drive-in day');
    // Wait briefly for lazy videos.json manifest (no MP4 yet!)
    await waitForPage(p, `mmm.driveIn.snapshot().films.length >= 3 || document.querySelector('#driveInPanel .diStatus')?.textContent?.includes('No films')`, 'Mabou drive-in manifest');

    const beforePlay = await p.read(`(() => ({
      snap: mmm.driveIn.snapshot(),
      mp4Requests: performance.getEntriesByType('resource').map(r => r.name).filter(u => u.endsWith('.mp4')),
    }))()`);
    assert.equal(beforePlay.snap.visible, true, 'Mabou drive-in visible in lot');
    assert.equal(beforePlay.snap.inLot, true, 'car detected in viewing lot');
    assert.equal(beforePlay.snap.panelHidden, false, 'drive-in control panel visible in lot');
    assert.equal(beforePlay.snap.playsInline, true, 'video.playsInline set for iOS Safari');
    assert.equal(beforePlay.snap.hasPlaysInlineAttr, true, 'playsinline attribute set');
    assert.equal(beforePlay.snap.hasWebkitPlaysInlineAttr, true, 'webkit-playsinline attribute set');
    assert.deepEqual(beforePlay.mp4Requests, [], 'ZERO .mp4 downloads before player chooses a film');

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
    await waitForPage(p, `mmm.driveIn.snapshot().films.length >= 3 || document.querySelector('#driveInPanel .diStatus')?.textContent?.includes('No films')`, 'Mabou dusk manifest');
    await sleep(300);
    await p.shot(join(out, 'mabou-dusk.png'));

    const hasFilms = await p.read(`mmm.driveIn.snapshot().films.length > 0`);
    if (hasFilms) {
      // Prime car radio, click Play via real trusted mouse click, verify unmuted inline playback & radio yield.
      await p.read(`(() => { mmm.radio?.start(); })()`);
      await sleep(300);
      await trustedClick(p, '#driveInPanel .diPlay');
      await waitForPage(p, `mmm.driveIn.snapshot().playing && mmm.driveIn.snapshot().readyState >= 2`, 'Mabou video playing', 120);
      // Let video play slightly so an interesting frame is on the big screen
      await p.read(`(() => { const v = document.querySelector('video'); if (v && Number.isFinite(v.duration) && v.duration > 30) v.currentTime = 24; })()`);
      await sleep(1200);

      const playingState = await p.read(`(() => ({
        snap: mmm.driveIn.snapshot(),
        radioAudible: mmm.radio ? mmm.radio.audible : null,
        radioPaused: mmm.radio ? mmm.radio.audio.paused : null,
      }))()`);
      assert.equal(playingState.snap.playing, true, 'film is playing');
      assert.equal(playingState.snap.muted, false, 'film plays unmuted inside a real tap/click gesture');
      assert.ok(playingState.snap.videoSrc.endsWith('.mp4'), 'video src loaded on demand');
      assert.ok(playingState.snap.currentTime > 0, 'video currentTime advancing');
      if (playingState.radioAudible !== null) {
        assert.equal(playingState.radioAudible, false, 'car radio yields while film plays');
        assert.equal(playingState.radioPaused, true, 'car radio audio pauses while film plays');
      }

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

      // Desktop Screen View
      await p.read(`(() => { document.querySelector('#driveInPanel .diView').click(); })()`);
      await sleep(350);
      const svDesktop = await p.read(`(() => ({
        screenView: mmm.driveIn.snapshot().screenView,
        bodyClass: document.body.classList.contains('driveInView'),
        panelRect: document.getElementById('driveInPanel').getBoundingClientRect().toJSON(),
      }))()`);
      assert.equal(svDesktop.screenView, true, 'Screen View enabled');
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

      // Stop releases video src and restores car radio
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
      console.log('PASS Mabou playback, iOS inline attributes, radio yield/resume, Next/Stop, desktop & portrait phone Screen View');
    } else {
      console.log('NOTE no local data/video/out films built; skipped playback assertions');
    }
  } finally {
    await p.close();
  }
}

// 3. Strait Starlight Drive-In (Port Hawkesbury / Point Tupper) — Day, Dusk & Just Drive brand filter
{
  const atStrait = bayAt(straitSpec, -4.5, DRIVE_IN_LOT.rowsV[1]);
  const dayUrl = `${baseOrigin}/?area=pointtupper&mode=explore&drivein=1&at=${atStrait}&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=1&demo=1`;
  const p = await open(dayUrl);
  try {
    await waitForPage(p, `document.title === 'settled' && !!mmm.driveIn && mmm.driveIn.snapshot().visible && mmm.driveIn.snapshot().inLot`, 'Strait drive-in day');
    await waitForPage(p, `mmm.driveIn.snapshot().films.length >= 3 || document.querySelector('#driveInPanel .diStatus')?.textContent?.includes('No films')`, 'Strait drive-in manifest');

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
    // and filters out the mail-route film (where-two-rivers-meet-beat).
    const justUrl = `${justOrigin}/pointtupper?site=just&drivein=1&at=${atStrait}&weather=clear&date=2026-10-12&hour=14&exag=1.5&hud=1&demo=1`;
    await p.send('Page.navigate', { url: justUrl });
    await waitForPage(p, `document.documentElement.dataset.mmmReady === 'true' && !!mmm.driveIn && mmm.driveIn.snapshot().inLot && (mmm.driveIn.snapshot().films.length >= 2 || document.querySelector('#driveInPanel .diStatus')?.textContent?.includes('No films'))`, 'Just Drive Strait manifest');
    const justState = await p.read(`mmm.driveIn.snapshot()`);
    assert.equal(justState.siteId, 'strait-drive-in', 'Just Drive loads Port Hawkesbury site');
    assert.equal(justState.films.includes('where-two-rivers-meet-beat'), false, 'Just Drive filters out mail-route film');
    console.log('PASS Strait Starlight Drive-In day/dusk & Just Drive brand filter');
  } finally {
    await p.close();
  }
}

console.log(`PASS drive-in-browser (artifacts in ${out}${captureClip && existsSync(join(out, 'drive-in-clip.mp4')) ? ', including drive-in-clip.mp4' : ''})`);
