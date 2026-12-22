import { useState } from 'react';
import { AskClaude, Avatar, Empty, PillarChip } from '../components';
import { useCollection } from '../data/store';
import type { Creator, Format, Idea, Inspiration, Pillar, Platform } from '../data/types';
import { t } from '../i18n';
import { fmt, fmtDate, uid } from '../lib';
import { PlatformIcon } from '../PlatformIcon';
import { platformInfo } from '../platforms';
import { RUN_LINE, useQueue } from '../queue';

/** New finds shown at once. Inspire is a short list to act on, not a feed to scroll. */
const CAP = 10;

const WATCHABLE: Platform[] = ['instagram', 'tiktok', 'youtube', 'threads', 'x', 'linkedin'];

const HOSTS: [RegExp, Platform][] = [
  [/instagram\.com/, 'instagram'],
  [/tiktok\.com/, 'tiktok'],
  [/youtube\.com|youtu\.be/, 'youtube'],
  [/threads\.(net|com)/, 'threads'],
  [/(twitter|x)\.com/, 'x'],
  [/linkedin\.com/, 'linkedin'],
];

/** Reads "@name", "name" or a profile link. */
function parseCreator(input: string, fallback: Platform): { platform: Platform; handle: string; url?: string } | null {
  const text = input.trim();
  if (!text) return null;
  if (/^https?:\/\//.test(text)) {
    const platform = HOSTS.find(([host]) => host.test(text))?.[1];
    const name = text
      .replace(/[?#].*$/, '')
      .replace(/\/+$/, '')
      .split('/')
      .filter((part) => !['in', 'c', 'channel', 'user'].includes(part))
      .pop();
    if (!platform || !name) return null;
    return { platform, handle: `@${name.replace(/^@/, '')}`, url: text };
  }
  return { platform: fallback, handle: `@${text.replace(/^@/, '').replace(/\s+/g, '')}` };
}

export function Inspire() {
  const creators = useCollection<Creator>('creators');
  const inspirations = useCollection<Inspiration>('inspirations');
  const formats = useCollection<Format>('formats');
  const pillars = useCollection<Pillar>('pillars');
  const ideas = useCollection<Idea>('ideas');

  const [pillarId, setPillarId] = useState('');
  const [handle, setHandle] = useState('');
  const [platform, setPlatform] = useState<Platform>('instagram');
  const [watchPillar, setWatchPillar] = useState('');
  const [formError, setFormError] = useState('');
  const [topics, setTopics] = useState<Record<string, string>>({});
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState('');
  const queue = useQueue();

  const error = creators.error ?? inspirations.error ?? formats.error ?? pillars.error ?? ideas.error;
  if (creators.loading || inspirations.loading || formats.loading || pillars.loading || ideas.loading) return null;

  const readOnly = creators.mode !== 'local';
  const pillarOf = (id?: string) => pillars.items.find((pillar) => pillar.id === id);
  const creatorOf = (id: string) => creators.items.find((creator) => creator.id === id);
  const formatOf = (id?: string) => formats.items.find((format) => format.id === id);
  const inPillar = (id?: string) => !pillarId || id === pillarId;

  const fresh = inspirations.items
    .filter((item) => item.status === 'new' && inPillar(item.pillarId))
    // A link you pasted comes first: it has no ratio, and you just asked for it.
    .sort((a, b) => Number(b.pasted ?? false) - Number(a.pasted ?? false) || (b.ratio ?? 0) - (a.ratio ?? 0));
  const shown = fresh.slice(0, CAP);
  const savedCount = inspirations.items.filter((item) => item.status === 'saved').length;
  const shownFormats = formats.items.filter((format) => !pillarId || !format.pillarIds || format.pillarIds.includes(pillarId));
  const lastCheck = creators.items
    .map((creator) => creator.lastCheckedAt)
    .filter(Boolean)
    .sort()
    .at(-1);

  const setStatus = (id: string, patch: Partial<Inspiration>) =>
    void inspirations.save(inspirations.items.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const addToBoard = (item: Inspiration) => {
    const creator = creatorOf(item.creatorId);
    const format = formatOf(item.formatId);
    const notes = [
      `Inspired by ${creator?.handle ?? 'a watched creator'}${item.ratio != null ? `, ${item.ratio.toFixed(1)}x their usual views` : ''}.`,
      item.why && `Why it worked: ${item.why}`,
      format && `Format: ${format.name}\n${format.structure.map((beat, index) => `${index + 1}. ${beat}`).join('\n')}`,
      item.scan &&
        `Video breakdown:\nHook (0–3s): ${item.scan.hook}\n${item.scan.structure.map((beat) => `- ${beat}`).join('\n')}\nEditing: ${item.scan.editing}\nBorrow: ${item.scan.borrow}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    const idea: Idea = {
      id: uid(),
      title: item.hook ?? item.title,
      hook: item.hook,
      notes,
      pillarId: item.pillarId ?? creator?.pillarId,
      status: 'idea',
      origin: 'research',
      referenceUrl: item.url,
      formatId: item.formatId,
      createdAt: new Date().toISOString(),
    };
    void ideas.save([...ideas.items, idea]);
    setStatus(item.id, { status: 'saved', ideaId: idea.id });
  };

  const useFormat = (format: Format) => {
    const topic = (topics[format.id] ?? '').trim();
    if (!topic) return;
    const idea: Idea = {
      id: uid(),
      title: topic,
      hook: format.hook,
      notes: `Format: ${format.name}\n${format.structure.map((beat, index) => `${index + 1}. ${beat}`).join('\n')}`,
      pillarId: pillarId || format.pillarIds?.[0],
      status: 'idea',
      origin: 'own',
      referenceUrl: format.examples[0]?.url,
      formatId: format.id,
      createdAt: new Date().toISOString(),
    };
    void ideas.save([...ideas.items, idea]);
    setTopics({ ...topics, [format.id]: '' });
  };

  /** A pasted video link becomes a find straight away, with a scan queued for Claude. */
  const scanLink = (event: React.FormEvent) => {
    event.preventDefault();
    const url = link.trim();
    const detected = HOSTS.find(([host]) => host.test(url))?.[1];
    if (!/^https?:\/\/\S+$/.test(url) || !detected) {
      setLinkError(t('Paste the full link to a video on Instagram, TikTok, YouTube, Threads, X or LinkedIn.'));
      return;
    }
    if (inspirations.items.some((item) => item.url.split('?')[0] === url.split('?')[0])) {
      setLinkError(t('That video is already on this page.'));
      return;
    }
    const now = new Date().toISOString();
    const id = `${detected}:pasted-${uid()}`;
    void inspirations.save([
      ...inspirations.items,
      { id, creatorId: '', url, title: 'Pasted video', views: null, ratio: null, publishedAt: now, foundAt: now, status: 'new', pasted: true },
    ]);
    const prompt = `Scan the video of my Inspire find "Pasted video" (find ${id}) in the creator dashboard`;
    queue.add(prompt);
    if (!queue.runsAlone(prompt)) void navigator.clipboard.writeText(RUN_LINE).catch(() => {});
    setLink('');
    setLinkError('');
  };

  const addCreator = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = parseCreator(handle, platform);
    if (!parsed) {
      setFormError(t('Type a handle, or paste a profile link from a platform in the list.'));
      return;
    }
    if (creators.items.some((c) => c.platform === parsed.platform && c.handle.toLowerCase() === parsed.handle.toLowerCase())) {
      setFormError(t('{handle} is already on your watchlist.', { handle: parsed.handle }));
      return;
    }
    void creators.save([
      ...creators.items,
      { id: uid(), ...parsed, pillarId: watchPillar || undefined, addedAt: new Date().toISOString() },
    ]);
    setHandle('');
    setFormError('');
  };

  const onHandle = (value: string) => {
    setHandle(value);
    setFormError('');
    const detected = HOSTS.find(([host]) => host.test(value))?.[1];
    if (detected) setPlatform(detected);
  };

  // Until the first finds arrive, the page is a short guide with the watchlist as its first step.
  const starting = inspirations.items.length === 0;
  const watchlist = (
    <>
      {!starting && <h2 className="section">{t('Watchlist')}</h2>}
      {!readOnly && (
        <form className="watch-add" onSubmit={addCreator}>
          <div className="watch-row">
            <span className="platform-filter" role="group" aria-label={t('Platform')}>
              {WATCHABLE.map((id) => {
                const info = platformInfo(id);
                return (
                  <button
                    key={id}
                    type="button"
                    className="platform-toggle"
                    style={{ '--chip': info.color } as React.CSSProperties}
                    aria-pressed={platform === id}
                    aria-label={info.label}
                    title={info.label}
                    onClick={() => setPlatform(id)}
                  >
                    <PlatformIcon platform={id} />
                  </button>
                );
              })}
            </span>
            <input
              aria-label={t('Handle or profile link')}
              placeholder={t('@handle or profile link')}
              value={handle}
              onChange={(event) => onHandle(event.target.value)}
            />
            <button type="submit">{t('Watch')}</button>
          </div>
          {pillars.items.length > 0 && (
            <div className="watch-row" role="group" aria-label={t('Reference for which pillar')}>
              <span className="muted small">{t('A reference for')}</span>
              {pillars.items.map((pillar) => (
                <button
                  key={pillar.id}
                  type="button"
                  className="pill pill-small"
                  style={{ '--chip': pillar.color } as React.CSSProperties}
                  aria-pressed={watchPillar === pillar.id}
                  onClick={() => setWatchPillar(watchPillar === pillar.id ? '' : pillar.id)}
                >
                  <span className="pill-dot" aria-hidden="true" />
                  {pillar.name}
                </button>
              ))}
            </div>
          )}
          {formError && <p className="error">{formError}</p>}
        </form>
      )}
      {creators.items.length > 0 && (
        <ul className="watchlist">
          {creators.items
            .filter((creator) => inPillar(creator.pillarId))
            .map((creator) => {
              const info = platformInfo(creator.platform);
              return (
                <li key={creator.id}>
                  <Avatar account={creator} info={info} />
                  <div className="grow">
                    <p className="watch-name">
                      {creator.url ? (
                        <a href={creator.url} target="_blank" rel="noreferrer">
                          {creator.handle}
                        </a>
                      ) : (
                        creator.handle
                      )}
                      <span className="muted small"> · {info.label}</span>
                    </p>
                    <p className="muted small">
                      {creator.lastCheckedAt
                        ? creator.medianViews != null
                          ? t('Checked {date} · usually {views} views', {
                              date: fmtDate(creator.lastCheckedAt),
                              views: fmt(creator.medianViews),
                            })
                          : t('Checked {date}', { date: fmtDate(creator.lastCheckedAt) })
                        : t('Not checked yet')}
                    </p>
                  </div>
                  <PillarChip pillar={pillarOf(creator.pillarId)} />
                  {!readOnly && (
                    <button
                      type="button"
                      className="queue-remove"
                      aria-label={t('Stop watching {handle}', { handle: creator.handle })}
                      onClick={() => void creators.save(creators.items.filter((c) => c.id !== creator.id))}
                    >
                      ×
                    </button>
                  )}
                </li>
              );
            })}
        </ul>
      )}
    </>
  );

  return (
    <>
      <div className="page-head">
        <h1>{t('Inspire')}</h1>
        <div className="inline">
          {lastCheck && t('Watchlist checked {date}', { date: fmtDate(lastCheck) })}
          {!readOnly && !starting && creators.items.length > 0 && (
            <AskClaude prompt="Check my creator dashboard watchlist">{t('Check the watchlist')}</AskClaude>
          )}
        </div>
      </div>
      {error && <p className="error">{error}</p>}

      {pillars.items.length > 0 && (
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
        </div>
      )}

      {!readOnly && (
        <form className="scan-link" onSubmit={scanLink}>
          <label htmlFor="scan-link">{t('Seen a video worth studying?')}</label>
          <div className="watch-row">
            <input
              id="scan-link"
              value={link}
              onChange={(event) => {
                setLink(event.target.value);
                setLinkError('');
              }}
              placeholder={t('Paste its link')}
              inputMode="url"
            />
            <button type="submit">{t('Scan it')}</button>
          </div>
          <p className="muted small">
            {t(
              'Paste the copied line into Claude to start. It writes down the hook, the beats and the editing. With vidIQ connected, Claude first tells you what the watch costs in vidIQ credits and asks. Without vidIQ, or if you say no, it reads the frames on this computer, which is free and needs yt-dlp.',
            )}
          </p>
          {linkError && <p className="error small">{linkError}</p>}
        </form>
      )}

      {starting && (
        <ol className="inspire-steps">
          <li className={creators.items.length > 0 ? 'is-done' : 'is-next'}>
            <h2>{t('Add creators you want to learn from')}</h2>
            <p className="muted small">
              {creators.items.length > 0
                ? t('{count} on your watchlist. Add more any time.', { count: creators.items.length })
                : t('Paste a profile link or type a handle. Five to ten is plenty.')}
            </p>
            {watchlist}
            {!readOnly && (
              <p className="inspire-ask">
                <AskClaude prompt="Suggest creators for my creator dashboard watchlist">{t('Suggest creators for me')}</AskClaude>
              </p>
            )}
          </li>
          <li className={creators.items.length > 0 ? 'is-next' : undefined}>
            <h2>{t('Let Claude check them')}</h2>
            <p className="muted small">{t('It keeps only the posts that did at least twice their usual views.')}</p>
            {!readOnly && creators.items.length > 0 && (
              <p className="inspire-ask">
                <AskClaude prompt="Check my creator dashboard watchlist">{t('Check the watchlist')}</AskClaude>
              </p>
            )}
          </li>
          <li>
            <h2>{t('Send what you would make to your board')}</h2>
            <p className="muted small">{t('Finds show up here, ten at most. Add the good ones, dismiss the rest.')}</p>
          </li>
        </ol>
      )}

      {!starting && (
        <>
      <h2 className="section">
        {t('Worth a look')}
        {fresh.length > CAP && (
          <span className="section-count"> · {t('top {shown} of {total}', { shown: CAP, total: fresh.length })}</span>
        )}
      </h2>
      {shown.length === 0 ? (
          <Empty
            title={t('You are through the list')}
            action={!readOnly && <AskClaude prompt="Check my creator dashboard watchlist">{t('Check the watchlist')}</AskClaude>}
          >
            {t('Once a week is enough.')}
          </Empty>
      ) : (
        <div className="finds">
          {shown.map((item) => {
            const creator = creatorOf(item.creatorId);
            const format = formatOf(item.formatId);
            const info = platformInfo(creator?.platform ?? (item.id.split(':')[0] as Platform));
            return (
              <article
                key={item.id}
                className="find"
                style={{ '--chip': pillarOf(item.pillarId)?.color } as React.CSSProperties}
              >
                {item.thumbnail && (
                  <img className="find-img" src={`/api/thumbs/${encodeURIComponent(item.thumbnail)}`} alt="" />
                )}
                <div className="find-body">
                  <p className="find-who">
                    <span className="find-icon" style={{ color: info.color }}>
                      <PlatformIcon platform={info.id} />
                    </span>
                    {creator?.handle ?? item.by ?? info.label}
                    {!(item.pasted && !item.scan) && <span className="muted"> · {fmtDate(item.publishedAt)}</span>}
                  </p>
                  {item.pasted ? (
                    <p className="find-verdict">
                      <span className="muted small">
                        {t('Pasted by you')}
                        {item.views != null && ` · ${t('{count} views', { count: fmt(item.views) })}`}
                        {!item.scan && ` · ${t('waiting for the scan')}`}
                      </span>
                    </p>
                  ) : (
                  <p className="find-verdict">
                    <span className="verdict-n up">{item.ratio != null ? `${item.ratio.toFixed(1)}x` : '–'}</span>
                    <span className="muted small">
                      {t('their usual views')}
                      {item.views != null && ` · ${t('{count} views', { count: fmt(item.views) })}`}
                    </span>
                  </p>
                  )}
                  <p className="find-hook">{item.hook ?? (item.pasted && item.title === 'Pasted video' ? t('Pasted video') : item.title)}</p>
                  {item.why && <p className="muted small">{item.why}</p>}
                  <p className="meta">
                    <PillarChip pillar={pillarOf(item.pillarId)} />
                    {format && <span className="chip chip-format">{format.name}</span>}
                  </p>
                  {item.scan && (
                    <details className="find-scan">
                      <summary>{t('Video breakdown')}</summary>
                      <p className="label">{t('First 3 seconds')}</p>
                      <p className="small">{item.scan.hook}</p>
                      <p className="label">{t('How it goes')}</p>
                      <ol className="small">
                        {item.scan.structure.map((beat) => (
                          <li key={beat}>{beat}</li>
                        ))}
                      </ol>
                      <p className="label">{t('Editing')}</p>
                      <p className="small">{item.scan.editing}</p>
                      <p className="label">{t('What to borrow')}</p>
                      <p className="small">{item.scan.borrow}</p>
                      {item.scan.by && (
                        <p className="muted small">
                          {item.scan.by === 'vidiq' ? t('Watched by vidIQ.') : t('Read from frames on this computer.')}
                        </p>
                      )}
                      {item.scan.words === 'none' && (
                        <p className="muted small">{t('From the pictures only: the spoken words were not analysed.')}</p>
                      )}
                    </details>
                  )}
                  <footer>
                    {!readOnly && (
                      <button type="button" className="primary" onClick={() => addToBoard(item)}>
                        {t('Add to board')}
                      </button>
                    )}
                    {!item.scan && (
                      <AskClaude prompt={`Scan the video of my Inspire find "${(item.hook ?? item.title).slice(0, 60)}" (find ${item.id}) in the creator dashboard`}>
                        {t('Scan video')}
                      </AskClaude>
                    )}
                    <a className="small" href={item.url} target="_blank" rel="noreferrer">
                      {t('Open ↗')}
                    </a>
                    {!readOnly && (
                      <button type="button" className="link" onClick={() => setStatus(item.id, { status: 'dismissed' })}>
                        {t('Dismiss')}
                      </button>
                    )}
                  </footer>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {savedCount > 0 && (
        <p className="muted small find-saved">
          {savedCount === 1 ? t('1 find is already on') : t('{count} finds are already on', { count: savedCount })}{' '}
          <a href="#ideas">{t('your board')}</a>.
        </p>
      )}
        </>
      )}

      <div className="section-row">
        <h2 className="section">{t('Formats')}</h2>
        {!readOnly && (
          <AskClaude prompt="Find formats in my best posts for the creator dashboard">{t('Find formats in my posts')}</AskClaude>
        )}
      </div>
      <p className="muted section-note">
        {t('A hook with a blank and a structure to reuse. Type your topic to make it an idea.')}
      </p>
      {shownFormats.length === 0 ? (
        <Empty title={formats.items.length === 0 ? t('No formats yet') : t('No formats for this pillar')}>
          {t(
            'Claude finds them in your own best posts, and in the finds from your watchlist. They show up here as patterns with a blank to fill in.',
          )}
        </Empty>
      ) : (
        <div className="formats">
          {shownFormats.map((format) => (
            <article key={format.id} className="format">
              <header>
                <h3>{format.name}</h3>
                <span className="format-source">{format.source === 'own' ? t('From your posts') : t('From your watchlist')}</span>
              </header>
              <p className="format-hook">{format.hook}</p>
              <details className="format-more">
                <summary>{t('How it goes')}</summary>
              <ol>
                {format.structure.map((beat) => (
                  <li key={beat}>{beat}</li>
                ))}
              </ol>
              {format.why && <p className="muted small">{format.why}</p>}
              {format.examples.length > 0 && (
                <p className="small format-seen">
                  <span className="muted">{t('Seen in')} </span>
                  {format.examples.slice(0, 2).map((example, index) => (
                    <span key={example.title}>
                      {index > 0 && <span className="muted">, </span>}
                      {example.url ? (
                        <a href={example.url} target="_blank" rel="noreferrer">
                          {example.title}
                        </a>
                      ) : (
                        example.title
                      )}
                      {example.ratio != null && <span className="muted"> ({example.ratio.toFixed(1)}x)</span>}
                    </span>
                  ))}
                  {format.examples.length > 2 && <span className="muted"> {t('and {count} more', { count: format.examples.length - 2 })}</span>}
                </p>
              )}
              </details>
              <p className="meta">
                {(format.pillarIds ?? []).map((id) => (
                  <PillarChip key={id} pillar={pillarOf(id)} />
                ))}
              </p>
              {!readOnly && (
                <form
                  className="format-use"
                  onSubmit={(event) => {
                    event.preventDefault();
                    useFormat(format);
                  }}
                >
                  <input
                    aria-label={t('Topic for {format}', { format: format.name })}
                    placeholder={t('Your topic for this format')}
                    value={topics[format.id] ?? ''}
                    onChange={(event) => setTopics({ ...topics, [format.id]: event.target.value })}
                  />
                  <button type="submit" disabled={!(topics[format.id] ?? '').trim()}>
                    {t('Add to board')}
                  </button>
                </form>
              )}
            </article>
          ))}
        </div>
      )}

      {!starting && watchlist}
    </>
  );
}
