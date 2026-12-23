// The request queue. Dashboard buttons add a request to data/requests.json. With auto-run on, the
// local server starts Claude in the background for the requests it can do alone; for the rest the
// user pastes one line into Claude, which works through the list.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useCollection } from './data/store';
import type { ClaudeRequest } from './data/types';
import { t } from './i18n';
import { uid } from './lib';

/** The one line the user pastes into Claude. The run-queue skill answers to it. */
export const RUN_LINE = 'Run my creator dashboard queue';

/**
 * Requests a background run can do: no questions to ask, no connectors needed.
 * Keep in step with AUTO_OK in vite.config.ts.
 */
const AUTO_OK =
  /^(Suggest hooks for|Draft the script for|Tighten the script of|Rework the script of|Clean the voiceover of|Scan the footage of|Reply to my message about|Edit the piece for|Refine the edit of|Process my creator dashboard inbox|Find formats in my best posts)/;

/** Also run alone once the user has allowed vidIQ tools for background runs. */
const AUTO_VIDIQ = /^(Sync my creator dashboard|Check my creator dashboard watchlist)/;

interface AutoRun {
  /** vidIQ tools are allowed in background runs, so sync and watchlist checks run alone too. */
  vidiq?: boolean;
  /** Claude Code is installed on this computer. */
  available: boolean;
  enabled: boolean;
  running: boolean;
  lastError: string;
  lastRun?: RunInfo | null;
  week?: { runs: number; seconds: number; listPriceUsd: number };
}

interface RunInfo {
  at: string;
  ok: boolean;
  seconds: number;
  turns?: number;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  listPriceUsd?: number;
}

