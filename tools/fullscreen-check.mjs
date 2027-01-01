// The full-screen switch without a browser: support, labels, refusals and outside exits. All of it is a stand-in page;
// fullscreen-browser.mjs owns the real Fullscreen API. Row: fullscreen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from '../web/node_modules/esbuild/lib/main.js';
const source = readFileSync('web/src/fullscreen.ts', 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

class Node {
  children = []; attrs = {}; listeners = {}; classes = new Set(); text = ''; parent = null;
  classList = { toggle: (k, on) => { if (on) this.classes.add(k); else this.classes.delete(k); } };
  set innerHTML(html) { this.html = html; this.span = new Node(); }
  get textContent() { return this.text; } set textContent(t) { this.text = t; }
  querySelector(sel) { assert.equal(sel, 'span'); return this.span; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(k, fn) { (this.listeners[k] ??= []).push(fn); }
  take(...nodes) { for (const n of nodes) { if (n.parent) n.parent.children = n.parent.children.filter(c => c !== n); n.parent = this; } return nodes; }
  append(...nodes) { this.children.push(...this.take(...nodes)); } appendChild(n) { this.append(n); return n; }
  prepend(...nodes) { this.children.unshift(...this.take(...nodes)); }
  before(...nodes) { const p = this.parent; p.children.splice(p.children.indexOf(this), 0, ...p.take(...nodes)); }
  blur() { this.blurred = true; }
  click() { for (const fn of this.listeners.click ?? []) fn({}); }
}

async function verify(contents) {
  const { outputFiles } = await build({ stdin: { contents, loader: 'ts' }, platform: 'node', format: 'esm', write: false });
  const load = async ({ enabled = true, api = true, hud = true } = {}) => {
    const body = new Node(), card = new Node(), section = new Node(), replay = new Node(), resume = new Node(), page = new Node(), events = {}, timers = [];
    section.append(replay);
    const doc = { body, head: new Node(), documentElement: page, fullscreenEnabled: enabled, fullscreenElement: null, createElement: () => new Node(),
      getElementById: id => ({ titleCard: card, pauseReplay: replay, resumeGame: resume })[id] ?? null, addEventListener: (k, fn) => { events[k] = fn; } };
    const go = on => { doc.fullscreenElement = on ? page : null; events.fullscreenchange?.(); };
    const calls = [];
    if (api) {
      page.requestFullscreen = async options => { calls.push(['enter', options]); if (doc.refuse) throw new TypeError('not granted'); go(true); };
      doc.exitFullscreen = async () => { calls.push(['leave']); if (doc.refuse) throw new TypeError('no'); go(false); };
    }
    Object.assign(globalThis, { document: doc, setTimeout: fn => { timers.push(fn); return timers.length; } });
    const module = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text + `\n// ${Math.random()}`).toString('base64'));
    module.mountFullscreen(hud);
    const pair = section.children.find(n => n.className === 'pausePair');
    return { doc, body, card, section, replay, resume, pair, go, calls, timers, title: card.children[0], titleNote: card.children[1], pause: pair?.children[1], chip: body.children[0] };
  };
  for (const missing of [{ enabled: false }, { enabled: undefined, api: false }, { api: false }]) {
    const p = await load(missing.enabled === undefined ? { ...missing, enabled: null } : missing);
    assert.equal(p.card.children.length + p.body.children.length, 0, 'no support, no button');
    assert.deepEqual(p.section.children, [p.replay], 'Pause is left as it was');
  }
  assert.equal((await load({ hud: false })).body.children.length, 0, 'a tour has no chip');
  const p = await load(), all = [p.title, p.pause, p.chip];
  const labels = (label, on) => { for (const b of all) { assert.equal(b.span.textContent, label); assert.equal(b.attrs['aria-label'], label); assert.equal(b.title, label); assert.equal(b.classes.has('fsOn'), on); } assert.equal(p.resume.textContent, on ? 'Resume · P' : 'Resume · Esc'); };
  assert.ok(all.every(b => b.type === 'button')); assert.equal(p.titleNote.attrs.role, 'status');
  labels('Full screen', false);
  p.title.click(); assert.equal(p.calls.length, 1, 'the request runs inside the click'); assert.deepEqual(p.calls[0], ['enter', { navigationUI: 'hide' }]);
  await flush(); labels('Exit full screen', true);
  p.go(false); labels('Full screen', false);   // Escape, F11 or a swipe: only the event tells the page
  p.chip.click(); assert.ok(p.chip.blurred, 'the chip gives the keys back'); await flush(); labels('Exit full screen', true);
  p.pause.click(); await flush(); assert.deepEqual(p.calls.at(-1), ['leave']); labels('Full screen', false);
  p.doc.refuse = true; p.title.click(); await flush();
  labels('Full screen', false); assert.match(p.titleNote.textContent, /did not allow full screen/);
  p.timers.at(-1)(); assert.equal(p.titleNote.textContent, '', 'the note goes away');
  p.title.click(); await flush(); p.doc.refuse = false; p.pause.click(); await flush();
  assert.equal(p.titleNote.textContent, '', 'the next press clears every note'); labels('Exit full screen', true);
  p.doc.refuse = true; p.chip.click(); await flush(); labels('Exit full screen', true);
  assert.match(p.body.children[1].textContent, /did not leave full screen/);
}
const rejected = []; process.on('unhandledRejection', error => rejected.push(error));
await verify(source); await flush(); assert.deepEqual(rejected, [], 'no unhandled refusal');
for (const [name, from, to] of [
  ['support gate', 'if (!fullscreenSupported()) return;', ''],
  ['outside exit', "document.addEventListener('fullscreenchange', sync);", ''],
  ['caught refusal', "    if (isOn() === leaving) {", '    if (false) {'],
  ['note cleared', "for (const control of controls) control.note.textContent = '';", ''],
  ['whole page', 'document.documentElement.requestFullscreen({', "document.getElementById('c')!.requestFullscreen({"],
]) {
  assert.ok(source.includes(from), `${name}: anchor`);
  await assert.rejects(verify(source.replace(from, to)), undefined, `${name} mutant is caught`);
}
console.log('PASS full-screen switch (stand-in page): support, three labels in step, outside exit, refusals, five mutants');
