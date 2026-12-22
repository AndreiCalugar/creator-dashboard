import { defineConfig, type Connect, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
// CREATOR_DATA_DIR lets you keep your data somewhere else (a synced folder, a test folder).
const dataDir = process.env.CREATOR_DATA_DIR ? path.resolve(process.env.CREATOR_DATA_DIR) : path.join(root, 'data');
const exampleDir = path.join(root, 'data.example');

const COLLECTIONS = ['accounts', 'snapshots', 'posts', 'pillars', 'ideas', 'requests', 'creators', 'inspirations', 'formats'];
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
    if (!localOrigin(origin)) {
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

/**
 * Files of one piece of content, in data/projects/<idea id>/<kind>/: the voiceover and footage the
 * user drops in Focus, and the cuts Claude renders into exports/.
 */
const FILE_KINDS = ['voiceover', 'footage', 'exports'];
const MEDIA_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  aac: 'audio/aac',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};
const localOrigin = (origin?: string) =>
  !origin || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);

const files: Connect.NextHandleFunction = (req, res) => {
  let parts: string[];
  try {
    parts = (req.url ?? '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return send(res, 400, '{"error":"bad path"}');
  }
  const [id, kind, name] = parts;
  if (!fs.existsSync(dataDir)) return send(res, 409, '{"error":"run setup first"}');
  if (!id || !/^[\w-]+$/.test(id) || parts.length > 3) return send(res, 404, '{"error":"not found"}');
  const projectDir = path.join(dataDir, 'projects', id);

  if (!kind) {
    if (req.method !== 'GET') return send(res, 405, '{"error":"method not allowed"}');
    const list = FILE_KINDS.flatMap((folder) => {
      const dir = path.join(projectDir, folder);
      if (!fs.existsSync(dir)) return [];
      return fs
        .readdirSync(dir)
        .filter((file) => !file.startsWith('.') && !file.endsWith('.part'))
        .map((file) => {
          const stat = fs.statSync(path.join(dir, file));
          return { kind: folder, name: file, size: stat.size, modified: stat.mtime.toISOString() };
        })
        .filter((file) => file.size > 0);
    });
    return send(res, 200, JSON.stringify({ folder: projectDir, files: list }));
  }

  // One plain file name: no folders, no hidden files.
  if (!FILE_KINDS.includes(kind) || !name || /[\\/]/.test(name) || name.startsWith('.') || name.endsWith('.part')) {
    return send(res, 404, '{"error":"not found"}');
  }
  const file = path.join(projectDir, kind, name);

  if (req.method === 'GET') {
    if (!fs.existsSync(file)) return send(res, 404, '{"error":"not found"}');
    const size = fs.statSync(file).size;
    res.setHeader('Content-Type', MEDIA_TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-cache');
    // Video players ask for byte ranges so they can seek.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end || start >= size) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${size}`);
        return res.end();
      }
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', end - start + 1);
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.statusCode = 200;
    res.setHeader('Content-Length', size);
    return fs.createReadStream(file).pipe(res);
  }

  if (!localOrigin(req.headers.origin)) return send(res, 403, '{"error":"forbidden origin"}');

  if (req.method === 'PUT') {
    // Cuts are written by Claude on disk, not uploaded.
    if (kind === 'exports') return send(res, 403, '{"error":"exports are read-only"}');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Footage can be several GB, so it is streamed to disk, never held in memory.
    const out = fs.createWriteStream(`${file}.part`);
    req.pipe(out);
    out.on('finish', () => {
      fs.renameSync(`${file}.part`, file);
      send(res, 200, '{"ok":true}');
    });
    const fail = () => {
      out.destroy();
      fs.rmSync(`${file}.part`, { force: true });
      if (!res.writableEnded) send(res, 500, '{"error":"upload failed"}');
    };
    out.on('error', fail);
    req.on('aborted', fail);
    return;
  }

  if (req.method === 'DELETE') {
    fs.rmSync(file, { force: true });
    return send(res, 200, '{"ok":true}');
  }

  send(res, 405, '{"error":"method not allowed"}');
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

  // A new cut from Claude, or a dropped file, refreshes the Focus screen of that piece.
  const projects = path.join(dataDir, 'projects') + path.sep;
  const notifyFiles = (file: string) => {
    if (!file.startsWith(projects) || file.endsWith('.part')) return;
    server.ws.send({ type: 'custom', event: 'files:changed', data: { id: file.slice(projects.length).split(path.sep)[0] } });
  };
  server.watcher.on('add', notifyFiles);
  server.watcher.on('change', notifyFiles);
  server.watcher.on('unlink', notifyFiles);
}

function localData(): Plugin {
  return {
    name: 'local-data',
    configureServer(server) {
      server.middlewares.use('/api/data', handler);
      server.middlewares.use('/api/avatars', images('avatars'));
      server.middlewares.use('/api/thumbs', images('thumbs'));
      server.middlewares.use('/api/files', files);
      watchData(server);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/data', handler);
      server.middlewares.use('/api/avatars', images('avatars'));
      server.middlewares.use('/api/thumbs', images('thumbs'));
      server.middlewares.use('/api/files', files);
    },
  };
}

export default defineConfig({
  plugins: [react(), localData()],
  server: { host: 'localhost' },
});
