// RUN=judique-village-browser.mjs VIEWS="mabou|x=1 desktop|area=judique&at=617128,5081470,350 low|area=judique&q=low&at=617128,5081470,350" tools/yard-shots.sh 1600 900
// The centre and north approach build separately on Highway 19, within their triangle and
// draw ceilings for desktop and LOW, the replaced baked boxes are gone, and the solids block the real vehicle.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open,sleep} from './cdp.mjs';
// Keep the original 19 meshes, plus one painted batch per new building.
const CEILING={desktop:{triangles:19500,meshes:19},low:{triangles:10600,meshes:19}};
const PLACES=['church','music','hall','mansard','store','garage','cottage','lodge'];
const [out,...urls]=process.argv.slice(2);
// Load the northern pair independently so the test does not inherit central buildings.
for(const source of urls.filter(url=>new URL(url).searchParams.get('area')==='judique')){
 const north=new URL(source);
 north.searchParams.set('at','617206,5082644,15');
 north.searchParams.set('name','north-'+north.searchParams.get('name'));
 urls.push(north.href);
}
for(const url of urls){
 const page=await open(url);
 try {
  await page.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  await page.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__villageTexts=[];for(const k of ['fillText','strokeText']){const orig=CanvasRenderingContext2D.prototype[k];CanvasRenderingContext2D.prototype[k]=function(t,...a){window.__villageTexts.push(String(t));return orig.call(this,t,...a);};}`});
  await page.navigate(url);
  const params=new URL(url).searchParams,name=params.get('name');
  if(params.get('area')==='judique'){
   const north=name.startsWith('north-');
   const ready=north?'mmm.village?.northDone':'mmm.village?.done';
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
   assert.deepEqual(Object.keys(state.places).sort(),PLACES.map(p=>`judique-${p}`).sort());
   for(const [place,s] of Object.entries(state.places))assert.ok(s.meshes>=1&&s.meshes<=5,`${place}: one mesh per pattern`);
   assert.ok(state.triangles<=c.triangles,`${level} triangles ${state.triangles} > ${c.triangles}`);
   // Each new frontage gets a single batch. The original six keep their own draw limit.
   for(const key of ['judique-cottage','judique-lodge'])assert.equal(state.places[key].meshes,1);
   assert.ok(state.meshes-2<=c.meshes,`${level} original meshes ${state.meshes-2}`);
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
    for(const p of Object.keys(state.places))assert.ok(state.places[p].triangles<desktop.places[p].triangles,`${p}: LOW is simpler`);}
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
