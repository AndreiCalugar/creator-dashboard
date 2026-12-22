import { useEffect, useRef, useState } from 'react';
import { AskClaude, Empty } from '../components';
import { useCollection } from '../data/store';
import {
  IDEA_STATUSES,
  type Account,
  type Idea,
  type IdeaStatus,
  type Pillar,
  type Platform,
  type Post,
} from '../data/types';
import { addDictation, Mic } from '../dictate';
import { t } from '../i18n';
import { fmt, fmtDate, medianViewsByAccount, uid } from '../lib';
import { PlatformIcon } from '../PlatformIcon';
import { platformInfo } from '../platforms';

/** Where an idea should go: its own choice, or its pillar's default. */
export function targetsOf(idea: Idea, pillars: Pillar[]): Platform[] {
  return idea.platforms ?? pillars.find((pillar) => pillar.id === idea.pillarId)?.platforms ?? [];
}

/** Where it has gone out: ticked by hand, plus the platforms of its linked posts. */
export function postedOf(idea: Idea, posts: Post[], accounts: Account[]): Platform[] {
  const fromPosts = (idea.postIds ?? [])
    .map((id) => accounts.find((account) => account.id === posts.find((post) => post.id === id)?.accountId)?.platform)
    .filter((platform): platform is Platform => platform != null);
  return [...new Set([...(idea.postedOn ?? []), ...fromPosts])];
}

function PlatformToggles(props: {
  options: Platform[];
  value: Platform[];
  onChange: (next: Platform[]) => void;
  label: string;
}) {
  const { options, value, onChange, label } = props;
  return (
    <span className="platform-filter" role="group" aria-label={label}>
      {options.map((platform) => {
        const info = platformInfo(platform);
        const on = value.includes(platform);
        return (
          <button
            key={platform}
            type="button"
            className="platform-toggle"
            style={{ '--chip': info.color } as React.CSSProperties}
            aria-pressed={on}
            aria-label={info.label}
            title={info.label}
            onClick={() => onChange(on ? value.filter((p) => p !== platform) : [...value, platform])}
          >
            <PlatformIcon platform={platform} />
          </button>
        );
      })}
    </span>
  );
}

