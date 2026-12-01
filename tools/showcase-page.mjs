// Christmas Lights Showcase comparison page: /showcase/ on both hosts.
// Usage: node tools/showcase-page.mjs <site folder>.
// Writes showcase/index.html, showcase/manifest.json, showcase/displays/*.json and copies assets/christmas/showcase/img/* into showcase/img/.
// Shows all 27 houses at winter night from the same camera, blind first (model/effort/stats hidden), then reveals
// model, effort, wall time, triangles, bulbs, draw calls, first-try pass/retry status, plus a 9x3 model x effort matrix.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHOWCASE_DIR = resolve(ROOT, 'assets/christmas/showcase');
const MANIFEST_PATH = resolve(SHOWCASE_DIR, 'manifest.json');
const IMG_DIR = resolve(SHOWCASE_DIR, 'img');

const ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%230b1620'/%3E%3Cpath d='M32 10l5.5 14.5L52 30l-14.5 5.5L32 50l-5.5-14.5L12 30l14.5-5.5z' fill='%23ffd27f'/%3E%3C/svg%3E";
const SAFE_IMAGE_RE = /^img\/[a-z0-9-]+\.(?:jpg|jpeg|png|webp)$/i;

/** Build a brand-aware URL for an area, matching web/src/site.ts: Just Drive puts the area in the path (/porthood?...), Mail puts it in ?area=... */
export function showcaseAreaUrl(area, query, hostname = '', search = '') {
  const safeArea = /^(mabou|porthood|judique|pointtupper|westbay|cansocauseway)$/.test(area) ? area : 'mabou';
  const host = hostname.toLowerCase();
  const params = new URLSearchParams(search);
  const siteJust = host === 'localhost' && params.get('site') === 'just';
  const isJust = host.split('.')[0] === 'justdrive' || siteJust;
  const suffix = siteJust ? `${query}&site=just` : query;
  return isJust ? `/${safeArea}?${suffix}` : `/?area=${encodeURIComponent(safeArea)}&${suffix}`;
}

