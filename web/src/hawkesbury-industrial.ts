import { lettering } from './hawkesbury-letters';
import type { Building } from './buildings';
import type { Kit } from './port-hawkesbury';
import { frameToMap, v } from './site-kit';

// Paint Street facades that face a loading yard. The first wall is a
// seventy-four metre warehouse. The next two face the road end-on.
const elevations = [
  [630037.83,5052637.29,14,74.01,23.59,180],
  [630082.41,5052759.03,105,39.13,32.69,90],
  [629743.82,5052366.07,141,41.18,28.97,90],
  [629600.34,5052246.54,51.05,60.95,53.53,180],
  [629402.26,5052237.94,124.02,65.57,43.6,180],
  [629325.2,5052310.52,34,39,15.42,-90],
  [629489.06,5052300.26,105,79.74,25.18,0],
] as const;
export function paintFronts(k: Kit, walls: readonly Building[], exag: number, sea: number, observe?: (building: Building) => void) {
  let count = 0;
  const steel = 0x5a5d5e, white = 0xe5e3d9, dark = 0x383b3e, glass = 0x46555d;
  function panel(x: number, y: number, w: number, h: number, z: number, colour: number) {
    k.facet([v(x-w/2,y,z),v(x+w/2,y,z),v(x+w/2,y+h,z),v(x-w/2,y+h,z)],colour);
  }
  function window(x: number, w: number, y=1.13, h=.9) {
    panel(x,y-.075,w+.15,h+.15,.149,white);
    panel(x,y,w,h,.185,glass);
    if (!k.low) panel(x,y,.067,h,.217,white);
  }
  for (const [i,[x,y,az,l,w,turn]] of elevations.entries()) {
    const matches = walls.filter(b=>(i===3 || i===4 ? b.shape==='block' : !b.shape) && (i===4 ? b.buildingId===b.id : b.buildingId===undefined) && Math.hypot(b.x-x,b.y-y)<.2
      && Math.abs(b.length-l)<.1 && Math.abs(b.width-w)<.1 && Math.abs(b.axisDeg-az)<.1);
    if (matches.length!==1) continue;
    const b=matches[0],floor=b.floorGround??b.ground;
    if (!Number.isFinite(floor+exag+sea+b.eave) || b.eave < (i===0 || i===4 ? 6.7 : i===5 || i===6 ? 2.9 : 4)) continue;
    const [e,n] = frameToMap({e:x,n:y,az:az+turn},0,(Math.abs(turn)===90?l:w)/2);
    observe?.(b);
    k.atFloor({e,n,az:az+turn},sea+(floor-sea)*exag);
    count++;
    if (i===4) {
      const green=0x29725d;
      panel(0,0,l,7.86,.111,0xe5e5dc);
      panel(0,5.43,l,1,.152,green);
      panel(-11.27,.07,11.68,7.85,.186,green);
      panel(-11.27,0,3.12,3.17,.22,white);
      panel(-11.27,.12,2.91,2.89,.241,glass);
      panel(-11.27,.1,.08,2.9,.277,white);
      k.box(4.06,.21,1.26,-11.27,3.18,.49,steel,{rx:.17});
      for(const side of [-1,1]) {
        const u=(l/2+.09)*side;
        k.facet([v(u,5.43,-w),v(u,5.43,.15),v(u,6.43,.15),v(u,6.43,-w)],green);
      }
      // Raised letters are simple strokes, sharing the building material.
      const letters=[
        [0,0,0,1],[0,.36,.67,1],[.23,.58,.74,0],
        [1,0,1,1],[1,1,1.68,1],[1,.5,1.56,.5],[1,0,1.68,0],
        [1.97,0,1.97,1],[1.97,1,2.65,0],[2.65,0,2.65,1],
        [2.91,1,3.77,1],[3.34,0,3.34,1],
      ];
      const gold=0xe5c24e;
      for(const [a,b,c,d] of letters){
        const len=Math.hypot(c-a,d-b), dx=(d-b)*.148/len, dy=(a-c)*.148/len;
        const x=-14.87+1.91*a,y=4.04+1.91*b,q=-14.87+1.91*c,r=4.04+1.91*d;
        k.facet([v(x-dx,y-dy,.32),v(x+dx,y+dy,.32),v(q+dx,r+dy,.32),v(q-dx,r-dy,.32)],gold);
      }
      continue;
    }
    if (i===5) {
      const red=0xab373a,trim=0xe3e1d9;
      panel(0,-.54*exag,w,b.eave+.54*exag-.06,.119,red);
      for(const side of [-1,1])panel((w/2-.068)*side,-.48*exag,.131,b.eave+.48*exag,.147,trim);

      // Two tall sashes flank the white door. The broad window
      // in the other half of the wall has three lights.
      function sash(x:number,width:number,columns:number){
        const bottom=.541,height=1.75;
        panel(x,bottom-.084,width+.172,height+.168,.164,trim);
        panel(x,bottom,width,height,.185,glass);
        panel(x,bottom+.879,width,.068,.207,white);
        for(let i=1;i<columns;i++)panel(x-width/2+width*i/columns,bottom,.068,height,.207,white);
        if(!k.low){
          for(let i=0;i<columns;i++)panel(x-width/2+width*(i+.5)/columns,bottom,.028,height,.213,0xb7bdbd);
          for(const y of [.393,1.339])panel(x,bottom+y,width,.035,.213,0xb7bdbd);
        }
      }
      sash(-5.19,1.142,1);
      sash(-.88,1.222,1);
      sash(3.817,2.337,3);
      panel(-3.092,-.44*exag,1.418,2.497+.44*exag,.161,dark);
      panel(-3.092,-.418*exag,1.299,2.386+.418*exag,.188,white);
      panel(-3.092,1.027,.784,1.154,.209,glass);
      if(!k.low){
        for(const x of [-3.237,-2.951])panel(x,1.027,.039,1.154,.233,trim);
        for(const y of [1.384,1.787])panel(-3.092,y,.79,.047,.234,trim);
        panel(-3.587,.946,.093,.154,.229,steel);
      }

      const canopy=Math.min(3.62,b.eave-.085);
      k.box(w-.12,.145,.995,0,canopy-.244,.506,0x434b51,{rx:.51});
      panel(0,canopy-.589,w-.065,.142,.982,trim);
      if(!k.low)for(let i=0;i<4;i++){
        const z=.217+.184*i;
        k.box(w-.11,.024,.032,0,canopy+.092-.559*(z-.071),z,0x62696d);
      }
      if(b.eave>=4.38 && b.ridge>=6.94){
        // A dark board above the canopy with white shop lettering.
        panel(.052,3.846,5.78,1.468,.165,0x593f49);
        panel(.052,3.902,5.67,1.344,.18,0x37364b);
        lettering('MAC MOTORS',4.92,.544,.081,ps=>{
          k.facet(ps.map(([x,y])=>v(.052+x,4.452+y,.206)),white);
        });
        if(!k.low)lettering('SERVICE',2.162,.238,.039,ps=>{
          k.facet(ps.map(([x,y])=>v(.328+x,4.064+y,.21)),0xbac0c8);
        });
      }
      continue;
    }
    if (i===6) {
      panel(0,.12,l,2.79,.105,0xc5bca5);
      panel(0,2.57,l,.36,.13,steel);
      for(let j=-5;j<=5;j++){
        const x=j*6.98;
        window(x,3.1,.61,1.41);
        panel(x+2.48,.11,1.11,2.12,.142,glass);
        if(!k.low)panel(x,2.34,2.81,.44,.176,white);
      }
      continue;
    }
    if (i===3) {
      // The two bands wrap the Paint corner and run all the way
      // across the white part of the side facing Unity Drive.
      const outer=(from:number,to:number,y:number,h:number,depth:number,tint:number)=>{
        const x=l/2+depth;
        k.facet([v(x,y,-from),v(x,y,-to),v(x,y+h,-to),v(x,y+h,-from)],tint,null,v(0,0,-1));
      };
      outer(0,33.66,0,b.eave,.105,0xe1e2e1);
      outer(33.66,w,0,b.eave,.105,0x454956);
      for (const y of [1.18,4.88]) {
        panel(20.2,y,20.1,1.23,.136,glass);
        outer(-.136,33.66,y,1.23,.151,glass);
        if(!k.low) {
          for(let j=0;j<10;j++)panel(10.23+j*2,y,.102,1.23,.178,white);
          for(let j=0;j<16;j++)outer(j*2.108,j*2.108+.09,y,1.23,.188,0xa9acb1);
        }
      }
      for(const j of [35.21,38.89,44.51,50.3]){
        outer(j,j+.91,4.81,1.62,.145,0x2f333d);
        outer(j,j+.93,.32,2.41,.154,0x303743);
      }
      outer(0,w,b.eave-.28,.21,.13,steel);
      panel(8.8,.07,1.11,2.26,.111,0xbabfc2);
      panel(8.8,.16,.97,2.09,.151,white);
      continue;
    }
    if (i===0) {
      panel(0,.02,l,6.93,.105,0xcbcbc4);
      panel(0,5.77,l,1.09,.131,steel);
      panel(-1.2,.12,44.8,3.83,.143,dark);
      panel(-1.2,.11,44.8,1.08,.174,0xaa4c37);
      for (const x of [-23.57,-8.58,6.38,21.17]) panel(x,.09,.19,3.88,.193,white);
      for (const x of [-33.53,-29.63,24.08,28.51,32.44]) window(x,1.96,1.02,1.67);
      if (!k.low) k.box(45.28,.24,.81,-1.2,4.05,.38,steel);
      continue;
    }
    const blue = i===2,door=blue?8.21:4.1;
    panel(0,0,w,b.eave-.06,.111,blue?0x5291a6:0x585759);
    for(const x of blue?[-11,-6.8,-2.47,2.17]:[-7.2,-3.12,9.13]) window(x,blue?1.92:1.15);
    panel(door,.1,2.06,2.19,.174,white);
    panel(door,.17,1.76,2.05,.215,glass);
    if(blue){
      k.box(3.87,.2,1.24,door,2.84,.45,white,{rx:.11});
      for(const side of [-1,1])k.box(.112,2.7,.112,door+side*1.65,1.43,.69,white);
      panel(door,.2,.078,2.02,.253,white);
    }else{
      k.facet([v(door-2.2,2.49,.17),v(door+2.2,2.49,.17),v(door,3.68,.17)],dark);
      for(const side of [-1,1])k.box(2.7,.16,.97,door+side*1.1,3.08,.42,white,{rz:-side*.493});
    }
  }
  return count;
}
