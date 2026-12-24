import * as THREE from 'three';
import { TOURING_ENGINE, GT_ENGINE, engineState } from '../engine-sound-rules';
import type { Vehicle } from '../vehicle';

const sweep = 1.37 * Math.PI;
const polar = (value: number) => (value - .5) * sweep;
const radius = .071;

function dials(gt: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280; canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#101218'; ctx.fillRect(0, 0, 1280, 512);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const speed of [true, false]) {
    const steps = speed ? (gt ? 10 : 9) : 8;
    ctx.save(); ctx.translate(speed ? 256 : 1024, 256);
    const face = ctx.createRadialGradient(0, -70, 0, 0, 0, 250);
    face.addColorStop(0, '#fffceb'); face.addColorStop(.88, '#e6e1d1'); face.addColorStop(1, '#988f79');
    function disc(r: number, colour: string | CanvasGradient) {
      ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    }
    disc(256, '#82847e'); disc(249, '#1d1f24'); disc(236, face);
    for (let i = 0; i <= steps * 5; i++) {
      const angle = polar(i / (steps * 5));
      const red = !speed && i >= (gt ? 34 : 28);
      ctx.save(); ctx.rotate(angle);
      ctx.fillStyle = red ? '#d52111' : '#161c22';
      const major = i % 5 === 0;
      ctx.fillRect(major ? -4 : -2, -224, major ? 8 : 4, major ? 34 : 18);
      ctx.restore();
      if (major) {
        ctx.fillStyle = red ? '#b1140e' : '#131b24';
        ctx.font = 'bold 40px system-ui';
        ctx.fillText(String(i / 5 * (speed ? (gt ? 30 : 20) : 1)), 158 * Math.sin(angle), -158 * Math.cos(angle));
      }
    }
    ctx.font = 'bold 27px system-ui'; ctx.fillStyle = '#32383a';
    ctx.fillText(speed ? 'km/h' : '×1000', 0, 103);
    ctx.font = 'bold 21px system-ui'; ctx.fillText(speed ? (gt ? 'GT' : 'MABOU') : 'RPM', 0, 142);
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** The dials share the sound model even with the volume down or audio disabled. */
export function instruments(parent: THREE.Group, gt: boolean) {
  const cluster = new THREE.Group();
  cluster.position.set(0, -.306, -.77);
  cluster.rotation.x = -.28;
  parent.add(cluster);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(radius * 5, radius * 2),
    new THREE.MeshBasicMaterial({ map: dials(gt) }));
  cluster.add(panel);
  const needle = new THREE.MeshBasicMaterial({ color: 0xdf2510 });
  const cap = new THREE.MeshBasicMaterial({ color: 0x292629 });
  function hand(x: number) {
    const tip = new THREE.Shape();
    tip.moveTo(-.004, -.016); tip.lineTo(-.0014, .06); tip.lineTo(.0014, .06); tip.lineTo(.004, -.016);
    const pointer = new THREE.Mesh(new THREE.ShapeGeometry(tip), needle);
    pointer.position.set(x, 0, .002);
    const pin = new THREE.Mesh(new THREE.CircleGeometry(.009, 20), cap);
    pin.position.z = .002; pointer.add(pin); cluster.add(pointer);
    return pointer;
  }
  const speed = hand(-radius * 1.5), tach = hand(radius * 1.5);
  const lcd = document.createElement('canvas');
  lcd.width = 192; lcd.height = 240;
  const ctx = lcd.getContext('2d')!;
  const map = new THREE.CanvasTexture(lcd);
  map.colorSpace = THREE.SRGBColorSpace;
  const display = new THREE.Mesh(new THREE.PlaneGeometry(.064, .08), new THREE.MeshBasicMaterial({ map }));
  display.position.z = .001; cluster.add(display);
  const profile = gt ? GT_ENGINE : TOURING_ENGINE;
  let gear = 1, last = '', rpm = profile.idle;
  return (vehicle: Vehicle, throttle: number, dt: number) => {
    const state = engineState(profile, { speed: vehicle.speed, airborne: vehicle.airborne,
      grade: vehicle.pitch, towing: false, throttle }, gear);
    gear = state.gear;
    rpm = THREE.MathUtils.lerp(rpm, state.rpm, 1 - Math.exp(-dt * 15));
    const kph = Math.abs(vehicle.speed) * 3.6;
    speed.rotation.z = -polar(Math.min(1, kph / (gt ? 300 : 180)));
    tach.rotation.z = -polar(Math.min(1, rpm / 8000));
    const drive = vehicle.speed < -.2 ? 'R' : 'D' + gear;
    const digits = String(Math.round(kph));
    if (last === digits + drive) return;
    last = digits + drive;
    ctx.fillStyle = '#0c1720'; ctx.fillRect(0, 0, 192, 240);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff7df'; ctx.font = 'bold 90px system-ui'; ctx.fillText(digits, 96, 94);
    ctx.fillStyle = '#a9cfdd'; ctx.font = 'bold 32px system-ui'; ctx.fillText('km/h', 96, 136);
    ctx.fillStyle = '#ffac55'; ctx.font = 'bold 58px system-ui'; ctx.fillText(drive, 96, 210);
    map.needsUpdate = true;
  };
}
