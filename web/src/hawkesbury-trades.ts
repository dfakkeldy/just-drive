import { tamaracSchool, campusWalls, classroomFronts } from './hawkesbury-tamarac';
import { schoolRear, schoolWalls, schoolFronts } from './hawkesbury-crosshall';
import { partsFronts, partsShop } from './hawkesbury-workshop';
import { provincialFronts, provincialShaft } from './hawkesbury-provincial';
import { marketCorner, marketFronts } from './hawkesbury-market';
import { plazaFront } from './hawkesbury-arcade';
import { harbourKiosks, kioskFronts } from './hawkesbury-kiosks';
import { waterBuildings, waterFronts, type WaterObstacle } from './hawkesbury-station';
import { bayFronts, porchRoofs, unlistedHomes } from './hawkesbury-bays';
import { splitFronts } from './hawkesbury-splits';
import { fieldFront, fieldWalls } from './hawkesbury-pavilion';
import { endGarage } from './hawkesbury-crandall';
import { grantsPorches } from './hawkesbury-porches';
import { courtPairs } from './hawkesbury-duplex';
import type { YardProp } from './yard-props-rules';
import { hillFronts } from './hawkesbury-hillfronts';
import { ryansFronts } from './hawkesbury-clapboard';
import { courtFronts } from './hawkesbury-gables';
import { bungalowFronts } from './hawkesbury-bungalows';
import { hillsideParts, hillsideFronts } from './hawkesbury-hillside';
import { serviceTerrace, terraceFront } from './hawkesbury-terrace';
import type { Building, Facade } from './buildings';
import type { Parked, Solid } from './parked';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Point } from './hawkesbury-survey';
import type { Road } from './roads';
import { frameToMap } from './site-kit';
import { openSite, siteChecks } from './hawkesbury-court-roads';
import { lettering } from './hawkesbury-letters';

type Fit = [east:number,north:number,bearing:number,length:number,width:number];
function matches(b:Building,[x,y,az,l,w]:Fit) {
  return !b.shape && (b.buildingId===undefined || b.buildingId===b.id) &&
    Math.hypot(b.x-x,b.y-y)<.08 && Math.abs(b.axisDeg-az)<.03 &&
    Math.abs(b.length-l)<.04 && Math.abs(b.width-w)<.04;
}
const ambulance:Fit=[629827.8,5052538.8,138,18.45,16.04];
const ford:Fit=[629359.52,5052533.39,142,43.66,30.26];
const glassShop:Fit=[629637.91,5052684.1,141,18.29,14.31];
const loadingShed:Fit=[629699.63,5052608.64,143,36.66,19.43];

type Addition = 'service'|'workshop'|'north'|'south';
type Roof = {site:Fit; ground:number; eave:number; ridge:number; beside:Fit; kind:Addition};
const roofs:Roof[]=[
  // The service wing meets the original southeast wall. Its ridge and
  // clerestory run across a lower pad than the highway showroom.
  {site:[629379.89,5052511.14,142,16.49,33.7],ground:42.67,eave:5.98,ridge:7.24,beside:ford,kind:'service'},
  {site:[629660.95,5052661.79,57.53,19.3,12.32],ground:51.14,eave:3.62,ridge:5.23,beside:glassShop,kind:'workshop'},
  {site:[629718.35,5052569.43,51.72,36.74,9.96],ground:50.15,eave:3.46,ridge:5.11,beside:loadingShed,kind:'north'},
  {site:[629726.92,5052558.58,52.01,36.98,7.62],ground:49.91,eave:3.39,ridge:4.8,beside:loadingShed,kind:'south'},
];

/** Complete the drawing and contact list after choosing properties. A
 * yard shed is not an extra address, animal site or customer. A new
 * survey filling the site takes precedence, irrespective of its IDs. */
