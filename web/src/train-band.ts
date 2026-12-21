import * as THREE from 'three';
import { Blocks, colour, cream, gold, group, ink, mist, navy, ochre, orange, paper, red,
  sea, shadow, sides, steel, teal, wine, type RGB } from './train-paint';
import type { Score } from './train-score';

const skin = [0xd87b43, 0xffbf86, 0xa55332, 0xffa167, 0x72352d].map(colour);
const coats = [sea, navy, red, teal, gold];
const parts = ['Drums', 'Trombone', 'Voice', 'Trumpet', 'Bass'];

export function microphone(parent: THREE.Group, x: number, z: number, height = 1.48) {
  const m = new Blocks();
  m.cyl(0, .045, 0, .19, .075, ink, 'y', 8);
  m.block(0, height / 2, 0, .046, height, .046, navy);
  m.block(-.011, height / 2, .021, .014, height, .01, mist);
  m.block(0, height - .23, 0, .08, .085, .08, gold);
  m.block(0, height, 0, .165, .215, .15, ink);
  m.block(0, height + .012, 0, .135, .245, .13, steel);
  for (let i = -2; i <= 2; i++) m.block(0, height + .04 * i, 0, .146, .018, .16, paper);
  m.block(0, height, .085, .029, .2, .018, gold);
  m.part(parent, 'Ribbon microphone', x, 0, z);
}