interface PanelProps {
  idea: Idea;
  pillars: Pillar[];
  platforms: Platform[];
  linked: Post[];
  readOnly: boolean;
  onSave: (idea: Idea) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** The card opened up: where the hook and script get written and the plan gets set. */
function IdeaPanel({ idea, pillars, platforms, linked, readOnly, onSave, onDelete, onClose }: PanelProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(idea);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  const set = (patch: Partial<Idea>) => setDraft({ ...draft, ...patch });
  const text = (key: 'hook' | 'script' | 'notes' | 'variant' | 'verdict' | 'referenceUrl') => ({
    value: draft[key] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set({ [key]: e.target.value || undefined }),
    disabled: readOnly,
  });
  const targets = targetsOf(draft, pillars);
  const followsPillar = draft.platforms == null;

  return (
    <dialog
      ref={ref}
      className="details panel"
      aria-label={t('Idea')}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && ref.current?.close()}
    >
      <form
        className="panel-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...draft, title: draft.title.trim() || idea.title });
          ref.current?.close();
        }}
      >
        <input
          className="panel-title"
          aria-label={t('Title')}
          value={draft.title}
          disabled={readOnly}
          onChange={(e) => set({ title: e.target.value })}
        />
        <div className="panel-main">
          <label>
            {t('Hook')}
            <input placeholder={t('The first sentence')} {...text('hook')} />
          </label>
          <label>
            {t('Script')}
            <textarea
              className="script"
              rows={14}
              placeholder={t('Write it here, or ask Claude to draft it')}
              {...text('script')}
            />
          </label>
          <label>
            {t('Notes')}
            <textarea rows={3} {...text('notes')} />
          </label>
        </div>

        <div className="panel-side">
          <div className="field">
            <span>{t('Stage')}</span>
            <span className="choices" role="group" aria-label={t('Stage')}>
              {IDEA_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  className="choice"
                  aria-pressed={draft.status === status}
                  disabled={readOnly}
                  onClick={() => set({ status })}
                >
                  {t(status)}
                </button>
              ))}
            </span>
          </div>
          <div className="field">
            <span>{t('Pillar')}</span>
            <span className="choices" role="group" aria-label={t('Pillar')}>
              {pillars.map((pillar) => (
                <button
                  key={pillar.id}
                  type="button"
                  className="choice"
                  style={{ '--chip': pillar.color } as React.CSSProperties}
                  aria-pressed={draft.pillarId === pillar.id}
                  disabled={readOnly}
                  onClick={() => set({ pillarId: draft.pillarId === pillar.id ? undefined : pillar.id })}
                >
                  <span className="pill-dot" aria-hidden="true" />
                  {pillar.name}
                </button>
              ))}
            </span>
          </div>

          <div className="field">
            <span>
              {t('Goes on')}{' '}
              <span className="muted small">
                {followsPillar ? t('(from the pillar)') : ''}
                {!followsPillar && !readOnly && (
                  <button type="button" className="link" onClick={() => set({ platforms: undefined })}>
                    {t("use the pillar's")}
                  </button>
                )}
              </span>
            </span>
            <PlatformToggles
              label={t('Platforms this idea goes on')}
              options={platforms}
              value={targets}
              onChange={(next) => !readOnly && set({ platforms: next })}
            />
          </div>

          {targets.length > 0 && (
            <div className="field">
              <span>{t('Already posted on')}</span>
              <PlatformToggles
                label={t('Platforms it is already posted on')}
                options={targets}
                value={draft.postedOn ?? []}
                onChange={(next) => !readOnly && set({ postedOn: next.length ? next : undefined })}
              />
            </div>
          )}

          <label>
            {t('Planned for')}
            <input
              type="date"
              value={draft.plannedFor ?? ''}
              disabled={readOnly}
              onChange={(e) => set({ plannedFor: e.target.value || undefined })}
            />
          </label>

          <details className="fold" open={draft.trial ?? false}>
            <summary>{draft.trial ? t('Test · on') : t('Test')}</summary>
          <label className="check">
            <input
              type="checkbox"
              checked={draft.trial ?? false}
              disabled={readOnly}
              onChange={(e) => set({ trial: e.target.checked || undefined })}
            />
            {t('This is a test (trial reel)')}
          </label>
          {draft.trial && (
            <>
              <label>
                {t('What it tests')}
                <input placeholder={t('e.g. question hook')} {...text('variant')} />
              </label>
              <div className="field">
                <span>{t('Result')}</span>
                <span className="choices" role="group" aria-label={t('Test result')}>
                  {(
                    [
                      [undefined, 'Still running'],
                      ['promoted', 'Promoted'],
                      ['dropped', 'Dropped'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={label}
                      type="button"
                      className="choice"
                      aria-pressed={draft.trialResult === value}
                      disabled={readOnly}
                      onClick={() => set({ trialResult: value })}
                    >
                      {t(label)}
                    </button>
                  ))}
                </span>
              </div>
              <label>
                {t('Verdict')}
                <input placeholder={t('Why')} {...text('verdict')} />
              </label>
            </>
          )}

          </details>

          <details className="fold" open={Boolean(draft.referenceUrl)}>
            <summary>{draft.referenceUrl ? t('Reference · linked') : t('Reference')}</summary>
          <label>
            {t('Reference link')}
            <input type="url" placeholder="https://" {...text('referenceUrl')} />
          </label>
          {draft.referenceUrl && (
            <p className="panel-links">
              <a href={draft.referenceUrl} target="_blank" rel="noreferrer">
                {t('Open the reference ↗')}
              </a>
              {!readOnly && (
                <AskClaude prompt={`Scan the reference video of my idea "${idea.title}" in the creator dashboard`}>
                  {t('Scan video in Claude')}
                </AskClaude>
              )}
            </p>
          )}

          </details>

          {linked.length > 0 && (
            <div className="field">
              <span>{t('Published')}</span>
              {linked.map((post) => (
                <a key={post.id} className="small" href={post.url} target="_blank" rel="noreferrer">
                  {t('{views} views · {date} ↗', { views: fmt(post.metrics.views), date: fmtDate(post.publishedAt) })}
                </a>
              ))}
            </div>
          )}
        </div>

        <footer className="panel-foot">
          {!readOnly && (
            <AskClaude prompt={`Draft the script for my idea "${idea.title}" in the creator dashboard`}>
              {t('Ask Claude to draft the script')}
            </AskClaude>
          )}
          {!readOnly && idea.status !== 'inbox' && (
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('creator-dashboard:focus', idea.id);
                window.location.hash = '#focus';
              }}
            >
              {t('Work on it in Focus')}
            </button>
          )}
          <span className="spacer" />
          {!readOnly && (
            <button
              type="button"
              className="link"
              onClick={() => {
                if (window.confirm(t('Delete "{title}"? This cannot be undone.', { title: idea.title }))) {
                  onDelete();
                  ref.current?.close();
                }
              }}
            >
              {t('Delete')}
            </button>
          )}
          <button type="button" onClick={() => ref.current?.close()}>
            {readOnly ? t('Close') : t('Cancel')}
          </button>
          {!readOnly && <button type="submit">{t('Save')}</button>}
        </footer>
      </form>
    </dialog>
  );
}

