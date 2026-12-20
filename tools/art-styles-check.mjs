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
      [land,'float vnoise(vec2 p) {','return '],
    ])assert.ok(body(source,head).includes(own),`${id}: ${head} is not in the style`);
    assert.match(sea,/vec3 waterColor\([^)]*\) \{\s*vec4 mood/,`${id}: the sea`);
    assert.match(land,/vec3 inlandWaterColor\([^)]*\) \{\s*vec4 mood/,`${id}: lakes and rivers`);
    assert.ok(land.includes('surface = mix(vec3(')&&land.includes('mark'),`${id}: road paint`);
    assert.ok(land.includes('vec3 col = artShade('),`${id}: land light`);
    assert.ok(!land.includes('albedo * light *'),`${id}: old land light`);
    const grass=restyle(read('grass.ts'),style),rock=restyle(COAST_BLOCK_FRAG,style),far=restyle(read('far-land.ts'),style);
    assert.ok(grass.includes('applyFog(artShade(')&&grass.includes('vec4(col, 0.0)'),`${id}: grass`);
    assert.ok(rock.includes('applyFog(artShade('),`${id}: shore rocks`);
    assert.equal(restyle('void main() {}',style),'void main() {}','an unknown shader is left alone');
  }
}

/** Today's look must not load a byte of a style: main.ts may reach art-style.ts only through an import on demand. */
function onDemand(main){
  for(const file of ['art-style','art-styles'])for(const m of main.matchAll(new RegExp(`^import (?!type ).*'\\./${file}'`,'gm')))assert.fail('static import: '+m[0]);
  assert.match(main,/ART \? await import\('\.\/art-style'\)/);
  const {outputFiles}=buildSync({stdin:{contents:"import { ART } from './art-style-choice';\nif (ART) import('./art-style');",resolveDir:dir,loader:'ts'},bundle:true,splitting:true,format:'esm',outdir:'/unused',write:false,external:['three']});
  assert.ok(!outputFiles.find(f=>f.path.endsWith('stdin.js')).text.includes('artMood'),'style text is in the first download');
}

function phone(text){
  const {finishChoice}=load(text,'finish-choice.ts'),at=(low,q='')=>finishChoice(new URLSearchParams(q),low,low,true,true);
  assert.equal(at(false).mode,'on','a computer draws the outline');assert.equal(at(false).clouds,false,'a style draws its own clouds');
  assert.equal(finishChoice(new URLSearchParams(),false,false,false,true).mode,'on','the finish switch does not take the outline away');
  assert.equal(at(true).mode,null,'a phone has no room for the pass');assert.equal(at(true,'finish=1').mode,'on','finish=1 shows it there');
}

const three=readFileSync(new URL('../web/node_modules/three/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js',import.meta.url),'utf8');
assert.ok(three.includes('vec3 CustomToneMapping( vec3 color ) { return color; }'),'three.js changed the tone curve\'s place');
const final=read('finish.ts');assert.ok(final.includes('  col = aces(col);'),'finish.ts: the tone curve line');
const parts=[[choice,read('art-style-choice.ts')],[shaders,read('art-style.ts')],[onDemand,read('main.ts')],[phone,read('finish-choice.ts')]];
for(const [test,text] of parts)test(text);
console.log('PASS art-styles: choice, every replaced shader line, loaded on demand, no pass on a phone');
if(process.argv.includes('--mutations')){
  for(const [name,part,from,to] of [
    ['mail game gets a style',0,'if (!drive) return null;',''],
    ['saved style ignored',0,": saved)",": null)"],
    ['lost file loops',0,"query.set('style', 'today')","query.delete('style')"],
    ['land light lost',1,"swap('  vec3 col = albedo * light","swap('  vec3 col = albedo  * light"],
    ['lakes lost',1,"'vec3 inlandWaterColor(","'vec3 inlandWaterColour("],
    ['roads lost',1,"'    albedo = mix(albedo, surface, onRoad * roadPaint);'","'    albedo = mix(albedo, surface, onRoad);'"],
    ['grass outlined',1,"'gl_FragColor = vec4(col, 0.0);'","'gl_FragColor = vec4(col, 1.0);'"],
    ['style always loaded',2,"import { ART, ART_OFFERED","import { STYLES } from './art-styles';\nimport { ART, ART_OFFERED"],
    ['phone gets the pass',3,"art && (!low || params.get('finish') === '1')",'art'],
  ]){
    const [test,text]=parts[part];assert.ok(text.includes(from),'mutation anchor: '+name);
    assert.throws(()=>test(text.replace(from,()=>to)),{name:'AssertionError'},'survived: '+name);console.log('KILLED '+name);
  }
}
