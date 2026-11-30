// Pure Node checks (+ in-memory mutations) for seamless area crossings:
// data integrity, gate matching, crossing/mail-prompt triggers, URL/settings preservation,
// one-shot session handoff, Edge open/closed gates, sign canvas text and triangle budget.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../web/node_modules/esbuild/lib/main.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, 'web/src');

function makeCanvasDoc() {
  const drawn = [];
  const gradient = { addColorStop() {} };
  const doc = {
    getElementById: () => null,
    createElement: () => {
      const canvas = { width: 0, height: 0, text: [] };
      const ctx = new Proxy({
        canvas,
        fillText(s) { const t = String(s); canvas.text.push(t); drawn.push(t); },
        strokeText(s) { const t = String(s); canvas.text.push(t); drawn.push(t); },
        measureText: (s) => ({ width: String(s).length * 24 }),
        createLinearGradient: () => gradient,
        createRadialGradient: () => gradient,
      }, { get: (o, k) => (k in o ? o[k] : () => {}) });
      canvas.getContext = () => ctx;
      return canvas;
    },
  };
  return { doc, drawn };
}

function makeStorage(blocked = false) {
  const map = new Map();
  return {
    getItem(k) { if (blocked) throw Error('blocked'); return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { if (blocked) throw Error('blocked'); map.set(k, String(v)); },
    removeItem(k) { if (blocked) throw Error('blocked'); map.delete(k); },
  };
}

async function bundleModules(overrides = {}) {
  const entry = [
    "export * from './area-crossings-rules';",
    "export { Edge } from './edge';",
    "export { CrossingSignFactory, createCrossingSignTexture } from './area-crossing-sign';",
    "export * as THREE from 'three';",
  ].join('\n');
  const result = await build({
    stdin: { contents: entry, resolveDir: SRC, loader: 'ts' },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    plugins: [{
      name: 'override-src',
      setup(b) {
        b.onLoad({ filter: /web\/src\/(area-crossings-rules|area-crossing-sign|edge)\.ts$/ }, (args) => {
          const name = args.path.split('/').pop();
          if (name && name in overrides) return { contents: overrides[name], loader: 'ts' };
          return undefined;
        });
      },
    }],
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
}

function verifySuite(mod) {
  const {
    AREA_CROSSINGS,
    AREA_SIGN_LABELS,
    CROSSING_HANDOFF_KEY,
    areaSignLabel,
    crossingsForArea,
    matchGateCrossing,
    evaluateCrossing,
    buildCrossingUrl,
    writeCrossingHandoff,
    readCrossingHandoff,
    Edge,
    CrossingSignFactory,
    THREE,
  } = mod;

  // 1. Committed data table integrity and public place-name checks.
  assert.ok(AREA_CROSSINGS.length >= 40, `expected >=40 crossings, got ${AREA_CROSSINGS.length}`);
  const mailWords = /\b(mail|post|route|shift|carrier|delivery)\b/i;
  for (const [id, label] of Object.entries(AREA_SIGN_LABELS)) {
    assert.ok(label.displayName.length > 0, `${id} displayName`);
    assert.ok(label.signLines.length >= 1 && label.signLines.length <= 2, `${id} signLines count`);
    for (const line of label.signLines) {
      assert.doesNotMatch(line, mailWords, `${id} sign label must be plain public place name`);
    }
  }
  for (const c of AREA_CROSSINGS) {
    assert.ok(c.from in AREA_SIGN_LABELS && c.to in AREA_SIGN_LABELS && c.from !== c.to, `valid pair ${c.from}->${c.to}`);
    assert.ok(c.road.length > 0, `road name present on ${c.from}->${c.to}`);
    for (const n of [c.halfWidth, c.gateE, c.gateN, c.gateHeading, c.signE, c.signN, c.signHeading, c.arriveE, c.arriveN, c.arriveHeading]) {
      assert.ok(Number.isFinite(n), `finite numeric fields on ${c.from}->${c.to}`);
    }
  }
  const judiqueToPortHood = crossingsForArea('judique').find((c) => c.to === 'porthood' && c.road === 'Highway 19');
  assert.ok(judiqueToPortHood, 'Judique -> Port Hood Highway 19 crossing exists');
  const mabouToPortHood = crossingsForArea('mabou').find((c) => c.to === 'porthood' && c.road === 'Highway 19');
  assert.ok(mabouToPortHood, 'Mabou -> Port Hood Highway 19 crossing exists');

  // 2. Gate matching independent of vehicle nose.
  const judiqueVillage = [617134.985, 5081420.851];
  const wx = judiqueToPortHood.gateE - judiqueVillage[0];
  const wz = judiqueVillage[1] - judiqueToPortHood.gateN;
  const hRad = judiqueToPortHood.gateHeading * Math.PI / 180;
  assert.equal(matchGateCrossing(wx, wz, hRad, judiqueVillage, crossingsForArea('judique')), judiqueToPortHood, 'matches exact wall gate');
  assert.equal(matchGateCrossing(wx, wz, hRad + Math.PI, judiqueVillage, crossingsForArea('judique')), null, 'rejects opposite heading');
  assert.equal(matchGateCrossing(wx + 20, wz, hRad, judiqueVillage, crossingsForArea('judique')), null, 'rejects distant gate');

  // 3. Crossing trigger & mail-mode isolation.
  const ux = Math.sin(hRad), uz = -Math.cos(hRad);
  const justCross = evaluateCrossing(
    { x: wx - ux * 2.0, z: wz - uz * 2.0, heading: hRad, speed: 15 },
    judiqueVillage,
    crossingsForArea('judique'),
    false,
  );
  assert.equal(justCross?.kind, 'cross', 'Just Drive triggers crossing near the line');
  assert.equal(justCross?.crossing, judiqueToPortHood);

  const tooFar = evaluateCrossing(
    { x: wx - ux * 20, z: wz - uz * 20, heading: hRad, speed: 20 },
    judiqueVillage,
    crossingsForArea('judique'),
    false,
  );
  assert.equal(tooFar, null, 'Just Drive does not trigger 20 m early');

  const wrongWay = evaluateCrossing(
    { x: wx - ux * 1.5, z: wz - uz * 1.5, heading: hRad + Math.PI, speed: 15 },
    judiqueVillage,
    crossingsForArea('judique'),
    false,
  );
  assert.equal(wrongWay, null, 'Just Drive does not trigger when facing back into the area');

  const offRoad = evaluateCrossing(
    { x: wx - ux * 1.5 + Math.cos(hRad) * 14, z: wz - uz * 1.5 + Math.sin(hRad) * 14, heading: hRad, speed: 15 },
    judiqueVillage,
    crossingsForArea('judique'),
    false,
  );
  assert.equal(offRoad, null, 'Just Drive does not trigger off-road');

  const mabouVillage = [624271, 5103301];
  const mwx = mabouToPortHood.gateE - mabouVillage[0];
  const mwz = mabouVillage[1] - mabouToPortHood.gateN;
  const mh = mabouToPortHood.gateHeading * Math.PI / 180;
  const mux = Math.sin(mh), muz = -Math.cos(mh);
  const mailApproach = evaluateCrossing(
    { x: mwx - mux * 2.0, z: mwz - muz * 2.0, heading: mh, speed: 12 },
    mabouVillage,
    crossingsForArea('mabou'),
    true,
  );
  assert.equal(mailApproach?.kind, 'mail-prompt', 'Mail mode offers prompt and never auto-crosses');
  assert.equal(mailApproach?.crossing, mabouToPortHood);

  // 4. URL building preserves vehicle, time/weather, radio and settings; strips stale placement params.
  const srcQuery = new URLSearchParams('area=judique&vehicle=sxs&weather=rain&rain=steady&playerDate=2026-10-12&playerTime=18:15&exag=2&q=low&touch=1&radio=103.5&at=1,2,3&start=highway-19&demo=5&title=1');
  const justHref = buildCrossingUrl(
    { brand: 'just', area: 'judique' },
    judiqueToPortHood,
    '/judique',
    srcQuery,
    { vehicleId: 'sxs', view: 'seat', trailerAttached: false },
  );
  const justUrl = new URL(justHref, 'https://justdrive.fakkeldy.ca');
  assert.equal(justUrl.pathname, '/porthood', 'Just Drive navigates to clean /porthood path');
  assert.equal(justUrl.searchParams.get('area'), null, 'Just Drive omits ?area=');
  assert.equal(justUrl.searchParams.get('driveAt'), `${judiqueToPortHood.arriveE},${judiqueToPortHood.arriveN},${judiqueToPortHood.arriveHeading}`);
  assert.equal(justUrl.searchParams.get('vehicle'), 'sxs');
  assert.equal(justUrl.searchParams.get('weather'), 'rain');
  assert.equal(justUrl.searchParams.get('playerDate'), '2026-10-12');
  assert.equal(justUrl.searchParams.get('playerTime'), '18:15');
  assert.equal(justUrl.searchParams.get('exag'), '2');
  assert.equal(justUrl.searchParams.get('q'), 'low');
  assert.equal(justUrl.searchParams.get('touch'), '1');
  assert.equal(justUrl.searchParams.get('radio'), '103.5');
  assert.equal(justUrl.searchParams.get('view'), 'seat');
  for (const stripped of ['at', 'start', 'demo', 'title']) {
    assert.equal(justUrl.searchParams.get(stripped), null, `strips ${stripped}`);
  }

  // Mail host entering Mabou from Port Hood must set mode=explore so driveAt is honoured and mail shift is not started.
  const portHoodToMabou = crossingsForArea('porthood').find((c) => c.to === 'mabou' && c.road === 'Highway 19');
  assert.ok(portHoodToMabou);
  const mailHostHref = buildCrossingUrl(
    { brand: 'mail', area: null },
    portHoodToMabou,
    '/',
    new URLSearchParams('area=porthood&weather=fog'),
    { vehicleId: 'truck', trailerAttached: true, view: 'chase' },
  );
  const mailHostUrl = new URL(mailHostHref, 'https://mmm.fakkeldy.ca');
  assert.equal(mailHostUrl.pathname, '/');
  assert.equal(mailHostUrl.searchParams.get('area'), 'mabou');
  assert.equal(mailHostUrl.searchParams.get('mode'), 'explore');
  assert.equal(mailHostUrl.searchParams.get('vehicle'), 'truck');
  assert.equal(mailHostUrl.searchParams.get('trailer'), '1');
  assert.equal(mailHostUrl.searchParams.get('weather'), 'fog');
  assert.equal(mailHostUrl.searchParams.get('view'), null);

  // 5. One-shot session handoff (speed + radio dial + TTL + blocked storage).
  const store = makeStorage();
  const t0 = 1_700_000_000_000;
  writeCrossingHandoff(judiqueToPortHood, 21.5, '92.5', store, t0);
  const arrivalParams = new URLSearchParams(`driveAt=${judiqueToPortHood.arriveE},${judiqueToPortHood.arriveN},${judiqueToPortHood.arriveHeading}`);
  const got = readCrossingHandoff('porthood', arrivalParams, store, t0 + 1500);
  assert.ok(got, 'reads fresh matching handoff');
  assert.equal(got.speed, 21.5);
  assert.equal(got.radioDial, '92.5');
  assert.equal(readCrossingHandoff('porthood', arrivalParams, store, t0 + 2000), null, 'handoff is one-shot (consumed on read)');

  writeCrossingHandoff(judiqueToPortHood, 18, null, store, t0);
  assert.equal(readCrossingHandoff('porthood', arrivalParams, store, t0 + 60_000), null, 'expired handoff rejected');

  writeCrossingHandoff(judiqueToPortHood, 18, null, store, t0);
  assert.equal(readCrossingHandoff('mabou', arrivalParams, store, t0 + 500), null, 'wrong area rejected');

  writeCrossingHandoff(judiqueToPortHood, 18, null, store, t0);
  assert.equal(readCrossingHandoff('porthood', new URLSearchParams('driveAt=614000,5096000,0'), store, t0 + 500), null, 'mismatched driveAt rejected');

  const blocked = makeStorage(true);
  writeCrossingHandoff(judiqueToPortHood, 18, '92.5', blocked, t0);
  assert.equal(readCrossingHandoff('porthood', arrivalParams, blocked, t0 + 500), null, 'blocked storage handled safely');
  assert.equal(typeof CROSSING_HANDOFF_KEY, 'string');

  // 6. Edge + CrossingSignFactory: open gate in Just Drive, route-end sign + barricade in Mail mode, 1884 untouched, lean triangle budget.
  const prevDocument = globalThis.document;
  try {
    const { doc, drawn } = makeCanvasDoc();
    globalThis.document = doc;
    const village = [617134.985, 5081420.851];
    const bounds = [-2987, -5407, 15205, 10737];
    // Synthetic two-road fixture: one road crossing at Judique's Highway 19 gate, one heading to unbaked east land.
    const gateZ = bounds[1]; // north edge
    const gateX = judiqueToPortHood.gateE - village[0];
    const roadH = judiqueToPortHood.gateHeading * Math.PI / 180;
    const dx = Math.sin(roadH) * 80, dz = -Math.cos(roadH) * 80;
    const roads = {
      roads: [
        { kind: 1, name: 'Highway 19', halfWidth: 3.6, pts: [[gateX - dx, gateZ - dz], [gateX + dx, gateZ + dz]] },
        { kind: 3, name: 'Unbaked Lane', halfWidth: 2.6, pts: [[bounds[2] - 50, 0], [bounds[2] + 50, 0]] },
      ],
    };
    const terrain = { heightAt: () => 25, meshHeightAt: () => 25 };

    // Just Drive: crossing gate opens (no barricade) + large green overhead sign with NO mail/route words.
    const justEdge = new Edge(roads, terrain, bounds, false, 3.2, false, null);
    drawn.length = 0;
    const attached = justEdge.attachCrossings(crossingsForArea('judique'), village, false);
    assert.equal(attached, 1, 'exactly one crossing gate matched');
    assert.equal(justEdge.gateCount, 2);
    assert.equal(justEdge.crossingCount, 1);
    assert.equal(justEdge.openGateCount, 1);
    justEdge.update(new THREE.Vector3(gateX, 25, gateZ));
    const summary = justEdge.gateSummary();
    const crossingGate = summary.find((g) => g.to === 'porthood');
    assert.ok(crossingGate && crossingGate.open && crossingGate.signBuilt && !crossingGate.barricadeBuilt, 'crossing gate open with sign built and no barricade');
    assert.ok(drawn.some((t) => t === 'PORT HOOD'), `Just Drive sign draws PORT HOOD: ${JSON.stringify(drawn)}`);
    assert.ok(drawn.some((t) => t === 'Drive on to continue'), `Just Drive sign draws Drive on to continue: ${JSON.stringify(drawn)}`);
    for (const line of drawn) assert.doesNotMatch(line, mailWords, `Just Drive sign must contain no mail/route words: ${line}`);

    // Unbaked gate stays closed with barricade when camera approaches it.
    justEdge.update(new THREE.Vector3(bounds[2], 25, 0));
    const closedGate = justEdge.gateSummary().find((g) => g.to === null);
    assert.ok(closedGate && !closedGate.open && !closedGate.signBuilt && closedGate.barricadeBuilt, 'unbaked gate keeps barricade');

    // Sign geometry draw/triangle budget check.
    const factory = new CrossingSignFactory();
    const signGroup = factory.build('porthood', 3.6, false);
    let meshes = 0, triangles = 0;
    signGroup.traverse((o) => {
      if (o.isMesh) {
        meshes++;
        const idx = o.geometry.index;
        triangles += idx ? idx.count / 3 : o.geometry.attributes.position.count / 3;
      }
    });
    assert.equal(meshes, 2, 'overhead guide sign uses 2 meshes (1 gantry frame + 1 sign face)');
    assert.ok(triangles <= 80, `overhead guide sign triangle count ${triangles} <= 80`);

    // Mail mode: sign draws ROUTE ENDS HERE + PORT HOOD + Continue in Just Drive, and barricade stays closed.
    const mailEdge = new Edge(roads, terrain, bounds, true, 3.2, false, null);
    drawn.length = 0;
    assert.equal(mailEdge.attachCrossings(crossingsForArea('judique'), village, true), 1);
    assert.equal(mailEdge.openGateCount, 0, 'Mail mode keeps crossing gate closed');
    mailEdge.update(new THREE.Vector3(gateX, 25, gateZ));
    const mailGate = mailEdge.gateSummary().find((g) => g.to === 'porthood');
    assert.ok(mailGate && !mailGate.open && mailGate.signBuilt && mailGate.barricadeBuilt, 'Mail mode shows both guide sign and route-end barricade');
    assert.ok(drawn.includes('ROUTE ENDS HERE'), 'Mail sign draws ROUTE ENDS HERE');
    assert.ok(drawn.includes('Continue in Just Drive'), 'Mail sign draws Continue in Just Drive');

    // 1884 plainTimber keeps zero crossings.
    const eraEdge = new Edge(roads, terrain, bounds, false, 3.2, true, null);
    assert.equal(eraEdge.attachCrossings(crossingsForArea('judique'), village, false), 0, '1884 plainTimber attaches no modern crossings');
  } finally {
    globalThis.document = prevDocument;
  }

  assert.equal(areaSignLabel('pointtupper').signLines.length, 2);
}

const baseMod = await bundleModules();
verifySuite(baseMod);
console.log('PASS area-crossings-rules: data, matching, triggers, mail safety, URL/settings preservation, one-shot handoff, Edge gates and sign budget');

if (process.argv.includes('--mutations')) {
  const rulesSrc = readFileSync(resolve(SRC, 'area-crossings-rules.ts'), 'utf8');
  const edgeSrc = readFileSync(resolve(SRC, 'edge.ts'), 'utf8');
  const signSrc = readFileSync(resolve(SRC, 'area-crossing-sign.ts'), 'utf8');

  const mutants = [
    ['mail-auto-cross', 'area-crossings-rules.ts', "best = { kind: 'mail-prompt', crossing: c };", "best = { kind: 'cross', crossing: c };"],
    ['wrong-way-trigger', 'area-crossings-rules.ts', 'if (headingCos <= 0.35) continue;', 'if (false && headingCos <= 0.35) continue;'],
    ['early-trigger', 'area-crossings-rules.ts', 'if (along < -3.5 || along > 12) continue;', 'if (along < -35 || along > 12) continue;'],
    ['drop-mail-host-explore', 'area-crossings-rules.ts', "query.set('mode', 'explore');", ''],
    ['keep-stale-at', 'area-crossings-rules.ts', "'at', 'road',", "'road',"],
    ['replay-handoff', 'area-crossings-rules.ts', 'if (raw !== null) store.removeItem(CROSSING_HANDOFF_KEY);', ''],
    ['ignore-handoff-ttl', 'area-crossings-rules.ts', 'if (now < parsed.ts - 5000 || now - parsed.ts > HANDOFF_TTL_MS) return null;', ''],
    ['barricade-stays-closed', 'edge.ts', 'gate.open = !mailMode;', 'gate.open = false;'],
    ['era-1884-modern-sign', 'edge.ts', 'if (this.plainTimber || !crossings.length) return 0;', 'if (!crossings.length) return 0;'],
    ['just-sign-mail-words', 'area-crossing-sign.ts', "const subtitle = mailMode ? 'Continue in Just Drive' : 'Drive on to continue';", "const subtitle = 'Route continues ahead';"],
  ];

  for (const [name, file, from, to] of mutants) {
    const original = file === 'area-crossings-rules.ts' ? rulesSrc : file === 'edge.ts' ? edgeSrc : signSrc;
    assert.ok(original.includes(from), `mutant ${name} anchor missing in ${file}`);
    const mutated = original.replace(from, to);
    assert.notEqual(mutated, original, `mutant ${name} is a no-op`);
    const mod = await bundleModules({ [file]: mutated });
    let threw = false;
    try { verifySuite(mod); } catch { threw = true; }
    assert.ok(threw, `mutant ${name} survived`);
    console.log(`KILLED ${name}`);
  }
  console.log(`PASS area-crossings-rules mutations: ${mutants.length}/${mutants.length} killed`);
}
