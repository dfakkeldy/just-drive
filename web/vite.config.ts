import { execFileSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import { eraShaderBuild } from './era-shader-build';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { mutationSources } from '../tools/mutation-source.mjs';
import { showcasePageHtml } from '../tools/showcase-page.mjs';

// Keep the organizer on the game's own origin during local play. Use the same
// builder as the public site so links, credits and the share allowlist agree.
function devListenPage(): Plugin {
  return {
    name: 'mmm-dev-listen', apply: 'serve',
    configureServer(server) {
      const out = resolve(server.config.cacheDir, 'radio');
      const tool = (name: string) => resolve(server.config.root, '../tools', name);
      server.middlewares.use('/listen', (req, res, next) => {
        const path = req.url?.split('?')[0];
        if (req.originalUrl?.split('?')[0] === '/listen') {
          res.writeHead(308, { Location: '/listen/' }); res.end(); return;
        }
        const file = path === '/' ? '/index.html' : path;
        if (!file || !/^\/(index\.html|playlist-editor\.js|icon-(180|192|512)\.png)$/.test(file)) return next();
        const target = out + '/listen' + file;
        if (file === '/index.html' || !existsSync(target)) {
          const icons = resolve(out, 'offline/icons');
          if (!existsSync(icons)) execFileSync('python3', [tool('pwa-icons.py'), icons]);
          execFileSync(process.execPath, [tool('listen-page.mjs'), out]);
        }
        res.setHeader('Content-Type', file.endsWith('.html') ? 'text/html' : file.endsWith('.js') ? 'text/javascript' : 'image/png');
        res.end(readFileSync(target));
      });
    },
  };
}

// Serve /showcase/ during `vite serve`, matching tools/showcase-page.mjs on the built site.
function devShowcasePage(): Plugin {
  const dir = fileURLToPath(new URL('../assets/christmas/showcase', import.meta.url));
  return {
    name: 'mmm-dev-showcase-page', apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/showcase', (req, res, next) => {
        const orig = (req as { originalUrl?: string }).originalUrl ?? req.url ?? '/';
        const [origPath, origQuery] = orig.split('?');
        if (origPath === '/showcase') {
          res.statusCode = 308;
          res.setHeader('Location', '/showcase/' + (origQuery ? `?${origQuery}` : ''));
          res.end();
          return;
        }
        const clean = (req.url ?? '/').split('?')[0];
        if (clean === '' || clean === '/' || clean === '/index.html') {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(showcasePageHtml());
          return;
        }
        if (clean === '/manifest.json') {
          const f = resolve(dir, 'manifest.json');
          if (!existsSync(f)) return next();
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(readFileSync(f));
          return;
        }
        const dm = /^\/displays\/([a-z]+-\d+\.json)$/.exec(clean);
        if (dm) {
          const f = resolve(dir, dm[1]);
          if (!existsSync(f)) return next();
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(readFileSync(f));
          return;
        }
        const m = /^\/img\/([a-z0-9-]+\.(?:jpg|jpeg|png|webp))$/i.exec(clean);
        if (m) {
          const f = resolve(dir, 'img', m[1]);
          if (!existsSync(f)) return next();
          const ext = m[1].split('.').pop()?.toLowerCase();
          res.setHeader('Content-Type', ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
          res.end(readFileSync(f));
          return;
        }
        next();
      });
    },
  };
}

// Serve static about/camera pictures during `vite serve`, matching tools/about-pages.mjs on the built site.
function devAboutImages(): Plugin {
  const dir = fileURLToPath(new URL('../assets/about', import.meta.url));
  return {
    name: 'mmm-dev-about-images', apply: 'serve',
    configureServer(server) {
      const serveJpg = (req: { url?: string }, res: { setHeader(k: string, v: string): void; end(b: Buffer): void }, next: () => void) => {
        const name = (req.url ?? '').split('?')[0].replace(/^\/+/, '');
        if (!/^[a-z0-9-]+\.jpg$/.test(name)) return next();
        const file = resolve(dir, name);
        if (!existsSync(file)) return next();
        res.setHeader('Content-Type', 'image/jpeg');
        res.end(readFileSync(file));
      };
      server.middlewares.use('/about/img', serveJpg);
      server.middlewares.use('/offline/cameras', serveJpg);
    },
  };
}

// Created only for `vite serve` with an explicit mutation document. No build hook.
function servedMutation(file: string): Plugin {
  const root = fileURLToPath(new URL('..', import.meta.url));
  let hash = '', sources = new Map<string, string>();
  const load = () => {
    const bytes = readFileSync(file, 'utf8');
    const next = createHash('sha256').update(bytes).digest('hex');
    if (next === hash) return false;
    const validated = mutationSources(root, JSON.parse(bytes));
    sources = validated; hash = next;
    return true;
  };
  load(); // Reject invalid paths and anchors before the dev server starts.
  let refresh = () => { load(); };
  return {
    name: 'mmm-served-mutation', apply: 'serve', enforce: 'pre',
    configureServer(server) {
      refresh = () => {
        if (load()) {
          server.moduleGraph.invalidateAll();
          server.ws.send({ type: 'full-reload' });
        }
      };
      server.watcher.add(file);
      const changed = (path: string) => {
        if (resolve(path) !== file) return;
        try { refresh(); } catch (error) { server.config.logger.error(String(error)); }
      };
      server.watcher.on('change', changed);
      server.httpServer?.once('close', () => server.watcher.off('change', changed));
      // The runner waits for this receipt instead of racing a fixed watcher delay.
      server.middlewares.use('/__mmm_mutation', (_req, res) => {
        try { refresh(); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ hash })); }
        catch (error) { res.statusCode = 500; res.end(String(error)); }
      });
    },
    transform(_code, id) {
      refresh(); // Reject invalid updates and invalidate stale modules even before the watcher fires.
      const source = sources.get(id.split('?')[0]);
      return source === undefined ? null : { code: source, map: null };
    },
  };
}

export default defineConfig(({ command }) => {
  if (command === 'build' && process.env.MMM_MUTATION !== undefined) throw Error('MMM_MUTATION is dev-only: unset it before vite build');
  return ({
  plugins: [eraShaderBuild(), devAboutImages(), devShowcasePage(), devListenPage(), ...(command === 'serve' && process.env.MMM_MUTATION
    ? [servedMutation(resolve(process.env.MMM_MUTATION))] : [])],
  base: './',
  define: { __PUBLIC_APP__: 'false' },
  // Worktrees share node_modules; dependency optimisation must not replace another server's cache.
  cacheDir: '.vite',
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: { input: { main: 'index.html', car: 'car.html', ghosts: 'mp-ghosts.html', truck: 'truck.html', sxs: 'sxs.html' } } },
  // The terrain tiles are a symlink into data/baked; the dev server may follow it.
  server: { fs: { strict: false } },
});
});
