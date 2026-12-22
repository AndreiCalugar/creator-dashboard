import { AskClaude, Avatar, PillarChip, SourceBadge, Sparkline } from '../components';
import { useCollection } from '../data/store';
import type { Account, Idea, Pillar, Post, Snapshot } from '../data/types';
import { t } from '../i18n';
import { daysAgo, fmt, fmtDate } from '../lib';
import { PLATFORMS, platformInfo } from '../platforms';
import { AutoRunHint } from '../queue';
import { Today } from './Today';

export function Overview() {
  const accounts = useCollection<Account>('accounts');
  const snapshots = useCollection<Snapshot>('snapshots');
  const posts = useCollection<Post>('posts');
  const pillars = useCollection<Pillar>('pillars');
  const ideas = useCollection<Idea>('ideas');

  const error =
    accounts.error ?? snapshots.error ?? posts.error ?? pillars.error ?? ideas.error;
  if (error) return <p className="error">{error}</p>;
  if (accounts.loading || snapshots.loading || posts.loading || pillars.loading || ideas.loading) return null;

  const historyOf = (id: string) =>
    snapshots.items.filter((s) => s.accountId === id).sort((a, b) => a.date.localeCompare(b.date));

  const audience = accounts.items.reduce((sum, account) => sum + (historyOf(account.id).at(-1)?.followers ?? 0), 0);
  const week = posts.items.filter((post) => daysAgo(post.publishedAt) <= 7);
  const best = [...week].sort((a, b) => (b.metrics.views ?? 0) - (a.metrics.views ?? 0))[0];
  const bestAccount = best && accounts.items.find((account) => account.id === best.accountId);
  const waiting = ideas.items.filter((idea) => idea.status !== 'posted' && idea.status !== 'inbox').length;
  const running = ideas.items.filter((idea) => idea.trial && idea.status === 'posted' && !idea.trialResult).length;
  const lastSync = snapshots.items.map((s) => s.date).sort().at(-1);

  // First run: each step is done once its data exists, so the list follows what Claude has written.
  const local = accounts.mode === 'local';
  const steps = [
    {
      title: t('Connect your accounts'),
      detail: t('Claude reads each one through vidIQ or Chrome. You sign in yourself; it never sees a password.'),
      done: accounts.items.length > 0,
      prompt: 'Set up my creator dashboard',
      action: t('Connect accounts'),
    },
    {
      title: t('Bring in your posts'),
      detail: t('The first sync pulls your recent posts and follower counts.'),
      done: posts.items.length > 0,
      prompt: 'Sync my creator dashboard',
      action: t('Sync now'),
    },
    {
      title: t('Choose your pillars'),
      detail: t('Claude reads your recent posts and proposes three to five topics. You edit or accept them.'),
      done: pillars.items.length > 0,
      prompt: 'Suggest content pillars for my creator dashboard',
      action: t('Suggest pillars'),
      byHand: { href: '#pillars', label: t('or add them by hand') },
    },
    {
      title: t('Fill the idea board'),
      detail: t('Claude drafts five ideas per pillar from your own best posts.'),
      done: ideas.items.length > 0,
      prompt: 'Fill my idea board from my best posts',
      action: t('Suggest ideas'),
      byHand: { href: '#ideas', label: t('or write your own') },
    },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const next = steps.findIndex((step) => !step.done);
  const fresh = local && accounts.items.length === 0;

  // One sentence with a link in the middle: the translation places {link} where it reads best.
  const noPillars = t('No pillars yet. {link} to see how the week splits between them.').split('{link}');

  const connected = new Set(accounts.items.map((account) => account.platform));
  const available = PLATFORMS.filter((platform) => !connected.has(platform.id));

  return (
    <>
      <div className="page-head">
        <h1>{t('Overview')}</h1>
        <div className="inline">
          {lastSync ? t('Last synced {date}', { date: fmtDate(lastSync) }) : t('Not synced yet')}
          <AskClaude prompt="Sync my creator dashboard">{t('Sync now')}</AskClaude>
        </div>
      </div>

      {local && next !== -1 && (
        <section className="setup" aria-label={t('Get set up')}>
          <header>
            <h2>{fresh ? t('Start with your accounts') : t('Finish setting up')}</h2>
            <span className="setup-count">
              {t('{done} of {total} done', { done: doneCount, total: steps.length })}
            </span>
          </header>
          <p className="muted">
            {t(
              'Each button adds a request for Claude and copies one line. Paste that line into Claude with this folder open, and this list updates as Claude works.',
            )}
          </p>
          <AutoRunHint />
          <ol>
            {steps.map((step, index) => (
              <li key={step.title} className={step.done ? 'is-done' : index === next ? 'is-next' : undefined}>
                <span className="setup-mark" aria-hidden="true">
                  {step.done ? '✓' : index + 1}
                </span>
                <div className="grow">
                  <p className="setup-title">
                    {step.title}
                    {step.done && <span className="visually-hidden"> {t('(done)')}</span>}
                  </p>
                  <p className="muted small">{step.detail}</p>
                </div>
                {index === next && (
                  <div className="setup-act">
                    <AskClaude prompt={step.prompt}>{step.action}</AskClaude>
                    {step.byHand && (
                      <a className="small" href={step.byHand.href}>
                        {step.byHand.label}
                      </a>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {!fresh && (
      <div className="stats-row">
        <div className="stat">
          <p className="big">{fmt(audience)}</p>
          <p className="muted">{t('total audience')}</p>
        </div>
        <div className="stat">
          <p className="big">{week.length}</p>
          <p className="muted">{t('posts in the last 7 days, all accounts')}</p>
        </div>
        <div className="stat">
          <p className="big">{waiting}</p>
          <p className="muted">{t('ideas waiting')}</p>
        </div>
        <div className="stat">
          <p className="big">{running}</p>
          <p className="muted">{t('tests running')}</p>
        </div>
      </div>
      )}

      {accounts.items.length > 0 && <h2 className="section">{t('Your accounts')}</h2>}
      <div className="tiles">
        {accounts.items.map((account) => {
          const info = platformInfo(account.platform);
          const history = historyOf(account.id);
          const latest = history.at(-1);
          const delta = latest && history.length > 1 ? latest.followers - history[0].followers : null;
          const weekPosts = week.filter((post) => post.accountId === account.id).length;
          return (
            <section key={account.id} className="tile">
              <header>
                <div className="who">
                  <Avatar account={account} info={info} />
                  <div>
                    <p className="platform">{info.label}</p>
                    <p className="handle">
                      {account.url ? (
                        <a href={account.url} target="_blank" rel="noreferrer">
                          {account.handle}
                        </a>
                      ) : (
                        account.handle
                      )}
                    </p>
                  </div>
                </div>
                <SourceBadge source={latest?.source ?? account.source} />
              </header>
              <p className="big">{fmt(latest?.followers)}</p>
              <p className="muted">
                {t('followers')}
                {delta != null && (
                  <span className={delta >= 0 ? 'up' : 'down'}>
                    {' '}
                    {t('{delta} since {date}', {
                      delta: `${delta >= 0 ? '+' : ''}${fmt(delta)}`,
                      date: fmtDate(history[0].date),
                    })}
                  </span>
                )}
              </p>
              <Sparkline values={history.map((s) => s.followers)} />
              <p className="muted small">
                {weekPosts === 1 ? t('1 post this week') : t('{count} posts this week', { count: weekPosts })} ·{' '}
                {latest ? t('synced {date}', { date: fmtDate(latest.date) }) : t('not synced yet')}
              </p>
            </section>
          );
        })}
      </div>

      {next === -1 && (
        <Today
          ideas={ideas.items}
          pillars={pillars.items}
          posts={posts.items}
          accounts={accounts.items}
          lastSync={lastSync}
          canAsk={local}
        />
      )}

      {available.length > 0 && (
        <>
          <h2 className="section">{fresh ? t('Platforms you can connect') : t('Connect more')}</h2>
          <p className="muted section-note">
            {t(
              'Claude connects accounts for you. Pick the ones you want, then paste the copied line into Claude. It checks how it can read each account and adds it here.',
            )}
          </p>
          <div className="connect">
            {available.map((info) => (
              <div key={info.id} className="connect-card">
                <Avatar info={info} />
                <div className="grow">
                  <p className="platform">{info.label}</p>
                  <p className="muted small">{t('Read through {via}', { via: t(info.via) })}</p>
                </div>
                {accounts.mode === 'local' && (
                  <AskClaude prompt={`Connect my ${info.label} account to the creator dashboard`}>{t('Connect')}</AskClaude>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {!fresh && (
      <div className="two-col">
        <section>
          <h2 className="section">{t('Best post this week')}</h2>
          {best ? (
            <div className="tile">
              <p className="post-title">
                {best.url ? (
                  <a href={best.url} target="_blank" rel="noreferrer">
                    {best.title}
                  </a>
                ) : (
                  best.title
                )}
              </p>
              <p className="meta">
                <PillarChip pillar={pillars.items.find((pillar) => pillar.id === best.pillarId)} />
                <span className="muted small">
                  {bestAccount ? platformInfo(bestAccount.platform).label : ''} · {fmtDate(best.publishedAt)}
                </span>
              </p>
              <p className="stats">
                <span>{t('{count} views', { count: fmt(best.metrics.views) })}</span>
                <span>{t('{count} likes', { count: fmt(best.metrics.likes) })}</span>
                <span>{t('{count} comments', { count: fmt(best.metrics.comments) })}</span>
                <span>{t('{count} shares', { count: fmt(best.metrics.shares) })}</span>
              </p>
            </div>
          ) : (
            <p className="empty">{t('Nothing posted in the last 7 days. The next sync adds new posts here.')}</p>
          )}
        </section>

        <section>
          <h2 className="section">{t('Pillars this week')}</h2>
          <div className="tile">
            {pillars.items.length === 0 && (
              <p className="muted">
                {noPillars[0]}
                <a href="#pillars">{t('Add your pillars')}</a>
                {noPillars[1]}
              </p>
            )}
            {pillars.items.map((pillar) => {
              // Cross-posts would count twice, so use the busiest account.
              const perAccount = new Map<string, number>();
              for (const post of week) {
                if (post.pillarId === pillar.id) {
                  perAccount.set(post.accountId, (perAccount.get(post.accountId) ?? 0) + 1);
                }
              }
              const done = Math.max(0, ...perAccount.values());
              const share = pillar.targetPerWeek ? Math.min(1, done / pillar.targetPerWeek) : 1;
              return (
                <div key={pillar.id} className="progress" style={{ '--chip': pillar.color } as React.CSSProperties}>
                  <div className="progress-head">
                    <span>{pillar.name}</span>
                    <span className="muted">
                      {done} / {pillar.targetPerWeek}
                    </span>
                  </div>
                  <div className="track">
                    <div className="fill" style={{ width: `${share * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      )}
    </>
  );
}
