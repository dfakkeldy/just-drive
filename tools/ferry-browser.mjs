// Exercise the actual game. Use the same walk and return from both control layouts.
// HUD=1 RUN=ferry-browser.mjs tools/yard-shots.sh 1280 800
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { open, sleep, exitCheck } from './cdp.mjs';

const [out, url] = process.argv.slice(2);
const base = new URL('/?mode=explore&area=pointtupper&style=poster&radio=0&engine=0&weather=clear&playerDate=2026-05-14&playerTime=15:30&res=1', url);
const page = await open(base + '&test=1');
const { read, send } = page;
const report = [];
const pose = () => read(`(() => {
  const {ferry,camera,vehicle,terrain} = mmm, r = ferry?.ride;
  return { car:[vehicle.x, vehicle.z, vehicle.heading], error:terrain.failed,
    fov:camera.fov, near:camera.near, low:mmm.low,
    eye:r?.root.worldToLocal(camera.position.clone()).toArray(), walk:r?.walker,
    heading:r?.gaze.heading, pitch:r?.gaze.pitch, progress:r?.progress,
    boat:r?.root.position.toArray(), bow:r?.root.rotation.y,
    paused:!document.getElementById('pauseScreen').hidden,
    wash:r?.root.getObjectByName('Scotia II • wash')?.visible,
    mounts:r && [r.band,...r.cars].map(m => m.position.toArray()),
    aboard:document.body.classList.contains('aboard') };
})()`);
const key = (code, down) => send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code,
  windowsVirtualKeyCode: code === 'Enter' ? 13 : code === 'Space' ? 32 : undefined,
  text: down && code === 'Enter' ? '\r' : down && code === 'Space' ? ' ' : undefined,
  key: code.startsWith('Key') ? code.slice(3).toLowerCase() : code === 'Space' ? ' ' : code });
const press = async code => { await key(code, true); await key(code, false); };
const touches = (type, ...touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints });
const centre = selector => read(`(() => { const b=document.querySelector('${selector}').getBoundingClientRect();
  return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2),id:1} })()`);
async function until(predicate, description, limit = 12000) {
  const deadline = Date.now() + limit;
  do {
    const p = await pose();
    if (p && predicate(p)) return p;
    await sleep(36);
  } while (Date.now() < deadline);
  assert.fail(description + ': ' + JSON.stringify(await pose()));
}

