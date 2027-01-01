// Actual loaded terrain meshes at each LOD, compared with the unmodified current-main loader.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import {makeGround} from './phone-ground.mjs';
import {YardSite} from '../web/src/yard-site.ts';
import {StuntPark,PlacedStunt} from '../web/src/stunt-kit.ts';
import {testParkLayout} from '../web/src/stunt-test-park.ts';
// PR #144: the mirror crown line is the one reviewed difference from main in these programs (tools/coast-programs.mjs).
import {reviewedMirrorCrown} from './mirror-crown.mjs';
// Resolve an absent optional define. Keep every other line, including all unrelated macros, for the exact comparison.
function withoutFlag(source,flag){
  const out=[],stack=[];
  for(const line of source.split('\n')){
    const m=line.match(/^\s*#\s*(ifdef|ifndef|if|else|elif|endif)\b\s*(\w*)/);
    if(m&&['ifdef','ifndef','if'].includes(m[1])){stack.push(m[1]==='ifdef'&&m[2]===flag?'omit':'other');if(stack.at(-1)==='omit')continue;}
    else if(m&&m[1]==='else'&&stack.at(-1)==='omit'){stack[stack.length-1]='kept';continue;}
    else if(m&&m[1]==='elif')assert.ok(!['omit','kept'].includes(stack.at(-1)),flag+' never takes #elif');
    else if(m&&m[1]==='endif'){if(['omit','kept'].includes(stack.pop()))continue;}
    if(!stack.includes('omit'))out.push(line);
  }
  assert.equal(stack.length,0,'balanced #if blocks');
  return out.join('\n');
}
assert.equal(withoutFlag('a\n#ifdef ROAD_PAVEMENT\nb\n#ifdef X\nc\n#endif\n#else\nd\n#endif\n#ifdef ROAD_PAVEMENT\ne\n#endif\nf','ROAD_PAVEMENT'),'a\nd\nf');
assert.equal(withoutFlag('a\n#ifdef AIRPORT\nb\n#endif\n#ifdef X\nc\n#endif','AIRPORT'),'a\n#ifdef X\nc\n#endif');
const compiled=(material,defines=material.defines)=>{
  let source=reviewedMirrorCrown(material.fragmentShader);
  if(!defines?.JUDIQUE_ROADS){
    // Each Judique block sits between the two cart-era paint markers.
    // Drop only an empty pair left by resolving that flag.
    source=withoutFlag(source,'JUDIQUE_ROADS').replaceAll('/* MODERN_ROAD_PAINT_BEGIN */\n/* MODERN_ROAD_PAINT_END */\n','');
  }
  if(!defines?.AIRPORT)source=withoutFlag(source,'AIRPORT');
  if(!defines?.ROAD_PAVEMENT)source=withoutFlag(source,'ROAD_PAVEMENT');
  if(!defines?.CAUSEWAY_RIPRAP)source=withoutFlag(source,'CAUSEWAY_RIPRAP');
  return source;
};
// The gravel driveways' program fix: on the main this compares with, a tile whose only paint bits were a gravel
// driveway's (a track, kind 4, with bit 64) took ROAD_PAVEMENT and its texture held the raw track byte. Here such a tile
// takes no ROAD_PAVEMENT and its texture draws the driveway as a gravel road (kind 3, bridge and washboard bits kept).
// Map main's tile to that with this file's own expression, not terrain.ts's, so a fault there still shows, then compare. On a tile without a gravel driveway, and on a main that has the fix, this changes nothing.
export function drawnHere(tile){
  const material=tile.mesh.material,defines={...material.defines},road=tile.road,data=material.uniforms.tRoad.value.image?.data;
  if(defines.ROAD_PAVEMENT&&road&&!road.some((v,k)=>k%4===2&&(v&192)!==0&&(v&15)!==4))delete defines.ROAD_PAVEMENT;
  return {defines,source:compiled(material,defines),road:road&&data&&data.buffer===road.buffer?data.map((v,k)=>k%4===2&&(v&207)===68?(v&48)|3:v):data};
}
// Compare against a main that predates the road fit. Pin all three
// insertions and their preceding lines together. Once main has the fit,
// compare the entire program directly, including the new code.
function roadProgram(source, reference) {
  if (source === reference || reference.includes('float roadCorner(')) return source;
  const blocks = [];
  const before = source.replace(/([^\n]*)\n\/\* MODERN_ROAD_PAINT_BEGIN \*\/[\s\S]*?\/\* MODERN_ROAD_PAINT_END \*\//g, (block, anchor) => {
    if (!/float roadCorner\(|Decide per corner\.|Measured widths change/.test(block)) return block;
    blocks.push(block);
    return anchor;
  });
  if (blocks.length !== 3 || createHash('sha256').update(blocks.join('\n')).digest('hex') !== '6322431e5447db09918eb9ea45296ceab18bd2fd5bb1a0f72b96397fc9c0e35f') return source;
  return before;
}
// Exercise the exception once when the reference still needs it.
let testedFit = false;
function compareProgram(material, reference, label) {
  const source = compiled(material);
  assert.equal(roadProgram(source, reference), reference, label);
  if (testedFit || source === reference) return;
  testedFit = true;
  const insertion = source.match(/\n\/\* MODERN_ROAD_PAINT_BEGIN \*\/\n\/\/ Recover the signed distance[\s\S]*?MODERN_ROAD_PAINT_END \*\//)[0];
  for (const replacement of ['', insertion + insertion, insertion.replace('0.2 / 255.0', '0.3 / 255.0'), insertion + '\nfloat extra;']) {
    assert.notEqual(roadProgram(source.replace(insertion, replacement), reference), reference);
  }
  assert.notEqual(roadProgram(reference, source), source);
}
const main=await import(pathToFileURL(process.env.STUNT_LOD_MAIN));
const hill=Number(process.env.STUNT_LOD_HILL??2.5),low=process.env.STUNT_LOD_LOW==='1';
const identity=process.env.STUNT_LOD_MODE==='identity';
process.env.PHONE_EXAG=String(hill);
const results=[];
function exact(a,b,label){
  if(a==null||b==null){assert.equal(a,b,label);return;}
  assert.equal(Buffer.compare(Buffer.from(a.buffer,a.byteOffset,a.byteLength),Buffer.from(b.buffer,b.byteOffset,b.byteLength)),0,label);
}
function tileKey(t,x,z,level){const m=t.manifest,size=m.size/2**level;return[level,Math.floor((x+m.village[0]-m.origin[0])/size),Math.floor((z-m.village[1]+m.origin[1])/size)];}
async function load(t,points,level){const keys=new Map();for(const p of points){const k=tileKey(t,p.x,p.z,level);if(t.exists.has(`${k[0]}/${k[1]}_${k[2]}`))keys.set(k.join('/'),k);}for(const key of keys.values())await t.loadNow(...key);for(const tile of t.tiles.values())if(tile.mesh){tile.mesh.visible=true;tile.mesh.material.uniforms.hideQuad.value.set(0,0,0,0);}t.group.updateMatrixWorld(true);return keys;}
function release(t){for(const tile of t.tiles.values())if(tile.mesh){tile.mesh.geometry.deleteAttribute('uv');tile.mesh.geometry.setIndex(null);tile.mesh.geometry.dispose();for(const u of Object.values(tile.mesh.material.uniforms))if(u.value?.isTexture)u.value.dispose();tile.mesh.material.dispose();}t.group.clear();t.tiles.clear();t.sites.length=0;globalThis.gc?.();}
for(let level=0;level<=8;level++){
  const original=main.makeGround().terrain,candidate=makeGround().terrain;original.low=candidate.low=low;
  const layout=testParkLayout(new YardSite(candidate.manifest.village,'invented'));
  const park=identity?{pieces:layout.map(p=>new PlacedStunt(p))}:new StuntPark(candidate,layout,low);
  if(!identity)await park.prepare();
  const perimeter=[];
  for(const p of park.pieces){const b=p.placement.piece.visualFootprint??p.placement.piece.footprint,run=p.placement.piece.runup??10;
    const x0=b[0]-run-18,x1=b[2]+18,z0=b[1]-18,z1=b[3]+18;
    // 3 m clears a fine drawn cell; the original coarse leak reached this band at LOD 6/7.
    for(const gap of [3,5,9])for(let f=0;f<=1;f+=.25)for(const [u,v] of [[x0-gap,z0+(z1-z0)*f],[x1+gap,z0+(z1-z0)*f],[x0+(x1-x0)*f,z0-gap],[x0+(x1-x0)*f,z1+gap]])perimeter.push(p.world(u,v));
  }
  const keys=await load(original,perimeter,level);await load(candidate,perimeter,level);
  let samples=0;
  if(identity)for(const key of keys.values()){
    const name=`${key[0]}/${key[1]}_${key[2]}`,a=original.tiles.get(name),b=candidate.tiles.get(name);
    for(const channel of ['ground','canopy','road'])exact(b[channel],a[channel],`MAIN_PATH_REGRESSION: no-park ${name} ${channel}`);
    for(const attribute of Object.keys(a.mesh.geometry.attributes))exact(b.mesh.geometry.attributes[attribute].array,a.mesh.geometry.attributes[attribute].array,`MAIN_PATH_REGRESSION: no-park ${name} ${attribute}`);
    const here=drawnHere(a);
    compareProgram(b.mesh.material,here.source,'ordinary fragment unchanged');
    assert.deepEqual(b.mesh.material.defines,here.defines,'ordinary material flags unchanged');
    for(const uniform of ['tNormal','tBrook'])exact(b.mesh.material.uniforms[uniform].value.image?.data,a.mesh.material.uniforms[uniform].value.image?.data,`MAIN_PATH_REGRESSION: ordinary ${uniform} bytes unchanged`);
    exact(b.mesh.material.uniforms.tRoad.value.image?.data,here.road,'MAIN_PATH_REGRESSION: ordinary tRoad bytes unchanged');
    samples+=a.mesh.geometry.attributes.position.count;
  }
  else if(level<8){
    for(const key of keys.values()){
      const name=`${key[0]}/${key[1]}_${key[2]}`,a=original.tiles.get(name),b=candidate.tiles.get(name);
      exact(b.ground,a.ground,`LOD ${level}: ground samples exact`);
      exact(b.canopy,a.canopy,`LOD ${level}: canopy samples exact`);
      exact(b.mesh.geometry.attributes.position.array,a.mesh.geometry.attributes.position.array,`LOD ${level}: actual drawn triangles exact`);
      const here=drawnHere(a);
      compareProgram(b.mesh.material,here.source,'coarse colour program unchanged');
      assert.deepEqual(b.mesh.material.defines,here.defines,'coarse material flags unchanged');
      if(a.road)exact(b.road,a.road,`LOD ${level}: driving metadata exact`);
      else assert.ok(!b.road||b.road.every(v=>v===0),'empty metadata stays empty');
      samples+=a.mesh.geometry.attributes.position.count;
    }
  }else{
    for(const point of perimeter){
      // A perimeter may lie inside another piece's pad. That point is owned by that other pad.
      const owned=park.pieces.some(p=>{const f=p.placement.piece.visualFootprint??p.placement.piece.footprint,u=p.u(point.x,point.z),v=p.v(point.x,point.z);return u>=f[0]-(p.placement.piece.runup??10)-21&&u<=f[2]+21&&v>=f[1]-21&&v<=f[3]+21;});
      if(owned)continue;
      const a=original.meshHeightAt(point.x,point.z,true),b=candidate.meshHeightAt(point.x,point.z,true);
      if(a===null){assert.equal(b,null);continue;}
      assert.equal(b,a,'fine outside-pad drawn ground exact');samples++;
    }
    assert.ok(samples>0,'fine boundary has independent samples');
  }
  results.push({level,tiles:keys.size,samples});console.log('PASS drawn LOD',results.at(-1));
  release(original);release(candidate);
}
writeFileSync(process.env.OUT+(identity?'/stunt-main-identity.json':'/stunt-lod.json'),JSON.stringify({hill,low,identity,results},null,2)+'\n');