export class TradeBuildings {
  private readonly added=new Map<Building,Addition>();
  private yard?: ReturnType<typeof serviceTerrace>;
  private additions:Building[]=[];
  private garage?:Building;
  private fieldHouse?:Building;
  private homes:ReturnType<typeof unlistedHomes>=new Map();
  get outsideRoofs() {
    const decks=this.additions.map(p=>({...p,ridge:p.axisDeg===137 ? 1.19 : 4.58}));
    return [...decks,...this.detached];
  }
  get roofs() { return [...this.added.keys(),...(this.yard?.parts.keys()??[])]; }
  private campus?:ReturnType<typeof tamaracSchool>;
  campusWalls(list:readonly Building[]){return campusWalls(list,this.campus);}
  private school?:ReturnType<typeof schoolRear>;
  rearWalls(list:readonly Building[]) { return schoolWalls(list,this.school); }
  private parts?:ReturnType<typeof partsShop>;
  private shaft?:ReturnType<typeof provincialShaft>;
  private stores?:ReturnType<typeof marketCorner>;
  private huts:ReturnType<typeof harbourKiosks>=new Map();
  private waterfront:ReturnType<typeof waterBuildings>['styles']=new Map();
  private platforms:WaterObstacle[]=[];
  waterObstacles(village:readonly [number,number],gone:ReadonlySet<number>,bind?:(id:number,s:Solid)=>void):Solid[]{
    return this.platforms.filter(p=>!gone.has(p.owner)).map(({east,north,heading,half,halfWidth,owner})=>{
      const s={x:east-village[0],z:village[1]-north,heading,half,halfWidth};
      bind?.(owner,s);
      return s;
    });
  }
  private lofts:ReturnType<typeof splitFronts>=[];
  private ryans:ReturnType<typeof ryansFronts>=[];
  private roads:readonly Road[]=[];
  private hill:ReturnType<typeof hillFronts>={steps:[],cover:[],unfenced:new Set()};
  /** Prune generated fence runs only after placement. The original
   * spacing, ornaments, bin days and colour choices then stay intact. */
  openLawns(items:YardProp[]){
    const owners=new Set([...this.hill.unfenced,...this.grants.unfenced]);
    if(!owners.size)return items;
    const keep=items.filter(p=>!owners.has(p.owner) || (p.kind!=='railFence' && p.kind!=='picketFence'));
    // A prop ID is the index in the live list on this land.
    return keep.map((p,id)=>p.id===id?p:{...p,id,scatterSeed:p.scatterSeed??p.id});
  }
  private grants:ReturnType<typeof grantsPorches>={steps:[],cover:[],unfenced:new Set()};
  private pairs:ReturnType<typeof courtPairs>={steps:[],cover:[]};
  stepObstacles(village:readonly [number,number],gone:ReadonlySet<number>,bind?:(id:number,s:Solid)=>void):Solid[]{
    return [...this.hill.steps,...this.pairs.steps,...this.grants.steps].filter(p=>!gone.has(p.owner)).map(({east,north,heading,half,halfWidth,owner})=>{
      const s={x:east-village[0],z:village[1]-north,heading,half,halfWidth};
      bind?.(owner,s);
      return s;
    });
  }
  // The grocery has its own solid already. Give the adjacent shops
  // normal contact only when all their fitted pieces survived the road cut.
  shopWalls(list:readonly Building[]) {
    const m=this.stores;
    if(!m || !Object.values(m).every(b=>list.includes(b)))return [];
    return [m.main,m.side,m.door,m.loading,m.corner];
  }
  partsWalls(list:readonly Building[]){
    const q=this.parts;
    return q && list.includes(q.shop) && list.includes(q.store) ? [q.shop,q.store] : [];
  }
  provincialWalls(list:readonly Building[]) {
    const q=this.shaft;
    return q && list.includes(q.hall) && list.includes(q.shaft) ? [q.hall,q.shaft,q.entry] : [];
  }
  provincialHouse(list:readonly Building[]) {
    return this.provincialWalls(list).length ? this.shaft?.hall : undefined;
  }
  provincialSteps(list:readonly Building[]) {
    return this.shaft && this.provincialWalls(list).length ? this.shaft.steps : [];
  }
  get porchRoofs() { return [...porchRoofs(this.homes),...this.ryans,...this.hill.cover,...this.pairs.cover,...this.grants.cover,...this.lofts]; }
  get detached() {
    const homes=[...this.homes].filter(([,kind])=>kind!=='grey').map(([b])=>b);
    return homes.concat([...this.huts.keys()],this.garage?[this.garage]:[]);
  }
  get rail() { return this.yard?.railing; }
  keepRoof(b:Building){
    return b.id!==this.yard?.old.id && !this.school?.replaced.some(p=>p.id===b.id);
  }
  complete(list:Building[],roads:readonly Road[],survey:readonly Building[]) {
    this.added.clear();
    this.yard=undefined;
    this.additions=[];
    this.homes.clear();
    this.garage=undefined;
    this.fieldHouse=undefined;
    this.waterfront.clear();
    this.platforms=[];
    this.huts.clear();
    this.stores=undefined;
    this.shaft=undefined;
    this.parts=undefined;
    this.school=undefined;
    this.campus=undefined;
    this.lofts=[];
    this.ryans=[];
    this.roads=survey.length ? roads : [];
    this.hill={steps:[],cover:[],unfenced:new Set()};
    this.pairs={steps:[],cover:[]};
    this.grants={steps:[],cover:[],unfenced:new Set()};
    if(!roads.length || !survey.length)return list;
    let id=0;
    const walls=survey.concat(list);
    for (const b of walls) id=Math.max(id,b.id,b.buildingId??0);
    if(!Number.isSafeInteger(id+roofs.length))return list;
    for(const {site:[x,y,axisDeg,length,width],ground,eave,ridge,beside,kind} of roofs) {
      const neighbours=list.filter(b=>matches(b,beside));
      if(neighbours.length!==1)continue;
      const anchor=neighbours[0],connected=kind==='service';
      if (connected && (anchor.buildingId!==undefined || Math.abs(anchor.ground-44.16)>.1 ||
          list.some(b=>b.buildingId===anchor.id)))continue;
      const others=connected ? walls.filter(b=>!(b.id===anchor.id && matches(b,beside))) : walls;
      if(!openSite(roads,others,x,y,axisDeg*Math.PI/180,length/2,width/2))continue;
      const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>
        frameToMap({e:x,n:y,az:axisDeg},i*length/2,j*width/2));
      const b:Building={id:++id,x,y,axisDeg,length,width,ground,eave,ridge,footprint,roof:'gable',
        shape:'block',kind:'large',confidence:1,...(connected ? {buildingId:anchor.id} : {})};
      this.added.set(b,kind);
    }
    const field=fieldWalls(list,survey,roads);
    this.fieldHouse=field?.walls;
    const drawing=list.map(b=>{
      if(field && b===field.source)return field.walls;
      // The ambulance bays face the road on a gable, across the short
      // dimension of the survey. Keep the four wall positions unchanged.
      return matches(b,ambulance) && Math.abs(b.eave-4.11)<.04 ?
        {...b,length:b.width,width:b.length,axisDeg:b.axisDeg+90} : b;
    });
    this.yard=serviceTerrace(drawing,roads,survey,id);
    const result=drawing.filter(b=>b!==this.yard?.old).concat(this.roofs);
    this.additions=hillsideParts(result,roads,survey,id+(this.yard?.parts.size??0)+1);
    const withDecks=result.concat(this.additions);
    this.homes=unlistedHomes(withDecks,roads,survey);
    const fitted=waterBuildings(withDecks.concat(this.detached),survey,roads);
    this.waterfront=fitted.styles;
    const landmarks=new Set(fitted.styles.values());
    if(landmarks.has('station') && landmarks.has('gallery'))
      this.huts=harbourKiosks(fitted.buildings,roads,survey);
    const row=fitted.buildings.concat([...this.huts.keys()]);
    this.stores=marketCorner(row,survey,roads);
    const shops=this.stores ? row.concat(this.stores.corner) : row;
    this.shaft=provincialShaft(shops,survey,roads);
    const blocks=this.shaft ? shops.concat(this.shaft.shaft) : shops;
    this.parts=partsShop(blocks,survey,roads);
    const rowEnd=this.parts ? blocks.concat(this.parts.store) : blocks;
    this.school=schoolRear(rowEnd,survey,roads);
    const nearCampus=this.school?.buildings ?? rowEnd;
    this.campus=tamaracSchool(nearCampus,survey,roads);
    const complete=this.campus ? nearCampus.concat(this.campus.added) : nearCampus;
    this.garage=endGarage(complete,roads,survey);
    return this.garage ? complete.concat(this.garage) : complete;
  }
  fronts(list:readonly Building[],low:boolean,exag=1) {
    const fronts=this.shopFronts(list,low);
    hillsideFronts(list,this.additions,fronts,low,exag);
    bungalowFronts(list,fronts,low,exag);
    courtFronts(list,fronts,low,exag);
    this.ryans=ryansFronts(list,fronts,low,exag);
    bayFronts(list,this.homes,fronts,low,exag);
    this.lofts=splitFronts(list,fronts,low,exag);
    this.platforms=[];
    this.lofts.push(...waterFronts(list,this.waterfront,fronts,low,exag,this.platforms),
      ...kioskFronts(list,this.huts,fronts,low,exag),
      // The arcade uses the same full set of buildings as the shop contacts.
      ...(this.shopWalls(list).length ? plazaFront(list,fronts,low) : []),
      ...marketFronts(list,this.stores,fronts,low),
      ...provincialFronts(list,this.shaft,fronts,low,exag),
      ...partsFronts(list,this.parts,fronts,low,exag),
      ...schoolFronts(list,this.school,fronts,low,exag),
      ...classroomFronts(list,this.campus,fronts,low,exag));
    this.hill=hillFronts(list,fronts,low,exag,this.roads);
    this.pairs=courtPairs(list,fronts,low,exag,this.roads);
    this.grants=grantsPorches(list,fronts,low,exag,this.roads);
    if(this.fieldHouse && list.includes(this.fieldHouse))fronts.set(this.fieldHouse,fieldFront(this.fieldHouse,low));
    if(this.garage)fronts.set(this.garage,draw('doubleGarage',this.garage,low));
    return fronts;
  }
  shopFronts(list:readonly Building[],low:boolean) {
    const drawn=new Set(list);
    if(this.garage && !drawn.has(this.garage))this.garage=undefined;
    // A road cut returns a different building, even if the ID is unchanged.
    // Remove its old porch bounds along with its custom front.
    for(const b of this.homes.keys())if(!drawn.has(b))this.homes.delete(b);
    for(const b of this.added.keys())if (!drawn.has(b)) this.added.delete(b);
    const fronts=new Map<Building,Facade>();
    for(const b of list) {
      const piece=this.yard?.parts.get(b);
      if(piece){fronts.set(b,terraceFront(b,piece,low));continue;}
      const kind=this.added.get(b);
      const shop=kind ?? shops.find(({fit,eave})=>matches(b,fit) && Math.abs(b.eave-eave)<.04)?.kind;
      if(shop)fronts.set(b,draw(shop,b,low));
    }
    return fronts;
  }
}

