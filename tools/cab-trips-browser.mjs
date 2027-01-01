// Two actual navigations each way. The game's own drive loop runs extra
// physics steps between frames while the terrain is ready.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { open, sleep } from './cdp.mjs';
const base = new URL(process.argv[3]).origin + '/?q=low&mode=explore&radio=0&vehicle=cab&test=1&hud=1';
const start = base + '&area=judique&at=619498.69,5086767.87,35';
const page = await open(start);
const { read } = page;
const state = `(()=>{const m=window.mmm,c=m?.cab,v=m?.vehicle,d=c?.driver,t=c?.itinerary;
  return {area:c?.map.area, ready:!!c&&!m.crossingCurtain?.active&&!v.awaitingGround,mode:t?.mode,index:t?.index,gates:t?.gates,state:d?.state,
    left:d?.left,why:c?.message||d?.doing,result:d?.result,x:v?.x,z:v?.z,speed:v?.speed}})()`;
async function wait(test) {
  let s;
  for (let i=0;i<600;i++) {
    s=await read(state).catch(()=>null);
    if (s && test(s)) return s;
    await sleep(150);
  }
  assert.fail(JSON.stringify(s));
}
async function drive(area, next, mode, index, minimum = 1200) {
  const inMap = await wait(s=>s.area===area && s.ready);
  console.log('In',area,inMap.mode,inMap.state,Math.round(inMap.left),inMap.why);
  assert.equal(inMap.mode,mode);
  assert.equal(inMap.index, index ?? (mode === 'crazy' ? 1 : 0));
  assert.equal(inMap.state,'driving');
  let last;
  for(let i=0;i<1200;i++) {
    const result = await read(`(()=>{const m=window.mmm,c=m?.cab,v=m?.vehicle;if(!c||c.map.area!==${JSON.stringify(area)}) return null;
      let step=0;
      for(let j=0;j<45 && !c.crossingDone && !m.areaCrossings.pendingCross && !m.areaCrossings.navigating && !m.crossingCurtain?.active &&
        m.terrain.surfaceAt(v.x,v.z)?.level!==undefined && c.driver.state==='driving';j++){
        let {x,z}=v;
        m.driveVehicle(1/60,c.input(1/60,{throttle:0,steer:0,handbrake:false}));
        step=Math.max(step,Math.hypot(v.x-x,v.z-z));
      }
      return {step,cross:m.areaCrossings.pendingCross?.to,nav:m.areaCrossings.navigating,s:${state}}
    })()`);
    if (!result || result.nav || result.cross) {
      assert.ok(next);
      if (result?.cross) assert.equal(result.cross,next);
      return;
    }
    assert.ok(result.step<1,JSON.stringify(result));
    last=result.s;
    if (last.state==='arrived') {
      assert.ok(!next && last.result.curbError<3 && last.result.metres>minimum,JSON.stringify(last));
      console.log('Arrived',area,JSON.stringify(last.result));
      return;
    }
    assert.equal(last.state,'driving',JSON.stringify(last));
    await sleep(20);
  }
  assert.fail(JSON.stringify(last));
}
// A West Bay street and a precise pin on its isolated copy. Both must lead
// through Long Stretch Road to the same point on the Point Tupper map.
async function overlap() {
  await page.navigate(base + '&area=westbay&at=628602.14,5059562.43,254');
  await wait(s=>s.ready && s.area==='westbay');
  await read("mmm.cab.ui.open();cabMode.value='regular';cabMode.dispatchEvent(new Event('change'));cabPick.querySelector('input').focus()");
  await page.send('Input.insertText',{text:'MacGregor Lane'});
  await read("cabPick.querySelector('[data-kind=street]').click()");
  await wait(s=>s.state==='driving' && s.gates?.length===1);
  const target = await read('mmm.cab.itinerary.stops[0]');
  assert.equal(target.area,'pointtupper');
  assert.equal(target.street,'MacGregor Lane');
  assert.ok(Math.hypot(target.east-628512.33,target.north-5059378.6)<.05);
  assert.ok(await read(`(async()=>{
    const c=mmm.cab, old=c.driver.trip;
    const bad=await c.toPoint({x:0,z:1e6},'Impossible');
    if(bad.ok || c.driver.trip!==old) return false;
    const [e,n]=c.map.village;
    const pin=await c.toPoint({x:628512.64-e,z:n-5059378.12},'Map pin');
    const s=c.itinerary.stops[0];
    return pin.ok && s.area==='pointtupper' && s.east===628512.64 && s.north===5059378.12 &&
      s.frontage.street==='MacGregor Lane' && s.accepted;
  })()`));
  const expected = await read('mmm.cab.itinerary.stop');
  await drive('westbay','pointtupper','regular',0);
  await drive('pointtupper',null,'regular',0,300);
  const error = await read(`(()=>{const c=mmm.cab,[e,n]=c.map.village,r=c.driver.result;
    return Math.hypot(e+r.x-${expected.east},n-r.z-${expected.north})})()`);
  assert.ok(error<3);
  const back=await read(`(async()=>{const c=mmm.cab,[e,n]=(await c.load('westbay')).village;
    const a=await c.startTrip([{area:'westbay',label:'Long Stretch Road',street:'Long Stretch Road',
      x:628602.14-e,z:n-5059562.43}],'crazy');
    return a.ok && c.itinerary.gates.length===1;})()`);
  assert.ok(back);
  await drive('pointtupper','westbay','crazy',0);
  await drive('westbay',null,'crazy',0);
  console.log('Overlap round trip, regular preview error',error,'m');
}

