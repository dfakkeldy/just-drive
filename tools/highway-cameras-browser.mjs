// Highway camera pairs browser check & picture row:
// 1. Title card boots fast with #highwayCams collapsed, zero iframes and zero live 511 requests.
// 2. Offline fallback when 511.novascotia.ca is blocked: both camera fallbacks + links show, matched game stills load, attribution present.
// 3. Phone layout (390x844) fits with zero horizontal overflow.
// 4. Live 3D view toggle mounts a lazy iframe and clicking Start removes it.
// 5. Matched game camera views render cleanly for Mabou (#9) and Canso Causeway (#4) by day and dusk.
import assert from 'node:assert/strict';
import { open, sleep } from './cdp.mjs';
import { HIGHWAY_CAMERAS, cameraQuery } from '../web/src/highway-cameras.ts';

const [, , out, firstUrl] = process.argv;
const base = new URL(firstUrl).origin;

async function waitReady(page) {
  for (let i = 0; i < 120; i++) {
    if (await page.read("document.documentElement.dataset.mmmReady === 'true'")) return;
    await sleep(250);
  }
  throw Error('page did not reach mmmReady');
}

// Part 1: Title card lazy boot, offline fallback, phone layout, live 3D toggle & Start teardown.
const page = await open(`${base}/?title=1`);
try {
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*511.novascotia.ca*'] });
  await waitReady(page);

  const bootState = await page.read(`(() => {
    const details = document.getElementById('highwayCams');
    const imgs = [...(details?.querySelectorAll('.hcLiveImg') ?? [])];
    return {
      present: Boolean(details),
      open: Boolean(details?.open),
      iframes: details?.querySelectorAll('iframe').length ?? -1,
      liveRequested: imgs.filter(i => i.getAttribute('src')).length,
      startVisible: Boolean(document.getElementById('titleStart')?.getClientRects().length),
    };
  })()`);
  assert.deepEqual(bootState, { present: true, open: false, iframes: 0, liveRequested: 0, startVisible: true }, JSON.stringify(bootState));

  // Open the disclosure offline (511 blocked) and confirm fallback + matched game stills.
  await page.read(`document.querySelector('#highwayCams > summary').click()`);
  await sleep(1200);
  const openState = await page.read(`(() => {
    const details = document.getElementById('highwayCams');
    const cards = [...details.querySelectorAll('.hcCard')].map(c => ({
      id: c.dataset.cameraId,
      fallbackVisible: ![...c.querySelectorAll('.hcFallback')].find(f => f.textContent.includes('511'))?.hidden,
      liveHidden: c.querySelector('.hcLiveImg')?.hidden ?? false,
      stillLoaded: (() => {
        const s = [...c.querySelectorAll('img')].find(i => !i.classList.contains('hcLiveImg'));
        return Boolean(s && s.complete && s.naturalWidth > 100);
      })(),
      has511Link: Boolean(c.querySelector('a[href*="novascotia.ca"]')),
    }));
    const text = details.textContent || '';
    return {
      open: details.open,
      cards,
      hasAttribution: text.includes('Province of Nova Scotia') && text.includes('511 Nova Scotia'),
      hasDisclaimer: text.includes('30–40 min'),
    };
  })()`);
  assert.equal(openState.open, true);
  assert.equal(openState.cards.length, 2);
  assert.equal(openState.hasAttribution, true);
  assert.equal(openState.hasDisclaimer, true);
  for (const c of openState.cards) {
    assert.ok(c.fallbackVisible && c.liveHidden && c.stillLoaded && c.has511Link, JSON.stringify(c));
  }
  await page.read(`document.getElementById('highwayCams').scrollIntoView({ block: 'nearest' })`);
  await sleep(200);
  await page.shot(`${out}/title-cameras-offline-desktop.png`);

  // Phone layout check (390x844): zero horizontal overflow.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(300);
  const phoneFit = await page.read(`(() => {
    const card = document.getElementById('titleCard');
    const hc = document.getElementById('highwayCams');
    return {
      cardOverflow: card.scrollWidth - card.clientWidth,
      hcOverflow: hc.scrollWidth - hc.clientWidth,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  })()`);
  assert.ok(phoneFit.cardOverflow <= 2 && phoneFit.hcOverflow <= 2 && phoneFit.pageOverflow <= 2, 'phone overflow: ' + JSON.stringify(phoneFit));
  await page.read(`document.getElementById('highwayCams').scrollIntoView({ block: 'start' })`);
  await sleep(150);
  await page.shot(`${out}/title-cameras-offline-phone.png`);

  // Live 3D view toggle mounts one lazy iframe; Start tears it down cleanly.
  await page.send('Emulation.clearDeviceMetricsOverride');
  await sleep(200);
  await page.read(`document.querySelector('#highwayCams .hcCard [data-action="live-3d"]').click()`);
  await sleep(400);
  const toggled = await page.read(`(() => {
    const frames = [...document.querySelectorAll('#highwayCams iframe')];
    return { count: frames.length, src: frames[0]?.getAttribute('src') ?? '' };
  })()`);
  assert.equal(toggled.count, 1, 'live 3D view button mounts one iframe');
  assert.ok(toggled.src.includes('cam=627011') && toggled.src.includes('q=low'), 'iframe src: ' + toggled.src);

  await page.read(`document.getElementById('titleStart').click()`);
  await sleep(200);
  const afterStart = await page.read(`({ titleHidden: document.getElementById('title').hidden, iframes: document.querySelectorAll('#highwayCams iframe').length })`);
  assert.deepEqual(afterStart, { titleHidden: true, iframes: 0 });
  console.log('PASS title card highway cameras: collapsed on boot, offline fallback, matched stills, phone fit, live 3D toggle and Start teardown');
} finally {
  await page.close();
}

// Part 2: Matched in-game camera views (Mabou #9 and Canso Causeway #4) by day and dusk.
for (const cam of HIGHWAY_CAMERAS) {
  for (const [label, hour] of [['day', '12'], ['dusk', '16.75']]) {
    const extra = new URLSearchParams({ hour });
    const url = `${base}/?${cameraQuery(cam, { includeArea: true, liveWeather: false, extra })}`;
    const viewPage = await open(url);
    try {
      await waitReady(viewPage);
      await sleep(1500);
      const settled = await viewPage.read(`(() => {
        const c = document.getElementById('c');
        return { w: c?.width ?? 0, h: c?.height ?? 0, titleHidden: !document.getElementById('title') || document.getElementById('title').hidden };
      })()`);
      assert.ok(settled.w > 0 && settled.h > 0 && settled.titleHidden, `${cam.id} ${label}: ${JSON.stringify(settled)}`);
      await viewPage.shot(`${out}/${cam.id}-${label}.png`);
      console.log(`PASS picture ${cam.id}-${label}.png`);
    } finally {
      await viewPage.close();
    }
  }
}
