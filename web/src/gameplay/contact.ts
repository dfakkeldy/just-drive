import type { Pushable, Solid } from '../parked';

/** Find the first tyre/body circle contacting an oriented wall or traffic car.
 * 'along' is measured from the centre of the face. The normal points into the player. */
export function contact(v: Pushable, s: Solid) {
  const env=v.spec?.envelope;
  if(!env || Math.abs(v.x-s.x)>s.half+s.halfWidth+env.reach || Math.abs(v.z-s.z)>s.half+s.halfWidth+env.reach) return null;
  const dx=Math.sin(s.heading),dz=-Math.cos(s.heading);
  const fx=Math.sin(v.heading),fz=-Math.cos(v.heading);
  for (let i=0;i<env.circles.length;i++) {
    const off=env.circles[i], side=env.circleSides?.[i]??0;
    const x=v.x+fx*off-fz*side-s.x, z=v.z+fz*off+fx*side-s.z;
    const u=x*dx+z*dz, w=z*dx-x*dz;
    const along=Math.max(-s.half,Math.min(s.half,u));
    const cross=Math.max(-s.halfWidth,Math.min(s.halfWidth,w));
    const a=u-along, b=w-cross, d=Math.hypot(a,b);
    if(d>=env.radius)continue;
    // A circle centre embedded beside a broken edge must leave by the
    // nearest face, which may be the short end of the board.
    let na=0, nb=0, depth=env.radius-d, face=along, sideFace=cross;
    if (d>0) { na=a/d; nb=b/d; }
    else if (s.half-Math.abs(u) < s.halfWidth-Math.abs(w)) {
      na=Math.sign(u)||1;
      face=na*s.half;
      depth+=s.half-Math.abs(u);
    } else {
      nb=Math.sign(w)||1;
      sideFace=nb*s.halfWidth;
      depth+=s.halfWidth-Math.abs(w);
    }
    return {x:s.x+face*dx-sideFace*dz,z:s.z+face*dz+sideFace*dx,along:face,
      nx:dx*na-dz*nb,nz:dz*na+dx*nb,depth};
  }
  return null;
}

export type Hit = NonNullable<ReturnType<typeof contact>>;

export function syncSpeed(body: Pushable) {
  body.speed=body.vx*Math.sin(body.heading)-body.vz*Math.cos(body.heading);
}

/** Four wall segments for a hollow house, in its own surveyed orientation. */
export function walls(s: Solid) {
  const result: Solid[]=[];
  for(let i=0;i<4;i++) {
    const h=s.heading+i*Math.PI/2;
    const half=i%2?s.halfWidth:s.half;
    const off=(i%2?s.half:s.halfWidth)-.1;
    result.push({x:s.x+Math.cos(h)*off,z:s.z+Math.sin(h)*off,heading:h,half,halfWidth:.1});
  }
  return result;
}

/** Keep the pieces on both sides. Future collisions must use the same aperture as the mesh. */
export function cutWall(s: Solid, at: number, half: number) {
  const parts: Solid[]=[];
  for(const sign of [-1,1]) {
    const width=s.half-sign*at-half;
    if(width<1e-6)continue; // Ignore round-off at a corner shared by two faces.
    const centre=sign*(s.half-width/2);
    parts.push({...s,half:width/2,x:s.x+centre*Math.sin(s.heading),z:s.z-centre*Math.cos(s.heading)});
  }
  return parts;
}
