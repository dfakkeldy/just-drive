// Two actual navigations each way. The game's own drive loop runs extra
// physics steps between frames while the terrain is ready.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { open, sleep } from './cdp.mjs';
const base = new URL(process.argv[3]).origin + '/?q=low&mode=explore&radio=0&vehicle=cab&test=1&hud=1';
const page = await open(base + '&area=judique&at=619498.69,5086767.87,35');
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
      for(let j=0;j<45 && !m.areaCrossings.pendingCross && !m.areaCrossings.navigating && !m.crossingCurtain?.active &&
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
  const file = process.env.CAB_CIVICS ?? 'web/src/civics/glencoe.json';
  // Use the closest road frontage in the public index. No numbers or names in logs.
  const row = existsSync(file) && JSON.parse(readFileSync(file)).groups.filter(([street])=>street==='Rear Intervale Road')
    .flatMap(g=>g[2]).sort((a,b)=>a[5]-b[5])[0];
  const point = row ? row.slice(2) : null;
  console.log('Public address',!!row);
  // Load a different map from the picker before leaving the first one.
  await read(`mmm.cab.ui.open();cabArea.value='glencoe';cabArea.dispatchEvent(new Event('change'))`);
  await wait(asyncState => asyncState.area === 'judique');
  assert.ok(await read(`(async()=>{const c=mmm.cab;await c.load('glencoe');await new Promise(r=>setTimeout(r,50));
    const ok=cabPick.innerText.includes('Rear Intervale Road');c.ui.close();return ok;})()`));
  const plan = await read(`(async()=>{const c=mmm.cab,m=await c.load('glencoe'),[e,n]=m.village;
    const [roadId,east,north,fe,fn]=${JSON.stringify(point)}??[24,620965,5087677.4,620965,5087677.4];
    const civic={area:'glencoe',street:'Rear Intervale Road',roadId,east,north,x:east-e,z:n-north,frontX:fe-e,frontZ:n-fn};
    const f=Math.min(1,3/(Math.hypot(east-fe,north-fn)||1));
    const target={area:'glencoe',label:'Road frontage',civic,east,north,x:fe-e+f*(east-fe),z:n-fn-f*(north-fn),reach:18};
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
