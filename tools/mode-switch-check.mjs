// Pure Node rules + in-memory mutation check for web/src/mode-switch.ts.
// Run: node tools/run-node-check.mjs tools/mode-switch-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { AREAS } from '../web/src/area.ts';

const source = readFileSync('web/src/mode-switch.ts', 'utf8');
const mainSource = readFileSync('web/src/main.ts', 'utf8');
const FORBIDDEN_JUST = /\b(mail|post|route|shift|carrier|delivery)\b/i;

async function load(text) {
  const { outputFiles } = await build({
    stdin: { contents: text, resolveDir: process.cwd() + '/web/src', loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', write: false,
  });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
}

function makeDom() {
  const all = [];
  class El {
    tagName; id = ''; className = ''; textContent = ''; href = ''; type = ''; value = ''; htmlFor = '';
    hidden = false; open = false; dataset = {}; attributes = new Map(); children = []; parentElement = null;
    listeners = {}; options = [];
    constructor(tag) { this.tagName = tag.toUpperCase(); all.push(this); }
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return k === 'href' ? this.href : (this.attributes.get(k) ?? null); }
    appendChild(child) {
      if (child.parentElement) child.parentElement.children = child.parentElement.children.filter(c => c !== child);
      this.children.push(child); child.parentElement = this; return child;
    }
    append(...nodes) { for (const n of nodes) this.appendChild(n); }
    insertBefore(node, before) {
      const i = before ? this.children.indexOf(before) : -1;
      if (i < 0) this.appendChild(node);
      else { this.children.splice(i, 0, node); node.parentElement = this; }
    }
    after(...nodes) {
      const p = this.parentElement; if (!p) return;
      const i = p.children.indexOf(this);
      p.children.splice(i + 1, 0, ...nodes);
      for (const n of nodes) n.parentElement = p;
    }
    before(...nodes) {
      const p = this.parentElement; if (!p) return;
      const i = p.children.indexOf(this);
      p.children.splice(i, 0, ...nodes);
      for (const n of nodes) n.parentElement = p;
    }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    click() { for (const fn of this.listeners.click ?? []) fn({ preventDefault() {} }); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
    querySelectorAll(sel) {
      const found = [];
      const match = el => {
        if (sel.startsWith('#')) return el.id === sel.slice(1);
        if (sel.startsWith('.')) return el.className.split(/\s+/).includes(sel.slice(1));
        if (sel === 'label[for="exag"]') return el.tagName === 'LABEL' && el.htmlFor === 'exag';
        return el.tagName === sel.toUpperCase();
      };
      const walk = node => { for (const c of node.children) { if (match(c)) found.push(c); walk(c); } };
      walk(this);
      return found;
    }
    get text() { return this.textContent + this.children.map(c => ' ' + c.text).join(''); }
  }
  const head = new El('head'), body = new El('body');
  globalThis.document = {
    head, body,
    createElement: tag => new El(tag),
    getElementById: id => all.find(e => e.id === id) ?? null,
  };
  return { El, head, body, all, document: globalThis.document };
}

function verify(m) {
  const realAreas = AREAS.filter(a => a.id !== 'fixture');
  assert.deepEqual(m.SWITCHABLE_AREAS.map(a => a.id), realAreas.map(a => a.id), 'uses exact existing non-fixture AREAS');
  assert.ok(!m.SWITCHABLE_AREAS.some(a => a.id === 'fixture'), 'fixture excluded');

  const mailSite = { brand: 'mail', area: null };
  const justSite = { brand: 'just', area: 'mabou' };

  // Same-origin relative URLs only (never external origin), stripping transient keys including tour and interior.
  const dirty = new URLSearchParams('mode=mail&daily=1&trip=quarry&tour=lights&interior=depot-loading&start=blackstone-road:0.4&driveAt=1,2,3&era=1884&at=1,2,3&test=1&touch=1&q=low');
  const mabouDrive = m.justDriveSwitchAddress(mailSite, 'mabou', '/', dirty);
  assert.equal(mabouDrive, '/?mode=explore&touch=1&q=low', 'mail -> Just Drive Mabou stays same-origin and strips transient keys');
  assert.ok(!mabouDrive.startsWith('http'), 'same-origin relative path only');
  assert.equal(m.areaSwitchAddress(mailSite, 'mabou', '/', new URLSearchParams('area=judique&mode=explore')), '/?mode=explore', 'switching back to Mabou drops stale area=judique');

  const judiqueDrive = m.areaSwitchAddress(mailSite, 'judique', '/', dirty);
  assert.equal(judiqueDrive, '/?mode=explore&touch=1&q=low&area=judique', 'mail -> Judique stays same-origin with area + mode=explore');
  assert.equal(dirty.get('daily'), '1', 'caller URLSearchParams is not mutated');

  // Unknown area falls back to Mabou.
  assert.equal(m.areaSwitchAddress(mailSite, 'invented-place', '/', new URLSearchParams()), '/?mode=explore');

  // Return to mail mode lands in Mabou by default (or stays in a mail-enabled area like Judique), drops vehicle/car/trailer/era/daily/tour/house/interior, normalizes xmas=gallery -> 1, same origin.
  const backMail = m.mailModeAddress(mailSite, '/', new URLSearchParams('area=porthood&mode=explore&tour=lights&interior=depot-loading&xmas=gallery&house=5&vehicle=truck&car=bike&trailer=1&era=1884&touch=1&q=low'));
  assert.equal(backMail, '/?mode=mail&xmas=1&touch=1&q=low', 'back to mail mode resets to Mabou same-origin by default, drops tour/house/interior/car and normalizes xmas=gallery');
  const judiqueMail = m.mailModeAddress(mailSite, '/', new URLSearchParams('area=judique&mode=explore&tour=lights&vehicle=truck&touch=1&q=low'), 'judique');
  assert.equal(judiqueMail, '/?area=judique&mode=mail&touch=1&q=low', 'mailModeAddress keeps mail-enabled area Judique');
  const nonMailAreaToMabou = m.mailModeAddress(mailSite, '/', new URLSearchParams('area=westbay&mode=explore&touch=1'), 'westbay');
  assert.equal(nonMailAreaToMabou, '/?mode=mail&touch=1', 'mailModeAddress resets non-mail area West Bay to Mabou');
  assert.equal(m.areaSwitchAddress(mailSite, 'porthood', '/', new URLSearchParams('xmas=gallery&house=3&touch=1')), '/?xmas=1&touch=1&mode=explore&area=porthood', 'area switch normalizes xmas=gallery -> 1 and drops house');
  assert.equal(m.mailModeAddress(justSite, '/judique', new URLSearchParams()), null, 'Just Drive brand has no mailModeAddress');

  // Just Drive brand area switch uses path-based same-origin URLs and drops mode + tour.
  const justJudique = m.areaSwitchAddress(justSite, 'judique', '/mabou', new URLSearchParams('mode=mail&tour=lights&site=just&touch=1&q=low&trip=x'));
  assert.equal(justJudique, '/judique?site=just&touch=1&q=low', 'Just Drive brand uses clean path URL');

  // Storage isolation: Just Drive brand never touches localStorage['mmm.mode'].
  let touches = 0;
  const throwingStore = { setItem() { touches++; throw new Error('must not touch storage'); } };
  m.saveModePreference(justSite, 'mail', throwingStore);
  assert.equal(touches, 0, 'Just Drive brand never writes mmm.mode');
  const writes = [];
  m.saveModePreference(mailSite, 'explore', { setItem: (k, v) => writes.push([k, v]) });
  m.saveModePreference(mailSite, 'mail', { setItem: (k, v) => writes.push([k, v]) });
  assert.deepEqual(writes, [['mmm.mode', 'explore'], ['mmm.mode', 'mail']]);

  // DOM tests: Pause (direct 2-tap grid), Title, Settings (controller-friendly links, no <select>), Report, Places.
  {
    const dom = makeDom();
    globalThis.location = { pathname: '/', search: '?touch=1&q=low' };
    const navs = [], storeWrites = [];
    globalThis.localStorage = { setItem: (k, v) => storeWrites.push([k, v]) };

    const pauseScreen = dom.document.createElement('div'); pauseScreen.id = 'pauseScreen';
    const pauseSec = dom.document.createElement('section'); pauseScreen.appendChild(pauseSec);
    m.mountPauseModeSwitch(pauseScreen, { site: mailSite, areaId: 'mabou', mailMode: true, navigate: u => navs.push(u) });
    assert.ok(pauseScreen.querySelector('#pauseJustDrive'), 'mail pause has Just Drive button');
    assert.equal(pauseScreen.querySelector('#pauseMailMode'), null, 'mail pause has no redundant mail button');
    assert.equal(pauseScreen.querySelector('#pauseAreas').tagName, 'DIV', 'pause areas are directly visible (2 taps from driving)');
    const pauseLinks = pauseScreen.querySelectorAll('.msAreaLink');
    assert.equal(pauseLinks.length, realAreas.length, 'pause lists all real areas');
    for (const a of pauseLinks) {
      assert.equal(a.getAttribute('target'), null, 'no target=_blank on area link');
      assert.ok(!a.href.startsWith('http'), 'area link is same-origin relative');
    }
    const styleText = dom.head.querySelector('#modeSwitchStyle')?.textContent ?? '';
    assert.ok(styleText.includes('body.homeScreen #titleOtherGame{display:none!important}'), 'standalone Home Screen hides cross-origin link');
    assert.ok(styleText.includes('@media(display-mode:standalone){#titleOtherGame{display:none!important}}'), 'display-mode standalone hides cross-origin link');
    assert.ok(styleText.includes('#title #titleCard:has(#titleAreas[open]) #titleStart{position:static;box-shadow:none}'), 'expanded title area list unsticks Start button');

    pauseScreen.querySelector('#pauseJustDrive').click();
    assert.equal(navs.at(-1), '/?touch=1&q=low&mode=explore');
    assert.deepEqual(storeWrites.at(-1), ['mmm.mode', 'explore']);
    pauseLinks.find(a => a.dataset.area === 'judique').click();
    assert.equal(navs.at(-1), '/?touch=1&q=low&area=judique&mode=mail', 'from Mail mode, Judique opens in Judique mail mode');
    pauseLinks.find(a => a.dataset.area === 'porthood').click();
    assert.equal(navs.at(-1), '/?touch=1&q=low&mode=explore&area=porthood', 'non-mail area Port Hood opens in Just Drive');

    // Judique explore pause on mail host has Deliver the mail · Judique (stays in Judique).
    const pauseJudique = dom.document.createElement('div');
    pauseJudique.appendChild(dom.document.createElement('section'));
    globalThis.location = { pathname: '/', search: '?area=judique&mode=explore&tour=lights&touch=1' };
    m.mountPauseModeSwitch(pauseJudique, { site: mailSite, areaId: 'judique', mailMode: false, navigate: u => navs.push(u) });
    assert.equal(pauseJudique.querySelector('#pauseMailMode')?.textContent, 'Deliver the mail · Judique');
    pauseJudique.querySelector('#pauseMailMode').click();
    assert.equal(navs.at(-1), '/?area=judique&mode=mail&touch=1');
    assert.deepEqual(storeWrites.at(-1), ['mmm.mode', 'mail']);

    // Non-mail West Bay explore pause on mail host has Deliver the mail · Mabou.
    const pauseWestBay = dom.document.createElement('div');
    pauseWestBay.appendChild(dom.document.createElement('section'));
    globalThis.location = { pathname: '/', search: '?area=westbay&mode=explore&tour=lights&touch=1' };
    m.mountPauseModeSwitch(pauseWestBay, { site: mailSite, areaId: 'westbay', mailMode: false, navigate: u => navs.push(u) });
    assert.equal(pauseWestBay.querySelector('#pauseMailMode')?.textContent, 'Deliver the mail · Mabou');
    pauseWestBay.querySelector('#pauseMailMode').click();
    assert.equal(navs.at(-1), '/?mode=mail&touch=1');

    // Title card on mail host (Mabou with #modeChoice) mounts #titleAreas after #dailyChoice.
    const titleCard = dom.document.createElement('div'); titleCard.id = 'titleCard';
    const modeChoice = dom.document.createElement('div'); modeChoice.id = 'modeChoice';
    const dailyChoice = dom.document.createElement('div'); dailyChoice.id = 'dailyChoice';
    const controls = dom.document.createElement('div'); controls.id = 'titleControls';
    titleCard.append(modeChoice, dailyChoice, controls);
    globalThis.location = { pathname: '/', search: '?touch=1' };
    m.mountTitleModeSwitch(titleCard, { site: mailSite, areaId: 'mabou', mailMode: true, navigate: u => navs.push(u) });
    assert.equal(titleCard.children.indexOf(titleCard.querySelector('#titleAreas')), titleCard.children.indexOf(dailyChoice) + 1);

    // Title card in non-mail area (Port Hood) on mail host mounts #titleBackToMail + #titleAreas returning to Mabou.
    const portHoodCard = dom.document.createElement('div');
    const phControls = dom.document.createElement('div'); phControls.id = 'titleControls';
    portHoodCard.append(phControls);
    globalThis.location = { pathname: '/', search: '?area=porthood&mode=explore&tour=lights' };
    m.mountTitleModeSwitch(portHoodCard, { site: mailSite, areaId: 'porthood', mailMode: false, navigate: u => navs.push(u) });
    assert.ok(portHoodCard.querySelector('#titleBackToMail'), 'non-mail title card has Deliver the mail');
    assert.ok(portHoodCard.querySelector('#titleAreas'), 'non-mail title card has Change area');
    portHoodCard.querySelector('#titleBackToMail').click();
    assert.equal(navs.at(-1), '/?mode=mail');

    // Settings panel on mail host mounts #settingsSwitch before label[for="exag"] using controller-activatable links (no <select>).
    const settings = dom.document.createElement('div'); settings.id = 'settings';
    const header = dom.document.createElement('header'); header.id = 'settingsHeader';
    const exagLabel = dom.document.createElement('label'); exagLabel.htmlFor = 'exag';
    const startOver = dom.document.createElement('button'); startOver.id = 'startOver';
    settings.append(header, exagLabel, startOver);
    globalThis.location = { pathname: '/', search: '' };
    m.mountSettingsModeSwitch(settings, { site: mailSite, areaId: 'mabou', mailMode: true, navigate: u => navs.push(u) });
    assert.equal(settings.children[0].id, 'settingsHeader', 'settingsHeader stays first');
    assert.equal(settings.children[1].id, 'settingsSwitch', 'settingsSwitch precedes exag');
    assert.equal(settings.querySelectorAll('select').length, 0, 'Settings area picker uses controller-friendly links, not <select>');
    // With the weather section mounted first (it sits directly above Hill height), the switch goes above it.
    const settings2 = dom.document.createElement('div');
    const weather2 = dom.document.createElement('details'); weather2.id = 'weatherSet';
    const exag2 = dom.document.createElement('label'); exag2.htmlFor = 'exag';
    settings2.append(weather2, exag2);
    m.mountSettingsModeSwitch(settings2, { site: mailSite, areaId: 'mabou', mailMode: true, navigate: u => navs.push(u) });
    assert.deepEqual(settings2.children.map(c => c.id || c.tagName), ['settingsSwitch', 'weatherSet', 'LABEL'], 'settingsSwitch stands above the weather section, which stays directly above Hill height');
    const settingsWestBay = settings.querySelectorAll('.msAreaLink').find(a => a.dataset.area === 'westbay');
    assert.ok(settingsWestBay, 'Settings area picker includes West Bay');
    settingsWestBay.click();
    assert.equal(navs.at(-1), '/?mode=explore&area=westbay');

    // Report footer on mail host mounts #reportSwitch with Just Drive + Change area.
    const footer = dom.document.createElement('div');
    m.mountReportModeSwitch(footer, { site: mailSite, areaId: 'mabou', mailMode: true, navigate: u => navs.push(u) });
    assert.ok(footer.querySelector('#reportJustDrive') && footer.querySelector('#reportAreasButton'));
    assert.equal(footer.querySelector('#reportAreasList').hidden, true, 'report area list starts hidden');
    footer.querySelector('#reportAreasButton').click();
    assert.equal(footer.querySelector('#reportAreasList').hidden, false, 'report area list toggles open');

    // Places panel on mail host has Other areas + Deliver the mail.
    const placesBody = dom.document.createElement('div'); placesBody.id = 'placesBody';
    const placesList = dom.document.createElement('ul'); placesList.id = 'placesList';
    placesBody.append(placesList); dom.body.append(placesBody);
    m.mountPlacesAreaSwitch({ site: mailSite, areaId: 'mabou', mailMode: false, navigate: u => navs.push(u) });
    assert.equal(placesBody.querySelector('#placesAreas').querySelectorAll('button').length, realAreas.length, '5 other areas + 1 mail button');
    placesBody.querySelector('#placesMailMode').click();
    assert.equal(navs.at(-1), '/?mode=mail');

    // Just Drive brand: zero mail words anywhere, no storage writes, no title/settings/report mounts.
    const justDom = makeDom();
    globalThis.location = { pathname: '/mabou', search: '?site=just' };
    let justStoreTouches = 0;
    globalThis.localStorage = { setItem() { justStoreTouches++; throw new Error('Just Drive storage touch'); } };
    const jp = justDom.document.createElement('div'); jp.appendChild(justDom.document.createElement('section'));
    m.mountPauseModeSwitch(jp, { site: justSite, areaId: 'mabou', mailMode: false, navigate: u => navs.push(u) });
    assert.doesNotMatch(jp.text, FORBIDDEN_JUST, 'Just Drive pause contains no mail words');
    const jt = justDom.document.createElement('div');
    m.mountTitleModeSwitch(jt, { site: justSite, areaId: 'mabou', mailMode: false });
    assert.equal(jt.children.length, 0, 'Just Drive title untouched');
    const js = justDom.document.createElement('div');
    m.mountSettingsModeSwitch(js, { site: justSite, areaId: 'mabou', mailMode: false });
    assert.equal(js.children.length, 0, 'Just Drive settings untouched (uses siteArea)');
    const jr = justDom.document.createElement('div');
    m.mountReportModeSwitch(jr, { site: justSite, areaId: 'mabou', mailMode: false });
    assert.equal(jr.children.length, 0, 'Just Drive has no report switch');
    const jpb = justDom.document.createElement('div'); jpb.id = 'placesBody';
    const jpl = justDom.document.createElement('ul'); jpl.id = 'placesList';
    jpb.append(jpl); justDom.body.append(jpb);
    m.mountPlacesAreaSwitch({ site: justSite, areaId: 'mabou', mailMode: false, navigate: u => navs.push(u) });
    assert.doesNotMatch(jpb.text, FORBIDDEN_JUST, 'Just Drive Places areas contain no mail words');
    assert.equal(jpb.querySelector('#placesMailMode'), null, 'Just Drive Places has no mail button');
    assert.equal(justStoreTouches, 0);

    delete globalThis.location; delete globalThis.localStorage; delete globalThis.document;
  }

  // Wiring check in web/src/main.ts and tour.ts.
  for (const call of ['mountPauseModeSwitch', 'mountSettingsModeSwitch', 'mountReportModeSwitch', 'mountTitleModeSwitch', 'mountPlacesAreaSwitch']) {
    assert.ok(mainSource.includes(call + '('), `main.ts wires ${call}`);
  }
  assert.ok(mainSource.includes("closest?.('details:not([open])')"), 'main.ts Tab trap skips links inside closed details');
  assert.ok(readFileSync('web/src/tour.ts', 'utf8').includes(':not(#pauseScreen)'), 'tour.ts allows Pause overlay to open visibly for exiting tour mode');
}

verify(await load(source));
console.log('PASS mode-switch: same-origin URLs, transient/tour/xmas-gallery cleanup, all 6 areas, standalone CSS, controller-safe Settings, storage isolation and Just Drive wording');

if (process.argv.includes('--mutations')) {
  const mutants = [
    ['cross-origin Just Drive link', "return pathname + (query.size ? `?${query}` : '');", "return 'https://justdrive.fakkeldy.ca/' + (query.size ? `?${query}` : '');"],
    ['target=_blank on area link', "link.className = 'msAreaLink';", "link.className = 'msAreaLink'; link.setAttribute('target', '_blank');"],
    ['Just Drive writes mmm.mode', "if (site.brand === 'just') return;", "if (false) return;"],
    ['mail words leak into Just Drive pause', "sub.textContent = ctx.site.brand === 'mail' ? 'Other areas open in Just Drive' : areaById(ctx.areaId).name;", "sub.textContent = 'Mail delivery is in Mabou';"],
    ['mailModeAddress keeps stale area', "if (target.mail && target.id !== 'mabou') query.set('area', target.id);\n  else query.delete('area');", "if (target.mail && target.id !== 'mabou') query.set('area', target.id);"],
    ['areaSwitchAddress Mabou keeps stale area', "if (area.id === 'mabou') {\n    query.delete('area');", "if (area.id === 'mabou') {"],
    ['areaSwitchAddress keeps daily=1', "'daily', ", ""],
    ['mode switch keeps tour=lights', ", 'tour'", ""],
    ['mode switch keeps house placement', ", 'house'", ""],
    ['mode switch keeps interior preview', ", 'interior'", ""],
    ['mailModeAddress keeps car alias', "  query.delete('car');\n", ""],
    ['mode switch keeps xmas=gallery', "if (query.get('xmas')?.trim().toLowerCase() === 'gallery') query.set('xmas', '1');", ""],
    ['standalone leaves cross-origin link visible', "body.homeScreen #titleOtherGame{display:none!important}", ""],
    ['Just Drive Places adds mail button', "if (ctx.site.brand === 'mail') {\n    const mailBtn", "if (true) {\n    const mailBtn"],
  ];
  for (const [label, from, to] of mutants) {
    assert.ok(source.includes(from), `mutant anchor present: ${label}`);
    const mutant = await load(source.replace(from, to));
    let failed = false;
    try { verify(mutant); } catch { failed = true; }
    assert.ok(failed, `mutant survived: ${label}`);
    console.log(`KILLED ${label}`);
  }
  console.log(`PASS ${mutants.length} mode-switch mutations killed`);
}
