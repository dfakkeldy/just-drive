import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Road } from './roads';
import type { Lamp } from './street-lanterns';
import type { Site } from './terrain';
import type { Point } from './hawkesbury-survey';
import { ParkFixtures } from './hawkesbury-park-fixtures';

type Colour = readonly [number, number, number];
type Frame = (x: number, z: number) => Point;
const red: Colour = [.211,.073,.081], green: Colour = [.139,.155,.139];
const grey: Colour = [.21,.213,.209], line: Colour = [.88,.86,.8], blue: Colour = [.122,.221,.344];
const turf: Point[] = [
  [628543,5052969],[628562,5053028],[628612,5052999],[628645,5053002],
  [628668,5052982],[628679,5052961],[628712,5052959],[628772,5052940],
  [628837,5052932],[628904,5052900],[628893,5052844],[628835,5052837],
  [628768,5052838],[628749,5052819],[628702,5052822],[628641,5052866],
  [628620,5052887],[628570,5052913],[628532,5052931],
];
const diamond: Point[] = [
  [628638,5052866.9],[628687.56,5052944.28],[628706.07,5052945.53],[628744.76,5052940.33],
  [628759.84,5052934.09],[628754.43,5052917.66],[628750.58,5052862.54],[628746,5052826],
  [628733,5052819],[628716,5052826],
];
// The third- and first-base lines meet at the batter's box. Only the
// outfield side of the dirt follows a curve.
const infield: Point[] = [
  [628728.22,5052839.24],[628738.48,5052872.97],[628734.99,5052879.53],[628724.95,5052882.41],
  [628714.9,5052881.79],[628706.7,5052879.12],[628698.5,5052873.59],[628692.36,5052864.57],
  [628690.51,5052855.55],[628690.71,5052850.22],
];
const tennis = frame(628572.03,5052996.99,119.2);
const basketball = frame(628637.13,5052973.13,121.8);
const pad = frame(628653.66,5052933.54,56);
const soccer = frame(628817.4,5052882.62,94.2);

function inside(ring: Point[], e: number, n: number) {
  let on = false;
  for(let i=0,j=ring.length-1; i<ring.length; j=i++){
    const [x,y]=ring[i], [u,v]=ring[j];
    if ((y>n)!==(v>n) && e<x+(u-x)*(n-y)/(v-y)) on=!on;
  }
  return on;
}
function frame(e: number, n: number, bearing: number): Frame {
  const a=bearing*Math.PI/180, s=Math.sin(a), c=Math.cos(a);
  return (x,z)=>[e+x*s+z*c,n+x*c-z*s];
}
function rectangle(f: Frame, x: number, z: number, w: number, h: number): Point[] {
  const a=x-w/2,b=x+w/2,l=z-h/2,r=z+h/2;
  return [f(a,l),f(a,r),f(b,r),f(b,l)];
}

type Approach = { street: { name: string }; pieces: readonly Road[] };

/** Check the inside of the bend as well as the ends, so a new alignment
 * cannot run through the courts. The street matcher has oriented each piece. */
function besidePark(active: readonly Approach[], name: string, length: number) {
  const matches = active.filter(a => a.street.name === name);
  if (matches.length !== 1) return false;
  const pts = matches[0].pieces.flatMap(r => r.pts);
  let total = 0;
  for (let i=1; i<pts.length; i++) {
    const [e,n]=pts[i-1], dx=pts[i][0]-e, dy=pts[i][1]-n;
    const distance=Math.hypot(dx,dy);
    total += distance;
    if (total > length+2) return false;
    // A road can keep its endpoints and length but move into the field.
    // Check every metre, including between widely spaced survey points.
    // Allow the widest lane edge plus half a sample at the fence line.
    const steps = Math.max(1,Math.ceil(distance));
    for (let k=0; k<=steps; k++) {
      const x=e+dx*k/steps, y=n+dy*k/steps;
      for (let j=0; j<turf.length; j++) {
        const [a,b]=turf[j], [c,d]=turf[(j+1)%turf.length];
        const u=c-a, v=d-b;
        const t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v)));
        if ((x-a-u*t)**2+(y-b-v*t)**2 < 7**2) return false;
      }
    }
  }
  return Math.abs(total-length)<2;
}

