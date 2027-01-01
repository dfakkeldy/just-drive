// Street lighting in Port Hawkesbury, in the real game on the real land (web/src/street-lights.ts).
//   RUN=street-lights-browser.mjs VIEWS="desktop|<night query> phone|<night query>&q=low" tools/yard-shots.sh 1280 720
// It reads the drawn roads, poles and lamps, measures which junctions and streets are lit (street-lights-rules.mjs), and checks
// that no planned lamp stands in a road, a walk, a drive, a building, a sign or a wire.
//   PLAN=1 empties web/src/inferred-street-lights.json, plans the lamps again from the surveyed town and writes the file.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { open, sleep } from './cdp.mjs';
import * as rules from './street-lights-rules.mjs';
const root = resolve(import.meta.dirname, '..'), file = resolve(root, 'web/src/inferred-street-lights.json');
const ring = JSON.parse(readFileSync(resolve(root, 'web/src/port-hawkesbury-boundary.json'))).ring;
const inside = (e, n) => rules.within(ring, e, n);
const [out, ...urls] = process.argv.slice(2), planning = process.env.PLAN === '1';
const NOTE = 'A plan, not a survey: lamps added so that the streets of Port Hawkesbury are lit. Lamps that were seen are in observed-street-lamps.json and hawkesbury-*.ts. Made by tools/street-lights-browser.mjs (PLAN=1). poles: [road id, pole number, baked east, baked north, compass bearing of the arm], lamps on power poles that the land already has; "turned" of them had a lamp before and only turn to the street. posts: [east, north, bearing to the street], separate posts where no power pole can light the street. EPSG:2961 metres.';

const WORLD = `(()=>{const V=mmm.terrain.manifest.village,r=v=>+v.toFixed(2),en=(x,z)=>[r(x+V[0]),r(V[1]-z)];return JSON.stringify({low:mmm.low,
  roads:mmm.roads.roads.map(q=>({id:q.id,name:q.name,kind:q.kind,half:q.halfWidth,bridge:!!q.bridge,pts:q.pts.map(p=>en(p[0],p[1]))})),
  poles:mmm.props.poleSites.map((p,i)=>{const d=mmm.props.data.poles[i];return{i,road:d.road,n:d.n,from:[d.x,d.y],at:en(p.x,p.z),heading:d.heading,light:d.light}}),
  heads:mmm.night.map.lights.map(l=>[...en(l.x,l.z),r(l.rise),r(l.power)]),poleHeads:mmm.props.poleSites.filter(p=>p.light).length,
  posts:mmm.lightingPosts,lamps:mmm.streetLamps.flatMap(c=>c.lamps).map(l=>en(l.x,l.z))})})()`;

