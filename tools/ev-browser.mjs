// The electric sports car as an ordinary ride: chosen in the picker, kept on every modern map and across a map border,
// with its launch and its lift-off braking, its own seat, lamps, a reset, two phone layouts, and a change to other rides.
// Usage: RUN=ev-browser.mjs VIEWS="ev|mode=explore" tools/yard-shots.sh 1280 720
//   EV_AREAS="judique westbay" picks the maps. EV_PARTS="picker maps border drive modes night phones" picks the parts,
//   and EV_RIDES="gt cab" the rides to change to, for a computer with little memory.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first] = process.argv.slice(2);
const PARTS = ['picker', 'maps', 'border', 'drive', 'modes', 'night', 'phones'], parts = process.env.EV_PARTS?.split(' ') ?? PARTS;
assert.ok(parts.every(p => PARTS.includes(p)), 'EV_PARTS');
const part = name => parts.includes(name);
const host = new URL(first).origin;
const base = host + '/?mode=explore&radio=0&res=1&q=low';
const page = await open(base + '&test=1');
const { read, send } = page;
async function waitFor(test, what, ms = 90000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) {
    try { if (await read(test)) return; } catch (error) { if (!/context|navigat|Cannot find/i.test(String(error))) throw error; }
  }
  assert.fail('Timed out waiting for ' + what);
}
const settled = '!!window.mmm?.vehicle && document.title.startsWith("settled")';
// The choice reloads the page. Mark the old document, so an answer from it does not count.
const choose = async kind => {
  await read(`(()=>{window.before=true;setTimeout(()=>document.querySelector('#settingsVehicleChoice [data-vehicle="${kind}"]').click(),0)})()`);
  await waitFor(`!window.before && ${settled}`, 'the page after choosing ' + kind);
};
const key = (type, code, name, windowsVirtualKeyCode) => send('Input.dispatchKeyEvent', { type, code, key: name, windowsVirtualKeyCode });
const press = async (code, name) => { await key('keyDown', code, name); await key('keyUp', code, name); await sleep(400); };
const state = `(()=>{const m=mmm,v=m.vehicle;return {ride:m.vehicleId,model:v.car.root.name,electric:!!v.spec.electric,area:m.area.id,
  pressed:[...document.querySelectorAll('#settingsVehicleChoice [aria-pressed=true]')].map(b=>b.dataset.vehicle).join(),
  saved:localStorage.getItem('mmm.vehicle'),query:location.search,rooms:!!m.mp,cockpit:!!m.scene.getObjectByName('EV driver'),
  left:!!m.scene.getObjectByName('Suete EV'),gl:m.renderer.getContext().getError()};})()`;
