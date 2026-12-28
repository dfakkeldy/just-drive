import observed from './observed-signals.json';

/** Signal locations: OSM road junction geometry + municipal traffic study.
 * See tools/traffic-signals-sources.md. Timings and pole offsets are game approximations.
 * Heading here is atan2(world east, world south), pointing OUT of the junction.
 */
export type Lamp = 'red' | 'amber' | 'green';
export interface SignalApproach { road: string; heading: number; phase: 0 | 1 }
export interface SignalJunction {
  id: string; area: string; east: number; north: number; offset: number;
  approaches: readonly SignalApproach[];
}
export const SIGNAL_JUNCTIONS: readonly SignalJunction[] = [
  { id: 'reeves-pitt', area: 'pointtupper', east: 628146.721, north: 5052750.914, offset: 0, approaches: [
    { road: 'Pitt Street', heading: -0.739683, phase: 1 },
    { road: 'Reeves Street', heading: -2.420960, phase: 0 },
    { road: 'Reeves Street', heading: 1.007178, phase: 0 },
  ] },
  { id: 'reeves-reynolds', area: 'pointtupper', east: 628504.317, north: 5052576.835, offset: 17, approaches: [
    { road: 'Reynolds Street', heading: -0.423356, phase: 1 },
    { road: 'Reynolds Street', heading: 2.705787, phase: 1 },
    { road: 'Reeves Street', heading: 1.131514, phase: 0 },
    { road: 'Reeves Street', heading: -2.028142, phase: 0 },
  ] },
  { id: 'reeves-trunk4', area: 'pointtupper', east: 629039.100, north: 5052260.809, offset: 34, approaches: [
    { road: 'Industrial Park Road', heading: -0.712247, phase: 1 },
    { road: 'Reeves Street', heading: -2.303050, phase: 0 },
    { road: 'Highway 4', heading: 2.406170, phase: 1 },
  ] },
  { id: 'paint-tamarac-trunk4', area: 'pointtupper', east: 629795.243, north: 5052985.769, offset: 11, approaches: [
    { road: 'Paint Street', heading: 1.218240, phase: 1 },
    { road: 'Tamarac Drive', heading: -1.611906, phase: 1 },
    { road: 'Highway 4', heading: 2.772951, phase: 0 },
    { road: 'Highway 4', heading: -0.365006, phase: 0 },
  ] },
];
export const SIGNAL_PERIOD = 54;
/** 24 green / 3 amber / 2 all red, then 20 green / 3 amber / 2 all red. */
export function signalLamp(seconds: number, offset: number, phase: 0 | 1): Lamp {
  const t = ((seconds + offset) % SIGNAL_PERIOD + SIGNAL_PERIOD) % SIGNAL_PERIOD;
  if (phase === 0) return t < 24 ? 'green' : t < 27 ? 'amber' : 'red';
  return t < 29 ? 'red' : t < 49 ? 'green' : t < 52 ? 'amber' : 'red';
}
interface Line { x: number; z: number; dx: number; dz: number; halfWidth: number }
export interface SignalStop extends Line { phase: 0 | 1; junction: SignalJunction; turn?: Line }
/** Traffic PR #155 hook: pass car centre and unit forward vector each traffic step.
 * Returns metres to stop line (0 while at it), or Infinity when unrestricted.
 * Amber also requests a stop. Vehicles already across the line clear the junction.
 */
