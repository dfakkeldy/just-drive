// The art styles (web/src/art-style*.ts). A style replaces lines of the game's own shaders, found by their text, so this
// check runs the real `restyle` on the real shaders and looks for the old lines. If one is still there, somebody changed
// that line in the shader and the style silently stopped covering it: change art-style.ts to match.
// --mutations proves the cases can fail.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../web/package.json',import.meta.url)),{buildSync}=require('esbuild');
const dir=new URL('../web/src/',import.meta.url).pathname,read=f=>readFileSync(dir+f,'utf8');
const load=(text,file)=>{
  const code=buildSync({stdin:{contents:text,resolveDir:dir,loader:'ts',sourcefile:file},bundle:true,platform:'node',format:'cjs',write:false,logLevel:'error'}).outputFiles[0].text;
  const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);return m.exports;
};
const {STYLES}=load(read('art-styles.ts'),'art-styles.ts');
const {TERRAIN_FRAG,SEA_FRAG,GROUND_COLOR}=load(read('shaders.ts'),'shaders.ts'),{COAST_BLOCK_FRAG}=load(read('coast-block-shaders.ts'),'coast-block-shaders.ts');
const {CART_TERRAIN_FRAG,STUNT_TERRAIN_FRAG}=load("export { CART_TERRAIN_FRAG } from './eras/cart-shaders'; export { STUNT_TERRAIN_FRAG } from './stunt-ground-style';",'terrain-programs.ts');
const {FAR_LAND_FRAG}=load(read('far-land.ts')+'\nexport { FAR_LAND_FRAG };','far-land.ts');
const {FRAG:TALL_FRAG}=load(read('tall.ts')+'\nexport { FRAG };','tall.ts');
const {weatherTerrainFragment}=load(read('weather-surfaces.ts'),'weather-surfaces.ts');
const {pavedGroundShader}=load(read('paved-shader.ts'),'paved-shader.ts');
const {NightShading}=load(read('night.ts'),'night.ts');
const grassAtNight={fragmentShader:load(read('grass.ts')+'\nexport {FRAG};','grass.ts').FRAG,uniforms:{}};
new NightShading({},false).applyGrass(grassAtNight);
const {CAUSEWAY_BOULDER_FRAG}=load(read('causeway-riprap.ts')+'\nexport { CAUSEWAY_BOULDER_FRAG };','causeway-riprap.ts');
// The looks with the rounded clay light. Each clay case below runs on every one of them.
const CLAY=Object.keys(STYLES).filter(id=>STYLES[id].clay);
assert.deepEqual(CLAY,['village','vivid','playdoh'],'the clay looks');
const accents=['fieldRelief','etchedSky','taperedWaves','rimOnly','reflectors','snow'];
function settings(text){
  const {STYLES:s}=load(text,'art-styles.ts');
  for(const k of accents){
    assert.ok(k==='snow'?Number.isInteger(s.tide[k]):s.tide[k]===true,`Tide uses ${k}`);
    for(const id of ['poster','village','vivid','playdoh','topo'])assert.ok(s[id][k]===undefined||k!=='snow'&&s[id][k]===false,`${id} keeps ${k} off`);
  }
}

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
// Dough has its own line for some of these.
const doughOwn={'float onRoad = 0.0;':'float onRoad = 0.0, artStripe = 0.0, artCentre = 0.0, artEdge = 0.0;',
  'vec3(0.170, 0.125, 0.070) * (0.8 + 0.4 * fine)':'smoothstep(0.42, 0.58, under)',
  'albedo = mix(albedo, gravel, shoulder * 0.85':'albedo = mix(albedo, gravel, smoothstep(0.40, 0.60, shoulder)',
  'vec3 snow = mix(snowLo, snowHi, fine * 0.56 + mid * 0.44);':'vec3 snow = vec3('};
