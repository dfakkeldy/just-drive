// Run the actual Durable Object methods with a fake clock and socket/storage boundary.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../web/package.json', import.meta.url));
const { build } = require('esbuild');
const bundle = await build({ entryPoints: [new URL('../server/src/index.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm', plugins: [{name:'workers-boundary',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'workers',namespace:'fake'}));b.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:'export class DurableObject { constructor(ctx,env){this.ctx=ctx;this.env=env;} }'}));}}] });
const { Room } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
let now = 100000, alarmAt, gamePuts = 0, savedGame;
Date.now = () => now;
class Socket {
  readyState=1; attachment=null; sent=[];
  serializeAttachment(a){this.attachment=structuredClone(a);} deserializeAttachment(){return structuredClone(this.attachment);}
  send(m){this.sent.push(m);} close(code){this.readyState=3;this.code=code;}
}
globalThis.WebSocketPair=class {constructor(){this[0]=new Socket();this[1]=new Socket();}};
globalThis.WebSocketRequestResponsePair=class {};
globalThis.Response=class {constructor(_,options){Object.assign(this,options);}};
const sockets=[];
const ctx={getWebSockets:()=>sockets,acceptWebSocket:s=>sockets.push(s),waitUntil:()=>{},blockConcurrencyWhile:fn=>fn(),setWebSocketAutoResponse:()=>{},storage:{get:async()=>undefined,put:async (k,v)=>{if(k==='game'){gamePuts++;savedGame=structuredClone(v);}},delete:async k=>{if(k==='game')savedGame=undefined;},setAlarm:async t=>{alarmAt=t;},deleteAlarm:async()=>{alarmAt=undefined;}}};
const room=new Room(ctx,{});
await Promise.resolve();
const join=async browser=>{await room.fetch(new Request(`http://localhost/mp/v1/mabou/test?browser=${browser}&session=tab-session-00001`,{headers:{'x-room':'mabou/test','x-bounds':'60000'}}));return sockets.at(-1);};
const live=()=>sockets.filter(s=>s.readyState===1&&s.attachment);
const a=await join('browser-aaaaaaaa'), observer=await join('browser-bbbbbbbb');
const replacement=await join('browser-aaaaaaaa');
assert.equal(a.code,4005);assert.equal(live().length,2);assert.equal(a.attachment,null);
room.webSocketClose(a);assert.equal(live().length,2,'late close cannot remove replacement');
assert.equal(JSON.parse(replacement.sent.find(s=>typeof s==='string'&&JSON.parse(s).t==='hello')).peers.length,1);
now+=59999;await room.alarm();assert.equal(live().length,2);assert.equal(alarmAt,100000+60000);
room.webSocketMessage(observer,'heartbeat');
now++;await room.alarm();assert.equal(replacement.code,4006);assert.equal(live().length,1);
assert.ok(observer.sent.some(s=>typeof s==='string'&&s.startsWith('{')&&JSON.parse(s).t==='leave'));
assert.equal(alarmAt,159999+60000);
now=219999;await room.alarm();assert.equal(live().length,0);assert.equal(alarmAt,undefined);
// Transport ping, malformed text and ride/race events do not renew the application lease.
const stale=await join('browser-cccccccc');now+=20000;room.webSocketMessage(stale,'ping');now+=40000;await room.alarm();assert.equal(stale.code,4006);
console.log('PASS actual Room: replace browser, late close, 60 s boundary, heartbeat renewal, leave broadcast, alarm rearm/clear, ping cannot renew');
const netBundle=await build({entryPoints:[new URL('../web/src/mp/net.ts',import.meta.url).pathname],bundle:true,write:false,platform:'node',format:'esm'});
const {Net}=await import(`data:text/javascript;base64,${Buffer.from(netBundle.outputFiles[0].text).toString('base64')}`);
const made=[];
const net=new Net({urls:['ws://localhost/mp/v1/mabou/test'],identity:{browserId:'browser-test-0001',sessionKey:'session-test-0001'},now:()=>now,socket:url=>{const s=new Socket();s.url=url;made.push(s);return s;}});
const state={flags:0,steer:0,heading:0,x:0,z:0,vx:0,vz:0,air:0};
const hello=(s,heartbeat=true)=>s.onmessage({data:JSON.stringify({t:'hello',v:1,cap:24,id:1,name:'Driver',hue:0,room:'mabou/test',peers:[],...(heartbeat?{heartbeat:true}:{})})});
net.report(state,now);hello(made[0],false);
assert.equal(new URL(made[0].url).searchParams.get('browser'),'browser-test-0001');
net.heartbeat();assert.ok(!made[0].sent.includes('heartbeat'),'a room without hello.heartbeat never hears it');
hello(made[0]);net.heartbeat();assert.equal(made[0].sent.at(-1),'heartbeat');
// A short switch away keeps the same socket (and seat) and renews the lease on return.
net.setVisible(false);let sent=made[0].sent.length;now+=5000;net.report(state,now);assert.equal(made[0].sent.length,sent);
net.setVisible(true);assert.equal(made[0].sent.at(-1),'heartbeat');net.report(state,now);assert.equal(made.length,1);
// Hidden past the lease: silent, no reconnect while hidden even after the room's close; visible rejoins at once.
net.setVisible(false);sent=made[0].sent.length;net.heartbeat();now+=60000;made[0].onclose({code:4006});now+=10000;net.report(state,now);
assert.equal(made[0].sent.length,sent);assert.equal(made.length,1);
net.setVisible(true);net.report(state,now);assert.equal(made.length,2);hello(made[1]);
made[1].onclose({code:4005});net.setVisible(false);net.setVisible(true);now+=70000;net.report(state,now);assert.equal(made.length,2);assert.equal(net.status,'off');
console.log('PASS actual Net: identity on join, heartbeat only when advertised, short hide keeps seat, hidden silence, expired seat rejoins on visible, replacement stops reconnect');

