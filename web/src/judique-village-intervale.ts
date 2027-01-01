// The three narrow clearings on Rear Intervale Road, from the spruce
// lawn to the end-on mobile home before the long field.
import { Face, v, type Kit } from './site-kit';
import { HOUSES, type House } from './judique-village-yards';
import { crossGable, sash } from './judique-village-highway';
import { entry, wing } from './judique-village-shore';

type Paint = Kit<never>;
const white = 0xf1f0eb, dark = 0x4e565e, cedar = 0xa56946, glass = 0x374a55;

function picture(k: Paint, face: Face, x: number, y: number, w: number) {
  sash(k,face,x,y,white,w,1.43);
  for (const s of [-1,1]) k.onWall(face,x+s*w*.235,y,.095,1.48,.09,.03,white);
}

function blueHip(k: Paint) {
  const [r,step] = HOUSES.blueHip.rects;
  k.grounded(...r,.67,0x969393,null,'sides');
  k.span(r[0],r[1],.67,3.41,r[2],r[3],0x54829f);
  k.roof({ a0:r[0], a1:r[1], alongX:true, w:r[3], hip0:true, hip1:true,
    eave:3.41, rise:2.12, color:0x7b6963, fascia:white, tex:null, over:.42 });
  const face = new Face('z+',r[3]);
  picture(k,face,-2.46,2.11,3.63);
  entry(k,face,2.45,.66,white);
  k.grounded(...step,.66,0x958d80,null,true);
  for (const side of [-1,1]) {
    const end = new Face(side>0?'x+':'x-',side*r[1]);
    sash(k,end,-2.74,2.15,white,1.25,1.33);
    if (!k.low) sash(k,end,2.05,2.15,white,1.22,1.33);
  }
}

// Two slopes per side, with the loft window set into the taller end.
function loft(k: Paint) {
  const r = HOUSES.loft.rects[0], w = r[1], z = r[3];
  const red = 0x9b392f, knee = w*.69;
  k.grounded(...r,.2,0x817d73,null,'sides');
  k.span(-w,w,.2,2.83,-z,z,red);
  for (const s of [-1,1]) {
    const a = s*(w+.18), b = s*knee, d = z+.21;
    k.facet([v(a,2.68,-d),v(a,2.68,d),v(b,4.54,d),v(b,4.54,-d)],dark);
    k.facet([v(b,4.54,-d),v(b,4.54,d),v(0,5.39,d),v(0,5.39,-d)],dark);
    k.facet([v(-w,2.83,s*z),v(w,2.83,s*z),v(knee,4.54,s*z),v(-knee,4.54,s*z)],red);
    k.gable(new Face(s>0?'z+':'z-',s*z),0,knee,4.54,.85,red);
    k.facet([v(a,2.68,d),v(b,4.54,d),v(b,4.39,d),v(a,2.53,d)],white);
    k.facet([v(b,4.54,d),v(0,5.39,d),v(0,5.24,d),v(b,4.39,d)],white);
  }
  const face = new Face('z+',z);
  sash(k,face,0,4.04,white,1.31,1.06);
  k.onWall(face,0,1.41,3.18,2.59,.015,.075,white);
  for (const s of [-1,1]) {
    k.onWall(face,.755*s,1.38,1.45,2.39,.07,.04,red);
    if (!k.low) k.onWall(face,.755*s,1.38,.112,2.67,.12,.03,white,-s*.51);
  }
}

function loopBungalow(k: Paint) {
  const [r,steps] = HOUSES.loopBungalow.rects;
  const siding = 0x655f53, shingles = 0x848486;
  const front = wing(k,r,true,.67,3.52,2.47,siding,shingles);
  crossGable(k,.09,3.18,.26,5.49,3.52,1.64,siding,shingles);
  crossGable(k,1.62,1.94,2.4,5.77,3.52,.94,siding,shingles);
  entry(k,front,.91,.67,white);
  picture(k,front,-2.8,2.31,2.91);
  sash(k,front,5.23,2.28,white,1.65,1.33);
  k.grounded(...steps,.67,cedar,null,true);
  for (const x of [-.71,2.33]) {
    k.box(.13,1.12,.13,x,1.19,5.83,white);
    k.box(.12,.1,1.18,x,1.73,5.32,white);
  }
  if (!k.low) sash(k,new Face('x+',r[1]),.73,2.15,white,1.21,1.19);
}

function endWindow(k: Paint) {
  const [r,deck,steps] = HOUSES.endWindow.rects, wall = 0xb5b3a2;
  const front = wing(k,r,false,.91,3.57,.88,wall,dark);
  k.onWall(front,0,.5,r[1]*2,.99,.008,.025,white);
  sash(k,front,-1.21,2.24,white,1.16,1.41);
  k.onWall(front,-1.21,2.24,.055,1.45,.1,.026,white);
  const side = new Face('x-',r[0]);
  entry(k,side,.21,.91,white);
  for (const x of [-5.28,-2.24,3.68,5.81]) sash(k,side,x,2.3,white,1.05,1.32);
  k.grounded(...deck,.9,cedar,null,true);
  k.grounded(...steps,.43,cedar,null,true);
  for (const z of [-2.46,-.4,1.47]) k.box(.13,1.07,.13,-4.3,1.41,z,cedar);
  k.box(.13,.09,4.05,-4.3,1.91,-.49,cedar);
  if (!k.low) for(const z of [1.76,2.08,2.4,2.72]) {
    k.box(1.44,.14,.34,-3.45,.83-(z-1.76)*.37,z,cedar);
  }
}

function littleStore(k: Paint) {
  const face = wing(k,HOUSES.littleStore.rects[0],false,.16,2.18,.95,0xb88147,0x537062);
  k.onWall(face,0,1.09,1.34,2.06,.015,.045,white);
  if (!k.low) k.onWall(face,0,1.51,.86,.46,.056,.023,glass);
}

export const intervaleHouses = { blueHip, loft, loopBungalow, endWindow, littleStore } satisfies Partial<Record<House, (k: Paint) => void>>;
