/** Horizontal velocities in metres per second. The contact normal points into the first body. */
export interface Motion { vx: number; vz: number }

/** Exchange momentum along the normal only. The mass ratio is m2 / m1. */
export function collide(a: Motion, b: Motion, nx: number, nz: number, ratio = 1.12) {
  const closing = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (closing <= 0) return 0;
  const impulse = 1.12 * closing / (1 + ratio);
  a.vx += nx * impulse * ratio;
  a.vz += nz * impulse * ratio;
  b.vx -= nx * impulse;
  b.vz -= nz * impulse;
  return closing;
}

/** Spend a fixed amount of kinetic energy breaking through a timber wall. */
export function breach(v: Motion, nx: number, nz: number, weakened=false) {
  const normal = -(v.vx * nx + v.vz * nz);
  // The first hole has already broken the bracing between the walls.
  if (normal < (weakened ? 8 : 12)) return 0;
  const loss = normal - Math.sqrt(normal * normal - (weakened ? 52 : 120));
  v.vx += loss * nx; v.vz += loss * nz;
  return normal;
}

// A horizontal lattice under the body panels. Springs couple adjacent points.
// Each point has an elastic displacement and a permanently bent rest position.
const across = 5, along = 9;
export class CrushCage {
  readonly nodes = Array.from({length:across*along}, (_,i) => ({
    x:(i%across-2)*.48, z:(Math.floor(i/across)-4)*.56,
    dx:0, dz:0, vx:0, vz:0, rx:0, rz:0,
  }));
  private remaining = 0;
  // A panel has a finite stroke. The whole car absorbs another hit even when
  // that panel has bottomed out, or when a different corner takes the blow.
  damage = 0;
  hit(x: number, z: number, nx: number, nz: number, speed: number) {
    if (speed < 3) return;
    const severity = Math.max(0, speed - 3);
    this.damage = Math.min(1, this.damage + severity * (.014 + .00036 * Math.min(32, severity)));
    const depth = Math.min(1.1, severity * .034);
    this.remaining = .55;
    for (const p of this.nodes) {
      const dist = (x-p.x)**2 + (z-p.z)**2;
      // A repeat blow folds the adjacent sheet metal around an already crushed spot.
      const load = depth * Math.exp(-dist / (1.1 + .54 * this.damage));
      const yieldDepth = Math.max(0, load - .075);
      p.rx += nx * yieldDepth; p.rz += nz * yieldDepth;
      const clamp = Math.max(1, Math.hypot(p.rx,p.rz) / 1.18);
      p.rx /= clamp; p.rz /= clamp;
      p.vx += nx * load * 13; p.vz += nz * load * 13;
    }
  }
  step(dt: number) {
    if (this.remaining <= 0) return false;
    this.remaining -= dt;
    for (let i=0; i<this.nodes.length; i++) {
      const p=this.nodes[i];
      p.vx += ((p.rx-p.dx)*620 - p.vx*34)*dt;
      p.vz += ((p.rz-p.dz)*620 - p.vz*34)*dt;
      if (i%across) this.spring(i, i-1, dt);
      if (i>=across) this.spring(i, i-across, dt);
    }
    for (const p of this.nodes) { p.dx += p.vx*dt; p.dz += p.vz*dt; }
    return true;
  }
  private spring(i: number, j: number, dt: number) {
    const a=this.nodes[i], b=this.nodes[j];
    const x=(b.dx-a.dx)*115*dt, z=(b.dz-a.dz)*115*dt;
    a.vx+=x; a.vz+=z; b.vx-=x; b.vz-=z;
  }
  /** Bind a vertex once. The upper cabin bends less than the lower panels. */
  bind(x: number, y: number, z: number, k: number, indices: Uint8Array, weights: Float32Array) {
    const u=Math.max(0,Math.min(across-1,x/.48+2)), v=Math.max(0,Math.min(along-1,z/.56+4));
    const i=Math.min(across-2,Math.floor(u)), j=Math.min(along-2,Math.floor(v));
    const w=u-i, h=v-j, a=i+j*across;
    const scale=Math.max(.16, Math.min(1, 1.68-y));
    indices[k]=a; indices[k+1]=a+1; indices[k+2]=a+across; indices[k+3]=a+across+1;
    weights[k]=scale*(1-w)*(1-h); weights[k+1]=scale*w*(1-h);
    weights[k+2]=scale*(1-w)*h; weights[k+3]=scale*w*h;
  }
}