// A browser replacement must work even at room capacity, before assigning a new seat.
for(let i=0;i<24;i++)await join('capacity-browser-'+String(i).padStart(2,'0'));
assert.equal(live().length,24);
const fullReplacement=await join('capacity-browser-00');assert.equal(live().length,24);assert.ok(fullReplacement.attachment);
// Attachments and the alarm survive a fresh in-memory Room instance.
now+=60000;const awakened=new Room(ctx,{});await Promise.resolve();await awakened.alarm();assert.equal(live().length,0);
console.log('PASS replacement in full room and alarm eviction after hibernation');

// game-sync only broadcasts and writes storage when the game state actually changes (host assignment or a due tick).
const gameHosts=s=>s.sent.filter(m=>m instanceof ArrayBuffer&&new Uint8Array(m)[0]===3).map(m=>new DataView(m).getUint16(4,true));
const joinGame=async browser=>{await awakened.fetch(new Request(`http://localhost/mp/v1/mabou/test?browser=${browser}&session=tab-session-00001`,{headers:{'x-room':'mabou/test','x-bounds':'60000'}}));return sockets.at(-1);};
gamePuts=0;savedGame=undefined;
const legacy=await joinGame('gamesync-legacy-01'), g1=await joinGame('gamesync-host-0001'), g2=await joinGame('gamesync-guest-001');
const g1Id=g1.attachment.id, g2Id=g2.attachment.id;
awakened.webSocketMessage(g1,'{"t":"game-sync"}');
assert.deepEqual(gameHosts(g1),[g1Id],'first game-capable player hears host frame with its own host id');
assert.deepEqual(gameHosts(g2),[]);assert.deepEqual(gameHosts(legacy),[]);
assert.equal(gamePuts,1,'host assignment writes game state');assert.equal(savedGame?.host,g1Id);
awakened.webSocketMessage(g2,'{"t":"game-sync"}');
assert.deepEqual(gameHosts(g2),[g1Id],'guest gets its initial frame with existing host id');
assert.deepEqual(gameHosts(g1),[g1Id],'guest first game-sync does not broadcast to host');
assert.deepEqual(gameHosts(legacy),[]);
assert.equal(gamePuts,1,'guest first game-sync writes no storage');assert.equal(savedGame?.host,g1Id);
for(let i=0;i<5;i++) awakened.webSocketMessage(g2,'{"t":"game-sync"}');
assert.deepEqual(gameHosts(g2),Array(6).fill(g1Id),'repeated game-syncs answer sender with current host id');
assert.deepEqual(gameHosts(g1),[g1Id],'repeated game-syncs never broadcast to host');
assert.equal(gamePuts,1,'repeated game-syncs write no storage');
awakened.webSocketClose(g1);
assert.deepEqual(gameHosts(g2),[...Array(6).fill(g1Id),g2Id],'host leave passes host to guest');
assert.equal(gamePuts,2);assert.equal(savedGame?.host,g2Id);
awakened.webSocketClose(g2);
assert.equal(gamePuts,3,'last game player leaving clears host');assert.equal(savedGame?.host,0);
const g3=await joinGame('gamesync-host-0003'), g3Id=g3.attachment.id;
awakened.webSocketMessage(g3,'{"t":"game-sync"}');
assert.deepEqual(gameHosts(g3),[g3Id],'new player becomes host when host was cleared');
assert.deepEqual(gameHosts(legacy),[]);
assert.equal(gamePuts,4,'new host writes game state');assert.equal(savedGame?.host,g3Id);
console.log('PASS actual Room game-sync: host assignment broadcasts/saves; guest first sync and repeats answer sender only with no storage write');

