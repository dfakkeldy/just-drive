// The Just Drive front page (tools/just-home.mjs): built from the real builder into a temporary folder, then read as a
// visitor would. Every area has a card, a pin and a Drive link; mail and 1884 links go only where they belong.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { AREAS } from '../web/src/area.ts';
import { HISTORY_AREAS } from '../web/src/eras/history-areas.ts';
import { MAIL_URL, MAP, places } from './just-home.mjs';
import { HIGHWAY_CAMERAS, HIGHWAY_CAMERA_ATTRIBUTION, cameraLiveUrl } from '../web/src/highway-cameras.ts';
process.on('uncaughtException', e => { console.error(e.name + ': ' + e.message); process.exit(1); });

const out = mkdtempSync(join(tmpdir(), 'mmm-just-home-'));
try {
  execFileSync('node', ['tools/just-home.mjs', out], { stdio: 'pipe' });
  const html = readFileSync(`${out}/just/home/index.html`, 'utf8');
  assert.match(html,/\.legend\{position:absolute;[^}]*pointer-events:none/);
  assert.doesNotMatch(html.match(/\.legend\{[^}]*\}/)[0],/background/);
  assert.match(html,/<figure class="map">[\s\S]*?<figcaption class="legend">[\s\S]*?<\/figcaption><\/figure>/);
  assert.ok(html.includes('viewBox="180 80 520 680"'));
  assert.match(html,/@media\(max-width:599px\)\{footer nav\{display:grid;grid-template-columns:1fr 1fr/);
  assert.match(html,/@media\(min-width:600px\)\{\.roadPicture img\{object-position:50% 52%\}/);
  assert.match(html, /@media \(min-width:1000px\)\{header\{max-width:none;display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\);column-gap:40px;align-items:start\}header>\*\{grid-column:1\}header>\.roadPicture\{grid-column:2;grid-row:1\/span 4;align-self:center\}\}/);
  assert.doesNotMatch(html.match(/\.place \.mailCaption\{[^}]*\}/)[0],/font-size/);
  assert.match(html,/@media print\{header\{display:block\}/);
  // Optional parent-owned browser run: node tools/just-home-check.mjs --browser with CDP_PORT set.
  if(process.argv.includes('--browser')) {
    const {cdp,cdpFetch}=await import('./cdp.mjs');
    const port=process.env.CDP_PORT;assert.ok(port,'--browser needs the parent CDP_PORT');
    const tab=await(await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
    const c=await cdp(tab.webSocketDebuggerUrl);
    try {
      await c.send('Page.enable');await c.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
      const frame=(await c.send('Page.getFrameTree')).result.frameTree.frame.id;
      await c.send('Page.setDocumentContent',{frameId:frame,html});
      const result=await c.send('Runtime.evaluate',{expression:`(()=>{return [...document.querySelectorAll('.button.second')].map(e=>{const r=e.getBoundingClientRect(),drive=e.parentElement.querySelector('.button').getBoundingClientRect(),row=e.parentElement.getBoundingClientRect();return {height:r.height,width:r.width,driveWidth:drive.width,rowWidth:row.width,position:Math.abs(r.top-drive.top)<=1||r.top>=drive.bottom,fit:r.left>=row.left&&r.right<=row.right};});})()`,returnByValue:true});
      assert.ok(!result.result.exceptionDetails,JSON.stringify(result.result.exceptionDetails));
      const rows=result.result.result.value;assert.ok(rows.length);
      assert.ok(rows.every(r=>r.height>=44&&r.width<r.rowWidth&&r.position&&r.fit),'390px era actions keep their own width, row flow and full touch height: '+JSON.stringify(rows));
      // Report both widths. The longer era label cannot be narrower than Drive under width:auto alone.
      console.log('HOME_ACTION_WIDTHS '+JSON.stringify(rows));
    } finally {c.close();await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);}
  }
  const areas = AREAS.filter(a => a.id !== 'fixture');
  assert.equal([...html.matchAll(/<title>/g)].length, 1, 'one title');
  assert.match(html, /<title>Just Drive: a free 3D driving game on the real roads of Cape Breton<\/title>/);
  assert.match(html, /<meta name="viewport"/);
  for (const tag of ['title', 'description', 'type', 'url']) assert.match(html, new RegExp(`property="og:${tag}"`), 'og:' + tag);
  assert.match(html, /property="og:url" content="https:\/\/justdrive\.fakkeldy\.ca\/"/);
  assert.match(html, /rel="manifest" href="\/manifest-just\.webmanifest"/);
  const scripts = [...html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/gi)].map(m => m[0]);
  assert.deepEqual(scripts, ['<script src="/about/camera-season.js" defer></script>'], 'only the deferred camera-season script ships; pins and cards stay plain links');
  const seasonScript = readFileSync(`${out}/about/camera-season.js`, 'utf8');
  assert.ok(seasonScript.length > 500, 'camera-season.js built');
  assert.ok(seasonScript.includes('gem_hrdps_continental') && seasonScript.includes('best_match'), 'camera-season.js uses HRDPS with best_match fallback');
  assert.doesNotMatch(seasonScript, /511\.novascotia\.ca|getImageData|createElement\(["']canvas["']\)/i, 'camera-season.js never touches 511 or reads pixels');
  assert.match(html, /Open Government Licence/, 'the land outline credit');

  // Every public area: one card, one pin, and both link to its own address.
  assert.equal(places().length, areas.length);
  for (const area of areas) {
    const cardHtml = html.match(new RegExp(`<li class="place" id="place-${area.id}">([\\s\\S]*?)</div></li>`))?.[1];
    assert.ok(cardHtml, area.id + ' card');
    assert.ok(cardHtml.includes(`<a class="button" href="/${area.id}" aria-label="Drive in ${area.name}">Drive</a>`), area.id + ' Drive link');
    assert.match(html, new RegExp(`<a class="pin[^"]*" id="pin-${area.id}" href="/${area.id}"`), area.id + ' pin');
    const expectedMailHref = area.id === 'mabou' ? MAIL_URL : `${MAIL_URL}?mode=mail&amp;area=${area.id}`;
    assert.equal(cardHtml.includes(`href="${expectedMailHref}"`), !!area.mail, area.id + ': mail link only where the mail route is');
    const era = Object.values(HISTORY_AREAS).find(e => e.id === area.id);
    assert.equal(cardHtml.includes('href="/' + (era?.address ?? '-') + '"'), !!era, area.id + ': 1884 link only for era areas');
    const [x, y] = MAP.pins[area.id];
    assert.ok(x > 180 && x < 700 && y > 80 && y < 720, area.id + ' pin inside the map view');
  }
  assert.match(html, /Start in Mabou<\/a>/);
  assert.match(html, /<a href="\/about">built from the province’s LiDAR laser survey<\/a>/);
  assert.match(html, /No missions and no clock\./);
  assert.match(html, /property="og:image" content="https:\/\/justdrive\.fakkeldy\.ca\/about\/img\/road\.jpg"/);
  assert.match(html, /<figure class="roadPicture"><img src="\/about\/img\/road\.jpg"[^>]+><figcaption>The shore road near Mabou, in the game\.<\/figcaption>/);
  assert.equal((html.match(/class="mailCentre"/g)??[]).length,areas.filter(a=>a.mail).length,'only mail-route pins have a filled centre');
  assert.doesNotMatch(html, /<li>Mail route<\/li>/,'mail caption and action keep the meaning');
  assert.match(html, /free 3D driving game/);
  assert.match(html, /\.pin \.hit\{[^}]*stroke-width:44px;vector-effect:non-scaling-stroke/);
  const luminance=hex=>hex.match(/../g).map(n=>parseInt(n,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  assert.ok((luminance(html.match(/--maple:#([0-9a-f]{6})/)[1])+.05)/(luminance('0b1620')+.05)>=4.5,'mail action text contrast');
  assert.match(html, /aria-label="Drive in Mabou, mail route too"/);
  assert.match(html, /aria-label="Drive in Judique, mail route too"/);
  assert.match(html, /\.pin:focus-visible \.halo\{[^}]*stroke:#fff;stroke-width:3/);
  assert.match(html, /\.button.mail\{background:var\(--maple\);color:#0b1620/);
  assert.equal((html.match(/>Drive in 1884<\/a>/g) ?? []).length, Object.keys(HISTORY_AREAS).length);
  for (const place of ['Mabou', 'Judique']) assert.ok(html.includes(`aria-label="Drive in ${place}, 1884"`));
  assert.match(html, /Mabou Mail Madness: the same roads, with a mail route you cannot win\./);
  assert.match(html, /Judique Mail Madness: the same roads, with a mail route you cannot win\./);
  assert.match(html, /Choose a pin to drive/);
  assert.match(html, /\.button.second\{background:transparent;border:1px solid #e9d2ad/);
  assert.match(html, /@media\(max-width:599px\)\{[^\n]*\.button.second\{width:auto;justify-content:center\}/, 'phone era action keeps its own width');
  assert.match(html, /\.actions\{display:flex;flex-wrap:wrap;gap:8px;/, 'phone era action can wrap to the next row');
  assert.match(html, /\.button\{[^}]*min-height:44px;/, 'era action retains the 44px target floor');
  const colour = pattern => {
    const match = html.match(pattern);
    assert.ok(match, `built page colour: ${pattern}`);
    return match[1];
  };
  const waterLabel = colour(/\.water-label\{fill:#([0-9a-f]{6})\b/i);
  for (const name of ['sea', 'land']) {
    const background = colour(new RegExp(`--${name}:#([0-9a-f]{6})\\b`, 'i'));
    const values = [luminance(waterLabel), luminance(background)];
    assert.ok((Math.max(...values)+.05)/(Math.min(...values)+.05)>=4.5, `water labels contrast on ${name}`);
  }
  const lead = html.match(/<p class="lead">([\s\S]*?)<\/p>/)[1].replace(/<[^>]*>/g,'');
  for (const tag of ['name="description"', 'property="og:description"']) assert.ok(html.includes(`<meta ${tag} content="${lead}">`));
  // Every same-site link is an address the Worker serves; nothing names a home, a civic number or a private path.
  const cameraLinks = HIGHWAY_CAMERAS.map(c => cameraLiveUrl(c, { brand: 'just' }, { pathMode: true }).replaceAll('&', '&amp;'));
  const known = new Set(['/changes/', '/about', '/help', '/listen/', '/manifest-just.webmanifest', ...areas.map(a => '/' + a.id), ...Object.values(HISTORY_AREAS).map(e => '/' + e.address), ...cameraLinks]);
  for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) assert.ok(known.has(href), 'unknown link ' + href);
  assert.ok(html.includes('id="highway-cameras"'), 'highway cameras section');
  assert.ok(html.includes(HIGHWAY_CAMERA_ATTRIBUTION), '511 Nova Scotia attribution');
  const camSection = html.match(/<section class="highwayCams"[\s\S]*?<\/section>/)?.[0] ?? '';
  assert.match(camSection, /adapted from <a href="https:\/\/open-meteo\.com\/"[^>]*>Open-Meteo<\/a> snow-depth data \(<a href="https:\/\/open-meteo\.com\/en\/license"[^>]*>CC BY 4\.0<\/a>\)/, 'Open-Meteo CC BY 4.0 adaptation credit beside camera section');
  for (const cam of HIGHWAY_CAMERAS) {
    assert.ok(html.includes(`id="cam-${cam.id}"`), 'camera card ' + cam.id);
    assert.ok(html.includes(`src="${cam.imageUrl}"`), 'live 511 URL ' + cam.id);
    assert.ok(html.includes(`src="${cam.stillPath}"`), 'matched autumn still ' + cam.id);
    assert.ok(html.includes(`data-area="${cam.area}"`), 'camera area attribute ' + cam.id);
    assert.ok(html.includes(`data-autumn-src="${cam.stillPath}"`), 'camera autumn src attribute ' + cam.id);
    assert.ok(html.includes(`data-winter-src="${cam.winterStillPath}"`), 'camera winter src attribute ' + cam.id);
    assert.ok(html.includes(`href="${cam.pageUrl}"`), '511 page link ' + cam.id);
    const winterAsset = cam.winterStillPath.replace(/^\/about\/img\//, 'assets/about/');
    assert.ok(existsSync(winterAsset) && statSync(winterAsset).size > 20_000, 'winter still asset exists: ' + winterAsset);
  }
  // Verify the bundled front-page camera season helper switches to winter only when Open-Meteo reports snow on the ground.
  const { outputFiles } = await build({
    entryPoints: ['web/src/home-camera-season.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
  });
  const seasonMod = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
  const makeFakeImg = cam => {
    const attrs = new Map([
      ['src', cam.stillPath],
      ['data-area', cam.area],
      ['data-autumn-src', cam.stillPath],
      ['data-winter-src', cam.winterStillPath],
    ]);
    return {
      dataset: {},
      getAttribute: k => attrs.get(k) ?? null,
      setAttribute: (k, v) => { attrs.set(k, v); },
    };
  };
  const makeMemStore = () => {
    const map = new Map();
    return () => ({ getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); } });
  };
  const imgs = HIGHWAY_CAMERAS.map(makeFakeImg);
  const seenUrls = [];
  await seasonMod.applyHomeCameraSeason({ querySelectorAll: () => imgs }, {
    nowMs: 1_700_000_000_000,
    storage: makeMemStore(),
    fetchImpl: async url => {
      const s = String(url);
      seenUrls.push(s);
      const isMabou = s.includes('latitude=46.08&longitude=-61.39');
      return {
        ok: true,
        json: async () => ({
          current: {
            time: '2026-12-14T07:25', temperature_2m: -1.5, precipitation: 0, rain: 0, snowfall: 0,
            snow_depth: 0, weather_code: 3, cloud_cover: 90, wind_speed_10m: 12, wind_direction_10m: 270,
          },
          hourly: {
            time: ['2026-12-14T07:00'],
            snow_depth_best_match: [0],
            snow_depth_gem_hrdps_continental: [isMabou ? 0.04 : 0],
            temperature_2m_best_match: [-1.5],
            snowfall_best_match: [0],
          },
        }),
      };
    },
  });
  assert.equal(seenUrls.length, 2, 'one Open-Meteo fetch per camera area');
  assert.ok(seenUrls.every(u => u.includes('api.open-meteo.com') && u.includes('models=best_match,gem_hrdps_continental') && !u.includes('511.novascotia.ca')));
  assert.equal(imgs[0].getAttribute('src'), HIGHWAY_CAMERAS[0].winterStillPath, 'Mabou swaps to winter still when HRDPS reports 4 cm');
  assert.equal(imgs[0].dataset.season, 'winter');
  assert.equal(imgs[1].getAttribute('src'), HIGHWAY_CAMERAS[1].stillPath, 'Canso Causeway keeps autumn still when HRDPS reports 0 cm');
  assert.equal(imgs[1].dataset.season, 'autumn');

  // Offline / fetch failure keeps the autumn pictures untouched and never throws.
  const offlineImgs = HIGHWAY_CAMERAS.map(makeFakeImg);
  await seasonMod.applyHomeCameraSeason({ querySelectorAll: () => offlineImgs }, {
    nowMs: 1_700_000_000_000,
    storage: makeMemStore(),
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(offlineImgs[0].getAttribute('src'), HIGHWAY_CAMERAS[0].stillPath, 'offline Mabou keeps autumn still');
  assert.equal(offlineImgs[1].getAttribute('src'), HIGHWAY_CAMERAS[1].stillPath, 'offline Causeway keeps autumn still');

  assert.doesNotMatch(html, /red roof|\/Users\/|\b\d{3,5} [A-Z][a-z]+ (Road|Rd|Street|St)\b/i);
  console.log(`PASS Just Drive front page: ${areas.length} areas with card, pin and Drive link; mail link on ${areas.filter(a => a.mail).map(a => a.id)}; 1884 links on ${Object.keys(HISTORY_AREAS)}; camera-season script + winter stills; known links only`);
} finally { rmSync(out, { recursive: true, force: true }); }
