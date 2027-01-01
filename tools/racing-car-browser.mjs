// The racing car as an ordinary ride: chosen in the picker, kept on every modern map and across a map border,
// with its own power, and able to break a wall. The other rides and mail play stay as they were.
// Usage: RUN=racing-car-browser.mjs VIEWS="racing|mode=explore" tools/yard-shots.sh 1280 720
//   RACING_AREAS="judique westbay" picks the maps.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first] = process.argv.slice(2);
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
const choose = async (group, kind) => {
  await read(`(()=>{window.before=true;setTimeout(()=>document.querySelector('#${group} [data-vehicle="${kind}"]').click(),0)})()`);
  await waitFor(`!window.before && ${settled}`, 'the page after choosing ' + kind);
};
const state = `(()=>{const m=mmm,v=m.vehicle;return {ride:m.vehicleId,model:v.car.root.name,power:v.spec.enginePower,area:m.area.id,
  pressed:[...document.querySelectorAll('#settingsVehicleChoice [aria-pressed=true]')].map(b=>b.dataset.vehicle).join(),
  saved:localStorage.getItem('mmm.vehicle'),query:location.search,rooms:!!m.mp,cockpit:!!m.scene.getObjectByName('Highway 19 driver'),
  gl:m.renderer.getContext().getError()};})()`;