type Shop = 'warehouse'|'offices'|'collision'|'showroom'|'storage'|'depot'|'annex'|'serviceCentre'|'seaboard'|'cornerShop'|
  'bungalow'|'garage'|'glass'|'supply'|'loading'|'honda'|'ambulance'|'hilltopBarn';
const shops:{kind:Shop;fit:Fit;eave:number}[]=[
  {kind:'hilltopBarn',fit:[626482.43,5054619.97,337.4,8.34,6.42],eave:2.61},
  {kind:'warehouse',fit:[629275.75,5052433.75,45,32.82,12.31],eave:3.85},
  {kind:'offices',fit:[629348.74,5052401.1,47,62.42,21.21],eave:6.56},
  {kind:'collision',fit:[629408.16,5052430.87,139,63.23,18.74],eave:5.47},
  {kind:'showroom',fit:ford,eave:7.54},
  {kind:'storage',fit:[629420.33,5052567.28,140,47.51,15.34],eave:3.11},
  {kind:'depot',fit:[629487.82,5052613.72,146,41.61,14.77],eave:6.63},
  {kind:'annex',fit:[629533.99,5052632.22,166,44.48,20.22],eave:5.33},
  {kind:'serviceCentre',fit:[629563.53,5052554.14,143,33.37,14.64],eave:6.9},
  {kind:'seaboard',fit:[629602.03,5052566.95,142,32.12,21.02],eave:4.24},
  {kind:'cornerShop',fit:[629596.33,5052651.51,151,33.5,32.82],eave:4.8},
  {kind:'bungalow',fit:[629655.34,5052593.81,142,24.92,11.64],eave:2.98},
  {kind:'garage',fit:[629692.4,5052721.25,142,24.62,21.27],eave:5.15},
  {kind:'glass',fit:glassShop,eave:3.65},
  {kind:'supply',fit:[629706.98,5052694.3,52,24.25,15.34],eave:6.33},
  {kind:'loading',fit:loadingShed,eave:3.84},
  {kind:'honda',fit:[629763.17,5052642.5,143,39.43,29.56],eave:8.44},
  {kind:'ambulance',fit:[629827.8,5052538.8,228,16.04,18.45],eave:4.11},
];

