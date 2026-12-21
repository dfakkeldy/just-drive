// Development only. Simple scale figures and cardboard profiles substitute for the show.
import { boardFerry, type FerryHost, type FerryRide } from './ferry';
import { colour, cream, gold, ink, mist, navy, paintedMesh, paper, red, steel } from './ferry-model';
import { Mesher, type RGB } from './yard-kit';

function coach(paint: RGB) {
  const m = new Mesher();
  m.at(0, 0, 0, -Math.PI / 2);
  m.extrude([[-6.84, 0.78], [6.84, 0.78], [6.84, 3.5], [6.45, 3.86],
    [-6.45, 3.86], [-6.84, 3.5]], -0.075, 0.075, cream, paint);
  m.box(0, 3.64, 0, 13.53, 0.29, 0.16, ink, false);
  m.box(0, 0.85, 0, 13.64, 0.33, 0.17, navy, false);
  for (const y of [1.13, 1.88, 3.26]) m.box(0, y, 0, 13.57, 0.067, 0.17, gold);
  for (let i = -6; i <= 6; i++) {
    m.box(i, 2.55, 0, 0.83, 1.04, 0.163, navy);
    m.box(i, 2.55, 0, 0.68, 0.89, 0.172, i % 4 ? mist : cream);
    m.box(i, 2.76, 0, 0.7, 0.07, 0.186, navy);
    m.box(i, 2.92, 0, 0.68, 0.18, 0.185, steel);
  }
  for (const x of [-5.8, -4.52, 4.52, 5.8]) {
    m.box(x, 0.012, 0.16, 1.04, 0.014, 0.69, colour(0x975633));
    m.cyl(x, 0.51, 0, 0.48, 0.18, ink, 'z', 18);
    m.cyl(x, 0.51, 0, 0.33, 0.2, steel, 'z', 18);
    m.cyl(x, 0.51, 0, 0.14, 0.22, gold, 'z');
  }
  return paintedMesh(m, 'Stand-in • paper coach');
}

function musicians() {
  const m = new Mesher();
  const skin = colour(0xf39a60);
  [red, steel, gold, colour(0x148b84)].forEach((coat, i) => {
    m.at(i % 2 ? -0.43 : 0.36, 0, [-2.84, -1.47, 1.36, 2.72][i], -Math.PI / 2);
    m.cyl(0, 0.01, 0.15, 0.4, 0.011, colour(0x955739), 'y', 12);
    for (const s of [-1, 1]) {
      m.box(s * 0.13, 0.37, 0, 0.19, 0.72, 0.22, navy);
      m.box(s * 0.13, 0.095, 0.042, 0.21, 0.17, 0.32, ink);
      m.box(s * 0.31, 1.04, 0.06, 0.13, 0.33, 0.23, coat, false);
      m.box(s * 0.29, 1.02, 0.22, 0.14, 0.15, 0.22, skin, false);
    }
    m.box(0, 0.94, 0, 0.51, 0.64, 0.31, coat, false);
    m.box(0, 1.11, 0.163, 0.11, 0.33, 0.024, paper);
    m.box(0, 1.47, 0, 0.41, 0.42, 0.36, skin, false);
    m.box(0, 1.66, 0, 0.46, 0.16, 0.4, ink, false);
    m.box(0, 1.74, 0, 0.33, 0.1, 0.37, navy);
    m.box(0, 1.62, 0, 0.52, 0.05, 0.49, gold, false);
    for (const x of [-0.096, 0.096]) m.box(x, 1.486, 0.19, 0.068, 0.07, 0.03, ink);
    if (i % 2) {
      m.cyl(0, 0.7, 0.4, 0.023, 1.4, navy);
      m.box(0, 1.38, 0.37, 0.12, 0.15, 0.21, ink);
      m.box(0, 1.4, 0.35, 0.13, 0.084, 0.23, mist);
    } else {
      m.box(0, 1.36, 0.45, 0.075, 0.075, 0.55, gold);
      m.box(0, 1.36, 0.73, 0.23, 0.23, 0.18, gold);
      m.box(0, 1.36, 0.83, 0.16, 0.16, 0.03, ink);
    }
  });
  return paintedMesh(m, 'Stand-in • band');
}

export function rehearseFerry(host: FerryHost, canBoard: () => boolean, light: (aboard: boolean) => void) {
  let ride: FerryRide | null = null;
  let first = true;
  const board = document.createElement('button');
  board.id = 'boardFerry'; board.textContent = 'Board ferry'; board.hidden = true;
  board.style.cssText = 'position:fixed;top:calc(86px + var(--safe-top,env(safe-area-inset-top,0px)));left:50%;transform:translateX(-50%);z-index:5;color:#ffebba;background:#10283e;border:2px solid #ffebba;border-radius:8px;padding:14px;font:600 15px system-ui;cursor:pointer';
  document.body.append(board);
  function start() {
    if (ride || !canBoard()) return;
    first = false;
    board.hidden = true;
    const props = [musicians(), coach(red), coach(colour(0x157d7b))];
    ride = boardFerry(host, { onLeave() {
      for (const prop of props) { prop.geometry.dispose(); prop.material.dispose(); }
      ride = null;
      light(false); board.hidden = false;
    } });
    ride.band.add(props[0]); ride.cars[0].add(props[1]); ride.cars[1].add(props[2]);
    light(true);
  }
  board.addEventListener('click', start);
  return {
    get ride() { return ride; },
    get first() { return first; },
    start,
    playing: true,
    update(dt: number) {
      if (!ride) return;
      if (this.playing) ride.setCrossing(ride.progress + dt / 150);
      ride.update(dt);
    },
  };
}