/** Page code: what stands in the way of a post at [east, north, bearing]. Needs the fine ground there. '' when the place is clear. */
const TESTER = `(()=>{
  const V=mmm.terrain.manifest.village,T=mmm.terrain,S=mmm.townStreets,seg=(px,pz,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((px-a[0])*dx+(pz-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(a[0]+dx*t-px,a[1]+dz*t-pz)};
  const walks=new Map(),CELL=8;
  mmm.sidewalks.group.traverse(o=>{if(!o.isMesh)return;const p=o.geometry.attributes.position.array,ix=o.geometry.index?.array,n=ix?ix.length:p.length/3;
    for(let i=0;i<n;i+=3){const t=[0,1,2].map(k=>{const v=3*(ix?ix[i+k]:i+k);return [p[v],p[v+2]]}),xs=t.map(q=>q[0]),zs=t.map(q=>q[1]);
      for(let a=Math.floor((Math.min(...xs)-1)/CELL);a<=Math.floor((Math.max(...xs)+1)/CELL);a++)for(let b=Math.floor((Math.min(...zs)-1)/CELL);b<=Math.floor((Math.max(...zs)+1)/CELL);b++){const k=a+','+b;(walks.get(k)??walks.set(k,[]).get(k)).push(t)}}});
  const inRing=(r,x,z)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i][1]>z)!==(r[j][1]>z)&&x<(r[j][0]-r[i][0])*(z-r[i][1])/(r[j][1]-r[i][1])+r[i][0])c=!c;return c};
  const gap=(r,x,z)=>inRing(r,x,z)?0:Math.min(...r.map((p,i)=>seg(x,z,p,r[(i+1)%r.length])));
  const boxed=rs=>rs.map(r=>({r,b:r.reduce((b,[x,z])=>[Math.min(b[0],x),Math.min(b[1],z),Math.max(b[2],x),Math.max(b[3],z)],[1e9,1e9,-1e9,-1e9])}));
  const lots=boxed(S.lots.map(l=>l.ring.map(([e,n])=>[e-V[0],V[1]-n]))),solids=[...(mmm.buildingSolids?.solids??[]),...S.walls];
  const wires=[...mmm.props.cells.values()].flatMap(c=>c.wires).map(w=>{const a=mmm.props.poleSites[w.a],b=w.b===undefined?{x:w.drop.x-V[0],z:V[1]-w.drop.y}:mmm.props.poleSites[w.b];return[[a.x,a.z],[b.x,b.z]]});
  const posts=[...mmm.roadSigns.placed.filter(s=>s.poleIndex===undefined).map(s=>[s.x,s.z,1.6,'sign']),...mmm.trafficSignals.mounts.map(m=>[m.pole.x,m.pole.z,3,'signal']),...mmm.props.poleSites.map(p=>[p.x,p.z,2.5,'pole']),
    ...mmm.props.sites.map(p=>[p.x,p.z,3,'mail']),...mmm.props.activeMail.map(p=>[p.x,p.z,2,'mail']),...(S.planting??[]).map(p=>[p.x,p.z,1.6,'tree'])];
  window.postBlocked=(e,n,bearing,own)=>{const x=e-V[0],z=V[1]-n,h=bearing*Math.PI/180,tip=[x+1.95*Math.sin(h),z-1.95*Math.cos(h)];
    const s=T.surfaceAt(x,z);if(!s||s.level<8)return 'no fine ground';
    if(s.roadDist<s.halfWidth+.9)return 'road';if(s.lotAsphalt||s.lotGravel)return 'lot';if(s.canopy>2.5)return 'forest';
    for(const r of mmm.roads.roads)for(let i=1;i<r.pts.length;i++)if(Math.abs(r.pts[i][0]-x)<60&&Math.abs(r.pts[i][1]-z)<60&&seg(x,z,r.pts[i-1],r.pts[i])<r.halfWidth+.9)return 'road';
    const f=S.streetFinish?.surface(x,z);if(f&&f.dist<f.half+.6)return 'curb';
    for(const t of walks.get(Math.floor(x/CELL)+','+Math.floor(z/CELL))??[])if(gap(t,x,z)<.35)return 'walk';
    for(const {r,b} of lots)if(x>b[0]-1&&x<b[2]+1&&z>b[1]-1&&z<b[3]+1&&gap(r,x,z)<.7)return 'drive';
    for(const o of solids){const dx=x-o.x,dz=z-o.z;if(Math.abs(dx)+Math.abs(dz)>80)continue;const s2=Math.sin(o.heading),c=Math.cos(o.heading),u=dx*s2-dz*c,v=dx*c+dz*s2;if(Math.abs(u)<o.half+1&&Math.abs(v)<o.halfWidth+1)return 'building'}
    for(const [a,b,d,what] of posts)if(Math.hypot(a-x,b-z)<d)return what;
    if(mmm.streetLamps.flatMap(c=>c.lamps).filter(l=>Math.hypot(l.x-x,l.z-z)<3).length>(own?1:0))return 'lamp';
    for(const [a,b] of wires)if(seg(x,z,a,b)<1.2||seg(tip[0],tip[1],a,b)<1||seg((x+tip[0])/2,(z+tip[1])/2,a,b)<1)return 'wire';
    return ''};return true})()`;

