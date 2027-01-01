// From the hillside drive to the last lawn before the gravel.
import { Face, v, type Kit } from './site-kit';
import { HOUSES, type House } from './judique-village-yards';
import { crossGable, sash } from './judique-village-highway';
import { entry, wing } from './judique-village-shore';

type Paint = Kit<never>;
const pale = 0xecece8, cedar = 0xa27152, dark = 0x4a5058, iron = 0x6e7578;
const stone = 0x888282, blue = 0x46586b, umber = 0x764d43;

function garageBay(k: Paint, face: Face, x: number, width: number) {
  k.onWall(face, x, 1.22, width + .16, 2.44, .01, .035, pale);
  k.onWall(face, x, 1.17, width, 2.34, .06, .04, 0xbcbfc0);
  if (!k.low) for (const y of [.58, 1.18, 1.78]) k.onWall(face, x, y, width, .034, .1, .02, iron);
}

function twinPeaks(k: Paint) {
  const [main, garage, porch] = HOUSES.twinPeaks.rects, siding = 0x515c60, roof = 0x865049;
  const front = wing(k, main, true, .44, 3.52, 3.47, siding, roof);
  k.grounded(...garage, 3.52, siding, null, 'sides');
  const high = crossGable(k, -3.815, 4.275, -.45, garage[3], 3.52, 3.66, siding, roof);
  garageBay(k, high, -3.82, 6.06);
  sash(k, high, -3.82, 4.63, pale, 1.81, 1.24);
  if (!k.low) {
    // The small fanlight sits on the flat head of the garage window.
    for (let i = 0; i < 8; i++) {
      const a = Math.PI*i/8, b = Math.PI*(i+1)/8;
      const chord = (t: number) => v(-3.82+.96*Math.cos(t), 5.36+.69*Math.sin(t), garage[3]+.039);
      k.facet([v(-3.82,5.36,garage[3]+.039), chord(a), chord(b)], blue);
      k.onWall(high, -3.82+.96*(Math.cos(a)+Math.cos(b))/2, 5.36+.69*(Math.sin(a)+Math.sin(b))/2,
        .41, .09, .06, .026, pale, Math.atan2(.69*(Math.sin(b)-Math.sin(a)),.96*(Math.cos(b)-Math.cos(a))));
    }
  }
  k.grounded(...porch, .44, stone, null, true);
  crossGable(k, 4.11, 3.65, .22, porch[3], 3.19, 3.08, siding, roof);
  for (const x of [1, 4.2, 7.49]) k.box(.17, 2.8, .17, x, 1.81, 8.13, cedar);
  entry(k, front, 2.34, .44, umber);
  sash(k, front, 5.89, 1.87, pale, 1.83, 1.51);
  if (!k.low) sash(k, new Face('x-', main[0]), 0, 2.16, pale, 1.61, 1.12);
}

function lowerStore(k: Paint) {
  const face = wing(k, HOUSES.lowerStore.rects[0], false, .15, 3.09, 1.94, 0x9e9f94, iron);
  garageBay(k, face, .72, 4.45);
}

function bankStore(k: Paint) {
  const face = wing(k, HOUSES.bankStore.rects[0], true, .13, 2.18, .67, 0x998983, 0x97978d);
  k.onWall(face, -.91, .97, 1.42, 1.92, .015, .03, 0x746758);
  sash(k, face, 1.36, 1.35, pale, .64, .58);
}

function brickBase(k: Paint) {
  const [main, garage, steps] = HOUSES.brickBase.rects;
  const front = wing(k, main, true, .55, 5.91, 1.77, pale, iron);
  k.onWall(front, 0, 1.81, 12.74, 2.6, .001, .018, 0xa6785d);
  for (const x of [-3.67, 3.61]) sash(k, front, x, 4.87, pale, 1.03, .53);
  for (const x of [-3.85, 4.51]) sash(k, front, x, 2.02, pale, 2.57, 1.55);
  entry(k, front, .27, .78, pale);
  k.grounded(...steps, .76, 0x95564d, null, true);
  const end = wing(k, garage, true, .17, 3.61, 1.49, pale, iron);
  garageBay(k, end, -10.68, 3.37);
  entry(k, end, -7.63, .66, dark);
  k.box(.63, 1.86, .61, 5.79, 7.27, -.62, cedar);
}

function lowSteps(k: Paint) {
  const [main, gable, steps] = HOUSES.lowSteps.rects, cream = 0xded8c7;
  const front = wing(k, main, true, .69, 3.23, .86, cream, 0x8e9088);
  k.grounded(...gable, 3.24, cream, null, 'sides');
  const face = crossGable(k, -7.73, 2.89, -.04, gable[3], 3.24, 1.12, cream, 0x8e9088);
  sash(k, face, -6.42, 2.33, pale, 1.13, .96);
  for (const x of [-2.6, 3.68]) sash(k, front, x, 2.24, pale, 1.08, .92);
  for (const x of [7.08, 8.35]) sash(k, front, x, 1.73, pale, 1.03, 2.04);
  k.grounded(...steps, .67, stone, null, true);
  if (!k.low) for (let j = 0; j < 3; j++) k.box(2.76, .19, .22, 7.71, .58-j*.183, 4.01+j*.25, iron);
}

