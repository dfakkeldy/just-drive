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
import { createWriteStream, existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs';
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

function assertNoSymlinkBelow(baseDir, targetPath) {
  const rel = relative(baseDir, targetPath);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Refusing to write recording outside data/work/: ${targetPath}`);
  }
  let cur = baseDir;
  for (const part of rel.split(/[\\/]+/)) {
    cur = resolve(cur, part);
    try {
      if (lstatSync(cur).isSymbolicLink()) {
        throw new Error(`Refusing symlink inside data/work/: ${cur}`);
      }
    } catch (err) {
      if (err?.code === 'ENOENT') break;
      throw err;
    }
  }
}

export function assertLocalWorkOutput(outPath, repoRoot = ROOT) {
  const workDir = resolveWithExistingAncestor(resolve(repoRoot, 'data', 'work'));
  const rawAbs = resolve(outPath);
  // Check raw path first in case the leaf or a parent under data/work is a dangling symlink.
  const rawDataWork = resolve(repoRoot, 'data', 'work');
  const rawRel = relative(rawDataWork, rawAbs);
  if (rawRel && !rawRel.startsWith('..') && !isAbsolute(rawRel)) {
    assertNoSymlinkBelow(rawDataWork, rawAbs);
  }
  const resolvedOut = resolveWithExistingAncestor(rawAbs);
  assertNoSymlinkBelow(workDir, resolvedOut);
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

export function createChunkSink(outStream) {
  let receivedBytes = 0;
  let receivedChunks = 0;
  let pendingWrites = 0;
  let writeFailed = false;
  let resolveIdle = null;
  const sinkErrors = [];
  const drainWaiters = new Set();

  const failAllWaiters = () => {
    for (const fn of drainWaiters) fn();
    drainWaiters.clear();
  };
  const onDiskErr = err => {
    writeFailed = true;
    sinkErrors.push(`disk: ${err?.message ?? String(err)}`);
    failAllWaiters();
  };
  outStream.on('error', onDiskErr);
  outStream.on('close', () => {
    if (drainWaiters.size) {
      writeFailed = true;
      sinkErrors.push('disk: stream closed while backpressured');
      failAllWaiters();
    }
  });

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
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      pendingWrites--;
      if (pendingWrites === 0 && resolveIdle) { const fn = resolveIdle; resolveIdle = null; fn(); }
    };
    const reply = (code, msg) => {
      if (settled) return;
      if (!res.headersSent) res.writeHead(code);
      if (!res.writableEnded) res.end(msg);
      settle();
    };
    const bufs = [];
    req.on('data', b => bufs.push(b));
    req.on('aborted', () => { sinkErrors.push('chunk request aborted'); settle(); });
    req.on('error', err => { sinkErrors.push(`req: ${err.message}`); settle(); });
    req.on('end', () => {
      if (settled) return;
      if (writeFailed || outStream.destroyed || outStream.writableEnded) {
        reply(500, 'disk error');
        return;
      }
      const data = Buffer.concat(bufs);
      receivedBytes += data.length;
      receivedChunks++;
      let ok = false;
      try {
        ok = outStream.write(data, err => {
          if (err) {
            onDiskErr(err);
            reply(500, 'disk error');
          }
        });
      } catch (err) {
        onDiskErr(err);
        reply(500, 'disk error');
        return;
      }
      if (ok) {
        reply(200, 'ok');
        return;
      }
      const onDrain = () => {
        drainWaiters.delete(onFail);
        outStream.removeListener('drain', onDrain);
        reply(writeFailed ? 500 : 200, writeFailed ? 'disk error' : 'ok');
      };
      const onFail = () => {
        outStream.removeListener('drain', onDrain);
        reply(500, 'disk error');
      };
      drainWaiters.add(onFail);
      outStream.once('drain', onDrain);
    });
  });

  return {
    sink,
    sinkErrors,
    waitSinkIdle,
    stats: () => ({ receivedBytes, receivedChunks, pendingWrites, writeFailed }),
  };
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  const expectRadio = new URL(opts.url).searchParams.get('radio') !== '0';
  // Verify ffmpeg is available before creating directories or spending minutes recording.
  const ffCheck = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  assert.equal(ffCheck.status, 0, 'ffmpeg is required on PATH to encode MP4');

  mkdirSync(dirname(opts.out), { recursive: true });
  const stageDir = mkdtempSync(resolve(dirname(opts.out), '.record-tour-'));
  const tempWebm = resolve(stageDir, 'capture.webm');
  const tempMp4 = resolve(stageDir, 'encoded.mp4');

  // Local 127.0.0.1 chunk sink: streams incoming WebM slices straight to disk (constant browser RAM).
  const outStream = createWriteStream(tempWebm);
  const { sink, sinkErrors, waitSinkIdle, stats: sinkStats } = createChunkSink(outStream);

  try {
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

  let stopInfo = null;
  try {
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
    if (expectRadio) {
      let hasRadioEl = false;
      for (let i = 0; i < 20 && !hasRadioEl; i++) {
        await sleep(500);
        hasRadioEl = await read('!!window.mmm?.radio?.audio').catch(() => false);
      }
      assert.ok(hasRadioEl, 'radio audio element did not initialize before recording');
    } else {
      await sleep(1000);
    }

    // Start in-page MediaRecorder streaming ordered chunks every 2 s to our local sink.
    const started = await read(`(async () => {
      const canvas = document.getElementById('c');
      if (!canvas || !canvas.captureStream) throw new Error('canvas.captureStream unavailable');
      const stream = canvas.captureStream(${opts.fps});
      let hasAudio = false;
      const expectRadio = ${JSON.stringify(expectRadio)};
      if (expectRadio) {
        const radioAudio = window.mmm?.radio?.audio;
        if (!radioAudio) throw new Error('radio audio element missing');
        radioAudio.crossOrigin = 'anonymous';
        radioAudio.play?.().catch(() => {});
        const ctx = new AudioContext();
        await ctx.resume();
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
      let sentChunks = 0;
      let queuedChunks = 0;
      let radioTicks = 0;
      const uploadErrors = [];
      let stopped = false;
      const radioEl = window.mmm?.radio?.audio;
      const onTimeUpdate = () => { if (radioEl && !radioEl.paused && radioEl.currentTime > 0) radioTicks++; };
      radioEl?.addEventListener('timeupdate', onTimeUpdate);
      rec.ondataavailable = ev => {
        if (!ev.data || !ev.data.size) return;
        const blob = ev.data;
        if (queuedChunks >= 8) {
          uploadErrors.push('chunk upload backlog exceeded 8 slices');
          if (rec.state !== 'inactive') rec.stop();
          return;
        }
        sentChunks++;
        queuedChunks++;
        uploadChain = uploadChain.then(async () => {
          const resp = await fetch(${JSON.stringify(sinkUrl)}, { method: 'POST', body: blob });
          if (!resp.ok) throw new Error('chunk HTTP ' + resp.status);
        }).catch(err => {
          uploadErrors.push(err?.message ?? String(err));
        }).finally(() => {
          queuedChunks--;
        });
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
          radioEl?.removeEventListener('timeupdate', onTimeUpdate);
          for (const t of stream.getTracks()) t.stop();
          await window.__tourAudioCtx?.close().catch(() => {});
          return { mimeType, hasAudio, sentChunks, uploadErrors, radioTicks };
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
      assert.deepEqual(sinkErrors, [], `chunk sink failed: ${sinkErrors.join('; ')}`);
      const wallElapsed = Math.round((Date.now() - t0) / 1000);
      const ss = sinkStats();
      console.log(`record-tour: ${wallElapsed}/${opts.seconds}s dist=${st.dist}m speed=${st.speed}km/h shot=${st.shot} road=${st.road ?? '-'} rec=${st.rec} geo=${st.geo} tex=${st.tex} heap=${st.heap ?? 'n/a'}MB chunks=${ss.receivedChunks} (${(ss.receivedBytes / 1048576).toFixed(1)} MB)`);
    }

    stopInfo = await read('window.__tourRec.stop()');
    await waitSinkIdle();
  } finally {
    await c.send('Page.close').catch(() => {});
    c.close?.();
    await new Promise(res => outStream.end(res));
    await new Promise(res => sink.close(res));
  }

  const finalSink = sinkStats();
  assert.deepEqual(sinkErrors, [], `chunk sink errors: ${sinkErrors.join('; ')}`);
  assert.deepEqual(stopInfo?.uploadErrors ?? [], [], `chunk upload errors: ${(stopInfo?.uploadErrors ?? []).join('; ')}`);
  assert.ok(finalSink.receivedChunks > 0 && finalSink.receivedChunks === stopInfo?.sentChunks, `chunk count mismatch: sent=${stopInfo?.sentChunks} received=${finalSink.receivedChunks}`);
  assert.ok(finalSink.receivedBytes > 10000, `recorded WebM too small (${finalSink.receivedBytes} bytes)`);
  console.log(`record-tour: captured ${(finalSink.receivedBytes / 1048576).toFixed(1)} MB WebM (${finalSink.receivedChunks} chunks, radioTicks=${stopInfo?.radioTicks ?? 0}); encoding MP4 with ffmpeg...`);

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
    tempMp4,
  ];
  const enc = spawnSync('ffmpeg', ffArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (enc.status !== 0) {
    throw new Error(`ffmpeg failed (exit ${enc.status}): ${enc.stderr.slice(-1000)}`);
  }

  // Verify staged tempMp4 BEFORE moving it onto opts.out so failed verification never overwrites an existing file.
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=codec_type,width,height,r_frame_rate,codec_name,duration:format=duration,size',
    '-of', 'json',
    tempMp4,
  ], { encoding: 'utf8' });
  assert.equal(probe.status, 0, `ffprobe failed: ${probe.stderr}`);
  const meta = JSON.parse(probe.stdout);
  const vStream = meta.streams?.find(s => s.codec_type === 'video');
  const aStream = meta.streams?.find(s => s.codec_type === 'audio');
  assert.equal(vStream?.width, opts.width, 'MP4 width verified');
  assert.equal(vStream?.height, opts.height, 'MP4 height verified');
  assert.ok(Number(vStream?.duration ?? meta.format?.duration ?? 0) >= opts.seconds * 0.85, `MP4 video duration too short: ${vStream?.duration}`);
  if (expectRadio) {
    assert.equal(stopInfo?.hasAudio, true, 'radio audio capture was required but missing');
    assert.ok(aStream, 'MP4 audio stream missing despite radio capture');
    assert.ok(Number(aStream.duration ?? 0) >= opts.seconds * 0.85, `MP4 audio duration too short: ${aStream.duration}`);
    assert.ok((stopInfo?.radioTicks ?? 0) > 0, 'radio audio element did not advance during recording');
  }

  // Re-validate final path (no symlink race) before moving the verified MP4 into place.
  assertLocalWorkOutput(opts.out);
  renameSync(tempMp4, opts.out);
  const sizeMB = (statSync(opts.out).size / 1048576).toFixed(1);
  console.log(`PASS record-tour: ${opts.out} (${sizeMB} MB, ${vStream.width}x${vStream.height} ${vStream.r_frame_rate} ${Number(meta.format?.duration ?? 0).toFixed(1)}s${aStream ? `, audio ${Number(aStream.duration ?? 0).toFixed(1)}s` : ''})`);
  if (errors.length) console.warn(`record-tour: ${errors.length} non-fatal page errors observed: ${errors.slice(0, 3).join('; ')}`);
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch(err => { console.error(err); process.exit(1); });
}
