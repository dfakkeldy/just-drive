// Photograph the generated 70 on Reeves and the fitted 60 on Industrial Park Road.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first] = process.argv.slice(2);
const host = new URL(first).origin;
for (const [name, e, n, heading, value, low] of [
  ['reeves', 627889, 5053112, 321, 70, false],
  ['industrial', 628422, 5051450, 347, 60, true],
  ['reeves-night', 627889, 5053112, 321, 70, true],
]) {
  const h = heading * Math.PI / 180;
  const eye = [e - 13*Math.sin(h) - 4*Math.cos(h), n - 13*Math.cos(h) + 4*Math.sin(h)];
  const url = host + '/?area=pointtupper&mode=explore&radio=0&hud=0&res=1&weather=clear&date=2026-10-10'
    + '&q=' + (low ? 'low&time=21:30' : 'high&time=13:00') + '&cam=' + [...eye, 1.65, heading+9, 1, 48].join(',') + '&camground=1';
  const p = await open(url);
  try {
    await sleep(1500);
    const state = await p.read(`(() => {
      const m = mmm, signs = m.roadSigns;
      const s = signs.placed.find(b => b.entry.kind === 'speed' &&
        Math.hypot(b.entry.at[0]-${e}, b.entry.at[1]-${n}) < 3);
      if (!s) return null;
      const v = m.camera.position.clone().set(s.x, m.terrain.heightAt(s.x,s.z) + s.bottomY + s.height/2, s.z);
      const facing = (m.camera.position.x-s.x)*Math.sin(s.yaw) + (m.camera.position.z-s.z)*Math.cos(s.yaw);
      return { low:m.low, text:s.entry.text, generated:signs.network.generated.includes(s), facing,
        position:v.project(m.camera).toArray(), meshes:signs.group.children.length, error:m.renderer.getContext().getError() };
    })()`);
    console.log(name, state);
    await p.shot(out + '/speed-' + name + '.png');
    assert.ok(state && +state.text === value && state.low === low && state.generated === name.startsWith('reeves'));
    assert.ok(state.error === 0 && state.meshes > 0 && state.facing > 10 && state.position.every(v => Math.abs(v) < 1));
  } finally { await p.close(); }
}
