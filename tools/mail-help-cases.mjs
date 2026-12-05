// Bundled by mail-help-check.mjs; no browser, DOM, land data or GPU required.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { Mail } from '../web/src/mail.ts';
import { Props } from '../web/src/props.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { planMail, advanceMail, SIDE_MIN, SIDE_DOWN_LIMIT, SIDE_UP_LIMIT, FORWARD_MIN_LIMIT, FORWARD_BACK_LIMIT, FORWARD_RATE_LIMIT, LIFT_DOWN_LIMIT, LIFT_UP_LIMIT } from '../web/src/mail-flight.ts';
const legacy = process.env.MAIL_LEGACY === '1';
const terrain = { heightAt: () => 0, surfaceAt: () => ({ level: 8, roadDist: 20, halfWidth: 3 }) };
const box = { x: 4, y: 0, heading: 0, style: 0, tilt: 0, group: null, parcelBox: false };
const props = new Props({ crs:'EPSG:2961', mailboxes: [box], communityBoxes: [], poles: [] }, [0,0], terrain);
const mail = new Mail(terrain, props, [], [0,0], true);
const eye = new THREE.Object3D();
const v = { x:0,z:0,y:0,heading:0,vx:0,vz:0,speed:0,car:{ driverEye:eye },spec:CAR_SPEC };
let condition = 'ready';
mail.service = { condition: () => condition, deliver: () => true, ground() {} };
function pose(z, speed, heading = 0) {
  v.z=z; v.heading=heading; v.vx=Math.sin(heading)*speed; v.vz=-Math.cos(heading)*speed; v.speed=speed;
  eye.position.set(v.x + Math.cos(heading)*.43 + Math.sin(heading)*.08, 1.36,
    z + Math.sin(heading)*.43 - Math.cos(heading)*.08); eye.updateMatrixWorld();
}
function reset(help, offset=4, kind=0) {
  mail.reset(); mail.throwHelp=help; mail.thrown=kind;
  props.mail[0].x=offset; props.mail[0].z=0; props.mail[0].served=false; props.mail[0].motion.down=false;
  props.downCount=0; condition='ready'; v.x=0;
}
function finish(z,speed,dt=1/60) {
  for(let k=0;k<360 && mail.delivered===0 && mail.lawn+mail.ditch===0;k++) {
    z-=speed*dt; pose(z,speed); mail.update(dt,v,false);
  }
  return mail.delivered>0;
}
// Frozen 2ae94cc trace: raw IEEE-754 bytes, all piece fields and rotation, all 13 throws.
const hash=createHash('sha256');
for(let kind=0;kind<13;kind++) {
  reset(false,100,kind); condition='none'; pose(12,kind*1.7,.137*kind);
  for(let k=0;k<100;k++) {
    mail.update(k%3===0 ? 1/120 : 1/60,v,k===0);
    const p=mail.pieces[0];
    const values=new Float64Array([p.x,p.y,p.z,p.vx,p.vy,p.vz,p.age,p.spin,p.originX,p.originZ,
      p.rotation.x,p.rotation.y,p.rotation.z,p.resting.x,p.resting.y,p.resting.z,p.resting.w,
      mail.thrown,mail.delivered,mail.lawn,mail.ditch]);
    hash.update(Buffer.from(values.buffer)); hash.update(p.state);
  }
}
const golden=hash.digest('hex');
if(legacy){console.log('PASS legacy raw throw digest '+golden);process.exit(0);}