export function safeShowcaseImagePath(image) {
  if (typeof image !== 'string') return '';
  const clean = image.replace(/^\.\//, '');
  return SAFE_IMAGE_RE.test(clean) ? `/showcase/${clean}` : '';
}

const CSS = `
:root{color-scheme:dark;--bg:#08111a;--panel:#101e2b;--panel2:#152636;--line:#23384b;--ink:#eef3f8;--dim:#b5c2ce;--quiet:#8193a3;--gold:#ffd27f;--accent:#edb486;--ok:#62d99a;--warn:#f5b95b;--bad:#f2777a;--mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,monospace}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;background:var(--bg)}
body{margin:0;min-height:100vh;background:radial-gradient(110% 60% at 50% 0,#14283b 0,var(--bg) 58%) no-repeat var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--gold);text-underline-offset:3px}
button,select{font:inherit;color:inherit}
:focus-visible{outline:2px solid #fff;outline-offset:2px;border-radius:6px}
.wrap{max-width:1380px;margin:0 auto;padding:24px 18px 64px}
.kicker{margin:0;color:var(--gold);font:700 12px/1.3 var(--mono);letter-spacing:.14em;text-transform:uppercase}
h1{margin:6px 0 8px;font:600 clamp(28px,4.5vw,44px)/1.08 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.lead{margin:0 0 18px;max-width:760px;color:var(--dim);font-size:16px}
.tours{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 20px}
.tour-btn{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink);text-decoration:none;font-weight:600}
.tour-btn:hover{border-color:var(--gold);color:var(--gold)}
.bar{position:sticky;top:0;z-index:10;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 14px;margin:0 0 18px;border:1px solid var(--line);border-radius:12px;background:rgba(12,24,36,.94);backdrop-filter:blur(8px)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;padding:0 14px;border:1px solid var(--line);border-radius:8px;background:var(--panel2);color:var(--ink);font-weight:600;cursor:pointer}
.btn.primary{background:var(--gold);border-color:var(--gold);color:#0b1620}
.btn[aria-pressed=true]{background:var(--gold);border-color:var(--gold);color:#0b1620}
.btn:disabled{opacity:.45;cursor:not-allowed}
select{min-height:38px;padding:0 10px;border:1px solid var(--line);border-radius:8px;background:var(--panel2);color:var(--ink)}
.spacer{flex:1 1 auto}
.pill{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:99px;font:700 11px/1.4 var(--mono);letter-spacing:.04em;text-transform:uppercase;border:1px solid var(--line);background:var(--panel2);color:var(--dim)}
.pill.low{color:#8bc8ff;border-color:#2a4f6e}
.pill.medium{color:#ffd27f;border-color:#68532a}
.pill.high{color:#ff9478;border-color:#6e3a2d}
.pill.pass{color:var(--ok);border-color:#23573c}
.pill.retry{color:var(--warn);border-color:#685020}
.pill.fail{color:var(--bad);border-color:#6d2a2d}
.pill.pending{color:var(--quiet)}
.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:0 0 18px}
.stat{padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
.stat b{display:block;font:700 20px/1.2 var(--mono);color:var(--gold)}
.stat span{font-size:12px;color:var(--dim)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:14px}
.card{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden}
.card.starred{border-color:var(--gold)}
.thumb{position:relative;aspect-ratio:16/10;background:#060c13;overflow:hidden;cursor:pointer}
.thumb img{display:block;width:100%;height:100%;object-fit:cover}
.thumb .placeholder{display:grid;place-items:center;width:100%;height:100%;padding:16px;text-align:center;color:var(--quiet);font:600 13px/1.4 var(--mono);white-space:pre-line}
.thumb .badge{position:absolute;top:8px;left:8px;padding:3px 8px;border-radius:6px;background:rgba(8,17,26,.82);border:1px solid rgba(255,255,255,.12);font:700 12px/1.2 var(--mono);color:var(--ink)}
.thumb .star{position:absolute;top:8px;right:8px;min-width:34px;min-height:34px;border-radius:99px;border:1px solid rgba(255,255,255,.2);background:rgba(8,17,26,.82);color:var(--dim);font-size:16px;cursor:pointer}
.thumb .star[aria-pressed=true]{color:var(--gold);border-color:var(--gold)}
.body{display:flex;flex-direction:column;gap:8px;padding:12px 14px;flex:1}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.title{margin:0;font-size:15px;font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sub{font-size:13px;color:var(--dim)}
.meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:8px;border-radius:8px;background:var(--panel2);font:500 12px/1.3 var(--mono)}
.meta div b{display:block;font-size:13px;color:var(--ink)}
.meta div span{font-size:11px;color:var(--quiet)}
.actions{display:flex;gap:8px;margin-top:auto;padding-top:4px;align-items:center;justify-content:space-between}
.actions a{font-size:13px;font-weight:600;text-decoration:none}
.actions button{font-size:12px;padding:4px 10px;min-height:30px}
.matrix{display:grid;gap:14px}
.mrow{border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:12px}
.mrow h2{margin:0 0 10px;font-size:17px;display:flex;align-items:center;gap:10px}
.mcols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
@media(max-width:860px){.mcols{grid-template-columns:1fr}}
dialog{padding:0;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:var(--ink);max-width:min(1120px,95vw);width:100%}
dialog::backdrop{background:rgba(4,9,14,.84)}
.lb-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line)}
.lb-img{display:block;width:100%;max-height:74vh;object-fit:contain;background:#04080e}
.lb-foot{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:10px 14px;font-size:13px;color:var(--dim)}
footer{margin-top:42px;padding-top:16px;border-top:1px solid var(--line);font-size:13px;color:var(--quiet);display:flex;flex-wrap:wrap;gap:8px 18px}
[hidden]{display:none!important}
`;

export function readShowcaseManifest() {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
}

export function showcasePageHtml(manifest = readShowcaseManifest()) {
  const safeJson = JSON.stringify(manifest).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Christmas Lights Showcase: 27 Houses (9 Models × 3 Efforts)</title>
<meta name="robots" content="noindex, nofollow">
<meta name="description" content="Blind-first comparison of 27 Cape Breton Christmas light displays: 9 AI models × 3 effort levels on the exact same prompt.">
<meta name="theme-color" content="#08111a">
<link rel="icon" href="${ICON}">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
  <header>
    <p class="kicker">Mabou Mail Madness · Just Drive · Winter Night Comparison</p>
    <h1>Christmas Lights Showcase</h1>
    <p class="lead">27 detached houses across Mabou, Port Hood and Judique — 9 models × 3 effort levels, all given the exact same prompt and a 15,000-triangle, 2,500-bulb showcase budget. Browse blind first, star your favorites, then reveal the models and numbers.</p>
    <div class="tours">
      <a class="tour-btn" data-tour-area="mabou" href="/?area=mabou&amp;tour=showcase&amp;playerDate=2026-12-20&amp;playerTime=20:30">Showcase Tour: Mabou (10) →</a>
      <a class="tour-btn" data-tour-area="porthood" href="/?area=porthood&amp;tour=showcase&amp;playerDate=2026-12-20&amp;playerTime=20:30">Showcase Tour: Port Hood (10) →</a>
      <a class="tour-btn" data-tour-area="judique" href="/?area=judique&amp;tour=showcase&amp;playerDate=2026-12-20&amp;playerTime=20:30">Showcase Tour: Judique (7) →</a>
    </div>
  </header>

  <div class="bar" role="toolbar" aria-label="Comparison controls">
    <button id="revealAll" class="btn primary" type="button" aria-pressed="false">Reveal models &amp; stats</button>
    <button id="viewGrid" class="btn" type="button" aria-pressed="true">Grid</button>
    <button id="viewMatrix" class="btn" type="button" aria-pressed="false" disabled title="Reveal models first to view the 9 × 3 matrix">9 × 3 Matrix</button>
    <select id="filterArea" aria-label="Filter by area">
      <option value="all">All areas (27)</option>
      <option value="mabou">Mabou (10)</option>
      <option value="porthood">Port Hood (10)</option>
      <option value="judique">Judique (7)</option>
    </select>
    <select id="filterModel" aria-label="Filter by model" hidden>
      <option value="all">All models</option>
    </select>
    <select id="filterEffort" aria-label="Filter by effort" hidden>
      <option value="all">All efforts</option>
      <option value="low">Low effort</option>
      <option value="medium">Medium effort</option>
      <option value="high">High effort</option>
    </select>
    <select id="sortBy" aria-label="Sort order">
      <option value="blind">Sort: Blind order (#1–#27)</option>
      <option value="stars">Sort: Favorites first</option>
      <option value="model" disabled>Sort: Model</option>
      <option value="triangles" disabled>Sort: Triangles (high → low)</option>
      <option value="bulbs" disabled>Sort: Bulbs (high → low)</option>
      <option value="time" disabled>Sort: Wall time (fast → slow)</option>
    </select>
    <span class="spacer"></span>
    <span id="modePill" class="pill">Blind mode</span>
  </div>

  <section id="summary" class="summary" aria-label="Run summary" hidden></section>
  <main id="stage" class="grid" aria-live="polite"></main>

  <footer>
    <span>Mabou Mail Madness · Just Drive</span>
    <a id="playLink" href="/">Play</a>
    <a href="/about">About</a>
    <a href="/listen/">Just Listen</a>
  </footer>
</div>

<dialog id="lightbox" aria-label="House gallery preview">
  <div class="lb-head">
    <strong id="lbTitle"></strong>
    <button id="lbClose" class="btn" type="button">Close</button>
  </div>
  <img id="lbImg" class="lb-img" alt="">
  <div class="lb-foot">
    <span id="lbMeta"></span>
    <a id="lbDrive" href="#">Drive up to this house →</a>
  </div>
</dialog>

<script id="showcase-data" type="application/json">${safeJson}</script>
<script>
(() => {
  const AREA_NAME = { mabou: 'Mabou', porthood: 'Port Hood', judique: 'Judique' };
  const EFFORT_RANK = { low: 0, medium: 1, high: 2 };
  const SAFE_IMAGE = /^img\\/[a-z0-9-]+\\.(?:jpg|jpeg|png|webp)$/i;
  const SAFE_AREA = /^(mabou|porthood|judique|pointtupper|westbay|cansocauseway)$/;
  const STAR_KEY = 'mmm.showcaseStars';
  const data = JSON.parse(document.getElementById('showcase-data').textContent || '{}');
  const entries = Array.isArray(data.entries) ? data.entries : [];

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const host = location.hostname.toLowerCase();
  const urlParams = new URLSearchParams(location.search);
  const siteJust = host === 'localhost' && urlParams.get('site') === 'just';
  const isJustHost = host.split('.')[0] === 'justdrive' || siteJust;
  const areaUrl = (area, query) => {
    const a = SAFE_AREA.test(area) ? area : 'mabou';
    const q = siteJust ? query + '&site=just' : query;
    return isJustHost ? '/' + a + '?' + q : '/?area=' + encodeURIComponent(a) + '&' + q;
  };
  const safeImgSrc = image => {
    if (typeof image !== 'string') return '';
    const clean = image.replace(/^\\.\\//, '');
    return SAFE_IMAGE.test(clean) ? '/showcase/' + clean : '';
  };

  // Update brand-aware tour & play links
  for (const a of document.querySelectorAll('[data-tour-area]')) {
    a.href = areaUrl(a.dataset.tourArea || 'mabou', 'tour=showcase&playerDate=2026-12-20&playerTime=20:30');
  }
  const $playLink = document.getElementById('playLink');
  if ($playLink && isJustHost) $playLink.href = siteJust ? '/mabou?site=just' : '/mabou';

  let revealedAll = false;
  let viewMode = 'grid';
  const revealedCards = new Set();
  const stars = new Set((() => {
    try { return JSON.parse(localStorage.getItem(STAR_KEY) || '[]'); } catch { return []; }
  })());

  const saveStars = () => {
    try { localStorage.setItem(STAR_KEY, JSON.stringify([...stars])); } catch {}
  };

  const fmtNum = n => typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-CA') : '—';
  const fmtTime = sec => {
    if (typeof sec !== 'number' || !Number.isFinite(sec)) return '—';
    const s = Math.round(sec);
    return s >= 60 ? Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's' : s + 's';
  };
  const galleryUrl = e => areaUrl(e.area, 'xmas=gallery&house=' + encodeURIComponent(String(e.buildingId)) + '&view=chase&playerDate=2026-12-20&playerTime=20:30');
  const isShown = e => revealedAll || revealedCards.has(e.slug);

  const $revealAll = document.getElementById('revealAll');
  const $viewGrid = document.getElementById('viewGrid');
  const $viewMatrix = document.getElementById('viewMatrix');
  const $filterArea = document.getElementById('filterArea');
  const $filterModel = document.getElementById('filterModel');
  const $filterEffort = document.getElementById('filterEffort');
  const $sortBy = document.getElementById('sortBy');
  const $modePill = document.getElementById('modePill');
  const $summary = document.getElementById('summary');
  const $stage = document.getElementById('stage');
  const $lb = document.getElementById('lightbox');
  const $lbTitle = document.getElementById('lbTitle');
  const $lbImg = document.getElementById('lbImg');
  const $lbMeta = document.getElementById('lbMeta');
  const $lbDrive = document.getElementById('lbDrive');

  const modelNames = [...new Set(entries.map(e => String(e.modelLabel || '')))];
  for (const m of modelNames) {
    const opt = document.createElement('option');
    opt.value = m; opt.textContent = m;
    $filterModel.appendChild(opt);
  }

  function makeStatusPill(e) {
    if (e.status === 'passed') {
      return e.firstTryPass !== false
        ? el('span', 'pill pass', '1st try')
        : el('span', 'pill retry', 'Retry (' + (e.retries || 1) + ')');
    }
    if (e.status === 'failed') return el('span', 'pill fail', 'Failed');
    return el('span', 'pill pending', 'Pending');
  }

  function renderSummary() {
    if (!revealedAll) { $summary.hidden = true; return; }
    $summary.hidden = false;
    $summary.replaceChildren();
    const passed = entries.filter(e => e.status === 'passed');
    const firstTry = passed.filter(e => e.firstTryPass !== false).length;
    const failed = entries.filter(e => e.status === 'failed').length;
    const avgTris = passed.length ? Math.round(passed.reduce((s, e) => s + (e.triangles || 0), 0) / passed.length) : null;
    const avgBulbs = passed.length ? Math.round(passed.reduce((s, e) => s + (e.bulbs || 0), 0) / passed.length) : null;
    const timed = entries.filter(e => typeof e.wallTimeSec === 'number');
    const avgTime = timed.length ? timed.reduce((s, e) => s + e.wallTimeSec, 0) / timed.length : null;
    const items = [
      ['Passed', passed.length + ' / ' + entries.length],
      ['First-try pass', passed.length ? firstTry + ' / ' + passed.length : '—'],
      ['Failed', String(failed)],
      ['Avg triangles', avgTris !== null ? fmtNum(avgTris) : '—'],
      ['Avg bulbs', avgBulbs !== null ? fmtNum(avgBulbs) : '—'],
      ['Avg wall time', avgTime !== null ? fmtTime(avgTime) : '—'],
    ];
    for (const [label, val] of items) {
      const box = el('div', 'stat');
      box.append(el('b', '', val), el('span', '', label));
      $summary.appendChild(box);
    }
  }

  function buildCard(e) {
    const shown = isShown(e);
    const starred = stars.has(e.slug);
    const card = el('article', 'card' + (starred ? ' starred' : ''));
    card.dataset.slug = String(e.slug || '');
    const areaText = AREA_NAME[e.area] || String(e.area || '');
    const roadText = String(e.road || '');
    const imgSrc = safeImgSrc(e.image);

    const thumb = el('div', 'thumb');
    if (imgSrc) {
      const img = el('img');
      img.src = imgSrc;
      img.alt = 'Winter night gallery view of blind entry #' + e.blindIndex;
      img.loading = 'lazy';
      thumb.appendChild(img);
    } else {
      thumb.appendChild(el('div', 'placeholder', 'Entry #' + e.blindIndex + '\\n' + areaText + ' · ' + roadText + '\\n(' + (e.status || 'pending') + ')'));
    }
    thumb.appendChild(el('span', 'badge', '#' + e.blindIndex));
    const starBtn = el('button', 'star', starred ? '★' : '☆');
    starBtn.type = 'button';
    starBtn.setAttribute('aria-label', 'Favorite entry #' + e.blindIndex);
    starBtn.setAttribute('aria-pressed', String(starred));
    starBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      if (stars.has(e.slug)) stars.delete(e.slug); else stars.add(e.slug);
      saveStars();
      render();
    });
    thumb.appendChild(starBtn);
    thumb.addEventListener('click', () => {
      if (!imgSrc) return;
      $lbTitle.textContent = shown ? (String(e.modelLabel || '') + ' (' + String(e.effort || '') + ') · #' + e.blindIndex) : ('Blind Entry #' + e.blindIndex);
      $lbImg.src = imgSrc;
      $lbImg.alt = 'House #' + e.blindIndex + ' winter night view';
      $lbMeta.textContent = shown
        ? (fmtNum(e.triangles) + ' tris · ' + fmtNum(e.bulbs) + ' bulbs · ' + (e.drawCalls ?? '—') + ' draws · ' + fmtTime(e.wallTimeSec))
        : (areaText + ' · ' + roadText + ' (labels hidden in blind mode)');
      $lbDrive.href = galleryUrl(e);
      $lb.showModal();
    });

    const body = el('div', 'body');
    const row = el('div', 'row');
    const title = el('h3', 'title');
    if (shown) {
      const effClass = e.effort === 'low' || e.effort === 'medium' || e.effort === 'high' ? e.effort : '';
      title.append(
        document.createTextNode(String(e.modelLabel || '')),
        el('span', 'pill ' + effClass, String(e.effort || '')),
        makeStatusPill(e),
      );
    } else {
      title.textContent = 'House #' + e.blindIndex;
    }
    row.appendChild(title);
    body.appendChild(row);

    const subText = shown
      ? (e.title ? String(e.title) + ' · ' : '') + areaText + ' · ' + roadText + ' (#' + e.buildingId + ')'
      : areaText + ' · ' + roadText;
    body.appendChild(el('div', 'sub', subText));

    if (shown) {
      const meta = el('div', 'meta');
      const cells = [
        [fmtNum(e.triangles), 'Triangles'],
        [fmtNum(e.bulbs), 'Bulbs'],
        [String(e.drawCalls ?? '—'), 'Draw calls'],
        [fmtTime(e.wallTimeSec), 'Wall time'],
        [String(e.props ?? '—'), 'Props'],
        [e.firstTryPass === true ? 'Yes' : e.firstTryPass === false ? 'No (' + (e.retries ?? 1) + ')' : '—', '1st try'],
      ];
      for (const [val, lbl] of cells) {
        const cell = el('div');
        cell.append(el('b', '', val), el('span', '', lbl));
        meta.appendChild(cell);
      }
      body.appendChild(meta);
    }

    const actions = el('div', 'actions');
    const driveLink = el('a', '', 'Drive up →');
    driveLink.href = galleryUrl(e);
    actions.appendChild(driveLink);
    if (!revealedAll) {
      const revBtn = el('button', 'btn revealOne', shown ? 'Hide' : 'Reveal');
      revBtn.type = 'button';
      revBtn.addEventListener('click', () => {
        if (revealedCards.has(e.slug)) revealedCards.delete(e.slug); else revealedCards.add(e.slug);
        render();
      });
      actions.appendChild(revBtn);
    }
    body.appendChild(actions);
    card.append(thumb, body);
    return card;
  }

  function filteredEntries() {
    const area = $filterArea.value;
    const model = revealedAll ? $filterModel.value : 'all';
    const effort = revealedAll ? $filterEffort.value : 'all';
    const list = entries.filter(e =>
      (area === 'all' || e.area === area)
      && (model === 'all' || e.modelLabel === model)
      && (effort === 'all' || e.effort === effort)
    );
    const sort = $sortBy.value;
    list.sort((a, b) => {
      if (sort === 'stars') return (stars.has(b.slug) ? 1 : 0) - (stars.has(a.slug) ? 1 : 0) || a.blindIndex - b.blindIndex;
      if (sort === 'model' && revealedAll) return String(a.modelLabel || '').localeCompare(String(b.modelLabel || '')) || (EFFORT_RANK[a.effort] ?? 9) - (EFFORT_RANK[b.effort] ?? 9);
      if (sort === 'triangles' && revealedAll) return (b.triangles || -1) - (a.triangles || -1);
      if (sort === 'bulbs' && revealedAll) return (b.bulbs || -1) - (a.bulbs || -1);
      if (sort === 'time' && revealedAll) return (a.wallTimeSec ?? 1e9) - (b.wallTimeSec ?? 1e9);
      return a.blindIndex - b.blindIndex;
    });
    return list;
  }

  function render() {
    $revealAll.setAttribute('aria-pressed', String(revealedAll));
    $revealAll.textContent = revealedAll ? 'Hide labels (blind)' : 'Reveal models & stats';
    $modePill.textContent = revealedAll ? 'Revealed' : 'Blind mode';
    $filterModel.hidden = !revealedAll;
    $filterEffort.hidden = !revealedAll;
    $viewMatrix.disabled = !revealedAll;
    for (const opt of $sortBy.options) {
      if (opt.value !== 'blind' && opt.value !== 'stars') opt.disabled = !revealedAll;
    }
    if (!revealedAll && viewMode === 'matrix') viewMode = 'grid';
    if (!revealedAll && $sortBy.value !== 'blind' && $sortBy.value !== 'stars') $sortBy.value = 'blind';
    $viewGrid.setAttribute('aria-pressed', String(viewMode === 'grid'));
    $viewMatrix.setAttribute('aria-pressed', String(viewMode === 'matrix'));
    renderSummary();

    const list = filteredEntries();
    $stage.replaceChildren();
    if (viewMode === 'matrix' && revealedAll) {
      $stage.className = 'matrix';
      const models = [...new Set(list.map(e => String(e.modelLabel || '')))];
      for (const m of models) {
        const row = el('section', 'mrow');
        row.appendChild(el('h2', '', m));
        const cols = el('div', 'mcols');
        for (const eff of ['low', 'medium', 'high']) {
          const item = list.find(e => e.modelLabel === m && e.effort === eff);
          if (item) cols.appendChild(buildCard(item));
          else {
            const empty = el('div', 'card');
            const eb = el('div', 'body');
            eb.appendChild(el('span', 'sub', 'No ' + eff + ' entry in current filter'));
            empty.appendChild(eb);
            cols.appendChild(empty);
          }
        }
        row.appendChild(cols);
        $stage.appendChild(row);
      }
    } else {
      $stage.className = 'grid';
      for (const e of list) $stage.appendChild(buildCard(e));
    }
  }

  $revealAll.addEventListener('click', () => {
    revealedAll = !revealedAll;
    if (!revealedAll) revealedCards.clear();
    render();
  });
  $viewGrid.addEventListener('click', () => { viewMode = 'grid'; render(); });
  $viewMatrix.addEventListener('click', () => { if (revealedAll) { viewMode = 'matrix'; render(); } });
  $filterArea.addEventListener('change', render);
  $filterModel.addEventListener('change', render);
  $filterEffort.addEventListener('change', render);
  $sortBy.addEventListener('change', render);
  document.getElementById('lbClose').addEventListener('click', () => $lb.close());
  $lb.addEventListener('click', ev => { if (ev.target === $lb) $lb.close(); });

  render();
})();
</script>
</body>
</html>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const site = resolve(process.argv[2] ?? '');
  if (!process.argv[2]) { console.error('usage: node tools/showcase-page.mjs <site folder>'); process.exit(2); }
  const outDir = resolve(site, 'showcase');
  mkdirSync(outDir, { recursive: true });
  const manifest = readShowcaseManifest();
  writeFileSync(resolve(outDir, 'index.html'), showcasePageHtml(manifest));
  copyFileSync(MANIFEST_PATH, resolve(outDir, 'manifest.json'));
  let copiedDisplays = 0;
  if (existsSync(SHOWCASE_DIR)) {
    const outDisplays = resolve(outDir, 'displays');
    for (const f of readdirSync(SHOWCASE_DIR)) {
      if (!/^[a-z]+-\d+\.json$/.test(f)) continue;
      mkdirSync(outDisplays, { recursive: true });
      copyFileSync(resolve(SHOWCASE_DIR, f), resolve(outDisplays, f));
      copiedDisplays++;
    }
  }
  let copiedImgs = 0;
  if (existsSync(IMG_DIR)) {
    const outImg = resolve(outDir, 'img');
    mkdirSync(outImg, { recursive: true });
    for (const f of readdirSync(IMG_DIR)) {
      if (!/\.(jpg|jpeg|png|webp)$/i.test(f)) continue;
      copyFileSync(resolve(IMG_DIR, f), resolve(outImg, f));
      copiedImgs++;
    }
  }
  console.log(`showcase: ${manifest.entries?.length ?? 0} houses, ${copiedDisplays} displays, ${copiedImgs} images`);
}
