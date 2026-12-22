import { useEffect, useRef, useState } from 'react';
import { AskClaude, Avatar, Empty, PillarChip, SourceBadge, Sparkline } from '../components';
import { PlatformIcon } from '../PlatformIcon';
import { useCollection } from '../data/store';
import type { Account, Idea, Pillar, Post } from '../data/types';
import { postedOf, targetsOf } from './Pipeline';
import { daysAgo, fmt, fmtDate, medianViewsByAccount, weekStart } from '../lib';
import { platformInfo } from '../platforms';

const DAY = 86_400_000;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Medians = Map<string, number | null>;

export function ratioOf(post: Post, medians: Medians): number | null {
  const base = medians.get(post.accountId);
  return base && post.metrics.views != null ? post.metrics.views / base : null;
}

/** The headline of a card: how the post did against that account's usual. */
function Verdict({ post, medians, where }: { post: Post; medians: Medians; where?: string }) {
  const ratio = ratioOf(post, medians);
  if (daysAgo(post.publishedAt) < 1) {
    return (
      <p className="verdict">
        <span className="verdict-n muted">New</span>
        <span className="muted small">posted less than a day ago</span>
      </p>
    );
  }
  if (ratio == null) return null;
  const tone = ratio >= 1.5 ? 'up' : ratio < 0.5 ? 'down' : '';
  return (
    <p className="verdict">
      <span className={`verdict-n ${tone}`}>{ratio.toFixed(1)}x</span>
      <span className="muted small">your median{where ? ` on ${where}` : ''}</span>
    </p>
  );
}

function Thumb({ post, fallback, pillar }: { post: Post; fallback?: string; pillar?: Pillar }) {
  const [failed, setFailed] = useState(false);
  const file = post.thumbnail ?? fallback;
  return (
    <div className="thumb">
      {file && !failed ? (
        <img src={`/api/thumbs/${encodeURIComponent(file)}`} alt="" onError={() => setFailed(true)} />
      ) : (
        <p className="thumb-text">{post.title}</p>
      )}
      <div className="thumb-tags">
        <PillarChip pillar={pillar} />
        {post.trial && <span className="badge badge-trial">Trial</span>}
      </div>
    </div>
  );
}

/** The card's title. Clicking it (or anywhere on the card) opens the details panel. */
function Title({ post }: { post: Post }) {
  return (
    <h3>
      <button type="button" className="title-btn clamp" aria-haspopup="dialog">
        {post.title}
      </button>
    </h3>
  );
}

function engagementOf(post: Post): number | null {
  const { views, likes, comments, shares, saves } = post.metrics;
  if (!views) return null;
  return ((likes ?? 0) + (comments ?? 0) + (shares ?? 0) + (saves ?? 0)) / views;
}

interface DetailsProps {
  group: Post[];
  startId: string;
  accounts: Account[];
  pillar?: Pillar;
  thumbnail?: string;
  medians: Medians;
  onClose: () => void;
}

