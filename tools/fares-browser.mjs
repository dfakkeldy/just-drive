// A cab shift in the game: start it from Places, watch fares in a row at night, take over, pause, reset, end; then a
// shift by hand, and the panel on three phone screens. The drive uses the page's own input seam and physics, some steps
// for each frame, so it goes faster than real time. FARES_PART="watch drive phone" picks parts, FARES_SHOTS=1 saves pictures.
// Usage: HUD=1 RUN=fares-browser.mjs VIEWS="fares|area=pointtupper&mode=explore" tools/yard-shots.sh 1280 720
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { open, sleep } from './cdp.mjs';
const [out, first] = process.argv.slice(2), host = new URL(first).origin, parts = (process.env.FARES_PART ?? 'watch drive phone').split(' ');
const base = `${host}/?area=pointtupper&mode=explore&radio=0&hud=1&q=low`, night = '&playerDate=2026-10-20&playerTime=21:40', day = '&playerDate=2026-09-12&playerTime=15:00';
mkdirSync(out, { recursive: true });
const page = await open(base + '&test=1' + night), { read, send } = page, shot = name => process.env.FARES_SHOTS === '1' ? page.shot(`${out}/fares-${name}.png`) : null;
const state = `(()=>{const m=mmm,c=m.cab,j=c?.fares?.job;return {ride:m.vehicleId,on:c?.working,auto:j?.auto,paused:j?.paused,phase:j?.phase,clock:j?.clock,name:j?.call?.who.name,fares:j?.fares.length,lost:j?.lost,total:j?.total,trip:c?.driver.state,people:c?.fares?.scene.people,watching:c?.fares?.scene.watching,speed:m.vehicle.speed,x:m.vehicle.x,z:m.vehicle.z,
  title:document.querySelector('#cabPanel strong')?.textContent,note:document.querySelector('#cabPanel div>span')?.textContent,shown:[...document.querySelectorAll('#cabPanel button')].filter(b=>!b.hidden&&b.style.visibility!=='hidden'&&b.getClientRects().length).map(b=>b.textContent).join('|')}})()`;
async function waitFor(test, what, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(120)) { try { if (await read(test)) return; } catch (error) { if (!/context|navigat|Cannot find|undefined/i.test(String(error))) throw error; } }
  assert.fail('Timed out waiting for ' + what + ': ' + JSON.stringify(await read(state).catch(() => null)));
}
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: { ArrowLeft: 37, ArrowUp: 38, KeyJ: 74, KeyR: 82, KeyV: 86 }[code] });
const tap = async (code, ms = 200) => { await key('keyDown', code); await sleep(ms); await key('keyUp', code); };
const tapEnter = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 }); };
// Extra steps for each frame, in the game's own order. `hand` gives the pedals of a player who knows the way.
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.short=()=>{
  // The lights keep real time, and this check does not. cab-browser has the stop at a red light.
  mmm.cab.world.signals=null;const d=mmm.cab.fares.job.desk;d.bands=[[350,1100],[350,1100],[350,1100],[350,1100]];};