function player(parent: THREE.Group, i: number, x: number, z: number) {
  const coat = coats[i], face = skin[i], lead = i === 2;
  const root = group(parent, parts[i], x, 0, z);
  root.rotation.y = [.28, .23, .1, -.24, -.46][i];
  const boots = new Blocks();
  for (const side of sides) {
    const step = side * .142;
    boots.block(step, .375, 0, .195, .64, .225, navy);
    boots.block(step, .2, 0, .207, .095, .242, lead ? gold : coat);
    boots.block(step, .082, .056, .241, .156, .388, ink);
    boots.block(step, .125, .16, .244, .054, .143, lead ? red : paper);
    boots.block(step, .029, .062, .25, .047, .4, steel);
  }
  boots.part(root, 'Two-tone shoes');
  const torso = group(root, 'Backbeat', 0, .64);
  const jacket = new Blocks();
  jacket.block(0, .26, 0, .541, .592, .34, coat);
  jacket.block(0, .44, 0, .613, .23, .35, coat);
  jacket.block(0, .244, .17, .188, .56, .028, paper);
  jacket.block(0, .38, .19, .071, .28, .04, lead ? gold : ink);
  jacket.block(0, .516, .2, .13, .085, .044, lead ? gold : red);
  jacket.block(0, .614, 0, .23, .19, .21, face);
  jacket.block(0, .026, 0, .57, .11, .37, ink);
  for (let n = 0; n < 8; n++) {
    const stripe = (n - 3.5) * .07;
    jacket.block(stripe, n % 2 ? .055 : -.001, 0, .07, .056, .376, paper);
  }
  if (lead) {
    jacket.block(0, -.098, 0, .638, .151, .4, wine);
    jacket.block(0, -.174, 0, .704, .094, .435, red);
    jacket.block(0, -.21, 0, .722, .037, .45, gold);
  }
  for (const side of sides) {
    jacket.block(.153 * side, .446, .183, .066, .143, .049, lead ? gold : mist);
    jacket.block(.101 * side, .324, .184, .067, .109, .042, lead ? gold : mist);
    jacket.block(side * .328, .379, 0, .153, .262, .285, coat);
    jacket.block(side * .328, .269, .03, .156, .093, .28, paper);
  }
  jacket.part(torso, 'Dance jacket');

  const head = group(torso, 'Head', 0, .903);
  const h = new Blocks();
  h.block(0, 0, 0, .478, .451, .415, face);
  h.block(0, -.169, 0, .381, .16, .424, face);
  const hair = i === 1 ? wine : ink;
  h.block(0, .159, -.119, .527, .264, .309, hair);
  h.block(0, .21, 0, .531, .146, .475, hair);
  h.block(-.164, .136, .19, .15, .106, .096, hair);
  for (const side of sides) {
    h.block(side * .25, -.033, .008, .081, .128, .134, face);
    h.block(side * .239, .065, .091, .049, .137, .122, hair);
    h.block(side * .104, .082, .216, .107, .031, .032, ink);
    h.block(side * .103, .018, .217, .084, .088, .036, paper);
    h.block(side * .095, .012, .242, .047, .078, .024, ink);
    if (lead) {
      h.block(side * .269, -.12, .06, .059, .093, .059, gold);
      h.block(side * .233, -.118, -.153, .138, .421, .268, ink);
    }
  }
  h.block(0, -.048, .244, .079, .063, .071, face);
  if (lead) {
    h.block(-.061, .293, -.086, .451, .153, .419, navy);
    h.block(.117, .355, -.06, .3, .198, .347, ink);
    h.block(0, .233, 0, .543, .061, .492, red);
    h.block(.241, .303, .126, .157, .148, .16, red);
    h.block(.231, .292, .214, .071, .075, .042, gold);
  } else {
    const hat = i === 1 || i === 4 ? paper : navy;
    h.block(0, .236, .019, .664, .066, .594, ink);
    h.block(0, .269, .017, .638, .061, .581, hat);
    h.block(0, .336, -.014, .466, .147, .432, hat);
    h.block(0, .31, -.014, .481, .064, .45, i === 1 ? red : gold);
    h.block(.13, .382, 0, .088, .099, .357, hat);
    if (i === 1 || i === 3) {
      h.block(0, .026, .263, .551, .041, .037, ink);
      for (const side of sides) {
        h.block(side * .118, .006, .259, .175, .115, .055, ink);
        h.block(side * .118 - .04, .03, .291, .049, .025, .013, mist);
      }
    }
  }
  if (i === 0 || i === 4) h.block(0, -.099, .236, .243, .046, .046, ink);
  h.part(head, 'Face');
  const lips = new Blocks();
  lips.block(0, 0, 0, .156, .092, .025, ink);
  lips.block(0, .033, .015, .12, .025, .012, paper);
  lips.block(0, -.032, .015, .069, .019, .012, red);
  const mouth = lips.part(head, 'Singing', 0, -.146, .226);
  const play = i === 0 ? drums(root, torso) : i === 4 ? bass(torso) :
    lead ? singer(torso) : brass(torso, i === 1, face);
  if (!i) root.scale.y = .87;
  return (s: Score, motion: number) => {
    const swing = Math.sin(Math.PI * (s.beat + .16 * i)) * motion;
    const hop = Math.sin(s.phase * Math.PI) * motion;
    const close = i === 1 || i === 3 ? s.gather : 0;
    const front = i === 1 || i === 3 ? s.solo : 0;
    torso.position.y = .635 + .068 * hop + .044 * front;
    torso.rotation.z = swing * .065; torso.rotation.x = -.085 * hop + s.pack * .28;
    root.position.x = x + (i === 1 ? 1 : -1) * close * .165;
    root.position.z = z + front * .29 + close * .13 - .16 * s.pack;
    head.rotation.y = (.19 * swing - .09) * (lead ? 1.2 : .7);
    head.rotation.x = -.14 * hop + s.pack * .25;
    mouth.scale.y = .12 + (lead ? s.lead : s.group) * 1.14;
    play(s, swing, hop);
  };
}

function singer(torso: THREE.Group) {
  const arms = sides.map(a => {
    const m = new Blocks();
    m.block(0, 0, .13, .143, .161, .356, red);
    m.block(0, 0, .29, .15, .16, .068, gold);
    m.block(0, 0, .381, .156, .176, .142, skin[2]);
    return m.part(torso, 'Hand', a * .323, .283, .072);
  });
  return (s: Score, swing: number, hop: number) => {
    arms[0].rotation.set(-.65 - s.lead * .26 + s.pack, .52, 0);
    arms[1].rotation.set(-.12 - hop * .42 - 1.5 * s.answer + s.pack, .62 + swing * .34, 0);
  };
}

// Keep a hand on the instrument while it moves. Both pivots are in the
// player's frame so this still works when the whole ship turns or heaves.
function forearm(torso: THREE.Group, side: number, face: RGB) {
  const m = new Blocks();
  m.block(0, 0, .5, .128, .136, 1, face);
  const arm = m.part(torso, 'Forearm', side * .322, .288, .055);
  const forward = new THREE.Vector3(0, 0, 1), reach = new THREE.Vector3();
  return (instrument: THREE.Object3D, hand: THREE.Vector3) => {
    reach.copy(hand).applyQuaternion(instrument.quaternion).add(instrument.position).sub(arm.position);
    arm.scale.z = reach.length();
    arm.quaternion.setFromUnitVectors(forward, reach.normalize());
  };
}

