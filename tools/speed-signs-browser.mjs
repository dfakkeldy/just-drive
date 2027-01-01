// Photograph the generated 70 on Reeves and the fitted 60 on Industrial Park Road.
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
const [out, first] = process.argv.slice(2);
const shots = out + '/evidence/speed';
mkdirSync(shots, { recursive: true });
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
      const gpu = texture => m.renderer.properties.get(texture).__webglTexture;
      const atlas = gpu(signs.material.map);
      const shared = !!atlas && atlas === gpu(signs.material.lightMap);
      const v = m.camera.position.clone().set(s.x, m.terrain.heightAt(s.x,s.z) + s.bottomY + s.height/2, s.z);
      const facing = (m.camera.position.x-s.x)*Math.sin(s.yaw) + (m.camera.position.z-s.z)*Math.cos(s.yaw);
      const top = v.clone(); top.y += s.height/2;
      const height = v.clone().project(m.camera).y - top.project(m.camera).y;
      return { shared, height:Math.abs(height), aspect:s.width/s.height, low:m.low, text:s.entry.text, generated:signs.network.generated.includes(s), facing,
        position:v.project(m.camera).toArray(), meshes:signs.group.children.length, error:m.renderer.getContext().getError() };
    })()`);
    console.log(name, state);
    const file = shots + '/' + name + '.png';
    await p.shot(file);
    assert.ok(state && +state.text === value && state.low === low && state.generated === name.startsWith('reeves'));
    assert.ok(state.error === 0 && state.meshes > 0 && state.facing > 10 && state.position.every(v => Math.abs(v) < 1));
    assert.ok(state.shared, 'the sign art and reflection must use one GPU texture');
    // Read the finished frame, including night shading, fog and LOW resolution.
    const contrast = await p.read(`(async () => {
      const img = new Image(); img.src = 'data:image/png;base64,${readFileSync(file).toString('base64')}';
      await img.decode();
      const x = img.width*(1+${state.position[0]})/2, y = img.height*(1 - ${state.position[1]})/2;
      const h = img.height*${state.height}, w = h*${state.aspect};
      const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d');
      ctx.drawImage(img,0,0);
      const pixels = ctx.getImageData(x-w*.35, y-h*.05, w*.7, h*.38).data;
      const levels = Array.from(pixels).filter((_,i) => i%4===1).sort((a,b)=>a-b);
      return { ink:levels[Math.floor(levels.length*.1)], face:levels[Math.floor(levels.length*.9)] };
    })()`);
    console.log(name, contrast);
    assert.ok(contrast.face >= 130 && contrast.face - contrast.ink >= 85, name + ' numerals must stand out');
    // Hit this post, stream its cell out and back, then reset the real damage system.
    if (name === 'reeves') {
      const impact = await p.read(`(async () => {
        const m = mmm, signs = m.roadSigns, drive = m.vehicle.crashDrive, v = drive.vehicle;
        const s = signs.network.generated.find(b => Math.hypot(b.entry.at[0]-${e}, b.entry.at[1]-${n}) < 3);
        const cell = signs.cells.find(c => c.signs.includes(s));
        const positions = () => {
          const {start, end} = cell.records.find(r => r.sign === s);
          return cell.mesh.geometry.attributes.position.array.slice(start*3, end*3);
        };
        const standing = positions(), heading = -s.yaw, dx = Math.sin(heading), dz = -Math.cos(heading);
        const nose = Math.max(...v.spec.envelope.circles) + v.spec.envelope.radius;
        Object.assign(v, {x:s.x-dx*(nose+.02), z:s.z-dz*(nose+.02), y:m.terrain.heightAt(s.x,s.z),
          heading, speed:25, vx:25*dx, vz:25*dz});
        drive.step(1/120);
        v.vx = v.vz = v.speed = 0;
        for (let i=0; i<160; i++) drive.step(1/120);
        drive.draw(true);
        const fell = signs.fallen.has(s) && positions().some((x,i) => Math.abs(x-standing[i]) > .5);
        const gpu = texture => m.renderer.properties.get(texture).__webglTexture;
        const gl = m.renderer.getContext(), original = gpu(signs.material.map);
        const before = m.renderer.info.memory.textures;
        signs.update({x:1e6,z:1e6});
        const released = !cell.mesh && !signs.material && !signs.atlas &&
          !gl.isTexture(original) && m.renderer.info.memory.textures === before - 1;
        signs.update(m.camera.position);
        const persisted = positions().some((x,i) => Math.abs(x-standing[i]) > .5);
        drive.reset();
        const restored = positions().every((x,i) => Math.abs(x-standing[i]) < 1e-5);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const rebuilt = gpu(signs.material.map);
        const shared = !!rebuilt && gl.isTexture(rebuilt) && rebuilt === gpu(signs.material.lightMap);
        return {fell, released, persisted, restored, shared};
      })()`);
      console.log('Speed sign impact', impact);
      assert.deepEqual(impact, {fell:true, released:true, persisted:true, restored:true, shared:true});
    }
  } finally { await p.close(); }
}
