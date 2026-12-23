import { defineConfig, type Connect, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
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

/** Set once the dev server is up: tells open pages that a piece's files changed. */
let filesChanged: (id: string) => void = () => {};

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
      filesChanged(id);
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
  /^(Suggest hooks for|Draft the script for|Tighten the script of|Rework the script of|Clean the voiceover of|Scan the footage of|Reply to my message about|Edit the piece for|Refine the edit of|Process my creator dashboard inbox|Find formats in my best posts)/;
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

const auto: { child: ChildProcess | null; checking: boolean; lastError: string; notify: () => void } = {
  child: null,
  checking: false,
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
  // On Windows the program is claude.exe. A claude.cmd from npm cannot be started safely with
  // arguments, so only the .exe counts there.
  const name = process.platform === 'win32' ? 'claude.exe' : 'claude';
  for (const dir of dirs) {
    const file = path.join(dir, name);
    if (dir && fs.existsSync(file)) return file;
  }
  return null;
}

const requestsFile = () => path.join(dataDir, 'requests.json');
const waiting = () =>
  readJson<QueuedRequest[]>(requestsFile(), []).filter(
    (request) => request.status === 'pending' && !request.needsChat && autoOk(request.prompt),
  );

// The dashboard may itself have been started from inside a Claude session. Its session variables
// would confuse a new run, so the run gets a clean environment.
function cleanEnv(bin: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { CREATOR_DATA_DIR: dataDir };
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^(CLAUDE|ANTHROPIC_|AI_AGENT$|__CF)/.test(key) || key === 'CLAUDE_CODE_OAUTH_TOKEN') env[key] = value;
  }
  env.PATH = [path.dirname(bin), env.PATH].filter(Boolean).join(path.delimiter);
  return env;
}

/** Hands requests back to the user with the reason, when a run could not take them. */
function handBack(ids: Set<string>, reason: string) {
  const all = readJson<QueuedRequest[]>(requestsFile(), []);
  const left = all.filter((request) => ids.has(request.id) && request.status === 'pending' && !request.needsChat);
  for (const request of left) {
    request.needsChat = true;
    request.result = reason;
  }
  if (left.length > 0) fs.writeFileSync(requestsFile(), JSON.stringify(all, null, 2) + '\n');
  return left.length;
}

const NOT_SUBSCRIPTION =
  'Auto-run did not start: Claude Code is not signed in with a Claude subscription, so the run would be billed per use. Run "claude auth login" in a terminal, then try again.';

/**
 * Background runs should use the plan the user already pays for. Signed in any other way (an API
 * key, a Console account) every run is billed per use, so auto-run refuses unless the user has set
 * "autoRunPayPerUse": true in data/settings.json.
 */
function onSubscription(bin: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  if (readJson<{ autoRunPayPerUse?: boolean }>(settingsFile(), {}).autoRunPayPerUse === true) return Promise.resolve(true);
  return new Promise((resolve) => {
    execFile(bin, ['auth', 'status'], { env, cwd: root, timeout: 20_000 }, (_error, stdout) => {
      try {
        const status = JSON.parse(stdout) as { loggedIn?: boolean; authMethod?: string };
        resolve(status.loggedIn === true && status.authMethod === 'claude.ai');
      } catch {
        resolve(false);
      }
    });
  });
}

interface RunRecord {
  at: string;
  requests: string[];
  ok: boolean;
  seconds: number;
  turns?: number;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  /** What the run would have cost at list prices. On a subscription this is not charged. */
  listPriceUsd?: number;
}
const runsFile = () => path.join(dataDir, 'runs.json');

function autoRun() {
  if (auto.child || auto.checking || !fs.existsSync(dataDir) || !autoEnabled()) return;
  const batch = waiting();
  if (batch.length === 0) return;
  const bin = findClaude();
  if (!bin) {
    auto.lastError = 'Claude Code is not installed on this computer.';
    return auto.notify();
  }
  const env = cleanEnv(bin);
  auto.checking = true;
  void onSubscription(bin, env).then((ok) => {
    auto.checking = false;
    if (!ok) {
      handBack(new Set(batch.map((request) => request.id)), NOT_SUBSCRIPTION);
      auto.lastError = NOT_SUBSCRIPTION;
      return auto.notify();
    }
    startRun(bin, env, batch);
  });
}

