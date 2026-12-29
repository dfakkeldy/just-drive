import type { Point, Street } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';
import type { Solid } from './parked';

type Projection = (station: number, right: number) => Point;
const white = [.78,.77,.72] as const;
const faceA = [.26,.21,.17] as const, faceB = [.22,.18,.15] as const;

/** Draw the same run that protects the raised side yard or the drop into a park.
 * Keep the posts, rails and courses on common end points through a bend. */
export function roadsideWalls(street: Street, length: number, point: Projection,
  village: readonly [number, number], surfaces: PaintShape[], walls: Solid[], low: boolean) {
  const runs = [...street.fences ?? [], ...street.masonry ?? []];
  for (const [start, end, side, setback, masonry] of runs) {
    if (end > length || end <= start) continue;
    const count = Math.max(1, Math.round((end - start) / (masonry ? 2 : 3.4)));
    const half = masonry ? .15 : .063;
    const station = (i: number) => start + (end - start) * i / count;
    function section(m: number, n: number, width: number, height: number, base: number,
      top: number, colour: PaintShape['tint']) {
      const a = point(m, side * (setback - width)), b = point(n, side * (setback - width));
      const c = point(n, side * (setback + width)), d = point(m, side * (setback + width));
      const footA = { road: masonry ? point(m, side * (setback - .65)) : point(m, side * setback), face:a, back:d, top:height };
      const footB = { road: masonry ? point(n, side * (setback - .65)) : point(n, side * setback), face:b, back:c, top:height };
      const face = (pts: Point[], y: number[]) => {
        const points = side === 1 ? pts : pts.reverse();
        surfaces.push({ street: street.name, station: m, baseEnd: length, points,
          colour: 'white', tint: colour, fencePost: !masonry && n - m < .3 ? true : undefined, heights: side === 1 ? y : y.reverse(),
          foot: points.map(p => p === a || p === d ? footA : footB) });
      };
      face([a,a,b,b], [base,top,top,base]);
      face([d,c,c,d], [base,base,top,top]);
      if (top === height || !masonry) face([d,c,b,a], [top,top,top,top]);
      if (!masonry && n - m < .3) {
        face([a,d,d,a], [base,base,top,top]); face([b,b,c,c], [base,top,top,base]);
      }
    }
    for (let i = 0; i < count; i++) {
      const a = station(i), b = station(i + 1);
      const x = point(a, side * setback), z = point(b, side * setback);
      const [e, n] = point((a+b)/2, side * setback);
      walls.push({ x: e - village[0], z: village[1] - n,
        half: Math.hypot(z[0] - x[0], z[1] - x[1]) / 2 + .03, halfWidth: half,
        heading: Math.atan2(z[0] - x[0], z[1] - x[1]) });
      if (masonry) {
        const rows = low ? 1 : Math.ceil(masonry / .23);
        for (let j = 0; j < rows; j++) section(a, b, half, masonry,
          j ? j * masonry / rows : -.25, j + 1 === rows ? masonry : (j+1) * masonry / rows,
          j % 2 ? faceB : faceA);
      } else {
        section(a, a + .13, half, 1.1, -.18, 1.1, white);
        if (i + 1 === count) section(b - .13, b, half, 1.1, -.18, 1.1, white);
        for (const bottom of [.37, .84]) section(a + .1, b - (i + 1 === count ? .11 : -.02), .043,
          1.1, bottom, bottom + .115, white);
      }
    }
  }
}

// Single flagstaff on the grassy edge of the fire department apron.
// Both the stem and its solid follow the measured foot, independently
// of the building model or the terrain exaggeration.
export function stationMast(village:readonly [number,number], paint:PaintShape[], solids:Solid[]) {
  const e=627927.4,n=5052803.28;
  solids.push({x:e-village[0],z:village[1]-n,half:.1,halfWidth:.1,heading:0});
  const silver=[.46,.49,.52] as const, crimson=[.64,.045,.033] as const;
  const strand=(a:Point,b:Point,lo:number,hi:number,tint:PaintShape['tint'],slant=0)=>{
    for(const [left,right] of [[a,b],[b,a]]){
      const x=left===a?0:slant, y=right===a?0:slant;
      paint.push({street:'Fire station mast',station:0,baseEnd:1,colour:'white',tint,
        points:[left,right,right,left],heights:[lo+x,lo+y,hi+y,hi+x]});
    }
  };
  const post:Point[]=[[e-.073,n-.073],[e-.073,n+.073],[e+.073,n+.073],[e+.073,n-.073]];
  for(let i=0;i<4;i++)strand(post[i],post[(i+1)%4],-.24,10.37,silver);
  const arm=(x:number):Point=>[e-.83*x,n+.56*x];
  strand(arm(-1.83),arm(1.83),6.68,6.73,silver);
  // A short fold in each hanging flag leaves the silver stays visible.
  for(const [x,d,top,colour] of [[0,-1,10.17,crimson],[-1.68,-1,6.58,[.05,.15,.5]],[1.68,1,6.58,[.056,.36,.115]]] as const){
    const a=arm(x),b=arm(x+d*.38),c=arm(x+d*.65);
    strand(a,b,top-.86,top,colour,-.22);
    strand(b,c,top-1.08,top-.22,white,-.22);
    strand(c,arm(x+d*.85),top-1.3,top-.44,colour,-.13);
  }
}

// Short, red board fence above the corner at Sydney. The bottom follows
// the bank. One continuous solid keeps cars out of the spaces between boards.
export function cornerBoards(village: readonly [number,number], paint: PaintShape[], solids: Solid[], low: boolean) {
  const a: Point = [628239.9,5052242.43], b: Point = [628248.24,5052251.91];
  const dx=b[0]-a[0], dy=b[1]-a[1], length=Math.hypot(dx,dy);
  const at = (m: number):Point=>[a[0]+m*dx/length,a[1]+m*dy/length];
  const count = low ? 11 : 84;
  const middle=at(length/2);
  solids.push({x:middle[0]-village[0],z:village[1]-middle[1],half:length/2,halfWidth:.072,heading:Math.atan2(dx,dy)});
  for(let i=0;i<count;i++){
    const p=at(i*length/count), q=at((i+1)*length/count-(low?0:.019));
    const tint = i%3===0 ? [.214,.069,.048] as const : [.241,.079,.061] as const;
    const height = !low && i%12===0 ? 1.54 : 1.44;
    for(const [x,y] of [[p,q],[q,p]]) paint.push({street:'Sydney corner',station:i,baseEnd:count,
      points:[x,y,y,x],heights:[-.15,-.15,height,height],tint,colour:'white'});
  }
}