function brass(torso: THREE.Group, slide: boolean, face: RGB) {
  const m = new Blocks();
  const length = slide ? .77 : .595;
  const y = .058;
  m.block(0, 0, .103, .077, .083, .203, paper);
  m.block(0, y, length / 2, .078, .075, length, ochre);
  m.block(0, y + .014, length / 2, .059, .058, length + .016, gold);
  m.block(-.113, -.133, .414, .061, .064, .655, gold);
  m.block(-.113, -.036, .096, .061, .23, .059, gold);
  m.block(-.064, y, .096, .166, .058, .059, gold);
  for (let i = 0; i < 3; i++) {
    const width = .147 + i * .107;
    m.block(0, y, length - .08 + i * .067, width, width, .076, i === 2 ? cream : gold);
  }
  m.block(0, y, length + .099, .308, .308, .024, ochre);
  m.block(0, y, length + .119, .231, .231, .019, wine);
  m.block(0, y, length + .133, .13, .13, .019, ink);
  if (!slide) for (let k = 0; k < 3; k++) {
    m.block(-.05, -.032, .25 + k * .087, .089, .39, .05, gold);
    m.block(-.05, .16, .25 + k * .087, .107, .039, .059, paper);
  }
  const grip = new THREE.Vector3(.066, -.128, .18);
  m.block(grip.x, grip.y, grip.z, .184, .154, .151, face);
  m.block(.022, -.068, .176, .132, .111, .083, face);
  const horn = m.part(torso, slide ? 'Trombone bell' : 'Trumpet', 0, .768, .246);
  const arm = new Blocks();
  if (slide) {
    for (const dy of [-.14, -.028]) arm.block(-.115, dy, .57, .048, .041, .765, cream);
    arm.block(-.115, -.084, .952, .064, .167, .05, gold);
  }
  arm.block(-.157, -.117, .299, .148, .161, .13, face);
  const hand = arm.part(horn, slide ? 'Slide' : 'Valves');
  const left = forearm(torso, -1, face), right = forearm(torso, 1, face);
  const moving = new THREE.Vector3();
  return (s: Score, swing: number, hop: number) => {
    const reach = slide ? .15 + swing * .145 : 0;
    horn.rotation.set(-.13 - .19 * hop - s.solo * .16 + 1.16 * Math.max(s.gather, s.pack), slide ? .49 + .6 * s.solo : -.4, 0);
    horn.position.y = .768 - s.gather * .255 - s.pack * .27;
    hand.position.z = reach;
    hand.position.y = slide ? 0 : .055 * hop;
    left(horn, moving.set(-.157, -.117 + hand.position.y, .299 + reach));
    right(horn, grip);
  };
}

function bass(torso: THREE.Group) {
  const m = new Blocks();
  for (const side of sides) {
    m.block(-.224, side * .139, 0, .317, .19, .134, wine);
    m.block(-.219, side * .131, .02, .276, .156, .14, red);
    m.block(.042, side * .12, 0, .157, .104, .14, orange);
  }
  m.block(-.119, 0, 0, .612, .273, .157, red);
  m.block(-.023, 0, .08, .262, .216, .033, paper);
  m.block(.467, 0, 0, .997, .113, .109, ink);
  m.block(.93, 0, 0, .211, .161, .136, ochre);
  for (let i = 0; i < 7; i++) m.block(.162 + i * .1, 0, .064, .014, .114, .019, gold);
  for (const y of [-.04, 0, .04]) m.block(.337, y, .104, 1.285, .012, .016, cream);
  for (let i = 0; i < 4; i++) m.block(.87 + i * .05, .095, 0, .038, .061, .077, paper);
  const guitar = m.part(torso, 'Bass guitar', -.127, .203, .334);
  const fingers = new Blocks();
  fingers.block(0, 0, 0, .146, .147, .152, skin[4]);
  fingers.block(.054, 0, .04, .121, .067, .109, skin[4]);
  const hand = fingers.part(guitar, 'Offbeat', -.19, 0, .156);
  const frets = new Blocks();
  frets.block(0, 0, 0, .119, .151, .159, skin[4]);
  const fret = frets.part(guitar, 'Fretting', .542, 0, .119);
  const left = forearm(torso, -1, skin[4]), right = forearm(torso, 1, skin[4]);
  return (s: Score, swing: number, hop: number) => {
    guitar.rotation.z = .592 + .134 * swing + .58 * s.pack;
    hand.position.y = .136 * (1 - 2 * hop); fret.position.x = .542 + swing * .121;
    left(guitar, hand.position); right(guitar, fret.position);
  };
}