function startRun(bin: string, env: NodeJS.ProcessEnv, batch: QueuedRequest[]) {
  if (auto.child) return;
  const started = Date.now();
  let output = '';
  // With CREATOR_DATA_DIR the data is not in ./data, so the run is told where it is and let in.
  const elsewhere = path.resolve(dataDir) !== path.join(root, 'data');
  const prompt = elsewhere
    ? `${AUTO_PROMPT} The data folder for this dashboard is ${dataDir}: wherever a skill says data/, read and write there, never ./data.`
    : AUTO_PROMPT;
  const args = ['-p', prompt, '--output-format', 'json', '--permission-mode', 'acceptEdits'];
  if (elsewhere) args.push('--add-dir', dataDir);
  args.push('--allowedTools', ...AUTO_TOOLS, ...autoAllow());
  const child = spawn(bin, args, {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  auto.child = child;
  auto.lastError = '';
  auto.notify();
  // stdout is one JSON object with the result and what the run used; stderr is plain text.
  let errors = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    if (output.length < 2_000_000) output += chunk.toString();
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    errors = (errors + chunk.toString()).slice(-4000);
  });
  const timer = setTimeout(() => child.kill(), AUTO_TIMEOUT);

  const finish = (problem?: string) => {
    if (auto.child !== child) return;
    clearTimeout(timer);
    auto.child = null;

    interface Report {
      result?: string;
      is_error?: boolean;
      num_turns?: number;
      total_cost_usd?: number;
      usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
      modelUsage?: Record<string, unknown>;
    }
    let report: Report = {};
    try {
      report = JSON.parse(output) as Report;
    } catch {
      // Not JSON: the run died before it could report. The text is kept in the log below.
    }
    const text = report.result ?? output.slice(-4000);
    fs.appendFileSync(path.join(dataDir, 'autorun.log'), `\n--- ${new Date().toISOString()} ---\n${text}\n${errors}`);

    const ids = new Set(batch.map((request) => request.id));
    const signedOut = /auth login|Failed to authenticate|not logged in/i.test(text + errors) && !report.usage;
    const reason = signedOut
      ? 'Claude Code is signed out on this computer. Run "claude auth login" in a terminal, then try again.'
      : (problem ?? 'Auto-run could not finish this one. Paste the line into Claude.');
    // Whatever this run was started for and did not finish goes back to the user.
    const left = handBack(ids, reason);
    auto.lastError = left > 0 && (signedOut || problem) ? reason : '';

    const usage = report.usage;
    const record: RunRecord = {
      at: new Date(started).toISOString(),
      requests: batch.map((request) => request.prompt),
      ok:
        left === 0 &&
        report.is_error !== true &&
        !readJson<QueuedRequest[]>(requestsFile(), []).some((request) => ids.has(request.id) && request.status === 'failed'),
      seconds: Math.round((Date.now() - started) / 1000),
      turns: report.num_turns,
      model: Object.keys(report.modelUsage ?? {})[0],
      inputTokens: usage && (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
      outputTokens: usage?.output_tokens,
      listPriceUsd: report.total_cost_usd,
    };
    fs.writeFileSync(runsFile(), JSON.stringify([...readJson<RunRecord[]>(runsFile(), []), record].slice(-200), null, 2) + '\n');

    auto.notify();
    autoRun(); // anything queued while it was working
  };
  child.on('error', (error) => finish(`Claude could not be started: ${error.message}`));
  child.on('close', () => finish());
}

const autoStatus = () => {
  const runs = readJson<RunRecord[]>(runsFile(), []);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const week = runs.filter((run) => run.at >= weekAgo);
  return JSON.stringify({
    available: findClaude() !== null,
    enabled: autoEnabled(),
    running: auto.child !== null || auto.checking,
    lastError: auto.lastError,
    vidiq: autoAllow().some((tool) => /vidiq/i.test(tool)),
    lastRun: runs.at(-1) ?? null,
    week: {
      runs: week.length,
      seconds: week.reduce((sum, run) => sum + run.seconds, 0),
      listPriceUsd: week.reduce((sum, run) => sum + (run.listPriceUsd ?? 0), 0),
    },
  });
};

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

// ---------- Dictation: the mic button records in the page, Whisper transcribes here ----------

interface DictateSettings {
  whisperPython?: string;
  whisperModel?: string;
  dictateLanguage?: string;
  /** Names and terms Whisper should expect, such as "Claude Code, reel, hook". */
  dictateHint?: string;
}
const dictateSettings = () => readJson<DictateSettings>(settingsFile(), {});
const withBrew = { ...process.env, PATH: [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(path.delimiter) };
const whisperPython = () =>
  process.env.CREATOR_WHISPER_PYTHON || dictateSettings().whisperPython || (process.platform === 'win32' ? 'python' : 'python3');
const whisperModel = () => dictateSettings().whisperModel || 'small';

interface SpokenWord {
  w: string;
  s: number;
  e: number;
}
interface WorkerAnswer {
  text?: string;
  error?: string;
  duration?: number;
  words?: SpokenWord[];
}

const dictation = {
  /** Whether Python with faster-whisper, and ffmpeg, are there. Checked once per Python path. */
  checked: '' as string,
  available: false,
  worker: null as ChildProcess | null,
  workerKey: '',
  ready: null as Promise<void> | null,
  waiting: new Map<string, (answer: WorkerAnswer) => void>(),
  idle: null as NodeJS.Timeout | null,
};

function checkDictation(): Promise<boolean> {
  const python = whisperPython();
  if (dictation.checked === python) return Promise.resolve(dictation.available);
  const run = (cmd: string, args: string[]) =>
    new Promise<boolean>((resolve) => execFile(cmd, args, { env: withBrew, timeout: 20_000 }, (error) => resolve(!error)));
  return Promise.all([run(python, ['-c', 'import faster_whisper, numpy']), run('ffmpeg', ['-version'])]).then(([py, ff]) => {
    dictation.checked = python;
    dictation.available = py && ff;
    return dictation.available;
  });
}

function stopWorker() {
  dictation.worker?.kill();
  dictation.worker = null;
  dictation.ready = null;
  for (const answer of dictation.waiting.values()) answer({ error: 'The transcriber stopped' });
  dictation.waiting.clear();
}

/** One Python process keeps the model in memory, so only the first dictation waits for it to load. */
function startWorker(): Promise<void> {
  const key = `${whisperPython()} ${whisperModel()}`;
  if (dictation.worker && dictation.workerKey === key && dictation.ready) return dictation.ready;
  stopWorker();
  const child = spawn(whisperPython(), [path.join(root, 'scripts', 'transcribe_worker.py'), whisperModel()], {
    env: withBrew,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  dictation.worker = child;
  dictation.workerKey = key;
  dictation.ready = new Promise<void>((resolve, reject) => {
    let buffer = '';
    child.stdout!.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      let end: number;
      while ((end = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        let message: WorkerAnswer & { ready?: boolean; id?: string };
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (message.ready === true) resolve();
        else if (message.ready === false) reject(new Error(message.error ?? 'The model did not load'));
        else if (message.id) {
          dictation.waiting.get(message.id)?.(message);
          dictation.waiting.delete(message.id);
        }
      }
    });
    child.on('error', (error) => reject(error));
    child.on('exit', () => {
      if (dictation.worker === child) stopWorker();
      reject(new Error('The transcriber stopped'));
    });
  });
  dictation.ready.catch(() => {});
  return dictation.ready;
}

const MAX_AUDIO = 60 * 1024 * 1024;

const transcribe: Connect.NextHandleFunction = (req, res) => {
  if (req.method === 'GET') {
    return void checkDictation().then((available) => send(res, 200, JSON.stringify({ available, model: whisperModel() })));
  }
  if (req.method !== 'POST') return send(res, 405, '{"error":"method not allowed"}');
  if (!localOrigin(req.headers.origin)) return send(res, 403, '{"error":"forbidden origin"}');
  const id = Math.random().toString(36).slice(2, 10);
  const raw = path.join(os.tmpdir(), `creator-dictate-${id}.audio`);
  const wav = path.join(os.tmpdir(), `creator-dictate-${id}.wav`);
  const clean = () => [raw, wav].forEach((file) => fs.rm(file, { force: true }, () => {}));
  const out = fs.createWriteStream(raw);
  let size = 0;
  req.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size > MAX_AUDIO) req.destroy();
    else out.write(chunk);
  });
  req.on('close', () => {
    if (!req.complete) {
      out.destroy();
      clean();
    }
  });
  req.on('end', () =>
    out.end(async () => {
      const fail = (status: number, error: string) => {
        clean();
        send(res, status, JSON.stringify({ error }));
      };
      if (size === 0) return fail(400, 'No audio was sent');
      if (!(await checkDictation())) return fail(501, 'Local transcription is not set up');
      // Whatever the browser recorded (webm, mp4) becomes the 16 kHz mono WAV Whisper wants.
      const converted = await new Promise<boolean>((resolve) =>
        execFile('ffmpeg', ['-y', '-i', raw, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { env: withBrew, timeout: 60_000 }, (error) =>
          resolve(!error),
        ),
      );
      if (!converted) return fail(400, 'The recording could not be read');
      try {
        await startWorker();
      } catch (error) {
        return fail(500, `The transcriber did not start: ${(error as Error).message}`);
      }
      const answer = await new Promise<{ text?: string; error?: string }>((resolve) => {
        dictation.waiting.set(id, resolve);
        dictation.worker!.stdin!.write(JSON.stringify({ id, wav, language: dictateSettings().dictateLanguage ?? null, hint: dictateSettings().dictateHint ?? null }) + '\n');
      });
      // The model takes memory, so let it go after ten quiet minutes.
      if (dictation.idle) clearTimeout(dictation.idle);
      dictation.idle = setTimeout(stopWorker, 10 * 60_000);
      clean();
      if (answer.error) return send(res, 500, JSON.stringify({ error: answer.error }));
      send(res, 200, JSON.stringify({ text: answer.text ?? '' }));
    }),
  );
};

// ---------- Voiceover cleanup: Whisper times every word, Claude decides, ffmpeg cuts ----------

const toWav = (source: string, wav: string) =>
  new Promise<boolean>((resolve) =>
    execFile('ffmpeg', ['-y', '-i', source, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { env: withBrew, timeout: 300_000 }, (error) =>
      resolve(!error),
    ),
  );

async function askWorker(job: Record<string, unknown>): Promise<WorkerAnswer> {
  await startWorker();
  const id = Math.random().toString(36).slice(2, 10);
  const answer = await new Promise<WorkerAnswer>((resolve) => {
    dictation.waiting.set(id, resolve);
    dictation.worker!.stdin!.write(
      JSON.stringify({ id, language: dictateSettings().dictateLanguage ?? null, hint: dictateSettings().dictateHint ?? null, ...job }) + '\n',
    );
  });
  if (dictation.idle) clearTimeout(dictation.idle);
  dictation.idle = setTimeout(stopWorker, 10 * 60_000);
  return answer;
}

interface CleanSegment {
  from: number;
  to: number;
  keep: boolean;
}
const wordsFile = (id: string) => path.join(dataDir, 'projects', id, 'work', 'voiceover-words.json');
const plainName = (name: unknown): name is string => typeof name === 'string' && name !== '' && !/[\\/]/.test(name) && !name.startsWith('.');

/** The stretches of the recording to keep, in seconds, from the kept segments. */
function keptPieces(words: SpokenWord[], segments: CleanSegment[]): [number, number][] {
  const kept = new Array<boolean>(words.length).fill(false);
  for (const segment of segments) {
    if (!segment.keep) continue;
    for (let i = Math.max(0, segment.from); i <= Math.min(words.length - 1, segment.to); i++) kept[i] = true;
  }
  const pieces: [number, number][] = [];
  let i = 0;
  while (i < words.length) {
    if (!kept[i]) {
      i++;
      continue;
    }
    let j = i;
    // Words spoken in one go stay together; a pause longer than 0.7 s is shortened by splitting there.
    while (j + 1 < words.length && kept[j + 1] && words[j + 1].s - words[j].e <= 0.7) j++;
    const longPauseBefore = i > 0 && kept[i - 1];
    const longPauseAfter = j + 1 < words.length && kept[j + 1];
    // A little air around each piece, never reaching into a word that was cut.
    const start = Math.max(i > 0 ? words[i - 1].e : 0, words[i].s - (longPauseBefore ? 0.25 : 0.08));
    const end = Math.min(j + 1 < words.length ? words[j + 1].s : Infinity, words[j].e + (longPauseAfter ? 0.25 : 0.14));
    pieces.push([Math.max(0, start), end]);
    i = j + 1;
  }
  return pieces;
}

const voiceoverApi: Connect.NextHandleFunction = (req, res) => {
  const [id, action] = (req.url ?? '').split('?')[0].split('/').filter(Boolean);
  if (!fs.existsSync(dataDir)) return send(res, 409, '{"error":"run setup first"}');
  if (!id || !/^[\w-]+$/.test(id)) return send(res, 404, '{"error":"not found"}');
  const projectDir = path.join(dataDir, 'projects', id);

  if (req.method === 'GET' && !action) {
    return void checkDictation().then((available) =>
      send(res, 200, JSON.stringify({ available, ...readJson<Record<string, unknown>>(wordsFile(id), {}) })),
    );
  }
  if (req.method !== 'POST') return send(res, 405, '{"error":"method not allowed"}');
  if (!localOrigin(req.headers.origin)) return send(res, 403, '{"error":"forbidden origin"}');
  let body = '';
  req.on('data', (chunk) => {
    if (body.length < 2000) body += chunk;
  });
  req.on('end', async () => {
    let wanted: { file?: unknown } = {};
    try {
      if (body) wanted = JSON.parse(body);
    } catch {
      return send(res, 400, '{"error":"bad body"}');
    }
    const fail = (status: number, error: string) => send(res, status, JSON.stringify({ error }));

    if (action === 'transcribe') {
      if (!plainName(wanted.file)) return fail(400, 'Which file?');
      const source = path.join(projectDir, 'voiceover', wanted.file);
      if (!fs.existsSync(source)) return fail(404, 'That voiceover file is not there');
      if (!(await checkDictation())) return fail(501, 'Local transcription is not set up');
      fs.mkdirSync(path.dirname(wordsFile(id)), { recursive: true });
      const wav = path.join(path.dirname(wordsFile(id)), 'voiceover-16k.wav');
      if (!(await toWav(source, wav))) return fail(400, 'The recording could not be read');
      let answer: WorkerAnswer;
      try {
        answer = await askWorker({ wav, words: true });
      } catch (error) {
        return fail(500, `The transcriber did not start: ${(error as Error).message}`);
      }
      fs.rm(wav, { force: true }, () => {});
      if (answer.error || !answer.words) return fail(500, answer.error ?? 'Nothing was heard');
      const words = answer.words.map((word, i) => ({ i, ...word }));
      fs.writeFileSync(wordsFile(id), JSON.stringify({ source: wanted.file, duration: answer.duration, words }, null, 1) + '\n');
      return send(res, 200, JSON.stringify({ source: wanted.file, words: words.length }));
    }

    if (action === 'render') {
      const heard = readJson<{ source?: string; words?: SpokenWord[] }>(wordsFile(id), {});
      const ideasFile = path.join(dataDir, 'ideas.json');
      const ideas = readJson<Record<string, unknown>[]>(ideasFile, []);
      const card = ideas.find((idea) => idea.id === id) as { voiceClean?: { source?: string; segments?: CleanSegment[]; file?: string } } | undefined;
      const plan = card?.voiceClean;
      if (!heard.words?.length || !plainName(heard.source) || !plan?.segments?.length) return fail(409, 'There is no cleanup to apply yet');
      if (plan.source !== heard.source) return fail(409, 'The cleanup was made for a different recording');
      const pieces = keptPieces(heard.words, plan.segments);
      if (pieces.length === 0) return fail(400, 'Everything is cut. Keep at least one part.');
      const dir = path.join(projectDir, 'voiceover');
      const taken = fs.readdirSync(dir).map((file) => Number(/^clean-(\d+)\.wav$/.exec(file)?.[1] ?? 0));
      const name = `clean-${String(Math.max(0, ...taken) + 1).padStart(2, '0')}.wav`;
      // Each piece gets a 10 ms fade at both ends, so the joins do not click.
      const filter =
        pieces
          .map(([start, end], n) => {
            const length = Math.max(0.05, end - start);
            const endAt = Number.isFinite(end) ? `:end=${end.toFixed(3)}` : '';
            const fadeOut = Number.isFinite(end) ? `,afade=t=out:st=${(length - 0.01).toFixed(3)}:d=0.01` : '';
            return `[0:a]atrim=start=${start.toFixed(3)}${endAt},asetpts=PTS-STARTPTS,afade=t=in:d=0.01${fadeOut}[p${n}]`;
          })
          .join(';') + `;${pieces.map((_, n) => `[p${n}]`).join('')}concat=n=${pieces.length}:v=0:a=1[out]`;
      const part = path.join(dir, `${name}.part`);
      const made = await new Promise<boolean>((resolve) =>
        execFile(
          'ffmpeg',
          ['-y', '-i', path.join(dir, heard.source!), '-filter_complex', filter, '-map', '[out]', '-c:a', 'pcm_s16le', '-f', 'wav', part],
          { env: withBrew, timeout: 300_000 },
          (error) => resolve(!error),
        ),
      );
      if (!made) {
        fs.rm(part, { force: true }, () => {});
        return fail(500, 'The clean voiceover could not be made');
      }
      fs.renameSync(part, path.join(dir, name));
      // Read the cards again: the user may have changed something while ffmpeg ran.
      const fresh = readJson<Record<string, unknown>[]>(ideasFile, []);
      const target = fresh.find((idea) => idea.id === id) as { voiceClean?: Record<string, unknown> } | undefined;
      if (target?.voiceClean) {
        target.voiceClean.file = name;
        fs.writeFileSync(ideasFile, JSON.stringify(fresh, null, 2) + '\n');
      }
      filesChanged(id);
      return send(res, 200, JSON.stringify({ file: name, pieces: pieces.length }));
    }
    return fail(404, 'not found');
  });
};

/** Tell open dashboards to reload a collection when Claude (or anyone) edits its file. */
function watchData(server: ViteDevServer) {
  server.watcher.add(dataDir);
  const notify = (all: boolean) => (file: string) => {
    if (!file.startsWith(dataDir) || !file.endsWith('.json') || ['settings.json', 'runs.json'].includes(path.basename(file))) return;
    server.ws.send({ type: 'custom', event: 'data:changed', data: { name: all ? '*' : path.basename(file, '.json') } });
  };
  server.watcher.on('change', notify(false));
  server.watcher.on('add', notify(true));
  server.watcher.on('unlink', notify(true));

  // A new cut from Claude, or a dropped file, refreshes the Focus screen of that piece.
  const projects = path.join(dataDir, 'projects') + path.sep;
  filesChanged = (id) => server.ws.send({ type: 'custom', event: 'files:changed', data: { id } });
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
      server.middlewares.use('/api/transcribe', transcribe);
      server.middlewares.use('/api/voiceover', voiceoverApi);
      auto.notify = () => server.ws.send({ type: 'custom', event: 'autorun:changed', data: {} });
      server.httpServer?.on('close', () => {
        auto.child?.kill();
        stopWorker();
      });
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
