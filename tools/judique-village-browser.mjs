// RUN=judique-village-browser.mjs VIEWS="mabou|x=1 desktop|area=judique&at=617128,5081470,350 low|area=judique&q=low&at=617128,5081470,350" tools/yard-shots.sh 1600 900
// The centre and north approach build separately on Highway 19, within their triangle and
// draw ceilings for desktop and LOW, the replaced baked boxes are gone, and the solids block the real vehicle.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open,sleep} from './cdp.mjs';
// Keep the original 19 meshes, plus one painted batch per new building.
const CEILING={desktop:{triangles:19500,meshes:19},low:{triangles:10600,meshes:19}};
const PLACES=['church','music','hall','mansard','store','garage','cottage','lodge','fireHall','metalHall'];
const CENTRAL=['kelticBend','kelticSouthLawns','gardenLawns','highwayLawns','lauchlinLawns','hallLawns','orchard'];
const EAST=['hallLawns','orchard','poplars','birches','eastLawns'];
const YARDS=new Set([...CENTRAL,...EAST].map(name=>'judique-'+name));
const OUTER={
 intervaleSpruce:{at:[1055.61,5814.49,140],
   roofs:[[1067.61,5781.41],[1095.74,5803.65]],min:[4.86,4.85]},
 intervaleLoop:{at:[1586.3,6061.47,335],extra:['intervaleStone'],
   roofs:[[1575,6100.27]],min:[5.21]},
 intervaleStone:{at:[1807.93,6214.25,312],extra:['intervaleLoop'],
   roofs:[[1789.55,6236.23],[1778.7,6225.95]],min:[3.85,2.55]},
 twoGables:{at:[2312.96,4278.96,281],extra:['brickHill'],desktop:['chimneyLawn','cedarDrive'],
   roofs:[[2270.64,4306.3],[2273.8,4329.64],[2343.1,4239.4]],min:[5.2,3.7,2.35]},
 brickHill:{at:[2271.78,4429.81,76],extra:['twoGables','chimneyLawn','cedarDrive'],desktop:['lastHip'],
   roofs:[[2327.9,4407.1],[2325.51,4416.5],[2295.53,4457.29]],min:[6.2,3.9,3.56]},
 chimneyLawn:{at:[2208.47,4594.02,76],extra:['twoGables','brickHill','cedarDrive','lastHip'],
   roofs:[[2236,4593.5],[2176.42,4627.4]],min:[6,3.4]},
 cedarDrive:{at:[2193.24,4693.36,281],extra:['brickHill','chimneyLawn','lastHip'],desktop:['twoGables'],
   roofs:[[2159.38,4693.01],[2157.86,4723.86],[2225.18,4837.93],[2233.22,4854.32]],min:[4.26,3.85,5,2.2]},
 forkLawn:{at:[12499.57,-6025.78,214],roofs:[[12483.43,-6048.84]],min:[5]},
 pineDrive:{at:[12126.89,-5452.81,49],extra:['mapleLawn','stallDrive','lastGable'],
   roofs:[[12206.1,-5470.43],[12217.5,-5443.5],[12146.46,-5421.58],[12175.21,-5426.41],[12109.1,-5391.9]],min:[5.5,3,4.5,4,3]},
 stallDrive:{at:[12062.68,-5378.78,47],extra:['mapleLawn','pineDrive','lastGable'],
   roofs:[[12084.58,-5364.75],[12066.2,-5357.68],[12075.62,-5352.15],[11983.25,-5247.25]],min:[4,2.5,2.5,5]},
 flyerMarsh:{extra:['westDrive'],desktop:['dormerLawn'],at:[563.5,3722.4,293],roofs:[[522.38,3729.83],[533.34,3748.33]]},
 standDrive:{at:[108,-428,268],roofs:[[96.82,-427.9]]},
 westEaves:{extra:['bayLawn','porchLawn'],at:[92,570,235],roofs:[[7.2,374.1],[30.18,465.64],[56.33,507.28],[125.75,752.57]]},
 glendaleParish:{extra:['glendaleField','glendaleLoop'],at:[13130.48,-5715.84,126],roofs:[[13203.34,-5776.26],[13024.1,-5813.56],[13263.57,-5748.61]]},
 westClearing:{at:[770.58,-6842.83,281],roofs:[[745.5,-6829.5]]},
 moidartLawn:{at:[13711.66,-8774.63,216],extra:['mapleRise'],desktop:['riversideBank'],
   roofs:[[13627.41,-8872.6]],min:[4.7]},
 mapleRise:{at:[13831.37,-8810.36,44],extra:['moidartLawn'],
   roofs:[[13995.31,-8668.28],[13985.2,-8657.28]],min:[6.4,3.2]},
 riversideBank:{at:[13361.62,-8698.78,41],extra:['moidartLawn'],roofs:[[13406.58,-8645.24],[13419.15,-8635.54]]},
 cornerSpruce:{at:[1141.2,-5853.34,353],roofs:[[1139.9,-5829.7],[1155.65,-5837.65]]},
 lookoff:{at:[1081.06,-8348.29,251],roofs:[[1070.4,-8361.5],[1060.93,-8345.74]]},
 shorePeaks:{at:[-1635.12,6648.8,80],extra:['shoreGarden'],
   roofs:[[-1671.21,6743.12],[-1532.85,6607.2],[-1511.3,6607.6]],min:[7,8,2.8]},
 shoreDrive:{at:[-1380.04,5947.28,55],extra:['shoreReturn','shoreWhite'],
   roofs:[[-1372,5979.8],[-1337.8,5934.3],[-1509.12,6108.5],[-1343.15,5842.49]],min:[3.3,4.5,8,8]},
 shoreCrest:{at:[-1225.47,5351.93,157],extra:['shoreField'],roofs:[[-1219.9,5467.4],[-1175.43,5227.02]],min:[8,7]},
 shoreBirches:{at:[508.71,4655.04,14],roofs:[[472,4692],[544.4,4671.5],[558.35,4669]],min:[5,5.5,6.3]},
 riverBend:{at:[1126.7,1517.6,320],roofs:[[1067.3,1598.8],[1162.2,1571.8]]},
 hillClearing:{at:[1154,3390,304],roofs:[[1138.6,3403.3],[1129.9,3382.6]]},
 cedarLane:{at:[1819,3635,11],extra:['hillGarden'],roofs:[[1830.6,3675.4],[1812.3,3659.2]],min:[5,4]},
 hillGarden:{at:[1677,3662,191],extra:['cedarLane'],roofs:[[1673.86,3605.53],[1662.8,3607.1],[1673,3611.7]],min:[7.9,4.7,6.2]},
};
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
 const hill=new URL(source);
 hill.searchParams.set('at','617397,5083246,111');
 hill.searchParams.set('name','hill-'+hill.searchParams.get('name'));
 urls.push(hill.href);
 for(const [yard,{at:[e,n,h]}] of Object.entries(OUTER)){
  const lane=new URL(source);
  lane.searchParams.set('at',[617000+e,5080000+n,h].join(','));
  lane.searchParams.set('name',yard+'-'+lane.searchParams.get('name'));
  urls.push(lane.href);
 }
}
for(const url of urls){
 const page=await open(url);
 try {
  await page.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  await page.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__villageTexts=[];for(const k of ['fillText','strokeText']){const orig=CanvasRenderingContext2D.prototype[k];CanvasRenderingContext2D.prototype[k]=function(t,...a){window.__villageTexts.push(String(t));return orig.call(this,t,...a);};}`});
  await page.navigate(url);
  const params=new URL(url).searchParams,name=params.get('name');
  if(params.get('area')==='judique'){
   const north=name.startsWith('north-'),field=name.startsWith('field-'),hill=name.startsWith('hill-');
   const yard=Object.keys(OUTER).find(k=>name.startsWith(k+'-'));
   const glendale=yard==='glendaleParish';
   const match=OUTER[yard],low=params.get('q')==='low';
   const required=match?[yard,...(match.extra??[]),...(low?[]:match.desktop??[])]
     :hill?['hillsdaleJunction','westGables','westDrive','dormerLawn']:north?[]:field?EAST:CENTRAL;
   const gate=yard||hill?'!!mmm.village':north?'mmm.village?.northDone':field?'mmm.village?.fieldDone':'mmm.village?.done';
   const ready=gate+' && document.documentElement.dataset.mmmReady==="true" && '+JSON.stringify(required)+'.every(k=>mmm.village.group.getObjectByName("judique-"+k))';
   for(let i=0;i<180&&!await page.read(ready);i++)await sleep(500);
   assert.ok(await page.read(ready),name+' nearby places built');
   const state=await page.read(`(()=>{const v=mmm.village,places={};let meshes=0,triangles=0;const maps=new Set();
    for(const g of v.group.children.filter(c=>!c.isMesh)){let m=0,t=0;g.traverse(o=>{if(o.isMesh){m++;t+=o.geometry.attributes.position.count/3;maps.add(o.material.map?.uuid??'paint');}});places[g.name]={meshes:m,triangles:t};meshes+=m;triangles+=t;}
    return {places,meshes,triangles,maps:maps.size,solids:v.site.solids.length,counted:v.triangles};})()`);
   console.log(name,'measured',JSON.stringify(state));
   const level=params.get('q')==='low'?'low':'desktop',c=CEILING[level];
   const roofCheck=async points=>page.read(`(()=>{
    const v=mmm.village;
    return ${JSON.stringify(points)}.map(([e,n])=>{
     const {x,z}=v.site.world(e,n),h=v.roofAt(x,z),ground=mmm.terrain.constructionHeightAt(x,z);
     return h===-Infinity?null:h-ground;
    });
   })()`);
   if(yard){
    const {roofs,at}=OUTER[yard];
    assert.deepEqual(Object.keys(state.places).sort(),required.map(k=>'judique-'+k).sort());
    assert.equal(state.meshes,required.length);
    assert.equal(state.counted,state.triangles);
    const stop=yard==='lookoff';
    if(yard==='flyerMarsh'){
     assert.ok(state.places['judique-flyerMarsh'].triangles<=(level==='low'?630:1210));
     assert.ok(state.places['judique-westDrive'].triangles<=(level==='low'?395:670));
    }
    else if(match.min)for(const id of required){
     assert.ok(state.places['judique-'+id].triangles<=(id==='shoreDrive'?(low?440:800):(low?375:590)));
    }
    else if(yard==='westEaves')assert.ok(state.triangles<=(level==='low'?600:1200));
    else if(glendale)assert.ok(state.triangles<=(level==='low'?780:1200));
    else assert.ok(state.triangles<=(stop?(level==='low'?640:1450):(level==='low'?440:800)));
    const surveyed=[...roofs,at].map(([e,n])=>[617000+e,5080000+n]);
    const heights=await roofCheck(surveyed);
    if(match.min){
     assert.equal(heights.length, match.min.length+1);
     assert.ok(heights.at(-1)===null && match.min.every((h,i)=>heights[i]>=h),yard+' has solid roofs and open road '+JSON.stringify(heights));
    }
    else if(yard==='flyerMarsh')assert.ok(heights[0]>3&&heights[1]>2.6&&heights[2]===null,'marsh shelter, kiosk and through lane');
    else if(yard==='westEaves')assert.ok(heights[0]>9&&heights[1]>4&&heights[1]<5.5&&heights[2]>8&&heights[3]>9&&heights[4]===null,'porch, workshop, tall gable, bay and clear highway');
    else if(yard==='standDrive')assert.ok(heights[0]>2.7&&heights[0]<3.5&&heights[1]===null,'small stand and clear road');
    else if(stop)assert.ok(heights[0]>3&&heights[1]===null&&heights[2]===null,'the shelter has a roof, the panels and lane do not');
    else if(glendale)assert.ok(heights[0]>16&&heights[1]>6&&heights[1]<9&&heights[2]>7&&heights[2]<9&&heights[3]===null,'bell tower, hall, hipped roof and highway');
    else if(yard==='westClearing')assert.ok(heights[0]>3.6&&heights[0]<4.6&&heights[1]===null,'low gable and unobstructed highway');
    else if(yard==='riversideBank')assert.ok(heights[0]>5&&heights[1]>3&&heights[1]<4.5&&heights[2]===null,'house, garage and through lane');
    else if(yard==='cornerSpruce')assert.ok(heights[0]>7&&heights[1]>2.1&&heights[1]<3.5&&heights[2]===null,'high gable, low shed and clear road');
    else assert.ok(heights[0]>3.3&&heights[1]>4.5&&heights[2]===null, 'roofs and clear road at '+yard);
    const contacts=await page.read(`(()=>{
     const v=mmm.village;
     return ${JSON.stringify(surveyed)}.map(([e,n])=>{
      const {x,z}=v.site.world(e,n),car={x,z,vx:0,vz:0,speed:0,heading:0};
      v.resolveSolids(car);
      return Math.hypot(car.x-x,car.z-z)>0.1;
     });
    })()`);
    assert.deepEqual(contacts,[...roofs.map(()=>true),false],'contact at the structures and clear road at '+yard);
    assert.deepEqual(page.errors,[]);
    await page.shot(out+'/'+name+'.png');
    continue;
   }
   if(hill){
    assert.deepEqual(Object.keys(state.places).sort(),required.map(k=>'judique-'+k).sort());
    assert.equal(state.meshes,required.length);
    assert.ok(state.places['judique-hillsdaleJunction'].triangles<=(level==='low'?340:750));
    for(const id of ['westGables','westDrive','dormerLawn'])assert.ok(state.places['judique-'+id].triangles<=(level==='low'?395:670));
    const west=await roofCheck([[617330.45,5083253.01],[617366.42,5083290.62],[617434.4,5083454.1],[617442,5083477.46],[617396,5083247],[617373.27,5083345.58],[617361.05,5083322.58]]);
    assert.ok(west[0]>8&&west[1]>5&&west[2]>4.5&&west[3]>3.5&&west[4]===null&&west[5]>8&&west[6]>6,'two higher homes, low dormer, garage and clear highway');
    const h=await roofCheck([[617430.3,5083267.5],[617478.3,5083230.6],[617398,5083245]]);
    assert.ok(h[0]>=5.5&&h[1]>7&&!h[2],'Hillsdale roof heights and open side road');
    const hit=await page.read(`(()=>{
     const v=mmm.village,{x,z}=v.site.hillsdale,car={x,z,vx:0,vz:0,speed:0,heading:0};
     v.resolveSolids(car);return Math.hypot(car.x-x,car.z-z);
    })()`);
    assert.ok(hit>0.1,'the corner house blocks the vehicle even beyond village reach');
    assert.deepEqual(page.errors,[]);
    await page.shot(out+'/'+name+'.png');
    continue;
   }
   if(north){
    assert.deepEqual(Object.keys(state.places).sort(),['judique-shop','judique-workshop']);
    assert.equal(state.meshes,2);
    assert.equal(state.triangles,state.counted);
    assert.ok(state.triangles<=(level==='low'?700:1400));
    assert.equal(await page.read('mmm.village.group.children.filter(o=>o.isMesh).length'),0);
    const hits=await page.read(`(()=>{
     const site=mmm.village.site;
     return [[617148.34,5082552.54],[617170.85,5082729.26],[617196.8,5082736.18]].map(([e,n])=>{
      const {x,z}=site.world(e,n),car={x,z,heading:0,vx:0,vz:0,speed:0};
      mmm.village.resolveSolids(car);
      return Math.hypot(x-car.x,z-car.z)>0.1;
     });
    })()`);
    assert.deepEqual(hits,[true,true,false]);
    const roofs=await roofCheck([[617170.85,5082729.26],[617196.8,5082736.18]]);
    assert.ok(roofs[0]>5.6&&roofs[1]===null,'measured barrel roof and open lot');
    assert.deepEqual(page.errors,[]);
    await page.shot(out+'/'+name+'.png');
    continue;
   }
   const yards=Object.entries(state.places).filter(([name])=>YARDS.has(name));
   for(const [name,g] of yards)assert.equal(g.meshes,1,name+' one paint batch');
   const yardTriangles=yards.reduce((n,[,g])=>n+g.triangles,0);
   assert.ok(yardTriangles<=(level==='low'?4650:9200),'landscaped yard budget');
   assert.equal(state.counted,state.triangles);
   // The surveyed poplars and birches are native trees. Check their actual world transforms.
   const planted=await page.read(`(()=>{
    const s=mmm.village.site,trees=mmm.trees;
    const wanted=${JSON.stringify(field?[[506,1486],[631,1511],[703,1520],[502,1501]]:[[194,1342],[254,1462.6],[16.7,1492.3],[210,1569]])};
    const nearby=[];
    for(const t of trees.contactTiles.values())if(t!=='loading')for(const b of t.batches){
     for(let i=0;i<b.matrices.length;i+=16)nearby.push([b.matrices[i+12],b.matrices[i+14],b.matrices[i+13],b.matrices[i+5]]);
    }
    return wanted.map(([e,n])=>{
     const {x,z}=s.world(617000+e,5080000+n);
     const found=nearby.filter(([u,v])=>Math.hypot(u-x,v-z)<0.03);
     const tree=s.planting.find(p=>Math.hypot(p.x-x,p.z-z)<.03);
     const ground=mmm.terrain.heightAt(x,z);
     return found.length===1&&tree&&ground!==null&&Math.abs(found[0][2]-ground+.25)<.05&&Math.abs(found[0][3]-tree.height)<.01;
    });
   })()`);
   assert.deepEqual(planted,[true,true,true,true],'one tree or shrub with its ground pivot and visible height');
   const tops=await roofCheck(field?[[617593.5,5081520],[617694.66,5081544]]:[[617195.6,5081351.8],[617326.96,5081488.85]]);
   assert.ok(tops.every(h=>h>3.5),'the drone sees the roofs that are drawn');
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
   assert.deepEqual(Object.keys(state.places).filter(p=>p!=='judique-fieldHouse'&&!YARDS.has(p)).sort(),PLACES.map(p=>`judique-${p}`).sort());
   for(const [place,s] of Object.entries(state.places))assert.ok(s.meshes>=1&&s.meshes<=5,`${place}: one mesh per pattern`);
   assert.ok(state.triangles-yardTriangles<=c.triangles,`${level} triangles ${state.triangles} > ${c.triangles}`);
   // Each new frontage gets a single batch. The original six keep their own draw limit.
   for(const key of ['judique-cottage','judique-lodge','judique-fireHall','judique-metalHall'])assert.equal(state.places[key].meshes,1);
   const original=state.meshes-yards.length-4-(fieldHouse?.meshes??0);
   assert.ok(original<=c.meshes,`${level} original meshes ${original}`);
   for(let i=0;i<100&&await page.read('mmm.terrain.paved?.pending');i++)await sleep(100);
   const lots=await page.read(`[[617335,5081425],[617291,5081411],[617283,5081429],[617405,5081491],[617117,5081639],[617307,5081449],[617327,5081453],[617249,5081453]].map(([e,n])=>{
    const {x,z}=mmm.village.site.world(e,n);return mmm.terrain.paved.lotClassAt(x,z);
   })`);
   assert.deepEqual(lots,[1,2,0,2,0,0,2,1],'hall, ditch, drives, mansard fork, orchard, corrected entrance and loop');
   const wiring=await page.read(`(()=>{
    const p=mmm.props,site=mmm.village.site,data=p.data;
    const span=[...p.cells.values()].flatMap(c=>c.wires).some(w=>w.b!==undefined&&
      data.poles[w.a].road===39&&data.poles[w.a].n===6&&data.poles[w.b].road===39&&data.poles[w.b].n===8);
    const ends=data.serviceDrops.filter(d=>[1,2,8,10,65,236,249,251,267,277,283,291,294,299,303,306,318,327,328,909,925,934,941,943,945,947,948,951,952,958,982,988].includes(d.building));
    const keltic=[...p.cells.values()].flatMap(c=>c.wires).filter(w=>data.poles[w.a].road===61);
    const leads=keltic.filter(w=>w.drop).map(w=>w.drop.building).sort((a,b)=>a-b);
    const line=keltic.filter(w=>w.b!==undefined).map(w=>[data.poles[w.a].n,data.poles[w.b].n]).sort((a,b)=>a[0]-b[0]);
    return [data.poles.some(t=>site.excludesPole(t.x,t.y)),span,ends.filter(d=>d.ground===null).length,leads,line];
   })()`);
   assert.deepEqual(wiring.slice(0,3),[false,true,32],'the forecourt stays open, the line spans it and all 32 wires end on the models');
   assert.deepEqual(wiring[3],[10,65,236,244,249,251,267,277,283,291,306,909,922,925,934,947],'all Keltic drops remain connected');
   assert.deepEqual(wiring[4],[[0,1],[1,1.5],[1.5,2],[2,3],[3,3.5],[3.5,3.75],[3.75,4],[4,4.5],[4.5,5]],'Keltic spans follow the new poles in order');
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
    for(const p of [...PLACES,...CENTRAL].map(p=>'judique-'+p))assert.ok(state.places[p].triangles<desktop.places[p].triangles,`${p}: LOW is simpler`);}
   // Check every strip. The order can change when a new house joins the area.
   // The replaced baked boxes are not drawn: a fake list with one box on each spot and one 7 m away keeps only the far ones.
   const kept=await page.read(`(()=>{const spots=[[617126.6,5081683.9],[617075,5081537],[617029.3,5081588.6],[617145.3,5081641.7],[617107.2,5081472.6],[617181.4,5081286]];
    const list=spots.flatMap(([x,y],i)=>[{id:i*2,x,y},{id:i*2+1,x:x+7,y}]);return mmm.village.site.buildings(list).map(b=>b.id%2);})()`);
   assert.deepEqual(kept,[1,1,1,1,1,1]);
   const contacts=await page.read(`(()=>{const s=mmm.village.site,v=mmm.vehicle,saved={x:v.x,z:v.z,heading:v.heading,vx:v.vx,vz:v.vz,speed:v.speed};let tested=0;
    try{for(const solid of s.solids){const x=solid.x+Math.sin(solid.heading)*solid.half*.85,z=solid.z-Math.cos(solid.heading)*solid.half*.85;Object.assign(v,{x,z,vx:0,vz:0,speed:0});mmm.village.resolveSolids(v);if(Math.hypot(v.x-x,v.z-z)<.1)throw Error('a Judique solid did not block the vehicle at '+[x,z,v.heading]);tested++;}}
    finally{Object.assign(v,saved);}return tested;})()`);
   assert.ok(contacts>=6);
   assert.equal(contacts,state.solids);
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
