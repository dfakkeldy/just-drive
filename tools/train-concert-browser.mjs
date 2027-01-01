// Real land, vehicle, stereo master and ferry controls. Seek the media element to
// exercise cues quickly. FULL_SONG=1 also lets the whole first performance play through.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { open, sleep, exitCheck } from './cdp.mjs';

const [out, url] = process.argv.slice(2);
const area = new URL('/?mode=explore&area=pointtupper&style=poster&weather=clear&playerDate=2026-05-14&playerTime=15:30&res=1', url);
const page = await open(area + '&test=1');
const { send, read } = page, reports = [];
const state = () => read(`(() => {
  const { ferry:f, vehicle:v, camera:c, radio, scene, terrain, granvilleGreen:g } = mmm;
  const deck = f.deck, music = f.sound, song = music?.song, mix = music?.graph;
  const wave = new Float32Array(1024);
  mix?.meter.getFloatTimeDomainData(wave);
  const lamps = deck?.cars.map(o => o.getObjectByName('Warm windows').geometry.drawRange.count / 12);
  const paint = name => deck?.root.getObjectByName('Scotia II • '+name).material.color.getHexString();
  return { phase:f.phase, seconds:song?.currentTime, length:song?.duration, playing:song && !song.paused,
    sun:scene.children.find(o=>o.isDirectionalLight).color.toArray(),
    sky:scene.children.find(o=>o.isHemisphereLight).color.toArray(),
    paint:[paint('pennant'),paint('deck shadows'),paint('steam')],
    ended:song?.ended, context:mix?.meter.context.state, peak:Math.max(...wave.map(Math.abs)), drums:mix?.snare.gain.value,
    level:mix?.music.gain.value, pan:mix?.pan.pan.value,
    whistle:mix?.whistle.gain.value, train:scene.getObjectByName('Night train')?.visible, lamps,
    paused:!document.querySelector('#pauseScreen').hidden, walk:deck?.walker, gaze:deck?.gaze,
    progress:deck?.progress, vessel:deck?.root.position.toArray(), floor:g.floorY,
    car:[v.x,v.z,v.heading], near:c.near, eye:c.position.toArray(), ground:terrain.failed,
    station:radio?.tunedDial, quiet:radio?.audio.paused, held:radio?.held, aboard:document.body.classList.contains('aboard') };
})()`);
async function until(test, label, ms = 15000) {
  const deadline = Date.now() + ms;
  let p;
  do {
    p = await state();
    if (test(p)) return p;
    await sleep(46);
  } while (Date.now() < deadline);
  assert.fail(label + ' ' + JSON.stringify(p));
}
const key = (code, down) => send('Input.dispatchKeyEvent', { type:down ? 'keyDown' : 'keyUp', code,
  key:code.startsWith('Key') ? code.slice(3).toLowerCase() : code, windowsVirtualKeyCode:code === 'Enter' ? 13 : undefined,
  text:down && code === 'Enter' ? '\r' : '' });
const press = async code => { await key(code, true); await key(code, false); };
const touch = (type, ...touchPoints) => send('Input.dispatchTouchEvent', {type,touchPoints});
const centre = selector => read(`(() => {
  const b=document.querySelector('${selector}').getBoundingClientRect(), x=b.x+b.width/2, y=b.y+b.height/2;
  if (!document.elementFromPoint(x,y)?.closest('${selector}')) return null;
  return {x:Math.round(x),y:Math.round(y),id:1};
})()`);
async function tap(selector, phone) {
  const point = await centre(selector);
  assert.ok(point, selector + ' is reachable');
  if (phone) { await touch('touchStart',point); await touch('touchEnd'); }
  else for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...point, button:'left', clickCount:1 });
}