/** The stages after the inbox, in the order a piece moves through them. */
const STAGES = IDEA_STATUSES.filter((status) => status !== 'inbox');
const STAGE_LABEL: Record<string, string> = {
  idea: 'Ideas',
  scripted: 'Scripted',
  filmed: 'Filmed',
  edited: 'Edited',
  posted: 'Posted',
};

const IN_PRODUCTION: IdeaStatus[] = ['scripted', 'filmed', 'edited'];
/** The wall reads top to bottom: what is being made, what could be made, what is done. */
const WALL_GROUPS: { label: string; stages: IdeaStatus[] }[] = [
  { label: 'In production', stages: IN_PRODUCTION },
  { label: 'Ideas', stages: ['idea'] },
  { label: 'Posted', stages: ['posted'] },
];

/** Everything being made, on one screen: dump into the inbox, then watch it move down the funnel. */
export function Pipeline() {
  const ideas = useCollection<Idea>('ideas');
  const pillars = useCollection<Pillar>('pillars');
  const accounts = useCollection<Account>('accounts');
  const posts = useCollection<Post>('posts');
  const [capture, setCapture] = useState('');
  const [pillarId, setPillarId] = useState('');
  const [stage, setStage] = useState<IdeaStatus | ''>('');
  const [testsOnly, setTestsOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const readOnly = ideas.mode !== 'local';
  const error = ideas.error ?? pillars.error ?? accounts.error ?? posts.error;
  const inbox = ideas.items.filter((idea) => idea.status === 'inbox');
  // Pillar and test filters apply to the funnel counts too, so the numbers match the wall.
  const scoped = ideas.items.filter(
    (idea) => idea.status !== 'inbox' && (!pillarId || idea.pillarId === pillarId) && (!testsOnly || idea.trial),
  );
  const wall = scoped
    .filter((idea) => !stage || idea.status === stage)
    .sort((a, b) => {
      // Closest to posting first; what is already posted goes last.
      const rank = (idea: Idea) => (idea.status === 'posted' ? -1 : STAGES.indexOf(idea.status as (typeof STAGES)[number]));
      return rank(b) - rank(a) || b.createdAt.localeCompare(a.createdAt);
    });
  const platforms = [...new Set(accounts.items.map((account) => account.platform))];
  const medians = medianViewsByAccount(posts.items);
  const open = ideas.items.find((idea) => idea.id === openId);
  const linkedOf = (idea: Idea) => posts.items.filter((post) => idea.postIds?.includes(post.id));
  const update = (id: string, patch: Partial<Idea>) =>
    void ideas.save(ideas.items.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  function dump(e: React.FormEvent) {
    e.preventDefault();
    const text = capture.trim();
    if (!text) return;
    let idea: Idea = { id: uid(), title: text, status: 'inbox', origin: 'own', createdAt: new Date().toISOString() };
    if (/^https?:\/\/\S+$/.test(text)) {
      // A pasted link: Claude fills in the rest when it processes the inbox.
      idea = {
        ...idea,
        title: `Saved from ${new URL(text).hostname.replace(/^www\./, '')}`,
        origin: 'research',
        referenceUrl: text,
      };
    } else {
      // A longer thought keeps every word in the notes; the title is its first line.
      const firstLine = text.split('\n')[0];
      const title = firstLine.length > 90 ? `${firstLine.slice(0, 87)}…` : firstLine;
      if (title !== text) idea = { ...idea, title, notes: text };
    }
    void ideas.save([idea, ...ideas.items]);
    setCapture('');
  }

  const brick = (idea: Idea) => {
            const pillar = pillars.items.find((candidate) => candidate.id === idea.pillarId);
            const targets = targetsOf(idea, pillars.items);
            const posted = postedOf(idea, posts.items, accounts.items);
            const step = STAGES.indexOf(idea.status as (typeof STAGES)[number]);
            const next = STAGES[step + 1];
            const post = linkedOf(idea)[0];
            const base = post ? medians.get(post.accountId) : null;
            const ratio = post && base && post.metrics.views != null ? post.metrics.views / base : null;
            return (
              <article
                key={idea.id}
                className={`brick is-${idea.status}${IN_PRODUCTION.includes(idea.status) ? ' is-production' : ''}`}
                style={{ '--chip': pillar?.color ?? 'var(--muted)' } as React.CSSProperties}
                onClick={() => setOpenId(idea.id)}
              >
                <p className="brick-pillar">{pillar?.name ?? t('No pillar')}</p>
                <h3 className="clamp3">
                  <button type="button" className="title-btn" aria-haspopup="dialog">
                    {idea.title}
                  </button>
                </h3>
                {idea.hook && <p className="hook clamp">“{idea.hook}”</p>}
                {post && (
                  <p className="stats">
                    <span>{t('{views} views', { views: fmt(post.metrics.views) })}</span>
                    {ratio != null && (
                      <span className={ratio >= 1.5 ? 'up' : ratio < 0.5 ? 'down' : ''}>{ratio.toFixed(1)}x</span>
                    )}
                  </p>
                )}
                <p className="meta">
                  {idea.trial && (
                    <span className="badge badge-trial">{idea.trialResult === 'promoted'
                        ? t('Test: promoted')
                        : idea.trialResult === 'dropped'
                          ? t('Test: dropped')
                          : t('Test')}</span>
                  )}
                  {idea.script && <span className="badge">{t('Script')}</span>}
                  {idea.referenceUrl && <span className="badge">{t('Reference')}</span>}
                  {idea.plannedFor && idea.status !== 'posted' && (
                    <span className="badge">{t('Planned {date}', { date: fmtDate(idea.plannedFor) })}</span>
                  )}
                </p>
                <footer className="brick-foot">
                  <span className="steps" title={t('Stage: {stage}', { stage: t(STAGE_LABEL[idea.status]) })}>
                    {STAGES.map((status, i) => (
                      <span key={status} className={i <= step ? 'is-on' : ''} />
                    ))}
                    <span className="steps-label">{t(STAGE_LABEL[idea.status])}</span>
                  </span>
                  <span className="card-platforms">
                    {targets.map((platform) => {
                      const info = platformInfo(platform);
                      const done = posted.includes(platform);
                      return (
                        <span
                          key={platform}
                          className={done ? 'is-done' : ''}
                          style={{ '--chip': info.color } as React.CSSProperties}
                          title={
                            done
                              ? t('{platform}: posted', { platform: info.label })
                              : t('{platform}: not posted yet', { platform: info.label })
                          }
                        >
                          <PlatformIcon platform={platform} />
                        </span>
                      );
                    })}
                  </span>
                </footer>
                {!readOnly && next && (
                  <button
                    type="button"
                    className="brick-next"
                    title={t('Move to {stage}', { stage: t(STAGE_LABEL[next]) })}
                    aria-label={t('Move to {stage}', { stage: t(STAGE_LABEL[next]) })}
                    onClick={(e) => {
                      e.stopPropagation();
                      update(idea.id, { status: next });
                    }}
                  >
                    → {t(STAGE_LABEL[next])}
                  </button>
                )}
              </article>
            );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Idea board')}</h1>
          <p className="muted small">{t('Dump anything on top. Click a card to write its hook and script.')}</p>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <section className="dump">
        {!readOnly && (
          <form className="dump-form" onSubmit={dump}>
            <textarea
              aria-label={t('Dump a thought or paste a link')}
              placeholder={t('Dump a thought, a half idea, a whole paragraph, or paste a TikTok / Instagram / YouTube link…')}
              rows={3}
              value={capture}
              onChange={(e) => setCapture(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
              }}
            />
            <div className="dump-actions">
              <Mic onText={(text) => setCapture((current) => addDictation(current, text))} />
              <span className="muted small">{t('⌘ Enter to add')}</span>
              <button type="submit" disabled={!capture.trim()}>
                {t('Add to inbox')}
              </button>
            </div>
          </form>
        )}

        {inbox.length > 0 && (
          <div className="inbox">
            <div className="inbox-head">
              <h2 className="section">{t('Inbox · {count} unsorted', { count: inbox.length })}</h2>
              {!readOnly && <AskClaude prompt="Process my creator dashboard inbox">{t('Sort with Claude')}</AskClaude>}
            </div>
            <div className="notes">
              {inbox.map((idea) => (
                <article key={idea.id} className="note" onClick={() => setOpenId(idea.id)}>
                  <p className="note-text">{idea.notes ?? idea.title}</p>
                  {idea.referenceUrl && (
                    <a
                      className="small"
                      href={idea.referenceUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {idea.referenceUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)} ↗
                    </a>
                  )}
                  {!readOnly && (
                    <footer onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="link" onClick={() => update(idea.id, { status: 'idea' })}>
                        {t('Keep as idea')}
                      </button>
                    </footer>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="pillar-buttons" role="group" aria-label={t('Filter by pillar')}>
        <button type="button" className="pill" aria-pressed={!pillarId} onClick={() => setPillarId('')}>
          {t('All pillars')}
        </button>
        {pillars.items.map((pillar) => (
          <button
            key={pillar.id}
            type="button"
            className="pill"
            style={{ '--chip': pillar.color } as React.CSSProperties}
            aria-pressed={pillarId === pillar.id}
            onClick={() => setPillarId(pillarId === pillar.id ? '' : pillar.id)}
          >
            <span className="pill-dot" aria-hidden="true" />
            {pillar.name}
          </button>
        ))}
        <button
          type="button"
          className="pill pill-test"
          aria-pressed={testsOnly}
          onClick={() => setTestsOnly(!testsOnly)}
        >
          {t('Tests only')}
        </button>
      </div>

      <div className="stage-track" role="group" aria-label={t('Filter by stage')}>
        {STAGES.map((status) => {
          const here = scoped.filter((idea) => idea.status === status);
          return (
            <button
              key={status}
              type="button"
              className={`track-seg${here.length === 0 ? ' is-empty' : ''}`}
              // Width follows the count, so the bottleneck is visible before reading a number.
              style={{ flexGrow: 1 + here.length }}
              aria-pressed={stage === status}
              onClick={() => setStage(stage === status ? '' : status)}
            >
              <span className="track-head">
                <span className="track-n">{here.length}</span>
                <span className="track-label">{t(STAGE_LABEL[status])}</span>
              </span>
              <span className="track-clips" aria-hidden="true">
                {here.map((idea) => (
                  <span
                    key={idea.id}
                    style={
                      {
                        '--chip': pillars.items.find((pillar) => pillar.id === idea.pillarId)?.color ?? 'var(--muted)',
                      } as React.CSSProperties
                    }
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {wall.length === 0 ? (
        ideas.items.length === 0 ? (
          <Empty
            title={t('Your board is empty')}
            action={
              ideas.mode === 'local' && (
                <AskClaude prompt="Fill my idea board from my best posts">{t('Suggest ideas')}</AskClaude>
              )
            }
          >
            {t(
              'Type a thought or paste a link in the box above and it lands in your inbox. Or let Claude draft ideas for each pillar from the posts that worked best for you.',
            )}
          </Empty>
        ) : (
          <Empty>{t('Nothing here with these filters.')}</Empty>
        )
      ) : (
        WALL_GROUPS.map((group) => {
          const cards = wall.filter((idea) => group.stages.includes(idea.status));
          if (cards.length === 0) return null;
          return (
            <section key={group.label} className="wall-group">
              <h2 className="section">
                {t(group.label)} <span className="count">{cards.length}</span>
              </h2>
              <div className="wall">{cards.map(brick)}</div>
            </section>
          );
        })
      )}

      {open && (
        <IdeaPanel
          key={open.id}
          idea={open}
          pillars={pillars.items}
          platforms={platforms}
          linked={linkedOf(open)}
          readOnly={readOnly}
          onSave={(next) => void ideas.save(ideas.items.map((item) => (item.id === next.id ? next : item)))}
          onDelete={() => void ideas.save(ideas.items.filter((item) => item.id !== open.id))}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
