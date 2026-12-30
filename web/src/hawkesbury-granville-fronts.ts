import type { Kit } from './port-hawkesbury';
import type { Building } from './buildings';
import { frameToMap, v } from './site-kit';

type Wall = [e: number, n: number, az: number, length: number, width: number, turn: number];
const positions = {
  veranda: [627324.96,5052852.54,45,11.61,8.88,-90],
  apartment: [627429.81,5052759.71,52.3,19.4,11.1,-90],
  green: [627551.18,5052575.36,151,19.51,12.73,180],
  bank: [627630.34,5052463.74,148,23.2,13.98,180],
  inn: [627684.29,5052390.13,55,22.36,18.7,-90],
  hall: [627654.85,5052424.67,62,27.91,12.43,-90],
  red: [627830.32,5052301.33,38,23.07,22.62,90],
  blue: [628002.09,5052157.95,35,12.2,11.53,-90],
  whitePorch: [628259.27,5052086.24,18,12.44,9.51,-90],
  yellow: [628347.3,5052047.08,117,11.76,10.83,180],
  paleBlue: [628398.33,5052015.54,121,17.25,10.84,180],
  whiteShutters: [628415.57,5052010.24,29,14.5,14.48,-90],
  twinGables: [628462.81,5051984.95,122,11.15,9.2,180],
  blueShed: [628706.12,5051783.54,121,17.96,16.08,180],
} satisfies Record<string, Wall>;
const white = 0xf0eee3, shadow = 0x353a3b, slate = 0x4b5051, stone = 0xa19b91;
export function granvilleFronts(k: Kit, walls: readonly Building[], exag: number, sea: number, observe?: (building: Building) => void) {
  const drawn: string[] = [];
  const panel = (x: number, w: number, y: number, h: number, d: number, colour: number) =>
    k.facet([v(x-w/2,y,d),v(x+w/2,y,d),v(x+w/2,y+h,d),v(x-w/2,y+h,d)],colour);
  function window(x: number, w: number, y: number, h: number, dark = false) {
    panel(x, w+.19, y-.093, h+.186, .16, white);
    panel(x, w, y, h, .206, dark ? 0x243748 : 0x536b74);
    if (!k.low) {
      panel(x,w,y+h*.65,h*.35,.24,0x7f979d);
      panel(x,w,y+h*.63,.065,.27,white);
      if (w>1.3) panel(x,.068,y,h,.28,white);
    }
  }
  function door(width: number, x: number, colour: number) {
    panel(x,width+.26,0,2.35,.16,white);
    panel(x,width,0,2.24,.193,colour);
    panel(x,width-.23,.44,1.59,.228,0x37454d);
    if (width>1.4) panel(x,.07,0,2.23,.255,white);
    if (!k.low) panel(x+.22,.065,.85,.45,.275,0xcfc9b8);
  }
  function porch(x: number, w: number, y: number, tint: number) {
    k.box(w,.16,.98,x,y,.39,tint,{rx:.14});
    k.box(w,.17,.1,x,y-.105,.89,white);
  }
  function gable(x: number, radius: number, y: number, peak: number, colour: number, roof: number) {
    const run = Math.hypot(radius, peak);
    k.facet([v(x-radius,y,.12),v(x+radius,y,.12),v(x,y+peak,.12)],colour);
    for (const side of [-1,1]) {
      const u=x+side*radius*.5;
      k.box(run+.41,.19,1.69,u,y+peak*.5,-.26,roof,{rz:-side*Math.atan2(peak,radius)});
    }
  }
  function shutters(x: number, y: number, w: number, tint: number, h=1.23) {
    window(x,w,y,h);
    for (const side of [-1,1]) panel(x+side*(w/2+.24),.31,y,h,.189,tint);
  }
  for (const [name,[e,n,az,length,width,turn]] of Object.entries(positions)) {
    const matches = walls.filter(b => !b.shape && (name==='blue' ? b.buildingId===b.id : b.buildingId===undefined) &&
      Math.hypot(b.x-e,b.y-n)<.24 && Math.abs(b.axisDeg-az)<.1 &&
      Math.abs(b.length-length)<.08 && Math.abs(b.width-width)<.08);
    if(matches.length!==1)continue;
    const b=matches[0], end=turn!==180, w=end?b.width:b.length;
    const floor = b.floorGround ?? b.ground;
    if(!Number.isFinite(exag+sea+floor+b.eave+b.ridge) || b.eave < 2.75)continue;
    if ((name==='inn' && b.eave<5.5) || (name==='twinGables' && b.eave<5.1)
        || (name==='blueShed' && b.eave<4.8)) continue;
    const point=frameToMap({e:b.x,n:b.y,az:az+turn},0,(end?b.length:b.width)/2);
    observe?.(b);
    k.atFloor({e:point[0],n:point[1],az:az+turn},sea+(floor-sea)*exag);
    drawn.push(name);
    if(name==='veranda' || name==='blue'){
      const bay=name==='veranda', count=bay?5:7, painted=bay?0x36465c:0x487589;
      const start=bay?0:-2.17, span=bay?w-.25:6.9;
      panel(0,w,0,2.75,.108,painted);
      for(let i=0;i<count;i++){
        const u=start+((i+.5)/count-.5)*span;
        window(u,span/count-.22,.86,1.62,true);
        if(!k.low)panel(u,span/count-.26,.16,.58,.178,painted);
      }
      for(const sign of [-1,1])panel(start+sign*span/2,.13,0,2.79,.25,white);
      porch(0,w,2.89,slate);
      if(bay){
        panel(0,2.24,3.29,2.54,.117,painted);
        window(0,1.83,3.68,1.26);
      }
      else {
        window(2.84,2.45,.9,1.41,true);
        door(1.15,w/2-.76,white);
        if (b.eave > 4.65) for(const x of [-1.21,1.21]) window(x,.99,3.56,1.19);
      }
    }else if(name==='apartment'){
      panel(0,w,0,b.eave-.1,.107,0x8b8985);
      for (const side of [-1,1]) {
        window(side*2.83,1.72,.68,1.94,true);
        window(side*2.81,.96,3.94,1.8);
        k.box(.14,2.99,.14,side*1.72,1.54,.69,white);
        door(.93,side*4.48,0xcfc4ac);
      }
      door(1.22,0,0xbaa382);
      panel(0,1.08,3.29,1.97,.19,0xe9e1d1);
      panel(0,.9,4.09,.91,.235,0x405761);
      k.box(3.91,.21,1.01,0,3.07,.38,white);
      for (const y of [3.19,4.17]) k.box(3.92,.102,.107,0,y,.815,white);
      for (let i=-10;i<=10;i++) panel(i*.187,.062,3.23,.91,.846,white);
    }else if(name==='inn'){
      panel(0,w,0,5.51,.102,white);
      for(const u of [-7.84,-5.66,-3.58,3.58,5.66,7.84]){
        window(u,1.14,3.58,1.4);
        window(u,1.16,.76,1.46,true);
      }
      door(2.14,0,shadow);
      window(0,3.45,3.65,1.19);
      porch(0,w+.38,3.13,slate);
      for(const side of [-1,1])for(let j=0;j<4;j++){
        const x=side*(1.65+j*2.48);
        k.box(.16,2.97,.16,x,1.54,.45,white);
        if(j===3)continue;
        for(const y of [.28,.95])k.box(2.37,.097,.09,x+side*1.24,y,.39,white);
        if(!k.low)for(const d of [-1,1]) k.box(2.42,.078,.07,x+side*1.24,.607,.44+d*.04,white,{rz:d*.27});
      }
      // The central window projects out of the main hipped roof.
      k.box(3.97,1.44,1.91,0,6,-.884,white);
      k.facet([v(-2,6.72,.08),v(2,6.72,.08),v(0,7.7,.08)],white);
      for(const side of [-1,1]) {
        k.box(2.47,.14,2.38,1.04*side,7.21,-.83,slate,{rz:-side*.45});
        window(side*.64,1.04,5.67,.75);
      }
    }else if(name==='bank'){
      panel(0,w,0,2.93,.101,0x747d85);
      for(const x of [-8.76,8.89])window(x,2.1,.92,1.32);
      door(1.86,0,0x3d535c);
      for(const side of [-1,1]){
        window(side*1.95,1.43,.28,1.99);
        k.box(.19,2.88,.18,side*3.97,1.48,.41,white);
        k.box(4.75,.16,1.16,side*2.16,3.37,.42,white,{rz:-side*.32});
      }
      k.facet([v(-4.1,2.73,.124),v(4.1,2.73,.124),v(0,4.04,.124)],0x5d646a);
      panel(0,4.88,2.41,.64,.295,0x365585);
    }else if(name==='green'){
      panel(0,w,0,4.71,.102,0x3b695c);
      for(const x of [-7.48,-4.61,3.45,6.74])window(x,2.05,.49,1.85);
      door(1.43,-1,0x325448);
      porch(1.16,w-.92,2.86,slate);
      for(const x of [-6.8,-2.47,1.55,5.29,8.82])k.box(.11,2.65,.1,x,1.38,.43,white);
      panel(-2.9,6.56,3.24,.61,.175,creamPanel);
      // The street entrance is one level above the parking entrance.
      // Keep the deck at the upper floor as the hill height changes.
      const seaward = frameToMap({e:b.x,n:b.y,az:b.axisDeg+90},0,b.length/2);
      k.atFloor({e:seaward[0],n:seaward[1],az:b.axisDeg+90},sea+(floor-sea)*exag);
      const depth = Math.max(.55,(floor-6.74)*exag);
      const rail = 0x9c8d72, lumber = 0x80735f;
      panel(1.13,9.84,-depth-.28,depth+.51,.109,0x355c50);
      panel(4.32,1.48,-depth+.25,1.73,.142,white);
      panel(4.32,1.27,-depth+.36,1.51,.167,0x283c43);
      panel(.33,1.13,-depth+.12,2.08,.143,white);
      panel(.33,.97,-depth+.17,1.94,.166,0x2f4f46);
      panel(-.93,9.82,.07,3.08,.101,0x3d6758);
      panel(-1.47,1.12,.04,2.1,.154,0x3d493e);
      panel(-1.47,.91,.97,.86,.183,0x28434b);
      k.box(12.4,.18,1.92,0,-.07,.89,lumber);
      for (const u of [-2.31,.42,3.14,5.88]) {
        const h=Math.max(1,depth+.37);
        k.box(.15,h,.16,u,-h/2,1.71,rail);
      }
      for(const [a,z] of [[-6.16,-1.99],[-.48,6.16]]) {
        for (const y of [.14,1.08]) panel((a+z)/2,z-a,y,.095,1.86,rail);
        const n=Math.ceil((z-a)/(k.low ? .48 : .23));
        for(let i=0;i<=n;i++)panel(a+(z-a)*i/n,.071,.15,.98,1.89,lumber);
      }
      const run=6.18, count=Math.min(26,Math.max(4,Math.round(depth/.2)));
      for(let j=0;j<count;j++){
        const y=-depth*j/count, x=-1.97+run*j/count, w=run/count;
        k.facet([v(x,y,1.83),v(x+w,y,1.83),v(x+w,y,3.05),v(x,y,3.05)],rail);
        k.facet([v(x+w,y,1.83),v(x+w,y,3.05),v(x+w,y-.091,3.05),v(x+w,y-.091,1.83)],lumber);
      }
      for(const z of [1.87,3.02]){
        const slant = (y: number, h: number) => k.facet([
          v(-1.97,y,z),v(4.21,y-depth,z),v(4.21,y+h-depth,z),v(-1.97,y+h,z)],lumber);
        slant(-.22,.24);
        slant(.96,.093);
        for(let j=0;j<=5;j++) panel(-1.97+run*j/5,.11,-depth*j/5,1.03,z,rail);
      }
    }else if(name==='red'){
      const red=0x853f38;
      panel(0,w,0,3.14,.101,red);
      for (const x of [-8,-5.39,-2.78])window(x,2.38,1.12,1.38,true);
      door(1.85,1.53,shadow);
      porch(1.53,3.42,2.68,stone);
      k.facet([v(-10,3.06,.122),v(-.4,3.06,.122),v(-5.2,4.98,.122)],red);
      for(const side of [-1,1])k.box(5.34,.22,.38,-5.2+side*2.38,4.01,.166,white,{rz:-side*.39});
    }else if(name==='whitePorch'){
      panel(0,w,0,4.72,.106,0xf0f1eb);
      porch(0,w+.27,2.72,slate);
      for(let i=0;i<6;i++) window(-3.75+i*1.09,.89,.96,1.17,true);
      door(1.11,3.51,0xb33e37);
      for(const x of [-2.93,0,2.93]) shutters(x,3.17,.93,0x8eb4b7);
      gable(0,1.65,5.14,1.48,white,shadow);
      window(0,.73,5.38,.68);
    }else if(name==='yellow'){
      panel(0,w,0,4.72,.107,0xdfbb4e);
      for(const x of [-3.94,0,3.94]) window(x,1.02,3.21,1.29);
      window(-4,1.71,.81,1.36);
      window(4,1.32,.81,1.36);
      panel(0,4.26,0,2.72,.121,white);
      gable(0,2.24,2.62,1.05,0xe3c151,slate);
      for(const side of [-1,1])window(1.39*side,.87,.47,1.68,true);
      door(1.08,0,white);
    }else if(name==='paleBlue' || name==='whiteShutters'){
      const deck=name==='paleBlue', red=0x9c403c;
      panel(0,w,0,2.8,.105,deck?0xb9cedb:0xebeae7);
      // Set single-storey sill heights in metres, independently of the wall width.
      shutters(-w*.29,.88,w*.16,red,1.34);
      for(const x of [w*.12,w*.34]) shutters(x,.96,1.57,red,1.19);
      door(1.04,-w*.09,white);
      if(deck){
        // The red railing runs under the wide window and across the entrance.
        const centre=-w*.15;
        for(const h of [.32,.93]) k.box(6,.085,.074,centre,h,.51,red);
        for(const x of [-2.87,-1.34,1.34,2.87])k.box(.102,.98,.088,centre+x,.52,.51,red);
        if(!k.low)for(let i=-10;i<=10;i++)panel(centre+i*.267,.064,.36,.56,.52,red);
      }
    }else if(name==='twinGables'){
      const charcoal=0x373737;
      panel(0,w,0,5.15,.105,white);
      gable(.4,3.46,4.79,2.78,white,shadow);
      gable(-2.67,2.19,2.93,2.58,white,0x51443b);
      for(const x of [-.33,1.35]) window(x,.88,3.66,1.45,true);
      for(const x of [-3.66,-2.22]){
        const r=.53,y=1.78;
        panel(x,1.18,.12,y-.12,.147,charcoal);
        panel(x,.91,.17,y-.17,.194,0x435761);
        for(let i=0;i<9;i++){
          const a=Math.PI*i/9,b=Math.PI*(i+1)/9;
          k.facet([v(x,y,.178),v(x+r*Math.cos(a),y+r*Math.sin(a),.178),v(x+r*Math.cos(b),y+r*Math.sin(b),.178)],charcoal);
        }
        panel(x,1.13,.88,.073,.211,white);
      }
      window(1.78,2.66,.63,1.71,true);
      porch(1.74,6.55,2.91,0x544436);
      k.box(4.19,.095,.075,-2.42,1.13,.51,charcoal);
      if(!k.low)for(let i=-7;i<=7;i++)panel(-2.42+i*.28,.042,.25,.89,.515,charcoal);
    }else if(name==='blueShed'){
      panel(0,w,0,b.eave-.09,.106,0x596f92);
      panel(0,w,b.eave-.26,.18,.133,slate);
      for(const side of [-1,1])panel(side*(w/2-.12),.18,0,b.eave,.147,slate);
      if(!k.low)for(let i=-21;i<=21;i++)panel(i*.405,.046,.08,b.eave-.32,.131,0x485d83);
    }else{
      panel(0,w,0,3.83,.105,white);
      panel(0,w+.28,3.79,.24,.15,slate);
      porch(0,w+.11,2.71,shadow);
      panel(-.4,6.6,.86,1.24,.14,0xb9b7ab);
      door(1.2,-4.65,white);
    }
  }
  return drawn;
}
const creamPanel = 0xc6c1ac;
