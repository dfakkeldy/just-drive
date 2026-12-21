#!/usr/bin/env node
// Through tools/check-hikes.sh, or RUN=hikes-check.mjs HUD=1 VIEWS="hikes|mode=explore" WEB_PORT=5243 CDP_PORT=9443 tools/yard-shots.sh 1600 1000
// SHOTS=1: the requested pictures. HIKES_FAMILY=map|phone|paths|area|mail|repeat selects a mutation family.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { hikesPage, sleep } from './hikes-page.mjs';
const [out, first]=process.argv.slice(2), base=new URL(first).origin;
process.env.OUT=out;
const results=[], family=process.env.HIKES_FAMILY??'all';
function check(value,name){results.push({name,pass:!!value});console.log(`${value?'PASS':'FAIL'} ${name}`);if(process.env.HIKES_PROBE===name){const marker=(value?'MUTATION MISSED: ':'MUTATION DETECTED: ')+name;console.error(marker);throw Error(marker);}assert.ok(value,name);}
const mapHeaderFits=async p=>check(await p.read(`(()=>{const h=document.getElementById('bigMapHeading'),header=h.closest('header'),b=header.getBoundingClientRect(),items=[...header.children].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());return getComputedStyle(h).fontFamily===getComputedStyle(document.querySelector('#settingsHeader h2')).fontFamily&&header.scrollWidth<=header.clientWidth&&items.every(r=>r.left>=b.left&&r.right<=b.right&&r.top>=b.top&&r.bottom<=b.bottom)&&items.slice(1).every((r,i)=>r.left>=items[i].right);})()`),'map heading matches Settings; header buttons fit without overlap');
const run=async(name,query,fn,w=1600,h=1000,init='')=>{if(family!=='all'&&family!==name)return;const p=await hikesPage(name==='aerial'?base.replace('127.0.0.1','localhost'):base,query,w,h,init);try{await fn(p);check(!p.errors.length,`${name} ${w} has no runtime errors`);}finally{await p.close();}};
await run('aerial','site=just&mode=explore&at=624271,5103301,0&radio=0',async p=>{
  const mouse=(type,x,y,button='left',clickCount=1)=>p.send('Input.dispatchMouseEvent',{type,x,y,button,clickCount,buttons:type==='mouseReleased'?0:button==='right'?2:1});
  const drag=async button=>{
    await mouse('mousePressed',640,400,button);
    await mouse('mouseMoved',760,310,button);
    await mouse('mouseReleased',760,310,button);
    await sleep(250);
  };
  const click=async id=>{await p.read(`document.getElementById('${id}').click()`);await sleep(180);};
  const size=async(width,height,mobile=false)=>{
    await p.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
    await sleep(350);
  };
  await size(1280,800);
  await p.tap('KeyM');await sleep(400);
  const pos=await p.read('JSON.stringify([mmm.vehicle.x,mmm.vehicle.z,mmm.vehicle.speed])');
  await p.read('window.air=mmm.bigMap.aerial; window.orbit=air.view');
  check(await p.read('air.active && Math.abs(mmm.camera.rotation.x+Math.PI/2)<1e-5 && Math.hypot(mmm.camera.position.x-mmm.vehicle.x,mmm.camera.position.z-mmm.vehicle.z)<.01'),'aerial opens overhead at the car');
  await p.shot('aerial-top');
  await p.read('window.target=orbit.pick({x:805,y:350}); window.startHeight=orbit.distance');
  await p.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:805,y:350,deltaX:0,deltaY:-120});
  await sleep(650);
  check(await p.read('orbit.distance<startHeight && target.distanceTo(orbit.pick({x:805,y:350}))<1'),'wheel zoom keeps the pointed ground');
  await p.read('window.grab=orbit.pick({x:640,y:400})');
  await drag('left');
  check(await p.read('grab.distanceTo(orbit.pick({x:760,y:310}))<1'),'left drag moves grabbed ground');
  await drag('right');
  check(await p.read('orbit.tilt>.3 && Math.abs(orbit.bearing)>.3 && mmm.camera.rotation.x>-1.3'),'right drag tilts and rotates');
  await p.shot('aerial-tilt');
  await click('mapNorth');await click('mapTilt');
  check(await p.read('orbit.bearing===0 && orbit.tilt===0'),'compass and 2D reset orientation');
  await p.read('orbit.zoom(.001)');await sleep(1200);
  check(await p.read('orbit.distance>10000 && air.labels.lines.length>0 && air.labels.labels.length>0'),'regional overview shows roads and place names');
  await p.shot('aerial-whole');
  await click('mapWhole');
  check(await p.read('!air.active && mmm.bigMap.canvas.clientWidth>0 && mmm.bigMap.hitMarks.length>0'),'Road map keeps the planning chart');
  await click('mapAerial');await click('mapLocate');await click('mapLabels');
  check(await p.read('air.active && air.labels.canvas.hidden && orbit.distance===startHeight'),'aerial recenter and label switch');
  await p.tap('Escape');await sleep(200);
  check(await p.read('!mmm.bigMap.busy && !document.body.classList.contains("aerialMap") && mmm.camera.position.y < mmm.vehicle.y+20 && JSON.stringify([mmm.vehicle.x,mmm.vehicle.z,mmm.vehicle.speed])')===pos,'Escape returns to the same car');
  await p.tap('KeyM');await sleep(400);
  async function selectRoad(){
    for(let i=1;i<=2;i++){
      await mouse('mousePressed',520,360,'left',i);
      await mouse('mouseReleased',520,360,'left',i);
    }
  }
  await selectRoad();
  check(await p.read('!!document.querySelector("#mapGo") && mmm.bigMap.busy && JSON.stringify([mmm.vehicle.x,mmm.vehicle.z,mmm.vehicle.speed])')===pos,'double-click on road asks before moving');
  await p.read('window.savedGuard=mmm.vehicle.placementGuard;mmm.vehicle.placementGuard=()=>false');
  await click('mapGo');
  check(await p.read('mmm.bigMap.busy && !document.getElementById("mapGo") && document.querySelector("#mapCard h3").textContent.includes("blocked")'),'blocked road keeps the map open');
  await p.read('mmm.vehicle.placementGuard=savedGuard;document.querySelector("#mapCard button").click()');
  await selectRoad();
  await click('mapGo');
  check(await p.read('!mmm.bigMap.busy && Math.hypot(mmm.vehicle.x-grab.x,mmm.vehicle.z-grab.z)>10 && mmm.roads.nearest(mmm.vehicle.x,mmm.vehicle.z,1,r=>r.kind<=3)?.dist<.01'),'confirmed aerial jump lands on road');
},1280,800);
await run('aerial','site=just&mode=explore&touch=1&at=624271,5103301,0&radio=0',async p=>{
  await p.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await p.touch('#placesButton');await p.touch('#placesMap');
  await p.read('window.orbit=mmm.bigMap.aerial.view; window.startHeight=orbit.distance');
  const pair=(type,r,y)=>p.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{id:1,x:160-r,y},{id:2,x:160+r,y}]});
  await pair('touchStart',40,260);await pair('touchMove',88,260);await pair('touchEnd');await sleep(300);
  check(await p.read('orbit.distance<startHeight*.7'),'pinch zooms aerial view');
  await pair('touchStart',65,300);await pair('touchMove',65,235);await pair('touchEnd');await sleep(300);
  check(await p.read('orbit.tilt>.2 && Math.abs(orbit.bearing)<.05'),'parallel fingers tilt without rotating');
  check(await p.read('document.getElementById("aerialHint").textContent.includes("Pinch")'),'touch map explains touch input');
  await mapHeaderFits(p);await p.shot('aerial-phone');
  await p.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:2,mobile:true});
  await sleep(300);await mapHeaderFits(p);await p.shot('aerial-landscape');
  await p.touch('#mapClose');
  check(await p.read('!mmm.bigMap.busy && !document.getElementById("c").inert'),'phone closes aerial view');
},320,568);
await run('aerial','site=just&vehicle=drone&mode=explore&weather=fog&touch=1&q=low&radio=0&x=1',async p=>{
  const flight='[mmm.drone.state.x,mmm.drone.state.y,mmm.drone.state.z,mmm.drone.state.yaw,mmm.camera.position.y]';
  const before=await p.read(flight);
  await p.tap('KeyM');await sleep(350);
  check(await p.read('mmm.bigMap.aerial.active && mmm.camera.position.y>mmm.drone.state.y+100'),'standalone drone opens the aerial map');
  await p.read('mmm.bigMap.aerial.view.zoom(.001)');await sleep(1200);
  await p.shot('aerial-fog');
  const refused=await p.read(`(()=>{
    const v=mmm.vehicle,d=mmm.drone.state,guard=v.placementGuard, x=d.x,z=d.z;
    const hit=mmm.roads.nearest(x+200,z,500,r=>r.kind<=3);
    if(!hit || Math.hypot(x-hit.x,z-hit.z)<10)return false;
    v.placementGuard=()=>false;
    try {
      mmm.bigMap.roadCard(hit);
      document.getElementById('mapGo').click();
      return mmm.bigMap.busy && !document.getElementById('mapGo') && d.x===x && d.z===z;
    } finally { v.placementGuard=guard; }
  })()`);
  check(refused,'refused aerial jump leaves the drone where it was');
  await p.tap('Escape');await sleep(400);
  const after=await p.read(flight);
  check(await p.read('mmm.drone.active && !mmm.bigMap.busy') && before.every((n,i)=>Math.abs(n-after[i])<.1),'closing the aerial map restores the drone and its camera');
},390,844);
await run('map','mode=explore&at=624271,5103301,0',async p=>{
  await p.read(`window.mapHalos=[];window.mapTexts=[];const g=mmm.bigMap.g,orig=g.fillText.bind(g);g.fillText=(...a)=>{mapTexts.push(a[0]);return orig(...a)};const halo=g.strokeText.bind(g);g.strokeText=(...a)=>{mapHalos.push(a[0]);return halo(...a)};window.trailStrokes=0;const layer=mmm.bigMap.layer.getContext('2d'),stroke=layer.stroke.bind(layer);layer.stroke=(...a)=>{if(layer.getLineDash().length)trailStrokes++;return stroke(...a)};`);
  await p.read(`window.driveThrottles=[];const step=mmm.vehicle.update.bind(mmm.vehicle);mmm.vehicle.update=(...args)=>{driveThrottles.push(args[1].throttle);return step(...args)}`);
  await p.key('KeyW');await sleep(1000);await p.tap('KeyM');await sleep(600);
  check(await p.read(`!document.getElementById('bigMap').hidden`),'M opens big map');
  await p.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:2,mobile:false});await sleep(150);await mapHeaderFits(p);
  await p.send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:2,mobile:false});await sleep(150);
  const paused=await p.read(`JSON.stringify([mmm.vehicle.x,mmm.vehicle.z,mmm.vehicle.speed])`);await sleep(700);
  check(await p.read(`JSON.stringify([mmm.vehicle.x,mmm.vehicle.z,mmm.vehicle.speed])`)===paused,'big map pauses the game');
  check(await p.read(`document.getElementById('c').inert&&document.activeElement.closest('#bigMap')!==null&&document.getElementById('bigMap').getAttribute('aria-modal')==='true'`),'map owns focus and makes background inert');
  check(await p.read(`mmm.bigMap.canvas.width===Math.round(mmm.bigMap.w*2)&&mmm.bigMap.canvas.height===Math.round(mmm.bigMap.h*2)`),'map canvas is sharp at Retina ratio');
  await p.read('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  console.log('map counts',await p.read('JSON.stringify([mmm.places.places.map(p=>p.id).filter(id=>!mmm.bigMap.places.some(q=>q.id===id)),mmm.bigMap.places.length,mmm.bigMap.hitMarks.length,trailStrokes,mmm.bigMap.lines.length])'));
  check(await p.read(`(()=>{const m=mmm.bigMap,b=m.box,ids=[...document.querySelectorAll('#mapIndex [data-map-place]')].map(e=>e.dataset.mapPlace),own=new Set(m.places.map(p=>p.id));return ids.length===m.places.length&&new Set(ids).size===ids.length&&ids.every(id=>own.has(id))&&mmm.places.places.filter(p=>!p.trip&&!own.has(p.id)).every(p=>p.e<b[0]||p.e>b[2]||p.n<b[1]||p.n>b[3]);})()&&document.querySelectorAll('#mapIndex [data-hike]').length===3&&trailStrokes>=mmm.bigMap.lines.length&&mmm.bigMap.lines.length>0&&mmm.bigMap.hitMarks.length===mmm.bigMap.places.length`),'map shows every place and hike');
  console.log('map labels',await p.read('mapTexts'));await p.shot('01-big-map-whole');
  check(await p.read(`mapHalos.includes('Highway 19')&&mapHalos.includes('Mabou Rivers Trail')&&!mapHalos.includes('You are here')&&mapTexts.includes('Highway 19')&&mapTexts.some(t=>t==='Mabou Rivers Trail')&&mapTexts.includes('You are here')&&mapTexts.includes('↑ N')&&mapTexts.some(t=>/ km$/.test(t))`),'map draws road and trail names, heading, scale and north');
  await p.shot('01-big-map-whole');
  const cache=await p.read(`JSON.stringify([mmm.bigMap.cached,mapTexts.length,trailStrokes])`);await sleep(500);check(cache===await p.read('JSON.stringify([mmm.bigMap.cached,mapTexts.length,trailStrokes])'),'idle map keeps static layer');
  await p.read(`mmm.bigMap.view(624271,5103301,4)`);await sleep(200);await p.shot('02-map-village');
  await p.read(`mmm.bigMap.view(620350,5110800,12)`);await sleep(200);await p.shot('03-map-highlands');
  const scale=await p.read('mmm.bigMap.scale');await p.read(`document.getElementById('mapZoomIn').click()`);await sleep(100);check(await p.read('mmm.bigMap.scale')>scale,'map zoom buttons change scale');
  await p.read(`document.getElementById('mapZoomOut').click()`);await sleep(100);
  const before=await p.read('mmm.bigMap.center');const r=await p.read(`(()=>{const r=mmm.bigMap.canvas.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await p.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...r});await p.send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:r.x+80,y:r.y+40});await p.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:r.x+80,y:r.y+40});await sleep(100);
  check(JSON.stringify(await p.read('mmm.bigMap.center'))!==JSON.stringify(before),'drag pans the map');
  const wheel=await p.read('mmm.bigMap.scale');await p.send('Input.dispatchMouseEvent',{type:'mouseWheel',deltaX:0,deltaY:-100,...r});await sleep(100);check(await p.read('mmm.bigMap.scale')>wheel,'wheel zooms the map');
  await p.tap('Escape');check(await p.read(`document.getElementById('bigMap').hidden&&!document.getElementById('c').inert`),'Escape closes map and restores background');
  await p.read('driveThrottles=[]');await sleep(600);check(await p.read('driveThrottles.length>0&&driveThrottles.every(t=>t===0)'),'key held before map does not drive after close');await p.key('KeyW',false);
  await p.tap('KeyM');await p.read(`document.getElementById('mapPlacesToggle').click()`);
  const seen=[], tabs=await p.read(`[...document.querySelectorAll('#bigMap button')].filter(b=>b.getClientRects().length>0).length`);
  for(let i=0;i<tabs;i++){await p.tap('Tab');seen.push(await p.read(`document.activeElement?.dataset.mapPlace??null`));}
  check(await p.read(`mmm.bigMap.places.length>0&&mmm.bigMap.places.every(p=>${JSON.stringify(seen)}.includes(p.id))`),'Tab reaches every map place');
  await p.read(`document.querySelector('[data-map-place="village"]').focus()`);await p.tap('Enter');
  check(await p.read(`!document.getElementById('mapCard').hidden&&document.getElementById('mapCard').textContent.includes('Mabou village')&&document.getElementById('mapGo')!==null`),'Enter opens a place card');await p.shot('04-place-card');
  await p.read(`mmm.bigMap.showCard(mmm.places.places.find(p=>p.id==='highlands-trailhead'))`);
  check(await p.read(`document.getElementById('mapCard').innerText.includes('About 30 to 35 km')&&document.getElementById('mapCard').innerText.includes('Trails change. Ask the people who keep a trail before you go. This is not a map for navigation.')`),'hike card carries facts and exact caution');await p.shot('05-hike-card');
  await p.read(`mmm.bigMap.showCard(mmm.places.places.find(p=>p.id==='rail-access'));document.getElementById('mapGo').click()`);await sleep(350);
  check(await p.read(`document.getElementById('bigMap').hidden&&mmm.vehicle.speed===0&&Math.hypot(mmm.vehicle.vx,mmm.vehicle.vz,mmm.vehicle.vy)<.001&&mmm.roads.nearest(mmm.vehicle.x,mmm.vehicle.z,1,r=>r.kind>=1&&r.kind<=3)?.dist<.01`),'map Go here rests on a road');
  check(await p.read(`document.getElementById('placeArrival').innerText.includes('19.5 km')`),'trailhead arrival adds hike facts');
  check(await p.read(`(()=>{const boxes=['#weatherSet select','#weatherSet [type=time]'].map(s=>document.querySelector(s)),fire=(box,code)=>box.dispatchEvent(new KeyboardEvent('keydown',{code,bubbles:true,cancelable:true}));const ok=boxes.every(box=>box&&fire(box,'KeyM')&&fire(box,'KeyL'));return ok&&document.getElementById('bigMap').hidden&&!mmm.places.busy})()`),'M and L typed into the weather list and time box stay with them');
  await p.tap('KeyL');check(await p.read(`document.querySelector('#hikesList h3').textContent==='Hikes'&&document.querySelectorAll('#hikesList [data-hike]').length===3&&[...document.querySelectorAll('#hikesList [data-hike]')].every(b=>b.querySelector('strong').textContent.length>5&&/km/.test(b.querySelector('span').textContent)&&b.querySelector('small').textContent.startsWith('Trails change. Ask the people who keep a trail'))&&/Easy/.test(document.querySelector('#hikesList [data-hike] span').textContent)`),'places list has all hikes and facts');await p.read(`document.getElementById('hikesList').scrollIntoView({block:'start'})`);await p.shot('06-places-hikes');await p.tap('Escape');
  await p.read(`const m=document.getElementById('miniMap');if(m.classList.contains('folded'))document.getElementById('miniMapHead').click();`);await sleep(300);
  check(await p.read(`mmm.miniMap.hikeLines.length>0`),'explore corner map receives hike lines');await p.shot('07-corner-map-hike');
  // A real pointer hit on the canvas opens a card, including when another place is nearby.
  await p.tap('KeyM');await p.read(`mmm.bigMap.view(617347.3,5103189.6,5)`);await sleep(200);
  const hit=await p.read(`(()=>{const r=mmm.bigMap.canvas.getBoundingClientRect(),m=mmm.bigMap.hitMarks.find(m=>m.place.id==='west-mabou-beach');return {x:m.x+r.x,y:m.y+r.y}})()`);
  await p.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...hit});await p.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...hit});
  check(await p.read(`document.getElementById('mapCard').dataset.place==='west-mabou-beach'&&!document.getElementById('mapCard').hidden`),'canvas click selects a trailhead');
  // Fit the full set so a displaced label exercises a hit beyond the dot's 24px fallback.
  await p.read(`document.getElementById('mapCard').hidden=true;mmm.bigMap.fit()`);await sleep(150);
  const tag=await p.read(`(()=>{const map=mmm.bigMap,r=map.canvas.getBoundingClientRect(),m=map.hitMarks.find(m=>m.rect&&Math.hypot(m.rect.x+m.rect.w/2-m.x,m.rect.y+m.rect.h/2-m.y)>30);return m?{id:m.place.id,x:r.x+m.rect.x+m.rect.w/2,y:r.y+m.rect.y+m.rect.h/2}:null;})()`);
  check(!!tag,'a displaced place tag is available');
  await p.send('Input.dispatchMouseEvent',{type:'mouseMoved',...{x:tag.x,y:tag.y}});
  const pointed=await p.read(`mmm.bigMap.canvas.style.cursor==='pointer'`);
  await p.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:tag.x,y:tag.y});
  const dragging=await p.read(`mmm.bigMap.canvas.style.cursor===''`);
  await p.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:tag.x,y:tag.y});
  check(await p.read(`document.getElementById('mapCard').dataset.place===${JSON.stringify(tag.id)}&&!document.getElementById('mapCard').hidden`),'canvas click on a place tag opens its card');
  await p.read(`document.getElementById('mapCard').hidden=true`);
  const empty=await p.read(`(()=>{const map=mmm.bigMap,r=map.canvas.getBoundingClientRect();for(let y=60;y<map.h-80;y+=30)for(let x=40;x<map.w-40;x+=30)if(!map.pick([x,y]))return {x:x+r.x,y:y+r.y};})()`);
  await p.send('Input.dispatchMouseEvent',{type:'mouseMoved',...empty});
  check(pointed&&dragging&&await p.read(`mmm.bigMap.canvas.style.cursor===''`),'cursor shows pointer over a tag and grab elsewhere');
  const center=await p.read('mmm.bigMap.center');
  await p.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:tag.x,y:tag.y});
  await p.send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:tag.x+40,y:tag.y+20});
  await p.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:tag.x+40,y:tag.y+20});
  check(await p.read(`document.getElementById('mapCard').hidden`)&&JSON.stringify(await p.read('mmm.bigMap.center'))!==JSON.stringify(center),'drag from a tag pans without opening a card');

});
for(const [w,h]of [[844,390],[390,844]].filter(([w])=>!process.env.HIKES_WIDTH||w===Number(process.env.HIKES_WIDTH)))await run('phone','mode=explore&touch=1&at=624271,5103301,0',async p=>{
  await p.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  const boxes=await p.read(`['hud','gear','placesButton','bigMapButton','miniMap','radio','placeArrival','tcTrack','tcGo','tcBrake','tcReset','tcView','tcHorn'].map(id=>{const e=document.getElementById(id);if(!e||e.hidden||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden')return null;const r=e.getBoundingClientRect();return {id,x:r.left,y:r.top,r:r.right,b:r.bottom}}).filter(Boolean)`);
  const faults=[];for(let i=0;i<boxes.length;i++){const a=boxes[i];if(a.x<0||a.y<0||a.r>w+1||a.b>h+1)faults.push(a.id+' offscreen');for(const b of boxes.slice(i+1))if(Math.min(a.r,b.r)-Math.max(a.x,b.x)>1&&Math.min(a.b,b.b)-Math.max(a.y,b.y)>1)faults.push(a.id+' overlaps '+b.id);}
  console.log('phone boxes',JSON.stringify(boxes));check(faults.length===0,`phone ${w} controls do not overlap`);
  // On a phone the map is in the Places card: the top row keeps main's controls (a 320 px phone has no room for MAP).
  check(await p.read(`document.getElementById('bigMapButton').hidden&&!document.querySelector('#phoneTop #bigMapButton')`),`phone ${w} top row has no MAP button`);
  await p.touch('#placesButton');await sleep(250);
  check(await p.read(`(()=>{const e=document.getElementById('placesMap'),r=e.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !document.getElementById('placesPanel').hidden&&r.width>=56&&r.height>=56&&r.top>=0&&r.bottom<=innerHeight&&(at===e||e.contains(at))})()`),`phone ${w} MAP control is reachable`);
  await p.touch('#placesMap');await sleep(250);check(await p.read(`!document.getElementById('bigMap').hidden&&document.getElementById('placesPanel').hidden`),`phone ${w} touch opens map`);
  await mapHeaderFits(p);
  await p.shot(w===844?'13-map-phone-landscape':'14-map-phone-portrait');
  const scale=await p.read('mmm.bigMap.scale'), y=await p.read(`mmm.bigMap.canvas.getBoundingClientRect().y+mmm.bigMap.h/2`);
  await p.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:w/2-40,y},{id:2,x:w/2+40,y}]});
  await p.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:w/2-90,y},{id:2,x:w/2+90,y}]});
  await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(200);
  check(await p.read('mmm.bigMap.scale')>scale,`phone ${w} pinch zooms`);
  await p.touch('#mapPlacesToggle');await p.read(`document.querySelector('[data-map-place="rail-access"]').scrollIntoView({block:'center'})`);await p.touch('[data-map-place="rail-access"]');await p.shot(`hike-phone-${w}`);await p.touch('#mapGo');
  check(await p.read(`document.getElementById('bigMap').hidden&&mmm.vehicle.speed===0&&mmm.roads.nearest(mmm.vehicle.x,mmm.vehicle.z,1,r=>r.kind<=3)?.dist<.01`),`phone ${w} touch Go here rests on road`);
},w,h);
await run('paths','mode=explore&cam=619930.4,5111043.4,3,350,-14,60&camground=1',async p=>{
  await sleep(1200);
  console.log('path state',await p.read(`({visible:mmm.footpaths.mesh.visible,vertices:mmm.footpaths.mesh.geometry.getAttribute('position').count,casts:mmm.footpaths.mesh.castShadow,surface:mmm.terrain.surfaceAt(-4340.6,-7742.4)})`));await p.shot('08-highlands-footpath');
  check(await p.read(`mmm.footpaths.mesh.visible&&mmm.footpaths.mesh.geometry.getAttribute('position').count>0&&!mmm.footpaths.mesh.castShadow`),'ground footpath is drawn in one mesh');await p.shot('08-highlands-footpath');
  for(const exag of [1,1.5,3]){
    await p.navigate(`mode=explore&exag=${exag}&cam=619930.4,5111043.4,3,350,-14,60&camground=1`);await sleep(600);
    check(await p.read(`(()=>{const a=mmm.footpaths.mesh.geometry.getAttribute('position');return a.count>0&&Array.from({length:a.count},(_,i)=>Math.abs(a.getY(i)-(mmm.terrain.meshHeightAt(a.getX(i),a.getZ(i))+.025))).every(d=>d<.04)})()`),`footpath follows drawn ground at exag ${exag}`);
  }
});
await run('area','mode=explore&area=porthood&x=1',async p=>{await p.tap('KeyM');await sleep(300);check(await p.read(`(()=>{const own=mmm.places?.places.filter(p=>!p.trip)??[];return !document.getElementById('bigMap').hidden&&mmm.bigMap.hikes.length===0&&mmm.bigMap.roads.roads.length>0&&mmm.bigMap.places.length===own.length&&mmm.bigMap.places.every(p=>own.includes(p))&&!mmm.bigMap.places.some(p=>['village','rail-access','west-mabou-beach','highlands-trailhead'].includes(p.id))})()`),'other area map shows only its own places and no hikes');});
await run('area','mode=explore&area=judique&x=1',async p=>{await p.tap('KeyM');await sleep(300);check(await p.read(`(()=>{
  // Judique's list also has one mission launcher. The chart must have exactly the other entries.
  const map=mmm.bigMap, list=mmm.places.places, mission=list.find(p=>p.mission==='church-parcel');
  return !document.getElementById('bigMap').hidden && map.hikes.length===0 && map.places.length>0 &&
    !!mission && !map.places.includes(mission) && map.places.length+1===list.length &&
    list.every(p=>p===mission || map.places.includes(p));
})()`),'an area with its own places shows them on the map and in the list');});
await run('mail','mode=mail&at=624271,5103301,0',async p=>{
  check(await p.read(`mmm.miniMap.hikeLines.length===0&&!document.getElementById('bigMap')&&!document.getElementById('bigMapButton')`),'mail corner map receives no hikes or planning UI');
  const thrownBefore=await p.read('mmm.shift.mail.thrown');await p.tap('KeyM');await sleep(400);check(await p.read(`mmm.shift.mail.thrown===${thrownBefore}+1&&mmm.shift.elapsed>0&&!document.getElementById('bigMap')`),'mail M retains mail behavior');
});
await run('repeat','mode=explore&at=624271,5103301,0',async p=>{
  await p.read(`window.repeatInputs=[];window.sawRepeat=false;addEventListener('keydown',e=>{if(e.code==='KeyW'&&e.repeat)window.sawRepeat=true},true);const step=mmm.vehicle.update.bind(mmm.vehicle);mmm.vehicle.update=(...args)=>{repeatInputs.push(args[1].throttle);return step(...args)}`);
  await p.key('KeyW');await sleep(800);await p.tap('KeyM');await sleep(100);await p.tap('Escape');
  await p.read('repeatInputs=[]');
  await p.send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w',windowsVirtualKeyCode:87,autoRepeat:true});await sleep(500);
  check(await p.read('sawRepeat&&repeatInputs.length>0&&repeatInputs.every(t=>t===0)'),'map ignores held-key repeat after Escape');
  await p.key('KeyW',false);await p.read('repeatInputs=[]');await p.key('KeyW');await sleep(300);await p.key('KeyW',false);
  check(await p.read('repeatInputs.some(t=>t>0)'),'released key drives again');
});
writeFileSync(`${out}/hikes-results-${family}.json`,JSON.stringify(results,null,2));