function redChimney(k: Paint) {
  const [main, porch] = HOUSES.redChimney.rects;
  const front = wing(k, main, true, .57, 3.55, 4.17, pale, dark);
  k.grounded(...porch, .53, stone, null, true);
  k.facet([v(-4.47,3.51,4.49),v(3.72,3.51,4.49),v(3.72,2.93,6.8),v(-4.47,2.93,6.8)], dark);
  for (const x of [-4.29, -.64, 3.49]) k.box(.14, 2.4, .15, x, 1.74, 6.42, pale);
  entry(k, front, -.19, .53, umber);
  for (const x of [-2.71, 2.33]) sash(k, front, x, 1.93, pale, 1.26, 1.31);
  const dormer = crossGable(k, -.29, 1.09, 1.63, 4.36, 4.88, 1.12, pale, dark);
  k.grounded(-1.38, .8, 1.73, 4.36, 4.88, pale, null, 'sides');
  sash(k, dormer, -.29, 4.47, pale, .81, 1.01);
  k.box(.75, 6.55, .72, -5.94, 3.28, 2.51, 0xb46d48);
  const end = new Face('x-', -5.805);
  sash(k, end, 0, 4.58, pale, 1.12, 1.45);
  if (!k.low) sash(k, end, -.62, 2.03, dark, 1.65, 1.37);
}

function longStore(k: Paint) {
  const face = wing(k, HOUSES.longStore.rects[0], true, .48, 2.8, 1.08, 0xb2afa4, iron);
  entry(k, face, -4.1, .48);
  for (const x of [-8.19, -.2, 3.22, 8.2]) sash(k, face, x, 1.84, pale, 1.1, .87);
}

function cedarFront(k: Paint) {
  const [main, bay] = HOUSES.cedarFront.rects;
  const front = wing(k, main, true, .54, 3.09, 1.91, 0xe2e7e6, iron);
  k.grounded(...bay, 3.07, 0xe2e7e6, null, 'sides');
  const gable = crossGable(k, 3.96, 2.49, .8, bay[3], 3.07, 1.44, 0xe2e7e6, iron);
  sash(k, gable, 4.08, 1.86, pale, 2.11, 1.27);
  entry(k, front, -.78, .54, pale);
  sash(k, front, -4.1, 1.86, pale, 1.6, 1.28);
}

function lawnGarage(k: Paint) {
  const front = wing(k, HOUSES.lawnGarage.rects[0], false, .18, 2.94, 1.78, pale, iron);
  garageBay(k, front, -2.46, 3.39);
  garageBay(k, front, 2.46, 3.39);
}

function hipLawn(k: Paint) {
  const [main, deck, stairs] = HOUSES.hipLawn.rects;
  k.grounded(...main, .91, 0x8f5344, null, 'sides');
  k.span(main[0], main[1], .91, 3.56, main[2], main[3], pale);
  k.roof({ a0:main[0], a1:main[1], w:main[3], eave:3.56, rise:2.27, hip0:true, hip1:true,
    alongX:true, tex:null, color:0x89624d, fascia:pale, over:.43 });
  const front = new Face('z+', main[3]);
  for (const x of [-5.44,-2.21,4.47]) {
    const w = x>0 ? 2.22 : 1.23;
    sash(k, front, x, 2.26, pale, w, 1.35);
    for (const s of [-1,1]) k.onWall(front, x+s*(w/2+.32), 2.26, .39, 1.57, .02, .04, umber);
  }
  entry(k, front, .94, .92, 0x5d514d);
  k.grounded(...deck, .9, cedar, null, true);
  k.grounded(...stairs, .36, cedar, null, true);
  for (const x of [-.58, 1.92, 3.97]) k.box(.12, 1, .12, x, 1.39, 7, umber);
  k.box(2.2, .09, .13, 2.96, 1.86, 7, umber);
}

function lowBarn(k: Paint) {
  const front = wing(k, HOUSES.lowBarn.rects[0], false, .15, 1.91, 1.21, pale, 0x9e765c);
  k.onWall(front, 0, 1.03, 1.55, 2.08, .02, .04, umber);
}

export const gussieHouses = {
  twinPeaks, lowerStore, bankStore, brickBase, lowSteps, redChimney, longStore, cedarFront, lawnGarage, hipLawn, lowBarn,
} satisfies Partial<Record<House, (k: Paint) => void>>;
