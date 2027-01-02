// Real woods off Highway 19 in Mabou, real keys and touch: Smash scenery with Invincible off and on, the control, and reset.
// Use yard-shots.sh's temporary browser profile. CASES=desktop, phone, looks, rules, impacts or cab runs one part.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first]=process.argv.slice(2), cases=(process.env.CASES ?? 'desktop phone looks rules impacts').split(/[ ,]+/);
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
  flames:mmm.scene.getObjectByName('Invincible flames').visible,
  gl:mmm.renderer.getContext().getError()};})()`);
// The Invincible card keeps to a top corner: right on a desktop, left on a touch screen.
const cornered=phone=>read(`(()=>{const r=document.getElementById('crashStatus').getBoundingClientRect();
  return r.width>0 && r.top<innerHeight*.2 && (${phone} ? r.right<innerWidth*.6 && r.top<70 : r.right>innerWidth-30 && r.left>innerWidth*.6);})()`);
// Drop the last page's land before the next load, so a long run stays inside a small memory budget.
const load=async url=>{await send('Page.navigate',{url:'about:blank'});await sleep(300);await send('HeapProfiler.collectGarbage');await page.navigate(url);};
const far=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
try {
  for(const name of cases.filter(c=>c==='desktop'||c==='phone')) {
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
      await read(`window.framesLog=[];window.lastDraw=0;requestAnimationFrame(function sample(t){
        if(lastDraw)framesLog.push(t-lastDraw);lastDraw=t;requestAnimationFrame(sample);
      });true`);
      await go(true);await sleep(12000);
      const timing=await read(`(()=>{const f=framesLog.slice(2).sort((a,b)=>a-b);
        return {frames:f.length,medianMs:f[Math.floor(f.length*.5)],p95Ms:f[Math.floor(f.length*.95)]};})()`);
      const to=await state();
      await page.shot(`${out}/${name}-${to.on?'invincible':'ordinary'}.png`);
      await go(false);
      const run={...timing,metres:Math.round(far(from,to)),kmh:Math.round(to.kmh),trees:to.trees,damage:+to.damage.toFixed(3),hud:to.hud.replace(/\n/g,' / ')};
      console.log(name,to.on?'Invincible':'ordinary',run);
      assert.ok(run.metres>80 && run.trees>=3 && to.gl===0,'keeps going through the trees');
      return {...to,...run};
    };
    const first=await state();
    assert.ok(first.smash && !first.on && !first.checked && !first.disabled && first.saved===null,'Invincible starts off');
    const ordinary=await drive();
    assert.ok(ordinary.damage>0 && !ordinary.flames && !/INVINCIBLE/.test(ordinary.hud),'ordinary smashing wears the car');
    // The control sits right under Smash scenery. Switching it on mends nothing.
    await press('gear');await sleep(350);
    assert.ok(await read(`(()=>{const a=document.getElementById('smashScenery').getBoundingClientRect(),b=document.getElementById('invincible').getBoundingClientRect();return b.top>a.top && b.top-a.top<150;})()`),'beside Smash scenery');
    await press('invincible');
    let now=await state();
    await page.shot(`${out}/${name}-settings.png`);
    assert.ok(now.on && now.saved==='1' && now.damage>0,'on, with the old damage kept: '+JSON.stringify(now));
    const worn=now.damage;
    await press('invincible');now=await state();
    assert.equal(now.damage,worn,'the old damage remains');
    await press('smashScenery');now=await state();
    assert.ok(!now.smash && !now.disabled);
    await press('invincible');now=await state();
    assert.ok(now.smash && now.on && !now.disabled && await read("localStorage.getItem('mmm.smash')==='0'"));
    // The choice outlives a page load, as on a map or ride change.
    const shielded=await drive();
    assert.ok(shielded.on && shielded.damage===0 && /INVINCIBLE/.test(shielded.hud),'no damage, and the state is on the screen');
    assert.ok(shielded.flames,'the Invincible car burns');
    assert.ok(await cornered(phone),'the Invincible card is in a corner');
    const fallen='[...mmm.vehicle.crashDrive.roadside.broken].length';
    assert.ok(await read(fallen)>=3);
    await reset();await until(`mmm.vehicle.crashDrive.smashed===0 && ${fallen}===0`);
    assert.ok((await state()).on,'reset keeps the choice');
    await press('gear');await sleep(350);await press('invincible');now=await state();
    assert.ok(!now.smash && !now.on && !now.flames && now.saved==='0' && !/INVINCIBLE/.test(now.hud),'off restores Smash off');
  }
  if(cases.includes('looks')) {
    await send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await send('Emulation.clearDeviceMetricsOverride');
    await read('localStorage.clear()');
    const road=base.replace(/&at=[^&]*/,'')+'&q=low';
    const press=async code=>{await key(code,true);await sleep(60);await key(code,false);await sleep(300);};
    const fire="mmm.scene.getObjectByName('Invincible flames')", card="document.getElementById('crashStatus')";
    const lit=`${fire}.visible && ${fire}.count>0`, bare=`${card}.hidden && ${lit}`;
    await load(road);
    // Switched on behind the pause screen, the fire shows at once.
    await read("document.getElementById('pauseButton').click();true");
    await until("!document.getElementById('pauseScreen').hidden");
    await read("document.getElementById('invincible').click();true");
    await until(bare);
    await read("document.getElementById('resumeGame').click();true");
    await until(`!${card}.hidden && ${lit}`);
    const full=await read(`${fire}.count`);
    await press('KeyV');await until(`${lit} && ${fire}.count<${full}`);
    await press('KeyV');await until(`${fire}.count===${full}`);
    await press('KeyF');await until(`mmm.drone.active && ${bare}`);
    await key('KeyS',true);await sleep(1500);await key('KeyS',false);await page.shot(`${out}/looks-drone.png`);
    assert.ok(await read(bare),'the fire burns on under the drone');
    await press('KeyF');await until(`!mmm.drone.active && !${card}.hidden && ${lit}`);
    // Sideways on a small phone, the card leaves the mail readout whole.
    await send('Emulation.setDeviceMetricsOverride',{mobile:true,width:667,height:375,deviceScaleFactor:1});
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await load(road.replace('mode=explore','mode=mail')+'&touch=1&invincible=1');
    await until(`!${card}.hidden && !!document.getElementById('phoneLine')`);
    await read(`(()=>{const d=mmm.vehicle.crashDrive;Object.defineProperty(d.player,'damage',{get:()=>.12});d.strikes=12;return true;})()`);
    await until(`${card}.innerText.includes('12%')`);
    await sleep(300);await page.shot(`${out}/looks-sideways.png`);
    const fit=await read(`(()=>{const c=${card}.getBoundingClientRect(),h=document.getElementById('phoneStatus'),l=document.getElementById('phoneLine'),g=document.getElementById('gear').getBoundingClientRect();
      return {home:${card}.parentElement.id,cut:l.scrollWidth>l.clientWidth+1,spill:h.scrollHeight>h.clientHeight+1,clear:c.right<=g.left && c.width>=80,text:l.innerText};})()`);
    console.log('Sideways card',fit);
    assert.ok(fit.home==='phoneStatus' && !fit.cut && !fit.spill && fit.clear,JSON.stringify(fit));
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
  if(cases.includes('impacts')) {
    await read('localStorage.clear()');
    await load(base.replace(/&at=[^&]*/,'').replace('traffic=0','traffic=1&trafficCheck=1')+'&q=low&at=624625.04,5103431.08,327');
    await read("document.getElementById('smashScenery').click();document.getElementById('invincible').click();true");
    assert.ok((await state()).on && await read("localStorage.getItem('mmm.smash')==='0'"));
    await read('requestAnimationFrame=()=>0;true'); await sleep(180);
    const report=await read(`(async()=>{
      const m=mmm,d=m.vehicle.crashDrive,v=d.vehicle,r=d.roadside,t=m.terrain,fx=d.effects;
      const events=[], types=[],origin={x:v.x,y:v.y,z:v.z,heading:v.heading};
      d.onDestruction=e=>events.push(e);
      const distance=p=>Math.hypot(p.x-origin.x,p.z-origin.z);
      const closest=a=>a.filter(o=>t.heightAt(o.x,o.z)!==null).sort((a,b)=>distance(a)-distance(b))[0];
      const nose=Math.max(...v.spec.envelope.circles)+v.spec.envelope.radius;
      function aim(s,heading=s.heading) {
        const dx=Math.sin(heading),dz=-Math.cos(heading),speed=200/3.6;
        Object.assign(v,{x:s.x-dx*(s.half+nose-.08),z:s.z-dz*(s.half+nose-.08),y:t.heightAt(s.x,s.z),
          heading,speed,vx:speed*dx,vz:speed*dz});
      }
      function draw(){
        d.draw(true);m.renderer.render(m.scene,m.camera);
        if(d.damage || m.renderer.getContext().getError())throw Error('damage or GL error');
      }
      function check(type) {
        draw();
        if(events.filter(e=>e.type===type).length!==1 || !fx.bursts.some(b=>b.type===type) || !fx.mesh.count)
          throw Error(type+' '+JSON.stringify(events));
        types.push(type);events.length=0;d.reset();
      }
      for(const kind of ['sign','pole','cabinet']){
        const s=closest([...r.cells.values()].flat().filter(o=>o.kind===kind));
        aim(s);r.step(1/120,v);r.step(1/120,v);check(kind);
      }
      const b=closest(m.props.mail.filter((b,i)=>!m.props.retiredMail.has(i)));
      m.props.hitCar(b.x,b.z,0,0,-20,b.x,b.z,v.spec);check('mailbox');
      const house=closest([...d.sites.houses.keys()].filter(s=>d.sites.houses.get(s).target));
      const h=house.heading,c=Math.cos(h),s=Math.sin(h),offset=house.halfWidth+nose-.12;
      Object.assign(v,{x:house.x+c*offset,z:house.z+s*offset,y:t.heightAt(house.x,house.z),heading:h-Math.PI/2,vx:-25*c,vz:-25*s,speed:25});
      d.sites.resolve(v,house);d.sites.resolve(v,house);check('building');
      const {Destructible}=await import('/src/areas/destructible.ts');
      for(const kind of ['fence','hydrant']){
        const solid={...origin,half:.15,halfWidth:.3},target=new Destructible(kind).bind([solid]);
        aim(solid);d.displace(v,solid);d.displace(v,solid);
        if(!target.down)throw Error(kind);
        if(kind==='hydrant')fx.step(.91);
        check(kind);
      }
      const paths=[];
      function spin(type) {
        const f=fx.spins[0],node=f.car.node;
        const path=[];
        for(let tick=0;tick<=72;tick++){
          if(tick)fx.step(1/120);
          if(tick%24===0){
            draw();
            path.push([tick,...node.position.toArray(),node.rotation.y,fx.mesh.count]);
          }
        }
        if(fx.spins.length || node.parent || path[2][5] || !path[3][5] ||
          Math.abs(path[2][4]-path[0][4])<1 || Math.hypot(path[3][1]-path[0][1],path[3][3]-path[0][3])<10)throw Error(JSON.stringify(path));
        paths.push([type,path]);check(type);
      }
      const lot=closest(m.lotProps.items.filter(i=>i.solid && ['car','suv','pickup'].includes(i.prop.kind)).map(i=>i.solid));
      aim(lot);m.lotProps.resolveSolids(v);m.lotProps.resolveSolids(v);spin('parked');
      const traffic=m.ambientTraffic,car=traffic.cars[0];
      for(const o of traffic.cars)o.active=o.mesh.visible=false;
      car.active=car.mesh.visible=true;car.speed=9;car.y=origin.y;
      Object.assign(car.solid,origin);aim(car.solid);
      traffic.resolve(v);traffic.resolve(v);spin('traffic');
      for(let i=0;i<300;i++)d.yardImpact(origin.x,origin.z,24,'hydrant');
      draw();const peak=fx.mesh.count;
      d.reset();draw();
      return {types,paths,peak,reset:fx.mesh.count,damage:d.damage};
    })()`);
    console.log('Impacts',JSON.stringify(report));
    assert.ok(report.peak===120 && report.reset===0 && report.damage===0);
    await load(base.replace(/&at=[^&]*/,'')+'&area=judique&q=low');
    assert.ok((await state()).on && await read('mmm.vehicle.crashDrive.effects.mesh.count===0'));
    await read("document.getElementById('invincible').click();true");
    assert.ok(!(await state()).smash,'another map keeps the underlying preference');
  }
  if(cases.includes('cab')) {
    await load(new URL(first).origin+'/?area=pointtupper&mode=explore&test=1&mp=0&radio=0&q=low&vehicle=cab&aiDriverCheck=1&trafficCheck=1&smash=0&invincible=1&at=626500,5054410,148');
    await read('requestAnimationFrame=()=>0;true');await sleep(180);
    const run=await read(`(async()=>{
      const {sampleEdge}=await import('/src/tour-rules.ts'),{GARAGE}=await import('/src/garage.ts');
      const {cab,aiDriver:ai,ambientTraffic:traffic}=mmm,d=mmm.vehicle.crashDrive,v=d.vehicle;
      const edge=cab.network.graph.edges.find(e=>e.roadName==='Reeves Street' && Math.abs(e.length-543)<1 && e.startHeading>2.5);
      const at=m=>sampleEdge(edge,m,edge.throughLane(m),{});
      const p=at(12),q=at(edge.length-15),own={throttle:0,steer:0,handbrake:false};
      ai.hide();ai.mount(GARAGE.find(e=>e.id==='truck'));
      for(const c of traffic.cars)c.active=c.mesh.visible=false;
      if(!v.place(p.x,p.z,p.heading))throw Error('Reeves start');
      cab.input(0,own);
      if(!cab.driver.request(v,{...q,side:'same'},'Reeves',true).ok)throw Error('Reeves route');
      const samples=[],events=[],step=v.guidedStep.bind(v);
      d.onDestruction=e=>events.push(e.type);
      v.guidedStep=(...args)=>{
        const {x,y,z}=v,result=step(...args);
        samples.push(432*Math.hypot(v.x-x,v.y-y,v.z-z));
        return result;
      };
      const trace=[];
      for(let frame=0;frame<14;frame++){
        const input=cab.input(.1,own);
        // A pickup enters after this frame's avoidance decision.
        if(frame===3){
          const target=at(12+3*200/36+6),truck=ai.vehicle;
          if(!truck.place(target.x,target.z,target.heading))throw Error('pickup placement');
          truck.speed=8;truck.vx=Math.sin(target.heading)*8;truck.vz=-Math.cos(target.heading)*8;
          ai.show();
        }
        mmm.driveVehicle(.1,input);d.draw(true);
        const f=d.effects.spins[0],node=f?.car.node,b=d.effects.bursts.find(b=>b.type==='traffic');
        trace.push([frame,v.x,v.z,node?.position.x,node?.position.z,node?.rotation.y,b?.x,b?.z]);
      }
      return {trace,events,ticks:samples.length,min:Math.min(...samples),max:Math.max(...samples),
        damage:d.damage,clear:!ai.active && !ai.group.visible && !ai.onRoad.length && !d.effects.spins.length};
    })()`);
    console.log('Crazy Cab contact at 10 fps',JSON.stringify(run));
    const spin=run.trace.filter(row=>row[3]!=null),blast=run.trace.find(row=>row[6]!=null);
    assert.ok(run.clear && run.damage===0 && run.events.filter(e=>e==='traffic').length===1);
    assert.ok(run.ticks>=160 && run.min>199.9999 && run.max<200.0001);
    assert.ok(spin.length>=4 && blast && blast[0]>spin.at(-1)[0] && Math.abs(spin[0][5]-spin.at(-1)[5])>2);
  }
  assert.deepEqual(page.errors,[]);
  console.log('PASS forest runs, damage, Invincible control, saved choice and reset: '+cases.join(' and '));
} finally {await page.close();}
