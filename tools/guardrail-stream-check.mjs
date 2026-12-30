import assert from 'node:assert/strict';
import {Vector3} from '../web/node_modules/three/build/three.module.js';
import {Guardrails} from '../web/src/guardrails.ts';
import {Roads} from '../web/src/roads.ts';
const road={id:1,name:'stream fixture',kind:3,halfWidth:3,bridge:false,pts:[[-700,0],[700,0]]};
const h=(x,z)=>100-Math.max(0,z-4)*.8;
let queries=0,maxQueries=0;
const terrain={dataRevision:1,cartRoads:false,low:false,exag:1,seaLevel:0,surfaceAt:(x,z)=>{queries++;return {ground:h(x,z),level:8};},heightAt:(x,z)=>{queries++;return h(x,z);}};
const rails=new Guardrails({roads:[road],nearest:()=>null},terrain),camera=new Vector3(0,0,0);
function drain(){let frames=0,total=0;do{queries=0;rails.update(camera);maxQueries=Math.max(maxQueries,queries);assert.ok(queries<=1536,`real terrain-query work bounded: ${queries}`);assert.ok(rails.audit.planned<=1,'at most one chunk per frame, including tile changes');total+=rails.audit.planned;assert.ok(rails.audit.queries<=(rails.audit.planned?1536:572),'advancement stops within one station of 512 queries; completion includes one bounded mesh');assert.ok(rails.audit.samples<=48,'at most 48 station steps per update');assert.ok(++frames<2000,'pending work drains');}while(rails.audit.pending);return {frames,total};}
const initial=drain();assert.ok(initial.total>8,'fixture covers many near chunks');
const retained=rails.chunks.map(c=>[c,c.solids.length]);
terrain.dataRevision++;rails.update(camera);
assert.equal(rails.audit.planned,0,'revision starts a yielded re-plan');
for(const [chunk,length]of retained)assert.equal(chunk.solids.length,length,'live colliders survive while replacement is pending');
const load=drain();assert.equal(load.total,initial.total,'revision does not lose pending chunks');
terrain.dataRevision++;const unload=drain();assert.equal(unload.total,initial.total);
rails.update(camera);assert.equal(rails.audit.planned,0,'stable view has zero planning work');
terrain.low=true;drain();
assert.ok(rails.chunks.some(c=>c.mesh?.visible&&c.low===true&&c.mesh.material.customProgramCacheKey().includes('low')),'switch to LOW rebuilds material and geometry');
terrain.low=false;drain();assert.ok(rails.chunks.filter(c=>c.mesh?.visible).every(c=>c.low===false&&!c.mesh.material.customProgramCacheKey().includes('low')),'full material restored');
const historic=new Guardrails({roads:[road],nearest:()=>null}, {...terrain,cartRoads:true});for(let i=0;i<2000;i++){historic.update(camera);if(!historic.audit.pending)break;}assert.equal(historic.group.children.length,0,'1884 builds zero rails');
assert.equal(new Roads({roads:[road]},[0,0],{...terrain,cartRoads:true}).guardrails,null,'1884 has no physics hook');
// A near survey can be empty while the first land tiles are loading.
// A larger backlog must not hide it again once the ground arrives.
for (const low of [false,true]) {
  const field = {...terrain,low,dataRevision:1};
  let ready = false;
  field.heightAt = () => ready ? 100 : null;
  field.surfaceAt = () => ready ? {ground:100,level:8} : null;
  const segment = (id,z,observed=false) => ({id,name:'strip '+id,kind:2,halfWidth:3,bridge:false,
    pts:[[-34,z],[34,z]],guardrailRuns:observed ? [{start:2,end:65,side:1}] : []});
  const close = segment(40,55,true), older = segment(41,4), later = segment(42,85,true);
  const distant = segment(43,206,true), backlog = segment(44,220);
  const net = new Guardrails({roads:[older,distant,later,close,backlog],nearest:()=>null},field);
  const first = net.chunks.find(c=>c.road===close), second = net.chunks.find(c=>c.road===later);
  const unseen = net.chunks.find(c=>c.road===older);
  const far = net.chunks.find(c=>c.road===distant);
  const next = () => {
    for(let i=0;i<80;i++) {
      net.update(camera);
      assert.ok(net.audit.planned<=1 && net.audit.samples<=48);
      if(net.audit.planned)return;
    }
    assert.fail('no batch completed');
  };
  next();
  assert.equal(first.revision,1);
  assert.equal(first.mesh,null);
  ready = true;
  field.dataRevision++;
  next();
  assert.equal(unseen.revision,2,'a normal turn serves the oldest work');
  next();
  assert.ok(second.mesh && second.solids.length,'the next nearby survey places a solid rail');
  next();
  assert.equal(far.revision,2,'the oldest distant work also advances');
  next();
  assert.ok(first.mesh && first.solids.length,'a dry first pass gets a second chance');
  const unvisited = net.chunks.find(c=>c.road===backlog);
  assert.equal(unvisited.revision,-1,'the dry survey retries before the backlog drains');
  assert.equal(net.audit.pending,1);
  next();
  assert.equal(unvisited.revision,2,'background sections still drain');
  assert.equal(net.audit.pending,0);
}

console.log('PASS bounded planning',JSON.stringify({initial,load,unload,maxQueries}));