async function run(phone) {
  const name = phone ? 'phone' : 'desktop', shot = label => page.shot(`${out}/concert-${name}-${label}.png`);
  const size = (width,height) => send('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile:phone});
  await size(phone ? 390 : 1280,phone ? 844 : 800);
  await send('Emulation.setTouchEmulationEnabled', {enabled:phone, maxTouchPoints:5});
  const address = new URL(area);
  address.searchParams.set('test','train');
  if (phone) {
    // Just Drive uses a path for its area, its own radio list and a permanent page title.
    address.hostname = 'localhost'; address.pathname = '/pointtupper';
    address.searchParams.delete('area');
    address.search += '&site=just&touch=1&q=low&view=seat';
    await send('Page.navigate', {url:address.href});
    for (let i = 0; i < 240; i++) {
      await sleep(500);
      if (await read(`location.href===${JSON.stringify(address.href)} && document.documentElement.dataset.mmmReady==='true'`)) break;
    }
    assert.equal(await read('document.title'), 'Just Drive: Point Tupper and Port Hawkesbury');
  } else await page.navigate(address + '&q=high');
  const green = await until(p => p.phase === 'green' && p.held, 'real stage and radio');
  assert.ok(green.floor > 0 && green.quiet);
  assert.equal(await read('mmm.radio.storageKey'), phone ? 'mmm.radio.just' : 'mmm.radio');
  assert.equal(await read("document.querySelector('vite-error-overlay,#gameError:not([hidden])')===null && !!document.querySelector('#c')"),true);
  await shot('green');
  const play = () => tap('#trainConcert .action',phone);
  const back = () => phone ? tap('#ferryControls button',true) : press('Escape');
  const seek = async t => {
    await read(`mmm.ferry.sound.song.currentTime=${t}`);
    const p = await until(p => p.seconds >= t+.11 && p.playing && p.peak > .001, 'playing at ' + t);
    assert.ok(p.seconds < t + 3,'recording clock');
    return p;
  };
  await play();
  const intro = await until(p => p.phase==='intro' && p.playing && p.peak>.001,'audible opening');
  assert.ok(intro.length>144 && intro.length<145);
  assert.equal(intro.context,'running');
  await tap('#trainConcert .saveSong',phone);
  assert.equal(await read("JSON.parse(localStorage.getItem('mmm.playlists')).inbox[0]"), 'the-train-came-over-on-a-boat.mp3');
  assert.ok((await state()).playing, 'saving keeps the concert playing');
  const cue = t => process.env.FULL_SONG ? until(p=>p.seconds>=t,'real time '+t,65000) : seek(t);
  await cue(1.58); await shot('flight');
  await cue(5.31); await shot('steam');
  if (!process.env.FULL_SONG) await seek(12.7);
  const first = await until(p => p.aboard && p.seconds>13 && p.peak>.003,'aboard',30000);
  const still = await until(p => p.progress > first.progress + .003,'sailing');
  assert.deepEqual(still.walk,first.walk); assert.ok(first.vessel[0] - still.vessel[0] > 4);
  assert.deepEqual(still.car,green.car); assert.ok(still.quiet && still.held);
  assert.deepEqual(still.lamps,[10,10]);
  assert.deepEqual(still.paint,['ef4029','142c42','fff0cc']);
  await shot('opening');
  if (phone) await tap('#trainConcert .pause',true); else await press('KeyP');
  const paused = await until(p => p.paused && !p.playing && p.context==='suspended','pause music');
  await sleep(360);
  assert.equal((await state()).seconds,paused.seconds);
  assert.equal((await state()).progress,paused.progress);
  if (phone) await tap('#resumeGame',true); else await press('Escape');
  await until(p => !p.paused && p.playing && p.seconds > paused.seconds + .15,'resume the same take');
  await tap('#trainConcert .mute',phone);
  await until(p => p.peak===0 && p.playing,'mute');
  await tap('#trainConcert .mute',phone);
  await until(p => p.peak>.001,'unmute');
  const night = await cue(59.5);
  assert.ok(night.lamps[0]+night.lamps[1] < 20);
  const train = await cue(64.25);
  assert.ok(train.train && train.progress < .4); assert.deepEqual(train.lamps,[0,0]);
  assert.ok(train.sun[0] < .01 && train.sky[0] < .04, 'night on the shore too');
  await shot('causeway');
  const solo = await cue(88);
  assert.ok(!solo.train); assert.deepEqual(solo.lamps,[10,10]);
  await shot('solo');
  const fog = await cue(108.87);
  assert.ok(fog.sky[0] > .4, 'grey light on the shore');
  await until(p => p.whistle>.006,'whistle in fog');
  await shot('fog');
  const sunset = await cue(127);
  assert.ok(sunset.sun[0] > sunset.sun[2] * 3, 'sunset lights the shore');
  await shot('sunset');
  if (!process.env.FULL_SONG) await seek(141);
  const arrived = await until(p => p.ended && p.phase==='arrival','last sample',25000);
  assert.equal(arrived.progress,1);
  assert.deepEqual(arrived.walk,first.walk);
  await sleep(660); assert.equal((await state()).phase,'arrival');
  assert.equal(await read("document.querySelector('#ferryControls p').getClientRects().length"),0);
  await shot('arrival');
  await tap('#trainConcert .pause',phone);
  await until(p=>p.paused && p.ended && p.context==='suspended','pause at Mulgrave');
  await tap('#resumeGame',phone);
  await until(p=>!p.paused && p.ended && p.context==='running','resume without restarting the song');
  await back();
  const lawn = await until(p=>p.phase==='green' && !p.aboard,'back to the lawn');
  await until(p=>p.sun[2]===green.sun[2] && p.sky[0]===green.sky[0],'restore daylight');
  assert.deepEqual(lawn.car,green.car); assert.equal(lawn.station,green.station);
  assert.equal(await read("mmm.scene.getObjectByName('Scotia II')===undefined && !document.querySelector('#ferryControls')"),true);
  await shot('lawn');
  await play();
  await until(p=>p.seconds>0 && p.seconds<3 && p.playing,'replay from the beginning');
  await seek(78);
  const again = await until(p=>p.aboard && p.progress>0,'reboard');
  assert.deepEqual(again.walk,first.walk);
  const stick = phone && await centre('#ferryControls .stick');
  if (phone) {
    const side = { ...stick, y:stick.y-39 };
    await touch('touchStart',stick); await touch('touchMove',side);
    await touch('touchStart',side,{x:253,y:334,id:2});
    await touch('touchMove',side,{x:286,y:337,id:2});
    await until(p=>p.walk.x>again.walk.x+.48 && p.gaze.heading>again.gaze.heading+.1,'two-finger walk');
    await touch('touchEnd');
    await size(844,390); await sleep(360);
    await shot('landscape');
  } else {
    await key('KeyW',true); await until(p=>p.walk.x > -1.65,'by the band'); await key('KeyW',false);
    await key('KeyA',true); await until(p=>p.walk.z<6.43,'around the trombone'); await key('KeyA',false);
    await key('KeyW',true); await until(p=>p.walk.x>1.94,'behind the band'); await key('KeyW',false);
    await key('KeyD',true); await until(p=>p.walk.z>8,'by the drummer'); await key('KeyD',false);
    await until(p=>p.drums>.6 && p.peak>.001,'drum EQ and real music');
    await key('KeyD',true); await until(p=>p.walk.z>10.5,'in the opening'); await key('KeyD',false);
    await key('KeyW',true); await until(p=>p.walk.x>7.43,'through the cars to the rail'); await key('KeyW',false);
    await shot('rail');
  }
  const walked = await state();
  assert.ok(walked.seconds>again.seconds && walked.progress>again.progress);
  if (!phone) {
    // The ferry-browser route drives the stairs both ways. On replay, sample the
    // same spot at three cues and both listening directions from the bow.
    async function listenAt(x,z,heading,level='deck') {
      await read(`Object.assign(mmm.ferry.deck.walker,{x:${x},z:${z},level:'${level}'});
        Object.assign(mmm.ferry.deck.gaze,{heading:${heading},pitch:-.12});true`);
      await sleep(260);
      return state();
    }
    const left = await listenAt(3,11,0), right = await listenAt(-3,11,0);
    assert.ok(left.pan<-.3 && right.pan>.3,'crossing the band swaps sides');
    const away = await listenAt(0,-44,0), facing = await listenAt(0,-44,Math.PI);
    assert.ok(away.level>.4 && away.level<facing.level-.05,'the band is behind the listener');
    await listenAt(0,-17.6,0,'bridge');
    for (const [cueTime,label] of [[63.66,'night'],[109,'fog'],[134,'sunset']]) {
      await seek(cueTime);
      await shot('helm-'+label);
    }
    await seek(27);
    await listenAt(0,44,Math.PI); await shot('wake');
  }
  await back(); await until(p=>p.phase==='green','early return');
  await tap('#trainConcert .exit',phone);
  const car = await until(p=>p.phase==='car' && !p.held && (!p.station || !p.quiet),'radio and drive return');
  assert.equal(car.ground,0);
  assert.deepEqual(car.car,green.car); assert.equal(car.station,green.station);
  assert.equal(car.near,phone ? .45 : .3);
  assert.ok(await read("!mmm.scene.getObjectByName('Granville Green • concert') && !mmm.scene.getObjectByName('Night train')"));
  await shot('drive');
  await tap('#gear',phone);
  assert.ok(await read("document.querySelector('#settings').classList.contains('open') && getComputedStyle(document.querySelector('#trainConcert .invite')).visibility==='hidden'"),'the invite yields to Settings');
  await press('Escape');
  await tap('#trainConcert .invite',phone);
  await until(p=>p.phase==='green' && p.held,'second visit');
  await play(); await until(p=>p.playing,'early exit during intro');
  await tap('#trainConcert .exit',phone);
  await until(p=>p.phase==='green' && !p.playing,'cancel opening');
  if (!phone) {
    await send('Network.enable');
    await send('Network.setCacheDisabled',{cacheDisabled:true});
    await send('Network.setBlockedURLs',{urls:['*the-train-came-over-on-a-boat.mp3*']});
    await play();
    await until(p=>p.phase==='green' && !p.playing,'missing song returns to the lawn');
    assert.equal(await read("document.querySelector('#trainConcert .status').hidden"),false);
    await send('Network.setBlockedURLs',{urls:[]});
    await send('Network.setCacheDisabled',{cacheDisabled:false});
    await play(); await until(p=>p.playing && p.peak>.001,'recover after missing song');
    await read('mmm.ferry.sound.song.pause()');
    await until(p=>p.paused && !p.playing,'external audio interruption');
    await press('Escape'); await until(p=>p.playing,'resume interrupted song');
    await press('Escape'); await until(p=>p.phase==='green','leave on Escape');
  }
  await tap('#trainConcert .exit',phone);
  await until(p=>p.phase==='car' && !p.held,'leave after cancel');
  reports.push({name,green,intro,first,still,paused,night,train,solo,fog,sunset,arrived,lawn,again,walked,car});
  console.log('PASS',name,'Green, recording, pause, cues, arrival, replay, walk and same drive');
}

try {
  assert.equal(await read("performance.getEntriesByType('resource').some(e=>e.name.includes('/src/train-') || e.name.includes('/src/ferry'))"), false);
  await page.navigate(area+'&test=train&show=paper&radio=0');
  assert.ok(await read("!window.mmm.ferry && !document.querySelector('#trainConcert') && !performance.getEntriesByType('resource').some(e=>e.name.includes('/src/train-'))"),'the train leaves the stage to other shows');
  await run(false); await run(true);
  assert.deepEqual(page.errors,[]);
} finally {
  writeFileSync(out+'/concert.json',JSON.stringify(reports,null,2));
  await page.close();
}
exitCheck();
