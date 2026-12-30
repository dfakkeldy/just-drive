import type { Road } from './roads';
import type { Point, Street } from './hawkesbury-survey';

const dist=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export function matchPieces(street: Street, roads: readonly Road[]) {
  const pieces: Road[] = [];
  for (let i = 1; i < street.ends.length; i++) {
    const a = street.ends[i - 1], b = street.ends[i];
    const matches = roads.filter(r => r.name === street.name && !r.bridge && r.correction === street.correction && !r.taper && r.pavement === street.pavement
      && (street.profile?.highway || street.pavement ? r.kind === 1 : r.kind === 2 || r.kind === 3)
      && r.pts.length > 1 && (dist(a, r.pts[0]) < 1 && dist(b, r.pts.at(-1)!) < 1
        || dist(a, r.pts.at(-1)!) < 1 && dist(b, r.pts[0]) < 1));
    if (matches.length !== 1) return;
    const road = matches[0];
    let forward=dist(a,road.pts[0])<1;
    if(street.loopNext) {
      const fromStart=dist(street.loopNext,road.pts[1])<.12;
      const fromEnd=dist(street.loopNext,road.pts.at(-2)!)<.12;
      if(fromStart===fromEnd)return;
      forward=fromStart;
    }
    pieces.push(forward ? road : { ...road, pts: [...road.pts].reverse() });
  }
  if (street.throughTaper) {
    // Only follow a single chain to the recorded junction. A future survey may
    // replace the transition or split the road differently.
    while (dist(pieces.at(-1)!.pts.at(-1)!, street.throughTaper) >= 1) {
      const last = pieces.at(-1)!.pts.at(-1)!;
      const next = roads.filter(r => r.name === street.name && r.kind === 1 && !r.bridge
        && r.taper && r.pavement === 'lane-paint' && r.correction === street.correction
        && r.pts.length >= 2 && dist(r.pts[0], last) < .1 && !pieces.includes(r));
      if (next.length !== 1) return;
      pieces.push(next[0]);
    }
  }
  if (street.junctionTrace) {
    // A small change in heading swings an offset pole or sign into
    // the crossing street even if the overall length barely changes.
    // Check the first point of the second piece as well. Flattening
    // the line keeps just one copy of that shared point.
    for (let j=1; j<pieces.length; j++) {
      if (!(dist(pieces[j-1].pts.at(-1)!,pieces[j].pts[0]) < .031)) return;
    }
    const pts=pieces.flatMap((p,i)=>i ? p.pts.slice(1) : p.pts);
    if(pts.length!==street.junctionTrace.at(-1)![0]+1)return;
    for(const [i,e,n] of street.junctionTrace) {
      if(!pts[i] || !(Math.hypot(pts[i][0]-e,pts[i][1]-n)<.031))return;
    }
  }
  if (street.surveyedLength !== undefined) {
    let length = 0;
    for (const {pts} of pieces) for (let i=1; i<pts.length; i++) length += dist(pts[i-1],pts[i]);
    if (!(Math.abs(length - street.surveyedLength) < 1)) return;
  }
  return pieces;
}

export function matchedStreet(street:Street, roads:readonly Road[]) {
  const pieces = matchPieces(street, roads);
  if (!pieces) return;
  const pts = pieces.flatMap((p, i) => i ? p.pts.slice(1) : p.pts);
  const along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + dist(pts[i - 1], pts[i]));
  const end = along.at(-1)!;
  if (!Number.isFinite(end) || along.some((s, i) => i && s - along[i - 1] < 0.1)
    || street.walks.some(([, , ...runs]) => runs.some(([, b]) => b > end + (street.apronExtension ?? 0) + 1))) return;
  // Even a short upstream edit can push the western guardrail beyond
  // its final measured edge. Never join it using the older two-lane width.
  if(street.name==='Highway 4' && street.ends[0][0]===625010.71 && Math.abs(end-2030.163545)>.001)return;
  return {street,pieces,pts,along,end};
}