assert.equal(golden, '823220148e7a1eacd233c05e5c742ca3aa3d6839bdfc1e05d5b0a8f9f891a5ea', 'help-off launch and miss flight retain frozen main bytes');
// Stage 2 deliberately replaces radius/ground deliveries. Exercise the real opening instead.
const headingDegrees = h => h * 180 / Math.PI + 270;
function fixture(heading=0, slope=0, offset=4, kind=0, style=0) {
  const ground = { heightAt: x => slope*x, surfaceAt: terrain.surfaceAt };
  const rx=Math.cos(heading),rz=Math.sin(heading);
  const p=new Props({crs:'EPSG:2961',mailboxes:[{...box,x:rx*offset,y:-rz*offset,heading:headingDegrees(heading),style}],communityBoxes:[],poles:[]},[0,0],ground);
  const m=new Mail(ground,p,[],[0,0],true);m.thrown=kind;
  let state='ready';
  m.service={condition:()=>state,deliver:()=>true,ground(){}};
  const e=new THREE.Object3D();
  const car={x:0,z:0,heading,vx:0,vz:0,speed:0,car:{driverEye:e},spec:CAR_SPEC};
  function place(ahead,speed){
    car.x=-Math.sin(heading)*ahead;car.z=Math.cos(heading)*ahead;
    car.vx=Math.sin(heading)*speed;car.vz=-Math.cos(heading)*speed;car.speed=speed;
    e.position.set(car.x+rx*.43+Math.sin(heading)*.08,ground.heightAt(car.x,car.z)+1.36,car.z+rz*.43-Math.cos(heading)*.08);e.updateMatrixWorld();
  }
  return {p,m,car,place,setState:s=>state=s};
}
function findCue(f,speed) {
  for(let ahead=30;ahead>=0;ahead-=.1){f.place(ahead,speed);f.m.prepareThrow(f.car,MAIL_KIND(f.m));if(f.m.cue)return ahead;}
  return null;
}
const cycle=[0,1,0,2,1,0,2,0,3,1,2,0,1];
const MAIL_KIND=m=>cycle[m.thrown%cycle.length];
let laneCases=0;
// Every ordinary cycle entry must be reachable from the real lane-centre setbacks.
for(const offset of [2.5,2.9,3.1,3.4,4,5])for(const style of ([2.9,3.1,3.4].includes(offset)?[0,1,2,3,4,5]:[0]))for(const speed of [20/3.6,40/3.6,60/3.6])for(let sequence=0;sequence<cycle.length;sequence++){
  if(cycle[sequence]===3)continue;
  const f=fixture(0,0,offset,sequence,style),ahead=findCue(f,speed);
  assert.notEqual(ahead,null,'lane-centre opening is reachable '+JSON.stringify({offset,style,speed,sequence}));
  f.place(ahead,speed);f.m.update(1/120,f.car,true);
  for(let n=0;n<480&&f.m.pieces[0].state==='flying';n++)f.m.update(1/120,f.car,false);
  assert.equal(f.m.delivered,1,'real flight delivers at each lane-centre setback');laneCases++;
}
assert.equal(laneCases,756,'retain all ordinary kinds, real setbacks, six styles and three speeds');
const downFixture=fixture(0,0,2.9);
downFixture.p.knockMailbox(0,0,0,true);downFixture.p.mail[0].motion.angle=Math.PI*.49;downFixture.setState('preExisting');
const downAhead=findCue(downFixture,20/3.6);
assert.notEqual(downAhead,null,'a pre-existing down box has a ground-drop cue');
downFixture.place(downAhead,20/3.6);downFixture.m.update(1/120,downFixture.car,true);
for(let n=0;n<480&&downFixture.m.pieces[0].state==='flying';n++)downFixture.m.update(1/120,downFixture.car,false);
assert.equal(downFixture.m.delivered,1,'a physical ground drop serves the pre-existing down box');
assert.equal(downFixture.m.lawn+downFixture.m.ditch,0,'authorised ground drop is not a missed throw');
let cases=0,bends=0;
for(const speed of [20/3.6,40/3.6,60/3.6])for(const heading of [0,.4,Math.PI/2,2])for(const slope of [0,.1,-.1]) {
  const f=fixture(heading,slope),ahead=findCue(f,speed);
  if(ahead===null){assert.notEqual(slope,0,'flat ordinary moving throw has an opening cue '+JSON.stringify({speed,heading}));continue;}
  f.place(ahead,speed);
  const on=f.m.prepareThrow(f.car,0);f.m.throwHelp=false;const off=f.m.prepareThrow(f.car,0);
  if(on.vx!==off.vx||on.vz!==off.vz)bends++;
  const rx = Math.cos(heading), rz = Math.sin(heading), fx = Math.sin(heading), fz = -Math.cos(heading);
  const offSide = off.vx * rx + off.vz * rz, onSide = on.vx * rx + on.vz * rz;
  const offFwd = off.vx * fx + off.vz * fz, onFwd = on.vx * fx + on.vz * fz;
  const sMin = Math.min(offSide, Math.max(SIDE_MIN, offSide - SIDE_DOWN_LIMIT)), sMax = Math.max(offSide, offSide + SIDE_UP_LIMIT);
  const fUp = Math.max(FORWARD_MIN_LIMIT, Math.abs(offFwd) * FORWARD_RATE_LIMIT);
  const fDown = Math.max(FORWARD_BACK_LIMIT, Math.abs(offFwd) * FORWARD_RATE_LIMIT);
  assert.ok(onSide >= sMin - 1e-12 && onSide <= sMax + 1e-12, 'bounded side correction');
  assert.ok(onFwd >= offFwd - fDown - 1e-12 && onFwd <= offFwd + fUp + 1e-12, 'bounded forward correction');
  assert.ok(on.vy >= off.vy - LIFT_DOWN_LIMIT - 1e-12 && on.vy <= off.vy + LIFT_UP_LIMIT + 1e-12, 'bounded lift correction');
  for(const state of ['none','stuffed','preExisting']){
    f.setState(state);f.m.throwHelp=true;
    assert.deepEqual(f.m.prepareThrow(f.car,0),off,state+' never attracts help');assert.equal(f.m.cue,false);
  }
  f.setState('ready');f.p.mail[0].motion.down=true;f.m.throwHelp=true;
  assert.deepEqual(f.m.prepareThrow(f.car,0),off,'fallen box never attracts help');
  let reference;
  for(const hz of [30,60,120,144]){
    const g=fixture(heading,slope);g.place(ahead,speed);g.m.update(1/hz,g.car,false);assert.equal(g.m.cue,true);
    g.m.update(1/hz,g.car,true);
    for(let frame=1;frame<hz*4&&g.m.pieces[0].state==='flying';frame++){g.place(ahead-frame*speed/hz,speed);g.m.update(1/hz,g.car,false);}
    assert.equal(g.m.delivered,1,'cue delivers through opening at '+hz+' Hz');
    const piece=g.m.pieces[0],actual=[piece.x,piece.y,piece.z,piece.vx,piece.vy,piece.vz,piece.age];
    if(reference)assert.deepEqual(actual,reference,'same fixed flight across frame rates');else reference=actual;
    cases++;
  }
}
assert.ok(bends>0,'help must actually adjust some opening throws');
assert.equal(cases,144,'all rotated/sloped combinations retain their opening cue at every frame rate');
// An elevated flyer needs more than a second even at the lowest assisted lift.
{
  const p=new Props({crs:'EPSG:2961',mailboxes:[{...box,x:1.84,heading:270}],communityBoxes:[],poles:[]},[0,0],terrain);
  const hit=(a,b,landed)=>p.mailHit(a.x,a.y,a.z,b.x,b.y,b.z,landed);
  const plan=planMail({x:0,y:6,z:0,vx:3,vy:2.5,vz:0},1,0,p.mailAim(0),terrain.heightAt,hit,()=>true,0);
  assert.equal(plan.hit,true,'elevated flyer must preview contact after one second');
  let flight=plan.flight,ticks=0,contact;
  do{contact=advanceMail(flight,1,1/60,terrain.heightAt,hit);flight=contact.flight;ticks++;}while(contact.hit<0&&!contact.landed&&ticks<120);
  assert.equal(contact.hit,0);assert.ok(ticks>63,'late-contact witness must be later than 1.05 s');
}
// First contact must agree between prediction and live flight at every frame rate.
for(const hz of [30,60,120,144])for(const first of ['ready','none','stuffed','down']){
  const f=fixture(0,0,4.8);f.place(0,0);
  const pair=new Props({crs:'EPSG:2961',mailboxes:[{...box,x:4.8,heading:270},{...box,x:4.8,heading:270}],communityBoxes:[],poles:[]},[0,0],terrain);
  if(first==='down')pair.knockMailbox(0,0,0);
  const m=new Mail(terrain,pair,[],[0,0],true);
  m.service={condition:i=>i===0?(first==='down'?'ready':first):'ready',deliver:()=>true,ground(){}};
  m.update(1/hz,f.car,false);
  const expected=first==='ready'||first==='down';
  assert.equal(m.cue,expected,'ordered preview '+first+' '+hz);
  m.update(1/hz,f.car,true);
  for(let n=0;n<hz*4&&m.pieces[0].state==='flying';n++)m.update(1/hz,f.car,false);
  assert.equal(m.delivered,expected?1:0,'ordered live flight '+first+' '+hz);
  if(!expected)assert.equal(m.pieces[0].rejected,true,'non-due/stuffed first opening rejects live mail');
}
// Coincident openings isolate stable contact order from aim precision. The first is not due.
{
  const f=fixture(),ahead=findCue(f,40/3.6);f.place(ahead,40/3.6);
  const start=f.m.prepareThrow(f.car,0);
  const pair=new Props({crs:'EPSG:2961',mailboxes:[{...box,heading:270},{...box,heading:270}],communityBoxes:[],poles:[]},[0,0],terrain);
  const plan=planMail(start,0,0,pair.mailAim(1),terrain.heightAt,
    (a,b,landed)=>pair.mailHit(a.x,a.y,a.z,b.x,b.y,b.z,landed),i=>i===1,1);
  assert.equal(plan.hit,false,'preview must not skip an earlier non-due opening');
}
// Stopped beside box (typical right offsets 1.5..4.5 m, ahead -1.0..+1.5 m): throw help lands >=95%, off stays a skill throw.
{
  let total = 0, onHits = 0, offHits = 0;
  for (const offset of [1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5]) for (const ahead of [-1.0, -0.5, 0, 0.5, 1.0, 1.5]) for (const seq of [0, 1, 2, 3, 5]) {
    const f = fixture(0, 0, offset, seq, 0);
    f.place(ahead, 0); f.m.update(1 / 60, f.car, false);
    const cue = f.m.cue;
    f.m.update(1 / 60, f.car, true);
    for (let n = 0; n < 240 && f.m.pieces[0].state === 'flying'; n++) f.m.update(1 / 60, f.car, false);
    assert.equal(f.m.delivered > 0, cue, 'stopped cue matches delivery');
    if (f.m.delivered > 0) onHits++;
    const g = fixture(0, 0, offset, seq, 0); g.m.throwHelp = false;
    g.place(ahead, 0); g.m.update(1 / 60, g.car, true);
    for (let n = 0; n < 240 && g.m.pieces[0].state === 'flying'; n++) g.m.update(1 / 60, g.car, false);
    if (g.m.delivered > 0) offHits++;
    total++;
  }
  assert.ok(onHits / total >= 0.95, `stopped help-on hit rate ${onHits}/${total} must be >= 95%`);
  assert.ok(offHits / total < 0.05, `stopped help-off hit rate ${offHits}/${total} must stay a skill throw`);
}
// Early get-ready cue and continuous human touch reaction window (300-500 ms) at 5, 10 and 20 km/h.
for (const [kmh, offset, seq, style] of [[5, 3.1, 0, 0], [10, 3.1, 0, 0], [20, 3.1, 0, 0], [10, 1.5, 4, 7], [10, 1.5, 9, 7]]) {
  const speed = kmh / 3.6, dt = 1 / 60;
  const f = fixture(0, 0, offset, seq, style);
  let firstReady = null, firstCue = null, lastCue = null, gaps = 0, prevCue = false, sawCue = false;
  for (let ahead = 25; ahead >= -4; ahead -= speed * dt) {
    f.place(ahead, speed); f.m.update(dt, f.car, false);
    if (f.m.cueReady && firstReady === null) firstReady = ahead;
    if (f.m.cue) {
      if (firstCue === null) firstCue = ahead;
      if (sawCue && !prevCue) gaps++;
      sawCue = true; lastCue = ahead;
    }
    prevCue = f.m.cue;
  }
  const tag = `${kmh} km/h off=${offset} style=${style} seq=${seq}`;
  assert.notEqual(firstReady, null, tag + ' shows early get-ready cue');
  assert.notEqual(firstCue, null, tag + ' shows throw-now cue');
  assert.ok(firstReady > firstCue, tag + ' get-ready appears before throw-now');
  assert.equal(gaps, 0, tag + ' throw-now window must be continuous with zero flicker gaps');
  assert.ok((firstCue - lastCue) / speed >= 0.6, tag + ' continuous hit window allows >=0.6 s human touch reaction');
  for (const rt of [0, 0.3, 0.5]) {
    const g = fixture(0, 0, offset, seq, style);
    g.place(firstCue - speed * rt, speed); g.m.update(dt, g.car, true);
    for (let n = 1; n < 240 && g.m.pieces[0].state === 'flying'; n++) {
      g.place(firstCue - speed * (rt + n * dt), speed); g.m.update(dt, g.car, false);
    }
    assert.equal(g.m.delivered, 1, tag + ' delivers at reaction time ' + (rt * 1000) + ' ms');
  }
}
// Angled approaches (+45 deg and -45 deg from square) at 20 km/h across 2.5 m and 3.1 m setbacks keep a continuous >=0.5 s window and land at 500 ms RT.
for (const boxHeading of [225, 315]) for (const offset of [2.5, 3.1]) {
  const speed = 20 / 3.6, dt = 1 / 60;
  const p = new Props({ crs: 'EPSG:2961', mailboxes: [{ ...box, x: offset, y: 0, heading: boxHeading, style: 0 }], communityBoxes: [], poles: [] }, [0, 0], terrain);
  const m = new Mail(terrain, p, [], [0, 0], true); m.thrown = 1;
  m.service = { condition: () => 'ready', deliver: () => true, ground() {} };
  const e = new THREE.Object3D();
  const c = { x: 0, z: 0, heading: 0, vx: 0, vz: 0, speed: 0, car: { driverEye: e }, spec: CAR_SPEC };
  let firstCue = null, lastCue = null, gaps = 0, prevCue = false, sawCue = false;
  for (let ahead = 22; ahead >= -4; ahead -= speed * dt) {
    c.z = ahead; c.vz = -speed; c.speed = speed;
    e.position.set(0.43, 1.36, ahead - 0.08); e.updateMatrixWorld();
    m.update(dt, c, false);
    if (m.cue) { if (firstCue === null) firstCue = ahead; if (sawCue && !prevCue) gaps++; sawCue = true; lastCue = ahead; }
    prevCue = m.cue;
  }
  assert.notEqual(firstCue, null, `angled box heading ${boxHeading} off=${offset} shows throw-now cue`);
  assert.equal(gaps, 0, `angled box heading ${boxHeading} off=${offset} has zero cue flicker gaps`);
  assert.ok((firstCue - lastCue) / speed >= 0.5, `angled box heading ${boxHeading} off=${offset} window >= 0.5 s`);
  const gProps = new Props({ crs: 'EPSG:2961', mailboxes: [{ ...box, x: offset, y: 0, heading: boxHeading, style: 0 }], communityBoxes: [], poles: [] }, [0, 0], terrain);
  const gm = new Mail(terrain, gProps, [], [0, 0], true); gm.thrown = 1;
  gm.service = { condition: () => 'ready', deliver: () => true, ground() {} };
  c.z = firstCue - speed * 0.5; c.vz = -speed; c.speed = speed;
  e.position.set(0.43, 1.36, c.z - 0.08); e.updateMatrixWorld();
  gm.update(dt, c, true);
  for (let n = 1; n < 240 && gm.pieces[0].state === 'flying'; n++) {
    c.z = firstCue - speed * (0.5 + n * dt); e.position.set(0.43, 1.36, c.z - 0.08); e.updateMatrixWorld();
    gm.update(dt, c, false);
  }
  assert.equal(gm.delivered, 1, `angled box heading ${boxHeading} off=${offset} delivers at 500 ms reaction time`);
}
// Dented/tilted box uses full 3D opening plane and allows arcs that curve outside before crossing inward.
{
  const p = new Props({ crs: 'EPSG:2961', mailboxes: [{ ...box, x: 3.1, y: 0, heading: 270, style: 0 }], communityBoxes: [], poles: [] }, [0, 0], terrain);
  p.mail[0].motion.damage = 2; p.mail[0].motion.angle = 0.30; p.mail[0].motion.dx = 1; p.mail[0].motion.dz = 0;
  const aim = p.mailAim(0, false);
  const start = { x: aim.x + 0.01, y: aim.y + 0.04, z: aim.z, vx: 7, vy: 0, vz: 0 };
  const hit = (a, b, landed) => p.mailHit(a.x, a.y, a.z, b.x, b.y, b.z, landed);
  const raw = advanceMail(start, 0, 1 / 60, terrain.heightAt, hit);
  assert.equal(raw.hit, 0, 'dented box fixture enters real opening on first tick');
  const plan = planMail(start, 0, 0, aim, terrain.heightAt, hit, () => true, 0);
  assert.equal(plan.hit, true, 'planMail preserves valid hit on tilted/dented opening plane');
  // 20 km/h flyer 2.87 m before a dented 315-deg box curves into the front half-space then crosses inward.
  const p2 = new Props({ crs: 'EPSG:2961', mailboxes: [{ ...box, x: 3.1, y: 0, heading: 315, style: 0 }], communityBoxes: [], poles: [] }, [0, 0], terrain);
  p2.mail[0].motion.damage = 2; p2.mail[0].motion.angle = 0.30; p2.mail[0].motion.dx = 1; p2.mail[0].motion.dz = 0;
  const m2 = new Mail(terrain, p2, [], [0, 0], true); m2.thrown = 1;
  m2.service = { condition: () => 'ready', deliver: () => true, ground() {} };
  const e2 = new THREE.Object3D(); e2.position.set(0.43, 1.36, 2.87 - 0.08); e2.updateMatrixWorld();
  const c2 = { x: 0, z: 2.87, heading: 0, vx: 0, vz: -20 / 3.6, speed: 20 / 3.6, car: { driverEye: e2 }, spec: CAR_SPEC };
  m2.update(1 / 60, c2, false);
  assert.equal(m2.cue, true, 'dented 315-deg box at 20 km/h retains throw-now cue');
  m2.update(1 / 60, c2, true);
  for (let n = 1; n < 240 && m2.pieces[0].state === 'flying'; n++) m2.update(1 / 60, c2, false);
  assert.equal(m2.delivered, 1, 'dented 315-deg box delivers cleanly');
  // Unmodified launch is checked before close-launch retraction (40 km/h close 225-deg box where eyeRight - 0.48 < 0.2).
  const p3 = new Props({ crs: 'EPSG:2961', mailboxes: [{ ...box, x: 1.25, y: 0, heading: 225, style: 7 }], communityBoxes: [], poles: [] }, [0, 0], terrain);
  const m3 = new Mail(terrain, p3, [], [0, 0], true); m3.thrown = 1;
  m3.service = { condition: () => 'ready', deliver: () => true, ground() {} };
  const e3 = new THREE.Object3D(); e3.position.set(0.43, 1.36, 0.24 - 0.08); e3.updateMatrixWorld();
  const c3 = { x: 0, z: 0.24, heading: 0, vx: 0, vz: -40 / 3.6, speed: 40 / 3.6, car: { driverEye: e3 }, spec: CAR_SPEC };
  m3.update(1 / 60, c3, false);
  assert.equal(m3.cue, true, 'close-launch retraction never hides a valid unmodified-launch hit');
  m3.update(1 / 60, c3, true);
  for (let n = 1; n < 240 && m3.pieces[0].state === 'flying'; n++) m3.update(1 / 60, c3, false);
  assert.equal(m3.delivered, 1, 'unmodified close-launch hit delivers cleanly');
}
// A box facing directly away must never show a false get-ready or throw-now cue.
{
  const speed = 10 / 3.6, dt = 1 / 60;
  const p = new Props({ crs: 'EPSG:2961', mailboxes: [{ ...box, x: 3.1, y: 0, heading: 90, style: 0 }], communityBoxes: [], poles: [] }, [0, 0], terrain);
  const m = new Mail(terrain, p, [], [0, 0], true);
  m.service = { condition: () => 'ready', deliver: () => true, ground() {} };
  const e = new THREE.Object3D();
  const c = { x: 0, z: 0, heading: 0, vx: 0, vz: 0, speed: 0, car: { driverEye: e }, spec: CAR_SPEC };
  for (let ahead = 20; ahead >= -4; ahead -= speed * dt) {
    c.z = ahead; c.vz = -speed; c.speed = speed;
    e.position.set(0.43, 1.36, ahead - 0.08); e.updateMatrixWorld();
    m.update(dt, c, false);
    assert.equal(m.cue, false, 'away-facing box never shows throw-now');
    assert.equal(m.cueReady, false, 'away-facing box never shows get-ready');
  }
}
// A closer due box facing away must not hide a second reachable due box behind/beside it.
{
  const p = new Props({
    crs: 'EPSG:2961',
    mailboxes: [
      { ...box, x: 3.1, y: 0, heading: 90 },   // closer box facing away (+x)
      { ...box, x: 3.1, y: 1.0, heading: 270 }, // second due box facing road (-x)
    ],
    communityBoxes: [], poles: [],
  }, [0, 0], terrain);
  const m = new Mail(terrain, p, [], [0, 0], true);
  m.service = { condition: () => 'ready', deliver: () => true, ground() {} };
  const e = new THREE.Object3D(); e.position.set(0.43, 1.36, -0.08); e.updateMatrixWorld();
  const c = { x: 0, z: 0, heading: 0, vx: 0, vz: 0, speed: 0, car: { driverEye: e }, spec: CAR_SPEC };
  m.update(1 / 60, c, false);
  assert.equal(m.cue, true, 'reachable second due box still gets gold cue');
  assert.equal(m.cueIndex, 1, 'gold cue selects the reachable second box');
  m.update(1 / 60, c, true);
  for (let n = 0; n < 240 && m.pieces[0].state === 'flying'; n++) m.update(1 / 60, c, false);
  assert.equal(m.delivered, 1, 'fallback candidate delivers cleanly');
}
// Community site attracts cue and delivers when stopped beside it.
{
  const p = new Props({ crs: 'EPSG:2961', mailboxes: [], communityBoxes: [{ x: 3.5, y: 0, heading: 0, modules: 2 }], poles: [] }, [0, 0], terrain);
  const m = new Mail(terrain, p, [], [0, 0], true);
  m.service = { condition: () => 'ready', deliver: () => true, ground() {} };
  const e = new THREE.Object3D(); e.position.set(0.43, 1.36, -0.08); e.updateMatrixWorld();
  const c = { x: 0, z: 0, heading: 0, vx: 0, vz: 0, speed: 0, car: { driverEye: e }, spec: CAR_SPEC };
  m.update(1 / 60, c, false);
  assert.equal(m.cue, true, 'community site lights throw-now cue');
  m.update(1 / 60, c, true);
  for (let n = 0; n < 240 && m.pieces[0].state === 'flying'; n++) m.update(1 / 60, c, false);
  assert.equal(m.delivered, 1, 'community site delivers with throw help');
}
// Oversize parcel: no false get-ready at 5-20 km/h, no cue inside 12 m, knocks box down inside 12 m, legal delivery from >=12 m.
{
  for (const kmh of [5, 10, 20]) {
    const ov = fixture(0, 0, 3.1, 8, 0), sp = kmh / 3.6;
    for (let ahead = 20; ahead >= 0; ahead -= 0.5) {
      ov.place(ahead, sp); ov.m.update(1 / 60, ov.car, false);
      assert.equal(ov.m.cueReady, false, `oversize parcel must not show get-ready at ${kmh} km/h (${ahead} m)`);
      if (Math.hypot(3.1, ahead) < 12) assert.equal(ov.m.cue, false, `oversize parcel has no cue inside 12 m (${ahead} m)`);
    }
  }
  for (const help of [false, true]) {
    const knock = fixture(0, 0, 3.8, 8, 0); knock.place(0.15, 0);
    knock.m.throwHelp = help; knock.m.update(1 / 60, knock.car, true);
    for (let n = 0; n < 240 && knock.m.pieces[0].state === 'flying'; n++) knock.m.update(1 / 60, knock.car, false);
    assert.equal(knock.m.delivered, 0, `oversize parcel inside 12 m cannot deliver (help=${help})`);
    assert.equal(knock.p.downCount, 1, `oversize parcel inside 12 m knocks box down (help=${help})`);
  }
  const far = fixture(0, 0, 3.1, 8, 0), fast = 60 / 3.6;
  let farCue = null;
  for (let ahead = 20; ahead >= 11.7; ahead -= 0.1) {
    far.place(ahead, fast); far.m.update(1 / 60, far.car, false);
    if (far.m.cue) { farCue = ahead; break; }
  }
  assert.notEqual(farCue, null, 'oversize parcel can still cue legally from >=12 m at speed');
  far.place(farCue, fast); far.m.update(1 / 60, far.car, true);
  for (let n = 1; n < 240 && far.m.pieces[0].state === 'flying'; n++) {
    far.place(farCue - fast * n / 60, fast); far.m.update(1 / 60, far.car, false);
  }
  assert.equal(far.m.delivered, 1, 'legal oversize parcel from >=12 m delivers without knockdown');
  assert.equal(far.p.downCount, 0, 'legal oversize delivery keeps box upright');
  const left = fixture(0, 0, -3.1, 0, 0); left.place(0, 0); left.m.update(1 / 60, left.car, false);
  assert.equal(left.m.cue, false, 'left-side box has no throw-now cue');
  assert.equal(left.m.cueReady, false, 'left-side box has no get-ready cue');
}
console.log('PASS raw-launch digest, '+laneCases+' lane-centre flights, '+cases+' rotated/sloped opening cues at four frame rates, bounded help, stopped/rolling touch windows, early get-ready cue, community box, due-only selection and ordered acceptance');
