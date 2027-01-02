import { DamageGroups, ownParts } from './areas/destructible';
import * as THREE from 'three';
import { Face, type Kit, v } from './site-kit';
import { intervaleHouses } from './judique-village-intervale';
import { gussieHouses } from './judique-village-gussieville';
import { mountainHouses } from './judique-village-mountain';
import { shoreHouses, wing } from './judique-village-shore';
import { highwayHouses } from './judique-village-highway';
import { buildGlendaleChurch, buildGlendaleHall } from './judique-village-glendale';
import { buildKiosk, buildShelter, lookoffItem, marshMarker } from './judique-village-lookoff';
import { artTags } from './art-tags';
import { HALL_POLE, HOUSES, YARDS, mapPoint, type House, type Item, type YardName } from './judique-village-yards';

// These small groups share the village paint material. All trim is flat, including at high detail.
type Paint = Kit<never>;
const white = 0xeeefe9, glass = 0x344555, concrete = 0x8a8983, wood = 0xb28a5e, slate = 0x505660;
function light(k: Paint, face: Face, x: number, y: number, w = 1.3, h = 1.26): void {
  k.onWall(face, x, y, w + 0.18, h + 0.18, 0, 0.04, white);
  k.onWall(face, x, y, w, h, 0.04, 0.03, glass);
  if (!k.low) {
    if (w > 1.55) for (const side of [-1, 1]) k.onWall(face, x + side * w * 0.26, y, 0.07, h, 0.07, 0.02, white);
    else k.onWall(face, x, y + 0.06, w, 0.075, 0.07, 0.02, white);
  }
}

function door(k: Paint, face: Face, x: number, y: number, colour = 0x615449): void {
  k.onWall(face, x, y + 1.09, 1.21, 2.18, 0, 0.045, white);
  k.onWall(face, x, y + 1.03, 1.03, 2.06, 0.05, 0.04, colour);
  if (!k.low) k.onWall(face, x, y + 1.48, 0.69, 0.81, 0.1, 0.02, glass);
}

function flue(k: Paint, x: number, y: number, z: number, colour = 0x965c43): void {
  k.box(0.67, 2, 0.66, x, y - 0.3, z, colour);
  if (!k.low) k.box(0.81, 0.13, 0.79, x, y + 0.74, z, 0xb3ae9f);
}

// Thin posts keep their width from the street and from the ends of a porch.
function posts(k: Paint, xs: number[], z: number, top: number, colour: number, width = 0.16, base?: number): void {
  const front = new Face('z+', z);
  for (const x of xs) {
    const y = base ?? k.ground(x, z) - 0.25;
    k.onWall(front, x, (top + y) / 2, width, top - y, 0, 0, colour);
    k.onWall(new Face('x-', x), z, (top + y) / 2, width, top - y, 0, 0, colour);
  }
}

function deck(k: Paint, x: number, z: number, width: number, depth: number, height: number, timber = wood): void {
  const a = x - width / 2, b = x + width / 2, front = z + depth;
  if (height > 0.85 && !k.low) {
    k.span(a, b, height - 0.21, height, z, front, timber);
    posts(k, [a, x, b], front - 0.1, height - 0.2, timber, 0.17);
  } else k.grounded(a, b, z, front, height, timber, null, true);
  const rail = new Face('z+', front);
  k.onWall(rail, x + 0.5, height + 0.89, width - 1, 0.1, 0, 0.02, timber);
  if (!k.low) k.onWall(rail, x + 0.5, height + 0.16, width - 1, 0.1, 0, 0.04, timber);
  const count = k.low ? 2 : Math.ceil((width - 1) / 0.48);
  // Keep the corner posts solid. The narrow balusters share the plane of the rail.
  for (let i = 0; i <= count; i++) {
    const u = a + 1 + (width - 1) * i / count;
    if (k.low || (i > 0 && i < count)) k.onWall(rail, u, height + 0.45, 0.09, 0.91, 0, 0.02, timber);
    else k.box(0.09, 0.91, 0.09, u, height + 0.45, front, timber);
  }
  if (!k.low) {
    for (const u of [a, b]) k.box(0.09, 0.11, depth, u, height + 0.89, z + depth / 2, timber);
    k.box(0.1, 0.91, 0.1, a, height + 0.45, front, timber);
  }
}

function steps(k: Paint, x: number, z: number, height: number, colour = concrete): void {
  const count = k.low ? 2 : Math.max(2, Math.round(height / 0.2));
  for (let i = 0; i < count; i++) k.grounded(x - 0.63, x + 0.63, z + i * 1.2 / count, z + (i + 1) * 1.2 / count,
    height * (count - i) / count, colour, null, true);
}

// A shed dormer with a short sloping cap and two cheeks meeting the main roof.
function dormer(k: Paint, half: number, z: number, y: number, top: number, back: number, colour: number): void {
  k.span(-half, half, y, top, 0, z, white);
  const depth = z + 0.3, rise = back - top;
  k.box(2 * half + 0.55, 0.18, Math.hypot(depth, rise), 0, (top + back) / 2, depth / 2, colour, { rx: Math.atan2(rise, depth) });
  for (const x of [-half, half]) k.facet([v(x, top, z), v(x, back, 0), v(x, top, 0)], white);
  const face = new Face('z+', z);
  for (const x of half > 3 ? [-3.55, -1.18, 1.18, 3.55] : [0]) light(k, face, x, top - 0.9, 1.08, 1.16);
}

const plainEnds = new Set<House>(['pondShed', 'bankHouse', 'redDoor', 'shoreGarage', 'shoreSteps', 'birchMobile', 'cedarGarage', 'oldGable', 'whiteSteps', 'corner', 'northMobile', 'southMobile', 'hillsdale', 'hillShed', 'serviceShop', 'doubleGarage', 'redGarage', 'longHouse', 'gableEnd', 'musicAnnex']);
function shell(k: Paint, id: House, wall: number, roof: number, base: number, eave: number, ridge: number,
  footing = concrete, hip = false): Face {
  const p = HOUSES[id];
  // On the Hillsdale slope the thresholds are above the centre of the surveyed footprint.
  k.at(p, id === 'hillsdale' ? 0.5 : id === 'split' ? 0.2 : 0);
  const [a0, a1, z0, w] = p.rects[0];
  k.grounded(a0, a1, z0, w, base, footing, null, 'sides');
  // Four walls, with the foundation below and roof above already closing the shell.
  for (const z of [z0, w]) k.onWall(new Face(z < 0 ? 'z-' : 'z+', z), 0, (base + eave) / 2, a1 - a0, eave - base, 0, 0, wall);
  k.roof({ a0, a1, w, eave, rise: ridge - eave, alongX: true, hip0: hip, hip1: hip,
    color: roof, over: 0.35, tex: null, fascia: white, rake: !k.low });
  for (const x of [a0, a1]) {
    const end = x < 0 ? new Face('x-', x) : new Face('x+', x);
    k.onWall(end, 0, (base + eave) / 2, w - z0, eave - base, 0, 0, wall);
    if (!hip) k.gable(end, 0, w, eave, ridge - eave, wall);
    if (!plainEnds.has(id)) {
      light(k, end, 0, eave - 1.23, 1.05, 1.14);
      if (!hip && ridge - eave >= 2.6) light(k, end, 0, eave + 0.88, 0.88, 1.04);
    }
  }
  const rear = new Face('z-', z0);
  if (!k.low && id !== 'serviceShop') for (const x of [-a1 * 0.63, 0, a1 * 0.63]) light(k, rear, x, eave - 1.32);
  return new Face('z+', w);
}

function splitEntry(k: Paint, id: 'split' | 'greenRoof'): void {
  const green = id === 'greenRoof';
  const face = shell(k, id, white, green ? 0x366e68 : slate, 1.36, 4.14, 5.86, 0xa5a5a0);
  for (const [x, width] of [[-4.6, 2.93], [2.15, 1.42], [5.21, 1.42]]) {
    light(k, face, x, 2.78, width, 1.39);
    light(k, face, x, 0.84, 1.26, 0.54);
  }
  const x = green ? -1.3 : -0.57;
  k.onWall(face, x, 2.12, 2.05, 3.8, 0, 0.03, 0xc3c6c5);
  door(k, face, x, 0.53, 0xdde0df);
  light(k, face, x, 3.38, 1.2, 0.88);
  steps(k, x, face.at0, 0.52);
  flue(k, green ? -5.45 : 3.66, 5.86, -1.15, green ? 0x96614c : 0x705952);
}

const roadside: Partial<Record<House, (k: Paint) => void>> = { ...highwayHouses, ...shoreHouses, ...mountainHouses, ...gussieHouses, ...intervaleHouses };