function drums(root: THREE.Group, torso: THREE.Group) {
  const m = new Blocks();
  m.cyl(0, .425, .575, .424, .43, wine, 'z', 12);
  for (const z of [.367, .8]) {
    m.cyl(0, .425, z, .433, .039, ink, 'z', 12);
    m.cyl(0, .425, z + .023, .383, .021, cream, 'z', 12);
  }
  m.cyl(0, .425, .844, .256, .018, red, 'z', 12);
  m.cyl(0, .425, .855, .149, .018, paper, 'z', 12);
  for (let i = 0; i < 4; i++) {
    m.at(0, .425, .87, 0, 0, i * Math.PI / 2);
    m.block(0, .206, 0, .088, .1, .02, paper);
  }
  m.at(0, 0, 0);
  for (const a of sides) {
    m.cyl(a * .377, .844, .494, .22, .24, red, 'y', 10);
    for (const y of [.714, .971]) m.cyl(a * .377, y, .494, .23, .041, paper, 'y', 10);
    m.block(.612 * a, .617, .186, .046, 1.234, .046, steel);
    m.cyl(.612 * a, .07, .186, .17, .05, ink, 'y', 8);
  }
  m.part(root, 'Kit');
  const hands = sides.map(a => {
    const arm = new Blocks();
    arm.block(0, 0, .198, .134, .138, .414, skin[0]);
    arm.block(0, .12, .47, .036, .342, .046, cream);
    arm.block(0, .273, .47, .056, .068, .067, gold);
    const hand = arm.part(torso, 'Stick', a * .314, .329, .049);
    const c = new Blocks();
    c.cyl(0, 0, 0, .261, .049, gold, 'y', 12);
    c.cyl(0, .02, 0, .128, .077, ochre, 'y', 8);
    c.block(0, .08, 0, .049, .12, .049, ink);
    return { hand, cymbal: c.part(root, 'Cymbal', .612 * a, 1.231, .186), a };
  });
  return (s: Score, swing: number, hop: number) => {
    for (const { hand, cymbal, a } of hands) {
      hand.rotation.x = -.343 + a * swing * .57 + s.pack * .62;
      hand.rotation.y = a * (.12 + .32 * hop);
      cymbal.rotation.z = a * (.13 + .168 * swing * hop);
    }
  };
}

export function band(mount: THREE.Group, reduced: boolean) {
  const stage = group(mount, 'The band', 0, .126);
  stage.rotation.y = -Math.PI / 2;
  // Leave a clear gap through to the Causeway between the brass and the lead.
  const places = [[-2.75, .036], [-1.88, -.345], [.178, .37], [1.58, -.2], [2.71, .028]];
  const members = places.map(([x, z], i) => {
    shadow(stage, x, z, 1.21, .783);
    return player(stage, i, x, z);
  });
  microphone(stage, .653, .927, 1.385);
  microphone(stage, -1.519, .395, 1.318);
  microphone(stage, 1.244, .526, 1.371);
  const riser = new Blocks();
  riser.block(0, -.07, .013, 6.91, .14, 2.295, navy);
  riser.block(0, -.057, 1.169, 6.887, .058, .02, gold);
  for (let i = 0; i < 32; i++) for (const a of sides) {
    riser.block((i - 15.5) * .214, .005, a * 1.044, .214, .009, .19, i % 2 ? ink : paper);
  }
  riser.part(stage, 'Dance floor');
  const cases = sides.map(a => {
    const m = new Blocks();
    m.block(0, .176, 0, .82, .342, .362, wine);
    for (const x of [-.297, .297]) m.block(x, .177, 0, .051, .351, .373, gold);
    m.block(0, .364, 0, .178, .067, .056, navy);
    return m.part(stage, 'Instrument case', a * 1.986, .022, .88);
  });
  return (s: Score) => {
    for (const perform of members) perform(s, reduced ? .24 : 1 - s.pack);
    for (const item of cases) {
      item.visible = s.pack > 0;
      item.scale.y = s.pack;
    }
  };
}
