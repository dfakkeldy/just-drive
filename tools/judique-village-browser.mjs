// RUN=judique-village-browser.mjs VIEWS="mabou|x=1 desktop|area=judique&at=617128,5081470,350 low|area=judique&q=low&at=617128,5081470,350" tools/yard-shots.sh 1600 900
// The centre and north approach build separately on Highway 19, within their triangle and
// draw ceilings for desktop and LOW, the replaced baked boxes are gone, and the solids block the real vehicle.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open,sleep} from './cdp.mjs';
// Keep the original 19 meshes, plus one painted batch per new building.
const CEILING={desktop:{triangles:19500,meshes:19},low:{triangles:10600,meshes:19}};
const PLACES=['church','music','hall','mansard','store','garage','cottage','lodge','fireHall','metalHall'];
const [out,...urls]=process.argv.slice(2);
// Load the northern pair and the playing field independently of the starting village.
for(const source of urls.filter(url=>new URL(url).searchParams.get('area')==='judique')){
 const north=new URL(source);
 north.searchParams.set('at','617206,5082644,15');
 north.searchParams.set('name','north-'+north.searchParams.get('name'));
 urls.push(north.href);
 const field=new URL(source);
 field.searchParams.set('at','617495,5081472,165');
 field.searchParams.set('name','field-'+field.searchParams.get('name'));
 urls.push(field.href);
}
for(const url of urls){
 const page=await open(url);
 try {
  await page.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  await page.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__villageTexts=[];for(const k of ['fillText','strokeText']){const orig=CanvasRenderingContext2D.prototype[k];CanvasRenderingContext2D.prototype[k]=function(t,...a){window.__villageTexts.push(String(t));return orig.call(this,t,...a);};}`});
  await page.navigate(url);
  const params=new URL(url).searchParams,name=params.get('name');
  if(params.get('area')==='judique'){
   const north=name.startsWith('north-'),field=name.startsWith('field-');
   const ready=north?'mmm.village?.northDone':field?'mmm.village?.fieldDone':'mmm.village?.done';
   for(let i=0;i<180&&!await page.read(ready);i++)await sleep(500);
   assert.ok(await page.read(ready),name+' nearby places built');
   const state=await page.read(`(()=>{const v=mmm.village,places={};let meshes=0,triangles=0;const maps=new Set();
    for(const g of v.group.children.filter(c=>!c.isMesh)){let m=0,t=0;g.traverse(o=>{if(o.isMesh){m++;t+=o.geometry.attributes.position.count/3;maps.add(o.material.map?.uuid??'paint');}});places[g.name]={meshes:m,triangles:t};meshes+=m;triangles+=t;}
    return {places,meshes,triangles,maps:maps.size,solids:v.site.solids.length,counted:v.triangles};})()`);
   console.log(name,'measured',JSON.stringify(state));
   const level=params.get('q')==='low'?'low':'desktop',c=CEILING[level];
   if(north){
    assert.deepEqual(Object.keys(state.places).sort(),['judique-shop','judique-workshop']);
    assert.equal(state.meshes,2);
    assert.equal(state.triangles,state.counted);
    assert.ok(state.triangles<=(level==='low'?700:1400));
    assert.equal(await page.read('mmm.village.group.children.filter(o=>o.isMesh).length'),0);
    const hits=await page.read(`(()=>{
     const site=mmm.village.site;
     return [[617148.34,5082552.54],[617196.8,5082736.18]].map(([e,n])=>{
      const {x,z}=site.world(e,n),car={x,z,heading:0,vx:0,vz:0,speed:0};
      mmm.village.resolveSolids(car);
      return Math.hypot(x-car.x,z-car.z)>0.1;
     });
    })()`);
    assert.deepEqual(hits,[true,true]);
    assert.deepEqual(page.errors,[]);
    await page.shot(out+'/'+name+'.png');
    continue;
   }
   const fieldHouse=state.places['judique-fieldHouse'];
   if(fieldHouse){
    assert.equal(fieldHouse.meshes,1);
    assert.ok(fieldHouse.triangles<=(level==='low'?220:640));
   }
   if(field){
    assert.ok(fieldHouse,'field house loaded on the first approach');
    const hits=await page.read(`(()=>{
     const v=mmm.village;
     return [[617546.23,5081374.89],[617476.12,5081420.51],[617472.5,5081420],[617483.18,5081320.29],[617486.8,5081320.8]].map(([e,n])=>{
      const {x,z}=v.site.world(e,n),car={x,z,heading:0,vx:0,vz:0,speed:0};
      v.resolveSolids(car);
      return Math.hypot(x-car.x,z-car.z)>0.1;
     });
    })()`);
    assert.deepEqual(hits,[true,true,false,true,false],'the uprights block the car and both goal mouths stay open');
    assert.deepEqual(page.errors,[]);
    await page.shot(out+'/'+name+'.png');
    continue;
   }
   assert.deepEqual(Object.keys(state.places).filter(p=>p!=='judique-fieldHouse').sort(),PLACES.map(p=>`judique-${p}`).sort());
   for(const [place,s] of Object.entries(state.places))assert.ok(s.meshes>=1&&s.meshes<=5,`${place}: one mesh per pattern`);
   assert.ok(state.triangles<=c.triangles,`${level} triangles ${state.triangles} > ${c.triangles}`);
   // Each new frontage gets a single batch. The original six keep their own draw limit.
   for(const key of ['judique-cottage','judique-lodge','judique-fireHall','judique-metalHall'])assert.equal(state.places[key].meshes,1);
   const original=state.meshes-4-(fieldHouse?.meshes??0);
   assert.ok(original<=c.meshes,`${level} original meshes ${original}`);
   for(let i=0;i<100&&await page.read('mmm.terrain.paved?.pending');i++)await sleep(100);
   const lots=await page.read(`[[617335,5081425],[617291,5081411],[617283,5081429],[617405,5081491],[617117,5081639]].map(([e,n])=>{
    const {x,z}=mmm.village.site.world(e,n);return mmm.terrain.paved.lotClassAt(x,z);
   })`);
   assert.deepEqual(lots,[1,2,0,2,0],'hall, gravel drive, ditch, north drive and fork on the live terrain');
   const wiring=await page.read(`(()=>{
    const p=mmm.props,site=mmm.village.site,data=p.data;
    const span=[...p.cells.values()].flatMap(c=>c.wires).some(w=>w.b!==undefined&&
      data.poles[w.a].road===39&&data.poles[w.a].n===6&&data.poles[w.b].road===39&&data.poles[w.b].n===8);
    const ends=data.serviceDrops.filter(d=>[1,2,8,10,65,958,982,988].includes(d.building));
    return [data.poles.some(t=>site.excludesPole(t.x,t.y)),span,ends.filter(d=>d.ground===null).length];
   })()`);
   assert.deepEqual(wiring,[false,true,8],'the forecourt stays open, the line spans it and all eight wires end on the models');
   assert.equal(state.counted,state.triangles);assert.equal(await page.read(`mmm.village.group.children.filter(c=>c.isMesh).length`),0,'the shader keepers go once every place is built');assert.ok(state.maps<=6,'paint, four patterns and store sign');
   const signCheck=await page.read(`(()=>{
    const v=mmm.village,signMeshes=[];
    for(const g of v.group.children){g.traverse(o=>{if(o.isMesh&&o.name.endsWith('-storeSign'))signMeshes.push({place:g.name,name:o.name,tris:o.geometry.attributes.position.count/3,w:o.material.map?.image?.width??0,h:o.material.map?.image?.height??0});});}
    return {signMeshes,texts:window.__villageTexts};
   })()`);
   assert.equal(signCheck.signMeshes.length,1,'exactly one storeSign mesh across the village');
   assert.equal(signCheck.signMeshes[0].place,'judique-store','only judique-store has a storeSign mesh');
   assert.equal(signCheck.signMeshes[0].tris,2,'storeSign mesh is 2 triangles');
   assert.equal(signCheck.signMeshes[0].w,512);assert.equal(signCheck.signMeshes[0].h,128);
   assert.ok(signCheck.texts.includes('WAYNE’S'),'WAYNE’S drawn onto store sign canvas');
   assert.ok(!signCheck.texts.some(t=>/\bICE\b/i.test(t)||/Judique General Store/i.test(t)),'no ICE or old store name drawn');
   if(level==='low'){const desktop=JSON.parse(readFileSync(`${out}/desktop.json`,'utf8'));
    for(const p of PLACES.map(p=>'judique-'+p))assert.ok(state.places[p].triangles<desktop.places[p].triangles,`${p}: LOW is simpler`);}
   // The car is set just inside the end of every fifth solid (strips of one building share their ends), as a car arrives.
   // The replaced baked boxes are not drawn: a fake list with one box on each spot and one 7 m away keeps only the far ones.
   const kept=await page.read(`(()=>{const spots=[[617126.6,5081683.9],[617075,5081537],[617029.3,5081588.6],[617145.3,5081641.7],[617107.2,5081472.6],[617181.4,5081286]];
    const list=spots.flatMap(([x,y],i)=>[{id:i*2,x,y},{id:i*2+1,x:x+7,y}]);return mmm.village.site.buildings(list).map(b=>b.id%2);})()`);
   assert.deepEqual(kept,[1,1,1,1,1,1]);
   const contacts=await page.read(`(()=>{const s=mmm.village.site,v=mmm.vehicle,saved={x:v.x,z:v.z,heading:v.heading,vx:v.vx,vz:v.vz,speed:v.speed};let tested=0;
    try{for(const solid of s.solids.filter((_,i)=>i%5===0)){const x=solid.x+Math.sin(solid.heading)*solid.half*.85,z=solid.z-Math.cos(solid.heading)*solid.half*.85;Object.assign(v,{x,z,vx:0,vz:0,speed:0});mmm.village.resolveSolids(v);if(Math.hypot(v.x-x,v.z-z)<.1)throw Error('a Judique solid did not block the vehicle');tested++;}}
    finally{Object.assign(v,saved);}return tested;})()`);
   assert.ok(contacts>=6);
   console.log(name,JSON.stringify({...state,contacts}));
   if(level==='desktop')(await import('node:fs')).writeFileSync(`${out}/desktop.json`,JSON.stringify(state));
  } else {
   assert.equal(await page.read('mmm.village'),null);
   assert.equal(await page.read(`performance.getEntriesByType('resource').filter(e=>/\\/src\\/judique-village\\.ts/.test(e.name)).length`),0,'Mabou never loads the Judique builder');
   console.log('PASS Mabou has no Judique village instance or builder load');
  }
  const file=`${out}/${name}.png`;await page.shot(file);
  assert.deepEqual(page.errors,[]);
 } finally {await page.close();}
}
console.log('PASS judique-village-browser');