function buildHouse(k: Paint, id: House): void {
  const draw = roadside[id];
  if (draw) {
    k.at(HOUSES[id], 0);
    draw(k);
    return;
  }
  switch (id) {
    case 'marshKiosk':
      k.at(HOUSES[id], 0);
      buildKiosk(k);
      break;
    case 'marshShelter':
    case 'shelter':
      k.at(HOUSES[id], 0);
      buildShelter(k);
      break;
    case 'glendaleChurch':
      k.at(HOUSES[id], 0);
      buildGlendaleChurch(k);
      break;
    case 'glendaleHall':
      k.at(HOUSES[id], 0);
      buildGlendaleHall(k);
      break;
    case 'fieldShed': {
      k.at(HOUSES[id], 0);
      const red = 0xa83436, weathered = 0x7c7b75;
      k.grounded(-3.4, 3.4, -2.9, 2.9, 2.91, weathered, null, 'sides');
      k.roof({ a0: -3.4, a1: 3.4, w: 2.9, eave: 2.91, rise: 1.14, alongX: true,
        color: 0x4c4f52, over: .24, tex: null, fascia: white, rake: true });
      const front = new Face('x-', -3.4);
      k.gable(front, 0, 2.9, 2.91, 1.14, red);
      k.gable(new Face('x+', 3.4), 0, 2.9, 2.91, 1.14, weathered);
      k.onWall(front, 0, 1.36, 5.8, 3.1, 0, .03, red);
      k.onWall(front, 0, 1.18, 2.83, 2.36, .04, .04, white);
      if (!k.low) for (const y of [.59, 1.18, 1.77]) k.onWall(front, 0, y, 2.8, .04, .09, .02, 0xb9bec2);
      const side = new Face('z+', 2.9);
      k.onWall(side, -1.9, 1.04, .98, 2.08, 0, .04, 0xbabdb8);
      if (!k.low) for (let u = -.92; u <= 3.3; u += .41) k.onWall(side, u, 1.42, .044, 2.84, 0, .025, 0x665f5a);
      break;
    }
    case 'loopHouse': {
      // The dark upper storey has white window trim and a projecting centre bay.
      const upper = 0x535955, cap = 0x676768;
      const front = shell(k, id, upper, cap, .51, 5.72, 7.69, concrete, true);
      for (const z of [-5.55, 5.55]) {
        const face = new Face(z < 0 ? 'z-' : 'z+', z);
        k.onWall(face, 0, 1.82, 17, 2.62, 0, .02, white);
      }
      for (const x of [-8.5, 8.5]) {
        const end = new Face(x < 0 ? 'x-' : 'x+', x);
        k.onWall(end, 0, 1.82, 11.1, 2.62, 0, .02, white);
        light(k, end, 0, 1.96, 1.14, 1.44);
      }
      for (const x of [-6.56,-3.92,3.92,6.56]) {
        light(k, front, x, 1.96, 1.14, 1.44);
        light(k, front, x, 4.41, 1.05, 1.26);
      }
      k.grounded(-2.45,2.45,5.55,7.16,3.13,white,null,'sides');
      k.span(-2.45,2.45,3.13,5.7,5.55,7.16,upper);
      const entry = new Face('z+',7.16);
      k.gable(entry, 0, 2.45, 5.7, 1.79, upper);
      k.roof({ a0:.8, a1:7.16, w:2.45, eave:5.7, rise:1.79, alongX:false,
        color:cap, over:.23, tex:null, fascia:white, rake:!k.low });
      light(k, entry, 0, 4.44, 1.28, 1.29);
      door(k, entry, 0, .5);
      steps(k,0,7.16,.5);
      break;
    }
    case 'moidartField': {
      k.at(HOUSES.moidartField,0);
      const [r,side] = HOUSES.moidartField.rects;
      const front = wing(k,r,false,.6,3.49,1.79,0x55565a,0x9299a0);
      light(k,front,-1,1.93,1.25,1.31);
      const gable = new Face('x+',r[1]);
      for(const u of [-4.54,-1.42,2.34]) light(k,gable,u,1.96,1.08,1.22);
      const lower = wing(k,side,false,.26,3.16,1.94,0x504e49,slate);
      for(const u of [-10.92,-7.96,-5.6]) light(k,lower,u,1.83,1.06,1.3);
      break;
    }
    case 'upperBlue': {
      const front=shell(k,id,0x6a7988,0x747779,.54,3.39,7.11);
      light(k,front,-3.41,1.91,2.07,1.12);
      door(k,front,1.45,.54,white);
      const end = new Face('x+',5.85);
      light(k,end,0,5.14,1.49,1.61);
      const [,porch]=HOUSES.upperBlue.rects;
      k.grounded(...porch,.49,wood,null,true);
      k.box(2,.14,7.94,6.74,3.22,0,slate,{rz:-.16});
      for(const z of [-3.57,0,3.57]) k.box(.19,2.64,.19,7.39,1.74,z,white);
      break;
    }
    case 'pondShed': {
      const face = shell(k, id, 0xc9c4ae, 0x766e61, .2, 2.87, 4.31);
      k.onWall(face, -1.28, 1.26, 3.8, 2.5, .02, .04, white);
      light(k, face, 2.42, 1.58, 1.12, .93);
      break;
    }
    case 'upperShed': {
      const face=shell(k,id,0x9ca3aa,slate,.27,2.47,3.87);
      k.onWall(face,0,1.21,3.28,2.4,.02,.04,white);
      break;
    }
    case 'bankHouse': {
      // Raised foundation on the downhill wall, pale siding and paired flues.
      const front = shell(k, id, 0xe2dfc5, 0x865549, 1.62, 4.46, 5.85, 0x918e82);
      for (const x of [-4.28,.55,2.48,4.33]) {
        light(k, front, x, 3.06, x < 0 ? 1.96 : 1.06, 1.45);
        if (!k.low) for (const d of [-1,1]) k.onWall(front, x+d*(x<0?1.23:.78),3.06,.31,1.54,0,.04,0x3d4b50);
      }
      for (const x of [-4.28,.55,4.33]) light(k, front, x, .91, 1.34, .58);
      door(k,front,-1.4,.66,white);
      steps(k,-1.4,front.at0,.66);
      const end = new Face('x+',6.2);
      door(k,end,0,1.03,white);
      k.onWall(end,0,5.21,.49,.51,.015,.031,slate);
      const [, , landing, stair] = HOUSES.bankHouse.rects;
      k.grounded(...landing,1.03,wood,null,true);
      k.grounded(...stair,.47,wood,null,true);
      for (const side of [-1,1]) {
        k.box(.11,.97,.11,7.61,1.5,side,wood);
        k.box(1.48,.1,.11,6.96,1.93,side,wood);
      }
      flue(k,2.38,5.92,0,0x734d3e);
      k.box(.27,1.54,.27,1.47,5.73,.52,0xb9b8ad);
      break;
    }
    case 'bankGarage': {
      const front = shell(k, id, 0xddcea9, slate, .17, 2.65, 3.89);
      k.onWall(front,0,1.18,5.49,2.36,0,.06,white);
      k.onWall(front,0,1.12,5.18,2.24,.07,.03,0xc7bdab);
      if (!k.low) for (const y of [.6,1.16,1.72]) k.onWall(front,0,y,5.16,.04,.11,.02,0x8e897d);
      break;
    }
    case 'redDoor': {
      const siding = 0x815653, top = 0x706866;
      const side = shell(k, id, siding, top, .34, 4.77, 7.44);
      light(k, side, .89, 1.9, 1.49, 1.86);
      light(k, side, .89, 4.06, .69, .45);
      const end = new Face('x+', 4.2);
      for (const u of [-.91, .91]) light(k, end, u, 4.71, 1.12, 1.65);
      k.onWall(end, 0, 6.25, .44, .44, 0, .05, white, Math.PI / 4);
      const back = new Face('x-', -4.2);
      light(k, back, 0, 4.75, 1.18, 1.53);
      k.grounded(4.2, 7.15, -3.64, 3.64, 2.69, 0x71615c, null, 'sides');
      for (const z of [-3.64, 3.64]) {
        const wall = [v(4.2, 2.69, z), v(7.15, 2.69, z), v(4.2, 3.28, z)];
        k.facet(z > 0 ? wall : wall.reverse(), 0x71615c);
      }
      // The lean-to roof runs down from the gable. A little entrance roof faces the side road.
      k.box(3.53, .17, 7.79, 5.83, 2.98, 0, slate, { rz: -.183 });
      k.onWall(new Face('x+', 7.15), 0, 2.06, .96, .91, 0, .05, white);
      k.onWall(new Face('x+', 7.15), 0, 2.06, .79, .74, .05, .04, glass);
      door(k, new Face('z+', 3.64), 5.34, .26, 0xb22b29);
      k.grounded(4.42, 6.26, 3.64, 4.95, .24, wood, null, true);
      k.roof({ a0: 3.5, a1: 4.95, c: 5.34, w: .91, eave: 2.5, rise: .36,
        alongX: false, color: slate, over: .16, fascia: white, rake: !k.low, tex: null });
      posts(k, [4.47, 6.21], 4.87, 2.5, white, .11, .23);
      k.grounded(-5.98, -4.2, -3.06, 3.06, .67, wood, null, true);
      k.box(2.26, .16, 6.59, -5.25, 3.08, 0, slate, { rz: .19 });
      for (const z of [-2.98, .02, 2.98]) k.span(-5.96, -5.81, .65, 3, z - .075, z + .075, white);
      if (!k.low) flue(k, 1.2, 7.34, .44, 0x5d5e62);
      break;
    }
    case 'boardShed': {
      k.at(HOUSES[id], 0);
      k.grounded(-2.325, 2.325, -1.525, 1.525, 2.2, 0x777069, null, 'sides');
      k.onWall(new Face('z-', -1.525), 0, 2.46, 4.65, .52, 0, 0, 0x777069);
      for (const x of [-2.325, 2.325]) {
        const wall = [v(x, 2.2, 1.525), v(x, 2.2, -1.525), v(x, 2.72, -1.525)];
        k.facet(x > 0 ? wall : wall.reverse(), 0x777069, null, v(0, 0, 1));
      }
      k.box(5.02, .16, 3.44, 0, 2.49, 0, 0x888a82, { rx: .16 });
      const face = new Face('z+', 1.525);
      k.onWall(face, .83, 1.41, 1.32, .72, 0, .05, 0x464842);
      k.onWall(face, -1.26, .98, 1.31, 1.96, 0, .05, 0x696058);
      if (!k.low) {
        for (let x = -2.2; x < 2.325; x += .28) k.onWall(face, x, 1.11, .038, 2.22, 0, .024, 0x534c48);
        k.onWall(face, .83, 1.41, .066, .72, .05, .04, wood);
      }
      break;
    }
    case 'shoreGarage': {
      const side = shell(k, id, 0x6e7074, slate, .16, 3.23, 4.64);
      const front = new Face('x+', 4.2);
      for (const x of [-1.74, 1.74]) {
        k.onWall(front, x, 1.39, 3.24, 2.78, 0, .05, 0x444b51);
        k.onWall(front, x, 1.31, 3.04, 2.62, .06, .05, white);
        if (!k.low) for (const y of [.69, 1.36, 2.04]) k.onWall(front, x, y, 3, .045, .11, .02, 0xb4b6ba);
      }
      door(k, new Face('z-', -side.at0), -2.53, .09, white);
      break;
    }
    case 'shoreCamper': {
      k.at(HOUSES.shoreCamper, 0);
      k.grounded(-5.2, 5.2, -1.525, 1.525, 2.68, white, null, true);
      const side = new Face('z+', 1.525);
      for (const x of [-3.4, -.55, 2.84]) k.onWall(side, x, 1.8, 1.45, .75, 0, .04, glass);
      k.onWall(side, 0, .94, 10.4, .22, 0, .04, 0x767e87);
      k.box(1.98, .24, .85, -1.2, 2.8, 0, white);
      deck(k, 0, 1.525, 10.2, 3.275, .79, 0x948673);
      // Square open shelter at the end of the deck.
      k.grounded(3.3, 6.7, 4.8, 8.2, .69, wood, null, true);
      for (const z of [5, 8]) posts(k, [3.5, 6.5], z, 3.05, wood, .12, .69);
      for (const [x,z,u,t] of [[3, 4.5, 7, 4.5], [7, 4.5, 7, 8.5], [7, 8.5, 3, 8.5], [3, 8.5, 3, 4.5]]) {
        k.facet([v(x, 3, z), v(u, 3, t), v(5, 3.8, 6.5)], glass);
      }
      break;
    }
    case 'shoreSteps': {
      const blue = 0x5c7087;
      const face = shell(k, id, blue, slate, 1.54, 4.39, 6.19, 0xa59f93);
      for (const x of [-4.55, 4.56]) {
        light(k, face, x, 2.94, 1.17, 1.48);
        light(k, face, x, .92, 1.22, .63);
        if (!k.low) for (const s of [-1,1]) k.onWall(face, x + s * .88, 2.94, .39, 1.58, 0, .05, white);
      }
      k.roof({ a0: .94, a1: 4.56, w: 2.43, eave: 4.39, rise: 1.29, over: .25, alongX: false,
        color: slate, tex: null, fascia: white, rake: !k.low });
      k.gable(new Face('z+', 4.46), 0, 2.43, 4.39, 1.29, blue);
      door(k, face, 1.38, 1.54, white);
      light(k, face, -.91, 2.88, 2, 1.46);
      deck(k, .1, 4.4, 5, 2.1, 1.54);
      const count = k.low ? 3 : 7;
      for (let i = 0; i < count; i++) {
        k.grounded(-4.6 + 2.2 * i/count, -4.6 + 2.2 * (i+1)/count, 4.7, 6.1, 1.54 * (i+1)/count, wood, null, true);
      }
      for (const z of [4.72,6.08]) k.box(2.73, .085, .11, -3.5, 1.77, z, wood, { rz: .56 });
      posts(k, [-4.55], 6.08, 1.13, wood);
      break;
    }
    case 'redPorch': {
      const face = shell(k, id, 0x983d34, 0x655b56, 0.42, 5.53, 8.47);
      k.roof({ a0: 0, a1: 5, w: 2.24, eave: 5.54, rise: 1.78, over: 0.19, alongX: false, color: slate, tex: null, fascia: white, rake: true });
      const peak = new Face('z+', 5);
      k.gable(peak, 0, 2.24, 5.54, 1.78, 0xa34739);
      k.onWall(peak, 0, 4.56, 4.48, 2, 0, 0, 0xa34739);
      light(k, peak, 0, 4.63, 1.69, 1.35);
      door(k, face, 0, 0.47, white);
      for (const x of [-4.87, 4.87]) {
        light(k, face, x, 4.52, 1.56);
        light(k, face, x, 1.89, 2.48);
      }
      k.grounded(-7.4, 7.4, 4.75, 6.87, 0.42, white, null, true);
      k.box(15.2, 0.16, 2.72, 0, 3.02, 5.83, 0x5b5551, { rx: 0.17 });
      posts(k, [-7.21, -3.75, -1.13, 1.13, 3.75, 7.21], 6.76, 2.9, white, 0.15, 0.42);
      for (const s of [-1, 1]) k.onWall(new Face('z+', 6.79), s * 4.19, 1.34, 6.08, 0.13, 0, 0.07, white);
      k.grounded(7.4, 15.65, -4.75, 4.75, 3.49, 0x973d32, null, true);
      k.roof({ a0: 7.4, a1: 15.65, w: 4.75, eave: 3.49, rise: 2.31, over: 0.35, alongX: true, color: slate, tex: null, fascia: white, rake: true });
      const end = new Face('x+', 15.65);
      k.gable(end, 0, 4.75, 3.49, 2.31, 0x973d32);
      k.onWall(end, 0, 1.43, 7.4, 2.86, 0, 0.08, 0xd5ccc2);
      light(k, end, 0, 4.22, 0.68, 0.69);
      for (const x of [9.1, 12.66]) light(k, face, x, 1.95, 1.12);
      break;
    }
    case 'secondLane': {
      const face = shell(k, id, 0x5e6469, slate, 0.65, 3.52, 6.75);
      for (const x of [-6.57, -2.29, 1.53, 5.7]) light(k, face, x, 1.96, 1.5, 1.43);
      door(k, face, -0.38, 0.64, white);
      k.grounded(-3.6, 2.64, 5.75, 7.8, 0.62, wood, null, true);
      k.box(7.15, 0.19, 2.72, -0.48, 3.08, 6.81, slate, { rx: 0.18 });
      posts(k, [-3.46, 2.5], 7.61, 2.97, white, 0.18, 0.61);
      break;
    }
    case 'cedarGarage': {
      const face = shell(k, id, 0x944c35, slate, 0.19, 3.04, 4.9);
      const end = new Face('x+', 4.65);
      k.onWall(end, 0, 1.23, 5.45, 2.46, 0, 0.03, white);
      k.onWall(end, 0, 1.19, 5.21, 2.38, 0.05, 0.03, 0x9a5b3d);
      light(k, face, 2.7, 1.76, 1.18);
      break;
    }
    case 'highLawn': {
      const wall = 0xabaeab, roof = 0x62676b;
      const front = shell(k, id, wall, roof, .66, 5.89, 8.09);
      for (const x of [-4.85, -2.33]) {
        light(k, front, x, 4.46, 1.17, 1.49);
        light(k, front, x, 1.97, 1.45, 1.39);
      }
      // Front gable. Extend its ridge into the taller pitched roof.
      k.grounded(-1.03, 4.43, 5, 7.06, 5.52, wall, null, 'sides');
      k.roof({ a0: .71, a1: 7.06, w: 2.73, c: 1.7, eave: 5.52, rise: 1.74,
        alongX: false, color: roof, tex: null, over: .23, fascia: white, rake: !k.low });
      const bay = new Face('z+', 7.06);
      k.gable(bay, 1.7, 2.73, 5.52, 1.74, wall);
      light(k, bay, 1.7, 4.45, 1.94, 1.37);
      light(k, bay, 2.52, 2.02, 2.18, 1.43);
      door(k, bay, .37, .48, 0x595b56);
      const wing = new Face('z+', 4.52);
      k.grounded(6.15, 14.17, -4.8, 4.52, 3.03, 0xc2c0b5, null, 'sides');
      k.roof({ a0: 6.08, a1: 14.17, w: 4.66, c: -.14, eave: 3.03, rise: 2.04, alongX: true,
        color: 0x686865, tex: null, over: .29, fascia: white, rake: !k.low });
      k.gable(new Face('x+', 14.17), -.14, 4.66, 3.03, 2.04, wall);
      for (const x of [8, 11.47]) light(k, wing, x, 1.78, 1.46, 1.13);
      flue(k, 8.4, 5.78, .66, 0xb9b2a7);
      break;
    }
    case 'cedarHome': {
      const face = shell(k, id, 0xa35b3d, 0x675f58, 0.57, 3.23, 6.14);
      for (const x of [-7.8, -1.34, 2.29, 7.95]) light(k, face, x, 1.99, 1.6);
      door(k, face, -4.56, 0.55, white);
      k.grounded(-11.25, 0, -8.3, -5.7, 3.08, 0x8a4934, null, true);
      k.box(11.71, 0.15, 3.4, -5.63, 3.4, -6.96, 0x635958, { rx: -0.25 });
      for (const x of [1.6, 5.3, 9.3]) light(k, new Face('z-', -8.3), x, 1.83);
      break;
    }
    case 'oldGable': {
      const face = shell(k, id, 0xd5d1c4, slate, 0.32, 3.48, 6.5, 0x7d766a);
      const end = new Face('x+', 4.35);
      light(k, end, 0.27, 4.48, 0.96, 1.2);
      light(k, end, -1.05, 1.81, 0.94, 1.41);
      door(k, end, 0.97, 0.14, 0x645043);
      for (const x of [-2.6, 1.74]) light(k, face, x, 1.68);
      break;
    }
    case 'whiteSteps': {
      const face = shell(k, id, 0xeeeae4, 0x90837a, 0.55, 3.01, 3.64, 0xc6c3bb);
      for (const x of [-5.48, -2.67, -0.15, 2, 6.13]) light(k, face, x, 2, x < 2 ? 0.79 : 1.2, 0.97);
      door(k, face, 3.79, 0.57, 0x9a7d6c);
      for (const u of [-1.36, 0, 1.36]) light(k, new Face('x+', 7.7), u, 1.85, 0.99, 1.21);
      k.grounded(0.23, 4.75, 2.55, 4.27, 0.55, white, null, true);
      posts(k, [0.33, 1.56, 2.99, 4.65], 4.22, 1.52, white, 0.11, 0.54);
      k.box(2.9, 0.1, 0.11, 1.66, 1.51, 4.23, white);
      steps(k, 3.83, 4.27, 0.55, white);
      break;
    }
    case 'shortDeck': case 'raisedPorch': case 'narrowPorch': {
      const wide = id === 'shortDeck', end = id === 'narrowPorch';
      const face = shell(k, id, wide ? 0xa3a5aa : 0xe3e5df, slate, 0.68, 3.25, 4.62);
      door(k, face, -1.18, 0.68, white);
      light(k, face, -3.5, 1.89, wide ? 2.07 : 1.43, 1.54);
      light(k, face, 1.31, 2.17, 1.14, 0.94);
      light(k, face, 3.92, 2.17, 1.22, 0.94);
      const [lo, hi, back, z] = HOUSES[id].rects[1];
      k.grounded(lo, hi, back, z, 0.68, end ? concrete : wood, null, true);
      k.onWall(new Face('z+', z), (lo + hi) / 2, 1.55, hi - lo, 0.09, 0, 0.11, white);
      for (const x of [lo, (lo + hi) / 2, hi]) k.onWall(new Face('z+', z), x, 1.12, 0.11, 0.89, 0, 0.1, white);
      break;
    }
    case 'highEntry': case 'stairEntry': case 'shrubLawn': {
      const oneStorey = id === 'shrubLawn', stair = id === 'stairEntry';
      const face = shell(k, id, oneStorey ? 0xd4cfbc : white, oneStorey ? 0x8d9698 : slate, oneStorey ? 0.51 : 1.64,
        oneStorey ? 3.06 : 4.26, oneStorey ? 4.58 : 5.88);
      const x = stair ? 0.37 : -0.99;
      door(k, face, x, oneStorey ? 0.52 : 0.94, stair ? 0x786a60 : white);
      for (const u of [-3.32, 2.45]) {
        light(k, face, u, oneStorey ? 1.85 : 2.94, u > 0 ? 1.65 : 1.22, 1.44);
        if (!oneStorey) light(k, face, u, 0.91, 1.48, 0.71);
      }
      steps(k, x, face.at0, oneStorey ? 0.52 : 0.94, wood);
      break;
    }
    case 'northMobile': case 'southMobile': {
      const north = id === 'northMobile';
      const face = shell(k, id, north ? 0xe4e3df : 0xd5d7d0, 0x777d82, 0.51, 3.09, 3.98, 0xb3b6ae);
      light(k, new Face('x+', HOUSES[id].rects[0][1]), 0, 1.89, north ? 2.19 : 1.34, 1.34);
      for (const x of [-8.8, -2.27, 1.4, 4.8, 8]) light(k, face, x, 1.88, 1.14, 1.03);
      door(k, face, -5.85, 0.52, white);
      if (north) deck(k, -5.2, face.at0, 5.6, 1.92, 0.53, 0xb9ad99);
      else {
        k.grounded(-8.6, -2, -4.42, -2.575, 0.64, wood, null, true);
        k.box(6.6, 0.12, 0.1, -5.3, 1.48, -4.4, wood);
        posts(k, [-8.48, -5.3, -2.09], -4.4, 1.515, wood, 0.12, 0.61);
      }
      break;
    }
    case 'redGable': {
      // Across the field at the south bend. The high end faces Keltic Drive.
      const front = new Face('z-', -5.2), shingle = 0x363b43;
      k.at(HOUSES.redGable, 0.1);
      k.grounded(-4.4, 4.4, -5.2, 5.2, 3.63, white, null, true);
      k.gable(front, 0, 4.4, 3.63, 3.62, 0xb33e3e);
      k.gable(new Face('z+', 5.2), 0, 4.4, 3.63, 3.62, white);
      k.roof({ a0: -5.2, a1: 5.2, w: 4.4, alongX: false, eave: 3.63, rise: 3.62, over: 0.33,
        color: shingle, fascia: white, rake: true, tex: null });
      for (const x of [-1.35, 1.35]) light(k, front, x, 4.64, 0.92, 1.03);
      light(k, front, 2.48, 1.87, 0.87, 1.08);
      for (const u of [-2.9, 2.9]) light(k, new Face('x+', 4.4), u, 1.78, 0.89, 1.37);
      k.grounded(-12.25, -4.4, -3.15, 3.65, 3.2, 0xe1e2d9, null, true);
      k.gable(new Face('x-', -12.25), 0.25, 3.4, 3.2, 2.62, 0xe1e2d9);
      k.roof({ a0: -12.25, a1: -1.5, c: 0.25, w: 3.4, alongX: true, eave: 3.2, rise: 2.62, over: 0.25,
        color: shingle, fascia: white, tex: null });
      light(k, new Face('z-', -3.15), 8.61, 1.65, 0.83, 1.38);
      break;
    }
    case 'southCorner': {
      const face = shell(k, id, 0xbeb5a7, 0x786960, 0.73, 3.76, 5.66);
      light(k, face, 4.22, 2.05, 3.07, 1.56);
      door(k, face, 0.43, 0.53, white);
      steps(k, 0.37, 5.25, 0.53, wood);
      const front = new Face('z+', 7.35);
      k.grounded(-7.35, -0.62, 5.25, 7.35, 1.42, concrete, null, true);
      k.span(-7.35, -0.62, 1.42, 5.06, 5.25, 7.35, 0xbeb5a7);
      k.roof({ a0: 0.8, a1: 7.35, c: -3.985, w: 3.365, eave: 5.06, rise: 1.26, alongX: false, over: 0.28, color: slate, tex: null, fascia: white, rake: true });
      k.gable(front, -3.985, 3.365, 5.06, 1.26, 0xbeb5a7);
      for (const x of [-5.87, -2.04]) {
        light(k, front, x, 3.34, 1.1, 1.55);
        light(k, front, x, 0.89, 1.22, 0.73);
      }
      break;
    }
    case 'hillShed': {
      shell(k, id, white, slate, 0.12, 2.78, 4.19);
      k.onWall(new Face('x+', 4.6), 0, 1.1, 3.42, 2.2, 0.11, 0.03, 0xdcdcd6);
      break;
    }
    case 'hillsdale': {
      const face = shell(k, id, 0xd7dbdd, 0x676b6e, 0.72, 3.53, 5.66, 0xa1a09b);
      for (const x of [-0.9, 3.57, 8.81]) light(k, face, x, 2.32, 1.12, 1.05);
      door(k, face, 6.95, 0.74, 0xa97357);
      steps(k, 6.95, 4.95, 0.74, wood);
      const gable = new Face('z+', 6.9);
      k.grounded(-10.5, -3, 4.95, 6.9, 3.52, 0xd7dbdd, null, true);
      k.roof({ a0: 0.41, a1: 6.9, c: -6.75, w: 3.75, eave: 3.53, rise: 2.01, alongX: false, over: 0.29, tex: null, color: slate, fascia: white, rake: true });
      k.gable(gable, -6.75, 3.75, 3.52, 2.02, 0xd7dbdd);
      light(k, gable, -8.36, 2.21, 2.04, 1.22);
      door(k, gable, -5.31, 0.75, 0x9e664e);
      k.box(2.56, 0.19, 1.25, -5.31, 3.04, 7.32, slate, { rx: 0.15 });
      posts(k, [-6.21, -4.42], 7.8, 2.9, white, 0.12);
      steps(k, -5.31, 6.9, 0.75, white);
      for (const z of [-2.68, 2.59]) light(k, new Face('x+', 10.5), z, 2.15, 0.9, 0.89);
      break;
    }
    case 'hillGable': {
      const face = shell(k, id, 0xe9e5d8, 0x807665, 0.33, 3.67, 6.67);
      k.grounded(-7.9, -0.5, 5, 7.6, 5.46, 0xe8e7e0, null, true);
      const gable = new Face('z+', 7.6);
      k.gable(gable, -4.2, 3.7, 5.46, 1.96, white);
      k.roof({ a0: -1, a1: 7.6, c: -4.2, w: 3.7, eave: 5.46, rise: 1.96, alongX: false, over: 0.24, tex: null, color: 0x807665, fascia: white, rake: true });
      k.onWall(gable, -4.25, 1.27, 5.51, 2.54, 0, 0.09, white);
      light(k, gable, -4.25, 4.17, 2.1, 1.46);
      door(k, face, 0.36, 0.47);
      for (const x of [2.45, 5.21]) light(k, face, x, 2.23);
      break;
    }
    case 'kelticGarage': case 'kelticPorch': case 'fenced': {
      const pale = id === 'kelticGarage';
      const wall = pale ? 0xdfddd3 : id === 'fenced' ? white : 0x62574e;
      const face = shell(k, id, wall, 0x625e57, 0.32, 3.25, 4.75);
      const [x0, x1, z, front] = HOUSES[id].rects[1], c = (x0 + x1) / 2, w = (x1 - x0) / 2;
      const gable = new Face('z+', front);
      k.grounded(x0, x1, z, front, 3.25, wall, null, true);
      k.gable(gable, c, w, 3.25, 1.51, wall);
      k.roof({ a0: 0.6, a1: front, c, w, eave: 3.25, rise: 1.51, alongX: false, over: 0.28, tex: null, color: 0x625e57, fascia: white, rake: true });
      k.onWall(gable, c, 1.28, 4.97, 2.56, 0, 0.07, 0x424044);
      if (!k.low) for (const y of [0.64, 1.28, 1.92]) k.onWall(gable, c, y, 4.96, 0.04, 0.08, 0.02, 0x302b32);
      door(k, face, 0.72, 0.38);
      for (const x of [3.06, 5.84]) light(k, face, x, 1.75);
      if (id === 'fenced') {
        k.box(7.16, 0.15, 2.21, 3.27, 2.86, 5.87, slate, { rx: 0.13 });
        posts(k, [0, 3.6, 6.54], 6.55, 2.75, 0x605347, 0.14);
        for (const x of [-5.39, -4.27, -3.15, -2.03]) k.onWall(gable, x, 2.1, 0.86, 0.37, 0.08, 0.02, 0x818b8d);
      } else if (!pale) {
        deck(k, 3.3, z, 8.26, 2, 0.36, wood);
        k.box(8.71, 0.18, 2.36, 3.3, 2.89, z + 1, slate, { rx: 0.13 });
        posts(k, [-0.71, 3.42, 7.22], z + 1.89, 2.76, wood, 0.17, 0.34);
      }
      break;
    }
    case 'bend': {
      const face = shell(k, id, 0xd1d4d1, slate, 0.94, 3.27, 4.91, 0x888583, true);
      for (const x of [-6, -0.73, 4.74]) light(k, face, x, 2.16, 1.63, 1.25);
      for (const x of [-5.73, 4.12]) light(k, face, x, 0.52, 1.03, 0.47);
      door(k, face, -2.84, 0.79);
      steps(k, -2.84, 5.15, 0.78);
      flue(k, -6.5, 4.55, -1.2);
      break;
    }
    case 'charcoal': case 'gableEnd': {
      const dark = id === 'charcoal';
      const face = shell(k, id, dark ? 0x515860 : 0xaaa9a1, 0x484e50, 0.83, 3.22, 4.86);
      for (const x of [-4.56, 2.05, 4.93]) light(k, face, x, 2.04, x < -3 ? 2.12 : 1.53, 1.1);
      door(k, face, -0.88, 0.88, 0xe1dfd4);
      deck(k, -0.23, face.at0, 3.06, 1.75, 0.82, dark ? wood : concrete);
      steps(k, -1.19, face.at0 + 1.75, 0.72, dark ? wood : concrete);
      if (!dark) light(k, new Face('x-', -6.75), -1.08, 0.51, 0.92, 0.41);
      break;
    }
    case 'slateWing': {
      const face = shell(k, id, 0x68747f, slate, 0.33, 5.36, 6.94);
      for (const x of [-10, -6.8, 0.2, 3.7, 7.2, 10.3]) {
        for (const y of [1.57, 4.15]) light(k, face, x, y, x < 5 ? 1.1 : 1.64, 1.46);
      }
      door(k, face, -3.7, 0.34);
      k.box(5.4, 0.17, 2.29, -3.3, 2.76, 6.39, slate, { rx: 0.16 });
      posts(k, [-5.6, -1.02], 7.2, 2.57, white);
      k.grounded(-12, -2.2, -18, -5.55, 3.2, 0x67737e, null, true);
      k.roof({ a0: -18, a1: -5.55, c: -7.1, w: 4.9, alongX: false, eave: 3.2, rise: 1.56, over: 0.31, color: slate, fascia: white, tex: null });
      k.gable(new Face('z-', -18), 7.1, 4.9, 3.2, 1.56, 0x67737e);
      for (const x of [9, 12.42, 15.86]) light(k, new Face('x+', -2.2), x, 1.78, 1.52);
      break;
    }
    case 'musicAnnex': {
      const face = shell(k, id, 0x84916f, 0x926450, 0.12, 2.9, 3.84, concrete, true);
      door(k, face, -0.89, 0.06, white);
      light(k, face, 1.92, 2.25, 0.81, 0.38);
      break;
    }
    case 'kelticSouth': {
      const face = shell(k, id, 0x5c5553, 0x40454d, 0.4, 3.14, 5.06);
      for (const x of [-7.47, -4.8, 0.66]) light(k, face, x, 1.86, 1.46, 1.55);
      door(k, face, -2.12, 0.49);
      k.box(8.15, 0.19, 2.37, -0.92, 2.89, 6.08, slate, { rx: 0.16 });
      posts(k, [-4.53, -0.63, 2.78], 6.92, 2.72, 0xaaa099);
      k.grounded(3.6, 9.5, 5.2, 7.9, 3.14, 0x5c5553, null, true);
      k.roof({ a0: 0.5, a1: 7.9, c: 6.55, w: 2.95, alongX: false, eave: 3.14, rise: 1.85, over: 0.34, color: slate, fascia: white, rake: true, tex: null });
      const garage = new Face('z+', 7.9);
      k.gable(garage, 6.55, 2.95, 3.14, 1.85, 0x5c5553);
      k.onWall(garage, 6.55, 1.31, 5, 2.62, 0, 0.06, white);
      for (let i = 0; i < 5; i++) k.onWall(garage, 4.81 + i * 0.86, 2.06, 0.61, 0.38, 0.06, 0.03, glass);
      break;
    }
    case 'gardenCottage': {
      const face = shell(k, id, 0xe3e5dc, slate, 0.53, 3.12, 5.59);
      door(k, face, 0, 0.54, 0x525c62);
      for (const x of [-2.71, 2.71]) light(k, face, x, 1.95, 1.84, 1.43);
      k.grounded(-4.85, 4.85, 7.15, 9, 0.51, 0x928879, null, true);
      k.box(10.23, 0.14, 2.68, 0, 2.88, 8, slate, { rx: 0.17 });
      for (const x of [-4.73, -1.26, 1.26, 4.73]) k.onWall(new Face('z+', 8.97), x, 1.6, 0.16, 2.2, 0, 0.05, white);
      break;
    }
    case 'gardenPorch': {
      const face = shell(k, id, white, 0x64646a, 0.54, 3.31, 5.69);
      dormer(k, 4.68, 3.53, 3.64, 5.15, 5.72, slate);
      k.grounded(-9.9, -2.7, -8.4, 5.9, 3.38, 0xdfdfdb, null, true);
      k.roof({ a0: -8.4, a1: 5.9, c: -6.3, w: 3.6, eave: 3.38, rise: 2.35, over: 0.31, alongX: false, color: slate, tex: null, fascia: white });
      for (const end of [new Face('z+', 5.9), new Face('z-', -8.4)]) {
        const c = end.at0 > 0 ? -6.3 : 6.3;
        k.gable(end, c, 3.6, 3.38, 2.35, white);
        light(k, end, c, 4.26, 1.43, 0.72);
        for (const offset of [-1.62, 1.62]) light(k, end, c + offset, 1.94, 1.96);
      }
      k.box(9.24, 0.19, 2.74, 1.65, 3.01, 5.68, slate, { rx: 0.22 });
      k.grounded(-2.7, 6, 4.7, 6.8, 0.54, 0xaa9a86, null, true);
      for (const x of [-2.56, 0.11, 2.99, 5.88]) k.onWall(new Face('z+', 6.72), x, 1.6, 0.17, 2.17, 0, 0.06, white);
      door(k, face, 1.61, 0.54, 0x514942);
      for (const x of [-1.31, 4.55, 7.58]) light(k, face, x, 1.92, 1.59);
      break;
    }
    case 'gardenHouse': case 'gardenGable': {
      const high = id === 'gardenHouse';
      const face = shell(k, id, white, slate, 0.56, high ? 5.48 : 3.21, high ? 7.12 : 6.49);
      for (const x of [-3.63, 3.26]) {
        light(k, face, x, 1.89, 1.92);
        if (high) light(k, face, x, 4.46, 1.66);
      }
      door(k, face, 0, 0.45);
      if (high) {
        k.roof({ a0: 4.76, a1: 7.8, c: 1.65, w: 3.85, eave: 2.87, rise: 1.12, over: 0.28, alongX: false, color: slate, tex: null, fascia: white, rake: true });
        const front = new Face('z+', 7.8);
        k.gable(front, 1.65, 3.85, 2.87, 1.12, 0xbabcbc);
        k.onWall(front, 1.65, 2.81, 8.21, 0.18, 0.29, 0.04, slate);
        for (const x of [-3.63, 3.26]) for (const dx of [-1.12, 1.12]) {
          k.onWall(face, x + dx, 4.46, 0.37, 1.41, 0.01, 0.06, 0x46414b);
          k.onWall(face, x + dx, 1.89, 0.32, 1.41, 0.01, 0.06, 0x46414b);
        }
      } else {
        k.span(-4.65, 4.65, 3.24, 3.33, 0, 6, white);
        k.roof({ a0: -5.97, a1: 6.22, w: 5.12, eave: 3.23, rise: 3.39, over: 0.24, alongX: false, color: slate, tex: null, fascia: white, rake: true });
        k.gable(new Face('z+', 6.22), 0, 5.12, 3.23, 3.39, white);
        light(k, new Face('z+', 6.22), 0, 4.49, 1.84);
        k.box(10.66, 0.18, 2.6, 0, 3.14, 7.04, slate, { rx: 0.15 });
      }
      const z = face.at0 + 1.99;
      posts(k, high ? [-1.94, 5.3] : [-4.81, -1.47, 1.47, 4.81], z, 2.89, high ? 0x978d7f : wood, 0.18);
      break;
    }
    case 'serviceShop': {
      const face = shell(k, id, 0xd4c79b, 0x868786, 0.25, 3.82, 4.64);
      for (const x of [-3.6, 0, 3.6]) k.onWall(face, x, 1.65, 3.14, 3.3, 0, 0.07, 0xc3bd9d);
      break;
    }
    case 'dormer': {
      const face = shell(k, id, white, 0x4b4d54, 0.9, 3.56, 7.76);
      dormer(k, 1.55, 3.67, 4.23, 6.29, 7.49, slate);
      for (const x of [-2.61, -0.9, 2.4]) light(k, face, x, 2.32, 1.08, 1.25);
      door(k, face, 0.56, 0.77, 0xabb5bc);
      k.grounded(-3.7, 3.7, 4.65, 6.1, 0.7, white, null, true);
      k.box(7.7, 0.19, 1.98, 0, 3.39, 5.33, slate, { rx: 0.19 });
      posts(k, [-3.51, -0.38, 1.39, 3.51], 5.94, 3.22, white, 0.16, 0.68);
      if (!k.low) for (const x of [-2, 2.46]) k.box(2.41, 0.12, 0.11, x, 1.55, 5.94, white);
      flue(k, -1.1, 7.6, 0);
      break;
    }
    case 'redGarage': case 'doubleGarage': {
      const red = id === 'redGarage';
      const face = shell(k, id, red ? 0xa9443c : 0xdfdfd9, slate, 0.14, red ? 3.5 : 3.1, red ? 6.36 : 5.07);
      for (const x of red ? [-1.32] : [-2.28, 2.28]) {
        k.onWall(face, x, 1.35, 3.93, 2.7, 0, 0.05, 0x8b8982);
        k.onWall(face, x, 1.28, 3.68, 2.56, 0.05, 0.03, white);
        if (!k.low) for (const y of [0.62, 1.24, 1.86]) k.onWall(face, x, y, 3.65, 0.04, 0.08, 0.02, concrete);
      }
      break;
    }
    case 'birchMobile': {
      const face = shell(k, id, 0xedece3, 0x575553, .91, 3.52, 4.44, 0xb4b6b3);
      const end = new Face('x+', 10.15);
      for (const u of [-.66, .66]) light(k, end, u, 2.37, 1.09, 1.29);
      for (const x of [-7.4, -4.1, 4.2, 6.8]) light(k, face, x, 2.4, 1.08, 1.02);
      // Small side entry and the shallow roof over it.
      k.grounded(-1.4, 2.7, 2.48, 4.15, 3.08, 0xdedfd6, null, true);
      k.facet([v(-1.5, 3.44, 2.48), v(-1.5, 3.08, 4.28), v(2.8, 3.08, 4.28), v(2.8, 3.44, 2.48)], slate);
      door(k, new Face('z+', 4.15), -.55, .87, 0x959a9a);
      light(k, new Face('x+', 2.7), -3.31, 2.26, .88, .82);
      if (!k.low) {
        for (let u = -2.05; u < 2.1; u += .68) k.onWall(end, u, .48, .035, .86, 0, .02, 0x888b88);
      }
      break;
    }
    case 'laneMobile': {
      const face = shell(k, id, 0xe9e7d7, 0x666969, 0.52, 3.06, 3.97, 0xc8cac0);
      for (const x of [-8.4, -3.8, 3.6, 6.4, 8.2]) light(k, face, x, 2, 0.67, 0.92);
      if (!k.low) for (const x of [-6, 1.2, 7]) k.onWall(face, x, 0.27, 0.45, 0.15, 0, 0.06, 0x444844);
      break;
    }
    case 'trailer': case 'longHouse': {
      const west = id === 'trailer';
      const face = shell(k, id, white, west ? 0x73757a : 0x92969b, 0.56, 3.04, 3.91, 0x74797f);
      for (const x of west ? [-7.6, -5, -1, 7.55] : [-8.65, -5.7, -1.1, 2, 8.66]) {
        light(k, face, x, 1.96, Math.abs(x) < 2 ? 2.4 : 1.32, 1.16);
        if (west && !k.low) for (const side of [-1, 1]) k.onWall(face, x + side * (x === -1 ? 1.5 : 0.94), 1.96, 0.31, 1.29, 0, 0.035, 0x344052);
      }
      door(k, face, west ? 3 : 5.8, 0.57, 0xcacac7);
      if (west) {
        k.grounded(0, 6.2, 3.15, 5.45, 0.6, wood, null, true);
        k.box(6.2, 1.29, 0.15, 3.1, 1.23, 5.4, 0x967654);
        flue(k, 4.5, 3.78, -0.4);
      } else deck(k, 5.75, 3.7, 4.5, 1.9, 0.58);
      break;
    }
    case 'corner': {
      const face = shell(k, id, white, slate, 0.54, 3.28, 6.9);
      dormer(k, 5.23, 3.92, 3.58, 5.86, 6.62, slate);
      const side = new Face('x-', -6.65);
      for (const x of [-2.1, 2.1]) light(k, side, x, 2.04, 1.42, 1.27);
      light(k, side, 0, 4.81, 1.12, 1.24);
      light(k, new Face('x+', 6.65), 0, 4.81, 1.12, 1.24);
      k.onWall(side, 0, 3.28, 9.17, 0.16, 0.24, 0.06, slate);
      light(k, face, 4.2, 1.96, 1.35);
      k.grounded(-6.2, 2, 4.4, 5.7, 2.78, 0xeeeae2, null, true);
      k.box(8.67, 0.19, 1.81, -2.1, 2.91, 5.08, slate, { rx: 0.21 });
      const porch = new Face('z+', 5.7);
      for (const x of [-4.4, -2.82, 0.76]) light(k, porch, x, 1.79, 1.14, 1.19);
      door(k, porch, -1.11, 0.42, 0xd8dad9);
      k.grounded(-4.9, 5.6, -10.8, -4.4, 2.78, 0xe0ddd4, null, true);
      k.roof({ a0: -10.8, a1: -4.4, c: 0.35, w: 5.25, eave: 2.78, rise: 1.54, over: 0.27, alongX: false, color: slate, tex: null, fascia: white });
      k.gable(new Face('z-', -10.8), -0.35, 5.25, 2.78, 1.54, white);
      light(k, new Face('x-', -4.9), -7.69, 1.58, 1.42);
      door(k, new Face('z-', -10.8), 1.46, 0.17, 0xccccce);
      break;
    }
    case 'split': case 'greenRoof': splitEntry(k, id); break;
    case 'sage': {
      const face = shell(k, id, 0x81906c, 0x857a6d, 0.56, 3.39, 4.82, 0xb9b6ae, true);
      for (const x of [-5.04, -2.78, 2]) light(k, face, x, 2.02, x > 0 ? 2.6 : 1.4);
      door(k, face, 4.71, 0.58);
      deck(k, 2.15, 6.1, 7.9, 1.9, 0.58, 0x935941);
      k.roof({ a0: 4.9, a1: 8.3, c: 1.5, w: 3.43, eave: 3.05, rise: 1.06, over: 0.15, alongX: false, tex: null, color: 0x9b907c, fascia: white, rake: true });
      k.gable(new Face('z+', 8.3), 1.5, 3.43, 3.05, 1.06, 0x81906c);
      posts(k, [-1.7, 4.7], 7.92, 3.1, white, 0.15, 0.54);
      break;
    }
    case 'porch': {
      const face = shell(k, id, white, 0x434750, 1.05, 3.88, 6.69);
      for (const x of [-4.49, 2, 4.62]) light(k, face, x, 2.35, 1.78, 1.52);
      door(k, face, -0.37, 0.96, 0x294e70);
      deck(k, 0.75, 4.7, 5.7, 2.2, 0.95);
      steps(k, -1.52, 6.9, 0.86, wood);
      posts(k, [-1.92, 3.44], 6.79, 3.48, wood, 0.2, 0.92);
      k.box(6.16, 0.19, 2.82, 0.75, 3.64, 5.78, wood, { rx: 0.17 });
      k.box(5.91, 0.22, 0.23, 0.75, 3.24, 6.8, wood);
      break;
    }
    case 'bungalow': {
      const face = shell(k, id, white, 0x919ba0, 1.13, 3.85, 5.09);
      light(k, face, -3.57, 2.58, 2.6, 1.38);
      light(k, face, -4.3, 0.7, 1.21, 0.48);
      k.grounded(0.7, 7, 5, 6.2, 1.12, concrete, null, true);
      k.span(0.7, 7, 1.12, 3.84, 5, 6.2, white);
      k.roof({ a0: 0.2, a1: 6.2, c: 3.85, w: 3.15, eave: 3.85, rise: 1.22, over: 0.32, alongX: false, color: 0x919ba0, tex: null, fascia: white, rake: true });
      const front = new Face('z+', 6.2);
      k.gable(front, 3.85, 3.15, 3.84, 1.23, white);
      for (const x of [2.66, 4.98]) light(k, front, x, 2.55, 1.02, 1.25);
      flue(k, -6.25, 5.09, 0.45, 0x7f726c);
      break;
    }
    case 'brick': case 'band': {
      const brick = id === 'brick';
      const face = shell(k, id, brick ? 0x985e49 : 0xa68269, brick ? 0x796557 : 0x875e49, brick ? 0.53 : 1.52,
        3.44, brick ? 4.83 : 4.39, brick ? concrete : 0xdedbd4, brick);
      for (const x of [-4.54, -0.57, 2.45]) light(k, face, x, 2.43, x < -1 ? 2.6 : 1.59, 1.15);
      door(k, face, 5.25, 0.9, brick ? 0xb2a795 : 0xeee9dc);
      steps(k, 5.25, face.at0, 0.9);
      if (brick) {
        flue(k, -5.1, 4.67, -0.2);
        flue(k, 1.56, 4.68, 0.27);
      }
      break;
    }
    case 'blueDoor': {
      const face = shell(k, id, white, 0x636969, 0.62, 2.98, 4.1, 0xb4afa2);
      k.grounded(-8.5, -4.4, 3.5, 6.1, 2.86, 0xdedfdc, null, true);
      k.box(4.49, 0.19, 3.19, -6.46, 3.06, 4.79, slate, { rx: 0.17 });
      light(k, new Face('z+', 6.1), -6.7, 1.83, 2.3, 1.3);
      door(k, face, -2.79, 0.62, 0x295897);
      deck(k, -2.75, 3.5, 3.3, 2.2, 0.6);
      for (const x of [0.45, 4.35, 6.78]) light(k, face, x, 1.88, 1.3, 1.1);
      break;
    }
  }
}

