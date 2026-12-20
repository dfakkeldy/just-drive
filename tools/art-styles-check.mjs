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

function shaders(text){
  const {restyle}=load(text,'art-style.ts');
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
    assert.match(land,/vec3 inlandWaterColor\([^)]*\) \{\s*vec4 mood/,`${id}: lakes and rivers`);
    assert.ok(land.includes('surface = mix(vec3(')&&land.includes('mark'),`${id}: road paint`);
    assert.ok(body(land,'vec3 applyFog(vec3 col, vec3 world, vec3 cam) {').includes('artMisty('),`${id}: thick fog`);
    assert.ok(!land.includes('vec3 gravel = mix(vec3(0.200')&&land.includes('mix(0.62, 0.52, paved)'),`${id}: road shoulders`);
    assert.ok(land.includes('vec3 col = artShade('),`${id}: land light`);
    assert.ok(!land.includes('albedo * light *'),`${id}: old land light`);
    const grass=restyle(read('grass.ts'),style),rock=restyle(COAST_BLOCK_FRAG,style),far=restyle(read('far-land.ts'),style);
    assert.ok(grass.includes('applyFog(artShade(')&&grass.includes('vec4(col, 0.0)'),`${id}: grass`);
    assert.ok(rock.includes('applyFog(artShade('),`${id}: shore rocks`);
    assert.ok(far.includes('vec3 silhouette = art_far('),`${id}: far land`);
    const cart=restyle(TERRAIN_FRAG.replaceAll(' * roadPaint',''),style);
    assert.ok(cart.includes('mark = smoothstep('),`${id}: the 1884 roads`);
    assert.equal(restyle(land,style),land,'a second pass changes nothing');assert.equal(restyle(cart,style),cart,'a second pass changes nothing in 1884');
    assert.equal(restyle('void main() {}',style),'void main() {}','an unknown shader is left alone');
  }
}

/** Today's look must not load a byte of a style: main.ts may reach art-style.ts only through an import on demand. */
function onDemand(main){
  for(const file of ['art-style','art-styles'])for(const m of main.matchAll(new RegExp(`^import (?!type ).*'\\./${file}'`,'gm')))assert.fail('static import: '+m[0]);
  assert.match(main,/ART \? await import\('\.\/art-style'\)/);
  assert.match(main,/^artTags\.on = ART !== null;$/m,'labels only in a style');
  const {artTags,artTag,ART_TAG}=load(read('art-tags.ts'),'art-tags.ts'),m={emissive:{hex:0,setHex(h){this.hex=h;}}};
  artTag(m,'car');assert.equal(m.emissive.hex,0,'today\'s look gets no label');
  artTags.on=true;artTag(m,'car');assert.equal(m.emissive.hex,ART_TAG.car,'a style labels the car');artTags.on=false;
  for(const [file,kind] of [['buildings.ts','building'],['landmarks.ts','landmark'],['car-switch.ts','car'],['ambient-traffic.ts','traffic'],['road-paint.ts','lanePaint'],['road-signs.ts','sign']])assert.ok(read(file).includes(`'${kind}')`),`${file} labels its ${kind}`);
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
}
const parts=[[choice,read('art-style-choice.ts')],[shaders,read('art-style.ts')],[onDemand,read('main.ts')],[phone,read('finish-choice.ts')],[houseParts,read('buildings.ts')]];
for(const [test,text] of parts)test(text);
console.log('PASS art-styles: choice, every replaced shader line, loaded on demand, no pass on a phone');
if(process.argv.includes('--mutations')){
  for(const [name,part,from,to] of [
    ['mail game gets a style',0,"if (!drive || params.get('daily') === '1') return null;","if (params.get('daily') === '1') return null;"],
    ['Today\'s run gets a style',0," || params.get('daily') === '1'",''],
    ['saved style ignored',0,": saved)",": null)"],
    ['lost file loops',0,"query.set('style', 'today')","query.delete('style')"],
    ['land light lost',1,"swap('  vec3 col = albedo * light","swap('  vec3 col = albedo  * light"],
    ['lakes lost',1,"'vec3 inlandWaterColor(","'vec3 inlandWaterColour("],
    ['roads lost',1,"onRoad * roadPaint);', ","onRoad * roadPaints);', "],
    ['1884 roads lost',1,"surface, onRoad);'","surface, onRoads);'"],
    ['roads coloured twice',1," && !out.includes('float most = max(surface.r, surface.g)')",''],
    ['shoulders lost',1,"swap('vec3 gravel = mix(","swap('vec3 gravel  = mix("],
    ['thin fog',1,'return artMisty(col, dist, fogDensity, mood);`','return col;`'],
    ['grain kept',1,"float vnoise(vec2 p) { return ${","float vnoise(vec2 p) { return artGrain(p) + ${"],
    ['far land lost',1,"swap('vec3 silhouette","swap('vec3  silhouette"],
    ['one sea lost',1,"depthHint, float footprint) {'","depthHint, float foot) {'"],
    ['grass outlined',1,"'gl_FragColor = vec4(col, 0.0);'","'gl_FragColor = vec4(col, 1.0);'"],
    ['labels in today\'s look',2,'artTags.on = ART !== null;','artTags.on = true;'],
    ['siding not labelled',4,'const course: RGB = sameRole([wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95], wall);','const course: RGB = [wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95];'],
    ['siding loses the paint group',4,'const course: RGB = sameRole([wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95], wall);','const course: RGB = as([wall[0] * 0.95, wall[1] * 0.95, wall[2] * 0.95], ART_PART.wall);'],
    ['paint group not capped',4,'Math.min(5, ','Math.min(9, '],
    ['labels in today\'s houses',4,'const part: number[] | null = artTags.on ? [] : null','const part: number[] | null = []'],
    ['style always loaded',2,"import { ART, ART_OFFERED","import { STYLES } from './art-styles';\nimport { ART, ART_OFFERED"],
    ['phone gets the pass',3,"asked === '1' || offered && asked !== '0'","asked !== '0'"],
  ]){
    const [test,text]=parts[part];assert.ok(text.includes(from),'mutation anchor: '+name);
    assert.throws(()=>test(text.replace(from,()=>to)),{name:'AssertionError'},'survived: '+name);console.log('KILLED '+name);
  }
}
