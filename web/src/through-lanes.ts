/** Distances along the source road. Each offset is to the driver's
 * right, measured separately in the two directions of travel. */
export type ThroughLanes = readonly (readonly [metres: number, forward: number, reverse: number])[];

// A side road can join a through road well away from either end.
// Only the turn at this station uses the optional approach lane.
export type SideJunction = { station: number; roads: readonly string[]; approach?: ThroughLanes };

export function laneAt(lanes: ThroughLanes, m: number, reverse: boolean) {
  if (lanes.length<2 || m<lanes[0][0] || m>lanes[lanes.length-1][0]) return;
  let lo=0, hi=lanes.length-1;
  while (hi-lo>1) {
    const mid=(hi+lo)>>>1;
    if (lanes[mid][0]<=m) lo=mid;
    else hi=mid;
  }
  const a=lanes[lo], b=lanes[hi], side=reverse ? 2 : 1;
  return a[side]+(b[side]-a[side])*(m-a[0])/(b[0]-a[0]);
}

// The inside lane joins the other arm at a sharp corner. Rotate the
// offset across the join so the two road normals do not create a step.
export function turnHeading(before: number, after: number, distance: number) {
  const change=after-before;
  return before + Math.atan2(Math.sin(change),Math.cos(change))*(distance+6)/12;
}
