import type { AmbientTraffic } from '../ambient-traffic';
import type { SceneRoad } from '../road-scene-rules';
import { Mesher, type RGB } from '../yard-kit';
import { lane } from './stretch';

// The existing traffic envelope is 4.5 × 1.8 m. A compact pickup and a saloon
// share it, including the track of the tyres. Local +X is the nose.
function body(pickup: boolean, paint: RGB) {
  const m = new Mesher(), rubber: RGB = [.018, .019, .021], glass: RGB = [.044, .077, .11];
  const trim: RGB = [.34, .36, .37], bright: RGB = [.81, .78, .65];
  const high = pickup ? 1.07 : .89, roof = high + .57;
  const back = pickup ? -.63 : -1.73, top = pickup ? -.45 : -1.08;
  m.extrude([[-2.17, .34], [2.16, .34], [2.22, .47], [2.21, high - .19], [2.09, high - .085],
    [1.25, high], [-2.12, high], [-2.21, high - .1], [-2.21, .46]], -.83, .83, paint);
  m.box(0, high - .135, 0, 4.14, .045, 1.7, paint);
  m.box(0, .429, 0, 4.445, .096, 1.73, trim, false);
  m.extrude([[back, high], [1.28, high], [.47, roof], [top, roof]], -.765, .765, paint);
  m.extrude([[back + .03, high + .04], [1.23, high + .04], [.525, roof - .04], [top - .025, roof - .04]], -.771, .771, glass);
  m.quad([[1.24, high + .04, .717], [1.24, high + .04, -.717], [.54, roof - .041, -.661], [.54, roof - .041, .661]], [.09, .14, .18]);
  m.box(0, .34, 0, 4.46, .11, 1.76, rubber, false);
  if (pickup) {
    m.box(-1.43, high + .012, 0, 1.39, .03, 1.53, rubber);
    m.box(-2.22, high - .16, 0, .035, .082, .31, rubber);
  }
  for (const s of [-1, 1]) {
    m.box(.064, high + .28, s * .776, .079, .52, .024, rubber);
    m.box(.03, high + .016, s * .776, 1.81, .034, .024, trim);
    m.box(.8, high + .075, s * .803, .05, .098, .102, rubber);
    m.box(.74, high + .12, s * .856, .18, .11, .09, paint, false);
    m.box(-.24, high - .15, s * .854, .15, .026, .022, trim);
    m.box(2.208, high - .235, s * .606, .05, .169, .463, rubber, false);
    m.box(2.233, high - .21, s * .606, .018, .088, .43, bright, false);
    m.box(2.234, high - .289, s * .765, .021, .038, .102, [.96, .26, .012]);
    m.box(2.209, .51, s * .625, .037, .058, .18, rubber);
    m.box(-2.21, high - .19, s * .702, .046, .21, .29, [.84, .016, .009], false);
    m.box(-2.235, high - .2, s * .702, .008, .043, .252, bright);
    for (const ax of [-1.41, 1.41]) {
      m.cyl(ax, .338, s * .843, .4, .044, rubber, 'z', 16);
      m.cyl(ax, .338, s * .799, .33, .2, rubber, 'z', 16);
      m.cyl(ax, .338, s * .883, .201, .035, trim, 'z', 16);
      m.cyl(ax, .338, s * .894, .158, .017, rubber, 'z', 16);
      for (let i = 0; i < 3; i++) {
        m.at(ax, .338, s * .903, 0, 0, i * Math.PI / 3);
        m.box(0, 0, 0, .34, .034, .009, trim);
      }
      m.at(0, 0, 0);
    }
  }
  m.box(2.211, high - .23, 0, .045, .248, .779, trim);
  m.box(2.225, high - .23, 0, .04, .22, .74, rubber);
  m.box(2.227, .536, 0, .03, .12, .85, rubber);
  m.box(2.242, .504, 0, .014, .096, .25, bright);
  for (let i = 0; i < 3; i++) m.box(2.246, high - .3 + i * .07, 0, .006, .014, .74, trim);
  m.box(-2.233, .52, 0, .016, .105, .27, bright);
  return m.geometry();
}

export function dressTraffic(traffic: AmbientTraffic, road: SceneRoad, start: boolean, reverse: boolean) {
  const colours: RGB[] = [[.29, .041, .024], [.045, .115, .21], [.64, .6, .55], [.09, .17, .15]];
  for (const [i, c] of traffic.cars.entries()) {
    c.mesh.geometry.dispose();
    c.mesh.geometry = body(i % 2 === 0, colours[i % colours.length]);
    // Line up oncoming vehicles only for the two dedicated starts.
    // Reuse a real traffic path and its normal steering, braking, contact and recycling.
    if (!start) continue;
    const d = [105, 358, 604, 912][i];
    if (!d) continue;
    const target = lane(road, reverse ? 1000 - d : d, !reverse);
    const pose = { x: 0, z: 0, heading: 0 };
    for (const path of traffic.paths) {
      const along = path.alongAt(target.x, target.z);
      path.at(along, c.side, pose);
      if (Math.hypot(pose.x - target.x, pose.z - target.z) > .7) continue;
      Object.assign(c.solid, pose);
      c.path = path;
      c.along = c.placedAt = along;
      c.active = true;
      break;
    }
  }
}