/** Everything the dashboard knows about one piece of content, across the platforms it went out on. */
export function PostDetails({ group, startId, accounts, pillar, thumbnail, medians, onClose }: DetailsProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [focusId, setFocusId] = useState(startId);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  const focus = group.find((post) => post.id === focusId) ?? group[0];
  const accountOf = (post: Post) => accounts.find((account) => account.id === post.accountId);
  const focusAccount = accountOf(focus);
  const focusLabel = focusAccount ? platformInfo(focusAccount.platform).label : '';
  const history = focus.history ?? [];

  return (
    <dialog
      ref={ref}
      className="details"
      aria-label="Post details"
      onClose={onClose}
      onClick={(event) => event.target === ref.current && ref.current?.close()}
    >
      <div className="details-grid">
        <Thumb post={focus} fallback={thumbnail} pillar={pillar} />
        <div className="details-main">
          <div className="details-head">
            <p className="muted small">
              {focusLabel}
              {focus.trial ? ' trial reel' : ''} · posted {fmtDate(focus.publishedAt)}
            </p>
            <button type="button" className="link" onClick={() => ref.current?.close()}>
              Close
            </button>
          </div>
          <h2 className="details-title">{focus.title}</h2>
          <Verdict post={focus} medians={medians} where={focusLabel} />

          <div className="metric-grid">
            {(
              [
                ['Views', fmt(focus.metrics.views)],
                ['Likes', fmt(focus.metrics.likes)],
                ['Comments', fmt(focus.metrics.comments)],
                ['Shares', fmt(focus.metrics.shares)],
                ['Saves', fmt(focus.metrics.saves)],
                ['Engagement', engagementOf(focus) == null ? '—' : `${(engagementOf(focus)! * 100).toFixed(1)}%`],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="metric">
                <p className="metric-n">{value}</p>
                <p className="muted small">{label}</p>
              </div>
            ))}
          </div>

          <h3 className="details-sub">Views over time</h3>
          {history.length >= 2 ? (
            <>
              <Sparkline values={history.map((h) => h.views ?? 0)} />
              <p className="muted small">
                {fmt(history[0].views)} on {fmtDate(history[0].date)} → {fmt(history[history.length - 1].views)} on{' '}
                {fmtDate(history[history.length - 1].date)}
              </p>
            </>
          ) : (
            <p className="muted small">The growth line appears after the second daily sync.</p>
          )}

          <h3 className="details-sub">{group.length > 1 ? 'Where it went out' : 'Open it'}</h3>
          <ul className="outlets">
            {group.map((post) => {
              const account = accountOf(post);
              if (!account) return null;
              const info = platformInfo(account.platform);
              const ratio = ratioOf(post, medians);
              return (
                <li key={post.id} className={post.id === focus.id ? 'is-focus' : ''}>
                  <button
                    type="button"
                    className="outlet"
                    aria-pressed={post.id === focus.id}
                    onClick={() => setFocusId(post.id)}
                  >
                    <span className="outlet-icon" style={{ '--chip': info.color } as React.CSSProperties}>
                      <PlatformIcon platform={account.platform} />
                    </span>
                    <span className="outlet-name">
                      {info.label}
                      {post.trial && <span className="muted"> trial</span>}
                    </span>
                    <span className="outlet-n">{fmt(post.metrics.views)} views</span>
                    <span className={`outlet-n ${ratio != null && ratio >= 1.5 ? 'up' : 'muted'}`}>
                      {ratio == null ? '—' : `${ratio.toFixed(1)}x`}
                    </span>
                  </button>
                  {post.url && (
                    <a className="outlet-open" href={post.url} target="_blank" rel="noreferrer">
                      Open on {info.label} ↗
                    </a>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="muted small details-foot">
            <SourceBadge source={focus.source} /> Last synced {fmtDate(focus.syncedAt)}. Watch time, skip rate and
            audience details stay in {focusLabel}'s own insights.
          </p>
        </div>
      </div>
    </dialog>
  );
}

export function Week() {
  const accounts = useCollection<Account>('accounts');
  const posts = useCollection<Post>('posts');
  const pillars = useCollection<Pillar>('pillars');
  const ideas = useCollection<Idea>('ideas');
  const [offset, setOffset] = useState(0);
  const [mode, setMode] = useState<'video' | 'platform'>('video');
  const [openId, setOpenId] = useState<string | null>(null);

  const error = accounts.error ?? posts.error ?? pillars.error;
  if (error) return <p className="error">{error}</p>;
  if (accounts.loading || posts.loading) return null;

  const start = weekStart(new Date(), offset).getTime();
  const end = start + 7 * DAY;
  const inWeek = (iso: string) => {
    const time = new Date(iso).getTime();
    return time >= start && time < end;
  };

  const medians = medianViewsByAccount(posts.items);
  const accountOf = (post: Post) => accounts.items.find((account) => account.id === post.accountId);
  const pillarOf = (post: Post) => pillars.items.find((pillar) => pillar.id === post.pillarId);
  const labelOf = (post: Post) => {
    const account = accountOf(post);
    return account ? platformInfo(account.platform).label : '';
  };

  // One group per piece of content. Cross-posts share a contentId; a group belongs
  // to the week its first post went out, and brings its later cross-posts with it.
  const groups = new Map<string, Post[]>();
  for (const post of posts.items) {
    const key = post.contentId ?? post.id;
    groups.set(key, [...(groups.get(key) ?? []), post]);
  }
  const videos = [...groups.values()]
    .map((group) => [...group].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt)))
    .filter((group) => inWeek(group[0].publishedAt))
    .sort((a, b) => b[0].publishedAt.localeCompare(a[0].publishedAt));

  const weekPosts = posts.items
    .filter((post) => inWeek(post.publishedAt))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const thumbOfGroup = (post: Post) =>
    groups.get(post.contentId ?? post.id)?.find((sibling) => sibling.thumbnail)?.thumbnail;

  const openPost = posts.items.find((post) => post.id === openId);
  const openGroup = openPost
    ? [...(groups.get(openPost.contentId ?? openPost.id) ?? [openPost])].sort((a, b) =>
        a.publishedAt.localeCompare(b.publishedAt),
      )
    : null;
  const accountIndex = (post: Post) => accounts.items.findIndex((account) => account.id === post.accountId);

  const totalViews = weekPosts.reduce((sum, post) => sum + (post.metrics.views ?? 0), 0);
  const range = `${fmtDate(new Date(start).toISOString())} – ${fmtDate(new Date(end - DAY).toISOString())}`;
  const today = new Date().setHours(0, 0, 0, 0);

  return (
    <>
      <div className="page-head">
        <div className="week-nav">
          <button type="button" aria-label="Previous week" onClick={() => setOffset(offset - 1)}>
            ‹
          </button>
          <h1>{offset === 0 ? 'This week' : offset === -1 ? 'Last week' : 'Week of'}</h1>
          <span className="muted">{range}</span>
          <button type="button" aria-label="Next week" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}>
            ›
          </button>
          {offset !== 0 && (
            <button type="button" className="link" onClick={() => setOffset(0)}>
              Back to this week
            </button>
          )}
        </div>
        <div className="segmented" role="group" aria-label="Group posts">
          <button type="button" aria-pressed={mode === 'video'} onClick={() => setMode('video')}>
            By video
          </button>
          <button type="button" aria-pressed={mode === 'platform'} onClick={() => setMode('platform')}>
            By platform
          </button>
        </div>
      </div>

      <div className="week-strip">
        {DAYS.map((name, i) => {
          const dayStart = start + i * DAY;
          const dayPosts = weekPosts
            .filter((post) => {
              const time = new Date(post.publishedAt).getTime();
              return time >= dayStart && time < dayStart + DAY;
            })
            .sort((a, b) => accountIndex(a) - accountIndex(b) || a.publishedAt.localeCompare(b.publishedAt));
          // A thread (several posts of one piece of content on one account) shows as one icon with a count.
          const parts = new Map<string, number>();
          for (const post of dayPosts) {
            const key = `${post.accountId}:${post.contentId ?? post.id}`;
            parts.set(key, (parts.get(key) ?? 0) + 1);
          }
          const seen = new Set<string>();
          const day = new Date(dayStart);
          const dayKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
          // Ideas planned for this day, one faded icon per platform they have not gone out on yet.
          const planned = ideas.items
            .filter((idea) => idea.plannedFor === dayKey)
            .flatMap((idea) => {
              const done = postedOf(idea, posts.items, accounts.items);
              const left = targetsOf(idea, pillars.items).filter((platform) => !done.includes(platform));
              if (idea.status === 'posted' && left.length === 0) return [];
              return (left.length ? left : (['other'] as const)).map((platform) => ({ idea, platform }));
            });
          return (
            <div key={name} className={`day${dayStart === today ? ' is-today' : ''}${dayStart > today ? ' is-future' : ''}`}>
              <p className="day-name">
                {name} <span className="muted">{new Date(dayStart).getDate()}</span>
              </p>
              <div className="day-icons">
                {dayPosts.map((post) => {
                  const account = accountOf(post);
                  const key = `${post.accountId}:${post.contentId ?? post.id}`;
                  if (!account || seen.has(key)) return null;
                  seen.add(key);
                  const count = parts.get(key) ?? 1;
                  const info = platformInfo(account.platform);
                  const label = `${info.label}${post.trial ? ' trial reel' : ''}${count > 1 ? `, ${count} posts` : ''}: ${post.title}`;
                  return (
                    <button
                      key={post.id}
                      type="button"
                      className={`day-icon${post.trial ? ' is-trial' : ''}`}
                      style={{ '--chip': info.color } as React.CSSProperties}
                      title={label}
                      aria-label={label}
                      onClick={() => setOpenId(post.id)}
                    >
                      <PlatformIcon platform={account.platform} />
                      {count > 1 && <span className="day-count">{count}</span>}
                    </button>
                  );
                })}
                {planned.map(({ idea, platform }) => {
                  const info = platformInfo(platform);
                  const label = `Planned${platform === 'other' ? '' : ` for ${info.label}`}: ${idea.title}`;
                  return (
                    <a
                      key={`${idea.id}:${platform}`}
                      href="#ideas"
                      className="day-icon is-planned"
                      style={{ '--chip': info.color } as React.CSSProperties}
                      title={label}
                      aria-label={label}
                    >
                      <PlatformIcon platform={platform} />
                    </a>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <p className="muted week-sum">
        {videos.length} {videos.length === 1 ? 'video' : 'videos'} · {weekPosts.length} posts across{' '}
        {new Set(weekPosts.map((post) => post.accountId)).size} platforms · {fmt(totalViews)} views so far
        <span className="legend">
          {weekPosts.some((post) => post.trial) && 'Dashed ring = trial reel'}
          {ideas.items.some((idea) => idea.plannedFor && idea.status !== 'posted') && ' · Faded = planned'}
        </span>
      </p>

      {weekPosts.length === 0 &&
        videos.length === 0 &&
        (posts.items.length === 0 ? (
          <Empty
            title="No posts yet"
            action={
              accounts.items.length > 0 ? (
                <AskClaude prompt="Sync my creator dashboard">Sync now</AskClaude>
              ) : (
                <a href="#overview">Connect an account first</a>
              )
            }
          >
            Each week shows what you posted, where it went out and how it did against your usual views. It
            fills in after the first sync.
          </Empty>
        ) : (
          <Empty title="Nothing was posted in this week" action={<a href="#ideas">Open the idea board</a>}>
            Give an idea a planned day and it shows up here as a faded icon until it is posted.
          </Empty>
        ))}

      {mode === 'video' && (
        <div className="cards">
          {videos.map((group) => {
            // Lead with the platform where it got the most views.
            const lead = [...group].sort((a, b) => (b.metrics.views ?? 0) - (a.metrics.views ?? 0))[0];
            return (
              <article key={group[0].id} className="post-card" onClick={() => setOpenId(lead.id)}>
                <Thumb post={group[0]} fallback={thumbOfGroup(group[0])} pillar={pillarOf(group[0])} />
                <div className="post-body">
                  <Title post={group[0]} />
                  <p className="muted small">{fmtDate(group[0].publishedAt)}</p>
                  <Verdict post={lead} medians={medians} where={group.length > 1 ? labelOf(lead) : undefined} />
                  <Sparkline values={(lead.history ?? []).map((h) => h.views ?? 0)} />
                  <table className="rows">
                    <tbody>
                      {group.map((post) => {
                        const ratio = ratioOf(post, medians);
                        return (
                          <tr key={post.id}>
                            <td>
                              <span className="row-icon">
                                <PlatformIcon platform={accountOf(post)?.platform ?? 'other'} />
                              </span>
                              {labelOf(post)}
                              {post.trial && <span className="muted"> trial</span>}
                            </td>
                            <td className="num">{fmt(post.metrics.views)}</td>
                            <td className={`num ${ratio != null && ratio >= 1.5 ? 'up' : 'muted'}`}>
                              {ratio == null ? '—' : `${ratio.toFixed(1)}x`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {mode === 'platform' &&
        accounts.items.map((account) => {
          const mine = weekPosts.filter((post) => post.accountId === account.id);
          if (mine.length === 0) return null;
          const info = platformInfo(account.platform);
          const trialsHere = mine.filter((post) => post.trial);
          const regular = mine.filter((post) => !post.trial);
          const noun = account.platform === 'instagram' ? 'Reels' : 'Posts';
          const branches = [
            { label: noun, items: regular },
            { label: 'Trial reels', items: trialsHere },
          ].filter((branch) => branch.items.length > 0);
          return (
            <section key={account.id} className="lane">
              <header className="who">
                <Avatar account={account} info={info} />
                <div>
                  <p className="platform">{info.label}</p>
                  <p className="muted small">
                    {branches
                      .map((branch) => {
                        const label = branch.label.toLowerCase();
                        return `${branch.items.length} ${branch.items.length === 1 ? label.replace(/s$/, '') : label}`;
                      })
                      .join(' · ')}
                  </p>
                </div>
              </header>
              {branches.map((branch) => (
                <div key={branch.label} className="branch">
                  <h2>
                    {branch.label} <span className="count">{branch.items.length}</span>
                  </h2>
                  <div className="cards">
                    {branch.items.map((post) => (
                      <article key={post.id} className="post-card" onClick={() => setOpenId(post.id)}>
                        <Thumb post={post} fallback={thumbOfGroup(post)} pillar={pillarOf(post)} />
                        <div className="post-body">
                          <Title post={post} />
                          <p className="muted small">{fmtDate(post.publishedAt)}</p>
                          <Verdict post={post} medians={medians} />
                          <Sparkline values={(post.history ?? []).map((h) => h.views ?? 0)} />
                          <p className="stats">
                            <span>{fmt(post.metrics.views)} views</span>
                            <span>{fmt(post.metrics.likes)} likes</span>
                            <span>{fmt(post.metrics.comments)} comments</span>
                            <span>{fmt(post.metrics.shares)} shares</span>
                            {post.metrics.saves != null && <span>{fmt(post.metrics.saves)} saves</span>}
                          </p>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          );
        })}

      {openPost && openGroup && (
        <PostDetails
          key={openPost.id}
          group={openGroup}
          startId={openPost.id}
          accounts={accounts.items}
          pillar={pillarOf(openGroup[0])}
          thumbnail={thumbOfGroup(openPost)}
          medians={medians}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
