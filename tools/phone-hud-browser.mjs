#!/usr/bin/env node
import { checkScrollMore } from './scroll-more-browser.mjs';
// Parent-run only: one serial CDP browser job, PNGs and rectangle evidence in OUT.
// OUT="$PWD/data/work/phone-hud-delivery" WEB_PORT=5368 CDP_PORT=9568 VITE_MP=1 HUD=1 RUN=phone-hud-browser.mjs VIEWS="phone|x=1" tools/yard-shots.sh 844 390
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { cdp, cdpFetch } from './cdp.mjs';
import { mpLayoutScript } from './mp-layout-fixture.mjs';
const [out,first]=process.argv.slice(2), base=new URL(first).origin, port=process.env.CDP_PORT??'9568';
mkdirSync(out,{recursive:true});
const defaultSizes=[[320,568],[844,390],[932,430],[1000,462],[390,844],[393,852],[430,932],[375,553],[375,667],[390,664],[553,375],[667,375,true],[568,320],[640,360],[320,460],[280,653]];
const wanted=(process.env.SIZES??'').trim().split(/\s+/).filter(Boolean);
const sizeKey=([w,h,safe])=>`${w}x${h}${safe?'-safe':''}`;
for(const name of wanted)assert.ok(defaultSizes.some(s=>sizeKey(s)===name),'unknown phone size '+name);
const sizes=defaultSizes.filter(s=>!wanted.length||wanted.includes(sizeKey(s)));
const ids=['phoneLine','hud','shiftHud','stopHint','roadCondition','miniMap','relief','radio','photoTag','gear','pauseButton','droneButton','tcReset','tcView','tcHorn','tcTrack','tcBrake','tcGo','tcPull','cameraButton','mailButton','placesButton','bikeJump','savePictureButton'];
const LONGEST_ROAD_LABEL='Temperature dropping · slushy roads, icy bridges';
const controls=['gear','pauseButton','droneButton','tcReset','tcView','tcHorn','tcSteer','tcBrake','tcGo','tcPull','cameraButton','mailButton','miniMapHead','relief','radio','placesButton','savePictureButton'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const overlaps=(a,b,epsilon=1)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+epsilon && Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+epsilon;
const evidence=[],failures=[];
for(const [name,query] of [['mail','mode=mail'],['drive','mode=explore'],['just-drive','mode=explore&site=just'],['bike','mode=explore&vehicle=bike'],['just-bike','mode=explore&site=just&vehicle=bike']]) for(const [width,height,safeLandscape=false] of sizes) {
  const safe={left:safeLandscape?47:0,right:safeLandscape?47:0,bottom:safeLandscape?21:0,top:0};
  const tab=await(await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
  const connection=await cdp(tab.webSocketDebuggerUrl), {send}=connection;
  const read=async expression=>{
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    assert.ok(!r.error,JSON.stringify(r.error)); return r.result.result.value;
  };
  const until=async expression=>{for(let k=0;k<180;k++){if(await read(expression))return;await sleep(500);}throw Error('timeout: '+expression);};
  const settle=()=>read(`new Promise(r=>{const t=setTimeout(r,120);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(t);r();}));})`);
  const shot=async suffix=>writeFileSync(`${out}/${name}-${width}x${height}${safeLandscape?'-safe':''}${suffix}.png`,Buffer.from((await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).result.data,'base64'));
  const snapshot=async()=>read(`(() => {
    const visible=e=>e && e.getClientRects().length && !e.closest('[hidden]') && getComputedStyle(e).visibility!=='hidden' && getComputedStyle(e).display!=='none';
    const exposed=e=>{
      const r=e.getBoundingClientRect();
      let left=Math.max(0,r.left), top=Math.max(0,r.top), right=Math.min(innerWidth,r.right), bottom=Math.min(innerHeight,r.bottom);
      for(let p=e.parentElement;p;p=p.parentElement){
        const s=getComputedStyle(p), pb=p.getBoundingClientRect();
        const cl=pb.left+(parseFloat(s.borderLeftWidth)||0), ct=pb.top+(parseFloat(s.borderTopWidth)||0);
        if(/hidden|clip|auto|scroll/.test(s.overflowX)){left=Math.max(left,cl);right=Math.min(right,cl+p.clientWidth);}
        if(/hidden|clip|auto|scroll/.test(s.overflowY)){top=Math.max(top,ct);bottom=Math.min(bottom,ct+p.clientHeight);}
      }
      const width=Math.max(0,right-left), height=Math.max(0,bottom-top);
      const at=width>0&&height>0?document.elementFromPoint((left+right)/2,(top+bottom)/2):null;
      return {left,top,right,bottom,width,height,hit:at===e||e.contains(at)};
    };
    const measure=id=>{const e=document.getElementById(id);if(!visible(e))return null;const b=e.getBoundingClientRect();const at=document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2);return {id,left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,height:b.height,hit:at===e||e.contains(at)};};
    const items=${JSON.stringify([...new Set([...ids,...controls])])}.map(measure).filter(Boolean);
    const m=document.getElementById('miniMap'), c=document.getElementById('miniMapCanvas');
    const mapOpen=!!m && visible(m) && !!m.closest('#phoneHud') && !m.classList.contains('folded') && !m.classList.contains('enlarged');
    const mapFolded=!!m && visible(m) && !!m.closest('#phoneHud') && m.classList.contains('folded') && !m.classList.contains('enlarged');
    const canvas=mapOpen && visible(c) ? { ...measure('miniMapCanvas'), exposed: exposed(c) } : null;
    return { items, inMenu: document.body.classList.contains('phoneReadoutsMenu'), mapOpen, mapFolded, canvas, placeArrival: measure('placeArrival'), headText: document.getElementById('miniMapHead')?.textContent ?? '' };
  })()`);
  const tap=async(box,id)=>{
    const x=(box.left+box.right)/2, y=(box.top+box.bottom)/2;
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const boxes=async()=>(await snapshot()).items;
  const inspect=async state=>{
    assert.equal(await read(`(()=>{const style=id=>getComputedStyle(document.getElementById(id)),base=style('tcReset');return ['placesButton','pauseButton'].every(id=>{const e=document.getElementById(id);if(!e||!e.getClientRects().length)return true;const s=style(id);return s.fontWeight==='700'&&s.fontSize==='12px'&&s.letterSpacing===base.letterSpacing&&s.borderTopColor===base.borderTopColor&&s.borderRadius==='10px';})&&base.fontWeight==='700'&&base.fontSize==='12px'&&base.borderRadius==='10px'&&style('gear').fontSize==='20px';})()`),true,'word tiles share touch type and rims; gear keeps its glyph size');
    assert.equal(await read(`(()=>['tcReset','tcView','tcHorn'].every(id=>{const e=document.getElementById(id),s=getComputedStyle(e),b=e.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);const text=r.getBoundingClientRect();return text.left>=b.left+parseFloat(s.borderLeftWidth)&&text.right<=b.right-parseFloat(s.borderRightWidth)&&text.top>=b.top&&text.bottom<=b.bottom;}))()`),true,'RESET, VIEW and HORN labels fit their tiles at the shared type size');
    const { items: all, inMenu, mapOpen, canvas, placeArrival } = await snapshot();
    const list=all.filter(b=>ids.includes(b.id)), buttons=all.filter(b=>controls.includes(b.id));
    for(const b of list) assert.ok(b.left>=safe.left-1&&b.top>=safe.top-1&&b.right<=width-safe.right+1&&b.bottom<=height-safe.bottom+1,`${b.id} outside viewport`);
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)assert.ok(!overlaps(list[i],list[j]),`${list[i].id} overlaps ${list[j].id}`);
    for(const id of ['tcTrack','tcBrake','tcGo','gear','pauseButton','droneButton','tcReset','tcView','tcHorn'])assert.ok(list.some(b=>b.id===id),'missing '+id);
    for(const b of buttons){
      if(b.id==='miniMapHead'&&mapOpen){
        assert.ok(b.width>=55.5&&b.height>=16&&b.height<=36,`open miniMapHead compact bounds (${b.width}x${b.height})`);
        continue;
      }
      const minimum=b.id==='mailButton'?64:56;assert.ok(b.width>=minimum&&b.height>=minimum,`${b.id} too small`);
    }
    if(mapOpen){
      const map=list.find(b=>b.id==='miniMap'), head=buttons.find(b=>b.id==='miniMapHead');
      assert.ok(map&&map.width>=56&&map.height>=56,'open miniMap card keeps full touch size');
      assert.ok(canvas&&canvas.width>=55.5&&canvas.height>=55.5&&Math.abs(canvas.width-canvas.height)<=1,`open miniMapCanvas is square and full touch size (${canvas?.width}x${canvas?.height})`);
      assert.ok(canvas.exposed.width>=55.5&&canvas.exposed.height>=55.5&&canvas.exposed.width>=canvas.width-1&&canvas.exposed.height>=canvas.height-1,`open miniMapCanvas is unclipped (${canvas.exposed.width}x${canvas.exposed.height} of ${canvas.width}x${canvas.height})`);
      assert.ok(canvas.hit&&canvas.exposed.hit,'open miniMapCanvas exposed centre receives touches');
      assert.ok(map.height-canvas.height<=38,`open miniMap card stays tight to its circle (${map.height} vs ${canvas.height})`);
      if(map.width>=72) assert.ok(head&&head.height<=24,`open miniMapHead stays one compact row (${head?.height})`);
    }
    assert.deepEqual(buttons.filter(b=>!b.hit).map(b=>b.id),[],'control centres receive touches');
    if(name==='mail') {
      assert.ok(!list.some(b=>b.id==='savePictureButton'),'mail keeps its own camera');
      const m=list.find(b=>b.id==='mailButton'), c=list.find(b=>b.id==='cameraButton'), go=list.find(b=>b.id==='tcGo');
      assert.ok(m&&c&&go,'MAIL, CAMERA and GO present'); assert.ok(m.width>=64&&m.height>=64&&c.width>=64&&c.height>=64);
      assert.ok(m.right>=width-safe.right-24&&m.bottom<=go.top&&go.top-m.bottom<=16,'MAIL directly above GO at right edge');
      const beside=Math.abs(c.bottom-m.bottom)<=1&&c.right<=m.left&&m.left-c.right<=16;
      const above=Math.abs(c.right-m.right)<=1&&c.bottom<=m.top&&m.top-c.bottom<=16;
      assert.ok(beside||above,'CAMERA beside MAIL, or immediately above it on a short safe-area viewport');
      if(width>height){
        const band={left:width*.25,right:width*.75,top:height*.22,bottom:height*.78};
        for(const b of list)assert.ok(!overlaps(b,band,.01),`${b.id} enters central driving band`);
      }
      assert.ok(list.some(b=>b.id==='phoneLine'),'compact status present');
      assert.ok(!list.some(b=>b.id==='hud'||b.id==='shiftHud'),'old stacked status hidden');
    } else {
      assert.ok(!list.some(b=>b.id==='mailButton'||b.id==='cameraButton'||b.id==='shiftHud'||b.id==='relief'),'drive mode hides mail functions');
      assert.ok(list.some(b=>b.id==='savePictureButton'),'drive mode has a save picture button');
      assert.ok(list.find(b=>b.id==='hud')?.width>=52,'drive status keeps its width');
      assert.ok(await read(`document.body.classList.contains('compactPhone')`),'shared compact free-drive grid');
      if(name.endsWith('bike')){assert.equal(await read(`document.body.classList.contains('bikeMode')`),true);assert.ok(list.some(b=>b.id==='tcPull'),'bike pull retained');}
    }
    const clearBand=width>height ? {left:width*.25,right:width*.75,top:height*.22,bottom:height*.78}
      : {left:width*.25,right:width*.75,top:height*.30,bottom:height*.72};
    // Chrome rounds rendered positions to 1/64 px. Allow that rounding at the band edge.
    for(const b of list)assert.ok(!overlaps(b,clearBand,1/64),`${b.id} enters ${width>height?'landscape':'portrait'} clear band`);
    evidence.push({name,width,height,insets:safe,state,multiplayer:true,rectangles:all});
    return { list, buttons, inMenu, mapOpen, canvas, placeArrival };
  };
  try {
    await send('Page.enable');await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.clear();localStorage.setItem('mmm.mp','1');localStorage.setItem('mmm.picture','fast');`});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:mpLayoutScript});
    const origin=new URL(base); if(name.startsWith('just-'))origin.hostname='localhost';
    await send('Page.navigate',{url:`${origin.origin}/mabou?${query}&touch=1&q=low&res=1&hud=1&title=1`});
    await until(`!!window.mmm?.vehicle && document.documentElement.dataset.mmmReady==='true' && !!document.getElementById('titleStart')`);
    await until(`!!document.querySelector('#titleCard .mpControl .mpToggle[aria-checked="true"]')`);
    if(name==='mail') {
      if(safeLandscape) await read(`Object.entries({'--test-safe-left':'47px','--test-safe-right':'47px','--test-safe-bottom':'21px'}).forEach(([k,v])=>document.documentElement.style.setProperty(k,v))`);
      assert.equal(await read(`['shiftHud','mailCard','phoneStatus'].every(id=>getComputedStyle(document.getElementById(id)).visibility==='hidden')`),true,'no live mail HUD before play');
    }
    {
      await read(`document.getElementById('titleCard').scrollTop=0;new Promise(requestAnimationFrame)`);
      const fade=await read(`(()=>{const e=document.getElementById('titleScrollFade'),shown=!e.hidden&&e.getClientRects().length>0;const startBottom=document.getElementById('titleStart').getBoundingClientRect().bottom,limit=e.getBoundingClientRect().top-20;return {shown,solid:!shown||getComputedStyle(e).backgroundColor==='rgb(12, 20, 28)',clear:!shown||startBottom<=limit,shortfall:shown?Math.max(0,startBottom-limit):0};})()`);
      if(name==='mail'&&width===375&&height===667)assert.ok(fade.shown,'375x667 shows More below');
      assert.ok(fade.solid&&fade.clear,name+' '+width+'x'+height+': opaque More below and its fade clear START '+JSON.stringify(fade));
    }
    await read(`document.getElementById('titleStart').click()`);
    await until(`document.body.classList.contains('tcOn') && document.documentElement.dataset.mmmReady==='true'`);
    assert.equal(await read('mmm.gameMode'),name==='mail'?'mail':'explore');
    if(name.endsWith('bike'))assert.equal(await read('mmm.vehicleId'),'bike');
    await until(`!!document.getElementById('radio') && !!mmm.mp.current && mmm.mp.current.status.includes('23 other drivers')`);
    assert.equal(await read(`mmm.radio.storageKey`),name.startsWith('just-')?'mmm.radio.just':'mmm.radio');
    assert.equal(await read(`!!document.getElementById('mpChip')`),false,'touch multiplayer stays in settings');
    if(safeLandscape){
      const override=await send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,bottom:21,left:47,right:47}});
      if(override.error)await read(`Object.entries({'--test-safe-left':'47px','--test-safe-right':'47px','--test-safe-bottom':'21px'}).forEach(([k,v])=>document.documentElement.style.setProperty(k,v))`);
      await sleep(150);
    }
    assert.ok(await read(`(()=>{const e=document.getElementById('gear'),r=e.getBoundingClientRect();return getComputedStyle(e).fontSize==='20px'&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e;})()`),'gear glyph and centre hit target stay intact');
    if(width<height&&!await read(`document.body.classList.contains('phoneReadoutsMenu')`)) {
      const wasFolded=await read(`document.getElementById('miniMap').classList.contains('folded')`);
      await read(`if(document.getElementById('miniMap').classList.contains('folded'))document.getElementById('miniMapHead').click()`);await sleep(100);
      assert.ok(await read(`(()=>{const ids=['miniMap','radio',...(mmm.gameMode==='mail'?['relief']:[])],r=ids.map(id=>document.getElementById(id).getBoundingClientRect());return r.every(b=>Math.abs(b.left-r[0].left)<=.5&&Math.abs(b.width-r[0].width)<=.5)&&getComputedStyle(document.getElementById('radio')).textAlign==='left';})()`),'portrait left column has one width and edge');
      const station=await read(`mmm.radio.station`);
      await read(`window.savedPhoneReception=mmm.radio.map;mmm.radio.useReception(null)`);
      const count=await read(`mmm.radio.stations.length`);assert.equal(count,9,'all nine radio stations are checked');
      for(let index=0;index<count;index++) {
        await read(`mmm.radio.turnTo(${index})`);await sleep(50);
        assert.ok(await read(`(()=>{const e=document.getElementById('radio');return e.scrollHeight<=e.clientHeight;})()`),'portrait station fits the radio');
      }
      await read(`mmm.radio.turnTo(${station})`);
      await read(`document.getElementById('radio').click()`);await sleep(50);
      assert.ok(await read(`document.getElementById('radio').classList.contains('expanded')`),'portrait radio expands after tap');
      assert.ok(await read(`getComputedStyle(document.querySelector('#phoneHud #radio span')).display==='none'`),'portrait idle song stays hidden when expanded');
      await read(`mmm.radio.useReception(savedPhoneReception);delete window.savedPhoneReception`);
      if(wasFolded)await read(`document.getElementById('miniMapHead').click()`);await sleep(100);
    }
    if(width>height&&!await read(`document.body.classList.contains('phoneReadoutsMenu')`)) {
      assert.ok(await read(`(()=>{const e=document.getElementById('radio'),r=e.getBoundingClientRect();if(getComputedStyle(e).textAlign!=='left')return false;if(mmm.gameMode==='mail'){const b=document.getElementById('relief').getBoundingClientRect();return Math.abs(r.left-b.left)<=1&&Math.abs(r.width-b.width)<=1;}const tracks=getComputedStyle(document.getElementById('phoneReadouts')).gridTemplateColumns.split(' ').map(parseFloat);return Math.abs(r.width-tracks[1])<=1;})()`),'landscape radio shares its neighbour width and left alignment');
      const station=await read(`mmm.radio.station`);
      await read(`window.savedPhoneReception=mmm.radio.map;mmm.radio.useReception(null)`);
      const count=await read(`mmm.radio.stations.length`);assert.equal(count,9);
      for(let index=0;index<count;index++) {
        await read(`mmm.radio.turnTo(${index})`);await sleep(50);
        assert.ok(await read(`(()=>{const e=document.getElementById('radio');return e.scrollHeight<=e.clientHeight;})()`),'landscape station fits the radio');
      }
      await read(`mmm.radio.turnTo(${station});mmm.radio.useReception(savedPhoneReception);delete window.savedPhoneReception`);
    }
    await inspect('initial');await shot('');
    // Show #roadCondition (real RoadConditionHud) with the longest label both alongside any active hint (#stopHint / #placeArrival) and alone.
    {
      if(name!=='mail') await until(`!!document.getElementById('placeArrival') && !document.getElementById('placeArrival').hidden && document.getElementById('phoneHint').getBoundingClientRect().height>0`);
      await read(`(async()=>{
        let hud=window.__testRoadHud;
        if(!hud&&!document.getElementById('roadCondition')){
          const {RoadConditionHud}=await import('/src/road-condition-hud.ts');
          hud=window.__testRoadHud=new RoadConditionHud();
        }
        if(hud)hud.show(${JSON.stringify(LONGEST_ROAD_LABEL)},'slush',true);
        else{const e=document.getElementById('roadCondition');e.textContent=${JSON.stringify(LONGEST_ROAD_LABEL)};e.dataset.condition='slush';e.hidden=false;}
      })()`);
      await settle();
      const withHint=await boxes();
      assert.ok(withHint.some(b=>b.id==='roadCondition'),'road-condition chip is visible on phone');
      assert.equal(await read(`(()=>{const e=document.getElementById('roadCondition');return !!e&&e.textContent===${JSON.stringify(LONGEST_ROAD_LABEL)}&&e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1;})()`),true,'full road-condition hazard text fits without clipping or ellipsis');
      assert.equal(await read(`(()=>{const c=document.getElementById('roadCondition'),p=document.getElementById('placeArrival');if(!c||!p||p.hidden||!p.getClientRects().length||getComputedStyle(p).display==='none')return true;const a=c.getBoundingClientRect(),b=p.getBoundingClientRect();return !(Math.min(a.right,b.right)>Math.max(a.left,b.left)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1);})()`),true,'road-condition chip clears placeArrival');
      const roadSnap=await inspect('road-condition with hint');
      if((width===393&&height===852)||(width===844&&height===390)) await shot('-road-condition');
      if(!roadSnap.inMenu&&!roadSnap.mapOpen) {
        const hadStopHint=roadSnap.list.some(b=>b.id==='stopHint'), hadArrival=!!roadSnap.placeArrival;
        const roadHead=roadSnap.buttons.find(b=>b.id==='miniMapHead');
        assert.ok(roadHead&&roadHead.hit,'folded miniMapHead reachable with road-condition chip visible');
        await tap(roadHead,6);
        await until(`!document.getElementById('miniMap').classList.contains('folded')`);
        await settle();
        const openRoad=await inspect('road-condition with open map');
        assert.ok(!openRoad.inMenu&&openRoad.mapOpen,'map stays open in HUD with road-condition chip visible');
        assert.ok(openRoad.list.some(b=>b.id==='roadCondition'),'road-condition chip stays visible with open map');
        if(hadStopHint) assert.ok(openRoad.list.some(b=>b.id==='stopHint'),'stopHint stays visible with open map');
        if(hadArrival) {
          assert.ok(openRoad.placeArrival,'placeArrival stays visible with open map');
          const openMap=openRoad.list.find(b=>b.id==='miniMap'), openChip=openRoad.list.find(b=>b.id==='roadCondition');
          assert.ok(!overlaps(openRoad.placeArrival,openMap),'placeArrival clears open miniMap');
          assert.ok(!overlaps(openRoad.placeArrival,openChip),'placeArrival clears road-condition chip with open map');
        }
        const openHead=openRoad.buttons.find(b=>b.id==='miniMapHead');
        assert.ok(openHead&&openHead.hit,'open miniMapHead reachable with road-condition chip visible');
        await tap(openHead,7);
        await until(`document.getElementById('miniMap').classList.contains('folded')`);
        await settle();
        const refold=await snapshot();
        assert.ok(!refold.inMenu&&refold.mapFolded&&refold.items.some(b=>b.id==='roadCondition'),'open map refolds cleanly in HUD alongside road-condition chip');
      }
      if(name==='mail') {
        const savedHint=await read(`(()=>{const h=document.getElementById('stopHint'),t=h?.textContent??'';if(h)h.textContent='';return t;})()`);
        await settle();
        await inspect('road-condition without hint');
        await read(`(()=>{const h=document.getElementById('stopHint');if(h)h.textContent=${JSON.stringify(savedHint)};})()`);
      }
      await read(`(()=>{if(window.__testRoadHud)window.__testRoadHud.show('','dry',false);else{const e=document.getElementById('roadCondition');if(e){e.hidden=true;e.textContent='';}}})()`);
      await settle();
    }
    assert.equal(await read('mmm.vehicle.touchSpeedLimit'),name==='mail','production mode sets cap for this ride');
    assert.equal(await read(`document.getElementById('phoneLine')?.textContent.includes('LIMIT') ?? false`),false,'resting status has no limiter marker');
    if(name==='mail') {
      // A realistic Cape Breton road name stays readable on its own compact line at 390x844 and 375x667 portrait.
      if((width===390&&height===844)||(width===375&&height===667)) {
        await read(`(()=>{const v=mmm.vehicle,saved=Object.getOwnPropertyDescriptor(v,'roadName');window.restoreRealRoad=()=>{if(saved)Object.defineProperty(v,'roadName',saved);else delete v.roadName;};Object.defineProperty(v,'roadName',{get:()=>'Rankinville Road',set(){},configurable:true});})()`);
        await until(`document.getElementById('phoneLine')?.querySelector('.plRoad')?.textContent==='Rankinville Road'`);
        const roadFit=await read(`(()=>{const line=document.getElementById('phoneLine'),road=line?.querySelector('.plRoad');if(!line||!road)return null;const lb=line.getBoundingClientRect(),rb=road.getBoundingClientRect();return {lineH:lb.height,roadW:rb.width,roadSW:road.scrollWidth,roadTop:rb.top,lineTop:lb.top};})()`);
        assert.ok(roadFit&&roadFit.lineH<=56&&roadFit.roadSW<=roadFit.roadW+1&&roadFit.roadTop>roadFit.lineTop+10,`road name fits clearly on its own compact line (${JSON.stringify(roadFit)})`);
        await read('restoreRealRoad();delete window.restoreRealRoad');
      }
      // Three strips in regular Mail (#phoneLine + #raceReadout + #gameReadout) must all fit inside 56 px without clipping.
      if(width===320&&height===568) {
        const threeFit=await read(`(()=>{
          const status=document.getElementById('phoneStatus'),line=document.getElementById('phoneLine');
          const hadRace=!!document.getElementById('raceReadout'),hadGame=!!document.getElementById('gameReadout');
          const race=document.getElementById('raceReadout')??status.appendChild(Object.assign(document.createElement('div'),{id:'raceReadout'}));
          const game=document.getElementById('gameReadout')??status.appendChild(Object.assign(document.createElement('div'),{id:'gameReadout'}));
          const prev=[race.hidden,race.textContent,game.hidden,game.textContent];
          race.hidden=false;race.textContent='Finished 1st · 1:12.4';
          game.hidden=false;game.textContent='Parcel tag · 45s · 2 left';
          const sb=status.getBoundingClientRect(),lb=line.getBoundingClientRect(),rb=race.getBoundingClientRect(),gb=game.getBoundingClientRect();
          const ok=lb.height>=15&&rb.height>=15&&gb.height>=15&&gb.bottom<=sb.bottom+1&&status.scrollHeight<=status.clientHeight+1;
          if(hadRace){race.hidden=prev[0];race.textContent=prev[1];}else race.remove();
          if(hadGame){game.hidden=prev[2];game.textContent=prev[3];}else game.remove();
          return {ok,sb:[sb.top,sb.bottom].map(Math.round),lb:Math.round(lb.height),rb:Math.round(rb.height),gb:Math.round(gb.height),sh:status.scrollHeight,ch:status.clientHeight};
        })()`);
        assert.ok(threeFit.ok,`three strips in regular Mail fit without clipping (${JSON.stringify(threeFit)})`);
      }
      // Keep the bar at its cap for both readings. Short text is content-sized; the LIMIT marker must not move that cap.
      await read(`(()=>{const v=mmm.vehicle,saved=Object.getOwnPropertyDescriptor(v,'roadName');window.restoreStatusRoad=()=>{if(saved)Object.defineProperty(v,'roadName',saved);else delete v.roadName;};Object.defineProperty(v,'roadName',{get:()=> 'Long road name '.repeat(12),set(){},configurable:true});})()`);
      await until(`document.getElementById('phoneLine').textContent.includes('Long road name')`);
      const before=(await boxes()).find(b=>b.id==='phoneLine');
      if(width>=320&&!(width===320&&height===460)) {
        assert.equal(await read(`(()=>{const e=document.getElementById('phoneLine'),r=document.createRange(),end=e.textContent.indexOf('→ 18:00');if(end<0)return false;r.setStart(e.firstChild,0);r.setEnd(e.firstChild,end+7);return r.getBoundingClientRect().right<=e.getBoundingClientRect().right-5;})()`),true,'end time paints before the road ellipsis');
      }
      // Render fixture only: physics/activation is checked by phone-speed-cap. Feed the real
      // frame and PhoneMailHud a held-cap reading so every viewport paints the longest marker.
      await read(`(async()=>{
        const {PhoneMailHud}=await import('/src/phone-mail-hud.ts');
        const {update}=PhoneMailHud.prototype;
        window.restoreCapRender=()=>{PhoneMailHud.prototype.update=update;};
        PhoneMailHud.prototype.update=function(shift,vehicle,driving){
          // The parked-start loop restores the real vehicle's speed before the HUD reads it.
          const displayVehicle=Object.create(vehicle,{speed:{value:100/3.6},activeTouchSpeedLimit:{value:100/3.6}});
          update.call(this,shift,displayVehicle,driving);
        };
      })()`);
      await until(`document.getElementById('phoneLine').textContent.startsWith('100 km/h ▸ LIMIT 100')`);
      const marked=(await boxes()).find(b=>b.id==='phoneLine');
      assert.equal(marked.width,before.width,'marker does not widen status');
      assert.equal(marked.height,before.height,'marker does not increase status height');
      // At the 320x460 viewport floor DRONE shares the toolbar and the longer status may ellipsize.
      if(width!==320||height!==460) {
        assert.equal(await read(`(()=>{const e=document.getElementById('phoneLine'),r=document.createRange();r.setStart(e.firstChild,0);r.setEnd(e.firstChild,e.textContent.indexOf('LIMIT 100')+9);return r.getBoundingClientRect().right<=e.getBoundingClientRect().right-5;})()`),true,'full speed and LIMIT marker paint before ellipsis');
      }
      await inspect('held limit render fixture');await shot('-limit');
      await read('restoreCapRender();delete window.restoreCapRender');
      await until(`!document.getElementById('phoneLine').textContent.includes('LIMIT')`);
      await read('restoreStatusRoad();delete window.restoreStatusRoad');
    }
    if(width===320&&height===460) {
      if(name!=='mail') await until(`!!document.getElementById('placeArrival') && !document.getElementById('placeArrival').hidden && document.getElementById('phoneHint').getBoundingClientRect().height>0`);
      await settle();
    }
    const menu=await read(`document.body.classList.contains('phoneReadoutsMenu')`);
    if(width===320&&height===460) assert.equal(menu,true,'320x460 starts with readouts in settings');
    if(menu) {
      await read(`document.getElementById('gear').click()`);
      // Let ResizeObserver and layout settle after opening Settings hides #placeArrival, so readouts cannot vanish on the next frame.
      await settle();
      assert.deepEqual(await read(`['miniMapHead','radio',...(mmm.gameMode==='mail'?['relief']:[])].filter(id=>{const e=document.getElementById(id);if(!e||!e.closest('#settings'))return true;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width<56||r.height<56||!(at===e||e.contains(at));})`),[],'narrow readouts remain reachable in settings');
      await read(`document.getElementById('miniMapHead').scrollIntoView({block:'center'});document.getElementById('miniMapHead').click()`);await shot('-readouts');
      await read(`document.getElementById('gear').click()`);
    } else {
      const beforeFold=await read(`document.getElementById('miniMap').classList.contains('folded')`);
      if(!beforeFold) {
        await until(`document.getElementById('miniMapHead').textContent.length>3`);
        const snap=await snapshot();
        assert.ok(snap.mapOpen&&snap.canvas?.exposed.hit,'open miniMapCanvas ready for touch tap');
        await tap(snap.canvas.exposed,3);
        await until(`document.getElementById('miniMapHead').textContent!==${JSON.stringify(snap.headText)}`);
        assert.equal(await read(`document.getElementById('miniMap').classList.contains('folded')`),false,'canvas tap changes range without folding');
      }
      const headBox=(await snapshot()).items.find(b=>b.id==='miniMapHead');
      assert.ok(headBox&&headBox.hit,'miniMapHead ready for touch tap');
      await tap(headBox,4);
      await until(`document.getElementById('miniMap').classList.contains('folded')===${!beforeFold}`);
      if(beforeFold) {
        await settle();
        await until(`document.getElementById('miniMapHead').textContent.length>3`);
        const snap=await snapshot();
        assert.ok(snap.mapOpen&&snap.canvas?.exposed.hit,'unfolded miniMapCanvas ready for touch tap');
        await tap(snap.canvas.exposed,5);
        await until(`document.getElementById('miniMapHead').textContent!==${JSON.stringify(snap.headText)}`);
        assert.equal(await read(`document.getElementById('miniMap').classList.contains('folded')`),false,'unfolded canvas tap changes range without folding');
      }
    }
    await sleep(200);await inspect('map toggled');await shot('-map');
    if(name==='mail'&&width===844) {
      await read(`document.getElementById('radio').click()`);await sleep(100);
      assert.equal(await read(`document.getElementById('radio').classList.contains('expanded')`),true);
      await inspect('radio song');await shot('-radio');await sleep(4200);
      assert.equal(await read(`document.getElementById('radio').classList.contains('expanded')`),false,'song folds after four seconds');
    }
    // The real touch dispatcher verifies pedal hold/release; it also runs for the bike.
    const go=(await boxes()).find(b=>b.id==='tcGo');
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:(go.left+go.right)/2,y:(go.top+go.bottom)/2,id:1}]});
    await sleep(100);assert.equal(await read(`document.getElementById('tcGo').classList.contains('held')`),true);
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(100);
    assert.equal(await read(`document.getElementById('tcGo').classList.contains('held')`),false);
    if(name==='mail') {
      await read(`document.getElementById('cameraButton').click()`);await sleep(700);
      assert.equal(await read(`document.body.classList.contains('introDone')`),true,'camera dismisses intro');
      await inspect('photo note');await shot('-photo');
      if(menu)assert.ok(await read(`!!document.getElementById('photoCaption').textContent && !!document.getElementById('photoTag').closest('#settings')`),'photo feedback retained in the readout panel');
      await read(`document.getElementById('gear').click()`);
      assert.equal(await read(`(()=>{const label=[...document.querySelectorAll('#settings label')].find(e=>e.textContent==='Throw help');if(!label)return false;const b=label.querySelector('input');if(!b.checked)return false;b.click();if(localStorage.getItem('mmm.throwHelp')!=='0')return false;b.click();return localStorage.getItem('mmm.throwHelp')==='1';})()`),true,'Throw help uses saved toggle');
      await read(`document.getElementById('gear').click()`);
    }
    // Settings opens only after the camera check, because any gear click also dismisses the mail intro.
    await read(`document.getElementById('gear').click()`);
    await checkScrollMore(read,'settings','settingsMore');
    const settingsIds=['tcSteer','tcBrake','tcGo','tcReset',...(name==='mail'?['cameraButton','mailButton']:[])];
    const hudReadouts=await read(`[...document.querySelectorAll('#phoneHud :is(#miniMap,#radio,#relief)')].filter(e=>!e.hidden).map(e=>e.id)`);settingsIds.push(...hudReadouts);
    assert.deepEqual(await read(`(${JSON.stringify(settingsIds)}).map(id=>getComputedStyle(document.getElementById(id)).visibility)`),settingsIds.map(()=> 'hidden'),'Settings hides idle touch controls');
    assert.deepEqual(await read(`(()=>{const r=document.getElementById('settings').getBoundingClientRect();return [...document.querySelectorAll('.tc,#cameraButton,#mailButton')].filter(e=>{const b=e.getBoundingClientRect();return getComputedStyle(e).visibility==='visible'&&b.width>0&&b.height>0&&b.left<r.right&&b.right>r.left&&b.top<r.bottom&&b.bottom>r.top;}).map(e=>e.id);})()`),[],'no visible touch tile intersects Settings');
    await read(`document.getElementById('settingsClose').click()`);
    assert.deepEqual(await read(`(${JSON.stringify(settingsIds)}).map(id=>getComputedStyle(document.getElementById(id)).visibility)`),settingsIds.map(()=> 'visible'),'Close restores touch controls');
    if(width<height) {
      await read(`document.getElementById('gear').click()`);
      assert.equal(await read(`(()=>{const s=document.querySelector('#settings .mpControl');if(!s)return false;const toggle=s.querySelector('.mpToggle');toggle.scrollIntoView({block:'center'});const r=toggle.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return toggle.getAttribute('aria-checked')==='true'&&(at===toggle||toggle.contains(at));})()`),true,'multiplayer controls shown and reachable');
      await shot('-multiplayer');await read(`document.getElementById('gear').click()`);
      if(name!=='mail')await until(`!document.getElementById('savePictureButton').hidden`);
      await inspect('multiplayer settings closed');
    }
    // The 320x460 case represents a short browser viewport without a notch.
    if(width<height&&height>460) {
      const tall=height>=740;
      const expected=(inset)=>tall?Math.max(inset,60)+26+6:Math.max(inset,56)+6;
      const browserZero=await read(`document.getElementById('phoneTop').getBoundingClientRect().top`);
      assert.ok(Math.abs(browserZero-6)<.1,'browser with 0 inset stays at 6 px');
      await read(`document.documentElement.style.setProperty('--test-safe-top','47px');document.documentElement.style.setProperty('--test-safe-bottom','34px')`);
      safe.top=47; safe.bottom=34;
      const browserTop=await read(`document.getElementById('phoneTop').getBoundingClientRect().top`);
      assert.ok(Math.abs(browserTop-53)<.1,'browser remains safe top plus 6 px');
      const emulation=await send('Emulation.setEmulatedMedia',{features:[{name:'display-mode',value:'standalone'}]});
      assert.ok(!emulation.error,JSON.stringify(emulation.error));
      const native=await read(`matchMedia('(display-mode: standalone)').matches`);
      if(!native) await read(`Object.defineProperty(navigator,'standalone',{value:true,configurable:true});dispatchEvent(new Event('pageshow'))`);
      await sleep(100);
      // Verify 0 px inset (WebKit iOS 26 bug), 47 px notch inset, and 59 px Dynamic Island inset all clear the blur band.
      for(const [inset,label] of [[0,'0'],[47,'47'],[59,'59']]) {
        await read(`document.documentElement.style.setProperty('--test-safe-top','${inset}px')`);
        safe.top=inset;
        await settle();
        const top=await read(`document.getElementById('phoneTop').getBoundingClientRect().top`);
        const want=expected(inset);
        assert.ok(Math.abs(top-want)<.1,`standalone ${width}x${height} inset ${inset}px: got ${top}, want ${want}`);
        if(tall) assert.ok(top>=86,`tall portrait standalone ${width}x${height} inset ${inset}px clears 85 pt blur band (got ${top})`);
        if(inset===0||inset===59) {
          await read(`(()=>{if(window.__testRoadHud)window.__testRoadHud.show(${JSON.stringify(LONGEST_ROAD_LABEL)},'slush',true);else{const e=document.getElementById('roadCondition');if(e){e.textContent=${JSON.stringify(LONGEST_ROAD_LABEL)};e.dataset.condition='slush';e.hidden=false;}}})()`);
          await settle();
          assert.equal(await read(`(()=>{const e=document.getElementById('roadCondition');return !!e&&e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1;})()`),true,'standalone road-condition hazard text fits without clipping');
          await inspect(`standalone-${label}-road-condition`);
          if(width===393&&height===852) await shot(`-standalone-${label}`);
          await read(`(()=>{if(window.__testRoadHud)window.__testRoadHud.show('','dry',false);else{const e=document.getElementById('roadCondition');if(e){e.hidden=true;e.textContent='';}}})()`);
          if(inset===0) {
            // Expanded Pause dialog (Keys open) must stay inside the standalone safe-area padding.
            await read(`document.getElementById('pauseButton').click()`);
            await read(`(()=>{const k=document.getElementById('pauseKeys');if(k)k.open=true;})()`);
            await settle();
            const pauseFit=await read(`(()=>{const s=document.querySelector('#pauseScreen section');if(!s)return null;const r=s.getBoundingClientRect();return {top:r.top,bottom:r.bottom};})()`);
            const safeTopFloor=tall?86:56;
            assert.ok(pauseFit&&pauseFit.top>=safeTopFloor-1&&pauseFit.bottom<=height-34+1,`expanded pause dialog stays inside standalone safe area (${JSON.stringify({width,height,pauseFit,safeTopFloor})})`);
            await read(`(()=>{const k=document.getElementById('pauseKeys');if(k)k.open=false;document.getElementById('resumeGame').click();})()`);
            await settle();
          }
        } else {
          await inspect('standalone notch');await shot('-standalone');
        }
        console.log(`${name} ${width}x${height} standalone inset=${inset}: native media ${native}, top ${top}`);
      }
      // Also exercise the iOS navigator.standalone fallback (0 px and 59 px), including a return to Safari.
      await send('Emulation.setEmulatedMedia',{features:[]});
      await read(`Object.defineProperty(navigator,'standalone',{value:true,configurable:true});dispatchEvent(new Event('pageshow'))`);await sleep(100);
      for(const inset of [0,59]) {
        await read(`document.documentElement.style.setProperty('--test-safe-top','${inset}px')`);
        await settle();
        assert.ok(Math.abs(await read(`document.getElementById('phoneTop').getBoundingClientRect().top`)-expected(inset))<.1,`navigator.standalone fallback inset ${inset}px`);
      }
      await read(`document.documentElement.style.setProperty('--test-safe-top','47px');Object.defineProperty(navigator,'standalone',{value:false,configurable:true});dispatchEvent(new Event('pageshow'))`);await sleep(100);
      assert.equal(await read(`document.getElementById('phoneTop').getBoundingClientRect().top`),browserTop,'Safari spacing unchanged');
      await read(`document.documentElement.style.removeProperty('--test-safe-top');document.documentElement.style.removeProperty('--test-safe-bottom')`);
      safe.top=0;safe.bottom=0;
    } else if(width>height) {
      const browserTop=await read(`document.getElementById('phoneTop').getBoundingClientRect().top`);
      const emulation=await send('Emulation.setEmulatedMedia',{features:[{name:'display-mode',value:'standalone'}]});
      assert.ok(!emulation.error,JSON.stringify(emulation.error));
      const native=await read(`matchMedia('(display-mode: standalone)').matches`);
      if(!native) await read(`Object.defineProperty(navigator,'standalone',{value:true,configurable:true});dispatchEvent(new Event('pageshow'))`);
      await settle();
      const top=await read(`document.getElementById('phoneTop').getBoundingClientRect().top`);
      const want=Math.min(24,Math.max(0,0.22*height-56));
      assert.ok(Math.abs(top-want)<.5,`standalone landscape ${width}x${height}: got ${top}, want ${want}`);
      await inspect('standalone landscape');
      await send('Emulation.setEmulatedMedia',{features:[]});
      await read(`Object.defineProperty(navigator,'standalone',{value:false,configurable:true});dispatchEvent(new Event('pageshow'))`);
      await settle();
      assert.ok(Math.abs(await read(`document.getElementById('phoneTop').getBoundingClientRect().top`)-browserTop)<.1,'landscape Safari spacing unchanged');
    }
    if(name.endsWith('bike')) {
      const pull=(await boxes()).find(b=>b.id==='tcPull');assert.ok(pull,'PULL visible');
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:(pull.left+pull.right)/2,y:(pull.top+pull.bottom)/2,id:2}]});
      await sleep(100);assert.equal(await read(`document.getElementById('tcPull').classList.contains('held')`),true);
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(100);
      assert.equal(await read(`document.getElementById('tcPull').classList.contains('held')`),false,'PULL releases');
    }
    if(name==='just-drive') {
      await read(`document.getElementById('droneButton').click()`);
      await until(`mmm.drone?.active && !document.getElementById('droneLeft').hidden`);
      await sleep(150);
      const droneBoxes=await read(`(()=>{
        const visible=e=>e && e.getClientRects().length && !e.closest('[hidden]') && getComputedStyle(e).visibility!=='hidden' && getComputedStyle(e).display!=='none';
        const items=[];
        for(const id of ['hud','miniMap','gear','pauseButton','placesButton','bigMapButton','savePictureButton','droneReturn','droneLeft','droneRight','placeArrival']){
          const e=document.getElementById(id);if(!visible(e))continue;const b=e.getBoundingClientRect();
          items.push({id,left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,height:b.height});
        }
        for(const s of document.querySelectorAll('.droneStick span')){
          if(!visible(s))continue;const b=s.getBoundingClientRect();
          items.push({id:s.parentElement.id+':label',left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,height:b.height});
        }
        return items;
      })()`);
      for(const id of ['gear','pauseButton','savePictureButton','droneLeft','droneRight','droneReturn'])
        assert.ok(droneBoxes.some(b=>b.id===id),'drone mode missing '+id);
      assert.ok(!droneBoxes.some(b=>b.id==='placeArrival'),'drone mode hides placeArrival under sticks');
      for(const b of droneBoxes) assert.ok(b.left>=safe.left-1&&b.top>=safe.top-1&&b.right<=width-safe.right+1&&b.bottom<=height-safe.bottom+1,`drone ${b.id} outside viewport`);
      for(let i=0;i<droneBoxes.length;i++)for(let j=i+1;j<droneBoxes.length;j++)
        assert.ok(!overlaps(droneBoxes[i],droneBoxes[j]),`drone ${droneBoxes[i].id} overlaps ${droneBoxes[j].id}`);
      assert.deepEqual(await read(`['gear','pauseButton','savePictureButton','droneReturn'].filter(id=>{const e=document.getElementById(id),b=e.getBoundingClientRect(),at=document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2);return !(at===e||e.contains(at));})`),[],'drone HUD button centres receive touches');
      if(width<height&&height>=740) {
        const emulation=await send('Emulation.setEmulatedMedia',{features:[{name:'display-mode',value:'standalone'}]});
        assert.ok(!emulation.error,JSON.stringify(emulation.error));
        await read(`Object.defineProperty(navigator,'standalone',{value:true,configurable:true});dispatchEvent(new Event('pageshow'))`);
        for(const inset of [0,59]) {
          await read(`document.documentElement.style.setProperty('--test-safe-top','${inset}px');document.documentElement.style.setProperty('--test-safe-bottom','34px')`);
          await settle();
          const tops=await read(`['hud','gear','pauseButton'].map(id=>({id,top:document.getElementById(id).getBoundingClientRect().top}))`);
          for(const item of tops) assert.ok(item.top>=95,`drone standalone ${width}x${height} inset ${inset}px ${item.id} clears blur band (got ${item.top})`);
          if(width===393&&height===852) await shot(`-drone-standalone-${inset}`);
        }
        await send('Emulation.setEmulatedMedia',{features:[]});
        await read(`Object.defineProperty(navigator,'standalone',{value:false,configurable:true});dispatchEvent(new Event('pageshow'));document.documentElement.style.removeProperty('--test-safe-top');document.documentElement.style.removeProperty('--test-safe-bottom')`);
      }
      await read(`document.getElementById('droneReturn').click();document.getElementById('droneReturn').click()`);
      await until(`!mmm.drone?.active && document.body.classList.contains('tcOn')`);
    }
    assert.deepEqual(connection.errors,[],'no page exceptions');console.log(`PASS ${name} ${width}x${height}`);
  } catch(error) { failures.push(`${name} ${width}x${height}: ${error.message}`);console.error(failures.at(-1));await shot('-FAILED').catch(()=>{}); }
  finally { await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);connection.close(); }
}
writeFileSync(`${out}/rectangles.json`,JSON.stringify(evidence,null,2));
assert.deepEqual(failures,[],'phone HUD browser rows');
