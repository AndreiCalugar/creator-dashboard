import { defineConfig, type Connect, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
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
        if (name === 'requests') autoRun();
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

/**
 * Auto-run: when the user switches it on, a request queued by a dashboard button starts Claude Code
 * in the background in this folder, so nothing has to be pasted. It is off by default.
 *
 * A background run cannot ask the user anything and has none of the chat's connectors (vidIQ,
 * Chrome), so only the requests below are started this way. The rest wait for the pasted line.
 * Keep this list in step with AUTO_OK in src/queue.tsx.
 */
const AUTO_OK =
  /^(Suggest hooks for|Draft the script for|Tighten the script of|Edit the piece for|Refine the edit of|Process my creator dashboard inbox|Find formats in my best posts)/;
/** What a background run may do without asking. Anything else is refused, never prompted for. */
const AUTO_TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Skill', 'Bash(ffmpeg *)', 'Bash(ffprobe *)', 'Bash(ls *)', 'Bash(mkdir *)'];
/**
 * Sync and watchlist checks need vidIQ. They run by themselves only when the user has listed vidIQ
 * tools in data/settings.json under "autoRunAllow", by their full names.
 */
const AUTO_VIDIQ = /^(Sync my creator dashboard|Check my creator dashboard watchlist)/;
const autoAllow = () => {
  const extra = readJson<{ autoRunAllow?: unknown }>(settingsFile(), {}).autoRunAllow;
  return Array.isArray(extra) ? extra.filter((tool): tool is string => typeof tool === 'string' && /^[\w.:*() -]+$/.test(tool)) : [];
};
const autoOk = (prompt: string) => AUTO_OK.test(prompt) || (AUTO_VIDIQ.test(prompt) && autoAllow().some((tool) => /vidiq/i.test(tool)));
const AUTO_PROMPT =
  'Run my creator dashboard queue. This run was started by the dashboard with nobody watching: follow the "Unattended runs" section of the run-queue skill.';
const AUTO_TIMEOUT = 30 * 60 * 1000;

interface QueuedRequest {
  id: string;
  prompt: string;
  status: string;
  needsChat?: boolean;
  result?: string;
}

const auto: { child: ChildProcess | null; lastError: string; notify: () => void } = {
  child: null,
  lastError: '',
  notify: () => {},
};

const settingsFile = () => path.join(dataDir, 'settings.json');
function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}
const autoEnabled = () => readJson<{ autoRun?: boolean }>(settingsFile(), {}).autoRun === true;

