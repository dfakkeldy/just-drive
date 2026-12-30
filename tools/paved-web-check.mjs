import {withoutFarBend} from './far-shader-compat.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {glslRule} from './paved-glsl.mjs';
import {build} from '../web/node_modules/esbuild/lib/main.js';
const root=process.env.MMM_ROOT??process.cwd(),mutation=process.argv.includes('--mutation')?process.argv[process.argv.indexOf('--mutation')+1]:null;
const changes={
 C1:['paved-shader.ts','  canopy *= 1.0-hardPaved;\n','','tall canopy'],
 C2:['paved-shader.ts','  canopy *= 1.0-hardPaved;','  canopy *= 1.0-0.5*hardPaved;','tall canopy'],
 G2:['paved.ts',"index.source!=='nstdb-designated-open-v1'",'!index.source','source guard'],
 SHOULDER:['paved-shader.ts','    shoulder *= 1.0-hardPaved;','','paved junction shoulder'],
 SOURCE:['paved.ts',"  if(index.area!==area||index.source!=='nstdb-designated-open-v1')throw Error('Paved source/area mismatch');",'','source guard'],
 NOISE:['paved-shader.ts','*4.0*v*(1.0-v)','+0.3','unknown cells must stay bare'],
 EDGE:['paved-shader.ts','smoothstep(0.25,0.75,v+.3*(vnoise(p*.6)-.5)*4.0*v*(1.0-v))','step(.5,v)','polygon edge blend'],
 GRAVEL:['paved.ts','this.pixels[k]=v===1?255:0;this.pixels[k+1]=v===2?255:0;','this.pixels[k]=v>0?255:0;this.pixels[k+1]=0;','gravel channel'],
 STALLSIDE:['paved.ts','dz:-(n1-n0)/len','dz:(n1-n0)/len','stall row world direction'],
 STALLNEAR:['paved.ts','.sort((a,b)=>a.d-b.d)','.sort((a,b)=>b.d-a.d)','nearest stall rows'],
 VERGE:['paved-shader.ts','  fade *= 1.0-0.7*smoothstep(0.0,0.5,max(lotNear.r,lotNear.g))*pavedCarFade(base.xz);\n','','mown verge'],
 CREDIT:['title.ts',"${paved ? PAVED_CREDIT : ''}",'','credit missing when on'],
 TREE:['paved-weight.ts','if(data[r*128+c])return true;','if(false)return true;','tree root cut'],
 M1:['paved.ts','e.data![r*SIDE+c]','e.data![(SIDE-1-r)*SIDE+c]','atlas orientation'],
 M2:['paved-weight.ts','f={x:fract(qx),y:fract(qz)}','f={x:1-fract(qx),y:fract(qz)}','east edge'],
 M3:['paved-shader.ts','hardPaved=cls==4.0?0.0:pavedWeight(p)','hardPaved=pavedWeight(p)','water guard'],
 W1:['paved-shader.ts',"  return replace(out,'    albedo *=","  out=replace(out,'    albedo = mix(albedo, surface, onRoad * roadPaint);','    albedo = vec3(.1);');\n  return replace(out,'    albedo *=",'native lane paint'],
 W2:['paved.ts','Math.min(30000,1000*2**(e.attempts-1))','1000*2**(e.attempts-1)','retry cap'],
 W3:['paved-shader.ts','dx=p.x-pavedCar.x, dz=p.y-pavedCar.y','dx=p.x+pavedCar.x, dz=p.y+pavedCar.y','ground car fade'],
 W4:['paved-weight.ts','*(1-smooth(380,480,Math.hypot(x-carX,z-carZ)))','','CPU car fade'],
 W5:['paved-shader.ts',"  return replace(out,'    albedo *=","  out=replace(out,'    albedo = mix(albedo, surface, onRoad * roadPaint);','    albedo = mix(albedo,vec3(.1),onRoad);');\n  return replace(out,'    albedo *=",'native lane paint'],
 W6:['paved-shader.ts',"  return replace(out,'    albedo *=","  out=replace(out,'    albedo = mix(albedo, surface, onRoad * roadPaint);','    albedo = mix(albedo,vec3(.1),pavedCarFade(p));');\n  return replace(out,'    albedo *=",'native lane paint'],
 M5:['paved.ts','this.index.origin[1]-this.vy+z','this.index.origin[1]-this.vy-z','tile name'],
 LOTASPHALT:['terrain.ts','if(lotClass===1)out.lotAsphalt=true;','if(false)out.lotAsphalt=true;','paved lot asphalt contact'],
 LOTGRAVEL:['terrain.ts','else if(lotClass===2)out.lotGravel=true;','else if(false)out.lotGravel=true;','paved lot gravel contact'],
 LOTGRAVEL_CAR:['vehicle.ts',': s.lotGravel ? SURFACES.gravel',': false ? SURFACES.gravel','car gravel lot contact'],
 LOTCANOPY:['terrain.ts','out.canopy=0;','','paved lot canopy clear'],
 LOTWATER:['terrain.ts','this.coverAt(x,z)!==WATER_COVER_CLASS','true','paved lot water guard'],
 LOTSEA:['terrain.ts','!isSeaHeight(out.ground,this.seaLevel)&&','','paved lot sea guard'],
 YARD_LOT:['yard-props.ts','if (lot > 0 || s.lotAsphalt || s.lotGravel) return 0;','','yard prop lot reject'],
 YARD_PENDING:['yard-props.ts','if (lot < 0) return -1;','','yard prop pending defer'],
 OPTIN:['main.ts','','','default-on gate'],
 NOOFF:['main.ts','','','default-on gate'],
 NODATA:['main.ts','','','default-on gate'],
};
const bundle=await build({stdin:{contents:"export {Paved,classTile,loadPaved} from './web/src/paved';export {pavedGroundShader,PAVED_SAMPLE,pavedGrassShader} from './web/src/paved-shader';export {pavedWeight,pavedTreeCell} from './web/src/paved-weight';export {createTitle} from './web/src/title';export {TERRAIN_FRAG} from './web/src/shaders';export {Terrain} from './web/src/terrain';export {GroundCover} from './web/src/ground-cover';export {Vehicle} from './web/src/vehicle';export {CAR_SPEC} from './web/src/vehicle-spec';export {BikeRide} from './web/src/bike-ride';export {YardProps} from './web/src/yard-props';",resolveDir:root,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'silent',plugins:[{name:'actual-paved-source',setup(b){
 b.onResolve({filter:/^three$/},()=>({path:pathToFileURL(root+'/web/node_modules/three/build/three.module.js').href,external:true}));
 b.onLoad({filter:/\/(?:paved(?:-shader|-weight)?|title|terrain|vehicle|bike-ride|yard-props)\.ts$/},a=>{let s=readFileSync(a.path,'utf8');if(mutation&&a.path.endsWith('/'+changes[mutation][0])){const [,from,to]=changes[mutation];assert.equal(s.split(from).length,2);s=s.replace(from,to);}return {contents:s,loader:'ts'};});
}}]});
const {Paved,classTile,loadPaved,pavedGroundShader,pavedGrassShader,PAVED_SAMPLE,pavedWeight,pavedTreeCell,createTitle,TERRAIN_FRAG,Terrain,GroundCover,Vehicle,CAR_SPEC,BikeRide,YardProps}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
// main.ts states the gate twice: where the boot starts the index read early, and where it waits. A gate mutant changes both.
let main=readFileSync(root+'/web/src/main.ts','utf8');
if(mutation==='OPTIN')main=main.replaceAll("params.get('paved') !== '0' && (!!manifest.paved || params.get('paved') === '1')","params.get('paved') === '1'");
if(mutation==='NOOFF')main=main.replaceAll("params.get('paved') !== '0' && (","(");
if(mutation==='NODATA')main=main.replaceAll("(!!manifest.paved || params.get('paved') === '1')","true");
if(['OPTIN','NOOFF','NODATA'].includes(mutation))assert.notEqual(main,readFileSync(root+'/web/src/main.ts','utf8'),'gate mutant applies');
const criterion=main.match(/\/\/ Open designated pavement[^\n]*\n[^\n]*\nif \(([^\n]*)\) \{\n  terrain\.paved = /)[1];
const enabled=new Function('ERA','AREA','params','manifest','return '+criterion);
assert.equal(main.match(/\nconst pavedRead = ([^\n]*) \? early\(readFile\(base, 'paved\/index\.json'\)\) : null;\n/)?.[1],criterion,'the early index read has the same gate');
// The paved chunk and the other area chunks start early the same way: `const xChunk = <gate> ? early(import(...)) : null`, and one
// later line takes it with `xChunk!.take()`. If the two gates drift, take() meets a null chunk and the boot ends with no Retry
// screen. So each chunk's gate must equal the gate of the line that takes it (or of the site that line asks for). A take line
// that moves (for example into a place row) needs this pin moved with it.
const chunkGates={},flat=s=>s.replace(/\s+/g,' ');
for(const [,name,body] of main.matchAll(/\nconst (\w+Chunk) = ([^;]*);/g)){
 const inverted=body.match(/^(\w+) \? null : early\(/),gate=inverted?'!'+inverted[1]:body.match(/^([\s\S]*?)\s+\? early\(/)?.[1];
 assert.ok(gate,name+': an early chunk has the shape <gate> ? early(...) : null');chunkGates[name]=flat(gate);
}
assert.ok(Object.keys(chunkGates).length>=11,'the early area chunks are found');
assert.deepEqual([...main.matchAll(/(\w+Chunk)!\.take\(\)/g)].map(m=>m[1]).sort(),Object.keys(chunkGates).sort(),'each early chunk is taken exactly once');
const siteGate=site=>main.match(new RegExp('\\nconst '+site+' = (.+?) \\? new '))?.[1];
const resolveGate=g=>g in chunkGates?resolveGate(chunkGates[g]):flat(g==='pavedRead'?criterion:/^\w+Site$/.test(g)?siteGate(g)??g:g);
for(const name of Object.keys(chunkGates)){
 const guard=main.match(new RegExp('\\nconst \\w+ = ([^\\n]+?)\\n?\\s*\\? (?:await |new \\(await )'+name+'!\\.take\\(\\)'))?.[1]
  ??main.match(new RegExp('\\nconst \\w+ = (\\w+) \\? null : new \\(await '+name+'!\\.take\\(\\)'))?.[1]?.replace(/^/,'!')
  ??main.match(new RegExp('\\nif \\(([^\\n]+)\\) \\{\\n  [^\\n]*'+name+'!\\.take\\(\\)'))?.[1]
  ??main.match(new RegExp('lazyPlaceRow\\((\\w+Site), \\(\\) => '+name+'!\\.take\\(\\)'))?.[1];
 assert.ok(guard,name+': the line that takes the chunk is found under its gate');
 assert.equal(resolveGate(guard),resolveGate(chunkGates[name]),name+': the early chunk gate equals the gate of the line that takes it');
}
// Default on where the area's bake lists the layer; paved=0 is the way out; no data means no request unless forced.
for(const area of ['pointtupper','mabou','westbay','judique','porthood','cansocauseway'])for(const modern of [true,false])for(const installed of [true,false])for(const flag of [null,'0','1','true']){
 const p=new URLSearchParams();if(flag!==null)p.set('paved',flag);
 const manifest=installed?{paved:{file:'paved/index.json',tiles:1,source:'nstdb-designated-open-v1'}}:{};
 assert.equal(!!enabled({modern},{id:area},p,manifest),modern&&flag!=='0'&&(installed||flag==='1'),'default-on gate');
}
const element=()=>({style:{},innerHTML:'',setAttribute(){},append(){},appendChild(){},focus(){},addEventListener(){},querySelector(){return element();},classList:{add(){}}});
const savedWindowListener=globalThis.addEventListener;globalThis.addEventListener=()=>{};
let titleRoot;globalThis.document={head:element(),body:{appendChild(root){titleRoot=root;}},createElement:element};
for(const on of [false,true]){
 createTitle(false,()=>{},'explore','Mabou',undefined,false,true,undefined,on);
 const credit=titleRoot.innerHTML.match(/<p id="nsPavedCredit">(.*?)<\/p>/)?.[1] ?? '';
 assert.equal(!!credit,on,'credit missing when on');
 if(on){assert.ok(credit.includes('Contains information licensed under the Open Government Licence – Nova Scotia'));assert.ok(credit.includes('https://support.novascotia.ca/services/open-data-portal-licence'),'credit link');}
 assert.ok(!titleRoot.innerHTML.includes('nsLidarCredit'));
}
delete globalThis.document;if(savedWindowListener)globalThis.addEventListener=savedWindowListener;else delete globalThis.addEventListener;
const edgeBody=PAVED_SAMPLE.match(/float edge=([^;]+);/)[1].replaceAll('vnoise(p*.6)','noise');
const edgeRule=new Function('v','noise','smoothstep','step','return '+edgeBody);
const ss=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
assert.equal(edgeRule(0,1,ss,(a,b)=>b<a?0:1),0,'unknown cells must stay bare at every noise value');
assert.equal(edgeRule(1,0,ss,(a,b)=>b<a?0:1),1,'paved cell interiors must stay covered');
// The laid edge spans the middle half of a 2 m cell (about 1 m) at neutral noise: crisp enough to read as a lot.
for(const v of [.1,.25,.4,.5,.6,.75,.9])assert.ok(Math.abs(edgeRule(v,.5,ss,(a,b)=>b<a?0:1)-ss(.25,.75,v))<1e-9,'polygon edge blend must span 1 m');
const roots=new Uint8Array(16384);roots[10*128+10]=1;
assert.ok(pavedTreeCell(roots,21,21),'tree root cut');assert.ok(pavedTreeCell(roots,23,21),'tree root cut margin');assert.ok(!pavedTreeCell(roots,27,21));assert.ok(!pavedTreeCell(null,21,21));
assert.ok(readFileSync(root+'/web/src/trees.ts','utf8').includes('if (pavedTreeCell(pavedMask,x-x0,z-z0)) continue;'),'production tree planting cut');
// The shared committed pin (tools/baseline/programs.json) includes the reviewed bridge cuts (#156), so it replaces
// main's merge-base pin, which that PR fails on purpose. It hashes the non-coast program variants with comments
// stripped: an unreviewed change to those fails before any mutant. COAST_SHORE code is not hashed here (see
// coast-source-check). The patch below must leave the native lane block byte-identical.
const {checkShaderBaseline}=await import(pathToFileURL(root+'/tools/coast-programs.mjs').href);
checkShaderBaseline(readFileSync(root+'/web/src/shaders.ts','utf8'),{report:()=>{}});
// Main's off-mode comparison against the merge base, with this PR's marked modern road blocks removed from both
// sides (the merge base has none), as the era and quarry checks do.
const base=execFileSync('git',['merge-base','HEAD','origin/main'],{cwd:root,encoding:'utf8'}).trim();
const source=execFileSync('git',['show',base+':web/src/shaders.ts'],{cwd:root,encoding:'utf8'});
const shaderTools=await import(pathToFileURL(root+'/tools/coast-programs.mjs').href);
const unmarked=text=>text.replace(/\/\* MODERN_ROAD_(?:CUT|PAINT)_BEGIN \*\/[\s\S]*?\/\* MODERN_ROAD_(?:CUT|PAINT)_END \*\//g,'').replaceAll(' * roadPaint','');
const currentShader=readFileSync(root+'/web/src/shaders.ts','utf8');
for(const {name,flags}of shaderTools.coastPrograms().filter(p=>!p.flags.includes('GROUND_CLASSES')&&!p.flags.includes('AIRPORT')&&!p.flags.includes('ROAD_PAVEMENT'))){
 assert.equal(shaderTools.normalized(shaderTools.preprocess(unmarked(shaderTools.program(shaderTools.withoutFarBend(shaderTools.reviewedMirrorCrown(currentShader)),name)),flags)),
              shaderTools.normalized(shaderTools.preprocess(unmarked(shaderTools.program(shaderTools.withoutFarBend(shaderTools.reviewedMirrorCrown(source)),name)),flags)),
              'off compiled shader equals merge base except the pinned distant bend and the marked bridge blocks: '+name+' '+flags);
}
const on=pavedGroundShader(TERRAIN_FRAG);assert.ok(on.indexOf('float hardPaved=')>on.indexOf('groundColor(p'));
assert.ok(on.indexOf('float hardPaved=')<on.indexOf('// ---- roads: painted'));assert.ok(on.includes('ring *= 1.0-hardPaved;'));
const canopyOp=on.match(/canopy \*= [^;]*hardPaved;/)?.[0]??'';
const canopyRun=new Function('canopy','let hardPaved=1;'+canopyOp+';return canopy;');
for(const height of [4,12,20,25])assert.equal(canopyRun(height),0,'tall canopy must clear completely');
const roadBlock=s=>s.slice(s.indexOf('// ---- roads: painted'),s.indexOf('// ---- brooks:'))
 .replace(/    \/\/ PAVED_APRON:[^\n]*\n    if\(hardPaved>0.0&&rkind>2.5&&rkind<4.5\)surface=mix\(surface,pavedLotAsphalt\(p\),hardPaved\);\n/,'')
 .replace(/    \/\/ LOT_GRAVEL:[^\n]*\n    if\(lotGravel>0.0&&rkind>2.5&&rkind<4.5\)surface=mix\(surface,pavedLotGravel\(p\),min\(lotGravel\/max\(1.0-hardPaved,0.001\),1.0\)\);\n/,'')
 .replace('    shoulder *= 1.0-hardPaved;\n','').replace(/\n\s*\n/g,'\n');
assert.equal(roadBlock(on),roadBlock(TERRAIN_FRAG),'native lane paint remains byte-identical; no lane conversion');
// Execute the production shoulder operations in their actual order, not a string pin.
const shoulderOps=on.slice(on.indexOf('// ---- roads: painted'),on.indexOf('// ---- brooks:')).split('\n').filter(line=>/^\s*shoulder \*= .*hardPaved;/.test(line)||/^\s*albedo = mix\(albedo, gravel, shoulder/.test(line)).join('\n');
const paint=new Function('hardPaved', 'let shoulder=1,albedo=0,gravel=1,rkind=3,roadPaint=1;const mix=(a,b,t)=>a*(1-t)+b*t,step=(a,b)=>b<a?0:1;'+shoulderOps+'\n;return albedo;');
assert.equal(paint(1),0,'paved junction shoulder must not paint gravel');assert.ok(paint(0)>.8);
assert.ok(PAVED_SAMPLE.includes('smoothstep(380.0,480.0'));
const grass=pavedGrassShader('void main() {\n  vec2 toCar = x;\n}');
assert.ok(grass.includes('fade *= 1.0-step(0.01,max(lotHere.r,lotHere.g));'),'grass stays off asphalt and gravel lots');
assert.ok(grass.includes('fade *= 1.0-0.7*smoothstep(0.0,0.5,max(lotNear.r,lotNear.g))'),'mown verge');
assert.ok(!grass.includes('fwidth'),'the grass vertex program has no derivatives');
// Execute the actual emitted terrain guard expression with the independent CPU sampler.
const guard=on.match(/float hardPaved=([^;]+);/)[1],actualGuard=new Function('cls','pavedWeight','p','return '+guard);
const stripe=new Uint8Array(16);for(let y=0;y<4;y++)stripe[y*4+1]=1;
const sample=(x,z,cls=3,carX=0,carZ=0)=>pavedWeight(stripe,4,4,x,z,cls,carX,carZ,.5);
assert.ok(Math.abs(sample(2.3,3)-.896)<1e-6,'east edge: left half-cell blend');assert.ok(Math.abs(sample(3.7,3)-.896)<1e-6,'east edge: right half-cell blend');
assert.equal(sample(1,3),0);assert.equal(sample(5,3),0);assert.equal(sample(-.01,3),0);assert.equal(sample(8,3),0);
assert.equal(sample(3,3,4),0);assert.equal(actualGuard(4,()=>sample(3,3),[3,3]),0,'water guard must exclude mapped water');
assert.equal(sample(3,3,3,-500,0),0,'CPU car fade');assert.ok(sample(3,3,3,-420,0)>0&&sample(3,3,3,-420,0)<1);
// These compile the actual emitted shader rule bodies, not the independent CPU port.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const car={x:1200,y:1900};let rail=0,coverage=1;
const environment={sqrt:Math.sqrt,min:Math.min,max:Math.max,smoothstep:smooth,step:(a,x)=>x<a?0:1,vec2:(x,y)=>({x,y}),pavedCar:car,pavedCoverage:()=>coverage,pavedRailAt:()=>rail};
const fade=glslRule(PAVED_SAMPLE,'pavedCarFade',environment);environment.pavedCarFade=fade;
const actualWeight=glslRule(PAVED_SAMPLE,'pavedWeight',environment);
const here={x:1200,y:1900};assert.equal(actualWeight(here),1,'ground car fade uses displacement, not sum');
assert.equal(actualWeight({x:1700,y:1900}),0,'ground car fade distance');assert.ok(actualWeight({x:1630,y:1900})>0&&actualWeight({x:1630,y:1900})<1);
assert.throws(()=>classTile(new Uint8Array(16384).fill(72).buffer));assert.throws(()=>classTile(new Uint8Array(16384).fill(3).buffer));assert.throws(()=>classTile(new Uint8Array(16385).buffer));
assert.equal(classTile(new Uint8Array(16384).fill(2).buffer)[0],2,'gravel class accepted');
const index={version:1,area:'pointtupper',epsg:2961,origin:[591500,5103332],tileMetres:256,resolution:2,side:128,classes:{0:'unknown',1:'hard paved'},tiles:['149_203.r8'],railTiles:['149_203.r8']};
// Stall rows: map front line -> world origin and direction; the nearest rows (by middle) go to the shader.
{
 // Ten rows within reach, 20 m apart going south: the eight nearest the car reach the shader, nearest first.
 const ten=Array.from({length:10},(_,k)=>[1000,2000-20*k,1011,2000-20*k,5.5,2.75]);
 const many=new Paved({...index,origin:[0,0],tiles:[],stalls:ten.reverse()},'test',[900,2100]);
 try{many.update(105,100);assert.deepEqual(many.uniforms.pavedStallA.value.map(v=>v.y),[100,120,140,160,180,200,220,240],'nearest stall rows');assert.equal(many.uniforms.pavedStallCount.value,8,'nearest stall rows');}
 finally{many.texture.dispose();}
 const rows=[[1000,2000,1027.5,2000,5.5,2.75],[1000,1800,1000,1822,5.5,2.75],[5000,5000,5011,5000,5.5,2.75]];
 const stalls=new Paved({...index,origin:[0,0],tiles:[],stalls:rows},'test',[900,2100]);
 try{
  stalls.update(127,95);
  assert.equal(stalls.uniforms.pavedStallCount.value,2,'nearest stall rows');
  const [a0,a1]=stalls.uniforms.pavedStallA.value,[b0]=stalls.uniforms.pavedStallB.value;
  assert.deepEqual([a0.x,a0.y,a0.z,a0.w].map(v=>v+0),[100,100,1,0],'stall row world direction');assert.deepEqual([b0.x,b0.y,b0.z],[27.5,5.5,2.75]);
  assert.deepEqual([a1.x,a1.y,a1.z,a1.w].map(v=>v+0),[100,300,0,-1],'stall row world direction');
  // The shader's left side (a.w,-a.z) of an eastward front is map north (world -z); of a northward front, map west.
  assert.deepEqual([a0.w,-a0.z].map(v=>v+0),[0,-1],'stall row world direction');assert.deepEqual([a1.w,-a1.z].map(v=>v+0),[-1,0],'stall row world direction');
  stalls.update(127+9*256,95);assert.equal(stalls.uniforms.pavedStallCount.value,0,'nearest stall rows');
 }finally{stalls.texture.dispose();}
 assert.throws(()=>new Paved({...index,stalls:[[0,0,1,1,0,2]]},'test',[0,0]),/Invalid paved index/);
}
const guardFetch=globalThis.fetch;
try{
 for(const invalid of [{...index},{...index,source:'wrong-source'},{...index,source:'nstdb-designated-open-v1',area:'mabou'}]){
  globalThis.fetch=async()=>new Response(JSON.stringify(invalid));
  await assert.rejects(loadPaved('guard',[0,0],'pointtupper'),/source\/area mismatch/,'runtime source guard');
 }
 globalThis.fetch=async()=>new Response(JSON.stringify({...index,source:'nstdb-designated-open-v1'}));
 const good=await loadPaved('guard',[0,0],'pointtupper');good.texture.dispose();
}finally{globalThis.fetch=guardFetch;}
const oldFetch=globalThis.fetch,oldWarn=console.warn,requests=[];let failing=false,time=0;
const payload=new Uint8Array(16384);for(const [row,col] of [[7,3],[94,120]])payload[row*128+col]=1;payload[125*128+2]=2;
globalThis.fetch=async url=>{requests.push(url);if(failing){failing=false;throw Error('controlled retry');}return new Response(payload);};
const layer=new Paved(index,'test',[628151.016,5052750.5],()=>time);
const flush=async()=>{for(let i=0;i<30;i++)await new Promise(resolve=>setImmediate(resolve));};
try{
 assert.equal(layer.lotClassAt(0,0),0,'lotClassAt before first update on unmapped tile');
 assert.equal(layer.lotClassAt(629644+3*2+1-628151.016,5052750.5-(5051364-7*2-1)),-1,'lotClassAt before first update on mapped tile is pending (-1)');
 assert.deepEqual(layer.lotGrid(),{
  ox:index.origin[0]-628151.016,
  oz:5052750.5-index.origin[1],
  step:2,
 },'lotGrid exposes exact index origin before first update');
 // Tile 149_203 is E629644..629900, N5051108..5051364; car at its centre.
 layer.update(629772-628151.016,5052750.5-5051236);
 assert.equal(layer.lotClassAt(629644+3*2+1-628151.016,5052750.5-(5051364-7*2-1)),-1,'lotClassAt while mapped tile is in flight is pending (-1)');
 await flush();
 assert.equal(requests.length,1,'tile name/world row sign');assert.ok(requests[0].endsWith('/149_203.r8'),'tile name');
 const a=layer.texture.image.data;assert.equal(layer.railTexture,undefined,'removed lane guard has no obsolete texture');
 const red=(r,c)=>a[((256+r)*640+256+c)*2],green=(r,c)=>a[((256+r)*640+256+c)*2+1];
 assert.equal(layer.texture.format,1030,'atlas orientation: RG');assert.equal(a.length,640*640*2,'atlas orientation: two bytes a texel');
 for(const [r,c] of [[7,3],[94,120]])assert.equal(red(r,c),255,'atlas orientation');
 assert.equal(green(125,2),255,'gravel channel');assert.equal(red(125,2),0,'gravel channel');assert.equal(green(7,3),0,'gravel channel');
 assert.equal(a[(256*640+256)*2],0,'atlas orientation empty corner');assert.equal(red(120,94),0,'atlas orientation transpose');
 assert.equal(a.reduce((n,v)=>n+v,0),765,'atlas orientation count');assert.equal(layer.texture.minFilter,1006);
 assert.deepEqual(layer.lotGrid(),{
  ox:index.origin[0]+147*256-628151.016,
  oz:5052750.5-index.origin[1]+201*256,
  step:2,
 },'lotGrid reports exact world origin and 2 m cell size after update');
 assert.equal(layer.lotClassAt(629644+3*2+1-628151.016,5052750.5-(5051364-7*2-1)),1,'lotClassAt reads asphalt class 1');
 assert.equal(layer.lotClassAt(629644+120*2+1-628151.016,5052750.5-(5051364-94*2-1)),1,'lotClassAt reads second asphalt cell');
 assert.equal(layer.lotClassAt(629644+2*2+1-628151.016,5052750.5-(5051364-125*2-1)),2,'lotClassAt reads gravel class 2');
 assert.equal(layer.lotClassAt(629644+1-628151.016,5052750.5-(5051364-1)),0,'lotClassAt reads empty cell as 0');
 const reads=requests.length;for(let i=0;i<10000;i++)layer.update(1621, 1515);assert.equal(requests.length,reads);
 // A distant fixed shot keeps contact data without moving the car
 // or writing the off-screen tile into the camera's atlas.
 layer.car={x:1621,z:1515};
 layer.update(30000,30000,true);
 assert.equal(layer.lotClassAt(629644+7-628151.016,5052750.5-(5051364-15)),1);
 assert.equal(layer.lotClassAt(629644+5-628151.016,5052750.5-(5051364-251)),2);
 assert.ok(a.every(v=>v===0));
 layer.update(layer.car.x,layer.car.z);
 assert.equal(requests.length,reads);
 assert.equal(red(7,3),255);
 layer.update(30000,30000);assert.equal(layer.entries.size,0);assert.ok(layer.texture.image.data.every(v=>v===0));
 assert.equal(layer.lotClassAt(629644+3*2+1-628151.016,5052750.5-(5051364-7*2-1)),-1,'lotClassAt marks evicted mapped tile as unloaded (-1)');
 assert.equal(layer.lotClassAt(30000,30000),0,'lotClassAt returns 0 on unmapped tile');
 failing=true;console.warn=()=>{};layer.update(629772-628151.016,5052750.5-5051236);await flush();const before=requests.length;
 assert.equal(layer.lotClassAt(629644+3*2+1-628151.016,5052750.5-(5051364-7*2-1)),-1,'lotClassAt stays pending (-1) after failed fetch');
 layer.update(1621,1515);await flush();assert.equal(requests.length,before,'retry must back off');
 time=1001;layer.update(1621,1515);await flush();assert.equal(requests.length,before+1,'retry resumes in same tile');assert.equal(layer.pending,0);assert.equal(layer.entries.values().next().value.failed,false);
 assert.equal(layer.lotClassAt(629644+3*2+1-628151.016,5052750.5-(5051364-7*2-1)),1,'lotClassAt recovers class 1 after retry');
}finally{globalThis.fetch=oldFetch;console.warn=oldWarn;layer.texture.dispose();}
// Mapped paved (class 1) and gravel (class 2) lots supply surface contact and clear residual canopy across all areas,
// while preserving real cover class 4 water, sea-height water, mineral class 6, native roads, 1884 era isolation,
// and rejecting/deferring hay bales on mapped lots.
{
 const THREE=await import(pathToFileURL(root+'/web/node_modules/three/build/three.module.js').href);
 const oldTexLoad=THREE.TextureLoader.prototype.load;
 THREE.TextureLoader.prototype.load=()=>new THREE.Texture();
 const village=[624271,5103301], origin=[591500,5136100];
 const lotTiles=new Map();
 const setCell=(east,north,value)=>{
  const col=Math.floor((east-origin[0])/2), row=Math.floor((origin[1]-north)/2);
  const key=`${Math.floor(col/128)}_${Math.floor(row/128)}.r8`;
  if(!lotTiles.has(key))lotTiles.set(key,new Uint8Array(16384));
  lotTiles.get(key)[(row%128)*128+col%128]=value;
 };
 // Fill a 24 m patch around Mabou Hall lot (624432, 5103330) with class 1 asphalt, plus gravel, water, sea, mineral, road, and flat bale cells.
 for(let e=624420;e<=624444;e+=2)for(let n=5103318;n<=5103344;n+=2)setCell(e,n,1);
 for(let e=624448;e<=624452;e+=2)for(let n=5103326;n<=5103334;n+=2)setCell(e,n,2); // gravel lot
 setCell(624454,5103330,1); // real cover class 4 water guard cell
 setCell(624456,5103330,1); // sea-height water guard cell (phone LOW path without coverPixels)
 setCell(624458,5103330,1); // real GroundCover mineral class 6 priority cell
 setCell(624462,5103330,1); // native road priority cell
 for(let e=624470;e<=624486;e+=2)for(let n=5103322;n<=5103338;n+=2)setCell(e,n,1); // flat paved lot for hay bale rejection
 const mabouIndex={version:1,source:'nstdb-designated-open-v1',area:'mabou',epsg:2961,origin,tileMetres:256,resolution:2,side:128,classes:{0:'unknown',1:'hard paved',2:'gravel lot'},tiles:[...lotTiles.keys()]};
 const lotLayer=new Paved(mabouIndex,'mabou-lot-check',village);
 const x0=624400-village[0], z0=village[1]-5103400, size=256, S=257;
 const manifest={origin,village,size:65536,tile:256,height:{scale:0.01,offset:-100},canopy:{scale:0.2},seaFloor:-4,levels:{8:['128_128']},
  cover:{file:'none',xmin:624400,ymin:5103144,xmax:624656,ymax:5103400,res:1},
  roads:{file:'none',levels:{},encoding:{distance:0.1,halfWidth:0.05,signed:true,zero:128}}};
 const terrain=new Terrain(manifest,'mabou-lot-check',{},1.5,-0.2);
 terrain.paved=lotLayer;
 // Real GroundCover binary (1 run of mineral class 6 at (624458, 5103330)); never returns class 4.
 {
  const cw=256, ch=256, buf=new ArrayBuffer(24), dv=new DataView(buf);
  const col=Math.floor(624458-624400), row=Math.floor(5103400-5103330);
  dv.setUint32(0,0x31304347,true); dv.setUint32(4,cw,true); dv.setUint32(8,ch,true); dv.setUint32(12,1,true);
  dv.setUint32(16,row*cw+col,true); dv.setUint16(20,1,true); dv.setUint8(22,6); dv.setUint8(23,0);
  terrain.groundCover=new GroundCover(buf,cw,ch);
 }
 // Real coverPixels ImageData with cover class 4 (WATER_COVER_CLASS) at (624454, 5103330), read through real terrain.coverAt().
 const coverData=new Uint8ClampedArray(256*256*4);
 {
  const col=Math.floor(624454-624400), row=Math.floor(5103400-5103330);
  coverData[(row*256+col)*4+2]=4;
 }
 const coverImage={width:256,height:256,data:coverData};
 terrain.coverPixels=coverImage;
 const ground=new Float32Array(S*S), canopy=new Float32Array(S*S).fill(10.2), road=new Uint8Array(S*S*4);
 // 15 deg uphill northward slope (-z direction) on the west half (Hall lot), flat 25 m on the east half (bale tests).
 const slope=Math.tan(15*Math.PI/180);
 for(let b=0;b<S;b++)for(let a=0;a<S;a++)ground[b*S+a]=a<66?25+(256-b)*slope:25;
 // Flat open grass patch at (624510, 5103330) with canopy 0 for positive bale control.
 for(let b=55;b<=85;b++)for(let a=95;a<=125;a++)canopy[b*S+a]=0;
 // Sea-height dip at (624456, 5103330) below seaLevel + SEA_SURFACE_MARGIN (-0.18 m).
 {
  const a=Math.round(624456-624400), b=Math.round(5103400-5103330);
  for(let db=-1;db<=1;db++)for(let da=-1;da<=1;da++)ground[(b+db)*S+(a+da)]=-0.25;
 }
 // Mark (624462, 5103330) as a gravel road (kind 3, roadDist 0, halfWidth 3).
 {
  const a=Math.round((624462-village[0]-x0)/size*256), b=Math.round((village[1]-5103330-z0)/size*256);
  for(let db=-1;db<=1;db++)for(let da=-1;da<=1;da++){const k=((b+db)*S+(a+da))*4;road[k]=128;road[k+1]=60;road[k+2]=3;}
 }
 const fine={level:8,i:0,j:0,x0,z0,size,ground,canopy,road,brook:null};
 terrain.find=()=>fine;
 globalThis.fetch=async url=>new Response(lotTiles.get(String(url).split('/').pop()));
 try{
  const ax=624432-village[0], az=village[1]-5103330;
  const gx=624450-village[0];
  const bx=624478-village[0], openX=624510-village[0];
  // Real YardProps: while mapped paved tile is pending (-1), bale verdict must defer (not cache 0 or 1).
  const bales=new YardProps([
   {id:1,kind:'bale',x:bx,z:az,yaw:0,house:0,tone:0.5,field:true},
   {id:2,kind:'bale',x:openX,z:az,yaw:0,house:0,tone:0.5,field:true},
  ],terrain,true);
  // Give flat paved cell raw canopy 0 briefly before paved tile loads: without pending defer, it would wrongly cache field=1!
  const baleA=Math.round(624478-624400), baleB=Math.round(5103400-5103330);
  const savedBaleCanopy=canopy[baleB*S+baleA];
  canopy[baleB*S+baleA]=0;
  const cam=new THREE.PerspectiveCamera(); cam.position.set(bx,25,az); cam.updateMatrixWorld();
  bales.update(cam,0.1);
  assert.equal(bales.live[0].field,-1,'yard prop pending defer');
  assert.equal(bales.live[1].field,-1,'open field bale also defers while its mapped tile is pending');
  canopy[baleB*S+baleA]=savedBaleCanopy;
  // Before paved tile loads: raw canopy remains and lotAsphalt is unset.
  const pre=terrain.surfaceAt(ax,az);
  assert.equal(pre.lotAsphalt,undefined,'unloaded paved tile leaves lotAsphalt unset');
  assert.ok(pre.canopy>9,'unloaded paved tile leaves canopy intact');
  lotLayer.update(ax,az);
  await flush();
  // After paved tile loads: mapped lot clears canopy to 0, yet YardProps must reject the hay bale on the lot.
  bales.update(cam,0.6);
  assert.equal(bales.live[0].field,0,'yard prop lot reject');
  assert.equal(bales.live[1].field,1,'open field bale is accepted once tile loads');
  assert.equal(bales.active.some(l=>l.p.id===1),false,'yard prop lot reject: no bale active on paved lot');
  assert.equal(bales.active.some(l=>l.p.id===2),true,'open field bale remains active');
  const sAsphalt=terrain.surfaceAt(ax,az);
  assert.equal(sAsphalt.lotAsphalt,true,'paved lot asphalt contact');
  assert.equal(sAsphalt.lotGravel,undefined,'asphalt cell is not gravel');
  assert.equal(sAsphalt.canopy,0,'paved lot canopy clear');
  const sGravel=terrain.surfaceAt(gx,az);
  assert.equal(sGravel.lotGravel,true,'paved lot gravel contact');
  assert.equal(sGravel.lotAsphalt,undefined,'gravel cell is not asphalt');
  assert.equal(sGravel.canopy,0,'paved lot canopy clear');
  // Real coverAt class-4 water check (desktop path): groundClassAt is 0, coverAt is 4 -> lot must NOT apply or clear canopy.
  assert.equal(terrain.groundClassAt(624454-village[0],az),0,'real groundClassAt never returns class 4');
  assert.equal(terrain.coverAt(624454-village[0],az),4,'real coverAt returns class 4 water');
  const sWater=terrain.surfaceAt(624454-village[0],az);
  assert.equal(sWater.lotAsphalt,undefined,'paved lot water guard');
  assert.ok(sWater.canopy>9,'paved lot water guard');
  // Sea-height water guard on phone/touch path (coverPixels = null, coverAt returns 0).
  terrain.coverPixels=null;
  const sSea=terrain.surfaceAt(624456-village[0],az);
  assert.equal(sSea.lotAsphalt,undefined,'paved lot sea guard');
  assert.ok(sSea.canopy>9,'paved lot sea guard');
  terrain.coverPixels=coverImage;
  const sMineral=terrain.surfaceAt(624458-village[0],az);
  assert.equal(sMineral.mineral,true,'mineral priority preserved');
  assert.equal(sMineral.lotAsphalt,undefined,'mineral takes priority over lotAsphalt');
  const sRoad=terrain.surfaceAt(624462-village[0],az);
  assert.equal(sRoad.lotAsphalt,undefined,'native road keeps its own surface');
  terrain.cartRoads=true;
  const sEra=terrain.surfaceAt(ax,az);
  assert.equal(sEra.lotAsphalt,undefined,'1884 era ignores modern paved lots');
  assert.ok(sEra.canopy>9,'1884 era keeps raw canopy');
  terrain.cartRoads=false;
  // Real Vehicle with touch controls drives uphill off the 15 deg asphalt lot (was 0.00 m / brush before fix).
  const rig={root:new THREE.Group(),body:new THREE.Group(),wheels:{fl:new THREE.Group(),fr:new THREE.Group(),rl:new THREE.Group(),rr:new THREE.Group()},steer:{fl:new THREE.Group(),fr:new THREE.Group()},driverEye:new THREE.Object3D(),brakeLights:[]};
  const fakeRoads={roads:[],nearest:()=>null,deckHeight:()=>null,nameAt:()=>null};
  const v=new Vehicle(rig,terrain,fakeRoads,-0.2,CAR_SPEC);
  v.strongHelp=true; v.touchSpeedLimit=true;
  v.place(ax,az,0);
  for(let f=0;f<120;f++)v.update(1/60,{throttle:1,steer:0,handbrake:false,touch:true});
  assert.equal(v.surfaceName,'pavement','paved lot asphalt contact');
  assert.ok(Math.hypot(v.x-ax,v.z-az)>3,'paved lot asphalt contact: car drives uphill cleanly');
  assert.ok(v.speed*3.6>12,'paved lot asphalt contact: car accelerates uphill cleanly');
  // Real Vehicle on class-2 gravel lot resolves to gravel, not grass or brush.
  v.place(gx,az,0);
  v.update(1/60,{throttle:1,steer:0,handbrake:false,touch:true});
  assert.equal(v.surfaceName,'gravel','car gravel lot contact');
  // BikeRide also resolves asphalt and gravel lots cleanly.
  const bikeCtx={terrain:{cartRoads:false},roads:{deckHeight:()=>null},x:ax,z:az,y:25};
  assert.equal(BikeRide.prototype.surface.call(bikeCtx,sAsphalt).name,'pavement','paved lot asphalt contact');
  assert.equal(BikeRide.prototype.surface.call(bikeCtx,sGravel).name,'gravel','paved lot gravel contact');
  // Evicted tile clears lotAsphalt cleanly.
  lotLayer.update(30000,30000);
  assert.equal(terrain.surfaceAt(ax,az).lotAsphalt,undefined,'evicted paved tile clears lotAsphalt');
 }finally{
  globalThis.fetch=oldFetch;THREE.TextureLoader.prototype.load=oldTexLoad;lotLayer.texture.dispose();
 }
}
// Keep failing through enough attempts to prove the cap, not just the first retry.
let retryTime=0,retryReads=0;globalThis.fetch=async()=>{retryReads++;throw Error('controlled repeated failure');};console.warn=()=>{};
const retryLayer=new Paved(index,'test',[628151.016,5052750.5],()=>retryTime);
try{
 retryLayer.update(1621,1515);await flush();
 for(const expected of [1000,2000,4000,8000,16000,30000,30000,30000]){
  const entry=retryLayer.entries.values().next().value;assert.equal(entry.retryAt-retryTime,expected,'retry cap and schedule');
  const reads=retryReads;retryTime=entry.retryAt-1;retryLayer.update(1621,1515);await flush();assert.equal(retryReads,reads,'retry must wait for deadline');
  retryTime++;retryLayer.update(1621,1515);await flush();assert.equal(retryReads,reads+1);
 }
}finally{globalThis.fetch=oldFetch;console.warn=oldWarn;retryLayer.texture.dispose();}
// Keep the original four-fetch/stale-arrival/eviction regression as well.
const delayed=[];let inflight=0,maxInflight=0;
globalThis.fetch=url=>new Promise(resolve=>{inflight++;maxInflight=Math.max(maxInflight,inflight);delayed.push({done:false,release(){this.done=true;inflight--;resolve(new Response(new Uint8Array(16384).fill(1)));}});});
const names=[];for(let j=3;j<=9;j++)for(let i=3;i<=9;i++)names.push(`${i}_${j}.r8`);
const moving=new Paved({...index,origin:[0,0],tiles:names},'test',[0,0]);
try{
 moving.update(5*256,5*256);assert.equal(delayed.length,4);moving.update(7*256,7*256);assert.equal(delayed.length,4);
 for(let guard=0;moving.pending>0&&guard<20;guard++){for(const r of delayed)if(!r.done)r.release();await flush();}
 assert.equal(moving.pending,0);assert.ok(maxInflight<=4);assert.equal(moving.entries.size,25);assert.ok(moving.texture.image.data.every((v,i)=>v===(i%2?0:255)));
 // Retain a cold car across tile boundaries. The texture must stay
 // empty at the remote view, including after the last file arrives.
 moving.car={x:4*256,z:4*256};
 moving.update(100*256,100*256,true);
 for(let guard=0;moving.pending>0&&guard<10;guard++){for(const r of delayed)if(!r.done)r.release();await flush();}
 assert.ok(maxInflight<=4);
 assert.equal(moving.pending,0);
 assert.equal(moving.entries.size,9);
 for(const a of [-1,1])for(const b of [-1,1])assert.equal(moving.lotClassAt(4*256+a,4*256+b),1);
 assert.ok(moving.texture.image.data.every(v=>v===0));
 moving.update(100*256,100*256);assert.equal(moving.entries.size,0);assert.ok(moving.texture.image.data.every(v=>v===0));
}finally{globalThis.fetch=oldFetch;moving.texture.dispose();}
// A correction straddles a file-backed tile and a gap in the layer. The later cut reopens one cell.
{
 const localIndex={...index,origin:[11,101],tiles:['0_0.r8']},baked=new Uint8Array(16384).fill(1);
 const painted=new Paved(localIndex,'local',[11,101],undefined,[
  {surface:2,ring:[[261,101],[271,101],[271,97],[261,97]]},
  {surface:0,ring:[[263,101],[265,101],[265,99],[263,99]]},
 ]);
 const previous=globalThis.fetch,read=[];
 try{
  globalThis.fetch=async url=>{read.push(url);return new Response(baked);};
  assert.deepEqual([...(await painted.treeMask('0_0')).slice(124,128)],[1,2,0,2]);
  assert.deepEqual([...(await painted.treeMask('1_0')).slice(0,3)],[2,2,0]);
  assert.equal(await painted.treeMask('1_1'),null);
  for(const x of [255,2000,255]){
   painted.update(x,1);await flush();
   if(x===255)assert.deepEqual([249,251,253,255,257,259,261].map(x=>painted.lotClassAt(x,1)),[1,2,0,2,2,2,0]);
  }
  assert.ok(read.length>0&&read.every(url=>url==='local/paved/0_0.r8'));
  assert.ok(baked.every(v=>v===1));
  assert.deepEqual(localIndex.tiles,['0_0.r8']);
 }finally{globalThis.fetch=previous;painted.texture.dispose();}
}
// A gravel drive across a tile seam, then a paved apron laid over it.
// The mask used for vegetation and tyres still tests the exact centre.
{
 const origin=[100,1000], spec={...index,origin,tiles:['0_0.r8']};
 const lot=(surface,x0,y0,x1,y1,driveway=true)=>({surface,driveway,
  ring:[[100+x0,1000-y0],[100+x1,1000-y0],[100+x1,1000-y1],[100+x0,1000-y1]]});
 const paint=[lot(2,248.5,3,266,14.5),lot(1,253.5,4.5,259.5,8.5),
              lot(1,261,6.5,264.5,9.5),lot(0,249,9,252,12,false)];
 const layer=new Paved(spec,'samples',origin,undefined,paint);
 const store=globalThis.fetch;
 const bytes=new Uint8Array(16384);bytes.fill(1);
 try{
  globalThis.fetch=async ()=>new Response(bytes);
  const tree=await layer.treeMask('0_0');
  assert.equal(tree[2*128+124],2);
  for(const x of [255,2240,255]){
   layer.update(x,1);await flush();
   if(x!==255)continue;
   const pixel=(a,b)=>{
    const c=(a>>1)-128*layer.left,r=(b>>1)-128*layer.top,i=2*(r*640+c);
    return [layer.texture.image.data[i],layer.texture.image.data[i+1]];
   };
   assert.deepEqual(pixel(249,5),[64,191],'gravel over baked pavement');
   assert.deepEqual(pixel(253,5),[48,207],'ordered coverage at corner');
   assert.deepEqual(pixel(255,5),[191,64],'left of tile boundary');
   assert.deepEqual(pixel(257,5),[191,64],'right of tile boundary');
   assert.deepEqual(pixel(251,11),[0,0],'later grass cut');
   for(const [a,b,expected] of [[249,5,2],[253,5,2],[255,5,1],[257,5,1],[251,11,0],[257,15,0],[267,5,0]]){
    assert.equal(layer.lotClassAt(a,b),expected,'preserve centre class');
    const mask=await layer.treeMask((a>>8)+'_0');
    assert.equal(mask[(b>>1)*128+((a>>1)&127)],expected);
   }
  }
  // A later tile read can supply a different ground class. Retain the
  // uncovered corner from that load even after a separate tree request.
  layer.update(2240,1);
  bytes.fill(2);
  assert.equal((await layer.treeMask('0_0'))[0],2);
  bytes.fill(0);
  layer.update(255,1);await flush();
  const k=2*((2-128*layer.top)*640+124-128*layer.left);
  assert.deepEqual([...layer.pixels.slice(k,k+2)],[0,191],'underlying grass after eviction');
  assert.equal(layer.lotClassAt(249,5),2);
  layer.update(2240,1);bytes.fill(2);
  layer.update(255,1);await flush();
  assert.deepEqual([...layer.pixels.slice(k,k+2)],[0,255],'underlying gravel after eviction');
  // A diagonal straddling two rows and a point just inside the line.
  const ring=[[120,980],[128,976],[126,972],[118,976]];
  const up=new Paved({...spec,tiles:[]},'up',origin,undefined,[{surface:1,driveway:true,ring}]);
  const down=new Paved({...spec,tiles:[]},'down',origin,undefined,[{surface:1,driveway:true,ring:[...ring].reverse()}]);
  up.update(0,0);down.update(0,0);
  assert.ok(up.pixels.some(v=>v>0&&v<255),'diagonal needs partial coverage');
  assert.deepEqual(up.pixels,down.pixels,'orientation');
  const again=new Paved({...spec,tiles:[]},'join',origin,undefined,[lot(1,10,0,15,8),lot(1,15,0,20,8)]);
  again.update(0,0);
  assert.equal(again.pixels[2*(640*257+263)],255,'adjacent matching drives meet');
  const tip=new Paved({...spec,tiles:[]},'tip',origin,undefined,[lot(1,250,2,256.5,14)]);
  assert.equal(tip.lotClassAt(259,5),0,'outside class grid');
  assert.equal(await tip.treeMask('1_0'),null,'a subcell does not add a tree tile');
  tip.update(255,5);
  const offset=2*((2-128*tip.top)*640+128-128*tip.left);
  assert.equal(tip.pixels[offset],64,'draw the overhanging half metre');
  assert.equal(tip.lotClassAt(257,5),0);
  tip.update(1800,5);
  assert.equal(tip.lotClassAt(257,5),0,'no pending load after eviction');
  for(const p of [up,down,again,tip])p.texture.dispose();
 }finally { globalThis.fetch=store;layer.texture.dispose(); }
}
console.log('PASS paved web: default-on gate with paved=0 way out, committed shader pin, actual water guard, asymmetric RG atlas/world orientation with a gravel channel, 1 m laid edges, stall rows, mown verge, car fade and retry');
if(process.argv.includes('--mutations')){
 const results={};for(const [name,[,,,diagnostic]] of Object.entries(changes)){
  const r=spawnSync(process.execPath,['tools/run-node-check.mjs','tools/paved-web-check.mjs','--mutation',name],{cwd:root,encoding:'utf8'});
  assert.equal(r.status,1,name+' must fail assertions');assert.ok((r.stderr+r.stdout).includes(diagnostic),name+' expected diagnostic');results[name]={exit:r.status,diagnostic};console.log('KILLED',name,'exit',r.status,diagnostic);
 }
 const out=process.env.PAVED_EVIDENCE;if(out)writeFileSync(out+'/web-mutations.json',JSON.stringify(results,null,2)+'\n');
}
