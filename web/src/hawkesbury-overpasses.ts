import { BRIDGE_CROSSINGS } from './bridge-crossings';
import type { addSupports } from './hawkesbury-poles';
import type { Road, DeckLine, DeckSection } from './roads';
import type { Street, Point } from './hawkesbury-survey';
import { edgesAt, type Section, type StreetField } from './hawkesbury-road-field';
import type { ObservedRoadSign } from './road-signs';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';

const industrial = 'Industrial Park Road';
const mill: Point=[628419.51,5051623.419], millEnd: Point=[628424.854,5051639.628];
const bend: Point=[628480.9,5051737.82], shore: Point=[628519.51,5051779.94], shoreEnd: Point=[628543.29,5051800.73];
const distance = (a: Point,b: Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const near = (a: Point,b: Point)=>distance(a,b)<.15;

// Distances increase toward Reeves. Keep the separate one-lane pocket,
// the striped centre and the two lanes climbing out of the hollow.
const widths: Section[]=[
  [-74,-3.6,3.6],[-15,-8.81,6.76],[0,-9.4,7.1],[38,-9.23,7.58],[52,-8.81,9.01],
  [77,-8.13,8.94],[108,-8.29,8.81],[135,-8.32,8.9],[165,-8.44,8.74],
  [212,-9.17,8.3],[251,-10.04,7.2],[284,-9.23,7.89],[310,-8.21,8.3],
  [344,-8.23,8.32],[367,-8.47,8.11],[423,-8.74,8.3],[453.18,-9.19,8.1],
];

function surfaceLines() {
  const lines: DeckLine[]=[];
  function path(points: Point[], yellow = false, dashed = false) {
    const base=points[0][0];
    for(let i=1;i<points.length;i++) {
      const [a,x]=points[i-1], [b,y]=points[i];
      const at=(s:number)=>x+(y-x)*(s-a)/(b-a);
      if (!dashed) lines.push([a,b,x,y,.13,yellow]);
      else for(let m=base+Math.floor((a-base)/9)*9;m<b;m+=9) {
        const l=Math.max(m,a), r=Math.min(m+3,b);
        if (l<r) lines.push([l,r,at(l),at(r),.13,yellow]);
      }
    }
  }
  path([[-74,-3.4],[-12,-8.38],[37,-8.19]]);
  path([[72,-6.71],[128,-6.26],[182,-7.1],[250,-8.32],[285,-7.88],[320,-7.19],[358,-7.42],[453.18,-7.8]]);
  path([[-74,3.4],[5,5.1],[40,7.28]]);
  path([[66,8.23],[112,7.96],[160,7.94],[222,6.18],[252,5.03],[322,7.26],[389,6.93],[453.18,7.04]]);
  path([[-21,.37],[12,.61],[44,2.71]]);
  path([[71,4.42],[130,4.39],[172,3.94],[247,1.27],[282,2.03],[328,3.62],[411,3.27],[454,3.15]],false,true);
  for(const side of [-1,1]) path([[-74,side*.12],[-8,-3.27+side*.12],[38,-3.26+side*.12]],true);
  path([[71,-2.76],[146,-2.59],[212,-2.76],[229,-2.78]],true);
  path([[71,.7],[141,.48],[179,-.59],[228,-2.49]],true);
  for(let m=72;m<=212;m+=4.8) {
    const far=m<141?.62:.62-3.05*(m-141)/86;
    lines.push([m,m+1.64,-2.65,far,.31,true]);
  }
  for (const side of [-1,1]) {
    path([[228,-2.6],[257,-2.77],[288,-1.69],[328,-.06],[396,-.27],[453.18,-.27]]
      .map(([m,x]):Point=>[m,x+side*.12]),true);
  }
  path([[305,-4.4],[326,-3.83],[420,-3.94]]);
  path([[420,-3.94],[453.18,-3.99]],false,true);
  return lines;
}

/** The first overpass is an independent crossing over one continuous
 * road. The second is itself a bridge road between two approach roads.
 * Only widen the pair on the matching alignment. */
export function industrialOverpasses(roads: readonly Road[], active:{ street: Street; pieces: Road[] }[],
    field:StreetField, paint:PaintShape[], lots:LotPaint[], clear:(e:number,n:number)=>void,
    lawn:(e:number,n:number,add:boolean)=>boolean,
    plant:(east:number,north:number,height:number,radius:number,spruce:boolean)=>void) {
  const piece=(a:Point,b:Point,bridge:boolean) => {
    const matches=roads.filter(r=>r.name===industrial && r.kind===2 && r.bridge===bridge &&
      !r.correction && !r.taper && r.pts.length>1 && near(r.pts[0],a) && near(r.pts.at(-1)!,b));
    return matches.length===1 ? matches[0] : undefined;
  };
  const south=piece([629754.71,5047949.24],bend,false);
  const link=piece(bend,shore,false), span=piece(shore,shoreEnd,true);
  const upper=active.find(r=>r.street.name===industrial && r.pieces.length===1 && near(r.pieces[0].pts[0],shoreEnd));
  if (!south || !link || !span || !upper?.street.profile || south.pavement!=='double-yellow' ||
      link.pavement || span.pavement || south.pts.length<90 ||
      new Set([south.id,link.id,span.id,upper.pieces[0].id]).size!==4 ||
      roads.some((r,i)=>[south.id,link.id,span.id,upper.pieces[0].id].includes(r.id) && roads.findIndex(v=>v.id===r.id)!==i) ||
      !near(south.pts.at(-66)!,[628408.73,5051495.66]) || !near(south.pts.at(-32)!,[628421.44,5051629.77])) return;
  const crossing=BRIDGE_CROSSINGS.filter(c=>c.area==='pointtupper' && c.road===south.id &&
    c.kind===2 && c.name===industrial && !c.inferred && near(c.pts[0],mill) && near(c.pts.at(-1)!,millEnd));
  if (crossing.length!==1) return;
  const pts=[...south.pts.slice(-85),...link.pts.slice(1),...span.pts.slice(1),...upper.pieces[0].pts.slice(1,32)];
  const along=[0];
  for(let i=1;i<pts.length;i++) along.push(along[i-1]+distance(pts[i],pts[i-1]));
  const start=along[84]-256.39;
  for (let i=0;i<along.length;i++) along[i]-=start;
  const north=84+link.pts.length+span.pts.length-2;
  if (Math.abs(along[84+link.pts.length-1]-313.58)>.18 || Math.abs(along[north]-345.18)>.18 || along[0]>-74 || along.at(-1)!<453.18 ||
      along.some((s,i)=>i && (s-along[i-1]<.5 || s-along[i-1]>6))) return;
  const at=(m:number,right:number):Point=>{
    let i=1;
    while(i<along.length-1 && along[i]<m) i++;
    const a=pts[i-1], b=pts[i], dx=b[0]-a[0], dy=b[1]-a[1];
    const len=along[i]-along[i-1], t=(m-along[i-1])/len;
    return [a[0]+t*dx+right*dy/len,a[1]+t*dy-right*dx/len];
  };
  if (!near(at(125.76,0),mill) || !near(at(142.83,0),millEnd)) return;
  const asphaltTone=.143;
  const profile={edges:widths,curbs:[],wear:[]};
  const segment = (a:number,b:number) => {
    const edges: Section[]=[[a,...edgesAt(profile,a)], ...widths.filter(([m])=>m>a && m<b), [b,...edgesAt(profile,b)]];
    field.add(pts,along,{edges,curbs:[],wear:[],asphaltTone},1);
  };
  // Keep the two underlying railway beds intact.
  // The abbreviated map lines stop halfway down both railway cuts.
  // Pick the abutments on the banks, before the road surface disappears.
  const west=99, westEnd=166, east=300, eastEnd=355;
  segment(-74,west);
  segment(westEnd,east);
  // The old surface map picks the asphalt from above at the
  // precise crossing. Follow the surveyed tracks under each deck.
  for (const middle of [[628423.52,5051629.19],[628529.84,5051787.71]] as Point[]) {
    const beds=roads.filter(r=>r.name==='Railroad' && !r.bridge && r.kind===3 &&
      r.halfWidth===2.6 && r.pts.some(p=>near(p,middle)));
    if (beds.length!==1) continue;
    const bed=beds[0], mid=bed.pts.findIndex(p=>near(p,middle));
    if (mid<5 || mid+5>=bed.pts.length) continue;
    const path=bed.pts.slice(mid-5,mid+6), stations=[0];
    for(let i=1;i<path.length;i++)stations.push(stations[i-1]+distance(path[i-1],path[i]));
    if (stations.some((m,i)=>i && (m-stations[i-1]<3 || m-stations[i-1]>5))) continue;
    const half=bed.halfWidth;
    field.add(path,stations,{edges:[[0,-half,half],[stations.at(-1)!,-half,half]],
      wear:[],curbs:[],trackBed:true},1);
  }
  const previous=upper.street.profile;
  upper.street={...upper.street, profile:{...previous, edges:[
    [0,-8.23,8.32],[eastEnd-along[north],-8.3,8.22],[21.82,-8.47,8.11],[77.82,-8.74,8.3], ...previous.edges.filter(([m])=>m>106),
  ]}, centre:[[108,126.82,-.27,-.3],
    ...(upper.street.centre?.filter(([m])=>m>=126.82) ?? [])]};
  const stripes=surfaceLines();
  const deck = (first:Point,last:Point,start:number,end:number,halfWidth:number):DeckSection => ({
    first,last,halfWidth,asphaltTone,
    // The cut ends at the banks. Keep the apron off the neighbouring
    // intersection and the next span, including on steep hill settings.
    approachLimits:start===west ? [34,76] : [40,76],
    axis:[at(start,0),...pts.filter((_,i)=>along[i]>start+.01 && along[i]<end-.01),at(end,0)],
    lines:stripes.filter(([a,b])=>a<end+96 && b>start-96)
      .map(([a,b,x,y,w,g])=>[a-start,b-start,x,y,w,g]),
  });
  const first=deck(mill,millEnd,west,westEnd,8.44), second=deck(shore,shoreEnd,east,eastEnd,8.27);
  first.sources=crossing[0].sources;
  second.extensions=[link.id,upper.pieces[0].id];
  const tint=[.78,.76,.68] as const, yellow=[.83,.61,.135] as const;
  for(const [m,x] of [[17.8,-1.77],[36.4,-1.13]]) {
    const arrow=(v:Point[])=>paint.push({street:industrial,station:m,baseEnd:1022.81,
      colour:'white',tint,points:v.map(([a,b])=>at(m+a,x+b))});
    arrow([[-2.25,.14],[.1,.14],[.1,-.14],[-2.25,-.14]]);
    arrow([[.89,-.81],[.59,-.81],[.37,-.38],[-.05,-.14]]);
    arrow([[.05,.14],[.52,-.08],[.89,-.81],[-.05,-.14]]);
    arrow([[1.31,-.66],[.71,-1.52],[.15,-.66]]);
  }
  for (const [a,b,u,v,width,gold] of stripes) {
    for(let m=a;m<b-1e-6;m+=1.6) {
      const end=Math.min(b,m+1.6);
      if ((m>=west && m<westEnd) || (m>=east && m<eastEnd)) continue;
      const edge=(t:number,x:number)=>at(t,u+(v-u)*(t-a)/(b-a)+width*x);
      paint.push({street:industrial,station:m,baseEnd:1022.81,colour:'white',tint:gold?yellow:tint,
        points:[edge(m,.5),edge(end,.5),edge(end,-.5),edge(m,-.5)]});
    }
  }
  // Connect both entrances at Henry Paint, including the gravel track
  // beyond the timber rails, and trim the verge at the two abutments.
  lots.push({surface:1,ring:[at(35,-7.2),at(49,-16),at(62,-16),at(76,-6.29)]},
    {surface:2,ring:[at(50,6.9),at(55,6.9),at(68,32),at(62,32)]});
  for(let m=0;m<391;m+=1.25) for(let x=-12;x<13;x+=1.25) {
    const [e,n]=at(m,x); clear(e,n);lawn(e,n,true);
  }
  // Spruce above Henry Paint, then low alder on the slopes of both
  // rail cuts. Leave the gravel drive, salt water and track beds open.
  const tracks=roads.filter(r=>r.name==='Railroad').flatMap(r=>r.pts)
    .filter(([e,n])=>e>628280 && e<628697 && n>5051450 && n<5051900);
  for(const [from,to,side,setback,rows,scale] of [
      [-62,33,-1,13,4,10],[-47,43,1,16,4,6.8],[71,116,1,12.8,6,3.7],
      [119,167,1,17,8,3.7],[168,297,1,14.5,6,3.36],[299,354,1,16.9,6,2.72],
      [360,415,1,15.8,4,3.28],[170,259,-1,13.1,1,2.1]]) {
    for(let j=0;j<rows;j++) for(let m=from+1.74*(j%2);m<to;m+=3.43) {
      const seed=.5+.5*Math.sin(m*11.371+j*43.116), h=scale*(.54+seed*.73);
      const [e,n]=at(m,side*(setback+j*4.13+1.66*seed));
      if(tracks.some(([x,y])=>(x-e)**2+(y-n)**2<49)) continue;
      const spruce=scale>6 || seed>.9;
      plant(e,n,h,Math.min(3.8,h*(spruce?.27:.59)),spruce);
    }
  }
  const base=256.39-south.pts.slice(1).reduce((s,v,i)=>s+distance(south.pts[i],v),0);
  // Follow the open through lane, not the triangular yellow hatch or
  // the Henry Paint turn pocket. Offsets are driver's right in each direction.
  const lower:[number,number,number][]=[
    [-74,1.73,1.73],[-12,2.55,5.36],[12,2.96,5.64],[38,3.51,5.52],
    [76,2.71,4.82],[127,2.4,4.47],[178,1.73,4.99],[226,-.22,5.41],
    [254,-.75,5.52],[256.39,-.7,5.53],
  ];
  const linkLength=along[84+link.pts.length-1]-along[84];
  const spanLength=along[north]-along[84]-linkLength;
  return {
    fit(r:Road): Road {
      if (r.id===span.id) return {...r,halfWidth:second.halfWidth,deckSection:second,
        throughLanes:[[0,1.47,2.44],[16,1.76,1.96],[spanLength+.01,1.65,1.65]]};
      if (r.id!==south.id && r.id!==link.id) return r;
      const offset=r.id===south.id?base:256.39;
      const railEdges={reach:10.04, at(m:number,side:number) {
        const s=m+offset;
        if (s< -74) return side*r.halfWidth;
        return edgesAt(profile,s)[side<0?0:1];
      }};
      return r.id===south.id ? {...r,railEdges,deckSection:first,
        throughLanes:lower.map(([m,x,y])=>[m-base,x,y])} :
        {...r,railEdges,halfWidth:8.06,throughLanes:[[0,-.7,5.53],[19,-.28,4.92],
          [36,.67,3.67],[linkLength+.01,1.47,2.44]]};
    },
    pole(e:number,n:number) {
      if (Math.hypot(e-628498.424,n-5051749.05)<.12) return at(251.8,11.52);
      if (Math.hypot(e-628515.168,n-5051767.222)<.12) return at(300.14,11.77);
    },
    // The first mapped pair is on the link between the two crossings.
    // Extend that same wire run toward Henry Paint without renumbering
    // either of its original poles or changing any service connection.
    wire(poles: ReturnType<typeof addSupports>, moves:Parameters<typeof addSupports>[2],
        skip:Parameters<typeof addSupports>[3]) {
      const first=poles.findIndex(p=>p.road===link.id && p.n===0);
      const placed=moves.find(m=>m.index===first)?.to;
      if(first<0 || !placed || !near([placed[0],placed[1]],at(251.8,11.52)) ||
         poles.some(p=>p.road===south.id || (p.road===link.id && p.n<0)) ||
         skip(poles[first].x,poles[first].y,link.id) || skip(placed[0],placed[1],link.id)) return poles;
      const line=[[-24,11.2],[30.4,11.16],[98.6,11.77],[166.8,11.63],[203.4,11.97]];
      const added=line.map(([m,d],i)=>{
        const [x,y]=at(m,d),[e,n]=at(m,0);
        return {x,y,heading:Math.atan2(e-x,n-y)*180/Math.PI,road:link.id,n:i-line.length,light:false,transformer:false};
      });
      if(added.some(p=>skip(p.x,p.y,p.road) || poles.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<2))) return poles;
      return poles.concat(added);
    },
    sign(entry:ObservedRoadSign):ObservedRoadSign|undefined {
      const p=entry.at;
      for (const [e,n,m,dir] of [
          [628415.71,5051448.14,-51.63,1],[628410.22,5051479.65,-19.64,-1],
          [628411.02,5051589.06,90,1],[628431.3,5051655.93,160,-1],
          [628512.84,5051773.61,304,1],[628554.37,5051809.29,359,-1]]) {
        if (Math.hypot(p[0]-e,p[1]-n)>.1) continue;
        const side=entry.side*dir;
        const edge=edgesAt(profile,m)[side<0?0:1];
        return {...entry,at:at(m,edge+side*1.34),exact:true};
      }
    },
  };
}
