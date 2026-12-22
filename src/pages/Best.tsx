import { useState } from 'react';
import { AskClaude, Empty, PillarChip } from '../components';
import { useCollection } from '../data/store';
import type { Account, Pillar, Post } from '../data/types';
import { t } from '../i18n';
import { daysAgo, fmt, fmtDate, median, medianViewsByAccount } from '../lib';
import { PlatformIcon } from '../PlatformIcon';
import { platformInfo } from '../platforms';
import { PostDetails, ratioOf } from './Week';

const STEP = 10;

/** The posts that beat their account's usual by the most: what to make more of. */
export function Best() {
  const accounts = useCollection<Account>('accounts');
  const posts = useCollection<Post>('posts');
  const pillars = useCollection<Pillar>('pillars');
  const [pillarId, setPillarId] = useState('');
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [shown, setShown] = useState(STEP);
  const [openId, setOpenId] = useState<string | null>(null);

  const error = accounts.error ?? posts.error ?? pillars.error;
  if (error) return <p className="error">{error}</p>;
  if (accounts.loading || posts.loading) return null;
  if (posts.items.length === 0) {
    return (
      <>
        <div className="page-head">
          <h1>{t('Best posts')}</h1>
        </div>
        <Empty
          title={t('No posts to rank yet')}
          action={
            accounts.items.length > 0 ? (
              <AskClaude prompt="Sync my creator dashboard">{t('Sync now')}</AskClaude>
            ) : (
              <a href="#overview">{t('Connect an account first')}</a>
            )
          }
        >
          {t(
            'This page ranks every post against the usual views of its own account, so you can see what to make more of. It fills in after the first sync.',
          )}
        </Empty>
      </>
    );
  }

  const medians = medianViewsByAccount(posts.items);
  // A post needs a full day of views before the comparison is fair.
  const ranked = posts.items
    .filter((post) => daysAgo(post.publishedAt) >= 1)
    .map((post) => ({ post, ratio: ratioOf(post, medians) }))
    .filter((row): row is { post: Post; ratio: number } => row.ratio != null)
    .sort((a, b) => b.ratio - a.ratio);

  const list = ranked.filter(
    ({ post }) => (!pillarId || post.pillarId === pillarId) && (accountIds.length === 0 || accountIds.includes(post.accountId)),
  );

  const groups = new Map<string, Post[]>();
  for (const post of posts.items) {
    const key = post.contentId ?? post.id;
    groups.set(key, [...(groups.get(key) ?? []), post]);
  }
  const groupOf = (post: Post) =>
    [...(groups.get(post.contentId ?? post.id) ?? [post])].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  const thumbOf = (post: Post) => post.thumbnail ?? groupOf(post).find((sibling) => sibling.thumbnail)?.thumbnail;
  const openPost = posts.items.find((post) => post.id === openId);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Best posts')}</h1>
          <p className="muted small">{t('Ranked by views against the median of the same account.')}</p>
        </div>
        <div className="filters">
          <div className="inline" role="group" aria-label={t('Filter by platform')}>
            {t('Filter by platform')}
            <span className="platform-filter">
              {accounts.items.map((account) => {
                const info = platformInfo(account.platform);
                const on = accountIds.includes(account.id);
                return (
                  <button
                    key={account.id}
                    type="button"
                    className="platform-toggle"
                    style={{ '--chip': info.color } as React.CSSProperties}
                    aria-pressed={on}
                    aria-label={info.label}
                    title={info.label}
                    onClick={() => {
                      setAccountIds(on ? accountIds.filter((id) => id !== account.id) : [...accountIds, account.id]);
                      setShown(STEP);
                    }}
                  >
                    <PlatformIcon platform={account.platform} />
                  </button>
                );
              })}
              {accountIds.length > 0 && (
                <button type="button" className="link" onClick={() => setAccountIds([])}>
                  {t('Show all')}
                </button>
              )}
            </span>
          </div>
        </div>
      </div>

      {pillars.items.length > 0 && (
        <div className="stats-row pillar-scores">
          {pillars.items.map((pillar) => {
            const mine = ranked.filter(({ post }) => post.pillarId === pillar.id);
            const typical = median(mine.map((row) => row.ratio));
            return (
              <button
                key={pillar.id}
                type="button"
                className="stat pillar-score"
                aria-pressed={pillarId === pillar.id}
                onClick={() => {
                  setPillarId(pillarId === pillar.id ? '' : pillar.id);
                  setShown(STEP);
                }}
              >
                <PillarChip pillar={pillar} />
                <p className="verdict-n">{typical == null ? '—' : `${typical.toFixed(1)}x`}</p>
                <p className="muted small">
                  {mine.length === 1
                    ? t('typical post, from 1 post')
                    : t('typical post, from {count} posts', { count: mine.length })}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {list.length === 0 ? (
        <Empty>{t('No posts match these filters yet.')}</Empty>
      ) : (
        <ol className="best">
          {list.slice(0, shown).map(({ post, ratio }, i) => {
            const account = accounts.items.find((candidate) => candidate.id === post.accountId);
            const info = account ? platformInfo(account.platform) : null;
            const thumb = thumbOf(post);
            return (
              <li key={post.id}>
                <button type="button" className="best-row" aria-haspopup="dialog" onClick={() => setOpenId(post.id)}>
                  <span className="best-rank">{i + 1}</span>
                  <span className="best-thumb" style={{ '--chip': info?.color } as React.CSSProperties}>
                    {thumb ? (
                      <img src={`/api/thumbs/${encodeURIComponent(thumb)}`} alt="" />
                    ) : (
                      account && <PlatformIcon platform={account.platform} />
                    )}
                  </span>
                  <span className="best-main">
                    <span className="best-title clamp">{post.title}</span>
                    <span className="best-meta muted small">
                      {account && <PlatformIcon platform={account.platform} />} {info?.label}
                      {post.trial ? ` ${t('trial')}` : ''} · {fmtDate(post.publishedAt)}
                      <PillarChip pillar={pillars.items.find((pillar) => pillar.id === post.pillarId)} />
                    </span>
                  </span>
                  <span className="best-views">
                    {fmt(post.metrics.views)}
                    <span className="muted small"> {t('views')}</span>
                  </span>
                  <span className={`best-ratio ${ratio >= 1.5 ? 'up' : ratio < 0.5 ? 'down' : ''}`}>
                    {ratio.toFixed(1)}x
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {list.length > shown && (
        <button type="button" className="more" onClick={() => setShown(shown + STEP)}>
          {t('Show {count} more of {total}', { count: Math.min(STEP, list.length - shown), total: list.length })}
        </button>
      )}

      {openPost && (
        <PostDetails
          key={openPost.id}
          group={groupOf(openPost)}
          startId={openPost.id}
          accounts={accounts.items}
          pillar={pillars.items.find((pillar) => pillar.id === openPost.pillarId)}
          thumbnail={thumbOf(openPost)}
          medians={medians}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