window.work=(stop,hand=false,limit=900)=>new Promise(done=>{const m=mmm,c=m.cab,j=c.fares.job,seen={waiting:0,aboard:0,leaving:0,watching:0,inside:0,jump:0,top:0,open:0,names:[]};let t=0,x=m.vehicle.x,z=m.vehicle.z,asked='';const hands=window.hands??=new c.driver.constructor(c.driver.net,c.driver.spec);
  const note=()=>{const v=m.vehicle,p=c.fares.scene.people;seen.jump=Math.max(seen.jump,Math.hypot(v.x-x,v.z-z));x=v.x;z=v.z;seen.top=Math.max(seen.top,v.speed);if(j.locked)seen.open=Math.max(seen.open,Math.abs(v.speed));
    if(p.waiting)seen.waiting++;if(p.aboard)seen.aboard++;if(p.leaving)seen.leaving++;if(c.fares.scene.watching)seen.watching++;if(j.call&&!seen.names.includes(j.call.to.id))seen.names.push(j.call.to.id);};
  const own=()=>{const no={throttle:0,steer:0,handbrake:false};if(!hand||j.auto||!j.target||j.locked)return no;const k=j.call.id+j.phase;if(k!==asked){asked=k;hands.request(m.vehicle,{...j.target,side:'same',reach:16},k);}return hands.drive(1/60,m.vehicle,{bodies:[],signal:Infinity,held:false,signalled:()=>false})??no;};
  const tick=()=>{for(let i=0;i<7&&m.terrain.surfaceAt(m.vehicle.x,m.vehicle.z)?.level!==undefined&&!stop(j,c);i++){if(hand&&j.phase==='call'&&j.call)j.take();m.driveVehicle(1/60,c.input(1/60,own()));c.update(1/60,true);note();t+=1/60;}
    if(stop(j,c)||t>limit){seen.seconds=Math.round(t);done(seen);}else requestAnimationFrame(tick);};tick();})` });
/** The state in the very frame that the condition came true. */
const at = (stop, limit) => read(`work(${stop},false,${limit ?? 900}).then(()=>${state})`);
const work = (stop, hand, limit) => read(`work(${stop},${!!hand},${limit ?? 900})`);
const settled = 'document.title.startsWith("settled")';

if (parts.includes('watch')) {
  // From the ordinary car: one line in Places. The cab comes, and the shift runs with no other press, also past the title card.
  await page.navigate(base + '&test=1' + night); assert.equal((await read(state)).ride, 'car');
  const store = `JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k])=>!/shadows|fps|quality/i.test(k)).sort()))`, before = await read(store);
  assert.equal(await read(`[...document.querySelectorAll('#placesList [data-place^=cab-]')].map(b=>b.dataset.place).join()`), 'cab-drive,cab-watch'); assert.ok(await read(`!mmm.places.marks.some(m=>/cab/i.test(m.label))`), 'no mark for a job');
  await read(`(()=>{window.before=1;setTimeout(()=>document.querySelector('[data-place=cab-watch]').click(),0)})()`);
  await waitFor('!window.before && window.mmm?.cab?.working && ' + settled, 'the cab at work');
  const going = await read(state); assert.ok(going.ride === 'cab' && going.auto, JSON.stringify(going));
  await read('short()'); await shot('call');
  // Three fares in a row with nobody at the wheel, at night.
  const run = await work('j=>j.fares.length>=3'), three = await read(state); console.log('watch', JSON.stringify(run));
  assert.ok(three.fares === 3 && three.lost === 0 && three.auto, JSON.stringify(three)); assert.ok(run.names.length >= 3, 'different places');
  assert.ok(run.waiting && run.aboard && run.leaving && run.watching, 'somebody waits, rides and leaves, with a view at the stop'); assert.ok(run.open < .2 && run.jump < 2.6 && run.top < 21, 'driven, and still at every open door');
  assert.ok(await read(`mmm.cab.fares.job.fares.every(f=>f.self&&!f.tip)&&new Set(mmm.cab.fares.job.fares.map(f=>f.id)).size===3`));
  // The picture at a stop, the view from the bench, and nothing left over from fare to fare.
  let s = await at(`j=>j.phase==='boarding'&&j.clock>.5`); assert.ok(s.watching && s.people.waiting && s.shown === 'End shift' && await read(`fareThird.textContent==='End shift'&&fareFirst.style.visibility==='hidden'`), JSON.stringify(s)); await shot('boarding');
  const door = await read(`mmm.vehicle.car.root.getObjectByName('Cab door')?.children.length`); assert.equal(door, 5);
  // A replay with the door open: a shut door and nobody in the picture, and after it closes one door and one passenger again.
  await work(`j=>j.phase==='boarding'&&j.clock>1.1`);
  const film = await read(`(()=>{const f=mmm.cab.fares,d=mmm.vehicle.car.root.getObjectByName('Cab door'),skin=()=>mmm.vehicle.car.root.getObjectByName('Cab glass').geometry.drawRange.count,a=[d.visible,skin()];const opened=mmm.replay.open(mmm.vehicle.car),shut=!mmm.cab.fares.scene.person?.root.visible;const during=skin()>9e9;mmm.replay.close();return {opened,shut,a,during,b:[d.visible,skin()],people:f.scene.person?.root.visible}})()`);
  console.log('replay', JSON.stringify(film)); assert.ok(film.a[0] && film.shut && film.during && film.b[0] && film.b[1] === film.a[1] && film.people, JSON.stringify(film));
  // V leaves the view at the stop, and only then turns it. A replay takes the people out of the picture, and play puts them back.
  s = await at(`j=>j.phase==='riding'&&j.clock>.2`); assert.ok(s.watching); await tap('KeyV', 30); assert.ok(!(await read(state)).watching);
  const still = await read(`(()=>{const f=mmm.cab.fares.scene,list=f.still();return new Promise(ok=>{const gone=!f.person.root.visible,n=list.length;f.update(.01);ok({gone,n,back:f.person.root.visible})})})()`); assert.ok(still.gone && still.back && still.n >= 2, JSON.stringify(still));
  s = await at(`j=>j.phase==='riding'&&j.clock>4`); assert.ok(!s.watching && s.people.aboard && s.shown === 'Pause|I drive|End shift', JSON.stringify(s)); await shot('outside');
  await tap('KeyV', 60); await sleep(300); await shot('inside'); await tap('KeyV', 60);
  // Pause, and go on. A tap just after a button changed does nothing.
  await sleep(350);
  await read(`document.getElementById('fareFirst').click()`); s = await at(`(j,c)=>c.driver.state==='stopped'&&j.paused`, 60); assert.ok(s.paused && Math.abs(s.speed) < .2 && /^Go on/.test(s.shown), JSON.stringify(s));
  await tap('KeyJ', 60); await sleep(300); s = await read(state); assert.ok(!s.paused && s.trip === 'driving' && await read('cabPick.hidden'), 'J goes on, and opens no list');
  // A reset keeps the passenger. Steering takes the cab, and the button gives it back. Still one fare.
  await work('(j,c)=>j.phase==="riding"&&mmm.vehicle.speed>6', false, 60); await tap('KeyR', 60); await sleep(500); s = await read(state); assert.ok(s.phase === 'riding' && s.people.aboard && s.auto, JSON.stringify(s));
  await tap('ArrowLeft'); await sleep(350); s = await read(state); assert.ok(!s.auto && s.trip === 'manual' && s.phase === 'riding' && /Let it drive/.test(s.shown), JSON.stringify(s)); await shot('takeover');
  assert.match(await read(`(()=>{const a=mmm.cab.go(0,0,'x');return a.ok+' '+a.text})()`), /false .*on shift/);
  // The line in Places, during a shift, only changes who drives.
  await read(`document.querySelector('[data-place=cab-watch]').click()`); s = await read(state); assert.ok(s.auto && s.fares === 3 && s.people.aboard, JSON.stringify(s));
  await work('j=>j.fares.length>=4', false, 400); assert.equal((await read(state)).fares, 4);
  // What it costs beside the cab alone.
  const cost = await read(`(()=>{let n=0,t=0;const add=o=>o.traverse(q=>{if(q.isMesh){n++;t+=q.geometry.index?Math.min(q.geometry.drawRange.count,q.geometry.index.count)/3:q.geometry.attributes.position.count/3}});mmm.scene.children.filter(o=>/Fare mark/.test(o.name)||o.children.some(c=>c.name==='Passenger')).forEach(add);return {n,t,gl:mmm.renderer.getContext().getError()}})()`); console.log('cost', JSON.stringify(cost)); assert.ok(cost.n <= 5 && cost.t < 4000 && cost.gl === 0, JSON.stringify(cost));
  // The end, with somebody on board: a card with the money, and an empty cab that the player drives.
  await work(`j=>j.phase==='riding'&&j.clock>3`); await sleep(350); await read(`document.getElementById('fareThird').click()`); await sleep(300);
  assert.equal(await read('cabCard.hidden'), false); assert.match(await read('cabCard.textContent'), /this shift.*4 fares/); assert.equal(await read('document.activeElement?.id'), 'fareFree', 'the card has the focus'); await shot('summary'); await tapEnter(); await sleep(500);
  s = await read(state); assert.ok(!s.on && !s.people.aboard && !s.people.waiting && s.trip === 'idle' && /Where to/.test(s.shown) && /Cab shift/.test(s.shown), JSON.stringify(s));
  assert.equal(await read(`!!mmm.vehicle.car.root.getObjectByName('Cab door')?.visible`), false);
  // Nothing of the mail game or any other saved thing changed.
  assert.equal(await read(store), before, 'no saved data changed');
  console.log('PASS watch: Places, three fares in a row at night, view at a stop, inside, pause, reset, take over, the end, saved data');
}
if (parts.includes('drive')) {
  // A plain visit: the title card is there for a shared address, and not after a press in Places.
  await page.navigate(base.replace('&hud=1', '') + '&vehicle=cab' + night); assert.equal(await read(`!!document.getElementById('title')&&!document.getElementById('title').hidden&&!mmm.cab.working`), true);
  await read(`(()=>{window.before=1;sessionStorage.setItem('mmm.cab.shift',JSON.stringify({id:'cab-watch',when:Date.now()}));setTimeout(()=>location.reload(),0)})()`); await waitFor('!window.before && window.mmm?.cab?.working', 'the shift with no title card'); assert.ok(await read(`!document.getElementById('title')||document.getElementById('title').hidden`));
  await page.navigate(base + '&test=1&vehicle=cab&at=628086.7,5052826.7,140' + day);
  await read('cabShift.click()'); await sleep(200); assert.equal(await read('cabCard.hidden'), false); await shot('choice'); await read('fareDrive.click()'); await waitFor('mmm.cab.working', 'the shift'); await read('short()');
  await work('j=>!!j.call', false, 30); await sleep(350); let s = await read(state); assert.ok(!s.auto && s.phase === 'call' && /^Take call · J\|Skip\|End shift$/.test(s.shown), JSON.stringify(s)); await shot('offer');
  await tap('KeyJ', 60); await sleep(350); s = await read(state); assert.equal(s.phase, 'pickup'); assert.match(s.note, /^[↑↗→↘↓↙←↖] \d.* · /); await shot('pickup');
  assert.ok(await read(`(()=>{const k=mmm.scene.getObjectByName('Fare mark');return k.visible&&k.children.every(c=>c.visible)})()`), 'a mark at the curb');
  await tap('ArrowUp', 150);   // the first pedal lets the parked cab go
  const run = await work('j=>j.fares.length>=2', true, 900); s = await read(state); console.log('drive', JSON.stringify(run), await read('JSON.stringify(mmm.cab.fares.job.fares)'));
  assert.ok(s.fares === 2 && s.lost === 0 && !s.auto && run.watching === 0, JSON.stringify(s)); assert.ok(await read('mmm.cab.fares.job.fares.every(f=>!f.self&&f.tip>0)'), 'tips for the player');
  await sleep(300); await read(`[...document.querySelectorAll('#cabPanel button')].find(b=>b.textContent==='End shift').click()`); await sleep(300); assert.match(await read('cabCard.textContent'), /2 fares.*in tips/); await shot('summary-drive');
  await read('fareAgain.click()'); await sleep(200); await read('fareWatch.click()'); await waitFor('mmm.cab.working&&mmm.cab.fares.job.auto&&mmm.cab.fares.job.fares.length===0', 'a new shift');
  // A race in a room takes the road: the shift ends with one line, and no card stands over the start.
  await read(`mmm.cab.world.refuse=()=>'Self-driving is off during a race or a game.'`); await waitFor('!mmm.cab.working', 'the end for a race'); await sleep(300); s = await read(state); assert.ok(await read('cabCard.hidden') && /shift ended/i.test(s.note), JSON.stringify(s));
  console.log('PASS drive: the title card, the card, a call, the mark, two fares by hand with tips, the end, a new shift, a race');
}
if (parts.includes('phone')) for (const [name, w, h] of [['landscape', 844, 390], ['small', 667, 375], ['portrait', 390, 844]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  await page.navigate(`${base}&test=1&touch=1&vehicle=cab&at=628086.7,5052826.7,140${day}`);
  const fits = async (id, what) => { const r = await read(`(()=>{const q=e=>{const r=e.getBoundingClientRect();return {id:e.id,x:r.x,y:r.y,r:r.right,b:r.bottom,w:r.width,h:r.height}};const e=document.getElementById('${id}'),p=q(e.querySelector('section')??e);
      const others=e.id==='cabPanel'?[...document.querySelectorAll('#touch button,#phoneTop button,#phoneTop>*,#touch [id]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).pointerEvents!=='none').map(q).filter(o=>o.w>0&&o.w<innerWidth*.45&&o.h<innerHeight*.6&&o.x<p.r-1&&o.r>p.x+1&&o.y<p.b-1&&o.b>p.y+1):[];
      return {p,w:innerWidth,h:innerHeight,others,cut:[...e.querySelectorAll('button')].filter(b=>!b.hidden&&b.scrollWidth>b.clientWidth+1).map(b=>b.textContent),buttons:[...e.querySelectorAll('button')].filter(b=>!b.hidden).map(q)}})()`);
    await shot(`${name}-${what}`);
    assert.ok(r.p.w > 0 && r.p.x >= 0 && r.p.y >= 0 && r.p.r <= r.w + .5 && r.p.b <= r.h + .5, `${name} ${what}: on the screen ${JSON.stringify(r.p)}`); assert.deepEqual(r.others, [], `${name} ${what}: clear of the other controls`);
    assert.deepEqual(r.cut, [], `${name} ${what}: whole words`); assert.ok(r.buttons.length && r.buttons.every(b => b.h >= 44 && b.w >= 44), `${name} ${what}: big enough to tap ${JSON.stringify(r.buttons)}`); };
  const press = async id => { const r = await read(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [r] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(350); };
  await sleep(300); await fits('cabPanel', 'idle'); await press('cabShift'); await fits('cabCard', 'choice'); await press('fareDrive'); await waitFor('mmm.cab.working', name + ': a shift'); await read('short()');
  await work('j=>!!j.call', false, 30); await sleep(350); await fits('cabPanel', 'call'); await press('fareFirst'); let s = await read(state); assert.equal(s.phase, 'pickup', name + ': a tap takes the call'); await fits('cabPanel', 'pickup');
  await sleep(350); await press('fareFirst'); assert.ok((await read(state)).auto, name + ': a tap lets it drive'); await sleep(400); await fits('cabPanel', 'self'); await work(`j=>j.phase==='boarding'&&j.clock>.3`); await fits('cabPanel', 'door'); await sleep(350); await press('fareThird'); await fits('cabCard', 'summary'); s = await read(state); assert.ok(!s.on);
}
if (parts.includes('phone')) console.log('PASS phone: three screens, panel and cards, taps');
assert.deepEqual(page.errors, []);
await page.close(); process.exit(process.exitCode || 0);