const white='#f1f0ec',coal='#313641',scarlet='#a33232',silver='#c4c8ca',blue='#283f72';
function draw(shop:Shop|Addition|'doubleGarage',b:Building,low:boolean) {
  const f:Facade={panels:[],strokes:[]};
  const e=b.eave;
  // Work left to right as seen from outside, including the long sides.
  function face(end:boolean,side:-1|1) {
    const h=(end ? b.width : b.length)/2;
    const sense=end ? -side : side;
    const plate=(at:number,y:number,w:number,t:number,tint:string|null,d=.036)=>{
      const x=at*sense;
      f.panels.push([end,side,x-w/2,x+w/2,y,y+t,tint,d]);
    };
    const name=(word:string,x:number,y:number,w:number,t:number,ink:string,weight=.085)=>{
      lettering(word,w,t,weight,p=>{
        f.strokes.push([end,side,p.map(([a,c])=>[(x+a)*sense,y+c]),ink,.114]);
      });
    };
    const window=(at:number,y:number,w:number,t:number,count=1,rows=1,trim=white)=>{
      plate(at,y,w,t,trim,.054);
      const dx=(w-.09)/count,dy=(t-.09)/rows;
      for(let i=0;i<count;i++)for(let j=0;j<rows;j++) {
        plate(at-w/2+.045+(i+.5)*dx,y+.09+j*dy,dx-.093,dy-.092,null,.078);
      }
    };
    const door=(at:number,tint=white,w=1.09,panes=1,base=0)=>{
      plate(at,-.065,w+.15,2.31,coal,base+.048);
      plate(at,0,w,2.17,tint,base+.064);
      for(let i=0;i<panes;i++){
        const dx=w/panes;
        plate(at-w/2+(i+.5)*dx,.78,dx-.19,1.24,null,base+.083);
      }
      if(!low)plate(at+(panes===1?.34:0),.85,.062,.38,silver,base+.099);
    };
    const overhead=(at:number,w:number,t:number,tint:string,rows=0)=>{
      plate(at,-.04,w+.22,t+.17,coal,.042);
      plate(at,0,w,t,tint,.055);
      if(!low)for(let i=.42;i<t;i+=.42)plate(at,i,w,.021,'#67666a',.069);
      for(let i=0;i<rows;i++){
        const count=w>3.75 ? 4 : 3;
        for(let j=0;j<count;j++)plate(at-w/2+(j+.5)*w/count,t*.5+i*.55,w/count-.119,.418,null,.083);
      }
    };
    const band=(t:number,tint:string)=>plate(0,e-t,h*2,t,tint);
    return {h,plate,name,window,door,overhead,band};
  }
  const front=face(true,-1),back=face(true,1),left=face(false,-1),right=face(false,1);
  switch(shop) {
    case 'doubleGarage': {
      f.wall='#e7e7e2';
      f.roof='#6a6b71';
      for(const x of [-1.539,1.539]){
        front.plate(x,-.49,2.94,2.73,'#c7c7c3',.049);
        front.plate(x,-.45,2.78,2.61,white,.066);
        if(!low)for(let y=.34;y<2.09;y+=.41)front.plate(x,y,2.78,.024,'#b8bab6',.077);
      }
      front.band(.13,white);
      for(const side of [left,right,back])side.band(.112,white);
      break;
    }
    case 'hilltopBarn': {
      // The gable faces the road. A narrow white door below the loft,
      // a single light over the drive, and a pale extension at the back.
      const cream='#f2e9d7';
      back.plate(.67,.02,1.23,2.02,cream);
      back.window(0,4.79,.63,.83,1,1,cream);
      left.window(.92,1.03,.92,.72,2,1,cream);
      right.plate(0,0,2*right.h,e,'#b5b5ad');
      for(const wall of [front,back])for(const edge of [-1,1])
        wall.plate(edge*(wall.h-.046),0,.092,e,cream,.045);
      if (!low) {
        back.plate(.67,.02,.022,2.02,'#86766a',.052);
        back.plate(1.1,.87,.061,.16,coal,.064);
        for (const edge of [-1,1]) back.plate(.67+edge*.38,1.68,.31,.036,'#b4a691',.054);
      }
      break;
    }
    case 'service': {
      f.wall='#e4e5e1';f.roof='#aeb5b9';f.profile='gable';
      back.plate(0,-.82,33.7,1.63,'#bebcb4');
      back.band(.18,white);
      for(const x of [-12.91,-6.52,0,6.52,12.91]){
        back.window(x,3.63,4.14,.81,4,1,'#c2c6c6');
        if(!low)back.plate(x+2.46,3.54,.25,.21,coal);
      }
      for(const x of [-4.6,.43,5.1])left.overhead(x,4.26,4.57,white,1);
      right.door(5.67);
      break;
    }
    case 'north':
    case 'south': {
      f.wall='#e7d9c9';f.roof='#c76439';
      const orange='#c36a42',count=shop==='north'?4:3;
      for(let i=0;i<count;i++)back.overhead((i-(count-1)/2)*2.35,1.88,2.7,orange);
      back.band(.15,'#ab633c');
      for(const sign of [-1,1]){
        const x=sign*(back.h+.11);
        f.strokes.push([true,1,[[0,b.ridge-.14],[x,e-.14],[x,e+.06],[0,b.ridge+.06]],'#bd5835',.066]);
      }
      for(const wall of [left,right]){
        wall.band(.22,'#af5938');
        for(let j=-4;j<=4;j++)wall.overhead(j*3.91,2.71,2.73,orange);
      }
      break;
    }
    case 'workshop':
      f.wall='#ccd0d0';f.roof='#858e95';
      for(const wall of [left,right])wall.band(.17,blue);
      for(const x of [-5.95,5.95])back.plate(x,0,.18,e,blue);
      back.plate(0,3.2,.36,.29,coal);
      for(const sign of [-1,1]) {
        f.strokes.push([true,1,[[0,b.ridge-.18],[sign*6.16,e-.18],[sign*6.16,e+.032],[0,b.ridge+.032]],blue,.046]);
      }
      break;
    case 'warehouse':
      right.band(.24,'#e5dcd6');
      for(const x of [-6.55,-2.47,5.95,10.95])right.overhead(x,3.3,3.13,white,x<0?1:0);
      right.door(-11.43,scarlet);
      right.window(-14.32,1.61,2.12,1.15,1);
      right.window(.84,1.31,1.4,1);
      break;
    case 'offices':
      left.band(.27,'#b3ada1');
      for(let i=-5;i<=5;i++) {
        const x=5.4*i;
        if(i!==-1 && i!==4) left.window(x,4.12,3.35,1.18,3);
        if(i%3===-1 || i===2 || i===5) {
          left.door(x,white,1.79,2);
          left.plate(x,2.24,3.17,.36,white,.093);
        }else left.window(x,.65,3.19,1.53,3);
      }
      left.plate(-5.4,3.62,4.22,2.36,white);
      left.plate(21.6,3.72,3.68,1.5,white);
      break;
    case 'collision':
      front.plate(0,2.64,b.width,1.04,blue);
      front.name('COLLISION OFFICE',-4.23,2.92,8.49,.54,white,.095);
      front.door(0,white,2.11,2);
      for(const x of [-6.07,6.07]) {
        front.window(x,.75,6.16,1.83,2);
        front.window(x,3.87,4.71,1.49,4,2);
      }
      front.plate(0,4.09,7.42,2.01,white);
      front.name('COLLISION',0,4.41,4.16,.45,blue,.07);
      break;
    case 'showroom':
      front.band(.23,silver);
      front.plate(0,4.32,b.width,.31,blue);
      front.window(-6.84,.38,15.16,3.85,8,2);
      front.window(8.72,.38,11.43,3.85,6,2);
      front.door(1.86,silver,1.97,2);
      front.plate(.68,4.65,8.1,2.57,'#244273');
      front.name('CANSO',.68,5.31,5.91,1.16,white,.17);
      for(const wall of [left,right]){
        const sign=wall===left?1:-1;
        wall.window(sign*17.7,.38,7.84,3.85,4,2);
        wall.band(.29,blue);
      }
      break;
    case 'storage':
      for(const x of [-5.29,-2.66,2.66,5.29])back.overhead(x,1.5,2.8,white);
      back.plate(0,3.25,3.57,1.01,'#693b35');
      back.name('STORAGE',0,3.53,2.92,.37,white,.06);
      for(const wall of [left,right])for(let j=-5;j<=5;j++)wall.overhead(j*3.98,2.9,2.72,silver);
      break;
    case 'depot':
      back.band(.22,coal);
      back.plate(0,2.58,3.68,1.62,'#653939');
      back.name('STORAGE',0,3.14,2.95,.43,white,.061);
      for(const i of [-1,1])left.window(i*9.47,2.92,2.2,1.06,2);
      break;
    case 'annex':
      back.window(-1.23,1.19,2.31,1.25,2);
      back.window(-1.23,3.45,2.31,1.25,2);
      back.window(-7.32,.63,4.23,1.99,4);
      for(const i of [-1,0,1])right.window(i*10.31,1.18,2.2,1.04,2);
      break;
    case 'serviceCentre':
      f.wall='#9b9ea2';
      front.plate(0,0,4.79,e,'#e6e8e7');
      front.plate(0,3.45,12.03,.19,scarlet,.088);
      front.window(-4.47,.26,4.15,2.95,4,2);
      front.window(4.47,.26,4.15,2.95,4,2);
      front.door(0,silver,2.17,2);
      front.name('SEABOARD',0,5.21,4.17,.56,scarlet,.1);
      front.name('TIRE SERVICE',0,4.65,3.63,.31,coal,.057);
      for(const x of [-11.77,-4.95,4.41,11.6])left.overhead(x,4.76,4.17,white,2);
      right.door(10.26);
      right.window(-3.46,1,1.71,1.18,2);
      break;
    case 'seaboard':
      for(const wall of [left,right,front])wall.plate(0,-.4,2*wall.h,2.04,'#333539');
      front.window(4.54,.78,6.18,1.44,3);
      front.door(.81);
      front.plate(-3.92,3.43,7.91,1.52,'#e8cf65');
      front.plate(4.22,3.43,8.28,1.52,blue);
      front.plate(1.75,2.36,13.42,.91,white);
      front.name('SEABOARD TIRE',-3.92,3.86,7.04,.67,blue,.113);
      front.name('MICHELIN',4.22,3.89,6.21,.55,white,.09);
      front.plate(0,5.24,5.1,.91,blue);
      front.name('UNIROYAL',3.66,2.57,3.94,.41,coal,.065);
      front.name('GOODRICH',-1.32,2.57,4.48,.41,scarlet,.065);
      front.name('POINT S',0,5.44,4.15,.4,white,.07);
      for(let i=-1;i<=1;i++)left.overhead(i*7.01,4.9,3.51,'#494c50',2);
      break;
    case 'cornerShop': {
      const band='#944c38';
      back.band(1.72,band);
      right.band(1.72,band);
      back.plate(-4.72,3.51,10.33,.88,'#dac578',.055);
      right.plate(8.5,3.51,9.8,.88,'#dac578',.055);
      back.window(8.22,.76,7.92,1.99,5);
      back.door(3.33,'#674c34',1.98,2);
      break;
    }
    case 'bungalow':
      for(const x of [-10.03,-5.51,-1.6,3.78,8.78])left.window(x,.92,1.89,1.17,2);
      left.door(.85);
      front.window(-2.17,.92,1.83,1.17,2);
      break;
    case 'garage':
      right.band(.53,'#3c4348');
      for(let i=-2;i<=2;i++){
        const x=i*4.01;
        if(i===-1 || i===0)right.plate(x,-.07,3.46,4.01,'#262c32');
        else right.overhead(x,3.48,3.96,white,1);
      }
      right.door(11.11);
      break;
    case 'glass':
      left.band(.36,'#98483a');
      left.overhead(-5.19,3.42,2.85,white);
      left.window(3.11,.74,6.28,1.82,4);
      left.door(-1.16);
      left.plate(1,2.73,6.62,.74,coal,.072);
      left.name('SPEEDY GLASS',1,2.91,5.39,.38,white,.064);
      break;
    case 'supply':
      f.wall='#a04133';
      for (const x of [-6.12,-3.96,1.81,4.13,6.42])front.window(x,.79,1.83,1.48);
      for (const x of [-5.29,-1.78,1.78,5.29])front.plate(x,3.21,2.39,1.59,white);
      front.door(-1.68);
      front.plate(0,2.38,14.54,.85,'#bcbdb8',.095);
      front.plate(0,4.96,6.79,.73,white);
      front.name('CAUSEWAY ELECTRICAL',0,5.12,6.2,.36,coal,.056);
      for (const x of [-7.29,0,7.29]) right.overhead(x,4.78,3.39,white);
      break;
    case 'loading':
      front.plate(0,0,19.42,e,'#b8b9b2');
      front.door(-3.78);
      front.window(3.33,1.24,7.92,1.08,5);
      back.overhead(-3.81,4.5,3.24,silver);
      for (const wall of [left,right]) {
        wall.band(.21,'#984b35');
        for(let i=-11;i<=11;i++)wall.plate(i*1.51,0,.25,e-.24,i%3?'#886348':'#aaa096');
      }
      break;
    case 'honda':
      front.plate(0,0,b.width,e,white);
      front.window(-.42,.15,27.16,4.39,14,2);
      front.plate(-.42,4.58,27.16,.23,scarlet,.091);
      front.plate(-6.49,.06,5.91,e-.06,'#be3a33',.09);
      // Project all layers of the entrance beyond the red pylon.
      front.door(-6.49,silver,2.52,2,.066);
      front.name('H',-6.49,5.39,2.03,1.93,white,.26);
      front.name('PORT HONDA',5.32,6.07,9.48,.89,scarlet,.124);
      right.window(-15.43,.16,7.12,4.39,4,2);
      right.plate(-15.43,4.57,7.12,.2,scarlet);
      for(const x of [5.39,14.64])right.window(x,5.25,4.42,1.33,4);
      right.door(-1.52,coal,1.82,0);
      right.door(-9.45,coal,1.28,0);
      for (const x of [-7.72,0,7.72])back.overhead(x,4.41,4.77,white,1);
      break;
    case 'ambulance':
      for(const x of [-4.27,4.27])back.overhead(x,5.12,3.73,white,2);
      back.door(.04,silver);
      back.plate(0,3.78,2.33,1.31,white);
      back.plate(0,3.78,2.33,.51,blue,.059);
      back.name('EHS',0,4.45,1.67,.43,blue,.076);
      left.overhead(-4,4.41,3.59,white,2);
      break;
  }
  return f;
}

