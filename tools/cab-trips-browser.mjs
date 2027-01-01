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
async function drive(area, next, mode) {
  const inMap = await wait(s=>s.area===area && s.ready);
  console.log('In',area,inMap.mode,inMap.state,Math.round(inMap.left),inMap.why);
  assert.equal(inMap.mode,mode);
  assert.equal(inMap.index, mode === 'crazy' ? 1 : 0);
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
      assert.ok(!next && last.result.curbError<3 && last.result.metres>1200,JSON.stringify(last));
      console.log('Arrived',area,JSON.stringify(last.result));
      return;
    }
    assert.equal(last.state,'driving',JSON.stringify(last));
    await sleep(20);
  }
  assert.fail(JSON.stringify(last));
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
  assert.deepEqual(page.errors,[]);
} finally { await page.close(); }