async function settle(page, limit = 120) {
  for (let i = 0; i < limit && !(await page.read(`mmm.terrain?.pending===0`)); i++) await sleep(150);
}
/** Ask the running game about each site, near enough that its fine ground is loaded. */
async function blocked(page, sites, own) {
  await page.read(TESTER);
  const result = new Array(sites.length).fill('no fine ground');
  for (let left = sites.map((_, i) => i); left.length;) {
    const [e, n] = sites[left[0]], group = left.filter(i => Math.hypot(sites[i][0] - e, sites[i][1] - n) < 90);
    await page.read(`(()=>{const V=mmm.terrain.manifest.village;mmm.vehicle.placeAt(${e}-V[0],V[1]-${n},0);return 1})()`);
    await sleep(500); await settle(page);
    for (let k = 0; k < 12; k++) {
      const got = JSON.parse(await page.read(`JSON.stringify(${JSON.stringify(group.map(i => sites[i]))}.map(s=>postBlocked(s[0],s[1],s[2],${own})))`));
      group.forEach((i, j) => { result[i] = got[j]; });
      if (!got.includes('no fine ground')) break;
      await sleep(400);
    }
    left = left.filter(i => !group.includes(i));
  }
  return result;
}
const line = a => `junctions ${a.litJunctions}/${a.junctions.length}, streets ${(a.litMetres / 1000).toFixed(1)}/${(a.metres / 1000).toFixed(1)} km lit, ${a.dark.filter(d => d.length > rules.GAP).length} dark gaps over ${rules.GAP} m, longest ${Math.max(0, ...a.dark.map(d => d.length))} m`;

async function plan(url) {
  writeFileSync(file, JSON.stringify({ note: NOTE, turned: 0, poles: [], posts: [] }));
  const page = await open(url); await settle(page, 600);
  const world = JSON.parse(await page.read(WORLD));
  writeFileSync(`${out}/town-before.json`, JSON.stringify(world));
  console.log('BEFORE, all lamps connected:', line(rules.audit(world, inside)));
  // The lamps that hang on poles now turn to their street; then the new ones.
  const row = (p, bearing) => [p.road, p.n, +p.from[0].toFixed(3), +p.from[1].toFixed(3), +bearing.toFixed(1)], turned = [];
  for (const p of world.poles) if (p.light && p.road >= 0 && inside(...p.at)) {
    const side = rules.streetBeside(world, ...p.at);
    if (!side || Math.cos((side.bearing - p.heading) * Math.PI / 180) > .8) continue;
    turned.push(row(p, side.bearing)); p.turn = side.bearing;
  }
  const poleHeads = world.poles.filter(p => p.light).map(p => rules.poleHead(p.at, p.turn ?? p.heading));
  world.heads = [...poleHeads, ...world.heads.slice(world.poleHeads)];
  const picked = rules.choosePoles(world, inside);
  console.log(`POLES ${picked.chosen.length} new, ${turned.length} turned:`, line(picked.audit));
  const sites = rules.postSites(world, picked.left), why = await blocked(page, sites, false);
  const count = {}; for (const w of why) count[w || 'clear'] = (count[w || 'clear'] ?? 0) + 1;
  console.log('POST SITES', JSON.stringify(count));
  const posts = rules.choosePosts(world, inside, picked.heads, sites.filter((_, i) => !why[i]), picked.known);
  console.log(`POSTS ${posts.posts.length}:`, line(posts.audit));
  const rows = [...turned, ...picked.chosen.map(c => row(c.pole, c.side.bearing))].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  writeFileSync(file, `{\n "note": ${JSON.stringify(NOTE)},\n "turned": ${turned.length},\n "poles": [\n${rows.map(r => '  ' + JSON.stringify(r)).join(',\n')}\n ],\n "posts": [\n${posts.posts.map(r => '  ' + JSON.stringify(r)).join(',\n')}\n ]\n}\n`);
  await page.close();
}