type Pitch = [x:number,z:number,angle:number,spacing:number,stalls:number,occupied:number[],paint?:boolean];
type Forecourt = {shop:Shop; paving:Point[]; gravel?:Point[]; rows?:Pitch[]};
const avenue:Forecourt[]=[
  // Distinct display rows down both flanks of the dealership. Leave
  // the service lane, the high doors, the cut through the verge and
  // both routes out to the highway clear.
  {shop:'showroom',paving:[[-35.67,68.91],[-31.81,-18.61],[-31.39,-52.47],[4.7,-46],[42.07,-45.14],
    [41.75,-33],[46.68,-23.74],[46.32,46.77],[41.14,68.24],[2.35,69.65]],
    rows:[[-26.61,59.03,-90,3.09,9,[2,3,4,5,8],true],[-26.63,-8.22,-90,3.16,9,[0,1,2,4,5,6,8],true],
      [-16.52,62.14,.25,3.11,17,[0,2,3,5,6,7,10,12,15,16]],
      [-13.5,43.31,1,3.24,8,[0,1,2,4,5,6,7]], [40.41,40.39,-90,3.18,8,[0,1,2,3,4,5,6]],
      [22.15,-41.19,1,3.14,6,[0,1,2,3,5]]]},
  {shop:'collision',paving:[[-46.46,28.73],[-46.38,-26.49],[-30.63,-35.19],[33.54,-27.87],
    [34.76,-5.52],[-29.39,6.34],[-30,26.79]],
    rows:[[-43.29,-15.15,90,3.15,11,[3,6],true],[-28.95,-14.24,0,3.17,12,[0,1,4,9],true]]},
  {shop:'offices',paving:[[-37.83,-27.25],[36.13,-26.98],[36.22,-4.03],[-37.92,-3.18]],
    rows:[[-20.1,-23.79,0,3.14,14,[1,2,4,6,10,12]]]},
  {shop:'serviceCentre',paving:[[-38.16,11.78],[-37.96,6.17],[-31.35,-10.52],[-24.71,-27.39],[-14.49,-51.28],
    [31.35,-57.91],[43.24,-5],[38.52,12.74]],gravel:[[-37.79,12.1],[30.9,11.91],[39.04,41.87],
    [-28.67,57.74],[-41.11,44.78]],
    rows:[[-21.93,-9.87,90,3.06,6,[0,1,5],true],[-10.14,-11.81,0,3.14,10,[1,3,4,6,9]],
      [-21.55,-35.85,-90,3.06,3,[0,1]]]},
  {shop:'annex',paving:[[-19.86,16.05],[-17,-14.41],[24.51,-13.98],[27.35,8.2],[9.49,24.64],[-18.71,25.69]]},
  // The hedge and twin spruces stand on a grass island at the road edge.
  {shop:'cornerShop',paving:[[-9.44,32.71],[15.84,39.8],[32.88,45.93],[37.41,15.45],[28.1,14.91],
    [28.1,2.75],[38.96,2.16],[40.16,-9.74],[13.32,-17.62],
    [-2.71,-12.72]],rows:[[21.5,-11.42,90,3.03,8,[0,1],true]]},
];
const crossStreet:Forecourt[]=[
  {shop:'supply',paving:[[-23.38,-9.75],[14.59,-9.87],[12.53,21.28],[-17.48,22.75],[-23.35,11.71]]},
  {shop:'garage',paving:[[-24.3,16.55],[-21.31,-9.48],[16.34,-9.3],[28.3,8.32],[27.78,24.51],[3.41,25.55],[-12.41,23.66]],
    rows:[[10.48,17.26,0,3.11,2,[0,1]]]},
  {shop:'glass',paving:[[-14.45,-2.41],[-15.24,-20.11],[9.51,-22.45],[15.84,-6.15],[11.65,3.73]],
    rows:[[-6.9,-17.04,0,3.29,4,[0,3]]]},
  {shop:'honda',paving:[[-45.7,34.55],[-53.67,10.21],[-50.47,-23.21],[-34.8,-35.1],[27.7,-31.76],
    [32.54,-15.4],[32.97,31.84],[23.14,34.64],[-18.97,34.93],[-25.95,38.11]],
    rows:[[-40.36,25.31,2,3.25,6,[0,1,2,3,4,5]],[-37.85,8.22,-70,3.09,8,[0,1,2,3,4,5,6,7]],
      [-30.51,32.14,-2,3.15,5,[0,1,2,3]],[-3.41,18.85,0,3.37,6,[1,3,4]],
      [24.68,26.34,0,3.13,3,[0,1,2]]]},
];