export function recreationGrounds(active: readonly Approach[], village: readonly [number,number], low: boolean,
    lots: LotPaint[], paint: PaintShape[], lamps: Lamp[]) {
  if (!besidePark(active, 'MacQuarrie Drive Extension', 550.1) ||
      !besidePark(active, 'Reynolds Street', 479.8) || !besidePark(active, 'Summit Drive', 341.3)) return;
  const fixtures=new ParkFixtures(village,low);
  const courts=rectangle(tennis,0,0,48.7,36.65), hoops=rectangle(basketball,0,0,36.8,28.2);
  const splash:Point[]=[];
  for(let i=0;i<28;i++) {
    const a=i*Math.PI/14;
    splash.push(pad(11.8*Math.cos(a),8.47*Math.sin(a)));
  }
  const site:Site = {
    box:[628524-village[0],village[1]-5053032,628911-village[0],village[1]-5052813],
    height:(_x,_z,y)=>y, roadField:'painted', maxTexel:2, roadPaint:true,
    surface(x,z) {
      const e=x+village[0], n=village[1]-z;
      if (inside(courts,e,n) || inside(hoops,e,n)) return {kind:9,half:4,dist:0};
      if (!inside(turf,e,n)) return null;
      const sand = inside(infield,e,n) || (e-628728.22)**2+(n-5052839.24)**2 < 4.4**2;
      return {kind:sand ? 10 : 12, half:4, dist:0};
    },
  };
  lots.push({surface:0,ring:turf},{surface:1,ring:courts},{surface:1,ring:hoops});
  const paths: [Frame,number,number][]=[];
  const path = (a:Point,b:Point,width:number) => {
    const dx=b[0]-a[0], dy=b[1]-a[1];
    const f=frame(a[0],a[1],Math.atan2(dx,dy)*180/Math.PI), length=Math.hypot(dx,dy);
    paths.push([f,length,width]);
  };
  path([628620.5,5052889],[628647,5052927],2.7);
  path([628632.5,5052905.6],[628641.2,5052898.6],2.1);
  path([628576,5052921],[628594.8,5052967.1],3.65);
  path([628594.8,5052967.1],[628608,5052993],2.2);
  path([628590.5,5052957.7],[628626.7,5052941.5],1.6);
  // Four corner poles at the tennis courts and a pair at the other
  // court. Six taller light standards stand outside the ball diamond.
  const courtLights: Point[] = [
    ...rectangle(tennis,0,0,50.8,38.1),[628607,5052967.7],[628640.6,5052952.9],
  ];
  const fieldLights: Point[] = [
    [628651.89,5052890.82],[628669.15,5052918.9],[628756.82,5052901.43],
    [628754.43,5052858.27],[628685.06,5052837.78],[628655.32,5052853.7],
  ];
  function light(p:Point, target:Point, height:number) {
    const [east,north]=p;
    const road=Math.atan2(target[0]-east,target[1]-north)*180/Math.PI;
    lamps.push({kind:'field',east,north,height,road});
  }
  courtLights.forEach((p,i)=>light(p,i<4?tennis(0,0):basketball(0,0),10.5));
  for(const p of fieldLights) light(p,[628718,5052878],18);
  // Divide the colour panels into short strips so the surface can still
  // follow the two-metre ground mesh around the edges of the courts.
  const panel=(f:Frame,x:number,z:number,w:number,h:number,tint:Colour,lift=.01)=>{
    const rows=Math.ceil(h/3.3), cols=Math.ceil(w/3.3);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const cell=rectangle(f,x+w*((i+.5)/cols-.5),z+h*((j+.5)/rows-.5),w/cols,h/rows);
      paint.push({street:'Community Park',station:cell[0][0]-628500,baseEnd:450,points:cell,colour:'white',tint,lift});
    }
  };
  // The concrete rim and the darker wet centre share their boundary.
  const origin=pad(0,0);
  const atRadius=(p:Point,t:number):Point=>[origin[0]+(p[0]-origin[0])*t,origin[1]+(p[1]-origin[1])*t];
  for(let i=0;i<splash.length;i++){
    const p=splash[(i+1)%splash.length],q=splash[i];
    for (const [a,b] of [[0,.27],[.27,.54],[.54,.82],[.82,1]]) {
      const points=[atRadius(p,b),atRadius(q,b),atRadius(q,a)];
      if(a)points.push(atRadius(p,a));
      paint.push({street:'Community Park',station:153,baseEnd:450,points,colour:'white',
        tint:b===1?[.392,.393,.367]:[.258,.256,.228],lift:.016});
    }
  }
  for(const [f,length,width] of paths)panel(f,length/2,0,length+.33,width,[.207,.197,.179],.01);
  panel(frame(628611.4,5052929.3,113),0,0,35.3,12.8,[.189,.173,.155]);
  panel(frame(628601.4,5052908.2,113),0,0,32.5,11.7,[.191,.176,.158]);
  panel(tennis,0,0,48.7,36.65,red);
  for(const x of [-14.55,0,14.55]) {
    panel(tennis,x,0,10.97,23.77,green,.032);
    for(const s of [-1,1]) {
      for (const u of [4.115,5.485]) panel(tennis,x+s*u,0,.086,23.77,line,.061);
      panel(tennis,x,s*11.885,10.97,.105,line,.061);
      panel(tennis,x,s*6.4,8.23,.079,line,.061);
    }
    panel(tennis,x,0,.082,12.8,line,.061);
    if (x!==0) fixtures.net(tennis(x-6.26,0),tennis(x+6.26,0),1.035);
  }
  fixtures.enclose(courts,3.23,1);
  panel(basketball,0,0,36.8,28.2,grey);
  for(const x of [-8.68,8.68]) {
    panel(basketball,x,0,15,26.6,blue,.03);
    panel(basketball,x,0,15,.096,line,.061);
    for (const s of [-1,1]) {
      panel(basketball,x,s*10.5,4.87,5.6,grey,.048);
      panel(basketball,x,s*7.7,4.87,.09,line,.066);
      panel(basketball,x,s*13.31,15,.1,line,.066);
      panel(basketball,x+s*7.5,0,.1,26.6,line,.066);
      fixtures.hoop(basketball(x,s*13.73),basketball(x,s*11.99));
    }
  }
  fixtures.enclose(hoops,3.25,0);
  for(const s of [-1,1]) fixtures.goal(soccer(s*54.6,0),soccer(s*52.1,0));
  for (const i of [1,infield.length-1]) {
    const [a,b]=infield[0], [e,n]=infield[i];
    const length=Math.hypot(e-a,n-b);
    panel(frame(a,b,Math.atan2(e-a,n-b)*180/Math.PI),length/2,0,length,.084,[.607,.583,.506],.035);
  }
  fixtures.ballField(diamond);
  fixtures.fence([628576.73,5052909.36],[628614.45,5052890.75],1.57,3.26,0x888d8c);
  fixtures.fence([628619.61,5052888.45],[628639.52,5052870.42],1.57,3.26,0x888d8c);
  fixtures.splash(pad);
  fixtures.shelter(frame(628647.0,5052905.6,34),10.65,6.25,0x555258);
  fixtures.shelter(frame(628658.8,5052910.8,34),12.25,4,0x9c947a);
  fixtures.shelter(frame(628632,5052948.6,86),7.35,5.95,0x9a4034,true);
  fixtures.seats(frame(628751.31,5052856.4,8),9.9);
  fixtures.seats(frame(628705.55,5052828.32,114),10.4);
  fixtures.playground(frame(628614.2,5052929.86,113));

  const localDirt: Point = [628716 - village[0], village[1] - 5052861];
  return {site,fixtures,infield:localDirt,clears:(e:number,n:number)=>inside(turf,e,n)||inside(courts,e,n)||inside(hoops,e,n)};
}
