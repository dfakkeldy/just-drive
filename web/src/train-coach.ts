import * as THREE from 'three';
import { SHOW } from './ferry-deck';
import { Blocks, cream, gold, group, ink, mint, mist, navy, ochre, print, shadow, sides, steel } from './train-paint';
import { clamp, type Score } from './train-score';

// The windows are printed in a second strip. A change of draw range extinguishes the lamps
// without redrawing or uploading a canvas. X across the painting runs aft along the deck.
const W = 13.5, H = 3, paintY = 2.44, front = .087;
const tar = '#091929', paper = '#fff8df', brass = '#ffb732', trim = '#ffebba';
const centers = Array.from({ length: 10 }, (_, i) => (i - 4.5) * 1.1);
export const SLEEPER_Z = centers[9];
type Pen = CanvasRenderingContext2D;

function rect(g: Pen, fill: string, x: number, y: number, w: number, h: number, r = 0) {
  g.fillStyle = fill;
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
}
function oval(g: Pen, fill: string, x: number, y: number, w: number, h: number) {
  g.fillStyle = fill;
  g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2); g.fill();
}
function passenger(g: Pen) {
  // Scarf, heavy coat, closed eyes, a curled moustache and a very deep sleep.
  oval(g, tar, 46, 125, 47, 54);
  oval(g, '#28506a', 45, 122, 41, 48);
  rect(g, '#0c827e', 51, 79, 17, 65);
  for (let n = 0; n < 4; n++) rect(g, '#74d9c6', 51, 98 + n * 8, 17, 3);
  rect(g, tar, 19, 73, 66, 25, 9);
  rect(g, '#13988d', 22, 76, 61, 18, 8);
  oval(g, tar, 46, 54, 34, 36);
  oval(g, '#e68451', 48, 55, 30, 31);
  oval(g, '#ffbe83', 54, 52, 25, 27);
  oval(g, tar, 33, 33, 18, 14);
  oval(g, tar, 25, 44, 8, 13);
  oval(g, tar, 21, 55, 9, 10);
  oval(g, '#ffae71', 22, 55, 6, 7);
  oval(g, tar, 78, 52, 12, 8);
  oval(g, '#f69760', 77, 51, 10, 6);
  oval(g, tar, 69, 73, 6, 7);
  g.strokeStyle = tar; g.lineCap = 'round'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(44, 44); g.quadraticCurveTo(53, 52, 61, 44); g.stroke();
  g.fillStyle = tar; g.beginPath(); g.moveTo(42, 54);
  g.bezierCurveTo(51, 63, 64, 53, 71, 59);
  g.bezierCurveTo(77, 56, 86, 64, 92, 56);
  g.bezierCurveTo(90, 68, 81, 67, 72, 64);
  g.bezierCurveTo(55, 72, 44, 65, 42, 54); g.fill();
}

function windows(forward: boolean) {
  return print(1600, 208, g => {
    for (let i = 0; i < centers.length; i++) {
      g.save(); g.translate(i * 160, 0); g.scale(1.6, 1.6);
      rect(g, '#8b4541', 0, 0, 100, 130);
      rect(g, '#f18b35', 5, 5, 90, 118, 6);
      rect(g, '#ffd066', 7, 6, 86, 65);
      rect(g, '#ffebba', 7, 8, 86, 14);
      rect(g, '#ac452c', 0, 0, 16, 130);
      rect(g, '#6b3133', 6, 0, 5, 130);
      rect(g, '#ad442a', 84, 0, 16, 130);
      rect(g, '#6b3133', 88, 0, 5, 130);
      if (i % 2 || i === 0) {
        rect(g, tar, 73, 0, 2, 20);
        oval(g, paper, 74, 22, 5, 6);
        rect(g, '#fff2b2', 64, 13, 20, 9, 3);
      }
      rect(g, '#67343a', 2, 105, 96, 25);
      if (forward && i === 9) passenger(g);
      else if (i % 3 !== 0) {
        const x = i % 2 ? 36 : 66;
        oval(g, '#4c3038', x, 102, 21, 28);
        oval(g, '#4c3038', x, 68, 14, 19);
        oval(g, '#4c3038', x + 10, 69, 9, 5);
        if (i % 2) rect(g, '#4c3038', x - 19, 53, 43, 6, 3);
        else oval(g, '#4c3038', x - 12, 56, 9, 9);
      }
      g.restore();
    }
  });
}