// Test a stall against both sets of axes. A bounding circle around
// the whole workshop would block the rows along its walls.
export function clearStall(walls:readonly Building[],east:number,north:number,angle:number) {
  return walls.every(b=>{
    const x=east-b.x,y=north-b.y;
    if(Math.hypot(x,y)>Math.hypot(b.length,b.width)/2+4)return true;
    const a=b.axisDeg*Math.PI/180,d=a-angle;
    const c=Math.abs(Math.cos(d)),s=Math.abs(Math.sin(d));
    const l=b.length/2,w=b.width/2;
    return Math.abs(x*Math.sin(a)+y*Math.cos(a))>l+3*c+1.29*s ||
      Math.abs(x*Math.cos(a)-y*Math.sin(a))>w+3*s+1.29*c ||
      Math.abs(x*Math.sin(angle)+y*Math.cos(angle))>3+l*c+w*s ||
      Math.abs(x*Math.cos(angle)-y*Math.sin(angle))>1.29+l*s+w*c;
  });
}

export function tradeYards(street:string,roads:readonly Road[],walls:readonly Building[],village:readonly [number,number],
    lots:LotPaint[],paint:PaintShape[],bays:Parked[][],solids:Solid[],clear:(e:number,n:number)=>void) {
  const palette=[0x30343d,0xbebfbb,0x253042,0xe6e2dc,0xa7aaa9,0x334e87,0x843937,0x373a3c];
  const available=siteChecks(roads);
  const avenueSide=street==='MacIntosh Ave';
  if(!avenueSide){
    dealerSigns(roads,walls,village,paint,solids,clear);
    // Keep the stone yard between the two independently surveyed rows
    // of storage units, out to the service lane. Leave the grass strip.
    for(const r of roofs) {
      if(r.kind!=='north' && r.kind!=='south')continue;
      const [e,n,az,l,w]=r.site;
      const shed=walls.find(b=>b.x===e && b.y===n && b.length===l && b.width===w && b.axisDeg===az);
      if(!shed)continue;
      const lot:Point[]=[[-l/2-3,-w/2-4.83],[l/2+7.55,-w/2-4.83],
        [l/2+7.71,w/2+5.3],[-l/2-2.5,w/2+5.3]];
      lots.push({surface:2,ring:lot.map(([x,z])=>frameToMap({e,n,az},x,z))});
    }
    const ems=walls.find(b=>b.x===ambulance[0] && b.y===ambulance[1] && b.length===ambulance[4] && b.axisDeg===228);
    if(ems) {
      const edge:Point[]=[[-21.88,4.7],[16.72,5.24],[20.49,19.87],[-17.52,18.95]];
      lots.push({surface:1,ring:edge.map(([x,z])=>frameToMap({e:ems.x,n:ems.y,az:138},x,z))});
    }
  }
  for (const {shop,paving,gravel,rows} of avenueSide?avenue:crossStreet) {
    const {fit,eave}=shops.find(s=>s.kind===shop)!;
    const candidates=walls.filter(b=>matches(b,fit) && Math.abs(b.eave-eave)<.04);
    if(candidates.length!==1)continue;
    const [e,n,az]=fit;
    const local=(x:number,z:number)=>frameToMap({e,n,az},x,z);
    lots.push({surface:1,ring:paving.map(([x,z])=>local(x,z))});
    if(gravel)lots.push({surface:2,ring:gravel.map(([x,z])=>local(x,z))});
    const cars:Parked[]=[];
    for(const [x,z,turn,spacing,count,occupied,striped] of rows??[]) {
      const a=turn*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
      const at=(i:number,d:number)=>local(x+i*spacing*c-d*s,z+i*spacing*s+d*c);
      if(striped)for(let j=0;j<=count;j++)for(let k=-1;k<=1;k++) {
        const m=j-.5,w=.053/spacing,h=k*1.83;
        paint.push({colour:'white',street:'Service lots',station:j,baseEnd:count,
          points:[at(m-w,h-.915),at(m-w,h+.915),at(m+w,h+.915),at(m+w,h-.915)],
          tint:[.61,.58,.51],lift:.026});
      }
      for(const j of occupied){
        const [east,north]=at(j,0);
        const heading=(az+turn+(j%4===1?-90:90))*Math.PI/180;
        if(!available([],east,north,heading,3.05,1.28) || !clearStall(walls,east,north,heading))continue;
        const type=(j+cars.length)%5===2 ? 2 : j%3===1 ? 1 : 0;
        cars.push({x:east-village[0],z:village[1]-north,heading,colour:palette[(j+cars.length)%palette.length],type});
        clear(east,north);
      }
    }
    if(cars.length)bays.push(cars);
  }
}

