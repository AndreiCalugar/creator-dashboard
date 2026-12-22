import { useState } from 'react';
import { AskClaude, Empty } from '../components';
import { useCollection } from '../data/store';
import type { Account, Idea, Pillar, Platform, Post } from '../data/types';
import { t } from '../i18n';
import { PlatformIcon } from '../PlatformIcon';
import { platformInfo } from '../platforms';
import { daysAgo, median, medianViewsByAccount, uid } from '../lib';

const COLORS = ['#f59e0b', '#38bdf8', '#a78bfa', '#34d399', '#fb7185', '#facc15'];

export function Pillars() {
  const pillars = useCollection<Pillar>('pillars');
  const ideas = useCollection<Idea>('ideas');
  const posts = useCollection<Post>('posts');
  const accounts = useCollection<Account>('accounts');
  const [name, setName] = useState('');
  const [target, setTarget] = useState(1);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const readOnly = pillars.mode !== 'local';
  const error = pillars.error ?? ideas.error ?? posts.error;

  function addPillar(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const pillar: Pillar = {
      id: uid(),
      name: name.trim(),
      color: COLORS[pillars.items.length % COLORS.length],
      targetPerWeek: Math.max(0, target),
    };
    void pillars.save([...pillars.items, pillar]);
    setName('');
    setTarget(1);
  }

  function addIdea(e: React.FormEvent, pillarId: string) {
    e.preventDefault();
    const title = (drafts[pillarId] ?? '').trim();
    if (!title) return;
    const idea: Idea = {
      id: uid(),
      title,
      pillarId,
      status: 'idea',
      origin: 'own',
      createdAt: new Date().toISOString(),
    };
    void ideas.save([idea, ...ideas.items]);
    setDrafts({ ...drafts, [pillarId]: '' });
  }

  const connected = [...new Set(accounts.items.map((account) => account.platform))];
  // How each post did against its own account's median, for posts with at least a day of views.
  const medians = medianViewsByAccount(posts.items);
  const scored = posts.items.flatMap((post) => {
    const base = medians.get(post.accountId);
    return base && post.metrics.views != null && daysAgo(post.publishedAt) >= 1
      ? [{ post, ratio: post.metrics.views / base }]
      : [];
  });
  const togglePlatform = (pillar: Pillar, platform: Platform) => {
    const current = pillar.platforms ?? [];
    const next = current.includes(platform) ? current.filter((p) => p !== platform) : [...current, platform];
    void pillars.save(pillars.items.map((item) => (item.id === pillar.id ? { ...item, platforms: next } : item)));
  };

  return (
    <>
      <div className="page-head">
        <h1>{t('Content pillars')}</h1>
      </div>

      {error && <p className="error">{error}</p>}

      {!readOnly && (
        <form className="add" onSubmit={addPillar}>
          <input
            aria-label={t('New pillar')}
            placeholder={t('New pillar')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <label className="inline">
            {t('Posts per week')}
            <input
              type="number"
              min={0}
              max={21}
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
            />
          </label>
          <button type="submit">{t('Add pillar')}</button>
        </form>
      )}

      {!pillars.loading && pillars.items.length === 0 && (
        <Empty
          title={t('No pillars yet')}
          action={
            pillars.mode === 'local' && (
              <AskClaude prompt="Suggest content pillars for my creator dashboard">{t('Suggest pillars')}</AskClaude>
            )
          }
        >
          {t(
            'Pillars are the three to five topics you keep coming back to. Every idea and post belongs to one, and each has a weekly target. Add one above, or let Claude propose them from your recent posts.',
          )}
        </Empty>
      )}

      <div className="pillars">
        {pillars.items.map((pillar) => {
          const backlog = ideas.items.filter((idea) => idea.pillarId === pillar.id && idea.status !== 'posted' && idea.status !== 'inbox');
          // The same video is often cross-posted, so count per account and take the busiest one.
          const perAccount = new Map<string, number>();
          for (const post of posts.items) {
            if (post.pillarId === pillar.id && daysAgo(post.publishedAt) <= 7) {
              perAccount.set(post.accountId, (perAccount.get(post.accountId) ?? 0) + 1);
            }
          }
          const lastWeek = Math.max(0, ...perAccount.values());
          const typical = median(scored.filter(({ post }) => post.pillarId === pillar.id).map((row) => row.ratio));
          const long = (pillar.description?.length ?? 0) > 110;
          const shownIdeas = open[pillar.id] ? backlog : backlog.slice(0, 4);
          return (
            <section key={pillar.id} className="pillar" style={{ '--chip': pillar.color } as React.CSSProperties}>
              <header>
                <h2>{pillar.name}</h2>
                {pillar.description && (
                  <p className={long && !open[pillar.id] ? 'muted pillar-desc is-clamped' : 'muted pillar-desc'}>
                    {pillar.description}
                  </p>
                )}
              </header>
              <dl className="pillar-stats">
                <div>
                  <dt>{t('Posted, last 7 days')}</dt>
                  <dd className={lastWeek >= pillar.targetPerWeek ? 'up' : ''}>
                    {lastWeek} / {pillar.targetPerWeek}
                  </dd>
                </div>
                <div>
                  <dt>{t('Ideas waiting')}</dt>
                  <dd>{backlog.length}</dd>
                </div>
                <div>
                  <dt>{t('Typical post')}</dt>
                  <dd className={typical != null && typical >= 1.5 ? 'up' : ''}>
                    {typical == null ? '—' : `${typical.toFixed(1)}x`}
                  </dd>
                </div>
              </dl>
              <div className="pillar-platforms">
                <span className="muted small">{t('Goes on')}</span>
                <span className="platform-filter" role="group" aria-label={t('Platforms for {pillar}', { pillar: pillar.name })}>
                  {connected.map((platform) => {
                    const info = platformInfo(platform);
                    return (
                      <button
                        key={platform}
                        type="button"
                        className="platform-toggle"
                        style={{ '--chip': info.color } as React.CSSProperties}
                        aria-pressed={pillar.platforms?.includes(platform) ?? false}
                        aria-label={info.label}
                        title={info.label}
                        disabled={readOnly}
                        onClick={() => togglePlatform(pillar, platform)}
                      >
                        <PlatformIcon platform={platform} />
                      </button>
                    );
                  })}
                </span>
              </div>
              <ul className="idea-list">
                {shownIdeas.map((idea) => (
                  <li key={idea.id}>
                    <span>{idea.title}</span>
                    {idea.status !== 'idea' && <span className="badge">{t(idea.status)}</span>}
                  </li>
                ))}
              </ul>
              {(long || backlog.length > 4) && (
                <button
                  type="button"
                  className="link small"
                  onClick={() => setOpen({ ...open, [pillar.id]: !open[pillar.id] })}
                >
                  {open[pillar.id]
                    ? t('Show less')
                    : backlog.length > 4
                      ? t('Show all {count} ideas', { count: backlog.length })
                      : t('Show more')}
                </button>
              )}
              {!readOnly && (
                <form className="add add-small" onSubmit={(e) => addIdea(e, pillar.id)}>
                  <input
                    aria-label={t('New idea for {pillar}', { pillar: pillar.name })}
                    placeholder={t('Add an idea')}
                    value={drafts[pillar.id] ?? ''}
                    onChange={(e) => setDrafts({ ...drafts, [pillar.id]: e.target.value })}
                  />
                  <button type="submit">{t('Add')}</button>
                </form>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
