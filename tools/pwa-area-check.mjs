// Approved Mabou-only release: other ready areas are connection-only, not silently saved.
import assert from 'node:assert/strict';
import {harness,source} from './pwa-harness.mjs';
async function test(code){
 const h=await harness(code),a=h.build('A');await h.nav('a');await h.message('start','a');await h.flush();
 h.routes.set('/areas/judique/manifest.json',new Response('judique online'));h.routes.set('/areas/porthood/manifest.json',new Response('porthood online'));
 for(const id of ['judique','porthood']) {
  const online=await h.nav(id,'?area='+id);assert.equal(online.response.status,200);assert.equal(await(await h.get('/areas/'+id+'/manifest.json',id)).text(),id+' online');
  h.routes.set('/audio/song.mp3',new Response('online shared radio'));assert.equal(await(await h.get('/audio/song.mp3',id,{},'')).text(),'online shared radio','other-area radio uses the connection');
  h.network(false);const offline=await h.nav(id+'-offline','?area='+id);assert.equal(offline.response.status,503);assert.match(offline.body,/This area needs a connection/);assert.ok(!offline.body.includes(a.appUrl),'never substitute the Mabou game for another area');h.network(true);
 }
 for(const [name,bin]of h.bins)if(name.includes('data-'))assert.ok([...bin.keys()].every(p=>!p.startsWith('/areas/')),'no other-area data stored');
 assert.equal(await(await h.get('/audio/song.mp3','a')).text(),'0123456789','online area audio never overwrites the saved Mabou song');
 h.network(false);assert.ok((await h.nav('mabou','?area=mabou')).body.includes(a.appUrl),'saved Mabou remains playable');
}
await test(source);console.log('PASS two ready online-only areas, honest offline response, no saved other-area files, Mabou retained');
async function dispatch(code){for(const online of [true,false]) {const h=await harness(code);h.network(online);for(const area of ['judique','porthood']){let answered=false;h.listeners.fetch({request:{url:'https://game.test/areas/'+area+'/8/0_0.png',method:'GET',mode:'cors'},respondWith:p=>{answered=true;Promise.resolve(p).catch(()=>{});}});assert.equal(answered,false);}}}
await dispatch(source);console.log('PASS other-area tile requests never enter offline handling, online or offline');
// The offline download registers one worker for the whole address, so it also answers for open pages in other areas.
// Their shared files (the car models, Mabou's manifest for "Start where I am") come from the network, never a 409.
// The built worker starts with the list of Just Drive addresses (tools/build-pwa.mjs), so the check adds one.
const SHARED=['/models/mail-car.glb','/models/mail-car-low.glb','/terrain/manifest.json','/audio/song.mp3'];
async function online(code){for(const [origin,address] of [['https://game.test','?area=judique'],['https://justdrive.game.test','judique'],['https://justdrive.game.test','judique-1884']]) {
 const just=origin.includes('justdrive'),built=just?"const JUST_AREAS=['mabou','judique','judique-1884'],JUST_ALIASES={'judique-1884':'judique'};\n"+code:code;
 const h=await harness(built,{origin}),publish=(label,data)=>{const b=h.build(label,data);h.routes.set('/version-just.json',new Response(JSON.stringify(b.v)));return b;};
 const mabou=just?'mabou':'?area=mabou',a=publish('A','land A');h.live.set('early',origin+'/'+address);
 if(just)h.routes.set('/mabou',h.routes.get('/').clone());
 await h.nav('a',mabou);await h.message('start','a');await h.flush();
 for(const path of SHARED)h.routes.set(path,new Response('live '+path));
 h.routes.set('/terrain/tile.bin',new Response('live tile'));h.routes.set('/'+(just?address:''),new Response('<title>Judique</title>'));
 const stored=()=>JSON.stringify([...h.bins].map(([name,bin])=>[name,[...bin.keys()].sort()]).sort());
 const page=await h.nav('judique',address);assert.equal(page.response.status,200);assert.ok(!page.body.includes(a.appUrl),'the live page, not the saved shell');await h.flush();
 const before=stored();
 // 'early' was open before the download: the worker claims it with no navigation of its own.
 for(const id of ['judique','early'])for(const path of SHARED) {
  const r=await h.get(path,id,{},'');assert.equal(r.status,200,address+' '+path);assert.equal(await r.text(),'live '+path,'the live file, never the saved one');
 }
 assert.equal(stored(),before,'an online page writes nothing into the saved Mabou download');
 assert.ok(!h.messages.some(m=>['judique','early'].includes(m.id)&&m.type==='version-unavailable'),'no update notice for an online page');
 // Only a game page in another area is let past. These keep the strict answer.
 h.live.set('mabou-legacy',origin+'/'+mabou);assert.equal((await h.get('/terrain/manifest.json','mabou-legacy',{},'')).status,409,'a Mabou page with no identity must restart');
 h.live.set('other-page',origin+'/help/');assert.equal((await h.get('/terrain/manifest.json','other-page',{},'')).status,409,'not a game page');
 assert.equal((await h.get('/models/mail-car.glb','judique',{},'f'.repeat(64))).status,409,'a page that names an unknown build is refused');
 assert.equal((await h.get('/models/mail-car.glb','a')).status,409,'the saved Mabou page still refuses a file outside its version');
 assert.equal(await(await h.get('/terrain/tile.bin','a')).text(),'land A','the saved Mabou page keeps its own land');
 // A bare trip link loads West Bay. One that was open before the download is an online page too.
 h.live.set('trip',origin+'/?trip=quarry');for(const path of SHARED)assert.equal(await(await h.get(path,'trip',{},'')).text(),'live '+path,'a trip opened from its short link');
 h.live.set('trip-mabou',origin+'/?trip=quarry&area=mabou');assert.equal((await h.get('/terrain/manifest.json','trip-mabou',{},'')).status,409,'an address that names Mabou is a Mabou page');
 h.live.set('trip-here',origin+'/?trip=paint-bull');assert.equal((await h.get('/terrain/manifest.json','trip-here',{},'')).status,409,'a trip that stays in Mabou is a Mabou page');
 // A page this worker bound to a saved version stays on it, also when its address later names another area.
 h.live.set('a',origin+'/'+address);assert.equal(await(await h.get('/terrain/tile.bin','a',{},'')).text(),'land A','a bound page never mixes versions');h.live.set('a',origin+'/'+mabou);
 h.network(false);
 await assert.rejects(h.get('/models/mail-car.glb','judique',{},''),'offline, another area has no saved copy to borrow');
 const offline=await h.nav('judique-offline',address);assert.equal(offline.response.status,503);assert.match(offline.body,/This area needs a connection/);
 assert.ok((await h.nav('mabou-offline',mabou)).body.includes(a.appUrl),'saved Mabou still starts offline');
}}
await online(source);console.log('PASS open pages in other areas read the live shared files on both sites; Mabou keeps its version, its refusals and its offline start');
if(process.argv.includes('--mutations'))for(const[name,from,to,run]of[
 ['other area guesses Mabou',"&& !mabouURL(url)) {event.respondWith(connectionNavigation(r));return;}",") {event.respondWith(navigation(event));return;}",test],
 ['a page in another area is refused the shared files (#430)',"if(from && await onlineAreaPage(from,event.clientId)) return fetch(request);",'',online],
 ['every page with no identity goes to the network',"if(!gameNavigation(url) || (mabouURL(url) && !trip)) return false;",'',online],
 ['a page that is not a game page goes to the network',"if(!gameNavigation(url) || (mabouURL(url) && !trip)) return false;","if(mabouURL(url) && !trip) return false;",online],
 ['a short trip link is taken for Mabou'," && !trip)) return false;",")) return false;",online],
 ['any trip counts as another area',"AWAY_TRIPS.includes(url.searchParams.get('trip'))","url.searchParams.has('trip')",online],
 ['a bound page leaves its version',"try {return !await binding(id);} catch {return true;}","return true;",online],
 ['other-area resource interception',"if(url.pathname.startsWith('/areas/')) return;",'',dispatch]
]){assert.ok(source.includes(from),name+' applies');let caught=false;try{await run(source.replace(from,to));}catch{caught=true;}assert.ok(caught,'escaped '+name);console.log('caught mutation:',name);}
