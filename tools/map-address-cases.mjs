// Called by civics-browser. Use the real map, survey points and connected cab.
import assert from 'node:assert/strict';
import { sleep } from './cdp.mjs';

export async function checkMap(page, base) {
  const { read, send } = page;
  const wait = async expr => {
    for (let i = 0; i < 600; i++) {
      if (await read(expr)) return;
      await sleep(100);
    }
    assert.fail(expr + ': ' + await read('[mapMatches.innerText,mapCard.innerText,document.querySelector("#cabPick")?.innerText]'));
  };
  const key = async (code, text = '') => {
    const key = text || (code === 'KeyM' ? 'm' : code);
    await send('Input.dispatchKeyEvent', { type:'keyDown', key, code, text });
    await send('Input.dispatchKeyEvent', { type:'keyUp', key, code });
  };
  const tap = async selector => {
    const pos = await read(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});
      b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    assert.ok(pos.x > 0 && pos.x < 375 && pos.y > 0 && pos.y < 812);
    await send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[pos] });
    await send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
    await sleep(200);
  };
  const type = async text => {
    await read('mapAddress.focus();mapAddress.select()');
    await send('Input.insertText', { text });
    await wait("!!mapMatches.querySelector('button[data-civic]')");
  };
  const choose = async text => {
    await read('mapPlacesToggle.click()');
    await type(text);
    await read("mapMatches.querySelector('button[data-civic]').click()");
  };
  const ride = async () => {
    await wait("document.getElementById('mapRide')?.ariaBusy==='false'");
    assert.match(await read('mapRide.textContent'), /Ride here/);
    await read('mapRide.click()');
  };
  const pose = '[mmm.vehicleId,mmm.vehicle.x,mmm.vehicle.z,mmm.vehicle.heading,location.href]';
  const at = '&area=pointtupper&at=628086.7,5052826.7,324';
  await send('Emulation.setDeviceMetricsOverride', { width:375, height:812, deviceScaleFactor:1, mobile:true });
  await send('Emulation.setTouchEmulationEnabled', { enabled:true });
  const url = base.replace('127.0.0.1','localhost').replace('/?','/pointtupper?') + at + '&touch=1&vehicle=car&site=just';
  await send('Page.navigate', { url });
  await wait(`location.href===${JSON.stringify(url)} && document.documentElement?.dataset.mmmReady==='true'`);
  await tap('#placesButton'); await tap('#placesMap'); await tap('#mapPlacesToggle');
  const before = await read(pose);
  assert.equal(before[0], 'car');
  // Complete an old lookup after a new query. Only the new result may replace the list.
  await read(`(()=>{
    const search=mmm.bigMap.search,load=search.load;
    search.load=()=>new Promise(resolve=>{window.finishOld=()=>resolve([])});
    mapAddress.value='Unknown';mapAddress.dispatchEvent(new Event('input'));
    search.load=load;
  })()`);
  await type('1 Water Street');
  await read('finishOld();delete window.finishOld');
  assert.match(await read('mapMatches.innerText'), /Port Hawkesbury/);
  assert.match(await read('mapMatches.innerText'), /Port Hood/);
  await key('Enter');
  assert.ok(await read('mapCard.hidden && document.activeElement.dataset.civic'));
  await type('105 Prince St, Port Hawkesbury, NS');
  assert.deepEqual(await read("[...mapMatches.querySelectorAll('[data-exact]')].map(b=>b.dataset.civic)"), ['ns:35300379:105']);
  await type('227 Cove Rd, Aulds Cove, Nova Scotia, Canada');
  await key('Enter');
  assert.ok(await read(`mapCard.hidden && new Set([...mapMatches.querySelectorAll('button')]
    .map(b=>b.textContent)).size===13 && document.activeElement.dataset.civic`));
  await type('303 Reeves St');
  await tap('#mapMatches button');
  assert.ok(await read("!mmm.bigMap.aerial.active && !document.querySelector('#mapGo,#mapRide')"));
  const pin = await read(`(()=>{const m=mmm.bigMap,[x,y]=m.screen([627996.1,5052889.3]),r=m.canvas.getBoundingClientRect();
    return {id:mapCard.dataset.civic,visible:document.elementFromPoint(x+r.x,y+r.y)===m.canvas,
      rgb:[...m.g.getImageData(x*m.dpr,y*m.dpr,1,1).data].slice(0,3)};})()`);
  assert.deepEqual(pin, {id:'ns:35300464:303',visible:true,rgb:[239,82,62]});
  if (process.env.MAP_PHONE_SHOT) await page.shot(process.env.MAP_PHONE_SHOT);
  const scale = await read('mmm.bigMap.scale');
  await tap('#mapZoomIn');
  assert.ok(await read('mmm.bigMap.scale') > scale);
  await tap('#mapCard button');
  assert.deepEqual(await read(pose), before);
  assert.ok(await read('!mmm.bigMap.pin && mapCard.hidden'));
  await choose('167 Upper Southwest Mabou Road');
  await wait('!!mapCard.querySelector("canvas")');
  assert.ok(await read('!mmm.bigMap.pin && mapCard.innerText.includes("Mabou")'));
  assert.deepEqual(await read(pose), before);
  await tap('#mapClose');
  await send('Emulation.setTouchEmulationEnabled', { enabled:false });
  await send('Emulation.clearDeviceMetricsOverride');
  await page.navigate(base + at + '&vehicle=cab');
  await key('KeyM');
  await read('mapPlacesToggle.click()');
  for (const c of '303 reeves street') await key(c === ' ' ? 'Space' : /[0-9]/.test(c) ? 'Digit'+c : 'Key'+c.toUpperCase(), c);
  assert.equal(await read('mapAddress.value'), '303 reeves street');
  await wait('!!mapMatches.querySelector("[data-exact]")');
  await key('Enter');
  await ride();
  await wait('!!mmm.cab.driver.trip');
  const id = await read('mmm.cab.driver.trip.id');
  await key('KeyM');
  assert.ok(await read("mapAddress.value==='' && mapCard.hidden"));
  await choose('39 Walkerville Road');
  await wait("document.getElementById('mapRide')?.ariaBusy==='false'");
  assert.match(await read('mapRide.textContent'), /Ride here/);
  assert.equal(await read('mmm.cab.driver.trip.id'), id);
  await choose('1998 Highway 104, Evanston');
  await wait("mapCard.innerText.includes('No connected road')");
  assert.equal(await read('mmm.cab.driver.trip.id'), id);
  assert.ok(await read("!mapCard.querySelector('#mapRide')"));
  await choose('894 Savory Rd');
  await wait("mapCard.innerText.includes('No verified road entrance')");
  assert.equal(await read('mmm.cab.driver.trip.id'), id);
  // A transient failure keeps the keyboard on the retry button.
  await read(`window.savedCheck=mmm.bigMap.ride.address;mmm.bigMap.ride.address=async()=>{throw Error('offline')}`);
  await choose('304 Pitt Street');
  await wait("mapRide.textContent==='Check again'");
  await read(`mapRide.focus();mmm.bigMap.ride.address=()=>new Promise((_,reject)=>{window.failCheck=reject})`);
  await key('Enter');
  await wait("mapRide.ariaBusy==='true'");
  await read('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  assert.ok(await read('document.activeElement===mapRide && !mapRide.disabled'));
  await read('failCheck();delete window.failCheck');
  await wait("mapRide.ariaBusy==='false'");
  assert.ok(await read('document.activeElement===mapRide'));
  await read('mmm.bigMap.ride.address=savedCheck;delete window.savedCheck');
  await key('Enter');
  await ride();
  await wait('!!document.getElementById("cabConfirm")');
  assert.ok(await read("cabPick.innerText.includes('Stop on Pitt Street')"));
  assert.equal(await read('mmm.cab.driver.trip.id'), id);
  await key('Escape');
  const arrival = await read(`new Promise(resolve => {
    const m=mmm,d=m.cab.driver,t=m.cab.itinerary,stop=t.stop,p=t.stops[0].civic;
    let ticks=0;
    function tick() {
      for(let i=0;i<4 && d.state==='driving';i++) m.driveVehicle(1/60,m.cab.input(1/60,{throttle:0,steer:0,handbrake:false}));
      if(d.state==='driving' && ++ticks<1400) return requestAnimationFrame(tick);
      const [e,n]=m.terrain.manifest.village;
      resolve({state:d.state,street:stop.street,area:p.area,id:p.id,error:Math.hypot(e+m.vehicle.x-stop.east,n-m.vehicle.z-stop.north)});
    }
    tick();
  })`);
  console.log('Map ride', arrival);
  assert.ok(arrival.state==='arrived' && arrival.id==='ns:35300464:303' && arrival.area==='pointtupper' &&
    arrival.street==='Reeves Street' && arrival.error<1);
  await key('KeyM');
  await choose('2 Trainor Dr');
  await ride();
  await wait('!!document.getElementById("cabConfirm")');
  assert.ok(await read("cabPick.innerText.includes('Stop on Queen Street') && !mmm.cab.driver.trip"));
  await read('cabConfirm.click()');
  await wait('!!mmm.cab.itinerary');
  const lane = await read(`(()=>{const t=mmm.cab.itinerary,p=t.stops[0].civic;
    return [p.id,t.stop.street,Math.hypot(t.stop.east-628915.5,t.stop.north-5052123.9)]})()`);
  console.log('Map lane', lane);
  assert.deepEqual(lane.slice(0,2), ['ns:35301185:2','Queen Street']);
  assert.ok(lane[2]<27);
  await page.navigate(base + '&area=mabou&vehicle=cab');
  await read("mmm.cab.ui.mode='crazy';mmm.bigMap.open()");
  await choose('303 Reeves Street, Port Hawkesbury');
  await ride();
  await wait('!!mmm.cab.itinerary');
  assert.ok(await read(`mmm.cab.itinerary.stops[0].civic.id==='ns:35300464:303' &&
    mmm.cab.itinerary.stops[0].area==='pointtupper' && mmm.cab.itinerary.gates.length &&
    mmm.cab.itinerary.stop.street==='Reeves Street'`));
  await key('KeyM');
  await choose('167 Upper Southwest Mabou Road');
  await ride();
  await wait("mmm.cab.itinerary?.stops[0].area==='porthood'");
  const overlap = await read(`(()=>{const t=mmm.cab.itinerary,p=t.stops[0].civic;
    return [t.mode,p.id,p.area,t.stop.street,Math.hypot(t.stop.east-616893.1,t.stop.north-5096202)]})()`);
  console.log('Map overlap', overlap);
  assert.deepEqual(overlap.slice(0,4), ['crazy','ns:28100038:167','porthood','Upper Southwest Mabou Road']);
  assert.ok(overlap[4]<27);
}
