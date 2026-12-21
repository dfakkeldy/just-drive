import * as THREE from 'three';
import { Blocks, colour, cream, gold, group, ink, mint, mist, navy, ochre, orange, paper, red, sea,
  shadow, sides, steel, teal, wine } from './train-paint';
import { ease, litWindows, phrase, type Score } from './train-score';
import { SHOW, type Walker } from './ferry-deck';
import { SLEEPER_Z } from './train-coach';

// The same neighbours go from the lawn to the deck. They make room as the walker approaches.
const clothes = [red, sea, gold, steel, orange, mint, navy, wine, teal, cream, red, sea];
const faces = [0xfcaa6c, 0xbc6439, 0x8b432d, 0xf8bb8b].map(colour);
const spots = [
  [-3.35, 9.74], [-3.53, 13.94], [-3.58, 8.55], [-3.79, 14.71], [-6.2, 6.4], [-6.5, 18.7],
  [-2.4, 6.59], [-2.25, 16.82], [-5.1, 5.5], [-4.44, 17.98], [-3.15, 5.18], [-5.3, 19.58],
];
export function audience(parent: THREE.Object3D) {
  const crowd = group(parent, 'Granville Green audience');
  const fans = clothes.map((coat, i) => {
    const face = faces[i % 4], hair = [ink, wine, ochre, navy, mist][i % 5];
    const root = group(crowd, 'Concertgoer');
    const m = new Blocks();
    for (const a of sides) {
      m.block(.115 * a, .361, 0, .181, .659, .19, steel);
      m.block(.115 * a, .07, .028, .208, .134, .293, ink);
      m.block(.098 * a, 1.362, .193, .051, .069, .041, ink);
    }
    m.block(0, .879, 0, .42, .575, .27, coat);
    m.block(0, .865, 0, .43, .048, .29, i % 2 ? paper : navy);
    m.block(0, 1.14, 0, .441, .079, .313, i % 3 ? cream : red);
    m.block(0, 1.351, 0, .399, .361, .366, face);
    m.block(0, 1.304, .199, .072, .074, .061, face);
    m.block(0, 1.241, .19, .105, .032, .028, wine);
    m.block(0, 1.396, -.11, .435, .29, .22, hair);
    m.block(0, 1.52, .019, .439, .143, .392, hair);
    if (i % 3 === 1) {
      m.block(0, 1.61, .018, .449, .131, .403, coat);
      m.block(0, 1.557, .018, .485, .072, .435, navy);
      m.block(0, 1.709, .018, .116, .094, .121, cream);
    } else if (i % 3 === 2) {
      m.block(0, 1.231, -.195, .451, .434, .155, hair);
      m.block(.12, 1.6, -.109, .196, .169, .213, hair);
    }
    const person = m.part(root, 'Dancer');
    shadow(root, 0, 0, .79, .55);
    const clap = new Blocks();
    for (const a of sides) {
      clap.block(.261 * a, .141, 0, .137, .412, .192, coat);
      clap.block(.261 * a, .399, 0, .122, .193, .152, face);
    }
    const hands = clap.part(person, 'Cheers', 0, 1.034, .035);
    return { root, person, hands, height: [.93, .99, .88, 1.04, .89][i % 5] };
  });
  function place(at: THREE.Group, lawn?: (x: number, z: number) => number) {
    at.add(crowd);
    fans.forEach(({ root }, i) => {
      const [x, z] = spots[i];
      if (lawn) {
        const row = Math.floor(i / 2);
        const u = (i % 2 ? 1 : -1) * [1.98, 2.37, 1.06, 3.44, 4.3, 2.82][row];
        const v = [8.11, 9.72, 10.87, 8.56, 11.4, 13.1][row] + .34 * (i % 2);
        root.position.set(u, lawn(u, v), v);
        root.rotation.y = Math.atan2(-u, 3 - v);
      } else {
        root.position.set(x, 0, z);
        root.rotation.y = Math.atan2(-x, SHOW.band.z - z);
      }
    });
  }
  function dance(s: Score, walker?: Walker, reduced = false) {
    const shout = Math.max(s.answer, phrase(s.t, 139.87, 141.27), s.solo * .84);
    fans.forEach(({ root, person, hands, height }, i) => {
      const d = walker ? Math.hypot(root.position.x - walker.x, root.position.z - walker.z) : 4;
      root.visible = d > .78;
      if (!root.visible) return;
      const pulse = Math.sin(Math.PI * (s.beat + .31 * i));
      const beat = reduced ? 0 : (1 - s.pack) * pulse;
      person.scale.setScalar(height);
      person.position.y = Math.abs(beat) * (.034 + .11 * shout);
      person.rotation.z = .064 * beat;
      const up = Math.max(shout, i % 3 === 1 ? .55 * s.gather : 0);
      hands.rotation.x = 3.04 - 2.6 * up - (.054 + .33 * up) * beat;
      hands.rotation.z = beat * .21;
    });
  }
  return { place, dance, crowd };
}