async function walk(phone) {
  const name = phone ? 'phone' : 'desktop';
  const width = phone ? 390 : 1280, height = phone ? 844 : 800;
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone });
  await size(width, height);
  await send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: 5 });
  await page.navigate(base + '&test=ferry' + (phone ? '&q=low&touch=1' : '&q=high'));
  const shot = label => page.shot(`${out}/ferry-${name}-${label}.png`);
  const first = await until(p => p.aboard && p.wash, 'under way');
  assert.equal(first.low, phone);
  assert.deepEqual(first.mounts, [[0,0,11],[4,0,0],[4,0,20]]);
  const standing = await until(p => p.progress - first.progress > 0.004, 'sailing at rest');
  assert.deepEqual(standing.walk, first.walk);
  assert.ok(first.boat[0] - standing.boat[0] > 5 && first.bow !== standing.bow);
  assert.ok(first.eye.every((x, i) => Math.abs(x - standing.eye[i]) < 1e-5), 'no drift in any direction');
  const frame = await read(`(() => {
    const band=mmm.ferry.ride.band.children[0], p=mmm.camera.position.clone(), vertices=band.geometry.attributes.position;
    let edge=0;
    for(let i=0;i<vertices.count;i++) {
      band.localToWorld(p.fromBufferAttribute(vertices,i)).project(mmm.camera);
      edge=Math.max(edge,Math.abs(p.x),Math.abs(p.y));
    }
    return edge;
  })()`);
  assert.ok(frame < 0.97, 'each stand-in fits inside the audience frame: ' + frame);
  await shot('audience');
  for (const k of ['KeyM','KeyL','KeyI','KeyF']) await press(k);
  assert.ok((await until(p => p.progress > standing.progress + 0.001, 'no map or replay on deck')).aboard);
  if (!phone) {
    await press('KeyP');
    const held = await until(p => p.paused, 'pause');
    assert.equal(await read("document.getElementById('pauseTitle').textContent"), 'Paused');
    assert.equal(await read("document.querySelector('#pauseSwitch')?.getClientRects().length ?? 0"), 0, 'stay on the boat');
    await sleep(250);
    assert.equal((await pose()).progress, held.progress);
    await press('Escape'); await until(p => !p.paused && p.aboard, 'resume');
    await read(`window.showButton=document.createElement('button');
      showButton.className='ferryShow';showButton.dataset.hits='0';
      showButton.onclick=()=>showButton.dataset.hits++;document.body.append(showButton);showButton.focus()`);
    await press('Enter');
    assert.equal(await read('showButton.dataset.hits'), '1', 'the show button accepts Enter');
    await press('Space');
    assert.equal(await read('showButton.dataset.hits'), '2', 'show buttons own keyboard activation');
    await read('showButton.remove()');
  } else {
    await read("document.body.classList.add('homeScreen')");
    assert.ok(await read("document.querySelector('#ferryControls button').getBoundingClientRect().top >= 86"), 'standalone safe top');
    await read("document.body.classList.remove('homeScreen')");
  }
  const stick = await centre('#ferryControls .stick');
  async function drive(axis, sign, done, label) {
    const code = axis === 'x' ? sign > 0 ? 'KeyD' : 'KeyA' : sign > 0 ? 'KeyS' : 'KeyW';
    if (phone) {
      await touches('touchStart', stick);
      await touches('touchMove', { ...stick, [axis === 'x' ? 'x' : 'y']: (axis === 'x' ? stick.x : stick.y) + 39 * sign });
    } else await key(code, true);
    try { await until(done, label); }
    finally { if (phone) await touches('touchEnd'); else await key(code, false); }
    await sleep(85);
    const state = await pose();
    console.log(name, label, state.walk);
    return state;
  }
  async function look(heading, pitch) {
    const current = await pose();
    const scale = Math.min(width, 840) / 3.1;
    const dx = Math.round((heading - current.heading) * scale), dy = Math.round((current.pitch - pitch) * scale);
    const from = { x: Math.round((width - dx) / 2), y: Math.round((height - dy) / 2), id: 2 };
    const to = { ...from, x: from.x + dx, y: from.y + dy };
    if (phone) {
      await touches('touchStart', from);
      await touches('touchMove', to);
      await touches('touchEnd');
    } else {
      for (const [type, point] of [['mousePressed', from], ['mouseMoved', to], ['mouseReleased', to]]) {
        await send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
      }
    }
    const after = await until(p => Math.abs(p.heading - heading) < 0.012 && Math.abs(p.pitch - pitch) < 0.012, 'drag to look');
    assert.deepEqual(after.walk, current.walk);
  }
  await look(0, 0.14);
  const atBand = await drive('x', 1, p => p.walk.x > -1.67, 'walk up to band');
  assert.ok(atBand.walk.x <= -1.52);
  await drive('z', -1, p => p.walk.z < 6.55, 'walk around band');
  await drive('x', 1, p => p.walk.x > 2.2, 'stand between band and paper');
  const atCar = await drive('x', 1, p => p.walk.x > 3.42, 'paper face');
  assert.ok(atCar.walk.x < 3.58);
  await drive('z', 1, p => p.walk.z > 9.2, 'pass cut edge');
  await drive('x', 1, p => p.walk.x > 5.35, 'between cars');
  await shot('cars');
  const atRail = await drive('x', 1, p => p.walk.x > 7.44, 'starboard rail');
  assert.ok(atRail.walk.x <= 7.6);
  await look(2, -0.74);
  await shot('rail');
  await look(0, 0.11);
  await drive('x', -1, p => p.walk.x < 2.22, 'back through gap');
  await drive('z', -1, p => p.walk.z < 5.9, 'forward of stage');
  await drive('x', -1, p => p.walk.x < -3.7, 'port passage');
  await drive('z', -1, p => p.walk.z < -4.05, 'stair approach');
  await drive('x', -1, p => p.walk.x < -5.58, 'line up with stairs');
  const up = await drive('z', -1, p => p.walk.z < -15.45, 'climb');
  assert.equal(up.walk.level, 'bridge');
  assert.ok(Math.abs(up.eye[1] - 8.02) < 0.001);
  await drive('x', 1, p => p.walk.x > -0.18, 'find door');
  await drive('z', -1, p => p.walk.z < -17.55, 'at wheel');
  await look(0, -0.22);
  await shot('wheel');
  await drive('z', 1, p => p.walk.z > -15.68, 'out the door');
  await drive('x', -1, p => p.walk.x < -5.78, 'upper landing');
  await look(1.65, -0.3); await look(Math.PI, -0.56);
  await shot('stairs');
  await look(1.65, -0.3); await look(0, 0.22);
  const below = await drive('z', 1, p => p.walk.level === 'deck', 'back down');
  assert.ok(Math.abs(below.eye[1] - 1.62) < 0.001);
  assert.deepEqual(below.car, first.car);
  if (phone) {
    const start = { x: 248, y: 365, id: 2 }, thumb = { ...stick, y: stick.y + 39 };
    await touches('touchStart', stick);
    await touches('touchMove', thumb);
    await touches('touchStart', thumb, start);
    await touches('touchMove', thumb, { ...start, x: 301 });
    await until(p => p.walk.z > below.walk.z + 0.35 && p.heading > 0.32, 'walk and turn with two fingers');
    await touches('touchEnd');
    await size(844, 390);
    await sleep(400);
    await shot('landscape');
    const back = await centre('#ferryControls button');
    assert.ok(back.x > 10 && back.x < 834 && back.y > 10 && back.y < 380);
    await touches('touchStart', back); await touches('touchEnd');
  } else await press('Escape');
  const returned = await until(p => !p.aboard && !p.paused, 'return');
  assert.deepEqual(returned.car, first.car);
  assert.equal(returned.near, phone ? 0.45 : 0.3);
  assert.equal(await read("mmm.scene.getObjectByName('Scotia II') === undefined && !document.querySelector('#ferryControls')"), true);
  await sleep(650); await shot('return');
  assert.equal(await read(`(() => {
    const b = document.querySelector('#boardFerry').getBoundingClientRect();
    return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.id;
  })()`), 'boardFerry', 'reboarding is reachable');
  const boarding = await centre('#boardFerry');
  if (phone) { await touches('touchStart', boarding); await touches('touchEnd'); }
  else await read("document.querySelector('#boardFerry').click()");
  const again = await until(p => p.aboard && p.wash, 'reboard');
  assert.deepEqual(again.walk, first.walk);
  await read('mmm.ferry.playing=false;mmm.ferry.ride.setCrossing(1)');
  await until(p => p.progress === 1 && !p.wash, 'wake fades at Mulgrave');
  await shot('arrival');
  await read('mmm.ferry.ride.setCrossing(0.42)');
  await sleep(125);
  assert.equal((await pose()).wash, false, 'placing the boat at rest does not start a wake');
  await read('mmm.ferry.ride.setCrossing(0.421)');
  await sleep(125);
  assert.equal((await pose()).wash, false, 'a small positioning correction also stays still');
  await read('mmm.ferry.ride.setCrossing(1)');
  await press('Escape');
  const home = await until(p => !p.aboard && !p.paused, 'return after arrival');
  assert.deepEqual(home.car, first.car);
  assert.equal(home.error, 0);
  report.push({name, first, standing, atBand, atRail, up, below, returned, again, home});
}

try {
  assert.equal(await read("performance.getEntriesByType('resource').some(e=>e.name.includes('/src/ferry'))"), false, 'ordinary visits do not load the ferry');
  await walk(false); await walk(true);
  assert.deepEqual(page.errors, []);
  console.log('PASS moving ferry, desktop and phone input, deck, stairs, wheelhouse, early return and replay through arrival');
} finally {
  writeFileSync(out + '/ferry-walk.json', JSON.stringify(report, null, 2));
  await page.close();
}
exitCheck();
