// The self-driving cab in the game: choose it, ask for a place, ride there, take over, go on, and change the ride.
// The drive uses the page's own input seam and physics, a few steps for each frame, so it goes faster than real time.
// Usage: HUD=1 RUN=cab-browser.mjs VIEWS="cab|area=pointtupper&mode=explore" tools/yard-shots.sh 1280 720
//   CAB_SHOTS=1 also saves pictures. CAB_PART="desktop phone" picks the parts.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { open, sleep } from './cdp.mjs';
const [out, first] = process.argv.slice(2), host = new URL(first).origin;
const base = `${host}/?area=pointtupper&mode=explore&radio=0&hud=1&test=1`, parts = (process.env.CAB_PART ?? 'desktop phone').split(' ');
mkdirSync(out, { recursive: true });
const page = await open(base + '&q=low');
const { read, send } = page, shot = name => process.env.CAB_SHOTS === '1' ? page.shot(`${out}/cab-${name}.png`) : null;
async function waitFor(test, what, ms = 90000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) {
    try { if (await read(test)) return; } catch (error) { if (!/context|navigat|Cannot find/i.test(String(error))) throw error; }
  }
  assert.fail('Timed out waiting for ' + what + ': ' + JSON.stringify(await read(state).catch(() => null)));
}
const state = `(()=>{const m=mmm,d=m.cab?.driver,v=m.vehicle;return {ride:m.vehicleId,model:v.car.root.name,state:d?.state,doing:d?.doing,left:d&&Math.round(d.left),x:v.x,z:v.z,speed:v.speed,result:d?.result,trip:d?.trip?.label,
  title:document.querySelector('#cabPanel strong')?.textContent,note:document.querySelector('#cabPanel div>span')?.textContent,shown:[...document.querySelectorAll('#cabPanel button')].filter(b=>!b.hidden).map(b=>b.id).join()}})()`;
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: { ArrowLeft: 37, ArrowDown: 40, KeyJ: 74, KeyR: 82, KeyV: 86 }[code] });
const tap = async (code, ms = 250) => { await key('keyDown', code); await sleep(ms); await key('keyUp', code); };
const settled = '!!window.mmm?.vehicle && document.title.startsWith("settled")';
// Extra steps for each frame, while the land under the cab is there. The log proves that the car was driven all the way.
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.hurry=(stop,limit=600)=>new Promise(done=>{const m=mmm,d=m.cab.driver,log={steps:0,jump:0,top:0,rest:0,waited:{}};let x=m.vehicle.x,z=m.vehicle.z,t=0;
  const note=()=>{const v=m.vehicle,s=Math.hypot(v.x-x,v.z-z);log.jump=Math.max(log.jump,s);x=v.x;z=v.z;log.top=Math.max(log.top,v.speed);};
  const tick=()=>{note();for(let i=0;i<5&&m.terrain.surfaceAt(m.vehicle.x,m.vehicle.z)?.level!==undefined&&!stop(d,m.vehicle);i++){m.driveVehicle(1/60,m.cab.input(1/60,{throttle:0,steer:0,handbrake:false}));note();log.steps++;t+=1/60;if(d.doing)log.waited[d.doing]=(log.waited[d.doing]??0)+1/60;}
    if(stop(d,m.vehicle)||t>limit){log.seconds=t;done(log);}else requestAnimationFrame(tick);};tick();})` });
const ride = (stop, limit) => read(`hurry(${stop},${limit ?? 600})`);

if (parts.includes('desktop')) {
  // The picker offers it, and the page opens with it.
  const before = await read(state); assert.ok(before.ride === 'car' && !before.state, JSON.stringify(before));
  const plain = await read('({calls:mmm.renderer.info.render.calls,textures:mmm.renderer.info.memory.textures,programs:mmm.renderer.info.programs.length})');
  await read(`(()=>{window.before=true;setTimeout(()=>document.querySelector('#settingsVehicleChoice [data-vehicle="cab"]').click(),0)})()`);
  await waitFor(`!window.before && ${settled}`, 'the page with the cab');
  const chosen = await read(state);
  assert.ok(chosen.ride === 'cab' && chosen.model === 'Lantern cab' && chosen.state === 'idle' && chosen.shown === 'cabWhere,cabShift', JSON.stringify(chosen));
  assert.equal(await read(`[...document.querySelectorAll('#settingsVehicleChoice [aria-pressed=true]')].map(b=>b.dataset.vehicle).join()`), 'cab');
  assert.match(await read(`document.getElementById('hud').textContent`), /where to/i, 'the help names the key');

  // The list: a key opens it, it holds the game, a place over the strait goes by the rotary and the causeway.
  await page.navigate(`${base}&q=low&vehicle=cab&at=628086.7,5052826.7,140`);
  await tap('KeyJ', 60); await waitFor(`!cabPick.hidden`, 'the list');
  const box = await read(`(()=>{const r=document.querySelector('#cabPick section').getBoundingClientRect(),n=k=>document.querySelectorAll('#cabPick [data-kind='+k+']').length;return {x:r.x,y:r.y,r:r.right,b:r.bottom,w:innerWidth,h:innerHeight,places:n('place'),streets:n('street'),corners:n('corner'),front:!!document.elementFromPoint(r.x+r.width/2,r.y+30)?.closest('#cabPick section')}})()`);
  assert.ok(box.front && box.x >= 0 && box.y >= 0 && box.r <= box.w && box.b <= box.h, JSON.stringify(box));
  assert.ok(box.places >= 8 && box.streets > 60 && box.corners === 0, JSON.stringify(box));
  await sleep(300); await shot('list');
  const find = text => read(`(()=>{const i=document.querySelector('#cabPick input');i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input'));const b=document.querySelector('#cabPick li button');b?.click();return b?.firstChild.textContent})()`);
  assert.equal(await find('mcnairs'), 'McNairs Cove');
  assert.ok(await read(`mmm.cab.driver.route.legs.some(l=>mmm.cab.network.graph.edges[l.edge].roadName==='Highway 105 Rotary')`));
  await read('mmm.cab.driver.cancel(mmm.vehicle);mmm.cab.ui.open()');

  // A real ride with a turn, past the lights, to an actual stop.
  assert.match(await find('granville green'), /Granville Green/);
  assert.ok(await read('cabPick.hidden'), 'the list closes');
  // The request is synchronous. The panel follows on the next rendered frame.
  await waitFor('!document.getElementById("cabStop").hidden', 'the driving panel', 5000);
  const going = await read(state); assert.ok(going.state === 'driving' && going.trip === 'Granville Green' && going.shown === 'cabStop', JSON.stringify(going));
  await sleep(700); await shot('ride');
  assert.equal(await read(`mmm.car?.root ? 1 : mmm.scene.getObjectByName('Cab yoke').visible ? 0 : 1`), 1, 'the yoke folds away');
  // Steering takes over at once. The trip waits, and the button goes on with it.
  await tap('ArrowLeft'); await sleep(300);
  const own = await read(state); assert.ok(own.state === 'manual' && own.trip === 'Granville Green' && own.shown === 'cabResume,cabEnd', JSON.stringify(own)); await shot('manual');
  await tap('ArrowDown', 1200); await read('cabResume.click()'); await sleep(300); assert.equal((await read(state)).state, 'driving');
  const run = await ride('d=>d.state!=="driving"'), end = await read(state);
  console.log('ride', JSON.stringify(run), JSON.stringify(end.result));
  assert.ok(end.state === 'arrived' && end.result.end === 'arrived' && end.result.curbError < 1 && end.result.takeovers === 1 && Math.abs(end.speed) < .15, JSON.stringify(end));
  assert.ok(run.jump < 1.6 && run.top < 21, 'driven all the way: ' + JSON.stringify(run));
  await waitFor(`/Arrived/.test(document.querySelector('#cabPanel strong').textContent)`, 'the panel'); await shot('arrived');

  // A map pin includes the area and coordinates. Both actions must leave room for the full label.
  assert.ok(await read(`(()=>{
    const title=cabPanel.querySelector('strong'), saved=title.textContent;
    try {
      title.textContent='Arrived: Highway 104, Point Tupper and Port Hawkesbury · 000000 E, 0000000 N';
      return !cabWhere.hidden && !cabShift.hidden && title.clientWidth>0 &&
        title.scrollWidth<=title.clientWidth+1 && title.scrollHeight<=title.clientHeight+1 &&
        title.getBoundingClientRect().bottom<=Math.min(cabWhere.getBoundingClientRect().top,cabShift.getBoundingClientRect().top);
    } finally { title.textContent=saved; }
  })()`), 'long pin above both arrival actions');

  // The next stop with the same car, from the map card.
  await read(`(()=>{const m=mmm.bigMap;m.open(null);m.showCard(m.places.find(p=>p.id==='port-hawkesbury'))})()`);
  await read(`document.getElementById('mapRide').click()`); await waitFor('mmm.bigMap.root?.hidden!==false && mmm.cab.driver.state==="driving"', 'a ride from the map');
  await ride('(d,v)=>d.state!=="driving"||v.speed>9', 90);
  // Stop pulls over and keeps the trip.
  await read('cabStop.click()'); await ride('d=>d.state==="stopped"', 60);
  const still = await read(state); assert.ok(still.state === 'stopped' && still.trip === 'Port Hawkesbury' && Math.abs(still.speed) < .15, JSON.stringify(still));
  await read('cabResume.click()'); await ride('(d,v)=>v.speed>6', 60);
  // A reset ends the trip, and it is not an arrival.
  await tap('KeyR', 60); await sleep(500);
  const reset = await read(state); assert.ok(reset.state === 'idle' && reset.result.end === 'moved', JSON.stringify(reset));
  // What the cab costs beside the ordinary car on the same start.
  const cost = await read(`(()=>{let meshes=0,triangles=0;mmm.vehicle.car.root.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3}});return {meshes,triangles,textures:mmm.renderer.info.memory.textures,gl:mmm.renderer.getContext().getError()}})()`);
  console.log('cost', JSON.stringify(cost), 'the page with the car', JSON.stringify(plain));
  assert.ok(cost.meshes <= 16 && cost.triangles < 9000 && cost.gl === 0, JSON.stringify(cost));
  // Another ride leaves nothing of the cab behind.
  await read(`(()=>{window.before=true;setTimeout(()=>document.querySelector('#settingsVehicleChoice [data-vehicle="bike"]').click(),0)})()`);
  await waitFor(`!window.before && ${settled}`, 'the page with the bike');
  const other = await read(state); assert.ok(other.ride === 'bike' && !other.state && !await read(`!!document.getElementById('cabPanel')`), JSON.stringify(other));
  // After dark its lamps light the road.
  await page.navigate(`${base}&q=low&vehicle=cab&playerDate=2026-10-20&playerTime=22:30&at=628086.7,5052826.7,140`);
  assert.ok(await read(`(()=>{let n=0;mmm.vehicle.car.root.traverse(o=>{if(o.isSpotLight)n++});return n})()`) >= 1, 'head lamps'); await shot('night');
  console.log('PASS desktop: picker, list, refusal, a ride, take over, resume, stop, the map card, reset, another ride, night');
  // Select the variant in the actual place picker. Measure the whole
  // ride from the vehicle positions after the world resolves contacts.
  await page.navigate(base + '&q=low&vehicle=cab&at=628086.7,5052826.7,140');
  await tap('KeyJ',60);
  assert.equal(await read(`cabMode.value`),'regular');
  await read(`cabMode.value='crazy';cabMode.dispatchEvent(new Event('change'));
    const v=mmm.vehicle, step=v.guidedStep.bind(v);
    window.run200={metres:0,steps:0,min:Infinity,max:0,partial:0};
    v.guidedStep=(...args)=>{
      const {x,y,z}=v,r=window.run200,stop=step(...args);
      const metres=Math.hypot(x-v.x,y-v.y,z-v.z), kmh=metres*120*3.6;
      if(metres){
        r.metres+=metres;
        if(kmh<199.99999) r.partial++;
        else {r.steps++;r.min=Math.min(r.min,kmh);r.max=Math.max(r.max,kmh);}
      }
      return stop;
    };true`);
  assert.match(await find('Point Tupper'),/Point Tupper/);
  assert.equal(await read('mmm.cab.itinerary.mode'),'crazy');
  await ride('d=>d.state!=="driving"',90);
  const fast=await read('({...run200,result:mmm.cab.driver.result})');
  console.log('Reeves to Point Tupper',JSON.stringify(fast));
  assert.ok(fast.steps>5000 && fast.partial<=1 && fast.min>199.99999 && fast.max<200.00001 &&
    fast.result.end==='arrived' && fast.result.curbError<.01 && Math.abs(fast.result.metres-fast.metres)<.001);

  // Real traffic, with the same physics and contacts as a frame in the game.
  // Pause the frame clock so the hidden spawn search cannot replace the lead.
  await page.navigate(base + '&q=low&mp=0&vehicle=cab&aiDriverCheck=1&at=626500,5054410,148');
  await read('requestAnimationFrame=()=>0;true');
  await sleep(200);
  const pass = await read(`(async()=>{
    const {sampleEdge,projectOnEdge}=await import('/src/tour-rules.ts'), {GARAGE}=await import('/src/garage.ts');
    const {cab,vehicle:v,aiDriver:ai}=mmm, d=cab.driver;
    const e=cab.network.graph.edges.find(e=>e.roadName==='Reeves Street' && Math.abs(e.length-543)<1 && e.startHeading>2.5);
    const at=m=>sampleEdge(e,m,e.throughLane(m),{});
    ai.hide();
    for (const c of mmm.ambientTraffic?.cars??[]) c.active=c.mesh.visible=false;
    const p=at(12), q=at(e.length-15), l=at(42);
    if (!v.place(p.x,p.z,p.heading)) throw Error('cab placement');
    const own={throttle:0,steer:0,handbrake:false};
    cab.input(0,own);
    const road=mmm.roads.roads.find(r=>r.id===e.roadId);
    for (const rig of GARAGE.filter(e=>e.id.startsWith('sxs'))) {
      ai.mount(rig);
      if (ai.eligible(road) || !ai.paths.length || ai.paths.some(p=>p.points.includes(road.pts[0])))
        throw Error(rig.id+' starts on Reeves or has no local roads');
    }
    ai.mount(GARAGE.find(e=>e.id==='truck'));
    const path=ai.paths.find(p=>p.points===road.pts), spawn={};
    path.at(42,1.6,spawn);
    if (Math.hypot(l.x-spawn.x,l.z-spawn.z)>.05) throw Error('pickup starts outside its lane');
    const truck=ai.vehicle;
    if (!truck.place(l.x,l.z,l.heading)) throw Error('truck placement');
    truck.speed=8; truck.vx=Math.sin(l.heading)*8; truck.vz=-Math.cos(l.heading)*8; ai.show();
    if (!d.request(v,{...q,side:'same'},'Reeves').ok) throw Error('trip');
    let passed=0, following=0, speed=0, gap=99;
    for(let i=0;i<22*60;i++){
      mmm.driveVehicle(1/60,cab.input(1/60,own));
      const here=projectOnEdge(e,v.x,v.z,{}), lead=projectOnEdge(e,truck.x,truck.z,{}), ahead=lead.s-here.s;
      if (ahead < -5) passed ||= i/60;
      if (Math.abs(ahead)<5) gap=Math.min(gap,here.side-lead.side-v.spec.halfWidth-truck.spec.halfWidth);
      if (d.doing==='Following traffic') following+=1/60;
      if (i>=16*60) speed+=v.speed*3.6/360;
    }
    const end=projectOnEdge(e,v.x,v.z,{});
    return {passed,following,speed,gap,returnError:Math.abs(end.side-e.throughLane(end.s)),leader:truck.speed};
  })()`);
  console.log('Reeves with a moving pickup',pass);
  assert.ok(pass.passed > 0 && pass.passed < 15 && pass.following < 4 && pass.speed > 55 &&
    pass.gap > .75 && pass.gap < 4 && pass.returnError < .5 && pass.leader > 5, JSON.stringify(pass));
}
if (parts.includes('phone')) for (const [name, w, h] of [['landscape', 844, 390], ['small', 667, 375], ['portrait', 390, 844]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  await page.navigate(`${base}&q=low&touch=1&vehicle=cab&at=628086.7,5052826.7,140`);
  const look = async step => {
    await sleep(500); await shot(`${name}-${step}`);
    const r = await read(`(()=>{const q=e=>{const r=e.getBoundingClientRect();return {id:e.id,x:r.x,y:r.y,r:r.right,b:r.bottom,w:r.width,h:r.height}};const p=q(cabPanel);
      const others=[...document.querySelectorAll('#touch button,#phoneTop button,#phoneTop>*,#touch [id]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).pointerEvents!=='none').map(q).filter(o=>o.w>0&&o.w<innerWidth*.45&&o.h<innerHeight*.6&&o.x<p.r-1&&o.r>p.x+1&&o.y<p.b-1&&o.b>p.y+1);
      return {p,w:innerWidth,h:innerHeight,others,buttons:[...cabPanel.querySelectorAll('button')].filter(b=>!b.hidden).map(q)}})()`);
    assert.ok(r.p.w > 0 && r.p.x >= 0 && r.p.y >= 0 && r.p.r <= r.w && r.p.b <= r.h, `${name} ${step}: on the screen ${JSON.stringify(r.p)}`);
    assert.deepEqual(r.others, [], `${name} ${step}: clear of the other controls`);
    assert.ok(r.buttons.length && r.buttons.every(b => b.h >= 44 && b.w >= 44), `${name} ${step}: big enough to tap ${JSON.stringify(r.buttons)}`);
  };
  await look('idle');
  const press = async id => { const r = await read(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [r] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(350); };
  await press('cabWhere'); assert.ok(!await read('cabPick.hidden'), name + ': a tap opens the list');
  const list = await read(`(()=>{const r=document.querySelector('#cabPick section').getBoundingClientRect(),u=document.querySelector('#cabPick ul').getBoundingClientRect();return {ok:r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,list:u.height}})()`);
  assert.ok(list.ok && list.list >= 100, `${name}: the list fits ${JSON.stringify(list)}`); await shot(`${name}-list`);
  await read(`[...document.querySelectorAll('#cabPick li button')].find(b=>/Community Park/.test(b.textContent)).click()`);
  await sleep(1500); assert.equal((await read(state)).state, 'driving'); await look('ride');
  await press('cabStop'); const s = await read(state); assert.ok(['stopping', 'stopped'].includes(s.state), name + ' ' + JSON.stringify(s));
  await read('mmm.cab.driver.takeOver()'); await look('manual');
}
if (parts.includes('phone')) console.log('PASS phone: three screens, panel clear of the pad, taps');
assert.deepEqual(page.errors, []);
await page.close(); process.exit(process.exitCode || 0);
