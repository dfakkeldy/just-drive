// Public map points, in the ordinary car and the self-driving cab. No live geocoder.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkMap } from './map-address-cases.mjs';
import { open, sleep } from './cdp.mjs';

const base = new URL(process.argv[3]).origin + '/?mode=explore&radio=0&hud=1&test=1&q=low';
const page = await open(base + '&area=pointtupper&vehicle=cab&at=628086.7,5052826.7,324');
const { read, send } = page;
const point = (area, pid) => {
  const data = JSON.parse(readFileSync('src/civics/' + area + '.json'));
  for (const [street, community, rows] of data.groups) {
    const row = rows.find(r => r[0] === pid);
    if (row) return { street, community, number: row[1], e: row[5], n: row[6] };
  }
  assert.fail('Missing point ' + pid);
};
const additional = pid => {
  for (const [street, community, rows] of JSON.parse(readFileSync('src/civics/pointtupper.json')).additional) {
    const row = rows.find(r => r[0] === pid);
    if (row) return { query: row[1] + ' ' + street + ', ' + community, road: row[4]?.[3], id: 'ns:' + pid + ':' + row[1] };
  }
  assert.fail('Missing extra point ' + pid);
};
const waitFor = async expression => {
  for (let i = 0; i < 600; i++) {
    if (await read(expression)) return;
    await sleep(100);
  }
  assert.fail(expression);
};
const search = q => read(`(() => {
  const field = document.querySelector('#cabPick input');
  field.value = ${JSON.stringify(q)}; field.dispatchEvent(new Event('input'));
  return [...document.querySelectorAll('#cabPick button[data-kind=address]')].map(b=>b.firstChild.textContent);
})()`);
const enter = async (repeat = false) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, autoRepeat: repeat });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
};
try {
  const target = point('pointtupper', 35300464);
  assert.ok(await read(`(async()=>{
    const ui=mmm.cab.ui, act=ui.act, {browse}=act;
    act.browse=async()=>{throw Error('missing map')};
    try {
      ui.open();
      cabArea.value='mabou';cabArea.dispatchEvent(new Event('change'));
      await new Promise(r=>setTimeout(r,0));
      const field=document.querySelector('#cabPick input');
      field.value='123';field.dispatchEvent(new Event('input'));
      return !cabPick.querySelector('li button') && cabPick.textContent.includes('map did not load');
    } finally { ui.close();act.browse=browse; }
  })()`));
  // A failed street request must not strand a pending address load or overwrite a newer query.
  assert.ok(await read(`(async()=>{
    const ui=mmm.cab.ui, act=ui.act, {civicSearch,ride}=act;
    let release, finish;
    act.civicSearch=()=>()=>new Promise(resolve=>{release=resolve});
    act.ride=()=>new Promise(resolve=>{finish=resolve});
    try {
      ui.open();
      document.querySelector('#cabPick [data-kind=street]').click();
      const field=document.querySelector('#cabPick input');
      field.value='123';field.dispatchEvent(new Event('input'));
      release(()=>({matches:[],unavailable:[],incomplete:false}));finish({ok:false,text:'Old request'});
      await new Promise(r=>setTimeout(r,0));
      return !document.querySelector('#cabPick [role=status]').textContent &&
        cabPick.textContent.includes('No matching address');
    } finally { ui.close();Object.assign(act,{civicSearch,ride}); }
  })()`));
  await read('mmm.cab.ui.open()');
  await search('reeves mac');
  assert.ok(await read("!!document.querySelector('#cabPick [data-kind=corner]')"));
  assert.deepEqual(await search(target.number + ' reev st. port haw'), [target.number + ' ' + target.street + ', ' + target.community]);
  await search('1');
  for (let i=0;i<600 && !await read("document.querySelectorAll('#cabPick button[data-kind=address]').length");i++) await sleep(100);
  assert.ok(await read("document.querySelectorAll('#cabPick button[data-kind=address]').length > 1"));
  await read("document.querySelector('#cabPick input').focus()");
  await enter();
  assert.ok(await read("!cabPick.hidden && document.activeElement.dataset.kind === 'address'"));
  await enter(true);
  assert.ok(await read("!cabPick.hidden && !mmm.cab.driver.trip"));
  await search(target.number + ' reev st. port haw');
  await read("document.querySelector('#cabPick input').focus()");
  await enter();
  for (let i=0;i<200 && !await read('mmm.cab.driver.trip !== null');i++) await sleep(100);
  assert.equal(await read('mmm.cab.driver.trip.want.civic.area'), 'pointtupper');
  const connected = point('pointtupper', 40800024), isolated = point('pointtupper', 400153228);
  await read('mmm.cab.ui.open()');
  const trip = await read('mmm.cab.driver.trip.id');
  await search(connected.number + ' ' + connected.street + ', ' + connected.community + ', N.S.');
  await waitFor("!!cabPick.querySelector('button[data-kind=address]')");
  assert.equal(await read('mmm.cab.driver.trip.id'), trip);
  await search(isolated.number + ' ' + isolated.street + ', ' + isolated.community + ', N.S.');
  for (let i=0;i<600 && !await read("!!document.querySelector('#cabPick .unavailable')");i++) await sleep(100);
  assert.ok(await read("cabPick.textContent.includes('No connected road to this address.') && !cabPick.querySelector('li button')"));
  await enter();
  assert.equal(await read('mmm.cab.driver.trip.id'), trip);
  await search(additional(400221581).query);
  await waitFor("cabPick.textContent.includes('No verified road entrance') && !cabPick.querySelector('li button')");
  await enter();
  assert.equal(await read('mmm.cab.driver.trip.id'), trip);
  const far = additional(35300467);
  await search(far.query);
  await waitFor("!!cabPick.querySelector('button[data-kind=address]')");
  await enter();
  await waitFor("!!document.querySelector('#cabConfirm')");
  assert.ok(await read(`cabPick.textContent.includes(${JSON.stringify('Stop on ' + far.road)}) && /[1-9]\\d{2,} m straight/.test(cabPick.textContent)`));
  assert.equal(await read('mmm.cab.driver.trip.id'), trip);
  await read(`(()=>{
    const act=mmm.cab.ui.act;
    window.retryTest={ride:act.ride, attempts:0};
    act.ride=async()=>{
      retryTest.attempts++;
      await new Promise(r=>setTimeout(r,80));
      return {ok:false,text:'Try again.'};
    };
  })()`);
  try {
    await read('cabConfirm.click();cabConfirm.click()');
    await waitFor("cabPick.textContent.includes('Try again.')");
    assert.ok(await read('document.activeElement===cabConfirm && retryTest.attempts===1'));
    await enter();
    await waitFor("retryTest.attempts===2 && cabPick.textContent.includes('Try again.')");
  } finally { await read('mmm.cab.ui.act.ride=retryTest.ride;delete window.retryTest'); }
  assert.equal(await read('mmm.cab.driver.trip.id'), trip);
  await read('cabPlan.click();rideBack.click()');
  await waitFor("!!cabPick.querySelector('button[data-kind=address]') && !document.querySelector('#cabConfirm')");
  await read("cabPick.querySelector('button[data-kind=address]').click()");
  await waitFor("!!document.querySelector('#cabConfirm')");
  await read('cabResults.click()');
  await search('999999 Unknown Road');
  assert.ok(await read("cabPick.textContent.includes('No matching address on this map.')"));
  await read('mmm.cab.ui.close()');
  const ride = await read(`new Promise(resolve => {
    const m = mmm, d = m.cab.driver, seen = new Set();
    let steps = 0;
    function tick() {
      const line = document.getElementById('hud').textContent.split('km/h')[1]?.trim();
      if (/^\\d+.*Reeves Street/.test(line)) seen.add(line.split('Reeves')[0]);
      for (let i = 0; i < 4 && d.state === 'driving' && m.terrain.surfaceAt(m.vehicle.x, m.vehicle.z)?.level !== undefined; i++) {
        m.driveVehicle(1/60,m.cab.input(1/60,{ throttle:0, steer:0, handbrake:false }));
      }
      if (d.state !== 'driving' || ++steps > 1300) resolve({ state:d.state, street:d.result?.street, error:d.result?.curbError, seen:seen.size });
      else requestAnimationFrame(tick);
    }
    tick();
  })`);
  console.log('Cab', ride);
  assert.ok(ride.state === 'arrived' && ride.street === target.street && ride.error < 1 && ride.seen >= 2);
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await page.navigate(base + '&area=pointtupper&touch=1&vehicle=cab&at=628086.7,5052826.7,324');
  const lane = additional(35301185);
  await read('mmm.cab.ui.open()');
  await search(lane.query);
  const tap = async selector => {
    await waitFor('!!document.querySelector(' + JSON.stringify(selector) + ')');
    const pos = await read(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});
      b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    assert.ok(pos.x > 0 && pos.x < 375 && pos.y > 0 && pos.y < 812);
    await send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[pos] });
    await send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
  };
  await tap('#cabPick button[data-kind=address]');
  await waitFor("!!document.querySelector('#cabConfirm')");
  await read("cabMode.value='crazy';cabMode.dispatchEvent(new Event('change'))");
  assert.ok(!await read("!!document.querySelector('#cabConfirm')"));
  await tap('#cabPick button[data-kind=address]');
  await waitFor("!!document.querySelector('#cabConfirm')");
  const preview = await read('cabPick.textContent');
  assert.ok(preview.includes('Stop on ' + lane.road) && !await read('!!mmm.cab.driver.trip'));
  await tap('#cabConfirm');
  await waitFor('!!mmm.cab.driver.trip');
  const actual = await read('({ id:mmm.cab.driver.trip.want.civic.id, ...mmm.cab.itinerary.stop })');
  assert.equal(await read('mmm.cab.itinerary.mode'), 'crazy');
  assert.equal(actual.id, lane.id);
  assert.equal(actual.street, lane.road);
  assert.ok(preview.includes(Math.round(actual.distance) + ' m straight'));
  // A replacement stays a preview while the rider edits any of the three fields.
  const active = await read('mmm.cab.driver.trip.id');
  await read('mmm.cab.ui.open()');
  await tap('#cabPlan');
  const pick = async (button, point) => {
    await tap(button);
    await waitFor("!!ridePlanner.querySelector('input')");
    await read(`(()=>{ const q=ridePlanner.querySelector('input'); q.value=${JSON.stringify(point.query)}; q.dispatchEvent(new Event('input')); })()`);
    await waitFor("ridePlanner.querySelectorAll('button[data-kind=address]').length===1");
    await tap('#ridePlanner button[data-kind=address]');
    await waitFor('!!document.querySelector("#rideStart")');
  };
  await pick('#rideFrom', { query: far.query + ', Nova Scotia, Canada' });
  await pick('#rideTo', lane);
  await pick('#rideAdd', additional(400221581));
  await waitFor("!!ridePlanner.querySelector('.leg.failed')");
  assert.ok(await read("rideStart.disabled && ridePlanner.textContent.includes('No verified road entrance')"));
  await pick('#rideStop0', lane);
  await waitFor('!rideStart.disabled');
  const notes = await read("Array.from(ridePlanner.querySelectorAll('.leg'), b=>b.textContent)");
  for (const [i, point] of [far, lane, lane].entries())
    assert.ok(notes[i].includes('Stop on ' + point.road) && notes[i].includes(' m straight'));
  assert.equal(await read('mmm.cab.driver.trip.id'), active);
  await read('mmm.cab.ui.close()');
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  for (const [area, pid, heading] of [['pointtupper', 35300375, 126], ['mabou', 28100038, 126]]) {
    const p = point(area, pid);
    await page.navigate(base + '&area=' + area + '&touch=1&vehicle=car&at=' + [p.e, p.n, heading].join(','));
    const phone = await read(`(() => {
      const hud = document.getElementById('hud'), r = hud.getBoundingClientRect();
      return { text:hud.textContent, ride:mmm.vehicleId, width:r.width, height:r.height,
        fits:r.left>=0 && r.right<=innerWidth && getComputedStyle(hud).textOverflow==='ellipsis' };
    })()`);
    console.log(area, phone.width, phone.height, phone.ride);
    assert.ok(phone.fits && phone.ride === 'car' && phone.text.includes(p.number + ' ' + p.street), JSON.stringify(phone));
  }
  await page.navigate(base + '&area=mabou&vehicle=cab');
  await read('mmm.cab.ui.open()');
  assert.deepEqual(await search('19 Barra Lane'), []);
  assert.ok(await read("!!document.querySelector('#cabPick [data-kind=corner]')"));
  await read("document.querySelector('#cabPick input').focus()");
  await enter();
  assert.ok(await read("!cabPick.hidden && !mmm.cab.driver.trip && !document.querySelector('#cabPick [role=status]').textContent"));
  const here = point('mabou', 27600105);
  for (const mode of ['mail', 'fired']) {
    await page.navigate(base.replace('mode=explore', 'mode=' + mode) + '&area=mabou&touch=1&at=' + [here.e, here.n, 55].join(','));
    const line = await read("({ road:mmm.vehicle.roadName, shown:document.querySelector('#phoneLine .plRoad')?.textContent })");
    assert.equal(line.road, here.street, mode);
    assert.match(line.shown, /^\d+ Highway 19$/, mode);
  }
  await page.navigate(base + '&area=mabou&era=1884');
  assert.equal(await read("performance.getEntriesByType('resource').some(r => r.name.includes('/civics/'))"), false);
  await checkMap(page, base);
  assert.deepEqual(page.errors, []);
} finally { await page.close(); }
