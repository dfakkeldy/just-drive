// The offline download covers Mabou only, but its worker also answers for every other open page of the site (#430).
// On both sites, with no worker and with the full Mabou download installed, an online Judique page must load the real
// mail car and Mabou's manifest, and "Start where I am" must take a player who stands in Mabou to Mabou. Then, with the
// server stopped, Judique still says that it needs a connection and the saved Mabou still starts.
// PWA_BROWSER_SCRIPTS=pwa-other-area-browser.mjs tools/check-pwa.sh
import assert from 'node:assert/strict';
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {cdp,cdpFetch,sleep} from './cdp.mjs';
import {AREAS} from '../web/src/area.ts';
import {downloadBudget,downloadState,downloaded} from './pwa-test-download.mjs';
const out=resolve(process.argv[2]||'data/work/pwa'),web=String(process.env.WEB_PORT??5230),port=process.env.CDP_PORT||9429;
const rootFile=out+'/other-area-root';write(rootFile,out+'/site');
const MABOU={latitude:46.0719861794,longitude:-61.3930087328,accuracy:10};
const SITES=[
 {brand:'mail',origin:'http://127.0.0.1:'+web,version:'/version.json',judique:'/?area=judique&mode=explore',mabou:'/?area=mabou',inMabou:`new URLSearchParams(location.search).get('area')==='mabou'`},
 {brand:'just',origin:'http://justdrive.localhost:'+web,version:'/version-just.json',judique:'/judique?mode=explore',mabou:'/mabou?mode=explore',inMabou:`location.pathname==='/mabou'`},
];
const TITLE='&title=1&radio=0&mp=0&weather=clear',titled=`document.documentElement.dataset.mmmReady==='true'&&!document.getElementById('boot')&&!!document.getElementById('titleStart')`;
let server;
async function startServer(){server=spawn(process.execPath,['tools/pwa-server.mjs',rootFile,web],{stdio:'ignore'});for(let i=0;i<50;i++){try{if((await fetch(SITES[0].origin+'/version.json')).ok)return;}catch{}await sleep(100);}throw Error('server not up');}
async function stopServer(){if(server){const s=server;server=undefined;await new Promise(r=>{s.once('exit',r);s.kill();});}}
const browser=await cdp((await(await cdpFetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl).catch(()=>null)??assert.fail('no browser endpoint');
async function command(c,method,params){const r=await c.send(method,params);assert.ok(!r.error,method+' '+JSON.stringify(r.error));return r.result;}
async function open(context,url){
 const {targetId}=await command(browser,'Target.createTarget',{url:'about:blank',browserContextId:context});
 const list=await(await cdpFetch(`http://127.0.0.1:${port}/json/list`)).json(),responses=[],requests=new Map();
 const c=await cdp(list.find(t=>t.id===targetId).webSocketDebuggerUrl,{onEvent:m=>{
  if(m.method==='Network.responseReceived'){const {url,status,fromServiceWorker}=m.params.response;responses.push({path:new URL(url).pathname,status,worker:!!fromServiceWorker});}
  if(m.method==='Network.requestWillBeSent')requests.set(m.params.requestId,new URL(m.params.request.url).pathname);
  if(m.method==='Network.loadingFailed')responses.push({path:requests.get(m.params.requestId),status:0,worker:false});
 }});
 const t={c,responses,value:async expression=>{const r=await command(c,'Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});return r.result.value;},
  until:async(expression,what,ms=120000)=>{const end=Date.now()+ms;while(Date.now()<end){try{if(await t.value(expression))return;}catch(e){if(!/context|navigat/i.test(e.message))throw e;}await sleep(200);}throw Error('timeout: '+what+' '+await t.value(`JSON.stringify({url:location.pathname+location.search,boot:document.getElementById('boot')?.textContent,status:document.getElementById('startHereStatus')?.textContent,text:document.body.innerText.slice(0,200)})`));},
  go:async url=>{responses.length=0;c.logs.length=0;await command(c,'Page.navigate',{url});},
  shot:async name=>write(`${out}/${name}.png`,Buffer.from((await command(c,'Page.captureScreenshot',{format:'png'})).data,'base64')),
  close:async()=>{await command(browser,'Target.closeTarget',{targetId});c.close();}};
 await command(c,'Page.enable');await command(c,'Network.enable');await command(c,'Page.bringToFront');
 await command(c,'Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
 if(url)await t.go(url);return t;
}
const pass=label=>console.log('PASS '+label),rows=[];
const answers=(t,path)=>t.responses.filter(r=>r.path===path);
async function judique(site,context,installed){
 const label=`${site.brand} ${installed?'with the Mabou download':'clean browser'}`,t=await open(context);
 await command(t.c,'Emulation.setGeolocationOverride',MABOU);
 await t.go(site.origin+site.judique+TITLE+'&q=high&vehicle=car');
 await t.until(titled+`&&!!document.getElementById('titleStartHere')`,'Judique title');
 assert.equal(await t.value('!!navigator.serviceWorker.controller'),installed,label+' control');
 const car=answers(t,'/models/mail-car.glb');
 assert.deepEqual(car,[{path:'/models/mail-car.glb',status:200,worker:installed}],label+' car model');
 const warned=()=>t.c.logs.filter(l=>/Blender mail car (?:did not load|could not be built)/.test(l));
 assert.deepEqual(warned(),[],label+' keeps the real car');pass(label+': Judique loads the real mail car online');
 await t.shot(`other-area-${site.brand}-${installed?'installed':'clean'}`);
 // The land itself is read once for this page, and Mabou's manifest only on the tap.
 assert.deepEqual(answers(t,'/terrain/manifest.json'),[]);
 await t.value(`document.getElementById('titleStartHere').click()`);
 await t.until(`${site.inMabou}&&document.documentElement.dataset.mmmReady==='true'&&!!document.getElementById('title')?.hidden`,'arrival in Mabou');
 const manifest=answers(t,'/terrain/manifest.json');assert.ok(manifest.length>=2,'the lookup, then the arriving page');
 assert.ok(manifest.every(r=>r.status===200&&r.worker===installed),label+' '+JSON.stringify(manifest));
 assert.equal(await t.value(`sessionStorage.getItem('mmm.start-here')`),null,'the point is used once');
 assert.equal(await t.value(`document.getElementById('startHereStatus')?.textContent??''`),'','no refusal');
 assert.ok(t.responses.every(r=>r.status!==409),label+' no 409 at any time');
 assert.equal(await t.value(`!!document.getElementById('offlineUpdate')`),false,'no update notice');assert.deepEqual(warned(),[]);
 const speed=/^\s*\d+\s*km\/h\s+/;await t.until(`${speed}.test(document.getElementById('hud')?.innerText??'')`,'road name on the display',30000);
 const road=(await t.value(`document.getElementById('hud').innerText`)).replace(speed,'').split(/ {3}|\n/)[0].trim();
 pass(`${label}: "Start where I am" from Judique starts in Mabou on ${road}`);
 rows.push({site:site.brand,installed,car,manifest,road});await t.close();return road;
}
try{
 await startServer();
 for(const site of SITES){
  const context=async()=>{const {browserContextId}=await command(browser,'Target.createBrowserContext');await command(browser,'Browser.grantPermissions',{origin:site.origin,browserContextId,permissions:['geolocation']});return browserContextId;};
  const clean=await context(),cleanRoad=await judique(site,clean,false);await command(browser,'Target.disposeBrowserContext',{browserContextId:clean});
  const installed=await context(),index=JSON.parse(read(out+'/site'+JSON.parse(read(out+'/site'+site.version)).index));
  // A Judique tab that is open before the download is claimed by the new worker without a reload.
  const early=await open(installed,site.origin+site.judique+TITLE+'&q=low');await early.until(titled,'early Judique title');
  assert.equal(await early.value('!!navigator.serviceWorker.controller'),false);
  const mabou=await open(installed,site.origin+site.mabou+TITLE+'&q=low');await mabou.until(titled+`&&!!document.getElementById('offlineStart')&&!document.getElementById('offlineStart').disabled`,'Mabou title');
  await mabou.value(`document.getElementById('offlineStart').click()`);
  const end=Date.now()+downloadBudget(index);let state=false;while(!state&&Date.now()<end){state=await mabou.value(downloadState);await sleep(300);}downloaded(state);
  pass(site.brand+': full Mabou download installed');await mabou.close();
  await early.until('!!navigator.serviceWorker.controller','the worker claims the open tab',10000);
  assert.deepEqual(await early.value(`Promise.all(['/models/mail-car.glb','/terrain/manifest.json'].map(p=>fetch(p).then(r=>r.status)))`),[200,200],'the claimed tab reads the shared files');await early.close();
  const files=`(async()=>{const out=[];for(const n of (await caches.keys()).sort())for(const r of await(await caches.open(n)).keys()){const p=new URL(r.url).pathname;if(!p.startsWith('/__mmm_'))out.push(n+p);}return out.sort();})()`;
  const probe=await open(installed,site.origin+'/version.json'),before=await probe.value(files);
  assert.equal(await judique(site,installed,true),cleanRoad,'the same road with and without the download');
  // Every other place, driving: land, traffic, models and radio all load with no refusal.
  for(const {id} of AREAS.filter(a=>!['mabou','judique','fixture'].includes(a.id))){
   const t=await open(installed,site.origin+site.judique.replace('judique',id)+TITLE.replace('&radio=0','')+'&q=low&vehicle=car');await t.until(titled,id+' title');
   assert.equal(await t.value('!!navigator.serviceWorker.controller'),true);
   await t.value(`document.getElementById('titleStart').click();dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',bubbles:true}))`);
   await t.until(`parseInt(document.getElementById('hud')?.innerText)>20`,id+' drives',30000);await sleep(1500);
   assert.deepEqual(t.responses.filter(r=>r.status===409),[],id+' is never refused a file');assert.ok(answers(t,'/models/mail-car-low.glb').some(r=>r.status===200),id+' car');
   assert.equal(await t.value(`!!document.getElementById('offlineUpdate')`),false);await t.close();
  }
  pass(site.brand+': the five other places drive online with the download installed');
  assert.deepEqual(await probe.value(files),before,'online play in another area changes no saved file');
  assert.ok(before.length>=index.files.length&&before.every(p=>!p.includes('/areas/')),'only Mabou and shared files are saved');await probe.close();
  await stopServer();
  const offline=await open(installed);await command(offline.c,'Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await offline.go(site.origin+site.judique+TITLE);
  await offline.until(`document.getElementById('offlineAreaConnection')?.textContent==='This area needs a connection.'`,'Judique offline message',20000);pass(site.brand+': Judique offline says that it needs a connection');
  await offline.go(site.origin+site.mabou+TITLE+'&q=high&vehicle=car');await offline.until(titled,'offline Mabou');
  const car=answers(offline,'/models/mail-car.glb');assert.ok(car.length===1&&car[0].status===200&&car[0].worker,JSON.stringify(car));
  assert.ok(answers(offline,'/terrain/manifest.json').every(r=>r.status===200&&r.worker));
  assert.ok(!offline.c.logs.some(l=>/Blender mail car (?:did not load|could not be built)/.test(l)));pass(site.brand+': saved Mabou starts offline with its own car');
  await offline.close();await command(browser,'Target.disposeBrowserContext',{browserContextId:installed});await startServer();
 }
 write(out+'/other-area.json',JSON.stringify(rows,null,2));
}finally{browser.close();await stopServer();}
