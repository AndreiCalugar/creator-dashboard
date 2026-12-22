import { useState, type ReactNode } from 'react';
import type { Pillar, Source } from './data/types';
import { t } from './i18n';
import type { PlatformInfo } from './platforms';
import { RUN_LINE, useQueue } from './queue';

export function Avatar({ account, info }: { account?: { avatar?: string }; info: PlatformInfo }) {
  const [failed, setFailed] = useState(false);
  if (account?.avatar && !failed) {
    return (
      <img
        className="avatar"
        src={`/api/avatars/${encodeURIComponent(account.avatar)}`}
        alt=""
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="avatar avatar-mono" style={{ '--chip': info.color } as React.CSSProperties} aria-hidden="true">
      {info.label[0]}
    </span>
  );
}

/**
 * A request for Claude. With the user's own data it joins the queue and the one line that runs
 * the queue is copied; with example data nothing can be saved, so the prompt itself is copied.
 */
export function AskClaude({ prompt, children }: { prompt: string; children: string }) {
  const queue = useQueue();
  const [flash, setFlash] = useState(false);
  const queued = queue.enabled && queue.pending.some((request) => request.prompt === prompt);
  const alone = queue.runsAlone(prompt);
  const stuck = queue.pending.some((request) => request.prompt === prompt && request.needsChat);
  // Why the last try did not work: a request handed back for the paste, or one that failed.
  const last = queue.pending.find((request) => request.prompt === prompt) ?? queue.finished.find((request) => request.prompt === prompt);
  const problem = last && (last.needsChat || last.status === 'failed') ? last.result : undefined;
  return (
    <>
    <button
      type="button"
      className={queued ? 'ask is-queued' : 'ask'}
      title={
        alone
          ? t('Starts Claude: "{prompt}"', { prompt })
          : queue.enabled
            ? t('Adds to the queue for Claude: "{prompt}"', { prompt })
            : t('Copies: "{prompt}"', { prompt })
      }
      onClick={() => {
        if (queue.enabled) queue.add(prompt);
        const done = () => {
          setFlash(true);
          setTimeout(() => setFlash(false), 2500);
        };
        // With auto-run the server starts Claude, so there is nothing to paste.
        if (alone) return done();
        void navigator.clipboard
          .writeText(queue.enabled ? RUN_LINE : prompt)
          .catch(() => {})
          .then(done);
      }}
    >
      {alone && queued && !stuck
        ? t('Claude is on it…')
        : flash
          ? queue.enabled
            ? t('Queued. Paste in Claude')
            : t('Copied. Paste it in Claude')
          : queued
            ? t('Queued ✓')
            : children}
    </button>
    {problem && <span className="ask-problem">{problem}</span>}
    </>
  );
}

export function PillarChip({ pillar }: { pillar?: Pillar }) {
  if (!pillar) return <span className="chip chip-none">{t('No pillar')}</span>;
  return (
    <span className="chip" style={{ '--chip': pillar.color } as React.CSSProperties}>
      {pillar.name}
    </span>
  );
}

const SOURCE_LABEL: Record<Source, string> = { vidiq: 'vidIQ', chrome: 'Chrome', manual: 'Manual' };

export function SourceBadge({ source }: { source: Source }) {
  return <span className="badge">{t(SOURCE_LABEL[source])}</span>;
}

export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const points = values
    .map((value, i) => `${(i / (values.length - 1)) * 100},${28 - ((value - min) / range) * 24}`)
    .join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** An empty page says what belongs here and offers the next step. */
export function Empty({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {title && <p className="empty-title">{title}</p>}
      <p>{children}</p>
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}