function clayShaders(restyle,style){
  const check=(kind,source)=>{
    const out=restyle(source,style);
    for(const [where,old,own,head] of claySwaps){
      if(where!=='both'&&kind!==where&&!(kind==='snow'&&where==='land'))continue;
      assert.ok((!head||source.includes(head))&&source.includes(old),'clay: missing game line '+old);
      assert.ok(!out.includes(old)&&out.includes(style.tubs&&doughOwn[old]||own),'clay: lost substitution '+old);
    }
    assert.equal(restyle(out,style),out,'clay: a second pass changed '+kind);
    return out;
  };
  const grass=check('grass',grassAtNight.fragmentShader);
  assert.ok(grass.includes('paint = vPaint *')&&grass.indexOf('if (tip > 0.065) discard;')<grass.indexOf('shade = sunShadow(vWorld)'),'short grass skips the shadow lookup');
  for(const source of [TERRAIN_FRAG,CART_TERRAIN_FRAG,pavedGroundShader(TERRAIN_FRAG),pavedGroundShader(STUNT_TERRAIN_FRAG)]){
    const land=check('land',source),snow=check('snow',weatherTerrainFragment(source,true,true));
    assert.match(land,style.tubs?/#ifndef LOW\n  float close = [^#]+crownCell\(p \/ 11\.0, off\)[^#]+#endif\n  return c;/:/#ifdef LOW\s+return grove [^;]+;\s+#else[^#]+crownCell\(p \/ 34.0, off\);/,'no crown cells on a phone');
    assert.ok(land.includes('artStripe = mark * onRoad')&&land.includes('artStripe * artMood('),'reflective lane paint');
    if(style.tubs)dough(land,snow,style);
    const cover='albedo = mix(albedo, snow, snowMix);';
    assert.ok(weatherTerrainFragment(source,true,true).includes(cover)&&snow.includes('artStripe *= 1.0 - snowMix;\n    '+cover),'snow covers reflective stripes');
    if(!style.tubs)assert.ok(snow.includes('winterCover * (isGravel + isTrackOrTrail) * onRoad')&&snow.includes('bank *= 1.0 - smoothstep('),'snow on gravel and on land');
  }
}

// Play-Doh. Every surface is one of 16 paints, and the land's paint is settled before the light falls on it.
const doughSwaps=[
  ['yellow strips','surface = mix(surface, vec3(0.550, 0.400, 0.040), yellow * wear * fade);','artCentre = 1.0 - jump;'],
  ['edge strips','surface = mix(surface, vec3(0.550, 0.550, 0.520), white * wear * fade);','artEdge = 1.0;'],
  ['steep banks','  albedo = mix(albedo, soil, smoothstep(0.55, 0.9, slope) * 0.7);','if (slope > 0.90) albedo = artBeds('],
  ['cliffs','  coastSurface(p, vGround, fine, dist, albedo, n);','? artBeds(p, h, dist,'],
  ['one paint','  float diff = max(dot(n, sunDir), 0.0);','albedo = mix(artTub(albedo *'],
];
function dough(land,snow,style){
  for(const [name,,own] of doughSwaps)assert.ok(land.includes(own),'dough: '+name);
  const settle=land.indexOf('albedo = mix(artTub(albedo *'),light=land.indexOf('vec3 col = artShade(');
  assert.ok(settle>0&&settle<light&&!/albedo\s*[*+]?=/.test(land.slice(land.indexOf(';\n',settle),light)),'nothing repaints the land after its paint is settled');
  assert.ok(!land.includes('vec3 pavedLotAsphalt(vec2 p) {')||land.split('artHeld = max(hardPaved, lotGravel); artCover(artHeld);').length===2&&/vec3 pavedLotAsphalt\(vec2 p\) \{\s*return vec3/.test(land),'a lot is one black sheet');
  assert.ok(/#ifdef LOW\n  return mix\(vec3/.test(land),'a phone draws the ground without the rounded lip');
  // Snow on a road, a lot or a field: white in the shape of a sheet, so no grey mix is left for the last step to find.
  const cover=snow.indexOf('albedo = mix(albedo, snow, snowMix);'),cut=snow.indexOf('snowMix = smoothstep(0.5 - cut, 0.5 + cut, ');
  assert.ok(cut>0&&cut<snow.indexOf('artHeld = max(artHeld, snowMix);')&&snow.indexOf('artHeld = max(artHeld, snowMix);')<cover&&cover<snow.indexOf('albedo = mix(artTub(albedo *'),'snow is a sheet with a cut edge');
  assert.match(snow,/vec3 snow = vec3\([^;]+\);/);assert.ok(!snow.includes('float bank = groundCover'),'and no tint under it');
  // What lies on top hides the edges under it: lots, beaches, leaf litter, woods and roads.
  for(const over of ['artCover(gravelOverlay);','beach));','under));','artCover(tree);','artCover(sheet);'])assert.ok(land.includes(over),'covered: '+over);
  assert.ok(!/artBeds\([^)]*inout/.test(land)&&land.includes('n = normalize(n + vec3(artTilt.x, artLedge, artTilt.y));'),'ledges bend the light only where they show');
  assert.match(land,/#ifdef QUARRY\n[^#]*w\.yz = vec2\(0\.0\);[^#]*#endif\n    float cliff/,'no beds round the quarry lakes');
  assert.match(land,/#ifdef ROAD_PAVEMENT\n    if \(rough > 0\.5\) gravel = vec3\([^\n]*\n#endif\n    albedo = mix\(albedo, gravel/,'no stone beside a rough stretch');
  assert.ok(land.includes('artStripe *= 1.0 - dent;')||!land.includes('float hole ='),'a pothole breaks the strip');
  // Yellow in the middle of a road. White on its edges, on a runway and between parked cars.
  const three=String.raw`vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)`,strips=land.match(new RegExp('surface = mix\\('+three+', gold \\|\\| strip\\.x > strip\\.y \\? '+three+' : '+three+', mark\\);'));
  const stalls=land.match(new RegExp('albedo=mix\\(albedo,'+three+',min\\(1\\.0,1\\.9\\*pavedStallPaint')),isWhite=c=>c[0]>0.35&&new Set(c).size===1;
  assert.ok(strips,'road strips');const paints=strips.slice(1).map(Number);
  assert.ok(paints[5]<0.1*paints[3]&&isWhite(paints.slice(6)),'yellow in the middle, white on the edges');
  assert.match(land,/bool gold = rkind > 12\.5 && surface\.b < 0\.5 \* surface\.r;/,'the drag strip on the runway keeps its yellow marks');
  const marks=[...read('shaders.ts').matchAll(/surface=mix\(surface,vec3\(([\d., ]+)\),(airportPaint|max\(start,lanes\))/g)].map(m=>{const c=m[1].split(',').map(Number);return (c[2]??c[0])<0.5*c[0]?'yellow':'white';});
  assert.deepEqual(marks,['white','yellow'],'the two paints of the runway');
  assert.ok(!land.includes('pavedStallPaint(p,stallAA)')||stalls&&isWhite(stalls.slice(1).map(Number)),'white parking lines');
}
/** 16 paints, and each thing in the settings is one of them. Air may be a darker tone of one. */
function doughPaints(text){
  const {STYLES:{playdoh:s},TUBS}=load(text,'art-styles.ts'),tubs=Object.values(TUBS);
  assert.equal(new Set(tubs).size,16,'16 paints');assert.deepEqual(s.tubs,tubs,'and the shader knows them all');
  const {ground,road,clay,palette,lamp}=s;
  for(const [name,hex] of Object.entries({...ground,...road,...clay,lamp,sun:s.air.day.sun}))assert.ok(tubs.includes(hex),name+' is one of the 16');
  assert.deepEqual(palette,tubs,'models too');
  assert.equal(road.asphalt,TUBS.black,'a black road');assert.deepEqual([road.white,road.yellow],[TUBS.white,TUBS.yellow],'with white and yellow strips');
  const split=hex=>[hex>>16,hex>>8&255,hex&255];
  // Bright: the strongest channel is high and the weakest is low. Black, white, brown and sand are the plain ones.
  for(const [name,hex] of Object.entries(TUBS)){const c=split(hex),most=Math.max(...c),least=Math.min(...c);
    if(!['black','white','brown','sand','pink','pine'].includes(name))assert.ok(most>=170&&(most-least)/most>=0.8,name+' is highly saturated');}
  const line=(a,b)=>{const k=split(a).reduce((t,x,i)=>t+x*split(b)[i],0)/split(b).reduce((t,x)=>t+x*x,0);return split(a).every((x,i)=>Math.abs(x-k*split(b)[i])<2)&&k<=1.001;};
  for(const [time,air] of Object.entries(s.air))for(const k of ['top','mid','low','sun','cloud','far','deep','water','glint'])
    assert.ok(tubs.some(t=>line(air[k],t)),`${time} ${k} is a paint, or a darker tone of one`);
}
/** The shader's own search, run here on every paint: each tub must give itself back, in sun and in the land's range. */
function doughSearch(text){
  const {common:out,opaque_fragment:lit}=installed(text,'playdoh',{}).C;
  for(const line of ['vec3 d = hue - ART_KEYS[i].xyz; float b = log(l / ART_KEYS[i].w);','return dot(d, d) + 0.16 * b * b;','if (most - least < 0.10 * most + 0.006) return l > 0.50 ?',
    'if (l < 0.16) return','vec3 hue = 1.0 + (c / l - 1.0) * mix(1.7, 1.0, smoothstep(0.38, 0.60, (most - least) / most));','vec3 c = sqrt(max(paint, 0.0));'])assert.ok(out.includes(line),'the search changed: '+line);
  const rows=(name,size)=>[...out.match(new RegExp(`${name}\\[\\d+\\] = vec${size}\\[\\d+\\]\\(([^;]+)\\);`))[1].matchAll(/vec\d\(([^)]+)\)/g)].map(m=>m[1].split(',').map(Number));
  const keys=rows('ART_KEYS',4),tubs=rows('ART_TUBS',3),greys=out.match(/return l > 0\.50 \? vec3\(([^)]+)\) : vec3\(([^)]+)\);/).slice(1).map(t=>t.split(',').map(Number));
  assert.equal(keys.length+greys.length,16,'every paint can be found');
  const find=paint=>{
    const c=paint.map(Math.sqrt),l=0.3*c[0]+0.59*c[1]+0.11*c[2]+0.002,most=Math.max(...c),least=Math.min(...c);
    if(most-least<0.10*most+0.006)return greys[l>0.5?0:1];
    if(l<0.16)return greys[1];
    const t=Math.min(1,Math.max(0,((most-least)/most-0.38)/0.22)),boost=1.7-0.7*t*t*(3-2*t),hue=c.map(v=>1+(v/l-1)*boost);
    const far=k=>hue.reduce((sum,v,i)=>sum+(v-k[i])**2,0)+0.16*Math.log(l/k[3])**2;
    return tubs[keys.reduce((best,k,i)=>far(k)<far(keys[best])?i:best,0)];
  };
  for(const paint of [...tubs,...greys])assert.deepEqual(find(paint),paint,'a tub gives itself back: '+paint);
  assert.match(lit,/#if defined\(USE_MAP\) && defined\(LAMBERT\)[^#]*vec3 under = diffuse;\n  #ifdef USE_COLOR\n  under \*= vColor\.rgb;\n  #endif\n  if \(min\(under\.r, min\(under\.g, under\.b\)\) < \(artKind == 6\.0 \? 0\.80 : 0\.97\)\) paint = artTub\(under \* texture2D\(map, vMapUv, 4\.0\)\.rgb\);/,'a textured wall is dough, and a sign can still be read');
  assert.match(lit,/if \(part == [^}]*\}[^]*else paint = artTub\(paint\);/,'doors, steps and chimneys too');
}
/** Smooth, simple trees: three shapes in all, with far fewer faces than today's. */
function doughShapes(text){
  const {treeLook,treeGeometry,doughGeometry,Trees}=load(text,'trees.ts'),faces=g=>(g.index?.count??g.getAttribute('position').count)/3;
  const limit={near:260,round:90,middle:44,speck:20},kinds=[[0,3],[1,2],[4]];
  kinds.forEach(([kind],shape)=>{for(const size in limit){
    const own=doughGeometry(shape,size),p=own.getAttribute('position'),n=own.getAttribute('normal');
    assert.ok(faces(own)<=limit[size],`dough ${shape} ${size}: ${faces(own)} faces`);
    if(size==='middle')assert.ok(faces(own)<=faces(treeGeometry(kind,1)),`dough ${shape}: not finer than today`);
    assert.ok(own.getAttribute('leafTint'),'the leaf label stays');
    for(let k=0;k<p.count;k++){
      assert.ok(Math.hypot(p.getX(k),p.getZ(k))<=1.1&&p.getY(k)<=1.001&&p.getY(k)>=-0.1,'inside the measured size');
      assert.ok(Math.abs(Math.hypot(n.getX(k),n.getY(k),n.getZ(k))-1)<0.01,'a round normal');
    }
  }});
  for(const low of [false,true]){
    treeLook.dough=true;
    let own;try{own=new Trees([],'',{low,uniforms:{}});}finally{treeLook.dough=false;}
    assert.deepEqual([own.shapes.length,own.nearShapes.length,...own.sizes.map(s=>s.length)],[3,low?0:3,3,3,3],'three lists for a tile');
    assert.equal(own.sizes[1],own.shapes);assert.equal(own.sizes[0]===own.shapes,!low,'a phone has rounder trees beside the road');
    kinds.forEach((list,shape)=>{for(const kind of list)for(const [seed,height] of [[0,3],[13,9],[77,20]])assert.equal(own.listFor(kind,seed,height),shape,'kind '+kind);});
    const batch={shape:1,far:{geometry:own.shapes[1]}},tile={x:0,z:0,batches:[batch]};
    for(const [x,size] of [[100,0],[-100,1],[-300,2],[-100,1]]){own.coarsen(tile,{x,z:100});assert.equal(batch.far.geometry,own.sizes[size][1],'size at '+x);}
  }
  // Winter without snow: every tree but the spruces is bare, whatever its autumn colour.
  for(const winter of [true,false]){
    treeLook.dough=true;
    let own;try{own=new Trees([],'',{low:true,uniforms:{}},true,undefined,winter);}finally{treeLook.dough=false;}
    assert.equal(own.bare,winter,'bare with the calendar');
  }
  assert.ok(text.includes('if (this.bare && kind !== 0) col.setRGB(0.2, 0.01, 0.01);')&&read('art-style.ts').includes('paint = artTreeHue > 9.0 ?'),'and the shader knows that hue');
  const today=new Trees([],'',{low:true,uniforms:{}});
  assert.equal(today.shapes.length,20);assert.equal(today.listFor(1,13,9),6,'other looks keep their own lists');
}
function wideLand(text){
  const {Terrain}=load(text,'terrain.ts'),land=Object.assign(Object.create(Terrain.prototype),{wideIndices:new Map(),grids:new Map()});
  for(const seg of [64,128])for(const step of [2,4]){
    const ids=land.wideIndex(seg,step).array,n=seg+3,used=new Set(ids),full=(seg+2)**2*6;
    assert.ok(ids.length<full/(step*step)*1.2,`1 of ${step} rows: ${ids.length/3} faces`);
    for(const corner of [0,n-1,n*(n-1),n*n-1,n+1,2*n-2,n*(n-2)+1,n*(n-1)-2])assert.ok(used.has(corner),'the skirt and the corners stay');
    let area=0;
    for(let k=0;k<ids.length;k+=3){const [a,b,c]=[ids[k],ids[k+1],ids[k+2]].map(v=>[v%n,Math.floor(v/n)]);
      const t=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);assert.ok(t<0,'every face looks up');area-=t/2;}
    assert.equal(area,(n-1)**2,'no hole and no overlap');
  }
  assert.equal(land.wideIndex(64,2),land.wideIndex(64,2),'made once');
  const set=[],tile={level:8,size:256,mesh:{geometry:{index:null,setIndex(i){this.index=i;set.push(i.count);}}}};
  land.grid=()=>({index:{count:1e6}});
  for(const dist of [0,80,2000,1e5,0])land.widen(tile,dist);
  assert.ok(set.length===4&&set[0]===1e6&&set[1]>set[2]&&set[3]===1e6,'full beside the camera, wider with distance, and back: '+set);
}

// The printed map. Each line of the land that it covers, and what stands there instead.
const mapSwaps=[
  ['contours','vec3 groundColor(vec2 p, float cls, float big, float mid, float fine) {','float artContours(float e) {'],
  ['contour slope','  float footprintX = length(dFdx(vWorld.xz))','artRise = vec2(dFdx(vGround), dFdy(vGround)) / farExag;'],
  ['paper','  // ---- roads: painted from a distance field','float artE = seaLevel + (vGround - seaLevel) / farExag'],
  ['no shoulder','albedo = mix(albedo, gravel, shoulder * 0.85','albedo = mix(albedo, gravel, 0.0'],
  ['no leaf litter','albedo = mix(albedo, vec3(0.170, 0.125, 0.070) * (0.8 + 0.4 * fine), under * 0.55);',''],
  ['brook line','brookWater = (1.0 - smoothstep(bhalf - baa, bhalf + baa, bdist)) * open;','max(bhalf, 1.2 * baa)'],
];
function mapLand(restyle,style,land,sea){
  for(const [name,from,own] of mapSwaps){assert.ok(TERRAIN_FRAG.includes(from),'map: missing game line '+from);assert.ok(own?land.includes(own):!land.includes(from),'map: '+name);}
  const main=land.indexOf('void main() {',land.indexOf('float artContours(')),rise=land.indexOf('artRise = vec2(dFdx(vGround)',main);
  assert.ok(rise>main&&!/\bdiscard\b/.test(land.slice(main,rise).replace(/\/\/[^\n]*/g,'')),'slopes are read before anything is thrown away');
  const paper=land.indexOf('float artE ='),roads=land.indexOf('vec2 away ='),light=land.indexOf('vec3 col = artShade('),lines=land.indexOf('artContours(artE) * open'),water=land.indexOf('bool water =');
  assert.ok(paper>0&&paper<roads&&roads<light&&light<lines&&lines<water,'paper, roads, light, lines, then water');
  assert.ok(!land.includes('(1.0 - 0.25 * under)'),'no shade under trees that are not there');
  for(const every of ['1.0','5.0','25.0','100.0'])assert.ok(land.includes(`artSet(e, ${every},`),'contours every '+every+' m');
  assert.ok(land.includes('artGridLine(p)')&&sea.includes('artGrid) / 1000.0'),'the grid runs over land and water');
  const lots=restyle(pavedGroundShader(TERRAIN_FRAG),style);
  assert.ok(lots.indexOf('float artE =')<lots.indexOf('float hardPaved=cls==4.0?')&&/vec3 pavedLotAsphalt\(vec2 p\) \{\s*return vec3/.test(lots),'a lot is printed on the paper');
  const snow=restyle(weatherTerrainFragment(TERRAIN_FRAG,true,true),style);
  assert.equal(snow.split('artBlue = snowMix;').length,2,'blue lines on snow');
  assert.match(land,/vec3 brookColor\([^)]*\) \{\s*vec4 mood/,'a brook is a blue line');
}
/** The numbers on the map, on hills with a known shape. */
function mapNumbers(text){
  const {contourNear,summitIn}=load(text,'topo-labels.ts'),slope=(x)=>40+0.2*x,cone=(x,z)=>150-0.25*Math.hypot(x-30,z+20);
  const a=contourNear(slope,3,0,25,120,3);
  assert.ok(a&&a.metres===50&&Math.abs(a.x-50)<1&&a.upX>0.999,'the nearest line, and the way up the hill: '+JSON.stringify(a));
  for(const [x,z] of [[130,0],[0,90],[-170,-60]]){const c=contourNear(cone,x,z,25,120,3);
    assert.ok(c&&c.metres%25===0&&Math.abs(cone(c.x,c.z)-c.metres)<0.2,'on a line of a round hill');
    assert.ok(c.upX*(30-c.x)+c.upZ*(-20-c.z)>0,'the figures stand with their heads up the hill');}
  assert.equal(contourNear(()=>50,0,0,25,120,3),null,'no number on level ground');
  assert.equal(contourNear(x=>x<5?40+0.2*x:null,0,0,25,120,3),null,'none where land is missing');
  assert.equal(contourNear(x=>0.1*x,20,0,25,500,3),null,'none for the shore itself');
  assert.equal(contourNear(slope,-20,0,25,10,3),null,'none when the line is too far away');
  const top=summitIn(cone,-300,-300,650);
  assert.ok(top&&Math.hypot(top.x-30,top.z+20)<6&&Math.abs(top.metres-150)<2,'the summit: '+JSON.stringify(top));
  assert.equal(summitIn(slope,-300,-300,650),null,'a slope has no summit');
  assert.equal(summitIn((x,z)=>100+2*Math.cos(x/90),-300,-300,650),null,'nor has a gentle swell');
  assert.equal(summitIn((x,z)=>10-0.02*Math.hypot(x,z),-300,-300,650),null,'nor the beach');
  numbersOnLand(text);
  const paint=STYLES.topo.map;
  for(const key of ['figure','halo'])assert.ok(Number.isInteger(paint[key])&&Number.isInteger(paint.night[key]),'the numbers have day and night ink');
}
/** The strokes on rock, counted with the shader's own line: a small bend in the slope must not move them by metres. */
function rockStrokes(text){
  const {mapGround}=load(text,'art-map.ts'),paint=()=>'vec3(0.0)',line=mapGround(STYLES.topo.map,STYLES.topo,paint,paint).match(/float across = (.+) \+ 0\.5 \* artNoise\(p \* 0\.3\)/);
  assert.ok(line,'the strokes have a line of their own');
  const across=new Function('p','fall','const {abs}=Math;return '+line[1].replace(/dot\(p, vec2\(([^,]+), ([^)]+)\)\)/,'(p.x*($1)+p.y*($2))'));
  for(const turn of [0.2,1.3,2.1,4])for(const [x,y] of [[40,30],[5000,-7000]]){
    const at=(a,dx=0,dy=0)=>across({x:x+dx,y:y+dy},{x:Math.cos(a),y:Math.sin(a)});
    assert.ok(Math.abs(at(turn+0.02)-at(turn))<0.1,`a bend moves the strokes at ${x}, ${y}`);
    const step=Math.hypot(at(turn,1)-at(turn),at(turn,0,1)-at(turn));assert.ok(step>0.4&&step<0.5,'one stroke about every two metres: '+step);
  }
}
/** The real numbers over a made-up hill with a road, a lake and a nearer ridge. */
function numbersOnLand(text){
  const ink=new Proxy({},{get:(_,key)=>key==='canvas'?{}:()=>{},set:()=>true}),had=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>ink})};
  try{
    const {TopoLabels,THREE}=load(text+"\nexport { THREE };",'topo-labels.ts'),exag=1.5,seaLevel=-0.2;let sea={y:seaLevel,metres:seaLevel};
    let hx=2000,hz=0;const metres=(x,z)=>Math.max(0,290-0.16*Math.hypot(x-hx,z-hz))+(Math.abs(x-900)<80?ridge:0);let ridge=0;const kept=[],road=(x,z)=>{const d=((z-x*0.4)%160+160)%160;return Math.min(d,160-d);};   // a road every 160 m
    const land={bareHeightAt:(x,z)=>seaLevel+(metres(x,z)-seaLevel)*exag,
      surfaceAt:(x,z,_y,keep=true)=>{kept.push(keep);return {roadDist:road(x,z)<12?road(x,z):99,halfWidth:4,water:z>1500};}};
    const look=()=>{const labels=new TopoLabels(land,sea,exag,{sunColor:{value:0},skyColor:{value:0},fogDensity:{value:0}},false),eye=new THREE.Vector3(200,land.bareHeightAt(200,0)+2,0);
      for(let k=0;k<900;k++)labels.update(eye);
      const {position,figure}=labels.mesh.geometry.attributes,out={lines:[],tops:[]};
      for(let k=0;k<labels.mesh.geometry.drawRange.count/6*4;k+=4)(figure.getZ(k)?out.tops:out.lines).push({x:(position.getX(k)+position.getX(k+3))/2,y:position.getY(k),z:(position.getZ(k)+position.getZ(k+3))/2,low:figure.getY(k)});
      return out;};
    const open=look();
    assert.ok(open.lines.length>60,'numbers on the hill: '+open.lines.length);assert.equal(open.tops.length,4,'one summit, on the edge of two cells: a mark and three figures. '+JSON.stringify(open.tops));
    for(const {x,z} of open.lines){assert.ok(z<1520,'none on water');assert.ok(road(x,z)>4,'no figure on a road');}
    assert.ok(open.tops.every(t=>Math.hypot(t.x-2000,t.z)<12&&t.low>=0),'the sign stands on its summit, not in it');
    assert.ok(kept.length&&kept.every(keep=>keep===false),'looking does not keep land in memory');
    for(const [x,z] of [[1950,300],[1953,300],[1946,300],[2200,650],[1950,650]]){hx=x;hz=z;assert.equal(look().tops.length,4,`one sign for a summit near the edge of a cell: ${x}, ${z}`);}
    hx=2000;hz=0;ridge=260;assert.equal(look().tops.length,0,'no sign for a summit behind a ridge');
    // LS5 draws its sea lower down and calls it 0 m. The numbers stay true to the sea, and lie on the land.
    ridge=0;sea={y:seaLevel,metres:12};
    const low=new TopoLabels(land,sea,exag,{sunColor:{value:0},skyColor:{value:0},fogDensity:{value:0}},false);
    for(let k=0;k<900;k++)low.update(new THREE.Vector3(200,land.bareHeightAt(200,0)+2,0));
    const shown=[...low.cells.values()].filter(Boolean),high=shown.find(e=>e.top);
    assert.ok(high&&Math.abs(Number(high.text.slice(1))-(290+12-seaLevel))<3,'a summit is measured from the sea: '+high?.text);
    assert.ok(Math.abs(high.position[1]-land.bareHeightAt(high.top.x,high.top.z)-2)<0.01,'its sign stands 2 m above the land: '+high.position[1]);
    const lines=shown.filter(e=>!e.top);assert.ok(lines.length>10,'lines have numbers too: '+lines.length);
    for(const e of lines){const n=e.position.length/12,mid=[0,2].map(a=>{let s=0;for(let k=a;k<n*12;k+=3)s+=e.position[k];return s/(n*4);});
      assert.ok(Math.abs(metres(...mid)+12-seaLevel-Number(e.text))<4,'so is a line: '+e.text);}
  }finally{globalThis.document=had;}
}
/** No trees: none are made, the far woods stay flat, nothing in them slows a car, and sites leave theirs out. */
/** The least a land needs to be made. */
const FLAT={village:[620329,5107699],origin:[610000,5115000],size:32768,levels:{},roads:{levels:{},encoding:{signed:true}},trees:null,cover:{file:'',extent:[610000,5082232,642768,5115000],size:1}};
function treeless(text){
  assert.match(text,/const trees = manifest\.trees && ART_SHAPES\.trees !== 'none' \? new Trees\(/,'no trees');
  assert.match(text,/bareLand: ART_SHAPES\.trees === 'none' \}\);/,'flat woods');
  assert.match(text,/\nartTags\.treeless = ART_SHAPES\.trees === 'none';/,'sites know');
  assert.ok(text.indexOf('artTags.treeless =')<text.indexOf('new JudiqueVillageSite('),'before a site is made');
  const grid=text.indexOf('if (ART_SHAPES.grid) shared.artGrid = {'),made=text.indexOf('const terrain = new Terrain(');
  assert.ok(grid>0&&grid<made,'the grid is set before the land copies the uniforms');
  const {Terrain}=load(read('terrain.ts'),'terrain.ts'),artGrid={value:{x:329,y:699}};
  const had=globalThis.document;globalThis.document={createElementNS:()=>({addEventListener(){},removeEventListener(){}})};
  try{assert.equal(new Terrain({...FLAT},'',{artGrid},1,0,[],{}).uniforms.artGrid,artGrid,'and the land reads the same one as the sea');}finally{globalThis.document=had;}
  const land=read('terrain.ts');
  assert.match(land,/const hull = !this\.bareLand && !\(/);assert.match(land,/canopy: this\.bareLand \? Math\.min\(canopy, 1\.55\) : canopy, roadDist/);
  assert.match(read('vehicle.ts'),/s\.canopy > 1\.6 \? SURFACES\.brush/,'brush starts above what bare land reports');
  const {JudiqueVillageSite,artTags}=load(read('judique-village-site.ts')+"\nexport { artTags } from './art-tags';",'judique-village-site.ts');
  const solids=on=>{artTags.treeless=on;try{return new JudiqueVillageSite([620000,5090000]).solids.length;}finally{artTags.treeless=false;}};
  const left=solids(false)-solids(true);
  assert.equal(left,18,'ten trees and three birches in Judique have no collision then (five thick trunks are two pieces each): '+left);
  const {granvilleGreenSolids}=load(read('granville-green-data.ts'),'granville-green-data.ts');
  assert.ok(granvilleGreenSolids([0,0]).length>granvilleGreenSolids([0,0],false).length,'nor has the spruce at the green');
}
/** Every file that draws a tree by hand asks first. A new one must do so too, or join the list of files that plant through Trees. */
const handMade=readdirSync(new URL('../web/src/',import.meta.url)).filter(f=>f.endsWith('.ts')&&!['trees.ts','judique-village-yards.ts','art-tags.ts'].includes(f)
  &&/record\([^;]*'tree'|function (conifer|youngTree)\b|=== 'paperBirch'|The lawn's one tree|spruceA/.test(read(f)));
function handTrees(text){
  assert.deepEqual(handMade,['blackstone-house.ts','drlane-house.ts','granville-green.ts','home.ts','judique-village-houses.ts','judique-village-site.ts','judique-village.ts','port-hawkesbury.ts','prince-house.ts','waterfront-park.ts','yard-build.ts'],'files with trees of their own');
  const part=f=>{const at=text.indexOf('// FILE '+f+'\n');return text.slice(at,text.indexOf('// FILE ',at+9)>>>0);};
  for(const [f,...wants] of [
    ['blackstone-house.ts',/if \(!artTags\.treeless\) for \(const \[u, v, r\] of \[\[-14\.8/,/if \(!artTags\.treeless\) \(\[\[-14\.8[^;]+;\s+this\.autumnTree\(/,/if \(!artTags\.treeless\) \{\s+const tgy/],
    ['drlane-house.ts',/if \(!artTags\.treeless\) PINES\.forEach\(/],['granville-green.ts',/if \(!artTags\.treeless\) \{\s+const sp = G\.spruce/,/granvilleGreenSolids\(village, !artTags\.treeless\)/],
    ['home.ts',/if \(!artTags\.treeless\) this\.snags\(/],['judique-village-houses.ts',/kind === 'paperBirch'\) \{\s+if \(artTags\.treeless\) return;/],
    ['judique-village.ts',/function conifer\([^\n]+\n  if \(artTags\.treeless\) return;/],['port-hawkesbury.ts',/function youngTree\([^\n]+\n  if \(k\.low \|\| artTags\.treeless\) return;/],
    ['prince-house.ts',/if \(!artTags\.treeless\) \{\s+const ou = /,/if \(!artTags\.treeless\) \{\s+const start1=m\.pos\.length\/3;\s+const tu = /],
    ['waterfront-park.ts',/if \(!artTags\.treeless \|\| !trees\.includes\(col\)\) addEvergreen\(/],['yard-build.ts',/if \(!artTags\.treeless\) \{\s+on\(c, 17, -41\.5\);[^}]+\}\s+c\.solid\(17, -41\.5/],
  ])for(const want of wants)assert.match(part(f),want,f+' leaves its trees out');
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
  // Only Play-Doh changes a shape. Today's look and the other styles keep every one.
  const shapes=id=>{globalThis.location={search:'?mode=explore&style='+id,hostname:'localhost',pathname:'/'};globalThis.document={getElementById:()=>({}),addEventListener(){}};globalThis.addEventListener??=()=>{};
    try{return load(text,'art-style-choice.ts').ART_SHAPES;}finally{delete globalThis.document;}};
  for(const id of ['today','poster','tide','village','vivid'])assert.deepEqual(shapes(id),{},id+' keeps today\'s shapes');
  assert.deepEqual(shapes('playdoh'),{trees:'dough',grass:false,mirror:false,wideLand:true},'Play-Doh is simpler');
  assert.deepEqual(shapes('topo'),{trees:'none',grid:true,grass:false,mirror:false},'the map has no trees');
}

/** LS5 takes these files at a fixed commit. An import of any other file would break its build. TypeScript finds the
 * imports. Its quick search misses `export * as`, so the statements are read too. */
const SHARED=['art-style-list.ts','art-styles.ts','art-map.ts','art-dough.ts','art-dough-shapes.ts','topo-labels.ts'];
const ts=require('typescript');
function sharedFiles(text){
  const files=text.split(/^\/\/ FILE .*\n/m).slice(1);
  assert.equal(files.length,SHARED.length,'every shared file');
  let found=0;
  files.forEach((file,i)=>{
    const from=new Set([...ts.preProcessFile(file,true,true).importedFiles.map(f=>f.fileName),
      ...ts.createSourceFile('a.ts',file,ts.ScriptTarget.Latest).statements.flatMap(s=>s.moduleSpecifier?[s.moduleSpecifier.text]:[])]);
    found+=from.size;
    // Only the height numbers make meshes, so only they may use three.js. Both games have it.
    for(const f of from)assert.ok(f==='three'&&SHARED[i]==='topo-labels.ts'||SHARED.includes(f.replace('./','')+'.ts'),'a file that LS5 uses imports '+f);
  });
  assert.ok(found>=2,'the imports were found');
}
// Each of these must be found in a shared file.
for(const line of ["import { a, // one; two\n  b } from './mode';","import { a } from\n  './mode';","import type { ArtStyleId } from './art-style-list'; import './mode';",'import "./mode";',"  export * from './mode';",
  "const a = import( /* late */ './mode');","import mode = require('./mode');","type A = import('./mode').Mode;",
  "export * as mode from './mode';","export type * as mode from './mode';"])
  assert.throws(()=>sharedFiles(SHARED.map(f=>`// FILE ${f}\n`+read(f)+(f==='art-map.ts'?line+'\n':'')).join('\n')),/imports \.\/mode/,'not found: '+line);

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

function clayMaterials(text){ for(const id of CLAY)clayMaterial(text,id); }
function clayMaterial(text,id){
  const {installArtStyle,THREE,artTags,WALLS}=load(text+'\nexport { THREE, artTags, WALLS };','art-style.ts');
  const C=THREE.ShaderChunk,start=C.common.length;
  checkOriginal(installArtStyle,THREE,id,false);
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
  assert.match(opaque,STYLES[id].tubs?/if \(artTreeHue < 0\.0\) \{\s+paint = paint\.r > 0\.35 \?[^;]+;\s+\} else \{\s+\/\/ One ball, one tub\.\s+paint = artTreeHue > 9\.0 \? vec3\([^)]+\) : artTreeHue < 0\.67/:/if \(artTreeHue < 0\.0\) \{\s+paint = mix\([^;]+;\s+\} else \{\s+vec3 leaf/,'wood and foliage have different paints');
  assert.match(opaque,/float frost = min\(artM\.w,[^;]+;\s+if \(artTreeHue < 0\.0\) frost \*= smoothstep\([^;]+vColor\.b - vColor\.r\);/,'pale bark stays warm in snow');
  const face=opaque.match(/if \(artKind == 6\.0 && vColor\.g > 0\.80\) \{[^}]*float nightFace = ([\d.]+) \+ [^;]+;\s+outgoingLight = mix\(outgoingLight, diffuseColor\.rgb, mix\(0\.92, nightFace, artM\.y\)\);/);
  assert.ok(face&&+face[1]>=0.45,'a sign face stays readable without headlights while backs and posts stay dark');
  const rgb=h=>'vec3('+new THREE.Color(h).toArray().map(n=>n.toFixed(5)).join(', ')+')',road=STYLES[id].road;
  assert.ok(opaque.includes(`if (line > 0) paint = line == 1 ? ${rgb(road.yellow)} : ${rgb(road.white)};`),'measured lane colours');
  assert.match(opaque,/if \(line > 0\) outgoingLight = mix\(outgoingLight, paint \* \(0\.48 \+ 0\.62 \* pool\), artM\.y\);/,'headlights affect stripe brightness only');
  streetLines(opaque,'paint');
  assert.ok(opaque.includes('if (artKind == 0.0 || (artKind == 5.0 && line == 0)) {'),'curbs and brick take a paint of their own');
  assert.ok(opaque.includes(`) paint = ${rgb(STYLES[id].tubs?road.yellow:road.white)};\n    else if (part == `),'house trim: yellow dough, white clay');
}

/** One material draws a street's lines, curbs, brick, grass strips and patches. Only the lines may take the line paint. */
function streetLines(opaque,name){
  const rule=opaque.match(new RegExp('line = ('+name+'\\.r > [^;]+);'))?.[1];assert.ok(rule,'the rule for a street line');
  const line=([r,g,b])=>Function(name,'min','return '+rule)({r,g,b},Math.min);
  const tints=Object.fromEntries([...read('hawkesbury-streets.ts').match(/^const tones = \{([\s\S]+?)\} as const;/m)[1].matchAll(/(\w+): \[([^\]]+)\]/g)].map(m=>[m[1],m[2].split(',').map(Number)]));
  const paints=[...read('road-paint.ts').matchAll(/\[(\d[\d.]*, [\d.]+, [\d.]+)\]/g)].map(m=>m[1].split(',').map(Number));
  assert.equal(paints.length,3,'worn yellow, yellow and white paint');assert.deepEqual(paints.map(line),[1,1,2],'painted lines');
  for(const [tone,want] of Object.entries({yellow:1,faded:1,white:2,curb:0,asphalt:0,concrete:0,brick:0,median:0,patch:0,stone:0,paleStone:0,cap:0,access:0,edge:0,joint:0,iron:0,slot:0}))assert.equal(line(tints[tone]),want,'street paint: '+tone);
  const own=(file,find)=>{const m=read(file).match(find);assert.ok(m,'paint in '+file);return m[1].split(',').map(Number);};
  assert.equal(line(own('hawkesbury-verges.ts',/timber \? \[([^\]]+)\]/)),0,'brown boards');
  assert.equal(line(own('hawkesbury-townlot.ts',/curb\?\[[^\]]+\]:\[([^\]]+)\]/)),1,'the faded parking lines of the Town Centre');
  assert.equal(line(own('hawkesbury-riprap.ts',/\[(\.833,\.732,\.388)\]/)),0,'the pale stones on Water Street');
}

function clayPhone(text){ for(const id of CLAY)clayOnPhone(text,id); }
function clayOnPhone(text,id){
  const fresh=()=>load(text+'\nexport { THREE };','art-style.ts');
  const {installArtStyle,THREE}=fresh();
  const C=THREE.ShaderChunk,start=C.common.length,gl={drawingBufferHeight:390},scene={};
  let target=null;
  const renderer={capabilities:{logarithmicDepthBuffer:true},domElement:{height:780},getRenderTarget:()=>target,getContext:()=>gl};
  const live={sunColor:{value:new THREE.Color(1,1,1)},winterCover:{value:0},fogDensity:{value:0.0003}};
  installArtStyle(id,renderer,()=>live,true).air(scene);
  const {opaque_fragment:f,color_vertex:v}=C;
  clayVaryings(C.common.slice(start),v,f);
  assert.ok(v.includes('artTreeHue = leafTint > 0.5 ? instanceColor.r / max(instanceColor.g, 0.001) : -(vColor.r + 0.01);')&&f.includes('paint.r = -artTreeHue - 0.01;'),'even black bark stays below zero');
  assert.ok(f.includes('#if !defined(USE_EMISSIVEMAP) && !defined(ART_FOLIAGE)'),'skip the tag lookup for trees');
  assert.doesNotMatch(C.common,/#define ART_NO_TREE_SNOW/,'a clear live forecast can bring snow later');
  live.winterCover.value=0.7;
  const dry=fresh();
  dry.installArtStyle(id,renderer,()=>({...live,winterCover:undefined}),true).air({});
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
  for(const id of ['poster','tide','topo'])for(const low of [true,false]){
    const {installArtStyle,THREE,artTags}=load(text+'\nexport { THREE, artTags };','art-style.ts');
    const C=THREE.ShaderChunk,{color_vertex,color_pars_vertex}=C;
    artTags.wall=()=>2;
    checkOriginal(installArtStyle,THREE,id,low);
    assert.equal(artTags.wall,undefined,id+' clears the wall palette');
    if(id==='topo'){
      assert.ok(C.color_vertex.endsWith('\n#ifdef ART_PARTS\nartHousePart = artPart;\n#endif\n')&&C.common.includes('varying float artHousePart;')&&C.opaque_fragment.includes('mod(floor(artHousePart + 0.5), 8.0)'),'the map knows the parts of a house');
      assert.doesNotMatch(C.common+C.opaque_fragment,/artTreeHue|artHeight|nightFace/,id+' stays clay-free');
    }else{
      assert.equal(C.color_vertex,color_vertex);assert.equal(C.color_pars_vertex,color_pars_vertex);
      assert.doesNotMatch(C.common+C.opaque_fragment,/artTreeHue|artHeight|artHousePart|ART_PARTS|nightFace/,id+' stays clay-free');
    }
    assert.ok(C.opaque_fragment.includes('gl_FragColor.a *= exp('),id+' keeps its ink');
  }
}

function shaders(text){
  const lib=load(text+"\nexport { THREE }; export { Finish } from './finish';",'art-style.ts'),{restyle}=lib;
  for(const id of CLAY)clayShaders(restyle,STYLES[id]);
  for(const [id,style] of Object.entries(STYLES)){
    const body=(source,head)=>{const i=source.indexOf(head);assert.ok(i>=0,`${id}: the shader lost ${head}`);return source.slice(i+head.length,i+head.length+600);};
    const land=restyle(TERRAIN_FRAG,style),sea=restyle(SEA_FRAG,style);
    // Each of these must exist in the shader and now hold the style's own text.
    for(const [source,head,own] of [
      [land,'vec3 skyAt(vec3 d) {','artSkyAt'],[land,'vec3 applyFog(vec3 col, vec3 world, vec3 cam) {','artFog'],
      [land,'vec3 groundColor(vec2 p, float cls, float big, float mid, float fine) {','artNoise'],
      [land,'vec3 leafColor(float r, float v, float turned, float dull, float red, float yel) {','vec3 c = mix(vec3('],
      [land,'vec3 farForest(vec2 p, float red, float yel, vec2 footprint) {',style.tubs?'float size = sqrt(footprint.x * footprint.y)':'vec3 grove'],
      [land,'float vnoise(vec2 p) {',style.grain>0?'artGrain(p)':'return 0.5;'],
    ])assert.ok(body(source,head).includes(own),`${id}: ${head} is not in the style`);
    for(const head of ['vec3 waterColor(vec3 world, vec3 cam, float depthHint) {','vec3 waterColor(vec3 world, vec3 cam, float depthHint, float footprint) {'])
      assert.match(body(sea,head),/^\s*vec4 mood/,`${id}: the sea, ${head}`);
    if(style.clay)for(const water of [land,sea]){
      const axis=water.indexOf('vec2 axis = artWay('),loop=water.indexOf('for (int i = 0; i < 3; i++)',water.indexOf('float line = 0.0;'));
      assert.ok(axis>=0&&axis<loop,'the glint axis stays outside the loop');
    }
    assert.match(land,/vec3 inlandWaterColor\([^)]*\) \{\s*vec4 mood/,`${id}: lakes and rivers`);
    assert.ok(land.includes(style.map?'surface = rkind < 1.5 ? mix(vec3(':'surface = mix(vec3(')&&land.includes('mark'),`${id}: road paint`);
    assert.ok(body(land,'vec3 applyFog(vec3 col, vec3 world, vec3 cam) {').includes('artMisty('),`${id}: thick fog`);
    const shoulder=style.tubs?'smoothstep(0.40, 0.60, shoulder)':style.clay?'smoothstep(0.22, 0.76, shoulder)':'shoulder * 0.85';
    if(style.map)mapLand(restyle,style,land,sea);
    else if(style.tubs)assert.match(land,/gravel = paved > 0\.5 \? vec3\([^)]+\) : vec3\([^)]+\);\n#ifdef ROAD_PAVEMENT\n    if \(rough > 0\.5\) gravel = vec3\([^\n]*\n#endif\n\s*albedo = mix\(albedo, gravel, smoothstep\(0\.40/,`${id}: a sheet under the road`);
    else assert.ok(/gravel = [^\n]*mix\(0\.62, 0\.52, paved\)[^\n]*\n\s*albedo = mix\(albedo, gravel, /.test(land)&&land.includes('albedo = mix(albedo, gravel, '+shoulder),`${id}: road shoulders are darker`);
    if(!style.map)assert.ok(/#ifdef ROAD_PAVEMENT\n\s*if \(rough < 0\.5\)[^\n]*\n#endif\n\s*gravel = [^\n]*paved/.test(land),`${id}: a rough stretch keeps its grassy verge, and only where rough exists`);
    if(!style.tubs&&!style.map)assert.ok(land.includes('surface = mix(gravel, gravel * 0.72, track)')&&!/gravel = [^\n]*paved[^\n]*\n[^\n]*\n[^\n]*surface = mix\(gravel/.test(land)&&land.indexOf('mix(0.62, 0.52, paved)')>land.indexOf('surface = mix(gravel, gravel * 0.72, track)'),`${id}: a gravel road's own surface is not darkened with its shoulder`);
    assert.ok(land.includes('vec3 col = artShade('),`${id}: land light`);
    assert.ok(!land.includes('albedo * light *'),`${id}: old land light`);
    const grass=restyle(read('grass.ts'),style),rock=restyle(COAST_BLOCK_FRAG,style),far=restyle(read('far-land.ts'),style);
    if(id==='tide')tideGround(restyle,style,land,sea,rock);
    assert.ok(grass.includes(style.print?'applyFog(artUnlit(artShade(':'applyFog(artShade(')&&grass.includes('vec4(col, 0.0)'),`${id}: grass`);
    assert.ok(rock.includes('applyFog(artShade('),`${id}: shore rocks`);
    assert.ok(far.includes('vec3 silhouette = art_far('),`${id}: far land`);
    for(const [name,source,feature] of [['1884',CART_TERRAIN_FRAG,'float cartRut ='],['stunt',STUNT_TERRAIN_FRAG,'vec3 siteWorked=']]){
      const styled=restyle(source,style);
      assert.ok(styled.includes(feature)&&styled.includes(style.tubs?'vec2 outward = ':style.map?'vec2 away = ':'mark = smoothstep('),`${id}: the ${name} roads`);
      if(!style.map)assert.ok(/#ifdef ROAD_PAVEMENT\n\s*if \(rough < 0\.5\)/.test(styled),`${id}: guarded ${name} verge`);
      assert.equal(restyle(styled,style),styled,`a second pass changes nothing in ${name}`);
    }
    assert.equal(restyle(land,style),land,'a second pass changes nothing');
    for(const [name,source] of [['paved',pavedGroundShader(TERRAIN_FRAG)],['paved stunt',pavedGroundShader(STUNT_TERRAIN_FRAG)],['snowy',weatherTerrainFragment(pavedGroundShader(TERRAIN_FRAG),true,true)]]){
      const styled=restyle(source,style);assert.notEqual(styled,source);assert.equal(restyle(styled,style),styled,`${id}: a second pass changes nothing in ${name} land`);
    }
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
  const edges=art.fragment(FINAL_FRAG);
  assert.ok(edges.includes('most = max(most, 2.0 - ra - rb)') && !edges.includes('nearest = z'),
    'poster outlines only foreground silhouettes using their own ink mask');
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

/** Check the final expressions, including the paths that override the coastal paint inside the quarry. */
function tideGround(restyle,style,land,sea,rock){
  // Both grit and speck are noise mixed with 0.5. Check the brightest loose stone against the road's actual cut.
  const gain=Number(land.match(/surface = mix\(gravel, gravel \* 0\.72, track\);\s*surface \*= ([\d.]+);/)?.[1]);
  const cut=land.match(/clamp\(artLum\(surface\) \/ ([\d.]+), [\d.]+, ([\d.]+)\)/);
  const peak=0.5+style.grain*0.5,stone=(a,b)=>a+(b-a)*peak;
  const luma=0.2126*stone(0.2,0.3)+0.7152*stone(0.18,0.27)+0.0722*stone(0.15,0.23);
  assert.ok(gain>0&&cut&&luma*(0.8+0.4*peak)*gain<cut[1]*cut[2],'Tide gravel keeps the tracks below clipping');
  const low=land.slice(land.indexOf('vec3 rock = vec3(0.69'),land.indexOf('vec3 beds = vec3(0.29'));
  assert.match(low,/#ifdef QUARRY\s+rock = [^\n]+\s+#endif\s+#ifdef QUARRY\s+vec3 stone = [^\n]*dot\(normal, sunDir\)/,'LOW quarry light follows the rock override');
  assert.match(low,/#else\s+float rib = [^\n]+\s+float stone = [^\n]*dot\(normal, sunDir\)[^\n]*rib\);/,'LOW coastal ribs');
  assert.ok(low.includes('mix(albedo, rock * stone, w.x)'),'LOW shaded gypsum reaches the surface');
  assert.match(land,/mix\(albedo, gypsum \* [^\n]+dot\(normal, sunDir\)[^\n]+broad[^\n]+w\.x\)/,'desktop quarry gypsum');
  assert.match(land,/mix\(albedo, gypsum \* [^\n]+dot\(normal, sunDir\)[^\n]+ribs[^\n]+w\.x\)/,'desktop coastal gypsum');
  assert.ok(land.includes('sand = vec3(.83,.805,.74) * stone;')&&/sandGrain\) \* [^\n]*dot\(normal, sunDir\)/.test(land),'both quarry floors');
  const dust='0.29*vec3(.74,.72,.66)*(0.92+speck*.14);';
  for(const src of [land,restyle(STUNT_TERRAIN_FRAG,style)])assert.ok(src.includes('if(inQuarry)stone='+dust)&&src.includes('vec3 dust='+dust),'the quarry overlay matches the road dust');
  assert.match(rock,/applyFog\(artShade\(mineral \* [^\n]*dot\(n, sunDir\)/,'shaded coast blocks');
  assert.match(restyle(CAUSEWAY_BOULDER_FRAG,style),/applyFog\(artShade\(mineral \* [\d.]+, light,/,'the causeway has dark boulders and no gypsum side grain');
  const winter=restyle(weatherTerrainFragment(TERRAIN_FRAG,true,true),style);
  assert.match(winter,/float snowFace = [^\n]*dot\(n, sunDir\)[^\n]*\s+vec3 snow = [^\n]*snowFace/,'snow banks follow the light');
  for(const src of [land,restyle(GROUND_COLOR,style)])assert.ok(src.includes('clamp(tufts, -0.56, 0.56)'),'Tide grass has bounded variation');
  assert.match(land,/mean = mix\(mean,[^\n]+\s+return mix\(grove, mean, 0\.46/,'Tide keeps relief in the far forest');
  for(const water of [land,sea])assert.match(water,/float taper = [^\n]+\s+float stroke = taper \*/,'Tide tapers both inland and sea glints');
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
  assert.ok(read('car-switch.ts').includes('return artTags.on ? tagMailCar(buildCar(mailTrim, cleanText)) : reflectMailCar(buildCar(mailTrim, cleanText));'),'the mail car is labelled only in a style');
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
const {FINAL_FRAG}=load(read('finish.ts')+'\nexport { FINAL_FRAG };','finish.ts');
assert.ok(FINAL_FRAG.includes('  col = aces(col);'),'finish.ts: the tone curve line');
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
// Each install needs its own three.js chunks. Otherwise the second style inherits the first one's shader text.
function installed(text,id,live,low=false){
  const E=load(text+"\nexport { ShaderChunk, ShaderMaterial, FogExp2, Color } from 'three';",'art-style.ts');
  return {E,fin:E.installArtStyle(id,{},()=>live,low),C:E.ShaderChunk};
}
/** The real install, with three.js: fog, snow and night reach ordinary materials, labels decode, outlines fade in fog. */
function engine(text){
  const u=v=>({value:v}),live={},scene={},{E,fin,C}=installed(text,'poster',live);
  Object.assign(live,{sunDir:u(new E.Color()),sunColor:u(new E.Color(0,0,0)),skyColor:u(new E.Color()),time:u(0),fogDensity:u(0.0003),winterCover:u(0.7)});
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
  const village=installed(text,'village',live),vivid=installed(text,'vivid',live);
  for(const [id,chunks,finish] of [['poster',C,fin],['village',village.C,village.fin],['vivid',vivid.C,vivid.fin]]){
    assert.doesNotMatch(chunks.common+chunks.opaque_fragment+finish.fragment(FINAL_FRAG),/\bartDaylight\b|\bartNight\b/,id+' keeps its own daylight and ink');
  }
}
// A clear phone sky. Follow one patch of a crown as it turns to face the sun.
// Keep its height and view fixed. The gold rim can only add light, so sample just before it.
function crownLight(E,lit){
  const {air,ground,soft,finish}=STYLES.tide,rgb=hex=>new E.Color(hex).toArray();
  const mix=(a,b,t)=>a+(b-a)*t,luma=([r,g,b])=>0.2126*r+0.7152*g+0.0722*b;
  const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  // After the dot products every operation in this part of the generated shader works one channel at a time.
  const start=lit.indexOf('float sunward ='),end=lit.indexOf('artCol += vec3(',start);
  assert.ok(start>=0&&end>start,'crown light before the rim');
  const body=lit.slice(start,end).replace(/#ifdef TONE_MAPPING|#endif/g,'').replace(/\b(float|vec3)\b/g,'let')
    .replace('dot(normal, viewMatrix[1].xyz)','normalY').replaceAll('dot(normal, directionalLights[0].direction)','nl')
    .replace('-dot(artView, directionalLights[0].direction)','0').replace('art_shade(artM)','skyTint')
    .replace('art_level(artM)','level').replace('artDaylight(artM)','day');
  const channel=new Function('mix','smoothstep','max','artM','normalY','nl','sunlight','artBase','artCol','skyTint','level','day',body+'return artCol;')
    .bind(null,mix,smooth,Math.max,{y:0,z:0,w:0});
  for(let degrees=0;degrees<=60;degrees++){
    // main.ts solarColors and hemisphere fill, then artShade on a Lambert surface.
    const low=Math.min(1,degrees/35),sunY=Math.sin(degrees*Math.PI/180);
    const sun=luma([1,0.62+0.3*low,0.36+0.5*low])*(2.2+2.3*low)/Math.PI;
    const sky=luma([0.30,0.44,0.72])*(0.55+0.5*low)*3.2/Math.PI,soil=luma([0.22,0.20,0.15])*3.2/Math.PI;
    const dusk=1-smooth(0.40,0.56,0.36+0.5*low),day=1-smooth(0,0.5,dusk),level=mix(air.day.level,air.dusk.level,dusk);
    const colour=k=>{const evening=rgb(air.dusk[k]);return rgb(air.day[k]).map((v,c)=>mix(v,evening[c],dusk));};
    const shade=colour('shade'),litTint=colour('lit'),bright=colour('bright');
    for(const leaf of ['red','gold','green','conifer'])for(const up of [0.25,0.5,0.75]){
      const paint=rgb(ground[leaf]);
      let previous=0;
      for(let i=-100;i<=100;i++){
        const nl=i/100,direct=Math.max(nl,0),light=mix(soil,sky,up)+direct*sun;
        const k=(light-0.95*sky)/(sun*Math.max(sunY,0.10)+0.25*sky),t=smooth(0.5-soft,0.5+soft,k);
        const b=smooth(1.7-1.4*soft,1.7+1.4*soft,k)*t;
        const base=paint.map((v,c)=>v*mix(mix(shade[c],litTint[c],t),bright[c],b)*level);
        const gain=1-finish.shade*day*(1-smooth(0.025,0.15,luma(base)));
        const y=luma(base.map((v,c)=>channel(2*up-1,nl,direct,paint[c],v*gain,shade[c],level,day)));
        assert.ok(y>=previous-1e-9,`${leaf} crown darkens at ${degrees}° sun, dot(normal,L) = ${nl}`);
        if(i===100)assert.ok(y>=luma(base)*gain-1e-9,'a crown facing the sun reaches full light');
        previous=y;
      }
    }
  }
}
function tideEngine(text){
  const sunColor={value:{}},{E,fin,C}=installed(text,'tide',{sunColor}),lit=C.opaque_fragment,ink=fin.fragment(FINAL_FRAG);
  const sky={vertexShader:'',fragmentShader:'',uniforms:{}};
  new E.ShaderMaterial({name:'SkyShader'}).onBeforeCompile(sky);
  assert.ok(!sky.fragmentShader.includes('artCloudBank')&&sky.fragmentShader.includes('bank = min(bank, 1.0)'),'bounded etched streaks');
  assert.match(sky.fragmentShader,/vec3 blanket = [^\n]+\s+vec3 air = [^\n]+blanket[^\n]*\s+col = mix\(col, air, [^\n]*mood\.z/,'grey sky covers the sun');
  assert.match(lit,/#ifdef ART_TREE\s+vec3 artBase = artLeaf[\s\S]*float frost = artM\.w [^\n]+\s+artBase = mix\([^\n]*frost\);/,'snow on dark needles');
  assert.match(lit,/#ifdef ART_TREE\s+float sunlight = [^\n]*artLum\(artSun\)[\s\S]*canopy, [^\n]*1\.0 - artM\.z[\s\S]*rim \* sunward/,'cloud light and sunward crown rim');
  assert.ok(lit.includes(`canopy *= ${(1-STYLES.tide.finish.shade).toFixed(5)};`),'direct canopy uses the desktop shade strength');
  assert.match(C.common,/float artDaylight[^\n]*max\(m\.x, max\(m\.y, m\.z\)\)/,'daylight contrast fades at dusk, at night and under cloud');
  assert.ok(STYLES.tide.finish.shade>0&&C.common.includes(`tint *= 1.0 - ${STYLES.tide.finish.shade.toFixed(5)} * artDaylight(mood)`),'direct contrast uses the picture shade strength');
  assert.match(C.common,/#ifdef TONE_MAPPING\s+tint \*= [^\n]*artDaylight\(mood\)[^\n]*artLum\(paint \* tint\)/,'direct daylight contrast protects highlights');
  assert.doesNotMatch(lit.replace(/#ifdef TONE_MAPPING\b[^#]*#endif/g,''),/\b(artDaylight|flank|litCrown)\b|\b(canopy|fade) \*=/,'desktop trees never need direct-only functions');
  const copper=lit.match(/float flank = smoothstep\([^\n]+facing\);\s+canopy = mix\([^\n]*artBase \* ([\d.]+) \* gain \* flank \* flank, artDaylight\(artM\)\);/);
  assert.ok(Number(copper?.[1])>0,'direct daylight brings copper to the sunward flank');
  assert.match(lit,/artCol \+= artBase \* shade [^\n]*max\(artM.z, [^\n]*backlight\)/,'backlit foliage keeps its colour');
  assert.ok(ink.includes('float face = ')&&ink.includes('edge * face')&&!ink.includes('nearest = z'),'ink needs a face behind the edge');
  const picture={vertexShader:'',fragmentShader:ink,uniforms:{uSunColor:{value:null}}};
  new E.ShaderMaterial().onBeforeCompile(picture);
  assert.equal(picture.uniforms.uSunColor,sunColor,'the picture follows live sunlight');
  assert.ok(C.common.includes('float night = 1.0 - smoothstep(0.03, 0.55, artLum(sunC));'),'artMood darkens as sunlight fades');
  assert.ok(ink.includes('float artNight = 1.0 - smoothstep(0.03, 0.55, luma(uSunColor));')&&ink.includes('artInk(d) * (1.0 - 0.9 * artNight)'),'ink fades with artMood through twilight');
  assert.match(lit,/artKind == 4\.0\) \{[^{}]*float head = [^\n]*0\.005\);\s+float tail = [^\n]*0\.005\);/,'only passing traffic lights its lenses');
  const paint=lit.slice(lit.indexOf('vec3 artBase = artPaint('),lit.indexOf('vec3 artCol = artShade('));
  streetLines(paint,'diffuseColor');
  const inkOf=h=>'vec3('+new E.Color(h).toArray().map(n=>n.toFixed(5)).join(', ')+')',{yellow,white}=STYLES.tide.road;
  assert.ok(paint.includes(`if (line > 0) artBase = line == 1 ? ${inkOf(yellow)} : ${inkOf(white)};`),'Tide paints the lines, and only the lines');
  assert.match(paint,/else if \(artKind == 0\.0 && [^\n]+ line = diffuseColor\.b < 0\.35 \? 1 : 2;/,'the bridges keep both stripes');
  assert.ok(!paint.includes('gl_FrontFacing')&&paint.includes('artKind == 5.0')&&paint.includes('distance(diffuseColor.rgb'),'stripe paint on either face comes before light');
  assert.match(C.shadowmap_vertex,/shadowWorldNormal.y < -0\.92 && [^\n]*vColor\.rgb[^\n]*shadowWorldNormal = -shadowWorldNormal;/,'approach stripes sample shadows above the deck');
  // Compare the shader with the paints the game actually supplies, including the single-sided swing bridge.
  const rgb=(src,re)=>Array.from(src.matchAll(re),m=>m[1].split(',').map(Number));
  const stripes=rgb(read('modern-bridges.ts'),/stripe\([^;\n]*?,\[([\d., ]+)\]\)/g);
  assert.equal(stripes.length,2,'both bridge paints');
  assert.deepEqual(rgb(read('swing-bridge.ts'),/STRIPE_(?:YELLOW|WHITE): RGB = \[([^\]]+)\]/g),stripes,'same paints on the swing bridge');
  const glass=rgb(read('buildings.ts'),/const glass: RGB = as\(\[([^\]]+)\]/g);
  const lamps=rgb(read('parked.ts'),/(?:LAMP|TAIL): RGB = \[([^\]]+)\]/g);
  assert.equal(glass.length,1,'the window paint');assert.equal(lamps.length,2,'both lens paints');
  assert.deepEqual(rgb(lit,/distance\(diffuseColor\.rgb, vec3\(([^)]+)\)/g),[...stripes,...glass,...lamps],'Tide recognises the actual stripe, pane and lens paints');
  crownLight(E,lit);
}
// The engine and the trees with the shared dough files in them, so that a mutant can reach both.
const inline=(file,shared)=>{
  const text=read(file),line=new RegExp(`^import \\{[^}]*\\} from '\\./${shared}';$`,'m');assert.match(text,line);
  return text.replace(line,()=>read(shared+'.ts').replace(/^export /gm,''));
};
const parts=[[choice,read('art-style-choice.ts')],[shaders,read('art-style.ts')],[onDemand,read('main.ts')],[phone,read('finish-choice.ts')],[houseParts,read('buildings.ts')],[engine,read('art-style.ts')],[clayMaterials,read('art-style.ts')],[otherMaterials,read('art-style.ts')],[clayPhone,read('art-style.ts')],[tideEngine,read('art-style.ts')],[settings,read('art-styles.ts')],
  [doughPaints,read('art-styles.ts')],[doughSearch,inline('art-style.ts','art-dough')],[doughShapes,inline('trees.ts','art-dough-shapes')],[wideLand,read('terrain.ts')],
  [mapNumbers,read('topo-labels.ts')],[rockStrokes,read('art-map.ts')],[treeless,read('main.ts')],[handTrees,handMade.map(f=>`// FILE ${f}\n`+read(f)).join('\n')+'\n// FILE end\n'],
  [sharedFiles,SHARED.map(f=>`// FILE ${f}\n`+read(f)).join('\n')]];
for(const [test,text] of parts)test(text);
console.log('PASS art-styles: choice, every replaced shader line, loaded on demand, no pass on a phone, 16 dough paints and simple dough shapes, a map with contours and no trees');
if(process.argv.includes('--mutations')){
  const flank=parts[9][1].match(/  float flank = [^\n]+\n  canopy = mix\([^\n]+\n/)[0];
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
    ['wall labels leak to other styles',7,'    delete artTags.wall;\n',''],
    ['clay inputs leak to another style',7,'if (s.clay) {\n    artTags.wall','if (true) {\n    artTags.wall'],
    ['night sign face goes dark',6,'nightFace = 0.54','nightFace = 0.0'],
    ['sign backs glow',6,' && vColor.g > 0.80',''],
    ['measured lane colours swapped',6,'paint = line == 1 ?','paint = line == 2 ?'],
    ['faded parking lines lose their yellow',6,'.b < 0.52 * ','.b < 0.5 * '],
    ['a curb in line white',6,'.b)) > 0.6 ? 2','.b)) > 0.5 ? 2'],
    ['white house trim in Play-Doh',6,'vec(s.tubs ? s.road.yellow : s.road.white)','vec(s.road.white)'],
    ['a brown board in line yellow',6,'.r > 0.4 && ','.r > 0.2 && '],
    ['curbs and brick left bare',6,'if (artKind == 0.0 || (artKind == 5.0 && line == 0)) {','if (artKind == 0.0) {'],
    ['lane stripe loses night response',6,'if (line > 0) outgoingLight = mix','if (line > 2) outgoingLight = mix'],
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
    // Poster and Village swap some of the same lines. Mutate Tide's own swap.
    ['Tide track swap missed',1,"swap('float track = smoothstep(","swap('float track  = smoothstep(",'  if (s.fieldRelief) {\n'],
    ['Tide gravel clips',1,'surface *= 0.87;','surface *= 1.4;'],
    ['LOW gypsum missed',1,"swap('  albedo = mix(albedo, rock, w.x);'","swap('  albedo = mix(albedo, rock, w.y);'"],
    ['LOW quarry override lost',1,"stoneLight('normal', 'fine - 0.5')","stoneLight('sunDir', 'fine - 0.5')"],
    ['LOW coastal ribs lost',1,'0.16 * rib);','0.16);'],
    ['desktop quarry gypsum missed',1,"swap('    albedo=mix(albedo,gypsum,w.x);'","swap('    albedo=mix(albedo, gypsum,w.x);'"],
    ['desktop coastal gypsum missed',1,"swap('    albedo = mix(albedo, gypsum, w.x);'","swap('    albedo=mix(albedo, gypsum, w.x);'"],
    ['LOW quarry floor white',1,"swap('sand = vec3(.83,","swap('sand  = vec3(.83,"],
    ['desktop quarry floor white',1,"const sand = 'sand = mix(","const sand = 'sand  = mix("],
    ['white quarry pad rims',1,"'if(inQuarry)stone='","'if(inQuarry)stone ='"],
    ['quarry road dust too bright',1,"'vec3 dust='","'vec3 dust ='"],
    ['coast blocks white',1,'const mineral = s.fieldRelief','const mineral = false'],
    ['gypsum leaks into causeway boulders',1," && source.includes('float side=hash(')",''],
    ['Tide snow swap missed',1,"swap('vec3 snow = mix(","swap('vec3 snow  = mix(",'  if (s.snow !== undefined) '],
    ['unbounded grass',1,'clamp(tufts, -0.56, 0.56)','tufts'],
    ['uniform far forest',1,'mean = mix(mean,','mean = max(mean,'],
    ['square wave tips',1,'float stroke = taper *','float stroke = 1.0 *'],
    ['no frost on needles',9,'float frost = artM.w','float frost = 0.0'],
    ['clear sky under cloud',9,'col = mix(col, air,','col = mix(col, col,'],
    ['unbounded sky streaks',9,'min(bank, 1.0)','bank'],
    ['no sunward rim',9,'rim * sunward','rim * 0.0'],
    ['maples black under cloud',9,'shade * (1.0 - artM.z)','shade'],
    ['phone loses the shade setting',9,'num(1 - s.finish.shade)','num(0.1)'],
    ['phone contrast set to zero',9,'num(s.finish.shade)','num(0)'],
    ['direct crown outside TONE_MAPPING',9,flank,'  #endif\n'+flank+'  #ifdef TONE_MAPPING\n'],
    ...['  canopy *= ${num(1 - s.finish.shade)};\n','  fade *= max(artM.y, max(artM.z, artM.w));\n'].map(line=>
      ['direct '+line.trim().split(' ')[0]+' outside TONE_MAPPING',9,line,'  #endif\n'+line+'  #ifdef TONE_MAPPING\n']),
    ['crown loses copper flank',9,' + artBase * 0.16 * gain * flank * flank',''],
    ['shade fades before the sun reaches the crown',9,'fade *= max(artM.y, max(artM.z, artM.w));','fade *= 1.0;'],
    ['sun never reaches the crown',9,'max(litCrown - artCol, 0.0)','0.0'],
    ['other styles get the daylight function',5,'s.rimOnly ? `#ifdef TONE_MAPPING\n// Clear','true ? `#ifdef TONE_MAPPING\n// Clear'],
    ['other styles get phone contrast',5,'s.rimOnly ? `#ifdef TONE_MAPPING\n  tint','true ? `#ifdef TONE_MAPPING\n  tint'],
    ['other styles get Tide night ink',5,'const night = s.rimOnly ?','const night = true ?'],
    ['daylight contrast in rain',9,'max(m.x, max(m.y, m.z))','max(m.x, m.y)'],
    ['direct highlights darkened',9,'artLum(paint * tint)','0.0'],
    ['night crowns use daylight contrast',9,'artDaylight(artM));','1.0);'],
    ['backlit crowns lose their colour',9,'max(artM.z, 0.65 * backlight)','artM.z'],
    ['lit wires',9,'edge * face','edge'],
    ['missing picture sun',9,'shader.uniforms.uSunColor = light().sunColor','shader.uniforms.uSunColor = undefined'],
    ['night and day reversed',9,'1.0 - smoothstep(0.03, 0.55,','smoothstep(0.03, 0.55,'],
    ['ink steps at sunset',9,"nightAmount('luma(uSunColor)')","'step(0.3, uCurve.x)'"],
    ['night ink at full strength',9,'1.0 - 0.9 * artNight','1.0'],
    ['no traffic tag',9,'artKind == 4.0','artKind == 0.0','// Only the panes on tagged buildings'],
    ['traffic misses half precision lenses',9,'0.9, 0.9, 0.82)), 0.005','0.9, 0.9, 0.82)), 0.0001'],
    ['front stripe missed',9,'artKind == 0.0 && dot(normal','!gl_FrontFacing && artKind == 0.0 && dot(normal'],
    ['stripe samples beneath bridge',9,'shadowWorldNormal = -shadowWorldNormal;','shadowWorldNormal = shadowWorldNormal;'],
    ['Tide lines swapped',9,'artBase = line == 1 ?','artBase = line == 2 ?'],
    ['every street surface is a line in Tide',9,'if (line > 0) artBase','artBase'],
    ['bridge paint drift',9,'vec3(0.55, 0.40, 0.04)','vec3(0.55, 0.42, 0.04)'],
    ['pane paint drift',9,'vec3(0.065, 0.105, 0.13)','vec3(0.065, 0.105, 0.12)'],
    ['traffic paint drift',9,'vec3(0.9, 0.9, 0.82)','vec3(0.9, 0.9, 0.92)'],
    ...['poster','village','vivid','playdoh','topo'].flatMap(id=>accents.map(k=>[`${id} acquired ${k}`,10,`  ${id}: {`,`  ${id}: { ${k}: ${k==='snow'?0:true},`])),
    ...doughSwaps.map(([name,from])=>['dough lost '+name,1,from,'missing '+from,'  if (s.tubs) {\n    const']),
    ['snow settled in two paints',1,'albedo, clamp(artHeld, 0.0, 1.0));','albedo, 1.0);\n  albedo *= 0.9;'],
    ['grey snow on a road',1,'snowMix = smoothstep(0.5 - cut, 0.5 + cut, ','snowMix = max(0.0, '],
    ['snow painted twice',1,'artHeld = max(artHeld, snowMix);',''],
    ['a lip across a gravel yard',1,' artCover(gravelOverlay);\');',' \');'],
    ['a lip across a lot',1,'artCover(artHeld);',''],
    ['a lip across the woods',1,'    artCover(tree);\n',''],
    ['ledges under the woods',1,'vec3(artTilt.x, artLedge, artTilt.y)','vec3(artTilt.x, 0.0, artTilt.y)'],
    ['a rim round the quarry lakes',1,'    w.yz = vec2(0.0);\n',''],
    ['stone beside a rough stretch',1,'if (rough > 0.5) gravel = ','if (false) gravel = '],
    ['lots painted twice',1,"if (!out.includes('artHeld = max(hardPaved, lotGravel);')) ",''],
    ['a pothole keeps its strip',1,'artStripe *= 1.0 - dent;',''],
    ['17 paints',11,'plum: 0xb1006f','plum: 0xb1006f, grey: 0x808080'],
    ['a pale tub',11,'red: 0xf2142d','red: 0xf2848d'],
    ['no white strip',11,'white: TUBS.white, yellow','white: TUBS.yellow, yellow'],
    ['a yellow edge line',1,'strip.x > strip.y ? ${yellow} : ${white}, mark','strip.x > strip.y ? ${yellow} : ${yellow}, mark'],
    ['a white drag strip',1,'gold || strip.x','strip.x'],
    ['yellow parking lines',1,'mix(albedo,${white},min(1.0,1.9','mix(albedo,${yellow},min(1.0,1.9'],
    ['a paint from outside the tubs',11,'gravel: TUBS.sand','gravel: 0xffb35b'],
    ['sky from outside the tubs',11,'mid: TUBS.pink, low: TUBS.orange','mid: 0xff6060, low: TUBS.orange'],
    ['dull paint read too strongly',12,'mix(1.7, 1.0, smoothstep(0.38, 0.60','mix(1.7, 1.7, smoothstep(0.38, 0.60'],
    ['a sign in tubs',12,'if (min(under.r, min(under.g, under.b)) < (artKind == 6.0 ? 0.80 : 0.97)) paint','if (true) paint'],
    ['doors keep their own paint',12,'else paint = artTub(paint);','else paint = paint;'],
    ['twenty lists of dough trees',13,'return this.sizes.length ? doughShape(kind) :','return false ? 0 :'],
    ['far dough trees as fine as near ones',13,'far > SPECK_FROM ? 2','false ? 2'],
    ['leaves in winter',13,'this.bare = winterBranches;',''],
    ['a bare tree in leaf colour',13,'if (this.bare && kind !== 0) col','if (false) col'],
    ['flat trees beside the road on a phone',13,"fine ? this.shapes : body('round')","this.shapes"],
    ['a tree wider than measured',13,': fine ? [[0, 1], [0.38, 0.965]',': fine ? [[0, 1], [1.38, 0.965]'],
    ['wide land leaves a hole',14,'axis.push(seg + 2);','','wideIndex'],
    ['wide land upside down',14,'ids.push(a, b, c, c, b, d);','ids.push(a, c, b, c, d, b);','wideIndex'],
    ['wide land under the car',14,'dist < Math.max(90, face * 30) ? 1','dist < 0 ? 1'],
    ['simple shapes in every style',0,'ART && SHAPES[ART] || {}','SHAPES.playdoh!'],
    ...mapSwaps.map(([name,from])=>['map lost '+name,1,`'${from}`,`'missing ${from}`,name==='contours'||name==='contour slope'||name==='paper'?'    const m = s.map;':'  if (s.map) {\n    // The paper']),
    ['a lot under the paper',1,"out.includes(lots) ? lots : ","false ? lots : "],
    ['brown lines on snow',1,"'artBlue = snowMix;\\n","'\\n"],
    ['contour numbers off the line',15,'(line - e) / g','(line - e)'],
    ['numbers upside down',15,'upX: gx / g, upZ: gz / g','upX: -gx / g, upZ: -gz / g'],
    ['a number on level ground',15,'g < 0.035 || ','g === 0 && false || '],
    ['a sign at the height of another sea',15,'this.sea.y + (metres - this.sea.metres) * this.exag','this.sea.y + metres * this.exag'],
    ['a sign that forgets where the sea is drawn',15,'this.sea.y + (metres - this.sea.metres) * this.exag','(metres - this.sea.metres) * this.exag'],
    ['heights from the zero of the world, not from the sea',15,'this.sea.metres + (y - this.sea.y)','this.sea.y + (y - this.sea.y)'],
    ['every slope has a summit',15,'metres > best.metres - rise','false'],
    ['trees on the map',17,"&& ART_SHAPES.trees !== 'none' ?",'?'],
    ['far woods stand up',17,"bareLand: ART_SHAPES.trees === 'none'",'bareLand: false'],
    ['rock strokes that swing far from the origin',16,'(abs(fall.x) > abs(fall.y) ? p.y : p.x) / 2.2','dot(p, vec2(-fall.y, fall.x)) / 2.2'],
    ['the grid set too late',17,'shared.artGrid = {','shared.later = {'],
    ['a summit cut by its hill',15,'(up + 0.05) * tall','(up - 0.3) * tall'],
    ['a sign behind a ridge',15,'top && !top.seen || ',''],
    ['a summit written twice',15,'k < tops.indexOf(top)','false'],
    ['numbers keep the land',15,', undefined, false);',');'],
    ['a figure on the road',15,'for (let at = -wide / 2, n = Math.max(1, Math.ceil(wide / 12)), k = 0; k <= n; k++) {','for (let at = 0, n = 1, k = 0; k < 1; k++) {'],
    ...handMade.filter(f=>f!=='judique-village-site.ts').map(f=>[`trees at ${f}`,18,'artTags.treeless','false','// FILE '+f+'\n']),
    ['the list needs the page',19,"from './art-style-list'","from './art-style-choice'",'// FILE art-styles.ts'],
    ['a shared file loads three.js',19,"import type { ArtStyle } from './art-styles';","import type { ArtStyle } from './art-styles';\nimport * as THREE from 'three';",'// FILE art-map.ts'],
    ['phone gets the pass',3,"asked === '1' || offered && asked !== '0'","asked !== '0'"],
  ]){
    // `after`, when given, starts the search for the anchor at that text.
    const [test,text]=parts[part],at=text.indexOf(from,text.indexOf(after));assert.ok(text.includes(after)&&at>=0,'mutation anchor: '+name);
    assert.throws(()=>test(text.slice(0,at)+to+text.slice(at+from.length)),{name:'AssertionError'},'survived: '+name);console.log('KILLED '+name);
  }
}