function fixture(k: Paint, p: Item, bare: boolean): void {
  const { kind, half: a, width: b } = p;
  k.point(...mapPoint(p.e, p.n), p.az);
  if (kind === 'mast' || kind === 'cairn') {
    marshMarker(k, kind);
  } else if (kind === 'splitRail' || kind === 'picnic' || kind === 'lectern' || kind === 'trailMap' || kind === 'bench') {
    lookoffItem(k, kind, a);
  } else if (kind === 'panels') {
    for (const x of [-5.4, 0, 5.4]) k.grounded(x - 0.06, x + 0.06, -0.08, 0.08, 1.54, 0x646b71, null, true);
    const tilt = 0.66, c = Math.cos(tilt), s = Math.sin(tilt);
    k.box(a * 2, 0.12, 2.91, 0, 1.61, 0, 0x828e95, { rx: tilt });
    const pt = (x: number, z: number) => v(x, 1.61 + 0.09 * c - z * s, 0.09 * s + z * c);
    for (let i = -5; i <= 5; i++) {
      const x = i * 1.34, l = x - 0.63, r = x + 0.63;
      k.facet([pt(l, -1.4), pt(l, 1.4), pt(r, 1.4), pt(r, -1.4)], 0x314969);
    }
  } else if (kind === 'recycling') {
    k.grounded(-a, a, -b, b, 1.08, 0x365bb4, null, true);
    k.box(0.72, 0.11, 0.68, 0, 1.10, 0, 0x4767c2);
    for (const x of [-0.32, 0.32]) k.cylinder(0.12, 0.12, 0.09, x, 0.07, -0.23, 0x232328, 7, { rz: Math.PI / 2 });
  } else if (kind === 'paperBirch') {
    if (artTags.treeless) return;
    // Two trees have white trunks that divide just above the ground. Keep the forks in winter too.
    const trunk = (x: number, y: number, z: number, height: number, lean: number, r: number) => {
      const stem = new THREE.CylinderGeometry(r * 0.4, r, height, k.low ? 4 : 6, 1, true);
      k.add(stem, 0xd8d8cc, null, k.matrix(x - Math.sin(lean) * height / 2, y + Math.cos(lean) * height / 2, z, { rz: lean }));
    };
    trunk(0, -0.23, 0, 1.28, 0.04, 0.29);
    for (const i of [-1, 0, 1]) {
      const lean = i * 0.35 + 0.05;
      trunk(0, 0.58, i * 0.065, 5.46, lean, i ? 0.14 : 0.18);
      if (!k.low) trunk(-Math.sin(lean) * 2.31, 2.7, i * 0.075, 2.22, lean - 0.45, 0.075);
      if (bare) continue;
      const foliage = new THREE.SphereGeometry(1, k.low ? 5 : 9, k.low ? 3 : 5);
      const pts = foliage.attributes.position;
      for (let j = 0; j < pts.count; j++) {
        const x = pts.getX(j), y = pts.getY(j), z = pts.getZ(j);
        const r = 1 + 0.17 * Math.sin(11 * x + 3 * i) * Math.cos(13 * z + 4 * y);
        pts.setXYZ(j, x * 2.02 * r, y * 2.56 * r, z * 2.23 * r);
      }
      k.add(foliage, [0x758e42, 0x8fa653, 0x667c3c][i + 1], null, k.matrix(-Math.sin(lean) * 5.1, i ? 5.94 : 6.97, i * 0.44));
    }
  } else if (kind === 'dish') {
    posts(k, [0], 0, 2.17, 0x999892, .095);
    k.add(new THREE.CircleGeometry(.43, k.low ? 7 : 10), 0xd7d6ce, null, k.matrix(0, 2.15, .11, { rx: -.45 }));
  } else if (kind === 'culvert') {
    // Open ends face along the ditch. Set the lower half into the soil, with a few stones and rushes beside it.
    if (!k.low) for (const s of [-1, 1]) {
      const x = s * a, y = k.ground(x, 0) - 0.04;
      const rotation = { ry: s * Math.PI / 2 };
      k.add(new THREE.RingGeometry(0.21, 0.28, 8), 0xaaa293, null, k.matrix(x, y, 0, rotation));
      k.add(new THREE.CircleGeometry(0.22, 8), 0x2e342d, null, k.matrix(x - s * 0.045, y, 0, rotation));
      k.add(new THREE.CylinderGeometry(0.28, 0.28, 0.29, 8, 1, true), 0x837f73, null,
        k.matrix(x - s * 0.145, y, 0, { rz: Math.PI / 2 }));
      for (const z of [-0.34, 0.33]) {
        const stone = new THREE.OctahedronGeometry(1).scale(0.3, 0.15, 0.22);
        k.add(stone, z < 0 ? 0x858275 : 0x777061, null, k.matrix(x, k.ground(x, z), z, { ry: z }));
        for (let j = 0; j < 5; j++) {
          const u = x + s * (0.29 + j * 0.25), w = z * (1.39 + 0.62 * Math.sin(j * 4.21));
          const g = k.ground(u, w), h = 0.17 + 0.13 * Math.cos(3.41 * j + x);
          k.facet([v(u - 0.053, g - 0.11, w), v(u + 0.054, g - 0.11, w + 0.047), v(u + w * 0.21, g + h, w)],
            bare ? 0x967958 : j % 2 ? 0x728143 : 0x7d8e4b);
        }
      }
    }
  } else if (kind === 'boards') {
    // White lower panels. Only the posts and the top rail of the wire show from the road.
    const start = k.ground(-a, 0), end = k.ground(a, 0), metal = 0x575a5b;
    const rail = (bottom: number, top: number, colour: number) => k.facet([
      v(-a, start + bottom, 0), v(a, end + bottom, 0), v(a, end + top, 0), v(-a, start + top, 0),
    ], colour);
    rail(-0.44, 1.02, 0xdeddd3);
    rail(1.02, 1.13, 0x824437);
    rail(3.41, 3.5, metal);
    const spans = k.low ? 6 : 9;
    for (let i = 0; i < spans; i++) {
      const x = a * (2 * i / spans - 1), y = start + (end - start) * i / spans;
      k.onWall(new Face('z+', 0), x, y + 1.73, 0.095, 3.54, 0, 0.05, metal);
    }
  } else if (kind === 'floodlight') {
    posts(k, [0], 0, 9.35, 0x685d50, 0.23);
    k.box(0.93, 0.53, 0.36, 0, 9.2, 0, 0x424849);
    if (!k.low) k.onWall(new Face('z-', -0.18), 0, 9.2, 0.8, 0.39, 0, 0.03, 0xd7d5c3);
  } else if (kind === 'stone') {
    const rock = (k.low ? new THREE.OctahedronGeometry(1) : new THREE.DodecahedronGeometry(1)).scale(a, .8 * b, b);
    k.add(rock, 0x8d8879, null, k.matrix(0, .23, 0, { rz: .22 }));
  } else if (kind === 'gardenNet' || kind === 'screen') {
    const net = kind === 'gardenNet';
    const count = net ? 3 : 6;
    for (let i = 0; i <= count; i++) {
      const x = a * (2*i/count - 1), y = k.ground(x, 0);
      if (k.low) k.facet([v(x-.065,y-.18,0),v(x+.065,y-.18,0),v(x+.065,y+1.62,0),v(x-.065,y+1.62,0)],wood);
      else k.grounded(x-.064,x+.064,-.068,.068,y+1.62,wood,null,'sides');
      if (i === count) break;
      const u = x+2*a/count, t = k.ground(u, 0);
      const h = net ? 1.48 : 1.5;
      k.facet([v(x, y+h, 0), v(u, t+h, 0), v(u, t+(net ? 1.44 : -.2), 0), v(x, y+(net ? 1.44 : -.2), 0)], net ? 0x6d6455 : 0xa39b8c);
    }
    // Low rows along the side visible from the Flyer, below the net.
    if (net) for (let j = 0; j < 6; j++) {
      const z = .85 + j * 1.31, h = bare ? .17 : .21 + .08 * (j % 3);
      const width = j % 2 ? .47 : .38, count = k.low ? 2 : 5;
      const green = bare ? 0x765840 : [0x657133,0x85923a,0x60712a][j%3];
      for (let i = 0; i < count; i++) {
        const x = a * (2*i/count - 1), u = x + 2*a/count;
        const y = k.ground(x, z), t = k.ground(u, z);
        const left = v(x,y+(i%2 ? h : .62*h),z), right = v(u,t+(i%2 ? .62*h : h),z);
        for (const d of [-width, width]) {
          k.facet([v(x,y-.12,z+d),v(u,t-.12,z+d),right,left], d>0 && !bare ? 0x879641 : green);
        }
        if (i === 0) k.facet([v(x,y-.12,z-width),v(x,y-.12,z+width),left],green);
        if (i+1 === count) k.facet([v(u,t-.12,z-width),right,v(u,t-.12,z+width)],green);
      }
    }
  } else if (kind === 'pasture') {
    // Thin wire and stakes follow the ditch, with one post per joint.
    const count=3;
    const heights=k.low ? [1.12] : [.61,1.12];
    for(let i=0;i<count;i++) {
      const x=a*(2*i/count-1), u=a*(2*(i+1)/count-1);
      const y=k.ground(x,0), z=k.ground(u,0);
      posts(k,[x],0,y+1.31,0x786656,.125,y-.12);
      for(const h of heights) k.facet([v(x,y+h,0),v(u,z+h,0),v(u,z+h-.035,0),v(x,y+h-.035,0)],0x595951);
    }
  } else if (kind === 'fence') {
    const wood = 0xb0a58a, face = new Face('z+', 0.05), pitch = k.low ? 0.48 : 0.24;
    for (const x of [-a, 0, a]) k.grounded(x - 0.075, x + 0.075, -b, b, k.ground(x, 0) + 1.12, wood, null, true);
    for (const h of [0.29, 0.84]) k.box(2 * a, 0.1, 0.09, 0, h, 0, 0x857962, { rz: Math.atan2(k.ground(a, 0) - k.ground(-a, 0), 2 * a) });
    for (let x = -a + 0.14; x < a; x += pitch) k.onWall(face, x, k.ground(x, 0) + 0.56, pitch * 0.54, 1, 0.01, 0.04, wood);
  } else if (kind === 'hydrant') {
    k.cylinder(0.14, 0.14, 1.07, 0, -0.17, 0, 0xa7312a, 6, {}, true);
    k.box(0.53, 0.16, 0.19, 0, 0.57, 0, 0x952f27);
  } else if (kind === 'gardenPost') {
    k.grounded(-.078, .078, -.085, .085, 1.62, 0x764532, null, true);
    k.box(.29, .47, .29, 0, .79, -.09, 0xedeee9);
    k.box(.3, .17, .31, 0, .55, -.09, 0x993b2f);
    k.box(.22, .065, .48, 0, 1.58, -.1, 0x8b4e34);
  } else if (kind === 'yardPole') {
    k.cylinder(.145, .098, 8.72, 0, -.29, 0, 0x796555, 7, {}, true);
  } else if (kind === 'post') {
    k.cylinder(0.135, 0.093, 8.2, 0, -0.3, 0, 0x796247, 6, {}, true);
    const [e, n] = mapPoint(p.e, p.n);
    const x = HALL_POLE[1] - n, z = HALL_POLE[0] - e, y = k.ground(x, z) + 6.71;
    const point = (t: number, dh: number) => v(x * t, 7.53 + (y - 7.53) * t - 1.8 * t * (1 - t) + dh, z * t);
    for (let i = 0; i < 6; i++) {
      const t = i / 6, u = (i + 1) / 6;
      k.facet([point(t, 0), point(u, 0), point(u, 0.038), point(t, 0.038)], 0x303436);
    }
  } else if (kind === 'hedge') {
    // Join adjoining lengths at the same cross-section so the hedge follows the slope.
    const pieces = Math.ceil(2 * a / (k.low ? 8 : 3.7));
    const section = (i: number) => {
      const x = a * (i * 2 / pieces - 1), width = b + 0.06 * Math.sin(i * 13.1);
      const ground = k.ground(x, 0), top = ground + Math.max(1.39, b * 1.67) + 0.06 * Math.cos(i * 3.74);
      return [v(x, ground - 0.51, -width), v(x, top, -width), v(x, top, width), v(x, ground - 0.51, width)];
    };
    let prev = section(0);
    const tone = bare ? 0x6d5142 : 0x526a3d;
    k.facet([...prev].reverse(), tone);
    for (let i = 1; i <= pieces; i++) {
      const next = section(i);
      for (let j = 0; j < 3; j++) k.facet([prev[j], prev[j + 1], next[j + 1], next[j]], bare || i % 3 ? tone : 0x587043);
      prev = next;
    }
    k.facet(prev, tone);
  } else {
    const green = kind === 'skip', cabinet = kind === 'cabinet', height = green ? 1.48 : cabinet ? 0.94 : 0.87;
    k.grounded(-a, a, -b, b, height, green ? 0x739635 : cabinet ? 0x8a9c90 : 0x92714b, null, 'sides');
    const cap = green ? 0x2b302c : cabinet ? 0x727e78 : 0x68543f;
    const y = height;
    k.facet([v(-a, y, -b), v(-a, y, b), v(a, y, b), v(a, y, -b)], cap);
    if (!k.low) k.onWall(new Face('z+', b), 0, height, 2 * a, 0.13, 0, 0.06, cap);
    if (!k.low) {
      if (cabinet) k.onWall(new Face('z+', b), 0, 0.49, 0.032, 0.85, 0, 0.02, 0x586a61);
      else for (const s of [-1, 1]) k.onWall(new Face('z+', b), s * a * 0.88, height / 2, 0.07, height, 0, 0.03, green ? 0x546f30 : wood);
    }
  }
}

export function buildYards(k: Paint, name: YardName, bare: boolean, damage = new DamageGroups()): void {
  const yard = YARDS[name];
  for (const id of yard.buildings) ownParts(k,damage.get(HOUSES[id]),()=>buildHouse(k,id));
  k.withSnow('none', () => {
    for (const item of yard.items) ownParts(k,damage.get(item,item.kind),()=>fixture(k,item,bare));
  });
}
