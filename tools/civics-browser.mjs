// Public map points, in the ordinary car and the self-driving cab. No live geocoder.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { open } from './cdp.mjs';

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
  await read('mmm.cab.ui.open()');
  await search('reeves mac');
  assert.ok(await read("!!document.querySelector('#cabPick [data-kind=corner]')"));
  assert.deepEqual(await search(target.number + ' reev st. port haw'), [target.number + ' ' + target.street + ', ' + target.community]);
  assert.ok((await search('1')).length > 1);
  await read("document.querySelector('#cabPick input').focus()");
  await enter();
  assert.ok(await read("!cabPick.hidden && document.activeElement.dataset.kind === 'address'"));
  await enter(true);
  assert.ok(await read("!cabPick.hidden && !mmm.cab.driver.trip"));
  await search(target.number + ' reev st. port haw');
  await read("document.querySelector('#cabPick input').focus()");
  await enter();
  assert.equal(await read('mmm.cab.driver.trip.want.civic.area'), 'pointtupper');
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
  assert.deepEqual(page.errors, []);
} finally { await page.close(); }
