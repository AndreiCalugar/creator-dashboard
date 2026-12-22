import { defineConfig, type Connect, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
// CREATOR_DATA_DIR lets you keep your data somewhere else (a synced folder, a test folder).
const dataDir = process.env.CREATOR_DATA_DIR ? path.resolve(process.env.CREATOR_DATA_DIR) : path.join(root, 'data');
const exampleDir = path.join(root, 'data.example');

const COLLECTIONS = ['accounts', 'snapshots', 'posts', 'pillars', 'ideas', 'requests'];
const MAX_BODY = 5 * 1024 * 1024;

function send(res: Parameters<Connect.NextHandleFunction>[1], status: number, body: string, mode?: string) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (mode) res.setHeader('X-Data-Mode', mode);
  res.end(body);
}

/**
 * The whole "backend": reads and writes the JSON files in data/.
 * While data/ does not exist the app serves data.example/ read-only.
 */
const handler: Connect.NextHandleFunction = (req, res) => {
  const name = (req.url ?? '').split('?')[0].replace(/^\/+|\/+$/g, '');
  if (!COLLECTIONS.includes(name)) return send(res, 404, '{"error":"unknown collection"}');

  const local = fs.existsSync(dataDir);
  const mode = local ? 'local' : 'example';

  if (req.method === 'GET') {
    const file = path.join(local ? dataDir : exampleDir, `${name}.json`);
    return send(res, 200, fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '[]', mode);
  }

  if (req.method === 'PUT') {
    // Only this dashboard, opened from this machine, may write.
    const origin = req.headers.origin;
    if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) {
      return send(res, 403, '{"error":"forbidden origin"}');
    }
    if (!local) return send(res, 409, '{"error":"example data is read-only; run setup first"}', mode);

    let body = '';
    let tooBig = false;
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) tooBig = true;
    });
    req.on('end', () => {
      if (tooBig) return send(res, 413, '{"error":"too large"}');
      try {
        const parsed = JSON.parse(body);
        if (!Array.isArray(parsed)) throw new Error('not an array');
        const file = path.join(dataDir, `${name}.json`);
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(parsed, null, 2) + '\n');
        fs.renameSync(`${file}.tmp`, file);
        send(res, 200, '{"ok":true}', mode);
      } catch {
        send(res, 400, '{"error":"body must be a JSON array"}');
      }
    });
    return;
  }

  send(res, 405, '{"error":"method not allowed"}');
};

/** Serves images saved in data/<folder>/ (or data.example/<folder>/): profile pictures and post thumbnails. */
const images = (folder: string): Connect.NextHandleFunction => (req, res) => {
  const name = decodeURIComponent((req.url ?? '').split('?')[0].replace(/^\/+/, ''));
  const type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[
    name.split('.').pop() ?? ''
  ];
  if (req.method !== 'GET' || !type || !/^[\w-]+\.\w+$/.test(name)) return send(res, 404, '{"error":"not found"}');
  const file = path.join(fs.existsSync(dataDir) ? dataDir : exampleDir, folder, name);
  if (!fs.existsSync(file)) return send(res, 404, '{"error":"not found"}');
  res.statusCode = 200;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-cache');
  res.end(fs.readFileSync(file));
};

/** Tell open dashboards to reload a collection when Claude (or anyone) edits its file. */
function watchData(server: ViteDevServer) {
  server.watcher.add(dataDir);
  const notify = (all: boolean) => (file: string) => {
    if (!file.startsWith(dataDir) || !file.endsWith('.json')) return;
    server.ws.send({ type: 'custom', event: 'data:changed', data: { name: all ? '*' : path.basename(file, '.json') } });
  };
  server.watcher.on('change', notify(false));
  server.watcher.on('add', notify(true));
  server.watcher.on('unlink', notify(true));
}

function localData(): Plugin {
  return {
    name: 'local-data',
    configureServer(server) {
      server.middlewares.use('/api/data', handler);
      server.middlewares.use('/api/avatars', images('avatars'));
      server.middlewares.use('/api/thumbs', images('thumbs'));
      watchData(server);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/data', handler);
      server.middlewares.use('/api/avatars', images('avatars'));
      server.middlewares.use('/api/thumbs', images('thumbs'));
    },
  };
}

export default defineConfig({
  plugins: [react(), localData()],
  server: { host: 'localhost' },
});
