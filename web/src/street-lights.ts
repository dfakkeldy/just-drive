/**
 * The town's street lighting (Port Hawkesbury today): which power poles carry a lamp, the few separate posts, and where
 * every lamp's head hangs, so that a lit lens also lights the road. No three.js, so a node check can run it.
 *
 * `inferred-street-lights.json` is a plan, not a survey. Lamps that were really seen stay in observed-street-lamps.json
 * and in the surveyed streets (hawkesbury-*.ts); the plan only fills the dark places between them. tools/street-lights-browser.mjs
 * makes it from the running game and checks it against the drawn town.
 */
import plan from './inferred-street-lights.json';
import type { Lamp } from './street-lanterns';
import { siteChecks } from './hawkesbury-court-roads';
import type { Road } from './roads';
import type { Building } from './buildings';

/** One light: the point below its head (world metres), the head's height over its own ground, and its strength. */
export interface StreetLight {
  x: number; z: number; rise: number; power: number;
  /** The foot of the post that carries it: a fallen post takes its lights with it. */
  foot: { x: number; z: number };
}
interface PlannedPole { x: number; y: number; heading: number; wireHeading?: number; road: number; n: number; light: boolean }
/** [road id, pole number, baked east, baked north, compass bearing of the arm] */
export type PoleRow = readonly number[];
export type PostRow = readonly number[];

/** props.ts draws a pole's lamp 1.5 m out and 7.82 m up; night.ts lights it this strongly. */
export const POLE_LAMP = { out: 1.5, rise: 7.82, power: 150 } as const;
export const POST_HEIGHT = 8;

/**
 * Hang the planned lamps on the poles. A pole keeps its place, its wires and its crossarm; only the lamp's arm turns toward
 * the street. A row whose pole is gone, or stands elsewhere after a new bake, does nothing.
 */
export function lightPoles<P extends PlannedPole>(poles: readonly P[], rows: readonly PoleRow[] = plan.poles): P[] {
  const planned = new Map(rows.map(r => [r[0] + ':' + r[1], r]));
  return poles.map(p => {
    const row = planned.get(p.road + ':' + p.n);
    if (!row || Math.hypot(p.x - row[2], p.y - row[3]) > .05) return p;
    return { ...p, light: true, heading: row[4], wireHeading: p.wireHeading ?? p.heading };
  });
}

/** The planned separate posts, [east, north, bearing to the street]. One that a later survey builds over is left out. */
export function lightPosts(roads: readonly Road[], buildings: readonly Building[], rows: readonly PostRow[] = plan.posts): Lamp[] {
  if (!rows.length) return [];
  const open = siteChecks(roads);
  return rows.filter(([e, n]) => open(buildings, e, n, 0, .2, .2))
    .map(([east, north, road]) => ({ kind: 'straight', east, north, height: POST_HEIGHT, road }));
}

/** How far out the heads of each kind of lamp hang, and how far below the top of the post (street-lanterns.ts draws them).
 * Signals and pennants give no light. Floodlights belong to the ball fields: they are aimed at the grass, not at a street. */
const HEADS: Record<string, { out: readonly number[]; drop: number }> = {
  straight: { out: [1.95], drop: .2 }, twin: { out: [-2.75, 2.75], drop: .2 }, curved: { out: [2.6], drop: .07 },
  timber: { out: [2.64], drop: -.11 }, capped: { out: [0], drop: .34 }, lantern: { out: [0], drop: .18 }, 'plain-lantern': { out: [0], drop: .18 },
};
/** Every light a town lamp gives. A lower head is a smaller lamp: the ground below each one is equally bright. */
export function lampLights(lamps: readonly Lamp[], village: readonly [number, number]): StreetLight[] {
  return lamps.flatMap(lamp => {
    const kind = HEADS[lamp.kind];
    if (!kind) return [];
    const foot = { x: lamp.east - village[0], z: village[1] - lamp.north }, turn = lamp.road * Math.PI / 180, rise = lamp.height - kind.drop;
    return kind.out.map(out => ({ x: foot.x + out * Math.sin(turn), z: foot.z - out * Math.cos(turn), rise, foot,
      power: POLE_LAMP.power * Math.min(1.25, (rise / POLE_LAMP.rise) ** 2) }));
  });
}
/** The same for the lamps on power poles (Props.poleSites). */
export function poleLights(poles: readonly { x: number; z: number; heading: number; light: boolean; height: number }[]): StreetLight[] {
  return poles.filter(p => p.light).map(p => {
    const turn = p.heading * Math.PI / 180;
    return { x: p.x + POLE_LAMP.out * Math.sin(turn), z: p.z - POLE_LAMP.out * Math.cos(turn), power: POLE_LAMP.power,
      rise: POLE_LAMP.rise + p.height - 9.5, foot: { x: p.x, z: p.z } };
  });
}

