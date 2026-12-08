// Node checks for room ownership, flight UI, map heading and key help.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from '../web/node_modules/esbuild/lib/main.js';
const output = await build({ stdin: { contents: `export * from './mp/room-cards';export {Multiplayer} from './mp/index';export { SocialView } from './mp/social-view';export { RaceView } from './mp/race';export { GameView } from './mp/games';export { PerspectiveCamera } from 'three';export { Ghosts, callSignHeight } from './mp/ghosts';export { Drone, createDroneSticks, DRONE_HELP, DRONE_FREE_HELP, DRONE_FREE_TOUCH_HELP, DRONE_TOUCH_HELP } from './drone';export { MiniMap } from './minimap';export { BigMap } from './big-map';export { Radio } from './radio';`, resolveDir: new URL('../web/src/', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'cjs', logLevel: 'silent' });
const module = { exports: {} }; new Function('module','exports',output.outputFiles[0].text)(module,module.exports);
const { Multiplayer, mountRoomCard, removeRoomCard, fitRoomCards, RoomCountdown, RaceView, GameView, Drone, createDroneSticks, DRONE_HELP, MiniMap, BigMap, Radio, Ghosts, SocialView, PerspectiveCamera, callSignHeight, DRONE_TOUCH_HELP, DRONE_FREE_HELP, DRONE_FREE_TOUCH_HELP } = module.exports;
const paint = [];
const context = new Proxy({ measureText: text => ({width:text.length*6}) }, { get: (o,k) => o[k] ?? ((...args) => paint.push([k,...args])) });
class Element {
  children=[]; parentElement=null; hidden=false; open=false; id=''; textContent=''; listeners={}; dataset={}; reads=0;
  style={setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}};
  classList={values:new Set(),contains(n){return this.values.has(n);},add(n){this.values.add(n);},remove(n){this.values.delete(n);},toggle(n,on=!this.values.has(n)){on?this.values.add(n):this.values.delete(n);}};
  rect={left:1100,right:1430,top:300,bottom:820,width:330,height:520};
  constructor(tag='div'){this.tagName=tag;}
  append(...nodes){for(const n of nodes){if(typeof n==='string')continue;n.remove();n.parentElement=this;this.children.push(n);}}
  appendChild(n){this.append(n);return n;}
  add(n){this.append(n);}
  insertBefore(n,next){n.remove();n.parentElement=this;const at=this.children.indexOf(next);this.children.splice(at<0?this.children.length:at,0,n);}
  before(n){this.parentElement.insertBefore(n,this);}
  after(n){const p=this.parentElement;p.insertBefore(n,p.children[p.children.indexOf(this)+1]);}
  remove(){if(this.parentElement){const p=this.parentElement;p.children.splice(p.children.indexOf(this),1);this.parentElement=null;}}
  replaceChildren(...nodes){for(const n of [...this.children])n.remove();this.append(...nodes);}
  replaceWith(n){this.before(n);this.remove();}
  querySelector(selector){if(selector==='b' && this.innerHTML?.includes('<b>') && !this.children.some(n=>n.tagName==='b'))this.append(new Element('b'));for(const n of this.children){if(selector.split(',').some(s=>s.startsWith('#')?n.id===s.slice(1):n.tagName===s))return n;const found=n.querySelector(selector);if(found)return found;}return null;}
  attributes={};allListeners={};setAttribute(k,v){this.attributes[k]=v;} getAttribute(k){return this.attributes[k];} addEventListener(k,v){this.listeners[k]=v;(this.allListeners[k]??=[]).push(v);} dispatch(k,ev){for(const fn of this.allListeners[k]??[])fn(ev);} getContext(){return context;}
  getBoundingClientRect(){this.reads++;return this.rect;} getClientRects(){return this.hidden?[]:[this.rect];}
}
const windowListeners=new Map(),resizeObservers=[];
const resize=()=>{for(const listener of windowListeners.get('resize')??[])listener();};
const notifyResize=target=>{for(const ob of resizeObservers)if(ob.targets.has(target))ob.cb();};
const body=new Element(),head=new Element(),settings=new Element(),header=new Element('header');settings.id='settings';header.id='settingsHeader';settings.append(header);body.append(settings);
Object.assign(globalThis,{document:{body,head,hidden:false,addEventListener(){},createElement:t=>new Element(t),createComment:()=>new Element('comment'),createTextNode:t=>Object.assign(new Element('text'),{textContent:t}),getElementById:id=>body.querySelector('#'+id)??head.querySelector('#'+id)},innerWidth:1440,innerHeight:900,devicePixelRatio:1,localStorage:{getItem:()=> 'folded',setItem(){}},matchMedia:query=>({matches:query==='(orientation: landscape) and (max-height: 450px)'?innerWidth>innerHeight&&innerHeight<=450:false}),ResizeObserver:class{targets=new Set();constructor(cb){this.cb=cb;resizeObservers.push(this);}observe(t){this.targets.add(t);}disconnect(){this.targets.clear();}},addEventListener(type,listener){if(!windowListeners.has(type))windowListeners.set(type,new Set());windowListeners.get(type).add(listener);},removeEventListener(type,listener){windowListeners.get(type)?.delete(listener);},getComputedStyle:()=>({getPropertyValue:()=>'',overflowX:'visible',overflowY:'visible'})});
for(const touch of [false,true]){
 const cards=['gamePanel','racePanel','mpSocial'].map(id=>Object.assign(new Element('details'),{id}));
 for(const card of cards)mountRoomCard(card,touch);
 const home=cards[0].parentElement;
 assert.deepEqual(home.children.filter(n=>n.tagName==='details').map(n=>n.id),['mpSocial','racePanel','gamePanel']);
 if(touch){assert.equal(settings.children[0],header);assert.equal(settings.children[1],home);assert.equal(home.children[0].textContent,'Room');}
 else{
  for(const [id,rect] of [['endShift',{left:1330,right:1430,top:65,bottom:145,width:100,height:80}],['credit',{left:300,right:1430,top:860,bottom:894,width:1130,height:34}]])body.append(Object.assign(new Element(),{id,rect}));
  fitRoomCards();assert.equal(home.style.bottom,'50px');assert.equal(home.style.maxHeight,'695px');
  const endShift=document.getElementById('endShift');endShift.classList.add('inPanel');settings.append(endShift);settings.classList.add('open');
  const reads=endShift.reads;fitRoomCards();assert.equal(endShift.reads,reads,'END SHIFT inside Settings is not measured as a HUD blocker');
  assert.equal(home.style.maxHeight,'718px','END SHIFT inside open Settings leaves the room column in place');
  settings.classList.remove('open');
 }
 removeRoomCard(cards[0]);assert.ok(home.parentElement,'other cards keep their home');removeRoomCard(cards[1]);removeRoomCard(cards[2]);assert.equal(home.parentElement,null,'disconnect removes the empty home');
}
// The gear observes incoming peer messages even when the capped chat array keeps the same length or a local echo follows in the same frame.
{
 const gear=Object.assign(new Element(),{id:'gear'});body.append(gear);
 const badge=new Element(),unreadDot=new Element(),net={status:'on',count:1,me:{id:1},chats:[]};
 const room=Object.assign(Object.create(Multiplayer.prototype),{gear,badge,unreadDot,net,seenPeerChat:null,unread:false});
 room.updateGear();assert.equal(badge.textContent,'1');assert.equal(badge.hidden,false);assert.equal(gear.getAttribute('aria-label'),'Settings and room: 1 other driver');
 net.chats=Array.from({length:6},(_,i)=>({id:1,at:i}));room.updateGear();assert.equal(unreadDot.hidden,true,'own chat is not unread');
 net.chats.shift();net.chats.push({id:2,at:6});room.updateGear();assert.equal(unreadDot.hidden,false);assert.match(gear.getAttribute('aria-label'),/, new message$/);
 settings.classList.add('open');room.updateGear();assert.equal(unreadDot.hidden,true);assert.doesNotMatch(gear.getAttribute('aria-label'),/new message/);settings.classList.remove('open');
 // Peer chat followed by own echo before the next frame must still mark unread.
 net.chats.shift();net.chats.push({id:2,at:7});net.chats.shift();net.chats.push({id:1,at:7});room.updateGear();
 assert.equal(unreadDot.hidden,false,'local echo after peer chat does not mask unread state');assert.match(gear.getAttribute('aria-label'),/, new message$/);
 settings.classList.add('open');room.updateGear();assert.equal(unreadDot.hidden,true);settings.classList.remove('open');
 // Another peer message at the same timestamp still marks unread by object identity.
 net.chats.shift();net.chats.push({id:2,at:7});room.updateGear();assert.equal(unreadDot.hidden,false,'same-timestamp peer message marks unread');
 settings.classList.add('open');room.updateGear();settings.classList.remove('open');
 net.count=0;room.updateGear();assert.equal(badge.hidden,true);assert.equal(gear.getAttribute('aria-label'),'Settings and room: nobody else on the road');
 net.status='retry';room.updateGear();assert.equal(gear.getAttribute('aria-label'),'Settings');assert.equal(unreadDot.hidden,true);gear.remove();
}
// BigMap.pick prefers painted label rectangles over both hidden dots underneath and closer centres of padded neighbours.
{
 const longPlace={id:'long'},shortPlace={id:'short'},coveredPlace={id:'covered'};
 const picker={hitMarks:[
  {place:longPlace,x:0,y:0,rect:{x:100,y:100,w:180,h:18}},
  {place:shortPlace,x:0,y:200,rect:{x:240,y:126,w:40,h:18}},
  {place:coveredPlace,x:200,y:109},
 ]};
 // Tap inside longPlace's painted rect directly over coveredPlace's hidden dot: painted label wins.
 assert.equal(BigMap.prototype.pick.call(picker,[200,109]),longPlace,'painted label beats a hidden dot underneath');
 // Inside longPlace's painted rect near its right end, closer to shortPlace's centre (260,135) than longPlace's (190,109).
 assert.equal(BigMap.prototype.pick.call(picker,[265,114]),longPlace,'painted label hit beats closer padded neighbour centre');
 // Outside both painted rects in the shared padding gap, nearest centre wins.
 assert.equal(BigMap.prototype.pick.call(picker,[260,123]),shortPlace,'padded fallback picks the nearest label centre');
}
// Use CSS-like column geometry to check both the open and folded footprints.
for(const id of ['endShift','credit'])document.getElementById(id).remove();
for(const [width,height] of [[1280,720],[1440,900]])for(const folded of [false,true]){
 innerWidth=width;innerHeight=height;
 for(const id of ['mailButton','cameraButton','placeArrival']){
  const card=Object.assign(new Element('details'),{id:'mpSocial'});mountRoomCard(card,false);
  const home=card.parentElement;
  home.getBoundingClientRect=()=>{const w=parseFloat(home.style.width||'332'),right=width-(home.style.right?parseFloat(home.style.right):10),bottom=height-parseFloat(home.style.bottom||'80'),h=Math.min(folded?40:800,parseFloat(home.style.maxHeight||'800'));return {left:right-w,right,top:bottom-h,bottom,width:w,height:h};};
  const top=id==='cameraButton'?height-234:id==='mailButton'?height-164:height-142;
  const blocker=Object.assign(new Element(),{id,rect:{left:width-334,right:width-24,top,bottom:height-32,width:310,height:height-32-top}});
  const photo=Object.assign(new Element(),{id:'photoTag',rect:{left:width-244,right:width-14,top:138,bottom:260,width:230,height:122}});
  body.append(blocker,photo);fitRoomCards();
  let r=home.getBoundingClientRect();assert.equal(r.bottom,top-10,`${id}: lower bound at ${width}x${height}, folded=${folded}`);assert.ok(r.top>=photo.rect.bottom+10);
  // A tall upper card leaves no useful space above the buttons: move left.
  photo.rect.bottom=top-30;photo.rect.height=photo.rect.bottom-photo.rect.top;
  fitRoomCards();r=home.getBoundingClientRect();assert.ok(r.right<=blocker.rect.left-10,'short column moves left of the lower HUD');
  assert.ok(r.height>0&&r.left>=10&&r.top>=0&&r.bottom<=height);
  blocker.hidden=true;photo.hidden=true;fitRoomCards();assert.equal(home.style.right,'','hidden blockers release the corner');
  blocker.remove();photo.remove();removeRoomCard(card);
 }
}
// At 720x480, keep a usable scroll area between the radio and the right buttons.
innerWidth=720;innerHeight=480;
{
 const card=Object.assign(new Element('details'),{id:'mpSocial'});mountRoomCard(card,false);const home=card.parentElement;
 home.getBoundingClientRect=()=>{const width=parseFloat(home.style.width||'332'),right=720-(parseFloat(home.style.right)||10);return {left:right-width,right,width};};
 const fixtures=[['radio',10,424,328,452],['photoTag',470,138,706,220],['cameraButton',628,246,696,306],['mailButton',628,316,696,384],['credit',200,450,710,480]].map(([id,left,top,right,bottom])=>Object.assign(new Element(),{id,rect:{left,top,right,bottom,width:right-left,height:bottom-top}}));
 body.append(...fixtures);fitRoomCards();
 assert.equal(home.style.width,'240px');assert.equal(home.style.right,'102px');assert.equal(home.style.maxHeight,'210px','narrow fallback clears both HUD columns');
 for(const fixture of fixtures)fixture.remove();removeRoomCard(card);
}
innerWidth=1440;innerHeight=900;
const pill=Object.assign(new Element(),{id:'mpChip',rect:{bottom:66,height:44}});body.append(pill);
const count=new RoomCountdown('testCountdown',false),countNode=document.getElementById('testCountdown');
assert.equal(countNode.getAttribute('aria-hidden'),'true');
const countSay=body.children.find(n=>n.className==='roomCountdownSay');assert.equal(countSay.getAttribute('role'),'status');
for(const [ms,visual,spoken] of [[5000,'5','5'],[4000,'4','5'],[3000,'3','3'],[2000,'2','3'],[1000,'1','3'],[0,'GO','GO'],[-999,'GO','GO']]){
 assert.equal(count.update(ms),spoken);assert.equal(countSay.textContent,spoken==='GO'?'GO':`Start in ${spoken}`);assert.equal(countNode.textContent,visual);assert.equal(countNode.hidden,false);
}
const pillReads=pill.reads;for(let i=0;i<20;i++)count.update(-500);
assert.equal(pill.reads,pillReads,'same count reuses the pill position');assert.equal(countNode.style.top,'76px');
count.update(-1000);assert.equal(countNode.hidden,true,'GO leaves after one second');count.update(5000);count.update(null);assert.equal(countNode.hidden,true,'disconnect clears the count');assert.equal(countSay.textContent,'');count.dispose();assert.equal(countSay.parentElement,null);pill.remove();
// Run the actual social view. A stable phrase needs no layout reads on later frames.
const camera=new PerspectiveCamera(60,innerWidth/innerHeight,.1,1000);camera.updateMatrixWorld();
const net={canChat:true,gamesSupported:true,roster:[],chats:[],names:new Map(),bubbles:new Map(),me:{id:1}};
for(const touch of [false,true]){
 const social=new SocialView(net,()=>0,touch);
 assert.equal(document.getElementById('mpSocial').open,!touch,'desktop chat starts open; phone starts folded');social.dispose();
}
net.roster=[{id:1,name:'Dusty Tire',hue:0},{id:2,name:'Muddy Wheel',hue:1}];net.names=new Map(net.roster.map(p=>[p.id,p.name]));
const social=new SocialView(net,()=>0),me={x:0,y:0,z:-20};
const tags=[{id:2,left:650,right:790,top:360,bottom:400},{id:1,left:650,right:790,top:420,bottom:450}];
net.bubbles.set(1,{id:1,phrase:0,at:performance.now()});net.bubbles.set(2,{id:2,phrase:1,at:performance.now()});
const peers=[{id:2,x:0,z:-20,air:0}];social.update(camera,peers,me,tags);
const bubbles=[...document.getElementById('mpChatBubbles').children];
assert.equal(document.getElementById('mpSocial').querySelector('details'),null,'one disclosure only');
assert.equal(document.getElementById('mpSocial').querySelector('h4').textContent,'Drivers (2)');
assert.equal(document.getElementById('mpRoster').children[0].children[0].style.background,'#305b83','roster dot matches the tag palette');
assert.equal(bubbles[0].textContent.startsWith('Dusty Tire: '),true,'bubbles name their speaker');
for(const bubble of bubbles){assert.equal(bubble.reads,1);assert.ok(parseFloat(bubble.style.top)<=352,'bubble clears its own and neighbouring tags');}
for(let i=0;i<20;i++)social.update(camera,peers,me,tags);
for(const bubble of bubbles)assert.equal(bubble.reads,1,'unchanged phrase reuses measured size');
net.bubbles.get(1).phrase=4;social.update(camera,peers,me,tags);assert.equal(bubbles[0].reads,2,'new phrase is measured once');
body.classList.add('tcOn');social.update(camera,peers,me,tags);assert.equal(bubbles[0].reads,3,'phone font gets its own measurement');
const tiles=Object.assign(new Element(),{id:'phoneTop',rect:{left:0,right:1440,top:0,bottom:200,width:1440,height:56}});body.append(tiles);
bubbles[0].rect={left:0,right:100,top:0,bottom:20,width:100,height:20};net.bubbles.get(1).phrase=5;social.update(camera,peers,me,tags);
assert.equal(bubbles[0].hidden,false);assert.ok(parseFloat(bubbles[0].style.top)-20>=tiles.rect.bottom+8,'phone bubbles clear the tile row by eight pixels');
for(let i=0;i<20;i++)social.update(camera,peers,me,tags);
assert.equal(tiles.reads,1,'stable phone bubbles reuse the tile rectangle');
tiles.rect={...tiles.rect,bottom:300};resize();social.update(camera,peers,me,tags);assert.equal(bubbles[0].hidden,true,'hide a bubble if its tag leaves no clear space below the tiles');assert.equal(tiles.reads,2,'resize refreshes the tile rectangle once');social.update(camera,peers,me,tags);assert.equal(tiles.reads,2);tiles.remove();
body.classList.remove('tcOn');social.dispose();assert.equal(windowListeners.get('resize').size,0,'dispose removes the resize listener');
// Draw two frames, including an empty one: labels reuse the same pool objects.
const ghosts=new Ghosts({ground:()=>0,low:false,cap:2});
const peer={id:2,name:'Dusty Tire',hue:0,x:0,z:-20,air:0,heading:0,alpha:1,flags:0,steer:0};
ghosts.update(.1,[peer],camera);assert.equal(ghosts.tagBoxes.length,1);const tag=ghosts.tagBoxes[0];
ghosts.update(.1,[],camera);assert.equal(ghosts.tagBoxes.length,0);
ghosts.update(.1,[{...peer,x:2}],camera);assert.equal(ghosts.tagBoxes[0],tag,'drawn label keeps its pooled rectangle');ghosts.dispose();
for(const height of [280,390,844])for(const distance of [5,30,60])assert.ok(callSignHeight(distance,2,height,true,distance)*2/distance*height/4>=12,'phone ink stays at least 12 CSS px');
assert.deepEqual(DRONE_HELP,[['R','Fly back'],['F','Land'],['WASD','Move'],['←/→ or Q/E','Turn'],['↑/↓','Camera'],['Space','Up'],['Shift or C','Down'],['Mouse wheel','Top speed']]);
const gear=Object.assign(new Element(),{id:'gear',rect:{left:1386,right:1430,top:10,bottom:54,width:44,height:44}}),endShift=Object.assign(new Element(),{id:'endShift',rect:{left:1320,right:1430,top:64,bottom:108,width:110,height:44}});body.append(gear,endShift);
const drone=new Drone();drone.launch(0,0,0,0);assert.equal(document.getElementById('droneHints').hidden,false);
assert.equal(document.getElementById('droneHints').style.top,'118px','help starts ten pixels below the lowest control');assert.equal(document.getElementById('droneHints').style.right,'10px','help aligns with the gear');
const dock=document.getElementById('droneHints');let dockWrites=0;
for(const key of ['top','right']){let value=dock.style[key];Object.defineProperty(dock.style,key,{get:()=>value,set:v=>{value=v;dockWrites++;}});}
const still={forward:0,right:0,up:0,turn:0};
for(let i=0;i<5;i++)drone.update(.25,still,{ground:0,floor:2},{x:0,y:0,z:0},0);
assert.equal(dockWrites,0,'unchanged control boxes cause no help position writes');
endShift.rect={...endShift.rect,bottom:128};gear.rect={...gear.rect,right:1410};drone.update(.25,still,{ground:0,floor:2},{x:0,y:0,z:0},0);
assert.equal(dock.style.top,'138px');assert.equal(dock.style.right,'30px');assert.equal(dockWrites,2,'moved controls update both help coordinates');
endShift.classList.add('inPanel');drone.update(.25,still,{ground:0,floor:2},{x:0,y:0,z:0},0);assert.equal(dock.style.top,'64px','an inPanel END SHIFT does not move drone hints');
gear.remove();endShift.remove();
const help=document.getElementById('droneHints');let hidden=help.hidden,hiddenWrites=0;
Object.defineProperty(help,'hidden',{get:()=>hidden,set:v=>{hidden=v;hiddenWrites++;}});
const command={forward:0,right:0,up:0,turn:0},under={ground:0,floor:2},roof={x:0,y:0,z:0};
for(let i=0;i<301;i++)drone.update(.1,command,under,roof,0);
assert.equal(hiddenWrites,1,'hint timer writes hidden only at the transition');assert.equal(drone.hintsHidden,true);assert.equal(document.getElementById('droneHints').hidden,true);
assert.match(drone.readout(true),/^DRONE · Height .*\nFrom the car .*\nSpeed .*\nHeading [NESW]{1,2}$/);
drone.callHome();assert.equal(drone.readout(true).split('\n').length,4,'return state shares the heading line, keeping the landscape map clear');assert.match(drone.readout(true),/Heading N · returning$/);
drone.stow();drone.launch(0,0,0,0);assert.equal(drone.hintsHidden,false,'each flight gets its own hints');drone.stow();assert.equal(document.getElementById('droneHints').hidden,true);
innerWidth=844;innerHeight=390;body.classList.add('droneSticks');
const map=new MiniMap({roads:[]});const root=document.getElementById('miniMap'),original=new Element();body.append(original);original.append(root);
assert.equal(root.classList.contains('folded'),true);map.setFlight(true);assert.equal(root.parentElement,body);assert.equal(root.classList.contains('folded'),false);
assert.equal(document.getElementById('miniMapCanvas').style.width,'156px','flight uses the shared readout column');
assert.equal(body.style['--droneCol'],'158px');
assert.equal(body.classList.contains('droneStack'),false);
// Narrow landscape, square, tight, and dynamic flight-HUD resize cases clear Pause and flight controls.
{
 const mapHeadBtn=document.getElementById('miniMapHead');
 assert.ok(head.children.some(n=>n.textContent?.includes('#miniMap.folded #miniMapCanvas{display:none}')),'folded map CSS hides the canvas');
 const pause=Object.assign(new Element(),{id:'pauseButton',rect:{left:308,right:364,top:10,bottom:66,width:56,height:56}});
 const hud=Object.assign(new Element(),{id:'hud',rect:{left:10,right:122,top:10,bottom:90,width:112,height:80}});
 body.append(pause,hud);
 map.setFlight(false);map.setFlight(true);
 const assertClear=(w,h,pauseLeft,doResize=true)=>{
  pause.rect={left:pauseLeft,right:pauseLeft+56,top:10,bottom:66,width:56,height:56};
  innerWidth=w;innerHeight=h;if(doResize)resize();
  const col=parseFloat(body.style['--droneCol']),stacked=body.classList.contains('droneStack'),folded=root.classList.contains('folded');
  assert.equal(mapHeadBtn.getAttribute('aria-expanded'),String(!folded),`${w}x${h}: aria-expanded matches actual canvas visibility`);
  // Mirror CSS Media Queries Level 4: orientation:landscape is strictly width > height.
  const isStacked=stacked||!(w>h&&h<=450);
  // Folded MAP ▸ tab is a fixed 58 px wide in CSS; open maps match their canvas width + 2 px border.
  const mapW=folded?58:parseFloat(document.getElementById('miniMapCanvas').style.width)+2;
  const mapL=isStacked?10:10+col+8,mapR=mapL+mapW,mapT=isStacked?20+hud.rect.height:10;
  const mapB=mapT+28+(folded?0:parseFloat(document.getElementById('miniMapCanvas').style.width));
  assert.ok(mapR<=pauseLeft-8,`${w}x${h}: map clears Pause (right=${mapR}, pause=${pauseLeft})`);
  const stick=Math.min(132,w*.34,h*.42),labelTop=h-14-stick-18;
  const retL=(w-112)/2,retR=(w+112)/2,retTop=w<=420?h-14-stick-24-56:h-14-56;
  if(mapL<Math.max(14+stick,14+stick/2+54)&&mapR>Math.min(14,14+stick/2-54))assert.ok(mapB<=labelTop-8,`${w}x${h}: map clears left stick label (bottom=${mapB}, labelTop=${labelTop})`);
  if(mapL<Math.max(w-14,w-14-stick/2+54)&&mapR>Math.min(w-14-stick,w-14-stick/2-54))assert.ok(mapB<=labelTop-8,`${w}x${h}: map clears right stick label (bottom=${mapB}, labelTop=${labelTop})`);
  if(mapL<retR&&mapR>retL)assert.ok(mapB<=retTop-8,`${w}x${h}: map clears Return button (bottom=${mapB}, returnTop=${retTop})`);
  return {col,stacked,folded,mapL,mapR,mapT,mapB};
 };
 const narrow=assertClear(440,320,308);
 assert.equal(narrow.stacked,false,'440x320 keeps side-by-side drone columns');
 assert.equal(narrow.folded,false,'440x320 keeps an open map');
 const square=assertClear(390,390,250);
 assert.equal(square.stacked,false,'390x390 square follows CSS portrait stacking without droneStack');
 const cramped=assertClear(360,320,210);
 assert.equal(cramped.folded,true,'360x320 folds the canvas rather than overlapping the left stick');
 mapHeadBtn.listeners.click();
 assert.equal(root.classList.contains('enlarged'),true,'tapping compact flight map header opens enlarged view');
 assert.equal(root.classList.contains('folded'),false,'enlarged view reveals the canvas');
 assert.equal(mapHeadBtn.getAttribute('aria-expanded'),'true');
 mapHeadBtn.listeners.click();
 assert.equal(root.classList.contains('enlarged'),false,'second tap closes enlarged view');
 assert.equal(root.classList.contains('folded'),true,'closing enlarged view returns to compact header');
 assert.equal(mapHeadBtn.getAttribute('aria-expanded'),'false');
 // Opening compact overlay at 360x320, resizing to 844x390, then closing it must not overwrite the fold preference.
 {
  let savedPref='open';
  const prevSet=localStorage.setItem;
  localStorage.setItem=(key,value)=>{if(key==='mmm.map')savedPref=value;};
  mapHeadBtn.listeners.click();
  assert.equal(root.classList.contains('enlarged'),true);
  innerWidth=844;innerHeight=390;resize();
  mapHeadBtn.listeners.click();
  assert.equal(root.classList.contains('enlarged'),false,'tapping header after resize closes compact overlay');
  assert.equal(root.classList.contains('folded'),false,'closing compact overlay after resize restores inline open map');
  assert.equal(savedPref,'open','closing compact overlay after resize keeps saved fold preference');
  localStorage.setItem=prevSet;
 }
 const landscapeStacked=assertClear(400,390,170);
 assert.equal(landscapeStacked.stacked,true,'400x390 landscape stacks when two columns are too narrow');
 assert.equal(landscapeStacked.folded,false,'400x390 fits an open stacked map above the sticks');
 // Dynamic flight HUD growth after launch refits the stacked map so it still clears Return.
 hud.rect={left:10,right:122,top:10,bottom:50,width:112,height:40};
 assertClear(360,440,220);
 hud.rect={left:10,right:122,top:10,bottom:124,width:112,height:114};
 notifyResize(hud);
 assertClear(360,440,220,false);
 // Tight landscape with tall HUD (130 px) moves the compact header beside HUD to clear the stick label, including the 72–73 px HUD width boundary.
 hud.rect={left:10,right:114,top:10,bottom:140,width:104,height:130};
 for(const pauseLeft of [188,157,156]){
  const crampedSide=assertClear(360,320,pauseLeft);
  assert.equal(crampedSide.stacked,false,`360x320 Pause x=${pauseLeft} moves compact header to the side position`);
  assert.equal(crampedSide.folded,true,`360x320 Pause x=${pauseLeft} keeps compact header folded`);
 }
 // Width-dependent HUD text wrapping at 360x420 must settle with zero oscillation across a real height transition.
 {
  const heightForCol=c=>c<95?180:120;
  hud.rect={left:10,right:116,top:10,bottom:190,width:106,height:180};
  let prev=assertClear(360,420,220);
  let transitions=0,settled=false;
  for(let step=0;step<6;step++){
   const nextH=heightForCol(prev.col);
   if(nextH===hud.rect.height){settled=true;break;}
   transitions++;
   hud.rect={left:10,right:10+prev.col,top:10,bottom:10+nextH,width:prev.col,height:nextH};
   notifyResize(hud);
   const next=assertClear(360,420,220,false);
   assert.equal(next.col,prev.col,'HUD column width stays stable during height-driven refit');
   prev=next;
  }
  assert.ok(transitions>=1,'oscillation regression exercises a real HUD height change');
  assert.equal(settled,true,'360x420 width-dependent HUD resize settles without oscillation');
 }
 // Swapping a 47 px safe-area inset from left to right at a fixed 421x320 viewport refits the minimap without a window resize.
 {
  const lt=body.children.find(n=>n.dataset.safeProbe==='left-top');
  const rb=body.children.find(n=>n.dataset.safeProbe==='right-bottom');
  assert.ok(lt&&rb,'flight mode mounts independent left-top and right-bottom safe-area probes');
  const saveBtn=Object.assign(new Element(),{id:'savePictureButton',rect:{left:307,right:413,top:72,bottom:116,width:106,height:44}});
  body.append(saveBtn);
  hud.rect={left:47,right:169,top:10,bottom:90,width:122,height:80};
  pause.rect={left:271,right:359,top:10,bottom:66,width:88,height:56};
  lt.rect={left:0,top:0,right:48,bottom:1,width:48,height:1};
  rb.rect={left:0,top:0,right:1,bottom:1,width:1,height:1};
  innerWidth=421;innerHeight=320;resize();
  const beforeCol=parseFloat(body.style['--droneCol']);
  assert.equal(body.classList.contains('droneStack'),false,'421x320 left=47 keeps side-by-side map');
  // Swap 47 px from left to right with no viewport resize.
  lt.rect={left:0,top:0,right:1,bottom:1,width:1,height:1};
  rb.rect={left:0,top:0,right:48,bottom:1,width:48,height:1};
  hud.rect={left:10,right:132,top:10,bottom:90,width:122,height:80};
  pause.rect={left:224,right:312,top:10,bottom:66,width:88,height:56};
  saveBtn.rect={left:260,right:366,top:72,bottom:116,width:106,height:44};
  notifyResize(lt);notifyResize(rb);
  const afterCol=parseFloat(body.style['--droneCol']),afterFolded=root.classList.contains('folded'),afterStacked=body.classList.contains('droneStack');
  const afterW=afterFolded?58:parseFloat(document.getElementById('miniMapCanvas').style.width)+2;
  const afterR=(afterStacked?10:10+afterCol+8)+afterW;
  assert.ok(afterR<=saveBtn.rect.left-8,`421x320 safe-area left->right swap refits map to clear Save picture (beforeCol=${beforeCol}, afterCol=${afterCol}, right=${afterR}, saveLeft=${saveBtn.rect.left})`);
  lt.rect={left:1100,right:1430,top:300,bottom:820,width:330,height:520};
  rb.rect={left:1100,right:1430,top:300,bottom:820,width:330,height:520};
  saveBtn.remove();
 }
 // Mail-mode shift status strip stacks between #hud and #miniMap in portrait (390x844 and 375x667 with safe areas),
 // sits beside #miniMap in wide landscape (844x390), and hides in cramped landscape (440x320) instead of overlapping.
 {
  const lt=body.children.find(n=>n.dataset.safeProbe==='left-top');
  const rb=body.children.find(n=>n.dataset.safeProbe==='right-bottom');
  const shiftHud=Object.assign(new Element(),{id:'shiftHud',textContent:'DAY 3 · 0/38 STOPS · 10:18 · ENDS 18:00\nRANKINVILLE / MULL RIVER · DOUBLE · CHRISTMAS RUSH',rect:{left:10,right:264,top:185,bottom:222,width:254,height:37}});
  body.append(shiftHud);
  hud.rect={left:10,right:168,top:69,bottom:175,width:158,height:106};
  // 390x844 portrait with Dynamic Island safe areas (top 59, bottom 34).
  lt.rect={left:0,top:0,right:1,bottom:60,width:1,height:60};
  rb.rect={left:0,top:0,right:1,bottom:35,width:1,height:35};
  pause.rect={left:243,right:314,top:69,bottom:125,width:71,height:56};
  innerWidth=390;innerHeight=844;resize();
  assert.equal(body.classList.contains('droneShiftHide'),false,'390x844 portrait keeps shift strip visible');
  assert.equal(body.style['--droneShiftH'],'47px','390x844 reserves shift strip height plus 10px gap');
  assert.equal(root.classList.contains('folded'),false,'390x844 keeps flight map open');
  assert.ok(20+59+106+47+28+parseFloat(document.getElementById('miniMapCanvas').style.width)<=844-14-34-132-24-56-8,'390x844 stacked map clears Return');
  // 375x667 portrait with safe areas (top 47, bottom 34).
  lt.rect={left:0,top:0,right:1,bottom:48,width:1,height:48};
  rb.rect={left:0,top:0,right:1,bottom:35,width:1,height:35};
  hud.rect={left:10,right:168,top:57,bottom:163,width:158,height:106};
  pause.rect={left:228,right:299,top:57,bottom:113,width:71,height:56};
  innerWidth=375;innerHeight=667;resize();
  assert.equal(body.classList.contains('droneShiftHide'),false,'375x667 portrait keeps shift strip visible');
  assert.equal(body.style['--droneShiftH'],'47px','375x667 reserves shift strip height plus 10px gap');
  assert.equal(root.classList.contains('folded'),false,'375x667 keeps flight map open');
  const stick375=Math.min(132,375*.34,667*.42),retTop375=667-14-34-stick375-24-56;
  assert.ok(20+47+106+47+28+parseFloat(document.getElementById('miniMapCanvas').style.width)<=retTop375-8,'375x667 stacked map clears Return');
  // 320x568 and 320x460 narrow portrait with safe areas: open map header width (~112 px) crosses Return's left edge (104 px),
  // so 320x568 shrinks above Return and 320x460 folds to the 58 px tab instead of overlapping Return.
  lt.rect={left:0,top:0,right:1,bottom:48,width:1,height:48};
  rb.rect={left:0,top:0,right:1,bottom:35,width:1,height:35};
  hud.rect={left:10,right:160,top:57,bottom:163,width:150,height:106};
  shiftHud.rect={left:10,right:310,top:173,bottom:223,width:300,height:50};
  pause.rect={left:173,right:244,top:57,bottom:113,width:71,height:56};
  innerWidth=320;innerHeight=568;resize();
  const stick320=Math.min(132,320*.34,568*.42),retTop320=568-14-34-stick320-24-56;
  assert.equal(root.classList.contains('folded'),false,'320x568 safe keeps open map above Return');
  assert.ok(20+47+106+60+28+parseFloat(document.getElementById('miniMapCanvas').style.width)<=retTop320-8,'320x568 safe open map clears Return');
  lt.rect={left:0,top:0,right:1,bottom:21,width:1,height:21};
  hud.rect={left:10,right:160,top:30,bottom:136,width:150,height:106};
  shiftHud.rect={left:10,right:310,top:146,bottom:196,width:300,height:50};
  innerWidth=320;innerHeight=460;resize();
  assert.equal(root.classList.contains('folded'),true,'320x460 safe folds map to clear Return');
  // 844x390 landscape places shift strip beside the open map, clear of Pause.
  lt.rect={left:0,top:0,right:1,bottom:1,width:1,height:1};
  rb.rect={left:0,top:0,right:1,bottom:1,width:1,height:1};
  pause.rect={left:688,right:768,top:10,bottom:66,width:80,height:56};
  innerWidth=844;innerHeight=390;resize();
  assert.equal(body.classList.contains('droneShiftHide'),false,'844x390 landscape keeps shift strip visible');
  assert.equal(body.style['--droneShiftH'],'0px','844x390 landscape uses side column, not vertical reserve');
  assert.ok(parseFloat(body.style['--droneShiftLeft'])>=10+158+8+158+8,'844x390 shift strip starts right of map');
  assert.ok(parseFloat(body.style['--droneShiftLeft'])+parseFloat(body.style['--droneShiftMaxW'])<=688-8,'844x390 shift strip clears Pause');
  // 440x320 cramped landscape hides shift strip instead of colliding with Pause.
  pause.rect={left:308,right:364,top:10,bottom:66,width:56,height:56};
  innerWidth=440;innerHeight=320;resize();
  assert.equal(body.classList.contains('droneShiftHide'),true,'440x320 hides shift strip when no clear side strip exists');
  lt.rect={left:1100,right:1430,top:300,bottom:820,width:330,height:520};
  rb.rect={left:1100,right:1430,top:300,bottom:820,width:330,height:520};
  shiftHud.remove();
 }
 pause.remove();hud.remove();innerWidth=844;innerHeight=390;resize();
 assert.equal(body.classList.contains('droneStack'),false);
 assert.equal(root.classList.contains('folded'),false);
 assert.equal(mapHeadBtn.getAttribute('aria-expanded'),'true');
 assert.equal(document.getElementById('miniMapCanvas').style.width,'156px');
}
// Keep the 96px flight compass coverage as well as the new flight default.
map.size=96;
const parked={x:8,z:9};paint.length=0;map.update(1,10,20,Math.PI/2,[],[],[],parked);
assert.ok(paint.some(([op,x])=>op==='rotate'&&x===-Math.PI/2));assert.ok(paint.some(([op,x,z])=>op==='translate'&&x===-10&&z===-20));
for(const letter of ['N','E','S','W'])assert.ok(paint.some(([op,text])=>op==='fillText'&&text===letter),'compass paints '+letter);
assert.ok(paint.some(([op,x,y,r])=>op==='arc'&&x===0&&y===0&&r===41),'96px compass ring is inset seven pixels');
const north=paint.find(([op,text])=>op==='fillText'&&text==='N');assert.ok(north&&north[2]<48&&Math.abs(north[3]-48)<1e-6,'north moves left when heading east');
assert.ok(paint.some(([op,x,z])=>op==='arc'&&x===8&&z===9),'parked car gets its own marker');map.setFlight(false);assert.equal(root.parentElement,original);assert.equal(root.classList.contains('folded'),true,'landing restores the map preference and parent');
map.size=124;map.shown=78;map.folded=false;paint.length=0;map.update(1,10,20,0,[],[],[],parked);
assert.ok(paint.some(([op,text])=>op==='fillText'&&text==='N'));
for(const letter of ['E','S','W'])assert.ok(!paint.some(([op,text])=>op==='fillText'&&text===letter),'tiny driving map omits '+letter);
map.folded=true;
// An explicit fold choice during flight persists on landing and in storage.
let stored;localStorage.setItem=(key,value)=>{if(key==='mmm.map')stored=value;};
map.setFlight(true);const mapHead=document.getElementById('miniMapHead');
mapHead.listeners.click();assert.equal(stored,'folded');
mapHead.listeners.click();assert.equal(stored,'open');
map.setFlight(false);assert.equal(root.classList.contains('folded'),false,'landing keeps the choice made in flight');
map.setFlight(true);mapHead.listeners.click();map.setFlight(false);assert.equal(root.classList.contains('folded'),true);assert.equal(stored,'folded');
// Execute both shipping countdown paths, including phone summaries and strips.
const savedPerformance=globalThis.performance;
let countdownNow=5000;
globalThis.performance={now:()=>countdownNow};
globalThis.Option=class extends Element{constructor(text,value){super('option');this.textContent=text;this.value=value;}};
for(const touch of [false,true]){
 const strip=Object.assign(new Element(),{id:'phoneStatus'});body.append(strip);
 const host={touch,bare:false,scene:{add(){},remove(){}},ground:()=>0,vehicle:{x:0,y:0,z:0,speed:0},roads:[]};
 const racer={id:1,next:0,time:null,out:false};
 const net={status:'on',me:{id:1},names:new Map([[1,'Dusty Tire']]),roster:[{id:1}],count:1,gamesSupported:true,race:{serial:1,host:1,startAt:10000,route:{roadId:1,gates:[{x:0,z:0},{x:10,z:0}]},racers:[racer]},game:null,serverNow:()=>countdownNow};
 const race=new RaceView(net,host),spoken=[];
 const racePanel=document.getElementById('racePanel'),raceSay=body.children.find(n=>n.className==='roomCountdownSay');
 for(const now of [5000,6000,7000,8000,9000,10000]){
  countdownNow=now;race.update();spoken.push(raceSay.textContent);
  assert.equal(racePanel.querySelector('p').textContent,now<10000?'Stay inside the start ring until GO.':'GO · checkpoint 1/2 · 0.0 s You are at the gold ring.');
  if(now===5000){assert.equal(racePanel.open,touch,'only touch opens at countdown');racePanel.open=false;}
  else assert.equal(racePanel.open,false,'closing a countdown card stays closed');
 }
 assert.deepEqual(spoken,['Start in 5','Start in 5','Start in 3','Start in 3','Start in 3','GO']);
 assert.equal(document.getElementById('raceStatus').id,racePanel.querySelector('button').getAttribute('aria-describedby'));

 assert.equal(document.getElementById('raceCountdown').textContent,'GO');
 racer.out=true;countdownNow=10500;race.update();assert.match(document.getElementById('racePanel').querySelector('p').textContent,/^Out · left start early/,'GO does not hide disqualification');
 countdownNow=11000;race.update();assert.equal(document.getElementById('raceCountdown').hidden,true);
 if(touch){
  const strip=document.getElementById('raceReadout');
  assert.equal(strip.hidden,false,'phone keeps its race strip');
  racer.out=false;racer.next=1;race.update();assert.equal(strip.textContent,'Race · ring 2/2 · 1.0 s');
  racer.time=1200;race.update();assert.equal(strip.textContent,'Finished · 1.20 s');
  racer.time=null;racer.out=true;race.update();assert.equal(strip.textContent,'Race · out');
  racer.out=false;countdownNow=net.race.startAt+600000;race.update();assert.equal(strip.textContent,'Race timed out.');
  net.race.racers=[];countdownNow=11000;race.update();assert.equal(strip.textContent,'Spectating · 1.0 s','a spectator\'s strip says Spectating');
 }
 net.race.route=null;net.race.startAt=0;race.update();
 assert.equal(document.getElementById('raceStatus').textContent,'Pick a course to start.');
 assert.equal(document.getElementById('raceStatus').style.color,'var(--ink-dim)');
 assert.equal(racePanel.querySelector('button').disabled,true);
 net.race.host=2;race.update();assert.equal(document.getElementById('raceStatus').textContent,'The room host picks the course. Host controls the race.');
 assert.equal(document.getElementById('raceStatus').style.color,'');race.dispose();
 let gameLeft=5000;net.race=null;net.game={kind:1,phase:1,serial:1,host:1,table:[],tag:null};net.gameLeft=()=>gameLeft;net.game.tag={holder:0,parcel:{x:120,z:0}};
 const game=new GameView(net,host),cues=[];
 for(const left of [5000,4000,3000,2000,1000]){gameLeft=left;game.update(.1,[],camera);cues.push(body.children.find(n=>n.className==='roomCountdownSay').textContent);assert.equal(document.getElementById('gamePanel').querySelector('p').textContent,'The parcel waits on the road until GO.');}
 if(touch)assert.match(document.getElementById('gameReadout').textContent,/Parcel tag in 1 · 120 m E/,'countdown readout points to the parcel');
 assert.deepEqual(cues,['Start in 5','Start in 5','Start in 3','Start in 3','Start in 3']);
 net.game.phase=2;gameLeft=180000;countdownNow=20000;game.update(.1,[],camera);assert.equal(document.getElementById('gameCountdown').textContent,'GO');assert.match(document.getElementById('gamePanel').querySelector('p').textContent,/^3:00 left\./);assert.equal(body.children.find(n=>n.className==='roomCountdownSay').textContent,'GO');
 countdownNow=21000;game.update(.1,[],camera);assert.equal(document.getElementById('gameCountdown').hidden,true);game.dispose();strip.remove();
}
globalThis.performance=savedPerformance;
const sticks=createDroneSticks(()=>{}),returnButton=document.getElementById('droneReturn');let labelWrites=0;
const setLabel=returnButton.setAttribute.bind(returnButton);returnButton.setAttribute=(key,value)=>{if(key==='aria-label')labelWrites++;setLabel(key,value);};
sticks.show(true);for(let i=0;i<20;i++)sticks.show(true);assert.equal(labelWrites,1,'stable flight label is written once');
sticks.show(true,true);assert.equal(labelWrites,2);assert.equal(returnButton.getAttribute('aria-label'),'Land now');sticks.show(true,true);assert.equal(labelWrites,2);
// Stick release checks: touchcancel, lostpointercapture, window pointercancel, dropped pointerup with touchend, and multi-touch.
{
 const leftEl=document.getElementById('droneLeft'), rightEl=document.getElementById('droneRight');
 const leftKnob=leftEl.querySelector('b'), rightKnob=rightEl.querySelector('b');
 leftEl.rect={left:14,top:698,right:146,bottom:830,width:132,height:132};
 rightEl.rect={left:244,top:698,right:376,bottom:830,width:132,height:132};
 const fireWin=(type,ev)=>{for(const fn of [...(windowListeners.get(type)??[])])fn(ev);};
 const touchEv=(touches,changed,target=[])=>({touches,changedTouches:changed,targetTouches:target,preventDefault(){},stopPropagation(){}});
 const ptrEv=(pointerId,clientX,clientY,extra={})=>({pointerId,clientX,clientY,pointerType:'touch',buttons:1,isTrusted:true,preventDefault(){},stopPropagation(){},...extra});
 // 1. touchstart -> touchmove -> touchcancel resets both command and knob.
 const t1={identifier:11,clientX:30,clientY:710};
 leftEl.dispatch('touchstart',touchEv([t1],[t1],[t1]));
 leftEl.dispatch('touchmove',touchEv([{identifier:11,clientX:20,clientY:700}],[{identifier:11,clientX:20,clientY:700}],[{identifier:11,clientX:20,clientY:700}]));
 assert.ok(sticks.command.up>0.5&&sticks.command.turn>0.5&&leftKnob.style.transform&&leftEl.classList.contains('held'),'touch move deflects left stick and knob');
 leftEl.dispatch('touchcancel',touchEv([],[t1],[]));
 assert.deepEqual(sticks.command,{forward:0,right:0,up:0,turn:0},'touchcancel zeroes stick command');
 assert.equal(leftKnob.style.transform,'','touchcancel centres knob');
 assert.equal(leftEl.classList.contains('held'),false,'touchcancel clears held state');
 // 2. Lost-pointer case (lostpointercapture with no pointerup/pointercancel).
 leftEl.dispatch('pointerdown',ptrEv(21,30,710));
 leftEl.dispatch('pointermove',ptrEv(21,20,700));
 assert.ok(sticks.command.up>0.5&&leftKnob.style.transform,'pointer move deflects left stick');
 leftEl.dispatch('lostpointercapture',ptrEv(21,20,700));
 assert.deepEqual(sticks.command,{forward:0,right:0,up:0,turn:0},'lostpointercapture zeroes stick command');
 assert.equal(leftKnob.style.transform,'','lostpointercapture centres knob');
 // 3. Lost-pointer case (pointer capture dropped; pointercancel reaches window only).
 leftEl.dispatch('pointerdown',ptrEv(22,30,710));
 leftEl.dispatch('pointermove',ptrEv(22,20,700));
 assert.ok(sticks.command.up>0.5&&leftKnob.style.transform,'pointer move before window pointercancel');
 fireWin('pointercancel',ptrEv(22,20,700));
 assert.deepEqual(sticks.command,{forward:0,right:0,up:0,turn:0},'window pointercancel zeroes stick command');
 assert.equal(leftKnob.style.transform,'','window pointercancel centres knob');
 // 4. Multi-touch: Safari drops pointerup on left stick while right stick stays held; touchend resets only left stick.
 const tL={identifier:31,clientX:20,clientY:700}, tR={identifier:32,clientX:310,clientY:700};
 leftEl.dispatch('pointerdown',ptrEv(31,20,700));
 leftEl.dispatch('touchstart',touchEv([tL],[tL],[tL]));
 rightEl.dispatch('pointerdown',ptrEv(32,310,700));
 rightEl.dispatch('touchstart',touchEv([tL,tR],[tR],[tR]));
 assert.ok(sticks.command.up>0.5&&sticks.command.forward>0.5,'both sticks active simultaneously');
 fireWin('touchend',touchEv([tR],[tL],[]));
 assert.equal(sticks.command.up,0,'lifted left touch zeroes climb');
 assert.equal(sticks.command.turn,0,'lifted left touch zeroes turn');
 assert.equal(leftKnob.style.transform,'','lifted left touch centres left knob');
 assert.ok(sticks.command.forward>0.5&&rightKnob.style.transform,'held right stick stays active');
 fireWin('touchend',touchEv([],[tR],[]));
 assert.deepEqual(sticks.command,{forward:0,right:0,up:0,turn:0},'lifting last touch zeroes both sticks');
 assert.equal(rightKnob.style.transform,'','lifting last touch centres right knob');
 // 5. Second touch recovers stale pointer whose capture was already lost (when no touch is tracked).
 leftEl.hasPointerCapture=()=>false;
 leftEl.dispatch('pointerdown',ptrEv(41,20,700));
 assert.ok(sticks.command.up>0.5,'first pointer active');
 leftEl.dispatch('pointerdown',ptrEv(42,30,710));
 leftEl.dispatch('pointerup',ptrEv(42,30,710));
 assert.deepEqual(sticks.command,{forward:0,right:0,up:0,turn:0},'second touch recovers stale pointer and resets');
 assert.equal(leftKnob.style.transform,'','second touch recovery centres knob');
 // 6. Failed setPointerCapture falls back to touch tracking, drags outside the stick, and ignores a second finger lifting while the first stays down.
 leftEl.setPointerCapture=()=>{throw Error('NotFoundError');};
 const f1Start={identifier:51,clientX:80,clientY:764}, f1Out={identifier:51,clientX:-20,clientY:640}, f2={identifier:52,clientX:120,clientY:800};
 leftEl.dispatch('pointerdown',ptrEv(51,80,764));
 leftEl.dispatch('touchstart',touchEv([f1Start],[f1Start],[f1Start]));
 leftEl.dispatch('touchmove',touchEv([f1Out],[f1Out],[f1Out]));
 assert.ok(sticks.command.up>0.5&&sticks.command.turn>0.5&&leftKnob.style.transform,'touchmove tracks drag outside stick after failed setPointerCapture');
 leftEl.dispatch('pointerdown',ptrEv(52,120,800));
 leftEl.dispatch('touchstart',touchEv([f1Out,f2],[f2],[f1Out,f2]));
 leftEl.dispatch('touchend',touchEv([f1Out],[f2],[f1Out]));
 leftEl.dispatch('pointerup',ptrEv(52,120,800));
 assert.ok(sticks.command.up>0.5&&sticks.command.turn>0.5&&leftEl.classList.contains('held'),'lifting second finger preserves first finger ownership');
 leftEl.dispatch('touchend',touchEv([],[f1Out],[]));
 assert.deepEqual(sticks.command,{forward:0,right:0,up:0,turn:0},'lifting first finger after failed capture resets command');
 assert.equal(leftKnob.style.transform,'','lifting first finger after failed capture centres knob');
 delete leftEl.setPointerCapture;
 delete leftEl.hasPointerCapture;
 // 7. Mixed input: ending an unrelated touch or touching the same stick must not release a stick held by a mouse or pen pointer (captured or failed capture).
 for (const [pointerType, failCapture, baseId] of [['mouse', false, 61], ['mouse', true, 71], ['pen', true, 81]]) {
  leftEl.setPointerCapture = failCapture ? () => { throw Error('NotFoundError'); } : () => {};
  leftEl.hasPointerCapture = id => !failCapture && id === baseId;
  leftEl.dispatch('pointerdown', ptrEv(baseId, 20, 700, { pointerType }));
  assert.ok(sticks.command.up > 0.5 && leftEl.classList.contains('held'), `${pointerType} (failCapture=${failCapture}) deflects left stick`);
  fireWin('touchend', touchEv([], [{ identifier: baseId + 1, clientX: 200, clientY: 200 }], []));
  assert.ok(sticks.command.up > 0.5 && leftEl.classList.contains('held') && leftKnob.style.transform !== '', `unrelated touchend preserves held ${pointerType} stick (failCapture=${failCapture})`);
  const sameStickTouch = { identifier: baseId + 2, clientX: 80, clientY: 764 };
  leftEl.dispatch('pointerdown', ptrEv(baseId + 2, 80, 764, { pointerType: 'touch' }));
  leftEl.dispatch('touchstart', touchEv([sameStickTouch], [sameStickTouch], [sameStickTouch]));
  leftEl.dispatch('touchend', touchEv([], [sameStickTouch], []));
  leftEl.dispatch('pointerup', ptrEv(baseId + 2, 80, 764, { pointerType: 'touch' }));
  assert.ok(sticks.command.up > 0.5 && leftEl.classList.contains('held') && leftKnob.style.transform !== '', `touch on same stick does not steal or release held ${pointerType} stick (failCapture=${failCapture})`);
  fireWin('pointerup', ptrEv(baseId, 20, 700, { pointerType }));
  assert.deepEqual(sticks.command, { forward: 0, right: 0, up: 0, turn: 0 }, `${pointerType} pointerup resets command (failCapture=${failCapture})`);
  assert.equal(leftKnob.style.transform, '', `${pointerType} pointerup centres knob (failCapture=${failCapture})`);
 }
 delete leftEl.setPointerCapture;
 delete leftEl.hasPointerCapture;
}
sticks.show(false);
returnButton.remove(); document.getElementById('droneLeft').remove(); document.getElementById('droneRight').remove();
{
 const freeSticks=createDroneSticks(()=>{},true);
 freeSticks.show(true);
 assert.equal(document.getElementById('droneReturn'),null,'standalone drone mode omits the floating ROAD button on phones');
 freeSticks.show(false);
 document.getElementById('droneLeft').remove(); document.getElementById('droneRight').remove();
}
const main=readFileSync(new URL('../web/src/main.ts',import.meta.url),'utf8');
const noteSetup=main.slice(main.indexOf('const settingsRoomPauseNote ='),main.indexOf('function syncPauseUI():'));
for(const touchDevice of [false,true]){
 const panel=new Element(),heading=Object.assign(new Element(),{id:'settingsHeader'});panel.append(heading);
 const note=new Function('touchDevice','settingsPanel',noteSetup.replace(")!.after",").after")+'return settingsRoomPauseNote;')(touchDevice,panel);
 assert.equal(panel.children.length,touchDevice?1:2);if(note){assert.equal(panel.children[1],note);assert.equal(note.textContent,'A room keeps going when you pause.');assert.equal(note.hidden,true);}
 const visibility=main.match(/  if \(settingsRoomPauseNote\) settingsRoomPauseNote.hidden = !room;/)[0];
 for(const room of [false,true,false]){new Function('settingsRoomPauseNote','room',visibility)(note,room);if(note)assert.equal(note.hidden,!room);}
}
const block=main.slice(main.indexOf('    if (miniMap) {',main.indexOf('  culvertMouths?.update')),main.indexOf('    // Paused frames return early'));
const frame=new Function('ctx',`with(ctx){${block}}`);
for(const droneVehicle of [false,true])for(const active of [false,true]){
 const calls=[],vehicle={x:1,z:2,heading:.4},state={x:30,z:40,yaw:.8};
 frame({miniMap:{setFlight:v=>calls.push(['flight',v]),show:v=>calls.push(['show',v]),update:(...args)=>calls.push(['map',...args])},drone:{active,state},droneVehicle,playing:!active,clockRuns:true,mapTimer:1,realDt:.05,refreshMap(){},boss:null,vehicle,mapStops:[],mapMarks:[],mapCars:[]});
 assert.deepEqual(calls.slice(0,2),[['flight',active],['show',true]]);assert.deepEqual(calls[2].slice(1,5),[.05,active?30:1,active?40:2,active?-.8:.4]);assert.equal(calls[2][8],active&&!droneVehicle?vehicle:null,'the parked car shows under a car-launched drone only');
}
const hintsSource=main.slice(main.indexOf('    const hints ='),main.indexOf("    document.querySelector<HTMLDetailsElement>('#pauseKeys')"));
const pauseHints=new Function('ctx',`with(ctx){${hintsSource};return hints;}`);
for(const droneVehicle of [false,true])for(const touchDevice of [false,true])for(const active of [false,true])for(const device of ['keyboard','gamepad']){
 const driving=[['Driving','Controls']],pad=[['Pad','Controls']];
 const hints=pauseHints({drone:{active},droneVehicle,touchDevice,DRONE_HELP,DRONE_TOUCH_HELP,DRONE_FREE_HELP,DRONE_FREE_TOUCH_HELP,gamepad:{device},padKeys:()=>pad,ride:{kind:'car'},mailMode:true,radio:null,TOUCH:driving,DRIVING_TOUCH:driving,KEYS:driving,DRIVING_KEYS:driving});
 assert.deepEqual(hints,active?(droneVehicle?(touchDevice?DRONE_FREE_TOUCH_HELP:DRONE_FREE_HELP):touchDevice?DRONE_TOUCH_HELP:DRONE_HELP):device==='gamepad'?pad:driving);
 if(active&&touchDevice&&!droneVehicle)assert.deepEqual(hints,[['Left stick','Climb and turn'],['Right stick','Fly'],['RETURN TO CAR','Fly back. LAND NOW lands at once.']]);
 if(active&&droneVehicle)assert.ok(hints.some(([k,v])=>k==='R'||/nearest road/i.test(v))&&!(touchDevice&&hints.some(([k])=>k==='ROAD'))&&!hints.some(([,v])=>/land|car/i.test(v)),'the standalone drone pause keys put it on the road (via R or Settings, no ROAD button on phones) and name no car');
}
for(const touchDevice of [false,true]){
 const hints=pauseHints({drone:{active:true},droneVehicle:true,touchDevice,DRONE_HELP,DRONE_TOUCH_HELP,DRONE_FREE_HELP,DRONE_FREE_TOUCH_HELP,gamepad:{device:'keyboard'},padKeys:()=>[],ride:{kind:'drone'},mailMode:false,radio:{},TOUCH:[],DRIVING_TOUCH:[],KEYS:[],DRIVING_KEYS:[]});
 assert.deepEqual(hints.at(-1),touchDevice?['RADIO','Next station']:['T','Radio'],'standalone drone pause keys include radio when available');
}
// Phone drone radio placement: never moves under enlarged minimap, and never overlaps flight sticks in tight safe-area viewports.
{
 const savedQuery=document.querySelector, savedGet=document.getElementById;
 const runPlacement=(w,h,safeRect,blocks,enlarged=false)=>{
  innerWidth=w;innerHeight=h;
  const map=Object.assign(new Element(),{id:'miniMap',rect:blocks['#miniMap']});
  if(enlarged)map.classList.add('enlarged');
  document.getElementById=id=>id==='miniMap'?map:null;
  document.querySelector=sel=>{const r=blocks[sel];return r?Object.assign(new Element(),{rect:r}):null;};
  const chip=new Element('button');chip.style.top='298px';chip.style.left='10px';chip.style.width='158px';
  chip.getBoundingClientRect=()=>{
   const width=parseFloat(chip.style.width)||158,height=chip.classList.contains('droneRadioCompact')?44:56;
   const left=parseFloat(chip.style.left)||0,top=chip.style.top&&chip.style.top!=='auto'?parseFloat(chip.style.top):h-parseFloat(chip.style.bottom)-height;
   return {left,top,right:left+width,bottom:top+height,width,height};
  };
  const radio=Object.assign(Object.create(Radio.prototype),{flight:true,chip,flightProbe:Object.assign(new Element(),{rect:safeRect})});
  radio.placeDroneRadio();
  return {chip,rect:chip.getBoundingClientRect(),hidden:chip.classList.contains('droneRadioHide')};
 };
 try{
  const enlarged=runPlacement(390,844,{left:0,top:0,right:390,bottom:844,width:390,height:844},{
   '#hud':{left:10,top:10,right:168,bottom:100,width:158,height:90},
   '#miniMap':{left:12,top:8,right:378,bottom:402,width:366,height:394},
  },true);
  assert.equal(enlarged.chip.style.top,'298px','enlarged minimap leaves radio position untouched while CSS hides it');
  const tightBlocks={
   '#hud':{left:47,top:10,right:139,bottom:116,width:92,height:106},
   '#miniMap':{left:147,top:10,right:205,bottom:38,width:58,height:28},
   '#gear':{left:307,top:10,right:363,bottom:66,width:56,height:56},
   '#pauseButton':{left:241,top:10,right:297,bottom:66,width:56,height:56},
   '#placesButton':{left:277,top:76,right:363,bottom:132,width:86,height:56},
   '#savePictureButton':{left:213,top:76,right:269,bottom:132,width:56,height:56},
   '#droneLeft':{left:61,top:153,right:193,bottom:285,width:132,height:132},
   '#droneLeft span':{left:61,top:135,right:169,bottom:149,width:108,height:14},
   '#droneRight':{left:227,top:153,right:359,bottom:285,width:132,height:132},
   '#droneRight span':{left:282,top:135,right:304,bottom:149,width:22,height:14},
  };
  const tight=runPlacement(420,320,{left:47,top:0,right:373,bottom:299,width:326,height:299},tightBlocks,false);
  if(!tight.hidden){
   for(const [sel,b] of Object.entries(tightBlocks)) assert.ok(tight.rect.right<=b.left||tight.rect.left>=b.right||tight.rect.bottom<=b.top||tight.rect.top>=b.bottom,'420x320 tight radio clears '+sel);
  }
  const narrowPortraitBlocks={
   '#hud':{left:10,top:10,right:152,bottom:100,width:142,height:90},
   '#miniMap':{left:10,top:110,right:152,bottom:278,width:142,height:168},
   '#gear':{left:254,top:10,right:310,bottom:66,width:56,height:56},
   '#pauseButton':{left:173,top:10,right:244,bottom:66,width:71,height:56},
   '#placesButton':{left:224,top:76,right:310,bottom:132,width:86,height:56},
   '#savePictureButton':{left:160,top:76,right:216,bottom:132,width:56,height:56},
   '#droneLeft':{left:14,top:337,right:123,bottom:446,width:109,height:109},
   '#droneLeft span':{left:14,top:319,right:122,bottom:333,width:108,height:14},
   '#droneRight':{left:197,top:337,right:306,bottom:446,width:109,height:109},
   '#droneRight span':{left:236,top:319,right:263,bottom:333,width:27,height:14},
  };
  const narrowPortrait=runPlacement(320,460,{left:0,top:0,right:320,bottom:460,width:320,height:460},narrowPortraitBlocks,false);
  assert.equal(narrowPortrait.hidden,false,'320x460 places the radio in the clear slot beside the map and below the top buttons');
  for(const [sel,b] of Object.entries(narrowPortraitBlocks)) assert.ok(narrowPortrait.rect.right<=b.left||narrowPortrait.rect.left>=b.right||narrowPortrait.rect.bottom<=b.top||narrowPortrait.rect.top>=b.bottom,'320x460 radio clears '+sel);
  const underFoldedBlocks={...tightBlocks,'#savePictureButton':{left:240,top:76,right:296,bottom:132,width:56,height:56}};
  const underFolded=runPlacement(420,320,{left:47,top:0,right:373,bottom:299,width:326,height:299},underFoldedBlocks,false);
  assert.equal(underFolded.hidden,false,'420x320 with clear space under folded map keeps radio visible');
  for(const [sel,b] of Object.entries(underFoldedBlocks)) assert.ok(underFolded.rect.right<=b.left||underFolded.rect.left>=b.right||underFolded.rect.bottom<=b.top||underFolded.rect.top>=b.bottom,'420x320 under-folded-map radio clears '+sel);
  const impossibleBlocks={...tightBlocks,'#miniMap':{left:147,top:10,right:205,bottom:130,width:58,height:120}};
  const impossible=runPlacement(420,320,{left:47,top:0,right:373,bottom:299,width:326,height:299},impossibleBlocks,false);
  assert.equal(impossible.hidden,true,'impossible tight geometry hides radio instead of overlapping sticks');
 }finally{
  document.querySelector=savedQuery;document.getElementById=savedGet;innerWidth=1440;innerHeight=900;
 }
}
const a=readFileSync(new URL('../web/index.html',import.meta.url),'utf8').match(/<style>([\s\S]*?)<\/style>/)[1];
const b=readFileSync(new URL('../artifact/page.html',import.meta.url),'utf8').match(/<style>([\s\S]*?)<\/style>/)[1];assert.equal(a,b,'page style blocks remain identical');
assert.ok(a.includes('body:not(.tcOn):not(.droneOn) #mailCard>#stopHint:not(:empty)+#mailScore{padding-top:0}'),'tally removes top padding only below a nonempty hint outside drone flight');
assert.doesNotMatch(a,/body:not\(\.tcOn\) #mailCard>#mailScore\{padding-top:0\}/,'no unconditional zero top padding on a lone tally');
assert.ok(a.includes(':not(.indoorOn):has(#placesButton:not([hidden])) #pauseButton'),'indoor controls close the chip gap');
assert.ok(a.includes(':not(.indoorOn):has(#placesButton:not([hidden])) #bigMapButton'),'indoor map closes the chip gap');
console.log('PASS lower HUD and photo clearance, short-column fallback, desktop chat default, cached bubble sizes, pooled label boxes, touch and desktop pause execution, flight fold persistence; room order, header, scroll bounds, disconnect cleanup, 12 px names, drone keycaps and hint timer, phone metrics, flight map parent, fold, north, heading, parked car and actual frame wiring; page CSS parity');