// The preceding ride leaves the cab on Long Stretch Road in West Bay.
// Keep a precise pin through the crossing, turn in, then leave for Trainor.
async function hannahsWay() {
  const plan = await read(`(async()=>{
    sessionStorage.removeItem('plannerStops');
    const c=mmm.cab, area='pointtupper', [e,n]=(await c.load(area)).village;
    const a=await c.startTrip([
      {area,label:'Map pin',x:629168.55-e,z:n-5052152.12,reach:8},
      {area,label:'Trainor Drive',street:'Trainor Drive',x:629114.94-e,z:n-5052153.75,reach:10}
    ],'crazy');
    return a.ok ? c.itinerary : a;
  })()`);
  assert.equal(plan.stop.street,'Hannahs Way');
  assert.equal(plan.stops[0].east,629168.55);
  assert.equal(plan.stops[0].north,5052152.12);
  assert.ok(plan.stop.distance<3);
  await drive('westbay','pointtupper','crazy',0);
  await drive('pointtupper',null,'crazy',0,30);
  const arrivals = await read("JSON.parse(sessionStorage.getItem('plannerStops'))");
  assert.deepEqual(arrivals.map(a=>a.label),['Map pin','Trainor Drive']);
  assert.ok(arrivals.every(a=>a.error<1 && Math.abs(a.speed)<.2));
  await read("mmm.cab.ui.open();cabPick.querySelector('input').focus()");
  await page.send('Input.insertText',{text:'Hannahs Way'});
  assert.equal(await read("cabPick.querySelector('[data-kind=corner] span').textContent"),'Hannahs Way at Trainor Drive');
  await read("cabMode.value='regular';cabMode.dispatchEvent(new Event('change'));cabPick.querySelector('[data-kind=street]').click()");
  await wait(s=>s.state==='driving' && s.mode==='regular');
  await drive('pointtupper',null,'regular',0,30);
  assert.equal(await read('mmm.cab.driver.result.street'),'Hannahs Way');
}

