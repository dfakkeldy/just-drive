// Node check for Reeves Street lanterns and curved lamp (web/src/street-lanterns.ts). Runs without data/.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

// Rule 8 measures the heap. The background compiler puts its own memory there and the result then changes from run to run.
// This flag only works when Node starts, so start again with it.
const COMPILE_HERE = '--no-concurrent-recompilation';
if (!process.execArgv.includes(COMPILE_HERE)) {
  const run = spawnSync(process.execPath, [COMPILE_HERE, fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit' });
  if (run.error) console.error(`FAIL: ${run.error.message}`);
  process.exit(run.status ?? 1);
}

const targetArg = process.argv[2] ?? 'web/src/street-lanterns.ts', srcPath = resolve(targetArg);
if (!existsSync(srcPath)) { console.error(`FAIL: missing module ${targetArg}`); process.exit(1); }

const { build } = createRequire(resolve('web/package.json'))('esbuild');
const lamps = JSON.parse(readFileSync(resolve('web/src/observed-street-lamps.json'), 'utf8')).areas.pointtupper;
const VILLAGE = [628400, 5052600], BANNER_HEX = [0x7a2a22, 0x26304a, 0x1f6b4a, 0xb9c6c4];
const CURVED_HEX = 0x9aa09e, NIGHT_LENS_HEX = 0xffe2b0;
const temp = mkdtempSync(join(tmpdir(), 'mmm-lanterns-'));
let fakeNow = 10_000, prevFinish, finishRef;
const realPerf = performance.now.bind(performance), realDate = Date.now;
performance.now = () => fakeNow; Date.now = () => fakeNow;

try {
  const out = join(temp, 'lanterns.mjs');
  await build({
    stdin: { contents: `export { StreetLanterns } from './street-lanterns'; export { FINISH } from './finish-choice'; export * as THREE from 'three';`, resolveDir: resolve('web/src'), loader: 'ts' },
    plugins: [{ name: 'lantern-src', setup(b) {
      b.onResolve({ filter: /^\.\/street-lanterns$/ }, () => ({ path: srcPath }));
      b.onLoad({ filter: /.*/ }, a => a.path === srcPath ? { contents: readFileSync(srcPath, 'utf8'), resolveDir: resolve('web/src'), loader: 'ts' } : null);
    } }],
    bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent',
  });
  const { StreetLanterns, FINISH, THREE } = await import(out);
  finishRef = FINISH; prevFinish = FINISH.mode; FINISH.mode = 'on';

  const W = lamps.map(l => ({ ...l, x: l.east - VILLAGE[0], z: VILLAGE[1] - l.north, rx: Math.sin(l.road * Math.PI / 180), rz: -Math.cos(l.road * Math.PI / 180) }));
  const camAt = (x, z) => new THREE.Vector3(x, 20, z);
  const camCenter = camAt((W[0].x + W[W.length - 1].x) * 0.5, (W[0].z + W[W.length - 1].z) * 0.5);
  const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const colDiff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
  const lum = c => (c[0] + c[1] + c[2]) / 3;

  const makeTerrain = () => {
    const state = { queries: 0, offset: 0, mode: 'all', record: false, seen: [] };
    const height = (x, z) => 35 + 0.04 * x - 0.025 * z + state.offset;
    const terrain = { heightAt(x, z) {
      state.queries++; if (state.record) state.seen.push([x, z]);
      if (state.mode === 'none') return null;
      if (state.mode === 'even') {
        let best = 0, bestD = Infinity;
        for (let i = 0; i < W.length; i++) { const d = (x - W[i].x) ** 2 + (z - W[i].z) ** 2; if (d < bestD) { bestD = d; best = i; } }
        if (best % 2 === 1) return null;
      }
      return height(x, z);
    } };
    return { terrain, state, height };
  };

  const meshesOf = g => { const list = []; g.traverse(o => { assert.ok(!o.isLight, 'no lights allowed'); if (o.isMesh) list.push(o); }); return list; };
  const noTex = m => !m.map && !m.alphaMap && !m.emissiveMap && !m.bumpMap && !m.normalMap && !m.roughnessMap && !m.metalnessMap;
  const totalTris = g => meshesOf(g).reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);

  const extractTris = (group, mesh) => {
    group.updateMatrixWorld(true);
    const g = mesh.geometry, pos = g.attributes.position, norm = g.attributes.normal, col = g.attributes.color, idx = g.index, mat = mesh.material;
    const total = idx ? idx.count : pos.count, start = Math.max(0, g.drawRange.start), count = Math.min(total - start, g.drawRange.count);
    const tris = [];
    if (!group.visible || !mesh.visible || count <= 0) return tris;
    const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), gn = new THREE.Vector3();
    const inst = new THREE.Color(1, 1, 1);
    if (mesh.isInstancedMesh) {
      const at = new THREE.Matrix4(); mesh.getMatrixAt(0, at); mesh.getColorAt(0, inst);
      assert.ok(mesh.count === 1 && at.equals(new THREE.Matrix4()), 'the lens is one instance, in its own place');
    }
    const tint = [mat.color.r * inst.r, mat.color.g * inst.g, mat.color.b * inst.b];
    const vc = i => mat.vertexColors && col ? [col.getX(i) * tint[0], col.getY(i) * tint[1], col.getZ(i) * tint[2]] : tint;
    for (let k = start; k + 2 < start + count; k += 3) {
      const i0 = idx ? idx.getX(k) : k, i1 = idx ? idx.getX(k + 1) : k + 1, i2 = idx ? idx.getX(k + 2) : k + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
      assert.ok([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z].every(Number.isFinite), 'non-finite vertex');
      if (norm) {
        na.fromBufferAttribute(norm, i0).applyMatrix3(nm); nb.fromBufferAttribute(norm, i1).applyMatrix3(nm); nc.fromBufferAttribute(norm, i2).applyMatrix3(nm);
        for (const nv of [na, nb, nc]) assert.ok(Number.isFinite(nv.x + nv.y + nv.z) && Math.abs(nv.length() - 1) < 0.08, `bad normal len=${nv.length().toFixed(3)}`);
      } else assert.ok(mat.type === 'MeshBasicMaterial', 'lit geometry needs normals');
      ab.subVectors(b, a); ac.subVectors(c, a); gn.crossVectors(ab, ac);
      const len = gn.length(); if (len < 1e-10) continue;
      gn.multiplyScalar(1 / len);
      if (norm) assert.ok(gn.dot(na.clone().add(nb).add(nc)) > 0, 'winding disagrees with vertex normals');
      const c0 = vc(i0), c1 = vc(i1), c2 = vc(i2);
      tris.push({ a: a.clone(), b: b.clone(), c: c.clone(), cx: (a.x + b.x + c.x) / 3, cy: (a.y + b.y + c.y) / 3, cz: (a.z + b.z + c.z) / 3, gn: gn.clone(), area: len * 0.5, col: [(c0[0] + c1[0] + c2[0]) / 3, (c0[1] + c1[1] + c2[1]) / 3, (c0[2] + c1[2] + c2[2]) / 3] });
    }
    return tris;
  };

  const checkSpheres = group => {
    group.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const m of meshesOf(group)) {
      const g = m.geometry, pos = g.attributes.position, idx = g.index;
      assert.equal(m.frustumCulled, true, 'frustumCulled must stay true');
      const total = idx ? idx.count : pos.count, start = Math.max(0, g.drawRange.start), count = Math.min(total - start, g.drawRange.count);
      if (!m.visible || count <= 0) continue;
      if (!g.boundingSphere) g.computeBoundingSphere();
      // The renderer culls by the sphere of the mesh when it has one, and makes it once only.
      if (m.boundingSphere === null) m.computeBoundingSphere();
      const bs = m.boundingSphere ?? g.boundingSphere;
      assert.ok(bs && Number.isFinite(bs.radius) && bs.radius > 0 && bs.radius < 900 && Number.isFinite(bs.center.x + bs.center.y + bs.center.z), `bad boundingSphere r=${bs?.radius}`);
      for (let k = start; k < start + count; k++) { v.fromBufferAttribute(pos, idx ? idx.getX(k) : k); assert.ok(v.distanceTo(bs.center) <= bs.radius + 0.05, `vertex outside boundingSphere (${v.distanceTo(bs.center).toFixed(2)} > ${bs.radius.toFixed(2)})`); }
    }
  };

  const checkGeometry = (inst, heightFn, night, label, knownFn = () => true) => {
    const meshes = meshesOf(inst.group), body = meshes.find(m => m.material.type === 'MeshLambertMaterial'), lens = meshes.find(m => m.material.type === 'MeshBasicMaterial');
    assert.ok(body && Boolean(lens) === night, `${label}: expected body mesh and night=${night} lens mesh`);
    const byLamp = W.map(() => []), lensByLamp = W.map(() => []);
    for (const [src, dst] of [[extractTris(inst.group, body), byLamp], [lens ? extractTris(inst.group, lens) : [], lensByLamp]]) {
      for (const t of src) {
        if (t.cy <= -40) continue;
        let best = -1, bestD = 4.5;
        for (let i = 0; i < W.length; i++) { const d = Math.hypot(t.cx - W[i].x, t.cz - W[i].z); if (d < bestD) { bestD = d; best = i; } }
        assert.ok(best >= 0, `${label}: stray triangle at (${t.cx.toFixed(1)},${t.cy.toFixed(1)},${t.cz.toFixed(1)})`);
        dst[best].push(t);
      }
    }
    const nightCol = lin(NIGHT_LENS_HEX), curvedCol = lin(CURVED_HEX);
    for (let i = 0; i < W.length; i++) {
      const l = W[i], sx = -l.rz, sz = l.rx, gy = heightFn(l.x, l.z), tris = byLamp[i], ltris = lensByLamp[i];
      if (!knownFn(i)) { assert.equal(tris.length + ltris.length, 0, `${label}: unknown lamp ${i} visible`); continue; }
      assert.ok(tris.length > 0, `${label}: lamp ${i} missing geometry`);
      let minY = Infinity, maxY = -Infinity;
      for (const t of tris) for (const p of [t.a, t.b, t.c]) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
      assert.ok(minY >= gy - 0.25 && minY <= gy + 0.05, `${label}: lamp ${i} foot y=${minY.toFixed(2)} vs gy=${gy.toFixed(2)}`);
      const loc = p => [(p.x - l.x) * l.rx + (p.z - l.z) * l.rz, (p.x - l.x) * sx + (p.z - l.z) * sz, p.y - gy];
      if (l.kind === 'lantern') {
        assert.ok(Math.abs(maxY - (gy + 5.7)) <= 0.06, `${label}: lantern ${i} top ${(maxY - gy).toFixed(3)} != 5.7`);
        const shaft = tris.filter(t => { const r = Math.hypot(t.cx - l.x, t.cz - l.z), dy = t.cy - gy; return dy >= 0.3 && dy <= 4.5 && Math.abs(dy - 3.30) > 0.05 && r >= 0.025 && r <= (dy > 3.15 ? 0.073 : 0.12) && Math.abs(t.gn.y) < 0.5; });
        assert.ok(shaft.length >= 6, `${label}: lantern ${i} missing pole shaft (${shaft.length})`);
        for (const t of shaft) assert.ok(t.gn.x * (t.cx - l.x) + t.gn.z * (t.cz - l.z) > 0 && lum(t.col) < 0.15, `${label}: lantern ${i} pole winding/colour`);
        const cap = tris.filter(t => t.cy - gy >= 5.56);
        assert.ok(cap.length >= 4, `${label}: lantern ${i} missing cap`);
        for (const t of cap) assert.ok((t.cx - l.x) * t.gn.x + (t.cy - (gy + 5.54)) * t.gn.y + (t.cz - l.z) * t.gn.z > 0, `${label}: lantern ${i} cap wound inward`);
        const capR = Math.max(...tris.filter(t => t.cy - gy >= 5.50).flatMap(t => [t.a, t.b, t.c]).map(p => Math.hypot(p.x - l.x, p.z - l.z)));
        assert.ok(capR >= 0.20 && capR <= 0.30 && tris.some(t => t.cy - gy > 5.10 && t.cy - gy < 5.54), `${label}: lantern ${i} cap radius (${capR.toFixed(3)}) or support rods`);
        for (const ry of [3.30, 4.65]) assert.ok(tris.some(t => { const [u, , dy] = loc({ x: t.cx, y: t.cy, z: t.cz }); return Math.abs(dy - ry) <= 0.08 && u > 0.25 && Math.abs(t.gn.x * sx + t.gn.z * sz) < 0.85 && lum(t.col) < 0.15; }), `${label}: lantern ${i} missing banner rod at ${ry}m`);
        let posA = 0, negA = 0, bMinU = Infinity, bMaxU = -Infinity, bMinY = Infinity, bMaxY = -Infinity, bMaxV = 0;
        const wantCol = lin(BANNER_HEX[i % 4]);
        for (const t of tris) {
          const [cu, cv, cdy] = loc({ x: t.cx, y: t.cy, z: t.cz }), ds = t.gn.x * sx + t.gn.z * sz, triH = Math.max(t.a.y, t.b.y, t.c.y) - Math.min(t.a.y, t.b.y, t.c.y);
          if (Math.abs(ds) <= 0.9 || cu <= 0.05 || cdy < 3.25 || cdy > 4.70 || (triH <= 0.06 && (cdy <= 3.36 || cdy >= 4.59))) continue;
          if (ds > 0) posA += t.area; else negA += t.area;
          if (Math.abs(cv) > 1e-4) assert.ok(cv * ds > 0, `${label}: lantern ${i} banner wound inward`);
          assert.ok(colDiff(t.col, wantCol) <= 0.04, `${label}: lantern ${i} banner colour mismatch`);
          for (const p of [t.a, t.b, t.c]) { const [u, v, dy] = loc(p); bMinU = Math.min(bMinU, u); bMaxU = Math.max(bMaxU, u); bMinY = Math.min(bMinY, dy); bMaxY = Math.max(bMaxY, dy); bMaxV = Math.max(bMaxV, Math.abs(v)); }
        }
        assert.ok(posA >= 0.60 && negA >= 0.60, `${label}: lantern ${i} banner needs two faces (+${posA.toFixed(2)},-${negA.toFixed(2)})`);
        assert.ok(bMinU >= 0.05 && bMinU <= 0.12 && bMaxU >= 0.58 && bMaxU <= 0.68, `${label}: lantern ${i} banner u=[${bMinU.toFixed(2)},${bMaxU.toFixed(2)}]`);
        assert.ok(bMinY >= 3.26 && bMinY <= 3.34 && bMaxY >= 4.61 && bMaxY <= 4.69 && bMaxV <= 0.06, `${label}: lantern ${i} banner y=[${bMinY.toFixed(2)},${bMaxY.toFixed(2)}] |v|=${bMaxV.toFixed(3)}`);
        if (night) {
          assert.ok(ltris.length > 0 && ltris.some(t => t.gn.y < -0.5), `${label}: lantern ${i} night lens missing/upward`);
          const lr = Math.max(...ltris.flatMap(t => [t.a, t.b, t.c]).map(p => Math.hypot(p.x - l.x, p.z - l.z)));
          assert.ok(lr >= 0.13 && lr <= 0.23, `${label}: lantern ${i} night lens radius ${lr.toFixed(3)}`);
          for (const t of ltris) assert.ok(t.cy - gy >= 5.20 && t.cy - gy <= 5.65 && colDiff(t.col, nightCol) <= 0.04, `${label}: lantern ${i} lens height/colour`);
        }
      } else {
        assert.ok(maxY >= gy + 9.75 && maxY <= gy + 10.10, `${label}: curved top ${(maxY - gy).toFixed(3)} != 9.9`);
        const shaft = tris.filter(t => t.cy - gy >= 0.3 && t.cy - gy <= 6.0 && Math.abs(t.gn.y) < 0.5);
        assert.ok(shaft.length >= 6, `${label}: curved missing straight shaft`);
        for (const t of shaft) { const [u, v] = loc({ x: t.cx, y: t.cy, z: t.cz }); assert.ok(Math.abs(u) <= 0.25 && Math.abs(v) <= 0.25 && t.gn.x * (t.cx - l.x) + t.gn.z * (t.cz - l.z) > 0 && colDiff(t.col, curvedCol) <= 0.05, `${label}: curved shaft stray/winding/colour`); }
        const bend = tris.filter(t => { const [, v] = loc({ x: t.cx, y: t.cy, z: t.cz }), dy = t.cy - gy; return dy > 6.0 && dy < 9.7 && Math.abs(v) > 0.015 && Math.abs(t.gn.x * sx + t.gn.z * sz) > 0.3; });
        assert.ok(bend.length >= 6, `${label}: curved missing bend`);
        for (const t of bend) { const [, v] = loc({ x: t.cx, y: t.cy, z: t.cz }); assert.ok(v * (t.gn.x * sx + t.gn.z * sz) > 0, `${label}: curved bend wound inward`); }
        const tipTris = tris.filter(t => { const [u, , dy] = loc({ x: t.cx, y: t.cy, z: t.cz }); return u >= 2.0 && dy >= 9.4; });
        assert.ok(tipTris.length >= 6, `${label}: curved missing head near tip`);
        let maxU = -Infinity, maxV = 0, ox = 0, oy = 0, oz = 0, outDot = 0, areaSum = 0;
        for (const t of tipTris) { ox += t.cx * t.area; oy += t.cy * t.area; oz += t.cz * t.area; areaSum += t.area; for (const p of [t.a, t.b, t.c]) { const [u, v] = loc(p); maxU = Math.max(maxU, u); maxV = Math.max(maxV, Math.abs(v)); } }
        ox /= areaSum; oy /= areaSum; oz /= areaSum;
        for (const t of tipTris) outDot += ((t.cx - ox) * t.gn.x + (t.cy - oy) * t.gn.y + (t.cz - oz) * t.gn.z) * t.area;
        assert.ok(maxU >= 2.50 && maxU <= 3.30 && maxV <= 0.35 && outDot / areaSum > 0.02, `${label}: curved tip u=${maxU.toFixed(2)} |v|=${maxV.toFixed(2)} out=${(outDot / areaSum).toFixed(3)}`);
        if (night) {
          assert.ok(ltris.length > 0 && ltris.some(t => t.gn.y < -0.5), `${label}: curved night lens missing/upward`);
          let su = 0, sv = 0, sy = 0, sa = 0;
          for (const t of ltris) { const [u, v, dy] = loc({ x: t.cx, y: t.cy, z: t.cz }); su += u * t.area; sv += v * t.area; sy += dy * t.area; sa += t.area; assert.ok(colDiff(t.col, nightCol) <= 0.04, `${label}: curved lens colour`); }
          assert.ok(su / sa >= 2.20 && su / sa <= 3.05 && Math.abs(sv / sa) <= 0.15 && sy / sa >= 9.60 && sy / sa <= 9.96, `${label}: curved lens u=${(su / sa).toFixed(2)} v=${(sv / sa).toFixed(2)} y=${(sy / sa).toFixed(2)}`);
        }
      }
    }
  };

  // Rule 1 & Rule 6: area/modern gates, draw counts, materials, untoned, no textures/lights/shadows/DoubleSide.
  const t0 = makeTerrain();
  for (const [a, m, n] of [['mabou', true, false], ['judique', true, false], ['', true, false], ['pointtupper', false, false], ['pointtupper', false, true]]) assert.equal(StreetLanterns.forArea(a, VILLAGE, t0.terrain, m, n, false), null, `expected null for (${a}, modern=${m})`);
  const day = StreetLanterns.forArea('pointtupper', VILLAGE, t0.terrain, true, false, false), night = StreetLanterns.forArea('pointtupper', VILLAGE, t0.terrain, true, true, false), low = StreetLanterns.forArea('pointtupper', VILLAGE, t0.terrain, true, true, true);
  assert.ok(day && night && low && day.group instanceof THREE.Group, 'forArea must build pointtupper modern instances');
  assert.equal(meshesOf(day.group).length, 1, 'day must be 1 draw');
  assert.equal(meshesOf(night.group).length, 2, 'night must be 2 draws');
  for (const inst of [day, night, low]) for (const m of meshesOf(inst.group)) {
    assert.ok(!m.castShadow && noTex(m.material) && m.material.side === THREE.FrontSide, 'no shadows, textures or DoubleSide');
    if (m.material.type === 'MeshLambertMaterial') assert.equal(m.material.vertexColors, true, 'body uses vertexColors');
    else assert.ok(m.material.type === 'MeshBasicMaterial' && m.material.toneMapped === false && String(m.material.customProgramCacheKey()).startsWith('untoned:'), 'night lens must use untoned(MeshBasicMaterial({ toneMapped: false }))');
    if (m.material.type === 'MeshBasicMaterial') assert.ok(m.isInstancedMesh && m.instanceColor && !m.material.vertexColors && !m.material.transparent, 'the lens draws like the traffic lights, so it adds no shader program');
  }

  // Rule 8: unknown ground hidden + bounding spheres across none -> partial -> full -> shifted.
  {   // a lamp at 700 to 800 m has ground, the near ones have none: still hidden
    const t = makeTerrain(), far = StreetLanterns.forArea('pointtupper', VILLAGE, t.terrain, true, true, false), [a, b] = [W[0], W[W.length - 1]];
    const d = Math.hypot(a.x - b.x, a.z - b.z), cam = camAt(a.x + (a.x - b.x) / d * 20, a.z + (a.z - b.z) / d * 20), away = l => Math.hypot(l.x - cam.x, l.z - cam.z);
    const ring = W.filter(l => away(l) > 705 && away(l) < 795), known = t.terrain.heightAt;
    if (!ring.length) { const l = b, k = 750 / d; cam.set(l.x + (a.x - l.x) * k, 20, l.z + (a.z - l.z) * k); ring.push(l); }
    t.terrain.heightAt = (x, z) => ring.some(l => Math.hypot(l.x - x, l.z - z) < 1) ? known(x, z) : null;
    fakeNow += 600; far.update(cam); assert.equal(far.group.visible, false, 'a far lamp with ground does not show the group'); far.dispose();
  }
  const t1 = makeTerrain(); t1.state.mode = 'none';
  const live = StreetLanterns.forArea('pointtupper', VILLAGE, t1.terrain, true, true, false);
  live.update(camCenter);
  assert.equal(live.group.visible, false, 'hidden while no ground is known');
  for (const m of meshesOf(live.group)) assert.equal(extractTris(live.group, m).filter(t => t.cy > -40).length, 0, 'unknown ground must stay out of sight');
  checkSpheres(live.group);
  t1.state.mode = 'even'; fakeNow += 600; live.update(camCenter);
  assert.equal(live.group.visible, true, 'visible near known lamps');
  checkGeometry(live, t1.height, true, 'partial', i => i % 2 === 0); checkSpheres(live.group);
  t1.state.mode = 'all'; fakeNow += 600; live.update(camCenter);
  checkGeometry(live, t1.height, true, 'high-night'); checkSpheres(live.group);
  t1.state.offset = 80; fakeNow += 600; live.update(camCenter);
  checkGeometry(live, t1.height, true, 'shifted'); checkSpheres(live.group);

  // Rules 2-7, 9: day, night, low detail triangle caps and all parts kept.
  fakeNow += 600; day.update(camCenter); night.update(camCenter); low.update(camCenter);
  checkGeometry(day, t0.height, false, 'day'); checkGeometry(low, t0.height, true, 'low-night');
  const highTris = totalTris(night.group), lowTris = totalTris(low.group);
  assert.ok(highTris <= 3500 && lowTris <= 2000 && lowTris < highTris, `triangle budgets failed: high=${highTris}, low=${lowTris}`);

  // Rule 8: <= 2 Hz throttle, no writes or allocation when unchanged, 800 m query limit, 700 m hiding.
  t1.state.queries = 0; fakeNow += 600; live.update(camCenter);
  const q0 = t1.state.queries;
  assert.ok(q0 > 0 && q0 <= W.length, `expected 1..${W.length} queries on tick, got ${q0}`);
  const snap = meshesOf(live.group).map(m => [m.geometry, m.geometry.attributes.position.array, m.geometry.attributes.position.version, m.geometry.index?.version]);
  for (let i = 0; i < 20; i++) { fakeNow += 20; live.update(camCenter); }
  assert.equal(t1.state.queries, q0, 'must not query more than twice a second');
  fakeNow += 200; live.update(camCenter);
  assert.ok(t1.state.queries > q0, 'must query again after 500 ms');
  meshesOf(live.group).forEach((m, i) => assert.ok(m.geometry === snap[i][0] && m.geometry.attributes.position.array === snap[i][1] && m.geometry.attributes.position.version === snap[i][2] && m.geometry.index?.version === snap[i][3], 'must not write or reallocate buffers when unchanged'));

  setFlagsFromString('--expose_gc');
  const gc = runInNewContext('gc'), mem = () => { const u = process.memoryUsage(); return u.heapUsed + u.arrayBuffers; };
  const allocPerCall = fn => { for (let i = 0; i < 6000; i++) fn(); const s = []; for (let p = 0; p < 7; p++) { gc(); const b = mem(); for (let i = 0; i < 400; i++) fn(); s.push(Math.max(0, mem() - b) / 400); } return s.sort((a, b) => a - b)[1]; };
  const idleB = allocPerCall(() => live.update(camCenter)), tickB = allocPerCall(() => { fakeNow += 600; live.update(camCenter); });
  assert.ok(idleB < 380 && tickB < 2200, `allocation when unchanged (idle=${idleB.toFixed(1)}, tick=${tickB.toFixed(1)} B/call)`);

  const dx = W[0].x - W[W.length - 1].x, dz = W[0].z - W[W.length - 1].z, dl = Math.hypot(dx, dz), outCam = d => camAt(W[0].x + (dx / dl) * d, W[0].z + (dz / dl) * d);
  t1.state.record = true; t1.state.seen.length = 0; fakeNow += 600;
  const c500 = outCam(500); live.update(c500);
  assert.ok(live.group.visible && t1.state.seen.some(([x, z]) => Math.hypot(x - W[0].x, z - W[0].z) < 1) && t1.state.seen.every(([x, z]) => Math.hypot(x - c500.x, z - c500.z) <= 801), '800 m query limit');
  t1.state.record = false; t1.state.queries = 0; fakeNow += 600; live.update(outCam(900));
  assert.ok(t1.state.queries === 0 && !live.group.visible, 'hidden with 0 queries beyond 800 m');
  fakeNow += 600; live.update(outCam(650)); assert.equal(live.group.visible, true, 'visible at 650 m');
  fakeNow += 600; live.update(outCam(750)); assert.equal(live.group.visible, false, 'hidden at 750 m');
  fakeNow += 600; live.update(camCenter); assert.equal(live.group.visible, true, 'visible again on return');

  // Rule 1: dispose releases geometries and materials.
  for (const inst of [day, night, low, live]) {
    const disposes = [];
    for (const m of meshesOf(inst.group)) for (const o of [m.geometry, m.material]) { const orig = o.dispose.bind(o); let c = 0; o.dispose = () => { c++; orig(); }; disposes.push(() => c); }
    inst.dispose(); assert.ok(disposes.every(c => c() > 0), 'dispose() must dispose all geometries and materials'); inst.dispose();
  }
  console.log(`PASS street-lanterns (high=${highTris} tris, low=${lowTris} tris, idle=${idleB.toFixed(1)}B, tick=${tickB.toFixed(1)}B)`);
} finally {
  if (finishRef) finishRef.mode = prevFinish;
  performance.now = realPerf; Date.now = realDate;
  rmSync(temp, { recursive: true, force: true });
}
