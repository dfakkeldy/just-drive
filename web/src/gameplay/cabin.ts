import * as THREE from 'three';
import { Mesher, type RGB } from '../yard-kit';
import type { Terrain } from '../terrain';
import type { Vehicle } from '../vehicle';
import { instruments } from './cluster';

const hide: RGB = [.039, .034, .03], dash: RGB = [.048, .053, .062], black: RGB = [.009, .011, .014];
const alloy: RGB = [.34, .32, .29], stitch: RGB = [.61, .33, .115];

function trim(m: Mesher) {
  const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .59, metalness: .13, side: THREE.DoubleSide,
  }));
  return mesh;
}

function wheel(low: boolean) {
  const root = new THREE.Group();
  root.name = 'Highway 19 steering wheel';
  root.position.set(0, -.347, -.565);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.195, .018, low ? 8 : 16, low ? 48 : 96),
    new THREE.MeshStandardMaterial({ color: 0x392e29, roughness: .49 }));
  root.add(rim);
  const m = new Mesher();
  for (const side of [-1, 1]) {
    m.at(side * .121, -.007, 0, 0, 0, side * .117);
    m.box(0, 0, 0, .145, .053, .024, hide, false);
    m.box(0, -.018, .013, .116, .005, .004, alloy);
    m.box(0, .004, .014, .052, .027, .004, black);
    for (let j = -1; j <= 1; j++) m.box(j * .015, .004, .017, .009, .002, .003, alloy);
  }
  m.at(0, 0, 0);
  m.box(0, -.12, 0, .045, .119, .02, hide);
  m.cyl(0, 0, .002, .067, .043, hide, 'z', 32, .06);
  m.cyl(0, 0, .025, .032, .003, alloy, 'z', 32);
  m.cyl(0, 0, .028, .028, .003, black, 'z', 32);
  for (let i = 0; i < 128; i++) {
    const a = 2 * Math.PI * i / 128;
    m.at(-Math.sin(a) * .182, Math.cos(a) * .182, .0133, 0, 0, a);
    m.box(0, 0, 0, .005, .0012, .0012, stitch);
    if (i === 0) m.box(0, .015, .006, .009, .025, .002, stitch);
  }
  root.add(trim(m));
  return root;
}

