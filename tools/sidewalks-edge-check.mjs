import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {makeGround,preload} from './phone-ground.mjs';
import {createSidewalkHeights} from '../web/src/sidewalks-heights.ts';

const base='../data/baked/areas/pointtupper';
const {terrain}=makeGround(base),{manifest}=terrain;
const origin=[manifest.origin[0]-manifest.village[0],manifest.village[1]-manifest.origin[1]];
// On a terrain triangle the gap is linear. Check both ends and every grid crossing.
function crossings(a,b){
 const cuts=[0,1];
 for(const axis of [([x])=>x,([,z])=>z,([x,z])=>x+z]){
  const u=axis(a)-axis(origin),v=axis(b)-axis(origin);
  for(let i=2*Math.ceil(Math.min(u,v)/2);i<Math.max(u,v);i+=2)cuts.push((i-u)/(v-u));
 }
 return cuts;
}
for(const quality of ['desktop','low']){
 const data=JSON.parse(gunzipSync(Buffer.from(JSON.parse(readFileSync(base+'/sidewalks-'+quality+'.json')).payload,'base64')));
 const c=data.compiled[0]??data.compiled,rows=(data.plans?.[0]??data.plan).pieces;
 await preload(terrain,c.points,0);
 for(const job of c.jobs)for(const s of job.surfaces){
  const b=Buffer.from(s.probeBytes,'base64');
  s.probes=Array.from({length:b.length/16},(_,i)=>[b.readDoubleLE(16*i),b.readDoubleLE(16*i+8)]);
 }
 const solver=createSidewalkHeights({...c,manifest}),top=[],height=([x,z])=>terrain.walkHeightAt(8,x,z);
 solver.select(c.coverage.cells.flatMap((_,i)=>[i,8]));
 for(const [i,job] of c.jobs.entries()){
  const packet=solver.resolve(i,(_,p)=>height(p));assert.ok(packet);
  for(let k=3+2*packet[1];k<packet.length;k+=2)top[packet[k]]=packet[k+1];
 }
 const maxima=[0,0];
 for(const [i,row] of rows.entries()){
  if(row[0]!==4&&row[0]!==5)continue;
  const s=c.jobs[i].surfaces[0],flush=+(row[12]===0&&row[23]===0);
  const points=s.refs.map(r=>c.points[r].map(Math.fround));
  const heights=[0,2].map(a=>{
   const b=a+1;
   return Math.max(...crossings(points[a],points[b]).map(t=>
    (1-t)*Math.fround(top[s.tops[a]])+t*Math.fround(top[s.tops[b]])-height(points[a].map((v,k)=>v+(points[b][k]-v)*t))));
  });
  maxima[flush]=Math.max(maxima[flush],...heights);
 }
 console.log(quality,'maximum raised and flush edge heights (m)',maxima);
 assert.ok(maxima[0]>0&&maxima[0]<=.22&&maxima[1]>0&&maxima[1]<=.05);
}