const isRacing = s => s.ride === 'gt' && s.model === 'Mabou GT' && s.power === 345 && s.pressed === 'gt' && s.cockpit && s.gl === 0;
try {
  // Choose it by hand. The ordinary car is still the default.
  const start = await read(state);
  assert.ok(start.ride === 'car' && start.model !== 'Mabou GT' && start.pressed === 'car' && !start.cockpit, JSON.stringify(start));
  await choose('settingsVehicleChoice', 'gt');
  const chosen = await read(state);
  assert.ok(isRacing(chosen) && chosen.saved === 'gt' && chosen.rooms === start.rooms, JSON.stringify(chosen));

  // Every modern map keeps the saved choice.
  const all = await read('(async()=>{const {AREAS}=await import("/src/area.ts");return AREAS.map(a=>a.id).filter(id=>id!=="fixture")})()');
  const areas = process.env.RACING_AREAS?.split(' ') ?? all;
  if (!process.env.RACING_AREAS) assert.equal(areas.length, 7);
  for (const area of areas) {
    await page.navigate(`${base}&test=1&area=${area}`);
    const here = await read(state);
    assert.ok(isRacing(here) && here.area === area, JSON.stringify(here));
    const drive = await read(`(()=>{
      const m=mmm,d=m.vehicle.crashDrive,v=d.vehicle,g=d.sites;
      v.vx=v.vz=v.speed=0;
      for(let i=0;i<120;i++)m.driveVehicle(1/120,{throttle:1,steer:0,handbrake:false});
      const launch=v.speed;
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
        // A house drawn from wings can open at the wing beside the one aimed at.
        hit={walls:[...g.houses.values()].reduce((n,h)=>n+Number(h.target?.down),0),count:g.count,damage:d.damage};
        break;
      }
      d.reset();
      return {launch,hit,houses:g.houses.size};
    })()`);
    console.log(area, JSON.stringify(drive));
    // One second only: some maps start at a junction, with brush ahead. The ordinary car makes 3.9 m/s on gravel and
    // at most 4.9 on pavement; the racing car makes 5.6 and about 9.
    assert.ok(drive.launch > 5.2, area + ': the racing car pulls away with its own power');
    assert.ok(drive.hit?.count === 1 && drive.hit.walls > 0 && drive.hit.damage > 0, area + ': the racing car breaks a wall');
  }

  // Drive over a real border with the keyboard. The next map opens with the same car.
  await page.navigate(`${host}/?mode=explore&radio=0&res=1&q=low&area=judique&vehicle=gt&traffic=0&at=618335.9,5086783.3,21.2`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
  try { await waitFor(`window.mmm?.area?.id==='porthood' && ${settled}`, 'Port Hood'); }
  finally { await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 }); }
  const crossed = await read(state);
  assert.ok(isRacing(crossed) && /vehicle=gt/.test(crossed.query), JSON.stringify(crossed));
  await page.shot(out + '/crossed.png');

  // Crash Drive shows the same button pressed. Another ride leaves it.
  await page.navigate(base + '&test=1&crash=1');
  const crash = await read(state);
  assert.ok(isRacing(crash) && !crash.rooms, JSON.stringify(crash));
  await choose('settingsVehicleChoice', 'car');
  const left = await read(state);
  assert.ok(left.ride === 'car' && left.model !== 'Mabou GT' && !/crash=/.test(left.query), JSON.stringify(left));

  // So does leaving the Highway 19 race.
  await page.navigate(base + '&test=1&astra=highway19&vehicle=car&race=1');
  assert.ok(isRacing(await read(state)) && await read('!!mmm.sprint19'), 'the race');
  await choose('settingsVehicleChoice', 'car');
  const slower = await read(state);
  assert.ok(slower.ride === 'car' && slower.model !== 'Mabou GT' && !/race=/.test(slower.query) && await read('!mmm.sprint19'), JSON.stringify(slower));

  // Head lamps after dark, on both detail settings.
  for (const [q, beams] of [['low', 1], ['high', 2]]) {
    await page.navigate(`${host}/?mode=explore&radio=0&res=1&test=1&q=${q}&area=judique&vehicle=gt&playerDate=2026-10-09&playerTime=22:30`);
    const lamps = await read(`(()=>{const list=[];mmm.vehicle.car.root.traverse(o=>{if(o.isSpotLight&&o.name==='night head lamp')list.push(o.position.z)});return list;})()`);
    assert.ok(lamps.length === beams && lamps.every(z => z < -2.2), q + ' head lamps: ' + JSON.stringify(lamps));
    // Read what each world draw really gets: the lamps shine from the cockpit too, where the car's body is hidden.
    for (const view of ['chase', 'seat']) {
      if (view === 'seat') {
        await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyV', key: 'v' });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyV', key: 'v' });
        await sleep(400);
      }
      const drawn = await read(`new Promise(resolve=>{
        const {renderer,scene,camera,vehicle:{car}}=mmm,render=renderer.render,shown=o=>!o||o.visible&&shown(o.parent);
        renderer.render=function(s,c){
          if(s===scene&&c===camera){
            renderer.render=render;
            let lit=0;car.root.traverse(o=>{if(o.isSpotLight&&shown(o))lit++;});
            resolve({lit,body:shown(car.body),wheel:shown(car.wheels.fl),cockpit:scene.getObjectByName('Highway 19 driver').visible});
          }
          return render.call(this,s,c);
        };
      })`);
      const seat = view === 'seat';
      assert.deepEqual(drawn, { lit: beams, body: !seat, wheel: !seat, cockpit: seat }, q + ' ' + view);
      if (q === 'high') await page.shot(`${out}/night-${view}.png`);
    }
    assert.ok(await read('(({root,body,wheels})=>root.visible&&body.visible&&wheels.fl.parent.visible)(mmm.vehicle.car)'), 'the car is shown again');
  }

  // On a phone in Judique the mountain hint can put the player in a side by side. It gets the saved driving help.
  await send('Emulation.setDeviceMetricsOverride', { mobile: true, width: 390, height: 844, deviceScaleFactor: 1 });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await page.navigate(base + '&test=1&touch=1&area=judique&vehicle=gt');
  const helped = `(()=>({ride:mmm.vehicleId,strong:mmm.vehicle.strongHelp,shown:document.getElementById('drivingHelp')?.hidden===false}))()`;
  assert.deepEqual(await read(helped), { ride: 'gt', strong: false, shown: false }, 'the racing car has no driving help');
  assert.equal(await read('mmm.mountainHint.onSwitch().ok'), true, 'the change of ride');
  assert.deepEqual(await read(helped), { ride: 'sxs', strong: true, shown: true }, 'the side by side has driving help');
  assert.ok(await read(`mmm.vehicle.car.root.name !== 'Mabou GT' && !mmm.scene.getObjectByName('Mabou GT')`), 'the racing car is gone');
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await send('Emulation.clearDeviceMetricsOverride');

  // A mail shift keeps the mail car, and 1884 keeps its horse.
  await read("localStorage.setItem('mmm.vehicle','gt')");
  await page.navigate(base.replace('mode=explore', 'mode=mail') + '&test=1&vehicle=gt');
  assert.ok(await read(`mmm.vehicleId==='car' && mmm.vehicle.car.root.name!=='Mabou GT' && !document.getElementById('settingsVehicleChoice')`), 'mail play');
  await page.navigate(base + '&test=1&era=1884');
  assert.ok(await read(`mmm.vehicleId==='horse' && !document.querySelector('#settingsVehicleChoice [data-vehicle="gt"]')`), '1884');
  assert.deepEqual(page.errors, []);
  console.log('PASS racing car: picker, ' + areas.length + ' maps, a map border, Crash Drive, the race, night, a change of ride, mail play and 1884');
} finally { await page.close(); }