function gull(parent: THREE.Group) {
  const bird = group(parent, 'Conductor gull');
  const m = new Blocks();
  m.block(0, .208, 0, .331, .227, .482, paper);
  m.block(0, .148, -.042, .272, .156, .37, cream);
  m.block(0, .357, .131, .298, .262, .259, paper);
  m.block(0, .34, .319, .17, .067, .176, gold);
  m.block(0, .304, .286, .127, .046, .131, orange);
  m.block(0, .486, .146, .357, .069, .38, ink);
  m.block(0, .544, .109, .322, .107, .288, red);
  m.block(0, .524, .262, .08, .076, .027, gold);
  m.block(0, .24, -.278, .236, .076, .258, navy);
  for (const side of sides) {
    m.block(.102 * side, .395, .263, .063, .074, .032, ink);
    m.block(.154 * side, .389, .193, .026, .063, .057, ink);
    m.block(.086 * side, .055, .024, .036, .113, .04, ochre);
    m.block(.086 * side, .018, .071, .085, .034, .159, orange);
  }
  m.part(bird, 'Red cap');
  const wings = sides.map(side => {
    const wing = new Blocks();
    wing.block(side * .112, 0, -.057, .245, .069, .283, mist);
    wing.block(side * .269, .016, -.138, .183, .061, .204, steel);
    wing.block(side * .377, .037, -.201, .13, .046, .153, navy);
    return wing.part(bird, 'Wing', .134 * side, .274, -.024);
  });
  function flap(wingBeat: number) {
    for (const [i, wing] of wings.entries()) wing.rotation.z = sides[i] * wingBeat;
  }
  return { bird, flap };
}

export function lawnGull(parent: THREE.Group) {
  const { bird, flap } = gull(parent);
  return (t: number, returned: boolean) => {
    const travel = returned ? 1 : ease(t, .29, 3.32);
    const lift = Math.sin(travel * Math.PI);
    // Fly under the bunting, then flare in the open air over the microphone.
    const arc = lift * (.22 + .39 * ease(travel, .8, .94));
    bird.position.set(2.19 + .33 * travel + lift * .88, 1.36 + .25 * travel + arc, 1.39 + travel * 3.38);
    bird.rotation.y = -1.25 * travel;
    bird.scale.setScalar(.75 + .45 * travel);
    flap(-1.16 + lift * (1.12 + .95 * Math.sin(t * 21)));
  };
}

export function gulls(parent: THREE.Group, reduced: boolean) {
  const { bird, flap } = gull(parent);
  const others = sides.map(a => ({ ...gull(parent), a }));
  const felt = new Blocks();
  felt.block(0, .022, 0, .731, .052, .512, ink);
  felt.block(0, .053, 0, .708, .043, .483, ochre);
  felt.block(0, .16, 0, .491, .205, .387, wine);
  felt.block(0, .128, 0, .512, .074, .411, navy);
  felt.block(.102, .128, .212, .054, .066, .033, gold);
  const hat = felt.part(parent, 'Runaway hat');
  const sleeper = new THREE.Vector3(3.774, 2.797, SLEEPER_Z - .046);
  const sill = new THREE.Vector3(3.631, 2.132, SLEEPER_Z + .468);
  const mic = new THREE.Vector3(-.927, 1.644, SHOW.band.z + .653);
  const dance = new THREE.Vector3(-.29, 1.99, 10.24);
  const turn = new THREE.Vector3(), roof = new THREE.Vector3(4, 4.065, 5.408);
  return (s: Score) => {
    const t = s.t, hop = reduced ? 0 : .5 - .5 * Math.cos(s.phase * Math.PI * 2);
    const visit = phrase(t, 34.35, 38, 3.02) + phrase(t, 72.46, 130.65, 2.94);
    const steal = phrase(t, 76.57, 126.72, 2.04);
    const home = ease(t, 134.18, 137.6);
    bird.position.lerpVectors(mic, sill, visit).lerp(dance, steal).lerp(sill, home);
    const perch = phrase(t, 11.4, 30.7, 1.62) + phrase(t, 41.37, 69.1, 1.62);
    bird.position.lerp(roof, perch);
    bird.position.y += Math.sin(perch * Math.PI) * 1.05;
    const flight = Math.sin(Math.PI * Math.max(visit, home)) + Math.sin(Math.PI * steal);
    bird.position.y += flight * 1.32 + steal * (.435 + s.solo * (.25 + .37 * hop));
    bird.position.z += steal * Math.sin(.61 * t) * 1.334;
    bird.rotation.y = -.48 - (visit + home) * 1.35 + steal * .72 * Math.sin(t * 3);
    bird.rotation.z = .1 * s.solo * Math.sin(s.beat * Math.PI);
    flap(-1.18 + Math.max(flight, steal, Math.sin(perch * Math.PI)) * (1.09 + .93 * Math.cos(s.beat * Math.PI * 2)));
    turn.set(bird.position.x, bird.position.y + .594, bird.position.z);
    const take = phrase(t, 74.66, 128.64, .42);
    hat.position.lerpVectors(sleeper, turn, take);
    hat.rotation.y = -Math.PI / 2 + take * (bird.rotation.y + Math.PI / 2);
    hat.rotation.x = -.09 * take;
    hat.scale.z = .28 + .72 * take;
    hat.visible = litWindows(t, true) === 10;
    for (const { bird: pal, flap: wave, a } of others) {
      pal.visible = s.solo > 0;
      pal.position.set(.19, 2 + (1 - s.solo) * 4 + hop * .371, 10.58 + 2.68 * a);
      pal.rotation.y = -Math.PI / 2 - a * .58;
      pal.rotation.z = a * .32 * Math.sin(Math.PI * s.beat);
      wave(.7 * Math.cos(Math.PI * s.beat) * a);
    }
  };
}
