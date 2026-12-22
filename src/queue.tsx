// The request queue. The dashboard cannot talk to Claude, so its buttons add a request to
// data/requests.json and the user pastes one line into Claude, which works through the list.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useCollection } from './data/store';
import type { ClaudeRequest } from './data/types';
import { uid } from './lib';

/** The one line the user pastes into Claude. The run-queue skill answers to it. */
export const RUN_LINE = 'Run my creator dashboard queue';

interface Queue {
  /** False while showing example data: nothing can be saved, so buttons copy their own prompt. */
  enabled: boolean;
  pending: ClaudeRequest[];
  finished: ClaudeRequest[];
  add: (prompt: string) => void;
  remove: (id: string) => void;
  clearFinished: () => void;
}

const QueueContext = createContext<Queue>({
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

  const queue: Queue = {
    enabled: !requests.loading && requests.mode === 'local',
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
      {copied ? 'Copied. Paste it in Claude' : 'Copy the line for Claude'}
    </button>
  );
}

/** Top-bar button with the number of waiting requests; opens the list. */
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

  return (
    <div className="queue" ref={wrap}>
      <button
        type="button"
        className={count > 0 ? 'queue-toggle has-items' : 'queue-toggle'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        For Claude
        <span className="queue-count" aria-label={`${count} waiting`}>
          {count}
        </span>
      </button>

      {open && (
        <div className="queue-panel" role="dialog" aria-label="Requests for Claude">
          <h2>Waiting for Claude</h2>
          {count === 0 ? (
            <p className="muted small">
              Nothing is waiting. Buttons such as Sync now or Suggest ideas add a request here.
            </p>
          ) : (
            <>
              <ul>
                {queue.pending.map((request) => (
                  <li key={request.id}>
                    <span className="grow">{request.prompt}</span>
                    <button
                      type="button"
                      className="queue-remove"
                      aria-label={`Remove: ${request.prompt}`}
                      onClick={() => queue.remove(request.id)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              <CopyLine />
              <p className="muted small">
                Paste it into Claude with this folder open. Claude works through the list in order and ticks
                each request off here.
              </p>
            </>
          )}

          {queue.finished.length > 0 && (
            <>
              <div className="queue-done-head">
                <h3>Finished</h3>
                <button type="button" className="link" onClick={queue.clearFinished}>
                  Clear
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
