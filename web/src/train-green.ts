import * as THREE from 'three';
import { GRANVILLE_GREEN as GREEN, greenToMap } from './granville-green-data';
import { Blocks, cream, gold, group, ink, mint, navy, paper, print, red, sides, steel } from './train-paint';
import { microphone } from './train-band';
import { lawnGull } from './train-cast';

// A title drawn for the stage. No video decoder, film still or extra soundtrack.
function bill() {
  return print(1560, 420, g => {
    g.translate(780, 210);
    g.fillStyle = '#219c9e'; g.fillRect(-780, -210, 1560, 420);
    for (let i = 0; i < 32; i++) {
      g.rotate(Math.PI / 16);
      g.fillStyle = '#4abec7'; g.beginPath(); g.moveTo(0, 0); g.lineTo(880, -36); g.lineTo(880, 36); g.fill();
    }
    g.fillStyle = '#ffebba'; g.beginPath(); g.arc(0, 11, 354, 0, Math.PI * 2); g.fill();
    for (const a of sides) {
      g.save(); g.scale(a, 1);
      for (let i = 0; i < 2; i++) {
        g.fillStyle = i ? '#1b6068' : '#538e88';
        g.beginPath(); g.moveTo(155, 160);
        g.lineTo(352, 86 + i * 37); g.lineTo(459, 87 + i * 45); g.lineTo(639, 18 + i * 43);
        g.lineTo(710, 24 + i * 75); g.lineTo(781, i * 85); g.lineTo(781, 190); g.fill();
      }
      for (let i = 0; i < 4; i++) {
        const x = 415 + 85 * i;
        g.fillStyle = '#091929'; g.fillRect(x, 76, 82, 38);
        g.fillStyle = i % 2 ? '#087582' : '#c73728'; g.fillRect(x + 3, 81, 76, 26);
        g.fillStyle = '#ffb732';
        for (let j = 0; j < 5; j++) g.fillRect(x + 7 + j * 14, 85, 10, 13);
      }
      g.fillStyle = '#091929'; g.fillRect(406, 114, 371, 12);
      g.restore();
    }
    g.fillStyle = '#0a516c'; g.fillRect(-780, 162, 1560, 48);
    g.fillStyle = '#74d9c6';
    for (let i = 0; i < 27; i++) g.fillRect((i * 251) % 1460 - 770, 170 + (i * 11) % 33, 22 + (i * 23) % 77, 3);
    g.textAlign = 'center';
    function title(words: string, size: number, y: number, colour: string) {
      g.font = `900 ${size}px "Arial Black", "Helvetica Neue", sans-serif`;
      g.fillStyle = '#e18d32'; g.fillText(words, 4, y + 5);
      g.fillStyle = colour; g.fillText(words, 0, y);
    }
    title('THE TRAIN', 106, -84, '#091929');
    title('CAME OVER', 86, 11, '#c73728');
    title('ON A BOAT', 106, 119, '#091929');
  });
}

export function lawn(parent: THREE.Group) {
  const b = new Blocks();
  b.block(0, 1.31, 1.06, 7.88, 2.134, .087, ink);
  b.block(0, 1.31, 1.101, 7.786, 2.065, .036, cream);
  for (const a of sides) {
    b.block(3.782 * a, .183, 1.06, .075, .34, .071, navy);
    b.block(a * 4.232, .369, 4.439, .784, 1.342, .69, navy);
    for (const y of [.099, .693]) {
      b.cyl(a * 4.232, y, 4.796, .274, .042, ink, 'z', 12);
      b.cyl(a * 4.232, y, 4.829, .189, .021, steel, 'z', 12);
      b.cyl(a * 4.232, y, 4.848, .089, .021, ink, 'z', 12);
    }
  }
  // Festival bunting on the front of the bandshell.
  for (let j = 0; j < 29; j++) {
    const x = (j - 14) * .338, y = 2.498 - .108 * Math.cos(x * 1.27);
    b.block(x, y, 3.61, .351, .033, .035, ink);
    b.tri(x - .147, y, 3.63, x, y - .249, 3.63, x + .147, y, 3.63, [red, gold, mint, paper][j % 4]);
  }
  b.part(parent, 'Bunting and speakers');
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(7.61, 1.976), new THREE.MeshBasicMaterial({ map: bill() }));
  screen.position.set(0, 1.31, 1.133);
  parent.add(screen);
  const lip = group(parent, 'Front of stage', 0, -GREEN.deckDrop, 0);
  microphone(lip, 2.52, 4.77);
  return lawnGull(lip);
}

export function greenView(camera: THREE.PerspectiveCamera, village: readonly [number, number],
  height: (x: number, z: number) => number | null) {
  const [east, north] = greenToMap(0, 14.6);
  const x = east - village[0], z = village[1] - north;
  const [e, n] = greenToMap(0, 2.6);
  const frame = new THREE.Group();
  frame.name = 'Granville Green • concert';
  frame.rotation.y = THREE.MathUtils.degToRad(90 - GREEN.frame.az);
  frame.position.set(GREEN.frame.e - village[0], 0, village[1] - GREEN.frame.n);
  const lawnHeight = (u: number, v: number) => {
    const [a, b] = greenToMap(u, v);
    return (height(a - village[0], village[1] - b) ?? frame.position.y) - frame.position.y;
  };
  function aim(floor: number | null) {
    frame.position.y = floor ?? height(frame.position.x, frame.position.z) ?? 6;
    camera.position.set(x, (height(x, z) ?? frame.position.y) + 1.68, z);
    camera.lookAt(e - village[0], frame.position.y + 1.04, village[1] - n);
    camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(.505 / camera.aspect)), 39, 105);
    camera.updateProjectionMatrix();
  }
  return { frame, aim, lawnHeight };
}