async function entrances() {
  for (const [area, at, name, street, east, north] of [
    ['mabou','619071.24,5105124.22,309.49','Mabou Harbour wharf','Mabou Harbour Road',618732.67,5104952.35],
    ['westbay','632326.31,5061852.93,225.4','Sugar Camp Off-Road Park','Long Stretch Road',631996.45,5061904.73],
  ]) {
    const phone = area==='westbay';
    await page.send('Emulation.setDeviceMetricsOverride',{width:phone?390:1280,height:phone?844:800,deviceScaleFactor:1,mobile:phone});
    await page.navigate(base + '&area=' + area + '&at=' + at + (phone?'&touch=1':''));
    await wait(s=>s.ready && s.area===area);
    await read(`mmm.cab.ui.open();cabMode.value='regular';cabMode.dispatchEvent(new Event('change'));
      [...cabPick.querySelectorAll('[data-kind=place]')].find(b=>b.textContent.includes('${name}')).click()`);
    await wait(s=>s.state==='driving');
    const plan=await read('mmm.cab.itinerary.stop');
    assert.equal(plan.street,street);
    assert.ok(Math.abs(plan.distance-Math.hypot(plan.east-east,plan.north-north))<.001 && plan.distance>150);
    await read('cabStop.click()');
    await wait(s=>s.state==='stopped');
    await sleep(500);
    const check = async metres => {
      const panel = await read(`(()=>{const el=[...cabPanel.querySelectorAll('span')].find(e=>e.textContent.includes('m straight'));
        return {text:cabPanel.innerText,fits:!!el && el.clientWidth>0 && el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1}})()`);
      assert.ok(panel.fits && panel.text.toLowerCase().includes(Math.round(metres)+' m straight'),JSON.stringify(panel));
    };
    await check(plan.distance);
    await read('cabResume.click()');
    await drive(area,null,'regular',0,200);
    const arrival=await read('mmm.cab.driver.result');
    assert.equal(arrival.street,street);
    assert.ok(Math.abs(arrival.distance-plan.distance)<1);
    await sleep(500);
    await check(arrival.distance);
  }
}