const isEV = s => s.ride === 'ev' && s.model === 'Suete EV' && s.electric && s.pressed === 'ev' && s.cockpit && s.gl === 0;
const isOther = (s, ride) => s.ride === ride && s.model !== 'Suete EV' && !s.left && !s.electric && !s.cockpit && s.pressed.split(',').includes(ride) && s.gl === 0;
// What one world draw really gets. The cockpit shows only in that draw.
const frame = `new Promise(resolve=>{
  const {renderer,scene,camera,vehicle:{car}}=mmm,render=renderer.render,shown=o=>!o||o.visible&&shown(o.parent);
  renderer.render=function(s,c){
    if(s===scene&&c===camera){
      renderer.render=render;
      let lit=0;car.root.traverse(o=>{if(o.isSpotLight&&shown(o))lit++;});
      resolve({lit,body:shown(car.body),wheel:shown(car.wheels.fl),cockpit:scene.getObjectByName('EV driver').visible});
    }
    return render.call(this,s,c);
  };
})`;
const lit = '(()=>{const t=mmm.vehicle.car.brakeLights[0];return (Array.isArray(t.material)?t.material[0]:t.material).emissiveIntensity})()';
try {
  // Choose it by hand, go to each other kind of ride and come back. The ordinary car is still the default.
  if (part('picker')) {
    const start = await read(state);
    assert.ok(isOther(start, 'car'), JSON.stringify(start));
    await choose('ev');
    const chosen = await read(state);
    assert.ok(isEV(chosen) && chosen.saved === 'ev' && chosen.rooms === start.rooms, JSON.stringify(chosen));
    for (const ride of process.env.EV_RIDES?.split(' ') ?? ['gt', 'sxs', 'bike', 'cab', 'car']) {
      await choose(ride);
      assert.ok(isOther(await read(state), ride), 'from the electric car to ' + ride + ': ' + JSON.stringify(await read(state)));
    }
  }

  // Every modern map keeps the saved choice, and the car drives the same way on each.
  if (part('maps')) {
    await read("localStorage.setItem('mmm.vehicle','ev')");
    const all = await read('(async()=>{const {AREAS}=await import("/src/area.ts");return AREAS.map(a=>a.id).filter(id=>id!=="fixture")})()');
    const areas = process.env.EV_AREAS?.split(' ') ?? all;
    if (!process.env.EV_AREAS) assert.equal(areas.length, 7);
    for (const area of areas) {
      await page.navigate(`${base}&test=1&area=${area}`);
      const here = await read(state);
      assert.ok(isEV(here) && here.area === area, JSON.stringify(here));
      const drive = await read(`(()=>{
        const m=mmm,d=m.vehicle.crashDrive,v=d.vehicle,g=d.sites,go=(n,throttle)=>{for(let i=0;i<n;i++)m.driveVehicle(1/120,{throttle,steer:0,handbrake:false});return v.speed;};
        v.vx=v.vz=v.speed=0;
        const ground=v.surfaceName,launch=go(120,1),lifted=go(60,0);
        // A wall of an ordinary house, met square on.
        d.reset();
        let hit=null;
        for(const h of g.houses.values()){
          const s=h.solid;
          if(s.half<4||s.halfWidth<3)continue;
          const ax=Math.sin(s.heading),az=-Math.cos(s.heading),nx=-az,nz=ax;
          v.placeAt(s.x+nx*(s.halfWidth+3),s.z+nz*(s.halfWidth+3),s.heading-Math.PI/2);
          v.y=h.range.base;v.speed=26;v.vx=-nx*26;v.vz=-nz*26;
          for(let k=0;k<60&&!g.count;k++){v.x+=v.vx/120;v.z+=v.vz/120;g.grid.resolveSolids(v);}
          hit={walls:[...g.houses.values()].reduce((n,h)=>n+Number(h.target?.down),0),count:g.count,damage:d.damage};
          break;
        }
        d.reset();
        return {ground,launch,lifted,hit};
      })()`);
      console.log(area, JSON.stringify(drive));
      assert.ok(drive.launch > 6.5, area + ': it pulls away with its own motors');
      assert.ok(drive.launch - drive.lifted > 1, area + ': it slows down when the pedal comes up');
      assert.ok(drive.hit?.count === 1 && drive.hit.walls > 0 && drive.hit.damage > 0, area + ': it breaks a wall as another car does');
    }
  }

  // Drive over a real border with the keyboard. The next map opens with the same car.
  if (part('border')) {
    await page.navigate(`${host}/?mode=explore&radio=0&res=1&q=low&area=judique&vehicle=ev&traffic=0&at=618335.9,5086783.3,21.2`);
    await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
    try { await waitFor(`window.mmm?.area?.id==='porthood' && ${settled}`, 'Port Hood'); }
    finally { await key('keyUp', 'ArrowUp', 'ArrowUp', 38); }
    const crossed = await read(state);
    assert.ok(isEV(crossed) && /vehicle=ev/.test(crossed.query), JSON.stringify(crossed));
  }

  // The page's own loop on a level paved street: the pedal, the lift, the tail light, and a reset.
  if (part('drive')) {
    await page.navigate(`${host}/?mode=explore&radio=0&res=1&q=low&area=judique&vehicle=ev&traffic=0&at=618335.9,5086783.3,201.2`);
    const at = await read('({x:mmm.vehicle.x,z:mmm.vehicle.z})');
    await key('keyDown', 'KeyW', 'w', 87);
    let quick; try { await waitFor('mmm.vehicle.speed > 17', 'speed', 30000); quick = await read(lit); } finally { await key('keyUp', 'KeyW', 'w', 87); }
    await sleep(450);
    const coast = await read(`({lit:${lit},speed:mmm.vehicle.speed})`);
    assert.ok(coast.lit > quick + 1, `the tail light comes on when the motors brake: ${quick} to ${coast.lit}`);
    await waitFor('Math.abs(mmm.vehicle.speed) < .02', 'a stop without the brake', 30000);
    const rest = await read('({x:mmm.vehicle.x,z:mmm.vehicle.z})'); await sleep(1500);
    assert.ok(await read(`Math.hypot(mmm.vehicle.x-(${rest.x}),mmm.vehicle.z-(${rest.z})) < .02`), 'it stands still after the stop');
    assert.ok(Math.hypot(rest.x - at.x, rest.z - at.z) > 20, 'it drove');
    await press('KeyR', 'r'); await sleep(1200);
    const reset = await read(`({...${state.replace(/;$/, '')},speed:mmm.vehicle.speed,flipped:mmm.vehicle.flipped})`);
    assert.ok(isEV(reset) && Math.abs(reset.speed) < .2 && !reset.flipped, 'a reset keeps the car: ' + JSON.stringify(reset));
  }

  // Crash Drive and the Highway 19 race keep the racing car. The saved choice stays.
  if (part('modes')) {
    await read("localStorage.setItem('mmm.vehicle','ev')");
    await page.navigate(base + '&test=1&crash=1');
    assert.ok(isOther(await read(state), 'gt') && await read(`localStorage.getItem('mmm.vehicle')==='ev'`), 'Crash Drive');
    await page.navigate(base + '&test=1&astra=highway19&vehicle=car&race=1');
    assert.ok(isOther(await read(state), 'gt') && await read('!!mmm.sprint19'), 'the race');
    // A mail shift keeps the mail car, and 1884 keeps its horse.
    await page.navigate(base.replace('mode=explore', 'mode=mail') + '&test=1&vehicle=ev');
    assert.ok(await read(`mmm.vehicleId==='car' && mmm.vehicle.car.root.name!=='Suete EV' && !document.getElementById('settingsVehicleChoice')`), 'mail play');
    await page.navigate(base + '&test=1&era=1884');
    assert.ok(await read(`mmm.vehicleId==='horse' && !document.querySelector('#settingsVehicleChoice [data-vehicle="ev"]')`), '1884');
  }

  // Head lamps after dark on both detail settings, from outside and from the seat.
  if (part('night')) {
    for (const [q, beams] of [['low', 1], ['high', 2]]) {
      await page.navigate(`${host}/?mode=explore&radio=0&res=1&test=1&q=${q}&area=judique&vehicle=ev&playerDate=2026-10-09&playerTime=22:30`);
      assert.ok(await read(lit) > 1, 'the red line is lit after dark');
      for (const view of ['chase', 'seat']) {
        if (view === 'seat') await press('KeyV', 'v');
        const drawn = await read(frame);
        const seat = view === 'seat';
        assert.deepEqual(drawn, { lit: beams, body: !seat, wheel: !seat, cockpit: seat }, q + ' ' + view);
        if (q === 'high') await page.shot(`${out}/night-${view}.png`);
      }
    }
  }

  // Phones, upright and on the side. A thumb on GO drives it, and the seat shows its display on the screen.
  if (part('phones')) {
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    for (const [name, width, height] of [['upright', 390, 844], ['side', 844, 390]]) {
      await send('Emulation.setDeviceMetricsOverride', { mobile: true, width, height, deviceScaleFactor: 1 });
      await page.navigate(`${host}/?mode=explore&radio=0&res=1&q=low&touch=1&area=judique&vehicle=ev&traffic=0&at=618335.9,5086783.3,201.2`);
      await read(`document.querySelector('#titleCard button.start, #titleCard [data-start]')?.click()`);
      const go = await read(`(()=>{const r=document.querySelector('#tcGo').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}})()`);
      assert.ok(go.w >= 44 && go.h >= 44 && go.x < width && go.y < height, name + ': GO is on the screen ' + JSON.stringify(go));
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: go.x, y: go.y }] });
      try { await waitFor('mmm.vehicle.speed > 12', name + ': a thumb on GO drives it', 30000); }
      finally { await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
      await waitFor('Math.abs(mmm.vehicle.speed) < .05', name + ': it stops when the thumb comes up', 30000);
      await page.shot(`${out}/phone-${name}.png`);
      await press('KeyV', 'v');
      const display = await read(`(()=>{
        const o=mmm.scene.getObjectByName('EV display'),p=o.geometry.getAttribute('position'),v=o.position.clone();let x=0,y=0;
        o.updateWorldMatrix(true,false);
        for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).project(mmm.camera);x=Math.max(x,Math.abs(v.x));y=Math.max(y,Math.abs(v.y));}
        return {x,y};
      })()`);
      assert.ok((await read(frame)).cockpit && display.x < 1 && display.y < 1, name + ': the display is inside the picture ' + JSON.stringify(display));
      await page.shot(`${out}/phone-${name}-seat.png`);
    }
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await send('Emulation.clearDeviceMetricsOverride');
  }

  assert.deepEqual(page.errors, []);
  console.log('PASS electric sports car: ' + parts.join(', '));
} finally { await page.close(); }
