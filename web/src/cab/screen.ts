import type * as THREE from 'three';

/** What the screen on the cab's shelf shows. Route points are metres in the world. */
export interface ScreenView {
  readonly title: string; readonly note: string; readonly left: number; readonly speed: number; readonly self: boolean;
  readonly route: readonly (readonly [number, number])[]; readonly x: number; readonly z: number; readonly heading: number;
}
export const distanceText = (m: number): string => m >= 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(m / 10) * 10)} m`;

/** Draw the whole screen. The caller skips this while nothing on it changes. */
export function drawScreen(texture: THREE.CanvasTexture, v: ScreenView): void {
  const c = texture.image as HTMLCanvasElement, g = c.getContext('2d')!, w = c.width, h = c.height;
  g.fillStyle = '#071417'; g.fillRect(0, 0, w, h);
  // The road ahead, drawn with the way forward up.
  const x0 = w - 150, s = Math.sin(v.heading), k = Math.cos(v.heading), scale = .34;
  g.save(); g.beginPath(); g.rect(x0, 0, 150, h); g.clip();
  g.fillStyle = '#0c2226'; g.fillRect(x0, 0, 150, h);
  g.strokeStyle = '#39e6c8'; g.lineWidth = 7; g.lineJoin = g.lineCap = 'round'; g.beginPath();
  v.route.forEach(([x, z], i) => {
    const dx = x - v.x, dz = z - v.z, px = x0 + 75 + (dx * k + dz * s) * scale, py = h - 30 - (dx * s - dz * k) * scale;
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
  });
  g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x0 + 75, h - 44); g.lineTo(x0 + 85, h - 20); g.lineTo(x0 + 65, h - 20); g.fill();
  g.restore();
  g.textBaseline = 'alphabetic'; g.fillStyle = v.self ? '#39e6c8' : '#ffb14d'; g.font = '700 21px system-ui';
  g.fillText(v.self ? 'SELF-DRIVING' : 'YOU DRIVE', 18, 32);
  g.fillStyle = '#f2f5ef'; g.font = '700 36px system-ui'; g.fillText(v.title, 18, 76, w - 184);
  g.fillStyle = '#b9ccc8'; g.font = '500 23px system-ui'; g.fillText(v.note, 18, 108, w - 184);
  g.fillStyle = '#f2f5ef'; g.font = '700 26px system-ui'; g.fillText(`${Math.round(v.speed)} km/h`, 18, 145);
  if (v.left > 0) { g.textAlign = 'right'; g.fillText(distanceText(v.left), x0 - 18, 145); g.textAlign = 'left'; }
  texture.needsUpdate = true;
}
