#!/usr/bin/env node
// Exercise the real car and tile streamer in both directions. Accelerated physics steps are not a frame-rate test.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first] = process.argv.slice(2);
const origin = new URL(first).origin;
const base = origin + '/?mode=explore&vehicle=car&style=today&hud=0&view=seat&radio=0&res=1';
const page = await open(base + '&playerDate=2026-10-09&playerTime=16:55');
const { read, send } = page;
const key = (code, down) => send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: code.slice(-1).toLowerCase() });
const hasCabin = '!!mmm.scene.getObjectByName("Highway 19 driver")';
try {
  assert.equal(await read(hasCabin), false);
  assert.equal(await read("performance.getEntriesByType('resource').some(x=>x.name.includes('/highway19/'))"), false);
  for (const low of [false, true]) for (const reverse of [false, true]) {
    const tag = (low ? 'phone' : 'full') + (reverse ? '-west' : '-east');
    const width = low ? 844 : 1280, height = low ? 390 : 720;
    await send('Emulation.setDeviceMetricsOverride', { mobile: low, width, height, deviceScaleFactor: 1 });
    await send('Emulation.setTouchEmulationEnabled', { enabled: low });
    await page.navigate(base + '&astra=highway19' + (reverse ? '-back' : ''));
    assert.equal(await read('mmm.low'), low);
    assert.ok(await read(hasCabin));
    const atStart = await read(`(async()=>{
      const {villageKilometre, lane}=await import('/src/highway19/stretch.ts');
      const road=villageKilometre(mmm.roads.roads), v=mmm.vehicle, reverse=${reverse};
      const start=lane(road,reverse?1000:0,reverse);
      window.drive19 = () => {
        let distance=0, deviation=0;
        for(let frame=0; frame<120; frame++){
          const s=road.alongAt(v.x,v.z), p=lane(road,s,reverse);
          distance=reverse?1000-s:s;
          if(distance>=999.95)break;
          deviation=Math.max(deviation,Math.hypot(v.x-p.x,v.z-p.z));
          const aim=lane(road,s+(reverse?-9:9),reverse);
          const extra=Math.max(0,distance+9-1000);
          aim.x+=extra*Math.sin(aim.heading);
          aim.z-=extra*Math.cos(aim.heading);
          const delta=Math.atan2(aim.x-v.x,v.z-aim.z)-v.heading;
          const steer=Math.max(-1,Math.min(1, Math.atan2(Math.sin(delta),Math.cos(delta))*3.4));
          mmm.driveVehicle(1/120,{throttle:v.speed<14?1:v.speed>15?-.3:0,steer,handbrake:false,touch:${low}});
        }
        return {distance,deviation,speed:v.speed,flipped:v.flipped};
      };
      const canopy=mmm.trees.group.children.filter(m=>m.name.startsWith('Autumn ') && m.material.map?.isCanvasTexture);
      const cabin=mmm.scene.getObjectByName('Highway 19 driver');
      // Observe the real draws. A texture allocation alone does not prove rear visibility.
      const {scene,renderer,terrain}=mmm, render=renderer.render;
      const front=new Set();
      window.proof19={rearOnly:0, rearDraws:0, replayCar:false, cockpitDraws:0};
      renderer.render=function(world,camera){
        if(world===scene && camera===mmm.camera){
          if(cabin.visible)proof19.cockpitDraws++;
          if(mmm.replay.active && !cabin.visible && v.car.root.visible)proof19.replayCar=true;
          front.clear();
          for(const tile of terrain.group.children)if(tile.visible)front.add(tile);
        }
        if(world===scene && camera.name==='Highway 19 rear view'){
          proof19.rearDraws++;
          for(const tile of terrain.group.children)if(tile.visible && !front.has(tile) && tile.material.uniforms.mhStone)proof19.rearOnly++;
        }
        return render.call(this,world,camera);
      };
      return {error:Math.hypot(start.x-v.x,start.z-v.z), length:road.cumulative.at(-1),
        models:canopy.reduce((n,m)=>n+m.count,0), cars:mmm.ambientTraffic.cars.filter(c=>c.active).length,
        mirror:cabin.children.some(m=>m.material?.map?.isRenderTargetTexture),
        asphalt:mmm.terrain.group.children.some(m=>m.visible&&m.material.uniforms.mhStone),
        renderer: mmm.renderer.getContext().getError()};
    })()`);
    console.log(tag, JSON.stringify(atStart));
    assert.ok(Math.abs(atStart.length-1000) < .001 && atStart.error < .5);
    assert.ok(atStart.asphalt && atStart.models > 0 && atStart.cars > 0 && atStart.renderer === 0);
    assert.equal(atStart.mirror, !low);
    await page.shot(out + '/' + tag + '.png');
    await key('KeyW', true); await sleep(450); await key('KeyW', false);
    assert.ok(await read('mmm.vehicle.speed > 0'));
    let max = 0, state;
    for (let i=0; i<120; i++) {
      state = await read('window.drive19()');
      assert.ok(!state.flipped && Number.isFinite(state.distance));
      max = Math.max(max, state.deviation);
      if (state.distance >= 999.95) break;
      await read('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    }
    console.log(tag, 'metres travelled along Highway 19', state.distance, 'max lane error', max);
    assert.ok(state.distance >= 999.95 && max < 1.65);
    const proof = await read('window.proof19');
    assert.ok(proof.cockpitDraws > 0);
    if (low) assert.equal(proof.rearDraws, 0);
    else assert.ok(proof.rearDraws > 0 && proof.rearOnly > 0, JSON.stringify(proof));
    if (!reverse) {
      for (let i=0; i<50 && !await read('mmm.replay.available'); i++) await sleep(100);
      await key('KeyI', true); await key('KeyI', false);
      await sleep(400);
      assert.ok(await read('mmm.replay.active && proof19.replayCar'), 'external replay shows the car');
      await key('Escape', true); await key('Escape', false);
      await sleep(250);
      assert.equal(await read('mmm.replay.active'), false);
    }
    await key('KeyV', true); await key('KeyV', false);
    await sleep(250);
    assert.equal(await read('mmm.camera.fov'), 58);
    assert.equal(await read('mmm.vehicle.car.root.visible'), true);
    assert.deepEqual(page.errors, []);
  }
  // Test both launch directions, low detail touch controls, a finished run, and a standing restart.
  for (const [low, poster] of [[false, false], [false, true], [true, true]]) {
    const tag = (low ? 'gt-phone-' : 'gt-full-') + (poster ? 'poster' : 'today');
    const width = low ? 844 : 1440, height = low ? 390 : 810;
    await send('Emulation.setDeviceMetricsOverride', { mobile:low, width, height, deviceScaleFactor:1 });
    await send('Emulation.setTouchEmulationEnabled', { enabled:low });
    const url = new URL(base);
    url.searchParams.set('astra', low ? 'highway19' : 'highway19-back');
    url.searchParams.set('style', poster ? 'poster' : 'today');
    url.searchParams.set('race','1');
    url.searchParams.delete('hud');
    await page.navigate(url.href);
    assert.ok(await read('mmm.vehicle.car.root.name === "Mabou GT" && mmm.sprint19.state === "ready"'));
    assert.ok(await read('document.getElementById("hud").textContent.includes("fps") && !document.getElementById("sprint19").hidden'));
    await page.shot(out + '/' + tag + '.png');
    assert.equal(await read('mmm.low'), low);
    if (!low) assert.equal(await read('mmm.trees.fadeEnd'), poster ? 155 : 75);
    const press = async (id, code, ms) => {
      if (low) {
        const point = await read(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
        await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        await sleep(ms);
        await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      } else { await key(code,true); await sleep(ms); await key(code,false); }
    };
    await press('tcGo','KeyW',450);
    assert.ok(await read('mmm.sprint19.state==="running" && mmm.vehicle.speed>0'));
    await read(`(async()=>{
      const {lane}=await import('/src/highway19/stretch.ts');
      const m=mmm,v=m.vehicle,p=m.sprint19,reverse=p.reverse;
      const {maxSteer, wheelbase, gripLock, cornering}=v.spec;
      window.sprintDrive = () => {
        for(let i=0;i<60 && p.state!=='finish' && p.state!=='invalid';i++){
          const look=Math.max(6,v.speed*.63), at=p.road.alongAt(v.x,v.z);
          const aim=lane(p.road,at+(reverse?-look:look),reverse);
          const extra=Math.max(0,p.distance+look-1000);
          aim.x+=extra*Math.sin(aim.heading); aim.z-=extra*Math.cos(aim.heading);
          const angle=Math.atan2(aim.x-v.x,v.z-aim.z)-v.heading;
          const lock=Math.min(maxSteer,Math.atan(wheelbase*cornering*gripLock*9.81/Math.max(4,v.speed*v.speed)));
          const steer=Math.max(-1,Math.min(1,Math.atan2(2*wheelbase*Math.sin(angle),look)/lock));
          m.driveVehicle(1/120,{throttle:v.speed<44?1:v.speed>45?-.3:0,steer,handbrake:false,touch:${low}});
        }
        return {state:p.state,elapsed:p.elapsed,best:p.best,peak:p.peak,distance:p.distance,speed:v.speed};
      };
    })()`);
    let result;
    for(let i=0;i<110;i++){
      result=await read('window.sprintDrive()');
      if(result.state!=='running' && result.state!=='ready')break;
      await read('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    }
    console.log(tag, result);
    await page.shot(out + '/' + tag + '-end.png');
    assert.equal(result.state,'finish');
    assert.ok(result.elapsed > 15 && result.elapsed < 32 && result.peak > 155);
    assert.ok(await read('mmm.sprint19.best > 0 && mmm.sprint19.best <= mmm.sprint19.elapsed && Number(localStorage.getItem(mmm.sprint19.key)) === mmm.sprint19.best'));
    await press('tcReset','KeyR',80);
    await sleep(600);
    assert.ok(await read('mmm.sprint19.state === "ready" && mmm.sprint19.elapsed === 0 && Math.abs(mmm.vehicle.speed)<.1'));
    if (low) {
      // Use the actual multi-touch controls, including the two-pedal handbrake.
      const [go,steer,brake] = await read(`['tcGo','tcSteer','tcBrake'].map((name,id)=>{
        const r=document.getElementById(name).getBoundingClientRect();
        return {x:r.x+r.width/2,y:r.y+r.height/2,id:id+1};
      })`);
      const touch = (type,...touchPoints) => send('Input.dispatchTouchEvent',{type,touchPoints});
      await touch('touchStart',go);
      for (let i=0;i<100 && !await read('mmm.vehicle.speed>17');i++) await sleep(50);
      assert.ok(await read('mmm.vehicle.speed>17'));
      await touch('touchStart',go,steer);
      steer.x-=45;
      await touch('touchMove',go,steer);
      await touch('touchStart',go,steer,brake);
      for (let i=0;i<30 && !await read('mmm.vehicle.drift.angle<-.12');i++) await sleep(40);
      assert.ok(await read('mmm.vehicle.drift.active && mmm.sprint19.slide>0'));
      await touch('touchEnd');
      for (let i=0;i<50 && await read('mmm.vehicle.drift.active');i++) await sleep(50);
      assert.equal(await read('mmm.vehicle.drift.active'),false);
    }
    assert.deepEqual(page.errors, []);
  }
} finally { await page.close(); }