export function signalStopDistance(stops: readonly SignalStop[], seconds: number,
  x: number, z: number, forwardX: number, forwardZ: number): number {
  let nearest = Infinity;
  for (const s of stops) {
    if (signalLamp(seconds, s.junction.offset, s.phase) === 'green') continue;
    let line: Line = s;
    if (s.turn) {
      // Select a lane before testing its bar. A driver already over the
      // nearer line must not stop again at the other lane's line.
      const t = s.turn;
      const mainGap = Math.abs((x-s.x)*s.dz - (z-s.z)*s.dx) - s.halfWidth;
      const turnGap = Math.abs((x-t.x)*t.dz - (z-t.z)*t.dx) - t.halfWidth;
      if (turnGap < mainGap) line = t;
    }
    if (forwardX * line.dx + forwardZ * line.dz > -0.7) continue;
    const rx = x - line.x, rz = z - line.z;
    const distance = rx * line.dx + rz * line.dz;
    if (distance < 0 || distance > 80 || Math.abs(rx * line.dz - rz * line.dx) > line.halfWidth + 1) continue;
    nearest = Math.min(nearest, Math.max(0, distance));
  }
  return nearest;
}
export type SignalHook = { stopDistance(x: number, z: number, forwardX: number, forwardZ: number): number };
/** Metres to a red or amber stop line ahead, or Infinity when it is green, too far, or too close to stop for at 8 m/s². */
export function signalGap(signals: SignalHook | null, x: number, z: number, heading: number, speed: number): number {
  const stop = signals ? signals.stopDistance(x, z, Math.sin(heading), -Math.cos(heading)) : Infinity;
  return stop >= speed * speed / 16 ? stop : Infinity;
}

/** The bar's normal points back up the incoming lanes. */
export type StopBar = { road: string; east: number; north: number; dx: number; dz: number; halfWidth: number };
export type SignalLayout = typeof observed.junctions[keyof typeof observed.junctions] & {
  stopBars?: StopBar[];
  exit?: Omit<StopBar,'road'> & { road: number; phase: 0 | 1 };
};
export interface SignalFace {
  x: number; z: number; heading: number; height: number; phase: 0 | 1; junction: SignalJunction;
}

/** Convert compass bearings to rotations from world +Z. All heights start at the pole's foot. */
/** The mark of the land tool on a road piece that has the surveyed width of Reeves Street. */
export const MEASURED_STREET = 'width:Reeves Street';

export function observedPoles(junction: SignalJunction, village: readonly [number, number], override?: SignalLayout) {
  const layout = override ?? observed.junctions[junction.id as keyof typeof observed.junctions];
  if (!layout) return;
  const heading = (way: string) => Math.PI - layout.facing[way as keyof SignalLayout['facing']] * Math.PI / 180;
  return layout.poles.map(p => {
    const x = p.east - village[0], z = village[1] - p.north;
    const face = (way: string, height: number, angle: number, distance = 0.3): SignalFace => ({
      x: x + distance * Math.sin(angle), z: z + distance * Math.cos(angle), heading: heading(way),
      height, phase: way === 'W' || way === 'E' ? 0 : 1, junction,
    });
    const heads = p.heads.map(way => {
      if (way === 'N' || way === 'S') {
        // With a W and E pair on the pole, stand in front of it: the pair is behind. Otherwise stand to one side.
        const angle = p.heads.length === 2 ? Math.PI / 2 : 0;
        return face(way, 3.5, heading(way) + angle);
      }
      // Split the pair along the line between their bearings. Leave room for the skew at Pitt.
      const axis = (heading('E') + heading('W') + Math.PI) / 2;
      const side = p.heads.includes('N') ? -1 : 1;
      const spread = Math.asin(0.14 / 0.31);
      return face(way, 3.5, axis + side * (Math.PI / 2 + (way === 'E' ? -spread : spread)), 0.31);
    });
    // Put the two walk signs at opposite ends of a short bracket.
    const [a, b] = p.pedestrians.map(heading);
    const across = Math.atan2(Math.sin(a) - Math.sin(b), Math.cos(a) - Math.cos(b));
    const pedestrians = p.pedestrians.map((way, i) => face(way, 2.6, across + i * Math.PI));
    const arm = p.arm && { heading: heading(p.arm.toward), length: p.arm.length };
    if (arm && p.arm?.head) heads.push(face(p.arm.head, 5.7, arm.heading, arm.length));
    return { x, z, height: p.height, arm, heads, pedestrians };
  });
}
