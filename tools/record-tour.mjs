#!/usr/bin/env node
/**
 * Local 1080p 30 fps MP4 recorder for Self-Driving Tour Mode (?tour=lights).
 * Drives a Chromium/Edge browser over CDP (real GPU via tools/record-tour.sh),
 * streams 1920x1080 30 fps WebM chunks (with live game radio audio when present)
 * to a local 127.0.0.1 receiver so browser memory stays flat for long runs,
 * then encodes a standard H.264/AAC MP4 via ffmpeg under data/work/ (git-ignored).
 *
 * Local recording only: no streaming, no uploads, no accounts, no stream keys.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const ROOT = resolve(import.meta.dirname, '..');

function resolveWithExistingAncestor(targetPath) {
  const parts = [];
  let cur = resolve(targetPath);
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    parts.unshift(basename(cur));
    cur = parent;
  }
  const base = existsSync(cur) ? realpathSync(cur) : cur;
  return resolve(base, ...parts);
}

export function assertLocalWorkOutput(outPath, repoRoot = ROOT) {
  const workDir = resolveWithExistingAncestor(resolve(repoRoot, 'data', 'work'));
  const resolvedOut = resolveWithExistingAncestor(outPath);
  const rel = relative(workDir, resolvedOut);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Refusing to write recording outside data/work/: ${resolvedOut}`);
  }
  if (!resolvedOut.toLowerCase().endsWith('.mp4')) {
    throw new Error(`Recording output must end with .mp4: ${resolvedOut}`);
  }
  return resolvedOut;
}

function parseArgs(argv) {
  const opts = {
    url: '',
    out: '',
    seconds: 600,
    width: 1920,
    height: 1080,
    fps: 30,
    port: process.env.CDP_PORT ?? '9600',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') opts.url = argv[++i] ?? '';
    else if (a === '--out') opts.out = argv[++i] ?? '';
    else if (a === '--seconds') opts.seconds = Number(argv[++i]);
    else if (a === '--width') opts.width = Number(argv[++i]);
    else if (a === '--height') opts.height = Number(argv[++i]);
    else if (a === '--fps') opts.fps = Number(argv[++i]);
    else if (a === '--cdp-port') opts.port = argv[++i] ?? opts.port;
    else throw new Error(`Unknown argument: ${a}`);
  }
  assert.ok(opts.url && /^http:\/\/127\.0\.0\.1:\d+\//.test(opts.url), 'URL must target local 127.0.0.1 server');
  assert.ok(Number.isFinite(opts.seconds) && opts.seconds >= 5, 'seconds must be >= 5');
  assert.ok(Number.isFinite(opts.width) && opts.width >= 320, 'invalid width');
  assert.ok(Number.isFinite(opts.height) && opts.height >= 240, 'invalid height');
  assert.ok(Number.isFinite(opts.fps) && opts.fps >= 10 && opts.fps <= 60, 'invalid fps');
  opts.out = assertLocalWorkOutput(opts.out);
  return opts;
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  mkdirSync(dirname(opts.out), { recursive: true });
  const tempWebm = `${opts.out}.part.webm`;
  rmSync(tempWebm, { force: true });

  // Verify ffmpeg is available before spending minutes recording.
  const ffCheck = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  assert.equal(ffCheck.status, 0, 'ffmpeg is required on PATH to encode MP4');

  // Local 127.0.0.1 chunk sink: streams incoming WebM slices straight to disk (constant browser RAM).
  const outStream = createWriteStream(tempWebm);
  let receivedBytes = 0;
  let receivedChunks = 0;
  let pendingWrites = 0;
  let resolveIdle = null;
  const waitSinkIdle = () => new Promise(res => {
    if (pendingWrites === 0) res();
    else resolveIdle = res;
  });

  const sink = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (req.method !== 'POST' || req.url !== '/chunk') { res.writeHead(404); res.end(); return; }
    pendingWrites++;
    const bufs = [];
    req.on('data', b => bufs.push(b));
    req.on('end', () => {
      const data = Buffer.concat(bufs);
      receivedBytes += data.length;
      receivedChunks++;
      const ok = outStream.write(data);
      const done = () => {
        res.writeHead(200);
        res.end('ok');
        pendingWrites--;
        if (pendingWrites === 0 && resolveIdle) { const fn = resolveIdle; resolveIdle = null; fn(); }
      };
      if (ok) done(); else outStream.once('drain', done);
    });
  });

  await new Promise(res => sink.listen(0, '127.0.0.1', res));
  const sinkPort = sink.address().port;
  const sinkUrl = `http://127.0.0.1:${sinkPort}/chunk`;
  console.log(`record-tour: local chunk sink on 127.0.0.1:${sinkPort}, target ${opts.seconds}s at ${opts.width}x${opts.height} ${opts.fps}fps -> ${opts.out}`);

  const tab = await (await cdpFetch(`http://127.0.0.1:${opts.port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl, { deadline: (opts.seconds + 300) * 1000 });
  const errors = [];
  c.on?.('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'exception'));
  c.on?.('Runtime.consoleAPICalled', p => {
    if (p.type === 'error') errors.push((p.args ?? []).map(a => a.value ?? a.description).join(' '));
  });
  const read = async expression => {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.error || r.result?.exceptionDetails) throw Error(JSON.stringify(r.error ?? r.result.exceptionDetails));
    return r.result.result.value;
  };

  try {
    await c.send('Runtime.enable');
    await c.send('Page.enable');
    await c.send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await c.send('Page.navigate', { url: opts.url });

    // Wait for tour to settle and terrain to load before starting capture.
    let ready = false;
    for (let i = 0; i < 360 && !ready; i++) {
      await sleep(500);
      ready = await read("(document.documentElement.dataset.mmmReady === 'true' || (window.mmm?.tour?.stats?.elapsedSeconds ?? 0) >= 1.5) && !!window.mmm?.tour").catch(() => false);
    }
    assert.ok(ready, 'tour page did not settle before recording');

    // Trusted user gesture unlocks Web Audio and <audio> playback cleanly.
    await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 16, y: 16, button: 'left', clickCount: 1 });
    await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 16, y: 16, button: 'left', clickCount: 1 });
    await sleep(2500);

    // Start in-page MediaRecorder streaming ordered chunks every 2 s to our local sink.
    const started = await read(`(async () => {
      const canvas = document.getElementById('c');
      if (!canvas || !canvas.captureStream) throw new Error('canvas.captureStream unavailable');
      const stream = canvas.captureStream(${opts.fps});
      let hasAudio = false;
      try {
        const radioAudio = window.mmm?.radio?.audio;
        if (radioAudio) {
          radioAudio.crossOrigin = 'anonymous';
          radioAudio.play?.().catch(() => {});
          const ctx = new AudioContext();
          await ctx.resume().catch(() => {});
          const dest = ctx.createMediaStreamDestination();
          const src = ctx.createMediaElementSource(radioAudio);
          src.connect(dest);
          src.connect(ctx.destination);
          // Silent keepalive oscillator keeps WebM Opus timestamps and 2 s timeslices steady across track switches.
          const keep = ctx.createOscillator();
          const zero = ctx.createGain();
          zero.gain.value = 0;
          keep.connect(zero).connect(dest);
          keep.start();
          for (const track of dest.stream.getAudioTracks()) { stream.addTrack(track); hasAudio = true; }
          window.__tourAudioCtx = ctx;
        }
      } catch { /* video-only fallback */ }
      const candidates = hasAudio
        ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
        : ['video/webm;codecs=vp8', 'video/webm;codecs=h264', 'video/webm'];
      const mimeType = candidates.find(m => MediaRecorder.isTypeSupported(m)) || '';
      const rec = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 8000000,
        ...(hasAudio ? { audioBitsPerSecond: 192000 } : {}),
      });
      let uploadChain = Promise.resolve();
      let stopped = false;
      rec.ondataavailable = ev => {
        if (!ev.data || !ev.data.size) return;
        const blob = ev.data;
        uploadChain = uploadChain.then(() => fetch(${JSON.stringify(sinkUrl)}, { method: 'POST', body: blob })).catch(() => {});
      };
      rec.onstop = () => { stopped = true; };
      rec.start(2000);
      window.__tourRec = {
        rec,
        mimeType,
        hasAudio,
        async stop() {
          if (rec.state !== 'inactive') {
            rec.stop();
            while (!stopped) await new Promise(r => setTimeout(r, 100));
          }
          await uploadChain;
          for (const t of stream.getTracks()) t.stop();
          await window.__tourAudioCtx?.close().catch(() => {});
          return { mimeType, hasAudio };
        },
      };
      return { mimeType, hasAudio, width: canvas.width, height: canvas.height };
    })()`);
    console.log(`record-tour: MediaRecorder started (${JSON.stringify(started)})`);
    assert.equal(started.width, opts.width, 'canvas width matches target');
    assert.equal(started.height, opts.height, 'canvas height matches target');

    const t0 = Date.now();
    const endAt = t0 + opts.seconds * 1000;
    while (Date.now() < endAt) {
      const left = endAt - Date.now();
      await sleep(Math.min(15000, Math.max(500, left)));
      const st = await read(`(() => {
        const s = mmm.tour.stats, r = mmm.renderer;
        return {
          t: Math.round(s.elapsedSeconds),
          dist: Math.round(s.distanceMetres),
          speed: +(s.speedKmh).toFixed(1),
          shot: s.cameraShot,
          road: s.roadName,
          rec: s.recoveries,
          geo: r.info.memory.geometries,
          tex: r.info.memory.textures,
          heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
          lost: r.getContext().isContextLost(),
        };
      })()`);
      assert.equal(st.lost, false, 'WebGL context lost during recording');
      const wallElapsed = Math.round((Date.now() - t0) / 1000);
      console.log(`record-tour: ${wallElapsed}/${opts.seconds}s dist=${st.dist}m speed=${st.speed}km/h shot=${st.shot} road=${st.road ?? '-'} rec=${st.rec} geo=${st.geo} tex=${st.tex} heap=${st.heap ?? 'n/a'}MB chunks=${receivedChunks} (${(receivedBytes / 1048576).toFixed(1)} MB)`);
    }

    await read('window.__tourRec.stop()');
    await waitSinkIdle();
  } finally {
    await c.send('Page.close').catch(() => {});
    c.close?.();
    await new Promise(res => outStream.end(res));
    await new Promise(res => sink.close(res));
  }

  assert.ok(receivedBytes > 10000, `recorded WebM too small (${receivedBytes} bytes)`);
  console.log(`record-tour: captured ${(receivedBytes / 1048576).toFixed(1)} MB WebM (${receivedChunks} chunks); encoding MP4 with ffmpeg...`);

  // Transcode to crisp, universally playable 1080p 30 fps H.264 yuv420p (+ AAC audio if present).
  const ffArgs = [
    '-y',
    '-fflags', '+genpts',
    '-i', tempWebm,
    '-vf', `scale=${opts.width}:${opts.height}:flags=lanczos,fps=${opts.fps}`,
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-movflags', '+faststart',
    opts.out,
  ];
  const enc = spawnSync('ffmpeg', ffArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (enc.status !== 0) {
    throw new Error(`ffmpeg failed (exit ${enc.status}): ${enc.stderr.slice(-1000)}`);
  }
  rmSync(tempWebm, { force: true });

  // Verify output MP4 dimensions, fps and duration with ffprobe if present.
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,r_frame_rate,codec_name:format=duration,size',
    '-of', 'json',
    opts.out,
  ], { encoding: 'utf8' });
  let meta = null;
  if (probe.status === 0) {
    meta = JSON.parse(probe.stdout);
    const stream = meta.streams?.[0];
    assert.equal(stream?.width, opts.width, 'MP4 width verified');
    assert.equal(stream?.height, opts.height, 'MP4 height verified');
  }
  const sizeMB = (statSync(opts.out).size / 1048576).toFixed(1);
  console.log(`PASS record-tour: ${opts.out} (${sizeMB} MB, ${meta ? `${meta.streams?.[0]?.width}x${meta.streams?.[0]?.height} ${meta.streams?.[0]?.r_frame_rate} ${Number(meta.format?.duration ?? 0).toFixed(1)}s` : 'encoded'})`);
  if (errors.length) console.warn(`record-tour: ${errors.length} non-fatal page errors observed: ${errors.slice(0, 3).join('; ')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch(err => { console.error(err); process.exit(1); });
}