const duration = (seconds: number) => (seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60)} min`);
const tokens = (count?: number) => (count == null ? '' : count >= 1000 ? `${Math.round(count / 1000)}K` : String(count));

const AUTO_OFF: AutoRun = { available: false, enabled: false, running: false, lastError: '' };

function useAutoRun(active: boolean) {
  const [state, setState] = useState<AutoRun>(AUTO_OFF);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const load = () =>
      void fetch('/api/autorun')
        .then((response) => (response.ok ? response.json() : AUTO_OFF))
        .then((next: AutoRun) => alive && setState(next))
        .catch(() => {});
    load();
    import.meta.hot?.on('autorun:changed', load);
    return () => {
      alive = false;
      import.meta.hot?.off('autorun:changed', load);
    };
  }, [active]);
  const put = (body: object) =>
    void fetch('/api/autorun', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then((response) => (response.ok ? response.json() : state))
      .then((next: AutoRun) => setState(next))
      .catch(() => {});
  return { state, put };
}

interface Queue {
  auto: AutoRun;
  setAutoRun: (enabled: boolean) => void;
  retryAuto: () => void;
  /** True when a click on this prompt starts Claude by itself, with nothing to paste. */
  runsAlone: (prompt: string) => boolean;
  /** False while showing example data: nothing can be saved, so buttons copy their own prompt. */
  enabled: boolean;
  pending: ClaudeRequest[];
  finished: ClaudeRequest[];
  add: (prompt: string) => void;
  remove: (id: string) => void;
  clearFinished: () => void;
}

const QueueContext = createContext<Queue>({
  auto: AUTO_OFF,
  setAutoRun: () => {},
  retryAuto: () => {},
  runsAlone: () => false,
  enabled: false,
  pending: [],
  finished: [],
  add: () => {},
  remove: () => {},
  clearFinished: () => {},
});

export const useQueue = () => useContext(QueueContext);

export function QueueProvider({ children }: { children: ReactNode }) {
  const requests = useCollection<ClaudeRequest>('requests');
  const pending = requests.items.filter((request) => request.status === 'pending');
  const finished = requests.items
    .filter((request) => request.status !== 'pending')
    .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));

  const enabled = !requests.loading && requests.mode === 'local';
  const auto = useAutoRun(enabled);

  const queue: Queue = {
    auto: auto.state,
    setAutoRun: (on) => auto.put({ enabled: on }),
    retryAuto: () => auto.put({ retry: true }),
    runsAlone: (prompt) =>
      auto.state.enabled &&
      auto.state.available &&
      (AUTO_OK.test(prompt) || (auto.state.vidiq === true && AUTO_VIDIQ.test(prompt))),
    enabled,
    pending,
    finished,
    add: (prompt) => {
      if (pending.some((request) => request.prompt === prompt)) return;
      void requests.save([
        ...requests.items,
        { id: uid(), prompt, status: 'pending', createdAt: new Date().toISOString() },
      ]);
    },
    remove: (id) => void requests.save(requests.items.filter((request) => request.id !== id)),
    clearFinished: () => void requests.save(pending),
  };

  return <QueueContext.Provider value={queue}>{children}</QueueContext.Provider>;
}

function CopyLine() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="queue-copy"
      onClick={() => {
        void navigator.clipboard.writeText(RUN_LINE).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        });
      }}
    >
      {copied ? t('Copied. Paste it in Claude') : t('Copy the line for Claude')}
    </button>
  );
}

/** Top-bar button with the number of waiting requests; opens the list. */
/** Shown where Claude buttons are, until auto-run is on: most people never open the list to find it. */
export function AutoRunHint() {
  const { auto, enabled, setAutoRun } = useQueue();
  if (!enabled || !auto.available || auto.enabled) return null;
  return (
    <p className="auto-hint">
      <span>
        {t(
          'Claude Code is installed on this computer, so the Claude buttons can start it by themselves. No copying or pasting.',
        )}
      </span>
      <button type="button" onClick={() => setAutoRun(true)}>
        {t('Turn on auto-run')}
      </button>
    </p>
  );
}

export function QueueButton() {
  const queue = useQueue();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    const onClick = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  if (!queue.enabled) return null;
  const count = queue.pending.length;
  const { auto } = queue;
  const working = queue.pending.filter((request) => !request.needsChat && queue.runsAlone(request.prompt));
  const forChat = queue.pending.filter((request) => !working.includes(request));
  const canAlone = (prompt: string) => AUTO_OK.test(prompt) || (auto.vidiq === true && AUTO_VIDIQ.test(prompt));
  const retryable = forChat.some((request) => request.needsChat && canAlone(request.prompt));
  const row = (request: ClaudeRequest) => (
    <li key={request.id}>
      <span className="grow">
        {request.prompt}
        {request.needsChat && request.result && <span className="muted small queue-result">{request.result}</span>}
      </span>
      <button type="button" className="queue-remove" aria-label={t('Remove: {prompt}', { prompt: request.prompt })} onClick={() => queue.remove(request.id)}>
        ×
      </button>
    </li>
  );

  return (
    <div className="queue" ref={wrap}>
      <button
        type="button"
        className={count > 0 ? 'queue-toggle has-items' : 'queue-toggle'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {auto.running ? t('Claude is working') : t('For Claude')}
        <span className={auto.running ? 'queue-count is-running' : 'queue-count'} aria-label={t('{count} waiting', { count })}>
          {count}
        </span>
      </button>

      {open && (
        <div className="queue-panel" role="dialog" aria-label={t('Requests for Claude')}>
          <div className="auto-row">
            <div className="grow">
              <p className="auto-title">{t('Auto-run')}</p>
              <p className="muted small">
                {!auto.available
                  ? t('Needs Claude Code installed on this computer.')
                  : auto.enabled
                    ? auto.vidiq
                      ? t(
                          'Scripts, hooks, edits, formats, sync, watchlist checks and inbox sorting start by themselves. The rest still needs the pasted line.',
                        )
                      : t(
                          'Scripts, hooks, edits, formats and inbox sorting start by themselves. The rest still needs the pasted line.',
                        )
                    : t('Let buttons start Claude in the background, with nothing to paste.')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={auto.enabled}
              aria-label={t('Auto-run')}
              className="switch"
              disabled={!auto.available}
              onClick={() => queue.setAutoRun(!auto.enabled)}
            >
              <span />
            </button>
          </div>
          {auto.lastError && <p className="error small">{auto.lastError}</p>}
          {auto.lastRun && (
            <p className="muted small auto-usage">
              {t('Last run: {duration}', { duration: duration(auto.lastRun.seconds) })}
              {auto.lastRun.turns != null && ` · ${t('{count} steps', { count: auto.lastRun.turns })}`}
              {auto.lastRun.inputTokens != null &&
                ` · ${t('{input} tokens in, {output} out', {
                  input: tokens(auto.lastRun.inputTokens),
                  output: tokens(auto.lastRun.outputTokens),
                })}`}
              {auto.lastRun.listPriceUsd != null &&
                ` · ${t('about {price} at list price', { price: `$${auto.lastRun.listPriceUsd.toFixed(2)}` })}`}
              {auto.week && auto.week.runs > 1 && (
                <>
                  <br />
                  {t('Last 7 days: {runs} runs · {duration} · about {price} at list price', {
                    runs: auto.week.runs,
                    duration: duration(auto.week.seconds),
                    price: `$${auto.week.listPriceUsd.toFixed(2)}`,
                  })}
                </>
              )}
              <br />
              {t(
                "List price is what it would cost per use. On a Claude subscription it counts against your plan's limits and is not charged.",
              )}
            </p>
          )}

          {working.length > 0 && (
            <>
              <h2>{auto.running ? t('Claude is working on') : t('Starting')}</h2>
              <ul>{working.map(row)}</ul>
            </>
          )}

          <h2>{working.length > 0 ? t('Needs the pasted line') : t('Waiting for Claude')}</h2>
          {forChat.length === 0 ? (
            <p className="muted small">
              {working.length > 0
                ? t('Nothing else is waiting.')
                : t('Nothing is waiting. Buttons such as Sync now or Suggest ideas add a request here.')}
            </p>
          ) : (
            <>
              <ul>{forChat.map(row)}</ul>
              <CopyLine />
              {retryable && auto.enabled && (
                <button type="button" className="link small" onClick={queue.retryAuto}>
                  {t('Try auto-run again')}
                </button>
              )}
              <p className="muted small">
                {t(
                  'Paste it into Claude with this folder open. Claude works through the list in order and ticks each request off here.',
                )}
              </p>
            </>
          )}

          {queue.finished.length > 0 && (
            <>
              <div className="queue-done-head">
                <h3>{t('Finished')}</h3>
                <button type="button" className="link" onClick={queue.clearFinished}>
                  {t('Clear')}
                </button>
              </div>
              <ul className="queue-done">
                {queue.finished.slice(0, 5).map((request) => (
                  <li key={request.id} className={request.status === 'failed' ? 'is-failed' : undefined}>
                    <span className="queue-mark" aria-hidden="true">
                      {request.status === 'failed' ? '!' : '✓'}
                    </span>
                    <span className="grow">
                      {request.prompt}
                      {request.result && <span className="muted small queue-result">{request.result}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