type Tint=NonNullable<PaintShape['tint']>;
function dealerSigns(roads:readonly Road[],buildings:readonly Building[],village:readonly [number,number],
    paint:PaintShape[],solids:Solid[],clear:(e:number,n:number)=>void) {
  const snow:Tint=[.81,.81,.78],black:Tint=[.024,.028,.037],red:Tint=[.54,.072,.035],iron:Tint=[.31,.32,.33];
  function sign(kind:Shop,e:number,n:number,az:number,w:number) {
    const fit=shops.find(p=>p.kind===kind)!.fit;
    if (buildings.filter(b=>matches(b,fit)).length!==1 ||
        !openSite(roads,[],e,n,az*Math.PI/180,w/2,.41) ||
        !clearStall(buildings,e,n,az*Math.PI/180))return;
    const map=(x:number,d:number)=>frameToMap({e,n,az},x,d);
    const shape=(points:Point[],tint:Tint,heights:number[])=>{
      paint.push({street:'Dealer signs',station:kind==='glass'?22:106,baseEnd:125,points,tint,colour:'white',lift:0,heights});
    };
    const plate=(x:number,z:number,width:number,depth:number,bottom:number,top:number,tint:Tint,solid=false)=>{
      const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>map(x+i*width/2,z+j*depth/2));
      for(let i=0;i<4;i++) {
        const a=corners[i],b=corners[(i+1)%4];
        shape([b,a,a,b],tint,[bottom,bottom,top,top]);
      }
      shape([...corners].reverse(),tint,[top,top,top,top]);
      if(solid) {
        const [east,north]=map(x,z);clear(east,north);
        solids.push({x:east-village[0],z:village[1]-north,heading:az*Math.PI/180,half:width/2,halfWidth:depth/2});
      }
    };
    const text=(label:string,z:number,y:number,width:number,height:number,ink:Tint,weight:number)=>{
      for(const side of [-1,1])lettering(label,width,height,weight,points=>{
        shape(points.map(([x])=>map(side*x,side*z)),ink,points.map(([,h])=>y+h));
      });
    };
    if(kind==='honda') {
      plate(0,0,w,.65,-.14,4.87,snow,true);
      plate(0,0,w,.65,4.87,7.71,red);
      text('HONDA',.36,7.09,2.06,.37,snow,.07);
      text('H',.36,5.31,1.47,1.34,snow,.172);
    }else if(kind==='glass'){
      for(const side of [-1,1])plate(side*(w/2-.081),0,.16,.22,-.22,1.78,black,true);
      plate(0,0,w,.37,1.78,6.44,black);
      plate(0,0,w-.19,.43,2.62,3.46,snow);
      plate(0,0,w-.2,.4,3.64,4.21,red);
      text('SPEEDY',.223,5.63,1.97,.43,snow,.078);
      text('GLASS',.223,4.95,1.62,.38,snow,.074);
      text('SIGNS',.26,2.81,1.71,.39,black,.064);
    }else{
      // The old single-post board has an empty white face.
      plate(0,0,.43,.41,-.24,6.21,red,true);
      plate(0,0,w,.45,6.21,7.98,iron);
      plate(0,0,w-.24,.5,6.32,7.85,snow);
    }
  }
  sign('glass',629639.88,5052701.75,143,2.55);
  sign('honda',629717.91,5052652.4,145,2.56);
  sign('loading',629691.9,5052636.44,52,5.61);
}