function lettering(forward: boolean) {
  return print(2025, 450, g => {
    g.scale(1.5, 1.5); g.translate(675, 0);
    const body = forward ? '#c73728' : '#087582', shade = forward ? '#812c2d' : '#104659';
    rect(g, tar, -675, 0, 1350, 300, 9);
    rect(g, body, -668, 17, 1336, 261, 7);
    rect(g, shade, -668, 30, 1336, 25);
    rect(g, shade, -668, 229, 1336, 47);
    for (let x = -654; x <= 655; x += 22) {
      rect(g, '#09192930', x, 55, 1.1, 169);
      for (const y of [65, 224, 267]) oval(g, tar, x, y, 1.5, 1.5);
    }
    for (const y of [25, 53, 206, 273]) {
      rect(g, brass, -669, y, 1338, 4);
      rect(g, trim, -669, y + 4, 1338, 1.2);
    }
    rect(g, '#304b58', -657, 6, 1314, 10, 5);
    rect(g, '#82989a', -620, 6, 1240, 2);
    for (const x of centers) {
      const X = Math.round(x * 100);
      rect(g, tar, X - 51, 78, 102, 119, 11);
      rect(g, trim, X - 47, 82, 94, 111, 9);
      rect(g, tar, X - 44, 85, 88, 106, 7);
      rect(g, '#173c50', X - 41, 88, 82, 100, 6);
      rect(g, '#406778', X - 39, 89, 78, 13, 5);
      rect(g, '#1e4d5c', X - 39, 162, 78, 24);
      rect(g, tar, X - 54, 190, 108, 8, 3);
      rect(g, brass, X - 51, 189, 102, 4, 2);
    }
    for (const side of sides) {
      const x = side * 602;
      rect(g, tar, x - 45, 59, 90, 220, 6);
      rect(g, shade, x - 41, 63, 82, 210, 5);
      rect(g, trim, x - 29, 79, 58, 87, 8);
      rect(g, tar, x - 26, 82, 52, 81, 6);
      rect(g, '#55828e', x - 22, 86, 44, 72, 4);
      rect(g, '#abcecb', x - 20, 90, 40, 18, 3);
      rect(g, body, x - 29, 185, 58, 68);
      rect(g, brass, x - 31, 176, 16, 5, 2);
      for (const y of [233, 238]) rect(g, brass, side < 0 ? -525 : 179, y, 346, 1.8);
      for (const X of [156, 165, 174]) oval(g, brass, side * X, 236, 2, 2);
    }
    g.fillStyle = trim; g.textAlign = 'center'; g.font = 'bold 21px Georgia, serif';
    g.fillText(forward ? 'M U L G R A V E' : 'P O I N T   T U P P E R', 0, 246);
    g.font = 'bold 14px Georgia, serif';
    for (const side of sides) g.fillText(forward ? '21' : '55', 513 * side, 257);
  });
}

