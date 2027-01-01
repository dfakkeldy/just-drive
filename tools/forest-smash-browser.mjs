// Real woods off Highway 19 in Mabou, real keys and touch: Smash scenery with Invincible off and on, the control, and reset.
// Use yard-shots.sh's temporary browser profile. CASES=desktop, phone or rules runs one part.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first]=process.argv.slice(2), cases=(process.env.CASES ?? 'desktop phone rules').split(/[ ,]+/);
const base=new URL(first).origin+'/?test=1&style=today&view=chase&res=1&radio=0&playerDate=2026-10-09&playerTime=16:55&traffic=0&mode=explore&at=623516.58,5102686.28,120';
const start=phone=>base+(phone?'&q=low&touch=1':'');
const page=await open(start(cases[0]!=='desktop')), {send,read}=page;
const key=(code,on)=>send('Input.dispatchKeyEvent',{type:on?'keyDown':'keyUp',code,key:code.slice(-1).toLowerCase()});
const release=()=>send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
async function middle(id) {
  const p=await read(`(()=>{const e=document.getElementById('${id}');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width};})()`);
  assert.ok(p.w>0,id+' is visible');
  return p;
}
async function tap(id,hold=false) {
  const {x,y}=await middle(id);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]});
  if(!hold)await release();
}
async function click(id) {
  const {x,y}=await middle(id);
  for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
}
async function until(test,limit=12000) {
  const begin=Date.now();
  while(Date.now()-begin<limit){if(await read(test))return;await sleep(100);}
  throw Error(test+' timed out. '+page.errors.join(' | '));
}
const state=()=>read(`(()=>{const v=mmm.vehicle,d=v.crashDrive,b=document.getElementById('invincible');return {x:v.x,z:v.z,kmh:v.speed*3.6,smash:!!d,
  on:!!d?.invincible,trees:d?.smashed??0,damage:d?.damage??0,checked:b.checked,disabled:b.disabled,note:document.getElementById('invincibleHelp').textContent,
  hud:document.getElementById('crashStatus').hidden?'':document.getElementById('crashStatus').innerText,saved:localStorage.getItem('mmm.invincible'),
  gl:mmm.renderer.getContext().getError()};})()`);
// Drop the last page's land before the next load, so a long run stays inside a small memory budget.
const load=async url=>{await send('Page.navigate',{url:'about:blank'});await sleep(300);await send('HeapProfiler.collectGarbage');await page.navigate(url);};
const far=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
try {
  for(const name of cases.filter(c=>c!=='rules')) {
    const phone=name==='phone', press=phone?tap:click;
    if(phone) {
      await send('Emulation.setDeviceMetricsOverride',{mobile:true,width:390,height:844,deviceScaleFactor:1});
      await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    }
    await read('localStorage.clear()');
    await load(start(phone));
    const go=on=>phone?(on?tap('tcGo',true):release()):key('KeyW',on);
    const reset=async()=>{if(phone)await tap('tcReset');else {await key('KeyR',true);await key('KeyR',false);}};
    // A standing start at the road's edge, then twelve seconds on the pedal.
    const drive=async()=>{
      await load(start(phone));await sleep(800);
      const from=await state();
      await go(true);await sleep(12000);
      const to=await state();
      await page.shot(`${out}/${name}-${to.on?'invincible':'ordinary'}.png`);
      await go(false);
      const run={metres:Math.round(far(from,to)),kmh:Math.round(to.kmh),trees:to.trees,damage:+to.damage.toFixed(3),hud:to.hud.replace(/\n/g,' / ')};
      console.log(name,to.on?'Invincible':'ordinary',run);
      assert.ok(run.metres>80 && run.trees>=3 && to.gl===0,'keeps going through the trees');
      return {...to,...run};
    };
    const first=await state();
    assert.ok(first.smash && !first.on && !first.checked && !first.disabled && first.saved===null,'Invincible starts off');
    const ordinary=await drive();
    assert.ok(ordinary.damage>0 && !/INVINCIBLE/.test(ordinary.hud),'ordinary smashing wears the car');
    // The control sits right under Smash scenery. Switching it on mends nothing.
    await press('gear');await sleep(350);
    assert.ok(await read(`(()=>{const a=document.getElementById('smashScenery').getBoundingClientRect(),b=document.getElementById('invincible').getBoundingClientRect();return b.top>a.top && b.top-a.top<150;})()`),'beside Smash scenery');
    await press('invincible');
    let now=await state();
    await page.shot(`${out}/${name}-settings.png`);
    assert.ok(now.on && now.saved==='1' && now.damage>0,'on, with the old damage kept: '+JSON.stringify(now));
    await press('smashScenery');now=await state();
    assert.ok(!now.smash && !now.on && now.disabled && /Turn on Smash scenery/.test(now.note),'it needs Smash scenery');
    await press('smashScenery');now=await state();
    assert.ok(now.smash && now.on && !now.disabled);
    // The choice outlives a page load, as on a map or ride change.
    const shielded=await drive();
    assert.ok(shielded.on && shielded.damage===0 && /INVINCIBLE/.test(shielded.hud),'no damage, and the state is on the screen');
    const fallen='[...mmm.vehicle.crashDrive.roadside.broken].length';
    assert.ok(await read(fallen)>=3);
    await reset();await until(`mmm.vehicle.crashDrive.smashed===0 && ${fallen}===0`);
    assert.ok((await state()).on,'reset keeps the choice');
    await press('gear');await sleep(350);await press('invincible');now=await state();
    assert.ok(!now.on && now.saved==='0' && !/INVINCIBLE/.test(now.hud),'off again');
  }
  if(cases.includes('rules')) {
    await send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await send('Emulation.clearDeviceMetricsOverride');
    await read('localStorage.clear()');
    // A mail shift: no new repairs while Invincible, but a flattened stop is still a complaint.
    await load(start(true).replace('mode=explore','mode=mail')+'&invincible=1');
    await key('KeyW',true);await sleep(250);await key('KeyW',false);
    await until('mmm.vehicle.damageActive');
    const shift=await read(`(()=>{
      const m=mmm,v=m.vehicle,s=m.shift,p=m.props,owed=()=>s.damage.total;
      const i=p.mail.findIndex((b,i)=>s.remaining[i]>0 && !b.motion.down && !p.retiredMail.has(i)),b=p.mail[i],r={on:v.crashDrive.invincible};
      p.hitCar(b.x,b.z,0,0,-19,b.x,b.z,v.spec);
      v.onSolidImpact(15);s.damage.hit('landing',9);r.spared=owed();
      r.complaint=s.complaints.all.some(c=>c.stopDestroyed && c.target===i);
      document.getElementById('invincible').click();
      v.onSolidImpact(15);r.owed=owed();
      document.getElementById('invincible').click();
      v.onSolidImpact(15);s.damage.hit('landing',9);r.after=owed();
      return r;
    })()`);
    console.log('Mail shift',shift);
    assert.ok(shift.on && shift.spared===0 && shift.complaint && shift.owed>0 && shift.after===shift.owed,'the bill follows the switch, the complaint does not');
    // The timed sprint never takes it, even from a link.
    await load(base.replace(/&at=[^&]*/,'')+'&q=low&astra=highway19&vehicle=car&race=1&invincible=1');
    const sprint=await state();
    assert.ok(await read('!!mmm.sprint19') && sprint.smash && !sprint.on && sprint.disabled && /timed sprint/.test(sprint.note),'no Invincible in the sprint');
  }
  assert.deepEqual(page.errors,[]);
  console.log('PASS forest runs, damage, Invincible control, saved choice and reset: '+cases.join(' and '));
} finally {await page.close();}
