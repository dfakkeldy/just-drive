import type { BufferAttribute, BufferGeometry, Object3D } from 'three';
import type { Solid } from '../parked';

// Keep ownership outside the survey data. A road or an unmarked site stays solid.
const contacts = new WeakMap<Solid, Destructible>();
export function targetOf(s: Solid) { return contacts.get(s); }

type Span = { geometry: BufferGeometry; first: number; end: number; saved?: Float32Array };
const spans = new WeakMap<BufferGeometry, Span[]>();

// A streamed unit can first appear while already demolished. Roof sampling
// needs its standing shape, even if the camera will only see the cleared lot.
export function intactPosition(geometry:BufferGeometry) {
  const current = geometry.attributes.position as BufferAttribute;
  let copy:BufferAttribute | undefined;
  for (const {first,saved} of spans.get(geometry) ?? []) {
    if (saved) (copy ??= current.clone()).array.set(saved,first*3);
  }
  return copy ?? current;
}

/** One physical object can have many contact strips and several materials.
 * Only a hit copies positions. Neither the draw order nor the LOD index changes. */
export class Destructible {
  down = false;
  onBreak?: () => void;
  private pieces: Span[] = [];
  // A parking cluster replaces its active batch as the camera moves.
  // Drop every reference to the old GPU resources, keeping only hit state.
  unseat() {
    this.pieces = [];
    this.switches = [];
  }
  private switches: ((down: boolean) => void)[] = [];
  constructor(readonly type = 'building') {}
  bind(solids: readonly Solid[]) {
    for (const s of solids) contacts.set(s, this);
    return this;
  }
  toggle(change: (down: boolean) => void) {
    this.switches.push(change);
    if (this.down) change(true);
  }
  group(node: Object3D) { this.toggle(down => { node.visible = !down; }); }
  // A finer terrain mesh has replaced the entire local drawing.
  replace(geometry: BufferGeometry, first: number, end: number) {
    this.pieces = [];
    this.add(geometry, first, end);
  }
  add(geometry: BufferGeometry, first: number, end: number) {
    if (end <= first) return;
    const piece = { geometry, first, end };
    this.pieces.push(piece);
    const list = spans.get(geometry);
    if (list) list.push(piece); else spans.set(geometry, [piece]);
    if (this.down) this.paint(piece, 1, 0);
  }
  private paint(piece: Span, fall: number, ground: number) {
    const { geometry, first, end } = piece;
    const pos = geometry.attributes.position as BufferAttribute;
    const array = pos.array as Float32Array;
    const start = first * 3, stop = end * 3;
    if (!this.down) {
      if (!piece.saved) return;
      array.set(piece.saved, start);
      piece.saved = undefined;
      // A merge or terrain rebuild may have measured the smaller, fallen
      // shape. Let Three recompute once, after every range is restored.
      geometry.boundingSphere = null;
      geometry.boundingBox = null;
    } else {
      const src = piece.saved ??= array.slice(start, stop);
      if (fall >= 1) {
        // A degenerate triangle draws nothing in colour, reflections or shadows.
        for (let i = start; i < stop; i += 3) {
          array[i] = src[0]; array[i+1] = src[1]; array[i+2] = src[2];
        }
      } else {
        for (let i = 1; i < src.length; i += 3) {
          array[start+i] = src[i] - Math.max(0, src[i] - ground + .5) * fall;
        }
      }
    }
    pos.addUpdateRange(start, stop - start);
    pos.needsUpdate = true;
  }
  showFall(fall: number, ground: number) {
    for (const piece of this.pieces) this.paint(piece, fall, ground);
  }
  setDown(down: boolean, animate = false) {
    this.down = down;
    for (const change of this.switches) change(down);
    if (!animate) this.showFall(1, 0);
  }
}

// The kit sorts trim into different material batches on LOW. Tag the source
// parts before that sort, then combine adjacent parts in their final order.
const owners = new WeakMap<BufferGeometry, Destructible>();
export function ownParts<T>(kit: {parts: Map<T, BufferGeometry[]>}, owner: Destructible, draw: () => void) {
  const finish = startParts(kit, owner);
  draw();
  finish();
}
export function startParts<T>(kit: {parts: Map<T, BufferGeometry[]>}, owner: Destructible) {
  const starts = new Map([...kit.parts].map(([k, parts]) => [k, parts.length]));
  return () => {
    for (const [k, parts] of kit.parts) {
      for (let i = starts.get(k) ?? 0; i < parts.length; i++) {
        if (!owners.has(parts[i])) owners.set(parts[i], owner);
      }
    }
  };
}

/** A later lot can join the batch even while the first shop is down.
 * Transfer the saved range too, so reset writes to the live buffer. */
export function joined(parts: BufferGeometry[], result: BufferGeometry) {
  let offset = 0, start = 0, last: Destructible | undefined;
  for (const part of parts) {
    const owner = owners.get(part);
    if (owner !== last) {
      last?.add(result, start, offset);
      last = owner; start = offset;
    }
    const previous = spans.get(part);
    if (previous) {
      const list = spans.get(result) ?? [];
      for (const piece of previous) {
        piece.geometry = result;
        piece.first += offset; piece.end += offset;
        list.push(piece);
      }
      spans.set(result, list);
      spans.delete(part);
    }
    offset += part.attributes.position.count;
  }
  last?.add(result, start, offset);
}

/** A site builds its contacts before the camera asks for the drawing. */
export class DamageGroups {
  private objects = new Map<object, Destructible>();
  get(key: object, type = 'building') {
    let target = this.objects.get(key);
    if (!target) this.objects.set(key, target = new Destructible(type));
    return target;
  }
}

// The road painter also draws vertical street furniture. Hide only its
// triangles. Terrain can still reseat the vertices while an object is down.
export const fixtureFaces = new WeakMap<object, Destructible>();

/** A hand-modelled yard rebuilds as one mesh at each terrain detail level.
 * Its stable collision slots identify the same trees or props in either mesh. */
export class YardParts {
  private objects = new Map<number,Destructible>();
  private ranges: [number,number,number][] = [];
  record(slot:number, type:string, first:number, end:number) {
    if (!this.objects.has(slot)) this.objects.set(slot,new Destructible(type));
    this.ranges.push([slot,first,end]);
  }
  attach(geometry:BufferGeometry, solids:Solid[]) {
    for (const [slot,first,end] of this.ranges) {
      this.objects.get(slot)!.bind([solids[slot]]).replace(geometry,first,end);
    }
    this.ranges.length=0;
  }
}