/** Where a lamp's light ends on the ground, and the light on flat ground `across` metres from the point below its head. */
export const LIGHT_REACH = 65;
export function groundLight(across: number, rise: number, power: number): number {
  const d2 = Math.max(across * across + rise * rise, 4), d = Math.sqrt(d2), t = Math.min(1, Math.max(0, (d - 40) / 25));
  return power * rise / (d2 * d) * (1 - t * t * (3 - 2 * t));
}

/** The brightest value the map can hold. Its bytes hold the square root, so the dim edge of a pool keeps its steps small. */
export const MAP_TOP = 6, MAP_TEXEL = 3;
/**
 * The light of every street lamp on the ground, as one small picture of the town. The land shader reads it once for each
 * pixel, whatever the number of lamps, so no lamp waits to be among the nearest few and none appears as the car drives up.
 */
export class LightMap {
  readonly x: number; readonly z: number; readonly width: number; readonly height: number;
  readonly data: Uint8Array;
  private readonly out = new Set<StreetLight>();
  constructor(readonly lights: readonly StreetLight[], readonly texel = MAP_TEXEL) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const l of lights) { x0 = Math.min(x0, l.x); x1 = Math.max(x1, l.x); z0 = Math.min(z0, l.z); z1 = Math.max(z1, l.z); }
    // The outermost texels stay black, so the picture's edge can be held for the rest of the world.
    const rim = LIGHT_REACH + 2 * texel;
    this.x = Math.floor((x0 - rim) / texel) * texel; this.z = Math.floor((z0 - rim) / texel) * texel;
    this.width = Math.ceil((x1 + rim - this.x) / texel); this.height = Math.ceil((z1 + rim - this.z) / texel);
    this.data = new Uint8Array(this.width * this.height);
    this.draw(0, 0, this.width, this.height);
  }
  /** Turn lights off (their post fell) or on again. Only the ground near them is drawn again. */
  set(lights: readonly StreetLight[], on: boolean): boolean {
    const changed = lights.filter(l => this.out.has(l) === on);
    for (const l of changed) if (on) this.out.delete(l); else this.out.add(l);
    for (const l of changed) {
      const [i, j, r] = this.cell(l);
      this.draw(Math.max(0, i - r), Math.max(0, j - r), Math.min(this.width, i + r + 1), Math.min(this.height, j + r + 1));
    }
    return changed.length > 0;
  }
  /** The light the map gives at a place, as the shader reads it (to the nearest texel). */
  at(x: number, z: number): number {
    const i = Math.floor((x - this.x) / this.texel), j = Math.floor((z - this.z) / this.texel);
    return i < 0 || j < 0 || i >= this.width || j >= this.height ? 0 : (this.data[j * this.width + i] / 255) ** 2 * MAP_TOP;
  }
  private cell(l: StreetLight): [number, number, number] {
    return [Math.floor((l.x - this.x) / this.texel), Math.floor((l.z - this.z) / this.texel), Math.ceil(LIGHT_REACH / this.texel)];
  }
  private draw(i0: number, j0: number, i1: number, j1: number): void {
    const w = i1 - i0, sum = new Float32Array(w * (j1 - j0));
    for (const l of this.lights) {
      if (this.out.has(l)) continue;
      const [i, j, r] = this.cell(l);
      for (let b = Math.max(j0, j - r); b < Math.min(j1, j + r + 1); b++) for (let a = Math.max(i0, i - r); a < Math.min(i1, i + r + 1); a++) {
        const across = Math.hypot(this.x + (a + .5) * this.texel - l.x, this.z + (b + .5) * this.texel - l.z);
        if (across < LIGHT_REACH) sum[(b - j0) * w + a - i0] += groundLight(across, l.rise, l.power);
      }
    }
    for (let b = j0; b < j1; b++) for (let a = i0; a < i1; a++)
      this.data[b * this.width + a] = Math.round(255 * Math.sqrt(Math.min(1, sum[(b - j0) * w + a - i0] / MAP_TOP)));
  }
}
