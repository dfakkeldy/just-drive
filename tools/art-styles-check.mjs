// The art styles (web/src/art-style*.ts). A style replaces lines of the game's own shaders, found by their text, so this
// check runs the real `restyle` on the real shaders and looks for the old lines. If one is still there, somebody changed
// that line in the shader and the style silently stopped covering it: change art-style.ts to match.
// --mutations proves the cases can fail.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../web/package.json',import.meta.url)),{buildSync}=require('esbuild');
const dir=new URL('../web/src/',import.meta.url).pathname,read=f=>readFileSync(dir+f,'utf8');
const load=(text,file)=>{
  const code=buildSync({stdin:{contents:text,resolveDir:dir,loader:'ts',sourcefile:file},bundle:true,platform:'node',format:'cjs',write:false,logLevel:'error'}).outputFiles[0].text;
  const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);return m.exports;
};
const {STYLES}=load(read('art-styles.ts'),'art-styles.ts');
const {TERRAIN_FRAG,SEA_FRAG}=load(read('shaders.ts'),'shaders.ts'),{COAST_BLOCK_FRAG}=load(read('coast-block-shaders.ts'),'coast-block-shaders.ts');
const {CART_TERRAIN_FRAG}=load("export { CART_TERRAIN_FRAG } from './eras/cart-shaders';",'cart.ts');
const {FAR_LAND_FRAG}=load(read('far-land.ts')+'\nexport { FAR_LAND_FRAG };','far-land.ts');
const {FRAG:TALL_FRAG}=load(read('tall.ts')+'\nexport { FRAG };','tall.ts');
const {weatherTerrainFragment}=load(read('weather-surfaces.ts'),'weather-surfaces.ts');
const {NightShading}=load(read('night.ts'),'night.ts');
const grassAtNight={fragmentShader:load(read('grass.ts')+'\nexport {FRAG};','grass.ts').FRAG,uniforms:{}};
new NightShading({},false).applyGrass(grassAtNight);

// Match both ends of every clay-only substitution. Test the programs the game hands restyle after
// adding the night lamps, road cover and snow. The grass and land share the shadow lookup.
const claySwaps=[
  ['grass','paint *= mix(0.38, 1.48, sqrt(tip));','if (tip > 0.065) discard;'],
  ['grass','through * shade * tip * 0.65','through * shade * tip * 0.025'],
  ['grass','nightLight(vWorld, vNormal, 1.0)','nightLight(vWorld, vNormal, 0.0)'],
  ['both','lit += step(c.z - 0.00035, unpackRGBAToDepth','lit += 9.0 * w.x * w.y * step('],
  ['land','ring * (0.20 + 0.12 * vnoise(p * 11.0))','ring * 0.015'],
  ['land','vec3(0.170, 0.125, 0.070) * (0.8 + 0.4 * fine)','albedo = mix(albedo, mix(albedo, vec3('],
  ['land','float onRoad = 0.0;','float onRoad = 0.0, artStripe = 0.0;'],
  ['land','albedo = mix(albedo, gravel, shoulder * 0.85','albedo = mix(albedo, gravel, smoothstep(0.22, 0.76, shoulder)'],
  ['land','vec3 cell = crownCell(p / 5.5','return farForest(world, shares.x, shares.y, footprint);','vec3 treeColor(vec2 p,'],
  ['land','float ddx = dFdx(rsigned)','float ridges = (1.0 - step(','    if (wash > 0.5) {'],
  ['snow','vec3 snow = mix(snowLo, snowHi, fine * 0.56 + mid * 0.44);','float bank = groundCover * (1.0 - tree)'],
];
function clayShaders(restyle,style){
  const check=(kind,source)=>{
    const out=restyle(source,style);
    for(const [where,old,own,head] of claySwaps){
      if(where!=='both'&&kind!==where&&!(kind==='snow'&&where==='land'))continue;
      assert.ok((!head||source.includes(head))&&source.includes(old),'clay: missing game line '+old);
      assert.ok(!out.includes(old)&&out.includes(own),'clay: lost substitution '+old);
    }
    assert.equal(restyle(out,style),out,'clay: a second pass changed '+kind);
    return out;
  };
  const grass=check('grass',grassAtNight.fragmentShader);
  assert.ok(grass.includes('paint = vPaint *')&&grass.indexOf('if (tip > 0.065) discard;')<grass.indexOf('shade = sunShadow(vWorld)'),'short grass skips the shadow lookup');
  for(const source of [TERRAIN_FRAG,CART_TERRAIN_FRAG]){
    const land=check('land',source),snow=check('snow',weatherTerrainFragment(source,true,true));
    assert.match(land,/#ifdef LOW\s+return grove [^;]+;\s+#else[^#]+crownCell\(p \/ 34.0, off\);/,'no crown cells on a phone');
    assert.ok(land.includes('artStripe = mark * onRoad')&&land.includes('artStripe * artMood('),'reflective lane paint');
    const cover='albedo = mix(albedo, snow, snowMix);';
    assert.ok(weatherTerrainFragment(source,true,true).includes(cover)&&snow.includes('artStripe *= 1.0 - snowMix;\n    '+cover),'snow covers reflective stripes');
    assert.ok(snow.includes('winterCover * (isGravel + isTrackOrTrail) * onRoad')&&snow.includes('bank *= 1.0 - smoothstep('),'snow on gravel and on land');
  }
}

function choice(text){
  globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}};
  delete globalThis.document;
  const {artStyleChoice,artStyleFailed,ART_STYLES}=load(text,'art-style-choice.ts'),pick=(q,drive=true,saved=null)=>artStyleChoice(new URLSearchParams(q),drive,saved);
  assert.equal(pick(''),null,'nothing chosen is today\'s look');
  assert.equal(pick('',true,'poster'),'poster','a saved style');
  assert.equal(pick('style=tide',true,'poster'),'tide','the address wins');
  assert.equal(pick('style=today',true,'poster'),null,'style=today shows today\'s look once');
  assert.equal(pick('style=nothing'),null,'an unknown name');
  assert.equal(pick('style=poster',false,'poster'),null,'the mail game keeps its look');
  assert.equal(pick('daily=1&mode=explore&style=poster',true,'poster'),null,'Today\'s run is the mail game');
  globalThis.location={search:'?mode=explore&style=poster'};let went=null;const warn=console.warn;console.warn=()=>{};
  artStyleFailed(Error('test'),q=>{went=q;});console.warn=warn;
  assert.ok(went.startsWith('mode=explore'),'a lost file keeps the rest of the address');
  assert.equal(pick(went,true,'poster'),null,'a lost file leads to today\'s look, with no loop');
  assert.deepEqual(ART_STYLES.map(s=>s.id),Object.keys(STYLES),'every style has settings');
}