function trucks(m: Blocks) {
  for (const a of sides) {
    m.block(a * 4.703, .521, 0, 2.565, .237, .143, ink);
    for (const i of sides) {
      const x = a * 4.703 + i * .85;
      m.cyl(x, .512, 0, .474, .145, ink, 'z', 20);
      m.cyl(x, .512, 0, .4, .151, mist, 'z', 20);
      m.cyl(x, .512, 0, .35, .156, navy, 'z', 20);
      for (let n = 0; n < 8; n++) {
        m.at(x, .512, 0, 0, 0, n * Math.PI / 4);
        m.block(0, .194, 0, .052, .305, .166, steel);
      }
      m.at(0, 0, 0);
      m.cyl(x, .512, 0, .157, .18, ink, 'z', 12);
      m.cyl(x, .512, 0, .107, .195, ochre, 'z', 12);
      m.cyl(x, .512, 0, .057, .205, gold, 'z', 8);
    }
    m.block(a * 4.703, .693, 0, 2.414, .145, .187, ink);
    m.block(a * 4.703, .702, 0, 2.32, .044, .198, steel);
    for (let k = -2; k <= 2; k++) m.block(a * 4.703, .49 + k * .057, 0, .429, .032, .193, mist);
    for (let k = 0; k < 3; k++) {
      m.block(a * 6.039, .851 - k * .142, 0, .56, .064, .153, ink);
      m.block(a * 6.039, .877 - k * .142, 0, .55, .021, .158, ochre);
    }
    m.block(a * 6.55, 1.925, 0, .035, 1.72, .216, cream);
    m.block(a * 6.724, .887, 0, .263, .237, .123, navy);
    m.block(a * 2.6, .673, 0, .237, .422, .14, steel);
  }
  m.block(0, .828, 0, 12.42, .187, .155, ink);
  m.block(0, .51, 0, 5.249, .062, .111, navy);
  m.block(.49, .574, 0, 1.67, .354, .169, ink);
}

function printed(parent: THREE.Group, m: Blocks, map: THREE.Texture, name: string) {
  const sheet = new THREE.Mesh(m.geometry(), new THREE.MeshBasicMaterial({ map, alphaTest: .45 }));
  sheet.name = name;
  parent.add(sheet);
  return sheet;
}

export function coach(mount: THREE.Group, forward: boolean) {
  const car = group(mount, forward ? 'Sleeping car' : 'Day coach');
  car.rotation.y = -Math.PI / 2;
  const body = new Blocks();
  const x = W / 2, edge = SHOW.thickness / 2 - .037;
  body.extrude([[-x, .94], [x, .94], [x, 3.89], [x - .19, 4], [x - .53, 4.065],
    [.79 - x, 4.065], [.33 - x, 4.02], [-x, 3.89]], -edge, edge, cream, ink);
  body.block(0, 3.998, 0, W - .737, .046, .181, steel);
  for (let i = -4; i <= 4; i++) body.block(i * 1.37, 4.076, 0, .326, .072, .156, ink);
  trucks(body);
  body.part(car, 'Paper edge and running gear');
  const face = new Blocks();
  face.at(0, paintY, front).plate(W, H, [0, 0, 1, 1], 2 * front);
  printed(car, face, lettering(forward), 'Coachwork');
  const lamps = new Blocks();
  for (let j = 0; j < centers.length; j++) {
    const i = forward ? j : 9 - j;
    for (const side of sides) {
      lamps.at(centers[i], 2.564, .097 * side, side > 0 ? 0 : Math.PI);
      lamps.plate(.797, .979, [(i + .005) / 10, .005, (i + .995) / 10, .995]);
    }
  }
  const glass = printed(car, lamps, windows(forward), 'Warm windows');
  // A two-row ska banner rises from the roof for the horn break.
  const flags = new Blocks();
  for (let i = 0; i < 34; i++) for (let k = 0; k < 2; k++) {
    flags.block((i - 16.5) * .385, .192 + .385 * k, 0, .385, .385, .091,
      (i + k) % 2 ? ink : (forward ? mint : cream));
  }
  const checker = flags.part(car, 'Horn break', 0, 4.025);
  shadow(car, 0, -.225, W, .871);
  return (s: Score) => {
    checker.visible = s.solo > 0;
    checker.scale.y = s.solo * (.949 + .051 * Math.cos(Math.PI * s.beat));
    const dark = Math.floor(20 * clamp((s.t - 57.21) / 4.47)) - Math.floor(20 * clamp((s.t - 65.65) / 4.1));
    const count = 10 - Math.min(10, Math.max(0, forward ? dark : dark - 10));
    glass.geometry.setDrawRange(0, count * 12);
  };
}