// Exercise the same itinerary on both layouts. A repeated civic must get its own arrival.
async function planner(phone, mode) {
  const layout = phone ? 'phone' : 'desktop';
  const saved = await read("localStorage.getItem('mmm.vehicle')");
  const shot = name => process.env.CAB_SHOTS === '1' && page.shot(process.argv[2] + '/planner-' + layout + '-' + name + '.png');
  const { send } = page;
  await send('Emulation.setDeviceMetricsOverride', { width: phone ? 390 : 1280, height: phone ? 844 : 800, deviceScaleFactor: 1, mobile: phone });
  await page.navigate(start + (phone ? '&touch=1' : ''));
  const until = async test => {
    for (let i = 0; i < 400; i++) {
      if (await read(test)) return;
      await sleep(100);
    }
    assert.fail(test + ' ' + await read('ridePlanner.innerText'));
  };
  const press = async selector => {
    const pos = await read(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      el.scrollIntoView({block:'center'});
      const r = el.getBoundingClientRect();
      return {x:r.x+r.width/2, y:r.y+r.height/2};
    })()`);
    if (phone) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pos] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...pos, button:'left', clickCount:1 });
    await sleep(150);
  };
  const key = async (key, code) => {
    for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent', { type, key, code:key, windowsVirtualKeyCode:code });
  };
  const point = (area, filter) => {
    const data = JSON.parse(readFileSync('src/civics/' + area + '.json'));
    for (const [street, community, rows] of data.groups) {
      const row = rows.find(r => filter(r, street));
      if (row) return row[1] + ' ' + street + ', ' + community;
    }
    assert.fail('No test point in ' + area);
  };
  const pickup = point('porthood', r => Math.abs(r[5] - 619562.9) < .1);
  const repeat = point('glencoe', r => Math.abs(r[5] - 620965) < .1);
  const home = point('judique', r => Math.abs(r[5] - 618796.6) < .1);
  const recovered = point('pointtupper', r => r[0] === 40800024);
  const refused = point('pointtupper', r => r[0] === 400153228);
  async function address(button, text) {
    await press(button);
    await until("document.activeElement===ridePlanner.querySelector('input')");
    await send('Input.insertText', { text });
    await until("ridePlanner.querySelectorAll('[data-kind=address]').length===1");
    if (phone) await press('#ridePlanner [data-kind=address]');
    else { await key('ArrowDown', 40); await key('Enter', 13); }
    await until('!!document.querySelector("#rideStart")');
  }
  await press('#cabWhere'); await press('#cabPlan');
  await address('#rideFrom', pickup);
  await press('#rideFrom'); await press('#ridePin');
  await until("!!ridePlanner.querySelector('canvas')");
  await read("ridePlanner.querySelector('canvas').focus()");
  await key('ArrowRight', 39);
  await press('#ridePlanner canvas + div button:last-child');
  await until("rideFrom.textContent.includes(' E, ')");
  await press('#rideFrom'); await press('#rideHere');
  assert.ok(await read("rideFrom.textContent.includes('Current position')"));
  await address('#rideFrom', pickup);
  await address('#rideTo', home);
  await address('#rideAdd', home);
  await address('#rideAdd', repeat);
  await press('#ridePlanner [aria-label="Move stop 2 up"]');
  assert.ok(await read(`rideStop0.textContent.includes(${JSON.stringify(repeat)})`));
  await address('#rideStop1', repeat);
  await address('#rideAdd', home);
  await press('#ridePlanner [aria-label="Remove stop 3"]');
  await until('!rideStart.disabled');
  assert.equal(await read('ridePlanner.querySelectorAll(".leg").length'),4);
  assert.ok(await read('ridePlanner.querySelectorAll(".leg")[2].textContent.startsWith("0 m")'));
  if (mode === 'crazy') {
    const before = await read('rideSummary.textContent');
    await read(`const choice=ridePlanner.querySelector('select');choice.value='crazy';choice.dispatchEvent(new Event('change'))`);
    await until('!rideStart.disabled');
    assert.notEqual(await read('rideSummary.textContent'), before);
  }
  if (!phone) {
    await read('rideTo.focus()');
    await key('Tab', 9);
    assert.equal(await read('document.activeElement===rideStart'), true);
  }
  await read('ridePlanner.scrollTop=0');
  await shot('preview');
  console.log(layout, mode, await read('rideSummary.textContent'));
  await press('#rideStart');
  await wait(s=>s.state==='driving' && s.index===0 && s.mode===mode);
  await read('cabStop.click()');
  await wait(s=>s.state==='stopped');
  const kept = await read('mmm.cab.driver.trip.id');
  await until('!cabWhere.hidden');
  await press('#cabWhere'); await press('#cabPlan');
  await address('#rideAdd', pickup);
  await address('#rideTo', recovered);
  await until('!rideStart.disabled');
  assert.equal(await read('mmm.cab.driver.trip.id'), kept);
  await address('#rideTo', refused);
  await until('!!ridePlanner.querySelector(".failed")');
  assert.ok(await read('rideStart.disabled && ridePlanner.querySelectorAll(".leg")[1].classList.contains("failed")'));
  await shot('refused');
  assert.equal(await read('mmm.cab.driver.trip.id'), kept);
  await address('#rideTo', home);
  await until('!rideStart.disabled');
  // A slow second check must not install a replacement after Back.
  assert.ok(await read(`(async()=>{
    const c=mmm.cab, load=c.load;
    let release;
    const delay=new Promise(resolve=>{release=resolve});
    c.load=async id=>{await delay;return load(id)};
    try {
      const recheck=rideStart.onclick();
      rideBack.click();
      release(); await recheck;
      return c.driver.trip?.id===${kept} && c.driver.state==='stopped';
    } finally { c.load=load; }
  })()`));
  await press('#cabClose'); await press('#cabResume');
  await wait(s=>s.state==='driving');
  await shot('active');
  await drive('judique','porthood',mode,0);
  await wait(s=>s.area==='porthood' && s.ready);
  assert.equal(await read(`(()=>{const c=mmm.cab;c.input(.01,{steer:.5,throttle:0,handbrake:false});return c.driver.state==='manual'&&c.resume().ok})()`),true);
  await drive('porthood','glencoe',mode,0);
  await drive('glencoe','porthood',mode,1);
  await drive('porthood','judique',mode,3);
  await drive('judique',null,mode,3);
  const arrivals = await read("JSON.parse(sessionStorage.getItem('plannerStops'))");
  console.log(layout, mode, 'curb errors', arrivals.map(a=>a.error));
  assert.deepEqual(arrivals.map(a=>a.label), [pickup, repeat, repeat, home]);
  assert.ok(arrivals.every(a=>a.error<3 && Math.abs(a.speed)<.2));
  await until("cabPanel.dataset.state==='arrived'");
  assert.ok(await read(`(()=>{const title=cabPanel.querySelector('strong');
    return title.scrollHeight<=title.clientHeight+1 && title.scrollWidth<=title.clientWidth+1;})()`));
  await shot('arrived');
  assert.equal(await read("localStorage.getItem('mmm.vehicle')"), saved);
  await press('#cabWhere'); await press('#cabPlan');
  await address('#rideTo', pickup);
  await until('!rideStart.disabled');
  await press('#rideStart');
  await wait(s=>s.state==='driving');
  await until('!cabStop.hidden');
  await press('#cabStop');
  await wait(s=>s.state==='stopped');
  await until('!cabEnd.hidden');
  await press('#cabEnd');
  assert.ok(await read("!mmm.cab.itinerary && !mmm.cab.driver.trip"));
}

async function checkPlanner() {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    function watchStops(){
      if (!window.mmm?.cab) return requestAnimationFrame(watchStops);
      mmm.cab.driver.onResult(r=>{
        if(r.end!=='arrived') return;
        const rows=JSON.parse(sessionStorage.getItem('plannerStops')||'[]');
        rows.push({label:r.label, error:r.curbError, speed:mmm.vehicle.speed});
        sessionStorage.setItem('plannerStops', JSON.stringify(rows));
      });
    }
    requestAnimationFrame(watchStops);` });
  for (const phone of [false,true]) {
    await read("sessionStorage.removeItem('plannerStops')");
    await planner(phone, phone ? 'crazy' : 'regular');
  }
}
try {
  const file = process.env.CAB_CIVICS ?? 'src/civics/glencoe.json';
  // Use the closest road frontage in the public index. No numbers or names in logs.
  const row = JSON.parse(readFileSync(file)).groups.filter(([street])=>street==='Rear Intervale Road')
    .flatMap(g=>g[2]).sort((a,b)=>a[5]-b[5])[0];
  assert.ok(row);
  for (let i=0;i<100 && !await read("mmm.bigMap.neighbourLines.has('porthood')");i++) await sleep(150);
  assert.ok(await read("mmm.bigMap.neighbourLines.has('porthood')"));
  // Click a road shown beyond this map. The pin stays in world metres.
  await read(`mmm.cab.ui.open();cabMode.value='crazy';cabMode.dispatchEvent(new Event('change'));cabMap.click()`);
  const pin = await read(`(()=>{const m=mmm.bigMap;mapWhole.click();m.view(619767.02,5087314.17,40);
    const r=bigMapCanvas.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await wait(s=>s.ready);
  await sleep(250);
  for (const type of ['mousePressed','mouseReleased']) await page.send('Input.dispatchMouseEvent',{type,...pin,button:'left',clickCount:1});
  await read('document.querySelector("#mapRide").click()');
  await wait(s=>s.state==='driving' || !!s.why);
  assert.equal(await read(`(()=>{const c=mmm.cab,t=c.itinerary?.stops[0],mode=c.itinerary?.mode;c.driver.cancel(mmm.vehicle);
    return mode==='crazy'&&t?.area==='porthood'&&Math.hypot(t.east-619767.02,t.north-5087314.17)<3;})()`),true);
  // Read actual positions around the physics tick, including collision
  // response and the connector. Keep only totals across page loads.
  await page.send('Page.addScriptToEvaluateOnNewDocument', {source:`
    function meter(){
      const v=window.mmm?.vehicle;
      if(!v||!mmm.cab) return requestAnimationFrame(meter);
      const step=v.guidedStep.bind(v), d=mmm.cab.driver;
      const log=window.measure={area:mmm.cab.map.area,steps:0,metres:0,seam:0,min:Infinity,max:0,partial:[],rest:0};
      v.guidedStep=(...args)=>{
        const {x,y,z}=v;
        const endFrame=step(...args);
        const run=Math.hypot(v.x-x,v.y-y,v.z-z), kmh=run*120*3.6;
        if(!run){log.rest++;return endFrame;}
        log.metres+=run;
        if(d.crossing) log.seam+=run;
        if(kmh<199.99999){log.partial.push(d.crossed?'entry':d.there?'curb':'unexpected');return endFrame;}
        log.min=Math.min(kmh,log.min);log.max=Math.max(kmh,log.max);log.steps++;return endFrame;
      };
      addEventListener('pagehide',()=>sessionStorage.setItem('meter-'+log.area,JSON.stringify(log)));
    }
    requestAnimationFrame(meter);`});
  await page.navigate(start);
  // Load a different map from the picker before leaving the first one.
  await read(`mmm.cab.ui.open();cabArea.value='glencoe';cabArea.dispatchEvent(new Event('change'))`);

  await read(`(async()=>{const c=mmm.cab; await c.load('glencoe');
    const field=document.querySelector('#cabPick input');
    field.value=${JSON.stringify(row[1]+' Rear Intervale Rd')};
    field.dispatchEvent(new Event('input'));
  })()`);
  for (let i=0;i<600 && !await read("!!document.querySelector('#cabPick [data-kind=address]')");i++) await sleep(100);
  await read("document.querySelector('#cabPick [data-kind=address]').click()");
  await wait(s=>s.state==='driving' && s.gates?.length===2);
  const plan = await read(`(async()=>{const c=mmm.cab,target=c.itinerary.stops[0];
    if(target.area!=='glencoe'||target.civic?.id!==${JSON.stringify('ns:'+row[0]+':'+row[1])}||
      target.east!==${row[3]}||target.north!==${row[4]})return {error:'wrong civic'};
    c.driver.cancel(mmm.vehicle);
    const v=mmm.vehicle,d=c.driver,here={x:v.x,z:v.z,area:'judique',label:'First stop'};
    const hold=()=>{for(let i=0;i<75;i++)d.drive(1/60,v,{held:false,signal:Infinity,bodies:[],signalled:()=>false});};
    let a=await c.startTrip([here,target],'crazy');
    if(!a.ok)return a;
    d.request(v,here,'Replacement');
    hold();
    if(c.itinerary||d.state!=='arrived')return {error:'stale replacement',state:d.state};
    a=await c.startTrip([here,target],'crazy');
    if(!a.ok)return a;
    d.stop(v);hold();
    if(d.state!=='stopped'||c.itinerary?.index!==0)return {error:'lost Stop',state:d.state};
    c.resume();hold();
    if(c.itinerary?.index!==1 || !d.trip)return {error:'lost next stop',state:d.state};
    // Simulate a late neighbour manifest. Navigation must use the entry
    // already chosen by the planner, even when the terrain has no copy.
    mmm.neighbourTerrain.manifestMid=()=>null;
    mmm.areaCrossings.host.resolveCrossing=async()=>{sessionStorage.setItem('entryRechecked','yes');throw Error('second resolution');};
    const second=d.trip;
    if(!a.ok)return a;
    const bad=await c.startTrip([{...target,x:1e6}]);
    return {ok:!bad.ok && c.driver.trip===second,gates:c.itinerary?.gates,stop:c.itinerary?.stop}})()`);
  console.log('Plan',plan);
  assert.ok(plan.ok && plan.gates.length===2);
  await drive('judique','porthood','crazy');
  await wait(s=>s.area==='porthood' && s.ready);
  assert.equal(await read(`(()=>{const c=mmm.cab;c.input(.01,{steer:.5,throttle:0,handbrake:false});return c.driver.state==='manual'&&c.resume().ok})()`),true);
  await drive('porthood','glencoe','crazy');
  await drive('glencoe',null,'crazy');
  assert.equal(await read("sessionStorage.getItem('entryRechecked')"),null);
  const logs=await read(`['judique','porthood'].map(a=>JSON.parse(sessionStorage.getItem('meter-'+a))).concat(window.measure)`);
  console.log('Crazy Cab world steps',JSON.stringify(logs));
  for(const [i,log] of logs.entries()){
    assert.ok(log.steps>50 && log.max<200.00001 && log.min>199.99999);
    assert.ok(log.partial.length<=1 && log.partial.every(k=>k===(i===2?'curb':'entry')));
    if(i===0)assert.ok(log.seam>5 && log.seam<12);
    if(i===1)assert.ok(log.seam>250);
  }
  const back = await read(`(async()=>{const c=mmm.cab,[e,n]=(await c.load('judique')).village;
    const a=await c.startTrip([{area:'judique',label:'Return',x:619498.69-e,z:n-5086767.87,street:'Rear Intervale Road'}]);
    return a.ok ? c.itinerary.gates : a;})()`);
  console.log('Return',back);
  assert.equal(back.length,2);
  await drive('glencoe','porthood','regular');
  await drive('porthood','judique','regular');
  await drive('judique',null,'regular');
  await checkPlanner();
  await overlap();
  await hannahsWay();
  await entrances();
  assert.deepEqual(page.errors,[]);
} finally { await page.close(); }