// three.js r170: the roller material in plant-art has instanceColor, but no vertex colour attribute.
// Test the actual guards added to <common> with each stage's defines, including the room programs.
function clayVaryings(common,vertex,fragment){
  const guards=[...common.matchAll(/^#(?:if|elif) (.+)\n#define (ART_\w+)\nvarying float (\w+);/gm)];
  assert.equal(guards.length,3,'the tree, wagon and house varyings');
  assert.equal(guards.length,(common.match(/varying /g)??[]).length,'check every new varying');
  const active=flags=>guards.find(([,condition])=>{
    const expression=condition.replace(/defined\((\w+)\)/g,(_,flag)=>flags.includes(flag)?'1':'0');
    assert.match(expression,/^[01!&|() ]+$/);
    return Function('return '+expression)();
  })?.[2];
  for(const [,,guard,name] of guards){
    assert.ok(vertex.includes(guard)&&vertex.includes(name+' =')&&fragment.includes(name),'both ends of '+name);
  }
  for(const [type,colour,want,...extra] of [
    ['LAMBERT','USE_COLOR','ART_PARTS'],['LAMBERT','USE_INSTANCING_COLOR','ART_PARTS'],
    ['LAMBERT','USE_BATCHING_COLOR','ART_PARTS'],['LAMBERT','',undefined],
    ['LAMBERT','USE_COLOR',undefined,'USE_MAP'],  // textured road signs have no house parts
    ['STANDARD','','ART_BODY'],['ART_TREE','USE_INSTANCING_COLOR','ART_FOLIAGE'],
  ]){
    const flags=type==='ART_TREE'?['LAMBERT',type]:[type,...extra];
    const vert=[...flags,colour],frag=[...flags,colour?'USE_COLOR':''];
    assert.equal(active(vert),want,type+' vertex '+colour);
    assert.equal(active(frag),want,type+' fragment '+colour);
    for(const side of [vert,frag])assert.equal(active([...side,'ART_ROOM']),undefined,'no clay inputs in a room');
  }
}

// Go through the installed hook. Calling restyle directly would miss a wrong ink flag at the call site.
function checkInk(THREE,ink){
  const compile=fragmentShader=>{
    const m=new THREE.ShaderMaterial({fragmentShader});
    m.onBeforeCompile(m);
    return m.fragmentShader;
  };
  for(const [name,source] of Object.entries({TERRAIN_FRAG,CART_TERRAIN_FRAG,SEA_FRAG,COAST_BLOCK_FRAG,FAR_LAND_FRAG,TALL_FRAG})){
    const f=compile(source);
    assert.ok(f.includes('artMisty('),name+' keeps the style in fog');
    assert.equal(f.includes('artFade(vWorld)'),ink,name+' ink in fog');
    if(!ink)assert.match(f,/gl_FragColor\s*=\s*vec4\([^;\n]+,\s*1\.0\);/,name+' stays opaque');
  }
  assert.ok(compile(grassAtNight.fragmentShader).includes('gl_FragColor = vec4(col, '+(ink?'0.0':'1.0')+');'),'grass alpha');
}

// Neither a renderer without log depth nor a touch device should turn on the Low clay shader by itself.
function checkOriginal(installArtStyle,THREE,id,low){
  const C=THREE.ShaderChunk,scene={},renderer={capabilities:{logarithmicDepthBuffer:false},getRenderTarget:()=>null,getContext:()=>({drawingBufferHeight:390})};
  installArtStyle(id,renderer,()=>({sunColor:{value:new THREE.Color(1,1,1)}}),low).air(scene);
  assert.equal(scene.fog.color.getRGB({}).b,0,id+' does not upload a phone pixel size');
  assert.doesNotMatch(C.common,/ART_NO_TREE_SNOW/);
  assert.doesNotMatch(C.fog_pars_fragment,/ART_FOLIAGE|projectionMatrix/);
  assert.doesNotMatch(C.opaque_fragment,/ART_FOLIAGE|ART_NO_TREE_SNOW|gl_FragCoord|h8 \* h8 \* h2/);
  checkInk(THREE,true);
}

function clayMaterials(text){
  const {installArtStyle,THREE,artTags,WALLS}=load(text+'\nexport { THREE, artTags, WALLS };','art-style.ts');
  const C=THREE.ShaderChunk,start=C.common.length;
  checkOriginal(installArtStyle,THREE,'village',false);
  const opaque=C.opaque_fragment;
  assert.match(opaque,/float sheen = pow\(/,'full detail keeps the original tree shader');
  assert.match(opaque,/gl_FragColor.a = 0\.00000;/,'the full-detail picture pass gets the tree ink');
  clayVaryings(C.common.slice(start),C.color_vertex,opaque);
  assert.equal(typeof artTags.wall,'function','clay sorts the original wall paint');
  const walls=[0xd9d2b7,0xe5e5dd,0xe8e7e0,0x969b99,0x82969f,0xa1483e];
  assert.equal(new Set(walls.map(hex=>artTags.wall(new THREE.Color(hex).toArray()))).size,6,'all six wall paints');
  const fallback=load(read('buildings.ts')+'\nexport {WALLS};','buildings.ts').WALLS;
  const paints=Object.values(fallback).flat().map(artTags.wall);
  assert.ok(WALLS.every((_,i)=>paints.includes(i)&&paints.filter(x=>x===i).length<=paints.length/3),'balanced fallback paints');
  assert.ok(fallback.barn.every(c=>WALLS[artTags.wall(c)]==='melon'),'red barns');
  assert.ok(opaque.includes('part = mod(label, 8.0)')&&opaque.includes('walls[clamp(int(floor(label / 8.0)), 0, 5)]'),'bounded wall group');
  assert.match(C.color_vertex,/artTreeHue = leafTint > 0\.5 \? instanceColor\.r [^;]+ : -1\.0;/,'wood stays out of the autumn palette');
  assert.match(opaque,/if \(artTreeHue < 0\.0\) \{\s+paint = mix\([^;]+;\s+\} else \{\s+vec3 leaf/,'wood and foliage have different paints');
  assert.match(opaque,/float frost = min\(artM\.w,[^;]+;\s+if \(artTreeHue < 0\.0\) frost \*= smoothstep\([^;]+vColor\.b - vColor\.r\);/,'pale bark stays warm in snow');
  const face=opaque.match(/if \(artKind == 6\.0 && vColor\.g > 0\.80\) \{[^}]*float nightFace = ([\d.]+) \+ [^;]+;\s+outgoingLight = mix\(outgoingLight, diffuseColor\.rgb, mix\(0\.92, nightFace, artM\.y\)\);/);
  assert.ok(face&&+face[1]>=0.45,'a sign face stays readable without headlights while backs and posts stay dark');
  const rgb=h=>'vec3('+new THREE.Color(h).toArray().map(n=>n.toFixed(5)).join(', ')+')',road=STYLES.village.road;
  assert.ok(opaque.includes(`if (artKind == 5.0) paint = paint.b < 0.5 ? ${rgb(road.yellow)} : ${rgb(road.white)};`),'measured lane colours');
  assert.match(opaque,/if \(artKind == 5\.0\) outgoingLight = mix\(outgoingLight, paint \* \(0\.48 \+ 0\.62 \* pool\), artM\.y\);/,'headlights affect stripe brightness only');
}

function clayPhone(text){
  const fresh=()=>load(text+'\nexport { THREE };','art-style.ts');
  const {installArtStyle,THREE}=fresh();
  const C=THREE.ShaderChunk,start=C.common.length,gl={drawingBufferHeight:390},scene={};
  let target=null;
  const renderer={capabilities:{logarithmicDepthBuffer:true},domElement:{height:780},getRenderTarget:()=>target,getContext:()=>gl};
  const live={sunColor:{value:new THREE.Color(1,1,1)},winterCover:{value:0},fogDensity:{value:0.0003}};
  installArtStyle('village',renderer,()=>live,true).air(scene);
  const {opaque_fragment:f,color_vertex:v}=C;
  clayVaryings(C.common.slice(start),v,f);
  assert.ok(v.includes('artTreeHue = leafTint > 0.5 ? instanceColor.r / max(instanceColor.g, 0.001) : -(vColor.r + 0.01);')&&f.includes('paint.r = -artTreeHue - 0.01;'),'even black bark stays below zero');
  assert.ok(f.includes('#if !defined(USE_EMISSIVEMAP) && !defined(ART_FOLIAGE)'),'skip the tag lookup for trees');
  assert.doesNotMatch(C.common,/#define ART_NO_TREE_SNOW/,'a clear live forecast can bring snow later');
  live.winterCover.value=0.7;
  const dry=fresh();
  dry.installArtStyle('village',renderer,()=>({...live,winterCover:undefined}),true).air({});
  assert.ok(dry.THREE.ShaderChunk.common.includes('#define ART_NO_TREE_SNOW')&&f.includes('#ifndef ART_NO_TREE_SNOW\n  float frost'),'skip frost only where snow is impossible');
  assert.ok(f.includes('#if defined(ART_FOLIAGE) && NUM_DIR_LIGHTS == 1 && NUM_SPOT_LIGHTS == 0 && NUM_POINT_LIGHTS == 0 && !defined(USE_SHADOWMAP)'),'only trees under a single unshadowed sun get the shortcut');
  assert.ok(f.includes(`float direct = artLum(artSun) * RECIPROCAL_PI * saturate(dot(normal, key));
  #else
  float direct = artLum(reflectedLight.directDiffuse / artOwn);
  #endif
  float occluded = clamp(dot(normal, key) - direct / max(artLum(artSun) * RECIPROCAL_PI, 0.001), 0.0, 1.0);`),'the same light pool at dusk and blocked sheen at night');
  assert.ok(C.fog_pars_fragment.includes('#ifdef ART_FOLIAGE\nuniform mat4 projectionMatrix;\n#endif'),'only trees declare the projection here');
  assert.match(f,/#ifdef ART_AIR\n[^#]*focal \/ projectionMatrix\[0\]\[0\], 1\.0\) - gl_FragCoord\.xy \* fogColor\.b[^#]*#endif/,'reconstruct the eye ray only with fog uniforms');
  assert.ok(f.includes('#ifdef ART_FOLIAGE\n  if (artThick(fogDensity) > 0.0) outgoingLight = artMisty(outgoingLight, 1.0 / gl_FragCoord.w, fogDensity, artM);\n  #else'),'only trees use perspective depth for mist');
  assert.ok(f.includes('float sheen = h8 * h8 * h2;')&&!f.includes('float sheen = pow('),'the same broad highlight without pow');
  assert.ok(f.includes('inversesqrt(max(dot(halfLight, halfLight), 1e-4))'),'finite opposing light and eye directions at mediump');
  assert.deepEqual(scene.fog.color.getRGB({}),{r:0.7,g:0,b:2/390},'one phone pixel, with the weather');
  gl.drawingBufferHeight=1170;
  assert.equal(scene.fog.clone().color.getRGB({}).b,2/1170,'a resized drawing buffer updates the ray');
  target={height:585};
  assert.equal(scene.fog.color.getRGB({}).b,2/585,'a render target has its own height');
  target=null;gl.drawingBufferHeight=0;
  assert.equal(scene.fog.color.getRGB({}).b,2,'a zero-height buffer still gives a finite pixel size');
  assert.doesNotMatch(f,/gl_FragColor\.a\s*\*?=/,'Save picture keeps the original material alpha');
  checkInk(THREE,false);
}

// Installing a style mutates ShaderChunk globally. Start each with a clean copy and a stale wall callback.
function otherMaterials(text){
  for(const id of ['poster','tide'])for(const low of [true,false]){
    const {installArtStyle,THREE,artTags}=load(text+'\nexport { THREE, artTags };','art-style.ts');
    const C=THREE.ShaderChunk,{color_vertex,color_pars_vertex}=C;
    artTags.wall=()=>2;
    checkOriginal(installArtStyle,THREE,id,low);
    assert.equal(artTags.wall,undefined,id+' clears the wall palette');
    assert.equal(C.color_vertex,color_vertex);assert.equal(C.color_pars_vertex,color_pars_vertex);
    assert.doesNotMatch(C.common+C.opaque_fragment,/artTreeHue|artHeight|artHousePart|ART_PARTS|nightFace/,id+' stays clay-free');
    assert.ok(C.opaque_fragment.includes('gl_FragColor.a *= exp('),id+' keeps its ink');
  }
}

function shaders(text){
  const lib=load(text+"\nexport { THREE }; export { Finish } from './finish';",'art-style.ts'),{restyle}=lib;
  clayShaders(restyle,STYLES.village);
  for(const [id,style] of Object.entries(STYLES)){
    const body=(source,head)=>{const i=source.indexOf(head);assert.ok(i>=0,`${id}: the shader lost ${head}`);return source.slice(i+head.length,i+head.length+600);};
    const land=restyle(TERRAIN_FRAG,style),sea=restyle(SEA_FRAG,style);
    // Each of these must exist in the shader and now hold the style's own text.
    for(const [source,head,own] of [
      [land,'vec3 skyAt(vec3 d) {','artSkyAt'],[land,'vec3 applyFog(vec3 col, vec3 world, vec3 cam) {','artFog'],
      [land,'vec3 groundColor(vec2 p, float cls, float big, float mid, float fine) {','artNoise'],
      [land,'vec3 leafColor(float r, float v, float turned, float dull, float red, float yel) {','vec3 c = mix(vec3('],
      [land,'vec3 farForest(vec2 p, float red, float yel, vec2 footprint) {','vec3 grove'],
      [land,'float vnoise(vec2 p) {',style.grain>0?'artGrain(p)':'return 0.5;'],
    ])assert.ok(body(source,head).includes(own),`${id}: ${head} is not in the style`);
    for(const head of ['vec3 waterColor(vec3 world, vec3 cam, float depthHint) {','vec3 waterColor(vec3 world, vec3 cam, float depthHint, float footprint) {'])
      assert.match(body(sea,head),/^\s*vec4 mood/,`${id}: the sea, ${head}`);
    if(style.clay)for(const water of [land,sea]){
      const axis=water.indexOf('vec2 axis = artWay('),loop=water.indexOf('for (int i = 0; i < 3; i++)',water.indexOf('float line = 0.0;'));
      assert.ok(axis>=0&&axis<loop,'the glint axis stays outside the loop');
    }
    assert.match(land,/vec3 inlandWaterColor\([^)]*\) \{\s*vec4 mood/,`${id}: lakes and rivers`);
    assert.ok(land.includes('surface = mix(vec3(')&&land.includes('mark'),`${id}: road paint`);
    assert.ok(body(land,'vec3 applyFog(vec3 col, vec3 world, vec3 cam) {').includes('artMisty('),`${id}: thick fog`);
    const shoulder=style.clay?'smoothstep(0.22, 0.76, shoulder)':'shoulder * 0.85';
    assert.ok(/gravel = [^\n]*mix\(0\.62, 0\.52, paved\)[^\n]*\n\s*albedo = mix\(albedo, gravel, /.test(land)&&land.includes('albedo = mix(albedo, gravel, '+shoulder),`${id}: road shoulders are darker`);
    assert.ok(/#ifdef ROAD_PAVEMENT\n\s*if \(rough < 0\.5\)[^\n]*\n#endif\n\s*gravel = [^\n]*paved/.test(land),`${id}: a rough stretch keeps its grassy verge, and only where rough exists`);
    assert.ok(land.includes('surface = mix(gravel, gravel * 0.72, track)')&&!/gravel = [^\n]*paved[^\n]*\n[^\n]*\n[^\n]*surface = mix\(gravel/.test(land)&&land.indexOf('mix(0.62, 0.52, paved)')>land.indexOf('surface = mix(gravel, gravel * 0.72, track)'),`${id}: a gravel road's own surface is not darkened with its shoulder`);
    assert.ok(land.includes('vec3 col = artShade('),`${id}: land light`);
    assert.ok(!land.includes('albedo * light *'),`${id}: old land light`);
    const grass=restyle(read('grass.ts'),style),rock=restyle(COAST_BLOCK_FRAG,style),far=restyle(read('far-land.ts'),style);
    assert.ok(grass.includes(style.print?'applyFog(artUnlit(artShade(':'applyFog(artShade(')&&grass.includes('vec4(col, 0.0)'),`${id}: grass`);
    assert.ok(rock.includes('applyFog(artShade('),`${id}: shore rocks`);
    assert.ok(far.includes('vec3 silhouette = art_far('),`${id}: far land`);
    const cart=restyle(TERRAIN_FRAG.replaceAll(' * roadPaint',''),style);
    assert.ok(cart.includes('mark = smoothstep('),`${id}: the 1884 roads`);
    assert.equal(restyle(land,style),land,'a second pass changes nothing');assert.equal(restyle(cart,style),cart,'a second pass changes nothing in 1884');
    assert.equal(restyle('void main() {}',style),'void main() {}','an unknown shader is left alone');
  }
  poster(lib);
}

// Load the shader strings, including template substitutions and the game's weather patch.
const shader=(file,key='FRAG')=>load(read(file)+`\nexport { ${key} };`,file)[key];
const printSources={land:TERRAIN_FRAG,sea:SEA_FRAG,snow:weatherTerrainFragment(TERRAIN_FRAG,true,false),
  grass:shader('grass.ts'),coast:COAST_BLOCK_FRAG,far:shader('far-land.ts','FAR_LAND_FRAG')};
const beacons=[shader('tall.ts'),shader('far-turbines.ts')];
const {WALLS,ROOFS}=load(read('buildings.ts')+'\nexport { WALLS, ROOFS };','buildings.ts');
const {nightPalette,townLight}=load(read('night-rules.ts'),'night-rules.ts');
// The optional last flag marks a search string that survives the swap (a function header or a varying).
const printSwaps=[
  ['canopy','land','vec3 treeColor(vec2 p, vec2 world, float big, float dist, vec2 footprint) {','return farForest(world, shares.x, shares.y, footprint);',true],
  ['snow','snow','vec3 snow = mix(snowLo, snowHi, fine * 0.56 + mid * 0.44);','float drift = 0.52 * artNoise('],
  ['low cliffs','land','albedo = mix(albedo, rock, w.x);','artLum(rock)'],
  ['gypsum','land','albedo = mix(albedo, gypsum, w.x);','artLum(gypsum)'],
  ['quarry','land','albedo=mix(albedo,gypsum,w.x);','artLum(gypsum)'],
  ['gravel tracks','land','float track = smoothstep(0.55, 0.15, abs(rdist - rhalf * 0.5));','float track = 1.0 - smoothstep(0.26, 0.37 + aa,'],
  ['washboard','land','surface *= 1.0 - 0.30 * (1.0 - crest)','surface *= 1.0 - 0.06 * (1.0 - crest)'],
  ['shore glint','land','skyColor * 0.45 + sunColor * 0.06, edge * broken * 0.4','art_glint(artMood(sunColor, skyColor)), edge * 0.85'],
  ['grass tips','grass','paint *= mix(0.38, 1.48, sqrt(tip));','paint *= mix(0.82, 1.07, step(0.67, tip));'],
  ['grass translucency','grass','light += sunColor * vec3(0.9, 0.72, 0.36) * through * shade * tip * 0.65;',''],
  ['grass before fog','grass','applyFog(paint * light, vWorld, cameraPosition)','applyFog(artUnlit(artShade(paint'],
  ['shore block tag','coast','varying float vFoot;','artLum(mineral)',true],
  ['shore block light','coast','applyFog(mineral*light,vWorld,cameraPosition)','applyFog(artShade(mix('],
];

function poster({installArtStyle,restyle,THREE,Finish}){
  const style=STYLES.poster,out=Object.fromEntries(Object.entries(printSources).map(([k,v])=>[k,restyle(v,style)]));
  for(const [name,key,from,to,keep] of printSwaps){
    assert.ok(printSources[key].includes(from),'poster source: '+name);
    if(to)assert.ok(out[key].includes(to),'poster replacement: '+name);
    if(!keep)assert.ok(!out[key].includes(from),'poster kept old '+name);
  }
  assert.ok(out.snow.includes('cover = mix(cover, mix(groundCover, roadCover, onRoad), isGravel);'),'snow cover follows the whole gravel edge');
  // With no fine grain the raw stone is halfway between the two colours in shaders.ts. Check the sunlit
  // open road and wheel tracks after the 85% ink mix, before shadows and the screen curve.
  const gravel=out.land.match(/surface = mix\(surface, vec3\(([\d., ]+)\) \* clamp\(artLum\(surface\) \/ 0\.2, 0\.45, 1\.15\), 0\.85\)/)?.[1];
  assert.ok(gravel&&out.land.includes(`gravel = vec3(${gravel}) * mix(0.62, 0.52, paved)`),'road and shoulder use the same stone');
  const ink=gravel.split(',').map(Number),stone=[0.25,0.225,0.19],light=(0.2126*stone[0]+0.7152*stone[1]+0.0722*stone[2])/0.2;
  for(const [track,hex] of [[1,0xb5915f],[0.72,0x9f7e52]]){
    const colour=new THREE.Color(hex).toArray();
    const road=stone.map((v,i)=>2.6*track*(0.15*v+0.85*ink[i]*light));
    assert.ok(road.every((v,i)=>Math.abs(v-colour[i])<0.025&&v>2.6*ink[i]*0.62*light),'poster gravel is ochre and brighter than the shoulder');
  }
  for(const key of ['land','sea','snow','coast','far']){
    assert.ok(out[key].includes(`#if !defined(MIRROR) && NUM_CLIPPING_PLANES == 0\n  gl_FragColor.a = ${style.ink.land.toFixed(5)};`),'poster outline mask: '+key);
  }

  // Compile through the material hook. The real beacons also have a solid tower branch, so exercise a
  // transparent shader with the exact same output as land to prove the material guard independently.
  let target=null;
  const renderer={capabilities:{},getRenderTarget:()=>target,setRenderTarget:t=>{target=t;},getDrawingBufferSize:v=>v.set(800,450)};
  const art=installArtStyle('poster',renderer,()=>({}),false);
  const compile=(fragmentShader,transparent=false,name='',uniforms={})=>{
    const material=new THREE.ShaderMaterial({transparent,name}),program={fragmentShader,vertexShader:'',uniforms};
    material.onBeforeCompile(program,renderer);return program.fragmentShader;
  };
  const outputs=code=>code.match(/gl_FragColor[^;]*;/g);
  for(const source of beacons){
    const lit=compile(source,true);
    assert.ok(lit.includes('#ifdef BEACON')&&lit.includes('artMisty(')&&lit.includes(', alpha);'),'beacon keeps fog and lamp alpha');
    assert.deepEqual(outputs(lit),outputs(source),'beacon alpha changed');
  }
  assert.deepEqual(outputs(compile(TERRAIN_FRAG,true)),outputs(TERRAIN_FRAG),'no outline mask on a transparent material');
  for(const elevation of [-8,-22]){
    const night=nightPalette(elevation,true),u={nightGlow:{value:night.glow},nightStars:{value:0},nightTown:{value:new THREE.Vector4()}};
    const sky=compile('',false,'night sky',u);
    assert.ok(sky.includes('mood.y * artMoon * mix(0.085')&&sky.includes('max(cos(asin(clamp(d.y,'),'moon cover and star spacing');
    for(const km of [0,5])for(const cover of [1,0.1,0]){
      const town=townLight(1000*km,10);
      u.nightTown.value.z=town.glow*night.level;u.nightStars.value=night.stars*cover*town.stars;
      assert.ok(Math.abs(u.artMoon.value-night.stars*cover)<1e-6,'clouds dim the moon, street lamps do not');
    }
  }
  assert.ok(THREE.ShaderChunk.common.includes('m.x * mix(0.68, 0.24, m.z)), m.w)'),'dusk tints winter light even under cloud');
  assert.ok(THREE.ShaderChunk.opaque_fragment.includes('mix(artCol, artBase, (0.15 + 0.63 * lit) * clearDay)'),'car keeps the dusk light');
  posterPaint(THREE,style.print.inks);

  // Finish chooses the last pass. Run its real draw order with a renderer that records the shader at each target.
  for(const [low,options,last] of [[false,{samples:0},'smooth'],[false,{samples:0,smooth:false},'final'],[false,{samples:4},'final'],[true,{samples:0},'final']]){
    const printed=[];
    renderer.render=scene=>{
      const material=scene.children[0]?.material;
      if(!material)return;
      const program={fragmentShader:material.fragmentShader,vertexShader:material.vertexShader,uniforms:material.uniforms};
      material.onBeforeCompile(program,renderer);
      const code=program.fragmentShader;
      if(!code.includes('float tooth ='))return;
      assert.equal(target,null,'paper belongs only on the canvas');
      assert.ok(code.includes('float artHash(')&&code.indexOf('float tooth =')<code.indexOf('outColor = vec4(col, 1.0);'),'paper hash and output');
      material.onBeforeCompile(program,renderer);
      assert.ok(code===program.fragmentShader,'one paper layer after a second compile');
      printed.push(code.includes('uniform vec2 uGrain;')?'smooth':'final');
    };
    new Finish(renderer,'on',low,false,null,options,art).render(new THREE.Scene(),new THREE.PerspectiveCamera());
    assert.deepEqual(printed,[last],'one paper layer in the last pass');
  }
}

function posterPaint(THREE,inks){
  // Run the generated scalar tests on linear paints. Only the declaration and vec3 constructor need adapting.
  const rules=THREE.ShaderChunk.common.match(/vec3 ink = [\s\S]*?(?=return mix\(c, ink,)/)?.[0];
  assert.ok(rules,'poster ink choices');
  const pick=new Function('paint','l','vec3','max',rules.replace('vec3 ink =','let ink =')+'return ink;');
  const rgb=(r,g,b)=>new THREE.Color(r,g,b).getHex();
  for(const [name,paint,want] of [
    ['barn',WALLS.barn[0],'red'],['painted red','#a04438','red'],['shed',WALLS.shed[2],'red'],['roof',ROOFS[4],'red'],
    ['post',0x766046,'timber'],['warehouse',WALLS.large[1],'slate'],...['red','orange','gold','slate','timber','teal','aqua'].map(k=>[k,inks[k],k]),
  ]){
    const c=Array.isArray(paint)?new THREE.Color(...paint):new THREE.Color(paint);
    assert.equal(pick(c,0.2126*c.r+0.7152*c.g+0.0722*c.b,rgb,Math.max),inks[want],'poster paint: '+name);
  }
}

/** Today's look must not load a byte of a style: main.ts may reach art-style.ts only through an import on demand. */
function onDemand(main){
  for(const file of ['art-style','art-styles'])for(const m of main.matchAll(new RegExp(`^import (?!type ).*'\\./${file}'`,'gm')))assert.fail('static import: '+m[0]);
  assert.match(main,/ART \? await import\('\.\/art-style'\)/);
  assert.match(main,/m\.installArtStyle\(ART!, renderer, \(\) => shared as unknown as ArtLight, LOW\)/,'pass the actual detail choice to the style');
  assert.match(main,/^artTags\.on = ART !== null;$/m,'labels only in a style');
  const {artTags,artTag,ART_TAG,tagMailCar}=load(read('art-tags.ts'),'art-tags.ts'),m={emissive:{hex:0,setHex(h){this.hex=h;}}};
  artTag(m,'car');assert.equal(m.emissive.hex,0,'today\'s look gets no label');
  artTags.on=true;artTag(m,'car');assert.equal(m.emissive.hex,ART_TAG.car,'a style labels the car');artTags.on=false;
  for(const [file,kind] of [['buildings.ts','building'],['landmarks.ts','landmark'],['ambient-traffic.ts','traffic'],['road-paint.ts','lanePaint'],['road-signs.ts','sign']])assert.ok(read(file).includes(`'${kind}')`),`${file} labels its ${kind}`);
  assert.ok(read('car-switch.ts').includes('return artTags.on ? tagMailCar(buildCar(mailTrim, cleanText)) : buildCar(mailTrim, cleanText);'),'the mail car is labelled only in a style');
  const paint=(name)=>({name,emissive:{hex:0,setHex(h){this.hex=h;}}}),body=paint('Body paint'),glass=paint('Glass');
  const car={root:{traverse(f){f({material:[body,glass]});f({});}}};
  tagMailCar(car);assert.equal(body.emissive.hex,0,'no label on the car in today\'s look');
  artTags.on=true;tagMailCar(car);artTags.on=false;assert.equal(body.emissive.hex,ART_TAG.car,'a style labels the car\'s paint');assert.equal(glass.emissive.hex,0,'and nothing else');
  const {outputFiles}=buildSync({stdin:{contents:"import { ART } from './art-style-choice';\nif (ART) import('./art-style');",resolveDir:dir,loader:'ts'},bundle:true,splitting:true,format:'esm',outdir:'/unused',write:false,external:['three']});
  const first=outputFiles.find(f=>f.path.endsWith('stdin.js')).text;
  assert.ok(!first.includes('artMood')&&!first.includes('conifer'),'style text or settings are in the first download');
}

function phone(text){
  const {finishChoice}=load(text,'finish-choice.ts'),at=(low,q='',touch=low)=>finishChoice(new URLSearchParams(q),touch,low,true,true);
  assert.equal(at(false).mode,'on','a computer draws the outline');assert.equal(at(false).clouds,false,'a style draws its own clouds');
  assert.equal(finishChoice(new URLSearchParams(),false,false,false,true).mode,'on','the finish switch does not take the outline away');
  assert.equal(at(false,'',true).mode,null,'touch at full detail has no pass either: it can fall back to Low without a new page');
  assert.equal(at(false,'finish=0').mode,null,'finish=0');assert.equal(at(false,'finish=0').canvasSamples,true,'finish=0 keeps the canvas edge samples');
  for(const q of ['finish=2&clouds=1','finish=ao&clouds=1','clouds=1'])assert.equal(at(true,q).clouds,false,'real clouds in a style: '+q);
  assert.equal(at(true).mode,null,'a phone has no room for the pass');assert.equal(at(true,'finish=1').mode,'on','finish=1 shows it there');
}

const three=readFileSync(new URL('../web/node_modules/three/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js',import.meta.url),'utf8');
assert.ok(three.includes('vec3 CustomToneMapping( vec3 color ) { return color; }'),'three.js changed the tone curve\'s place');
const final=read('finish.ts');assert.ok(final.includes('  col = aces(col);'),'finish.ts: the tone curve line');
const places=JSON.parse(readFileSync(new URL('./art-style-places.json',import.meta.url),'utf8'));
assert.deepEqual(Object.keys(places),['village','cliffs','strait','road','night'],'the five places');
for(const q of Object.values(places))assert.ok([...new URLSearchParams(q).keys()].some(k=>k==='cam'||k==='road'),'a place needs a camera or a road: '+q);
/** buildings.ts says what each corner of a house is, in a style only. Glass, trim and siding share paints with walls. */
function houseParts(text){
  const code=buildSync({stdin:{contents:text+"\nexport { artTags, ART_PART } from './art-tags';",resolveDir:dir,loader:'ts',sourcefile:'buildings.ts'},bundle:true,platform:'node',format:'cjs',write:false,logLevel:'error'}).outputFiles[0].text;
  const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);
  const {Buildings,artTags,ART_PART}=m.exports;
  const b={id:1,buildingId:1,x:10,y:10,length:9,width:7,axisDeg:20,ground:5,eave:5,ridge:8,roof:'gable',kind:'house',confidence:1,footprint:[[5,6],[15,6],[15,14],[5,14]]};
  const make=on=>{artTags.on=on;try{return new Buildings([b],[0,0],1,0,{}).mesh.geometry;}finally{artTags.on=false;}};
  assert.equal(make(false).getAttribute('artPart'),undefined,'today\'s houses carry no part label');
  const g=make(true),p=g.getAttribute('artPart');
  assert.ok(p&&p.count===g.getAttribute('position').count,'every corner has a part');
  const n=[0,0,0,0,0];for(const v of p.array)n[v]++;
  for(const k of ['wall','trim','pane','roof'])assert.ok(n[ART_PART[k]]>0,'a house has '+k);
  assert.ok(n[ART_PART.other]<0.15*p.count,"most of a house is labelled (doors, foundations and chimneys are other): "+JSON.stringify(n));
  // A style's paint group rides on every wall corner, courses and battens included, and stays within 0 to 5.
  const grouped=k=>{artTags.wall=()=>k;try{const a=make(true).getAttribute('artPart').array,c=new Map();for(const v of a)c.set(v,(c.get(v)||0)+1);return c;}finally{delete artTags.wall;}};
  const g3=grouped(3),g9=grouped(9);
  assert.equal(g3.get(ART_PART.wall+24),n[ART_PART.wall],'every wall corner carries the paint group');
  assert.ok(!g3.has(ART_PART.wall),'no wall corner is left without its group');
  assert.equal(g9.get(ART_PART.wall+40),n[ART_PART.wall],'a paint group is capped at 5');
  assert.equal(grouped(NaN).get(ART_PART.wall),n[ART_PART.wall],'a group that is not a number is group 0, still a wall');
}
/** The real install, with three.js: fog, snow and night reach ordinary materials, labels decode, outlines fade in fog. */
function engine(text){
  const E=load(text+"\nexport { ShaderChunk, FogExp2, Color } from 'three';",'art-style.ts');
  const u=v=>({value:v}),live={sunDir:u(new E.Color()),sunColor:u(new E.Color(0,0,0)),skyColor:u(new E.Color()),time:u(0),fogDensity:u(0.0003),winterCover:u(0.7)};
  const fin=E.installArtStyle('poster',{},()=>live,false),C=E.ShaderChunk,scene={};
  assert.ok(C.fog_pars_fragment.includes('#define ART_SNOW fogColor.r'),'fog carries the snow');
  assert.match(C.fog_fragment,/^#ifndef ART_AIR\n/,'a style draws its own mist');
  assert.match(C.opaque_fragment,/#elif defined\(ART_AIR\)\n\/\/ Plain unlit/,'unlit things, see-through ones too (desktop wires), get night and mist');
  assert.ok(C.opaque_fragment.includes('artMisty(outgoingLight, vFogDepth, fogDensity, artM)'),'lit things get mist');
  assert.ok(C.opaque_fragment.includes('gl_FragColor.a *= exp(-vFogDepth * artThick(fogDensity))'),'an outline fades in fog');
  assert.match(C.opaque_fragment,/#ifndef USE_EMISSIVEMAP\n\s*bvec3 on[^\n]*\n\s*if \([^\n]*any\(on\) && !all\(on\)\)/,'a glow map or a grey glow is never a label');
  fin.air(scene);const fog=scene.fog;
  assert.ok(fog instanceof E.FogExp2,'the drive gets the squared fog');
  assert.equal(fog.density,0.0003,'the fog is the game\'s own');live.fogDensity.value=0.0001;assert.equal(fog.density,0.0001,'and follows it');
  fog.density=5;assert.equal(fog.density,0.0001,'a write to the density is ignored');assert.equal(fog.clone().density,0.0001,'a copy follows the game too');
  const rgb=fog.color.getRGB({});assert.deepEqual([rgb.r,rgb.g],[0.7,1],'snow cover and full night');
  live.sunColor.value=new E.Color(1,1,1);assert.equal(fog.color.getRGB({}).g,0,'no night in the sun');
  // Every label decodes to its own kind, read the way the shader reads it (linear colour).
  const {ART_TAG}=load(read('art-tags.ts'),'art-tags.ts'),want={building:1,landmark:2,car:3,traffic:4,lanePaint:5,sign:6};
  for(const [kind,hex] of Object.entries(ART_TAG)){
    const c=new E.Color().setHex(hex),ch=[c.r,c.g,c.b],on=ch.map(x=>x>0.0001);
    assert.ok(ch.every(x=>x===0||(x>0.0001&&x<0.0006)),kind+': a label is too faint to see and above the cut');
    const got=on[0]&&on[1]?4:on[1]&&on[2]?5:on[0]&&on[2]?6:on[0]?1:on[1]?2:3;
    assert.ok(on.some(Boolean)&&!on.every(Boolean)&&got===want[kind],kind+' decodes as '+got);
  }
  // Land, rocks, sea, far hills and towers: an outline fades in fog there too.
  const {STYLES:S}=load(read('art-styles.ts'),'art-styles.ts');
  for(const [name,src] of [['land',TERRAIN_FRAG],['sea',SEA_FRAG],['rocks',COAST_BLOCK_FRAG],['far land',read('far-land.ts')],['towers',read('tall.ts')]]){
    const out=E.restyle(src,S.poster);assert.ok(out.includes('artFade(vWorld)')&&!/gl_FragColor\s*=\s*vec4\([^;\n]+,\s*1\.0\);/.test(out),name+': its outline fades in fog');
  }
}
const parts=[[choice,read('art-style-choice.ts')],[shaders,read('art-style.ts')],[onDemand,read('main.ts')],[phone,read('finish-choice.ts')],[houseParts,read('buildings.ts')],[engine,read('art-style.ts')],[clayMaterials,read('art-style.ts')],[otherMaterials,read('art-style.ts')],[clayPhone,read('art-style.ts')]];
for(const [test,text] of parts)test(text);
console.log('PASS art-styles: choice, every replaced shader line, loaded on demand, no pass on a phone');
if(process.argv.includes('--mutations')){
  for(const [name,part,from,to,after=''] of [
    ['mail game gets a style',0,"if (!drive || params.get('daily') === '1') return null;","if (params.get('daily') === '1') return null;"],
    ['Today\'s run gets a style',0," || params.get('daily') === '1'",''],
    ['saved style ignored',0,": saved)",": null)"],
    ['lost file loops',0,"query.set('style', 'today')","query.delete('style')"],
    ['land light lost',1,"swap('  vec3 col = albedo * light","swap('  vec3 col = albedo  * light"],
    ['lakes lost',1,"'vec3 inlandWaterColor(","'vec3 inlandWaterColour("],
    ['roads lost',1,"onRoad * roadPaint);', ","onRoad * roadPaints);', "],
    ['1884 roads lost',1,"surface, onRoad);'","surface, onRoads);'"],
    ['roads coloured twice',1," && !out.includes('float most = max(surface.r, surface.g)')",''],
    ['shoulders lost',1,"swap('    albedo = mix(albedo, gravel, shoulder * 0.85',","swap('    albedo = mix(albedo, gravel, shoulder  * 0.85',"],
    ['rough verges turned to gravel',1,'`#ifdef ROAD_PAVEMENT\\n    if (rough < 0.5)','`#ifdef ROAD_PAVEMENT\\n    if (true)'],
    ['rough used without pavement',1,'`#ifdef ROAD_PAVEMENT\\n    if (rough < 0.5)','`#if 1\\n    if (rough < 0.5)'],
    ['gravel roads darkened with the shoulder',1,"swap('    albedo = mix(albedo, gravel, shoulder * 0.85',","swap('    surface = mix(gravel, gravel * 0.72, track);',"],
    ['see-through wires keep no night',5,'#elif defined(ART_AIR)\n','#elif defined(ART_AIR) && defined(OPAQUE)\n'],
    ['thin fog',1,'return artMisty(col, dist, fogDensity, mood);`','return col;`'],
    // Some clay swaps share their anchor with a shared or Poster swap. Mutate the clay block's own swap.
    ...claySwaps.map(([where,old,,head])=>['clay '+where+' lost '+old,1,head??old,'missing '+(head??old),'  if (s.clay) {\n']),
    ['one clay wall paint',6,'WALLS.indexOf(clayWall(paint))','0'],
    ['wall groups mistaken for roles',6,'part = mod(label, 8.0)','part = label'],
    ['wall labels leak to other styles',7,'else delete artTags.wall;',''],
    ['clay inputs leak to another style',7,'if (s.clay) {\n    artTags.wall','if (true) {\n    artTags.wall'],
    ['night sign face goes dark',6,'nightFace = 0.54','nightFace = 0.0'],
    ['sign backs glow',6,' && vColor.g > 0.80',''],
    ['measured lane colours swapped',6,'5.0) paint = paint.b <','5.0) paint = paint.b >'],
    ['lane stripe loses night response',6,'5.0) outgoingLight = mix','4.0) outgoingLight = mix'],
    ['bark gets foliage paint',6,'leafTint > 0.5 ? instanceColor','leafTint < 0.5 ? instanceColor'],
    ['frost on warm bark',6,'vColor.b - vColor.r','vColor.b + vColor.r'],
    ['unbounded clay wall array',6,'clamp(int(floor(label / 8.0)), 0, 5)','int(floor(label / 8.0))'],
    ['pink fallback barns',6,"if (red > 0.018) return 'melon';","if (red > 0.018) return 'rose';"],
    ['mismatched instanced rollers',6,' || defined(USE_INSTANCING_COLOR)',''],
    ['mismatched batch colours',6,' || defined(USE_BATCHING_COLOR)',''],
    ['textured Lambert gets house parts',6,'defined(LAMBERT) && !defined(USE_MAP)','defined(LAMBERT)'],
    ['room retains wagon input',6,'!defined(ART_ROOM) && defined(STANDARD)','defined(STANDARD)'],
    ['room retains tree input',6,'!defined(ART_ROOM) && defined(ART_TREE)','defined(ART_TREE)'],
    ['winter trails stay warm',1,'winterCover * (isGravel + isTrackOrTrail)','winterCover * isGravel'],
    ['hidden paint glows through snow',1,"swap('albedo = mix(albedo, snow, snowMix);'","swap('albedo = mix(albedo, snow, missing);'"],
    ['glint axis lost',1,'vec2 axis = artWay(','vec2 axis = missing('],
    ['grain kept',1,"float vnoise(vec2 p) { return ${","float vnoise(vec2 p) { return artGrain(p) + ${"],
    ['far land lost',1,"swap('vec3 silhouette","swap('vec3  silhouette"],
    ['one sea lost',1,"depthHint, float footprint) {'","depthHint, float foot) {'"],
    ['grass outlined',1,"'gl_FragColor = vec4(col, 0.0);'","'gl_FragColor = vec4(col, 1.0);'"],
    // Village swaps some of the same lines first. Mutate the Poster's own swap.
    ...printSwaps.map(([name,,from])=>['poster lost '+name,1,from,from.replace(/[\s(]/,'$& '),'  if (s.print) {\n']),
    ['poster ignores transparency',1,'if (s.print && transparent) return out;',''],
    ['poster loses material flag',1,'restyle(shader.fragmentShader, s, this.transparent,','restyle(shader.fragmentShader, s, false,'],
    ['poster land outlined',1,"swap('#include <tonemapping_fragment>'","swap('#include  <tonemapping_fragment>'"],
    ['poster bank fades early',1,'roadCover, onRoad), isGravel)','roadCover, onRoad), bank)'],
    ['poster dark grass after fog',1,'applyFog(${blade},','applyFog(${grass},'],
    ['poster misses smoothing pass',1,"includes('uniform vec2 uGrain;')","includes('uniform float uGrain;')"],
    ['poster misses paper hash',1,"shader.fragmentShader.replace('void main() {'","shader.fragmentShader.replace('void main(void) {'"],
    ['poster misses paper output',1,".replace('  outColor = vec4(col, 1.0);'",".replace('  outColor = vec4(col, 1.);'"],
    ['poster loses paper without smoothing',1,"includes('float artInk(float here)')","includes('float lostInk(float here)')"],
    ['poster prints before smoothing',1,' && renderer.getRenderTarget() === null',''],
    ['poster doubles the paper',1,"if (shader.fragmentShader.includes('float tooth =')) return;",''],
    ['poster daylight roof at dusk',1,'(0.15 + 0.63 * lit) * clearDay','(0.15 + 0.63 * lit) * (1.0 - artM.y)'],
    ['poster pale gravel',1,'vec(hex, 1 / LAND_GAIN)','vec(s.print && hex === s.road.gravel ? 0xe3b578 : hex, 1 / LAND_GAIN)'],
    ['poster moon through cloud',1,'mood.y * artMoon * mix(0.085','mood.y * mix(0.085'],
    ['poster moon dims in town',1,'nightStars.value / town','nightStars.value'],
    ['poster daylight at winter dusk',1,'m.x * mix(0.68, 0.24, m.z)','0.0'],
    ['poster stars bunch overhead',1,' * max(cos(asin(clamp(d.y, -1.0, 1.0))), 0.15)',''],
    ['poster misses red roofs',1,'paint.g < 0.34 * paint.r','paint.g < 0.29 * paint.r'],
    ['poster orange barn',1,'paint.b < 0.45 * paint.g','paint.b < 0.85 * paint.g'],
    ['poster red signal orange',1,'paint.b < 0.45 * paint.g','paint.b < 0.20 * paint.g'],
    ['poster turns slate teal',1,'max(paint.g, paint.b) > 2.35','max(paint.g, paint.b) > 1.65'],
    ['labels in today\'s look',2,'artTags.on = ART !== null;','artTags.on = true;'],
    ['siding not labelled',4,'const course: RGB = sameRole([wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95], wall);','const course: RGB = [wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95];'],
    ['siding loses the paint group',4,'const course: RGB = sameRole([wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95], wall);','const course: RGB = as([wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95], ART_PART.wall);'],
    ['paint group not capped',4,'Math.min(5, ','Math.min(9, '],
    ['labels in today\'s houses',4,'const part: number[] | null = artTags.on ? [] : null','const part: number[] | null = []'],
    ['style always loaded',2,"import { ART, ART_OFFERED","import { STYLES } from './art-styles';\nimport { ART, ART_OFFERED"],
    ['phone signal inverted',2,'as ArtLight, LOW)','as ArtLight, !LOW)'],
    ['land outlines stay in fog',5,"'gl_FragColor = vec4($1, artFade(vWorld));'","'gl_FragColor = vec4($1, 1.0);'"],
    ['the fog stops following the game',5,"get: () => live().fogDensity.value as number","get: () => 0.0003"],
    ['a grey glow taken for a label',5,'&& any(on) && !all(on)','&& any(on)'],
    ['a label under a glow map',5,'#ifndef USE_EMISSIVEMAP','#if 1'],
    ['log depth mistaken for detail',6,'low && !!s.clay','!renderer.capabilities.logarithmicDepthBuffer && !!s.clay'],
    ['phone keeps full detail',8,'low && !!s.clay','false'],
    ['phone path leaks into flat styles',7,'low && !!s.clay','low'],
    ['phone opaque shader in flat styles',7,'OPAQUE(s, phoneClay)','OPAQUE(s, low)'],
    ['phone land in flat styles',7,'this.transparent, !phoneClay)','this.transparent, !low)'],
    ['phone land on desktop',6,'this.transparent, !phoneClay)','this.transparent, false)'],
    ...['if (phoneClay) chunks.fog_pars_fragment','phoneClay && !light().winterCover','phoneClay ? renderer : undefined'].flatMap(from=>[
      ['flat style leak at '+from,7,from,from.replace('phoneClay','low')],
      ['desktop leak at '+from,6,from,from.replace('phoneClay','true')],
    ]),
    ['phone sheen on desktop',6,'phone ? `float h = max','true ? `float h = max'],
    ['black bark becomes foliage',8,'-(vColor.r + 0.01)','-vColor.r'],
    ['bark keeps its offset',8,'-artTreeHue - 0.01','-artTreeHue'],
    ['phone trees decode tags',8,' && !defined(ART_FOLIAGE)',''],
    ['clear live forecast never gets snow',8,'!light().winterCover','!light().winterCover?.value'],
    ['dry trees calculate frost',8,'#ifndef ART_NO_TREE_SNOW','#ifdef ART_NO_TREE_SNOW'],
    ['phone ignores headlights',8,'NUM_SPOT_LIGHTS == 0 && ',''],
    ['sun shortcut reaches other models',8,'defined(ART_FOLIAGE) && NUM_DIR_LIGHTS == 1','NUM_DIR_LIGHTS == 1'],
    ['phone drops the dusk sun',8,'artLum(artSun) * RECIPROCAL_PI * saturate(dot(normal, key))','0.0'],
    ['phone always shows the sheen at night',8,'float occluded = clamp(dot(normal, key)','float occluded = clamp(0.0'],
    ['phone loses eye angle',8,'gl_FragCoord.xy * fogColor.b','gl_FragCoord.xy'],
    ['tree projection leaks to transmission',8,'#ifdef ART_FOLIAGE\\nuniform mat4 projectionMatrix;','#if 1\\nuniform mat4 projectionMatrix;'],
    ['phone mist leaks to other models',8,'#ifdef ART_FOLIAGE\n  if (artThick','#if 1\n  if (artThick'],
    ['phone eye ray reads absent fog uniforms',8,'#ifdef ART_AIR\n  // Recover the eye ray','#if 1\n  // Recover the eye ray'],
    ['phone mist depth inverted',8,'1.0 / gl_FragCoord.w','gl_FragCoord.w'],
    ['phone highlight flattened',8,'h8 * h8 * h2','h8'],
    ['phone half vector underflows',8,'dot(halfLight, halfLight), 1e-4','dot(halfLight, halfLight), 1e-10'],
    ['phone uses requested canvas size',8,'renderer.getContext().drawingBufferHeight','renderer.domElement.height'],
    ['phone ignores render target height',8,'renderer.getRenderTarget()?.height ?? ',''],
    ['zero-height phone buffer divides by zero',8,'Math.max(renderer.getRenderTarget()?.height ?? renderer.getContext().drawingBufferHeight, 1)','(renderer.getRenderTarget()?.height ?? renderer.getContext().drawingBufferHeight)'],
    ['phone saves transparent grass',8,"ink && (source.includes('applyFog(paint","(source.includes('applyFog(paint"],
    ['phone saves invisible trees',8,'if (!phoneClay) chunks.opaque_fragment','if (true) chunks.opaque_fragment'],
    ['phone saves transparent hills',8,'this.transparent, !phoneClay)','this.transparent)'],
    ['phone loses land shading',8,'restyle(shader.fragmentShader, s, this.transparent, !phoneClay)','phoneClay ? shader.fragmentShader : restyle(shader.fragmentShader, s, this.transparent)'],
    ['a broken group erases the wall',4,'(Math.floor(artTags.wall?.(c) ?? 0) || 0)','Math.floor(artTags.wall?.(c) ?? 0)'],
    ['phone gets the pass',3,"asked === '1' || offered && asked !== '0'","asked !== '0'"],
  ]){
    // `after`, when given, starts the search for the anchor at that text.
    const [test,text]=parts[part],at=text.indexOf(from,text.indexOf(after));assert.ok(text.includes(after)&&at>=0,'mutation anchor: '+name);
    assert.throws(()=>test(text.slice(0,at)+to+text.slice(at+from.length)),{name:'AssertionError'},'survived: '+name);console.log('KILLED '+name);
  }
}