// BFCache restore (pagehide -> pageshow persisted) and cross-area Start Here choice preservation.
{
  const { pageDom } = await import('./start-here-dom.mjs');
  const switchBundle = await build({
    entryPoints: [new URL('../web/src/mp/switch.ts', import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'esm',
    define: { 'import.meta.env.DEV': 'false' },
    plugins: [{
      name: 'mp-transport-boundary',
      setup(b) {
        b.onResolve({ filter: /^\.\/index$/ }, () => ({ path: 'mp-index', namespace: 'fake' }));
        b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({
          contents: `
            export class Multiplayer {
              constructor(host, room) {
                this.area = host.area;
                this.room = room;
                this.disposed = false;
                this.pageshow = (ev) => { if (ev.persisted) location.reload(); };
                window.addEventListener('pageshow', this.pageshow);
                globalThis.__mpConnections.push(this);
              }
              update() {}
              dispose() {
                this.disposed = true;
                window.removeEventListener('pageshow', this.pageshow);
              }
            }
          `,
        }));
      },
    }],
  });
  const startHereBundle = await build({
    entryPoints: [new URL('../web/src/start-here.ts', import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'esm',
    define: { 'import.meta.env.DEV': 'false' },
  });
  const crossingsBundle = await build({
    entryPoints: [new URL('../web/src/area-crossings-rules.ts', import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'esm',
    define: { 'import.meta.env.DEV': 'false' },
  });
  const { multiplayerSwitch } = await import(`data:text/javascript;base64,${Buffer.from(switchBundle.outputFiles[0].text).toString('base64')}`);
  const startHereMod = await import(`data:text/javascript;base64,${Buffer.from(startHereBundle.outputFiles[0].text).toString('base64')}`);
  const crossingsMod = await import(`data:text/javascript;base64,${Buffer.from(crossingsBundle.outputFiles[0].text).toString('base64')}`);

  const makeStorage = (init = {}) => {
    const map = new Map(Object.entries(init));
    return {
      map,
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => { map.set(k, String(v)); },
      removeItem: (k) => { map.delete(k); },
    };
  };
  const openPage = (address, local, session) => {
    const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origRem = Object.getOwnPropertyDescriptor(globalThis, 'removeEventListener');
    const origConns = Object.getOwnPropertyDescriptor(globalThis, '__mpConnections');
    const dom = pageDom(address, local, session);
    let reloads = 0;
    const listeners = new Map();
    const baseAdd = globalThis.addEventListener;
    globalThis.addEventListener = (type, fn) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
      baseAdd(type, fn);
    };
    globalThis.removeEventListener = (type, fn) => {
      const list = listeners.get(type);
      if (list) listeners.set(type, list.filter((f) => f !== fn));
    };
    location.reload = () => { reloads++; };
    globalThis.window = { addEventListener: globalThis.addEventListener, removeEventListener: globalThis.removeEventListener };
    globalThis.__mpConnections = [];
    const dispatch = (type, ev = {}) => { for (const fn of [...(listeners.get(type) ?? [])]) fn(ev); };
    const close = () => {
      dom.close();
      for (const [k, d] of [['window', origWin], ['removeEventListener', origRem], ['__mpConnections', origConns]]) {
        if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
      }
    };
    return { ...dom, dispatch, get reloads() { return reloads; }, get connections() { return globalThis.__mpConnections; }, close };
  };

  // 1a. BFCache return: pagehide + saved Off + persisted pageshow must not reconnect or keep stale On.
  {
    const local = makeStorage(), session = makeStorage();
    const pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1', local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.title.querySelector('.mpToggle').click();
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1);
      assert.equal(pg.connections[0].room, null);
      pg.dispatch('pagehide', { persisted: true });
      assert.equal(pg.connections[0].disposed, true, 'pagehide disposes active connection');
      // Another page saves multiplayer Off while this page is in bfcache.
      local.setItem('mmm.mp', '0');
      pg.dispatch('pageshow', { persisted: true });
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1, 'bfcache restore with saved Off must open no new socket');
      assert.equal(mp.choice.on, false, 'bfcache restore reflects saved Off');
      assert.equal(mp.consented, false, 'bfcache restore clears stale consent when Off');
      assert.equal(pg.title.querySelector('.mpToggle').getAttribute('aria-checked'), 'false', 'toggle paints Off after bfcache restore');
    } finally { pg.close(); }
  }

  // 1b. A frame arriving after pagehide before pageshow must not reconnect while hidden.
  {
    const local = makeStorage(), session = makeStorage();
    const pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1', local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.title.querySelector('.mpToggle').click();
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1);
      pg.dispatch('pagehide', { persisted: true });
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1, 'no reconnect while page is hidden');
    } finally { pg.close(); }
  }

  // 2. BFCache return: Open road -> saved private room -> reconnects only to the private room.
  {
    const local = makeStorage(), session = makeStorage();
    const pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1', local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.title.querySelector('.mpToggle').click();
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1);
      pg.dispatch('pagehide', { persisted: true });
      local.setItem('mmm.mp', '1'); local.setItem('mmm.mp.room', 'efgh');
      pg.dispatch('pageshow', { persisted: true });
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 2);
      assert.equal(pg.connections[1].room, 'efgh', 'bfcache restore switches to newer private room');
    } finally { pg.close(); }
  }

  // 3. BFCache return: private room -> saved Open road -> never silently moves to public Open road.
  {
    const local = makeStorage(), session = makeStorage();
    const pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1&room=abcd', local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1);
      assert.equal(pg.connections[0].room, 'abcd');
      pg.dispatch('pagehide', { persisted: true });
      local.setItem('mmm.mp', '1'); local.setItem('mmm.mp.room', '');
      pg.dispatch('pageshow', { persisted: true });
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.ok(pg.connections.every((c) => c.room === 'abcd'), 'private-room page restored from bfcache never joins public Open road');
    } finally { pg.close(); }
  }

  // 4. BFCache return: cleared or unreadable storage fails to Off, never public room.
  for (const kind of ['cleared', 'blocked']) {
    let block = false;
    const base = makeStorage();
    const local = {
      getItem: (k) => { if (block) throw Error('blocked'); return base.getItem(k); },
      setItem: (k, v) => { if (block) throw Error('blocked'); base.setItem(k, v); },
      removeItem: (k) => { if (block) throw Error('blocked'); base.removeItem(k); },
    };
    const pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1', local, makeStorage());
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.title.querySelector('.mpToggle').click();
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1);
      pg.dispatch('pagehide', { persisted: true });
      if (kind === 'cleared') base.removeItem('mmm.mp'); else block = true;
      pg.dispatch('pageshow', { persisted: true });
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1, `bfcache restore with ${kind} storage fails to Off`);
      assert.equal(mp.choice.on, false);
    } finally { pg.close(); }
  }

  // 5. BFCache return: Off page stays Off and does not reload even if another page saved On.
  {
    const local = makeStorage({ 'mmm.mp': '0' }), session = makeStorage();
    const pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1&mp=0', local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.dispatch('pagehide', { persisted: true });
      local.setItem('mmm.mp', '1'); local.setItem('mmm.mp.room', '');
      pg.dispatch('pageshow', { persisted: true });
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.reloads, 0, 'Off page does not reload on bfcache restore');
      assert.equal(pg.connections.length, 0, 'Off page opens no socket on bfcache restore');
      assert.equal(mp.choice.on, false);
    } finally { pg.close(); }
  }

  // 6. Cross-area Start Here: older saved Open road must not override ?mp=0 or ?room=abcd,
  // while a newer Off saved during navigation still wins.
  const crossJourney = async ({ saved, query, duringNav }) => {
    const local = makeStorage(saved), session = makeStorage();
    let pg = openPage(`https://justdrive.fakkeldy.ca/mabou?title=1&${query}`, local, session);
    let connections = [];
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      navigator.geolocation = { getCurrentPosition: (ok) => ok({ coords: { latitude: 45.878, longitude: -61.492, accuracy: 10 } }) };
      startHereMod.startHere({
        mode: 'explore', era: 'today', area: 'mabou', site: { brand: 'just', area: 'mabou' },
        village: [624271, 5103301], roads: [{ kind: 2, pts: [[-100, 0], [100, 0]] }], buildings: [], bounds: null,
        multiplayer: mp, place: () => true,
      });
      pg.document.getElementById('titleStartHere').click();
      await pg.flush();
      assert.equal(pg.navigations.length, 1, 'crosses from Mabou to Judique');
      const nextUrl = new URL(pg.navigations[0], 'https://justdrive.fakkeldy.ca/').href;
      pg.close();
      if (duringNav) duringNav(local);
      pg = openPage(nextUrl, local, session);
      const arrived = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'judique', touch: false });
      pg.mountTitle();
      startHereMod.startHere({
        mode: 'explore', era: 'today', area: 'judique', site: { brand: 'just', area: 'judique' },
        village: [623244, 5078756], roads: [{ kind: 2, pts: [[-100, 0], [100, 0]] }], buildings: [], bounds: null,
        multiplayer: arrived, place: () => true,
      });
      await pg.flush();
      arrived.update(0.1, {}, true); await pg.flush(); await pg.flush();
      connections = pg.connections.map((c) => ({ area: c.area, room: c.room }));
      return { choice: arrived.choice, connections };
    } finally { pg.close(); }
  };

  {
    const off = await crossJourney({ saved: { 'mmm.mp': '1', 'mmm.mp.room': '' }, query: 'mp=0' });
    assert.deepEqual(off.connections, [], 'older saved On must not turn ?mp=0 back On across areas');
    assert.equal(off.choice.on, false);

    const room = await crossJourney({ saved: { 'mmm.mp': '1', 'mmm.mp.room': '' }, query: 'room=abcd' });
    assert.deepEqual(room.connections, [{ area: 'judique', room: 'abcd' }], 'older saved Open road must not override ?room=abcd across areas');
    assert.deepEqual(room.choice, { on: true, room: 'abcd' });

    const roomOverOldOff = await crossJourney({ saved: { 'mmm.mp': '0', 'mmm.mp.room': '' }, query: 'room=abcd' });
    assert.deepEqual(roomOverOldOff.connections, [{ area: 'judique', room: 'abcd' }], 'older saved Off must not override ?room=abcd across areas');

    const newerOff = await crossJourney({
      saved: { 'mmm.mp': '1', 'mmm.mp.room': '' },
      query: 'room=abcd',
      duringNav: (l) => { l.setItem('mmm.mp', '0'); },
    });
    assert.deepEqual(newerOff.connections, [], 'newer Off saved during crossing beats ?room=abcd');
    assert.equal(newerOff.choice.on, false);

    // Even when older saved choice was also Off, a fresh Off save (bumped mmm.mp.at) during navigation beats ?room=abcd.
    const newerSameOff = await crossJourney({
      saved: { 'mmm.mp': '0', 'mmm.mp.room': '', 'mmm.mp.at': '100' },
      query: 'room=abcd',
      duringNav: (l) => { l.setItem('mmm.mp', '0'); l.setItem('mmm.mp.at', '200'); },
    });
    assert.deepEqual(newerSameOff.connections, [], 'fresh Off save with newer revision beats ?room=abcd');
    assert.equal(newerSameOff.choice.on, false);

    // Corrupt room storage (mmm.mp='1', mmm.mp.room='INVALID') must fail to Off, never public Open road.
    const corrupt = await crossJourney({
      saved: { 'mmm.mp': '1', 'mmm.mp.room': 'abcd', 'mmm.mp.at': '100' },
      query: 'room=abcd',
      duringNav: (l) => { l.setItem('mmm.mp', '1'); l.setItem('mmm.mp.room', 'INVALID'); l.setItem('mmm.mp.at', '200'); },
    });
    assert.deepEqual(corrupt.connections, [], 'corrupt room storage fails to Off, never public Open road');
    assert.equal(corrupt.choice.on, false);

    // Cleared storage during an Open road Start Here crossing fails to Off.
    const clearedOpen = await crossJourney({
      saved: { 'mmm.mp': '1', 'mmm.mp.room': '', 'mmm.mp.at': '100' },
      query: 'mode=explore',
      duringNav: (l) => { l.removeItem('mmm.mp'); l.removeItem('mmm.mp.room'); l.removeItem('mmm.mp.at'); },
    });
    assert.deepEqual(clearedOpen.connections, [], 'cleared arrival storage must not authorize public Open road');
    assert.equal(clearedOpen.choice.on, false);

    // Direct resolver checks: stored Off or private room saved before departure beats carried public On,
    // and carried private room with stored Off fails to Off unless known to be an unstarted override.
    const snapOff = { choice: { on: false, room: null }, at: '200' };
    const snapPriv = { choice: { on: true, room: 'wxyz' }, at: '200' };
    assert.deepEqual(
      startHereMod.resolveStartHereMultiplayer({ on: true, room: null }, snapOff, snapOff),
      { on: false, room: null },
      'carried public On with stored Off on arrival always gives Off',
    );
    assert.deepEqual(
      startHereMod.resolveStartHereMultiplayer({ on: true, room: null }, snapPriv, snapPriv),
      { on: true, room: 'wxyz' },
      'carried public On with stored private room never arrives on public Open road',
    );
    assert.deepEqual(
      startHereMod.resolveStartHereMultiplayer({ on: true, room: 'abcd' }, snapOff, snapOff),
      { on: false, room: null },
      'carried private room with stored Off gives Off when page override state is unknown',
    );

    // End-to-end Start Here when another tab saves Off or private room BEFORE this tab leaves.
    const beforeLeaveJourney = async ({ saved, query, beforeLeave, onMabou }) => {
      const local = makeStorage(saved), session = makeStorage();
      let pg = openPage(`https://justdrive.fakkeldy.ca/mabou?title=1&${query}`, local, session);
      try {
        const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
        pg.mountTitle(); await pg.flush();
        if (onMabou) onMabou(pg, mp);
        if (beforeLeave) beforeLeave(local);
        navigator.geolocation = { getCurrentPosition: (ok) => ok({ coords: { latitude: 45.878, longitude: -61.492, accuracy: 10 } }) };
        startHereMod.startHere({
          mode: 'explore', era: 'today', area: 'mabou', site: { brand: 'just', area: 'mabou' },
          village: [624271, 5103301], roads: [{ kind: 2, pts: [[-100, 0], [100, 0]] }], buildings: [], bounds: null,
          multiplayer: mp, place: () => true,
        });
        pg.document.getElementById('titleStartHere').click();
        await pg.flush();
        assert.equal(pg.navigations.length, 1);
        const nextUrl = new URL(pg.navigations[0], 'https://justdrive.fakkeldy.ca/').href;
        pg.close();
        pg = openPage(nextUrl, local, session);
        const arrived = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'judique', touch: false });
        pg.mountTitle();
        startHereMod.startHere({
          mode: 'explore', era: 'today', area: 'judique', site: { brand: 'just', area: 'judique' },
          village: [623244, 5078756], roads: [{ kind: 2, pts: [[-100, 0], [100, 0]] }], buildings: [], bounds: null,
          multiplayer: arrived, place: () => true,
        });
        await pg.flush();
        arrived.update(0.1, {}, true); await pg.flush(); await pg.flush();
        return { choice: arrived.choice, connections: pg.connections.map((c) => ({ area: c.area, room: c.room })), savedNow: local.getItem('mmm.mp') };
      } finally { pg.close(); }
    };

    const pubOffBeforeLeave = await beforeLeaveJourney({
      saved: { 'mmm.mp': '1', 'mmm.mp.room': '', 'mmm.mp.at': '100' },
      query: 'mode=explore',
      beforeLeave: (l) => { l.setItem('mmm.mp', '0'); l.setItem('mmm.mp.at', '200'); },
    });
    assert.deepEqual(pubOffBeforeLeave.connections, [], 'Off saved before Start Here departure beats carried public On');
    assert.equal(pubOffBeforeLeave.choice.on, false);
    assert.equal(pubOffBeforeLeave.savedNow, '0');

    const pubPrivBeforeLeave = await beforeLeaveJourney({
      saved: { 'mmm.mp': '1', 'mmm.mp.room': '', 'mmm.mp.at': '100' },
      query: 'mode=explore',
      beforeLeave: (l) => { l.setItem('mmm.mp', '1'); l.setItem('mmm.mp.room', 'wxyz'); l.setItem('mmm.mp.at', '200'); },
    });
    assert.deepEqual(pubPrivBeforeLeave.connections, [{ area: 'judique', room: 'wxyz' }], 'private room saved before Start Here departure beats carried public Open road');
    assert.deepEqual(pubPrivBeforeLeave.choice, { on: true, room: 'wxyz' });

    const savedPrivOffBeforeLeave = await beforeLeaveJourney({
      saved: { 'mmm.mp': '1', 'mmm.mp.room': 'abcd', 'mmm.mp.at': '100' },
      query: 'room=abcd',
      onMabou: (pg) => {
        const input = pg.title.querySelector('.mpJoin input');
        input.value = 'abcd'; input.dispatch('input');
        pg.title.querySelector('.mpUse').click();
      },
      beforeLeave: (l) => { l.setItem('mmm.mp', '0'); l.setItem('mmm.mp.at', '999999'); },
    });
    assert.deepEqual(savedPrivOffBeforeLeave.connections, [], 'Off saved before departure beats a private room this page already saved');
    assert.equal(savedPrivOffBeforeLeave.choice.on, false);

    const inviteOffBeforeLeave = await beforeLeaveJourney({
      saved: { 'mmm.mp': '0', 'mmm.mp.room': '', 'mmm.mp.at': '100' },
      query: 'room=abcd',
      beforeLeave: (l) => { l.setItem('mmm.mp', '0'); l.setItem('mmm.mp.at', '200'); },
    });
    assert.deepEqual(inviteOffBeforeLeave.connections, [], 'fresh Off saved before departure beats an unstarted ?room=abcd invitation');
    assert.equal(inviteOffBeforeLeave.choice.on, false);
  }

  // 7. Corrupt saved room at boot must fail to Off, never public Open road.
  {
    const local = makeStorage({ 'mmm.mp': '1', 'mmm.mp.room': 'INVALID' }), session = makeStorage();
    const pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1', local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      assert.equal(mp.choice.on, false, 'corrupt saved room boots Off');
      assert.deepEqual(mp.storedChoice, { on: false, room: null }, 'storedChoice treats corrupt room as Off');
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 0, 'corrupt saved room opens no public socket');
    } finally { pg.close(); }
  }

  // 8. Reload after BFCache Off reconciliation on ?room=abcd stays Off and does not overwrite mmm.mp='0'.
  {
    const local = makeStorage(), session = makeStorage();
    let pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1&room=abcd', local, session);
    let reloadedHref = '';
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(pg.connections.length, 1);
      pg.dispatch('pagehide', { persisted: true });
      local.setItem('mmm.mp', '0'); local.setItem('mmm.mp.at', '999999');
      pg.dispatch('pageshow', { persisted: true });
      assert.equal(mp.choice.on, false);
      reloadedHref = location.href;
      assert.equal(new URL(reloadedHref).searchParams.get('room'), null, 'BFCache Off strips stale ?room=');
      assert.equal(new URL(reloadedHref).searchParams.get('mp'), '0', 'BFCache Off sets ?mp=0');
    } finally { pg.close(); }
    pg = openPage(reloadedHref, local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(mp.choice.on, false, 'reload after BFCache Off stays Off');
      assert.equal(pg.connections.length, 0, 'reload after BFCache Off opens no socket');
      assert.equal(local.getItem('mmm.mp'), '0', 'reload Start does not overwrite saved Off');
    } finally { pg.close(); }
  }

  // 9. Off or private room saved before load() starts OR while import('./index') is pending must reconcile.
  for (const mode of ['before-load-off', 'before-load-private', 'during-import-off']) {
    const local = makeStorage({ 'mmm.mp': '1', 'mmm.mp.room': '', 'mmm.mp.at': '100' }), session = makeStorage();
    const pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1', local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.start.click();
      if (mode === 'before-load-off') {
        local.setItem('mmm.mp', '0'); local.setItem('mmm.mp.at', '200');
      } else if (mode === 'before-load-private') {
        local.setItem('mmm.mp', '1'); local.setItem('mmm.mp.room', 'efgh'); local.setItem('mmm.mp.at', '200');
      }
      mp.update(0.1, {}, true);
      if (mode === 'during-import-off') {
        local.setItem('mmm.mp', '0'); local.setItem('mmm.mp.at', '200');
      }
      await pg.flush(); await pg.flush();
      if (mode === 'before-load-private') {
        assert.equal(pg.connections.length, 1, 'private room saved before load connects to private room');
        assert.equal(pg.connections[0].room, 'efgh', 'private room saved before load never connects publicly');
        assert.equal(new URL(location.href).searchParams.get('room'), 'efgh');
      } else {
        assert.equal(pg.connections.length, 0, `${mode}: prevents public connection`);
        assert.equal(mp.choice.on, false, `${mode}: reconciles controller to Off`);
        assert.equal(mp.consented, false);
        assert.equal(new URL(location.href).searchParams.get('mp'), '0');
      }
    } finally { pg.close(); }
  }

  // 10. Reload after BFCache retention on parameter-free URLs (/mabou?title=1) keeps Off or private room,
  // including when another tab saved Open road before pagehide.
  for (const scenario of [
    { mp: '0', room: '', saveBeforeHide: false },
    { mp: '1', room: 'abcd', saveBeforeHide: false },
    { mp: '1', room: 'abcd', saveBeforeHide: true },
  ]) {
    const local = makeStorage({ 'mmm.mp': scenario.mp, 'mmm.mp.room': scenario.room, 'mmm.mp.at': '100' }), session = makeStorage();
    let pg = openPage('https://justdrive.fakkeldy.ca/mabou?title=1', local, session);
    let syncedHref = '';
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      if (scenario.mp === '1') {
        pg.start.click();
        mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
        assert.equal(pg.connections.length, 1);
        assert.equal(pg.connections[0].room, 'abcd');
      }
      if (scenario.saveBeforeHide) {
        local.setItem('mmm.mp', '1'); local.setItem('mmm.mp.room', ''); local.setItem('mmm.mp.at', '200');
      }
      pg.dispatch('pagehide', { persisted: true });
      if (!scenario.saveBeforeHide) {
        local.setItem('mmm.mp', '1'); local.setItem('mmm.mp.room', ''); local.setItem('mmm.mp.at', '200');
      }
      pg.dispatch('pageshow', { persisted: true });
      syncedHref = location.href;
      if (scenario.mp === '0') {
        assert.equal(new URL(syncedHref).searchParams.get('mp'), '0', 'retained Off synced to parameter-free URL');
      } else {
        assert.equal(new URL(syncedHref).searchParams.get('room'), 'abcd', 'retained private room synced to parameter-free URL');
      }
    } finally { pg.close(); }
    pg = openPage(syncedHref, local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'mabou', touch: false });
      pg.mountTitle(); await pg.flush();
      pg.start.click();
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      if (scenario.mp === '0') {
        assert.equal(pg.connections.length, 0, 'reload of retained Off on parameter-free URL opens no socket');
        assert.equal(mp.choice.on, false);
      } else {
        assert.equal(pg.connections.length, 1, 'reload of retained private room stays in private room');
        assert.equal(pg.connections[0].room, 'abcd', 'reload never joins public Open road');
      }
    } finally { pg.close(); }
  }
  // 11. Exhaustive Cartesian product test over both resolvers (Start Here and area crossings),
  // asserting every table row and the "public ONLY when" invariant.
  {
    const choices = [
      { on: false, room: null },
      { on: true, room: null },
      { on: true, room: 'abcd' },
      { on: true, room: 'wxyz' },
    ];
    const carriedChoices = [...choices, { on: false, room: 'abcd' }];
    const arrivedSnaps = [
      null,
      { choice: null, at: null },
      ...choices.flatMap((c) => ['1', '2'].map((at) => ({ choice: c, at }))),
    ];
    const departedSnaps = [undefined, ...arrivedSnaps];
    const sameC = (a, b) => a === b || (!!a && !!b && a.on === b.on && a.room === b.room);
    const sameS = (a, b) => !!a && !!b && sameC(a.choice, b.choice) && a.at === b.at;
    const expectedFor = (carried, arrived, departed, unstarted, isCrossing) => {
      if (!carried.on) return isCrossing ? null : carried;
      if (!arrived) {
        if (departed === null) return carried;
        return carried.room ? carried : { on: false, room: null };
      }
      if (!arrived.choice) {
        if (departed && departed.choice === null && departed.at === arrived.at) return carried;
        if (!carried.room || departed?.choice) return { on: false, room: null };
        return carried;
      }
      const saved = arrived.choice;
      const unchanged = !!departed && sameS(departed, arrived);
      if (!saved.on) {
        if (!isCrossing && unstarted && carried.room && unchanged) return carried;
        return saved;
      }
      if (carried.room && !saved.room) return carried;
      if (!carried.room && saved.room) return saved;
      if (carried.room && saved.room) return unchanged ? carried : saved;
      return carried;
    };
    let checked = 0;
    for (const carried of carriedChoices) {
      for (const departed of departedSnaps) {
        for (const arrived of arrivedSnaps) {
          const publicAllowed = carried.on && !carried.room && (
            !!(arrived?.choice?.on && !arrived.choice.room)
            || (departed === null && arrived === null)
            || (!!departed && departed.choice === null && !!arrived && arrived.choice === null && departed.at === arrived.at)
          );
          for (const unstarted of [false, true]) {
            const res = startHereMod.resolveStartHereMultiplayer(carried, arrived, departed, unstarted);
            const isPublic = !!(res && res.on && !res.room);
            assert.equal(isPublic, publicAllowed, `start-here public invariant: carried=${JSON.stringify(carried)} dep=${JSON.stringify(departed)} arr=${JSON.stringify(arrived)} unstarted=${unstarted} -> ${JSON.stringify(res)}`);
            assert.deepEqual(res, expectedFor(carried, arrived, departed, unstarted, false), `start-here table row: carried=${JSON.stringify(carried)} dep=${JSON.stringify(departed)} arr=${JSON.stringify(arrived)} unstarted=${unstarted}`);
            checked++;
          }
          const cRes = crossingsMod.resolveCrossingMultiplayer(carried, arrived?.choice ?? null, departed, arrived);
          const cPublic = !!(cRes && cRes.on && !cRes.room);
          assert.equal(cPublic, publicAllowed, `crossing public invariant: carried=${JSON.stringify(carried)} dep=${JSON.stringify(departed)} arr=${JSON.stringify(arrived)} -> ${JSON.stringify(cRes)}`);
          assert.deepEqual(cRes, expectedFor(carried, arrived, departed, false, true), `crossing table row: carried=${JSON.stringify(carried)} dep=${JSON.stringify(departed)} arr=${JSON.stringify(arrived)}`);
          checked++;
        }
      }
    }
    assert.equal(checked, 1650);
  }

  // 12. Crossing arrival with ?mp=0 and saved public On stays Off (no title card, opens no socket)
  // when resolveCrossingMultiplayer returns null.
  {
    const local = makeStorage({ 'mmm.mp': '1', 'mmm.mp.room': '', 'mmm.mp.at': '100' }), session = makeStorage();
    const pg = openPage('https://justdrive.fakkeldy.ca/porthood?driveAt=615500,5094000,0&mp=0', local, session);
    try {
      const mp = multiplayerSwitch({ params: new URLSearchParams(location.search), area: 'porthood', touch: false });
      // No title card mounted (crossing arrival starts driving immediately).
      const restored = crossingsMod.resolveCrossingMultiplayer(
        { on: false, room: null },
        mp.storedChoice,
        { choice: { on: true, room: null }, at: '100' },
        mp.storedSnapshot,
      );
      assert.equal(restored, null, 'crossing resolver returns null for carried Off');
      mp.update(0.1, {}, true); await pg.flush(); await pg.flush();
      assert.equal(mp.choice.on, false, 'crossing arrival with ?mp=0 stays Off despite saved public On');
      assert.equal(mp.consented, false, 'crossing arrival with ?mp=0 never auto-consents');
      assert.equal(pg.connections.length, 0, 'crossing arrival with ?mp=0 opens no socket');
    } finally { pg.close(); }
  }
  console.log('PASS multiplayerSwitch BFCache reconciliation and Start Here cross-area choice preservation');
}