// A right-hand-drive interior in metres from the driver's eye, used only in seat view.
// Batching the stitched trim and vents keeps them to one draw on the phone.
function dashboard(full: boolean, gt: boolean) {
  const m = new Mesher();
  m.box(-.33, -.445, -1.08, 2.45, .39, .38, dash, false);
  for (const side of [-1, 1]) {
    m.box(side < 0 ? -.927 : .657, -.445, -.79, side < 0 ? 1.41 : .87, .39, .2, dash, false);
    m.box(side < 0 ? -.927 : .657, -.307, -.683, side < 0 ? 1.41 : .87, .009, .015, alloy, false);
  }
  m.box(0, -.513, -.8, .45, .213, .22, dash, false);
  for (let i = -130; i < 75; i++) if (Math.abs(i) > 22) m.box(i * .01, -.283, -.687, .006, .0012, .002, stitch);
  for (const x of [-.455, -.32, .31]) {
    m.box(x, -.365, -.68, .119, .083, .02, black, false);
    for (let j = -3; j <= 3; j++) m.box(x, -.365 + .01 * j, -.668, .108, .003, .006, dash);
    m.box(x, -.365, -.662, .019, .007, .008, alloy);
  }
  // Curved brow over the instruments and its brushed metal lip.
  for (let i = -16; i < 16; i++) {
    const edge = (k: number, depth: number, drop: number) => [k * .014, -.190 - .095 * (k / 16) ** 6 - drop, depth];
    const strip = (d: number, e: number, y: number, v: number, colour: RGB) =>
      m.quad([edge(i, d, y), edge(i + 1, d, y), edge(i + 1, e, v), edge(i, e, v)], colour);
    strip(-1.01, -.736, .087, 0, dash);
    strip(-.736, -.729, 0, .006, alloy);
    strip(-.729, -.73, .006, .016, black);
  }
  // The instrument well is recessed behind the brow.
  m.box(0, -.343, -.845, .406, .183, .065, black, false);
  for (const s of [-1, 1]) {
    m.at(s > 0 ? .677 : -1.13, .06, -.833, 0, .21, -s * .18);
    m.box(0, 0, 0, .067, 1.07, .089, dash, false);
    m.box(s * -.037, 0, 0, .017, 1.07, .098, black, false);
  }
  m.at(0, 0, 0);
  m.box(-.16, .576, -.718, 4.4, .151, .33, hide, false);
  m.box(-.16, .495, -.852, 4.4, .035, .048, black);
  m.box(-.27, -.252, -1.48, 1.78, .024, .575, gt ? [.60,.029,.013] : [.38, .37, .34], false);
  for (const s of [-1, 1]) {
    m.at(-.27 + s * .64, -.24, -1.48, s * -.16);
    m.box(0, 0, 0, .033, .008, .544, gt ? [.75,.044,.018] : [.47, .46, .45]);
  }
  m.at(0, 0, 0);
  m.box(-.25, -.224, -1.26, 1.73, .018, .08, black);
  for (const x of [-.48, .13]) {
    m.at(x, -.205, -1.265, 0, 0, .034);
    m.box(0, 0, 0, .61, .009, .012, black);
    m.box(-.09, -.012, .014, .37, .012, .018, dash);
  }
  if (full) {
    m.at(-.528, .345, -.796);
    m.box(0, 0, 0, .304, .088, .035, black, false);
    m.box(0, .109, -.008, .024, .15, .014, black);
  }
  return trim(m);
}

/** The parts of a driver's view, in metres from the driver's eye. */
export interface CabinParts {
  /** Everything that stands still, with the gauges. */
  cabin: THREE.Group;
  /** The wheel at its own place. It turns about its own z axis. */
  steering: THREE.Object3D;
  /** Draws the gauges for this moment. */
  read(vehicle: Vehicle, throttle: number, dt: number): void;
  /** How far the cabin sits to one side of the eye in a wide picture: 0 for a driver in the middle. */
  side: number;
  /** The rear view: its middle and its width. The height is a quarter of that. */
  mirror: readonly [x: number, y: number, z: number, width: number];
}

export function cockpit(low: boolean, scene: THREE.Scene, renderer: THREE.WebGLRenderer, terrain: Terrain, car: THREE.Group, gt: boolean) {
  const cabin = new THREE.Group();
  cabin.name = 'Highway 19 driver';
  const read = instruments(cabin, gt);
  // Mirror only the shell for left-hand drive. Text and wheel rotation stay readable.
  const shell = dashboard(!low, gt);
  if (gt) shell.scale.x = -1;
  cabin.add(shell);
  return driverView(low, scene, renderer, terrain, car, { cabin, steering: wheel(low), read, side: gt ? -1 : 1, mirror: [gt ? .528 : -.528, .345, -.777, .284] });
}

