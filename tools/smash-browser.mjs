// Use yard-shots.sh's temporary browser profile. A real shift writes a career.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first]=process.argv.slice(2);
const base=new URL(first).origin+'/?test=1&style=today&view=chase&res=1&radio=0&playerDate=2026-10-09&playerTime=16:55&traffic=0';
const start=base+'&at=624625.04,5103431.08,327';
const page=await open(start+'&mode=mail');
const {send,read}=page;
const key=(code,on)=>send('Input.dispatchKeyEvent',{type:on?'keyDown':'keyUp',code,key:code.slice(-1).toLowerCase()});
async function tap(id,hold=false) {
  const p=await read(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width};})()`);
  assert.ok(p.w>0,id+' is visible');
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:p.x,y:p.y}]});
  if(!hold)await release();
}
const release=()=>send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
async function until(test,limit=12000) {
  const start=Date.now();
  while(Date.now()-start<limit){if(await read(test))return;await sleep(100);}
  throw Error(test+' timed out. '+page.errors.join(' | '));
}
try {
  assert.ok(await read('mmm.gameMode==="mail" && mmm.vehicle.car.root.name!=="Mabou GT" && !!mmm.vehicle.crashDrive && document.getElementById("smashScenery").checked'));
  // Hold the real pedal from rest. The stock car clears the whole building.
  await key('KeyW',true);
  await until('mmm.vehicle.crashDrive.sites.count===1');
  await page.shot(out+'/mail-in.png');
  await until(`(()=>{
    const d=mmm.vehicle.crashDrive,g=d.sites,p=g.batch.mesh.geometry.attributes.position.array;
    const gone=[...g.houses.values()].filter(h=>h.target?.down);
    return gone.length && gone.every(({range:{first,end}})=>
      p.subarray(first*3,end*3).every((x,i)=>x===p[first*3+i%3]));
  })()`);
  await key('KeyW',false);
  await sleep(250);
  const breach=await read(`(()=>{
    const v=mmm.vehicle,d=v.crashDrive,shift=mmm.shift;
    let bad=0,points=0;
    v.car.body.traverse(g=>{
      if(!g.isMesh)return;
      const n=g.geometry.attributes.normal;
      for(let i=0;i<n.count;i++){
        const len=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));
        if(!(len>.5 && len<1.5))bad++;
        points++;
      }
    });
    return {wear:d.damage,calls:shift.complaints.all.filter(c=>c.buildingBreach).length,points,bad,
      notice:document.getElementById('crashStatus').innerText,repair:shift.damage.total};
  })()`);
  console.log('Mail',breach);
  assert.ok(breach.wear>0 && breach.calls===1 && breach.points>500 && !breach.bad && breach.repair>0);
  assert.match(breach.notice,/One-day suspension/);
  await page.shot(out+'/mail-out.png');
  await key('KeyR',true);await key('KeyR',false);
  await until('!mmm.vehicle.crashDrive.damage && !mmm.vehicle.crashDrive.sites.count');
  // A collision with a due box must still allow a drop at the foot of the post.
  const fallen=await read(`(()=>{
    const s=mmm.shift,p=s.props,v=mmm.vehicle;
    const i=p.mail.findIndex((o,i)=>s.remaining[i] && !o.motion.down && !s.today.stuffed[i] && !p.retiredMail.has(i));
    const box=p.mail[i],{x,z}=box;
    const before=s.remaining[i], first=s.done;
    p.hitCar(x,z,0,0,-19,x,z,v.spec);
    document.getElementById('smashScenery').click();
    const contact=s.mail.contact(i);
    let served=0;
    for(let j=0;j<before;j++)if(s.mail.receive({originX:x-4,originZ:z,originSpeed:10,kind:0},i))served++;
    return {before,contact,down:box.motion.down,served,complete:s.done===first+1,box:box.served,
      stop:s.complaints.all.filter(c=>c.stopDestroyed && c.target===i).length};
  })()`);
  console.log('Fallen stop',fallen);
  assert.ok(fallen.down && fallen.contact==='ground' && fallen.before>0 && fallen.served===fallen.before && fallen.box && fallen.complete && fallen.stop===1);
  const report=await read(`(()=>{
    const s=mmm.shift;
    const day=s.career.day;
    s.end();
    return {off:!mmm.vehicle.crashDrive && localStorage.getItem('mmm.smash')==='0',
      calls:s.complaints.all.filter(c=>c.buildingBreach).length,repair:s.damage.total,
      day, next:s.next.day,double:s.next.double,suspended:s.next.suspended,
      verdict:document.getElementById('reportVerdict').textContent,
      message:document.getElementById('reportConsequence').textContent};
  })()`);
  console.log('Report',report);
  assert.ok(report.off && report.calls===1 && report.repair>=breach.repair && report.next===report.day+2 && report.double && report.suspended);
  assert.match(report.verdict,/One-day suspension/);assert.match(report.message,/\$0/);
  await page.shot(out+'/report.png');
  // With the overlay off, normal mail and Get Fired keep their everyday
  // scoring for a knocked-down box and a fence. No new suspension is filed.
  for(const mode of ['mail','fired']) {
    await page.navigate(start+'&mode='+mode+'&day=1');
    await key('KeyW',true);await sleep(250);await key('KeyW',false);
    await until('mmm.yardProps.active.length>0 && mmm.vehicle.damageActive');
    const ordinary=await read(`(()=>{
      const m=mmm,v=m.vehicle,s=m.shift,p=m.props,y=m.yardProps;
      const i=p.mail.findIndex((b,i)=>s.remaining[i]>0 && !s.today.stuffed[i] && !b.motion.down && !p.retiredMail.has(i));
      const b=p.mail[i],n=s.score.reported;
      p.hitCar(b.x,b.z,0,0,-19,b.x,b.z,v.spec);
      const l=y.active.find(l=>!l.broken && l.y!==null);
      const car={spec:v.spec,x:l.p.x,z:l.p.z,y:l.y,heading:0,vx:0,vz:-19,speed:19};
      y.step(1/120,car,true);
      return {off:!v.crashDrive,down:b.motion.down,contact:s.mail.contact(i),broken:l.broken,points:s.score.reported-n,
        call:s.complaints.all.some(c=>c.kind==='boxDown' && c.target===i && !c.stopDestroyed),
        serious:s.complaints.all.some(c=>c.buildingBreach || c.stopDestroyed)};
    })()`);
    console.log('Original rules',mode,ordinary);
    assert.ok(ordinary.off && ordinary.down && ordinary.contact==='skip' && ordinary.broken && ordinary.points>=2 && ordinary.call && !ordinary.serious);
  }
  await page.navigate(start+'&mode=explore');
  assert.ok(await read('!mmm.vehicle.crashDrive && !document.getElementById("smashScenery").checked'),'saved preference is shared');
  await key('KeyW',true);await sleep(6200);await key('KeyW',false);
  const off=await read(`(()=>{
    const m=mmm,v=m.vehicle,p=m.props,b=p.activeMail.find(q=>!q.motion.down);
    p.hitCar(b.x,b.z,0,0,-22,b.x,b.z,v.spec);
    return {speed:v.speed,down:b.motion.down,visible:m.yardProps.group.visible,mesh:!!m.scene.getObjectByName('Breached house')};
  })()`);
  console.log('Off',off);
  assert.ok(Math.abs(off.speed)<.1 && off.down && !off.visible && !off.mesh);
  await read('document.getElementById("smashScenery").click()');
  await until('!!mmm.vehicle.crashDrive && localStorage.getItem("mmm.smash")==="1"');
  // Use real loaded trees, utility poles, cabinets and parked models.
  const scenery=await read(`(()=>{
    // The dev-only vehicle proxy marks teleports. The contact gate takes the
    // real driven body so probes and fleet placement checks never cause damage.
    const m=mmm,d=m.vehicle.crashDrive,v=d.vehicle,r=d.roadside,t=m.terrain;
    const events=[];
    d.onDestruction=e=>events.push(e);
    const reported=kind=>events.filter(e=>e.type===kind && e.impact>0 && [e.x,e.y,e.z].every(Number.isFinite)).length===1;
    const home={x:v.x,z:v.z};
    const distance=p=>Math.hypot(p.x-home.x,p.z-home.z);
    const nose=Math.max(...v.spec.envelope.circles)+v.spec.envelope.radius;
    const aim=s=>{
      const h=s.heading,dx=Math.sin(h),dz=-Math.cos(h);
      Object.assign(v,{x:s.x-dx*(s.half+nose-.08),z:s.z-dz*(s.half+nose-.08),y:t.heightAt(s.x,s.z),
        heading:h,speed:25,vx:25*dx,vz:25*dz});
    };
    const park=m.lotProps.items.filter(i=>i.solid && ["car","suv","pickup"].includes(i.prop.kind)).sort((a,b)=>distance(a)-distance(b))[0];
    aim(park.solid);m.lotProps.resolveSolids(v);d.step(1/120);d.draw(true);
    const car=reported("parked") && d.parked.count===1 && park.away && d.damage>0 && !!m.scene.getObjectByName('Struck parked vehicle');
    d.reset();
    const restore=!park.away && !m.scene.getObjectByName('Struck parked vehicle');
    let closest=Infinity,tree;
    for(const tile of r.trees.contactTiles.values())if(tile!=='loading')for(const b of tile.batches){
      const a=b.matrices;
      for(let j=0;j<a.length;j+=16){
        const p={x:a[j+12],z:a[j+14]}, dist=distance(p);
        if(dist<closest && a[j+5]>2){
          closest=dist;
          tree={...p,a,j,height:a[j+5]};
        }
      }
    }
    const result={car,restore};
    for(const kind of ['pole','cabinet','tree','sign']){
      events.length=0;
      const target=kind==='tree'?tree:[...r.cells.values()].flat().filter(o=>o.kind===kind).sort((a,b)=>distance(a)-distance(b))[0];
      r.gather(target.x,target.z);
      const item=r.near.find(o=>o.kind===kind && o.x===target.x && o.z===target.z);
      let positions,standing;
      if(kind==='sign'){
        m.roadSigns.update(target);
        const cell=m.roadSigns.cells.find(c=>c.mesh && c.records.some(rec=>rec.sign.x===target.x && rec.sign.z===target.z));
        positions=cell.mesh.geometry.attributes.position.array;
        standing=positions.slice();
      }
      aim(item);d.step(1/120);
      v.vx=v.vz=v.speed=0;
      for(let i=0;i<160;i++)d.step(1/120);
      d.draw(true);
      const hit=reported(kind) && r.broken.has(item) && d.smashed>0;
      const moved=kind==='tree'?Math.abs(tree.a[tree.j+5])<tree.height*.65:
        kind==='sign'?positions.some((p,i)=>Math.abs(p-standing[i])>.05):m.props.fallen.size>0;
      d.reset();
      const restored=!positions || positions.every((p,i)=>Math.abs(p-standing[i])<1e-5);
      result[kind]=hit && moved && restored && !r.broken.size && !m.props.fallen.size && tree.a[tree.j+5]===tree.height;
    }
    return result;
  })()`);
  console.log('Scenery',scenery);
  assert.ok(scenery && Object.values(scenery).every(Boolean));
  // A real mail car exchanges momentum with traffic. The body repair charge
  // remains a regular shift expense and does not count as a building breach.
  await page.navigate(start.replace('traffic=0','traffic=1&trafficCheck=1')+'&mode=mail');
  await key('KeyW',true);await sleep(240);await key('KeyW',false);
  await until('mmm.vehicle.damageActive');
  const traffic=await read(`(()=>{
    const m=mmm,d=m.vehicle.crashDrive,v=d.vehicle,t=m.ambientTraffic,c=t.cars[0];
    c.active=c.mesh.visible=true;c.speed=9;
    Object.assign(c.solid,{x:v.x,z:v.z-4.25,heading:Math.PI});
    c.mesh.position.set(c.solid.x,v.y,c.solid.z);
    c.mesh.rotation.y=-Math.PI/2;
    v.heading=0;v.vz=-26;v.vx=0;v.speed=26;
    const original=c.mesh.geometry;
    t.resolve(v);
    for(let i=0;i<30;i++){d.move(c,1/120);d.step(1/120);}
    d.draw(true);
    const result={bent:original!==c.mesh.geometry,traffic:d.damagedTraffic,wear:d.damage,
      repair:m.shift.damage.total,breach:m.shift.complaints.all.some(c=>c.buildingBreach)};
    d.reset();
    return {...result,restored:c.mesh.geometry===original};
  })()`);
  console.log('Traffic on shift',traffic);
  assert.ok(traffic.bent && traffic.traffic===1 && traffic.wear>0 && traffic.repair>0 && !traffic.breach && traffic.restored);
  await send('Emulation.setDeviceMetricsOverride',{mobile:true,width:390,height:844,deviceScaleFactor:1});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await page.navigate(start+'&mode=explore&q=low&touch=1');
  const us=await read(`(()=>{
    const m=mmm,d=m.vehicle.crashDrive,v=d.vehicle,g=d.sites.grid;
    const target=[...d.sites.houses.keys()].find(x=>x.halfWidth>=3 && x.half>=5);
    v.y=d.sites.houses.get(target).range.base;
    const start=performance.now();
    for(let i=0;i<12000;i++){
      const x=target.halfWidth+v.spec.halfWidth+((i&31)-4)*.15;
      v.x=target.x+Math.cos(target.heading)*x; v.z=target.z+Math.sin(target.heading)*x;
      v.heading=target.heading;v.vx=v.vz=v.speed=0;
      g.resolveSolids(v);
    }
    return (performance.now()-start)*1000/12000;
  })()`);
  console.log('Phone LOW default building contact, microseconds per step',us);
  assert.ok(Number.isFinite(us) && us>=0);
  await page.navigate(start+'&mode=explore&q=low&touch=1');
  await tap('tcGo',true);
  await until('mmm.vehicle.crashDrive.sites.count===1');
  await release();
  await page.shot(out+'/phone-hit.png');
  await read(`(()=>{
    const v=mmm.vehicle,d=v.crashDrive,dx=Math.sin(v.heading),dz=-Math.cos(v.heading);
    for(let i=0;i<6;i++)d.hit({x:v.x+dx*2,z:v.z+dz*2,nx:-dx,nz:-dz},18,false);
    v.speed=v.vx=v.vz=0;
  })()`);
  await until('mmm.vehicle.crashDrive.wrecked && document.getElementById("crashStatus").innerText.includes("Reset to repair")');
  await tap('tcGo',true);await sleep(1500);await release();
  const wreck=await read(`({speed:mmm.vehicle.speed,wear:mmm.vehicle.crashDrive.damage,text:document.getElementById('crashStatus').innerText,gl:mmm.renderer.getContext().getError()})`);
  console.log('Wreck',wreck);
  assert.ok(wreck.wear===1 && Math.abs(wreck.speed)<.5 && wreck.text.includes('100%') && wreck.gl===0);
  await page.shot(out+'/phone-wreck.png');
  await tap('tcReset');
  await until('!mmm.vehicle.crashDrive.damage && !mmm.vehicle.crashDrive.sites.count');
  await tap('tcGo',true);await sleep(1000);await release();
  assert.ok(await read('mmm.vehicle.speed>1'),'repaired phone car drives again');
  await tap('gear');await sleep(350);
  await page.shot(out+'/phone-settings.png');
  await tap('smashScenery');await until('!mmm.vehicle.crashDrive');
  await tap('smashScenery');await until('!!mmm.vehicle.crashDrive');
  assert.deepEqual(page.errors,[]);
  console.log('PASS mail, suspension, ground drops, off switch, real scenery, touch wreck and repair');
} finally {await page.close()}