async function check(url) {
  const name = new URL(url).searchParams.get('name'), page = await open(url); await settle(page, 600);
  const world = JSON.parse(await page.read(WORLD)), rows = JSON.parse(readFileSync(file)), result = rules.audit(world, inside);
  writeFileSync(`${out}/town-${name}.json`, JSON.stringify(world));
  console.log(name, line(result));
  for (const j of result.junctions.filter(j => j.light < rules.LIT)) console.log('  DARK JUNCTION', j.names.join(' and '), j.at.join());
  for (const d of result.dark.filter(d => d.length > rules.GAP)) {
    if (world.low) { console.log('  DARK STREET', d.road.name, d.length + ' m'); continue; }   // the reasons are the same on both detail levels
    const count = {}; for (const w of await blocked(page, rules.postSites(world, { gaps: [d], junctions: [] }), false)) count[w || 'clear'] = (count[w || 'clear'] ?? 0) + 1;
    console.log('  DARK STREET', d.road.name, d.length + ' m', d.mid.slice(0, 2).map(v => v.toFixed(0)).join(), 'places for a post:', JSON.stringify(count));
  }
  writeFileSync(`${out}/coverage-${name}.json`, JSON.stringify({ ...result, dark: result.dark.map(d => ({ ...d, road: d.road.name })) }, null, 1));
  const poles = new Map(world.poles.map(p => [p.road + ':' + p.n, p]));
  const lost = rows.poles.filter(r => !poles.get(r[0] + ':' + r[1])?.light);
  assert.equal(lost.length, 0, `${name}: every planned pole is there and lit: ${JSON.stringify(lost.slice(0, 5))}`);
  assert.equal(world.posts.length, rows.posts.length, `${name}: every planned post stands`);
  const why = await blocked(page, rows.posts, true), bad = rows.posts.map((p, i) => [...p, why[i]]).filter(p => p[3]);
  assert.deepEqual(bad, [], `${name}: a post stands in the way`);
  assert.ok(result.litJunctions >= result.junctions.length * .97 && result.litMetres >= result.metres * .74, `${name}: coverage fell`);
  await page.close();
}
/** A Smash drive at night: a planned post and a planned pole go down with their light, and R brings both back. */
async function falls(url) {
  const page = await open(url), rows = JSON.parse(readFileSync(file)); await settle(page, 600);
  const post = rows.posts[rows.posts.length >> 1];
  for (const what of ['post', 'pole']) {
    const at = what === 'post' ? [post[0], post[1]] : JSON.parse(await page.read(`(()=>{const V=mmm.terrain.manifest.village,own=new Set(${JSON.stringify(rows.poles.map(r => r[0] + ':' + r[1]))});
      const p=mmm.props.poleSites.map((p,i)=>({p,d:mmm.props.data.poles[i]})).filter(q=>own.has(q.d.road+':'+q.d.n)).map(q=>q.p).sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))[20];return JSON.stringify([p.x+V[0],V[1]-p.z])})()`));
    await page.read(`(()=>{const V=mmm.terrain.manifest.village;mmm.vehicle.placeAt(${at[0]}-V[0]+40,V[1]-${at[1]},0);return 1})()`); await sleep(900); await settle(page); await sleep(900);
    const state = `(()=>{const V=mmm.terrain.manifest.village,x=${at[0]}-V[0],z=V[1]-${at[1]},n=mmm.night,l=n.map.lights.findIndex(l=>Math.hypot(l.foot.x-x,l.foot.z-z)<.06),L=n.map.lights[l];
      return{down:!!n.lamps[l].down,light:+n.map.at(L.x,L.z).toFixed(3),glows:mmm.scene.getObjectByName('night lamp glow').geometry.drawRange.count,placed:n.lamps.filter(q=>q.glowY!==null).length,gl:mmm.renderer.getContext().getError()}})()`;
    const before = await page.read(state);
    await page.read(`(()=>{const V=mmm.terrain.manifest.village,v=mmm.vehicle;v.placeAt(${at[0]}-V[0],V[1]-${at[1]}+9,0);v.speed=22;v.vx=0;v.vz=-22;for(let i=0;i<120;i++)mmm.driveVehicle(1/120,{throttle:0,steer:0,handbrake:false});v.crashDrive.draw(true);return 1})()`);
    await sleep(1200);
    const hit = await page.read(state);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyR', key: 'r' }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyR', key: 'r' }); await sleep(900);
    const after = await page.read(state);
    console.log('SMASH', what, JSON.stringify({ before, hit, after }));
    assert.ok(!before.down && before.light > 1 && hit.down && hit.light < before.light * .5 && hit.glows < hit.placed && !after.down && after.light === before.light && after.glows === after.placed && !after.gl, `${what}: light and post fall and stand together`);
  }
  await page.close();
}
if (planning) await plan(urls[0]); else for (const url of urls) await (new URL(url).searchParams.get('crash') === '1' ? falls : check)(url);
console.log('PASS street lights');
