// The GT without a study URL. Verify what reaches the main camera, then hit
// the corner of the same surveyed house used in the straight-through test.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out,first] = process.argv.slice(2);
const base = new URL(first).origin + '/?mode=explore&crash=1&view=chase&style=today&playerDate=2026-10-09&playerTime=16:55&test=1&traffic=0&radio=0&res=1';
const page = await open(base);
const {read,send} = page;
async function press(key,button,phone) {
  if (phone) {
    const p = await read(`(()=>{const r=document.getElementById('${button}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  } else {
    for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,code:'Key'+key,key:key.toLowerCase()});
  }
  await sleep(500);
}
// Verify that all detail levels follow the changing sun, including when a
// driver opens Sun Seeker in the afternoon and previews night without reloading.
const canopy = "mmm.trees.group.children.filter(m=>m.visible && m.name.startsWith('Autumn ') && m.material.map?.isCanvasTexture)";
async function waitFor(test) {
  for(let i=0;i<120;i++) {
    if(await read(test))return;
    await sleep(100);
  }
  assert.fail('Timed out waiting for '+test);
}
async function sunCheck() {
  const light=async()=>read(`${canopy}.map(m=>m.material.color.r)`);
  const afternoon=await light();
  assert.ok(afternoon.length && afternoon.every(r=>r>.9));
  await press('P',null,false);
  await read('document.getElementById("pauseSun").click()');
  await waitFor("!!document.querySelector('#sunSeeker[open]')");
  for(const [time,lo,hi] of [['18:22',.5,.85],['00:00',0,.1],['16:55',.9,1.1]]) {
    await read(`(()=>{
      const panel=document.getElementById('sunSeeker'),clock=panel.querySelector('[aria-label="Sun time"]');
      panel.querySelector('[type=date]').value='2026-10-09';
      clock.value='${time}';clock.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await waitFor(`document.querySelector('#sunSeeker [role=status]').textContent.startsWith('${time}') &&
      ${canopy}.some(m=>m.material.color.r>${lo} && m.material.color.r<${hi})`);
    const brightness=await light();
    assert.ok(brightness.length && brightness.every(r=>r>lo && r<hi),time+' forest light');
    console.log('Sun Seeker',time,brightness[0]);
  }
}
try {
  for (const phone of [false,true]) {
    if (phone) {
      await send('Emulation.setDeviceMetricsOverride',{mobile:true,width:844,height:390,deviceScaleFactor:1});
      await send('Emulation.setTouchEmulationEnabled',{enabled:true});
      await page.navigate(base+'&touch=1&q=low');
    }
    const tag=phone?'phone':'desktop';
    const initial=await read(`(()=>{
      const {vehicle:v,scene,camera,trees,renderer}=mmm;
      const glass=v.car.body.getObjectByName('GT glass'),wheel=scene.getObjectByName('Highway 19 steering wheel');
      window.proof={exterior:0,wheel:0,covered:0,trees:0};
      const watch=(mesh,hit)=>{
        const before=mesh.onBeforeRender;
        mesh.onBeforeRender=function(...args){
          if(args[2]===camera)hit();
          before.apply(this,args);
        };
      };
      if(glass)watch(glass,()=>{if(glass.material.colorWrite)proof.exterior++;});
      if(wheel)watch(wheel.children[0],()=>{
        proof.wheel++;
        if(v.car.root.visible && (glass.material.colorWrite || glass.material.depthWrite))proof.covered++;
      });
      const crowns=trees.group.children.filter(o=>o.name.startsWith('Autumn ') && o.material.map?.isCanvasTexture);
      for(const tree of crowns) {
        if(!tree.geometry.hasAttribute('leafTint')) throw Error('missing tree tint');
        watch(tree,()=>proof.trees++);
      }
      return {x:v.x,z:v.z,road:v.roadName,glass:glass?.material.transparent && glass.material.opacity<.4 && !glass.material.depthWrite,
        crowns:crowns.length,textures:new Set(crowns.map(m=>m.material.map)).size,wheel:!!wheel,low:mmm.low,gl:renderer.getContext().getError()};
    })()`);
    console.log(tag,initial);
    assert.ok(initial.road==='Highway 19' && initial.low===phone && initial.gl===0);
    assert.ok(initial.glass && initial.wheel && initial.crowns>0 && initial.textures===1);
    await sleep(300);
    assert.ok(await read('proof.exterior>0 && !proof.wheel && proof.trees>0'));
    await page.shot(out+'/'+tag+'-road.png');
    await press('V','tcView',phone);
    const seat=await read('({...proof})');
    assert.ok(seat.wheel>0 && !seat.covered,'the shell does not hide the view from the seat');
    await page.shot(out+'/'+tag+'-cockpit.png');
    await press('V','tcView',phone);
    assert.ok(await read('proof.exterior>'+seat.exterior),'the windows return on exit');
    await press('R','tcReset',phone);
    assert.ok(await read(`mmm.vehicle.roadName==='Highway 19' && Math.hypot(mmm.vehicle.x-${initial.x},mmm.vehicle.z-${initial.z})<.5`));
    if(!phone)await sunCheck();
    await page.navigate(base+'&at=624605.1,5103449.1,327'+(phone?'&touch=1&q=low':''));
    const corner=await read(`(()=>{
      const m=mmm,d=m.vehicle.crashDrive,v=d.vehicle,g=d.sites,[e,n]=m.terrain.manifest.village;
      const s=[...g.houses.keys()].find(b=>Math.hypot(e+b.x-624597.1,n-b.z-5103467.8)<1),b=g.houses.get(s);
      const h=s.heading,ux=Math.sin(h),uz=-Math.cos(h),nx=-uz,nz=ux;
      const x=s.x+nx*s.halfWidth+ux*s.half,z=s.z+nz*s.halfWidth+uz*s.half;
      const dx=(nx+ux)*Math.SQRT1_2,dz=(nz+uz)*Math.SQRT1_2;
      Object.assign(v,{x:x+dx*2.08,z:z+dz*2.08,y:b.range.base,heading:Math.atan2(-dx,dz),vx:-dx*25,vz:-dz*25,speed:25});
      g.grid.resolveSolids(v);
      const result={walls:b.cuts.length,properties:g.count,wear:d.damage};
      const p=b.opening.mesh.geometry.attributes.position,col=b.opening.mesh.geometry.attributes.color;
      let outside=0,timber=0;
      for(let i=0;i<p.count;i++){
        if(col.getX(i)!==Math.fround(.65) && col.getX(i)!==Math.fround(.89) && col.getX(i)!==Math.fround(.28))continue;
        const a=p.getX(i)-s.x,c=p.getZ(i)-s.z;
        if(Math.abs(a*ux+c*uz)>s.half+.06 || Math.abs(a*nx+c*nz)>s.halfWidth+.06)outside++;
        timber++;
      }
      v.vx=v.vz=v.speed=0;
      // Show the opening once the flying debris settles. This document is
      // discarded at the end of each layout.
      const render=m.renderer.render.bind(m.renderer);
      m.renderer.render=(scene,cam)=>{
        if(scene===m.scene && cam===m.camera) {
          cam.position.set(x+nx*6+ux*4,b.range.base+2.6,z+nz*6+uz*4);
          cam.lookAt(x-1.4*dx,b.range.base+1.6,z-1.4*dz);
          cam.updateMatrixWorld();
          v.car.root.visible=false;
        }
        return render(scene,cam);
      };
      return {...result,timber,outside};
    })()`);
    console.log(tag,corner);
    assert.ok(corner.walls===2 && corner.properties===1 && corner.wear>0 && corner.outside===0 && corner.timber>0);
    await sleep(1700);
    await page.shot(out+'/'+tag+'-corner.png');
    assert.equal(await read('mmm.renderer.getContext().getError()'),0);
  }
  await page.navigate(base.replace('mode=explore','mode=mail')+'&q=low&touch=1&weather=overcast');
  const mail=await read(`({model:mmm.vehicle.car.root.name,crowns:${canopy}.length,
    shade:${canopy}.every(m=>m.material.color.r>.4 && m.material.color.r<.88),
    gl:mmm.renderer.getContext().getError()})`);
  assert.ok(mail.model!=='Mabou GT' && mail.crowns>0 && mail.shade && mail.gl===0,'overcast mail trees');
  assert.deepEqual(page.errors,[]);
  console.log('PASS GT view, ordinary start, foliage and corner opening on both layouts');
} finally { await page.close(); }
