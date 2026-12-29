// The province maps an electrical route, not a series of 27 m steel towers.
// Keep the wooden lines through Hilltop, the service lane and Hillcrest.
// Continue between surveyed crossings along NSTDB UTTR50 a2985e44 (OGL-NS).
// The intermediate posts follow the terrain. Leave a break at the shed
// across the old right of way rather than running cables through the roof.
type Post = { x: number; y: number; heading: number; road: number; n: number; light: boolean; transformer: boolean; extension?: number };
type Pair = readonly [number,number];

const upper: Pair[] = [
  [626405.38,5054985.5], [626423.05,5054935.61], [626432.29,5054909.17],
  [626441.52,5054882.74], [626459.03,5054830.53], [626466.84,5054804.7],
  [626474.94,5054777.91], [626485.64,5054742.5], [626496.97,5054707.24],
  [626512.39,5054659.0], [626524.11,5054628.81], [626531.94,5054606.1],
  [626541.28,5054575.5], [626549.44,5054548.72], [626567.24,5054490.38],
  [626576.96,5054459.87], [626587.48,5054428.58], [626610.27,5054361.34],
  [626626.04,5054338.22], [626639.08,5054319.27], [626654.38,5054297.03],
  [626670.82,5054273.14], [626703.44,5054225.38], [626717.11,5054206.82],
];
const hillcrest: Pair[] = [
  [626801.18,5054083.65], [626837.4,5054033.97], [626856.12,5054016.61],
  [626898.42,5053987.09], [626924.28,5053968.25], [626960.43,5053946.42],
  [627018.41,5053926.68],
];

const near = (p: Post, [e,n]: Pair, limit=.02) => Math.hypot(p.x-e,p.y-n)<limit;

// Called after filtering and pole movements, before instancing. Reuse each
// existing pole by index. The independent cross street links do not change
// the ordering of a single street or any house connection.
export function feeder(village: Pair, poles: Post[], shown: Post[], keep: (p: Post)=>boolean) {
  const links: [number,number][]=[];
  const town=village[0]===628151.016 && village[1]===5052750.5;
  const west=village[0]===623862.811 && village[1]===5056466.743;
  if ((!town && !west) || shown.length!==poles.length || poles.some(p=>p.road<0)) return links;
  const anchors=new Map<Pair,number>();
  function match(site:Pair, x:number, y:number) {
    const ids=poles.flatMap((p,i)=>near(p,[x,y]) ? [i] : []);
    if(ids.length!==1 || !near(shown[ids[0]],site,.05))return false;
    anchors.set(site,ids[0]);
    return true;
  }
  if(town && (!match(upper[9],626531.891,5054688.328) ||
      !match(hillcrest[1],626850.405,5054032.5) || !match(hillcrest[5],626967.133,5053971.881))) return links;
  // Only the first portion is in the Canso Causeway pack. It has no
  // Port Hawkesbury road overlay and needs its own Hilltop support.
  if(west && ![[626494.578,5054642.123],[626672.957,5054246.015]].every(([x,y])=>
      poles.filter(p=>near(p,[x,y])).length===1))return links;
  function run(sites: Pair[]) {
    const extra: Post[]=[];
    const indices:number[]=[];
    for(const [i,site] of sites.entries()){
      const prior=anchors.get(site);
      if(prior!==undefined){indices.push(prior);continue;}
      if(shown.some(p=>near(p,site,2)))return;
      const [x,y]=site, [e,n]=sites[i+1]??site, [a,b]=sites[i-1]??site;
      const index=poles.length+extra.length;
      const p={x,y,heading:Math.atan2(e-a,n-b)*180/Math.PI,
        extension:site===hillcrest.at(-1) ? 1.55 : site===hillcrest[2] ? .94 : site===upper.at(-1) ? 0 : 1.08,
        road:-1-index,n:0,light:false,transformer:false};
      if(!keep(p))return;
      indices.push(index);
      extra.push(p);
    }
    // The two Hillcrest junctions use the taller crossarms also seen
    // from the road. Raise all wires meeting those posts together.
    if(sites===hillcrest)for(const [i,extension] of [[1,1.35],[5,1.58]]) {
      const index=indices[i];
      poles[index]={...poles[index],extension};
    }
    poles.push(...extra);
    shown.push(...extra);
    for(let i=1;i<indices.length;i++)links.push([indices[i-1],indices[i]]);
  }
  run(upper);
  if(town)run(hillcrest);
  return links;
}
