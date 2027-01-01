import type { Field } from './plan';
import { sampleEdge } from '../tour-rules';
import { curbsNear } from './route';
import type { Path, TripMap } from './trip';

type Point = [number, number];
function surface(width: number, height: number, label: string) {
  const canvas = document.createElement('canvas');
  canvas.width = width * 2; canvas.height = height * 2;
  canvas.setAttribute('aria-label', label);
  const g = canvas.getContext('2d')!;
  g.scale(2, 2);
  return { canvas, g };
}

function roads(g: CanvasRenderingContext2D, map: TripMap, project: (x: number, z: number) => Point, colour: string) {
  g.strokeStyle = colour; g.lineWidth = 1.5;
  g.beginPath();
  for (const edge of map.net.graph.edges) {
    if (edge.id > edge.twin) continue;
    g.moveTo(...project(...edge.pts[0]));
    for (const p of edge.pts) g.lineTo(...project(...p));
  }
  g.stroke();
}

/** Plot only the part of each road that the cab actually plans to follow. */
export function routeView(legs: Path[], start: Point) {
  const { canvas, g } = surface(440, 150, 'Road route in stop order');
  const maps = new Set<TripMap>();
  const lines = legs.map(path => {
    const line: Point[] = [];
    for (const { map, route } of path.sections ?? []) {
      maps.add(map);
      const [e, n] = map.village;
      for (const leg of route.legs) {
        const edge = map.net.graph.edges[leg.edge];
        const end = (s: number) => {
          const p = sampleEdge(edge, s, 0, { x: 0, z: 0, heading: 0 });
          line.push([e + p.x, n - p.z]);
        };
        end(leg.from);
        edge.pts.forEach(([x, z], i) => {
          if (edge.cum[i] > leg.from && edge.cum[i] < leg.to) line.push([e + x, n - z]);
        });
        end(leg.to);
      }
    }
    line.push([path.stop.east, path.stop.north]);
    return line;
  });
  let [left, low] = start, right = left, high = low;
  for (const line of lines) for (const [x, y] of line) {
    left = Math.min(left, x); right = Math.max(right, x); low = Math.min(low, y); high = Math.max(high, y);
  }
  const scale = Math.min(396 / Math.max(100, right - left), 108 / Math.max(50, high - low));
  const project = (x: number, y: number): Point => [220 + (x - (left + right) / 2) * scale, 75 - (y - (high + low) / 2) * scale];
  for (const map of maps) roads(g, map, (x, z) => project(map.village[0] + x, map.village[1] - z), '#304950');
  g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#39e6c8';
  g.beginPath(); g.moveTo(...project(...start));
  for (const line of lines) for (const p of line) g.lineTo(...project(...p));
  g.stroke();
  g.textAlign = 'center'; g.font = 'bold 15px system-ui';
  const markers: Point[] = [];
  for (const [i, point] of [start, ...lines.map(line => line.at(-1)!)].entries()) {
    const [x, y] = project(...point);
    let cx = x;
    while (markers.some(([a, b]) => Math.hypot(cx - a, y - b) < 23)) cx += x > 220 ? -24 : 24;
    markers.push([cx, y]);
    g.fillStyle = i ? '#ffcf8a' : '#39e6c8';
    g.beginPath(); g.arc(cx, y, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#071417'; g.fillText(i ? String(i) : '•', cx, y + 5);
  }
  return canvas;
}

/** North-up road picker. A tap recentres at the pin, so + can refine it even on a small screen. */
export function pinPicker(map: TripMap, half: number, name: string, choose: (stop: Field) => void, initial?: Field) {
  const { canvas, g } = surface(440, 264, 'Tap a point or move the pin with the arrow keys');
  canvas.tabIndex = 0;
  const box = document.createElement('div'), tools = document.createElement('div'), note = document.createElement('div');
  tools.className = 'rideTools';
  const [e, n] = map.village, [l, b, r, t] = map.mid;
  let x = initial?.x ?? (l + r) / 2 - e, z = initial?.z ?? n - (b + t) / 2;
  const fit = Math.max((r - l) / 420, (t - b) / 244);
  let scale = initial ? Math.min(3, fit) : fit;
  const button = (text: string, run: () => void) => {
    const el = document.createElement('button'); el.textContent = text; el.onclick = run; tools.append(el);
    return el;
  };
  button('−', () => { scale = Math.min(fit, scale * 2); draw(); }).ariaLabel = 'Zoom out';
  button('+', () => { scale = Math.max(.15, scale / 2); draw(); }).ariaLabel = 'Zoom in';
  let stop: Field;
  const use = button('Use pin', () => choose(stop));
  function draw() {
    const project = (a: number, c: number): Point => [220 + (a - x) / scale, 132 + (c - z) / scale];
    g.clearRect(0, 0, 440, 264);
    roads(g, map, project, '#819da3');
    g.fillStyle = '#d5e1df'; g.font = '14px system-ui';
    const names = new Set<string>(), used: Point[] = [];
    for (const edge of map.net.graph.edges) {
      if (!edge.roadName || names.has(edge.roadName)) continue;
      const [a, c] = project(...edge.pts[edge.pts.length >> 1]);
      if (a < 0 || a > 350 || c < 16 || c > 260 || used.some(([u, v]) => Math.abs(c - v) < 20 && Math.abs(a - u) < 145)) continue;
      g.fillText(edge.roadName, a, c); names.add(edge.roadName); used.push([a, c]);
    }
    g.strokeStyle = '#ffb14d'; g.lineWidth = 3;
    g.beginPath(); g.arc(220, 132, 9, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ffb14d'; g.fillRect(218, 130, 4, 4);
    const curb = curbsNear(map.net, { x, z }, half)[0];
    const label = (curb?.street || 'Map pin') + ', ' + name + ' · ' + Math.round(e + x) + ' E, ' + Math.round(n - z) + ' N';
    stop = { area: map.area, x, z, east: e + x, north: n - z, label };
    const inside = e + x >= l && e + x <= r && n - z >= b && n - z <= t;
    note.textContent = curb ? label : inside ? 'Use pin to check overlapping maps.' : 'Pin outside this map.';
    use.disabled = !curb && !inside;
  }
  canvas.onclick = ev => {
    const rect = canvas.getBoundingClientRect();
    x += ((ev.clientX - rect.left) / rect.width - .5) * 440 * scale;
    z += ((ev.clientY - rect.top) / rect.height - .5) * 264 * scale;
    draw();
  };
  canvas.onkeydown = ev => {
    if (!ev.key.startsWith('Arrow')) return;
    ev.preventDefault();
    x += (Number(ev.key === 'ArrowRight') - Number(ev.key === 'ArrowLeft')) * scale * 6;
    z += (Number(ev.key === 'ArrowDown') - Number(ev.key === 'ArrowUp')) * scale * 6;
    draw();
  };
  box.append(canvas, tools, note); draw();
  return box;
}
