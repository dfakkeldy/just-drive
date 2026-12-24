// The same car and the same damage behaviour in every modern area.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first] = process.argv.slice(2);
const host = new URL(first).origin;
const base = host + '/?mode=explore&style=today&crash=1&view=chase&test=1&radio=0&res=1&playerDate=2026-10-09&playerTime=16:55';
const house = base + '&at=624605.1,5103449.1,327';
const page = await open(house);
const { read, send } = page;
try {
  for (const low of [false, true]) {
    if (low) {
      await send('Emulation.setDeviceMetricsOverride', {mobile:true,width:844,height:390,deviceScaleFactor:1});
      await send('Emulation.setTouchEmulationEnabled',{enabled:true});
      await page.navigate(house.replace('style=today','style=poster')+'&q=low');
    }
    assert.equal(await read('mmm.low'),low);
    const tag = low ? 'phone' : 'desktop';
    // Use the existing house 1644 control in building-solids-browser. Hit its
    // long wall beside the porch, then try the very same route again.
    const result=await read(`(()=>{
      const m=mmm,v=m.vehicle,t=m.terrain,d=v.crashDrive,g=d.sites,[e,n]=t.manifest.village;
      const target=[...g.houses.keys()].find(s=>Math.hypot(e+s.x-624597.1,n-s.z-5103467.8)<1);
      const b=g.houses.get(target), {x,z,heading:h,halfWidth:w}=target;
      const ax=Math.sin(h), az=-Math.cos(h), nx=-az,nz=ax;
      const a=x+3.5*ax, c=z+3.5*az;
      const p=g.batch.mesh.geometry.getAttribute('position');
      const saved=p.array.slice(b.range.first*3,b.range.end*3);
      const intact=()=>saved.every((n,i)=>n===p.array[b.range.first*3+i]);
      const aim=speed=>{
        v.placeAt(a+nx*(w+8),c+nz*(w+8),h-Math.PI/2);
        v.speed=speed;v.vx=-nx*speed;v.vz=-nz*speed;
      };
      const advance=(steps,batch=1)=>{
        for(let i=0;i<steps;i+=batch)m.driveVehicle(batch/120,{throttle:0,steer:0,handbrake:false});
        d.draw(true);
        return {side:(v.x-a)*nx+(v.z-c)*nz,speed:v.speed,damage:d.damage,count:g.count,walls:b.sides?.length};
      };
      window.intact=intact;
      aim(5); const slow=advance(275);
      d.reset();aim(30); const batched=advance(108,4);
      d.reset();aim(30); const fast=advance(108), changed=!intact();
      aim(30); const repeat=advance(108);
      aim(0);advance(1);
      const mesh=m.scene.getObjectByName('Breached house');
      return {w,slow,fast,batched,repeat,changed,mesh:mesh?.material===g.batch.mesh.material &&
        ['artPart','snowHeight','closedWall'].every(k=>!g.batch.mesh.geometry.attributes[k] || !!mesh.geometry.attributes[k])};
    })()`);
    console.log(tag,result);
    assert.ok(result.slow.side>result.w && result.slow.count===0);
    assert.ok(Math.abs(result.fast.damage-result.batched.damage)<.001,'the same wall hit at 30 and 120 Hz has the same damage');
    assert.ok(result.fast.side < -result.w && result.fast.walls===6 && result.fast.damage>.1 && result.fast.count===1);
    assert.ok(result.changed && result.mesh && result.repeat.side < -result.w && result.repeat.damage===result.fast.damage);
    await sleep(450);
    await page.shot(out+'/'+tag+'-walls.png');
    await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyR',key:'r'});
    await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyR',key:'r'});
    await sleep(350);
    assert.ok(await read('intact() && !mmm.scene.getObjectByName("Breached house") && mmm.vehicle.crashDrive.damage===0'));
    const hit=await read(`(()=>{
      const m=mmm, d=m.vehicle.crashDrive, v=d.vehicle, traffic=m.ambientTraffic,c=traffic.cars[0];
      c.active=c.mesh.visible=true; c.speed=9;
      Object.assign(c.solid,{x:v.x,z:v.z-4.25,heading:Math.PI});
      c.mesh.position.set(c.solid.x,v.y,c.solid.z);c.mesh.rotation.y=-Math.PI/2;
      v.heading=0; v.vz=-26;v.vx=0;v.speed=26;
      const gt=v.car.body.children.find(m=>m.isMesh && m.geometry.attributes.position.count>200);
      const shell=gt.geometry, paint=c.mesh.geometry;
      traffic.resolve(v);
      for(let i=0;i<60;i++){d.move(c,1/120);d.step(1/120);}
      d.draw(true);
      const bent=(orig,mesh)=>orig.getAttribute('position').array.some((x,i)=>Math.abs(x-mesh.geometry.getAttribute('position').array[i])>.04);
      const result={player:bent(shell,gt),other:bent(paint,c.mesh),wear:d.damage,traffic:d.damagedTraffic,speed:v.vz};
      // Simulate a placement guard rejecting the start. R must already have restored everything.
      window.cleanBeforePlacement=false;
      v.restart=()=>{window.cleanBeforePlacement=d.damage===0 && d.damagedTraffic===0 && gt.geometry===shell && c.mesh.geometry===paint; return false;};
      return {...result,gl:m.renderer.getContext().getError()};
    })()`);
    console.log(tag,hit);
    assert.ok(hit.player && hit.other && hit.wear>0 && hit.traffic===1 && hit.speed> -20 && hit.gl===0);
    await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyR',key:'r'});
    await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyR',key:'r'});
    assert.ok(await read('cleanBeforePlacement'));
  }
  const areas=await read('(async()=>{const {AREAS}=await import("/src/area.ts");return AREAS.map(a=>a.id).filter(id=>id!=="fixture"&&id!=="mabou")})()');
  for(const area of areas) {
    const seat=area==='pointtupper';
    await page.navigate((seat?base.replace('view=chase','view=seat'):base)+'&area='+area+'&q=low');
    if(seat)assert.ok(await read(`(()=>{
      const driver=mmm.scene.getObjectByName('Highway 19 driver');
      return driver && driver.position.distanceTo(mmm.camera.position)<.3 &&
        mmm.trees.group.children.some(m=>m.visible && m.name.startsWith('Autumn ') && m.material.map?.isCanvasTexture);
    })()`),'GT cockpit and detailed trees away from Mabou');
    const result=await read(`(()=>{const {vehicle:v,area,buildingSolids,mp}=mmm;
      return {area:area.id,model:v.car.root.name,houses:v.crashDrive?.sites?.houses.size,shared:!!buildingSolids?.contact,room:!!mp};})()`);
    console.log(result);
    if(area==='judique')assert.ok(await read('!mmm.churchParcel && !mmm.mountainHint'), 'no mission can swap the crash car');
    assert.ok(result.area===area && result.model==='Mabou GT' && result.shared && result.houses>0 && !result.room);
  }
  await page.navigate(base.replace('mode=explore','mode=mail'));
  assert.ok(await read('!!mmm.vehicle.crashDrive && mmm.vehicle.car.root.name!=="Mabou GT" && !document.getElementById("chooseCrash")'),
    'mail keeps the selected vehicle and gains the shared damage rules');
  assert.deepEqual(page.errors,[]);
} finally { await page.close(); }
