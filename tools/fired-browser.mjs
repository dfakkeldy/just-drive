// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Get Fired on the dev server, desktop and phone: the title choice, a short scripted run on the real frame loop
// (the car really drives into a route mailbox) to a ladder step, the steward's line, the HUD, the end card and the
// best run; then mail play (the stream records, nothing shows) and Just Drive (no Get Fired at all).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';
import { layoutFaults } from './hud-layout-geometry.mjs';
const [out, first] = process.argv.slice(2), port = process.env.CDP_PORT;
// Local multiplayer room stand-in with chat, race and room games enabled so #mpCards holds all three panels.
const mpRoomScript = `
try { localStorage.setItem('mmm.mp','1'); localStorage.removeItem('mmm.mp.room'); } catch {}
const NativeSocket = window.WebSocket;
window.WebSocket = function(url, ...args) {
  if (!String(url).includes('/mp/v1/')) return new NativeSocket(url, ...args);
  const socket = { readyState: 1, binaryType: 'arraybuffer', send(){}, close(){ this.readyState = 3; }, onopen: null, onclose: null, onerror: null, onmessage: null };
  setTimeout(() => {
    socket.onmessage?.({ data: JSON.stringify({ t: 'hello', v: 1, id: 1, name: 'Dan', hue: 0, room: 'world', cap: 24, chat: true, games: true, heartbeat: true, rides: true, heights: true, peers: [] }) });
    socket.onmessage?.({ data: JSON.stringify({ t: 'race', now: performance.now(), state: { host: 1, serial: 1, route: null, startAt: 0, racers: [] } }) });
    const g = new Uint8Array(13); g[0] = 3; g[1] = 1; g[4] = 1; g[6] = 1;
    socket.onmessage?.({ data: g.buffer });
  }, 50);
  return socket;
};`;
const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const errors = [];
const c = await cdp(tab.webSocketDebuggerUrl, { deadline: 240000, onEvent: e => {
  if (e.method === 'Runtime.exceptionThrown') errors.push(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);
} });
const read = async expression => {
  const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.error || r.result?.exceptionDetails) throw Error(JSON.stringify(r));
  return r.result.result.value;
};
const shot = async name => {
  const png = Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64');
  writeFileSync(`${out}/${name}.png`, png);
  return png;
};
const key = (type, code) => c.send('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: code === 'ArrowUp' ? 38 : 0 });
async function page(phone, query, host = '127.0.0.1') {
  await c.send('Emulation.setDeviceMetricsOverride', { width: phone ? 390 : 1280, height: phone ? 844 : 800, deviceScaleFactor: 1, mobile: phone });
  const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&scene=0&day=1&run=1&${phone ? 'touch=1&q=low&' : ''}${query}`, first); url.hostname = host;
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) { await sleep(500); ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.shift"); }
  assert.equal(ready, true, 'Mabou settles');
  assert.equal(await read("!!document.querySelector('vite-error-overlay')"), false);
}
const settle = async () => { for (let i = 0; i < 120; i++) { await sleep(500); if (await read("document.documentElement.dataset.mmmReady === 'true'")) return; } throw Error('no settle'); };
// The nearest upright box on today's run that is on ordinary ground, and a pose 7 m before it along its road.
const aim = `(()=>{const {shift:s,props:p,roads:r,vehicle:v}=mmm;
  const ids=s.run.rural.filter(i=>!p.mail[i].motion.down&&s.placeAt(p.mail[i].x,p.mail[i].z)==='route'&&r.nearest(p.mail[i].x,p.mail[i].z,25));
  ids.sort((a,b)=>Math.hypot(p.mail[a].x-v.x,p.mail[a].z-v.z)-Math.hypot(p.mail[b].x-v.x,p.mail[b].z-v.z));
  const i=ids[0],b=p.mail[i],h=r.nearest(b.x,b.z,25);
  const heading=h.heading,x=b.x-7*Math.sin(heading),z=b.z+7*Math.cos(heading);
  window.firedQA={index:i,x,z,heading};return {index:i,box:{x:b.x,z:b.z},road:h.road.name};})()`;
async function knock() {
  const target = await read(aim);
  await read('mmm.vehicle.restart(firedQA.x,firedQA.z,firedQA.heading)'); await settle();
  // Real frames: the car starts at 9 m/s with the throttle held and drives into the box.
  await read('mmm.vehicle.restart(firedQA.x,firedQA.z,firedQA.heading);mmm.vehicle.speed=9;mmm.vehicle.vx=9*Math.sin(firedQA.heading);mmm.vehicle.vz=-9*Math.cos(firedQA.heading)');
  await key('keyDown', 'ArrowUp'); await sleep(1600); await key('keyUp', 'ArrowUp');
  return { ...target, down: await read('mmm.props.mail[firedQA.index].motion.down') };
}
const visible = id => read(`(()=>{const e=document.getElementById('${id}');if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);
  return {shown:s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0,inside:r.left>=0&&r.top>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5,text:e.textContent,height:r.height,width:r.width};})()`);
try {
  await c.send('Runtime.enable'); await c.send('Page.enable');
  for (const phone of [false, true]) {
    const name = phone ? 'phone' : 'desktop';
    await page(phone, 'mode=fired');
    const career = await read("localStorage.getItem('mmm.shift.v1')");
    const title = await read(`(()=>{const b=[...document.querySelectorAll('#modeChoice button')];return {ids:b.map(x=>x.id),pressed:b.map(x=>x.getAttribute('aria-pressed')),
      fit:b.every(x=>{const r=x.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height>=44;}),h1:document.querySelector('#title h1').textContent,tag:document.querySelector('#title .tag').textContent}})()`);
    assert.deepEqual(title.ids, ['modeMail', 'modeExplore', 'modeFired']); assert.deepEqual(title.pressed, ['false', 'false', 'true']);
    assert.equal(title.fit, true, 'three touch-sized choices fit'); assert.match(title.tag, /Get Fired/);
    assert.equal(await read('mmm.gameMode'), 'fired'); assert.equal(await read('mmm.shift.fired'), true);
    // The real places main.ts names: the Mabou church ground, every cemetery, the school bus stop; and open road.
    const places = await read(`(async()=>{const {BUS}=await import('/src/school-bus-rules.ts');const {shift:s,cemeteries:c,schoolBus:b,props:p}=mmm,v=[624271,5103301];
      const lm=await (await fetch('/terrain/landmarks.json')).json(),ch=lm.find(l=>/church/i.test(l.name));
      const church=ch.footprint.map(([e,n])=>s.placeAt(e-v[0],v[1]-n));
      const cem=c.list.map(x=>{const r=x.ring;for(let i=0;i<r.length;i++)for(let j=i+2;j<r.length;j++){const e=(r[i][0]+r[j][0])/2,n=(r[i][1]+r[j][1])/2;if(c.excludes(e,n))return s.placeAt(e-v[0],v[1]-n);}return 'none';});
      const stop={x:0,z:0,heading:0};b.road.at(BUS.stop,BUS.lane,stop);
      return {church,cem,bus:s.placeAt(stop.x,stop.z),road:s.placeAt(p.mail[s.run.rural[0]].x,p.mail[s.run.rural[0]].z)};})()`);
    assert.ok(places.church.every(p => p === 'church'), JSON.stringify(places.church));
    assert.ok(places.cem.length >= 1 && places.cem.every(p => p === 'cemetery'), JSON.stringify(places.cem));
    assert.equal(places.bus, 'busStop');
    await shot(`fired-${name}-title`);
    await read("document.getElementById('titleStart').click();document.activeElement?.blur()"); await sleep(500);
    assert.match(await read("document.getElementById('shiftHud').textContent"), /GET FIRED/);
    const hit = await knock(); console.log(name, 'knock', JSON.stringify(hit));
    assert.equal(hit.down, true, 'the car knocked the box down');
    const state = await read(`(()=>{const f=mmm.fired,b=f.book;return {total:b.total,step:b.step,kinds:[...b.kinds.keys()],note:document.getElementById('firedNote').textContent,noteHidden:document.getElementById('firedNote').hidden,
      recent:mmm.shift.score.recent.map(e=>e.kind+'@'+e.place)}})()`);
    console.log(name, 'run', JSON.stringify(state));
    assert.ok(state.kinds.includes('box:down') && state.kinds.includes('boxDown'), 'the grade and the call both scored');
    assert.ok(state.step >= 1, 'at least one ladder step'); assert.equal(state.noteHidden, false);
    assert.match(state.note, /^(Coaching chat|Verbal warning|Written warning).*You still work here\.$/);
    const note = await visible('firedNote'); assert.equal(note.shown, true); assert.equal(note.inside, true, 'the steward note fits the screen');
    if (phone) {
      const line = await visible('firedLine'); assert.equal(line.shown, true); assert.equal(line.inside, true);
      assert.match(line.text, /pts.* \d\/7/); assert.equal((await visible('firedHud')).shown, false);
      assert.ok(await read("document.getElementById('phoneStatus').contains(document.getElementById('firedLine'))"));
      assert.ok(await read("(()=>{const s=document.getElementById('phoneStatus');return s.scrollHeight<=s.clientHeight+1})()"), 'the phone status block holds both lines');
    } else {
  assert.ok(await read(`document.getElementById('endShift').classList.contains('inPanel')&&document.getElementById('endShift').getBoundingClientRect().width===0`),'END SHIFT stays in closed Settings');
      const hud = await visible('firedHud'); assert.equal(hud.shown, true); assert.equal(hud.inside, true); assert.match(hud.text, /pts/);
      const overlap = await read(`(()=>{const a=document.getElementById('firedHud').getBoundingClientRect();
        return ['hud','shiftHud','stopHint','miniMap','relief','radio','photoTag','mailScore','endShift','pauseButton','gear','credit','mailButton','cameraButton'].filter(id=>{
          const e=document.getElementById(id);if(!e)return false;const s=getComputedStyle(e),b=e.getBoundingClientRect();
          return s.display!=='none'&&s.visibility!=='hidden'&&b.width>0&&a.top<b.bottom&&b.top<a.bottom&&a.left<b.right&&b.left<a.right;});})()`);
      assert.deepEqual(overlap, [], 'the score panel covers no other HUD piece');
    }
    await shot(`fired-${name}-step`);
    // End the run: the end card, the best run on its own key, the shift career untouched.
    await read("document.getElementById('endShift').click()"); await sleep(400);
    const card = await read(`(()=>{const f=document.getElementById('endingFrame');return {hidden:f.hidden,title:document.getElementById('endingTitle')?.textContent,
      lines:[...f.querySelectorAll('#endingCard p')].map(p=>p.textContent),buttons:[...f.querySelectorAll('button')].map(b=>b.textContent),
      report:document.getElementById('shiftReport').hidden,best:localStorage.getItem('mmm.fired.best.v1'),career:localStorage.getItem('mmm.shift.v1'),
      fits:(()=>{const r=document.getElementById('endingCard').getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()}})()`);
    console.log(name, 'card', JSON.stringify(card));
    assert.equal(card.hidden, false); assert.equal(card.lines[0], 'Get Fired'); assert.equal(card.title, ['Clean record', 'Coaching chat', 'Verbal warning', 'Written warning', 'One-day suspension', 'Three-day suspension', 'Hearing', 'Fired'][await read('mmm.fired.book.step')]);
    assert.ok(card.lines.some(l => /^1\. /.test(l)), 'top offences'); assert.ok(card.lines.some(l => /^Best combo: /.test(l)));
    assert.ok(card.lines.some(l => /^Your (best run|first run)/.test(l)));
    // Main's shared ending frame adds its replay button to every ending once a replay is ready.
    assert.equal(card.buttons[0], 'Try again'); assert.ok(card.buttons.slice(1).every(b => b === 'Watch replay'), JSON.stringify(card.buttons)); assert.equal(card.report, true, 'no daily report in Get Fired');
    assert.ok(card.best && JSON.parse(card.best).total > 0); assert.equal(card.career, career, 'mmm.shift.v1 untouched');
    assert.equal(card.fits, true, 'the end card fits');
    await shot(`fired-${name}-end`);
    await read("document.querySelector('#endingChoices button').click()"); await sleep(400);
    const again = await read('({ended:mmm.shift.ended,total:mmm.fired.book.total,card:document.getElementById("endingFrame").hidden,elapsed:mmm.shift.elapsed})');
    assert.deepEqual({ ended: again.ended, total: again.total, card: again.card }, { ended: false, total: 0, card: true }, 'try again starts a fresh run');
    // Every possible score line (including the longest offence tags, ladder rung and Boss line) must fit inside the score box.
    const scoreLineFit = await read(`(async () => {
      const { POINTS, PENALTIES } = await import('/src/score-rules.ts');
      const f = mmm.fired, b = f.book, savedBoss = f.boss;
      const bossFlash = { line: () => 'The Boss is flashing at you. Pull over.', summary: () => '' };
      const cases = [
        { label: 'rollover-roof-new', step: 1, total: 300, boss: null, event: { kind: 'rollover', place: 'route', speed: 18, time: f.now, rollover: { pose: 'roof', cause: 'landing', speed: 18 } } },
        { label: 'cattle-trailer-new', step: 1, total: 300, boss: null, event: { kind: 'cattleRustle', place: 'route', speed: 12, time: f.now, cattle: { distance: 120, animal: 'cow', carrier: 'trailer', slot: 0 } } },
        { label: 'cattle-bull-roof-witnessed', step: 5, total: 3500, boss: bossFlash, event: { kind: 'cattleRustle', place: 'route', speed: 15, time: f.now, witnessed: true, cattle: { distance: 400, animal: 'bull', carrier: 'roof', slot: 0 } } },
        { label: 'drift-clean-witnessed', step: 5, total: 3500, boss: bossFlash, event: { kind: 'drift', place: 'route', speed: 24, time: f.now, witnessed: true, drift: { angle: 40, peak: 45, length: 90, seconds: 4, surface: 'paved', clean: true, x0: 0, z0: 0, x1: 90, z1: 0 } } },
        { label: 'airtime-clean-witnessed', step: 5, total: 3500, boss: bossFlash, event: { kind: 'airtime', place: 'route', speed: 24, time: f.now, witnessed: true, jump: { seconds: 2, length: 30, peak: 3, clean: true } } },
        { label: 'mailCannon-fallout-witnessed', step: 5, total: 3500, boss: bossFlash, event: { kind: 'mailCannon', place: 'route', speed: 25, time: f.now, witnessed: true, mailCannon: { distance: 30, speed: 25, hit: 'fallout', target: 0 } } },
        { label: 'rollover-roof-witnessed', step: 5, total: 3500, boss: bossFlash, event: { kind: 'rollover', place: 'route', speed: 22, time: f.now, witnessed: true, rollover: { pose: 'roof', cause: 'landing', speed: 22 } } },
      ];
      for (const kind of [...Object.keys(POINTS), ...Object.keys(PENALTIES)]) {
        if (['drift', 'airtime', 'mailCannon', 'rollover', 'cattleRustle'].includes(kind)) continue;
        cases.push({ label: kind + '-witnessed', step: 5, total: 3500, boss: bossFlash, event: { kind, place: 'route', speed: 18, time: f.now, witnessed: true } });
        cases.push({ label: kind + '-new', step: 4, total: 2700, boss: null, event: { kind, place: 'route', speed: 18, time: f.now } });
      }
      const measure = () => {
        if (${phone}) {
          const line = document.getElementById('firedLine'), status = document.getElementById('phoneStatus');
          const lr = line.getBoundingClientRect(), sr = status.getBoundingClientRect(), cs = getComputedStyle(line);
          const overlaps = ['gear', 'pauseButton', 'placesButton', 'stopHint', 'miniMap', 'relief', 'radio', 'cameraButton', 'mailButton', 'tcSteer', 'tcGo', 'tcBrake']
            .filter(id => {
              const e = document.getElementById(id); if (!e || e.hidden || e.classList.contains('inPanel')) return false;
              const s = getComputedStyle(e), r = e.getBoundingClientRect();
              return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 1 && r.height > 1
                && lr.left < r.right - 1 && r.left < lr.right - 1 && lr.top < r.bottom - 1 && r.top < lr.bottom - 1;
            });
          const faults = [];
          if (lr.width <= 0 || lr.height <= 0) faults.push('hidden');
          if (lr.left < sr.left - 0.5 || lr.right > sr.right + 0.5 || lr.top < sr.top - 0.5 || lr.bottom > sr.bottom + 0.5)
            faults.push(\`outside phoneStatus (\${lr.left.toFixed(1)}..\${lr.right.toFixed(1)} vs \${sr.left.toFixed(1)}..\${sr.right.toFixed(1)})\`);
          if (lr.left < -0.5 || lr.top < -0.5 || lr.right > innerWidth + 0.5 || lr.bottom > innerHeight + 0.5) faults.push('outside viewport');
          if (status.scrollWidth > status.clientWidth + 1) faults.push(\`phoneStatus horizontal overflow \${status.scrollWidth}>\${status.clientWidth}\`);
          if (status.scrollHeight > status.clientHeight + 1) faults.push(\`phoneStatus vertical overflow \${status.scrollHeight}>\${status.clientHeight}\`);
          if (cs.overflowX !== 'hidden' || cs.textOverflow !== 'ellipsis') faults.push(\`bad clip (\${cs.overflowX}/\${cs.textOverflow})\`);
          if (overlaps.length) faults.push('overlaps ' + overlaps.join(','));
          return { text: line.textContent, faults };
        }
        const hud = document.getElementById('firedHud'), hr = hud.getBoundingClientRect();
        const faults = [];
        if (hr.width <= 0 || hr.height <= 0) faults.push('hidden');
        if (hr.left < -0.5 || hr.top < -0.5 || hr.right > innerWidth + 0.5 || hr.bottom > innerHeight + 0.5) faults.push('outside viewport');
        if (hud.scrollWidth > hud.clientWidth + 1) faults.push(\`scrollWidth \${hud.scrollWidth} > clientWidth \${hud.clientWidth}\`);
        for (const el of hud.querySelectorAll('*')) {
          if (el.scrollWidth > el.clientWidth + 1) faults.push(\`child scrollWidth \${el.scrollWidth} > \${el.clientWidth}\`);
        }
        const w = document.createTreeWalker(hud, NodeFilter.SHOW_TEXT);
        let maxTextRight = hr.left;
        for (let node = w.nextNode(); node; node = w.nextNode()) {
          if (!node.nodeValue || !node.nodeValue.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const r of range.getClientRects()) {
            if (r.width === 0 && r.height === 0) continue;
            if (r.right > maxTextRight) maxTextRight = r.right;
            if (r.left < hr.left - 0.5 || r.right > hr.right + 0.5 || r.top < hr.top - 0.5 || r.bottom > hr.bottom + 0.5)
              faults.push(\`text runs past box (text right \${r.right.toFixed(1)} > box right \${hr.right.toFixed(1)})\`);
          }
        }
        const overlaps = ['hud', 'shiftHud', 'stopHint', 'miniMap', 'relief', 'radio', 'photoTag', 'mailScore', 'mailCard', 'endShift', 'pauseButton', 'placesButton', 'bigMapButton', 'gear', 'credit', 'mailButton', 'cameraButton']
          .filter(id => {
            const e = document.getElementById(id); if (!e || e.hidden || e.classList.contains('inPanel')) return false;
            const s = getComputedStyle(e), r = e.getBoundingClientRect();
            return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 1 && r.height > 1
              && hr.left < r.right - 1 && r.left < hr.right - 1 && hr.top < r.bottom - 1 && r.top < hr.bottom - 1;
          });
        if (overlaps.length) faults.push('overlaps ' + overlaps.join(','));
        return { text: hud.textContent, box: [hr.left, hr.top, hr.right, hr.bottom], maxTextRight, faults };
      };
      const failures = [];
      let worst = null;
      try {
        for (const tc of cases) {
          b.total = tc.total; b.step = tc.step; b.kinds.clear(); b.breakCombo();
          f.boss = tc.boss;
          mmm.shift.score.report(tc.event);
          f.update(0);
          const m = measure();
          if (m.faults.length) failures.push({ label: tc.label, text: m.text, faults: m.faults });
          if (!worst || m.text.length > worst.text.length) worst = { label: tc.label, text: m.text };
        }
        // Leave the longest line visible for the screenshot before restoring.
        b.total = 3500; b.step = 5; b.kinds.clear(); b.breakCombo();
        f.boss = bossFlash;
        mmm.shift.score.report(cases[2].event);
        f.update(0);
      } finally {
        f.boss = savedBoss;
      }
      return { count: cases.length, failures, worst };
    })()`);
    const longPng = await shot(`fired-${name}-long`);
    mkdirSync(`${out}/evidence/fired-browser`, { recursive: true });
    writeFileSync(`${out}/evidence/fired-browser/fired-${name}-long.png`, longPng);
    console.log(name, 'score-line-fit', scoreLineFit.count, 'cases; worst:', JSON.stringify(scoreLineFit.worst));
    assert.deepEqual(scoreLineFit.failures, [], `${name} score line overflow: ${JSON.stringify(scoreLineFit.failures.slice(0, 5))}`);
    console.log('PASS Get Fired', name, 'title, real knock to', state.step, 'step(s), steward line, HUD, end card, best run, retry');
  }
  // Mail play: the stream records the same knock; nothing shows it and nothing changes.
  await page(false, 'mode=mail');
  await read("document.getElementById('titleStart').click();document.activeElement?.blur()"); await sleep(300);
  const before = await read("localStorage.getItem('mmm.fired.best.v1')");
  const mailHit = await knock(); assert.equal(mailHit.down, true);
  const mail = await read(`({fired:mmm.fired,reported:mmm.shift.score.reported,hud:document.getElementById('firedHud'),note:document.getElementById('firedNote'),line:document.getElementById('firedLine'),
    shiftHud:document.getElementById('shiftHud').textContent,best:localStorage.getItem('mmm.fired.best.v1'),modeFired:document.getElementById('modeFired')?.getAttribute('aria-pressed')})`);
  assert.equal(mail.fired, null); assert.ok(mail.reported > 0, 'the stream records in mail play');
  assert.equal(mail.hud, null); assert.equal(mail.note, null); assert.equal(mail.line, null);
  assert.doesNotMatch(mail.shiftHud, /FIRED/); assert.equal(mail.best, before); assert.equal(mail.modeFired, 'false');
  console.log('PASS mail play: stream records', mail.reported, 'facts; no Get Fired HUD, card or storage');
  // Just Drive never offers it, even when asked.
  await page(false, 'site=just&mode=fired', 'localhost');
  assert.equal(await read('mmm.gameMode'), 'explore');
  assert.equal(await read("!!document.getElementById('modeFired')||!!document.getElementById('firedHud')"), false);
  console.log('PASS Just Drive: no Get Fired');

  // HUD overlap check with multiplayer room panels (#mpCards: Drivers and chat, Room race, Room games)
  // across desktop (1675x997, 1280x720) and phone (390x844 portrait, 844x390 landscape) in Get Fired, Daily, Mail and Just Drive.
  const desktopIds = ['hud', 'shiftHud', 'miniMap', 'relief', 'radio', 'photoTag', 'mailCard', 'endShift', 'pauseButton', 'placesButton', 'bigMapButton', 'gear', 'credit', 'mailButton', 'cameraButton', 'firedHud', 'mpCards', 'mpChip', 'placeArrival', 'droneHints'];
  const phoneIds = ['phoneLine', 'firedLine', 'raceReadout', 'gameReadout', 'hud', 'shiftHud', 'stopHint', 'miniMap', 'relief', 'radio', 'photoTag', 'gear', 'pauseButton', 'placesButton', 'droneButton', 'savePictureButton', 'tcReset', 'tcView', 'tcHorn', 'tcTrack', 'tcBrake', 'tcGo', 'cameraButton', 'mailButton', 'firedHud', 'mpCards'];
  const collectBoxes = ids => read(`(() => {
    const visible = e => {
      if (!e || e.hidden || e.classList.contains('inPanel')) return false;
      const s = getComputedStyle(e), b = e.getBoundingClientRect();
      if (s.display === 'none' || s.visibility === 'hidden' || b.width < 2 || b.height < 2) return false;
      for (let p = e.parentElement; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none' || getComputedStyle(p).visibility === 'hidden') return false;
      return true;
    };
    return ${JSON.stringify(ids)}.flatMap(id => {
      const e = document.getElementById(id);
      if (!visible(e)) return [];
      const b = e.getBoundingClientRect();
      return [[id, b.left, b.top, b.right, b.bottom]];
    });
  })()`);
  const mpScript = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: mpRoomScript });
  assert.ok(mpScript.result?.identifier, `addScriptToEvaluateOnNewDocument returned identifier: ${JSON.stringify(mpScript)}`);
  const openMp = async (w, h, phone, query, host = '127.0.0.1') => {
    await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: phone });
    const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&scene=0&day=1&run=1&mp=1&${phone ? 'touch=1&q=low&' : ''}${query}`, first); url.hostname = host;
    await c.send('Page.navigate', { url: url.href });
    let ready = false;
    for (let i = 0; i < 360 && !ready; i++) { await sleep(500); ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.shift"); }
    assert.equal(ready, true, `Mabou settles (${query} ${w}x${h})`);
    await read("if (!document.getElementById('title').hidden) { document.getElementById('titleStart').click(); document.activeElement?.blur(); }");
    let mpReady = false;
    for (let i = 0; i < 60 && !mpReady; i++) {
      mpReady = await read("mmm.mp?.current?.net?.status === 'on' && !!document.getElementById('mpSocial') && !!document.getElementById('racePanel') && !!document.getElementById('gamePanel') && !document.getElementById('gamePanel').hidden");
      if (!mpReady) await sleep(200);
    }
    assert.equal(mpReady, true, `multiplayer room cards ready (${query} ${w}x${h})`);
    await sleep(700);
  };
  try {
    // Desktop: Get Fired & Daily at 1675x997 and 1280x720 (driving with photoTag, and drone flying).
    for (const [label, query] of [['fired', 'mode=fired'], ['daily', 'daily=1']]) {
      await openMp(1675, 997, false, query);
      // Score one step so #firedHud shows ladder progress and orange bar, and take a photo so #photoTag participates.
      await read("mmm.shift.reportScore('lawnMail', mmm.vehicle.x, mmm.vehicle.z, 5); mmm.shift.reportScore('box:down', mmm.vehicle.x, mmm.vehicle.z, 12); document.getElementById('cameraButton').click()");
      await sleep(700);
      for (const [w, h] of [[1675, 997], [1280, 720]]) {
        await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
        await sleep(700);
        const driveBoxes = await collectBoxes(desktopIds);
        assert.ok(driveBoxes.some(b => b[0] === 'mpCards') && driveBoxes.some(b => b[0] === 'firedHud') && driveBoxes.some(b => b[0] === 'photoTag'), `${label} ${w}x${h} drive: mpCards, firedHud and photoTag visible`);
        if (label === 'fired') await shot(`fired-mp-${w}x${h}-drive`);
        assert.deepEqual(layoutFaults(driveBoxes, w, h), [], `${label} ${w}x${h} drive: no HUD overlap`);
        // Launch drone (hides mail/camera buttons) and check both with and without droneHints.
        await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyF', key: 'f', windowsVirtualKeyCode: 70 });
        await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyF', key: 'f', windowsVirtualKeyCode: 70 });
        await sleep(700);
        assert.equal(await read("document.body.classList.contains('droneOn')"), true, `${label} ${w}x${h}: drone active`);
        const droneHintBoxes = await collectBoxes(desktopIds);
        assert.ok(droneHintBoxes.some(b => b[0] === 'droneHints') && droneHintBoxes.some(b => b[0] === 'photoTag') && droneHintBoxes.some(b => b[0] === 'mpCards') && droneHintBoxes.some(b => b[0] === 'firedHud'), `${label} ${w}x${h} drone (with hints): expected overlays visible`);
        await read("document.getElementById('droneHints')?.style.setProperty('display', 'none')");
        await sleep(700);
        const droneBoxes = await collectBoxes(desktopIds);
        assert.ok(droneBoxes.some(b => b[0] === 'mpCards') && droneBoxes.some(b => b[0] === 'firedHud'), `${label} ${w}x${h} drone: mpCards and firedHud visible`);
        if (label === 'fired') await shot(`fired-mp-${w}x${h}-drone`);
        await read("document.getElementById('droneHints')?.style.removeProperty('display')");
        assert.deepEqual(layoutFaults(droneHintBoxes, w, h), [], `${label} ${w}x${h} drone (with hints): no HUD overlap`);
        assert.deepEqual(layoutFaults(droneBoxes, w, h), [], `${label} ${w}x${h} drone: no HUD overlap`);
        await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyF', key: 'f', windowsVirtualKeyCode: 70 });
        await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyF', key: 'f', windowsVirtualKeyCode: 70 });
        await sleep(600);
      }
    }
    // Desktop: Mail (multiplayer) and Just Drive at 1675x997 and 1280x720.
    for (const [label, query, host] of [['mail', 'mode=mail', '127.0.0.1'], ['just', 'site=just&mode=explore', 'localhost']]) {
      await openMp(1675, 997, false, query, host);
      if (label === 'mail') await read("document.getElementById('cameraButton').click()");
      else await read("const p=mmm.places?.marks?.[0]; if(p){mmm.vehicle.place(p.x,p.z,0);mmm.vehicle.vx=mmm.vehicle.vz=mmm.vehicle.speed=0;}");
      await sleep(700);
      for (const [w, h] of [[1675, 997], [1280, 720]]) {
        await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
        await sleep(700);
        const boxes = await collectBoxes(desktopIds);
        assert.ok(boxes.some(b => b[0] === 'mpCards'), `${label} ${w}x${h}: mpCards visible`);
        assert.deepEqual(layoutFaults(boxes, w, h), [], `${label} ${w}x${h}: no HUD overlap`);
      }
    }
    // Phone: 390x844 portrait and 844x390 landscape across Get Fired, Daily, Mail and Just Drive with multiplayer.
    for (const [label, query, host] of [['fired', 'mode=fired', '127.0.0.1'], ['daily', 'daily=1', '127.0.0.1'], ['mail', 'mode=mail', '127.0.0.1'], ['just', 'site=just&mode=explore', 'localhost']]) {
      for (const [w, h] of [[390, 844], [844, 390]]) {
        await openMp(w, h, true, query, host);
        if (label === 'fired' || label === 'daily') {
          // Activate a live race readout alongside #phoneLine and #firedLine to prove all three fit without clipping or overlap.
          await read(`(() => {
            const m = mmm.mp.current;
            m.net.race = { host: 1, serial: 2, route: { roadId: m.host?.roads?.[0]?.id ?? 1, gates: [{ x: mmm.vehicle.x, z: mmm.vehicle.z }, { x: mmm.vehicle.x + 50, z: mmm.vehicle.z }, { x: mmm.vehicle.x + 100, z: mmm.vehicle.z }] }, startAt: performance.now() + 5000, racers: [{ id: 1, next: 0, time: null, out: false }] };
            m.race.update();
          })()`);
          await sleep(250);
          assert.ok(await read("(() => { const s = document.getElementById('phoneStatus'); return s.scrollHeight <= s.clientHeight + 1; })()"), `${label} phone ${w}x${h}: phoneStatus holds fired + race lines without clipping`);
          const raceBoxes = await collectBoxes(phoneIds);
          for (const id of ['phoneLine', 'firedLine', 'raceReadout']) assert.ok(raceBoxes.some(b => b[0] === id), `${label} phone ${w}x${h}: ${id} visible`);
          assert.deepEqual(layoutFaults(raceBoxes, w, h), [], `${label} phone ${w}x${h} (race): no HUD overlap`);
          // With an idle race course and an active room game, the idle race readout yields and #gameReadout fits cleanly.
          await read(`(() => {
            const m = mmm.mp.current;
            m.net.race = { ...m.net.race, startAt: 0, racers: [] };
            m.net.game = { kind: 1, phase: 2, host: 1, serial: 2, left: 45000, at: performance.now(), table: [{ id: 1, score: 10 }], tag: { holder: 1, immune: 0, parcel: { x: mmm.vehicle.x, z: mmm.vehicle.z } } };
            m.race.update();
          })()`);
          await sleep(250);
          assert.ok(await read("(() => { const s = document.getElementById('phoneStatus'); return s.scrollHeight <= s.clientHeight + 1; })()"), `${label} phone ${w}x${h}: phoneStatus holds fired + game lines without clipping`);
          const gameBoxes = await collectBoxes(phoneIds);
          for (const id of ['phoneLine', 'firedLine', 'gameReadout']) assert.ok(gameBoxes.some(b => b[0] === id), `${label} phone ${w}x${h}: ${id} visible`);
          assert.equal(gameBoxes.some(b => b[0] === 'raceReadout'), false, `${label} phone ${w}x${h}: idle race readout hides during room game`);
          assert.deepEqual(layoutFaults(gameBoxes, w, h), [], `${label} phone ${w}x${h} (game): no HUD overlap`);
        }
        const boxes = await collectBoxes(phoneIds);
        assert.equal(boxes.some(b => b[0] === 'mpCards' || b[0] === 'firedHud'), false, `${label} phone ${w}x${h}: desktop overlays hidden`);
        if (label === 'fired') await shot(`fired-mp-phone-${w}x${h}`);
        assert.deepEqual(layoutFaults(boxes, w, h), [], `${label} phone ${w}x${h}: no HUD overlap`);
      }
    }
    console.log('PASS multiplayer HUD overlap check: 1675x997, 1280x720, 390x844 and 844x390 across Get Fired, Daily, Mail and Just Drive');
  } finally {
    const removed = await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: mpScript.result.identifier });
    assert.ok(!removed.error, `removeScriptToEvaluateOnNewDocument failed: ${JSON.stringify(removed)}`);
  }
  // Single-player Ride-along HUD check (multiplayer disables Ride-along) at 1675x997, 1280x720, 390x844 and 844x390.
  for (const [w, h, phone] of [[1675, 997, false], [1280, 720, false], [390, 844, true], [844, 390, true]]) {
    await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: phone });
    const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&scene=0&day=1&run=1&mode=mail&rideAlong=1&mp=0${phone ? '&touch=1&q=low' : ''}`, first);
    await c.send('Page.navigate', { url: url.href });
    let ready = false;
    for (let i = 0; i < 360 && !ready; i++) { await sleep(500); ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.shift"); }
    assert.equal(ready, true, `Ride-along settles (${w}x${h})`);
    await read("if (!document.getElementById('title').hidden) { document.getElementById('titleStart').click(); document.activeElement?.blur(); }");
    await sleep(600);
    const ride = await read("({ today: !!mmm.boss?.today, post: !!mmm.boss?.post, mp: !!mmm.mp?.current, hint: mmm.boss?.hint ?? '', stopHint: document.getElementById('stopHint')?.textContent ?? '' })");
    assert.ok(ride.today && ride.post && !ride.mp && ride.hint.length > 0 && ride.stopHint.includes(ride.hint), `Ride-along active with HUD hint (${w}x${h}): ${JSON.stringify(ride)}`);
    const boxes = await collectBoxes(phone ? phoneIds : desktopIds);
    assert.ok(boxes.some(b => b[0] === (phone ? 'stopHint' : 'mailCard')), `ride-along ${w}x${h}: hint box visible`);
    assert.deepEqual(layoutFaults(boxes, w, h), [], `ride-along ${w}x${h}: no HUD overlap`);
  }
  console.log('PASS Ride-along HUD overlap check: 1675x997, 1280x720, 390x844 and 844x390');
  assert.deepEqual(errors, [], 'runtime exceptions');
} finally { c.close(); await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {}); }
