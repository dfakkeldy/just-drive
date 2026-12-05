#!/usr/bin/env node
// No browser: exercise the production rectangle writer, then use an independent viewport/band oracle.
import assert from 'node:assert/strict';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { readFileSync } from 'node:fs';
import { layoutFaults, targetFaults } from './hud-layout-geometry.mjs';
import { checkTouchControlsMount } from './touch-controls-mount.mjs';
if(process.argv.includes('--prior-empty-document')) {
 try {await checkTouchControlsMount('7c29525');} catch(error) {console.error(error.name+': '+error.message);process.exit(1);}
 process.exit(0);
}
await checkTouchControlsMount();
const source=readFileSync('web/src/phone-controls-layout.ts','utf8');
const css=readFileSync('web/src/phone-layout.ts','utf8');
const carrier=readFileSync('web/index.html','utf8');
const roadHud=readFileSync('web/src/road-condition-hud.ts','utf8');
const browser=readFileSync('tools/phone-hud-browser.mjs','utf8');
assert.match(carrier,/<meta name="apple-mobile-web-app-capable" content="yes">/,'dev carrier declares Home Screen web app capability');
assert.match(carrier,/<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/,'dev carrier declares translucent iOS status bar');
assert.match(carrier,/--safe-top: calc\(max\(var\(--safe-top-raw\), 60px\) \+ 26px\)/,'tall portrait Home Screen enforces blur-band clearance even when safe-area-inset-top is 0');
assert.match(carrier,/#pauseScreen section\{[^}]*max-height:min\(90dvh,100%\)/,'pause dialog section caps its scroll height inside safe-area padding');
assert.match(roadHud,/document\.getElementById\('phoneHint'\) \?\? document\.body/,'road-condition chip mounts inside #phoneHint on phones');
assert.match(roadHud,/body\.tcOn #roadCondition\{[^}]*position:static/,'road-condition chip participates in #phoneHint flow on phones');
assert.match(roadHud,/body\.tcOn #roadCondition\{[^}]*white-space:normal;overflow:visible;text-overflow:clip/,'road-condition chip wraps on phones instead of truncating hazard text');
assert.match(css,/body\.tcOn #phoneHint\{[^}]*display:flex;flex-direction:column/,'phone hint stacks #stopHint and #roadCondition without overlap');
// The built site puts the carrier's <style> after the module CSS, so the landscape strip rule must outrank
// the carrier's body.tcOn.compactPhone #placeArrival min-width by specificity, not by order.
assert.ok(/body\.tcOn\.compactPhone #placeArrival\{[^}]*min-width:min\(220px,100%\)/.test(carrier),'carrier keeps its arrival min-width');
assert.ok(css.includes('body.tcOn.compactPhone #phoneHud #placeArrival{width:fit-content;min-width:0}'),'landscape arrival strip fits its text over the carrier rule');
const legacy=readFileSync('tools/layout-check.mjs','utf8');
assert.ok(browser.includes("document.body.classList.contains('tcOn') && document.documentElement.dataset.mmmReady==='true'"),'named Just Drive waits on the hidden ready signal');
assert.doesNotMatch(browser,/document\.title\s*===\s*['"]settled/,'named pages retain their titles');
assert.match(carrier,/#phoneHud #radio b\{width:auto;white-space:normal;overflow:visible;text-overflow:clip/,'frequency-first station names wrap within their chip');
assert.match(carrier,/#phoneHint #stopHint\{[^}]*white-space:pre-line[^}]*-webkit-line-clamp:2;max-height:36px/,'phone hint keeps two full lines');
assert.match(css,/flex-wrap:nowrap;gap:2px/,'radio is two complete fixed-height lines');
const ordinarySong = 'body.tcOn #radio:not(.lost):not(.weak):not(.call) span{display:none!important}';
assert.equal(css.split(ordinarySong).length - 1, 2, 'both compact radio rules preserve lost, weak and call status');
assert.doesNotMatch(css, /body\.tcOn #radio span\{display:none!important\}/, 'no blanket rule hides radio status');
assert.ok(14*3+2*2+10<=56,'three station-name lines, two gaps, padding and border fit the chip');
assert.match(css,/installPhoneControls\(root\)/,'actual phone grid must install the tested writer');
assert.match(css,/#phoneAux\{width:180px;height:56px\}/,'absolute utility buttons retain their header grid reservation');
assert.match(css,/calc\(22vh - 56px\)/,'short landscape headers clear the band');
const mutations=process.argv.includes('--mutations') ? [
 ['grown-status-ignored','Math.max(56, v.statusHeight ?? 56)','56'],
 ['fixed-portrait-pedals','Math.min(100, available)','100'],
 ['ignore-safe-bottom','const bottom = v.height - v.bottom - 8','const bottom = v.height - 8'],
 ['mail-right-top-limit-removed','const rightTopLimit = (v.top ?? 6) + (v.mail ? 56 : 3 * 56 + 2 * gap);','const rightTopLimit = (v.top ?? 6) + (v.mail ? -999 : 3 * 56 + 2 * gap);'],
 ['landscape-stacking-removed','sideDrive || rightSpace < 142','false'],
 ['landscape-moved-hint-oscillation','else if (el.parentElement === panel && !hidden)','else if (false)'],
 ['landscape-moved-arrival-oscillation','if (arrival) {','if (false && arrival) {'],
 ['unmeasured-arrival-fallback-too-tall','Math.max(14, el.getBoundingClientRect?.().height ?? 14)','Math.max(32, el.getBoundingClientRect?.().height ?? 32)'],
 ['native-safe-area-unobserved','resize.observe(root);','/* native padding changes not observed */'],
 ['readout-overflow-ignored','return start + height + 6 > Math.min(...stops);','return false;'],
 ['writer-not-positioned',": 'absolute',",": 'static',"],
] : [];
async function verify(text, styles=css) {
 const {outputFiles}=await build({stdin:{contents:text,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent'});
 const {phoneControls,placePhoneControls,movePhoneReadouts,phoneReadoutsInSettings,installPhoneControls}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
 let cases=0;
 const views=[];
 for(let width=320;width<=480;width+=20)for(let height=460;height<=1000;height+=20)if(height>=width)
  for(const [bottom,top,safeTop] of [[0,6,0],...(height>=553?[[34,height>=740?92:69,47]]:[]),...(height>=740?[[34,92,0],[34,92,59]]:[])])views.push({width,height,left:0,right:0,bottom,top,safeTop});
 for(let width=500;width<=1100;width+=25)for(let height=265;height<=500;height+=15)if(width>height)
  for(const inset of [false,true])for(const standalone of [false,true])views.push({width,height,left:inset?47:0,right:inset?47:0,bottom:inset?21:0,top:Math.min(standalone?24:6,Math.max(0,.22*height-56)),safeTop:0});
 for(const [width,height,inset] of [[320,568,false],[320,640,false],[360,740,false],[280,653,false],[344,1000,false],[600,400,false],[568,280,false],[320,460,false],[553,375,false],[667,375,true],[568,320,false],[640,360,false],[375,553,false],[375,667,false],[390,664,false],[390,844,false],[393,852,false],[430,932,false]])
  views.push({width,height,left:inset?47:0,right:inset?47:0,bottom:inset?21:0,top:width>height?Math.min(6,Math.max(0,.22*height-56)):6});
 // Standalone short portrait (375x553 with 47/59px top and 34px bottom -> top 69/81): tcReset must clear #gear.
 views.push({width:375,height:553,left:0,right:0,bottom:34,top:69,safeTop:47});
 views.push({width:375,height:553,left:0,right:0,bottom:34,top:81,safeTop:59});
 views.push({width:393,height:852,left:0,right:0,bottom:34,top:92,safeTop:0});
 views.push({width:393,height:852,left:0,right:0,bottom:34,top:92,safeTop:59});
 const inventory=legacy.match(/const SIZES = \(process\.env\.SIZES \?\? '([^']+)'/);assert.ok(inventory,'browser size inventory');
 for(const token of inventory[1].split(/\s+/)){
  const [w,h]=token.replace('-plain','').split('x').map(Number);
  for(const safe of token.endsWith('-plain')?[false]:[false,true]) {
   const portrait=h>=w,left=safe&&!portrait?47:0,bottom=safe?(portrait?34:21):0,safeTop=safe&&portrait?47:0;
   views.push({width:w,height:h,left,right:left,bottom,top:portrait?safeTop+6:Math.min(6,Math.max(0,.22*h-56)),safeTop});
  }
 }
 for(const {width,height,left,right,bottom,top,safeTop=0} of views)for(const hintHeight of (width>height?[0,14,36]:[0,36,96,186]))for(const mail of [false,true])for(const pull of [false,true]) {
  const elements=new Map();
  const find=id=>{if(!elements.has(id))elements.set(id,{style:{removeProperty(k){delete this[k];}}});return elements.get(id);};
  placePhoneControls(phoneControls({width,height,left,right,bottom,top,hintHeight,mail,pull}),find);
  const boxes=[...elements.entries()].filter(([,e])=>e.style.position).map(([id,e])=>{
   assert.equal(e.style.position,id==='savePictureButton'?'fixed':'absolute','the applied rectangle must own placement');
   const x=parseFloat(e.style.left),y=parseFloat(e.style.top),w=parseFloat(e.style.width),h=parseFloat(e.style.height);
   return {id,x,y,w,h};
  });
  const overlap=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.01&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.01;
  const landscape=width>height;
  const band={x:width/4,y:height*(landscape?.22:.30),w:width/2,h:height*(landscape?.56:.42)};
  for(const b of boxes) {
   assert.ok(b.w>=(['mailButton','cameraButton'].includes(b.id)?64:56)&&b.h>=(['mailButton','cameraButton'].includes(b.id)?64:56),'touch minimum '+b.id);
   const utility=['tcReset','tcView','tcHorn'].includes(b.id);
   const minTop=landscape&&utility?top:top+56;
   assert.ok(b.x>=left-.01&&b.x+b.w<=width-right+.01&&b.y>=minTop-.01&&b.y+b.h<=height-bottom+.01,'viewport/top row clearance '+JSON.stringify({width,height,bottom,b}));
   assert.ok(!overlap(b,band),'protected driving band '+JSON.stringify({width,height,bottom,b}));
  }
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)assert.ok(!overlap(boxes[i],boxes[j]),'controls overlap '+boxes[i].id+' '+boxes[j].id);
  const statusHeight=!landscape&&!mail&&pull&&width===280?75:56;
  const view={statusHeight,width,height,left,right,bottom,top,hintHeight:landscape&&mail?Math.max(36,hintHeight):hintHeight,mail,pull};
  const menu=phoneReadoutsInSettings(view), x0=left+8, x1=width-right-8, gap=4;
  const strip=Math.min(190,.22*width,.25*width-12-left), info=[];
  const add=(id,x,y,w,h)=>info.push([id,x,y,x+w,y+h]);
  const gearRight=landscape?x1-186:x1;
  add('gear',gearRight-56,top,56,56);
  const places=mail?0:80;
  if(places)add('placesButton',gearRight-62-places,top,places,56);
  // Model the rendered bar, including padding. The old content-box cap spilled 10px into a 6px gap.
  const droneInFlow=!boxes.some(b=>b.id==='droneButton'), statusEnd=gearRight-62-places-(places?6:0)-(droneInFlow?62:0);
  if(droneInFlow)add('droneButton',gearRight-118,top,56,56);
  const statusWidth=Math.min(landscape?Infinity:440,statusEnd-x0);
  const lineRule=styles.match(/body\.tcOn\.compactPhone #phoneLine\{([^}]+)\}/)?.[1];assert.ok(lineRule,'phone line CSS');
  const padding=Number(lineRule.match(/padding:2px (\d+)px/)[1])*2;
  const borderBox=/box-sizing:border-box/.test(lineRule), fits=/width:fit-content/.test(lineRule);
  assert.ok(/max-width:100%/.test(lineRule),'phone line caps its width');
  for(const content of [36,120,360,600]) {
    const paintedWidth=borderBox?Math.min(fits?content+padding:statusWidth,statusWidth):Math.min(content,statusWidth)+padding;
    assert.ok(paintedWidth<=statusWidth+.01,'speed bar ends at least 6px before gear or DRONE '+JSON.stringify({width,height,statusWidth,paintedWidth}));
    if(borderBox&&content+padding<statusWidth)assert.equal(paintedWidth,content+padding,'short bar fits its content');
  }
  add(mail?'phoneLine':'hud',x0,top,statusWidth,statusHeight);
  if(hintHeight&&!(landscape&&menu))add(mail?'stopHint':'placeArrival',x0,top+statusHeight+6,landscape||height<600?strip:x1-x0-62,landscape?(mail?36:14):hintHeight);
  const start=top+statusHeight+12+(landscape?(mail?36:14):hintHeight);
  assert.match(styles,/body\.tcOn #miniMapHead\{[^}]*min-height:56px/,'folded and settings phone map header keeps 56 px touch target');
  const openMapHead=styles.match(/body\.tcOn #phoneHud #miniMap:not\(\.folded\):not\(\.enlarged\) #miniMapHead\{([^}]+)\}/)?.[1];
  assert.ok(openMapHead,'open phone map header has a compact rule');
  const openMapHeadMin=Number(openMapHead.match(/min-height:(\d+)px/)?.[1]);
  assert.ok(Number.isFinite(openMapHeadMin)&&openMapHeadMin>=16&&openMapHeadMin<=24,'open phone map header stays compact (16-24 px)');
  if(!menu) for(const folded of [false,true])for(const photo of [false,true]) {
   const rows=[...info], push=(...b)=>rows.push(b), mapWidth=folded?58:Math.min(landscape?78:86,landscape?Math.max(58,(strip-gap)*.8/1.8):strip);
   const mapHeight=folded?58:mapWidth+(mapWidth<68?32:openMapHeadMin);
   push('miniMap',x0,start,x0+mapWidth,start+mapHeight);
   if(landscape){
    const col=Math.max(58,(strip-gap)*.8/1.8), row=56+Math.max(0,mapHeight-116)/2;
    if(mail)push('relief',x0+col+gap,start,x0+strip,start+56);
    push('radio',x0+col+gap,start+row+gap,x0+strip,start+row+gap+56);
    if(mail&&photo)push('photoTag',x0,start+2*row+2*gap,x0+strip,start+2*row+2*gap+(height<320?23:36));
   }else{
    if(mail)push('relief',x0,start+mapHeight+gap,x0+strip,start+mapHeight+gap+56);
    const radioY=start+mapHeight+2*gap+(mail?56:0);
    push('radio',x0,radioY,x0+strip,radioY+56);
    if(mail&&photo)push('photoTag',x0,radioY+56+gap,x0+strip,radioY+56+gap+(height<=700?23:49));
   }
   const controls=boxes.map(b=>[b.id==='tcSteer'?'tcTrack':b.id,b.x,b.y,b.x+b.w,b.y+b.h]);
   const list=[...rows,...controls], safe={left,right,top:safeTop,bottom};
   assert.deepEqual(layoutFaults(list,width,height,[],safe),[],'browser geometry rules '+JSON.stringify(view));
   assert.deepEqual(targetFaults(list,['miniMap','radio','relief','gear','tcReset','tcView','tcHorn','tcBrake','tcGo','tcPull','mailButton','cameraButton']),[],'browser touch-size rules');
  }
  else {
   const list=[...info,...boxes.map(b=>[b.id==='tcSteer'?'tcTrack':b.id,b.x,b.y,b.x+b.w,b.y+b.h])];
   assert.deepEqual(layoutFaults(list,width,height,[],{left,right,top:safeTop,bottom}),[],'browser geometry with readouts in settings '+JSON.stringify(view));
  }
  assert.equal(boxes.some(b=>b.id==='tcPull'),pull,'PULL presence');
  assert.equal(boxes.some(b=>b.id==='mailButton'),mail,'MAIL presence');
  assert.equal(boxes.some(b=>b.id==='savePictureButton'),!mail,'Save picture presence');
  placePhoneControls(null,find);assert.ok([...elements.values()].every(e=>!e.style.position),'orientation/mode change restores grid placement');
  cases++;
 }
 // Reparent the same nodes; their bindings and readout identities must survive the narrow-view menu.
 const home={children:[],appendChild(e){e.parentElement=this;this.children.push(e);}}, panel={...home,children:[],hidden:true};
 const radio={listener:()=>{}}, map={}, readouts={parentElement:home,children:[map,radio]};
 movePhoneReadouts(true,readouts,home,panel);assert.equal(readouts.parentElement,panel);assert.equal(panel.hidden,false);
 assert.equal(readouts.children[1],radio);assert.ok(radio.listener);
 movePhoneReadouts(false,readouts,home,panel);assert.equal(readouts.parentElement,home);assert.equal(panel.hidden,true);
 assert.ok(phoneReadoutsInSettings({width:390,height:844,left:0,right:0,bottom:0,mail:false,pull:false,statusHeight:700,hintHeight:0}),'grown status reserves space before readouts');
 assert.ok(phoneReadoutsInSettings({width:667,height:375,left:47,right:47,bottom:21,mail:true,pull:false}));
 assert.ok(!phoneReadoutsInSettings({width:844,height:390,left:0,right:0,bottom:0,mail:true,pull:false}));
 // Native safe-area CSS changes need no window resize or DOM-style mutation.
 const all=[],resizeHooks=[],mutationHooks=[];
 let customHintHeight=null,customStopHeight=null,customArrivalHeight=null,customRoadHeight=17;
 class Element {
  id='';children=[];parentElement=null;hidden=false;style={removeProperty(k){delete this[k];}};classes=new Set(['tcOn']);
  classList={contains:k=>this.classes.has(k),add:k=>this.classes.add(k),remove:k=>this.classes.delete(k),toggle:(k,on)=>on?this.classes.add(k):this.classes.delete(k)};
  constructor(id=''){this.id=id;all.push(this);}
  appendChild(e){if(e.parentElement)e.parentElement.children=e.parentElement.children.filter(x=>x!==e);e.parentElement=this;this.children.push(e);return e;}
  insertBefore(e,b){this.appendChild(e);this.children.pop();this.children.splice(this.children.indexOf(b),0,e);}
  getBoundingClientRect(){
   if(this.id==='phoneHint'&&customHintHeight!==null)return {height:customHintHeight};
   if(this.id==='stopHint'&&customStopHeight!==null)return {height:customStopHeight};
   if(this.id==='placeArrival'&&customArrivalHeight!==null)return {height:this.hidden?0:customArrivalHeight};
   if(this.id==='roadCondition')return {height:this.hidden?0:customRoadHeight};
   return {height:innerWidth>innerHeight?14:36};
  }
 }
 let safe={top:0,bottom:0};
 const root=new Element('phoneHud'),middle=new Element('phoneMiddle'),readout=new Element('phoneReadouts'),settings=new Element('settings');
 settings.classes.clear();
 const pauseScreen=new Element('pauseScreen');pauseScreen.hidden=true;
 middle.appendChild(readout);settings.appendChild(new Element('startOver'));
 for(const id of ['phoneDrive','phoneHint','stopHint','tcSteer','tcBrake','tcGo','tcReset','tcView','tcHorn','cameraButton','mailButton'])new Element(id);
 globalThis.document={body:new Element('body'),documentElement:new Element('html'),createElement:()=>new Element(),getElementById:id=>all.find(e=>e.id===id)??null};
 globalThis.innerWidth=390;globalThis.innerHeight=844;globalThis.window={visualViewport:{addEventListener(){}}};globalThis.addEventListener=()=>{};
 globalThis.getComputedStyle=()=>({paddingLeft:((safe.left??0)+8)+'px',paddingRight:((safe.right??0)+8)+'px',paddingTop:(safe.top+6)+'px',paddingBottom:(safe.bottom+8)+'px'});
 globalThis.MutationObserver=class{constructor(cb){this.cb=cb;}observe(target){mutationHooks.push({target,cb:this.cb});}};
 globalThis.ResizeObserver=class{constructor(cb){this.cb=cb;}observe(target){resizeHooks.push({target,cb:this.cb});}};
 installPhoneControls(root);
 safe={top:47,bottom:34};
 for(const hook of resizeHooks)if(hook.target===root)hook.cb([]);
 const applied=['tcSteer','tcBrake','tcGo','tcReset','tcView','tcHorn','cameraButton','mailButton'].map(id=>{
  const s=document.getElementById(id).style,x=parseFloat(s.left),y=parseFloat(s.top),w=parseFloat(s.width),h=parseFloat(s.height);
  return [id==='tcSteer'?'tcTrack':id,x,y,x+w,y+h];
 });
 assert.deepEqual(layoutFaults(applied,390,844,[],{top:47,bottom:34,left:0,right:0}),[],'native safe-area update must clear the home indicator without a resize/style event');
 globalThis.innerWidth=667;globalThis.innerHeight=375;safe={top:0,bottom:21,left:47,right:47};
 for(const hook of resizeHooks)if(hook.target===root)hook.cb([]);
 assert.equal(readout.parentElement.id,'phoneReadoutsPanel','actual installer moves narrow readouts');
 assert.equal(document.getElementById('stopHint').parentElement.id,'phoneReadoutsPanel','full landscape hint remains reachable');
 globalThis.innerWidth=390;globalThis.innerHeight=844;safe={top:47,bottom:34};
 for(const hook of resizeHooks)if(hook.target===root)hook.cb([]);
 assert.equal(readout.parentElement,middle,'actual installer restores the same readouts');
 assert.equal(document.getElementById('stopHint').parentElement.id,'phoneHint','actual installer restores the hint');
 // Explore at 320x460: opening Settings (or Pause then Settings) hides #placeArrival so #phoneHint collapses to 0.
 // Readouts must stay in Settings while the modal is open, then return once closed without a hint.
 const fireResize=target=>{for(const hook of resizeHooks)if(hook.target===target)hook.cb([]);};
 const fireMutation=target=>{for(const hook of mutationHooks)if(hook.target===target)hook.cb([]);};
 globalThis.innerWidth=320;globalThis.innerHeight=460;safe={top:0,bottom:0,left:0,right:0};
 document.body.classList.add('exploreMode');
 customHintHeight=72;
 fireResize(document.getElementById('phoneHint'));
 assert.equal(readout.parentElement.id,'phoneReadoutsPanel','320x460 explore with arrival hint moves readouts to settings');
 settings.classList.add('open');
 customHintHeight=0;
 fireMutation(settings);fireResize(document.getElementById('phoneHint'));
 assert.equal(readout.parentElement.id,'phoneReadoutsPanel','opening Settings keeps readouts inside Settings after hint collapses');
 globalThis.innerHeight=470;
 fireResize(root);
 assert.equal(readout.parentElement.id,'phoneReadoutsPanel','resizing viewport while Settings is open keeps readouts inside Settings');
 safe={top:4,bottom:2,left:0,right:0};
 assert.equal(phoneReadoutsInSettings({width:320,height:470,left:0,right:0,bottom:2,top:10,hintHeight:0,statusHeight:56,mail:false,pull:false}),false,'collapsed-hint 320x470 with small insets would return readouts to the HUD without modal retention');
 fireResize(root);
 assert.equal(readout.parentElement.id,'phoneReadoutsPanel','changing safe areas while Settings is open keeps readouts inside Settings');
 globalThis.innerHeight=460;safe={top:0,bottom:0,left:0,right:0};
 settings.classList.remove('open');
 customHintHeight=72;
 fireMutation(settings);fireResize(root);fireResize(document.getElementById('phoneHint'));
 pauseScreen.hidden=false;
 customHintHeight=0;
 fireMutation(pauseScreen);fireResize(document.getElementById('phoneHint'));
 pauseScreen.hidden=true;settings.classList.add('open');
 fireMutation(pauseScreen);fireMutation(settings);fireResize(document.getElementById('phoneHint'));
 assert.equal(readout.parentElement.id,'phoneReadoutsPanel','opening Settings from Pause keeps readouts inside Settings');
 settings.classList.remove('open');
 fireMutation(settings);
 assert.equal(readout.parentElement,middle,'closing Settings with no hint returns readouts to the HUD');
 // Landscape road-condition + stopHint oscillation regression (874x402 standalone, 47 px sides, 21 px bottom):
 // moving #stopHint into Settings shrinks #phoneHint from 56 px to 36 px while #roadCondition stays visible;
 // the layout must settle in Settings without alternating, then return once #roadCondition hides.
 document.body.classList.remove('exploreMode');
 const phoneHint=document.getElementById('phoneHint'),stopHint=document.getElementById('stopHint');
 const roadCondition=new Element('roadCondition');roadCondition.hidden=false;
 phoneHint.appendChild(stopHint);phoneHint.appendChild(roadCondition);
 stopHint.textContent='CAMERA: photo · gear: end shift';
 globalThis.innerWidth=874;globalThis.innerHeight=402;safe={top:18,bottom:21,left:47,right:47};
 customStopHeight=36;customRoadHeight=17;customHintHeight=56;
 fireResize(root);fireResize(phoneHint);
 assert.equal(readout.parentElement.id,'phoneReadoutsPanel','874x402 with 56px hint+road moves readouts to Settings');
 assert.equal(stopHint.parentElement.id,'phoneReadoutsPanel','874x402 moves stopHint to Settings');
 // Simulate #phoneHint shrinking to min-height 36px after #stopHint moves out while #roadCondition remains visible.
 customHintHeight=36;
 for(let pass=0;pass<4;pass++){
  fireResize(phoneHint);
  assert.equal(readout.parentElement.id,'phoneReadoutsPanel','landscape road alert settles in Settings without oscillating (pass '+pass+')');
  assert.equal(stopHint.parentElement.id,'phoneReadoutsPanel','landscape stopHint stays settled in Settings (pass '+pass+')');
 }
 // Once the 5.5s road alert hides, readouts and stopHint return cleanly to the HUD and stay settled.
 roadCondition.hidden=true;
 fireMutation(phoneHint);
 assert.equal(readout.parentElement,middle,'hiding road alert restores readouts to the HUD');
 assert.equal(stopHint.parentElement,phoneHint,'hiding road alert restores stopHint to #phoneHint');
 fireResize(phoneHint);
 assert.equal(readout.parentElement,middle,'restored HUD stays settled');
 // Explore-mode landscape oscillation regression (844x390 standalone, 47 px sides, 21 px bottom):
 // #placeArrival + #roadCondition move readouts to Settings, then PlacesUI moves #placeArrival to #phoneReadoutsPanel,
 // shrinking #phoneHint to just #roadCondition. The planner must stay settled without alternating, then restore once hidden.
 document.body.classList.add('exploreMode');
 stopHint.hidden=true;
 const placeArrival=new Element('placeArrival');placeArrival.hidden=false;placeArrival.textContent='Mabou Village — General Store';
 const readoutPanel=document.getElementById('phoneReadoutsPanel');
 phoneHint.appendChild(placeArrival);
 roadCondition.hidden=false;
 globalThis.innerWidth=844;globalThis.innerHeight=390;safe={top:18,bottom:21,left:47,right:47};
 customArrivalHeight=40;customRoadHeight=30;customHintHeight=73;
 const syncPlacesPhone=()=>{const target=document.body.classList.contains('phoneReadoutsMenu')&&innerWidth>innerHeight?readoutPanel:phoneHint;if(placeArrival.parentElement!==target)target.appendChild(placeArrival);};
 fireResize(root);fireResize(phoneHint);syncPlacesPhone();
 assert.equal(readout.parentElement,readoutPanel,'844x390 explore with arrival+road moves readouts to Settings');
 assert.equal(placeArrival.parentElement,readoutPanel,'PlacesUI moves #placeArrival into Settings panel');
 // #phoneHint now holds only #roadCondition (30 px); six alternating passes must remain settled in Settings.
 customHintHeight=30;
 for(let pass=0;pass<6;pass++){
  fireResize(phoneHint);syncPlacesPhone();
  assert.equal(readout.parentElement,readoutPanel,'explore landscape arrival+road settles in Settings without oscillating (pass '+pass+')');
  assert.equal(placeArrival.parentElement,readoutPanel,'explore #placeArrival stays settled in Settings (pass '+pass+')');
 }
 // Leaving the arrival zone hides #placeArrival inside Settings; layout must restore readouts cleanly.
 placeArrival.hidden=true;
 fireMutation(readoutPanel);syncPlacesPhone();
 assert.equal(readout.parentElement,middle,'hiding #placeArrival inside Settings restores explore readouts to the HUD');
 assert.equal(placeArrival.parentElement,phoneHint,'restored explore HUD returns #placeArrival home');
 // First-arrival sequence at 812x375 standalone (47 px sides, 21 px bottom):
 // a two-line road alert moves readouts to Settings before #placeArrival has ever been measured;
 // entering an arrival zone while in Settings must not trap readouts there once the road alert clears.
 {
  const coldAll=[],coldResize=[],coldMut=[];
  let coldHintH=30,coldRoadH=30;
  class ColdEl {
   id='';children=[];parentElement=null;hidden=false;textContent='';style={removeProperty(k){delete this[k];},setProperty(k,v){this[k]=v;}};classes=new Set(['tcOn','exploreMode']);
   classList={contains:k=>this.classes.has(k),add:k=>this.classes.add(k),remove:k=>this.classes.delete(k),toggle:(k,on)=>on?this.classes.add(k):this.classes.delete(k)};
   constructor(id=''){this.id=id;coldAll.push(this);}
   appendChild(e){if(e.parentElement)e.parentElement.children=e.parentElement.children.filter(x=>x!==e);e.parentElement=this;this.children.push(e);return e;}
   insertBefore(e,b){this.appendChild(e);this.children.pop();this.children.splice(this.children.indexOf(b),0,e);}
   getBoundingClientRect(){
    if(this.id==='phoneHint')return {height:coldHintH};
    if(this.id==='roadCondition')return {height:this.hidden?0:coldRoadH};
    if(this.id==='placeArrival')return {height:0};
    return {height:this.id==='phoneTop'?56:14};
   }
  }
  const cRoot=new ColdEl('phoneHud'),cMid=new ColdEl('phoneMiddle'),cRead=new ColdEl('phoneReadouts'),cSet=new ColdEl('settings');
  cSet.classes.clear();cMid.appendChild(cRead);cSet.appendChild(new ColdEl('startOver'));
  const cHint=new ColdEl('phoneHint'),cRoad=new ColdEl('roadCondition'),cArr=new ColdEl('placeArrival');
  cArr.hidden=true;cArr.textContent='Mabou Village — General Store';
  cHint.appendChild(cRoad);cHint.appendChild(cArr);
  for(const id of ['phoneTop','phoneDrive','stopHint','tcSteer','tcBrake','tcGo','tcReset','tcView','tcHorn'])new ColdEl(id);
  const cBody=new ColdEl('body');cBody.classes.add('homeScreen');
  const prevDoc=globalThis.document,prevMO=globalThis.MutationObserver,prevRO=globalThis.ResizeObserver;
  globalThis.document={body:cBody,documentElement:new ColdEl('html'),createElement:()=>new ColdEl(),getElementById:id=>coldAll.find(e=>e.id===id)??null};
  globalThis.MutationObserver=class{constructor(cb){this.cb=cb;}observe(target){coldMut.push({target,cb:this.cb});}};
  globalThis.ResizeObserver=class{constructor(cb){this.cb=cb;}observe(target){coldResize.push({target,cb:this.cb});}};
  globalThis.innerWidth=812;globalThis.innerHeight=375;safe={top:18,bottom:21,left:47,right:47};
  try {
   installPhoneControls(cRoot);
   const cPanel=globalThis.document.getElementById('phoneReadoutsPanel');
   assert.equal(cRead.parentElement,cPanel,'812x375 standalone two-line road alert moves readouts to Settings before any arrival');
   // Enter an arrival zone while readouts are already in Settings: PlacesUI places #placeArrival directly into Settings (height 0 while hidden).
   cArr.hidden=false;cPanel.appendChild(cArr);
   for(const h of coldMut)if(h.target===cPanel)h.cb([]);
   assert.equal(cRead.parentElement,cPanel,'unmeasured arrival stays in Settings while road alert is still visible');
   // Road alert clears: 14 px landscape arrival strip fits on the HUD, so readouts must return.
   cRoad.hidden=true;coldHintH=0;
   for(const h of coldMut)if(h.target===cHint)h.cb([]);
   assert.equal(cRead.parentElement,cMid,'clearing road alert restores readouts even with an unmeasured first arrival in Settings');
  } finally {
   globalThis.document=prevDoc;globalThis.MutationObserver=prevMO;globalThis.ResizeObserver=prevRO;
  }
 }
 return cases;
}
console.log('PASS '+await verify(source)+' production size/hint-grid layouts using browser geometry rules, native safe-area lifecycle, PULL and menu restoration');
if(process.argv.includes('--mutations')) {
 assert.ok(css.includes('box-sizing:border-box;width:fit-content;max-width:100%'),'speed bar mutation anchor');
 await assert.rejects(()=>verify(source,css.replace('box-sizing:border-box;width:fit-content;max-width:100%','width:fit-content;max-width:100%')),{name:'AssertionError'},'content-box speed bar must fail the same gap assertion');
 console.log('KILLED padded-speed-bar-overflow (assertion failure)');
 assert.ok(css.includes('body.tcOn #phoneHud #miniMap:not(.folded):not(.enlarged) #miniMapHead{min-height:20px;'),'compact map header mutation anchor');
 await assert.rejects(()=>verify(source,css.replace('body.tcOn #phoneHud #miniMap:not(.folded):not(.enlarged) #miniMapHead{min-height:20px;','body.tcOn #phoneHud #miniMap:not(.folded):not(.enlarged) #miniMapHead{min-height:56px;')),{name:'AssertionError'},'bloated 56 px open phone map header must fail');
 console.log('KILLED bloated-open-phone-map-head (assertion failure)');
}
for(const [name,from,to] of mutations){assert.equal(source.split(from).length,2,name+' anchor');await assert.rejects(()=>verify(source.replace(from,to)),{name:'AssertionError'});console.log('KILLED '+name+' (assertion failure)');}
