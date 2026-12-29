// Rural delivery targets, outside the town boundary. A wider street
// or an offset centre can leave the old post in a wheel track. Move
// the whole rack to the same verge without touching mail identity.
type Point = readonly [number,number];
type Box = {x:number;y:number;group:number|null};
const moves: readonly [road:string, east:number, north:number, original:Point[]][] = [
  ['Charles MacLean Road', 1.502, -2.054, [[626492.145,5054495.244]]],
  ['Charles MacLean Road', 1.81, -1.799, [[626477.526,5054516.711]]],
  ['Charles MacLean Road', 0.397, 0.241, [[626448.646,5054559.639]]],
  ['Davis Drive', -2.91, 4.779, [
    [626573.722,5054603.369], [626573.937,5054602.809], [626574.152,5054602.249],
    [626574.368,5054601.689], [626574.583,5054601.129], [626574.798,5054600.569],
  ]],
  ['Davis Drive', -1.148, -0.44, [[626594.46,5054549.18], [626594.675,5054548.62], [626594.89,5054548.06]]],
  ['Grant Street', -0.464, -0.428, [
    [626673.753,5054772.574], [626674.159,5054772.133], [626674.566,5054771.692],
    [626674.973,5054771.251], [626675.379,5054770.81],
  ]],
  ['Grant Street', -0.973, -0.893, [[626732.018,5054709.097]]],
  ['Hilltop Drive', -2.012, 2.568, [[626534.739,5054688.521]]],
  ['Hilltop Drive', -2.812, 2.498, [[626555.648,5054705.854]]],
  ['Hilltop Drive', 0.219, 2.643, [[626813.893,5054836.789]]],
  ['Hilltop Drive', 0.268, 3.148, [[626833.19,5054835.151]]],
  ['MacKenzie Crt', 4.463, -3.724, [[626665.175,5054647.966]]],
  ['MacKenzie Crt', -2.986, 0.927, [
    [626843.165,5054799.268], [626842.987,5054798.695], [626842.809,5054798.122],
    [626842.631,5054797.549], [626842.453,5054796.976],
  ]],
  ['MacKenzie Crt', -2.87, 3.404, [
    [626800.497,5054751.888], [626800.039,5054751.501], [626799.58,5054751.114],
    [626799.121,5054750.727], [626798.663,5054750.34],
  ]],
  ['MacKenzie Crt', 2.554, 1.625, [[626751.771,5054699.819]]],
  ['Davis Drive', -0.411, -0.158, [[626552.573,5054658.626]]],
  ['Davis Drive', -0.359, 1.987, [[626565.803,5054649.8]]],
  ['MacKenzie Crt', -1.649, 9.071, [[626661.916,5054656.646]]],
  ['MacKenzie Crt', 3.087, -2.198, [[626670.364,5054649.194]]],
  ['Hilltop Drive', -0.031, -0.599, [[626740.894,5054833.633]]],
  ['Hilltop Drive', -4.377, 1.799, [[626788.787,5054838.918]]],
];

export function vergeMail<T extends Box>(boxes: readonly T[], active: ReadonlySet<string>,
    excluded?: (x:number,y:number)=>boolean): readonly T[] {
  if (!Array.isArray(boxes)) return boxes;
  let updated: T[] | undefined;
  for (const [road,dx,dy,points] of moves) {
    if (!active.has(road)) continue;
    const selected=boxes.filter(b=>points.some(([x,y])=>Math.abs(b.x-x)<.002 && Math.abs(b.y-y)<.002));
    if (selected.length!==points.length || !points.every(([x,y])=>selected.some(b=>
        Math.abs(b.x-x)<.002 && Math.abs(b.y-y)<.002))) continue;
    const group=selected[0].group;
    if (group===null ? selected.length!==1 :
        selected.some(b=>b.group!==group) || boxes.filter(b=>b.group===group).length!==selected.length) continue;
    if (selected.some(b=>excluded?.(b.x,b.y) || excluded?.(b.x+dx,b.y+dy))) continue;
    if (!updated) updated=boxes.slice();
    for (const b of selected) updated[boxes.indexOf(b)]={...b,x:b.x+dx,y:b.y+dy};
  }
  return updated ?? boxes;
}
