import { useState, type ReactNode } from 'react';
import type { Account, Pillar, Source } from './data/types';
import type { PlatformInfo } from './platforms';

export function Avatar({ account, info }: { account?: Account; info: PlatformInfo }) {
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

/** The dashboard cannot talk to Claude directly, so actions hand the user a prompt to paste. */
export function AskClaude({ prompt, children }: { prompt: string; children: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="ask"
      title={`Copies: "${prompt}"`}
      onClick={() => {
        void navigator.clipboard.writeText(prompt).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        });
      }}
    >
      {copied ? 'Copied. Paste it in Claude' : children}
    </button>
  );
}

export function PillarChip({ pillar }: { pillar?: Pillar }) {
  if (!pillar) return <span className="chip chip-none">No pillar</span>;
  return (
    <span className="chip" style={{ '--chip': pillar.color } as React.CSSProperties}>
      {pillar.name}
    </span>
  );
}

const SOURCE_LABEL: Record<Source, string> = { vidiq: 'vidIQ', chrome: 'Chrome', manual: 'Manual' };

export function SourceBadge({ source }: { source: Source }) {
  return <span className="badge">{SOURCE_LABEL[source]}</span>;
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