function findClaude(): string | null {
  if (process.env.CREATOR_CLAUDE_BIN) return process.env.CREATOR_CLAUDE_BIN;
  const dirs = [
    ...(process.env.PATH ?? '').split(path.delimiter),
    path.join(os.homedir(), '.local', 'bin'),
    path.join(os.homedir(), '.claude', 'local'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  for (const dir of dirs) {
    const file = path.join(dir, 'claude');
    if (dir && fs.existsSync(file)) return file;
  }
  return null;
}

const requestsFile = () => path.join(dataDir, 'requests.json');
const waiting = () =>
  readJson<QueuedRequest[]>(requestsFile(), []).filter(
    (request) => request.status === 'pending' && !request.needsChat && autoOk(request.prompt),
  );

function autoRun() {
  if (auto.child || !fs.existsSync(dataDir) || !autoEnabled()) return;
  const batch = waiting();
  if (batch.length === 0) return;
  const bin = findClaude();
  if (!bin) {
    auto.lastError = 'Claude Code is not installed on this computer.';
    return auto.notify();
  }

  // The dashboard may itself have been started from inside a Claude session. Its session variables
  // would confuse a new run, so the run gets a clean environment.
  const env: NodeJS.ProcessEnv = { CREATOR_DATA_DIR: dataDir };
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^(CLAUDE|ANTHROPIC_|AI_AGENT$|__CF)/.test(key) || key === 'CLAUDE_CODE_OAUTH_TOKEN') env[key] = value;
  }
  env.PATH = [path.dirname(bin), env.PATH].filter(Boolean).join(path.delimiter);

  let output = '';
  const child = spawn(bin, ['-p', AUTO_PROMPT, '--permission-mode', 'acceptEdits', '--allowedTools', ...AUTO_TOOLS, ...autoAllow()], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  auto.child = child;
  auto.lastError = '';
  auto.notify();
  const keep = (chunk: Buffer) => {
    output = (output + chunk.toString()).slice(-6000);
  };
  child.stdout?.on('data', keep);
  child.stderr?.on('data', keep);
  const timer = setTimeout(() => child.kill(), AUTO_TIMEOUT);

  const finish = (problem?: string) => {
    if (auto.child !== child) return;
    clearTimeout(timer);
    auto.child = null;
    fs.appendFileSync(path.join(dataDir, 'autorun.log'), `\n--- ${new Date().toISOString()} ---\n${output}\n`);
    // Whatever this run was started for and did not finish goes back to the user.
    const ids = new Set(batch.map((request) => request.id));
    const all = readJson<QueuedRequest[]>(requestsFile(), []);
    const left = all.filter((request) => ids.has(request.id) && request.status === 'pending' && !request.needsChat);
    if (left.length > 0) {
      const signedOut = /auth login|Failed to authenticate|not logged in/i.test(output);
      const reason = signedOut
        ? 'Claude Code is signed out on this computer. Run "claude auth login" in a terminal, then try again.'
        : (problem ?? 'Auto-run could not finish this one. Paste the line into Claude.');
      auto.lastError = signedOut || problem ? reason : '';
      for (const request of left) {
        request.needsChat = true;
        request.result = reason;
      }
      fs.writeFileSync(requestsFile(), JSON.stringify(all, null, 2) + '\n');
    }
    auto.notify();
    autoRun(); // anything queued while it was working
  };
  child.on('error', (error) => finish(`Claude could not be started: ${error.message}`));
  child.on('close', () => finish());
}

const autoStatus = () =>
  JSON.stringify({
    available: findClaude() !== null,
    enabled: autoEnabled(),
    running: auto.child !== null,
    lastError: auto.lastError,
    vidiq: autoAllow().some((tool) => /vidiq/i.test(tool)),
  });

const autorun: Connect.NextHandleFunction = (req, res) => {
  if (!fs.existsSync(dataDir)) return send(res, 409, '{"error":"run setup first"}');
  if (req.method === 'GET') return send(res, 200, autoStatus());
  if (req.method !== 'PUT') return send(res, 405, '{"error":"method not allowed"}');
  if (!localOrigin(req.headers.origin)) return send(res, 403, '{"error":"forbidden origin"}');
  let body = '';
  req.on('data', (chunk) => {
    if (body.length < 1000) body += chunk;
  });
  req.on('end', () => {
    let wanted: { enabled?: unknown; retry?: unknown };
    try {
      wanted = JSON.parse(body);
    } catch {
      return send(res, 400, '{"error":"bad body"}');
    }
    if (typeof wanted.enabled === 'boolean') {
      const settings = readJson<Record<string, unknown>>(settingsFile(), {});
      fs.writeFileSync(settingsFile(), JSON.stringify({ ...settings, autoRun: wanted.enabled }, null, 2) + '\n');
    }
    if (wanted.retry === true) {
      // Hand the requests auto-run gave up on back to it.
      const all = readJson<QueuedRequest[]>(requestsFile(), []);
      for (const request of all) {
        if (request.status === 'pending' && request.needsChat && autoOk(request.prompt)) {
          delete request.needsChat;
          delete request.result;
        }
      }
      fs.writeFileSync(requestsFile(), JSON.stringify(all, null, 2) + '\n');
    }
    auto.lastError = '';
    autoRun();
    send(res, 200, autoStatus());
  });
};

/** Tell open dashboards to reload a collection when Claude (or anyone) edits its file. */
function watchData(server: ViteDevServer) {
  server.watcher.add(dataDir);
  const notify = (all: boolean) => (file: string) => {
    if (!file.startsWith(dataDir) || !file.endsWith('.json') || path.basename(file) === 'settings.json') return;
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
      server.middlewares.use('/api/autorun', autorun);
      auto.notify = () => server.ws.send({ type: 'custom', event: 'autorun:changed', data: {} });
      server.httpServer?.on('close', () => auto.child?.kill());
      watchData(server);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/data', handler);
      server.middlewares.use('/api/avatars', images('avatars'));
      server.middlewares.use('/api/thumbs', images('thumbs'));
      server.middlewares.use('/api/files', files);
      server.middlewares.use('/api/autorun', autorun);
    },
  };
}

export default defineConfig({
  plugins: [react(), localData()],
  server: { host: 'localhost' },
});