/** Puts a cabin in front of the seat camera, for one draw at a time. */
export function driverView(low: boolean, scene: THREE.Scene, renderer: THREE.WebGLRenderer, terrain: Terrain, car: THREE.Group, { cabin, steering, read, side, mirror: [mx, my, mz, wide] }: CabinParts) {
  const column = new THREE.Group(), { y: wheelY, z: wheelZ } = steering.position;
  column.rotation.x = -.16;
  column.position.copy(steering.position); steering.position.set(0, 0, 0);
  column.add(steering);
  cabin.add(column);
  const mirror = low ? null : new THREE.WebGLRenderTarget(384, 96, {
    type: renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
      ? THREE.HalfFloatType : THREE.UnsignedByteType,
  });
  const rear = new THREE.PerspectiveCamera(21, 4, .45, 400000);
  if (mirror) {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide / 4), new THREE.MeshBasicMaterial({ map: mirror.texture }));
    glass.position.set(mx, my, mz);
    mirror.texture.repeat.x = -1; mirror.texture.offset.x = 1;
    cabin.add(glass);
  }
  cabin.traverse(m => { m.userData.shadowSet = true; m.castShadow = false; m.receiveShadow = !low; });
  cabin.visible = false;
  scene.add(cabin);
  rear.name = 'Highway 19 rear view';
  // Leave the rig in the shadow map on Full. Colour and depth writes are local
  // to the car's own materials. Three uses separate materials for shadow draws.
  const writes = new Map<THREE.Material, { colorWrite: boolean; depthWrite: boolean }>();
  if (!low) car.traverse(part => {
    if (!(part instanceof THREE.Mesh)) return;
    for (const mat of Array.isArray(part.material) ? part.material : [part.material])
      writes.set(mat, { colorWrite: mat.colorWrite, depthWrite: mat.depthWrite });
  });
  let last = 0, reflected = -Infinity;
  return {
    show(camera: THREE.PerspectiveCamera, vehicle: Vehicle, throttle: number, reducedMotion: boolean) {
      const now = performance.now();
      if (car.visible) for (const [mat, flags] of writes) {
        flags.colorWrite = mat.colorWrite; flags.depthWrite = mat.depthWrite;
        mat.colorWrite = mat.depthWrite = false;
      }
      cabin.position.copy(camera.position);
      cabin.quaternion.copy(camera.quaternion);
      // Show the centre console in landscape. Keep the instruments clear of the
      // touch pedals in portrait and keep the driver eye over its actual seat.
      const sideways = side * (.026 + .133 * THREE.MathUtils.smoothstep(camera.aspect, .55, 1.64));
      const raise = low ? .081 * (1 - THREE.MathUtils.smoothstep(camera.aspect, .52, .94)) : 0;
      cabin.translateX(sideways);
      cabin.translateY(raise);
      // The wheel sits closer to the driver than the gauges. Keep their projected centres aligned.
      column.position.x = sideways * (-wheelZ / .77 - 1);
      column.position.y = wheelY + raise * (-wheelZ / .77 - 1);
      if (!reducedMotion) {
        cabin.rotateX(vehicle.car.body.rotation.x * .5);
        cabin.rotateZ(vehicle.car.body.rotation.z * .55);
      }
      steering.rotation.z = -vehicle.steerAngle * 7;
      read(vehicle, throttle, (now - last) / 1000);
      last = now;
      cabin.visible = true;
    },
    // Refresh after the main view has made its water visibility queries.
    reflect(camera: THREE.PerspectiveCamera) {
      if (!mirror || camera.aspect <= .72 || last - reflected < 100) return;
      cabin.visible = false;
      rear.position.copy(camera.position);
      rear.quaternion.copy(camera.quaternion);
      rear.rotateY(Math.PI); rear.rotateX(-.06);
      rear.updateMatrixWorld();
      const previous = renderer.getRenderTarget(), shadows = renderer.shadowMap;
      const auto = shadows.autoUpdate, needs = shadows.needsUpdate;
      try {
        shadows.autoUpdate = shadows.needsUpdate = false;
        renderer.setRenderTarget(mirror);
        terrain.withReflection(rear, rear.position, () => renderer.render(scene, rear), 'rear');
        reflected = last;
      } finally {
        renderer.setRenderTarget(previous);
        shadows.autoUpdate = auto; shadows.needsUpdate = needs;
      }
    },
    hide() {
      cabin.visible = false;
      if (car.visible) for (const [mat, flags] of writes) {
        mat.colorWrite = flags.colorWrite;
        mat.depthWrite = flags.depthWrite;
      }
    },
  };
}
