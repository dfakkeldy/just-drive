import { AREAS } from './area';
import { exactAddress, searchCivics, type Civic, type CivicIndex } from './civics';
import { readMapRoads } from './map-roads';

export const addressAreas = AREAS.filter(a => a.id !== 'fixture');
export const areaName = (id: string) => addressAreas.find(a => a.id === id)?.name ?? id;

export class MapSearch {
  readonly field = document.createElement('input');
  private readonly results = document.createElement('div');
  private revision = 0;

  constructor(index: HTMLElement, private load: () => Promise<CivicIndex[]>, private select: (p: Civic) => void) {
    const field = this.field;
    field.type = 'search'; field.id = 'mapAddress'; field.autocomplete = 'off'; field.maxLength = 100;
    field.placeholder = 'Street number and name';
    const label = Object.assign(document.createElement('label'), { htmlFor: field.id, textContent: 'Find an address' });
    this.results.id = 'mapMatches';
    this.results.setAttribute('aria-live', 'polite');
    index.append(label, field, this.results);
    field.oninput = () => { void this.fill(); };
    // Keep results scrollable above the phone keyboard, including on the aerial map.
    const size = () => {
      const v = window.visualViewport;
      // CSS still caps the panel at the map edge. A blur during a tap must not move the rows.
      index.style.height = !index.hidden && v && v.height < innerHeight
        ? Math.max(90, v.height + v.offsetTop - index.getBoundingClientRect().top - 12) + 'px' : '';
    };
    field.onfocus = size;
    window.visualViewport?.addEventListener('resize', size);
  }

  reset() {
    this.revision++;
    this.field.value = '';
    this.results.replaceChildren();
  }

  key(ev: KeyboardEvent) {
    const active = document.activeElement;
    if (active !== this.field && !this.results.contains(active)) return false;
    const rows = [...this.results.querySelectorAll('button')];
    if (ev.code === 'ArrowDown' || ev.code === 'ArrowUp') {
      ev.preventDefault();
      const i = rows.indexOf(active as HTMLButtonElement) + (ev.code === 'ArrowDown' ? 1 : -1);
      (rows[Math.min(i, rows.length - 1)] ?? this.field).focus();
    } else if (active !== this.field) return false;
    else if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
      if (!ev.repeat && rows.length === 1 && rows[0].dataset.exact) rows[0].click();
      else if (!ev.repeat) rows[0]?.focus();
    }
    return true;
  }

  private async fill() {
    const query = this.field.value.trim(), revision = ++this.revision;
    this.results.textContent = query ? 'Loading addresses…' : '';
    if (!query) return;
    const indexes = await this.load();
    if (revision !== this.revision) return;
    const matches = searchCivics(indexes, query);
    const missing = addressAreas.filter(a => !indexes.some(i => i.area === a.id));
    this.results.textContent = missing.length ? 'Could not load ' + missing.map(a => a.name).join(', ') + '.'
      : matches.length ? '' : 'No match. Try a number, street and community.';
    for (const p of matches) {
      const b = document.createElement('button');
      b.dataset.civic = p.id;
      if (!missing.length && exactAddress(query, p)) b.dataset.exact = 'true';
      const duplicate = matches.some(q => q !== p && q.label === p.label && q.community === p.community);
      b.textContent = p.label;
      b.append(Object.assign(document.createElement('small'), { textContent: p.community + ' · ' +
        (duplicate ? Math.round(p.east) + ' E, ' + Math.round(p.north) + ' N' : areaName(p.area)) }));
      b.onclick = () => this.select(p);
      this.results.append(b);
    }
    if (missing.length) this.results.append(Object.assign(document.createElement('button'), {
      textContent: 'Retry missing areas', onclick: () => { this.field.focus(); void this.fill(); },
    }));
  }
}

export function drawCivic(g: CanvasRenderingContext2D, x: number, y: number) {
  g.save();
  g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2);
  g.strokeStyle = '#162d35'; g.lineWidth = 7; g.stroke();
  g.fillStyle = '#ef523e'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
  g.restore();
}

/** A separate north-up inset. The remote roads and the civic are both in survey coordinates. */
export async function previewAddress(card: HTMLElement, p: Civic) {
  const box = Object.assign(document.createElement('div'), { textContent: 'Loading road preview…' });
  card.append(box);
  try {
    const { data } = await readMapRoads(p.area);
    if (!box.isConnected) return;
    const canvas = Object.assign(document.createElement('canvas'), { width: 560, height: 280 });
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#456158'; g.fillRect(0, 0, 560, 280);
    g.save(); g.translate(280, 140); g.scale(1, -1); g.translate(-p.east, -p.north);
    for (const road of data.roads) {
      const pts = road.openRange ? road.pts.slice(...road.openRange) : road.pts;
      if (!pts.length) continue;
      g.beginPath(); g.moveTo(...pts[0]);
      for (const [e, n] of pts) g.lineTo(e, n);
      g.lineWidth = road.kind <= 2 ? 5 : 2;
      g.strokeStyle = road.name === p.street ? '#ffd182' : '#d1dbca'; g.stroke();
    }
    g.restore(); g.scale(2, 2); drawCivic(g, 140, 70);
    g.fillStyle = '#10242b'; g.fillRect(6, 6, 97, 22);
    g.fillStyle = '#fff'; g.font = 'bold 12px system-ui'; g.fillText('↑ N · 560 m wide', 10, 22);
    canvas.setAttribute('aria-label', 'Roads around ' + p.label + ', north up');
    box.replaceChildren(canvas);
  } catch {
    box.textContent = 'Road preview unavailable. ';
    box.append(Object.assign(document.createElement('button'), { textContent: 'Retry', onclick: () => {
      card.querySelector<HTMLButtonElement>('button')?.focus();
      box.remove(); void previewAddress(card, p);
    } }));
  }
}
